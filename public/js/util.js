/* Settings, keyboard input and small helpers for the browser game. */
(function () {
  'use strict';
  const F1 = window.F1;

  // ------------------------------------------------------------- settings
  /* Version 27: your settings go with your account (cloud.js), all but these, which stay with each device: graphics,
     sound volumes, the full-screen and turn-your-phone notices, and the name (signed in, your account's name). For the
     others the time each was last changed here is kept (sat: { setting: ms }): of two devices, the more recent change
     to each setting wins. */
  const DEVICE_ONLY = ['graphics', 'audio', 'fsNotice', 'rotNotice', 'name', 'sat'];
  const BASE_SETTINGS = function () { return { steering: 5, camera: 'rotate', zoom: 'normal', labels: true, name: '', units: 'kmh', touchSteer: 5 }; };
  function snapOf(s) { const o = {}; Object.keys(s).forEach(function (k) { o[k] = JSON.stringify(s[k]); }); return o; }
  function tidySettings(d) {
    d.steering = F1.clamp(Math.round(Number(d.steering) || 5), 1, 15);
    if (['close', 'normal', 'far'].indexOf(d.zoom) < 0) d.zoom = 'normal';
    if (typeof d.ghost !== 'boolean') d.ghost = true;
    if (d.units !== 'mph') d.units = 'kmh';
    d.touchSteer = F1.clamp(Math.round(Number(d.touchSteer) || 5), 1, 10);
    if (d.touchMode !== 'slide') d.touchMode = 'arrows';      // phones: arrow buttons unless the slider was chosen
    if (['auto', 'sharp', 'light'].indexOf(d.graphics) < 0) d.graphics = 'auto';   // lighter graphics: by itself / never / always
    if (d.vibrate !== 'off') d.vibrate = 'on';                                      // phones: a buzz on contact, kerbs, lights out
    d.keys = cleanKeys(d.keys);
    return d;
  }
  const Settings = {
    data: BASE_SETTINGS(),
    snap: null,                   // (each synced setting as it was last saved: to see which ones change)
    load: function () {
      let raw = null;
      try {
        raw = window.localStorage.getItem('topdowngp.settings');
        if (raw) Object.assign(this.data, JSON.parse(raw));
      } catch (e) { /* storage unavailable: keep defaults */ }
      tidySettings(this.data);
      // (settings from before version 27: the ones you had changed count as changed long ago, the others as never)
      if (!this.data.sat || typeof this.data.sat !== 'object' || Array.isArray(this.data.sat)) {
        const sat = {}, s = this.synced(), def = tidySettings(BASE_SETTINGS());
        Object.keys(s).forEach(function (k) { if (JSON.stringify(s[k]) !== JSON.stringify(def[k])) sat[k] = 1; });
        this.data.sat = sat;
      }
      this.snap = snapOf(this.synced());
    },
    save: function () {
      // (a setting that goes with your account has changed: when, for the cloud save)
      const s = this.synced(), was = this.snap || snapOf(s), sat = this.data.sat || (this.data.sat = {}), now = Date.now();
      Object.keys(Object.assign({}, s, was)).forEach(function (k) { if (JSON.stringify(s[k]) !== was[k]) sat[k] = now; });
      this.snap = snapOf(s);
      try { window.localStorage.setItem('topdowngp.settings', JSON.stringify(this.data)); } catch (e) { /* ignore */ }
    },
    /* The settings that go with your account: { setting: value }. */
    synced: function () {
      const d = this.data, out = {};
      Object.keys(d).forEach(function (k) { if (DEVICE_ONLY.indexOf(k) < 0 && d[k] !== undefined) out[k] = d[k]; });
      return out;
    },
    /* From your account (cloud.js): o = { s: { setting: value }, t: { setting: ms } } - kept as they are (no new
       times). The device's own settings stay. */
    take: function (o) {
      const d = this.data;
      Object.keys(o.s || {}).forEach(function (k) { if (DEVICE_ONLY.indexOf(k) < 0) d[k] = JSON.parse(JSON.stringify(o.s[k])); });
      d.sat = Object.assign({}, d.sat || {}, o.t || {});
      tidySettings(d);
      this.snap = snapOf(this.synced());
      try { window.localStorage.setItem('topdowngp.settings', JSON.stringify(d)); } catch (e) { /* ignore */ }
    },
    /* (another player's progress set aside in this browser, or yours brought back: cloud.js) the synced settings back to
       how a new browser has them, or to o = { s, t } */
    reset: function (o) {
      const d = this.data;
      Object.keys(d).forEach(function (k) { if (DEVICE_ONLY.indexOf(k) < 0) delete d[k]; });
      Object.keys(BASE_SETTINGS()).forEach(function (k) { if (DEVICE_ONLY.indexOf(k) < 0) d[k] = BASE_SETTINGS()[k]; });
      d.sat = {};
      tidySettings(d);
      if (o) this.take(o);
      else { this.snap = snapOf(this.synced()); try { window.localStorage.setItem('topdowngp.settings', JSON.stringify(d)); } catch (e) { /* ignore */ } }
    },
    // how fast the steering input ramps up (per second) and how much lock it reaches (sensitivity 1-15; 13-15 carry on
    // the same steps as 1-12, so each one is a little quicker again)
    steerRate: function () { return 2.4 + (this.data.steering - 1) * 0.7; },
    steerGain: function () { return 0.74 + (this.data.steering - 1) * 0.085; },
    // phones (arrow buttons): the same feel as the keys, from the touch sensitivity 1-10 (5 = the keys' default)
    touchKeyEq: function () { return [1, 2, 3, 4, 5, 6.4, 7.8, 9.2, 10.6, 12][F1.clamp(Math.round(Number(this.data.touchSteer)) || 5, 1, 10) - 1]; },
    touchRate: function () { return 2.4 + (this.touchKeyEq() - 1) * 0.7; },
    touchGain: function () { return 0.74 + (this.touchKeyEq() - 1) * 0.085; }
  };

  // ------------------------------------------------------------- personal bests (per track, this browser)
  const PB = {
    data: {},
    load: function () {
      try { this.data = JSON.parse(window.localStorage.getItem('topdowngp.pb') || '{}') || {}; } catch (e) { this.data = {}; }
    },
    get: function (track) {
      const r = this.data[track];
      return r && isFinite(r.t) && r.t > 0 ? r : null;
    },
    /* Returns true when lap time t beats the saved best for this track (and saves it, with that lap's
       three sector times when they are known). */
    offer: function (track, t, driverId, sec) {
      if (!isFinite(t) || t <= 0) return false;
      const cur = this.get(track);
      if (cur && cur.t <= t) return false;
      this.data[track] = { t: Math.round(t * 1000) / 1000, d: driverId || null, at: Date.now() };
      if (sec && sec.length === 3 && sec.every(function (v) { return isFinite(v) && v > 0; })) this.data[track].sec = sec.slice();
      try { window.localStorage.setItem('topdowngp.pb', JSON.stringify(this.data)); } catch (e) { /* ignore */ }
      if (cur && cur.t - t >= 1) Ach.unlock(['ghost']);
      Ach.refresh();
      return true;
    }
  };
  PB.load();

  // ------------------------------------------------------------- career (your records across every mode, this browser)
  /* { v, since, races, wins, podiums, poles, fl (fastest laps), points, laps, seasons (championships finished),
       titles (championships won), time (seconds played), online: { races, wins, podiums },
       tracks: { id: { races, wins, podiums, best, time } } } */
  const Career = {
    data: null,
    blank: function () {
      return { v: 1, since: Date.now(), races: 0, wins: 0, podiums: 0, poles: 0, fl: 0, points: 0, laps: 0, seasons: 0, titles: 0, time: 0,
        online: { races: 0, wins: 0, podiums: 0 }, tracks: {} };
    },
    load: function () {
      let o = null;
      try { o = JSON.parse(window.localStorage.getItem('topdowngp.career') || 'null'); } catch (e) { o = null; }
      this.data = this.clean(o);
      return this.data;
    },
    /* Version 20 (cloud save): your career on every device you play on, added together - this device's own, and the
       others' as the server last had them (cloud.js). Only for showing: what is counted here goes into load(). */
    total: function () {
      const d = JSON.parse(JSON.stringify(this.load())), others = window.Cloud ? window.Cloud.others('career') : [];
      const self = this;
      others.forEach(function (raw) {
        const o = self.clean(raw);
        ['races', 'wins', 'podiums', 'poles', 'fl', 'points', 'laps', 'seasons', 'titles'].forEach(function (k) { d[k] += o[k]; });
        d.time = Math.round((d.time + o.time) * 10) / 10;
        if (o.since > 0 && o.since < d.since) d.since = o.since;
        ['races', 'wins', 'podiums'].forEach(function (k) { d.online[k] += o.online[k]; });
        Object.keys(o.tracks).forEach(function (id) {
          const a = self.trk(d, id), b = o.tracks[id];
          a.races += b.races; a.wins += b.wins; a.podiums += b.podiums; a.time = Math.round((a.time + b.time) * 10) / 10;
          if (b.best && (!a.best || b.best < a.best)) a.best = b.best;
        });
      });
      return d;
    },
    /* A career read back (this browser, or another device's from the server): every number checked. */
    clean: function (o) {
      const d = this.blank();
      try {
        if (o && typeof o === 'object') {
          ['since', 'races', 'wins', 'podiums', 'poles', 'fl', 'points', 'laps', 'seasons', 'titles'].forEach(function (k) { if (isFinite(o[k]) && o[k] >= 0) d[k] = Math.floor(o[k]); });
          if (isFinite(o.time) && o.time > 0) d.time = o.time;
          if (o.online) ['races', 'wins', 'podiums'].forEach(function (k) { if (isFinite(o.online[k]) && o.online[k] >= 0) d.online[k] = Math.floor(o.online[k]); });
          if (o.tracks && typeof o.tracks === 'object') Object.keys(o.tracks).forEach(function (id) {
            const t = o.tracks[id];
            if (t && F1.TRACK_DEFS[id]) d.tracks[id] = { races: Math.floor(t.races) || 0, wins: Math.floor(t.wins) || 0, podiums: Math.floor(t.podiums) || 0, best: t.best > 0 ? Math.floor(t.best) : 0,
              time: isFinite(t.time) && t.time > 0 ? t.time : 0 };
          });
        }
      } catch (e) { /* keep the blank career */ }
      return d;
    },
    save: function () { try { window.localStorage.setItem('topdowngp.career', JSON.stringify(this.data)); } catch (e) { /* ignore */ } },
    /* A race you finished or retired from: { track, pos, out, fl, pts, laps, online } and for the achievements
       { grid (your place on the grid), ovt (your overtakes), cars, rain (it rained in the race), level (the AI's
       difficulty, when there were AI cars), full (a weekend with all three practices and qualifying) } */
    race: function (o) {
      const d = this.load(), t = this.trk(d, o.track);
      const win = !o.out && o.pos === 1, pod = !o.out && o.pos <= 3;
      d.races++; t.races++;
      if (win) { d.wins++; t.wins++; }
      if (pod) { d.podiums++; t.podiums++; }
      if (!o.out && (!t.best || o.pos < t.best)) t.best = o.pos;
      if (o.fl) d.fl++;
      d.points += o.pts || 0;
      d.laps += o.laps || 0;
      if (o.online) { d.online.races++; if (win) d.online.wins++; if (pod) d.online.podiums++; }
      this.save();
      Ach.race(o, win, pod);
    },
    trk: function (d, id) { return d.tracks[id] || (d.tracks[id] = { races: 0, wins: 0, podiums: 0, best: 0, time: 0 }); },
    pole: function () { const d = this.load(); d.poles++; this.save(); Ach.refresh(); },
    /* A championship you raced to the end (single-player or online), and how many races it had. */
    season: function (won, rounds) {
      const d = this.load(); d.seasons++; if (won) d.titles++; this.save();
      if (rounds >= 24) Ach.unlock(['fullseason']);
      Ach.refresh();
    },
    /* Time played, in seconds per track: { trackId: seconds } */
    addTime: function (per) {
      const d = this.load(), self = this;
      Object.keys(per).forEach(function (id) {
        if (!F1.TRACK_DEFS[id] || !(per[id] > 0)) return;
        d.time = Math.round((d.time + per[id]) * 10) / 10;
        const t = self.trk(d, id);
        t.time = Math.round((t.time + per[id]) * 10) / 10;
      });
      this.save();
      Ach.refresh();
    }
  };
  // ------------------------------------------------------------- race starts (version 18): your reaction time
  /* topdowngp.starts: { v, since (when the first was kept), n (race starts), jumps (jump starts), lastJump (when),
       best: { t (seconds), at (when), track } | null,
       list: the last 15, newest first: [{ at (when), track, kind ('gp', 'champ', 'online', 'daily'), round, t (seconds,
       or null: a jump start) }] }
     Reaction time = from lights out to pressing the throttle. Every race start counts. */
  const Starts = {
    KEEP: 15,
    load: function () {
      let o = null;
      try { o = JSON.parse(window.localStorage.getItem('topdowngp.starts') || 'null'); } catch (e) { o = null; }
      return this.clean(o);
    },
    /* Version 20 (cloud save): your race starts on every device, together (for showing; see Career.total). */
    total: function () {
      const d = this.load(), self = this, others = window.Cloud ? window.Cloud.others('starts') : [];
      others.forEach(function (raw) {
        const o = self.clean(raw);
        d.n += o.n; d.jumps += o.jumps;
        if (o.lastJump > d.lastJump) d.lastJump = o.lastJump;
        if (o.since > 0 && (!d.since || o.since < d.since)) d.since = o.since;
        if (o.best && (!d.best || o.best.t < d.best.t)) d.best = o.best;
        d.list = d.list.concat(o.list);
      });
      if (others.length) { d.list.sort(function (a, b) { return b.at - a.at; }); d.list = d.list.slice(0, this.KEEP); }
      return d;
    },
    clean: function (o) {
      const d = { v: 1, since: 0, n: 0, jumps: 0, lastJump: 0, best: null, list: [] };
      if (o && typeof o === 'object') {
        if (o.since > 0) d.since = Number(o.since);
        if (o.n > 0) d.n = Math.floor(o.n);
        if (o.jumps > 0) d.jumps = Math.floor(o.jumps);
        if (o.lastJump > 0) d.lastJump = Number(o.lastJump);
        if (o.best && o.best.t > 0 && o.best.t < 100) d.best = { t: Number(o.best.t), at: Number(o.best.at) || 0, track: String(o.best.track || '') };
        if (Array.isArray(o.list)) {
          d.list = o.list.filter(function (x) { return x && x.at > 0 && (x.t === null || (x.t > 0 && x.t < 100)); }).slice(0, this.KEEP)
            .map(function (x) { return { at: Number(x.at), track: String(x.track || ''), kind: String(x.kind || 'gp'), round: Math.floor(x.round) || 0, t: x.t === null ? null : Number(x.t) }; });
        }
      }
      return d;
    },
    save: function (d) { try { window.localStorage.setItem('topdowngp.starts', JSON.stringify(d)); } catch (e) { /* ignore */ } },
    /* A race start: { track, kind, round, t (seconds; null = a jump start) }. Gives back your best before this one. */
    add: function (o) {
      // (your best before this one: on any of your devices, version 20)
      const d = this.load(), now = Date.now(), all = this.total(), prev = all.best ? all.best.t : null;
      const t = o.t === null ? null : Math.round(o.t * 1000) / 1000;
      if (!d.since) d.since = now;
      d.n++;
      if (t === null) { d.jumps++; d.lastJump = now; }
      else if (!d.best || t < d.best.t) d.best = { t: t, at: now, track: o.track };
      d.list.unshift({ at: now, track: o.track, kind: o.kind || 'gp', round: o.round || 0, t: t });
      d.list = d.list.slice(0, this.KEEP);
      this.save(d);
      return prev;
    },
    // the colours: a new best purple, under 0.250 s green, up to 0.350 s yellow, slower orange; a jump start red
    band: function (t, best) { return t === null ? 'red' : best ? 'pur' : t < 0.25 ? 'grn' : t < 0.35 ? 'yel' : 'org'; },
    word: function (t) { return t === null ? 'Jump start' : t < 0.2 ? 'Lightning' : t < 0.25 ? 'Great' : t < 0.35 ? 'Good' : 'Slow'; }
  };

  /* "5 h 31 min 23 s", "42 min 17 s", "45 s" (time played; version 22: to the second, nothing rounded up) */
  function fmtPlayed(s) {
    const t = Math.floor(s || 0), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    return h ? h + ' h ' + m + ' min ' + sec + ' s' : m ? m + ' min ' + sec + ' s' : sec + ' s';
  }

  // ------------------------------------------------------------- achievements (this browser)
  /* 42 achievements. Counted ones (goal) unlock when their number is reached and show a progress bar until then; the
     others unlock at a moment in a race. The race feats need at least 5 opponents in the race. Unlocked achievements
     are kept with the time they were unlocked: { id: time }. */
  const nTracks = function () { return Object.keys(F1.TRACK_DEFS).length; };
  const ACH = [
    { id: 'race1', group: 'Racing', name: 'Lights out', desc: 'Start your first race', goal: 1, v: function (s) { return s.c.races; } },
    { id: 'win1', group: 'Racing', name: 'First win', desc: 'Win a race', goal: 1, v: function (s) { return s.c.wins; } },
    { id: 'podium1', group: 'Racing', name: 'On the podium', desc: 'Finish in the top three', goal: 1, v: function (s) { return s.c.podiums; } },
    { id: 'wins10', group: 'Racing', name: 'Serial winner', desc: 'Win 10 races', goal: 10, v: function (s) { return s.c.wins; } },
    { id: 'wins50', group: 'Racing', name: 'Dominant', desc: 'Win 50 races', goal: 50, v: function (s) { return s.c.wins; } },
    { id: 'podiums25', group: 'Racing', name: 'Champagne shower', desc: 'Finish on the podium 25 times', goal: 25, v: function (s) { return s.c.podiums; } },
    { id: 'pole1', group: 'Racing', name: 'Pole position', desc: 'Be fastest in qualifying', goal: 1, v: function (s) { return s.c.poles; } },
    { id: 'poles10', group: 'Racing', name: 'Pole master', desc: 'Take 10 pole positions', goal: 10, v: function (s) { return s.c.poles; } },
    { id: 'fl1', group: 'Racing', name: 'Fastest lap', desc: 'Set the fastest lap of a race', goal: 1, v: function (s) { return s.c.fl; } },
    { id: 'fl10', group: 'Racing', name: 'Purple patch', desc: 'Set the fastest lap in 10 races', goal: 10, v: function (s) { return s.c.fl; } },
    { id: 'pts100', group: 'Racing', name: 'Points on the board', desc: 'Score 100 points', goal: 100, v: function (s) { return s.c.points; } },
    { id: 'pts1000', group: 'Racing', name: 'Points machine', desc: 'Score 1,000 points', goal: 1000, v: function (s) { return s.c.points; } },
    { id: 'laps100', group: 'Racing', name: 'Centurion', desc: 'Drive 100 racing laps', goal: 100, v: function (s) { return s.c.laps; } },
    { id: 'laps1000', group: 'Racing', name: 'Marathon', desc: 'Drive 1,000 racing laps', goal: 1000, v: function (s) { return s.c.laps; } },
    { id: 'season1', group: 'Championships', name: 'Season done', desc: 'Race a championship to the end', goal: 1, v: function (s) { return s.c.seasons; } },
    { id: 'title1', group: 'Championships', name: 'World Champion', desc: 'Win a championship', goal: 1, v: function (s) { return s.c.titles; } },
    { id: 'titles3', group: 'Championships', name: 'Dynasty', desc: 'Win 3 championships', goal: 3, v: function (s) { return s.c.titles; } },
    { id: 'fullseason', group: 'Championships', name: 'Full calendar', desc: 'Race a championship of 24 races to the end' },
    { id: 'sweep', group: 'Race feats', name: 'Clean sweep', desc: 'Start first, win and set the fastest lap' },
    { id: 'comeback', group: 'Race feats', name: 'Comeback', desc: 'Win from P15 or lower on the grid' },
    { id: 'fromback', group: 'Race feats', name: 'From the back', desc: 'Start last and finish on the podium' },
    { id: 'overtaker', group: 'Race feats', name: 'Overtaker', desc: 'Make 10 overtakes in one race' },
    { id: 'rain', group: 'Race feats', name: 'Rain master', desc: 'Win a race in the rain' },
    { id: 'night', group: 'Race feats', name: 'Under the lights', desc: 'Win a night race' },
    { id: 'monaco', group: 'Race feats', name: 'Monaco king', desc: 'Win at Monaco' },
    { id: 'monza', group: 'Race feats', name: 'Temple of speed', desc: 'Win at Monza' },
    { id: 'classic', group: 'Race feats', name: 'Old school', desc: 'Win on a classic track' },
    { id: 'expert', group: 'Race feats', name: 'Beat the best', desc: 'Win a race on Expert difficulty' },
    { id: 'fullgrid', group: 'Race feats', name: 'Full grid', desc: 'Win a race against 21 opponents' },
    { id: 'weekend', group: 'Race feats', name: 'Full weekend', desc: 'Race a weekend with all three practices and qualifying' },
    { id: 'tracksall', group: 'Tracks and laps', name: 'Globetrotter', desc: function () { return 'Race on all ' + nTracks() + ' tracks'; }, goal: nTracks, v: function (s) { return s.raced; } },
    { id: 'wintracks10', group: 'Tracks and laps', name: 'World tour', desc: 'Win on 10 different tracks', goal: 10, v: function (s) { return s.won; } },
    { id: 'pb10', group: 'Tracks and laps', name: 'Speed collector', desc: 'Set a best lap on 10 tracks', goal: 10, v: function (s) { return s.pbs; } },
    { id: 'pball', group: 'Tracks and laps', name: 'All-rounder', desc: function () { return 'Set a best lap on all ' + nTracks() + ' tracks'; }, goal: nTracks, v: function (s) { return s.pbs; } },
    { id: 'ghost', group: 'Tracks and laps', name: 'Ghostbuster', desc: 'Beat your best lap on a track by a full second' },
    { id: 'tt10', group: 'Tracks and laps', name: 'Time trialist', desc: 'Set a time trial lap on 10 tracks', goal: 10, v: function (s) { return s.tts; } },
    { id: 'online1', group: 'Online and time', name: 'Online racer', desc: 'Race online', goal: 1, v: function (s) { return s.c.online.races; } },
    { id: 'onlinewin', group: 'Online and time', name: 'Online winner', desc: 'Win an online race', goal: 1, v: function (s) { return s.c.online.wins; } },
    { id: 'hour1', group: 'Online and time', name: 'Warming up', desc: 'Play for 1 hour', goal: 60, unit: 'min', v: function (s) { return s.c.time / 60; } },
    { id: 'hours10', group: 'Online and time', name: 'Night owl', desc: 'Play for 10 hours', goal: 600, unit: 'min', v: function (s) { return s.c.time / 60; } },
    // version 17: the daily challenge
    { id: 'golds10', group: 'Daily challenge', name: 'Gold rush', desc: 'Win 10 gold medals in the daily challenge', goal: 10, v: function (s) { return s.daily.golds; } },
    { id: 'streak7', group: 'Daily challenge', name: 'On fire', desc: 'Win a daily challenge medal 7 days in a row', goal: 7, v: function (s) { return s.daily.streak; } }
  ];
  const ACH_BY = {};
  ACH.forEach(function (a) { ACH_BY[a.id] = a; });
  const Ach = {
    LIST: ACH,
    onUnlock: null,          // (main.js shows the new ones)
    got: function () {
      try { return JSON.parse(window.localStorage.getItem('topdowngp.ach') || '{}') || {}; } catch (e) { return {}; }
    },
    /* When the Achievements tab was last opened (version 16): the ones earned since are new. Not set yet (the first
       time version 16 opens): everything earned so far counts as seen. */
    seen: function () {
      let v = null;
      try { v = window.localStorage.getItem('topdowngp.achSeen'); } catch (e) { /* ignore */ }
      if (v === null) { this.markSeen(); return Date.now(); }
      return Number(v) || 0;
    },
    markSeen: function () { try { window.localStorage.setItem('topdowngp.achSeen', String(Date.now())); } catch (e) { /* ignore */ } },
    goal: function (a) { return typeof a.goal === 'function' ? a.goal() : a.goal; },
    desc: function (a) { return typeof a.desc === 'function' ? a.desc() : a.desc; },
    /* The numbers the counted achievements go by. */
    stats: function () {
      const c = Career.total(), tr = c.tracks;          // (version 20: on every device you play on)
      const tt = window.TTBoard ? window.TTBoard.load() : {};
      const D = window.Daily;
      return { c: c,
        daily: D ? { golds: D.counts().golds, streak: D.bestStreak() } : { golds: 0, streak: 0 },
        raced: Object.keys(tr).filter(function (id) { return tr[id].races > 0; }).length,
        won: Object.keys(tr).filter(function (id) { return tr[id].wins > 0; }).length,
        pbs: Object.keys(F1.TRACK_DEFS).filter(function (id) { return !!PB.get(id); }).length,
        tts: Object.keys(F1.TRACK_DEFS).filter(function (id) { return Array.isArray(tt[id]) && tt[id].length > 0; }).length };
    },
    unlock: function (ids) {
      const got = this.got(), fresh = [];
      ids.forEach(function (id) { if (ACH_BY[id] && !got[id]) { got[id] = Date.now(); fresh.push(ACH_BY[id]); } });
      if (fresh.length) {
        try { window.localStorage.setItem('topdowngp.ach', JSON.stringify(got)); } catch (e) { /* ignore */ }
        if (this.onUnlock) { try { this.onUnlock(fresh); } catch (e) { /* ignore */ } }
      }
      return fresh;
    },
    /* Unlock the counted achievements whose number has been reached. */
    refresh: function () {
      const s = this.stats(), self = this;
      return this.unlock(ACH.filter(function (a) { return a.v && a.v(s) >= self.goal(a); }).map(function (a) { return a.id; }));
    },
    /* The race feats, at the end of a race (see Career.race). */
    race: function (o, win, pod) {
      const T = F1.TRACK_DEFS[o.track] || {}, ids = [], cars = o.cars || 0, field = cars >= 6;
      if (field) {
        if (win && o.grid === 1 && o.fl) ids.push('sweep');
        if (win && o.grid >= 15) ids.push('comeback');
        if (pod && cars >= 10 && o.grid === cars) ids.push('fromback');
        if (!o.out && o.ovt >= 10) ids.push('overtaker');
        if (win && o.rain) ids.push('rain');
        if (win && T.night) ids.push('night');
        if (win && o.track === 'monaco') ids.push('monaco');
        if (win && o.track === 'monza') ids.push('monza');
        if (win && T.classic) ids.push('classic');
        if (win && o.level === 'expert') ids.push('expert');
        if (win && cars >= 22) ids.push('fullgrid');
      }
      if (!o.out && o.full) ids.push('weekend');
      this.unlock(ids);
      this.refresh();
    }
  };

  // ------------------------------------------------------------- input
  /* Driving keys can be changed in Settings: two keys for each action. Left and right Shift count as one key. */
  const KEY_ACTIONS = ['left', 'right', 'accel', 'brake', 'drs'];
  const DEFAULT_KEYS = { left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'], accel: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'], drs: ['ShiftLeft', 'Space'] };
  // keys that already have a job in the game
  const RESERVED = { Escape: 'pausing', KeyP: 'pausing', KeyM: 'the sound', KeyF: 'full screen', KeyC: 'the camera', KeyR: 'putting the car back on track',
    Tab: 'moving between buttons', Enter: 'pressing buttons' };
  function normKey(code) { return code === 'ShiftRight' ? 'ShiftLeft' : code; }
  /* Why a key cannot be a driving key (null = it can). */
  function keyBlocked(code) {
    if (RESERVED[code]) return 'That key is used for ' + RESERVED[code];
    if (/^(Control|Alt|Meta|OS)/.test(code) || /^F\d+$/.test(code) || /^(ContextMenu|CapsLock|NumLock|ScrollLock|PrintScreen|Pause)$/.test(code) || !code || code === 'Unidentified') {
      return 'That key is used by the browser or the computer';
    }
    return null;
  }
  const KEY_NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Space: 'Space', ShiftLeft: 'Shift', Comma: ',', Period: '.', Slash: '/', Semicolon: ';',
    Quote: "'", BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`', Backspace: 'Backspace', Delete: 'Del', Insert: 'Ins',
    Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', IntlBackslash: '\\', NumpadEnter: 'Num Enter', NumpadAdd: 'Num +', NumpadSubtract: 'Num -',
    NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .' };
  function keyName(code) {
    if (!code) return '—';
    if (KEY_NAMES[code]) return KEY_NAMES[code];
    let m = /^Key([A-Z])$/.exec(code); if (m) return m[1];
    m = /^Digit(\d)$/.exec(code); if (m) return m[1];
    m = /^Numpad(\d)$/.exec(code); if (m) return 'Num ' + m[1];
    return code;
  }
  /* Saved key choices, checked: two slots per action, no reserved keys, no key used twice. */
  function cleanKeys(k) {
    const out = {}, used = {};
    KEY_ACTIONS.forEach(function (a) {
      const src = k && Array.isArray(k[a]) ? k[a] : DEFAULT_KEYS[a];
      out[a] = [0, 1].map(function (i) {
        const c = typeof src[i] === 'string' ? normKey(src[i]) : null;
        if (!c || keyBlocked(c) || used[c]) return null;
        used[c] = true;
        return c;
      });
    });
    return out;
  }
  const KeyBind = {
    ACTIONS: KEY_ACTIONS,
    LABELS: { left: 'Steer left', right: 'Steer right', accel: 'Accelerate', brake: 'Brake / reverse', drs: 'DRS' },
    name: keyName, blocked: keyBlocked, norm: normKey,
    get: function (action) { return Settings.data.keys[action]; },
    /* Give an action's slot a key (null empties it). A key used elsewhere moves here. */
    set: function (action, slot, code) {
      const K = Settings.data.keys;
      if (code) KEY_ACTIONS.forEach(function (a) { for (let i = 0; i < 2; i++) if (K[a][i] === code) K[a][i] = null; });
      K[action][slot] = code || null;
      Settings.save();
    },
    reset: function () { Settings.data.keys = cleanKeys(null); Settings.save(); },
    isDefault: function () { return JSON.stringify(Settings.data.keys) === JSON.stringify(cleanKeys(null)); },
    /* 'Shift / Space' for an action ('—' when it has no key). */
    label: function (action) {
      const b = Settings.data.keys[action].filter(function (c) { return !!c; }).map(keyName);
      return b.length ? b.join(' / ') : '—';
    }
  };

  function toward(v, t, step) { return v < t ? Math.min(t, v + step) : Math.max(t, v - step); }
  const TOUCH_GAIN = 1.15;       // steering at full slide (about the same as the keyboard at its default setting)

  const Input = {
    keys: {},
    thrAt: 0,          // performance.now() when the throttle was last pressed (a key, or the GO pedal)
    steer: 0,
    resetEdge: false,
    active: false,
    // on-screen controls (phones and tablets), filled in by touch.js
    touch: { active: false, mode: 'arrows', steer: 0, dir: 0, arw: 0, held: false, out: 0, throttle: 0, brake: 0, drs: false, drsTap: false },
    init: function () {
      const self = this;
      window.addEventListener('keydown', function (e) {
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
        const code = normKey(e.code);
        if (self.active && (code === 'KeyR' || self.bound(code))) e.preventDefault();
        if (code === 'KeyR' && !e.repeat) self.resetEdge = true;
        // (when the throttle went down: your reaction time at the start of a race, see HUD.StartWatch)
        if (!e.repeat && !self.keys[code] && Settings.data.keys.accel.indexOf(code) >= 0) self.thrAt = e.timeStamp > 0 ? e.timeStamp : performance.now();
        self.keys[code] = true;
      });
      window.addEventListener('keyup', function (e) { self.keys[normKey(e.code)] = false; });
      window.addEventListener('blur', function () { self.keys = {}; });
    },
    bound: function (code) {
      const K = Settings.data.keys;
      for (let a = 0; a < KEY_ACTIONS.length; a++) { const b = K[KEY_ACTIONS[a]]; if (b[0] === code || b[1] === code) return true; }
      return false;
    },
    down: function (action) {
      const b = Settings.data.keys[action], k = this.keys;
      return !!((b[0] && k[b[0]]) || (b[1] && k[b[1]]));
    },
    sample: function (dt) {
      // a controller (pad.js): its d-pad works like the arrow keys, its stick and triggers are added below
      const p = window.Pad && window.Pad.connected() ? window.Pad.read() : null;
      const left = this.down('left') || !!(p && p.left), right = this.down('right') || !!(p && p.right);
      const target = (right ? 1 : 0) - (left ? 1 : 0);
      const rate = Settings.steerRate(), ret = rate * 1.8;
      let s = this.steer;
      if (target === 0) s = toward(s, 0, ret * dt);
      else if (s !== 0 && Math.sign(s) !== target) s = toward(s, target, (rate + ret) * dt);
      else s = toward(s, target, rate * dt);
      this.steer = s;
      const out = {
        throttle: this.down('accel') ? 1 : 0,
        brake: this.down('brake') ? 1 : 0,
        steer: s * Settings.steerGain(),
        drs: this.down('drs'),
        reset: this.resetEdge
      };
      // a controller: the stick steers directly (smoothed a little, like the slider); the triggers and DRS add to the keys
      if (p && p.on) {
        p.out = toward(p.out, p.stick, 10 * dt);
        if (target === 0 && s === 0 && p.out !== 0) out.steer = p.out * Settings.steerGain();
        if (p.throttle > out.throttle) out.throttle = p.throttle;
        if (p.brake > out.brake) out.brake = p.brake;
        if (p.drs) out.drs = true;
      } else if (p) p.out = 0;
      // phone / tablet: the arrow buttons work like the arrow keys (the steering builds up while you hold one);
      // the slider steers directly (it follows the slide almost at once). The pedals and the DRS button add to the keys.
      const t = this.touch;
      if (t.active) {
        if (t.mode === 'slide') {
          t.arw = 0;
          t.out = toward(t.out, t.held ? t.steer : 0, (t.held ? 12 : 14) * dt);
          if (target === 0 && s === 0) out.steer = t.out * TOUCH_GAIN;
        } else {
          const tr = Settings.touchRate(), tret = tr * 1.8, d = t.dir;
          let a = t.arw;
          if (d === 0) a = toward(a, 0, tret * dt);
          else if (a !== 0 && Math.sign(a) !== d) a = toward(a, d, (tr + tret) * dt);
          else a = toward(a, d, tr * dt);
          t.arw = a; t.out = a;
          if (target === 0 && s === 0) out.steer = a * Settings.touchGain();
        }
        if (t.throttle > out.throttle) out.throttle = t.throttle;
        if (t.brake > out.brake) out.brake = t.brake;
        if (t.drs || t.drsTap) out.drs = true;
        t.drsTap = false;
      }
      this.resetEdge = false;
      return out;
    }
  };

  // ------------------------------------------------------------- phone vibration
  /* Short buzzes on phones that can (Android; iPhones can't): contact, kerbs, lights out. Settings → Vibration. */
  const Haptics = {
    can: typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function',
    kerbAt: 0,
    on: function () { return this.can && Settings.data.vibrate !== 'off' && document.body.classList.contains('touch'); },
    buzz: function (p) {
      if (window.Pad && window.Pad.inUse) window.Pad.rumble(p, Math.min(1, 0.25 + p / 120));      // (version 21: a controller rumbles too)
      if (this.on()) { try { navigator.vibrate(p); } catch (e) { /* not allowed yet */ } }
    },
    // session events: lights out
    event: function (e) { if (e.k === 'lightsOut') this.buzz(90); },
    // a hit near your car (power: how hard)
    hit: function (power, dist) { if (dist < 6) this.buzz(Math.round(F1.clamp(18 + power / 120, 20, 90))); },
    // riding a kerb at speed: a quick rumble
    kerb: function (own) {
      if (!own || own.surf !== 1 || own.speed < 8) return;
      const now = performance.now();
      if (now - this.kerbAt > 95) { this.kerbAt = now; this.buzz(14); }
    }
  };

  // ------------------------------------------------------------- on-screen messages
  /* opts.from: 'eng' = your race engineer on the radio (with the radio beep, unless opts.quiet), 'rc' = race control.
     opts.sign: 'warn' / 'pen' (race control: a warning or a penalty). */
  function Messages() { this.list = []; }
  Messages.prototype.add = function (text, opts) {
    opts = opts || {};
    const now = performance.now();
    if (opts.key) this.list = this.list.filter(function (m) { return m.key !== opts.key; });
    this.list.push({ text: text, sub: opts.sub, subLines: opts.subLines, color: opts.color, subColor: opts.subColor, big: opts.big, sign: opts.sign, from: opts.from, key: opts.key, until: now + (opts.dur || 3000), start: now });
    if (this.list.length > 3) this.list.shift();
    if (opts.from === 'eng' && !opts.quiet && window.GameAudio && window.GameAudio.radio) window.GameAudio.radio();
  };
  /* A message that no longer applies (blue flags: the car has gone past) fades out now. */
  Messages.prototype.drop = function (key) {
    const end = performance.now() + 400;
    this.list.forEach(function (m) { if (m.key === key && m.until > end) m.until = end; });
  };
  Messages.prototype.active = function () {
    const now = performance.now();
    this.list = this.list.filter(function (m) { return m.until > now; });
    return this.list.map(function (m) {
      const left = m.until - now;
      return { text: m.text, sub: m.sub, subLines: m.subLines, key: m.key, color: m.color, subColor: m.subColor, big: m.big, sign: m.sign, from: m.from, age: now - m.start, alpha: Math.min(1, left / 400) };
    });
  };

  function gearFor(kmh, vf) {
    if (vf < -0.5) return 'R';
    if (kmh < 2) return 'N';
    const th = [0, 82, 122, 158, 192, 226, 262, 298];
    let g = 1;
    for (let i = 1; i < th.length; i++) if (kmh >= th[i]) g = i + 1;
    return String(g);
  }

  window.Settings = Settings;
  window.Haptics = Haptics;
  window.PB = PB;
  window.Input = Input;
  window.KeyBind = KeyBind;
  window.Career = Career;
  window.Starts = Starts;
  window.Ach = Ach;
  window.fmtPlayed = fmtPlayed;
  window.Messages = Messages;
  window.gearFor = gearFor;
})();
