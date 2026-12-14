// Regression checks from the follow-up review of Agent Hub 145881d; all must pass. Run from the repository root with Node and
// the project's Playwright installed. PLAYWRIGHT_CHROMIUM_PATH is optional.
// Tests run against the built HTML and its in-memory demo only. All network requests are blocked.
// A failed assertion describes a behavior that still needs attention.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const { chromium } = createRequire(resolve('package.json'))('playwright');
const source = path => readFileSync(resolve(path), 'utf8');
const pageHTML = source('cloud/agent-hub.html').replace('HUB_URL_PLACEHOLDER', 'https://example.test/hub')
  .replace('</title>', () => '</title><script>window.HUB_FAULTS={mcpDelay:0};window.HUB_UNDO_MS=100;</script>' +
    '<script>' + source('demo/demo-db.js') + '</script><script>' + source('demo/data.js') + '</script>');
const checks = [];
const test = (name, fn) => checks.push([name, fn]);
const exe = process.env.PLAYWRIGHT_CHROMIUM_PATH;
const browser = await chromium.launch(exe ? {executablePath:exe} : {});

async function settle(p) {
  await p.evaluate(() => new Promise(resolve => setTimeout(resolve, 20)));
}
async function update(p, path, changes) {
  await p.evaluate(async ([path,data]) => (await window.HUB_DEMO.use('db')).doc(path).update(data), [path,changes]);
  await settle(p);
}
async function answer(p,id,action) {
  await p.evaluate(([id,action]) => act(id,action,'',cardSig(S.items.find(it=>it.id===id))),[id,action]);
  await settle(p);
  return p.evaluate(async id => (await (await window.HUB_DEMO.use('db')).doc('answers/'+id).get()).data(), id);
}
async function finishTasks(p) {
  await p.evaluate(async () => {
    const db = await window.HUB_DEMO.use('db');
    for (const t of S.tasks.filter(t => t.project==='gym-app')) {
      const checks = Object.fromEntries(t.checks_required.map(k=>[k,{result:'pass'}]));
      const pr = t.pr ? {...t.pr,ci:'pass'} : null;
      await db.doc('tasks/'+t.id).update({status:'done',blocked_by:[],checks,pr});
    }
    for (const id of ['i1','i3']) await db.doc('items/'+id).update({status:'answered',needs_me:false,answer:{decision:'approve'}});
  });
  await p.waitForFunction(()=>S.tasks.filter(t=>t.project==='gym-app').every(t=>t.status==='done'));
  await settle(p);
}
const shipButton = '#deliveries [data-card="i4"] [data-act="ship"]';
const ready = p => p.evaluate(()=>taskEligible(S.tasks.find(t=>t.id==='T-7'),S.tasks.filter(t=>t.project==='gym-app')));
const cost = p => p.evaluate(()=>Number(projectSpent(S.projects.find(x=>x.name==='gym-app')).toFixed(2)));

