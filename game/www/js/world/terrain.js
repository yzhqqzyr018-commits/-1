/* Terrain + world height function H(x,z).
   OWNER: W2 World Designer.  (Phase-0 split of v2.9 world.js)
   Contract: global H(x,z) -> ground height used by physics (city > park > terrain priority). */
const H0raw = (x, z) => (7 * Math.sin(x * .035 + 1) * Math.cos(z * .03) + 4 * Math.sin(x * .08) * Math.sin(z * .07) + 3) * sm(40, 85, Math.hypot(x, z));
/* terrain is levelled around the city so the streets sit on flat ground (no hills poking through) */
const FLAT_Y = 5.82;
const H0 = (x, z) => { const h = H0raw(x, z); if (x < 88) return h; const dx = Math.max(88 - x, x - 232, 0), dz = Math.max(-92 - z, z - 62, 0); const w = 1 - sm(0, 34, Math.hypot(dx, dz)); return h * (1 - w) + FLAT_Y * w; };
/* legacy v1 park ramps (only used when the S-Mart park model is missing) */
const rm = [[12, -8, 0, 7, 4, 1.5, 0x8d9096], [-20, -14, PI / 2, 16, 9, 5, 0xb98a52], [-4, 22, PI, 6, 5, 2.6, 0x8d9096], [22, 18, -PI / 2, 8, 4, 1.8, 0x8d9096], [0, -30, 0, 12, 6, 3.2, 0xb98a52]];
function H(x, z) {
  if (window.cityHeightAt) { const ch = window.cityHeightAt(x, z); if (Number.isFinite(ch)) return ch; }
  if (window.parkHeightAt) { const ph = window.parkHeightAt(x, z); if (Number.isFinite(ph)) return ph; }
  let h = H0(x, z);
  for (const r of rm) { const c = Math.cos(r[2]), s = Math.sin(r[2]), dx = x - r[0], dz = z - r[1], lx = dx * c - dz * s, lz = dx * s + dz * c; if (lx >= 0 && lx <= r[3] && Math.abs(lz) < r[4] / 2) { const t = lx / r[3]; h += r[5] * t * t; } }
  return h;
}
{
  const g = new T.PlaneGeometry(600, 600, 180, 180); g.rotateX(-PI / 2);
  const P = g.attributes.position, C = new Float32Array(P.count * 3), c = new T.Color;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), z = P.getZ(i); P.setY(i, H0(x, z));
    const n = .5 + .5 * Math.sin(x * .21) * Math.cos(z * .17) + .2 * Math.sin(x * .9 + z * .7); c.setRGB(.2 + .25 * n, .38 + .1 * n, .1 + .03 * n); C.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new T.BufferAttribute(C, 3)); g.computeVertexNormals();
  const m = new T.Mesh(g, new T.MeshStandardMaterial({ vertexColors: true, map: nt('#ffffff', 70), roughness: 1 })); m.receiveShadow = true; m.name = 'Terrain'; sc.add(m);
  const a = new T.Mesh(new T.CircleGeometry(40, 48), new T.MeshStandardMaterial({ map: nt('#6a6e75', 22), roughness: .92 })); a.rotation.x = -PI / 2; a.position.y = .03; a.receiveShadow = true; a.name = 'LegacyParkPad'; sc.add(a);
}
