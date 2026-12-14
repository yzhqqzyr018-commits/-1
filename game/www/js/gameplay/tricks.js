/* Trick detection layer (tailwhip, barspin, flips, spins, superman, hands, grinds, manuals, combos-in-air).
   OWNER: W1 Gameplay Developer.  Physics (physics.js) integrates S.spin / S.pit and calls TRICKS every step.
   Contract:
     TRICKS.ids     fixed trick id list (W11 animates exactly these ids, W6 scores them):
                    'spin' 'backflip' 'frontflip' 'tailwhip' 'barspin' 'superman' 'nohander' 'onehander'
                    'wheelie' 'manual' 'nosemanual' 'grind' 'boardslide'
     TRICKS.active  null on the ground (and while nothing special happens), else the trick being performed right now:
                    {id, t: seconds since start, dur: seconds for one full rotation (0 = held pose), dir: +1|-1,
                     count: completed rotations so far, p: progress in rotations (float), air: bool}
                    Updated every physics step. When several run at once the most "visible" one is active:
                    superman > tailwhip/barspin (latest) > backflip/frontflip > spin > nohander/onehander.
                    TRICKS.all = ids running right now (for layered animation).
                    Spin: dur = seconds for 360 degrees, count = completed 360s (a 180 has p = 0.5).
     events  'trick:start' {id, dir}
             'trick'       {id, name, count, air, clean, deg?, time?}   each completed trick element
                           (air tricks: on landing; manual / nosemanual / grind / boardslide: when they end).
                           NOTE: a plain wheelie is NOT repeated as 'trick' — it keeps its v2.9 'wheelie' {time} event.
                           'land' keeps spin/flips (v2.9 payload) for backward compatibility, so a scorer must use EITHER
                           'land' (spin/flips) OR 'trick' for spin/backflip/frontflip, never both.
             'trick:fail'  {id}                            bailed mid-trick (one per trick that was in progress)
             'combo:end'   {tricks:[ids], clean, fail?}    on landing / bail
     Input (k.* keys; keyboard in brackets) and mapping — also in docs/studio/CONTROLS.md:
       AIR   LEFT/RIGHT            spin 180/360/540...        BRAKE (S)              backflip
             BRAKE + WHEELIE (S+Q) frontflip                  TRICK (F/X) tap        tailwhip (board spins 360 under the rider)
             TRICK while THROTTLE held at the press   barspin (bars spin 360)
             TRICK again while the whip is running    double / triple (max 3 rotations)
             TRICK + NO-HANDS       superman (hold; release >= 0.2 s before landing)
             NO-HANDS / ONE-HAND    nohander / onehander (hold >= 0.4 s, release before landing)
       GROUND WHEELIE (Q) with throttle = wheelie boost; WHEELIE alone at low speed (< 32 km/h) = manual;
             BRAKE + WHEELIE = nose manual; hold >= 0.9 s to score. Rails: see grinds in physics.js.
     Rules: rotations need real time (dur: tailwhip 0.5 s, barspin 0.42 s, spin 0.9 s/360, flip 0.77 s). A trick that cannot
     finish before touch-down is not started. Landing within 15 % of a completed rotation finishes it; landing in the middle
     of a rotation, or still in superman, is a bail ('trick:fail' then 'crash'). */
