/* Test engine: runs one practice test (4 modules, adaptive Module 2), review, score report. */
(function () {
  const S = window.SAT;
  const params = new URLSearchParams(location.search);
  const TEST_ID = (params.get('t') || 'A').replace(/[^A-Za-z0-9_-]/g, '');
  const DATA_URL = 'data/test' + TEST_ID + '.json';
  const app = document.getElementById('app');
  let DATA = null, BYMOD = {}, ST = null, timerInt = null;
  let reviewFilter = { mod: 'all', skill: 'all', status: 'all' };

  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LETTERS = ['A', 'B', 'C', 'D'];

  function freshState() {
    const mods = {};
    S.SEQ.forEach(m => mods[m.key] = { answers: {}, flags: {}, elim: {}, cur: 0, deadline: null, submitted: false, timeUp: false });
    return { testId: TEST_ID, phase: 'intro', mi: 0, route: { rw: null, m: null }, mods, timerHidden: false, created: Date.now() };
  }
  function save() { S.saveState(TEST_ID, ST); }
  function seq() { return S.SEQ[ST.mi]; }
  function dataKey(seqKey) {
    if (seqKey === 'rw2') return ST.route.rw ? 'rw2' + ST.route.rw : null;
    if (seqKey === 'm2') return ST.route.m ? 'm2' + ST.route.m : null;
    return seqKey;
  }
  function questionsFor(seqKey) { const k = dataKey(seqKey); return k ? (BYMOD[k] || []) : []; }

  /* ---------- scoring ---------- */
  function modResult(seqKey) {
    const qs = questionsFor(seqKey), m = ST.mods[seqKey];
    let c = 0; qs.forEach(q => { if (S.isCorrect(q, m.answers[q.id])) c++; });
    return { correct: c, total: qs.length };
  }
  function routeFor(seqKey) {
    const r = modResult(seqKey);
    return r.total && r.correct / r.total >= S.ROUTE_THRESHOLD ? 'h' : 'e';
  }

  /* ---------- boot ---------- */
  fetch(DATA_URL, { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(d => {
    DATA = d;
    d.questions.forEach(q => (BYMOD[q.module] = BYMOD[q.module] || []).push(q));
    document.title = d.title + ' — SAT Practice';
    ST = S.loadState(TEST_ID) || freshState();
    if (ST.version && ST.version !== d.version && ST.phase === 'intro') ST = freshState();
    ST.version = d.version;
    save();
    render();
    timerInt = setInterval(tick, 500);
  }).catch(e => {
    app.innerHTML = `<div class="wrap"><div class="card"><h2>Could not load the test</h2><p>${esc(DATA_URL)} — ${esc(e.message)}</p>
    <p class="muted">If you opened the file directly from disk, run a local server instead: <code>python3 -m http.server</code> and open <code>http://localhost:8000</code>.</p></div></div>`;
  });

  document.getElementById('resetBtn').onclick = () => {
    if (confirm('Reset ' + (DATA ? DATA.title : 'this test') + '? All answers and timers for this test will be deleted.')) {
      S.resetState(TEST_ID); ST = freshState(); ST.version = DATA && DATA.version; save(); render();
    }
  };

  /* ---------- timer ---------- */
  function fmt(sec) { sec = Math.max(0, Math.ceil(sec)); const m = Math.floor(sec / 60), s = sec % 60; return m + ':' + String(s).padStart(2, '0'); }
  function tick() {
    if (!ST || !(ST.phase === 'module' || ST.phase === 'check')) {
      if (ST && ST.phase === 'break' && ST.breakEnd) {
        const el = document.getElementById('breakTimer');
        const left = (ST.breakEnd - Date.now()) / 1000;
        if (el) el.textContent = fmt(left);
        if (left <= 0) { ST.breakEnd = null; startModule(); }
      }
      return;
    }
    const m = ST.mods[seq().key];
    const left = (m.deadline - Date.now()) / 1000;
    const el = document.getElementById('timer');
    if (el) {
      el.textContent = ST.timerHidden && left > 300 ? '' : fmt(left);
      el.classList.toggle('warn', left <= 300);
    }
    const th = document.getElementById('timerToggle');
    if (th) th.textContent = ST.timerHidden ? 'Show timer' : 'Hide timer';
    if (left <= 0 && !m.submitted) { m.timeUp = true; submitModule(true); }
  }

  /* ---------- flow ---------- */
  function startModule() {
    const sk = seq().key;
    if (sk === 'rw2' && !ST.route.rw) ST.route.rw = routeFor('rw1');
    if (sk === 'm2' && !ST.route.m) ST.route.m = routeFor('m1');
    const m = ST.mods[sk];
    if (!m.deadline) m.deadline = Date.now() + seq().minutes * 60 * 1000;
    ST.phase = 'module'; save(); render();
  }
  function submitModule(auto) {
    const sk = seq().key, m = ST.mods[sk];
    m.submitted = true; m.submittedAt = Date.now(); m.auto = !!auto;
    if (sk === 'rw1' && !ST.route.rw) ST.route.rw = routeFor('rw1');
    if (sk === 'm1' && !ST.route.m) ST.route.m = routeFor('m1');
    ST.phase = 'moduledone'; save(); render();
    if (auto) toast('Time is up — the module was submitted automatically.');
  }
  function nextAfterModule() {
    if (ST.mi >= S.SEQ.length - 1) { ST.phase = 'done'; save(); render(); return; }
    ST.mi++;
    if (S.SEQ[ST.mi].key === 'm1' && !ST.breakSkipped && !ST.breakDone) { ST.phase = 'break'; ST.breakEnd = Date.now() + 10 * 60 * 1000; save(); render(); return; }
    startModule();
  }

  function toast(msg) {
    const t = document.createElement('div');
    t.className = 'card'; t.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);bottom:4.5rem;z-index:80;max-width:90vw';
    t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 5000);
  }

  /* ---------- render ---------- */
  function render() {
    window.scrollTo(0, 0);
    const head = document.getElementById('pagehead');
    head.classList.toggle('hidden', ST.phase === 'module' || ST.phase === 'check');
    if (ST.phase === 'intro') return renderIntro();
    if (ST.phase === 'module') return renderQuestion();
    if (ST.phase === 'check') return renderCheck();
    if (ST.phase === 'moduledone') return renderModuleDone();
    if (ST.phase === 'break') return renderBreak();
    if (ST.phase === 'done') return renderDone();
  }

  function renderIntro() {
    app.innerHTML = `<div class="wrap">
      <h1>${esc(DATA.title)}</h1>
      <div class="card">
        <p>This practice test follows the Digital SAT format: four timed modules, one question at a time. Module 2 of each section is adaptive in this practice version: score about 70% or more on Module 1 and you get the harder Module 2, otherwise the easier one.</p>
        <div class="table-scroll"><table><tr><th>Module</th><th>Questions</th><th>Time</th></tr>
        ${S.SEQ.map(s => `<tr><td>${s.label}</td><td>${s.count}</td><td>${s.minutes} min</td></tr>`).join('')}
        </table></div>
        <p class="small muted">Optional 10-minute break between the sections. The timer keeps running if you close the page (like the real test), and your answers are saved in this browser.</p>
        <ul class="small">
          <li>Use <b>Back</b> / <b>Next</b> or the question navigator to move within a module.</li>
          <li>Use <b>Mark for review</b> to flag questions; strike out choices with the <b>ABC</b> button.</li>
          <li>When a module's time runs out it is submitted automatically.</li>
          <li>Math: open the <a href="https://www.desmos.com/calculator" target="_blank" rel="noopener">Desmos calculator</a> and the reference sheet from the top bar.</li>
        </ul>
        <button class="btn primary" id="startBtn">Start ${S.SEQ[0].label}</button>
      </div></div>`;
    document.getElementById('startBtn').onclick = startModule;
  }

  function qHeader(sq) {
    const math = sq.section === 'm';
    return `<div class="test-head">
      <div class="left"><b>${esc(DATA.title)}</b><br>${esc(sq.label)}</div>
      <div><div class="timer" id="timer"></div><button class="btn small" id="timerToggle" style="font-size:.7rem;padding:.15rem .45rem">Hide timer</button></div>
      <div class="right">
        ${math ? `<a class="btn small" href="https://www.desmos.com/calculator" target="_blank" rel="noopener">Desmos ↗</a><button class="btn small" id="refBtn">Reference</button>` : ''}
        <button class="btn small" id="themeBtn2">Theme</button>
      </div></div>`;
  }
  function bindHeader() {
    document.getElementById('timerToggle').onclick = () => { ST.timerHidden = !ST.timerHidden; save(); tick(); };
    const rb = document.getElementById('refBtn'); if (rb) rb.onclick = showReference;
    document.getElementById('themeBtn2').onclick = () => {
      const n = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      localStorage.setItem('satprac-theme', n); document.documentElement.setAttribute('data-theme', n);
    };
    setTimeout(tick, 0);
  }

  function renderQuestion() {
    const sq = seq(), qs = questionsFor(sq.key), m = ST.mods[sq.key];
    if (m.cur >= qs.length) m.cur = qs.length - 1;
    const q = qs[m.cur];
    const ans = m.answers[q.id];
    const flagged = !!m.flags[q.id];
    const elim = m.elim[q.id] || {};
    const isRW = sq.section === 'rw';
    let answerHtml;
    if (q.type === 'spr') {
      answerHtml = `<div class="spr"><label class="small muted" for="sprIn">Type your answer: a number, a fraction like 3/4, or a decimal like .75 (use a period, not a comma; negative: −):</label><br>
        <input id="sprIn" inputmode="text" autocomplete="off" maxlength="7" value="${esc(ans || '')}">
        <div class="preview" id="sprPrev"></div></div>`;
    } else {
      answerHtml = `<div class="choices">${q.choices.map((c, i) => {
        const L = LETTERS[i];
        return `<div class="choice-wrap"><button class="choice ${ans === L ? 'selected' : ''} ${elim[L] ? 'elim' : ''}" data-l="${L}">
          <span class="letter">${L}</span><span class="ctext">${c}</span></button>
          <button class="elim-btn" data-e="${L}" title="Strike out choice ${L}">${elim[L] ? 'Undo' : '<s>ABC</s>'}</button></div>`;
      }).join('')}</div>`;
    }
    const qbar = `<div class="qbar"><span class="qnum">${m.cur + 1}</span>
      <button class="btn small ${flagged ? 'on' : ''}" id="flagBtn">${flagged ? '⚑ Marked for review' : '⚐ Mark for review'}</button></div>`;
    const right = `${qbar}<div class="qtext">${q.question}</div>${answerHtml}`;
    let body;
    if (isRW || (q.passage && q.passage.length > 220)) {
      body = `<div class="split"><div class="pane passage">${q.passage || ''}</div><div class="pane">${right}</div></div>`;
    } else {
      body = `<div class="single">${q.passage ? `<div class="passage">${q.passage}</div>` : ''}${right}</div>`;
    }
    app.innerHTML = `${qHeader(sq)}<div class="qarea">${body}</div>
      <div class="test-foot">
        <button class="btn navbtn" id="navOpen">Question ${m.cur + 1} of ${qs.length} ▴</button>
        <div class="row"><button class="btn navbtn" id="backBtn" ${m.cur === 0 ? 'disabled' : ''}>Back</button>
        <button class="btn primary navbtn" id="nextBtn">${m.cur === qs.length - 1 ? 'Review & submit' : 'Next'}</button></div>
      </div>`;
    bindHeader();
    app.querySelectorAll('.choice').forEach(b => b.onclick = () => {
      const L = b.dataset.l;
      m.answers[q.id] = m.answers[q.id] === L ? undefined : L;
      if (m.answers[q.id] === undefined) delete m.answers[q.id];
      if (m.elim[q.id]) delete m.elim[q.id][L];
      save(); renderQuestion();
    });
    app.querySelectorAll('.elim-btn').forEach(b => b.onclick = () => {
      const L = b.dataset.e; m.elim[q.id] = m.elim[q.id] || {};
      m.elim[q.id][L] = !m.elim[q.id][L];
      if (m.elim[q.id][L] && m.answers[q.id] === L) delete m.answers[q.id];
      save(); renderQuestion();
    });
    const inp = document.getElementById('sprIn');
    if (inp) {
      const prev = () => {
        const v = inp.value.trim(), n = S.parseNum(v);
        document.getElementById('sprPrev').textContent = v === '' ? '' : (v.includes(',') ? 'Use a period for decimals (0.5), not a comma.' : isNaN(n) ? 'Not a valid number format yet.' : 'Answer preview: ' + v);
      };
      inp.oninput = () => { const v = inp.value.trim(); if (v) m.answers[q.id] = v; else delete m.answers[q.id]; save(); prev(); };
      prev();
    }
    document.getElementById('flagBtn').onclick = () => { m.flags[q.id] = !m.flags[q.id]; if (!m.flags[q.id]) delete m.flags[q.id]; save(); renderQuestion(); };
    document.getElementById('backBtn').onclick = () => { m.cur--; save(); renderQuestion(); window.scrollTo(0, 0); };
    document.getElementById('nextBtn').onclick = () => {
      if (m.cur === qs.length - 1) { ST.phase = 'check'; save(); render(); } else { m.cur++; save(); renderQuestion(); window.scrollTo(0, 0); }
    };
    document.getElementById('navOpen').onclick = () => showNavigator();
  }

  function navGrid(sk) {
    const qs = questionsFor(sk), m = ST.mods[sk];
    return `<div class="legend"><span class="l-ans">Answered</span><span class="l-un">Unanswered</span><span class="l-flag">For review</span></div>
      <div class="navgrid">${qs.map((q, i) => `<button class="navcell ${m.answers[q.id] != null ? 'answered' : ''} ${m.flags[q.id] ? 'flagged' : ''} ${ST.phase === 'module' && i === m.cur ? 'current' : ''}" data-i="${i}">${i + 1}</button>`).join('')}</div>`;
  }
  function bindNavGrid(root, sk, after) {
    root.querySelectorAll('.navcell').forEach(b => b.onclick = () => { ST.mods[sk].cur = +b.dataset.i; ST.phase = 'module'; save(); if (after) after(); render(); });
  }
  function showNavigator() {
    const sk = seq().key;
    const back = document.createElement('div'); back.className = 'modal-back';
    back.innerHTML = `<div class="modal"><h3>${esc(seq().label)}</h3>${navGrid(sk)}
      <div class="row"><button class="btn" id="goCheck">Go to review page</button><span class="spacer"></span><button class="btn" id="navClose">Close</button></div></div>`;
    document.body.appendChild(back);
    const close = () => back.remove();
    back.onclick = e => { if (e.target === back) close(); };
    back.querySelector('#navClose').onclick = close;
    back.querySelector('#goCheck').onclick = () => { close(); ST.phase = 'check'; save(); render(); };
    bindNavGrid(back, sk, close);
  }

  function renderCheck() {
    const sq = seq(), qs = questionsFor(sq.key), m = ST.mods[sq.key];
    const answered = qs.filter(q => m.answers[q.id] != null).length;
    const flagged = qs.filter(q => m.flags[q.id]).length;
    app.innerHTML = `${qHeader(sq)}<div class="wrap">
      <h2>Check your work</h2>
      <p>You answered <b>${answered}</b> of ${qs.length} questions; <b>${flagged}</b> marked for review. Click a number to go back to that question. You can still change answers until you submit or time runs out.</p>
      <div class="card">${navGrid(sq.key)}</div>
      <div class="row"><button class="btn" id="backQ">Back to questions</button><span class="spacer"></span>
      <button class="btn primary" id="submitMod">Submit module</button></div></div>`;
    bindHeader();
    bindNavGrid(app, sq.key);
    document.getElementById('backQ').onclick = () => { ST.phase = 'module'; save(); render(); };
    document.getElementById('submitMod').onclick = () => {
      const un = qs.length - answered;
      if (un > 0 && !confirm(un + ' question(s) unanswered. There is no penalty for guessing. Submit anyway?')) return;
      submitModule(false);
    };
  }

  function renderModuleDone() {
    const sq = seq(), r = modResult(sq.key), m = ST.mods[sq.key];
    let routeMsg = '';
    if (sq.key === 'rw1') routeMsg = routeText(ST.route.rw, r);
    if (sq.key === 'm1') routeMsg = routeText(ST.route.m, r);
    const last = ST.mi >= S.SEQ.length - 1;
    const nextLabel = last ? 'See score report' : (S.SEQ[ST.mi + 1].key === 'm1' ? 'Continue to break, then Math' : 'Start ' + S.SEQ[ST.mi + 1].label);
    app.innerHTML = `<div class="wrap">
      <h1>${esc(sq.label)} submitted</h1>
      ${m.auto ? '<p class="note">Time ran out, so this module was submitted automatically.</p>' : ''}
      <div class="card"><p class="bigscore">${r.correct} / ${r.total}</p><p class="muted">correct (raw score for this module${dataKey(sq.key).endsWith('h') ? ', harder version' : dataKey(sq.key).endsWith('e') ? ', easier version' : ''})</p>${routeMsg}
      <div class="row"><button class="btn primary" id="nextMod">${nextLabel}</button><button class="btn" id="revMod">Review this module now</button></div>
      <p class="small muted">Tip: on test day you won't see answers between modules. Reviewing now is optional; everything is also available in the final report.</p></div>
      <div id="revArea"></div></div>`;
    document.getElementById('nextMod').onclick = nextAfterModule;
    document.getElementById('revMod').onclick = () => {
      reviewFilter = { mod: sq.key, skill: 'all', status: 'all' };
      renderReview(document.getElementById('revArea'), [sq.key]);
      document.getElementById('revArea').scrollIntoView({ behavior: 'smooth' });
    };
  }
  function routeText(route, r) {
    const pct = Math.round(100 * r.correct / r.total);
    return `<p>You scored ${pct}% on Module 1, so Module 2 will be the <b>${route === 'h' ? 'harder' : 'easier'}</b> version${route === 'h' ? ' (this unlocks the higher score range)' : ''}. Practice rule: 70% or more → harder.</p>`;
  }

  function renderBreak() {
    app.innerHTML = `<div class="wrap"><h1>Break</h1><div class="card">
      <p>The real test gives you a 10-minute break between Reading and Writing and Math. Stand up, drink some water, rest your eyes.</p>
      <p class="bigscore" id="breakTimer">10:00</p>
      <button class="btn primary" id="skipBreak">Resume testing now (start Math Module 1)</button></div></div>`;
    document.getElementById('skipBreak').onclick = () => { ST.breakEnd = null; ST.breakDone = true; startModule(); };
    tick();
  }

  /* ---------- report ---------- */
  function allResults() {
    const rows = [];
    S.SEQ.forEach(s => {
      const m = ST.mods[s.key];
      questionsFor(s.key).forEach((q, i) => rows.push({ q, seqKey: s.key, n: i + 1, user: m.answers[q.id], flagged: !!m.flags[q.id], ok: S.isCorrect(q, m.answers[q.id]) }));
    });
    return rows;
  }
  function renderDone() {
    const rw1 = modResult('rw1'), rw2 = modResult('rw2'), m1 = modResult('m1'), m2 = modResult('m2');
    const rwRaw = rw1.correct + rw2.correct, rwTot = rw1.total + rw2.total;
    const mRaw = m1.correct + m2.correct, mTot = m1.total + m2.total;
    const rwScaled = S.estimateSection(rwRaw, rwTot, ST.route.rw);
    const mScaled = S.estimateSection(mRaw, mTot, ST.route.m);
    const rows = allResults();
    const agg = (keyFn) => {
      const o = {};
      rows.forEach(r => { const k = keyFn(r); o[k] = o[k] || { k, sec: r.q.module.startsWith('rw') ? 'Reading and Writing' : 'Math', c: 0, t: 0 }; o[k].t++; if (r.ok) o[k].c++; });
      return Object.values(o);
    };
    const domains = agg(r => r.q.domain);
    const skills = agg(r => r.q.skill);
    const focus = skills.filter(s => s.t - s.c > 0).sort((a, b) => (b.t - b.c) - (a.t - a.c) || (a.c / a.t) - (b.c / b.t)).slice(0, 8);
    const tbl = (list) => `<div class="table-scroll"><table><tr><th>Section</th><th>Area</th><th>Correct</th><th style="width:30%"></th></tr>${list.sort((a, b) => a.sec.localeCompare(b.sec) || a.k.localeCompare(b.k)).map(d =>
      `<tr><td class="small muted">${d.sec === 'Math' ? 'Math' : 'R&W'}</td><td>${esc(d.k)}</td><td>${d.c} / ${d.t}</td><td><div class="bar"><i style="width:${Math.round(100 * d.c / d.t)}%"></i></div></td></tr>`).join('')}</table></div>`;
    const modRow = (label, r, key) => `<tr><td>${label}</td><td>${r.correct} / ${r.total}</td><td class="small muted">${key.endsWith('h') ? 'harder' : key.endsWith('e') ? 'easier' : 'standard'}</td></tr>`;
    app.innerHTML = `<div class="wrap">
      <h1>${esc(DATA.title)} — score report</h1>
      <div class="card"><div class="scores3">
        <div class="scorebox"><div class="lbl">Total (estimate)</div><div class="bigscore">${rwScaled + mScaled}</div><div class="small muted">400–1600</div></div>
        <div class="scorebox"><div class="lbl">Reading and Writing</div><div class="bigscore">${rwScaled}</div><div class="small muted">raw ${rwRaw}/${rwTot}</div></div>
        <div class="scorebox"><div class="lbl">Math</div><div class="bigscore">${mScaled}</div><div class="small muted">raw ${mRaw}/${mTot}</div></div>
      </div>
      <p class="note small" style="margin-top:1rem"><b>Rough estimate only.</b> The real SAT uses item-response-theory scoring with question weights that are not public. This page uses a simple formula: raw percentage plus which Module 2 you were routed to. Treat the number as a ballpark (±50–80 per section), not a prediction of your real score.</p></div>
      <h2>Raw score per module</h2>
      <div class="card table-scroll"><table><tr><th>Module</th><th>Correct</th><th>Version</th></tr>
        ${modRow('Reading and Writing — Module 1', rw1, 'rw1')}${modRow('Reading and Writing — Module 2', rw2, dataKey('rw2'))}
        ${modRow('Math — Module 1', m1, 'm1')}${modRow('Math — Module 2', m2, dataKey('m2'))}</table></div>
      <h2>Focus on these topics next</h2>
      <div class="card">${focus.length ? `<ol>${focus.map(f => `<li><b>${esc(f.k)}</b> <span class="muted small">(${f.sec}) — lost ${f.t - f.c} point${f.t - f.c > 1 ? 's' : ''}, ${f.c}/${f.t} correct</span> <button class="btn small" data-skill="${esc(f.k)}">Review these</button></li>`).join('')}</ol>` : '<p>No missed questions. Excellent!</p>'}
        <p class="small muted">Ranked by points lost on this test. Read the explanations below, especially the "trap" notes.</p></div>
      <h2>By domain</h2><div class="card">${tbl(domains)}</div>
      <h2>By skill</h2><div class="card">${tbl(skills)}</div>
      <h2>Review answers</h2><div id="revArea"></div>
      <div class="row" style="margin-top:2rem"><a class="btn" href="index.html">Home</a><span class="spacer"></span><button class="btn danger" id="reset2">Reset this test</button></div>
      </div>`;
    app.querySelectorAll('[data-skill]').forEach(b => b.onclick = () => {
      reviewFilter = { mod: 'all', skill: b.dataset.skill, status: 'wrong' };
      renderReview(document.getElementById('revArea'));
      document.getElementById('revArea').scrollIntoView({ behavior: 'smooth' });
    });
    document.getElementById('reset2').onclick = () => document.getElementById('resetBtn').click();
    reviewFilter = { mod: 'all', skill: 'all', status: 'all' };
    renderReview(document.getElementById('revArea'));
  }

  /* ---------- review ---------- */
  function renderReview(el, onlyMods) {
    const all = allResults().filter(r => !onlyMods || onlyMods.includes(r.seqKey));
    const skills = [...new Set(all.map(r => r.q.skill))].sort();
    const mods = S.SEQ.filter(s => !onlyMods || onlyMods.includes(s.key));
    const f = reviewFilter;
    const list = all.filter(r => (f.mod === 'all' || r.seqKey === f.mod) && (f.skill === 'all' || r.q.skill === f.skill) &&
      (f.status === 'all' || (f.status === 'wrong' && !r.ok) || (f.status === 'flagged' && r.flagged) || (f.status === 'unanswered' && r.user == null)));
    el.innerHTML = `<div class="card filters">
      ${mods.length > 1 ? `<select id="fMod"><option value="all">All modules</option>${mods.map(s => `<option value="${s.key}" ${f.mod === s.key ? 'selected' : ''}>${s.label}</option>`).join('')}</select>` : ''}
      <select id="fSkill"><option value="all">All skills</option>${skills.map(s => `<option ${f.skill === s ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
      <select id="fStatus">${[['all', 'All questions'], ['wrong', 'Wrong or blank'], ['flagged', 'Marked for review'], ['unanswered', 'Unanswered']].map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <span class="small muted">${list.length} shown</span></div>
      ${list.map(reviewCard).join('') || '<p class="muted">No questions match this filter.</p>'}`;
    const upd = () => {
      const fm = el.querySelector('#fMod');
      reviewFilter = { mod: fm ? fm.value : f.mod, skill: el.querySelector('#fSkill').value, status: el.querySelector('#fStatus').value };
      renderReview(el, onlyMods);
    };
    el.querySelectorAll('select').forEach(s => s.onchange = upd);
  }
  function reviewCard(r) {
    const q = r.q, lbl = S.SEQ.find(s => s.key === r.seqKey).label;
    let ans;
    if (q.type === 'spr') {
      ans = `<p>Your answer: <b>${r.user != null ? esc(r.user) : '<i>blank</i>'}</b> · Correct answer: <b>${esc(q.answer)}</b>${q.accept && q.accept.length > 1 ? ` <span class="muted small">(also accepted: ${q.accept.filter(a => a !== q.answer).map(esc).join(', ')})</span>` : ''}</p>`;
    } else {
      ans = `<div class="choices">${q.choices.map((c, i) => {
        const L = LETTERS[i]; const cls = L === q.answer ? 'correct' : (L === r.user ? 'wrong' : '');
        return `<div class="choice ${cls}" style="cursor:default"><span class="letter">${L}</span><span class="ctext">${c}${L === q.answer ? ' <span class="pill good">correct</span>' : ''}${L === r.user ? ' <span class="pill' + (r.ok ? ' good' : ' bad') + '">your answer</span>' : ''}</span></div>`;
      }).join('')}</div>${r.user == null ? '<p class="small muted">You left this blank.</p>' : ''}`;
    }
    return `<div class="card rq ${r.ok ? 'ok' : 'no'}">
      <div class="row small"><b>${esc(lbl)} · Q${r.n}</b><span class="pill">${esc(q.skill)}</span><span class="pill">${esc(q.difficulty)}</span>
      ${r.ok ? '<span class="pill good">correct</span>' : '<span class="pill bad">' + (r.user == null ? 'blank' : 'incorrect') + '</span>'}${r.flagged ? '<span class="pill flag">⚑ marked</span>' : ''}</div>
      ${q.passage ? `<div class="passage" style="margin-top:.6rem">${q.passage}</div>` : ''}
      <div class="qtext"><b>${q.question}</b></div>${ans}
      <div class="expl"><b>Why the answer is right:</b> ${q.explanation}</div>
      ${q.trap ? `<div class="trap"><b>Tempting trap:</b> ${q.trap}</div>` : ''}</div>`;
  }

  /* ---------- reference sheet ---------- */
  function showReference() {
    const back = document.createElement('div'); back.className = 'modal-back';
    back.innerHTML = `<div class="modal refsheet"><h3>Math reference</h3><ul>
      <li>Circle: A = πr², C = 2πr</li><li>Rectangle: A = ℓw</li><li>Triangle: A = ½bh</li>
      <li>Pythagorean theorem: c² = a² + b²</li>
      <li>Special right triangles: 30°-60°-90° sides x, x√3, 2x; 45°-45°-90° sides s, s, s√2</li>
      <li>Rectangular prism: V = ℓwh</li><li>Cylinder: V = πr²h</li><li>Sphere: V = (4/3)πr³</li>
      <li>Cone: V = (1/3)πr²h</li><li>Pyramid: V = (1/3)ℓwh</li>
      <li>The number of degrees of arc in a circle is 360. The number of radians of arc in a circle is 2π.</li>
      <li>The sum of the measures in degrees of the angles of a triangle is 180.</li></ul>
      <button class="btn" id="refClose">Close</button></div>`;
    document.body.appendChild(back);
    back.onclick = e => { if (e.target === back || e.target.id === 'refClose') back.remove(); };
  }

  document.addEventListener('keydown', e => {
    if (!ST || ST.phase !== 'module' || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || document.querySelector('.modal-back')) return;
    if (e.key === 'ArrowRight') { const b = document.getElementById('nextBtn'); if (b) b.click(); }
    if (e.key === 'ArrowLeft') { const b = document.getElementById('backBtn'); if (b && !b.disabled) b.click(); }
  });
})();
