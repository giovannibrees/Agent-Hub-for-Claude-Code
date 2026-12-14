// Simulated-clock tests for the coordinator (tools/coordinator.mjs): the overnight scenario from
// the review. Run: node tests/coordinator.test.mjs (npm test runs it too).
import assert from 'node:assert/strict';
import { plan, LIMITS } from '../tools/coordinator.mjs';

const T0 = Date.parse('2026-12-14T22:00:00Z'); // 22:00 Lisbon (winter, UTC+0)
const at = (min) => new Date(T0 + min * 60000).toISOString();
let failed = 0; let passed = 0;
function test(name, fn) { try { fn(); passed++; console.log(`ok    ${name}`); } catch (e) { failed++; console.log(`FAIL  ${name}\n      ${e.message}`); } }

function world() {
  return {
    projects: [{ id: 'gym', name: 'gym', phase: 'building', lead: 'lead-gym' }],
    agents: [
      { agent: 'lead-gym', project: 'gym', role: 'lead', state: 'resting', last_seen: at(-120), session_id: 's-lead' },
      { agent: 'builder-gym', project: 'gym', role: 'builder', state: 'working', last_seen: at(-5), current_task: 'T-5', session_id: 's-b' },
      { agent: 'checker-gym', project: 'gym', role: 'checker', state: 'resting', last_seen: at(-200), session_id: 's-c' },
      { agent: 'designer-gym', project: 'gym', role: 'designer', state: 'resting', last_seen: at(-300), session_id: 's-d' },
    ],
    tasks: [
      { id: 'T-5', project: 'gym', status: 'in-progress', owner: 'builder-gym', files: ['src/form'], updated_at: at(-60) },
      { id: 'T-7', project: 'gym', status: 'ready-for-dev', owner: 'builder-gym', files: ['src/checkout'], blocked_by: [{ type: 'decision', id: 'q1' }], updated_at: at(-60) },
      { id: 'T-8', project: 'gym', status: 'ready-for-dev', owner: 'builder-gym', files: ['src/plans'], depends_on: ['T-7'], updated_at: at(-60) },
      { id: 'D-1', project: 'gym', status: 'ready-for-dev', owner: 'designer-gym', files: ['design/form'], updated_at: at(-60) },
    ],
    items: [{ id: 'q1', project: 'gym', agent: 'builder-gym', type: 'question', title: 'Payment provider', needs_me: true, status: 'open', timestamp: at(-90) }],
    answers: [], directives: [],
  };
}
const kinds = (r) => r.actions.map((a) => `${a.type}:${a.agent || a.item || a.project}`).sort();
const task = (w, id) => w.tasks.find((t) => t.id === id);
const agent = (w, n) => w.agents.find((a) => a.agent === n);
const done = (w, r) => { for (const a of r.actions) if (a.type === 'wake' || a.type === 'start') Object.assign(agent(w, a.agent), { coord_woke_at: r.now, coord_wakes: { day: a.day, n: a.wakes_today }, coord_last: a.coord_last }); for (const a of r.actions) if (a.type === 'alert' && a.item) w.items.find((i) => i.id === a.item).last_blocker_alerted_at = r.now; };

test('A busy builder is left alone; free agents with ready work are woken; blocked and dependent tasks wait', () => {
  const w = world();
  const r = plan(w, at(0));
  assert.deepEqual(kinds(r), ['wake:designer-gym'], JSON.stringify(r.actions));
  assert.match(r.actions[0].reasons[0], /D-1 is ready/);
});

test('A task in review with a free checker wakes the checker; the blocked builder is not woken', () => {
  const w = world(); task(w, 'D-1').status = 'done';
  Object.assign(task(w, 'T-5'), { status: 'review', updated_at: at(0) });
  Object.assign(agent(w, 'builder-gym'), { state: 'resting', current_task: '', last_seen: at(0) });
  const r = plan(w, at(45));
  assert.deepEqual(kinds(r), ['wake:checker-gym'], JSON.stringify(r.actions));
});

