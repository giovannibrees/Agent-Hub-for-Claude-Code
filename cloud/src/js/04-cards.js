function bulletsHtml(it) {
  const b = arr(it.bullets);
  if (!b.length) return '';
  const recs = arr(it.recommendations);
  const strip = (x) => String(x).replace(/^\s*\d+[.)]\s*/, '');
  if (recs.length > 1 && recs.length === b.length) {
    return `<ol>${b.map((x, i) => `<li>${esc(strip(x))}<span class="rec-n">Recommended: ${esc(recs[i])}</span></li>`).join('')}</ol>`;
  }
  return b.every((x) => /^\s*\d+[.)]\s/.test(x)) ? `<ol>${b.map((x) => `<li>${esc(strip(x))}</li>`).join('')}</ol>` : `<ul>${b.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
}

function safeUrl(u) {
  const s = String(u || '');
  if (/^(https?:\/\/|\/_blob\/)/.test(s)) return s;
  // Only the demo page embeds its sample screenshots; the live hub never accepts data URLs.
  return window.HUB_DEMO && /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : '';
}

function attachmentsHtml(it) {
  const out = [];
  for (const a of arr(it.attachments)) {
    const url = safeUrl(typeof a === 'string' ? a : a.url);
    const name = (typeof a === 'object' && a.name) || url.split('/').pop();
    const isImg = (typeof a === 'object' && a.kind === 'image') || /\.(png|jpe?g|gif|webp|svg)(\?|$)/i.test(url) || url.startsWith('/_blob/');
    if (!url) continue;
    out.push(isImg ? `<a class="shot" href="${esc(url)}" target="_blank" rel="noopener"><img src="${esc(url)}" alt="${esc(name)}" loading="lazy"></a>`
      : `<p><a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a></p>`);
  }
  const colors = arr(it.colors).filter((c) => c && /^#?[0-9a-f]{3,8}$/i.test(String(c.hex || '')));
  if (colors.length) {
    out.push(`<div class="tablewrap"><table class="colors"><thead><tr><th></th><th>Name</th><th>Hex</th><th>Use</th></tr></thead><tbody>${colors.map((c) => {
      const hex = String(c.hex).startsWith('#') ? c.hex : `#${c.hex}`;
      return `<tr><td><span class="swatch" style="background:${esc(hex)}"></span></td><td>${esc(c.name || '')}</td><td class="hex">${esc(hex)}</td><td>${esc(c.usage || c.use || '')}</td></tr>`;
    }).join('')}</tbody></table></div>`);
  }
  return out.join('');
}

// Evidence on a delivery. Structured results (proof.tests = {result: 'pass'}) win; a free-text
// line only counts when it names the check and reads as a pass ("Tests failed" never does).
const FAIL_WORDS = /\b(fail(ed|ing|s|ure)?|pending|skipped|not run|errors?|red|todo|missing|blocked|broken)\b/i;
function evidence(it, kind) {
  const p = (it.proof && it.proof[kind]) || null;
  if (p) {
    const r = typeof p === 'object' ? p.result : p;
    // Evidence for another commit is stale: it does not cover this release.
    const stale = typeof p === 'object' && p.commit && it.commit && String(p.commit).slice(0, 7) !== String(it.commit).slice(0, 7);
    return { ok: r === 'pass' && !stale, structured: true, text: `${(typeof p === 'object' && p.summary) || String(r || '')}${stale ? ' (for another commit)' : ''}` };
  }
  const re = { tests: /test|e2e|playwright|vitest|jest/i, security: /security|sweep/i, ci: /\bci\b/i }[kind];
  const line = arr(it.verification).find((v) => re.test(v));
  if (!line) return { ok: false, text: '' };
  return { ok: !FAIL_WORDS.test(String(line).replace(/\b0 (failed|failures|errors?|critical|high)\b/gi, '')), text: line };
}
function taskPassed(t) { return t.status === 'done' && arr(t.checks_required).every((k) => (t.checks || {})[k] && t.checks[k].result === 'pass'); }
const releaseTasks = (project) => S.tasks.filter((t) => t.project === project && t.status !== 'backlog');
// Ship it only for the lead's final release card of one commit, with every check passed.
function shipCheck(it) {
  const proj = S.projects.find((p) => p.name === it.project) || {};
  const why = [];
  if (it.type !== 'delivery') why.push('not a delivery');
  if (!it.release) why.push('not the lead\'s final release card');
  else if (proj.lead && it.agent !== proj.lead) why.push('not posted by the lead');
  if (!it.commit) why.push('no release commit');
  const tasks = releaseTasks(it.project);
  const passed = tasks.filter(taskPassed).length;
  if (!tasks.length || passed < tasks.length) why.push(`${passed} of ${tasks.length} tasks passed their checks`);
  // Only structured results for this commit authorize a release; free text explains, never approves.
  const tests = evidence(it, 'tests'); const sec = evidence(it, 'security');
  if (!tests.ok || !tests.structured) why.push('no passed test result for this commit');
  if (!sec.ok || !sec.structured) why.push('no passed security sweep for this commit');
  // The newest CI signal wins: a failing or running check on the pull request beats older card evidence.
  const prCi = it.pr && it.pr.ci;
  const proofCi = it.proof && it.proof.ci ? (it.proof.ci.result || it.proof.ci) : null;
  if (prCi && prCi !== 'pass') why.push(`CI ${prCi}`);
  else if (proofCi && proofCi !== 'pass') why.push(`CI ${proofCi}`);
  const req = requirementGaps(it.project);
  if (req.total && req.missing.length) why.push(`${req.missing.length} of ${req.total} requirements without evidence`);
  if (it.pr && it.pr.merged) why.push('already merged');
  return { ok: !why.length, why };
}

// Requirement tracing: each task's acceptance criteria can be {id, text, test, result, commit}.
// A criterion has evidence when its test passed and names the merged commit.
function requirementGaps(project) {
  const crit = releaseTasks(project).flatMap((t) => arr(t.acceptance).filter((a) => a && typeof a === 'object' && a.id).map((a) => Object.assign({ task: t.id }, a)));
  return { total: crit.length, missing: crit.filter((a) => !(a.result === 'pass' && a.commit)).map((a) => `${a.id} (${a.task})`) };
}

// Tasks a decision holds up: from the card's own list and from tasks' blocked_by.
function heldTasks(it) {
  const held = new Set(arr(it.blocks).map((x) => String(x).split(' ')[0]));
  for (const t of S.tasks) if (t.status !== 'done' && arr(t.blocked_by).some((b) => (b && typeof b === 'object' ? b.id : b) === it.id)) held.add(t.id);
  return [...held];
}
// The last blocker: every other path in the project has run out, so this card now holds the team up.
function lastBlocker(it) {
  if (!(it.needs_me && it.status === 'open') || !heldTasks(it).length) return false;
  const tasks = S.tasks.filter((t) => t.project === it.project);
  return !tasks.some((t) => ['in-progress', 'review'].includes(t.status) || taskEligible(t, tasks));
}
function effUrgency(it) { return lastBlocker(it) ? 'now' : (it.urgency || (it.priority === 'high' ? 'now' : 'today')); }
function blocksHtml(it) {
  const held = heldTasks(it);
  const live = new Set(S.tasks.filter((t) => t.project === it.project && t.status !== 'done').map((t) => t.id));
  const cont = arr(it.continues).map((x) => String(x).split(' ')[0]).filter((id) => live.has(id) || live.has(`${it.project}--${id}`));
  if (!held.length && !cont.length && !it.if_no_answer) return '';
  const bits = [{ now: 'Now', today: 'Today', info: 'Info' }[effUrgency(it)]];
  const last = lastBlocker(it);
  if (last) bits.push('Last blocker');
  if (held.length) bits.push(`${held.join(', ')} wait${held.length === 1 ? 's' : ''}`);
  if (cont.length && !last) bits.push(`${cont.join(', ')} continue${cont.length === 1 ? 's' : ''}`);
  return `<p class="blocks">${bits.map(esc).join(' · ')}${it.if_no_answer ? `<br><span class="hint">If you do not answer: ${esc(it.if_no_answer)}</span>` : ''}</p>`;
}

// Proof of work: what a delivery shows before the CEO ships it. Each line is checked by the page.
function proofHtml(it) {
  const tasks = releaseTasks(it.project);
  const passed = tasks.filter(taskPassed);
  const shots = arr(it.attachments).filter((a) => a && a.kind === 'image');
  const preview = it.preview_url || (it.pr && it.pr.url) || arr(it.links)[0];
  const tests = evidence(it, 'tests');
  const sec = evidence(it, 'security');
  const req = requirementGaps(it.project);
  const rows = [
    [tests.ok && tests.structured, 'Tests passed', tests.text],
    [tasks.length > 0 && passed.length === tasks.length, 'Every task passed its checks', tasks.length ? `${passed.length} of ${tasks.length} tasks` : 'no tasks recorded'],
    [sec.ok && sec.structured, 'Security sweep passed', sec.text],
    [req.total > 0 && !req.missing.length, 'Every requirement has evidence', req.total ? `${req.total - req.missing.length} of ${req.total}${req.missing.length ? `; missing: ${req.missing.slice(0, 4).join(', ')}` : ''}` : 'requirements not traced'],
    [!!preview, 'Something to click through', preview ? host(preview) : ''],
    [shots.length > 0, 'Screenshots', shots.length ? `${shots.length} attached` : ''],
  ];
  const missing = rows.filter((r) => !r[0]).map((r) => r[1].toLowerCase());
  return `<div class="proof"><p class="proof-title">Proof of work${missing.length ? ` <span class="chip soft">missing: ${esc(missing.join(', '))}</span>` : ' <span class="chip ok">complete</span>'}</p>
    <ul>${rows.map(([ok, label, detail]) => `<li class="${ok ? 'yes' : 'no'}"><span class="mark" aria-hidden="true">${ok ? '✓' : '–'}</span><span>${esc(label)}${detail ? `<span class="hint"> · ${esc(detail)}</span>` : ''}</span></li>`).join('')}</ul></div>`;
}

let REPLACED = new Set();
function cardHtml(it, opts) {
  opts = opts || {};
  const superseded = REPLACED.has(it.id);
  const meta = [TYPE_LABEL[it.type] || it.type, it.agent, it.project, ago(it.timestamp)];
  if (it.type === 'handover' && it.to_agent) meta.splice(2, 0, `to ${it.to_agent}`);
  if (it.task) meta.push(`task ${it.task}`);
  if (it.reply_to) meta.push('follow-up');
  if (superseded) meta.push('replaced by a newer version');
  const parts = [`<h3>${esc(it.title)}</h3>`,
    `<p class="meta"><span class="chip">${esc(TYPE_LABEL[it.type] || it.type)}</span>${it.needs_me && it.status === 'open' && projectPrio(it.project) === 'P1' ? '<span class="chip soft">P1 project</span>' : ''}${it.priority === 'high' ? '<span class="chip hot">High priority</span>' : ''}${it.change ? `<span class="chip soft">Scope change: ${esc(it.change)}</span>` : ''}<span>${meta.slice(1).map(esc).join(' · ')}</span></p>`,
    bulletsHtml(it), blocksHtml(it)];
  const links = arr(it.links);
  if (links.length) parts.push(`<ul>${links.map((l) => { const u = safeUrl(l); return `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>` : esc(l)}</li>`; }).join('')}</ul>`);
  const gh = githubHtml(it);
  if (gh) parts.push(`<p class="gh-line">${gh}</p>`);
  if (arr(it.verification).length) parts.push(`<ul class="evidence">${arr(it.verification).map((v) => `<li>${esc(v)}</li>`).join('')}</ul>`);
  if (it.type === 'delivery' && it.status === 'open') parts.push(proofHtml(it));
  parts.push(attachmentsHtml(it));
  // A replaced card is read-only everywhere, search results included: answer the newer version.
  const open = it.needs_me && it.status === 'open' && !superseded;
  if (superseded && it.needs_me && it.status === 'open') parts.push('<p class="hint">Replaced by a newer version of this card. Answer that one.</p>');
  const batched = arr(it.recommendations).length > 1;
  if (it.recommendation && !(batched && open)) parts.push(`<div class="rec"><strong>Recommendation:</strong> ${esc(it.recommendation)}</div>`);
  if (batched && open) parts.push('<div class="rec"><strong>Approve</strong> accepts every numbered recommendation above.</div>');
  const v = violations(it);
  if (v.length) parts.push(`<p class="violation">Protocol: ${esc(v.join(', '))}</p>`);
  if (hasHidden(it)) parts.push('<p class="violation">Hidden characters were removed from this card. They can hide instructions from you: read it carefully before you approve.</p>');
  if (open) {
    if (it.reversible === true && !it.change) {
      const at = it.auto_proceed_at || new Date(ms(it.timestamp) + 4 * 3600e3).toISOString();
      const left = until(at);
      parts.push(`<p class="timer">${left ? `If you do not answer, the agent may go ahead with its recommendation after ${esc(hhmm(at))} (in ${left}), the next time it works.` : 'Past 4 hours: the agent goes ahead with its recommendation the next time it works, unless you answer first.'}</p>`);
    } else parts.push('<p class="timer">Not reversible: the agent waits for you.</p>');
    const ship = it.type === 'delivery' ? shipCheck(it) : null;
    const off = saving[it.id] ? ' disabled' : '';
    const pend = pendingAct[it.id];
    if (pend) parts.push(`<div class="undo" role="status"><span>${esc(DECISION_LABEL[pend.action] || pend.action)}: sending in a few seconds.</span><button class="btn" data-undo="${esc(it.id)}">Undo</button></div>`);
    else parts.push(`<div class="actions">
      ${ship && ship.ok ? `<button class="btn primary" data-act="ship" data-id="${esc(it.id)}"${off}>Ship it</button>` : ship ? '' : `<button class="btn primary" data-act="approve" data-id="${esc(it.id)}"${off}>Approve</button>`}
      <button class="btn" data-fb-open="${esc(it.id)}"${off}>Feedback</button>
      <button class="btn" data-act="more_info" data-id="${esc(it.id)}"${off}>More info</button>
      <button class="btn" data-act="reject" data-id="${esc(it.id)}"${off}>Not approved</button>
      ${isSnoozed(it) ? `<button class="btn" data-wake="${esc(it.id)}">Wake now</button>` : `<select class="snooze" data-snooze="${esc(it.id)}" aria-label="Snooze this card"${off}><option value="">Snooze</option><option value="1h">1 hour</option><option value="3h">3 hours</option><option value="tomorrow">Tomorrow 9:00</option><option value="monday">Monday 9:00</option></select>`}</div>`);
    if (ship && ship.ok && !pend) parts.push(`<p class="hint">Ship it deploys commit <strong>${esc(String(it.commit).slice(0, 7))}</strong> to <strong>${esc(host(it.target || (S.projects.find((p) => p.name === it.project) || {}).live_url || ''))}</strong>.</p>`);
    if (ship && !ship.ok && !pend) parts.push(`<p class="hint">Not ready to ship: ${esc(ship.why.join(', '))}. Use Feedback or More info to ask the lead; nothing is released from this card yet.</p>`);
    if (isSnoozed(it)) parts.push(`<p class="hint">Snoozed until ${esc(new Date(it.snoozed_until).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' }))}. Snoozing only hides the card here${it.reversible === true && !it.change ? '; the 4-hour clock keeps running' : ''}.</p>`);
    if (saving[it.id]) parts.push('<p class="hint" role="status">Saving your answer...</p>');
    if (saveErr[it.id]) parts.push(`<p class="error" role="alert">${esc(saveErr[it.id])}</p>`);
    if (Object.prototype.hasOwnProperty.call(drafts, it.id) && !pend) {
      const files = fbFiles[it.id] || [];
      parts.push(`<div class="row"><input type="text" id="fb-${esc(it.id)}" data-fb-input="${esc(it.id)}" value="${esc(drafts[it.id])}" placeholder="${arr(it.bullets).length > 1 ? '1 yes, 2 no, 3 use option B' : 'Your answer'}" maxlength="1000"><button class="btn primary" data-fb-send="${esc(it.id)}"${uploading[it.id] ? ' disabled' : ''}>Send</button></div>
        ${assetsCap ? `<div class="attach-row"><label class="btn attach">Attach files<input type="file" data-fb-file="${esc(it.id)}" multiple hidden accept="image/png,image/jpeg,image/gif,image/webp,application/pdf,text/plain,text/markdown"></label>
          ${files.map((f, n) => `<span class="file">${esc(f.name)} <button class="link" data-fb-unfile="${esc(it.id)}" data-n="${n}" aria-label="Remove ${esc(f.name)}">remove</button></span>`).join('')}
          ${uploading[it.id] ? '<span class="hint">Uploading...</span>' : ''}${uploadErr[it.id] ? `<span class="error">${esc(uploadErr[it.id])}</span>` : ''}</div>` : ''}
        ${arr(it.bullets).length > 1 ? '<p class="hint">Answer per number, for example: 1 yes, 2 no, 3 use option B</p>' : ''}`);
    }
  } else if (it.answer) {
    const un = unreadFor(it.id);
    const ans = S.unread.concat(S.answersAll || []).find((x) => x.item_id === it.id) || {};
    const af = arr(it.answer.attachments || ans.attachments);
    parts.push(`<p class="answer"><strong>${esc(DECISION_LABEL[it.answer.decision] || it.answer.decision)}</strong> ${ago(it.answer.at)}${it.answer.text ? `: ${esc(it.answer.text)}` : ''}${af.length ? ` (${af.length} file${af.length === 1 ? '' : 's'} attached)` : ''}${un ? `<br><span class="hint">Not picked up yet${Date.now() - ms(it.answer.at) > 30 * 60000 ? '. The coordinator delivers it within the hour' : ''}.</span>` : ''}</p>`);
  }
  const proj = S.projects.find((p) => p.name === it.project) || {};
  const shipC = opts.ack && it.type === 'delivery' && it.status === 'open' ? shipCheck(it) : null;
  const shippable = shipC && shipC.ok && !superseded && (it.pr || proj.live_url || it.preview_url || arr(it.links).length);
  const shipPend = shippable && pendingAct[it.id];
  if (shipPend) parts.push(`<div class="undo" role="status"><span>Ship it: sending in a few seconds.</span><button class="btn" data-undo="${esc(it.id)}">Undo</button></div>`);
  else if (opts.ack) parts.push(`<div class="actions">${shippable ? `<button class="btn primary" data-act="ship" data-id="${esc(it.id)}">Ship it</button>` : ''}<button class="btn${shippable ? '' : ' primary'}" data-act="acknowledge" data-id="${esc(it.id)}">Acknowledge</button></div>${shippable ? `<p class="hint">Ship it deploys commit <strong>${esc(String(it.commit).slice(0, 7))}</strong> to <strong>${esc(host(it.target || proj.live_url || ''))}</strong> and checks the live site shows the change.</p>` : shipC && it.release && !shipC.ok ? `<p class="hint">Not ready to ship: ${esc(shipC.why.join(', '))}.</p>` : ''}`);
  if (opts.ack && saveErr[it.id]) parts.push(`<p class="error" role="alert">${esc(saveErr[it.id])}</p>`);
  if (opts.idea) parts.push(`<div class="actions">${it.status === 'kept' ? '<span class="count">Kept for after the build</span>' : `<button class="btn" data-act="keep_idea" data-id="${esc(it.id)}">Keep for later</button>`}<button class="btn" data-act="acknowledge" data-id="${esc(it.id)}">Drop</button></div>`);
  const closed = !open && !opts.ack && !opts.idea && it.status !== 'info';
  return `<article class="card${open ? ' needs' : ''}${closed ? ' closed' : ''}" id="card-${esc(it.id)}" data-card="${esc(it.id)}">${parts.join('')}</article>`;
}

