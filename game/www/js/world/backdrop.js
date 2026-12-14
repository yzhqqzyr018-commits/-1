/* Mountain backdrop: ring of low-poly snow-capped peaks (vertex colours, one draw call).
   window.BACKDROP.build({radius, scale}) -> THREE.Group  (W4 can bake it into the sky cubemap: build() with no args = real size, 1.5-3 km).
   Shipped option: W4's sky-cubemap bake (no near copy). OWNER: W2 */
(function () {
  'use strict';
  const T = THREE;
  const snow = new T.Color(0xf4f6fa), rock = new T.Color(0x7d7f86), pine = new T.Color(0x3f5a3a), haze = new T.Color(0xb9cfe6);
  function build(o) {
    o = o || {}; const R = o.radius || 2200, S = o.scale || 1, rnd = lcg(o.seed || 4242), pos = [], col = [], idx = [];
    const N = 34; const c = new T.Color();
    for (let i = 0; i < N; i++) {
      const a = (i + rnd() * .6) / N * Math.PI * 2, d = R * (.8 + rnd() * .4), H = (300 + rnd() * 600) * S * (R * S === R ? 1 : 1), Wd = (260 + rnd() * 360) * S * (R / 2200 > .5 ? 1 : 1);
      const cx = Math.cos(a) * d, cz = Math.sin(a) * d, ux = -Math.sin(a), uz = Math.cos(a), base = pos.length / 3;
      const RINGS = 5, SEG = 9;
      pos.push(cx, H, cz); { const hz = 1; c.copy(snow); col.push(c.r, c.g, c.b); }
      for (let r = 1; r <= RINGS; r++) for (let s = 0; s < SEG; s++) {
        const t = r / RINGS, ang = s / SEG * Math.PI * 2 + rnd() * .35, rad = Wd * t * (.75 + rnd() * .5), jag = (1 - t) * H * .08 * (rnd() - .5);
        const x = cx + Math.cos(ang) * rad * ux * .9 + Math.cos(ang) * rad * .6 * Math.cos(a) + Math.sin(ang) * rad * ux * .5, z = cz + Math.cos(ang) * rad * uz * .9 + Math.sin(ang) * rad * .6 * Math.sin(a) + Math.sin(ang) * rad * uz * .5;
        const y = H * (1 - t) * (1 - t * .15) + jag - (t === 1 ? H * .02 : 0); pos.push(x, Math.max(-20 * S, y), z);
        const k = Math.max(0, y) / H; if (k > .55 - (rnd() * .06)) c.copy(snow); else if (k > .22) c.copy(rock).lerp(snow, (k - .22) * .15); else c.copy(pine).lerp(rock, k / .22 * .5);
        c.lerp(haze, Math.min(.55, .25 + (1 - k) * .3)); col.push(c.r, c.g, c.b);
      }
      for (let s = 0; s < SEG; s++) idx.push(base, base + 1 + s, base + 1 + (s + 1) % SEG);
      for (let r = 1; r < RINGS; r++) for (let s = 0; s < SEG; s++) { const a0 = base + 1 + (r - 1) * SEG + s, a1 = base + 1 + (r - 1) * SEG + (s + 1) % SEG, b0 = a0 + SEG, b1 = a1 + SEG; idx.push(a0, b0, a1, a1, b0, b1); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide })); m.frustumCulled = false; m.renderOrder = -5; m.name = 'Mountains';
    const grp = new T.Group(); grp.name = 'MountainBackdrop'; grp.add(m); return grp;
  }
  window.BACKDROP = { build };
  /* W4 bakes BACKDROP.build() into the sky cubemap (render.js) and re-bakes on 'world:backdrop'. No near copy is added any more (it would double the mountains). */
  setTimeout(() => GAME.emit('world:backdrop', {}), 1200);
})();
