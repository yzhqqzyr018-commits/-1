/* PROPS — skate features (W10). Rails/ledges run along X, ramps rise toward +Z (ride direction +Z). */
(function () {
  const P = window.PROPS, K = P.kit, T = K.T, PI = Math.PI, at = K.at;
  const seg = (lod, hi, lo) => (lod ? lo : hi);

  /* ---- grind rail: round tube on welded posts with base plates and end caps ---- */
  P.register('rail_grind', (b, o, lod) => {
    const L = o.length || 6, y = .55, s = seg(lod, 12, 6), n = Math.max(2, Math.round(L / 1.6) + 1);
    b.cyl('steel', .04, .04, L, s, 0, y, 0, 0, 0, PI / 2);
    b.cyl('steel', .05, .05, .03, s, -L / 2, y, 0, 0, 0, PI / 2); b.cyl('steel', .05, .05, .03, s, L / 2, y, 0, 0, 0, PI / 2);
    if (!lod) { b.sph('chromeCar', .042, 8, 6, -L / 2 - .015, y, 0); b.sph('chromeCar', .042, 8, 6, L / 2 + .015, y, 0); }
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + .3 + i * (L - .6) / (n - 1);
      b.cyl('paintgrey', .028, .028, y - .02, seg(lod, 8, 5), x, (y - .02) / 2, 0);
      b.box('paintgrey', .22, .015, .16, x, .008, 0);
      if (!lod) { b.box('steel', .1, .04, .06, x, y - .05, 0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl('steel', .01, .01, .018, 6, x + sx * .085, .02, sz * .06); }
    }
  }, { shape: 'box', w: 6, d: .22, h: .6, solid: true });

  /* ---- grind box / ledge: concrete block, chamfers, steel edge angles ---- */
  P.register('box_grind', (b, o, lod) => {
    const L = o.length || 4, W = 1, H = .5;
    b.add(new T.BoxGeometry(L, H - .05, W), 'skcon', at(0, (H - .05) / 2 + .05, 0));
    b.box('skcon', L + .12, .06, W + .12, 0, .03, 0);
    b.box('skcon', L, .04, W, 0, H - .015, 0);
    for (const sz of [-1, 1]) {                                                    // steel edge angles
      b.box('steel', L, .035, .07, 0, H + .005, sz * (W / 2 - .02)); b.box('steel', L, .07, .035, 0, H - .015, sz * (W / 2 + .0));
    }
    b.box('steel', .04, .045, W, -L / 2 + .02, H + .005, 0); b.box('steel', .04, .045, W, L / 2 - .02, H + .005, 0);
    if (!lod) { for (let i = 1; i < 5; i++) b.box('concrete', .01, .03, W + .1, -L / 2 + i * L / 5, H * .6, 0); for (let i = 0; i < 6; i++) b.box('red', .08, .02, .05, -L / 2 + .4 + i * (L - .8) / 5, H + .03, W / 2 - .02); }
  }, { shape: 'box', w: 4, d: 1.1, h: .55, solid: true });

  /* ---- kicker wedge ---- */
  P.register('kicker', (b, o, lod) => {
    const W = 2, L = 3, Hh = 1, s = seg(lod, 12, 5);
    const prof = [[0, 0]]; for (let i = 0; i <= s; i++) { const t = i / s; prof.push([t * L, Hh * (t * t * .85 + t * .15 * t)]); } prof.push([L, 0]);
    // surface (ply)
    const g = new T.BufferGeometry(); const pts = [], idx = [];
    for (let i = 0; i <= s; i++) { const t = i / s, z = -L / 2 + t * L, y = Hh * (t * t * .88 + t * .12 * t * t); pts.push(-W / 2, y, z, W / 2, y, z); }
    for (let i = 0; i < s; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); const uvs = []; for (let i = 0; i <= s; i++) uvs.push(0, i / s, 1, i / s); g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
    b.add(g, 'ply');
    // side walls (triangle fan profile) and frame
    for (const sx of [-1, 1]) {
      const sh = new T.Shape(); sh.moveTo(-L / 2, 0); for (let i = 0; i <= s; i++) { const t = i / s; sh.lineTo(-L / 2 + t * L, Hh * (t * t * .88 + t * .12 * t * t) - .02); } sh.lineTo(L / 2, 0); sh.lineTo(-L / 2, 0);
      const sg = new T.ExtrudeGeometry(sh, { depth: .04, bevelEnabled: false }); sg.rotateY(-PI / 2); b.add(sg, 'woodDark', at(sx * W / 2 + (sx > 0 ? .04 : 0), 0, 0));
    }
    b.box('steel', W, .05, .06, 0, Hh - .01, L / 2 - .02);                         // coping at the lip
    b.box('woodDark', W, .08, .1, 0, .04, L / 2 - .05);
    if (!lod) for (let i = 1; i < 4; i++) { const t = i / 4, z = -L / 2 + t * L, y = Hh * (t * t * .88 + t * .12 * t * t); b.box('woodDark', W - .04, y - .02, .05, 0, (y - .02) / 2, z); }
  }, { shape: 'box', w: 2, d: 3, h: 1, solid: true });

  /* ---- quarter pipe: transition curve, deck, coping, side frames ---- */
  P.register('quarter_pipe', (b, o, lod) => {
    const W = 6, Hh = 2.5, D = 3, s = seg(lod, 28, 8), R = Math.min(D, Hh);
    const surf = [], pts = [];
    for (let i = 0; i <= s; i++) { const a = i / s * PI / 2; surf.push([-D / 2 + (1 - Math.cos(a) * 0) * 0 + (Math.sin(a)) * R * (D / R), Hh - (Math.cos(a)) * Hh]); }
    // surface strip
    const g = new T.BufferGeometry(), idx = [], uv = [];
    for (let i = 0; i <= s; i++) { pts.push(-W / 2, surf[i][1], surf[i][0], W / 2, surf[i][1], surf[i][0]); uv.push(0, i / s, 1, i / s); }
    for (let i = 0; i < s; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    g.setAttribute('position', new T.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    b.add(g, 'ply');
    for (const sx of [-1, 1]) {
      const sh = new T.Shape(); sh.moveTo(-D / 2, 0); surf.forEach(p => sh.lineTo(p[0], p[1] - .03)); sh.lineTo(D / 2, 0); sh.lineTo(-D / 2, 0);
      const sg = new T.ExtrudeGeometry(sh, { depth: .06, bevelEnabled: false }); sg.rotateY(-PI / 2); b.add(sg, 'woodDark', at(sx * W / 2 + (sx > 0 ? .06 : 0), 0, 0));
    }
    b.box('skcon', W, .1, 1.1, 0, Hh - .05, D / 2 + .55);                           // deck platform
    b.box('woodDark', W, Hh, .06, 0, Hh / 2, D / 2 + 1.1);                          // back wall
    b.cyl('steel', .04, .04, W + .1, seg(lod, 10, 6), 0, Hh + .0, D / 2 - .01, 0, 0, PI / 2);   // coping
    b.box('steel', W, .03, .06, 0, Hh + .08, D / 2 + 1.1);
    if (!lod) {
      for (let i = 1; i < 6; i++) { const x = -W / 2 + i * W / 6; const sh = new T.Shape(); sh.moveTo(-D / 2, 0); surf.forEach(p => sh.lineTo(p[0], p[1] - .03)); sh.lineTo(D / 2, 0); const sg = new T.ExtrudeGeometry(sh, { depth: .05, bevelEnabled: false }); sg.rotateY(-PI / 2); b.add(sg, 'woodDark', at(x, 0, 0)); }
      for (const x of [-1, 1]) { b.cyl('steel', .02, .02, Hh + .6, 6, x * (W / 2 - .05), (Hh + .6) / 2, D / 2 + 1.1); b.cyl('steel', .02, .02, W - .1, 6, 0, Hh + .55, D / 2 + 1.1, 0, 0, PI / 2); }   // safety rail
    }
  }, { shape: 'box', w: 6, d: 4.1, h: 2.5, solid: true });

  /* ---- funbox: deck with four ramps and coping ---- */
  P.register('funbox', (b, o, lod) => {
    const A = 6, deck = 2.4, Hh = 1, ramp = (A - deck) / 2;
    b.box('skcon', deck, Hh - .06, deck, 0, (Hh - .06) / 2, 0);
    b.box('skcon', deck + .06, .08, deck + .06, 0, Hh - .04, 0);
    const wedge = () => { const sh = new T.Shape(); sh.moveTo(0, 0); sh.lineTo(ramp, 0); sh.lineTo(0, Hh - .06); sh.lineTo(0, 0); return sh; };
    for (let i = 0; i < 4; i++) {
      const rot = i * PI / 2, dx = deck / 2;
      const g = new T.ExtrudeGeometry(wedge(), { depth: deck, bevelEnabled: false }); g.translate(0, 0, -deck / 2);
      b.add(g, 'skcon', new T.Matrix4().makeRotationY(rot).multiply(new T.Matrix4().makeTranslation(dx, 0, 0)));
      b.add(new T.BoxGeometry(.04, .045, deck + .02), 'steel', new T.Matrix4().makeRotationY(rot).multiply(new T.Matrix4().makeTranslation(dx + .01, Hh - .05, 0)));
    }
    b.add(new T.CylinderGeometry(.05, .05, deck + .04, 8), 'steel', at(0, Hh - .005, deck / 2 - 0, 0, 0, PI / 2));
    if (!lod) { b.box('red', deck, .012, .1, 0, Hh + .004, -deck / 2 + .05); b.box('red', deck, .012, .1, 0, Hh + .004, deck / 2 - .05); }
  }, { shape: 'box', w: 6, d: 6, h: 1, solid: true });
})();
