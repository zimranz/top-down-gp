/* Shared HUD + on-screen messages for practice, Grand Prix and online sessions. */
(function () {
  'use strict';
  const F1 = window.F1;

  let towAt = -1e9;      // when your car was last in a slipstream

  /* The winner in full (version 20): "MAX VERSTAPPEN – RED BULL RACING WINS" - name, team; the second line can break at
     the dash on a small screen (subLines). who: "Max Verstappen – Red Bull Racing" (or a code, when that is all there is). */
  function winnerMsg(who) {
    const parts = String(who).split(' \u2013 ');
    const lines = parts.map(function (x, i) { return i < parts.length - 1 ? x + ' \u2013' : x + ' wins'; });
    return { sub: lines.join(' '), subLines: lines };
  }
  /* Version 24: the colour of one of your laps, as in F1 - 'purple' the fastest lap of the session so far, 'green' your
     best of the session (or a new personal best), 'white' any other lap. pbStart: in Time Trial & Practice, your best lap
     as the session started (it counts as part of the session there: purple has to beat it as well). */
  const LAP_COL = { purple: ['#9b30ff', '#c77dff'], green: ['#19c94a', '#7dff9b'], white: ['#ffffff', '#cfd3d8'] };
  function lapColour(e, pbStart) {
    if (e.fastest && !(pbStart && e.t >= pbStart)) return 'purple';
    return e.pb || e.record ? 'green' : 'white';
  }
  /* Turn a session event into an on-screen message. codeOf(id) -> 'NOR' etc.; fullOf(id) -> "Lando Norris – McLaren"
     (the winner's message) */
  function eventMessage(msgs, e, myId, codeOf, fullOf) {
    if (e.k === 'lightsOut') msgs.add('LIGHTS OUT AND AWAY WE GO!', { big: true, color: '#e10600', key: 'start', dur: 2600 });
    else if (e.k === 'go') msgs.add('QUALIFYING — GO!', { big: true, color: '#19c94a', key: 'start', dur: 2200 });
    // (version 20: Defend the lead starts with a restart - everyone rolling in one line behind the leader)
    else if (e.k === 'restart') msgs.add('RESTART: GO WHEN YOU WANT', { sub: 'The field stays in line behind you until you speed up', big: true, color: '#19c94a', key: 'start', dur: 12000 });
    else if (e.k === 'green') msgs.add('GREEN FLAG', { sub: 'Racing!', big: true, color: '#19c94a', key: 'start', dur: 2500 });
    else if (e.k === 'finalLap') msgs.add('FINAL LAP', { color: '#ffffff', key: 'final', dur: 3500 });
    else if (e.k === 'chequered') { const wm = winnerMsg(fullOf ? fullOf(e.id) : codeOf(e.id)); msgs.add('CHEQUERED FLAG', { sub: wm.sub, subLines: wm.subLines, big: true, color: '#ffffff', key: 'cheq', dur: 4500 }); }
    else if (e.k === 'finish' && e.id === myId) msgs.add('FINISHED  P' + e.pos, { big: true, color: '#ffd600', key: 'fin', dur: 6000 });
    else if (e.k === 'qualiDone' && e.id === myId) {
      if (e.p) msgs.add('SESSION COMPLETE', { sub: 'Results coming up', color: '#19c94a', from: 'eng', key: 'qd', dur: 6000 });
      else msgs.add('QUALIFYING OVER', { sub: 'Waiting for the others to finish their laps', color: '#19c94a', from: 'eng', key: 'qd', dur: 6000 });
    }
    else if (e.k === 'tl') {
      // corner cutting: a warning sign for you, penalties for everyone in the race
      if (e.id === myId) {
        // (off the track and time gained: the lap time is deleted there and then - version 20: it says LAP TIME DELETED,
        // so nobody thinks the session has to be done again; in a race, with race control's warning or penalty too)
        if (e.pen && e.del) msgs.add('LAP TIME DELETED \u00b7 5 SECOND PENALTY', { sub: 'Track limits: you went off and gained time. 5 seconds added to your race time', sign: 'pen', from: 'rc', key: 'tl', dur: 5500 });
        else if (e.pen) msgs.add('5 SECOND PENALTY', { sub: e.lap ? 'Track limits: 5 seconds added to this lap' : 'Track limits: added to your race time', sign: 'pen', from: 'rc', key: 'tl', dur: 5500 });
        else if (e.n === 0 && e.del) msgs.add('LAP TIME DELETED', { sub: 'Track limits: you went off the track and gained time', sign: 'warn', from: 'rc', key: 'tl', dur: 4500 });
        else if (e.n === 0) msgs.add('TRACK LIMITS', { sub: "Don't cut corners", sign: 'warn', from: 'rc', key: 'tl', dur: 3500 });
        else if (e.del) msgs.add('LAP TIME DELETED \u00b7 WARNING ' + e.n + ' OF 3', { sub: e.n < 3 ? 'Track limits: you went off and gained time. After 3 warnings each cut is a 5-second penalty' : 'Track limits: last warning, the next cut is a 5-second penalty', sign: 'warn', from: 'rc', key: 'tl', dur: 5000 });
        else msgs.add('TRACK LIMITS — WARNING ' + e.n + ' OF 3', { sub: e.n < 3 ? 'Stop cutting corners: after 3 warnings each cut is a 5-second penalty' : 'Last warning: the next cut is a 5-second penalty', sign: 'warn', from: 'rc', key: 'tl', dur: 5000 });
      } else if (e.pen && !e.lap) msgs.add('PENALTY  ' + codeOf(e.id), { sub: '5 seconds for track limits', color: '#ffd600', key: 'pen', dur: 3000 });
    }
    else if (e.k === 'tyres' && e.id === myId) {
      if (e.n === 1) msgs.add('TYRES FADING', { sub: '75% worn: grip will drop soon', color: '#ffd600', from: 'eng', key: 'tyres', dur: 4500 });
      else msgs.add('TYRES WORN OUT', { sub: 'You are losing a lot of time: box this lap', color: '#ff5a4f', from: 'eng', key: 'tyres', dur: 5500 });
    }
    else if (e.k === 'mustStop' && e.id === myId) {
      msgs.add('PIT STOP REQUIRED', { sub: e.left <= 1 ? 'Last lap: box now or get a 30-second penalty' : 'At least one stop this race: box within ' + e.left + ' laps', color: '#ffd600', from: 'eng', key: 'must', dur: 5500 });
    }
    else if (e.k === 'noStop') {
      if (e.id === myId) msgs.add('NO PIT STOP — 30 SECOND PENALTY', { sub: 'At least one stop was needed this race', sign: 'pen', from: 'rc', key: 'nostop', dur: 6000 });
      else msgs.add('PENALTY  ' + codeOf(e.id), { sub: '30 seconds: no pit stop', color: '#ffd600', key: 'pen', dur: 3000 });
    }
    else if (e.k === 'stopDone' && e.id === myId) {
      const ty = F1.TYRES[e.tyre];
      msgs.add('PIT STOP  ' + e.t.toFixed(1) + ' s', { sub: 'New ' + (ty ? ty.name.toLowerCase() : '') + ' tyres', color: '#19c94a', from: 'eng', key: 'stop', dur: 3500 });
    }
    // version 21: damage (a broken front wing) and blue flags
    else if (e.k === 'dmg' && e.id === myId) {
      // (version 25: the left side, the right side or both - about 2.5 s a lap with one side gone, 5 s with both)
      const side = e.side === 1 ? 'Left side' : e.side === 2 ? 'Right side' : 'Both sides';
      msgs.add('FRONT WING DAMAGED', { sub: side + (e.race ? ': about ' + (e.side === 3 ? '5' : '2.5') + ' s a lap slower. Box for a new nose (8 s more in the pits)' : ': back to the garage for a new nose'),
        color: '#ff5a4f', from: 'eng', key: 'dmg', dur: 6500 });
    }
    else if (e.k === 'nose' && e.id === myId) msgs.add('NEW NOSE FITTED', { sub: 'Front wing fixed', color: '#19c94a', from: 'eng', key: 'dmg', dur: 3500 });
    else if (e.k === 'blue' && e.id === myId) {
      const who = codeOf(e.by);
      if (e.n >= 3) msgs.add('BLUE FLAG · LAST WARNING', { sub: 'Let ' + who + ' past now or get a 5-second penalty', sign: 'blue', color: '#4aa3ff', from: 'rc', key: 'blue', dur: 5200 });
      else msgs.add(e.n === 2 ? 'BLUE FLAG · SECOND WARNING' : 'BLUE FLAG', { sub: who + ' is about to lap you: let them past', sign: 'blue', color: '#4aa3ff', from: 'rc', key: 'blue', dur: 5200 });
    }
    else if (e.k === 'blueEnd' && e.id === myId) { if (msgs.drop) msgs.drop('blue'); }
    else if (e.k === 'bluePen') {
      if (e.id === myId) msgs.add('5 SECOND PENALTY', { sub: 'Blue flags ignored: you held up a faster car', sign: 'pen', from: 'rc', key: 'blue', dur: 6000 });
      else msgs.add('PENALTY  ' + codeOf(e.id), { sub: '5 seconds: blue flags ignored', color: '#ffd600', key: 'pen', dur: 3000 });
    }
    else if (e.k === 'drsBehind' && e.id === myId) {
      // once a minute at most: a new car in range, or the same one back in range after a while (not every lap it stays there)
      const st = msgs.drsB || (msgs.drsB = { by: null, said: -1e9, seen: -1e9 }), now = performance.now();
      if ((st.by !== e.by || now - st.seen > 45000) && now - st.said > 60000) {
        msgs.add('CAR BEHIND IS IN DRS RANGE', { sub: codeOf(e.by) + ' is less than a second behind you', color: '#ffd600', from: 'eng', key: 'drsb', dur: 4500 });
        st.said = now;
      }
      st.by = e.by; st.seen = now;
    }
    else if (e.k === 'rainSoon') msgs.add('RAIN EXPECTED', { sub: e.heavy ? 'Heavy rain in about a minute' : 'Light rain in about a minute', color: '#6ec1ff', from: 'eng', key: 'wx', dur: 4500 });
    else if (e.k === 'rain') msgs.add(e.n === 2 ? 'HEAVY RAIN' : 'IT IS RAINING', { sub: e.n === 2 ? 'Water\u2019s building up: full wets soon' : 'The track is getting wet', color: '#6ec1ff', from: 'eng', key: 'wx', dur: 4500 });
    else if (e.k === 'rainStop') msgs.add('RAIN HAS STOPPED', { sub: 'The racing line will dry first', color: '#6ec1ff', from: 'eng', key: 'wx', dur: 4000 });
    else if (e.k === 'wxTyres' && e.id === myId) {
      // what is wrong with the tyres you are on (e.have)
      let title, sub;
      if (e.need === 'W') { title = 'BOX FOR FULL WETS'; sub = e.have === 'I' ? 'Too much water for your inters' : 'Dry tyres in standing water: no grip'; }
      else if (e.need === 'I') { title = 'BOX FOR INTERS'; sub = e.have === 'W' ? 'Too dry for full wets' : 'Track\u2019s too wet for dry tyres'; }
      else { title = 'TIME FOR DRY TYRES'; sub = 'The racing line is dry: box for dry tyres'; }
      msgs.add(title, { sub: sub, color: '#ffd600', from: 'eng', key: 'wxt', dur: 5500 });
    }
    else if (e.k === 'jump') {
      if (e.id === myId) msgs.add('JUMP START', { sub: '5-second penalty: wait for the lights to go out', sign: 'pen', big: true, from: 'rc', key: 'jump', dur: 6000 });
      else msgs.add('JUMP START  ' + codeOf(e.id), { sub: '5-second penalty', color: '#ffd600', key: 'pen', dur: 3500 });
    }
    else if (e.k === 'gb') {
      // places gained with all four wheels off the track: give them back, or a penalty
      if (e.id === myId) {
        const who = e.ids.map(codeOf);
        const what = who.length === 1 ? 'GIVE THE PLACE BACK TO ' + who[0] : 'GIVE ' + who.length + ' PLACES BACK';
        // (version 22: Climb the field has no time limit and no penalty - a place not given back just doesn't count)
        const noClock = e.left === null || e.left === undefined;
        msgs.add(what + (noClock ? '' : ' \u2014 ' + e.left + ' s'), { sub: (who.length > 1 ? 'Let ' + who.join(' and ') + ' past' : 'Let them past') + ': you gained ' + (who.length > 1 ? 'places' : 'the place') + ' off the track (or ' +
          (noClock ? (who.length > 1 ? 'they won\u2019t count' : 'it won\u2019t count') : (10 + 5 * (who.length - 1)) + ' s penalty') + ')', sign: 'warn', from: 'rc', key: 'gb', dur: 5200 });
      }
    }
    else if (e.k === 'gbDone' && e.id === myId) msgs.add('POSITION GIVEN BACK', { sub: 'No penalty', color: '#19c94a', from: 'rc', key: 'gb', dur: 3500 });
    else if (e.k === 'gbPen') {
      if (e.id === myId) msgs.add(e.pen + ' SECOND PENALTY', { sub: (e.n > 1 ? e.n + ' places' : 'A place') + ' gained off the track and not given back: added to your race time', sign: 'pen', from: 'rc', key: 'gb', dur: 6000 });
      else msgs.add('PENALTY  ' + codeOf(e.id), { sub: e.pen + ' seconds: gained a place off the track', color: '#ffd600', key: 'pen', dur: 3000 });
    }
    else if (e.k === 'lap' && e.del && e.id === myId) {
      // all four wheels off on this lap (F1's rule): the time doesn't count as a best lap
      msgs.add('LAP ' + e.n + '   ' + F1.fmtLap(e.t), { sub: 'LAP TIME DELETED \u00b7 TRACK LIMITS', color: '#9aa0a8', subColor: '#ff9a3c', key: 'mylap', dur: 4500 });
    }
    else if (e.k === 'lap') {
      if (e.id === myId) {
        // e.record = beat the personal best saved for this track; e.ttRank = place in your time trial best laps
        // (version 24, colours as in F1: purple the fastest lap of the session so far, green your best of the session
        //  or a new personal best, white any other lap - every lap was green; e.col from the game, see lapColour)
        const nth = function (n) { return n + (n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'); };
        const col = e.col || lapColour(e, null);
        const sub = col === 'purple' ? (e.record ? 'FASTEST LAP · NEW PERSONAL BEST' : e.alone ? null : 'FASTEST LAP OF THE SESSION')
          : col === 'green' ? (e.record ? 'NEW PERSONAL BEST' : 'SESSION BEST')
          : e.ttRank > 1 ? 'YOUR ' + nth(e.ttRank).toUpperCase() + ' BEST LAP HERE' : null;
        msgs.add('LAP ' + e.n + '   ' + F1.fmtLap(e.t), {
          sub: e.pen ? 'Includes ' + e.pen + ' s penalty for track limits' + (sub ? ' · ' + sub : '') : sub,
          subColor: e.pen ? '#ffd600' : LAP_COL[col][1], color: LAP_COL[col][0], key: 'mylap', dur: e.record ? 5000 : 4000
        });
      } else if (e.fastest) {
        msgs.add('FASTEST LAP', { sub: codeOf(e.id) + '  ' + F1.fmtLap(e.t), color: '#9b30ff', subColor: '#c77dff', key: 'fl', dur: 3000 });
      }
    }
  }

  /* Sector times of your current lap: the colours of the S1-S3 blocks and the pop-up after sectors 1 and 2.
     Version 24, as in F1 - everything is about this session: purple, nobody has been quicker in that sector so far;
     green, your own best in that sector this session; yellow, slower than your own best. (Before, green and yellow and
     the number compared with your all-time best lap while purple was this session, so a sector could be purple and
     "+7.000".) In Time Trial & Practice your best lap counts as part of the session - it is on track as your ghost - so
     purple there means quicker than it too. The number is the gap to the quickest in that sector before this one, as on
     F1 TV: a purple sector always shows a minus. A sector of a lap already deleted for track limits is yellow.
     tt: Time Trial & Practice. */
  function fmtSector(t) { return t >= 60 ? F1.fmtLap(t) : t.toFixed(3); }
  const SEC_COL = { purple: ['#9b30ff', '#c77dff'], green: ['#19c94a', '#7dff9b'], yellow: ['#ffd600', '#ffe46b'] };
  function SectorTracker(trackId, tt) {
    this.track = trackId;
    this.cols = [null, null, null];
    this.clearAt = 0;
    this.mine = [null, null, null];          // your best in each sector this session
    const pb = tt ? window.PB.get(trackId) : null;
    this.pbSec = pb && pb.sec && pb.sec.length === 3 ? pb.sec.slice() : null;   // (your best lap's, as the session starts)
  }
  /* The colour of a sector time (e: the rules' sector event - t, n, prev: the quickest anyone had done before, off). */
  SectorTracker.prototype.judge = function (e) {
    let ref = e.prev === undefined || e.prev === null ? null : e.prev;
    if (this.pbSec && this.pbSec[e.n] > 0 && (ref === null || this.pbSec[e.n] < ref)) ref = this.pbSec[e.n];
    const own = this.mine[e.n];
    const col = e.off ? 'yellow' : ref === null || e.t < ref ? 'purple' : own === null || e.t < own ? 'green' : 'yellow';
    if (!e.off && (own === null || e.t < own)) this.mine[e.n] = e.t;
    return { col: col, gap: ref === null ? null : e.t - ref };
  };
  SectorTracker.prototype.onSector = function (e, msgs) {
    const j = this.judge(e), col = j.col, gap = j.gap;
    if (e.n === 0) this.cols = [null, null, null];
    this.cols[e.n] = col;
    this.clearAt = e.n === 2 ? performance.now() + 6000 : 0;      // the finished lap stays up for a moment
    if (e.n < 2 && msgs) {
      // (version 26, as on F1 TV: the time, its colour and the gap to the quickest before - no words; nobody quicker
      // before: the time alone)
      const sub = e.off ? 'LAP DELETED' : gap === null ? null : col === 'purple' ? '\u2212' + Math.abs(gap).toFixed(3) : '+' + gap.toFixed(3);
      msgs.add('SECTOR ' + (e.n + 1) + '   ' + fmtSector(e.t), { sub: sub, color: SEC_COL[col][0], subColor: SEC_COL[col][1], key: 'sector', dur: 2600 });
    }
  };
  SectorTracker.prototype.view = function () {
    if (this.clearAt && performance.now() > this.clearAt) { this.cols = [null, null, null]; this.clearAt = 0; }
    return this.cols;
  };

  /* Live gaps in a race, the way TV measures them: how long ago the car ahead was exactly where you are now, and
     how long ago you were where the car behind is now. Every car's distance is noted against the race clock as it
     goes round; the gaps come from those notes, so they change smoothly, corner by corner (shown in white). */
  function GapTracker() { this.h = {}; }
  GapTracker.prototype.note = function (id, d, t) {
    let H = this.h[id];
    if (!H || d < H.d[H.d.length - 1] - 30 || t < H.t[H.t.length - 1]) H = this.h[id] = { d: [d], t: [t] };   // (a new session)
    else if (d > H.d[H.d.length - 1] + 2) {
      H.d.push(d); H.t.push(t);
      if (H.d.length > 6000) { H.d.splice(0, 2000); H.t.splice(0, 2000); }
    }
  };
  // when car id was at distance d (null if not known)
  GapTracker.prototype.timeAt = function (id, d) {
    const H = this.h[id];
    if (!H || d < H.d[0] || d > H.d[H.d.length - 1]) return null;
    let lo = 0, hi = H.d.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (H.d[m] <= d) lo = m; else hi = m; }
    const span = H.d[hi] - H.d[lo];
    return span > 0 ? H.t[lo] + (H.t[hi] - H.t[lo]) * (d - H.d[lo]) / span : H.t[lo];
  };
  // -> { a: {text, color} | null, b: ... }
  GapTracker.prototype.update = function (o) {
    const rows = o.rows, order = o.order, L = o.track.length, t = o.time;
    for (let i = 0; i < order.length; i++) { const r = rows[order[i]]; if (r && !r.out && r.dist >= 0) this.note(order[i], r.dist, t); }
    const me = rows[o.myId], at = order.indexOf(o.myId);
    if (!me || me.fin || me.out || at < 0 || o.phase < 1) return null;
    let ia = at - 1, ib = at + 1;
    while (ia >= 0 && rows[order[ia]] && rows[order[ia]].out) ia--;
    while (ib < order.length && rows[order[ib]] && rows[order[ib]].out) ib++;
    const code = function (id) { return o.entries[id] ? o.entries[id].driverId : ''; };
    const out = { a: null, b: null };
    // (version 21) each with the car's code and colour, the gap in seconds (or laps) and which way it is going: the
    // gap a second ago, so the arrow says whether you are catching the car ahead / pulling away from the one behind
    const tr = this.trend || (this.trend = { a: null, b: null });
    const show = function (k, gap, who, sign) {
      const T = tr[k];
      if (!T || T.id !== who) tr[k] = { id: who, t: t, g: gap, d: 0 };
      else if (t - T.t >= 1) { T.d = gap - T.g; T.g = gap; T.t = t; }
      const d = tr[k].d, e = o.entries[who];
      out[k] = { text: sign + gap.toFixed(1) + ' ' + code(who), color: '#ffffff', code: code(who), col: e ? F1.teamUiColor(F1.teamOfDriver(e.driverId)) : '#888',
        gap: gap, laps: 0, trend: Math.abs(d) < 0.02 ? 0 : d > 0 ? 1 : -1 };
    };
    const lapsOf = function (k, n, who, sign) {
      const e = o.entries[who];
      out[k] = { text: sign + n + (n > 1 ? ' LAPS ' : ' LAP ') + code(who), color: '#ffffff', code: code(who), col: e ? F1.teamUiColor(F1.teamOfDriver(e.driverId)) : '#888', gap: null, laps: n, trend: 0 };
    };
    if (ia >= 0) {
      const id = order[ia], r = rows[id];
      if (r.dist - me.dist > L) lapsOf('a', Math.floor((r.dist - me.dist) / L), id, '+');
      else { const ta = this.timeAt(id, me.dist); if (ta !== null) show('a', Math.max(0, t - ta), id, '+'); }
    }
    if (ib < order.length) {
      const id = order[ib], r = rows[id];
      if (me.dist - r.dist > L) lapsOf('b', Math.floor((me.dist - r.dist) / L), id, '\u2212');
      else { const tm = this.timeAt(o.myId, r.dist); if (tm !== null) show('b', Math.max(0, t - tm), id, '\u2212'); }
    }
    return out;
  };

  /* o = { type, laps, track, order, rows:{id:{laps,last,best,gap,lapStart,fin,out,qdone,dist}}, entries:{id:{driverId}},
           myId, phase (0 countdown, 1 running, 2 finishing, 3 done), lights, time, timeLeft, fastestId,
           own (car state or null), msgs, started, wrongT, stuckT } */
  function buildHud(o) {
    const T = o.track, rows = o.rows, order = o.order, isRace = o.type === 'race', isQuali = o.type === 'quali';
    const limited = isQuali || (o.type === 'practice' && o.laps > 0);   // a set number of timed laps
    const leader = rows[order[0]] || null;
    const tower = order.map(function (id, i) {
      const e = o.entries[id], r = rows[id] || {};
      const t = F1.teamOfDriver(e.driverId);
      let info = '', tag = null;
      if (r.out) info = 'OUT';
      else if (r.gar) { info = 'GARAGE'; tag = 'gar'; }          // in the garage (practice)
      else if (r.pit) { info = 'IN PIT'; tag = 'pit'; }          // in the pit lane
      else if (isRace) {
        if (i === 0) info = r.fin ? 'WINNER' : 'LEADER';
        else if (leader && leader.dist - r.dist > T.length && !r.fin) {
          const n = Math.floor((leader.dist - r.dist) / T.length);
          info = '+' + n + (n > 1 ? ' LAPS' : ' LAP');
        } else {
          const ahead = rows[order[i - 1]];
          info = '+' + Math.max(0, ahead ? r.gap - ahead.gap : 0).toFixed(1);
        }
      } else info = r.best !== null && r.best !== undefined ? F1.fmtLap(r.best) : 'NO TIME';
      return {
        pos: i + 1, code: e.driverId, color: F1.teamUiColor(t), info: info, tag: tag, pen: isRace && r.pen ? r.pen : 0,
        tyre: o.tyresShow && r.ty && !r.out ? r.ty : null,
        me: Number(id) === o.myId, out: !!r.out, done: isRace ? !!r.fin : !!r.qdone, purple: !isRace && Number(id) === o.fastestId,
        blue: isRace && !!r.blue && !r.out, dmg: !!r.dmg && !r.out          // (version 21: blue flags for it; a broken wing)
      };
    });
    const hud = {
      type: o.type,                                         // (version 21: the race display's header and dash need these)
      lapNo: isRace ? Math.min(o.laps, (leader ? leader.laps : 0) + 1) : 0, laps: o.laps || 0,
      lapFrac: isRace && leader && o.laps ? F1.clamp((leader.dist || 0) / (T.length * o.laps), 0, 1) : o.timeTotal > 0 && o.timeLeft >= 0 ? F1.clamp(1 - o.timeLeft / o.timeTotal, 0, 1) : -1,
      trackName: T.short || T.name,
      title: o.title || (isRace ? 'RACE' : isQuali ? 'QUALIFYING' : 'PRACTICE'),
      towerRight: isRace ? 'LAP ' + Math.min(o.laps, (leader ? leader.laps : 0) + 1) + '/' + o.laps : (T.short || T.name).toUpperCase(),
      tower: tower,
      msgs: o.msgs.active()
    };
    if (o.delta !== null && o.delta !== undefined && isFinite(o.delta)) {
      hud.delta = { text: (o.delta >= 0 ? '+' : '−') + Math.abs(o.delta).toFixed(3), color: o.delta > 0.0005 ? '#ff5a4f' : '#19c94a' };
    }
    if (o.phase === 0 && isRace) { hud.lights = o.lights; hud.lightsNote = 'GO WHEN THE LIGHTS GO OUT'; }
    if (o.phase === 0 && isQuali) {
      const left = Math.ceil(3 - o.time);
      if (left > 0) hud.centre = { text: String(left), size: 90 };
    }
    // the weather (when it is raining or the track is wet): under the minimap
    const W = o.weather;
    if (W && (W.rain > 0.06 || W.wet > 0.04)) {
      const lw = W.wet * (1 - 0.65 * W.ld);
      const sky = W.rain > 0.55 ? 'HEAVY RAIN' : W.rain > 0.06 ? 'LIGHT RAIN' : 'DRYING';
      const trk = lw > 0.6 ? 'VERY WET' : lw > 0.14 ? 'WET' : lw > 0.05 ? 'DAMP' : 'DRY LINE';
      hud.weather = { rain: W.rain, text: sky + ' · ' + trk, short: (W.rain > 0.06 ? 'RAIN' : 'DRYING') + ' · ' + trk,
        // (version 26: the weather panel - how hard it rains, 0 none 1 light 2 heavy, and how wet the racing line is)
        level: W.rain > 0.55 ? 2 : W.rain > 0.06 ? 1 : 0, lw: lw,
        sky: W.rain > 0.55 ? 'Heavy rain' : W.rain > 0.06 ? 'Light rain' : 'Drying', track: lw > 0.6 ? 'Very wet' : lw > 0.14 ? 'Wet' : lw > 0.05 ? 'Damp' : 'Dry line' };
    }
    if (limited && o.timeLeft >= 0) {
      const m = Math.floor(o.timeLeft / 60), s = Math.floor(o.timeLeft % 60);
      hud.timeLeft = 'SESSION ' + m + ':' + (s < 10 ? '0' : '') + s;
      hud.clock = m + ':' + (s < 10 ? '0' : '') + s;      // (version 26: the clock on its own, for the session panel)
    }
    const own = o.own;
    if (own && !own.out) {
      const r = rows[o.myId] || {};
      const sp = Math.hypot(own.vx, own.vy) * 3.6;
      const vf = own.vx * Math.cos(own.a) + own.vy * Math.sin(own.a);
      const pos = order.indexOf(o.myId) + 1;
      const mph = window.Settings && window.Settings.data.units === 'mph';
      hud.speed = Math.round(mph ? sp / 1.609344 : sp);
      hud.unit = mph ? 'MPH' : 'KM/H';
      hud.gear = window.gearFor(sp, vf);
      hud.drs = own.drsOpen ? 'open' : own.drsAllowed ? 'avail' : 'off';
      const touch = window.Input.touch.active;
      hud.drsHint = touch ? 'DRS — TAP DRS' : 'DRS — PRESS ' + window.KeyBind.label('drs').toUpperCase();
      hud.drsKey = touch ? '' : window.KeyBind.label('drs');      // (version 21: the key, on the DRS sign)
      hud.kmh = sp;
      hud.lapsDone = r.laps || 0;
      hud.pit = !!own.inPit;
      // your tyres: compound, and how worn (when tyre wear is on)
      if (o.tyresShow && r.ty) hud.tyre = { c: r.ty, w: o.tyres ? r.tw || 0 : null };
      // slipstream: towed along by the car ahead (held on for a moment, so the sign doesn't flicker)
      if (F1.towed(own)) towAt = performance.now();         // (version 27: the same test as "this lap had a tow")
      hud.tow = performance.now() - towAt < 450;
      // (version 26) hills: how steep the road is where you are, the way you are pointing (in %), when it is steep
      if (T.gr && own.seg !== undefined && !own.inPit) {
        const g = Math.round(100 * T.gr[own.seg] * Math.cos(own.a - T.hd[own.seg]));
        if (Math.abs(g) >= 8) hud.grade = g;
      }
      hud.posText = 'P' + pos + ' / ' + order.length;
      hud.pos = pos; hud.of = order.length; hud.myLap = Math.min(o.laps || 0, (r.laps || 0) + 1); hud.fin = !!r.fin;
      const has = function (v) { return v !== null && v !== undefined; };
      if (isRace) hud.lapText = r.fin ? 'FINISHED' : 'LAP ' + Math.min(o.laps, (r.laps || 0) + 1) + ' / ' + o.laps;
      if (isRace && o.gaps) hud.gaps = o.gaps.update(o);
      else if (limited) hud.lapText = r.qdone ? (isQuali ? 'QUALIFYING COMPLETE' : 'SESSION COMPLETE') : !has(r.lapStart) ? 'OUT LAP' : 'TIMED LAP ' + Math.min(o.laps, (r.laps || 0) + 1) + ' / ' + o.laps;
      else hud.lapText = 'LAPS COMPLETED  ' + (r.laps || 0);
      if (has(r.lapStart) && o.phase >= 1 && !r.fin) hud.cur = F1.fmtLap(Math.max(0, o.time - r.lapStart));
      else hud.cur = isRace ? null : 'OUT LAP';
      // this lap deleted (track limits): o.lapDel = when it began (from the event), so a new lap is clean again
      hud.curDel = has(o.lapDel) && has(r.lapStart) && Math.abs(o.lapDel - r.lapStart) < 0.002 && !r.fin;
      hud.last = has(r.last) ? F1.fmtLap(r.last) : null;
      hud.best = has(r.best) ? F1.fmtLap(r.best) : null;
      // (version 24: in Time Trial & Practice your best lap counts as part of the session - purple has to beat it too)
      hud.bestPurple = o.fastestId === o.myId && !(o.ttPB && has(r.best) && r.best >= o.ttPB);
      const pb = window.PB.get(T.id);
      hud.pb = pb ? F1.fmtLap(pb.t) : null;
      hud.sectors = o.sectors || null;
      hud.wrongWay = o.wrongT > 1.2;
      if (o.stuckT > 3 || o.wrongT > 4) {
        hud.stuck = true;
        hud.msgs = hud.msgs.concat([{ text: 'STUCK?', sub: touch ? 'Tap the reset button (↺) to put the car back on track' : 'Press R to put the car back on track', color: '#ffd600' }]);
      }
    } else if (o.myId === null) {
      hud.msgs = hud.msgs.concat([{ text: 'SPECTATING', sub: 'You will join the next session', color: '#ffd600' }]);
    }
    // (version 26, The Dam: the floodgates' light and the wind on the bridge, as signs on top of the dashboard - the wind
    // from a little before the bridge to its end)
    const DW = o.world, me = o.own;
    if (DW && T.flood && (DW.flood > 0.02 || DW.warn)) hud.flood = DW.flood > 0.02 ? 'open' : 'warn';
    if (DW && T.wind && me && !me.out && DW.wind > 0.12) {
      let d = me.s - T.wind.s0; d -= Math.floor(d / T.length) * T.length;
      if (d <= T.wind.s1 - T.wind.s0 || T.length - d < 250) hud.wind = { a: Math.atan2(DW.windY, DW.windX), k: DW.wind };
    }
    // (version 26, a daily challenge but the two races: its box at the top is the only clock - no lap panel, no timing
    // tower; the speed panel moves to the middle)
    if (o.dailySolo) {
      hud.solo = true; hud.tower = null; hud.sectors = null; hud.pos = null; hud.posText = ''; hud.lapText = '';
      hud.cur = null; hud.curDel = false; hud.last = null; hud.best = null; hud.pb = null; hud.gaps = null;
    }
    return hud;
  }

  /* Banked corners (Zandvoort, Madring): say once per corner and session that the slope gives more grip. seen = {} kept by the game. */
  function bankHint(T, car, msgs, seen) {
    if (!T.bank || !car || car.out || !(T.bank[car.seg] > 1.08)) return;
    for (let z = 0; z < T.banked.length; z++) {
      const b = T.banked[z];
      let rel = car.s - b.s0; rel -= Math.floor(rel / T.length) * T.length;
      if (rel <= b.s1 - b.s0 && !seen[z]) {
        seen[z] = true;
        if (b.grip >= 1.4) msgs.add('WALL OF DEATH', { sub: 'Steeply banked: far more grip than it looks - hold your line', color: '#3fb6ff', from: 'eng', key: 'bank', dur: 4200 });   // (version 26, The Dam)
        else msgs.add('BANKED CORNER', { sub: 'The slope presses the car down: more grip, carry more speed', color: '#3fb6ff', from: 'eng', key: 'bank', dur: 3800 });
      }
    }
  }

  /* Version 26, The Dam: on the radio once a session each - the jump coming up, the crosswind on the bridge, the
     floodgates the first time their light comes on. W: the floodgates and the wind now (or null). seen = {} kept by the
     game. */
  function damHint(T, car, msgs, seen, W) {
    if (!T.jump || !car || car.out) return;
    const L = T.length, ahead = function (sv) { let d = sv - car.s; d -= Math.floor(d / L) * L; return d; };
    if (!seen.jump && ahead(T.jump.s) < 260) {
      seen.jump = true;
      msgs.add('JUMP AHEAD', { sub: 'Keep it straight: no steering or brakes in the air', color: '#ffd600', from: 'eng', key: 'dam', dur: 4200 });
    } else if (!seen.wind && T.wind && W && W.wind > 0.2 && ahead(T.wind.s0) < 220) {
      seen.wind = true;
      msgs.add('CROSSWIND ON THE BRIDGE', { sub: 'Gusts push you sideways: the windsock shows which way', color: '#3fb6ff', from: 'eng', key: 'dam', dur: 4200 });
    } else if (!seen.flood && T.flood && W && W.warn) {
      seen.flood = true;
      msgs.add('FLOODGATES OPENING', { sub: 'Water over the braking zone at the bottom of the spillway', color: '#3fb6ff', from: 'eng', key: 'dam', dur: 4500 });
    }
  }

  /* Thin air: say once per session, a moment after it starts (t: session time), why the car feels different there.
     Version 34: the track's own name and height (it was always Mexico City's - Kyalami's engineer talked about Mexico
     City); where the air is only a little thinner (Interlagos, the Red Bull Ring), it says so. seen = {} kept by the
     game. */
  function airHint(T, msgs, seen, t) {
    if (seen.air || !(T.airDown < 1) || !(t > 1.5)) return;
    seen.air = true;
    const little = T.airDown >= 0.9 ? 'a little ' : '', where = (/ Ring$/.test(T.name) ? 'The ' : '') + T.name;
    const sub = where + ' is ' + (T.alt ? (little ? 'about ' : '') + T.alt.toLocaleString('en-GB') + ' m' : 'high') + ' up: ' + little + 'faster on the straights, ' + little + 'less grip in the corners';
    msgs.add('THIN AIR', { sub: sub, color: '#3fb6ff', from: 'eng', key: 'air', dur: 5500 });
  }

  /* Version 18: your reaction time at the start of a race, from lights out (as this screen showed them) to pressing the
     throttle. Kept in your race starts (Starts, util.js) and told to you by your engineer. A jump start is kept as a jump
     start (race control's message says so). info: { track, kind ('gp', 'champ', 'online', 'daily'), round } */
  const RCOL = { pur: '#c58bff', grn: '#19c94a', yel: '#ffd600', org: '#ff9a3c' };
  function StartWatch(info) { this.info = info; this.at = null; this.last = 0; this.done = false; }
  StartWatch.prototype.event = function (e, myId) {
    if (this.done) return;
    if (e.k === 'jump' && e.id === myId) { this.done = true; window.Starts.add(Object.assign({}, this.info, { t: null })); }
    else if (e.k === 'lightsOut' && this.at === null) this.at = this.last = performance.now();
  };
  // each step, with your controls: the first press of the throttle after lights out
  StartWatch.prototype.input = function (inp, msgs) {
    if (this.done || this.at === null) return;
    const now = performance.now();
    if (now - this.last > 300) { this.done = true; return; }          // (paused, or away from the game meanwhile: no time)
    this.last = now;
    if (!(inp.throttle > 0.3)) return;
    this.done = true;
    const pressed = window.Input.thrAt > 0 ? Math.min(window.Input.thrAt, now) : now;
    if (pressed < this.at || now - this.at > 9000) return;             // (held from before the lights went out, or never really started)
    const t = Math.round(pressed - this.at) / 1000, prev = window.Starts.add(Object.assign({}, this.info, { t: t }));
    if (prev !== null && t < prev) msgs.add('NEW BEST REACTION  ' + t.toFixed(3) + ' s', { sub: 'Quickest start you have made', color: RCOL.pur, from: 'eng', key: 'react', dur: 8000, quiet: true });
    else msgs.add('REACTION  ' + t.toFixed(3) + ' s', { sub: window.Starts.word(t) + ' start' + (prev !== null ? '  \u00b7  your best is ' + prev.toFixed(3) + ' s' : ''),
      color: RCOL[window.Starts.band(t, false)], from: 'eng', key: 'react', dur: 8000, quiet: true });
  };

  window.HUD = { eventMessage: eventMessage, lapColour: lapColour, build: buildHud, bankHint: bankHint, damHint: damHint, airHint: airHint, GapTracker: GapTracker, StartWatch: StartWatch };
  window.SectorTracker = SectorTracker;
})();
