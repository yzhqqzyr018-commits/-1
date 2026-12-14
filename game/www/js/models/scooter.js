/* Scooter models + the player vehicle rig.
   OWNER: W3 3D Model Artist.  (Phase-0 split of v2.9 models.js; W3 v3.0 rig contract)
   Rig: piv (world transform, driven from S) > B (model space: y up from ground, forward +Z) > scooter root.
   This file BUILDS scooters (meshes, materials, part hierarchy). All motion lives in js/anim/ (W11).

   CONTRACT (every scooter root returned by SCOOTERS.build / SCOOTERS.current, ids classic|blaze|volt|atlas|phantom):
     root faces +Z, wheels touch y = 0, x = 0 is the centre plane; root has identity transform (callers may move it).
     root.userData.parts   = {deck, steer, bar, wheelF, wheelR, forkF?, suspF?, suspR?}   (Object3D, non-enumerable)
     root.userData.anchors = {gripL, gripR, footF, footR}                                (Object3D markers, non-enumerable)
     root.userData.wheelRadius (m, rear), wheelRadiusF, deckTop (m), wheelbase (m), id, stats {tris, draws}
   PIVOTS / AXES (rest pose = every part rotation 0, so animation code can write absolute angles):
     deck    - static body at the root origin (deck, frame, rear fender, kickstand, tail light).
     steer   - origin ON the steering (stem) axis at the head tube; its local +Y IS the stem axis (raked back),
               so  parts.steer.rotation.y = steering angle  (rad, + = turn left).  Children: stem, bar, forkF.
     bar     - handlebar group (child of steer); its local frame is world-aligned at zero steer:
               local X = handlebar axis (+X = rider's left), Y up, Z forward.  gripL/gripR are its children.
     forkF   - fork (child of steer), axis-aligned like steer (local +Y = stem axis).
     suspF   - (optional) fork sliders: child of forkF; translate along local Y to compress (rest y given).
     wheelF / wheelR - origin at the hub centre; spin with  rotation.x += v * dt / wheelRadius  (local X = axle).
     suspR   - (optional) rear swing-arm, pivot at the arm bearing; rotation.x > 0 lifts the wheel (compression).
     anchors - gripL/gripR at the centre of each grip (children of bar, +X = rider's left);
               footF/footR on the deck top surface where the middle of each sole rests (children of deck).
   API:
     SCOOTERS.ids                -> ['classic','blaze','volt','atlas','phantom']
     SCOOTERS.build(id, {paint, paint2, hue}) -> independent Object3D (shares geometry/materials; never null)
     SCOOTERS.equip(id)          -> swaps the player's scooter (listens to GAME 'equip'); emits 'scooter:ready' {model, id}
     SCOOTERS.current / currentId-> Object3D on the player rig (fallback SB if nothing else is available)
     SCOOTERS.rig(obj)           -> re-resolves userData.parts/anchors on a clone made with obj.clone(true)
     SCOOTERS.info(id)           -> {tris, draws, wheelRadius, deckTop}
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

/* ---------------------------------------------------------------- rig helpers */
const W3RIG = (function () {
  'use strict';
  const PART_KEYS = ['deck', 'steer', 'bar', 'wheelF', 'wheelR', 'forkF', 'suspF', 'suspR'], ANCHOR_KEYS = ['gripL', 'gripR', 'footF', 'footR'];
  function group(name, parent, x = 0, y = 0, z = 0) { const g = new T.Group(); g.name = name; g.position.set(x, y, z); if (parent) parent.add(g); return g; }
  /* resolve parts/anchors by name (also used after clone(true): userData is JSON-copied by three, so the
     Object3D references are stored non-enumerable and rebuilt here) */
  function rig(root) {
    const parts = {}, anchors = {};
    root.traverse(o => { if (!o.name) return; if (o.name.startsWith('part:')) parts[o.name.slice(5)] = o; else if (o.name.startsWith('anchor:')) anchors[o.name.slice(7)] = o; });
    Object.defineProperty(root.userData, 'parts', { value: parts, enumerable: false, writable: true, configurable: true });
    Object.defineProperty(root.userData, 'anchors', { value: anchors, enumerable: false, writable: true, configurable: true });
    root.userData.isScooter = true;
    return root;
  }
  /* standard skeleton: root > deck, wheelR|suspR>wheelR, steerMount(raked) > steer > bar, forkF > [suspF >] wheelF
     s = {wheelbase, rF, rR, headY, rake, barY, barZoff, deckTop, footF, footR, gripX, susp: bool, suspR: {y, z} | null, forkY} */
  function skeleton(s) {
    const root = group('scooter'), zF = s.wheelbase / 2, zR = -s.wheelbase / 2, rake = s.rake, ca = Math.cos(rake), sa = Math.sin(rake);
    const deck = group('part:deck', root);
    let rearParent = deck, suspR = null;   /* rear wheel lives UNDER the deck pivot: a tailwhip (deck swings about the stem axis) carries it along */
    if (s.suspR) { suspR = group('part:suspR', deck, 0, s.suspR.y, s.suspR.z); rearParent = suspR; }
    const wheelR = group('part:wheelR', rearParent); wheelR.position.set(0, s.rR, zR); if (suspR) wheelR.position.sub(suspR.position);
    /* steering axis through the front axle, raked back */
    const tHead = (s.headY - s.rF) / ca, H = new T.Vector3(0, s.rF + ca * tHead, zF - sa * tHead);
    const mount = group('steerMount', root, H.x, H.y, H.z); mount.rotation.x = -rake;
    const steer = group('part:steer', mount);
    const tBar = (s.barY - s.headY) / ca, bar = group('part:bar', steer, 0, tBar, s.barZoff || 0); bar.rotation.x = rake;
    const forkY = s.forkY != null ? s.forkY : -.06;
    const forkF = group('part:forkF', steer, 0, forkY, 0);
    let wheelParent = forkF, suspF = null; const axleLocal = -tHead - forkY;
    if (s.susp) { suspF = group('part:suspF', forkF, 0, axleLocal * .5, 0); wheelParent = suspF; }
    const wheelF = group('part:wheelF', wheelParent, 0, s.susp ? axleLocal * .5 : axleLocal, 0);
    const gx = s.gripX;
    group('anchor:gripL', bar, gx, 0, 0); group('anchor:gripR', bar, -gx, 0, 0);
    group('anchor:footF', deck, 0, s.deckTop, s.footF); group('anchor:footR', deck, 0, s.deckTop, s.footR);
    Object.assign(root.userData, { wheelRadius: s.rR, wheelRadiusF: s.rF, deckTop: s.deckTop, wheelbase: s.wheelbase, rake });
    rig(root);
    return root;
  }
  function stats(root) {
    let tris = 0, draws = 0;
    root.traverse(o => { if (!o.isMesh || !o.visible) return; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3; draws += Array.isArray(o.material) ? o.material.length : 1; });
    return { tris: Math.round(tris), draws };
  }
  return { PART_KEYS, ANCHOR_KEYS, group, rig, skeleton, stats };
})();

