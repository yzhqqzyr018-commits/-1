/* Trick animation layer: one weight per TRICKS.ids entry (cross-fades in/out, no pops), contributions are added to
   the riding pose (rider-anim.js A.pose) and to the scooter parts (ANIM.scooter.barSpin / tailWhip).
   OWNER: W11 AAA Animation Director.
   Input: TRICKS.active = {id, t, dur, dir, count} (W1). Rotating tricks (barspin, tailwhip) follow one full turn per
   `dur` with an ease-in/out per turn; when the trick ends the part settles to the nearest full turn (identical look,
   then wrapped to 0, so there is never a pop). Held tricks (superman, nohander, onehander, wheelie, manual,
   nosemanual, grind, boardslide) simply blend their pose in and out.
   Air rotation of the whole scooter/rider (spin, flips) is done by the physics (S.spin/S.pit); here the rider
   tucks / spots the landing. Never writes S. */
(function () {
  'use strict';
  const A = window.ANIM, SC = A.scooter, P = A.pose, T3 = THREE;
  const clamp = A.clamp, lerp = A.lerp, sm01 = A.smooth01, TAU = Math.PI * 2;
  const IDS = (window.TRICKS && TRICKS.ids) || ['spin', 'backflip', 'frontflip', 'tailwhip', 'barspin', 'superman', 'nohander', 'onehander', 'wheelie', 'manual', 'nosemanual', 'grind', 'boardslide'];
  const W = {}, Sp = {}; IDS.forEach(id => { W[id] = 0; Sp[id] = new A.Spring(0, 3.2, .8); });
  Sp.manualS = new A.Spring(0, 3.2, .8); Sp.noseS = new A.Spring(0, 3.2, .8); Sp.grindS = new A.Spring(0, 3.2, .8);
  A.trickW = W;
  let S_manual = 0, S_nose = 0, S_grind = 0, barA = 0, whipA = 0, barDir = 1, whipDir = 1, phase = 0;
  const sg = s => s === 'L' ? 1 : -1;
  /* ease-in-out over one turn (acceleration to peak speed, deceleration) */
  const turn = p => { const n = Math.floor(p), f = p - n; return n + f * f * (3 - 2 * f); };
  /* QA: force a trick without W1: ANIM.qaTrick = {id, t, dur, dir, count} */
  function active() { return A.qaTrick || (window.TRICKS && TRICKS.active) || null; }
  const isOn = id => { const T = window.TRICKS; if (A.qaTrick) return A.qaTrick.id === id; if (!T) return false; if (T.all && T.all.indexOf(id) >= 0) return true; return !!(T.active && T.active.id === id); };

  function layer(Pp, dt, R) {
    const a = active(), aid = a && a.id;
    for (let i = 0; i < IDS.length; i++) { const id = IDS[i]; W[id] = Sp[id].step(isOn(id) ? 1 : 0, dt); if (W[id] < 0) W[id] = 0; }
    const p = a ? (a.p != null ? a.p : (a.dur > 0 ? a.t / a.dur : 0)) : 0, fr = p - Math.floor(p);
    /* rotating parts */
    if (aid === 'barspin') { barDir = a.dir || 1; barA = a.p != null ? barDir * TAU * a.p : barDir * TAU * turn(p); }
    else if (barA !== 0) { barA = A.wrapPi(barA); barA = A.damp(barA, 0, 7, dt); if (Math.abs(barA) < .002) barA = 0; }
    if (aid === 'tailwhip') { whipDir = a.dir || 1; whipA = a.p != null ? whipDir * TAU * a.p : whipDir * TAU * turn(p); }
    else if (whipA !== 0) { whipA = A.wrapPi(whipA); whipA = A.damp(whipA, 0, 7, dt); if (Math.abs(whipA) < .002) whipA = 0; }
    SC.barSpin = barA; SC.tailWhip = whipA;
    A.handRel.L = A.handRel.R = 0;
    /* physics-driven holds (W1): S.manual / S.nose / S.grind weights without a TRICKS.active entry */
    S_manual = Sp.manualS.step(window.S && S.manual && !S.nose ? 1 : 0, dt); S_nose = Sp.noseS.step(window.S && S.nose ? 1 : 0, dt);
    S_grind = Sp.grindS.step(window.S && S.grind ? 1 : 0, dt);
    let any = S_manual + S_nose + S_grind; for (let i = 0; i < IDS.length; i++) any += W[IDS[i]];
    if (any < .002) return 0;

    const wb = W.barspin, wt = W.tailwhip, ws = W.spin, wbf = W.backflip, wff = W.frontflip, wsu = W.superman, wn = W.nohander, wo = W.onehander,
      ww = W.wheelie, wm = Math.max(W.manual, S_manual), wnm = Math.max(W.nosemanual, S_nose), wg = Math.max(W.grind, S_grind * (window.S && S.gkind === 'boardslide' ? 0 : 1)), wbs = Math.max(W.boardslide, S_grind * (window.S && S.gkind === 'boardslide' ? 1 : 0));
    /* hands: barspin releases mid-turn (let go, bars spin, re-catch), no/one hander, superman */
    const rel = wb * clamp(Math.min(sm01((fr - .08) / .1), sm01((.92 - fr) / .1)), 0, 1);
    A.handRel.L = clamp(Math.max(wn, wsu * .9, rel), 0, 1); A.handRel.R = clamp(Math.max(wn, wo, wsu * .9, rel), 0, 1);
    /* whole-body tuck for flips / tailwhip (legs pulled up off the deck) */
    const tailLift = wt * Math.sin(Math.PI * clamp(fr, 0, 1)), tuck = Math.max(wbf, wff) * .9 + tailLift * .8 + ws * .25;
    const wh = Math.max(ww, wm), nose = wnm;
    for (let i = 0; i < 2; i++) {
      const s = i ? 'R' : 'L', d = sg(s), f = Pp.foot[s];
      f.y += .11 * tuck + .02 * wsu; f.z -= .12 * tuck;
      Pp.knee[s].y += .5 * tuck;
      /* tailwhip: feet hop off, the deck rotates under them */
      f.y += .14 * tailLift;
      /* superman: legs stretched out behind, body flat */
      f.z += wsu * (-.52 + d * .0); f.y += wsu * .32; f.x += d * wsu * .07;
      Pp.footFree[s] = Math.max(Pp.footFree[s], wsu);
      /* grind / boardslide: knees bent, wide balance */
      f.x += d * .03 * (wg + wbs);
    }
    /* superman keeps the pelvis behind the bars with the torso stretched forward */
    Pp.pelvis.z -= .28 * wsu; Pp.pelvis.y += .1 * wsu - .05 * tuck - .1 * (wg + wbs);
    Pp.pelvisPitch += 1.0 * wsu + .25 * tuck + .06 * (wg + wbs);
    A.trickPitch = .3 * wsu + .25 * Math.max(wbf, wff);
    Pp.spinePitch += .25 * wsu + .2 * tuck - .08 * wh;
    /* wheelie / manual: lean back, arms long; nose manual: lean forward over the bars */
    Pp.pelvis.z -= .1 * wh - .09 * nose; Pp.pelvisPitch += -.28 * wh + .32 * nose;
    Pp.spinePitch += -.15 * wh + .2 * nose; Pp.reach = clamp(Pp.reach + .08 * wh - .07 * nose, .6, .97);
    /* spin: arms in, head looks into the spin; boardslide: hips turned sideways to the line of travel */
    Pp.neckYaw += ws * .4 * (a && a.dir || 1);
    Pp.pelvisYaw += wbs * .55 - wg * .15; Pp.spineYaw -= wbs * .3; Pp.chestYaw -= wbs * .3;
    /* barspin: whole upper body leans back a little to let the bars fly */
    Pp.spinePitch -= wb * .12;
    return any;
  }
  A.layers.push(layer);
})();
