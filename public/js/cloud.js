/* Version 20: cloud save. Signed in with Google, your progress is kept on the game's server too, with your account, and
   comes back on any device you sign in on: your best laps (with their ghosts), your time trial laps, achievements,
   career statistics and race starts. (Daily challenge results already go with your account since version 17.)
   Signed out, nothing changes.
   Two devices: the better of the two is kept - the quicker best lap on each track (and the ghost of the quicker lap),
   the 10 quickest time trial laps, the earliest date of each achievement. Career numbers and race starts are kept for
   each device on its own and added together where they are shown, so nothing counts twice.
   When: as the game opens (signed in), right after signing in, after each session, and when the page is put away.
   The merging is done here; the server only keeps the parts (accounts.js, /api/save).
   Version 22: the laps put aside by the stricter track limits check (backup.js Check22) are listed (rej: { track:
   [lap times in ms] }); the list goes with the save, and a lap on it never comes back from another device: any copy of
   it here is put aside too, and it comes off the time trial leaderboards.
   Version 27: everything that is yours goes with your account too - Career mode, the championship in progress, the
   online season you host and a friend's season you race in (each kept whole), and your settings (all but graphics,
   sound volumes and the full-screen and turn-your-phone notices, which stay on each device). Of two copies of a whole
   part, the one that changed since this device last agreed with the server wins (cloudSent keeps a fingerprint of the
   copy agreed). Changed on both sides, or never agreed (a device signing in for the first time): two copies of the same
   career or championship - the one further on; two different ones - the one with no races gives way, and if both have
   races you choose which to keep (asked once, on the menu); the online seasons - the one played last. Gone on one side
   (a career started over, a season over) counts as a change: "null" is sent. Settings: each one the more recent change.
   A browser holds one player's progress (owner): the first account signed in on it takes what is already here (as
   before). If another account signs in, the progress here is set aside in this browser (IndexedDB) and the new
   player's comes from the server; it comes back when the first player signs in again. Your best time trial lap on
   every track goes to the leaderboards as the game opens and when you sign in. */