window.TRICKS = (function () {
  const T = { ids: ['spin', 'backflip', 'frontflip', 'tailwhip', 'barspin', 'superman', 'nohander', 'onehander',
    'wheelie', 'manual', 'nosemanual', 'grind', 'boardslide'], active: null, list: [], all: [] };
  const NAME = { spin: 'Spin', backflip: 'Backflip', frontflip: 'Frontflip', tailwhip: 'Tailwhip', barspin: 'Barspin', superman: 'Superman',
    nohander: 'No-hander', onehander: 'One-hander', wheelie: 'Wheelie', manual: 'Manual', nosemanual: 'Nose Manual', grind: 'Grind', boardslide: 'Boardslide' };
  const act = { id: '', t: 0, dur: 0, dir: 1, count: 0, p: 0, air: false };
  const DUR = { tailwhip: .5, barspin: .42 };
  function Rot(id) { this.id = id; this.on = false; this.t = 0; this.dir = 1; this.target = 1; this.p = 0; this.cnt = 0; this.dur = DUR[id]; }
  const tw = new Rot('tailwhip'), bs = new Rot('barspin');
  const sup = { on: false, t: 0, done: 0, dir: 1 }, hand = { nh: 0, oh: 0 };
  const fx = { spinT: 0, spinOn: false, flipT: 0, flipOn: false, flipId: '' };
  const started = []; /* ids that had a trick:start in this air phase (for trick:fail / combo:end) */
  let xPrev = false, gMode = '', gT = 0, order = 0, gl = null;
  T.tl = 0;

  const note = id => { if (started.indexOf(id) < 0) started.push(id); };
  function begin(id, dir) { note(id); GAME.emit('trick:start', { id, dir }); }

  /* predicted time until touch-down (s), flat-ground estimate */
  function tLand() { const g = PHYS.landY ? PHYS.landY() : H(S.x, S.z), a = S.y - g; if (a <= 0) return 0; return (S.vy + Math.sqrt(Math.max(0, S.vy * S.vy + 19.6 * a))) / 9.8; }

  function press() {
    const tl = tLand(); T.tl = tl;
    if (k.nh && !sup.on) { if (tl > .55) { sup.on = true; sup.t = 0; sup.dir = 1; sup.order = ++order; begin('superman', 1); } return; }
    const r = k.t ? bs : tw, dir = k.l ? -1 : k.r ? 1 : r.dir;
    if (r.on) { if (r.target < 3 && r.p < r.target - .2 && tl > (r.target + 1 - r.p) * r.dur * .92) r.target++; return; }
    if (tl < r.dur * .92) return;
    r.on = true; r.t = 0; r.p = 0; r.dir = dir; r.target = 1; r.order = ++order; r.cnt = 0; begin(r.id, dir);
  }
  function stepRot(r, dt) {
    if (!r.on) return; r.t += dt; r.p = r.t / r.dur;
    if (r.p >= r.target) { r.cnt += r.target; r.on = false; r.p = 0; r.t = 0; }
  }
  /* 0 = nothing to resolve, 1 = fine (or can be finished/cancelled), 2 = mid-rotation (bail) */
  function rotState(r) { if (!r.on) return 0; const fr = r.p - Math.floor(r.p); if (r.target - r.p <= .15) return 1; if (r.p < .15) return 1; if (fr >= .85 || fr < .15) return 1; return 2; }
  T.midRotation = function () { return rotState(tw) === 2 || rotState(bs) === 2 || sup.on; };

  function setActive(id, t, dur, dir, count, p, air) {
    act.id = id; act.t = t; act.dur = dur; act.dir = dir; act.count = count; act.p = p; act.air = air; T.active = act;
  }
  /* called every airborne physics step after S.spin / S.pit were integrated */
  T.air = function (dt) {
    if (gMode) T.ground(0, '');
    const xd = !!k.x, xp = xd && !xPrev; xPrev = xd;
    if (xp) press();
    stepRot(tw, dt); stepRot(bs, dt);
    if (sup.on) { sup.t += dt; if (!k.x || !k.nh) { sup.on = false; sup.done = sup.t >= .35 ? sup.t : 0; if (sup.t < .35) sup.t = 0; } }
    if (k.nh) hand.nh += dt; if (k.oh && !k.nh) hand.oh += dt;
    const sa = Math.abs(S.spin), pa = Math.abs(S.pit);
    if (!fx.spinOn && sa > .5) { fx.spinOn = true; fx.spinT = 0; begin('spin', S.spin > 0 ? 1 : -1); } if (fx.spinOn) fx.spinT += dt;
    if (!fx.flipOn && pa > .6) { fx.flipOn = true; fx.flipT = 0; fx.flipId = S.pit < 0 ? 'backflip' : 'frontflip'; begin(fx.flipId, S.pit < 0 ? -1 : 1); } if (fx.flipOn) fx.flipT += dt;
    /* active trick selection */
    let all = T.all; all.length = 0;
    if (sup.on) all.push('superman'); if (tw.on) all.push('tailwhip'); if (bs.on) all.push('barspin'); if (fx.flipOn && pa > .6) all.push(fx.flipId);
    if (fx.spinOn && sa > .5) all.push('spin'); if (hand.nh > .12 && k.nh && !sup.on) all.push('nohander'); else if (hand.oh > .12 && k.oh) all.push('onehander');
    if (sup.on) setActive('superman', sup.t, 0, 1, 0, 0, true);
    else if (tw.on || bs.on) { const r = tw.on && (!bs.on || tw.order > bs.order) ? tw : bs; setActive(r.id, r.t, r.dur, r.dir, r.cnt + Math.floor(r.p), r.p, true); }
    else if (fx.flipOn && pa > .6) setActive(fx.flipId, fx.flipT, 2 * PI / (8.2 * (GAME.vehicle.spin || 1)), S.pit < 0 ? -1 : 1, Math.floor(pa / (2 * PI)), pa / (2 * PI), true);
    else if (fx.spinOn && sa > .5) setActive('spin', fx.spinT, 2 * PI / (7 * (GAME.vehicle.spin || 1)), S.spin > 0 ? 1 : -1, Math.floor(sa / (2 * PI)), sa / (2 * PI), true);
    else if (all.length) setActive(all[0], all[0] === 'nohander' ? hand.nh : hand.oh, 0, 1, 0, 0, true);
    else T.active = null;
  };

  function clearAir() {
    tw.on = bs.on = false; tw.cnt = bs.cnt = 0; tw.p = bs.p = 0; sup.on = false; sup.t = 0; sup.done = 0; hand.nh = hand.oh = 0;
    fx.spinOn = fx.flipOn = false; started.length = 0; T.all.length = 0; if (!gMode && !gl) T.active = null;
  }
  const emitTrick = (id, count, clean, extra) => { const e = { id, name: NAME[id], count, air: true, clean }; if (extra) for (const n in extra) e[n] = extra[n]; GAME.emit('trick', e); T.list.push(id); };

  /* touch-down accepted (quality 'perfect'|'clean'|'sloppy'); info {spinN: half turns, flips: signed, hands} */
  T.land = function (q, info) {
    const clean = q !== 'sloppy', tricks = [];
    const fin = r => r.cnt + (r.on && rotState(r) === 1 ? Math.round(r.p) : 0);
    const twc = fin(tw), bsc = fin(bs);
    if (twc) { emitTrick('tailwhip', twc, clean); tricks.push('tailwhip'); }
    if (bsc) { emitTrick('barspin', bsc, clean); tricks.push('barspin'); }
    if (sup.done >= .35) { emitTrick('superman', 1, clean, { time: sup.done }); tricks.push('superman'); }
    else if (hand.nh >= .4) { emitTrick('nohander', 1, clean, { time: hand.nh }); tricks.push('nohander'); }
    else if (hand.oh >= .4) { emitTrick('onehander', 1, clean, { time: hand.oh }); tricks.push('onehander'); }
    const fl = Math.abs(info.flips); if (fl) { const id = info.flips > 0 ? 'backflip' : 'frontflip'; emitTrick(id, fl, clean); tricks.push(id); }
    if (info.spinN) { emitTrick('spin', Math.max(1, Math.round(info.spinN / 2)), clean, { deg: info.spinN * 180 }); tricks.push('spin'); }
    if (tricks.length) GAME.emit('combo:end', { tricks, clean });
    clearAir(); T.list.length = 0;
  };
  /* bail while a trick was in progress / after a bad landing */
  T.fail = function () {
    const ids = started.slice(); for (const id of ids) GAME.emit('trick:fail', { id });
    if (ids.length || gMode || gl) GAME.emit('combo:end', { tricks: [], clean: false, fail: true });
    gMode = ''; gT = 0; gl = null; clearAir(); T.active = null; T.list.length = 0;
  };
  T.reset = function () { gMode = ''; gT = 0; gl = null; xPrev = false; clearAir(); T.active = null; T.list.length = 0; };

  /* ground tricks: mode '' | 'wheelie' | 'manual' | 'nosemanual' */
  T.ground = function (dt, mode) {
    if (started.length || tw.on || bs.on || sup.on || fx.spinOn || fx.flipOn || hand.nh || hand.oh) clearAir();
    xPrev = !!k.x;
    if (mode !== gMode) {
      if ((gMode === 'manual' || gMode === 'nosemanual') && gT >= .9) GAME.emit('trick', { id: gMode, name: NAME[gMode], count: Math.floor(gT), air: false, clean: true, time: gT });
      gMode = mode; gT = 0; if (mode) GAME.emit('trick:start', { id: mode, dir: 1 });
    }
    if (gMode) { gT += dt; setActive(gMode, gT, 0, 1, 0, 0, false); T.all.length = 0; T.all.push(gMode); }
    else if (!gl) { T.active = null; T.all.length = 0; }
  };

  /* grinds / boardslides (events 'grind:*' are emitted by physics) */
  T.grindStart = function (kind, dir) { gMode = ''; gT = 0; clearAir(); gl = kind; setActive(kind, 0, 0, dir, 0, 0, false); T.all.length = 0; T.all.push(kind); GAME.emit('trick:start', { id: kind, dir }); };
  T.grindTick = function (dt) { if (gl) { act.t += dt; } };
  T.grindEnd = function (kind, time, fail) {
    if (fail) { if (time > .3) GAME.emit('trick:fail', { id: kind }); }
    else if (time > .25) GAME.emit('trick', { id: kind, name: NAME[kind], count: Math.floor(time), air: false, clean: true, time });
    gl = null; T.active = null; T.all.length = 0;
  };
  return T;
})();
