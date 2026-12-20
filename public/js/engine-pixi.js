/* Version 32: the new drawing engine (trial; only with ?engine=pixi - see engine.js).
   The track's static world - what the stored tiles hold: the ground, grass, run-off, gravel, barriers, pit lane, tarmac,
   kerbs and lines, and the trees, buildings, stands and landmarks around - is drawn on the graphics chip with WebGL,
   through PixiJS, on a canvas under the game's own. The game's drawing (render.js) then does everything else on top,
   exactly as it does over the tiles: cars, smoke, spray, rain, skid marks, flags, lights, the dashboard.
   How: once per track, the game prepares the track again for the engine and its own painting code (paintTile, over the
   whole track) is run against a recorder instead of a canvas. The recorder keeps every shape it is asked to fill or
   stroke, with its colour or texture, in order. Those shapes become triangles (PixiJS's own shape code makes them), cut
   at the edges of 200 m squares of ground: each square is one block of triangles on the graphics chip, every layer in
   the order painted, so each picture draws only the few squares in view, one call each. Nothing is painted while you
   drive. The look comes from the same code as the tiles', so it is the same look.
   Each layer is drawn once over the ground even where its shapes overlap (as a canvas fills a shape): every layer has
   its own depth, and the graphics chip draws a layer only where it hasn't drawn that layer already.
   Rain: the painting is recorded twice, dry and wet; each corner of each triangle carries both colours, and the graphics
   chip mixes them by the track's wetness each picture (the darker tarmac, the darkening of everything off the track). */
