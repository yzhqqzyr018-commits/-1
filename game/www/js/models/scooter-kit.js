/* Scooter kit: shared look-dev + geometry toolkit for every scooter model (W3 3D Model Artist).
   OWNER: W3.  Loaded before scooter.js / scooter-designs.js.

   ONE material for all procedural scooters ("uber" MeshStandardMaterial, patched in onBeforeCompile):
     per-vertex  color   (albedo, linear)      pbr  = (roughness, metalness, emissive/8)  [Uint8 normalized]
                 sel     (weights of the 3 tiling detail channels R grip-tape grit · G carbon twill · B brushed/rubber)
                 uv      (into the 512² decal atlas: white block, LCD screens, LED grills, name badges)
                 duv     (tiling detail coordinates, metres / tile size)
     maps        map = decal atlas (sRGB), detailMap = 256² tiling detail (linear), envMap = studio cube (sRGB)
   All textures are generated on canvas at start-up (no asset files) and are plain textures, so the same
   material also renders in the garage preview's separate WebGLRenderer.
   => a whole scooter costs one draw call per moving part (deck, steer, bar, fork, suspF, wheelF, wheelR, suspR).

   Geometry helpers build y-up, metre-sized BufferGeometries; Part collects (geometry, swatch, transform)
   items and merges them into one indexed geometry with the attributes above.
   Swatch = {c: 0xRRGGBB (sRGB), r: roughness, m: metalness, e: emissive strength (0..2 typical),
             d: 'grip'|'carbon'|'brush'|null (detail channel), ds: tile size m, uv: atlas region, paint: 1|2} */
