/* PROPS — street furniture (W10). Registered into window.PROPS; see js/assets/props-lib.js for the contract.
   build(b, o, lod): b = PROPS.kit.Builder, lod 0 = full detail, 1 = low detail (about 1/3 of the triangles). */
(function () {
  const P = window.PROPS, K = P.kit, T = K.T, PI = Math.PI, at = K.at;
  const seg = (lod, hi, lo) => (lod ? lo : hi);

  /* ---- streetlight: tapered pole on a plinth, curved arm(s), cobra-head luminaire with emissive lens ---- */
  P.register('streetlight', (b, o, lod) => {
    const H = 6, arms = o.arms === 2 ? 2 : 1, s = seg(lod, 12, 6);
    b.lathe('iron', [[.24, 0], [.24, .12], [.17, .2], [.15, .5], [.115, .62], [.09, .7], [.052, H - .5], [.046, H - .1]], s);
    b.cyl('iron', .2, .22, .06, s, 0, .03, 0);                                  // base plate
    if (!lod) { for (let i = 0; i < 4; i++) { const a = i * PI / 2 + PI / 4; b.box('iron', .06, .26, .06, Math.cos(a) * .16, .2, Math.sin(a) * .16, 0, -a, 0); } // anchor bolts
      b.box('iron', .1, .26, .03, 0, 1.35, .13); }                               // maintenance hatch
    for (let i = 0; i < arms; i++) {
      const sx = i ? -1 : 1;
      b.tube('iron', [[0, H - .45, 0], [sx * .18, H - .1, 0], [sx * .62, H + .12, 0], [sx * 1.05, H + .13, 0]], .036, seg(lod, 10, 4), seg(lod, 8, 5));
      b.add(new T.BoxGeometry(.62, .075, .26), 'iron', at(sx * 1.2, H + .1, 0));            // luminaire housing
      b.add(new T.BoxGeometry(.5, .05, .2), 'iron', at(sx * 1.22, H + .16, 0, 0, 0, sx * -.04));
      b.add(new T.BoxGeometry(.52, .02, .22), 'lamp', at(sx * 1.2, H + .06, 0));             // emissive lens
      if (!lod) { b.box('iron', .08, .05, .2, sx * .9, H + .14, 0); b.sph('iron', .05, 6, 4, sx * 1.52, H + .1, 0, 1.3, .8, 1.3); }
    }
    b.extra = { lightPos: [arms === 2 ? 0 : 1.2, H + .02, 0], height: H };
  }, { shape: 'circle', w: .5, h: 6, solid: true });

  /* ---- bench: cast side frames + slatted seat and backrest ---- */
  P.register('bench', (b, o, lod) => {
    const W = 1.8, frame = (x) => {
      const prof = [[-.26, 0], [-.22, 0], [-.2, .42], [.2, .45], [.24, .9], [.19, .9], [.15, .5], [.18, .1], [.22, 0], [.26, 0]];
      b.add(K.extrude([[-.26, 0], [-.18, 0], [-.16, .42], [.22, .43], [.27, .85], [.22, .86], [.17, .52], [.16, .5], [.12, .46], [.14, 0 + .02], [.2, 0], [.26, 0], [.16, .4], [-.24, .0]], .06), 'iron', at(x, 0, 0, 0, PI / 2, 0));
      b.box('iron', .06, .05, .36, x, .66, .06);                                        // armrest
      if (!lod) { b.box('iron', .06, .1, .06, x, .06, -.24); b.box('iron', .06, .1, .06, x, .06, .24); }
    };
    frame(-W / 2 + .1); frame(W / 2 - .1);
    const n = seg(lod, 5, 3);
    for (let i = 0; i < n; i++) b.box('wood', W - .16, .04, lod ? .09 : .075, 0, .44, -.22 + i * (lod ? .22 : .11)); // seat slats
    const m = seg(lod, 3, 2);
    for (let i = 0; i < m; i++) b.box('wood', W - .16, .1, .035, 0, .6 + i * .15, .2 - i * .03, -.2);             // backrest slats
  }, { shape: 'box', w: 1.8, d: .6, h: .9, solid: true });

  /* ---- bin: tapered street bin with slot, lid, ring bands ---- */
  P.register('bin', (b, o, lod) => {
    const s = seg(lod, 16, 8);
    b.lathe('paintgreen', [[.0, .06], [.26, .06], [.3, .1], [.31, .85], [.28, .9], [.0, .9]], s);
    b.lathe('iron', [[.31, .86], [.33, .88], [.33, .93], [.29, 1.0], [.2, 1.04], [.0, 1.06]], s);
    b.cyl('iron', .27, .28, .07, s, 0, .035, 0);
    if (!lod) {
      b.box('plastic', .34, .1, .06, 0, .74, .3, -.18);                              // flap opening
      b.cyl('steel', .322, .322, .028, s, 0, .15, 0); b.cyl('steel', .322, .322, .028, s, 0, .72, 0);   // bands
      b.cyl('iron', .02, .02, .5, 6, 0, .5, -.32);                                   // post
    }
  }, { shape: 'circle', w: .62, h: 1.06, solid: true });

  /* ---- hydrant ---- */
  P.register('hydrant', (b, o, lod) => {
    const s = seg(lod, 14, 8);
    b.lathe('paintred', [[.0, .0], [.2, .0], [.2, .06], [.14, .1], [.125, .5], [.14, .56], [.13, .62], [.12, .68], [.09, .7], [.0, .71]], s);
    b.sph('paintred', .12, s, 6, 0, .72, 0, 1, .55, 1);
    b.cyl('chromeCar', .035, .035, .07, 8, 0, .8, 0);
    for (const sx of [-1, 1]) { b.cyl('paintred', .06, .06, .16, s, sx * .17, .43, 0, 0, 0, PI / 2); b.cyl('chromeCar', .07, .07, .035, s, sx * .265, .43, 0, 0, 0, PI / 2); }
    b.cyl('paintred', .075, .075, .14, s, 0, .43, .15, PI / 2, 0, 0); b.cyl('chromeCar', .085, .085, .04, s, 0, .43, .23, PI / 2, 0, 0);
    if (!lod) { b.cyl('chromeCar', .16, .16, .03, s, 0, .56, 0); b.cyl('chromeCar', .16, .16, .03, s, 0, .1, 0); }
  }, { shape: 'circle', w: .5, h: .85, solid: true });

  /* ---- bollard ---- */
  P.register('bollard', (b, o, lod) => {
    const s = seg(lod, 12, 6);
    b.lathe('paintgrey', [[.0, 0], [.1, 0], [.1, .95], [.08, 1.0], [.0, 1.03]], s);
    b.cyl('steel', .115, .115, .05, s, 0, .04, 0);
    b.cyl('bandW', .102, .102, .1, s, 0, .86, 0); if (!lod) b.cyl('bandW', .102, .102, .06, s, 0, .72, 0);
  }, { shape: 'circle', w: .22, h: 1.03, solid: true });

  /* ---- planter: tapered concrete box with soil and shrubs ---- */
  P.register('planter', (b, o, lod) => {
    const s = seg(lod, 10, 6);
    b.add(new T.CylinderGeometry(.95, .78, .62, 4, 1), 'concrete', at(0, .31, 0, 0, PI / 4, 0));
    b.add(new T.CylinderGeometry(.98, .98, .08, 4, 1), 'concrete', at(0, .64, 0, 0, PI / 4, 0));
    b.add(new T.CylinderGeometry(.84, .84, .02, 4, 1), 'soil', at(0, .66, 0, 0, PI / 4, 0));
    const blobs = lod ? [[0, .95, 0, .5]] : [[0, .98, 0, .46], [.35, .9, .2, .3], [-.32, .88, -.15, .32], [.1, .85, -.38, .26]];
    blobs.forEach((q, i) => b.add(new T.IcosahedronGeometry(q[3], lod ? 0 : 1), 'leaf', at(q[0], q[1], q[2], i, i * 2, 0, 1, .85, 1), [0x3f7a35, 0x4f8a3c, 0x356a30, 0x5a9440][i % 4]));

  }, { shape: 'box', w: 1.4, d: 1.4, h: .65, solid: true });

  /* ---- bus stop: shelter with glass walls, roof, bench, ad panel, sign ---- */
  P.register('bus_stop', (b, o, lod) => {
    const W = 3.4, D = 1.3, H = 2.45;
    b.box('paintgrey', W + .5, .12, D + .5, 0, H + .06, 0);                                 // roof slab
    b.add(new T.CylinderGeometry(.08, .08, W + .5, 8), 'paintgrey', at(0, H + .06, D / 2 + .25, 0, 0, PI / 2));  // rounded front edge
    b.box('steel', W + .56, .03, D + .56, 0, H + .14, 0);
    for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) b.box('paintgrey', .09, H, .09, x, H / 2, z);   // posts
    b.box('glass', W, H - .35, .02, 0, 1.28, -D / 2);                                      // back wall
    b.box('glass', .02, H - .35, D, -W / 2, 1.28, 0);                                      // side wall
    b.box('paintgrey', W, .05, .06, 0, .35, -D / 2); b.box('paintgrey', W, .05, .06, 0, H - .05, -D / 2);
    // advert light box on the right side
    b.box('paintgrey', .14, 1.9, 1.15, W / 2 + .14, 1.2, 0); b.box('lamp', .02, 1.65, .95, W / 2 + .22, 1.2, 0);
    if (!lod) {
      b.box('wood', 1.7, .05, .42, -.2, .5, -D / 2 + .3); b.box('iron', .05, .5, .4, -1, .25, -D / 2 + .3); b.box('iron', .05, .5, .4, .6, .25, -D / 2 + .3);
      b.box('wood', 1.7, .38, .04, -.2, .8, -D / 2 + .1, -.2);                             // bench
      b.cyl('iron', .035, .04, 2.6, 8, W / 2 + .9, 1.3, .55); b.cyl('red', .26, .26, .03, 16, W / 2 + .9, 2.45, .55, PI / 2, 0, 0); b.cyl('white', .2, .2, .035, 16, W / 2 + .9, 2.45, .55, PI / 2, 0, 0);
      b.box('paintgrey', 1.2, .03, .7, 0, .02, 0);
    }
    b.extra = { lightPos: [W / 2 + .22, 1.2, 0] };
  }, { shape: 'box', w: 4, d: 1.8, h: 2.6, solid: true });

  /* ---- traffic light: pole, mast arm, vehicle head with visors, pedestrian head ---- */
  const head = (b, x, y, z, lod, ry) => {
    b.box('plastic', .34, 1.0, .3, x, y, z, 0, ry || 0, 0);
    const c = Math.cos(ry || 0), s = Math.sin(ry || 0);
    [['lampR', .3], ['lampY', 0], ['lampG', -.3]].forEach(([k, dy]) => {
      b.add(new T.CylinderGeometry(.095, .095, .04, seg(lod, 14, 8)), k, at(x + s * .16, y + dy, z + c * .16, PI / 2, ry || 0, 0));
      if (!lod) b.add(new T.CylinderGeometry(.13, .12, .17, 12, 1, true), 'plastic', at(x + s * .22, y + dy + .02, z + c * .22, PI / 2 - .12, ry || 0, 0));
    });
  };
  P.register('traffic_light', (b, o, lod) => {
    const s = seg(lod, 10, 6);
    b.lathe('iron', [[.2, 0], [.2, .1], [.11, .16], [.1, .4], [.075, 4.5]], s);
    b.cyl('iron', .2, .2, .04, s, 0, .02, 0);
    b.tube('iron', [[0, 4.1, 0], [.1, 4.55, 0], [.8, 4.7, 0], [2.4, 4.72, 0]], .05, seg(lod, 10, 4), seg(lod, 8, 5));
    head(b, 1.4, 4.2, 0, lod, 0); head(b, 2.3, 4.2, 0, lod, 0);
    if (!lod) { b.box('plastic', .22, .3, .16, .28, 2.4, .05); b.sph('lampR', .05, 8, 6, .28, 2.46, .14); b.sph('lampG', .05, 8, 6, .28, 2.34, .14); b.box('plastic', .1, .16, .06, .15, 1.3, .1); b.box('white', .05, .05, .02, .15, 1.3, .14); }
  }, { shape: 'circle', w: .4, h: 4.8, solid: true });

  /* ---- signs ---- */
  const poleSign = (b, lod, y) => { b.cyl('steel', .028, .028, y + .05, seg(lod, 8, 5), 0, (y + .05) / 2, 0); b.cyl('iron', .05, .05, .04, 8, 0, .02, 0); };
  P.register('sign_stop', (b, o, lod) => {
    poleSign(b, lod, 2.2);
    const tex = K.canvasTex('stop', 256, 256, (x, w, h) => {
      x.fillStyle = '#b3141b'; x.fillRect(0, 0, w, h); x.strokeStyle = '#fff'; x.lineWidth = 12; x.strokeRect(0, 0, w, h);
      x.fillStyle = '#fff'; x.font = 'bold 94px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('STOP', w / 2, h / 2 + 4);
    });
    const face = new T.MeshStandardMaterial({ map: tex, roughness: .5, metalness: 0 }); face.name = 'PROPS.sign_stop_face';
    K.setMat('signStopFace', face);
    // textured octagon: CircleGeometry(r, 8) keeps uv
    const g = new T.CircleGeometry(.39, 8); g.rotateZ(PI / 8); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { uv.setXY(i, (uv.getX(i) - .5) / Math.cos(PI / 8) * 1 + .5, (uv.getY(i) - .5) / Math.cos(PI / 8) + .5); }
    b.add(g, 'signStopFace', at(0, 2.05, .006)); b.add(g.clone().rotateY(PI), 'steel', at(0, 2.05, -.006));
  }, { shape: 'circle', w: .3, h: 2.45, solid: true });
  P.register('sign_speed', (b, o, lod) => {
    const lim = o.limit || 30;
    poleSign(b, lod, 2.2);
    const tex = K.canvasTex('speed' + lim, 256, 256, (x, w, h) => {
      x.fillStyle = '#fff'; x.beginPath(); x.arc(128, 128, 126, 0, 7); x.fill(); x.strokeStyle = '#c4141c'; x.lineWidth = 28; x.beginPath(); x.arc(128, 128, 108, 0, 7); x.stroke();
      x.fillStyle = '#111'; x.font = 'bold 110px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(lim), 128, 136);
    });
    const face = new T.MeshStandardMaterial({ map: tex, roughness: .5, metalness: 0 }); face.name = 'PROPS.sign_speed_face'; K.setMat('signSpeedFace' + lim, face);
    const g = new T.CircleGeometry(.39, seg(lod, 24, 12)); b.add(g, 'signSpeedFace' + lim, at(0, 2.05, .006)); b.add(g.clone().rotateY(PI), 'steel', at(0, 2.05, -.006));
  }, { shape: 'circle', w: .3, h: 2.45, solid: true });

  /* ---- billboard: twin posts, frame, printed face, catwalk, lamps ---- */
  P.register('billboard', (b, o, lod) => {
    const W = 6, H = 3, Y = 2.2, txt = o.text || 'E-SCOOTER PARK';
    for (const x of [-1.8, 1.8]) { b.box('paintgrey', .32, Y + .4, .26, x, (Y + .4) / 2, -.05); b.box('concrete', .7, .25, .6, x, .12, -.05); }
    b.box('paintgrey', W + .3, .18, .26, 0, Y + .05, -.02); b.box('paintgrey', W + .3, .18, .26, 0, Y + H + .3, -.02);
    b.box('paintgrey', .18, H + .45, .26, -W / 2 - .06, Y + H / 2 + .2, -.02); b.box('paintgrey', .18, H + .45, .26, W / 2 + .06, Y + H / 2 + .2, -.02);
    const tex = K.canvasTex('bb' + txt, 512, 256, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#ff7a1a'); g.addColorStop(1, '#ffb347'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(0,0,0,.18)'; for (let i = -h; i < w; i += 36) { x.beginPath(); x.moveTo(i, h); x.lineTo(i + 18, h); x.lineTo(i + 18 + h, 0); x.lineTo(i + h, 0); x.fill(); }
      x.fillStyle = '#fff'; x.font = 'bold 66px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = 8; x.fillText(txt, w / 2, h / 2);
    });
    const face = new T.MeshStandardMaterial({ map: tex, roughness: .55, metalness: 0, emissive: 0x442200, emissiveMap: tex, emissiveIntensity: .35 }); face.name = 'PROPS.billboard_face'; K.setMat('bb' + txt, face);
    b.add(new T.PlaneGeometry(W, H), 'bb' + txt, at(0, Y + H / 2 + .2, .12));
    b.box('paintgrey', W, H, .06, 0, Y + H / 2 + .2, .07);
    if (!lod) {
      b.box('steel', W, .06, .7, 0, Y - .12, .3); b.box('steel', W, .05, .03, 0, Y + .3, .62);                     // catwalk
      for (const x of [-2, 0, 2]) { b.tube('iron', [[x, Y + H + .3, .1], [x, Y + H + .6, .55], [x, Y + H + .62, 1.05]], .03, 6, 5); b.box('plastic', .4, .1, .2, x, Y + H + .64, 1.1); b.box('lamp', .34, .02, .16, x, Y + H + .58, 1.1); }
    }
  }, { shape: 'box', w: 6, d: .9, h: 5.4, solid: true });

  /* ---- barrier: striped road barrier on tubular feet ---- */
  P.register('barrier', (b, o, lod) => {
    const W = 2, tex = K.canvasTex('stripe', 256, 64, (x, w, h) => { x.fillStyle = '#f4f4f0'; x.fillRect(0, 0, w, h); x.fillStyle = '#d4281e'; for (let i = -1; i < 8; i++) { x.beginPath(); x.moveTo(i * 40, h); x.lineTo(i * 40 + 20, h); x.lineTo(i * 40 + 20 + h * .7, 0); x.lineTo(i * 40 + h * .7, 0); x.fill(); } });
    const face = new T.MeshStandardMaterial({ map: tex, roughness: .5, metalness: 0 }); face.name = 'PROPS.barrier_stripe'; K.setMat('barrierStripe', face);
    for (const r of [.78, .52]) { b.add(new T.BoxGeometry(W, .2, .05), 'barrierStripe', at(0, r, 0)); }
    for (const x of [-.8, .8]) {
      b.box('white', .07, 1, .07, x, .5, 0);
      b.cyl('white', .03, .03, .62, 6, x, .09, .26, PI / 2, 0, 0); b.cyl('white', .03, .03, .62, 6, x, .09, -.0, PI / 2, 0, 0);
      b.box('white', .07, .07, .62, x, .035, 0);
    }
    if (!lod) { b.box('red', .06, .06, .06, -.95, 1.02, 0); b.box('lampY', .1, .05, .06, .85, 1.04, .0); }
  }, { shape: 'box', w: 2, d: .6, h: 1, solid: true });

  /* ---- traffic cone: tapered lathe, square base, reflective bands ---- */
  P.register('cone', (b, o, lod) => {
    const s = seg(lod, 14, 7);
    b.box('orange', .4, .03, .4, 0, .015, 0);
    b.lathe('orange', [[.0, .0], [.14, .03], [.115, .1], [.052, .66], [.04, .69], [.0, .7]], s);
    b.lathe('bandW', [[.1, .24], [.1, .34], [.08, .36]], s); b.lathe('bandW', [[.082, .4], [.082, .5], [.065, .52]], s);
    b.lathe('bandW', [[.09, .24], [.095, .34]], s);
  }, { shape: 'circle', w: .4, h: .7, solid: true });

  /* ---- fence: chain-link panel between galvanised posts ---- */
  P.register('fence', (b, o, lod) => {
    const W = o.length || 3, H = 1.8;
    const tex = K.canvasTex('chain', 128, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = 'rgba(190,196,204,1)'; x.lineWidth = 3; for (let i = -h; i < w + h; i += 16) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + h, h); x.stroke(); x.beginPath(); x.moveTo(i + h, 0); x.lineTo(i, h); x.stroke(); } }, { repeat: [W * 2.5, H * 2.5] });
    const mesh = new T.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: .35, side: T.DoubleSide, roughness: .45, metalness: .8 }); mesh.name = 'PROPS.chainlink'; K.setMat('chainlink', mesh);
    for (const x of [-W / 2, W / 2]) { b.cyl('steel', .035, .035, H + .1, seg(lod, 8, 5), x, (H + .1) / 2, 0); b.sph('steel', .045, 6, 4, x, H + .1, 0); }
    b.cyl('steel', .022, .022, W, 6, 0, H, 0, 0, 0, PI / 2); b.cyl('steel', .018, .018, W, 6, 0, .08, 0, 0, 0, PI / 2);
    b.add(new T.PlaneGeometry(W, H - .1), 'chainlink', at(0, (H + .1) / 2 - .01, 0));
    if (!lod) { b.cyl('steel', .016, .016, W, 6, 0, H * .5, 0, 0, 0, PI / 2); }
  }, { shape: 'box', w: 3, d: .12, h: 1.8, solid: true });

  /* ---- bike rack: row of inverted-U loops ---- */
  P.register('bike_rack', (b, o, lod) => {
    const n = 5, step = .4, x0 = -(n - 1) * step / 2;
    for (let i = 0; i < n; i++) { const x = x0 + i * step; b.tube('steel', [[x, 0, 0], [x, .55, 0], [x, .8, 0], [x, .88, .0], [x + 0, .88, 0]], .02, 3, 6);
      const pts = []; for (let a = 0; a <= 8; a++) { const t = a / 8 * PI; pts.push([x, .45 + Math.sin(t) * .4, -.2 + (1 - Math.cos(t)) * .2]); }
      b.tube('steel', pts, .02, seg(lod, 10, 5), 6); b.cyl('iron', .04, .04, .01, 6, x, .005, -.2); b.cyl('iron', .04, .04, .01, 6, x, .005, .2); }
    b.cyl('steel', .012, .012, (n - 1) * step, 6, 0, .5, -.19, 0, 0, PI / 2);
  }, { shape: 'box', w: 2, d: .6, h: .9, solid: true });

  /* ---- picnic table: plank top, benches, A-frame legs ---- */
  P.register('picnic_table', (b, o, lod) => {
    for (let i = 0; i < 5; i++) b.box('wood', 1.8, .04, .13, 0, .76, -.34 + i * .17);
    for (const z of [-.75, .75]) { b.box('wood', 1.8, .04, .26, 0, .44, z); }
    for (const x of [-.7, .7]) {
      b.box('woodDark', .07, .78, .06, x, .36, .45, .5, 0, 0); b.box('woodDark', .07, .78, .06, x, .36, -.45, -.5, 0, 0);
      b.box('woodDark', .06, .06, 1.7, x, .68, 0); b.box('woodDark', .06, .06, 1.7, x, .38, 0);
      if (!lod) { b.box('woodDark', .05, .05, .9, x, .5, .6, 0.9, 0, 0); b.box('steel', .02, .08, .02, x, .63, .5); }
    }
  }, { shape: 'box', w: 1.8, d: 1.8, h: .8, solid: true });

  /* ---- flag pole with finial, rope and a rippled cloth ---- */
  P.register('flag', (b, o, lod) => {
    b.lathe('steel', [[.14, 0], [.14, .06], [.04, .14], [.025, 5.9]], seg(lod, 10, 6));
    b.sph('chromeCar', .06, 10, 8, 0, 6.02, 0);
    const col = o.color || ['#d4281e', '#fff', '#1f4a9a'];
    const tex = K.canvasTex('flag' + col.join(), 96, 64, (x, w, h) => { col.forEach((c, i) => { x.fillStyle = c; x.fillRect(0, i * h / col.length, w, h / col.length + 1); }); });
    const cloth = new T.MeshStandardMaterial({ map: tex, roughness: .8, side: T.DoubleSide }); cloth.name = 'PROPS.flag_cloth'; K.setMat('flag' + col.join(), cloth);
    const sx = seg(lod, 12, 5), g = new T.PlaneGeometry(1.5, 1, sx, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i) + .75; p.setZ(i, Math.sin(x * 4.2) * .09 * (x / 1.5) + Math.sin(p.getY(i) * 3) * .02); }
    g.computeVertexNormals(); b.add(g, 'flag' + col.join(), at(.8, 5.4, 0, 0, 0, 0));
    if (!lod) { b.cyl('steel', .008, .008, .4, 4, .03, 4.7, 0); b.sph('chromeCar', .02, 6, 4, .06, 5.88, 0); }
  }, { shape: 'circle', w: .3, h: 6, solid: true });

  /* ---- trash bag: lumpy sack with knot and creases ---- */
  P.register('trash_bag', (b, o, lod) => {
    const g = new T.IcosahedronGeometry(.27, lod ? 1 : 3), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 1 + .13 * Math.sin(x * 14 + z * 9) + .09 * Math.sin(y * 17 + x * 5) - Math.max(0, y) * .25; p.setXYZ(i, x * n * 1.1, y * n * 1.05, z * n); }
    const ng = g; ng.computeVertexNormals();
    b.add(ng, 'bag', at(0, .27, 0, 0, 0, 0, 1, 1, 1));
    b.cyl('bag', .02, .07, .12, 7, 0, .56, 0, .1, 0, .1); b.sph('bag', .045, 7, 5, .015, .64, 0);
    if (!lod) { b.cyl('bag', .014, .03, .1, 6, .05, .6, .02, .5, 0, -.5); }
  }, { shape: 'circle', w: .55, h: .6, solid: false });

  /* ---- manhole cover: ring + patterned disc ---- */
  P.register('manhole', (b, o, lod) => {
    const tex = K.canvasTex('manhole', 128, 128, (x, w, h) => {
      x.fillStyle = '#34363a'; x.fillRect(0, 0, w, h); x.strokeStyle = '#1b1c1e'; x.lineWidth = 3;
      for (let r = 14; r < 62; r += 12) { x.beginPath(); x.arc(64, 64, r, 0, 7); x.stroke(); }
      for (let i = 0; i < 12; i++) { const a = i * PI / 6; x.beginPath(); x.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14); x.lineTo(64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60); x.stroke(); }
      x.fillStyle = '#4a4c52'; x.beginPath(); x.arc(64, 64, 9, 0, 7); x.fill(); x.fillStyle = '#8a8c92'; x.font = 'bold 12px Arial'; x.textAlign = 'center'; x.fillText('CITY', 64, 100);
    });
    const face = new T.MeshStandardMaterial({ map: tex, roughness: .55, metalness: .6 }); face.name = 'PROPS.manhole_face'; K.setMat('manholeFace', face);
    const s = seg(lod, 24, 12);
    b.add(new T.CylinderGeometry(.4, .4, .012, s), 'manholeFace', at(0, .022, 0));
    b.add(new T.CylinderGeometry(.43, .43, .008, s, 1, true), 'iron', at(0, .02, 0));
    b.add(new T.RingGeometry(.4, .46, s).rotateX(-PI / 2), 'iron', at(0, .016, 0));
  }, { shape: 'circle', w: .9, h: .02, solid: false });
})();