(function () {
  'use strict';
  const PX = window.PIXI;
  if (!PX || !window.EngineSwitch) return;
  const TOL = 0.02;             // (metres: how closely curves are followed - under a screen pixel at the closest zoom)
  const CELL = 200;             // (metres: the squares of ground the static world is cut into, each drawn only when in view)
  const TEXT_K = 40;            // (writing on the ground is drawn this many pixels to the metre, to stay sharp up close)
  const I6 = [1, 0, 0, 1, 0, 0];

  /* ---- 1. the recorder: a pretend 2D canvas that keeps what is drawn on it ---- */
  const PROPS = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'globalAlpha', 'imageSmoothingEnabled',
    'imageSmoothingQuality', 'font', 'textAlign', 'textBaseline', 'lineDashOffset', 'globalCompositeOperation', 'shadowBlur', 'shadowColor', 'filter'];
  function mul(m, n) {
    return [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
      m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  }
  function Rec(measure) {
    this.ops = [];
    this.warn = {};
    this.st = { m: I6, fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter',
      miterLimit: 10, globalAlpha: 1, imageSmoothingEnabled: true, imageSmoothingQuality: 'low', font: '10px sans-serif',
      textAlign: 'start', textBaseline: 'alphabetic', lineDashOffset: 0, globalCompositeOperation: 'source-over', shadowBlur: 0,
      shadowColor: 'rgba(0,0,0,0)', filter: 'none', dash: [], clip: null, screen: false };
    this.stack = [];
    this.cur = [];                // the path being built: steps as numbers (as engine.js keeps a Path2D's), with
    this.curM = null;             // 11 + 6 numbers wherever the transform changes (a canvas applies each step's own)
    this.canvas = { width: 4096, height: 4096 };
    this.mc = measure;
  }
  PROPS.forEach(function (k) {
    Object.defineProperty(Rec.prototype, k, { get: function () { return this.st[k]; }, set: function (v) { this.st[k] = v; } });
  });
  const R_ = Rec.prototype;
  R_.note = function (what) { this.warn[what] = (this.warn[what] || 0) + 1; };
  R_.save = function () { const s = Object.assign({}, this.st); s.dash = this.st.dash.slice(); this.stack.push(s); };
  R_.restore = function () { if (this.stack.length) this.st = this.stack.pop(); };
  R_.setTransform = function (a, b, c, d, e, f) {
    if (a && typeof a === 'object') { f = a.f; e = a.e; d = a.d; c = a.c; b = a.b; a = a.a; }
    this.st.m = [a, b, c, d, e, f];
    this.st.screen = a === 1 && b === 0 && c === 0 && d === 1 && e === 0 && f === 0;
  };
  R_.resetTransform = function () { this.setTransform(1, 0, 0, 1, 0, 0); };
  R_.transform = function (a, b, c, d, e, f) { this.st.m = mul(this.st.m, [a, b, c, d, e, f]); this.st.screen = false; };
  R_.translate = function (x, y) { this.transform(1, 0, 0, 1, x, y); };
  R_.rotate = function (t) { const c = Math.cos(t), s = Math.sin(t); this.transform(c, s, -s, c, 0, 0); };
  R_.scale = function (x, y) { this.transform(x, 0, 0, y, 0, 0); };
  R_.getTransform = function () { const m = this.st.m; return new DOMMatrix([m[0], m[1], m[2], m[3], m[4], m[5]]); };
  R_.beginPath = function () { this.cur = []; this.curM = null; };
  const NARG = [0, 2, 2, 6, 4, 6, 5, 8, 4, 0, 1, 6];
  [['moveTo', 1], ['lineTo', 2], ['bezierCurveTo', 3], ['quadraticCurveTo', 4], ['arc', 5], ['arcTo', 6], ['ellipse', 7], ['rect', 8], ['roundRect', 8]].forEach(function (s) {
    const code = s[1], n = NARG[code];
    R_[s[0]] = function () {
      const m = this.st.m, c = this.cur;
      if (m !== this.curM) { c.push(11, m[0], m[1], m[2], m[3], m[4], m[5]); this.curM = m; }
      c.push(code);
      for (let k = 0; k < n; k++) c.push(+arguments[k] || 0);
    };
  });
  R_.closePath = function () { this.cur.push(9); };
  R_.shape = function (path) {
    if (path && typeof path === 'object') {
      if (!path.c) this.note(path.svg ? 'shape from text' : 'shape not recorded');
      return { c: path.c || [], adds: path.adds || null, m: this.st.m };
    }
    return { c: this.cur.slice(), adds: null, m: null };
  };
  R_.base = function (k) {
    const s = this.st;
    if (s.globalCompositeOperation !== 'source-over') this.note('blend ' + s.globalCompositeOperation);
    if (s.shadowBlur > 0) this.note('shadow');
    if (s.filter && s.filter !== 'none') this.note('filter');
    return { k: k, a: s.globalAlpha, sm: s.imageSmoothingEnabled, clip: s.clip };
  };
  R_.fill = function (a, rule) {
    const o = this.base('fill'), path = a && typeof a === 'object' ? a : null;
    if ((path ? rule : a) === 'evenodd') this.note('evenodd');
    o.p = this.shape(path); o.s = this.st.fillStyle; o.m = this.st.m;
    this.ops.push(o);
  };
  R_.stroke = function (a) {
    const o = this.base('stroke'), s = this.st;
    o.p = this.shape(a && typeof a === 'object' ? a : null); o.s = s.strokeStyle;
    o.w = s.lineWidth; o.cap = s.lineCap; o.join = s.lineJoin; o.ml = s.miterLimit; o.dash = s.dash.slice(); o.doff = s.lineDashOffset; o.m = s.m;
    this.ops.push(o);
  };
  R_.fillRect = function (x, y, w, h) {
    const o = this.base(this.st.screen ? 'screen' : 'fill');
    o.p = { c: [8, x, y, w, h], adds: null, m: this.st.m }; o.s = this.st.fillStyle; o.m = this.st.m;
    this.ops.push(o);
  };
  R_.strokeRect = function (x, y, w, h) {
    const keep = this.cur, km = this.curM;
    this.cur = []; this.curM = null; this.rect(x, y, w, h); this.stroke();
    this.cur = keep; this.curM = km;
  };
  R_.clearRect = function () { this.note('clearRect'); };
  R_.clip = function (a) {
    this.st.clip = { prev: this.st.clip, p: this.shape(a && typeof a === 'object' ? a : null), id: Rec.clipId = (Rec.clipId || 0) + 1 };
  };
  R_.drawImage = function (img) {
    const o = this.base('img');
    o.img = img; o.args = Array.prototype.slice.call(arguments, 1); o.m = this.st.m;
    this.ops.push(o);
  };
  R_.fillText = function (t, x, y) {
    const o = this.base('text'), s = this.st;
    o.t = String(t); o.x = x; o.y = y; o.m = s.m; o.font = s.font; o.s = s.fillStyle; o.align = s.textAlign; o.baseline = s.textBaseline;
    this.ops.push(o);
  };
  R_.strokeText = function () { this.note('strokeText'); };
  R_.setLineDash = function (d) { this.st.dash = (d || []).slice(); };
  R_.getLineDash = function () { return this.st.dash.slice(); };
  R_.measureText = function (t) { this.mc.font = this.st.font; return this.mc.measureText(t); };
  R_.createPattern = function (a, b) { return this.mc.createPattern(a, b); };
  R_.createLinearGradient = function (a, b, c, d) { return this.mc.createLinearGradient(a, b, c, d); };
  R_.createRadialGradient = function (a, b, c, d, e, f) { return this.mc.createRadialGradient(a, b, c, d, e, f); };
  R_.isPointInPath = function () { return false; };

  /* ---- 2. shapes into points (in metres, with every transform applied) ---- */
  function tx(m, x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  function scaleOf(m) { return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; }
  function newS() { return { sub: null, cx: 0, cy: 0, sx: 0, sy: 0, has: false, m: null }; }
  // out: [{ p: [x0, y0, x1, y1, ...], closed }]
  function flatten(shape, out) {
    const S = newS();
    walk(shape.c, shape.adds, shape.m, S, out);
    if (S.sub && S.sub.p.length >= 4) out.push(S.sub);
    return out;
  }
  function start(S, out, x, y, m) {
    if (S.sub && S.sub.p.length >= 4) out.push(S.sub);
    const q = tx(m, x, y);
    S.sub = { p: [q[0], q[1]], closed: false };
    S.cx = x; S.cy = y; S.sx = x; S.sy = y; S.has = true; S.m = m;
  }
  function lineTo(S, out, x, y, m) {
    if (!S.has) { start(S, out, x, y, m); return; }
    const q = tx(m, x, y);
    S.sub.p.push(q[0], q[1]);
    S.cx = x; S.cy = y;
  }
  function closeS(S, out, m) {
    // closed: the next step starts a new part from where this one began
    if (S.has && S.sub) {
      S.sub.closed = true; out.push(S.sub);
      const q = tx(S.m || m, S.sx, S.sy);
      S.sub = { p: [q[0], q[1]], closed: false }; S.cx = S.sx; S.cy = S.sy;
    }
  }
  function rectS(S, out, m, x, y, w, h) {
    // a rectangle: a closed part of its own, and a new part starting at its corner
    start(S, out, x, y, m); lineTo(S, out, x + w, y, m); lineTo(S, out, x + w, y + h, m); lineTo(S, out, x, y + h, m);
    S.sub.closed = true; out.push(S.sub);
    const q = tx(m, x, y);
    S.sub = { p: [q[0], q[1]], closed: false }; S.cx = x; S.cy = y; S.sx = x; S.sy = y; S.has = true; S.m = m;
  }
  function curveS(S, out, m, cubic, a, b, c, d, e, f) {
    if (!S.has) start(S, out, a, b, m);
    const x0 = S.cx, y0 = S.cy, sc = scaleOf(m);
    const len = cubic ? Math.hypot(a - x0, b - y0) + Math.hypot(c - a, d - b) + Math.hypot(e - c, f - d) : Math.hypot(a - x0, b - y0) + Math.hypot(c - a, d - b);
    const n = Math.max(2, Math.min(64, Math.ceil(Math.sqrt(len * sc / TOL) / 2)));
    for (let s = 1; s <= n; s++) {
      const t = s / n, u = 1 - t;
      if (cubic) lineTo(S, out, u * u * u * x0 + 3 * u * u * t * a + 3 * u * t * t * c + t * t * t * e, u * u * u * y0 + 3 * u * u * t * b + 3 * u * t * t * d + t * t * t * f, m);
      else lineTo(S, out, u * u * x0 + 2 * u * t * a + t * t * c, u * u * y0 + 2 * u * t * b + t * t * d, m);
    }
  }
  function arcS(S, out, m, x, y, rx, ry, rot, a0, a1, ccw) {
    let sw = a1 - a0;
    const TAU = Math.PI * 2;
    if (!ccw) { if (sw >= TAU) sw = TAU; else { sw = sw % TAU; if (sw < 0) sw += TAU; } }
    else { if (sw <= -TAU) sw = -TAU; else { sw = sw % TAU; if (sw > 0) sw -= TAU; } }
    const rr = Math.max(Math.abs(rx), Math.abs(ry)) * scaleOf(m);
    const step = rr > TOL ? 2 * Math.acos(Math.max(-1, 1 - TOL / rr)) : Math.PI / 2;
    const n = Math.max(1, Math.min(360, Math.ceil(Math.abs(sw) / Math.max(step, 0.005))));
    const cr = Math.cos(rot), sr = Math.sin(rot);
    for (let s = 0; s <= n; s++) {
      const t = a0 + sw * s / n, ex = rx * Math.cos(t), ey = ry * Math.sin(t);
      const px = x + ex * cr - ey * sr, py = y + ex * sr + ey * cr;
      if (s === 0 && !S.has) start(S, out, px, py, m); else lineTo(S, out, px, py, m);
    }
  }
  function arcToS(S, out, m, x1, y1, x2, y2, r) {
    // a straight line, then the arc of radius r that touches both lines
    if (!S.has) { start(S, out, x1, y1, m); return; }
    const x0 = S.cx, y0 = S.cy;
    const v1x = x0 - x1, v1y = y0 - y1, v2x = x2 - x1, v2y = y2 - y1;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    const cross = v1x * v2y - v1y * v2x;
    if (l1 < 1e-9 || l2 < 1e-9 || Math.abs(cross) < 1e-9 || r <= 0) { lineTo(S, out, x1, y1, m); return; }
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2))));
    const d = r / Math.tan(ang / 2);
    const t1x = x1 + v1x / l1 * d, t1y = y1 + v1y / l1 * d, t2x = x1 + v2x / l2 * d, t2y = y1 + v2y / l2 * d;
    const bx = v1x / l1 + v2x / l2, by = v1y / l1 + v2y / l2, bl = Math.hypot(bx, by), h = r / Math.sin(ang / 2);
    const ccx = x1 + bx / bl * h, ccy = y1 + by / bl * h;
    lineTo(S, out, t1x, t1y, m);
    arcS(S, out, m, ccx, ccy, r, r, 0, Math.atan2(t1y - ccy, t1x - ccx), Math.atan2(t2y - ccy, t2x - ccx), cross > 0);
  }
  function walk(c, adds, base, S, out) {
    let m = base || I6;
    for (let i = 0; i < c.length;) {
      switch (c[i]) {
        case 1: start(S, out, c[i + 1], c[i + 2], m); i += 3; break;
        case 2: lineTo(S, out, c[i + 1], c[i + 2], m); i += 3; break;
        case 3: curveS(S, out, m, true, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]); i += 7; break;
        case 4: curveS(S, out, m, false, c[i + 1], c[i + 2], c[i + 3], c[i + 4], 0, 0); i += 5; break;
        case 5: arcS(S, out, m, c[i + 1], c[i + 2], c[i + 3], c[i + 3], 0, c[i + 4], c[i + 5], c[i + 6]); i += 7; break;
        case 6: arcToS(S, out, m, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]); i += 6; break;
        case 7: arcS(S, out, m, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6], c[i + 7], c[i + 8]); i += 9; break;
        case 8: rectS(S, out, m, c[i + 1], c[i + 2], c[i + 3], c[i + 4]); i += 5; break;
        case 9: closeS(S, out, m); i += 1; break;
        case 10: {
          // another shape added in: its own parts, through its matrix (if any)
          const A = adds && adds[c[i + 1]];
          if (S.sub && S.sub.p.length >= 4) out.push(S.sub);
          S.sub = null; S.has = false;
          if (A && A[0] && A[0].c) {
            const inner = newS();
            walk(A[0].c, A[0].adds, A[1] ? mul(m, A[1]) : m, inner, out);
            if (inner.sub && inner.sub.p.length >= 4) out.push(inner.sub);
          }
          i += 2; break;
        }
        case 11: { const n = [c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]]; m = base ? mul(base, n) : n; i += 7; break; }
        default: return;
      }
    }
  }
  // a dashed line, as a canvas makes it: the pattern starts again on each part of the shape
  function dashes(subs, dash, off, sc) {
    let d = dash.map(function (v) { return Math.max(0, v * sc); });
    if (d.length % 2) d = d.concat(d);
    const total = d.reduce(function (s, v) { return s + v; }, 0);
    if (!(total > 0)) return subs;
    const out = [];
    for (const sb of subs) {
      const p = sb.p.slice();
      if (sb.closed) p.push(p[0], p[1]);
      let o = ((off * sc) % total + total) % total, k = 0;
      while (o >= d[k]) { o -= d[k]; k = (k + 1) % d.length; }
      let left = d[k] - o, on = k % 2 === 0, cur = on ? [p[0], p[1]] : null;
      for (let i = 2; i < p.length; i += 2) {
        let x0 = p[i - 2], y0 = p[i - 1];
        const x1 = p[i], y1 = p[i + 1];
        let seg = Math.hypot(x1 - x0, y1 - y0);
        while (seg > 1e-9) {
          if (left >= seg) { left -= seg; if (on) cur.push(x1, y1); seg = 0; break; }
          const t = left / seg, mx = x0 + (x1 - x0) * t, my = y0 + (y1 - y0) * t;
          if (on) { cur.push(mx, my); if (cur.length >= 4) out.push({ p: cur, closed: false }); cur = null; }
          else cur = [mx, my];
          on = !on; k = (k + 1) % d.length; seg -= left; left = d[k]; x0 = mx; y0 = my;
        }
      }
      if (on && cur && cur.length >= 4) out.push({ p: cur, closed: false });
    }
    return out;
  }

  /* ---- 3. colours ---- */
  const parseCv = document.createElement('canvas').getContext('2d');
  const colourMemo = new Map();
  function colour(s) {
    if (colourMemo.has(s)) return colourMemo.get(s);
    parseCv.fillStyle = '#000000'; parseCv.fillStyle = s;
    const v = parseCv.fillStyle;     // '#rrggbb' or 'rgba(r, g, b, a)'
    let r;
    if (v[0] === '#') r = { c: parseInt(v.slice(1), 16), a: 1 };
    else { const n = v.match(/[\d.]+/g).map(Number); r = { c: (n[0] << 16) | (n[1] << 8) | n[2], a: n.length > 3 ? n[3] : 1 }; }
    colourMemo.set(s, r);
    return r;
  }
  function mixC(a, b, t) {
    const ra = (a >> 16) & 255, ga = (a >> 8) & 255, ba = a & 255, rb = (b >> 16) & 255, gb = (b >> 8) & 255, bb = b & 255;
    return (Math.round(ra + (rb - ra) * t) << 16) | (Math.round(ga + (gb - ga) * t) << 8) | Math.round(ba + (bb - ba) * t);
  }
  // a colour and its strength as the 4 bytes a triangle's corner carries (red, green, blue, alpha)
  function rgba(c, a) {
    const al = Math.max(0, Math.min(255, Math.round(a * 255)));
    return (((c >> 16) & 255) | (((c >> 8) & 255) << 8) | ((c & 255) << 16) | (al << 24)) >>> 0;
  }

  // whether a texture's picture is solid all over (no see-through pixels): read once per picture
  const solidMemo = new WeakMap();
  function solidTex(source) {
    const r = source && source.resource;
    if (!r) return false;
    if (solidMemo.has(r)) return solidMemo.get(r);
    let ok = false;
    try {
      const w = r.width, h = r.height;
      if (w && h && w * h <= 1 << 20) {
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        const g = cv.getContext('2d'); g.drawImage(r, 0, 0);
        const d = g.getImageData(0, 0, w, h).data;
        ok = true;
        for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) { ok = false; break; }
      }
    } catch (e) { ok = false; }
    solidMemo.set(r, ok);
    return ok;
  }

  /* ---- 4. the blocks of triangles: growing number lists, and cutting a triangle at a square's edges ---- */
  function Grow(T, n) { this.T = T; this.a = new T(n); this.n = 0; }
  Grow.prototype.room = function (k) {
    if (this.n + k <= this.a.length) return;
    let m = this.a.length * 2;
    while (m < this.n + k) m *= 2;
    const b = new this.T(m); b.set(this.a.subarray(0, this.n)); this.a = b;
  };
  Grow.prototype.done = function () { return this.a.slice(0, this.n); };
  // a square's triangles: the corners, and two lists of triangles - the solid layers' (drawn first, the top layer
  // first, so the graphics chip skips what a solid layer above hides: blocks per layer, turned round at the end), and
  // the see-through layers' (drawn after, in order)
  function Cell(cx, cy) {
    this.cx = cx; this.cy = cy; this.nv = 0;
    this.pos = new Grow(Float32Array, 1024); this.uv = new Grow(Float32Array, 1024);
    this.dry = new Grow(Uint32Array, 512); this.wet = new Grow(Uint32Array, 512); this.meta = new Grow(Float32Array, 512);
    this.idxO = new Grow(Uint32Array, 1536); this.idxT = new Grow(Uint32Array, 256);
    this.blocks = []; this.lastO = -1;
  }
  Cell.prototype.list = function (opq, layer) {
    if (!opq) return this.idxT;
    if (layer !== this.lastO) { this.blocks.push(this.idxO.n); this.lastO = layer; }
    return this.idxO;
  };
  Cell.prototype.solid = function () {
    const a = this.idxO, out = new Uint32Array(a.n), B = this.blocks;
    let o = 0;
    for (let k = B.length - 1; k >= 0; k--) { const s = B[k], e = k + 1 < B.length ? B[k + 1] : a.n; out.set(a.a.subarray(s, e), o); o += e - s; }
    return out;
  };
  Cell.prototype.vtx = function (x, y, u, v, dry, wet, meta) {
    const p = this.pos, q = this.uv;
    p.room(2); q.room(2); this.dry.room(1); this.wet.room(1); this.meta.room(1);
    p.a[p.n++] = x; p.a[p.n++] = y; q.a[q.n++] = u; q.a[q.n++] = v;
    this.dry.a[this.dry.n++] = dry; this.wet.a[this.wet.n++] = wet; this.meta.a[this.meta.n++] = meta;
    return this.nv++;
  };
  // a convex shape (x, y, u, v for each corner) cut by the line (x or y) = val, keeping one side. The cut corners are
  // worked out the same way from both sides (from the edge's lower end), so the squares meet without a crack
  function cut(P, axis, val, less) {
    const out = [], n = P.length >> 2;
    for (let k = 0; k < n; k++) {
      const a = k << 2, b = ((k + 1) % n) << 2;
      const ad = P[a + axis] - val, bd = P[b + axis] - val;
      const ain = less ? ad <= 0 : ad >= 0, bin = less ? bd <= 0 : bd >= 0;
      if (ain) out.push(P[a], P[a + 1], P[a + 2], P[a + 3]);
      if (ain !== bin) {
        let s = a, e = b, sd = ad, ed = bd;
        if (P[a] > P[b] || (P[a] === P[b] && P[a + 1] > P[b + 1])) { s = b; e = a; sd = bd; ed = ad; }
        const t = sd / (sd - ed);
        const x = axis === 0 ? val : P[s] + (P[e] - P[s]) * t, y = axis === 1 ? val : P[s + 1] + (P[e + 1] - P[s + 1]) * t;
        out.push(x, y, P[s + 2] + (P[e + 2] - P[s + 2]) * t, P[s + 3] + (P[e + 3] - P[s + 3]) * t);
      }
    }
    return out;
  }
  function cutToCell(P, x0, y0, x1, y1) {
    P = cut(P, 0, x0, false); if (P.length < 12) return P;
    P = cut(P, 0, x1, true); if (P.length < 12) return P;
    P = cut(P, 1, y0, false); if (P.length < 12) return P;
    return cut(P, 1, y1, true);
  }

  /* ---- 5. the shaders: each corner's place, texture place, dry and wet colour, layer and texture; the colour is
     mixed by the wetness, and the layer gives the depth ---- */
  const VERT = [
    'in vec2 aPosition;', 'in vec2 aUV;', 'in vec4 aDry;', 'in vec4 aWet;', 'in float aMeta;',
    'out vec2 vUV;', 'out vec4 vColor;', 'out float vSlot;',
    'uniform mat3 uProjectionMatrix;', 'uniform mat3 uWorldTransformMatrix;', 'uniform mat3 uTransformMatrix;',
    'uniform float uWet;', 'uniform float uStep;', 'uniform vec4 uSheet;', 'uniform float uSheetLayer;',
    'void main() {',
    '  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;',
    '  float layer = floor(aMeta / 16.0);',
    '  vSlot = aMeta - layer * 16.0;',
    '  vec4 c = mix(aDry, aWet, uWet);',
    '  if (layer < uSheetLayer) c.rgb = mix(c.rgb, uSheet.rgb, uSheet.a * uWet);',   // (under the rain's darkening)
    '  vColor = vec4(c.rgb * c.a, c.a);',
    '  vUV = aUV;',
    '  gl_Position = vec4((mvp * vec3(aPosition, 1.0)).xy, 1.0 - (layer + 1.0) * uStep, 1.0);',
    '  if (c.a <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',      // (a layer with no strength now - the rain's sheet when dry: no pixels)
    '}'].join('\n');
  function fragFor(n) {
    const L = ['in vec2 vUV;', 'in vec4 vColor;', 'in float vSlot;', 'out vec4 finalColor;'];
    for (let k = 0; k < n; k++) L.push('uniform sampler2D uTex' + k + ';');
    L.push('void main() {', '  vec4 t;');
    for (let k = 0; k < n; k++) L.push('  ' + (k ? 'else ' : '') + (k < n - 1 ? 'if (vSlot < ' + (k + 0.5).toFixed(1) + ') ' : '') + 't = texture(uTex' + k + ', vUV);');
    L.push('  finalColor = t * vColor;', '}');
    return L.join('\n');
  }

  /* ---- 6. the engine ---- */
  function Engine(R) {
    this.R = R;
    this.ok = false;
    this.broken = null;
    this.scenes = {};
    this.stat = { built: 0, buildMs: 0, ops: 0, frames: 0, warn: null };
    const self = this;
    const cv = this.cv = document.createElement('canvas');
    cv.id = 'game-gpu';
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'position:fixed;inset:0;display:block;pointer-events:none;';
    R.cv.parentNode.insertBefore(cv, R.cv);
    this.app = new PX.Application();
    // (PixiJS's tidying of things not drawn for a minute is off: parts of the track out of view for a lap would be
    //  rebuilt as they come back into view - a stutter. Each track's blocks are let go when another track is built)
    this.app.init({ canvas: cv, width: R.w, height: R.h, resolution: R.dpr, autoDensity: true, antialias: !/(?:^|[?&])aa=0(?:&|$)/.test(location.search), preference: 'webgl',
      backgroundColor: 0x000000, backgroundAlpha: 1, autoStart: false, sharedTicker: false, powerPreference: 'high-performance', hello: false,
      gcActive: false, textureGCActive: false })
      .then(function () {
        self.app.ticker && self.app.ticker.stop();
        self.world = new PX.Container();
        self.app.stage.addChild(self.world);
        const gl = self.app.renderer.gl;
        self.slotsMax = Math.max(2, Math.min(16, gl ? gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) : 8));
        self.state = PX.State.for2d();
        self.state.depthTest = true;            // (each layer's own depth: drawn once where its shapes overlap)
        self.state.depthMask = true;
        self.ok = true;
      })
      .catch(function (e) { self.fail('start', e); });
  }
  const E_ = Engine.prototype;
  E_.fail = function (where, e) {
    this.broken = where + ': ' + String(e && e.message || e);
    try { console.warn('[engine] off (' + this.broken + ')'); } catch (x) { /* ignore */ }
    if (this.cv) this.cv.style.display = 'none';
    if (window.EngineSwitch) window.EngineSwitch.failed = this.broken;
  };
  E_.resize = function () {
    if (!this.ok || this.broken) return;
    try { this.app.renderer.resize(this.R.w, this.R.h, this.R.dpr); } catch (e) { this.fail('resize', e); }
  };
  // a texture for a canvas or picture the drawing code made (smooth or in sharp pixels; repeating for a texture fill,
  // otherwise not), kept per track
  E_.tex = function (memo, src, smooth, kind) {
    let per = memo.get(src);
    if (!per) { per = {}; memo.set(src, per); }
    const k = (smooth ? 's' : 'n') + (kind || 'r');
    if (!per[k]) {
      const o = { resource: src, scaleMode: smooth ? 'linear' : 'nearest', addressMode: kind ? 'clamp-to-edge' : 'repeat', autoGenerateMipmaps: kind === 'mip' };
      const source = src instanceof HTMLImageElement ? new PX.ImageSource(o) : new PX.CanvasSource(o);
      per[k] = new PX.Texture({ source: source });
    }
    return per[k];
  };
  // a fill style for PixiJS from the canvas's (a colour, or a texture through its pattern transform and the shape's)
  E_.style = function (memo, s, a, sm, m) {
    if (typeof s === 'string') { const c = colour(s); return { color: c.c, alpha: c.a * a }; }
    if (s && s.__src) {
      const t = this.tex(memo, s.__src, sm), pm = s.__m || I6, M = mul(m || I6, pm);
      const pat = new PX.FillPattern(t, s.__rep || 'repeat');
      pat.setTransform(new PX.Matrix(M[0], M[1], M[2], M[3], M[4], M[5]));
      return { fill: pat, alpha: a };
    }
    if (s && s.__stops && s.__stops.length) {
      // (colour fades: their middle colour, for now - the static world has none on the tracks tried)
      return { color: colour(s.__stops[Math.floor(s.__stops.length / 2)][1]).c, alpha: a };
    }
    return { color: 0xff00ff, alpha: a };
  };

  /* Record the static world of a track: the game prepares the track again, for the engine (its shapes are recorded
     only then, and let go after), and its tile painting is run over the whole track, dry and wet. */
  E_.record = function (T) {
    const R = this.R, ES = window.EngineSwitch, mc = document.createElement('canvas').getContext('2d');
    const keep = R.tracks[T.id];
    let G, box, dry, wet;
    const t0 = performance.now();
    ES.begin();
    try {
      delete R.tracks[T.id];
      G = R.prep(T);
      this.stat.prepMs = Math.round(performance.now() - t0);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const ch of G.chunks) { x0 = Math.min(x0, ch.cx - ch.r); y0 = Math.min(y0, ch.cy - ch.r); x1 = Math.max(x1, ch.cx + ch.r); y1 = Math.max(y1, ch.cy + ch.r); }
      const pad = 420;              // (the scenery stands well beyond the track's own chunks; the view reaches further still)
      x0 = Math.floor((x0 - pad) / CELL) * CELL; y0 = Math.floor((y0 - pad) / CELL) * CELL; x1 = Math.ceil((x1 + pad) / CELL) * CELL; y1 = Math.ceil((y1 + pad) / CELL) * CELL;
      box = [x0, y0, x1, y1];
      dry = new Rec(mc); wet = new Rec(mc);
      R.paintTile(dry, G, T, x0, y0, x1, y1, false);
      R.paintTile(wet, G, T, x0, y0, x1, y1, true);
    } finally {
      ES.end();
      if (keep) R.tracks[T.id] = keep; else delete R.tracks[T.id];
    }
    this.stat.recordMs = Math.round(performance.now() - t0);
    return { dry: dry, wet: wet, box: box, G: G };
  };

  /* Turn the recording into blocks of triangles, one per square of ground, every layer in order. */
  E_.build = function (T) {
    const t0 = performance.now(), rc = this.record(T), self = this;
    const D = rc.dry.ops, W = rc.wet.ops, box = rc.box, G = rc.G;
    const memo = new Map();                // (this track's textures)
    const root = new PX.Container();
    root.label = 'static ' + T.id;
    const cull = [];              // what is drawn only when in view: [object, x0, y0, x1, y1] (metres)
    const top = [];               // (for measuring: the points in each step)
    const stat = { verts: 0, tris: 0, solidTris: 0, cells: 0, runs: 0, cut: 0, texts: 0, imgs: 0, clipped: 0, bytes: 0, mismatch: 0, slots: 0 };
    const uni = new PX.UniformGroup({ uWet: { value: 0, type: 'f32' }, uStep: { value: 0, type: 'f32' },
      uSheet: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' }, uSheetLayer: { value: -1, type: 'f32' } });
    const solidSet = new Set();   // (the solid layers' blocks - for measuring)
    // pair the dry and wet recordings: the same steps, the wet one with the darkening added (a 'screen' step)
    const pairs = [];
    let i = 0, j = 0;
    while (j < W.length) {
      const w = W[j], d = D[i];
      if (w.k === 'screen' && (!d || d.k !== 'screen')) { pairs.push([null, w]); j++; continue; }
      if (!d || d.k !== w.k || (d.p && w.p && d.p.c !== w.p.c && d.p.c.length !== w.p.c.length)) stat.mismatch++;
      pairs.push([d && d.k === w.k ? d : null, w]); i++; j++;
    }
    stat.mismatch += D.length - i;
    const step = 2 / (pairs.length + 2);
    uni.uniforms.uStep = step;
    // the rain's darkening of everything off the track (a sheet over all painted before it): when there is just the
    // one, and only in the wet, it isn't drawn as a layer - the layers under it are darkened by it instead (the same
    // picture, as each layer's colour darkened by the sheet and laid over the next is the sheet laid over them all)
    let sheetAt = -1, sheet = null;
    { const sk = []; pairs.forEach(function (pr, k) { if (pr[1].k === 'screen') sk.push(k); });
      if (sk.length === 1 && !pairs[sk[0]][0] && !pairs[sk[0]][1].clip) {
        sheetAt = sk[0];
        const w = pairs[sheetAt][1], c = colour(w.s);
        sheet = { c: c.c, a: c.a * w.a, dry: 0 };
        uni.uniforms.uSheet = new Float32Array([((c.c >> 16) & 255) / 255, ((c.c >> 8) & 255) / 255, (c.c & 255) / 255, sheet.a]);
        uni.uniforms.uSheetLayer = sheetAt;
      } }

    // the run being filled: its textures (one texture place each, 0 = plain white) and its squares
    let run = null;
    const runs = [];
    const newRun = function () { run = { slots: [PX.Texture.WHITE.source], cells: new Map() }; runs.push(run); };
    const endRun = function () {
      if (!run) return;
      if (run.cells.size) {
        const res = { ground: uni };
        for (let k = 0; k < self.slotsMax; k++) res['uTex' + k] = run.slots[k] || PX.Texture.WHITE.source;
        const shader = PX.Shader.from({ gl: { vertex: VERT, fragment: fragFor(self.slotsMax), name: 'ground' }, resources: res });
        const solidM = [], seeM = [];
        run.cells.forEach(function (c) {
          if (!c.idxO.n && !c.idxT.n) return;
          const pos = c.pos.done(), uv = c.uv.done(), dr = c.dry.done(), we = c.wet.done(), me = c.meta.done();
          const B = function (data) { return new PX.Buffer({ data: data, usage: PX.BufferUsage.VERTEX | PX.BufferUsage.COPY_DST }); };
          const attrs = {
            aPosition: { buffer: B(pos), format: 'float32x2' },
            aUV: { buffer: B(uv), format: 'float32x2' },
            aDry: { buffer: B(new Uint8Array(dr.buffer)), format: 'unorm8x4' },
            aWet: { buffer: B(new Uint8Array(we.buffer)), format: 'unorm8x4' },
            aMeta: { buffer: B(me), format: 'float32' }
          };
          const box = [c.cx * CELL, c.cy * CELL, (c.cx + 1) * CELL, (c.cy + 1) * CELL];
          stat.verts += c.nv; stat.cells++;
          stat.bytes += pos.byteLength + uv.byteLength + dr.byteLength + we.byteLength + me.byteLength;
          for (const solid of [true, false]) {
            const L = solid ? c.idxO : c.idxT;
            if (!L.n) continue;
            const ix32 = solid ? c.solid() : L.done(), idx = c.nv > 65535 ? ix32 : Uint16Array.from(ix32);
            const mesh = new PX.Mesh({ geometry: new PX.Geometry({ attributes: attrs, indexBuffer: idx }), shader: shader });
            mesh.state = self.state;
            (solid ? solidM : seeM).push(mesh);
            cull.push([mesh, box[0], box[1], box[2], box[3]]);
            stat.tris += L.n / 3; stat.bytes += idx.byteLength;
            if (solid) stat.solidTris += L.n / 3;
          }
        });
        for (const m of solidM) { root.addChild(m); solidSet.add(m); }
        for (const m of seeM) root.addChild(m);
        stat.slots = Math.max(stat.slots, run.slots.length);
      }
      run = null;
    };
    const slotOf = function (tex) {
      const src = tex.source;
      let k = run.slots.indexOf(src);
      if (k < 0) {
        if (run.slots.length >= self.slotsMax) { endRun(); newRun(); }
        run.slots.push(src); k = run.slots.length - 1;
      }
      return k;
    };
    const cellOf = function (cx, cy) {
      const key = (cx + 1024) * 2048 + (cy + 1024);
      let c = run.cells.get(key);
      if (!c) { c = new Cell(cx, cy); run.cells.set(key, c); }
      return c;
    };
    // triangles into the squares: whole parts that stay in one square go in as they are; the others triangle by
    // triangle, cut at the squares' edges where they cross
    const emit = function (V, U, IX, prims, dry, wet, meta, opq) {
      const layer = Math.floor(meta / 16);
      for (const pr of prims) {
        const v0 = pr[0], vn = pr[1], i0 = pr[2], ni = pr[3];
        if (!vn || !ni) continue;
        let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
        for (let q = v0; q < v0 + vn; q++) { const x = V[2 * q], y = V[2 * q + 1]; if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
        const cx0 = Math.floor(a0 / CELL), cx1 = Math.floor(a1 / CELL), cy0 = Math.floor(b0 / CELL), cy1 = Math.floor(b1 / CELL);
        if (cx0 === cx1 && cy0 === cy1) {
          const c = cellOf(cx0, cy0), base = c.nv;
          for (let q = v0; q < v0 + vn; q++) c.vtx(V[2 * q], V[2 * q + 1], U[2 * q], U[2 * q + 1], dry, wet, meta);
          const L = c.list(opq, layer);
          L.room(ni);
          for (let q = i0; q < i0 + ni; q++) L.a[L.n++] = IX[q] - v0 + base;
          continue;
        }
        const maps = new Map();
        for (let q = i0; q < i0 + ni; q += 3) {
          const A = IX[q], B = IX[q + 1], C = IX[q + 2];
          const ax = V[2 * A], ay = V[2 * A + 1], bx = V[2 * B], by = V[2 * B + 1], cx = V[2 * C], cy = V[2 * C + 1];
          const tx0 = Math.floor(Math.min(ax, bx, cx) / CELL), tx1 = Math.floor(Math.max(ax, bx, cx) / CELL);
          const ty0 = Math.floor(Math.min(ay, by, cy) / CELL), ty1 = Math.floor(Math.max(ay, by, cy) / CELL);
          if (tx0 === tx1 && ty0 === ty1) {
            const c = cellOf(tx0, ty0);
            let m = maps.get(c);
            if (!m) { m = new Map(); maps.set(c, m); }
            const L = c.list(opq, layer);
            L.room(3);
            for (const v of [A, B, C]) {
              let li = m.get(v);
              if (li === undefined) { li = c.vtx(V[2 * v], V[2 * v + 1], U[2 * v], U[2 * v + 1], dry, wet, meta); m.set(v, li); }
              L.a[L.n++] = li;
            }
            continue;
          }
          const P0 = [ax, ay, U[2 * A], U[2 * A + 1], bx, by, U[2 * B], U[2 * B + 1], cx, cy, U[2 * C], U[2 * C + 1]];
          for (let gx = tx0; gx <= tx1; gx++) for (let gy = ty0; gy <= ty1; gy++) {
            const P = cutToCell(P0, gx * CELL, gy * CELL, (gx + 1) * CELL, (gy + 1) * CELL);
            const n = P.length >> 2;
            if (n < 3) continue;
            const c = cellOf(gx, gy), base = c.nv;
            for (let k = 0; k < n; k++) c.vtx(P[4 * k], P[4 * k + 1], P[4 * k + 2], P[4 * k + 3], dry, wet, meta);
            const L = c.list(opq, layer);
            L.room(3 * (n - 2));
            for (let k = 1; k < n - 1; k++) { L.a[L.n++] = base; L.a[L.n++] = base + k; L.a[L.n++] = base + k + 1; }
            stat.cut++;
          }
        }
      }
    };
    // writing on the ground: drawn once into a picture of its own (the same canvas writing as the tiles), then put
    // on the ground as textured squares
    const atlas = document.createElement('canvas');
    atlas.width = 1024; atlas.height = 1024;
    const ag = atlas.getContext('2d');
    let ax = 0, ay = 0, rowH = 0, atlasTex = null;
    const textQuad = function (o) {
      // (pixels in its picture to the writing's own unit: TEXT_K to the metre on the ground, at most 160 to a letter's height)
      const fm = o.font.match(/([\d.]+)px/), fs = fm ? parseFloat(fm[1]) : 10;
      const K = Math.min(TEXT_K * scaleOf(o.m || I6), 160 / fs);
      const font = o.font.replace(/([\d.]+)px/, function (s, n) { return (parseFloat(n) * K) + 'px'; });
      ag.font = font; ag.textAlign = o.align; ag.textBaseline = o.baseline;
      const mt = ag.measureText(o.t), pad = 3;
      const L = Math.ceil(mt.actualBoundingBoxLeft || 0), Rr = Math.ceil(mt.actualBoundingBoxRight || mt.width), A = Math.ceil(mt.actualBoundingBoxAscent || fs * K), Dd = Math.ceil(mt.actualBoundingBoxDescent || 0);
      const w = L + Rr + 2 * pad, h = A + Dd + 2 * pad;
      if (ax + w > atlas.width) { ax = 0; ay += rowH; rowH = 0; }
      if (ay + h > atlas.height || w > atlas.width) return null;
      ag.fillStyle = '#ffffff';
      ag.fillText(o.t, ax + pad + L, ay + pad + A);
      const q = { u0: ax / atlas.width, v0: ay / atlas.height, u1: (ax + w) / atlas.width, v1: (ay + h) / atlas.height,
        x0: o.x + (-L - pad) / K, y0: o.y + (-A - pad) / K, x1: o.x + (Rr + pad) / K, y1: o.y + (Dd + pad) / K };
      ax += w; rowH = Math.max(rowH, h);
      return q;
    };
    // a textured square (a picture, or writing) through a transform, as triangles
    const quad = function (m, x0, y0, x1, y1, u0, v0, u1, v1) {
      const p = [tx(m, x0, y0), tx(m, x1, y0), tx(m, x1, y1), tx(m, x0, y1)];
      return { V: [p[0][0], p[0][1], p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]], U: [u0, v0, u1, v0, u1, v1, u0, v1], IX: [0, 1, 2, 0, 2, 3], prims: [[0, 4, 0, 6]] };
    };
    // the steps that are cut by a clip shape (a few, on some tracks): PixiJS shapes of their own, in a masked container
    // between the blocks (the blocks before them and after them are separate runs)
    const clipped = function (o, d) {
      const box2 = new PX.Container();
      let holder = box2;
      const chain = [];
      for (let c = o.clip; c; c = c.prev) chain.unshift(c);
      for (const c of chain) {
        const inner = new PX.Container(), mask = new PX.Graphics();
        for (const sb of flatten(c.p, [])) if (sb.p.length >= 6) mask.poly(sb.p, true);
        mask.fill({ color: 0xffffff });
        holder.addChild(mask); holder.addChild(inner);
        inner.mask = mask;
        holder = inner;
      }
      const g = new PX.Graphics(), subs = flatten(o.p || { c: [], adds: null, m: null }, []);
      const sc = scaleOf(o.m || I6), src = d || o;
      if (o.k === 'fill') { for (const sb of subs) if (sb.p.length >= 6) g.poly(sb.p, true); g.fill(self.style(memo, src.s, src.a, src.sm, src.m)); }
      else if (o.k === 'stroke') {
        for (const sb of subs) { g.moveTo(sb.p[0], sb.p[1]); for (let q = 2; q < sb.p.length; q += 2) g.lineTo(sb.p[q], sb.p[q + 1]); if (sb.closed) g.closePath(); }
        const st = self.style(memo, src.s, src.a, src.sm, src.m); st.width = o.w * sc; st.cap = o.cap; st.join = o.join; st.miterLimit = o.ml;
        g.stroke(st);
      }
      holder.addChild(g);
      root.addChild(box2);
      stat.clipped++;
    };

    newRun();
    let ops = 0;
    for (let k = 0; k < pairs.length; k++) {
      const d = pairs[k][0], w = pairs[k][1], o = w;
      ops++;
      const meta0 = k * 16;
      if (o.clip) {
        if (o.k === 'fill' || o.k === 'stroke') { endRun(); clipped(o, d); newRun(); }
        else rc.wet.note('clipped ' + o.k);
        continue;
      }
      if (k === sheetAt) continue;
      if (o.k === 'screen') {
        // (a darkening that can't be folded into the layers under it: a sheet over every square, as wet as the track)
        const c = colour(o.s), cd = d ? colour(d.s) : null;
        const dry = cd ? rgba(cd.c, cd.a * d.a) : rgba(c.c, 0), wet = rgba(c.c, c.a * o.a);
        for (let gx = Math.floor(box[0] / CELL); gx < Math.ceil(box[2] / CELL); gx++) for (let gy = Math.floor(box[1] / CELL); gy < Math.ceil(box[3] / CELL); gy++) {
          const cc = cellOf(gx, gy), base = cc.nv;
          cc.vtx(gx * CELL, gy * CELL, 0, 0, dry, wet, meta0); cc.vtx((gx + 1) * CELL, gy * CELL, 0, 0, dry, wet, meta0);
          cc.vtx((gx + 1) * CELL, (gy + 1) * CELL, 0, 0, dry, wet, meta0); cc.vtx(gx * CELL, (gy + 1) * CELL, 0, 0, dry, wet, meta0);
          const L = cc.list(false, k);
          L.room(6);
          L.a[L.n++] = base; L.a[L.n++] = base + 1; L.a[L.n++] = base + 2;
          L.a[L.n++] = base; L.a[L.n++] = base + 2; L.a[L.n++] = base + 3;
        }
        if (!sheet) sheet = { c: c.c, a: c.a * o.a, dry: cd ? cd.a * d.a : 0 };
        continue;
      }
      if (o.k === 'img') {
        const img = o.img, a = o.args, iw = img.width, ih = img.height;
        if (!iw || !ih) continue;
        let sx = 0, sy = 0, sw = iw, sh = ih, dx, dy, dw, dh;
        if (a.length >= 8) { sx = a[0]; sy = a[1]; sw = a[2]; sh = a[3]; dx = a[4]; dy = a[5]; dw = a[6]; dh = a[7]; }
        else if (a.length >= 4) { dx = a[0]; dy = a[1]; dw = a[2]; dh = a[3]; } else { dx = a[0]; dy = a[1]; dw = iw; dh = ih; }
        const slot = slotOf(this.tex(memo, img, o.sm, 'c'));
        const qd = quad(o.m, dx, dy, dx + dw, dy + dh, sx / iw, sy / ih, (sx + sw) / iw, (sy + sh) / ih);
        emit(qd.V, qd.U, qd.IX, qd.prims, rgba(0xffffff, d ? d.a : o.a), rgba(0xffffff, o.a), meta0 + slot, false);
        stat.imgs++;
        continue;
      }
      if (o.k === 'text') {
        const q = textQuad(o);
        if (!q) { rc.wet.note('writing left out'); continue; }
        if (!atlasTex) atlasTex = this.tex(memo, atlas, true, 'mip');
        const slot = slotOf(atlasTex);
        const qd = quad(o.m, q.x0, q.y0, q.x1, q.y1, q.u0, q.v0, q.u1, q.v1);
        const cw = typeof o.s === 'string' ? colour(o.s) : { c: 0xffffff, a: 1 }, cdd = d && typeof d.s === 'string' ? colour(d.s) : cw;
        emit(qd.V, qd.U, qd.IX, qd.prims, rgba(cdd.c, cdd.a * (d ? d.a : o.a)), rgba(cw.c, cw.a * o.a), meta0 + slot, false);
        stat.texts++;
        continue;
      }
      // a fill or a stroke: PixiJS's shape code makes the triangles (and the texture places), then into the squares
      const subs0 = flatten(o.p, []);
      if (!subs0.length) continue;
      const sc = scaleOf(o.m || I6);
      const subs = o.k === 'stroke' && o.dash && o.dash.length && o.dash.some(function (v) { return v > 0; }) ? dashes(subs0, o.dash, o.doff || 0, sc) : subs0;
      let pts = 0;
      const gc = new PX.GraphicsContext();
      let st;
      if (o.k === 'fill') {
        for (const sb of subs) if (sb.p.length >= 6) { gc.poly(sb.p, true); pts += sb.p.length / 2; }
        st = typeof o.s === 'string' ? { color: 0xffffff, alpha: 1 } : this.style(memo, o.s, 1, o.sm, o.m);
        gc.fill(st);
      } else {
        for (const sb of subs) {
          if (sb.p.length < 4) continue;
          gc.moveTo(sb.p[0], sb.p[1]);
          for (let q = 2; q < sb.p.length; q += 2) gc.lineTo(sb.p[q], sb.p[q + 1]);
          if (sb.closed) gc.closePath();
          pts += sb.p.length / 2;
        }
        st = typeof o.s === 'string' ? { color: 0xffffff, alpha: 1 } : this.style(memo, o.s, 1, o.sm, o.m);
        st.width = o.w * sc; st.cap = o.cap; st.join = o.join; st.miterLimit = o.ml;
        gc.stroke(st);
      }
      if (!pts) { gc.destroy(); continue; }
      top.push([pts, o.k, typeof o.s === 'string' ? o.s : o.s && o.s.__src ? 'texture ' + o.s.__src.width : 'other', o.k === 'stroke' ? +(o.w * sc).toFixed(2) : 0, subs.length]);
      const gpu = new PX.GpuGraphicsContext();
      PX.buildContextBatches(gc, gpu);
      const gd = gpu.geometryData;
      const prims = [];
      let tex = null;
      for (const b of gpu.batches) {
        if (b.topology && b.topology !== 'triangle-list') continue;
        prims.push([b.attributeOffset, b.attributeSize, b.indexOffset, b.indexSize]);
        if (!tex && b.texture && b.texture !== PX.Texture.WHITE) tex = b.texture;
      }
      const slot = tex ? slotOf(tex) : 0;
      let dry, wet;
      if (typeof o.s === 'string') {
        const cw = colour(o.s), cd = d && typeof d.s === 'string' ? colour(d.s) : cw;
        wet = rgba(cw.c, cw.a * o.a); dry = rgba(cd.c, cd.a * (d ? d.a : o.a));
      } else {
        wet = rgba(0xffffff, o.a); dry = rgba(0xffffff, d ? d.a : o.a);
        if (d && d.s !== o.s && !(d.s && o.s && d.s.__src === o.s.__src)) rc.wet.note('texture differs in the wet');
      }
      const opq = (dry >>> 24) === 255 && (wet >>> 24) === 255 && (!tex || solidTex(tex.source));
      emit(gd.vertices, gd.uvs, gd.indices, prims, dry, wet, meta0 + slot, opq);
      gpu.destroy(); gc.destroy();
    }
    endRun();
    if (atlasTex) atlasTex.source.update();      // (all the writing is in its picture now)
    stat.runs = runs.length;
    const warn = Object.assign({}, rc.dry.warn, rc.wet.warn);
    this.stat.warn = Object.keys(warn).length ? warn : null;
    this.stat.ops = ops;
    this.stat.buildMs = Math.round(performance.now() - t0);
    this.stat.built++;
    this.stat.builtAt = performance.now();
    this.stat.objects = cull.length;
    this.stat.mesh = stat;
    top.sort(function (a, b) { return b[0] - a[0]; });
    this.stat.points = top.reduce(function (s, x) { return s + x[0]; }, 0);
    this.stat.top = top.slice(0, 12);
    // every square's triangles go to the graphics chip now (while the track loads), not the first time each comes into
    // view - that would be a little burst of work as you drive into a new part of the track
    const tu = performance.now();
    try {
      const rt = PX.RenderTexture.create({ width: 4, height: 4 });
      this.app.renderer.render({ container: root, target: rt });
      rt.destroy(true);
    } catch (e) { /* (fine: they go up when first seen) */ }
    this.stat.uploadMs = Math.round(performance.now() - tu);
    const bg = colour(T.street ? G.pal.city : G.pal.forest).c;
    return { root: root, cull: cull, T: T, uni: uni, memo: memo, bg: bg, sheet: sheet, solid: solidSet };
  };

  // the static world of this track, ready (made the first time it is asked for)
  E_.scene = function (T) {
    if (!this.ok || this.broken) return null;
    let sc = this.scenes[T.id];
    if (!sc) {
      for (const id in this.scenes) this.drop(id);       // (one track at a time)
      try { sc = this.scenes[T.id] = this.build(T); } catch (e) { this.fail('build ' + T.id, e); return null; }
    }
    return sc;
  };
  E_.drop = function (id) {
    const sc = this.scenes[id];
    if (!sc) return;
    if (sc.root.parent) sc.root.parent.removeChild(sc.root);
    // (a block's corners and triangles are let go with it - PixiJS keeps them, for the graphics chip, until told; the
    //  two blocks of a square share their corners)
    const geos = new Set(), bufs = new Set(), shaders = new Set();
    for (const c of sc.cull) {
      const m = c[0], g = m.geometry;
      if (m.shader) shaders.add(m.shader);
      if (g && !geos.has(g)) { geos.add(g); for (const b of g.buffers) bufs.add(b); }
    }
    try { sc.root.destroy({ children: true }); } catch (e) { /* ignore */ }
    try { geos.forEach(function (g) { g.destroy(false); }); bufs.forEach(function (b) { b.destroy(); }); shaders.forEach(function (x) { x.destroy(); }); } catch (e) { /* ignore */ }
    sc.memo.forEach(function (per) { for (const k in per) { try { per[k].destroy(true); } catch (e) { /* ignore */ } } });
    delete this.scenes[id];
  };
  // one picture: the camera as the game's, the wetness, then the graphics chip draws it all
  E_.frame = function (T, G, wet) {
    // (the graphics chip's drawing reset by the browser - a phone that slept, a driver update: PixiJS puts everything
    //  back when it returns; until then today's drawing stands in)
    const gl = this.ok && this.app.renderer.gl;
    if (gl && gl.isContextLost()) return 'lost';
    const sc = this.scene(T);
    if (!sc) return false;
    try {
      const R = this.R, cam = R.cam, w = this.world;
      if (sc.root.parent !== w) { w.removeChildren(); w.addChild(sc.root); }
      if (this.app.renderer.resolution !== R.dpr || this.app.renderer.width !== Math.round(R.w * R.dpr)) this.resize();
      w.position.set(cam.ax, cam.ay);
      w.rotation = cam.rot;
      w.scale.set(cam.z, cam.z);
      w.pivot.set(cam.x, cam.y);
      // the ground in view (the screen's corners on the ground)
      let vx0 = Infinity, vy0 = Infinity, vx1 = -Infinity, vy1 = -Infinity;
      for (const c of [[0, 0], [R.w, 0], [0, R.h], [R.w, R.h]]) {
        const q = R.toWorld(c[0], c[1]);
        if (q[0] < vx0) vx0 = q[0]; if (q[0] > vx1) vx1 = q[0]; if (q[1] < vy0) vy0 = q[1]; if (q[1] > vy1) vy1 = q[1];
      }
      let shown = 0;
      for (let k = 0; k < sc.cull.length; k++) {
        const c = sc.cull[k], v = !(c[3] < vx0 || c[1] > vx1 || c[4] < vy0 || c[2] > vy1);
        if (c[0].visible !== v) c[0].visible = v;
        if (v) shown++;
      }
      this.stat.shown = shown;
      const wa = wet > 0.02 ? Math.min(1, wet) : 0;
      sc.uni.uniforms.uWet = wa;
      // (beyond the track's ground: its plain colour, darkened as the ground is in the rain)
      const sh = sc.sheet;
      this.app.renderer.background.color = sh ? mixC(sc.bg, sh.c, sh.dry + (sh.a - sh.dry) * wa) : sc.bg;
      this.app.renderer.render({ container: this.app.stage });
      this.stat.frames++;
      if (this.cv.style.display === 'none') this.cv.style.display = 'block';
      return true;
    } catch (e) { this.fail('frame', e); return false; }
  };
  E_.hide = function () { if (this.cv && this.cv.style.display !== 'none') this.cv.style.display = 'none'; };
  // (every track's blocks let go: on a track the engine doesn't draw, or with Low graphics)
  E_.dropAll = function () { for (const id in this.scenes) this.drop(id); };

  window.PixiEngine = { create: function (R) { return new Engine(R); }, version: PX.VERSION };
})();