function section(id, list, empty, opts) {
  document.getElementById(id).innerHTML = list.length ? list.map((i) => cardHtml(i, opts)).join('') : (empty ? `<p class="empty">${empty}</p>` : '');
}

// Project tabs: the page shows one project at a time (or all). The choice is remembered per browser.
let curProject = null;
function loadProjectChoice() { try { return localStorage.getItem('hub-project'); } catch (e) { return null; } }
function saveProjectChoice(v) { try { localStorage.setItem('hub-project', v); } catch (e) { /* not kept */ } }
function pickProject() {
  const names = S.projects.map((p) => p.name);
  if (curProject === null) curProject = loadProjectChoice();
  if (curProject === null || (curProject && !names.includes(curProject))) {
    const live = S.projects.filter((p) => p.phase !== 'complete' && p.created_at).sort((a, b) => ms(b.created_at) - ms(a.created_at));
    curProject = names.length > 1 ? ((live[0] || {}).name || '') : '';
  }
}
function renderTabs() {
  const nav = document.getElementById('ptabs');
  nav.hidden = S.projects.length < 2;
  if (nav.hidden) return;
  const needN = (name) => S.items.filter((i) => i.needs_me && i.status === 'open' && !isSnoozed(i) && (!name || i.project === name)).length;
  const order = S.projects.slice().sort((a, b) => (a.phase === 'complete') - (b.phase === 'complete') || ms(b.created_at) - ms(a.created_at));
  const tab = (name, label, extra) => { const n = needN(name); return `<button type="button" class="ptab${curProject === name ? ' on' : ''}${extra || ''}" data-ptab="${esc(name)}" aria-pressed="${curProject === name}">${esc(label)}${n ? ` <span class="badge">${n}</span>` : ''}</button>`; };
  nav.innerHTML = tab('', 'All projects') + order.map((p) => tab(p.name, p.name, p.phase === 'complete' ? ' done' : '')).join('');
}
// A card that a newer card replies to (a new design after feedback, an answer to More info) is
// replaced: it is hidden everywhere except search results.
function replacedIds(items) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const NEW_VERSION = ['approval', 'question', 'delivery'];
  return new Set(items.filter((i) => i.reply_to && byId.has(i.reply_to)).filter((i) => {
    const old = byId.get(i.reply_to);
    // A new card of the same kind replaces the old one. Any other reply (a status) only hides
    // the old card once it is closed, so an open question never disappears.
    return NEW_VERSION.includes(i.type) || !(old.needs_me && old.status === 'open');
  }).map((i) => i.reply_to));
}
// Alerts link to <hub>#card-<id>: scroll to that card once it is on the page and highlight it.
let linkedCard = (location.hash || '').replace(/^#/, '');
window.addEventListener('hashchange', () => { linkedCard = (location.hash || '').replace(/^#/, ''); render(); });
function showLinkedCard() {
  if (!/^card-/.test(linkedCard)) return;
  const el = document.getElementById(linkedCard);
  if (!el) return;
  linkedCard = '';
  el.classList.add('flash');
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  setTimeout(() => el.classList.remove('flash'), 2600);
}
let focusMode = false;
try { focusMode = localStorage.getItem('hub-focus') === '1'; } catch (e) { /* storage blocked */ }
function applyFocus() {
  document.body.classList.toggle('focus', focusMode);
  const b = document.getElementById('focus-toggle');
  if (b) { b.textContent = focusMode ? 'Show everything' : 'Only what needs me'; b.setAttribute('aria-pressed', String(focusMode)); }
}

// First-run checklist: what this hub needs before agents can work. Hidden once done or dismissed.
let setupState = { relay: null };
let setupHidden = false;
try { setupHidden = localStorage.getItem('hub-setup-hidden') === '1'; } catch (e) { /* storage blocked */ }
async function checkSetup() {
  if (!db || window.HUB_DEMO) return;
  try { const r = await db.doc('config/alert-relay').get(); setupState.relay = r.exists; } catch (e) { setupState.relay = false; }
  render();
}
function renderSetup() {
  const el = document.getElementById('setup');
  if (!el) return;
  const steps = [
    [!!db && document.getElementById('perm').hidden, 'Allow saving', 'Open this page on claude.ai while signed in and allow its database when asked, so your answers are saved.'],
    [!!mcp, 'Allow the Claude Code Remote connector', 'Allow it when the page asks (or in the page\'s Permissions menu). It lets the page start agents, read their costs and wake them when you answer.'],
    [setupState.relay === true, 'Phone alerts', 'Ask Claude Code: "Create the Agent Hub alert relay from docs/MANUAL.md" so cards that need you reach your phone and email.'],
    [S.projects.length > 0, 'Add your first project', 'Press Add project, describe what you want built, and start the agents.'],
  ];
  const left = steps.filter((s) => !s[0]).length;
  el.hidden = window.HUB_DEMO || setupHidden || left === 0 || setupState.relay === null;
  if (el.hidden) return;
  document.getElementById('setup-list').innerHTML = steps.map(([ok, title, how]) => `<li class="${ok ? 'done' : 'todo'}"><span class="mark" aria-hidden="true">${ok ? '✓' : ''}</span><span><strong>${esc(title)}</strong>${ok ? '' : `<br><span class="hint">${esc(how)}</span>`}</span></li>`).join('');
}

let rulesRev = null; // revision of config/protocol in this hub's database
function renderRulesBanner() {
  const el = document.getElementById('rules-banner');
  if (!el) return;
  const stale = !window.HUB_DEMO && rulesRev !== null && !/PLACEHOLDER/.test(PAGE_RULES_REV) && rulesRev !== PAGE_RULES_REV;
  el.hidden = !stale;
  if (stale) el.innerHTML = `This hub's rules (version ${esc(rulesRev || 'unknown')}) are older than this page (version ${esc(PAGE_RULES_REV)}). Agents follow the rules in the hub, so new behavior is not active yet. Ask Claude Code: "Update the Agent Hub rules in ${esc(HUB_URL)} from the repo and show me what changes."`;
}

function render() {
  renderSetup();
  renderRulesBanner();
  applyFocus();
  setTimeout(showLinkedCard, 0);
  pickProject();
  renderTabs();
  const keep = { items: S.items, agents: S.agents, projects: S.projects, tasks: S.tasks, unread: S.unread, personas: S.personas, directives: S.directives };
  REPLACED = replacedIds(keep.items);
  // Search shows replaced cards too, read-only; everywhere else they are hidden.
  const replaced = clean(searchQ).trim() ? new Set() : REPLACED;
  S.items = keep.items.filter((i) => !replaced.has(i.id));
  if (curProject) {
    const mine = (x) => (x.project || '') === curProject;
    S.items = S.items.filter(mine); S.agents = keep.agents.filter(mine); S.projects = keep.projects.filter((p) => p.name === curProject);
    S.tasks = keep.tasks.filter(mine); S.unread = keep.unread.filter(mine); S.personas = keep.personas.filter(mine); S.directives = arr(keep.directives).filter(mine);
  }
  try { renderView(); } finally { Object.assign(S, keep); }
}
function renderView() {
  const a = document.activeElement;
  const focusId = a && a.id && (a.dataset.fbInput || a.dataset.msgInput || a.dataset.pf || a.dataset.budget || a.dataset.search) && a.tagName === 'INPUT' ? a.id : null;
  const caret = focusId ? a.selectionStart : null;

  renderFilters(); renderAgents(); renderProjects(); renderDigest(); renderProgress();
  const items = S.items.filter(passes);
  const allItems = S.items; // Needs you, deliveries, flags and ideas are never hidden by filters
  const openNeeds = allItems.filter((i) => i.needs_me && i.status === 'open' && !REPLACED.has(i.id));
  const snoozedList = openNeeds.filter(isSnoozed).sort((x, y) => ms(x.snoozed_until) - ms(y.snoozed_until));
  // Urgency first (now, today, info; a last blocker counts as now), then project priority.
  const needs = openNeeds.filter((i) => !isSnoozed(i)).sort((x, y) =>
    (URGENCY_RANK[effUrgency(x)] - URGENCY_RANK[effUrgency(y)])
    || (PRIO_RANK[projectPrio(x.project)] - PRIO_RANK[projectPrio(y.project)])
    || ((x.priority === 'high' ? 0 : 1) - (y.priority === 'high' ? 0 : 1))
    || (ms(x.timestamp) - ms(y.timestamp)));
  const deliveries = allItems.filter((i) => i.type === 'delivery' && i.status === 'open');
  const flags = allItems.filter((i) => i.type === 'audit' && i.priority === 'high' && i.status === 'info');
  const ideas = allItems.filter((i) => i.type === 'idea' && ['parked', 'kept'].includes(i.status));
  const used = new Set([...needs, ...deliveries, ...flags, ...ideas].map((i) => i.id));
  const snoozedIds = new Set(snoozedList.map((i) => i.id));
  const words = clean(searchQ).toLowerCase().split(/\s+/).filter(Boolean);
  const hay = (i) => [i.title, i.agent, i.project, i.recommendation, ...arr(i.bullets), ...arr(i.recommendations), i.answer && i.answer.text].map((x) => clean(x).toLowerCase()).join(' ');
  const feed = words.length
    ? allItems.filter((i) => words.every((w) => hay(i).includes(w))).sort((x, y) => ms(y.timestamp) - ms(x.timestamp))
    : items.filter((i) => !used.has(i.id) && !snoozedIds.has(i.id) && i.type !== 'idea');
  const old = (i) => Date.now() - ms(i.timestamp) > 3 * 86400e3;

  const all = needs.length;
  const badge = document.getElementById('needs-count');
  badge.textContent = all;
  document.getElementById('tile-needs').classList.toggle('hot', all > 0);
  document.getElementById('t-running').textContent = S.agents.filter(isWorking).length;
  document.getElementById('t-running-label').textContent = S.agents.length ? `of ${S.agents.length} agents working` : 'Agents working';
  document.getElementById('t-deliveries').textContent = S.items.filter((i) => i.type === 'delivery' && i.status === 'open').length;
  document.getElementById('t-ideas').textContent = S.items.filter((i) => i.type === 'idea' && ['parked', 'kept'].includes(i.status)).length;
  document.title = all ? `(${all}) ${BASE_TITLE}` : BASE_TITLE;

  section('needs', needs, snoozedList.length ? 'Nothing needs you right now, apart from snoozed cards.' : 'Nothing needs you right now.');
  document.getElementById('snoozed-wrap').hidden = !snoozedList.length;
  document.getElementById('snoozed-count').textContent = snoozedList.length || '';
  section('snoozed', snoozedList, '');
  for (const [key, list] of [['deliveries', deliveries], ['flags', flags]]) {
    const recent = list.filter((i) => !old(i));
    const older = list.filter(old);
    document.getElementById(`${key}-block`).hidden = !list.length;
    section(key, recent, older.length ? 'Nothing from the last 3 days.' : '', { ack: true });
    document.getElementById(`${key}-old-wrap`).hidden = !older.length;
    document.getElementById(`${key}-old-count`).textContent = older.length || '';
    section(`${key}-old`, older, '', { ack: true });
  }
  document.getElementById('deliveries-count').textContent = deliveries.length ? `${deliveries.length} to review` : '';
  document.getElementById('flags-count').textContent = flags.length || '';
  section('feed', feed.slice(0, 150), words.length ? `No cards match "${esc(searchQ.trim())}". Search covers the cards loaded on this page: everything open and the latest 300.` : S.items.length ? 'No items match these filters.' : 'Agents’ updates appear here, newest first.');
  renderLimitBanner();
  document.getElementById('ideas-count').textContent = ideas.length;
  const building = S.projects.filter((p) => p.phase !== 'complete').map((p) => p.name);
  document.getElementById('ideas-note').textContent = building.length || !S.projects.length
    ? 'New ideas and unplanned features wait here until the build is complete. Nothing here gets built without you.'
    : 'Builds are complete. Review these ideas and turn the ones you want into a new project.';
  section('ideas', ideas, 'No parked ideas.', { idea: true });
  const closedOld = S.items.filter((i) => ['answered', 'acknowledged', 'archived', 'auto_resolved', 'accepted', 'info'].includes(i.status) && Date.now() - ms(i.timestamp) > 30 * 864e5);
  document.getElementById('maintenance').innerHTML = closedOld.length ? `${closedOld.length} closed items are older than 30 days. <button class="link" id="prune">${isArmed('prune') ? 'Click again to delete them for good' : 'Delete them'}</button>` : '';

  if (focusId) { const el = document.getElementById(focusId); if (el) { el.focus(); if (caret != null) el.setSelectionRange(caret, caret); } }
  const live = document.getElementById('refreshed'); live.classList.remove('off'); live.textContent = `Live · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

