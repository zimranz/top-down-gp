/* Version 21: race charts. What happened in a race, lap by lap (places, gaps to the leader, lap times and pit stops),
   kept in memory while the race runs, shown in the Positions / Gaps / Lap times tabs of the results, and let go when
   you leave the results. Nothing is saved. */
(function () {
  'use strict';
  const F1 = window.F1;

  /* code(id): a car's driver id ('NOR'); me: your driver id (or null). */
  function RaceLog(code, me) {
    this.code = code; this.me = me || null;
    this.grid = null; this.cross = {}; this.lt = {}; this.pits = {}; this.stops = {};
  }
  /* The order on the grid (car ids, first to last), once. */
  RaceLog.prototype.setGrid = function (ids) { if (!this.grid && ids && ids.length) this.grid = ids.slice(); };
  /* A car crossed the line: its lap time, the race clock now, and the pit stops it has made. */
  RaceLog.prototype.lap = function (id, t, now, stops) {
    (this.cross[id] = this.cross[id] || []).push(now);
    (this.lt[id] = this.lt[id] || []).push(t);
    if ((stops || 0) > (this.stops[id] || 0)) { (this.pits[id] = this.pits[id] || []).push(this.cross[id].length); this.stops[id] = stops; }
  };
  /* Everything the charts need: { laps, grid: [codes], me, cars: { code: { team, pos: [], gap: [], lt: [], pits: [] } } } */
  RaceLog.prototype.result = function () {
    const self = this, ids = Object.keys(this.cross).map(Number);
    if (!ids.length || !this.grid) return null;
    let N = 0;
    ids.forEach(function (id) { N = Math.max(N, self.cross[id].length); });
    if (N < 1) return null;
    const out = { laps: N, me: this.me, grid: [], cars: {} };
    this.grid.forEach(function (id) { const c = self.code(id); if (c) out.grid.push(c); });
    const car = function (id) {
      const c = self.code(id), d = F1.driver(c);
      return out.cars[c] || (out.cars[c] = { team: d ? d.team : '', pos: [], gap: [], lt: (self.lt[id] || []).map(function (x) { return Math.round(x * 1000) / 1000; }), pits: (self.pits[id] || []).slice() });
    };
    this.grid.forEach(car);
    for (let L = 1; L <= N; L++) {
      const done = ids.filter(function (id) { return self.cross[id].length >= L; }).sort(function (a, b) { return self.cross[a][L - 1] - self.cross[b][L - 1]; });
      if (!done.length) continue;
      const lead = self.cross[done[0]][L - 1];
      done.forEach(function (id, i) { const c = car(id); c.pos[L - 1] = i + 1; c.gap[L - 1] = Math.round((self.cross[id][L - 1] - lead) * 1000) / 1000; });
    }
    return out;
  };

  // ------------------------------------------------------------------ the charts (SVG)
  const NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function teamCol(code) { const d = F1.driver(code), t = d && F1.team(d.team); return t ? t.ui : '#888'; }
  function fmtGap(s) { return s < 60 ? '+' + s.toFixed(1) + ' s' : '+' + Math.floor(s / 60) + ':' + ('0' + (s % 60).toFixed(1)).slice(-4); }

  /* box: the element to draw in; data: RaceLog.result(); kind: 'pos' | 'gap' | 'lt'; st: { follow: [codes] } kept
     between tabs (the drivers you follow, as well as yourself). */
  function draw(box, data, kind, st) {
    box.innerHTML = '';
    if (!data) { box.appendChild(el('p', 'rc-empty', 'No race data for this race.')); return; }
    const codes = Object.keys(data.cars), N = data.laps;
    const finish = codes.slice().sort(function (a, b) {
      const A = data.cars[a], B = data.cars[b];
      return (B.pos.length - A.pos.length) || ((A.pos[A.pos.length - 1] || 99) - (B.pos[B.pos.length - 1] || 99));
    });
    if (!st.follow) {
      st.follow = (data.final || finish).filter(function (c) { return !!data.cars[c]; }).slice(0, 3).filter(function (c) { return c !== data.me; });
      if (data.me) st.follow.unshift(data.me);
    }
    const on = function (c) { return st.follow.indexOf(c) >= 0; };
    // the legend: the drivers followed, the pit stop ring, and how to follow another
    const head = el('div', 'rc-head'), leg = el('div', 'rc-leg');
    st.follow.forEach(function (c) {
      const it = el('span', 'rc-li'), sw = el('i');
      sw.style.background = teamCol(c);
      it.append(sw, document.createTextNode(c + (c === data.me ? ' (you)' : '')));
      leg.appendChild(it);
    });
    const pit = el('span', 'rc-li rc-pit'); pit.append(el('b'), document.createTextNode('Pit stop')); leg.appendChild(pit);
    head.append(leg, el('span', 'rc-hint', (document.body.classList.contains('touch') ? 'Tap' : 'Click') + ' a driver to follow their race'));
    box.appendChild(head);
    const wrap = el('div', 'rc-plot');
    box.appendChild(wrap);
    const W = Math.max(320, wrap.clientWidth || box.clientWidth || 900), H = Math.max(180, wrap.clientHeight || 360);
    const small = W < 700;
    const fs = small ? 10.5 : 12.5, labW = kind === 'pos' ? (small ? 40 : 56) : (small ? 46 : 62), rightW = kind === 'pos' ? (small ? 56 : 84) : (small ? 50 : 70);
    const L0 = labW, R0 = W - rightW, T0 = 10, B0 = H - (small ? 20 : 26);
    const svg = svgEl('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': kind === 'pos' ? 'Places lap by lap' : kind === 'gap' ? 'Gap to the leader lap by lap' : 'Lap times' }, wrap);
    // x: laps (Start = 0 on the positions chart)
    const x0 = kind === 'pos' ? 0 : 1, xs = function (L) { return L0 + (R0 - L0) * (N === x0 ? 0.5 : (L - x0) / (N - x0)); };
    // y
    let ys, yTicks = [], yLab;
    const series = {};
    codes.forEach(function (c) {
      const d = data.cars[c];
      if (kind === 'pos') { const g = data.grid.indexOf(c); series[c] = [g >= 0 ? g + 1 : null].concat(d.pos); }
      else if (kind === 'gap') series[c] = [null].concat(d.gap);
      else series[c] = [null].concat(d.lt);
    });
    if (kind === 'pos') {
      const n = Math.max(data.grid.length, codes.length);
      ys = function (p) { return T0 + (B0 - T0) * (n <= 1 ? 0 : (p - 1) / (n - 1)); };
      for (let p = 1; p <= n; p++) yTicks.push(p);
    } else {
      // the range: from the best (0 or the fastest lap) to where most of the cars are (pit laps and very slow cars off the top)
      const vals = [];
      codes.forEach(function (c) { series[c].forEach(function (v, i) { if (v !== null && v !== undefined && i >= 1 && !(kind === 'lt' && data.cars[c].pits.indexOf(i) >= 0)) vals.push(v); }); });
      vals.sort(function (a, b) { return a - b; });
      const lo = kind === 'gap' ? 0 : (vals[0] || 60), hiRaw = vals.length ? vals[Math.floor(vals.length * (kind === 'gap' ? 0.9 : 0.92))] : lo + 5;
      const span = Math.max(kind === 'gap' ? 5 : 1.5, hiRaw - lo), hi = lo + span * 1.08;
      ys = function (v) { return T0 + (B0 - T0) * (Math.min(v, hi) - lo) / (hi - lo); };
      const step = [0.5, 1, 2, 5, 10, 15, 20, 30, 60].find(function (s) { return span / s <= 6; }) || 60;
      for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) yTicks.push(v);
      yLab = function (v) { return kind === 'gap' ? (v ? '+' + v + ' s' : 'Leader') : F1.fmtLap(v).replace(/\.\d+$/, function (m) { return step < 1 ? m.slice(0, 2) : ''; }); };
    }
    // grid lines and laps along the bottom
    const grid = svgEl('g', { class: 'rc-grid' }, svg);
    for (let L = x0; L <= N; L++) {
      const every = N > 30 ? 5 : N > 15 ? 2 : 1;
      if (L !== x0 && L !== N && L % every) continue;
      svgEl('line', { x1: xs(L), x2: xs(L), y1: T0, y2: B0 }, grid);
      const t = svgEl('text', { x: xs(L), y: H - 6, 'text-anchor': 'middle', 'font-size': fs }, grid);
      t.textContent = L === 0 ? 'Start' : L === 1 && kind === 'pos' ? 'Lap 1' : String(L);
    }
    if (kind !== 'pos') yTicks.forEach(function (v) {
      svgEl('line', { x1: L0, x2: R0, y1: ys(v), y2: ys(v) }, grid);
      const t = svgEl('text', { x: L0 - 8, y: ys(v) + fs * 0.35, 'text-anchor': 'end', 'font-size': fs }, grid);
      t.textContent = yLab(v);
    });
    // the lines: everyone faint, the drivers you follow in their team's colours on top
    const pathOf = function (c) {
      let d = '', pen = false;
      series[c].forEach(function (v, i) {
        if (v === null || v === undefined || (kind === 'lt' && i === 0)) { pen = false; return; }
        d += (pen ? 'L' : 'M') + xs(i).toFixed(1) + ' ' + ys(v).toFixed(1);
        pen = true;
      });
      return d;
    };
    const faint = svgEl('g', { class: 'rc-faint' }, svg), bold = svgEl('g', { class: 'rc-bold' }, svg);
    const toggle = function (c) {
      const i = st.follow.indexOf(c);
      if (i >= 0) { if (c !== data.me || st.follow.length > 1) st.follow.splice(i, 1); }
      else { st.follow.push(c); if (st.follow.length > 5) st.follow.splice(data.me && st.follow[0] === data.me ? 1 : 0, 1); }
      draw(box, data, kind, st);
    };
    codes.forEach(function (c) {
      if (on(c)) return;
      const p = svgEl('path', { d: pathOf(c), class: 'rc-line' }, faint);
      const hit = svgEl('path', { d: pathOf(c), class: 'rc-hit' }, faint);
      hit.addEventListener('click', function () { toggle(c); });
      const tt = svgEl('title', {}, hit); tt.textContent = c;
      p.dataset.c = c;
    });
    const seenCol = {};
    const pts = [];
    st.follow.forEach(function (c) {
      if (!data.cars[c]) return;
      const col = teamCol(c), dash = seenCol[col] ? '6 4' : null;
      seenCol[col] = true;
      const a = { d: pathOf(c), class: 'rc-line on', style: 'stroke:' + col };
      if (dash) a['stroke-dasharray'] = dash;
      svgEl('path', a, bold);
      // (positions: a place changed after the line - a penalty, or a car that stopped - dotted on to where it is classified)
      if (kind === 'pos' && data.final) {
        const s = series[c];
        let li = s.length - 1;
        while (li > 0 && (s[li] === null || s[li] === undefined)) li--;
        const k = data.final.indexOf(c) + 1;
        if (k > 0 && s[li] && (k !== s[li] || li < N)) svgEl('path', { d: 'M' + xs(li).toFixed(1) + ' ' + ys(s[li]).toFixed(1) + 'L' + R0.toFixed(1) + ' ' + ys(k).toFixed(1), class: 'rc-line on', style: 'stroke:' + col + ';opacity:0.7', 'stroke-dasharray': '2 5' }, bold);
      }
      series[c].forEach(function (v, i) {
        if (v === null || v === undefined || (kind === 'lt' && i === 0)) return;
        const pit = data.cars[c].pits.indexOf(i) >= 0;
        svgEl('circle', { cx: xs(i), cy: ys(v), r: pit ? 5.5 : 3, class: pit ? 'rc-pitdot' : 'rc-dot', fill: pit ? '#0b0c10' : col }, bold);
        pts.push({ c: c, i: i, v: v, x: xs(i), y: ys(v), pit: pit });
      });
    });
    // the names: start order on the left, finishing order on the right (positions); the followed drivers' names at the end of their lines (gaps, lap times)
    const labs = svgEl('g', { class: 'rc-labs' }, svg);
    if (kind === 'pos') {
      data.grid.forEach(function (c, i) {
        const t = svgEl('text', { x: L0 - 10, y: ys(i + 1) + fs * 0.35, 'text-anchor': 'end', 'font-size': fs, class: on(c) ? 'on' : '' }, labs);
        t.textContent = c;
        t.addEventListener('click', function () { toggle(c); });
      });
      // (the right-hand names: the classification - after any penalties - else the order over the line)
      (data.final || finish).forEach(function (c, i) {
        if (!data.cars[c]) return;
        const d = data.cars[c], p = data.final ? i + 1 : d.pos[d.pos.length - 1];
        if (!p) return;
        const t = svgEl('text', { x: R0 + 10, y: ys(p) + fs * 0.35, 'font-size': fs, class: on(c) ? 'on' : '' }, labs);
        t.textContent = p + ' ' + c + (c === data.me && !small ? ' you' : '');
        t.addEventListener('click', function () { toggle(c); });
      });
    } else {
      // (the names at the ends of the lines, moved apart where they would sit on top of each other)
      const ends = [];
      st.follow.forEach(function (c) {
        const s = series[c] || [];
        for (let i = s.length - 1; i >= 1; i--) if (s[i] !== null && s[i] !== undefined) { ends.push({ c: c, x: Math.min(R0 + 8, xs(i) + 8), y: ys(s[i]) }); break; }
      });
      ends.sort(function (a, b) { return a.y - b.y; });
      for (let k = 1; k < ends.length; k++) if (Math.abs(ends[k].x - ends[k - 1].x) < 30 && ends[k].y - ends[k - 1].y < fs + 2) ends[k].y = ends[k - 1].y + fs + 2;
      ends.forEach(function (e) {
        const t = svgEl('text', { x: e.x, y: e.y + fs * 0.35, 'font-size': fs, class: 'on' }, labs);
        t.textContent = e.c;
      });
    }
    // pointing at a dot: what happened on that lap
    const tip = el('div', 'rc-tip hidden');
    wrap.appendChild(tip);
    const place = function (c, i) {
      const d = data.cars[c], lines = [];
      if (kind === 'pos') {
        lines.push('<b>' + (i ? 'Lap ' + i : 'Start') + ': ' + c + ' in P' + series[c][i] + '</b>');
        const was = series[c][i - 1];
        const why = [];
        if (d.pits.indexOf(i) >= 0) why.push('pit stop');
        if (i && was && was !== series[c][i]) {
          const now = series[c][i];
          const other = codes.filter(function (o) { return o !== c && series[o][i - 1] && series[o][i] && ((now > was && series[o][i - 1] > was && series[o][i] <= now && series[o][i] < now + 1) || (now < was && series[o][i - 1] < was && series[o][i] > now)); });
          if (now > was) why.push('lost ' + (now - was === 1 ? 'a place' : (now - was) + ' places') + (other.length === 1 ? ' to ' + other[0] : ''));
          else why.push('gained ' + (was - now === 1 ? 'a place' : (was - now) + ' places') + (other.length === 1 ? ' from ' + other[0] : ''));
        }
        if (why.length) lines.push(why.join(', ').replace(/^./, function (m) { return m.toUpperCase(); }));
      } else if (kind === 'gap') {
        lines.push('<b>Lap ' + i + ': ' + c + '</b>');
        lines.push(series[c][i] ? fmtGap(series[c][i]) + ' to the leader' : 'Leading');
        if (d.pits.indexOf(i) >= 0) lines.push('Pit stop');
      } else {
        lines.push('<b>Lap ' + i + ': ' + c + '</b>');
        lines.push(F1.fmtLap(series[c][i]) + (d.pits.indexOf(i) >= 0 ? ', pit stop' : ''));
      }
      return lines.join('<br>');
    };
    let near = null;
    svg.addEventListener('pointermove', function (e) {
      const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height;
      let best = null, bd = 26 * 26;
      pts.forEach(function (p) { const dd = (p.x - mx) * (p.x - mx) + (p.y - my) * (p.y - my); if (dd < bd) { bd = dd; best = p; } });
      if (best === near) return;
      near = best;
      if (!best) { tip.classList.add('hidden'); return; }
      tip.innerHTML = place(best.c, best.i);
      tip.classList.remove('hidden');
      const tx = best.x / W * r.width, ty = best.y / H * r.height;
      tip.style.left = Math.min(r.width - tip.offsetWidth - 4, Math.max(4, tx + 12)) + 'px';
      tip.style.top = Math.max(4, ty - tip.offsetHeight - 10) + 'px';
    });
    svg.addEventListener('pointerleave', function () { near = null; tip.classList.add('hidden'); });
  }

  window.RaceLog = RaceLog;
  window.RaceCharts = { draw: draw };
})();
