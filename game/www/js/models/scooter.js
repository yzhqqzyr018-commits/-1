/* Scooter models + the player vehicle rig.
   OWNER: W3 3D Model Artist.  (Phase-0 split of v2.9 models.js)
   Rig: piv (world transform, driven from S) > B (model space: y up from ground, forward +Z) > SB (scooter body).
   This file BUILDS scooters (meshes, materials, part hierarchy). All motion lives in js/anim/ (W11).
   Contract:
     SCOOTERS.build(id, {paint}) -> Object3D for previews/NPCs
       every scooter root carries userData.parts   = {deck, steer, bar, wheelF, wheelR, forkF?, suspF?, suspR?}
                                  userData.anchors = {gripL, gripR, footF, footR}  (Object3D markers, rider IK targets)
                                  userData.wheelRadius (m)
       steer pivots on the stem axis, wheels spin about their local X axle (W11 animates these)
     SCOOTERS.equip(id)          -> swaps the player's scooter model (listens to GAME 'equip')
     SCOOTERS.current            -> Object3D currently on the player rig
   Globals kept: piv, B, st, SB, MT, mk, rb, fw, rw, importedScooter, OR, acc */
const piv = new T.Group, B = new T.Group, st = new T.Group, SB = new T.Group; piv.rotation.order = 'YXZ'; B.position.y = -.7; piv.add(B, st); B.add(SB); sc.add(piv);
const MT = (c, r = .6, m = .1, e) => { const x = new T.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); if (e != null) { x.emissive.setHex(e); } return x; };
const mk = (g, mt, p, par) => { const o = new T.Mesh(g, mt); o.position.set(...p); o.castShadow = true; par.add(o); return o; };
const OR = 0xff7a1a, OM = MT(OR, .4, .25), LM = MT(OR, .5, 0, OR), BKM = MT(0x16181c, .45, .6), RUB = MT(0x0d0d0f, .95, 0);
const acc = { material: { color: { setHex: h => { OM.color.setHex(h); LM.color.setHex(h); LM.emissive.setHex(h); } } } };
function rb(w, h, d, r = .02) {
  const s = new T.Shape, x = w / 2 - r, y = d / 2 - r; s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const g = new T.ExtrudeGeometry(s, { depth: h - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2, curveSegments: 2 }); g.translate(0, 0, -(h - 2 * r) / 2); g.rotateX(-PI / 2); return g;
}
/* ---- built-in (fallback) scooter ---- */
const grip = MT(0x1c1c1f, .95, 0); grip.map = nt('#26262a', 1);
mk(rb(.24, .07, .8, .028), BKM, [0, .2, 0], SB); mk(rb(.2, .012, .68, .004), grip, [0, .241, 0], SB);
mk(rb(.17, .045, .5, .02), BKM, [0, .15, 0], SB); mk(new T.BoxGeometry(.19, .008, .6), LM, [0, .123, 0], SB);
const fen = mk(rb(.11, .035, .3, .014), OM, [0, .32, -.47], SB); fen.rotation.x = .18; mk(new T.BoxGeometry(.06, .025, .02), MT(0xff1a1a, .4, 0, 0xff0000), [0, .28, -.64], SB);
for (const sx of [-1, 1]) mk(new T.CylinderGeometry(.014, .014, .34, 8), BKM, [sx * .055, .29, .5], SB);
const stem = mk(new T.CylinderGeometry(.022, .026, 1.04, 14), BKM, [0, .72, .46], SB); stem.rotation.x = -.12;
const cl = mk(new T.CylinderGeometry(.034, .034, .07, 14), OM, [0, .56, .472], SB); cl.rotation.x = -.12; mk(new T.BoxGeometry(.05, .07, .04), BKM, [0, .34, .49], SB);
mk(new T.CylinderGeometry(.016, .016, .64, 10).rotateZ(PI / 2), BKM, [0, 1.21, .4], SB);
for (const sx of [-1, 1]) { mk(new T.CylinderGeometry(.021, .021, .11, 12).rotateZ(PI / 2), RUB, [sx * .275, 1.21, .4], SB); mk(new T.BoxGeometry(.07, .008, .014), BKM, [sx * .2, 1.235, .44], SB); }
mk(rb(.1, .03, .07, .012), BKM, [0, 1.235, .395], SB); mk(new T.BoxGeometry(.075, .004, .045), MT(0x66ffcc, .3, 0, 0x33ffaa), [0, 1.252, .395], SB);
mk(rb(.07, .05, .045, .015), MT(0xfff6d6, .3, 0, 0xffeeaa), [0, 1.02, .49], SB);
function wheel(z) {
  const g = new T.Group; g.position.set(0, .135, z); SB.add(g);
  mk(new T.TorusGeometry(.1, .035, 12, 28).rotateY(PI / 2), RUB, [0, 0, 0], g); mk(new T.CylinderGeometry(.099, .099, .05, 28).rotateZ(PI / 2), MT(0xb8bcc4, .3, .9), [0, 0, 0], g);
  mk(new T.CylinderGeometry(.052, .052, .07, 16).rotateZ(PI / 2), OM, [0, 0, 0], g);
  for (let i = 0; i < 5; i++) { const s = mk(new T.BoxGeometry(.06, .175, .014), BKM, [0, 0, 0], g); s.rotation.x = i * PI * .4; } return g;
}
const fw = wheel(.5), rw = wheel(-.5);

