/* Rendering core — renderer, scene, camera, sky, lights, shadows, quality tiers, environment lighting.
   OWNER: W4 Graphics & Rendering Developer.
   Contract (docs/STUDIO_PLAN.md): globals rn, sc, cam, sun, hemi, SO + window.RENDER API.
   RENDER = { renderer, scene, camera, sun, hemi, sky,
     quality            effective tier 'low'|'medium'|'high'   (GAME.settings.quality may also be 'auto')
     mode               'auto' | 'low' | 'medium' | 'high'
     tier               the active tier parameter object (pr cap, shadow size/extent/type, anisotropy, fog scale ...)
     envMap             PMREM texture baked from the sky (also sc.environment; baked at init, before world:park-ready); intensity = GAME.look.envIntensity
     setQuality(q)      'auto'|'low'|'medium'|'high' -> applies the tier, emits 'quality' {quality, mode, auto}
     rebakeSky()        re-render the sky cubemap + PMREM (runs on its own when GAME.look sun/fog values change)
     refreshMaterials() re-applies env intensity + anisotropy to materials created since the last pass (runs every ~2 s)
     perf(fps, atFloor) called by loop.js: auto tier adaptation
     info()             {tier, pr, shadow, calls, tris ...} for QA and the FPS overlay }
   Tiers (v2.9 = medium: pixel ratio 1.35, 2048 PCF-soft shadows, no env map):
     low     pr 1.0,  1024 PCF shadows over 28 m, aniso 1, shorter fog, far 420
     medium  pr 1.35, 2048 PCF-soft over 34 m, aniso 2           (cost = v2.9; the env map is a one-off bake)
     high    pr <=2,  4096 PCF-soft over 38 m, aniso 8, vignette */
const rn = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
rn.setPixelRatio(Math.min(devicePixelRatio, 1.35)); rn.outputEncoding = T.sRGBEncoding;
rn.toneMapping = T.ACESFilmicToneMapping; rn.toneMappingExposure = 1.1;
rn.shadowMap.enabled = true; rn.shadowMap.type = T.PCFSoftShadowMap;
document.body.prepend(rn.domElement); rn.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
const sc = new T.Scene, cam = new T.PerspectiveCamera(62, 1, .1, 700);
sc.background = new T.Color(0xcfe0ee);
sc.fog = new T.Fog(0xcfe0ee, 130, 480);
const hemi = new T.HemisphereLight(0xcfe3ff, 0x6b6a5a, 1.05); sc.add(hemi);
const sun = new T.DirectionalLight(0xffe8c4, 2.3); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
{ const sh = sun.shadow.camera; sh.left = sh.bottom = -24; sh.right = sh.top = 24; sh.near = .5; sh.far = 140; sh.updateProjectionMatrix(); }
sun.shadow.bias = -.0005; sun.shadow.normalBias = .03; sc.add(sun, sun.target);
/* sun offset from the player (the shadow camera follows the rider) */
const SO = [44, 46, 26];

