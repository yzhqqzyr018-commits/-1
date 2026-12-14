/* Modes & missions screen (MODES.list), results screen (mode:end / race:finish), profile + achievements (PROG),
   how-to-play. Everything is feature-detected: it works with the v2.9 MODES (title strings) and with W6's richer list.
   OWNER: W5 UI/UX Designer.
   MODES.list() item: {id, title:{en,he}|string, desc:{en,he}|string, type, zone, stars, best, reward:{cash,xp}|number, locked, unlockLevel}
   Events used: mode:start, mode:end {id, success|result, stars, medal, reward, time, best}, race:finish {time,best,reward,newBest,bestLap,medal} */
(function () {
  const UI = window.UI;
  const loc = x => (x && typeof x === 'object') ? (x[UI.lang()] || x.en || '') : (x || '');
  const TYPE_ICON = { race: 'i-flag', stunt: 'i-trick', collect: 'i-star', trial: 'i-bolt', free: 'i-play', mission: 'i-trophy' };
  const fmtT = t => { if (t === undefined || t === null || isNaN(t)) return '-'; const m = t / 60 | 0, s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
  const stars = (n, max = 3) => { let h = ''; for (let i = 0; i < max; i++) h += '<svg class="st' + (i < n ? ' f' : '') + '" style="--i:' + i + '"><use href="#i-star"/></svg>'; return h; };
  const rew = r => !r ? null : typeof r === 'number' ? { cash: r } : r;
  let lastMode = null;

  /* ---------- modes ---------- */
  function modeList() {
    let l = []; try { l = (window.MODES && MODES.list && MODES.list()) || []; } catch (e) { console.warn('[UI] MODES.list failed', e); }
    if (!l.length) l = [{ id: 'free', title: { en: 'FREE RIDE', he: 'רכיבה חופשית' }, desc: { en: 'Explore the skatepark and the city.', he: 'סיירו בסקייטפארק ובעיר.' }, type: 'free' }];
    return l;
  }
  function buildModes() {
    const box = $('modl'); box.innerHTML = ''; $('modc').textContent = '$' + UI.fmt(S.cash); const lv = window.PROG ? PROG.level : 99;
    modeList().forEach(m => {
      const locked = !!m.locked && !(m.unlockLevel && lv >= m.unlockLevel && m.locked === 'level'), c = document.createElement('div'), r = rew(m.reward), ty = m.type || 'free';
      c.className = 'mcard t-' + ty + (locked ? ' lock' : '');
      c.innerHTML = '<div class=mi><svg><use href="#' + (TYPE_ICON[ty] || 'i-flag') + '"/></svg></div><div class=mt><b></b><p></p><div class=mf></div></div><div class=mr></div>' + (locked ? '<div class=lkb><svg><use href="#i-lock"/></svg><span></span></div>' : '');
      c.querySelector('b').textContent = loc(m.title) || m.id; c.querySelector('p').textContent = loc(m.desc);
      const mf = c.querySelector('.mf'); if (ty !== 'free') mf.innerHTML = stars(m.stars || 0) + (m.best ? '<span class=best>' + UI.t('modes.best') + ' ' + (typeof m.best === 'number' && m.best < 3600 && ty === 'race' ? fmtT(m.best) : UI.fmt(m.best)) + '</span>' : '');
      const mr = c.querySelector('.mr'); mr.innerHTML = r ? ((r.cash ? '<span class=rc>$' + UI.fmt(r.cash) + '</span>' : '') + (r.xp ? '<span class=rx>' + r.xp + ' XP</span>' : '')) : '<svg class=go><use href="#i-play"/></svg>';
      if (locked) c.querySelector('.lkb span').textContent = m.unlockLevel ? UI.t('garage.lvl', { n: m.unlockLevel }) : UI.t('modes.locked');
      c.onclick = () => locked ? UI.toast(m.unlockLevel ? UI.t('garage.lvl', { n: m.unlockLevel }) : UI.t('modes.locked')) : UI.startMode(m.id);
      box.appendChild(c);
    });
  }
  UI.openModes = () => { buildModes(); UI.open('MOD'); GAME.emit('ui:modes', {}); };
  $('modb').onclick = () => UI.close('MOD');
  UI.startMode = function (id) {
    ['MOD', 'PRF', 'SHOP', 'SET', 'RES', 'WM'].forEach(s => UI.isOpen(s) && UI.close(s)); UI.close('PAU');
    UI.play(); lastMode = id;
    if (id !== 'free') setTimeout(() => { try { window.MODES && MODES.start(id); } catch (e) { console.warn('[UI] MODES.start failed', e); } }, 250);
  };
  GAME.on('mode:start', e => { if (e && e.id) lastMode = e.id; });

  /* ---------- results ---------- */
  let resShown = 0, pendingRace = null;
  function showResult(r) {
    resShown = performance.now(); const win = !(r.success === false || r.result === 'fail' || r.result === 'failed' || r.failed);
    const medal = r.medal && r.medal !== 'none' ? r.medal : '', rw = rew(r.reward), id = r.id || lastMode || 'city_race';
    const m = modeList().find(x => x.id === id), title = m ? loc(m.title) : '';
    const lines = [];
    if (r.time !== undefined) lines.push([UI.t('res.time'), fmtT(r.time), 'big']);
    if (r.bestLap) lines.push([UI.t('res.bestlap'), fmtT(r.bestLap)]);
    if (r.best) lines.push([UI.t('res.best'), (r.time !== undefined && r.best < 3600) ? fmtT(r.best) : UI.fmt(r.best)]);
    if (r.score !== undefined) lines.push([UI.t('res.score'), UI.fmt(r.score), 'big']);
    if (r.points !== undefined && r.score === undefined) lines.push([UI.t('res.score'), UI.fmt(r.points), 'big']);
    const el = $('resc'); el.className = 'rcard ' + (win ? 'win' : 'fail');
    el.innerHTML = '<small></small><h2></h2>' + (medal ? '<div class="medal ' + medal + '"><svg><use href="#i-trophy"/></svg><span></span></div>' : '') +
      '<div class=rst>' + stars(r.stars !== undefined ? r.stars : (win ? (medal === 'gold' ? 3 : medal === 'silver' ? 2 : 1) : 0)) + '</div>' +
      (r.newBest ? '<div class=nb></div>' : '') + '<div class=rl>' + lines.map(l => '<div class="' + (l[2] || '') + '"><span>' + l[0] + '</span><b>' + l[1] + '</b></div>').join('') + '</div>' +
      (rw ? '<div class=rw>' + (rw.cash ? '<span class=rc>+$' + UI.fmt(rw.cash) + '</span>' : '') + (rw.xp ? '<span class=rx>+' + UI.fmt(rw.xp) + ' XP</span>' : '') + '</div>' : '') +
      '<div class=rb><button id=rs_retry></button><button id=rs_ok class=hero></button><button id=rs_menu></button></div>';
    el.querySelector('small').textContent = title; el.querySelector('h2').textContent = UI.t(win ? 'res.win' : 'res.fail');
    if (medal) el.querySelector('.medal span').textContent = UI.t('medal.' + medal); if (r.newBest) el.querySelector('.nb').textContent = UI.t('res.record');
    $('rs_retry').textContent = UI.t('res.retry'); $('rs_ok').textContent = UI.t('res.continue'); $('rs_menu').textContent = UI.t('pause.menu');
    const done = () => { UI.close('RES'); if (GAME.state === 'pause') GAME.setState('play'); };
    $('rs_ok').onclick = done; $('rs_retry').onclick = () => { done(); setTimeout(() => { try { MODES.start(id); } catch (e) { } }, 150); };
    $('rs_menu').onclick = () => { UI.close('RES'); try { MODES.abort(); } catch (e) { } UI.showMenu(); };
    GAME.input.releaseAll(); if (GAME.state === 'play') GAME.setState('pause'); UI.open('RES', 'flex'); UI.snd(win ? 'win' : 'fail'); UI.haptic(win ? [20, 40, 20, 40, 80] : [60, 40, 60]);
  }
  GAME.on('mode:end', e => { pendingRace = null; if (e && e.id !== 'free') showResult(e || {}); });
  GAME.on('race:finish', e => { pendingRace = e; setTimeout(() => { if (pendingRace === e && performance.now() - resShown > 800) { pendingRace = null; showResult(Object.assign({ id: 'city_race', success: true }, e)); } }, 450); });

  /* ---------- profile + achievements ---------- */
  const SK = [['distance', 'ps.distance', v => (v / 1000).toFixed(1) + ' km'], ['topSpeed', 'ps.top', v => Math.round(v) + ' km/h'], ['tricks', 'ps.tricks', UI.fmt], ['jumps', 'ps.jumps', UI.fmt], ['flips', 'ps.flips', UI.fmt],
    ['spins', 'ps.spins', UI.fmt], ['perfect', 'ps.perfect', UI.fmt], ['bestCombo', 'ps.combo', UI.fmt], ['crashes', 'ps.crashes', UI.fmt], ['races', 'ps.races', UI.fmt], ['playTime', 'ps.time', v => Math.round(v / 60) + ' min'], ['cashEarned', 'ps.cash', v => '$' + UI.fmt(v)]];
  function buildProfile() {
    const P = window.PROG; $('prfc').textContent = '$' + UI.fmt(S.cash); if (!P) return;
    const pl = $('prfl'), pa = $('prfa'), st = P.stats || {}, dl = P.dailyStatus ? P.dailyStatus() : null;
    const ring = (P.xpToNext ? Math.round(P.xp / P.xpToNext * 100) : 0);
    pl.innerHTML = '<div class=avt style="--p:' + ring + '"><b>' + P.level + '</b><small></small></div><div class=xpl><span>' + UI.t('prof.xp') + '</span><b>' + UI.fmt(P.xp) + ' / ' + UI.fmt(P.xpToNext || 0) + '</b></div>' +
      (dl ? '<div class=dly><svg><use href="#i-star"/></svg><span>' + UI.t('prof.streak', { n: dl.streak || 0 }) + '</span></div>' : '') +
      '<div class=sg>' + SK.filter(x => st[x[0]] !== undefined).map(x => '<div><span>' + UI.t(x[1]) + '</span><b>' + x[2](st[x[0]] || 0) + '</b></div>').join('') + '</div>';
    pl.querySelector('.avt small').textContent = UI.t('hud.level');
    const A = (P.achievements ? P.achievements() : []).slice().sort((a, b) => (a.done - b.done) || ((b.progress / b.target) - (a.progress / a.target)));
    const done = A.filter(a => a.done).length;
    pa.innerHTML = '<div class=ah><b>' + UI.t('prof.ach') + '</b><span>' + done + ' / ' + A.length + '</span></div><div class=al></div>';
    const al = pa.querySelector('.al'); A.forEach(a => {
      const d = document.createElement('div'); d.className = 'ach' + (a.done ? ' done' : ''); const pc = Math.min(100, Math.round(a.progress / a.target * 100));
      d.innerHTML = '<div class=ai><svg><use href="#' + (a.done ? 'i-check' : 'i-trophy') + '"/></svg></div><div class=at><b></b><p></p><div class=pb><u style="width:' + (a.done ? 100 : pc) + '%"></u></div></div><div class=ar></div>';
      d.querySelector('b').textContent = (UI.lang() === 'he' && a.nameHe) || a.name; d.querySelector('p').textContent = (UI.lang() === 'he' && a.descHe) || a.desc;
      d.querySelector('.ar').innerHTML = (a.cash ? '<span class=rc>$' + a.cash + '</span>' : '') + (a.xp ? '<span class=rx>' + a.xp + ' XP</span>' : ''); al.appendChild(d);
    });
  }
  UI.openProfile = () => { buildProfile(); UI.open('PRF'); };
  $('prfb').onclick = () => UI.close('PRF');
  GAME.on('achievement', () => { if (UI.isOpen('PRF')) buildProfile(); });
  GAME.on('ui:lang', () => { if (UI.isOpen('PRF')) buildProfile(); if (UI.isOpen('MOD')) buildModes(); buildHow(); });

  /* ---------- how to play ---------- */
  function buildHow() {
    const rows = [['i-up', 'how.t'], ['i-down', 'how.b'], ['i-left', 'how.lr'], ['i-jump', 'how.j'], ['i-wheelie', 'how.w'], ['i-trick', 'how.x'], ['i-nohands', 'how.nh'], ['i-onehand', 'how.oh'], ['i-trophy', 'how.cash']];
    $('hpb').innerHTML = rows.map(r => '<div><svg><use href="#' + r[0] + '"/></svg><span>' + UI.t(r[1]) + '</span></div>').join('');
  }
  buildHow(); $('hpx').onclick = () => UI.close('hp');
  UI.openHow = () => { buildHow(); UI.open('hp', 'flex'); };
})();
