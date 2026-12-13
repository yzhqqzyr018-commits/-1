/* PROPS — parked cars (W10): sedan, hatchback, van. Bodies are LOFTED from cross-sections (rounded superellipse rings) so
   they have a real bevelled shape; separate dark tinted glass, pillars, roof panel, wheel arches, rims, lamps (emissive),
   bumpers, mirrors, plates. ~1.8-2.6k tris hi, ~600 lo. Paint: opts.color (hex) -> shared '#rrggbb' material. */
(function () {
  const P = window.PROPS, K = P.kit, T = K.T, PI = Math.PI, at = K.at;
  const seg = (lod, hi, lo) => (lod ? lo : hi);
  const hex6 = (n) => '#' + ('000000' + (n >>> 0).toString(16)).slice(-6);

  /* sections: [z, halfWidth, yBottom, yTop]; ring = superellipse (n = squareness) */
  function loft(sections, ringN, n, capEnds) {
    const rows = sections.length, R = ringN, pos = [], idx = [];
    for (let j = 0; j < rows; j++) {
      const [z, hw, y0, y1] = sections[j], yc = (y0 + y1) / 2, hh = (y1 - y0) / 2;
      for (let i = 0; i < R; i++) {
        const a = i / R * PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(hw * Math.sign(c) * Math.pow(Math.abs(c), 2 / n), yc + hh * Math.sign(s) * Math.pow(Math.abs(s), 2 / n), z);
      }
    }
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < R; i++) {
      const a = j * R + i, b = j * R + (i + 1) % R, c = (j + 1) * R + i, d = (j + 1) * R + (i + 1) % R;
      idx.push(a, b, c, b, d, c);
    }
    if (capEnds) for (const [j, flip] of [[0, true], [rows - 1, false]]) {
      const [z, , y0, y1] = sections[j], ci = pos.length / 3; pos.push(0, (y0 + y1) / 2, z);
      for (let i = 0; i < R; i++) { const a = j * R + i, b = j * R + (i + 1) % R; if (flip) idx.push(ci, b, a); else idx.push(ci, a, b); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // planar-ish uv so textured paint materials would not break
    return g;
  }
  const quadLoop = (b, key, pts) => { // flat polygon (convex) double-faced helper
    const g = new T.BufferGeometry(), p = []; pts.forEach(q => p.push(q[0], q[1], q[2])); const idx = []; for (let i = 1; i < pts.length - 1; i++) idx.push(0, i, i + 1);
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals(); b.add(g, key); b.add(g.clone().setIndex(idx.slice().reverse()), key);
  };

  function wheel(b, x, y, z, R, W, lod, side) {
    const s = seg(lod, 20, 10), m = at(x, y, z, 0, 0, PI / 2);
    b.add(new T.CylinderGeometry(R, R, W, s), 'tyre', m);
    b.add(new T.CylinderGeometry(R * .68, R * .68, W + .012, s), 'chromeCar', m);
    if (!lod) {
      b.add(new T.CylinderGeometry(R * .3, R * .3, W + .03, 10), 'iron', m);
      for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2 + .3; b.box('iron', .03, R * .22, W + .02, x, y + Math.cos(a) * R * .46, z + Math.sin(a) * R * .46, a, 0, 0); }
      b.add(new T.TorusGeometry(R * .92, R * .09, 6, 16), 'tyre', at(x + side * W / 2, y, z, 0, PI / 2, 0));
      b.add(new T.CylinderGeometry(R * .66, R * .66, W + .004, s), 'plastic', at(x + side * .004, y, z, 0, 0, PI / 2));
      b.add(new T.CylinderGeometry(R * .6, R * .6, W + .016, s), 'chromeCar', at(x + side * .0, y, z, 0, 0, PI / 2));
    }
  }
  /* arch = dark disc just inside the tyre face, so the body reads as having wheel openings */
  function arch(b, x, y, z, R, side, lod) {
    b.add(new T.CylinderGeometry(R * 1.2, R * 1.2, .01, seg(lod, 20, 10)), 'plastic', at(side * x, y + .02, z, 0, 0, PI / 2));
  }

  function car(b, lod, c, cfg) {
    const paint = hex6(c), W = cfg.hw, RN = seg(lod, 16, 10);
    b.add(loft(cfg.body, RN, 3.4, true), paint);
    b.add(loft(cfg.cabin, RN, 3.0, true), 'glassDark');
    b.add(loft(cfg.roof, RN, 3.0, true), paint);                                       // roof panel (paint) over the glass
    // pillars (A, B, C) in body colour
    for (const sx of [-1, 1]) for (const pl of cfg.pillars) b.add(new T.CylinderGeometry(.027, .03, pl.len, 5), paint, at(sx * pl.x, pl.y, pl.z, pl.rx, 0, sx * pl.rz));
    // bumpers + sills + grille
    const [bf, br] = cfg.bumpers; b.add(new T.CylinderGeometry(.14, .14, W * 2 * .96, 8), 'plastic', at(0, bf[1], bf[0], 0, 0, PI / 2, 1, 1, 1)); b.add(new T.CylinderGeometry(.13, .13, W * 2 * .96, 8), 'plastic', at(0, br[1], br[0], 0, 0, PI / 2));
    b.box('plastic', W * 2 * .6, .1, .04, 0, cfg.grille[1], cfg.grille[0]); b.box('chromeCar', W * 2 * .55, .02, .045, 0, cfg.grille[1] + .08, cfg.grille[0]);
    for (const sx of [-1, 1]) {
      b.box('headlamp', .34, .09, .1, sx * (W - .32), cfg.lamps[0][1], cfg.lamps[0][0], 0, sx * .22, 0);
      b.box('lampR', .36, .09, .1, sx * (W - .3), cfg.lamps[1][1], cfg.lamps[1][0], 0, -sx * .22, 0);
      b.box('plastic', .05, .09, 4.0, sx * (W - .02), .27, 0, 0, 0, 0);                                         // side sills
    }
    if (!lod) {
      for (const sx of [-1, 1]) {
        b.box(paint, .1, .09, .17, sx * (W + .06), cfg.mirror[1], cfg.mirror[0]); b.box('glassDark', .02, .07, .15, sx * (W + .066), cfg.mirror[1], cfg.mirror[0]);
        for (const dz of cfg.handles) b.box('chromeCar', .025, .025, .13, sx * (W + .004), cfg.beltY, dz);
        b.box('lampY', .1, .035, .06, sx * (W - .1), cfg.lamps[0][1] - .1, cfg.lamps[0][0] - .02);
        b.box('plastic', .006, .02, 1.6, sx * (W + .002), cfg.beltY - .15, 0);                                  // door shut line
      }
      b.box('plate', .52, .12, .02, 0, bf[1] - .06, bf[0] + .13); b.box('plate', .52, .12, .02, 0, br[1] + .0, br[0] - .13);
      b.box('interior', W * 2 * .7, .3, .55, 0, cfg.beltY + .03, cfg.seatZ);                                   // seats seen through the glass
    }
    for (const sx of [-1, 1]) for (const zz of cfg.wheelsZ) { arch(b, W, cfg.Rw, zz, cfg.Rw, sx, lod); wheel(b, sx * (W - .1), cfg.Rw, zz, cfg.Rw, .24, lod, sx); }
    b.box('plastic', W * 2 * .88, .05, 3.8, 0, .16, 0);
    b.extra = { color: c, lightsFront: [[-W + .32, cfg.lamps[0][1], cfg.lamps[0][0]], [W - .32, cfg.lamps[0][1], cfg.lamps[0][0]]] };
  }

  const sedan = {
    hw: .9, Rw: .33, wheelsZ: [1.38, -1.38], beltY: .88, seatZ: -.1, mirror: [.62, .98], handles: [.35, -.55],
    body: [[-2.3, .62, .42, .74], [-2.25, .78, .32, .84], [-2.1, .86, .26, .92], [-1.6, .9, .22, .94], [-.6, .9, .2, .88], [.5, .9, .2, .86], [1.3, .89, .2, .85], [1.9, .87, .22, .8], [2.2, .8, .26, .72], [2.3, .62, .36, .62]],
    cabin: [[-1.3, .64, .86, .93], [-1.05, .73, .86, 1.22], [-.6, .775, .86, 1.43], [.2, .775, .86, 1.45], [.62, .75, .86, 1.36], [1.0, .7, .86, 1.0], [1.12, .66, .86, .92]],
    roof: [[-.85, .66, 1.32, 1.4], [-.55, .74, 1.4, 1.46], [.2, .74, 1.4, 1.47], [.5, .72, 1.38, 1.43], [.8, .66, 1.25, 1.32]],
    pillars: [{ x: .72, y: 1.12, z: .82, len: .5, rx: -.9, rz: -.02 }, { x: .76, y: 1.15, z: -.62, len: .48, rx: 0, rz: .03 }, { x: .72, y: 1.1, z: -1.05, len: .46, rx: .55, rz: -.02 }],
    bumpers: [[2.22, .38], [-2.22, .42]], grille: [2.3, .5], lamps: [[2.2, .64], [-2.22, .72]]
  };
  const hatch = {
    hw: .875, Rw: .32, wheelsZ: [1.2, -1.2], beltY: .88, seatZ: -.15, mirror: [.55, .98], handles: [.3, -.5],
    body: [[-2.0, .6, .42, .8], [-1.95, .76, .32, .92], [-1.8, .83, .26, .98], [-1.2, .87, .22, .94], [-.2, .875, .2, .9], [.7, .875, .2, .88], [1.3, .86, .2, .84], [1.75, .84, .22, .78], [1.95, .78, .26, .7], [2.0, .6, .36, .62]],
    cabin: [[-1.82, .66, .86, 1.0], [-1.6, .74, .86, 1.3], [-1.1, .76, .86, 1.46], [-.2, .76, .86, 1.5], [.4, .745, .86, 1.4], [.78, .7, .86, 1.0], [.9, .66, .86, .92]],
    roof: [[-1.55, .68, 1.34, 1.42], [-1.1, .73, 1.42, 1.48], [-.2, .73, 1.44, 1.51], [.3, .72, 1.4, 1.45], [.55, .66, 1.3, 1.36]],
    pillars: [{ x: .7, y: 1.14, z: .62, len: .52, rx: -.85, rz: -.02 }, { x: .74, y: 1.14, z: -.55, len: .52, rx: 0, rz: .03 }, { x: .68, y: 1.13, z: -1.6, len: .5, rx: .4, rz: 0 }],
    bumpers: [[1.92, .38], [-1.94, .42]], grille: [2.0, .5], lamps: [[1.9, .64], [-1.95, .74]]
  };
  P.register('car_sedan', (b, o, lod) => car(b, lod, o.color == null ? 0x2d5aa8 : o.color, sedan), { shape: 'box', w: 1.8, d: 4.6, h: 1.47, solid: true });
  P.register('car_hatch', (b, o, lod) => car(b, lod, o.color == null ? 0xc03a2b : o.color, hatch), { shape: 'box', w: 1.75, d: 4.0, h: 1.51, solid: true });

  P.register('van', (b, o, lod) => {
    const c = o.color == null ? 0xe8e8e4 : o.color, paint = hex6(c), hw = 1.0, RN = seg(lod, 16, 10), Rw = .38;
    const body = [[-2.6, .86, .36, 1.9], [-2.55, .94, .3, 2.1], [-2.4, .98, .26, 2.28], [-1.0, 1.0, .24, 2.32], [1.0, 1.0, .24, 2.3], [1.3, .99, .24, 2.18], [1.75, .97, .26, 1.7], [2.2, .93, .3, 1.28], [2.52, .86, .36, 1.0], [2.6, .66, .42, .88]];
    b.add(loft(body, RN, 3.6, true), paint);
    // windscreen + cab side glass as dark panels laid on the body
    quadLoop(b, 'glassDark', [[-.86, 1.28, 2.2], [.86, 1.28, 2.2], [.82, 1.98, 1.4], [-.82, 1.98, 1.4]].map(p => [p[0], p[1], p[2]]));
    for (const sx of [-1, 1]) {
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([sx * .99, 1.35, 2.05, sx * 1.0, 1.35, 1.45, sx * 1.0, 2.0, 1.3, sx * .99, 2.0, 1.55], 3)); g.setIndex(sx > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]); g.computeVertexNormals(); b.add(g, 'glassDark');
      b.box('plastic', .012, 1.1, .03, sx * 1.002, 1.2, .3);                                                  // sliding door seam
      b.box('headlamp', .3, .13, .1, sx * (hw - .3), .78, 2.5, 0, sx * .2, 0); b.box('lampR', .1, .6, .08, sx * (hw - .05), 1.0, -2.6);
      b.box('plastic', .05, .1, 4.8, sx * (hw - .02), .3, 0);
    }
    b.add(new T.CylinderGeometry(.16, .16, hw * 1.9, 8), 'plastic', at(0, .46, 2.52, 0, 0, PI / 2)); b.add(new T.CylinderGeometry(.15, .15, hw * 1.9, 8), 'plastic', at(0, .46, -2.6, 0, 0, PI / 2));
    b.box('plastic', 1.0, .14, .05, 0, .78, 2.62); b.box('chromeCar', .9, .02, .055, 0, .86, 2.62);
    if (!lod) {
      for (const sx of [-1, 1]) { b.box('paintgrey', .1, .2, .1, sx * (hw + .09), 1.7, 1.45); b.box('chromeCar', .025, .03, .13, sx * (hw + .004), 1.15, 1.2); b.box('lampY', .1, .04, .06, sx * (hw - .1), .64, 2.57); }
      b.box('plate', .52, .12, .02, 0, .52, 2.68); b.box('plate', .52, .12, .02, 0, .6, -2.66); b.box('plastic', .02, 1.6, .02, 0, 1.3, -2.64);
      b.box('interior', 1.5, .3, .5, 0, 1.28, 1.2);
    }
    for (const sx of [-1, 1]) for (const zz of [1.65, -1.55]) { arch(b, hw, Rw, zz, Rw, sx, lod); wheel(b, sx * (hw - .1), Rw, zz, Rw, .26, lod, sx); }
    b.box('plastic', 1.7, .05, 4.9, 0, .17, 0);
    b.extra = { color: c };
  }, { shape: 'box', w: 2, d: 5.2, h: 2.32, solid: true });
})();
