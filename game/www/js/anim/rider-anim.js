/* Rider animation: riding stance with IK-planted feet and IK hands on the grips, lean into turns, accel/brake
   posture, jump (pop -> tuck -> extend), landing absorption proportional to impact, wheelie/manual balance,
   no-hands/one-hand release, stance switch (step-over), idle foot-down at a stop, head stabilisation; crash/
   get-up (rider-crash.js) and tricks (stunts-anim.js) are blended in through ANIM.layers.
   OWNER: W11 AAA Animation Director.
   Reads: S (W1), k (W5), ANIM.scooter.anchorsB (scooter-anim.js), ANIM.rig (rider-rig.js), TRICKS.active (W1).
   Never writes S. Frame hook order 20 (after the scooter rig at 10, before the camera at 40).
   Blend tree: every input becomes a smoothed parameter (ANIM.params, spring-damped) and every pose layer has
   a weight; the final pose = base stance + weighted additive layers, solved with IK on the real anchors.
   Globals kept: riderSwitch() (HUD 'SWITCH LEG' button), animRider() (legacy procedural rider). */
const BAR = [V(.285, 1.21, .4), V(-.285, 1.21, .4)], UP = [V(.32, 2.05, -.12), V(-.32, 2.05, -.12)], POL = [V(1, -.25, -.5), V(-1, -.25, -.5)];
let sw = 1, swA = 1, aU = [0, 0];
function riderSwitch() { sw *= -1; GAME.emit('rider:switch', { stance: sw }); if (window.ANIM && ANIM.onSwitch) ANIM.onSwitch(sw); }
/* legacy procedural rider (visible only if rider.glb fails to load) */
function animRider(dt, nh, oh) {
  swA += (sw - swA) * Math.min(1, dt * 8); const kk = Math.min(1, dt * 9); aU[0] += ((nh ? 1 : 0) - aU[0]) * kk; aU[1] += ((oh ? 1 : 0) - aU[1]) * kk;
  if (!legacyRider.visible) return;
  const zf = .15, zr = -.22, f = (swA + 1) / 2, zs = [zr + (zf - zr) * f, zf + (zr - zf) * f];
  for (let i = 0; i < 2; i++) {
    const fx = i ? -.03 : .03; pose(legs[i], HP[i], V(fx, .35, zs[i]), .47, .46, V(0, 0, 1)); shoes[i].position.set(fx, .285, zs[i] + .03);
    const h = pose(arms[i], SH[i], BAR[i].clone().lerp(UP[i], aU[i]), .31, .29, POL[i]); hands[i].position.copy(h);
  }
}
animRider(0, false, false);