(function () {
  'use strict';
  const gl = rn.getContext(), maxAniso = rn.capabilities.getMaxAnisotropy ? rn.capabilities.getMaxAnisotropy() : 1;
  let dbg = ''; try { const e = gl.getExtension('WEBGL_debug_renderer_info'); dbg = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : ''; } catch (_) { }
  const ua = navigator.userAgent || '', mobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  const software = /swiftshader|llvmpipe|software|softpipe|basic render/i.test(dbg);
  const weakGpu = /Mali-?(4|T[67]|G3[12]|G51)|Adreno.{0,6}\b(2|3|4|50|51)\d\d|PowerVR|VideoCore|Vivante|Tegra [234]/i.test(dbg);

  const TIERS = {
    low:    { name: 'low',    pr: 1.0,  shadow: 1024, extent: 20, far: 100, type: T.PCFShadowMap,     aniso: 1, fog: .78, camFar: 420, env: .8,  vignette: 0, lines: 0, grade: 0 },
    medium: { name: 'medium', pr: 1.35, shadow: 2048, extent: 24, far: 140, type: T.PCFSoftShadowMap, aniso: 2, fog: 1,   camFar: 700, env: 1,   vignette: .16, lines: .35, grade: 1 },
    high:   { name: 'high',   pr: 2.0,  shadow: 4096, extent: 28, far: 150, type: T.PCFSoftShadowMap, aniso: 8, fog: 1,   camFar: 700, env: 1,   vignette: .3, lines: .55, grade: 2 }
  };
  const ORDER = ['low', 'medium', 'high'];
  const R = {
    renderer: rn, scene: sc, camera: cam, sun, hemi, sky: null, envMap: null,
    quality: 'medium', mode: 'auto', tier: TIERS.medium, gpu: dbg, software, mobile,
    prCap: 1.35, shadowStep: 0
  };

  /* ================= sky: THREE.Sky + clouds + horizon haze, baked ONCE into a cubemap ================= */
  const cubeRT = new T.WebGLCubeRenderTarget(512, { generateMipmaps: false, minFilter: T.LinearFilter });
cubeRT.texture.encoding = T.sRGBEncoding;     // stored values are display values: background shows them 1:1, PMREM decodes them;
  const cubeCam = new T.CubeCamera(1, 2e6, cubeRT);
  const pmrem = new T.PMREMGenerator(rn); let envRT = null;
  let bakeScene = null, skySh = null, haze = null, cloudMat = null, groundMesh = null, skyBox = null, bakeTimer = 0;

  const hex2 = h => { const c = new T.Color(h); return [Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)]; };
  function cloudTexture(L) {
    const W = 2048, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
    const r = lcg(20261104);
    const amt = L && L.cloudAmount != null ? L.cloudAmount : .55, cc = hex2(L && L.cloudColor != null ? L.cloudColor : 0xffffff), cs = hex2(L && L.cloudShade != null ? L.cloudShade : 0xc5d9ef);
    for (let i = 0, nb = Math.round(20 * amt); i < nb; i++) {                                    // sparse banks: a few soft puffs each, bright tops, bluish-grey bases
      const cx = r() * W, cy = H * (.27 + r() * .16), s = 34 + r() * 50, n = 7 + (r() * 6 | 0);
      for (let j = 0; j < n; j++) {
        const px = cx + (r() - .5) * s * 2.4, py = cy + (r() - .5) * s * .3, rr = s * (.25 + r() * .45);
        const rg = x.createRadialGradient(px, py - rr * .2, 0, px, py, rr);
        rg.addColorStop(0, `rgba(${cc},.8)`); rg.addColorStop(.6, `rgba(${cs},.42)`); rg.addColorStop(1, `rgba(${cs},0)`);
        x.fillStyle = rg; x.beginPath(); x.ellipse(px, py, rr * 1.8, rr * .5, 0, 0, 6.2832); x.fill();
      }
    }
    const t = new T.CanvasTexture(cv); t.encoding = T.sRGBEncoding; t.wrapS = T.RepeatWrapping; return t;
  }
  /* analytic dome: deep blue zenith -> lighter blue -> haze in the bottom ~10 deg that equals GAME.look.fogColor, warm sun glow + disc.
     Values are display (sRGB) values; the cube target is tagged sRGB so the background shows them 1:1. */
  let U = null;
  function buildBakeScene() {
    bakeScene = new T.Scene();
    U = { fog: { value: new T.Color() }, ground: { value: new T.Color() }, sun: { value: new T.Vector3(0, 1, 0) },
      zenith: { value: new T.Color(0x2f6fc0) }, mid: { value: new T.Color(0x5d96d8) }, low: { value: new T.Color(0xa9cbe8) }, warm: { value: new T.Color(0xffc98a) } };
    skyBox = new T.Mesh(new T.SphereGeometry(4000, 48, 24), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: U,
      vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `uniform vec3 fog, ground, sun, zenith, mid, low, warm; varying vec3 vP;
        void main(){
          vec3 d = normalize(vP); float h = d.y;
          vec3 c = mix(low, zenith, pow(clamp(h, 0.0, 1.0), .6));
          float s = max(dot(d, normalize(sun)), 0.0);
          c += warm * (pow(s, 5.0) * .22 + pow(s, 24.0) * .35 + pow(s, 220.0) * .6);          // glow
          c = mix(c, vec3(1.0, .95, .82), smoothstep(.99955, .99985, s));                       // sun disc
          c = mix(c, fog, 1.0 - smoothstep(0.0, .17, h));                                       // horizon haze == fog colour
          c = h < 0.0 ? mix(fog, ground, smoothstep(0.0, .35, -h)) : c;
          gl_FragColor = vec4(c, 1.0);
        }`
    }));
    skyBox.renderOrder = -3; bakeScene.add(skyBox);
    cloudMat = new T.MeshBasicMaterial({ map: cloudTexture(GAME.look), transparent: true, depthWrite: false, side: T.BackSide, fog: false, opacity: .92, toneMapped: false });
    const clouds = new T.Mesh(new T.SphereGeometry(3500, 48, 24), cloudMat); clouds.renderOrder = -2; bakeScene.add(clouds);
  }
  function bakeSky() {
    const L = GAME.look;
    if (!bakeScene) buildBakeScene();
    U.sun.value.set(SO[0], SO[1], SO[2]); U.fog.value.set(L.hazeColor != null ? L.hazeColor : L.fogColor); U.ground.value.set(L.skyGround != null ? L.skyGround : L.hemiGround).lerp(U.fog.value, .5);
    if (L.skyZenith != null) U.zenith.value.set(L.skyZenith); if (L.skyHorizon != null) U.low.value.set(L.skyHorizon);
    if (cloudMat) { const old = cloudMat.map; cloudMat.map = cloudTexture(L); cloudMat.needsUpdate = true; if (old) old.dispose(); }
    /* mountain backdrop (W2: window.BACKDROP.build() -> THREE.Group of vertex-coloured low-poly peaks 1.5-3 km away) is baked into the
       cubemap with distance haze toward the horizon colour, then disposed: zero runtime draw calls on every tier */
    let bd = null;
    try {
      if (window.BACKDROP && typeof BACKDROP.build === 'function') {
        bd = BACKDROP.build();
        const hz = new T.Color(L.fogColor).lerp(new T.Color(0xb9cfe6), .5);
        const mat = new T.ShaderMaterial({
          vertexColors: true, fog: false, toneMapped: false, uniforms: { haze: { value: hz } },
          vertexShader: 'varying vec3 vC; varying vec3 vW; void main(){ vC = color; vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
          fragmentShader: 'uniform vec3 haze; varying vec3 vC; varying vec3 vW; void main(){ float d = length(vW.xz); float a = .22 + .5*smoothstep(1200., 3600., d); a = mix(a, 1., 1.-smoothstep(0., 260., vW.y)); a = mix(a, .94, 1.-smoothstep(0., 120., vW.y)); gl_FragColor = vec4(mix(vC, haze, clamp(a,0.,1.)), 1.); }'
        });
        bd.traverse(o => { if (o.isMesh) { o.material = mat; o.renderOrder = -1; o.frustumCulled = false; } });
        bakeScene.add(bd);
      }
    } catch (e) { console.warn('[render] backdrop', e); bd = null; }
    cubeCam.position.set(0, 0, 0); cubeCam.update(rn, bakeScene);
    if (bd) { bakeScene.remove(bd); bd.traverse(o => { if (o.isMesh) { o.geometry.dispose(); } }); }
    sc.background = cubeRT.texture;
    if (envRT) envRT.dispose();
    envRT = pmrem.fromCubemap(cubeRT.texture); R.envMap = envRT.texture; sc.environment = R.envMap;
    R.skyBaked = (R.skyBaked || 0) + 1;
    refreshMaterials(true);
  }
  function scheduleBake() { clearTimeout(bakeTimer); bakeTimer = setTimeout(() => { try { bakeSky(); } catch (e) { console.warn('[render] sky bake', e); } }, 350); }

  /* ================= materials: env intensity + anisotropy (new materials are picked up every ~2 s) ================= */
  const seen = new WeakMap();           // material -> {base: envMapIntensity the module asked for}
  function refreshMaterials(force) {
    const gain = (GAME.look.envIntensity == null ? 1 : GAME.look.envIntensity) * R.tier.env * ENV_GAIN, an = Math.min(maxAniso, R.tier.aniso);
    sc.traverse(o => {
      const m = o.material; if (!m) return;
      if (Array.isArray(m)) m.forEach(x => fixMat(x, gain, an, force)); else fixMat(m, gain, an, force);
    });
  }
  var SKY_EXPOSURE = .3, ENV_GAIN = .55;                 // hemi + sun already light the scene; the env map adds reflections, not a second ambient
  function fixMat(m, gain, an, force) {
    let rec = seen.get(m);
    if (!rec) { rec = { base: m.envMapIntensity == null ? 1 : m.envMapIntensity, an: 0, gain: -1 }; seen.set(m, rec); }
    if (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial) {
      const g2 = R.tier.name === 'low' && m.metalness < .12 && m.roughness > .5 ? 0 : gain;   // low tier: matte materials get no env light
      if (force || rec.gain !== g2) { m.envMapIntensity = rec.base * g2; rec.gain = g2; }
      /* cost control: matte materials do not sample the env map at all (no extra shader work vs v2.9);
         only glossy / metallic ones get it. On the high tier sc.environment lights everything. */
      if (rec.own === undefined) rec.own = m.envMap && m.envMap !== R.envMap ? m.envMap : null;
      if (!rec.own) {
        const want = null;
        if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
      }
    }
    if (rec.an !== an) {
      rec.an = an;
      for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) { const t = m[k]; if (t && t.image && t.anisotropy !== an) { t.anisotropy = an; t.needsUpdate = true; } }
    }
  }
  let matT = 0;

  /* ================= GAME.look ================= */
  let lastLookKey = '';
  function sunDir(L) {                         // sunElevation / sunAzimuth (deg): SO = 66 * (cosE sinA, sinE, cosE cosA)
    if (L.sunElevation == null) return;
    const e = L.sunElevation * Math.PI / 180, a = (L.sunAzimuth || 0) * Math.PI / 180, k = 66;
    SO[0] = k * Math.cos(e) * Math.sin(a); SO[1] = k * Math.sin(e); SO[2] = k * Math.cos(e) * Math.cos(a);
    setSunBasis();
  }
  function applyLook(L) {
    rn.toneMappingExposure = L.exposure;
    sun.color.setHex(L.sunColor); sun.intensity = L.sunIntensity;
    hemi.color.setHex(L.hemiSky); hemi.groundColor.setHex(L.hemiGround); hemi.intensity = L.hemiIntensity;
    sc.fog.color.setHex(L.hazeColor != null ? L.hazeColor : L.fogColor);
    sc.fog.near = (L.hazeNear != null ? L.hazeNear : L.fogNear) * R.tier.fog; sc.fog.far = (L.hazeFar != null ? L.hazeFar : L.fogFar) * R.tier.fog;
    sunDir(L);
    const key = [L.fogColor, L.hazeColor, L.hemiGround, L.skyZenith, L.skyHorizon, L.skyGround, L.cloudAmount, L.cloudColor, L.cloudShade, L.sunElevation, L.sunAzimuth].join('|');
    if (key !== lastLookKey) { lastLookKey = key; if (bakeScene) scheduleBake(); }
    applyGrade(L);
    if (R.envMap) refreshMaterials(false);
  }

  /* ================= quality tiers ================= */
    function applyTier(name, silent) {
    const t = TIERS[name], prev = R.tier; R.tier = t; R.quality = name;
    R.prCap = Math.min(devicePixelRatio || 1, t.pr);
    /* shadows */
    const sh = sun.shadow, c = sh.camera;
    if (sh.mapSize.x !== t.shadow) { sh.mapSize.set(t.shadow, t.shadow); if (sh.map) { sh.map.dispose(); sh.map = null; } }
    c.left = c.bottom = -t.extent; c.right = c.top = t.extent; c.far = t.far; c.updateProjectionMatrix();
    if (rn.shadowMap.type !== t.type) { rn.shadowMap.type = t.type; sc.traverse(o => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.needsUpdate = true); }); }
    cam.far = t.camFar; cam.updateProjectionMatrix();
    sc.fog.near = GAME.look.fogNear * t.fog; sc.fog.far = GAME.look.fogFar * t.fog;
    applyPost(t);
    if (R.envMap) { sc.environment = R.envMap; refreshMaterials(true); }
    if (!silent && prev !== t) GAME.emit('quality', { quality: name, mode: R.mode, auto: R.mode === 'auto', pixelRatio: R.prCap, shadow: t.shadow });
  }

  /* ================= cheap post (CSS layers above the canvas, composited by the browser; each gated by the tier) =================
     vignette, speed streaks along the lower screen edge (radial, flicker via steps animation), +10% saturation on high */
  let vigEl = null, lineEl = null, lineOp = -1;
  function applyPost(t) {
    if (!vigEl) {
      const st = document.createElement('style');
      st.textContent = '@keyframes esp-sl{0%{transform:scaleX(1)}50%{transform:scaleX(-1)}100%{transform:scaleX(1)}}';
      document.head.appendChild(st);
      vigEl = document.createElement('div'); vigEl.style.cssText = 'position:fixed;inset:0;pointer-events:none';
      lineEl = document.createElement('div');
      lineEl.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:46%;pointer-events:none;opacity:0;' +
        'background:repeating-conic-gradient(from 0deg at 50% -30%,rgba(255,255,255,.34) 0 .5deg,rgba(255,255,255,0) .5deg 3.1deg);' +
        '-webkit-mask-image:linear-gradient(to bottom,transparent,#000 85%);mask-image:linear-gradient(to bottom,transparent,#000 85%);' +
        'animation:esp-sl .16s steps(1) infinite';
      rn.domElement.after(vigEl); vigEl.after(lineEl);
    }
    vigEl.style.display = t.vignette ? 'block' : 'none';
    vigEl.style.background = 'radial-gradient(ellipse at 50% 46%,rgba(0,0,0,0) 58%,rgba(8,12,24,' + t.vignette + ') 100%)';
    lineEl.style.display = t.lines ? 'block' : 'none'; lineOp = -1;
    applyGrade(GAME.look);
  }
  /* colour grade: zero extra passes. The grade is compiled INTO three's ACES tone mapping (ShaderChunk.tonemapping_pars_fragment):
     after the curve  contrast -> saturation -> warmth split-tone -> shadowTint  (docs/art/LOOK.md). Constants are baked from GAME.look;
     a change (rare) bumps the program cache key and recompiles materials once. low tier = plain ACES. */
  const CHUNK0 = T.ShaderChunk.tonemapping_pars_fragment; let gradeKey = '';
  /* keep three's own key (onBeforeCompile source) and append the grade, so patched materials never share a program;
     materials with their own instance key read R.gradeKey (scooter uber) */
  const CK0 = T.Material.prototype.customProgramCacheKey;
  T.Material.prototype.customProgramCacheKey = function () { return CK0.call(this) + '|g' + gradeKey; };
  const f3 = n => (+n).toFixed(4);
  function applyGrade(L) {
    const t = R.tier, sat = L.saturation == null ? 1 : L.saturation, con = L.contrast == null ? 1 : L.contrast, wm = L.warmth == null ? 0 : L.warmth;
    const st = L.shadowTint != null ? new T.Color(L.shadowTint) : null;
    let key = '';
    if (t.grade && (sat !== 1 || con !== 1 || wm !== 0 || st)) key = [f3(sat), f3(con), f3(wm), st ? st.getHex() : 0].join('|');
    if (key === gradeKey) return;
    gradeKey = key; R.gradeKey = key;
    if (!key) T.ShaderChunk.tonemapping_pars_fragment = CHUNK0;
    else {
      let g = '\tfloat l0 = dot(color, vec3(.2126,.7152,.0722));\n\tcolor = (color - .5) * ' + f3(con) + ' + .5;\n\tfloat l = dot(color, vec3(.2126,.7152,.0722));\n\tcolor = mix(vec3(l), color, ' + f3(sat) + ');\n' +
        '\tl = clamp(l, 0., 1.);\n\tcolor += ' + f3(wm) + ' * vec3(.045,.012,-.045) * l * l + ' + f3(wm) + ' * vec3(-.02,0.,.035) * (1.-l) * (1.-l);\n';
      if (st) { const m = Math.max(st.r, st.g, st.b) || 1; g += '\tcolor *= mix(vec3(1.), vec3(' + f3(st.r / m) + ',' + f3(st.g / m) + ',' + f3(st.b / m) + '), .3 * (1.-l) * (1.-l));\n'; }
      g += '\treturn saturate(color);\n}\nvec3 CustomToneMapping';
      T.ShaderChunk.tonemapping_pars_fragment = CHUNK0.replace('vec3 ACESFilmicToneMapping( vec3 color ) {', 'vec3 ACESFilmicToneMapping_( vec3 color ) {')
        .replace('\treturn saturate( color );\n}\nvec3 CustomToneMapping', '\treturn saturate( color );\n}\nvec3 ACESFilmicToneMapping( vec3 color ) {\n\tcolor = ACESFilmicToneMapping_( color );\n' + g);
      if (T.ShaderChunk.tonemapping_pars_fragment === CHUNK0) console.warn('[render] grade patch did not apply');
    }
    sc.traverse(o => { const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(x => x.needsUpdate = true); });
  }
  R.postUpdate = function (v) {
    if (!R.tier.lines) return;
    const o = Math.round(Math.max(0, Math.min(1, (v - 13) / 14)) * R.tier.lines * 20) / 20;
    if (o !== lineOp) { lineOp = o; lineEl.style.opacity = o; }
  };
  function initialAuto() {
    if (software) return 'medium';                                      // headless / emulator: fixed, judged on quality not speed
    const cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
    if (weakGpu || cores <= 4 || mem <= 2) return 'low';
    return mobile ? 'medium' : 'high';
  }
  R.setQuality = function (q) {
    if (q !== 'auto' && !TIERS[q]) q = 'auto';
    R.mode = q; autoLock = q !== 'auto'; autoMoves = 0; okT = 0; badT = 0;
    applyTier(q === 'auto' ? initialAuto() : q);
  };
  /* auto adaptation: loop.js reports smoothed fps every 2.5 s plus whether dynamic resolution is already at its floor */
  let autoLock = true, autoMoves = 0, okT = 0, badT = 0, cool = 0;
  R.perf = function (fps, atFloor, dt) {
    if (R.mode !== 'auto' || software || autoMoves >= 4) return;
    cool -= dt; if (cool > 0) return;
    if (fps < 30 && atFloor) { badT += dt; okT = 0; } else if (fps > 56) { okT += dt; badT = 0; } else { badT = Math.max(0, badT - dt); okT = Math.max(0, okT - dt); }
    const i = ORDER.indexOf(R.quality);
    if (badT > 6 && i > 0) { autoMoves++; badT = 0; cool = 20; applyTier(ORDER[i - 1]); }
    else if (okT > 25 && i < 2 && !mobile) { autoMoves++; okT = 0; cool = 30; applyTier(ORDER[i + 1]); }
  };
  R.info = function () {
    const i = rn.info.render;
    return { quality: R.quality, mode: R.mode, pixelRatio: rn.getPixelRatio(), prCap: R.prCap, shadowMap: sun.shadow.mapSize.x, shadowType: rn.shadowMap.type, shadowExtent: R.tier.extent,
      aniso: R.tier.aniso, calls: i.calls, triangles: i.triangles, env: !!R.envMap, gpu: dbg, software };
  };
  R.rebakeSky = bakeSky; R.refreshMaterials = refreshMaterials; R.bakeScene = () => bakeScene;

  /* ================= shadows: texel-snapped follow, sun + sky follow the rider ================= */
  const _dir = new T.Vector3(), upv = new T.Vector3(), _rt = new T.Vector3(); let RX = 1, RZ = 0;
  function setSunBasis() {
    _dir.set(SO[0], SO[1], SO[2]).normalize();
    const rl = Math.hypot(_dir.z, _dir.x) || 1; RX = _dir.z / rl; RZ = -_dir.x / rl;                         // light-space right (horizontal)
    upv.crossVectors(_dir, _rt.set(RX, 0, RZ)).normalize();                                                  // light-space up
  }
  setSunBasis();
  let snapX = 0, snapY = 0, snapZ = 0;
  function followShadow() {
    if (typeof S === 'undefined') return;
    const ts = 2 * R.tier.extent / sun.shadow.mapSize.x;
    /* project the rider onto the light's right/up/forward axes, snap right+up to whole texels, rebuild */
    const pr = S.x * RX + S.z * RZ, pu = S.x * upv.x + S.y * upv.y + S.z * upv.z, pf = S.x * _dir.x + S.y * _dir.y + S.z * _dir.z;
    const sr = Math.round(pr / ts) * ts, su = Math.round(pu / ts) * ts;
    snapX = RX * sr + upv.x * su + _dir.x * pf; snapY = upv.y * su + _dir.y * pf; snapZ = RZ * sr + upv.z * su + _dir.z * pf;
    sun.target.position.set(snapX, snapY, snapZ);
    sun.position.set(snapX + SO[0], snapY + SO[1], snapZ + SO[2]);
    sun.target.updateMatrixWorld();
  }

  R.lookSun = R.lookSky = R.lookHaze = R.lookGrade = true;       // W4 applies these look keys itself (lookdev fallbacks stand down)
  R.render = function () { rn.render(sc, cam); };
  window.QA_RENDERER = rn; window.RENDER = R;
  GAME.hook('frame', (dt) => {
    followShadow();
    if (typeof S !== 'undefined') R.postUpdate(S.v || 0);
    matT += dt; if (matT > 2) { matT = 0; if (R.envMap) refreshMaterials(false); }
  }, 90);
  GAME.on('look', applyLook);
  GAME.on('world:backdrop', scheduleBake);                // W2's mountain ring arrived after the first bake: re-bake once
  GAME.on('settings', e => { if (e && e.key === 'quality') R.setQuality(e.value); });
  GAME.on('world:park-ready', () => R.envMap && refreshMaterials(false)); GAME.on('world:city-ready', () => R.envMap && refreshMaterials(false)); GAME.on('world:changed', () => R.envMap && refreshMaterials(false));

  /* boot: tier first (shadow/pr), then look, then the sky bake */
  const urlQ = (location.search.match(/[?&]q=(low|medium|high|auto)/) || [])[1];
  R.mode = urlQ || GAME.settings.quality || 'auto';
  applyTier(R.mode === 'auto' ? initialAuto() : TIERS[R.mode] ? R.mode : 'medium', true);
  autoLock = R.mode !== 'auto';
  applyLook(GAME.look);
  try { bakeSky(); } catch (e) {
    console.warn('[render] sky bake failed, flat background', e);
    sc.background = new T.Color(GAME.look.fogColor);
  }
  rn.setPixelRatio(R.prCap);
})();
