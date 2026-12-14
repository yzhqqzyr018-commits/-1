/* Trick scoring + combo system.
   OWNER: W6 Game Modes Developer.
   Listens to W1 events: 'trick' (one per completed trick element), 'land' (landing quality), 'combo:end' (bank),
   'crash' / 'trick:fail' (lose the pending combo), 'wheelie' {time} (plain wheelie, banked at once).
   Spins/flips are scored from 'trick' ONLY (never from 'land' spin/flips -> no double pay).
   How it works
     * every 'trick' adds points to the PENDING combo (trick base points, variety bonus for different tricks)
     * 'land' remembers the landing quality (perfect x1.5, clean x1.2, sloppy x0.6)
     * 'combo:end' BANKS: pending x variety x landing x current multiplier -> total, emits 'score' + one 'reward'
     * the multiplier (x1..x10) grows by 1 with every banked combo and decays to x1 when its timer (8 s) runs out
     * 'crash' loses the pending points and resets the multiplier
     * ground tricks (wheelie, manual, nose manual, grind, boardslide) bank immediately
   API  SCORE.total (points since reset), SCORE.pending, SCORE.multiplier, SCORE.mTime, SCORE.bestCombo,
        SCORE.session (points banked since the last SCORE.reset()), SCORE.reset(), SCORE.cashFor(points)
   Events  'score' {points, total, combo, multiplier, label, banked, pending, quality, tricks, cash}
           'reward' {cash, xp, reason:'trick'} (W7 pays; exactly once per banked combo) */
