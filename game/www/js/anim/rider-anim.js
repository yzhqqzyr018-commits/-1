/* Rider animation: riding pose, steering/lean, accel/brake posture, jump/land reactions, crash,
   stance switch, hand/foot placement — for the rigged GLB rider and the procedural fallback rider.
   OWNER: W11 AAA Animation Director.   (Phase-0: v2.9 animation code moved here unchanged)
   Reads:  S (physics state, W1), k (input keys, W5), RIDER.model/bones/legacy (W3), TRICKS.active (W1)
   Never writes S. Runs in GAME.hook('frame') (visual only).
   Globals kept: riderSwitch() (HUD 'SWITCH LEG' button), animRider(), animateHumanRider() */
const BAR = [V(.285, 1.21, .4), V(-.285, 1.21, .4)], UP = [V(.32, 2.05, -.12), V(-.32, 2.05, -.12)], POL = [V(1, -.25, -.5), V(-1, -.25, -.5)];
let sw = 1, swA = 1, aU = [0, 0]; function riderSwitch() { sw *= -1; GAME.emit('rider:switch', { stance: sw }); }
function animRider(dt, nh, oh) {
  swA += (sw - swA) * Math.min(1, dt * 8); const kk = Math.min(1, dt * 9); aU[0] += ((nh ? 1 : 0) - aU[0]) * kk; aU[1] += ((oh ? 1 : 0) - aU[1]) * kk;
  const zf = .15, zr = -.22, f = (swA + 1) / 2, zs = [zr + (zf - zr) * f, zf + (zr - zf) * f];
  for (let i = 0; i < 2; i++) {
    const fx = i ? -.03 : .03; pose(legs[i], HP[i], V(fx, .35, zs[i]), .47, .46, V(0, 0, 1)); shoes[i].position.set(fx, .285, zs[i] + .03);
    const h = pose(arms[i], SH[i], BAR[i].clone().lerp(UP[i], aU[i]), .31, .29, POL[i]); hands[i].position.copy(h);
  }
}
animRider(0, false, false);

/* ---- rigged human rider (GLB) ---- */
let humanClock = 0;
function smoothRot(obj, x, y, z, a) { if (!obj) return; obj.rotation.x += (x - obj.rotation.x) * a; obj.rotation.y += (y - obj.rotation.y) * a; obj.rotation.z += (z - obj.rotation.z) * a; }
function animateHumanRider(dt, noHands, oneHand) {
  if (!humanRider) return;
  humanClock += dt; const a = Math.min(1, dt * 9), air = S.air > 0, landing = S.crash > 0;
  const breathe = Math.sin(humanClock * 2.1) * .012;
  const crouch = air ? .16 : landing ? .28 : 0;
  smoothRot(humanBones.Hips, .03 + S.wh * .16, 0, S.lean * .22, a);
  smoothRot(humanBones.Spine, .16 + crouch + breathe + (S.wh * .08), 0, S.lean * .16, a);
  smoothRot(humanBones.Chest, .08 + (air ? -.08 : 0) + breathe * .6, 0, 0, a);
  smoothRot(humanBones.Neck, -.04 - (air ? .06 : 0), 0, 0, a);
  smoothRot(humanBones.Head, -.06 + (Math.sin(humanClock * 1.2) * .015), 0, 0, a);
  const armLift = noHands ? .72 : oneHand ? .20 : 0;
  smoothRot(humanBones['Shoulder.L'], -.02 - armLift, -1.02 + (oneHand ? .18 : 0), -.04, a);
  smoothRot(humanBones['Shoulder.R'], .02 - armLift, 1.02 - (oneHand ? .18 : 0), .04, a);
  smoothRot(humanBones['Elbow.L'], -.32 - (noHands ? .25 : 0), 0, -.08, a);
  smoothRot(humanBones['Elbow.R'], .32 + (noHands ? .25 : 0), 0, .08, a);
  const knee = air ? .78 : landing ? 1.0 : .38;
  smoothRot(humanBones['Hip.L'], .42 + (air ? .08 : 0), 0, .02, a);
  smoothRot(humanBones['Hip.R'], .42 + (air ? .08 : 0), 0, -.02, a);
  smoothRot(humanBones['Knee.L'], -knee, 0, 0, a);
  smoothRot(humanBones['Knee.R'], -knee, 0, 0, a);
  smoothRot(humanBones['Ankle.L'], -.12, 0, 0, a);
  smoothRot(humanBones['Ankle.R'], -.12, 0, 0, a);
}
GAME.hook('frame', dt => {
  animRider(dt, !!k.nh, !!(k.nh || k.oh));
  animateHumanRider(dt, !!k.nh, !!k.oh);
}, 10);
