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
/* ---- helmet: fitted to the MEASURED skull of the rider mesh (Head-bone local space), follows the Head bone ---- */
const HELMET_DEF = { color: 0xff7a1a };
const setC = (m, hex) => { m.color.setHex(hex).convertSRGBToLinear(); };   /* hex colours are sRGB: convert so they are not washed out */
function measureHead() {
  /* bbox of the head skin vertices (dominant bone = Head) in Head-bone local space, via the skeleton's own inverse bind matrices */
  const head = humanBones.Head; if (!humanRider || !head) return null;
  const box = new T.Box3(), v = new T.Vector3(); let n = 0;
  humanRider.traverse(o => {
    if (!o.isSkinnedMesh || !/Skin_Head/i.test((o.material && o.material.name) || '')) return;
    const sk = o.skeleton, hi = sk.bones.indexOf(head); if (hi < 0) return;
    const pos = o.geometry.attributes.position, si = o.geometry.attributes.skinIndex.array, sw = o.geometry.attributes.skinWeight.array, inv = sk.boneInverses[hi];
    o.updateMatrixWorld(true);
    for (let i = 0; i < pos.count; i++) {
      let w = 0; for (let c = 0; c < 4; c++) if (si[i * 4 + c] === hi) w += sw[i * 4 + c];
      if (w < .5) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(o.bindMatrix).applyMatrix4(inv); box.expandByPoint(v); n++;
    }
  });
  return n > 50 ? box : null;
}
function buildHelmet(bb) {
  const g = new T.Group(); g.name = 'SafetyHelmet';
  const cx = (bb.min.x + bb.max.x) / 2, hw = (bb.max.x - bb.min.x) / 2, top = bb.max.y, cy = (bb.min.y + bb.max.y) / 2, hy = (bb.max.y - bb.min.y) / 2;
  const rx = hw + .024, ry = .122, rz = (bb.max.z - bb.min.z) * .5 + .012, zc = (bb.min.z + bb.max.z) / 2 - .012, yc = top - ry + .004;
  const thMax = f => 1.2 + .64 * Math.pow(Math.sin(Math.abs(f) / 2), 1.5);     /* rim angle: high at the brow, ear height at the sides, low at the nape */
  const P = (f, th, k = 1) => new T.Vector3(cx + rx * k * Math.sin(th) * Math.sin(f), yc + ry * k * Math.cos(th), zc + rz * k * Math.sin(th) * Math.cos(f));
  /* shell: ellipsoid cap whose lower edge follows thMax(phi) */
  const NP = 36, NT = 12, pos = [], idx = [];
  for (let j = 0; j <= NT; j++) for (let i = 0; i < NP; i++) { const f = i / NP * PI * 2 - PI, p = P(f, j / NT * thMax(f)); pos.push(p.x, p.y, p.z); }
  for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) { const a = j * NP + i, b = j * NP + (i + 1) % NP, c = (j + 1) * NP + i, d = (j + 1) * NP + (i + 1) % NP; idx.push(a, c, b, b, c, d); }
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); sg.setIndex(idx); sg.computeVertexNormals();
  const shellMat = new T.MeshStandardMaterial({ roughness: .42, metalness: .04, envMapIntensity: .45 }); setC(shellMat, HELMET_DEF.color);
  const shell = new T.Mesh(sg, shellMat); shell.name = 'helmetShell'; shell.castShadow = true; g.add(shell);
  const dark = new T.MeshStandardMaterial({ color: 0x1b1d22, roughness: .8, metalness: 0, envMapIntensity: .1, side: T.DoubleSide }), strapMat = new T.MeshStandardMaterial({ color: 0x15171a, roughness: .9, envMapIntensity: .1 });
  /* rubber rim + centre ridge */
  const rimPts = []; for (let i = 0; i < 40; i++) { const f = i / 40 * PI * 2 - PI; rimPts.push(P(f, thMax(f), 1.004)); }
  const rim = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(rimPts, true), 60, .0065, 6, true), dark); rim.name = 'helmetRim'; g.add(rim);
  const ridgePts = []; for (let k = 0; k <= 8; k++) ridgePts.push(P(0, (thMax(0) - .05) * (1 - k / 8), 1.012)); for (let k = 1; k <= 8; k++) ridgePts.push(P(PI, (thMax(PI) - .05) * k / 8, 1.012));
  const ridge = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(ridgePts), 30, .0085, 6, false), new T.MeshStandardMaterial({ color: 0xf2f2f2, roughness: .6, envMapIntensity: .4 })); ridge.name = 'helmetRidge'; g.add(ridge);
  /* peak (visor) over the brow: a ribbon flaring forward from the front rim */
  const vp = [], vi = [], NV = 12, SV = 3;
  for (let j = 0; j <= SV; j++) for (let i = 0; i <= NV; i++) {
    const f = (i / NV - .5) * 2.1, u = j / SV, r = P(f, thMax(f) - .02, 1.01), out = new T.Vector3(Math.sin(f), 0, Math.cos(f)).multiplyScalar(.036 * u * (1 - .4 * f * f));
    vp.push(r.x + out.x, r.y - .016 * u - .02 * u * u, r.z + out.z);
  }
  for (let j = 0; j < SV; j++) for (let i = 0; i < NV; i++) { const a = j * (NV + 1) + i; vi.push(a, a + NV + 1, a + 1, a + 1, a + NV + 1, a + NV + 2); }
  const vg = new T.BufferGeometry(); vg.setAttribute('position', new T.Float32BufferAttribute(vp, 3)); vg.setIndex(vi); vg.computeVertexNormals();
  const visor = new T.Mesh(vg, new T.MeshStandardMaterial({ color: 0x14161a, roughness: .7, metalness: 0, envMapIntensity: .1, side: T.DoubleSide })); visor.name = 'helmetVisor'; g.add(visor);
  /* chin strap + buckle (follows an ellipse fitted to the head so it lies on the cheeks) */
  const half = y => hw * Math.sqrt(Math.max(.22, 1 - Math.pow((y - cy) / (hy * 1.05), 2))) + .003;
  const chinY = bb.min.y + .012;
  for (const sd of [-1, 1]) {
    const y1 = yc + ry * Math.cos(thMax(sd * 1.45)) - .004, e = P(sd * 1.45, thMax(sd * 1.45), 1.0);
    const pts = [new T.Vector3(e.x, y1, e.z), new T.Vector3(cx + sd * (half(y1 - .04) + .004), y1 - .045, zc + .03), new T.Vector3(cx + sd * (half(chinY + .03) + .004), chinY + .035, zc + .075), new T.Vector3(cx + sd * .03, chinY - .004, zc + .1)];
    const st = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, .0038, 5, false), strapMat); st.scale.set(1, 1, 1); st.name = 'helmetStrap'; g.add(st);
  }
  const buckle = new T.Mesh(new T.BoxGeometry(.022, .01, .012), new T.MeshStandardMaterial({ color: 0x3a3d44, roughness: .5, metalness: .5, envMapIntensity: .4 })); buckle.position.set(cx, chinY - .006, zc + .105); buckle.name = 'helmetBuckle'; g.add(buckle);
  g.userData = { shell, shellMat, fitted: true, top: top };
  return g;
}
function addRiderHelmet(head) {
  if (!head || humanHelmet) return;
  /* placeholder until the first frame (the rig repair of W11 runs on rider:ready; fitting needs the final skeleton) */
  const g = new T.Group(); g.name = 'SafetyHelmet'; g.userData = { shell: null, shellMat: (() => { const m = new T.MeshStandardMaterial({ roughness: .42, metalness: .04, envMapIntensity: .45 }); setC(m, HELMET_DEF.color); return m; })(), fitted: false };
  head.add(g); humanHelmet = g;
  let frames = 0;
  const fit = () => {
    if (++frames < 3 && !(window.ANIM && ANIM.rig && ANIM.rig.ready)) return;
    const bb = measureHead(); if (!bb && frames < 120) return;
    GAME.unhook('frame', fit);
    const mat = g.userData.shellMat, old = g, nh = buildHelmet(bb || new T.Box3(new T.Vector3(-.09, .02, -.14), new T.Vector3(.09, .24, .07)));
    nh.userData.shellMat.dispose(); nh.userData.shell.material = mat; nh.userData.shellMat = mat; nh.userData.outfit = old.userData.outfit;
    head.remove(old); head.add(nh); humanHelmet = nh; GAME.emit('rider:helmet', { helmet: nh });
    try { prepStreet(bb || new T.Box3(new T.Vector3(-.09, .02, -.14), new T.Vector3(.09, .24, .07))); let m = 'street', sk = 0; try { m = localStorage.getItem('w3outfit') || 'street'; sk = +(localStorage.getItem('w3skin') || 0); } catch (e) { } applyOutfit(STREET.pending || m); applySkin(sk); } catch (e) { console.warn('[W3] street outfit failed', e); }
  };
  GAME.hook('frame', fit, 5);
}
/* ---- skin / cloth material quality: believable roughness, no plastic look ---- */
function tuneRiderMaterials() {
  const R = { Skin_Head: [.52, 0], Skin_Body: [.56, 0], Skin_Arm: [.56, 0], Skin_Leg: [.58, 0], Nails: [.3, 0], Henley: [.93, 0], Jeans: [.88, 0], 'Slip-ons': [.72, 0], Tongue: [.45, 0], Teeth: [.3, 0], Eyelash: [.8, 0] };
  humanRider.traverse(o => {
    if (!o.isMesh || !o.material) return;
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
      if (!m || m.userData.w3tuned) continue; m.userData.w3tuned = true;
      const k = Object.keys(R).find(n => (m.name || '').indexOf(n) >= 0); if (!k) continue;
      if (m.roughnessMap) m.roughnessMap = null; m.roughness = R[k][0]; m.metalness = R[k][1]; if (m.envMapIntensity != null) m.envMapIntensity = k.indexOf('Skin') === 0 ? .55 : .35;
      m.needsUpdate = true;
    }
  });
}
function findMat(re) { let r = null; if (humanRider) humanRider.traverse(o => { if (!r && o.isMesh && o.material) { for (const m of (Array.isArray(o.material) ? o.material : [o.material])) if (re.test(m.name || '')) { r = m; break; } } }); return r; }
/* ---- "Street" outfit (default): oversized white hoodie with charcoal raglan sleeves + hood + ribbed hem, relaxed khaki pants with folds,
   white sneakers, dark cap worn forward. Done on the rigged rider's own skinned meshes (per-vertex colour + slight inflation along the
   normals, so skinning/W11 poses keep working) plus rigid pieces (cap, hood) on the Head / Neck bones. 'helmet' restores the v2.9 look. ---- */
