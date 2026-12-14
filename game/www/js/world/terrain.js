/* Terrain + world height function H(x,z).
   OWNER: W2 World Designer.  (Phase-0 split of v2.9 world.js)
   Contract: global H(x,z) -> ground height used by physics (city > park > terrain priority). */
/* ---------- WORLD: link road (park <-> city) data + queries (built by link-road.js, used by H) ----------
   The road leaves the park floor (y 7.1) through a gap in the hedge wall on the east side, runs down an embankment
   and joins the open west plaza of the city (y 5.9). Everything physical lives in this file so H(x,z) is exact. */
window.WORLD = (function () {
  const CP = [[52, 22], [66, 22], [78, 22.6], [90, 20.4], [100, 15], [108, 8.5], [118, 4], [128, 2.5]];
  const ROAD_HALF = 4.6, WALK_HALF = 7.3, RAIL_LAT = 7.75, PLATEAU = 9.5, SLOPE_W = 17;
  const Y0 = 7.105, Y1 = 5.905, X_RAMP0 = 66, X_RAMP1 = 98;           // park floor -> city ground, smooth
  /* Catmull-Rom through CP, resampled every 1 m */
  const dense = [];
  for (let i = 0; i < CP.length - 1; i++) {
    const p0 = CP[Math.max(0, i - 1)], p1 = CP[i], p2 = CP[i + 1], p3 = CP[Math.min(CP.length - 1, i + 2)];
    for (let t = 0; t < 1; t += .05) {
      const t2 = t * t, t3 = t2 * t;
      dense.push([.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        .5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]);
    }
  }
  dense.push(CP[CP.length - 1]);
  const X = [], Z = [], Y = [], TX = [], TZ = [], SS = [];
  { let acc = 0, next = 0, s = 0; X.push(dense[0][0]); Z.push(dense[0][1]);
    for (let i = 1; i < dense.length; i++) { const dx = dense[i][0] - dense[i - 1][0], dz = dense[i][1] - dense[i - 1][1], l = Math.hypot(dx, dz); acc += l;
      while (acc >= next + 1) { next += 1; const f = 1 - (acc - next) / l; X.push(dense[i - 1][0] + dx * f); Z.push(dense[i - 1][1] + dz * f); } } }
  const N = X.length;
  for (let i = 0; i < N; i++) {
    const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1), dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz) || 1;
    TX.push(dx / l); TZ.push(dz / l); SS.push(i);
    Y.push(Y0 + (Y1 - Y0) * sm(X_RAMP0, X_RAMP1, X[i]));
  }
  const q = { d: 1e9, lat: 0, y: 0, s: 0 };
  /* nearest point on the road centre line: fills q (no allocation). returns q */
  function query(x, z) {
    q.d = 1e9;
    if (x < 40 || x > 140 || z < -12 || z > 50) return q;
    let bi = 0, bd = 1e18;
    for (let i = 0; i < N; i++) { const dx = x - X[i], dz = z - Z[i], d2 = dx * dx + dz * dz; if (d2 < bd) { bd = d2; bi = i; } }
    const i0 = Math.max(0, Math.min(N - 2, bi - (((x - X[bi]) * TX[bi] + (z - Z[bi]) * TZ[bi]) < 0 ? 1 : 0)));
    const ax = X[i0], az = Z[i0], bx = X[i0 + 1], bz = Z[i0 + 1], ex = bx - ax, ez = bz - az, el = ex * ex + ez * ez;
    let t = ((x - ax) * ex + (z - az) * ez) / el; t = Math.max(0, Math.min(1, t));
    const cx = ax + ex * t, cz = az + ez * t, dx = x - cx, dz = z - cz;
    q.d = Math.hypot(dx, dz); q.lat = (dz * ex - dx * ez) / Math.sqrt(el); // + = right of travel direction
    q.y = Y[i0] + (Y[i0 + 1] - Y[i0]) * t; q.s = i0 + t;
    return q;
  }
  /* terrain carve: blend ground toward the road level around the road (embankment) */
  function carve(x, z, h) {
    const r = query(x, z); if (r.d > PLATEAU + SLOPE_W) return h;
    const w = 1 - sm(PLATEAU, PLATEAU + SLOPE_W, r.d); return h * (1 - w) + (r.y - .12) * w;
  }
  /* ground height of the road, curbs, sidewalk and guard-rail walls (null = not on the road structure) */
  function surface(x, z) {
    if (x < 66.5) return null;
    const r = query(x, z); if (r.d > RAIL_LAT + .3) return null;
    const a = Math.abs(r.lat);
    if (r.s < 1 && x < 67) return null;
    if (a <= ROAD_HALF) return r.y;
    if (a <= ROAD_HALF + .2) return r.y + .15 * (a - ROAD_HALF) / .2;       // curb face (rideable bevel)
    if (a <= WALK_HALF) return r.y + .15;                                      // sidewalk
    if (a >= RAIL_LAT - .12 && a <= RAIL_LAT + .12 && r.s < N - 6 && W.railed(r.s, r.lat)) return r.y + 1.15;   // guard rail (solid)
    return a <= WALK_HALF + .5 ? r.y + .15 : null;
  }
  const W = { CP, N, X, Z, Y, TX, TZ, ROAD_HALF, WALK_HALF, RAIL_LAT, PLATEAU, SLOPE_W, query, carve, surface, railed: () => false, railL: null, railR: null };
  return W;
})();
const H0raw = (x, z) => (7 * Math.sin(x * .035 + 1) * Math.cos(z * .03) + 4 * Math.sin(x * .08) * Math.sin(z * .07) + 3) * sm(40, 85, Math.hypot(x, z));
/* terrain is levelled around the city so the streets sit on flat ground (no hills poking through).
   v3: the levelling now also blends smoothly on the park side (v2.9 had a 9 m cliff wall at x = 88). */
