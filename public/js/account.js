/* Sign-in with Google, the daily challenge board, friends and the Account tab (version 17). The server has the say on
   whether sign-in is on (/api/config); without it the game works as before. Kept in this browser: the sign-in token
   (topdowngp.session) and your name and friend code (topdowngp.me). Your email is never stored or shown: the server
   checks Google's sign-in token and keeps only Google's account number from it (scrambled). */
(function () {
  'use strict';
  const F1 = window.F1;
  const $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  const units = function () { return window.Settings && window.Settings.data.units === 'mph' ? 'mph' : 'kmh'; };
  function load(k) { try { return JSON.parse(window.localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function store(k, v) { try { if (v === null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  const MEDAL = ['', '🥉', '🥈', '🥇'];

  const Account = {
    cfg: null,                    // { signIn, clientId } from the server
    token: load('topdowngp.session'),
    me: load('topdowngp.me'),     // { name, code }
    friends: null, sel: null,     // the friends list, and the one shown beside it (version 28: last time's, at first)
    boardTab: 'all', lastBoard: null,
    hooks: { toast: function () {}, confirm: null, join: null, net: null, nameChanged: null },
    on: function () { return !!(this.cfg && this.cfg.signIn); },
    signedIn: function () { return this.on() && !!this.token; }
  };

  // ------------------------------------------------------------- talking to the server
  Account.api = function (m, p, b) { return api(m, p, b); };          // (cloud save: cloud.js)
  function api(method, path, body) {
    const h = { 'content-type': 'application/json', 'x-tdgp-v': F1.VERSION };      // (version 34: the server knows an older page)
    if (Account.token) h.authorization = 'Bearer ' + Account.token;
    return fetch('/api' + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (r.status === 401 && Account.token && path !== '/signin') { forget(); refreshAll(); }
        if (!r.ok) { const e = new Error(j.error || 'The server did not answer'); e.status = r.status; e.data = j; throw e; }
        return j;
      });
    });
  }
  function forget() {
    Account.token = null; Account.me = null; Account.friends = null; Account.sel = null;
    store('topdowngp.session', null); store('topdowngp.me', null); store('topdowngp.friends', null);
    // (version 20: the other devices' career and race starts are shown only while signed in)
    store('topdowngp.cloud', null); store('topdowngp.cloudSent', null);
  }
  /* (version 28) Your friends as they were last time, shown at once when you open Friends while the server is asked
     again (it can take a while to answer after a quiet spell). Kept for this account only; who is online now and their
     rooms are not kept - those come with the server's answer. */
  function keepFriends(list) {
    Account.friends = list;
    if (!Account.me || !Array.isArray(list)) return;
    store('topdowngp.friends', { code: Account.me.code, list: list.map(function (f) { const c = Object.assign({}, f); delete c.online; delete c.room; return c; }) });
  }
  (function () {
    const s = load('topdowngp.friends');
    if (s && Account.me && Account.token && s.code === Account.me.code && Array.isArray(s.list)) Account.friends = s.list.map(function (f) { return Object.assign({}, f, { online: false, room: null }); });
  })();
  /* Is sign-in on? Asked when the page opens. No answer (the server may be waking up after a quiet spell, or the
     connection is down): "Connecting…", and asked again a few seconds later (never taken as "sign-in is off"). */
  let starting = null, cfgTries = 0, meTries = 0;
  Account.start = function () {
    if (starting) return starting;
    starting = fetch('/api/config').then(function (r) { if (!r.ok) throw new Error('no answer'); return r.json(); }).then(function (c) {
      starting = null; cfgTries = 0;
      Account.cfg = c && typeof c.signIn === 'boolean' ? c : { signIn: false };
      if (Account.signedIn()) loadMe();
      refreshAll();
    }, function () {
      starting = null; cfgTries++;
      Account.cfg = null;
      refreshAll();
      // (version 28: every 2 s for the first half minute, then less often - it waited longer each time before, so the
      // game could sit for several seconds after the server was back)
      setTimeout(Account.start, cfgTries <= 15 ? 2000 : Math.min(30000, 2000 * (cfgTries - 14)));
    });
    return starting;
  };
  // (opening Friends, the board or the Account tab while it is still connecting: ask again now)
  Account.ensure = function () { if (!Account.cfg) Account.start(); };
  function loadMe() {
    api('GET', '/me').then(function (j) {
      meTries = 0; setMe(j.me);
      claim(j.me, function () { hello(); syncDaily(); cloudSync('start'); pushStats(true); refreshAll(); friendsSoon(); });
    }).catch(function (e) {
      // (the server still waking up, or offline: try again in a little while; signed out (401) is handled in api)
      // (version 28: every 2 s at first, it was 4, 8, 12 s...)
      if (e.status !== 401 && meTries < 12) { meTries++; setTimeout(loadMe, meTries <= 6 ? 2000 : 6000); }
    });
  }
  function setMe(m) {
    if (!m) return;
    const renamed = m.renamed;
    if (renamed) { m = Object.assign({}, m); delete m.renamed; }
    Account.me = m; store('topdowngp.me', m);
    // (your name was taken by a player who signed up first, or it is a blocked name: changed on the server)
    if (renamed) setTimeout(function () { Account.nameFix({ kind: F1.nameReserved(renamed) ? 'blocked' : 'taken', name: renamed, now: m.name }); }, 400);
    const S = window.Settings;
    if (S && S.data.name !== m.name) { S.data.name = m.name; S.save(); if (Account.hooks.nameChanged) Account.hooks.nameChanged(m.name); }
  }
  /* The connection the online rooms use: it tells the server who you are, so friends see you online (and your room). */
  function hello() {
    if (!Account.signedIn() || !Account.hooks.net) return;
    const n = Account.hooks.net();
    if (!n) return;                            // (version 27: no connection to the server yet - the online screen says so)
    const s = n.socket;
    if (!s.__tdgpHello) { s.__tdgpHello = true; s.on('connect', function () { if (Account.token) s.emit('hello', { token: Account.token }); }); }
    if (s.connected) s.emit('hello', { token: Account.token });
  }
  Account.hello = hello;          // (version 27: also when the connection comes later - see main.js ensureNet)

  // ------------------------------------------------------------- Google's sign-in button
  let gisLoading = null, gisReady = false;
  function loadGis() {
    if (gisReady) return Promise.resolve();
    if (gisLoading) return gisLoading;
    gisLoading = new Promise(function (ok, fail) {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.defer = true;
      s.onload = function () {
        try {
          window.google.accounts.id.initialize({ client_id: Account.cfg.clientId, callback: onCredential, auto_select: false, cancel_on_tap_outside: true, ux_mode: 'popup', itp_support: true });
          gisReady = true; ok();
        } catch (e) { fail(e); }
      };
      s.onerror = function () { gisLoading = null; fail(new Error('Google sign-in could not be loaded')); };
      document.head.appendChild(s);
    });
    return gisLoading;
  }
  /* Put Google's own button in box (after the page has Google's script). */
  function googleButton(box) {
    const slot = el('div', 'gsi-slot');
    box.appendChild(slot);
    loadGis().then(function () {
      window.google.accounts.id.renderButton(slot, { type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with', logo_alignment: 'left', width: 240 });
    }).catch(function () { slot.appendChild(el('p', 'mu', 'Google sign-in could not be loaded. Check your connection and try again.')); });
  }
  function onCredential(resp) {
    if (!resp || !resp.credential) return;
    const name = window.Settings ? window.Settings.data.name : '';
    api('POST', '/signin', { credential: resp.credential, name: name }).then(function (j) {
      Account.token = j.token; store('topdowngp.session', j.token);
      setMe(j.me);
      Account.hooks.toast('Signed in as ' + j.me.name);
      // (the name you use in the game is taken, or blocked: you have another one for now)
      claim(j.me, function () {
        if (j.taken || j.blocked) Account.nameFix({ kind: j.blocked ? 'blocked' : 'taken', name: j.taken || j.blocked, now: j.me.name });
        hello(); syncDaily(); cloudSync('signin'); pushStats(true);
        refreshAll();
      });
    }).catch(function (e) { Account.hooks.toast(e.message || 'Sign-in did not work'); });
  }
  /* Version 27: this browser's progress is one player's (cloud.js). Signed in as someone else, the progress here is set
     aside first and the page starts again (everything from the new player's progress); then go. */
  let claimed = null;
  function claim(me, go) {
    if (!window.Cloud || !me) { go(); return; }
    if (claimed === me.code) { go(); return; }
    window.Cloud.claim(me).then(function (switched) {
      // (the same switch again straight after its reload - the owner could not be written: no second reload)
      let again = false;
      try { const w = JSON.parse(window.sessionStorage.getItem('topdowngp.switchTo') || 'null'); again = !!(w && w.to === me.code && w.at > Date.now() - 30000); } catch (e) { /* ignore */ }
      if (switched && !again) {
        try { window.sessionStorage.setItem('topdowngp.switchTo', JSON.stringify({ to: me.code, at: Date.now() })); } catch (e) { /* ignore */ }
        window.location.reload();
        return;
      }
      claimed = me.code;
      // (just after the switch: who's progress is where)
      const sw = window.Cloud.switched();
      if (sw) {
        const who = sw.from || 'The other player';
        Account.hooks.toast(sw.back ? 'Your progress is back. ' + who + '\u2019s is set aside in this browser until they sign in again.'
          : who + '\u2019s progress is set aside in this browser until they sign in again. Yours comes from your account.');
      }
      go();
    });
  }
  Account.signOut = function () {
    const done = function () {
      forget();
      claimed = null;
      try { if (gisReady) window.google.accounts.id.disableAutoSelect(); } catch (e) { /* ignore */ }
      const n = Account.hooks.net ? Account.hooks.net() : null;
      if (n && n.socket.connected) n.socket.emit('bye');
      Account.hooks.toast('Signed out');
      refreshAll();
    };
    // (version 27: your progress is saved first - at most a few seconds, then signed out whatever happens)
    const save = window.Cloud && Account.signedIn() ? Promise.race([window.Cloud.sync('signout'), new Promise(function (ok) { setTimeout(ok, 8000); })]) : Promise.resolve();
    save.then(null, function () { /* (not saved: signed out anyway - the progress stays in this browser) */ }).then(function () {
      return api('POST', '/signout');
    }).then(done, done);
  };
  Account.deleteData = function () {
    const go = function () {
      api('DELETE', '/me').then(function () { forget(); claimed = null; if (window.Cloud) window.Cloud.disown(); Account.hooks.toast('Your online data is deleted'); refreshAll(); })
        .catch(function (e) { Account.hooks.toast(e.message); });
    };
    if (Account.hooks.confirm) Account.hooks.confirm({ title: 'Delete your online data?', text: 'Your name, friend code, friends, daily challenge results and the copy of your progress (cloud save) on the server are deleted, and you are signed out. Your progress in this browser stays.', yes: 'Delete', go: go });
    else go();
  };
  Account.rename = function (name) {
    if (!Account.signedIn()) return Promise.resolve(false);
    return api('POST', '/me', { name: name }).then(function (j) { setMe(j.me); refreshAll(); return true; }).catch(function (e) {
      const d = e.data || {};
      if (e.status === 409 && (d.taken || d.blocked)) Account.nameFix({ kind: d.blocked ? 'blocked' : 'taken', name: d.taken || d.blocked, suggestion: d.suggestion, keep: Account.me && Account.me.name });
      else Account.hooks.toast(e.message);
      refreshAll();
      return false;
    });
  };
  /* A name you want to use while not signed in (online rooms): names with "Top-Down GP" or "Odd Hours" in them are
     blocked (shows why). True if it can be used. */
  Account.nameOk = function (name, keep, use) {
    if (!F1.nameReserved(name) || (Account.me && Account.me.owner && Account.signedIn())) return true;
    Account.nameFix({ kind: 'blocked', name: name, keep: keep, local: use });
    return false;
  };
  /* The message when a name is taken or blocked.
     o: { kind: 'taken' | 'blocked', name: the name asked for,
          suggestion: a free name to use (taken, when changing your name), keep: your name now (a button to keep it),
          now: the name the server gave you instead (after signing in, or changed on the server),
          local: not signed in: function (name) that uses the new name }. */
  Account.nameFix = function (o) {
    const box = $('namefix');
    if (!box) return;
    const Q = function (n) { return '\u201c' + n + '\u201d'; };
    const blockedWhy = 'Names with \u201cTop-Down GP\u201d or \u201cOdd Hours\u201d in them can\u2019t be used';
    $('nf-title').textContent = Q(o.name) + (o.kind === 'blocked' ? ' can\u2019t be used' : ' is taken');
    $('nf-text').textContent = o.kind === 'blocked'
      ? (o.now ? blockedWhy + ', so for now you are ' + Q(o.now) + '. Keep it, or type a different name.' : blockedWhy + '. Pick a different name.')
      : (o.now ? 'Someone else already has that name, so for now you are ' + Q(o.now) + '. Keep it, or add something to your name.'
        : 'Someone else already has that name. Use the one below, or add something to yours.');
    const use = $('nf-use'), keep = $('nf-keep'), inp = $('nf-input'), save = $('nf-save');
    const close = function () { box.classList.add('hidden'); refreshAll(); };
    const first = o.now || o.suggestion;
    use.classList.toggle('hidden', !first);
    if (first) use.textContent = (o.now ? 'Keep ' : 'Use ') + Q(first);
    use.onclick = function () { if (o.now) close(); else { close(); Account.rename(o.suggestion); } };
    keep.classList.toggle('hidden', !o.keep || !!o.now);
    if (o.keep) keep.textContent = 'Keep ' + Q(o.keep);
    keep.onclick = close;
    $('nf-note').classList.toggle('hidden', !o.now);
    inp.value = o.kind === 'taken' ? o.name + ' ' : '';
    const go = function () {
      const v = inp.value.replace(/\s+/g, ' ').trim().slice(0, 16);
      if (!v) { inp.focus(); return; }
      if (o.local) { if (F1.nameReserved(v)) { inp.select(); return; } close(); o.local(v); return; }
      close(); Account.rename(v);
    };
    save.onclick = go;
    inp.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); go(); } else if (e.key === 'Escape') { e.preventDefault(); close(); } };
    box.classList.remove('hidden');
    setTimeout(function () { try { inp.focus(); const n = inp.value.length; inp.setSelectionRange(n, n); } catch (e) { /* ignore */ } }, 60);
  };

  // ------------------------------------------------------------- your results on the server
  let synced = false;
  /* Results from other devices come here; results only this browser has go to the server. */
  function syncDaily() {
    if (!Account.signedIn() || synced) return;
    synced = true;
    api('GET', '/daily/mine').then(function (j) {
      const srv = j.days || {}, D = window.Daily, mine = D.load().days, up = {};
      D.merge(srv);
      Object.keys(mine).forEach(function (k) {
        const r = mine[k], s = srv[k], ch = F1.dailyChallenge(k);
        if (ch && r.s !== null && (!s || F1.dailyBetter(ch, r.s, s.s) || r.a > s.a)) up[k] = { s: r.s, a: r.a };
      });
      if (Object.keys(up).length) return api('POST', '/daily/sync', { days: up });
    }).then(function () { if (window.DailyUI && $('daily').classList.contains('active')) refreshDaily(); }).catch(function () { synced = false; });
  }
  function refreshDaily() { const ch = window.Daily.today(); if (ch) { window.DailyUI.render(ch); Account.board(ch); } }
  /* After an attempt: your best of the day goes on the board. */
  Account.dailyDone = function (ch) {
    pushStats(false);
    cloudSync('daily');
    if (!Account.signedIn()) return;
    const r = window.Daily.day(ch.key);
    if (!r || r.s === null) return;
    // (version 26: the board waits for this - going back to the challenge before the server had your result showed the
    // board without you, and it never came back to it)
    const post = dailyPost = api('POST', '/daily', { key: ch.key, score: r.s, attempts: r.a }).then(function (b) { Account.lastBoard = b; }).catch(function () { /* (kept here; synced later) */ })
      .then(function () { if (dailyPost === post) dailyPost = null; });
  };
  let dailyPost = null;
  /* What friends see of you: totals, achievements, daily medals and your best lap on each track. */
  let statsAt = 0;
  function pushStats(now) {
    if (!Account.signedIn() || (!now && Date.now() - statsAt < 30000)) return;
    statsAt = Date.now();
    const C = window.Career.total(), got = window.Ach.got(), D = window.Daily.counts(), pbs = {};
    Object.keys(F1.TRACK_DEFS).forEach(function (id) { const p = window.PB.get(id); if (p) pbs[id] = p.t; });
    api('POST', '/stats', { stats: { time: C.time, races: C.races, wins: C.wins, podiums: C.podiums, titles: C.titles,
      ach: window.Ach.LIST.filter(function (a) { return got[a.id]; }).length, achOf: window.Ach.LIST.length, medals: D.medals, golds: D.golds, pbs: pbs } }).catch(function () {});
  }
  Account.pushStats = pushStats;
  /* Version 20: cloud save (cloud.js): your progress to and from the server. After it, what it brought in is shown
     (statistics for friends are sent again with the new totals). */
  function cloudSync(why) {
    if (!window.Cloud || !Account.signedIn()) return;
    window.Cloud.sync(why).then(function (ok) { if (ok) pushStats(true); });
  }
  Account.cloudSync = cloudSync;

  // ------------------------------------------------------------- the board (daily challenge screen)
  function boardRows(list, ch, tb) {
    list.forEach(function (x) {
      const tr = el('tr', x.me ? 'me' : null);
      tr.append(el('td', 'rk', String(x.r)), el('td', 'nm', x.me ? x.n + ' (you)' : x.n), el('td', 'r', F1.dailyFormat(ch, x.s, units()) + (x.m ? ' ' + MEDAL[x.m] : '')));
      tb.appendChild(tr);
    });
  }
  Account.board = function (ch) {
    const box = $('daily-board');
    if (!box) return;
    box.innerHTML = '';
    box.appendChild(el('h3', null, 'Today’s board'));
    if (!Account.on()) {
      box.appendChild(el('p', 'mu', Account.cfg ? 'The board and friends need sign-in, which is not switched on for this game yet.' : 'Connecting…'));
      return;
    }
    if (!Account.signedIn()) {
      box.appendChild(el('p', null, 'Sign in to get on the board.'));                       // (version 28: shorter)
      googleButton(box);
      box.appendChild(el('p', 'mu', 'You can win medals without signing in.'));
      return;
    }
    const seg = el('div', 'seg board-seg');
    [['all', 'Everyone'], ['friends', 'Friends']].forEach(function (t) {
      const b = el('button', Account.boardTab === t[0] ? 'on' : null, t[1]); b.type = 'button';
      b.addEventListener('click', function () { Account.boardTab = t[0]; Account.board(ch); });
      seg.appendChild(b);
    });
    box.appendChild(seg);
    const table = el('table', 'board'), tb = el('tbody');
    table.appendChild(tb); box.appendChild(table);
    const foot = el('p', 'mu board-foot', 'Loading…');
    box.appendChild(foot);
    (dailyPost || Promise.resolve()).then(function () { return api('GET', '/daily?key=' + encodeURIComponent(ch.key)); }).then(function (b) {
      if (!$('daily-board').contains(table)) return;
      Account.lastBoard = b;
      if (Account.boardTab === 'friends') {
        boardRows(b.friends, ch, tb);
        foot.textContent = b.friends.length ? b.friends.length + (b.friends.length === 1 ? ' of you has' : ' of you have') + ' played today' : 'None of your friends has played today yet.';
        if (!b.friends.length && !b.me) foot.textContent = 'Add friends in Career statistics › Friends.';
      } else {
        boardRows(b.top, ch, tb);
        if (b.me && !b.top.some(function (x) { return x.me; })) {
          const gap = el('tr', 'gap'); gap.appendChild(el('td', null, '…')); tb.appendChild(gap);
          boardRows([{ r: b.me.r, n: Account.me ? Account.me.name : 'You', s: b.me.s, m: b.me.m, me: true }], ch, tb);
        }
        foot.textContent = b.players ? b.players + (b.players === 1 ? ' player today' : ' players today') : 'Nobody has a result yet today: be the first!';
      }
    }).catch(function (e) { foot.textContent = e.message; });
  };

  // ------------------------------------------------------------- the time trial leaderboards (version 21)
  /* The Time Trial page's Everyone / Friends tabs: the 10 best on a track and your place, or you and your friends.
     o = { track, tab: 'all' | 'friends', list (the box for the rows), local (your best here, seconds, and its car:
     { t, d } | null) }. Your best lap here is sent first if the board does not have it yet. (Version 28: no line under
     the board any more - the number of players and your place among your friends.) */
  Account.ttBoard = function (o) {
    const list = o.list;
    list.innerHTML = '';
    if (!Account.on()) { list.appendChild(el('p', 'lb-msg', Account.cfg ? 'The leaderboards need sign-in, which is not switched on for this game yet.' : 'Connecting…')); return; }
    if (!Account.signedIn()) {
      list.appendChild(el('p', 'lb-msg', 'Sign in to put your best laps on the leaderboards and see how you compare with everyone else and your friends.'));
      googleButton(list);
      return;
    }
    list.appendChild(el('p', 'lb-msg', 'Loading…'));
    // (version 26: only the newest request's answer is shown - an older, slower one came in last and showed the other tab)
    const seq = ++ttSeq;
    const show = function (b) {
      if (seq !== ttSeq || !list.isConnected || list.dataset.track !== o.track) return;
      list.innerHTML = '';
      const rows = o.tab === 'friends' ? b.friends : b.top;
      if (!rows.length) list.appendChild(el('p', 'lb-msg', o.tab === 'friends' ? 'No laps from you or your friends here yet.' : 'No laps here yet: set the first one!'));
      const fastest = rows.length ? rows[0].t : 0;
      const line = function (x, gap) {
        const r = el('div', 'lb-row' + (x.me ? ' me' : '')), d = F1.driver(x.d), t = d && F1.team(d.team);
        const bar = el('span', 'bar'); bar.style.background = t ? t.ui : '#888';
        const nm = el('span', 'lb-n'); nm.textContent = x.me ? (x.n || 'You') + ' (you)' : x.n;
        if (x.f && o.tab !== 'friends') nm.appendChild(el('em', 'lb-f', 'Friend'));
        r.append(el('b', 'lb-r', String(x.r)), bar, nm, el('span', 'lb-t' + (x.r === 1 ? ' best' : ''), F1.fmtLap(x.t)), el('span', 'lb-g', gap ? '+' + (x.t - fastest).toFixed(3) : ''));
        if (t) r.title = d.name + ', ' + t.name;
        list.appendChild(r);
      };
      rows.forEach(function (x, i) { line(x, i > 0); });
      if (o.tab !== 'friends' && b.me && !b.top.some(function (x) { return x.me; })) {
        list.appendChild(el('div', 'lb-more', '…'));
        line({ r: b.me.r, n: Account.me ? Account.me.name : 'You', t: b.me.t, d: b.me.d, me: true }, true);
      }
    };
    list.dataset.track = o.track;
    const get = function () { return api('GET', '/tt?track=' + encodeURIComponent(o.track)); };
    get().then(function (b) {
      // (your best lap here, if the board doesn't have it or has a slower one: sent now)
      if (o.local && F1.ttPlausible(o.track, o.local.t) && (!b.me || o.local.t < b.me.t - 0.0005)) {
        return api('POST', '/tt', { track: o.track, t: o.local.t, d: o.local.d }).then(show, function () { show(b); });
      }
      show(b);
    }).catch(function (e) { if (seq === ttSeq && list.dataset.track === o.track) { list.innerHTML = ''; list.appendChild(el('p', 'lb-msg', e.message)); } });
  };
  let ttSeq = 0;
  /* A new best lap in a time trial: onto the board (signed in). */
  Account.ttLap = function (track, t, d) {
    if (!Account.signedIn() || !F1.ttPlausible(track, t)) return;
    api('POST', '/tt', { track: track, t: t, d: d }).catch(function () { /* the next visit to the page sends it again */ });
  };

  // ------------------------------------------------------------- friends (Career statistics)
  function ago(t) {
    const m = Math.floor((Date.now() - t) / 60000);
    if (m < 60) return 'Played ' + (m < 2 ? 'just now' : m + ' min ago');
    const d0 = new Date(), d1 = new Date(t), days = Math.round((new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()) - new Date(d1.getFullYear(), d1.getMonth(), d1.getDate())) / 864e5);
    return days === 0 ? 'Played today' : days === 1 ? 'Played yesterday' : 'Played ' + days + ' days ago';
  }
  function status(f) {
    if (f.online && f.room && f.room.open) return f.room.racing ? 'Playing now · racing in an open room' : 'Playing now · in an open room';
    if (f.online && f.room) return 'Playing now · in a private room';
    if (f.online) return 'Online now';
    return ago(f.seen);
  }
  function myStats() {
    const C = window.Career.total(), got = window.Ach.got(), D = window.Daily.counts();
    return { time: C.time, wins: C.wins, titles: C.titles, ach: window.Ach.LIST.filter(function (a) { return got[a.id]; }).length, medals: D.medals };
  }
  function fmtPlayed(s) { const m = Math.floor((s || 0) / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h'; }
  function versus(box, f) {
    box.innerHTML = '';
    const h = el('h3', null, 'You vs ' + f.name);
    const rm = el('button', 'linkbtn', 'Remove friend'); rm.type = 'button';
    rm.addEventListener('click', function () {
      const go = function () {
        api('DELETE', '/friends/' + encodeURIComponent(f.code)).then(function (j) { keepFriends(j.friends); Account.sel = null; Account.renderFriends(); })
          .catch(function (e) { Account.hooks.toast(e.message); });
      };
      if (Account.hooks.confirm) Account.hooks.confirm({ title: 'Remove ' + f.name + '?', text: 'You stop seeing each other’s statistics. You can add each other again with your friend codes.', yes: 'Remove', go: go });
      else go();
    });
    h.appendChild(rm);
    box.appendChild(h);
    const s = f.stats || {}, me = myStats();
    const cards = el('div', 'vs');
    [['Time played', me.time, s.time, fmtPlayed], ['Wins', me.wins, s.wins], ['Championships', me.titles, s.titles], ['Achievements', me.ach, s.ach], ['Daily medals', me.medals, s.medals]].forEach(function (c) {
      const fm = c[3] || String, a = c[1] || 0, b = c[2] || 0, d = el('div', a > b ? 'lead' : null);
      d.append(el('div', 'l', c[0]), el('div', 'y', fm(a)), el('div', 'f', f.name + ' ' + fm(b)));
      cards.appendChild(d);
    });
    box.appendChild(cards);
    if (!f.stats) box.appendChild(el('p', 'mu', f.name + ' has not shared statistics yet: they appear after their next session.'));
    // best laps on the tracks either of you has one
    const pbs = s.pbs || {}, rows = [];
    Object.keys(F1.TRACK_DEFS).forEach(function (id) { const mine = window.PB.get(id), t = mine ? mine.t : null, o = pbs[id] || null; if (t || o) rows.push([id, t, o]); });
    const tw = el('div', 'vs-scroll'), table = el('table', 'board vs-laps'), tb = el('tbody'), hd = el('tr', 'hd');
    hd.append(el('td', null, 'Best laps'), el('td', 'r', 'You'), el('td', 'r', f.name), el('td', 'r', 'Gap'));
    tb.appendChild(hd);
    rows.forEach(function (x) {
      const tr = el('tr'), g = x[1] && x[2] ? x[1] - x[2] : null;
      const gc = el('td', 'r' + (g === null ? '' : g < 0 ? ' faster' : g > 0 ? ' slower' : ''), g === null ? '' : (g < 0 ? '−' : '+') + Math.abs(g).toFixed(3));
      tr.append(el('td', null, F1.TRACK_DEFS[x[0]].name), el('td', 'r', x[1] ? F1.fmtLap(x[1]) : '—'), el('td', 'r', x[2] ? F1.fmtLap(x[2]) : '—'), gc);
      tb.appendChild(tr);
    });
    table.appendChild(tb); tw.appendChild(table); box.appendChild(tw);
    if (!rows.length) box.appendChild(el('p', 'mu', 'No best laps yet on either side.'));
    else box.appendChild(el('p', 'mu small', 'Green: you are faster.'));
  }
  Account.renderFriends = function () {
    const page = $('career-page-friends');
    if (!page) return;
    const left = $('friends-left'), right = $('friends-right');
    left.innerHTML = ''; right.innerHTML = '';
    // (version 28: still connecting - the server waking up after a quiet spell - but signed in on this device with a
    // list from last time: that list at once, rather than "Connecting…")
    const waking = !Account.cfg && !!Account.token && !!Account.me && !!Account.friends;
    if (!Account.on() && !waking) {
      left.appendChild(el('h3', null, 'Friends'));
      left.appendChild(el('p', 'mu', Account.cfg ? 'Friends need sign-in, which is not switched on for this game yet.' : 'Connecting…'));
      canDo(right);
      return;
    }
    if (!Account.signedIn() && !waking) {
      left.appendChild(el('h3', null, 'Friends'));
      left.appendChild(el('p', null, 'Sign in to get your friend code and add friends.'));
      googleButton(left);
      left.appendChild(el('p', 'mu', 'Your email is never stored or shown.'));
      canDo(right);
      return;
    }
    left.appendChild(el('h3', null, 'Your friend code'));
    const code = el('div', 'codebig', Account.me ? Account.me.code : '…');
    const cp = el('button', 'btn small', 'Copy'); cp.type = 'button';
    cp.addEventListener('click', function () { copy(Account.me && Account.me.code); });
    code.appendChild(cp);
    left.appendChild(code);
    left.appendChild(el('p', 'mu', 'Send it to a friend to see each other’s statistics.'));   // (version 28: shorter)
    left.appendChild(el('h3', 'sp', 'Add a friend'));
    const row = el('form', 'addrow'), inp = el('input'), add = el('button', 'btn', 'Add');
    inp.placeholder = 'FRIEND CODE'; inp.maxLength = 9; inp.autocomplete = 'off'; inp.id = 'friend-code'; inp.setAttribute('aria-label', 'Friend code');
    add.type = 'submit';
    row.append(inp, add);
    const err = el('p', 'form-err');
    row.addEventListener('submit', function (e) {
      e.preventDefault();
      err.textContent = '';
      api('POST', '/friends', { code: inp.value }).then(function (j) {
        keepFriends(j.friends); inp.value = '';
        Account.hooks.toast('Friend added');
        Account.renderFriends();
      }).catch(function (x) { err.textContent = x.message; });
    });
    left.append(row, err);
    left.appendChild(el('h3', 'sp', 'Friends'));
    const list = el('div', 'flist');
    left.appendChild(list);
    const fl = Account.friends;
    if (!fl) list.appendChild(el('p', 'mu', 'Loading…'));
    else if (!fl.length) list.appendChild(el('p', 'mu', 'No friends yet. Add one with their code, or send them yours.'));
    else fl.forEach(function (f) {
      const r = el('div', 'frow' + (Account.sel === f.code ? ' sel' : ''));
      r.tabIndex = 0; r.setAttribute('role', 'button');
      const dot = el('i', 'dot' + (f.online ? '' : ' off')), nm = el('div', 'nm');
      nm.append(el('b', null, f.name), el('span', null, status(f)));
      r.append(dot, nm);
      if (f.room && f.room.open && f.room.code && !f.room.full) {
        const j = el('button', 'btn small', 'Join'); j.type = 'button';
        j.addEventListener('click', function (e) { e.stopPropagation(); if (Account.hooks.join) Account.hooks.join(f.room.code); });
        r.appendChild(j);
      }
      const pick = function () { Account.sel = f.code; Account.renderFriends(); };
      r.addEventListener('click', pick);
      r.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      list.appendChild(r);
    });
    const sel = fl && (fl.find(function (f) { return f.code === Account.sel; }) || fl[0]);
    if (sel) { Account.sel = sel.code; list.querySelectorAll('.frow').forEach(function (r, i) { r.classList.toggle('sel', fl[i] === sel); }); versus(right, sel); }
    else canDo(right);
  };
  function canDo(box) {
    box.appendChild(el('h3', null, 'With friends you can'));
    const ul = el('ul', 'can');
    ['See each other’s statistics and best laps', 'Join their open online rooms with one tap', 'Compare daily challenge results'].forEach(function (t) { ul.appendChild(el('li', null, t)); });
    box.appendChild(ul);
  }
  let friendsTimer = null, friendsRetry = null, friendsAsk = 0;
  const friendsShown = function () { return $('career-page-friends') && !$('career-page-friends').classList.contains('hidden') && $('career') && $('career').classList.contains('active'); };
  /* The friends list from the server: kept, and drawn again if it changed while Friends is showing. */
  function fetchFriends() {
    const ask = ++friendsAsk;
    return api('GET', '/friends').then(function (j) {
      if (ask !== friendsAsk || !Account.signedIn()) return;
      const before = JSON.stringify(Account.friends);
      keepFriends(j.friends);
      if (friendsShown() && JSON.stringify(j.friends) !== before && !(document.activeElement && document.activeElement.id === 'friend-code')) Account.renderFriends();
    });
  }
  /* (version 28) After signing in or opening the game: the list in the background, so Friends shows it at once. */
  function friendsSoon() { if (Account.signedIn()) fetchFriends().catch(function () {}); }
  /* The Friends tab is open: the list now, and again every 15 seconds (who is playing, which room). */
  Account.openFriends = function () {
    Account.renderFriends();
    clearInterval(friendsTimer); clearTimeout(friendsRetry);
    if (!Account.signedIn()) return;
    pushStats(false);
    let wait = 2000;
    const load1 = function (first) {
      // (version 28: the first ask goes at once - opened from the home screen, the page was not showing yet and the
      // ask was skipped, so the list only came 15 s later)
      if (first !== true && !friendsShown()) { clearInterval(friendsTimer); clearTimeout(friendsRetry); return; }
      fetchFriends().then(function () { wait = 2000; }, function () {
        // (no answer: asked again soon - after 2 s, 4 s, 8 s - rather than at the next 15 s)
        clearTimeout(friendsRetry);
        if (wait < 15000) { friendsRetry = setTimeout(load1, wait); wait *= 2; }
      });
    };
    load1(true);
    friendsTimer = setInterval(load1, 15000);
  };
  function copy(t) {
    if (!t) return;
    const ok = function () { Account.hooks.toast('Copied ' + t); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { Account.hooks.toast('Your code: ' + t); });
    else Account.hooks.toast('Your code: ' + t);
  }

  // ------------------------------------------------------------- the Account tab (Settings)
  Account.renderSettings = function () {
    const box = $('set-page-account');
    if (!box) return;
    box.innerHTML = '';
    signInPart(box);
    crashPart(box);
    if (Account.on() && Account.signedIn()) {
      const del = el('button', 'btn small danger acct-del', 'Delete my online data'); del.type = 'button'; del.addEventListener('click', Account.deleteData);
      box.appendChild(del);
    }
  };
  /* Version 21: crash reports (on unless turned off): what goes wrong in the game is sent, with no names or emails. */
  function crashPart(box) {
    const S = window.Settings;
    const lab = el('label', 'tog acct-crash'), inp = el('input'), t = el('span', 't'), b = el('b', null, 'Send crash reports');
    inp.type = 'checkbox'; inp.id = 'set-crash';
    inp.checked = !(S.data && S.data.crashReports === false);
    inp.addEventListener('change', function () { S.data.crashReports = inp.checked; S.save(); });
    t.append(b, el('span', null, 'Only when something breaks. No names or emails.'));
    lab.append(inp, t);
    box.appendChild(lab);
    const pv = el('p', 'note acct-pv', 'Read the ');
    const a = el('a', null, 'privacy page'); a.href = '/privacy'; a.target = '_blank'; a.rel = 'noopener';
    pv.appendChild(a);
    box.appendChild(pv);
  }
  function signInPart(box) {
    if (!Account.on()) {
      box.appendChild(el('p', 'note', Account.cfg ? 'Sign-in is not switched on for this game yet. The daily challenge works without it; the board and friends need it.' : 'Connecting…'));
      return;
    }
    if (!Account.signedIn()) {
      box.appendChild(el('p', null, 'Sign in with Google for leaderboards, friends and cloud save.'));   // (version 28: shorter)
      googleButton(box);
      box.appendChild(el('p', 'note', 'Your email is never stored or shown: the game keeps only a scrambled form of Google’s account number, your name and your results.'));
      return;
    }
    // (version 21: a card with your initial, your name and Sign out)
    const name = Account.me ? Account.me.name : '';
    const card = el('div', 'acct-card'), who = el('div', 'acct-wh');
    who.append(el('b', null, name), el('span', null, 'Signed in with Google'));
    const so = el('button', 'btn small', 'Sign out'); so.type = 'button'; so.addEventListener('click', Account.signOut);
    card.append(el('span', 'acct-av', (name || '?').charAt(0).toUpperCase()), who, so);
    box.appendChild(card);
    const cs = el('p', 'note acct-cloud');
    cs.id = 'acct-cloud';
    box.appendChild(cs);
    cloudLine();
    const two = el('div', 'acct-two acct-id');
    const lab = el('label', 'acct-name');
    lab.appendChild(el('span', null, 'Your name'));
    const inp = el('input'); inp.maxLength = 16; inp.value = name; inp.id = 'acct-name'; inp.autocomplete = 'off';
    inp.title = 'Shown on the daily board, the leaderboards, to your friends and in online rooms';
    const save = function () { const v = inp.value.replace(/\s+/g, ' ').trim(); if (v && (!Account.me || v !== Account.me.name)) Account.rename(v); };
    inp.addEventListener('change', save);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
    lab.appendChild(inp);
    const cr = el('div', 'acct-fc');
    cr.appendChild(el('span', null, 'Your friend code'));
    const row = el('div', 'acct-row');
    row.appendChild(el('b', 'acct-code', Account.me ? Account.me.code : ''));
    const cp = el('button', 'btn small', 'Copy'); cp.type = 'button'; cp.addEventListener('click', function () { copy(Account.me && Account.me.code); });
    row.appendChild(cp);
    cr.appendChild(row);
    two.append(lab, cr);
    box.appendChild(two);
  }
  /* "Cloud save is on ... Last saved 2 min ago" (the Account tab). */
  function cloudLine() {
    const cs = $('acct-cloud');
    if (!cs) return;
    const C = window.Cloud;
    let when = '';
    if (C && C.lastAt) { const m = Math.floor((Date.now() - C.lastAt) / 60000); when = 'Last saved ' + (m < 1 ? 'just now' : m === 1 ? '1 min ago' : m < 60 ? m + ' min ago' : 'today') + '.'; }
    else if (C && C.error) when = 'Not saved yet: ' + C.error + '.';
    // (version 28: two short lines - it listed everything that is kept, in one long sentence)
    cs.innerHTML = '';
    cs.append(document.createTextNode('Cloud save is on.'), el('br'), document.createTextNode('Sign in on another device and everything will be there.'));
    if (when) cs.append(el('br'), document.createTextNode(when));
  }
  Account.hooks.cloud = cloudLine;

  /* The home screen: signed in or not (tap: Settings, Account). Hidden when sign-in is not switched on. */
  Account.renderHome = function () {
    const b = $('home-acct');
    if (!b) return;
    const st = !Account.cfg ? 'wait' : !Account.cfg.signIn ? 'off' : Account.signedIn() ? (Account.me ? 'in' : 'wait') : 'out';
    b.classList.toggle('hidden', st === 'off');
    b.className = (b.className.replace(/\b(in|out|wait)\b/g, '') + (st === 'off' ? '' : ' ' + st)).replace(/\s+/g, ' ').trim();
    const t = $('home-acct-t');
    t.textContent = '';
    // (version 22: Version 20's words again - "Signed in as Odd Hours · Google" / "Not signed in · Sign in")
    const w = function (x) { const e = document.createElement('span'); e.className = 'w'; e.textContent = x; return e; };
    if (st === 'in') t.append(w('Signed in as'), ' ' + Account.me.name + ' ', w('\u00b7 Google'));
    else if (st === 'out') t.append(w('Not signed in \u00b7'), ' Sign in');
    else t.textContent = 'Connecting\u2026';
    b.setAttribute('aria-label', st === 'in' ? 'Signed in as ' + Account.me.name + ' with Google: open your account' : st === 'out' ? 'Not signed in: sign in with Google' : 'Connecting to the game server');
  };
  /* Sign-in changed (or the server's answer came): every place that shows it. */
  function refreshAll() {
    Account.renderHome();
    Account.renderSettings();
    if ($('career') && $('career').classList.contains('active') && $('career-page-friends') && !$('career-page-friends').classList.contains('hidden')) Account.openFriends();
    else Account.renderFriends();
    if ($('daily') && $('daily').classList.contains('active')) { const ch = window.Daily.today(); if (ch) Account.board(ch); }
    if (Account.hooks.changed) Account.hooks.changed();
  }
  Account.refreshAll = refreshAll;
  window.Account = Account;
})();