/* ---------------------------------------------------------------- built-in (fallback) scooter SB (v2.9 look, now rigged) */
const grip = MT(0x1c1c1f, .95, 0); grip.map = nt('#26262a', 1);
const SBP = { deck: [], steer: [], bar: [], fork: [] };
SBP.deck.push(mk(rb(.24, .07, .8, .028), BKM, [0, .2, 0], SB), mk(rb(.2, .012, .68, .004), grip, [0, .241, 0], SB));
SBP.deck.push(mk(rb(.17, .045, .5, .02), BKM, [0, .15, 0], SB), mk(new T.BoxGeometry(.19, .008, .6), LM, [0, .123, 0], SB));
const fen = mk(rb(.11, .035, .3, .014), OM, [0, .32, -.47], SB); fen.rotation.x = .18; SBP.deck.push(fen, mk(new T.BoxGeometry(.06, .025, .02), MT(0xff1a1a, .4, 0, 0xff0000), [0, .28, -.64], SB));
for (const sx of [-1, 1]) SBP.fork.push(mk(new T.CylinderGeometry(.014, .014, .34, 8), BKM, [sx * .055, .29, .5], SB));
const stem = mk(new T.CylinderGeometry(.022, .026, 1.04, 14), BKM, [0, .72, .46], SB); stem.rotation.x = -.12;
const cl = mk(new T.CylinderGeometry(.034, .034, .07, 14), OM, [0, .56, .472], SB); cl.rotation.x = -.12; SBP.steer.push(stem, cl); SBP.fork.push(mk(new T.BoxGeometry(.05, .07, .04), BKM, [0, .34, .49], SB));
SBP.bar.push(mk(new T.CylinderGeometry(.016, .016, .64, 10).rotateZ(PI / 2), BKM, [0, 1.21, .4], SB));
for (const sx of [-1, 1]) { SBP.bar.push(mk(new T.CylinderGeometry(.021, .021, .11, 12).rotateZ(PI / 2), RUB, [sx * .275, 1.21, .4], SB), mk(new T.BoxGeometry(.07, .008, .014), BKM, [sx * .2, 1.235, .44], SB)); }
SBP.bar.push(mk(rb(.1, .03, .07, .012), BKM, [0, 1.235, .395], SB), mk(new T.BoxGeometry(.075, .004, .045), MT(0x66ffcc, .3, 0, 0x33ffaa), [0, 1.252, .395], SB));
SBP.steer.push(mk(rb(.07, .05, .045, .015), MT(0xfff6d6, .3, 0, 0xffeeaa), [0, 1.02, .49], SB));
function wheel(z) {
  const g = new T.Group; g.position.set(0, .135, z); SB.add(g);
  mk(new T.TorusGeometry(.1, .035, 12, 28).rotateY(PI / 2), RUB, [0, 0, 0], g); mk(new T.CylinderGeometry(.099, .099, .05, 28).rotateZ(PI / 2), MT(0xb8bcc4, .3, .9), [0, 0, 0], g);
  mk(new T.CylinderGeometry(.052, .052, .07, 16).rotateZ(PI / 2), OM, [0, 0, 0], g);
  for (let i = 0; i < 5; i++) { const s = mk(new T.BoxGeometry(.06, .175, .014), BKM, [0, 0, 0], g); s.rotation.x = i * PI * .4; } return g;
}
const fw = wheel(.5), rw = wheel(-.5);
/* rig the fallback with the same contract (pivots on the v2.9 stem axis: through (0,.72,.46), raked .12 rad) */
(function rigSB() {
  const G = W3RIG.group, rake = .12, ax = new T.Vector3(0, .72, .46), u = new T.Vector3(0, Math.cos(rake), -Math.sin(rake));
  const deck = G('part:deck', SB), mount = G('steerMount', SB); mount.position.copy(ax).addScaledVector(u, (.34 - .72) / Math.cos(rake)); mount.rotation.x = -rake;
  const steer = G('part:steer', mount), forkF = G('part:forkF', steer), bar = G('part:bar', steer);
  SB.updateWorldMatrix(true, true); bar.position.copy(steer.worldToLocal(SB.localToWorld(new T.Vector3(0, 1.21, .4)))); bar.rotation.x = rake; SB.updateWorldMatrix(true, true);
  SBP.deck.forEach(m => deck.attach(m)); SBP.steer.forEach(m => steer.attach(m)); SBP.fork.forEach(m => forkF.attach(m)); SBP.bar.forEach(m => bar.attach(m));
  fw.name = 'part:wheelF'; rw.name = 'part:wheelR'; forkF.attach(fw); deck.parent.attach(rw);
  G('anchor:gripL', bar, .275, 0, 0); G('anchor:gripR', bar, -.275, 0, 0); G('anchor:footF', deck, 0, .247, .14); G('anchor:footR', deck, 0, .247, -.2);
  Object.assign(SB.userData, { id: 'fallback', wheelRadius: .135, wheelRadiusF: .135, deckTop: .247, wheelbase: 1, rake });
  W3RIG.rig(SB); SB.userData.stats = W3RIG.stats(SB);
})();

