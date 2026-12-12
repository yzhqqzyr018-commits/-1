/* In-game HUD: speed, cash, trick popups, ride mode, trick buttons, toasts.
   OWNER: W5 UI/UX Designer.  (Phase-0 split of v2.9 game.js HUD + polish.js reset button/vignette)
   Globals kept: pop(text, ms) — every module uses it for short centre messages. */
function pop(t, ms = 1800) { const e = $('P'); if (!e) return; e.textContent = t; e.style.opacity = 1; clearTimeout(pop.t); pop.t = setTimeout(() => e.style.opacity = 0, ms); }
(function () {
  const md = () => { [...$('md').children].forEach((e, i) => e.classList.toggle('on', i == S.mode)); }; md();
  $('K').onclick = () => { S.mode = (S.mode + 1) % 3; md(); GAME.emit('ui:mode', { mode: S.mode }); };
  $('sw').onclick = () => riderSwitch();
  $('cr').onclick = () => pop(PROG.openCrate().msg);
  $('tn').onclick = () => pop(PROG.buyTuning().msg);
  $('rd').onclick = () => pop(PROG.cycleOwned() + ' equipped');
  { const b = document.createElement('div'); b.className = 'm'; b.id = 'rs'; b.textContent = 'Reset'; b.onclick = () => respawn(); $('T').appendChild(b); }
  {
    const st = document.createElement('style');
    st.textContent = '#VGN{position:fixed;inset:0;pointer-events:none;background:radial-gradient(ellipse at 50% 50%,transparent 58%,rgba(8,14,30,.34) 100%)}#rs{font-size:10px}';
    document.head.appendChild(st);
    const v = document.createElement('div'); v.id = 'VGN'; document.body.insertBefore(v, document.body.children[1] || null);
  }
  GAME.hook('frame', () => {
    $('sp').textContent = Math.round(S.v * 3.6); $('C').textContent = '$' + S.cash;
    const w = $('W'); if (S.whT > .1) { w.style.opacity = 1; w.textContent = 'Wheelie ' + S.whT.toFixed(1) + 's · ' + (1 + .1 * Math.floor(S.whT)).toFixed(1) + 'x Cash'; } else w.style.opacity = 0;
  }, 70);
})();
