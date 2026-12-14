/* Non-player characters (pedestrians, spectators, NPC / ghost riders).
   OWNER: W3 3D Model Artist (looks/geometry) — animated by W11 (js/anim/world-anim.js).
   Contract:
     CHARACTERS.create({seed, kind:'pedestrian'|'rider'|'spectator', shirt, pants, skin, hair, helmet, style...}) -> Object3D
       Faces +Z, feet at y = 0, height ~1.75 m * variation. ONE draw call per character: the body is a single SkinnedMesh with
       rigid skinning (every vertex 100% weighted to one joint); the joints are THREE.Bone objects with the SAME names and
       hierarchy as the rigged rider so one animation code path drives both:
         Hips > Spine > Chest > Neck > Head
         Chest > Shoulder.L > Elbow.L > Wrist.L      (.L = character's left = +X side)
         Hips  > Hip.L > Knee.L > Ankle.L
       root.userData.joints = {name: Bone}; every joint's rest rotation is (0,0,0) = standing, arms down.
     Variation per seed: height (0.92-1.08), build (slim/average/broad), skin, hair style (short, long, bun, cap, beanie, bald),
       tops (tee / long sleeve / hoodie), bottoms (jeans / shorts), accessories (backpack, glasses, headphones), shoes.
     All characters share ONE material (vertex colours, skinning) -> pedestrians batch into 1 call each, <= ~1.3k tris.
   CHARACTERS.tris(obj) -> triangle count.  RIDER.createNPC() (rider.js) builds on CHARACTERS.create(kind:'rider'). */