/* ---------------------------------------------------------------- crash stars */
for (let i = 0; i < 3; i++) mk(new T.SphereGeometry(.05, 8, 6), MT(0xffd400, .4, 0, 0xffd400), [Math.cos(i * 2.1) * .3, 1.5, Math.sin(i * 2.1) * .3], st); st.visible = false;

/* ---------------------------------------------------------------- hue-shift paint for the GLB scooter (v2.9 shop recolor) */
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

/* ---------------------------------------------------------------- classic (City Rider) GLB -> rigged parts
   The GLB is one flat list of 36 static meshes (both tyres share one mesh). At load we weld each mesh,
   split it into connected components, classify every component spatially (wheel / fork / steer / bar / deck)
   in B space, and rebuild one merged mesh per (part, material) under the contract pivots. Robust to node
   renames/merges (W10 may optimise the file): only geometry positions are used. Look is unchanged. */
const CLASSIC = (function () {
  'use strict';
  const RAKE = 15 * Math.PI / 180;
  const _v = new T.Vector3(), _n = new T.Vector3(), _m = new T.Matrix4(), _nm = new T.Matrix3();
  /* downscale oversized GLB textures (4000² maps -> 1024²) once their image has loaded: ~250 MB less GPU memory */
  function capTexture(tex, max) {
    if (!tex || tex.__w3cap) return; tex.__w3cap = true;
    let tries = 0;
    (function check() {
      const img = tex.image;
      if (!img || !img.width) { if (++tries < 120) setTimeout(check, 250); return; }
      if (Math.max(img.width, img.height) <= max) return;
      const k = max / Math.max(img.width, img.height), cv = document.createElement('canvas'); cv.width = Math.max(1, img.width * k | 0); cv.height = Math.max(1, img.height * k | 0);
      try { cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); tex.image = cv; tex.needsUpdate = true; } catch (e) { }
    })();
  }
  /* v3.0: the v2.9 GLB carries a real-world operator brand (stem, deck, safety guide, QR). Replace those four
     textures with the game's own E-SCOOTER PARK branding once their image has loaded (original GLB untouched). */
  function honeycomb(W, H) { /* procedural amber micro-prismatic reflector (replaces the stock photo of the v2.9 GLB) */
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
    x.fillStyle = '#f4a000'; x.fillRect(0, 0, W, H);
    const r = W / 38, hh = r * Math.sqrt(3) / 2; let rnd = 4242;
    for (let row = -1, y = 0; y < H + r * 2; row++, y += r * 1.5) for (let cx = (row & 1) ? hh : 0; cx < W + r * 2; cx += hh * 2) {
      rnd = (rnd * 1103515245 + 12345) & 0x7fffffff; const g = 150 + ((rnd >> 12) & 31);
      x.beginPath(); for (let k = 0; k < 6; k++) { const an = PI / 6 + k * PI / 3; x.lineTo(cx + Math.cos(an) * r * .86, y + Math.sin(an) * r * .86); } x.closePath();
      const gr = x.createLinearGradient(cx, y - r, cx, y + r); gr.addColorStop(0, 'rgb(255,' + (g + 25) + ',20)'); gr.addColorStop(1, 'rgb(190,' + (g - 40) + ',0)');
      x.fillStyle = gr; x.fill(); x.lineWidth = r * .1; x.strokeStyle = '#ffd24a'; x.stroke();
    }
    return cv;
  }
  function rebrand(mat) {
    const tex = mat.map; if (!tex || tex.__w3brand || mat.emissiveMap) return;
    tex.__w3brand = true; let tries = 0;
    (function go() {
      const img = tex.image; if (!img || !img.width) { if (++tries < 160) setTimeout(go, 250); return; }
      const ow = img.width, k = Math.min(1, 1024 / Math.max(img.width, img.height)), W = Math.max(8, img.width * k | 0), H = Math.max(8, img.height * k | 0);
      /* 1) match by texture / material NAME (loader keeps names: 'Guide','QR','Floor','frame', stock reflector '360_F_...'); 2) fall back to size + content */
      const nm = ((tex.name || '') + ' ' + (mat.name || '')).toLowerCase();
      let paint = null;
      if (/\bqr\b/.test(nm)) paint = 'qr';
      else if (/\bfloor\b/.test(nm)) paint = 'floor';
      else if (/\bguide\b/.test(nm)) paint = 'guide';
      else if (/\bframe\b/.test(nm) || /\bblue\b/.test(nm)) paint = 'frame';
      else if (/^360_f_|reflector/.test(nm)) paint = 'reflector';
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, W, H);
      if (!paint) try {
        if (ow === 300) paint = 'qr';
        else if (ow === 4000 || ow === 1024 || ow === 3000) {
          const g = x.getImageData(W * .53 | 0, H * .38 | 0, W * .11 | 0, H * .03 | 0).data; let n = 0; for (let i = 0; i < g.length; i += 4) if (g[i] > 170 && g[i + 1] > 170 && g[i + 2] > 170) n++;
          const f = x.getImageData(W * .8 | 0, H * .3 | 0, 1, 1).data, fl = x.getImageData(W * .51 | 0, H * .69 | 0, W * .02 | 0, H * .06 | 0).data; let nf = 0; for (let i = 0; i < fl.length; i += 4) if (fl[i] > 170) nf++;
          if (f[0] < 40 && f[1] > 150 && f[2] > 110 && f[2] < 180) paint = 'frame'; else if (n > 30) paint = 'guide'; else if (nf > 8) paint = 'floor';
        }
      } catch (e) { }
      if (!paint) return;
      if (paint === 'reflector') { tex.image = honeycomb(512, 332); tex.needsUpdate = true; return; }
      const F = 'bold {s}px Rubik,Arial,sans-serif', vtext = (t, cx, cy, px, col) => { x.save(); x.translate(cx * W, cy * H); x.rotate(-PI / 2); x.fillStyle = col; x.font = F.replace('{s}', px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 0, 0); x.restore(); };
      const htext = (t, cx, cy, px, col) => { x.fillStyle = col; x.font = F.replace('{s}', px); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, cx * W, cy * H); };
      if (paint === 'frame') { x.fillStyle = '#00b590'; x.fillRect(0, 0, W, H); vtext('ESP', .283, .745, 215 * W / 1024, '#0d1560'); htext('E-SCOOTER PARK', .27, .03, 26 * W / 1024, '#0d1560'); }
      else if (paint === 'floor') { x.fillStyle = '#0f0f0f'; x.fillRect(W * .45, H * .6, W * .1, H * .2); vtext('ESP.GAME', .51, .69, 12 * W / 1024, '#cfcfcf'); }
      else if (paint === 'guide') {
        x.fillStyle = '#131313'; x.fillRect(W * .53, H * .382, W * .11, H * .024); x.fillRect(W * .53, H * .642, W * .11, H * .026);
        htext('Get the ESP app', .585, .389, 8.5 * W / 1024, '#fff'); htext('esp.game', .585, .398, 7.5 * W / 1024, '#ddd');
        htext('Report a problem?', .585, .648, 8.5 * W / 1024, '#fff'); htext('Use the in-app help', .585, .658, 7.5 * W / 1024, '#ddd');
      } else { /* generic data-matrix look-alike (no real code) */
        x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); const n = 25, m = W * .9 / n, o = W * .05; let r = 12345; x.fillStyle = '#000';
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; const fin = (i < 8 && j < 8) || (i > n - 9 && j < 8) || (i < 8 && j > n - 9); if (!fin && (r >> 16) & 1) x.fillRect(o + i * m, o + j * m, m + .5, m + .5); }
        for (const [a, b] of [[0, 0], [n - 7, 0], [0, n - 7]]) { x.fillRect(o + a * m, o + b * m, 7 * m, 7 * m); x.fillStyle = '#fff'; x.fillRect(o + (a + 1) * m, o + (b + 1) * m, 5 * m, 5 * m); x.fillStyle = '#000'; x.fillRect(o + (a + 2) * m, o + (b + 2) * m, 3 * m, 3 * m); }
      }
      tex.image = cv; tex.needsUpdate = true;
    })();
  }
  function analyse(model) {
    /* B-space placement exactly as v2.9: rotate -90° about Y, centre x/z, ground at y = 0 */
    const w = new T.Group(); w.rotation.y = -PI / 2; w.add(model); w.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(w); w.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); w.updateMatrixWorld(true);
    const meshes = []; model.traverse(o => { if (o.isMesh && o.geometry && o.geometry.attributes.position) meshes.push(o); });
    const comps = [];
    for (const mesh of meshes) {
      const g = mesh.geometry, pa = g.attributes.position, n = pa.count, M = mesh.matrixWorld, P = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(M); P[i * 3] = _v.x; P[i * 3 + 1] = _v.y; P[i * 3 + 2] = _v.z; }
      const weld = new Map(), canon = new Int32Array(n);
      for (let i = 0; i < n; i++) { const k = Math.round(P[i * 3] * 1e4) + ',' + Math.round(P[i * 3 + 1] * 1e4) + ',' + Math.round(P[i * 3 + 2] * 1e4); let c = weld.get(k); if (c === undefined) { c = i; weld.set(k, i); } canon[i] = c; }
      const par = new Int32Array(n); for (let i = 0; i < n; i++) par[i] = i;
      const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
      const idx = g.index ? g.index.array : null, nt = (idx ? idx.length : n) / 3, vi = t => idx ? idx[t] : t;
      for (let t = 0; t < nt; t++) { const a = find(canon[vi(t * 3)]), b = find(canon[vi(t * 3 + 1)]), c = find(canon[vi(t * 3 + 2)]); if (b !== a) par[b] = a; const c2 = find(c); if (c2 !== find(a)) par[c2] = find(a); }
      const triComp = new Int32Array(nt), local = new Map();
      for (let t = 0; t < nt; t++) {
        const r = find(canon[vi(t * 3)]); let ci = local.get(r);
        if (ci === undefined) { ci = comps.length; local.set(r, ci); comps.push({ n: 0, c: [0, 0, 0], b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], part: 'deck' }); }
        const C = comps[ci]; C.n++; triComp[t] = ci;
        for (let k = 0; k < 3; k++) { const o = vi(t * 3 + k) * 3; for (let a = 0; a < 3; a++) { const v = P[o + a]; C.c[a] += v / 3; if (v < C.b[a]) C.b[a] = v; if (v > C.b[a + 3]) C.b[a + 3] = v; } }
      }
      mesh.userData.w3 = { P, triComp, nt, vi };
    }
    for (const C of comps) { C.c[0] /= C.n; C.c[1] /= C.n; C.c[2] /= C.n; }
    return { w, meshes, comps };
  }
  function classify(comps) {
    /* tyres = big round components touching the ground; front = larger z */
    const tyres = comps.filter(C => C.b[1] < .03 && (C.b[4] - C.b[1]) > .2 && Math.abs((C.b[5] - C.b[2]) - (C.b[4] - C.b[1])) < .06 && (C.b[3] - C.b[0]) < .2).sort((a, b) => b.c[2] - a.c[2]);
    const hub = C => ({ y: (C.b[1] + C.b[4]) / 2, z: (C.b[2] + C.b[5]) / 2, r: (C.b[4] - C.b[1]) / 2 });
    const F = tyres.length >= 2 ? hub(tyres[0]) : { y: .181, z: .5685, r: .181 }, R = tyres.length >= 2 ? hub(tyres[tyres.length - 1]) : { y: .181, z: -.5535, r: .181 };
    const ax = new T.Vector3(0, F.y, F.z), u = new T.Vector3(0, Math.cos(RAKE), -Math.sin(RAKE));
    const inWheel = (C, H) => { const m = H.r + .012; return C.b[0] > -.075 && C.b[3] < .075 && Math.abs(C.b[1] - H.y) < m && Math.abs(C.b[4] - H.y) < m && Math.abs(C.b[2] - H.z) < m && Math.abs(C.b[5] - H.z) < m && Math.hypot(Math.max(Math.abs(C.b[1] - H.y), Math.abs(C.b[4] - H.y)), Math.max(Math.abs(C.b[2] - H.z), Math.abs(C.b[5] - H.z))) < m * 1.42; };
    for (const C of comps) {
      _v.set(C.c[0], C.c[1], C.c[2]).sub(ax); const t = _v.dot(u), perp = _v.addScaledVector(u, -t).length();
      if (inWheel(C, F)) C.part = 'wheelF';
      else if (inWheel(C, R)) C.part = 'wheelR';
      else if (C.c[1] > 1.25) C.part = 'bar';
      else if (perp < .16 && C.c[1] > .36) C.part = C.c[1] < .52 ? 'forkF' : 'steer';
      else if (Math.hypot(C.c[1] - F.y, C.c[2] - F.z) < .26 && C.c[2] > F.z - .21) C.part = 'forkF';
      else C.part = 'deck';
    }
    return { F, R };
  }
  const bakeable = m => !m.map && !m.emissiveMap && !m.normalMap && !m.roughnessMap && !m.metalnessMap && !m.aoMap && !m.transparent && m.opacity >= .999 && m.emissive.getHex() === 0 && !m.alphaTest && m.color;   /* the GLB marks every material double-sided: baked into a double-sided clone of the uber material */
  let classicUber = null;
  function uber2() { if (classicUber) return classicUber; const u = SKIT.material(); classicUber = u.clone(); classicUber.onBeforeCompile = u.onBeforeCompile; classicUber.customProgramCacheKey = () => 'w03-uber-1-ds|g' + ((window.RENDER && RENDER.gradeKey) || ''); classicUber.side = T.DoubleSide; classicUber.name = 'W3.classicUber'; return classicUber; }
  function build(model) {
    const { w, meshes, comps } = analyse(model), { F, R } = classify(comps);
    /* feet / grips measured on the model: deck top = highest deck component top between the wheels */
    let deckTop = 0; for (const C of comps) if (C.part === 'deck' && C.c[2] > R.z + .2 && C.c[2] < F.z - .25 && C.b[4] < .45) deckTop = Math.max(deckTop, C.b[4]);
    let barY = 0, barZ = 0, barW = 0; for (const C of comps) if (C.part === 'bar' && (C.b[3] - C.b[0]) > barW) { barW = C.b[3] - C.b[0]; barY = (C.b[1] + C.b[4]) / 2; barZ = (C.b[2] + C.b[5]) / 2; }
    const root = W3RIG.group('scooter'), G = W3RIG.group, ca = Math.cos(RAKE), sa = Math.sin(RAKE);
    const deck = G('part:deck', root), wheelR = G('part:wheelR', deck, 0, R.y, R.z);
    const headY = .6, tH = (headY - F.y) / ca, mount = G('steerMount', root, 0, F.y + ca * tH, F.z - sa * tH); mount.rotation.x = -RAKE;
    const steer = G('part:steer', mount), forkF = G('part:forkF', steer, 0, (.45 - headY) / ca, 0);
    root.updateMatrixWorld(true);
    const bar = G('part:bar', steer); bar.position.copy(steer.worldToLocal(_v.set(0, barY || 1.49, barZ || .27))); bar.rotation.x = RAKE;
    const wheelF = G('part:wheelF', forkF); root.updateMatrixWorld(true); wheelF.position.copy(forkF.worldToLocal(_v.set(0, F.y, F.z)));
    root.updateMatrixWorld(true);
    const gx = Math.max(.15, barW / 2 - .065);
    G('anchor:gripL', bar, gx, 0, 0); G('anchor:gripR', bar, -gx, 0, 0);
    deckTop = deckTop || .3; G('anchor:footF', deck, 0, deckTop, .1); G('anchor:footR', deck, 0, deckTop, -.26);
    const groups = { deck, steer, bar, forkF, wheelF, wheelR };
    const inv = {}; for (const k in groups) inv[k] = new T.Matrix4().copy(groups[k].matrixWorld).invert();
    /* rebuild: one merged geometry per (part, material) in the part's local frame */
    const buckets = new Map();
    for (const mesh of meshes) {
      const g = mesh.geometry, d = mesh.userData.w3, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, mat = mesh.material;
      const remap = {}, mats = {};
      for (let t = 0; t < d.nt; t++) {
        const part = comps[d.triComp[t]].part, bake = bakeable(mat), key = part + '|' + (bake ? 'uber' : mat.uuid);
        let bk = buckets.get(key);
        if (!bk) { bk = { part, mat: bake ? uber2() : mat, bake, pos: [], nrm: [], uv: [], idx: [], col: [], pbr: [] }; buckets.set(key, bk); }
        if (bake) { /* plain (untextured, opaque, non-emissive) materials are baked into the uber material as vertex colour + pbr -> one draw call per part */ }
        let rm = remap[key]; if (!rm) { rm = remap[key] = new Int32Array(pa.count).fill(-1); }
        let mm = mats[part]; if (!mm) { const m4 = new T.Matrix4().multiplyMatrices(inv[part], mesh.matrixWorld); mm = mats[part] = [m4, new T.Matrix3().getNormalMatrix(m4)]; }
        _m.copy(mm[0]); _nm.copy(mm[1]);
        for (let k = 0; k < 3; k++) {
          const s = d.vi(t * 3 + k);
          if (rm[s] < 0) {
            rm[s] = bk.pos.length / 3;
            _v.fromBufferAttribute(pa, s).applyMatrix4(_m); bk.pos.push(_v.x, _v.y, _v.z);
            if (na) { _n.fromBufferAttribute(na, s).applyMatrix3(_nm).normalize(); bk.nrm.push(_n.x, _n.y, _n.z); } else bk.nrm.push(0, 1, 0);
            if (bk.bake) { bk.uv.push(.125, .875); bk.col.push(mat.color.r, mat.color.g, mat.color.b); bk.pbr.push(Math.round(Math.min(1, mat.roughness) * 255), Math.round(Math.min(1, mat.metalness) * 255), 0); }
            else if (ua) bk.uv.push(ua.getX(s), ua.getY(s)); else bk.uv.push(0, 0);
          }
          bk.idx.push(rm[s]);
        }
      }
    }
    const env = SKIT.textures().env;
    for (const bk of buckets.values()) {
      const geo = new T.BufferGeometry(), nv = bk.pos.length / 3;
      geo.setAttribute('position', new T.Float32BufferAttribute(bk.pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(bk.nrm, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(bk.uv, 2));
      geo.setIndex(nv > 65535 ? new T.Uint32BufferAttribute(bk.idx, 1) : new T.Uint16BufferAttribute(bk.idx, 1)); geo.computeBoundingSphere();
      if (bk.bake) { geo.setAttribute('color', new T.Float32BufferAttribute(bk.col, 3)); geo.setAttribute('pbr', new T.BufferAttribute(new Uint8Array(bk.pbr), 3, true)); geo.setAttribute('sel', new T.BufferAttribute(new Uint8Array(nv * 3), 3, true)); geo.setAttribute('duv', new T.BufferAttribute(new Float32Array(nv * 2), 2)); }
      const m = bk.mat; if (!bk.bake && !m.userData.w3env) { m.userData.w3env = true; if (!m.envMap) { m.envMap = env; m.envMapIntensity = .85; m.needsUpdate = true; } rebrand(m); capTexture(m.map, 1024); capTexture(m.emissiveMap, 1024); }
      const mesh = new T.Mesh(geo, m); mesh.name = 'classic.' + bk.part; mesh.castShadow = true; mesh.receiveShadow = true;
      groups[bk.part].add(mesh);
    }
    for (const mesh of meshes) mesh.geometry.dispose();
    w.remove(model);
    Object.assign(root.userData, { id: 'classic', wheelRadius: R.r, wheelRadiusF: F.r, deckTop, wheelbase: F.z - R.z, rake: RAKE });
    W3RIG.rig(root); root.userData.stats = W3RIG.stats(root);
    return root;
  }
  return { build };
})();

