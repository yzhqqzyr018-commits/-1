/* Splash, main menu, pause flow.
   OWNER: W5 UI/UX Designer.  (v2.9 menu.js + failsafes; Phase-0: start emits GAME 'game:start')
   Contract: GAME.setState('menu'|'play'|'pause'); emits 'game:start' inside the first user gesture
   (audio unlock), 'ui:menu', 'ui:resume'. */
(function () {
  const O = $('O'), SP = $('SP'), go = $('go'), tx = $('toast'); let tt;
  function toast(m) { tx.textContent = m; tx.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => tx.style.opacity = 0, 2200); }
  const hud = ['M', 'T', 'J', 'A', 'D', 'S', 'K', 'C', 'W', 'MB', 'RC'].map($);
  function setHud(v) { hud.forEach(e => e && (e.style.visibility = v ? 'visible' : 'hidden')); }
  setHud(false); GAME.setState('menu');
  let done = false; function endSplash() { if (done) return; done = true; SP.style.opacity = 0; setTimeout(() => SP.style.display = 'none', 650); }
  setTimeout(endSplash, 2500); SP.onclick = () => { if (performance.now() > 1200) endSplash(); };
  const lbl = go.firstElementChild, orig = 'FREE RIDE';
  let playing = false;
  if (!window.parkReady || !window.cityReady) { go.disabled = true; lbl.textContent = 'LOADING CITY + PARK…'; const w = setInterval(() => { if (window.parkReady && window.cityReady) { clearInterval(w); go.disabled = false; lbl.textContent = playing ? 'RESUME' : orig; } }, 300); }
  go.onclick = () => {
    if (!playing) GAME.emit('game:start', {});
    O.style.display = 'none'; setHud(true); $('MB').style.display = 'flex'; playing = true; lbl.textContent = 'RESUME';
    GAME.setState('play'); GAME.emit('ui:resume', {});
  };
  $('MB').onclick = () => { O.style.display = 'block'; setHud(false); $('MB').style.display = 'none'; lbl.textContent = 'RESUME'; GAME.setState('menu'); GAME.emit('ui:menu', {}); };
  $('MB').style.display = 'none';
  $('m_cr').onclick = () => toast(PROG.openCrate().msg);
  $('m_tn').onclick = () => toast(PROG.buyTuning().msg);
  $('m_rd').onclick = () => toast(PROG.cycleOwned() + ' equipped');
  $('m_rc').onclick = () => { go.click(); setTimeout(() => window.MODES && MODES.start('city_race'), 250); };
  $('m_hp').onclick = () => $('hp').style.display = 'flex'; $('hpx').onclick = () => $('hp').style.display = 'none';
  $('tr').onclick = () => toast('Cash $' + S.cash + ' · Tuning Lv ' + S.lvl);
  $('gs').onclick = () => { GAME.set('muted', !GAME.settings.muted); toast(GAME.settings.muted ? 'Sound OFF' : 'Sound ON'); };
  /* failsafe: never leave the player locked out if a model fails */
  setTimeout(() => { if (go.disabled) { go.disabled = false; lbl.textContent = 'FREE RIDE'; } }, 60000);
  const ver = document.querySelector('.ver'); if (ver) ver.textContent = 'v' + GAME.version;
})();