const STREET = { mode: 'helmet', ready: false, parts: {}, cap: null, hood: null, skinBase: null };
const SKIN_TONES = [0xffffff, 0xf0cfae, 0xc89a72, 0x8f6240, 0x5e3b25];   /* multipliers on the rider's light skin texture (0 = original) */
function lumTexture(src, gain, bias, size) {
  /* grey-scale copy of an albedo map (keeps the wrinkle/stitch detail, drops the colour) used under a tint colour */
  const img = src && src.image; if (!img || !img.width) return null;
  const k = Math.min(1, size / Math.max(img.width, img.height)), W = Math.max(8, img.width * k | 0), H = Math.max(8, img.height * k | 0);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, W, H);
  let d; try { d = x.getImageData(0, 0, W, H); } catch (e) { return null; }
  let sum = 0; const a = d.data; for (let i = 0; i < a.length; i += 4) sum += a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11; const mean = sum / (a.length / 4);
  for (let i = 0; i < a.length; i += 4) { const l = a[i] * .3 + a[i + 1] * .59 + a[i + 2] * .11, v = Math.max(0, Math.min(255, bias * 255 + (l - mean) * gain)); a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  const t = new T.CanvasTexture(cv); t.flipY = src.flipY; t.wrapS = src.wrapS; t.wrapT = src.wrapT; t.encoding = T.sRGBEncoding; t.anisotropy = 4; t.name = 'W3.lum'; return t;
}
function garment(re) { let r = null; humanRider.traverse(o => { if (!r && o.isSkinnedMesh && o.material && re.test(o.material.name || '')) r = o; }); return r; }
function prepStreet(headBB) {
  const bones = humanBones, S0 = STREET, tmp = new T.Vector3();
  const boneIdx = {}; const sk0 = humanRider.getObjectByProperty('isSkinnedMesh', true).skeleton; sk0.bones.forEach((b, i) => boneIdx[b.name] = i);
  const armRe = /^(Shoulder|Elbow|Wrist)\./, legRe = /^(Hip|Knee|Ankle|Foot)\./;
  function setup(re, name, fn) {
    const m = garment(re); if (!m) return; const g = m.geometry, pa = g.attributes.position, na = g.attributes.normal, si = g.attributes.skinIndex.array, sw = g.attributes.skinWeight.array, bn = m.skeleton.bones;
    const n = pa.count, orig = pa.array.slice(), infl = pa.array.slice(), col = new Float32Array(n * 3);
    let miny = 1e9, maxy = -1e9; for (let i = 0; i < n; i++) { const y = orig[i * 3 + 1]; if (y < miny) miny = y; if (y > maxy) maxy = y; }
    for (let i = 0; i < n; i++) {
      let wa = 0, wl = 0; for (let c = 0; c < 4; c++) { const w = sw[i * 4 + c], nm = bn[si[i * 4 + c]].name; if (armRe.test(nm)) wa += w; else if (legRe.test(nm)) wl += w; }
      const r = fn({ x: orig[i * 3], y: orig[i * 3 + 1], z: orig[i * 3 + 2], wa, wl, miny, maxy, t: (orig[i * 3 + 1] - miny) / (maxy - miny) });
      infl[i * 3] += na.getX(i) * r.k; infl[i * 3 + 1] += na.getY(i) * r.k; infl[i * 3 + 2] += na.getZ(i) * r.k;
      col[i * 3] = r.c[0]; col[i * 3 + 1] = r.c[1]; col[i * 3 + 2] = r.c[2];
    }
    S0.parts[name] = { mesh: m, mat: m.material, orig, infl, col, map: m.material.map, color: m.material.color.clone(), rough: m.material.roughness, lum: null };
    S0.parts[name].lum = name === 'pants' ? lumTexture(m.material.map, 1.25, .72, 1024) : null;
  }
  const lin = hex => { const c = new T.Color(hex).convertSRGBToLinear(); return [c.r, c.g, c.b]; };
  const WHITE = lin(0xf2f2f0), CHAR = lin(0x3b3f47), RIB = lin(0xd9d9d6), KHA = lin(0xd2bd96);
  setup(/Henley/i, 'shirt', v => {
    const sl = Math.max(0, Math.min(1, (v.wa - .3) / .35)), c = [0, 1, 2].map(i => WHITE[i] + (CHAR[i] - WHITE[i]) * sl);
    const hem = v.t < .1 ? (1 - v.t / .1) : 0; for (let i = 0; i < 3; i++) c[i] += (RIB[i] * .88 - c[i]) * hem;
    const fold = 1 + .05 * Math.sin(v.y * 58 + v.x * 9) * (1 - sl * .5);               /* soft fabric folds */
    return { c: c.map(q => q * fold), k: sl > .5 ? .014 : (.026 - .016 * hem) };      /* oversized torso, slimmer sleeves, hem pulled in = bloused */
  });
  setup(/Jeans/i, 'pants', v => {
    const fold = 1 + .09 * Math.sin(v.y * 72 + v.x * 14 + v.z * 8) + .05 * Math.sin(v.y * 31);
    return { c: KHA.map(q => q * fold), k: .016 + .012 * Math.max(0, Math.sin(v.t * 9)) };    /* relaxed fit with bagging at the knees */
  });
  const sn = garment(/Slip-ons/i); if (sn) S0.parts.shoes = { mesh: sn, mat: sn.material, color: sn.material.color.clone(), map: sn.material.map };
  /* cap: dome from the measured skull, worn forward, + peak */
  const bb = headBB, cx = (bb.min.x + bb.max.x) / 2, hw = (bb.max.x - bb.min.x) / 2, ry = .118, rx = hw + .02, rz = (bb.max.z - bb.min.z) * .5 + .006, zc = (bb.min.z + bb.max.z) / 2 - .01, yc = bb.max.y - ry + .008;
  const th = f => 1.3 + .5 * Math.pow(Math.sin(Math.abs(f) / 2), 1.4);
  const P = (f, t, k = 1) => new T.Vector3(cx + rx * k * Math.sin(t) * Math.sin(f), yc + ry * k * Math.cos(t), zc + rz * k * Math.sin(t) * Math.cos(f));
  const NP = 32, NT = 10, pos = [], idx = [];
  for (let j = 0; j <= NT; j++) for (let i = 0; i < NP; i++) { const f = i / NP * PI * 2 - PI, p = P(f, j / NT * th(f)); pos.push(p.x, p.y, p.z); }
  for (let j = 0; j < NT; j++) for (let i = 0; i < NP; i++) { const a = j * NP + i, b = j * NP + (i + 1) % NP, c = (j + 1) * NP + i, d = (j + 1) * NP + (i + 1) % NP; idx.push(a, c, b, b, c, d); }
  const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); cg.setIndex(idx); cg.computeVertexNormals();
  const capMat = new T.MeshStandardMaterial({ roughness: .9, metalness: 0, envMapIntensity: .2 }); setC(capMat, 0x24272d);
  const cap = new T.Group(); cap.name = 'StreetCap'; const dome = new T.Mesh(cg, capMat); dome.castShadow = true; cap.add(dome);
  const vp = [], vi = [], NV = 10, SV = 3;
  for (let j = 0; j <= SV; j++) for (let i = 0; i <= NV; i++) { const f = (i / NV - .5) * 2.0, u = j / SV, r = P(f, th(f) - .03, 1.012), out = new T.Vector3(Math.sin(f), 0, Math.cos(f)).multiplyScalar(.075 * u * (1 - .35 * f * f)); vp.push(r.x + out.x, r.y - .012 * u - .02 * u * u, r.z + out.z); }
  for (let j = 0; j < SV; j++) for (let i = 0; i < NV; i++) { const a = j * (NV + 1) + i; vi.push(a, a + NV + 1, a + 1, a + 1, a + NV + 1, a + NV + 2); }
  const vg = new T.BufferGeometry(); vg.setAttribute('position', new T.Float32BufferAttribute(vp, 3)); vg.setIndex(vi); vg.computeVertexNormals();
  const peak = new T.Mesh(vg, new T.MeshStandardMaterial({ roughness: .85, metalness: 0, envMapIntensity: .2, side: T.DoubleSide, color: capMat.color })); peak.castShadow = true; cap.add(peak);
  const btn = new T.Mesh(new T.SphereGeometry(.009, 6, 4), capMat); btn.position.copy(P(0, .02, 1.02)); cap.add(btn);
  bones.Head.add(cap); S0.cap = cap; cap.visible = false;
  /* hood: charcoal collar ring + back bulge draped around the neck (rigid on the Neck bone) */
  const neckW = new T.Vector3(); const nIdx = sk0.bones.indexOf(bones.Neck), inv = sk0.boneInverses[nIdx];
  const hood = new T.Group(); hood.name = 'StreetHood';
  const hoodMat = new T.MeshStandardMaterial({ roughness: .95, metalness: 0, envMapIntensity: .15 }); setC(hoodMat, 0x3b3f47);
  const ring = new T.Mesh(new T.TorusGeometry(.082, .034, 8, 18), hoodMat); ring.rotation.x = PI / 2 - .35; ring.position.set(0, -.012, -.012); ring.scale.set(1.05, 1, 1.2); hood.add(ring);
  const bulge = new T.Mesh(new T.SphereGeometry(.075, 12, 8), hoodMat); bulge.scale.set(1.25, .85, .8); bulge.position.set(0, -.04, -.085); hood.add(bulge);
  bones.Neck.add(hood); S0.hood = hood; hood.visible = false; S0.ready = true;
}
function applyOutfit(mode) {
  const S0 = STREET; if (!humanRider) return; if (!S0.ready) { S0.pending = mode; return; }
  S0.mode = mode; const st = mode === 'street';
  for (const k of ['shirt', 'pants']) {
    const q = S0.parts[k]; if (!q) continue; const g = q.mesh.geometry, m = q.mat;
    g.attributes.position.array.set(st ? q.infl : q.orig); g.attributes.position.needsUpdate = true;
    if (st) { if (!g.attributes.color) g.setAttribute('color', new T.BufferAttribute(q.col, 3)); } else if (g.attributes.color) g.deleteAttribute('color');
    m.vertexColors = st; m.map = st ? (q.lum || null) : q.map; if (st) m.color.setRGB(1, 1, 1); else m.color.copy(q.color); m.roughness = st ? .94 : q.rough; m.needsUpdate = true;
  }
  const sh = S0.parts.shoes; if (sh) { sh.mat.color.setRGB(st ? 1.6 : sh.color.r, st ? 1.6 : sh.color.g, st ? 1.6 : sh.color.b); if (st) sh.mat.map = null; else sh.mat.map = sh.map; sh.mat.needsUpdate = true; }
  if (S0.cap) S0.cap.visible = st; if (S0.hood) S0.hood.visible = st; if (humanHelmet) humanHelmet.visible = !st;
  try { localStorage.setItem('w3outfit', mode); } catch (e) { }
  GAME.emit('rider:outfit', { mode });
}
function applySkin(tone) {
  if (!humanRider) return; const t = typeof tone === 'number' && tone >= 0 && tone < SKIN_TONES.length ? SKIN_TONES[tone] : (tone | 0);
  humanRider.traverse(m => { if (m.isMesh && m.material && /Skin_/.test(m.material.name || '')) { m.material.color.setHex(t); } });
  STREET.skin = tone; try { localStorage.setItem('w3skin', String(tone)); } catch (e) { }
}
if (window.loadGLB) {
  GAME.loading.start('rider', 'RIDER');
  window.loadGLB('models/rider.glb').then(model => {
    humanRider = model; humanRider.name = 'Human_Rider_Rigged'; humanRider.scale.setScalar(1);
    B.add(humanRider); legacyRider.visible = false;
    ['Root', 'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Shoulder.L', 'Shoulder.R', 'Elbow.L', 'Elbow.R', 'Wrist.L', 'Wrist.R', 'Hip.L', 'Hip.R', 'Knee.L', 'Knee.R', 'Ankle.L', 'Ankle.R', 'Foot.L', 'Foot.R'].forEach(n => humanBones[n] = bone(n));
    addRiderHelmet(humanBones.Head); tuneRiderMaterials();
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
  get outfit() { return STREET.mode; },
  setSkin(tone) { applySkin(tone); },
  skinTones: SKIN_TONES.slice(),
  setOutfit(o) {
    if (!o) return;
    if (o === 'street' || o === 'helmet') { applyOutfit(o); return; }
    if (humanHelmet && o.helmet != null) setC(humanHelmet.userData.shellMat, o.helmet);
    const sh = o.shirt != null && findMat(/Henley/i), pa = o.pants != null && findMat(/Jeans/i), sk = o.skin != null && findMat(/Skin_(Head|Body|Arm|Leg)/i);
    if (sh) setC(sh, o.shirt); if (pa) setC(pa, o.pants);
    if (o.skin != null && humanRider) humanRider.traverse(m => { if (m.isMesh && m.material && /Skin_/.test(m.material.name || '')) setC(m.material, o.skin); });
  },
  /* W3: lightweight low-poly rider for AI / ghost racers: ONE draw call (rigid-skinned CHARACTERS body), helmet, riding crouch.
     opts: {seed, shirt, pants, helmet, skin}; joints in obj.userData.joints (same names as the rigged rider); obj.userData.setLean(x) tilts the torso */
  createNPC(opts = {}) {
    const g = CHARACTERS.create(Object.assign({ kind: 'rider', seed: (Math.random() * 1e9) | 0, height: 1 }, opts));
    const J = g.userData.joints, r = (n, x, y, z) => J[n].rotation.set(x, y || 0, z || 0);
    r('Spine', .28); r('Chest', .12); r('Head', -.3); r('Hips', .0);
    r('Hip.L', -.5, 0, -.05); r('Hip.R', -.2, 0, .05); r('Knee.L', .75); r('Knee.R', .35); r('Ankle.L', -.2); r('Ankle.R', -.15);
    r('Shoulder.L', -1.15, 0, .12); r('Shoulder.R', -1.15, 0, -.12); r('Elbow.L', -.5); r('Elbow.R', -.5);
    g.visible = true; return g;
  }
};
