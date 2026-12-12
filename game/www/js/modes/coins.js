/* Collectible coins in the city and the skatepark (with pickup combo).
   OWNER: W6 Game Modes Developer.  (Phase-0 split of v2.9 polish.js section 3)
   Contract: window.coinList; emits 'coin' {value, combo}. */
(function () {
  'use strict';
  const C = window.CITY, NAV = window.CITYNAV || {};
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('coins:' + n, e); } };
  const ramps = window.cityRamps || [];
  const coins = []; window.coinList = coins; let coinMesh = null, combo = 0, lastPick = -9;
  function addCoin(x, z, y) { coins.push({ x, z, y, on: 1, t: 0, ph: coins.length * .7 }); }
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
    pts.concat(extra).forEach(p => addCoin(p[0], p[1], C.g + 1.0));
    for (const r of ramps) { for (let k2 = 0; k2 < 4; k2++) { const l = r.L + 2 + k2 * 2.6; addCoin(r.x + r.fx * l, r.z + r.fz * l, C.g + r.H + 1.2 + Math.sin(k2 / 3 * Math.PI) * 1.6); } }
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
        if (coins.some(o => Math.hypot(o.x - pos[0][0], o.z - pos[0][1]) < 14)) continue;
        pos.forEach(p => addCoin(p[0], p[1], H(p[0], p[1]) + 1.0)); strings++;
      }
      window.parkCoinStrings = strings;
      buildCoinMesh();
    });
  })();
  function buildCoinMesh() {
    if (coinMesh) { sc.remove(coinMesh); coinMesh.dispose(); }
    if (!coins.length) return;
    const g = new T.CylinderGeometry(.42, .42, .09, 18); g.rotateX(Math.PI / 2);
    coinMesh = new T.InstancedMesh(g, new T.MeshStandardMaterial({ color: 0xffc933, emissive: 0xb87400, emissiveIntensity: .7, metalness: .3, roughness: .35 }), coins.length);
    coinMesh.frustumCulled = false; coinMesh.castShadow = false; sc.add(coinMesh);
  }
  safe('coin-mesh', buildCoinMesh);
  const dummy = new T.Object3D();
  GAME.hook('step', () => {
    if (!coinMesh || coinMesh.count !== coins.length) { buildCoinMesh(); if (!coinMesh) return; }
    const now = performance.now() / 1000;
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i];
      if (!c.on) { if (now - c.t > 120) c.on = 1; else { dummy.scale.setScalar(0); dummy.position.set(c.x, c.y, c.z); dummy.updateMatrix(); coinMesh.setMatrixAt(i, dummy.matrix); continue; } }
      const dx = S.x - c.x, dz = S.z - c.z;
      if (dx * dx + dz * dz < 2.9 && Math.abs(S.y + .9 - c.y) < 2.3) {
        c.on = 0; c.t = now; combo = (now - lastPick < 2.2) ? Math.min(5, combo + 1) : 1; lastPick = now;
        const v = 2 * combo; GAME.emit('reward', { cash: v, reason: 'coin' }); pop('+$' + v + (combo > 1 ? '  x' + combo : ''), 650);
        GAME.emit('coin', { value: v, combo, x: c.x, y: c.y, z: c.z });
        dummy.scale.setScalar(0);
      } else dummy.scale.setScalar(1);
      dummy.position.set(c.x, c.y + Math.sin(now * 2.4 + c.ph) * .12, c.z); dummy.rotation.set(0, now * 3 + c.ph, 0); dummy.updateMatrix(); coinMesh.setMatrixAt(i, dummy.matrix);
    }
    dummy.rotation.set(0, 0, 0);
    coinMesh.instanceMatrix.needsUpdate = true;
  }, 40);
})();
