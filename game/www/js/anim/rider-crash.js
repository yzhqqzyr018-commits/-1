/* Rider state director + crash / get-up layer.
   OWNER: W11 AAA Animation Director.
   State machine (ANIM.state, cross-faded weights in ANIM.weights): ride | air | land | crash | getup | trick:<id>.
   Crash: the rider is thrown over the bars (arc forward, arms thrown out), lands on the side, slides and goes
   limp, then (still inside the game's S.crash window of 2.4 s) rolls to the knees, pushes up, stands, steps back
   and re-mounts the deck (0.55 s after S.crash ends the pose blends back to the riding stance).
   Everything is key-frame data on a handful of channels (ease-in-out between keys) so it can be re-tuned.
   Reads S, never writes it. No per-frame allocations. */
(function () {
  'use strict';
  const A = window.ANIM, T3 = THREE, SC = A.scooter, P = A.pose;
  const clamp = A.clamp, lerp = A.lerp, sm01 = A.smooth01;
  const sg = s => s === 'L' ? 1 : -1;
  const TC = 2.4, TEND = 3.0;                 // game crash window, end of the re-mount blend (s since impact)
  let t = 99, cs = 1, v0 = 6, wasCrash = false, fade = 0, prevAir = false, landT = 9;
  GAME.on('crash', e => { v0 = Math.min(18, +(e && e.speed) || S.v || 6); });

  /* ---- keyframes: [time, value] per channel; smoothstep between keys ---- */
  const K = {
    ahead: [[0, 0], [.55, 1], [1.1, 1.18], [TC, 1.2], [2.75, .0], [TEND, 0]],       // fraction of slide distance, then back to the deck
    lift:  [[0, 0], [.18, .55], [.5, .05], [.62, .0], [TEND, 0]],                     // arc height fraction
    roll:  [[0, 0], [.2, .25], [.55, 1], [1.25, 1], [1.7, .35], [2.0, 0], [TEND, 0]], // lying on the side (1 = full)
    pitch: [[0, 0], [.2, 1], [.5, .55], [.62, .1], [1.25, .1], [1.7, .5], [2.0, .2], [2.4, 0]], // fraction of 1.25 rad forward pitch
    curl:  [[0, 0], [.22, .2], [.6, 1], [1.2, 1], [1.7, .7], [2.0, .25], [2.4, 0]],  // knees drawn up / pelvis low
    armFl: [[0, 0], [.12, 1], [.45, 1], [.6, 0], [1.2, 0], [1.6, .0], [TEND, 0]],     // arms flung out forward during flight
    push:  [[0, 0], [1.25, 0], [1.6, 1], [2.1, .3], [2.4, 0]],                        // hands on the ground pushing up
    stand: [[0, 0], [1.7, 0], [2.1, 1], [2.45, 1], [2.75, 0], [TEND, 0]],           // standing beside the scooter
    env:   [[0, 0], [.03, 1], [2.75, 1], [TEND, 0]]                                   // layer weight
  };
  function key(c, x) {
    const a = K[c]; if (x <= a[0][0]) return a[0][1];
    for (let i = 1; i < a.length; i++) if (x <= a[i][0]) { const u = (x - a[i - 1][0]) / (a[i][0] - a[i - 1][0]); return lerp(a[i - 1][1], a[i][1], u * u * (3 - 2 * u)); }
    return a[a.length - 1][1];
  }

  /* ---- state director ---- */
  const trickId = () => (window.TRICKS && TRICKS.active) ? 'trick:' + TRICKS.active.id : null;
  function director(dt) {
    let s = 'ride';
    if (t < TEND) s = t < TC ? 'crash' : 'getup';
    else {
      const tr = trickId();
      if (S.air) s = tr || 'air';
      else if (tr) s = tr;
      else if (landT < .35) s = 'land';
    }
    if (S.air) landT = 0; else landT += dt;
    A.setState(s, s === 'crash' ? .06 : s === 'getup' ? .2 : s === 'air' ? .12 : .25);
    A.updateStates(dt);
  }

  const bq = new T3.Quaternion(), wq = new T3.Quaternion(), wp = new T3.Vector3(), tp = new T3.Vector3();
  function layer(Pp, dt, R) {
    /* timeline */
    const crashing = S.crash > 0;
    if (crashing && !wasCrash) { t = 0; cs = S.cs || 1; }
    if (A.qaT != null && !crashing) cs = cs || 1;
    wasCrash = crashing;
    if (A.qaT != null) t = A.qaT; else if (t < TEND) t += dt;
    director(dt);
    if (t >= TEND) return 0;
    const w = key('env', t);
    if (w < .001) return 0;
    const ahead = key('ahead', t), lift = key('lift', t), roll = key('roll', t), pit = key('pitch', t), curl = key('curl', t), fl = key('armFl', t), push = key('push', t), stand = key('stand', t);
    const dist = clamp(.45 + v0 * .055, .45, 1.2);
    /* world placement of the body origin (feet level): beside/ahead of the scooter */
    const h = S.h, fx = Math.sin(h), fz = Math.cos(h), lx = Math.cos(h), lz = -Math.sin(h);
    const lat = cs * (.12 + .42 * roll) * (1 - stand * .6);
    wp.set(S.x + fx * dist * ahead + lx * lat, S.y + .02 + lift * .9 * (.6 + v0 / 25), S.z + fz * dist * ahead + lz * lat);
    /* body orientation in world: yaw with the scooter, roll onto the side, pitch forward over the bars */
    const lieRoll = cs * 1.5 * roll;
    A.eulerQuat(wq, pit * 1.25 * (1 - stand), h + cs * .35 * roll, lieRoll);
    B.updateMatrixWorld(true);
    B.getWorldQuaternion(bq); bq.invert();
    tp.copy(wp).applyMatrix4(tmpInv.copy(B.matrixWorld).invert());
    const rq = bq.multiply(wq);
    /* blend layer onto the riding pose */
    const ww = w;
    Pp.root.lerp(tp, ww);
    Pp.rootQ.slerp(rq, ww);
    Pp.rootW = ww;
    /* pelvis in root space: low and curled when lying, standing height when up */
    const hipH = R.hipH, ph = lerp(hipH * (.62 - .12 * curl + .05 * (1 - roll)), hipH * .98, stand);
    const lw = ww * (1 - stand * .0);
    Pp.pelvis.x = lerp(Pp.pelvis.x, 0, ww); Pp.pelvis.y = lerp(Pp.pelvis.y, ph, ww); Pp.pelvis.z = lerp(Pp.pelvis.z, 0, ww);
    Pp.pelvisPitch = lerp(Pp.pelvisPitch, .3 + .5 * curl * (1 - stand), ww);
    Pp.pelvisRoll = lerp(Pp.pelvisRoll, 0, ww); Pp.pelvisYaw = lerp(Pp.pelvisYaw, 0, ww);
    Pp.spinePitch += ww * (.4 * curl * (1 - stand) - .1 * stand); Pp.chestPitch += ww * (.3 * curl * (1 - stand));
    Pp.spineRoll *= 1 - ww; Pp.chestRoll *= 1 - ww; Pp.spineYaw *= 1 - ww; Pp.chestYaw *= 1 - ww;
    Pp.neckPitch = lerp(Pp.neckPitch, -.5 * curl + .15, ww); Pp.neckRoll *= 1 - ww; Pp.neckYaw *= 1 - ww;
    /* legs: tucked while lying (knees up), planted on the ground beside the scooter when standing */
    for (let i = 0; i < 2; i++) {
      const s = i ? 'R' : 'L', d = sg(s), f = Pp.foot[s];
      const tx = d * (.13 + .06 * curl), ty = .09 + .22 * curl * (1 - stand) + .05 * Math.sin(t * 7 + i * 2) * (1 - stand) * roll * (t < 1.2 ? 1 : 0), tz = lerp(.22 * curl + .06 * d, .1 * d, stand);
      f.x = lerp(f.x, tx, ww); f.y = lerp(f.y, ty, ww); f.z = lerp(f.z, tz, ww);
      Pp.footFree[s] = 0; Pp.knee[s].set(d * .3, .4 * curl, 1).normalize();
      Pp.footYaw[s] = lerp(Pp.footYaw[s], d * .25, ww); Pp.footPitch[s] = lerp(Pp.footPitch[s], 0, ww);
    }
    /* arms: thrown forward in flight, bracing/pushing on the ground, relaxed at the sides when standing */
    const upv = R.shoulderH;
    for (let i = 0; i < 2; i++) {
      const s = i ? 'R' : 'L', d = sg(s), hnd = Pp.hand[s];
      /* targets in root space (body upright): flight = high forward, lying = beside the torso, push = on the ground ahead */
      let tx = d * lerp(.3, .26, curl), ty = upv - .45 + .0 * curl, tz = .1;
      tx = lerp(tx, d * .55, fl); ty = lerp(ty, upv + .22, fl); tz = lerp(tz, .55, fl);
      /* pushing: in body-lying frame "down" is sideways, so the hand goes to the ground along the body's -side axis */
      tx = lerp(tx, d * .3, push * .5); ty = lerp(ty, upv * .45, push); tz = lerp(tz, .35, push);
      hnd.x = lerp(hnd.x, tx, ww); hnd.y = lerp(hnd.y, ty, ww); hnd.z = lerp(hnd.z, tz, ww);
      Pp.handDir[s].set(d * .1, -.8, .55).normalize(); Pp.palm[s].set(0, 0, 1);
      Pp.elbow[s].set(d * .8, -.3, -.7).normalize();
    }
    Pp.reach = lerp(Pp.reach, .8, ww);
    return ww;
  }
  const tmpInv = new T3.Matrix4();
  A.layers.push(layer);
  A.crashT = () => t;
})();