window.SCORE = (function () {
  /* base points per trick element. 100 pts = $10 (v2.9: 180 spin $10, backflip $35) */
  const PTS = { spin360: 200, backflip: 350, frontflip: 400, tailwhip: 300, barspin: 300, superman: 450, nohander: 250, onehander: 150 };
  const PER_S = { wheelie: 80, manual: 70, nosemanual: 80, grind: 120, boardslide: 150 };
  const NAMES = { spin: 'Spin', backflip: 'Backflip', frontflip: 'Frontflip', tailwhip: 'Tailwhip', barspin: 'Barspin', superman: 'Superman',
    nohander: 'No-hander', onehander: 'One-hander', wheelie: 'Wheelie', manual: 'Manual', nosemanual: 'Nose Manual', grind: 'Grind', boardslide: 'Boardslide' };
  const LAND = { perfect: 1.5, clean: 1.2, sloppy: .6 };
  const MULT_TIME = 8, MAX_MULT = 10, CASH_CAP = 300, CASH_PER_PT = .1, XP_PER_PT = .035;
  const SC = { total: 0, session: 0, pending: 0, multiplier: 1, mTime: 0, bestCombo: 0, bestBank: 0, lastQuality: 'clean', lastLabel: '' };
  const P = { pts: 0, ids: [], labels: [] };      /* pending combo */
  let landQ = '', landAt = -9, lastIds = '', lastBankT = 0;
  SC.cashFor = pts => Math.min(CASH_CAP, Math.round(pts * CASH_PER_PT));
  const num = (v, d) => (typeof v === 'number' && isFinite(v)) ? v : (d || 0);
  const emit = (o) => { o.total = SC.total; o.multiplier = SC.multiplier; o.combo = Math.round(P.pts); o.pending = Math.round(P.pts); GAME.emit('score', o); };

  function trickPts(e) {
    const id = e.id, c = Math.max(1, num(e.count, 1)), t = num(e.time, 0);
    if (id === 'spin') return PTS.spin360 * (num(e.deg, c * 360) / 360);
    if (PER_S[id]) return PER_S[id] * Math.max(.5, t || c);
    return (PTS[id] || 100) * c;
  }
  function label(e) { const c = num(e.count, 1); return (id => id === 'spin' ? (num(e.deg, 360)) + ' Spin' : (c > 1 && !PER_S[id] ? c + 'x ' : '') + (NAMES[id] || id))(e.id); }
  function resetPending() { P.pts = 0; P.ids.length = 0; P.labels.length = 0; SC.pending = 0; }

  function bank(reason, quality, ground) {
    if (P.pts <= 0) { resetPending(); return 0; }
    const distinct = P.ids.length, variety = 1 + .25 * Math.min(4, distinct - 1);
    const key = P.ids.slice().sort().join(',');
    const stale = key === lastIds && performance.now() - lastBankT < 12000 ? .75 : 1;   /* repeating the very same combo pays less */
    const q = ground ? 1 : (LAND[quality] || 1.2), m = SC.multiplier;
    const pts = Math.round(P.pts * variety * q * stale * m);
    SC.total += pts; SC.session += pts; if (pts > SC.bestBank) SC.bestBank = pts;
    const combo = Math.round(P.pts), tricks = P.ids.slice(), lab = P.labels.slice(-3).join(' + ');
    const cash = SC.cashFor(pts), xp = Math.round(pts * XP_PER_PT);
    lastIds = key; lastBankT = performance.now();
    SC.mTime = MULT_TIME; SC.multiplier = Math.min(MAX_MULT, m + 1); if (SC.multiplier > SC.bestCombo) SC.bestCombo = SC.multiplier;
    SC.lastQuality = quality || 'clean'; SC.lastLabel = lab;
    resetPending();
    emit({ points: pts, label: lab, banked: true, quality: ground ? 'ground' : quality, tricks, cash, mult: m, variety, reason });
    if (cash > 0) GAME.emit('reward', { cash, xp, reason: 'trick' });
    if (window.pop) pop((lab || 'Trick') + '  +' + pts + (m > 1 ? '  x' + m : '') + (cash ? '  ($' + cash + ')' : ''), 1500);
    return pts;
  }
  function add(e, ground) {
    const p = trickPts(e); if (!(p > 0)) return;
    P.pts += p; if (P.ids.indexOf(e.id) < 0) P.ids.push(e.id); P.labels.push(label(e)); SC.pending = Math.round(P.pts);
    emit({ points: Math.round(p), label: label(e), banked: false, trick: e.id });
    if (ground) bank('ground', 'clean', true);
  }
  GAME.on('trick', e => {
    if (!e || !e.id) return;
    if (e.air === false) { /* ground trick, ends -> bank at once */ add(e, true); return; }
    add(e, false);
  });
  GAME.on('wheelie', e => { const t = num(e && e.time); if (t < .4) return; add({ id: 'wheelie', time: t, count: Math.floor(t), air: false, clean: true }, true); });
  GAME.on('land', e => {
    /* legacy v2.9 payload (no 'quality'): the emitter will not send 'trick' events, so score spin/flips from 'land' itself */
    if (e && e.quality === undefined && (e.spin || e.flips)) {
      const n = Math.round((e.spin || 0) / 180);
      if (n) add({ id: 'spin', count: Math.max(1, Math.round(n / 2)), deg: n * 180, clean: e.clean !== false }, false);
      if (e.flips) add({ id: e.front ? 'frontflip' : 'backflip', count: e.flips, clean: e.clean !== false }, false);
      bank('combo', e.clean === false ? 'sloppy' : 'clean', false); return;
    }
    landQ = (e && e.quality) || (e && e.clean === false ? 'sloppy' : 'clean'); landAt = performance.now(); });
  GAME.on('combo:end', e => {
    if (!e) return;
    if (e.fail || e.clean === false && !P.pts) { lose('fail'); return; }
    const q = performance.now() - landAt < 400 ? landQ : 'clean';
    bank('combo', q, false);
  });
  function lose(why) {
    const had = P.pts > 0 || SC.multiplier > 1;
    resetPending(); if (SC.multiplier > 1) { SC.multiplier = 1; SC.mTime = 0; }
    if (had) { emit({ points: 0, label: 'BAIL', banked: false, lost: true, reason: why }); }
  }
  GAME.on('crash', () => lose('crash'));
  GAME.on('trick:fail', () => { P.pts = 0; P.ids.length = 0; P.labels.length = 0; SC.pending = 0; });
  GAME.on('respawn', () => { resetPending(); });
  GAME.hook('step', dt => {
    if (SC.mTime > 0) { SC.mTime -= dt; if (SC.mTime <= 0) { SC.mTime = 0; if (SC.multiplier > 1) { SC.multiplier = 1; emit({ points: 0, label: 'combo timeout', banked: false, timeout: true }); } } }
  }, 30);
  SC.reset = function () { SC.total = 0; SC.session = 0; SC.multiplier = 1; SC.mTime = 0; resetPending(); lastIds = ''; };
  return SC;
})();
