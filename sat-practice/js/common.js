/* Shared helpers: theme, storage, scoring. Plain JS, no build step. */
(function () {
  const THEME_KEY = 'satprac-theme';
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    const b = document.getElementById('themeBtn');
    if (b) b.textContent = t === 'dark' ? '☀ Light' : '☾ Dark';
  }
  function initTheme() {
    let t = localStorage.getItem(THEME_KEY);
    if (!t) t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    applyTheme(t);
    const b = document.getElementById('themeBtn');
    if (b) b.onclick = () => {
      const n = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      localStorage.setItem(THEME_KEY, n); applyTheme(n);
    };
  }

  const SEQ = [
    { key: 'rw1', section: 'rw', label: 'Reading and Writing — Module 1', minutes: 32, count: 27 },
    { key: 'rw2', section: 'rw', label: 'Reading and Writing — Module 2', minutes: 32, count: 27 },
    { key: 'm1', section: 'm', label: 'Math — Module 1', minutes: 35, count: 22 },
    { key: 'm2', section: 'm', label: 'Math — Module 2', minutes: 35, count: 22 },
  ];
  const ROUTE_THRESHOLD = 0.7;

  function stateKey(testId) { return 'satprac-state-' + testId; }
  function loadState(testId) {
    try { return JSON.parse(localStorage.getItem(stateKey(testId))) || null; } catch (e) { return null; }
  }
  function saveState(testId, st) { localStorage.setItem(stateKey(testId), JSON.stringify(st)); }
  function resetState(testId) { localStorage.removeItem(stateKey(testId)); }

  /* ---- answer checking ---- */
  function parseNum(s) {
    if (s == null) return NaN;
    s = String(s).trim().replace(/\s+/g, '').replace(/−/g, '-');
    if (!s) return NaN;
    if (/^-?\d*\.?\d+\/-?\d*\.?\d+$/.test(s)) {
      const [a, b] = s.split('/').map(Number);
      return b === 0 ? NaN : a / b;
    }
    if (/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return Number(s);
    return NaN;
  }
  function decimalsOf(s) {
    const m = String(s).trim().match(/\.(\d+)$/);
    return m ? m[1].length : 0;
  }
  // SPR: accepts fractions or decimals; a decimal that is a correct truncation or
  // rounding of the exact value is accepted if it uses all available space (like the SAT).
  function sprCorrect(q, user) {
    if (user == null || String(user).trim() === '') return false;
    const u = parseNum(user);
    if (isNaN(u)) return false;
    const accepted = (q.accept && q.accept.length ? q.accept : [q.answer]).map(parseNum).filter(x => !isNaN(x));
    for (const v of accepted) {
      if (Math.abs(u - v) < 1e-9) return true;
      const s = String(user).trim();
      if (s.includes('.') && !s.includes('/')) {
        const d = decimalsOf(s);
        const len = s.replace('-', '').length; // SAT: 5 chars for positive, 6 incl. minus sign
        if (d >= 2 && len >= 4 && Math.abs(u - v) < Math.pow(10, -d) + 1e-12) return true;
      }
    }
    return false;
  }
  function isCorrect(q, user) {
    if (q.type === 'spr') return sprCorrect(q, user);
    return user != null && user === q.answer;
  }

  /* ---- rough scaled score estimate ---- */
  // A rough, transparent estimate, NOT the official equating. The harder Module 2 unlocks
  // the upper part of the scale; the easier route tops out around 600-650.
  function estimateSection(raw, total, route) {
    const p = total ? raw / total : 0;
    let s;
    if (route === 'h') s = 200 + 600 * Math.pow(p, 0.85);
    else s = 200 + 430 * Math.pow(p, 0.95);
    s = Math.round(s / 10) * 10;
    return Math.max(200, Math.min(800, s));
  }

  window.SAT = { initTheme, SEQ, ROUTE_THRESHOLD, loadState, saveState, resetState, isCorrect, parseNum, estimateSection };
  document.addEventListener('DOMContentLoaded', initTheme);
})();