(function () {
  'use strict';
  const A = window.ANIM, T3 = THREE, SC = A.scooter;
  const clamp = A.clamp, lerp = A.lerp, damp = A.damp, sm01 = A.smooth01;
  const SIDES = ['L', 'R'];
  const sgn = s => s === 'L' ? 1 : -1;
  A.layers = A.layers || [];          // additive pose layers registered by stunts / crash modules: fn(P, dt) -> weight
  A.handRel = { L: 0, R: 0 };         // hands released by a trick (set by stunts-anim.js, 0..1)
  A.trickPitch = 0;                   // extra torso pitch from tricks
  A.debugPose = null;                 // QA: fn(P) to force parameters

  /* ---- pose parameter block (everything the solver needs), filled every frame ---- */
  const P = A.pose = {
    root: new T3.Vector3(), rootQ: new T3.Quaternion(), rootW: 0,    // whole-body offset (crash), weight 0 = attached to the deck
    pelvis: new T3.Vector3(), pelvisYaw: 0, pelvisPitch: 0, pelvisRoll: 0,
    spinePitch: 0, spineRoll: 0, spineYaw: 0, chestPitch: 0, chestRoll: 0, chestYaw: 0,
    neckPitch: 0, neckYaw: 0, neckRoll: 0,
    foot: { L: new T3.Vector3(), R: new T3.Vector3() }, footYaw: { L: 0, R: 0 }, footPitch: { L: 0, R: 0 }, footRoll: { L: 0, R: 0 },
    footFree: { L: 0, R: 0 },                                        // 0 = planted (IK to target), 1 = free pose
    knee: { L: new T3.Vector3(0, 0, 1), R: new T3.Vector3(0, 0, 1) },
    hand: { L: new T3.Vector3(), R: new T3.Vector3() }, handDir: { L: new T3.Vector3(0, -.3, 1), R: new T3.Vector3(0, -.3, 1) },
    palm: { L: new T3.Vector3(0, -1, .2), R: new T3.Vector3(0, -1, .2) }, elbow: { L: new T3.Vector3(.5, -.3, -.8), R: new T3.Vector3(-.5, -.3, -.8) },
    reach: .9, torsoLean: 0, toes: { L: 0, R: 0 }
  };
  const prm = A.params;
  /* springs for every blend parameter (no pops) */
  const sp = {
    crouch: new A.Spring(0, 2.4, .55),       // m, landing absorption is a kick on this spring (bounces back)
    fwd: new A.Spring(0, 1.6, .9),           // pelvis fore/aft (m)
    lat: new A.Spring(0, 1.8, .85),          // pelvis lateral shift (m)
    lean: new A.Spring(0, 2.2, .8),          // upper-body roll into turns (rad)
    reach: new A.Spring(.9, 2.5, 1),         // arm extension ratio target
    tuck: new A.Spring(0, 3.2, .75),         // air tuck 0..1
    look: new A.Spring(0, 1.4, .9),          // head yaw (rad)
    wheelie: new A.Spring(0, 2.6, .8),       // wheelie / manual balance 0..1
    footDown: new A.Spring(0, 2.2, 1),       // idle: rear foot on the ground 0..1
    torso: new A.Spring(.25, 2.8, 1),        // solved torso pitch (rad)
    bob: new A.Spring(0, 3.5, .5)            // vertical bob from road / suspension
  };
  const handFree = { L: new A.Spring(0, 3, 1), R: new A.Spring(0, 3, 1) };
  const dwnO = { s: 'L', h2: .4 };
  let airT = 0, wasAir = false, landT = 9, landImp = 0, stillT = 0, swPhase = 1, swFrom = 1, swTo = 1, time = 0, lastJumpT = 9;

  /* ---- rest data + IK chains, built when the rig is ready ---- */
  let R = null;
  function build() {
    const rig = A.rig; if (!rig || !rig.ready) return false;
    const P0 = rig.rest, bones = rig.bones, rl = rig.restLocal;
    const ch = {};
    for (const s of SIDES) {
      const hip = P0['Hip.' + s], knee = P0['Knee.' + s], ank = P0['Ankle.' + s], ball = P0['Foot.' + s];
      ch['leg' + s] = A.makeChain(knee.clone().sub(hip), ank.clone().sub(knee), new T3.Vector3(0, 0, 1), hip.distanceTo(knee), knee.distanceTo(ank));
      const sh = P0['Shoulder.' + s], el = P0['Elbow.' + s], wr = P0['Wrist.' + s];
      const axis = wr.clone().sub(sh).normalize(), mid = sh.clone().add(wr).multiplyScalar(.5);
      const bend = el.clone().sub(mid); bend.addScaledVector(axis, -bend.dot(axis));
      if (bend.lengthSq() < 1e-6) bend.set(sgn(s) * .3, -.3, -1);
      ch['arm' + s] = A.makeChain(el.clone().sub(sh), wr.clone().sub(el), bend.normalize(), sh.distanceTo(el), el.distanceTo(wr));
      /* foot: sole centre under the shoe, ankle offset from it; rest toe direction (yaw) */
      const sole = new T3.Vector3((ank.x + ball.x) / 2, 0, (ank.z + ball.z) / 2 + .01);
      ch['sole' + s] = ank.clone().sub(sole);
      ch['toeYaw' + s] = Math.atan2(ball.x - ank.x, ball.z - ank.z);
      /* hand: rest frame (wrist -> fingers, palm facing the thigh) */
      const tip = rig.handTip && rig.handTip[s] ? rig.handTip[s] : wr.clone().add(new T3.Vector3(sgn(s) * .07, -.17, .06));
      const hd = tip.clone().sub(wr).normalize(), palm = new T3.Vector3(-sgn(s), 0, 0);
      const q = new T3.Quaternion(); A.frameQuat(q, hd, palm); ch['hand0' + s] = q.invert();
      ch['handLen' + s] = tip.distanceTo(wr);
    }
    R = { rig, P0, bones, rl, ch, Q: {}, Pm: {}, hipH: P0['Hip.L'].y, shoulderH: P0['Shoulder.L'].y };
    for (const n in bones) { R.Q[n] = new T3.Quaternion(); R.Pm[n] = new T3.Vector3(); }
    return true;
  }

  /* ---- temporaries ---- */
  const tv = []; for (let i = 0; i < 16; i++) tv.push(new T3.Vector3());
  const tq = []; for (let i = 0; i < 10; i++) tq.push(new T3.Quaternion());
  const UPV = new T3.Vector3(0, 1, 0), FWD = new T3.Vector3(0, 0, 1);

  /* FK helper: model-space rotation/position of a bone from its parent's and a local rotation */
  function fk(name, parent, qLocal) {
    const Q = R.Q, Pm = R.Pm;
    Q[name].copy(Q[parent]).multiply(qLocal);
    Pm[name].copy(R.rl[name]).applyQuaternion(Q[parent]).add(Pm[parent]);
  }
  function jointPos(name, parent, out) { return out.copy(R.rl[name]).applyQuaternion(R.Q[parent]).add(R.Pm[parent]); }

  /* ---------- 1. parameters from the game state (with fallbacks for fields W1 adds later) ---------- */
  function updateParams(dt) {
    const v = S.v || 0, air = !!S.air, crash = S.crash > 0;
    const st = S.st || 0, lean = S.lean || 0;
    const acc = SC.acc || 0;
    const thr = S.acc != null ? +S.acc : ((k.t || k.w) ? 1 : 0), brk = S.brk != null ? +S.brk : (k.b ? 1 : 0);
    prm.speed = v; prm.speed01 = clamp(v / 16, 0, 1); prm.steer = st; prm.leanPhys = lean;
    prm.accel = damp(prm.accel || 0, air ? 0 : clamp(thr * (1 - prm.speed01 * .5) + Math.max(0, acc) / 8, 0, 1), 4, dt);
    prm.brake = damp(prm.brake || 0, air ? 0 : clamp(brk * Math.min(1, v / 3) + Math.max(0, -acc - 2) / 12, 0, 1), 6, dt);
    prm.air = damp(prm.air || 0, air ? 1 : 0, air ? 8 : 12, dt);
    prm.crash = crash ? 1 : 0;
    /* air timeline: takeoff pop -> tuck -> pre-landing extension */
    if (air) {
      if (!wasAir) { airT = 0; }
      airT += dt;
      const h = S.y - (typeof H === 'function' ? (H(S.x, S.z) || 0) : 0), vy = S.vy || 0;
      const tLand = vy < 0 ? h / Math.max(.5, -vy) : 9;
      const pop = airT < .12 ? 1 - airT / .12 : 0;
      prm.tuckT = clamp((airT - .08) / .25, 0, 1) * clamp(tLand / .28, 0, 1);
      prm.pop = pop;
    } else {
      if (wasAir) { landT = 0; landImp = Math.max(landImp, 0); }
      prm.tuckT = 0; prm.pop = 0;
    }
    wasAir = air; landT += dt; lastJumpT += dt;
    prm.wheelie = clamp((S.wh || 0) / .5, 0, 1);
    /* idle: standing still for a while -> rear foot down on the ground */
    stillT = (!air && !crash && v < .25 && !(k.t || k.w)) ? stillT + dt : 0;
    prm.footDown = stillT > 1.2 ? 1 : 0;
    /* hands */
    const nh = !!k.nh, oh = !!(k.oh || k.nh);
    prm.handL = nh ? 1 : A.handRel.L; prm.handR = oh ? 1 : A.handRel.R;
    if (S.manual != null && S.manual) prm.wheelie = Math.max(prm.wheelie, clamp(+S.manual, 0, 1));
  }

  /* landing: absorption proportional to the impact (W1 'land' payload, fallback S.vy before landing) */
  GAME.on('land', e => {
    const imp = Math.max(0, +(e && e.impact) || 0);
    sp.crouch.kick(-Math.min(1.35, .22 + imp * .095));
    sp.torso.kick(Math.min(1.2, .15 + imp * .06));
    landT = 0; landImp = imp;
  });
  GAME.on('jump', () => { sp.crouch.kick(.5); lastJumpT = 0; });
  GAME.on('takeoff', () => { sp.crouch.kick(.25); });

  /* stance switch: the rear foot steps past the front one (0.55 s), the pelvis turns through */
  A.onSwitch = function (to) { swFrom = swA; swTo = to; swPhase = 0; };

  /* ---------- 2. riding pose (B space; root = identity) ---------- */
  function ridePose(dt) {
    const an = SC.anchorsB, deckY = (an.footF.y + an.footR.y) / 2;
    /* stance blend (switch transition) */
    if (swPhase < 1) { swPhase = Math.min(1, swPhase + dt / .55); swA = lerp(swFrom, swTo, sm01(swPhase)); } else swA = sw;
    const stanceL = (swA + 1) / 2;                 // 1 = left foot forward (regular), 0 = goofy
    const swLift = swPhase < 1 ? Math.sin(Math.PI * swPhase) : 0;
    /* deck positions of the feet: front foot near footF, rear near footR */
    const fZ = an.footF.z, rZ = an.footR.z;
    for (const s of SIDES) {
      const fr = s === 'L' ? stanceL : 1 - stanceL;            // 1 = this foot is the front foot
      const f = P.foot[s];
      f.set(sgn(s) * .045 * (1 - Math.abs(fr - .5) * 1.2), lerp(an.footR.y, an.footF.y, fr), lerp(rZ, fZ, fr));
      /* front foot points ahead (slight toe-out), rear foot turned out ~28 deg */
      const yawOut = lerp(.5, .08, fr);
      P.footYaw[s] = sgn(s) * yawOut - R.ch['toeYaw' + s];
      /* step-over lift during a stance switch: the foot moving forward lifts and passes outside */
      const moving = s === 'L' ? (swTo > swFrom) : (swTo < swFrom);
      if (swLift > 0 && moving) { f.y += .13 * swLift; f.x += sgn(s) * .09 * swLift; }
      P.footPitch[s] = 0; P.footRoll[s] = 0; P.footFree[s] = 0; P.toes[s] = 0;
      P.knee[s].set(sgn(s) * .22, 0, 1).normalize();
    }
    /* idle foot-down: the rear foot steps onto the ground beside the deck */
    const fd = sp.footDown.step(prm.footDown, dt);
    if (fd > .001) {
      const rs = stanceL > .5 ? 'R' : 'L', f = P.foot[rs];
      const gx = sgn(rs) * .34, gz = rZ + .05, gy = 0;   // ground in B space is y = 0
      const lift = Math.sin(Math.PI * clamp(fd, 0, 1)) * .1;
      f.set(lerp(f.x, gx, fd), lerp(f.y, gy, fd) + lift, lerp(f.z, gz, fd));
      P.footYaw[rs] = lerp(P.footYaw[rs], sgn(rs) * .2 - R.ch['toeYaw' + rs], fd);
    }
    /* pelvis: above the feet, shifted by accel/brake/turns; height from leg reach (soft knees) */
    const a = prm.accel, b = prm.brake, spd = prm.speed01;
    const fwdT = .02 * a - .07 * b - .05 * sp.wheelie.x + (fd > 0 ? -.02 * fd : 0);
    const fwd = sp.fwd.step(fwdT, dt);
    const latT = -prm.steer * .045 * Math.min(1, prm.speed / 4) + (fd > 0 ? (stanceL > .5 ? -1 : 1) * .07 * fd : 0);
    const lat = sp.lat.step(latT, dt);
    const midZ = lerp(rZ, fZ, .5);
    P.pelvis.set(lat, 0, midZ + fwd);
    /* height: highest pelvis that keeps both legs at <= 93% extension, minus crouch */
    let hy = 9, dwn = null;
    const downS = fd > .5 ? (stanceL > .5 ? 'R' : 'L') : null;
    for (const s of SIDES) {
      const hipOff = tv[0].set(sgn(s) * .12, 0, 0);
      const ank = tv[1].copy(R.ch['sole' + s]).applyAxisAngle(UPV, P.footYaw[s]).add(P.foot[s]);
      const Lr = (R.ch['leg' + s].l1 + R.ch['leg' + s].l2) * .965;
      const dx = P.pelvis.x + hipOff.x - ank.x, dz = P.pelvis.z - ank.z;
      const h2 = Lr * Lr - dx * dx - dz * dz;
      if (s === downS) { dwn = dwnO; dwnO.s = s; dwnO.h2 = h2; continue; }      // the foot on the ground must not pull the pelvis down
      hy = Math.min(hy, ank.y + Math.sqrt(Math.max(.04, h2)) + (R.P0.Hips.y - R.hipH));
      (A.dbgL || (A.dbgL = {}))[s] = { ay: ank.y, az: ank.z, dx, dz, h2, px: P.pelvis.x, pz: P.pelvis.z };
    }
    /* crouch: speed tuck, braking, air tuck, landing spring, wheelie squat */
    const tuck = sp.tuck.step(prm.air > .5 ? prm.tuckT : 0, dt);
    const crouchT = -(.025 + .06 * (+S.susp || 0) + .05 * spd + .04 * b + .03 * a + .17 * tuck + .06 * sp.wheelie.x) + .04 * prm.pop;
    const crouch = sp.crouch.step(crouchT, dt);
    const bob = sp.bob.step(-(SC.comp || 0) * .6, dt);
    P.pelvis.y = hy + Math.min(.04, crouch) + bob;
    /* the idle foot-down leg only goes as low as it can reach from the (upright) pelvis: no crouch, the toe just touches */
    if (dwn) { const f = P.foot[dwn.s], solY = R.ch['sole' + dwn.s].y, lowest = P.pelvis.y - (R.P0.Hips.y - R.hipH) - Math.sqrt(Math.max(.04, dwn.h2)) - solY; f.y = Math.max(f.y, lowest + .02); }
    A.dbgHy = { hy, crouch, bob, tuck, hipOff: R.P0.Hips.y - R.hipH, Lr: (R.ch.legL.l1 + R.ch.legL.l2) };
    /* pelvis orientation: stance yaw, forward tilt, roll with the lean */
    const leanB = sp.lean.step(prm.steer * Math.min(1, prm.speed / 5) * .16 + (prm.leanPhys || 0) * .25, dt);
    P.pelvisYaw = -.26 * swA * (1 - .5 * tuck);
    P.pelvisPitch = .22 + .18 * spd + .12 * a + .25 * tuck - .1 * b + .12 * sp.wheelie.x;
    P.pelvisRoll = leanB * .35;
    P.spineYaw = .1 * swA; P.chestYaw = .1 * swA;
    P.spineRoll = leanB * .45; P.chestRoll = leanB * .3;
    /* hands on the grips: palm on top, fingers forward-down; released hands go out for balance */
    for (const s of SIDES) {
      const g = s === 'L' ? an.gripL : an.gripR;
      const hd = P.handDir[s].set(sgn(s) * .12, -.55, 1).normalize();
      const pm = P.palm[s].set(sgn(s) * .1, -1, -.15).normalize();
      P.hand[s].copy(g).addScaledVector(hd, -R.ch['handLen' + s] * .38).addScaledVector(pm, -.03);
      P.elbow[s].set(sgn(s) * .75, -.25, -.6).normalize();
      const fr = handFree[s].step(s === 'L' ? prm.handL : prm.handR, dt);
      if (fr > .001) {
        const free = tv[2].set(sgn(s) * .62, 1.5 + deckY + .1 * Math.sin(time * 2.1 + (s === 'L' ? 0 : 1.3)), -.05);
        P.hand[s].lerp(free, fr);
        P.handDir[s].lerp(tv[3].set(sgn(s), -.2, .3).normalize(), fr).normalize();
        P.palm[s].lerp(tv[4].set(0, -1, 0), fr).normalize();
        P.elbow[s].lerp(tv[5].set(0, -1, -.4).normalize(), fr).normalize();
      }
    }
    /* reach target: arms bend under acceleration / in a tuck, straighten when braking or in a wheelie */
    P.reach = sp.reach.step(clamp(.9 - .07 * a - .08 * tuck + .06 * b + .05 * sp.wheelie.x, .7, .97), dt);
    /* head: look into the turn, slightly down at speed */
    P.neckYaw = sp.look.step(-prm.steer * .35 * Math.min(1, prm.speed / 3 + .3), dt) - .12 * swA;
    P.neckPitch = -.08 + .05 * spd;
    P.neckRoll = -leanB * .5;
  }

  /* ---------- 3. solver: FK torso (reach-solved pitch), IK legs and arms ---------- */
  const qL = new T3.Quaternion(), qA = new T3.Quaternion(), qB = new T3.Quaternion(), qC = new T3.Quaternion();
  const eul = (q, x, y, z) => A.eulerQuat(q, x, y, z);
  function torsoFK(pitch) {
    const Q = R.Q, Pm = R.Pm;
    /* Root */
    Q.Root.copy(P.rootQ); Pm.Root.copy(P.root);
    /* Hips: position is the pelvis target in root space, rotation from yaw/pitch/roll + part of the torso pitch */
    eul(qA, P.pelvisPitch + pitch * .35, P.pelvisYaw, P.pelvisRoll);
    Q.Hips.copy(Q.Root).multiply(qA); Pm.Hips.copy(P.pelvis).applyQuaternion(Q.Root).add(Pm.Root);
    eul(qA, P.spinePitch + pitch * .35, P.spineYaw, P.spineRoll); fk('Spine', 'Hips', qA);
    eul(qA, P.chestPitch + pitch * .3, P.chestYaw, P.chestRoll); fk('Chest', 'Spine', qA);
  }
  function solve() {
    const B_ = R.bones, Q = R.Q, Pm = R.Pm, ch = R.ch;
    /* torso pitch: solve so that the shoulders sit at the requested arm extension from the hand targets */
    let pitch = sp.torso.x;
    const reachW = 1 - Math.max(handFree.L.x, handFree.R.x) * .7;
    for (let it = 0; it < 3; it++) {
      torsoFK(pitch);
      let err = 0;
      for (const s of SIDES) {
        const sh = jointPos('Shoulder.' + s, 'Chest', tv[6]);
        const d = sh.distanceTo(P.hand[s]), want = (ch['arm' + s].l1 + ch['arm' + s].l2) * P.reach;
        err += (d - want) * .5;
      }
      pitch = clamp(pitch + err * 1.6 * reachW, -.35, 1.25);
    }
    const pT = clamp(pitch, -.35, 1.25);
    pitch = sp.torso.step(pT, 1 / 60);   // per-frame smoothing (fixed step keeps the solver stable)
    torsoFK(pitch);
    eul(qA, P.neckPitch - (P.pelvisPitch + pitch) * .55, P.neckYaw, P.neckRoll); fk('Neck', 'Chest', qA);
    qA.identity(); fk('Head', 'Neck', qA);
    /* legs */
    for (const s of SIDES) {
      const hipName = 'Hip.' + s, kneeName = 'Knee.' + s, ankName = 'Ankle.' + s, footName = 'Foot.' + s;
      const hip = jointPos(hipName, 'Hips', tv[7]);
      /* foot orientation (model space): yaw on the deck + pitch/roll */
      eul(qB, P.footPitch[s], P.footYaw[s], P.footRoll[s]); qB.premultiply(P.rootQ);
      const ankT = tv[8].copy(ch['sole' + s]).applyQuaternion(qB).add(tv[9].copy(P.foot[s]).applyQuaternion(P.rootQ).add(P.root));
      const knee = tv[10].copy(P.knee[s]).applyQuaternion(qB);
      A.solve2(ch['leg' + s], hip, ankT, knee, qA, qC, tv[11], .02);
      Q[hipName].copy(qA); Pm[hipName].copy(hip);
      Q[kneeName].copy(qC); Pm[kneeName].copy(tv[11]);
      Q[ankName].copy(qB); Pm[ankName].copy(ankT);
      eul(qA, P.toes[s], 0, 0); Q[footName].copy(qB).multiply(qA);
    }
    /* arms */
    for (const s of SIDES) {
      const shN = 'Shoulder.' + s, elN = 'Elbow.' + s, wrN = 'Wrist.' + s;
      const sh = jointPos(shN, 'Chest', tv[7]);
      /* hand orientation from (finger direction, palm normal), relative to the rest hand frame */
      A.frameQuat(qB, tv[12].copy(P.handDir[s]).applyQuaternion(P.rootQ), tv[13].copy(P.palm[s]).applyQuaternion(P.rootQ)).multiply(ch['hand0' + s]);
      const wrT = tv[8].copy(P.hand[s]).applyQuaternion(P.rootQ).add(P.root);
      const el = tv[10].copy(P.elbow[s]).applyQuaternion(P.rootQ);
      A.solve2(ch['arm' + s], sh, wrT, el, qA, qC, tv[11], .015);
      Q[shN].copy(qA); Pm[shN].copy(sh); Q[elN].copy(qC); Pm[elN].copy(tv[11]);
      Q[wrN].copy(qB);
    }
    /* write local rotations: local = inverse(parent model rot) * model rot */
    const set = (n, parent) => { const b = B_[n]; if (b) A.setModelRot(b, Q[parent], Q[n]); };
    B_.Root.position.copy(P.root); B_.Root.quaternion.copy(P.rootQ);
    B_.Hips.position.copy(P.pelvis); A.setModelRot(B_.Hips, Q.Root, Q.Hips);
    set('Spine', 'Hips'); set('Chest', 'Spine'); set('Neck', 'Chest'); set('Head', 'Neck');
    for (const s of SIDES) {
      set('Hip.' + s, 'Hips'); set('Knee.' + s, 'Hip.' + s); set('Ankle.' + s, 'Knee.' + s); set('Foot.' + s, 'Ankle.' + s);
      set('Shoulder.' + s, 'Chest'); set('Elbow.' + s, 'Shoulder.' + s); set('Wrist.' + s, 'Elbow.' + s);
    }
  }

  /* ---------- 4. QA measurement: world-space hand<->grip and foot<->deck distances ---------- */
  const wv = new T3.Vector3(), wv2 = new T3.Vector3();
  A.measure = function () {
    if (!R || !SC.ready) return null;
    piv.updateMatrixWorld(true);
    const out = {}, an = SC.anchorsB, Bm = B.matrixWorld;
    for (const s of SIDES) {
      /* palm centre ~ wrist + hand direction * 0.38 hand length, measured against the grip anchor */
      const w = R.bones['Wrist.' + s];
      const hd = tv[14].copy(P.handDir[s]).normalize();
      wv.setFromMatrixPosition(w.matrixWorld);
      wv2.copy(s === 'L' ? an.gripL : an.gripR).addScaledVector(hd, -R.ch['handLen' + s] * .38).addScaledVector(P.palm[s], -.03).applyMatrix4(Bm);
      out['hand' + s] = +wv.distanceTo(wv2).toFixed(4);
      /* sole: ankle bone world position vs the planted ankle target on the deck */
      const ab = R.bones['Ankle.' + s];
      wv.setFromMatrixPosition(ab.matrixWorld);
      eul(qB, P.footPitch[s], P.footYaw[s], P.footRoll[s]);
      wv2.copy(R.ch['sole' + s]).applyQuaternion(qB).add(P.foot[s]).applyMatrix4(Bm);
      out['foot' + s] = +wv.distanceTo(wv2).toFixed(4);
      /* sole height above the deck top under it (B space) */
      const solePt = tv[15].set(0, 0, 0).applyMatrix4(tv.m || (tv.m = new T3.Matrix4())); // placeholder (not used)
      out['soleY' + s] = +(P.foot[s].y - (s === 'L' ? an.footF.y : an.footR.y)).toFixed(4);
    }
    out.reach = +P.reach.toFixed(3); out.torso = +sp.torso.x.toFixed(3);
    return out;
  };

  /* ---------- frame ---------- */
  function frame(dt) {
    time += dt;
    animRider(dt, !!k.nh, !!(k.nh || k.oh));          // legacy fallback rider (only visible without the GLB)
    if (!R && !build()) return;
    if (!SC.ready || !A.enabled) return;
    dt = Math.min(dt, .1);
    updateParams(dt);
    P.root.set(0, 0, 0); P.rootQ.identity(); P.rootW = 0;
    P.spinePitch = 0; P.chestPitch = 0;
    ridePose(dt);
    /* additive / override layers (tricks, crash, get-up) */
    for (let i = 0; i < A.layers.length; i++) A.layers[i](P, dt, R);
    if (A.debugPose) A.debugPose(P);
    solve();
  }
  GAME.hook('frame', A.timed('rider', frame), 20);
  A.riderFrame = frame;
})();
