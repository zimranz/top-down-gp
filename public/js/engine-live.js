/* Top-Down GP - the new engine's moving world (version 34, stage 3 of the new drawing engine).

   What moves, drawn by the graphics chip over the static world, in today's order: the dry line coming through after
   rain, standing water and the rings of the drops landing in it, skid marks, the lamp posts at night, the cars (and a
   bridge's deck between the cars under it and on it), the tunnels' roofs, spray, dust, smoke, sparks and bits of
   carbon, the darker edges of the picture at night, and the rain on the screen. render.js works out where everything
   is, the same lists its own drawing uses (Renderer.liveStep), and which of these the engine draws this picture: the
   ones before the first it can't draw (the Dam's water and dam, the start lights) - that one and those after it
   render.js draws itself, as today, over the engine's picture. */
(function () {
  'use strict';
  const PE = window.PixiEngine, PX = window.PIXI;
  if (!PE || !PE.internal || !PX) return;
  const I = PE.internal, E_ = I.Engine.prototype, colour = I.colour;

  // a colour (css) and its strength as the 4 bytes an instance carries (red, green, blue, alpha)
  function col4(css, alpha) { const c = colour(css); return I.rgba(c.c, c.a * (alpha === undefined ? 1 : alpha)); }
  function col4n(c, a) { return I.rgba(c, a); }

  /* ---- 1. quads: one shape drawn many times by the graphics chip - each one's middle, its two half-sides (its size and
     turn), what it shows (a part of the pictures below, or a disc or a ring worked out for each pixel: smooth at any
     size) and its colour. One block of them for each kind of thing, filled again each picture. ---- */
  const QV = [
    'in vec2 aCorner;', 'in vec2 aC;', 'in vec4 aXY;', 'in vec4 aUV;', 'in vec4 aCol;', 'in float aKind;',
    'out vec2 vUV;', 'out vec2 vL;', 'out vec4 vCol;', 'out float vKind;', 'out vec2 vShape;', 'out float vAA;',
    'uniform mat3 uProjectionMatrix;', 'uniform mat3 uWorldTransformMatrix;', 'uniform mat3 uTransformMatrix;', 'uniform float uPx;',
    'void main() {',
    '  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;',
    '  vec2 p = aC + aXY.xy * aCorner.x + aXY.zw * aCorner.y;',
    '  gl_Position = vec4((mvp * vec3(p, 1.0)).xy, 0.0, 1.0);',
    '  vec2 t = aCorner * 0.5 + 0.5;',
    '  vUV = vec2(mix(aUV.x, aUV.z, t.x), mix(aUV.y, aUV.w, t.y));',
    '  vL = aCorner; vCol = aCol; vKind = aKind; vShape = aUV.xy;',
    '  vAA = 1.0 / max(length(aXY.xy) * uPx, 0.001);',            // (one pixel, in the shape's own size)
    '}'].join('\n');
  const QF = [
    'in vec2 vUV;', 'in vec2 vL;', 'in vec4 vCol;', 'in float vKind;', 'in vec2 vShape;', 'in float vAA;', 'out vec4 finalColor;',
    'uniform sampler2D uTex;',
    'void main() {',
    '  vec4 k = vec4(vCol.rgb * vCol.a, vCol.a);',
    '  if (vKind < 0.5) finalColor = texture(uTex, vUV) * k;',
    '  else if (vKind > 2.5) finalColor = k;',
    '  else {',
    '    float d = length(vL);',
    '    float c = vKind < 1.5 ? clamp((vShape.x - d) / vAA + 0.5, 0.0, 1.0) : clamp((vShape.y - abs(d - vShape.x)) / vAA + 0.5, 0.0, 1.0);',
    '    finalColor = k * c;',
    '  }',
    '}'].join('\n');
  const KIND = { pic: 0, disc: 1, ring: 2, solid: 3 };
  const QF32 = 12;                // (numbers for each one: middle 2, half-sides 4, picture or shape 4, colour 1, kind 1)

  function Quads(E, shader) {
    this.E = E; this.shader = shader;
    this.cap = 0; this.n = 0; this.f = null; this.u = null; this.buf = null; this.geo = null; this.mesh = null;
  }
  Quads.prototype.begin = function () { this.n = 0; };
  Quads.prototype.room = function (k) {
    if (this.n + k <= this.cap) return;
    let cap = Math.max(256, this.cap);
    while (cap < this.n + k) cap *= 2;
    const f = new Float32Array(cap * QF32);
    if (this.f) f.set(this.f.subarray(0, this.n * QF32));
    this.f = f; this.u = new Uint32Array(f.buffer); this.cap = cap;
    // a new block on the graphics chip that size (the old one let go)
    const E = this.E, old = this.geo, oldBuf = this.buf;
    this.buf = new PX.Buffer({ size: cap * QF32 * 4, usage: PX.BufferUsage.VERTEX | PX.BufferUsage.COPY_DST });
    const B = this.buf, st = QF32 * 4;
    this.geo = new PX.Geometry({
      attributes: {
        aCorner: { buffer: E.liveBase().pos, format: 'float32x2' },
        aC: { buffer: B, format: 'float32x2', offset: 0, stride: st, instance: true },
        aXY: { buffer: B, format: 'float32x4', offset: 8, stride: st, instance: true },
        aUV: { buffer: B, format: 'float32x4', offset: 24, stride: st, instance: true },
        aCol: { buffer: B, format: 'unorm8x4', offset: 40, stride: st, instance: true },
        aKind: { buffer: B, format: 'float32', offset: 44, stride: st, instance: true }
      },
      indexBuffer: E.liveBase().idx, instanceCount: 1 });
    if (!this.mesh) { this.mesh = new PX.Mesh({ geometry: this.geo, shader: this.shader }); this.mesh.state = E.liveState(false, false); }
    else this.mesh.geometry = this.geo;
    if (old) { try { old.destroy(false); } catch (e) { /* ignore */ } }
    if (oldBuf) { try { oldBuf.destroy(); } catch (e) { /* ignore */ } }
  };
  // one: its middle (x, y), half-sides (ax, ay) and (bx, by), the picture's part (u0..v1) or the shape (disc: radius;
  // ring: radius, half its width - in the half-side's size), colour (4 bytes) and kind
  Quads.prototype.add = function (x, y, ax, ay, bx, by, u0, v0, u1, v1, c, kind) {
    if (this.n >= this.cap) this.room(1);
    const f = this.f, o = this.n * QF32;
    f[o] = x; f[o + 1] = y; f[o + 2] = ax; f[o + 3] = ay; f[o + 4] = bx; f[o + 5] = by;
    f[o + 6] = u0; f[o + 7] = v0; f[o + 8] = u1; f[o + 9] = v1; this.u[o + 10] = c; f[o + 11] = kind;
    this.n++;
  };
  // a disc of radius r (a pixel's margin m round it, for its smooth edge)
  Quads.prototype.disc = function (x, y, r, c, m) { const h = r + m; this.add(x, y, h, 0, 0, h, r / h, 0, 0, 0, c, KIND.disc); };
  // a ring of radius r, lw wide
  Quads.prototype.ring = function (x, y, r, lw, c, m) { const h = r + lw / 2 + m; this.add(x, y, h, 0, 0, h, r / h, lw / 2 / h, 0, 0, c, KIND.ring); };
  // a picture's part placed by its middle and turn (cs, sn), the rectangle (dx, dy, dw, dh) in its own frame
  Quads.prototype.pic = function (x, y, cs, sn, dx, dy, dw, dh, uv, c) {
    const mx = dx + dw / 2, my = dy + dh / 2;
    this.add(x + cs * mx - sn * my, y + sn * mx + cs * my, cs * dw / 2, sn * dw / 2, -sn * dh / 2, cs * dh / 2, uv[0], uv[1], uv[2], uv[3], c, KIND.pic);
  };
  // a solid line from (x0, y0) to (x1, y1), w wide
  Quads.prototype.line = function (x0, y0, x1, y1, w, c) {
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1e-6, ux = dx / L, uy = dy / L;
    this.add((x0 + x1) / 2, (y0 + y1) / 2, dx / 2, dy / 2, -uy * w / 2, ux * w / 2, 0, 0, 0, 0, c, KIND.solid);
  };
  Quads.prototype.end = function () {
    if (!this.mesh) return;
    if (!this.n) { this.mesh.visible = false; return; }
    this.E.app.renderer.buffer.write(this.buf, this.f.subarray(0, this.n * QF32));
    this.geo.instanceCount = this.n;
    this.mesh.visible = true;
  };
  Quads.prototype.destroy = function () {
    try { if (this.mesh) { if (this.mesh.parent) this.mesh.parent.removeChild(this.mesh); this.mesh.destroy(); } if (this.geo) this.geo.destroy(false); if (this.buf) this.buf.destroy(); } catch (e) { /* ignore */ }
    this.mesh = this.geo = this.buf = null; this.cap = 0;
  };

  // the shared corners of every quad (and of every skid mark's round-ended stroke)
  E_.liveBase = function () {
    if (this.lvBase) return this.lvBase;
    const gpu = this.app.renderer.buffer;
    const mk = function (data, usage, fmt) { const b = new PX.Buffer({ size: data.byteLength, usage: usage | PX.BufferUsage.COPY_DST, indexFormat: fmt }); gpu.write(b, data); return b; };
    const pos = mk(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), PX.BufferUsage.VERTEX);
    const idx = mk(new Uint16Array([0, 1, 2, 0, 2, 3]), PX.BufferUsage.INDEX, 'uint16');
    // a stroke's piece with round ends: [along (0 start, 1 end), out along (in widths), out across] for each corner
    const SEG = 6, P = [], IX = [];
    P.push(0, 0, -1, 0, 0, 1, 1, 0, 1, 1, 0, -1);            // the middle: a rectangle
    IX.push(0, 1, 2, 0, 2, 3);
    for (let end = 0; end < 2; end++) {
      const c0 = P.length / 3;
      P.push(end, 0, 0);
      for (let k = 0; k <= SEG; k++) {
        const t = Math.PI / 2 + Math.PI * k / SEG, ax = Math.cos(t) * (end ? -1 : 1), ay = Math.sin(t);
        P.push(end, ax, ay);
      }
      for (let k = 0; k < SEG; k++) IX.push(c0, c0 + 1 + k, c0 + 2 + k);
    }
    const cap = mk(new Float32Array(P), PX.BufferUsage.VERTEX), capIdx = mk(new Uint16Array(IX), PX.BufferUsage.INDEX, 'uint16');
    this.lvBase = { pos: pos, idx: idx, cap: cap, capIdx: capIdx };
    return this.lvBase;
  };
  // how the moving world's blocks are drawn: over everything before them (dt: the depth test, dw: depth written)
  E_.liveState = function (dt, dw) {
    const k = (dt ? 1 : 0) + (dw ? 2 : 0), S = this.lvStates || (this.lvStates = {});
    if (!S[k]) { const s = PX.State.for2d(); s.depthTest = !!dt; s.depthMask = !!dw; S[k] = s; }
    return S[k];
  };

  /* ---- 2. the pictures the quads show: the spray's veils, the standing water's pools, a bit of carbon - made once
     (render.js's own pictures), laid side by side in one picture with a little room round each ---- */
  E_.liveAtlas = function () {
    if (this.lvAtlas) return this.lvAtlas;
    const R = this.R, V = R.veilSprites(), items = [['soft', V.soft], ['combo', V.combo]];
    for (let v = 0; v < 4; v++) items.push(['pd' + v, R.puddleSprite(v, false)], ['pn' + v, R.puddleSprite(v, true)]);
    // a bit of carbon (version 21's debris): its three corners in a square from -1 to 1
    const tri = document.createElement('canvas'); tri.width = tri.height = 64;
    { const g = tri.getContext('2d'); g.translate(32, 32); g.scale(30, 30); g.fillStyle = '#ffffff';
      g.beginPath(); g.moveTo(-1, -0.4); g.lineTo(1, 0); g.lineTo(-0.3, 0.6); g.closePath(); g.fill(); }
    items.push(['tri', tri]);
    const W = 1024, PAD = 4, uv = {};
    let x = PAD, y = PAD, row = 0;
    const place = [];
    for (const it of items) {
      const w = it[1].width, h = it[1].height;
      if (x + w + PAD > W) { x = PAD; y += row + 2 * PAD; row = 0; }
      place.push([it, x, y]); x += w + 2 * PAD; row = Math.max(row, h);
    }
    const H = Math.pow(2, Math.ceil(Math.log2(y + row + PAD)));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    for (const pl of place) {
      const c = pl[0][1];
      g.drawImage(c, pl[1], pl[2]);
      uv[pl[0][0]] = [pl[1] / W, pl[2] / H, (pl[1] + c.width) / W, (pl[2] + c.height) / H];
    }
    // (the debris's square: the corners -1..1 are its whole picture)
    const tex = new PX.Texture({ source: new PX.CanvasSource({ resource: cv, scaleMode: 'linear', autoGenerateMipmaps: true, addressMode: 'clamp-to-edge' }) });
    this.lvAtlas = { cv: cv, tex: tex, uv: uv };
    return this.lvAtlas;
  };
  // the quads' drawing: world (px: pixels to the metre, set each picture) or the screen
  E_.liveQuads = function (name, screen) {
    const L = this.lv;
    if (!L.q[name]) {
      const at = this.liveAtlas(), k = screen ? 'shS' : 'shW';
      // (one shader for all the world's blocks, one for the screen's: PixiJS keeps what it has set up for the last)
      const sh = L[k] || (L[k] = PX.Shader.from({ gl: { vertex: QV, fragment: QF, name: 'live-quads' }, resources: { uTex: at.tex.source, liveq: screen ? L.uniS : L.uniW } }));
      L.q[name] = new Quads(this, sh);
      L.q[name].room(256);
    }
    return L.q[name];
  };

  /* ---- 3. pictures made by render.js (the cars', the lights' glow, a disc, a ring): one texture each, kept with the
     picture ---- */
  // (the cars' pictures are made at the size they are drawn - render.js picks the size closest to the screen's -, so
  //  no smaller copies are made of them: each new one goes to the graphics chip quickly; the disc and the rings are
  //  drawn much smaller than they are made, so they have them - made with the programs, behind the loading card)
  E_.texOf = function (cv, mip) {
    const M = this.lvTex || (this.lvTex = new WeakMap());
    let t = M.get(cv);
    if (!t) {
      t = new PX.Texture({ source: new PX.CanvasSource({ resource: cv, scaleMode: 'linear', autoGenerateMipmaps: !!mip, addressMode: 'clamp-to-edge' }) });
      M.set(cv, t);
      (this.lvTexList || (this.lvTexList = [])).push(t);
    }
    return t;
  };
  // a white disc and rings (each its width a share of its radius), smooth-edged, for the cars' circles
  E_.discCv = function () {
    if (this.lvDisc) return this.lvDisc;
    const cv = document.createElement('canvas'); cv.width = cv.height = 128;
    const g = cv.getContext('2d'); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(64, 64, 62, 0, 2 * Math.PI); g.fill();
    return (this.lvDisc = cv);
  };
  E_.ringCv = function (share) {
    const M = this.lvRing || (this.lvRing = {}), k = share.toFixed(3);
    if (M[k]) return M[k];
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d'), r = 120 / (1 + share / 2);
    g.strokeStyle = '#ffffff'; g.lineWidth = r * share; g.beginPath(); g.arc(128, 128, r, 0, 2 * Math.PI); g.stroke();
    return (M[k] = { cv: cv, r: r });
  };

  /* ---- 4. the cars: each one's steps from render.js (Renderer.carOps - the same pictures as today's drawing), as
     sprites in its order: a picture, a square of colour, a disc or a ring ---- */
  E_.liveCars = function (box, ops) {
    const L = this.lv, pool = box.pool || (box.pool = []);
    let n = 0;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i];
      let s = pool[n];
      if (!s) { s = pool[n] = new PX.Sprite(PX.Texture.WHITE); box.c.addChild(s); }
      n++;
      s.visible = true;
      if (o.k === 'img' || o.k === 'rect') {
        const t = o.k === 'img' ? this.texOf(o.img) : PX.Texture.WHITE;
        if (s.texture !== t) s.texture = t;
        s.anchor.set(-o.dx / o.dw, -o.dy / o.dh);
        s.position.set(o.x, o.y);
        s.rotation = o.a;
        s.scale.set(o.s * o.dw / t.width, o.s * o.dh / t.height);
        if (o.k === 'rect') { const c = colour(o.col); s.tint = c.c; s.alpha = c.a * o.al; } else { s.tint = 0xffffff; s.alpha = o.al; }
      } else {
        // a disc, or a ring (its picture made for that width to radius)
        let t, rr;
        if (o.k === 'disc') { t = this.texOf(this.discCv(), true); rr = 62; } else { const rg = this.ringCv(o.lw / o.r); t = this.texOf(rg.cv, true); rr = rg.r; }
        if (s.texture !== t) s.texture = t;
        s.anchor.set(0.5, 0.5);
        s.position.set(o.x, o.y);
        s.rotation = 0;
        const k = o.r / rr;
        s.scale.set(k, k);
        const c = colour(o.col); s.tint = c.c; s.alpha = c.a * o.al;
      }
    }
    for (let i = n; i < pool.length; i++) pool[i].visible = false;
    box.c.visible = n > 0;
  };

  /* ---- 5. skid marks: each a short stroke with round ends, 34 cm wide, drawn from one shape by the graphics chip
     (made for each mark there), all at one depth: where marks overlap the ground is darkened once, as a canvas
     strokes a shape. Added as they come; all made again when the oldest are let go ---- */
  const SKV = [
    'in vec3 aCap;', 'in vec4 aSeg;',
    'uniform mat3 uProjectionMatrix;', 'uniform mat3 uWorldTransformMatrix;', 'uniform mat3 uTransformMatrix;', 'uniform float uR;', 'uniform float uZ;',
    'void main() {',
    '  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;',
    '  vec2 d = aSeg.zw - aSeg.xy; float L = length(d); vec2 u = L > 1e-6 ? d / L : vec2(1.0, 0.0); vec2 n = vec2(-u.y, u.x);',
    '  vec2 p = mix(aSeg.xy, aSeg.zw, aCap.x) + (u * aCap.y + n * aCap.z) * uR;',
    '  gl_Position = vec4((mvp * vec3(p, 1.0)).xy, uZ, 1.0);',
    '}'].join('\n');
  const SKF = ['out vec4 finalColor;', 'uniform vec4 uCol;', 'void main() { finalColor = uCol; }'].join('\n');
  function skidShader(uni) { return PX.Shader.from({ gl: { vertex: SKV, fragment: SKF, name: 'live-skids' }, resources: { skid: uni } }); }
  E_.liveSkids = function (sk, sc) {
    const L = this.lv, S = L.sk || (L.sk = { n: 0, cap: 0, cut: -1, len: 0, buf: null, geo: null, mesh: null, f: null });
    const list = sk.list;
    // (made again from the start: the oldest let go, the marks cleared, or the block too small)
    if (S.cut !== sk.cut || list.length < S.len || list.length > S.cap) {
      if (list.length > S.cap) {
        let cap = Math.max(512, S.cap);
        while (cap < list.length) cap *= 2;
        const old = S.geo, oldB = S.buf;
        S.cap = cap; S.f = new Float32Array(cap * 4);
        S.buf = new PX.Buffer({ size: cap * 16, usage: PX.BufferUsage.VERTEX | PX.BufferUsage.COPY_DST });
        const base = this.liveBase();
        S.geo = new PX.Geometry({ attributes: { aCap: { buffer: base.cap, format: 'float32x3' }, aSeg: { buffer: S.buf, format: 'float32x4', instance: true } }, indexBuffer: base.capIdx, instanceCount: 1 });
        if (!S.mesh) {
          S.uni = new PX.UniformGroup({ uR: { value: 0.17, type: 'f32' }, uZ: { value: -0.999, type: 'f32' }, uCol: { value: new Float32Array([0, 0, 0, 0]), type: 'vec4<f32>' } });
          S.mesh = new PX.Mesh({ geometry: S.geo, shader: skidShader(S.uni) });
          S.mesh.state = this.liveState(true, true);
          const a = 0.33, c = 15 / 255;
          S.uni.uniforms.uCol = new Float32Array([c * a, c * a, c * a, a]);
          L.slot.skid.addChild(S.mesh);
        } else S.mesh.geometry = S.geo;
        if (old) { try { old.destroy(false); } catch (e) { /* ignore */ } }
        if (oldB) { try { oldB.destroy(); } catch (e) { /* ignore */ } }
      }
      S.n = 0; S.cut = sk.cut;
    }
    // the marks added since
    if (list.length > S.n) {
      const f = S.f, from = S.n;
      for (let i = from; i < list.length; i++) { const s = list[i], o = i * 4; f[o] = s[0]; f[o + 1] = s[1]; f[o + 2] = s[2]; f[o + 3] = s[3]; }
      this.app.renderer.buffer.write(S.buf, f.subarray(from * 4, list.length * 4), from * 16);
      S.n = list.length;
    }
    S.len = list.length;
    // (their depth: the layer just over the track's top one - nearer than all of the static world, whatever its count)
    S.uni.uniforms.uZ = 1 - (sc.layers + 1) * sc.uni.uniforms.uStep;
    S.geo.instanceCount = Math.max(1, S.n);
    S.mesh.visible = S.n > 0;
  };

  /* ---- 6. the dry line coming through after rain (render.js's drawDryLine): its seven strands along the racing line,
     each a strip with its broken pattern worked out for each pixel (round ends), as wide, strong and broken as the
     track is dry - just under what is painted on the track (its depth: the layers record a mark there), so the
     kerbs, the lines and the grid boxes stay on top as today ---- */
  // (the shaders here are compiled as the oldest WebGL's language - as PixiJS gives them - so no lists of numbers made
  //  in them, and the pixels' numbers are of middling precision: the distance along the strand is kept small - each
  //  piece's own (0 to 2 m), with where in the pattern the piece starts worked out for the piece)
  const DRV = [
    'in vec2 aP;', 'in vec2 aN;', 'in float aS0;', 'in float aSl;', 'in float aE;',
    'out float vS0;', 'out float vSl;', 'out float vLat;',
    'uniform mat3 uProjectionMatrix;', 'uniform mat3 uWorldTransformMatrix;', 'uniform mat3 uTransformMatrix;',
    // (uW and uLen are the fragment shader's too: the same precision both sides)
    'uniform float uStep;', 'uniform mediump float uW;', 'uniform float uPad;', 'uniform float uLayer;', 'uniform float uOff;', 'uniform mediump float uLen;',
    'void main() {',
    '  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;',
    '  float h = uW * 0.5 + uPad;',
    '  vec2 p = aP + aN * aE * h;',
    '  gl_Position = vec4((mvp * vec3(p, 1.0)).xy, 1.0 - (uLayer + 1.0) * uStep, 1.0);',
    '  vS0 = mod(aS0 + uOff, uLen); vSl = aSl; vLat = aE * h;',
    '}'].join('\n');
  const DRF = [
    'in float vS0;', 'in float vSl;', 'in float vLat;', 'out vec4 finalColor;',
    'uniform float uW;', 'uniform float uA;', 'uniform float uLen;', 'uniform float uNum;', 'uniform float uAA;',
    'uniform vec4 uP0;', 'uniform vec4 uP1;', 'uniform vec4 uP2;', 'uniform vec3 uCol;',
    'float pat(int i) {',
    '  if (i == 0) return uP0.x; if (i == 1) return uP0.y; if (i == 2) return uP0.z; if (i == 3) return uP0.w;',
    '  if (i == 4) return uP1.x; if (i == 5) return uP1.y; if (i == 6) return uP1.z; if (i == 7) return uP1.w;',
    '  if (i == 8) return uP2.x; if (i == 9) return uP2.y; if (i == 10) return uP2.z; return uP2.w;',
    '}',
    'void main() {',
    '  float hw = uW * 0.5, m = mod(vS0 + vSl, uLen), best = 1e9, a = 0.0;',
    '  for (int i = 0; i < 12; i += 2) {',
    '    if (float(i) >= uNum) break;',
    '    float b = a + pat(i);',
    '    for (int k = -1; k <= 1; k++) {',
    '      float lo = a + float(k) * uLen, hi = b + float(k) * uLen;',
    '      float dx = max(max(lo - m, m - hi), 0.0);',
    '      best = min(best, length(vec2(dx, vLat)) - hw);',
    '    }',
    '    a = b + pat(i + 1);',
    '  }',
    '  float c = clamp(0.5 - best / uAA, 0.0, 1.0) * uA;',
    '  finalColor = vec4(uCol * c, c);',
    '}'].join('\n');
  function dryUni() {
    return new PX.UniformGroup({ uW: { value: 0.3, type: 'f32' }, uPad: { value: 0.05, type: 'f32' }, uLayer: { value: 0, type: 'f32' },
      uA: { value: 0, type: 'f32' }, uOff: { value: 0, type: 'f32' }, uLen: { value: 1, type: 'f32' }, uNum: { value: 12, type: 'f32' }, uAA: { value: 0.05, type: 'f32' },
      uP0: { value: new Float32Array(4), type: 'vec4<f32>' }, uP1: { value: new Float32Array(4), type: 'vec4<f32>' }, uP2: { value: new Float32Array(4), type: 'vec4<f32>' },
      uCol: { value: new Float32Array(3), type: 'vec3<f32>' } });
  }
  function dryShader(ground, uni) { return PX.Shader.from({ gl: { vertex: DRV, fragment: DRF, name: 'live-dry' }, resources: { ground: ground, dry: uni } }); }
  const DRY_OFFS = [-1.1, -0.82, -0.55, 0.55, 0.82, 1.1, 0];
  const DRY_DASH = [4.2, 3.1, 1.6, 1.9, 7.5, 4.4, 2.4, 1.2, 9.8, 2.7, 3.3, 5.1];
  // the strands for this track: each chunk of the track a strip of its own (a canvas starts the pattern again on each)
  // (one: only the next strand - the engine's steps make them one at a time; sc.dryB holds those made so far)
  E_.dryStrands = function (sc, T, chunks, one) {
    if (sc.dry) return sc.dry;
    const gpu = this.app.renderer.buffer, N = T.n, out = sc.dryB || (sc.dryB = []);
    const j0 = out.length;
    for (let j = j0; j < DRY_OFFS.length; j++) {
      if (one && j > j0) break;
      const d0 = DRY_OFFS[j], P = [], Nn = [], S0 = [], Sl = [], Eg = [], IX = [];
      for (const ch of chunks) {
        const pts = [];
        for (let k = ch[0]; k <= ch[1]; k++) {
          const i = k % N, nx = -Math.sin(T.hd[i]), ny = Math.cos(T.hd[i]);
          const wob = 0.3 * Math.sin(k * 0.045) + 0.16 * Math.sin(k * 0.13 + 2.1) + 0.06 * Math.sin(k * 0.71 + d0 * 9), d = d0 + wob;
          pts.push(T.rlX[i] + nx * d, T.rlY[i] + ny * d);
        }
        const n = pts.length / 2;
        if (n < 2) continue;
        // (the normal at each point: across the path there - the two pieces either side of it averaged)
        const nrm = [];
        for (let q = 0; q < n; q++) {
          const a = Math.max(0, q - 1), b = Math.min(n - 1, q + 1);
          let tx = pts[2 * b] - pts[2 * a], ty = pts[2 * b + 1] - pts[2 * a + 1];
          const tl = Math.hypot(tx, ty) || 1;
          nrm.push(-ty / tl, tx / tl);
        }
        let s = 0;
        for (let q = 0; q + 1 < n; q++) {
          const len = Math.hypot(pts[2 * q + 2] - pts[2 * q], pts[2 * q + 3] - pts[2 * q + 1]), v = P.length / 2;
          for (const e of [-1, 1]) { P.push(pts[2 * q], pts[2 * q + 1]); Nn.push(nrm[2 * q], nrm[2 * q + 1]); S0.push(s); Sl.push(0); Eg.push(e); }
          for (const e of [-1, 1]) { P.push(pts[2 * q + 2], pts[2 * q + 3]); Nn.push(nrm[2 * q + 2], nrm[2 * q + 3]); S0.push(s); Sl.push(len); Eg.push(e); }
          IX.push(v, v + 1, v + 3, v, v + 3, v + 2);
          s += len;
        }
      }
      const mk = function (data, usage, fmt) { const b = new PX.Buffer({ size: data.byteLength, usage: usage | PX.BufferUsage.COPY_DST, indexFormat: fmt }); gpu.write(b, data); return b; };
      const nv = P.length / 2, ix = nv > 65535 ? new Uint32Array(IX) : new Uint16Array(IX);
      const geo = new PX.Geometry({ attributes: {
        aP: { buffer: mk(new Float32Array(P), PX.BufferUsage.VERTEX), format: 'float32x2' },
        aN: { buffer: mk(new Float32Array(Nn), PX.BufferUsage.VERTEX), format: 'float32x2' },
        aS0: { buffer: mk(new Float32Array(S0), PX.BufferUsage.VERTEX), format: 'float32' },
        aSl: { buffer: mk(new Float32Array(Sl), PX.BufferUsage.VERTEX), format: 'float32' },
        aE: { buffer: mk(new Float32Array(Eg), PX.BufferUsage.VERTEX), format: 'float32' } },
        indexBuffer: mk(ix, PX.BufferUsage.INDEX, ix instanceof Uint16Array ? 'uint16' : 'uint32') });
      const uni = dryUni();
      const mesh = new PX.Mesh({ geometry: geo, shader: dryShader(sc.uni, uni) });
      mesh.state = this.liveState(true, true);
      mesh.visible = false;
      out.push({ mesh: mesh, uni: uni, geo: geo });
    }
    if (out.length < DRY_OFFS.length) return null;
    sc.dry = out; sc.dryB = null;
    return out;
  };
  E_.liveDry = function (sc, T, G, D, pxm) {
    const L = this.lv, k0 = sc.marks && sc.marks.ontrack;
    const st = this.dryStrands(sc, T, G.chunks.map(function (ch) { return [ch.c0, ch.c1]; }));
    for (const s of st) if (s.mesh.parent !== L.dryC) L.dryC.addChild(s.mesh);
    const c = colour(D.col), cr = ((c.c >> 16) & 255) / 255, cg = ((c.c >> 8) & 255) / 255, cb = (c.c & 255) / 255;
    const ld = D.ld, a = D.a, aa = 1 / pxm;
    // (render.js's strokes, in the same order: the middle when nearly dry, then the six strands; each one drawn later
    //  a little nearer, over the ones before it)
    const set = function (s, w, alpha, off, pat, order) {
      const u = s.uni.uniforms;
      u.uW = w; u.uPad = aa; u.uA = alpha; u.uOff = off; u.uAA = aa; u.uLayer = k0 - 0.5 + 0.06 * order;
      let len = 0; for (const v of pat) len += v;
      u.uLen = len > 1e-6 ? len : 1; u.uNum = pat.length;
      const P = new Float32Array(12); P.set(pat);
      u.uP0 = P.subarray(0, 4); u.uP1 = P.subarray(4, 8); u.uP2 = P.subarray(8, 12);
      u.uCol = new Float32Array([cr, cg, cb]);
      s.mesh.visible = alpha > 0.001;
    };
    let order = 0;
    if (ld > 0.45) {
      const f = (ld - 0.45) / 0.55;
      set(st[6], 0.6 + 1.8 * f, a * f * 0.6, 0, [13, 3.5 * (1 - f), 6, 2.4 * (1 - f), 21, 4.2 * (1 - f), 9, 1.8 * (1 - f)], order++);
    } else st[6].mesh.visible = false;
    const gap = Math.max(0.08, 1 - ld), w = 0.3 + 0.35 * ld;
    const dash = DRY_DASH.map(function (v, q) { return q % 2 ? v * gap : v; });
    const strands = [[1, 0.75, 0], [4, 0.75, 6.1], [0, 0.35, 3.1], [2, 0.45, 9.4], [3, 0.45, 12.2], [5, 0.35, 1.7]];
    for (const sd of strands) set(st[sd[0]], w, a * sd[1] * (0.75 + 0.25 * ld), sd[2], dash, order++);
    // (in the order drawn)
    const ord = [6, 1, 4, 0, 2, 3, 5];
    for (let i = 0; i < ord.length; i++) if (L.dryC.getChildIndex(st[ord[i]].mesh) !== i) L.dryC.setChildIndex(st[ord[i]].mesh, i);
    L.dryC.visible = true;
  };

  /* ---- 7. the overlays: a bridge's deck, the tunnels' roofs (recorded once with the track) as PixiJS shapes ---- */
  E_.overlayOf = function (rec, memo) {
    const g = new PX.Graphics();
    for (const o of rec.ops) {
      if (o.k !== 'fill' && o.k !== 'stroke') continue;
      const subs = I.flatten(o.p, []), sc = I.scaleOf(o.m || I.I6);
      let st;
      if (typeof o.s === 'string') { const c = colour(o.s); st = { color: c.c, alpha: c.a * o.a }; } else st = this.style(memo, o.s, o.a, o.sm, o.m);
      if (o.k === 'fill') {
        let any = false;
        for (const sb of subs) if (sb.p.length >= 6) { g.poly(sb.p, true); any = true; }
        if (any) g.fill(st);
      } else {
        const parts = o.dash && o.dash.length && o.dash.some(function (v) { return v > 0; }) ? I.dashes(subs, o.dash, o.doff || 0, sc) : subs;
        let any = false;
        for (const sb of parts) {
          if (sb.p.length < 4) continue;
          g.moveTo(sb.p[0], sb.p[1]);
          for (let i = 2; i < sb.p.length; i += 2) g.lineTo(sb.p[i], sb.p[i + 1]);
          if (sb.closed) g.closePath();
          any = true;
        }
        if (any) g.stroke(Object.assign({}, st, { width: o.w * sc, cap: o.cap, join: o.join, miterLimit: o.ml }));
      }
    }
    return g;
  };

  /* ---- 8. each picture: the moving world's blocks in today's order, those the engine draws this picture filled in,
     the others hidden ---- */
  const SLOTS = ['dry', 'pud', 'rip', 'skid', 'posts', 'carsLo', 'bridge', 'carsHi', 'over', 'spray', 'parts'];
  E_.liveMake = function () {
    if (this.lv) return this.lv;
    const L = this.lv = { q: {}, slot: {} };
    L.uniW = new PX.UniformGroup({ uPx: { value: 1, type: 'f32' } });
    L.uniS = new PX.UniformGroup({ uPx: { value: 1, type: 'f32' } });
    // (each a group of its own: what changes in it each picture - things shown, hidden, moved - is gone over without the
    //  static world's hundreds of blocks; and it moves with the view as one)
    L.wc = new PX.Container({ isRenderGroup: true }); L.wc.label = 'moving world';
    L.sc = new PX.Container({ isRenderGroup: true }); L.sc.label = 'moving world (screen)';
    // (each block's place, kept by an empty container in its slot)
    for (const k of SLOTS) { const c = new PX.Container(); c.label = k; L.slot[k] = c; L.wc.addChild(c); }
    L.dryC = L.slot.dry;
    L.lo = { c: L.slot.carsLo, pool: null }; L.hi = { c: L.slot.carsHi, pool: null };
    return L;
  };
  E_.liveFrame = function (sc, T, G, live) {
    const w = this.world, stage = this.app.stage;
    if (!live) { if (this.lv) { this.lv.wc.visible = false; this.lv.sc.visible = false; } return; }
    const L = this.liveMake(), R = this.R, up = live.upTo, A = live.act || {};
    if (L.wc.parent !== w || w.children[w.children.length - 1] !== L.wc) w.addChild(L.wc);
    if (L.sc.parent !== stage || stage.children[stage.children.length - 1] !== L.sc) stage.addChild(L.sc);
    L.wc.visible = true; L.sc.visible = true;
    const pxm = R.cam.z * R.dpr;                 // (pixels to the metre)
    L.uniW.uniforms.uPx = pxm; L.uniS.uniforms.uPx = R.dpr;
    const m = 1 / pxm;                            // (a pixel, in metres)
    const on = function (k) { return up > live.idx[k] && A[k]; };
    const tt = {}; let t0 = performance.now(); const lap = function (k) { const t = performance.now(); tt[k] = +(t - t0).toFixed(1); t0 = t; };
    this.lvLast = tt;
    // the dry line
    if (on('dry') && live.dry && sc.marks && sc.marks.ontrack !== undefined) this.liveDry(sc, T, G, live.dry, pxm);
    else L.dryC.visible = false;
    lap('dry');
    // standing water, and the rings of the drops landing in it (one block: each block is a call of its own each
    // picture, and PixiJS's work for one is more than for a few hundred things in it)
    const qp = this.liveQuads('below');
    qp.begin();
    if (on('pud') && live.pud) {
      const P = live.pud, at = this.liveAtlas(), c = col4n(0xffffff, P.a);
      for (const p of P.list) {
        const cs = Math.cos(p.a), sn = Math.sin(p.a);
        qp.pic(p.x, p.y, cs, sn, -p.l, -p.w, 2 * p.l, 2 * p.w, at.uv[(live.night ? 'pn' : 'pd') + p.v], c);
      }
      const rc = live.night ? col4('rgb(170,185,210)', 0.2 * P.a) : col4('rgb(235,242,250)', 0.26 * P.a);
      for (const r of P.rip) qp.ring(r.x, r.y, 0.08 + r.t * 1.0, 0.045, rc, m);
    }
    this.placeQ(qp, 'pud');
    lap('pud');
    // skid marks
    if (on('skid') && live.skids) this.liveSkids(live.skids, sc);
    else if (L.sk && L.sk.mesh) L.sk.mesh.visible = false;
    lap('skid');
    // the lamp posts at night
    const qo = this.liveQuads('posts');
    qo.begin();
    if (on('posts') && live.posts) { const c = col4('#fff8e0'); const P = live.posts; for (let i = 0; i < P.length; i += 2) qo.disc(P[i], P[i + 1], 0.55, c, m); }
    this.placeQ(qo, 'posts');
    // the cars (under a bridge, the bridge, on it and everywhere else)
    const carsOn = on('cars') && !this.lvNoCars;
    this.liveCars(L.lo, carsOn && live.lower ? live.lower : []);
    this.liveCars(L.hi, carsOn && live.upper ? live.upper : []);
    this.placeOv(sc, 'ovB', L.slot.bridge, carsOn && live.bridge);
    lap('cars');
    // the tunnels' roofs, the hotel bridge
    this.placeOv(sc, 'ovO', L.slot.over, on('over'));
    // spray, then dust, smoke, sparks, stones, bits of carbon (one block)
    const qs = this.liveQuads('above');
    qs.begin();
    if (on('spray') && live.spray) {
      const Q = live.spray, at = this.liveAtlas();
      for (let i = 0; i < Q.length; i += 10) qs.pic(Q[i + 1], Q[i + 2], Q[i + 3], Q[i + 4], Q[i + 5], Q[i + 6], Q[i + 7], Q[i + 8], Q[i] ? at.uv.combo : at.uv.soft, col4n(0xffffff, Q[i + 9]));
    }
    lap('spray');
    if (on('parts') && live.parts) this.liveParts(qs, live.parts, m);
    this.placeQ(qs, 'spray');
    lap('parts');
    // on the screen: the darker edges at night, then the rain
    this.liveScreen(live, on('vig'), on('rain'));
    lap('screen');
  };
  // a block of quads into its slot (once)
  E_.placeQ = function (q, slot) {
    const L = this.lv, c = L.slot[slot];
    if (q.mesh && q.mesh.parent !== c) c.addChild(q.mesh);
    q.end();
  };
  E_.placeOv = function (sc, k, slot, show) {
    const g = sc.ov && sc.ov[k];
    for (const ch of slot.children.slice()) if (ch !== g) slot.removeChild(ch);
    if (!g) return;
    if (g.parent !== slot) slot.addChild(g);
    g.visible = !!show;
  };
  // render.js's particles (updateParticles), as it draws them
  E_.liveParts = function (q, parts, m) {
    const at = this.liveAtlas();
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], t = p.life / p.max;
      if (p.kind === 'spark') {
        q.line(p.x, p.y, p.x - p.vx * 0.03, p.y - p.vy * 0.03, 0.18, col4n((255 << 16) | (Math.floor(170 + 80 * t) << 8) | 60, +t.toFixed(2)));
      } else if (p.kind === 'smoke') {
        q.disc(p.x, p.y, p.r + (1 - t) * 2.4, col4n(0xebebeb, +(0.42 * t).toFixed(2)), m);
      } else if (p.kind === 'stone' || p.kind === 'clod') {
        const h = Math.sin(Math.PI * (1 - t)), r = p.r * (1 + 0.6 * h);
        q.disc(p.x + 0.12 * h, p.y + 0.18 * h, p.r, col4n(0, 0.25), m);
        q.disc(p.x, p.y, r, col4(p.kind === 'stone' ? (p.shade ? '#3f3a33' : '#5a5349') : (p.shade ? '#4b3f2a' : '#3d5a24')), m);
      } else if (p.kind === 'debris') {
        const cs = Math.cos(p.rot), sn = Math.sin(p.rot), r = p.r;
        q.add(p.x, p.y, cs * r, sn * r, -sn * r, cs * r, at.uv.tri[0], at.uv.tri[1], at.uv.tri[2], at.uv.tri[3], col4(p.shade ? '#1b1b1e' : '#3a3b41', Math.min(1, p.life / 3)), KIND.pic);
      } else {
        const gr = p.g || 1;
        q.disc(p.x, p.y, p.r + (1 - t) * 1.5 * gr, p.kind === 'gravel' ? col4n(0xe8dcbe, +(0.22 * t).toFixed(3)) : col4n(0x8c9660, +(0.2 * t).toFixed(3)), m);
      }
    }
  };
  // the screen: the darker edges at night (render.js's picture of them), the rain (its haze, the drops, the splashes)
  E_.liveScreen = function (live, vig, rain) {
    const L = this.lv, R = this.R;
    if (vig && live.vig) {
      const t = this.texOf(live.vig);
      if (!L.vigS) { L.vigS = new PX.Sprite(t); L.sc.addChildAt(L.vigS, 0); }
      if (L.vigS.texture !== t) L.vigS.texture = t;
      L.vigS.position.set(0, 0); L.vigS.width = R.w; L.vigS.height = R.h;
      L.vigS.visible = true;
    } else if (L.vigS) L.vigS.visible = false;
    const q = this.liveQuads('rain', true);
    if (q.mesh && q.mesh.parent !== L.sc) L.sc.addChild(q.mesh);
    q.begin();
    if (rain && live.rainD) {
      const D = live.rainD, W = R.w, H = R.h;
      if (D.shade > 0.005) q.add(W / 2, H / 2, W / 2, 0, 0, H / 2, 0, 0, 0, 0, col4n(D.hz, D.shade), KIND.solid);
      const AL = [0.11, 0.2, 0.32], cs = [col4n(0xd7e2f4, AL[0]), col4n(0xd7e2f4, AL[1]), col4n(0xd7e2f4, AL[2])];
      const P = D.drops;
      for (let i = 0; i < P.length; i++) { const p = P[i]; q.line(p.x, p.y, p.x - p.dx * p.l, p.y - p.dy * p.l, D.lw, cs[p.c]); }
      if (D.rings) {
        const rcs = [col4n(0xd7e4f5, 0.26), col4n(0xd7e4f5, 0.18), col4n(0xd7e4f5, 0.10)], mm = 1 / R.dpr;
        for (const s of D.rings) { const f = (D.now - s.t) / 0.32; if (f >= 1 || f < 0) continue; q.ring(s.x, s.y, (0.8 + 4.2 * f) * D.ph, 0.9, rcs[f < 0.33 ? 0 : f < 0.66 ? 1 : 2], mm); }
      }
    }
    q.end();
  };
  // (everything of the moving world let go: the graphics chip reset, or the engine put away)
  E_.liveDrop = function () {
    const L = this.lv;
    if (!L) return;
    try {
      for (const k in L.q) L.q[k].destroy();
      for (const k of ['shW', 'shS']) if (L[k]) L[k].destroy();
      if (L.sk && L.sk.mesh) { L.sk.mesh.destroy(); if (L.sk.geo) L.sk.geo.destroy(false); if (L.sk.buf) L.sk.buf.destroy(); }
      L.wc.destroy({ children: true }); L.sc.destroy({ children: true });
      if (this.lvAtlas) this.lvAtlas.tex.destroy(true);
      if (this.lvTexList) for (const t of this.lvTexList) t.destroy(false);
      if (this.lvBase) { this.lvBase.pos.destroy(); this.lvBase.idx.destroy(); this.lvBase.cap.destroy(); this.lvBase.capIdx.destroy(); }
    } catch (e) { /* ignore */ }
    this.lv = null; this.lvAtlas = null; this.lvTex = null; this.lvTexList = null; this.lvBase = null; this.lvStates = null; this.lvWarmed = false;
  };
  // a scene let go: its dry line and overlays with it
  E_.liveSceneDrop = function (sc) {
    try {
      for (const s of (sc.dry || sc.dryB || [])) { if (s.mesh.parent) s.mesh.parent.removeChild(s.mesh); s.mesh.shader.destroy(); s.mesh.destroy(); s.geo.destroy(true); }
      if (sc.ov) for (const k in sc.ov) { const g = sc.ov[k]; if (g.parent) g.parent.removeChild(g); g.destroy({ context: true }); }
    } catch (e) { /* ignore */ }
    sc.dry = null; sc.dryB = null; sc.ov = null;
  };
  // (made ready once - behind the loading card: each of the moving world's drawing programs used once, into a tiny
  //  picture of its own, so the graphics chip has them made before a race needs them - making one mid-race holds up
  //  that picture; the pictures they draw from, too)
  //  (part: 0 the blocks of quads, 1 the skid marks, 2 the dry line, 3 the sprites - the engine's steps make them ready
  //  one at a time, as each can take a while the first time; none given: all at once)
  E_.liveWarm = function (sc, part) {
    if (this.lvWarmed) return;
    const all = part === undefined, L = this.liveMake(), r = this.app.renderer, box = new PX.Container(), gone = [], after = [];
    void L;
    const base = this.liveBase(), gpu = r.buffer;
    const mk = function (data, usage, fmt) { const b = new PX.Buffer({ size: data.byteLength, usage: usage | PX.BufferUsage.COPY_DST, indexFormat: fmt }); gpu.write(b, data); gone.push(b); return b; };
    if (all || part === 0) {
      const q = this.liveQuads('warm');
      q.begin(); q.disc(0, 0, 1, col4n(0xffffff, 1), 0.1); q.add(1, 1, 1, 0, 0, 1, 0, 0, 1, 1, col4n(0xffffff, 1), KIND.pic); q.end();
      box.addChild(q.mesh);
      after.push(function () { q.mesh.visible = false; });
    }
    if (all || part === 1) {
      const sg = new PX.Geometry({ attributes: { aCap: { buffer: base.cap, format: 'float32x3' }, aSeg: { buffer: mk(new Float32Array([0, 0, 1, 1]), PX.BufferUsage.VERTEX), format: 'float32x4', instance: true } }, indexBuffer: base.capIdx, instanceCount: 1 });
      const su = new PX.UniformGroup({ uR: { value: 0.5, type: 'f32' }, uZ: { value: 0, type: 'f32' }, uCol: { value: new Float32Array([1, 1, 1, 1]), type: 'vec4<f32>' } });
      const sm = new PX.Mesh({ geometry: sg, shader: skidShader(su) });
      box.addChild(sm);
      after.push(function () { sm.destroy(); sg.destroy(false); });
    }
    if (all || part === 2) {
      const dg = new PX.Geometry({ attributes: {
        aP: { buffer: mk(new Float32Array([0, 0, 0, 0, 2, 0, 2, 0]), PX.BufferUsage.VERTEX), format: 'float32x2' },
        aN: { buffer: mk(new Float32Array([0, 1, 0, 1, 0, 1, 0, 1]), PX.BufferUsage.VERTEX), format: 'float32x2' },
        aS0: { buffer: mk(new Float32Array([0, 0, 0, 0]), PX.BufferUsage.VERTEX), format: 'float32' },
        aSl: { buffer: mk(new Float32Array([0, 0, 2, 2]), PX.BufferUsage.VERTEX), format: 'float32' },
        aE: { buffer: mk(new Float32Array([-1, 1, -1, 1]), PX.BufferUsage.VERTEX), format: 'float32' } },
        indexBuffer: mk(new Uint16Array([0, 1, 3, 0, 3, 2]), PX.BufferUsage.INDEX, 'uint16') });
      const dm = new PX.Mesh({ geometry: dg, shader: dryShader(sc.uni, dryUni()) });
      box.addChild(dm);
      after.push(function () { dm.destroy(); dg.destroy(false); });
    }
    if (all || part === 3) {
      // the disc and the glows' rings (yours, and the one a replay follows), as sprites: PixiJS's own program, and the
      // pictures on the graphics chip
      for (const t of [this.texOf(this.discCv(), true), this.texOf(this.ringCv(0.22 / 4.4).cv, true), this.texOf(this.ringCv(0.24 / 4.4).cv, true)]) {
        const sp = new PX.Sprite(t); sp.width = 2; sp.height = 2; box.addChild(sp);
      }
    }
    const rt = PX.RenderTexture.create({ width: 4, height: 4 });
    try { r.render({ container: box, target: rt, clear: true }); } finally {
      box.removeChildren();
      try { for (const f of after) f(); for (const b of gone) b.destroy(); rt.destroy(true); } catch (e) { /* ignore */ }
    }
    if (all || part === 3) this.lvWarmed = true;
  };
  // which of the moving things the engine can draw on this track's scene (render.js asks before each picture)
  E_.liveCan = function (T) {
    const sc = this.scenes[T.id];
    return sc ? { dry: !!(sc.marks && sc.marks.ontrack !== undefined) } : null;
  };
})();