/* ---- detailed GLB scooter (City Rider) replaces the built-in one when loaded ---- */
let importedScooter = null;
if (window.loadGLB) {
  GAME.loading.start('scooter', 'SCOOTER');
  window.loadGLB('models/scooter.glb').then(model => {
    model.rotation.y = -PI / 2; model.userData.isScooter = true;
    model.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(model);
    model.position.x -= ((box.min.x + box.max.x) / 2);
    model.position.z -= ((box.min.z + box.max.z) / 2);
    model.position.y -= box.min.y;
    B.add(model);
    importedScooter = model;
    SB.visible = false;
    GAME.loading.done('scooter');
    GAME.emit('scooter:ready', { model });
  }).catch(err => { console.warn('Scooter GLB could not load; using built-in scooter.', err); GAME.loading.done('scooter'); });
}

/* ---- crash stars ---- */
for (let i = 0; i < 3; i++) mk(new T.SphereGeometry(.05, 8, 6), MT(0xffd400, .4, 0, 0xffd400), [Math.cos(i * 2.1) * .3, 1.5, Math.sin(i * 2.1) * .3], st); st.visible = false;

/* ---- hue-shift paint for the GLB scooter (v2.9 shop recolor) ---- */
const SCOOTER_PAINT = (function () {
  const texCache = {}, matCache = {};
  function hueMatrix(deg) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    return [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928,
      .213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283,
      .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072];
  }
  function shiftTex(tex, hue) {
    const key = tex.uuid + '_' + hue; if (texCache[key]) return texCache[key];
    const img = tex.image; if (!img || !img.width) { return tex; }
    const k2 = Math.min(1, 1024 / Math.max(img.width, img.height)), w = Math.max(1, img.width * k2 | 0), h = Math.max(1, img.height * k2 | 0);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const cx = cv.getContext('2d'); cx.drawImage(img, 0, 0, w, h);
    let d; try { d = cx.getImageData(0, 0, w, h); } catch (e) { return tex; }
    const m = hueMatrix(hue), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i], g = p[i + 1], b = p[i + 2];
      const R2 = r * m[0] + g * m[1] + b * m[2], G2 = r * m[3] + g * m[4] + b * m[5], B2 = r * m[6] + g * m[7] + b * m[8];
      const y = (R2 + G2 + B2) / 3, kk = 1.7;
      p[i] = Math.max(0, Math.min(255, y + (R2 - y) * kk)); p[i + 1] = Math.max(0, Math.min(255, y + (G2 - y) * kk)); p[i + 2] = Math.max(0, Math.min(255, y + (B2 - y) * kk));
    }
    cx.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(cv); t.flipY = tex.flipY; t.wrapS = tex.wrapS; t.wrapT = tex.wrapT; t.encoding = tex.encoding; t.anisotropy = 4; t.needsUpdate = true;
    return texCache[key] = t;
  }
  function variantMat(m, hue) {
    if (!hue || !m.map) return m;
    const key = m.uuid + '_' + hue; if (matCache[key]) return matCache[key];
    const n = m.clone(); n.map = shiftTex(m.map, hue); return matCache[key] = n;
  }
  /* paint(root, hue): recolor textured materials; originals kept on mesh.__orig */
  function paint(root, hue) {
    root.traverse(o => {
      if (!o.isMesh) return;
      if (!o.__orig) o.__orig = o.material;
      const f = mm => variantMat(mm, hue);
      o.material = Array.isArray(o.__orig) ? o.__orig.map(f) : f(o.__orig);
    });
  }
  return { paint, variantMat };
})();

window.SCOOTERS = {
  current: null,
  /* W3: return a real model per catalog id (see PROG.catalog()). Phase-0: clone of the GLB scooter. */
  build(id, opts = {}) {
    if (!importedScooter) return null;
    const m = importedScooter.clone(true);
    m.traverse(o => { if (o.isMesh && o.__orig) o.material = o.__orig; });
    const hue = (window.PROG && PROG.catalogItem(id) || {}).hue || 0;
    if (hue) SCOOTER_PAINT.paint(m, hue);
    return m;
  },
  equip(id) {
    const item = window.PROG && PROG.catalogItem(id);
    if (importedScooter) SCOOTER_PAINT.paint(importedScooter, item ? item.hue || 0 : 0);
    this.current = importedScooter || SB;
  }
};
GAME.on('equip', e => SCOOTERS.equip(e.id));
GAME.on('scooter:ready', () => { if (typeof S !== 'undefined') SCOOTERS.equip(S.eq); });

