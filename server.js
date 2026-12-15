'use strict';
/* Top-Down GP — game server.
   Serves the game files and runs online sessions: rooms with codes, lobby, practice -> qualifying -> race,
   and online championships (a season of race weekends with friends).
   The server simulates every car 60 times a second (authoritative), sends snapshots 20x/s. */
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const { Server } = require('socket.io');

require('./shared/data');
require('./shared/tracks');
require('./shared/sim');
require('./shared/dailyref');
require('./shared/daily');
const F1 = globalThis.F1;

const PORT = process.env.PORT || 3000;
const MAX_HUMANS = 8;
// (version 24) online is for racing each other: a weekend, a season and each of its rounds start with two players in the
// room at least (a room is not somewhere to practise alone with AI cars). Someone who leaves later: the rest carries on.
const MIN_HUMANS = 2;
const GRID_SIZE = 22;
const MAX_ROOMS = 200;
const PHASE_CODE = { countdown: 0, running: 1, finishing: 2, done: 3 };
const STAGE_TITLE = { p1: 'PRACTICE 1', p2: 'PRACTICE 2', p3: 'PRACTICE 3', quali: 'QUALIFYING', race: 'RACE' };
const NEXT_IN = 12;      // seconds between the sessions of a weekend
const RESUME_MS = 3000;  // a paused season carries on after a 3-2-1
const MAX_ROUNDS = Object.keys(F1.TRACK_DEFS).length;
const MAX_RACE_LAPS = 20;

const app = express();
app.set('trust proxy', 1);       // (behind Render's proxy: each player's own address, for the accounts' request limits)
app.disable('x-powered-by');

// ---- version 21: security headers on every answer (what the page may load and from where, no framing by other
// sites, HTTPS only once seen over HTTPS). Google's sign-in button and the game's font are the only outside things.
app.use(function (req, res, next) {
  const host = String(req.headers.host || '').replace(/[^A-Za-z0-9.:\[\]-]/g, '');
  res.set('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' https://accounts.google.com/gsi/client",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com/gsi/style",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    "connect-src 'self'" + (host ? ' wss://' + host + ' ws://' + host : '') + ' https://accounts.google.com/gsi/ https://fonts.googleapis.com https://fonts.gstatic.com',
    'frame-src https://accounts.google.com/gsi/',
    "worker-src 'self'", "manifest-src 'self'", "media-src 'self' blob: data:",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"
  ].join('; '));
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'SAMEORIGIN');
  res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=15552000');
  next();
});

// ---- version 21: a light limit on how often one address can ask for anything (a page load is about 70 files;
// the accounts' calls have their own, tighter limits in accounts.js)
const httpHits = new Map();
setInterval(function () { httpHits.clear(); }, 60000).unref();
app.use(function (req, res, next) {
  const k = req.ip || req.socket.remoteAddress || '?', n = (httpHits.get(k) || 0) + 1;
  httpHits.set(k, n);
  if (n > 2400) return res.status(429).type('text/plain').send('Too many requests: try again in a minute');
  next();
});

// ---- version 21: the game's files - compressed, cached by version, the service worker (assets.js)
const assets = require('./assets')(app, { root: __dirname, version: F1.VERSION });
app.get('/healthz', function (req, res) { res.send('ok'); });

// ---- version 21: crash reports. When something in the game breaks, the game sends a short note (what broke and
// where, the version, the browser, the screen size: no names, no emails, nothing about the account); it is written in
// the server's log (Render: Logs). At most 5 a day from one address, the same problem once.
const crashSeen = new Map();
let crashDay = new Date().toDateString();
app.post('/report/crash', express.json({ limit: '8kb' }), function (req, res) {
  res.set('Cache-Control', 'no-store');
  const d = new Date().toDateString();
  if (d !== crashDay) { crashDay = d; crashSeen.clear(); }
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const s = function (v, n) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]').slice(0, n); };
  const r = { m: s(b.m, 300), f: s(b.f, 120), l: intIn(b.l, 0, 1e7, 0), c: intIn(b.c, 0, 1e7, 0), w: s(b.w, 40), v: s(b.v, 12), b: s(b.b, 40),
    ua: s(b.ua, 180), sc: s(b.sc, 24), up: intIn(b.up, 0, 1e8, 0), s: s(b.s, 1500) };
  if (!r.m) return res.status(400).end();
  const ip = req.ip || '?';
  const seen = crashSeen.get(ip) || { n: 0, sigs: new Set() };
  const sig = r.m.slice(0, 120) + '|' + r.f + ':' + r.l;
  if (seen.n >= 5 || seen.sigs.has(sig) || crashSeen.size > 20000) return res.status(204).end();
  seen.n++; seen.sigs.add(sig); crashSeen.set(ip, seen);
  console.log('[crash report] ' + JSON.stringify(r));
  res.status(204).end();
});

const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 20000 });

// Build tracks (racing lines, AI speed profiles) once, in the background after the server is answering, one track at a
// time (version 28: it was done before the server answered anything - on a small server that has just woken up after a
// quiet spell, that held every answer, the friends list and the leaderboards too, for many seconds). A track that is
// wanted before its turn is built there and then (getTrack keeps it).
function buildTracks() {
  const ids = Object.keys(F1.TRACK_DEFS), t0 = Date.now();
  let i = 0;
  const one = function () {
    if (i >= ids.length) { console.log('Tracks ready (' + ids.length + ', ' + ((Date.now() - t0) / 1000).toFixed(1) + ' s)'); return; }
    const T = F1.getTrack(ids[i++]);
    Object.keys(F1.AI_LEVELS).forEach(function (lv) { F1.speedProfile(T, lv); });
    F1.refLapTime(T);
    setTimeout(one, 5);
  };
  one();
}

const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Accounts (version 17): Google sign-in, the daily challenge board and friends. On when the server has the
// DATABASE_URL and GOOGLE_CLIENT_ID settings; without them the game works as before (accounts.js).
const accounts = require('./accounts')(app, express, F1, function (socket) {
  const room = rooms.get(socket.data.room);
  return room ? { code: room.code, open: !!room.open, full: room.players.size >= MAX_HUMANS, racing: !!room.session } : null;
});

function newCode() {
  let c;
  do {
    c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  } while (rooms.has(c));
  return c;
}
function newKey() { return crypto.randomBytes(12).toString('hex'); }

