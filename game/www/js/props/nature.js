/* PROPS — trees, bush, rock (W10). Foliage uses vertex-coloured merged blobs (tint-able per instance via opts.tint / list[i].c). */
(function () {
  const P = window.PROPS, K = P.kit, T = K.T, PI = Math.PI, at = K.at;
  const seg = (lod, hi, lo) => (lod ? lo : hi);
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  /* lumpy blob with noise displacement and vertical gradient (darker underneath) baked into vertex colours */
  function blob(r, detail, seed, sy, base, bottomK) {
    const g = new T.IcosahedronGeometry(r, detail), p = g.attributes.position, R = rng(seed), ph = [R() * 6, R() * 6, R() * 6];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + .22 * Math.sin(x * 3.3 / r * 1.2 + ph[0]) * Math.cos(z * 3.1 / r * 1.2 + ph[1]) + .12 * Math.sin(y * 4.1 / r + ph[2]); p.setXYZ(i, x * n, y * n * (sy || .85), z * n); }
    g.computeVertexNormals(); return g;
  }
  const shade = (hex, k) => { const c = new T.Color(hex); c.multiplyScalar(k); return c.getHex(); };
  function canopy(b, parts, hex, lod, seed) {
    parts.forEach((q, i) => { const g = blob(q[3], lod ? 1 : 2, seed + i * 17, .82), c = new T.Color(hex);
      const col = []; const p = g.attributes.position; for (let v = 0; v < p.count; v++) { const k = .62 + .5 * Math.max(0, Math.min(1, (p.getY(v) / q[3] + .9) / 1.8)) + (Math.sin(v * 12.9 + seed) * .04); col.push(c.r * k, c.g * k, c.b * k); }
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      // write colours through add(): tint = per-vertex, so pass the geometry's own colour by baking into a temp builder entry
      const tmp = g; const m = at(q[0], q[1], q[2], 0, i, 0); bakeColor(b, tmp, 'leaf', m);
    });

  }
  /* add geometry keeping its own 'color' attribute (Builder.add takes a single tint, so write after the fact) */
  function bakeColor(b, g, key, m) {
    const P0 = b.parts[key], before = P0 ? P0.col.length : 0; b.add(g, key, m);
    const P1 = b.parts[key], ca = g.attributes.color; let o = before;
    for (let i = 0; i < ca.count; i++) { P1.col[o++] = ca.getX(i); P1.col[o++] = ca.getY(i); P1.col[o++] = ca.getZ(i); }
  }
  const trunk = (b, h, r0, r1, lod, hex) => {
    b.lathe('bark', [[r0 * 1.7, 0], [r0 * 1.35, .18], [r0, .55], [(r0 + r1) / 2, h * .5], [r1, h]], seg(lod, 9, 5));
  };

  P.register('tree_broadleaf', (b, o, lod) => {
    const R = rng(o.seed || 7), hex = 0x58903a;
    trunk(b, 3.6, .3, .17, lod);
    if (!lod) { b.tube('bark', [[0, 3, 0], [.5, 4.0, .3], [.9, 4.8, .5]], .1, 6, 5); b.tube('bark', [[0, 3.2, 0], [-.6, 4.2, -.2], [-1.1, 5.1, -.5]], .1, 6, 5); b.tube('bark', [[0, 3.4, 0], [.1, 4.6, -.6], [.2, 5.6, -.9]], .09, 6, 5); }
    const parts = lod ? [[0, 5.3, 0, 2.3], [.9, 4.4, .5, 1.5]] : [[0, 5.9, 0, 2.0], [1.3, 5.0, .6, 1.5], [-1.2, 5.3, -.6, 1.55], [.1, 4.5, -1.4, 1.3], [-.2, 4.6, 1.3, 1.3], [.9, 6.5, -.7, 1.2], [-.8, 6.6, .6, 1.15]];
    canopy(b, parts, hex, lod, 5);
  }, { shape: 'circle', w: .7, h: 8, solid: true });

  P.register('tree_pine', (b, o, lod) => {
    trunk(b, 2.2, .26, .13, lod);
    const tiers = lod ? 4 : 7, c = new T.Color(0x2f6a3a);
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), r = 1.55 * (1 - t * .78) + .12, y = 1.5 + t * 6.2, h = 1.7 - t * .5;
      const g = new T.ConeGeometry(r, h, seg(lod, 12, 7), 1).toNonIndexed(); const p = g.attributes.position, col = [];
      for (let v = 0; v < p.count; v++) { const yy = p.getY(v) / h + .5, k = .55 + .55 * yy + Math.sin(v * 7.1 + i) * .04; col.push(c.r * k, c.g * k, c.b * k); const a = Math.atan2(p.getZ(v), p.getX(v)); if (yy < .1) p.setY(v, p.getY(v) - Math.abs(Math.sin(a * 6 + i)) * .1); }
      g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); bakeColor(b, g, 'leaf', at(0, y + h / 2, 0, 0, i * .7, 0));
    }

  }, { shape: 'circle', w: .55, h: 9, solid: true });

  P.register('tree_palm', (b, o, lod) => {
    const H = 7, pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push([Math.sin(t * 1.6) * .6, t * H, Math.sin(t * 3) * .15]); }
    // ringed tapered trunk along a curve
    const curve = new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2]))), segs = seg(lod, 22, 8), radial = seg(lod, 8, 5);
    const g = new T.TubeGeometry(curve, segs, .2, radial, false), pa = g.attributes.position, n = new T.Vector3();
    const ring = radial + 1;
    for (let i = 0; i < pa.count; i++) { const row = Math.floor(i / ring), t = row / segs, c = curve.getPoint(t); n.set(pa.getX(i) - c.x, pa.getY(i) - c.y, pa.getZ(i) - c.z); const k = (1.35 - t * .65) * (1 + .1 * Math.sin(row * 2.6)) ; pa.setXYZ(i, c.x + n.x * k, c.y + n.y * k, c.z + n.z * k); }
    g.computeVertexNormals(); b.add(g, 'barkLt');
    const top = curve.getPoint(1); const fronds = seg(lod, 11, 7);
    for (let f = 0; f < fronds; f++) {
      const a = f / fronds * PI * 2, droop = .5 + (f % 3) * .22, len = 3.2 + (f % 2) * .5;
      const fg = new T.PlaneGeometry(.9, len, 2, seg(lod, 8, 4)), p = fg.attributes.position, col = [];
      for (let v = 0; v < p.count; v++) { const u = p.getY(v) / len + .5, w = p.getX(v), taper = Math.sin(Math.min(1, u * 1.1) * PI * .85 + .25) * 1; p.setXYZ(v, w * Math.max(.05, taper) * (lod ? 1.3 : 1), u * len, -droop * u * u * 1.7 + (Math.abs(w) * .3)); const gl = .55 + .45 * (1 - u * .6); col.push(.2 * gl + (f % 2) * .03, .52 * gl, .16 * gl); }
      fg.setAttribute('color', new T.Float32BufferAttribute(col, 3)); fg.computeVertexNormals();
      bakeColor(b, fg, 'leafCard', new T.Matrix4().makeTranslation(top.x, top.y - .05, top.z).multiply(new T.Matrix4().makeRotationY(a)).multiply(new T.Matrix4().makeRotationX(PI / 2 - .55 - (f % 3) * .08)));
    }

    for (let i = 0; i < (lod ? 0 : 3); i++) b.sph('barkLt', .13, 6, 5, top.x + Math.cos(i * 2.1) * .14, top.y - .15, top.z + Math.sin(i * 2.1) * .14);   // coconut cluster
  }, { shape: 'circle', w: .8, h: 8, solid: true });

  P.register('bush', (b, o, lod) => {
    const parts = lod ? [[0, .45, 0, .62]] : [[0, .5, 0, .55], [.5, .38, .2, .38], [-.45, .38, -.15, .4], [.1, .34, -.5, .34], [-.1, .36, .5, .33]];
    canopy(b, parts, 0x4a8a3a, lod, 11);
  }, { shape: 'circle', w: 1.4, h: 1, solid: false });

  P.register('rock', (b, o, lod) => {
    const R = rng(o.seed || 3), g = new T.IcosahedronGeometry(.62, lod ? 0 : 2), p = g.attributes.position, ph = [R() * 9, R() * 9, R() * 9];
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + .28 * Math.sin(x * 5 + ph[0]) * Math.cos(z * 4 + ph[1]) + .14 * Math.sin(y * 7 + ph[2]); p.setXYZ(i, x * n * 1.2, Math.max(y * n * .85, -.12), z * n); }
    g.computeVertexNormals(); const col = [], base = new T.Color(0x8a8780);
    for (let v = 0; v < p.count; v++) { const k = .72 + .45 * Math.max(0, p.getY(v) / .5) + Math.sin(Math.floor(v / 3) * 3.7) * .1; col.push(base.r * k, base.g * k, base.b * (k * .98)); }
    g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); bakeColor(b, g, 'rock', at(0, .3, 0));
    if (!lod) { const g2 = new T.IcosahedronGeometry(.28, 1); g2.computeVertexNormals(); const c2 = []; for (let v = 0; v < g2.attributes.position.count; v++) c2.push(.5, .5, .48); g2.setAttribute('color', new T.Float32BufferAttribute(c2, 3)); bakeColor(b, g2, 'rock', at(.65, .1, .3, 0, 1, 0, 1, .7, 1)); }
  }, { shape: 'circle', w: 1.4, h: .9, solid: true });
})();
