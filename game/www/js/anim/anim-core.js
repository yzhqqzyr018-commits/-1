/* Animation system core: parameter springs, state machine with cross-fades (blend-tree equivalent),
   two-bone IK (hinge-correct, works for the rigged GLB rider and the segmented CHARACTERS), pose helpers,
   per-frame cost meter and QA helpers.
   OWNER: W11 AAA Animation Director.
   Contract (window.ANIM): W11 defines it; other workers only READ what is documented here.
     ANIM.state            current rider state: 'ride'|'air'|'land'|'crash'|'getup'|'trick:<id>'
     ANIM.params           smoothed blend parameters (speed, steer, lean, accel, brake, air, impact, crouch ...)
     ANIM.weights          current cross-fade weights per state (sum = 1)
     ANIM.perf             {ms: last frame cost of all W11 hooks, avg, max}
     ANIM.rig              rider rig info (see rider-rig.js) · ANIM.scooter scooter rig (scooter-anim.js)
     ANIM.measure()        QA: hand<->grip / foot<->deck distances in metres (world space)
     ANIM.qaCam            QA: {yaw, dist, h, look} close-up orbit camera (null = game camera)
   Visual only: never writes S. No per-frame allocations: every temp object below is reused. */
window.ANIM = (function () {
  'use strict';
  const A = window.ANIM || {};
  const T3 = THREE;
  A.state = 'ride'; A.prevState = 'ride'; A.stateT = 0;
  A.params = A.params || {};
  A.weights = A.weights || {};
  A.perf = { ms: 0, avg: 0, max: 0, frames: 0, parts: {} };
  A.qaCam = null;
  A.enabled = true;

  /* ---------- scalar helpers ---------- */
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth01 = x => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  /* frame-rate independent exponential approach: lambda = 1/time-constant */
  const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
  const wrapPi = a => { a = (a + Math.PI) % (2 * Math.PI); if (a < 0) a += 2 * Math.PI; return a - Math.PI; };
  A.clamp = clamp; A.lerp = lerp; A.smooth01 = smooth01; A.damp = damp; A.wrapPi = wrapPi;

  /* ---------- second-order spring (mass-spring-damper) for every blend parameter ----------
     f = natural frequency (Hz), z = damping ratio (1 = critical, <1 = overshoot/bounce).
     Sub-stepped at <= 1/120 s so frame drops (dt up to 0.12 s) stay stable. */
  function Spring(x, f, z) { this.x = x || 0; this.v = 0; this.f = f || 3; this.z = z == null ? 1 : z; }
  Spring.prototype.step = function (target, dt) {
    const w = 2 * Math.PI * this.f, z = this.z;
    let n = Math.ceil(dt * 120); if (n > 20) n = 20; const h = dt / n;
    for (let i = 0; i < n; i++) { const a = w * w * (target - this.x) - 2 * z * w * this.v; this.v += a * h; this.x += this.v * h; }
    return this.x;
  };
  Spring.prototype.set = function (x) { this.x = x; this.v = 0; return this; };
  Spring.prototype.kick = function (dv) { this.v += dv; return this; };
  A.Spring = Spring;

  /* ---------- state machine with cross-fades ----------
     setState(name, fade) starts a cross-fade: weights of all other states decay to 0 over `fade` s
     with a smoothstep curve, the new one rises to 1 — poses are blended with these weights, so no pops. */
  const fades = Object.create(null);
  A.setState = function (name, fade) {
    if (A.state === name) return false;
    A.prevState = A.state; A.state = name; A.stateT = 0;
    if (!(name in A.weights)) A.weights[name] = 0;
    for (const k in A.weights) { const f = fades[k] || (fades[k] = { from: 0, t: 0, d: .2 }); f.from = A.weights[k]; f.t = 0; f.d = Math.max(.01, fade == null ? .2 : fade); }
    GAME.emit('anim:state', { state: name, prev: A.prevState });
    return true;
  };
  A.updateStates = function (dt) {
    A.stateT += dt;
    let sum = 0;
    for (const k in A.weights) {
      const f = fades[k]; const target = k === A.state ? 1 : 0;
      if (!f) { A.weights[k] = target; } else { f.t += dt; const u = smooth01(f.t / f.d); A.weights[k] = f.from + (target - f.from) * u; }
      sum += A.weights[k];
    }
    if (sum > 0) for (const k in A.weights) A.weights[k] /= sum;
  };
  A.w = name => A.weights[name] || 0;
  A.weights.ride = 1;

  /* ---------- reusable temporaries ---------- */
  const _v = []; for (let i = 0; i < 24; i++) _v.push(new T3.Vector3());
  const _q = []; for (let i = 0; i < 12; i++) _q.push(new T3.Quaternion());
  const _m = []; for (let i = 0; i < 6; i++) _m.push(new T3.Matrix4());
  const _e = new T3.Euler(0, 0, 0, 'YXZ');
  A.tmpV = _v; A.tmpQ = _q;

  /* quaternion from an orthonormal frame given by two directions: primary axis dir (unit) and a secondary
     reference (projected perpendicular). The frame maps local (e0 -> dir, e1 -> ref⊥). */
  const _basis = new T3.Matrix4();
  function frameQuat(out, dir, ref) {
    const x = _v[20].copy(dir).normalize();
    const y = _v[21].copy(ref).addScaledVector(x, -ref.dot(x));
    if (y.lengthSq() < 1e-10) { y.set(0, 1, 0).addScaledVector(x, -x.y); if (y.lengthSq() < 1e-10) y.set(1, 0, 0).addScaledVector(x, -x.x); }
    y.normalize();
    const z = _v[22].crossVectors(x, y);
    _basis.makeBasis(x, y, z);
    return out.setFromRotationMatrix(_basis);
  }
  A.frameQuat = frameQuat;

  /* set a bone's LOCAL quaternion so that its MODEL-space rotation equals qModel, given the parent's
     model-space rotation qParent */
  function setModelRot(bone, qParent, qModel) { bone.quaternion.copy(qParent).invert().multiply(qModel); }
  A.setModelRot = setModelRot;

  /* euler (YXZ intrinsic: yaw, then pitch, then roll) -> quaternion, allocation free */
  A.eulerQuat = function (out, x, y, z) { _e.set(x, y, z, 'YXZ'); return out.setFromEuler(_e); };

  /* ---------- two-bone IK, hinge-correct ----------
     chain = A.makeChain(upperRestDir, lowerRestDir, bendRestDir, l1, l2) built once from the rest pose
       upperRestDir: model-space rest direction of the upper segment (hip->knee), lowerRestDir (knee->ankle),
       bendRestDir: direction the middle joint moves when the limb flexes at rest (knee: forward).
     solve(chain, rootPos, target, bendDir, outUpperQ, outLowerQ, outMid)
       rootPos  model-space position of the upper joint (after the parent chain is posed)
       target   desired end position (clamped to reach); bendDir: desired knee/elbow direction (pole)
       -> model-space rotations of the upper and lower bone (relative to rest), and the mid joint position.
     The upper bone's frame is built from (limb direction, bend direction), so the hinge axis of the middle
     joint always stays perpendicular to the bend plane: knees/elbows only flex, never twist sideways. */
  A.makeChain = function (upperRestDir, lowerRestDir, bendRestDir, l1, l2) {
    const c = { l1, l2, u0: upperRestDir.clone().normalize(), v0: lowerRestDir.clone().normalize(), m0: bendRestDir.clone().normalize(),
      qU0: new T3.Quaternion(), qL0: new T3.Quaternion(), reach: 1, stretch: 0 };
    /* rest frames (inverse stored) */
    frameQuat(c.qU0, c.u0, c.m0); c.qU0.invert();
    frameQuat(c.qL0, c.v0, c.m0); c.qL0.invert();
    return c;
  };
  A.solve2 = function (c, root, target, bendDir, outU, outL, outMid, softness) {
    const d = _v[0].subVectors(target, root);
    let dist = d.length(); if (dist < 1e-6) { d.set(0, -1, 0); dist = 1e-6; }
    const n = d.multiplyScalar(1 / dist);
    const maxR = (c.l1 + c.l2) * .9995, minR = Math.abs(c.l1 - c.l2) + 1e-3;
    /* soft limit: approach full extension asymptotically (prevents the knee/elbow snap at full reach) */
    const s = softness == null ? .03 : softness;
    let D = dist;
    if (s > 0 && D > maxR - s) { const ex = D - (maxR - s); D = maxR - s + s * (1 - Math.exp(-ex / s)); }
    D = clamp(D, minR, maxR);
    c.reach = dist / (c.l1 + c.l2); c.stretch = dist - D;
    const x = (c.l1 * c.l1 - c.l2 * c.l2 + D * D) / (2 * D), h = Math.sqrt(Math.max(c.l1 * c.l1 - x * x, 0));
    const m = _v[1].copy(bendDir).addScaledVector(n, -bendDir.dot(n));
    if (m.lengthSq() < 1e-10) m.copy(c.m0).addScaledVector(n, -c.m0.dot(n));
    m.normalize();
    const mid = outMid.copy(root).addScaledVector(n, x).addScaledVector(m, h);
    const end = _v[2].copy(root).addScaledVector(n, D);
    /* upper bone: direction root->mid, bend reference m */
    const du = _v[3].subVectors(mid, root);
    frameQuat(outU, du, m).multiply(c.qU0);
    /* lower bone: direction mid->end, same bend side */
    const dl = _v[4].subVectors(end, mid);
    frameQuat(outL, dl, m).multiply(c.qL0);
    return end;
  };

  /* ---------- per-frame cost meter (performance.now around every W11 hook) ---------- */
  let frameAcc = 0;
  A.timed = function (name, fn) {
    return function (dt) {
      const t0 = performance.now();
      fn(dt);
      const ms = performance.now() - t0; frameAcc += ms;
      const p = A.perf.parts[name] || (A.perf.parts[name] = { ms: 0, avg: 0 }); p.ms = ms; p.avg += (ms - p.avg) * .05;
    };
  };
  GAME.hook('frame', function animPerfStart() { frameAcc = 0; }, 9);
  GAME.hook('frame', function animPerfEnd() {
    const p = A.perf; p.ms = frameAcc; p.frames++; p.avg += (frameAcc - p.avg) * (p.frames < 20 ? .5 : .03); if (p.frames > 30) p.max = Math.max(p.max * .995, frameAcc);
  }, 39);

  /* ---------- QA close-up camera (W4's chase camera runs at 40; this overrides it only when set) ---------- */
  GAME.hook('frame', function animQaCam() {
    const c = A.qaCam; if (!c || typeof S === 'undefined') return;
    const a = S.h + (c.yaw || 0), d = c.dist || 2.6;
    cam.position.set(S.x + Math.sin(a) * d, S.y + (c.h == null ? 1 : c.h), S.z + Math.cos(a) * d);
    cam.lookAt(S.x + (c.lx || 0), S.y + (c.look == null ? .9 : c.look), S.z + (c.lz || 0));
    if (c.fov) { cam.fov = c.fov; cam.updateProjectionMatrix(); }
  }, 41);

  return A;
})();
