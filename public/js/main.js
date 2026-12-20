/* Menus, lobby, results, pause/settings and the main loop. */
(function () {
  'use strict';
  const F1 = window.F1, Settings = window.Settings, Input = window.Input, Renderer = window.Renderer;
  const $ = function (id) { return document.getElementById(id); };

  Settings.load();
  Input.init();
  const GameAudio = window.GameAudio;
  document.querySelectorAll('#version, .ver-t').forEach(function (v) { v.textContent = 'Version ' + F1.VERSION; });
  document.querySelectorAll('.cal-note').forEach(function (n) { n.textContent = 'Pick the tracks in race order (2 to ' + Object.keys(F1.TRACK_DEFS).length + ' races).'; });   // (version 28: shorter, and not "Click" on a phone)
  GameAudio.load();
  syncSoundUI();
  // menu clicks: a rising sound for the big red buttons, a falling one for going back, a tap for the rest
  document.addEventListener('click', function (e) {
    const b = e.target.closest && e.target.closest('button, .track-card, .driver-btn');
    if (!b || b.id === 'set-engine-test') return;
    const kind = b.classList.contains('red') || b.id === 'hero-go' ? 'go' : (b.dataset.go === 'home' || /quit|menu|leave/.test(b.id)) ? 'back' : 'tap';
    GameAudio.click(kind);
  }, true);
  document.addEventListener('change', function (e) { if (e.target.matches && e.target.matches('select, input[type=checkbox]')) GameAudio.click('tap'); }, true);
  // (the ground is drawn from stored tiles when the graphics chip draws the page, see render.js)
  const R = new Renderer($('game'), { cpu: /[?&]cpu=1(&|$)/.test(location.search), tiles: 'auto' });

  let game = null;
  let replay = null;              // version 20: a replay being watched: { player, back: the race's game }
  let mode = 'menu';          // 'menu' | 'practice' | 'tt' | 'gp' | 'online' | 'daily'
  let net = null;
  let room = null;
  // (version 21: a new version of the game is only switched to on the home screen - never in a race or a room)
  if (window.App) window.App.atHome = function () { return mode === 'menu' && !room && !replay && $('home').classList.contains('active') && !$('overlay').classList.contains('hidden'); };
  let resultsTimer = null;
  let lastResults = null;
  const COND = { drafting: true, tyres: true, weather: true };     // race conditions: drafting, tyre wear, weather
  const gpOpts = Object.assign({ track: 'monza', driverId: 'NOR', aiCount: 15, aiLevel: 'medium', p1: 0, p2: 0, p3: 0, qualiLaps: 2, raceLaps: 5, teamPace: false, damage: false }, COND, Settings.data.gp || {});
  // a track id, or 'random' ("Surprise me": a random track, revealed when the session starts)
  const trackOk = function (id) { return id === 'random' || !!F1.TRACK_DEFS[id]; };
  if (!trackOk(gpOpts.track)) gpOpts.track = 'monza';
  if (!F1.isAILevel(gpOpts.aiLevel)) gpOpts.aiLevel = 'medium';      // (version 25: no Easy any more - the old Medium is now called Easy)
  let gp = null;               // current Grand Prix weekend { opts, aiDrivers, grid, stages, idx, champ }
  let reconnect = null;        // (version 21, online) waiting for a dropped connection to come back: { code, timer }
  const champOpts = Object.assign({ driverId: 'NOR', aiCount: 15, aiLevel: 'medium', p1: 0, p2: 0, p3: 0, qualiLaps: 2, raceLaps: 5, teamPace: false, damage: false,
    calendar: ['silverstone', 'spa', 'monza', 'interlagos', 'abudhabi'] }, COND, Settings.data.champ || {});
  if (!F1.isAILevel(champOpts.aiLevel)) champOpts.aiLevel = 'medium';
  /* The condition switches on a setup screen (prefix-draft / -tyres / -weather / -damage) for an options object. */
  function condInit(prefix, o) {
    [['draft', 'drafting'], ['tyres', 'tyres'], ['weather', 'weather'], ['damage', 'damage']].forEach(function (k) {
      const box = document.getElementById(prefix + '-' + k[0]);
      if (!box) return;
      box.checked = k[1] === 'damage' ? o.damage === true : o[k[1]] !== false;     // (version 21: damage is off unless turned on)
      box.onchange = function () { o[k[1]] = this.checked; };
    });
  }
  /* Version 20: the Team pace switch (Grand Prix, Championship): off unless turned on. */
  function paceInit(prefix, o) {
    const box = document.getElementById(prefix + '-teampace');
    box.checked = o.teamPace === true;
    box.onchange = function () { o.teamPace = this.checked; };
  }
  champOpts.calendar = (champOpts.calendar || []).filter(function (id) { return F1.TRACK_DEFS[id]; });
  const STAGE_NAME = { p1: 'Practice 1', p2: 'Practice 2', p3: 'Practice 3', quali: 'Qualifying', race: 'Race' };
  let resultsCtx = 'online';   // which buttons the results screen shows
  let standingsCtx = 'local';  // standings screen: 'local' (your championship) or 'online' (the room's season)
  let season = null;           // online championship of the room you are in (from the server)

  /* This browser's private id: an online season knows you by it when you come back. */
  function myToken() {
    let t = null;
    try { t = window.localStorage.getItem('topdowngp.pid'); } catch (e) { /* ignore */ }
    if (!t || t.length < 8) {
      t = '';
      const c = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      for (let i = 0; i < 20; i++) t += c[Math.floor(Math.random() * c.length)];
      try { window.localStorage.setItem('topdowngp.pid', t); } catch (e) { /* ignore */ }
    }
    return t;
  }
  /* The online season you host, kept in this browser so it can carry on another day:
     { code, key, season, at }. Removed when the season ends. */
  const OnlineSeason = {
    load: function () {
      try {
        const o = JSON.parse(window.localStorage.getItem('topdowngp.onlineSeason') || 'null');
        return o && o.code && o.key && o.season && Array.isArray(o.season.calendar) && !o.season.done ? o : null;
      } catch (e) { return null; }
    },
    save: function (o) { try { window.localStorage.setItem('topdowngp.onlineSeason', JSON.stringify(o)); } catch (e) { /* ignore */ } },
    clear: function () { try { window.localStorage.removeItem('topdowngp.onlineSeason'); } catch (e) { /* ignore */ } }
  };
  /* A friend's season you are racing in, remembered so you can come back without the invite link:
     { code, host, played, of, at }. Forgotten after 45 days, or when the season is over. */
  const FriendSeason = {
    load: function () {
      try {
        const o = JSON.parse(window.localStorage.getItem('topdowngp.joinedSeason') || 'null');
        return o && /^[A-Z0-9]{4}$/.test(o.code || '') && Date.now() - (o.at || 0) < 45 * 86400000 ? o : null;
      } catch (e) { return null; }
    },
    save: function (o) { try { window.localStorage.setItem('topdowngp.joinedSeason', JSON.stringify(o)); } catch (e) { /* ignore */ } },
    clear: function () { try { window.localStorage.removeItem('topdowngp.joinedSeason'); } catch (e) { /* ignore */ } }
  };

  // ------------------------------------------------------------- helpers
  /* Clicking (or tapping) the dark area around a box closes it, as its back / close button would. Only a click that
     both starts and ends outside the box counts (dragging a slider and letting go outside it does not close it). */
  function closeDropdowns() { if (window.Dropdown) window.Dropdown.closeAll(); }
  function clickOutside(backdrop, isOutside, fn) {
    let downOut = false;
    backdrop.addEventListener('pointerdown', function (e) { downOut = isOutside(e.target); });
    backdrop.addEventListener('click', function (e) {
      const ok = downOut && isOutside(e.target);
      downOut = false;
      if (ok) fn(e);
    });
  }
  /* Version 21: a slider's filled part (the team colour up to the knob). */
  function rangeFill(r) { const lo = Number(r.min) || 0, hi = Number(r.max) || 100; r.style.setProperty('--p', ((Number(r.value) - lo) / ((hi - lo) || 1) * 100) + '%'); }
  document.addEventListener('input', function (e) { if (e.target && e.target.type === 'range') rangeFill(e.target); }, true);
  // (version 22: the pages outside Career - the 2026 grid there, whatever way you came from a career)
  const NO_SEATS = { home: 1, practice: 1, tt: 1, daily: 1, career: 1, gp: 1, champ: 1, online: 1, lobby: 1 };
  function show(id) {
    if (id && NO_SEATS[id]) window.CareerMode.clear();
    // (version 20: the replay closes for any page; it is let go for any page but the race's podium and results)
    if (id && replay) endReplay(false);
    if (id && id !== 'results' && id !== 'podium') { window.Replay.drop(); if (lastResults) lastResults.chart = null; }   // (version 21: the race charts go too)
    document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
    if (id && $(id)) $(id).querySelectorAll('input[type=range].fill').forEach(rangeFill);
    $('overlay').classList.toggle('hidden', !id);
    $('overlay').classList.toggle('at-home', id === 'home');   // (the home screen's own spacing: see the style sheet)
    Input.active = !id && $('pause').classList.contains('hidden');
    if (!id && document.activeElement && document.activeElement.blur) document.activeElement.blur();
    updatePauseBtn();
  }
  function updatePauseBtn() {
    const inGame = mode !== 'menu' && $('overlay').classList.contains('hidden') && $('pause').classList.contains('hidden') && $('dres').classList.contains('hidden') && game && game.kind !== 'attract' && game.kind !== 'replay';
    $('pausebtn').classList.toggle('hidden', !inGame);
    // the sound button: on the home screen and while driving (next to the pause button)
    // (version 21: the home screen has its own, in its top bar)
    $('soundbtn').classList.toggle('hidden', !inGame);
    $('soundbtn').classList.toggle('ingame', !!inGame);
    $('fsbtn').classList.toggle('hidden', !fsSupported || !inGame);
    $('fsbtn').classList.toggle('ingame', !!inGame);
    // the on-screen controls (phones and tablets) are up while you drive; with the pause menu open in an offline session
    // (everything frozen) they keep any finger that is still resting on them, so a thumb kept on the gas carries on at
    // "go". Online the session keeps running behind the menu, so there they let go as before.
    const paused = mode !== 'menu' && game && game.kind === 'local' && !$('pause').classList.contains('hidden');
    window.TouchUI.show(!!inGame, !!inGame || (mode === 'online' && !!room), paused);
  }
  /* Full screen (button or F): the game fills the whole screen, without the browser's bars. */
  const fsSupported = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function toggleFullscreen() {
    const de = document.documentElement;
    const fail = function () { toast('Full screen is not available here'); };
    try {
      const going = !fsElement();
      const p = going ? (de.requestFullscreen || de.webkitRequestFullscreen).call(de) : (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      if (p && p.catch) p.catch(fail);
      // on a phone, full screen also turns the picture sideways where the phone allows it
      if (going && Input.touch.active && window.screen && window.screen.orientation && window.screen.orientation.lock) {
        const lock = function () { try { const q = window.screen.orientation.lock('landscape'); if (q && q.catch) q.catch(function () { /* not allowed here */ }); } catch (e) { /* not supported */ } };
        if (p && p.then) p.then(lock, function () { /* no full screen */ }); else lock();
      }
    } catch (e) { fail(); }
  }
  /* Phones and tablets: before a session, ask to play in full screen (the browser's bars squash the game).
     iPhones cannot go full screen in the browser: there the notice explains Add to Home Screen instead. */
  let fsNext = null, lobbyNoticeShown = false;
  function standalone() {
    return window.navigator.standalone === true || !!(window.matchMedia && window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches);
  }
  function fsGate(next) {
    if (!Input.touch.active || fsElement() || standalone() || Settings.data.fsNotice === false) { next(); return; }
    fsNext = next;
    const ios = !fsSupported && /iPhone|iPod|iPad|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
    $('fsn-title').textContent = fsSupported ? 'Play in full screen' : ios ? 'Add the game to your Home Screen' : 'Use the whole screen';
    $('fsn-text').textContent = fsSupported
      ? 'For the best experience, play in full screen. Without it, the browser\'s bars squash the game and some of the screen may be hidden.'
      : ios ? 'iPhones don\'t allow full screen in the browser. For the best experience, tap Share, then Add to Home Screen, and open Top-Down GP from there. Without it, the browser\'s bars squash the game and some of the screen may be hidden.'
        : 'This browser can\'t go full screen. For the best experience, hide the browser\'s bars or add the game to your home screen: without that, some of the screen may be hidden.';
    $('fsn-go').classList.toggle('hidden', !fsSupported);
    $('fsn-skip').textContent = fsSupported ? 'Continue anyway' : 'Continue';
    $('fsn-never').checked = false;
    $('fsnotice').classList.remove('hidden');
  }
  /* go = true: full screen first, then on. null (a click outside the box): back to where you were, nothing starts. */
  function fsNoticeClose(go) {
    $('fsnotice').classList.add('hidden');
    if ($('fsn-never').checked) { Settings.data.fsNotice = false; Settings.save(); }
    const next = fsNext;
    fsNext = null;
    if (go === null) return;
    if (go && fsSupported && !fsElement()) toggleFullscreen();
    if (next) next();
  }
  /* Version 27: the game opened on a phone held upright - it works best sideways. Rotate: full screen, turned sideways
     where the phone allows it (an iPhone doesn't let a website turn its screen: there the button is OK). Turning the
     phone closes it too. Every time the game opens upright, unless "Don't show this again" was ticked (on this phone). */
  function rotNotice() {
    const touch = !!(window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches);
    const upright = window.innerHeight > window.innerWidth && window.innerWidth < 600;
    if (!touch || !upright || Settings.data.rotNotice === false) return;
    if (params.get('debug') === '1' && params.get('rotate') !== '1') return;      // (the tests: only when asked for)
    $('rn-go').textContent = fsSupported ? 'Rotate' : 'OK';
    $('rn-never').checked = false;
    $('rotnotice').classList.remove('hidden');
  }
  function rotClose(go) {
    if ($('rotnotice').classList.contains('hidden')) return;
    $('rotnotice').classList.add('hidden');
    if ($('rn-never').checked) { Settings.data.rotNotice = false; Settings.save(); }
    if (go && fsSupported && !fsElement()) toggleFullscreen();
  }
  $('rn-go').addEventListener('click', function () { rotClose(true); });
  $('rn-skip').addEventListener('click', function () { rotClose(false); });
  window.addEventListener('resize', function () { if (window.innerWidth > window.innerHeight) rotClose(false); });
  $('fsn-go').addEventListener('click', function () { fsNoticeClose(true); });
  $('fsn-skip').addEventListener('click', function () { fsNoticeClose(false); });
  clickOutside($('fsnotice'), function (t) { return t === $('fsnotice'); }, function () { fsNoticeClose(null); });
  function syncFsUI() {
    const on = !!fsElement();
    $('fsbtn').classList.toggle('on', on);
    $('fsbtn').querySelector('.lbl').textContent = on ? 'Exit full screen' : Input.touch.active ? 'Full screen' : 'Full screen (F)';
    $('pause-fs').textContent = on ? 'Exit full screen' : 'Full screen';
    $('fsbtn').querySelector('button').setAttribute('aria-label', on ? 'Exit full screen (F)' : 'Full screen (F)');
    $('home-fs').classList.toggle('on', on);
    $('home-fs').classList.toggle('hidden', !fsSupported);
    $('home-fs').setAttribute('aria-label', on ? 'Exit full screen (F)' : 'Full screen (F)');
    $('home-fs').title = on ? 'Exit full screen (F)' : 'Full screen (F)';
  }
  document.addEventListener('fullscreenchange', syncFsUI);
  document.addEventListener('webkitfullscreenchange', syncFsUI);
  /* Show the real sound state everywhere it appears. */
  function syncSoundUI() {
    const muted = !!GameAudio.vol.muted;
    $('soundbtn').classList.toggle('muted', muted);
    $('soundbtn').querySelector('button').setAttribute('aria-pressed', muted ? 'true' : 'false');
    $('soundbtn').querySelector('.lbl').textContent = (muted ? 'Sound off' : 'Sound on') + (Input.touch.active ? '' : ' (M)');
    if ($('set-mute')) $('set-mute').checked = muted;
    $('home-snd').classList.toggle('muted', muted);
    $('home-snd').setAttribute('aria-pressed', muted ? 'true' : 'false');
    $('home-snd').title = muted ? 'Sound off: turn it on (M)' : 'Sound on: turn it off (M)';
  }
  function toggleSound() {
    const muted = GameAudio.toggleMute();
    syncSoundUI();
    toast(muted && !Input.touch.active ? 'Sound off (M to turn it back on)' : muted ? 'Sound off' : 'Sound on');
  }
  let toastT = null;
  function toast(msg, ms) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.toggle('high', mode !== 'menu' && !!game && game.kind !== 'attract');   // above the dashboard while driving
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(function () { t.classList.remove('show'); }, ms || 2600);
  }
  // (text put into HTML next to a flag: country names, round codes)
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function teamColor(t) { return F1.teamUiColor(t); }

  function startAttract(forceMid) {
    // the race behind the menus: on the track you have just raced (it is ready, so no wait), otherwise a random one
    const ids = Object.keys(F1.TRACK_DEFS);
    const was = game && game.T && F1.TRACK_DEFS[game.T.id] ? game.T.id : null;
    const id = was || ids[Math.floor(Math.random() * ids.length)];
    game = new window.LocalGame({ attract: true, type: 'practice', track: id, aiCount: 12, aiLevel: 'hard', collisions: true });
    keepTracks(id);
    // about half the time the race is already under way (somewhere mid-race, cars fighting for places); otherwise it
    // starts from the grid. Either way the camera follows a car in the thick of it.
    const mid = typeof forceMid === 'boolean' ? forceMid : Math.random() < 0.5;
    if (mid) { game.placeMidRace(); for (let i = 0; i < 150; i++) game.step(true); game.fx.length = 0; }    // (2.5 s to settle)
    game.pickAttractCar(!mid);
    R.resetEffects();
  }
  /* Only the tracks in use stay built in memory: the one on screen and the one before it (your statistics and best
     laps are saved separately). Going back to another track builds it again. */
  let tracksInUse = [];
  function keepTracks(id) {
    tracksInUse = [id].concat(tracksInUse.filter(function (t) { return t !== id; })).slice(0, 2);
    F1.forgetTracks(tracksInUse);
    R.keepTracks(tracksInUse);
  }

  // ---- getting a track ready
  /* Pressing Start: the first time a track is used, its shapes have to be built, which takes a moment (longer on a
     phone). A card with the track shows meanwhile instead of a frozen screen. A track that is ready already (a
     restart, the next session of a weekend) starts at once. go() starts the session. */
  const LC = { on: false, ready: false, tok: 0, at: 0, frames: 0, t: null };
  function withTrack(id, go) {
    const tok = ++LC.tok;
    if (!F1.TRACK_DEFS[id] || (F1.trackBuilt(id) && R.hasTrack(id) && !R.pixiNeeds(id))) { if (LC.on) hideLoadCard(true); go(); return; }
    const T0 = F1.trackOutline(id);
    $('lc-name').textContent = T0.name;
    $('lc-sub').innerHTML = window.Flags.svg(T0.country) + esc(T0.country) + ' · ' + (T0.length / 1000).toFixed(3) + ' km';
    $('lc-fill').style.width = '12%';
    clearTimeout(LC.t);
    $('loadcard').classList.remove('hidden', 'gone');
    LC.on = true; LC.ready = false; LC.at = performance.now(); LC.frames = 0;
    Renderer.trackPreview($('lc-map'), T0);
    // one piece of work at a time, each after the card has been put on the screen
    const later = function (fn) { requestAnimationFrame(function () { setTimeout(function () { if (tok === LC.tok) fn(); }, 0); }); };
    later(function () {
      const T = F1.getTrack(id);              // the track itself: its shape, racing line and run-off
      $('lc-fill').style.width = '55%';
      later(function () {
        R.prep(T);                            // what is drawn: grass, gravel, kerbs, trees and buildings, the pit lane
        graphicsChip();                       // (and, the first time, whether the browser draws with the graphics chip)
        // (version 33, with ?engine=pixi: the new engine's blocks for this track, made in steps while the card shows -
        // the bar moves on as they are made; never more than 20 s: today's drawing stands in until they are ready)
        let fin = false;
        const finish = function () {
          if (fin) return;
          fin = true;
          $('lc-fill').style.width = '100%';
          later(function () { LC.ready = true; go(); });
        };
        R.pixiPrep(T, finish, function (f) { if (!fin && tok === LC.tok) $('lc-fill').style.width = Math.round(55 + 45 * f) + '%'; });
        setTimeout(finish, 20000);
      });
    });
  }
  /* The card goes once the session's first picture is on the screen (and has been up long enough to read). */
  function loadCardFrame(now) {
    if (!LC.on || !LC.ready || LC.t) return;
    if (++LC.frames >= 2 && now - LC.at >= 350) hideLoadCard(false);
  }
  function hideLoadCard(now) {
    clearTimeout(LC.t); LC.t = null;
    if (now) { LC.on = false; $('loadcard').classList.add('hidden'); return; }
    $('loadcard').classList.add('gone');
    LC.t = setTimeout(function () { LC.t = null; LC.on = false; $('loadcard').classList.add('hidden'); }, 200);
  }
  function cancelLoading() { LC.tok++; onlineLoading = null; if (LC.on) hideLoadCard(true); }
  /* The Rejoin season button (home screen) and the season box (online screen), when you host a season. */
  function updateSeasonButtons() {
    const sv = OnlineSeason.load(), fr = sv ? null : FriendSeason.load();
    $('home-rejoin').classList.toggle('hidden', !sv && !fr);
    $('online-season').classList.toggle('hidden', !sv && !fr);
    if (sv) {
      const n = sv.season.rounds.length, of = sv.season.calendar.length, next = F1.TRACK_DEFS[sv.season.calendar[n]];
      $('home-rejoin-sub').textContent = 'Round ' + (n + 1) + ' of ' + of + (next ? ' · ' + next.name : '') + ' · room ' + sv.code;
      $('os-title').textContent = 'Your online championship';
      $('os-sub').textContent = (n ? n + ' of ' + of + ' races done' : 'Not started yet') + (next ? ' · next: ' + next.name : '') + ' · room ' + sv.code;
      $('os-end').textContent = 'End season';
    } else if (fr) {
      // a friend's season you are racing in
      const who = fr.host ? fr.host + "'s season" : 'Online season';
      $('home-rejoin-sub').textContent = who + (fr.of ? ' · round ' + Math.min(fr.of, (fr.played || 0) + 1) + ' of ' + fr.of : '') + ' · room ' + fr.code;
      $('os-title').textContent = fr.host ? fr.host + "'s championship" : 'Online championship';
      $('os-sub').textContent = 'You are racing in this season' + (fr.of ? ' · ' + (fr.played || 0) + ' of ' + fr.of + ' races done' : '') + ' · room ' + fr.code;
      $('os-end').textContent = 'Remove';
    }
  }
  function goHome() {
    netBack();
    rememberSession();
    window.CareerMode.clear();             // (version 21: a career's swapped seats only count in the career)
    PlayTime.flush();
    if (window.Account.cloudSync) window.Account.cloudSync('home');
    cancelLoading();
    lobbyNoticeShown = false;
    $('fsnotice').classList.add('hidden');
    $('busy').classList.add('hidden');
    $('confirm').classList.add('hidden');
    $('hostaway').classList.add('hidden');
    $('msgmenu').classList.add('hidden');
    $('msgpop').innerHTML = '';
    confirmAction = null;
    stopDaily();
    season = null;
    updateSeasonButtons();
    updateDailyButton();
    mode = 'menu';
    gp = null;
    clearInterval(resultsTimer);
    $('pause').classList.add('hidden');
    $('settings').classList.add('hidden');
    startAttract();
    show('home');
    Home.refresh();
    askWhichSave();                        // (version 27: two careers or championships - asked on the menu)
    smoothTip();
    if (window.App) window.App.home();     // (version 21: a new version waiting - switch to it now, on the home screen)
  }

  // ------------------------------------------------------------- shared widgets
  // (the cards show each track's outline only: the whole track is built when a session starts)
  // surprise: a "Surprise me" card first (id 'random')
  function buildDrivers(container, opts) {
    container.innerHTML = '';
    F1.TEAMS.forEach(function (team) {
      const card = el('div', 'team-card');
      card.style.setProperty('--team', teamColor(team));
      const top = el('div', 'team-top');
      const cv = el('canvas');
      top.append(el('div', 'team-name', team.name), cv);
      card.appendChild(top);
      F1.DRIVERS.filter(function (d) { return d.team === team.id; }).forEach(function (d) {
        const b = el('button', 'driver-btn' + (d.id === opts.selected ? ' on' : ''));
        b.dataset.id = d.id;
        b.append(el('span', 'num', '#' + d.number), el('span', 'dname', d.name));
        const taker = opts.takenBy && opts.takenBy[d.id];
        if (taker) { b.appendChild(el('span', 'taken', taker)); b.disabled = true; }
        b.addEventListener('click', function () {
          container.querySelectorAll('.driver-btn').forEach(function (x) { x.classList.toggle('on', x.dataset.id === d.id); });
          opts.onPick(d.id);
        });
        card.appendChild(b);
      });
      container.appendChild(card);
      requestAnimationFrame(function () { Renderer.carPreview(cv, team); });
    });
  }

  // ------------------------------------------------------------- the track and driver pickers
  /* The setup pages show the track (or a championship's calendar) and your driver as one card each; choosing opens a
     picker over the page: every track, in two groups (the 2026 calendar, then the classic tracks) with filters, or
     every driver. A calendar is picked in the same picker: several tracks, in race order. */
  const Picker = {
    onClose: null,
    open: function (title, wide) {
      $('picker-title').textContent = title;
      $('picker-body').innerHTML = ''; $('picker-chips').innerHTML = ''; $('picker-foot').innerHTML = '';
      $('picker-chips').classList.add('hidden'); $('picker-foot').classList.add('hidden');
      $('picker').querySelector('.picker-box').classList.toggle('drivers-mode', !wide);
      $('picker').classList.remove('hidden');
      $('picker-body').scrollTop = 0;
      setTimeout(function () { $('picker-x').focus({ preventScroll: true }); }, 30);
    },
    close: function () {
      if ($('picker').classList.contains('hidden')) return;
      $('picker').classList.add('hidden');
      const f = this.onClose; this.onClose = null;
      if (f) f();
    },
    isOpen: function () { return !$('picker').classList.contains('hidden'); }
  };
  $('picker-x').addEventListener('click', function () { Picker.close(); });
  $('picker').addEventListener('click', function (e) { if (e.target === this) Picker.close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && Picker.isOpen()) { e.stopPropagation(); Picker.close(); } }, true);

  /* A track's card: its picture, name, length and country, and your PB there (your best lap in any mode but the daily
     challenges). */
  function trackCard(id, tt) {
    const T = F1.trackOutline(id), b = el('button', 'track-card'), cv = el('canvas');
    b.type = 'button';
    // (version 24: your PB in Time Trial & Practice too, as everywhere - it showed your best time trial lap)
    const pb = window.PB.get(id), line = pb ? 'PB ' + F1.fmtLap(pb.t) : tt ? 'No time yet' : 'No personal best yet', none = !pb;
    const tp = el('div', 'tpb' + (none ? ' none' : ''), line);
    const tl = el('div', 'tlen'); tl.innerHTML = '<span class="tkm">' + (T.length / 1000).toFixed(3) + ' km</span><span class="tco">' + window.Flags.svg(T.country) + esc(T.country) + '</span>';
    b.append(cv, el('div', 'tname', T.name), tl, tp);
    if (T.night) b.appendChild(el('span', 'night-badge', 'Night'));
    b.dataset.id = id;
    requestAnimationFrame(function () { Renderer.trackPreview(cv, T); });
    return b;
  }
  function surpriseCard() {
    const b = el('button', 'track-card surprise');
    b.type = 'button';
    b.append(el('div', 'q', '?'), el('div', 'tname', 'Surprise me'), el('div', 'tlen', 'A random track'), el('div', 'tpb none', 'Revealed when you start'));
    b.dataset.id = 'random';
    return b;
  }
  /* o: { selected, surprise, tt, onPick(id) } for one track; { calendar: [ids], onChange() } for a calendar */
  function openTrackPicker(o) {
    const multi = !!o.calendar, ids = Object.keys(F1.TRACK_DEFS);
    const classic = function (id) { return !!F1.TRACK_DEFS[id].classic; };
    const special = function (id) { return !!F1.TRACK_DEFS[id].special; };      // (version 26: the Specials)
    const timed = function (id) { return !!window.PB.get(id); };
    let filter = 'all';
    Picker.open(multi ? 'Choose your calendar' : 'Choose a track', true);
    const chips = $('picker-chips'), body = $('picker-body'), foot = $('picker-foot');
    chips.classList.remove('hidden');
    // (version 28: a 2027 calendar filter; choosing a calendar, the 2026 and 2027 filters also pick that whole season,
    // in race order - the buttons for that at the bottom are gone)
    const seasons = { calendar: F1.calendarTracks, y27: F1.calendar2027 };
    [['all', 'All'], ['calendar', '2026 calendar'], ['y27', '2027 calendar'], ['classic', 'Classic tracks'], ['special', 'Specials'], ['night', 'Night races'], ['notime', 'No time yet']].forEach(function (c) {
      const b = el('button', 'chip' + (c[0] === filter ? ' on' : ''), c[1]);
      b.type = 'button';
      if (multi && seasons[c[0]]) { b.id = c[0] === 'y27' ? 'picker-2027' : 'picker-2026'; b.title = 'Every race of the ' + c[1] + ', in race order'; }
      b.addEventListener('click', function () {
        filter = c[0]; chips.querySelectorAll('.chip').forEach(function (x) { x.classList.toggle('on', x === b); }); draw();
        if (multi && seasons[c[0]]) { o.calendar.length = 0; Array.prototype.push.apply(o.calendar, seasons[c[0]]()); mark(); o.onChange(); }
      });
      chips.appendChild(b);
    });
    const mark = function () {
      if (!multi) return;
      body.querySelectorAll('.track-card').forEach(function (b) {
        const k = o.calendar.indexOf(b.dataset.id);
        b.classList.toggle('on', k >= 0);
        const old = b.querySelector('.round-badge'); if (old) old.remove();
        if (k >= 0) b.appendChild(el('span', 'round-badge', String(k + 1)));
      });
      const n = o.calendar.length;
      $('picker-n').textContent = n ? n + (n === 1 ? ' race' : ' races') : 'Pick the tracks in race order';   // (version 28: shorter)
      $('picker-done').disabled = n < 2;
      $('picker-done').textContent = n < 2 ? 'Pick at least 2' : 'Done';
    };
    const draw = function () {
      body.innerHTML = '';
      let groups;
      if (filter === 'calendar') groups = [['2026 calendar', ids.filter(function (id) { return !classic(id) && !special(id); })]];
      else if (filter === 'y27') groups = [['2027 calendar', F1.calendar2027()]];
      else if (filter === 'classic') groups = [['Classic tracks', ids.filter(classic)]];
      else if (filter === 'special') groups = [['Specials', ids.filter(special)]];
      else if (filter === 'night') groups = [['Night races', ids.filter(function (id) { return F1.TRACK_DEFS[id].night; })]];
      else if (filter === 'notime') groups = [[o.tt ? 'No time trial lap yet' : 'No personal best yet', ids.filter(function (id) { return !timed(id); })]];
      // (all: Bahrain 2 next to Bahrain 1)
      else groups = [['2026 calendar', ids.filter(function (id) { return (!classic(id) && !special(id)) || id === 'bahrainouter'; })], ['Classic tracks', ids.filter(function (id) { return classic(id) && id !== 'bahrainouter'; })],
        ['Specials', ids.filter(special)]];
      groups.forEach(function (g, gi) {
        body.appendChild(el('div', 'pk-head', g[0]));
        const grid = el('div', 'pk-grid');
        if (gi === 0 && filter === 'all' && o.surprise) grid.appendChild(surpriseCard());
        g[1].forEach(function (id) { grid.appendChild(trackCard(id, o.tt)); });
        if (!g[1].length) grid.appendChild(el('div', 'pk-empty', 'None'));
        body.appendChild(grid);
      });
      body.querySelectorAll('.track-card').forEach(function (b) {
        const id = b.dataset.id;
        if (!multi && id === o.selected) b.classList.add('on');
        b.addEventListener('click', function () {
          if (!multi) { Picker.close(); o.onPick(id); return; }
          const k = o.calendar.indexOf(id);
          if (k >= 0) o.calendar.splice(k, 1); else o.calendar.push(id);
          mark(); o.onChange();
        });
      });
      mark();
    };
    if (multi) {
      foot.classList.remove('hidden');
      const n = el('span', 'pk-n'); n.id = 'picker-n';
      const none = el('button', 'btn small ghost', 'Clear'); none.type = 'button'; none.id = 'picker-clear';
      const done = el('button', 'btn red', 'Done'); done.type = 'button'; done.id = 'picker-done';
      none.addEventListener('click', function () { o.calendar.length = 0; mark(); o.onChange(); });
      done.addEventListener('click', function () { Picker.close(); });
      foot.append(n, none, done);
    }
    draw();
  }
  function openDriverPicker(o) {
    Picker.open(o.title || 'Choose your driver', false);
    const box = el('div', 'drivers');
    $('picker-body').appendChild(box);
    buildDrivers(box, { selected: o.selected, takenBy: o.takenBy, onPick: function (id) { Picker.close(); o.onPick(id); } });
  }
  /* The card of the chosen track on a setup page (or none yet: then the card asks you to choose one). Version 21: a
     big map, the name and flag, the country, length and your best, and the Change track and Surprise me buttons. */
  function showTrackPick(pre, id, o) {
    const box = $(pre + '-trackpick');
    box.innerHTML = '';
    box.classList.toggle('empty', !id);
    const map = el('div', 'tmap'), nm = el('div', 'tname'), facts = el('div', 'tfacts'), btns = el('div', 'tbtns');
    if (!id) {
      map.appendChild(el('div', 'pq plus', '+'));
      nm.appendChild(el('b', null, 'Choose a track'));
      facts.textContent = Object.keys(F1.TRACK_DEFS).length + ' circuits, or let the game choose';
    } else if (id === 'random') {
      map.appendChild(el('div', 'pq', '?'));
      nm.appendChild(el('b', null, 'Surprise me'));
      facts.textContent = 'A random track, revealed when you start';
    } else {
      const T = F1.trackOutline(id), pb = window.PB.get(id), cv = el('canvas', 'pmap');
      map.appendChild(cv);
      const fl = el('span', 'tflag');
      fl.innerHTML = window.Flags.svg(T.country);
      nm.append(el('b', null, T.name), fl);
      facts.append(el('span', null, T.country), el('span', null, (T.length / 1000).toFixed(3) + ' km'));
      if (T.night) facts.appendChild(el('span', null, 'Night race'));
      let best = pb ? pb.t : null;
      if (best) { const sp = el('span', 'tbest', 'Your PB: '); sp.appendChild(el('em', null, F1.fmtLap(best))); facts.appendChild(sp); }
      requestAnimationFrame(function () { Renderer.trackPreview(cv, T, { lw: 4.5 }); });
    }
    const change = el('button', 'btn small' + (id ? '' : ' red'), id ? 'Change track' : 'Choose a track');
    change.type = 'button';
    btns.appendChild(change);
    if (o.surprise) {
      const sb = el('button', 'btn small surprise-btn' + (id === 'random' ? ' on' : ''));
      sb.type = 'button';
      sb.title = 'A random track, revealed when you start';
      sb.setAttribute('aria-pressed', id === 'random' ? 'true' : 'false');
      sb.setAttribute('data-pad', '');
      sb.append(el('b', null, '?'), document.createTextNode(' Surprise me'));
      sb.addEventListener('click', function (e) { e.stopPropagation(); o.onPick('random'); });
      btns.appendChild(sb);
    }
    box.append(map, nm, facts, btns);
    box.onclick = function () { openTrackPicker(o); };
    box.onkeydown = function (e) { if (e.target === box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTrackPicker(o); } };
  }
  /* A championship's calendar on its setup page: how many races and the tracks in order, with their flags. */
  function showCalendarPick(cal, o, boxId) {
    const box = $(boxId || 'champ-trackpick');
    box.innerHTML = '';
    box.classList.toggle('empty', !cal.length);
    const top = el('div', 'ctop'), list = el('div', 'clist'), btns = el('div', 'tbtns');
    top.append(el('h3', null, 'Your calendar'), el('span', null, cal.length ? cal.length + (cal.length === 1 ? ' race' : ' races') : ''));
    if (!cal.length) list.appendChild(el('p', 'cempty', 'Pick 2 or more tracks, in race order.'));   // (version 28: shorter)
    else {
      // (version 28: as many tracks as fit in the room the box has - beside the settings it is as tall as they are -
      // with "+N more" in the last place; until it is laid out, and in one column, up to 16)
      const fill = function (n) {
        list.innerHTML = '';
        cal.slice(0, n).forEach(function (id, i) {
          const d = F1.TRACK_DEFS[id], row = el('div', 'citem'), f = el('span', 'tflag');
          f.innerHTML = window.Flags.svg(d.country);
          row.append(el('i', null, String(i + 1)), f, el('span', 'cn', d.short || d.name));
          list.appendChild(row);
        });
        if (cal.length > n) list.appendChild(el('div', 'citem more', '+' + (cal.length - n) + ' more'));
      };
      let shown = cal.length > 16 ? 15 : cal.length;
      fill(shown);
      const fit = function () {
        if (!list.isConnected || !list.firstElementChild) return;
        const rowH = list.firstElementChild.getBoundingClientRect().height;
        if (!rowH) return;
        const slots = Math.floor((list.clientHeight + 1) / rowH) * 2;
        const n = cal.length <= slots ? cal.length : Math.max(1, slots - 1);
        if (n !== shown && slots >= 2) { shown = n; fill(n); }
      };
      requestAnimationFrame(fit);
      if (box.calFit) box.calFit.disconnect();
      if (window.ResizeObserver) { box.calFit = new ResizeObserver(fit); box.calFit.observe(list); }
    }
    const change = el('button', 'btn small' + (cal.length ? '' : ' red'), cal.length ? 'Change tracks' : 'Choose the tracks');
    change.type = 'button';
    const y26 = el('button', 'btn small', '2026 calendar');
    y26.type = 'button';
    y26.title = 'Every track of the 2026 calendar, in order';
    y26.setAttribute('data-pad', '');
    y26.addEventListener('click', function (e) { e.stopPropagation(); o.calendar.length = 0; Array.prototype.push.apply(o.calendar, F1.calendarTracks()); o.onChange(); });
    btns.append(change, y26);
    box.append(top, list, btns);                    // (version 28: no line about the points and rivals - not needed)
    box.onclick = function () { openTrackPicker(o); };
    box.onkeydown = function (e) { if (e.target === box && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openTrackPicker(o); } };
  }
  /* The card of your driver (or your car, in a time trial): the car, number, name and team. */
  function showDriverPick(pre, driverId, onPick, title) {
    const box = $(pre + '-driverpick'), d = F1.driver(driverId) || F1.DRIVERS[0], team = F1.team(d.team);
    box.innerHTML = '';
    box.style.setProperty('--team', teamColor(team));
    const cv = el('canvas', 'pcar'), info = el('div', 'pinfo'), top = el('span', 'dteam');
    top.append(el('span', 'num', '#' + d.number + ' '), document.createTextNode(team.name));
    info.append(top, el('b', null, d.name));
    const btn = el('button', 'btn small', 'Change');
    btn.type = 'button';
    box.append(cv, info, btn);
    requestAnimationFrame(function () { Renderer.carPreview(cv, team); });
    const open = function () { openDriverPicker({ title: title, selected: d.id, onPick: function (id) { onPick(id); showDriverPick(pre, id, onPick, title); } }); };
    box.onclick = open;
    box.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } };
  }
  /* The Start button of a setup page (and its copy in the bar at the bottom on narrow screens): until a track is chosen
     it says so, and opens the picker. */
  function setStart(pre, ready, label, choose) {
    [$(pre + '-start'), document.querySelector('[data-start="' + pre + '-start"]')].forEach(function (b) {
      if (!b) return;
      b.textContent = ready ? label : choose;
      b.classList.toggle('choose', !ready);
    });
  }
  document.querySelectorAll('[data-start]').forEach(function (b) { b.addEventListener('click', function () { $(b.dataset.start).click(); }); });

  function segInit(container, value, onPick) {
    container.querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.v === value);
      b.onclick = function () {
        container.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
        onPick(b.dataset.v);
      };
    });
  }

  // ------------------------------------------------------------- practice (version 24: in Time Trial & Practice, below)
  /* "Surprise me": a random track, not the same one twice in a row. The pick is shown when the session starts. */
  let lastSurprise = null;
  function surpriseTrack() {
    const ids = Object.keys(F1.TRACK_DEFS).filter(function (id) { return id !== lastSurprise; });
    lastSurprise = ids[Math.floor(Math.random() * ids.length)];
    return lastSurprise;
  }
  function revealTrack(id, lead) {
    const d = F1.TRACK_DEFS[id];
    toast('Surprise! ' + lead + ' ' + d.name + (d.country !== d.name ? ' (' + d.country + ')' : ''), 4500);
  }
  // ------------------------------------------------------------- time trial & practice (version 24: the two merged)
  /* Where you start (a flying lap, or your garage), the AI cars (that many on track all session, the rest of the field in
     their garages; none: a time trial, just you and your ghost), the conditions. Only laps with no AI cars on track go on
     the leaderboard (see game-local.js). From the old Practice page: its AI difficulty and contact switch. */
  const oldPractice = Settings.data.practice || {};
  const ttOpts = Object.assign({ track: 'monza', driverId: 'NOR', start: 'flying', aiCount: 0,
    aiLevel: oldPractice.aiLevel || 'medium', collisions: oldPractice.collisions !== false,
    drafting: true, tyres: false, weather: false, damage: false }, Settings.data.tt || {});
  if (!trackOk(ttOpts.track)) ttOpts.track = 'monza';
  if (!F1.isAILevel(ttOpts.aiLevel)) ttOpts.aiLevel = 'medium';
  ttOpts.aiCount = Math.max(0, Math.min(21, Math.round(Number(ttOpts.aiCount) || 0)));
  if (ttOpts.start !== 'garage') ttOpts.start = 'flying';
  // (the track cards in the picker show your best time trial lap on each track, or if you have none there yet, your best
  // lap there in any other session: see trackCard)
  function ttPickTrack() { return { selected: ttOpts.track, surprise: true, tt: true, onPick: function (id) { ttOpts.track = id; ttTrackShown(); } }; }
  function ttTrackShown() {
    showTrackPick('tt', ttOpts.track, ttPickTrack());
    showLeaderboard();
    setStart('tt', !!ttOpts.track, 'Start', 'Choose a track');
  }
  /* Version 21: the leaderboard tabs - Everyone and Friends (signed in, see account.js). (Version 27: the third tab, Your
     laps - this device's 10 best - has gone.) */
  let lbTab = 'all';
  function showLeaderboard() {
    const tr = ttOpts.track, real = tr && tr !== 'random';
    document.querySelectorAll('#tt-lb-tabs button').forEach(function (b) { const on = b.dataset.v === lbTab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    if (!real) { $('tt-lb').innerHTML = ''; $('tt-lb').dataset.track = ''; $('tt-lb').appendChild(el('p', 'lb-msg', tr ? 'A random track: its leaderboard shows when you know which one it is.' : 'Choose a track to see its leaderboard.')); return; }
    const best = window.TTBoard.list(tr)[0];
    window.Account.ttBoard({ track: tr, tab: lbTab, list: $('tt-lb'), local: best ? { t: best.t, d: F1.seatOf(best.d) } : null });
  }
  document.querySelectorAll('#tt-lb-tabs button').forEach(function (b) { b.addEventListener('click', function () { lbTab = b.dataset.v; showLeaderboard(); }); });
  function openTT(keep) {
    window.Account.ensure();            // (version 26: still connecting - ask again now, as the daily challenge does)
    if (!keep) ttOpts.track = null;     // (quitting a session comes back here with its track still chosen)
    ttTrackShown();
    showDriverPick('tt', ttOpts.driverId, function (id) { ttOpts.driverId = id; }, 'Choose your driver');
    segInit($('tt-startmode'), ttOpts.start, function (v) { ttOpts.start = v; });
    const aiShown = function () {
      $('tt-ai').value = ttOpts.aiCount;
      $('tt-ai-val').textContent = ttOpts.aiCount;
      $('tt-ai').style.setProperty('--p', (ttOpts.aiCount / 21 * 100) + '%');
      $('tt-ai-note').textContent = ttOpts.aiCount ? 'The rest of the field stays in the garages.' : 'None: a time trial, just you and your ghost.';
      ttLinked();
    };
    $('tt-ai').oninput = function () { ttOpts.aiCount = Number(this.value); aiShown(); };
    segInit($('tt-level'), ttOpts.aiLevel, function (v) { ttOpts.aiLevel = v; });
    $('tt-coll').checked = ttOpts.collisions;
    $('tt-coll').onchange = function () { ttOpts.collisions = this.checked; ttLinked(); };
    condInit('tt', ttOpts);
    aiShown();
    show('tt');
  }
  /* Version 27: the switches that can't do anything are greyed out, with a word on why: with no AI cars the AI difficulty,
     contact and drafting; with contact off drafting too (a tow only comes from a car you could hit). */
  function ttLinked() {
    const none = !ttOpts.aiCount, noTow = none || !ttOpts.collisions;
    $('tt-level').classList.toggle('dim', none);
    $('tt-level').querySelectorAll('button').forEach(function (b) { b.disabled = none; });
    const dim = function (box, on, line) {
      box.disabled = on;
      const lab = box.closest('.tog');
      lab.classList.toggle('dim', on);
      lab.querySelector('.t > span').textContent = line;
    };
    dim($('tt-coll'), none, none ? 'No AI cars on track' : 'Turn it off to practise without contact');
    dim($('tt-draft'), noTow, none ? 'No cars to follow' : noTow ? 'Only when cars can hit' : 'Slipstream on the straights');
  }
  let ttTrack = null;             // the track of the time trial on now (a restart keeps a surprise pick)
  function startTT(again) {
    Settings.data.tt = Object.assign({}, ttOpts);
    Settings.save();
    const surprise = ttOpts.track === 'random';
    if (!again || !ttTrack) ttTrack = surprise ? surpriseTrack() : ttOpts.track;
    withTrack(ttTrack, function () {
      mode = 'tt';
      game = new window.LocalGame({ type: 'practice', tt: true, track: ttTrack, driverId: ttOpts.driverId, aiCount: ttOpts.aiCount,
        aiLevel: ttOpts.aiLevel, collisions: ttOpts.collisions, drafting: ttOpts.drafting, tyres: ttOpts.tyres, weather: ttOpts.weather,
        damage: ttOpts.damage, startMode: ttOpts.start === 'garage' ? 'pit' : 'flying', title: ttOpts.aiCount ? 'PRACTICE' : 'TIME TRIAL' });
      keepTracks(ttTrack);
      R.resetEffects();
      GameAudio.newSession();
      show(null);
      if (surprise && !again) revealTrack(ttTrack, ttOpts.aiCount ? 'Today you practise at' : 'Your time trial is at');
    });
  }
  $('tt-start').addEventListener('click', function () {
    if (!ttOpts.track) { openTrackPicker(ttPickTrack()); return; }
    fsGate(startTT);
  });

  // ------------------------------------------------------------- daily challenge (version 17)
  const Daily = window.Daily, DailyUI = window.DailyUI;
  let dailyCh = null, dailyTick = null;
  function updateDailyButton() { $('home-daily-sub').textContent = DailyUI.homeLine(); }
  /* The challenge screen: today's challenge (a new day while it is open: the new one), and the board. */
  function openDaily() {
    window.Account.ensure();
    dailyCh = Daily.today();
    if (!dailyCh) { toast('The daily challenge is not available'); return; }
    DailyUI.render(dailyCh);
    if (window.Account) window.Account.board(dailyCh);
    show('daily');
    clearInterval(dailyTick);
    dailyTick = setInterval(function () {
      if (!$('daily').classList.contains('active')) { clearInterval(dailyTick); return; }
      if (F1.dailyKey() !== dailyCh.key) openDaily(); else DailyUI.tick();
    }, 20000);
  }
  function startDaily() {
    const ch = dailyCh && dailyCh.key === F1.dailyKey() ? dailyCh : (dailyCh = Daily.today());
    if (!ch) return;
    withTrack(ch.track, function () {
      if (game && game.run) game.run.stop();
      mode = 'daily';
      Daily.attempt(ch);
      const driverId = ttOpts.driverId || 'NOR';
      game = new window.LocalGame(Object.assign(window.DailyRun.gameOpts(ch, driverId), { onEnd: dailyEnded }));
      keepTracks(ch.track);
      R.resetEffects();
      GameAudio.newSession();
      show(null);
    });
  }
  function dailyEnded(results, g) {
    if (g !== game || mode !== 'daily') return;
    const run = g.run;
    run.stop();
    const r = run.result || { score: null, why: 'No result', medal: 0 }, ch = run.ch;
    const rec = r.score !== null ? Daily.record(ch, r.score) : null;
    if (window.Account) window.Account.dailyDone(ch);
    g.paused = true; g.frozen = true;
    $('pause').classList.add('hidden');
    DailyUI.showResult({ ch: ch, result: r, rec: rec });
    Input.active = false;
    updatePauseBtn();
  }
  function stopDaily() { if (game && game.run) game.run.stop(); $('dres').classList.add('hidden'); updatePauseBtn(); }
  // sign-in, the board and friends (account.js): what it needs from here
  Object.assign(window.Account.hooks, {
    toast: function (t) { toast(t); },
    confirm: function (o) { askConfirm({ title: o.title, text: o.text, yes: o.yes, no: 'Cancel', onYes: o.go }); },
    join: function (code) { goHome(); openOnline(code); joinCode(); },        // (a friend's open room: straight in)
    net: function () { return ensureNet(); },
    nameChanged: function (n) { $('online-name').value = n; },
    // (version 26: the Time Trial leaderboard too - it waited for the connection or a sign-in and never redrew)
    changed: function () { fitSetPages(); if ($('tt').classList.contains('active')) showLeaderboard(); },
    // version 27 (cloud save): settings from your account, shown at once (and in the Settings window if it is open)
    settings: function () {
      applyTextSize(); applyMenuColour(); syncColourBlind(); applyGraphics(); syncSoundUI();
      if (window.TouchUI) window.TouchUI.refresh();
      if (window.Pad) window.Pad.refresh();
      if (!$('settings').classList.contains('hidden')) openSettings();
    },
    // version 27: a career, a championship or a season came from your account - the home screen says so
    progress: function () { if (mode === 'menu') { Home.refresh(); updateSeasonButtons(); } },
    // version 27: this device and your account each have a career (or championship) with races - which to keep
    choose: function () { askWhichSave(); }
  });
  /* Version 27: a career, championship or online season being played now is not replaced by your account's copy under
     it (cloud.js takes it at the next save). */
  window.Cloud.inUse = function (k) {
    const on = function (id) { return $(id).classList.contains('active'); };
    if (k === 'cmode') return !!(mode !== 'menu' && gp && gp.champ && gp.champ.career) || on('cmode');
    if (k === 'champ') return !!(mode !== 'menu' && gp && gp.champ && !gp.champ.career) || on('champ');
    return mode === 'online';
  };
  /* Version 27 (cloud save): asked once, on the menu - this device and your account each have a career (or a
     championship) with races in it. The one kept goes on, the other is replaced. */
  function askWhichSave() {
    const C = window.Cloud, x = C && C.pending[0];
    if (!x || mode !== 'menu' || !$('twosaves').classList.contains('hidden')) return;
    let lo = null, co = null;
    try { lo = JSON.parse(x.L); co = JSON.parse(x.C); } catch (e) { return; }
    if (!lo || !co) return;
    const career = x.k === 'cmode';
    const fill = function (pre, o) {
      if (career) {
        const t = F1.team(o.team), d = o.me && o.me.self ? o.me.name : (F1.driver(o.myId) || {}).name;
        const races = (Array.isArray(o.hist) ? o.hist.length : 0) * (Number(o.rounds) || 0) + (o.c && Array.isArray(o.c.rounds) ? o.c.rounds.length : 0);
        $(pre + '-what').textContent = (t ? t.name : 'Career') + (d ? ' \u00b7 ' + d : '');
        $(pre + '-sub').textContent = 'Season ' + (o.season || 1) + ' \u00b7 ' + races + (races === 1 ? ' race' : ' races');
      } else {
        const n = o.rounds.length, of = o.calendar.length, next = !o.done && F1.TRACK_DEFS[o.calendar[n]];
        $(pre + '-what').textContent = n + ' of ' + of + ' races done';
        $(pre + '-sub').textContent = o.done ? 'Season over' : next ? 'Next: ' + next.name : '';
      }
    };
    $('ts-title').textContent = career ? 'You have two careers' : 'You have two championships';
    $('ts-text').textContent = 'One on this device and one in your account. Which do you want to keep? The other one is replaced.';
    fill('ts-here', lo); fill('ts-acct', co);
    $('twosaves').dataset.k = x.k;
    $('twosaves').classList.remove('hidden');
  }
  ['here', 'acct'].forEach(function (w) {
    $('ts-' + w).addEventListener('click', function () {
      const k = $('twosaves').dataset.k;
      $('twosaves').classList.add('hidden');
      if (!k || !window.Cloud) return;
      window.Cloud.choose(k, w === 'here' ? 'here' : 'account').then(function () {
        if (mode === 'menu') { Home.refresh(); updateSeasonButtons(); }
        toast(w === 'here' ? 'Kept: the one on this device' : 'Kept: the one from your account');
        askWhichSave();
      });
    });
  });
  // the sign-in status on the home screen: opens Settings, Account
  $('home-acct').addEventListener('click', function () { window.Account.ensure(); openSettings(); $('set-tab-account').click(); });
  $('daily-start').addEventListener('click', function () { fsGate(startDaily); });
  $('dres-again').addEventListener('click', function () { $('dres').classList.add('hidden'); fsGate(startDaily); });
  $('dres-back').addEventListener('click', function () { stopDaily(); goHome(); openDaily(); });

  // ------------------------------------------------------------- grand prix
  const MAX_RACE_LAPS = 20;
  /* The Reverse grid switch of a weekend bar (needs qualifying: greyed out with a random grid). */
  function reverseInit(prefix, opts) {
    const sel = $(prefix + '-reverse'), q = $(prefix + '-quali');
    const sync = function () {
      sel.disabled = !(opts.qualiLaps > 0);
      sel.value = opts.reverseGrid && opts.qualiLaps > 0 ? '1' : '0';
    };
    sel.onchange = function () { opts.reverseGrid = this.value === '1'; };
    q.onchange = function () { opts.qualiLaps = Number(this.value); sync(); };
    sync();
  }
  function lapOptions(sel, min, max, value, noneLabel) {
    const opts = [];
    if (noneLabel) opts.push([0, noneLabel]);
    for (let i = min; i <= max; i++) opts.push([i, i + (i === 1 ? ' lap' : ' laps')]);
    fillSelect(sel, opts, value);
  }
  function gpPickTrack() { return { selected: gpOpts.track, surprise: true, onPick: function (id) { gpOpts.track = id; gpTrackShown(); } }; }
  function gpTrackShown() {
    showTrackPick('gp', gpOpts.track, gpPickTrack());
    setStart('gp', !!gpOpts.track, 'Start weekend', 'Choose a track');
  }
  function openGp() {
    gpOpts.track = null;
    gpTrackShown();
    showDriverPick('gp', gpOpts.driverId, function (id) { gpOpts.driverId = id; });
    $('gp-ai').value = gpOpts.aiCount;
    $('gp-ai-val').textContent = gpOpts.aiCount;
    $('gp-ai').oninput = function () { gpOpts.aiCount = Number(this.value); $('gp-ai-val').textContent = this.value; };
    segInit($('gp-level'), gpOpts.aiLevel, function (v) { gpOpts.aiLevel = v; });
    ['p1', 'p2', 'p3'].forEach(function (k) {
      lapOptions($('gp-' + k), 1, 3, gpOpts[k], 'Skip');
      $('gp-' + k).onchange = function () { gpOpts[k] = Number(this.value); };
    });
    lapOptions($('gp-quali'), 1, 5, gpOpts.qualiLaps, 'Random grid');
    lapOptions($('gp-race'), 1, MAX_RACE_LAPS, gpOpts.raceLaps);
    reverseInit('gp', gpOpts);
    condInit('gp', gpOpts);
    paceInit('gp', gpOpts);
    $('gp-race').onchange = function () { gpOpts.raceLaps = Number(this.value); };
    show('gp');
  }
  function shuffled(a) {
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  /* A weekend is a list of stages: optional P1-P3, optional qualifying, then the race. */
  function startGp() {
    Settings.data.gp = Object.assign({}, gpOpts);
    Settings.save();
    const pool = F1.DRIVERS.map(function (d) { return d.id; }).filter(function (id) { return id !== gpOpts.driverId; });
    const opts = Object.assign({}, gpOpts);
    if (opts.track === 'random') { opts.track = surpriseTrack(); opts.surprise = true; }   // the same track all weekend
    newWeekend(opts, shuffled(pool).slice(0, gpOpts.aiCount), null);
  }
  function newWeekend(opts, aiDrivers, champ) {
    gp = { opts: opts, aiDrivers: aiDrivers, grid: null, stages: [], idx: 0, champ: champ, recorded: false, pace: weekendPace(opts, champ) };
    ['p1', 'p2', 'p3'].forEach(function (k) { if (opts[k] > 0) gp.stages.push(k); });
    if (opts.qualiLaps > 0) gp.stages.push('quali');
    gp.stages.push('race');
    startGpStage(0);
  }
  /* Version 20, team pace (switched on): this weekend's pace for each team, its underdogs and bad weekends (F1.teamPace),
     picked once when the weekend starts and never shown. Not the same underdog or bad weekend two weekends running:
     a season keeps last weekend's with it, a single Grand Prix in this browser. */
  function weekendPace(opts, champ) {
    if (opts.teamPace !== true) return null;
    const KEY = 'topdowngp.paceLast';
    let prev = null;
    if (champ) prev = champ.paceLast || null;
    else { try { prev = JSON.parse(window.localStorage.getItem(KEY) || 'null'); } catch (e) { prev = null; } }
    const tp = F1.teamPace(Math.floor(Math.random() * 1e9), prev && typeof prev === 'object' ? prev : null);
    const last = { u: tp.u, b: tp.b };
    if (champ) { champ.paceLast = last; saveSeason(champ); }
    else { try { window.localStorage.setItem(KEY, JSON.stringify(last)); } catch (e) { /* ignore */ } }
    return tp;
  }
  function startGpStage(i) { withTrack(gp.opts.track, function () { gpStage(i); }); }
  function gpStage(i) {
    const o = gp.opts, stage = gp.stages[i];
    const type = stage === 'quali' ? 'quali' : stage === 'race' ? 'race' : 'practice';
    gp.idx = i;
    gp.stage = stage;
    gp.recorded = false;
    if (type === 'race' && !gp.grid) gp.grid = shuffled([o.driverId].concat(gp.aiDrivers));   // no qualifying: random grid
    const round = gp.champ ? gp.champ.rounds.length + 1 : 0;
    mode = 'gp';
    clearInterval(resultsTimer);
    game = new window.LocalGame({
      type: type, track: o.track, driverId: o.driverId, aiDrivers: gp.aiDrivers,
      grid: type === 'race' ? gp.grid : null, aiLevel: o.aiLevel, collisions: true,
      // race conditions (a championship started before version 10 has none: it carries on as it was)
      drafting: gp.champ ? o.drafting === true : o.drafting !== false, tyres: gp.champ ? o.tyres === true : o.tyres !== false,
      weather: gp.champ ? o.weather === true : o.weather !== false,
      laps: type === 'race' ? o.raceLaps : type === 'quali' ? o.qualiLaps : o[stage],
      title: round ? 'R' + round + ' ' + STAGE_NAME[stage].toUpperCase() : type === 'practice' ? STAGE_NAME[stage].toUpperCase() : null,
      start: type === 'race' ? { kind: gp.champ ? 'champ' : 'gp', round: round } : null,
      replay: type === 'race',                  // (version 20: the replay of the race, in memory only)
      teamPace: gp.pace ? gp.pace.pace : null,  // (version 20: team pace, when switched on)
      myPace: gp.champ && gp.champ.career && gp.pace ? gp.pace.pace[o.driverId] || null : null,   // (version 21, career: your car is as quick as your team)
      damage: o.damage === true,                // (version 21: front wing damage, when switched on)
      onEnd: function (results, g) {
        if (mode !== 'gp' || game.S.results !== results) return;
        if (g) g.endHandled = true;
        const rev = type === 'quali' && !!o.reverseGrid;
        // career: races, wins, podiums, fastest laps and pole positions
        const own = results.find(function (r) { return !r.isAI; });
        if (own && type === 'race' && !gp.champ) Last.set('gp', { track: o.track, laps: o.raceLaps, pos: own.out ? 0 : own.pos });
        if (own && type === 'race') Career.race({ track: o.track, pos: own.pos, out: !!own.out, fl: !!own.fl, pts: own.pts || 0, laps: own.laps || 0, online: false,
          grid: own.grid, ovt: own.ovt || 0, cars: results.length, rain: !!(g && g.rainSeen), level: o.aiLevel, full: gp.stages.length === 5 });
        if (own && type === 'quali' && own.pos === 1 && own.best !== null && !own.out) Career.pole();
        if (type === 'quali') gp.grid = rev ? F1.reverseGrid(results) : results.map(function (r) { return r.driverId; });
        if (type === 'quali' && gp.champ && gp.champ.career) window.CareerMode.quali(gp.champ, results);
        if (type === 'race' && gp.champ && !gp.recorded) recordRound(gp.champ, o.track, results);
        // (version 26: you left or restarted after taking the flag - the race has counted, now do that instead)
        if (g && g.afterEnd) { const then = g.afterEnd; g.afterEnd = null; $('busy').classList.add('hidden'); then(); return; }
        showResults({ type: type, stage: stage, track: o.track, results: results, round: round, stats: g && g.S.stats, grid: rev ? gp.grid : null,
          chart: type === 'race' && g && g.log ? g.log.result() : null }, gp.champ ? 'champ' : 'gp');
      }
    });
    keepTracks(o.track);
    R.resetEffects();
    GameAudio.newSession();
    show(null);
    if (o.surprise && !gp.revealed) { gp.revealed = true; revealTrack(o.track, 'This weekend you race at'); }
  }
  $('gp-start').addEventListener('click', function () {
    if (!gpOpts.track) { openTrackPicker(gpPickTrack()); return; }
    fsGate(startGp);
  });
  $('results-next').addEventListener('click', function () { if (gp && gp.idx + 1 < gp.stages.length) startGpStage(gp.idx + 1); });
  $('results-again').addEventListener('click', function () { if (gp) startGpStage(gp.stages.length - 1); });   // same grid
  $('podium-next').addEventListener('click', function () { if (window.GameAudio) window.GameAudio.click('tap'); leavePodium(); });
  $('results-restart').addEventListener('click', function () {
    if (!gp) return;
    if (gp.opts.qualiLaps > 0) gp.grid = null;
    else gp.grid = shuffled(gp.grid);
    startGpStage(0);
  });
  $('results-menu').addEventListener('click', function () { goHome(); });

  // ------------------------------------------------------------- championship
  /* A season: { v, opts, calendar:[track ids], aiDrivers, rounds:[{ track, res:[{ d, pos, pts, out }] }], done }
     saved in this browser so it can be continued later. */
  const Champ = {
    load: function () {
      try {
        const c = JSON.parse(window.localStorage.getItem('topdowngp.champ') || 'null');
        if (c && c.opts && !F1.isAILevel(c.opts.aiLevel)) c.opts.aiLevel = 'medium';   // (version 25: an old Easy championship)
        return c && c.v === 1 && Array.isArray(c.calendar) && Array.isArray(c.rounds) ? c : null;
      } catch (e) { return null; }
    },
    // (version 27, for the cloud save: an id kept for good - two copies of the same season, see cloud.js - and when)
    save: function (c) {
      if (!c.id) { let was = null; try { was = JSON.parse(window.localStorage.getItem('topdowngp.champ') || 'null'); } catch (e) { /* ignore */ } c.id = was && was.id ? was.id : Math.random().toString(36).slice(2, 12); }
      c.at = Date.now();
      try { window.localStorage.setItem('topdowngp.champ', JSON.stringify(c)); } catch (e) { /* ignore */ }
    }
  };

  /* The calendar: picked in the track picker, several tracks in race order (the 2026 or 2027 calendar in one click). */
  function champCalendarShown() {
    const o = { calendar: champOpts.calendar, onChange: champCalendarShown };
    showCalendarPick(champOpts.calendar, o);
    const n = champOpts.calendar.length;
    setStart('champ', n >= 2, 'Start season (' + n + ' races)', n ? 'Pick at least 2 tracks' : 'Choose the tracks');
  }
  function openChamp() {
    champOpts.calendar.length = 0;
    champCalendarShown();
    showDriverPick('champ', champOpts.driverId, function (id) { champOpts.driverId = id; });
    $('champ-ai').value = champOpts.aiCount; $('champ-ai-val').textContent = champOpts.aiCount;
    $('champ-ai').oninput = function () { champOpts.aiCount = Number(this.value); $('champ-ai-val').textContent = this.value; };
    segInit($('champ-level'), champOpts.aiLevel, function (v) { champOpts.aiLevel = v; });
    ['p1', 'p2', 'p3'].forEach(function (k) {
      lapOptions($('champ-' + k), 1, 3, champOpts[k], 'Skip');
      $('champ-' + k).onchange = function () { champOpts[k] = Number(this.value); };
    });
    lapOptions($('champ-quali'), 1, 5, champOpts.qualiLaps, 'Random grid');
    lapOptions($('champ-race'), 1, MAX_RACE_LAPS, champOpts.raceLaps);
    reverseInit('champ', champOpts);
    condInit('champ', champOpts);
    paceInit('champ', champOpts);
    $('champ-race').onchange = function () { champOpts.raceLaps = Number(this.value); };
    // a season already under way?
    const c = Champ.load();
    $('champ-continue').classList.toggle('hidden', !c);
    if (c) {
      const st = standings(c), me = st.drivers.findIndex(function (r) { return r.id === c.opts.driverId; });
      if (c.done) {
        const w = st.drivers[0];
        $('cc-title').textContent = 'Last season: ' + (w.id === c.opts.driverId ? 'you were World Champion!' : F1.driver(w.id).name + ' was World Champion');
        $('cc-sub').textContent = 'Finished P' + (me + 1) + ' with ' + st.drivers[me].pts + (st.drivers[me].pts === 1 ? ' point' : ' points') + '. A new season replaces it.';   // (version 28: shorter)
        $('cc-go').style.display = 'none';
      } else {
        const next = F1.TRACK_DEFS[c.calendar[c.rounds.length]].name;
        $('cc-title').textContent = 'Season in progress: round ' + (c.rounds.length + 1) + ' of ' + c.calendar.length + ' — ' + next;
        $('cc-sub').textContent = (c.rounds.length ? 'P' + (me + 1) + ' with ' + st.drivers[me].pts + (st.drivers[me].pts === 1 ? ' point' : ' points') + '. ' : '') + 'A new season replaces it.';
        $('cc-go').style.display = '';
      }
    }
    show('champ');
  }
  function startSeason() {
    if (champOpts.calendar.length < 2) { openTrackPicker({ calendar: champOpts.calendar, onChange: champCalendarShown }); return; }
    Settings.data.champ = JSON.parse(JSON.stringify(champOpts));
    Settings.save();
    const pool = F1.DRIVERS.map(function (d) { return d.id; }).filter(function (id) { return id !== champOpts.driverId; });
    const o = champOpts;
    const c = { v: 1, opts: { driverId: o.driverId, aiCount: o.aiCount, aiLevel: o.aiLevel, p1: o.p1, p2: o.p2, p3: o.p3, qualiLaps: o.qualiLaps, raceLaps: o.raceLaps,
      reverseGrid: !!o.reverseGrid && o.qualiLaps > 0, drafting: o.drafting !== false, tyres: o.tyres !== false, weather: o.weather !== false,
      teamPace: o.teamPace === true, damage: o.damage === true },
      calendar: o.calendar.slice(), aiDrivers: shuffled(pool).slice(0, o.aiCount), rounds: [], done: false, id: Math.random().toString(36).slice(2, 12) };
    Champ.save(c);
    startRound(c);
  }
  function startRound(c) {
    if (c.done) return;
    if (!c.career) window.CareerMode.clear();             // (version 22: your own championship on the 2026 grid)
    newWeekend(Object.assign({ track: c.calendar[c.rounds.length] }, c.opts), c.aiDrivers.slice(), c);
  }
  /* (version 21: a career's season is saved with the career) */
  function saveSeason(c) { if (c.career) window.CareerMode.saveSeason(c); else Champ.save(c); }
  function recordRound(c, track, results) {
    gp.recorded = true;
    c.rounds.push({ track: track, res: results.map(function (r) { return { d: r.driverId, pos: r.pos, pts: r.pts || 0, out: !!r.out }; }) });
    if (c.rounds.length >= c.calendar.length) c.done = true;
    saveSeason(c);
    if (c.career) window.CareerMode.race(c, results);
    if (c.done) Career.season(standings(c).drivers[0].id === c.opts.driverId, c.calendar.length);
  }
  /* Drivers' and constructors' points; ties go to whoever has more wins, then more 2nd places, and so on. */
  function standings(c) {
    const ids = [c.opts.driverId].concat(c.aiDrivers);
    const rows = ids.map(function (id) { return { id: id, pts: 0, res: [], count: new Array(23).fill(0) }; });
    const byId = {};
    rows.forEach(function (r) { byId[r.id] = r; });
    c.rounds.forEach(function (rd, k) {
      rd.res.forEach(function (x) {
        const r = byId[x.d];
        if (!r) return;
        r.pts += x.pts;
        r.res[k] = x.out ? 'DNF' : x.pos;
        if (!x.out) r.count[x.pos]++;
      });
    });
    rows.sort(function (a, b) {
      if (b.pts !== a.pts) return b.pts - a.pts;
      for (let p = 1; p < 23; p++) if (b.count[p] !== a.count[p]) return b.count[p] - a.count[p];
      return ids.indexOf(a.id) - ids.indexOf(b.id);
    });
    const teams = {};
    rows.forEach(function (r) { const t = F1.teamOfDriver(r.id); teams[t.id] = (teams[t.id] || 0) + r.pts; });
    const teamRows = Object.keys(teams).map(function (id) { return { id: id, pts: teams[id] }; })
      .sort(function (a, b) { return b.pts - a.pts || F1.TEAMS.findIndex(function (t) { return t.id === a.id; }) - F1.TEAMS.findIndex(function (t) { return t.id === b.id; }); });
    return { drivers: rows, teams: teamRows };
  }
  /* Standings screen (your championship or an online season):
     o = { title, banner: { text, small } | null, calendar, drivers: [{ me, name, sub, color, cells: [{ text, cls, title }], pts }],
           teams: [{ me, name, color, pts }], note, next, newb, menu, car: { options, value } | null } */
  const CODES = { suzuka: 'JPN', jeddah: 'KSA', montreal: 'CAN', monaco: 'MON', redbullring: 'AUT', silverstone: 'GBR', spa: 'BEL', zandvoort: 'NED', monza: 'ITA',
    baku: 'AZE', singapore: 'SGP', interlagos: 'BRA', lasvegas: 'LVG', abudhabi: 'UAE',
    australia: 'AUS', china: 'CHN', bahrain: 'BHR', miami: 'MIA', barcelona: 'ESP',
    hungaroring: 'HUN', madring: 'MAD', sepang: 'MAS', austin: 'USA', mexico: 'MEX', lusail: 'QAT', portimao: 'POR', istanbul: 'TUR',
    imola: 'EMI', paulricard: 'FRA', sochi: 'RUS', mugello: 'TUS', nurburgring: 'EIF', hockenheim: 'GER', bahrainouter: 'SKH',
    magnycours: 'MAG', kyalami: 'RSA', jacarepagua: 'RIO', watkinsglen: 'WGL' };
  function renderStandings(o) {
    $('st-title').textContent = o.title;
    const banner = $('st-banner');
    banner.classList.toggle('hidden', !o.banner);
    if (o.banner) {
      banner.innerHTML = '';
      banner.append(document.createTextNode(o.banner.text));
      banner.appendChild(el('small', null, o.banner.small));
    }
    // a long season (more than 8 rounds): the drivers' table gets the full width, the constructors go underneath
    document.querySelector('#standings .standings-wrap').classList.toggle('many', o.calendar.length > 8);
    // drivers: a column per round (finishing position), then the total
    const head = $('st-drivers-head');
    head.innerHTML = '';
    const hr = el('tr');
    hr.append(el('th', null, 'Pos'), el('th', null, 'Driver'));
    o.calendar.forEach(function (id) { const th = el('th', 'rd'); th.innerHTML = window.Flags.svg(F1.TRACK_DEFS[id].country, 'col') + esc(CODES[id] || id.slice(0, 3).toUpperCase()); th.title = F1.TRACK_DEFS[id].name; hr.appendChild(th); });
    hr.appendChild(el('th', 'r', 'Pts'));
    head.appendChild(hr);
    const body = $('st-drivers');
    body.innerHTML = '';
    o.drivers.forEach(function (r, k) {
      const tr = el('tr', r.me ? 'me' : '');
      tr.appendChild(el('td', 'pos', String(k + 1)));
      const td = el('td', 'drv');
      const bar = el('span', 'bar'); bar.style.background = r.color;
      td.append(bar, document.createTextNode(r.name));
      if (r.sub) td.appendChild(el('span', 'sub', r.sub));
      tr.appendChild(td);
      r.cells.forEach(function (c) {
        const cell = el('td', 'rd' + (c.cls ? ' ' + c.cls : ''), c.text);
        if (c.title) cell.title = c.title;
        tr.appendChild(cell);
      });
      tr.appendChild(el('td', 'r big', String(r.pts)));
      body.appendChild(tr);
    });
    const tb = $('st-teams');
    tb.innerHTML = '';
    o.teams.forEach(function (r, k) {
      const tr = el('tr', r.me ? 'me' : '');
      tr.appendChild(el('td', 'pos', String(k + 1)));
      const td = el('td', 'drv');
      const bar = el('span', 'bar'); bar.style.background = r.color;
      td.append(bar, document.createTextNode(r.name));
      tr.appendChild(td);
      tr.appendChild(el('td', 'r big', String(r.pts)));
      tb.appendChild(tr);
    });
    $('st-note').textContent = o.note || '';
    $('st-next').style.display = o.next ? '' : 'none';
    if (o.next) $('st-next').textContent = o.next;
    $('st-next').disabled = !!o.nextOff;
    $('st-new').style.display = o.newb ? '' : 'none';
    if (o.newb) $('st-new').textContent = o.newb;
    $('st-menu').textContent = o.menu;
    $('st-car-wrap').classList.toggle('hidden', !o.car);
    if (o.car) fillSelect($('st-car'), o.car.options, o.car.value);
    // an online season: the room code, the invite link and the messages are at hand between rounds
    $('st-room').classList.toggle('hidden', !o.code);
    $('st-copy').classList.toggle('hidden', !o.code);
    $('st-msg').classList.toggle('hidden', !o.code);
    if (o.code) $('st-code').textContent = o.code;
    $('pause').classList.add('hidden');
    show('standings');
  }
  function posCell(v) {
    if (v === undefined) return { text: '–' };
    if (v === 'DNF') return { text: 'DNF', cls: 'dnf' };
    return { text: String(v), cls: v === 1 ? 'p1' : v === 2 ? 'p2' : v === 3 ? 'p3' : '' };
  }
  function showStandings(c) {
    standingsCtx = c.career ? 'career' : 'local';
    const st = standings(c), myId = c.opts.driverId;
    const done = c.done, n = c.rounds.length;
    let banner = null;
    if (done) {
      const w = st.drivers[0], t = F1.teamOfDriver(w.id);
      banner = { text: w.id === myId ? '🏆 You are the World Champion!' : '🏆 ' + F1.driver(w.id).name + ' is the World Champion',
        small: t.name + ' · ' + w.pts + ' points · Constructors\' champions: ' + F1.team(st.teams[0].id).name };
    }
    const myTeam = F1.teamOfDriver(myId).id, next = done ? null : F1.TRACK_DEFS[c.calendar[n]];
    renderStandings({
      title: done ? 'Final standings' : n ? 'Standings after round ' + n + ' of ' + c.calendar.length : 'Standings',
      banner: banner, calendar: c.calendar,
      drivers: st.drivers.map(function (r) {
        return { me: r.id === myId, name: F1.driver(r.id).name + (r.id === myId ? '  (You)' : ''), color: teamColor(F1.teamOfDriver(r.id)), pts: r.pts,
          cells: c.calendar.map(function (id, i) { return posCell(r.res[i]); }) };
      }),
      teams: st.teams.map(function (r) { return { me: r.id === myTeam, name: F1.team(r.id).name, color: teamColor(F1.team(r.id)), pts: r.pts }; }),
      note: c.career ? 'Your career is saved: carry on from Career on the home screen.' : done ? 'Season complete.' : 'Your season is saved: you can carry on later from Championship on the home screen.',
      next: c.career ? 'Career' : next ? 'Next race: ' + next.name : null, newb: done && !c.career ? 'New season' : null, menu: 'Back to menu', car: null
    });
  }
  /* The online season's standings: drivers (players and AI) and constructors. Players who missed a race were
     placed last; players who left during a race were classified behind the others. */
  function onlineStandings(sv) {
    const rows = sv.entrants.map(function (e, k) { return { e: e, pts: 0, res: [], count: new Array(41).fill(0), k: k }; });
    const by = {};
    rows.forEach(function (r) { by[r.e.eid] = r; });
    sv.rounds.forEach(function (rd, i) {
      rd.res.forEach(function (x) { const r = by[x.eid]; if (!r) return; r.pts += x.pts; r.res[i] = x; if (!x.out) r.count[x.pos]++; });
    });
    rows.sort(function (a, b) {
      if (b.pts !== a.pts) return b.pts - a.pts;
      for (let p = 1; p < 41; p++) if (b.count[p] !== a.count[p]) return b.count[p] - a.count[p];
      return a.k - b.k;
    });
    const teams = {};
    rows.forEach(function (r) { const t = F1.teamOfDriver(r.e.driverId); teams[t.id] = (teams[t.id] || 0) + r.pts; });
    const teamRows = Object.keys(teams).map(function (id) { return { id: id, pts: teams[id] }; })
      .sort(function (a, b) { return b.pts - a.pts || F1.TEAMS.findIndex(function (t) { return t.id === a.id; }) - F1.TEAMS.findIndex(function (t) { return t.id === b.id; }); });
    return { drivers: rows, teams: teamRows };
  }
  function showOnlineStandings() {
    standingsCtx = 'online';
    const sv = season;
    if (!sv || !room) return;
    const st = onlineStandings(sv), n = sv.rounds.length, done = sv.done;
    const isHost = net && room.hostId === net.id();
    const me = sv.entrants.find(function (e) { return e.eid === sv.you; }) || null;
    const nameOf = function (e) { return e.human ? e.name : F1.driver(e.driverId).name; };
    let banner = null;
    if (done && st.drivers.length) {
      const w = st.drivers[0].e, t = F1.teamOfDriver(w.driverId);
      banner = { text: me && w.eid === me.eid ? '🏆 You are the World Champion!' : '🏆 ' + nameOf(w) + ' is the World Champion',
        small: t.name + ' · ' + st.drivers[0].pts + ' points · Constructors\' champions: ' + F1.team(st.teams[0].id).name };
    }
    const next = done ? null : F1.TRACK_DEFS[sv.calendar[n]];
    const hostP = room.players.find(function (p) { return p.id === room.hostId; });
    const alone = room.players.length < (room.minHumans || 2);      // (version 24: a round starts with two players at least)
    const stageList = ['p1', 'p2', 'p3'].filter(function (k) { return sv.opts[k] > 0; }).concat(sv.opts.qualiLaps > 0 ? ['quali'] : [], ['race']);
    // joined during the season and not raced yet: you can still pick a free car
    let car = null;
    if (me && !sv.rounds.some(function (rd) { return rd.res.some(function (x) { return x.eid === me.eid; }); })) {
      const used = {};
      sv.entrants.forEach(function (e) { if (e.eid !== me.eid) used[e.driverId] = true; });
      car = { value: me.driverId, options: F1.DRIVERS.filter(function (d) { return !used[d.id]; }).map(function (d) { return [d.id, '#' + d.number + ' ' + d.name]; }) };
    }
    const myTeam = me ? F1.teamOfDriver(me.driverId).id : null;
    renderStandings({
      title: (done ? 'Final standings' : n ? 'Standings after round ' + n + ' of ' + sv.calendar.length : 'Championship: ' + sv.calendar.length + ' rounds'),
      banner: banner, calendar: sv.calendar,
      drivers: st.drivers.map(function (r) {
        const e = r.e, mine = me && e.eid === me.eid;
        return { me: mine, name: nameOf(e) + (mine ? '  (You)' : ''), sub: e.human ? F1.driver(e.driverId).name + (e.here ? '' : ' · away') : '',
          color: teamColor(F1.teamOfDriver(e.driverId)), pts: r.pts,
          cells: sv.calendar.map(function (id, i) {
            const x = r.res[i];
            if (!x) return { text: '–' };
            if (x.out === 'absent') return { text: String(x.pos), cls: 'absent', title: 'Missed this race: placed last' };
            if (x.out === 'left') return { text: String(x.pos), cls: 'left', title: 'Left during the race' };
            return posCell(x.pos);
          }) };
      }),
      teams: st.teams.map(function (r) { return { me: r.id === myTeam, name: F1.team(r.id).name, color: teamColor(F1.team(r.id)), pts: r.pts }; }),
      note: done ? (isHost ? 'Season complete. Back to the lobby to start another one.' : 'Season complete.')
        : isHost && alone ? 'Waiting for another player to join: a round needs two players at least. The season is saved in your browser.'
        : isHost ? 'The season is saved in your browser. If you leave, it pauses until you come back.'
        : 'Waiting for ' + (hostP ? hostP.name : 'the host') + (sv.cur > 0 ? ' to carry on with round ' + (n + 1) : ' to start ' + (n ? 'round ' + (n + 1) : 'the first round')) + '…',
      // a round that was interrupted carries on with its next session (the season is saved after every session)
      next: !(isHost && next) ? null : sv.cur > 0 && stageList[sv.cur]
        ? 'Continue round ' + (n + 1) + ': ' + STAGE_NAME[stageList[sv.cur]] + ' at ' + next.name : 'Start round ' + (n + 1) + ': ' + next.name,
      nextOff: alone,
      newb: isHost && done ? 'Back to lobby' : null,
      menu: 'Leave room', car: car, code: room.code
    });
  }
  $('champ-start').addEventListener('click', function () { if (champOpts.calendar.length < 2) startSeason(); else fsGate(startSeason); });
  // Select all: every track, in calendar order; Clear all: none (then click the ones you want)

  $('cc-go').addEventListener('click', function () { const c = Champ.load(); if (c && !c.done) fsGate(function () { startRound(c); }); });
  $('cc-standings').addEventListener('click', function () { const c = Champ.load(); if (c) showStandings(c); });
  $('results-standings').addEventListener('click', function () {
    if (resultsCtx === 'online') { showOnlineStandings(); return; }
    if (gp && gp.champ && gp.champ.career) { window.CareerMode.hub(); return; }
    const c = gp && gp.champ ? gp.champ : Champ.load(); if (c) showStandings(c);
  });
  $('st-next').addEventListener('click', function () {
    if (standingsCtx === 'online') { if (net) net.socket.emit('nextRound'); return; }
    if (standingsCtx === 'career') { window.CareerMode.hub(); return; }
    const c = Champ.load(); if (c && !c.done) startRound(c);
  });
  $('st-new').addEventListener('click', function () {
    if (standingsCtx === 'online') { if (net) net.socket.emit('backToLobby'); return; }
    goHome(); openChamp();
  });
  $('st-menu').addEventListener('click', function () { if (standingsCtx === 'online') askLeaveRoom(false); else goHome(); });
  $('st-car').addEventListener('change', function () { if (net && standingsCtx === 'online') net.socket.emit('pickDriver', this.value); });

  // ------------------------------------------------------------- navigation
  document.querySelectorAll('[data-go]').forEach(function (b) {
    b.addEventListener('click', function () {
      const go = b.dataset.go;
      if (go !== 'cmode') window.CareerMode.clear();      // (version 22: a career's seats never reach another mode's setup)
      if (go === 'daily') openDaily();
      else if (go === 'practice') openTT();
      else if (go === 'gp') openGp();
      else if (go === 'champ') openChamp();
      else if (go === 'tt') openTT();
      else if (go === 'online') openOnline();
      else if (go === 'career') openCareer(b.dataset.tab);      // (version 24: Friends on the home screen opens its tab)
      else if (go === 'cmode') window.CareerMode.open();
      else show(go);
    });
  });
  document.querySelectorAll('[data-act="settings"]').forEach(function (b) { b.addEventListener('click', openSettings); });
  const BACK_HOME = ['practice', 'tt', 'gp', 'champ', 'career', 'online', 'daily'];
  clickOutside($('overlay'), function (t) {
    const a = document.querySelector('.screen.active');
    return t === $('overlay') && !!a && BACK_HOME.indexOf(a.id) >= 0;
  }, function () { show('home'); });

  // ------------------------------------------------------------- home (version 21): the tower of modes and the big picture
  /* Your last Grand Prix, practice and time trial on this device, for the line under each mode's picture:
     topdowngp.last = { gp: { track, laps, pos (0: out) }, practice: { track, best (seconds or null) }, tt: { track } } */
  const Last = {
    all: function () { try { return JSON.parse(window.localStorage.getItem('topdowngp.last') || '{}') || {}; } catch (e) { return {}; } },
    get: function (k) { const o = this.all()[k]; return o && F1.TRACK_DEFS[o.track] ? o : null; },
    set: function (k, o) { const a = this.all(); a[k] = o; try { window.localStorage.setItem('topdowngp.last', JSON.stringify(a)); } catch (e) { /* ignore */ } }
  };
  /* Leaving a practice or time trial (to the home screen): what it was, for next time. */
  function rememberSession() {
    if (!game || game.kind !== 'local' || !game.T || !F1.TRACK_DEFS[game.T.id]) return;
    if (mode === 'tt') Last.set('tt', { track: game.T.id });
  }
  /* Black or white writing on a colour, whichever reads better. */
  function inkOn(hex) {
    const n = parseInt(String(hex).replace('#', ''), 16);
    const lin = function (c) { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
    const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
    return (L + 0.05) / 0.05 >= 1.05 / (L + 0.05) ? '#101114' : '#ffffff';
  }
  /* Version 22: the colour of the menus is red for everyone, or a team's colour chosen in Settings, View (Menu colour);
     only those, no colour picker. (Version 21 took your driver's team colour by itself.) */
  const MENU_COLOURS = [{ id: 'red', name: 'Red', col: '#E10600' }].concat(F1.TEAMS.map(function (t) { return { id: t.id, name: t.name, col: t.ui }; }));
  function menuColour() { const id = Settings.data.menuColour; return MENU_COLOURS.find(function (c) { return c.id === id; }) || MENU_COLOURS[0]; }
  function applyMenuColour() {
    const col = menuColour().col;
    document.documentElement.style.setProperty('--team', col);
    document.documentElement.style.setProperty('--team-ink', inkOn(col));
  }
  applyMenuColour();
  /* Colour-blind colours (version 21): the home screen's button and the View tab's switch. */
  function setColourBlind(on) {
    Settings.data.cb = !!on;
    Settings.save();
    syncColourBlind();
  }
  function syncColourBlind() {
    const on = !!Settings.data.cb;
    document.body.classList.toggle('cb', on);
    $('home-cb').setAttribute('aria-pressed', on ? 'true' : 'false');
    $('home-cb-v').textContent = on ? 'On' : 'Off';
    $('set-cb').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', (b.dataset.v === 'on') === on); });
  }
  /* Bigger text (version 21): every word in the menus a fifth bigger, the layout kept (see menus.css). */
  function applyTextSize() { document.body.classList.toggle('big-text', Settings.data.textSize === 'big'); }
  applyTextSize();
  syncColourBlind();
  $('home-cb').addEventListener('click', function () { setColourBlind(!Settings.data.cb); });
  $('home-snd').addEventListener('click', toggleSound);
  $('home-fs').addEventListener('click', toggleFullscreen);
  syncFsUI();

  const Home = {
    sel: 'gp',
    /* What the home screen says for a mode: [title, what it is, your last time (HTML), button] */
    text: function (k) {
      const n = Object.keys(F1.TRACK_DEFS).length, C = Career.total(), name = function (id) { return esc(F1.TRACK_DEFS[id].name); };
      if (k === 'gp') {
        const l = Last.get('gp');
        return ['Grand Prix', 'Practice, qualifying and the race, on any of the ' + n + ' circuits.',
          l ? 'Last time: <em>' + name(l.track) + ', ' + l.laps + (l.laps === 1 ? ' lap' : ' laps') + '</em>, ' + (l.pos ? 'you finished <em>P' + l.pos + '</em>' : 'you <em>retired</em>') : 'One weekend: your choice of track, rivals and laps', 'Set up a race'];
      }
      if (k === 'champ') {
        const c = Champ.load();
        let info = 'Points for the top 10, and the same rivals all season';
        if (c && !c.done) info = 'Your season: <em>round ' + (c.rounds.length + 1) + ' of ' + c.calendar.length + '</em>, next at <em>' + name(c.calendar[c.rounds.length]) + '</em>';
        else if (C.seasons) info = 'Championships: <em>' + C.seasons + '</em> raced, <em>' + C.titles + '</em> won';
        return ['Championship', 'Your own season: choose the calendar, race every round and fight for the title.', info, 'Set up a season'];
      }
      if (k === 'tt') {
        // (version 24: Time Trial and Practice merged; the line shows your PB on your last track - it showed your best
        //  time trial lap there, and Practice your best lap of that one session)
        const l = Last.get('tt'), pb = l && l.track && F1.TRACK_DEFS[l.track] ? window.PB.get(l.track) : null;
        return ['Time Trial & Practice', 'Chase your best lap against your ghost, or share the track with AI cars.',
          pb ? 'Your PB at ' + name(l.track) + ': <em>' + F1.fmtLap(pb.t) + '</em>' : 'Any of the ' + n + ' circuits, as long as you like', 'Choose a track'];
      }
      if (k === 'career') {
        const ct = window.CareerMode.homeText();
        return ['Career', 'Start at the back of the grid and earn a seat at a top team.', ct ? ct.info : 'You start at <em>Audi</em>, <em>Alpine</em> or <em>Cadillac</em>', ct ? ct.go : 'Start a career'];
      }
      if (k === 'online') {
        const o = C.online;
        return ['Online with friends', 'Make a room, share its code and race your friends live.',
          o.races ? 'Online: <em>' + o.races + (o.races === 1 ? ' race' : ' races') + '</em>, <em>' + o.wins + (o.wins === 1 ? ' win' : ' wins') + '</em>' : 'Two players or more, with AI cars to fill the grid', 'Play online'];
      }
      if (k === 'daily') {
        const ch = window.Daily.today();
        return ['Daily challenge', ch ? esc(F1.dailyText(ch)) : 'A new challenge every day.', esc($('home-daily-sub').textContent), 'Play today’s challenge'];
      }
      if (k === 'cont') {
        const c = Champ.load();
        if (c && !c.done) {
          const st = standings(c), me = st.drivers.findIndex(function (r) { return r.id === c.opts.driverId; });
          return ['Continue championship', 'Round ' + (c.rounds.length + 1) + ' of ' + c.calendar.length + ': ' + name(c.calendar[c.rounds.length]) + '.',
            c.rounds.length ? 'You are <em>P' + (me + 1) + '</em> with <em>' + st.drivers[me].pts + (st.drivers[me].pts === 1 ? ' point' : ' points') + '</em>' : 'The first race of your season', 'Continue'];
        }
      }
      if (k === 'rejoin') return ['Rejoin season', 'Back to your online championship, in the same room.', esc($('home-rejoin-sub').textContent), 'Rejoin'];
      return Home.text('gp');
    },
    rows: function () { return Array.prototype.slice.call(document.querySelectorAll('#home-tower .row')); },
    row: function (k) { return document.querySelector('#home-tower .row[data-hero="' + k + '"]'); },
    /* Point at a mode: it lights up, and its words fade in (version 22: no pictures; the live race is behind). */
    pick: function (k, first) {
      const r = Home.row(k);
      if (!r || r.classList.contains('hidden')) k = 'gp';
      const changed = k !== Home.sel || first;
      Home.sel = k;
      Home.rows().forEach(function (x) { x.classList.toggle('on', x.dataset.hero === k); });
      const t = Home.text(k);
      $('hero-t').textContent = t[0];
      $('hero-p').innerHTML = t[1];
      $('hero-i').innerHTML = t[2];
      $('hero-go').textContent = t[3];
      if (!changed) return;
      const cap = $('home-cap');
      cap.classList.remove('swap'); void cap.offsetWidth; cap.classList.add('swap');
    },
    /* Back on the home screen: the cards and lines brought up to date. */
    refresh: function () {
      const c = Champ.load();
      $('home-cont').classList.toggle('hidden', !c || !!c.done);
      if (c && !c.done) $('home-cont-sub').textContent = 'Round ' + (c.rounds.length + 1) + ' of ' + c.calendar.length + ': ' + F1.TRACK_DEFS[c.calendar[c.rounds.length]].name;
      let seen = false;
      try { seen = !!window.localStorage.getItem('topdowngp.careerSeen'); } catch (e) { /* ignore */ }
      $('home-career-new').classList.toggle('hidden', seen);
      Home.pick(Home.sel);
    },
    go: function () {
      const k = Home.sel;
      if (k === 'cont') { const c = Champ.load(); if (c && !c.done) fsGate(function () { startRound(c); }); return; }
      const r = Home.row(k);
      if (r) r.click();
    }
  };
  Home.rows().forEach(function (r) {
    r.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') Home.pick(r.dataset.hero); });
    r.addEventListener('focus', function () { Home.pick(r.dataset.hero); });
  });
  // (version 21: Career mode, see careermode.js)
  window.CareerMode.init({ show: show, standings: standings, showStandings: showStandings, startRound: startRound, fsGate: fsGate, segInit: segInit,
    inkOn: inkOn, openDriverPicker: openDriverPicker, confirm: askConfirm });
  $('home-cont').addEventListener('click', function () { Home.sel = 'cont'; Home.go(); });
  $('hero-go').addEventListener('click', Home.go);
  // the arrow keys move up and down the tower
  $('home-tower').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const list = Array.prototype.slice.call($('home-tower').querySelectorAll('button')).filter(function (b) { return b.offsetParent !== null; });
    const i = list.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const n = list[Math.max(0, Math.min(list.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))];
    if (n) n.focus();
  });

  // ------------------------------------------------------------- career
  /* Your records across every mode: totals (with your time played), and for each track your best lap, races, wins,
     best finish and time played; and your achievements, in a second tab. */
  let careerTab = 'stats';
  /* New achievements: earned since you last opened the Achievements tab. A badge on Career statistics (home screen) and
     a dot on the tab until then (the NEW tags on the cards stay for 2 days). */
  function achNewCount() {
    const got = window.Ach.got(), seen = window.Ach.seen();
    return Object.keys(got).filter(function (k) { return got[k] > seen; }).length;
  }
  function updateAchBadge() {
    const n = achNewCount(), b = $('career-badge');
    b.textContent = n + ' new';
    b.classList.toggle('hidden', !n);
    $('career-ach-dot').classList.toggle('hidden', !n);
  }
  function showCareerTab(t, focus) {
    if (t === 'ach' && (careerTab !== 'ach' || !$('career').classList.contains('active'))) {
      // looking at them now: the badge and the dot go
      window.Ach.markSeen();
      renderAchievements();
      updateAchBadge();
    }
    careerTab = t;
    document.querySelectorAll('#career-tabs button').forEach(function (b) {
      const on = b.dataset.v === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    $('career-page-stats').classList.toggle('hidden', t !== 'stats');
    $('career-page-ach').classList.toggle('hidden', t !== 'ach');
    $('career-page-friends').classList.toggle('hidden', t !== 'friends');
    $('career-page-starts').classList.toggle('hidden', t !== 'starts');
    if (t === 'friends') { window.Account.ensure(); window.Account.openFriends(); }
    if (t === 'starts') renderStarts();
    if (t === 'stats') requestAnimationFrame(fitTrackNames);      // (version 26)
    const sc = $('career').querySelector('.career-wrap:not(.hidden)');
    if (sc) sc.scrollTop = 0;
    $('career').scrollTop = 0;                     // (version 27: on a phone the whole window scrolls - each tab opens at its top)
  }
  document.querySelectorAll('#career-tabs button').forEach(function (b) {
    b.addEventListener('click', function () { showCareerTab(b.dataset.v); });
    b.addEventListener('keydown', function (e) {
      const order = ['stats', 'ach', 'friends', 'starts'], k = order.indexOf(careerTab);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); showCareerTab(order[(k + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length], true); }
    });
  });
  /* Version 26: the tracks' names on the Statistics cards stay whole - a little smaller when a long one would not fit
     (on a phone), so every card lines up. When the cards are showing (opening Statistics, its tab, a new order). */
  function fitTrackNames() {
    document.querySelectorAll('#career-tracks .trk-name b').forEach(function (b) {
      if (!b.getClientRects().length) return;
      b.style.fontSize = '';
      const base = parseFloat(getComputedStyle(b).fontSize);
      for (let f = 0.94; b.scrollWidth > b.clientWidth + 1 && f > 0.68; f -= 0.06) b.style.fontSize = (base * f).toFixed(1) + 'px';
    });
  }
  function openCareer(tab) {
    PlayTime.flush();
    if (window.Ach) window.Ach.refresh();      // (version 26: a counted achievement reached elsewhere - another device - unlocks here)
    const d = window.Career.total(), box = $('career-stats'), Ach = window.Ach;      // (version 20: every device you play on)
    const got = Ach.got(), nGot = Ach.LIST.filter(function (a) { return got[a.id]; }).length;
    box.innerHTML = '';
    const tile = function (label, num, sub, gold, cls) {
      const c = el('div', 'stat-card' + (gold ? ' gold' : '') + (cls ? ' ' + cls : ''));
      const n = el('div', 'num', String(num));
      if (sub) n.appendChild(el('small', null, ' ' + sub));
      c.append(el('div', 'lbl', label), n);
      box.appendChild(c);
      return c;
    };
    // (version 22: to the second, and exactly the sum of the tracks' times, so the tracks' pop-ups add up to it)
    const secs = Object.keys(d.tracks).reduce(function (a, id) { return a + Math.floor(d.tracks[id].time || 0); }, 0);
    const ph = Math.floor(secs / 3600), pm = Math.floor(secs / 60) % 60, ps = secs % 60;
    if (ph) tile('Time played', ph, 'h ' + pm + ' min ' + ps + ' s', false, 'played');
    else if (pm) tile('Time played', pm, 'min ' + ps + ' s', false, 'played');
    else tile('Time played', ps, 's', false, 'played');
    tile('Races', d.races);
    tile('Wins', d.wins, null, d.wins > 0);
    tile('Podiums', d.podiums);
    tile('Pole positions', d.poles);
    tile('Fastest laps', d.fl);
    tile('Championships', d.titles, d.seasons ? 'of ' + d.seasons : null, d.titles > 0);
    tile('Achievements', nGot, 'of ' + Ach.LIST.length, false, 'ach-tile').addEventListener('click', function () { showCareerTab('ach'); });
    box.lastChild.title = 'See your achievements';
    careerTracks(d);
    renderAchievements(got);
    showCareerTab(tab || 'stats');
    show('career');
    requestAnimationFrame(fitTrackNames);
    // (version 22) the time played stays on one line: a little smaller when it would not fit (many hours, bigger text)
    requestAnimationFrame(function () {
      const n = box.querySelector('.stat-card.played .num');
      if (!n) return;
      n.style.fontSize = '';
      const base = parseFloat(getComputedStyle(n).fontSize);
      for (let f = 0.94; n.scrollWidth > n.clientWidth + 1 && f > 0.55; f -= 0.06) n.style.fontSize = (base * f).toFixed(1) + 'px';
    });
  }
  /* Version 21: your tracks as cards (the map, your best lap, races, wins, podiums and best finish), sorted three ways. */
  let trkSort = 'cal';                   // (version 22: Calendar first, then Most raced; no A to Z)
  function careerTracks(d) {
    const ids = Object.keys(F1.TRACK_DEFS), cal = ids.slice();
    const tk = function (id) { return d.tracks[id] || { races: 0, wins: 0, podiums: 0, best: 0, time: 0 }; };
    const driven = ids.filter(function (id) { const t = tk(id); return t.races > 0 || t.time >= 60 || !!window.PB.get(id); });
    segInit($('trk-sort'), trkSort, function (v) { trkSort = v; careerTracks(d); requestAnimationFrame(fitTrackNames); });
    if (trkSort === 'raced') ids.sort(function (a, b) { const A = tk(a), B = tk(b); return (B.races - A.races) || (B.time - A.time) || (cal.indexOf(a) - cal.indexOf(b)); });
    const box = $('career-tracks');
    box.innerHTML = '';
    ids.forEach(function (id) {
      const T = F1.TRACK_DEFS[id], O = F1.trackOutline(id), pb = window.PB.get(id), t = tk(id), seen = driven.indexOf(id) >= 0;
      const card = el('div', 'trk-card' + (seen ? '' : ' none'));
      const cv = el('canvas', 'trk-map');
      const top = el('div', 'trk-top'), nm = el('div', 'trk-name'), fl = el('span', 'tflag');
      fl.innerHTML = window.Flags.svg(T.country);
      nm.append(fl, el('b', null, T.short || T.name));
      const best = el('div', 'trk-best');
      if (pb) {
        best.append(document.createTextNode('Best lap '), el('em', null, F1.fmtLap(pb.t)));
        const dr = pb.d && F1.driver(pb.d);
        if (dr) best.title = 'Set in the ' + F1.team(dr.team).name;
      } else best.textContent = seen ? 'No lap time yet' : 'Not driven yet';
      const info = el('div', 'trk-info');
      info.append(nm, best);
      // (version 25: the time played here, on the card - it was a tooltip, which phones and tablets can't show)
      if (t.time >= 1) { const tm = el('div', 'trk-time', 'Played '); tm.appendChild(el('em', null, window.fmtPlayed(t.time))); info.appendChild(tm); }
      top.append(cv, info);
      const row = el('div', 'trk-row');
      [['Races', t.races], ['Wins', t.wins], ['Podiums', t.podiums]].forEach(function (x) {
        const c = el('div', 'trk-st' + (x[0] === 'Wins' && x[1] > 0 ? ' gold' : ''));
        c.append(el('small', null, x[0]), el('b', null, String(x[1])));
        row.appendChild(c);
      });
      if (t.best) row.appendChild(el('span', 'trk-chip p' + Math.min(4, t.best), 'Best P' + t.best));
      card.append(top, row);
      box.appendChild(card);
      requestAnimationFrame(function () { Renderer.trackPreview(cv, O, { lw: 3 }); });
    });
  }
  /* The Starts tab (version 18): your reaction time at lights out. Your best, the average of your last 15 (jump starts
     left out), how many race starts and jump starts, a chart and the list of your last 15 starts (newest first). */
  const ST_COL = { pur: '#b36bff', grn: '#19c94a', yel: '#ffd600', org: '#ff9a3c', red: '#ff5a4f' };
  function stDate(at) { return new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function stRace(x) {
    if (x.kind === 'daily') return 'Daily challenge';
    if (x.kind === 'online') return x.round ? 'Online championship \u00b7 round ' + x.round : 'Online race';
    if (x.kind === 'champ') return 'Championship' + (x.round ? ' \u00b7 round ' + x.round : '');
    return 'Grand Prix';
  }
  function stTrack(id, short) { const T = F1.TRACK_DEFS[id]; return T ? (short && T.short) || T.name : '—'; }
  // the bar chart (oldest on the left); narrow: the version for a phone held upright
  function stChart(list, bestT, avg, narrow) {
    const W = narrow ? 360 : 800, H = narrow ? 190 : 210, L = narrow ? 34 : 44, R = 6, T = narrow ? 10 : 18, B = narrow ? 34 : 40, n = ST_SLOTS;
    const top = list.reduce(function (m, x) { return x.t !== null && x.t > m ? x.t : m; }, 0);
    const max = top <= 0.4 ? 0.4 : top <= 0.6 ? 0.6 : 1.0, step = max > 0.6 ? 0.2 : 0.1, fs = narrow ? 11 : 12;
    const y = function (v) { return T + (H - T - B) * (1 - Math.min(v, max) / max); }, bw = (W - L - R) / n;
    let s = '<svg class="' + (narrow ? 'narrow' : 'wide') + '" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" font-family="Titillium Web, sans-serif" aria-hidden="true">';
    for (let v = 0; v <= max + 1e-9; v += step) s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="rgba(255,255,255,' + (v ? 0.07 : 0.25) + ')"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="' + fs + '" fill="#8b9098">' + v.toFixed(1) + '</text>';
    const old = list.slice().reverse();
    old.forEach(function (r, i) {
      const x = L + i * bw + bw * 0.16, w = bw * 0.68, t = r.t;
      if (t === null) {
        s += '<rect x="' + x + '" y="' + y(max) + '" width="' + w + '" height="' + (y(0) - y(max)) + '" fill="rgba(255,90,79,0.12)" stroke="#ff5a4f" stroke-dasharray="4 3" rx="3"/>';
        s += '<text x="' + (x + w / 2 + 4) + '" y="' + y(max / 2) + '" text-anchor="middle" font-size="' + (narrow ? 10 : 12) + '" font-weight="800" fill="#ff5a4f" transform="rotate(-90 ' + (x + w / 2 + 4) + ' ' + y(max / 2) + ')">' + (narrow ? 'JUMP' : 'JUMP START') + '</text>';
      } else {
        s += '<rect x="' + x + '" y="' + y(t) + '" width="' + w + '" height="' + (y(0) - y(t)) + '" fill="' + ST_COL[window.Starts.band(t, t === bestT)] + '" rx="' + (narrow ? 2 : 3) + '"/>';
        if (!narrow) s += '<text x="' + (x + w / 2) + '" y="' + (y(t) - 4) + '" text-anchor="middle" font-size="11.5" font-weight="800" fill="#dfe3e8">' + (t < 1 ? t.toFixed(3).slice(1) : t.toFixed(2)) + '</text>';
      }
      if (!narrow) s += '<text x="' + (x + w / 2) + '" y="' + (H - B + 16) + '" text-anchor="middle" font-size="11" fill="#8b9098">' + stDate(r.at) + '</text>';
      if (narrow && i === 0) s += '<text x="' + x + '" y="' + (H - B + 16) + '" text-anchor="start" font-size="' + fs + '" fill="#8b9098">' + stDate(r.at) + '</text>';
      if (i === old.length - 1) s += '<text x="' + (narrow ? x + w : x + w / 2) + '" y="' + (H - B + (narrow ? 16 : 31)) + '" text-anchor="' + (narrow ? 'end' : 'middle') + '" font-size="' + fs + '" font-weight="800" fill="#cfd3d8">latest</text>';
    });
    if (avg !== null) {
      s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(avg) + '" y2="' + y(avg) + '" stroke="#ffffff" stroke-width="1.5" stroke-dasharray="6 5" opacity="0.8"/>';
      s += '<text x="' + (L - 6) + '" y="' + (y(avg) + 4) + '" text-anchor="end" font-size="' + fs + '" font-weight="800" fill="#ffffff">avg</text>';
    }
    return s + '</svg>';
  }
  const ST_SLOTS = 15;
  function renderStarts() {
    const d = window.Starts.total(), list = d.list, cards = $('st-cards');          // (version 20: every device you play on)
    const ok = list.filter(function (x) { return x.t !== null; }).map(function (x) { return x.t; });
    const avg = ok.length ? ok.reduce(function (a, b) { return a + b; }, 0) / ok.length : null, bestT = d.best ? d.best.t : null;
    cards.innerHTML = '';
    const card = function (label, num, unit, where, cls) {
      const c = el('div', 'stat-card' + (cls ? ' ' + cls : '')), n = el('div', 'num', num);
      if (unit) n.appendChild(el('small', null, ' ' + unit));
      c.append(el('div', 'lbl', label), n, el('div', 'where', where));
      cards.appendChild(c);
    };
    card('Best reaction', bestT !== null ? bestT.toFixed(3) : '—', bestT !== null ? 's' : null, d.best ? stTrack(d.best.track, true) + ' \u00b7 ' + stDate(d.best.at) : 'no start yet', bestT !== null ? 'best' : null);
    card('Average (last ' + ST_SLOTS + ')', avg !== null ? avg.toFixed(3) : '—', avg !== null ? 's' : null, 'jump starts left out');
    card('Race starts', String(d.n), null, d.since ? 'since ' + stDate(d.since) : 'every race counts');
    card('Jump starts', String(d.jumps), null, d.lastJump ? 'last one: ' + stDate(d.lastJump) : 'none so far');
    const chart = $('st-chart'), body = $('st-list');
    chart.innerHTML = ''; body.innerHTML = '';
    let empty = $('career-page-starts').querySelector('.st-empty');
    if (!list.length) {
      chart.classList.add('hidden'); $('st-scroll').classList.add('hidden');
      if (!empty) { empty = el('p', 'st-empty', 'No race starts yet. Your reaction time is measured at the start of every race: Grand Prix, Championship, online and the daily race challenges.'); chart.parentNode.insertBefore(empty, chart); }
      return;
    }
    if (empty) empty.remove();
    chart.classList.remove('hidden'); $('st-scroll').classList.remove('hidden');
    const key = '<span class="key"><span><i style="background:' + ST_COL.pur + '"></i>your best</span><span><i style="background:' + ST_COL.grn + '"></i>under 0.250</span>' +
      '<span><i style="background:' + ST_COL.yel + '"></i>0.250 \u2013 0.350</span><span><i style="background:' + ST_COL.org + '"></i>slower</span><span><i style="background:' + ST_COL.red + '"></i>jump start</span>' +
      (avg !== null ? '<span><i class="avg"></i>your average</span>' : '') + '</span>';
    chart.innerHTML = '<h3>Your last ' + (list.length === 1 ? 'start' : list.length + ' starts') + ' ' + key + '</h3>' + stChart(list, bestT, avg, false) + stChart(list, bestT, avg, true);
    list.forEach(function (x) {
      const cl = window.Starts.band(x.t, x.t !== null && x.t === bestT), tr = el('tr');
      tr.appendChild(el('td', null, stDate(x.at)));
      tr.appendChild(el('td', 'drv', stTrack(x.track)));
      tr.appendChild(el('td', null, stRace(x)));
      tr.appendChild(el('td', 'r rt ' + cl, x.t === null ? 'JUMP' : x.t.toFixed(3) + ' s'));
      tr.appendChild(el('td', 'hw ' + cl, x.t === null ? 'Jump start (+5 s)' : x.t === bestT ? 'Your best' : window.Starts.word(x.t)));
      body.appendChild(tr);
    });
  }
  /* The Achievements tab: in groups, unlocked ones in gold; the counted ones still to come show how far you are. */
  const ICON_TROPHY = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 4h10v3.5A5 5 0 0 1 12 12.5 5 5 0 0 1 7 7.5V4z" fill="currentColor"/>' +
    '<path d="M7 5.5H4.5v1.2A3.3 3.3 0 0 0 7.6 10M17 5.5h2.5v1.2A3.3 3.3 0 0 1 16.4 10" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.6 12.3h2.8l.5 3.7h-3.8z" fill="currentColor"/><rect x="7.5" y="16.6" width="9" height="3" rx="1" fill="currentColor"/></svg>';
  const ICON_LOCK = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2" fill="currentColor"/>' +
    '<path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>';
  /* The Achievements tab: every achievement in its own group; every earned one shows the date it was earned, and a NEW
     tag for 2 days; the counted ones still to come show how far you are. */
  function renderAchievements(got) {
    const Ach = window.Ach, st = Ach.stats(), wrap = $('ach-groups');
    got = got || Ach.got();
    const n = Ach.LIST.filter(function (a) { return got[a.id]; }).length, now = Date.now();
    $('ach-count').textContent = n + ' of ' + Ach.LIST.length + ' unlocked';
    $('ach-total-bar').style.width = (100 * n / Ach.LIST.length).toFixed(1) + '%';
    $('career-ach-n').textContent = n + '/' + Ach.LIST.length;
    wrap.innerHTML = '';
    const card = function (a) {
      const on = !!got[a.id], c = el('div', 'ach' + (on ? ' on' : ''));
      const ico = el('span', 'ach-ico');
      ico.innerHTML = on ? ICON_TROPHY : ICON_LOCK;
      const txt = el('div', 'ach-txt');
      txt.append(el('b', null, a.name), el('span', null, Ach.desc(a)));
      c.append(ico, txt);
      const goal = Ach.goal(a);
      if (on) {
        // (the date it was earned, always; NEW for 2 days)
        c.appendChild(el('span', 'ach-when', 'Earned ' + new Date(got[a.id]).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })));
        if (now - got[a.id] < 2 * 86400000) { c.classList.add('is-new'); c.appendChild(el('span', 'ach-new', 'NEW')); }
      } else if (a.v && goal > 1) {
        const v = Math.min(goal, Math.floor(a.v(st))), bar = el('div', 'ach-bar'), fill = el('i');
        fill.style.width = (100 * v / goal).toFixed(1) + '%';
        bar.appendChild(fill);
        c.append(bar, el('span', 'ach-prog', v.toLocaleString() + ' / ' + goal.toLocaleString() + (a.unit ? ' ' + a.unit : '')));
      }
      return c;
    };
    // (every achievement in its own group: no list of recent ones at the top)
    let grid = null, group = null;
    Ach.LIST.forEach(function (a) {
      if (a.group !== group) {
        group = a.group;
        wrap.appendChild(el('h3', 'ach-head', group));
        grid = el('div', 'ach-grid');
        wrap.appendChild(grid);
      }
      grid.appendChild(card(a));
    });
  }

  /* An achievement unlocked: while you drive, a message at the top of the screen (with the race's other messages);
     in the menus, a card at the top for a few seconds (one after another when there are more). */
  const achQueue = [];
  let achBusy = false;
  function achNext() {
    if (achBusy || !achQueue.length) return;
    const a = achQueue.shift(), box = $('achpop');
    achBusy = true;
    $('achpop-name').textContent = a.name;
    $('achpop-desc').textContent = a.text;
    box.querySelector('.ach-ico').innerHTML = ICON_TROPHY;
    box.classList.remove('hidden');
    requestAnimationFrame(function () { requestAnimationFrame(function () { box.classList.add('show'); }); });
    setTimeout(function () {
      box.classList.remove('show');
      setTimeout(function () { box.classList.add('hidden'); achBusy = false; achNext(); }, 380);
    }, a.ms || (achQueue.length ? 2700 : 3800));     // (shorter when more are waiting)
  }
  function showUnlocked(list) {
    const driving = mode !== 'menu' && game && game.kind !== 'attract' && game.msgs && $('overlay').classList.contains('hidden');
    list.forEach(function (a) {
      if (driving) game.msgs.add('ACHIEVEMENT UNLOCKED', { sub: a.name + ' — ' + window.Ach.desc(a), color: '#ffd600', subColor: '#ffe680', key: 'ach-' + a.id, dur: 5000 });
      else achQueue.push({ name: a.name, text: window.Ach.desc(a) });
    });
    achNext();
    updateAchBadge();
    if ($('career').classList.contains('active')) openCareer(careerTab);
  }
  // achievements earned before there were achievements (version 15): unlocked quietly, with one card saying so
  (function () {
    const before = window.Ach.refresh();
    window.Ach.onUnlock = showUnlocked;
    if (before.length) {
      achQueue.push({ name: before.length === 1 ? '1 achievement' : before.length + ' achievements', text: 'Unlocked from your racing so far: see Career statistics', ms: 5200 });
      setTimeout(achNext, 1800);
    }
    window.Ach.seen();                 // (the first time version 16 opens: what was earned so far counts as seen)
    updateAchBadge();
  })();

  // ------------------------------------------------------------- settings
  /* Four tabs: Driving, View, Sound, Account (the last one used stays open next time, until the page is reloaded). */
  let setTab = 'driving';
  function showSetTab(t, focus) {
    setTab = t;
    document.querySelectorAll('#set-tabs button').forEach(function (b) {
      const on = b.dataset.v === t;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
      if (on && focus) b.focus();
    });
    document.querySelectorAll('#set-pages .set-page').forEach(function (p) { p.classList.toggle('on', p.dataset.tab === t); });
    $('set-pages').scrollTop = 0;
  }
  document.querySelectorAll('#set-tabs button').forEach(function (b) {
    b.addEventListener('click', function () { closeDropdowns(); showSetTab(b.dataset.v); });
    b.addEventListener('keydown', function (e) {
      const order = ['driving', 'view', 'sound', 'account'], k = order.indexOf(setTab);
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault(); e.stopPropagation();
        showSetTab(order[(k + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length], true);
      }
    });
  });
  /* Every tab as tall as the tallest one, so the window keeps its size when you switch (measured each time the window
     opens, and again when something in it changes size: a longer note, the phone controls, a new window size). */
  function fitSetPages() {
    if ($('settings').classList.contains('hidden')) return;
    const wrap = $('set-pages'), pages = wrap.querySelectorAll('.set-page'), top = wrap.scrollTop;
    wrap.style.height = '';
    let h = 0;
    pages.forEach(function (p) {
      pages.forEach(function (q) { q.classList.toggle('on', q === p); });
      h = Math.max(h, p.offsetHeight);
    });
    pages.forEach(function (p) { p.classList.toggle('on', p.dataset.tab === setTab); });
    const cs = getComputedStyle(wrap);
    if (cs.boxSizing === 'border-box') h += parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    wrap.style.height = Math.ceil(h) + 'px';
    wrap.scrollTop = top;
  }
  window.addEventListener('resize', fitSetPages);
  new MutationObserver(fitSetPages).observe(document.body, { attributes: true, attributeFilter: ['class'] });   // (touch controls switched on)
  /* Version 26: Done keeps your changes; the X, Esc and a click outside the window undo every change made since it
     opened (they still show the moment you make them, so you can try them). The copy taken when it opens: */
  const SET_UNDO = ['steering', 'camera', 'zoom', 'units', 'graphics', 'touchSteer', 'touchMode', 'vibrate', 'textSize', 'cb',
    'menuColour', 'menuSounds', 'labels', 'ghost', 'keys', 'padMap', 'padSteer', 'padVibrate', 'audio'];
  let setUndo = null;
  function undoSettings() {
    const was = setUndo, d = Settings.data;
    setUndo = null;
    if (!was || JSON.stringify(was.d) === JSON.stringify(SET_UNDO.map(function (k) { return d[k]; })) && JSON.stringify(was.vol) === JSON.stringify(GameAudio.vol)) return;
    SET_UNDO.forEach(function (k, i) { if (was.d[i] === undefined) delete d[k]; else d[k] = JSON.parse(JSON.stringify(was.d[i])); });
    Object.assign(GameAudio.vol, was.vol);
    GameAudio.applyVolumes();
    GameAudio.save();             // (keeps the settings too)
    applyTextSize(); applyMenuColour(); syncColourBlind(); applyGraphics();
    if (window.TouchUI) window.TouchUI.refresh();
    if (window.Pad) window.Pad.refresh();
  }
  function openSettings() {
    const d = Settings.data;
    setUndo = { d: JSON.parse(JSON.stringify(SET_UNDO.map(function (k) { return d[k]; }))), vol: Object.assign({}, GameAudio.vol) };
    window.Account.ensure();
    window.Account.renderSettings();
    $('set-steer').value = d.steering;
    $('set-steer-val').textContent = d.steering;
    $('set-steer').oninput = function () { d.steering = Number(this.value); $('set-steer-val').textContent = this.value; Settings.save(); };
    segInit($('set-camera'), d.camera, function (v) { d.camera = v; Settings.save(); });
    segInit($('set-zoom'), d.zoom || 'normal', function (v) { d.zoom = v; Settings.save(); });
    segInit($('set-units'), d.units === 'mph' ? 'mph' : 'kmh', function (v) { d.units = v; Settings.save(); });
    const gfxWords = function () {
      $('set-graphics-note').textContent = d.graphics === 'sharp' ? 'High: always full graphics, even if the game can\'t keep up.'
        : d.graphics === 'light' ? 'Low: fewer effects, smoother on slow phones and computers.'
          : 'Auto: full graphics, eased off if the game can\'t keep up.';
      fitSetPages();
    };
    segInit($('set-graphics'), d.graphics, function (v) { d.graphics = v; Settings.save(); gfxWords(); applyGraphics(); });
    $('set-graphics').querySelectorAll('button').forEach(function (b) {
      b.title = b.dataset.v === 'sharp' ? 'Always full graphics, even if the game can\'t keep up' : b.dataset.v === 'light' ? 'Fewer effects, smoother on slow phones and computers' : 'Full graphics, eased off if the game can\'t keep up';
    });
    gfxWords();
    $('set-touch').value = d.touchSteer;
    $('set-touch-val').textContent = d.touchSteer;
    $('set-touch').oninput = function () { d.touchSteer = Number(this.value); $('set-touch-val').textContent = this.value; Settings.save(); window.TouchUI.refresh(); };
    const touchWords = function () {
      const arrows = d.touchMode !== 'slide';
      $('set-touch-lo').textContent = arrows ? 'Gentle' : 'Long slide';
      $('set-touch-hi').textContent = arrows ? 'Quick' : 'Short slide';
      $('set-touch-note').textContent = arrows
        ? 'Left thumb: hold ← or → to steer (the longer you hold, the more the car turns). Right thumb: GO and BRAKE. Slide up from GO onto DRS when it lights up.'
        : 'Left thumb: slide left and right to steer. Right thumb: GO and BRAKE. Slide up from GO onto DRS when it lights up.';
      fitSetPages();
    };
    segInit($('set-touchmode'), d.touchMode === 'slide' ? 'slide' : 'arrows', function (v) { d.touchMode = v; Settings.save(); touchWords(); window.TouchUI.refresh(); });
    segInit($('set-vibrate'), d.vibrate === 'off' ? 'off' : 'on', function (v) { d.vibrate = v; Settings.save(); if (v === 'on') window.Haptics.buzz(40); });
    $('set-vibrate-row').classList.toggle('hidden', !window.Haptics.can);
    touchWords();
    renderKeys();
    renderDriving();
    // (version 21: bigger text, colour-blind colours, menu sounds)
    segInit($('set-textsize'), d.textSize === 'big' ? 'big' : 'normal', function (v) { d.textSize = v; Settings.save(); applyTextSize(); fitSetPages(); });
    segInit($('set-cb'), d.cb ? 'on' : 'off', function (v) { setColourBlind(v === 'on'); });
    // (version 22) Menu colour: red, or one of the team colours
    const drawMenuColours = function () {
      const box = $('set-mc'), cur = menuColour();
      box.innerHTML = '';
      MENU_COLOURS.forEach(function (c) {
        const b = el('button', 'mc' + (c.id === cur.id ? ' on' : ''));
        b.type = 'button'; b.title = c.name; b.style.setProperty('--c', c.col);
        b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', c.id === cur.id ? 'true' : 'false'); b.setAttribute('aria-label', c.name);
        b.addEventListener('click', function () { d.menuColour = c.id; Settings.save(); applyMenuColour(); drawMenuColours(); });
        box.appendChild(b);
      });
      $('set-mc-name').textContent = cur.name;
    };
    drawMenuColours();
    $('set-menusnd').checked = d.menuSounds !== false;
    $('set-menusnd').onchange = function () { d.menuSounds = this.checked; Settings.save(); };
    $('set-labels').checked = !!d.labels;
    $('set-labels').onchange = function () { d.labels = this.checked; Settings.save(); };
    $('set-ghost').checked = d.ghost !== false;
    $('set-ghost').onchange = function () { d.ghost = this.checked; Settings.save(); };
    ['master', 'engine', 'effects'].forEach(function (k) {
      const inp = $('set-vol-' + k), out = $('set-vol-' + k + '-val');
      inp.value = Math.round(GameAudio.vol[k] * 100); out.textContent = Math.round(GameAudio.vol[k] * 100);   // (the engines' 68 sits between two steps of the slider)
      inp.oninput = function () { out.textContent = this.value; GameAudio.setVolume(k, Number(this.value) / 100); };
    });
    $('set-mute').checked = !!GameAudio.vol.muted;
    $('set-mute').onchange = function () { if (!!GameAudio.vol.muted !== this.checked) GameAudio.setMuted(this.checked); syncSoundUI(); };
    segInit($('set-engine'), GameAudio.vol.style === 'tv' ? 'tv' : 'onboard', function (v) { GameAudio.setStyle(v); });
    $('set-engine-test').onclick = function () { GameAudio.demo(); setTimeout(engineNote, 300); };
    function engineNote() {
      $('set-engine-note').textContent = GameAudio.ready && !GameAudio.onboardAvailable() && window.isSecureContext === false
        ? 'Onboard sound needs a secure page (https or localhost), so the TV camera sound is used here.' : '';
      fitSetPages();
    }
    engineNote();
    $('settings').classList.remove('hidden');
    $('settings').querySelectorAll('input[type=range].fill').forEach(rangeFill);
    showSetTab(setTab);
    fitSetPages();
    Input.active = false;
  }
  /* Version 21, Settings, Driving: the keyboard (or touch) controls, or a controller's - change its driving buttons
     (click one, then press the new button on the controller), its steering and vibration. */
  let drvMode = null, padKind = null, padWait = null;
  function renderDriving() {
    const P = window.Pad;
    if (!drvMode) drvMode = P && P.connected() && P.inUse ? 'pad' : 'keys';
    $('drv-mode').querySelector('[data-v="keys"]').textContent = document.body.classList.contains('touch') ? 'Touch' : 'Keyboard';
    segInit($('drv-mode'), drvMode, function (v) { drvMode = v; stopPadWait(); renderDriving(); fitSetPages(); });
    $('drv-keys').classList.toggle('hidden', drvMode !== 'keys');
    $('drv-pad').classList.toggle('hidden', drvMode !== 'pad');
    if (drvMode === 'pad') renderPad();
  }
  function stopPadWait() { if (padWait) { padWait = null; window.Pad.stopListening(); } }
  const FACE = { xbox: { 0: 'g', 1: 'r', 2: 'b', 3: 'y' }, ps: { 0: 'b', 1: 'r', 2: 'p', 3: 'g' } };
  function renderPad() {
    const P = window.Pad, d = Settings.data;
    if (!padKind) padKind = P.kind();
    segInit($('pad-kind'), padKind, function (v) { padKind = v; renderPad(); });
    const m = P.map();
    const chip = function (b) { const t = typeof b === 'number' ? P.buttonName(b, padKind) : b, f = typeof b === 'number' ? FACE[padKind][b] : null; return el('span', 'pchip' + (f ? ' f-' + f : ''), t); };
    const row = function (box, chips, what, action) {
      const r = el(action ? 'button' : 'div', 'prow' + (action ? ' can' : '') + (padWait === action && action ? ' wait' : ''));
      if (action) r.type = 'button';
      const cs = el('span', 'pchips');
      if (padWait === action && action) cs.appendChild(el('span', 'pchip wait', 'Press a button…'));
      else chips.forEach(function (c, i) { if (c === 'or') cs.appendChild(el('span', 'por', 'or')); else cs.appendChild(chip(c)); });
      r.append(cs, el('span', 'pwhat', what));
      if (action) r.addEventListener('click', function () {
        if (padWait === action) { stopPadWait(); renderPad(); return; }
        padWait = action;
        P.listen(function (b) {
          padWait = null;
          if (!P.setButton(action, b)) toast('That button steers or picks tyres: choose another');
          renderPad();
        });
        renderPad();
      });
      box.appendChild(r);
    };
    const drive = $('pad-drive'), menus = $('pad-menus'), rep = $('pad-replay');
    drive.innerHTML = ''; menus.innerHTML = ''; rep.innerHTML = '';
    row(drive, [m.throttle], 'Throttle', 'throttle');
    row(drive, [m.brake], 'Brake', 'brake');
    row(drive, ['Left stick'], 'Steer');
    row(drive, m.drs, 'DRS', 'drs');
    row(drive, [m.reset], 'Back on track', 'reset');
    row(drive, [m.camera], 'Camera', 'camera');
    row(drive, [m.pause], 'Pause', 'pause');
    row(drive, ['D-pad ↑↓'], 'Pick tyres');
    row(menus, ['D-pad', 'or', 'Left stick'], 'Move');
    row(menus, [0], 'Select');
    row(menus, [1], 'Back');
    row(menus, ['Right stick'], 'Scroll');
    row(rep, [0], 'Play / pause');
    row(rep, ['D-pad ←→'], 'Slower / faster');
    row(rep, ['D-pad ↑↓'], 'Next car');
    row(rep, [2], 'My car');
    row(rep, [1], 'Close');
    const steerWord = function (v) { return v <= 3 ? 'Gentle' : v >= 7 ? 'Quick' : 'Normal'; };
    $('pad-steer').value = d.padSteer || 5;
    $('pad-steer-val').textContent = steerWord(Number($('pad-steer').value));
    rangeFill($('pad-steer'));
    $('pad-steer').oninput = function () { d.padSteer = Number(this.value); $('pad-steer-val').textContent = steerWord(d.padSteer); Settings.save(); };
    segInit($('pad-vibrate'), d.padVibrate === 'off' ? 'off' : 'on', function (v) { d.padVibrate = v; Settings.save(); if (v === 'on') P.rumble(160, 0.7); });
    $('pad-reset').onclick = function () { stopPadWait(); P.resetButtons(); renderPad(); toast('The controller’s buttons are back as they were'); };
    $('pad-hint').textContent = P.connected() ? 'Click a button to change it' : 'Connect a controller and press any of its buttons';
  }
  /* Driving keys: click a key button, then press the new key (Esc cancels, Backspace empties the slot). */
  const KeyBind = window.KeyBind, Career = window.Career;
  let keyListen = null;          // { action, slot } while waiting for a key press
  function renderKeys() {
    const grid = $('keys-grid');
    grid.innerHTML = '';
    KeyBind.ACTIONS.forEach(function (a) {
      grid.appendChild(el('span', null, KeyBind.LABELS[a]));
      [0, 1].forEach(function (slot) {
        const code = KeyBind.get(a)[slot], on = keyListen && keyListen.action === a && keyListen.slot === slot;
        const b = el('button', 'keybtn' + (on ? ' listening' : code ? '' : ' empty'), on ? 'Press a key…' : KeyBind.name(code));
        b.type = 'button';
        b.addEventListener('click', function () {
          keyListen = on ? null : { action: a, slot: slot };
          keyNote(keyListen ? 'Press the key for "' + KeyBind.LABELS[a] + '" (Esc to cancel, Backspace for no key).' : null);
          renderKeys();
          b.blur();
        });
        grid.appendChild(b);
      });
    });
    $('keys-reset').disabled = KeyBind.isDefault();
  }
  function keyNote(text, warn) {
    $('keys-note').textContent = text || 'Click a key, then press the new one. Each action can have two keys.';
    $('keys-note').classList.toggle('warn', !!warn);
    fitSetPages();
  }
  // ------------------------------------------------------------- the controls (version 24: from the Controls button in Settings)
  /* A window with the controls, in three views: the keyboard (your own driving keys), a phone or tablet (the controls
     on the screen, arrows or the slider as you chose), and a controller (your own buttons, PlayStation and Xbox side by
     side). It opens on the device you play on: a controller once one is connected, the controls on the screen on a
     touch screen, otherwise the keyboard. (The home screen's list of keys went for this.) */
  function controlsFor() {
    const P = window.Pad;
    if (P && (P.inUse || P.connected())) return 'pad';
    return document.body.classList.contains('touch') ? 'touch' : 'keys';
  }
  function kcap(t, cls) { return el('span', 'kc' + (cls ? ' ' + cls : ''), t); }
  /* (version 25: the pieces are shared with the welcome note) The driving keys as one or two blocks of four: every
     action's first key, then its second (if any has one). */
  function driveKeys() {
    const K = Settings.data.keys, DRIVE = ['accel', 'left', 'brake', 'right'];
    const drive = el('div', 'ctl-drive');
    const slots = [0, 1].filter(function (i) { return DRIVE.some(function (a) { return !!K[a][i]; }); });
    slots.forEach(function (i, n) {
      if (n) drive.appendChild(el('span', 'ctl-or', 'or'));
      const cl = el('div', 'ctl-cl');
      const cap = function (a) { const c = K[a][i]; return c ? kcap(KeyBind.name(c)) : kcap('—', 'none'); };
      const lab = function (t) { return el('span', 'lab', n ? '' : t); };
      cl.append(el('span'), lab('Accelerate'), el('span'), el('span'), cap('accel'), el('span'),
        cap('left'), cap('brake'), cap('right'), lab('Steer'), lab('Brake'), lab('Steer'));
      drive.appendChild(cl);
    });
    if (!slots.length) drive.appendChild(el('span', 'ctl-or', 'No driving keys: choose them in Settings, on the Driving tab.'));
    return drive;
  }
  /* A list of keys and what they do: rows of [keys, what] (a key: its name; null: none). DRS: your own keys. */
  function keyList(rows, cls) {
    const list = el('div', cls);
    rows.forEach(function (rw) {
      const r = el('div', 'r'), k = el('span', 'ctl-keys');
      rw[0].forEach(function (t) { k.appendChild(t ? kcap(t, 'sm') : kcap('—', 'sm none')); });
      r.append(k, el('span', null, rw[1]));
      list.appendChild(r);
    });
    return list;
  }
  function drsKeys() { const d = Settings.data.keys.drs.filter(function (c) { return !!c; }).map(KeyBind.name); return d.length ? d : [null]; }
  function ctlKeyboard(box) {
    const kb = el('div', 'ctl-kb');
    kb.append(driveKeys(), keyList([[drsKeys(), 'DRS'], [['R'], 'Car back on track'], [['C'], 'Camera distance'], [['F'], 'Full screen'], [['Esc'], 'Pause']], 'ctl-list'));
    box.append(kb, el('p', 'ctl-foot', 'Change your keys in Settings, on the Driving tab.'));
  }
  /* The controls on a phone's screen (arrows or the slider, as you chose); brief: without the small labels. */
  function phoneControls(brief) {
    const slide = Settings.data.touchMode === 'slide';
    const ph = el('div', 'ctl-phone');
    ph.innerHTML = '<svg class="map" viewBox="0 0 60 80" aria-hidden="true"><path d="M20 76 L22 30 Q24 14 40 12 L54 8 L56 14 L38 22 Q30 26 30 36 L28 74 Z" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><circle cx="22" cy="40" r="4" fill="#ffd600"/></svg>' +
      '<div class="t small" style="top:6%">❚❚</div><div class="t small" style="top:22%">↺</div>' +
      (brief ? '' : '<div class="cap" style="right:28.5%;top:9%">Pause</div><div class="cap" style="right:28.5%;top:25%">Car back on track</div>') +
      (slide ? '<div class="t slide"><i></i></div><div class="cap" style="left:3%;bottom:30%">Slide left and right to steer</div>'
        : '<div class="t arrow" style="left:3%">‹</div><div class="t arrow" style="left:18%">›</div><div class="cap" style="left:3%;bottom:44%">Hold to steer</div>') +
      '<div class="t brake">BRAKE</div><div class="t go">GO</div><div class="t drs">DRS</div>' +
      (brief ? '' : '<div class="cap" style="right:16.5%;bottom:53%">Slide up from GO</div>');
    return ph;
  }
  function ctlTouch(box) {
    const slide = Settings.data.touchMode === 'slide';
    box.append(phoneControls(false), el('p', 'ctl-foot', 'Left thumb steers, right thumb drives. You can switch the ' + (slide ? 'slider to arrow buttons' : 'arrows to a slider') + ' in Settings, on the Driving tab.'));
  }
  /* A controller's buttons, PlayStation and Xbox side by side (your own buttons); rows: which ones (all by default). */
  function padTable(rows) {
    const P = window.Pad, m = P.map(), t = el('table', 'ctl-pad');
    const tr = el('tr');
    ['', 'PlayStation', 'Xbox'].forEach(function (h) { tr.appendChild(el('th', null, h)); });
    t.appendChild(tr);
    const cell = function (parts) {
      const td = el('td');
      parts.forEach(function (p, i) { if (i) td.appendChild(el('span', 'ctl-or', 'or')); td.appendChild(kcap(p, 'sm')); });
      return td;
    };
    const names = function (bs, kind) { return bs.map(function (b) { return P.buttonName(b, kind); }); };
    [['Accelerate', [m.throttle]], ['Brake', [m.brake]], ['Steer', null], ['DRS', m.drs], ['Car back on track', [m.reset]], ['Camera distance', [m.camera]], ['Pause', [m.pause]]].forEach(function (r) {
      if (rows && rows.indexOf(r[0]) < 0) return;
      const row = el('tr');
      row.appendChild(el('td', null, r[0]));
      ['ps', 'xbox'].forEach(function (k) { row.appendChild(cell(r[1] ? names(r[1], k) : ['Left stick', 'D-pad'])); });
      t.appendChild(row);
    });
    return t;
  }
  function ctlController(box) {
    box.append(padTable(null), el('p', 'ctl-foot', 'Change the buttons in Settings, on the Driving tab (Controller).'));
  }
  let ctlView = 'keys';
  function renderControls() {
    const box = $('ctl-body');
    box.innerHTML = '';
    segInit($('ctl-seg'), ctlView, function (v) { ctlView = v; renderControls(); });
    $('ctl-seg').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.v === ctlView ? 'true' : 'false'); });
    if (ctlView === 'touch') ctlTouch(box);
    else if (ctlView === 'pad') ctlController(box);
    else ctlKeyboard(box);
  }
  function openControls() {
    // (a key or button being changed in Settings is left as it was)
    if (keyListen) { keyListen = null; keyNote(null); renderKeys(); }
    stopPadWait();
    ctlView = controlsFor();
    renderControls();
    $('ctl').classList.remove('hidden');
  }
  function closeControls() { $('ctl').classList.add('hidden'); }
  $('set-controls').addEventListener('click', openControls);
  $('ctl-x').addEventListener('click', closeControls);
  clickOutside($('ctl'), function (t) { return t === $('ctl'); }, closeControls);
  $('keys-reset').addEventListener('click', function () { keyListen = null; KeyBind.reset(); keyNote(null); renderKeys(); });
  // while waiting for a key, the press goes to the key setting and nowhere else
  window.addEventListener('keydown', function (e) {
    if (!keyListen) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const code = KeyBind.norm(e.code);
    if (code === 'Escape') { keyListen = null; keyNote(null); renderKeys(); return; }
    if (code === 'Backspace' || code === 'Delete') { KeyBind.set(keyListen.action, keyListen.slot, null); keyListen = null; keyNote(null); renderKeys(); return; }
    const why = KeyBind.blocked(code);
    if (why) { keyNote(why + ' — press another key (Esc to cancel).', true); return; }
    KeyBind.set(keyListen.action, keyListen.slot, code);
    keyListen = null;
    keyNote(null);
    renderKeys();
  }, true);
  /* Done (saved = true) keeps the changes; the X, Esc and a click outside the box undo them (see undoSettings). */
  function closeSettings(saved) {
    stopPadWait();
    keyListen = null;
    if ($('settings').classList.contains('hidden')) return;
    if (saved) setUndo = null; else undoSettings();
    Settings.save();
    closeDropdowns();
    $('settings').classList.add('hidden');
    Input.active = mode !== 'menu' && $('overlay').classList.contains('hidden') && $('pause').classList.contains('hidden');
    if (saved) toast('Settings saved');
  }
  $('settings-close').addEventListener('click', function () { closeSettings(true); });
  $('settings-x').addEventListener('click', function () { closeSettings(false); });
  clickOutside($('settings'), function (t) { return t === $('settings'); }, function () { closeSettings(false); });

  // ------------------------------------------------------------- pause
  function pauseOpen() { return !$('pause').classList.contains('hidden'); }
  function openPause() {
    if (replay) { if (!replay.player.paused) window.ReplayUI.act('play'); return; }
    if (mode === 'menu' || !$('overlay').classList.contains('hidden') || !$('dres').classList.contains('hidden')) return;
    if (!$('busy').classList.contains('hidden')) return;      // (version 26: the race finishing in the background)
    $('pause').classList.remove('hidden');
    if (game && game.kind === 'local') { game.paused = true; game.cancelResume(); }
    const roundDone = mode === 'gp' && gp && gp.champ && game && game.kind === 'local' && game.S && game.S.type === 'race' && game.me && game.me.finished;
    $('pause-restart').style.display = (mode === 'practice' || mode === 'gp' || mode === 'tt' || mode === 'daily') && !roundDone ? '' : 'none';
    $('pause-restart-t').textContent = mode === 'gp' ? 'Restart this session' : mode === 'tt' ? 'Restart time trial' : mode === 'daily' ? 'Start a new attempt' : 'Restart practice';
    // end practice or qualifying early (online: the host ends it for everyone)
    const live = game && (game.kind === 'online' ? !game.ended && game.phase !== 3 : game.S && game.S.phase !== 'done');
    const canEnd = live && (game.type === 'practice' || game.type === 'quali') &&
      ((mode === 'gp' && gp && game.kind === 'local') || (mode === 'online' && game.kind === 'online' && room && net && room.hostId === net.id()));
    $('pause-end').style.display = canEnd ? '' : 'none';
    $('pause-end').textContent = game && game.type === 'quali' ? 'End qualifying now' : 'End session now';
    updatePauseBtn();
    // (version 22: nothing above Resume, except online: the session keeps running there)
    $('pause-note').textContent = mode === 'online' ? 'The session keeps running while this menu is open.' : '';
    $('pause-quit').textContent = mode === 'online' ? 'Leave the room' : mode === 'tt' ? 'Quit time trial' : mode === 'daily' ? 'Quit this attempt' : 'Quit to menu';
    // (version 27: on a phone the buttons go two to a row - one left on its own takes the whole row)
    const half = ['pause-settings', 'pause-fs', 'pause-restart', 'pause-end'].map($).filter(function (b) { return getComputedStyle(b).display !== 'none'; });
    half.forEach(function (b, i) { b.classList.toggle('wide', half.length % 2 === 1 && i === half.length - 1); });
    Input.active = false;
  }
  /* Back to the game. Offline sessions count down 3-2-1 first (still frozen) so you can see where you are;
     now = true skips that (restarting or ending the session). */
  function resume(now) {
    $('pause').classList.add('hidden');
    $('settings').classList.add('hidden');
    if (game && game.kind === 'local') {
      if (now !== true && game.paused && !game.ended && game.S.phase !== 'done') game.startResume();
      else { game.cancelResume(); game.paused = false; }
    }
    Input.active = mode !== 'menu' && $('overlay').classList.contains('hidden');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    updatePauseBtn();
  }
  $('pausebtn').querySelector('button').addEventListener('click', function (e) { e.currentTarget.blur(); openPause(); });
  // phones and tablets: the on-screen controls (touch.js)
  let uprightPaused = false;
  $('pause-fs').classList.toggle('hidden', !fsSupported);
  $('pause-fs').addEventListener('click', function () { toggleFullscreen(); });
  window.TouchUI.init({
    pause: openPause,
    /* A phone held upright while driving: a notice covers the screen. Offline the game waits, and counts down 3-2-1 once
       the phone is turned sideways again; online the session carries on, as it does behind the pause menu. */
    rotate: function (upright) {
      const local = !!game && game.kind === 'local' && mode !== 'menu';
      $('rotate-sub').textContent = local ? 'The game waits until you do' : 'The session carries on while you turn it';
      if (!local) { uprightPaused = false; return; }
      if (upright) {
        if (!game.paused || game.resumeT > 0) { game.paused = true; game.cancelResume(); uprightPaused = true; }
      } else if (uprightPaused) {
        uprightPaused = false;
        if (game.paused && !pauseOpen() && !game.ended && game.S.phase !== 'done') game.startResume();
      }
    },
    mode: function () { syncSoundUI(); syncFsUI(); }
  });
  $('pause-resume').addEventListener('click', function () { resume(); });
  /* Phones: a tap on a pause-menu button with another finger still on the screen (a thumb resting on the gas) makes no
     'click' in the browser: press the button ourselves when the tap starts and ends on it. */
  (function () {
    const started = {};
    $('pause').addEventListener('touchstart', function (e) {
      for (let i = 0; i < e.changedTouches.length; i++) { const t = e.changedTouches[i]; started[t.identifier] = t.target && t.target.closest ? t.target.closest('button') : null; }
    }, { passive: true });
    $('pause').addEventListener('touchend', function (e) {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i], b = started[t.identifier];
        delete started[t.identifier];
        if (!b || e.touches.length === 0) continue;                 // one finger only: the browser's own click does it
        const at = document.elementFromPoint(t.clientX, t.clientY);
        if (at && at.closest && at.closest('button') === b && !b.disabled) { if (e.cancelable) e.preventDefault(); b.click(); }
      }
    }, { passive: false });
  })();
  $('pause-restart').addEventListener('click', function () {
    // (version 26: a Grand Prix race you have finished counts before it starts again)
    if (mode === 'gp' && gp && !gp.champ && raceDoneThen(function () { const k = gp.idx; startGpStage(k); })) return;
    resume(true);
    if (mode === 'gp' && gp) startGpStage(gp.idx); else if (mode === 'tt') startTT(true); else if (mode === 'daily') startDaily();
  });
  function sessionLive() { return game && (game.kind === 'online' ? !game.ended && game.phase !== 3 : game.S && game.S.phase !== 'done'); }
  $('pause-end').addEventListener('click', function () {
    if (!sessionLive()) { resume(true); return; }
    if (game.type !== 'quali') { resume(true); endSessionNow(); return; }
    // qualifying: a warning first
    let text;
    if (game.kind === 'online') text = 'This ends qualifying for everyone. Drivers who haven\'t set a lap time will start the race from the back of the grid.';
    else {
      const me = game.me, n = game.S.cars.length;
      text = me && me.bestLap !== null
        ? 'You keep your best lap (' + F1.fmtLap(me.bestLap) + '), which is P' + me.pos + ' right now. The other drivers will finish their laps, so you could drop back if they go faster.'
        : 'You haven\'t set a lap time yet, so you will start the race from the back of the grid (P' + n + ').';
    }
    confirmAction = null;
    $('confirm-title').textContent = 'End qualifying now?';
    $('confirm-yes').textContent = 'End qualifying';
    $('confirm-no').textContent = 'Keep driving';
    $('confirm-text').textContent = text;
    $('pause').classList.add('hidden');
    $('confirm').classList.remove('hidden');
  });
  /* The warning dialog is also used for other questions (leaving a season): o = { title, text, yes, no, onYes, onNo }. */
  let confirmAction = null;
  function askConfirm(o) {
    confirmAction = o;
    $('confirm-title').textContent = o.title;
    $('confirm-text').textContent = o.text;
    $('confirm-yes').textContent = o.yes;
    $('confirm-no').textContent = o.no;
    $('confirm').classList.remove('hidden');
  }
  function closeConfirm(backToPause, now) {
    $('confirm').classList.add('hidden');
    if (confirmAction) { const a = confirmAction; confirmAction = null; if (a.onNo) a.onNo(); return; }
    if (backToPause) $('pause').classList.remove('hidden'); else resume(now);
  }
  $('confirm-no').addEventListener('click', function () { closeConfirm(false); });
  clickOutside($('confirm'), function (t) { return t === $('confirm'); }, function () { closeConfirm(true); });
  clickOutside($('pause'), function (t) { return t === $('pause'); }, function () { resume(); });
  $('confirm-yes').addEventListener('click', function () {
    if (confirmAction) { const a = confirmAction; confirmAction = null; $('confirm').classList.add('hidden'); a.onYes(); return; }
    closeConfirm(false, true); endSessionNow();
  });
  function endSessionNow() {
    if (!sessionLive()) return;
    if (game.kind === 'online') { if (net) net.emit('endSession'); return; }
    if (game.type === 'quali') {
      $('busy-text').textContent = 'Finishing qualifying\u2026';
      $('busy-sub').textContent = 'The other drivers are completing their laps';
      $('busy-fill').style.width = '0%';
      $('busy').classList.remove('hidden');
      game.endEarly(function (f) { $('busy-fill').style.width = Math.round(f * 100) + '%'; });
    } else game.endEarly();
  }
  $('pause-quit').addEventListener('click', function () {
    if (mode === 'gp' && raceDoneThen(goHome)) return;
    if (mode === 'online') askLeaveRoom(true); else if (mode === 'tt') { goHome(); openTT(true); } else if (mode === 'daily') { goHome(); openDaily(); } else goHome();
  });
  /* Version 26: you have taken the chequered flag, the others are still finishing, and you quit or restart: the rest
     of the race runs at high speed in the background (as when you end qualifying), so it counts like any other race -
     your statistics, the championship or career round - and then `after` runs instead of the podium and results.
     false: your race isn't over (quitting before the flag is quitting early: the race doesn't count). */
  function raceDoneThen(after) {
    const g = game;
    if (!(g && g.kind === 'local' && g.S && g.S.type === 'race' && g.me && g.me.finished && !g.me.out)) return false;
    if (g.afterEnd || g.endHandled || (gp && gp.recorded)) return false;
    g.afterEnd = after;
    $('pause').classList.add('hidden');
    $('settings').classList.add('hidden');
    $('busy-text').textContent = 'Finishing the race\u2026';
    $('busy-sub').textContent = 'The other drivers are completing their last lap';
    $('busy-fill').style.width = '0%';
    $('busy').classList.remove('hidden');
    g.cancelResume(); g.paused = false;
    Input.active = false;
    if (g.S.phase !== 'done') g.runToEnd(function (f) { $('busy-fill').style.width = Math.round(f * 100) + '%'; });
    return true;      // (the session has already ended: the results are on their way, and afterEnd takes their place)
  }
  $('soundbtn').querySelector('button').addEventListener('click', function (e) { e.currentTarget.blur(); toggleSound(); });
  $('fsbtn').querySelector('button').addEventListener('click', function (e) { e.currentTarget.blur(); toggleFullscreen(); });
  // the game open in another tab, or brought back from the browser's cache: use the saved sound settings
  /* The camera distance (close / normal / far) while driving: C, or a controller's square / X button. */
  function cycleCamera() {
    if (mode === 'menu' || !game || game.kind === 'attract') return false;
    const order = ['close', 'normal', 'far'], d = Settings.data;
    d.zoom = order[(order.indexOf(d.zoom || 'normal') + 1) % order.length];
    Settings.save();
    toast('Camera: ' + d.zoom.charAt(0).toUpperCase() + d.zoom.slice(1));
    return true;
  }
  window.addEventListener('storage', function (e) { if (e.key === 'topdowngp.settings') { GameAudio.reload(); syncSoundUI(); } });
  window.addEventListener('pageshow', function () { GameAudio.reload(); syncSoundUI(); });
  window.addEventListener('keydown', function (e) {
    const tg = e.target && e.target.tagName;
    // M works everywhere except while typing (your name, a room code)
    const typing = tg === 'TEXTAREA' || tg === 'SELECT' || (tg === 'INPUT' && !/^(checkbox|radio|range|button|submit)$/i.test(e.target.type || ''));
    if (e.code === 'KeyM' && !e.repeat && !typing) {
      toggleSound();
      return;
    }
    // F: full screen on / off
    if (e.code === 'KeyF' && !e.repeat && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (fsSupported) toggleFullscreen();
      return;
    }
    // C: camera distance (close / normal / far) while driving
    if (e.code === 'KeyC' && !e.repeat && tg !== 'INPUT' && tg !== 'SELECT') {
      if (cycleCamera()) return;
    }
    // (version 22) the pause menu's keys: S = Settings, R = restart (straight away, like the button)
    if ((e.code === 'KeyS' || e.code === 'KeyR') && !e.repeat && !typing && pauseOpen() && $('settings').classList.contains('hidden') && $('confirm').classList.contains('hidden')) {
      if (e.code === 'KeyS') { $('pause-settings').click(); return; }
      if ($('pause-restart').style.display !== 'none') { $('pause-restart').click(); return; }
    }
    if (e.code !== 'Escape' && e.code !== 'KeyP') return;
    const tag = e.target && e.target.tagName;
    if (e.code === 'KeyP' && (tag === 'INPUT' || tag === 'SELECT')) return;
    if (!$('msgmenu').classList.contains('hidden')) { $('msgmenu').classList.add('hidden'); return; }
    if (!$('fsnotice').classList.contains('hidden')) { fsNoticeClose(null); return; }
    if (!$('ctl').classList.contains('hidden')) { closeControls(); return; }
    if (!$('settings').classList.contains('hidden')) { closeSettings(false); return; }
    if (!$('confirm').classList.contains('hidden')) { closeConfirm(true); return; }
    if (!$('dres').classList.contains('hidden')) { $('dres-back').click(); return; }
    if (pauseOpen()) resume(); else openPause();
  });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) { GameAudio.reload(); syncSoundUI(); }
    GameAudio.suspend(document.hidden);
    if (document.hidden && (mode === 'practice' || mode === 'gp' || mode === 'tt' || (mode === 'daily' && $('dres').classList.contains('hidden'))) && !pauseOpen()) openPause();
    if (document.hidden) {
      Input.keys = {};
      if (game && game.kind === 'online') game.sendNeutral();
    }
  });

  // ------------------------------------------------------------- online
  /* Version 27: the online connection's own script (socket.io) always comes from the game's server, never from the copy
     kept for playing offline - with no connection (or the server still waking up) it isn't there. The online screen
     then says so and the game tries again every few seconds (it said nothing and the buttons did nothing). */
  let ioTry = null;
  function ioMissing() {
    if (typeof window.io === 'function') return false;
    $('online-error').textContent = 'Can’t reach the game’s server. Check your internet connection: trying again…';
    if (!ioTry) {
      ioTry = setTimeout(function () { ioTry = null; if (!net && $('online').classList.contains('active')) ensureNet(); }, 4000);
      const sc = document.createElement('script');
      sc.src = '/socket.io/socket.io.js?t=' + Date.now();
      sc.onload = function () {
        if (typeof window.io !== 'function' || net) return;
        if ($('online').classList.contains('active')) { $('online-error').textContent = ''; ensureNet(); showFinder(finder.open); }
      };
      sc.onerror = function () { sc.remove(); };
      document.body.appendChild(sc);
    }
    return true;
  }
  function ensureNet() {
    if (net) return net;
    if (ioMissing()) return null;
    const socket = window.io({ transports: ['websocket', 'polling'], tryAllTransports: true });
    net = { socket: socket, ping: null, jitWorst: 0, id: function () { return socket.id; }, emit: function () { socket.emit.apply(socket, arguments); } };
    socket.on('room', onRoom);
    socket.on('session', onSession);
    socket.on('snap', function (m) { toOnline('onSnap', m); });
    socket.on('timing', function (m) { toOnline('onTiming', m); });
    socket.on('ev', function (m) { toOnline('onEvents', m); });
    socket.on('sessionEnd', function (m) { if (onlineLoading) onlineLoading.buf.push(['end', m]); else onSessionEnd(m); });
    socket.on('season', onSeason);
    socket.on('msg', onQuickMsg);
    socket.on('seasonEnded', function (m) {
      if (game && game.kind === 'online') game.ended = true;
      season = null;
      const sv = OnlineSeason.load(), fr = FriendSeason.load();
      if (sv && room && sv.code === room.code) OnlineSeason.clear();
      if (fr && room && fr.code === room.code) FriendSeason.clear();
      if (!(m && m.finished)) toast('The host has ended the championship');
    });
    socket.on('disconnect', function (reason) {
      if (room) {
        const hosting = season && !season.done && room.hostId === net.id();
        // (version 21) in the middle of a session the server keeps your car for 30 s: wait for the connection to come
        // back (it reconnects by itself), then carry on in the same car
        if (!hosting && game && game.kind === 'online' && !game.ended && reason !== 'io client disconnect' && reason !== 'io server disconnect') {
          netLost(room.code);
          return;
        }
        room = null; goHome();
        toast(hosting ? 'Lost connection — your season is paused: press Rejoin season to carry on' : 'Lost connection to the server');
      }
    });
    socket.on('connect', function () {
      const r = reconnect;
      if (!r) return;
      socket.emit('rejoinRoom', { code: r.code, token: myToken() }, function (res) {
        if (reconnect !== r) return;
        netBack();
        if (!res || !res.ok) { room = null; goHome(); toast('Lost connection to the server'); }
        // (back: the server sends the room, the session and where everyone is - onRoom / onSession)
      });
    });
    socket.on('connect_error', function () { $('online-error').textContent = 'Cannot reach the game server.'; });
    // ping every 2 s; also tell the room how our connection is doing (shown on their connection indicator)
    setInterval(function () {
      if (!socket.connected) return;
      const t0 = performance.now();
      socket.emit('lat', { p: net.ping || 0, j: net.jitWorst || 0 }, function () { net.ping = Math.round(performance.now() - t0); });
      net.jitWorst = 0;
    }, 2000);
    if (window.Account && window.Account.hello) window.Account.hello();     // (signed in: friends see you online)
    return net;
  }

  /* Version 21: the connection dropped in the middle of an online session. The game waits (up to 30 s, as long as the
     server keeps the car) with a note on the screen; the connection comes back by itself. (reconnect: near the top) */
  function netLost(code) {
    if (reconnect) return;
    reconnect = { code: code, timer: setTimeout(function () { netBack(); room = null; goHome(); toast('Lost connection to the server'); }, 30000) };
    if (game && game.kind === 'online') game.frozen = true;
    $('netlost').classList.remove('hidden');
  }
  function netBack() {
    if (!reconnect) return;
    clearTimeout(reconnect.timer);
    reconnect = null;
    $('netlost').classList.add('hidden');
  }

  function openOnline(code) {
    $('online-name').value = Settings.data.name || '';
    if (code) $('online-code').value = code;
    $('online-error').textContent = '';
    updateSeasonButtons();
    show('online');
    // (not on a phone: the on-screen keyboard would jump up and cover the screen)
    if (!Input.touch.active) setTimeout(function () { ($('online-name').value ? $('online-code') : $('online-name')).focus(); }, 50);
    ensureNet();
    showFinder(finder.open);
  }
  /* Your name for an online room. Null when it can't be used (names with "Top-Down GP" or "Odd Hours" in them): the
     message says why, and the room is not joined. */
  function playerName() {
    const n = $('online-name').value.replace(/\s+/g, ' ').trim() || 'Player';
    const prev = Settings.data.name || '';
    if (!window.Account.nameOk(n, prev && !F1.nameReserved(prev) ? prev : null, function (v) { $('online-name').value = v; Settings.data.name = v; Settings.save(); })) {
      $('online-name').value = prev && !F1.nameReserved(prev) ? prev : '';
      return null;
    }
    Settings.data.name = n;
    Settings.save();
    const A = window.Account;
    if (A.signedIn() && A.me && A.me.name !== n) A.rename(n);      // (signed in: one name everywhere)
    return n;
  }
  $('online-create').addEventListener('click', function () {
    const n = ensureNet();
    if (!n) return;                      // (no connection: the screen says so)
    $('online-error').textContent = '';
    const nm = playerName();
    if (nm === null) return;
    n.socket.emit('createRoom', { name: nm, token: myToken() }, function (res) {
      if (!res || !res.ok) { $('online-error').textContent = (res && res.error) || 'Could not create a room'; return; }
      history.replaceState(null, '', '?room=' + res.code);
    });
  });
  function joinCode() {
    const n = ensureNet();
    if (!n) return;
    const code = $('online-code').value.trim().toUpperCase();
    if (code.length !== 4) { $('online-error').textContent = 'Room codes have 4 characters'; return; }
    $('online-error').textContent = '';
    const sv = OnlineSeason.load();      // your own season's room: you come back as its host
    const nm = playerName();
    if (nm === null) return;
    n.socket.emit('joinRoom', { code: code, name: nm, token: myToken(), key: sv && sv.code === code ? sv.key : undefined }, function (res) {
      if (!res || !res.ok) { $('online-error').textContent = (res && res.error) || 'Could not join'; return; }
      history.replaceState(null, '', '?room=' + res.code);
    });
  }
  $('online-join').addEventListener('click', joinCode);
  $('online-code').addEventListener('keydown', function (e) { if (e.key === 'Enter') joinCode(); });

  /* Find a room: the rooms on the server, open ones first (Join), private ones locked (they are joined with the code
     from the host). While the list is open it is brought up to date every 3 seconds. */
  const finder = { open: false, timer: null, retry: null, last: null, shown: null };
  const ROOM_STATE = { lobby: 'In the lobby', results: 'In the lobby', stageResults: 'Between sessions', seasonBreak: 'Between races',
    p1: 'Practice 1 on', p2: 'Practice 2 on', p3: 'Practice 3 on', quali: 'Qualifying on', race: 'Race on', away: 'Paused: the host is away' };
  function roomWhat(r) {
    const parts = [];
    if (r.champ) parts.push('Championship' + (r.races ? (r.round ? ', round ' + r.round + ' of ' + r.races : ', ' + r.races + ' races') : ''));
    const T = r.track && F1.TRACK_DEFS[r.track];
    if (r.track === 'random') parts.push('Surprise track'); else if (T) parts.push(T.name);
    parts.push(ROOM_STATE[r.state] || 'In the lobby');
    parts.push(r.players + '/' + r.max + ' players');
    return parts.join(' · ');
  }
  const LOCK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" class="rlock"><path d="M6 11h12v10H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 11V7.5a3.5 3.5 0 0 1 7 0V11" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const UNLOCK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" class="rlock"><path d="M6 11h12v10H6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 11V7.5a3.5 3.5 0 0 1 6.8-1.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function renderRooms(list) {
    finder.last = list;
    const nOpen = list.filter(function (r) { return r.open; }).length, nPriv = list.length - nOpen;
    $('online-find-n').textContent = list.length ? (nOpen ? nOpen + ' open' : '') + (nOpen && nPriv ? ' · ' : '') + (nPriv ? nPriv + ' private' : '') : '';
    if (!finder.open) return;
    // (the same list as on screen: left as it is, so a Join being clicked is not swapped for a new button mid-click)
    const key = JSON.stringify(list);
    if (key === finder.shown) return;
    finder.shown = key;
    const box = $('online-rooms');
    box.innerHTML = '';
    if (!list.length) { box.appendChild(el('div', 'room-empty', 'No rooms right now: create one and send your friends the link')); return; }
    list.forEach(function (r) {
      const row = el('div', 'room-row' + (r.open ? '' : ' locked'));
      row.insertAdjacentHTML('beforeend', r.open ? UNLOCK : LOCK);
      const info = el('div', 'rinfo');
      info.append(el('b', null, r.host + "'s room"), el('span', null, roomWhat(r)));
      row.appendChild(info);
      if (r.open) {
        const full = r.players >= r.max, b = el('button', 'btn small', full ? 'Full' : 'Join');
        b.type = 'button';
        b.disabled = full;
        b.addEventListener('click', function () { $('online-code').value = r.code; joinCode(); });
        row.appendChild(b);
      } else row.appendChild(el('span', 'rcode', 'Code only'));
      box.appendChild(row);
    });
  }
  function findRooms() {
    if (!$('online').classList.contains('active')) { clearInterval(finder.timer); finder.timer = null; return; }
    const n = ensureNet();
    if (!n) return;
    n.socket.emit('listRooms', function (res) {
      if (res && res.ok) renderRooms(res.rooms || []);
      else if (finder.open && !finder.retry) finder.retry = setTimeout(function () { finder.retry = null; findRooms(); }, 600);   // (asked too soon)
    });
  }
  function showFinder(on) {
    finder.open = on;
    $('online-rooms').classList.toggle('hidden', !on);
    $('online-find').setAttribute('aria-expanded', on ? 'true' : 'false');
    clearInterval(finder.timer); finder.timer = null;
    finder.shown = null;
    if (on) {
      if (finder.last) renderRooms(finder.last);       // (the list from a moment ago, at once)
      else if (!$('online-rooms').children.length) $('online-rooms').appendChild(el('div', 'room-empty', 'Looking for rooms…'));
      finder.timer = setInterval(findRooms, 3000);
    }
    findRooms();
  }
  $('online-find').addEventListener('click', function () { showFinder(!finder.open); });

  function leaveRoom() {
    // (version 26: you took the flag and leave before the results: the race still goes into your statistics, at the
    // place you finished in - the server keeps that place for everyone else)
    const g = game;
    if (g && g.kind === 'online' && !g.ended && g.type === 'race' && g.myFin && !g.finCounted) {
      g.finCounted = true;
      const rs = room && room.settings;
      Career.race({ track: g.T.id, pos: g.myFin.pos, out: false, fl: false, pts: F1.POINTS[g.myFin.pos - 1] || 0, laps: g.laps || 0, online: true,
        cars: Object.keys(g.entries || {}).length, rain: !!g.rainSeen, level: rs && rs.aiCount > 0 ? rs.aiLevel : null });
    }
    if (net) net.socket.emit('leaveRoom');
    room = null;
    history.replaceState(null, '', location.pathname);
    goHome();
  }
  /* Leaving: the host of a season is warned that it pauses for everyone until they come back. */
  function askLeaveRoom(fromPause) {
    const hosting = room && net && season && !season.done && room.hostId === net.id();
    if (!hosting) { leaveRoom(); return; }
    $('pause').classList.add('hidden');
    askConfirm({
      title: 'Leave the season?', yes: 'Pause and leave', no: 'Stay',
      text: 'The season pauses for everyone until you come back. It is saved in this browser: press Rejoin season on the home screen to carry on.',
      onYes: leaveRoom,
      onNo: function () { if (fromPause) $('pause').classList.remove('hidden'); }
    });
  }
  $('lobby-leave').addEventListener('click', function () { askLeaveRoom(false); });
  $('hostaway-leave').addEventListener('click', leaveRoom);
  /* Your season: open the room again (as the host) from the copy in this browser. */
  function rejoinSeason() {
    const sv = OnlineSeason.load();
    if (!sv) { rejoinFriendSeason(); return; }
    openOnline();
    const n = ensureNet();
    if (!n) return;
    $('online-error').textContent = 'Opening your season…';
    const nm = playerName();
    if (nm === null) return;
    n.socket.emit('rejoinSeason', { code: sv.code, key: sv.key, season: sv.season, name: nm, token: myToken() }, function (res) {
      if (!res || !res.ok) { $('online-error').textContent = (res && res.error) || 'Could not open the season'; return; }
      $('online-error').textContent = '';
      history.replaceState(null, '', '?room=' + res.code);
      if (res.moved) toast('Your season is in room ' + res.code + ' now — send your friends the new invite link');
    });
  }
  /* A friend's season: join its room again with the code this browser remembered. */
  function rejoinFriendSeason() {
    const fr = FriendSeason.load();
    if (!fr) { updateSeasonButtons(); return; }
    openOnline(fr.code);
    const n = ensureNet();
    if (!n) return;
    $('online-error').textContent = 'Joining the season…';
    const nm = playerName();
    if (nm === null) return;
    n.socket.emit('joinRoom', { code: fr.code, name: nm, token: myToken() }, function (res) {
      if (!res || !res.ok) {
        $('online-error').textContent = /No room/.test((res && res.error) || '')
          ? (fr.host || 'The host') + ' has not opened the season again yet. Try again when they are back.' : (res && res.error) || 'Could not join';
        return;
      }
      $('online-error').textContent = '';
      history.replaceState(null, '', '?room=' + res.code);
    });
  }
  $('home-rejoin').addEventListener('click', rejoinSeason);
  $('os-rejoin').addEventListener('click', rejoinSeason);
  $('os-end').addEventListener('click', function () {
    const sv = OnlineSeason.load();
    if (!sv) {
      // a friend's season: just forget it in this browser
      if (FriendSeason.load()) { FriendSeason.clear(); updateSeasonButtons(); toast('Removed — you can still join again with the room code'); }
      return;
    }
    askConfirm({
      title: 'End your season?', yes: 'End the season', no: 'Keep it',
      text: 'The championship ends for everyone and can\'t be continued. Results so far are not kept.',
      onYes: function () {
        const n = ensureNet();
        if (!n) { toast('Can’t reach the game’s server: try again when you’re online'); return; }
        n.socket.emit('endSeason', { code: sv.code, key: sv.key });
        OnlineSeason.clear();
        updateSeasonButtons();
        toast('Season ended');
      }
    });
  });
  $('st-copy').addEventListener('click', function () { $('lobby-copy').click(); });
  $('lobby-copy').addEventListener('click', function () {
    if (!room) return;
    const link = location.origin + location.pathname + '?room=' + room.code;
    const done = function () { toast('Invite link copied — send it to your friends'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(link).then(done, function () { window.prompt('Copy this link:', link); });
    else window.prompt('Copy this link:', link);
  });
  $('lobby-start').addEventListener('click', function () { if (net) net.socket.emit('start'); });
  $('lobby-open').querySelectorAll('button').forEach(function (b) {
    b.addEventListener('click', function () { if (net && room && room.hostId === net.id()) net.socket.emit('roomOpen', b.dataset.v === '1'); });
  });
  $('lobby-ready').addEventListener('click', function () {
    if (!net || !room) return;
    const meP = room.players.find(function (p) { return p.id === net.id(); });
    net.socket.emit('ready', !(meP && meP.ready));
  });

  // ------------------------------------------------------------- quick messages (online, ready-made)
  const bubbles = {};            // player id -> { text, until }: shown next to the name in the lobby
  let msgNext = 0;               // one message every 2 seconds
  (function buildMsgMenu() {
    const box = $('msg-groups');
    let i = 0;
    F1.QUICK_MSGS.forEach(function (g) {
      const grp = el('div', 'msg-group'), row = el('div', 'row');
      grp.appendChild(el('h4', null, g.title));
      g.items.forEach(function (text) {
        const idx = i++, b = el('button', 'msg-btn', text);
        b.type = 'button';
        b.addEventListener('click', function () { sendQuickMsg(idx); });
        row.appendChild(b);
      });
      grp.appendChild(row);
      box.appendChild(grp);
    });
  })();
  function sendQuickMsg(i) {
    if (!net || !room) return;
    const now = performance.now();
    if (now < msgNext) { toast('One message every 2 seconds'); return; }
    msgNext = now + 2000;
    net.socket.emit('msg', i);
    $('msgmenu').classList.add('hidden');
  }
  document.querySelectorAll('.msg-open').forEach(function (b) {
    b.addEventListener('click', function () { if (room && net) $('msgmenu').classList.remove('hidden'); });
  });
  $('msg-close').addEventListener('click', function () { $('msgmenu').classList.add('hidden'); });
  clickOutside($('msgmenu'), function (t) { return t === $('msgmenu'); }, function () { $('msgmenu').classList.add('hidden'); });
  /* A message from someone in the room: a bubble by their name in the lobby, a pop-up on the other screens. */
  function onQuickMsg(m) {
    if (!room || !m) return;
    const p = room.players.find(function (x) { return x.id === m.id; }), text = F1.QUICK_LIST[m.m];
    if (!p || !text) return;
    if ($('lobby').classList.contains('active')) {
      bubbles[p.id] = { text: text, until: performance.now() + 4500 };
      renderLobby(room);
      setTimeout(function () { if (room && $('lobby').classList.contains('active')) renderLobby(room); }, 4600);
      return;
    }
    const box = $('msgpop'), it = el('div', 'msgpop-item');
    it.append(el('b', null, p.name + (net && p.id === net.id() ? ' (you)' : '') + ':'), document.createTextNode(text));
    box.appendChild(it);
    while (box.children.length > 4) box.removeChild(box.firstChild);
    setTimeout(function () { it.classList.add('out'); }, 4200);
    setTimeout(function () { if (it.parentNode) it.parentNode.removeChild(it); }, 4600);
  }
  $('results-lobby').addEventListener('click', function () { if (net) net.socket.emit('backToLobby'); });

  function fillSelect(sel, options, value) {
    const key = JSON.stringify(options);
    if (sel.dataset.key !== key) {
      sel.innerHTML = '';
      options.forEach(function (o) { const op = el('option', null, o[1]); op.value = o[0]; sel.appendChild(op); });
      sel.dataset.key = key;
    }
    sel.value = String(value);
  }

  /* "Ana", "Ana and Ben", "Ana, Ben and Cal" */
  function listNames(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  let lastDriverKey = '';
  /* Online room (version 20): the track, or a championship's calendar, chosen from the track pictures as on the setup
     pages (the host); everyone else sees the same box, without the button. */
  function showLobbyTrack(id, isHost) {
    const box = $('lobby-trackpick'), key = id + '|' + isHost;
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    showTrackPick('lobby', id, { selected: id, surprise: true, onPick: function (nid) { if (net) net.socket.emit('settings', { track: nid }); } });
    lockPick(box, isHost);
  }
  function showLobbyCal(cal, isHost) {
    const box = $('lobby-calpick'), key = JSON.stringify([cal, isHost]);
    if (box.dataset.key === key) return;
    box.dataset.key = key;
    const o = { calendar: cal.slice(), onChange: function () { if (net) net.socket.emit('settings', { calendar: o.calendar.slice() }); } };
    showCalendarPick(cal, o, 'lobby-calpick');
    lockPick(box, isHost);
  }
  function lockPick(box, isHost) {
    box.classList.toggle('ro', !isHost);
    if (isHost) { box.setAttribute('tabindex', '0'); box.setAttribute('role', 'button'); return; }
    box.onclick = null; box.onkeydown = null; box.removeAttribute('tabindex'); box.setAttribute('role', 'group');
    const b = box.querySelector('.btn'); if (b) b.remove();
  }
  function renderLobby(r) {
    const me = net.id();
    const isHost = r.hostId === me;
    $('lobby-code').textContent = r.code;
    $('lobby-count').textContent = '(' + r.players.length + '/' + r.maxHumans + ')';
    const list = $('lobby-players');
    list.innerHTML = '';
    r.players.forEach(function (p) {
      const li = el('li', p.id === me ? 'me' : '');
      const d = p.driverId ? F1.driver(p.driverId) : null;
      const t = d ? F1.team(d.team) : null;
      const dot = el('span', 'dot');
      if (t) dot.style.background = teamColor(t);
      li.append(dot, el('span', null, p.name + (p.id === me ? ' (you)' : '')));
      if (p.id === r.hostId) li.appendChild(el('span', 'host', 'HOST'));
      if (p.ready) li.appendChild(el('span', 'ready', '✓ READY'));
      li.appendChild(el('span', 'pdrv', d ? '#' + d.number + ' ' + d.name : 'picking…'));
      const bub = bubbles[p.id];
      if (bub && bub.until > performance.now()) li.appendChild(el('span', 'bubble', bub.text));
      list.appendChild(li);
    });
    $('lobby-open').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', (b.dataset.v === '1') === !!r.open); b.disabled = !isHost; });
    $('lobby-open-note').textContent = r.open ? 'Anyone can join from Find a room' : 'Friends join with the code ' + r.code + (isHost ? '' : ' (the host decides)');
    const meP = r.players.find(function (p) { return p.id === me; });
    $('lobby-ready').classList.toggle('on', !!(meP && meP.ready));
    $('lobby-ready').textContent = meP && meP.ready ? '✓ Ready' : 'Ready';
    const s = r.settings;
    // championship: a calendar of 2 tracks or more (up to every track, each once) instead of one track
    const champ = s.mode === 'champ', cal = s.calendar || [];
    $('set-mode').value = champ ? 'champ' : 'single';
    $('lobby-cal').classList.toggle('hidden', !champ);
    $('set-track-wrap').classList.toggle('hidden', champ);
    if (champ) showLobbyCal(cal, isHost);
    $('lobby-cal-n').textContent = cal.length ? '(' + cal.length + (cal.length === 1 ? ' race' : ' races') + ')' : (isHost ? '(choose 2 or more tracks)' : '');
    fillSelect($('set-track'), [['random', 'Surprise me']].concat(Object.keys(F1.TRACK_DEFS).map(function (id) { return [id, F1.TRACK_DEFS[id].name]; })), s.track);
    if (!champ) showLobbyTrack(s.track, isHost);
    ['p1', 'p2', 'p3'].forEach(function (k) { fillSelect($('set-' + k), [[0, 'Skip'], [1, '1 lap'], [2, '2 laps'], [3, '3 laps']], s[k] || 0); });
    fillSelect($('set-quali'), [[0, 'Random grid'], [1, '1 lap'], [2, '2 laps'], [3, '3 laps'], [4, '4 laps'], [5, '5 laps']], s.qualiLaps);
    const raceOpts = []; for (let i = 1; i <= MAX_RACE_LAPS; i++) raceOpts.push([i, i + (i === 1 ? ' lap' : ' laps')]);
    fillSelect($('set-race'), raceOpts, Math.min(MAX_RACE_LAPS, s.raceLaps));
    $('set-reverse').value = s.reverseGrid && s.qualiLaps > 0 ? '1' : '0';
    const aiMax = 22 - r.players.length, aiOpts = [];
    for (let i = 0; i <= 21; i++) aiOpts.push([i, i > aiMax ? i + ' (max ' + aiMax + ')' : (i === aiMax ? i + ' (full grid)' : String(i))]);
    fillSelect($('set-ai'), aiOpts, s.aiCount);
    $('set-level').value = s.aiLevel;
    $('set-draft').value = s.drafting === false ? '0' : '1';
    $('set-tyres').value = s.tyreWear === false ? '0' : '1';
    $('set-weather').value = s.weather === false ? '0' : '1';
    $('set-teampace').value = s.teamPace === true ? '1' : '0';
    ['set-mode', 'set-track', 'set-p1', 'set-p2', 'set-p3', 'set-quali', 'set-race', 'set-ai', 'set-level', 'set-draft', 'set-tyres', 'set-weather', 'set-teampace'].forEach(function (id) { $(id).disabled = !isHost; });
    $('set-reverse').disabled = !isHost || !(s.qualiLaps > 0);       // a reverse grid needs qualifying
    $('lobby-hostnote').textContent = isHost ? '' : '(host decides)';
    $('lobby-start').style.display = isHost ? '' : 'none';
    const first = ['p1', 'p2', 'p3'].find(function (k) { return s[k] > 0; }) || (s.qualiLaps > 0 ? 'quali' : 'race');
    $('lobby-start').textContent = champ ? (cal.length >= 2 ? 'Start season (' + cal.length + ' races)' : 'Pick at least 2 tracks')
      : first === 'race' ? 'Start race' : 'Start ' + STAGE_NAME[first];
    // the session starts when everyone (the host too) has pressed Ready - and (version 24) with two players at least:
    // online is for racing each other, not for practising alone with AI cars
    const notReady = r.players.filter(function (p) { return !p.ready; }).map(function (p) { return p.id === me ? 'you' : p.name; });
    const alone = r.players.length < (r.minHumans || 2);
    if (!(champ && cal.length < 2)) {
      if (alone) $('lobby-start').appendChild(el('small', null, 'Waiting for another player to join'));
      else if (notReady.length) $('lobby-start').appendChild(el('small', null, 'Waiting for ' + listNames(notReady) + ' to press Ready'));
    }
    $('lobby-start').disabled = (champ && cal.length < 2) || alone || notReady.length > 0;
    $('lobby-waiting').style.display = isHost ? 'none' : '';
    $('lobby-waiting').textContent = notReady.length ? 'Waiting for ' + listNames(notReady) + ' to press Ready' : 'Waiting for the host to start…';
    const mine = r.players.find(function (p) { return p.id === me; });
    const takenBy = {};
    r.players.forEach(function (p) { if (p.driverId && p.id !== me) takenBy[p.driverId] = p.name; });
    const key = JSON.stringify([takenBy, mine && mine.driverId]);
    if (key !== lastDriverKey) {
      lastDriverKey = key;
      buildDrivers($('lobby-drivers'), {
        selected: mine && mine.driverId,
        takenBy: takenBy,
        onPick: function (id) { net.socket.emit('pickDriver', id); }
      });
    }
  }
  ['set-mode', 'set-track', 'set-p1', 'set-p2', 'set-p3', 'set-quali', 'set-reverse', 'set-race', 'set-ai', 'set-level', 'set-draft', 'set-tyres', 'set-weather', 'set-teampace', 'set-damage'].forEach(function (id) {
    $(id).addEventListener('change', function () {
      const map = { 'set-mode': 'mode', 'set-track': 'track', 'set-p1': 'p1', 'set-p2': 'p2', 'set-p3': 'p3', 'set-quali': 'qualiLaps', 'set-reverse': 'reverseGrid',
        'set-race': 'raceLaps', 'set-ai': 'aiCount', 'set-level': 'aiLevel', 'set-draft': 'drafting', 'set-tyres': 'tyreWear', 'set-weather': 'weather', 'set-teampace': 'teamPace', 'set-damage': 'damage' };
      const v = this.value, msg = {}, onOff = id === 'set-reverse' || id === 'set-draft' || id === 'set-tyres' || id === 'set-weather' || id === 'set-teampace' || id === 'set-damage';
      msg[map[id]] = onOff ? v === '1' : (id === 'set-mode' || id === 'set-track' || id === 'set-level') ? v : Number(v);
      if (net) net.socket.emit('settings', msg);
    });
  });

  let roomAt = 0;
  function onRoom(r) {
    room = r;
    roomAt = performance.now();
    mode = 'online';
    if (!r.season) { const fr = FriendSeason.load(); if (fr && fr.code === r.code) FriendSeason.clear(); }
    const inSession = game && game.kind === 'online' && !game.ended;
    // an online season waits while its host is away, then carries on after a 3-2-1
    $('hostaway').classList.toggle('hidden', !r.hostAway);
    if (r.hostAway) $('hostaway-text').textContent = (r.awayName || 'The host') + ' has left the room. The season carries on as soon as they come back.';
    if (game && game.kind === 'online') game.setPause(!!r.hostAway, r.resumeIn || 0);
    if (r.hostAway) $('pause').classList.add('hidden');
    updatePauseBtn();
    if (r.state === 'lobby' && !inSession) {
      if (!$('lobby').classList.contains('active')) {
        if (game && game.kind === 'online') startAttract();
        clearInterval(resultsTimer);
        lastResults = null;
        $('pause').classList.add('hidden');
        show('lobby');
        if (!lobbyNoticeShown) { lobbyNoticeShown = true; fsGate(function () { /* stay in the lobby */ }); }
      }
      renderLobby(r);
    } else if ($('lobby').classList.contains('active')) {
      renderLobby(r);
    }
    maybeShowSeasonBreak();
    updateResultsButtons();
    if ($('standings').classList.contains('active') && standingsCtx === 'online') showOnlineStandings();
  }

  /* Between two rounds of a season with nothing else on screen (the host opened the season again): the standings. */
  function maybeShowSeasonBreak() {
    if (!room || room.state !== 'seasonBreak' || !season) return;
    if (game && game.kind === 'online' && !game.ended) return;
    if ($('results').classList.contains('active') || $('standings').classList.contains('active')) return;
    showOnlineStandings();
  }

  /* The season of this room (championship standings, your car), from the server. The host keeps a copy. */
  function onSeason(sv) {
    const first = !season;
    // career: the season just finished while you were in it
    if (sv && sv.done && season && !season.done && sv.you) {
      const st = onlineStandings(sv);
      Career.season(!!st.drivers.length && st.drivers[0].e.eid === sv.you, Array.isArray(sv.calendar) ? sv.calendar.length : 0);
    }
    season = sv;
    if (sv && sv.save) {
      if (sv.done) OnlineSeason.clear();
      else OnlineSeason.save({ code: sv.save.code, key: sv.save.key, season: sv.save.season, at: Date.now() });
    } else if (sv && sv.code) {
      // racing in a friend's season: remember the room, for the Rejoin season button
      if (sv.done || !sv.you) { const fr = FriendSeason.load(); if (fr && fr.code === sv.code) FriendSeason.clear(); }
      else FriendSeason.save({ code: sv.code, host: sv.host || null, played: sv.rounds.length, of: sv.calendar.length, at: Date.now() });
    }
    if (sv && first && sv.rounds.length && !sv.done) {
      const me = sv.entrants.find(function (e) { return e.eid === sv.you; });
      const raced = me && sv.rounds.some(function (rd) { return rd.res.some(function (x) { return x.eid === me.eid; }); });
      const d = me ? F1.driver(me.driverId) : null;
      if (!me) toast('Every car is taken this season — you can watch the races');
      else if (raced) toast('Welcome back: you are driving #' + d.number + ' ' + d.name + ' again');
      else toast('You have joined the season as #' + d.number + ' ' + d.name + ' — your points start now');
    }
    if ($('standings').classList.contains('active') && standingsCtx === 'online') showOnlineStandings();
    maybeShowSeasonBreak();
    updateResultsButtons();
  }

  /* An online session whose track is still getting ready (the card is up): what the server sends meanwhile is kept
     and passed on, in order, once the session is on. */
  let onlineLoading = null;
  function toOnline(fn, m) {
    if (onlineLoading) { onlineLoading.buf.push([fn, m]); return; }
    if (game && game.kind === 'online') game[fn](m);
  }
  function onSession(info) {
    const wait = onlineLoading = { buf: [] };
    withTrack(info.track, function () {
      if (onlineLoading !== wait) return;
      onlineLoading = null;
      startOnline(info);
      for (let i = 0; i < wait.buf.length; i++) {
        const x = wait.buf[i];
        if (x[0] === 'end') onSessionEnd(x[1]);
        else if (game && game.kind === 'online') game[x[0]](x[1]);
      }
    });
  }
  function startOnline(info) {
    mode = 'online';
    clearInterval(resultsTimer);
    $('pause').classList.add('hidden');
    $('settings').classList.add('hidden');
    $('msgmenu').classList.add('hidden');
    game = new window.OnlineGame(net, info);
    keepTracks(info.track);
    // joining a paused season (or the host coming back): wait with everyone else
    if (room && (room.hostAway || room.resumeIn)) game.setPause(!!room.hostAway, Math.max(0, (room.resumeIn || 0) - (performance.now() - roomAt)));
    R.resetEffects();
    GameAudio.newSession();
    show(null);
    if (info.surprise && F1.TRACK_DEFS[info.track]) revealTrack(info.track, 'This weekend you race at');
  }

  function onSessionEnd(m) {
    // career: only a session you were driving in, and only once (the results can be sent again)
    if (game && game.kind === 'online' && !game.ended && game.myId !== null && m && m.results) {
      const code = game.code(game.myId), own = m.results.find(function (r) { return r.driverId === code && !r.isAI; });
      const rs = room && room.settings;      // (the weekend's settings: AI difficulty, sessions)
      if (own && m.type === 'race' && !own.left) Career.race({ track: m.track, pos: own.pos, out: !!own.out, fl: !!own.fl, pts: own.pts || 0, laps: own.laps || 0, online: true,
        grid: own.grid, ovt: own.ovt || 0, cars: m.results.length, rain: !!game.rainSeen,
        level: rs && rs.aiCount > 0 ? rs.aiLevel : null, full: !!(rs && rs.p1 > 0 && rs.p2 > 0 && rs.p3 > 0 && rs.qualiLaps > 0) });
      if (own && m.type === 'quali' && own.pos === 1 && own.best !== null && !own.out) Career.pole();
    }
    if (game && game.kind === 'online') game.ended = true;
    mode = 'online';
    if (m.type === 'race' && game && game.kind === 'online' && game.log) m.chart = game.log.result();     // (version 21: the race charts)
    showResults(m, 'online');
  }
  function showResults(m, ctx) {
    PlayTime.flush();
    window.Account.cloudSync('session');          // (version 20: cloud save after each session)
    $('busy').classList.add('hidden');
    $('confirm').classList.add('hidden');
    lastResults = m;
    resultsCtx = ctx;
    const T = F1.TRACK_DEFS[m.track], race = m.type === 'race';
    const what = m.stage && m.stage !== 'race' ? STAGE_NAME[m.stage] : m.type === 'quali' ? 'Qualifying' : m.type === 'race' ? 'Results' : 'Practice';
    $('results-title').textContent = (m.round ? 'Round ' + m.round + ' ' + what.toLowerCase() : what) + ': ' + T.name;
    // qualifying with a reverse grid: m.grid = driver ids in the order they start the race
    const revGrid = m.type === 'quali' && m.grid && m.grid.length ? m.grid : null;
    const me = net && net.id();
    const local = ctx === 'gp' || ctx === 'champ';
    const myPlayer = local ? { driverId: gp && gp.opts.driverId } : room && room.players.find(function (p) { return p.id === me; });
    let fastest = null;
    m.results.forEach(function (r) { if (r.best !== null && (fastest === null || r.best < fastest)) fastest = r.best; });
    const tyres = race && m.results.some(function (r) { return !!r.tyres; });
    // (version 21: the columns of the pictures - a race: place, places gained, driver and team, time, best lap, tyres, points)
    const cols = [['Pos', 'pos'], race ? ['', 'chg'] : null, ['Driver', ''], [race ? 'Time' : 'Gap', 'r'], ['Best lap', race ? 'r best-col' : 'r'], race ? null : ['Laps', 'r laps-col'],
      tyres ? ['Tyres', 'ty-col'] : null, revGrid ? ['Starts', 'r'] : null, race ? ['Points', 'r pts-col'] : null].filter(Boolean);
    const head = $('results-head');
    head.innerHTML = '';
    const hr = el('tr');
    cols.forEach(function (c) { const th = el('th', c[1], c[0]); if (c[0] === 'Tyres') th.title = 'Tyres used, in order'; hr.appendChild(th); });
    head.appendChild(hr);
    const body = $('results-body');
    body.innerHTML = '';
    m.results.forEach(function (r) {
      const d = F1.driver(r.driverId), t = F1.team(d.team), mine = myPlayer && myPlayer.driverId === r.driverId;
      const tr = el('tr', mine ? 'me' : '');
      tr.appendChild(el('td', 'pos', String(r.pos)));
      if (race) {
        const g = r.grid && !r.out ? r.gained || 0 : null;
        const td = el('td', 'chg' + (g > 0 ? ' up' : g < 0 ? ' down' : ''), g === null ? '' : g > 0 ? '▲' + g : g < 0 ? '▼' + -g : '–');
        if (r.grid) td.title = 'Started P' + r.grid + (r.ovt !== undefined ? ', ' + r.ovt + (r.ovt === 1 ? ' overtake' : ' overtakes') : '');
        tr.appendChild(td);
      }
      const td = el('td', 'drv'), bar = el('span', 'bar');
      bar.style.background = teamColor(t);
      td.append(bar, el('b', null, d.name + (r.isAI ? '' : ' (' + (local ? 'you' : mine ? 'you' : r.name || 'Player') + ')')), el('span', 'tm', t.name));
      tr.appendChild(td);
      const gapTd = el('td', 'r', r.gap);
      if (r.pen) gapTd.appendChild(el('span', 'pen', '+' + r.pen + 's pen'));
      tr.appendChild(gapTd);
      tr.appendChild(el('td', 'r' + (race ? ' best-col' : '') + (r.best !== null && r.best === fastest && race ? ' purple' : ''), r.best !== null ? F1.fmtLap(r.best) : '—'));
      if (!race) tr.appendChild(el('td', 'r laps-col', String(r.laps)));
      if (tyres) {
        const tyTd = el('td', 'ty-col');
        (r.tyres || '').split('').forEach(function (k) {
          const ty = F1.TYRES[k];
          if (!ty) return;
          const ring = el('span', 'mini-tyre', k); ring.style.setProperty('--tc', ty.col); ring.title = ty.name;
          tyTd.appendChild(ring);
        });
        tr.appendChild(tyTd);
      }
      if (revGrid) tr.appendChild(el('td', 'r', 'P' + (revGrid.indexOf(r.driverId) + 1)));
      if (race) {
        const ptsTd = el('td', 'r pts-col' + (r.pts ? ' pts' : ''), r.pts ? '+' + r.pts : '');
        if (r.flPt) ptsTd.title = 'Includes 1 point for the fastest lap';
        tr.appendChild(ptsTd);
      }
      body.appendChild(tr);
    });
    showRaceStats(m, myPlayer, local);
    // (version 21: the race charts, in their tabs)
    resTab = 'table';
    resFollow = {};
    if (m.chart) m.chart.final = m.results.map(function (r) { return r.driverId; });   // (the classification, after penalties)
    $('res-tabs').classList.toggle('hidden', !(race && m.chart));
    showResTab('table');
    clearInterval(resultsTimer);
    if (local) {
      const mine = m.results.find(function (r) { return !r.isAI; });
      if (m.type === 'practice') $('results-note').textContent = mine && mine.best !== null ? 'Your best lap ' + F1.fmtLap(mine.best) + ', P' + mine.pos : 'No lap time set';
      else if (m.type === 'quali') $('results-note').textContent = !mine ? '' : revGrid ? 'Reverse grid: you start the race from P' + (revGrid.indexOf(mine.driverId) + 1)
        : 'You start the race from P' + mine.pos;
      else $('results-note').textContent = mine ? (mine.out ? 'You did not finish' : 'You finished P' + mine.pos + (mine.pts ? ', ' + mine.pts + (mine.pts === 1 ? ' point' : ' points') : '')) : '';
    } else if (m.next && m.nextIn) {
      let left = m.nextIn;
      const say = function () {
        const myStart = revGrid && myPlayer ? revGrid.indexOf(myPlayer.driverId) + 1 : 0;
        return (m.next === 'race' ? 'The race' : STAGE_NAME[m.next]) + ' starts in ' + left + ' s' +
          (m.next === 'race' && m.type === 'quali' ? (revGrid ? ', reverse grid' + (myStart ? ': you start P' + myStart : '') : ', from your qualifying position') : '');
      };
      $('results-note').textContent = say();
      resultsTimer = setInterval(function () {
        left--;
        if (left <= 0) { clearInterval(resultsTimer); $('results-note').textContent = 'Starting…'; return; }
        $('results-note').textContent = say();
      }, 1000);
    } else {
      $('results-note').textContent = '';
    }
    $('pause').classList.add('hidden');
    // a race: the top three on the podium first (the results come up after a few seconds, or on a click)
    if (!(race && showPodium(m, myPlayer, local))) show('results');
    updateResultsButtons();
  }
  /* The tabs of a race's results (version 21): the table, or one of the charts. */
  let resTab = 'table', resFollow = {};
  function showResTab(t) {
    resTab = t;
    document.querySelectorAll('#res-tabs button').forEach(function (b) {
      const on = b.dataset.v === t;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    $('results-wrap').classList.toggle('hidden', t !== 'table');
    $('res-chart').classList.toggle('hidden', t === 'table');
    if (t !== 'table' && lastResults && lastResults.chart) requestAnimationFrame(function () { window.RaceCharts.draw($('res-chart'), lastResults.chart, t, resFollow); });
  }
  document.querySelectorAll('#res-tabs button').forEach(function (b) { b.addEventListener('click', function () { showResTab(b.dataset.v); }); });
  window.addEventListener('resize', function () { if (resTab !== 'table' && $('results').classList.contains('active')) showResTab(resTab); });

  /* The podium (version 21): the top three on their steps with their cars, confetti in the winner's colours. */
  let podiumTimer = null;
  function showPodium(m, myPlayer, local) {
    const top = m.results.filter(function (r) { return !r.out && r.pos <= 3; }).sort(function (a, b) { return a.pos - b.pos; });
    if (!top.length) return false;
    const T = F1.TRACK_DEFS[m.track], win = top[0], wd = F1.driver(win.driverId), wt = F1.team(wd.team);
    // (the race distance: the most laps anyone did - a winner placed by a rival's time penalty may not have crossed the line again)
    const laps = m.results.reduce(function (a, r) { return Math.max(a, r.laps || 0); }, 0);
    $('podium-sub').textContent = (m.round ? 'Round ' + m.round + ', ' : '') + T.name + (laps ? ', ' + laps + (laps === 1 ? ' lap' : ' laps') : '');
    const winMine = myPlayer && myPlayer.driverId === win.driverId;
    const who = winMine ? 'You' : !win.isAI && !local && win.name ? win.name : wd.name.split(' ').slice(-1)[0];
    $('podium-title').textContent = who + (winMine ? ' win!' : ' wins!');
    let fastest = null;
    m.results.forEach(function (r) { if (r.best !== null && (fastest === null || r.best < fastest)) fastest = r.best; });
    const box = $('podium-steps');
    box.innerHTML = '';
    const trophy = '<svg class="pd-trophy" viewBox="0 0 48 48" aria-hidden="true"><path d="M14 6h20v8c0 7-4 12-10 13-6-1-10-6-10-13z" fill="#ffd600"/><path d="M14 9H7c0 7 3 11 8 11M34 9h7c0 7-3 11-8 11" fill="none" stroke="#ffd600" stroke-width="3"/><rect x="21" y="27" width="6" height="8" fill="#ffd600"/><rect x="15" y="35" width="18" height="5" rx="1.5" fill="#ffd600"/></svg>';
    [2, 1, 3].forEach(function (p) {
      const r = top.find(function (x) { return x.pos === p; });
      const col = el('div', 'pd-col p' + p);
      if (!r) { box.appendChild(col); return; }
      const d = F1.driver(r.driverId), t = F1.team(d.team), mine = myPlayer && myPlayer.driverId === r.driverId;
      col.style.setProperty('--tc', teamColor(t));
      if (p === 1) col.insertAdjacentHTML('beforeend', trophy);
      const car = el('div', 'pd-car'), cv = document.createElement('canvas');
      car.appendChild(cv);
      col.appendChild(car);
      requestAnimationFrame(function () { Renderer.carPreview(cv, t); });
      const nm = el('div', 'pd-name'), b = el('b', null, d.name);
      if (mine) b.appendChild(el('i', 'pd-you', local ? 'You' : myPlayer.name || 'You'));
      else if (!r.isAI && !local) b.appendChild(el('i', 'pd-you', String(r.name || 'Player').slice(0, 12)));
      nm.append(b, el('span', null, t.name), el('em', null, r.best !== null && r.best === fastest ? F1.fmtLap(r.best) + ' fastest lap' : p === 1 ? (laps ? laps + (laps === 1 ? ' lap' : ' laps') : '') : r.gap));
      col.appendChild(nm);
      const step = el('div', 'pd-step');
      step.appendChild(el('b', null, String(p)));
      col.appendChild(step);
      box.appendChild(col);
    });
    // confetti in the winner's team colours, falling
    const cf = $('podium-confetti'), cols = [wt.ui, wt.primary, wt.secondary, wt.accent, '#ffffff'].filter(function (c, i, a) { return c && a.indexOf(c) === i; });
    cf.innerHTML = '';
    for (let i = 0; i < 90; i++) {
      const c = el('i');
      c.style.left = (Math.random() * 100).toFixed(1) + '%';
      c.style.background = cols[i % cols.length];
      c.style.setProperty('--r', Math.round(Math.random() * 360) + 'deg');
      c.style.setProperty('--s', (0.55 + Math.random() * 0.7).toFixed(2));
      c.style.setProperty('--y', (Math.pow(Math.random(), 1.9) * 72).toFixed(1) + 'vh');
      c.style.animationDuration = (3.2 + Math.random() * 3).toFixed(2) + 's';
      c.style.animationDelay = (-Math.random() * 6).toFixed(2) + 's';
      cf.appendChild(c);
    }
    const mine = myPlayer && m.results.find(function (r) { return r.driverId === myPlayer.driverId; });
    const note = $('podium-note');
    note.innerHTML = '';
    if (mine) {
      note.appendChild(el('b', null, mine.out ? 'You did not finish' : mine.pos === 1 ? 'You won the race!' : 'You finished P' + mine.pos));
      const more = [];
      if (!mine.out) more.push(mine.pts ? mine.pts + (mine.pts === 1 ? ' point' : ' points') : 'No points');
      if (mine.fl) more.push('the fastest lap');
      if (more.length) note.appendChild(el('span', null, more.length > 1 ? more[0] + ', and ' + more[1] : more[0]));
    }
    show('podium');
    clearTimeout(podiumTimer);
    podiumTimer = setTimeout(leavePodium, 9000);
    return true;
  }
  function leavePodium() {
    clearTimeout(podiumTimer);
    if ($('podium').classList.contains('active')) show('results');
  }
  /* Race stat cards: Driver of the day, fastest lap, most overtakes, biggest climber. */
  function showRaceStats(m, myPlayer, local) {
    const box = $('race-stats'), st = m.stats;
    box.innerHTML = '';
    box.classList.toggle('hidden', !(m.type === 'race' && st));
    if (m.type !== 'race' || !st) return;
    const nameOf = function (driverId) {
      const r = m.results.find(function (x) { return x.driverId === driverId; });
      return F1.driver(driverId).name + (r && !r.isAI ? (local ? ' (You)' : ' (' + (r.name || 'Player') + ')') : '');
    };
    const card = function (cls, label, driverId, detail) {
      const c = el('div', 'stat-card ' + cls + (myPlayer && myPlayer.driverId === driverId ? ' mine' : ''));
      c.appendChild(el('div', 'lbl', label));
      const who = el('div', 'who');
      if (driverId) {
        const bar = el('span', 'bar'); bar.style.background = teamColor(F1.team(F1.driver(driverId).team));
        who.append(bar, document.createTextNode(nameOf(driverId)));
      } else who.textContent = '—';
      c.append(who, el('div', 'det', detail));
      box.appendChild(c);
    };
    const d = st.dotd;
    card('dotd', 'Driver of the day', d && d.driverId, d ? 'P' + d.grid + ' → P' + d.pos + (d.ovt ? ' · ' + d.ovt + (d.ovt === 1 ? ' overtake' : ' overtakes') : '') + (d.fl ? ' · fastest lap' : '') : '');
    const f = st.fastest;
    card('fl', 'Fastest lap', f && f.driverId, f ? F1.fmtLap(f.time) + (f.point ? ' · +1 point' : ' · no point (outside the top 10)') : 'No laps completed');
    const o = st.mostOvertakes;
    card('', 'Most overtakes', o && o.driverId, o ? o.n + (o.n === 1 ? ' overtake' : ' overtakes') : 'No overtakes');
    const c2 = st.climber;
    card('', 'Biggest climber', c2 && c2.driverId, c2 ? 'P' + c2.from + ' → P' + c2.to + ' (+' + c2.n + ')' : 'Nobody gained places');
  }
  function updateResultsButtons() {
    const isChamp = resultsCtx === 'champ', isGp = resultsCtx === 'gp' || isChamp;
    const isHost = !isGp && room && net && room.hostId === net.id();
    const raceDone = lastResults && lastResults.type === 'race';
    const onlineSeason = !isGp && raceDone && !!lastResults.season;
    $('results-lobby').style.display = !isGp && isHost && raceDone && !onlineSeason ? '' : 'none';
    const next = isGp && gp && !raceDone ? gp.stages[gp.idx + 1] : null;
    $('results-next').style.display = next ? '' : 'none';
    if (next) $('results-next').textContent = next === 'race' ? 'Start the race' : 'Start ' + STAGE_NAME[next];
    $('results-again').style.display = isGp && !isChamp && raceDone ? '' : 'none';
    $('results-restart').style.display = isGp && !isChamp && raceDone && gp && gp.stages.length > 1 ? '' : 'none';
    $('results-standings').style.display = (isChamp || onlineSeason) && raceDone ? '' : 'none';
    $('results-standings').textContent = isChamp && gp && gp.champ && gp.champ.career ? 'Career' : 'Championship standings';     // (version 21)
    $('results-menu').style.display = isGp ? '' : 'none';
    $('results-replay').style.display = raceDone && window.Replay.last() && window.Replay.owner() === game ? '' : 'none';
    $('results-msg').classList.toggle('hidden', isGp || !room);
    if (onlineSeason) {
      const done = season && season.done;
      $('results-note').textContent = isHost ? (done ? 'The season is over: see the final standings.' : 'Next: the championship standings, then start the next round.')
        : (done ? 'The season is over!' : 'Waiting for the host to start the next round…');
    } else if (!isGp && raceDone && !isHost) $('results-note').textContent = 'Waiting for the host to return to the lobby…';
  }

  // ------------------------------------------------------------- the replay of the last race (version 20)
  /* "Watch replay" on a race's results: the replay takes the screen (the race's game waits behind it); Close (or Esc)
     comes back to the results. */
  function openReplay() {
    const rec = window.Replay.last();
    if (!rec || replay || rec.owner !== game) return;
    replay = { player: new window.ReplayPlayer(rec), back: game };
    game = replay.player;
    R.resetEffects();
    show(null);
    Input.active = false;
    updatePauseBtn();
    window.ReplayUI.open(replay.player, { close: function () { endReplay(true); } });
  }
  function endReplay(toResults) {
    if (!replay) return;
    const r = replay;
    replay = null;
    window.ReplayUI.close();
    if (game === r.player) game = r.back;
    R.resetEffects();
    if (toResults) show('results');
  }
  $('results-replay').addEventListener('click', function (e) { e.currentTarget.blur(); openReplay(); });

  // ------------------------------------------------------------- main loop
  const params = new URLSearchParams(location.search);

  if (params.get('debug') === '1') window.__tdgp = { onSessionEnd: onSessionEnd, net: function () { return net; }, game: function () { return game; }, R: R, attract: function (mid) { startAttract(mid); }, sess: function () { return { sess: sess, beat: pace.beat, chip: gfxChip }; } };

  let last = performance.now(), acc = 0;

  /* Steady pace. The screen shows a new picture at a fixed beat (60, 90, 120, 144 a second...). The times the browser
     gives for the pictures wobble a little around that beat, and moving the cars on by the wobbly times makes them
     shake. So the game learns the beat and moves everything on by whole beats; the small differences are kept aside
     and given back a little at a time, so the game's clock never drifts away from the real one. */
  const pace = { beat: 0, ring: new Float64Array(48), sorted: new Float64Array(48), n: 0, drift: 0 };
  function learnBeat() {
    const m = Math.min(pace.n, 48), a = pace.sorted.subarray(0, m);
    a.set(pace.ring.subarray(0, m)); a.sort();
    const mid = a[m >> 1];
    let sum = 0, near = 0;
    for (let i = 0; i < m; i++) if (Math.abs(a[i] - mid) < mid * 0.12) { sum += a[i]; near++; }
    const b = near >= m * 0.6 ? sum / near : 0;
    // only a screen's beat (48 to 240 pictures a second, or a steady 30 held by battery saver): when the game can't keep
    // up with the screen its pace is uneven, and that is used as it is (fitted to a "beat" it would speed up and slow
    // down)                                                            (no steady beat: the times are used as they are)
    pace.beat = (b >= 0.004 && b <= 0.021) || (b >= 0.031 && b <= 0.036) ? b : 0;
  }
  function steadyDt(raw) {
    if (raw > 0.003 && raw < 0.06) { pace.ring[pace.n % 48] = raw; pace.n++; if (pace.n >= 24 && pace.n % 24 === 0) learnBeat(); }
    const b = pace.beat;
    // off the beat (or none): the time as it is, plus what was held back so far (no time is ever lost or gained)
    if (!b) { const d = pace.drift; pace.drift = 0; return Math.max(0, raw + d); }
    const k = Math.round(raw / b);
    if (k < 1 || k > 4 || Math.abs(raw - k * b) > b * 0.3) { const d = pace.drift; pace.drift = 0; return Math.max(0, raw + d); }
    pace.drift += raw - k * b;
    const back = F1.clamp(pace.drift * 0.05, -b * 0.02, b * 0.02);
    pace.drift -= back;
    return k * b + back;
  }

  /* Does the browser draw with the graphics chip? true, false (a software stand-in draws instead), or null when it
     can't tell. Found out once (at a quiet moment: while a track gets ready, or a few seconds after the page opens). */
  let gfxChip;
  function graphicsChip() {
    if (gfxChip !== undefined) return gfxChip;
    gfxChip = null;
    try {
      const probe = function (o) { const c = document.createElement('canvas'); return c.getContext('webgl', o) || c.getContext('experimental-webgl', o); };
      const done = function (gl) { const x = gl && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); };
      const gl = probe(undefined);
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const name = String((ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER) || '');
        if (/swiftshader|llvmpipe|softpipe|lavapipe|basic render|software/i.test(name)) gfxChip = false;
        else { const hw = probe({ failIfMajorPerformanceCaveat: true }); gfxChip = !!hw; done(hw); }
        done(gl);
      }
    } catch (e) { gfxChip = null; }
    R.accel = gfxChip;               // (the stored tiles are used only when the graphics chip draws)
    applyGlass();
    return gfxChip;
  }
  // (found out as the page opens, before the race behind the menus is first drawn: the stored tiles are used from the
  // start when the graphics chip draws)

  /* Smoothness watch, while you drive (not in menus or paused), on Auto graphics:
     - phones and tablets: many late pictures for about 6 seconds → Low graphics for the rest of the visit;
     - computers: when the game can't keep up, a slightly softer picture (sharpness 2 → 1.5: about half the pixels to
       fill) for the rest of the visit (version 30: with the graphics chip too - up to 29 only without it). Never Low by
       itself; High is always the full picture.
     - version 22, computers in the rain: the game can't keep up while it rains or the track is wet → lighter rain
       (spray, falling drops and puddles as in Low graphics; the rest of the picture as it was) for the rest of the
       visit. First, before the softer picture.
     After a session that wasn't smooth, a tip in the menu, once, when the cause is one you can change. */
  const perf = { t: 0, slow: 0, since: 0, autoLite: false, autoSoft: false, autoRain: false };
  const sess = { t: 0, late: 0, work: 0, frames: 0, race: false };
  applyGraphics();
  /* The Graphics setting: Low = lighter graphics always; High = never; Auto = full, lighter by itself when needed. */
  function applyGraphics() {
    const g = Settings.data.graphics;
    if (g === 'light') R.setLite(true);
    else if (g === 'sharp') { R.setLite(false); R.setSoft(false); R.setRainLite(false); }
    else { if (!perf.autoLite) R.setLite(false); R.setSoft(perf.autoSoft); R.setRainLite(perf.autoRain); }
    applyGlass();
  }
  /* Version 25: the menus' glass (the home panel, the menu pages and the windows over them: the race behind shows
     through, blurred - body.glass-ok and body.attract, see the end of menus.css). The menu pages only over the race
     behind the menus: a finished race stays hidden behind solid pages, as in 21.0 (the windows - pause, settings - are
     glass over any race). And only with the full graphics: Low, a browser drawing without the graphics chip or Auto
     having eased off get solid ones (the blur is work for every picture). */
  let glassFor;
  function applyGlass() {
    const g = Settings.data.graphics;
    document.body.classList.toggle('glass-ok', g === 'sharp' || (g !== 'light' && !perf.autoLite && gfxChip !== false));
    document.body.classList.toggle('attract', !!(game && game.kind === 'attract'));
  }
  // (a window that scrolls: its title bar gets a background once the words go under it)
  document.addEventListener('scroll', function (e) {
    const b = e.target;
    if (b && b.classList && b.classList.contains('modal-box')) b.classList.toggle('scrolled', b.scrollTop > 2);
  }, true);
  function watchFrames(raw, driving, work) {
    if (!driving || document.hidden) { perf.t = 0; perf.slow = 0; perf.since = 0; return; }
    perf.since += raw;
    if (perf.since < 3) return;                      // the first moments of a session (loading) do not count
    // (for the tip after the session)
    sess.t += raw; sess.frames++; sess.work += work;
    if (raw > Math.max(0.022, (pace.beat || 1 / 60) * 1.5)) sess.late += raw;
    if (game && game.type === 'race') sess.race = true;
    const touch = document.body.classList.contains('touch');
    const rainy = !touch && !perf.autoRain && (R.wetNow > 0.08 || R.rainNow > 0.1);       // (version 22)
    const soft = !touch && !perf.autoSoft && R.dpr > 1.5;      // (version 30: with or without the graphics chip)
    // (version 31) and on a computer with neither left - its screen not sharper than 1.5, or the softer picture on
    // already - Low graphics, as on a phone. Up to 30 nothing was done there: a slower laptop with an ordinary screen
    // that couldn't keep up stayed as it was, though Auto says "eased off if the game can't keep up".
    const low = !touch && !R.lite;
    if (Settings.data.graphics !== 'auto' || (touch ? R.lite : !rainy && !soft && !low)) { perf.t = 0; perf.slow = 0; return; }
    perf.t += raw;
    // (version 27: a phone held to a steady 30 pictures a second - battery saver, or Low Power Mode on an iPhone - with
    //  the game's own work done in good time is not too slow: Low graphics can't make it smoother, so it stays as it is)
    const capped = pace.beat > 0.031 && pace.beat < 0.036 && work < 0.008;
    if (raw > (capped ? pace.beat * 1.5 : 0.022)) perf.slow += raw;
    if (perf.t < 6) return;                            // (about 6 seconds of steady trouble, not a brief stutter)
    if (perf.slow / perf.t > 0.45) {
      if (touch || (!rainy && !soft)) {
        R.setLite(true); perf.autoLite = true; applyGlass();
        toast('Graphics switched to Low to keep the game smooth (Settings → Graphics)', 6000);
      } else if (rainy) { perf.autoRain = true; R.setRainLite(true); }
      else { perf.autoSoft = true; R.setSoft(true); }
    }
    perf.t = 0; perf.slow = 0;
  }
  /* Back in the menu after a session that wasn't smooth: a tip, once, if the cause is one you can change (the browser
     not using the graphics chip, or battery saver holding the game to 30 pictures a second). */
  function smoothTip() {
    const t = sess.t, lateShare = t > 0 ? sess.late / t : 0, work = sess.frames ? sess.work / sess.frames : 0, race = sess.race;
    sess.t = 0; sess.late = 0; sess.work = 0; sess.frames = 0; sess.race = false;
    if (t < 20) return;
    const b = pace.beat, capped = b > 0.031 && b < 0.036 && work < 0.006;     // a steady 30 a second, with time to spare
    if (lateShare < 0.15 && !capped) return;
    let seen = {};
    try { seen = JSON.parse(window.localStorage.getItem('topdowngp.tips') || '{}') || {}; } catch (e) { seen = {}; }
    const what = race ? 'Last race' : 'Last session';
    let kind = null, text = '';
    if (graphicsChip() === false) { kind = 'gpu'; text = what + ' wasn’t smooth: your browser isn’t using the graphics chip. Turn on graphics acceleration in its settings.'; }
    else if (capped) { kind = 'saver'; text = what + ' wasn’t smooth: battery saver is holding the game to 30 frames a second. Plug in or switch it off for smoother racing.'; }
    if (!kind || seen[kind]) return;
    const say = function () {
      seen[kind] = Date.now();
      try { window.localStorage.setItem('topdowngp.tips', JSON.stringify(seen)); } catch (e) { /* ignore */ }
      toast(text, 9000);
    };
    // (battery saver: not when the battery says it is charging)
    if (kind === 'saver' && navigator.getBattery) navigator.getBattery().then(function (bt) { if (!bt.charging && mode === 'menu') say(); }, function () { /* unknown */ });
    else say();
  }

  /* The frame counter (add ?fps to the address): pictures a second, the time the game takes for each, the screen's
     beat, whether the graphics chip draws, and the freeze recorder (pictures more than a fifth of a second late while
     you drive: how many, the longest, and whether the game's own work or the browser held it up). */
  const FPS = /[?&]fps(=|&|$)/.test(location.search) ? { n: 0, work: 0, at: 0, fps: 0, ms: 0, freezes: 0, longest: 0, cause: '', lastWork: 0, wait: [] } : null;
  /* What held a freeze up. The game's own work (working out the race and the drawing commands for the picture) is
     timed here. For the rest, Chrome keeps its own record of long pictures on the page ("long animation frames"), with
     how long scripts ran and how long the browser then took to lay out and draw the picture: if the page was busy
     drawing, it was the drawing; busy with other scripts (another part of the page, an add-on): other work on the page;
     not busy at all: the page was waiting for the graphics side (the graphics chip, the screen) or another program. */
  const loaf = [];
  if (FPS && window.PerformanceObserver && (PerformanceObserver.supportedEntryTypes || []).indexOf('long-animation-frame') >= 0) {
    try {
      new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
          let sc = 0;
          (e.scripts || []).forEach(function (x) { sc += x.duration || 0; });
          const t1 = e.startTime + e.duration;
          // (the drawing: from when the browser starts laying out the picture, after the scripts that draw it, to the end)
          const ds = e.styleAndLayoutStart || e.renderStart || t1;
          loaf.push({ t0: e.startTime, t1: t1, script: sc, draw: Math.max(0, t1 - ds) });
        });
        if (loaf.length > 40) loaf.splice(0, loaf.length - 40);
      }).observe({ type: 'long-animation-frame' });
      FPS.loaf = true;
    } catch (e) { /* not available */ }
  }
  function freezeCause(t0, t1, work) {
    let busy = 0, script = 0, draw = 0;
    for (let i = 0; i < loaf.length; i++) {
      const L = loaf[i], o = Math.max(0, Math.min(t1, L.t1) - Math.max(t0, L.t0));
      if (!o) continue;
      busy += o; script += L.script; draw += L.draw;
    }
    if (busy < (t1 - t0) * 0.5) return 'waiting for graphics';
    return draw >= script - work ? 'drawing the picture' : 'other work on the page';
  }
  function countFrame(now, raw, work, driving) {
    const f = FPS;
    f.n++; f.work += work;
    if (!f.at) f.at = now;
    if (now - f.at >= 1000) { f.fps = Math.round(f.n * 1000 / (now - f.at)); f.ms = f.work / f.n * 1000; f.n = 0; f.work = 0; f.at = now; }
    if (driving && raw > 0.2) {
      f.freezes++; f.longest = Math.max(f.longest, raw);
      if (f.lastWork > raw * 0.5) f.cause = 'the game\u2019s own work';
      else if (f.loaf) { f.cause = '...'; f.wait.push([now - raw * 1000, now, f.lastWork * 1000]); }     // (Chrome's record comes a moment later)
      else f.cause = 'drawing the picture';
    }
    if (f.wait.length && now - f.wait[0][1] > 400) { const w = f.wait.shift(); f.cause = freezeCause(w[0], w[1], w[2]); }
    f.lastWork = work;
    const hz = pace.beat ? Math.round(1 / pace.beat) : 0, chip = R.cpu ? 'graphics chip off (test)' : gfxChip === true ? 'graphics chip on' : gfxChip === false ? 'no graphics chip' : 'graphics chip ?';
    R.fpsBox = { fps: f.fps, ms: f.ms, hz: hz, chip: chip, freezes: f.freezes, longest: f.longest, cause: f.cause, tiles: R.pixiShown ? null : R.tileWhy,
      engine: R.pixiWant ? (R.pixiShown ? 'on' : R.pixiWhy || 'off') : null };       // (version 32: with ?engine=pixi)
  }
  /* Parked in your garage: a panel with your session so far and the way back out. */
  let garShown = null;
  function updateGarageUI() {
    const st = game && game.garageState ? game.garageState() : null;
    const show = !!st && mode !== 'menu' && $('overlay').classList.contains('hidden') && $('pause').classList.contains('hidden');
    if (!show) { if (garShown !== null) { $('garage').classList.add('hidden'); garShown = null; } return; }
    const pad = !!(window.Pad && window.Pad.inUse);
    const key = [st.best, st.pos, st.laps, Input.touch.active, st.first, st.tyres ? st.tyres.cur : '', pad].join('|');
    if (key === garShown) return;
    garShown = key;
    $('gar-stats').innerHTML = '';
    const line = function (label, value) { const d = el('div'); d.append(document.createTextNode(label + ' '), el('b', null, value)); $('gar-stats').appendChild(d); };
    line('Your best lap', st.best !== null && st.best !== undefined ? F1.fmtLap(st.best) + '  ·  P' + st.pos + ' of ' + st.n : 'no time yet');
    line('Timed laps', String(st.laps));
    $('gar-go').textContent = st.first ? 'Go out' : 'Go back out';
    $('gar-tyres').classList.toggle('hidden', !st.tyres);
    if (st.tyres) tyreChips($('gar-chips'), st.tyres.opts, st.tyres.cur, !Input.touch.active, function (k) { if (game && game.pickTyre) game.pickTyre(k); });
    $('gar-hint').textContent = Input.touch.active ? 'or hold GO' : pad ? 'or hold ' + window.Pad.name('throttle') + '  ·  ' + window.Pad.name('ok') : 'or hold ' + KeyBind.label('accel') + '  ·  Enter';
    $('garage').classList.remove('hidden');
  }
  $('gar-go').addEventListener('click', function (e) { e.currentTarget.blur(); if (game) game.goOut = true; });

  // ---- tyres: the choice in the garage (practice), and the picker in a race (on the grid, and for a pit stop)
  function tyreChips(box, opts, cur, keys, onPick) {
    const sig = opts.join('') + '|' + cur + '|' + keys;
    if (box._sig === sig) return;
    box._sig = sig;
    box.innerHTML = '';
    opts.forEach(function (k, i) {
      const ty = F1.TYRES[k], b = el('button', 'tyre-chip' + (k === cur ? ' on' : ''));
      b.type = 'button';
      b.style.setProperty('--tc', ty.col);
      b.append(el('span', 'tyre-ring', k), el('span', 'tc-name', k === 'I' ? 'Inter' : ty.name));
      if (keys) b.append(el('span', 'tc-key', String(i + 1)));
      if (onPick) b.addEventListener('click', function (e) { e.currentTarget.blur(); onPick(k); });
      box.appendChild(b);
    });
  }
  let tpShown = null;
  function updateTyreUI() {
    const st = game && game.tyreState ? game.tyreState() : null;
    const show = !!st && mode !== 'menu' && $('overlay').classList.contains('hidden') && $('pause').classList.contains('hidden');
    if (!show) { if (tpShown !== null) { $('tyrepick').classList.add('hidden'); tpShown = null; } return; }
    const touch = Input.touch.active;
    const key = [st.mode, st.cur, st.left !== undefined ? Math.ceil(st.left * 10) : '', touch].join('|');
    if (key === tpShown) return;
    tpShown = key;
    const title = $('tp-title');
    title.textContent = st.mode === 'grid' ? 'Starting tyres' : st.mode === 'pit' ? 'Pit stop — new tyres' : 'Changing tyres';
    if (st.mode === 'stop') title.appendChild(el('span', 'tp-time', Math.max(0, st.left).toFixed(1) + ' s'));
    tyreChips($('tp-chips'), st.mode === 'stop' ? [st.cur] : st.opts, st.cur, !touch && st.mode !== 'stop', st.mode === 'stop' ? null : function (k) { if (game && game.pickTyre) game.pickTyre(k); });
    let note = '';
    if (st.mode === 'grid' && st.wet > 0.1) note = st.wet > 0.55 ? 'Very wet track: full wets (blue)' : 'Wet track: intermediates (green)';
    else if (st.mode === 'grid') note = touch ? (st.must ? 'At least one pit stop this race' : '') : (st.must ? 'At least one pit stop this race · ' : '') + (st.wear ? 'Soft lasts about 6 laps, medium 10, hard 14' : '');
    else if (st.mode === 'pit') note = st.left > 0 ? (st.left === 1 ? 'Last lap' : st.left + ' laps to go') : '';
    $('tp-note').textContent = note;
    $('tyrepick').classList.toggle('stop', st.mode === 'stop');
    $('tyrepick').classList.remove('hidden');
  }
  // keys 1-5 pick a tyre while a choice is on screen (unless that key is one of your driving keys)
  window.addEventListener('keydown', function (e) {
    const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code);
    if (!m || !game || !game.pickTyre || e.repeat) return;
    const K = Settings.data.keys;
    if (Object.keys(K).some(function (a) { return K[a].indexOf(e.code) >= 0; })) return;
    let opts = null;
    if (tpShown !== null) { const st = game.tyreState(); if (st && st.opts) opts = st.opts; }
    else if (garShown !== null) { const g = game.garageState(); if (g && g.tyres) opts = g.tyres.opts; }
    const k = opts && opts[Number(m[1]) - 1];
    if (k) { game.pickTyre(k); e.preventDefault(); }
  });
  window.addEventListener('keydown', function (e) {
    if (e.code === 'Enter' && garShown !== null && !e.repeat && game) { game.goOut = true; e.preventDefault(); }
  });
  /* Version 20: what a controller (pad.js) asks of the game. */
  window.GameUI = {
    toast: function (m) { toast(m); },
    camera: cycleCamera,
    hints: function () { garShown = null; },
    inGarage: function () { return garShown !== null; },
    goOut: function () { if (game && garShown !== null) game.goOut = true; },
    /* The d-pad's up and down: the next tyre in the choice on screen (in the garage, on the grid, for a pit stop). */
    tyreStep: function (d) {
      if (!game || !game.pickTyre) return false;
      let opts = null, cur = null;
      if (tpShown !== null) { const st = game.tyreState(); if (st && st.opts && st.mode !== 'stop') { opts = st.opts; cur = st.cur; } }
      else if (garShown !== null) { const g = game.garageState(); if (g && g.tyres) { opts = g.tyres.opts; cur = g.tyres.cur; } }
      if (!opts || !opts.length) return false;
      const n = opts.length, i = opts.indexOf(cur);
      game.pickTyre(opts[i < 0 ? 0 : (i + d + n) % n]);
      return true;
    }
  };
  let menuOdd = false;
  let lastScroll = -1e9;            // (version 28: when a list was last scrolled - see frame)
  document.addEventListener('scroll', function () { lastScroll = performance.now(); }, { capture: true, passive: true });
  /* Time played: counted while a session is on screen and running (not in the menus or results, not in the pause menu
     or its 3-2-1, not behind the loading card, not in the garage - version 22 - and not while this tab is hidden), for
     each track. Added to your career
     every 20 seconds, when a session ends and when the page is hidden or closed. */
  const PlayTime = {
    per: {}, n: 0,
    add: function (id, s) { this.per[id] = (this.per[id] || 0) + s; this.n += s; if (this.n >= 20) this.flush(); },
    flush: function () { if (!this.n) return; const per = this.per; this.per = {}; this.n = 0; window.Career.addTime(per); }
  };
  document.addEventListener('visibilitychange', function () { if (document.hidden) PlayTime.flush(); });
  window.addEventListener('pagehide', function () { PlayTime.flush(); });
  // (the page was hidden, or the computer asleep, since the last picture: that gap is not the game being slow)
  let wasAway = false, cardWas = false;
  document.addEventListener('visibilitychange', function () { if (document.hidden) wasAway = true; });
  function frame(now) {
    const t0 = performance.now(), raw = (now - last) / 1000;
    last = now;
    if (game !== glassFor) { glassFor = game; applyGlass(); }     // (version 25: the menus' glass - see applyGlass)
    let dt = raw > 0.25 ? 0.25 : steadyDt(raw);
    // paused (and the 3-2-1 after it): time stands still, and so does the in-between position the cars are drawn at,
    // so at "go" the picture carries on from exactly where it stopped (no jump back). The 3-2-1 is counted before the
    // game moves on, so the cars already move in the picture of "go" itself (no repeated picture).
    if (game.tickResume) game.tickResume(dt);
    if (!game.paused) {
      acc += dt;
      let steps = 0;
      while (acc >= F1.DT && steps < 6) { game.step(); acc -= F1.DT; steps++; }
      if (steps >= 6) acc = 0;
    }
    // phones and tablets: the race behind the menus is drawn less, so the menus stay quick to scroll: every other frame
    // behind the home screen, and not at all behind the other menus (they cover it)
    let draw = !(LC.on && !LC.ready);     // (a track getting ready behind the card: nothing to draw)
    if (draw && game.kind === 'attract' && Input.touch.active) {
      const scr = document.querySelector('#overlay .screen.active');
      if (scr && scr.id !== 'home') draw = false;
      else { menuOdd = !menuOdd; draw = menuOdd; }
    }
    // (version 28) every device: not while the track or driver picker is open, nor while a list scrolls - drawing the
    // race behind the glass made the list's scrolling stutter and its pictures come late on a laptop on battery. The
    // picture behind stays as it was (blurred); the race goes on.
    if (draw && game.kind === 'attract' && (Picker.isOpen() || now - lastScroll < 250)) draw = false;
    if (draw) { try { game.render(R, acc / F1.DT, dt); } catch (err) { console.error(err); } }
    // sound: only while a session is on screen (not in menus, pause or results)
    const audioOn = mode !== 'menu' && game.kind !== 'attract' && game.kind !== 'replay' && $('overlay').classList.contains('hidden') && $('pause').classList.contains('hidden') && !(game.resumeT > 0) && !game.frozen;
    // (version 20: a replay is over when another session takes the screen; the last race's replay is let go once its
    // game is no longer the one on screen: a new session, the menus)
    if (replay && game !== replay.player) endReplay(false);
    if (!replay && window.Replay.has() && window.Replay.owner() !== game) window.Replay.drop();
    GameAudio.setActive(audioOn);
    if (audioOn && game.T) {
      if (!document.hidden && !LC.on && garShown === null && raw > 0 && raw < 1) PlayTime.add(game.T.id, raw);     // (version 22: not in the garage)
      // (it rained in this session: for the Rain master achievement)
      const rain = game.kind === 'online' ? game.wxT && game.wxT.rain : game.S && game.S.rain;
      if (rain > 0.08) game.rainSeen = true;
    }
    updateGarageUI();
    updateTyreUI();
    if (audioOn && game.audioState) { try { const st = game.audioState(); if (st) { GameAudio.update(st, dt); window.Haptics.kerb(st.own); } } catch (err) { console.error(err); } }
    loadCardFrame(now);
    R.tileRush = LC.on && !LC.t;       // (behind the loading card: the stored tiles around the start are painted quickly)
    // (version 33: not while the loading card is up, nor the first picture after it - the track is being made then,
    // and the ?fps count and the smoothness watch counted that as a freeze)
    const card = LC.on || cardWas;
    cardWas = LC.on;
    const work = (performance.now() - t0) / 1000, driving = audioOn && game.kind !== 'attract' && !wasAway && !card && raw < 5;
    wasAway = false;
    watchFrames(raw, driving, work);
    if (FPS) countFrame(now, raw, work, driving);
    R.afterFrame(t0, pace.beat * 1000);      // (version 30: the tiles ahead, painted in the time to spare)
    requestAnimationFrame(frame);
  }
  graphicsChip();
  goHome();
  rotNotice();                             // (version 27: a phone held upright - best played sideways)
  window.Account.start();
  setTimeout(startNotes, 1500);
  /* What's new (version 20): once after each update, on the home screen, for players who had played before (a new
     player just starts). The lines are this version's main changes. */
  // (version 32: none - nothing new for players to see; the card isn't shown)
  const WHATS_NEW = [
    '<b>Tracks:</b> fixed patches of bare ground in the grass on some tracks'
  ];
  function whatsNew() {
    const KEY = 'topdowngp.seenVersion';
    let seen = null, played = false;
    try {
      seen = window.localStorage.getItem(KEY);
      for (let i = 0; i < window.localStorage.length; i++) { const k = window.localStorage.key(i); if (k && /^topdowngp\.((pb|career|tt|daily|ach|starts)$|ghost\.)/.test(k)) { played = true; break; } }
    } catch (e) { return; }
    // (version 22.1: once a version - a fix to it, 22.0 to 22.1, doesn't show the same card again)
    if (seen === F1.VERSION || (seen && seen.split('.')[0] === F1.VERSION.split('.')[0])) return;
    if (params.get('debug') === '1' && params.get('whatsnew') !== '1') return;      // (the tests: only when asked for)
    const done = function () { try { window.localStorage.setItem(KEY, F1.VERSION); } catch (e) { /* ignore */ } };
    if (!played || !WHATS_NEW.length) { done(); return; }
    // (only on the home screen: if a game or another menu is up, ask again a little later)
    if (mode !== 'menu' || !$('home').classList.contains('active') || $('overlay').classList.contains('hidden') || !$('rotnotice').classList.contains('hidden')) { setTimeout(whatsNew, 3000); return; }
    $('wn-title').textContent = 'Version ' + F1.VERSION;
    $('wn-list').innerHTML = WHATS_NEW.map(function (t) { return '<li>' + t + '</li>'; }).join('');
    $('whatsnew').classList.remove('hidden');
    done();
  }
  $('wn-ok').addEventListener('click', function () { $('whatsnew').classList.add('hidden'); });
  /* Version 25: the welcome note - once on every device, the first time the game opens there (players from before 25
     too, once): what the game is, good places to start, how to drive on the device you play on (a keyboard: your own
     keys; a touch screen: the controls on the screen; a controller: its buttons), and the questions and answers.
     Then What's new, for players who had played before. */
  const WELCOME = 'topdowngp.welcomed';
  function welcomeDue() {
    try { if (window.localStorage.getItem(WELCOME) === '1') return false; } catch (e) { return false; }
    return !(params.get('debug') === '1' && params.get('welcome') !== '1');      // (the tests: only when asked for)
  }
  function startNotes() { if (welcomeDue()) showWelcome(); else whatsNew(); }
  function welcomeDrive(box) {
    box.innerHTML = '';
    box.appendChild(el('h3', null, 'How to drive'));
    const v = controlsFor();
    if (v === 'touch') box.append(phoneControls(true), el('p', 'wl-touch-line', 'Left thumb steers, right thumb drives.'));
    else if (v === 'pad') box.appendChild(padTable(['Accelerate', 'Brake', 'Steer', 'DRS', 'Pause']));
    else box.append(driveKeys(), keyList([[drsKeys(), 'DRS, where it’s allowed'], [['R'], 'Car back on track'], [['Esc'], 'Pause']], 'wl-rows'));
    const more = el('p', 'wl-more', 'All the controls, any time: ');
    more.appendChild(el('b', null, 'Settings › Controls'));
    box.appendChild(more);
  }
  function showWelcome() {
    $('wl-n').textContent = String(Object.keys(F1.TRACK_DEFS).length);      // (version 26: the Specials too)
    // (only on the home screen, with no other window open: if a game or another window is up, a little later)
    if (mode !== 'menu' || !$('home').classList.contains('active') || $('overlay').classList.contains('hidden') || document.querySelector('.modal:not(.hidden)')) {
      setTimeout(startNotes, 3000); return;
    }
    welcomeDrive($('wl-drive'));
    $('welcome').classList.remove('hidden');
    try { window.localStorage.setItem(WELCOME, '1'); } catch (e) { /* ignore */ }
  }
  function closeWelcome() {
    if ($('welcome').classList.contains('hidden')) return;
    $('welcome').classList.add('hidden');
    setTimeout(whatsNew, 400);                       // (then What's new, for players from before)
  }
  $('wl-go').addEventListener('click', closeWelcome);
  clickOutside($('welcome'), function (t) { return t === $('welcome'); }, closeWelcome);
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('welcome').classList.contains('hidden')) { e.preventDefault(); closeWelcome(); } });

  // version 18: the one-time check of your saved laps for the track limits rule (a few seconds after the game opens);
  // version 19: then, once, the laps it put aside are checked again with the gentler rule, and those that pass come back;
  // version 22: then, once, your best laps with a replay are checked with the stricter rule (backup.js Check22)
  setTimeout(function () {
    window.LapCheck18.run(function (r) {
      if (r) {
        window.PB.load();
        if (window.TTBoard) window.TTBoard.data = null;
        const n = r.cut + r.noReplay + r.ttOut;
        if (n) toast('Your saved laps were checked for the track limits rule: ' + n + (n === 1 ? ' lap was' : ' laps were') + ' taken out');
      }
      window.LapBack19.run(function (back) {
        if (back) {
          window.PB.load();
          if (window.TTBoard) window.TTBoard.data = null;
          toast('Track limits are gentler now: ' + back + (back === 1 ? ' of your laps is' : ' of your laps are') + ' back');
        }
        window.LapCheck22.run(function (r22) {
          const cut = r22 ? r22.cut + (r22.tt || 0) : 0;
          // version 22.1: then, once, the older time trial laps on those tracks (22.0 left them)
          window.LapCheckTT.run(function (tt) {
            // version 24: then, once, every lap without a replay that passed, from before 22.0 (only checked laps stay)
            window.LapCheck24.run(function (r24) {
              const n = cut + (tt || 0) + (r24 ? r24.out : 0), changed = n || (r24 && r24.rebuilt);
              if (changed) {
                window.PB.load();
                if (window.TTBoard) window.TTBoard.data = null;
              }
              if (n) toast('Your saved laps were checked for the track limits: ' + n + (n === 1 ? ' lap was' : ' laps were') + ' taken out, as ' +
                (n === 1 ? 'it' : 'they') + ' broke the rule or had no replay to check ' + (n === 1 ? 'it' : 'them') + ' with', 6000);
              // version 27: then, once, best laps with a tow (slipstream) - your best lap is your own speed now
              window.LapCheck27.run(function (r27) {
                const t = r27 ? r27.out : 0, changed27 = changed || t > 0;
                if (t) {
                  window.PB.load();
                  if (window.TTBoard) window.TTBoard.data = null;
                  setTimeout(function () {
                    toast('A lap with a tow (slipstream) no longer counts as your best lap: ' + t + (t === 1 ? ' of your best laps was' : ' of your best laps were') + ' taken out', 6000);
                  }, n ? 6500 : 0);
                }
                if (changed27 && window.Cloud && window.Cloud.on()) window.Cloud.sync('check');      // (off the leaderboards, and on your other devices)
                if (r || back || changed27) window.Account.pushStats(true);
              });
            });
          });
        });
      });
    });
  }, 4000);
  if (params.get('room')) openOnline(params.get('room').toUpperCase().slice(0, 4));
  requestAnimationFrame(frame);
  /* (version 28) Every track's outline for the track pictures, made in the quiet moments after the game opens: the
     track picker, Statistics and Achievements then draw their pictures at once (the outlines were made when a list
     first opened, which held it up - more so since the Specials). */
  (function () {
    const ids = Object.keys(F1.TRACK_DEFS);
    let i = 0;
    const idle = window.requestIdleCallback ? function (f) { window.requestIdleCallback(f, { timeout: 2000 }); } : function (f) { setTimeout(function () { f({ timeRemaining: function () { return 8; } }); }, 50); };
    const work = function (dl) {
      do { F1.trackOutline(ids[i++]); } while (i < ids.length && dl.timeRemaining() > 6);
      if (i < ids.length) idle(work);
    };
    setTimeout(function () { idle(work); }, 1200);
    // (version 31) and every flag, loaded once and kept (see flags.js): the lists show them at once
    setTimeout(function () { idle(function () { window.Flags.preload(); }); }, 1500);
  })();
})();
