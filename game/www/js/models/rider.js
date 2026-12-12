/* Rider: rigged human GLB (with a procedural low-poly fallback) + riding animation.
   OWNER: W3 3D Model Artist.  (Phase-0 split of v2.9 models.js)
   This file BUILDS the rider (meshes, rig, outfit). All motion lives in js/anim/ (W11 Animation Director).
   Contract:
     RIDER.ready / RIDER.model / RIDER.bones / RIDER.legacy / RIDER.helmet
     RIDER.setOutfit({helmet, shirt, pants}) colors (hex)
     RIDER.createNPC(opts)          -> lightweight rider Object3D for AI/ghost racers (W6)
     emits 'rider:ready' {model, bones} when the rigged GLB rider is in the scene
   Globals kept: legacyRider, humanRider, humanBones, legs/arms/shoes/hands/SH/HP/pose() (legacy rig, used by anim) */
const RIDER_PRE = new Set(B.children); /* rig children that are NOT legacy-rider parts (scooter bodies, possibly an already-loaded GLB scooter) */
const SKM = MT(0xd9a77e, .65, 0), WH = MT(0xf2f2f2, .7, 0), TOP = MT(0x3fb8e8, .85, 0);
/* ---- legacy rider (2-bone IK limbs) ---- */
const Y = new T.Vector3(0, 1, 0), V = (x, y, z) => new T.Vector3(x, y, z);
function ik(P, Tg, l1, l2, pole) {
  const d0 = Tg.clone().sub(P), d = Math.min(d0.length(), (l1 + l2) * .999), n = d0.normalize();
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - a * a, 0)), pv = pole.clone().sub(n.clone().multiplyScalar(pole.dot(n))).normalize();
  return [P.clone().add(n.clone().multiplyScalar(a)).add(pv.multiplyScalar(h)), P.clone().add(n.multiplyScalar(d))];
}
function seg(o, a, b) { const d = b.clone().sub(a), L = d.length(); o.position.copy(a).add(b).multiplyScalar(.5); o.scale.set(1, L, 1); o.quaternion.setFromUnitVectors(Y, d.divideScalar(L)); }
function limb(r, mu, ml) { const q = (a, b, m) => mk(new T.CylinderGeometry(a, b, 1, 12), m, [0, 0, 0], B); return { u: q(r[0], r[1], mu), l: q(r[1], r[2], ml), j: mk(new T.SphereGeometry(r[1] * 1.02, 12, 9), ml, [0, 0, 0], B) }; }
function pose(lb, P, Tg, l1, l2, pole) { const [J, E] = ik(P, Tg, l1, l2, pole); seg(lb.u, P, J); seg(lb.l, J, E); lb.j.position.copy(J); return E; }
const tor = new T.Group; tor.position.set(0, 1.06, -.04); tor.rotation.set(.14, .55, 0); B.add(tor);
mk(new T.CylinderGeometry(.15, .16, .2, 16), WH, [0, 0, 0], tor);
const ab = mk(new T.CylinderGeometry(.14, .15, .3, 16), TOP, [0, .2, 0], tor); ab.scale.z = .72;
const ch = mk(new T.SphereGeometry(.2, 18, 14), TOP, [0, .38, 0], tor); ch.scale.set(1, .85, .68);
mk(new T.CylinderGeometry(.045, .05, .1, 10), SKM, [0, .56, 0], tor);
const hd = new T.Group; hd.position.set(0, .76, .0); hd.rotation.set(-.12, -.55, 0); tor.add(hd);
const hh = mk(new T.SphereGeometry(.105, 20, 16), SKM, [0, 0, 0], hd); hh.scale.set(.92, 1.08, 1);
const hel = mk(new T.SphereGeometry(.125, 20, 14, 0, PI * 2, 0, PI * .56), MT(OR, .25, .3), [0, .015, -.005], hd); hel.scale.set(1, 1.02, 1.08);
mk(new T.BoxGeometry(.17, .03, .045), MT(0x0a0a0c, .2, .5), [0, .012, .1], hd); mk(new T.BoxGeometry(.2, .016, .05), MT(0x1a1a1e, .4, .2), [0, .075, .105], hd);
mk(new T.SphereGeometry(.014, 8, 6), SKM, [0, -.02, .108], hd);
const legs = [limb([.088, .074, .06], WH, SKM), limb([.088, .074, .06], WH, SKM)], arms = [limb([.052, .044, .036], SKM, SKM), limb([.052, .044, .036], SKM, SKM)];
const shoes = [0, 1].map(() => mk(rb(.11, .075, .29, .025), MT(0xf4f4f4, .6, 0), [0, 0, 0], B)), hands = [0, 1].map(() => mk(new T.SphereGeometry(.04, 10, 8), SKM, [0, 0, 0], B));
tor.updateMatrix();
const SH = [V(.2, .45, 0), V(-.2, .45, 0)].map(v => v.applyMatrix4(tor.matrix)), HP = [V(.095, 0, 0), V(-.095, 0, 0)].map(v => v.applyMatrix4(tor.matrix));
SH.forEach(p => mk(new T.SphereGeometry(.058, 12, 9), SKM, [p.x, p.y, p.z], B));

