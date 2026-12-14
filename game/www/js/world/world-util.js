/* Shared world-building helpers: procedural canvas textures, merged static geometry, props baking.
   OWNER: W2 World Designer.  Everything here is allocation-light at build time and zero-cost at run time. */
(function () {
  const W = window.WORLD, T = THREE;
  const U = W.util = {};
  /* ---- canvas textures (no files: work identically in dev and APK) ---- */
  U.canvasTex = function (w, h, draw, repeat) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4;
    if (repeat !== false) t.wrapS = t.wrapT = T.RepeatWrapping; return t;
  };
  U.speckle = function (x, w, h, n, col, a0, a1, rnd) {
    for (let i = 0; i < n; i++) { x.fillStyle = col(rnd()); x.globalAlpha = a0 + rnd() * (a1 - a0); const s = .6 + rnd() * 1.6; x.fillRect(rnd() * w, rnd() * h, s, s); }
    x.globalAlpha = 1;
  };
  U.asphaltTex = function () {            // 9.2 m wide road; v repeats every 8 m
    const r = lcg(777);
    return U.canvasTex(256, 512, (x, w, h) => {
      x.fillStyle = '#3a3c41'; x.fillRect(0, 0, w, h);
      U.speckle(x, w, h, 5200, v => v < .5 ? '#55585e' : v < .8 ? '#2a2c30' : '#6a6d73', .12, .5, r);
      for (const cx of [.30, .70]) { const g = x.createLinearGradient((cx - .09) * w, 0, (cx + .09) * w, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, 'rgba(10,10,12,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect((cx - .09) * w, 0, .18 * w, h); }
      for (let i = 0; i < 6; i++) { x.strokeStyle = 'rgba(20,20,22,.35)'; x.lineWidth = 1; x.beginPath(); let px = r() * w, py = r() * h; x.moveTo(px, py); for (let k = 0; k < 6; k++) { px += (r() - .5) * 30; py += 8 + r() * 22; x.lineTo(px, py); } x.stroke(); }
      x.fillStyle = '#e8e6dc'; x.globalAlpha = .93;
      x.fillRect(.045 * w, 0, 5, h); x.fillRect(w - .045 * w - 5, 0, 5, h);                  // edge lines
      for (let i = 0; i < 2; i++) x.fillRect(w / 2 - 3, i * h / 2 + 24, 6, h / 4);           // dashed centre line (3 m / 3 m)
      x.globalAlpha = 1; U.speckle(x, w, h, 1400, () => '#2e3034', .2, .55, r);                // wear on the paint
    });
  };
  U.paveTex = function () {               // 2 m concrete slabs
    const r = lcg(4242);
    return U.canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#a9a9a3'; x.fillRect(0, 0, w, h);
      U.speckle(x, w, h, 3800, v => v < .5 ? '#bdbdb6' : '#8e8e88', .1, .4, r);
      x.strokeStyle = 'rgba(60,60,58,.55)'; x.lineWidth = 3; x.strokeRect(1, 1, w - 2, h - 2);
      x.strokeStyle = 'rgba(60,60,58,.25)'; x.lineWidth = 1; x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.moveTo(0, h / 2); x.lineTo(w, h / 2); x.stroke();
    });
  };
  U.signTex = function (text, sub, bg, fg) {
    return U.canvasTex(512, 128, (x, w, h) => {
      x.fillStyle = bg; x.fillRect(0, 0, w, h); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(8, 8, w - 16, h - 16);
      x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '900 62px system-ui,Arial,sans-serif'; x.fillText(text, w / 2, sub ? 54 : 66);
      if (sub) { x.font = '700 26px system-ui,Arial,sans-serif'; x.fillText(sub, w / 2, 100); }
    }, false);
  };
  /* ---- geometry builders (plain arrays -> BufferGeometry) ---- */
  U.geo = function (pos, uv, idx) {
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere(); if (!Number.isFinite(g.boundingSphere.radius)) console.warn('WORLD geo NaN', new Error().stack.split('\n')[2]); return g;
  };
  /* sweep a cross-section profile along the road: profile = [[lat, dy, u], ...]; stations = [i,...] road samples.
     mirror: lat -> -lat (and reversed winding).  vScale: texture v per metre. */
  U.sweep = function (profile, i0, i1, o) {
    o = o || {}; const pos = [], uv = [], idx = [], P = profile.length, W = window.WORLD, step = o.step || 1, mir = o.mirror ? -1 : 1;
    let row = 0;
    for (let i = i0; i <= i1; i += step) {
      const ii = Math.min(i, W.N - 1), rx = -W.TZ[ii], rz = W.TX[ii];
      for (const p of profile) { const lat = p[0] * mir; pos.push(W.X[ii] + rx * lat, W.Y[ii] + p[1] + (o.dy || 0), W.Z[ii] + rz * lat); uv.push(p[2], ii * (o.vScale || .125)); }
      if (row) for (let j = 0; j < P - 1; j++) { const a = (row - 1) * P + j, b = a + 1, c = row * P + j, d = c + 1; if (mir > 0) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d); }
      row++;
    }
    return U.geo(pos, uv, idx);
  };
  /* merge geometries (all must share attribute set) into one mesh */
  U.mergeGeos = function (list) { return T.BufferGeometryUtils.mergeBufferGeometries(list, false); };
  U.box = function (w, h, d, x, y, z, ry) { const g = new T.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
  U.matKey = m => [m.type, m.color && m.color.getHex(), m.map && m.map.uuid, m.emissive && m.emissive.getHex(), m.emissiveIntensity, m.roughness && +m.roughness.toFixed(2), m.metalness && +m.metalness.toFixed(2), m.transparent, m.opacity, m.side, m.alphaTest, m.vertexColors].join('|');
  /* bake a group of many static meshes into one mesh per material (draw-call saver for PROPS output etc.) */
  U.bake = function (root, parent) {
    root.updateMatrixWorld(true); const buckets = new Map(), keep = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      if (o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material)) { keep.push(o); return; }
      const m0 = o.material, key = U.matKey(m0); let b0 = buckets.get(key); if (!b0) { b0 = { mat: m0, list: [] }; buckets.set(key, b0); } const l = b0.list;
      const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv' && k !== 'color') g.deleteAttribute(k);
      if (m0.vertexColors && !g.attributes.color) { const n = g.attributes.position.count, a = new Float32Array(n * 3).fill(1); g.setAttribute('color', new T.BufferAttribute(a, 3)); }
      if (!g.attributes.normal) g.computeVertexNormals(); if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!g.index) { const n = g.attributes.position.count, ix = new Uint32Array(n); for (let i = 0; i < n; i++) ix[i] = i; g.setIndex(new T.BufferAttribute(ix, 1)); }
      l.push(g);
    });
    const out = new T.Group(); out.name = (root.name || 'baked') + '_baked';
    for (const [, { mat, list }] of buckets) {
      const mg = T.BufferGeometryUtils.mergeBufferGeometries(list, false); mg.computeBoundingSphere(); if (!Number.isFinite(mg.boundingSphere.radius)) console.warn('WORLD bake NaN', root.name); const m = new T.Mesh(mg, mat); m.castShadow = true; m.receiveShadow = true; out.add(m); list.forEach(g => g.dispose());
    }
    for (const o of keep) { const c = o; o.parent && o.parent.remove(o); out.add(c); }
    (parent || sc).add(out); return out;
  };
  /* place N copies of a PROPS type (W10 model, or its placeholder) as a baked static group; returns the group */
  U.placeProps = function (type, list, opts) {
    if (!window.PROPS) return null;
    const g = new T.Group(); g.name = 'WORLD_' + type;
    for (const p of list) { const o = PROPS.make(type, opts); if (o.userData && o.userData.placeholder) (W.placeholders = W.placeholders || []).push(type); o.position.set(p.x, p.y || 0, p.z); o.rotation.y = p.ry || 0; if (p.s) o.scale.setScalar(p.s); g.add(o); }
    if (U._pend) { U._pend.add(g); return g; }
    sc.add(g); const b = U.bake(g, sc); sc.remove(g); return b;
  };
  /* batch several placeProps calls of one area into ONE baked group (one mesh per material across all prop types) */
  U.beginArea = function (name) { U._pend = new T.Group(); U._pend.name = 'WORLD_' + name; };
  U.flushArea = function () { const g = U._pend; U._pend = null; if (!g || !g.children.length) return null; sc.add(g); const b = U.bake(g, sc); sc.remove(g); return b; };
  /* register the collider of a placed prop (W10 PROPS.collider when present, else convert PROPS.footprint) */
  U.propCollider = function (type, x, z, rot, gy, scale) {
    if (!window.PROPS || !window.GAME || !GAME.world) return null; scale = scale || 1;
    let c = null;
    if (PROPS.collider) c = PROPS.collider(type, x, z, rot || 0, gy, scale);
    else { const f = PROPS.footprint && PROPS.footprint(type); if (f && f.solid !== false) c = f.shape === 'box' ? { shape: 'box', x, z, hw: f.w * scale / 2, hd: f.d * scale / 2, rot: rot || 0, top: gy + f.h * scale } : { shape: 'circle', x, z, r: (f.r || .3) * scale, top: gy + (f.h || 1) * scale }; }
    if (c) { c.tag = c.tag || type; GAME.world.addCollider(c); } return c;
  };
  /* distance helpers */
  U.onRoad = (x, z, pad) => { const r = W.query(x, z); return r.d < W.WALK_HALF + (pad || 0); };
})();
