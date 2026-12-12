/* Trick scoring + combo system.
   OWNER: W6 Game Modes Developer.
   Contract (window.SCORE): listens to W1 events ('land', 'trick', 'trick:fail', 'combo:end', 'crash', 'wheelie'),
   keeps {total, combo, multiplier}, emits 'score' {points, total, combo, multiplier, label} and
   'reward' {cash, xp, reason} for W7 (progression) to pay out. Only W7 changes cash.
   Phase-0: the v2.9 payouts (spins/flips on landing, wheelies), moved here from physics unchanged. */
window.SCORE = { total: 0, combo: 0, multiplier: 1 };
GAME.on('land', e => {
  const n = Math.round(e.spin / 180), fl = e.flips;
  if (!n && !fl) return;
  const mu = 1 + (e.manual > 1 ? .1 * Math.floor(e.manual) : 0), c = Math.round((n * 10 + fl * 35) * (1 + (e.hands ? .5 : 0)) * mu);
  const l = [fl ? (fl > 1 ? fl + 'x ' : '') + 'Backflip' : '', n ? n * 180 : ''].filter(Boolean).join(' + ');
  pop(l + '! (+$' + c + ')'); SCORE.total += c;
  GAME.emit('reward', { cash: c, reason: 'trick' });
});
GAME.on('wheelie', e => {
  const m = 1 + .1 * Math.floor(e.time), c = Math.round(e.time * 8 * m);
  pop('Wheelie +$' + c); SCORE.total += c;
  GAME.emit('reward', { cash: c, reason: 'wheelie' });
});