function cleanName(n) {
  const s = String(n || '').replace(/[<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 16);
  return s || 'Player';
}
/* The name shown in a room: names with "Top-Down GP" or "Odd Hours" in them are only for the game's owner. */
function roomName(socket, n) {
  const s = cleanName(n);
  return F1.nameReserved(s) && !socket.data.owner ? 'Player' : s;
}
/* The private id a browser keeps for itself, so the season knows you when you come back. */
function cleanToken(t) {
  const s = String(t || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  return s.length >= 8 ? s : null;
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function intIn(v, lo, hi, dflt) {
  const n = Math.round(Number(v));
  if (!isFinite(n)) return dflt;
  return Math.max(lo, Math.min(hi, n));
}

const r2 = function (v) { return Math.round(v * 100) / 100; };
const r3 = function (v) { return Math.round(v * 1000) / 1000; };
const r4 = function (v) { return Math.round(v * 10000) / 10000; };

function newRoom(code, hostId) {
  const room = {
    code: code,
    hostId: hostId,
    players: new Map(),
    settings: { mode: 'single', track: 'monza', calendar: ['suzuka', 'montreal', 'silverstone', 'monza', 'baku'],
      p1: 0, p2: 0, p3: 0, qualiLaps: 2, reverseGrid: false, raceLaps: 5, aiCount: 21, aiLevel: 'medium',
      drafting: true, tyreWear: true, weather: true,        // race conditions (the host's switches)
      teamPace: false,                                      // version 20: team pace (off unless the host turns it on)
      damage: false },                                      // version 21: front wing damage (off unless the host turns it on)
    state: 'lobby',
    open: false,                     // open: listed with its code under Find a room, anyone can join; else the code only
    session: null,
    carOf: new Map(), ownerOf: new Map(), inputQ: new Map(), lastIn: new Map(), ack: new Map(), lastSeq: new Map(), inSync: new Map(),
    qualiOrder: null, weekendAI: null, stages: null, stageIdx: 0, stage: null, timer: null, lastResults: null,
    // this weekend's track (settings.track can be 'random': "Surprise me", picked when the weekend starts)
    weekendTrack: null, surprise: false, lastSurprise: null,
    // championship: the season, and the pause while the host is away
    season: null, hostAway: false, awayName: null, awayCar: null, resumeAt: 0,
    // version 20: this weekend's team pace (switched on), and last weekend's underdogs and bad weekends
    pace: null, paceLast: null
  };
  rooms.set(code, room);
  return room;
}

function roomPayload(room) {
  const se = room.season;
  return {
    code: room.code,
    hostId: room.hostId,
    state: room.state,
    open: !!room.open,
    settings: room.settings,
    maxHumans: MAX_HUMANS,
    minHumans: MIN_HUMANS,
    hostAway: room.hostAway,
    awayName: room.awayName,
    resumeIn: room.resumeAt ? Math.max(0, room.resumeAt - Date.now()) : 0,
    season: se ? { done: se.done, played: se.rounds.length, of: se.calendar.length, next: se.done ? null : se.calendar[se.rounds.length] } : null,
    players: Array.from(room.players.values()).map(function (p) {
      return { id: p.id, name: p.name, driverId: p.driverId, inSession: room.carOf.has(p.id), seat: !!p.eid, ready: !!p.ready };
    })
  };
}

function broadcastRoom(room) {
  io.to(room.code).emit('room', roomPayload(room));
}

function sessionInfo(room) {
  const S = room.session;
  return {
    type: S.type,
    stage: room.stage,
    title: (room.season ? 'R' + (room.season.rounds.length + 1) + ' ' : '') + (STAGE_TITLE[room.stage] || ''),
    track: S.track.id,
    surprise: room.surprise && room.stageIdx === 0,              // a "Surprise me" track: shown to everyone as the weekend starts
    laps: S.laps,
    aiLevel: S.aiLevel,
    drafting: S.drafting,
    tyres: S.tyres, mustStop: S.mustStop, gridT: S.gridT,      // tyre wear; a compulsory pit stop; seconds on the grid to pick tyres
    weather: S.weatherOn,
    plan: S.startTyre || 'S',                                    // the tyres a player starts on unless they pick
    entries: S.cars.map(function (c) {
      return { id: c.id, driverId: c.driverId, isAI: c.isAI, name: c.name, owner: room.ownerOf.get(c.id) || null };
    })
  };
}

// ------------------------------------------------------------- championship
/* A season: { v, key (the host's secret), calendar, opts, aiDrivers, entrants:[{ eid, name, driverId, human, token, from }],
   rounds:[{ track, res:[{ eid, d, pos, pts, out: null|'left'|'absent' }] }], done,
   cur: null | { stage, grid } = the round in progress: the next session to run and the grid from qualifying }.
   The same drivers race all season: players keep their car, the AI drivers are fixed when it starts. */
function driverTaken(se, driverId) {
  return se.entrants.some(function (e) { return e.driverId === driverId; });
}
function uniqueEid(se, base) {
  let eid = base;
  while (se.entrants.some(function (e) { return e.eid === eid; })) eid = base + ':' + crypto.randomBytes(3).toString('hex');
  return eid;
}

/* Give a player their place in the season: their car from before if they have raced in it (same browser,
   or the same name), otherwise a free car with 0 points. With every car taken they can only watch. */
function seatPlayer(room, p) {
  const se = room.season;
  if (!se || p.eid) return;
  const here = new Set();
  room.players.forEach(function (q) { if (q !== p && q.eid) here.add(q.eid); });
  let e = p.token ? se.entrants.find(function (x) { return x.human && x.token === p.token && !here.has(x.eid); }) : null;
  if (!e) e = se.entrants.find(function (x) { return x.human && !here.has(x.eid) && x.name.toLowerCase() === p.name.toLowerCase(); });
  if (!e) {
    const pick = p.driverId && F1.driver(p.driverId) && !driverTaken(se, p.driverId) ? p.driverId : null;
    const free = pick || (F1.DRIVERS.find(function (d) { return !driverTaken(se, d.id); }) || {}).id;
    if (!free) { p.driverId = null; return; }
    // joining in the middle of a round: their first round is the next one
    const midRound = !!room.session || room.state === 'stageResults';
    e = { eid: uniqueEid(se, 'p:' + (p.token || newKey())), name: p.name, driverId: free, human: true, token: p.token, from: se.rounds.length + (midRound ? 1 : 0) };
    se.entrants.push(e);
  }
  e.name = p.name;
  if (p.token) e.token = p.token;
  p.eid = e.eid;
  p.driverId = e.driverId;
}

function startSeason(room) {
  const st = room.settings;
  const humans = Array.from(room.players.values());
  const taken = new Set();
  humans.forEach(function (p) {
    if (p.driverId && F1.driver(p.driverId) && !taken.has(p.driverId)) taken.add(p.driverId);
    else p.driverId = null;
  });
  humans.forEach(function (p) {
    if (!p.driverId) { const free = F1.DRIVERS.find(function (d) { return !taken.has(d.id); }); p.driverId = free.id; taken.add(free.id); }
  });
  const aiCount = intIn(st.aiCount, 0, GRID_SIZE - humans.length, 0);
  const ai = shuffle(F1.DRIVERS.filter(function (d) { return !taken.has(d.id); })).slice(0, aiCount).map(function (d) { return d.id; });
  const se = {
    v: 1, key: newKey(), calendar: st.calendar.slice(0, MAX_ROUNDS),
    opts: { p1: st.p1, p2: st.p2, p3: st.p3, qualiLaps: st.qualiLaps, reverseGrid: !!st.reverseGrid && st.qualiLaps > 0, raceLaps: st.raceLaps,
      aiLevel: st.aiLevel, aiCount: ai.length, drafting: st.drafting !== false, tyreWear: st.tyreWear !== false, weather: st.weather !== false,
      teamPace: st.teamPace === true, damage: st.damage === true },
    aiDrivers: ai, entrants: [], rounds: [], done: false
  };
  humans.forEach(function (p) {
    const e = { eid: uniqueEid(se, 'p:' + (p.token || newKey())), name: p.name, driverId: p.driverId, human: true, token: p.token, from: 0 };
    se.entrants.push(e);
    p.eid = e.eid;
  });
  ai.forEach(function (id) { se.entrants.push({ eid: 'ai:' + id, name: F1.driver(id).name, driverId: id, human: false, token: null, from: 0 }); });
  room.season = se;
  startRound(room);
  broadcastSeason(room);
}

/* The next race weekend of the season, with the sessions the host picked. */
function startRound(room) {
  const se = room.season;
  if (!se || se.done) return;
  const o = se.opts;
  room.settings.track = se.calendar[se.rounds.length];
  room.weekendTrack = room.settings.track;
  room.surprise = false;
  room.qualiOrder = null;
  room.weekendAI = se.aiDrivers.slice();
  room.lastResults = null;
  room.stages = seasonStages(o);
  weekendPace(room, o.teamPace === true);
  // a round that was interrupted (the season was opened again from the host's copy): carry on with the
  // next session, and the grid from qualifying if it had been run
  const cur = se.cur && se.cur.stage > 0 && se.cur.stage < room.stages.length ? se.cur : null;
  if (cur && cur.grid) room.qualiOrder = cur.grid.slice();
  room.stageIdx = cur ? cur.stage : 0;
  startSession(room, room.stages[room.stageIdx]);
}
/* Version 20: team pace for a weekend (switched on): picked once when the weekend starts, hidden, the same for every
   session of it and for every player; not the same underdog or bad weekend two weekends running (room.paceLast). */
function weekendPace(room, on) {
  if (!on) { room.pace = null; return; }
  const tp = F1.teamPace(Math.floor(Math.random() * 1e9), room.paceLast || null);
  room.pace = tp;
  room.paceLast = { u: tp.u, b: tp.b };
}
function seasonStages(o) {
  const st = ['p1', 'p2', 'p3'].filter(function (k) { return o[k] > 0; });
  if (o.qualiLaps > 0) st.push('quali');
  st.push('race');
  return st;
}

/* Championship order: points, then most wins, most 2nd places, ... (eids). */
function seasonOrder(se) {
  const tot = {};
  se.entrants.forEach(function (e, k) { tot[e.eid] = { eid: e.eid, pts: 0, count: new Array(41).fill(0), k: k }; });
  se.rounds.forEach(function (rd) {
    rd.res.forEach(function (x) { const t = tot[x.eid]; if (t) { t.pts += x.pts; if (!x.out) t.count[x.pos]++; } });
  });
  return Object.keys(tot).map(function (k) { return tot[k]; }).sort(function (a, b) {
    if (b.pts !== a.pts) return b.pts - a.pts;
    for (let p = 1; p < 41; p++) if (b.count[p] !== a.count[p]) return b.count[p] - a.count[p];
    return a.k - b.k;
  }).map(function (t) { return t.eid; });
}

/* A race of the season is over: everyone classified scores by position (drivers who left are classified
   behind the others); drivers in the season who missed it are placed last and score if that is in the top 10. */
function recordRound(room, track, results) {
  const se = room.season;
  const byDriver = {};
  se.entrants.forEach(function (e) { byDriver[e.driverId] = e; });
  const res = [];
  results.forEach(function (r) {
    const e = byDriver[r.driverId];
    if (e) res.push({ eid: e.eid, d: r.driverId, pos: r.pos, pts: r.pts || 0, out: r.left ? 'left' : null });
  });
  const raced = new Set(res.map(function (x) { return x.eid; }));
  const order = seasonOrder(se), idx = se.rounds.length;
  se.entrants
    .filter(function (e) { return !raced.has(e.eid) && (e.from || 0) <= idx; })
    .sort(function (a, b) { return order.indexOf(a.eid) - order.indexOf(b.eid); })
    .forEach(function (e) {
      const pos = res.length + 1;
      res.push({ eid: e.eid, d: e.driverId, pos: pos, pts: F1.POINTS[pos - 1] || 0, out: 'absent' });
    });
  se.rounds.push({ track: track, res: res });
  se.cur = null;
  if (se.rounds.length >= se.calendar.length) se.done = true;
}

/* What each player is told about the season. The host also gets a full copy to keep in their browser,
   so the season can carry on another day (or after the server restarts). */
function seasonPayload(room, p) {
  const se = room.season;
  if (!se) return null;
  const here = new Set();
  room.players.forEach(function (q) { if (q.eid) here.add(q.eid); });
  const out = {
    calendar: se.calendar, opts: se.opts, rounds: se.rounds, done: se.done, you: p.eid || null,
    cur: se.cur ? se.cur.stage : 0,          // > 0: the round in progress carries on with that session
    code: room.code, host: (room.players.get(room.hostId) || {}).name || room.awayName || null,
    entrants: se.entrants.map(function (e) { return { eid: e.eid, name: e.name, driverId: e.driverId, human: e.human, here: here.has(e.eid), from: e.from || 0 }; })
  };
  if (p.id === room.hostId) out.save = { code: room.code, key: se.key, season: se };
  return out;
}
function broadcastSeason(room) {
  if (!room.season) return;
  room.players.forEach(function (p) { io.to(p.id).emit('season', seasonPayload(room, p)); });
}

/* A season the host kept in their browser, read back (everything checked: it came from a browser). */
function cleanSeason(s, key) {
  if (!s || typeof s !== 'object' || s.done) return null;
  const cal = [];
  (Array.isArray(s.calendar) ? s.calendar : []).forEach(function (id) { if (F1.TRACK_DEFS[id] && cal.length < MAX_ROUNDS) cal.push(id); });
  if (cal.length < 2) return null;
  const o = s.opts || {};
  const opts = { p1: intIn(o.p1, 0, 3, 0), p2: intIn(o.p2, 0, 3, 0), p3: intIn(o.p3, 0, 3, 0), qualiLaps: intIn(o.qualiLaps, 0, 5, 2),
    raceLaps: intIn(o.raceLaps, 1, MAX_RACE_LAPS, 5), aiLevel: F1.isAILevel(o.aiLevel) ? o.aiLevel : 'medium', aiCount: 0 };
  opts.reverseGrid = !!o.reverseGrid && opts.qualiLaps > 0;
  // race conditions (a season saved before version 10 has none of them: it carries on as it was)
  opts.drafting = o.drafting === true; opts.tyreWear = o.tyreWear === true; opts.weather = o.weather === true;
  opts.teamPace = o.teamPace === true;                   // (version 20; a season from before has it off)
  opts.damage = o.damage === true;                       // (version 21; the same)
  const used = new Set(), entrants = [];
  (Array.isArray(s.entrants) ? s.entrants : []).slice(0, GRID_SIZE + 8).forEach(function (e) {
    if (!e || !F1.driver(e.driverId) || used.has(e.driverId)) return;
    const eid = String(e.eid || '').replace(/[^A-Za-z0-9:_-]/g, '').slice(0, 64);
    if (!eid || entrants.some(function (x) { return x.eid === eid; })) return;
    used.add(e.driverId);
    entrants.push({ eid: eid, name: e.human ? cleanName(e.name) : F1.driver(e.driverId).name, driverId: e.driverId, human: !!e.human,
      token: e.human ? cleanToken(e.token) : null, from: intIn(e.from, 0, MAX_ROUNDS, 0) });
  });
  if (entrants.length > GRID_SIZE + 8 || !entrants.some(function (e) { return e.human; })) return null;
  const aiDrivers = entrants.filter(function (e) { return !e.human; }).map(function (e) { return e.driverId; });
  opts.aiCount = aiDrivers.length;
  const ids = {};
  entrants.forEach(function (e) { ids[e.eid] = e; });
  const rounds = [];
  const list = Array.isArray(s.rounds) ? s.rounds : [];
  for (let k = 0; k < list.length && k < cal.length - 1; k++) {
    const rd = list[k];
    if (!rd || rd.track !== cal[k] || !Array.isArray(rd.res)) break;
    rounds.push({ track: rd.track, res: rd.res.filter(function (x) { return x && ids[x.eid]; }).slice(0, 40).map(function (x) {
      return { eid: x.eid, d: ids[x.eid].driverId, pos: intIn(x.pos, 1, 40, 40), pts: intIn(x.pts, 0, 26, 0), out: x.out === 'left' || x.out === 'absent' ? x.out : null };
    }) });
  }
  // the round in progress (only if every finished round was read back)
  let cur = null;
  if (s.cur && typeof s.cur === 'object' && rounds.length === list.length) {
    const st = intIn(s.cur.stage, 0, seasonStages(opts).length - 1, 0);
    let grid = null;
    if (Array.isArray(s.cur.grid)) {
      const seen = new Set();
      grid = s.cur.grid.filter(function (id) { const ok = typeof id === 'string' && used.has(id) && !seen.has(id); seen.add(id); return ok; });
      if (!grid.length) grid = null;
    }
    if (st > 0) cur = { stage: st, grid: grid };
  }
  return { v: 1, key: typeof key === 'string' && key.length >= 16 ? key.slice(0, 64) : newKey(), calendar: cal, opts: opts, aiDrivers: aiDrivers, entrants: entrants,
    rounds: rounds, done: false, cur: cur };
}

/* The host ends the season (or it is over and they go back to the lobby). */
function endSeason(room) {
  const finished = !!(room.season && room.season.done);
  if (room.timer) { clearTimeout(room.timer); room.timer = null; }
  room.session = null;
  room.carOf = new Map(); room.ownerOf = new Map();
  room.season = null;
  room.hostAway = false; room.awayName = null; room.awayCar = null; room.resumeAt = 0;
  room.state = 'lobby';
  room.lastResults = null;
  room.players.forEach(function (p) { p.eid = null; });
  if (!room.players.has(room.hostId)) room.hostId = room.players.keys().next().value;
  io.to(room.code).emit('seasonEnded', { finished: finished });
  broadcastRoom(room);
}

/* The host is back: their car is theirs again and the season carries on after a 3-2-1
   (or, between sessions, the countdown to the next session starts again). */
function hostBack(room, p) {
  room.hostAway = false;
  room.awayName = null;
  if (room.session) {
    const id = room.awayCar, c = id !== null ? room.session.byId[id] : null;
    if (c && !c.out) {
      room.carOf.set(p.id, id); room.ownerOf.set(id, p.id);
      freshInput(room, id);
    }
    room.awayCar = null;
    room.resumeAt = Date.now() + RESUME_MS;
  } else if (room.state === 'stageResults' && room.lastResults) {
    room.lastResults.nextIn = NEXT_IN;
    io.to(room.code).emit('sessionEnd', room.lastResults);
    scheduleNext(room);
  }
}

// ------------------------------------------------------------- sessions
/* stage: 'p1' | 'p2' | 'p3' | 'quali' | 'race' */
function startSession(room, stage) {
  if (room.timer) { clearTimeout(room.timer); room.timer = null; }
  const type = stage === 'quali' || stage === 'race' ? stage : 'practice';
  const se = room.season, o = se ? se.opts : room.settings;
  if (!room.weekendTrack) room.weekendTrack = F1.TRACK_DEFS[room.settings.track] ? room.settings.track : 'monza';
  const T = F1.getTrack(room.weekendTrack);
  let humans = Array.from(room.players.values());
  let aiDrivers;
  if (se) {
    // a season: everyone keeps their car; players without one (every car taken) watch
    humans.forEach(function (p) { seatPlayer(room, p); });
    humans = humans.filter(function (p) { return p.eid && p.driverId; });
    aiDrivers = se.aiDrivers.map(function (id) { return F1.driver(id); });
  } else {
    const taken = new Set();
    humans.forEach(function (p) {
      if (p.driverId && F1.driver(p.driverId) && !taken.has(p.driverId)) taken.add(p.driverId);
      else p.driverId = null;
    });
    humans.forEach(function (p) {
      if (!p.driverId) {
        const free = F1.DRIVERS.find(function (d) { return !taken.has(d.id); });
        p.driverId = free.id;
        taken.add(free.id);
      }
    });
    const aiCount = intIn(room.settings.aiCount, 0, GRID_SIZE - humans.length, 0);
    if (room.weekendAI) {
      // the same AI drivers all weekend (practice, qualifying and the race)
      aiDrivers = room.weekendAI.filter(function (id) { return !taken.has(id); }).map(function (id) { return F1.driver(id); });
      const extra = shuffle(F1.DRIVERS.filter(function (d) { return !taken.has(d.id) && aiDrivers.indexOf(d) < 0; }));
      while (aiDrivers.length < aiCount && extra.length) aiDrivers.push(extra.pop());
      aiDrivers = aiDrivers.slice(0, aiCount);
    } else {
      aiDrivers = shuffle(F1.DRIVERS.filter(function (d) { return !taken.has(d.id); })).slice(0, aiCount);
    }
    room.weekendAI = aiDrivers.map(function (d) { return d.id; });
  }
  if (!humans.length) return;
  room.stage = stage;
  let entries = humans.map(function (p) { return { driverId: p.driverId, isAI: false, name: p.name, owner: p.id }; })
    .concat(aiDrivers.map(function (d) { return { driverId: d.id, isAI: true }; }));
  if (type === 'race' && room.qualiOrder) {
    const order = room.qualiOrder;
    entries.sort(function (a, b) {
      const ia = order.indexOf(a.driverId), ib = order.indexOf(b.driverId);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  } else {
    entries = shuffle(entries);
  }
  entries.forEach(function (e, k) { e.id = k; });

  const S = new F1.Session({
    type: type,
    track: T,
    entries: entries,
    laps: type === 'race' ? o.raceLaps : type === 'quali' ? o.qualiLaps : o[stage],
    aiLevel: o.aiLevel,
    collisions: true,
    drafting: o.drafting !== false,
    tyres: o.tyreWear !== false,                         // tyre wear (and in a race of 3+ laps a compulsory pit stop)
    weather: o.weather !== false,                        // the weather (off = always dry)
    teamPace: room.pace ? room.pace.pace : null,         // version 20: this weekend's team pace (switched on), all weekend
    damage: o.damage === true,                           // version 21: front wing damage (switched on)
    runs: type === 'practice',                           // practice: the AI cars do runs and go back to their garages
    seed: Math.floor(Math.random() * 1e9),
    startMode: type === 'practice' ? 'pit' : 'grid'      // practice: you start in your team's garage
  });
  room.session = S;
  room.state = type;
  room.players.forEach(function (q) { q.ready = false; });
  room.carOf = new Map();
  room.ownerOf = new Map();
  room.inputQ = new Map();
  room.lastIn = new Map();
  room.ack = new Map();
  room.lastSeq = new Map();
  room.inSync = new Map();
  room.tyrePick = new Map();
  room.awayCar = null;
  room.resumeAt = 0;
  entries.forEach(function (e) {
    if (!e.isAI) {
      room.carOf.set(e.owner, e.id);
      room.ownerOf.set(e.id, e.owner);
      room.inputQ.set(e.id, []);
      room.ack.set(e.id, 0);
    }
  });
  io.to(room.code).emit('session', sessionInfo(room));
  broadcastRoom(room);
}

/* keepFx: a one-off copy for one player (joining): the contact effects stay for everyone's next snapshot. */
function snapshot(room, keepFx) {
  const S = room.session;
  const cars = [];
  for (let i = 0; i < S.cars.length; i++) {
    const c = S.cars[i];
    if (c.out) { cars.push([c.id, 0, 0, 0, 0, 0, 0, 0, 64, 0]); continue; }
    const lv = S.track.bridge ? F1.levelAt(S.track, c.s) : 0;       // on a bridge (512) or underneath it (1024)
    let flags = (c.drsOpen ? 1 : 0) | (c.locked ? 2 : 0) | (c.slide ? 4 : 0) | (c.finished ? 32 : 0) | (c.lockFx ? 256 : 0) | (lv > 0 ? 512 : lv < 0 ? 1024 : 0) |
      (c.gar ? 2048 : 0) | (c.gar && c.gar.k === 'park' ? 4096 : 0) | (c.inPit ? 8192 : 0) |    // in the garage (or rolling in / out), parked, in the pit lane
      (!c.isAI && c.pitPlan && c.pitPlan.entered ? 16384 : 0) |       // a player's pit stop: the car drives itself through the pits
      (c.dmg & 2 ? 32768 : 0) | (c.blue ? 65536 : 0) | (c.dmg & 1 ? 131072 : 0);   // (a broken front wing: the right / left side - 25; blue flags)
    for (let z = 0; z < c.drsElig.length; z++) if (c.drsElig[z]) flags |= F1.drsBit(z);    // (version 27: zone 3+ clear of other bits)
    const row = [c.id, r2(c.x), r2(c.y), r4(c.a), r2(c.vx), r2(c.vy), r3(c.w), r3(c.delta), flags, room.ack.get(c.id) || 0];
    if (c.air > 0) row.push(r3(c.air), r3(c.airT));                 // (version 26, The Dam: in the air off the jump - how long still)
    cars.push(row);
  }
  // w: when the server sent this (ms): lets players tell a slow server from a slow connection
  return { t: S.tick, tm: r3(S.time), ph: PHASE_CODE[S.phase], l: S.lights, c: cars, fx: keepFx ? [] : S.drainFx(), w: Math.round(performance.now()) };
}

/* Each player's connection as their game measures it: [car id, ping ms, worst delay spike ms]. */
function netInfo(room) {
  const out = [];
  room.carOf.forEach(function (carId, sid) {
    const p = room.players.get(sid);
    if (p && p.net) out.push([carId, p.net.p, p.net.j]);
  });
  return out;
}

function timing(room) {
  const S = room.session;
  return {
    o: S.order,
    r: S.cars.map(function (c) {
      return [c.id, c.lapsDone, c.lastLap === null ? -1 : r3(c.lastLap), c.bestLap === null ? -1 : r3(c.bestLap), r3(c.gap),
        c.lapStart === null ? -1 : r3(c.lapStart), (c.finished ? 1 : 0) | (c.out && !c.parked ? 2 : 0) | (c.qualiDone ? 4 : 0) |
          (!c.gar && (c.inPit || (c.pitPlan && c.pitPlan.entered)) ? 8 : 0) | (c.gar ? 16 : 0) |
          (c.blue ? 32 : 0) | (c.dmg ? 64 : 0), Math.round(c.raceDist), c.penalty,     // (version 21: blue flags, a broken wing)
        // tyres: compound (0-4 = S M H I W), wear %, pit stops made, seconds left of a pit stop going on (tenths)
        F1.TYRE_KEYS.indexOf(c.tyre.c), Math.round(c.tyre.w * 100), c.stops, c.pitStop ? Math.max(1, Math.round((c.pitStop.t0 + c.pitStop.dur - S.time) * 10)) : 0];
    }),
    f: S.fastest ? [S.fastest.id, r3(S.fastest.time)] : null,
    tl: isFinite(S.timeLimit) ? Math.max(0, Math.round(S.timeLimit - S.time)) : -1,
    st: S.startTime,
    ty: S.tyres ? 1 : 0, ms: S.mustStop ? 1 : 0, wet: r3(S.wet), rain: r3(S.rain), ld: r3(S.lineDry),
    np: netInfo(room)
  };
}

function scheduleNext(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = setTimeout(function () {
    room.timer = null;
    if (rooms.get(room.code) === room && room.state === 'stageResults' && room.players.size && !room.hostAway && room.stages) {
      room.stageIdx++;
      startSession(room, room.stages[room.stageIdx]);
    }
  }, NEXT_IN * 1000);
}

function onSessionEnd(room) {
  const S = room.session;
  if (!S) return;
  const results = S.results || S.buildResults();
  io.to(room.code).emit('timing', timing(room));
  room.session = null;
  room.carOf = new Map();
  room.awayCar = null;
  room.resumeAt = 0;
  // the race grid: the qualifying order, flipped when Reverse grid is on
  const reverse = S.type === 'quali' && !!(room.season ? room.season.opts.reverseGrid : room.settings.reverseGrid);
  if (S.type === 'quali') room.qualiOrder = reverse ? F1.reverseGrid(results) : results.map(function (r) { return r.driverId; });
  const stages = room.stages || [S.type];
  const next = room.stageIdx + 1 < stages.length ? stages[room.stageIdx + 1] : null;
  const round = room.season ? room.season.rounds.length + 1 : 0;
  if (next) {
    // practice or qualifying done: show the results, then the next session starts by itself
    room.state = 'stageResults';
    room.lastResults = { type: S.type, stage: room.stage, track: S.track.id, results: results, next: next, nextIn: NEXT_IN, round: round,
      grid: reverse ? room.qualiOrder : null };
    io.to(room.code).emit('sessionEnd', room.lastResults);
    if (room.season) {
      // saved after every session: if the room has to be opened again, the round carries on from here
      room.season.cur = { stage: room.stageIdx + 1, grid: room.qualiOrder ? room.qualiOrder.slice() : null };
      broadcastSeason(room);
    }
    if (!room.hostAway) scheduleNext(room);
  } else if (room.season) {
    // a race of the season: points into the championship, then the host starts the next round
    recordRound(room, S.track.id, results);
    room.state = 'seasonBreak';
    room.lastResults = { type: 'race', stage: 'race', track: S.track.id, results: results, stats: S.stats || null, round: round, season: true };
    io.to(room.code).emit('sessionEnd', room.lastResults);
    broadcastSeason(room);
  } else {
    room.state = 'results';
    room.lastResults = { type: 'race', stage: 'race', track: S.track.id, results: results, stats: S.stats || null };
    io.to(room.code).emit('sessionEnd', room.lastResults);
  }
  broadcastRoom(room);
}

/* Version 27: a player's driving input for tick T. Each input has a number (seq: one a tick of the player's own game);
   the server keeps a fixed offset between its ticks and those numbers (tick T takes input T - off), set a couple of
   ticks behind the first input, so a little unevenness on the way doesn't leave it short.
   - No input for this tick yet (a hiccup on the way): the car carries on with the last one, and when the late inputs
     come, the ones for ticks already run are left out (a one-off press in them - reset, out of the garage - is kept
     for the next tick). Nothing shifts in time, so the player's game, which predicts the car, only has to make up the
     small difference. (Before: the late inputs were used afterwards, a tick late each, and when too many had piled up
     they were thrown away - the car jumped back up to about 10 m at speed.)
   - Inputs well ahead for a while (the player's game a little quicker than the server): one is left out now and then.
   - Far behind (a hidden tab, a long freeze): it starts again from the input that is there. */
const IN_BUF = 2, IN_LATE = 30, IN_AHEAD = 4;
function nextInput(room, carId, q, T) {
  let sy = room.inSync.get(carId);
  if (!sy) { sy = { off: null, carry: 0, ahead: 0 }; room.inSync.set(carId, sy); }
  if (sy.off === null) {
    if (!q.length) return room.lastIn.get(carId) || F1.NEUTRAL;
    sy.off = T - (q[0].seq - IN_BUF);
  }
  if (q.length && T - sy.off - q[0].seq > IN_LATE) sy.off = T - q[0].seq;
  const want = T - sy.off;
  let inp = null;
  while (q.length && q[0].seq <= want) {
    const x = q.shift();
    room.lastIn.set(carId, { throttle: x.throttle, brake: x.brake, steer: x.steer, drs: x.drs, reset: false });
    if (x.seq === want) inp = x;
    else sy.carry |= (x.reset ? 2 : 0) | (x.garageOut ? 4 : 0);
  }
  if (!inp) inp = room.lastIn.get(carId) || F1.NEUTRAL;
  // what the player's game is told (with every snapshot): the car is at input number "want" now - with that input or,
  // short of it, the last one again. Its game then replays only its inputs after that one on top (it used to be told
  // the last input used: after a hiccup it replayed inputs for ticks already run, and the car jumped ahead, then back)
  room.ack.set(carId, want);
  if (sy.carry) {
    inp = Object.assign({}, inp, { reset: !!(inp.reset || (sy.carry & 2)), garageOut: !!(inp.garageOut || (sy.carry & 4)) });
    sy.carry = 0;
  }
  if (q.length > IN_BUF + IN_AHEAD) { if (++sy.ahead >= 30) { sy.ahead = 0; sy.off--; } } else sy.ahead = 0;
  return inp;
}
/* A player's car gets its inputs afresh (a new session, back in after a dropped connection, the host back). */
function freshInput(room, carId) {
  room.inputQ.set(carId, []); room.ack.set(carId, 0); room.lastSeq.set(carId, 0); room.lastIn.set(carId, F1.NEUTRAL);
  room.inSync.delete(carId);
}

function tickRoom(room) {
  const S = room.session;
  if (!S || S.phase === 'done') return;
  if (room.hostAway) return;                           // a season waits for its host
  if (room.resumeAt) {
    if (Date.now() < room.resumeAt) return;            // 3-2-1 after the host came back
    room.resumeAt = 0;
  }
  const inputs = {}, T = S.tick + 1;                    // (the tick about to be run)
  room.inputQ.forEach(function (q, carId) { inputs[carId] = nextInput(room, carId, q, T); });
  S.step(inputs);
  const evs = S.drainEvents().filter(function (e) { return e.k !== 'end'; });
  if (evs.length) io.to(room.code).emit('ev', evs);
  if (S.tick % 3 === 0) io.to(room.code).emit('snap', snapshot(room));
  if (S.tick % 15 === 0) io.to(room.code).emit('timing', timing(room));
  if (S.phase === 'done') onSessionEnd(room);
}

function joinRoom(socket, room, name, token, asHost) {
  leaveRoom(socket);
  socket.join(room.code);
  socket.data.room = room.code;
  const p = { id: socket.id, name: roomName(socket, name), driverId: null, token: cleanToken(token), eid: null };
  room.players.set(socket.id, p);
  if (asHost) room.hostId = socket.id;
  if (room.season) seatPlayer(room, p);
  const wasAway = asHost && room.hostAway;
  if (wasAway) hostBack(room, p);
  broadcastRoom(room);
  broadcastSeason(room);
  if (room.session) {
    // where everyone is right now (the session may be paused: no snapshots until it carries on)
    socket.emit('session', sessionInfo(room));
    socket.emit('timing', timing(room));
    socket.emit('snap', snapshot(room, true));
  } else if (room.lastResults && !wasAway && (room.state === 'results' || room.state === 'stageResults' || room.state === 'seasonBreak')) {
    socket.emit('sessionEnd', room.lastResults);
  }
}

/* Version 21: a player's connection dropped in the middle of a session (not "Leave"): the car is kept for 30 s so
   they can come back to it (in a race the AI drives it on meanwhile; in practice and qualifying it waits - see
   Session.hold). The game reconnects by itself and asks for it back (rejoinRoom). After 30 s it is as if they had left.
   Not for a season's host: the season waits for them, as before. Returns false when there is nothing to keep. */
const HOLD_MS = 30000;
function holdPlayer(socket, reason) {
  if (reason === 'client namespace disconnect' || reason === 'server namespace disconnect' || reason === 'server shutting down') return false;
  const code = socket.data.room, room = code && rooms.get(code);
  if (!room || !room.session || room.session.phase === 'done') return false;
  const p = room.players.get(socket.id), carId = room.carOf.get(socket.id);
  if (!p || !p.token || carId === undefined) return false;
  if (room.season && !room.season.done && room.hostId === socket.id) return false;
  const c = room.session.byId[carId];
  if (!c || c.out || c.finished) return false;
  socket.leave(code);
  socket.data.room = null;
  room.players.delete(socket.id); room.carOf.delete(socket.id); room.ownerOf.delete(carId); room.inputQ.delete(carId); room.inSync.delete(carId);
  if (room.held && room.held.has(p.token)) clearTimeout(room.held.get(p.token).timer);
  room.held = room.held || new Map();
  const h = { p: p, carId: carId, session: room.session, timer: null };
  h.timer = setTimeout(function () { heldGone(room, p.token); }, HOLD_MS);
  room.held.set(p.token, h);
  room.session.hold(carId, true);
  if (room.hostId === socket.id && room.players.size) room.hostId = room.players.keys().next().value;
  broadcastRoom(room);
  broadcastSeason(room);
  return true;
}
/* 30 s and the player has not come back: the car retires, as if they had left. */
function heldGone(room, token) {
  const h = room.held && room.held.get(token);
  if (!h) return;
  room.held.delete(token);
  if (room.session && room.session === h.session) { room.session.hold(h.carId, false); room.session.retire(h.carId, 'left'); }
  if (rooms.get(room.code) !== room) return;
  if (room.players.size === 0 && !room.held.size) {
    if (room.timer) clearTimeout(room.timer);
    rooms.delete(room.code);
    return;
  }
  if (!room.players.has(room.hostId) && room.players.size) room.hostId = room.players.keys().next().value;
  if (room.session && room.carOf.size === 0 && room.awayCar === null && !room.held.size) {
    room.session.finish();
    onSessionEnd(room);
  }
  broadcastRoom(room);
  broadcastSeason(room);
}
/* The player is back within 30 s (the game reconnected by itself): their car again, in the same place. */
function rejoinHeld(socket, room, token) {
  const h = room.held && token ? room.held.get(token) : null;
  if (!h) return false;
  clearTimeout(h.timer);
  room.held.delete(token);
  leaveRoom(socket);
  socket.join(room.code);
  socket.data.room = room.code;
  const p = h.p;
  p.id = socket.id;
  room.players.set(socket.id, p);
  if (!room.players.has(room.hostId)) room.hostId = socket.id;
  const S = room.session, c = S && S === h.session ? S.byId[h.carId] : null;
  if (c && !c.out) {
    S.hold(h.carId, false);
    room.carOf.set(socket.id, h.carId); room.ownerOf.set(h.carId, socket.id);
    freshInput(room, h.carId);
  }
  broadcastRoom(room);
  broadcastSeason(room);
  if (room.session) {
    socket.emit('session', sessionInfo(room));
    socket.emit('timing', timing(room));
    socket.emit('snap', snapshot(room, true));
  } else if (room.lastResults && (room.state === 'results' || room.state === 'stageResults' || room.state === 'seasonBreak')) {
    socket.emit('sessionEnd', room.lastResults);
  }
  return true;
}

function leaveRoom(socket) {
  const code = socket.data.room;
  if (!code) return;
  socket.leave(code);
  socket.data.room = null;
  const room = rooms.get(code);
  if (!room) return;
  const p = room.players.get(socket.id);
  room.players.delete(socket.id);
  const carId = room.carOf.get(socket.id);
  if (room.season && !room.season.done && room.hostId === socket.id && !room.hostAway) {
    // the host left the season: everything pauses until they come back (their car waits where it is)
    room.hostAway = true;
    room.awayName = p ? p.name : 'The host';
    if (carId !== undefined) {
      room.carOf.delete(socket.id); room.ownerOf.delete(carId);
      room.awayCar = carId;
      room.inputQ.set(carId, []); room.lastIn.set(carId, F1.NEUTRAL); room.inSync.delete(carId);
    }
    if (room.timer) { clearTimeout(room.timer); room.timer = null; }
    room.resumeAt = 0;
    if (room.session) io.to(room.code).emit('snap', snapshot(room));
  } else if (carId !== undefined && room.session) {
    room.session.retire(carId, 'left');
    room.carOf.delete(socket.id);
    room.inputQ.delete(carId); room.inSync.delete(carId);
    room.ownerOf.delete(carId);
  }
  if (room.players.size === 0 && !(room.held && room.held.size)) {
    if (room.timer) clearTimeout(room.timer);
    rooms.delete(code);
    return;
  }
  if (!room.hostAway && room.hostId === socket.id && room.players.size) room.hostId = room.players.keys().next().value;
  if (room.session && room.carOf.size === 0 && room.awayCar === null && !(room.held && room.held.size)) {
    room.session.finish();
    onSessionEnd(room);
  }
  broadcastRoom(room);
  broadcastSeason(room);
}

/* The rooms on the server, for Find a room: open rooms first (with their code, to join), then private ones (no code:
   they are joined with the code from the host). */
function roomList() {
  const out = [];
  rooms.forEach(function (room) {
    if (!room.players.size) return;
    const host = room.players.get(room.hostId), se = room.season, st = room.settings;
    const champ = !!se || st.mode === 'champ';
    out.push({
      code: room.open ? room.code : null,
      open: !!room.open,
      host: host ? host.name : room.awayName || 'Host',
      champ: champ,
      track: room.session ? room.session.track.id : se ? (se.done ? null : se.calendar[se.rounds.length]) : champ ? null : st.track,
      races: se ? se.calendar.length : champ ? (st.calendar || []).length : 0,
      round: se ? Math.min(se.calendar.length, se.rounds.length + 1) : 0,
      players: room.players.size,
      max: MAX_HUMANS,
      state: room.hostAway ? 'away' : room.session ? room.stage || room.state : room.state
    });
  });
  out.sort(function (a, b) { return (b.open - a.open) || (b.players - a.players) || (a.host < b.host ? -1 : 1); });
  return out.slice(0, 40);
}

function roomOfHost(socket) {
  const room = rooms.get(socket.data.room);
  return room && room.hostId === socket.id ? room : null;
}

// ---- version 21: limits on connections - at most 16 at a time from one address (a house or a school sharing one
// address still fits), and on messages: the room and lobby messages at most 60 in 10 seconds per connection (driving
// input has its own limit below). Far more than playing ever needs; a runaway script is cut off.
const sockIp = new Map();
io.use(function (socket, next) {
  // (behind Render's proxy the player's address is the last one the proxy added - the same as express's 'trust proxy' 1)
  const xff = socket.handshake.headers['x-forwarded-for'];
  const ip = xff ? String(xff).split(',').pop().trim() : socket.handshake.address;
  const n = sockIp.get(ip) || 0;
  if (n >= 16) return next(new Error('Too many connections'));
  sockIp.set(ip, n + 1);
  socket.data.ip = ip;
  socket.on('disconnect', function () { const m = (sockIp.get(ip) || 1) - 1; if (m > 0) sockIp.set(ip, m); else sockIp.delete(ip); });
  next();
});

io.on('connection', function (socket) {
  socket.data.room = null;
  socket.data.inputCount = 0;
  socket.data.inputWindow = Date.now();
  socket.data.msgCount = 0;
  socket.data.msgWindow = Date.now();
  socket.use(function (packet, next) {
    const ev = packet[0];
    if (ev === 'i' || ev === 'lat') return next();
    const now = Date.now();
    if (now - socket.data.msgWindow > 10000) { socket.data.msgWindow = now; socket.data.msgCount = 0; }
    if (++socket.data.msgCount > 60) {
      if (socket.data.msgCount > 240) socket.disconnect(true);
      return;
    }
    next();
  });
  accounts.socket(socket);

  socket.on('createRoom', function (msg, ack) {
    if (typeof ack !== 'function') return;
    if (rooms.size >= MAX_ROOMS) return ack({ ok: false, error: 'Server is full, try again later' });
    const room = newRoom(newCode(), socket.id);
    joinRoom(socket, room, msg && msg.name, msg && msg.token);
    ack({ ok: true, code: room.code });
  });

  socket.on('joinRoom', function (msg, ack) {
    if (typeof ack !== 'function') return;
    const code = String((msg && msg.code) || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return ack({ ok: false, error: 'No room with code ' + (code || '?') + (msg && msg.key ? '' : ' — if it was a championship, the host can open it again') });
    if (room.players.size >= MAX_HUMANS && !room.players.has(socket.id)) return ack({ ok: false, error: 'Room is full (8 players max)' });
    // the season's host coming back through the invite link
    const asHost = !!(room.season && msg && msg.key && room.season.key === String(msg.key) && room.hostAway);
    joinRoom(socket, room, msg && msg.name, msg && msg.token, asHost);
    ack({ ok: true, code: room.code });
  });

  /* The host comes back to their season: the room if it is still open (everyone was waiting), or opened
     again from the copy kept in their browser (the server restarted, or everyone had left). */
  socket.on('rejoinSeason', function (msg, ack) {
    if (typeof ack !== 'function' || !msg || typeof msg !== 'object') return;
    const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const key = String(msg.key || '').slice(0, 64);
    let room = rooms.get(code);
    if (room && room.season && room.season.key === key) {
      if (!room.hostAway && !room.players.has(socket.id)) return ack({ ok: false, error: 'This season is already open in another tab or window' });
      if (room.players.size >= MAX_HUMANS && !room.players.has(socket.id)) return ack({ ok: false, error: 'Room is full (8 players max)' });
      joinRoom(socket, room, msg.name, msg.token, true);
      return ack({ ok: true, code: room.code });
    }
    if (rooms.size >= MAX_ROOMS) return ack({ ok: false, error: 'Server is full, try again later' });
    const se = cleanSeason(msg.season, key);
    if (!se) return ack({ ok: false, error: 'The saved season could not be loaded' });
    room = newRoom(code.length === 4 && !rooms.has(code) ? code : newCode(), socket.id);
    room.season = se;
    Object.assign(room.settings, { mode: 'champ', calendar: se.calendar.slice(), p1: se.opts.p1, p2: se.opts.p2, p3: se.opts.p3,
      qualiLaps: se.opts.qualiLaps, reverseGrid: se.opts.reverseGrid, raceLaps: se.opts.raceLaps, aiLevel: se.opts.aiLevel, aiCount: se.opts.aiCount,
      drafting: se.opts.drafting, tyreWear: se.opts.tyreWear, weather: se.opts.weather });
    room.state = 'seasonBreak';
    joinRoom(socket, room, msg.name, msg.token, true);
    ack({ ok: true, code: room.code, moved: room.code !== code });
  });

  // the host ends the season for everyone (from the room, or from the home screen while away)
  socket.on('endSeason', function (msg, ack) {
    const code = String((msg && msg.code) || socket.data.room || '').toUpperCase().slice(0, 4);
    const room = rooms.get(code);
    const isHost = room && room.season && ((msg && room.season.key === String(msg.key || '')) || room.hostId === socket.id);
    if (isHost) endSeason(room);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('nextRound', function () {
    const room = roomOfHost(socket);
    if (!room || !room.season || room.season.done || room.state !== 'seasonBreak' || room.hostAway) return;
    if (room.players.size < MIN_HUMANS) return;
    startRound(room);
  });

  // quick messages (ready-made): between sessions only, at most one every 2 seconds per player
  socket.on('msg', function (i) {
    const room = rooms.get(socket.data.room);
    if (!room || room.session || !Number.isInteger(i) || i < 0 || i >= F1.QUICK_LIST.length) return;
    const p = room.players.get(socket.id), now = Date.now();
    if (!p || now - (p.msgAt || 0) < 1900) return;
    p.msgAt = now;
    io.to(room.code).emit('msg', { id: socket.id, m: i });
  });
  // "Ready" tick in the lobby
  socket.on('ready', function (v) {
    const room = rooms.get(socket.data.room);
    if (!room || (room.state !== 'lobby' && room.state !== 'results')) return;
    const p = room.players.get(socket.id);
    if (!p || p.ready === (v === true)) return;
    p.ready = v === true;
    broadcastRoom(room);
  });

  socket.on('leaveRoom', function () { leaveRoom(socket); });

  // Find a room: the rooms on the server (at most four times a second per player)
  socket.on('listRooms', function (ack) {
    if (typeof ack !== 'function') return;
    const now = Date.now();
    if (now - (socket.data.listAt || 0) < 250) return ack({ ok: false });
    socket.data.listAt = now;
    ack({ ok: true, rooms: roomList() });
  });
  // the host opens the room to anyone (listed under Find a room) or makes it private again (the code only)
  socket.on('roomOpen', function (v) {
    const room = roomOfHost(socket);
    if (!room || room.open === (v === true)) return;
    room.open = v === true;
    broadcastRoom(room);
  });

  socket.on('pickDriver', function (driverId) {
    const room = rooms.get(socket.data.room);
    if (!room) return;
    const p = room.players.get(socket.id);
    if (!p || !F1.driver(driverId)) return;
    if (room.season) {
      // joined during the season and not raced yet: you can still change your car (to a free one)
      const se = room.season, e = p.eid ? se.entrants.find(function (x) { return x.eid === p.eid; }) : null;
      if (!e || room.carOf.has(socket.id) || driverTaken(se, driverId)) return;
      if (se.rounds.some(function (rd) { return rd.res.some(function (x) { return x.eid === e.eid; }); })) return;
      e.driverId = driverId; p.driverId = driverId;
      broadcastRoom(room); broadcastSeason(room);
      return;
    }
    if (room.state !== 'lobby' && room.state !== 'results') return;
    for (const other of room.players.values()) if (other.id !== p.id && other.driverId === driverId) return;
    p.driverId = driverId;
    broadcastRoom(room);
  });

  socket.on('settings', function (s) {
    const room = roomOfHost(socket);
    if (!room || !s || room.season || (room.state !== 'lobby' && room.state !== 'results')) return;
    const st = room.settings;
    if (s.mode === 'single' || s.mode === 'champ') st.mode = s.mode;
    if (Array.isArray(s.calendar)) {
      const cal = [];
      s.calendar.forEach(function (id) { if (F1.TRACK_DEFS[id] && cal.indexOf(id) < 0 && cal.length < MAX_ROUNDS) cal.push(id); });
      st.calendar = cal;
    }
    if (s.track && (F1.TRACK_DEFS[s.track] || s.track === 'random')) st.track = s.track;
    ['p1', 'p2', 'p3'].forEach(function (k) { if (s[k] !== undefined) st[k] = intIn(s[k], 0, 3, st[k]); });
    if (s.qualiLaps !== undefined) st.qualiLaps = intIn(s.qualiLaps, 0, 5, st.qualiLaps);
    if (s.reverseGrid !== undefined) st.reverseGrid = s.reverseGrid === true;
    if (s.raceLaps !== undefined) st.raceLaps = intIn(s.raceLaps, 1, MAX_RACE_LAPS, st.raceLaps);
    if (s.aiCount !== undefined) st.aiCount = intIn(s.aiCount, 0, GRID_SIZE - 1, st.aiCount);
    if (F1.isAILevel(s.aiLevel)) st.aiLevel = s.aiLevel;
    if (s.drafting !== undefined) st.drafting = s.drafting !== false;
    if (s.tyreWear !== undefined) st.tyreWear = s.tyreWear !== false;
    if (s.weather !== undefined) st.weather = s.weather !== false;
    if (s.teamPace !== undefined) st.teamPace = s.teamPace === true;
    if (s.damage !== undefined) st.damage = s.damage === true;
    broadcastRoom(room);
  });

  socket.on('start', function () {
    const room = roomOfHost(socket);
    if (!room || room.season || (room.state !== 'lobby' && room.state !== 'results')) return;
    if (room.players.size < MIN_HUMANS) return;
    // everyone in the room (the host too) has pressed Ready
    for (const p of room.players.values()) if (!p.ready) return;
    room.qualiOrder = null;
    room.weekendAI = null;
    room.lastResults = null;
    if (room.settings.mode === 'champ') {
      if (!room.settings.calendar || room.settings.calendar.length < 2) return;
      startSeason(room);
      return;
    }
    // the weekend: practice sessions the host picked, qualifying (if any), then the race
    const st = room.settings;
    room.surprise = st.track === 'random';
    if (room.surprise) {
      // "Surprise me": a random track (not the same one twice in a row), the same one all weekend
      const ids = Object.keys(F1.TRACK_DEFS).filter(function (id) { return id !== room.lastSurprise; });
      room.weekendTrack = room.lastSurprise = ids[Math.floor(Math.random() * ids.length)];
    } else room.weekendTrack = F1.TRACK_DEFS[st.track] ? st.track : 'monza';
    room.stages = ['p1', 'p2', 'p3'].filter(function (k) { return st[k] > 0; });
    if (st.qualiLaps > 0) room.stages.push('quali');
    room.stages.push('race');
    room.stageIdx = 0;
    weekendPace(room, st.teamPace === true);
    startSession(room, room.stages[0]);
  });

  // the host ends practice or qualifying early for everyone
  socket.on('endSession', function () {
    const room = roomOfHost(socket);
    if (!room || !room.session) return;
    const S = room.session;
    if ((S.type === 'practice' || S.type === 'quali') && S.phase !== 'done') {
      S.finish();
      S.drainEvents();
      onSessionEnd(room);
    }
  });

  socket.on('backToLobby', function () {
    const room = roomOfHost(socket);
    if (!room || room.session) return;
    if (room.season) {
      if (!room.season.done) return;
      endSeason(room);                // the season is over: back to the lobby for the next one
      return;
    }
    if (room.timer) { clearTimeout(room.timer); room.timer = null; }
    room.state = 'lobby';
    room.lastResults = null;
    room.players.forEach(function (q) { q.ready = false; });
    broadcastRoom(room);
  });

  // driving input: [seq, throttle, brake, steer * 1000, flags (1 = DRS, 2 = reset, 4 = out of the garage), tyre pick (0 none, 1-5 = S M H I W)]
  socket.on('i', function (a) {
    const room = rooms.get(socket.data.room);
    if (!room || !room.session || !Array.isArray(a)) return;
    const carId = room.carOf.get(socket.id);
    if (carId === undefined) return;
    const tp = intIn(a[5], 0, 5, 0);
    if (tp !== (room.tyrePick.get(carId) || 0)) {      // a new tyre pick (grid: starting tyres; else the next set)
      room.tyrePick.set(carId, tp);
      room.session.setTyreChoice(carId, tp ? F1.TYRE_KEYS[tp - 1] : null);
    }
    const now = Date.now();
    if (now - socket.data.inputWindow > 1000) { socket.data.inputWindow = now; socket.data.inputCount = 0; }
    if (++socket.data.inputCount > 150) return;
    const seq = Number(a[0]) | 0;
    if (seq <= (room.lastSeq.get(carId) || 0)) return;
    room.lastSeq.set(carId, seq);
    const q = room.inputQ.get(carId);
    if (!q) return;
    q.push({
      seq: seq,
      throttle: F1.clamp(Number(a[1]) || 0, 0, 1),
      brake: F1.clamp(Number(a[2]) || 0, 0, 1),
      steer: F1.clamp((Number(a[3]) || 0) / 1000, -1.8, 1.8),
      drs: !!((a[4] | 0) & 1),
      reset: !!((a[4] | 0) & 2),
      garageOut: !!((a[4] | 0) & 4)        // the garage's "Go back out" button
    });
    if (q.length > 30) q.splice(0, q.length - 30);
  });

  // ping check; the game also reports its own ping and its worst delay spike, shown to the others in the room
  socket.on('lat', function (a, b) {
    const cb = typeof a === 'function' ? a : b;
    if (a && typeof a === 'object') {
      const room = rooms.get(socket.data.room), p = room && room.players.get(socket.id);
      if (p) p.net = { p: intIn(a.p, 0, 9999, 0), j: intIn(a.j, 0, 9999, 0) };
    }
    if (typeof cb === 'function') cb(Date.now());
  });

  socket.on('disconnect', function (reason) { if (!holdPlayer(socket, reason)) leaveRoom(socket); });

  // version 21: back after a dropped connection (within 30 s): the same car (see holdPlayer)
  socket.on('rejoinRoom', function (msg, ack) {
    if (typeof ack !== 'function' || !msg || typeof msg !== 'object') return;
    const code = String(msg.code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    const room = rooms.get(code), token = cleanToken(msg.token);
    if (!room || !token || !rejoinHeld(socket, room, token)) return ack({ ok: false });
    ack({ ok: true, code: room.code });
  });
});

// Fixed-rate simulation loop (60 Hz) for every active room.
const TICK_MS = 1000 / 60;
let lastTime = performance.now();
let acc = 0;
setInterval(function () {
  const now = performance.now();
  acc += now - lastTime;
  lastTime = now;
  if (acc > 200) acc = 200;
  while (acc >= TICK_MS) {
    acc -= TICK_MS;
    rooms.forEach(function (room) {
      try { tickRoom(room); } catch (err) { console.error('Room ' + room.code + ' error:', err); }
    });
  }
}, 4);

server.listen(PORT, function () {
  console.log('Top-Down GP (version ' + F1.VERSION + ', build ' + assets.build + ') running on port ' + PORT);
  console.log('Files: ' + assets.files + ', ' + assets.rawKB + ' KB');
  console.log('Open http://localhost:' + PORT + ' in your browser');
  // (version 28: the slower jobs once the server is answering - the first calls after waking up go through first)
  setTimeout(function () { assets.compress(function (kb) { console.log('Files compressed: ' + kb + ' KB'); }); setTimeout(buildTracks, 200); }, 1500);
});
