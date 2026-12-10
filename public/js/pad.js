/* PlayStation and Xbox controllers (version 20), through the browser's Gamepad API. (A browser only shows the game a
   controller once one of its buttons has been pressed.)
   Driving: the left stick steers (the d-pad too, like the arrow keys); R2 / RT is the throttle and L2 / LT the brake,
   as far as you press them; ✕ / A or R1 / RB opens DRS; △ / Y puts the car back on the track; □ / X changes the
   camera; Options / Menu pauses. With a choice of tyres on screen the d-pad's up and down change it, and in the garage
   ✕ / A goes out.
   Menus: the left stick or the d-pad moves between the buttons, ✕ / A presses one, ○ / B goes back (closes a window, or
   presses the page's ← Back), the right stick scrolls, and Options / Menu also closes the pause menu.
   Input.sample() reads the driving controls fresh for every step (Pad.read). The menus are read by this file's own
   animation loop, which only runs while a controller is connected; it does no page layout work while you drive. */
(function () {
  'use strict';
  const Input = window.Input;
  const BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
  const NB = 17;
  const DEAD = 0.16;              // the stick's middle: a resting stick keeps the car straight
  const CURVE = 1.35;             // finer steering near the middle (version 21: Settings can make it gentler or quicker)
  const TDEAD = 0.06;             // triggers: a finger resting on one is no throttle
  const MOVE = 0.55, MOVE_OFF = 0.35;     // the stick as arrows in the menus (let go below MOVE_OFF)
  const REPEAT1 = 380, REPEAT = 120;      // ms: holding a direction in the menus repeats it
  const NAMES = {
    ps: { pad: 'PlayStation controller', throttle: 'R2', brake: 'L2', steer: 'Left stick', drs: '✕ / R1', reset: '△', camera: '□', pause: 'Options', ok: '✕', back: '○' },
    xbox: { pad: 'Xbox controller', throttle: 'RT', brake: 'LT', steer: 'Left stick', drs: 'A / RB', reset: 'Y', camera: 'X', pause: 'Menu', ok: 'A', back: 'B' }
  };
  /* Version 21: the driving buttons can be changed (Settings, Driving, Controller): Settings.data.padMap =
     { throttle, brake, drs: [..], reset, camera, pause } (button numbers); the stick's steering (padSteer 1..9) and
     vibration (padVibrate 'on' / 'off'). */
  const MAP0 = { throttle: BTN.RT, brake: BTN.LT, drs: [BTN.A, BTN.RB], reset: BTN.Y, camera: BTN.X, pause: BTN.MENU };
  const ACTIONS = ['throttle', 'brake', 'drs', 'reset', 'camera', 'pause'];
  const CAN_MAP = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];      // (not the d-pad: it steers and picks tyres; not the home button)
  const BNAME = {
    xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'D-pad \u2191', 'D-pad \u2193', 'D-pad \u2190', 'D-pad \u2192', 'Home'],
    ps: ['\u2715', '\u25CB', '\u25A1', '\u25B3', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', 'D-pad \u2191', 'D-pad \u2193', 'D-pad \u2190', 'D-pad \u2192', 'PS']
  };
  function setting(k) { const S = window.Settings && window.Settings.data; return S ? S[k] : undefined; }
  function map() {
    const m = setting('padMap'), out = { throttle: MAP0.throttle, brake: MAP0.brake, drs: MAP0.drs.slice(), reset: MAP0.reset, camera: MAP0.camera, pause: MAP0.pause };
    if (m && typeof m === 'object') ACTIONS.forEach(function (a) {
      const v = m[a];
      if (a === 'drs') { if (Array.isArray(v) && v.length && v.every(function (x) { return CAN_MAP.indexOf(x) >= 0; })) out.drs = v.slice(0, 2); }
      else if (CAN_MAP.indexOf(v) >= 0) out[a] = v;
    });
    return out;
  }
  let M = map();
  function curve() { const k = Number(setting("padSteer")) || 5; return CURVE + (5 - Math.max(1, Math.min(9, k))) * 0.12; }
  const isPS = function (id) { return /054c|sony|playstation|dualsense|dualshock/i.test(id || ''); };
  const nameOf = function (id) { return isPS(id) ? NAMES.ps.pad : /xbox|xinput|045e/i.test(id || '') ? NAMES.xbox.pad : 'Controller'; };

  // the controllers' buttons and sticks, all of them together (two controllers work as one)
  const st = { b: [], v: [], lx: 0, ly: 0, rx: 0, ry: 0, kind: 'xbox' };
  const prev = [], block = [];    // block: held when the screen changed: ignored until let go
  for (let i = 0; i < NB; i++) { st.b.push(false); st.v.push(0); prev.push(false); block.push(false); }
  let pads = 0, looping = false;
  let ctx = '', layer = null, lastLayer = null;   // ctx: 'drive' | 'menu' | 'list' (a dropdown's list is open) | ''
  let dirHeld = null, dirNext = 0, dirBlock = false, stickDir = false;
  let thrWas = false, settle = 0, scrollCache = null, prevMag = 0, prevTr = 0;
  let listen = null;              // (version 21) waiting for a button: function (button number)
  const memo = new WeakMap();     // the button you were on, for each window and page

  function poll() {
    let list = [];
    try { list = navigator.getGamepads ? navigator.getGamepads() || [] : []; } catch (e) { list = []; }
    for (let i = 0; i < NB; i++) { st.b[i] = false; st.v[i] = 0; }
    st.lx = st.ly = st.rx = st.ry = 0;
    let n = 0, newest = -1;
    for (let k = 0; k < list.length; k++) {
      const g = list[k];
      if (!g || g.connected === false) continue;
      n++;
      const bs = g.buttons || [], ax = g.axes || [];
      let used = false;
      for (let i = 0; i < NB && i < bs.length; i++) {
        const b = bs[i], val = b && typeof b === 'object' ? Number(b.value) || 0 : Number(b) || 0;
        const down = b && typeof b === 'object' ? !!b.pressed || val > 0.5 : val > 0.5;
        if (down) { st.b[i] = true; used = true; }
        if (val > st.v[i]) st.v[i] = val;
      }
      const a = [Number(ax[0]) || 0, Number(ax[1]) || 0, Number(ax[2]) || 0, Number(ax[3]) || 0];
      if (Math.abs(a[0]) > Math.abs(st.lx)) st.lx = a[0];
      if (Math.abs(a[1]) > Math.abs(st.ly)) st.ly = a[1];
      if (Math.abs(a[2]) > Math.abs(st.rx)) st.rx = a[2];
      if (Math.abs(a[3]) > Math.abs(st.ry)) st.ry = a[3];
      if ((used || Math.max(Math.abs(a[0]), Math.abs(a[1])) > 0.4) && (g.timestamp || 0) >= newest) { newest = g.timestamp || 0; st.kind = isPS(g.id) ? 'ps' : 'xbox'; }
    }
    return n;
  }
  const trig = function (v) { return v < TDEAD ? 0 : Math.min(1, Math.round((v - TDEAD) / (0.97 - TDEAD) * 100) / 100); };

  // ------------------------------------------------------------- where the controller is working
  const $ = function (id) { return document.getElementById(id); };
  const open = function (el) { return !!el && !el.classList.contains('hidden'); };
  /* The window on top (the highest one showing), else the menu page; null while driving. Class checks only, so this
     costs nothing while you drive. */
  function topLayer() {
    let top = null, z = -1;
    const ms = document.querySelectorAll('.modal');
    for (let i = 0; i < ms.length; i++) {
      if (!open(ms[i])) continue;
      const zi = Number(window.getComputedStyle(ms[i]).zIndex) || 0;
      if (zi >= z) { z = zi; top = ms[i]; }
    }
    if (top) return top;
    const ov = $('overlay');
    return open(ov) ? ov.querySelector('.screen.active') : null;
  }
  function context() {
    // (version 20: watching a replay: its own buttons, see tick)
    if (window.ReplayUI && window.ReplayUI.isOpen()) { layer = null; return 'replay'; }
    layer = topLayer();
    if (layer) return document.querySelector('.dd-list') ? 'list' : 'menu';
    return Input.active ? 'drive' : '';
  }

  // ------------------------------------------------------------- menus: moving between the buttons
  const CAND = 'button, [role="button"], a[href], input, [tabindex="0"]';
  function usable(el) {
    if (el.disabled || el.tabIndex < 0 || (el.type || '').toLowerCase() === 'hidden') return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    return window.getComputedStyle(el).visibility !== 'hidden';
  }
  /* Everything you can press in the window or page (a button inside a card that is pressed as a whole is the card). */
  function cands(L) {
    const all = L.querySelectorAll(CAND), out = [];
    for (let i = 0; i < all.length; i++) {
      const el = all[i], up = el.parentElement && el.parentElement.closest(CAND);
      if (up && L.contains(up) && !el.hasAttribute('data-pad')) continue;      // (version 21: data-pad - a button of its own inside a card)
      if (usable(el)) out.push(el);
    }
    return out;
  }
  function firstOf(L, list) {
    const m = memo.get(L);
    if (m && list.indexOf(m) >= 0) return m;
    const find = function (test) { for (let i = 0; i < list.length; i++) if (test(list[i])) return list[i]; return null; };
    if (L.id === 'home') return find(function (e) { return e.classList.contains('on') && !!e.closest('.home-tower'); }) || find(function (e) { return !!e.closest('.home-tower'); }) || list[0];
    if (L.id === 'ctl') return find(function (e) { return e.classList.contains('on'); }) || list[0];      // (version 24: the controls on show)
    if (L.id === 'picker') return find(function (e) { return e.classList.contains('on') && !e.classList.contains('chip'); }) || find(function (e) { return e.classList.contains('track-card') || e.classList.contains('driver-btn'); }) || list[0];
    return find(function (e) { return e.classList.contains('btn') && e.classList.contains('red'); }) || find(function (e) { return !e.classList.contains('x-btn'); }) || list[0];
  }
  /* How far b is from a, going one way (Infinity: not that way). Buttons in line count much nearer than ones off to
     the side. */
  function score(a, b, dir) {
    const ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2, bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2;
    let main, ov, side;
    if (dir === 'down' || dir === 'up') {
      if (dir === 'down' ? by <= ay + 1 || b.bottom <= a.bottom : by >= ay - 1 || b.top >= a.top) return Infinity;
      main = dir === 'down' ? b.top - a.bottom : a.top - b.bottom;
      ov = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      side = Math.abs(bx - ax);
    } else {
      if (dir === 'right' ? bx <= ax + 1 || b.right <= a.right : bx >= ax - 1 || b.left >= a.left) return Infinity;
      main = dir === 'right' ? b.left - a.right : a.left - b.right;
      ov = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      side = Math.abs(by - ay);
    }
    main = Math.max(0, main);
    return ov > 0 ? main + side * 0.25 : main + side * 2 + 40;
  }
  function focusEl(el) {
    if (!el) return;
    document.body.classList.add('pad-nav');
    try { el.focus({ preventScroll: true }); } catch (e) { el.focus(); }
    try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* old browser */ }
    if (layer) memo.set(layer, el);
  }
  function inLayer(el) { return !!el && !!layer && el !== document.body && layer.contains(el); }
  function stepRange(el, d) {
    const min = Number(el.min || 0), max = Number(el.max || 100), step = Number(el.step) || 1;
    const v = Math.max(min, Math.min(max, Number(el.value) + d * step));
    if (v === Number(el.value)) return;
    el.value = String(v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function move(dir) {
    const list = cands(layer);
    if (!list.length) { scroll(dir === 'down' ? 140 : dir === 'up' ? -140 : 0); return; }
    const cur = document.activeElement;
    if (!inLayer(cur) || list.indexOf(cur) < 0) { focusEl(firstOf(layer, list)); return; }
    if (cur.tagName === 'INPUT' && (cur.type || '').toLowerCase() === 'range' && (dir === 'left' || dir === 'right')) { stepRange(cur, dir === 'right' ? 1 : -1); return; }
    const a = cur.getBoundingClientRect();
    let best = null, bs = Infinity;
    for (let i = 0; i < list.length; i++) {
      if (list[i] === cur) continue;
      const s = score(a, list[i].getBoundingClientRect(), dir);
      if (s < bs) { bs = s; best = list[i]; }
    }
    if (best) focusEl(best);
    else if (dir === 'up' || dir === 'down') scroll(dir === 'down' ? 140 : -140);   // (nothing that way: a long page)
  }
  /* The part of the window that scrolls: around the button you are on, else the first one in it that can. */
  function scroller() {
    if (scrollCache && scrollCache.L === layer && performance.now() - scrollCache.t < 600) return scrollCache.el;
    const can = function (e) { const cs = window.getComputedStyle(e); return /(auto|scroll)/.test(cs.overflowY) && e.scrollHeight > e.clientHeight + 2; };
    let el = inLayer(document.activeElement) ? document.activeElement : null, found = null;
    for (; el && el !== layer.parentElement; el = el.parentElement) if (can(el)) { found = el; break; }
    if (!found) { const all = layer.querySelectorAll('*'); for (let i = 0; i < all.length && !found; i++) if (can(all[i])) found = all[i]; }
    if (!found && can(layer)) found = layer;
    scrollCache = { L: layer, el: found, t: performance.now() };
    return found;
  }
  function scroll(dy) { const el = layer && scroller(); if (el && dy) el.scrollTop += dy; }
  /* A key press of our own, for the parts of the game that already listen for one (Esc: back / pause; the arrows,
     Enter and Esc in an open dropdown list). */
  function key(k, target) {
    const t = target || (document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body);
    const o = { key: k, code: k, bubbles: true, cancelable: true };
    t.dispatchEvent(new KeyboardEvent('keydown', o));
    t.dispatchEvent(new KeyboardEvent('keyup', o));
  }
  function press() {
    const el = document.activeElement;
    if (!inLayer(el)) { move('down'); return; }
    memo.set(layer, el);              // (back on it when the window this opens closes again)
    if (el.tagName === 'INPUT') {
      const t = (el.type || '').toLowerCase();
      if (t === 'checkbox' || t === 'radio') el.click();
      return;                         // (a slider: left and right; a text box: type on the keyboard)
    }
    el.click();
  }
  const ESC = { pause: 1, settings: 1, confirm: 1, dres: 1, msgmenu: 1, fsnotice: 1, picker: 1 };
  function back() {
    if (!layer) return;
    if (layer.classList.contains('modal')) {
      if (ESC[layer.id]) { key('Escape'); return; }
      if (layer.id === 'namefix') { key('Escape', $('nf-input')); return; }
      const x = layer.querySelector('.x-btn');
      if (x && usable(x)) { x.click(); return; }
      if (layer.id === 'whatsnew') $('wn-ok').click();
      if (layer.id === 'welcome') $('wl-go').click();        // (version 25: the welcome note)
      return;
    }
    const b = layer.querySelector('.panel-head > .btn.ghost');
    if (b && usable(b)) b.click();
  }
  function dirNow() {
    if (st.b[BTN.UP]) return 'up';
    if (st.b[BTN.DOWN]) return 'down';
    if (st.b[BTN.LEFT]) return 'left';
    if (st.b[BTN.RIGHT]) return 'right';
    const ax = Math.abs(st.lx), ay = Math.abs(st.ly);
    stickDir = Math.max(ax, ay) >= (stickDir ? MOVE_OFF : MOVE);
    if (!stickDir) return null;
    return ax > ay ? (st.lx > 0 ? 'right' : 'left') : (st.ly > 0 ? 'down' : 'up');
  }

  // ------------------------------------------------------------- the controller in use: hints, touch controls off
  function use() {
    if (Pad.inUse) return;
    Pad.inUse = true;
    document.body.classList.add('pad-in');
    if (window.TouchUI && window.TouchUI.useKeys) window.TouchUI.useKeys();
    if (window.GameUI) window.GameUI.hints();
  }
  window.addEventListener('keydown', function (e) {
    if (!e.isTrusted || !Pad.inUse) return;
    Pad.inUse = false;
    document.body.classList.remove('pad-in', 'pad-nav');
    if (window.GameUI) window.GameUI.hints();
  }, true);
  window.addEventListener('pointerdown', function (e) { if (e.isTrusted) document.body.classList.remove('pad-nav'); }, true);

  // ------------------------------------------------------------- every frame while a controller is connected
  function tick() {
    pads = poll();
    const now = performance.now();
    // a new press, or a stick or trigger pushed (changes only: a button stuck down on a faulty controller is not "in use")
    let fresh = false;
    for (let i = 0; i < NB; i++) if (st.b[i] && !prev[i]) fresh = true;
    const mag = Math.max(Math.abs(st.lx), Math.abs(st.ly), Math.abs(st.rx), Math.abs(st.ry)), tr = Math.max(st.v[BTN.RT], st.v[BTN.LT]);
    if ((mag > 0.45 && prevMag <= 0.45) || (tr > 0.2 && prevTr <= 0.2)) fresh = true;
    prevMag = mag; prevTr = tr;
    if (fresh) {
      use();
      if (window.GameAudio) window.GameAudio.unlock();               // (sound starts on a first press, where the browser lets it)
    }
    const c = context();
    if (c !== ctx || layer !== lastLayer) {
      // a new screen or window: what is still held from the last one does nothing until let go
      for (let i = 0; i < NB; i++) block[i] = st.b[i];
      dirBlock = !!dirNow();
      ctx = c; lastLayer = layer;
      settle = 2;
    }
    for (let i = 0; i < NB; i++) if (!st.b[i]) block[i] = false;
    const edge = function (b) { return st.b[b] && !prev[b] && !block[b]; };
    // (version 21: Settings is waiting for a button to put on an action - the next press is that, and nothing else)
    if (listen) {
      for (let i = 0; i < NB; i++) if (edge(i)) {
        const cb = listen; listen = null;
        for (let j = 0; j < NB; j++) block[j] = st.b[j];
        cb(i);
        break;
      }
      for (let i = 0; i < NB; i++) prev[i] = st.b[i];
      return;
    }
    if (c === 'menu' || c === 'list') {
      // a window that has just opened: onto its first button, if the game has not put you on one itself
      if (settle > 0 && --settle === 0 && Pad.inUse && document.body.classList.contains('pad-nav')) {
        const cur = document.activeElement;
        if (!inLayer(cur) || cands(layer).indexOf(cur) < 0) { const list = cands(layer); if (list.length) focusEl(firstOf(layer, list)); }
      }
      const d = dirNow();
      if (!d) dirBlock = false;
      if (!dirBlock) {
        const act = function (dir) {
          if (c === 'list') { if (dir === 'up' || dir === 'down') key(dir === 'up' ? 'ArrowUp' : 'ArrowDown', document.querySelector('.dd.open .dd-btn')); }
          else move(dir);
        };
        if (d !== dirHeld) { if (d) { act(d); dirNext = now + REPEAT1; } }
        else if (d && now >= dirNext) { act(d); dirNext = now + REPEAT; }
      }
      dirHeld = d;
      if (c === 'list') {
        const btn = document.querySelector('.dd.open .dd-btn');
        if (edge(BTN.A)) key('Enter', btn);
        else if (edge(BTN.B)) key('Escape', btn);
      } else {
        if (edge(BTN.A)) { document.body.classList.add('pad-nav'); press(); }
        else if (edge(BTN.B)) back();
        else if (edge(BTN.MENU) && layer && layer.id === 'pause') key('Escape');
        if (Math.abs(st.ry) > 0.25) scroll(st.ry * 16);
      }
    } else if (c === 'replay') {
      // ✕ / A pause / play, ○ / B or Options / Menu close, d-pad left slow-mo, right x2, up / down the car ahead /
      // behind, □ / X back to you
      const R = window.ReplayUI;
      if (edge(BTN.A)) R.act('play');
      else if (edge(BTN.B) || edge(BTN.MENU)) R.act('close');
      if (edge(BTN.LEFT)) R.act('slow');
      if (edge(BTN.RIGHT)) R.act('fast');
      if (edge(BTN.UP)) R.act('ahead');
      if (edge(BTN.DOWN)) R.act('behind');
      if (edge(BTN.X)) R.act('me');
    } else if (c === 'drive') {
      dirHeld = null;
      if (edge(M.pause)) key('Escape');
      if (edge(M.reset)) Input.resetEdge = true;
      if (edge(M.camera) && window.GameUI) window.GameUI.camera();
      if ((edge(BTN.UP) || edge(BTN.DOWN)) && window.GameUI) window.GameUI.tyreStep(st.b[BTN.UP] ? -1 : 1);
      if (edge(BTN.A) && window.GameUI && window.GameUI.inGarage()) window.GameUI.goOut();
    }
    for (let i = 0; i < NB; i++) prev[i] = st.b[i];
  }
  function loop() {
    if (!pads) { looping = false; return; }
    tick();
    requestAnimationFrame(loop);
  }
  function start() { if (!looping) { looping = true; requestAnimationFrame(loop); } }

  window.addEventListener('gamepadconnected', function (e) {
    pads = Math.max(1, poll());
    start();
    if (window.GameUI && e.gamepad) window.GameUI.toast(nameOf(e.gamepad.id) + ' connected');
  });
  window.addEventListener('gamepaddisconnected', function () {
    const was = ctx;
    pads = poll();
    for (let i = 0; i < NB; i++) { prev[i] = false; block[i] = false; }
    if (window.GameUI) window.GameUI.toast(pads ? 'A controller was disconnected' : 'Controller disconnected');
    if (was === 'drive') key('Escape', document.body);            // the game pauses (as a console would)
    if (!pads) { ctx = ''; Pad.drive.on = false; }
  });

  const Pad = {
    inUse: false,
    drive: { on: false, stick: 0, out: 0, left: false, right: false, throttle: 0, brake: 0, drs: false },
    connected: function () { return pads > 0; },
    /* The driving controls right now (for Input.sample): nothing unless you are driving. */
    read: function () {
      const d = this.drive;
      if (!pads) { d.on = false; return d; }
      poll();
      if (ctx !== 'drive' || !Input.active) {
        d.on = false; d.stick = 0; d.left = d.right = d.drs = false; d.throttle = d.brake = 0; thrWas = false;
        return d;
      }
      const x = st.lx, ax = Math.abs(x);
      d.stick = ax < DEAD ? 0 : Math.sign(x) * Math.round(Math.pow((ax - DEAD) / (1 - DEAD), curve()) * 1000) / 1000;
      d.left = st.b[BTN.LEFT] && !block[BTN.LEFT];
      d.right = st.b[BTN.RIGHT] && !block[BTN.RIGHT];
      d.throttle = trig(st.v[M.throttle]);
      d.brake = trig(st.v[M.brake]);
      d.drs = M.drs.some(function (b) { return st.b[b] && !block[b]; });
      d.on = true;
      // (when the throttle went down: your reaction time at the start of a race, see HUD.StartWatch)
      if (d.throttle > 0.3 && !thrWas) Input.thrAt = performance.now();
      thrWas = d.throttle > 0.3;
      return d;
    },
    /* The button names of the controller in use (PlayStation or Xbox), with your own buttons (version 21). */
    name: function (what) {
      const k = st.kind;
      if (what === 'drs') return M.drs.map(function (b) { return BNAME[k][b]; }).join(' / ');
      if (ACTIONS.indexOf(what) >= 0) return BNAME[k][M[what]];
      return NAMES[k][what] || '';
    },
    /* Version 21, Settings: the driving buttons. */
    ACTIONS: ACTIONS, CAN_MAP: CAN_MAP,
    map: function () { return map(); },
    buttonName: function (b, kind) { return BNAME[kind || st.kind][b] || '?'; },
    /* Put a button on an action; an action that had it gets this action's old button. */
    setButton: function (action, b) {
      if (ACTIONS.indexOf(action) < 0 || CAN_MAP.indexOf(b) < 0) return false;
      const m = map(), old = action === 'drs' ? m.drs[0] : m[action];
      ACTIONS.forEach(function (a) {
        if (a === action) return;
        if (a === 'drs') { const i = m.drs.indexOf(b); if (i >= 0) { m.drs.splice(i, 1); if (!m.drs.length) m.drs = [old]; } }
        else if (m[a] === b) m[a] = old;
      });
      if (action === 'drs') m.drs = [b]; else m[action] = b;
      window.Settings.data.padMap = m;
      window.Settings.save();
      M = map();
      return true;
    },
    resetButtons: function () { delete window.Settings.data.padMap; window.Settings.data.padSteer = 5; window.Settings.save(); M = map(); },
    listen: function (cb) { listen = cb; if (pads) start(); },
    stopListening: function () { listen = null; },
    refresh: function () { M = map(); },
    /* A short rumble on a controller that can (version 21: Vibration in Settings). */
    rumble: function (ms, strength) {
      if (!pads || !Pad.inUse || setting('padVibrate') === 'off') return;
      let list = [];
      try { list = navigator.getGamepads ? navigator.getGamepads() || [] : []; } catch (e) { list = []; }
      const s = Math.max(0.05, Math.min(1, strength || 0.5));
      for (let i = 0; i < list.length; i++) {
        const a = list[i] && list[i].vibrationActuator;
        if (a && a.playEffect) { try { const p = a.playEffect('dual-rumble', { startDelay: 0, duration: Math.round(ms), weakMagnitude: s * 0.7, strongMagnitude: s }); if (p && p.catch) p.catch(function () { /* not now */ }); } catch (e) { /* not supported */ } }
      }
    },
    kind: function () { return st.kind; },
    /* For the home screen: [button, what it does]. */
    hints: function () {
      const n = NAMES[st.kind], P = this;
      return [[P.name('throttle'), 'throttle'], [P.name('brake'), 'brake'], [n.steer, 'steer'], [P.name('drs'), 'DRS'], [P.name('reset'), 'reset car'], [P.name('camera'), 'camera'], [P.name('pause'), 'pause']];
    },
    // (tests)
    _ctx: function () { return ctx; },
    _tick: function () { tick(); }
  };
  window.Pad = Pad;
  // a controller the browser already knows about (pressed before this page loaded)
  if (poll()) { pads = 1; start(); }
})();