const FLAT_Y = 5.82;
const H0b = (x, z) => { const h = H0raw(x, z); const dx = Math.max(88 - x, x - 232, 0), dz = Math.max(-92 - z, z - 62, 0); const w = 1 - sm(0, 34, Math.hypot(dx, dz)); return h * (1 - w) + FLAT_Y * w; };
/* harbour basin south of the city: the levelled plateau (y 5.82) drops to the sea bed (y -1.6) between z 66 and 82 */
const SEA_Y = -1.6;
/* ESP Summit Park site: flat pad (y 5.85) with graded edges, a lake basin to the west and a service road from the link road */
const SUMMIT = { x0: -132, x1: 32, z0: -246, z1: -129, fall: 18, y: 5.85, cx: -60, cz: -188 };
const LAKE = { x: -214, z: -190, r: 24, fall: 26, y: 1.6, water: 3.3 };
const TRAIL = [[92, 18], [93, -20], [92, -70], [84, -118], [64, -152], [44, -184], [30, -190]], TRAIL_HALF = 7, TRAIL_FALL = 15;
const trailD = (x, z) => { if (x < 15 || x > 115 || z < -205 || z > 30) return 1e9; let best = 1e18;
  for (let i = 0; i < TRAIL.length - 1; i++) { const a = TRAIL[i], b = TRAIL[i + 1], ex = b[0] - a[0], ez = b[1] - a[1]; let t = ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - a[0] - ex * t, dz = z - a[1] - ez * t, d2 = dx * dx + dz * dz; if (d2 < best) best = d2; } return Math.sqrt(best); };
