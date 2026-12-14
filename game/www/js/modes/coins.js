/* Collectible coins in the city and the skatepark (with pickup combo).
   OWNER: W6 Game Modes Developer.
   Contract: window.coinList (array of {x,y,z,on,t,ph,zone}); emits 'coin' {value, combo, x, y, z, zone} and one 'reward' {cash,reason:'coin'} per pickup.
   Model: embossed gold coin (raised rim, star emboss on both faces, vertex-coloured, emissive so it glows in the shade) stands
   on its edge just above the ground, spins around the vertical axis and bobs a few centimetres. Coins are grouped per zone in one
   InstancedMesh each; a group is only drawn while the rider is near it. Pickup plays a short pop (scale + rise). */
(function () {
  'use strict';
  const C = window.CITY, NAV = window.CITYNAV || {};
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('coins:' + n, e); } };
  const ramps = window.cityRamps || [];
  const coins = []; window.coinList = coins;
  const R = .42, LIFT = .62;                   /* coin radius / centre height above the ground */
  let combo = 0, lastPick = -9;
  const groups = {};                            /* zone -> {mesh, idx:[coin indices], cx, cz, rad} */
  function addCoin(x, z, y, zone) { coins.push({ x, z, y, on: 1, t: 0, ph: coins.length * .7, zone: zone || 'park', g: 0 }); }
  const gy = (x, z) => (window.H ? H(x, z) : (C ? C.g : 0));

  /* ---------- coin geometry (merged, vertex coloured) ---------- */
  function buildGeometry() {
    const parts = [], col = new T.Color();
    const paint = (g, hex) => { col.setHex(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new T.BufferAttribute(a, 3)); return g; };
    const strip = g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; };
    const rim = new T.TorusGeometry(R - .045, .06, 7, 20); parts.push(paint(strip(rim), 0xffe58a));
    const disc = new T.CylinderGeometry(R - .04, R - .04, .07, 20, 1, false); disc.rotateX(Math.PI / 2); parts.push(paint(strip(disc), 0xffc21f));
    const sh = new T.Shape(), n = 5, ro = .2, ri = .085;
    for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n + Math.PI / 2, r = i % 2 ? ri : ro; if (i) sh.lineTo(Math.cos(a) * r, Math.sin(a) * r); else sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    sh.closePath();
    for (const sd of [1, -1]) { const st = new T.ExtrudeGeometry(sh, { depth: .035, bevelEnabled: false }); st.translate(0, 0, sd > 0 ? .035 : -.07); parts.push(paint(strip(st), 0xfff2b0)); }
    const ring = new T.TorusGeometry(.275, .02, 5, 20); for (const sd of [1, -1]) { const g = ring.clone(); g.translate(0, 0, sd * .04); parts.push(paint(strip(g), 0xe39b00)); }
    const U = T.BufferGeometryUtils || window.BufferGeometryUtils;
    let geo;
    if (U && U.mergeBufferGeometries) geo = U.mergeBufferGeometries(parts);
    if (!geo) { geo = parts[1]; }
    return geo;
  }
  let coinGeo = null, coinMat = null;
  function ensureAssets() {
    if (coinGeo) return;
    coinGeo = buildGeometry();
    coinMat = new T.MeshStandardMaterial({ vertexColors: true, metalness: .55, roughness: .32, emissive: 0xa86a00, emissiveIntensity: .55 });
  }
  function zoneCenter(zone, list) {
    const z = window.ZONES && ZONES.get && ZONES.get(zone); if (z && z.center) return { x: z.center[0], z: z.center[1], r: (z.radius || 80) + 60 };
    let sx = 0, sz = 0; list.forEach(i => { sx += coins[i].x; sz += coins[i].z; }); sx /= list.length; sz /= list.length;
    let r = 0; list.forEach(i => { r = Math.max(r, Math.hypot(coins[i].x - sx, coins[i].z - sz)); }); return { x: sx, z: sz, r: r + 60 };
  }
  function rebuild() {
    ensureAssets();
    for (const k in groups) { const g = groups[k]; if (g.mesh) { sc.remove(g.mesh); g.mesh.dispose && g.mesh.dispose(); } delete groups[k]; }
    const byZone = {}; coins.forEach((c, i) => { (byZone[c.zone] = byZone[c.zone] || []).push(i); });
    for (const z in byZone) {
      const idx = byZone[z], m = new T.InstancedMesh(coinGeo, coinMat, idx.length), zc = zoneCenter(z, idx);
      m.frustumCulled = false; m.castShadow = false; m.name = 'Coins_' + z; sc.add(m);
      groups[z] = { mesh: m, idx, cx: zc.x, cz: zc.z, rad: zc.r, n: coins.length };
      idx.forEach(i => { coins[i].g = z; });
    }
    rebuild.n = coins.length;
  }
  rebuild.n = -1;

  /* ---------- placement ---------- */
  safe('city-coins', () => {
    if (!C || !NAV.clearAround) return;
    const Rr = C.route, N = Rr.length, pts = [];
    const nearRamp = (x, z) => ramps.some(r => { const dx = x - r.x, dz = z - r.z, lx = dx * r.fx + dz * r.fz, lz = dx * r.rx + dz * r.rz; return lx > -4 && lx < r.L + 2 && Math.abs(lz) < r.W / 2 + 1.4; });
    for (let i = 2; i < N; i += 4) { const p = Rr[i]; if (!nearRamp(p[0], p[1]) && NAV.clearAround(p[0], p[1], .9)) pts.push(p); }
    const rnd = lcg(777), extra = [];
    for (let n = 0; n < 4000 && extra.length < 46; n++) {
      const x = C.minX + 4 + rnd() * (C.maxX - C.minX - 8), z = C.minZ + 4 + rnd() * (C.maxZ - C.minZ - 8);
      if (!NAV.clearAround(x, z, 1.6) || nearRamp(x, z)) continue;
      if (pts.concat(extra).some(p => Math.hypot((p[0] || p.x) - x, (p[1] || p.z) - z) < 8)) continue;
      extra.push([x, z]);
    }
    pts.concat(extra).forEach(p => addCoin(p[0], p[1], gy(p[0], p[1]) + LIFT, 'city'));
    /* arcs over the ramps: reward for jumping */
    for (const r of ramps) { for (let k2 = 0; k2 < 4; k2++) { const l = r.L + 2 + k2 * 2.6; addCoin(r.x + r.fx * l, r.z + r.fz * l, C.g + r.H + 1.1 + Math.sin(k2 / 3 * Math.PI) * 1.6, 'city'); } }
  });
  (function waitPark() {
    if (!window.parkReady || !window.parkHeightAt) { setTimeout(waitPark, 500); return; }
    safe('park-coins', () => {
      const STEP = 1.25, MIN = -90, N = 145, hs = new Float32Array(N * N);
      for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const h = window.parkHeightAt(MIN + c * STEP, MIN + r * STEP); hs[r * N + c] = h === null ? NaN : h; }
      const ok = (c, r) => c >= 0 && r >= 0 && c < N && r < N && Number.isFinite(hs[r * N + c]) && hs[r * N + c] >= 5.29;
      const seen = new Uint8Array(N * N), q = []; const sc0 = Math.round((-8 - MIN) / STEP), sr0 = sc0;
      if (ok(sc0, sr0)) { seen[sr0 * N + sc0] = 1; q.push([sc0, sr0]); }
      for (let i = 0; i < q.length; i++) { const [c, r] = q[i], h0 = hs[r * N + c]; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const nc = c + dc, nr = r + dr; if (!ok(nc, nr) || seen[nr * N + nc]) continue; if (Math.abs(hs[nr * N + nc] - h0) > .55) continue; seen[nr * N + nc] = 1; q.push([nc, nr]); } }
      const flat = (c, r) => { if (!ok(c, r) || !seen[r * N + c]) return false; const h = hs[r * N + c]; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2]]) { const nc = c + dc, nr = r + dr; if (!ok(nc, nr) || !seen[nr * N + nc] || Math.abs(hs[nr * N + nc] - h) > .3) return false; } return true; };
      const rnd = lcg(424242); let strings = 0;
      for (let n = 0; n < 3000 && strings < 14; n++) {
        const c = 4 + (rnd() * (N - 8)) | 0, r = 4 + (rnd() * (N - 8)) | 0; if (!flat(c, r)) continue;
        const a = rnd() * 6.283, pos = []; let good = true;
        for (let k2 = 0; k2 < 5; k2++) { const x = MIN + c * STEP + Math.cos(a) * k2 * 2.5, z = MIN + r * STEP + Math.sin(a) * k2 * 2.5, cc = Math.round((x - MIN) / STEP), rr = Math.round((z - MIN) / STEP); if (!flat(cc, rr)) { good = false; break; } pos.push([x, z]); }
        if (!good) continue;
        if (coins.some(o => o.zone === 'park' && Math.hypot(o.x - pos[0][0], o.z - pos[0][1]) < 14)) continue;
        pos.forEach(p => addCoin(p[0], p[1], H(p[0], p[1]) + LIFT, 'park')); strings++;
      }
      window.parkCoinStrings = strings;
    });
  })();
  /* other workers (W2) may add their own coin trails: window.addCoinTrail([[x,z],...], zoneId) */
  window.addCoinTrail = function (pts, zone) { pts.forEach(p => addCoin(p[0], p[1], gy(p[0], p[1]) + LIFT, zone || 'world')); };

  /* ---------- pickup (60 Hz) ---------- */
  GAME.hook('step', () => {
    if (!coins.length) return;
    const now = performance.now() / 1000;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (!c.on) { if (now - c.t > 120) c.on = 1; else continue; }
      const dx = S.x - c.x, dz = S.z - c.z;
      if (dx * dx + dz * dz < 2.9 && Math.abs(S.y + LIFT - c.y) < 1.9) {
        c.on = 0; c.t = now; combo = (now - lastPick < 2.2) ? Math.min(5, combo + 1) : 1; lastPick = now;
        const v = 2 * combo; GAME.emit('reward', { cash: v, reason: 'coin' }); if (window.pop) pop('+$' + v + (combo > 1 ? '  x' + combo : ''), 650);
        GAME.emit('coin', { value: v, combo, x: c.x, y: c.y, z: c.z, zone: c.zone });
      }
    }
  }, 40);

  /* ---------- visuals (once per rendered frame) ---------- */
  const dummy = new T.Object3D();
  GAME.hook('frame', () => {
    if (rebuild.n !== coins.length) { if (!coins.length) return; rebuild(); }
    const now = performance.now() / 1000;
    for (const z in groups) {
      const g = groups[z], near = Math.hypot(S.x - g.cx, S.z - g.cz) < g.rad;
      if (g.mesh.visible !== near) g.mesh.visible = near;
      if (!near) continue;
      const idx = g.idx, mesh = g.mesh;
      for (let j = 0; j < idx.length; j++) {
        const c = coins[idx[j]]; let s = 1, y = c.y + Math.sin(now * 2.4 + c.ph) * .06, ry = now * 2.6 + c.ph;
        if (!c.on) { const a = now - c.t; if (a < .3) { s = 1 + a * 2.2 * (1 - a / .3) + (a < .12 ? 0 : -(a - .12) * 5); y += a * 3.5; ry += a * 18; s = Math.max(0, s); } else s = 0; }
        dummy.position.set(c.x, y, c.z); dummy.rotation.set(0, ry, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); mesh.setMatrixAt(j, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }, 42);
  window.COINS = { count: () => coins.length, collected: () => coins.filter(c => !c.on).length, rebuild, groups };
})();
