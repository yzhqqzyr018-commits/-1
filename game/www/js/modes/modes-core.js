/* Game modes registry, persistence, mode HUD and result panel.
   OWNER: W6 Game Modes Developer.
   Contract (window.MODES):
     MODES.register(spec)          spec = {id, title, he, desc, hed, type:'race'|'stunt'|'collect'|'trial'|'mission'|'free',
                                           zone?, reward:{cash,xp}, needStars?, bestMode:'low'|'high', unit:'s'|'pts'|'', stars:[a,b,c]?,
                                           start(run, opts), tick(run, dt), stop(run, why)}
     MODES.list()                  -> [{id, title, titleHe, desc, descHe, type, zone, reward:{cash,xp}, stars (0-3), best, bestText, plays,
                                        locked, unlockLevel, needStars, goalText, goalTextHe, starsInfo:[3 strings], unit, available, active}]
                                      (a mode whose zone does not exist yet is left out; locked modes are listed with locked:true)
     MODES.start(id, opts)         -> bool.  Teleports to the mode's zone when the rider is elsewhere.  opts.force skips the lock.
     MODES.abort(reason)           ends the active mode without reward.      MODES.get(id)
     MODES.active                  null | {id, state:'run', t, timeLeft, objective, progress, value, target, spec}
     MODES.lastResult              {id, title, success, stars, medal, value, time, reward:{cash,xp}, newBest, best, text}
     MODES.finish(res)             used by mode implementations: persists stars/best, pays ONE 'reward', shows the result panel.
     MODES.totalStars(), MODES.hud.set({...}), MODES.store (persistence 'esp3.modes')
   Events: 'mode:start' {id, type, title}  'mode:progress' {id, value, target, ratio, text}  'mission:progress' {id, value, target}
           'mode:end' {id, result:'success'|'fail'|'abort', success, stars, medal, reward:{cash,xp}, value, time}  'reward' {cash,xp,reason} */
