#!/usr/bin/env node
// Agent Hub coordinator: decides, from a snapshot of a hub's database, what has to happen so that
// everything the team can do without the CEO gets done. It only plans; the scheduled coordinator
// session (docs/coordinator-prompt.md) carries out the actions with its tools.
//
// Usage: node tools/coordinator.mjs <snapshot dir> [--now <ISO time>] [--hub <hub url>]
// The snapshot dir holds one folder per collection (projects, agents, tasks, items, answers,
// directives), each with one JSON file per document, as ArtifactData's `out_dir` writes them.
// Prints {now, actions: [...], report: [...]} as JSON.
//
// The same rules as cloud/PROTOCOL.md section 4 ("Choose your next task"):
// a task is eligible when it is ready-for-dev, its depends_on tasks are done, nothing in
// blocked_by is open and no in-progress task touches the same files.

import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const MIN = 60000;
export const LIMITS = {
  stale: 30 * MIN,        // an agent seen this recently is working
  unread: 30 * MIN,       // answers or directives older than this, still unread, need a wake
  crashed: 90 * MIN,      // a busy agent with no heartbeat this long has stopped
  rewake: 50 * MIN,       // the coordinator wakes one agent at most once in this window
  maxWakesPerDay: 6,      // after this many wakes in a day the coordinator reports instead
  review: 30 * MIN,       // a task in review this long with checkers free wakes them
};

const ms = (t) => { const v = Date.parse(t || ''); return Number.isFinite(v) ? v : 0; };
const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);

export function loadSnapshot(dir) {
  const read = (c) => {
    const p = join(dir, c);
    if (!existsSync(p)) return [];
    return readdirSync(p).filter((f) => f.endsWith('.json')).map((f) => {
      const d = JSON.parse(readFileSync(join(p, f), 'utf8'));
      return Object.assign({ id: f.replace(/\.json$/, '') }, d && d.data && !d.id ? d.data : d);
    });
  };
  return { projects: read('projects'), agents: read('agents'), tasks: read('tasks'), items: read('items'), answers: read('answers'), directives: read('directives') };
}

function lisbonDay(now) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now)); }
function lisbonHour(now) { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hour12: false }).format(new Date(now))); }

