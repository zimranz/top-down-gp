/* Version 20: cloud save. Signed in with Google, your progress is kept on the game's server too, with your account, and
   comes back on any device you sign in on: your best laps (with their ghosts), your time trial laps, achievements,
   career statistics and race starts. (Daily challenge results already go with your account since version 17.)
   Settings, a championship in progress and the sign-in itself stay on each device. Signed out, nothing changes.
   Two devices: the better of the two is kept - the quicker best lap on each track (and the ghost of the quicker lap),
   the 10 quickest time trial laps, the earliest date of each achievement. Career numbers and race starts are kept for
   each device on its own and added together where they are shown, so nothing counts twice.
   When: as the game opens (signed in), right after signing in, after each session, and when the page is put away.
   The merging is done here; the server only keeps the parts (accounts.js, /api/save).
   Version 22: the laps put aside by the stricter track limits check (backup.js Check22) are listed (rej: { track:
   [lap times in ms] }); the list goes with the save, and a lap on it never comes back from another device: any copy of
   it here is put aside too, and it comes off the time trial leaderboards. */
(function () {
  'use strict';
  const F1 = window.F1;
  const LS = window.localStorage;
  const DEV = 'topdowngp.device';            // this device's own name for its career (random)
  const OTHER = 'topdowngp.cloud';           // the other devices' careers and race starts, as the server last had them
  const SENT = 'topdowngp.cloudSent';        // what this device last saw on the server (a fingerprint of each part)
  const REJ = 'topdowngp.rejected';          // (version 22) the laps put aside by the stricter track limits check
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

  const Cloud = {
    busy: null, again: false, lastAt: 0, error: null,
    device: device,
    /* The other devices' careers or race starts (for Career.total and Starts.total). */
    others: function (what) {
      const o = parse(get(OTHER)), m = o && o[what];
      return m && typeof m === 'object' ? Object.keys(m).map(function (k) { return m[k]; }).filter(function (x) { return x && typeof x === 'object'; }) : [];
    },
    on: function () { return !!(window.Account && window.Account.signedIn && window.Account.signedIn()); },
    /* Fetch, merge, save here, send back what the server does not have yet. */
    sync: function (why) {
      if (!this.on()) return Promise.resolve(false);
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
        self.lastAt = Date.now(); self.error = null;
        if (A.hooks.cloud) A.hooks.cloud();
        return true;
      }, function (e) {
        self.error = e && e.message ? e.message : 'not saved';
        return false;
      }).then(function (ok) {
        self.busy = null;
        if (self.again) { self.again = false; return self.sync('again'); }
        return ok;
      });
      return this.busy;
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
        if (v && parse(v) && (cloud[ck] !== v)) up[ck] = v;
      });
      // version 24: laps that came in from another device get the same check as your own (backup.js Check24) - only
      // checked laps stay; one put aside here goes on the list, and the next sync takes it off the server and the
      // leaderboards
      if (window.LapCheck24 && window.LapCheck24.done()) {
        let n = 0;
        Object.keys(inc).forEach(function (id) {
          if (!F1.TRACK_DEFS[id]) return;
          try { const r = window.LapCheck24.track(id); n += r.out + r.rebuilt; } catch (e) { /* (a broken entry: left as it is) */ }
        });
        if (n) { self.again = true; if (window.PB) window.PB.load(); if (window.TTBoard) window.TTBoard.data = null; }
      }
      // (parts already sent unchanged since: not again)
      Object.keys(up).forEach(function (k) { if (sent[k] === print(up[k]) && cloud[k] === up[k]) delete up[k]; });
      if (brought) {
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