const H0 = (x, z) => {
  let h = H0b(x, z);
  if (z > 62 && x > 70 && x < 270) { const w = sm(66, 82, z) * (1 - sm(0, 26, Math.max(96 - x, x - 236, 0))); h = h * (1 - w) + SEA_Y * w; }
  if (z < -105 && x < 60) {
    const dx = Math.max(SUMMIT.x0 - x, x - SUMMIT.x1, 0), dz = Math.max(SUMMIT.z0 - z, z - SUMMIT.z1, 0), w = 1 - sm(0, SUMMIT.fall, Math.hypot(dx, dz)); if (w > 0) h = h * (1 - w) + SUMMIT.y * w;
    const d = Math.hypot(x - LAKE.x, z - LAKE.z), wl = 1 - sm(LAKE.r, LAKE.r + LAKE.fall, d); if (wl > 0) h = h * (1 - wl) + LAKE.y * wl;
  }
  if (x > 15 && z > -205) { const d = trailD(x, z); if (d < TRAIL_HALF + TRAIL_FALL) { const w = 1 - sm(TRAIL_HALF, TRAIL_HALF + TRAIL_FALL, d); h = h * (1 - w) + SUMMIT.y * w; } }
  return WORLD.carve(x, z, h);
};
/* legacy v1 park ramps (only used when the S-Mart park model is missing) */
const rm = [[12, -8, 0, 7, 4, 1.5, 0x8d9096], [-20, -14, PI / 2, 16, 9, 5, 0xb98a52], [-4, 22, PI, 6, 5, 2.6, 0x8d9096], [22, 18, -PI / 2, 8, 4, 1.8, 0x8d9096], [0, -30, 0, 12, 6, 3.2, 0xb98a52]];
function Hbase(x, z) {
  if (window.cityHeightAt) { const ch = window.cityHeightAt(x, z); if (Number.isFinite(ch)) return ch; }
  { const zh = WORLD.surface(x, z); if (zh !== null) return zh; }
  if (window.zoneHeightAt) { const zh = window.zoneHeightAt(x, z); if (Number.isFinite(zh)) return zh; }
  if (window.parkHeightAt) { const ph = window.parkHeightAt(x, z); if (Number.isFinite(ph)) return ph; }
  let h = H0(x, z);
  for (const r of rm) { const c = Math.cos(r[2]), s = Math.sin(r[2]), dx = x - r[0], dz = z - r[1], lx = dx * c - dz * s, lz = dx * s + dz * c; if (lx >= 0 && lx <= r[3] && Math.abs(lz) < r[4] / 2) { const t = lx / r[3]; h += r[5] * t * t; } }
  return h;
}
/* H(x,z): base ground (city > road/harbour surface > park > terrain) folded with the analytic ride surfaces
   (GAME.world.addSurface contract: quarter pipes, banks, kickers ... registered by W2/W10). */
function H(x, z) {
  const b = Hbase(x, z), W = GAME.world;
  if (!W.surfaces || W.surfaces.length === 0) return b;
  const s = W.surfaceAt(x, z);
  return s !== null && s.y > b ? s.y : b;
}
{
  const g = new T.PlaneGeometry(600, 600, 180, 180); g.rotateX(-PI / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), c = new T.Color;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i); P.setY(i, H0(x, z));
    const n = .5 + .5 * Math.sin(x * .21) * Math.cos(z * .17) + .2 * Math.sin(x * .9 + z * .7); c.setRGB(.2 + .25 * n, .38 + .1 * n, .1 + .03 * n); { const dd = 1 - sm(120, 330, Math.hypot(x - SUMMIT.cx, z - SUMMIT.cz)); if (dd > 0) { const g = .62 + .12 * n; c.r += (g + .08 - c.r) * dd * .85; c.g += (g * .86 - c.g) * dd * .85; c.b += (.34 + .05 * n - c.b) * dd * .85; } } C.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(C, 3)); g.computeVertexNormals();
  const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, map: nt('#ffffff', 70), roughness: 1 })); m.receiveShadow = true; m.name = 'Terrain'; sc.add(m);
  const a = new T.Mesh(new T.CircleGeometry(40, 48), new T.MeshStandardMaterial({ map: nt('#6a6e75', 22), roughness: .92 })); a.rotation.x = -PI / 2; a.position.y = .03; a.receiveShadow = true; a.name = 'LegacyParkPad'; sc.add(a);
}
