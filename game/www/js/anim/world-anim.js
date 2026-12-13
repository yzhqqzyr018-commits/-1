/* World animation: pedestrians (CHARACTERS from W3, walking along GAME.world.paths from W2 or, as long as W2 provides
   none, along short sidewalk-style loops generated around the player), reacting to the player (look at, step aside,
   arms up), idles, distance culling + update throttling, plus ambient birds circling over the player.
   OWNER: W11 AAA Animation Director.
   Mobile budget: <= 10 animated characters, hidden beyond 70 m, half-rate animation beyond 32 m, no per-frame allocations.
   Walk cycle: hip swing / knee flex / counter-swinging arms / spine counter-twist / vertical bob; the cycle phase
   advances with the DISTANCE walked (stride-synced, so the feet do not skate). Uses the shared joint names. */
(function () {
  'use strict';
  const A = window.ANIM, T3 = THREE;
  const N = 10, SHOW = 70, NEAR = 32, TAU = Math.PI * 2;
  const clamp = A.clamp, damp = A.damp;
  const peds = [], birds = [];
  const ST_ALEN = .84;                    // leg length used for the stride model
  let built = false, lastGen = null, genCount = 0, time = 0;
  const wp = { pts: null };

  /* ---------- paths: GAME.world.paths (sidewalk, loop) else a generated loop near the player ---------- */
  function freeAt(x, z) {
    const c = GAME.world && GAME.world.colliders; if (!c) return true;
    for (let i = 0; i < c.length; i++) {
      const o = c[i];
      if (o.shape === 'circle') { if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + .6) ** 2) return false; }
      else if (o.shape === 'box') { const dx = x - o.x, dz = z - o.z, cs = Math.cos(-(o.rot || 0)), sn = Math.sin(-(o.rot || 0)); const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs; if (Math.abs(lx) < o.hw + .6 && Math.abs(lz) < o.hd + .6) return false; }
    }
    return true;
  }
  function genLoop(cx, cz, seed) {
    for (let tr = 0; tr < 12; tr++) {
      const a = (seed * 2.399 + tr * 1.7) % TAU, d = 12 + ((seed * 7 + tr * 5) % 22), x0 = cx + Math.cos(a) * d, z0 = cz + Math.sin(a) * d;
      const hw = 5 + (seed % 4) * 1.5, hd = 3 + (seed % 3) * 1.2, ry = (seed * .9 + tr) % TAU, cr = Math.cos(ry), sr = Math.sin(ry);
      const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(p => [x0 + p[0] * cr - p[1] * sr, 0, z0 + p[0] * sr + p[1] * cr]);
      let ok = true; for (const p of pts) if (!freeAt(p[0], p[2])) ok = false;
      if (ok || tr === 11) return { pts, loop: true, kind: 'sidewalk', gen: true };
    }
  }
  function pickPath(i, px, pz) {
    const paths = (GAME.world && GAME.world.paths || []).filter(p => p.kind === 'sidewalk' && p.pts && p.pts.length > 1);
    if (paths.length) {
      /* nearest sidewalk paths to the player first */
      let best = null, bd = 1e9;
      const start = (i * 7 + genCount) % paths.length;
      for (let k = 0; k < paths.length; k++) { const p = paths[(start + k) % paths.length], q = p.pts[(p.pts.length / 2) | 0], d = (q[0] - px) ** 2 + (q[2] - pz) ** 2; if (d < bd && d > 25 && d < 55 * 55) { bd = d; best = p; if (k > 6) break; } }
      if (best) return best;
    }
    return genLoop(px, pz, i + 1 + genCount * 3);
  }
  function setPath(p, path) {
    p.path = path; p.seg = 0; p.segT = 0; p.dir = 1;
    const pts = path.pts; p.x = pts[0][0]; p.z = pts[0][2]; p.seg = (p.id * 2) % pts.length; p.segT = Math.random();
    p.wait = 0;
  }

  /* ---------- build ---------- */
  function build() {
    if (built || !window.CHARACTERS || typeof sc === 'undefined' || typeof S === 'undefined') return;
    built = true;
    for (let i = 0; i < N; i++) {
      const o = CHARACTERS.create({ seed: 1000 + i * 37, kind: 'pedestrian' });
      o.visible = false; sc.add(o);
      const J = o.userData.joints;
      peds.push({ id: i, obj: o, J, x: 0, z: 0, y: 0, h: 0, th: 0, speed: 1.0 + (i % 5) * .13, sp: 0, ph: i * 1.3, path: null, seg: 0, segT: 0, wait: 0, idleT: 0,
        side: 0, look: 0, arms: 0, off: 0, ox: 0, oz: 0, lod: 0, skip: 0, vis: false });
    }
    /* birds: V-shaped flapping meshes circling above */
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.BufferAttribute(new Float32Array([0, 0, .12, .5, 0, -.1, 0, 0, -.05, 0, 0, .12, 0, 0, -.05, -.5, 0, -.1]), 3)); g.computeVertexNormals();
    const bm = new T3.MeshBasicMaterial({ color: 0x20262c, side: T3.DoubleSide });
    for (let i = 0; i < 6; i++) { const b = new T3.Mesh(g, bm); b.frustumCulled = false; b.userData = { r: 30 + i * 9, y: 26 + (i % 3) * 7, w: .25 + i * .03, a: i * 1.1, f: 6 + i }; sc.add(b); birds.push(b); }
  }
  A.peds = peds;

  /* ---------- walk cycle on the shared joint names (no allocation) ---------- */
  function pose(p, dt, sf, idle) {
    const J = p.J, ph = p.ph, s = Math.sin(ph), c = Math.cos(ph), k = sf;
    const amp = .44 * k;
    J['Hip.L'].rotation.x = -amp * s; J['Hip.R'].rotation.x = amp * s;
    J['Knee.L'].rotation.x = k * (.1 + .85 * Math.max(0, c)); J['Knee.R'].rotation.x = k * (.1 + .85 * Math.max(0, -c));
    J['Ankle.L'].rotation.x = k * (.2 * s - .1 * Math.max(0, c)); J['Ankle.R'].rotation.x = k * (-.2 * s - .1 * Math.max(0, -c));
    const arm = .38 * k;
    J['Shoulder.L'].rotation.x = arm * s; J['Shoulder.R'].rotation.x = -arm * s;
    J['Elbow.L'].rotation.x = -(.18 + .22 * k * Math.max(0, -s)); J['Elbow.R'].rotation.x = -(.18 + .22 * k * Math.max(0, s));
    J['Shoulder.L'].rotation.z = .06; J['Shoulder.R'].rotation.z = -.06;
    /* reaction: arms raised a little + step-aside lean */
    const ra = p.arms; if (ra > .01) { J['Shoulder.L'].rotation.z += ra * .9; J['Shoulder.R'].rotation.z -= ra * .9; J['Elbow.L'].rotation.x -= ra * .5; J['Elbow.R'].rotation.x -= ra * .5; }
    J.Spine.rotation.y = .12 * s * k; J.Chest.rotation.y = .1 * s * k; J.Hips.rotation.y = -.1 * s * k; J.Hips.rotation.z = .035 * s * k;
    J.Hips.position.y = .95 - .028 * k * (1 - Math.cos(2 * ph)) * .5 - .006 * idle * Math.sin(time * 1.6 + p.id);
    J.Spine.rotation.x = .03 + .02 * k + .02 * idle * Math.sin(time * 1.3 + p.id);
    J.Head.rotation.y = p.look - .1 * s * k + (idle > .5 ? .35 * Math.sin(time * .5 + p.id * 2) * Math.max(0, 1 - Math.abs(p.look) * 2) : 0);
    J.Head.rotation.x = .02;
  }

  /* ---------- update ---------- */
  const gh = (x, z) => typeof H === 'function' ? (H(x, z) || 0) : 0;
  function frame(dt) {
    if (!built) { build(); if (!built) return; }
    time += dt;
    const px = S.x, pz = S.z;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p.path || ((p.path.gen) && Math.hypot(p.x - px, p.z - pz) > 85)) { const pa = pickPath(i, px, pz); genCount++; if (pa) setPath(p, pa); else continue; }
      const dx = p.x - px, dz = p.z - pz, d2 = dx * dx + dz * dz, d = Math.sqrt(d2);
      if (d > SHOW) { if (p.vis) { p.obj.visible = false; p.vis = false; } if (!p.path.gen && d > 160) { /* far away: keep walking (cheap) */ } }
      else if (!p.vis) { p.obj.visible = true; p.vis = true; }
      /* idle at random: stop for a few seconds, look around */
      if (p.wait > 0) { p.wait -= dt; } else if (Math.random() < dt * .02 && p.path.pts.length > 1) { p.wait = 2 + Math.random() * 4; }
      /* player reaction: slow down, look at, step aside */
      const near = d < 7 ? 1 - d / 7 : 0, tooClose = d < 3.2 && S.v > 1.5 ? 1 : 0;
      const spT = (p.wait > 0 ? 0 : p.speed * (1 - .35 * near)) * (tooClose ? 1.5 : 1);
      p.sp = damp(p.sp, spT, 4, dt);
      /* advance along the path */
      const pts = p.path.pts, n = pts.length, a = pts[p.seg % n], b = pts[(p.seg + 1) % n];
      const sx = b[0] - a[0], sz = b[2] - a[2], sl = Math.max(.01, Math.hypot(sx, sz));
      p.segT += p.sp * dt / sl;
      if (p.segT >= 1) { p.segT -= 1; p.seg = (p.seg + 1) % n; if (!p.path.loop && p.seg >= n - 1) { p.seg = 0; p.segT = 0; } }
      const a2 = pts[p.seg % n], b2 = pts[(p.seg + 1) % n];
      const tx = a2[0] + (b2[0] - a2[0]) * p.segT, tz = a2[2] + (b2[2] - a2[2]) * p.segT;
      /* sidestep: lateral offset perpendicular to the walk direction, away from the player */
      const wx = b2[0] - a2[0], wz = b2[2] - a2[2], wl = Math.max(.01, Math.hypot(wx, wz)), nx = -wz / wl, nz = wx / wl;
      const away = (dx * nx + dz * nz) >= 0 ? 1 : -1;
      p.off = damp(p.off, tooClose ? away * 1.1 : 0, 3, dt);
      p.x = tx; p.z = tz;
      const X = tx + nx * p.off, Z = tz + nz * p.off;
      p.th = Math.atan2(wx, wz);
      if (p.wait > 0 && near > 0) p.th = Math.atan2(px - X, pz - Z) * .6 + p.th * .4;     // turns toward the rider while waiting
      let dh = A.wrapPi(p.th - p.h); p.h += dh * Math.min(1, dt * 5);
      p.lod = d > NEAR ? 1 : 0;
      if (!p.vis) continue;
      if (p.lod && (p.skip ^= 1)) { /* half rate: position only */ p.obj.position.set(X, gh(X, Z), Z); p.obj.rotation.y = p.h; continue; }
      const dtA = p.lod ? dt * 2 : dt;
      /* stride-synced phase: one step (half cycle) per ~0.72 m, scaled by the cadence factor */
      const sf = clamp(p.sp / 1.25, 0, 1.2);
      p.ph += (p.sp * dtA / (2 * ST_ALEN * Math.sin(.44 * Math.max(.4, sf)))) * Math.PI * (sf > .02 ? 1 : 0);
      if (p.ph > 1e4) p.ph -= 1e4 * 0 + TAU * 1000;
      p.arms = damp(p.arms, tooClose ? 1 : 0, 6, dtA);
      const lookT = clamp(A.wrapPi(Math.atan2(px - X, pz - Z) - p.h), -1.0, 1.0) * (d < 14 ? 1 : 0);
      p.look = damp(p.look, lookT, 3, dtA);
      const idle = p.wait > 0 ? 1 : 0;
      pose(p, dtA, sf, idle);
      p.obj.position.set(X, gh(X, Z), Z); p.obj.rotation.y = p.h;
    }
    /* birds */
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i], u = b.userData; u.a += dt * u.w;
      const f = Math.sin(time * u.f + i);
      b.position.set(px + Math.cos(u.a) * u.r, u.y + Math.sin(u.a * 1.7) * 2, pz + Math.sin(u.a) * u.r);
      /* flap: wing span scales with |sin| and the body rocks (cheap, no skinning) */
      b.rotation.set(f * .3, -u.a, Math.sin(u.a * 2) * .2); b.scale.set(.75 + .25 * Math.abs(f), 1, 1);
    }
  }
  GAME.hook('frame', A.timed('world', frame), 25);
})();
