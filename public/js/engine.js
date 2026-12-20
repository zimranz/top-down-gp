/* Version 32: the new drawing engine, on trial - only with ?engine=pixi in the address, and only on the trial's tracks
   (for everyone else nothing here runs, and nothing more is loaded). It draws the track's static world (the ground,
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
  // (tracks: the trial's - the others are drawn as today, even with the switch on)
  const ES = window.EngineSwitch = { pixi: on, ready: null, failed: null, rec: 0, tracks: { silverstone: true } };
  if (!on) return;

  /* The shapes: a Path2D made while recording keeps the list of what went into it, as numbers - a step's code, then
     its numbers: 1 moveTo x y, 2 lineTo x y, 3 bezierCurveTo (6), 4 quadraticCurveTo (4), 5 arc x y r a0 a1 ccw,
     6 arcTo (5), 7 ellipse x y rx ry rot a0 a1 ccw, 8 rect x y w h, 9 closePath, 10 addPath (which one, in .adds). */
  const Native = window.Path2D;
  class RecPath extends Native {
    constructor(a) {
      super(a);
      this.c = []; this.adds = null;
      if (a instanceof RecPath && a.c) { this.adds = [[a, null]]; this.c.push(10, 0); }
      else if (a !== undefined) { this.c = null; this.svg = typeof a === 'string'; }   // (from text, or a shape not recorded: not followed - the engine notes it)
    }
    moveTo(x, y) { if (this.c) this.c.push(1, x, y); return super.moveTo(x, y); }
    lineTo(x, y) { if (this.c) this.c.push(2, x, y); return super.lineTo(x, y); }
    bezierCurveTo(a, b, c, d, e, f) { if (this.c) this.c.push(3, a, b, c, d, e, f); return super.bezierCurveTo(a, b, c, d, e, f); }
    quadraticCurveTo(a, b, c, d) { if (this.c) this.c.push(4, a, b, c, d); return super.quadraticCurveTo(a, b, c, d); }
    arc(x, y, r, a0, a1, ccw) { if (this.c) this.c.push(5, x, y, r, a0, a1, ccw ? 1 : 0); return super.arc(x, y, r, a0, a1, ccw); }
    arcTo(a, b, c, d, r) { if (this.c) this.c.push(6, a, b, c, d, r); return super.arcTo(a, b, c, d, r); }
    ellipse(x, y, rx, ry, rot, a0, a1, ccw) { if (this.c) this.c.push(7, x, y, rx, ry, rot, a0, a1, ccw ? 1 : 0); return super.ellipse(x, y, rx, ry, rot, a0, a1, ccw); }
    rect(x, y, w, h) { if (this.c) this.c.push(8, x, y, w, h); return super.rect(x, y, w, h); }
    roundRect(x, y, w, h, r) { if (this.c) this.c.push(8, x, y, w, h); return super.roundRect(x, y, w, h, r); }
    closePath() { if (this.c) this.c.push(9); return super.closePath(); }
    addPath(p, m) {
      if (this.c && p && p.c) {
        if (!this.adds) this.adds = [];
        this.adds.push([p, m ? [m.a, m.b, m.c, m.d, m.e, m.f] : null]);
        this.c.push(10, this.adds.length - 1);
      }
      return m === undefined ? super.addPath(p) : super.addPath(p, m);
    }
  }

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
    if (C2) { C2.createPattern = to ? rec.cp : nat.cp; C2.createLinearGradient = to ? rec.cl : nat.cl; C2.createRadialGradient = to ? rec.cr : nat.cr; }
    if (CG) CG.addColorStop = to ? rec.ac : nat.ac;
    if (nat.st) CP.setTransform = to ? rec.st : nat.st;
  };
  // the recording: on while the engine prepares a track (in one go, nothing else runs meanwhile), then off again
  ES.begin = function () { if (ES.rec++ === 0) swap(true); };
  ES.end = function () { if (ES.rec > 0 && --ES.rec === 0) swap(false); };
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
    .catch(function (e) { ES.failed = String(e && e.message || e); ES.pixi = false; });
})();
