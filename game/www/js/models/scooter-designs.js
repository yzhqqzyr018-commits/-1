/* Procedural hero scooters: BLAZE X, VOLT, ATLAS, PHANTOM (registered into SCOOTERS.designs).
   OWNER: W3 3D Model Artist.  Built with SKIT (scooter-kit.js) on the W3RIG contract skeleton (scooter.js).
   Every scooter = ONE uber material, one merged mesh per moving part (deck, steer, bar, forkF, [suspF], wheelF,
   wheelR, [suspR]) => 6..8 draw calls.  Pivots/axes follow the contract documented in scooter.js:
     steer/forkF local +Y = stem axis (raked back); bar frame world-aligned; wheels origin at hub, spin about local X.
   All geometry is authored in root space (y up, +Z forward, ground y = 0) and then moved into each part's rest frame
   (inverse of the part's rest matrix) by assemble(), so authoring never has to think about the pivot maths. */
(function () {
  'use strict';
  const K = window.SKIT, R = W3RIG, T = window.THREE, PI = Math.PI;
  const C = K.COMMON, SW = K.SW;
  const _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(), _u = new T.Vector3(0, 1, 0), _d = new T.Vector3(), _c = new T.Vector3();
  const mA = new T.Matrix4(), mB = new T.Matrix4(), mC = new T.Matrix4();
  const UC = K.cyl(1, 1, 1, 10), UC14 = K.cyl(1, 1, 1, 14);

  /* ---------------------------------------------------------------- authoring helpers */
  /* context: stem-axis maths. A(t) = point on the steering axis, t metres above the front axle. */
  function ctx(s) {
    const rake = s.rake, ca = Math.cos(rake), sa = Math.sin(rake), zF = s.wheelbase / 2, zR = -zF;
    return { s, rake, ca, sa, zF, zR, rF: s.rF, rR: s.rR, zAt: y => zF - sa * (y - s.rF) / ca, tAt: y => (y - s.rF) / ca };
  }
  /* add geometry in the stem-axis frame: x across, t along the axis (from the front axle), z perpendicular-forward */
  function Ax(c, P, geo, sw, x, t, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    mA.makeRotationX(-c.rake); mA.setPosition(0, c.rF, c.zF);
    _e.set(rx, ry, rz); _q.setFromEuler(_e); mB.compose(_p.set(x, t, z), _q, _s.set(sx, sy, sz)); mC.multiplyMatrices(mA, mB); P.addM(geo, sw, mC);
  }
  /* unit cylinder from point a to point b with radius r (optionally elliptical rx,rz) */
  function between(P, sw, a, b, r, r2) {
    _d.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); const L = _d.length(); if (L < 1e-5) return; _q.setFromUnitVectors(_u, _d.normalize());
    _c.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2); mC.compose(_c, _q, _s.set(r, L, r2 || r)); P.addM(UC, sw, mC);
  }
  const plane = (w, h) => new T.PlaneGeometry(w, h);

  /* assemble: skeleton + one mesh per part built from the Part lists */
  function assemble(id, s, fill, post) {
    const root = R.skeleton(s), c = ctx(s); if (post) post(root, c); root.updateMatrixWorld(true);
    const parts = root.userData.parts, P = {};
    for (const k of R.PART_KEYS) if (parts[k]) P[k] = new K.Part(id + '.' + k);
    fill(P, c, root);
    const mat = K.material();
    for (const k in P) {
      if (!P[k].items.length) continue;
      const geo = P[k].build(), inv = new T.Matrix4().copy(parts[k].matrixWorld).invert(); geo.applyMatrix4(inv); geo.computeBoundingSphere(); geo.computeBoundingBox();
      const m = new T.Mesh(geo, mat); m.name = id + '.' + k; m.castShadow = true; m.receiveShadow = false; parts[k].add(m);
    }
    return root;
  }

  /* wheel assembly at hub (0, y, z): tyre + rim/disc + hub + rotor + optional LED ring / knobs.  w = spec */
  function wheel(P, y, z, w) {
    P.add(K.tire(w.R, w.w, w.r0, { grooves: w.grooves || 0, seg: w.seg || 48, grooveDepth: w.gd, grooveW: w.gw }), C.tire, 0, y, z);
    if (w.knobs) P.add(K.knobs(w.R - .003, w.w, w.knobs, w.kn || {}), C.tire, 0, y, z);
    if (w.style === 'disc') P.add(K.rimDisc(w.r0, w.w * .82, { seg: 44, dish: w.dish }), w.rim, 0, y, z);
    else P.add(K.rimSpokes(w.r0, w.w * .85, w.n || 5, { seg: 44, spokeW: w.spokeW, spokeT: w.spokeT, twin: w.twin, hub: w.hub }), w.rim, 0, y, z);
    P.add(K.cylX(w.r0 * .2, w.w * 1.25, 14), C.aluDark, 0, y, z);                       /* axle + nuts */
    P.add(K.cylX(w.r0 * .27, w.w * .2, 16), w.hubCap || C.chrome, 0, y, z);
    if (w.rotor) P.add(K.rotor(w.rotor, w.r0 * .3, .0035, w.holes == null ? 14 : w.holes, .005, w.petal), C.disc, w.rotorX == null ? .03 : w.rotorX, y, z);
    if (w.ring) for (const sx of [-1, 1]) P.add(K.rotor(w.r0 - .012, w.r0 - .026, .004, 0), w.ring, sx * w.w * .36, y, z);
  }
  /* brake caliper (box + mounting bracket) around a rotor of radius rr at hub (x, y, z), mounted at angle a (from +Z towards +Y) */
  function caliper(P, sw, x, y, z, rr, a) {
    const cy = y + Math.sin(a) * rr * .8, cz = z + Math.cos(a) * rr * .8;
    P.add(K.rbox(.026, .05, .04, .008, .004), sw, x, cy, cz, a, 0, 0);
    P.add(K.cylX(.007, .05, 8), C.steel, x + .0, cy, cz + .0);
  }
  function grips(P, c, o) { /* handlebar tube + grips + levers (root-space), bar centre at (0, barY, zBar) */
    const by = o.barY, bz = c.zAt(by), hw = o.halfW, gx = o.gripX;
    if (o.riser) { for (const sx of [-1, 1]) { P.add(K.cylX(o.tubeR, (hw - o.riser) * 1.0, 12), o.barSw || C.alu, sx * ((hw + o.riser) / 2), by + o.rise, bz); P.add(K.cyl(o.tubeR, o.tubeR, o.rise, 10), o.barSw || C.alu, sx * o.riser, by + o.rise / 2, bz); } P.add(K.cylX(o.tubeR, o.riser * 2, 12), o.barSw || C.alu, 0, by, bz); }
    else P.add(K.cylX(o.tubeR, hw * 2, 14), o.barSw || C.alu, 0, by, bz);
    const gy = by + (o.riser ? o.rise : 0);
    for (const sx of [-1, 1]) {
      P.add(K.cylX(o.tubeR * 1.55, .125, 14), C.grip, sx * gx, gy, bz);                                  /* grip */
      P.add(K.cylX(o.tubeR * 1.9, .01, 14), C.rubber, sx * (gx + sx * .067), gy, bz);                    /* end flare */
      P.add(K.cylX(o.tubeR * 1.9, .014, 14), o.clampSw || C.aluDark, sx * (gx - sx * .075), gy, bz);     /* lock ring */
      /* brake lever: pivot blade swept forward + bracket */
      P.add(K.rbox(.022, .014, .05, .006, .003), o.leverBody || C.plastic, sx * (gx - sx * .1), gy - .006, bz + .02);
      P.add(K.rbox(.012, .008, .12, .004, .0025), o.lever || C.alu, sx * (gx - sx * .105), gy - .014, bz + .08, .12, sx * .05, 0);
      P.add(K.sphere(.007, 8, 6), o.lever || C.alu, sx * (gx - sx * .105), gy - .016, bz + .142);
    }
  }
  /* LCD dash on top of the bar centre: plastic housing + decal plane */
  function dash(P, c, o) {
    const by = o.barY, bz = c.zAt(by) - .005, w = o.dashW || .1, d = o.dashD || .07;
    P.add(K.rbox(w, .03, d, .014, .007), o.dashBody || C.plastic, 0, by + .033, bz, -.2, 0, 0);
    P.add(plane(w * .86, d * .8), o.dashSw || C.lcd, 0, by + .0495 + .012 * (d / .07), bz - .001, -PI / 2 + .45 + .2, 0, 0);
  }
  /* kick stand + latch on the deck (root space, left side) */
  function kickstand(P, y0, z, sw) {
    between(P, sw || C.aluDark, [.085, y0 - .045, z], [.19, .012, z - .03], .0105);
    P.add(K.rbox(.05, .016, .06, .006, .003), C.rubber, .19, .008, z - .03);
    P.add(K.cylX(.016, .03, 10), C.steel, .085, y0 - .045, z);
  }
  /* plan-view deck plate */
  function deckShape(zf, zr, wf, wr, rr) {
    const s = new T.Shape(); s.moveTo(-wf / 2 + rr, zf); s.lineTo(wf / 2 - rr, zf); s.quadraticCurveTo(wf / 2, zf, wf / 2, zf - rr); s.lineTo(wr / 2, zr + rr); s.quadraticCurveTo(wr / 2, zr, wr / 2 - rr, zr);
    s.lineTo(-wr / 2 + rr, zr); s.quadraticCurveTo(-wr / 2, zr, -wr / 2, zr + rr); s.lineTo(-wf / 2, zf - rr); s.quadraticCurveTo(-wf / 2, zf, -wf / 2 + rr, zf); return s;
  }
  /* deck: top plate, grip tape, rails, battery pod.  o: {top, zf, zr, wf, wr, th, body, rail, tape, pod:{w,h,l,z}} */
  function deck(P, o) {
    const th = o.th || .034, y = o.top - th / 2 - .006;
    P.add(K.plan(deckShape(o.zf, o.zr, o.wf, o.wr, o.rr || .05), th, .006), o.body, 0, y, 0);
    P.add(K.plan(deckShape(o.zf - .03, o.zr + .05, o.wf - .035, o.wr - .035, o.rr || .05), .008, .002), o.tape || C.grip, 0, o.top - .004, 0);
    for (const sx of [-1, 1]) P.add(K.rbox(.012, th + .012, o.zf - o.zr - .1, .005, .003), o.rail || o.body, sx * (o.wf + o.wr) / 4 * 1.02, y - .004, (o.zf + o.zr) / 2, 0, 0, 0);
    if (o.pod) { const p = o.pod; P.add(K.rbox(p.w, p.h, p.l, .02, .008), p.sw || C.aluDark, 0, o.top - th - p.h / 2 - .004, p.z); for (const sx of [-1, 1]) P.add(K.rbox(.01, p.h * .55, p.l * .9, .004, .002), p.sw2 || C.gloss, sx * (p.w / 2 - .002), o.top - th - p.h / 2 - .004, p.z); }
  }
  function ledStrip(P, sw, y, z0, z1, x) {
    for (const sx of [-1, 1]) P.add(K.rbox(.006, .006, z1 - z0, .002, .001), sw, sx * x, y, (z0 + z1) / 2);
  }
  function tailLight(P, sw, x, y, z, w, h, tilt) {
    P.add(K.rbox(w, h, .014, .005, .002), C.plasticMatte, x, y, z, tilt || 0, 0, 0);
    P.add(plane(w * .86, h * .72), sw, x, y, z - .0085, tilt || 0, PI, 0);
  }
  /* head tube + stem clamp ring (axis frame) */
  function headTube(P, c, t, r, sw, ringSw) {
    Ax(c, P, K.cyl(r * 1.2, r * 1.2, .14, 16), sw, 0, t, 0);
    Ax(c, P, K.cyl(r * 1.4, r * 1.4, .014, 16), ringSw || C.aluDark, 0, t + .075, 0);
    Ax(c, P, K.cyl(r * 1.4, r * 1.4, .014, 16), ringSw || C.aluDark, 0, t - .075, 0);
  }
  /* fork leg tube between axis stations (axis frame) */
  function leg(P, c, sw, x, t0, t1, r0, r1, z = 0) {
    Ax(c, P, K.cyl(r1, r0, t1 - t0, 12), sw, x, (t0 + t1) / 2, z);
  }
  function fenderFront(P, c, sw, R0, w) {
    const g = K.fender(R0, w, .25, 2.15, .006, .7, 28, 8);
    Ax(c, P, g, sw, 0, 0, 0);
  }

  const D = window.SCOOTERS.designs;

  /* ============================================================== BLAZE X - sporty: red/black, USD fork, discs, low bars */
  D.blaze = function () {
    const s = { wheelbase: 1.12, rF: .165, rR: .165, headY: .6, rake: .23, barY: 1.37, barZoff: 0, deckTop: .27, footF: .15, footR: -.2, gripX: .235, susp: true, suspR: null, forkY: -.07 };
    const red = SW(0xee3322, .32, .15, { paint: 1 }), red2 = SW(0xff5a1f, .35, .2, { paint: 2 }), blk = C.plastic, car = C.carbon, hot = SW(0xff3d22, .3, .2, { e: .55 });
    const rimSw = SW(0x2e3036, .32, .85, { d: 'brush', ds: .1 }), spring = SW(0xff3d22, .35, .6);
    return assemble('blaze', s, (P, c) => {
      const PD = P.deck, PS = P.steer, PB = P.bar, PF = P.forkF;
      /* ---- deck */
      deck(PD, { top: s.deckTop, zf: .42, zr: -.4, wf: .15, wr: .2, body: red, rail: car, tape: C.grip, th: .036, rr: .06, pod: { w: .13, h: .075, l: .42, z: .03, sw: C.aluDark, sw2: C.gloss } });
      ledStrip(PD, hot, s.deckTop - .062, -.15, .25, .062);
      /* neck gusset to the head tube (profile in YZ) */
      PD.add(K.side([[.36, s.deckTop - .035], [.5, s.deckTop - .035], [c.zAt(.62) + .02, .66], [c.zAt(.62) - .075, .68], [.3, s.deckTop + .02]], .1, .01, 0), car, 0, 0, 0);
      PD.add(K.rbox(.17, .02, .22, .012, .006), car, 0, s.deckTop - .02, .32);
      /* rear: tail wing, fender, brake light */
      PD.add(K.fender(s.rR + .016, .1, .2, 3.1, .007, .8, 26, 8), car, 0, s.rR, c.zR);
      PD.add(K.rbox(.2, .014, .09, .01, .005), car, 0, s.rR + .17, c.zR - .1, -.3, 0, 0);
      tailLight(PD, C.tailLed, 0, s.rR + .09, c.zR - .165, .13, .028, 0);
      PD.add(K.cylX(.012, .22, 10), C.steel, 0, s.rR, c.zR + .005);                                       /* rear axle (deck-fixed stub) */
      for (const sx of [-1, 1]) PD.add(K.rbox(.014, .1, .24, .006, .003), car, sx * .06, s.rR + .005, c.zR + .12, .22, 0, 0);   /* dropout arms */
      /* rear brake caliper on the deck-fixed arm */
      caliper(PD, red2, .03, s.rR, c.zR, .085, 1.0);
      kickstand(PD, s.deckTop, -.1, C.aluDark);
      PD.add(plane(.13, .033), SW(0xffffff, .3, 0, { uv: 'badge_blaze', e: .25 }), .071, s.deckTop - .035, .0, 0, PI / 2, 0);
      PD.add(plane(.13, .033), SW(0xffffff, .3, 0, { uv: 'badge_blaze', e: .25 }), -.071, s.deckTop - .035, .0, 0, -PI / 2, 0);
      /* ---- steer: stem (alu, kinked clamp), fold joint, light */
      const tHead = c.tAt(.62), tBar = c.tAt(s.barY);
      Ax(c, PS, K.cyl(.0235, .0265, tBar - tHead + .12, 18), C.alu, 0, (tHead + tBar) / 2, 0);
      headTube(PS, c, tHead + .02, .026, car, red2);
      Ax(c, PS, K.cyl(.032, .032, .05, 18), red2, 0, tHead + .36, 0);                                      /* fold clamp */
      Ax(c, PS, K.rbox(.018, .06, .03, .008, .004), blk, 0, tHead + .36, .04);
      Ax(c, PS, K.cyl(.011, .011, .075, 10).rotateZ(PI / 2), red2, 0, tHead + .36, .062);                  /* fold lever */
      Ax(c, PS, K.rbox(.085, .075, .05, .02, .01), blk, 0, tHead + .14, .045);                             /* head lamp pod */
      Ax(c, PS, plane(.07, .07), SW(0xfff7e8, .15, 0, { e: 2.4, uv: 'led' }), 0, tHead + .14, .0705, 0, 0, 0);
      Ax(c, PS, K.rbox(.2, .05, .06, .02, .01), car, 0, tHead + .035, 0);                                  /* steering crown housing */
      /* ---- bar */
      grips(PB, c, { barY: s.barY, halfW: .325, gripX: .235, tubeR: .0125, riser: .06, rise: .02, barSw: C.alu, lever: red2 });
      PB.add(K.rbox(.17, .03, .05, .01, .005), blk, 0, s.barY + .004, c.zAt(s.barY));
      dash(PB, c, { barY: s.barY + .004, dashW: .1, dashD: .068, dashSw: C.lcd });
      /* ---- fork: crown, USD stanchions, springs, fender */
      const lx = .058;
      Ax(c, PF, K.rbox(.17, .04, .06, .012, .006), car, 0, tHead - .08, 0);
      Ax(c, PF, K.rbox(.17, .035, .055, .012, .006), car, 0, tHead - .17, 0);
      for (const sx of [-1, 1]) { leg(PF, c, C.chrome, sx * lx, .13, tHead - .06, .0125, .0125); Ax(c, PF, K.spring(.0155, .0028, .1, 5), spring, sx * lx, .22, .0); }
      fenderFront(PF, c, red, s.rF + .022, .09);
      Ax(c, PF, K.rbox(.1, .018, .03, .008, .004), car, 0, .31, .115);
      /* ---- suspF: lower sliders with dropouts + caliper */
      const t0 = .0;
      for (const sx of [-1, 1]) { leg(P.suspF, c, C.gloss, sx * lx, t0 - .02, .17, .0175, .0175); Ax(c, P.suspF, K.rbox(.026, .06, .04, .01, .005), car, sx * lx, t0, 0); }
      Ax(c, P.suspF, K.rbox(.026, .05, .04, .008, .004), red2, .06, .02, .05, .4, 0, 0);               /* caliper */
      /* ---- wheels */
      const w = { R: s.rF, w: .07, r0: .105, grooves: 2, rim: rimSw, n: 6, spokeW: .02, twin: 0, rotor: .085, rotorX: .036, holes: 12, petal: 8, hub: .04 };
      wheel(P.wheelF, s.rF, c.zF, w);
      wheel(P.wheelR, s.rR, c.zR, Object.assign({}, w, { rotorX: .036 }));
    });
  };

  /* ============================================================== VOLT - urban commuter: white/teal, full fenders, big lamp, folding stem, basket-free */
  D.volt = function () {
    const s = { wheelbase: 1.16, rF: .18, rR: .18, headY: .66, rake: .26, barY: 1.46, barZoff: 0, deckTop: .3, footF: .14, footR: -.24, gripX: .25, susp: false, suspR: null, forkY: -.08 };
    const body = SW(0xeef2f2, .38, .05, { paint: 1 }), teal = SW(0x14b8a6, .35, .1, { paint: 2 }), dark = C.plastic;
    const rimSw = SW(0xd9dde0, .28, .9, { d: 'brush', ds: .1 });
    return assemble('volt', s, (P, c) => {
      const PD = P.deck, PS = P.steer, PB = P.bar, PF = P.forkF;
      deck(PD, { top: s.deckTop, zf: .46, zr: -.46, wf: .17, wr: .21, body: SW(0xdfe5e5, .4, .05, { paint: 1 }), rail: teal, tape: SW(0x3a3d41, .96, 0, { d: 'grip', ds: .09 }), th: .045, rr: .07, pod: { w: .15, h: .085, l: .5, z: .02, sw: body, sw2: teal } });
      /* sloping neck */
      PD.add(K.side([[.38, s.deckTop - .04], [.56, s.deckTop - .02], [c.zAt(.7) + .025, .72], [c.zAt(.7) - .08, .74], [.33, s.deckTop + .03]], .12, .012, 0), body, 0, 0, 0);
      PD.add(K.rbox(.12, .02, .2, .01, .005), teal, 0, s.deckTop - .005, .31);
      /* rear fender + stays + light */
      PD.add(K.fender(s.rR + .02, .105, .0, 3.35, .007, .7, 28, 8), body, 0, s.rR, c.zR);
      tailLight(PD, C.tailLed, 0, s.rR + .105, c.zR - .19, .12, .03, .18);
      PD.add(K.rbox(.04, .03, .02, .007, .003), C.reflector, 0, s.rR + .15, c.zR - .165, 0, 0, 0);
      PD.add(K.cylX(.012, .22, 10), C.steel, 0, s.rR, c.zR + .005);
      for (const sx of [-1, 1]) PD.add(K.rbox(.014, .12, .26, .006, .003), dark, sx * .06, s.rR + .03, c.zR + .13, .24, 0, 0);
      kickstand(PD, s.deckTop, -.12);
      ledStrip(PD, SW(0x43e8ff, .3, 0, { e: 1.2 }), s.deckTop - .08, -.2, .3, .085);
      PD.add(plane(.2, .05), SW(0xffffff, .3, 0, { uv: 'badge_volt' }), .0835, s.deckTop - .018, .28, 0, PI / 2, 0);
      PD.add(plane(.2, .05), SW(0xffffff, .3, 0, { uv: 'badge_volt' }), -.0835, s.deckTop - .018, .28, 0, -PI / 2, 0);
      /* steer: stem with folding hinge + big lamp */
      const tHead = c.tAt(.72), tBar = c.tAt(s.barY);
      Ax(c, PS, K.cyl(.0255, .0285, tBar - tHead + .12, 20), body, 0, (tHead + tBar) / 2, 0);
      headTube(PS, c, tHead + .02, .03, body, teal);
      Ax(c, PS, K.cyl(.036, .036, .07, 20), C.aluDark, 0, tHead + .3, 0);                                 /* hinge barrel */
      Ax(c, PS, K.rbox(.02, .09, .035, .01, .005), teal, 0, tHead + .3, -.035);                           /* fold latch */
      Ax(c, PS, K.rbox(.105, .12, .06, .03, .014), dark, 0, tHead + .1, .062);                             /* lamp housing */
      Ax(c, PS, plane(.085, .085), SW(0xfff7e8, .15, 0, { e: 2.5, uv: 'led' }), 0, tHead + .1, .0925, 0, 0, 0);
      Ax(c, PS, K.cyl(.045, .045, .02, 24).rotateX(PI / 2), C.chrome, 0, tHead + .1, .09);
      Ax(c, PS, plane(.06, .015), SW(0xffffff, .3, 0, { uv: 'badge_volt' }), 0, tHead + .22, .0295, 0, 0, 0);
      Ax(c, PS, K.rbox(.04, .09, .02, .006, .003), dark, 0, tHead + .5, .033);                              /* controller strip */
      /* bar: swept commuter bar, wide dash */
      grips(PB, c, { barY: s.barY, halfW: .32, gripX: .25, tubeR: .0125, barSw: C.alu, lever: teal });
      PB.add(K.rbox(.2, .036, .08, .016, .007), dark, 0, s.barY + .02, c.zAt(s.barY) - .002, -.1, 0, 0);
      PB.add(plane(.17, .068), C.lcd2, 0, s.barY + .0415, c.zAt(s.barY) - .002, -PI / 2 + .1 + .45 + .22, 0, 0);
      PB.add(K.cylX(.012, .1, 10), C.aluDark, .14, s.barY - .003, c.zAt(s.barY) + .01);
      for (const sx of [-1, 1]) PB.add(K.sphere(.016, 10, 8), teal, sx * .125, s.barY + .016, c.zAt(s.barY) + .028);   /* bell + thumb throttle knobs */
      /* fork: twin blades, fender, fender stays */
      for (const sx of [-1, 1]) { leg(PF, c, body, sx * .052, .0, tHead - .02, .0155, .0165); Ax(c, PF, K.rbox(.03, .06, .045, .012, .006), C.aluDark, sx * .052, .0, 0); }
      Ax(c, PF, K.rbox(.15, .042, .06, .016, .008), body, 0, tHead - .08, 0);
      fenderFront(PF, c, body, s.rF + .022, .1);
      for (const sx of [-1, 1]) leg(PF, c, dark, sx * .05, .04, .22, .005, .005, .052);
      /* wheels: disc cover style with drum motor look */
      const w = { R: s.rF, w: .068, r0: .118, grooves: 3, rim: rimSw, style: 'disc', dish: .01, rotor: 0, ring: SW(0x14b8a6, .3, 0, { e: 1.0 }), hubCap: teal };
      wheel(P.wheelF, s.rF, c.zF, Object.assign({}, w, { rotor: .09, rotorX: .034, ring: null, style: 'spokes', n: 5, spokeW: .02, hub: .045 }));
      wheel(P.wheelR, s.rR, c.zR, Object.assign({}, w, { rotor: 0 }));
    });
  };

  /* ============================================================== ATLAS - off-road: fat knobbies, dual suspension, orange/olive */
  D.atlas = function () {
    const s = { wheelbase: 1.2, rF: .225, rR: .225, headY: .72, rake: .3, barY: 1.52, barZoff: 0, deckTop: .37, footF: .16, footR: -.24, gripX: .27, susp: true, suspR: { y: .36, z: -.3 }, forkY: -.08 };
    const olive = SW(0x6a7d33, .55, .1, { paint: 1 }), org = SW(0xff8a1c, .4, .2, { paint: 2 }), blk = C.plasticMatte, gold = SW(0xd9b24a, .25, .95);
    const rimSw = SW(0xff8a1c, .35, .85, { paint: 2 }), spring = SW(0xff8a1c, .35, .6, { paint: 2 });
    return assemble('atlas', s, (P, c) => {
      const PD = P.deck, PS = P.steer, PB = P.bar, PF = P.forkF;
      deck(PD, { top: s.deckTop, zf: .46, zr: -.34, wf: .2, wr: .24, body: olive, rail: C.aluDark, tape: SW(0x33362f, .97, 0, { d: 'grip', ds: .07 }), th: .05, rr: .05, pod: { w: .17, h: .1, l: .46, z: .0, sw: C.aluDark, sw2: org } });
      /* skid plate + rails */
      PD.add(K.rbox(.2, .014, .5, .01, .005), C.alu, 0, s.deckTop - .185, .0);
      PD.add(K.side([[.38, s.deckTop - .05], [.56, s.deckTop - .04], [c.zAt(.8) + .03, .8], [c.zAt(.8) - .09, .82], [.34, s.deckTop + .03]], .13, .012, 0), olive, 0, 0, 0);
      for (const sx of [-1, 1]) PD.add(K.rbox(.016, .04, .6, .006, .003), blk, sx * .125, s.deckTop - .005, .02);          /* deck side guards */
      /* rear mudguard high + frame loop */
      PD.add(K.fender(s.rR + .04, .13, .0, 2.9, .008, .8, 24, 8), olive, 0, s.rR + .005, -.62);
      tailLight(PD, C.tailLed, 0, .38, -.78, .12, .032, .5);
      kickstand(PD, s.deckTop, -.05);
      PD.add(plane(.26, .065), SW(0xffffff, .3, 0, { uv: 'badge_atlas' }), .1015, s.deckTop - .02, .18, 0, PI / 2, 0);
      PD.add(plane(.26, .065), SW(0xffffff, .3, 0, { uv: 'badge_atlas' }), -.1015, s.deckTop - .02, .18, 0, -PI / 2, 0);
      /* ---- steer */
      const tHead = c.tAt(.8), tBar = c.tAt(s.barY);
      Ax(c, PS, K.cyl(.0275, .03, tBar - tHead + .12, 18), C.aluDark, 0, (tHead + tBar) / 2, 0);
      headTube(PS, c, tHead + .02, .032, olive, org);
      Ax(c, PS, K.cyl(.037, .037, .06, 18), org, 0, tHead + .33, 0);
      Ax(c, PS, K.rbox(.05, .09, .05, .014, .006), blk, 0, tHead + .55, .04);                                /* control box */
      Ax(c, PS, K.rbox(.15, .09, .07, .022, .01), blk, 0, tHead + .1, .065);                                /* twin headlight pod */
      for (const sx of [-1, 1]) { Ax(c, PS, plane(.052, .052), SW(0xfff7e8, .15, 0, { e: 2.4, uv: 'led' }), sx * .036, tHead + .1, .1008, 0, 0, 0); Ax(c, PS, K.cyl(.029, .029, .02, 18).rotateX(PI / 2), C.alu, sx * .036, tHead + .1, .098); }
      Ax(c, PS, K.rbox(.036, .06, .02, .005, .0025), C.reflector, 0, tHead - .02, .045);
      /* ---- bar: wide moto-bar with crossbrace + round dial */
      const bz = c.zAt(s.barY);
      grips(PB, c, { barY: s.barY, halfW: .36, gripX: .27, tubeR: .014, riser: .075, rise: .035, barSw: SW(0x26282a, .35, .9, { d: 'brush', ds: .1 }), lever: org, clampSw: org });
      PB.add(K.cylX(.0095, .5, 10), C.aluDark, 0, s.barY + .045, bz + .0);                                  /* cross brace */
      for (const sx of [-1, 1]) PB.add(K.rbox(.04, .03, .05, .008, .004), C.aluDark, sx * .115, s.barY + .028, bz);
      PB.add(K.cyl(.05, .055, .035, 24), blk, 0, s.barY + .075, bz - .005, -.3, 0, 0);
      PB.add(new T.CircleGeometry(.0455, 24), C.dial, 0, s.barY + .0925, bz - .0105, -PI / 2 + .3 + .15, 0, PI);
      PB.add(K.cylX(.007, .12, 8), gold, .0, s.barY + .075, bz + .045);
      /* ---- fork: upper tubes (gold anodised), brace; suspF sliders + spring cartridges */
      const lx = .075;
      Ax(c, PF, K.rbox(.2, .045, .07, .014, .007), C.aluDark, 0, tHead - .085, 0);
      Ax(c, PF, K.rbox(.2, .04, .065, .014, .007), C.aluDark, 0, tHead - .19, 0);
      for (const sx of [-1, 1]) { leg(PF, c, gold, sx * lx, .16, tHead - .06, .016, .016); Ax(c, PF, K.spring(.021, .0035, .12, 6), spring, sx * lx, .24, 0); Ax(c, PF, K.cyl(.02, .02, .035, 12), org, sx * lx, tHead - .06, 0); }
      Ax(c, PF, K.fender(s.rF + .035, .13, .1, 2.3, .007, .8, 24, 8), olive, 0, 0, 0);
      Ax(c, PF, K.rbox(.17, .025, .035, .01, .005), olive, 0, .39, .15);
      for (const sx of [-1, 1]) Ax(c, PF, K.cyl(.007, .007, .16, 8), C.aluDark, sx * .075, .31, .09, .9, 0, 0);
      for (const sx of [-1, 1]) { leg(P.suspF, c, C.gloss, sx * lx, -.03, .2, .0225, .0225); Ax(c, P.suspF, K.rbox(.032, .08, .05, .012, .006), blk, sx * lx, 0, 0); }
      Ax(c, P.suspF, K.rbox(.026, .055, .045, .01, .005), org, .1, .0, .06, .4, 0, 0);
      /* ---- rear swing arm + shock (suspR) */
      const pv = [0, s.suspR.y, s.suspR.z], ax = [0, s.rR, c.zR];
      for (const sx of [-1, 1]) { between(P.suspR, olive, [sx * .09, pv[1], pv[2]], [sx * .075, ax[1], ax[2]], .019, .026); P.suspR.add(K.rbox(.026, .07, .05, .01, .005), blk, sx * .075, ax[1], ax[2]); }
      P.suspR.add(K.cylX(.018, .2, 12), C.aluDark, 0, pv[1], pv[2]);
      between(P.suspR, C.aluDark, [0, .52, -.1], [0, .44, -.26], .017);
      between(P.suspR, org, [0, .46, -.2], [0, .52, -.12], .026, .026);
      between(P.suspR, C.gloss, [0, .5, -.12], [0, .53, -.08], .013);
      P.suspR.add(K.rbox(.2, .016, .1, .008, .004), olive, 0, s.rR + .17, c.zR + .02, .15, 0, 0);               /* arm cross-member */
      P.suspR.add(K.rbox(.026, .06, .05, .01, .005), org, .075, ax[1] + .02, ax[2] + .035, 0, 0, 0);
      /* ---- wheels */
      const w = { R: s.rF, w: .1, r0: .122, rim: SW(0x32343a, .42, .85, { d: 'brush', ds: .1 }), style: 'spokes', n: 8, spokeW: .017, twin: .012, hub: .05, knobs: 22, kn: { h: .016, w: .028, l: .03 }, hubCap: org, rotor: .1, rotorX: .05, holes: 16, petal: 6, seg: 52 };
      wheel(P.wheelF, s.rF, c.zF, w);
      wheel(P.wheelR, s.rR, c.zR, Object.assign({}, w, { rotor: .095 }));
      P.wheelF.add(K.rimDisc(.123, .028, { seg: 36 }), rimSw, .0, s.rF, c.zF);
    });
  };

  /* ============================================================== PHANTOM - premium: carbon twill, single-sided arms, LED rings */
  D.phantom = function () {
    const s = { wheelbase: 1.14, rF: .175, rR: .175, headY: .62, rake: .25, barY: 1.42, barZoff: 0, deckTop: .26, footF: .13, footR: -.22, gripX: .235, susp: false, suspR: null, forkY: -.06 };
    const car = SW(0x363941, .22, .3, { d: 'carbon', ds: .042, paint: 1 }), blk = SW(0x1a1c21, .2, .35), cy = SW(0x46f0ff, .25, 0, { e: 1.8, paint: 2 }), titan = SW(0x6b7078, .25, .95, { d: 'brush', ds: .08 });
    const rimSw = SW(0x3b3e46, .24, .35, { d: 'carbon', ds: .04 });
    return assemble('phantom', s, (P, c) => {
      const PD = P.deck, PS = P.steer, PB = P.bar, PF = P.forkF;
      deck(PD, { top: s.deckTop, zf: .44, zr: -.41, wf: .13, wr: .21, body: car, rail: blk, tape: SW(0x25272b, .96, 0, { d: 'grip', ds: .08 }), th: .03, rr: .07, pod: { w: .12, h: .06, l: .5, z: .03, sw: blk, sw2: blk } });
      ledStrip(PD, cy, s.deckTop - .045, -.28, .32, .108);
      PD.add(K.rbox(.1, .004, .5, .002, .001), cy, 0, s.deckTop - .0925, .03);                                       /* underglow */
      PD.add(K.side([[.36, s.deckTop - .03], [.5, s.deckTop - .03], [c.zAt(.66) + .02, .7], [c.zAt(.66) - .07, .72], [.3, s.deckTop + .02]], .09, .01, 0), car, 0, 0, 0);
      /* rear: single-sided carbon arm (right), turbine fender, light bar */
      PD.add(K.fender(s.rR + .014, .09, .35, 2.95, .006, .9, 26, 8), car, 0, s.rR, c.zR);
      PD.add(K.rbox(.2, .012, .06, .008, .004), car, 0, s.rR + .06, c.zR - .18, .1, 0, 0);
      tailLight(PD, C.tailLed, 0, s.rR + .12, c.zR - .186, .17, .028, .2);
      PD.add(K.rbox(.2, .01, .012, .004, .002), cy, 0, s.rR + .145, c.zR - .19, .2, 0, 0);
      PD.add(K.rbox(.022, .1, .28, .008, .004), blk, -.058, s.rR + .03, c.zR + .14, .22, 0, 0);
      PD.add(K.cylX(.013, .1, 12), titan, -.045, s.rR, c.zR);
      PD.add(plane(.2, .05), SW(0xffffff, .3, 0, { uv: 'badge_phantom', e: .5 }), .066, s.deckTop - .018, .2, 0, PI / 2, 0);
      PD.add(plane(.2, .05), SW(0xffffff, .3, 0, { uv: 'badge_phantom', e: .5 }), -.066, s.deckTop - .018, .2, 0, -PI / 2, 0);
      kickstand(PD, s.deckTop, -.15, titan);
      caliper(PD, cy, .036, s.rR, c.zR, .088, 1.0);
      /* ---- steer: monocoque carbon stem */
      const tHead = c.tAt(.66), tBar = c.tAt(s.barY);
      Ax(c, PS, K.cyl(.02, .0305, tBar - tHead + .1, 20), car, 0, (tHead + tBar) / 2, 0);
      Ax(c, PS, K.cyl(.0335, .0335, .018, 20), titan, 0, tHead + .02, 0); Ax(c, PS, K.cyl(.0335, .0335, .018, 20), titan, 0, tHead + .3, 0);
      Ax(c, PS, K.rbox(.022, .21, .02, .008, .004), cy, 0, tHead + .17, .03);                                     /* LED spine */
      Ax(c, PS, K.rbox(.13, .045, .05, .02, .01), blk, 0, tHead + .035, .035);
      Ax(c, PS, plane(.118, .03), SW(0xfff7e8, .15, 0, { e: 2.6, uv: 'led' }), 0, tHead + .035, .0605, 0, 0, 0);   /* slim DRL */
      Ax(c, PS, K.cyl(.012, .012, .1, 12).rotateZ(PI / 2), C.chrome, 0, tHead + .3, .035);                       /* quick-release */
      /* bar: flat carbon bar, floating display */
      const bz = c.zAt(s.barY);
      grips(PB, c, { barY: s.barY, halfW: .31, gripX: .235, tubeR: .0115, barSw: car, lever: cy, leverBody: blk, clampSw: titan });
      PB.add(K.rbox(.16, .02, .05, .01, .005), blk, 0, s.barY + .012, bz);
      PB.add(K.rbox(.095, .012, .07, .006, .003), blk, 0, s.barY + .034, bz - .015, -.32, 0, 0);
      PB.add(plane(.085, .052), C.lcd, 0, s.barY + .0415, bz - .0155, -PI / 2 + .35 + .22, 0, 0);
      /* fork: sleek twin blades with offset single caliper + carbon fender */
      for (const sx of [-1, 1]) { leg(PF, c, car, sx * .054, .0, tHead - .02, .0135, .0145) }
      Ax(c, PF, K.rbox(.14, .035, .05, .014, .007), blk, 0, tHead - .06, 0);
      Ax(c, PF, K.rbox(.026, .06, .04, .01, .005), titan, .054, 0, 0); Ax(c, PF, K.rbox(.026, .06, .04, .01, .005), titan, -.054, 0, 0);
      fenderFront(PF, c, car, s.rF + .02, .092);
      Ax(c, PF, K.rbox(.026, .05, .04, .008, .004), cy, -.062, .05, .075, .5, 0, 0);
      /* wheels: carbon aero discs with LED ring */
      const w = { R: s.rF, w: .066, r0: .12, grooves: 2, rim: rimSw, style: 'disc', dish: .01, ring: cy, hubCap: titan, rotor: .088, rotorX: -.04, holes: 12, petal: 10 };
      wheel(P.wheelF, s.rF, c.zF, w);
      wheel(P.wheelR, s.rR, c.zR, Object.assign({}, w, { rotorX: .036 }));
    });
  };

  /* ============================================================== ESP PRO STUNT (id 'pro') - electric stunt scooter
     Node contract (differs from the street scooters in ONE way: the DECK pivot sits ON the headtube axis, so a tailwhip is a plain rotation):
       root
        |- part:deck   pivot = point on the headtube axis (mount height), rest rotation.x = -rake  => local +Y IS the headtube axis.
        |     Tailwhip:  deck.quaternion = restQ * Ry(angle)  (rotate about local Y; carries the rear wheel, anchors footF/footR, battery, motor).
        |     |- part:wheelR   (hub, spins on local X)             |- anchor:footF / anchor:footR
        |- steerMount (rake)  >  part:steer (headtube axis, local +Y; rotation.y = steer / BARSPIN: carries bar + fork + front wheel)
        |     |- part:bar  (T-bar: tube + grips + bar ends, world-aligned)   |- anchor:gripL / anchor:gripR
        |     |- part:forkF (fork legs + crown)  >  part:wheelF (hub, spins on local X)
     userData: wheelRadius .055, headAxis = {point (root space), rake}, stunt = true, tailwhipNode = 'deck', barspinNode = 'steer'. */
  D.pro = function () {
    const s = { wheelbase: .6, rF: .055, rR: .055, headY: .24, rake: .14, barY: .84, barZoff: 0, deckTop: .115, footF: .12, footR: -.08, gripX: .2, susp: false, suspR: null, forkY: -.05 };
    const deckBlk = SW(0x2a2c30, .82, .08), tape = SW(0x3a3d41, .97, 0, { d: 'grip', ds: .05 }), sat = SW(0x2d2f35, .4, .85, { d: 'brush', ds: .08 }), gripSw = SW(0x26272a, .92, 0),
      teal = SW(0x19d1bd, .3, .15), tealE = SW(0x19d1bd, .3, 0, { e: .6 }), urethane = SW(0x30343a, .55, 0), led = SW(0x6ffff0, .3, 0, { e: 1.6 }), metal = SW(0x555a62, .35, .9, { d: 'brush', ds: .06 });
    return assemble('pro', s, (P, c) => {
      const PD = P.deck, PS = P.steer, PB = P.bar, PF = P.forkF, top = s.deckTop, tHT = c.tAt(.28);
      /* ---- deck: narrow 12 x 51 cm plate + grip tape, slim battery pod, integrated headtube + gusset */
      PD.add(K.plan(deckShape(.27, -.24, .12, .12, .035), .03, .005), deckBlk, 0, top - .021, 0);
      PD.add(K.plan(deckShape(.245, -.225, .105, .105, .03), .006, .002), tape, 0, top - .003, 0);
      for (const sx of [-1, 1]) PD.add(K.rbox(.01, .036, .5, .004, .002), deckBlk, sx * .06, top - .024, .015);
      PD.add(K.rbox(.07, .024, .3, .012, .006), SW(0x1c1e22, .6, .3), 0, top - .048, .0);                              /* slim battery under the deck */
      PD.add(K.rbox(.074, .005, .3, .002, .001), led, 0, top - .0615, .0);                                              /* thin LED strip under the battery */
      ledStrip(PD, led, top - .036, -.2, .22, .0612);
      PD.add(K.rbox(.06, .016, .05, .006, .003), SW(0x1c1e22, .6, .3), 0, top - .035, -.2);                              /* controller */
      PD.add(plane(.07, .012), SW(0xffffff, .3, 0, { uv: 'badge_phantom', e: .3 }), 0, top + .0005, -.17, -PI / 2, 0, 0);
      /* integrated headtube + gusset */
      Ax(c, PD, K.cyl(.0235, .0235, .17, 20), sat, 0, tHT, 0);
      Ax(c, PD, K.cyl(.027, .027, .012, 20), metal, 0, tHT + .088, 0); Ax(c, PD, K.cyl(.027, .027, .012, 20), metal, 0, tHT - .088, 0);
      PD.add(K.side([[.2, top - .033], [c.zAt(.115) + .004, top - .033], [c.zAt(.2) + .03, .2], [c.zAt(.2) - .012, .22], [.215, top]], .045, .008, 0), deckBlk, 0, 0, 0);
      /* rear: dropout plates, flex fender, small hub motor */
      for (const sx of [-1, 1]) PD.add(K.rbox(.008, .05, .105, .006, .003), sat, sx * .0235, s.rR + .004, c.zR + .05, -.15, 0, 0);
      PD.add(K.fender(s.rR + .008, .034, .25, 2.2, .004, .8, 24, 6), sat, 0, s.rR, c.zR);
      PD.add(K.rbox(.04, .006, .02, .003, .0015), SW(0xff2a1a, .25, 0, { e: 1.4 }), 0, top - .018, -.245);
      /* ---- steer: collar + one-piece satin T-bar post (bar part carries the cross tube) */
      const tBar = c.tAt(s.barY);
      Ax(c, PS, K.cyl(.0235, .0235, .035, 20), metal, 0, tHT + .125, 0);                                          /* compact clamp collar */
      for (const sx of [-1, 1]) Ax(c, PS, K.cylX(.0045, .02, 8), SW(0x9aa0a8, .3, .95), sx * .027, tHT + .125, .0, 0, 0, 0);
      Ax(c, PS, K.cyl(.0145, .0145, tBar - tHT - .05, 18), sat, 0, (tBar + tHT + .05) / 2, 0);
      Ax(c, PS, K.cyl(.0145, .0145, .17, 18), sat, 0, tHT, 0);                                                    /* steerer inside the headtube */
      /* ---- bar: T-bar cross tube (one piece with the post), black grips, bar ends */
      const by = s.barY, bz = c.zAt(by), hw = .265;
      PB.add(K.cylX(.0125, hw * 2 - .02, 16), sat, 0, by, bz);
      PB.add(K.rbox(.05, .03, .036, .012, .006), sat, 0, by, bz);                                                 /* T junction */
      for (const sx of [-1, 1]) {
        PB.add(K.cylX(.0185, .13, 16), gripSw, sx * s.gripX, by, bz);                                              /* grip */
        PB.add(K.cylX(.016, .014, 14), teal, sx * (hw - .003), by, bz);                                            /* bar end (teal accent) */
        PB.add(K.cylX(.015, .01, 14), metal, sx * (s.gripX - .075), by, bz);                                       /* lock ring */
        PB.add(K.sphere(.0125, 10, 8), sat, sx * (hw - .002), by, bz);
      }
      /* ---- fork: two slim legs + crown, dropouts */
      const tCrown = .12;
      Ax(c, PF, K.rbox(.07, .016, .03, .01, .005), sat, 0, tCrown, 0);
      for (const sx of [-1, 1]) { leg(PF, c, sat, sx * .0235, .0, tCrown, .0085, .0095); Ax(c, PF, K.rbox(.008, .028, .03, .004, .002), metal, sx * .0235, .0, 0); }
      Ax(c, PF, K.cyl(.0185, .0185, .03, 16), metal, 0, tCrown + .016, 0);
      /* ---- wheels: 110 mm solid-core, teal cores */
      const wheel110 = (Pw, y, z, motor) => {
        Pw.add(K.tire(.055, .03, .04, { grooves: 0, seg: 40 }), urethane, 0, y, z);
        Pw.add(K.rimSpokes(.043, .026, 6, { seg: 40, spokeW: .013, spokeT: .02, hub: .014 }), teal, 0, y, z);
        Pw.add(K.cylX(.0095, .054, 12), metal, 0, y, z);
        if (motor) { for (const sx of [-1, 1]) Pw.add(K.cylX(.03, .01, 18), SW(0x24262b, .45, .8), sx * .02, y, z); Pw.add(K.cylX(.0295, .002, 18), tealE, .0255, y, z); }
      };
      wheel110(P.wheelF, s.rF, c.zF, false); wheel110(P.wheelR, s.rR, c.zR, true);
    }, (root, c) => {
      /* deck pivot ON the headtube axis (see node contract above): re-express the deck's children in that frame */
      const mount = root.getObjectByName('steerMount'), deck = root.userData.parts.deck;
      deck.position.copy(mount.position); deck.rotation.set(-c.rake, 0, 0); deck.updateMatrixWorld(true);
      const inv = new T.Matrix4().copy(deck.matrixWorld).invert();
      for (const ch of deck.children) { ch.position.applyMatrix4(inv); }
      root.userData.headAxis = { point: { x: mount.position.x, y: mount.position.y, z: mount.position.z }, rake: c.rake }; root.userData.stunt = true; root.userData.tailwhipNode = 'part:deck'; root.userData.barspinNode = 'part:steer';
    });
  };
})();
