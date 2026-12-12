/* Version 20: the replay of the last race, kept in memory only (nothing is ever saved).
   Recording (Rec): during a race (Grand Prix, championship, online) what is on the screen is noted 10 times a second
   into ONE block of memory, made when the race starts and big enough for it. A race that runs longer carries on in the
   same block at 5 notes a second (then 2.5...): the block never grows. For each car: where it is, which way it points,
   its front wheels, DRS, tyres, place, laps and gap; for the race: the start lights and the weather. Only the last
   race is kept, and its block is let go as soon as you leave its results (another menu, another session, the home
   screen).
   Playing (Player): "Watch replay" on the results. The cars are drawn between the notes on smooth curves; the camera
   follows you, or any car you pick. ReplayUI: the buttons (slow-mo, pause / play, x2, close), the bar you can drag,
   and the FOLLOWING panel (bottom left). */
(function () {
  'use strict';
  const F1 = window.F1;
  const RATE = 10;                       // notes a second
  const CAP = 16 * 1024 * 1024;          // the most memory one race's block may take (bytes)
  const NF = 5;                          // numbers per car per note: x, y, heading, race distance, gap to the leader
  const NB = 7;                          // bytes per car per note: flags, tyre, place, laps, penalty, wheels, surface + level
  const NG = 6;                          // bytes per note: rain, wet, dry line, start lights, phase, the leader's laps
  const ON = 1, GAR = 2, DRS = 4, LOCK = 8, PIT = 16, FIN = 32, OUT = 64, VGAR = 128;
  const TY = F1.TYRE_KEYS;
  let cur = null;                        // the last race's recording (only one is ever kept)

  /* o: { owner (the game), track, laps, title, myId, entries: [{ id, driverId, name, isAI }], weather, tyres } */
  function Rec(o) {
    this.owner = o.owner;
    this.T = o.track;
    this.laps = Math.max(1, o.laps || 1);
    this.title = o.title || null;
    this.myId = o.myId === undefined || o.myId === null ? null : Number(o.myId);
    this.weather = !!o.weather;
    this.tyres = !!o.tyres;
    this.entries = {};
    this.ids = [];
    this.slot = {};
    const self = this;
    o.entries.forEach(function (e, k) {
      const id = Number(e.id);
      self.ids.push(id); self.slot[id] = k;
      self.entries[id] = { id: id, driverId: e.driverId, name: e.name || null, isAI: e.isAI !== false };
    });
    const N = this.N = this.ids.length;
    // room for the race at a slow pace, with the grid before it and the last cars home after it
    const est = this.laps * this.T.length / 45 + 75;
    const per = N * (NF * 4 + NB) + 4 + NG;
    const F = this.F = Math.max(300, Math.min(Math.ceil(est * RATE), Math.floor(CAP / per)));
    const buf = new ArrayBuffer(F * per);
    this.bytes = buf.byteLength;
    this.f = new Float32Array(buf, 0, F * N * NF);
    this.t = new Float32Array(buf, F * N * NF * 4, F);
    this.b = new Uint8Array(buf, (F * N * NF + F) * 4, F * N * NB);
    this.g = new Uint8Array(buf, (F * N * NF + F) * 4 + F * N * NB, F * NG);
    this.n = 0;
    this.every = 1 / RATE;
    this.next = -Infinity;
    this.done = false;
  }
  /* One note (only every 0.1 s of race time; the other calls return at once). t: the race time of the picture;
     cars / garage: the cars as drawn; rows: the timing (place, laps, gap...); order: car ids, leader first. */
  Rec.prototype.add = function (t, cars, garage, rows, order, wx, lights, phase) {
    if (this.done || !(t >= this.next)) return;
    if (this.n >= this.F) this.halve();
    const k = this.n++, N = this.N, f = this.f, b = this.b, slot = this.slot;
    this.next = Math.max(this.next + this.every, t + this.every * 0.5);
    this.t[k] = t;
    const fo = k * N * NF, bo = k * N * NB;
    b.fill(0, bo, bo + N * NB);
    for (let s = 0; s < N; s++) b[bo + s * NB + 2] = 255;          // (no place yet)
    const put = function (list, inGarage) {
      for (let i = 0; i < list.length; i++) {
        const v = list[i], s = slot[v.id];
        if (s === undefined) continue;
        const p = fo + s * NF, q = bo + s * NB;
        f[p] = v.x; f[p + 1] = v.y; f[p + 2] = v.a;
        b[q] |= ON | (inGarage ? VGAR : 0) | (v.drsOpen ? DRS : 0) | (v.lock ? LOCK : 0);
        b[q + 5] = Math.max(0, Math.min(255, Math.round((v.delta || 0) * 300) + 128));
        b[q + 6] = ((v.surf || 0) & 7) | ((((v.lvl || 0) + 1) & 3) << 3) | (v.dmg & 2 || v.dmg === true ? 32 : 0) | (v.dmg & 1 ? 64 : 0);   // (a broken wing: right, left - 25)
        if (v.tyreC) b[q + 1] = TY.indexOf(v.tyreC) + 1;
      }
    };
    put(cars, false);
    if (garage) put(garage, true);
    let lead = 0;
    for (let i = 0; i < order.length; i++) {
      const id = order[i], s = slot[id];
      if (s === undefined) continue;
      const q = bo + s * NB, r = rows ? rows[id] : null;
      b[q + 2] = Math.min(254, i);
      if (!r) continue;
      const p = fo + s * NF;
      f[p + 3] = r.dist || 0; f[p + 4] = r.gap || 0;
      b[q + 3] = Math.min(255, r.laps || 0); b[q + 4] = Math.min(255, r.pen || 0);
      b[q] |= (r.out ? OUT : 0) | (r.fin ? FIN : 0) | (r.pit ? PIT : 0) | (r.gar ? GAR : 0);
      if (r.ty) b[q + 1] = TY.indexOf(r.ty) + 1;
      if (i === 0) lead = r.laps || 0;
    }
    const g = this.g, q = k * NG, c = function (v) { return Math.round(F1.clamp(Number(v) || 0, 0, 1) * 255); };
    g[q] = wx ? c(wx.rain) : 0; g[q + 1] = wx ? c(wx.wet) : 0; g[q + 2] = wx ? c(wx.ld) : 0;
    g[q + 3] = Math.max(0, Math.min(255, lights | 0)); g[q + 4] = Math.max(0, Math.min(255, phase | 0)); g[q + 5] = Math.min(255, lead);
  };
  /* The block is full (a long race): keep every other note, and note half as often from now on. */
  Rec.prototype.halve = function () {
    const N = this.N, h = this.n >> 1, sf = N * NF, sb = N * NB;
    for (let i = 1; i < h; i++) {
      const j = i * 2;
      this.f.copyWithin(i * sf, j * sf, j * sf + sf);
      this.b.copyWithin(i * sb, j * sb, j * sb + sb);
      this.g.copyWithin(i * NG, j * NG, j * NG + NG);
      this.t[i] = this.t[j];
    }
    this.n = h;
    this.every *= 2;
  };
  Rec.prototype.stop = function () { this.done = true; };

  const Replay = {
    /* A race starts: its recording (the one before is let go). */
    start: function (o) {
      this.drop();
      try { cur = new Rec(o); } catch (e) { cur = null; }           // (no memory for it: no replay)
      return cur;
    },
    /* The last race's recording, if there is enough of it to watch. */
    last: function () { return cur && cur.n >= 30 ? cur : null; },
    has: function () { return !!cur; },
    owner: function () { return cur ? cur.owner : null; },
    /* Let it go (the memory is freed). */
    drop: function () {
      if (!cur) return;
      if (cur.owner && cur.owner.replayRec === cur) cur.owner.replayRec = null;
      cur = null;
    },
    bytes: function () { return cur ? cur.bytes : 0; }
  };

  // ------------------------------------------------------------- playing it back
  function Player(rec) {
    this.kind = 'replay';
    this.type = 'race';
    this.rec = rec;
    this.T = rec.T;
    this.speed = 1;
    this.paused = false;
    const n = rec.n, g = rec.g;
    let go = 0;
    for (let k = 0; k < n; k++) if (g[k * NG + 4] >= 1) { go = k; break; }
    this.tGo = rec.t[go];                                  // lights out
    this.t0 = Math.max(rec.t[0], this.tGo - 4);            // (from just before the lights go out)
    this.t1 = rec.t[n - 1];
    this.t = this.t0;
    // when the leader began each lap (the marks on the bar)
    this.lapAt = [];
    let lp = g[5];
    for (let k = 1; k < n; k++) { const l = g[k * NG + 5]; if (l > lp) { this.lapAt.push(rec.t[k]); lp = l; } }
    this.k = 0;
    this.views = [];
    this.rows = {};
    this.order = [];
    this.msgs = new window.Messages();
    this.wx = { rain: 0, wet: 0, ld: 0 };
    // following: you (if you raced), else the winner
    const me = rec.myId !== null ? rec.slot[rec.myId] : undefined;
    this.mine = me === undefined ? -1 : me;
    this.follow = this.mine >= 0 ? this.mine : this.placeAt(n - 1, 0);
    this.focus = null;
    this.lastFocus = null;
  }
  /* The car (slot) in place i at note k (-1: none). */
  Player.prototype.placeAt = function (k, i) {
    const rec = this.rec, N = rec.N, b = rec.b;
    for (let s = 0; s < N; s++) if (b[(k * N + s) * NB + 2] === i) return s;
    return 0;
  };
  /* The note just before time t. */
  Player.prototype.noteAt = function (t) {
    const R = this.rec, n = R.n;
    let k = this.k;
    if (k >= n - 1 || R.t[k] > t || (k + 8 < n && R.t[k + 8] <= t)) {
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (R.t[m] <= t) lo = m; else hi = m; }
      k = lo;
    } else while (k + 1 < n - 1 && R.t[k + 1] <= t) k++;
    this.k = k;
    return k;
  };
  Player.prototype.step = function () {
    if (this.paused) return;
    this.t += F1.DT * this.speed;
    if (this.t >= this.t1) { this.t = this.t1; this.paused = true; this.atEnd = true; }
  };
  Player.prototype.seek = function (t) {
    const was = this.t;
    this.t = F1.clamp(t, this.t0, this.t1);
    this.atEnd = this.t >= this.t1;
    if (Math.abs(this.t - was) > 1 && window.Renderer && this.R) this.R.resetEffects();    // (no skid marks from elsewhere)
  };
  Player.prototype.view = function (s) {
    let v = this.views[s];
    if (!v) {
      const rec = this.rec, id = rec.ids[s], e = rec.entries[id];
      v = this.views[s] = { id: id, team: F1.teamOfDriver(e.driverId), code: e.driverId, label: e.isAI || !e.name ? e.driverId : e.name,
        x: 0, y: 0, a: 0, vx: 0, vy: 0, delta: 0, drsOpen: false, surf: 0, lock: false, tyreC: null, me: s === this.mine, ghost: false, lvl: 0, garage: false, follow: false };
    }
    return v;
  };
  /* Car s between notes k and k+1 (u: 0..1 of the way): a smooth curve through the notes around it. false: not there. */
  Player.prototype.place = function (s, k, u, v) {
    const R = this.rec, N = R.N, f = R.f, b = R.b, n = R.n;
    const on = function (kk) { return kk >= 0 && kk < n && (b[(kk * N + s) * NB] & ON); };
    if (!on(k)) return false;
    const k2 = on(k + 1) ? k + 1 : k;
    const P = function (kk) { return (kk * N + s) * NF; };
    const p1 = P(k), p2 = P(k2);
    const x1 = f[p1], y1 = f[p1 + 1], x2 = f[p2], y2 = f[p2 + 1];
    const span = Math.max(1e-3, R.t[Math.min(n - 1, k + 1)] - R.t[k]);
    if ((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1) > 3600) {      // (put back on the track: no curve across the grass)
      const p = u < 0.5 ? p1 : p2;
      v.x = f[p]; v.y = f[p + 1]; v.a = f[p + 2]; v.vx = 0; v.vy = 0;
      return true;
    }
    const near = function (p, x, y) { return (f[p] - x) * (f[p] - x) + (f[p + 1] - y) * (f[p + 1] - y) < 3600; };
    let p0 = on(k - 1) ? P(k - 1) : p1, p3 = on(k2 + 1) ? P(k2 + 1) : p2;
    if (!near(p0, x1, y1)) p0 = p1;
    if (!near(p3, x2, y2)) p3 = p2;
    const u2 = u * u, u3 = u2 * u;
    const cr = function (a0, a1, a2, a3) { return 0.5 * (2 * a1 + (a2 - a0) * u + (2 * a0 - 5 * a1 + 4 * a2 - a3) * u2 + (3 * a1 - a0 - 3 * a2 + a3) * u3); };
    const dcr = function (a0, a1, a2, a3) { return 0.5 * ((a2 - a0) + 2 * (2 * a0 - 5 * a1 + 4 * a2 - a3) * u + 3 * (3 * a1 - a0 - 3 * a2 + a3) * u2) / span; };
    v.x = cr(f[p0], x1, x2, f[p3]); v.y = cr(f[p0 + 1], y1, y2, f[p3 + 1]);
    v.vx = k2 > k ? dcr(f[p0], x1, x2, f[p3]) : 0; v.vy = k2 > k ? dcr(f[p0 + 1], y1, y2, f[p3 + 1]) : 0;
    v.a = window.Renderer.lerpAngle(f[p1 + 2], f[p2 + 2], u);
    return true;
  };
  Player.prototype.render = function (R, alpha, dt) {
    this.R = R;
    const rec = this.rec, N = rec.N, b = rec.b, n = rec.n;
    const tt = this.paused ? this.t : Math.min(this.t1, this.t + alpha * F1.DT * this.speed);
    const k = this.noteAt(tt), k2 = Math.min(n - 1, k + 1);
    const span = rec.t[k2] - rec.t[k], u = span > 0 ? F1.clamp((tt - rec.t[k]) / span, 0, 1) : 0;
    const cars = this.cars || (this.cars = []), garage = this.garage || (this.garage = []);
    cars.length = 0; garage.length = 0;
    let focus = null;
    for (let s = 0; s < N; s++) {
      const v = this.view(s);
      if (!this.place(s, k, u, v)) continue;
      const q = (k * N + s) * NB, fl = b[q];
      v.delta = (b[q + 5] - 128) / 300; v.drsOpen = !!(fl & DRS); v.lock = !!(fl & LOCK);
      v.surf = b[q + 6] & 7; v.lvl = ((b[q + 6] >> 3) & 3) - 1; v.dmg = (b[q + 6] & 32 ? 2 : 0) | (b[q + 6] & 64 ? 1 : 0);
      v.tyreC = rec.tyres && b[q + 1] ? TY[b[q + 1] - 1] : null;
      v.garage = !!(fl & VGAR);
      v.follow = s === this.follow && !v.me;
      if (v.garage) garage.push(v); else cars.push(v);
      if (s === this.follow) focus = v;
    }
    // (the car followed has gone, retired: the camera stays where it was last)
    if (focus) { const lf = this.lastFocus || (this.lastFocus = {}); lf.x = focus.x; lf.y = focus.y; lf.a = focus.a; lf.vx = 0; lf.vy = 0; }
    else focus = this.lastFocus;
    const g = rec.g, gq = k * NG, wx = this.wx;
    wx.rain = g[gq] / 255; wx.wet = g[gq + 1] / 255; wx.ld = g[gq + 2] / 255;
    const ph = g[gq + 4];
    const frame = { track: this.T, cars: cars, garage: garage, labels: window.Settings.data.labels,
      lights: ph === 0 ? g[gq + 3] : 0, pitRed: ph === 0, weather: rec.weather ? wx : null,
      world: this.T.flood || this.T.wind ? (this.world = F1.damWorld(this.T, this.t, this.world)) : null };     // (version 26, The Dam)
    R.updateCamera(focus, dt, window.Settings.data.camera === 'rotate', window.Settings.data.zoom);
    this.focus = focus;
    R.drawWorld(frame, this.paused ? 0 : dt * this.speed);
    R.drawHUD(this.hud(k, tt), frame);
    this.shown = { t: tt, k: k };
    if (window.ReplayUI) window.ReplayUI.frame(this);
  };
  /* The timing tower at note k (the dashboard and messages are left out). */
  Player.prototype.hud = function (k, tt) {
    const rec = this.rec, N = rec.N, b = rec.b, f = rec.f, rows = this.rows, order = this.order;
    order.length = 0;
    for (let s = 0; s < N; s++) {
      const q = (k * N + s) * NB, p = (k * N + s) * NF, id = rec.ids[s], fl = b[q];
      const r = rows[id] || (rows[id] = {});
      r.laps = b[q + 3]; r.gap = f[p + 4]; r.dist = f[p + 3]; r.pen = b[q + 4];
      r.out = !!(fl & OUT); r.fin = !!(fl & FIN); r.pit = !!(fl & PIT); r.gar = !!(fl & GAR);
      r.ty = b[q + 1] ? TY[b[q + 1] - 1] : null;
      r.best = null; r.last = null; r.lapStart = null;
      if (b[q + 2] !== 255) order.push(id);
    }
    const at = function (id) { return b[(k * N + rec.slot[id]) * NB + 2]; };
    order.sort(function (x, y) { return at(x) - at(y); });
    const hud = window.HUD.build({
      type: 'race', laps: rec.laps, track: this.T, order: order, rows: rows, entries: rec.entries, title: rec.title,
      myId: rec.myId !== null ? rec.myId : -1, phase: 1, lights: 0, time: tt, timeLeft: -1, fastestId: null, own: null,
      msgs: this.msgs, tyres: rec.tyres, tyresShow: rec.tyres, weather: rec.weather ? this.wx : null,
      started: -1e9, wrongT: 0, stuckT: 0, sectors: null, gaps: null
    });
    const code = rec.entries[rec.ids[this.follow]].driverId;
    for (let i = 0; i < hud.tower.length; i++) hud.tower[i].follow = hud.tower[i].code === code && this.follow !== this.mine;
    return hud;
  };
  Player.prototype.audioState = function () { return null; };
  /* Follow the car one place ahead (-1) or behind (+1) at the moment shown, or car slot s. */
  Player.prototype.followStep = function (d) {
    const rec = this.rec, N = rec.N, b = rec.b, k = this.shown ? this.shown.k : this.noteAt(this.t);
    const pos = b[(k * N + this.follow) * NB + 2];
    let best = -1, bp = d < 0 ? -1 : 999;
    for (let s = 0; s < N; s++) {
      const q = (k * N + s) * NB, p = b[q + 2];
      if (s === this.follow || p === 255 || !(b[q] & ON)) continue;
      if (d < 0 ? p < pos && p > bp : p > pos && p < bp) { bp = p; best = s; }
    }
    if (best >= 0) this.follow = best;
    return best >= 0;
  };
  Player.prototype.followCode = function (code) {
    const rec = this.rec;
    for (let s = 0; s < rec.N; s++) if (rec.entries[rec.ids[s]].driverId === code) { this.follow = s; return true; }
    return false;
  };

  // ------------------------------------------------------------- the buttons, the bar and the FOLLOWING panel
  const $ = function (id) { return document.getElementById(id); };
  const fmt = function (s) { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; };
  let P = null, opts = null, wired = false, drag = null, autoPaused = false;
  const shownTxt = {};
  function txt(id, t) { if (shownTxt[id] !== t) { shownTxt[id] = t; $(id).textContent = t; } }
  function phone() { return window.innerHeight < 520 || window.innerWidth < 700; }
  function keysShown() { return !document.body.classList.contains('touch') && !phone(); }
  function lapOf(t) {
    let n = 1;
    for (let i = 0; i < P.lapAt.length; i++) if (P.lapAt[i] <= t) n++;
    return Math.min(P.rec.laps, n);
  }
  function setLabels() {
    const k = keysShown();
    txt('rp-slow-l', 'Slow-mo' + (k ? ' (←)' : ''));
    txt('rp-play-l', (P.paused ? 'Play' : 'Pause') + (k ? ' (Space)' : ''));
    txt('rp-fast-l', '×2' + (k ? ' (→)' : ''));
    txt('rp-close-l', 'Close' + (k ? ' (Esc)' : ''));
    txt('rp-hint', k ? '↑ ↓ or click a name in the list' : 'Or tap a name in the list');
    $('rp-play').classList.toggle('paused', !!P.paused);
    $('rp-slow').classList.toggle('on', P.speed === 0.5);
    $('rp-fast').classList.toggle('on', P.speed === 2);
    const spd = P.speed === 2 ? '×2 SPEED' : P.speed === 0.5 ? 'SLOW-MO ½×' : '';
    txt('rp-spd', spd);
    $('rp-spd').classList.toggle('hidden', !spd);
    $('rp').classList.toggle('phone', phone());
  }
  function act(what) {
    if (!P) return;
    if (what === 'play') {
      if (P.paused && P.atEnd) P.seek(P.t0);               // (at the end: from the start again)
      P.paused = !P.paused; autoPaused = false;
    } else if (what === 'slow') P.speed = P.speed === 0.5 ? 1 : 0.5;
    else if (what === 'fast') P.speed = P.speed === 2 ? 1 : 2;
    else if (what === 'ahead') P.followStep(-1);
    else if (what === 'behind') P.followStep(1);
    else if (what === 'me') { if (P.mine >= 0) P.follow = P.mine; }
    else if (what === 'close') { if (opts && opts.close) opts.close(); return; }
    setLabels();
  }
  function seekTo(clientX) {
    const r = $('rp-line').getBoundingClientRect();
    const u = F1.clamp((clientX - r.left) / Math.max(1, r.width), 0, 1);
    P.seek(P.t0 + u * (P.t1 - P.t0));
    const b = $('rp-bubble');
    b.textContent = 'Lap ' + lapOf(P.t) + ' · ' + fmt(P.t - P.tGo);
    b.style.left = (u * 100) + '%';
  }
  function wire() {
    if (wired) return;
    wired = true;
    const on = function (id, what) { $(id).addEventListener('click', function (e) { e.currentTarget.blur(); act(what); }); };
    on('rp-slow', 'slow'); on('rp-play', 'play'); on('rp-fast', 'fast'); on('rp-close', 'close');
    on('rp-prev', 'ahead'); on('rp-next', 'behind'); on('rp-me', 'me');
    // the bar: press anywhere on it and drag
    const line = $('rp-prog');
    line.addEventListener('pointerdown', function (e) {
      if (!P) return;
      drag = { id: e.pointerId };
      try { line.setPointerCapture(e.pointerId); } catch (err) { /* old browser */ }
      $('rp').classList.add('drag'); $('rp-bubble').classList.remove('hidden');
      seekTo(e.clientX);
      e.preventDefault();
    });
    line.addEventListener('pointermove', function (e) { if (drag && drag.id === e.pointerId) seekTo(e.clientX); });
    const end = function (e) { if (!drag || drag.id !== e.pointerId) return; drag = null; $('rp').classList.remove('drag'); $('rp-bubble').classList.add('hidden'); };
    line.addEventListener('pointerup', end); line.addEventListener('pointercancel', end);
    // a name in the timing tower: follow that car
    $('game').addEventListener('pointerdown', function (e) {
      if (!P || !P.R || !P.R.towerHits) return;
      const hits = P.R.towerHits;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (e.clientX >= h.x && e.clientX <= h.x + h.w && e.clientY >= h.y && e.clientY <= h.y + h.h) { P.followCode(h.code); setLabels(); break; }
      }
    });
    // laptop keys: Space pause / play, left slow-mo, right x2, up / down the car ahead / behind, Esc close
    window.addEventListener('keydown', function (e) {
      if (!P) return;
      const map = { Space: 'play', KeyP: 'play', ArrowLeft: 'slow', ArrowRight: 'fast', ArrowUp: 'ahead', ArrowDown: 'behind', Escape: 'close' };
      const what = map[e.code];
      if (!what) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat || what === 'ahead' || what === 'behind') act(what);
    }, true);
    window.addEventListener('resize', function () { if (P) setLabels(); });
  }
  const ReplayUI = {
    open: function (player, o) {
      P = player; opts = o || {};
      wire();
      for (const k in shownTxt) delete shownTxt[k];
      // the marks on the bar: where each lap began (every 5th lap in a long race)
      const line = $('rp-line');
      line.querySelectorAll('u').forEach(function (u) { u.remove(); });
      const every = P.rec.laps > 25 ? 5 : 1, len = Math.max(1e-3, P.t1 - P.t0);
      P.lapAt.forEach(function (t, i) {
        if ((i + 1) % every) return;
        const u = document.createElement('u'); u.style.left = (F1.clamp((t - P.t0) / len, 0, 1) * 100) + '%';
        line.insertBefore(u, line.firstChild);
      });
      $('rp-me').classList.toggle('hidden', true);
      $('rp').classList.remove('hidden');
      setLabels();
    },
    close: function () {
      P = null; opts = null; drag = null; autoPaused = false;
      $('rp').classList.add('hidden');
      $('rp').classList.remove('drag');
      $('rp-bubble').classList.add('hidden');
      if ($('rotate').dataset.rp) { delete $('rotate').dataset.rp; $('rotate').classList.add('hidden'); }
    },
    isOpen: function () { return !!P; },
    act: act,
    /* Every picture: the bar, the time, the lap and the FOLLOWING panel. */
    frame: function (pl) {
      if (pl !== P) return;
      const t = pl.shown ? pl.shown.t : pl.t, len = Math.max(1e-3, pl.t1 - pl.t0);
      const u = F1.clamp((t - pl.t0) / len, 0, 1);
      $('rp-fill').style.width = (u * 100).toFixed(2) + '%';
      $('rp-knob').style.left = (u * 100).toFixed(2) + '%';
      txt('rp-time', fmt(t - pl.tGo) + ' / ' + fmt(pl.t1 - pl.tGo));
      txt('rp-where', (pl.T.short || pl.T.name) + ' · Lap ' + lapOf(t) + ' of ' + pl.rec.laps);
      const rec = pl.rec, id = rec.ids[pl.follow], e = rec.entries[id], d = F1.driver(e.driverId), team = d ? F1.team(d.team) : null;
      const k = pl.shown ? pl.shown.k : 0, pos = rec.b[(k * rec.N + pl.follow) * NB + 2];
      let name = !e.isAI && e.name ? e.name : d ? d.name : e.driverId;
      if (phone() && (e.isAI || !e.name) && d) name = d.name.split(' ').slice(1).join(' ') || d.name;     // (phones: the surname)
      txt('rp-name', name);
      txt('rp-team', team ? team.name : '');
      txt('rp-fpos', pos === 255 ? '' : 'P' + (pos + 1) + ' of ' + pl.order.length);
      if (team) $('rp-fol').style.setProperty('--tc', F1.teamUiColor(team));
      $('rp-me').classList.toggle('hidden', pl.mine < 0 || pl.follow === pl.mine);
      if (pl.paused !== $('rp-play').classList.contains('paused')) setLabels();
      // a phone held upright: the replay waits until it is turned sideways (as driving does)
      const up = document.body.classList.contains('touch') && window.innerHeight > window.innerWidth && window.innerWidth < 600;
      if (up && !$('rotate').dataset.rp) {
        $('rotate').dataset.rp = '1';
        $('rotate-sub').textContent = 'The replay waits until you do';
        $('rotate').classList.remove('hidden');
        if (!pl.paused) { pl.paused = true; autoPaused = true; setLabels(); }
      } else if (!up && $('rotate').dataset.rp) {
        delete $('rotate').dataset.rp;
        $('rotate').classList.add('hidden');
        if (autoPaused) { pl.paused = false; autoPaused = false; setLabels(); }
      } else if (up) $('rotate').classList.remove('hidden');
    }
  };

  window.Replay = Replay;
  window.ReplayPlayer = Player;
  window.ReplayUI = ReplayUI;
})();