(function () {
  'use strict';
  const F1 = window.F1;
  const LS = window.localStorage;
  const DEV = 'topdowngp.device';            // this device's own name for its career (random)
  const OTHER = 'topdowngp.cloud';           // the other devices' careers and race starts, as the server last had them
  const SENT = 'topdowngp.cloudSent';        // what this device last saw on the server (a fingerprint of each part)
  const REJ = 'topdowngp.rejected';          // (version 22) the laps put aside by the stricter track limits check
  const OWNER = 'topdowngp.owner';           // (version 27) { code, name }: whose progress this browser holds
  const TTUP = 'topdowngp.ttUp';             // (version 27) { who, laps: { track: ms } }: best time trial laps sent to the boards
  const SWITCHED = 'topdowngp.switched';     // (version 27) another player's progress was set aside at the last sign-in: said once
  const ASIDE = 'topdowngp.asideOf.';        // (version 27) progress set aside, where there is no IndexedDB (without ghosts)
  const get = function (k) { try { return LS.getItem(k); } catch (e) { return null; } };
  const put = function (k, v) { try { if (v === null) LS.removeItem(k); else LS.setItem(k, v); return true; } catch (e) { return false; } };
  const parse = function (s) { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  /* A short fingerprint of a text (to see what changed). */
  function print(s) {
    s = String(s || '');
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + '.' + s.length;
  }
  function device() {
    let d = get(DEV);
    if (!/^[a-z0-9]{12}$/.test(d || '')) {
      const c = 'abcdefghijkmnpqrstuvwxyz23456789';
      d = '';
      for (let i = 0; i < 12; i++) d += c[Math.floor(Math.random() * c.length)];
      put(DEV, d);
    }
    return d;
  }
  function newId() {
    const c = 'abcdefghijkmnpqrstuvwxyz23456789';
    let d = '';
    for (let i = 0; i < 10; i++) d += c[Math.floor(Math.random() * c.length)];
    return d;
  }

  // ---- the better of two copies
  function mergePB(a, b) {
    const out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach(function (id) {
      const x = b[id];
      if (!F1.TRACK_DEFS[id] || !x || !(x.t > 0)) return;
      if (!out[id] || !(out[id].t > 0) || x.t < out[id].t) out[id] = x;
    });
    return out;
  }
  function mergeTT(a, b) {
    const out = {};
    Object.keys(Object.assign({}, a || {}, b || {})).forEach(function (id) {
      if (!F1.TRACK_DEFS[id]) return;
      const seen = {}, all = [];
      [].concat(Array.isArray((a || {})[id]) ? a[id] : [], Array.isArray((b || {})[id]) ? b[id] : []).forEach(function (x) {
        if (!x || !(x.t > 0)) return;
        const k = x.t + '|' + (x.at || 0) + '|' + (x.d || '');
        if (seen[k]) return;
        seen[k] = true; all.push({ t: Number(x.t), d: x.d || null, at: Number(x.at) || 0 });
      });
      all.sort(function (p, q) { return p.t - q.t; });
      if (all.length) out[id] = all.slice(0, 10);
    });
    return out;
  }
  function mergeAch(a, b) {
    const out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach(function (id) {
      const t = Number(b[id]);
      if (t > 0 && (!(out[id] > 0) || t < out[id])) out[id] = t;
    });
    return out;
  }
  /* The same contents (whatever order the names are in). */
  function canon(x) {
    if (Array.isArray(x)) return '[' + x.map(canon).join(',') + ']';
    if (x && typeof x === 'object') return '{' + Object.keys(x).sort().map(function (k) { return JSON.stringify(k) + ':' + canon(x[k]); }).join(',') + '}';
    return JSON.stringify(x === undefined ? null : x);
  }
  const same = function (x, y) { return canon(x) === canon(y); };
  // version 22: the laps put aside (rej), both copies together; is the lap of t seconds on a track one of them?
  function mergeRej(a, b) {
    const out = {};
    [a, b].forEach(function (o) {
      Object.keys(o || {}).forEach(function (id) {
        if (!F1.TRACK_DEFS[id] || !Array.isArray(o[id])) return;
        o[id].forEach(function (ms) {
          if (!(Number.isInteger(ms) && ms > 0)) return;
          const l = out[id] || (out[id] = []);
          if (l.indexOf(ms) < 0) l.push(ms);
        });
      });
    });
    Object.keys(out).forEach(function (id) { out[id].sort(function (p, q) { return p - q; }); if (out[id].length > 50) out[id] = out[id].slice(-50); });
    return out;
  }
  const isRej = function (rej, id, t) { return !!(rej[id] && t > 0 && rej[id].indexOf(Math.round(t * 1000)) >= 0); };
  function dropRej(o, rej, list) {
    const out = {};
    Object.keys(o || {}).forEach(function (id) {
      if (!list) { if (!(o[id] && isRej(rej, id, o[id].t))) out[id] = o[id]; return; }
      if (!Array.isArray(o[id])) return;
      const l = o[id].filter(function (x) { return !(x && isRej(rej, id, x.t)); });
      if (l.length) out[id] = l;
    });
    return out;
  }

  // ---- version 27: the parts kept whole
  /* race: a career or a championship (compared by the races done); time: an online season (the one played last). */
  const WHOLE = [
    { k: 'cmode', ls: 'topdowngp.cmode', kind: 'race' },
    { k: 'champ', ls: 'topdowngp.champ', kind: 'race' },
    { k: 'oseason', ls: 'topdowngp.onlineSeason', kind: 'time' },
    { k: 'jseason', ls: 'topdowngp.joinedSeason', kind: 'time' }
  ];
  // (only a copy the game can use: anything else is left alone)
  const VALID = {
    cmode: function (o) { return o.v === 1 && !!o.c && Array.isArray(o.c.calendar) && !!F1.team(o.team); },
    champ: function (o) { return o.v === 1 && Array.isArray(o.calendar) && Array.isArray(o.rounds); },
    oseason: function (o) { return !!(o.code && o.key && o.season && Array.isArray(o.season.calendar)); },
    jseason: function (o) { return /^[A-Z0-9]{4}$/.test(o.code || ''); }
  };
  /* The races done in a career (every season) or a championship. */
  function racesOf(k, o) {
    if (!o) return 0;
    if (k === 'cmode') return (Array.isArray(o.hist) ? o.hist.length : 0) * (Number(o.rounds) || 0) + (o.c && Array.isArray(o.c.rounds) ? o.c.rounds.length : 0);
    return Array.isArray(o.rounds) ? o.rounds.length : 0;
  }
  /* This device's copy as text ("null": none). A career or championship without an id gets one now (a copy of it on
     another device is the same one; one started anywhere else is not). */
  function ownCopy(p) {
    const raw = get(p.ls), o = raw ? parse(raw) : null;
    if (!o || !VALID[p.k](o)) return 'null';
    if (p.kind === 'race' && !o.id) { o.id = newId(); const t = JSON.stringify(o); return put(p.ls, t) ? t : raw; }
    return raw;
  }
  /* Two different copies, both changed since they last agreed (or never agreed): 'take' the server's, 'give' this
     device's, or 'ask' which. */
  function pick(p, L, C) {
    const lo = L === 'null' ? null : parse(L), co = C === 'null' ? null : parse(C);
    if (!lo) return 'take';
    if (!co) return 'give';
    if (p.kind === 'time') return (Number(co.at) || 0) > (Number(lo.at) || 0) ? 'take' : 'give';
    const rl = racesOf(p.k, lo), rc = racesOf(p.k, co);
    if (lo.id && lo.id === co.id) {                 // the same career or championship: the copy further on
      if (rl !== rc) return rc > rl ? 'take' : 'give';
      return (Number(co.at) || 0) >= (Number(lo.at) || 0) ? 'take' : 'give';
    }
    if (!rl) return 'take';                         // two different ones: the one with no races gives way
    if (!rc) return 'give';
    return 'ask';
  }

  // ---- version 27: one player's progress in this browser at a time
  /* What in this browser is one player's own: set aside when another account signs in. */
  const MINE = ['topdowngp.pb', 'topdowngp.tt', 'topdowngp.ach', 'topdowngp.achSeen', 'topdowngp.rejected', 'topdowngp.aside',
    'topdowngp.career', 'topdowngp.careerSeen', 'topdowngp.starts', 'topdowngp.cmode', 'topdowngp.champ', 'topdowngp.onlineSeason',
    'topdowngp.joinedSeason', 'topdowngp.daily', 'topdowngp.last', 'topdowngp.paceLast'];
  const mine = function (k) { return MINE.indexOf(k) >= 0 || k.indexOf('topdowngp.ghost.') === 0; };
  // (IndexedDB: room for the ghosts too; one record for each player set aside, by their account code)
  function db() {
    return new Promise(function (ok, fail) {
      let r;
      try { r = window.indexedDB.open('topdowngp', 1); } catch (e) { fail(e); return; }
      r.onupgradeneeded = function () { try { r.result.createObjectStore('aside', { keyPath: 'code' }); } catch (e) { /* ignore */ } };
      r.onsuccess = function () { ok(r.result); };
      r.onerror = function () { fail(r.error || new Error('no database')); };
      r.onblocked = function () { fail(new Error('database busy')); };
    });
  }
  function dbDo(write, fn) {
    return db().then(function (d) {
      return new Promise(function (ok, fail) {
        let req = null;
        try {
          const tx = d.transaction('aside', write ? 'readwrite' : 'readonly');
          req = fn(tx.objectStore('aside'));
          tx.oncomplete = function () { d.close(); ok(req ? req.result : null); };
          tx.onerror = tx.onabort = function () { d.close(); fail(tx.error || new Error('not kept')); };
        } catch (e) { d.close(); fail(e); }
      });
    });
  }
  function asidePut(rec) {
    return dbDo(true, function (st) { return st.put(rec); }).then(function () { return true; }, function () {
      // (no IndexedDB here: this browser's storage, without the ghosts - they are in the player's account)
      const small = { code: rec.code, name: rec.name, at: rec.at, keys: {}, settings: rec.settings };
      Object.keys(rec.keys).forEach(function (k) { if (k.indexOf('topdowngp.ghost.') !== 0) small.keys[k] = rec.keys[k]; });
      return put(ASIDE + rec.code, JSON.stringify(small));
    });
  }
  function asideTake(code) {
    const fromLS = function () { const o = parse(get(ASIDE + code)); if (o) put(ASIDE + code, null); return o && o.keys ? o : null; };
    return dbDo(true, function (st) { const g = st.get(code); st.delete(code); return g; }).then(function (rec) {
      const o = fromLS();
      return rec && rec.keys ? rec : o;
    }, fromLS);
  }
  /* Another account (me) signs in where old's progress is: old's is set aside, and me's own comes back if it was set
     aside here before (the rest comes from the server at the next sync). */
  function switchTo(old, me) {
    const keys = [], bag = {}, S = window.Settings;
    for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && mine(k)) keys.push(k); }
    keys.forEach(function (k) { bag[k] = get(k); });
    const set = S && S.synced ? { s: S.synced(), t: Object.assign({}, S.data.sat || {}) } : null;
    return asidePut({ code: old.code, name: old.name || '', at: Date.now(), keys: bag, settings: set }).then(function (kept) {
      return asideTake(me.code).then(function (back) {
        keys.forEach(function (k) { put(k, null); });
        if (back) Object.keys(back.keys).forEach(function (k) { if (mine(k) && typeof back.keys[k] === 'string') put(k, back.keys[k]); });
        if (S && S.reset) S.reset(back && back.settings && back.settings.s ? back.settings : null);
        put(SENT, null); put(OTHER, null); put(TTUP, null);
        put(SWITCHED, JSON.stringify({ from: old.name || '', to: me.name || '', kept: !!kept, back: !!back }));
        return put(OWNER, JSON.stringify({ code: me.code, name: me.name || '' }));
      });
    });
  }

  const Cloud = {
    busy: null, again: false, lastAt: 0, error: null,
    pending: [],                  // (version 27) [{ k, L, C }]: two careers or championships - which to keep (asked on the menu)
    force: {},                    // (version 27) { part: 'take' | 'give' }: the player's answer, used at the next sync
    newSettings: false,           // (version 27) settings came from the account at the last sync
    inUse: function () { return false; },   // (version 27, main.js) a part being played now is not replaced under it
    device: device,
    /* The other devices' careers or race starts (for Career.total and Starts.total). */
    others: function (what) {
      const o = parse(get(OTHER)), m = o && o[what];
      return m && typeof m === 'object' ? Object.keys(m).map(function (k) { return m[k]; }).filter(function (x) { return x && typeof x === 'object'; }) : [];
    },
    on: function () { return !!(window.Account && window.Account.signedIn && window.Account.signedIn()); },
    /* (version 27) this browser's progress is the signed-in player's (owner) - only then is it merged */
    mine: function () {
      const A = window.Account, o = parse(get(OWNER));
      return !!(A && A.me && A.me.code && o && o.code === A.me.code);
    },
    /* (version 27) Signed in as me = { code, name }: the first account signed in here takes the progress already here;
       another one's progress is set aside first (switchTo). Resolves true when it was switched (account.js then
       reloads the page, so everything starts again from the new player's progress). */
    claim: function (me) {
      if (!me || !me.code) return Promise.resolve(false);
      const o = parse(get(OWNER));
      if (!o || !o.code || o.code === me.code) {
        put(OWNER, JSON.stringify({ code: me.code, name: me.name || '' }));
        return Promise.resolve(false);
      }
      return switchTo(o, me).then(function (ok) { return !!ok; }, function () { return false; });
    },
    /* (version 27) the account is deleted: the progress here belongs to no account (the next one signed in takes it) */
    disown: function () { put(OWNER, null); put(TTUP, null); },
    /* (version 27) said once after a switch: { from, to, kept, back } */
    switched: function () { const o = parse(get(SWITCHED)); if (o) put(SWITCHED, null); return o; },
    /* (version 27) the answer to "which career do you want to keep?": 'here' or 'account' */
    choose: function (k, which) {
      this.force[k] = which === 'here' ? 'give' : 'take';
      this.pending = this.pending.filter(function (x) { return x.k !== k; });
      return this.sync('choice');
    },
    /* Fetch, merge, save here, send back what the server does not have yet. */
    sync: function (why) {
      if (!this.on() || !this.mine()) return Promise.resolve(false);
      if (this.busy) { this.again = true; return this.busy; }
      const self = this, A = window.Account;
      this.busy = A.api('GET', '/save').then(function (j) {
        const cloud = j && j.keys && typeof j.keys === 'object' ? j.keys : {}, gt = j && j.ghosts && typeof j.ghosts === 'object' ? j.ghosts : {};
        // ghosts: only the quicker ones are fetched (the server says each one's lap time), never a lap put aside
        const rej = mergeRej(parse(get(REJ)), parse(cloud.rej));
        const want = Object.keys(gt).filter(function (id) {
          const g = parse(get('topdowngp.ghost.' + id));
          return F1.TRACK_DEFS[id] && gt[id] > 0 && !isRej(rej, id, gt[id]) && !(g && g.t > 0 && g.t <= gt[id]);
        });
        const fetch = want.length ? A.api('GET', '/save?ghost=' + want.join(',')) : Promise.resolve({ keys: {} });
        return fetch.then(function (g) { Object.assign(cloud, (g && g.keys) || {}); return self.merge(cloud, gt, why); });
      }).then(function (up) {
        if (!Object.keys(up).length) return null;
        return A.api('POST', '/save', { keys: up }).then(function () {
          const sent = parse(get(SENT)) || {};
          Object.keys(up).forEach(function (k) { sent[k] = print(up[k]); });
          put(SENT, JSON.stringify(sent));
        });
      }).then(function () {
        // version 22: the laps put aside come off the time trial leaderboards (once a visit, and again if the list
        // grows); your next best time trial lap on those tracks goes up instead
        const rej = parse(get(REJ)) || {}, fp = A.token + '|' + print(JSON.stringify(rej));
        if (!Object.keys(rej).length || self.offSent === fp) return null;
        return A.api('POST', '/tt/withdraw', { laps: rej }).then(function (w) {
          self.offSent = fp;
          ((w && w.tracks) || []).forEach(function (id) {
            const b = window.TTBoard && F1.TRACK_DEFS[id] ? window.TTBoard.list(id)[0] : null;
            if (b && A.ttLap) A.ttLap(id, b.t, F1.seatOf(b.d));
          });
        }, function () { /* (tried again with the next save) */ });
      }).then(function () {
        // version 27: your best time trial lap on every track, onto the boards (as the game opens and as you sign in)
        if (why === 'start' || why === 'signin') return self.sendTT();
        return null;
      }).then(function () {
        self.lastAt = Date.now(); self.error = null;
        if (A.hooks.cloud) A.hooks.cloud();
        return true;
      }, function (e) {
        self.error = e && e.message ? e.message : 'not saved';
        return false;
      }).then(function (ok) {
        self.busy = null;
        // (version 27: what came in is shown - the home screen, the settings - and two careers are asked about)
        if (self.newSettings) { self.newSettings = false; if (A.hooks.settings) A.hooks.settings(); }
        if (self.brought) { self.brought = 0; if (A.hooks.progress) A.hooks.progress(); }
        if (self.pending.length && A.hooks.choose) A.hooks.choose();
        if (self.again) { self.again = false; return self.sync('again'); }
        return ok;
      });
      return this.busy;
    },
    /* (version 27) your best time trial lap on each track, to the leaderboards - the ones not sent yet, or quicker */
    sendTT: function () {
      const A = window.Account, who = A && A.me && A.me.code;
      if (!who || !window.TTBoard) return Promise.resolve();
      const was = parse(get(TTUP)), sent = was && was.who === who && was.laps && typeof was.laps === 'object' ? was.laps : {};
      const rej = parse(get(REJ)) || {}, laps = {};
      let n = 0;
      Object.keys(F1.TRACK_DEFS).forEach(function (id) {
        const b = window.TTBoard.list(id)[0];
        if (!b || !(b.t > 0) || isRej(rej, id, b.t) || !F1.ttPlausible(id, b.t)) return;
        if (sent[id] && sent[id] <= Math.round(b.t * 1000)) return;
        laps[id] = { t: b.t, d: F1.seatOf(b.d) }; n++;
      });
      if (!n) return Promise.resolve();
      return A.api('POST', '/tt/all', { laps: laps }).then(function () {
        Object.keys(laps).forEach(function (id) { sent[id] = Math.round(laps[id].t * 1000); });
        put(TTUP, JSON.stringify({ who: who, laps: sent }));
      }, function () { /* (tried again next time) */ });
    },
    /* The server's copy (cloud: { part: text }) and this device's: the better of the two here; what to send back. */
    merge: function (cloud, gt, why) {
      const self = this, up = {}, dev = device(), sent = parse(get(SENT)) || {};
      let brought = 0;
      // version 22: the laps put aside on any device - a copy of one here is put aside too (backup.js), and none comes
      // back from the server
      const rejL = parse(get(REJ)) || {}, rejC = parse(cloud.rej) || {}, rej = mergeRej(rejL, rejC);
      if (!same(rej, mergeRej(rejL, {}))) put(REJ, JSON.stringify(rej));
      // (only the laps on the list that are here: each track's ghost read once)
      if (window.LapCheck22) {
        const pbH = parse(get('topdowngp.pb')) || {}, ttH = parse(get('topdowngp.tt')) || {};
        Object.keys(rej).forEach(function (id) {
          const g = parse(get('topdowngp.ghost.' + id)), here = [];
          [g, pbH[id]].concat(Array.isArray(ttH[id]) ? ttH[id] : []).forEach(function (x) {
            if (x && x.t > 0 && isRej(rej, id, x.t)) { const ms = Math.round(x.t * 1000); if (here.indexOf(ms) < 0) here.push(ms); }
          });
          here.forEach(function (ms) { if (window.LapCheck22.putAside(id, ms)) brought++; });
        });
      }
      if (!same(rej, mergeRej(rejC, {}))) up.rej = JSON.stringify(rej);
      // best laps: the quicker on each track
      const pbL = parse(get('topdowngp.pb')) || {}, pbCraw = parse(cloud.pb) || {}, pbC = dropRej(pbCraw, rej);
      const pb = mergePB(pbL, pbC);
      // (version 24: the tracks where a lap came in from another device - checked below)
      const inc = {};
      Object.keys(pb).forEach(function (id) { if (pb[id] && (!pbL[id] || pb[id].t !== pbL[id].t)) inc[id] = 1; });
      if (!same(pb, pbL)) { put('topdowngp.pb', JSON.stringify(pb)); brought++; if (window.PB) window.PB.load(); }
      if (!same(pb, pbCraw)) up.pb = JSON.stringify(pb);
      // ghosts: the quicker lap on each track (gt: the lap time of each ghost on the server)
      Object.keys(F1.TRACK_DEFS).forEach(function (id) {
        const k = 'topdowngp.ghost.' + id, ck = 'ghost.' + id;
        const gL = parse(get(k)), gC = parse(cloud[ck]), tC = gt[id] > 0 && !isRej(rej, id, gt[id]) ? gt[id] : null;
        const okL = gL && gL.t > 0 && Array.isArray(gL.p), okC = gC && gC.t > 0 && Array.isArray(gC.p) && !isRej(rej, id, gC.t);
        if (okC && (!okL || gC.t < gL.t)) { if (put(k, cloud[ck])) { brought++; inc[id] = 1; } }
        else if (okL && (tC === null || gL.t < tC)) up[ck] = get(k);      // (and in place of a lap put aside)
      });
      // time trial: the 10 quickest laps on each track
      const ttL = parse(get('topdowngp.tt')) || {}, ttCraw = parse(cloud.tt) || {}, ttC = dropRej(ttCraw, rej, true);
      const tt = mergeTT(ttL, ttC);
      Object.keys(tt).forEach(function (id) { if (!same(tt[id], ttL[id] || [])) inc[id] = 1; });
      if (!same(tt, mergeTT(ttL, {}))) { put('topdowngp.tt', JSON.stringify(tt)); brought++; if (window.TTBoard) window.TTBoard.data = null; }
      if (!same(tt, mergeTT(ttCraw, {}))) up.tt = JSON.stringify(tt);
      // achievements: the earliest date of each
      const aL = parse(get('topdowngp.ach')) || {}, aC = parse(cloud.ach) || {};
      const ach = mergeAch(aL, aC);
      if (!same(ach, aL)) { put('topdowngp.ach', JSON.stringify(ach)); brought++; }
      if (!same(ach, aC)) up.ach = JSON.stringify(ach);
      // career and race starts: this device's own go up; the other devices' are kept here to add to it where shown
      const other = { career: {}, starts: {}, at: Date.now() };
      Object.keys(cloud).forEach(function (k) {
        const m = /^(career|starts)@([a-z0-9]{12})$/.exec(k);
        if (!m || m[2] === dev) return;
        const o = parse(cloud[k]);
        if (o) other[m[1]][m[2]] = o;
      });
      const was = parse(get(OTHER)) || {};
      if (!same(was.career || {}, other.career) || !same(was.starts || {}, other.starts)) brought++;
      put(OTHER, JSON.stringify(other));
      [['career', 'topdowngp.career'], ['starts', 'topdowngp.starts']].forEach(function (p) {
        const v = get(p[1]), ck = p[0] + '@' + dev;
        // (version 27: none here, but the server has this device's own - after your progress was set aside in this
        //  browser while another player used it, say - it comes back)
        if (!v && typeof cloud[ck] === 'string' && parse(cloud[ck])) { put(p[1], cloud[ck]); brought++; return; }
        if (v && parse(v) && (cloud[ck] !== v)) up[ck] = v;
      });
      // version 27: Career mode, the championship, the online seasons - each kept whole (see the top)
      const agreed = {}, ask = [];
      WHOLE.forEach(function (p) {
        const L = ownCopy(p), base = sent[p.k];
        let C = typeof cloud[p.k] === 'string' ? cloud[p.k] : undefined;
        if (C !== undefined && C !== 'null') { const co = parse(C); if (!co || !VALID[p.k](co)) C = undefined; }
        let act;
        if (C === undefined) act = L === 'null' ? 'none' : 'give';
        else if (C === L) act = 'same';
        else if (self.force[p.k]) act = self.force[p.k];
        else if (base !== undefined && print(L) === base) act = 'take';
        else if (base !== undefined && print(C) === base) act = 'give';
        else act = pick(p, L, C);
        if (act === 'take' && self.inUse(p.k)) act = 'wait';        // (being played now: at the next sync)
        if (act === 'take') { if (put(p.ls, C === 'null' ? null : C)) { agreed[p.k] = C; brought++; } }
        else if (act === 'give') up[p.k] = L;
        else if (act === 'same') agreed[p.k] = L;
        else if (act === 'ask') ask.push({ k: p.k, L: L, C: C });
        if (act === 'take' || act === 'give') delete self.force[p.k];
      });
      self.pending = ask;
      // version 27: settings - each one the more recent change of the two (the device's own stay as they are)
      const S = window.Settings;
      if (S && S.synced && S.take) {
        const ls = S.synced(), lt = S.data.sat || {}, cs = parse(cloud.settings);
        const cOk = !!(cs && cs.s && typeof cs.s === 'object' && cs.t && typeof cs.t === 'object');
        const pickS = { s: {}, t: {} };
        let take = false;
        if (cOk) {
          Object.keys(cs.s).forEach(function (k) {
            const a = Number(lt[k]) || 0, b = Number(cs.t[k]) || 0;
            if (cs.s[k] === undefined || JSON.stringify(cs.s[k]) === JSON.stringify(ls[k])) return;
            // (changed as recently here as there - never, say, or long ago: the account's, so the devices agree)
            if (b >= a) { pickS.s[k] = cs.s[k]; pickS.t[k] = b; take = true; }
          });
        }
        if (take) { S.take(pickS); self.newSettings = true; brought++; }
        const s2 = S.synced(), t2 = {};
        Object.keys(s2).forEach(function (k) { t2[k] = Number((S.data.sat || {})[k]) || 0; });
        const txt = canon({ s: s2, t: t2 });
        if (cloud.settings !== txt) up.settings = txt;
      }
      // version 24: laps that came in from another device get the same check as your own (backup.js Check24) - only
      // checked laps stay; one put aside here goes on the list, and the next sync takes it off the server and the
      // leaderboards. (Version 27: and the slipstream check, Check27.)
      let n = 0;
      [window.LapCheck24, window.LapCheck27].forEach(function (chk) {
        if (!chk || !chk.done()) return;
        Object.keys(inc).forEach(function (id) {
          if (!F1.TRACK_DEFS[id]) return;
          try { const r = chk.track(id); n += r.out + r.rebuilt; } catch (e) { /* (a broken entry: left as it is) */ }
        });
      });
      if (n) { self.again = true; if (window.PB) window.PB.load(); if (window.TTBoard) window.TTBoard.data = null; }
      // (parts already sent unchanged since: not again)
      Object.keys(up).forEach(function (k) { if (sent[k] === print(up[k]) && cloud[k] === up[k]) delete up[k]; });
      // (version 27: the copies of the whole parts both sides now have)
      if (Object.keys(agreed).length) {
        const s3 = parse(get(SENT)) || {};
        Object.keys(agreed).forEach(function (k) { s3[k] = print(agreed[k]); });
        put(SENT, JSON.stringify(s3));
      }
      if (brought) {
        self.brought = (self.brought || 0) + brought;
        if (window.Ach) window.Ach.refresh();
        // the first time this device gets progress from another one: say so
        if (why === 'signin' || why === 'start') {
          const fromOther = Object.keys(cloud).some(function (k) { return /^(career|starts)@/.test(k) && k.indexOf('@' + dev) < 0; });
          if (fromOther && window.Account && window.Account.hooks.toast && !get('topdowngp.cloudHello')) {
            put('topdowngp.cloudHello', '1');
            window.Account.hooks.toast('Your progress from your other devices is here');
          }
        }
      }
      return up;
    }
  };
  // (the page put away or closed: what changed goes up)
  document.addEventListener('visibilitychange', function () { if (document.hidden && Cloud.on()) Cloud.sync('hidden'); });
  window.Cloud = Cloud;
})();