/* ---- realistic human rider: rigged GLB with skin weights and a procedural riding pose ---- */
const legacyRider = new T.Group(); legacyRider.name = 'Legacy_Rider_Fallback'; B.add(legacyRider);
for (const child of [...B.children]) if (!RIDER_PRE.has(child) && child !== legacyRider && !child.userData.isScooter) { B.remove(child); legacyRider.add(child); }
let humanRider = null, humanBones = {}, humanHelmet = null;
function bone(name) { return humanRider && humanRider.getObjectByName(name); }
function addRiderHelmet(head) {
  if (!head || humanHelmet) return;
  const g = new T.Group(); g.name = 'SafetyHelmet'; g.position.set(0, .115, -.015); head.add(g);
  const shell = new T.Mesh(new T.SphereGeometry(.165, 24, 14, 0, Math.PI * 2, 0, Math.PI * .57), new T.MeshStandardMaterial({ color: 0xff7a1a, roughness: .32, metalness: .12 }));
  shell.scale.set(1.02, .9, 1.08); g.add(shell);
  const rim = new T.Mesh(new T.TorusGeometry(.151, .012, 8, 28), new T.MeshStandardMaterial({ color: 0x20242a, roughness: .55 })); rim.rotation.x = Math.PI / 2; rim.position.y = -.025; g.add(rim);
  const strapMat = new T.MeshStandardMaterial({ color: 0x181a1e, roughness: .8 });
  for (const side of [-1, 1]) { const strap = new T.Mesh(new T.BoxGeometry(.018, .16, .02), strapMat); strap.position.set(side * .112, -.11, .025); strap.rotation.z = side * .28; g.add(strap); }
  const ventMat = new T.MeshStandardMaterial({ color: 0x20242a, roughness: .55 });
  for (let i = -1; i <= 1; i++) { const vent = new T.Mesh(new T.BoxGeometry(.035, .008, .045), ventMat); vent.position.set(i * .055, .13, -.055); g.add(vent); }
  humanHelmet = g;
}
if (window.loadGLB) {
  GAME.loading.start('rider', 'RIDER');
  window.loadGLB('models/rider.glb').then(model => {
    humanRider = model; humanRider.name = 'Human_Rider_Rigged'; humanRider.scale.setScalar(1);
    B.add(humanRider); legacyRider.visible = false;
    ['Root', 'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Shoulder.L', 'Shoulder.R', 'Elbow.L', 'Elbow.R', 'Wrist.L', 'Wrist.R', 'Hip.L', 'Hip.R', 'Knee.L', 'Knee.R', 'Ankle.L', 'Ankle.R', 'Foot.L', 'Foot.R'].forEach(n => humanBones[n] = bone(n));
    addRiderHelmet(humanBones.Head);
    humanRider.traverse(o => { if (o.isSkinnedMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
    humanRider.updateMatrixWorld(true);
    window.humanRiderReady = true; RIDER.ready = true;
    GAME.loading.done('rider');
    GAME.emit('rider:ready', { model: humanRider, bones: humanBones });
  }).catch(err => { console.warn('Rigged human rider failed to load; using fallback.', err); legacyRider.visible = true; GAME.loading.done('rider'); });
}
window.RIDER = {
  ready: false,
  get model() { return humanRider; },          // rigged GLB rider (SkinnedMesh inside) or null while loading/failed
  get bones() { return humanBones; },          // name -> Bone  (Hips, Spine, Chest, Neck, Head, Shoulder.L/R, Elbow.L/R, Wrist.L/R, Hip.L/R, Knee.L/R, Ankle.L/R, Foot.L/R)
  get legacy() { return legacyRider; },        // procedural fallback rider group (visible only if the GLB fails)
  get helmet() { return humanHelmet; },
  setOutfit(o) { if (humanHelmet && o && o.helmet != null) humanHelmet.children[0].material.color.setHex(o.helmet); },
  /* W3: provide a lightweight NPC rider (low poly) for AI / ghost racers */
  createNPC() { const g = legacyRider.clone(true); g.visible = true; return g; }
};