test('Control | An open payment decision blocks T-7', async p => {
  assert.equal(await ready(p),false);
});
for (const action of ['more_info','reject']) {
  test('T-7 stays blocked after '+action+' until a resolution or replan', async p => {
    const result = await answer(p,'i1',action);
    assert.equal(result?.decision,action);
    assert.equal(await ready(p),false,'The dashboard evaluates T-7 as eligible');
  });
}
test('A missing prerequisite cannot count as completed', async p => {
  await update(p,'tasks/T-7',{blocked_by:[],depends_on:['T-404']});
  assert.equal(await ready(p),false,'T-7 became eligible without T-404');
});
test('Last blocker text does not say finished tasks are still continuing', async p => {
  for (const id of ['T-4','T-5','T-6','T-8']) await update(p,'tasks/'+id,{status:'done'});
  const label=await p.locator('#needs [data-card="i1"] .blocks').innerText();
  assert.match(label,/Last blocker/);
  assert.doesNotMatch(label,/T-5, T-6 continue/);
});
test('Control | Ship it is hidden for 3 of 8 passing tasks', async p => {
  assert.equal(await p.locator(shipButton).count(),0);
});
test('Control | The normal release fixture works after checks pass', async p => {
  await finishTasks(p);
  assert.equal(await p.locator(shipButton).count(),1);
});
test('A release in Needs you shows the commit and target beside Ship it', async p => {
  await finishTasks(p);
  await update(p,'items/i4',{needs_me:true});
  const card=p.locator('#needs [data-card="i4"]');
  await card.locator('[data-act="ship"]').waitFor({state:'visible'});
  const text=await card.innerText();
  const missing=['4f2c9a1','book.fitclub.example'].filter(part=>!text.includes(part));
  assert.equal(missing.length,0,'Missing from the approval card: '+missing.join(', '));
});
test('A failing PR check takes precedence over older passing card evidence', async p => {
  await finishTasks(p);
  await p.evaluate(async () => {
    const db=await window.HUB_DEMO.use('db');
    const card=(await db.doc('items/i4').get()).data();
    await db.doc('items/i4').update({pr:{...card.pr,ci:'fail',checked_at:new Date().toISOString()}});
  });
  await p.waitForFunction(()=>S.items.find(x=>x.id==='i4').pr.ci==='fail');
  assert.equal(await p.locator(shipButton).count(),0,'Ship it appeared while the PR showed CI failed');
});
test('Unfinished test and sweep descriptions do not authorize a release', async p => {
  await finishTasks(p);
  await update(p,'items/i4',{proof:null,verification:['Tests running','Security sweep in progress']});
  assert.equal(await p.locator(shipButton).count(),0,'Ship it appeared without final proof');
});
test('Accept on an unready delivery records no instruction to proceed', async p => {
  await update(p,'items/i4',{needs_me:true});
  const button=p.locator('#needs [data-card="i4"]').getByRole('button',{name:'Accept',exact:true});
  if (!await button.count()) {
    assert.equal(await p.locator('#needs [data-card="i4"] [data-act="approve"]').count(),0);
    return;
  }
  await button.click();
  await p.waitForFunction(()=>!pendingAct.i4 && !saving.i4);
  const a=await p.evaluate(async()=> (await (await window.HUB_DEMO.use('db')).doc('answers/i4').get()).data());
  assert.notEqual(a?.decision,'approve',a?.meaning || 'Accept stored an approval');
});
test('A target change during Undo invalidates a release decision', async p => {
  await finishTasks(p);
  await p.evaluate(async () => {
    const db=await window.HUB_DEMO.use('db');
    document.querySelector('#deliveries [data-card="i4"] [data-act="ship"]').click();
    await db.doc('items/i4').update({target:'replacement.example'});
  });
  await p.waitForFunction(()=>!pendingAct.i4 && !saving.i4);
  const saved=await p.evaluate(async()=> (await (await window.HUB_DEMO.use('db')).doc('answers/i4').get()).data());
  assert.notEqual(saved?.decision,'ship','The old click was recorded after the target changed');
});
test('A design color change during Undo needs a new review', async p => {
  await p.evaluate(async () => {
    const db=await window.HUB_DEMO.use('db');
    document.querySelector('#needs [data-card="i2"] [data-act="approve"]').click();
    await db.doc('items/i2').update({colors:[{name:'Primary',hex:'#00aa00',usage:'Headings'}]});
  });
  await p.waitForFunction(()=>!pendingAct.i2 && !saving.i2);
  const a=await p.evaluate(async()=> (await (await window.HUB_DEMO.use('db')).doc('answers/i2').get()).data());
  assert.notEqual(a?.decision,'approve','Approved a different color palette');
});
test('A lock service error cannot be treated as a successful lock', async p => {
  await p.evaluate(async () => {
    const db = await window.HUB_DEMO.use('db');
    const orig = db.doc;
    db.doc=path=>{
      const ref=orig(path);
      if (path==='items/i1') ref.acquire=async()=>{throw new Error('simulated lock timeout')};
      return ref;
    };
  });
  const a=await answer(p,'i1','approve');
  assert.notEqual(a?.decision,'approve','An approval was recorded despite an unconfirmed lock');
});
test('Losing the read-back after saving cannot leave an unread approval on an open card', async p => {
  const state=await p.evaluate(async()=>{
    const db=await window.HUB_DEMO.use('db');
    const orig=db.doc;
    let written=false, injected=false;
    db.doc=path=>{
      const ref=orig(path);
      if(path==='answers/i1'){
        const get=ref.get,set=ref.set;
        ref.set=async(...args)=>{await set(...args);written=true};
        ref.get=async()=>{
          if(written && !injected){injected=true;throw new Error('injected read timeout')}
          return get();
        };
      }
      return ref;
    };
    try {await act('i1','approve','',cardSig(S.items.find(it=>it.id==='i1')))}
    finally {db.doc=orig}
    const item=(await db.doc('items/i1').get()).data();
    const a=(await db.doc('answers/i1').get()).data();
    return {msg:saveErr.i1,status:item.status,unreadApproval:a?.decision==='approve' && a?.read===false};
  });
  assert.ok(!(state.status==='open' && state.unreadApproval),JSON.stringify(state));
});
test('A watchdog-style session change preserves the previous session cost', async p => {
  assert.equal(await cost(p),54.45);
  // Simulate the documented fresh-session update in docs/watchdog-prompt.md.
  await update(p,'agents/builder-gym-app',{session_id:'new_test_session',started_at:new Date().toISOString(),
    previous_session_id:'session_demo_b1',fresh_next:false});
  await p.evaluate(()=>refreshCosts());
  await p.waitForFunction(()=>S.agents.find(a=>a.agent==='builder-gym-app').cost_usd===0.4);
  assert.equal(await cost(p),54.85);
});
test('After reload a stored wake failure still offers a retry', async p => {
  // Seed the durable record with a failed wake, leaving in-memory state empty as after a reload.
  await update(p,'agents/reviewer-gym-app',{wake_error:'tool_error',wake_failed_at:new Date().toISOString()});
  assert.equal(await p.locator('[data-rewake="reviewer-gym-app"]').count(),1,'The Retry button was missing');
});

let failed=0;
try {
  for(const [name,fn] of checks){
    const p=await browser.newPage();
    p.setDefaultTimeout(5000);
    const errors=[];
    p.on('pageerror',e=>errors.push(String(e)));
    try {
      await p.route('**/*',r=>r.abort());
      await p.setContent(pageHTML);
      await p.waitForFunction(()=>S.tasks.length>=8 && S.items.some(i=>i.id==='i1') && costsRun && !costsBusy);
      await settle(p);
      await fn(p);
      assert.deepEqual(errors,[]);
      console.log('PASS', name);
    } catch (e) {
      failed++;
      console.log('FAIL',name,'\n    ',e.message,errors.length?errors:'');
    } finally {await p.close()}
  }
} finally {await browser.close()}
console.log(checks.length-failed,'passed,',failed,'failed');
process.exitCode=failed?1:0;
