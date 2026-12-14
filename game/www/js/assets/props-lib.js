/* Procedural prop library — street furniture, vegetation, vehicles, skate features.
   OWNER: W10 Senior 3D Model Architect & Asset Quality Inspector.
   Contract (all metres, origin on the ground, +Z = front of the prop):
     PROPS.make(type, opts?)            -> THREE.Object3D. Default is a THREE.LOD (full detail <-> low detail, switched by camera
                                           distance, opts.lodDist overrides). opts.lod = 0 (detail only) | 1 (low only) | 'auto' (default).
                                           opts.tint = hex colour multiplied into tintable parts (foliage, car paint ...). Other opts per type
                                           (e.g. streetlight {arms}, sign_speed {limit}, billboard {text}, rail_grind {length}, car_* {color}).
     PROPS.instance(type, list, opts?)  -> THREE.Group of InstancedMeshes; list = [{x,y,z,ry,s,c}] (c = per-instance tint hex).
                                           2-level LOD per instance (rebuilt ~4x/s from the camera position, allocation free),
                                           opts.lodDist (default per type), opts.far (hide beyond, default none).
     PROPS.collider(type,x,z,rot,groundY,scale) -> W1 collider {shape:'circle',x,z,r,top}|{shape:'box',x,z,hw,hd,rot,top} or null (non-solid)
     PROPS.types()                      -> implemented type names (every promised type is implemented)
     PROPS.footprint(type)              -> {r, shape:'circle'|'box', w, d, h, solid} collision data for W2, or null
     PROPS.register(type, build, foot)  -> add/replace a type: build(b, opts, lod) fills a PROPS.kit Builder; foot = footprint.
     PROPS.stats(type)                  -> {tris:[hi,lo], draws:[hi,lo], materials}
   Types: streetlight, bench, bin, hydrant, bollard, planter, bus_stop, traffic_light, sign_stop, sign_speed, billboard, barrier, cone,
   fence, rail_grind, box_grind, kicker, quarter_pipe, funbox, tree_broadleaf, tree_pine, tree_palm, bush, rock, car_sedan,
   car_hatch, van, bike_rack, picnic_table, flag, trash_bag, manhole.
   Implementations live in js/props/{street,skate,nature,vehicles}.js and use PROPS.kit (Builder merges every part of a prop
   into one mesh per material -> a prop costs 2-6 draw calls). Unknown types still return a labelled placeholder box. */
