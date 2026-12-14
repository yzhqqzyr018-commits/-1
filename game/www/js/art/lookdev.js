/* Look development / art direction: lighting values, material upgrades of the imported city + skatepark models,
   atmosphere, consistency across areas.
   OWNER: W9 AAA Graphics Artist & Visual Director.
   Works on top of RENDER (W4) and MATS (materials.js).

   Art direction ("golden-hour street"): warm low sun, cool blue-ish sky fill and cool shadows, haze fog that matches
   the horizon, ACES exposure with real contrast (v2.9 was flat grey: weak sun, strong grey hemisphere, no reflections).
   Material upgrade: GLB materials come from baked albedo PNGs only (roughness 0.85-0.96, some metalness 1 which looked
   black without an env map, then clamped "all matte" by city.js). We (a) give every class real roughness/metalness,
   (b) add shared procedural detail normal + roughness maps (MATS.detail) so concrete/asphalt/brick/wood catch the
   low sun, (c) give glass/metal an environment to reflect, (d) turn the red lava-cracked cliff texture into rock.
   Classification is by material name (park names, city "material_041_<n>") with factor heuristics as fallback.
   Everything runs once per world-ready event: no per-frame work. */
window.LOOKDEV = (function () {
  const done = new WeakSet();
  /* ROUND 2 look (reference mood: orange wood vs deep blue sky, warm sun + cool shadows, far-only haze). Keys are documented in
     docs/art/LOOK.md. Renderer-side keys (skyZenith/skyHorizon/sunElevation/sunAzimuth/hazeColor/hazeNear/hazeFar are applied by
     this file as a FALLBACK when W4's renderer does not set RENDER.lookSky / RENDER.lookGrade; saturation/warmth/contrast are
     colour-grade inputs for W4's post pass). */
  const LOOK = {
    exposure: 1.0,
    sunColor: 0xfff1dc, sunIntensity: 1.7, sunElevation: 40, sunAzimuth: 60,
    hemiSky: 0x7fa8e0, hemiGround: 0x94805f, hemiIntensity: .5,
    skyZenith: 0x2f6fc0, skyHorizon: 0xa9cbe8, skyGround: 0xb9cfe6, cloudAmount: .55, cloudColor: 0xffffff, cloudShade: 0xc5d9ef,
    hazeColor: 0xb1cce7, hazeNear: 240, hazeFar: 1700,
    fogColor: 0xb1cce7, fogNear: 240, fogFar: 1700,
    saturation: 1.10, warmth: .35, contrast: 1.06, shadowTint: 0x2a3f66,
    envIntensity: 1.0
  };
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

  /* equirect sky painter (shared with W4: LOOKDEV.skyCanvas(look, w, h) -> canvas; sphere UV: u = phi/2pi, v = 1 - theta/pi) */
  function skyCanvas(L, W, Hh) {
    W = W || 1024; Hh = Hh || 512; const c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d');
    const zen = new T.Color(L.skyZenith), hor = new T.Color(L.skyHorizon), gnd = new T.Color(L.skyGround != null ? L.skyGround : L.hazeColor), col = new T.Color();
    const g2 = x.createLinearGradient(0, 0, 0, Hh);
    for (let i = 0; i <= 32; i++) {
      const v = i / 32, el = (.5 - v) * Math.PI;
      if (el >= 0) col.copy(hor).lerp(zen, Math.pow(Math.sin(el), .6)); else col.copy(hor).lerp(gnd, Math.min(1, -el * 5));
      g2.addColorStop(v, '#' + col.getHexString());
    }
    x.fillStyle = g2; x.fillRect(0, 0, W, Hh);
    /* sun glow */
    const az = (L.sunAzimuth || 0) * Math.PI / 180, el = (L.sunElevation || 40) * Math.PI / 180, dx = Math.cos(el) * Math.sin(az), dy = Math.sin(el), dz = Math.cos(el) * Math.cos(az);
    const phi = Math.atan2(dz, -dx), th = Math.acos(dy), sx = ((phi / (2 * Math.PI)) % 1 + 1) % 1 * W, sy = th / Math.PI * Hh;
    for (const ox of [-W, 0, W]) { const gl = x.createRadialGradient(sx + ox, sy, 0, sx + ox, sy, 150); gl.addColorStop(0, 'rgba(255,248,226,1)'); gl.addColorStop(.06, 'rgba(255,240,205,.9)'); gl.addColorStop(.25, 'rgba(255,232,190,.22)'); gl.addColorStop(1, 'rgba(255,225,170,0)'); x.fillStyle = gl; x.fillRect(sx + ox - 160, sy - 160, 320, 320); }
    /* soft cumulus: clusters of overlapping radial puffs, flatter and bluer underneath */
    let s = 7; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296), n = Math.round(26 * (L.cloudAmount == null ? .55 : L.cloudAmount) * 2);
    const cc = new T.Color(L.cloudColor == null ? 0xffffff : L.cloudColor), sh = new T.Color(L.cloudShade == null ? 0xc5d9ef : L.cloudShade);
    for (let k = 0; k < n; k++) {
      const elv = (6 + r() * r() * 52) * Math.PI / 180, cx = r() * W, cy = (.5 - elv / Math.PI) * Hh, stretch = 1 / Math.max(.35, Math.cos(elv)), size = (26 + r() * 46) * (1 - elv * .35);
      const puffs = 6 + (r() * 7 | 0);
      for (const ox of [-W, 0, W]) for (let q = 0; q < puffs; q++) {
        const px = cx + ox + (q - puffs / 2) * size * .55 * stretch + (r() - .5) * size * .4, py = cy + (r() - .5) * size * .22 - Math.sin(q / puffs * 3.14) * size * .22, rad = size * (.5 + r() * .5) * stretch * .7, ry = rad * .55 / stretch * .9;
        const gg = x.createRadialGradient(px, py - ry * .25, 0, px, py, rad);
        const a = .5 * (.5 + .5 * smooth(0, .2, elv)); gg.addColorStop(0, `rgba(${cc.r * 255 | 0},${cc.g * 255 | 0},${cc.b * 255 | 0},${a})`); gg.addColorStop(.55, `rgba(${(cc.r * .5 + sh.r * .5) * 255 | 0},${(cc.g * .5 + sh.g * .5) * 255 | 0},${(cc.b * .5 + sh.b * .5) * 255 | 0},${a * .5})`); gg.addColorStop(1, `rgba(${sh.r * 255 | 0},${sh.g * 255 | 0},${sh.b * 255 | 0},0)`);
        x.save(); x.translate(px, py); x.scale(1, ry / rad); x.translate(-px, -py); x.fillStyle = gg; x.beginPath(); x.arc(px, py, rad, 0, 6.2832); x.fill(); x.restore();
      }
    }
    return c;
  }
  let skyTex = null;
  /* fallback application of the keys the v2.9 renderer does not know (W4's renderer takes over via RENDER.lookSky / RENDER.lookGrade) */
  function applyExtra(L) {
    L = L || LOOK;
    try {
      if (typeof SO !== 'undefined' && !(window.RENDER && RENDER.lookSun)) { /* sun direction (shadow camera follows the rider with this offset) */
        const el = L.sunElevation * Math.PI / 180, az = L.sunAzimuth * Math.PI / 180, m = 66; SO[0] = Math.cos(el) * Math.sin(az) * m; SO[1] = Math.sin(el) * m; SO[2] = Math.cos(el) * Math.cos(az) * m;
      }
      if (window.RENDER && RENDER.sky && RENDER.sky.material && !RENDER.lookSky) {
        const t = new T.CanvasTexture(skyCanvas(L, 1024, 512)); t.encoding = T.sRGBEncoding; t.anisotropy = 1;
        const old = RENDER.sky.material.map; RENDER.sky.material.map = t; RENDER.sky.material.needsUpdate = true; if (old && old !== skyTex && old.dispose) old.dispose(); if (skyTex) skyTex.dispose(); skyTex = t;
      }
      if (typeof sc !== 'undefined' && sc.fog && !(window.RENDER && RENDER.lookHaze)) { sc.fog.color.setHex(L.hazeColor); sc.fog.near = L.hazeNear; sc.fog.far = L.hazeFar; }
    } catch (e) { console.warn('LOOKDEV applyExtra', e); }
  }

  /* ---------- temporary environment (only when W4 has not provided sc.environment) ---------- */
  let tempEnv = false;
  function ensureEnvironment() {
    if (typeof sc === 'undefined' || typeof rn === 'undefined') return;
    if (sc.environment || (window.RENDER && RENDER.envMap)) return;
    try {
      const s = new T.Scene(), g = new T.SphereGeometry(10, 24, 16), pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new T.Color();
      const top = new T.Color(LOOK.skyZenith), mid = new T.Color(0x78a8dc), hor = new T.Color(LOOK.skyHorizon), gnd = new T.Color(0x7d7869);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 10;
        if (y > .15) c.copy(hor).lerp(mid, Math.min(1, (y - .15) / .3)).lerp(top, Math.min(1, Math.max(0, (y - .45) / .55))); else if (y > -.05) c.copy(hor).lerp(hor, 1); else c.copy(hor).lerp(gnd, Math.min(1, -y * 3));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3));
      s.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      const el = LOOK.sunElevation * Math.PI / 180, az = LOOK.sunAzimuth * Math.PI / 180, d = new T.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)).multiplyScalar(9), sunM = new T.MeshBasicMaterial({ color: new T.Color(14, 11, 7) });
      const sm = new T.Mesh(new T.SphereGeometry(1.3, 10, 8), sunM); sm.position.copy(d); s.add(sm);
      const pm = new T.PMREMGenerator(rn); sc.environment = pm.fromScene(s, .03).texture; pm.dispose(); tempEnv = true;
      g.dispose();
    } catch (e) { console.warn('LOOKDEV env', e); }
  }

  /* ---------- helpers ---------- */
  function whenImage(tex, cb) {
    if (!tex) return; let n = 0;
    const t = setInterval(() => { if (tex.image && (tex.image.width || tex.image.naturalWidth) || ++n > 80) { clearInterval(t); if (tex.image) cb(tex.image); } }, 250);
  }
  function detail(m, kind, ns, rough, env) {
    const d = MATS.detail(kind); if (!d) return;
    m.normalMap = d.normal; m.normalScale.set(ns, ns);
    if (rough != null) { m.roughnessMap = d.rough; m.roughness = rough; }
    if (env != null) m.envMapIntensity = env;
    m.needsUpdate = true;
  }
  /* GLB albedos are baked darker than the lit-for-1.0 procedural recipes: the calibrated look (sun 1.7, hemi .5, ACES 1.0, procedural albedo = displayed colour) needs a gain on them */
  const GAIN = 1.45;
  function tint(m, r, g, b) { m.color.setRGB(r * GAIN, g * GAIN, b * GAIN); }
  /* red lava-crack cliff texture -> dark weathered rock (pit look is geometry, W2; this fixes the "lava" read) */
  function rockify(m) {
    whenImage(m.map, img => {
      try {
        const w = Math.min(512, img.width), h = Math.min(512, img.height), c = document.createElement('canvas'); c.width = w; c.height = h;
        const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h); const id = x.getImageData(0, 0, w, h), d = id.data;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i], g = d[i + 1], b = d[i + 2], lav = Math.max(0, r - Math.max(g, b) * 1.15);
          let l = (r * .3 + g * .59 + b * .11); if (lav > 8) l = 46 + l * .25;
          const n = ((i >> 2) * 2654435761 >>> 24) / 255 * 10;
          d[i] = l * 1.02 + 14 + n; d[i + 1] = l * .95 + 12 + n; d[i + 2] = l * .88 + 10 + n;
        }
        x.putImageData(id, 0, 0);
        const t = new T.CanvasTexture(c); t.flipY = false; t.encoding = T.sRGBEncoding; t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT; t.anisotropy = 4;
        m.map = t; m.needsUpdate = true;
      } catch (e) { console.warn('rockify', e); }
    });
  }

  /* ---------- classification tables ---------- */
  /* park: material name -> upgrade. Names come from smart-park.glb (W10 keeps them). */
  const PARK = {
    asphalt: /^(C\d|R\d|L\d|U\d|E\d|D\d)$/, sidewalk: /^Sidewalk$/, concrete: /^(Concrete\d|ShopTrimTop|Trim\d)$/, brick: /^Brick$/,
    wood: /^(WoodPlanks|ExtWall)$/, metal: /^(GMetal|RMetal|Metal|Roof1|Vent|VentFan|Valve)$/, glass: /^(Window\d?|Windows|Door\d)$/,
    dirt: /^(Dirt\d|DtP\d)$/, rock: /^(Cliff|CliffLower)$/, paint: /^(RedCurb|ShopLow|ShopLowSign|ShopTrim|RedRoof\d?|Sign)$/, light: /^LightOn$/,
    foliage: /^(Leaves|Bush BG|TreeBG)$/
  };
  /* ROUND 2 re-dress of the Classic Park: GLB material name -> MATS recipe (reference palette). The baked albedo is dropped,
     the mesh gets world-metre UVs (metres / MATS.tileM) so the procedural texture has its real scale, the material is the SHARED
     MATS instance (same draw calls). */
  const REDRESS = [
    [/^(C\d|R\d|L\d|U\d|E\d|D\d|Sidewalk|DtP\d)$/, 'concrete_plaza'],
    [/^(WoodPlanks)$/, 'ramp_wood'],
    [/^(Brick|Concrete\d|ShopTrimTop|Trim\d)$/, 'ramp_side_concrete'],
    [/^(RedCurb|RMetal)$/, 'paint_red'],
    [/^(GMetal|Metal)$/, 'steel_galv'],
    [/^(Cliff|CliffLower)$/, 'rock_mountain']
  ];
  const _p = new T.Vector3(), _n = new T.Vector3(), _nm = new T.Matrix3();
  function worldUV(mesh, tile) {
    const g = mesh.geometry, pa = g.attributes.position, na = g.attributes.normal; if (!pa || !na) return false;
    mesh.updateWorldMatrix(true, false); _nm.getNormalMatrix(mesh.matrixWorld);
    const uv = new Float32Array(pa.count * 2), k = 1 / tile;
    for (let i = 0; i < pa.count; i++) {
      _p.fromBufferAttribute(pa, i).applyMatrix4(mesh.matrixWorld); _n.fromBufferAttribute(na, i).applyMatrix3(_nm);
      const ax = Math.abs(_n.x), ay = Math.abs(_n.y), az = Math.abs(_n.z);
      if (ay >= ax && ay >= az) { uv[i * 2] = _p.x * k; uv[i * 2 + 1] = _p.z * k; }
      else if (ax >= az) { uv[i * 2] = _p.z * k; uv[i * 2 + 1] = _p.y * k; }
      else { uv[i * 2] = _p.x * k; uv[i * 2 + 1] = _p.y * k; }
    }
    g.setAttribute('uv', new T.BufferAttribute(uv, 2)); return true;
  }
  function redress(o, name) {
    for (const r of REDRESS) {
      if (!r[0].test(name)) continue;
      let rec = r[1], mat;
      if (rec === 'ramp_side_concrete') { rec = 'concrete_plaza'; mat = MATS.tinted('concrete_plaza', 0xc9c9c9); } else mat = MATS.get(rec);
      if (!worldUV(o, MATS.tileM(rec))) return false;
      o.material = mat; return true;
    }
    return false;
  }
  function upgradePark(m) {
    const n = m.name || '', has = k => PARK[k].test(n);
    m.envMapIntensity = .35;
    if (has('asphalt')) { detail(m, 'asphalt', 1.1, .94, .25); tint(m, 1.22, 1.14, 1.02); }
    else if (has('sidewalk')) { detail(m, 'paver', 1.2, .9, .3); tint(m, 1.3, 1.2, 1.06); }
    else if (has('concrete')) { detail(m, 'concrete', .9, .9, .3); tint(m, 1.25, 1.15, 1.04); }
    else if (has('brick')) { detail(m, 'brick', 1.0, .88, .3); tint(m, 1.1, 1.0, .95); }
    else if (has('wood')) { detail(m, 'wood', .8, .8, .3); tint(m, 1.15, 1.05, .95); }
    else if (has('metal')) { m.metalness = .55; m.roughness = .55; detail(m, 'plate', .5, .55, 1.0); }
    else if (has('glass')) { m.roughness = .12; m.metalness = .15; m.envMapIntensity = 1.5; }
    else if (has('dirt')) { detail(m, 'dirt', 1.0, .98, .2); tint(m, 1.1, 1.05, 1.0); }
    else if (has('rock')) { rockify(m); detail(m, 'concrete', 1.0, .95, .2); m.emissive.setHex(0); }
    else if (has('paint')) { m.roughness = .55; m.envMapIntensity = .6; detail(m, 'grain', .5, null, .6); }
    else if (has('light')) { m.emissive.setHex(0xffe2a8); m.emissiveMap = m.map; m.emissiveIntensity = 1.1; }
    else if (has('foliage')) { m.roughness = .9; m.envMapIntensity = .3; tint(m, 1.15, 1.2, 1.0); }
    else { m.roughness = Math.min(m.roughness, .85); }
    m.needsUpdate = true;
  }
  /* city materials lose their names in the GLB loader + city.js merge (no mat.name), so they are classified by
     factors (metalness/roughness) at once and by IMAGE CONTENT (average colour, saturation, contrast) when the
     texture has loaded. This keeps working if W10 re-encodes the textures. */
  function imageStats(img) {
    const c = imageStats.c || (imageStats.c = document.createElement('canvas')); c.width = c.height = 16;
    const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16);
    const d = x.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0, l2 = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; const l = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; l2 += l * l; }
    r /= 256; g /= 256; b /= 256; const lum = r * .3 + g * .59 + b * .11, mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    return { r, g, b, lum, sat: mx ? (mx - mn) / mx : 0, std: Math.sqrt(Math.max(0, l2 / 256 - lum * lum)) };
  }
  function upgradeCity(m) {
    const metal0 = m.metalness, rough0 = m.roughness;
    m.envMapIntensity = .35;
    if (metal0 > .3 && rough0 < .7) { /* curtain-wall glass / polished panels: reflect the sky instead of rendering black */
      m.metalness = Math.min(.5, metal0 * .55); m.roughness = Math.max(.14, Math.min(.35, rough0 + .15)); m.envMapIntensity = 1.5; tint(m, .95, 1.0, 1.08);
    } else if (metal0 > .3) { m.metalness = .3; m.roughness = .55; m.envMapIntensity = 1.0; }
    else if (rough0 < .5) { m.roughness = Math.max(.3, rough0 + .1); m.envMapIntensity = .8; }
    else { m.roughness = Math.min(.9, Math.max(.7, rough0 - .08)); tint(m, 1.05, 1.03, 1.0); }
    m.needsUpdate = true;
    if (m.map && metal0 <= .3) whenImage(m.map, img => {
      let s; try { s = imageStats(img); } catch (e) { return; }
      const plain = s.std < 34, grey = s.sat < .13;
      if (plain && grey && s.lum > 55 && s.lum < 118) { m.roughness = .9; detail(m, 'asphalt', .8, .94, .25); tint(m, 1.15, 1.12, 1.05); }
      else if (plain && grey && s.lum >= 118) { m.roughness = .85; detail(m, 'concrete', .55, .9, .3); tint(m, 1.1, 1.06, 1.0); }
      else if (s.g > s.r * 1.06 && s.g > s.b * 1.1 && s.lum < 125) { m.roughness = .95; detail(m, 'grass', .6, .95, .2); }
      else if (s.sat > .22 && s.r > s.g * 1.25 && s.std > 18 && s.std < 60) { detail(m, 'brick', .5, .88, .3); }
      else if (s.std < 60) { detail(m, 'grain', .45, null, .35); }
      m.needsUpdate = true;
    });
  }

  function run(kind) {
    if (typeof sc === 'undefined') return;
    ensureEnvironment();
    let n = 0;
    sc.traverse(o => {
      if (!o.isMesh || !o.material || Array.isArray(o.material) || o.isSkinnedMesh) return;
      const m = o.material; if (done.has(m) || !m.isMeshStandardMaterial) return;
      if (kind === 'park') {
        if (/^MATS\./.test(m.name)) return;
        const mm = /^smart-park_\d+_(.+)$/.exec(o.name || ''); if (!mm) return;
        m.name = mm[1]; const nm = m.name;
        if (window.MATS && redress(o, nm)) { done.add(m); n++; return; }
        if (Object.keys(PARK).some(k => PARK[k].test(nm))) { done.add(m); upgradePark(m); n++; }
      } else if (kind === 'city') {
        if (o.name || !m.map || m.map.flipY !== false || /^MATS\./.test(m.name)) return;
        done.add(m); m.name = m.name || 'city_mat'; upgradeCity(m); n++;
      }
    });
    api.applied = true; api[kind] = n;
    console.log('LOOKDEV', kind, 'materials upgraded:', n, tempEnv ? '(temporary PMREM env)' : '');
  }

  const api = {
    applied: false, look: LOOK, run,
    isTempEnv() { return tempEnv; }, skyCanvas, applyExtra
  };
  GAME.setLook(LOOK);
  /* W4's renderer owns sky/sun/fog now (round 2); applyExtra stays available as a manual fallback only */
  ensureEnvironment();
  /* W10 props kit (merged in main, not in this copy): let props use the shared PBR library. Guarded + try/catch, key names are
     the MATS names; unknown keys are ignored by the kit. Must run before the first PROPS.make. */
  if (window.PROPS && PROPS.kit && PROPS.kit.setMat) {
    try { ['asphalt', 'concrete', 'steel', 'chrome', 'aluminium', 'wood_planks', 'rubber', 'plastic_black', 'plastic_white', 'metal_painted', 'brick', 'grass', 'dirt', 'paver'].forEach(k => PROPS.kit.setMat(k, MATS.get(k))); } catch (e) { console.warn('LOOKDEV props', e); }
  }
  /* scooter paint / metal parts get an environment to reflect (they rendered near-black); W3 owns the models */
  GAME.on('scooter:ready', e => {
    const root = e && e.model; if (!root || !root.traverse) return;
    root.traverse(o => { const m = o.isMesh && o.material; if (m && m.isMeshStandardMaterial && !Array.isArray(m)) m.envMapIntensity = (m.metalness > .3 || m.roughness < .5) ? 1.6 : .9; });
  });
  GAME.on('world:park-ready', () => run('park'));
  GAME.on('world:city-ready', () => run('city'));
  if (window.parkReady) run('park');
  if (window.cityReady) run('city');
  return api;
})();
