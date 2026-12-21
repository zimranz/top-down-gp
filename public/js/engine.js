/* Version 32: the new drawing engine, on trial - only with ?engine=pixi in the address (version 33: on every track;
   for everyone else nothing here runs, and nothing more is loaded). It draws the track's static world (the ground,
   grass, run-off, gravel, barriers, pit lane, tarmac, kerbs and lines, and the scenery around) on the graphics chip
   with WebGL, through the PixiJS library, on a canvas under the game's own; the game's drawing does everything else on
   top, as it does over the stored tiles.
   This file: the switch, and the recorder's hooks. When the engine prepares a track (it has the game prepare the track
   once more, for itself, and paint the whole of it), the shapes and textures made meanwhile keep a record of what went
   into them, so the engine can hand the very same shapes to the graphics chip - once per track, instead of painting
   pictures of them while you drive. Only then: at any other time the game's drawing runs exactly as without the
   switch. Then it loads PixiJS and the engine (engine-pixi.js). */
(function () {
  'use strict';
  let on = false;
  try { on = /(?:^|[?&])engine=pixi(?:&|$)/.test(location.search) && !!window.Path2D && !!window.WebGLRenderingContext; } catch (e) { on = false; }
  // (skip: tracks the engine leaves to today's drawing, even with the switch on - version 33: none)
  const ES = window.EngineSwitch = { pixi: on, ready: null, failed: null, rec: 0, skip: {} };
  if (!on) return;

  /* The shapes: a Path2D made while recording keeps the list of what went into it, as numbers - a step's code, then
     its numbers: 1 moveTo x y, 2 lineTo x y, 3 bezierCurveTo (6), 4 quadraticCurveTo (4), 5 arc x y r a0 a1 ccw,
     6 arcTo (5), 7 ellipse x y rx ry rot a0 a1 ccw, 8 rect x y w h, 9 closePath, 10 addPath (which one, in .adds). */
  const Native = window.Path2D;
  /* (version 33) The browser's own copy of a recorded shape is made a part at a time: each part (from a moveTo, a rect)
     waits in the record until the next begins, then goes to the browser in one go - and a part that is closed is made
     in a small shape of its own and added whole, because closing a part (closePath) costs the browser more the longer
     the shape: a whole track's shape can have thousands of parts (its buildings, at Miami: a quarter of a second). The
     waiting part goes to the browser whenever it needs the whole shape: drawn on a real canvas, copied, added to
     another - and when the recording ends. */
  const NP = Native.prototype, made = [];
  const SIZE = [0, 3, 3, 7, 5, 7, 6, 9, 5, 1, 2];
  class RecPath extends Native {
    constructor(a) {
      if (a instanceof RecPath) a.sync();
      if (a === undefined) super(); else super(a);
      this.c = []; this.adds = null; this.k = 0; this.rr = null;
      if (a instanceof RecPath && a.c) { this.adds = [[a, null]]; this.c.push(10, 0); this.k = 2; }
      else if (a !== undefined) { this.c = null; this.svg = typeof a === 'string'; }   // (from text, or a shape not recorded: not followed - the engine notes it)
      if (ES.rec) made.push(this);
    }
    // (the waiting part, to the browser: into the whole shape, or - closed, and from its own start - in a shape of its own)
    sync() {
      const c = this.c, k = this.k;
      if (!c || k >= c.length) return;
      this.k = c.length;
      let closed = false;
      for (let i = k; i < c.length; i += SIZE[c[i]]) if (c[i] === 9) { closed = true; break; }
      const t = closed && (c[k] === 1 || c[k] === 8) ? new Native() : this;
      for (let i = k; i < c.length; i += SIZE[c[i]]) {
        switch (c[i]) {
          case 1: NP.moveTo.call(t, c[i + 1], c[i + 2]); break;
          case 2: NP.lineTo.call(t, c[i + 1], c[i + 2]); break;
          case 3: NP.bezierCurveTo.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6]); break;
          case 4: NP.quadraticCurveTo.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4]); break;
          case 5: NP.arc.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], !!c[i + 6]); break;
          case 6: NP.arcTo.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5]); break;
          case 7: NP.ellipse.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4], c[i + 5], c[i + 6], c[i + 7], !!c[i + 8]); break;
          case 8: if (this.rr && this.rr[0] === i) NP.roundRect.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4], this.rr[1]); else NP.rect.call(t, c[i + 1], c[i + 2], c[i + 3], c[i + 4]); break;
          case 9: NP.closePath.call(t); break;
        }
      }
      this.rr = null;
      if (t !== this) NP.addPath.call(this, t);
    }
    moveTo(x, y) { if (!this.c) return super.moveTo(x, y); this.sync(); this.c.push(1, x, y); }
    lineTo(x, y) { if (!this.c) return super.lineTo(x, y); this.c.push(2, x, y); }
    bezierCurveTo(a, b, c, d, e, f) { if (!this.c) return super.bezierCurveTo(a, b, c, d, e, f); this.c.push(3, a, b, c, d, e, f); }
    quadraticCurveTo(a, b, c, d) { if (!this.c) return super.quadraticCurveTo(a, b, c, d); this.c.push(4, a, b, c, d); }
    arc(x, y, r, a0, a1, ccw) { if (!this.c) return super.arc(x, y, r, a0, a1, ccw); if (r < 0) throw new DOMException('The radius provided is negative.', 'IndexSizeError'); this.c.push(5, x, y, r, a0, a1, ccw ? 1 : 0); }
    arcTo(a, b, c, d, r) { if (!this.c) return super.arcTo(a, b, c, d, r); if (r < 0) throw new DOMException('The radius provided is negative.', 'IndexSizeError'); this.c.push(6, a, b, c, d, r); }
    ellipse(x, y, rx, ry, rot, a0, a1, ccw) { if (!this.c) return super.ellipse(x, y, rx, ry, rot, a0, a1, ccw); if (rx < 0 || ry < 0) throw new DOMException('The radius provided is negative.', 'IndexSizeError'); this.c.push(7, x, y, rx, ry, rot, a0, a1, ccw ? 1 : 0); }
    rect(x, y, w, h) { if (!this.c) return super.rect(x, y, w, h); this.sync(); this.c.push(8, x, y, w, h); }
    roundRect(x, y, w, h, r) { if (!this.c) return super.roundRect(x, y, w, h, r); this.sync(); this.rr = [this.c.length, r]; this.c.push(8, x, y, w, h); }
    closePath() { if (!this.c) return super.closePath(); this.c.push(9); }
    addPath(p, m) {
      if (p instanceof RecPath) p.sync();
      if (!this.c) return m === undefined ? super.addPath(p) : super.addPath(p, m);
      this.sync();
      if (p && p.c) {
        if (!this.adds) this.adds = [];
        this.adds.push([p, m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null]);
        this.c.push(10, this.adds.length - 1);
      }
      this.k = this.c.length;
      return m === undefined ? super.addPath(p) : super.addPath(p, m);
    }
  }
  // (a recorded shape used by a real canvas while recording - a texture painted as the track is prepared: whole first)
  const C2a = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  const OC2 = window.OffscreenCanvasRenderingContext2D && OffscreenCanvasRenderingContext2D.prototype;
  const USES = ['fill', 'stroke', 'clip', 'isPointInPath', 'isPointInStroke'];
  const natU = new Map();
  for (const P of [C2a, OC2]) if (P) for (const k of USES) if (P[k]) natU.set(P, Object.assign(natU.get(P) || {}, { [k]: P[k] }));
  const wholeFirst = function (f) { return function (a) { if (a instanceof RecPath) a.sync(); return f.apply(this, arguments); }; };
  const recU = new Map();
  natU.forEach(function (o, P) { const w = {}; for (const k in o) w[k] = wholeFirst(o[k]); recU.set(P, w); });

  // the textures and colour fades made while recording: where each came from (and a texture's own transform)
  const C2 = window.CanvasRenderingContext2D && CanvasRenderingContext2D.prototype;
  const CG = window.CanvasGradient && CanvasGradient.prototype, CP = window.CanvasPattern && CanvasPattern.prototype;
  const nat = C2 ? { cp: C2.createPattern, cl: C2.createLinearGradient, cr: C2.createRadialGradient } : {};
  if (CG) nat.ac = CG.addColorStop;
  if (CP && CP.setTransform) nat.st = CP.setTransform;
  const rec = {
    cp: function (img, rep) { const p = nat.cp.call(this, img, rep); if (p) { p.__src = img; p.__rep = rep || 'repeat'; } return p; },
    cl: function (a, b, c, d) { const g = nat.cl.call(this, a, b, c, d); g.__lin = [a, b, c, d]; g.__stops = []; return g; },
    cr: function (a, b, c, d, e, f) { const g = nat.cr.call(this, a, b, c, d, e, f); g.__rad = [a, b, c, d, e, f]; g.__stops = []; return g; },
    ac: function (o, c) { if (this.__stops) this.__stops.push([o, c]); return nat.ac.call(this, o, c); },
    st: function (m) { this.__m = m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null; return nat.st.call(this, m); }
  };
  const swap = function (to) {
    window.Path2D = to ? RecPath : Native;
    natU.forEach(function (o, P) { const w = recU.get(P); for (const k in o) P[k] = to ? w[k] : o[k]; });
    if (C2) { C2.createPattern = to ? rec.cp : nat.cp; C2.createLinearGradient = to ? rec.cl : nat.cl; C2.createRadialGradient = to ? rec.cr : nat.cr; }
    if (CG) CG.addColorStop = to ? rec.ac : nat.ac;
    if (nat.st) CP.setTransform = to ? rec.st : nat.st;
  };
  // the recording: on while the engine prepares a track (in one go, nothing else runs meanwhile), then off again
  ES.begin = function () { if (ES.rec++ === 0) swap(true); };
  ES.end = function () {
    if (ES.rec > 0 && --ES.rec === 0) {
      // (every shape made while recording: whole, as the browser would have it)
      for (let i = 0; i < made.length; i++) made[i].sync();
      made.length = 0;
      swap(false);
    }
  };
  ES.Native = Native;

  // then the library and the engine (from the game's own files: the page's security rules allow nothing else)
  const load = function (src) {
    return new Promise(function (ok, no) {
      const s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = ok; s.onerror = function () { no(new Error('could not load ' + src)); };
      document.head.appendChild(s);
    });
  };
  ES.ready = load('js/vendor/pixi.min.js')
    .then(function () { return load('js/vendor/pixi-unsafe-eval.min.js'); })
    .then(function () { return load('js/engine-pixi.js'); })
    .then(function () { return load('js/engine-live.js'); })      // (version 34, stage 3: what moves)
    .catch(function (e) { ES.failed = String(e && e.message || e); ES.pixi = false; });
})();