window.PROPS = (function () {
  const T = window.THREE;
  const defs = Object.create(null), metas = Object.create(null), physDefs = Object.create(null), feet = Object.create(null), cache = Object.create(null);
  const SIZE = { streetlight: [.3, 6, .3], bench: [1.8, .9, .6], bin: [.6, 1, .6], hydrant: [.4, .8, .4], bollard: [.2, 1, .2],
    planter: [1.4, .8, 1.4], bus_stop: [4, 2.6, 1.6], traffic_light: [.4, 4.5, .4], sign_stop: [.8, 2.4, .1], sign_speed: [.8, 2.4, .1],
    billboard: [6, 5, .4], barrier: [2, 1, .5], cone: [.4, .7, .4], fence: [3, 1.2, .1], rail_grind: [6, .6, .2], box_grind: [4, .5, 1],
    kicker: [2, 1, 3], quarter_pipe: [6, 2.5, 3], funbox: [6, 1, 6], tree_broadleaf: [5, 8, 5], tree_pine: [3, 9, 3], tree_palm: [3, 8, 3],
    bush: [1.5, 1, 1.5], rock: [1.5, .9, 1.2], car_sedan: [1.8, 1.45, 4.6], car_hatch: [1.75, 1.5, 4], van: [2, 2.3, 5.2],
    bike_rack: [2, .9, .6], picnic_table: [1.8, .8, 1.6], flag: [.1, 6, .1], trash_bag: [.5, .6, .5], manhole: [.8, .02, .8],
    qp_wood: [4.8, 3.4, 5.4], halfpipe: [6, 2.2, 9], rollin_tower: [4, 7, 13], spine: [5, 2.6, 5], kicker_wood: [2.4, 1.1, 3], bank: [4, 1.8, 6.5],
    ledge_red: [3.5, .5, .6], hubba: [3.2, 1.2, 5], manual_pad: [3.5, .3, 1.6], stairs_set: [4.5, 1.2, 4.5], rail_flat_red: [6, .5, .3], rail_kinked_red: [6, 1.3, .3],
    truss_arch: [13, 6.5, 1], scaffold_tower: [2, 10, 2], led_screen: [9, 8, 2], banner_pole: [1.2, 6, .3], event_tent: [3, 3.2, 3], grandstand: [8, 3, 4.5],
    balloon: [12, 18, 12], pine_hi: [4, 9, 4] };
  const ph = new T.MeshStandardMaterial({ color: 0xff00aa, roughness: .6 });
  function placeholder(type) {
    const s = SIZE[type] || [1, 1, 1];
    const m = new T.Mesh(new T.BoxGeometry(s[0], s[1], s[2]), ph); m.position.y = s[1] / 2;
    const g = new T.Group(); g.add(m); g.name = 'PROP_PLACEHOLDER_' + type; g.userData.placeholder = true; return g;
  }

  /* ---------------- materials (shared; MATS-backed when W9's library exists) ---------------- */
  const matCache = Object.create(null);
  /* spec: [mats name|null, colour, roughness, metalness, extra params] */
  const SPEC = {
    steel: ['steel', 0xaab0b8, .32, .9], alu: ['aluminium', 0xc8ccd0, .35, .9], chrome: ['chrome', 0xe8e8e8, .12, 1],
    iron: [null, 0x2b2f36, .55, .75], paintblue: ['metal_painted', 0x2f5f8f, .5, .45], paintgreen: [null, 0x2f6b46, .5, .4],
    paintred: [null, 0xb3261e, .42, .35], paintyel: [null, 0xe8b923, .5, .2], paintgrey: [null, 0x5b6470, .5, .45],
    concrete: ['concrete', 0x9a9a96, .92, 0], skcon: ['skatepark_concrete', 0xa8a8a4, .88, 0], sidewalk: ['sidewalk', 0xb4b0a6, .92, 0],
    wood: ['wood_planks', 0xb58a55, .85, 0], woodDark: [null, 0x6e4a2c, .9, 0], ply: [null, 0xc8a46c, .8, 0],
    rubber: ['rubber', 0x111113, .95, 0], plastic: ['plastic_black', 0x1b1d22, .5, 0], white: ['plastic_white', 0xeeeeee, .5, 0],
    glass: ['glass', 0x9fc3d8, .05, .1], glassDark: [null, 0x0f1822, .06, .55],
    lamp: ['emissive_warm', 0xfff2d0, .5, 0], soil: ['dirt', 0x4d3b2a, 1, 0], bark: [null, 0x5a4030, 1, 0], barkLt: [null, 0x8a6a4a, 1, 0],
    rock: [null, 0x8b8a84, .95, 0, { vc: 1, flat: 1 }], leaf: [null, 0xffffff, .92, 0, { vc: 1, side: 2 }],
    leafCard: [null, 0xffffff, .9, 0, { vc: 1, side: 2 }], bag: [null, 0x141416, .35, 0, { flat: 1 }],
    orange: [null, 0xff6a00, .55, 0], red: [null, 0xc4231a, .5, .05], bandW: [null, 0xf2f2ee, .4, 0, { emissive: 0x303030 }],
    rubberGrip: [null, 0x1a1a1d, .9, 0], tyre: [null, 0x151517, .85, 0], chromeCar: [null, 0xdcdfe3, .15, 1],
    lampR: [null, 0xff2a1a, .4, 0, { emissive: 0xff1c0c, ei: 1.2 }], lampY: [null, 0xffb400, .4, 0, { emissive: 0xffa000, ei: 1.1 }],
    lampG: [null, 0x20e070, .4, 0, { emissive: 0x10c060, ei: 1.1 }], headlamp: [null, 0xfff6e0, .3, 0, { emissive: 0xfff0c0, ei: 1.3 }],
    plate: [null, 0xf1efe4, .5, 0], interior: [null, 0x24262b, .8, 0]
  };
  const lazy = Object.create(null);   /* key -> () => material (park-kit materials: MATS recipe when present, else procedural) */
  function mat(key) {
    if (matCache[key]) return matCache[key];
    if (lazy[key]) return (matCache[key] = lazy[key]());
    if (key.charAt(0) === '#') { // paint colour: '#rrggbb'
      const m = new T.MeshStandardMaterial({ color: parseInt(key.slice(1), 16), roughness: .32, metalness: .45 }); m.name = 'PROPS.paint' + key;
      return (matCache[key] = m);
    }
    const s = SPEC[key] || [null, 0xff00ff, .5, 0];
    const x = s[4] || {};
    let m = null;
    if (s[0] && window.MATS && !x.vc) { try { m = window.MATS.get(s[0]); } catch (e) { m = null; } }
    if (!m) {
      m = new T.MeshStandardMaterial({ color: s[1], roughness: s[2], metalness: s[3] });
      if (x.vc) m.vertexColors = true;
      if (x.flat) m.flatShading = true;
      if (x.side === 2) m.side = T.DoubleSide;
      if (x.emissive != null) { m.emissive.setHex(x.emissive); m.emissiveIntensity = x.ei == null ? 1 : x.ei; }
      if (x.transparent) { m.transparent = true; m.opacity = x.opacity; m.depthWrite = false; }
      m.name = 'PROPS.' + key;
    }
    return (matCache[key] = m);
  }
  function setMat(key, m) { matCache[key] = m; }
  function lazyMat(key, fn) { lazy[key] = fn; delete matCache[key]; }

  /* ---------------- geometry helpers ---------------- */
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _p = new T.Vector3(), _s = new T.Vector3(1, 1, 1);
  /* matrix from position, euler rotation (rx, ry, rz) and scale */
  function at(x, y, z, rx, ry, rz, sx, sy, sz) {
    _e.set(rx || 0, ry || 0, rz || 0, 'YXZ'); _q.setFromEuler(_e); _p.set(x || 0, y || 0, z || 0); _s.set(sx == null ? 1 : sx, sy == null ? (sx == null ? 1 : sx) : sy, sz == null ? (sx == null ? 1 : sx) : sz);
    return new T.Matrix4().compose(_p, _q, _s);
  }
  function lathe(pts, seg) { return new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg || 12); }
  function tube(points, r, segs, radial, closed) { return new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p => new T.Vector3(p[0], p[1], p[2])), !!closed), segs || 16, r, radial || 6, !!closed); }
  /* extrude a 2D profile ([[x,y],...] in the X/Y plane) along +Z, centred on z = 0 */
  function extrude(profile, depth, bevel) {
    const s = new T.Shape(); profile.forEach((p, i) => i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1]));
    const o = { depth, bevelEnabled: !!bevel }; if (bevel) { o.bevelThickness = bevel; o.bevelSize = bevel; o.bevelSegments = 1; o.bevelOffset = -bevel; }
    const g = new T.ExtrudeGeometry(s, o); g.translate(0, 0, -depth / 2); return g;
  }
  const rotY = (g, a) => g.rotateY(a);

  /* ---------------- Builder: merges parts per material ---------------- */
  function Builder() { this.parts = Object.create(null); this.tris = 0; }
  const _v = new T.Vector3(), _n = new T.Vector3(), _nm = new T.Matrix3(), _c = new T.Color();
  Builder.prototype.add = function (geom, key, m, tint) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = this.parts[key] || (this.parts[key] = { pos: [], nor: [], uv: [], col: [] });
    const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, n = pa.count;
    _nm.getNormalMatrix(m || _m.identity());
    let tr = 1, tg = 1, tb = 1; if (tint != null) { _c.setHex(tint); tr = _c.r; tg = _c.g; tb = _c.b; }
    for (let i = 0; i < n; i++) {
      _v.fromBufferAttribute(pa, i); if (m) _v.applyMatrix4(m); P.pos.push(_v.x, _v.y, _v.z);
      _n.fromBufferAttribute(na, i); if (m) _n.applyMatrix3(_nm).normalize(); P.nor.push(_n.x, _n.y, _n.z);
      if (ua) P.uv.push(ua.getX(i), ua.getY(i)); else P.uv.push(0, 0);
      P.col.push(tr, tg, tb);
    }
    this.tris += n / 3;
    return this;
  };
  /* metric-UV add: UVs are world metres (in the prop's own frame) divided by TILE[key] (metres per texture tile), so every piece
     tiles the same texture at the same scale. mode 'box' (default) projects along the dominant normal axis, 'geom' keeps the
     geometry's own uv (already in metres). The geometry is consumed. */
  const TILE = Object.create(null);
  const _v2 = new T.Vector3(), _n2 = new T.Vector3(), _nm2 = new T.Matrix3();
  Builder.prototype.addW = function (geom, key, m, mode, tint) {
    const g = geom.index ? geom.toNonIndexed() : geom;
    if (!g.attributes.normal) g.computeVertexNormals();
    const k = 1 / (TILE[key] || 1), pa = g.attributes.position, na = g.attributes.normal, n = pa.count, uv = new Float32Array(n * 2), old = g.attributes.uv;
    if (mode === 'geom' && old) { for (let i = 0; i < n * 2; i++) uv[i] = old.array[i] * k; }
    else {
      if (m) _nm2.getNormalMatrix(m);
      for (let i = 0; i < n; i++) {
        _v2.fromBufferAttribute(pa, i); if (m) _v2.applyMatrix4(m);
        _n2.fromBufferAttribute(na, i); if (m) _n2.applyMatrix3(_nm2);
        const ax = Math.abs(_n2.x), ay = Math.abs(_n2.y), az = Math.abs(_n2.z);
        if (ay >= ax && ay >= az) { uv[i * 2] = _v2.x * k; uv[i * 2 + 1] = _v2.z * k; }
        else if (ax >= az) { uv[i * 2] = _v2.z * k; uv[i * 2 + 1] = _v2.y * k; }
        else { uv[i * 2] = _v2.x * k; uv[i * 2 + 1] = _v2.y * k; }
      }
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    return this.add(g, key, m, tint);
  };
  /* primitives (centre based); m position (x,y,z) + euler (rx,ry,rz) */
  Builder.prototype.box = function (key, w, h, d, x, y, z, rx, ry, rz, tint) { return this.add(new T.BoxGeometry(w, h, d), key, at(x, y, z, rx, ry, rz), tint); };
  Builder.prototype.cyl = function (key, rt, rb, h, seg, x, y, z, rx, ry, rz, tint) { return this.add(new T.CylinderGeometry(rt, rb, h, seg || 10), key, at(x, y, z, rx, ry, rz), tint); };
  Builder.prototype.sph = function (key, r, ws, hs, x, y, z, sx, sy, sz, tint) { return this.add(new T.SphereGeometry(r, ws || 10, hs || 8), key, at(x, y, z, 0, 0, 0, sx, sy, sz), tint); };
  Builder.prototype.lathe = function (key, pts, seg, x, y, z, tint) { return this.add(lathe(pts, seg), key, at(x, y, z), tint); };
  Builder.prototype.tube = function (key, points, r, segs, radial, m, tint) { return this.add(tube(points, r, segs, radial), key, m || null, tint); };
  Builder.prototype.quad = function (key, w, h, x, y, z, rx, ry, rz, tint) { return this.add(new T.PlaneGeometry(w, h), key, at(x, y, z, rx, ry, rz), tint); };
  Builder.prototype.build = function (name) {
    const g = new T.Group(); g.name = name;
    for (const key in this.parts) {
      const P = this.parts[key], geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(new Float32Array(P.pos), 3));
      geo.setAttribute('normal', new T.BufferAttribute(new Float32Array(P.nor), 3));
      geo.setAttribute('uv', new T.BufferAttribute(new Float32Array(P.uv), 2));
      geo.setAttribute('color', new T.BufferAttribute(new Float32Array(P.col), 3));
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      let material = mat(key);
      /* tinted parts (instance/colour variants) need vertex colours: use a vc clone of the shared material */
      if (this.useVC && this.useVC[key]) material = vcMat(key);
      const me = new T.Mesh(geo, material); me.name = name + ':' + key; me.castShadow = !this.noShadow; me.receiveShadow = true; g.add(me);
    }
    g.userData.tris = this.tris;
    return g;
  };
  const vcCache = Object.create(null);
  function vcMat(key) { if (vcCache[key]) return vcCache[key]; const m = mat(key).clone(); m.vertexColors = true; m.name = 'PROPS.' + key + '.vc'; return (vcCache[key] = m); }
  Builder.prototype.vc = function (key) { (this.useVC || (this.useVC = {}))[key] = 1; return this; };

  /* ---------------- canvas textures (cached) ---------------- */
  const texCache = Object.create(null);
  function canvasTex(key, w, h, draw, opts) {
    if (texCache[key]) return texCache[key];
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); draw(x, w, h);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; t.anisotropy = 4;
    if (opts && opts.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1]); }
    return (texCache[key] = t);
  }

  /* ---------------- build / cache / LOD ---------------- */
  const keyOf = (type, o, lod) => { const c = Object.assign({}, o); delete c.lod; delete c.lodDist; delete c.far; return type + '|' + lod + '|' + JSON.stringify(c); };
  function built(type, o, lod) {
    const k = keyOf(type, o, lod);
    if (cache[k]) return cache[k];
    const b = new Builder(), def = defs[type]; b.noShadow = lod === 2;
    def(b, o || {}, lod);
    const g = b.build('PROP_' + type + (lod ? '_lo' : ''));
    g.userData.lod = lod; if (lod === 2) g.userData.billboard = true;
    if (b.extra) Object.assign(g.userData, b.extra);
    return (cache[k] = g);
  }
  const sharedCopy = (src) => {
    const g = new T.Group(); g.name = src.name;
    for (const c of src.children) { const m = new T.Mesh(c.geometry, c.material); m.name = c.name; m.castShadow = c.castShadow; m.receiveShadow = c.receiveShadow; g.add(m); }
    g.userData = Object.assign({}, src.userData); return g;
  };
  const lodDistance = (type) => { if (metas[type] && metas[type].dist) return metas[type].dist[0]; const s = SIZE[type] || [1, 1, 1]; return Math.max(18, Math.min(70, Math.max(s[0], s[1], s[2]) * 9)); };

  function make(type, o) {
    o = o || {};
    if (!defs[type]) return placeholder(type);
    const lodSel = o.lod == null ? 'auto' : o.lod;
    const tint = o.tint;
    const wrap = (g) => { if (tint != null) applyTint(g, tint); return g; };
    if (lodSel === 0 || lodSel === 1) { const r = wrap(sharedCopy(built(type, o, lodSel))); r.name = 'PROP_' + type; r.userData.type = type; return r; }
    const lod = new T.LOD(); lod.name = 'PROP_' + type; lod.userData.type = type;
    const hi = wrap(sharedCopy(built(type, o, 0))), lo = wrap(sharedCopy(built(type, o, 1)));
    lo.children.forEach(m => { m.castShadow = false; });
    const d1 = o.lodDist || lodDistance(type);
    lod.addLevel(hi, 0); lod.addLevel(lo, d1);
    lod.userData.tris = [built(type, o, 0).userData.tris, built(type, o, 1).userData.tris];
    if (metas[type] && metas[type].lods === 3) {   /* third level: billboard / impostor */
      const bb = wrap(sharedCopy(built(type, o, 2))); bb.children.forEach(m => { m.castShadow = false; });
      lod.addLevel(bb, o.lodDist2 || (metas[type].dist ? metas[type].dist[1] : d1 * 2.4)); lod.userData.tris.push(built(type, o, 2).userData.tris);
    }
    return lod;
  }
  /* tint: multiplies the vertex colours of tintable parts through a per-prop clone of the vc material */
  function applyTint(g, hex) {
    g.children.forEach(m => {
      if (m.material && m.material.vertexColors) { if (!m.userData.tinted) { m.material = m.material.clone(); m.userData.tinted = 1; } m.material.color.setHex(hex); }
    });
  }

  /* ---------------- instancing with per-instance LOD ---------------- */
  const live = []; let frame = 0, hooked = false;
  function instance(type, list, o) {
    o = o || {};
    const g = new T.Group(); g.name = 'PROPS_' + type;
    if (!defs[type]) { for (const p of list) { const q = placeholder(type); q.position.set(p.x, p.y || 0, p.z); g.add(q); } return g; }
    const N = list.length, nT = metas[type] && metas[type].lods === 3 ? 3 : 2, tiers = [];
    for (let t = 0; t < nT; t++) tiers.push(built(type, o, t));
    const store = new Float32Array(N * 16), cols = new Float32Array(N * 3), pos2 = new Float32Array(N * 2);
    const dummy = new T.Object3D(), tc = new T.Color();
    list.forEach((p, i) => { dummy.position.set(p.x, p.y || 0, p.z); dummy.rotation.set(0, p.ry || 0, 0); dummy.scale.setScalar(p.s || 1); dummy.updateMatrix(); dummy.matrix.toArray(store, i * 16);
      tc.setHex(p.c != null ? p.c : (o.tint != null ? o.tint : 0xffffff)); cols[i * 3] = tc.r; cols[i * 3 + 1] = tc.g; cols[i * 3 + 2] = tc.b; pos2[i * 2] = p.x; pos2[i * 2 + 1] = p.z; });
    const mk = (src, lod) => src.children.map(c => {
      const mt = c.material; const im = new T.InstancedMesh(c.geometry, mt, Math.max(1, N)); im.frustumCulled = false; im.name = 'PROPS_' + type + (lod ? '_L' + lod : '') + ':' + c.name;
      im.castShadow = !lod && c.castShadow; im.receiveShadow = true; im.instanceMatrix.setUsage(T.DynamicDrawUsage);
      /* instanceColor is sized from im.count: create it BEFORE count is zeroed (v1 bug: zero-length array = black instances) */
      if (mt.vertexColors) { im.setColorAt(0, tc.setHex(0xffffff)); im.instanceColor.setUsage(T.DynamicDrawUsage); }
      im.count = 0; g.add(im); return im;
    });
    const sets = tiers.map(mk);
    const d1 = o.lodDist || lodDistance(type), d2 = nT === 3 ? (o.lodDist2 || (metas[type].dist ? metas[type].dist[1] : d1 * 2.4)) : 1e9, far = o.far || 1e9;
    const lim = [d1 * d1, d2 * d2, 1e18], f2 = far * far, cnt = [0, 0, 0];
    const api = { type, count: N, hiCount: 0, loCount: 0, bbCount: 0, tiers: nT };
    const upd = (cx, cz) => {
      cnt[0] = cnt[1] = cnt[2] = 0;
      for (let i = 0; i < N; i++) {
        const dx = pos2[i * 2] - cx, dz = pos2[i * 2 + 1] - cz, dd = dx * dx + dz * dz;
        if (dd > f2) continue;
        const t = dd < lim[0] ? 0 : dd < lim[1] ? 1 : 2, set = sets[Math.min(t, nT - 1)], k = cnt[Math.min(t, nT - 1)]++, so = i * 16;
        for (let j = 0; j < set.length; j++) {
          const a = set[j].instanceMatrix.array, ko = k * 16; for (let q = 0; q < 16; q++) a[ko + q] = store[so + q];
          if (set[j].instanceColor) { const ca = set[j].instanceColor.array; ca[k * 3] = cols[i * 3]; ca[k * 3 + 1] = cols[i * 3 + 1]; ca[k * 3 + 2] = cols[i * 3 + 2]; }
        }
      }
      for (let t = 0; t < nT; t++) for (const im of sets[t]) { im.count = cnt[t]; im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; }
      api.hiCount = cnt[0]; api.loCount = cnt[1]; api.bbCount = nT === 3 ? cnt[2] : 0;
    };
    api.update = upd; g.userData.instances = api; g.userData.tris = tiers.map(t => t.userData.tris);
    const c0 = window.cam;
    upd(c0 ? c0.position.x : (list[0] ? list[0].x : 0), c0 ? c0.position.z : (list[0] ? list[0].z : 0));
    live.push({ g, upd });
    if (!hooked && window.GAME && GAME.hook) { hooked = true; GAME.hook('frame', tick, 61); }
    return g;
  }
  function tick() {
    if ((++frame & 7) !== 0 || !live.length) return;
    const c = window.cam; if (!c) return;
    for (let i = 0; i < live.length; i++) live[i].upd(c.position.x, c.position.z);
  }

  function footprint(type) {
    const f = feet[type]; if (f) return Object.assign({}, f);
    const s = SIZE[type]; return s ? { r: Math.max(s[0], s[2]) / 2, shape: 'box', w: s[0], d: s[2], h: s[1], solid: true } : null;
  }
  /* W1/W2 collider format (world space): {shape:'circle',x,z,r,top} | {shape:'box',x,z,hw,hd,rot,top}; top = absolute world Y.
     rot = prop yaw (rad, as set on object.rotation.y); non-solid types (manhole, trash_bag, bush) return null. */
  function collider(type, x, z, rot, groundY, scale) {
    const f = footprint(type); if (!f || !f.solid) return null; const k = scale || 1, top = (groundY || 0) + f.h * k;
    return f.shape === 'circle' ? { shape: 'circle', x, z, r: f.r * k, top } : { shape: 'box', x, z, hw: f.w * k / 2, hd: f.d * k / 2, rot: rot || 0, top };
  }
  function register(type, build, foot, meta) {
    defs[type] = build; if (meta) metas[type] = meta; if (foot) { const f = Object.assign({ shape: 'box', solid: true }, foot); if (f.r == null) f.r = f.shape === 'circle' ? (f.w || 0) / 2 : Math.hypot(f.w || 0, f.d || 0) / 2; feet[type] = f; }
    Object.keys(cache).forEach(k => { if (k.indexOf(type + '|') === 0) delete cache[k]; });
  }
  /* ---------------- ride-surface / rail / collider description in WORLD space (engine.js "world" formats) ----------------
     PROPS.physics(type, x, z, rot, groundY, scale, opts) -> {surfaces:[], colliders:[], rails:[]}
     rot = prop yaw (object.rotation.y), groundY = world y of the prop origin, scale = uniform scale, opts = the same opts given to make().
     Surfaces carry heightAt(wx,wz) -> world y | null (analytic, same function the mesh was sampled from). */
  function registerPhysics(type, fn) { physDefs[type] = fn; }
  function physics(type, x, z, rot, groundY, scale, opts) {
    const out = { surfaces: [], colliders: [], rails: [] }, fn = physDefs[type]; if (!fn) return out;
    const s = scale || 1, gy = groundY || 0, ry = rot || 0, c = Math.cos(ry), sn = Math.sin(ry), L = fn(opts || {});
    const wx = (lx, lz) => x + (lx * c + lz * sn) * s, wz = (lx, lz) => z + (-lx * sn + lz * c) * s, wy = (ly) => gy + ly * s;
    const uid = (type + '@' + Math.round(x * 100) + ',' + Math.round(z * 100));
    for (const q of L.surfaces || []) {
      const h = q.h, sf = { id: uid + ':' + q.id, kind: q.kind, mat: q.mat, x: wx(q.cx || 0, q.cz || 0), z: wz(q.cx || 0, q.cz || 0), r: (q.r || 5) * s, prop: type,
        heightAt(px, pz) { const dx = px - x, dz = pz - z, lx = (dx * c - dz * sn) / s, lz = (dx * sn + dz * c) / s, y = h(lx, lz); return y === null || y === undefined ? null : gy + y * s; } };
      if (q.tr) { const t = q.tr; sf.tr = { ox: wx(t.ox, t.oz), oz: wz(t.ox, t.oz), dx: t.dx * c + t.dz * sn, dz: -t.dx * sn + t.dz * c, y0: wy(t.y0), R: t.R * s, lipY: wy(t.lipY), vert: (t.vert || 0) * s, len: t.len * s }; }
      out.surfaces.push(sf);
    }
    for (const q of L.colliders || []) {
      const cx = wx(q.x, q.z), cz = wz(q.x, q.z);
      out.colliders.push(q.shape === 'circle' ? { shape: 'circle', x: cx, z: cz, r: q.r * s, top: wy(q.top), tag: q.tag || type }
        : { shape: 'box', x: cx, z: cz, hw: q.hw * s, hd: q.hd * s, rot: ry + (q.rot || 0), top: wy(q.top), tag: q.tag || type });
    }
    for (const q of L.rails || []) {
      const r = { a: [wx(q.a[0], q.a[2]), wy(q.a[1]), wz(q.a[0], q.a[2])], b: [wx(q.b[0], q.b[2]), wy(q.b[1]), wz(q.b[0], q.b[2])], kind: q.kind, id: uid + ':' + q.id };
      if (q.chain) r.chain = uid + ':' + q.chain; if (q.i != null) r.i = q.i; out.rails.push(r);
    }
    return out;
  }
  function stats(type, o) {
    if (!defs[type]) return null;
    const lv = [0, 1].concat(metas[type] && metas[type].lods === 3 ? [2] : []).map(i => built(type, o || {}, i));
    const ms = new Set(); lv[0].children.forEach(m => ms.add(m.material.uuid));
    return { tris: lv.map(g => g.userData.tris), draws: lv.map(g => g.children.length), materials: ms.size };
  }
  return {
    register, registerPhysics, physics, make, instance, footprint, collider, stats, SIZE,
    types() { return Object.keys(defs); },
    kit: { T, Builder, mat, setMat, lazyMat, TILE, at, lathe, tube, extrude, canvasTex, rotY, built },
    update() { const c = window.cam; if (c) live.forEach(e => e.upd(c.position.x, c.position.z)); }
  };
})();