/* ---------------------------------------------------------------- SCOOTERS API */
let importedScooter = null;          /* the player's classic instance (v2.9 global name kept) */
window.SCOOTERS = (function () {
  'use strict';
  const IDS = ['classic', 'blaze', 'volt', 'atlas', 'phantom', 'pro'];
  const templates = {}, paintCache = {}, playerModels = {};
  let classicTpl = null;
  const norm = id => IDS.includes(id) ? id : 'classic';
  function fromTemplate(tpl, opts) {
    const c = tpl.clone(true); W3RIG.rig(c);
    if (opts && (opts.paint != null || opts.paint2 != null)) {
      const key = tpl.userData.id + '_' + opts.paint + '_' + opts.paint2;
      c.traverse(o => { if (!o.isMesh || !o.geometry.userData.paint || !o.geometry.userData.paint.length) return; const k = key + '_' + o.name; o.geometry = paintCache[k] || (paintCache[k] = SKIT.repaint(o.geometry, opts.paint, opts.paint2)); });
    }
    return c;
  }
  function template(id) {
    if (id === 'classic') return classicTpl || SB;
    if (templates[id]) return templates[id];
    const make = API.designs[id];
    if (!make) return classicTpl || SB;
    try { const t = make(SKIT, W3RIG); t.userData.id = id; t.userData.stats = W3RIG.stats(t); W3RIG.rig(t); return (templates[id] = t); }
    catch (e) { console.warn('[W3] scooter design "' + id + '" failed, using fallback', e); return classicTpl || SB; }
  }
  const API = {
    ids: IDS.slice(),
    designs: {},                      /* id -> builder(SKIT, W3RIG) registered by scooter-designs.js */
    current: null,
    currentId: null,
    rig: W3RIG.rig,
    stats: W3RIG.stats,
    build(id, opts = {}) {
      id = norm(id);
      const tpl = template(id);
      let c;
      if (tpl === SB) { c = SB.clone(true); c.visible = true; W3RIG.rig(c); }
      else c = fromTemplate(tpl, opts);
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1); c.visible = true;
      if (id === 'classic' && tpl !== SB) { const hue = opts.hue != null ? opts.hue : 0; if (hue) SCOOTER_PAINT.paint(c, hue); }
      c.userData.id = id; c.userData.stats = W3RIG.stats(c);
      return c;
    },
    info(id) { const t = template(norm(id)); return Object.assign({ id: norm(id), wheelRadius: t.userData.wheelRadius, deckTop: t.userData.deckTop }, W3RIG.stats(t)); },
    equip(id) {
      id = norm(id);
      let m = playerModels[id];
      if (!m && (id !== 'classic' || classicTpl)) {
        m = this.build(id); m.name = 'PlayerScooter_' + id; B.add(m); playerModels[id] = m;
        if (id === 'classic') importedScooter = m;
      }
      if (m && id === 'classic') { const item = window.PROG && PROG.catalogItem && PROG.catalogItem(id); SCOOTER_PAINT.paint(m, item && item.id === 'classic' ? item.hue || 0 : 0); }
      for (const k in playerModels) playerModels[k].visible = playerModels[k] === m;
      SB.visible = !m;
      this.current = m || SB; this.currentId = m ? id : 'fallback';
      GAME.emit('scooter:ready', { model: this.current, id: this.currentId });
      return this.current;
    }
  };
  API.current = SB; API.currentId = 'fallback';
  API._setClassic = tpl => { classicTpl = tpl; };
  return API;
})();

if (window.loadGLB) {
  GAME.loading.start('scooter', 'SCOOTER');
  window.loadGLB('models/scooter.glb').then(model => {
    let tpl = null;
    try { tpl = CLASSIC.build(model); } catch (err) { console.warn('[W3] classic rig split failed; using built-in scooter', err); }
    if (tpl) SCOOTERS._setClassic(tpl);
    GAME.loading.done('scooter');
    if (typeof S !== 'undefined' && (S.eq === 'classic' || !SCOOTERS.ids.includes(S.eq) || SCOOTERS.currentId === 'fallback')) SCOOTERS.equip(S.eq);
  }).catch(err => { console.warn('Scooter GLB could not load; using built-in scooter.', err); GAME.loading.done('scooter'); });
}
GAME.on('equip', e => SCOOTERS.equip(e && e.id));
/* first frame: equip the saved scooter (procedural ones do not wait for the GLB) */
(function () { const first = () => { GAME.unhook('frame', first); if (typeof S !== 'undefined' && SCOOTERS.currentId === 'fallback') SCOOTERS.equip(S.eq); }; GAME.hook('frame', first, 19); })();
