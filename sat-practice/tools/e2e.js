// End-to-end check of the test engine with Playwright.
// Usage: node tools/e2e.js [testId] [baseUrl]
// Plays a whole test: RW1 all correct (-> harder RW2), RW2 partly answered then time forced
// to expire (auto-submit), Math M1 ~50% correct (-> easier M2), M2 all correct. Then checks
// the report numbers against an independent computation.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const T = process.argv[2] || 'A';
const BASE = process.argv[3] || 'http://localhost:8000/';
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', `test${T}.json`)));
const byMod = {};
data.questions.forEach(q => (byMod[q.module] = byMod[q.module] || []).push(q));
const fail = m => { console.error('FAIL:', m); process.exitCode = 1; };
const ok = m => console.log('ok  ', m);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(BASE + 'index.html');
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE + `test.html?t=${T}`);
  await page.click('#startBtn');

  async function answer(q, correct) {
    if (q.type === 'spr') {
      const wrong = '987654';
      await page.fill('#sprIn', correct ? q.answer : wrong);
    } else {
      const L = correct ? q.answer : ['A', 'B', 'C', 'D'].find(x => x !== q.answer);
      await page.click(`.choice[data-l="${L}"]`);
    }
  }
  async function playModule(mod, pattern, stopAfter) {
    const qs = byMod[mod];
    const n = await page.textContent('#navOpen');
    if (!n.includes(`of ${qs.length}`)) fail(`${mod}: expected ${qs.length} questions, nav says ${n}`);
    let expected = 0;
    for (let i = 0; i < qs.length; i++) {
      if (stopAfter != null && i >= stopAfter) break;
      const c = pattern(i);
      await answer(qs[i], c);
      if (c) expected++;
      if (i === 1) await page.click('#flagBtn');
      await page.click('#nextBtn');
    }
    return expected;
  }
  async function readRaw() {
    const t = await page.textContent('.bigscore');
    return parseInt(t.split('/')[0]);
  }

  // RW1: all correct -> hard
  const SCEN = process.env.SCEN || '1';
  const rw1pat = SCEN === '1' ? () => true : i => i % 3 === 0;
  let exp = await playModule('rw1', rw1pat);
  // test that a refresh keeps the state on the check page
  await page.reload();
  await page.waitForSelector('#submitMod');
  ok('refresh keeps progress (check page restored)');
  await page.click('#submitMod');
  let raw = await readRaw();
  raw === exp ? ok(`rw1 raw ${raw}`) : fail(`rw1 raw ${raw} expected ${exp}`);
  const rwRoute = exp / byMod.rw1.length >= 0.7 ? 'harder' : 'easier';
  (await page.textContent('#app')).includes(rwRoute) ? ok('route rw -> ' + rwRoute) : fail('rw route wrong');
  await page.click('#nextMod');
  const rw2 = rwRoute === 'harder' ? 'rw2h' : 'rw2e';
  const rw1exp = exp;
  exp = await playModule(rw2, () => true, 5);
  await page.evaluate(T2 => {
    const k = 'satprac-state-' + T2; const s = JSON.parse(localStorage.getItem(k));
    s.mods.rw2.deadline = Date.now() - 1000; localStorage.setItem(k, JSON.stringify(s));
  }, T);
  await page.reload();
  await page.waitForTimeout(1500); if (!(await page.$('#nextMod'))) console.log('DEBUG', (await page.textContent('body')).slice(0, 400), await page.evaluate(T2 => localStorage.getItem('satprac-state-' + T2).slice(0, 300), T));
  await page.waitForSelector('#nextMod', { timeout: 5000 });
  (await page.textContent('#app')).includes('submitted automatically') ? ok('auto-submit on timer expiry') : fail('no auto-submit message');
  raw = await readRaw();
  raw === exp ? ok(`${rw2} raw ${raw}`) : fail(`${rw2} raw ${raw} expected ${exp}`);
  await page.click('#nextMod');
  // break
  await page.waitForSelector('#skipBreak');
  ok('break screen shown');
  await page.click('#skipBreak');
  // timer visible
  await page.waitForTimeout(700); const tm = await page.textContent('#timer');
  /^3[45]:\d\d$/.test(tm) ? ok('math timer ' + tm) : fail('math timer text ' + tm);
  // M1 ~ every other correct -> easy
  const m1pat = SCEN === '1' ? (i => i % 2 === 0) : (i => i !== 3);
  exp = await playModule('m1', m1pat);
  const m1exp = exp;
  await page.click('#submitMod');
  raw = await readRaw();
  raw === exp ? ok(`m1 raw ${raw}`) : fail(`m1 raw ${raw} expected ${exp}`);
  const route = exp / byMod.m1.length >= 0.7 ? 'harder' : 'easier';
  (await page.textContent('#app')).includes(route) ? ok('route m -> ' + route) : fail('math route wrong');
  await page.click('#nextMod');
  const m2 = route === 'harder' ? 'm2h' : 'm2e';
  exp = await playModule(m2, () => true);
  await page.click('#submitMod');
  raw = await readRaw();
  raw === exp ? ok(`${m2} raw ${raw}`) : fail(`${m2} raw ${raw} expected ${exp}`);
  await page.click('#nextMod');
  await page.waitForSelector('text=score report');
  const txt = await page.textContent('#app');
  const rwRaw = rw1exp + 5, mRaw = m1exp + byMod[m2].length;
  txt.includes(`raw ${rwRaw}/54`) ? ok('report R&W raw ' + rwRaw) : fail('report R&W raw missing ' + rwRaw);
  txt.includes(`raw ${mRaw}/44`) ? ok('report Math raw ' + mRaw) : fail('report Math raw missing ' + mRaw);
  const nCards = await page.$$eval('.rq', e => e.length);
  nCards === 98 ? ok('review shows 98 questions') : fail('review cards ' + nCards);
  await page.selectOption('#fStatus', 'wrong');
  const nWrong = await page.$$eval('.rq', e => e.length);
  nWrong === 98 - rwRaw - mRaw ? ok('wrong filter ' + nWrong) : fail(`wrong filter ${nWrong} expected ${98 - rwRaw - mRaw}`);
  await page.selectOption('#fStatus', 'flagged');
  const nFlag = await page.$$eval('.rq', e => e.length);
  nFlag === 4 ? ok('flagged filter 4') : fail('flagged filter ' + nFlag);
  await page.screenshot({ path: process.env.SHOT || '/tmp/report.png', fullPage: false });
  // mobile check
  const mob = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await mob.goto(BASE + 'index.html');
  const w = await mob.evaluate(() => document.documentElement.scrollWidth);
  w <= 392 ? ok('mobile home no horizontal scroll') : fail('mobile width ' + w);
  if (errs.length) fail('console errors: ' + errs.join(' | ')); else ok('no console errors');
  await browser.close();
})();
