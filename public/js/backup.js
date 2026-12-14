/* The checks of your saved laps against the track limits rule (version 18 at first, with Back up / Restore - gone in
   version 24; the file keeps its name). Version 18, once: your saved best laps follow F1's rule - a lap with all four
   wheels off the track doesn't count. Each saved ghost (the replay of your best lap) is checked; a lap with all four
   wheels off is taken out. A best lap with no replay to prove it (from a race, qualifying or online) and your other
   time trial laps are taken out too. Version 19: its gentler rule, and the laps 18 put aside checked again (Back19).
   Version 22: the stricter rule (Check22, CheckTT). Version 24: only checked laps stay (Check24). Version 27: best laps
   with a tow (Check27). What is taken out is
   kept aside, out of sight (topdowngp.aside), so a later version could put laps back if a check was ever wrong. */
(function () {
  'use strict';
  const F1 = window.F1;
  const LS = window.localStorage;

  // ------------------------------------------------------------- the one-time check of your saved laps (version 18)
  const FLAG = 'topdowngp.v18clean';
  function load(k, dflt) { try { const v = JSON.parse(LS.getItem(k) || 'null'); return v === null ? dflt : v; } catch (e) { return dflt; } }
  function store(k, v) { try { LS.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
  /* Does the ghost lap (positions 20 times a second) have a cut that counts? (Version 19's rule: a clear trip off
     the track that gained time - see trackLimits in sim.js.) */
  function ghostCut(T, g) { return F1.replayCut(T, g); }
  const Cleanup = {
    done: function () { try { return !!LS.getItem(FLAG); } catch (e) { return true; } },
    /* Check every track with a saved lap, one at a time (a little later each, so the menus stay quick). onEnd(report) */
    run: function (onEnd, gap) {
      if (this.done()) { if (onEnd) onEnd(null); return; }
      const pb = load('topdowngp.pb', {}), tt = load('topdowngp.tt', {}), aside = load('topdowngp.aside', {});
      const ids = {};
      Object.keys(pb).forEach(function (id) { ids[id] = 1; });
      Object.keys(tt).forEach(function (id) { ids[id] = 1; });
      for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && k.indexOf('topdowngp.ghost.') === 0) ids[k.slice(16)] = 1; }
      const list = Object.keys(ids).filter(function (id) { return F1.TRACK_DEFS[id]; });
      const report = { tracks: list.length, cut: 0, noReplay: 0, ttOut: 0, kept: 0 };
      const keep18 = aside.v18 || (aside.v18 = {});
      let i = 0;
      const step = function () {
        if (i >= list.length) {
          store('topdowngp.pb', pb); store('topdowngp.tt', tt); store('topdowngp.aside', aside);
          try { LS.setItem(FLAG, String(Date.now())); } catch (e) { /* ignore */ }
          if (onEnd) onEnd(report);
          return;
        }
        const id = list[i++];
        try { Cleanup.track(id, pb, tt, keep18, report); } catch (e) { /* (a broken entry: left as it is) */ }
        setTimeout(step, gap === undefined ? 120 : gap);
      };
      step();
    },
    track: function (id, pb, tt, keep18, report) {
      const out = {};
      let g = null;
      try { g = JSON.parse(LS.getItem('topdowngp.ghost.' + id) || 'null'); } catch (e) { g = null; }
      if (g && !(g.t > 0 && g.p && g.p.length >= 6)) g = null;
      let clean = null;
      if (g) {
        const built = F1.trackBuilt(id), keep = Object.keys(F1.TRACK_DEFS).filter(function (k) { return F1.trackBuilt(k); });
        const T = F1.getTrack(id);
        const cut = ghostCut(T, g);
        if (!built) F1.forgetTracks(keep);           // (only the track built for this check is let go)
        if (cut) { out.ghost = g; LS.removeItem('topdowngp.ghost.' + id); report.cut++; }
        else clean = g;
      }
      const e = pb[id];
      if (e) {
        if (clean && Math.abs(e.t - clean.t) < 0.0015) report.kept++;
        else { out.pb = e; delete pb[id]; if (!(out.ghost && Math.abs(e.t - out.ghost.t) < 0.0015)) report.noReplay++; }   // (the cut lap itself: counted above)
      }
      if (clean && !pb[id]) pb[id] = { t: Math.round(clean.t * 1000) / 1000, d: clean.d || (e && e.d) || null, at: (e && e.at) || Date.now() };
      const l = tt[id];
      if (l && l.length) {
        const keepT = clean ? l.filter(function (x) { return Math.abs(x.t - clean.t) < 0.0015; }).slice(0, 1) : [];
        const gone = l.filter(function (x) { return keepT.indexOf(x) < 0; });
        if (gone.length) { out.tt = gone; report.ttOut += gone.length; }
        if (keepT.length) tt[id] = keepT; else delete tt[id];
      }
      if (out.ghost || out.pb || out.tt) { out.at = Date.now(); keep18[id] = out; }
    }
  };

  /* Version 19: the track limits rule is gentler (only a clear trip off the track that gains time counts). Once: the
     laps that version 18's check put aside WITH a replay are checked again, and each one that passes comes back - its
     ghost, your best lap and its time trial time - if it is quicker than what you have now. Laps without a replay stay
     aside (there is nothing to check them with). onEnd(number of laps back, or null if done before) */
  const FLAG19 = 'topdowngp.v19back';
  const Back19 = {
    done: function () { try { return !!LS.getItem(FLAG19); } catch (e) { return true; } },
    run: function (onEnd, gap) {
      if (this.done()) { if (onEnd) onEnd(null); return; }
      const aside = load('topdowngp.aside', {}), keep = aside.v18 || {};
      const ids = Object.keys(keep).filter(function (id) { return F1.TRACK_DEFS[id] && keep[id] && keep[id].ghost; });
      let i = 0, back = 0;
      const step = function () {
        if (i >= ids.length) {
          store('topdowngp.aside', aside);
          try { LS.setItem(FLAG19, String(Date.now())); } catch (e) { /* ignore */ }
          if (onEnd) onEnd(back);
          return;
        }
        const id = ids[i++];
        try { if (Back19.track(id, keep[id])) back++; } catch (e) { /* (a broken entry: left as it is) */ }
        setTimeout(step, gap === undefined ? 120 : gap);
      };
      step();
    },
    // one track's put-aside lap: true if it came back
    track: function (id, out) {
      const g = out.ghost;
      if (!(g && g.t > 0 && g.p && g.p.length >= 6)) return false;
      const built = F1.trackBuilt(id), keepB = Object.keys(F1.TRACK_DEFS).filter(function (k) { return F1.trackBuilt(k); });
      const cut = F1.replayCut(F1.getTrack(id), g);
      if (!built) F1.forgetTracks(keepB);
      if (cut) return false;
      const pb = load('topdowngp.pb', {}), now = pb[id];
      if (now && now.t <= g.t + 0.0005) return false;                  // (you have a quicker clean lap now)
      if (!store('topdowngp.ghost.' + id, g)) return false;
      const same = function (x) { return x && Math.abs(x.t - g.t) < 0.0015; };
      pb[id] = same(out.pb) ? out.pb : { t: Math.round(g.t * 1000) / 1000, d: g.d || null, at: out.at || Date.now() };
      store('topdowngp.pb', pb);
      if (same(out.pb)) delete out.pb;
      const tt = load('topdowngp.tt', {});
      const mine = (out.tt || []).filter(same)[0];
      if (mine) {
        const l = tt[id] || (tt[id] = []);
        if (!l.some(same)) { l.push(mine); l.sort(function (a, b) { return a.t - b.t; }); if (l.length > 10) l.length = 10; }
        store('topdowngp.tt', tt);
        out.tt = out.tt.filter(function (x) { return x !== mine; });
      }
      delete out.ghost;
      return true;
    }
  };

  /* Version 22: the track limits are stricter (sim.js trackLimits: a quarter of the car's width further out, 0.35 s,
     a way 1 m + 2% shorter, and straight across a hairpin counts now). Once on each device: the best lap on each track
     that has a replay (its ghost) is checked with the new rule. A lap that fails is put aside (topdowngp.aside.v22,
     kept aside, out of sight): its ghost, your best lap if it is that lap, and that lap in your time trial list; version
     22.1: and the track's other time trial laps from before (no replay, so they can't be checked - the Time Trial
     page kept showing one). The track has no best lap until a clean one. Elsewhere, laps without a replay (races,
     qualifying, online) stay as they are.
     Its lap time goes on the list of laps put aside (topdowngp.rejected: { track: [lap times in ms] }), which goes
     with your cloud save so the lap can't come back from another device, and the lap comes off the time trial
     leaderboards (cloud.js). onEnd(report: { tracks, cut }, or null if done before) */
  const FLAG22 = 'topdowngp.v22check', REJ = 'topdowngp.rejected';
  const msOf = function (t) { return Math.round(t * 1000); };
  const Check22 = {
    done: function () { try { return !!LS.getItem(FLAG22); } catch (e) { return true; } },
    run: function (onEnd, gap) {
      if (this.done()) { if (onEnd) onEnd(null); return; }
      const ids = [];
      for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && k.indexOf('topdowngp.ghost.') === 0 && F1.TRACK_DEFS[k.slice(16)]) ids.push(k.slice(16)); }
      ids.sort();
      // (cut: best laps that broke the rule; tt: the older time trial laps put aside with them - version 24 counts both)
      const report = { tracks: ids.length, cut: 0, tt: 0 };
      let i = 0;
      const step = function () {
        if (i >= ids.length) {
          try { LS.setItem(FLAG22, String(Date.now())); } catch (e) { /* ignore */ }
          if (onEnd) onEnd(report);
          return;
        }
        const id = ids[i++];
        try { Check22.lastTT = 0; if (Check22.track(id)) { report.cut++; report.tt += Check22.lastTT; } } catch (e) { /* (a broken entry: left as it is) */ }
        setTimeout(step, gap === undefined ? 120 : gap);
      };
      step();
    },
    // one track's saved replay: true if its lap broke the new rule and was put aside
    track: function (id) {
      const g = load('topdowngp.ghost.' + id, null);
      if (!(g && g.t > 0 && g.p && g.p.length >= 6)) return false;
      const built = F1.trackBuilt(id), keepB = Object.keys(F1.TRACK_DEFS).filter(function (k) { return F1.trackBuilt(k); });
      const cut = F1.replayCut(F1.getTrack(id), g);
      if (!built) F1.forgetTracks(keepB);
      if (!cut) return false;
      const done = this.putAside(id, msOf(g.t));
      // (version 22.1: and the track's older time trial laps - they have no replay, so they can't be checked: the Time
      // Trial page showed one of them while the best lap was gone everywhere else)
      this.lastTT = done ? this.oldTT(id, Date.now()) : 0;
      return done;
    },
    /* Version 22.1: every time trial lap on a track set before a moment (the check) is put aside too (as putAside).
       The number put aside. */
    oldTT: function (id, before) {
      const tt = load('topdowngp.tt', {}), l = Array.isArray(tt[id]) ? tt[id] : [], self = this;
      const old = l.filter(function (x) { return x && x.t > 0 && !((x.at || 0) > before); }).map(function (x) { return msOf(x.t); });
      let n = 0;
      old.forEach(function (ms) { if (self.putAside(id, ms)) n++; });
      return n;
    },
    /* The lap of ms milliseconds on a track goes on the list of laps put aside, and every copy of it here is put aside:
       the ghost, the best lap, the time trial laps of that time. Also for a lap put aside on another device (cloud.js).
       True if something here was put aside. */
    putAside: function (id, ms) {
      const same = function (x) { return !!(x && x.t > 0 && msOf(x.t) === ms); };
      const rej = load(REJ, {}), r = Array.isArray(rej[id]) ? rej[id] : (rej[id] = []);
      if (r.indexOf(ms) < 0) { r.push(ms); r.sort(function (a, b) { return a - b; }); if (r.length > 50) r.splice(0, r.length - 50); store(REJ, rej); }
      const g = load('topdowngp.ghost.' + id, null), pb = load('topdowngp.pb', {}), tt = load('topdowngp.tt', {});
      const out = { ms: ms, at: Date.now() };
      if (g && same(g)) out.ghost = g;
      if (same(pb[id])) out.pb = pb[id];
      const l = Array.isArray(tt[id]) ? tt[id] : [], gone = l.filter(same);
      if (gone.length) out.tt = gone;
      if (!out.ghost && !out.pb && !out.tt) return false;
      // (kept first, then taken out: nothing is lost if this browser's storage is full)
      const aside = load('topdowngp.aside', {}), v22 = aside.v22 || (aside.v22 = {});
      (Array.isArray(v22[id]) ? v22[id] : (v22[id] = [])).push(out);
      if (out.ghost) LS.removeItem('topdowngp.ghost.' + id);              // (room for it in the laps put aside)
      if (!store('topdowngp.aside', aside)) { if (out.ghost) store('topdowngp.ghost.' + id, g); return false; }
      if (out.pb) { delete pb[id]; store('topdowngp.pb', pb); }
      if (out.tt) { const left = l.filter(function (x) { return !same(x); }); if (left.length) tt[id] = left; else delete tt[id]; store('topdowngp.tt', tt); }
      // (what the game has in memory too: a lap set meanwhile doesn't write the old one back)
      if (window.PB) window.PB.load();
      if (window.TTBoard) window.TTBoard.data = null;
      return true;
    },
    /* The list of laps put aside: { track: [ms] } */
    rejected: function () { return load(REJ, {}); }
  };
  /* Version 22.1, once on a device that ran 22.0's check: on each track whose best lap that check put aside, the time
     trial laps from before it are put aside too (22.0 left them: no replay, so not checked - and the Time Trial page
     showed one while the best lap was gone from practice and from Stats > Friends). Laps set since stay.
     onEnd(number of laps put aside, or null if done before) */
  const FLAG22TT = 'topdowngp.v22tt';
  const CheckTT = {
    done: function () { try { return !!LS.getItem(FLAG22TT); } catch (e) { return true; } },
    run: function (onEnd) {
      if (this.done()) { if (onEnd) onEnd(null); return; }
      let n = 0;
      try {
        const v22 = (load('topdowngp.aside', {}).v22) || {}, flag = Number(LS.getItem(FLAG22)) || 0;
        Object.keys(v22).forEach(function (id) {
          if (!F1.TRACK_DEFS[id] || !Array.isArray(v22[id]) || !v22[id].length) return;
          // (from before the moment this device put that track's best lap aside)
          const at = v22[id].reduce(function (m, x) { return x && x.at > 0 ? Math.min(m, x.at) : m; }, Infinity);
          const before = at < Infinity ? at : flag > 1.5e12 ? flag : Date.now();
          n += Check22.oldTT(id, before);
        });
      } catch (e) { /* (a broken entry: left as it is) */ }
      try { LS.setItem(FLAG22TT, String(Date.now())); } catch (e) { /* ignore */ }
      if (onEnd) onEnd(n);
    }
  };

  /* Version 24: only laps that have been checked stay. Once on each device, and again on the laps that come in from
     your other devices through your account (cloud.js). On each track:
     - the saved replay (the ghost of your quickest lap) is checked with the rule again: it fails, or it is too short to
       check, and that lap is put aside (putAside: its best lap and time trial copies too);
     - a best lap or time trial lap without a replay that passed is put aside, unless it was set after 22.0 went live
       (6 December 2026, 16:43 UK time): every lap since then was checked as it was driven (a lap that breaks the rule
       is deleted there and then);
     - your best lap is then the quickest lap left there (a time trial lap, or the replay's lap), or none.
     22.0 and 22.1 only put aside the laps they could prove broke the rule, and kept the ones with no replay to check.
     onEnd(report or null if done before): { tracks, out: laps put aside, rebuilt: best laps that became another lap } */
  const FLAG24 = 'topdowngp.v24check';
  const LIVE22 = Date.UTC(2026, 11, 6, 16, 43);
  const Check24 = {
    LIVE22: LIVE22,
    done: function () { try { return !!LS.getItem(FLAG24); } catch (e) { return true; } },
    run: function (onEnd, gap) {
      if (this.done()) { if (onEnd) onEnd(null); return; }
      const pb = load('topdowngp.pb', {}), tt = load('topdowngp.tt', {}), seen = {};
      for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && k.indexOf('topdowngp.ghost.') === 0) seen[k.slice(16)] = 1; }
      Object.keys(pb).concat(Object.keys(tt)).forEach(function (id) { seen[id] = 1; });
      const ids = Object.keys(seen).filter(function (id) { return !!F1.TRACK_DEFS[id]; }).sort();
      const report = { tracks: ids.length, out: 0, rebuilt: 0 };
      let i = 0;
      const step = function () {
        if (i >= ids.length) {
          try { LS.setItem(FLAG24, String(Date.now())); } catch (e) { /* ignore */ }
          if (onEnd) onEnd(report);
          return;
        }
        try { Check24.track(ids[i++], report); } catch (e) { /* (a broken entry: left as it is) */ }
        setTimeout(step, gap === undefined ? 120 : gap);
      };
      step();
    },
    /* One track (also for laps that came in from another device). The report is added to. */
    track: function (id, report) {
      report = report || { out: 0, rebuilt: 0 };
      // the replay
      const g = load('topdowngp.ghost.' + id, null);
      let passed = null;                       // the lap time (ms) of a replay that passed
      if (g && g.t > 0) {
        let cut = true;
        if (Array.isArray(g.p) && g.p.length >= 6) {
          const built = F1.trackBuilt(id), keepB = Object.keys(F1.TRACK_DEFS).filter(function (k) { return F1.trackBuilt(k); });
          cut = F1.replayCut(F1.getTrack(id), g);
          if (!built) F1.forgetTracks(keepB);
        }
        if (cut) { if (Check22.putAside(id, msOf(g.t))) report.out++; } else passed = msOf(g.t);
      }
      // laps with no replay to check them, from before 22.0
      const pb = load('topdowngp.pb', {}), tt = load('topdowngp.tt', {}), out = [];
      const unchecked = function (x) { return x && x.t > 0 && msOf(x.t) !== passed && !((x.at || 0) > LIVE22); };
      if (unchecked(pb[id])) out.push(msOf(pb[id].t));
      (Array.isArray(tt[id]) ? tt[id] : []).forEach(function (x) { if (unchecked(x) && out.indexOf(msOf(x.t)) < 0) out.push(msOf(x.t)); });
      out.forEach(function (ms) { if (Check22.putAside(id, ms)) report.out++; });
      // your best lap: the quickest lap left
      if (this.rebuild(id)) report.rebuilt++;
      return report;
    },
    /* A track with no best lap: the quickest lap left there becomes it (true if one did). */
    rebuild: function (id) {
      const pb = load('topdowngp.pb', {});
      if (pb[id] && pb[id].t > 0) return false;
      const tt = load('topdowngp.tt', {}), g = load('topdowngp.ghost.' + id, null), rej = load(REJ, {})[id] || [];
      let best = null;
      (Array.isArray(tt[id]) ? tt[id] : []).forEach(function (x) {
        if (x && x.t > 0 && rej.indexOf(msOf(x.t)) < 0 && (!best || x.t < best.t)) best = { t: x.t, d: x.d || null, at: x.at || Date.now() };
      });
      if (g && g.t > 0 && rej.indexOf(msOf(g.t)) < 0 && (!best || g.t < best.t)) best = { t: Math.round(g.t * 1000) / 1000, d: g.d || null, at: Date.now() };
      if (!best) return false;
      pb[id] = best;
      if (!store('topdowngp.pb', pb)) return false;
      if (window.PB) window.PB.load();
      return true;
    }
  };

  /* Version 27: a lap with a tow (slipstream) doesn't count as a best lap any more (game-local.js / game-online.js). Once
     on each device, the replay of the best lap on each track (its ghost) is checked for a tow (F1.replayTow, sim.js): a
     lap that had one is put aside like the checks before (putAside: its ghost, your best lap and time trial copies of
     it, the list of laps put aside that goes with your cloud save; off the leaderboards), and your best lap there is
     then the quickest lap left (a time trial lap - those never had other cars on track - or none). A replay can't tell
     where a tow came from (a car you couldn't hit, or one in a race), so every lap with one goes. Best laps with no
     replay (online laps) stay. onEnd(report or null if done before): { tracks, out, rebuilt } */
  const FLAG27 = 'topdowngp.v27check';
  const Check27 = {
    done: function () { try { return !!LS.getItem(FLAG27); } catch (e) { return true; } },
    run: function (onEnd, gap) {
      if (this.done()) { if (onEnd) onEnd(null); return; }
      const ids = [];
      for (let i = 0; i < LS.length; i++) { const k = LS.key(i); if (k && k.indexOf('topdowngp.ghost.') === 0 && F1.TRACK_DEFS[k.slice(16)]) ids.push(k.slice(16)); }
      ids.sort();
      const report = { tracks: ids.length, out: 0, rebuilt: 0 };
      let i = 0;
      const step = function () {
        if (i >= ids.length) {
          try { LS.setItem(FLAG27, String(Date.now())); } catch (e) { /* ignore */ }
          if (onEnd) onEnd(report);
          return;
        }
        try { Check27.track(ids[i++], report); } catch (e) { /* (a broken entry: left as it is) */ }
        setTimeout(step, gap === undefined ? 120 : gap);
      };
      step();
    },
    /* One track's saved replay: put aside if its lap had a tow (the report is added to). */
    track: function (id, report) {
      report = report || { out: 0, rebuilt: 0 };
      const g = load('topdowngp.ghost.' + id, null);
      if (!(g && g.t > 0 && Array.isArray(g.p) && g.p.length >= 6)) return report;
      const built = F1.trackBuilt(id), keepB = Object.keys(F1.TRACK_DEFS).filter(function (k) { return F1.trackBuilt(k); });
      const tow = F1.replayTow(F1.getTrack(id), g);
      if (!built) F1.forgetTracks(keepB);
      if (tow > F1.TOW_CHECK && Check22.putAside(id, msOf(g.t))) {
        report.out++;
        if (Check24.rebuild(id)) report.rebuilt++;
      }
      return report;
    }
  };

  window.LapCheck18 = Cleanup;
  window.LapBack19 = Back19;
  window.LapCheck22 = Check22;
  window.LapCheckTT = CheckTT;
  window.LapCheck24 = Check24;
  window.LapCheck27 = Check27;
})();
