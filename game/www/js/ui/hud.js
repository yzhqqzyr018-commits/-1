/* In-game HUD: speedometer + ride mode, cash/level, score + combo (W6 'score' event), toasts, banners (level-up,
   achievements, daily), pause button, FPS counter. Mode/race panel slot = #hud-mode (created by W6, top centre, kept free).
   OWNER: W5 UI/UX Designer.
   Globals kept: pop(text, ms) — every module uses it for short centre messages.
   Declutter: Crates / Tuning / My Rides / Race Start / Reset live in Pause, Garage and Modes now (#T stays as a hidden
   container because the v2.9 race module appends its button there). */
function pop(t, ms = 1800) {
  const e = $('P'); if (!e) return; e.textContent = t; e.classList.remove('in'); void e.offsetWidth; e.classList.add('in'); e.style.opacity = 1;
  clearTimeout(pop.t); pop.t = setTimeout(() => { e.style.opacity = 0; e.classList.remove('in'); }, ms);
}
(function () {
  const UI = window.UI, body = document.body;
  /* ---- visibility by game state ---- */
  const setState = () => { body.dataset.state = GAME.state; };
  GAME.on('state', setState); setState();

  /* ---- ride mode chip: tap the speedometer to cycle ECO / SPORT / RACE ---- */
  const mdE = [...$('md').children], mdSet = () => mdE.forEach((e, i) => e.classList.toggle('on', i == S.mode)); mdSet();
  $('K').onclick = () => { S.mode = (S.mode + 1) % 3; mdSet(); UI.haptic(10); GAME.emit('ui:mode', { mode: S.mode }); };
  $('sw').onclick = () => { if (typeof riderSwitch === 'function') riderSwitch(); };

  /* ---- pause ---- */
  UI.pause = function () { if (GAME.state !== 'play') return; GAME.input.releaseAll(); GAME.setState('pause'); UI.open('PAU', 'flex'); GAME.emit('ui:pause', {}); };
  UI.resume = function () { UI.close('PAU'); if (GAME.state === 'pause') GAME.setState('play'); GAME.emit('ui:resume', {}); };
  $('MB').onclick = UI.pause;
  addEventListener('keydown', e => { if ((e.key === 'p' || e.key === 'P') && GAME.state === 'play') UI.pause(); else if (e.key === 'Escape' && GAME.state === 'pause' && UI.isOpen('PAU') && !['SET', 'SHOP', 'WM', 'CNF'].some(UI.isOpen)) UI.resume(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) UI.pause(); });

  /* ---- score / combo ---- */
  const sc = { el: $('SC'), p: $('scp'), m: $('scm'), l: $('scl'), b: $('scb'), shown: 0, total: 0, t: 0 };
  GAME.on('score', e => {
    if (!e) return; const mult = e.multiplier || e.mult || 1;
    sc.total = e.total !== undefined ? e.total : sc.total + (e.points || 0); sc.t = 1.3; { const hm = $('hud-mode'); const r = hm && hm.getBoundingClientRect(); sc.el.style.setProperty('--hm', r && r.height > 4 && getComputedStyle(hm).display !== 'none' ? Math.round(r.bottom) + 'px' : '0px'); sc.el.style.top = ''; } sc.el.classList.add('on');
    sc.m.textContent = 'x' + (mult % 1 ? mult.toFixed(1) : mult); sc.m.style.display = mult > 1 || e.combo > 1 ? '' : 'none';
    sc.l.textContent = (e.label ? e.label + ' ' : '') + (e.points ? '+' + UI.fmt(e.points) : '');
    sc.el.classList.remove('hit'); void sc.el.offsetWidth; sc.el.classList.add('hit'); UI.haptic(8);
  });
  GAME.on('combo:end', () => { sc.t = Math.min(sc.t, .6); });
  GAME.on('crash', () => { sc.t = Math.min(sc.t, 1.2); sc.el.classList.add('bad'); setTimeout(() => sc.el.classList.remove('bad'), 900); });
  GAME.on('mode:start', () => { sc.total = 0; sc.shown = 0; });

  /* ---- banners: level-up / achievement / daily bonus (queued) ---- */
  const bq = []; let bBusy = false;
  function nextBanner() {
    if (bBusy || !bq.length) return; bBusy = true; const b = bq.shift(), el = document.createElement('div'); el.className = 'bn ' + b.cls;
    el.innerHTML = '<svg><use href="#' + b.icon + '"/></svg><span><b></b><small></small></span>'; el.querySelector('b').textContent = b.title; el.querySelector('small').textContent = b.sub || '';
    $('BN').appendChild(el); UI.snd(b.snd); UI.haptic([15, 30, 30]);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => { el.remove(); bBusy = false; nextBanner(); }, 400); }, 3000);
  }
  UI.banner = b => { bq.push(b); nextBanner(); };
  GAME.on('levelup', e => UI.banner({ cls: 'lv', icon: 'i-bolt', snd: 'levelup', title: UI.t('hud.levelup', { n: e.level }), sub: (e.unlocks && e.unlocks.length) ? UI.t('hud.unlocked') + ' ' + e.unlocks.map(u => u.name || u).join(', ') : '' }));
  GAME.on('achievement', e => {
    let name = e.name; if (window.PROG && PROG.achievements && UI.lang() === 'he') { const a = PROG.achievements().find(x => x.id === e.id); if (a && a.nameHe) name = a.nameHe; }
    UI.banner({ cls: 'ac', icon: 'i-trophy', snd: 'achievement', title: UI.t('hud.achv'), sub: name });
  });
  GAME.on('daily', e => UI.banner({ cls: 'dl', icon: 'i-star', snd: 'reward', title: UI.t('hud.daily', { n: e.streak || 1 }), sub: '+$' + (e.cash || 0) }));

  /* ---- per-frame readouts (only touch the DOM when the value changed) ---- */
  const E = { sp: $('sp'), bar: $('spbar'), C: $('C'), lvn: $('lvn'), lvx: $('lvx'), W: $('W'), fps: $('FPS') }, last = {};
  const put = (el, key, v, f) => { if (last[key] !== v) { last[key] = v; f(el, v); } };
  let slow = 0, fpsT = 0;
  GAME.hook('frame', dt => {
    const kmh = Math.round(S.v * 3.6); put(E.sp, 'sp', kmh, (e, v) => e.textContent = v);
    const top = 62 + (GAME.vehicle ? GAME.vehicle.topSpeed || 0 : 0); put(E.bar, 'bar', Math.min(100, Math.round(kmh / top * 50) * 2), (e, v) => e.style.width = v + '%');
    put(E.C, 'cash', S.cash, (e, v) => e.textContent = '$' + UI.fmt(v));
    if ((slow = (slow + 1) % 6) === 0 && window.PROG) {
      put(E.lvn, 'lv', PROG.level, (e, v) => e.textContent = v);
      put(E.lvx, 'xp', PROG.xpToNext ? Math.round(PROG.xp / PROG.xpToNext * 100) : 0, (e, v) => e.style.width = v + '%');
    }
    const wt = S.whT > .1 ? Math.round(S.whT * 10) : 0;
    put(E.W, 'wh', wt, (e, v) => { if (v) { e.style.opacity = 1; e.textContent = UI.t('hud.wheelie', { t: (v / 10).toFixed(1), m: (1 + .1 * Math.floor(v / 10)).toFixed(1) }); } else e.style.opacity = 0; });
    if (sc.t > 0) {
      sc.t -= dt; sc.shown += (sc.total - sc.shown) * Math.min(1, dt * 9); if (Math.abs(sc.total - sc.shown) < 1) sc.shown = sc.total;
      put(sc.p, 'scp', Math.round(sc.shown), (e, v) => e.textContent = UI.fmt(v));
      if (sc.t <= 0) sc.el.classList.remove('on');
    }
    if (GAME.settings.showFps) { fpsT += dt; if (fpsT > .5) { fpsT = 0; E.fps.textContent = (window.QA_FPS || 0) + ' FPS'; } E.fps.style.display = 'block'; } else E.fps.style.display = 'none';
  }, 70);
  /* contextual touch buttons (clean screen): wheelie when moving or airborne, no-hands / one-hand only in the air */
  const ctx = { w: $('kw'), nh: $('knh'), oh: $('koh') }, cs = { w: -1, nh: -1, oh: -1 };
  function ctxUpdate() {
    const air = !!S.air, want = { w: air || S.v > 1.2 || k.w ? 1 : 0, nh: air || k.nh ? 1 : 0, oh: air || k.oh ? 1 : 0 };
    for (const n in ctx) if (want[n] !== cs[n]) { cs[n] = want[n]; ctx[n].classList.toggle('away', !want[n]); }
    const mm = GAME.settings.minimap !== false; if (cs.mm !== mm) { cs.mm = mm; $('M').style.display = mm ? '' : 'none'; }
  }
  GAME.hook('frame', ctxUpdate, 71); UI.ctx = ctxUpdate; ctxUpdate();
  GAME.on('settings', () => { mdSet(); ctxUpdate(); });
  GAME.on('ui:mode', mdSet);
})();
