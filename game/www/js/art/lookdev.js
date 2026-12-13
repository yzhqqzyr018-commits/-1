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
  const LOOK = {
    exposure: 1.06,
    sunColor: 0xffd3a0, sunIntensity: 3.5,
    hemiSky: 0x9fc0f2, hemiGround: 0x84694e, hemiIntensity: .4,
    fogColor: 0xdbe0e4, fogNear: 150, fogFar: 500,
    envIntensity: 1.0
  };

  /* ---------- temporary environment (only when W4 has not provided sc.environment) ---------- */
  let tempEnv = false;
  function ensureEnvironment() {
    if (typeof sc === 'undefined' || typeof rn === 'undefined') return;
    if (sc.environment) return;
    try {
      const s = new T.Scene(), g = new T.SphereGeometry(10, 24, 16), pos = g.attributes.position, col = new Float32Array(pos.count * 3), c = new T.Color();
      const top = new T.Color(0x3f78c8), mid = new T.Color(0xb6d3ee), hor = new T.Color(0xf3e6cc), gnd = new T.Color(0x6f6858);
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) / 10;
        if (y > .25) c.copy(mid).lerp(top, Math.min(1, (y - .25) / .75)); else if (y > -.05) c.copy(hor).lerp(mid, (y + .05) / .3); else c.copy(hor).lerp(gnd, Math.min(1, -y * 3));
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
      g.setAttribute('color', new T.BufferAttribute(col, 3));
      s.add(new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      const d = new T.Vector3(44, 46, 26).normalize().multiplyScalar(9), sunM = new T.MeshBasicMaterial({ color: new T.Color(14, 10, 6) });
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
  function tint(m, r, g, b) { m.color.setRGB(r, g, b); }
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
        const mm = /^smart-park_\d+_(.+)$/.exec(o.name || ''); if (!mm) return;
        m.name = mm[1]; const nm = m.name;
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
    isTempEnv() { return tempEnv; }
  };
  GAME.setLook(LOOK);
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