window.MODES = (function () {
  const $ = id => document.getElementById(id);
  const M = { active: null, lastResult: null }, specs = [], byId = Object.create(null);
  const KEY = 'esp3.modes';
  /* ---------- persistence ---------- */
  const store = { v: 1, m: {}, ghost: {} };
  try {
    const raw = localStorage.getItem(KEY); if (raw) { const j = JSON.parse(raw); if (j && typeof j === 'object') { store.m = j.m || {}; store.ghost = j.ghost || {}; } }
    const br = +localStorage.bestRace || 0;       /* v2.9 key: migrate once, keep the old key updated by race.js */
    if (br && !(store.m.city_race && store.m.city_race.best)) store.m.city_race = Object.assign({ stars: 0, plays: 0 }, store.m.city_race, { best: br });
  } catch (e) { }
  let dirtyT = 0;
  store.save = function () { try { localStorage.setItem(KEY, JSON.stringify({ v: 1, m: store.m, ghost: store.ghost })); } catch (e) { } };
  store.get = id => store.m[id] || (store.m[id] = { stars: 0, best: 0, plays: 0 });
  store.reset = () => { store.m = {}; store.ghost = {}; store.save(); };
  M.store = store;

  /* ---------- registry ---------- */
  M.register = function (spec) {
    if (!spec || !spec.id) return;
    if (byId[spec.id]) { specs[specs.indexOf(byId[spec.id])] = spec; } else specs.push(spec);
    byId[spec.id] = spec; return spec;
  };
  M.get = id => byId[id] || null;
  M.totalStars = () => specs.reduce((n, s) => n + ((store.m[s.id] && store.m[s.id].stars) || 0), 0);
  const zoneOk = z => !z || z === 'any' || !window.ZONES || !!(ZONES.get && ZONES.get(z));
  const lang = () => (window.GAME && GAME.settings && GAME.settings.lang) || 'en';
  const fmtT = t => { t = Math.max(0, t || 0); const m = t / 60 | 0, s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
  M.fmtTime = fmtT;
  const fmtV = (s, v) => s.unit === 's' ? fmtT(v) : s.unit === 'pts' ? Math.round(v) + ' pts' : String(v);
  function entry(s) {
    const st = store.m[s.id] || {}, need = s.needStars || 0, locked = need > 0 && M.totalStars() < need;
    return {
      id: s.id, title: s.title, titleHe: s.he || s.title, desc: s.desc || '', descHe: s.hed || s.desc || '', type: s.type, zone: s.zone || 'any',
      reward: s.reward ? { cash: s.reward.cash | 0, xp: s.reward.xp | 0 } : null, stars: st.stars | 0, best: st.best || 0, bestText: st.best ? fmtV(s, st.best) : '',
      plays: st.plays | 0, locked, unlockLevel: s.unlockLevel | 0, needStars: need, goalText: s.goal || '', goalTextHe: s.goalHe || s.goal || '',
      starsInfo: (s.starsInfo || []).slice(), unit: s.unit || '', available: zoneOk(s.zone), active: !!(M.active && M.active.id === s.id)
    };
  }
  M.sync = [];                                   /* hooks that (re)build zone dependent modes before list/start */
  const runSync = () => { for (const f of M.sync) try { f(); } catch (e) { console.warn('modes sync', e); } };
  M.list = function () { runSync(); return specs.filter(s => zoneOk(s.zone)).map(entry); };

  /* ---------- HUD ---------- */
  const hud = document.createElement('div'); hud.id = 'hud-mode';
  hud.innerHTML = '<div class=hm-t></div><div class=hm-o></div><div class=hm-r><b class=hm-time></b><div class=hm-bar><i></i></div><b class=hm-val></b></div><div class=hm-x></div>';
  document.body.appendChild(hud);
  const hT = hud.querySelector('.hm-t'), hO = hud.querySelector('.hm-o'), hTime = hud.querySelector('.hm-time'), hBar = hud.querySelector('.hm-bar i'), hVal = hud.querySelector('.hm-val'), hX = hud.querySelector('.hm-x'), hR = hud.querySelector('.hm-r');
  const cache = {};
  const setTxt = (el, k, v) => { v = v == null ? '' : String(v); if (cache[k] !== v) { cache[k] = v; el.textContent = v; } };
  const hudState = { title: '', obj: '', time: '', ratio: -1, val: '', extra: '', tone: '' };
  M.hud = {
    set(o) { for (const k in o) hudState[k] = o[k]; },
    clear() { hudState.title = hudState.obj = hudState.time = hudState.val = hudState.extra = hudState.tone = ''; hudState.ratio = -1; },
    el: hud
  };
  let hudOn = false;
  function paintHud() {
    const playing = typeof GAME !== 'undefined' && GAME.state === 'play', on = playing && !!M.active;
    if (on !== hudOn) { hudOn = on; hud.classList.toggle('mv', on); }
    if (!on) return;
    setTxt(hT, 't', hudState.title); setTxt(hO, 'o', hudState.obj); setTxt(hTime, 'tm', hudState.time); setTxt(hVal, 'v', hudState.val); setTxt(hX, 'x', hudState.extra);
    const r = hudState.ratio, rs = r < 0 ? 'x' : (Math.round(Math.min(1, r) * 100)) + '';
    if (cache.r !== rs) { cache.r = rs; hBar.style.width = r < 0 ? '0%' : rs + '%'; hR.classList.toggle('nobar', r < 0); }
    if (cache.tone !== hudState.tone) { cache.tone = hudState.tone; hud.dataset.tone = hudState.tone; }
  }

  /* ---------- score / combo HUD ---------- */
  const sh = document.createElement('div'); sh.id = 'hud-score';
  sh.innerHTML = '<div class=hs-live></div><div class=hs-row><b class=hs-mult>x1</b><div class=hs-col><span class=hs-pts>0</span><div class=hs-bar><i></i></div></div></div><div class=hs-last></div>';
  document.body.appendChild(sh);
  const sLive = sh.querySelector('.hs-live'), sMult = sh.querySelector('.hs-mult'), sPts = sh.querySelector('.hs-pts'), sBarI = sh.querySelector('.hs-bar i'), sLast = sh.querySelector('.hs-last');
  let scShowT = 0, lastPts = -1, lastMult = -1, lastBar = -1, scVis = false, lastTxtT = 0;
  const NAME = { spin: 'Spin', backflip: 'Backflip', frontflip: 'Frontflip', tailwhip: 'Tailwhip', barspin: 'Barspin', superman: 'Superman', nohander: 'No-hander', onehander: 'One-hander', wheelie: 'Wheelie', manual: 'Manual', nosemanual: 'Nose manual', grind: 'Grind', boardslide: 'Boardslide' };
  GAME.on('trick:start', e => { if (e && e.id) { setTxt(sLive, 'live', (NAME[e.id] || e.id) + '...'); sLive.style.opacity = 1; scShowT = performance.now() + 4000; } });
  const liveOff = () => { sLive.style.opacity = 0; };
  GAME.on('combo:end', liveOff); GAME.on('crash', liveOff); GAME.on('trick:fail', liveOff);
  GAME.on('score', e => {
    scShowT = performance.now() + 5000; liveOff();
    if (e.banked || e.lost || e.timeout) {
      sLast.textContent = e.lost ? 'BAIL!' : e.timeout ? 'combo lost' : (e.label || '') + '  +' + e.points; sLast.className = 'hs-last show' + (e.lost || e.timeout ? ' bad' : e.quality === 'perfect' ? ' gold' : ''); lastTxtT = performance.now();
    }
  });
  function paintScore() {
    const now = performance.now(), playing = GAME.state === 'play';
    const vis = playing && (now < scShowT || SCORE.mTime > 0);
    if (vis !== scVis) { scVis = vis; sh.classList.toggle('mv', vis); }
    if (!vis) return;
    const pts = SCORE.session | 0, m = SCORE.multiplier;
    if (pts !== lastPts) { lastPts = pts; sPts.textContent = pts; }
    if (m !== lastMult) { lastMult = m; sMult.textContent = 'x' + m; sh.dataset.m = m >= 8 ? 'hot' : m >= 4 ? 'warm' : 'low'; sMult.classList.remove('bump'); void sMult.offsetWidth; sMult.classList.add('bump'); }
    const bar = SCORE.mTime > 0 ? Math.round(SCORE.mTime / 8 * 50) : 0;
    if (bar !== lastBar) { lastBar = bar; sBarI.style.width = bar * 2 + '%'; }
    if (lastTxtT && now - lastTxtT > 2200) { lastTxtT = 0; sLast.classList.remove('show'); }
  }

  /* ---------- result panel ---------- */
  const rp = document.createElement('div'); rp.id = 'mode-result';
  rp.innerHTML = '<div class=mr-box><div class=mr-medal></div><h2 class=mr-title></h2><div class=mr-stars></div><div class=mr-lines></div><div class=mr-rew></div><div class=mr-btns><button class=mr-retry>RETRY</button><button class=mr-ok>OK</button></div></div>';
  document.body.appendChild(rp);
  const q = s => rp.querySelector(s);
  const rpHide = () => rp.classList.remove('mv');
  q('.mr-ok').onclick = rpHide;
  q('.mr-retry').onclick = () => { rpHide(); if (M.lastResult) M.start(M.lastResult.id, { force: true }); };
  function showResult(r, s) {
    const title = lang() === 'he' ? (s.he || s.title) : s.title;
    q('.mr-title').textContent = r.success ? title : title + ' - ' + (lang() === 'he' ? 'נכשל' : 'FAILED');
    const medal = q('.mr-medal'); medal.className = 'mr-medal ' + (r.medal || (r.success ? 'done' : 'fail')); medal.textContent = r.medal ? r.medal.toUpperCase() : r.success ? 'COMPLETE' : 'TRY AGAIN';
    let st = ''; for (let i = 0; i < 3; i++) st += '<i class="' + (i < r.stars ? 'st1' : '') + '">&#9733;</i>'; q('.mr-stars').innerHTML = st;
    const lines = (r.lines || []).map(l => '<div><span>' + l[0] + '</span><b>' + l[1] + '</b></div>').join('');
    q('.mr-lines').innerHTML = lines;
    q('.mr-rew').textContent = r.reward && r.reward.cash ? '+$' + r.reward.cash + (r.reward.xp ? '   +' + r.reward.xp + ' XP' : '') : '';
    rp.classList.add('mv');
  }

  /* ---------- start / finish ---------- */
  function zoneInfo(id) { return window.ZONES && ZONES.get ? ZONES.get(id) : null; }
  function inZone(id) { const z = zoneInfo(id); if (!z || !z.center) return true; return Math.hypot(S.x - z.center[0], S.z - z.center[1]) < (z.radius || 80) * 1.1; }
  M.inZone = inZone;
  M.start = function (id, opts) {
    opts = opts || {}; runSync(); const s = byId[id]; if (!s) return false;
    if (id === 'free') { if (M.active) M.abort('free'); GAME.emit('mode:start', { id: 'free', type: 'free', title: s.title }); return true; }
    if (!opts.force && entry(s).locked) { if (window.pop) pop('Locked: collect ' + s.needStars + ' stars', 1500); return false; }
    if (!zoneOk(s.zone)) return false;
    if (M.active) M.abort('switch', true);
    rpHide();
    M.hud.clear(); for (const k in cache) delete cache[k];
    const run = { id, spec: s, state: 'run', t: 0, timeLeft: s.limit || 0, value: 0, target: s.target || 0, objective: s.goal || '', progress: 0, opts };
    M.active = run;
    if (id !== 'free' && s.zone && s.zone !== 'any' && !opts.flying && !opts.noTeleport && !inZone(s.zone) && window.teleport) { M.busy = true; try { window.teleport(s.zone); } finally { M.busy = false; } }
    if (s.start) s.start(run, opts);
    hudState.title = lang() === 'he' ? (s.he || s.title) : s.title;
    GAME.emit('mode:start', { id, type: s.type, title: s.title, zone: s.zone });
    return true;
  };
  M.abort = function (reason, silent) {
    const a = M.active; if (!a) return; M.active = null;
    if (a.spec.stop) try { a.spec.stop(a, reason || 'abort'); } catch (e) { console.warn(e); }
    M.hud.clear(); paintHud();
    if (!silent) { GAME.emit('mode:end', { id: a.id, result: 'abort', success: false, stars: 0, medal: null, reward: { cash: 0, xp: 0 }, value: a.value, time: a.t }); }
  };
  function payout(s, stars, prevStars) {
    const base = s.reward || { cash: 0, xp: 0 }, f = n => n <= 0 ? 0 : (.5 + .25 * (n - 1));   /* 1* 50%, 2* 75%, 3* 100% */
    let cash = Math.round(base.cash * (f(stars) - f(prevStars))), xp = Math.round((base.xp || 0) * (f(stars) - f(prevStars)));
    if (stars <= prevStars) { cash = stars ? Math.max(10, Math.round(base.cash * f(stars) * .15)) : 0; xp = stars ? Math.round((base.xp || 0) * f(stars) * .15) : 0; }
    return { cash, xp };
  }
  /* res: {success, stars, value, time, medal?, cash?, xp?, lines?, extra?} */
  M.finish = function (res) {
    const a = M.active; if (!a) return null; const s = a.spec; M.active = null;
    const st = store.get(s.id), prev = st.stars | 0, stars = res.success ? Math.max(1, Math.min(3, res.stars | 0 || 1)) : 0;
    const rw = res.cash != null ? { cash: res.cash | 0, xp: res.xp | 0 } : payout(s, stars, prev);
    let newBest = false;
    if (res.success && res.value != null) { const better = s.bestMode === 'low' ? (!st.best || res.value < st.best) : res.value > (st.best || 0); if (better) { st.best = res.value; newBest = true; } }
    st.plays = (st.plays | 0) + 1; if (res.success) st.wins = (st.wins | 0) + 1; if (stars > prev) st.stars = stars;
    store.save();
    const r = { id: s.id, title: s.title, success: !!res.success, stars, medal: res.medal || null, value: res.value, time: res.time != null ? res.time : a.t, reward: rw, newBest, best: st.best, extra: res.extra || null, lines: res.lines || [] };
    M.lastResult = r;
    if (rw.cash || rw.xp) GAME.emit('reward', { cash: rw.cash, xp: rw.xp, reason: (s.type === 'race' ? 'race' : 'mission') + ':' + s.id });
    GAME.emit('mode:end', { id: s.id, result: res.success ? 'success' : 'fail', success: !!res.success, stars, medal: r.medal, reward: rw, value: r.value, time: r.time, newBest });
    M.hud.clear(); paintHud();
    showResult(r, s);
    return r;
  };

  /* ---------- per-step driver ---------- */
  let acc = 0;
  GAME.hook('step', dt => {
    const a = M.active; if (!a) return;
    a.t += dt; if (a.spec.limit) { a.timeLeft = Math.max(0, a.spec.limit - a.t); }
    if (a.spec.tick) a.spec.tick(a, dt);
  }, 50);
  GAME.hook('frame', () => { paintHud(); paintScore(); }, 72);
  GAME.on('state', e => { if (e && e.state !== 'play') { /* HUD hides itself in paintHud */ } });

  M.progress = function (run, value, text) {
    if (value === run.value && !text) return; run.value = value;
    const t = run.target || 0, ratio = t ? Math.min(1, value / t) : 0; run.progress = ratio;
    GAME.emit('mode:progress', { id: run.id, value, target: t, ratio, text: text || '' });
    GAME.emit('mission:progress', { id: run.id, value, target: t });
  };
  /* free ride is always "available" */
  M.register({ id: 'free', title: 'FREE RIDE', he: 'רכיבה חופשית', desc: 'Explore the skatepark and the city.', hed: 'חקרו את הסקייטפארק והעיר.', type: 'free', reward: null });
  /* a teleport that was not started by a mode ends the running mission */
  GAME.on('respawn', e => { const a = M.active; if (a && !M.busy && e && e.reason === 'teleport' && a.spec.type !== 'race') M.abort('teleport'); });
  return M;
})();