test('When nothing else can move, the decision becomes the last blocker: one alert, never repeated', () => {
  const w = world(); task(w, 'D-1').status = 'done'; task(w, 'T-5').status = 'done';
  Object.assign(agent(w, 'builder-gym'), { state: 'resting', current_task: '', last_seen: at(0) });
  const r1 = plan(w, at(60), { hub: 'https://claude.ai/artifact/hub' });
  assert.deepEqual(kinds(r1), ['alert:q1'], JSON.stringify(r1.actions));
  assert.match(r1.actions[0].text, /last blocker.*T-7.*#card-q1/);
  done(w, r1);
  assert.deepEqual(plan(w, at(120)).actions, [], 'alert repeated');
});

test('An answer arriving while the builder sleeps wakes it once, for the answer and the now ready task', () => {
  const w = world(); task(w, 'D-1').status = 'done'; task(w, 'T-5').status = 'done';
  Object.assign(agent(w, 'builder-gym'), { state: 'resting', current_task: '', last_seen: at(0) });
  Object.assign(w.items[0], { status: 'answered', needs_me: false, answer: { decision: 'approve' } });
  w.answers.push({ id: 'q1', item_id: 'q1', agent: 'builder-gym', project: 'gym', title: 'Payment provider', read: false, answered_at: at(100) });
  const r = plan(w, at(140));
  assert.deepEqual(kinds(r), ['wake:builder-gym'], JSON.stringify(r.actions));
  assert.ok(r.actions[0].reasons.some((x) => /unread answer/.test(x)) && r.actions[0].reasons.some((x) => /T-7 is ready/.test(x)), r.actions[0].reasons.join('; '));
  done(w, r);
  assert.deepEqual(plan(w, at(160)).actions, [], 'woken twice within the rewake window');
});

test('A failed wake is retried on the next run after the window', () => {
  const w = world(); task(w, 'D-1').status = 'done';
  task(w, 'D-1').status = 'ready-for-dev';
  done(w, plan(w, at(0)));
  assert.deepEqual(plan(w, at(30)).actions, []);
  assert.deepEqual(kinds(plan(w, at(0 + LIMITS.rewake / 60000 + 1))), ['wake:designer-gym']);
});

test('A builder that stopped mid-task is woken; one marked for a fresh session is started instead', () => {
  const w = world(); task(w, 'D-1').status = 'done';
  Object.assign(agent(w, 'builder-gym'), { last_seen: at(-120) });
  const r = plan(w, at(0));
  assert.deepEqual(kinds(r), ['wake:builder-gym'], JSON.stringify(r.actions));
  assert.match(r.actions[0].reasons[0], /no heartbeat for 120 min while on T-5/);
  agent(w, 'builder-gym').fresh_next = true;
  assert.deepEqual(kinds(plan(w, at(0))), ['start:builder-gym']);
});

test('Files in use hold a task back; a stopped owner sends the task to the lead', () => {
  const w = world();
  task(w, 'D-1').files = ['src/form'];
  assert.deepEqual(plan(w, at(0)).actions, [], 'task started on files in use');
  task(w, 'D-1').files = ['design/form'];
  agent(w, 'designer-gym').state = 'stopped';
  const r = plan(w, at(0));
  assert.deepEqual(kinds(r), ['wake:lead-gym']);
  assert.match(r.actions[0].reasons[0], /D-1 is ready but designer-gym is stopped/);
});

test('An agent woken too often is reported, not woken again', () => {
  const w = world();
  agent(w, 'designer-gym').coord_wakes = { day: '2026-12-14', n: LIMITS.maxWakesPerDay };
  const r = plan(w, at(0));
  assert.deepEqual(kinds(r), ['alert:designer-gym'], JSON.stringify(r.actions));
});

test('A paused project only handles unread messages', () => {
  const w = world(); w.projects[0].paused = true;
  w.directives.push({ id: 'd1', to: 'lead-gym', project: 'gym', read: false, timestamp: at(-40) });
  const r = plan(w, at(0));
  assert.deepEqual(kinds(r), ['wake:lead-gym']);
  assert.match(r.actions[0].reasons[0], /unread message/);
});

test('Every task done: the lead is asked for the release card', () => {
  const w = world(); for (const t of w.tasks) t.status = 'done';
  Object.assign(agent(w, 'builder-gym'), { state: 'resting', current_task: '' });
  const r = plan(w, at(0));
  assert.deepEqual(kinds(r), ['wake:lead-gym']);
  assert.match(r.actions[0].reasons[0], /release card/);
});

test('The morning note says what got done, what waits and why, once a day', () => {
  const w = world();
  task(w, 'D-1').status = 'done'; task(w, 'D-1').updated_at = at(300);
  const r = plan(w, at(8 * 60 + 30)); // 06:30 Lisbon
  const note = r.actions.find((a) => a.type === 'note');
  assert.ok(note, JSON.stringify(r.actions));
  assert.match(note.bullets.join(' | '), /Done: D-1.*T-7 waits on "Payment provider"/);
  w.projects[0].coord_note_day = '2026-12-15';
  assert.ok(!plan(w, at(8 * 60 + 50)).actions.some((a) => a.type === 'note'), 'note repeated');
});

test('More info, feedback and rejection keep the task blocked; only approval releases it', () => {
  const w = world(); task(w, 'D-1').status = 'done'; task(w, 'T-5').status = 'done';
  Object.assign(agent(w, 'builder-gym'), { state: 'resting', current_task: '', last_seen: at(0) });
  for (const d of ['more_info', 'feedback', 'reject']) {
    Object.assign(w.items[0], { status: 'answered', needs_me: false, answer: { decision: d } });
    assert.ok(!plan(w, at(60)).actions.some((a) => a.agent === 'builder-gym'), `T-7 released after ${d}`);
  }
  // A revised card (reply_to) that the CEO approves releases it.
  w.items.push({ id: 'q1b', project: 'gym', agent: 'builder-gym', type: 'question', title: 'Payment provider v2', reply_to: 'q1', needs_me: false, status: 'answered', answer: { decision: 'approve' }, timestamp: at(30) });
  assert.match(plan(w, at(60)).actions.find((a) => a.agent === 'builder-gym').reasons.join(' '), /T-7 is ready/);
});

test('A missing prerequisite never counts as done', () => {
  const w = world(); task(w, 'D-1').depends_on = ['T-404'];
  assert.ok(!plan(w, at(0)).actions.some((a) => a.agent === 'designer-gym'));
});

test('New work gets its own wake inside the window; the same work after two tries goes to the lead', () => {
  const w = world();
  done(w, plan(w, at(0)));                                       // designer woken for D-1
  w.tasks.push({ id: 'D-2', project: 'gym', status: 'ready-for-dev', owner: 'designer-gym', files: ['design/list'], updated_at: at(5) });
  assert.match(JSON.stringify(plan(w, at(10)).actions), /D-2 is ready/, 'new work waited for the window');
  w.tasks.pop();
  done(w, plan(w, at(60)));                                      // second wake, same work
  const r = plan(w, at(120));                                    // third: escalate
  assert.ok(r.actions.some((a) => a.agent === 'lead-gym' && /did not pick up/.test(a.reasons.join(' '))), JSON.stringify(r.actions));
});

test('A message picked up but never answered, and a due four-hour default, wake their agent', () => {
  const w = world();
  w.directives.push({ id: 'd2', to: 'checker-gym', project: 'gym', from: 'ceo', read: true, picked_up_at: at(-120), timestamp: at(-121), text: 'Is T-4 ready?' });
  w.items.push({ id: 'q2', project: 'gym', agent: 'lead-gym', type: 'question', title: 'Button color', needs_me: true, status: 'open', reversible: true, timestamp: at(-300) });
  const r = plan(w, at(0));
  assert.match(JSON.stringify(r.actions), /checker-gym.*picked up but not answered/);
  assert.match(JSON.stringify(r.actions), /lead-gym.*four-hour default due/);
});

test('A claim held by a stopped agent goes to the lead', () => {
  const w = world(); agent(w, 'builder-gym').state = 'stopped';
  assert.match(JSON.stringify(plan(w, at(0)).actions), /lead-gym.*T-5 is in progress but builder-gym is stopped/);
});

test('To-do cards never default; finished, moved and released projects are left alone', () => {
  const w = world();
  w.items.push({ id: 'td', project: 'gym', agent: 'lead-gym', type: 'approval', title: 'To do for you: add the API key', needs_me: true, status: 'open', reversible: true, timestamp: at(-600) });
  assert.ok(!JSON.stringify(plan(w, at(0)).actions).includes('four-hour default'), 'to-do card defaulted');
  const w2 = world(); for (const t of w2.tasks) Object.assign(t, { status: 'done', updated_at: at(-100) });
  Object.assign(agent(w2, 'builder-gym'), { state: 'resting', current_task: '' });
  w2.items.push({ id: 'rel', project: 'gym', agent: 'lead-gym', type: 'delivery', title: 'Release', needs_me: false, status: 'acknowledged', timestamp: at(-50) });
  assert.ok(!JSON.stringify(plan(w2, at(0)).actions).includes('release card'), 'asked for a second release card');
  const w3 = world(); w3.projects[0].archived = true;
  w3.directives.push({ id: 'd9', to: 'lead-gym', project: 'gym', read: false, timestamp: at(-400) });
  assert.deepEqual(plan(w3, at(0)).actions, [], 'moved project woken');
});

console.log(`\n${passed} of ${passed + failed} coordinator tests passed`);
if (failed) process.exit(1);
