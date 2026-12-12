/* City street features: reachable-road grid, stunt ramps on the streets, scenery trees.
   OWNER: W2 World Designer.  (Phase-0 split of v2.9 polish.js sections 2 and 4)
   Exports: window.CITYNAV = {blocked, reachable, clearAround, cellOf}, window.cityRamps, window.envTrees */
(function () {
  'use strict';
  const C = window.CITY;
  if (!C) return;
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('city-features:' + n, e); } };
  /* street grid helpers (same grid the collision uses) */
  const CS = 6.5, CX = 150, CZ = 0, GMX = -7.6, GMZ = -7.8, GC = .08, GNX = 183, GNZ = 157;
  const blocked = (x, z) => !!(window.cityBlockedAt && window.cityBlockedAt(x, z));
  const cellOf = (x, z) => [Math.floor(((x - CX) / CS - GMX) / GC), Math.floor(((z - CZ) / CS - GMZ) / GC)];
  const reach = new Uint8Array(GNX * GNZ);
  safe('flood', () => {
    /* flood fill from the race start: only cells a rider can really reach count as road */
    const R0 = C.route[0], [sx, sz] = cellOf(R0[0], R0[1]), q = new Int32Array(GNX * GNZ); let h = 0, t = 0;
    const cx = ix => CX + (GMX + (ix + .5) * GC) * CS, cz = iz => CZ + (GMZ + (iz + .5) * GC) * CS;
    const push = (ix, iz) => { if (ix < 0 || iz < 0 || ix >= GNX || iz >= GNZ) return; const i = iz * GNX + ix; if (reach[i] || blocked(cx(ix), cz(iz))) return; reach[i] = 1; q[t++] = i; };
    push(sx, sz);
    while (h < t) { const i = q[h++], ix = i % GNX, iz = (i / GNX) | 0; push(ix + 1, iz); push(ix - 1, iz); push(ix, iz + 1); push(ix, iz - 1); }
    window.cityReachCount = t;
  });
  const reachable = (x, z) => { const [ix, iz] = cellOf(x, z); return ix >= 0 && iz >= 0 && ix < GNX && iz < GNZ && reach[iz * GNX + ix] === 1; };
  const clearAround = (x, z, r) => { if (blocked(x, z) || !reachable(x, z)) return false; for (let a = 0; a < 8; a++) { if (blocked(x + Math.cos(a * .785) * r, z + Math.sin(a * .785) * r)) return false; } return true; };
  window.CITYNAV = { blocked, reachable, clearAround, cellOf };

  /* ---------- stunt ramps on the city streets ---------- */
  const ramps = [];
  window.cityRamps = ramps;
  safe('ramps', () => {
    const Rr = C.route, N = Rr.length, NCP = 6, cps = []; for (let i = 0; i < NCP; i++) cps.push(Math.round(i * N / NCP) % N);
    const rectFree = (px, pz, h, l0, l1, w) => { const fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
      for (let l = l0; l <= l1; l += .5) for (let s = -w; s <= w; s += .5) { const x = px + fx * l + rx * s, z = pz + fz * l + rz * s; if (blocked(x, z) || !reachable(x, z)) return false; } return true; };
    const L = 6, Hh = 1.15, W = 4.4, chosen = [];
    const cand = [], startP = Rr[(N - 4) % N];
    for (let x = C.minX + 12; x < C.maxX - 10; x += 2.5) for (let z = C.minZ + 10; z < C.maxZ - 8; z += 2.5) {
      if (!reachable(x, z) || blocked(x, z)) continue;
      if (Math.hypot(x - startP[0], z - startP[1]) < 18) continue;
      if (cps.some(c => Math.hypot(Rr[c][0] - x, Rr[c][1] - z) < 14)) continue;
      for (let a = 0; a < 16; a++) {
        const h = a * Math.PI / 8;
        if (!rectFree(x, z, h, -4, 15, 3.0)) continue;
        let run = 15; while (run < 42 && !blocked(x + Math.sin(h) * run, z + Math.cos(h) * run)) run += 1;
        const fx = Math.sin(h), fz = Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h);
        if (Rr.some(p => { const dx = p[0] - x, dz = p[1] - z, lx = dx * fx + dz * fz, lz = dx * rx + dz * rz; return lx > -2 && lx < L + 2 && Math.abs(lz) < W / 2 + 1.2; })) continue;
        cand.push({ x, z, h, score: run }); break;
      }
    }
    cand.sort((u, v) => v.score - u.score);
    for (const c of cand) {
      if (chosen.length >= 7) break;
      if (chosen.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 30)) continue;
      chosen.push({ x: c.x, z: c.z, h: c.h, L, H: Hh, W, fx: Math.sin(c.h), fz: Math.cos(c.h), rx: Math.cos(c.h), rz: -Math.sin(c.h) });
    }
    chosen.forEach(r => ramps.push(r));
    if (!ramps.length) return;
    const rampAt = (x, z) => { let best = 0; for (const r of ramps) { const dx = x - r.x, dz = z - r.z, lx = dx * r.fx + dz * r.fz; if (lx < 0 || lx > r.L) continue; const lz = dx * r.rx + dz * r.rz; if (Math.abs(lz) > r.W / 2) continue; const t = lx / r.L, v = r.H * (.25 * t + .75 * t * t); if (v > best) best = v; } return best; };
    const base = window.cityHeightAt;
    window.cityHeightAt = (x, z) => { const g = base(x, z); return (g === null || g === undefined) ? g : g + rampAt(x, z); };
    const mat = new T.MeshStandardMaterial({ map: typeof wood !== 'undefined' ? wood : null, color: 0xffd9a8, roughness: .8 });
    const lipM = new T.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: .5, roughness: .4 });
    const ch = new T.Shape(); ch.moveTo(0, .8); ch.lineTo(.95, -.3); ch.lineTo(.55, -.55); ch.lineTo(0, .2); ch.lineTo(-.55, -.55); ch.lineTo(-.95, -.3); ch.closePath();
    const cg = new T.ShapeGeometry(ch); cg.rotateX(Math.PI / 2);
    const cm = new T.MeshBasicMaterial({ color: 0xffc933, transparent: true, opacity: .92, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    for (const r of ramps) {
      const s = new T.Shape(); s.moveTo(0, 0); for (let i = 0; i <= 12; i++) { const t = i / 12; s.lineTo(r.L * t, r.H * (.25 * t + .75 * t * t)); } s.lineTo(r.L, 0); s.closePath();
      const g = new T.ExtrudeGeometry(s, { depth: r.W, bevelEnabled: false }); g.translate(0, 0, -r.W / 2);
      const m = new T.Mesh(g, mat); m.position.set(r.x, C.g, r.z); m.rotation.y = r.h - Math.PI / 2; m.castShadow = true; m.receiveShadow = true;
      const lip = new T.Mesh(new T.CylinderGeometry(.07, .07, r.W + .04, 10).rotateX(Math.PI / 2), lipM); lip.position.set(r.L, r.H, 0); m.add(lip);
      sc.add(m);
      for (let k2 = 1; k2 <= 3; k2++) { const c = new T.Mesh(cg, cm); c.position.set(r.x - r.fx * (k2 * 2.1), C.g + .07, r.z - r.fz * (k2 * 2.1)); c.rotation.y = r.h; sc.add(c); }
    }
  });

  /* ---------- scenery: trees around the city (soft collision via window.envTrees) ---------- */
  safe('trees', () => {
    const NT2 = 150, rnd = lcg(9090), list = [];
    for (let n = 0; n < 4000 && list.length < NT2; n++) {
      const x = 96 + rnd() * 170, z = -125 + rnd() * 250;
      if (x > C.minX - 16 && x < C.maxX + 16 && z > C.minZ - 16 && z < C.maxZ + 16) continue;
      if (x < C.minX && Math.abs(z + 17) < 10) continue;
      list.push([x, z, H(x, z), .8 + rnd() * .9]);
    }
    const trunk = new T.InstancedMesh(new T.CylinderGeometry(.18, .4, 5.2, 7), new T.MeshStandardMaterial({ color: 0x5a4030, roughness: 1 }), list.length);
    const fg2 = new T.IcosahedronGeometry(2.0, 1), leaf = [0, 1].map(() => new T.InstancedMesh(fg2, new T.MeshStandardMaterial({ roughness: .95 }), list.length));
    const cl = [0x4d7c2a, 0x5f9232, 0x6a9a30, 0x3f7a3a, 0xc9a02a, 0xd2691e], o = new T.Object3D, m = new T.Matrix4, b = new T.Matrix4, c = new T.Color, rr = lcg(31);
    list.forEach((t, i) => {
      o.position.set(t[0], t[2], t[1]); o.rotation.y = rr() * 6; o.scale.setScalar(t[3]); o.updateMatrix();
      m.copy(o.matrix).multiply(b.makeTranslation(0, 2.6, 0)); trunk.setMatrixAt(i, m);
      const hx = cl[rr() * cl.length | 0];
      [[0, 5.6, 0, 1.1], [1.1, 4.7, .6, .8]].forEach((q, j) => { b.compose(new T.Vector3(q[0], q[1], q[2]), new T.Quaternion, new T.Vector3(q[3], q[3] * .9, q[3])); m.multiplyMatrices(o.matrix, b); leaf[j].setMatrixAt(i, m); leaf[j].setColorAt(i, c.setHex(hx).offsetHSL((rr() - .5) * .03, 0, (rr() - .5) * .1)); });
    });
    trunk.castShadow = false; sc.add(trunk); leaf.forEach(l => { l.castShadow = false; sc.add(l); });
    window.envTrees = list;
  });
})();
