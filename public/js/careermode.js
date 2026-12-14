/* Version 21: Career mode. You start at one of the three slowest teams (Audi, Alpine, Cadillac), as yourself or as a
   real driver, and race season after season. Your car is as quick as your team (team pace is always on). Beating your
   team-mate, results above what your car should get and the team's goals build "your name in the paddock": past the
   first mark midfield teams make offers at the end of a season, past the second the top teams. You are never dropped
   to a slower team, and there are no contracts: at the end of every season you move or stay.
   Version 22: every driver races for their own team. As a real driver you are one of your team's two drivers (you
   choose again when you move team); no seats are swapped between teams. A career from before that raced as another
   team's driver chooses once (chooseBox), and carries on where it left off.
   Saved in this browser (topdowngp.cmode). main.js gives it what it needs: CareerMode.init(api). */
(function () {
  'use strict';
  const F1 = window.F1;
  const $ = function (id) { return document.getElementById(id); };
  const KEY = 'topdowngp.cmode';
  const START = ['audi', 'alpine', 'cadillac'];
  const TIER = { mercedes: 0, mclaren: 0, redbull: 0, ferrari: 0, rb: 0, williams: 1, aston: 1, haas: 1, audi: 2, alpine: 2, cadillac: 2 };
  const TIER_NAME = ['Top team', 'Midfield', 'Back of the grid'];
  const MARK = [0.45, 0.75];                 // your name in the paddock: midfield offers, top teams
  const EXPECT = [5, 11, 16];                // where a car of each kind of team should finish (a full grid)
  // the 2026 grid, before any seats are swapped
  const BASE = {};
  F1.DRIVERS.forEach(function (d) { BASE[d.id] = d.team; });
  let api = null;

  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };

  // ------------------------------------------------------------------ the saved career
  /* { v, me: { self, name, number, country } | { self: false }, myId, team, seats: { driverId: teamId }, bench,
       level, weather, tyres, damage, rounds, season, rep (0..1), c (this season: a championship, see main.js),
       q: [{ me, mate }] (qualifying), hist: [{ season, team, pos, pts }], offers: null | [teamIds], startTeam } */
  function load() {
    try {
      const k = JSON.parse(window.localStorage.getItem(KEY) || 'null');
      if (k && !F1.isAILevel(k.level)) k.level = 'medium';       // (version 25: an old Easy career drives on the new Easy, the old Medium)
      return k && k.v === 1 && k.c && Array.isArray(k.c.calendar) && F1.team(k.team) ? k : null;
    } catch (e) { return null; }
  }
  // (version 27, for the cloud save - two copies of the same career, see cloud.js: its id, kept for good, and when it
  //  was last saved)
  function save(k) {
    if (!k.id) { let was = null; try { was = JSON.parse(window.localStorage.getItem(KEY) || 'null'); } catch (e) { /* ignore */ } k.id = was && was.id ? was.id : Math.random().toString(36).slice(2, 12); }
    k.at = Date.now();
    try { window.localStorage.setItem(KEY, JSON.stringify(k)); } catch (e) { /* ignore */ }
  }
  /* The season (a championship) saved with its career. */
  function saveSeason(c) {
    const k = load();
    if (!k) return;
    k.c = c;
    save(k);
  }

  // ------------------------------------------------------------------ seats
  function teamOf(k, id) { return id === k.myId ? k.team : (k.seats[id] || BASE[id]); }
  /* The real drivers racing for a team now (you not counted). */
  function crew(k, team) {
    return Object.keys(BASE).filter(function (id) { return id !== k.myId && id !== k.bench && teamOf(k, id) === team; });
  }
  function mateOf(k) { return crew(k, k.team)[0] || null; }
  /* A team's own two drivers (the first, then the second). */
  function two(team) { return Object.keys(BASE).filter(function (id) { return BASE[id] === team; }); }
  /* Version 22: your seat at a team. ch = { id: one of the team's two drivers (the other is your team-mate) } or
     { self: true, name, number, country }: as yourself you take the team's second seat (that driver sits out, the
     first is your team-mate). No seats are swapped between teams any more. */
  function seat(k, team, ch) {
    const d = two(team);
    k.team = team; k.seats = {};
    if (ch.id) { k.me = { self: false }; k.myId = ch.id; k.bench = null; }
    else { k.me = { self: true, name: ch.name, number: ch.number, country: ch.country }; k.myId = codeFor(ch.name); k.bench = d[d.length - 1]; }
  }
  /* A career from before Version 22 racing as another team's driver (its seats were swapped): it chooses again. */
  function needsChoice(k) {
    if (!k.me.self && BASE[k.myId] !== k.team) return true;
    return Object.keys(k.seats || {}).some(function (id) { return BASE[id] && k.seats[id] !== BASE[id]; });
  }
  /* Who races for each team: { team: [ids] } (you too; not the driver who sits out). */
  function crews(k) {
    const out = {};
    Object.keys(BASE).concat(BASE[k.myId] ? [] : [k.myId]).forEach(function (id) {
      if (id === k.bench) return;
      const t = teamOf(k, id);
      (out[t] || (out[t] = [])).push(id);
    });
    return out;
  }
  /* A career from before carries on with the driver chosen now, at the same team. This season's results follow the
     cars: yours to your new name, your team-mate's car to your team-mate now, and every other car's to the driver who
     races it now (the Ferrari car's from Bortoleto back to Hamilton, say). */
  function reseat(k, ch) {
    const was = crews(k), oldMe = k.myId, oldMate = mateOf(k);
    seat(k, k.team, ch);
    const now = crews(k), map = {};
    map[oldMe] = k.myId;
    if (oldMate) map[oldMate] = mateOf(k);
    Object.keys(now).forEach(function (t) {
      if (t === k.team) return;
      const a = (was[t] || []).filter(function (id) { return map[id] === undefined; }), b = now[t].slice();
      a.slice().forEach(function (id) { const j = b.indexOf(id); if (j >= 0) { map[id] = id; b.splice(j, 1); a.splice(a.indexOf(id), 1); } });
      a.forEach(function (id, i) { if (b[i]) map[id] = b[i]; });
    });
    const to = function (id) { return map[id] !== undefined && map[id] !== null ? map[id] : id; }, c = k.c;
    c.rounds.forEach(function (rd) { rd.res.forEach(function (x) { x.d = to(x.d); }); });
    const ai = [];
    c.aiDrivers.map(to).concat(Object.keys(BASE)).forEach(function (id) { if (id !== k.myId && id !== k.bench && ai.indexOf(id) < 0 && BASE[id]) ai.push(id); });
    c.aiDrivers = ai;
    c.opts.driverId = k.myId; c.opts.aiCount = ai.length;
    if (c.paceLast) ['u', 'b'].forEach(function (f) { if (Array.isArray(c.paceLast[f])) c.paceLast[f] = c.paceLast[f].map(to); });
  }
  function apply(k) {
    if (!k) { F1.setSeats(null); return; }
    F1.setSeats({ seats: k.seats, extra: k.me.self ? { id: k.myId, name: k.me.name, number: k.me.number, team: k.team, seat: k.bench, country: k.me.country } : null });
  }

  // ------------------------------------------------------------------ a season
  function calendar(n) {
    const all = F1.calendarTracks(), step = all.length / n, off = Math.random() * step, out = [];
    for (let i = 0; i < n; i++) { const id = all[Math.floor(off + i * step) % all.length]; if (out.indexOf(id) < 0) out.push(id); }
    return out;
  }
  function newSeason(k) {
    const ai = Object.keys(BASE).filter(function (id) { return id !== k.myId && id !== k.bench; });
    k.c = { v: 1, career: true, calendar: calendar(k.rounds), aiDrivers: ai, rounds: [], done: false,
      opts: { driverId: k.myId, aiCount: ai.length, aiLevel: k.level, p1: 0, p2: 0, p3: 0, qualiLaps: 2, raceLaps: 5, reverseGrid: false,
        drafting: true, tyres: k.tyres, weather: k.weather, teamPace: true, damage: k.damage } };
    k.q = [];
    k.offers = null;
  }
  /* This season so far: your place and points, your team-mate's, and the head-to-heads. */
  function summary(k) {
    const st = api.standings(k.c), mate = mateOf(k);
    const me = st.drivers.findIndex(function (r) { return r.id === k.myId; }), mi = st.drivers.findIndex(function (r) { return r.id === mate; });
    const h = { races: [0, 0], quali: [0, 0], pts: [me >= 0 ? st.drivers[me].pts : 0, mi >= 0 ? st.drivers[mi].pts : 0], pointsN: 0, podiums: 0 };
    k.c.rounds.forEach(function (rd) {
      const a = rd.res.find(function (x) { return x.d === k.myId; }), b = rd.res.find(function (x) { return x.d === mate; });
      if (a && !a.out && a.pts > 0) h.pointsN++;
      if (a && !a.out && a.pos <= 3) h.podiums++;
      if (a && b) { if (!a.out && (b.out || a.pos < b.pos)) h.races[0]++; else if (!b.out) h.races[1]++; }
    });
    (k.q || []).forEach(function (q) { if (q && q.me && q.mate) { if (q.me < q.mate) h.quali[0]++; else h.quali[1]++; } });
    return { pos: me + 1, pts: h.pts[0], mate: mate, h: h };
  }
  function goals(k, s) {
    const tier = TIER[k.team], n = k.c.calendar.length;
    const g = [];
    g.push({ t: 'Beat your team-mate', v: s.h.races[0] + ' – ' + s.h.races[1], p: s.h.races[0] + s.h.races[1] ? s.h.races[0] / (s.h.races[0] + s.h.races[1]) : 0,
      done: s.h.races[0] > s.h.races[1], good: s.h.races[0] >= s.h.races[1] });
    if (tier === 0) { const want = Math.max(2, Math.round(n / 4)); g.push({ t: 'Get on the podium ' + want + ' times', v: s.h.podiums + ' of ' + want, p: Math.min(1, s.h.podiums / want), done: s.h.podiums >= want }); }
    else { const want = tier === 1 ? Math.round(n / 2) : Math.max(2, Math.round(n / 4)); g.push({ t: 'Score points ' + want + ' times', v: Math.min(s.h.pointsN, want) + ' of ' + want, p: Math.min(1, s.h.pointsN / want), done: s.h.pointsN >= want }); }
    const top = [3, 8, 12][tier];
    const run = k.c.rounds.length > 0;
    g.push({ t: 'Top ' + top + ' in the championship', v: run && s.pos ? 'Now P' + s.pos : '', p: run && s.pos ? clamp((22 - s.pos) / (22 - top), 0, 1) : 0, done: run && s.pos > 0 && s.pos <= top });
    return g;
  }

  // ------------------------------------------------------------------ after a session (main.js calls these)
  function quali(c, results) {
    const k = load();
    if (!k) return;
    const mate = mateOf(k), a = results.find(function (r) { return r.driverId === k.myId; }), b = results.find(function (r) { return r.driverId === mate; });
    k.q = k.q || [];
    k.q[c.rounds.length] = { me: a && a.best !== null ? a.pos : 0, mate: b && b.best !== null ? b.pos : 0 };
    if (a && b && a.best !== null) k.rep = clamp(k.rep + (b.best === null || a.pos < b.pos ? 0.008 : -0.004), 0, 1);
    save(k);
  }
  /* A race done: your name in the paddock goes up (or down) - most for beating your team-mate, then for finishing
     higher than your car should, scoring points and podiums. The season saved; at its end, the team goals count. */
  function race(c, results) {
    const k = load();
    if (!k) return;
    k.c = c;
    const tier = TIER[k.team], mate = mateOf(k);
    const a = results.find(function (r) { return r.driverId === k.myId; }), b = results.find(function (r) { return r.driverId === mate; });
    let d = 0;
    if (a && b) d += !a.out && (b.out || a.pos < b.pos) ? 0.035 : -0.015;
    if (a && !a.out) {
      d += clamp((EXPECT[tier] * results.length / 22 - a.pos) * 0.004, -0.03, 0.04);
      if (a.pts > 0) d += tier === 2 ? 0.02 : tier === 1 ? 0.01 : 0;
      if (a.pos <= 3) d += 0.03;
      if (a.pos === 1) d += 0.03;
    } else d -= 0.01;
    k.rep = clamp(k.rep + d, 0, 1);
    if (c.done) {
      const s = summary(k);
      goals(k, s).forEach(function (g) { if (g.done) k.rep = clamp(k.rep + 0.05, 0, 1); });
      k.hist = k.hist || [];
      k.hist.push({ season: k.season, team: k.team, pos: s.pos, pts: s.pts });
      k.offers = offers(k);
    }
    save(k);
  }
  /* The teams that want you at the end of a season: only quicker teams than yours, and only past the marks. */
  function offers(k) {
    const tier = TIER[k.team];
    let pool = [];
    if (k.rep >= MARK[1] && tier > 0) pool = Object.keys(TIER).filter(function (t) { return TIER[t] === 0; });
    else if (k.rep >= MARK[0] && tier > 1) pool = Object.keys(TIER).filter(function (t) { return TIER[t] === 1; });
    pool = pool.filter(function (t) { return t !== k.team; });
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const x = pool[i]; pool[i] = pool[j]; pool[j] = x; }
    return pool.slice(0, 2);
  }

  // ------------------------------------------------------------------ the page
  const NEW = { self: true, team: 'cadillac', driverId: null, rounds: 12, level: 'medium', weather: true, tyres: true, damage: false };
  function title(t) { $('cm-title').textContent = t; }
  function pages(v) {
    ['new', 'hub', 'offers'].forEach(function (p) { $('cm-' + p).classList.toggle('hidden', p !== v); });
    $('cm-standings').classList.toggle('hidden', v !== 'hub');
    $('cm-go').classList.toggle('hidden', v === 'offers');
  }
  /* Career on the home screen: a career under way opens its page, else a new career. */
  function open() {
    try { window.localStorage.setItem('topdowngp.careerSeen', '1'); } catch (e) { /* ignore */ }
    const k = load();
    if (!k) { apply(null); showNew(); }
    else { apply(k); if (k.c.done) showOffers(k); else showHub(k); }
    api.show('cmode');
    if (k && needsChoice(k)) migrate(k);
  }
  // ---- a new career
  function showNew() {
    pages('new');
    title('New career');
    const o = NEW;
    if (!$('cm-country').options.length) {
      window.Flags.list.slice().sort().forEach(function (c) { const op = el('option', null, c); op.value = c; $('cm-country').appendChild(op); });
      $('cm-country').value = 'Great Britain';
    }
    if (!$('cm-name').value) $('cm-name').value = (window.Account && window.Account.me && window.Account.me.name) || 'Driver';
    if (!$('cm-number').value) $('cm-number').value = '7';
    const pickSelf = function (self) {
      o.self = self;
      $('cm-self').classList.toggle('on', self); $('cm-self-h').setAttribute('aria-checked', self ? 'true' : 'false');
      $('cm-real').classList.toggle('on', !self); $('cm-real').setAttribute('aria-checked', self ? 'false' : 'true');
      drawTeams();
    };
    $('cm-self').onclick = function () { pickSelf(true); };
    // (version 22: as a real driver, one of your team's two drivers - the buttons inside this choice)
    $('cm-real').onclick = function (e) {
      const b = e && e.target && e.target.closest ? e.target.closest('#cm-two button') : null;
      if (b) o.driverId = b.dataset.id;
      pickSelf(false);
    };
    // (your own name, number and country are inside the first choice: its heading is the part you press)
    [$('cm-self-h'), $('cm-real')].forEach(function (b) { b.onkeydown = function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === b) { e.preventDefault(); b.click(); } }; });
    pickSelf(o.self && true);
    api.segInit($('cm-rounds'), String(o.rounds), function (v) { o.rounds = Number(v); });
    api.segInit($('cm-level'), o.level, function (v) { o.level = v; });
    $('cm-weather').checked = o.weather; $('cm-weather').onchange = function () { o.weather = this.checked; };
    $('cm-tyres').checked = o.tyres; $('cm-tyres').onchange = function () { o.tyres = this.checked; };
    $('cm-damage').checked = o.damage; $('cm-damage').onchange = function () { o.damage = this.checked; };
    $('cm-go').textContent = 'Start career';
    $('cm-go').onclick = start;
  }
  function drawTeams() {
    drawTwo();
    const box = $('cm-teams');
    box.innerHTML = '';
    START.forEach(function (id) {
      const t = F1.team(id), on = NEW.team === id;
      // (your team-mate: the team's first driver, or the other one if you are racing as one of them)
      const drivers = Object.keys(BASE).filter(function (d) { return BASE[d] === id; });
      const mate = !NEW.self && NEW.driverId && drivers.indexOf(NEW.driverId) >= 0 ? drivers.find(function (d) { return d !== NEW.driverId; }) : drivers[0];
      const card = el('button', 'cm-team' + (on ? ' on' : ''));
      card.type = 'button';
      card.style.setProperty('--tc', t.ui);
      const cv = el('canvas', 'cm-tcar'), tx = el('span', 'cm-tx');
      tx.append(el('b', null, t.name), el('span', null, 'Team-mate: ' + F1.driver(mate).name));
      card.append(cv, tx, el('span', 'cm-radio'));
      card.setAttribute('role', 'radio'); card.setAttribute('aria-checked', on ? 'true' : 'false');
      card.addEventListener('click', function () { NEW.team = id; drawTeams(); });
      box.appendChild(card);
      requestAnimationFrame(function () { window.Renderer.carPreview(cv, t); });
    });
  }
  /* Version 22: "Race as a real driver" - the chosen team's two drivers (the other one is your team-mate). */
  function drawTwo() {
    const t = F1.team(NEW.team), d = two(NEW.team), box = $('cm-two');
    if (d.indexOf(NEW.driverId) < 0) NEW.driverId = d[0];
    $('cm-real-p').textContent = 'One of ' + poss(t.name) + ' two drivers. The other one is your team-mate.';
    box.innerHTML = '';
    d.forEach(function (id) {
      const D = F1.driver(id), on = id === NEW.driverId, b = el('button', on ? 'on' : '');
      b.type = 'button'; b.dataset.id = id; b.style.setProperty('--tc', t.ui);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.append(el('i', null, '#' + D.number), el('span', null, D.name));
      box.appendChild(b);
    });
  }
  const poss = function (n) { return n + (/s$/.test(n) ? "'" : "'s"); };
  const clean = function (n) { return String(n || '').replace(/\s+/g, ' ').trim().slice(0, 16); };
  /* Names with "Top-Down GP" or "Odd Hours" in them can't be used (only by the game's owner, signed in): account.js
     says why and takes a different name, then use(name). */
  function nameOk(name, use) { return !(window.Account && window.Account.nameOk) || window.Account.nameOk(name, null, use); }
  function codeFor(name) {
    const words = name.replace(/[^A-Za-zÀ-ɏ ]/g, ' ').trim().split(/\s+/), last = words[words.length - 1] || 'You';
    let c = last.normalize ? last.normalize('NFD').replace(/[̀-ͯ]/g, '') : last;
    c = (c.toUpperCase() + 'XXX').slice(0, 3);
    return BASE[c] || !/^[A-Z]{3}$/.test(c) ? 'YOU' : c;
  }
  function start() {
    const o = NEW;
    if (two(o.team).indexOf(o.driverId) < 0) o.driverId = two(o.team)[0];
    const name = clean($('cm-name').value) || 'Driver';
    if (o.self && !nameOk(name, function (v) { $('cm-name').value = v; start(); })) return;
    const num = clamp(parseInt($('cm-number').value, 10) || 7, 0, 99);
    const k = { v: 1, me: null, myId: null, team: null, seats: {}, bench: null, level: o.level, weather: o.weather, tyres: o.tyres, damage: o.damage,
      rounds: o.rounds, season: 1, rep: 0.1, hist: [], offers: null, startTeam: o.team, id: Math.random().toString(36).slice(2, 12) };
    seat(k, o.team, o.self ? { self: true, name: name, number: num, country: $('cm-country').value } : { id: o.driverId });
    newSeason(k);
    save(k);
    apply(k);
    showHub(k);
  }
  // ---- between races
  function showHub(k) {
    pages('hub');
    title('Career');
    const c = k.c, n = c.rounds.length, s = summary(k), t = F1.team(k.team), me = F1.driver(k.myId);
    $('cm-you-sub').textContent = '#' + me.number + ' ' + t.name + ', season ' + k.season;
    $('cm-you-name').textContent = me.name;
    requestAnimationFrame(function () { window.Renderer.carPreview($('cm-you-car'), t); });
    $('cm-pos').textContent = n ? 'P' + s.pos : 'P–';
    $('cm-pos-sub').textContent = n ? 'in the championship, ' + s.pts + (s.pts === 1 ? ' point' : ' points') : 'before the first race';
    const mate = s.mate && F1.driver(s.mate);
    $('cm-h2h-t').textContent = mate ? 'You against ' + mate.name : '';
    const h2h = $('cm-h2h');
    h2h.innerHTML = '';
    [['Points', s.h.pts], ['Qualifying', s.h.quali], ['Races', s.h.races]].forEach(function (x) {
      const row = el('div', 'cm-hrow'), tot = x[1][0] + x[1][1];
      const top = el('div', 'cm-hrow-t');
      top.append(el('span', null, x[0]), el('b', null, x[1][0] + ' – ' + x[1][1]));
      const bar = el('div', 'cm-bar'), fill = el('i');
      fill.style.width = (tot ? x[1][0] / tot * 100 : 0) + '%';
      bar.appendChild(fill);
      row.append(top, bar);
      h2h.appendChild(row);
    });
    // the next round, the one after it, and the season so far
    const next = c.calendar[n], T = F1.TRACK_DEFS[next], then = F1.TRACK_DEFS[c.calendar[n + 1]];
    $('cm-next-t').textContent = 'Next: round ' + (n + 1) + ' of ' + c.calendar.length;
    $('cm-next-then').textContent = then ? 'Then ' + then.country : 'The last race of the season';
    $('cm-next-name').textContent = T.name;
    $('cm-next-flag').innerHTML = window.Flags.svg(T.country);
    requestAnimationFrame(function () { window.Renderer.trackPreview($('cm-map'), F1.trackOutline(next), { lw: 4.5 }); });
    const strip = $('cm-strip'), cols = c.calendar.length <= 12 ? c.calendar.length : Math.ceil(c.calendar.length / 2);
    strip.innerHTML = '';
    strip.style.gridTemplateColumns = 'repeat(' + cols + ', minmax(0, 1fr))';
    c.calendar.forEach(function (id, i) {
      const d = F1.TRACK_DEFS[id], cell = el('div', 'cm-rd' + (i === n ? ' next' : ''));
      cell.innerHTML = window.Flags.svg(d.country);
      let txt = 'R' + (i + 1);
      if (i < n) {
        const r = c.rounds[i].res.find(function (x) { return x.d === k.myId; });
        txt = r ? (r.out ? 'DNF' : 'P' + r.pos) : '–';
        if (r && r.pts > 0) cell.classList.add('pts');
      } else if (i === n) txt = 'Next';
      cell.appendChild(el('b', null, txt));
      cell.title = 'Round ' + (i + 1) + ': ' + d.name;
      strip.appendChild(cell);
    });
    // team goals and your name in the paddock
    const box = $('cm-goals');
    box.innerHTML = '';
    goals(k, s).forEach(function (g) {
      const row = el('div', 'cm-goal'), top = el('div', 'cm-goal-t');
      top.append(el('span', null, g.t), el('b', g.done ? 'done' : '', g.v));
      const bar = el('div', 'cm-bar' + (g.done || g.good ? ' good' : '')), fill = el('i');
      fill.style.width = Math.round(g.p * 100) + '%';
      bar.appendChild(fill);
      row.append(top, bar);
      box.appendChild(row);
    });
    $('cm-rep-fill').style.width = Math.round(k.rep * 100) + '%';
    $('cm-rep-you').style.left = Math.round(k.rep * 100) + '%';
    document.querySelector('.cm-rep-bar .m1').style.left = (MARK[0] * 100) + '%';
    document.querySelector('.cm-rep-bar .m2').style.left = (MARK[1] * 100) + '%';
    $('cm-go').textContent = 'Go to round ' + (n + 1);
    $('cm-go').onclick = function () {
      const kk = load();
      if (kk && needsChoice(kk)) { migrate(kk); return; }
      api.fsGate(function () { const k2 = load(); if (k2 && !k2.c.done) { apply(k2); api.startRound(k2.c); } });
    };
    $('cm-standings').onclick = function () { api.showStandings(k.c); };
    $('cm-over').onclick = startOver;
  }
  // ---- the end of a season
  function showOffers(k) {
    pages('offers');
    title('Season ' + k.season + ' is over');
    const s = summary(k), mate = s.mate && F1.driver(s.mate);
    const ord = function (p) { const m = p % 100; return p + (m >= 11 && m <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][p % 10] || 'th'); };
    $('cm-off-t').textContent = 'You finished ' + ord(s.pos) + ' with ' + s.pts + (s.pts === 1 ? ' point' : ' points');
    const offers = k.offers || [];
    $('cm-off-sub').textContent = (mate ? 'You beat ' + mate.name + ' in ' + s.h.races[0] + ' of ' + k.c.calendar.length + ' races. ' : '') +
      (offers.length === 2 ? 'Two teams want you.' : offers.length === 1 ? 'A team wants you.' : TIER[k.team] === 0 ? 'You are at a top team.' : 'No offers this time: one more good season.');
    const list = $('cm-off-list');
    list.innerHTML = '';
    offers.concat([k.team]).forEach(function (id) {
      const t = F1.team(id), stay = id === k.team, tier = TIER[id];
      // (the team-mate you would have there)
      const there = crew(k, id), mateThere = stay ? mateOf(k) : there[0];
      const card = el('div', 'cm-off' + (stay ? ' stay' : ''));
      card.style.setProperty('--tc', t.ui);
      const top = el('div', 'cm-off-top2');
      const cv = el('canvas', 'cm-ocar');
      top.append(el('span', 'cm-tier', TIER_NAME[tier]), cv);
      card.appendChild(top);
      card.appendChild(el('h3', null, t.name));
      [['Pace', TIER_NAME[tier]], ['Team-mate', mateThere ? F1.driver(mateThere).name : '–']].forEach(function (r) {
        const row = el('div', 'cm-off-row'); row.append(el('span', null, r[0]), el('b', null, r[1])); card.appendChild(row);
      });
      const b = el('button', 'btn' + (stay ? '' : ' sign'), stay ? 'Stay at ' + t.name : 'Sign for ' + t.name);
      b.type = 'button';
      if (!stay) { b.style.background = t.ui; b.style.borderColor = t.ui; b.style.color = api.inkOn(t.ui); }
      b.addEventListener('click', function () { nextSeason(id); });
      card.appendChild(b);
      list.appendChild(card);
      requestAnimationFrame(function () { window.Renderer.carPreview(cv, t); });
    });
  }
  function nextSeason(team) {
    const k = load();
    if (!k) return;
    const go = function (ch) {
      const kk = load();
      if (!kk) return;
      if (ch) seat(kk, team, ch);
      kk.season++;
      newSeason(kk);
      save(kk);
      apply(kk);
      showHub(kk);
    };
    if (team === k.team) { go(null); return; }
    // (version 22: a move - you choose your driver at the new team: one of its two, or yourself)
    chooseBox({ team: team, lead: 'You are moving to ' + F1.team(team).name + '. Choose one of its two drivers, or race under your own name.',
      back: true, pick: k.me.self ? { self: true } : { id: two(team)[0] }, me: meOf(k), done: go });
  }
  // ---- version 22: choose your driver (a career from before, or a move to another team)
  /* Your own name's details to start from: yours if you race as yourself now. */
  function meOf(k) {
    if (k.me.self) return { name: k.me.name, number: k.me.number, country: k.me.country };
    return { name: (window.Account && window.Account.me && window.Account.me.name) || 'Driver', number: 7, country: 'Great Britain' };
  }
  /* A career from before Version 22 as another team's driver: the box, once; the career carries on as it was. */
  function migrate(k) {
    const was = !k.me.self && F1.driver(k.myId), home = was && F1.team(BASE[k.myId]), t = F1.team(k.team);
    chooseBox({ team: k.team, pick: { id: two(k.team)[0] }, me: meOf(k),
      lead: 'In Version 22 every driver races for their own team' + (was && home ? ', so ' + was.name + ' is back at ' + home.name : '') + '. Choose one of ' + poss(t.name) +
        ' drivers, or race under your own name. Your career carries on from where you left off.',
      done: function (ch) {
        const kk = load();
        if (!kk) return;
        if (needsChoice(kk)) reseat(kk, ch);
        save(kk);
        apply(kk);
        if (kk.c.done) showOffers(kk); else showHub(kk);
      } });
  }
  let boxEsc = null;
  /* The box: o = { team, lead, back (a move: "Back to the offers"), pick: { id } | { self: true } (chosen first),
     me: { name, number, country } (your own name's details), done(choice: { id } | { self, name, number, country }) } */
  function chooseBox(o) {
    const box = $('cmc'), t = F1.team(o.team), d = two(o.team), rows = [$('cmc-d0'), $('cmc-d1')], selfRow = $('cmc-self');
    let pick = o.pick;
    const draw = function () {
      rows.forEach(function (r, i) { const on = !!pick.id && pick.id === d[i]; r.classList.toggle('on', on); r.setAttribute('aria-checked', on ? 'true' : 'false'); });
      selfRow.classList.toggle('on', !!pick.self); $('cmc-self-h').setAttribute('aria-checked', pick.self ? 'true' : 'false');
    };
    $('cmc-lead').textContent = o.lead;
    rows.forEach(function (r, i) {
      const D = F1.driver(d[i]);
      r.classList.toggle('hidden', !D);
      if (!D) return;
      r.style.setProperty('--tc', t.ui);
      r.querySelector('i').textContent = '#' + D.number;
      r.querySelector('b').textContent = D.name;
      r.onclick = function () { pick = { id: d[i] }; draw(); };
    });
    selfRow.onclick = function () { pick = { self: true }; draw(); };
    const sel = $('cmc-country');
    if (!sel.options.length) window.Flags.list.slice().sort().forEach(function (c) { const op = el('option', null, c); op.value = c; sel.appendChild(op); });
    $('cmc-name').value = o.me.name; $('cmc-number').value = String(o.me.number);
    sel.value = window.Flags.list.indexOf(o.me.country) >= 0 ? o.me.country : 'Great Britain';
    const close = function () { box.classList.add('hidden'); document.removeEventListener('keydown', esc, true); if (boxEsc === esc) boxEsc = null; };
    const back = function () { close(); if (o.back) return; api.show('home'); };
    const esc = function (e) { if (e.key === 'Escape' && !box.classList.contains('hidden') && $('namefix').classList.contains('hidden')) { e.preventDefault(); e.stopPropagation(); back(); } };
    // (one Escape key handler at a time, if the box is opened again while it is up)
    if (boxEsc) document.removeEventListener('keydown', boxEsc, true);
    boxEsc = esc;
    document.addEventListener('keydown', esc, true);
    [rows[0], rows[1], $('cmc-self-h')].forEach(function (b) { b.onkeydown = function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target === b) { e.preventDefault(); b.click(); } }; });
    $('cmc-back').classList.toggle('hidden', !o.back);
    $('cmc-back').onclick = back;
    $('cmc-go').onclick = function () {
      if (pick.id) { close(); o.done({ id: pick.id }); return; }
      const name = clean($('cmc-name').value) || 'Driver';
      if (!nameOk(name, function (v) { $('cmc-name').value = v; $('cmc-go').click(); })) return;
      close();
      o.done({ self: true, name: name, number: clamp(parseInt($('cmc-number').value, 10) || 7, 0, 99), country: sel.value });
    };
    draw();
    box.classList.remove('hidden');
  }
  /* A new career over the one you have: asked first. */
  function startOver() {
    api.confirm({ title: 'Start a new career?', text: 'Your career so far is replaced.', yes: 'New career', no: 'Keep it', onYes: function () {
      try { window.localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
      apply(null); showNew(); api.show('cmode');
    } });
  }
  /* The home screen's lines for Career. */
  function homeText() {
    const k = load();
    if (!k) return null;
    const t = F1.team(k.team), n = k.c.rounds.length;
    return { info: k.c.done ? 'Season <em>' + k.season + '</em> is over: see your offers' : 'Season <em>' + k.season + '</em>, round <em>' + (n + 1) + ' of ' + k.c.calendar.length + '</em> with <em>' + t.name + '</em>',
      go: 'Continue career' };
  }

  window.CareerMode = {
    init: function (a) { api = a; },
    open: open, load: load, saveSeason: saveSeason, apply: function () { apply(load()); }, clear: function () { F1.setSeats(null); },
    quali: quali, race: race, homeText: homeText, startOver: startOver,
    hub: function () { const k = load(); if (!k) { open(); return; } apply(k); if (k.c.done) showOffers(k); else showHub(k); api.show('cmode'); if (needsChoice(k)) migrate(k); }
  };
})();
