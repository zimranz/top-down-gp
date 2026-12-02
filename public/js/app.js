/* Top-Down GP — the game as an app, updates and crash reports (version 21).
   - The service worker (sw.js): keeps this build's files so the game opens fast, can be installed as an app and the
     single-player modes start without a connection.
   - A new version put up while the game is open: the new files are fetched in the background; the game switches to
     them the next time you are on the home screen (never in the middle of a race or an online room).
   - Crash reports: when something in the game breaks, a short note (what broke and where, the version, the browser
     and screen size) goes to the game's own server, which writes it in its log. No names, no emails, nothing about
     your account. At most 5 a day, the same problem only once. Off with Settings > Account > Send crash reports. */
(function () {
  'use strict';
  const BUILD = document.documentElement.getAttribute('data-build') || '';
  const App = window.App = { build: BUILD, updateReady: false, atHome: null };

  // ------------------------------------------------------------- service worker and updates
  function tryUpdate() {
    if (App.updateReady && typeof App.atHome === 'function' && App.atHome()) {
      App.updateReady = false;
      window.location.reload();
    }
  }
  /* Called by the game whenever the home screen comes up. */
  App.home = function () { setTimeout(tryUpdate, 600); };
  const swOk = 'serviceWorker' in navigator && (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  if (swOk && BUILD) {
    navigator.serviceWorker.addEventListener('message', function (e) {
      const m = e.data;
      if (m && m.k === 'build' && m.build && m.build !== BUILD) { App.updateReady = true; tryUpdate(); }
    });
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').then(function (reg) {
        // a long visit: look for a new version now and then (the browser also looks each time the game is opened)
        setInterval(function () { reg.update().catch(function () { }); }, 30 * 60 * 1000);
      }).catch(function () { /* not available (private window...): the game works as before */ });
    });
  }

  // ------------------------------------------------------------- crash reports
  const KEY = 'topdowngp.crash';
  const MAX_DAY = 5;
  const t0 = Date.now();
  let sentNow = 0;
  function on() {
    const S = window.Settings;
    return !(S && S.data && S.data.crashReports === false);
  }
  function today() { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  // what was on the screen: the page that was open, or the kind of session being driven
  function where() {
    try {
      const act = document.querySelector('.screen.active');
      const ov = document.getElementById('overlay');
      if (act && ov && !ov.classList.contains('hidden')) return 'menu:' + act.id;
      const p = document.getElementById('pause');
      return p && !p.classList.contains('hidden') ? 'paused' : 'driving';
    } catch (e) { return '?'; }
  }
  // (no personal details: anything that looks like an email address is blanked, file names lose the site's address)
  function clean(t, max) {
    return String(t || '').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
      .replace(/https?:\/\/[^/\s)]+/g, '').replace(/\?v=[0-9a-f]+/g, '').slice(0, max);
  }
  const NOISE = /failed to fetch|networkerror|load failed|network request failed|aborterror|the operation was aborted|resizeobserver loop/i;
  function report(msg, file, line, col, stack) {
    if (!on() || sentNow >= MAX_DAY || NOISE.test(String(msg || ''))) return;
    const sig = clean(msg, 120) + '|' + clean(file, 80) + ':' + (line | 0);
    let st;
    try { st = JSON.parse(window.localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
    if (!st || st.day !== today()) st = { day: today(), n: 0, sigs: [] };
    if (st.n >= MAX_DAY || st.sigs.indexOf(sig) >= 0) return;
    st.n++; st.sigs.push(sig); sentNow++;
    try { window.localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ }
    const F1 = window.F1;
    const body = {
      m: clean(msg, 300), f: clean(file, 120), l: line | 0, c: col | 0, s: clean(stack, 1500),
      v: F1 && F1.VERSION ? F1.VERSION : '?', b: BUILD, w: where(),
      ua: String(navigator.userAgent || '').slice(0, 180),
      sc: window.innerWidth + 'x' + window.innerHeight + '@' + (Math.round((window.devicePixelRatio || 1) * 100) / 100),
      up: Math.round((Date.now() - t0) / 1000)
    };
    try {
      fetch('/report/crash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true, credentials: 'omit' }).catch(function () { });
    } catch (e) { /* ignore */ }
  }
  const own = function (file) { return !file || file.indexOf(window.location.origin) === 0 || file.charAt(0) === '/'; };
  window.addEventListener('error', function (e) {
    if (!e || (!e.error && !e.filename)) return;                       // a picture that failed to load, a cross-site script
    if (e.filename && !own(e.filename)) return;                         // a browser extension's own error
    if (String(e.message || '') === 'Script error.') return;
    report(e.message, e.filename, e.lineno, e.colno, e.error && e.error.stack);
  });
  window.addEventListener('unhandledrejection', function (e) {
    const r = e && e.reason;
    if (!r || !(r instanceof Error)) return;                            // (a refused request, a closed connection...)
    const stack = String(r.stack || '');
    if (stack && stack.indexOf(window.location.origin) < 0 && !/\bat \//.test(stack)) return;
    report(r.message, '', 0, 0, stack);
  });
  App.report = report;
})();
