/* Canvas renderer: track, cars, effects, HUD, minimap. World units are metres. */
(function () {
  'use strict';
  const F1 = window.F1;
  const TAU = Math.PI * 2;

  const COL = {
    forest: '#173d24', tree1: '#1f5530', tree2: '#2a6a3b', treeHi: 'rgba(255,255,255,0.06)',
    grassA: '#3f8a46', grassB: '#3a8141', barrier: '#c9ced3', armco: '#7d858c',
    asphalt: '#3a3c40', line: '#f2f2f2', kerbR: '#d62b2b', kerbW: '#f4f4f4',
    gravel: '#cdb98d', gravelDot: '#b9a476',
    // street circuits
    city: '#25272c', runoffSt: '#5d6168', bld: ['#3a3d44', '#444851', '#4f535c'], roof: 'rgba(255,255,255,0.07)',
    // old-town walls (narrow sections) and bridges
    stone: '#9a8566', stoneEdge: '#6f5f48', deck: '#55595f', bridgeSide: '#757a81',
    // (version 28 scenery) the grass's mown squares; a third kind of tree (darker, a conifer) and the trees' shadows;
    // the gravel's edge and rake marks; the grandstands' shadow, concrete, seats, stairs and roof; the buildings'
    // shadows, parapets and rooftop units
    grassM: '#357a3c', tree3: '#18442a', treeShade: 'rgba(4,18,8,0.42)', gravelEdge: '#a68f62', gravelRake: 'rgba(118,96,60,0.20)',
    standShade: 'rgba(0,0,0,0.30)', standFrame: '#8e949c', standSeat: '#2d5aa6', standAisle: '#c9ced4', standRoof: '#e9edf1', standRoofLine: 'rgba(0,0,0,0.16)',
    bldShade: 'rgba(0,0,0,0.30)', bldRim: 'rgba(255,255,255,0.13)', bldUnit: '#62676f',
    // (version 29) tarmac run-off: a little lighter than the track; the barriers' kinds
    runoffTar: '#70757d', water: '#2f6d98', waterHi: 'rgba(255,255,255,0.08)', shore: '#cbbd94',
    tyreWall: '#1d1e21', tyreRim: '#45474c', tyreBelt: '#d8dde2', tyreBelt2: '#c8342c',
    wallShade: '#8d9196', wallTop: '#d5d8db', fence: 'rgba(30,34,40,0.75)', tecA: '#2556a8', tecB: '#cf3a30'
  };
  /* Night races: everything away from the floodlit track is dark. */
  const COL_NIGHT = Object.assign({}, COL, {
    forest: '#0b1711', tree1: '#10261a', tree2: '#153222', treeHi: 'rgba(255,255,255,0.03)',
    grassA: '#254d2b', grassB: '#224627', armco: '#6f767d', asphalt: '#36383c',
    gravel: '#a8976f', gravelDot: '#96855f',
    city: '#0c0d11', runoffSt: '#4b4f56', bld: ['#17191e', '#1c1f25', '#22252c'], roof: 'rgba(255,255,255,0.035)',
    grassM: '#20442a', tree3: '#0a1a11', treeShade: 'rgba(0,0,0,0.38)', gravelEdge: '#857452', gravelRake: 'rgba(70,58,38,0.22)',
    standShade: 'rgba(0,0,0,0.4)', standFrame: '#454b53', standSeat: '#1d3a6e', standAisle: '#6b7178', standRoof: '#9aa1a9', standRoofLine: 'rgba(0,0,0,0.2)',
    bldShade: 'rgba(0,0,0,0.4)', bldRim: 'rgba(255,255,255,0.05)', bldUnit: '#2b2f36',
    runoffTar: '#50545b', water: '#0e2436', waterHi: 'rgba(255,255,255,0.04)', shore: '#3b3829',
    tyreWall: '#121315', tyreRim: '#2a2c30', tyreBelt: '#9aa0a6', tyreBelt2: '#8a2620',
    wallShade: '#4e5258', wallTop: '#8a8f95', fence: 'rgba(0,0,0,0.6)', tecA: '#183a75', tecB: '#8e2821'
  });
  /* Version 26, the Dam: a canyon in the desert - sandstone instead of the forest, dusty run-off, a few shrubs. */
  const COL_DESERT = Object.assign({}, COL, {
    forest: '#b89568', tree1: '#7c7a48', tree2: '#8f8a52', treeHi: 'rgba(255,255,255,0.08)',
    grassA: '#c8a97b', grassB: '#c2a274', gravel: '#a98d63', gravelDot: '#8f7552',
    grassM: '#bd9d70', tree3: '#6d6b3f', treeShade: 'rgba(60,40,20,0.3)', gravelEdge: '#8f7552', gravelRake: 'rgba(90,70,40,0.18)'
  });

  /* ---- Version 29: each track's own look. ground - what lies beyond the barriers: 'park' (as before: grass and
     woods), 'pine' (a dark forest, mostly conifers), 'fields' (farmland, a few trees), 'dry' (sunburnt grass, scattered
     trees and shrubs), 'tropical' (lush, with palms), 'dunes' (pale sand, dune grass, a few pines), 'desert' (sand, a
     few palms and shrubs). crowd: the colours in the grandstands. Street circuits keep their buildings (palms: some
     along the streets). Trees: [kind, share] - 0 and 1 broad-leaved (two greens), 2 conifer, 3 palm, 4 shrub. */
  const THEMES = {
    australia: { ground: 'park', water: [{ inside: true, margin: 34 }] }, china: { ground: 'park' },
    suzuka: { ground: 'park', wheel: [0.02, 95] },
    bahrain: { ground: 'desert' }, bahrainouter: { ground: 'desert' }, jeddah: { palms: true, water: [{ west: true, margin: 40, boats: 4 }] },
    miami: { palms: true }, montreal: { ground: 'park', water: [{ inside: true, margin: 26 }] },
    monaco: { water: [{ inside: false, s: [[0.6, 0.84]], margin: 12, max: 420, boats: 46 }], tunnel: [0.467, 0.563] }, barcelona: { ground: 'dry' },
    redbullring: { ground: 'pine', crowd: 'orange' }, silverstone: { ground: 'fields' }, spa: { ground: 'pine' },
    hungaroring: { ground: 'dry' }, zandvoort: { ground: 'dunes', crowd: 'orange' },
    monza: { ground: 'park', crowd: 'red', banking: [0.15, 0.24, 48] },
    madring: {}, baku: { water: [{ inside: false, s: [[0.86, 1], [0, 0.08]], margin: 90, boats: 6 }] }, singapore: { palms: true },
    austin: { ground: 'dry', tower: [0.8, 62] }, mexico: { ground: 'dry', stadium: [0.855, 0.93] },
    interlagos: { ground: 'park' }, lasvegas: { palms: true }, lusail: { ground: 'desert' },
    abudhabi: { ground: 'desert', water: [{ inside: true, s: [[0.78, 0.97]], margin: 26, max: 230, boats: 22 }], hotel: 0.86 },
    imola: { ground: 'park', crowd: 'red' }, paulricard: { ground: 'dry', stripes: true }, portimao: { ground: 'dry' },
    istanbul: { ground: 'dry' }, sochi: {}, mugello: { ground: 'park', crowd: 'red' }, nurburgring: { ground: 'pine' },
    hockenheim: { ground: 'pine' }, sepang: { ground: 'tropical' }, magnycours: { ground: 'fields' }, kyalami: { ground: 'dry' },
    jacarepagua: { ground: 'tropical' }, watkinsglen: { ground: 'pine' }
  };
  const GROUNDS = {
    park: { skip: 0.18, mix: [[0, 0.39], [1, 0.39], [2, 0.22]] },
    pine: { skip: 0.06, mix: [[2, 0.7], [0, 0.15], [1, 0.15]],
      day: { forest: '#10301d', tree3: '#143d26' }, night: { forest: '#08140d' } },
    fields: { skip: 0.87, mix: [[0, 0.5], [1, 0.5]], fields: ['#7c9a4c', '#9ea35a', '#6b8f43', '#b6ae68', '#86a050'],
      day: { forest: '#7a9a4b' }, night: { forest: '#1d2a17' } },
    dry: { skip: 0.5, mix: [[0, 0.3], [1, 0.25], [4, 0.45]], blot: ['rgba(214,196,120,0.16)', 'rgba(60,50,10,0.14)'],
      day: { forest: '#6d7641', tree1: '#4c672e', tree2: '#5b7736', shrub: '#77773f', grassA: '#4f8a40', grassM: '#46803a' },
      night: { forest: '#1b1e10', shrub: '#2b2c18' } },
    tropical: { skip: 0.1, mix: [[0, 0.35], [1, 0.35], [3, 0.3]],
      day: { forest: '#163f25', tree1: '#1e5c34', tree2: '#2a7340', palm: '#3f8a3e' }, night: { forest: '#0a1a10', palm: '#1d3a20' } },
    dunes: { skip: 0.3, mix: [[4, 0.78], [2, 0.22]], small: true, blot: ['rgba(255,250,225,0.22)', 'rgba(120,100,60,0.12)'],
      day: { forest: '#cdbf95', tree3: '#3d5c37', shrub: '#8fa862', treeShade: 'rgba(90,70,40,0.25)' }, night: { forest: '#3b3527', shrub: '#3c4a2a' } },
    desert: { skip: 0.9, mix: [[4, 0.7], [3, 0.3]], small: true, ripples: true, blot: ['rgba(255,240,200,0.2)', 'rgba(110,80,40,0.14)'],
      day: { forest: '#cfb384', grassA: '#c8ab7a', grassM: '#c0a272', gravel: '#ad9065', gravelEdge: '#917856', gravelRake: 'rgba(110,85,50,0.2)',
        palm: '#4f7a35', shrub: '#8b8550', treeShade: 'rgba(90,60,25,0.28)' },
      night: { forest: '#3a2f20', grassA: '#5e4f37', grassM: '#564933', gravel: '#6a5a40', gravelEdge: '#54472f', palm: '#2c4220', shrub: '#4a4630' } }
  };
  const CROWDS = {
    orange: ['#ff7a00', '#ff8c1a', '#f26a00', '#ffa040', '#ff7a00', '#ff8c1a', '#f26a00', '#ffffff', '#1f3d8c'],
    red: ['#d40000', '#e82020', '#b80000', '#d40000', '#e82020', '#b80000', '#ffd700', '#ffffff', '#1b7a2e'],
    mixed: ['#d62b2b', '#2c5ab0', '#f4f4f4', '#ffb300', '#1f8a3a', '#ff7a00', '#7a3cc8', '#111111']
  };
  /* The colours for track T: night, the Dam's desert, or the day's - then its ground's own. */
  function paletteFor(T) {
    const base = T.night ? COL_NIGHT : T.scene === 'dam' ? COL_DESERT : COL;
    const th = THEMES[T.id] || {}, gr = GROUNDS[th.ground];
    const pal = Object.assign({ palm: '#3f7a3a', shrub: '#6f7a40' }, base);
    if (gr) Object.assign(pal, T.night ? Object.assign({}, gr.day, gr.night) : gr.day || {});
    return pal;
  }

  /* Version 29: the closed lines round the parts of a grid (W x H points, h metres apart, from x0, y0) where V <= 0,
     traced square by square (marching squares) - each a list [x0, y0, x1, y1, ...], then smoothed (Taubin: no
     shrinking) with points about 3 m apart. */
  function isoLoops(V, W, H, x0, y0, h, iters) {
    const pt = function (e) {
      const k = e >> 1, k2 = (e & 1) ? k + W : k + 1, a = V[k], b = V[k2], t = a / (a - b);
      const ax = x0 + (k % W) * h, ay = y0 + Math.floor(k / W) * h, bx = x0 + (k2 % W) * h, by = y0 + Math.floor(k2 / W) * h;
      return [ax + (bx - ax) * t, ay + (by - ay) * t];
    };
    const next = new Map();
    for (let cy = 0; cy < H - 1; cy++) for (let cx = 0; cx < W - 1; cx++) {
      const k0 = cy * W + cx, k1 = k0 + 1, k2 = k0 + W + 1, k3 = k0 + W;
      const c = (V[k0] <= 0 ? 1 : 0) | (V[k1] <= 0 ? 2 : 0) | (V[k2] <= 0 ? 4 : 0) | (V[k3] <= 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const E = [2 * k0, 2 * k1 + 1, 2 * k3, 2 * k0 + 1];
      if (c === 5 || c === 10) {
        const mid = (V[k0] + V[k1] + V[k2] + V[k3]) / 4 <= 0;
        if (c === 5) { if (mid) { next.set(E[0], E[1]); next.set(E[2], E[3]); } else { next.set(E[0], E[3]); next.set(E[2], E[1]); } }
        else if (mid) { next.set(E[3], E[0]); next.set(E[1], E[2]); } else { next.set(E[1], E[0]); next.set(E[3], E[2]); }
        continue;
      }
      let ex = -1, en = -1;
      for (let q = 0; q < 4; q++) { const a = (c >> q) & 1, b = (c >> ((q + 1) & 3)) & 1; if (a && !b) ex = E[q]; else if (!a && b) en = E[q]; }
      next.set(ex, en);
    }
    const out = [], seen = new Set();
    next.forEach(function (to, from) {
      if (seen.has(from)) return;
      const p = [];
      let e = from;
      while (e !== undefined && !seen.has(e)) { seen.add(e); const q = pt(e); p.push(q[0], q[1]); e = next.get(e); }
      if (p.length < 12) return;
      // smoothed: resampled every ~3 m, then Taubin passes
      const n0 = p.length / 2, rs = [];
      for (let a = 0; a < n0; a++) {
        const b = (a + 1) % n0, ax = p[2 * a], ay = p[2 * a + 1], bx = p[2 * b], by = p[2 * b + 1], l = Math.hypot(bx - ax, by - ay), m = Math.max(1, Math.round(l / 3));
        for (let q = 0; q < m; q++) rs.push(ax + (bx - ax) * q / m, ay + (by - ay) * q / m);
      }
      let P = Float64Array.from(rs), Q = new Float64Array(rs.length);
      const n = rs.length / 2;
      for (let it = 0; it < (iters || 30) * 2; it++) {
        const k = it % 2 ? -0.53 : 0.5;
        for (let a = 0; a < n; a++) {
          const pa = (a - 1 + n) % n, na = (a + 1) % n;
          Q[2 * a] = P[2 * a] + k * ((P[2 * pa] + P[2 * na]) / 2 - P[2 * a]);
          Q[2 * a + 1] = P[2 * a + 1] + k * ((P[2 * pa + 1] + P[2 * na + 1]) / 2 - P[2 * a + 1]);
        }
        const t = P; P = Q; Q = t;
      }
      out.push(P);
    });
    return out;
  }

  const NEON = ['#ff3fa4', '#3fe0ff', '#a66bff', '#ffb03f'];
  let lampSprite = null;
  /* A soft pool of light (floodlight), drawn additively. */
  function getLampSprite() {
    if (lampSprite) return lampSprite;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,244,214,0.50)'); gr.addColorStop(0.35, 'rgba(255,240,205,0.18)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    lampSprite = c;
    return c;
  }

  let wetLampSprite = null;
  /* The pool of light on a wet track: brighter, with a hard glint in the middle (the lamp reflected in the water). */
  function getWetLampSprite() {
    if (wetLampSprite) return wetLampSprite;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,248,226,0.95)'); gr.addColorStop(0.12, 'rgba(255,244,214,0.6)'); gr.addColorStop(0.4, 'rgba(255,240,205,0.24)'); gr.addColorStop(1, 'rgba(255,236,190,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    wetLampSprite = c;
    return c;
  }
  /* '#rrggbb' colours mixed: a + (b - a) * t. */
  function mixHex(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = function (sh) { const x = (pa >> sh) & 255, y = (pb >> sh) & 255; return Math.round(x + (y - x) * t); };
    return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
  }
  /* A fixed pseudo-random number 0..1 for n (puddles: the same places every time). */
  function hash01(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

  function lerpAngle(a, b, t) { return a + F1.wrapAngle(b - a) * t; }

  /* (version 33) A closed shape (x0, y0, x1, y1, ...) added to a path turned the same way round as the grass's triangles
     (as the area sum's sign has it): pieces of one fill that all turn alike only ever add up where they overlap. */
  function shapeTurned(path, P) {
    let a = 0;
    for (let i = 0, n = P.length; i < n; i += 2) { const j = (i + 2) % n; a += P[i] * P[j + 1] - P[j] * P[i + 1]; }
    const n = P.length / 2;
    for (let k = 0; k < n; k++) {
      const i = a >= 0 ? k : n - 1 - k;
      if (k === 0) path.moveTo(P[i * 2], P[i * 2 + 1]); else path.lineTo(P[i * 2], P[i * 2 + 1]);
    }
    path.closePath();
  }
  function Renderer(canvas, opts) {
    this.cv = canvas;
    this.pixiWant = !!(window.EngineSwitch && window.EngineSwitch.pixi);     // (version 32: the new engine, on trial)
    // (opts.cpu, for testing: the canvas drawn without the graphics chip, as on a computer without graphics acceleration)
    this.cpu = !!(opts && opts.cpu);
    // (opts.tiles: the ground from stored tiles, see Tiles below, and a stored timing tower and dashboard. 'auto': the
    // tiles when the graphics chip draws the page (this.accel, from the game); 'always' (tests): also without it)
    this.tilesOn = !!(opts && opts.tiles);
    this.tileMode = opts && opts.tiles;
    this.ctx = canvas.getContext('2d', this.cpu ? { willReadFrequently: true } : undefined);
    this.tracks = {};
    this.cam = { x: 0, y: 0, a: -Math.PI / 2, z: 8, ready: false, lx: 0, ly: 0 };
    this.skids = [];
    this.parts = [];
    this.rainP = []; this.splash = [];       // rain streaks and splashes (screen space)
    this.wheelPrev = {};
    this.lastFrame = performance.now();
    this.resize();
    const self = this;
    // turning a phone sends a burst of size changes: stretch the picture at once, make the new canvas once it settles
    let rt = null;
    const later = function () {
      self.cv.style.width = window.innerWidth + 'px'; self.cv.style.height = window.innerHeight + 'px';
      clearTimeout(rt); rt = setTimeout(function () { self.resize(); }, 150);
    };
    window.addEventListener('resize', later);
    window.addEventListener('orientationchange', later);
    // (the graphics chip was reset, for example after the computer slept: pictures kept on it may have been wiped, so
    // the stored tiles and the other stored pictures are painted again)
    canvas.addEventListener('contextrestored', function () { tileEpoch++; });
  }

  Renderer.prototype.resize = function () {
    // lighter graphics: fewer canvas pixels. On a computer one per screen pixel; on a phone (whose screen packs in two or
    // three times as many) one and a half, so the picture stays sharp, not blurry
    // (soft: a computer on Auto graphics drawing without its graphics chip that can't keep up: 1.5 instead of 2)
    const phone = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.dpr = Math.min(this.lite ? (phone ? 1.5 : 1) : this.soft ? 1.5 : 2, window.devicePixelRatio || 1);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.cv.width = Math.round(this.w * this.dpr);
    this.cv.height = Math.round(this.h * this.dpr);
    this.cv.style.width = this.w + 'px';
    this.cv.style.height = this.h + 'px';
    if (this.pixi) this.pixi.resize();
  };

  /* Only the tracks in use keep their drawn shapes (ids: the ones to keep); one needed again is made again. */
  Renderer.prototype.keepTracks = function (ids) {
    for (const id in this.tracks) {
      const G = this.tracks[id];
      // (the stored tiles only for the track in use now, ids[0]: their memory let go at once)
      if (G.tiles && id !== ids[0]) { G.tiles.drop(); G.tiles = null; }
      if (G.tilesNext && id !== ids[0]) { G.tilesNext.drop(); G.tilesNext = null; }
      if (ids.indexOf(id) < 0) delete this.tracks[id];
    }
  };
  Renderer.prototype.hasTrack = function (id) { return !!this.tracks[id]; };

  /* Lighter graphics: fewer pixels to draw and no full-screen night effects. */
  Renderer.prototype.setLite = function (on) {
    if (!!this.lite === !!on) return;
    this.lite = !!on;
    this.resize();
  };
  /* Version 22: lighter rain (the spray, the falling drops and the puddles as in Low graphics, the rest of the picture
     as it is): Auto graphics on a computer that can't keep up in the rain (main.js watchFrames). */
  Renderer.prototype.setRainLite = function (on) { this.rainLite = !!on; };
  /* A slightly softer picture (sharpness 1.5 at most, not 2): Auto graphics on a computer that draws without its
     graphics chip and can't keep up. */
  Renderer.prototype.setSoft = function (on) {
    if (!!this.soft === !!on) return;
    this.soft = !!on;
    this.resize();
  };

  Renderer.prototype.resetEffects = function () {
    this.skids = []; this.skidBox = null;
    this.parts = [];
    this.wheelPrev = {};
    this.cam.ready = false;
  };

  // ------------------------------------------------------------- pit complex
  /* Short names that fit on a garage roof. */
  const GARAGE_NAMES = { mclaren: 'McLAREN', mercedes: 'MERCEDES', redbull: 'RED BULL', ferrari: 'FERRARI', williams: 'WILLIAMS', rb: 'RACING BULLS',
    aston: 'ASTON MARTIN', haas: 'HAAS', audi: 'AUDI', alpine: 'ALPINE', cadillac: 'CADILLAC' };

  /* Everything in the pit complex, built once per track. Offsets are measured from the track centre
     towards the pit side: track edge hw, pit wall, fast lane, working lane with the boxes, garages, paddock. */
  function buildPit(T) {
    const P = T.pit, side = P.side, L = T.length, ds = T.ds, hw = T.hw;
    const pt = function (s, d) { return F1.trackPoint(T, s, side * d); };
    const samp = function (arr, s) {
      s = F1.wrapS(s, L);
      const f = s / ds, i0 = Math.floor(f) % T.n, i1 = (i0 + 1) % T.n, t = f - Math.floor(f);
      const a = arr[i0], b = arr[i1];
      if (a !== a) return b;
      if (b !== b) return a;
      return a + (b - a) * t;
    };
    const offAt = function (s) { return samp(T.pitOff, s); };
    const inner = function (s) { return offAt(s) - P.half; };
    const outer = function (s) { return offAt(s) + P.half + samp(T.pitWork, s); };
    const konst = function (v) { return function () { return v; }; };
    const strip = function (sa, sb, fIn, fOut, step) {
      const path = new Path2D(), n = Math.max(1, Math.ceil((sb - sa) / (step || 2)));
      for (let k = 0; k <= n; k++) { const sv = sa + (sb - sa) * k / n, p = pt(sv, fIn(sv)); if (!k) path.moveTo(p.x, p.y); else path.lineTo(p.x, p.y); }
      for (let k = n; k >= 0; k--) { const sv = sa + (sb - sa) * k / n, p = pt(sv, fOut(sv)); path.lineTo(p.x, p.y); }
      path.closePath();
      return path;
    };
    const along = function (path, sa, sb, f, step) {
      const n = Math.max(1, Math.ceil((sb - sa) / (step || 2)));
      for (let k = 0; k <= n; k++) { const sv = sa + (sb - sa) * k / n, p = pt(sv, f(sv)); if (!k) path.moveTo(p.x, p.y); else path.lineTo(p.x, p.y); }
      return path;
    };
    const quad = function (sa, sb, da, db) { return [pt(sa, da), pt(sb, da), pt(sb, db), pt(sa, db)]; };
    const head = function (sv) { return F1.trackPoint(T, sv, 0).h; };
    const S0 = P.s0, S1 = P.s1, S2 = L + P.s2, S3 = L + P.s3;
    const pit = { texts: [], boxes: [], stands: [], garages: [], paddock: [] };

    // ground: concrete apron around the lanes, paddock behind the garages, the pit road itself
    pit.apron = strip(S1, S2, konst(P.wallOff + 0.3), konst(P.garFront + 0.2), 4);
    pit.ground = strip(P.gA - 10, P.gB + 10, konst(P.garBack - 0.5), konst(P.garBack + (P.paddock === false ? 2 : 28)), 6);   // (version 29: no paddock where there is no room)
    pit.road = strip(S0, S3, inner, outer, 2);
    let run = false;
    // pit wall between the track and the pit lane
    pit.wall = new Path2D();
    run = false;
    for (let k = 0; k <= Math.ceil((S3 - S0) / ds); k++) {
      const sv = S0 + k * ds, i = F1.idxAt(T, sv);
      if (T.pitWall[i]) { const p = pt(sv, P.wallOff); if (!run) pit.wall.moveTo(p.x, p.y); else pit.wall.lineTo(p.x, p.y); }
      run = !!T.pitWall[i];
    }
    // lane markings
    pit.lines = new Path2D();
    along(pit.lines, S0 + 28, S3 - 10, inner, 2);
    along(pit.lines, S0 + 28, S3 - 28, outer, 2);
    pit.dash = along(new Path2D(), P.gA - 6, P.gB + 6, function (sv) { return offAt(sv) + P.half; }, 3);
    pit.limit = [];
    [S1, S2].forEach(function (sv) { pit.limit.push([pt(sv, inner(sv) + 0.1), pt(sv, outer(sv) - 0.1)]); });
    // pit exit blend line: keeps the cars leaving the pits apart from the racing line
    let sb0 = S3;
    for (let sv = S2; sv < S3; sv += 1) if (inner(sv) < hw + 1.5) { sb0 = sv; break; }
    pit.blend = along(new Path2D(), sb0, S3 + 25, function (sv) { return sv <= S3 ? Math.min(hw - 0.3, inner(sv)) : hw - 0.3 - Math.min(2.2, (sv - S3) * 0.09); }, 2);
    pit.texts.push({ p: pt(S1 + 8, P.off), a: head(S1 + 8) + Math.PI / 2, t: '80', size: 3.6, color: 'rgba(255,255,255,0.8)' });
    pit.texts.push({ p: pt(S0 + 44, offAt(S0 + 44)), a: head(S0 + 44) + Math.PI / 2, t: 'PIT', size: 2.6, color: 'rgba(255,214,0,0.85)' });
    pit.texts.push({ p: pt(S2 - 8, P.off), a: head(S2 - 8) + Math.PI / 2, t: 'END', size: 2.0, color: 'rgba(255,255,255,0.6)' });
    // pit exit light (red while the race start is under way)
    pit.light = { p: pt(S2 + 2, outer(S2 + 2) + 1.4), a: head(S2 + 2) };

    const n = P.garages.length;
    const cont = function (sv) { return sv < P.gA - 1 ? sv + L : sv; };   // keep s increasing past the line
    pit.building = strip(P.gA - 1.2, P.gB + 1.2, konst(P.garFront), konst(P.garBack), 4);
    pit.roof = strip(P.gA - 1.2, P.gB + 1.2, konst(P.garFront + 1.7), konst(P.garBack), 4);     // over the cars parked inside
    pit.dividers = new Path2D();
    pit.ribs = new Path2D();
    along(pit.ribs, P.gA - 1.2, P.gB + 1.2, konst(P.garBack - 3), 6);
    F1.TEAMS.forEach(function (team, k) {
      const g = P.garages[n - 1 - k];
      const g0 = cont(g.s0), g1 = cont(g.s1), mid = cont(g.mid);
      const col = F1.teamUiColor(team);
      // painted box in the working lane: team outline, wheel marks, a stop bar for the front wing
      pit.boxes.push({
        color: col,
        outline: quad(mid - 4.4, mid + 4.4, P.boxOff - 2.5, P.boxOff + 2.5),
        marks: [[1.55, -0.77], [1.55, 0.77], [-1.95, -0.77], [-1.95, 0.77]].map(function (w) { return quad(mid + w[0] - 0.36, mid + w[0] + 0.36, P.boxOff + w[1] - 0.2, P.boxOff + w[1] + 0.2); }),
        stop: quad(mid + 2.95, mid + 3.2, P.boxOff - 1.2, P.boxOff + 1.2)
      });
      // team stand on the pit wall
      pit.stands.push({ color: col, body: quad(mid - 3.2, mid + 3.2, P.wallOff + 0.35, P.wallOff + 1.75), roof: quad(mid - 2.8, mid + 2.8, P.wallOff + 0.6, P.wallOff + 1.5) });
      // garage: coloured front, open door, name on the roof
      const label = GARAGE_NAMES[team.id] || team.name.toUpperCase();
      pit.garages.push({
        color: col,
        front: quad(g0, g1, P.garFront, P.garFront + 1.7),
        door: quad(g0 + 2.4, g1 - 2.4, P.garFront - 0.05, P.garFront + 0.7),
        // name on the roof, sized to the free depth when drawn (the web font may load later)
        name: { p: pt(mid, (P.garFront + 1.7 + P.garBack) / 2), a: head(mid) + Math.PI / 2, t: label, room: P.garBack - P.garFront - 1.7 - 1.6, color: tint(col, 0.35) }
      });
      const a = pt(g1 + 0.4, P.garFront), b = pt(g1 + 0.4, P.garBack);
      if (k > 0) { pit.dividers.moveTo(a.x, a.y); pit.dividers.lineTo(b.x, b.y); }
      // paddock: motorhome and two trucks behind the garage (version 29: none at Monaco - no room for them)
      if (P.paddock === false) return;
      pit.paddock.push({ color: col, kind: 'home', q: quad(g0 + 1.6, g1 - 1.6, P.garBack + 4.5, P.garBack + 13.5), roof: quad(g0 + 2.6, g1 - 2.6, P.garBack + 5.5, P.garBack + 12.5) });
      [P.garBack + 17, P.garBack + 21.6].forEach(function (dd, q) {
        const t0 = g0 + 2 + q * 2.5;
        pit.paddock.push({ color: col, kind: 'truck', q: quad(t0, t0 + 13.6, dd, dd + 2.55), cab: quad(t0 + 13.9, t0 + 16.4, dd + 0.05, dd + 2.5) });
      });
    });
    // bounds for culling
    let sx = 0, sy = 0, cnt = 0;
    const pts = [];
    for (let sv = S0; sv <= S3; sv += 20) { pts.push(pt(sv, 0), pt(sv, P.garBack + 30)); }
    pts.forEach(function (p) { sx += p.x; sy += p.y; cnt++; });
    pit.cx = sx / cnt; pit.cy = sy / cnt; pit.r = 0;
    pts.forEach(function (p) { pit.r = Math.max(pit.r, Math.hypot(p.x - pit.cx, p.y - pit.cy)); });
    pit.r += 30;
    return pit;
  }

  /* Overhead start-light gantry just past the line: five light units that match the start sequence. */
  function buildGantry(T) {
    const hw = T.hw, s0 = 3.4, s1 = 4.9, span = hw + 3.4;
    const q = function (sa, sb, da, db) { return [F1.trackPoint(T, sa, da), F1.trackPoint(T, sb, da), F1.trackPoint(T, sb, db), F1.trackPoint(T, sa, db)]; };
    const g = { beam: q(s0, s1, -span, span), legs: [q(s0 - 0.5, s1 + 0.5, -span - 1.4, -span + 0.2), q(s0 - 0.5, s1 + 0.5, span - 0.2, span + 1.4)], units: [] };
    for (let k = 0; k < 5; k++) {
      const d = -4.4 + k * 2.2;
      g.units.push({ box: q(s0 - 0.25, s1 + 0.25, d - 0.85, d + 0.85), c1: F1.trackPoint(T, (s0 + s1) / 2, d - 0.42), c2: F1.trackPoint(T, (s0 + s1) / 2, d + 0.42) });
    }
    const c = F1.trackPoint(T, (s0 + s1) / 2, 0);
    g.cx = c.x; g.cy = c.y;
    return g;
  }

  /* Mix a #rrggbb colour with white (k = 0..1). */
  function tint(hex, k) {
    const n = parseInt(hex.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const m = function (c) { return Math.round(c + (255 - c) * k); };
    return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')';
  }

  /* World-space text (size in metres). */
  function worldText(ctx, t) {
    ctx.save();
    ctx.translate(t.p.x, t.p.y); ctx.rotate(t.a); ctx.scale(t.size / 40, t.size / 40);
    ctx.font = '900 40px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = t.color; ctx.fillText(t.t, 0, 2);
    ctx.restore();
  }

  // ------------------------------------------------------------- track prep
  Renderer.prototype.prep = function (T) {
    if (this.tracks[T.id]) return this.tracks[T.id];
    const N = T.n, X = T.x, Y = T.y, NX = T.nx, NY = T.ny, hw = T.hw;
    const G = { chunks: [], trees: new Map(), deco: [] };
    const PAL = paletteFor(T), TH = THEMES[T.id] || {}, GR = GROUNDS[TH.ground] || GROUNDS.park;     // (version 29: its own look)
    G.pal = PAL;
    const CH = 40;
    function off(i, d) { return [X[i] + NX[i] * d, Y[i] + NY[i] * d]; }
    const wallS = function (i, side) { return side < 0 ? T.wallN[i] : T.wallP[i]; };
    // (version 29: how far a point's own ground reaches - the barrier, or where another part's ground begins)
    const reachS = function (i, side) { return side < 0 ? T.reachN[i] : T.reachP[i]; };
    const gravS = function (i, side) { return side < 0 ? T.gravN[i] : T.gravP[i]; };
    for (let c0 = 0; c0 < N; c0 += CH) {
      const c1 = Math.min(N, c0 + CH);
      const ch = { center: new Path2D(), edges: new Path2D(), kerbR: new Path2D(), kerbAll: new Path2D(), gravel: new Path2D(), tarmac: new Path2D(),
        gravelEdge: new Path2D(), rake: new Path2D(),
        narrowFill: new Path2D(), narrowLine: new Path2D(), cx: 0, cy: 0, r: 0, c0: c0, c1: c1, pudL: [], k: G.chunks.length };
      const HWE = T.hwE;
      let sx = 0, sy = 0;
      for (let k = c0; k <= c1; k++) {
        const i = k % N;
        if (k === c0) ch.center.moveTo(X[i], Y[i]); else ch.center.lineTo(X[i], Y[i]);
        sx += X[i]; sy += Y[i];
      }
      ch.cx = sx / (c1 - c0 + 1); ch.cy = sy / (c1 - c0 + 1);
      for (let k = c0; k <= c1; k++) { const i = k % N; ch.r = Math.max(ch.r, Math.hypot(X[i] - ch.cx, Y[i] - ch.cy)); }
      ch.r += T.maxWall + 6;
      if (T.night) ch.lamps = [];
      // (version 29) the run-off: out to the barrier along each point's sideways line, in triangles each turned the same
      // way round (on the inside of a bend the lines cross; turned alike, overlapping triangles still fill)
      ch.grass = new Path2D();
      const tri = function (ax, ay, bx, by, cx, cy) {
        if ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0) { const tx = bx, ty = by; bx = cx; by = cy; cx = tx; cy = ty; }
        ch.grass.moveTo(ax, ay); ch.grass.lineTo(bx, by); ch.grass.lineTo(cx, cy); ch.grass.closePath();
      };
      for (const side of [-1, 1]) {
        // (one outline - out along the centre line, back along the edge - unless the lines out to the edge cross,
        // as on the inside of a tight bend: then triangles, so it still fills; one outline is far quicker to fill)
        const E = [];
        let folded = false;
        for (let k = c0; k <= c1; k++) { const i = k % N; E.push(off(i, side * (side < 0 ? T.fillN[i] : T.fillP[i]))); }
        for (let k = c0; k < c1 && !folded; k++) {
          const i = k % N, j = (k + 1) % N, a = E[k - c0], b = E[k - c0 + 1];
          // (the edge runs the same way as the centre line, and the two lines out don't cross)
          if ((b[0] - a[0]) * (X[j] - X[i]) + (b[1] - a[1]) * (Y[j] - Y[i]) <= 0) folded = true;
          const cr1 = (X[j] - X[i]) * (a[1] - Y[i]) - (Y[j] - Y[i]) * (a[0] - X[i]), cr2 = (X[j] - X[i]) * (b[1] - Y[i]) - (Y[j] - Y[i]) * (b[0] - X[i]);
          if (Math.sign(cr1) !== side || Math.sign(cr2) !== side) folded = true;
        }
        if (!folded) {
          // (version 33: every piece of grass turned the same way round, as the triangles are - an outline on one side
          // of the track goes round the other way to one on the other side, and where the two overlapped, as where the
          // track doubles back, they cancelled out: odd wedges of bare ground in the grass)
          const P = [];
          for (let k = c0; k <= c1; k++) { const i = k % N; P.push(X[i], Y[i]); }
          for (let k = c1; k >= c0; k--) { const e = E[k - c0]; P.push(e[0], e[1]); }
          shapeTurned(ch.grass, P);
          continue;
        }
        for (let k = c0; k < c1; k++) {
          const i = k % N, j = (k + 1) % N, a = E[k - c0], b = E[k - c0 + 1];
          tri(X[i], Y[i], X[j], Y[j], b[0], b[1]);
          tri(X[i], Y[i], b[0], b[1], a[0], a[1]);
        }
      }
      // white edge lines (closer together where the track narrows)
      for (const side of [-1, 1]) {
        for (let k = c0; k <= c1; k++) {
          const i = k % N, p = off(i, side * (HWE[i] - 0.45));
          if (k === c0) ch.edges.moveTo(p[0], p[1]); else ch.edges.lineTo(p[0], p[1]);
        }
      }
      // narrow sections: old stone walls cover the road beyond the usable width
      for (let k = c0; k < c1; k++) {
        const i = k % N, j = (k + 1) % N;
        if (HWE[i] > hw - 0.05 && HWE[j] > hw - 0.05) continue;
        ch.narrow = true;
        for (const side of [-1, 1]) {
          const a = off(i, side * (HWE[i] + 0.5)), b = off(j, side * (HWE[j] + 0.5)), c = off(j, side * (hw + 2.2)), d = off(i, side * (hw + 2.2));
          ch.narrowFill.moveTo(a[0], a[1]); ch.narrowFill.lineTo(b[0], b[1]); ch.narrowFill.lineTo(c[0], c[1]); ch.narrowFill.lineTo(d[0], d[1]); ch.narrowFill.closePath();
          ch.narrowLine.moveTo(a[0], a[1]); ch.narrowLine.lineTo(b[0], b[1]);
        }
      }
      // kerbs + gravel quads
      for (let k = c0; k < c1; k++) {
        const i = k % N, j = (k + 1) % N;
        // (version 29: each side's kerb on its own - on the inside at the apex, on the outside at the exit)
        const red = k % 2 === 0;
        for (const side of [-1, 1]) {
          const bit = side < 0 ? 1 : 2;
          if (!(T.kerb[i] & bit) || !(T.kerb[j] & bit)) continue;
          // the whole kerb is filled white, then the red blocks (every other one) go on top: no seams between blocks
          const a = off(i, side * (HWE[i] - 0.2)), b = off(j, side * (HWE[j] - 0.2)), c = off(j, side * (HWE[j] + T.kerbW)), d = off(i, side * (HWE[i] + T.kerbW));
          for (const pth of red ? [ch.kerbR, ch.kerbAll] : [ch.kerbAll]) { pth.moveTo(a[0], a[1]); pth.lineTo(b[0], b[1]); pth.lineTo(c[0], c[1]); pth.lineTo(d[0], d[1]); pth.closePath(); }
        }
        for (const side of [-1, 1]) {
          const bit = side < 0 ? 1 : 2;
          if ((T.gravel[i] & bit) && (T.gravel[j] & bit)) {
            // (version 29: as far out as the bed goes - gravel, or a tarmac run-off)
            const w1 = gravS(i, side), w2 = gravS(j, side);
            // starts just under the track edge (the kerbs are drawn on top), so no grass shows next to the kerbs or the track
            const g0 = hw - 0.25, pth = (T.tarmac[i] & bit) ? ch.tarmac : ch.gravel;
            const a = off(i, side * g0), b = off(j, side * g0), c = off(j, side * w2), d = off(i, side * w1);
            pth.moveTo(a[0], a[1]); pth.lineTo(b[0], b[1]); pth.lineTo(c[0], c[1]); pth.lineTo(d[0], d[1]); pth.closePath();
          }
        }
      }
      // (version 28) the gravel's outer edge (where it meets the grass) and the marks of the rake along it
      for (const side of [-1, 1]) {
        const bit = side < 0 ? 1 : 2;
        const lineAt = function (path, dOf) {
          let on = false;
          for (let k = c0; k <= c1; k++) {
            const i = k % N, j = (k + 1) % N, g = (T.gravel[i] & bit) && !(T.tarmac[i] & bit) && (k === c1 || ((T.gravel[j] & bit) && !(T.tarmac[j] & bit)));
            if (!g) { on = false; continue; }
            const d = dOf(i);
            if (d === null) { on = false; continue; }
            const a = off(i, side * d);
            if (on) path.lineTo(a[0], a[1]); else { path.moveTo(a[0], a[1]); on = true; }
          }
        };
        lineAt(ch.gravelEdge, function (i) { return gravS(i, side); });
        for (let r = 0; r < 8; r++) {
          lineAt(ch.rake, function (i) { const d = hw + T.kerbW + 1.6 + r * 1.7; return d < gravS(i, side) - 1.2 ? d : null; });
        }
      }
      // where water collects in heavy rain (near the edges)
      for (let k = c0; k < c1; k++) {
        if (k % 8 || hash01(k) > 0.36) continue;
        const i = k % N, side = hash01(k + 0.5) < 0.5 ? -1 : 1, d = side * (HWE[i] - 1.0 - hash01(k + 0.25) * 2.2);
        const p = off(i, d), rx = 1.3 + hash01(k + 0.75) * 2.2, ry = 0.55 + hash01(k + 0.6) * 0.75;
        ch.pudL.push({ x: p[0], y: p[1], a: T.hd[i], l: rx * 1.25, w: ry * 1.35, v: Math.floor(hash01(k + 0.9) * 4) });
      }
      G.chunks.push(ch);
    }

    // (version 29) the barriers: the lines round the edge of the run-off and between parts of the track (tracks.js
    // buildBarriers), each piece in the section of the track it belongs to (so only those in view are drawn), and of
    // its kind: concrete walls with a debris fence on the street circuits; on the others a metal rail, a tyre wall
    // behind the gravel (or tarmac) beds, and red and blue impact barriers where cars arrive fastest - at the end of the
    // long straights before the slow corners. A barrier round the edge is drawn half its width further out: its inner
    // face is where the cars hit it. Night races: floodlights behind the barriers round the edge, every 44 m.
    const KINDS = ['bRail', 'bTyre', 'bWall', 'bTec'], HALF = [0.45, 0.75, 0.4, 0.6];
    G.chunks.forEach(function (ch) { KINDS.forEach(function (k) { ch[k] = new Path2D(); }); ch.bTyreF = new Path2D(); ch.bFence = new Path2D(); });
    // where the impact barriers go: the outside of a corner at the end of a straight of 300 m or more, if it is a
    // slow one, from 60 m before it to its middle (bits per side as the kerbs: 1 the - side, 2 the + side)
    const tec = new Uint8Array(N), CL = T.cornerList || [];
    CL.forEach(function (c, k) {
      const prev = CL[(k - 1 + CL.length) % CL.length], run = F1.wrapS(c.s0 - prev.s1, T.length);
      if (T.street || run < 300 || c.r > 40 || Math.abs(c.turn) < 50) return;
      const bit = c.sign > 0 ? 1 : 2;
      for (let s = c.s0 - 60; s <= (c.s0 + c.s1) / 2; s += T.ds) tec[F1.idxAt(T, s)] |= bit;
    });
    const kindOf = function (ln, q) {
      if (T.street) return 2;
      if (!ln.loop) return 0;
      const o = ln.o[q], bit = ln.sd[q] < 0 ? 1 : 2;
      if (tec[o] & bit) return 3;
      for (let m = -8; m <= 8; m += 2) if (T.gravel[(o + m + N) % N] & bit) return 1;
      return 0;
    };
    (T.barriers || []).forEach(function (ln) {
      const p = ln.p, n = p.length / 2, CHn = G.chunks.length;
      const kind = new Uint8Array(n);
      for (let a = 0; a < n; a++) kind[a] = kindOf(ln, a);
      // (no bits of another kind shorter than 6 m)
      for (let a = 0; a < n; a++) {
        if (kind[a] === kind[(a - 1 + n) % n]) continue;
        let len = 1;
        while (len < 5 && kind[(a + len) % n] === kind[a]) len++;
        if (len < 5) for (let m = 0; m < len; m++) kind[(a + m) % n] = kind[(a - 1 + n) % n];
      }
      // outwards: to the right of the way a line round the edge runs (the run-off is on its left)
      const ox = new Float64Array(n), oy = new Float64Array(n);
      for (let a = 0; a < n; a++) {
        const pa = ln.loop ? (a - 1 + n) % n : Math.max(0, a - 1), na = ln.loop ? (a + 1) % n : Math.min(n - 1, a + 1);
        const dx = p[2 * na] - p[2 * pa], dy = p[2 * na + 1] - p[2 * pa + 1], l = Math.hypot(dx, dy) || 1;
        ox[a] = dy / l; oy[a] = -dx / l;
      }
      const at = function (a, k, d) { const h = ln.loop ? HALF[k] + d : d; return [p[2 * a] + ox[a] * h, p[2 * a + 1] + oy[a] * h]; };
      const last = ln.loop ? n : n - 1;
      let cur = -1, ck = -1, run = 0;
      for (let a = 0; a <= last; a++) {
        const q = a % n, c = Math.min(CHn - 1, Math.floor(ln.o[q] / CH)), k = kind[q];
        const ch = G.chunks[c];
        if (c !== cur || k !== ck || a === 0) {
          const from = a > 0 ? (a - 1) % n : q, kk = a > 0 && k !== ck ? k : k;
          const s0 = at(from, kk, 0);
          ch[KINDS[kk]].moveTo(s0[0], s0[1]);
          if (kk === 1) { const f = at(from, kk, -0.62); ch.bTyreF.moveTo(f[0], f[1]); }
          if (kk === 2) { const f = at(from, kk, ln.loop ? 0.62 : 0); ch.bFence.moveTo(f[0], f[1]); }
          cur = c; ck = k;
        }
        const pt = at(q, k, 0);
        ch[KINDS[k]].lineTo(pt[0], pt[1]);
        if (k === 1) { const f = at(q, k, -0.62); ch.bTyreF.lineTo(f[0], f[1]); }
        if (k === 2 && ln.loop) { const f = at(q, k, 0.62); ch.bFence.lineTo(f[0], f[1]); }
        if (T.night && ln.loop && a < n) {
          run += a ? Math.hypot(p[2 * q] - p[2 * ((a - 1 + n) % n)], p[2 * q + 1] - p[2 * ((a - 1 + n) % n) + 1]) : 0;
          if (run >= 44) { run = 0; ch.lamps.push([p[2 * q] + ox[q] * 2.6, p[2 * q + 1] + oy[q] * 2.6]); }
        }
      }
      // the free end of a barrier between two parts of the track: a bundle of tyres
      if (!ln.loop) {
        for (const e of [0, n - 1]) {
          const ch = G.chunks[Math.min(CHn - 1, Math.floor(ln.o[e] / CH))];
          let bd = Infinity;
          (T.barriers || []).forEach(function (l2) { if (!l2.loop) return; for (let m = 0; m < l2.p.length; m += 6) bd = Math.min(bd, Math.hypot(l2.p[m] - p[2 * e], l2.p[m + 1] - p[2 * e + 1])); });
          if (bd > 4) { ch.bTyre.moveTo(p[2 * e] + 0.9, p[2 * e + 1]); ch.bTyre.arc(p[2 * e], p[2 * e + 1], 0.9, 0, TAU); }
        }
      }
    });
    // (version 29) brake boards: 150, 100 and 50 m before the slow corners at the end of the longer straights, on the
    // outside; marshal posts: behind the barrier on the outside of the corners
    G.boards = []; G.marshals = [];
    const outsideAt = function (x, y) {
      // (beyond the barrier on that side of the nearest point of the track)
      let best = Infinity, bi = -1;
      for (let i = 0; i < N; i += 2) { const d = (X[i] - x) * (X[i] - x) + (Y[i] - y) * (Y[i] - y); if (d < best) { best = d; bi = i; } }
      const side = (x - X[bi]) * NX[bi] + (y - Y[bi]) * NY[bi] > 0 ? 1 : -1;
      return Math.sqrt(best) > wallS(bi, side) + 1.5;
    };
    CL.forEach(function (c, k) {
      const prev = CL[(k - 1 + CL.length) % CL.length], run = F1.wrapS(c.s0 - prev.s1, T.length);
      const out = c.sign > 0 ? -1 : 1;
      if (run >= 260 && c.r < 70 && Math.abs(c.turn) >= 40) {
        [150, 100, 50].forEach(function (m, q) {
          const s = c.s0 - m, i = F1.idxAt(T, s), d = out * (T.hwE[i] + (T.kerb[i] & (out < 0 ? 1 : 2) ? T.kerbW : 0) + (T.street ? 0.9 : 2.2));
          if (!T.street && Math.abs(d) > wallS(i, out) - 1) return;
          const pt = F1.trackPoint(T, s, d);
          G.boards.push({ x: pt.x, y: pt.y, a: T.hd[i], n: 3 - q });
        });
      }
      if (!T.street && Math.abs(c.turn) >= 30) {
        const i = F1.idxAt(T, (c.s0 + c.s1) / 2), d = out * (wallS(i, out) + 4.5), pt = F1.trackPoint(T, (c.s0 + c.s1) / 2, d);
        if (outsideAt(pt.x, pt.y)) G.marshals.push({ x: pt.x, y: pt.y, a: T.hd[i] });
      }
    });

    // (and the little patches of ground left inside the run-off: grass too)
    (T.runoffPatches || []).forEach(function (pt) {
      const ch = G.chunks[Math.min(G.chunks.length - 1, Math.floor(pt.o / CH))];
      shapeTurned(ch.grass, pt.p);           // (version 33: turned the same way round as the rest of the grass)
    });

    // a bridge (Suzuka): the upper road over the crossing, drawn after the cars underneath it
    if (T.bridge) {
      const B = T.bridge, iU = F1.idxAt(T, B.sU), wU = T.wall[iU];
      const road = new Path2D(), shadow = new Path2D(), edges = new Path2D();
      for (let s = B.sU - B.span, k = 0; s <= B.sU + B.span + 0.01; s += 2, k++) {
        const p = F1.trackPoint(T, s, 0);
        if (k) road.lineTo(p.x, p.y); else road.moveTo(p.x, p.y);
      }
      // the shadow falls beside the bridge (not past its ends, where the road is back on the ground)
      for (let s = B.sU - B.span + 4.5, k = 0; s <= B.sU + B.span - 4.5 + 0.01; s += 2, k++) {
        const p = F1.trackPoint(T, s, 0);
        if (k) shadow.lineTo(p.x + 2.4, p.y + 3.4); else shadow.moveTo(p.x + 2.4, p.y + 3.4);
      }
      for (const side of [-1, 1]) {
        for (let s = B.sU - B.span, k = 0; s <= B.sU + B.span + 0.01; s += 2, k++) {
          const p = F1.trackPoint(T, s, side * (hw - 0.45));
          if (k) edges.lineTo(p.x, p.y); else edges.moveTo(p.x, p.y);
        }
      }
      G.bridge = { road: road, shadow: shadow, edges: edges, w: wU, cx: B.x, cy: B.y, r: B.span + wU + 10 };
    }

    // banked corners: the road gets lighter towards the outside (the high side), with a barrier along the top
    G.banks = (T.banked || []).map(function (z) {
      const mid = F1.idxAt(T, (z.s0 + z.s1) / 2), out = T.curv[mid] > 0 ? -1 : 1;      // the outside of the corner
      // four layers, each starting and ending a little later: the shading fades in and out
      const b1 = new Path2D(), b2 = new Path2D(), top = new Path2D();
      let sx = 0, sy = 0, n = 0;
      for (let layer = 0; layer < 4; layer++) {
        let k = 0;
        for (let sv = z.s0 - 18 + layer * 9; sv <= z.s1 + 18 - layer * 9; sv += 2, k++) {
          const a = F1.trackPoint(T, sv, out * hw * 0.52), b = F1.trackPoint(T, sv, out * hw * 0.8);
          if (k) { b1.lineTo(a.x, a.y); b2.lineTo(b.x, b.y); } else { b1.moveTo(a.x, a.y); b2.moveTo(b.x, b.y); }
          if (!layer) { sx += a.x; sy += a.y; n++; }
        }
      }
      for (let sv = z.s0, k = 0; sv <= z.s1; sv += 2, k++) {
        const c = F1.trackPoint(T, sv, out * (hw + 0.5));
        if (k) top.lineTo(c.x, c.y); else top.moveTo(c.x, c.y);
      }
      return { b1: b1, b2: b2, top: top, cx: sx / n, cy: sy / n, r: (z.s1 - z.s0) / 2 + 40 };
    });

    // start/finish chequers, grid boxes, DRS lines
    G.marks = new Path2D();
    G.chequerB = new Path2D();
    G.chequerW = new Path2D();
    const sq = 1.0;
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < Math.round((2 * hw) / sq); col++) {
        const s0 = row * sq - sq, d0 = -hw + col * sq;
        const p1 = F1.trackPoint(T, s0, d0), p2 = F1.trackPoint(T, s0 + sq, d0), p3 = F1.trackPoint(T, s0 + sq, d0 + sq), p4 = F1.trackPoint(T, s0, d0 + sq);
        const path = (row + col) % 2 ? G.chequerB : G.chequerW;
        path.moveTo(p1.x, p1.y); path.lineTo(p2.x, p2.y); path.lineTo(p3.x, p3.y); path.lineTo(p4.x, p4.y); path.closePath();
      }
    }
    for (let k = 0; k < 22; k++) {
      const s = T.length - 7 - 8 * k + 2.9;
      const side = (k % 2 === 0 ? 1 : -1) * T.poleSide;
      const a = F1.trackPoint(T, s, side * 2.6 - 1.3), b = F1.trackPoint(T, s, side * 2.6 + 1.3);
      const a2 = F1.trackPoint(T, s - 1.2, side * 2.6 - 1.3), b2 = F1.trackPoint(T, s - 1.2, side * 2.6 + 1.3);
      G.marks.moveTo(a2.x, a2.y); G.marks.lineTo(a.x, a.y); G.marks.lineTo(b.x, b.y); G.marks.lineTo(b2.x, b2.y);
    }
    G.drsLines = new Path2D();
    G.drsDet = new Path2D();
    T.drs.forEach(function (z) {
      const a = F1.trackPoint(T, z.start, -hw + 0.4), b = F1.trackPoint(T, z.start, hw - 0.4);
      G.drsLines.moveTo(a.x, a.y); G.drsLines.lineTo(b.x, b.y);
      const c = F1.trackPoint(T, z.detect, -hw + 0.4), d = F1.trackPoint(T, z.detect, hw - 0.4);
      G.drsDet.moveTo(c.x, c.y); G.drsDet.lineTo(d.x, d.y);
    });

    // (version 26) the Dam's scenery first: the stands and the shrubs keep off its water
    if (T.scene === 'dam') G.dam = buildDamScene(T);
    // pit lane, garages, paddock; start-light gantry over the grid
    if (T.pit) G.pit = buildPit(T);
    G.gantry = buildGantry(T);
    // (version 26) the Dam: the lake, the dam, the canyon and its river, the spillway, the bridge, the tunnel; and on
    // every track with hills, the light and shade of the slopes on the road
    if (T.gr) G.slope = buildSlopeShade(T);

    // trees outside the barriers (spatial hash, 100 m cells)
    const rand = F1.rng(T.n * 7 + 3);
    const b = T.bounds, pad = 260, sp = 13;
    const cell = 60, grid = new Map();
    for (let i = 0; i < N; i += 2) {
      const key = Math.floor(X[i] / cell) + ',' + Math.floor(Y[i] / cell);
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(i);
    }
    const trand = F1.rng(T.n * 17 + 11), brand = F1.rng(T.n * 19 + 7);   // (version 28: the trees' and buildings' looks - their own random numbers, so where they stand is as before)
    function nearTrack(x, y) {
      const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
      let best = Infinity, bi = 0;
      for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) {
        const list = grid.get(gx + ',' + gy);
        if (!list) continue;
        for (let q = 0; q < list.length; q++) { const i = list[q]; const d = (X[i] - x) * (X[i] - x) + (Y[i] - y) * (Y[i] - y); if (d < best) { best = d; bi = i; } }
      }
      // (version 29: and how far the barrier is on that side)
      const wv = (x - X[bi]) * NX[bi] + (y - Y[bi]) * NY[bi] > 0 ? T.wallP[bi] : T.wallN[bi];
      return [Math.sqrt(best), bi, wv];
    }
    // (version 29) water: the lakes, the harbour, the sea and the marina (THEMES water) - on a grid 6 m apart, the
    // ground far enough beyond the barriers (margin) on the side asked for (inside the circuit or out), next to the
    // parts of the track asked for (s: fractions of the lap), or the sea west of it all; then on into the ground far
    // from the track it joins. The shore: smoothed. Boats on some.
    if (TH.water && !G.dam) {
      const wh = 6, padW = 420, wx0 = b.minX - padW, wy0 = b.minY - padW;
      const WW = Math.ceil((b.maxX - b.minX + 2 * padW) / wh) + 1, WH = Math.ceil((b.maxY - b.minY + 2 * padW) / wh) + 1;
      const sel = new Uint8Array(WW * WH), far = new Uint8Array(WW * WH), wetGrid = new Uint8Array(WW * WH);
      const loops = [], boats = [];
      TH.water.forEach(function (sp) {
        sel.fill(0); far.fill(0);
        const queue = [];
        for (let cy = 0; cy < WH; cy++) for (let cx = 0; cx < WW; cx++) {
          const k = cy * WW + cx, x = wx0 + cx * wh, y = wy0 + cy * wh;
          if (sp.west && x > b.minX - sp.margin + 14 * Math.sin(y / 97) + 9 * Math.sin(y / 41)) continue;
          const nt = nearTrack(x, y);
          if (nt[0] === Infinity) { far[k] = 1; if (sp.west) { sel[k] = 1; queue.push(k); } continue; }
          const beyond = nt[0] - nt[2];
          if (beyond < sp.margin + 6 * Math.sin(x / 53 + y / 71)) continue;
          if (sp.max && beyond > sp.max) continue;
          const i = nt[1], side = (x - X[i]) * NX[i] + (y - Y[i]) * NY[i] > 0 ? 1 : -1;
          if (sp.inside !== undefined && (side === (T.turnSign || 1)) !== sp.inside) continue;
          if (sp.s) { const f = i / N; if (!sp.s.some(function (r) { return f >= r[0] && f <= r[1]; })) continue; }
          sel[k] = 1; queue.push(k);
        }
        // (on into the ground far from the track that it reaches)
        if (!sp.max) while (queue.length) {
          const k = queue.pop(), cx = k % WW, cy = Math.floor(k / WW);
          for (const d of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const ax = cx + d[0], ay = cy + d[1];
            if (ax < 0 || ay < 0 || ax >= WW || ay >= WH) continue;
            const q = ay * WW + ax;
            if (far[q] && !sel[q]) { sel[q] = 1; queue.push(q); }
          }
        }
        // (what is wet, for keeping trees and buildings out of it: the grid's own points - the shore is drawn
        // smoothed from them, within a few metres)
        for (let k = 0; k < WW * WH; k++) if (sel[k]) wetGrid[k] = 1;
        const V = new Float32Array(WW * WH);
        for (let k = 0; k < WW * WH; k++) V[k] = sel[k] ? -1 : 1;
        for (let cy = 0; cy < WH; cy++) for (let cx = 0; cx < WW; cx++) if (cx === 0 || cy === 0 || cx === WW - 1 || cy === WH - 1) V[cy * WW + cx] = 1;
        const L = isoLoops(V, WW, WH, wx0, wy0, wh, 24).filter(function (p) {
          let a = 0; const n = p.length / 2;
          for (let q = 0; q < n; q++) { const r = (q + 1) % n; a += p[2 * q] * p[2 * r + 1] - p[2 * r] * p[2 * q + 1]; }
          return Math.abs(a) / 2 > 600;
        });
        L.forEach(function (p) { loops.push(p); });
        // boats: moored in rows near the shore (a harbour, a marina), or a few out at sea
        const br = F1.rng(T.n * 23 + loops.length);
        for (let tries = 0, made = 0; tries < 4000 && made < (sp.boats || 0); tries++) {
          const k = Math.floor(br() * WW * WH);
          if (!sel[k]) continue;
          const cx = k % WW, cy = Math.floor(k / WW), x = wx0 + cx * wh, y = wy0 + cy * wh;
          let edge = 99;
          for (let r = 1; r <= 4 && edge === 99; r++) for (const d of [[r, 0], [-r, 0], [0, r], [0, -r]]) { const q = (cy + d[1]) * WW + cx + d[0]; if (!sel[q]) { edge = r; break; } }
          if (sp.margin < 50 ? edge > 3 || edge < 2 : edge < 4) continue;
          const big = br() < 0.3, len = big ? 16 + br() * 14 : 8 + br() * 6;
          boats.push({ x: x, y: y, a: br() * TAU, l: len, w: len * 0.3 });
          made++;
        }
      });
      const path = new Path2D();
      loops.forEach(function (p) { path.moveTo(p[0], p[1]); for (let q = 2; q < p.length; q += 2) path.lineTo(p[q], p[q + 1]); path.closePath(); });
      G.water = {
        path: path, boats: boats,
        wet: function (x, y, m) {
          const cx = Math.round((x - wx0) / wh), cy = Math.round((y - wy0) / wh), r = Math.ceil((m || 0) / wh);
          for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
            const ax = cx + dx, ay = cy + dy;
            if (ax >= 0 && ay >= 0 && ax < WW && ay < WH && wetGrid[ay * WW + ax]) return true;
          }
          return false;
        }
      };
    }
    // grandstands (version 29): straight blocks, each turned along the barrier where it stands, its front a few
    // metres behind it - opposite the pits along the main straight, and round the outside of the corners where most
    // happens (the slow ones at the end of the long straights, the tightest hairpins). A block is left out where any of
    // it would be on the run-off, in the water or on another stand. (Up to version 28 they bent with the track.)
    const standSide = T.pit ? -T.pit.side : -T.poleSide;
    G.standRects = [];
    const placeStand = function (s, side, len, gap) {
      const i = F1.idxAt(T, s), w = side > 0 ? T.wallP[i] : T.wallN[i], tx = T.tx[i], ty = T.ty[i], nx = NX[i] * side, ny = NY[i] * side;
      for (const dep of [14, 10, 7]) {
        const m = F1.trackPoint(T, s, side * (w + gap));
        const A = { x: m.x - tx * len / 2, y: m.y - ty * len / 2 }, B = { x: m.x + tx * len / 2, y: m.y + ty * len / 2 };
        const C = { x: B.x + nx * dep, y: B.y + ny * dep }, D = { x: A.x + nx * dep, y: A.y + ny * dep };
        const probe = [A, B, C, D, m, { x: m.x + nx * dep, y: m.y + ny * dep }, { x: (A.x + m.x) / 2, y: (A.y + m.y) / 2 }, { x: (B.x + m.x) / 2, y: (B.y + m.y) / 2 }];
        if (!probe.every(function (p) { return outsideAt(p.x, p.y); })) continue;
        if (G.dam && probe.some(function (p) { return G.dam.wet(p.x, p.y); })) continue;
        if (G.water && probe.some(function (p) { return G.water.wet(p.x, p.y, 3); })) continue;
        const cx = m.x + nx * dep / 2, cy = m.y + ny * dep / 2;
        if (G.standRects.some(function (r) { return Math.hypot(r.x - cx, r.y - cy) < (r.l + len) / 2 + 2; })) continue;
        G.deco.push({ pts: [A, B, C, D], color: '#2d4f8c', stripe: '#e8e8e8' });
        G.standRects.push({ x: cx, y: cy, l: len, pts: [A, B, C, D], a: Math.atan2(ty, tx), side: side });
        return true;
      }
      return false;
    };
    for (let s = -300; s < 200; s += 64) placeStand(s + 28, standSide, 56, 4.5);
    // (the corners: by how much happens there - a long straight before a slow corner, a hairpin)
    const scored = CL.map(function (c, k) {
      const prev = CL[(k - 1 + CL.length) % CL.length], run = F1.wrapS(c.s0 - prev.s1, T.length), mid = (c.s0 + c.s1) / 2;
      const fromStart = Math.min(F1.wrapS(mid, T.length), T.length - F1.wrapS(mid, T.length));
      return { c: c, mid: mid, score: (run > 250 ? 2 + run / 800 : 0) + (Math.abs(c.turn) > 100 ? 1.5 : Math.abs(c.turn) > 60 ? 0.8 : 0) + (c.r < 30 ? 1 : 0), far: fromStart > 450 };
    }).filter(function (x) { return x.far && Math.abs(x.c.turn) >= 45; }).sort(function (a, b) { return b.score - a.score; });
    G.cornerStands = [];
    scored.slice(0, T.street ? 2 : 3).forEach(function (x) {
      const out = x.c.sign > 0 ? -1 : 1, before = G.standRects.length;
      for (const off of [-50, 0, 50]) placeStand(x.mid + off, out, 42, 5);
      if (G.standRects.length > before) G.cornerStands.push({ s: x.mid, side: out, from: before, to: G.standRects.length });
    });

    // (version 29) landmarks (THEMES): Suzuka's Ferris wheel behind the main stands, Austin's tower in the infield,
    // Mexico City's stadium (stands round the track), Monza's old banking beside the Curva Grande, Abu Dhabi's hotel
    // over the track, Monaco's tunnel. G.land: drawn on the ground (in the tiles too); G.over: over the cars.
    G.land = []; G.over = []; G.noTrees = [];
    const insideSide = T.turnSign || 1;
    const at = function (f, side, d) { const s0 = f * T.length, i = F1.idxAt(T, s0), w = side > 0 ? T.wallP[i] : T.wallN[i]; const q = F1.trackPoint(T, s0, side * (w + d)); return { x: q.x, y: q.y, a: T.hd[i], i: i }; };
    if (TH.stadium) {
      for (let f = TH.stadium[0]; f <= TH.stadium[1]; f += 30 / T.length) { placeStand(f * T.length, 1, 28, 4); placeStand(f * T.length, -1, 28, 4); }
    }
    if (TH.wheel) {
      const c = at(TH.wheel[0], standSide, TH.wheel[1]);
      G.land.push({ k: 'wheel', x: c.x, y: c.y, a: c.a });
      G.noTrees.push({ x: c.x, y: c.y, r: 40 });
    }
    if (TH.tower) {
      const c = at(TH.tower[0], insideSide, TH.tower[1]);
      G.land.push({ k: 'tower', x: c.x, y: c.y });
      G.noTrees.push({ x: c.x, y: c.y, r: 16 });
    }
    if (TH.banking) {
      const fm = (TH.banking[0] + TH.banking[1]) / 2, im = F1.idxAt(T, fm * T.length);
      let turn = 0;
      for (let f = TH.banking[0]; f < TH.banking[1]; f += 4 / T.length) turn += T.curv[F1.idxAt(T, f * T.length)];
      const out = turn > 0 ? -1 : 1, pts = [];
      for (let f = TH.banking[0]; f <= TH.banking[1]; f += 6 / T.length) {
        const i = F1.idxAt(T, f * T.length), w = out > 0 ? T.wallP[i] : T.wallN[i], q = F1.trackPoint(T, f * T.length, out * (w + TH.banking[2]));
        pts.push([q.x, q.y]);
        G.noTrees.push({ x: q.x, y: q.y, r: 14 });
      }
      G.land.push({ k: 'banking', pts: pts, out: out });
      void im;
    }
    if (TH.hotel) {
      const f = TH.hotel, i = F1.idxAt(T, f * T.length);
      const blds = [1, -1].map(function (sd) { const w = sd > 0 ? T.wallP[i] : T.wallN[i], q = F1.trackPoint(T, f * T.length, sd * (w + 22)); G.noTrees.push({ x: q.x, y: q.y, r: 70 }); return { x: q.x, y: q.y, sd: sd }; });
      G.land.push({ k: 'hotel', b: blds, a: T.hd[i] });
      const m = F1.trackPoint(T, f * T.length, 0), span = Math.hypot(blds[0].x - blds[1].x, blds[0].y - blds[1].y);
      G.over.push({ k: 'hotelBridge', x: m.x, y: m.y, a: T.hd[i], span: span });
    }
    if (TH.tunnel) {
      const roof = new Path2D(), lights = [];
      for (let sv = TH.tunnel[0] * T.length, k = 0; sv <= TH.tunnel[1] * T.length; sv += 3, k++) {
        const q = F1.trackPoint(T, sv, 0);
        if (k) roof.lineTo(q.x, q.y); else roof.moveTo(q.x, q.y);
        if (k % 4 === 0) for (const sd of [-1, 1]) { const l = F1.trackPoint(T, sv, sd * (T.hw + 0.6)); lights.push([l.x, l.y]); }
      }
      const m0 = F1.trackPoint(T, TH.tunnel[0] * T.length, 0), m1 = F1.trackPoint(T, TH.tunnel[1] * T.length, 0);
      G.over.push({ k: 'tunnel', roof: roof, lights: lights, mouths: [m0, m1] });
    }
    G.stand = buildStands(G.deco);
    // (version 29) flags: the country's flag on poles behind the barrier along the main straight, by the stands, and
    // a few held up by the fans at the front of the stands at the corners (drawn moving in the wind: drawFlags). Not
    // the Dam's own world, nor the long straight and the circle.
    G.flags = [];
    if (!G.dam && window.Flags && Flags.has(T.country) && T.country !== 'Specials') {
      for (let s = -190; s <= 170; s += 15) {
        const i = F1.idxAt(T, s), w = standSide > 0 ? T.wallP[i] : T.wallN[i], q = F1.trackPoint(T, s, standSide * (w + 2.2));
        if (outsideAt(q.x, q.y)) G.flags.push({ x: q.x, y: q.y, ph: s * 0.37 });
      }
      G.standRects.forEach(function (r, k) {
        if (k < (G.cornerStands[0] ? G.cornerStands[0].from : G.standRects.length)) return;
        const A = r.pts[0], B = r.pts[1], D = r.pts[3];
        for (const u of [0.25, 0.6, 0.85]) {
          const fx = A.x + (B.x - A.x) * u + (D.x - A.x) * 0.12, fy = A.y + (B.y - A.y) * u + (D.y - A.y) * 0.12;
          G.flags.push({ x: fx, y: fy, ph: k * 1.7 + u * 5, small: true });
        }
      });
      const img = new Image(), self = this;
      img.onload = function () {
        const c = document.createElement('canvas'); c.width = 48; c.height = 36;
        c.getContext('2d').drawImage(img, 0, 0, 48, 36);
        G.flagSprite = c;
      };
      img.src = Flags.url(T.country);
    }
    for (let x = b.minX - pad; x < b.maxX + pad; x += sp) {
      for (let y = b.minY - pad; y < b.maxY + pad; y += sp) {
        const tx = x + (rand() - 0.5) * sp * 0.9, ty = y + (rand() - 0.5) * sp * 0.9;
        const nt = nearTrack(tx, ty);
        if (nt[0] < nt[2] + 9) continue;
        if (nt[0] < T.maxWall + 44 && (nt[1] * T.ds > T.length - 380 || nt[1] * T.ds < 230)) continue;
        if (rand() < (G.dam ? 0.18 : GR.skip)) continue;            // (version 29: how thick the trees are, by the ground)
        if (T.street) continue;              // street circuits get buildings instead (below)
        // (version 26, the Dam: a few desert shrubs on dry ground - none in the water)
        if (G.dam && (rand() < 0.72 || G.dam.wet(tx, ty))) continue;
        if (G.water && G.water.wet(tx, ty, 4)) continue;               // (version 29: none in the lakes and the sea)
        if (G.standRects.some(function (r) { return Math.hypot(r.x - tx, r.y - ty) < r.l / 2 + 8; })) continue;   // (nor on the stands)
        if (G.noTrees.some(function (r) { return Math.hypot(r.x - tx, r.y - ty) < r.r; })) continue;          // (nor the landmarks)
        const key = Math.floor(tx / 100) + ',' + Math.floor(ty / 100);
        if (!G.trees.has(key)) G.trees.set(key, []);
        const tr = [tx, ty, 3.2 + rand() * 3.6, rand() < 0.5 ? 0 : 1];
        if (G.dam) { if (trand() < 0.22) { tr[3] = 2; tr[2] *= 0.78; } }
        else {
          // (version 29: the kinds of tree its ground has - conifers smaller and darker, palms, shrubs small)
          let u = trand(), kind = 0;
          for (let m = 0; m < GR.mix.length; m++) { if (u < GR.mix[m][1]) { kind = GR.mix[m][0]; break; } u -= GR.mix[m][1]; }
          tr[3] = kind;
          if (kind === 2) tr[2] *= 0.78;
          else if (kind === 3) tr[2] = 3 + tr[2] * 0.25;
          else if (kind === 4) tr[2] = GR.small ? 1.1 + tr[2] * 0.22 : 1.6 + tr[2] * 0.3;
        }
        tr.push(trand() * TAU);                                       // (and each crown turned its own way)
        G.trees.get(key).push(tr);
      }
    }
    // street circuits: city blocks lined up with the nearest street, clear of the walls and the pits
    G.blocks = new Map();
    const nrand = F1.rng(T.n * 13 + 5);
    if (T.street) {
      const bs = 30;
      for (let x = b.minX - pad; x < b.maxX + pad; x += bs) {
        for (let y = b.minY - pad; y < b.maxY + pad; y += bs) {
          const cx = x + (rand() - 0.5) * 6, cy = y + (rand() - 0.5) * 6;
          const nt = nearTrack(cx, cy);
          const w = 12 + rand() * 12, h = 10 + rand() * 12, r = Math.hypot(w, h) / 2;
          if (nt[0] < nt[2] + 4 + r) continue;
          if (T.pit && nt[0] < T.pit.garBack + 14 && (nt[1] * T.ds > T.length - 420 || nt[1] * T.ds < 360)) continue;
          if (G.water && G.water.wet(cx, cy, r + 3)) continue;              // (version 29: none in the water)
          if (rand() < 0.12) continue;
          const a = T.hd[nt[1]], ca = Math.cos(a), sa = Math.sin(a);
          const pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(function (q) { return [cx + q[0] * ca - q[1] * sa, cy + q[0] * sa + q[1] * ca]; });
          const key = Math.floor(cx / 100) + ',' + Math.floor(cy / 100);
          if (!G.blocks.has(key)) G.blocks.set(key, []);
          const blk = { pts: pts, shade: Math.floor(rand() * 3) };
          // (version 28) how tall it is (the length of its shadow), and a few units on its roof
          blk.ht = 3 + brand() * 9;
          blk.units = [];
          const nu = Math.floor(brand() * 4);
          for (let q = 0; q < nu; q++) {
            const uw = 1.6 + brand() * 2.6, uh = 1.4 + brand() * 2.2, u = (brand() - 0.5) * Math.max(0, w - uw - 3.5), v = (brand() - 0.5) * Math.max(0, h - uh - 3.5);
            blk.units.push([[-uw / 2, -uh / 2], [uw / 2, -uh / 2], [uw / 2, uh / 2], [-uw / 2, uh / 2]].map(function (c) { const x = u + c[0], y = v + c[1]; return [cx + x * ca - y * sa, cy + x * sa + y * ca]; }));
          }
          if (T.night) {
            // lit windows (a few per building); on the Las Vegas Strip some buildings are outlined in neon
            blk.win = [];
            const nw = Math.floor(nrand() * 5);
            for (let q = 0; q < nw; q++) {
              const u = (nrand() - 0.5) * (w - 4), v = (nrand() - 0.5) * (h - 4);
              blk.win.push([cx + u * ca - v * sa, cy + u * sa + v * ca]);
            }
            blk.neon = T.id === 'lasvegas' && nrand() < 0.38 ? Math.floor(nrand() * NEON.length) : -1;
            blk.ang = a;
          }
          G.blocks.get(key).push(blk);
        }
      }
    }

    // minimap
    const mm = document.createElement('canvas');
    const MS = 200, dpr = this.dpr;
    mm.width = MS * dpr; mm.height = MS * dpr;
    const mc = mm.getContext('2d');
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const sc = (MS - 24) / Math.max(w, h);
    const ox = (MS - w * sc) / 2 - b.minX * sc, oy = (MS - h * sc) / 2 - b.minY * sc;
    mc.scale(dpr, dpr);
    mc.lineJoin = 'round';
    const tracePath = function () { mc.beginPath(); for (let i = 0; i <= N; i += 3) { const k = i % N; const px = X[k] * sc + ox, py = Y[k] * sc + oy; if (i === 0) mc.moveTo(px, py); else mc.lineTo(px, py); } mc.closePath(); };
    tracePath(); mc.strokeStyle = 'rgba(8,9,12,0.85)'; mc.lineWidth = 10; mc.stroke();      // (version 21: bolder, no box behind it)
    // the pit lane: a thinner grey road beside the track line. At this size the real gap (about 20 m) would
    // be lost under the track line, so the lane is pushed out a little (and the cars in it with it, see miniXY)
    let miniPit = null;
    if (T.pit) {
      const P = T.pit, pi = F1.pitInfo(T), edge = T.hw - 2.5;
      const extra = Math.max(0, 7.5 / sc - P.off);       // at least 7.5 px from the centre of the track line
      const mapOff = function (idx, a) {                 // real distance from the centre line (pit side) -> on the map
        const po = T.pitOff[idx];
        if (po !== po || extra === 0) return a;
        const aa = Math.min(a, po);                      // cars in the garages sit on the lane
        return aa + extra * Math.max(0, Math.min(1, (aa - edge) / (P.off - edge)));
      };
      const pitPath = function () {
        mc.beginPath();
        const n = Math.max(2, Math.ceil(pi.total / 6));
        for (let j = 0; j <= n; j++) {
          const s = P.s0 + pi.total * j / n, idx = F1.idxAt(T, s), po = T.pitOff[idx];
          const p = F1.trackPoint(T, s, P.side * mapOff(idx, po === po ? po : edge));
          if (j) mc.lineTo(p.x * sc + ox, p.y * sc + oy); else mc.moveTo(p.x * sc + ox, p.y * sc + oy);
        }
      };
      pitPath(); mc.strokeStyle = 'rgba(0,0,0,0.65)'; mc.lineWidth = 5; mc.stroke();
      pitPath(); mc.strokeStyle = '#a7b0ba'; mc.lineWidth = 2.2; mc.stroke();
      miniPit = { side: P.side, mapOff: mapOff };
    }
    tracePath(); mc.strokeStyle = '#e9edf1'; mc.lineWidth = 4; mc.stroke();
    // a bridge (Suzuka): the upper road drawn again on top, with dark edges, so it reads as an overpass
    if (T.bridge) {
      const up = T.bridge.up, mbr = function () {
        mc.beginPath();
        for (let s = up[0] - 30, k = 0; s <= up[1] + 30; s += 6, k++) { const p = F1.trackPoint(T, s, 0); if (k) mc.lineTo(p.x * sc + ox, p.y * sc + oy); else mc.moveTo(p.x * sc + ox, p.y * sc + oy); }
      };
      mc.lineCap = 'butt';
      mbr(); mc.strokeStyle = 'rgba(0,0,0,0.85)'; mc.lineWidth = 8; mc.stroke();
      mbr(); mc.strokeStyle = '#e9edf1'; mc.lineWidth = 3; mc.stroke();
    }
    // start / finish: a small chequered stripe across the track line
    const s0 = F1.trackPoint(T, 0, 0);
    mc.save();
    mc.translate(s0.x * sc + ox, s0.y * sc + oy);
    mc.rotate(s0.h);
    mc.fillStyle = 'rgba(0,0,0,0.8)'; mc.fillRect(-3, -7, 6, 14);
    for (let a = 0; a < 2; a++) for (let b = 0; b < 6; b++) {
      mc.fillStyle = (a + b) % 2 ? '#111' : '#fff';
      mc.fillRect(-2 + a * 2, -6 + b * 2, 2, 2);
    }
    mc.restore();
    G.mini = { canvas: mm, size: MS, sc: sc, ox: ox, oy: oy, pit: miniPit, hints: {} };

    // grass stripes pattern (in world metres)
    const pc = document.createElement('canvas');
    pc.width = 24; pc.height = 24;
    const pcx = pc.getContext('2d');
    pcx.fillStyle = PAL.grassA; pcx.fillRect(0, 0, 24, 24);
    pcx.fillStyle = PAL.grassB; pcx.fillRect(0, 0, 12, 24);
    G.grassPattern = this.ctx.createPattern(pc, 'repeat');
    const gc = document.createElement('canvas');
    gc.width = 16; gc.height = 16;
    const gcx = gc.getContext('2d');
    gcx.fillStyle = PAL.gravel; gcx.fillRect(0, 0, 16, 16);
    for (let i = 0; i < 26; i++) { gcx.fillStyle = i % 2 ? PAL.gravelDot : (T.night ? '#b8a880' : '#ddcca3'); gcx.fillRect(Math.floor(rand() * 16), Math.floor(rand() * 16), 1, 1); }
    G.gravelPattern = this.ctx.createPattern(gc, 'repeat');
    if (G.gravelPattern && G.gravelPattern.setTransform && window.DOMMatrix) G.gravelPattern.setTransform(new DOMMatrix().scale(0.25));
    /* (version 28) Textures, in small pictures that repeat, in metres: the grass (soft clumps and fine blades), its
       mown squares, soft patches over the whole lawn, the gravel's grains, and the ground beyond the barriers (rough
       grass with patches of longer and shorter grass under the trees; on a street circuit the city's paving). */
    const tex = function (size, m, paint) {
      const c = document.createElement('canvas'); c.width = c.height = size;
      paint(c.getContext('2d'), size);
      const pat = this.ctx.createPattern(c, 'repeat');
      if (pat && pat.setTransform && window.DOMMatrix) pat.setTransform(new DOMMatrix().scale(m / size));
      return pat;
    }.bind(this);
    const blot = function (g, n, x, y, rad, inner) {        // a soft blotch, wrapped so the picture repeats without seams
      for (const dx of [-n, 0, n]) for (const dy of [-n, 0, n]) {
        if (x + dx + rad < 0 || x + dx - rad > n || y + dy + rad < 0 || y + dy - rad > n) continue;
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
        gr.addColorStop(0, inner); gr.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gr; g.fillRect(x + dx - rad, y + dy - rad, rad * 2, rad * 2);
      }
    };
    // the grass mown in squares 12 m across (fixed to the ground), with soft clumps and fine blades: one picture of
    // 2 x 2 squares (24 m) - and without a graphics chip, the squares alone
    const squares = function (g, n) {
      g.fillStyle = PAL.grassA; g.fillRect(0, 0, n, n);
      g.fillStyle = PAL.grassM; g.fillRect(0, 0, n / 2, n / 2); g.fillRect(n / 2, n / 2, n / 2, n / 2);
    };
    G.grassTex = tex(288, 24, function (g, n) {
      const r = F1.rng(T.n + 1);
      squares(g, n);
      for (let i = 0; i < 414; i++) {
        const x = r() * n, y = r() * n, rad = 3 + r() * 9, light = r() < 0.5, al = 0.05 + r() * 0.06;
        blot(g, n, x, y, rad, light ? 'rgba(190,240,150,' + al + ')' : 'rgba(0,30,0,' + al * 1.3 + ')');
      }
      for (let i = 0; i < n * n * 0.3; i++) {
        const l = r() < 0.5;
        g.fillStyle = l ? 'rgba(205,255,175,' + (0.06 + r() * 0.1) + ')' : 'rgba(0,28,0,' + (0.08 + r() * 0.12) + ')';
        g.fillRect(Math.floor(r() * n), Math.floor(r() * n), 1, 1 + (r() < 0.35 ? 1 : 0));
      }
    });
    G.grassSquares = tex(24, 24, squares);
    G.grassPatch = tex(128, 64, function (g, n) {
      const r = F1.rng(T.n + 5);
      for (let i = 0; i < 14; i++) {
        const x = r() * n, y = r() * n, rad = 10 + r() * 22, light = r() < 0.5;
        blot(g, n, x, y, rad, light ? 'rgba(170,230,120,0.07)' : 'rgba(0,25,0,0.09)');
      }
    });
    G.gravelTex = tex(48, 4, function (g, n) {
      const r = F1.rng(T.n + 3);
      g.fillStyle = PAL.gravel; g.fillRect(0, 0, n, n);
      const tones = T.night ? ['#c2b28c', '#8f7f5c', '#a39370', '#7d6e50'] : ['#e8dcbc', '#b5a174', '#d6c69e', '#9d8a60'];
      for (let i = 0; i < n * n * 0.42; i++) {
        g.fillStyle = tones[Math.floor(r() * tones.length)];
        g.globalAlpha = 0.35 + r() * 0.5;
        g.fillRect(Math.floor(r() * n), Math.floor(r() * n), r() < 0.25 ? 2 : 1, r() < 0.2 ? 2 : 1);
      }
      g.globalAlpha = 1;
    });
    // (version 29) Paul Ricard's run-off: blue, with red stripes across it
    G.stripeTex = TH.stripes ? tex(64, 9, function (g, n) {
      g.fillStyle = '#2058b8'; g.fillRect(0, 0, n, n);
      g.fillStyle = '#d02b2b';
      for (let k = -n; k < n * 2; k += n / 2) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + n * 0.18, 0); g.lineTo(k + n * 0.18 - n, n); g.lineTo(k - n, n); g.closePath(); g.fill(); }
      g.fillStyle = 'rgba(255,255,255,0.05)';
      for (let i = 0; i < 120; i++) g.fillRect(Math.floor(Math.random() * n), Math.floor(Math.random() * n), 1, 1);
    }) : null;
    // (version 29) the fans: dots of their colours, 0.5 m apart, some seats empty (darker at night)
    G.crowdFlat = TH.crowd === 'orange' ? '#d9690c' : TH.crowd === 'red' ? '#b31414' : '#6a5a6e';
    G.crowdTex = tex(32, 4, function (g, n) {
      const r = F1.rng(T.n + 9), cols = CROWDS[TH.crowd || 'mixed'];
      g.fillStyle = TH.crowd === 'orange' ? '#a84d00' : TH.crowd === 'red' ? '#7d0a0a' : '#33363d'; g.fillRect(0, 0, n, n);
      for (let y = 0; y < n; y += 4) for (let x = (y / 4) % 2 ? 2 : 0; x < n; x += 4) {
        if (r() < 0.22) continue;
        g.fillStyle = cols[Math.floor(r() * cols.length)];
        g.globalAlpha = T.night ? 0.55 : 0.92;
        g.fillRect(x, y, 3, 3);
      }
      g.globalAlpha = 1;
    });
    // (version 29: farmland is a patchwork of fields, 160 m across; sand has ripples; each ground its own blotches)
    const fieldsGr = !T.street && !T.night && GR.fields;
    G.floorTex = T.scene === 'dam' ? null : tex(fieldsGr ? 256 : 128, fieldsGr ? 160 : 16, function (g, n) {
      const r = F1.rng(T.n + 4);
      g.fillStyle = T.street ? PAL.city : PAL.forest; g.fillRect(0, 0, n, n);
      if (fieldsGr) {
        // fields: strips of crops in a few colours, with the lines of the furrows, and hedges between
        const cols = GR.fields, cut = [0, Math.round(n * 0.36), Math.round(n * 0.62), n];
        for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) {
          const x0 = cut[a], x1 = cut[a + 1], y0 = b ? Math.round(n * (0.45 + 0.1 * a)) : 0, y1 = b ? n : Math.round(n * (0.45 + 0.1 * a));
          g.fillStyle = cols[(a * 2 + b) % cols.length]; g.fillRect(x0, y0, x1 - x0, y1 - y0);
          g.fillStyle = 'rgba(0,0,0,0.06)';
          for (let k = (a + b) % 2 ? x0 + 2 : y0 + 2; k < ((a + b) % 2 ? x1 : y1); k += 4) { if ((a + b) % 2) g.fillRect(k, y0, 1, y1 - y0); else g.fillRect(x0, k, x1 - x0, 1); }
        }
        g.fillStyle = 'rgba(40,70,30,0.85)';
        for (let a = 1; a < 3; a++) g.fillRect(cut[a] - 1, 0, 2, n);
        for (let a = 0; a < 3; a++) { const y = Math.round(n * (0.45 + 0.1 * a)); g.fillRect(cut[a], y - 1, cut[a + 1] - cut[a], 2); }
        g.fillRect(0, 0, n, 2); g.fillRect(0, 0, 2, n);
      }
      if (GR.ripples && !T.street) {
        // sand: wind ripples
        g.fillStyle = T.night ? 'rgba(0,0,0,0.12)' : 'rgba(120,90,50,0.12)';
        for (let y = 0; y < n; y += 5) for (let x = 0; x < n; x += 1) if (Math.sin((x + y * 0.4) * 0.3 + y) > 0.6) g.fillRect(x, y + Math.round(Math.sin(x * 0.11) * 1.5), 1, 1);
      }
      const bl = GR.blot || ['rgba(120,170,90,0.10)', 'rgba(0,10,0,0.16)'];
      if (!T.street && !fieldsGr) for (let i = 0; i < 9; i++) {
        const x = r() * n, y = r() * n, rad = 10 + r() * 22, light = r() < 0.5;
        blot(g, n, x, y, rad, light ? bl[0] : bl[1]);
      }
      for (let i = 0; i < n * n * 0.12; i++) {
        const l = r() < 0.5;
        g.fillStyle = T.street ? (l ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)') : l ? 'rgba(170,230,150,0.07)' : 'rgba(0,0,0,0.10)';
        g.fillRect(Math.floor(r() * n), Math.floor(r() * n), 1, T.street ? 1 : 1 + Math.floor(r() * 2));
      }
    });

    if (T.night) G.light = buildLightMaps(T, G);
    this.tracks[T.id] = G;
    return G;
  };

  /* Shapes of the trees and city blocks in the 100 m squares tx0..tx1, ty0..ty1. */
  /* Version 26: The Dam's scenery, as drawn for it (the picture it was approved from), in the outline's own units
     (metres) times T.k0. Layers: 'ground' under everything - the canyon (its floor and the rock walls either side), the
     river, the lake, the spillway's white water, the dam (its face and its top), the platform under the pits, the tower
     in the lake; 'shadow' under the road - the decks of the bridge and of the bowl over the water, with their shadows;
     'road' on it - spray at the foot of the spillway; 'live' (each picture, under the cars) - water over the road while
     the floodgates are open; 'over' over the cars - the tunnel's roof inside the dam, the bridge's railings, towers and
     cables, the floodgates and their light, the windsock. */
  function buildDamScene(T) {
    const k = T.k0, hw = T.hw, L = T.length;
    const smooth = function (pts, close) {          // a smooth curve through the points (Catmull-Rom as Béziers), as a Path2D
      const P = pts.map(function (p) { return [p[0] * k, p[1] * k]; }), n = P.length, path = new Path2D();
      path.moveTo(P[0][0], P[0][1]);
      const m = close ? n : n - 1;
      for (let i = 0; i < m; i++) {
        const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
        const a = close || i > 0 ? p0 : p1, b = close || i < n - 2 ? p3 : p2;
        path.bezierCurveTo(p1[0] + (p2[0] - a[0]) / 6, p1[1] + (p2[1] - a[1]) / 6, p2[0] - (b[0] - p1[0]) / 6, p2[1] - (b[1] - p1[1]) / 6, p2[0], p2[1]);
      }
      if (close) path.closePath();
      return path;
    };
    const poly = function (pts) { const p = new Path2D(); pts.forEach(function (q, i) { if (i) p.lineTo(q[0] * k, q[1] * k); else p.moveTo(q[0] * k, q[1] * k); }); p.closePath(); return p; };
    const line = function (pts, dx) { const p = new Path2D(); pts.forEach(function (q, i) { if (i) p.lineTo((q[0] + dx) * k, q[1] * k); else p.moveTo((q[0] + dx) * k, q[1] * k); }); return p; };
    const inPoly = function (pts, x, y) {
      let c = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const xi = pts[i][0] * k, yi = pts[i][1] * k, xj = pts[j][0] * k, yj = pts[j][1] * k;
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    // along the track from s0 to s1 (metres from the line; s1 may be past it), d metres from the middle
    const along = function (s0, s1, d) {
      const path = new Path2D();
      for (let sv = s0, n = 0; ; sv += 3, n++) {
        const q = F1.trackPoint(T, F1.wrapS(Math.min(sv, s1), L), d);
        if (n) path.lineTo(q.x, q.y); else path.moveTo(q.x, q.y);
        if (sv >= s1) break;
      }
      return path;
    };
    const pt = function (sv, d) { return F1.trackPoint(T, F1.wrapS(sv, L), d); };
    const CREST = [[-300, 12], [-200, -22], [-100, -42], [0, -48], [100, -42], [200, -22], [300, 12]];
    const LAKE = [[-1500, -1500], [1500, -1500], [1500, -40], [720, -40], [560, 32], [470, 54], [330, 26], [300, 0], [200, -36], [0, -62],
      [-200, -36], [-300, 0], [-360, 8], [-480, -12], [-720, 20], [-1500, 20]];
    const FW = [[-250, 70], [-290, 170], [-330, 270], [-360, 370], [-395, 470], [-480, 560], [-500, 660], [-520, 800], [-540, 1500]];
    const FE = [[250, 70], [290, 170], [318, 270], [330, 370], [350, 470], [370, 600], [400, 800], [420, 1500]];
    const RW = [[-302, -4], [-330, 60], [-500, 130], [-560, 250], [-580, 400], [-590, 560], [-600, 700], [-620, 1500]];
    const RE = [[302, -4], [340, 60], [430, 110], [440, 250], [440, 400], [450, 560], [470, 800], [480, 1500]];
    const RIVER = [[-60, 80], [60, 80], [72, 200], [42, 330], [92, 460], [72, 600], [112, 800], [100, 1500], [-80, 1500], [-62, 800], [-102, 600],
      [-72, 460], [-112, 330], [-82, 200]];
    const SPILL = [[316, 8], [350, 70], [356, 120], [352, 200], [340, 280], [318, 350], [250, 392], [120, 404], [40, 404]];
    const sc = { k: k };
    sc.floor = poly(FW.concat(FE.slice().reverse()));
    sc.wallW = poly(RW.concat(FW.slice().reverse()));
    sc.wallE = poly(FE.concat(RE.slice().reverse()));
    sc.strataW = [30, 60, 95, 130].map(function (dx) { return line(FW, -dx); });
    sc.strataE = [25, 50, 80].map(function (dx) { return line(FE, dx); });
    sc.rimW = line(RW, 0); sc.rimE = line(RE, 0);
    sc.river = smooth(RIVER, true); sc.lake = smooth(LAKE, true);
    sc.spill = smooth(SPILL, false); sc.crest = smooth(CREST, false);
    // no shrubs or grandstands in the water, on the rock walls or on the dam's face
    const onDam = function (x, y) {
      const X = x / k, Y = y / k;
      if (X < -300 || X > 300) return false;
      let i = 0; while (i < CREST.length - 2 && CREST[i + 1][0] < X) i++;
      const f = (X - CREST[i][0]) / (CREST[i + 1][0] - CREST[i][0]), cy = CREST[i][1] + (CREST[i + 1][1] - CREST[i][1]) * f;
      return Y > cy - 14 && Y < cy + 82;
    };
    sc.wet = function (x, y) { return inPoly(LAKE, x, y) || inPoly(RIVER, x, y) || onDam(x, y) || inPoly(RW.concat(FW.slice().reverse()), x, y) || inPoly(FE.concat(RE.slice().reverse()), x, y); };
    // the platform under the pits (on the lake side of the top of the dam)
    if (T.pit && T.pit.side) {
      const P = T.pit, sd = P.side, a = P.s0 - 25, b = L + P.s3 + 25, edge = [], far = [];
      for (let sv = a; sv <= b; sv += 6) { edge.push(pt(sv, sd * (hw - 1))); far.push(pt(sv, sd * (hw + 40))); }
      const deck = new Path2D();
      edge.concat(far.reverse()).forEach(function (q, i) { if (i) deck.lineTo(q.x, q.y); else deck.moveTo(q.x, q.y); });
      deck.closePath();
      sc.pitDeck = deck;
    }
    // the tower in the lake, inside the Wall of Death
    sc.tower = { x: 452 * k, y: -92 * k, r: 20 * k };
    // the decks over the water: the bowl (the banked stretch) and the bridge over the river
    const bz = T.banked && T.banked[0];
    sc.bowl = bz ? along(bz.s0 - 30, bz.s1 + 30, 0) : null;
    const wz = T.wind;
    sc.bridge = wz ? { road: along(wz.s0 - 25, wz.s1 + 25, 0), left: along(wz.s0 - 25, wz.s1 + 25, -(hw + 1.6)), right: along(wz.s0 - 25, wz.s1 + 25, hw + 1.6),
      cableL: along(wz.s0 - 25, wz.s1 + 25, -(hw + 2.6)), cableR: along(wz.s0 - 25, wz.s1 + 25, hw + 2.6), towers: [] } : null;
    if (wz) {
      // the two towers, where the bridge is 150 m either side of the middle of the river
      [-150, 150].forEach(function (x) {
        let best = wz.s0, bd = Infinity;
        for (let sv = wz.s0; sv <= wz.s1; sv += 2) { const q = pt(sv, 0); const d = Math.abs(q.x - x * k); if (d < bd) { bd = d; best = sv; } }
        const q = pt(best, 0); sc.bridge.towers.push({ x: q.x, y: q.y, a: q.h });
      });
      // the windsock: halfway across, on the side the river runs to
      const mid = (wz.s0 + wz.s1) / 2, south = pt(mid, hw + 3).y > pt(mid, -(hw + 3)).y ? 1 : -1, w = pt(mid, south * (hw + 3));
      sc.sock = { x: w.x, y: w.y };
    }
    // the floodgates: beside the road where the water comes from (the spillway's side), the light on the other side
    const fz = T.flood;
    if (fz) {
      const ch = { x: 330 * k, y: 352 * k }, side = Math.hypot(pt(fz.s0 + 12, hw + 9).x - ch.x, pt(fz.s0 + 12, hw + 9).y - ch.y) < Math.hypot(pt(fz.s0 + 12, -(hw + 9)).x - ch.x, pt(fz.s0 + 12, -(hw + 9)).y - ch.y) ? 1 : -1;
      sc.gates = [0, 9, 18].map(function (ds) { const q = pt(fz.s0 + 4 + ds, side * (hw + 9)); return { x: q.x, y: q.y, a: q.h }; });
      const l = pt(fz.s0 - 40, -side * (hw + 5));
      sc.light = { x: l.x, y: l.y };
      sc.water = { road: along(fz.s0 - 6, fz.s1 + 6, 0), ripples: [-0.55, 0, 0.55].map(function (f) { return along(fz.s0 - 4, fz.s1 + 4, f * hw); }) };
      const sp = pt(fz.s0 + 14, side * (hw + 14));
      sc.spray = { x: sp.x, y: sp.y, rx: 46 * k, ry: 30 * k };
    }
    // the tunnel inside the dam: its roof (the dam over it), the lights inside, the way in (on the face) and out (on top)
    const tz = T.tunnel;
    if (tz) {
      const lights = [];
      for (let sv = tz.s0 + 6; sv < tz.s1 - 4; sv += 10) for (const sd of [-1, 1]) { const q = pt(sv, sd * (hw + 0.6)); lights.push([q.x, q.y]); }
      const m0 = pt(tz.s0, 0), m1 = pt(tz.s1, 0);
      sc.tunnel = { roof: along(tz.s0, tz.s1, 0), lights: lights, mouths: [{ x: m0.x, y: m0.y, a: m0.h }, { x: m1.x, y: m1.y, a: m1.h }] };
    }
    return sc;
  }
  /* Version 26: hills - light and shade on the road by its slope (the light from the top left, the sun high): a slope
     facing the light lighter, facing away darker. Paths grouped by how much, for one stroke each. */
  function buildSlopeShade(T) {
    const N = T.n, L = [-0.45, -0.55, 1], ll = Math.hypot(L[0], L[1], L[2]), flat = L[2] / ll;
    const bins = new Map();
    for (let i = 0; i < N; i++) {
      const g = T.gr[i], tx = T.tx[i], ty = T.ty[i];
      const nx = -g * tx, ny = -g * ty, nl = Math.hypot(nx, ny, 1);
      const b = ((nx * L[0] + ny * L[1] + L[2]) / nl / ll) / flat - 1;        // + lighter, - darker than flat ground
      const q = Math.max(-8, Math.min(6, Math.round(b * 25)));                  // (steps of 4%)
      if (!q) continue;
      if (!bins.has(q)) bins.set(q, new Path2D());
      const j = (i + 1) % N, p = bins.get(q);
      p.moveTo(T.x[i], T.y[i]); p.lineTo(T.x[j], T.y[j]);
    }
    return Array.from(bins.entries()).map(function (e) { return { path: e[1], col: e[0] < 0 ? 'rgba(0,0,0,' + Math.min(0.42, -e[0] * 0.045).toFixed(3) + ')' : 'rgba(255,255,255,' + Math.min(0.2, e[0] * 0.03).toFixed(3) + ')' }; });
  }
  Renderer.prototype.paintScene = function (ctx, sc, T, layer) {
    const k = sc.k, hw = T.hw, W = this.world, now = performance.now() / 1000;
    ctx.save();
    if (layer === 'ground') {
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      // the canyon: its floor, and the rock walls (the west one in the sun, the east one in shade) with their layers
      ctx.fillStyle = '#8f8a5e'; ctx.fill(sc.floor);
      ctx.fillStyle = '#b8875a'; ctx.fill(sc.wallW);
      ctx.fillStyle = '#7f5a3a'; ctx.fill(sc.wallE);
      ctx.save(); ctx.clip(sc.wallW); ctx.strokeStyle = 'rgba(92,56,26,0.32)'; ctx.lineWidth = 1.4 * k; sc.strataW.forEach(function (p) { ctx.stroke(p); }); ctx.restore();
      ctx.save(); ctx.clip(sc.wallE); ctx.strokeStyle = 'rgba(40,24,12,0.32)'; ctx.lineWidth = 1.4 * k; sc.strataE.forEach(function (p) { ctx.stroke(p); }); ctx.restore();
      ctx.strokeStyle = 'rgba(255,240,210,0.35)'; ctx.lineWidth = 2.2 * k; ctx.stroke(sc.rimW); ctx.stroke(sc.rimE);
      // the river and the lake
      ctx.fillStyle = '#3d86b8'; ctx.fill(sc.river);
      ctx.strokeStyle = 'rgba(215,238,248,0.55)'; ctx.lineWidth = 2.2; ctx.stroke(sc.river);
      ctx.fillStyle = '#2a6c9e'; ctx.fill(sc.lake);
      ctx.strokeStyle = 'rgba(215,233,245,0.6)'; ctx.lineWidth = 2.4; ctx.stroke(sc.lake);
      // the spillway: white water in its channel
      ctx.strokeStyle = '#3f8fc4'; ctx.lineWidth = 16 * k; ctx.stroke(sc.spill);
      ctx.setLineDash([6 * k, 8 * k]); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 7 * k; ctx.stroke(sc.spill); ctx.setLineDash([]);
      // the dam: its curved face, light at the top and darker towards its foot, then its top
      ctx.lineCap = 'butt';
      [[60, 30, '#96958f'], [40, 34, '#a9a8a2'], [20, 34, '#bebdb7']].forEach(function (f) {
        ctx.save(); ctx.translate(0, f[0] * k); ctx.strokeStyle = f[2]; ctx.lineWidth = f[1] * k; ctx.stroke(sc.crest); ctx.restore();
      });
      ctx.strokeStyle = '#dcdbd5'; ctx.lineWidth = 26 * k; ctx.stroke(sc.crest);
      ctx.save(); ctx.translate(0, -12.5 * k); ctx.strokeStyle = '#f1f0ec'; ctx.lineWidth = 1.6 * k; ctx.stroke(sc.crest); ctx.restore();
      // the platform under the pits, on the lake side
      if (sc.pitDeck) { ctx.fillStyle = '#c6c5bf'; ctx.fill(sc.pitDeck); ctx.strokeStyle = 'rgba(240,240,236,0.8)'; ctx.lineWidth = 1.2; ctx.stroke(sc.pitDeck); }
      // the tower in the lake: its shadow on the water, its side, its top
      const t = sc.tower;
      ctx.fillStyle = 'rgba(8,30,48,0.35)'; ctx.beginPath(); ctx.arc(t.x + 10, t.y + 13, t.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#9d9b94'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#dad8d1'; ctx.beginPath(); ctx.arc(t.x - 1.5, t.y - 1.5, t.r * 0.78, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b7b4ac'; ctx.beginPath(); ctx.arc(t.x - 1.5, t.y - 1.5, t.r * 0.4, 0, TAU); ctx.fill();
    } else if (layer === 'shadow') {
      // the decks over the water (the bowl and the bridge), as wide as the road and its run-off (no sand out there), their
      // shadows below and a railing along each edge
      ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      const dw = 2 * (hw + (T.runoff || 0)) + 2;
      [sc.bowl, sc.bridge && sc.bridge.road].forEach(function (p) {
        if (!p) return;
        ctx.save(); ctx.translate(9, 12); ctx.strokeStyle = 'rgba(8,30,48,0.38)'; ctx.lineWidth = dw; ctx.stroke(p); ctx.restore();
        ctx.strokeStyle = '#e3e5e8'; ctx.lineWidth = dw; ctx.stroke(p);
        ctx.strokeStyle = '#9a9da2'; ctx.lineWidth = dw - 1.6; ctx.stroke(p);
      });
    } else if (layer === 'road') {
      // spray at the foot of the spillway, over the braking zone
      const sp = sc.spray;
      if (sp) {
        ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.beginPath(); ctx.ellipse(sp.x, sp.y, sp.rx, sp.ry, 0.4, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.ellipse(sp.x - 8 * k, sp.y + 6 * k, sp.rx * 0.6, sp.ry * 0.6, 0.4, 0, TAU); ctx.fill();
      }
    } else if (layer === 'live') {
      // the floodgates open: water over the road, rippling
      if (sc.water && W && W.flood > 0.01) {
        ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
        ctx.globalAlpha = Math.min(1, W.flood) * 0.6; ctx.strokeStyle = '#3f97d6'; ctx.lineWidth = 2 * hw + 5; ctx.stroke(sc.water.road);
        ctx.globalAlpha = Math.min(1, W.flood) * 0.85; ctx.setLineDash([2.5, 6]); ctx.lineDashOffset = -now * 7;
        ctx.strokeStyle = 'rgba(236,248,255,0.9)'; ctx.lineWidth = 0.7;
        sc.water.ripples.forEach(function (p, i) { ctx.lineDashOffset = -now * 7 - i * 3; ctx.stroke(p); });
        ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
    } else if (layer === 'over') {
      ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
      // the tunnel inside the dam: the dam over the road (the cars show through it, a little), its lights, the ways in
      // and out
      const U = sc.tunnel;
      if (U) {
        ctx.strokeStyle = 'rgba(176,175,168,0.9)'; ctx.lineWidth = 2 * hw + 12; ctx.stroke(U.roof);
        ctx.strokeStyle = 'rgba(120,119,113,0.45)'; ctx.lineWidth = 2 * hw - 3; ctx.stroke(U.roof);
        ctx.fillStyle = 'rgba(255,214,120,0.9)';
        for (let i = 0; i < U.lights.length; i++) { const l = U.lights[i]; ctx.beginPath(); ctx.arc(l[0], l[1], 0.7, 0, TAU); ctx.fill(); }
        U.mouths.forEach(function (m) {
          ctx.save(); ctx.translate(m.x, m.y); ctx.rotate(m.h !== undefined ? m.h : m.a);
          ctx.fillStyle = '#7e7d77'; ctx.fillRect(-2.2, -hw - 5, 4.4, 2 * hw + 10);
          ctx.fillStyle = '#1d1c1a'; ctx.fillRect(-1.2, -hw - 1, 2.4, 2 * hw + 2);
          ctx.restore();
        });
      }
      // the bridge: railings, the cables along it, the towers
      const B = sc.bridge;
      if (B) {
        ctx.strokeStyle = '#d7d9dc'; ctx.lineWidth = 0.9; ctx.stroke(B.left); ctx.stroke(B.right);
        ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 1.1; ctx.stroke(B.cableL); ctx.stroke(B.cableR);
        B.towers.forEach(function (t) {
          ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-1.2, -hw - 6 + 3, 6, 2 * hw + 12);
          ctx.fillStyle = '#8e2b24'; ctx.fillRect(-2.6, -hw - 6, 5.2, 3.6); ctx.fillRect(-2.6, hw + 2.4, 5.2, 3.6);
          ctx.fillStyle = '#b8352c'; ctx.fillRect(-1.2, -hw - 4.4, 2.4, 2 * hw + 8.8);
          ctx.restore();
        });
      }
      // the floodgates and their light (amber, flashing: about to open; blue: open)
      if (sc.gates) {
        sc.gates.forEach(function (g) {
          ctx.save(); ctx.translate(g.x, g.y); ctx.rotate(g.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-3, -2.4, 7, 5.6);
          ctx.fillStyle = '#5f6b73'; ctx.fillRect(-3.5, -3, 7, 6);
          ctx.fillStyle = '#87939b'; ctx.fillRect(-3.5, -3, 7, 1.6);
          ctx.restore();
        });
        const Lt = sc.light, warn = W && W.warn && !(W.flood > 0.02), open = W && W.flood > 0.02, on = open || (warn && now % 0.8 < 0.45);
        const col = open ? '#3fa9ff' : '#ffb000';
        ctx.fillStyle = '#2b2f35'; ctx.beginPath(); ctx.arc(Lt.x, Lt.y, 1.3, 0, TAU); ctx.fill();
        if (on) { ctx.fillStyle = open ? 'rgba(63,169,255,0.3)' : 'rgba(255,176,0,0.35)'; ctx.beginPath(); ctx.arc(Lt.x, Lt.y, 5.5, 0, TAU); ctx.fill(); }
        ctx.fillStyle = on ? col : '#4a4f55'; ctx.beginPath(); ctx.arc(Lt.x, Lt.y, 1.6, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.35; ctx.stroke();
      }
      // the windsock: it points the way the wind blows, longer the stronger it is, flapping in the gusts
      if (sc.sock) {
        const S = sc.sock, w = W ? W.wind : 0, ang = W ? Math.atan2(W.windY, W.windX) + Math.sin(now * 9) * 0.18 * (1 - w) : Math.PI / 2;
        const len = 2.5 + 5.5 * w, droop = 1 - w;
        ctx.save(); ctx.translate(S.x, S.y); ctx.rotate(ang);
        for (let i = 0; i < 4; i++) {
          const x0 = len * i / 4, x1 = len * (i + 1) / 4, h0 = 1.1 - 0.5 * i / 4, h1 = 1.1 - 0.5 * (i + 1) / 4;
          ctx.fillStyle = i % 2 ? '#ffffff' : '#ff7a1a';
          ctx.beginPath(); ctx.moveTo(x0, -h0 + droop * x0 * 0.12); ctx.lineTo(x1, -h1 + droop * x1 * 0.12); ctx.lineTo(x1, h1 + droop * x1 * 0.12); ctx.lineTo(x0, h0 + droop * x0 * 0.12); ctx.closePath(); ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = '#2b2f35'; ctx.beginPath(); ctx.arc(S.x, S.y, 0.8, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  };

  /* detail (version 28): 'low' (Low graphics: round trees and plain roofs, as before), 'light' (drawn shape by shape
     without a graphics chip: round trees with shadows), 'rich' (trees with crowns of leaves). Buildings get shadows,
     parapets and rooftop units unless 'low'. */
  /* Version 33: a whole ellipse, turned by rot, added to a path as four curves (the same shape). The browser's own turned
     ellipse turns the whole path to add one, so on a long path - all the palms' fronds of a stretch of track - each one
     cost more than the last (at Jacarepagua, seconds, when the new engine records the whole track). */
  function ovalTurned(P, x, y, rx, ry, rot) {
    const c = Math.cos(rot), s = Math.sin(rot), k = 0.5522847498;
    const ax = rx * c, ay = rx * s, bx = -ry * s, by = ry * c;
    P.moveTo(x + ax, y + ay);
    P.bezierCurveTo(x + ax + k * bx, y + ay + k * by, x + bx + k * ax, y + by + k * ay, x + bx, y + by);
    P.bezierCurveTo(x + bx - k * ax, y + by - k * ay, x - ax + k * bx, y - ay + k * by, x - ax, y - ay);
    P.bezierCurveTo(x - ax - k * bx, y - ay - k * by, x - bx - k * ax, y - by - k * ay, x - bx, y - by);
    P.bezierCurveTo(x - bx + k * ax, y - by + k * ay, x + ax - k * bx, y + ay - k * by, x + ax, y + ay);
    // (not closed: it ends where it began, and the browser's closePath, too, costs more the longer the path)
  }
  function buildScene(G, tx0, tx1, ty0, ty1, night, detail) {
    const low = detail === 'low', crowns = detail === 'rich';
    const p1 = new Path2D(), p2 = new Path2D(), p3 = new Path2D(), ph = new Path2D(), sh = low ? null : new Path2D();
    const pp = new Path2D(), ps = new Path2D();        // (version 29: palms and shrubs)
    for (let gx = tx0; gx <= tx1; gx++) for (let gy = ty0; gy <= ty1; gy++) {
      const list = G.trees.get(gx + ',' + gy);
      if (!list) continue;
      for (let q = 0; q < list.length; q++) {
        const t = list[q], x = t[0], y = t[1], r = t[2];
        if (t[3] >= 3) {
          // (version 29) a palm: its fronds in a star (low graphics: a round crown); a shrub: a small clump
          if (sh) { sh.moveTo(x + r * 0.3 + r * 0.8, y + r * 0.38); sh.arc(x + r * 0.3, y + r * 0.38, r * 0.8, 0, TAU); }
          if (t[3] === 4 || low || !crowns) { const P = t[3] === 4 ? ps : pp; P.moveTo(x + r * 0.8, y); P.arc(x, y, r * 0.8, 0, TAU); continue; }
          const a0 = t[4] || 0;
          for (let k = 0; k < 8; k++) {
            const a = a0 + k * TAU / 8;
            ovalTurned(pp, x + Math.cos(a) * r * 0.52, y + Math.sin(a) * r * 0.52, r * 0.52, r * 0.15, a);
          }
          ph.moveTo(x + r * 0.2, y); ph.arc(x, y, r * 0.2, 0, TAU);
          continue;
        }
        const p = t[3] === 2 && !low ? p3 : t[3] ? p2 : p1;
        // its shadow on the ground (the sun high up, behind the top left of the picture)
        if (sh) { sh.moveTo(x + r * 0.34 + r, y + r * 0.42); sh.arc(x + r * 0.34, y + r * 0.42, r, 0, TAU); }
        if (!crowns) {
          p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU);
          ph.moveTo(x - r * 0.25 + r * 0.45, y - r * 0.3); ph.arc(x - r * 0.25, y - r * 0.3, r * 0.45, 0, TAU);
          continue;
        }
        // the crown: a cluster of round clumps of leaves (a conifer's tighter), then light on its upper side
        const a0 = t[4] || 0, nl = t[3] === 2 ? 7 : 6, rr = t[3] === 2 ? 0.46 : 0.36, lr = t[3] === 2 ? 0.46 : 0.62;
        p.moveTo(x + r * 0.7, y); p.arc(x, y, r * 0.7, 0, TAU);
        for (let k = 0; k < nl; k++) {
          const a = a0 + k * TAU / nl, v = 0.9 + 0.2 * Math.abs(Math.sin(a0 * 7.3 + k * 2.1)), cx = x + Math.cos(a) * r * rr * v, cy = y + Math.sin(a) * r * rr * v;
          p.moveTo(cx + r * lr * v, cy); p.arc(cx, cy, r * lr * v, 0, TAU);
        }
        ph.moveTo(x - r * 0.26 + r * 0.4, y - r * 0.3); ph.arc(x - r * 0.26, y - r * 0.3, r * 0.4, 0, TAU);
        ph.moveTo(x - r * 0.02 + r * 0.22, y - r * 0.52); ph.arc(x - r * 0.02, y - r * 0.52, r * 0.22, 0, TAU);
      }
    }
    const out = { p1: p1, p2: p2, p3: p3, ph: ph, sh: sh, pp: pp, ps: ps, bp: null };
    if (!G.blocks.size) return out;
    const bp = [new Path2D(), new Path2D(), new Path2D()], roof = new Path2D();
    const win = new Path2D(), neon = NEON.map(function () { return new Path2D(); }), neonUsed = NEON.map(function () { return false; });
    const bsh = low ? null : new Path2D(), rim = low ? null : new Path2D(), units = low ? null : new Path2D(), unitSh = low ? null : new Path2D();
    const quadTo = function (path, P) { path.moveTo(P[0][0], P[0][1]); path.lineTo(P[1][0], P[1][1]); path.lineTo(P[2][0], P[2][1]); path.lineTo(P[3][0], P[3][1]); path.closePath(); };
    for (let gx = tx0; gx <= tx1; gx++) for (let gy = ty0; gy <= ty1; gy++) {
      const list = G.blocks.get(gx + ',' + gy);
      if (!list) continue;
      for (let q = 0; q < list.length; q++) {
        const k = list[q], p = k.pts, path = bp[k.shade];
        quadTo(path, p);
        const mx = (p[0][0] + p[2][0]) / 2, my = (p[0][1] + p[2][1]) / 2;
        if (low) {
          // a lighter roof panel
          for (let v = 0; v < 4; v++) { const x = mx + (p[v][0] - mx) * 0.62, y = my + (p[v][1] - my) * 0.62; if (v) roof.lineTo(x, y); else roof.moveTo(x, y); }
          roof.closePath();
        } else {
          // (version 28) its shadow (taller buildings cast longer ones), the parapet round its roof, the units on it
          const dx = k.ht * 0.36, dy = k.ht * 0.44;
          quadTo(bsh, p.map(function (c) { return [c[0] + dx, c[1] + dy]; }));
          quadTo(rim, p);
          const inn = p.map(function (c) { return [mx + (c[0] - mx) * 0.9, my + (c[1] - my) * 0.9]; });
          rim.moveTo(inn[0][0], inn[0][1]); rim.lineTo(inn[3][0], inn[3][1]); rim.lineTo(inn[2][0], inn[2][1]); rim.lineTo(inn[1][0], inn[1][1]); rim.closePath();
          for (let u = 0; u < k.units.length; u++) {
            quadTo(units, k.units[u]);
            quadTo(unitSh, k.units[u].map(function (c) { return [c[0] + 0.6, c[1] + 0.75]; }));
          }
        }
        if (!night || !k.win) continue;
        for (let v = 0; v < k.win.length; v++) { const wv = k.win[v]; win.rect(wv[0] - 0.9, wv[1] - 0.9, 1.8, 1.8); }
        if (k.neon >= 0) {
          const np = neon[k.neon];
          neonUsed[k.neon] = true;
          for (let v = 0; v < 4; v++) { const x = mx + (p[v][0] - mx) * 0.9, y = my + (p[v][1] - my) * 0.9; if (v) np.lineTo(x, y); else np.moveTo(x, y); }
          np.closePath();
        }
      }
    }
    out.bp = bp; out.roof = roof; out.win = win; out.neon = neon; out.neonUsed = neonUsed;
    out.bsh = bsh; out.rim = rim; out.units = units; out.unitSh = unitSh;
    return out;
  }

  /* (version 28) The grandstands seen from above, built once per track: a shadow behind, a concrete frame, rows of
     empty seats (the step under each row shows as a thin dark line, the seat backs as a light one), stairs between
     the blocks of seats, a white wall at the front, and a roof over the back rows. d.pts: the front corners (nearer
     the track), then the back corners. */
  function buildStands(deco) {
    const P = { shade: new Path2D(), frame: new Path2D(), seats: new Path2D(), rows: new Path2D(), backs: new Path2D(), aisles: new Path2D(), front: new Path2D(), roof: new Path2D(), roofLines: new Path2D(), crowd: new Path2D(), any: false };
    deco.forEach(function (d) {
      const A = d.pts[0], B = d.pts[1], C = d.pts[2], D = d.pts[3];
      const len = Math.hypot(B.x - A.x, B.y - A.y), dep = Math.hypot(D.x - A.x, D.y - A.y);
      if (len < 5 || dep < 3) return;
      P.any = true;
      const at = function (u, v) {                  // u along the stand (0..1), v from the front (0) to the back (1)
        const fx = A.x + (B.x - A.x) * u, fy = A.y + (B.y - A.y) * u, bx = D.x + (C.x - D.x) * u, by = D.y + (C.y - D.y) * u;
        return [fx + (bx - fx) * v, fy + (by - fy) * v];
      };
      const quad = function (path, u0, u1, v0, v1) { const a = at(u0, v0), b = at(u1, v0), c = at(u1, v1), e = at(u0, v1); path.moveTo(a[0], a[1]); path.lineTo(b[0], b[1]); path.lineTo(c[0], c[1]); path.lineTo(e[0], e[1]); path.closePath(); };
      const line = function (path, u0, u1, v0, v1) { const a = at(u0, v0), b = at(u1, v1 === undefined ? v0 : v1); path.moveTo(a[0], a[1]); path.lineTo(b[0], b[1]); };
      // its shadow behind it (a stand rises towards the back): the back edge moved down and right
      const a = at(0, 0.35), b = at(1, 0.35), c = at(1, 1), e = at(0, 1);
      P.shade.moveTo(a[0], a[1]); P.shade.lineTo(b[0], b[1]); P.shade.lineTo(c[0] + 3.2, c[1] + 3.9); P.shade.lineTo(e[0] + 3.2, e[1] + 3.9); P.shade.closePath();
      quad(P.frame, 0, 1, 0, 1);
      const mu = 1.1 / len, u0 = mu, u1 = 1 - mu, v0 = 0.9 / dep, v1 = 1 - 1.1 / dep;
      quad(P.seats, u0, u1, v0, v1);
      quad(P.crowd, u0, u1, v0, 0.52);                // (version 29: the fans, in front of the roof)
      for (let v = v0 + 0.85 / dep; v < v1 - 0.2 / dep; v += 0.85 / dep) { line(P.rows, u0, u1, v); line(P.backs, u0, u1, v - 0.3 / dep); }
      const nA = Math.max(1, Math.round(len / 12));
      for (let j = 1; j < nA; j++) { const u = j / nA, h = 0.55 / len; quad(P.aisles, u - h, u + h, v0, v1); }
      line(P.front, u0 * 0.5, 1 - u0 * 0.5, v0 * 0.55);
      // the roof over the back rows, with the lines of its panels
      quad(P.roof, 0, 1, 0.52, 1);
      const nR = Math.max(1, Math.round(len / 7));
      for (let j = 0; j <= nR; j++) line(P.roofLines, j / nR, j / nR, 0.52, 1);
      line(P.roofLines, 0, 1, 0.52);
    });
    return P;
  }

  /* Night races: the floodlight glow around the track is drawn once, into a picture of the whole circuit (about
     2 m per pixel). Each frame then only lays that picture under the track, instead of drawing eleven very wide
     soft strokes every frame (the slowest part of a night frame). */
  function buildLightMaps(T, G) {
    const N = T.n, X = T.x, Y = T.y;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < N; i++) { if (X[i] < x0) x0 = X[i]; if (X[i] > x1) x1 = X[i]; if (Y[i] < y0) y0 = Y[i]; if (Y[i] > y1) y1 = Y[i]; }
    const m = T.maxWall + 90;
    x0 -= m; y0 -= m; x1 += m; y1 += m;
    const sc = Math.max(2, Math.max(x1 - x0, y1 - y0) / 1800);          // metres per pixel
    const cw = Math.ceil((x1 - x0) / sc), chh = Math.ceil((y1 - y0) / sc);
    const make = function () {
      const c = document.createElement('canvas');
      c.width = cw; c.height = chh;
      const g = c.getContext('2d');
      g.setTransform(1 / sc, 0, 0, 1 / sc, -x0 / sc, -y0 / sc);
      return { c: c, g: g };
    };
    // the glow: many thin layers, each a little narrower, for a smooth fall-off into the dark
    const glow = make(), centre = new Path2D(), base = 2 * T.maxWall;
    for (let i = 0; i <= N; i++) { const k = i % N; if (i) centre.lineTo(X[k], Y[k]); else centre.moveTo(X[k], Y[k]); }
    glow.g.lineJoin = 'round'; glow.g.lineCap = 'round';
    glow.g.strokeStyle = 'rgba(255,236,190,0.024)';
    for (let v = 0; v < 11; v++) { glow.g.lineWidth = base + 126 - v * 11; glow.g.stroke(centre); }
    return { glow: glow.c, x0: x0, y0: y0, w: cw * sc, h: chh * sc };
  }

  // ------------------------------------------------------------- camera
  /* The car always stays in the upper-middle of the screen, clear of the dashboard at the bottom. */
  /* Camera distance: close / normal / far (zoom multiplier). */
  const ZOOM = { close: 1.45, normal: 1, far: 0.62 };

  Renderer.prototype.updateCamera = function (focus, dt, rotate, distance) {
    const cam = this.cam, W = this.w, H = this.h;
    const sp = focus ? Math.hypot(focus.vx || 0, focus.vy || 0) : 0;
    const TL = window.TouchUI ? window.TouchUI.L : null;
    // (version 27: on a phone one step closer - Normal there is a computer's Close, so the cars aren't tiny on a small
    //  screen; Far shows about what Normal did)
    const near = TL && TL.phone ? ZOOM.close : 1;
    const base = F1.clamp(Math.min(W, H) / 88, 4.2, 13) * near * (ZOOM[distance] || 1);
    const zT = base * (1 - 0.3 * Math.min(1, sp / 85));
    this.camBase = base;                                 // (the zoom with the car standing still: how sharp the tiles are)
    const cv = this.camV || (this.camV = [0, 0]);        // (and where the camera is heading: the tiles painted ahead)
    cv[0] = focus ? focus.vx || 0 : 0; cv[1] = focus ? focus.vy || 0 : 0;
    const slim = !!(TL && TL.dash === 'slim');
    const dash = slim ? 78 : 130;                       // space taken by the dashboard at the bottom
    const gap = slim ? 60 : 100;                        // and between the car and the dashboard
    if (!cam.ready && focus) {
      cam.x = focus.x; cam.y = focus.y; cam.a = focus.a; cam.z = zT; cam.lx = 0; cam.ly = 0; cam.ready = true;
    }
    if (!focus) return;
    cam.z += (zT - cam.z) * Math.min(1, dt * 2.4);
    cam.a += F1.wrapAngle(focus.a - cam.a) * Math.min(1, dt * 7);
    cam.rotate = rotate;
    cam.ax = W / 2;
    if (rotate) {
      cam.ay = F1.clamp(H * 0.58, Math.min(150, H * 0.4), H - dash - gap);
      cam.lx = 0; cam.ly = 0;
    } else {
      cam.ay = (H - dash) / 2 + 8;
      // look ahead in the direction of travel, but never so far that the car leaves the safe area
      let tlx = F1.clamp((focus.vx || 0) * 0.45, -40, 40), tly = F1.clamp((focus.vy || 0) * 0.45, -40, 40);
      const z = cam.z;
      tlx = F1.clamp(tlx, (cam.ax - W * 0.82) / z, (cam.ax - W * 0.18) / z);
      tly = F1.clamp(tly, (cam.ay - (H - dash - 80)) / z, (cam.ay - 110) / z);
      const k = Math.min(1, dt * 2);
      cam.lx += (tlx - cam.lx) * k; cam.ly += (tly - cam.ly) * k;
    }
    cam.x = focus.x + cam.lx;
    cam.y = focus.y + cam.ly;
    cam.rot = rotate ? -Math.PI / 2 - cam.a : 0;
  };

  Renderer.prototype.toScreen = function (x, y) {
    const c = this.cam;
    const dx = x - c.x, dy = y - c.y, cs = Math.cos(c.rot), sn = Math.sin(c.rot);
    return [c.ax + (dx * cs - dy * sn) * c.z, c.ay + (dx * sn + dy * cs) * c.z];
  };
  Renderer.prototype.toWorld = function (sx, sy) {
    const c = this.cam;
    const rx = (sx - c.ax) / c.z, ry = (sy - c.ay) / c.z, cs = Math.cos(-c.rot), sn = Math.sin(-c.rot);
    return [c.x + rx * cs - ry * sn, c.y + rx * sn + ry * cs];
  };

  /* The track sections in view merged into one shape per layer, drawn in one go (drawing them section by section
     leaves hairline seams where the sections meet). Kept from frame to frame until the set of sections in view changes:
     less work and less garbage each frame. Returns a function: layer name -> shape. */
  Renderer.prototype.mergeFn = function (G, vis) {
    const visKey = this.visKey(vis);
    if (G.mergeKey !== visKey) { G.mergeKey = visKey; G.merged = {}; }
    const merged = G.merged;
    return function (key) {
      let p = merged[key];
      if (!p) { p = new Path2D(); for (const ch of vis) p.addPath(ch[key]); merged[key] = p; }
      return p;
    };
  };
  /* Which track sections are in view, as a short text (to know when shapes made from them must be made again). */
  Renderer.prototype.visKey = function (vis) {
    let k = '';
    for (let i = 0; i < vis.length; i++) k += vis[i].k + ',';
    return k;
  };

  // ------------------------------------------------------------- frame
  /* frame = { track, cars:[{id,x,y,a,vx,vy,delta,team,code,number,me,ghost,drsOpen,label}], focus } */
  /* Version 32: the new engine (engine-pixi.js, on trial: with ?engine=pixi - version 33: on every track - not with
     Low graphics) draws the static world of this picture - what the stored tiles hold - on the graphics chip, under this
     canvas. pixiWhy: why not (for ?fps). */
  // (the night lamps' pictures of light, dry and wet, for the new engine)
  Renderer.prototype.lampSprites = function () { return [getLampSprite(), getWetLampSprite()]; };
  Renderer.prototype.pixiMake = function () {
    if (!this.pixi && this.pixiWant && window.PixiEngine) this.pixi = window.PixiEngine.create(this);
    return this.pixi;
  };
  Renderer.prototype.pixiOn = function (T) {
    const E = this.pixiMake();
    this.pixiWhy = !E ? (window.EngineSwitch.failed ? 'off: didn\u2019t load' : 'getting ready') : E.broken ? 'off: went wrong'
      : window.EngineSwitch.skip[T.id] ? 'off: not on this track' : this.lite ? 'off: Low graphics' : !E.ok ? 'getting ready' : null;
    return !this.pixiWhy;
  };
  // (whether a session on this track needs the loading card for the new engine: its blocks not made yet)
  Renderer.prototype.pixiNeeds = function (id) {
    const E = this.pixi, ES = window.EngineSwitch;
    return !!(this.pixiWant && E && E.ok && !E.broken && ES && !ES.skip[id] && !this.lite && !E.scenes[id]);
  };
  // (behind the loading card: the track's blocks of triangles made now, in steps while the card shows - done() when
  // they are ready, or at once when the engine won't draw this track; progress(share) as it goes)
  Renderer.prototype.pixiPrep = function (T, done, progress) {
    if (this.pixiWant && this.pixiOn(T)) this.pixi.want(T, true, done, progress);
    else if (done) done(false);
  };
  Renderer.prototype.pixiFrame = function (T, G, frame, live) {
    if (!this.pixiWant) return false;
    let ok = false;
    if (this.pixiOn(T)) {
      const wx = frame.weather;
      ok = this.pixi.frame(T, G, wx ? wx.wet : 0, live);
      // (the graphics chip reset, or the track's blocks still being made: today's drawing meanwhile)
      if (ok === 'lost' || ok === 'building') { this.pixi.hide(); this.pixiWhy = ok === 'lost' ? 'off: graphics reset' : 'getting ready'; this.pixiShown = false; return false; }
      if (!ok) this.pixiWhy = 'off: went wrong';
    }
    if (!ok && this.pixi) { this.pixi.hide(); this.pixi.cancel(); this.pixi.dropAll(); }
    this.pixiShown = ok;
    return ok;
  };
  Renderer.prototype.drawWorld = function (frame, dt) {
    this.world = frame.world || null;          // (version 26, The Dam: the floodgates and the wind, from the session's clock)
    const ctx = this.ctx, T = frame.track, G = this.prep(T), cam = this.cam, dpr = this.dpr;
    const COL = G.pal, night = !!T.night;        // night races use the dark palette
    this.night = night;
    const tNow = performance.now();
    this.frameMs = this.tPrev ? Math.min(100, tNow - this.tPrev) : 16;     // (time between pictures)
    this.tPrev = tNow;
    const vc = this.toWorld(this.w / 2, this.h / 2);
    const vr = Math.hypot(this.w, this.h) / 2 / cam.z + 8;
    const vis = G.chunks.filter(function (ch) { return Math.hypot(ch.cx - vc[0], ch.cy - vc[1]) < ch.r + vr; });
    const wx = frame.weather, wet = wx ? wx.wet : 0, rain = wx ? wx.rain : 0, ld = wx ? wx.ld : 0;
    // (version 34, stage 3: what moves this picture worked out first - the skid marks, the dust and smoke, the spray,
    //  the rain, the standing water - so that the new engine can draw it; the same lists are drawn here otherwise)
    const L = this.liveStep(frame, dt, G, T, vc, vr, vis, wet, rain, ld);
    // (version 32, the new engine on trial: it draws the static world under this canvas - what the tiles hold - so this
    // canvas is cleared, not filled, and the tiles aren't laid down; everything else is drawn here as over the tiles.
    // Version 34: and what moves over it, up to the first thing it can't draw (up) - this canvas draws that and the
    // rest, as before)
    const pix = this.pixiFrame(T, G, frame, L);
    const up = this.liveUp = pix ? L.upTo : 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (pix) ctx.clearRect(0, 0, this.cv.width, this.cv.height);
    else {
      ctx.fillStyle = T.street ? COL.city : COL.forest;
      ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(cam.ax, cam.ay);
    ctx.rotate(cam.rot);
    ctx.scale(cam.z, cam.z);
    ctx.translate(-cam.x, -cam.y);
    // (version 28) how much detail in the scenery drawn shape by shape (the stored tiles always have it all): less
    // without a graphics chip, so it stays smooth; Low graphics: as before
    const detail = this.lite ? 'low' : this.cpu || this.accel === false ? 'light' : 'rich';
    this.wetNow = wet; this.rainNow = rain;           // (version 22: the smoothness watch's rain check, main.js)

    // the ground, the scenery, the track and the pit lane: laid down from the stored tiles when they are on (a dry
    // track, and the graphics chip drawing the page: without it, laying down large turned pictures is slower than
    // drawing the shapes), otherwise drawn shape by shape
    let tileWhy = null;
    if (this.tilesOn) {
      if (this.tilesBroken) tileWhy = 'off: went wrong';
      else if (this.tileMode !== 'always' && (this.cpu || this.accel !== true)) tileWhy = this.cpu || this.accel === false ? 'off: no graphics chip' : 'checking graphics chip';
    }
    const tiled = !pix && this.tilesOn && !tileWhy && this.drawTiles(ctx, G, T, wet, rain);
    this.tileFrame = tiled;
    this.tileWhy = pix ? 'off: new engine' : !this.tilesOn ? null : tiled ? 'on' : tileWhy || 'getting ready';
    if (tiled || pix) {
      // (what the tiles leave out: the pit exit light, and the cars in the garages under their roof)
      if (G.pit && Math.hypot(G.pit.cx - vc[0], G.pit.cy - vc[1]) < G.pit.r + vr) {
        ctx.save();
        this.drawPitLight(ctx, G.pit, frame);
        if (frame.garage && frame.garage.length) this.drawGaragePatch(ctx, G.pit, frame.garage, vc, vr);
        ctx.restore();
      }
      // drying: the dry line on the wet tarmac, with the kerbs, white lines, walls, start line and grid boxes over it,
      // as they always were (they are in the tiles too, but the dry line goes under them). Only in the strip the dry
      // line can cover: elsewhere the see-through lines, drawn twice, would come out stronger.
      if (up <= LIVE_IDX.dry && wet > 0.03 && ld > 0.05) {
        ctx.save();
        ctx.clip(this.dryBand(T, vis));
        this.drawDryLine(ctx, T, vis, COL, Math.min(1, wet * 4), ld);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        this.paintOnTrack(ctx, G, T, vis, this.mergeFn(G, vis), function (x, y, r) { return Math.hypot(x - vc[0], y - vc[1]) < r + vr; });
        ctx.restore();
      }
      // heavy rain: standing water near the edges
      if (up <= LIVE_IDX.pud && this.pudNow) this.drawPuddles(ctx, this.pudNow, night);
    } else {
      // trees and city blocks: the shapes for the visible 100 m squares are put together only when that set of
      // squares changes (every few seconds), not every frame
      const tx0 = Math.floor((vc[0] - vr) / 100), tx1 = Math.floor((vc[0] + vr) / 100);
      const ty0 = Math.floor((vc[1] - vr) / 100), ty1 = Math.floor((vc[1] + vr) / 100);
      const sceneKey = tx0 + ',' + tx1 + ',' + ty0 + ',' + ty1;
      if (G.sceneKey !== sceneKey + detail) { G.scene = buildScene(G, tx0, tx1, ty0, ty1, night, detail); G.sceneKey = sceneKey + detail; }
      const merge = this.mergeFn(G, vis);
      // mown stripes, 12 m wide, fixed to the ground. The shape of the stripes covers whole 200 m squares around the
      // view, so it is made again only when the view moves into another square (every few seconds), not for every picture.
      const stripes = function () {
        const bx0 = Math.floor((vc[0] - vr) / 200) * 200, bx1 = Math.ceil((vc[0] + vr) / 200) * 200;
        const by0 = Math.floor((vc[1] - vr) / 200) * 200, by1 = Math.ceil((vc[1] + vr) / 200) * 200;
        const stKey = bx0 + ',' + bx1 + ',' + by0 + ',' + by1;
        if (G.stripeKey !== stKey) {
          G.stripeKey = stKey; G.stripes = new Path2D();
          for (let x = Math.floor(bx0 / 24) * 24; x < bx1; x += 24) G.stripes.rect(x, by0, 12, by1 - by0);
        }
        return G.stripes;
      };
      const cull = function (x, y, r) { return Math.hypot(x - vc[0], y - vc[1]) < r + vr; };
      if (G.floorTex && detail === 'rich') {        // (version 28: the ground beyond the barriers with texture)
        ctx.fillStyle = G.floorTex; ctx.fillRect(vc[0] - vr, vc[1] - vr, vr * 2, vr * 2);
      }
      this.paintGround(ctx, G, T, { SC: G.scene, vis: vis, merge: merge, stripes: stripes, cull: cull, detail: detail,
        wet: wet, rain: rain, ld: ld, frame: frame, dt: dt, vc: vc, vr: vr });
    }

    // skid marks: one shape for all the marks around the view (made again only when the view has moved a fair way,
    // or when the oldest marks are let go), and a small one for the marks added since (version 18: a car sliding,
    // on the grass say, adds marks every picture - making the big shape again every picture, up to 3,000 marks, was
    // work enough to make the game jerky)
    if (this.skids.length && up <= LIVE_IDX.skid) {
      let sb = this.skidBox;
      const SK = this.skids, R2 = vr * 1.3;
      const add = function (path, from) {
        for (let i = from; i < SK.length; i++) {
          const s = SK[i];
          if (Math.abs(s[0] - vc[0]) > R2 || Math.abs(s[1] - vc[1]) > R2) continue;
          path.moveTo(s[0], s[1]); path.lineTo(s[2], s[3]);
        }
      };
      if (!sb || sb.cut !== this.skidCut || SK.length < sb.upTo || SK.length - sb.upTo > 160 ||
          Math.abs(vc[0] - sb.x) > vr * 0.3 || Math.abs(vc[1] - sb.y) > vr * 0.3 || vr > sb.r) {
        const sk = new Path2D();
        add(sk, 0);
        sb = this.skidBox = { cut: this.skidCut, upTo: SK.length, x: vc[0], y: vc[1], r: vr * 1.3 - vr * 0.3, path: sk, fresh: null, freshTo: SK.length };
      } else if (sb.freshTo !== SK.length) {
        sb.fresh = new Path2D();
        add(sb.fresh, sb.upTo);
        sb.freshTo = SK.length;
      }
      ctx.strokeStyle = 'rgba(15,15,15,0.33)'; ctx.lineWidth = 0.34; ctx.lineCap = 'round';
      ctx.stroke(sb.path);
      if (sb.fresh) ctx.stroke(sb.fresh);
    }

    // night: floodlight posts behind the barriers, each with a pool of light
    const deco = pix && this.pixi.decoOn;          // (version 33: the new engine draws the light and the flags itself)
    if (night) {
      // (a wet track shines back: bigger, brighter pools of light)
      const sprite = wet > 0.15 ? getWetLampSprite() : getLampSprite(), R = 17 * (1 + 0.3 * wet);
      ctx.globalCompositeOperation = 'lighter';
      for (const ch of (deco && deco.lamps ? [] : vis)) {
        if (!ch.lamps) continue;
        for (let v = 0; v < ch.lamps.length; v++) { const lp = ch.lamps[v]; ctx.drawImage(sprite, lp[0] - R, lp[1] - R, 2 * R, 2 * R); }
      }
      ctx.globalCompositeOperation = 'source-over';
      // (the posts in view as one shape, made again only when other parts of the track come into view)
      const pk = this.visKey(vis);
      if (up > LIVE_IDX.posts) { /* (the new engine draws them) */ } else if (G.postKey !== pk) {
        G.postKey = pk; G.posts = new Path2D();
        for (const ch of vis) {
          if (!ch.lamps) continue;
          for (let v = 0; v < ch.lamps.length; v++) { const lp = ch.lamps[v]; G.posts.moveTo(lp[0] + 0.55, lp[1]); G.posts.arc(lp[0], lp[1], 0.55, 0, TAU); }
        }
      }
      if (up <= LIVE_IDX.posts) { ctx.fillStyle = '#fff8e0'; ctx.fill(G.posts); }
    }
    if (G.flags && G.flagSprite && !this.lite && !(deco && deco.flags)) this.drawFlags(ctx, G, vc, vr, this.cpu || this.accel === false);     // (version 29: flags in the wind)
    this.drawMoving(frame, dt, G, T, vc, vr, wet, rain, ld);
  };

  /* Everything on the ground that does not move, in the order it is painted: trees and buildings, grandstands, the
     floodlight glow (night), barriers, grass, gravel, the pit lane, the track and everything painted on it. Used both
     for the picture on the screen (o.vis: the track sections in view, o.cull: is a circle in view) and for the stored
     tiles (o.tile: the same things, for one square of ground; never wet). */
  Renderer.prototype.paintGround = function (ctx, G, T, o) {
    const COL = G.pal, night = !!T.night, SC = o.SC, vis = o.vis, merge = o.merge, wet = o.wet || 0;
    if (G.dam) this.paintScene(ctx, G.dam, T, 'ground');      // (version 26: the Dam's lake, canyon, river and dam)
    if (G.water) this.paintWater(ctx, G, o.detail || (this.lite ? 'low' : 'rich'), o.cull);     // (version 29: lakes, harbours, sea)
    if (SC.sh) { ctx.fillStyle = COL.treeShade; ctx.fill(SC.sh); }        // (version 28: the trees' shadows)
    ctx.fillStyle = COL.tree1; ctx.fill(SC.p1);
    ctx.fillStyle = COL.tree2; ctx.fill(SC.p2);
    if (SC.p3) { ctx.fillStyle = COL.tree3; ctx.fill(SC.p3); }              // (and the conifers)
    if (SC.ps) { ctx.fillStyle = COL.shrub; ctx.fill(SC.ps); ctx.fillStyle = COL.palm; ctx.fill(SC.pp); }   // (version 29: shrubs, palms)
    ctx.fillStyle = COL.treeHi; ctx.fill(SC.ph);
    if (SC.bp) {
      if (SC.bsh) { ctx.fillStyle = COL.bldShade; ctx.fill(SC.bsh); }      // (version 28: the buildings' shadows)
      for (let v = 0; v < 3; v++) { ctx.fillStyle = COL.bld[v]; ctx.fill(SC.bp[v]); }
      ctx.fillStyle = COL.roof; ctx.fill(SC.roof);
      if (SC.rim) {                                                         // (their parapets, and units on the roofs)
        ctx.fillStyle = COL.bldRim; ctx.fill(SC.rim);
        ctx.fillStyle = COL.bldShade; ctx.fill(SC.unitSh);
        ctx.fillStyle = COL.bldUnit; ctx.fill(SC.units);
      }
      if (night) {
        // lit windows, and neon outlines on some Las Vegas buildings
        ctx.fillStyle = 'rgba(255,206,120,0.62)'; ctx.fill(SC.win);
        ctx.lineWidth = 0.9; ctx.lineJoin = 'miter';
        for (let v = 0; v < NEON.length; v++) { if (!SC.neonUsed[v]) continue; ctx.strokeStyle = NEON[v]; ctx.globalAlpha = 0.85; ctx.stroke(SC.neon[v]); }
        ctx.globalAlpha = 1;
      }
    }

    // decorations: the grandstands (version 28: seen from above and empty - rows of seats, stairs, a roof over the back
    // rows; Low graphics: plain, as before)
    if (G.stand && G.stand.any && !this.lite) {
      const S = G.stand;
      ctx.fillStyle = COL.standShade; ctx.fill(S.shade);
      ctx.fillStyle = COL.standFrame; ctx.fill(S.frame);
      ctx.fillStyle = COL.standSeat; ctx.fill(S.seats);
      // (version 29) the fans in their colours (orange at Zandvoort and the Red Bull Ring, red at Monza...)
      if (G.crowdTex) {
        const dt = o.detail || 'rich';
        ctx.fillStyle = dt === 'rich' ? G.crowdTex : G.crowdFlat; ctx.imageSmoothingEnabled = false; ctx.fill(S.crowd); ctx.imageSmoothingEnabled = true;
      }
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(0,0,0,0.34)'; ctx.lineWidth = 0.16; ctx.stroke(S.rows);
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 0.12; ctx.stroke(S.backs);
      ctx.fillStyle = COL.standAisle; ctx.fill(S.aisles);
      ctx.strokeStyle = '#f2f4f6'; ctx.lineWidth = 0.4; ctx.stroke(S.front);
      ctx.fillStyle = COL.standRoof; ctx.fill(S.roof);
      ctx.strokeStyle = COL.standRoofLine; ctx.lineWidth = 0.18; ctx.stroke(S.roofLines);
      ctx.lineCap = 'round';
    } else G.deco.forEach(function (d) {
      ctx.fillStyle = d.color;
      ctx.beginPath(); ctx.moveTo(d.pts[0].x, d.pts[0].y); for (let i = 1; i < 4; i++) ctx.lineTo(d.pts[i].x, d.pts[i].y); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = d.stripe; ctx.lineWidth = 0.6; ctx.stroke();
    });

    if (G.land && G.land.length) this.drawLandmarks(ctx, G, T, o.cull);      // (version 29)
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    // night: the floodlights light up a corridor around the track, fading into the dark
    if (night && G.light && !this.lite) {
      const Lm = G.light;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(Lm.glow, Lm.x0, Lm.y0, Lm.w, Lm.h);
    }
    // barriers + run-off. (Drawn cheaply: where the track winds back on itself, as in the Interlagos infield, the
    // run-off of many parts of the track covers the same ground. The barriers used to be two more very wide bands under
    // the grass, and the grass was painted with its stripe pattern band over band: frames of 50-100 ms on a computer
    // without graphics acceleration. Now the barriers are thin lines, the grass is plain colour, and the stripes are
    // painted once through the shape of the stripes.)
    const grass = merge('grass'), detail = o.detail || (this.lite ? 'low' : 'rich');
    if (T.street || detail === 'low') {
      ctx.fillStyle = T.street ? COL.runoffSt : COL.grassA;
      ctx.fill(grass);
      if (!T.street && !this.lite && !night) {
        // mown stripes, 12 m wide, fixed to the ground (not at night: in the dark the two greens look the same)
        ctx.save(); ctx.clip(o.stripes());
        ctx.fillStyle = COL.grassB; ctx.fill(grass);
        ctx.restore();
      }
    } else {
      // (version 28) mown in squares 12 m across, with texture, and soft patches over it (without a graphics chip:
      // the squares alone)
      ctx.fillStyle = detail === 'rich' ? G.grassTex : G.grassSquares;
      ctx.imageSmoothingEnabled = detail === 'rich';
      ctx.fill(grass);
      ctx.imageSmoothingEnabled = true;
      if (detail === 'rich') { ctx.fillStyle = G.grassPatch; ctx.fill(grass); }
    }
    // (version 29) tarmac run-off where a track has it instead of gravel
    ctx.fillStyle = G.stripeTex && detail === 'rich' ? G.stripeTex : G.stripeTex && detail === 'light' ? '#3b5fa8' : COL.runoffTar; ctx.fill(merge('tarmac'));
    ctx.fillStyle = detail !== 'low' && G.gravelTex || G.gravelPattern || COL.gravel;   // (version 28: grains of gravel)
    ctx.imageSmoothingEnabled = false;                 // (the gravel's grains: quicker without smoothing, looks the same)
    ctx.fill(merge('gravel'));
    ctx.imageSmoothingEnabled = true;
    if (detail !== 'low') {                            // (version 28: the gravel's edge by the grass, and the rake's marks)
      ctx.lineCap = 'butt';
      if (detail === 'rich') { ctx.strokeStyle = COL.gravelRake; ctx.lineWidth = 0.28; ctx.stroke(merge('rake')); }
      ctx.strokeStyle = COL.gravelEdge; ctx.lineWidth = 0.55; ctx.stroke(merge('gravelEdge'));
      ctx.lineCap = 'round';
    }
    // (version 29) the barriers, over the edge of the run-off (and between parts of the track); brake boards and
    // marshal posts
    this.drawBarriers(ctx, G, merge, detail, o.cull);
    // rain: everything off the track gets darker (deeper green grass, wet run-off and buildings)
    if (wet > 0.02) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = T.street ? 'rgba(6,10,18,' + (0.26 * wet).toFixed(3) + ')' : 'rgba(2,24,10,' + (0.3 * wet).toFixed(3) + ')';
      ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
    }
    if (G.pit && o.cull(G.pit.cx, G.pit.cy, G.pit.r)) {
      ctx.save();
      if (o.tile) this.drawPitStatic(ctx, G.pit); else this.drawPit(ctx, G.pit, T, o.frame);
      ctx.restore();
    }
    if (G.dam) this.paintScene(ctx, G.dam, T, 'shadow');      // (version 26: the bridge over the river, under its road)
    // asphalt: one plain colour (darker when wet)
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = wet > 0.02 ? mixHex(COL.asphalt, '#15171c', 0.66 * wet) : COL.asphalt;
    ctx.lineWidth = 2 * T.hw;
    ctx.stroke(merge('center'));
    // (version 26) hills: the slopes' light and shade on the road; the spray at the foot of the spillway
    if (G.slope) {
      ctx.lineCap = 'butt'; ctx.lineWidth = 2 * T.hw + 0.2;
      for (let q = 0; q < G.slope.length; q++) { ctx.strokeStyle = G.slope[q].col; ctx.stroke(G.slope[q].path); }
      ctx.lineCap = 'round';
    }
    if (G.dam) this.paintScene(ctx, G.dam, T, 'road');
    // drying: the tyres squeeze the water away, so it starts as two patchy tracks where the wheels run, which
    // widen and join into one dry line as more cars go round
    if (wet > 0.03 && o.ld > 0.05) this.drawDryLine(ctx, T, vis, COL, Math.min(1, wet * 4), o.ld);
    if (ctx.mark) ctx.mark('ontrack');                  // (version 34: the new engine's dry line goes under what follows)
    this.paintOnTrack(ctx, G, T, vis, merge, o.cull);

    // heavy rain: standing water near the edges (not in the tiles: it comes and goes)
    if (!o.tile && wet > 0.55 && !this.lite && !this.rainLite) this.drawPuddles(ctx, this.pudNow, night);
  };

  /* Version 29: the flags in view - a pole, the flag streaming out from it in the wind (all the same way), rippling:
     drawn as a few strips, each a little turned and shaded. */
  Renderer.prototype.drawFlags = function (ctx, G, vc, vr, simple) {
    const F = G.flags, img = G.flagSprite, t = performance.now() / 1000, wind = 0.7;
    ctx.save();
    for (let i = 0; i < F.length; i++) {
      const f = F[i];
      if (Math.abs(f.x - vc[0]) > vr + 4 || Math.abs(f.y - vc[1]) > vr + 4) continue;
      const k = f.small ? 0.7 : 1, L = 3.3 * k, H = 2.2 * k;
      ctx.save();
      ctx.translate(f.x, f.y); ctx.rotate(wind + 0.12 * Math.sin(t * 0.9 + f.ph));
      // (its shadow on the ground, then the flag in four strips that ripple - without a graphics chip, in one piece)
      if (simple) { ctx.drawImage(img, 0, -H / 2, L, H); ctx.fillStyle = '#2a2d33'; ctx.fillRect(-0.2, -0.2, 0.4, 0.4); ctx.restore(); continue; }
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(0.5, 0.5 - H / 2 + 0.6, L, H);
      for (let q = 0; q < 4; q++) {
        const u0 = q / 4, ripple = Math.sin(t * 6 + f.ph + q * 1.3) * 0.12 * (q + 1) / 4;
        ctx.globalAlpha = 0.88 + 0.12 * Math.sin(t * 6 + f.ph + q * 1.3 + 1);
        ctx.drawImage(img, 12 * q, 0, 12, 36, L * u0, -H / 2 + ripple, L / 4 + 0.02, H);
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#2a2d33'; ctx.beginPath(); ctx.arc(0, 0, 0.16 * (f.small ? 0.8 : 1.4), 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };

  /* Version 29: the landmarks on the ground. The Ferris wheel and the tower are drawn as if seen a little from the
     side (from straight above they would be a line and a dot), each with its shadow. */
  Renderer.prototype.drawLandmarks = function (ctx, G, T, cull) {
    const night = !!T.night;
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (let n = 0; n < G.land.length; n++) {
      const L = G.land[n];
      if (cull) {
        // (the banking: by its middle and length; the others round their spot)
        const q = L.pts ? L.pts[L.pts.length >> 1] : L.b ? L.b[0] : L;
        if (!cull(q[0] !== undefined ? q[0] : q.x, q[1] !== undefined ? q[1] : q.y, L.pts ? L.pts.length * 3 + 20 : 160)) continue;
      }
      if (L.k === 'wheel') {
        ctx.save(); ctx.translate(L.x, L.y); ctx.rotate(L.a);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.ellipse(14, 18, 27, 5, 0, 0, TAU); ctx.fill();
        // the legs, the rim, the spokes, the gondolas in colours
        ctx.strokeStyle = '#d9dde2'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(-8, 16); ctx.lineTo(0, 0); ctx.lineTo(8, 16); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, 26, 11, 0, 0, TAU); ctx.lineWidth = 2.2; ctx.stroke();
        ctx.lineWidth = 0.4;
        for (let k = 0; k < 16; k++) { const a = k * TAU / 16; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 26, Math.sin(a) * 11); ctx.stroke(); }
        const gc = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#9b59b6', '#e67e22'];
        for (let k = 0; k < 24; k++) { const a = k * TAU / 24; ctx.fillStyle = gc[k % gc.length]; ctx.fillRect(Math.cos(a) * 26 - 1.6, Math.sin(a) * 11 - 1.3, 3.2, 2.6); }
        ctx.fillStyle = '#9aa1a9'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (L.k === 'tower') {
        // a long shadow, the red canopy, the deck
        ctx.save(); ctx.translate(L.x, L.y);
        ctx.strokeStyle = 'rgba(0,0,0,0.28)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(44, 54); ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(46, 57, 7, 0, TAU); ctx.fill();
        ctx.fillStyle = '#c0392b';
        for (let k = 0; k < 10; k++) { const a = k * TAU / 10; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * 9, Math.sin(a) * 9); ctx.lineTo(Math.cos(a + 0.25) * 6.5, Math.sin(a + 0.25) * 6.5); ctx.closePath(); ctx.fill(); }
        ctx.fillStyle = '#eceff1'; ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#90a4ae'; ctx.beginPath(); ctx.arc(0, 0, 1.6, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (L.k === 'banking') {
        // the old banked oval: concrete sloping up to its outer edge, the joints across it, a fence at the top
        const P = new Path2D(), pts = L.pts;
        pts.forEach(function (q, k) { if (k) P.lineTo(q[0], q[1]); else P.moveTo(q[0], q[1]); });
        ctx.lineCap = 'butt';
        ctx.strokeStyle = night ? '#3a3c40' : '#9b9c98'; ctx.lineWidth = 15; ctx.stroke(P);
        ctx.strokeStyle = night ? '#46484c' : '#b9bab5'; ctx.lineWidth = 9; ctx.stroke(P);
        ctx.setLineDash([0.3, 6]); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 14; ctx.stroke(P); ctx.setLineDash([]);
        ctx.strokeStyle = night ? '#6a6d72' : '#e2e3e0'; ctx.lineWidth = 0.5;
        const edge = new Path2D();
        for (let k = 0; k < pts.length; k++) {
          const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
          const ex = pts[k][0] - dy / l * 7.6 * L.out, ey = pts[k][1] + dx / l * 7.6 * L.out;
          if (k) edge.lineTo(ex, ey); else edge.moveTo(ex, ey);
        }
        ctx.stroke(edge);
      } else if (L.k === 'hotel') {
        // two long curved buildings either side, under a lattice roof
        for (const b of L.b) {
          ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(L.a);
          ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.ellipse(5, 6, 62, 18, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = night ? '#2c3440' : '#e9edf1'; ctx.beginPath(); ctx.ellipse(0, 0, 60, 17, 0, 0, TAU); ctx.fill();
          ctx.save(); ctx.beginPath(); ctx.ellipse(0, 0, 60, 17, 0, 0, TAU); ctx.clip();
          ctx.strokeStyle = night ? 'rgba(120,180,255,0.7)' : 'rgba(90,120,150,0.55)'; ctx.lineWidth = 0.35;
          for (let x = -70; x <= 70; x += 4.5) { ctx.beginPath(); ctx.moveTo(x - 20, -20); ctx.lineTo(x + 20, 20); ctx.moveTo(x + 20, -20); ctx.lineTo(x - 20, 20); ctx.stroke(); }
          ctx.restore();
          ctx.restore();
        }
      }
    }
    ctx.restore();
  };
  /* Version 29: over the cars - Monaco's tunnel (the town over the road; the cars show through it a little, as in the
     Dam's tunnel), Abu Dhabi's hotel bridge with its lattice roof. */
  Renderer.prototype.drawOverhead = function (ctx, G, T) {
    const hw = T.hw, night = !!T.night;
    ctx.save();
    ctx.lineJoin = 'round';
    for (let n = 0; n < G.over.length; n++) {
      const O = G.over[n];
      if (O.k === 'tunnel') {
        ctx.lineCap = 'butt';
        // (the buildings over it: light roofs, an edge either side; the road a shade through them)
        ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2 * hw + 18; ctx.stroke(O.roof);
        ctx.strokeStyle = 'rgba(158,161,167,0.93)'; ctx.lineWidth = 2 * hw + 14; ctx.stroke(O.roof);
        ctx.strokeStyle = 'rgba(122,125,131,0.55)'; ctx.lineWidth = 2 * hw - 3; ctx.stroke(O.roof);
        ctx.fillStyle = 'rgba(255,214,120,0.9)';
        for (let i = 0; i < O.lights.length; i++) { const l = O.lights[i]; ctx.beginPath(); ctx.arc(l[0], l[1], 0.6, 0, TAU); ctx.fill(); }
      } else if (O.k === 'hotelBridge') {
        ctx.save(); ctx.translate(O.x, O.y); ctx.rotate(O.a);
        const w = 22, l = O.span;
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-w / 2 + 3, -l / 2 + 4, w, l);
        ctx.fillStyle = night ? 'rgba(44,52,64,0.88)' : 'rgba(233,237,241,0.9)'; ctx.fillRect(-w / 2, -l / 2, w, l);
        ctx.strokeStyle = night ? 'rgba(120,180,255,0.75)' : 'rgba(90,120,150,0.6)'; ctx.lineWidth = 0.35;
        ctx.beginPath();
        for (let y = -l / 2; y <= l / 2; y += 4.5) { ctx.moveTo(-w / 2, y); ctx.lineTo(w / 2, y + 4.5); ctx.moveTo(w / 2, y); ctx.lineTo(-w / 2, y + 4.5); }
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  };

  /* Version 29: water - a sandy shore, the water, a lighter band along its edge; boats (white hulls, a deck) on it. */
  Renderer.prototype.paintWater = function (ctx, G, detail, cull) {
    const COL = G.pal, W = G.water;
    ctx.save();
    ctx.lineJoin = 'round';
    if (detail !== 'low') { ctx.strokeStyle = COL.shore; ctx.lineWidth = 7; ctx.stroke(W.path); }
    ctx.fillStyle = COL.water; ctx.fill(W.path);
    if (detail !== 'low') {
      ctx.save(); ctx.clip(W.path);
      ctx.strokeStyle = COL.waterHi; ctx.lineWidth = 9; ctx.stroke(W.path);
      ctx.restore();
      for (let i = 0; i < W.boats.length; i++) {
        const bt = W.boats[i];
        if (cull && !cull(bt.x, bt.y, bt.l)) continue;
        ctx.save(); ctx.translate(bt.x, bt.y); ctx.rotate(bt.a);
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.ellipse(0.8, 1.0, bt.l / 2, bt.w / 2, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#f4f6f8'; ctx.beginPath(); ctx.ellipse(0, 0, bt.l / 2, bt.w / 2, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#c9d2db'; ctx.fillRect(-bt.l * 0.18, -bt.w * 0.28, bt.l * 0.34, bt.w * 0.56);
        ctx.restore();
      }
    }
    ctx.restore();
  };

  /* Version 29: the barriers by kind - a metal rail (grey, a light top), a tyre wall (two rows of tyres and a coloured
     belt in front), a concrete wall with the debris fence behind it, red and blue impact barriers - then the brake
     boards (3, 2, 1) and the marshal posts. Low graphics: plain grey lines and white boards. */
  Renderer.prototype.drawBarriers = function (ctx, G, merge, detail, cull) {
    const COL = G.pal, low = detail === 'low';
    ctx.save();
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const rail = merge('bRail'), tyre = merge('bTyre'), wall = merge('bWall'), tec = merge('bTec');
    if (low) {
      ctx.strokeStyle = COL.armco; ctx.lineWidth = 0.9;
      ctx.stroke(rail); ctx.stroke(tyre); ctx.stroke(wall); ctx.stroke(tec);
    } else if (detail === 'light') {
      // (without a graphics chip: the same kinds, in solid lines - dashes are slow to draw)
      ctx.strokeStyle = COL.armco; ctx.lineWidth = 0.9; ctx.stroke(rail);
      ctx.strokeStyle = COL.tyreWall; ctx.lineWidth = 1.5; ctx.stroke(tyre);
      ctx.lineCap = 'butt'; ctx.strokeStyle = COL.tyreBelt2; ctx.lineWidth = 0.34; ctx.stroke(merge('bTyreF')); ctx.lineCap = 'round';
      ctx.strokeStyle = COL.wallTop; ctx.lineWidth = 0.8; ctx.stroke(wall);
      ctx.strokeStyle = COL.tecA; ctx.lineWidth = 1.2; ctx.stroke(tec);
    } else {
      // metal rail
      ctx.strokeStyle = COL.armco; ctx.lineWidth = 0.9; ctx.stroke(rail);
      ctx.strokeStyle = COL.barrier; ctx.lineWidth = 0.28; ctx.stroke(rail);
      // tyre wall: dark, a row of tyres, the belt in front
      ctx.strokeStyle = COL.tyreWall; ctx.lineWidth = 1.5; ctx.stroke(tyre);
      ctx.setLineDash([0, 0.78]); ctx.strokeStyle = COL.tyreRim; ctx.lineWidth = 0.56; ctx.stroke(tyre); ctx.setLineDash([]);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = COL.tyreBelt; ctx.lineWidth = 0.34; ctx.stroke(merge('bTyreF'));
      ctx.setLineDash([1.6, 1.6]); ctx.strokeStyle = COL.tyreBelt2; ctx.stroke(merge('bTyreF')); ctx.setLineDash([]);
      // concrete wall, the fence behind it (posts every 3 m)
      ctx.lineCap = 'round';
      ctx.strokeStyle = COL.wallShade; ctx.lineWidth = 0.95; ctx.stroke(wall);
      ctx.strokeStyle = COL.wallTop; ctx.lineWidth = 0.62; ctx.stroke(wall);
      ctx.strokeStyle = COL.fence; ctx.lineWidth = 0.12; ctx.stroke(merge('bFence'));
      ctx.setLineDash([0, 3]); ctx.lineWidth = 0.36; ctx.stroke(merge('bFence')); ctx.setLineDash([]);
      // impact barriers: blue and red blocks
      ctx.lineCap = 'butt';
      ctx.strokeStyle = COL.tecA; ctx.lineWidth = 1.2; ctx.stroke(tec);
      ctx.setLineDash([1.4, 1.4]); ctx.strokeStyle = COL.tecB; ctx.stroke(tec); ctx.setLineDash([]);
    }
    // brake boards: white, a black number, on a post
    const B = G.boards;
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      if (cull && !cull(b.x, b.y, 3)) continue;
      ctx.save();
      ctx.translate(b.x, b.y); ctx.rotate(b.a);
      ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.fillRect(-0.55, -1.0, 1.6, 2.4);
      ctx.fillStyle = '#f4f4f4'; ctx.fillRect(-0.8, -1.2, 1.6, 2.4);
      if (!low) {
        // (upright to a car coming up to it)
        ctx.rotate(Math.PI / 2);
        ctx.fillStyle = '#16181c'; ctx.font = '900 1.9px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(b.n), 0, 0.12);
      }
      ctx.restore();
    }
    // marshal posts: a small orange hut with a white roof edge
    const M = G.marshals;
    if (!low) for (let i = 0; i < M.length; i++) {
      const m = M[i];
      if (cull && !cull(m.x, m.y, 3)) continue;
      ctx.save();
      ctx.translate(m.x, m.y); ctx.rotate(m.a);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-1.0, -0.7, 2.6, 2.2);
      ctx.fillStyle = '#f0f0ee'; ctx.fillRect(-1.4, -1.1, 2.8, 2.2);
      ctx.fillStyle = '#ff7a1a'; ctx.fillRect(-1.1, -0.8, 2.2, 1.6);
      ctx.restore();
    }
    ctx.restore();
  };

  /* What lies on the tarmac: the banking, the kerbs, the white lines, the walls of the narrow sections, the start
     line, the grid boxes and the DRS lines. */
  Renderer.prototype.paintOnTrack = function (ctx, G, T, vis, merge, cull) {
    const COL = G.pal;
    // banked corners: lighter towards the high side
    for (let v = 0; v < G.banks.length; v++) {
      const bk = G.banks[v];
      if (!cull(bk.cx, bk.cy, bk.r)) continue;
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(255,255,255,0.02)'; ctx.lineWidth = T.hw * 0.96; ctx.stroke(bk.b1);
      ctx.strokeStyle = 'rgba(255,255,255,0.022)'; ctx.lineWidth = T.hw * 0.4; ctx.stroke(bk.b2);
      ctx.strokeStyle = COL.armco; ctx.lineWidth = 0.9; ctx.stroke(bk.top);
      ctx.strokeStyle = COL.barrier; ctx.lineWidth = 0.45; ctx.stroke(bk.top);
      ctx.lineCap = 'round';
    }
    ctx.fillStyle = COL.kerbW; ctx.fill(merge('kerbAll'));
    ctx.fillStyle = COL.kerbR; ctx.fill(merge('kerbR'));
    ctx.strokeStyle = COL.line; ctx.lineWidth = 0.28; ctx.lineCap = 'butt';
    ctx.stroke(merge('edges'));
    if (T.hwE && vis.some(function (ch) { return ch.narrow; })) {
      ctx.fillStyle = COL.stone; ctx.fill(merge('narrowFill'));
      ctx.strokeStyle = COL.stoneEdge; ctx.lineWidth = 0.9; ctx.stroke(merge('narrowLine'));
      ctx.strokeStyle = COL.barrier; ctx.lineWidth = 0.35; ctx.stroke(merge('narrowLine'));
    }
    ctx.fillStyle = '#f5f5f5'; ctx.fill(G.chequerW);
    ctx.fillStyle = '#111'; ctx.fill(G.chequerB);
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.22; ctx.stroke(G.marks);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.5; ctx.stroke(G.drsLines);
    ctx.setLineDash([1.2, 1.2]); ctx.lineWidth = 0.3; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke(G.drsDet); ctx.setLineDash([]);
  };
  /* The strip of tarmac the dry line can cover (3 m either side of the racing line), for the sections in view. */
  Renderer.prototype.dryBand = function (T, vis) {
    const key = T.id + '|' + this.visKey(vis);
    if (this.dryBandC && this.dryBandC.key === key) return this.dryBandC.p;
    const p = new Path2D(), N = T.n;
    for (const ch of vis) {
      if (!ch.dryBand) {
        const b = new Path2D(), L = [], Rt = [];
        for (let k = ch.c0; k <= ch.c1; k++) {
          const i = k % N, nx = -Math.sin(T.hd[i]), ny = Math.cos(T.hd[i]);
          L.push(T.rlX[i] - nx * 3, T.rlY[i] - ny * 3); Rt.push(T.rlX[i] + nx * 3, T.rlY[i] + ny * 3);
        }
        b.moveTo(L[0], L[1]);
        for (let q = 2; q < L.length; q += 2) b.lineTo(L[q], L[q + 1]);
        for (let q = Rt.length - 2; q >= 0; q -= 2) b.lineTo(Rt[q], Rt[q + 1]);
        b.closePath();
        ch.dryBand = b;
      }
      p.addPath(ch.dryBand);
    }
    this.dryBandC = { key: key, p: p };
    return p;
  };

  /* Over the ground: the cars (and a bridge between the ones under it and the rest), spray, sparks and smoke, the
     start lights; then, on the screen itself, the night shading, the rain and the name tags. */
  /* Version 34, stage 3 of the new engine: what is drawn over the ground, in its order. The new engine draws those
     before the first one it can't (LIVE_NO: the Dam's water and dam, the start lights) - this canvas draws that one
     and the rest over its picture, as before. ?live=0: the engine draws none of them (as version 33). */
  const LIVE = ['dry', 'pud', 'skid', 'posts', 'damLive', 'cars', 'damOver', 'over', 'spray', 'parts', 'gantry', 'vig', 'rain'];
  const LIVE_IDX = {};
  LIVE.forEach(function (k, i) { LIVE_IDX[k] = i; });
  const LIVE_NO = { damLive: true, damOver: true, gantry: true };
  let LIVE_OFF = false;
  try { LIVE_OFF = /(?:^|[?&])live=0(?:&|$)/.test(location.search); } catch (e) { /* ignore */ }
  Renderer.prototype.bridgeIn = function (G, vc, vr) {
    return G.bridge && Math.hypot(G.bridge.cx - vc[0], G.bridge.cy - vc[1]) < G.bridge.r + vr ? G.bridge : null;
  };
  Renderer.prototype.lvOf = function (T, c) { return c.lvl !== undefined ? c.lvl : F1.levelNear(T, c.x, c.y, c.a); };
  Renderer.prototype.gantryIn = function (G, T, vc, vr) {
    return !!(G.gantry && Math.hypot(G.gantry.cx - vc[0], G.gantry.cy - vc[1]) < vr + T.hw + 10);
  };
  // the darker edges at night: painted once into a picture the size of the screen (copying it is about three times
  // quicker than working out the gradient every picture)
  Renderer.prototype.vigCanvas = function () {
    const dpr = this.dpr, key = this.w + 'x' + this.h + 'x' + dpr;
    if (!this.vig || this.vigKey !== key) {
      const vc2 = document.createElement('canvas');
      vc2.width = Math.round(this.w * dpr); vc2.height = Math.round(this.h * dpr);
      const vx = vc2.getContext('2d');
      vx.scale(dpr, dpr);
      const d = Math.hypot(this.w, this.h) / 2, gr = vx.createRadialGradient(this.w / 2, this.h / 2, d * 0.35, this.w / 2, this.h / 2, d);
      gr.addColorStop(0, 'rgba(2,3,12,0)'); gr.addColorStop(1, 'rgba(2,3,12,0.5)');
      vx.fillStyle = gr; vx.fillRect(0, 0, this.w, this.h);
      this.vig = vc2; this.vigKey = key;
    }
    return this.vig;
  };
  // each picture, before anything is drawn: what moves, worked out (the same for this canvas's drawing and the
  // engine's), and how much of it the engine draws (upTo) with what it needs
  Renderer.prototype.liveStep = function (frame, dt, G, T, vc, vr, vis, wet, rain, ld) {
    const night = !!T.night, cars = frame.cars || [];
    // (version 21) the rain lights: on in the wet, flashing (each car's on its own beat)
    this.rainLights = wet > 0.12 || rain > 0.15;
    this.flashT = performance.now() / 1000;
    if (cars.length) this.prepCars(cars);
    this.liftT = T.jump ? T : null;                  // (version 26, The Dam: cars in the air off the jump)
    // skid marks (and the smoke and dust thrown up) from the cars in view
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.replay || Math.abs(c.x - vc[0]) > vr + 6 || Math.abs(c.y - vc[1]) > vr + 6) continue;
      this.trackSkids(c, T);
    }
    // heavy rain: the standing water in view (and the rings of the drops landing in it)
    const pud = wet > 0.55 && !this.lite && !this.rainLite ? this.puddleStep(vis, Math.min(1, (wet - 0.55) / 0.35), rain, dt, vc, vr) : null;
    this.pudNow = pud;
    // dust and smoke; spray behind the cars on a wet track; the rain on the screen
    this.stepParticles(dt);
    if (wet > 0.08) this.sprayNow = this.sprayStep(cars, wet * (1 - 0.5 * ld), vc, vr, night);
    else { this.sprayNow = null; if (this.trails) this.trails = null; }
    const rainOn = this.rainOnNow = rain > 0.01 || this.rainP.length > 0;
    if (rainOn) this.rainStep(rain, wet, dt);
    const L = { upTo: 0, idx: LIVE_IDX, act: null, night: night };
    const E = this.pixi;
    if (LIVE_OFF || this.liveOff || !this.pixiWant || !E || !E.liveCan || this.lite) return L;
    const can = E.liveCan(T);
    if (!can) return L;
    const W = this.world;
    const act = L.act = {
      dry: wet > 0.03 && ld > 0.05, pud: !!pud, skid: this.skids.length > 0, posts: night,
      damLive: !!(G.dam && G.dam.water && W && W.flood > 0.01), cars: cars.length > 0, damOver: !!G.dam,
      over: !!(G.over && G.over.length), spray: !!this.sprayNow, parts: this.parts.length > 0,
      gantry: this.gantryIn(G, T, vc, vr), vig: night && !this.lite, rain: rainOn
    };
    let up = 0;
    while (up < LIVE.length && !(act[LIVE[up]] && (LIVE_NO[LIVE[up]] || (LIVE[up] === 'dry' && !can.dry)))) up++;
    L.upTo = up;
    if (up > LIVE_IDX.dry && act.dry) L.dry = { a: Math.min(1, wet * 4), ld: ld, col: mixHex(G.pal.asphalt, '#62666d', 0.2) };
    if (up > LIVE_IDX.pud && pud) L.pud = pud;
    if (up > LIVE_IDX.skid && act.skid) L.skids = { list: this.skids, cut: this.skidCut };
    if (up > LIVE_IDX.posts && night) {
      const P = [];
      for (const ch of vis) { if (!ch.lamps) continue; for (let v = 0; v < ch.lamps.length; v++) P.push(ch.lamps[v][0], ch.lamps[v][1]); }
      L.posts = P;
    }
    if (up > LIVE_IDX.cars && cars.length) {
      // the cars in view as simple steps (carOps); at a bridge, those under it first, then the bridge, then the rest
      const BR = this.bridgeIn(G, vc, vr), lo = [], hi = [];
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (Math.abs(c.x - vc[0]) > vr + 6 || Math.abs(c.y - vc[1]) > vr + 6) continue;
        this.carOps(c, BR && this.lvOf(T, c) < 0 ? lo : hi);
      }
      L.lower = lo; L.upper = hi; L.bridge = !!BR;
    }
    if (up > LIVE_IDX.spray) L.spray = this.sprayNow;
    if (up > LIVE_IDX.parts) L.parts = this.parts;
    if (up > LIVE_IDX.vig && act.vig) L.vig = this.vigCanvas();
    if (up > LIVE_IDX.rain && rainOn) L.rainD = this.rainD;
    return L;
  };
  /* A car (with its glow, if it's yours or the one a replay follows) as simple drawing steps, for the new engine - the
     same pictures as drawMeGlow, drawFollowGlow and drawCar, placed the same: each step a picture (img) or a square of
     colour (rect), placed by (x, y), turned by a and sized by s, its rectangle (dx, dy, dw, dh) in its own metres; or a
     disc or a ring (radius r, lw wide) round (x, y); al: how strong. */
  Renderer.prototype.carOps = function (c, out) {
    if (c.me) {
      out.push({ k: 'disc', col: 'rgba(255,214,0,0.16)', x: c.x, y: c.y, r: 4.4, al: 1 });
      out.push({ k: 'ring', col: 'rgba(255,214,0,0.85)', x: c.x, y: c.y, r: 4.4, lw: 0.22, al: 1 });
    } else if (c.follow) {
      out.push({ k: 'disc', col: 'rgba(255,255,255,0.13)', x: c.x, y: c.y, r: 4.4, al: 1 });
      out.push({ k: 'ring', col: 'rgba(255,255,255,0.95)', x: c.x, y: c.y, r: 4.4, lw: 0.24, al: 1 });
    }
    const ga = c.replay ? 0.38 : c.ghost ? 0.42 : 1;
    const lift = this.liftT ? F1.jumpLift(this.liftT, c) : 0, s = lift > 0 ? 1 + 0.2 * lift : 1;
    const ca = Math.cos(c.a), sa = Math.sin(c.a);
    out.push({ k: 'img', img: carShadow(), x: c.x + 0.32 + lift * 3.2, y: c.y + 0.4 + lift * 4.2, a: c.a, s: 1,
      dx: -CAR_X0 - SH_PAD, dy: -CAR_HW - SH_PAD, dw: CAR_X0 + CAR_X1 + 2 * SH_PAD, dh: 2 * CAR_HW + 2 * SH_PAD, al: ga * 0.5 * (1 - 0.45 * lift) });
    const L = sprLevel(this.cam.z * this.dpr), tc = c.tyreC && F1.TYRES[c.tyreC] ? F1.TYRES[c.tyreC].col : null;
    const ty = tyreSprite(tc, L), turn = c.a + (c.delta || 0) * 1.6;
    for (let w = 0; w < 2; w++) {
      const lx = 1.55 * s, ly = (w ? 0.77 : -0.77) * s;
      out.push({ k: 'img', img: ty, x: c.x + ca * lx - sa * ly, y: c.y + sa * lx + ca * ly, a: turn, s: s, dx: -0.4, dy: -0.225, dw: 0.8, dh: 0.45, al: ga });
    }
    out.push({ k: 'img', img: carSprite(c.team, tc, c.drsOpen, L, tcamOf(c), c.dmg === true ? 2 : c.dmg | 0), x: c.x, y: c.y, a: c.a, s: s,
      dx: -CAR_X0, dy: -CAR_HW, dw: CAR_X0 + CAR_X1, dh: 2 * CAR_HW, al: ga });
    if (this.rainLights && !c.garage && ((this.flashT * 4 + (c.id || 0) * 0.37) % 1) < 0.55) {
      out.push({ k: 'img', img: rainGlow(), x: c.x, y: c.y, a: c.a, s: s, dx: -2.84 - 0.95, dy: -0.95, dw: 1.9, dh: 1.9, al: ga });
      out.push({ k: 'rect', col: '#ff3b30', x: c.x, y: c.y, a: c.a, s: s, dx: -2.9, dy: -0.1, dw: 0.12, dh: 0.2, al: ga });
    } else if (this.night) {
      out.push({ k: 'disc', col: 'rgba(255,40,40,0.28)', x: c.x - ca * 2.72 * s, y: c.y - sa * 2.72 * s, r: 0.75 * s, al: ga });
      out.push({ k: 'rect', col: '#ff3b30', x: c.x, y: c.y, a: c.a, s: s, dx: -2.8, dy: -0.14, dw: 0.16, dh: 0.28, al: ga });
    }
  };
  Renderer.prototype.drawMoving = function (frame, dt, G, T, vc, vr, wet, rain, ld) {
    const ctx = this.ctx, cam = this.cam, dpr = this.dpr, night = !!T.night;
    // (version 34, stage 3: the new engine draws what moves up to the first thing it can't - up - and this canvas that
    //  and the rest. Each picture's moves - the rain lights' beat, skid marks, dust, spray, rain - are in liveStep)
    const up = this.liveUp || 0;
    // cars (at a bridge: the cars underneath first, then the bridge, then everyone else)
    const cars = frame.cars, self = this;
    // (version 26, The Dam: water over the road while the floodgates are open - under the cars; cars in the air off the jump)
    if (G.dam && up <= LIVE_IDX.damLive) this.paintScene(ctx, G.dam, T, 'live');
    const drawOne = function (c) {
      if (Math.abs(c.x - vc[0]) > vr + 6 || Math.abs(c.y - vc[1]) > vr + 6) return;
      if (c.me) self.drawMeGlow(ctx, c);
      else if (c.follow) self.drawFollowGlow(ctx, c);              // (a replay following this car)
      ctx.globalAlpha = c.replay ? 0.38 : c.ghost ? 0.42 : 1;
      self.drawCar(ctx, c, c.team, c.delta || 0, c.drsOpen);
      ctx.globalAlpha = 1;
    };
    if (up <= LIVE_IDX.cars) {
      const BR = this.bridgeIn(G, vc, vr);
      if (BR) {
        for (let i = 0; i < cars.length; i++) if (this.lvOf(T, cars[i]) < 0) drawOne(cars[i]);
        this.drawBridge(ctx, BR, T);
        for (let i = 0; i < cars.length; i++) if (this.lvOf(T, cars[i]) >= 0) drawOne(cars[i]);
      } else {
        for (let i = 0; i < cars.length; i++) drawOne(cars[i]);
      }
    }

    // (version 26) the Dam: over the cars, the bridge's towers and railings, the tunnel's roof
    if (G.dam && up <= LIVE_IDX.damOver) this.paintScene(ctx, G.dam, T, 'over');
    // (version 29) Monaco's tunnel, Abu Dhabi's hotel bridge
    if (G.over && G.over.length && up <= LIVE_IDX.over) this.drawOverhead(ctx, G, T);
    // spray behind the cars on a wet track (over the cars behind: in heavy rain it hides them)
    if (this.sprayNow && up <= LIVE_IDX.spray) this.drawSpray(ctx, this.sprayNow);
    // particles
    if (up <= LIVE_IDX.parts) this.drawParticles(ctx);
    // start-light gantry over the cars
    if (up <= LIVE_IDX.gantry && this.gantryIn(G, T, vc, vr)) this.drawGantry(ctx, G.gantry, frame.lights || 0);

    // labels in screen space
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (night && !this.lite && up <= LIVE_IDX.vig) {
      // darker towards the edges of the screen: the light is where the cars are (painted once into a picture the
      // size of the screen: copying it is about three times quicker than working out the gradient every frame)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.vigCanvas(), 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // rain falling (and a greyer, darker picture when it pours)
    if (this.rainOnNow && up <= LIVE_IDX.rain) this.drawRain(ctx);
    const small = !!(window.TouchUI && window.TouchUI.L && window.TouchUI.L.phone);     // a phone: smaller name tags
    const tagged = frame.garage && frame.garage.length ? cars.concat(frame.garage.filter(function (c) { return c.me; })) : cars;
    // (version 27: in a pack the tags no longer pile up - nearest the camera first, and a tag that would cover one
    //  already shown is left out; yours always shows)
    const order = tagged.slice().sort(function (a, b) {
      if (a.me !== b.me) return a.me ? -1 : 1;
      return ((a.x - cam.x) * (a.x - cam.x) + (a.y - cam.y) * (a.y - cam.y)) - ((b.x - cam.x) * (b.x - cam.x) + (b.y - cam.y) * (b.y - cam.y));
    });
    const shown = [], tw = this.tagW || (this.tagW = new Map());
    const free = function (x0, y0, x1, y1) {
      for (let j = 0; j < shown.length; j++) { const r = shown[j]; if (x0 < r[2] && x1 > r[0] && y0 < r[3] && y1 > r[1]) return false; }
      shown.push([x0, y0, x1, y1]);
      return true;
    };
    for (let i = 0; i < order.length; i++) {
      const c = order[i];
      const sp = this.toScreen(c.x, c.y);
      if (sp[0] < -60 || sp[1] < -60 || sp[0] > this.w + 60 || sp[1] > this.h + 60) continue;
      if (c.me) {
        const y = sp[1] - 3.6 * cam.z - (small ? 10 : 14), hw = small ? 15 : 19;           // (as drawYouTag draws it)
        free(sp[0] - hw, y - (small ? 14 : 18), sp[0] + hw, y + (small ? 6 : 7));
        this.drawYouTag(ctx, sp[0], y, small);
      } else if (frame.labels) {
        const txt = c.label || c.code, key = txt + (small ? '|s' : '|n');
        let w = tw.get(key);
        if (w === undefined) {
          ctx.save(); ctx.font = '700 ' + (small ? 9 : 11) + 'px "Titillium Web", system-ui, sans-serif'; w = textW(ctx, txt) + (small ? 10 : 14); ctx.restore();
          if (tw.size > 300) tw.clear();
          tw.set(key, w);
        }
        const y = sp[1] - 3.2 * cam.z - (small ? 6 : 8), hh = (small ? 13 : 16) / 2;
        if (free(sp[0] - w / 2 - 1, y - hh - 1, sp[0] + w / 2 + 1, y + hh + 1)) this.drawLabel(ctx, sp[0], y, c, small);
      }
    }
  };

  // ------------------------------------------------------------- stored tiles
  /* Stored tiles: how the ground is drawn when the graphics chip draws the page. Everything on the ground that never
     moves (grass, gravel, trees and buildings, the track and everything painted on it, the pit lane and its buildings)
     is painted once into square pictures fixed to the ground ("tiles", 512 pixels across). Each picture then just lays
     down the few dozen tiles in view, turned and sized with the camera, instead of drawing several hundred shapes: the
     graphics chip has far less to do. On a wet track a second, soaked picture of each tile is laid over the dry one, as
     much as the track is wet.
     Each tile is painted about as sharp as the screen shows it with the car standing still; the camera zooms out at
     speed, to about 70 %, and the same tiles serve all the way. (Shrunk further, a picture starts to shimmer: the tile
     is then also kept at 71 % or 50 % of the pixels across, made from the sharp one.) Tiles are painted ahead of the
     camera, one a picture, as far as it can see zoomed right out; ones not used for a while are let go when they take
     too much memory. Neighbouring tiles overlap by a pixel or two (they are laid down a little bigger than their
     square), so no seams show. */
  // (memory: up to 192 MB of tiles on a computer, 64 MB on a phone or tablet, or more if the screen needs it; never more
  // than 1 GB, or 320 MB on a phone or tablet, where the browser allows only so much for pictures)
  const TILE_PX = [512, 362, 256], TILE_PAD = 8;
  const NEAR_LVL = [[0, 1, 2], [1, 0, 2], [2, 1, 0]];      // (version 31: the levels to lay a tile down from, nearest first)
  const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const TILE_MB = COARSE ? 64 : 192, TILE_CAP_MB = COARSE ? 320 : 1024;
  let tileEpoch = 0;                // (a web font finished loading: tiles with names on them are painted again)
  if (document.fonts) {
    document.fonts.addEventListener('loadingdone', function () { tileEpoch++; });
    if (document.fonts.ready) document.fonts.ready.then(function () { tileEpoch++; });
  }

  function Tiles(R, G, T, K, key) {
    this.R = R; this.G = G; this.T = T; this.key = key;
    this.K = K; this.TS = TILE_PX[0] / K;            // pixels a metre in the sharp tiles; a tile's size in metres
    this.map = new Map();
    this.bytes = 0; this.n = 0; this.lvl = -1; this.epoch = tileEpoch;
    this.pool = [[], [], []];                        // canvases let go, to use again
    this.vis = [];
    this.wetMode = false; this.dryFor = 0;
    this.stat = { painted: 0, made: 0, paintMs: 0, missed: 0, frames: 0, tiled: 0 };
  }
  /* A tile keeps up to six pictures: the dry ground and the wet ground (v = 0, 1), each sharp and, if needed, at 71 %
     and 50 % of the pixels (l = 0, 1, 2). c[v * 3 + l]; u: the picture each was last used in. And on a damp track a
     seventh, c[6]: the dry and the wet picture blended as much as the track is wet (mw), at level ml (see blend). */
  Tiles.prototype.get = function (ix, iy, make) {
    const k = (ix + 32768) * 65536 + (iy + 32768);
    let t = this.map.get(k);
    if (!t && make) { t = { ix: ix, iy: iy, k: k, c: [null, null, null, null, null, null, null], u: [0, 0, 0, 0, 0, 0, 0], mw: -1, ml: -1 }; this.map.set(k, t); }
    return t;
  };
  Tiles.prototype.canvas = function (l) {
    const cv = this.pool[l].pop() || document.createElement('canvas');
    if (!cv.width || cv.width !== TILE_PX[l] + 2 * TILE_PAD) cv.width = cv.height = TILE_PX[l] + 2 * TILE_PAD;
    const g = cv.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    return cv;
  };
  /* The sharp picture of tile t, painted: the dry ground (v 0), or the ground soaked (v 1: the grass, gravel and
     buildings darker under the rain's tint, the tarmac at its darkest). */
  Tiles.prototype.paint = function (t, v) {
    const t0 = performance.now(), TS = this.TS, K = this.K, cv = this.canvas(0), g = cv.getContext('2d');
    const x0 = t.ix * TS, y0 = t.iy * TS, m = TILE_PAD / K;
    g.save();
    g.setTransform(K, 0, 0, K, TILE_PAD - x0 * K, TILE_PAD - y0 * K);
    this.R.paintTile(g, this.G, this.T, x0 - m, y0 - m, x0 + TS + m, y0 + TS + m, v === 1);
    g.restore();
    this.warm(cv);
    t.c[v * 3] = cv; t.u[v * 3] = this.n;
    this.bytes += cv.width * cv.height * 4;
    this.stat.painted++; this.stat.paintMs += performance.now() - t0;
  };
  /* A smaller picture (level l) of tile t, made from its sharp one. false: there is no sharp one. */
  Tiles.prototype.derive = function (t, l, v) {
    const src = t.c[v * 3];
    if (!src) return false;
    const f = TILE_PX[l] / TILE_PX[0], cv = this.canvas(l), g = cv.getContext('2d');
    g.clearRect(0, 0, cv.width, cv.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    // the same ground: the sharp picture's corner lands TILE_PAD * (1 - f) pixels in
    const o = TILE_PAD * (1 - f);
    g.drawImage(src, o, o, src.width * f, src.height * f);
    this.warm(cv);
    t.c[v * 3 + l] = cv; t.u[v * 3 + l] = this.n;
    this.bytes += cv.width * cv.height * 4;
    this.stat.made++;
    return true;
  };
  /* Have a tile's picture turned into pixels now, while it is being painted ahead: one pixel of it copied into a small
     canvas of our own. (The browser otherwise keeps only the drawing commands and turns them into pixels the first
     time the tile is put on the screen: then several new tiles coming into view at once, as the camera turns in a
     corner, made that picture late, a jolt.) */
  Tiles.prototype.warm = function (cv) { warmPicture(cv); };
  /* Make sure tile t has its picture (level l, dry or wet). quick: only if it can be made from a sharp one. */
  Tiles.prototype.ready = function (t, l, v, quick) {
    if (t.c[v * 3 + l]) return true;
    if (l > 0 && this.derive(t, l, v)) return true;
    if (quick) return false;
    this.paint(t, v);
    if (l > 0) this.derive(t, l, v);
    return true;
  };
  Tiles.prototype.free = function (t, i) {
    const cv = t.c[i], pl = i === 6 ? t.ml : i % 3;
    t.c[i] = null;
    if (i === 6) { t.mw = -1; t.ml = -1; }
    this.bytes -= cv.width * cv.height * 4;
    if (this.pool[pl].length < 8) this.pool[pl].push(cv); else cv.width = cv.height = 0;
    for (let q = 0; q < 7; q++) if (t.c[q]) return;
    this.map.delete(t.k);
  };
  Tiles.prototype.drop = function () {
    this.map.forEach(function (t) { for (let q = 0; q < 7; q++) if (t.c[q]) t.c[q].width = t.c[q].height = 0; });
    this.map.clear(); this.bytes = 0;
    this.pool.forEach(function (p) { p.forEach(function (cv) { cv.width = cv.height = 0; }); p.length = 0; });
  };
  /* Is tile (ix, iy) on the screen? (Its corners on the screen, against the screen's edges.) */
  Tiles.prototype.onScreen = function (ix, iy) {
    const R = this.R, c = R.cam, TS = this.TS, cs = Math.cos(c.rot), sn = Math.sin(c.rot);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let q = 0; q < 4; q++) {
      const dx = (ix + (q & 1)) * TS - c.x, dy = (iy + (q >> 1)) * TS - c.y;
      const sx = c.ax + (dx * cs - dy * sn) * c.z, sy = c.ay + (dx * sn + dy * cs) * c.z;
      if (sx < x0) x0 = sx; if (sx > x1) x1 = sx; if (sy < y0) y0 = sy; if (sy > y1) y1 = sy;
    }
    return x1 > -2 && x0 < R.w + 2 && y1 > -2 && y0 < R.h + 2;
  };
  /* Lay down the tiles in view. false: some are not painted yet (this picture is drawn the old way, and more tiles are
     painted for the next one). wet, rain: the weather. On a wet track the wet pictures are laid over the dry ones, as
     much as the track is wet (wet 0..1): exactly the old picture's darker tint and tarmac. While rain is coming or the
     track is wet, the wet pictures are painted ahead too; when it has been dry for a while they are let go. */
  /* Version 21: paint the tiles on the screen now (within budget ms) without laying any down - a new set getting ready
     in the background (see drawTiles). true: all of them are ready. */
  Tiles.prototype.prepare = function (wet, budget) {
    const R = this.R, s = R.cam.z * R.dpr, TS = this.TS, t0 = performance.now();
    if (this.epoch !== tileEpoch) { this.drop(); this.epoch = tileEpoch; }
    const wa = wet > 0.02 ? Math.min(1, wet) : 0, needDry = wa < 0.999, needWet = wa > 0;
    const ratio = function (l) { return s * TS / TILE_PX[l]; };
    let l = this.lvl < 0 ? 0 : this.lvl;
    while (l > 0 && ratio(l) > 1.1) l--;
    while (l < 2 && ratio(l) < 0.66) l++;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let q = 0; q < 4; q++) {
      const p = R.toWorld(q & 1 ? R.w : 0, q >> 1 ? R.h : 0);
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
    let all = true, made = 0;
    for (let ix = Math.floor(x0 / TS); ix <= Math.floor(x1 / TS); ix++) {
      for (let iy = Math.floor(y0 / TS); iy <= Math.floor(y1 / TS); iy++) {
        if (!this.onScreen(ix, iy)) continue;
        const t = this.get(ix, iy, true);
        if ((!needDry || t.c[l]) && (!needWet || t.c[3 + l])) continue;
        // (version 31: and two pictures at most each time - see aheadIdle)
        if (made >= 2 || performance.now() - t0 > budget) { all = false; continue; }
        if (needDry && !t.c[l]) { this.ready(t, l, 0, false); made++; }
        if (needWet && !t.c[3 + l] && made < 2) { this.ready(t, l, 1, false); made++; }
        if ((needDry && !t.c[l]) || (needWet && !t.c[3 + l])) all = false;
      }
    }
    this.n++;
    return all;
  };
  Tiles.prototype.draw = function (ctx, wet, rain, paintMs) {
    // ('hold': these tiles are only standing in while a new set is painted - keep the copies in use, no smaller or
    // sharper ones made for the moment)
    const hold = paintMs === 'hold';
    if (hold) paintMs = undefined;
    const R = this.R, cam = R.cam, s = cam.z * R.dpr, TS = this.TS, t0 = performance.now();
    if (this.epoch !== tileEpoch) { this.drop(); this.epoch = tileEpoch; }
    const n = ++this.n;
    this.stat.frames++;
    const wa = wet > 0.02 ? Math.min(1, wet) : 0, needDry = wa < 0.999, needWet = wa > 0;
    if (wa > 0 || rain > 0.01 || wet > 0.005) { this.wetMode = true; this.dryFor = 0; }
    else if (this.wetMode && ++this.dryFor > 600) { this.wetMode = false; this.dropWet(); }
    // how sharp: the copy whose pixels come closest to the screen's, without enlarging it much
    // (and not switching back and forth: a little room either way)
    const ratio = function (l) { return s * TS / TILE_PX[l]; };
    let l = this.lvl;
    if (l < 0) l = 0;
    if (!hold) {
      while (l > 0 && ratio(l) > 1.1) l--;
      while (l < 2 && ratio(l) < 0.66) l++;
    }
    this.lvl = l;
    if (!hold) { const I = R.idleSet || (R.idleSet = {}); I.tiles = this; I.l = l; }      // (version 30: what to paint between the pictures)
    // the tiles in view
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let q = 0; q < 4; q++) {
      const p = R.toWorld(q & 1 ? R.w : 0, q >> 1 ? R.h : 0);
      if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
    }
    const vis = this.vis;
    vis.length = 0;
    for (let ix = Math.floor(x0 / TS); ix <= Math.floor(x1 / TS); ix++) {
      for (let iy = Math.floor(y0 / TS); iy <= Math.floor(y1 / TS); iy++) if (this.onScreen(ix, iy)) vis.push(this.get(ix, iy, true));
    }
    // the ones still to paint (or to make smaller): a few at once if need be, otherwise this picture is drawn the old way
    // (and in the first picture, or if the camera has jumped somewhere else, all of them now: one longer picture rather
    // than several slow ones)
    const vc = R.toWorld(R.w / 2, R.h / 2), jumped = !this.lastC || Math.hypot(vc[0] - this.lastC[0], vc[1] - this.lastC[1]) > this.reach();
    this.lastC = vc;
    // (version 31) each tile is laid down from the level wanted (l) when its pictures are there, otherwise from the
    // nearest level that has them - for a moment a little softer or sharper - while the wanted ones are made, two a
    // picture at most (the smaller copies, from the sharp pictures). A tile with none at any level is painted now, as
    // before. Making every tile on the screen at once, more in the wet, was a burst of work for the graphics chip in one
    // picture: a late picture.
    const near = NEAR_LVL[l];
    const has = function (t, L) { return !((needDry && !t.c[L]) || (needWet && !t.c[3 + L])); };
    const pick = function (t) { for (let q = 0; q < 3; q++) if (has(t, near[q])) return near[q]; return -1; };
    let missing = 0, quick = 0;
    for (let i = 0; i < vis.length; i++) {
      const t = vis[i];
      if (!has(t, l) && quick < 2) {
        if (needDry && !t.c[l] && this.ready(t, l, 0, true)) quick++;
        if (needWet && !t.c[3 + l] && this.ready(t, l, 1, true)) quick++;
      }
      t.dl = pick(t);
      if (t.dl < 0) missing++;
    }
    if (missing && paintMs === 0) return false;      // (only what it has: version 21, see drawTiles)
    if (missing) {
      // (a tile takes the page very little time to paint but the graphics chip some: six at a time at most, within
      // 14 ms; version 21: while older tiles stand in, only paintMs each picture)
      const cap = paintMs ? paintMs : missing <= 4 || jumped ? Infinity : 14, most = paintMs ? Infinity : missing > 6 && !jumped ? 6 : Infinity;
      let done = 0;
      for (let i = 0; i < vis.length && missing; i++) {
        const t = vis[i];
        if (t.dl >= 0) continue;
        if (performance.now() - t0 > cap || done++ >= most) break;
        if (needDry) this.ready(t, l, 0, false);
        if (needWet) this.ready(t, l, 1, false);
        t.dl = pick(t);
        if (t.dl >= 0) missing--;
      }
      if (missing) { this.stat.missed++; return false; }
    }
    // lay them down, each a little bigger than its square (1.5 screen pixels each side): neighbours overlap, no seams
    ctx.save();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
    const e = 1.5 / s, SRC = this.src || (this.src = [[0, 0], [0, 0], [0, 0]]);
    for (let L = 0; L < 3; L++) { const K = TILE_PX[L] / TS; SRC[L][0] = TILE_PAD - e * K; SRC[L][1] = TILE_PX[L] + 2 * e * K; }
    const layDown = function (g, v) {
      for (let i = 0; i < vis.length; i++) {
        const t = vis[i], L = t.dl, sr = SRC[L];
        g.drawImage(t.c[v * 3 + L], sr[0], sr[0], sr[1], sr[1], t.ix * TS - e, t.iy * TS - e, TS + 2 * e, TS + 2 * e);
        t.u[v * 3 + L] = n; t.u[v * 3 + l] = n;
      }
    };
    if (needWet && needDry) {
      /* A partly wet track (version 18): each tile's dry and wet pictures blended into one, as much as the track is
         wet, and those laid down like the dry ones. (Up to version 17 the wet pictures went into a layer of their own
         the size of the screen, every picture, and that layer over the dry ones: the same look, but nearly twice the
         work for the graphics chip, so light rain made the game jerky. Laid straight over the dry ones, see-through,
         the overlaps between neighbouring tiles would get the wet tint twice: a grid of darker lines.) The blend is
         made again when the track's wetness has changed by a step (1/40), a few tiles a picture. (Version 31: two a
         picture, was six - and the same for a tile laid down from another level for the moment; a tile just come into
         view is still blended at once.) */
      const wq = Math.round(wa * 40) / 40;
      let made = 0, redo = 0;          // (three blends a picture at most: the tiles new in view first, then two redone)
      for (let i = 0; i < vis.length && made < 3; i++) { const t = vis[i]; if (!t.c[6]) { this.blend(t, t.dl, wq); made++; } }
      for (let i = 0; i < vis.length && made < 3 && redo < 2; i++) {
        const t = vis[i];
        if (t.c[6] && (t.ml !== t.dl || t.mw !== wq)) { this.blend(t, t.dl, wq); made++; redo++; }
      }
      for (let i = 0; i < vis.length; i++) {
        const t = vis[i];
        if (!t.c[6]) {
          // (version 31) not blended yet - many at once: the track has just turned damp, or new tiles took over - the
          // nearer of its two pictures for a moment (just damp: the dry one, the same to the eye), blended three a picture
          const L = t.dl, sr = SRC[L], v = wq < 0.5 ? 0 : 1;
          ctx.drawImage(t.c[v * 3 + L], sr[0], sr[0], sr[1], sr[1], t.ix * TS - e, t.iy * TS - e, TS + 2 * e, TS + 2 * e);
          t.u[L] = n; t.u[3 + L] = n;
          continue;
        }
        const L = t.ml, sr = SRC[L];
        ctx.drawImage(t.c[6], sr[0], sr[0], sr[1], sr[1], t.ix * TS - e, t.iy * TS - e, TS + 2 * e, TS + 2 * e);
        t.u[6] = n; t.u[L] = n; t.u[3 + L] = n; t.u[l] = n; t.u[3 + l] = n;
      }
    } else {
      if (needDry) layDown(ctx, 0);
      else if (needWet) layDown(ctx, 1);             // (soaked: the wet pictures alone, not see-through)
    }
    ctx.restore();
    this.stat.tiled++;
    // paint ahead (not the tiles standing in while new ones are painted: version 21)
    if (paintMs !== 0) this.ahead(l);
    if (this.bytes > this.limit()) this.evict();
    return true;
  };
  /* Paint the tiles the camera will need soon: around where it will be in half a second, as far as the screen reaches
     in any direction (it may turn) with the camera zoomed right out (it zooms out as the car speeds up, out of a
     corner), nearest first: one picture each time the screen is drawn (in the rain too: a tile's wet picture the next
     time; that keeps well ahead of the car). Each is turned into pixels as it is painted (see warm): one at a time keeps
     that work even. */
  Tiles.prototype.ahead = function (l) {
    const R = this.R, TS = this.TS, v = R.camV || [0, 0], t0 = performance.now(), wetToo = this.wetMode;
    // (behind the loading card: as many as fit in 30 ms each picture, so the race starts with them all ready)
    // (version 31: and four at most each picture - on a quick computer 30 ms painted thirty or more, a pile of work for the
    // graphics chip that could still be going on when the card had gone and the race was on the screen)
    const rush = !!R.tileRush, budget = rush ? 30 : F1.clamp((R.frameMs || 16) * 0.15, 3, 8), most = rush ? 4 : 1;
    const vc = R.toWorld(R.w / 2, R.h / 2);
    // (version 30) when the tiles further ahead are painted between the pictures (see aheadIdle), a picture paints one
    // itself only if it comes into view within a quarter of a second and is still missing: a tile takes a few ms to
    // paint (more since the scenery of versions 28 and 29), and painting it in the picture made that picture late
    const idle = R.idleOn && !rush;
    const vr = idle ? Math.hypot(R.w, R.h) / 2 / R.cam.z + Math.hypot(v[0], v[1]) * 0.25 : this.reach();
    const lead = idle ? 0.25 : 0.5;
    const px = vc[0] + v[0] * lead, py = vc[1] + v[1] * lead, rr = (vr + TS * 0.75) * (vr + TS * 0.75);
    const want = [];
    for (let ix = Math.floor((px - vr) / TS); ix <= Math.floor((px + vr) / TS); ix++) {
      for (let iy = Math.floor((py - vr) / TS); iy <= Math.floor((py + vr) / TS); iy++) {
        const dx = (ix + 0.5) * TS - px, dy = (iy + 0.5) * TS - py, d = dx * dx + dy * dy;
        if (d > rr) continue;
        const t = this.get(ix, iy, false);
        if (!t || !t.c[l] || (wetToo && !t.c[3 + l])) want.push([d, ix, iy]);
      }
    }
    if (!want.length) return;
    want.sort(function (a, b) { return a[0] - b[0]; });
    let done = 0;
    for (let i = 0; i < want.length; i++) {
      if (performance.now() - t0 > budget || done >= most) break;
      const t = this.get(want[i][1], want[i][2], true);
      if (!t.c[l]) { this.ready(t, l, 0, false); done++; }
      if (wetToo && !t.c[3 + l] && done < most) { this.ready(t, l, 1, false); done++; }
    }
  };
  /* Version 30: between the pictures (see Renderer.paintIdle) - the tiles the camera will need in the next second or so:
     round the way it is going, from where it is to where it will be in a second, as far as the screen reaches zoomed
     right out; the nearest to where it will be in a third of a second first. One after another while left() says there
     is time for one more (a tile's time from the ones painted before), the wet pictures too while rain is coming or the
     track is wet. */
  Tiles.prototype.aheadIdle = function (l, left) {
    const R = this.R, TS = this.TS, v = R.camV || [0, 0], wetToo = this.wetMode;
    const vc = R.toWorld(R.w / 2, R.h / 2), vr = this.reach() + TS * 0.75;
    const ax = vc[0], ay = vc[1], ex = v[0], ey = v[1], ee = ex * ex + ey * ey || 1;
    const qx = ax + ex * 0.33, qy = ay + ey * 0.33;
    const x0 = Math.min(ax, ax + ex) - vr, x1 = Math.max(ax, ax + ex) + vr, y0 = Math.min(ay, ay + ey) - vr, y1 = Math.max(ay, ay + ey) + vr;
    const want = [];
    for (let ix = Math.floor(x0 / TS); ix <= Math.floor(x1 / TS); ix++) {
      for (let iy = Math.floor(y0 / TS); iy <= Math.floor(y1 / TS); iy++) {
        const cx = (ix + 0.5) * TS, cy = (iy + 0.5) * TS;
        let u = ((cx - ax) * ex + (cy - ay) * ey) / ee;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const dx = cx - (ax + ex * u), dy = cy - (ay + ey * u);
        if (dx * dx + dy * dy > vr * vr) continue;
        const t = this.get(ix, iy, false);
        if (!t || !t.c[l] || (wetToo && !t.c[3 + l])) want.push([(cx - qx) * (cx - qx) + (cy - qy) * (cy - qy), ix, iy]);
      }
    }
    if (!want.length) return;
    want.sort(function (a, b) { return a[0] - b[0]; });
    const one = this.stat.painted ? this.stat.paintMs / this.stat.painted : 6;
    // (version 31) one picture each time at most (a tile's dry or its wet one). A tile takes the page under a
    // millisecond on a quick computer, but the graphics chip about as much work as a whole picture of the race (the
    // textures): painting all that fitted in the page's spare time gave the chip several at once - a late picture, felt
    // as judder (the tiles ahead are wanted all the time while driving), worse in the rain (dry and wet ones) and at
    // the start. One a picture is 60 to 144 a second, many times what driving needs.
    for (let i = 0; i < want.length; i++) {
      const t = this.get(want[i][1], want[i][2], true);
      if (left() < one + 1) break;
      if (!t.c[l]) this.ready(t, l, 0, false);
      else if (wetToo && !t.c[3 + l]) this.ready(t, l, 1, false);
      else continue;
      this.stat.idle = (this.stat.idle || 0) + 1;
      break;
    }
    if (this.bytes > this.limit()) this.evict();
  };
  /* Tile t's dry and wet pictures (level l, both there) blended into one: the wet one over the dry one as much as the
     track is wet (w). */
  Tiles.prototype.blend = function (t, l, w) {
    let cv = t.c[6];
    if (cv && t.ml !== l) { this.free(t, 6); cv = null; }
    if (!cv) { cv = this.canvas(l); this.bytes += cv.width * cv.height * 4; }
    const g = cv.getContext('2d');
    g.globalCompositeOperation = 'copy';
    g.drawImage(t.c[l], 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = w;
    g.drawImage(t.c[3 + l], 0, 0);
    g.globalAlpha = 1;
    t.c[6] = cv; t.ml = l; t.mw = w; t.u[6] = this.n;
    this.stat.blended = (this.stat.blended || 0) + 1;
  };
  /* Too much memory: let go of the pictures used longest ago (never ones in this picture). */
  Tiles.prototype.evict = function () {
    const n = this.n, all = [];
    this.map.forEach(function (t) { for (let q = 0; q < 7; q++) if (t.c[q] && t.u[q] < n) all.push([t.u[q], q, t]); });
    all.sort(function (a, b) { return a[0] - b[0]; });
    for (let i = 0; i < all.length && this.bytes > this.limit() * 0.8; i++) this.free(all[i][2], all[i][1]);
  };
  /* Dry for a while: the wet pictures are let go. */
  Tiles.prototype.dropWet = function () {
    const self = this, list = [];
    this.map.forEach(function (t) { for (let q = 3; q < 7; q++) if (t.c[q]) list.push([t, q]); });
    for (let i = 0; i < list.length; i++) self.free(list[i][0], list[i][1]);
  };
  /* How far from the middle of the screen the camera can see, in metres, when zoomed right out (at top speed). */
  Tiles.prototype.reach = function () {
    const R = this.R;
    return Math.hypot(R.w, R.h) / 2 / (0.7 * (R.camBase || R.cam.z));
  };
  /* The memory the tiles may use: 192 MB (64 on a phone), or more if the screen needs it (about twice the tiles
     around the camera when zoomed right out, so the ones painted ahead are never let go before they are used); three
     times that while the wet pictures are kept too (dry, wet and, on a damp track, the two blended). At most 1 GB
     (320 MB on a phone or tablet). */
  Tiles.prototype.limit = function () {
    const r = this.reach() + this.TS * 0.75, n = Math.PI * r * r / (this.TS * this.TS) * 1.3;
    return Math.min(TILE_CAP_MB * 1048576, Math.max(TILE_MB * 1048576, 2 * n * Math.pow(TILE_PX[0] + 2 * TILE_PAD, 2) * 4) * (this.wetMode ? 3 : 1));
  };

  /* Version 30: after each picture (main.js) - the tiles ahead are painted in the time to spare before the next
     picture: when the browser says how much there is (requestIdleCallback), or else right after the picture, within
     what is left of the screen's beat (2 ms kept back). Only while the last picture was laid down from the tiles. */
  Renderer.prototype.afterFrame = function (t0, beatMs) {
    this.idleOn = true;
    this.frameT0 = t0; this.beatMs = beatMs > 3 && beatMs < 40 ? beatMs : 1000 / 60;
    if (this.idleAsked || !this.tileFrame || !this.idleSet) return;
    this.idleAsked = true;
    const self = this;
    if (window.requestIdleCallback) {
      if (!this.idleCb) this.idleCb = function (dl) { self.idleAsked = false; self.paintIdle(function () { return dl.timeRemaining(); }); };
      window.requestIdleCallback(this.idleCb, { timeout: 250 });
    } else {
      if (!this.idleCh) {
        this.idleCh = new MessageChannel();
        this.idleCh.port1.onmessage = function () {
          self.idleAsked = false;
          const end = self.frameT0 + self.beatMs - 2;
          self.paintIdle(function () { return end - performance.now(); });
        };
      }
      this.idleCh.port2.postMessage(0);
    }
  };
  Renderer.prototype.paintIdle = function (left) {
    const S = this.idleSet;
    if (!S || !this.tileFrame || !this.tilesOn) return;
    const G = this.tracks[S.tiles.T.id];
    if (!G || G.tiles !== S.tiles) return;            // (that track, or those tiles, let go since)
    try { S.tiles.aheadIdle(S.l, left); } catch (err) { console.error(err); }
  };

  /* Lay down the ground from the stored tiles (made the first time they are needed). false: not ready this time. */
  Renderer.prototype.drawTiles = function (ctx, G, T, wet, rain) {
    // how sharp: about the screen's own pixels a metre with the camera at rest (from 97 % to 106 % of them, in steps of
    // 9 %, so a slightly different window size uses the same tiles). The camera zooms out to 70 % at speed, and the
    // tiles are shown from 100 % down to about 68 % of their size: one copy covers it all, so they never have to switch
    // to smaller copies while driving (which would mean making many at once).
    const smax = (this.camBase || this.cam.z) * this.dpr;
    const K = Math.pow(2, Math.floor(8 * Math.log2(smax / 0.97) + 1e-9) / 8);
    const key = K + (this.lite ? 'L' : '');
    // (version 21) a new sharpness (the camera distance changed - C - or the window's size): the tiles in use carry on
    // (laid down a little bigger or smaller, and painted on as usual) while the new ones are painted in the background,
    // a few each picture; they take over once every tile on the screen is ready. Up to version 20 all the tiles were
    // thrown away at once and a whole screen of new ones painted in one picture: the jolt from far to close.
    if (!G.tiles) G.tiles = new Tiles(this, G, T, K, key);
    else if (G.tiles.key === key) { if (G.tilesNext) { G.tilesNext.drop(); G.tilesNext = null; } }
    else if (!G.tilesNext || G.tilesNext.key !== key) { if (G.tilesNext) G.tilesNext.drop(); G.tilesNext = new Tiles(this, G, T, K, key); }
    try {
      if (G.tilesNext && G.tilesNext.prepare(wet || 0, 4)) { G.tiles.drop(); G.tiles = G.tilesNext; G.tilesNext = null; }
      return G.tiles.draw(ctx, wet || 0, rain || 0, G.tilesNext ? 'hold' : undefined);
    } catch (err) {
      // (something went wrong: back to drawing the old way)
      console.error(err);
      this.tilesBroken = true;
      return false;
    }
  };
  /* One tile's square of ground (x0..x1, y0..y1 in metres), painted into g (already turned into metres): the same
     things in the same order as on the screen, the ones that reach into the square. */
  Renderer.prototype.paintTile = function (g, G, T, x0, y0, x1, y1, wet) {
    g.fillStyle = !this.lite && G.floorTex || (T.street ? G.pal.city : G.pal.forest);      // (version 28: with texture)
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.lineJoin = 'round'; g.lineCap = 'round';     // (as on the screen: the grandstands' corners are rounded)
    // trees and buildings stand in the 100 m square of their middle: the squares around, too (a tree or a building
    // in the next square may reach in)
    const SC = buildScene(G, Math.floor((x0 - 20) / 100), Math.floor((x1 + 20) / 100), Math.floor((y0 - 20) / 100), Math.floor((y1 + 20) / 100), !!T.night, this.lite ? 'low' : 'rich');
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2;
    const cull = function (x, y, r) { return Math.abs(x - cx) < hx + r && Math.abs(y - cy) < hy + r; };
    const vis = G.chunks.filter(function (ch) { return cull(ch.cx, ch.cy, ch.r); });
    const merged = {};
    const merge = function (key) {
      let p = merged[key];
      if (!p) { p = new Path2D(); for (const ch of vis) p.addPath(ch[key]); merged[key] = p; }
      return p;
    };
    const stripes = function () {
      const p = new Path2D();
      for (let x = Math.floor(x0 / 24) * 24; x < x1; x += 24) p.rect(x, y0, 12, y1 - y0);
      return p;
    };
    this.paintGround(g, G, T, { SC: SC, vis: vis, merge: merge, stripes: stripes, cull: cull, tile: true, detail: this.lite ? 'low' : 'rich', wet: wet ? 1 : 0, ld: 0, rain: 0, dt: 0 });
  };
  Renderer.prototype.tileStats = function (T) {
    const G = T ? this.tracks[T.id] : null, TL = G && G.tiles;
    if (!TL) return null;
    return { K: TL.K, TS: TL.TS, lvl: TL.lvl, tiles: TL.map.size, vis: TL.vis.length, mb: TL.bytes / 1048576, wet: TL.wetMode, stat: TL.stat };
  };

  /* Spray: the fine mist a car throws up hangs in the air where the car has been and fades within half a second. It is
     drawn as a smooth veil along the car's path: soft, see-through shapes laid closely one after another (so no
     separate puffs show), two narrow ones off the rear wheels that merge right behind the car, widening and fading
     further back, with faint streaks the way the car is going. Thickest a few metres behind the car; longer and
     denser at speed and in heavy rain, so a line of cars leaves a haze. Drawn over the cars: it hides the car behind. */
  Renderer.prototype.veilSprites = function () {
    if (this.veil) return this.veil;
    const mk = function (streaks) {
      const W = 96, H = 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const g = cv.getContext('2d');
      // a soft oval: full in the middle, fading smoothly to nothing at the edges
      g.save(); g.translate(W / 2, H / 2); g.scale(1, H / W);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, W / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.78)'); gr.addColorStop(0.62, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(-W / 2, -W / 2, W, W);
      g.restore();
      if (streaks) {
        // thin lines along the length, kept only inside the oval
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = 'source-atop';
        let seed = 5; const rnd = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
        for (let k = 0; k < 16; k++) { g.fillStyle = 'rgba(255,255,255,' + (0.4 + rnd() * 0.6).toFixed(2) + ')'; g.fillRect(rnd() * W * 0.3, 6 + rnd() * (H - 12), W * (0.4 + rnd() * 0.6), 1 + rnd() * 1.2); }
      }
      return cv;
    };
    this.veil = { soft: mk(false), streak: mk(true) };
    // the soft veil with its streaks on top, as one picture (one picture to draw for each piece of spray, not two)
    const cw = Math.round(96 * 1.4), cb = document.createElement('canvas');
    cb.width = cw; cb.height = 64;
    const gb = cb.getContext('2d');
    gb.drawImage(this.veil.soft, (cw - 96) / 2, 0, 96, 64);
    gb.globalAlpha = 0.6; gb.drawImage(this.veil.streak, 0, 64 * 0.08, cw, 64 * 0.84);
    this.veil.combo = cb;
    return this.veil;
  };
  // (version 34, stage 3: the pieces of spray worked out first - each [picture (0 the soft veil, 1 with streaks), x, y,
  //  cos, sin of its turn, its rectangle dx, dy, dw, dh, strength] - then drawn: here, or by the new engine)
  Renderer.prototype.sprayStep = function (cars, wet, vc, vr, night) {
    const now = performance.now() / 1000, LIFE = 0.4, TR = this.trails || (this.trails = {}), seen = {};
    const lite = this.lite || this.rainLite, step = lite ? 2.6 : 1.3;
    const Q = this.sprayQ || (this.sprayQ = []);
    Q.length = 0;
    const tint = night ? 0.72 : 1;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.ghost || c.replay || c.garage) continue;
      seen[c.id] = 1;
      let tr = TR[c.id];
      if (!tr) tr = TR[c.id] = [];
      const last = tr[tr.length - 1];
      if (last && Math.hypot(c.x - last.x, c.y - last.y) > 25) tr.length = 0;          // (put back on the track)
      if (!tr.length || Math.hypot(c.x - tr[tr.length - 1].x, c.y - tr[tr.length - 1].y) > 1.0) tr.push({ x: c.x, y: c.y, t: now });
      while (tr.length && now - tr[0].t > LIFE) tr.shift();
      if (Math.abs(c.x - vc[0]) > vr + 70 || Math.abs(c.y - vc[1]) > vr + 70) continue;
      const sp = Math.hypot(c.vx || 0, c.vy || 0), k = Math.min(1, Math.max(0, (sp - 12) / 50)) * wet;
      if (k < 0.04) continue;
      const ca = Math.cos(c.a), sa = Math.sin(c.a), rx = c.x - ca * 2.4, ry = c.y - sa * 2.4;
      // the path behind the car, newest first, from the rear wheels back
      const pts = [[rx, ry, 0]];
      for (let q = tr.length - 1; q >= 0; q--) {
        const p = tr[q];
        if ((p.x - c.x) * ca + (p.y - c.y) * sa > -2.9) continue;
        pts.push([p.x, p.y, now - p.t]);
      }
      if (pts.length < 2) continue;
      let total = 0;
      for (let q = 1; q < pts.length; q++) total += Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]);
      if (total < 2) continue;
      const len = total, strength = (0.5 + 0.5 * wet) * k * tint;
      // walk along the path laying the veil down every `step` metres
      let q = 1, segL = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), at = 0;
      for (let dist = 0.4; dist < len; dist += step) {
        while (q < pts.length - 1 && at + segL < dist) { at += segL; q++; segL = Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][1] - pts[q - 1][1]); }
        const f = segL > 0 ? (dist - at) / segL : 0;
        const x = pts[q - 1][0] + (pts[q][0] - pts[q - 1][0]) * f, y = pts[q - 1][1] + (pts[q][1] - pts[q - 1][1]) * f;
        const dir = Math.atan2(pts[q - 1][1] - pts[q][1], pts[q - 1][0] - pts[q][0]), cs = Math.cos(dir), sn = Math.sin(dir);
        const u = dist / len;                                   // 0 right behind the car .. 1 the far end
        // thick just behind the car, then thinning out; wider further back
        const a = strength * Math.min(1, u * 6 + 0.25) * Math.pow(1 - u, 1.25) * (lite ? 0.48 : 0.32);
        const wid = 1.3 + 4.8 * Math.pow(u, 0.7) * (0.7 + 0.5 * k), lng = step * 2.6 + 1.5 * u;
        if (dist < 5 && !lite) {
          // first metres: two narrow trails straight off the rear wheels, coming together
          const sep = 0.8 * (1 - dist / 5);
          Q.push(0, x, y, cs, sn, -lng / 2, -sep - 0.5, lng, 1.0, a * 0.9, 0, x, y, cs, sn, -lng / 2, sep - 0.5, lng, 1.0, a * 0.9);
        }
        if (lite) Q.push(0, x, y, cs, sn, -lng / 2, -wid / 2, lng, wid, a);
        else Q.push(1, x, y, cs, sn, -lng * 0.7, -wid / 2, lng * 1.4, wid, a);
      }
    }
    for (const id in TR) if (!seen[id]) delete TR[id];
    return Q;
  };
  Renderer.prototype.drawSpray = function (ctx, Q) {
    const V = this.veilSprites(), M = ctx.getTransform();      // (each piece is placed from this directly: no saving and restoring)
    for (let i = 0; i < Q.length; i += 10) {
      const x = Q[i + 1], y = Q[i + 2], cs = Q[i + 3], sn = Q[i + 4];
      ctx.setTransform(M.a * cs + M.c * sn, M.b * cs + M.d * sn, M.c * cs - M.a * sn, M.d * cs - M.b * sn, M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f);
      ctx.globalAlpha = Q[i + 9];
      ctx.drawImage(Q[i] ? V.combo : V.soft, Q[i + 5], Q[i + 6], Q[i + 7], Q[i + 8]);
    }
    ctx.setTransform(M);
    ctx.globalAlpha = 1;
  };

  /* The dry line coming through after rain: two tyre tracks (a car's wheels are about 1.6 m apart) with ragged,
     broken edges, widening and joining into one dry line as the track dries (ld 0..1). Each track is a few thin
     strands broken up in different places, so the patches are irregular. Made the first time it is needed. */
  Renderer.prototype.drawDryLine = function (ctx, TT, vis, COL, a, ld) {
    const OFFS = [-1.1, -0.82, -0.55, 0.55, 0.82, 1.1, 0];
    const build = function (ch, d0) {
      const p = new Path2D(), N = TT.n;
      for (let k = ch.c0; k <= ch.c1; k++) {
        const i = k % N, nx = -Math.sin(TT.hd[i]), ny = Math.cos(TT.hd[i]);
        // cars don't all drive the exact same line: it wanders a little
        const wob = 0.3 * Math.sin(k * 0.045) + 0.16 * Math.sin(k * 0.13 + 2.1) + 0.06 * Math.sin(k * 0.71 + d0 * 9);
        const d = d0 + wob;
        const x = TT.rlX[i] + nx * d, y = TT.rlY[i] + ny * d;
        if (k === ch.c0) p.moveTo(x, y); else p.lineTo(x, y);
      }
      return p;
    };
    // (the sections in view merged into one shape per strand, made again only when other sections come into view)
    const key = TT.id + '|' + this.visKey(vis);
    if (!this.dryC || this.dryC.key !== key) {
      const M = OFFS.map(function () { return new Path2D(); });
      for (const ch of vis) {
        if (!ch.dryP) ch.dryP = OFFS.map(function (d) { return build(ch, d); });
        for (let j = 0; j < OFFS.length; j++) M[j].addPath(ch.dryP[j]);
      }
      this.dryC = { key: key, P: M };
    }
    const P = this.dryC.P;
    const dry = mixHex(COL.asphalt, '#62666d', 0.2);
    ctx.save();
    ctx.lineCap = 'round'; ctx.strokeStyle = dry;
    // the middle between the wheels dries last
    if (ld > 0.45) {
      const f = (ld - 0.45) / 0.55;
      ctx.globalAlpha = a * f * 0.6;
      ctx.lineWidth = 0.6 + 1.8 * f;
      ctx.setLineDash([13, 3.5 * (1 - f), 6, 2.4 * (1 - f), 21, 4.2 * (1 - f), 9, 1.8 * (1 - f)]);
      ctx.stroke(P[6]);
    }
    const gap = Math.max(0.08, 1 - ld), w = 0.3 + 0.35 * ld;
    const DASH = [4.2, 3.1, 1.6, 1.9, 7.5, 4.4, 2.4, 1.2, 9.8, 2.7, 3.3, 5.1];
    const dash = DASH.map(function (v, q) { return q % 2 ? v * gap : v; });
    // [path, strength, dash offset]: the middle of each wheel track strongest, its edges fainter and more broken
    const strands = [[1, 0.75, 0], [4, 0.75, 6.1], [0, 0.35, 3.1], [2, 0.45, 9.4], [3, 0.45, 12.2], [5, 0.35, 1.7]];
    ctx.setLineDash(dash); ctx.lineWidth = w;
    for (const st of strands) {
      ctx.globalAlpha = a * st[1] * (0.75 + 0.25 * ld);
      ctx.lineDashOffset = st[2];
      ctx.stroke(P[st[0]]);
    }
    ctx.restore();
  };

  /* Standing water in heavy rain: soft-edged pools near the edges of the track, longer than they are wide, with
     no outline. In daylight they mirror the grey sky (a little lighter than the wet track, smooth); at night they
     are darker, like black glass. Rain drops landing on them make little rings. */
  Renderer.prototype.puddleSprite = function (v, night) {
    const cache = this.pudSpr || (this.pudSpr = {}), key = v + (night ? 'n' : 'd');
    if (cache[key]) return cache[key];
    const W = 160, H = 64, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    let seed = 31 + v * 977; const rnd = function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    // a chain of overlapping ovals along the length: one smooth, slightly uneven pool
    const blobs = [], n = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0.5;
      blobs.push({ x: W * (0.36 + 0.28 * t), y: H / 2 + (rnd() - 0.5) * 5, rx: W * (0.2 + rnd() * 0.06), ry: H * (0.26 + rnd() * 0.08) });
    }
    // soft edge: the same shape several times, each a little smaller, so the edge fades in
    for (let j = 0; j < 8; j++) {
      const sc = 1.08 - j * 0.04;
      g.fillStyle = night ? 'rgba(6,8,12,0.13)' : 'rgba(120,130,146,0.085)';
      g.beginPath();
      for (const b of blobs) { g.moveTo(b.x + b.rx * sc, b.y); g.ellipse(b.x, b.y, b.rx * sc, b.ry * sc, 0, 0, TAU); }
      g.fill();
    }
    // the reflection: a soft lighter band across the water
    g.globalCompositeOperation = 'source-atop';
    const gr = g.createLinearGradient(0, 0, W * 0.6, H);
    gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, night ? 'rgba(90,100,120,0.16)' : 'rgba(225,232,242,0.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    cache[key] = cv;
    return cv;
  };
  // (version 34, stage 3: the pools in view and the rings' moves worked out first, then drawn - here, or by the new
  //  engine: { list: the pools, a: how strong, rip: the rings })
  Renderer.prototype.puddleStep = function (vis, a, rain, dt, vc, vr) {
    const rip = this.ripples || (this.ripples = []), live = [];
    for (const ch of vis) {
      for (const p of ch.pudL) {
        if (Math.abs(p.x - vc[0]) > vr + 8 || Math.abs(p.y - vc[1]) > vr + 8) continue;
        live.push(p);
      }
    }
    // rain drops landing in them: small rings that spread and fade
    const st = Math.min(0.05, dt || 0);
    if (rain > 0.05 && live.length && st > 0) {
      let want = rain * live.length * 5 * st;
      while (want > 0 && rip.length < 300) {
        if (want >= 1 || Math.random() < want) {
          const p = live[Math.floor(Math.random() * live.length)], u = (Math.random() - 0.5) * 1.3 * p.l, v = (Math.random() - 0.5) * 0.9 * p.w;
          rip.push({ x: p.x + Math.cos(p.a) * u - Math.sin(p.a) * v, y: p.y + Math.sin(p.a) * u + Math.cos(p.a) * v, t: 0 });
        }
        want -= 1;
      }
    }
    let k = 0;
    for (let i = 0; i < rip.length; i++) {
      const r = rip[i]; r.t += st;
      if (r.t > 0.5) continue;
      rip[k++] = r;
    }
    rip.length = k;
    return { list: live, a: a, rip: rip };
  };
  Renderer.prototype.drawPuddles = function (ctx, P, night) {
    if (!P) return;
    const a = P.a, rip = P.rip;
    // (version 22: each pool placed from the transform worked out here, as the spray is - no saving and restoring)
    const M = ctx.getTransform(), ga = ctx.globalAlpha;
    ctx.globalAlpha = a;
    for (const p of P.list) {
      const cs = Math.cos(p.a), sn = Math.sin(p.a);
      ctx.setTransform(M.a * cs + M.c * sn, M.b * cs + M.d * sn, M.c * cs - M.a * sn, M.d * cs - M.b * sn, M.a * p.x + M.c * p.y + M.e, M.b * p.x + M.d * p.y + M.f);
      ctx.drawImage(this.puddleSprite(p.v, night), -p.l, -p.w, 2 * p.l, 2 * p.w);
    }
    ctx.setTransform(M);
    ctx.globalAlpha = ga;
    if (rip.length) {
      const path = new Path2D();
      for (let i = 0; i < rip.length; i++) {
        const r = rip[i], rad = 0.08 + r.t * 1.0;
        path.moveTo(r.x + rad, r.y); path.arc(r.x, r.y, rad, 0, TAU);
      }
      ctx.strokeStyle = night ? 'rgba(170,185,210,' + (0.2 * a).toFixed(3) + ')' : 'rgba(235,242,250,' + (0.26 * a).toFixed(3) + ')';
      ctx.lineWidth = 0.045; ctx.stroke(path);
    }
  };

  /* Rain on the screen, seen from above: faint, short flicks of falling drops, each a little different (length,
     angle, brightness, speed), with gusts swaying them now and then; little splash rings; and the picture a little
     darker and greyer the harder it rains (a light haze in a downpour). */
  // (version 34, stage 3: the drops' and splashes' moves worked out first, each picture, then drawn - here, or by the
  //  new engine (rainD: what it needs))
  Renderer.prototype.rainStep = function (rain, wet, dt) {
    const W = this.w, H = this.h, area = (W * H) / (1366 * 768), ph = Math.min(1.2, Math.max(0.6, H / 768));
    const now = performance.now() / 1000, mv = Math.min(dt, 0.05);
    const want = rain < 0.02 ? 0 : Math.round(area * (rain < 0.5 ? 50 + 320 * rain : 140 + 340 * rain) * (this.lite || this.rainLite ? 0.5 : 1));
    const P = this.rainP;
    // gusts: the angle sways slowly
    const ang = 0.3 + 0.08 * Math.sin(now * 0.7) + 0.04 * Math.sin(now * 2.3);
    const spawn = function (p, top) {
      p.da = (Math.random() - 0.5) * 0.12;                      // each drop a little different
      p.y = top ? -20 - Math.random() * H * 0.2 : Math.random() * H;
      p.x = Math.random() * (W + H * 0.4) - H * 0.4 * (top ? 0.5 : 0);
      p.v = (1100 + Math.random() * 900) * ph * (0.85 + 0.3 * rain);
      p.l = (3 + Math.random() * 6 + 5 * rain) * ph;            // short flicks
      p.c = Math.floor(Math.random() * 3);                       // brightness: three shades
      return p;
    };
    while (P.length < want) P.push(spawn({}, false));
    if (P.length > want) P.length = Math.max(want, P.length - Math.ceil(P.length * 0.04 + 1));     // eases off
    for (let i = 0; i < P.length; i++) {
      const p = P[i], dx = Math.sin(ang + p.da), dy = Math.cos(ang + p.da);
      p.x += dx * p.v * mv; p.y += dy * p.v * mv;
      if (p.y - p.l > H || p.x - p.l > W) spawn(p, true);
      p.dx = dx; p.dy = dy;                                       // (its flick drawn back along the way it came)
    }
    // splashes: little rings where drops land
    if (!this.lite && !this.rainLite) {
      const S = this.splash, life = 0.32;
      let add = rain * area * 110 * mv;
      while (add > 0) { if (add >= 1 || Math.random() < add) S.push({ x: Math.random() * W, y: Math.random() * H, t: now }); add -= 1; }
      let k = 0;
      for (let i = 0; i < S.length; i++) { const sp = S[i]; if ((now - sp.t) / life >= 1) continue; S[k++] = sp; }
      S.length = k;
    }
    // darker and a little greyer: in heavy rain a light haze hangs over everything (one wash over the screen)
    const shade = 0.05 * wet + 0.22 * Math.max(0, rain - 0.25) / 0.75, haze = Math.max(0, rain - 0.3) / 0.7;
    const hz = (Math.round(30 + 40 * haze) << 16) | (Math.round(38 + 40 * haze) << 8) | Math.round(50 + 40 * haze);
    this.rainD = { drops: P, rings: !this.lite && !this.rainLite ? this.splash : null, now: now, ph: ph, shade: shade, hz: hz, lw: rain > 0.55 ? 1.2 : 1 };
  };
  Renderer.prototype.drawRain = function (ctx) {
    const D = this.rainD;
    if (!D) return;
    const W = this.w, H = this.h;
    if (D.shade > 0.005) {
      ctx.fillStyle = 'rgba(' + ((D.hz >> 16) & 255) + ',' + ((D.hz >> 8) & 255) + ',' + (D.hz & 255) + ',' + D.shade.toFixed(3) + ')'; ctx.fillRect(0, 0, W, H);
    }
    const P = D.drops, paths = [new Path2D(), new Path2D(), new Path2D()];
    for (let i = 0; i < P.length; i++) {
      const p = P[i];
      paths[p.c].moveTo(p.x, p.y); paths[p.c].lineTo(p.x - p.dx * p.l, p.y - p.dy * p.l);
    }
    ctx.lineCap = 'butt';
    ctx.lineWidth = D.lw;
    const AL = [0.11, 0.2, 0.32];
    for (let q = 0; q < 3; q++) { ctx.strokeStyle = 'rgba(215,226,244,' + AL[q] + ')'; ctx.stroke(paths[q]); }
    // splashes (fading as they grow: three shades, one stroke each)
    if (D.rings) {
      const S = D.rings, life = 0.32, rings = [new Path2D(), new Path2D(), new Path2D()];
      for (let i = 0; i < S.length; i++) {
        const sp = S[i], f = (D.now - sp.t) / life;
        if (f >= 1) continue;
        const r = (0.8 + 4.2 * f) * D.ph, g = rings[f < 0.33 ? 0 : f < 0.66 ? 1 : 2];
        g.moveTo(sp.x + r, sp.y); g.arc(sp.x, sp.y, r, 0, TAU);
      }
      ctx.lineWidth = 0.9;
      for (let q = 0; q < 3; q++) { ctx.strokeStyle = 'rgba(215,228,245,' + (0.26 - q * 0.08).toFixed(2) + ')'; ctx.stroke(rings[q]); }
    }
  };

  /* The bridge deck: shadow on the road below, concrete sides, barriers, the road and its edge lines. */
  Renderer.prototype.drawBridge = function (ctx, B, T) {
    ctx.save();
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    ctx.strokeStyle = 'rgba(0,0,0,0.32)'; ctx.lineWidth = 2 * B.w + 3; ctx.stroke(B.shadow);
    ctx.strokeStyle = COL.bridgeSide; ctx.lineWidth = 2 * B.w + 3; ctx.stroke(B.road);
    ctx.strokeStyle = COL.armco; ctx.lineWidth = 2 * B.w + 1.6; ctx.stroke(B.road);
    ctx.strokeStyle = COL.barrier; ctx.lineWidth = 2 * B.w + 0.8; ctx.stroke(B.road);
    ctx.strokeStyle = COL.deck; ctx.lineWidth = 2 * B.w; ctx.stroke(B.road);
    ctx.strokeStyle = COL.asphalt; ctx.lineWidth = 2 * T.hw; ctx.stroke(B.road);
    ctx.strokeStyle = COL.line; ctx.lineWidth = 0.28; ctx.stroke(B.edges);
    ctx.restore();
  };

  /* The pit lane: the ground and the garages (floor), the cars in the garages and the roof over them, what is painted
     on the roof, the paddock behind, the pit exit light. */
  Renderer.prototype.drawPit = function (ctx, pit, T, frame) {
    this.drawPitFloor(ctx, pit);
    const inG = frame && frame.garage;
    if (inG && inG.length) {
      for (let i = 0; i < inG.length; i++) {
        const c = inG[i];
        if (c.me) this.drawMeGlow(ctx, c);
        else if (c.follow) this.drawFollowGlow(ctx, c);
        this.drawCar(ctx, c, c.team, c.delta || 0, false);
      }
      ctx.globalAlpha = 0.6; ctx.fillStyle = '#2a2d33'; ctx.fill(pit.roof); ctx.globalAlpha = 1;
    }
    this.drawPitTop(ctx, pit);
    this.drawPitPaddock(ctx, pit);
    this.drawPitLight(ctx, pit, frame);
  };
  /* The parts of the pit lane that never change (for the stored tiles). */
  Renderer.prototype.drawPitStatic = function (ctx, pit) {
    this.drawPitFloor(ctx, pit);
    this.drawPitTop(ctx, pit);
    this.drawPitPaddock(ctx, pit);
  };
  /* Stored tiles: the cars in the garages (parked, or rolling in or out). The tiles hold the garages as they look
     empty; around each of these cars the garage is painted again as the cars see it: its floor, then the car, then the
     see-through roof and what is painted on it, all kept inside the garage building (the car itself may stick out). */
  Renderer.prototype.drawGaragePatch = function (ctx, pit, inG, vc, vr) {
    const boxes = new Path2D(), list = [];
    for (let i = 0; i < inG.length; i++) {
      const c = inG[i];
      if (Math.abs(c.x - vc[0]) > vr + 8 || Math.abs(c.y - vc[1]) > vr + 8) continue;
      boxes.rect(c.x - 4.8, c.y - 4.8, 9.6, 9.6);         // (the car, its shadow and the yellow ring round your car)
      list.push(c);
    }
    if (!list.length) return;
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    ctx.save();
    ctx.clip(pit.building); ctx.clip(boxes);
    ctx.fillStyle = '#2a2d33'; ctx.fill(pit.building);
    for (let i = 0; i < pit.garages.length; i++) {
      const g = pit.garages[i];
      ctx.fillStyle = g.color; quadPath(ctx, g.front); ctx.fill();
      ctx.fillStyle = '#0d0e11'; quadPath(ctx, g.door); ctx.fill();
    }
    ctx.restore();
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.me) this.drawMeGlow(ctx, c);
      else if (c.follow) this.drawFollowGlow(ctx, c);
      this.drawCar(ctx, c, c.team, c.delta || 0, false);
    }
    ctx.save();
    ctx.clip(pit.building); ctx.clip(boxes);
    ctx.globalAlpha = 0.6; ctx.fillStyle = '#2a2d33'; ctx.fill(pit.roof); ctx.globalAlpha = 1;
    this.drawPitTop(ctx, pit);
    ctx.restore();
  };
  Renderer.prototype.drawPitFloor = function (ctx, pit) {
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    // ground
    ctx.fillStyle = '#4b5058'; ctx.fill(pit.ground);
    ctx.fillStyle = '#5e636b'; ctx.fill(pit.apron);
    ctx.fillStyle = '#3d4045'; ctx.fill(pit.road);
    // markings
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 0.22; ctx.stroke(pit.lines);
    ctx.setLineDash([2.2, 2.2]); ctx.lineWidth = 0.18; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke(pit.dash); ctx.setLineDash([]);
    for (let i = 0; i < pit.limit.length; i++) {
      const a = pit.limit[i][0], b = pit.limit[i][1];
      ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      ctx.setLineDash([0.9, 0.9]); ctx.strokeStyle = '#e10600'; ctx.lineWidth = 0.7; ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 0.3; ctx.stroke(pit.blend);
    for (let i = 0; i < pit.texts.length; i++) worldText(ctx, pit.texts[i]);
    // pit boxes
    for (let i = 0; i < pit.boxes.length; i++) {
      const b = pit.boxes[i];
      quadPath(ctx, b.outline); ctx.strokeStyle = b.color; ctx.lineWidth = 0.28; ctx.stroke();
      ctx.globalAlpha = 0.12; ctx.fillStyle = b.color; ctx.fill(); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      for (let k = 0; k < b.marks.length; k++) { quadPath(ctx, b.marks[k]); ctx.fill(); }
      ctx.fillStyle = '#ffd600'; quadPath(ctx, b.stop); ctx.fill();
    }
    // pit wall with the team stands
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#7d858c'; ctx.lineWidth = 0.9; ctx.stroke(pit.wall);
    ctx.strokeStyle = '#e8e8e8'; ctx.lineWidth = 0.5; ctx.stroke(pit.wall);
    ctx.lineCap = 'butt';
    for (let i = 0; i < pit.stands.length; i++) {
      const st = pit.stands[i];
      ctx.fillStyle = '#1b1d22'; quadPath(ctx, st.body); ctx.fill();
      ctx.fillStyle = st.color; quadPath(ctx, st.roof); ctx.fill();
    }
    // garages: shadow, floor, team fronts, open doors; the cars in the garages (and rolling in or out of them);
    // the roof over them, see-through so the parked cars still show; names, dividers
    ctx.save(); ctx.translate(0.7, 0.9); ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fill(pit.building); ctx.restore();
    ctx.fillStyle = '#2a2d33'; ctx.fill(pit.building);
    for (let i = 0; i < pit.garages.length; i++) {
      const g = pit.garages[i];
      ctx.fillStyle = g.color; quadPath(ctx, g.front); ctx.fill();
      ctx.fillStyle = '#0d0e11'; quadPath(ctx, g.door); ctx.fill();
    }
  };
  /* On the garage roof: its outline, the ribs, the team names, the walls between the garages. */
  Renderer.prototype.drawPitTop = function (ctx, pit) {
    ctx.strokeStyle = '#41464f'; ctx.lineWidth = 0.35; ctx.stroke(pit.building);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 0.25; ctx.stroke(pit.ribs);
    for (let i = 0; i < pit.garages.length; i++) {
      const g = pit.garages[i];
      ctx.font = '900 40px ' + FONT;
      const w40 = textW(ctx, g.name.t) / 40;
      g.name.size = Math.min(2.4, g.name.room / Math.max(0.1, w40));
      worldText(ctx, g.name);
    }
    ctx.strokeStyle = '#9aa1a8'; ctx.lineWidth = 0.3; ctx.stroke(pit.dividers);
  };
  /* The paddock behind the garages: motorhomes and trucks. */
  Renderer.prototype.drawPitPaddock = function (ctx, pit) {
    for (let i = 0; i < pit.paddock.length; i++) {
      const v = pit.paddock[i];
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.save(); ctx.translate(0.5, 0.6); quadPath(ctx, v.q); ctx.fill(); ctx.restore();
      if (v.kind === 'home') {
        ctx.fillStyle = '#e9ecef'; quadPath(ctx, v.q); ctx.fill();
        ctx.fillStyle = v.color; quadPath(ctx, v.roof); ctx.fill();
      } else {
        ctx.fillStyle = v.color; quadPath(ctx, v.q); ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.15; ctx.stroke();
        ctx.fillStyle = '#1d2026'; quadPath(ctx, v.cab); ctx.fill();
      }
    }
  };
  /* The pit exit light: red while the race start is under way, otherwise blinking green. */
  Renderer.prototype.drawPitLight = function (ctx, pit, frame) {
    const now = performance.now() / 1000;
    const L = pit.light, red = frame && frame.pitRed;
    ctx.save(); ctx.translate(L.p.x, L.p.y); ctx.rotate(L.a);
    ctx.fillStyle = '#111'; ctx.fillRect(-0.7, -0.45, 1.4, 0.9);
    ctx.fillStyle = red ? '#ff2a1f' : (Math.floor(now * 2) % 2 ? '#2bff6a' : '#19c94a');
    ctx.beginPath(); ctx.arc(0, 0, 0.32, 0, TAU); ctx.fill();
    ctx.restore();
  };

  /* Start-light gantry (drawn over the cars). */
  Renderer.prototype.drawGantry = function (ctx, g, lights) {
    ctx.save(); ctx.translate(0.9, 1.1); ctx.fillStyle = 'rgba(0,0,0,0.28)'; quadPath(ctx, g.beam); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#5a5f67';
    for (let i = 0; i < g.legs.length; i++) { quadPath(ctx, g.legs[i]); ctx.fill(); }
    ctx.fillStyle = '#23262b'; quadPath(ctx, g.beam); ctx.fill();
    ctx.strokeStyle = '#3a3e45'; ctx.lineWidth = 0.15; ctx.stroke();
    for (let k = 0; k < g.units.length; k++) {
      const u = g.units[k], on = lights > k;
      ctx.fillStyle = '#0b0c0e'; quadPath(ctx, u.box); ctx.fill();
      ctx.fillStyle = on ? '#ff2a1f' : '#3a1210';
      if (on) { ctx.shadowColor = '#ff2a1f'; ctx.shadowBlur = 14; }
      ctx.beginPath(); ctx.arc(u.c1.x, u.c1.y, 0.32, 0, TAU); ctx.arc(u.c2.x, u.c2.y, 0.32, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
    }
  };
  function quadPath(ctx, q) {
    ctx.beginPath(); ctx.moveTo(q[0].x, q[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(q[i].x, q[i].y);
    ctx.closePath();
  }

  /* Version 20: the car a replay follows (not yours): a white ring. */
  Renderer.prototype.drawFollowGlow = function (ctx, c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 0.24;
    ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, TAU); ctx.stroke();
    ctx.restore();
  };
  Renderer.prototype.drawMeGlow = function (ctx, c) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.fillStyle = 'rgba(255,214,0,0.16)';
    ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,0,0.85)'; ctx.lineWidth = 0.22;
    ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, TAU); ctx.stroke();
    ctx.restore();
  };

  function poly(ctx, pts) {
    ctx.beginPath();
    ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
    ctx.closePath();
  }
  // (version 21: the body narrows behind the sidepods - the "coke bottle")
  const BODY = [-2.1, -0.2, -1.62, -0.3, -1.0, -0.5, -0.32, -0.67, 0.34, -0.66, 0.6, -0.47, 0.9, -0.25, 1.3, -0.17, 2.4, -0.1, 2.6, -0.05, 2.6, 0.05, 2.4, 0.1, 1.3, 0.17, 0.9, 0.25, 0.6, 0.47, 0.34, 0.66, -0.32, 0.67, -1.0, 0.5, -1.62, 0.3, -2.1, 0.2];
  const FLOOR = [-2.05, -0.6, -0.9, -0.76, 0.95, -0.64, 1.22, -0.3, 1.22, 0.3, 0.95, 0.64, -0.9, 0.76, -2.05, 0.6];
  const COVER = [-2.16, -0.085, -1.2, -0.13, -0.38, -0.21, 0.1, -0.19, 0.1, 0.19, -0.38, 0.21, -1.2, 0.13, -2.16, 0.085];

  /* Draws a car centred at (c.x, c.y) heading c.a in world metres: a soft shadow in the car's shape (offset fixed
     in world space, as if from the sun), the front wheels (they steer), then the rest of the car from a picture
     made once per team / tyre / DRS (shaded paint and all), so a full grid costs little to draw. */
  Renderer.prototype.drawCar = function (ctx, c, team, delta, drsOpen) {
    const sh = carShadow();
    // (version 26, The Dam: in the air off the jump - a little bigger, its shadow further away and fainter)
    const lift = this.liftT ? F1.jumpLift(this.liftT, c) : 0;
    ctx.save();
    ctx.translate(c.x + 0.32 + lift * 3.2, c.y + 0.4 + lift * 4.2);
    ctx.rotate(c.a);
    ctx.globalAlpha *= 0.5 * (1 - 0.45 * lift);
    ctx.drawImage(sh, -CAR_X0 - SH_PAD, -CAR_HW - SH_PAD, (CAR_X0 + CAR_X1) + 2 * SH_PAD, 2 * CAR_HW + 2 * SH_PAD);
    ctx.restore();
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);
    if (lift > 0) ctx.scale(1 + 0.2 * lift, 1 + 0.2 * lift);
    // the car pictures are made large and drawn much smaller: each is kept in a few sizes, shrunk the careful way once,
    // and the size closest to the screen's is used, so the fine lines on the tyres stay steady as the car moves
    // instead of flickering in and out (and the graphics chip does not have to shrink them again for every picture)
    const L = sprLevel(this.cam.z * this.dpr);
    const tc = c.tyreC && F1.TYRES[c.tyreC] ? F1.TYRES[c.tyreC].col : null, ty = tyreSprite(tc, L);
    for (let w = 0; w < 2; w++) {
      ctx.save(); ctx.translate(1.55, w ? 0.77 : -0.77); ctx.rotate(delta * 1.6);
      ctx.drawImage(ty, -0.4, -0.225, 0.8, 0.45);
      ctx.restore();
    }
    const spr = carSprite(team, tc, drsOpen, L, tcamOf(c), c.dmg === true ? 2 : c.dmg | 0);
    ctx.drawImage(spr, -CAR_X0, -CAR_HW, CAR_X0 + CAR_X1, 2 * CAR_HW);
    if (this.rainLights && !c.garage && ((this.flashT * 4 + (c.id || 0) * 0.37) % 1) < 0.55) {
      // the rain light, flashing (a glow made once, then just copied)
      ctx.drawImage(rainGlow(), -2.84 - 0.95, -0.95, 1.9, 1.9);
      ctx.fillStyle = '#ff3b30'; ctx.fillRect(-2.9, -0.1, 0.12, 0.2);
    } else if (this.night) {
      // night races: the red rear light glows
      ctx.fillStyle = 'rgba(255,40,40,0.28)';
      ctx.beginPath(); ctx.arc(-2.72, 0, 0.75, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff3b30'; ctx.fillRect(-2.8, -0.14, 0.16, 0.28);
    }
    ctx.restore();
  };

  // the car picture covers x -2.9 .. 2.8 m (rear to front wing), y -1.05 .. 1.05 m; 40 px a metre
  const CAR_X0 = 2.9, CAR_X1 = 2.8, CAR_HW = 1.05, SPR_K = 40, SH_PAD = 0.45;
  /* The sizes the car pictures are kept in (pixels a metre): the made one, then each 71 % of the one before. For a
     screen showing s pixels a metre, the smallest one still at least that sharp (drawn at 71-100 % of its size). */
  const SPR_KS = [40, 28.28, 20, 14.14, 10, 7.07];
  function sprLevel(s) {
    let L = 0;
    while (L < SPR_KS.length - 1 && SPR_KS[L + 1] >= s) L++;
    return L;
  }
  /* Size L of a picture (size 0: the made one), shrunk from the made one the careful way, once. */
  function sprAt(set, L) {
    if (!set[L]) {
      const src = set[0], cv = document.createElement('canvas'), f = SPR_KS[L] / SPR_K;
      cv.width = Math.max(2, Math.round(src.width * f)); cv.height = Math.max(2, Math.round(src.height * f));
      const g = cv.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, cv.width, cv.height);
      warmPicture(cv);
      set[L] = cv;
    }
    return set[L];
  }
  /* A picture made in a canvas of its own (a tile, a car), turned into pixels now: one pixel of it copied into a small
     canvas. (The browser otherwise keeps only the drawing commands and turns them into pixels the first time the
     picture is put on the screen: in the middle of a race, a jolt.) */
  let warmCv = null;
  function warmPicture(cv) {
    if (!warmCv) { warmCv = document.createElement('canvas'); warmCv.width = warmCv.height = 256; }   // (big enough for the graphics chip)
    const g = warmCv.getContext('2d');
    g.drawImage(cv, 0, 0, 1, 1, 0, 0, 1, 1);
    g.clearRect(0, 0, 256, 256);                    // (keeps nothing: the picture can be let go later)
  }
  const sprites = {};
  function sprKey(team, tc, drsOpen, tcam, dmg) {
    return team.primary + team.secondary + team.accent + (team.split ? 's' : '') + (tc || '-') + (drsOpen ? 'd' : '') + (tcam ? 'y' : '') + (dmg ? 'x' + dmg : '');
  }
  function carSprite(team, tc, drsOpen, L, tcam, dmg) {
    const key = sprKey(team, tc, drsOpen, tcam, dmg);
    let set = sprites[key];
    if (!set) {
      const cv = document.createElement('canvas');
      cv.width = Math.ceil((CAR_X0 + CAR_X1) * SPR_K); cv.height = Math.ceil(2 * CAR_HW * SPR_K);
      const g = cv.getContext('2d');
      g.scale(SPR_K, SPR_K); g.translate(CAR_X0, CAR_HW);
      drawCarLocal(g, team, 0, drsOpen, null, tc, true, { tcam: tcam ? 'y' : '', dmg: dmg });
      warmPicture(cv);
      set = sprites[key] = [cv];
    }
    return sprAt(set, L || 0);
  }
  /* The camera on the airbox (version 21): yellow on a team's second car, as in F1 (tells team-mates apart). */
  const secondCar = {};
  F1.TEAMS.forEach(function (t) { const ds = F1.DRIVERS.filter(function (d) { return d.team === t.id; }); if (ds[1]) secondCar[ds[1].id] = true; });
  function tcamOf(c) { return !!(c.code && secondCar[c.code]); }
  /* The rain light's glow (made once). */
  let rainGlowCv = null;
  function rainGlow() {
    if (rainGlowCv) return rainGlowCv;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 1, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,60,50,0.62)'); rg.addColorStop(1, 'rgba(255,40,40,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    rainGlowCv = cv;
    return cv;
  }
  /* Every car's pictures it may need next, made in quiet moments, two at most each picture: with the DRS wing open and
     shut, at the size in use and the next one up and down (the camera zooms). The wing opening used to make its
     picture on the spot, the first time: a jolt. (A new set of tyres in the pits makes its pictures there.) */
  Renderer.prototype.prepCars = function (cars) {
    const L = sprLevel(this.cam.z * this.dpr), t0 = performance.now(), memo = this.carPrep || (this.carPrep = new Map());
    let made = 0;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.ghost || c.replay || !c.team) continue;
      const tc = c.tyreC && F1.TYRES[c.tyreC] ? F1.TYRES[c.tyreC].col : null, m = memo.get(c.id), y = tcamOf(c), x = c.dmg === true ? 2 : c.dmg | 0;
      if (m && m.tc === tc && m.L === L && m.team === c.team && m.x === x) continue;          // (this car's are ready)
      let all = true;
      for (let d = 0; d < 2; d++) {
        const key = sprKey(c.team, tc, !!d, y, x);
        for (let k = Math.max(0, L - 1); k <= Math.min(SPR_KS.length - 1, L + 1); k++) {
          const set = sprites[key];
          if (set && set[k]) continue;
          if (made >= 2 || performance.now() - t0 > 4) { all = false; continue; }
          carSprite(c.team, tc, !!d, k, y, x);
          made++;
        }
      }
      if (all) memo.set(c.id, { tc: tc, L: L, team: c.team, x: x });
      if (made >= 2) return;
    }
  };
  // a front tyre as a picture (40 px a metre, like the car), drawn turned with the steering
  const tyreSprites = {};
  function tyreSprite(tc, L) {
    const key = tc || '-';
    let set = tyreSprites[key];
    if (!set) {
      const cv = document.createElement('canvas'); cv.width = 32; cv.height = 18;
      const g = cv.getContext('2d');
      g.scale(SPR_K, SPR_K); g.translate(0.4, 0.225);
      tyreShape(g, -0.35, -0.17, 0.7, 0.34, tc);
      set = tyreSprites[key] = [cv];
    }
    return sprAt(set, L || 0);
  }
  // the shadow: the car's outline, blurred (the same for every car)
  let shadowCv = null;
  function carShadow() {
    if (shadowCv) return shadowCv;
    const K = 20, cv = document.createElement('canvas');
    cv.width = Math.ceil((CAR_X0 + CAR_X1 + 2 * SH_PAD) * K); cv.height = Math.ceil((2 * CAR_HW + 2 * SH_PAD) * K);
    const g = cv.getContext('2d');
    // build the silhouette once, then lay it down several times, shifted a little each time: a soft edge
    const sil = document.createElement('canvas'); sil.width = cv.width; sil.height = cv.height;
    const s = sil.getContext('2d');
    s.scale(K, K); s.translate(CAR_X0 + SH_PAD, CAR_HW + SH_PAD);
    s.fillStyle = '#000';
    s.fillRect(-2.34, -0.97, 0.78, 0.44); s.fillRect(-2.34, 0.53, 0.78, 0.44);      // rear tyres
    s.fillRect(1.2, -0.94, 0.7, 0.34); s.fillRect(1.2, 0.6, 0.7, 0.34);             // front tyres
    poly(s, FLOOR); s.fill(); poly(s, BODY); s.fill();
    s.fillRect(2.3, -0.98, 0.36, 1.96);                                             // front wing
    s.fillRect(-2.78, -0.58, 0.36, 1.16);                                           // rear wing
    const offs = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [-2, 0], [0, 2], [0, -2]];
    g.globalAlpha = 1 / 5;
    for (const o of offs) g.drawImage(sil, o[0] * 2, o[1] * 2);
    shadowCv = cv;
    return cv;
  }

  function shadeHex(h, f) {           // f < 1 darker, > 1 lighter
    const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    const m = function (v) { return Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1)))); };
    return 'rgb(' + m(r) + ',' + m(g) + ',' + m(b) + ')';
  }
  function rrectPath(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  // a tyre from above: rounded, darker at the edges, a coloured band on each sidewall (the compound)
  function tyreShape(ctx, x, y, w, h, col) {
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#121214'); g.addColorStop(0.5, '#3c3c41'); g.addColorStop(1, '#121214');
    ctx.fillStyle = g; rrectPath(ctx, x, y, w, h, 0.1); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 0.03; ctx.stroke();
    // (version 21) faint lines across the tread
    ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 0.025;
    ctx.beginPath(); for (let i = 1; i < 6; i++) { const xx = x + w * i / 6; ctx.moveTo(xx, y + 0.06); ctx.lineTo(xx, y + h - 0.06); } ctx.stroke();
    if (col) {
      ctx.fillStyle = col;
      ctx.fillRect(x + 0.1, y + 0.025, w - 0.2, 0.055); ctx.fillRect(x + 0.1, y + h - 0.08, w - 0.2, 0.055);
    }
  }

  /* The car in its own frame (metres, nose along +x). tc = the tyre colour (sidewall bands) or null;
     noFront: leave out the front tyres (drawCar draws them, turned with the steering).
     Version 21: a more detailed car (the same size and shape on the track): the body narrowing behind the sidepods,
     the undercut in shadow and a light down the sidepod, a stripe in the team's third colour, mirrors, the airbox with
     its camera (black on the team's first car, yellow on the second: tells team-mates apart), the diffuser, the beam
     wing, tread lines on the tyres and the rain light. o.tcam: 'y' = yellow camera; o.dmg: the front wing broken. */
  const WING_BREAK = [[2.8, 0.1], [2.68, 0.16], [2.58, 0.04], [2.48, 0.2], [2.38, 0.08], [2.2, 0.18], [2.0, 0.18]];
  function drawCarLocal(ctx, team, delta, drsOpen, tyreC, tc, noFront, o) {
    o = o || {};
    if (tc === undefined) tc = tyreC && F1.TYRES[tyreC] ? F1.TYRES[tyreC].col : null;
    // rear and front tyres
    tyreShape(ctx, -2.34, -0.97, 0.78, 0.44, tc);
    tyreShape(ctx, -2.34, 0.53, 0.78, 0.44, tc);
    if (!noFront) for (const sy of [-0.77, 0.77]) {
      ctx.save(); ctx.translate(1.55, sy); ctx.rotate(delta * 1.6);
      tyreShape(ctx, -0.35, -0.17, 0.7, 0.34, tc);
      ctx.restore();
    }
    // suspension: the front arms in two pairs, the rear ones
    ctx.strokeStyle = '#46464b'; ctx.lineWidth = 0.05; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(1.18, -0.2); ctx.lineTo(1.55, -0.62); ctx.moveTo(1.18, 0.2); ctx.lineTo(1.55, 0.62);
    ctx.moveTo(0.95, -0.3); ctx.lineTo(1.5, -0.62); ctx.moveTo(0.95, 0.3); ctx.lineTo(1.5, 0.62);
    ctx.moveTo(-1.62, -0.32); ctx.lineTo(-1.95, -0.55); ctx.moveTo(-1.62, 0.32); ctx.lineTo(-1.95, 0.55);
    ctx.moveTo(-1.85, -0.26); ctx.lineTo(-2.05, -0.55); ctx.moveTo(-1.85, 0.26); ctx.lineTo(-2.05, 0.55);
    ctx.stroke();
    // the floor with its edge, and the diffuser between the rear wheels
    ctx.fillStyle = '#131315'; poly(ctx, FLOOR); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.1)'; ctx.lineWidth = 0.035; ctx.stroke();
    ctx.fillStyle = '#0c0c0e'; ctx.fillRect(-2.32, -0.47, 0.36, 0.94);
    ctx.strokeStyle = '#2c2c31'; ctx.lineWidth = 0.03; ctx.beginPath();
    for (const yy of [-0.33, -0.12, 0.12, 0.33]) { ctx.moveTo(-2.32, yy); ctx.lineTo(-1.98, yy); }
    ctx.stroke();
    // the body, rounded across its width (light along the top, darker down the sides)
    const bodyGrad = function (col) {
      const g = ctx.createLinearGradient(0, -0.68, 0, 0.68);
      g.addColorStop(0, shadeHex(col, 0.5)); g.addColorStop(0.26, shadeHex(col, 0.92)); g.addColorStop(0.5, shadeHex(col, 1.12));
      g.addColorStop(0.74, shadeHex(col, 0.92)); g.addColorStop(1, shadeHex(col, 0.5));
      return g;
    };
    ctx.fillStyle = bodyGrad(team.primary); poly(ctx, BODY); ctx.fill();
    if (team.split) {
      ctx.save(); ctx.beginPath(); ctx.rect(-3, 0, 6, 1.5); ctx.clip();
      ctx.fillStyle = bodyGrad(team.secondary); poly(ctx, BODY); ctx.fill();
      ctx.restore();
    }
    // the sidepods: the undercut in shadow, a light down the ramp, the stripe in the team's third colour
    ctx.save(); poly(ctx, BODY); ctx.clip();
    for (const sd of [-1, 1]) {
      const ug = ctx.createLinearGradient(0, sd * 0.7, 0, sd * 0.36);
      ug.addColorStop(0, 'rgba(0,0,0,0.5)'); ug.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = ug; ctx.fillRect(-1.7, Math.min(sd * 0.7, sd * 0.36), 2.4, 0.34);
    }
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255,255,255,0.24)'; ctx.lineWidth = 0.065;
    ctx.beginPath(); ctx.moveTo(0.28, -0.46); ctx.quadraticCurveTo(-0.6, -0.48, -1.55, -0.25); ctx.moveTo(0.28, 0.46); ctx.quadraticCurveTo(-0.6, 0.48, -1.55, 0.25); ctx.stroke();
    ctx.strokeStyle = team.accent; ctx.lineWidth = 0.055;
    ctx.beginPath(); ctx.moveTo(0.18, -0.6); ctx.quadraticCurveTo(-0.7, -0.6, -1.75, -0.24); ctx.moveTo(0.18, 0.6); ctx.quadraticCurveTo(-0.7, 0.6, -1.75, 0.24); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.beginPath(); ctx.ellipse(0.32, -0.56, 0.13, 0.065, 0.45, 0, TAU); ctx.ellipse(0.32, 0.56, 0.13, 0.065, -0.45, 0, TAU); ctx.fill();
    // the engine cover in the second colour; the airbox behind the driver's head with its camera on top
    const cov = team.split ? team.accent : team.secondary;
    const cg = ctx.createLinearGradient(0, -0.22, 0, 0.22);
    cg.addColorStop(0, shadeHex(cov, 0.6)); cg.addColorStop(0.5, shadeHex(cov, 1.1)); cg.addColorStop(1, shadeHex(cov, 0.6));
    ctx.fillStyle = cg; poly(ctx, COVER); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 0.03; ctx.stroke();
    ctx.fillStyle = '#0b0b0d'; ctx.beginPath(); ctx.ellipse(0.0, 0, 0.11, 0.1, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = o.tcam === 'y' ? '#e2ff1f' : '#111113'; ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.02;
    rrectPath(ctx, -0.34, -0.085, 0.36, 0.17, 0.05); ctx.fill(); ctx.stroke();
    // a shine down the nose and the cover; the nose tip in the third colour
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 0.055;
    ctx.beginPath(); ctx.moveTo(1.3, 0); ctx.lineTo(2.35, 0); ctx.moveTo(-0.5, 0); ctx.lineTo(-1.95, 0); ctx.stroke();
    ctx.fillStyle = team.accent;
    ctx.beginPath(); ctx.moveTo(2.32, -0.105); ctx.lineTo(2.6, -0.05); ctx.lineTo(2.6, 0.05); ctx.lineTo(2.32, 0.105); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.42)'; ctx.lineWidth = 0.032; poly(ctx, BODY); ctx.stroke();
    // mirrors
    ctx.strokeStyle = '#2a2a2e'; ctx.lineWidth = 0.035;
    ctx.beginPath(); ctx.moveTo(0.72, -0.3); ctx.lineTo(0.78, -0.5); ctx.moveTo(0.72, 0.3); ctx.lineTo(0.78, 0.5); ctx.stroke();
    ctx.fillStyle = '#0e0e10'; ctx.beginPath(); ctx.ellipse(0.78, -0.54, 0.06, 0.12, 0, 0, TAU); ctx.ellipse(0.78, 0.54, 0.06, 0.12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = shadeHex(team.primary, 1.1); ctx.beginPath(); ctx.ellipse(0.79, -0.54, 0.035, 0.09, 0, 0, TAU); ctx.ellipse(0.79, 0.54, 0.035, 0.09, 0, 0, TAU); ctx.fill();
    // the front wing: main plane and two flaps, end plates (a broken wing: the left half, the right half or both gone,
    // a piece hanging off each broken side - version 25; o.dmg 1 the left, 2 the right, 3 both; true: the right)
    const dm = o.dmg === true ? 2 : (o.dmg | 0);
    ctx.save();
    if (dm) {
      const brk = WING_BREAK;
      ctx.beginPath();
      if (dm & 1) { ctx.moveTo(2.0, -0.18); for (let i = brk.length - 1; i >= 0; i--) ctx.lineTo(brk[i][0], -brk[i][1]); }
      else { ctx.moveTo(2.0, -1.2); ctx.lineTo(2.8, -1.2); }
      if (dm & 2) for (let i = 0; i < brk.length; i++) ctx.lineTo(brk[i][0], brk[i][1]);
      else { ctx.lineTo(2.8, 1.2); ctx.lineTo(2.0, 1.2); }
      ctx.closePath(); ctx.clip();
    }
    ctx.fillStyle = shadeHex(team.secondary, 0.95);
    ctx.beginPath(); ctx.moveTo(2.68, -0.22); ctx.lineTo(2.68, 0.22); ctx.lineTo(2.56, 0.96); ctx.lineTo(2.44, 0.96); ctx.lineTo(2.5, 0.22); ctx.lineTo(2.5, -0.22); ctx.lineTo(2.44, -0.96); ctx.lineTo(2.56, -0.96); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = shadeHex(team.primary, 1.0); ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.moveTo(2.42, -0.92); ctx.quadraticCurveTo(2.4, -0.4, 2.44, -0.16); ctx.moveTo(2.42, 0.92); ctx.quadraticCurveTo(2.4, 0.4, 2.44, 0.16); ctx.stroke();
    ctx.strokeStyle = team.accent; ctx.lineWidth = 0.04;
    ctx.beginPath(); ctx.moveTo(2.34, -0.9); ctx.quadraticCurveTo(2.33, -0.45, 2.38, -0.2); ctx.moveTo(2.34, 0.9); ctx.quadraticCurveTo(2.33, 0.45, 2.38, 0.2); ctx.stroke();
    ctx.fillStyle = '#121214'; ctx.fillRect(2.28, -1.0, 0.36, 0.07); ctx.fillRect(2.28, 0.93, 0.36, 0.07);
    ctx.restore();
    if (dm & 2) {
      ctx.save(); ctx.translate(2.3, 0.62); ctx.rotate(0.55);
      ctx.fillStyle = shadeHex(team.secondary, 0.8); ctx.fillRect(-0.05, -0.04, 0.24, 0.5);
      ctx.fillStyle = '#121214'; ctx.fillRect(-0.06, 0.42, 0.3, 0.07);
      ctx.restore();
    }
    if (dm & 1) {                                   // (the left side: the same piece, mirrored)
      ctx.save(); ctx.translate(2.3, -0.62); ctx.rotate(-0.55);
      ctx.fillStyle = shadeHex(team.secondary, 0.8); ctx.fillRect(-0.05, -0.46, 0.24, 0.5);
      ctx.fillStyle = '#121214'; ctx.fillRect(-0.06, -0.49, 0.3, 0.07);
      ctx.restore();
    }
    // the rear wing: main plane, flap (light green with DRS open), end plates, the beam wing below; the rain light
    ctx.fillStyle = '#18181b'; ctx.fillRect(-2.44, -0.4, 0.05, 0.8);
    ctx.fillStyle = shadeHex(team.primary, 0.85); ctx.fillRect(-2.76, -0.55, 0.23, 1.1);
    ctx.fillStyle = drsOpen ? '#7CFF6B' : team.secondary; ctx.fillRect(drsOpen ? -2.47 : -2.53, -0.51, 0.15, 1.02);
    ctx.fillStyle = team.accent; ctx.fillRect(-2.76, -0.55, 0.23, 0.05); ctx.fillRect(-2.76, 0.5, 0.23, 0.05);
    ctx.fillStyle = '#0f0f11'; ctx.fillRect(-2.8, -0.6, 0.4, 0.07); ctx.fillRect(-2.8, 0.53, 0.4, 0.07);
    ctx.fillStyle = '#4a1414'; ctx.fillRect(-2.9, -0.1, 0.12, 0.2);
    // the cockpit: the helmet with its visor, the halo
    ctx.fillStyle = '#09090a'; ctx.beginPath(); ctx.ellipse(0.5, 0, 0.46, 0.25, 0, 0, TAU); ctx.fill();
    const hg = ctx.createRadialGradient(0.46, -0.05, 0.02, 0.42, 0, 0.17);
    hg.addColorStop(0, shadeHex(team.accent, 1.35)); hg.addColorStop(1, shadeHex(team.accent, 0.78));
    ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0.42, 0, 0.16, 0, TAU); ctx.fill();
    ctx.fillStyle = shadeHex(team.primary, 1.0); ctx.fillRect(0.3, -0.03, 0.12, 0.06);
    ctx.fillStyle = '#16181c'; ctx.fillRect(0.5, -0.1, 0.07, 0.2);
    ctx.strokeStyle = '#4c4d52'; ctx.lineWidth = 0.075;
    ctx.beginPath(); ctx.ellipse(0.47, 0, 0.36, 0.27, 0, -1.25, 1.25); ctx.moveTo(0.83, 0); ctx.lineTo(1.0, 0); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 0.03;
    ctx.beginPath(); ctx.ellipse(0.47, 0, 0.36, 0.27, 0, -1.0, -0.2); ctx.stroke();
    ctx.lineCap = 'butt';
  }
  /* A chequered flag on a pole, the cloth waving (version 20: with the CHEQUERED FLAG message): x, y = the top of the
     pole; w < 0 flies to the left; t = seconds (the wave). */
  function waveFlag(ctx, x, y, w, h, t, phone) {
    const cols = 8, rows = 5, dir = w < 0 ? -1 : 1, aw = Math.abs(w);
    ctx.save();
    ctx.strokeStyle = '#2b2d31'; ctx.lineWidth = phone ? 3 : 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x, y + h + (phone ? 16 : 26)); ctx.stroke();
    ctx.strokeStyle = '#9aa1a8'; ctx.lineWidth = phone ? 1.2 : 1.6;
    ctx.beginPath(); ctx.moveTo(x - dir * 0.8, y - 3); ctx.lineTo(x - dir * 0.8, y + h + (phone ? 15 : 25)); ctx.stroke();
    // the cloth: each column bends with a wave that grows away from the pole
    const P = [];
    for (let i = 0; i <= cols; i++) {
      const u = i / cols, ph = t * 7 - u * 4.2;
      P.push({ x: x + dir * aw * u * (1 - 0.05 * (1 + Math.cos(ph)) * u), y: y + Math.sin(ph) * h * 0.13 * u, sl: Math.cos(ph) * u });
    }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const a = P[i], b = P[i + 1], y0 = j * h / rows, y1 = (j + 1) * h / rows, dark = (i + j) % 2 === 1;
      const lit = 0.5 + 0.5 * Math.max(-1, Math.min(1, -b.sl * 1.4));
      const v = dark ? Math.round(18 + 34 * lit) : Math.round(200 + 55 * lit);
      ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + (dark ? 2 : 0)) + ')';
      ctx.beginPath(); ctx.moveTo(a.x, a.y + y0); ctx.lineTo(b.x, b.y + y0); ctx.lineTo(b.x, b.y + y1); ctx.lineTo(a.x, a.y + y1); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 0.6; ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y);
    for (let i = 1; i <= cols; i++) ctx.lineTo(P[i].x, P[i].y);
    for (let i = cols; i >= 0; i--) ctx.lineTo(P[i].x, P[i].y + h);
    ctx.closePath(); ctx.stroke();
    ctx.restore();
  }
  Renderer.drawCarLocal = drawCarLocal;

  /* A radio-style message strip: your engineer (blue tag, with a little radio level meter for a moment) or race
     control (yellow tag for a warning, red for a penalty). Title and second line share one line when they fit,
     otherwise the second line goes underneath. Slim, so the road ahead stays in view. Returns its height. */
  Renderer.prototype.drawRadioStrip = function (ctx, m, cx, y, maxW, phone) {
    const rc = m.from === 'rc', pen = m.sign === 'pen';
    // (version 21: a glass strip, the label "Radio" (your engineer) or "Race control", the words in sentence case)
    const tagTxt = rc ? 'Race control' : 'Radio';
    const tagBg = rc ? (pen ? '#e10600' : '#ffd400') : '#2f6bff', tagFg = rc && !pen ? '#111' : '#fff';
    const fTag = phone ? 10 : 11.5, fT = phone ? 13 : 15.5, fS = phone ? 12 : 14.5;
    m = Object.assign({}, m, { text: sentence(m.text) });
    const padX = phone ? 8 : 10, gap = phone ? 7 : 9, meterW = rc ? 0 : (phone ? 12 : 14);
    ctx.save();
    ctx.globalAlpha = m.alpha === undefined ? 1 : m.alpha;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = '900 ' + fTag + 'px ' + FONT;
    const tagW = textW(ctx, tagTxt) + (phone ? 12 : 16);
    let tFont = fT;
    ctx.font = '800 ' + tFont + 'px ' + FONT;
    let titleW = textW(ctx, m.text);
    const head = padX + tagW + gap + (meterW ? meterW + gap : 0);
    while (tFont > 10 && head + titleW + padX > maxW) { tFont--; ctx.font = '800 ' + tFont + 'px ' + FONT; titleW = textW(ctx, m.text); }
    ctx.font = '700 ' + fS + 'px ' + FONT;
    const sub = m.sub || '', subW = sub ? textW(ctx, sub) : 0;
    const one = !sub || head + titleW + 14 + subW + padX <= maxW;
    let subs = [];
    if (sub && !one) subs = wrapText(ctx, sub, maxW - head - padX);
    let w = one ? head + titleW + (sub ? 14 + subW : 0) + padX : head + Math.max(titleW, Math.max.apply(null, subs.map(function (t) { return textW(ctx, t); }))) + padX;
    w = Math.min(w, maxW);
    const lh = phone ? 26 : 34, sh = phone ? 16 : 19;
    const h = one ? lh : lh + subs.length * sh - (phone ? 4 : 6);
    const x = cx - w / 2;
    glassBox(ctx, x, y, w, h, 9);
    // the label
    const tagH = phone ? 16 : 20, ty = y + lh / 2;
    ctx.fillStyle = tagBg; roundRect(ctx, x + padX, ty - tagH / 2, tagW, tagH, 6); ctx.fill();
    ctx.fillStyle = tagFg; ctx.font = '900 ' + fTag + 'px ' + FONT; ctx.textAlign = 'center';
    ctx.fillText(tagTxt, x + padX + tagW / 2, ty + 0.5);
    ctx.textAlign = 'left';
    let tx = x + padX + tagW + gap;
    if (meterW) {
      // radio level meter: bouncing while the message comes in, then resting
      const live = (m.age || 0) < 1400, t = (m.age || 0) / 1000;
      for (let k = 0; k < 4; k++) {
        const lvl = live ? 0.35 + 0.65 * Math.abs(Math.sin(t * (9 + k * 3.7) + k * 1.3)) : 0.3;
        const bh = Math.max(2, (tagH - 3) * lvl);
        ctx.fillStyle = live ? '#8fb4ff' : 'rgba(143,180,255,0.55)';
        ctx.fillRect(tx + k * (meterW / 4), ty + tagH / 2 - 1.5 - bh, meterW / 4 - 1.2, bh);
      }
      tx += meterW + gap;
    }
    ctx.fillStyle = '#fff'; ctx.font = '800 ' + tFont + 'px ' + FONT;
    ctx.fillText(m.text, tx, ty + 0.5);
    ctx.font = '700 ' + fS + 'px ' + FONT; ctx.fillStyle = cbCol(m.subColor) || '#dfe3e7';
    if (one && sub) ctx.fillText(sub, tx + titleW + 14, ty + 0.5);
    else for (let k = 0; k < subs.length; k++) ctx.fillText(subs[k], tx, y + lh - (phone ? 3 : 4) + k * sh + sh / 2);
    ctx.restore();
    return h;
  };

  /* Version 21: a message banner (not your engineer, not a race control sign): a glass panel with a coloured bar, the
     title in big italic letters (sentence case) and the second line beside it when there is room (else under it). The
     chequered flag: a waving flag each side when there is room (or under the box). Returns its height. */
  Renderer.prototype.drawBanner = function (ctx, m, cx, y, room, phone, compact, mfit, W) {
    const big = !!m.big, k = phone ? 0.78 : 1;
    let fT = Math.round((big ? 28 : 21) * k), fS = Math.round((big ? 17 : 15.5) * k);
    const title = sentence(m.text), sub = m.sub || '';
    const cheq = m.key === 'cheq', flagUnder = cheq && mfit && !phone && room < 420;
    const flagRes = cheq && !flagUnder ? 2 * ((phone ? 30 : 40) + (phone ? 10 : 16) + 6) : 0;
    const padL = 14 * k, barW = 5 * k, padR = 18 * k, gapS = 12 * k, inner = room - flagRes - padL - barW - 12 * k - padR;
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 900 ' + fT + 'px ' + FONT;
    while (fT > 11 && textW(ctx, title) > inner) { fT--; ctx.font = 'italic 900 ' + fT + 'px ' + FONT; }
    const tw = textW(ctx, title);
    ctx.font = '700 ' + fS + 'px ' + FONT;
    const sw = sub ? textW(ctx, sub) : 0;
    const one = !sub || tw + gapS + sw <= inner;
    let subs = [];
    if (sub && !one) { subs = m.subLines && m.subLines.length > 1 ? [].concat.apply([], m.subLines.map(function (l) { return wrapText(ctx, l, inner); })) : wrapText(ctx, sub, inner); }
    const subW = subs.length ? Math.max.apply(null, subs.map(function (t) { return textW(ctx, t); })) : 0;
    const lineH = fT + 22 * k, subH = fS + 6 * k;
    const w = padL + barW + 12 * k + (one ? tw + (sub ? gapS + sw : 0) : Math.max(tw, subW)) + padR;
    const h = one ? lineH : lineH - 6 * k + subs.length * subH + 4 * k;
    const x = cx - w / 2;
    ctx.save();
    ctx.globalAlpha = m.alpha === undefined ? 1 : m.alpha;
    glassBox(ctx, x, y, w, h, 10 * k);
    const col = cbCol(m.color || '#e10600');
    ctx.fillStyle = col; roundRect(ctx, x + padL, y + 8 * k, barW, h - 16 * k, 2.5 * k); ctx.fill();
    const tx = x + padL + barW + 12 * k;
    ctx.textAlign = 'left'; ctx.fillStyle = '#ffffff'; ctx.font = 'italic 900 ' + fT + 'px ' + FONT;
    ctx.fillText(title, tx, y + lineH / 2 + 1);
    ctx.font = '700 ' + fS + 'px ' + FONT; ctx.fillStyle = cbCol(m.subColor) || subTint(col);
    if (one && sub) ctx.fillText(sub, tx + tw + gapS, y + lineH / 2 + 1);
    else for (let q = 0; q < subs.length; q++) ctx.fillText(subs[q], tx, y + lineH - 6 * k + q * subH + subH / 2);
    let below = 0;
    if (cheq) {
      // the flags: as big as the room beside the box allows; none if there is too little room
      const half = mfit ? room / 2 : Math.min(W / 2 - (12 + (compact ? 166 : 216) + 8), W / 2 - (12 + (compact ? 130 : 220) + 8));
      const gapF = phone ? 10 : 16, fw = Math.min(phone ? 46 : 74, half - w / 2 - gapF - 6), t = (m.age || 0) / 1000;
      if (flagUnder) {
        waveFlag(ctx, x + 8, y + h + 8, 46, 31, t, false);
        waveFlag(ctx, x + w - 8, y + h + 8, -46, 31, t + 0.35, false);
        below = 31 + 16;
      } else if (fw >= 26) {
        const fh = Math.round(fw * 0.68);
        waveFlag(ctx, x - gapF, y + (h - fh) / 2 - 6, -fw, fh, t, phone);
        waveFlag(ctx, x + w + gapF, y + (h - fh) / 2 - 6, fw, fh, t + 0.35, phone);
      }
      this.lastFlag = { box: [x, y, w, h], fw: flagUnder ? 46 : fw, under: flagUnder };     // (for the tests)
    }
    ctx.restore();
    return h + below;
  };
  // the second line's colour: the bar's colour, lighter
  function subTint(col) {
    if (!/^#[0-9a-f]{6}$/i.test(col)) return '#dfe3e7';
    const n = parseInt(col.slice(1), 16), m = function (v) { return Math.round(v + (255 - v) * 0.6); };
    return 'rgb(' + m(n >> 16) + ',' + m((n >> 8) & 255) + ',' + m(n & 255) + ')';
  }

  /* A car on the minimap: a dot in its team's colour with a dark edge. (With the stored tiles: from a small picture
     made once for each colour and size, laid down at the dot's place.) */
  Renderer.prototype.mapDot = function (ctx, x, y, r, col, edge) {
    const ew = edge || Math.max(1, r * 0.38);           // (version 21: a dark edge round each dot)
    if (!this.tilesOn) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = col; ctx.fill();
      ctx.lineWidth = ew; ctx.strokeStyle = '#0b0c0f'; ctx.stroke();
      return;
    }
    const dpr = this.dpr, key = col + r + '|' + ew + '|' + dpr, D = this.dotC || (this.dotC = new Map());
    let sp = D.get(key);
    if (!sp) {
      sp = document.createElement('canvas');
      sp.width = sp.height = 2 * Math.ceil((r + ew + 1) * dpr) + 2;
      const g = sp.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, sp.width / 2, sp.height / 2);
      g.beginPath(); g.arc(0, 0, r, 0, TAU);
      g.fillStyle = col; g.fill();
      g.lineWidth = ew; g.strokeStyle = '#0b0c0f'; g.stroke();
      if (D.size > 100) D.clear();
      D.set(key, sp);
    }
    const s = sp.width / dpr;
    ctx.drawImage(sp, x - s / 2, y - s / 2, s, s);
  };

  Renderer.prototype.drawYouTag = function (ctx, x, y, small) {
    ctx.save();
    ctx.font = '800 ' + (small ? 10 : 12) + 'px "Titillium Web", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const w = small ? 30 : 38, h = small ? 14 : 18, a = small ? 4.5 : 6;
    ctx.fillStyle = '#ffd600';
    roundRect(ctx, x - w / 2, y - h, w, h, 4); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); ctx.lineTo(x, y + a + 1); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#111'; ctx.fillText('YOU', x, y - h / 2 + 1);
    ctx.restore();
  };

  Renderer.prototype.drawLabel = function (ctx, x, y, c, small) {
    if (this.tilesOn) {
      // (with the stored tiles: the tag is made once as a small picture, and laid down on whole pixels, sharp)
      const dpr = this.dpr, L = this.labelC || (this.labelC = new Map());
      const key = (c.label || c.code) + '|' + F1.teamUiColor(c.team) + '|' + (small ? 1 : 0) + (c.ghost ? 1 : 0) + '|' + dpr + '|' + tileEpoch;
      let sp = L.get(key);
      if (!sp) {
        sp = document.createElement('canvas');
        const g = sp.getContext('2d');
        g.font = '700 ' + (small ? 9 : 11) + 'px "Titillium Web", system-ui, sans-serif';
        const w = textW(g, c.label || c.code) + (small ? 10 : 14), h = small ? 13 : 16;
        sp.width = 2 * Math.ceil((w / 2 + 2) * dpr); sp.height = 2 * Math.ceil((h / 2 + 2) * dpr);
        g.setTransform(dpr, 0, 0, dpr, sp.width / 2, sp.height / 2);
        this.paintLabel(g, 0, 0, c, small);
        if (L.size > 200) L.clear();
        L.set(key, sp);
      }
      ctx.drawImage(sp, (Math.round(x * dpr) - sp.width / 2) / dpr, (Math.round(y * dpr) - sp.height / 2) / dpr, sp.width / dpr, sp.height / dpr);
      return;
    }
    this.paintLabel(ctx, x, y, c, small);
  };
  Renderer.prototype.paintLabel = function (ctx, x, y, c, small) {
    ctx.save();
    ctx.font = '700 ' + (small ? 9 : 11) + 'px "Titillium Web", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const txt = c.label || c.code;
    const w = textW(ctx, txt) + (small ? 10 : 14), h = small ? 13 : 16;
    ctx.globalAlpha = c.ghost ? 0.6 : 0.92;
    ctx.fillStyle = 'rgba(12,12,16,0.82)';
    roundRect(ctx, x - w / 2, y - h / 2, w, h, 3); ctx.fill();
    ctx.fillStyle = F1.teamUiColor(c.team);
    ctx.fillRect(x - w / 2, y - h / 2, 3, h);
    ctx.fillStyle = '#fff'; ctx.fillText(txt, x + 1.5, y + 0.5);
    ctx.restore();
  };

  Renderer.prototype.trackSkids = function (c, T) {
    const ca = Math.cos(c.a), sa = Math.sin(c.a);
    const vl = -(c.vx || 0) * sa + (c.vy || 0) * ca;
    const sp = Math.hypot(c.vx || 0, c.vy || 0);
    const rl = [c.x - ca * 1.95 + sa * 0.74, c.y - sa * 1.95 - ca * 0.74];
    const rr = [c.x - ca * 1.95 - sa * 0.74, c.y - sa * 1.95 + ca * 0.74];
    const prev = this.wheelPrev[c.id];
    this.wheelPrev[c.id] = [rl, rr];
    if (!prev) return;
    const moved = Math.hypot(rl[0] - prev[0][0], rl[1] - prev[0][1]);
    if (moved > 6) return;
    if (Math.abs(vl) > 2.4 && sp > 4) {
      this.skidAdds = (this.skidAdds || 0) + 1;
      this.skids.push([prev[0][0], prev[0][1], rl[0], rl[1]], [prev[1][0], prev[1][1], rr[0], rr[1]]);
      // (the oldest let go 300 at a time: each time, the marks' shape is made again)
      if (this.skids.length > 3300) { this.skids.splice(0, this.skids.length - 3000); this.skidCut = (this.skidCut || 0) + 1; }
    }
    if (c.lock && sp > 6) {
      // locked front tyres: flat-spot marks and white smoke
      const fl = [c.x + ca * 1.55 + sa * 0.77, c.y + sa * 1.55 - ca * 0.77];
      const fr = [c.x + ca * 1.55 - sa * 0.77, c.y + sa * 1.55 + ca * 0.77];
      const pf = this.wheelPrev['f' + c.id];
      if (pf) { this.skids.push([pf[0][0], pf[0][1], fl[0], fl[1]], [pf[1][0], pf[1][1], fr[0], fr[1]]); this.skidAdds = (this.skidAdds || 0) + 1; }
      this.wheelPrev['f' + c.id] = [fl, fr];
      if (Math.random() < 0.7) {
        const w = Math.random() < 0.5 ? fl : fr;
        this.parts.push({ x: w[0], y: w[1], vx: c.vx * 0.55 + (Math.random() - 0.5) * 2, vy: c.vy * 0.55 + (Math.random() - 0.5) * 2, life: 0.9, max: 0.9, r: 0.5, kind: 'smoke' });
      }
    } else if (this.wheelPrev['f' + c.id]) delete this.wheelPrev['f' + c.id];
    // (version 21) off the track: dust thrown up behind the car (more the faster it goes), and off the gravel stones
    // too, off the grass clods of earth; a few each picture, and never more than the screen can carry
    if ((c.surf === 2 || c.surf === 3) && sp > 6 && this.parts.length < 700) {
      const gravel = c.surf === 3, k = Math.min(1, sp / 40), n = Math.random() < 0.35 + 0.6 * k ? (k > 0.6 ? 2 : 1) : 0;
      for (let q = 0; q < n; q++) {
        const side = Math.random() < 0.5 ? -1 : 1, bx = c.x - ca * 2.3 + sa * side * 0.7, by = c.y - sa * 2.3 - ca * side * 0.7;
        // (dragged along in the car's wake: a short cloud close behind it that spreads and fades)
        const life = (gravel ? 0.75 : 0.6) + Math.random() * 0.3, lat = (Math.random() - 0.5) * 6;
        this.parts.push({ x: bx, y: by, vx: c.vx * 0.72 + sa * lat, vy: c.vy * 0.72 - ca * lat,
          life: life, max: life, r: 0.45 + Math.random() * 0.45, g: 0.8 + k * 1.0, kind: gravel ? 'gravel' : 'grass' });
      }
      if (Math.random() < (gravel ? 0.55 : 0.25) * k) {
        // a stone (or a clod) flung back and out to the side, falling back down
        const side = Math.random() < 0.5 ? -1 : 1, out = 2 + Math.random() * 5, back = 0.45 + Math.random() * 0.3;
        this.parts.push({ x: c.x - ca * 2.3 + sa * side * 0.7, y: c.y - sa * 2.3 - ca * side * 0.7,
          vx: c.vx * back + sa * side * out + (Math.random() - 0.5) * 2, vy: c.vy * back - ca * side * out + (Math.random() - 0.5) * 2,
          life: 0.45 + Math.random() * 0.35, max: 0.8, r: gravel ? 0.08 + Math.random() * 0.08 : 0.1 + Math.random() * 0.1, kind: gravel ? 'stone' : 'clod', shade: Math.random() < 0.5 });
      }
    }
  };
  /* Version 21: a broken front wing - bits of carbon left lying on the track for a while. */
  Renderer.prototype.debris = function (x, y) {
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * TAU, s = 1 + Math.random() * 5;
      this.parts.push({ x: x + (Math.random() - 0.5) * 1.5, y: y + (Math.random() - 0.5) * 1.5, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 20 + Math.random() * 10, max: 30, r: 0.16 + Math.random() * 0.2, kind: 'debris', rot: Math.random() * TAU, rv: (Math.random() - 0.5) * 8, shade: Math.random() < 0.6 });
    }
  };

  Renderer.prototype.sparks = function (x, y, power) {
    const n = Math.min(18, 6 + Math.floor(power / 600));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 6 + Math.random() * 16;
      this.parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.25, max: 0.6, r: 0.2, kind: 'spark' });
    }
    if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600);
  };

  // (version 34, stage 3: each picture's move of the particles apart from their drawing - the new engine may draw them)
  Renderer.prototype.stepParticles = function (dt) {
    const keep = [];
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt; p.y += p.vy * dt;
      // (slowing down: by the time, not by the picture - the same at 60 or 144 pictures a second; dust hangs on longer)
      const dk = Math.pow(p.kind === 'gravel' || p.kind === 'grass' ? 0.6 : 0.024, dt);
      p.vx *= dk; p.vy *= dk;
      if (p.kind === 'debris') { p.rot += p.rv * dt; p.rv *= 0.9; }
      keep.push(p);
    }
    this.parts = keep;
  };
  Renderer.prototype.drawParticles = function (ctx) {
    for (let i = 0; i < this.parts.length; i++) {
      const p = this.parts[i];
      const t = p.life / p.max;
      if (p.kind === 'spark') {
        ctx.strokeStyle = 'rgba(255,' + Math.floor(170 + 80 * t) + ',60,' + t.toFixed(2) + ')';
        ctx.lineWidth = 0.18;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
      } else if (p.kind === 'smoke') {
        ctx.fillStyle = 'rgba(235,235,235,' + (0.42 * t).toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r + (1 - t) * 2.4, 0, TAU); ctx.fill();
      } else if (p.kind === 'stone' || p.kind === 'clod') {
        // (version 21) flung up and falling back: bigger in the middle of its flight, a small shadow under it
        const h = Math.sin(Math.PI * (1 - t)), r = p.r * (1 + 0.6 * h);
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(p.x + 0.12 * h, p.y + 0.18 * h, p.r, 0, TAU); ctx.fill();
        ctx.fillStyle = p.kind === 'stone' ? (p.shade ? '#3f3a33' : '#5a5349') : (p.shade ? '#4b3f2a' : '#3d5a24');
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
      } else if (p.kind === 'debris') {
        // (version 21) carbon on the track: settles, then fades out at the end
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.globalAlpha *= Math.min(1, p.life / 3);
        ctx.fillStyle = p.shade ? '#1b1b1e' : '#3a3b41';
        ctx.beginPath(); ctx.moveTo(-p.r, -p.r * 0.4); ctx.lineTo(p.r, 0); ctx.lineTo(-p.r * 0.3, p.r * 0.6); ctx.closePath(); ctx.fill();
        ctx.restore();
      } else {
        // dust: grass (an earthy green) or gravel (sandy), spreading as it fades (version 21: thicker and wider)
        const gr = p.g || 1;
        ctx.fillStyle = p.kind === 'gravel' ? 'rgba(232,220,190,' + (0.22 * t).toFixed(3) + ')' : 'rgba(140,150,96,' + (0.2 * t).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r + (1 - t) * 1.5 * gr, 0, TAU); ctx.fill();
      }
    }
  };

  // ------------------------------------------------------------- HUD
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  const FONT = '"Titillium Web", system-ui, sans-serif';
  /* The width of a piece of text: the dashboard, timing tower and messages measure the same words in the same fonts
     for every picture, so each is measured once and remembered (forgotten again when a font finishes loading). */
  const textWidths = new Map();
  function textW(ctx, t) {
    const k = ctx.font + '|' + t;
    let w = textWidths.get(k);
    if (w === undefined) {
      if (textWidths.size > 3000) textWidths.clear();
      w = ctx.measureText(t).width;
      textWidths.set(k, w);
    }
    return w;
  }
  if (document.fonts) {
    document.fonts.addEventListener('loadingdone', function () { textWidths.clear(); });
    if (document.fonts.ready) document.fonts.ready.then(function () { textWidths.clear(); });
  }

  // ---- the timing tower: its head (title and lap), one row per car, and the gap left when cars are left out
  /* Version 21: the race display's colours. Colour-blind (Settings > View, or the button on the home screen): good
     green becomes sky blue and bad red becomes orange (purple and yellow stay apart from both). */
  function hudPal() {
    const cb = !!(window.Settings && window.Settings.data && window.Settings.data.cb);
    return cb ? { good: '#56b4e9', goodT: '#8fd0f3', bad: '#ff9a3c', badT: '#ffb066', best: '#a855f7', bestT: '#c79bff', yel: '#ffd600', cb: true }
      : { good: '#2fd16b', goodT: '#4be38a', bad: '#ff5a4f', badT: '#ff7068', best: '#b36bff', bestT: '#c084fc', yel: '#ffd600', cb: false };
  }
  Renderer.hudPal = hudPal;
  /* A message's colour for colour-blind mode: the greens to sky blue, the reds that mean "bad" to orange, the purples
     to the palette's purple (version 21). */
  const CB_MAP = { '#19c94a': '#56b4e9', '#2fd16b': '#56b4e9', '#4be38a': '#8fd0f3', '#7dff9b': '#8fd0f3', '#9ff0b4': '#8fd0f3',
    '#ff5a4f': '#ff9a3c', '#ff7068': '#ffb066', '#ff4b45': '#ff9a3c', '#9b30ff': '#a855f7', '#c77dff': '#c79bff', '#a23cff': '#a855f7' };
  function cbCol(col) {
    if (!col || !(window.Settings && window.Settings.data && window.Settings.data.cb)) return col;
    return CB_MAP[String(col).toLowerCase()] || col;
  }
  Renderer.cbCol = cbCol;
  // a see-through dark panel with a faint edge (version 21)
  function glassBox(ctx, x, y, w, h, r) {
    ctx.fillStyle = 'rgba(10,11,14,0.8)'; roundRect(ctx, x, y, w, h, r); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = 1; ctx.stroke();
  }
  // a hex colour see-through (version 21)
  function alphaHex(h, a) { const n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')'; }
  /* Words written in capitals (the session's name, a message's title) in sentence case, keeping driver codes,
     DRS and the like, and anything with a number in it, as they are. */
  const KEEP_CAPS = { DRS: 1, PB: 1, TT: 1, GP: 1, F1: 1, OK: 1, AI: 1, SC: 1, VSC: 1 };
  F1.DRIVERS.forEach(function (d) { KEEP_CAPS[d.id] = 1; });
  function sentence(t) {
    t = String(t || '');
    if (!t || t !== t.toUpperCase()) return t;
    let first = true;
    return t.split(' ').map(function (w) {
      if (!w) return w;
      const core = w.replace(/[^A-Za-z0-9]/g, '');
      let out = KEEP_CAPS[core] || /\d/.test(w) ? w : w.toLowerCase();
      if (first && /[a-z]/.test(out.charAt(0))) out = out.charAt(0).toUpperCase() + out.slice(1);
      if (core) first = false;
      return out;
    }).join(' ');
  }
  Renderer.sentence = sentence;
  const INFO_WORDS = { LEADER: 'Leader', WINNER: 'Winner', 'IN PIT': 'In pit', GARAGE: 'Garage', OUT: 'Out', 'NO TIME': 'No time' };
  function niceInfo(t) { return INFO_WORDS[t] || String(t || '').replace(' LAPS', ' laps').replace(' LAP', ' lap'); }
  /* The timing tower's top (version 21): the lap (a race) or the session in big italic letters, the session or the track
     beside it, and a thin bar for how far into the race (or the session) it is. Height: 39 * k. */
  function towerHead(ctx, hud, x0, y0, tw, k) {
    const race = hud.type === 'race' && hud.laps > 0;
    const L = race ? 'Lap ' + hud.lapNo + ' / ' + hud.laps : sentence(hud.title || '');
    const Rt = race ? sentence(hud.title || '') : String(hud.trackName || '');
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#f4f5f7';
    let fs = 16 * k;
    ctx.font = 'italic 900 ' + fs.toFixed(1) + 'px ' + FONT;
    while (fs > 9 && textW(ctx, L) > tw - 24 * k) { fs -= 0.5; ctx.font = 'italic 900 ' + fs.toFixed(1) + 'px ' + FONT; }
    const lw = textW(ctx, L);
    ctx.fillText(L, x0 + 12 * k, y0 + 19 * k);
    ctx.font = '700 ' + (12.5 * k).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#a7adb4'; ctx.textAlign = 'right';
    if (Rt && textW(ctx, Rt) <= tw - 24 * k - lw - 10 * k) ctx.fillText(Rt, x0 + tw - 12 * k, y0 + 19 * k);
    if (hud.lapFrac >= 0) {
      const bx = x0 + 12 * k, bw = tw - 24 * k, by = y0 + 32 * k;
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, bx, by, bw, 3 * k, 1.5 * k); ctx.fill();
      if (hud.lapFrac > 0) { ctx.fillStyle = '#f4f5f7'; roundRect(ctx, bx, by, Math.max(3 * k, bw * hud.lapFrac), 3 * k, 1.5 * k); ctx.fill(); }
    }
  }
  const TOWER_HEAD = 39;           // (* k: the header's height)
  // a small blue flag (a car about to be lapped): pole and waving cloth, w x h
  function blueFlagIcon(ctx, x, y, w, h) {
    ctx.fillStyle = '#c9ced6'; ctx.fillRect(x, y, Math.max(1.5, w * 0.1), h);
    ctx.fillStyle = '#1f5eff';
    ctx.beginPath(); ctx.moveTo(x + w * 0.1, y + h * 0.05);
    ctx.bezierCurveTo(x + w * 0.4, y - h * 0.08, x + w * 0.6, y + h * 0.25, x + w, y + h * 0.08);
    ctx.lineTo(x + w, y + h * 0.62);
    ctx.bezierCurveTo(x + w * 0.6, y + h * 0.78, x + w * 0.4, y + h * 0.48, x + w * 0.1, y + h * 0.6);
    ctx.closePath(); ctx.fill();
  }
  /* One row (version 21): place, team colour, code (then places gained or lost, blue flags, a penalty, the chequered
     flag), the tyres and the gap on the right. Your row in yellow; a place just gained flashes green. x, w: the row's
     own box (inside the tower's edge). */
  function towerRow(ctx, r, i, x, y, w, rh, compact, P) {
    P = P || hudPal();
    const k = rh / 24, mid = y + rh / 2;
    if (r.me) { ctx.fillStyle = '#ffd600'; roundRect(ctx, x, y + 1, w, rh - 2, 6 * k); ctx.fill(); }
    else if (r.flash) {
      const g = ctx.createLinearGradient(x, 0, x + w * 0.7, 0);
      g.addColorStop(0, alphaHex(P.good, 0.22)); g.addColorStop(1, alphaHex(P.good, 0));
      ctx.fillStyle = g; roundRect(ctx, x, y + 1, w, rh - 2, 6 * k); ctx.fill();
      ctx.fillStyle = P.good; ctx.fillRect(x, y + 3, 3 * k, rh - 6);
    }
    const ink = r.me ? '#101114' : r.out ? '#6b7078' : '#f4f5f7', ink2 = r.me ? '#101114' : r.out ? '#6b7078' : '#d7dbe0';
    ctx.textBaseline = 'middle';
    ctx.font = '800 ' + (14 * k).toFixed(1) + 'px ' + FONT; ctx.textAlign = 'right'; ctx.fillStyle = ink2;
    ctx.fillText(String(r.pos), x + 22 * k, mid + 0.5);
    ctx.fillStyle = r.color; roundRect(ctx, x + 29 * k, mid - 7 * k, 4 * k, 14 * k, 2 * k); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = ink;
    ctx.fillText(r.code, x + 40 * k, mid + 0.5);
    let nx = x + 40 * k + textW(ctx, r.code) + 6 * k;
    if (r.chg) {
      // places gained (green) or lost (red) in the last few seconds
      const up = r.chg > 0, t = (up ? '▲' : '▼') + Math.abs(r.chg);
      ctx.font = '900 ' + (11 * k).toFixed(1) + 'px ' + FONT;
      const cw = textW(ctx, t) + 10 * k;
      ctx.fillStyle = r.me ? 'rgba(16,17,20,0.14)' : alphaHex(up ? P.good : P.bad, 0.22); roundRect(ctx, nx, mid - 8 * k, cw, 16 * k, 4 * k); ctx.fill();
      ctx.fillStyle = r.me ? '#101114' : up ? P.goodT : P.badT; ctx.fillText(t, nx + 5 * k, mid + 0.5);
      nx += cw + 4 * k;
    }
    if (r.blue) { blueFlagIcon(ctx, nx, mid - 6.5 * k, 16 * k, 13 * k); nx += 20 * k; }
    if (r.pen) {
      ctx.font = '800 ' + (11 * k).toFixed(1) + 'px ' + FONT;
      const t = '+' + r.pen + 's', pw2 = textW(ctx, t) + 9 * k;
      ctx.fillStyle = '#e10600'; roundRect(ctx, nx, mid - 7.5 * k, pw2, 15 * k, 4 * k); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.fillText(t, nx + pw2 / 2, mid + 0.5); ctx.textAlign = 'left';
      nx += pw2 + 4 * k;
    }
    if (r.done) {
      const sq = Math.max(2, Math.floor(4 * k)), fy = Math.round(mid - 1.5 * sq);
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(nx - 1, fy - 1, 3 * sq + 2, 3 * sq + 2);
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) { ctx.fillStyle = (a + b) % 2 ? '#111' : '#fff'; ctx.fillRect(nx + a * sq, fy + b * sq, sq, sq); }
      nx += 3 * sq + 5 * k;
    }
    r.infoX = nx;
    // the gap (or a time, or where the car is) on the right, the tyres before it
    const right = x + w - 6 * k, info = niceInfo(r.info);
    ctx.font = (r.tag ? '800 ' : '700 ') + (13 * k).toFixed(1) + 'px ' + FONT; ctx.textAlign = 'right';
    const iw = textW(ctx, info), slot = Math.max(iw, (compact ? 36 : 44) * k);
    let gl = right - slot;
    if (r.tyre) {
      const tr = 8 * k, tx = right - slot - 7 * k - tr;
      if (tx - tr > nx) { drawTyreIcon(ctx, tx, mid, tr, r.tyre, r.me); gl = tx - tr - 4 * k; }
      ctx.font = (r.tag ? '800 ' : '700 ') + (13 * k).toFixed(1) + 'px ' + FONT; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    }
    ctx.fillStyle = r.me ? '#101114' : r.tag === 'pit' ? '#6ea2ff' : r.tag === 'gar' ? '#8f96a0' : r.purple ? P.bestT : r.out ? '#6b7078' : '#cfd4d9';
    const room = right - Math.max(nx, gl);
    if (iw > room && room > 10) { ctx.save(); ctx.translate(right, mid + 0.5); ctx.scale(room / iw, 1); ctx.fillText(info, 0, 0); ctx.restore(); }
    else ctx.fillText(info, right, mid + 0.5);
    ctx.textAlign = 'left';
    // (the car a replay follows: a white frame round its row)
    if (r.follow) { ctx.save(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; roundRect(ctx, x + 1, y + 1.5, w - 2, rh - 3, 6 * k); ctx.stroke(); ctx.restore(); }
  }
  // some cars are left out between the leader and the ones around you
  function towerCut(ctx, x0, y, tw) {
    ctx.fillStyle = '#8f96a0';
    for (let d = 0; d < 3; d++) ctx.fillRect(x0 + 17 + d * 5, y + 2, 2, 2);
  }
  /* The stored timing tower (with the stored tiles): the tower is kept as a picture, and only a row whose words or
     colours have changed (a new gap, an overtake) is painted again; each frame lays down the one picture instead of
     well over a hundred boxes, words and tyre rings. Returns where the tower ends. */
  const ROW_KEYS = ['pos', 'code', 'color', 'info', 'tag', 'pen', 'tyre', 'me', 'out', 'done', 'purple', 'follow', 'chg', 'flash', 'blue'];
  /* The whole tower drawn straight on the screen (no stored tiles): the panel, its top, the rows. Returns where it ends. */
  function towerDirect(ctx, hud, rows, cut, rh, tw, compact, x0, y0, P) {
    const k = rh / 24, hh = TOWER_HEAD * k, full = hh + rows.length * rh + 6 + (cut ? 7 : 0);
    glassBox(ctx, x0, y0, tw, full, 12 * k);
    towerHead(ctx, hud, x0, y0, tw, k);
    let y = y0 + hh;
    const tgt = [], now = performance.now(), SL = towerSlide(hud, rows);
    for (let i = 0; i < rows.length; i++) {
      tgt[i] = y; y += rh;
      if (cut && i === 0) { towerCut(ctx, x0, y, tw); y += 7; }
    }
    // (version 22) each driver's row eases from where it was to its new place; a row on the move gets a solid
    // background, and the one gaining a place is drawn last, so it passes over the other cleanly
    const moving = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i], s = SL[r.code] || (SL[r.code] = { y: tgt[i], t: now });
      const dt = Math.min(0.1, Math.max(0, (now - s.t) / 1000)); s.t = now;
      s.y += (tgt[i] - s.y) * Math.min(1, dt * 11);
      if (Math.abs(tgt[i] - s.y) < 0.25) s.y = tgt[i];
      if (s.y === tgt[i]) towerRow(ctx, r, i, x0 + 6, s.y, tw - 12, rh, compact, P);
      else moving.push([s.y > tgt[i] ? 1 : 0, r, i, s.y]);
    }
    moving.sort(function (a, b) { return a[0] - b[0]; });
    moving.forEach(function (m) {
      ctx.fillStyle = 'rgba(20,21,27,0.97)'; roundRect(ctx, x0 + 4, m[3] + 1, tw - 8, rh - 2, 5 * k); ctx.fill();
      towerRow(ctx, m[1], m[2], x0 + 6, m[3], tw - 12, rh, compact, P);
    });
    return y + 6;
  }
  /* (version 22) where each driver's tower row is drawn now (it slides to its place), for this session: a new
     session (another title, track or number of rows) starts afresh */
  function towerSlide(hud, rows) {
    const key = (hud.title || '') + '|' + (hud.trackName || '') + '|' + rows.length;
    if (towerSlide.key !== key) { towerSlide.key = key; towerSlide.sl = {}; }
    return towerSlide.sl;
  }
  /* The stored timing tower (with the stored tiles): the tower is kept as a picture, and only a row whose words or
     colours have changed (a new gap, an overtake) is painted again; each frame lays down the one picture instead of
     well over a hundred boxes, words and tyre rings. Returns where the tower ends. */
  Renderer.prototype.drawTowerStored = function (ctx, hud, rows, cut, rh, tw, compact, x0, y0, P) {
    // (version 22) while rows slide to their new places the tower is drawn directly (towerDirect eases them); the
    // stored picture is painted again once they have stopped. Otherwise: remember where every row stands.
    const SL = towerSlide(hud, rows), tnow = performance.now(), ord = rows.map(function (r) { return r.code; }).join(',');
    if (this.towerOrd !== undefined && ord !== this.towerOrd) this.towerSlideUntil = tnow + 700;
    this.towerOrd = ord;
    if (tnow < (this.towerSlideUntil || 0)) {
      if (this.towerC) { this.towerC.rows = []; this.towerC.head = null; }
      return towerDirect(ctx, hud, rows, cut, rh, tw, compact, x0, y0, P);
    }
    { let yy = y0 + TOWER_HEAD * (rh / 24);
      for (let i = 0; i < rows.length; i++) { SL[rows[i].code] = { y: yy, t: tnow }; yy += rh; if (cut && i === 0) yy += 7; } }
    const dpr = this.dpr, n = rows.length, k = rh / 24, hh = TOWER_HEAD * k;
    const full = hh + n * rh + 6 + (cut ? 7 : 0);
    const lay = [tw, rh, n, cut ? 1 : 0, compact ? 1 : 0, dpr, tileEpoch, P.cb ? 1 : 0].join(',');
    let C = this.towerC;
    if (!C || C.lay !== lay) {
      const cv = C ? C.cv : document.createElement('canvas');
      cv.width = Math.ceil((tw + 2) * dpr); cv.height = Math.ceil((full + 2) * dpr);
      C = this.towerC = { cv: cv, g: cv.getContext('2d'), lay: lay, head: null, rows: [], bg: null };
      C.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      C.g.textBaseline = 'middle';
      // the panel itself once (the rows are cleared back to it: kept in a picture of its own)
      const bg = document.createElement('canvas'); bg.width = cv.width; bg.height = cv.height;
      const bgc = bg.getContext('2d'); bgc.setTransform(dpr, 0, 0, dpr, 0, 0);
      glassBox(bgc, 0.5, 0.5, tw, full, 12 * k);
      if (cut) towerCut(bgc, 0, hh + rh, tw);
      C.bg = bg;
      C.g.save(); C.g.setTransform(1, 0, 0, 1, 0, 0); C.g.drawImage(bg, 0, 0); C.g.restore();
    }
    const g = C.g;
    // a part of the picture back to the bare panel: (y, h) in screen units
    const clearTo = function (y, h) {
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
      const py = Math.max(0, Math.floor(y * dpr)), ph = Math.min(C.cv.height - py, Math.ceil(h * dpr) + 1);
      g.clearRect(0, py, C.cv.width, ph); g.drawImage(C.bg, 0, py, C.cv.width, ph, 0, py, C.cv.width, ph);
      g.restore();
    };
    const hk = (hud.title || '') + '|' + hud.lapNo + '/' + hud.laps + '|' + (hud.trackName || '') + '|' + (hud.lapFrac >= 0 ? Math.round(hud.lapFrac * 200) : -1);
    if (C.head !== hk) { clearTo(0.5, hh - 0.5); towerHead(g, hud, 0.5, 0.5, tw, k); C.head = hk; }
    let y = hh + 0.5;
    for (let i = 0; i < n; i++) {
      const r = rows[i], was = C.rows[i];
      let same = !!was;
      for (let q = 0; same && q < ROW_KEYS.length; q++) if (was[ROW_KEYS[q]] !== r[ROW_KEYS[q]]) same = false;
      if (!same) {
        clearTo(y, rh);
        towerRow(g, r, i, 6.5, y, tw - 12, rh, compact, P);
        const keep = { infoX: r.infoX };
        for (let q = 0; q < ROW_KEYS.length; q++) keep[ROW_KEYS[q]] = r[ROW_KEYS[q]];
        C.rows[i] = keep;
      }
      r.infoX = x0 + C.rows[i].infoX;
      y += rh;
      if (cut && i === 0) y += 7;
    }
    ctx.drawImage(C.cv, x0 - 0.5, y0 - 0.5, C.cv.width / dpr, C.cv.height / dpr);
    return y0 + y + 6;
  };

  /* (version 22) a deleted lap: the DELETED tag in the place of "This lap", so it never runs into anything */
  function delTag(ctx, x, y, f) {
    ctx.font = '800 ' + (11 * f).toFixed(1) + 'px ' + FONT; ctx.textAlign = 'left';
    const t = 'DELETED', w = textW(ctx, t) + 12 * f, h = 18 * f;
    ctx.fillStyle = 'rgba(255,154,60,0.18)'; roundRect(ctx, x, y - h / 2, w, h, 4 * f); ctx.fill();
    ctx.fillStyle = '#ff9a3c'; ctx.fillText(t, x + 6 * f, y + 0.5);
  }
  // this lap's time; deleted: grey and struck out, with the DELETED tag beside it (noTag: the tag is drawn elsewhere)
  function curTime(ctx, hud, x, y, size, align, noTag) {
    const t = hud.cur || '--:--.---';
    ctx.font = '700 ' + size + 'px ' + FONT; ctx.textAlign = align;
    const w = textW(ctx, t);
    if (!hud.curDel) { ctx.fillStyle = '#fff'; ctx.fillText(t, x, y); return w; }
    const x0 = align === 'right' ? x - w : x;
    ctx.fillStyle = '#8b9098'; ctx.fillText(t, x, y);
    ctx.fillRect(x0 - 1, y - Math.max(1, size / 12), w + 2, Math.max(1.5, size / 9));
    if (noTag) return w;
    ctx.font = '800 ' + Math.round(size * 0.72) + 'px ' + FONT; ctx.fillStyle = '#ff9a3c';
    const tag = 'DELETED', tw = textW(ctx, tag);
    ctx.textAlign = 'left';
    ctx.fillText(tag, align === 'right' ? x0 - 7 - tw : x0 + w + 7, y + 0.5);
    ctx.textAlign = align;
    return w + 7 + tw;
  }
  /* A part of the dashboard kept as a picture (with the stored tiles): painted again only when key changes. paint(g)
     draws it in screen units at its place on the screen, like on the screen itself (to the same fractions of a pixel);
     the picture covers x..x+w, y..y+h and a little around. Each picture then just lays the picture down. */
  Renderer.prototype.stored = function (name, key, x, y, w, h, paint) {
    const dpr = this.dpr, S = this.storedC || (this.storedC = {});
    const px0 = Math.floor(x * dpr) - 2, py0 = Math.floor(y * dpr) - 2;
    const pw = Math.ceil((x + w) * dpr) + 2 - px0, ph = Math.ceil((y + h) * dpr) + 2 - py0;
    const full = key + '|' + px0 + ',' + py0 + ',' + pw + ',' + ph + ',' + dpr + ',' + tileEpoch;
    let C = S[name];
    if (!C) C = S[name] = { cv: document.createElement('canvas'), key: null };
    if (C.key !== full) {
      if (C.cv.width !== pw || C.cv.height !== ph) { C.cv.width = pw; C.cv.height = ph; }
      const g = C.cv.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, pw, ph);
      g.setTransform(dpr, 0, 0, dpr, -px0, -py0);
      g.textBaseline = 'middle'; g.globalAlpha = 1;
      paint(g);
      C.key = full;
    }
    const ctx = this.ctx;
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(C.cv, px0, py0); ctx.restore();
  };

  /* hud = { title, lapText, tower:[{pos,code,color,info,me,out,done,purple}], lights, lightsOn, speed, gear, drs, cur, last, best,
             posText, msgs:[{text,sub,color}], wrongWay, timeLeft, hint, cars (minimap dots), centre } */
  Renderer.prototype.drawHUD = function (hud, frame) {
    const ctx = this.ctx, W = this.w, H = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.textBaseline = 'middle';
    const TL = window.TouchUI ? window.TouchUI.L : null;     // the on-screen controls are in use (phones and tablets)
    const phone = !!(TL && TL.phone);
    const compact = W < 820 || phone;
    if (TL) window.TouchUI.hud(hud);
    const P = hudPal();
    // (version 21) bigger text (Settings > View): the panels a little bigger, the same layout
    const big = !!(window.Settings && window.Settings.data && window.Settings.data.textSize === 'big') && !phone;
    this.bigHud = big;

    // ---- timing tower (top-left)
    if (hud.tower && hud.tower.length) {
      let rows = hud.tower, cut = false;
      // a phone shows the leader and the cars around you: readable, and clear of the steering thumb
      if (phone) {
        const max = F1.clamp(Math.floor((H * 0.5 - 45) / 17), 4, 20);
        if (rows.length > max) {
          let me = 0, fol = -1;
          for (let i = 0; i < rows.length; i++) { if (rows[i].me) me = i; if (rows[i].follow) fol = i; }
          if (fol >= 0) me = fol;              // (a replay: the cars around the one it follows)
          const n = max - 1, start = F1.clamp(me - Math.floor(n / 2), 1, rows.length - n);
          cut = start > 1;
          rows = [rows[0]].concat(rows.slice(start, start + n));
        }
      }
      // (version 21) rows of 24 px (27 with bigger text), smaller when the screen is short; the tower 216 px wide
      const rmax = big ? 27 : 24;
      const rh = phone ? 17 : F1.clamp(Math.floor((H - 150 - 30) / (rows.length + 1)), 13, rmax);
      const tw = phone ? 156 : compact ? 166 : Math.round((big ? 252 : 216) * Math.min(1, rh / rmax + 0.1)), x0 = 12, y0 = 12;
      // places gained and lost (races): a little sign by the name for 5 seconds, and a green flash for a place gained
      if (hud.type === 'race') {
        const now = performance.now(), PM = this.posMemo || (this.posMemo = { key: '', m: {} });
        const key = (hud.title || '') + '|' + (hud.trackName || '') + '|' + hud.tower.length;
        if (PM.key !== key) { PM.key = key; PM.m = {}; }
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i], m = PM.m[r.code];
          if (!m) { PM.m[r.code] = { pos: r.pos, at: -1e9, d: 0 }; r.chg = 0; r.flash = false; continue; }
          if (m.pos !== r.pos) { m.d = (now - m.at < 5000 ? m.d : 0) + (m.pos - r.pos); m.pos = r.pos; m.at = now; }
          r.chg = !r.out && now - m.at < 5000 ? m.d : 0;
          r.flash = r.chg > 0 && now - m.at < 1500 && !r.me;
        }
      }
      let y;
      if (this.tilesOn) y = this.drawTowerStored(ctx, hud, rows, cut, rh, tw, compact, x0, y0, P);
      else y = towerDirect(ctx, hud, rows, cut, rh, tw, compact, x0, y0, P);
      this.towerBox = [x0, y0, tw, y - y0];          // where the tower ended up (for the layout checks)
      // where each row is on the screen (a replay: tap a name to follow that car)
      const hits = this.towerHits || (this.towerHits = []);
      let hy = y0 + TOWER_HEAD * rh / 24;
      for (let i = 0; i < rows.length; i++) {
        const h = hits[i] || (hits[i] = {});
        h.code = rows[i].code; h.x = x0; h.y = hy; h.w = tw; h.h = rh;
        hy += rh;
        if (cut && i === 0) hy += 7;
      }
      hits.length = rows.length;
    } else { this.towerBox = null; if (this.towerHits) this.towerHits.length = 0; }

    // ---- minimap (top-right)
    if (frame && frame.track) {
      const G = this.prep(frame.track), mm = G.mini;
      const ms = TL ? TL.mini : compact ? 130 : big ? 236 : 220;
      const mx = W - ms - 12, my = 12;
      const mapBg = function (g) { g.drawImage(mm.canvas, mx, my, ms, ms); };       // (version 21: no box behind it)
      if (this.tilesOn) this.stored('map', frame.track.id + '|' + ms + '|' + mm.canvas.width, mx, my, ms, ms, mapBg);
      else mapBg(ctx);
      const k = ms / mm.size, T = frame.track;
      // where a car goes on the map: cars in the pit lane (and in the garages) are drawn on the pit lane line
      const q = this.miniQ || (this.miniQ = {}), pt = this.miniPt || (this.miniPt = [0, 0]);
      const miniXY = function (c) {
        let x = c.x, y = c.y;
        if (mm.pit) {
          const h = mm.hints[c.id] || (mm.hints[c.id] = { idx: -1, x: 0, y: 0 });
          const near = h.idx >= 0 && Math.abs(h.x - x) + Math.abs(h.y - y) < 40;   // (else it jumped: search the whole track)
          const r = F1.queryTrack(T, x, y, near ? h.idx : null, q);
          h.idx = r.idx; h.x = x; h.y = y;
          if (r.d * mm.pit.side > 0) {
            const a = Math.abs(r.d), m = mm.pit.mapOff(r.idx, a);
            if (m !== a) { const p = F1.trackPoint(T, r.s, mm.pit.side * m); x = p.x; y = p.y; }
          }
        }
        pt[0] = mx + (x * mm.sc + mm.ox) * k; pt[1] = my + (y * mm.sc + mm.oy) * k;
        return pt;
      };
      const dotR = phone ? 2.6 : compact ? 3 : 4.2;
      let meCar = null;
      // cars in the garages: fainter, smaller dots on the pit lane
      const gar = frame.garage || [];
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < gar.length; i++) {
        const c = gar[i];
        if (c.me) { meCar = c; continue; }
        const p = miniXY(c);
        this.mapDot(ctx, p[0], p[1], dotR * 0.8, F1.teamUiColor(c.team));
      }
      ctx.globalAlpha = 1;
      // everyone else: small team-coloured dots
      const cars = frame.cars;
      for (let i = 0; i < cars.length; i++) {
        const c = cars[i];
        if (c.replay) continue;
        if (c.me) { meCar = c; continue; }
        const p = miniXY(c);
        this.mapDot(ctx, p[0], p[1], dotR, F1.teamUiColor(c.team));
      }
      // you: a big yellow dot, on top of everything (version 21)
      if (meCar) {
        const mp = miniXY(meCar);
        this.mapDot(ctx, mp[0], mp[1], phone ? 5 : compact ? 6 : 7.5, '#ffd600', phone ? 2 : 2.4);
      }
      let fy = my + ms + (phone ? 6 : 8);
      // with the on-screen controls, the boxes under the minimap also run under the two buttons beside it
      const ux = TL ? TL.pause.x : mx, uw = W - 12 - ux;
      // (version 26) the session clock: what it is on the left, the time left on the right, in big figures
      if (hud.timeLeft) {
        const th = phone ? 24 : 32, pad = phone ? 9 : 12;
        glassBox(ctx, ux, fy, uw, th, phone ? 8 : 10);
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#9aa1a9'; ctx.font = '700 ' + (phone ? 10.5 : 12) + 'px ' + FONT; ctx.textAlign = 'left';
        ctx.fillText('Time left', ux + pad, fy + th / 2 + 0.5);
        ctx.fillStyle = '#fff'; ctx.font = 'italic 900 ' + (phone ? 14 : 18) + 'px ' + FONT; ctx.textAlign = 'right';
        ctx.fillText(hud.clock || sentence(hud.timeLeft), ux + uw - pad, fy + th / 2 + 0.5);
        fy += th + (phone ? 4 : 8);
      }
      // online: connection indicator (green good / amber / red, and whether it is the server, you or a friend)
      if (hud.conn) {
        const c = hud.conn, col = c.lvl >= 2 ? '#ff5a4f' : c.lvl === 1 ? '#ffd600' : '#19c94a';
        const ch = phone ? 20 : 24;
        glassBox(ctx, ux, fy, uw, ch, 8);
        if (c.lvl) { ctx.fillStyle = col; ctx.fillRect(ux + 1, fy + 4, 3, ch - 8); }
        ctx.beginPath(); ctx.arc(ux + 14, fy + ch / 2, 4.5, 0, TAU); ctx.fillStyle = col; ctx.fill();
        ctx.font = '800 ' + (compact ? 10 : 11) + 'px ' + FONT; ctx.textAlign = 'left';
        ctx.fillStyle = c.lvl ? col : '#cfd3d8';
        ctx.fillText(c.text, ux + 25, fy + ch / 2 + 0.5);
        fy += ch + 8;
      }
      // (version 26) the weather panel: a cloud with the rain falling from it, how hard it is raining (three bars),
      // and how wet the track is (a bar that fills as the water builds up)
      if (hud.weather) {
        const wx = hud.weather, pad = phone ? 9 : 12, wh = phone ? 36 : 46, r = phone ? 8 : 10;
        glassBox(ctx, ux, fy, uw, wh, r);
        const blue = '#6ec1ff', lvl = wx.level === undefined ? (wx.rain > 0.55 ? 2 : wx.rain > 0.06 ? 1 : 0) : wx.level;
        // the cloud
        const k = phone ? 0.8 : 1, cx = ux + pad + 9 * k, cy = fy + (phone ? 12 : 15);
        ctx.fillStyle = lvl ? '#d6dee8' : '#e9edf2';
        ctx.beginPath(); ctx.arc(cx - 5 * k, cy + 1.5 * k, 4.4 * k, 0, TAU); ctx.arc(cx + 0.6 * k, cy - 2 * k, 5.6 * k, 0, TAU); ctx.arc(cx + 6.2 * k, cy + 1.5 * k, 4 * k, 0, TAU); ctx.fill();
        ctx.fillRect(cx - 5 * k, cy + 1.5 * k, 11.2 * k, 4.4 * k);
        if (lvl) {
          ctx.strokeStyle = blue; ctx.lineWidth = 1.6 * k; ctx.lineCap = 'round';
          ctx.beginPath();
          for (let d = 0; d < (lvl === 2 ? 3 : 2); d++) { const x = cx - (lvl === 2 ? 4.4 : 2.4) * k + d * 4.4 * k; ctx.moveTo(x, cy + 8.5 * k); ctx.lineTo(x - 1.6 * k, cy + 12.5 * k); }
          ctx.stroke(); ctx.lineCap = 'butt';
        } else {
          // drying: a little sun behind the cloud
          ctx.fillStyle = '#ffd600'; ctx.beginPath(); ctx.arc(cx + 6 * k, cy - 5 * k, 3.4 * k, 0, TAU); ctx.fill();
        }
        const tx = ux + pad + 24 * k;
        ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
        ctx.fillStyle = '#fff'; ctx.font = '800 ' + (phone ? 11.5 : 14) + 'px ' + FONT;
        ctx.fillText(wx.sky || sentence(wx.text), tx, fy + (phone ? 11 : 14));
        // how hard it is raining: three bars, like a signal
        const bw = phone ? 3 : 4, bg = phone ? 2 : 2.5, bx = ux + uw - pad - 3 * bw - 2 * bg, by = fy + (phone ? 15 : 19);
        for (let b = 0; b < 3; b++) {
          const h = (phone ? 4 : 5) + b * (phone ? 2.5 : 3.2);
          const lit = wx.rain > 0.55 ? 3 : wx.rain > 0.3 ? 2 : wx.rain > 0.06 ? 1 : 0;
          ctx.fillStyle = b < lit ? blue : 'rgba(255,255,255,0.16)';
          roundRect(ctx, bx + b * (bw + bg), by - h, bw, h, 1); ctx.fill();
        }
        // how wet the track is: a bar, and its word
        const ly = fy + wh - (phone ? 9 : 11);
        ctx.fillStyle = '#9fd2ff'; ctx.font = '700 ' + (phone ? 9.5 : 11.5) + 'px ' + FONT;
        const word = 'Track: ' + (wx.track || '').toLowerCase();
        ctx.fillText(word, tx, ly);
        const barX = tx + textW(ctx, word) + (phone ? 7 : 10), barW = Math.max(16, ux + uw - pad - barX), barH = phone ? 4 : 5;
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; roundRect(ctx, barX, ly - barH / 2, barW, barH, barH / 2); ctx.fill();
        const f = Math.max(0.04, Math.min(1, (wx.lw || 0) / 0.85));
        const grd = ctx.createLinearGradient(barX, 0, barX + barW, 0); grd.addColorStop(0, '#4fa8e8'); grd.addColorStop(1, '#a6dcff');
        ctx.fillStyle = grd; roundRect(ctx, barX, ly - barH / 2, barW * f, barH, barH / 2); ctx.fill();
        fy += wh + 8;
      }
      // the frame counter (add ?fps to the address): pictures a second, the game's time for each, the screen, the
      // graphics chip, and the freeze recorder
      const fb = this.fpsBox;
      if (fb) {
        const k = phone ? 0.85 : 1, lh = Math.round(15 * k), bh = Math.round(7 * k + 24 * k + lh * ((fb.freezes ? 3 : 2) + (fb.tiles ? 1 : 0) + (fb.engine ? 1 : 0)) + 6 * k);
        ctx.save();
        ctx.fillStyle = 'rgba(10,10,14,0.72)';
        roundRect(ctx, ux, fy, uw, bh, 8); ctx.fill();
        const good = fb.hz ? fb.fps >= fb.hz * 0.9 : fb.fps >= 55, fair = fb.hz ? fb.fps >= fb.hz * 0.6 : fb.fps >= 36;
        const x = ux + 10 * k, r = ux + uw - 10 * k;
        let y = fy + 7 * k + 19 * k;
        ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
        ctx.font = '800 ' + Math.round(22 * k) + 'px ' + FONT; ctx.fillStyle = good ? '#3ddc84' : fair ? '#ffd600' : '#ff5a4f';
        const num = String(fb.fps || 0), nw = textW(ctx, num);
        ctx.fillText(num, x, y);
        ctx.font = '700 ' + Math.round(12 * k) + 'px ' + FONT; ctx.fillStyle = '#9aa1a8';
        ctx.fillText('FPS', x + nw + 6 * k, y);
        ctx.textAlign = 'right'; ctx.fillStyle = '#cfd3d8';
        ctx.fillText(fb.ms.toFixed(1) + ' ms', r, y);
        ctx.textAlign = 'left';
        y += lh + 1;
        ctx.font = '400 ' + (11.5 * k).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#9aa1a8';
        let line = (fb.hz ? fb.hz + ' Hz screen · ' : '') + fb.chip;
        while (line.length > 8 && textW(ctx, line) > r - x) line = line.slice(0, -2);
        ctx.fillText(line, x, y);
        y += lh;
        ctx.font = '400 ' + Math.round(12 * k) + 'px ' + FONT;
        ctx.fillText(fb.freezes ? 'Freezes ' + fb.freezes + ' · longest ' + fb.longest.toFixed(2) + ' s' : 'No freezes', x, y);
        if (fb.freezes) { y += lh; ctx.fillStyle = '#ffb020'; ctx.fillText('Last: ' + fb.cause, x, y); }
        // (whether the stored tiles are in use)
        if (fb.tiles) { y += lh; ctx.fillStyle = fb.tiles === 'on' ? '#3ddc84' : '#9aa1a8'; ctx.fillText('Stored tiles ' + fb.tiles, x, y); }
        // (version 32: with ?engine=pixi, whether the new engine drew the picture)
        if (fb.engine) { y += lh; ctx.fillStyle = fb.engine === 'on' ? '#3ddc84' : '#9aa1a8'; ctx.fillText('New engine ' + fb.engine, x, y); }
        ctx.restore();
        fy += bh + 8;
      }
    }

    // ---- start lights (top-centre; version 19: under the daily challenge box when there is one, like the 3, 2, 1)
    const top0 = hud.msgTop > 0 ? hud.msgTop + (phone ? 5 : 8) : 16;
    if (hud.lights !== undefined && hud.lights !== null) {
      const n = 5, pw = 34, gap = 10, tw2 = n * pw + (n - 1) * gap + 24;
      const lx = W / 2 - tw2 / 2, ly = top0;
      ctx.fillStyle = 'rgba(8,8,10,0.9)';
      roundRect(ctx, lx, ly, tw2, 84, 10); ctx.fill();
      for (let i = 0; i < n; i++) {
        const cx = lx + 12 + i * (pw + gap) + pw / 2;
        ctx.fillStyle = '#1d1d22'; roundRect(ctx, cx - pw / 2, ly + 8, pw, 68, 6); ctx.fill();
        for (let r = 0; r < 2; r++) {
          const on = i < hud.lights;
          ctx.beginPath(); ctx.arc(cx, ly + 26 + r * 32, 11, 0, TAU);
          ctx.fillStyle = on ? '#ff1a1a' : '#3a0d0d';
          if (on) { ctx.shadowColor = '#ff2a2a'; ctx.shadowBlur = 18; }
          ctx.fill(); ctx.shadowBlur = 0;
        }
      }
      if (hud.lightsNote) {
        ctx.font = '800 13px ' + FONT; ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.75)';
        ctx.strokeText(hud.lightsNote, W / 2, ly + 100); ctx.fillText(hud.lightsNote, W / 2, ly + 100);
      }
    }

    // ---- centre messages (with the on-screen controls: kept inside the gap between the timing tower and the buttons
    //      by the minimap; the title shrinks and the second line wraps when they would not fit; smaller on a phone)
    const mcx = W / 2, mfit = !!TL;
    const mroom = mfit ? 2 * Math.min(W / 2 - (12 + (compact ? 150 : 214) + 8), TL.pause.x - 8 - W / 2) : 0;
    let my2 = hud.resume ? top0 + 136 : hud.lights !== undefined && hud.lights !== null ? top0 + 112 : phone ? 12 : 26;
    if (hud.msgTop > 0) my2 = Math.max(my2, top0);                             // (under the daily challenge box)
    if (hud.msgs) {
      // a phone shows the two newest, so the road ahead stays in view
      const list = phone && hud.msgs.length > 2 ? hud.msgs.slice(-2) : hud.msgs;
      for (let i = 0; i < list.length; i++) {
        if (list[i].from === 'eng') { my2 += this.drawRadioStrip(ctx, list[i], mcx, my2, mfit ? mroom : Math.min(W - 40, 760), phone) + (phone ? 5 : 7); continue; }
        const m = list[i], sign = !!m.sign;
        if (!sign) { my2 += this.drawBanner(ctx, m, mcx, my2, mfit ? mroom : Math.min(W - 40, 820), phone, compact, mfit, W) + (phone ? 6 : 8); continue; }
        // race control: a small tag sitting on top of the sign
        const tagH = m.from === 'rc' ? (phone ? 15 : 18) : 0;
        my2 += tagH ? tagH - 4 : 0;
        let fT = m.big ? 30 : 21, fS = 14, subs = m.sub ? [m.sub] : [];
        const wT = '900 ', wS = '700 ';
        let titles = [m.text];
        if (mfit) {
          if (phone) { fT = m.big ? 22 : 16; fS = 12; }
          const room = mroom - (phone ? 80 : 100), fT0 = fT;
          ctx.font = wT + fT + 'px ' + FONT;
          while (fT > 11 && textW(ctx, m.text) > room) { fT--; ctx.font = wT + fT + 'px ' + FONT; }
          // a title that would get too small goes on two lines at the dot: "LAP TIME DELETED" / "WARNING 1 OF 3"
          if (fT < fT0 * 0.8 && m.text.indexOf(' · ') > 0) {
            titles = m.text.split(' · '); fT = fT0; ctx.font = wT + fT + 'px ' + FONT;
            while (fT > 11 && Math.max.apply(null, titles.map(function (x) { return textW(ctx, x); })) > room) { fT--; ctx.font = wT + fT + 'px ' + FONT; }
          }
          if (m.sub) { ctx.font = wS + fS + 'px ' + FONT; subs = wrapText(ctx, m.sub, room); }
        }
        ctx.font = wS + fS + 'px ' + FONT;
        let subW = 0;
        for (let k = 0; k < subs.length; k++) subW = Math.max(subW, textW(ctx, subs[k]));
        ctx.font = wT + fT + 'px ' + FONT;
        const w = Math.max(Math.max.apply(null, titles.map(function (x) { return textW(ctx, x); })), subW) + (phone ? 30 : 40);
        const hT = phone ? fT + 14 : m.big ? 46 : 34, hS = phone ? 15 : 20, hT2 = fT + 6, xT = (titles.length - 1) * hT2;
        const h = hT + xT + subs.length * hS;
        const ty = my2 + hT / 2 + 1, sy = my2 + hT + xT + hS / 2 - 4;
        ctx.globalAlpha = m.alpha === undefined ? 1 : m.alpha;
        // a sign: yellow (a warning) or red (a penalty) with a hazard triangle; blue (version 21: blue flags) with a
        // waving blue flag
        const sw = w + (phone ? 46 : 56), sx = mcx - sw / 2, pen = m.sign === 'pen', blue = m.sign === 'blue', off = phone ? 13 : 16;
        const bg = pen ? '#d40a00' : blue ? '#1f5eff' : '#ffd400', fg = pen || blue ? '#ffffff' : '#111111';
        ctx.fillStyle = bg;
        roundRect(ctx, sx, my2, sw, h, 7); ctx.fill();
        ctx.lineWidth = phone ? 2 : 3; ctx.strokeStyle = fg;
        roundRect(ctx, sx + 4, my2 + 4, sw - 8, h - 8, 5); ctx.stroke();
        const tx = sx + (phone ? 25 : 30), tcy = my2 + h / 2, ts = Math.min(phone ? 13 : 17, h / 2 - 6);
        if (blue) {
          // a little blue flag on a white pole, waving
          const fw = ts * 2.2, fh = ts * 1.6, t = (m.age || 0) / 1000;
          ctx.fillStyle = '#ffffff'; ctx.fillRect(tx - fw / 2, tcy - fh / 2 - 2, 2.2, fh + 6);
          ctx.fillStyle = '#9db8ff';
          ctx.beginPath(); ctx.moveTo(tx - fw / 2 + 2, tcy - fh / 2);
          for (let q = 1; q <= 8; q++) { const u = q / 8; ctx.lineTo(tx - fw / 2 + 2 + u * fw, tcy - fh / 2 + Math.sin(t * 7 - u * 4) * fh * 0.1 * u); }
          for (let q = 8; q >= 0; q--) { const u = q / 8; ctx.lineTo(tx - fw / 2 + 2 + u * fw, tcy + fh / 2 + Math.sin(t * 7 - u * 4) * fh * 0.1 * u); }
          ctx.closePath(); ctx.fill();
        } else {
          ctx.beginPath(); ctx.moveTo(tx, tcy - ts); ctx.lineTo(tx + ts * 1.1, tcy + ts * 0.85); ctx.lineTo(tx - ts * 1.1, tcy + ts * 0.85); ctx.closePath();
          ctx.fillStyle = fg; ctx.fill();
          ctx.fillStyle = bg; ctx.font = '900 ' + Math.round(ts * 1.15) + 'px ' + FONT; ctx.textAlign = 'center';
          ctx.fillText('!', tx, tcy + ts * 0.25);
        }
        ctx.fillStyle = fg; ctx.textAlign = 'center';
        ctx.font = wT + fT + 'px ' + FONT;
        for (let k = 0; k < titles.length; k++) ctx.fillText(titles[k], mcx + off, ty + k * hT2);
        ctx.font = wS + fS + 'px ' + FONT;
        for (let k = 0; k < subs.length; k++) ctx.fillText(subs[k], mcx + off, sy + k * hS);
        if (tagH) {
          ctx.font = '900 ' + (phone ? 9 : 11) + 'px ' + FONT;
          const tw = textW(ctx, 'RACE CONTROL') + (phone ? 14 : 18), tx0 = sx + (phone ? 10 : 14), ty0 = my2 - tagH + 4;
          ctx.fillStyle = fg;
          roundRect(ctx, tx0, ty0, tw, tagH, 4); ctx.fill();
          ctx.fillStyle = bg; ctx.textAlign = 'center';
          ctx.fillText('RACE CONTROL', tx0 + tw / 2, ty0 + tagH / 2 + 1);
        }
        ctx.globalAlpha = 1;
        my2 += h + (phone ? 6 : 8);
      }
    }
    if (hud.wrongWay) {
      ctx.font = '900 34px ' + FONT; ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(225,6,0,0.92)';
      roundRect(ctx, W / 2 - 150, H * 0.42 - 30, 300, 60, 8); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText('WRONG WAY', W / 2, H * 0.42);
    }
    if (hud.centre) {
      ctx.font = '900 ' + (hud.centre.size || 64) + 'px ' + FONT; ctx.textAlign = 'center';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText(hud.centre.text, W / 2, H * 0.36);
      ctx.fillStyle = hud.centre.color || '#fff'; ctx.fillText(hud.centre.text, W / 2, H * 0.36);
    }
    // resuming after a pause: 3, 2, 1 with the game still frozen (at the top, so the road ahead stays in view)
    if (hud.resume) {
      const bw2 = 150, bh2 = 126, bx2 = W / 2 - bw2 / 2, by2 = top0;
      ctx.fillStyle = 'rgba(10,10,14,0.86)';
      roundRect(ctx, bx2, by2, bw2, bh2, 14); ctx.fill();
      ctx.fillStyle = '#e10600'; ctx.fillRect(bx2 + 16, by2 + bh2 - 28, bw2 - 32, 3);
      ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '900 80px ' + FONT;
      ctx.fillText(String(hud.resume), W / 2, by2 + 54);
      ctx.font = '800 13px ' + FONT; ctx.fillStyle = '#cfd3d8';
      ctx.fillText('GET READY', W / 2, by2 + bh2 - 12);
    }

    // ---- bottom dashboard (version 21: two glass panels; phones and narrow tablets: the slim one)
    const dstyle = TL ? (TL.dash === 'full' ? 'full' : 'slim') : 'full';
    if (hud.speed !== undefined && dstyle === 'slim') this.drawSlimDash(hud, TL);
    else if (hud.speed !== undefined) {
      let dcx, avail;
      if (TL) { dcx = TL.dashCx; avail = TL.dashW + 120; }
      else {
        // (in the middle, clear of the buttons up the right-hand side)
        const rightEdge = W - 172, left = 12;
        const full = (big ? 262 + 10 + 540 : 232 + 10 + 470);
        avail = Math.min(full, Math.max(300, rightEdge - left - 10));
        dcx = Math.max(W / 2, left + 10 + avail / 2);
        if (dcx + avail / 2 > rightEdge) dcx = rightEdge - avail / 2;
      }
      this.dashBox = this.drawDash21(hud, P, dcx, H, avail, big);
    }

  };

  /* Version 21: the dashboard - two glass panels side by side at the bottom (computers and tablets). Left: speed, the
     gear in a ring that fills with the revs, DRS and your tyres (or the pit limiter). Right: your position, the lap,
     the cars ahead and behind with the gaps and which way they are going (a race; the best laps otherwise), this lap,
     the last and the best, and the three sectors. dcx: the middle; avail: the width there is. */
  const GEAR_TH = [0, 82, 122, 158, 192, 226, 262, 298, 340];
  function dashGeo(dcx, H, avail, big) {
    const DW0 = big ? 262 : 232, RW0 = big ? 540 : 470, GAP0 = 10, DH0 = big ? 116 : 104;
    const k = Math.min(1, avail / (DW0 + GAP0 + RW0)), f = k * (big ? 1.12 : 1);
    const DW = Math.round(DW0 * k), RW = Math.round(RW0 * k), GAP = Math.round(GAP0 * k), DH = Math.round(DH0 * k);
    const x0 = Math.round(dcx - (DW + GAP + RW) / 2), y0 = Math.round(H - 14 - DH);
    return { x: x0, y: y0, dw: DW, rw: RW, rx: x0 + DW + GAP, h: DH, f: f, w: DW + GAP + RW };
  }
  // the parts of the left panel that change only now and then
  function drivePanel(ctx, hud, G, P) {
    const f = G.f, x = G.x, y = G.y;
    glassBox(ctx, x, y, G.dw, G.h, 12 * f);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    ctx.font = '700 ' + (13 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#a7adb4';
    ctx.fillText((hud.unit || 'KM/H').toLowerCase(), x + 16 * f + 98 * f + 10 * f, y + 10 * f + 34 * f);
    // the gear ring's track
    const gcx = x + G.dw - 16 * f - 23 * f, gcy = y + 10 * f + 23 * f, gr = 21.5 * f;
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'; ctx.lineWidth = 3 * f;
    ctx.beginPath(); ctx.arc(gcx, gcy, gr, 0, TAU); ctx.stroke();
    // the second row: DRS and the tyres, or the pit limiter
    const ry = y + 10 * f + 46 * f + 8 * f, rh = 28 * f, rx = x + 16 * f, rw = G.dw - 32 * f;
    if (hud.pit) {
      const on = Math.floor(performance.now() / 400) % 2;
      ctx.fillStyle = on ? '#2f7bff' : '#1f5ecf'; roundRect(ctx, rx, ry, rw, rh, 8 * f); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '900 ' + (13 * f).toFixed(1) + 'px ' + FONT; ctx.textAlign = 'center';
      ctx.fillText('Pit limiter', rx + rw / 2, ry + rh / 2 + 0.5);
      ctx.textAlign = 'left';
      return;
    }
    // DRS: grey (not yet), a green ring blinking (open it: the key), solid green (open)
    const st = hud.drs, avail = st === 'avail', open = st === 'open';
    const lbl = open ? 'DRS open' : avail && hud.drsKey ? 'DRS · ' + hud.drsKey : 'DRS';
    ctx.font = '900 ' + (13 * f).toFixed(1) + 'px ' + FONT;
    const dw = Math.max(56 * f, textW(ctx, lbl) + 24 * f);
    ctx.fillStyle = open ? P.good : avail ? alphaHex(P.good, 0.16) : 'rgba(255,255,255,0.08)';
    roundRect(ctx, rx, ry, dw, rh, 8 * f); ctx.fill();
    if (avail) {
      ctx.strokeStyle = Math.floor(performance.now() / 250) % 2 ? P.good : P.goodT; ctx.lineWidth = 2 * f;
      roundRect(ctx, rx + f, ry + f, dw - 2 * f, rh - 2 * f, 7 * f); ctx.stroke();
    }
    ctx.fillStyle = open ? '#04210c' : avail ? P.goodT : '#8d939b'; ctx.textAlign = 'center';
    ctx.fillText(lbl, rx + dw / 2, ry + rh / 2 + 0.5);
    ctx.textAlign = 'left';
    // tyres: the compound, how worn, a bar
    const t = hud.tyre;
    if (t) {
      const tx = rx + dw + 8 * f, tw = rw - dw - 8 * f;
      if (tw > 60 * f) {
        ctx.fillStyle = 'rgba(255,255,255,0.06)'; roundRect(ctx, tx, ry, tw, rh, 14 * f); ctx.fill();
        drawTyreIcon(ctx, tx + 6 * f + 9 * f, ry + rh / 2, 9 * f, t.c, false);
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.font = '800 ' + (13.5 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#f4f5f7';
        if (t.w === null || t.w === undefined) {
          const ty = F1.TYRES[t.c];
          ctx.fillText(ty ? ty.name : '', tx + 30 * f, ry + rh / 2 + 0.5);
        } else {
          const pct = Math.round(t.w * 100), txt = pct + '%';
          ctx.fillText(txt, tx + 30 * f, ry + rh / 2 + 0.5);
          const bx2 = tx + 30 * f + textW(ctx, txt) + 8 * f, bw2 = tx + tw - 12 * f - bx2;
          if (bw2 > 16 * f) {
            ctx.fillStyle = 'rgba(255,255,255,0.14)'; roundRect(ctx, bx2, ry + rh / 2 - 2.5 * f, bw2, 5 * f, 2.5 * f); ctx.fill();
            ctx.fillStyle = t.w > 0.85 ? P.bad : t.w > 0.6 ? '#ffd600' : '#f4f5f7';
            if (t.w > 0.01) { roundRect(ctx, bx2, ry + rh / 2 - 2.5 * f, Math.max(5 * f, bw2 * Math.min(1, t.w)), 5 * f, 2.5 * f); ctx.fill(); }
          }
        }
      }
    }
  }
  // ... and what changes all the time: the speed, the gear and the revs
  function driveLive(ctx, hud, G) {
    const f = G.f, x = G.x, y = G.y;
    ctx.textBaseline = 'middle'; ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff';
    ctx.font = 'italic 900 ' + (46 * f).toFixed(1) + 'px ' + FONT;
    ctx.fillText(String(hud.speed), x + 16 * f + 98 * f, y + 10 * f + 25 * f);
    const gcx = x + G.dw - 16 * f - 23 * f, gcy = y + 10 * f + 23 * f, gr = 21.5 * f;
    const g = parseInt(hud.gear, 10);
    if (g >= 1) {
      const lo = GEAR_TH[g - 1], hi = GEAR_TH[g] || 340, fr = F1.clamp(((hud.kmh || 0) - lo) / (hi - lo), 0.04, 1);
      ctx.strokeStyle = '#ffd600'; ctx.lineWidth = 3 * f; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(gcx, gcy, gr, -Math.PI / 2, -Math.PI / 2 + fr * TAU); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffd600'; ctx.font = '900 ' + (26 * f).toFixed(1) + 'px ' + FONT;
    ctx.fillText(String(hud.gear), gcx, gcy + 1);
    ctx.textAlign = 'left';
  }
  // the right panel's columns (x: left edge of the gaps; the times on the right)
  function raceCols(G) {
    const f = G.f, bx = G.rx + 128 * f, bw = G.rx + G.rw - 16 * f - bx, c1w = Math.round(bw * 0.53);
    return { bx: bx, bw: bw, c1x: bx, c1w: c1w, c2x: bx + c1w + 18 * f, c2w: bw - c1w - 18 * f, row: function (i) { return G.y + (12 + 11 + 22 * i) * f; } };
  }
  function racePanel(ctx, hud, G, P) {
    const f = G.f, x = G.rx, y = G.y, C = raceCols(G), race = hud.type === 'race';
    glassBox(ctx, x, y, G.rw, G.h, 12 * f);
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    // left: position (P13 of 16) and the lap; time trial (no one else): the lap
    const alone = !(hud.of > 1);
    const big = alone ? 'Lap ' + ((hud.lapsDone || 0) + 1) : hud.pos ? 'P' + hud.pos : '';
    let fs = (alone ? 30 : 40) * f;
    ctx.font = 'italic 900 ' + fs.toFixed(1) + 'px ' + FONT;
    while (fs > 12 && textW(ctx, big) > 108 * f) { fs -= 1; ctx.font = 'italic 900 ' + fs.toFixed(1) + 'px ' + FONT; }
    ctx.fillStyle = '#ffffff'; ctx.fillText(big, x + 16 * f, y + 30 * f);
    ctx.font = '700 ' + (13 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#a7adb4';
    ctx.fillText(alone ? sentence(hud.title || '') : 'of ' + hud.of, x + 16 * f, y + 60 * f);
    ctx.font = '800 ' + (13.5 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#f4f5f7';
    const lapLine = race && hud.laps ? (hud.fin ? 'Finished' : 'Lap ' + hud.myLap + ' of ' + hud.laps) : sentence(hud.lapText || '');
    let lf = 13.5 * f;
    while (lf > 8 && textW(ctx, lapLine) > 110 * f) { lf -= 0.5; ctx.font = '800 ' + lf.toFixed(1) + 'px ' + FONT; }
    ctx.fillText(lapLine, x + 16 * f, y + 80 * f);
    // the gaps' column: labels, team colour and code (the numbers are written live)
    const lab = function (t, cx, cy) { ctx.font = '700 ' + (12 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#a7adb4'; ctx.textAlign = 'left'; ctx.fillText(t, cx, cy); };
    const val = function (t, rx, cy, col) { ctx.font = '700 ' + (13.5 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = col || '#ffffff'; ctx.textAlign = 'right'; ctx.fillText(t, rx, cy); ctx.textAlign = 'left'; };
    if (race) {
      const G2 = hud.gaps || {};
      [['Ahead', G2.a], ['Behind', G2.b]].forEach(function (q, i) {
        const cy = C.row(i);
        lab(q[0], C.c1x, cy);
        if (q[1]) {
          ctx.fillStyle = q[1].col; roundRect(ctx, C.c1x + 50 * f, cy - 7 * f, 4 * f, 14 * f, 2 * f); ctx.fill();
          ctx.font = '800 ' + (14 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#ffffff'; ctx.fillText(q[1].code, C.c1x + 60 * f, cy);
        } else val('—', C.c1x + C.c1w - 18 * f, cy, '#6b7078');
      });
    } else {
      lab('Best', C.c1x, C.row(0)); val(hud.best || '—', C.c1x + C.c1w, C.row(0), hud.best && hud.bestPurple ? P.bestT : hud.best ? '#ffffff' : '#6b7078');
      lab('PB', C.c1x, C.row(1)); val(hud.pb || '—', C.c1x + C.c1w, C.row(1), hud.pb ? '#ffffff' : '#6b7078');
    }
    // the times' column (this lap is written live)
    if (hud.curDel) delTag(ctx, C.c2x, C.row(0), f); else lab('This lap', C.c2x, C.row(0));
    lab('Last', C.c2x, C.row(1)); val(hud.last || '—', C.c2x + C.c2w, C.row(1), hud.last ? '#ffffff' : '#6b7078');
    if (race) { lab('Best', C.c2x, C.row(2)); val(hud.best || '—', C.c2x + C.c2w, C.row(2), hud.best && hud.bestPurple ? P.bestT : hud.best ? '#ffffff' : '#6b7078'); }
    // the three sectors along the bottom
    const sy = y + G.h - 14 * f, sw = (C.bw - 12 * f) / 3, SC = { purple: P.best, green: P.good, yellow: P.yel };
    for (let i = 0; i < 3; i++) {
      const sc = hud.sectors ? hud.sectors[i] : null;
      ctx.fillStyle = sc ? SC[sc] : 'rgba(255,255,255,0.12)';
      roundRect(ctx, C.bx + i * (sw + 6 * f), sy, sw, 5 * f, 2.5 * f); ctx.fill();
    }
  }
  function raceLive(ctx, hud, G, P) {
    const f = G.f, C = raceCols(G);
    ctx.textBaseline = 'middle';
    // this lap
    const cy0 = C.row(0);
    if (hud.cur === 'OUT LAP') { ctx.font = '700 ' + (13.5 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#a7adb4'; ctx.textAlign = 'right'; ctx.fillText('Out lap', C.c2x + C.c2w, cy0); }
    else curTime(ctx, hud, C.c2x + C.c2w, cy0, Math.round(13.5 * f), 'right', true);
    ctx.textAlign = 'left';
    if (hud.type !== 'race' || !hud.gaps) return;
    // the gaps, and which way they are going: ▼ green = catching the car ahead; ▲ green = pulling away from the one behind
    [hud.gaps.a, hud.gaps.b].forEach(function (g, i) {
      if (!g) return;
      const cy = C.row(i), right = C.c1x + C.c1w;
      let col = '#ffffff', arrow = '';
      if (g.trend) {
        const good = i === 0 ? g.trend < 0 : g.trend > 0;
        arrow = g.trend < 0 ? '▼' : '▲'; col = good ? P.goodT : P.badT;
      }
      ctx.font = '900 ' + (11 * f).toFixed(1) + 'px ' + FONT; ctx.textAlign = 'right';
      if (arrow) { ctx.fillStyle = col; ctx.fillText(arrow, right, cy + 0.5); }
      const t = g.laps ? '+' + g.laps + (g.laps > 1 ? ' laps' : ' lap') : g.gap.toFixed(1) + ' s';
      ctx.font = '700 ' + (13.5 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = arrow ? col : '#ffffff';
      ctx.fillText(t, right - 16 * f, cy);
    });
    ctx.textAlign = 'left';
  }
  Renderer.prototype.drawDash21 = function (hud, P, dcx, H, avail, big) {
    const ctx = this.ctx, G = dashGeo(dcx, H, avail, big), solo = !!hud.solo;
    // (version 26, a daily challenge you drive alone: only the speed panel, in the middle - the challenge's box is the clock)
    if (solo) { G.x = Math.round(dcx - G.dw / 2); G.rx = G.x + G.dw; G.rw = 0; G.w = G.dw; }
    if (this.tilesOn) {
      // (stored: each panel and what changes only now and then kept as a picture; the numbers that change all the time
      // are written over it)
      const t = performance.now(), sec = hud.sectors || [], ty = hud.tyre;
      const dk = [G.dw, G.h, G.f, hud.unit, hud.pit ? Math.floor(t / 400) % 2 : '-', hud.drs, hud.drs === 'avail' ? Math.floor(t / 250) % 2 + (hud.drsKey || '') : '',
        ty ? ty.c + (ty.w === null || ty.w === undefined ? '' : Math.round(ty.w * 100)) : '', P.cb ? 1 : 0].join(',');
      this.stored('dashL', dk, G.x, G.y, G.dw, G.h, function (g) { drivePanel(g, hud, G, P); });
      const gp = hud.gaps || {};
      const rk = [G.rw, G.h, G.f, hud.type, hud.pos, hud.of, hud.myLap, hud.laps, hud.fin ? 1 : 0, hud.lapText, hud.lapsDone, hud.title, sec[0], sec[1], sec[2],
        hud.last, hud.best, hud.pb, hud.bestPurple ? 1 : 0, hud.curDel ? 1 : 0, gp.a ? gp.a.code + gp.a.col : '-', gp.b ? gp.b.code + gp.b.col : '-', P.cb ? 1 : 0].join(',');
      if (!solo) this.stored('dashR', rk, G.rx, G.y, G.rw, G.h, function (g) { racePanel(g, hud, G, P); });
    } else { drivePanel(ctx, hud, G, P); if (!solo) racePanel(ctx, hud, G, P); }
    driveLive(ctx, hud, G);
    if (!solo) raceLive(ctx, hud, G, P);
    // above the dashboard: the gap to the ghost (over the right panel), the slipstream (over the left one)
    if (hud.delta) {
      const f = G.f;
      hud.delta.color = cbCol(hud.delta.color);
      ctx.font = 'italic 900 ' + (22 * f).toFixed(1) + 'px ' + FONT;
      const dw = textW(ctx, hud.delta.text) + 92 * f, dh = 36 * f, dx = G.rx + G.rw / 2 - dw / 2, dy = G.y - dh - 8 * f;
      glassBox(ctx, dx, dy, dw, dh, 10 * f);
      ctx.fillStyle = hud.delta.color; roundRect(ctx, dx + 10 * f, dy + 7 * f, 4 * f, dh - 14 * f, 2 * f); ctx.fill();
      ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = '700 ' + (12 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = '#a7adb4';
      ctx.fillText('Ghost', dx + 22 * f, dy + dh / 2);
      ctx.textAlign = 'right'; ctx.font = 'italic 900 ' + (22 * f).toFixed(1) + 'px ' + FONT; ctx.fillStyle = hud.delta.color;
      ctx.fillText(hud.delta.text, dx + dw - 14 * f, dy + dh / 2 + 1);
      ctx.textAlign = 'left';
    }
    if (hud.tow) this.drawTow(G.x + G.dw, G.y - 8 * G.f, 1.05 * G.f);
    if (hud.grade) this.drawGrade(G.x + G.dw - (hud.tow ? 132 * G.f : 0), G.y - 8 * G.f, 1.05 * G.f, hud.grade);
    if (hud.flood || hud.wind) this.drawDamSigns(G.x, G.y - 8 * G.f - (hud.grade || hud.tow ? 30 * G.f : 0), 1.05 * G.f, hud);
    return G;
  };
  /* Version 26, The Dam: signs on top of the dashboard (l = left edge, b = bottom): the floodgates (amber, flashing:
     about to open; blue: open - water at the bottom of the spillway) and the wind on the bridge (an arrow the way it
     pushes, and how strong). */
  Renderer.prototype.drawDamSigns = function (l, b, k, hud) {
    const ctx = this.ctx, h = Math.round(22 * k), f = Math.round(11 * k), now = performance.now() / 1000;
    let x = l;
    const pill = function (w, col) { ctx.fillStyle = 'rgba(10,10,14,0.88)'; roundRect(ctx, x, b - h, w, h, 6 * k); ctx.fill(); ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke(); };
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (hud.flood) {
      const open = hud.flood === 'open', col = open ? '#3fa9ff' : '#ffb000', txt = open ? 'FLOODGATES OPEN' : 'FLOODGATES';
      const on = open || now % 0.8 < 0.45;
      ctx.font = '800 ' + f + 'px ' + FONT;
      const w = textW(ctx, txt) + 34 * k;
      pill(w, col);
      // waves
      ctx.strokeStyle = on ? col : '#5a5f66'; ctx.lineWidth = 1.6 * k; ctx.lineCap = 'round';
      for (let i = 0; i < 2; i++) {
        const y = b - h / 2 - 3 * k + i * 6 * k;
        ctx.beginPath(); ctx.moveTo(x + 7 * k, y);
        ctx.quadraticCurveTo(x + 10 * k, y - 3 * k, x + 13 * k, y); ctx.quadraticCurveTo(x + 16 * k, y + 3 * k, x + 19 * k, y); ctx.stroke();
      }
      ctx.fillStyle = on ? '#fff' : '#9aa0a8'; ctx.fillText(txt, x + 25 * k, b - h / 2 + 0.5);
      x += w + 6 * k;
    }
    if (hud.wind) {
      const txt = 'WIND', bars = hud.wind.k > 0.75 ? 3 : hud.wind.k > 0.45 ? 2 : 1;
      ctx.font = '800 ' + f + 'px ' + FONT;
      const w = textW(ctx, txt) + 54 * k;
      pill(w, '#e8f6ff');
      // the arrow: the way the wind pushes, as it looks on the screen
      ctx.save(); ctx.translate(x + 13 * k, b - h / 2); ctx.rotate(hud.wind.a + (this.cam.rot || 0));
      ctx.fillStyle = '#e8f6ff'; ctx.beginPath(); ctx.moveTo(6.5 * k, 0); ctx.lineTo(-3 * k, -5 * k); ctx.lineTo(-1 * k, 0); ctx.lineTo(-3 * k, 5 * k); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.fillText(txt, x + 24 * k, b - h / 2 + 0.5);
      for (let i = 0; i < 3; i++) { ctx.fillStyle = i < bars ? '#e8f6ff' : 'rgba(255,255,255,0.2)'; ctx.fillRect(x + w - 18 * k + i * 4.5 * k, b - h / 2 + 4 * k - (i + 1) * 3 * k, 3 * k, (i + 1) * 3 * k); }
    }
  };
  /* Version 26, hills: how steep it is - a small sign on top of the dashboard, like a road sign: a slope and its
     gradient (down in orange, up in blue). r = its right edge, b = its bottom. */
  Renderer.prototype.drawGrade = function (r, b, k, g) {
    const ctx = this.ctx, h = Math.round(22 * k), f = Math.round(12 * k), down = g < 0;
    const txt = (down ? '\u2212' : '+') + Math.abs(g) + '%', col = down ? '#ff9a4d' : '#6ec1ff';
    ctx.font = 'italic 900 ' + f + 'px ' + FONT;
    const w = textW(ctx, txt) + 36 * k, x = r - w, y = b - h;
    ctx.fillStyle = 'rgba(10,10,14,0.88)'; roundRect(ctx, x, y, w, h, 6 * k); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.stroke();
    // the slope: a wedge, high on the left going down to the right (or up)
    const ix = x + 7 * k, iy = y + h / 2 + 5 * k, iw = 16 * k, ih = 9 * k;
    ctx.fillStyle = col; ctx.beginPath();
    if (down) { ctx.moveTo(ix, iy - ih); ctx.lineTo(ix + iw, iy); ctx.lineTo(ix, iy); }
    else { ctx.moveTo(ix, iy); ctx.lineTo(ix + iw, iy - ih); ctx.lineTo(ix + iw, iy); }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, x + 27 * k, y + h / 2 + 0.5);
  };

  /* Your tyres: a small sign on top of the dashboard's left-hand end (l = left edge, b = bottom): the compound and,
     with tyre wear on, how much is left (green, then yellow, red when they are nearly gone). */
  Renderer.prototype.drawTyrePill = function (l, b, k, t, named) {
    const ctx = this.ctx, h = Math.round(22 * k), f = Math.round(11 * k), ty = F1.TYRES[t.c];
    if (!ty) return;
    ctx.font = '800 ' + f + 'px ' + FONT;
    const name = named ? ty.name.toUpperCase() : '';
    const left = t.w === null ? null : Math.max(0, Math.round((1 - t.w) * 100));
    const nameW = name ? textW(ctx, name) + 8 * k : 0, barW = left === null ? 0 : 34 * k, pctW = left === null ? 0 : textW(ctx, '100%') + 6 * k;
    const w = 26 * k + nameW + (left === null ? 2 * k : barW + 6 * k + pctW), x = l, y = b - h;
    ctx.fillStyle = 'rgba(10,10,14,0.88)';
    roundRect(ctx, x, y, w, h, 6 * k); ctx.fill();
    drawTyreIcon(ctx, x + 12 * k, y + h / 2, 7.2 * k, t.c, false);
    let cx = x + 23 * k;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    if (name) { ctx.fillStyle = '#e9edf1'; ctx.fillText(name, cx, y + h / 2 + 0.5); cx += nameW; }
    if (left !== null) {
      const col = left > 40 ? '#19c94a' : left > 15 ? '#ffd600' : '#ff3b30';
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; roundRect(ctx, cx, y + h / 2 - 2.5 * k, barW, 5 * k, 2.5 * k); ctx.fill();
      ctx.fillStyle = col; roundRect(ctx, cx, y + h / 2 - 2.5 * k, Math.max(2, barW * left / 100), 5 * k, 2.5 * k); ctx.fill();
      ctx.fillStyle = col; ctx.fillText(left + '%', cx + barW + 5 * k, y + h / 2 + 0.5);
    }
  };

  /* "SLIPSTREAM": a small sign sitting on top of the dashboard's right-hand end (r = right edge, b = bottom). */
  Renderer.prototype.drawTow = function (r, b, k) {
    const ctx = this.ctx, h = Math.round(22 * k), f = Math.round(11 * k);
    ctx.font = '800 ' + f + 'px ' + FONT;
    const tw = textW(ctx, 'SLIPSTREAM'), w = tw + 34 * k, x = r - w, y = b - h;
    ctx.fillStyle = 'rgba(10,10,14,0.88)';
    roundRect(ctx, x, y, w, h, 6 * k); ctx.fill();
    ctx.strokeStyle = '#4fc3ff'; ctx.lineWidth = 1.5; ctx.stroke();
    // three lines of moving air
    const t = (performance.now() / 300) % 1;
    ctx.strokeStyle = '#4fc3ff'; ctx.lineWidth = 1.6 * k; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const yy = y + h / 2 + (i - 1) * 4.5 * k, o = ((t + i * 0.33) % 1) * 3 * k;
      ctx.beginPath(); ctx.moveTo(x + 7 * k + o, yy); ctx.lineTo(x + (i === 1 ? 17 : 14) * k + o, yy); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    ctx.fillStyle = '#bfe9ff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('SLIPSTREAM', x + 25 * k, y + h / 2 + 0.5);
  };

  /* Phones: a slim dashboard that fits between the two thumbs. (DRS is shown on its own button.) */
  Renderer.prototype.drawSlimDash = function (hud, TL) {
    const ctx = this.ctx, H = this.h;
    const bw = TL.dashW, bh = 56, bx = TL.dashX, by = H - bh - 8;
    // gap to the ghost, just above
    if (hud.delta) {
      ctx.font = '900 18px ' + FONT;
      const dw = textW(ctx, hud.delta.text) + 70, dx = TL.dashCx - dw / 2, dy = by - 32;
      ctx.fillStyle = 'rgba(10,10,14,0.88)';
      roundRect(ctx, dx, dy, dw, 27, 6); ctx.fill();
      ctx.fillStyle = hud.delta.color; ctx.fillRect(dx, dy, 4, 27);
      ctx.textAlign = 'left'; ctx.font = '800 10px ' + FONT; ctx.fillStyle = '#9aa1a8';
      ctx.fillText('GHOST', dx + 11, dy + 14);
      ctx.textAlign = 'right'; ctx.font = '900 18px ' + FONT; ctx.fillStyle = hud.delta.color;
      ctx.fillText(hud.delta.text, dx + dw - 10, dy + 14.5);
    }
    if (hud.tow) this.drawTow(bx + bw, by - 6, 0.86);
    if (hud.grade) this.drawGrade(bx + bw - (hud.tow ? 108 : 0), by - 6, 0.86, hud.grade);
    if (hud.flood || hud.wind) this.drawDamSigns(bx, by - 6 - (hud.tyre ? 26 : 0), 0.86, hud);      // (version 26, The Dam)
    if (hud.tyre) this.drawTyrePill(bx, by - 6, 0.86, hud.tyre, false);
    if (this.tilesOn) {
      // (stored: the box and what changes only now and then kept as a picture, the numbers written over it)
      const sec = hud.sectors || [], gaps = !!(hud.gaps && (hud.gaps.a || hud.gaps.b));
      const key = [bw, hud.unit, hud.pit ? Math.floor(performance.now() / 400) % 2 : '-', sec[0], sec[1], sec[2], hud.posText, hud.lapText,
        gaps ? 'g' : (hud.best || '') + '|' + (hud.pb || '') + (hud.bestPurple ? 'p' : '')].join(',');
      this.stored('slim', key, bx, by, bw, bh, function (g) { slimPanel(g, hud, bx, by, bw, bh); });
    } else slimPanel(ctx, hud, bx, by, bw, bh);
    slimLive(ctx, hud, bx, by, bw, bh);
  };
  /* Phones: the slim dashboard's box and what changes only now and then (sectors, unit or pit limiter, position, lap,
     the best lap when there is room) ... */
  function slimPanel(ctx, hud, bx, by, bw, bh) {
    glassBox(ctx, bx, by, bw, bh, 12);                // (version 21: the glass look)
    // the three sectors: thin bars along the top edge
    if (hud.sectors) {
      const P = hudPal(), SC = { purple: P.best, green: P.good, yellow: P.yel }, sw = (bw - 24 - 8) / 3;
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = hud.sectors[i] ? SC[hud.sectors[i]] : 'rgba(255,255,255,0.1)';
        roundRect(ctx, bx + 12 + i * (sw + 4), by + 5, sw, 4, 2); ctx.fill();
      }
    }
    ctx.textAlign = 'left';
    if (hud.pit) {
      ctx.font = '800 10px ' + FONT; ctx.fillStyle = Math.floor(performance.now() / 400) % 2 ? '#6ea2ff' : '#2f7bff';
      ctx.fillText('PIT', bx + 100, by + 22);
      ctx.fillText('LIMIT', bx + 100, by + 34);
    } else {
      ctx.font = '700 10px ' + FONT; ctx.fillStyle = '#a7adb4';
      ctx.fillText((hud.unit || 'KM/H').toLowerCase(), bx + 102, by + 33);
    }
    // position
    ctx.textAlign = 'right'; ctx.font = 'italic 900 21px ' + FONT; ctx.fillStyle = '#fff';
    ctx.fillText(hud.pos ? 'P' + hud.pos + (hud.of > 1 ? ' / ' + hud.of : '') : hud.posText || '', bx + bw - 12, by + 27);
    // bottom line: lap, and the best lap when there is room (races: the live gaps instead, with the numbers)
    const lapTxt = sentence(hud.lapText || '');
    ctx.font = '700 11px ' + FONT; ctx.textAlign = 'left'; ctx.fillStyle = '#cfd3d8';
    ctx.fillText(lapTxt, bx + 12, by + 46);
    const lapW = textW(ctx, lapTxt);
    const best = hud.best ? 'Best ' + hud.best : hud.pb ? 'PB ' + hud.pb : '';
    if (!(hud.gaps && (hud.gaps.a || hud.gaps.b)) && best) {
      ctx.font = '700 11px ' + FONT;
      const l = bx + 12 + lapW + 12, r = bx + bw - 12 - 62 - 12;
      if (r - l >= textW(ctx, best)) {
        ctx.textAlign = 'center'; ctx.fillStyle = hud.best && hud.bestPurple ? hudPal().bestT : hud.best ? '#cfd3d8' : hudPal().goodT;
        ctx.fillText(best, (l + r) / 2, by + 46);
      }
    }
  }
  /* ... and what changes all the time: gear, speed, the current lap time, the live gaps. */
  function slimLive(ctx, hud, bx, by, bw, bh) {
    ctx.textAlign = 'center'; ctx.font = '900 24px ' + FONT; ctx.fillStyle = '#ffd600';
    ctx.fillText(String(hud.gear), bx + 22, by + 28);
    ctx.textAlign = 'right'; ctx.font = 'italic 900 30px ' + FONT; ctx.fillStyle = '#fff';
    ctx.fillText(String(hud.speed), bx + 96, by + 28);
    ctx.font = '700 11px ' + FONT;
    const lapW = textW(ctx, sentence(hud.lapText || ''));
    const curW = hud.solo ? 0 : curTime(ctx, hud, bx + bw - 12, by + 46, 12, 'right');     // (version 26: a daily challenge's box is the clock)
    ctx.font = '700 12px ' + FONT;
    if (hud.gaps && (hud.gaps.a || hud.gaps.b)) {
      // races: the live gaps in the middle of the bottom line (ahead · behind)
      const l = bx + 12 + lapW + 10, r = bx + bw - 12 - curW - 10;
      const parts = [hud.gaps.a, hud.gaps.b].filter(function (g) { return !!g; });
      let f = 11;
      const width = function () { ctx.font = '800 ' + f + 'px ' + FONT; let w = 0; for (let i = 0; i < parts.length; i++) w += textW(ctx, parts[i].text); return w + (parts.length > 1 ? textW(ctx, '  ·  ') : 0); };
      while (f > 8 && width() > r - l) f--;
      let x = (l + r) / 2 - width() / 2;
      ctx.textAlign = 'left';
      for (let i = 0; i < parts.length; i++) {
        if (i) { ctx.fillStyle = '#6b7079'; ctx.fillText('  ·  ', x, by + 46); x += textW(ctx, '  ·  '); }
        ctx.fillStyle = parts[i].color; ctx.fillText(parts[i].text, x, by + 46); x += textW(ctx, parts[i].text);
      }
    }
    ctx.textAlign = 'left';
  }

  /* A tyre: a ring in the compound's colour (soft red, medium yellow, hard white, intermediate green, wet blue) with
     its letter in the middle when there is room. onLight: drawn on a light background (your row in the tower). */
  function drawTyreIcon(ctx, x, y, r, k, onLight) {
    const ty = F1.TYRES[k];
    if (!ty) return;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#16161c'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.32); ctx.strokeStyle = ty.col; ctx.stroke();
    if (onLight) { ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.beginPath(); ctx.arc(x, y, r + ctx.lineWidth, 0, Math.PI * 2); ctx.stroke(); }
    if (r >= 5.5) {
      ctx.font = '900 ' + Math.round(r * 1.05) + 'px ' + FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = ty.col; ctx.fillText(k, x, y + 0.5);
    }
  }

  /* Break a line of text into lines no wider than maxW (the context's current font), of about the same length
     (so the last line is not one lonely word). */
  function wrapText(ctx, text, maxW) {
    const words = String(text).split(' ');
    const wrap = function (w) {
      const lines = [];
      let cur = '';
      for (let i = 0; i < words.length; i++) {
        const t = cur ? cur + ' ' + words[i] : words[i];
        if (cur && textW(ctx, t) > w) { lines.push(cur); cur = words[i]; } else cur = t;
      }
      if (cur) lines.push(cur);
      return lines;
    };
    let best = wrap(maxW);
    if (best.length > 1) {
      for (let w = maxW * 0.94; w > maxW * 0.45; w -= maxW * 0.06) {
        const l = wrap(w);
        if (l.length > best.length) break;
        best = l;
      }
    }
    return best;
  }

  /* Small car preview for menus. */
  Renderer.carPreview = function (canvas, team) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 96, h = canvas.clientHeight || 34;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const sc = Math.min(w / 5.8, h / 2.2);
    ctx.translate(w / 2, h / 2);
    ctx.scale(sc, sc);
    drawCarLocal(ctx, team, 0, false);
  };

  /* A track's picture for the menus. T: a built track, or just its outline (F1.trackOutline). */
  Renderer.trackPreview = function (canvas, T, o) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), lw = o && o.lw ? o.lw : 2.5, glow = o && o.lw ? o.lw * 2.2 : 6;   // (version 21: o.lw, thicker lines for a big map)
    const w = canvas.clientWidth || 160, h = canvas.clientHeight || 110;
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const b = T.bounds, bw = b.maxX - b.minX, bh = b.maxY - b.minY;
    const sc = Math.min((w - 16) / bw, (h - 16) / bh);
    const ox = (w - bw * sc) / 2 - b.minX * sc, oy = (h - bh * sc) / 2 - b.minY * sc;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i <= T.n; i += 4) { const k = i % T.n; const x = T.x[k] * sc + ox, y = T.y[k] * sc + oy; if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = glow; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.stroke();
    // the start / finish line: a small chequered stripe across the track line, as on the map in a session.
    // Its squares are a little smaller on a small picture (a phone's track list) and a little bigger on a big one.
    const n = T.n, h0 = T.hd ? T.hd[0] : Math.atan2(T.y[2] - T.y[n - 2], T.x[2] - T.x[n - 2]);
    const m = Math.min(w, h), q = m < 60 ? 1.5 : m < 130 ? 2 : 2.5;
    ctx.save();
    ctx.translate(T.x[0] * sc + ox, T.y[0] * sc + oy);
    ctx.rotate(h0);
    ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillRect(-q - 1, -3 * q - 1, 2 * q + 2, 6 * q + 2);
    for (let a = 0; a < 2; a++) for (let c = 0; c < 6; c++) {
      ctx.fillStyle = (a + c) % 2 ? '#111' : '#fff';
      ctx.fillRect(-q + a * q, -3 * q + c * q, q, q);
    }
    ctx.restore();
  };

  Renderer.lerpAngle = lerpAngle;
  window.Renderer = Renderer;
})();
