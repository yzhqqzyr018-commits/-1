/* Main menu + game flow (start / resume / back to menu).
   OWNER: W5 UI/UX Designer.
   Contract: GAME.setState('menu'|'play'|'pause'); emits 'game:start' inside the first user gesture (audio unlock),
   'ui:menu', 'ui:resume'. #go = FREE RIDE (QA harness presses it). UI.play() starts/resumes play, UI.showMenu() returns. */
(function () {
  const UI = window.UI, O = $('O'), go = $('go'), lbl = go.querySelector('span'); let playing = false, ready = false;
  const hero = (k, on) => { lbl.dataset.i = k; lbl.textContent = UI.t(k); go.classList.toggle('busy', !!on); };
  GAME.setState('menu');

  /* ---- ride button: shows real loading progress until park + city are ready ---- */
  function readyNow() { return !!(window.parkReady && window.cityReady); }
  function updateGo() {
    if (!ready && readyNow()) { ready = true; go.disabled = false; go.style.removeProperty('--p'); hero(playing ? 'menu.resume' : 'menu.go'); return; }
    if (!ready) { go.disabled = true; delete lbl.dataset.i; lbl.textContent = UI.t('menu.loading') + ' ' + Math.round(UI.loadRatio() * 100) + '%'; go.style.setProperty('--p', (UI.loadRatio() * 100) + '%'); go.classList.add('busy'); }
  }
  updateGo(); const iv = setInterval(() => { updateGo(); if (ready) clearInterval(iv); }, 150);
  setTimeout(() => { if (!ready) { ready = true; go.disabled = false; hero(playing ? 'menu.resume' : 'menu.go'); } }, 60000);   /* failsafe: never lock the player out */

  UI.play = function () {
    const first = !playing;
    if (first) GAME.emit('game:start', {});
    playing = true; O.style.display = 'none'; GAME.setState('play'); hero('menu.resume'); GAME.emit('ui:resume', {});
    /* Director glue: FREE RIDE opens in ESP Summit Park (W2) when it exists */
    if (first && window.teleport && GAME.world && GAME.world.spawns && GAME.world.spawns.summit) { try { teleport('summit'); } catch (e) { console.warn('[menu] summit start', e); } }
  };
  UI.showMenu = function () {
    ['SET', 'SHOP', 'MOD', 'PRF', 'WM', 'RES', 'PAU', 'hp'].forEach(s => UI.isOpen(s) && UI.close(s));
    O.style.display = 'block'; GAME.setState('menu'); hero(ready ? 'menu.resume' : 'menu.go'); refreshChip(); GAME.emit('ui:menu', {});
  };
  go.onclick = () => { if (go.disabled) return; UI.play(); };

  /* ---- profile chip ---- */
  function refreshChip() {
    const P = window.PROG; $('pc').textContent = '$' + UI.fmt(S.cash); if (!P) return;
    $('pl').textContent = P.level; $('pxp').style.width = (P.xpToNext ? Math.min(100, P.xp / P.xpToNext * 100) : 0) + '%';
    const cat = P.catalog(); $('m_shn').textContent = cat.filter(s => s.owned).length + '/' + cat.length;
    try { $('m_mdn').textContent = (window.MODES && MODES.list ? MODES.list().length : 1) + ''; } catch (e) { }
  }
  ['cash', 'xp', 'levelup', 'purchase', 'equip', 'ui:lang'].forEach(e => GAME.on(e, () => { if (O.style.display !== 'none') refreshChip(); }));
  refreshChip();

  /* ---- buttons ---- */
  $('m_md').onclick = () => UI.openModes();
  $('m_pf').onclick = $('tr').onclick = () => UI.openProfile();
  $('m_st').onclick = $('gs').onclick = () => UI.openSettings();
  $('m_hp').onclick = () => UI.openHow();
  $('pchip').onclick = () => UI.openProfile();
  $('lgb').onclick = () => GAME.set('lang', UI.lang() === 'he' ? 'en' : 'he');
  document.querySelector('.ver').textContent = 'v' + GAME.version;
  UI.applyLang(); updateGo();
  GAME.on('ui:lang', updateGo);
})();
