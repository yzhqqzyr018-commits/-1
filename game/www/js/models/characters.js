/* Non-player characters (pedestrians, spectators, NPC riders' bodies).
   OWNER: W3 3D Model Artist (looks/geometry) — animated by W11 (js/anim/world-anim.js).
   Contract:
     CHARACTERS.create({seed, kind:'pedestrian'|'rider'|'spectator', shirt, pants, skin, hair}) -> Object3D
       Faces +Z, feet at y = 0, height ~1.75 m. Joint groups use the SAME names as the rigged rider's
       bones so one animation code path drives both:
         Hips > Spine > Chest > Neck > Head
         Chest > Shoulder.L > Elbow.L > Wrist.L      (.L = character's left = +X side)
         Hips  > Hip.L > Knee.L > Ankle.L
       root.userData.joints = {name: Group}; every joint's rest rotation is (0,0,0) = standing, arms down.
     Phase-0 version: simple segmented low-poly body (~700 tris). W3 replaces the meshes, keeps the joints. */
window.CHARACTERS = (function () {
  'use strict';
  const geo = {};
  const G = (key, make) => geo[key] || (geo[key] = make());
  const matCache = {};
  const M = (hex, rough = .8) => matCache[hex + '_' + rough] || (matCache[hex + '_' + rough] = new T.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0 }));
  const SHIRTS = [0x2f6fb5, 0xc0392b, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xecf0f1, 0x34495e, 0xe67e22, 0x16a085, 0x7f8c8d];
  const PANTS = [0x1f2a44, 0x2c2c2c, 0x5d4a3a, 0x3b5b7a, 0x6b6b6b, 0x23395d];
  const SKIN = [0xf1c27d, 0xe0ac69, 0xc68642, 0x8d5524, 0xffdbac];
  const HAIR = [0x2b1b0e, 0x4a2f1a, 0x1a1a1a, 0x8a5a2b, 0xd9b26f];
  function limb(parent, len, r0, r1, mat) {
    const m = new T.Mesh(G('limb_' + len + '_' + r0 + '_' + r1, () => new T.CylinderGeometry(r1, r0, len, 8).translate(0, -len / 2, 0)), mat);
    m.castShadow = true; parent.add(m); return m;
  }
  function joint(name, parent, x, y, z) { const j = new T.Group(); j.name = name; j.position.set(x, y, z); parent.add(j); return j; }
  function create(o = {}) {
    const rnd = lcg((o.seed == null ? (Math.random() * 1e9) : o.seed) | 0);
    const pick = a => a[(rnd() * a.length) | 0];
    const shirt = M(o.shirt != null ? o.shirt : pick(SHIRTS)), pants = M(o.pants != null ? o.pants : pick(PANTS));
    const skin = M(o.skin != null ? o.skin : pick(SKIN), .7), hair = M(o.hair != null ? o.hair : pick(HAIR), .9), shoe = M(0x1b1b1b, .6);
    const root = new T.Group(); root.name = 'Character';
    const J = {};
    J.Hips = joint('Hips', root, 0, .95, 0);
    const pelvis = new T.Mesh(G('pelvis', () => new T.BoxGeometry(.3, .16, .18)), pants); pelvis.castShadow = true; J.Hips.add(pelvis);
    J.Spine = joint('Spine', J.Hips, 0, .08, 0);
    const belly = new T.Mesh(G('belly', () => new T.CylinderGeometry(.15, .14, .22, 10).translate(0, .11, 0)), shirt); belly.scale.z = .7; belly.castShadow = true; J.Spine.add(belly);
    J.Chest = joint('Chest', J.Spine, 0, .22, 0);
    const chest = new T.Mesh(G('chest', () => new T.CylinderGeometry(.19, .15, .26, 10).translate(0, .13, 0)), shirt); chest.scale.z = .62; chest.castShadow = true; J.Chest.add(chest);
    J.Neck = joint('Neck', J.Chest, 0, .27, 0);
    limb(J.Neck, .08, .05, .045, skin).position.y = .08;
    J.Head = joint('Head', J.Neck, 0, .08, 0);
    const head = new T.Mesh(G('head', () => new T.SphereGeometry(.105, 12, 10).translate(0, .11, .01)), skin); head.scale.set(.9, 1.08, 1); head.castShadow = true; J.Head.add(head);
    const hairM = new T.Mesh(G('hair', () => new T.SphereGeometry(.112, 12, 8, 0, PI * 2, 0, PI * .5).translate(0, .125, -.005)), hair); hairM.scale.set(.92, 1.05, 1.02); J.Head.add(hairM);
    for (const side of [1, -1]) {
      const s = side > 0 ? 'L' : 'R';
      J['Shoulder.' + s] = joint('Shoulder.' + s, J.Chest, side * .2, .22, 0);
      limb(J['Shoulder.' + s], .28, .052, .046, shirt);
      J['Elbow.' + s] = joint('Elbow.' + s, J['Shoulder.' + s], 0, -.28, 0);
      limb(J['Elbow.' + s], .25, .044, .036, skin);
      J['Wrist.' + s] = joint('Wrist.' + s, J['Elbow.' + s], 0, -.25, 0);
      const hand = new T.Mesh(G('hand', () => new T.SphereGeometry(.042, 8, 6).translate(0, -.04, 0)), skin); hand.scale.set(.8, 1.2, .55); J['Wrist.' + s].add(hand);
      J['Hip.' + s] = joint('Hip.' + s, J.Hips, side * .09, -.06, 0);
      limb(J['Hip.' + s], .43, .075, .06, pants);
      J['Knee.' + s] = joint('Knee.' + s, J['Hip.' + s], 0, -.43, 0);
      limb(J['Knee.' + s], .41, .058, .045, pants);
      J['Ankle.' + s] = joint('Ankle.' + s, J['Knee.' + s], 0, -.41, 0);
      const foot = new T.Mesh(G('foot', () => new T.BoxGeometry(.1, .07, .25).translate(0, -.035, .06)), shoe); foot.castShadow = true; J['Ankle.' + s].add(foot);
    }
    root.userData.joints = J; root.userData.kind = o.kind || 'pedestrian';
    return root;
  }
  return { create };
})();
