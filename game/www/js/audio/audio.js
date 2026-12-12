/* Audio: engine/motor sound, SFX, ambience, music.
   OWNER: W8 Audio & Effects Developer.  (Phase-0: v2.9 sawtooth engine + coin beep)
   Contract (window.AUDIO): AUDIO.init() (call inside a user gesture), AUDIO.play(name, opts),
   AUDIO.setVolume('sfx'|'music', 0..1); listens to GAME events itself (land, crash, coin, jump, race:*, ui:click …).
   Must suspend on document.hidden (Android: app in background). Respects GAME.settings.sfx/music/muted. */
window.AUDIO = (function () {
  let AC = null, os = null, gn = null;
  function init() {
    if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
    try {
      AC = new (window.AudioContext || window.webkitAudioContext); os = AC.createOscillator(); gn = AC.createGain(); os.type = 'sawtooth'; gn.gain.value = 0;
      os.connect(gn).connect(AC.destination); os.start();
    } catch (e) { AC = null; }
  }
  function muted() { return window.muted || GAME.settings.muted; }
  function beep() {
    try {
      if (!AC || muted()) return; const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime; o.type = 'sine';
      o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1500, t + .07); g.gain.setValueAtTime(.07, t); g.gain.exponentialRampToValueAtTime(.001, t + .11);
      o.connect(g).connect(AC.destination); o.start(t); o.stop(t + .12);
    } catch (e) { }
  }
  GAME.on('game:start', init);
  GAME.on('coin', beep);
  document.addEventListener('visibilitychange', () => { if (!AC) return; if (document.hidden) AC.suspend(); else AC.resume(); });
  GAME.hook('frame', () => { if (os) { os.frequency.value = 70 + S.v * 9; gn.gain.value = (S.crash || muted() || document.hidden) ? 0 : .02; } }, 80);
  return { init, play(name) { if (name === 'coin') beep(); }, get ctx() { return AC; } };
})();