window.CHARACTERS = (function () {
  'use strict';
  const SHIRTS = [0x2f6fb5, 0xc0392b, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xecf0f1, 0x34495e, 0xe67e22, 0x16a085, 0x7f8c8d, 0xd35486, 0x1abc9c];
  const PANTS = [0x1f2a44, 0x2c2c2c, 0x5d4a3a, 0x3b5b7a, 0x6b6b6b, 0x23395d, 0x4a5a3a];
  const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac, 0xb87a4b];
  const HAIR = [0x2b1b0e, 0x4a2f1a, 0x1a1a1a, 0x8a5a2b, 0xd9b26f, 0x9b3d1f, 0x777777];
  const ACC = [0x222222, 0xe74c3c, 0x2980b9, 0xf39c12, 0x27ae60];
  let sharedMat = null;
  function material() { /* one material for every character: vertex colours + rigid skinning (r128: skinning flag) */
    return sharedMat || (sharedMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .86, metalness: 0, skinning: true }));
  }
  const col = new T.Color();
  /* rest positions (world, root space) of the joints; hierarchy offsets below are derived from these */
  const JOINTS = [ /* name, parent, rest position (root space) */
    ['Hips', null, 0, .95, 0], ['Spine', 'Hips', 0, 1.03, 0], ['Chest', 'Spine', 0, 1.25, 0], ['Neck', 'Chest', 0, 1.52, 0], ['Head', 'Neck', 0, 1.6, 0],
    ['Shoulder.L', 'Chest', .2, 1.47, 0], ['Elbow.L', 'Shoulder.L', .2, 1.19, 0], ['Wrist.L', 'Elbow.L', .2, .94, 0],
    ['Shoulder.R', 'Chest', -.2, 1.47, 0], ['Elbow.R', 'Shoulder.R', -.2, 1.19, 0], ['Wrist.R', 'Elbow.R', -.2, .94, 0],
    ['Hip.L', 'Hips', .09, .89, 0], ['Knee.L', 'Hip.L', .09, .46, 0], ['Ankle.L', 'Knee.L', .09, .05, 0],
    ['Hip.R', 'Hips', -.09, .89, 0], ['Knee.R', 'Hip.R', -.09, .46, 0], ['Ankle.R', 'Knee.R', -.09, .05, 0]];
  const IDX = {}; JOINTS.forEach((j, i) => IDX[j[0]] = i);
  /* geometry accumulator: every primitive is transformed into root space, coloured and bound 100% to one joint */
  function Acc() { return { p: [], n: [], c: [], si: [], sw: [], ix: [], tris: 0 }; }
  const _m = new T.Matrix4(), _nm = new T.Matrix3(), _v = new T.Vector3(), _q = new T.Quaternion(), _s = new T.Vector3(), _e = new T.Euler();
  const baseCache = {};
  const base = (key, make) => baseCache[key] || (baseCache[key] = make());
  function add(acc, joint, geo, color, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
    _q.setFromEuler(_e.set(rx, ry, rz)); _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz)); _nm.getNormalMatrix(_m); col.setHex(color).convertSRGBToLinear();
    const pa = geo.attributes.position, na = geo.attributes.normal, off = acc.p.length / 3, ji = IDX[joint];
    for (let i = 0; i < pa.count; i++) {
      _v.fromBufferAttribute(pa, i).applyMatrix4(_m); acc.p.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(na, i).applyMatrix3(_nm).normalize(); acc.n.push(_v.x, _v.y, _v.z);
      acc.c.push(col.r, col.g, col.b); acc.si.push(ji, 0, 0, 0); acc.sw.push(1, 0, 0, 0);
    }
    if (geo.index) for (let i = 0; i < geo.index.count; i++) acc.ix.push(off + geo.index.getX(i)); else for (let i = 0; i < pa.count; i++) acc.ix.push(off + i);
    acc.tris += (geo.index ? geo.index.count : pa.count) / 3;
  }
  const cyl = (seg, open) => base('cyl' + seg + open, () => new T.CylinderGeometry(1, 1, 1, seg, 1, open));
  const cone = (seg) => base('cone' + seg, () => new T.CylinderGeometry(1, .72, 1, seg, 1, false));
  const sph = (w, h) => base('sph' + w + '_' + h, () => new T.SphereGeometry(1, w, h));
  const dome = (w, h) => base('dome' + w + '_' + h, () => new T.SphereGeometry(1, w, h, 0, PI * 2, 0, PI * .55));
  const box = () => base('box', () => new T.BoxGeometry(1, 1, 1));
  const tor = () => base('tor', () => new T.TorusGeometry(1, .09, 5, 14, PI));
  /* a limb segment hanging from yTop down len (root-space), radii top/bottom, centred at x */
  function seg(acc, joint, x, yTop, len, rt, rb, color, wz = 1) { add(acc, joint, cone(8), color, x, yTop - len / 2, 0, rb, len, rb * wz, 0, 0, 0); if (rt !== rb) { /* taper via scale: cone top is .7 of bottom */ } }
  function create(o = {}) {
    let sd0 = (o.seed == null ? (Math.random() * 1e9) : o.seed) | 0; sd0 = Math.imul(sd0 ^ 0x9e3779b9, 2654435761) ^ (sd0 << 7); const rnd = lcg(sd0); rnd(); rnd();
    const pick = a => a[(rnd() * a.length) | 0], chance = p => rnd() < p;
    const rider = o.kind === 'rider';
    const shirtC = o.shirt != null ? o.shirt : pick(SHIRTS), pantsC = o.pants != null ? o.pants : pick(PANTS), skinC = o.skin != null ? o.skin : pick(SKIN), hairC = o.hair != null ? o.hair : pick(HAIR);
    const top = o.top || pick(['tee', 'tee', 'long', 'hoodie']), bottom = o.bottom || (chance(.22) ? 'shorts' : 'jeans');
    const hairStyle = rider || o.helmet ? 'helmet' : (o.hairStyle || pick(['short', 'short', 'long', 'bun', 'cap', 'beanie', 'bald'])), accC = pick(ACC);
    const build = o.build != null ? o.build : [.9, 1, 1.12][(rnd() * 3) | 0], hgt = o.height || (.92 + rnd() * .16);
    const shoeC = pick([0x1b1b1b, 0xf4f4f4, 0xc0392b, 0x2c3e50, 0x7a5230]), soleC = 0xe8e8e8;
    const hasPack = o.backpack != null ? o.backpack : chance(rider ? .5 : .3), hasGlasses = chance(.28), hasPhones = hairStyle !== 'helmet' && !hasGlasses && chance(.2);
    const A = Acc(), b = build;
    const darkC = 0x161616;
    /* torso */
    add(A, 'Hips', box(), pantsC, 0, .95, 0, .3 * b, .17, .19 * b);
    add(A, 'Spine', cone(10), shirtC, 0, 1.14, 0, .15 * b, .22, .105 * b, 0, 0, 0);
    add(A, 'Chest', cyl(10, false), shirtC, 0, 1.38, 0, .185 * b, .27, .115 * b);
    add(A, 'Chest', sph(8, 6), shirtC, 0, 1.49, 0, .2 * b, .06, .12 * b);   /* shoulder line */
    add(A, 'Chest', cyl(8, true), skinC, 0, 1.55, 0, .05, .1, .05);        /* neck */
    if (top === 'hoodie') add(A, 'Chest', tor(), shirtC, 0, 1.53, -.02, .1 * b, .1, .1, PI / 2 - .3, 0, 0);
    if (hasPack) add(A, 'Chest', box(), accC, 0, 1.35, -.17 * b, .24 * b, .32, .13);
    /* head */
    const hs = .108;
    add(A, 'Head', sph(12, 9), skinC, 0, 1.71, .01, hs * .9, hs * 1.08, hs);
    add(A, 'Head', box(), darkC, .036, 1.725, .1, .014, .016, .01); add(A, 'Head', box(), darkC, -.036, 1.725, .1, .014, .016, .01);   /* eyes */
    add(A, 'Head', box(), skinC, 0, 1.69, .115, .02, .04, .03);   /* nose */
    if (hairStyle === 'short' || hairStyle === 'long' || hairStyle === 'bun') {
      add(A, 'Head', dome(12, 8), hairC, 0, 1.725, -.008, .118 * .92, .113, .118);
      if (hairStyle === 'long') { add(A, 'Head', box(), hairC, 0, 1.64, -.085, .2, .26, .05); }
      if (hairStyle === 'bun') add(A, 'Head', sph(8, 6), hairC, 0, 1.83, -.06, .05, .05, .05);
    } else if (hairStyle === 'cap') {
      const cc = pick([0xc0392b, 0x2980b9, 0x222222, 0xf1c40f]);
      add(A, 'Head', dome(12, 8), cc, 0, 1.73, 0, .12 * .92, .115, .12); add(A, 'Head', box(), cc, 0, 1.745, .13, .16, .016, .09);
    } else if (hairStyle === 'beanie') {
      const cc = pick([0x7f8c8d, 0xc0392b, 0x2c3e50, 0x16a085]);
      add(A, 'Head', dome(12, 8), cc, 0, 1.735, -.004, .122 * .92, .125, .122); add(A, 'Head', sph(6, 4), cc, 0, 1.855, -.004, .03, .03, .03);
    } else if (hairStyle === 'helmet') {
      const hc = o.helmet != null && o.helmet !== true ? o.helmet : pick([0xff7a1a, 0x2a7de1, 0xe74c3c, 0x1abc9c, 0xf1c40f, 0xecf0f1]);
      add(A, 'Head', dome(14, 9), hc, 0, 1.722, -.006, .126 * .92, .122, .13); add(A, 'Head', box(), darkC, 0, 1.74, .13, .15, .014, .07);
      add(A, 'Head', box(), 0xf2f2f2, 0, 1.838, -.004, .02, .008, .2);
    }
    if (hasGlasses) { add(A, 'Head', box(), darkC, .038, 1.726, .108, .05, .034, .008); add(A, 'Head', box(), darkC, -.038, 1.726, .108, .05, .034, .008); add(A, 'Head', box(), darkC, 0, 1.73, .108, .02, .008, .008); }
    if (hasPhones) { add(A, 'Head', tor(), accC, 0, 1.7, 0, .115, .115, .115, 0, 0, 0); add(A, 'Head', cyl(8, false), accC, .11, 1.71, 0, .035, .03, .035, 0, 0, PI / 2); add(A, 'Head', cyl(8, false), accC, -.11, 1.71, 0, .035, .03, .035, 0, 0, PI / 2); }
    /* arms + legs per side */
    const long = top !== 'tee', sleeve = top === 'tee' ? .15 : .28;
    for (const sd of [1, -1]) {
      const s = sd > 0 ? 'L' : 'R', ax = sd * .2 * (1 + (b - 1) * .6);
      add(A, 'Shoulder.' + s, sph(8, 6), shirtC, ax, 1.47, 0, .062 * b, .062, .062 * b);
      seg(A, 'Shoulder.' + s, ax, 1.47, sleeve, .05, .05 * b, shirtC); if (top === 'tee') seg(A, 'Shoulder.' + s, ax, 1.47 - sleeve, .28 - sleeve, .045, .045, skinC);
      add(A, 'Elbow.' + s, cone(8), long ? shirtC : skinC, ax, 1.19 - .125, 0, .043 * b, .25, .043 * b);
      add(A, 'Elbow.' + s, sph(7, 5), skinC, ax, .93, 0, .038, .045, .03);   /* hand (on the elbow bone: the walk cycle never rotates the wrist) */
      add(A, 'Elbow.' + s, box(), skinC, ax, .945, .0, .02, .05, .045);
      const lx = sd * .09 * (1 + (b - 1) * .4), shorts = bottom === 'shorts';
      add(A, 'Hip.' + s, cone(8), pantsC, lx, .89 - .215, 0, .072 * b, .43, .072 * b);
      add(A, 'Knee.' + s, cone(8), shorts ? skinC : pantsC, lx, .46 - .205, 0, .055 * b, .41, .055 * b);
      add(A, 'Ankle.' + s, box(), shoeC, lx, .028, .05, .1, .06, .25); add(A, 'Ankle.' + s, box(), soleC, lx, .008, .05, .102, .016, .252);
    }
    /* geometry + skeleton */
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(A.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(A.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(A.c, 3));
    g.setAttribute('skinIndex', new T.Uint16BufferAttribute(A.si, 4)); g.setAttribute('skinWeight', new T.Float32BufferAttribute(A.sw, 4)); g.setIndex(A.ix);
    g.computeBoundingSphere(); g.boundingSphere.radius += .5;
    const root = new T.Group(); root.name = 'Character';
    const J = {}, bones = [];
    for (const j of JOINTS) {
      const bn = new T.Bone(); bn.name = j[0]; const par = j[1] ? J[j[1]] : null, pp = par ? JOINTS[IDX[j[1]]] : null;
      bn.position.set(j[2] - (pp ? pp[2] : 0), j[3] - (pp ? pp[3] : 0), j[4] - (pp ? pp[4] : 0));
      (par || root).add(bn); J[j[0]] = bn; bones.push(bn);
    }
    root.updateMatrixWorld(true);
    const mesh = new T.SkinnedMesh(g, material()); mesh.name = 'CharacterBody'; mesh.castShadow = true; mesh.frustumCulled = true;
    root.add(mesh); root.updateMatrixWorld(true);
    mesh.bind(new T.Skeleton(bones));
    root.scale.setScalar(hgt);
    root.userData.joints = J; root.userData.kind = o.kind || 'pedestrian'; root.userData.tris = A.tris; root.userData.look = { top, bottom, hairStyle, build, height: hgt };
    return root;
  }
  return { create, tris: obj => (obj && obj.userData && obj.userData.tris) || 0, material };
})();