window.SKIT = (function () {
  'use strict';
  const TAU = Math.PI * 2;
  const V2 = (x, y) => new T.Vector2(x, y);
  const tmpC = new T.Color();

  /* ------------------------------------------------------------------ textures */
  /* studio/outdoor environment cube: sky gradient, warm ground, sun glint and two soft boxes for crisp
     highlights on paint and chrome. Generated analytically per face pixel (cube faces in GL convention). */
  function makeEnv(size = 96) {
    const sun = new T.Vector3(44, 46, 26).normalize();
    const boxes = [[new T.Vector3(-.55, .45, .7).normalize(), .22, 1.0], [new T.Vector3(.8, .25, -.55).normalize(), .18, .85], [new T.Vector3(.15, .9, .4).normalize(), .3, .55]];
    const d = new T.Vector3();
    function env(x, y, z, out) {
      let r, g, b;
      if (y >= 0) { const t = Math.pow(y, .55); r = .93 + (.30 - .93) * t; g = .95 + (.52 - .95) * t; b = .98 + (.86 - .98) * t; }
      else { const t = Math.min(1, -y * 3.5); r = .62 + (.30 - .62) * t; g = .60 + (.29 - .60) * t; b = .56 + (.27 - .56) * t; }
      d.set(x, y, z);
      for (const bx of boxes) { const c = d.dot(bx[0]); if (c > 1 - bx[1] * .25) { const k = Math.min(1, (c - (1 - bx[1] * .25)) / (bx[1] * .08)) * bx[2]; r += (1.25 - r) * k; g += (1.24 - g) * k; b += (1.2 - b) * k; } }
      const s = d.dot(sun); if (s > .985) { const k = Math.min(1, (s - .985) / .01); r += 2 * k; g += 1.9 * k; b += 1.6 * k; }
      out[0] = Math.min(1, r); out[1] = Math.min(1, g); out[2] = Math.min(1, b);
    }
    const faces = [], px = [0, 0, 0];
    for (let f = 0; f < 6; f++) {
      const cv = document.createElement('canvas'); cv.width = cv.height = size; const cx = cv.getContext('2d'), im = cx.createImageData(size, size), p = im.data;
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
        const sc = (i + .5) / size * 2 - 1, tc = (j + .5) / size * 2 - 1; let x, y, z;
        if (f === 0) { x = 1; y = -tc; z = -sc; } else if (f === 1) { x = -1; y = -tc; z = sc; } else if (f === 2) { x = sc; y = 1; z = tc; }
        else if (f === 3) { x = sc; y = -1; z = -tc; } else if (f === 4) { x = sc; y = -tc; z = 1; } else { x = -sc; y = -tc; z = -1; }
        const l = Math.hypot(x, y, z); env(-x / l, y / l, z / l, px); /* three flips X for CubeTexture lookups */
        const o = (j * size + i) * 4; p[o] = px[0] * 255; p[o + 1] = px[1] * 255; p[o + 2] = px[2] * 255; p[o + 3] = 255;
      }
      cx.putImageData(im, 0, 0); faces.push(cv);
    }
    const t = new T.CubeTexture(faces); t.encoding = T.sRGBEncoding; t.needsUpdate = true; t.name = 'W3.scooterEnv';
    return t;
  }

  /* tiling detail texture: R = grip-tape grit, G = 2x2 twill carbon weave (8x8 tows), B = brushed/rubber micro-noise */
  function makeDetail(N = 256) {
    const cv = document.createElement('canvas'); cv.width = cv.height = N; const cx = cv.getContext('2d'), im = cx.createImageData(N, N), p = im.data;
    const rnd = lcg(90210), grit = new Float32Array(N * N), brush = new Float32Array(N);
    for (let i = 0; i < N * N; i++) grit[i] = .62 + rnd() * .16;
    for (let k = 0; k < 2600; k++) { const x = rnd() * N | 0, y = rnd() * N | 0, v = rnd() < .5 ? 1 : .42; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) grit[((y + b) % N) * N + (x + a) % N] = v; }
    for (let i = 0; i < N; i++) brush[i] = .86 + rnd() * .14;
    const tow = N / 8;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const tx = Math.floor(x / tow), ty = Math.floor(y / tow), fx = (x % tow) / tow, fy = (y % tow) / tow;
      const warp = ((tx + ty) >> 1 & 1) === 0; /* 2x2 twill: diagonal steps */
      const f = warp ? fx : fy, across = warp ? fy : fx;
      const w = .38 + .62 * Math.pow(Math.sin(f * Math.PI), .7) * (.72 + .28 * Math.cos((across - .5) * Math.PI * 2) * .5 + .14);
      const o = (y * N + x) * 4;
      p[o] = grit[y * N + x] * 255;
      p[o + 1] = Math.min(1, w * (warp ? 1 : .82)) * 255;
      p[o + 2] = (brush[y] * .7 + .3 * (.9 + rnd() * .1)) * 255;
      p[o + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; t.encoding = T.LinearEncoding; t.name = 'W3.scooterDetail';
    return t;
  }

  /* 512² decal atlas (canvas, flipY): white block, LCD screens, LED grills, tail-light pattern, name badges */
  const ATLAS_N = 512, REG = {
    white: [0, 0, 128, 128], lcd: [128, 0, 256, 128], led: [384, 0, 128, 128],
    badge_blaze: [0, 128, 256, 64], badge_volt: [256, 128, 256, 64], badge_atlas: [0, 192, 256, 64], badge_phantom: [256, 192, 256, 64],
    tail: [0, 256, 128, 64], dial: [128, 256, 128, 128], lcd2: [256, 256, 256, 128], ledring: [0, 320, 128, 64], vent: [0, 384, 128, 128]
  };
  function makeAtlas() {
    const N = ATLAS_N, cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, N, N);
    const font = (w, s) => w + ' ' + s + 'px "Rubik","Heebo",Arial,sans-serif';
    /* LCD (speed screen): dark glass, glowing digits, battery + mode */
    (function (X, Y, W, H) {
      const g = x.createLinearGradient(X, Y, X, Y + H); g.addColorStop(0, '#0b1420'); g.addColorStop(1, '#04070c'); x.fillStyle = g; x.fillRect(X, Y, W, H);
      x.fillStyle = '#7ff7ff'; x.font = font('bold italic', 70); x.textBaseline = 'alphabetic'; x.fillText('27', X + 26, Y + 92);
      x.font = font('bold', 20); x.fillText('km/h', X + 118, Y + 90);
      for (let i = 0; i < 5; i++) { x.fillStyle = i < 4 ? '#8dff6a' : '#24402a'; x.fillRect(X + 170 + i * 15, Y + 22, 11, 30); }
      x.strokeStyle = '#7ff7ff'; x.lineWidth = 2; x.strokeRect(X + 166, Y + 18, 79, 38);
      x.fillStyle = '#ffd34d'; x.font = font('bold', 22); x.fillText('S', X + 196, Y + 98);
      x.fillStyle = '#3f6d8a'; x.fillRect(X + 18, Y + 106, W - 36, 4);
    })(...REG.lcd);
    /* LCD 2 (wide commuter dash): gauge arc + digits */
    (function (X, Y, W, H) {
      x.fillStyle = '#060a10'; x.fillRect(X, Y, W, H);
      x.strokeStyle = '#2b3d52'; x.lineWidth = 10; x.beginPath(); x.arc(X + 70, Y + 78, 46, Math.PI * .8, Math.PI * 2.2); x.stroke();
      x.strokeStyle = '#43e8ff'; x.beginPath(); x.arc(X + 70, Y + 78, 46, Math.PI * .8, Math.PI * 1.65); x.stroke();
      x.fillStyle = '#e8fbff'; x.font = font('bold', 40); x.fillText('18', X + 47, Y + 92);
      x.fillStyle = '#43e8ff'; x.font = font('bold', 26); x.fillText('ECO', X + 140, Y + 56);
      for (let i = 0; i < 6; i++) { x.fillStyle = i < 5 ? '#43e8ff' : '#1d2e3d'; x.fillRect(X + 140 + i * 17, Y + 74, 12, 22); }
      x.fillStyle = '#8aa'; x.font = font('', 14); x.fillText('12.4 km  ODO 318', X + 140, Y + 116);
    })(...REG.lcd2);
    /* round dial (off-road dash) */
    (function (X, Y, W, H) {
      x.fillStyle = '#05070a'; x.fillRect(X, Y, W, H); const cx = X + W / 2, cy = Y + H / 2;
      x.strokeStyle = '#ff8a1c'; x.lineWidth = 6; x.beginPath(); x.arc(cx, cy, 52, Math.PI * .75, Math.PI * 2.25); x.stroke();
      for (let i = 0; i <= 10; i++) { const a = Math.PI * .75 + i / 10 * Math.PI * 1.5; x.strokeStyle = '#e8e8e8'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40); x.lineTo(cx + Math.cos(a) * 48, cy + Math.sin(a) * 48); x.stroke(); }
      x.strokeStyle = '#ff3b1c'; x.lineWidth = 4; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(Math.PI * 1.6) * 44, cy + Math.sin(Math.PI * 1.6) * 44); x.stroke();
      x.fillStyle = '#fff'; x.font = font('bold', 24); x.textAlign = 'center'; x.fillText('42', cx, cy + 34); x.textAlign = 'left';
    })(...REG.dial);
    /* LED headlight grill: rings of emitters on a dark reflector */
    (function (X, Y, W, H) {
      const cx = X + W / 2, cy = Y + H / 2, g = x.createRadialGradient(cx, cy, 4, cx, cy, W / 2); g.addColorStop(0, '#fff'); g.addColorStop(.55, '#b9c4cc'); g.addColorStop(1, '#5d6670'); x.fillStyle = g; x.fillRect(X, Y, W, H);
      x.fillStyle = '#fff'; for (const [r, n] of [[0, 1], [22, 6], [42, 12]]) for (let i = 0; i < n; i++) { const a = i / n * TAU; x.beginPath(); x.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 9, 0, TAU); x.fill(); }
    })(...REG.led);
    /* LED ring (wheel/rim light): bright band */
    (function (X, Y, W, H) { const g = x.createLinearGradient(X, Y, X, Y + H); g.addColorStop(0, '#222'); g.addColorStop(.35, '#fff'); g.addColorStop(.65, '#fff'); g.addColorStop(1, '#222'); x.fillStyle = g; x.fillRect(X, Y, W, H); })(...REG.ledring);
    /* tail light: horizontal LED segments */
    (function (X, Y, W, H) { x.fillStyle = '#330000'; x.fillRect(X, Y, W, H); x.fillStyle = '#fff'; for (let i = 0; i < 6; i++) x.fillRect(X + 6 + i * 20, Y + 14, 14, H - 28); })(...REG.tail);
    /* vent / mesh grille */
    (function (X, Y, W, H) { x.fillStyle = '#9a9a9a'; x.fillRect(X, Y, W, H); x.fillStyle = '#1a1a1a'; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.beginPath(); x.arc(X + 8 + i * 16 + (j & 1) * 8, Y + 8 + j * 16, 5, 0, TAU); x.fill(); } })(...REG.vent);
    /* name badges (fictional brands) */
    const badge = (r, bg, fg, txt, stripe) => {
      const [X, Y, W, H] = r; const g = x.createLinearGradient(X, Y, X, Y + H); g.addColorStop(0, bg[0]); g.addColorStop(1, bg[1]); x.fillStyle = g; x.fillRect(X, Y, W, H);
      if (stripe) { x.fillStyle = stripe; x.beginPath(); x.moveTo(X + W - 70, Y); x.lineTo(X + W - 40, Y); x.lineTo(X + W - 70, Y + H); x.lineTo(X + W - 100, Y + H); x.fill(); x.beginPath(); x.moveTo(X + W - 34, Y); x.lineTo(X + W - 20, Y); x.lineTo(X + W - 50, Y + H); x.lineTo(X + W - 64, Y + H); x.fill(); }
      x.fillStyle = fg; x.font = font('900 italic', 40); x.textBaseline = 'middle'; x.fillText(txt, X + 16, Y + H / 2 + 2); x.textBaseline = 'alphabetic';
    };
    badge(REG.badge_blaze, ['#1a1a1d', '#050506'], '#ff3d22', 'BLAZE X', '#ff3d22');
    badge(REG.badge_volt, ['#f4f7f7', '#dfe6e6'], '#0e9e93', 'VOLT', '#0e9e93');
    badge(REG.badge_atlas, ['#262a1c', '#13150e'], '#ff8a1c', 'ATLAS', '#ff8a1c');
    badge(REG.badge_phantom, ['#08090c', '#020203'], '#46f0ff', 'PHANTOM', null);
    const t = new T.CanvasTexture(cv); t.encoding = T.sRGBEncoding; t.anisotropy = 4; t.name = 'W3.scooterAtlas';
    return t;
  }
  function region(name) {
    const r = REG[name] || REG.white, N = ATLAS_N;
    return [r[0] / N, 1 - (r[1] + r[3]) / N, (r[0] + r[2]) / N, 1 - r[1] / N]; /* u0 v0 u1 v1 (flipY) */
  }

  /* ------------------------------------------------------------------ uber material */
  let env = null, atlas = null, detail = null, uber = null;
  function textures() { if (!env) { env = makeEnv(); atlas = makeAtlas(); detail = makeDetail(); } return { env, atlas, detail }; }
  function material() {
    if (uber) return uber;
    const tx = textures();
    uber = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, map: tx.atlas, vertexColors: true, envMap: tx.env, envMapIntensity: 1.15 });
    uber.name = 'W3.scooterUber';
    uber.onBeforeCompile = sh => {
      sh.uniforms.detailMap = { value: tx.detail };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 pbr;\nattribute vec3 sel;\nattribute vec2 duv;\nvarying vec3 vPbr;\nvarying vec3 vSel;\nvarying vec2 vDuv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPbr = pbr; vSel = sel; vDuv = duv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D detailMap;\nvarying vec3 vPbr;\nvarying vec3 vSel;\nvarying vec2 vDuv;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n{ float sw = vSel.x + vSel.y + vSel.z; if (sw > 0.003) { vec3 dt = texture2D(detailMap, vDuv).rgb; diffuseColor.rgb *= mix(1.0, dot(dt, vSel) / sw, min(sw, 1.0)); } }')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.04, roughness * vPbr.x);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * vPbr.y;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (vPbr.z * 8.0);');
    };
    uber.customProgramCacheKey = () => 'w03-uber-1|g' + ((window.RENDER && RENDER.gradeKey) || '');
    return uber;
  }

  /* ------------------------------------------------------------------ swatches */
  const SW = (c, r = .5, m = 0, o = {}) => Object.assign({ c, r, m, e: 0 }, o);
  const COMMON = {
    rubber: SW(0x232325, .92, 0, { d: 'brush', ds: .05 }),
    tire: SW(0x2a2a2e, .86, 0, { d: 'brush', ds: .04 }),
    plastic: SW(0x3a3e45, .55, 0),
    plasticMatte: SW(0x35383d, .78, 0),
    gloss: SW(0x20232a, .22, .1),
    alu: SW(0xc4c8cd, .32, .95, { d: 'brush', ds: .12 }),
    aluDark: SW(0x6c727a, .38, .9, { d: 'brush', ds: .12 }),
    chrome: SW(0xf0f2f5, .08, 1),
    steel: SW(0x8d9298, .3, .95),
    disc: SW(0xb5b9be, .28, .95, { d: 'brush', ds: .03 }),
    grip: SW(0x3c3f43, .95, 0, { d: 'grip', ds: .09 }),
    carbon: SW(0x3b3e46, .24, .25, { d: 'carbon', ds: .045 }),
    head: SW(0xfff7e8, .15, 0, { e: 2.2, uv: 'led' }),
    lens: SW(0xfff4dd, .1, 0, { e: 1.6 }),
    tail: SW(0xff2a1a, .25, 0, { e: 1.4 }),
    tailLed: SW(0xff3020, .25, 0, { e: 1.6, uv: 'tail' }),
    amber: SW(0xff9a1c, .3, 0, { e: .9 }),
    reflector: SW(0xff5a14, .2, .2, { e: .25 }),
    lcd: SW(0xffffff, .12, 0, { e: .9, uv: 'lcd' }),
    lcd2: SW(0xffffff, .12, 0, { e: .9, uv: 'lcd2' }),
    dial: SW(0xffffff, .12, 0, { e: .8, uv: 'dial' })
  };

  /* ------------------------------------------------------------------ geometry helpers (y up, metres) */
  function rrShape(w, h, r) {
    const s = new T.Shape(), x = w / 2, y = h / 2; r = Math.max(.0005, Math.min(r, x - .0005, y - .0005));
    s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.quadraticCurveTo(x, -y, x, -y + r); s.lineTo(x, y - r); s.quadraticCurveTo(x, y, x - r, y);
    s.lineTo(-x + r, y); s.quadraticCurveTo(-x, y, -x, y - r); s.lineTo(-x, -y + r); s.quadraticCurveTo(-x, -y, -x + r, -y); return s;
  }
  /* rounded box: w (x) · h (y) · d (z); rp = plan corner radius, bv = edge bevel */
  function rbox(w, h, d, rp = .01, bv = .004, cs = 3) {
    bv = Math.min(bv, h * .45, w * .3, d * .3);
    const g = new T.ExtrudeGeometry(rrShape(w - 2 * bv, d - 2 * bv, Math.max(0, rp - bv)), { depth: Math.max(.0002, h - 2 * bv), bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: 2, curveSegments: cs });
    g.translate(0, 0, -Math.max(.0002, h - 2 * bv) / 2); g.rotateX(-Math.PI / 2); return g;
  }
  /* side-profile extrusion: pts [[z, y], ...] (closed polygon in the YZ plane), extruded across X by width */
  function side(pts, width, bv = .006, smooth = 0, cs = 6) {
    const s = new T.Shape();
    if (smooth) { const c = new T.SplineCurve(pts.map(p => V2(p[0], p[1])).concat([V2(pts[0][0], pts[0][1])])); s.setFromPoints(c.getPoints(pts.length * smooth)); }
    else { s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); }
    bv = Math.min(bv, width * .4);
    const dep = Math.max(.0002, width - 2 * bv);
    const g = new T.ExtrudeGeometry(s, { depth: dep, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: 2, curveSegments: cs });
    g.translate(0, 0, -dep / 2); g.rotateY(-Math.PI / 2); return g;
  }
  /* plan-view extrusion: shape in (x, z) top view, extruded up (y) by h */
  function plan(shape, h, bv = .004, cs = 6) {
    bv = Math.min(bv, h * .45); const dep = Math.max(.0002, h - 2 * bv);
    const g = new T.ExtrudeGeometry(shape, { depth: dep, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: 2, curveSegments: cs });
    g.translate(0, 0, -dep / 2); g.rotateX(Math.PI / 2); return g; /* shape y -> +z, extrusion -> y */
  }
  /* lathe around Y: pts [[r, y], ...] counter-clockwise in (r right, y up) = outward normals */
  function lathe(pts, seg = 32, phi0 = 0, phiL = TAU) { return new T.LatheGeometry(pts.map(p => V2(Math.max(0, p[0]), p[1])), seg, phi0, phiL); }
  /* same, revolved around X (wheel axle) */
  function latheX(pts, seg = 32) { const g = lathe(pts, seg); g.rotateZ(-Math.PI / 2); return g; }
  const cyl = (rt, rb, h, seg = 16, open = false) => new T.CylinderGeometry(rt, rb, h, seg, 1, open);
  const cylX = (r, len, seg = 16) => new T.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2);
  const cylZ = (r, len, seg = 16) => new T.CylinderGeometry(r, r, len, seg).rotateX(Math.PI / 2);
  const box = (w, h, d) => new T.BoxGeometry(w, h, d);
  const sphere = (r, ws = 16, hs = 12, t0 = 0, tl = Math.PI) => new T.SphereGeometry(r, ws, hs, 0, TAU, t0, tl);
  function tube(pts, r, seg = 24, rs = 10, closed = false) { return new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], p[2])), closed, 'catmullrom', .25), seg, r, rs, closed); }
  /* coil spring along +Y, base at y = 0 */
  class Helix extends T.Curve { constructor(R, L, n) { super(); this.R = R; this.L = L; this.n = n; } getPoint(t, o = new T.Vector3()) { const a = t * this.n * TAU; return o.set(Math.cos(a) * this.R, t * this.L, Math.sin(a) * this.R); } }
  function spring(R, wire, L, turns, rs = 6) { return new T.TubeGeometry(new Helix(R, L, turns), Math.round(turns * 14), wire, rs, false); }
  /* parametric closed shell (outer surface f(u,v), thickness inward along the normal) */
  function surf(nu, nv, f) {
    const pos = [], uv = [], idx = [], p = new T.Vector3();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { f(i / nu, j / nv, p); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  /* fender: arc shell around the axle (axle along X at origin). a0..a1 angles from +Z (forward) towards +Y (up),
     radius R, width w, thickness th, cross-section bulge k (0 = flat, 1 = round) */
  function fender(R, w, a0, a1, th = .006, k = .6, nu = 24, nv = 8) {
    const fo = (u, v, o, inner) => { const a = a0 + (a1 - a0) * u, s = v * 2 - 1, bul = Math.sqrt(Math.max(0, 1 - s * s)) * k * w * .18, rr = R + bul - (inner ? th : 0); const x = s * w / 2 * (1 - (inner ? th / w : 0)), ca = Math.cos(a), sa = Math.sin(a); return o.set(x, sa * rr, ca * rr); };
    const out = surf(nu, nv, (u, v, o) => fo(u, v, o, false)), inn = surf(nu, nv, (u, v, o) => fo(1 - u, v, o, true));
    return mergeRaw([out, inn, edgeStrip(fo, nu, 'v0'), edgeStrip(fo, nu, 'v1'), edgeStrip(fo, nv, 'u0'), edgeStrip(fo, nv, 'u1')]);
  }
  function edgeStrip(fo, n, which) {
    const pos = [], idx = [], a = new T.Vector3(), b = new T.Vector3();
    for (let i = 0; i <= n; i++) {
      const t = i / n; let u, v; if (which === 'v0') { u = t; v = 0; } else if (which === 'v1') { u = 1 - t; v = 1; } else if (which === 'u0') { u = 0; v = 1 - t; } else { u = 1; v = t; }
      fo(u, v, a, false); fo(u, v, b, true); pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    for (let i = 0; i < n; i++) { const p = i * 2; idx.push(p, p + 2, p + 1, p + 1, p + 2, p + 3); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(.5), 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  function mergeRaw(list) {
    let nv = 0, ni = 0; for (const g of list) { nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni); let vo = 0, io = 0;
    for (const g of list) {
      const c = g.attributes.position.count; P.set(g.attributes.position.array, vo * 3); if (!g.attributes.normal) g.computeVertexNormals(); N.set(g.attributes.normal.array, vo * 3);
      if (g.attributes.uv) U.set(g.attributes.uv.array, vo * 2);
      if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[io + i] = a[i] + vo; io += a.length; } else { for (let i = 0; i < c; i++) I[io + i] = vo + i; io += c; }
      vo += c;
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 3)); g.setAttribute('uv', new T.BufferAttribute(U, 2)); g.setIndex(new T.BufferAttribute(I, 1)); return g;
  }
  /* brake rotor: annulus with drilled holes / cut-outs, axle along X */
  function rotor(R, r, th = .004, holes = 12, hr = .005, petal = 0) {
    const s = new T.Shape();
    if (petal) { const n = petal, pts = []; for (let i = 0; i < n * 8; i++) { const a = i / (n * 8) * TAU, w = 1 - .035 * (1 + Math.cos(a * n)); pts.push(V2(Math.cos(a) * R * w, Math.sin(a) * R * w)); } s.setFromPoints(pts); }
    else s.absarc(0, 0, R, 0, TAU, false);
    const hole = new T.Path(); hole.absarc(0, 0, r, 0, TAU, true); s.holes.push(hole);
    for (let i = 0; i < holes; i++) { const a = i / holes * TAU, rr = r + (R - r) * (.45 + .25 * (i & 1)); const h = new T.Path(); h.absarc(Math.cos(a) * rr, Math.sin(a) * rr, hr, 0, TAU, true); s.holes.push(h); }
    const g = new T.ExtrudeGeometry(s, { depth: th, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -th / 2); g.rotateY(Math.PI / 2); return g;
  }
  /* tyre: lathe cross-section (rim radius r0, outer R, width w), optional circumferential grooves; axle X */
  function tire(R, w, r0, o = {}) {
    const hw = w / 2, sh = Math.min(hw * .55, (R - r0) * .45), g = o.grooves || 0, gd = o.grooveDepth || .003, gw = o.grooveW || .0035, pts = [];
    pts.push([r0, -hw * .8], [r0 + (R - r0) * .3, -hw * .97]);
    for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; pts.push([R - sh + Math.cos(a) * sh, -hw + sh + Math.sin(a) * sh]); }
    const y0 = -hw + sh, y1 = hw - sh;
    for (let k = 1; k <= g; k++) { const yk = y0 + k * (y1 - y0) / (g + 1); pts.push([R, yk - gw], [R - gd, yk - gw * .55], [R - gd, yk + gw * .55], [R, yk + gw]); }
    for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push([R - sh + Math.cos(a) * sh, hw - sh + Math.sin(a) * sh]); }
    pts.push([r0 + (R - r0) * .3, hw * .97], [r0, hw * .8]);
    return latheX(pts, o.seg || 48);
  }
  /* spoke wheel rim (axle X): barrel lathe + n spokes (extruded side profiles) + hub */
  function rimSpokes(r0, w, n, o = {}) {
    const hw = w / 2, out = [];
    out.push(latheX([[r0 - .016, -hw * .8], [r0 + .004, -hw], [r0 - .002, -hw * .85], [r0 - .002, hw * .85], [r0 + .004, hw], [r0 - .016, hw * .8], [r0 - .016, -hw * .8]], o.seg || 40));
    const hr = o.hub || r0 * .32, hl = o.hubLen || w * .9;
    out.push(latheX([[0.004, -hl / 2], [hr * .55, -hl / 2], [hr * .8, -hl * .45], [hr, -hl * .3], [hr, hl * .3], [hr * .8, hl * .45], [hr * .55, hl / 2], [0.004, hl / 2]], 24));
    const sw = o.spokeW || .016, st = o.spokeT || w * .35, twin = o.twin || 0;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU;
      const mk1 = off => { const r1 = hr * .9, r2 = r0 - .012, pts = [[-sw * .65 + off, r1], [sw * .65 + off, r1], [sw * .42 + off * .4, r2], [-sw * .42 + off * .4, r2]]; const g = side(pts.map(p => [p[0], p[1]]), st, .002, 0); g.rotateX(-a); return g; };
      if (twin) { out.push(mk1(-twin), mk1(twin)); } else out.push(mk1(0));
    }
    return mergeRaw(out);
  }
  /* aero disc wheel cover (axle X): shallow dish */
  function rimDisc(r0, w, o = {}) {
    const hw = w / 2, d = o.dish || .012, out = [];
    out.push(latheX([[r0 - .01, -hw * .7], [r0 + .004, -hw * .95], [r0 + .004, hw * .95], [r0 - .01, hw * .7], [r0 - .01, -hw * .7]], o.seg || 40));
    for (const sgn of [-1, 1]) { const pts = [[0.004, sgn * (hw * .3 + d)], [r0 * .35, sgn * (hw * .34 + d * .8)], [r0 * .75, sgn * (hw * .48 + d * .3)], [r0 - .006, sgn * hw * .66]]; out.push(latheX(sgn > 0 ? pts.slice().reverse() : pts, o.seg || 40)); }
    return mergeRaw(out);
  }
  /* knobby tread blocks for off-road tyres (axle X) */
  function knobs(R, w, n, o = {}) {
    const out = [], kh = o.h || .012, kw = o.w || .026, kl = o.l || .022;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU, rows = (i & 1) ? [-w * .2, w * .2] : [0, -w * .42, w * .42];
      for (const y of rows) { const b = box(Math.abs(y) > w * .3 ? kw * .8 : kw, kh, kl); b.translate(y, R + kh * .35, 0); b.rotateX(-a); out.push(b); }
    }
    return mergeRaw(out);
  }

  /* ------------------------------------------------------------------ part merge */
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _s = new T.Vector3(), _p = new T.Vector3(), _n3 = new T.Matrix3(), _v = new T.Vector3();
  function Part(name) { this.name = name; this.items = []; }
  Part.prototype.add = function (geo, sw, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz));
    this.items.push({ geo, sw, m: _m.clone() }); return this;
  };
  Part.prototype.addM = function (geo, sw, m) { this.items.push({ geo, sw, m: m.clone() }); return this; };
  /* mirror helper: add at +x and -x (mirrored geometry for asymmetric parts is not needed: callers pass symmetric pieces) */
  Part.prototype.pair = function (geo, sw, x, y, z, rx = 0, ry = 0, rz = 0) { this.add(geo, sw, x, y, z, rx, ry, rz); this.add(geo, sw, -x, y, z, rx, -ry, -rz); return this; };
  Part.prototype.build = function () {
    let nv = 0, ni = 0;
    for (const it of this.items) { nv += it.geo.attributes.position.count; ni += it.geo.index ? it.geo.index.count : it.geo.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), D = new Float32Array(nv * 2), C = new Float32Array(nv * 3), PB = new Uint8Array(nv * 3), SE = new Uint8Array(nv * 3);
    const I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni), paint = [];
    let vo = 0, io = 0;
    for (const it of this.items) {
      const g = it.geo, sw = it.sw, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, c = pa.count;
      _n3.getNormalMatrix(it.m);
      tmpC.setHex(sw.c).convertSRGBToLinear();
      const reg = sw.uv ? region(sw.uv) : null, wu = .125, wv = 1 - .125, dch = sw.d === 'grip' ? 0 : sw.d === 'carbon' ? 1 : sw.d === 'brush' ? 2 : -1, ds = sw.ds || .1;
      const pr = Math.round(Math.max(0, Math.min(1, sw.r)) * 255), pm = Math.round(Math.max(0, Math.min(1, sw.m)) * 255), pe = Math.round(Math.max(0, Math.min(1, (sw.e || 0) / 8)) * 255);
      for (let i = 0; i < c; i++) {
        const o3 = (vo + i) * 3, o2 = (vo + i) * 2;
        _v.fromBufferAttribute(pa, i).applyMatrix4(it.m); P[o3] = _v.x; P[o3 + 1] = _v.y; P[o3 + 2] = _v.z;
        const px = _v.x, py = _v.y, pz = _v.z;
        if (na) _v.fromBufferAttribute(na, i).applyMatrix3(_n3).normalize(); else _v.set(0, 1, 0);
        N[o3] = _v.x; N[o3 + 1] = _v.y; N[o3 + 2] = _v.z;
        const u0 = ua ? ua.getX(i) : .5, v0 = ua ? ua.getY(i) : .5;
        if (reg) { U[o2] = reg[0] + (reg[2] - reg[0]) * Math.max(0, Math.min(1, u0)); U[o2 + 1] = reg[1] + (reg[3] - reg[1]) * Math.max(0, Math.min(1, v0)); } else { U[o2] = wu; U[o2 + 1] = wv; }
        if (sw.uvLen) { D[o2] = u0 * sw.uvLen[0] / ds; D[o2 + 1] = v0 * sw.uvLen[1] / ds; }
        else { const ax = Math.abs(_v.x), ay = Math.abs(_v.y), az = Math.abs(_v.z); if (ax >= ay && ax >= az) { D[o2] = pz / ds; D[o2 + 1] = py / ds; } else if (ay >= az) { D[o2] = px / ds; D[o2 + 1] = pz / ds; } else { D[o2] = px / ds; D[o2 + 1] = py / ds; } }
        C[o3] = tmpC.r; C[o3 + 1] = tmpC.g; C[o3 + 2] = tmpC.b;
        PB[o3] = pr; PB[o3 + 1] = pm; PB[o3 + 2] = pe;
        SE[o3] = dch === 0 ? 255 : 0; SE[o3 + 1] = dch === 1 ? 255 : 0; SE[o3 + 2] = dch === 2 ? 255 : 0;
      }
      if (g.index) { const a = g.index.array; for (let i = 0; i < a.length; i++) I[io + i] = a[i] + vo; io += a.length; } else { for (let i = 0; i < c; i++) I[io + i] = vo + i; io += c; }
      if (sw.paint) paint.push([vo, c, sw.paint]);
      vo += c;
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('normal', new T.BufferAttribute(N, 3)); geo.setAttribute('uv', new T.BufferAttribute(U, 2));
    geo.setAttribute('duv', new T.BufferAttribute(D, 2)); geo.setAttribute('color', new T.BufferAttribute(C, 3));
    geo.setAttribute('pbr', new T.BufferAttribute(PB, 3, true)); geo.setAttribute('sel', new T.BufferAttribute(SE, 3, true));
    geo.setIndex(new T.BufferAttribute(I, 1)); geo.computeBoundingSphere(); geo.computeBoundingBox();
    geo.userData.paint = paint; geo.name = 'W3.' + this.name;
    return geo;
  };
  /* recoloured variant sharing every attribute except colour (paint 1 / paint 2 vertex ranges) */
  function repaint(geo, p1, p2) {
    const g = new T.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index);
    const col = geo.attributes.color.clone(), a = col.array;
    for (const [s, n, which] of geo.userData.paint || []) { const hex = which === 2 ? p2 : p1; if (hex == null) continue; tmpC.setHex(hex).convertSRGBToLinear(); for (let i = s; i < s + n; i++) { a[i * 3] = tmpC.r; a[i * 3 + 1] = tmpC.g; a[i * 3 + 2] = tmpC.b; } }
    g.setAttribute('color', col); g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox; g.userData = geo.userData; return g;
  }

  return { TAU, SW, COMMON, material, textures, region, rrShape, rbox, side, plan, lathe, latheX, cyl, cylX, cylZ, box, sphere, tube, spring, surf, fender, mergeRaw, rotor, tire, rimSpokes, rimDisc, knobs, Part, repaint };
})();
