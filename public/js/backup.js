/* Version 18: Back up / Restore your progress (Settings, Account), and the one-time check of your saved laps
   (version 19: with version 19's gentler rule, and the laps it put aside checked again: Back19 below).
   Back up: everything the game keeps in this browser (except the sign-in token) saved to a file; Restore: from such a
   file, on this device or another one. The check (once, the first time version 18 runs): your saved best laps follow
   F1's rule now - a lap with all four wheels off the track doesn't count. Each saved ghost (the replay of your best
   lap) is checked; a lap with all four wheels off is taken out. A best lap with no replay to prove it (from a race,
   qualifying or online) and your other time trial laps are taken out too. Nothing is thrown away: what is taken out
   is kept aside (topdowngp.aside), and goes into your backups. Version 22: the stricter rule's check (Check22). */
(function () {
  'use strict';
  const F1 = window.F1;
  const LS = window.localStorage;
  const SKIP = { 'topdowngp.session': 1, 'topdowngp.me': 1 };   // (your sign-in stays on this device only)
  function keysNow() {
    const out = {};
    for (let i = 0; i < LS.length; i++) {
      const k = LS.key(i);
      if (k && k.indexOf('topdowngp.') === 0 && !SKIP[k]) out[k] = LS.getItem(k);
    }
    return out;
  }
  function day(t) { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

  const Backup = {
    hooks: { toast: function () {}, confirm: null },
    /* A file with your progress (downloaded). */
    save: function () {
      let keys;
      try { keys = keysNow(); } catch (e) { this.hooks.toast('Your progress could not be read in this browser'); return; }
      const n = Object.keys(keys).length;
      if (!n) { this.hooks.toast('There is no progress to back up yet'); return; }
      const data = { app: 'top-down-gp', kind: 'backup', v: 1, version: F1.VERSION, at: new Date().toISOString(), keys: keys };
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'top-down-gp-backup-' + day(Date.now()) + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      this.hooks.toast('Backed up: your progress is saved in ' + a.download);
    },
    /* Choose a backup file, then restore it (after asking). */
    pick: function () {
      const self = this, inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.addEventListener('change', function () {
        const f = inp.files && inp.files[0];
        if (!f) return;
        if (f.size > 30e6) { self.hooks.toast('That file is too big to be a Top-Down GP backup'); return; }
        const rd = new FileReader();
        rd.onload = function () { self.restore(String(rd.result || '')); };
        rd.onerror = function () { self.hooks.toast('That file could not be read'); };
        rd.readAsText(f);
      });
      inp.click();
    },
    /* Check a backup (text) and, once you say yes, put it in place of the progress on this device. */
    restore: function (text, sure) {
      let d = null;
      try { d = JSON.parse(text); } catch (e) { d = null; }
      if (!d || d.app !== 'top-down-gp' || !d.keys || typeof d.keys !== 'object') { this.hooks.toast('That file is not a Top-Down GP backup'); return false; }
      const keys = {};
      let n = 0;
      Object.keys(d.keys).forEach(function (k) {
        const v = d.keys[k];
        if (k.indexOf('topdowngp.') === 0 && k.length < 80 && !SKIP[k] && typeof v === 'string' && v.length < 8e6) { keys[k] = v; n++; }
      });
      if (!n) { this.hooks.toast('There is nothing to restore in that file'); return false; }
      const when = d.at ? new Date(d.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'an earlier day';
      const go = function () { Backup.apply(keys); };
      if (sure || !this.hooks.confirm) go();
      else this.hooks.confirm({ title: 'Restore your progress?', text: 'Your progress on this device is replaced by the backup from ' + when + ' (lap times, ghosts, career, achievements, daily results and settings). The game then starts again.', yes: 'Restore', go: go });
      return true;
    },
    apply: function (keys) {
      const old = keysNow();
      try {
        Object.keys(old).forEach(function (k) { LS.removeItem(k); });
        Object.keys(keys).forEach(function (k) { LS.setItem(k, keys[k]); });
      } catch (e) {
        // (the browser's storage is full: put back what was there)
        try { Object.keys(keysNow()).forEach(function (k) { LS.removeItem(k); }); Object.keys(old).forEach(function (k) { LS.setItem(k, old[k]); }); } catch (e2) { /* ignore */ }
        this.hooks.toast('Not enough room in this browser to restore that backup');
        return false;
      }
      try { window.sessionStorage.setItem('topdowngp.restored', '1'); } catch (e) { /* ignore */ }
      if (!this.noReload) window.location.reload();
      return true;
    }
  };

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
     kept in your backups): its ghost, your best lap if it is that lap, and that lap in your time trial list; version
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
      const report = { tracks: ids.length, cut: 0 };
      let i = 0;
      const step = function () {
        if (i >= ids.length) {
          try { LS.setItem(FLAG22, String(Date.now())); } catch (e) { /* ignore */ }
          if (onEnd) onEnd(report);
          return;
        }
        const id = ids[i++];
        try { if (Check22.track(id)) report.cut++; } catch (e) { /* (a broken entry: left as it is) */ }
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
      if (done) this.oldTT(id, Date.now());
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

  window.Backup = Backup;
  window.LapCheck18 = Cleanup;
  window.LapBack19 = Back19;
  window.LapCheck22 = Check22;
  window.LapCheckTT = CheckTT;
})();