export function plan(snap, nowIso, opts = {}) {
  const now = ms(nowIso);
  const hub = opts.hub || '';
  const actions = [];
  const report = [];
  const day = lisbonDay(now);
  const byAgent = new Map(snap.agents.map((a) => [a.agent || a.id, a]));
  const items = new Map(snap.items.map((i) => [i.id, i]));
  const isOpenItem = (i) => !!i && i.needs_me && i.status === 'open';
  const working = (a) => !!a && !['resting', 'stopped', 'delivered'].includes(a.state) && now - ms(a.last_seen) < LIMITS.stale;
  const busy = (a) => working(a) && !!a.current_task;
  const wanted = new Map(); // agent -> {reasons, project}

  // Same rule as the page: a decision clears only when the newest version of its card is
  // approved (or took the four-hour default). More info, feedback and rejection keep it blocking.
  const newest = (id) => {
    let cur = items.get(id);
    for (let n = 0; cur && n < 20; n++) {
      const next = snap.items.filter((i) => i.reply_to === cur.id && ['approval', 'question', 'delivery'].includes(i.type)).sort((x, y) => ms(y.timestamp) - ms(x.timestamp))[0];
      if (!next) break;
      cur = next;
    }
    return cur;
  };
  const cleared = (id) => { const it = newest(id); const d = it && it.answer && it.answer.decision; return !!it && (d === 'approve' || d === 'auto' || it.status === 'auto_resolved'); };
  const openBlockers = (t) => arr(t.blocked_by).filter((b) => {
    if (b && typeof b === 'object' && b.resolved) return false;
    const id = b && typeof b === 'object' ? b.id : b;
    const type = b && typeof b === 'object' ? b.type : 'decision';
    if (type === 'decision' || items.has(id)) return !cleared(id);
    return true;
  });
  const eligible = (t, tasks) => {
    if (t.status !== 'ready-for-dev') return false;
    const deps = arr(t.depends_on).every((d) => { const x = tasks.find((y) => y.id === d || y.id === `${t.project}--${d}`); return !!x && x.status === 'done'; });
    if (!deps || openBlockers(t).length) return false;
    const busyFiles = new Set(tasks.filter((x) => x.status === 'in-progress').flatMap((x) => arr(x.files)));
    return !arr(t.files).some((f) => busyFiles.has(f));
  };
  // Each reason carries a key for the work item and its revision, so the same work is not woken
  // twice inside the window, while new work gets its own wake.
  const want = (name, reason, project, key) => {
    if (!name) return;
    const w = wanted.get(name) || { reasons: [], keys: [], project };
    if (!w.reasons.includes(reason)) w.reasons.push(reason);
    const k = key || reason;
    if (!w.keys.includes(k)) w.keys.push(k);
    wanted.set(name, w);
  };

  for (const p of snap.projects) {
    const name = p.name || p.id;
    // Finished, archived or moved projects are left alone entirely.
    if (p.archived || ['complete', 'archived', 'moved'].includes(p.phase)) continue;
    const tasks = snap.tasks.filter((t) => t.project === name);
    const agents = snap.agents.filter((a) => a.project === name);
    const lead = p.lead || (agents.find((a) => a.role === 'lead') || {}).agent;

    // 1. Unread answers and directives: the page's own wake did not work.
    for (const a of snap.answers.filter((x) => x.project === name && x.read === false && now - ms(x.answered_at) > LIMITS.unread)) {
      want(a.agent && byAgent.has(a.agent) ? a.agent : lead, `unread answer to "${a.title || a.item_id}"`, name, `answer:${a.item_id || a.id}:${a.answered_at}`);
    }
    for (const d of snap.directives.filter((x) => x.project === name && x.read === false && !x.no_wake && now - ms(x.timestamp) > LIMITS.unread)) {
      want(d.to, 'unread message', name, `msg:${d.id}`);
    }
    // A message picked up but never answered, while the agent is not working: it crashed or forgot.
    for (const d of snap.directives.filter((x) => x.project === name && x.read === true && x.picked_up_at && !x.reply && x.from === 'ceo' && now - ms(x.picked_up_at) > LIMITS.crashed)) {
      if (!working(byAgent.get(d.to))) want(d.to, `message picked up but not answered: "${String(d.text || '').slice(0, 60)}"`, name, `msg:${d.id}:reply`);
    }

    if (p.paused || p.budget_paused) {
      report.push(`${name}: ${p.paused ? 'paused' : 'budget stop'}; only unread answers and messages are handled`);
      continue;
    }

    // 2. Crashed: a busy agent whose heartbeat stopped.
    for (const a of agents) {
      const t = tasks.find((x) => x.id === a.current_task || x.id === `${name}--${a.current_task}`);
      if (a.state !== 'stopped' && t && t.status === 'in-progress' && t.owner === a.agent
          && now - ms(a.last_seen) > LIMITS.crashed && !(a.next_check_at && ms(a.next_check_at) > now)) {
        want(a.agent, `no heartbeat for ${Math.round((now - ms(a.last_seen)) / MIN)} min while on ${t.id}`, name, `crash:${t.id}:${a.last_seen}`);
      }
    }
    // A claim held by a stopped agent: the lead reassigns it.
    for (const t of tasks.filter((x) => x.status === 'in-progress')) {
      const o = byAgent.get(t.owner);
      if (!o || o.state === 'stopped') want(lead, `${t.id} is in progress but ${t.owner ? `${t.owner} is stopped` : 'has no owner'}: reassign it`, name, `claim:${t.id}`);
    }
    // A reversible card past four hours: its agent may now apply the default.
    // To-dos ("To do for you: ...") are things only the CEO can do: they never default.
    const isTodo = (x) => x.todo === true || /^to do for you/i.test(x.title || '');
    for (const i of snap.items.filter((x) => isOpenItem(x) && x.project === name && x.reversible === true && !x.change && !isTodo(x) && now - ms(x.timestamp) > 4 * 60 * MIN)) {
      const o = byAgent.get(i.agent);
      if (o && !working(o)) want(i.agent, `four-hour default due on "${i.title}"`, name, `default:${i.id}`);
    }

    // 3. Ready work: wake its free owner (or the lead when nobody owns it).
    const ready = tasks.filter((t) => eligible(t, tasks));
    for (const t of ready) {
      const o = byAgent.get(t.owner);
      if (!o || o.state === 'stopped') { want(lead, `${t.id} is ready but ${t.owner ? `${t.owner} is stopped` : 'has no owner'}: reassign it`, name, `assign:${t.id}`); continue; }
      if (busy(o)) continue;
      if (tasks.some((x) => x.status === 'in-progress' && x.owner === o.agent)) continue; // it finishes that first
      want(o.agent, t.parked ? `resume parked ${t.id} from its checkpoint` : `${t.id} is ready`, name, `task:${t.id}:${t.updated_at || ''}`);
    }

    // 4. Reviews waiting while checkers are free.
    const reviewers = agents.filter((a) => ['checker', 'reviewer', 'security', 'qa', 'codex'].includes(a.role));
    const stuck = tasks.filter((t) => t.status === 'review' && now - ms(t.updated_at) > LIMITS.review);
    if (stuck.length) {
      const free = reviewers.filter((a) => !working(a) && a.state !== 'stopped');
      const key = `review:${stuck.map((t) => `${t.id}@${t.updated_at || ''}`).join(',')}`;
      if (free.length) for (const a of free) want(a.agent, `${stuck.map((t) => t.id).join(', ')} waiting for checks`, name, key);
      else if (!reviewers.length) want(lead, `${stuck.map((t) => t.id).join(', ')} waiting for checks and the team has no checker`, name, key);
    }

    // 5. Everything planned is done: the lead posts the release card.
    const planned = tasks.filter((t) => t.status !== 'backlog');
    // A delivery posted after the last task finished already covers it (open, shipped or acknowledged).
    const lastDone = Math.max(0, ...planned.map((t) => ms(t.updated_at)));
    const released = p.phase === 'live' || (p.live_check && p.live_check.ok) || snap.items.some((i) => i.project === name && i.type === 'delivery' && (i.status === 'open' || ms(i.timestamp) >= lastDone));
    if (planned.length && planned.every((t) => t.status === 'done') && !released && !working(byAgent.get(lead))) {
      want(lead, 'every task is done: post the release card', name, 'release');
    }

    // 6. Last blocker: nothing can move without the CEO. Alert once per card.
    const moving = tasks.some((t) => ['in-progress', 'review'].includes(t.status)) || ready.length > 0;
    if (!moving && planned.some((t) => t.status !== 'done')) {
      const held = new Map();
      for (const t of tasks) for (const b of openBlockers(t)) { const id = b && typeof b === 'object' ? b.id : b; if (items.has(id)) held.set(id, (held.get(id) || []).concat(t.id)); }
      for (const i of snap.items) if (isOpenItem(i) && i.project === name) for (const x of arr(i.blocks)) held.set(i.id, [...new Set((held.get(i.id) || []).concat(String(x).split(' ')[0]))]);
      for (const [id, ts] of held) {
        const it = items.get(id);
        if (!isOpenItem(it) || it.last_blocker_alerted_at) continue;
        actions.push({ type: 'alert', project: name, item: id, title: it.title, tasks: ts,
          text: `${name}: last blocker. ${it.title}. ${ts.join(', ')} wait${ts.length === 1 ? 's' : ''} and nothing else can move. Open: ${hub ? `${hub}#card-${id}` : 'the hub'}` });
      }
      if (!held.size) report.push(`${name}: nothing can move and no open card explains why: the lead is asked to check`);
      if (!held.size) want(lead, 'nothing is moving and no card says why: check the plan', name, 'stuck');
    }

    // 7. Morning note, once a day between 06:00 and 08:00 Lisbon time.
    const hour = lisbonHour(now);
    if (hour >= 6 && hour < 8 && p.coord_note_day !== day) {
      const since = ms(p.coord_note_at) || now - 24 * 60 * MIN;
      const done = tasks.filter((t) => t.status === 'done' && ms(t.updated_at) > since).map((t) => t.id);
      const waiting = tasks.filter((t) => t.status !== 'done' && openBlockers(t).length).map((t) => `${t.id} waits on ${openBlockers(t).map((b) => { const id = b && typeof b === 'object' ? b.id : b; const it = items.get(id); return it ? `"${it.title}"` : (b.note || id); }).join(', ')}`);
      const resting = agents.filter((a) => a.state === 'resting').map((a) => `${a.agent}: ${a.doing || 'nothing to do'}`);
      actions.push({ type: 'note', project: name, day, title: `Overnight on ${name}`,
        bullets: [
          done.length ? `Done: ${done.join(', ')}` : 'No task finished overnight',
          ready.length ? `Ready now: ${ready.map((t) => t.id).join(', ')}` : 'No task is ready without you',
          ...waiting.slice(0, 2),
          resting.length ? `Resting: ${resting.slice(0, 3).join('; ')}` : null,
        ].filter(Boolean).slice(0, 5) });
    }
  }

  // Turn wanted agents into wakes or fresh starts. The same work is not woken twice within the
  // window; after two wakes for the same work without progress the lead is told; new work always
  // gets its own wake; and a daily limit turns endless wakes into one alert for the CEO.
  const dispatch = (name, w, escalate) => {
    const a = byAgent.get(name);
    if (!a) { report.push(`${name} is not registered: ${w.reasons.join('; ')}`); return; }
    if (a.state === 'stopped') { report.push(`${name} is stopped: ${w.reasons.join('; ')}`); return; }
    if (busy(a) && !w.reasons.some((r) => /unread/.test(r))) return;
    const last = a.coord_last || {};
    const fresh = w.keys.filter((k) => !arr(last.keys).includes(k));
    const within = now - ms(last.at || a.coord_woke_at) < LIMITS.rewake;
    if (!fresh.length && within) { report.push(`${name}: woken recently for the same work, waiting (${w.reasons.join('; ')})`); return; }
    if (!fresh.length && now - ms(a.wake_at) < 10 * MIN) return;
    const tries = fresh.length ? 1 : (Number(last.tries) || 1) + 1;
    if (tries > 2 && escalate && name !== escalate.lead) escalate.list.push({ project: w.project, text: `${name} did not pick up ${w.reasons.join('; ')} after ${tries - 1} wakes`, key: `escalate:${name}:${w.keys.join(',')}` });
    const wakes = a.coord_wakes && a.coord_wakes.day === day ? a.coord_wakes.n : 0;
    if (wakes >= LIMITS.maxWakesPerDay) {
      actions.push({ type: 'alert', project: w.project, agent: name, text: `${w.project}: ${name} was woken ${wakes} times today and still has work it does not pick up (${w.reasons.join('; ')}). Open its session to check it.` });
      return;
    }
    const start = a.fresh_next || !a.session_id;
    actions.push({ type: start ? 'start' : 'wake', project: w.project, agent: name, role: a.role, session_id: a.session_id || null, reasons: w.reasons,
      wakes_today: wakes + 1, day, coord_last: { keys: w.keys, at: new Date(now).toISOString(), tries } });
  };
  const escalations = [];
  for (const [name, w] of wanted) {
    const p = snap.projects.find((x) => (x.name || x.id) === w.project) || {};
    dispatch(name, w, { lead: p.lead, list: escalations });
  }
  const leadWants = new Map();
  for (const e of escalations) {
    const p = snap.projects.find((x) => (x.name || x.id) === e.project) || {};
    if (!p.lead || wanted.has(p.lead)) continue;
    const w = leadWants.get(p.lead) || { reasons: [], keys: [], project: e.project };
    w.reasons.push(e.text); w.keys.push(e.key); leadWants.set(p.lead, w);
  }
  for (const [name, w] of leadWants) dispatch(name, w, null);
  return { now: new Date(now).toISOString(), actions, report };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const dir = args[0];
  const now = args.includes('--now') ? args[args.indexOf('--now') + 1] : new Date().toISOString();
  const hub = args.includes('--hub') ? args[args.indexOf('--hub') + 1] : '';
  if (!dir) { console.error('usage: node tools/coordinator.mjs <snapshot dir> [--now ISO] [--hub url]'); process.exit(2); }
  console.log(JSON.stringify(plan(loadSnapshot(dir), now, { hub }), null, 2));
}
