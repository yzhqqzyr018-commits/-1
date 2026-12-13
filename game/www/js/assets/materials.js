/* Shared PBR material + texture library.
   OWNER: W9 AAA Graphics Artist & Visual Director.
   Contract: MATS.get(name) -> shared THREE.MeshStandardMaterial (never mutate per-object; clone if needed).
   Names: asphalt, road_marking, concrete, sidewalk, brick, plaster, metal_painted, steel, chrome, aluminium,
   wood_planks, grass, dirt, rubber, plastic_black, plastic_white, glass, emissive_warm, paint (scooter body),
   skatepark_concrete  (+ new: paver, metal_plate, curb_paint).
   Textures are procedural canvases (albedo sRGB + normal from height via Sobel + roughness modulation), tileable,
   generated lazily ONCE and cached, mipmapped, 256-512 px. MATS.detail(kind) returns the shared {normal, rough}
   detail maps that LOOKDEV puts on the imported GLB materials. MATS.texBytes() reports GPU memory used. */

/* v2.9 helper: flat colour + speckle noise canvas texture (used by terrain, props, scooter grip) */
function nt(a, rep) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = a; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2800; i++) { const g = R() * 255 | 0; x.fillStyle = `rgba(${g},${g},${g},.1)`; x.fillRect(R() * 128, R() * 128, 2, 2); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
}

window.MATS = (function () {
  const cache = Object.create(null), texCache = Object.create(null);
  let bytes = 0;

  /* ---------- tiny deterministic helpers ---------- */
  function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
  /* tileable value-noise fbm, returns Float32Array(N*N) in 0..1 */
  function fbm(N, per0, oct, seed, gain) {
    const out = new Float32Array(N * N), r = rng(seed); gain = gain || .5;
    let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
      const per = per0 << o, g = new Float32Array(per * per); for (let i = 0; i < g.length; i++) g[i] = r();
      const step = per / N;
      for (let y = 0; y < N; y++) {
        const fy = y * step, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % per;
        for (let x = 0; x < N; x++) {
          const fx = x * step, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % per;
          const a = g[y0 * per + x0], b = g[y0 * per + x1], c = g[y1 * per + x0], d = g[y1 * per + x1];
          out[y * N + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
        }
      }
      tot += amp; amp *= gain;
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  }
  function canvas(N) { const c = document.createElement('canvas'); c.width = c.height = N; return c; }
  function toTex(c, srgb, aniso) {
    const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter;
    t.anisotropy = aniso || 4; if (srgb) t.encoding = T.sRGBEncoding; bytes += c.width * c.height * 4 * 1.33; return t;
  }
  /* height -> tangent-space normal map (Sobel, wrap-around so it tiles) */
  function normalFromHeight(h, N, strength) {
    const c = canvas(N), x = c.getContext('2d'), id = x.createImageData(N, N), d = id.data;
    for (let y = 0; y < N; y++) {
      const ym = ((y - 1 + N) % N) * N, y0 = y * N, yp = ((y + 1) % N) * N;
      for (let xx = 0; xx < N; xx++) {
        const xm = (xx - 1 + N) % N, xp = (xx + 1) % N;
        const gx = (h[y0 + xp] - h[y0 + xm]) + .5 * (h[ym + xp] - h[ym + xm] + h[yp + xp] - h[yp + xm]);
        const gy = (h[yp + xx] - h[ym + xx]) + .5 * (h[yp + xp] - h[ym + xp] + h[yp + xm] - h[ym + xm]);
        let nx = -gx * strength, ny = gy * strength, nz = 1; const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= l; ny *= l; nz *= l; const i = (y0 + xx) * 4;
        d[i] = (nx * .5 + .5) * 255; d[i + 1] = (ny * .5 + .5) * 255; d[i + 2] = (nz * .5 + .5) * 255; d[i + 3] = 255;
      }
    }
    x.putImageData(id, 0, 0); return c;
  }
  /* roughness modulation (G channel) from a 0..1 field, mapped to [lo,hi] */
  function roughCanvas(f, N, lo, hi) {
    const c = canvas(N), x = c.getContext('2d'), id = x.createImageData(N, N), d = id.data;
    for (let i = 0; i < N * N; i++) { const v = (lo + (hi - lo) * f[i]) * 255; d[i * 4] = 255; d[i * 4 + 1] = v; d[i * 4 + 2] = 255; d[i * 4 + 3] = 255; }
    x.putImageData(id, 0, 0); return c;
  }
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

  /* ---------- texture recipes: each returns {h: heightField, rgb(i)->[r,g,b] 0..255 or null, rough: field} ---------- */
  const RECIPES = {
    asphalt(N) {
      const r = rng(11), big = fbm(N, 4, 4, 5), mid = fbm(N, 16, 3, 6), fine = fbm(N, 64, 2, 7, .6);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { h[i] = fine[i] * .55 + mid[i] * .35 + big[i] * .1; }
      /* aggregate stones: tiny bright / dark pebbles */
      const stone = new Float32Array(N * N);
      for (let k = 0; k < N * N / 14; k++) { const x = r() * N | 0, y = r() * N | 0, v = r() < .5 ? .55 + r() * .45 : -.5 - r() * .4, s = r() < .3 ? 2 : 1; for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) stone[((y + dy) % N) * N + (x + dx) % N] = v; }
      /* cracks: random walks that dig into the height + darken */
      const crack = new Float32Array(N * N);
      for (let c = 0; c < 5; c++) { let x = r() * N, y = r() * N, ang = r() * 6.28; for (let s = 0; s < N * .9; s++) { ang += (r() - .5) * .55; x += Math.cos(ang); y += Math.sin(ang); const xi = (x % N + N) % N | 0, yi = (y % N + N) % N | 0; crack[yi * N + xi] = 1; if (r() < .25) crack[((yi + 1) % N) * N + xi] = .6; } }
      /* worn patches (lighter, smoother) */
      for (let i = 0; i < N * N; i++) {
        const base = 56 + big[i] * 26 + mid[i] * 14 + stone[i] * 20 - crack[i] * 34;
        const t = base; a[i * 3] = t * 1.0; a[i * 3 + 1] = t * 1.0; a[i * 3 + 2] = t * 1.03;
        h[i] += stone[i] * .22 - crack[i] * .5; rf[i] = clamp01(.55 + fine[i] * .5 - (big[i] > .62 ? .3 : 0) + stone[i] * .1);
      }
      return { h, a, rf, str: 3.2, rl: .72, rh: 1 };
    },
    concrete(N) {
      const big = fbm(N, 3, 4, 21), mid = fbm(N, 12, 3, 22), fine = fbm(N, 64, 2, 23, .65), r = rng(24);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      const seam = N / 2 | 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, sx = Math.min(x % seam, seam - x % seam), sy = Math.min(y % seam, seam - y % seam), sm = Math.min(sx, sy) < 2 ? 1 : 0;
        const stain = big[i] > .6 ? (big[i] - .6) * 2.2 : 0, pit = fine[i] > .78 ? 1 : 0;
        const t = 150 + (mid[i] - .5) * 40 + (fine[i] - .5) * 24 - stain * 36 - sm * 52 - pit * 22;
        a[i * 3] = t * 1.0; a[i * 3 + 1] = t * .985; a[i * 3 + 2] = t * .95; h[i] = fine[i] * .5 + mid[i] * .3 - sm * .8 - pit * .25;
        rf[i] = clamp01(.7 + stain * .5 + fine[i] * .3 - sm * .1);
      }
      return { h, a, rf, str: 2.4, rl: .8, rh: 1 };
    },
    skatepark_concrete(N) {
      const big = fbm(N, 3, 3, 31), fine = fbm(N, 96, 2, 32, .6), mid = fbm(N, 10, 3, 33);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, sx = Math.min(x % (N >> 1), (N >> 1) - x % (N >> 1)), sm = sx < 1.5 || Math.min(y % (N >> 1), (N >> 1) - y % (N >> 1)) < 1.5 ? 1 : 0;
        const scuff = mid[i] > .66 ? (mid[i] - .66) * 2 : 0, t = 178 + (big[i] - .5) * 26 + (fine[i] - .5) * 12 + scuff * 14 - sm * 44;
        a[i * 3] = t; a[i * 3 + 1] = t * .99; a[i * 3 + 2] = t * .96; h[i] = fine[i] * .3 + mid[i] * .15 - sm * .6; rf[i] = clamp01(.45 + (1 - scuff) * .2 + fine[i] * .25);
      }
      return { h, a, rf, str: 1.2, rl: .7, rh: 1 };
    },
    paver(N) {
      const cell = N / 8, fine = fbm(N, 48, 2, 41, .6), mid = fbm(N, 8, 2, 42), r = rng(43), tone = []; for (let i = 0; i < 64; i++) tone.push((r() - .5) * 30);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, cx = (x / cell) | 0, cy = (y / cell) | 0, fx = x % cell, fy = y % cell, g = (fx < 2 || fy < 2) ? 1 : 0;
        const t = 172 + tone[cy * 8 + cx] + (fine[i] - .5) * 22 + (mid[i] - .5) * 12 - g * 70;
        a[i * 3] = t; a[i * 3 + 1] = t * .975; a[i * 3 + 2] = t * .93; h[i] = fine[i] * .22 - g * .9 + tone[cy * 8 + cx] * .004; rf[i] = clamp01(.7 + fine[i] * .3 + g * .3);
      }
      return { h, a, rf, str: 2.4, rl: .78, rh: 1 };
    },
    brick(N) {
      const rows = 8, bh = N / rows, bw = N / 4, fine = fbm(N, 64, 2, 51, .6), mid = fbm(N, 8, 3, 52), r = rng(53), tone = []; for (let i = 0; i < 80; i++) tone.push(r());
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, row = (y / bh) | 0, off = (row & 1) ? bw / 2 : 0, xx = (x + off) % N, col = (xx / bw) | 0, fx = xx % bw, fy = y % bh, mort = (fx < 3 || fy < 3) ? 1 : 0;
        const tn = tone[(row * 5 + col) % 80], br = 118 + tn * 50 + (fine[i] - .5) * 30 + (mid[i] - .5) * 24;
        if (mort) { const m = 150 + (fine[i] - .5) * 30; a[i * 3] = m; a[i * 3 + 1] = m * .96; a[i * 3 + 2] = m * .88; } else { a[i * 3] = br * 1.12; a[i * 3 + 1] = br * .5 + 6; a[i * 3 + 2] = br * .38; }
        h[i] = mort ? -.7 : fine[i] * .45 + tn * .1; rf[i] = clamp01(mort ? .95 : .65 + fine[i] * .3);
      }
      return { h, a, rf, str: 3, rl: .8, rh: 1 };
    },
    plaster(N) {
      const f1 = fbm(N, 6, 4, 61), f2 = fbm(N, 64, 2, 62, .6), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { const t = 205 + (f1[i] - .5) * 22 + (f2[i] - .5) * 14; a[i * 3] = t; a[i * 3 + 1] = t * .97; a[i * 3 + 2] = t * .9; h[i] = f2[i] * .5 + f1[i] * .3; rf[i] = .6 + f2[i] * .4; }
      return { h, a, rf, str: 1.4, rl: .85, rh: 1 };
    },
    metal_painted(N) {
      const f = fbm(N, 8, 3, 71), fine = fbm(N, 96, 2, 72, .6), r = rng(73), sc = new Float32Array(N * N);
      for (let k = 0; k < N * 1.2; k++) { let x = r() * N, y = r() * N, ang = r() * 6.28, l = 6 + r() * 26; for (let s = 0; s < l; s++) { x += Math.cos(ang); y += Math.sin(ang); sc[((y % N + N) % N | 0) * N + ((x % N + N) % N | 0)] = 1; } }
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { const t = 74 + (f[i] - .5) * 14 + sc[i] * 30; a[i * 3] = t * .9; a[i * 3 + 1] = t * 1.02; a[i * 3 + 2] = t * 1.15; h[i] = fine[i] * .15 - sc[i] * .25; rf[i] = clamp01(.55 + f[i] * .3 + sc[i] * .3); }
      return { h, a, rf, str: 1, rl: .6, rh: 1 };
    },
    steel(N) { return brushed(N, 188, 81); },
    aluminium(N) { return brushed(N, 205, 82); },
    chrome(N) { const o = brushed(N, 232, 83); o.str = .25; o.rl = .9; return o; },
    metal_plate(N) { /* diamond tread plate */
      const f = fbm(N, 6, 3, 84), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), cell = N / 8;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, u = (x % cell) / cell - .5, v = (y % cell) / cell - .5, k = ((x / cell | 0) + (y / cell | 0)) & 1, dx = k ? u : v, dy = k ? v : u;
        const d = Math.max(0, 1 - Math.hypot(dx * 1.1, dy * 3.2) * 2.4), t = 120 + (f[i] - .5) * 40 + d * 24;
        a[i * 3] = t * .95; a[i * 3 + 1] = t * .98; a[i * 3 + 2] = t * 1.05; h[i] = d; rf[i] = clamp01(.5 + f[i] * .4);
      }
      return { h, a, rf, str: 2.2, rl: .6, rh: 1 };
    },
    wood_planks(N) {
      const n = 6, pw = N / n, g = fbm(N, 4, 3, 91), fine = fbm(N, 128, 1, 92), r = rng(93), tone = []; for (let i = 0; i < n * 2; i++) tone.push((r() - .5) * 36);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, p = (x / pw) | 0, fx = x % pw, gap = fx < 2 ? 1 : 0, grain = Math.sin((y * .06 + g[((y * 3) % N) * N + x] * 14 + p * 7)) * .5 + .5, t = 150 + tone[p] + grain * 22 + (fine[(y % 4) * N + x] - .5) * 16 - gap * 90;
        a[i * 3] = t * 1.0; a[i * 3 + 1] = t * .72; a[i * 3 + 2] = t * .5; h[i] = grain * .3 - gap * .8 + fine[i] * .06; rf[i] = clamp01(.6 + grain * .3);
      }
      return { h, a, rf, str: 2.2, rl: .72, rh: 1 };
    },
    grass(N) {
      const f1 = fbm(N, 6, 3, 101), f2 = fbm(N, 96, 2, 102, .7), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { const l = .6 + f1[i] * .5 + (f2[i] - .5) * .5; a[i * 3] = 70 * l; a[i * 3 + 1] = 112 * l; a[i * 3 + 2] = 46 * l; h[i] = f2[i]; rf[i] = .85 + f2[i] * .15; }
      return { h, a, rf, str: 1.8, rl: .9, rh: 1 };
    },
    dirt(N) {
      const f1 = fbm(N, 5, 4, 111), f2 = fbm(N, 64, 2, 112, .65), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { const l = .7 + f1[i] * .5 + (f2[i] - .5) * .5; a[i * 3] = 118 * l; a[i * 3 + 1] = 92 * l; a[i * 3 + 2] = 66 * l; h[i] = f2[i] * .6 + f1[i] * .4; rf[i] = .9 + f2[i] * .1; }
      return { h, a, rf, str: 3, rl: .9, rh: 1 };
    },
    rubber(N) {
      const f = fbm(N, 96, 2, 121, .7), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { const t = 26 + f[i] * 14; a[i * 3] = t; a[i * 3 + 1] = t; a[i * 3 + 2] = t * 1.05; h[i] = f[i]; rf[i] = .85 + f[i] * .15; }
      return { h, a, rf, str: 1.2, rl: .9, rh: 1 };
    },
    plastic(N) {
      const f = fbm(N, 128, 2, 131, .6), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { const t = 235 + f[i] * 20; a[i * 3] = t; a[i * 3 + 1] = t; a[i * 3 + 2] = t; h[i] = f[i]; rf[i] = .8 + f[i] * .2; }
      return { h, a, rf, str: .35, rl: .85, rh: 1 };
    },
    grain(N) { /* neutral fine grain for stucco/facade walls, no albedo */
      const f = fbm(N, 48, 3, 141, .6), g = fbm(N, 6, 3, 142), h = new Float32Array(N * N), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { h[i] = f[i] * .7 + g[i] * .3; rf[i] = .8 + f[i] * .2; }
      return { h, a: null, rf, str: 1.1, rl: .85, rh: 1 };
    }
  };
  function brushed(N, base, seed) {
    const r = rng(seed), f = fbm(N, 6, 3, seed + 1), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), line = new Float32Array(N);
    for (let y = 0; y < N; y++) line[y] = r();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, l = line[y] * .6 + line[(y + 1) % N] * .4, t = base + (l - .5) * 26 + (f[i] - .5) * 14; a[i * 3] = t; a[i * 3 + 1] = t * 1.005; a[i * 3 + 2] = t * 1.03; h[i] = l * .5; rf[i] = clamp01(.4 + l * .5);
    }
    return { h, a, rf, str: .9, rl: .6, rh: 1 };
  }

  const SIZE = { asphalt: 512, concrete: 512, skatepark_concrete: 512, paver: 512, brick: 512, plaster: 256, metal_painted: 256, steel: 256, aluminium: 256, chrome: 256, metal_plate: 256, wood_planks: 512, grass: 256, dirt: 256, rubber: 256, plastic: 256, grain: 256 };

  /* one cached texture set per recipe: {map, normal, rough} */
  function texSet(kind) {
    if (texCache[kind]) return texCache[kind];
    const N = SIZE[kind] || 256, rc = RECIPES[kind](N), set = {};
    if (rc.a) {
      const c = canvas(N), x = c.getContext('2d'), id = x.createImageData(N, N), d = id.data;
      for (let i = 0; i < N * N; i++) { d[i * 4] = rc.a[i * 3]; d[i * 4 + 1] = rc.a[i * 3 + 1]; d[i * 4 + 2] = rc.a[i * 3 + 2]; d[i * 4 + 3] = 255; }
      x.putImageData(id, 0, 0); set.map = toTex(c, true, 8);
    }
    set.normal = toTex(normalFromHeight(rc.h, N, rc.str), false, 8);
    set.rough = toTex(roughCanvas(rc.rf, N, rc.rl, rc.rh), false, 4);
    return (texCache[kind] = set);
  }

  /* ---------- material table: name -> [recipe, colour tint, roughness, metalness, uv repeat, normalScale] ---------- */
  const DEF = {
    asphalt: ['asphalt', 0xffffff, .92, 0, 6, .9], road_marking: [null, 0xf2f0e6, .72, 0], concrete: ['concrete', 0xffffff, .88, 0, 4, .8],
    sidewalk: ['paver', 0xffffff, .85, 0, 4, .9], paver: ['paver', 0xffffff, .85, 0, 4, .9], brick: ['brick', 0xffffff, .88, 0, 3, 1],
    plaster: ['plaster', 0xffffff, .9, 0, 3, .6], metal_painted: ['metal_painted', 0xffffff, .5, .45, 3, .5], steel: ['steel', 0xffffff, .36, .9, 2, .4],
    chrome: ['chrome', 0xffffff, .1, 1, 1, .1], aluminium: ['aluminium', 0xffffff, .32, .9, 2, .4], metal_plate: ['metal_plate', 0xffffff, .5, .8, 2, .8],
    wood_planks: ['wood_planks', 0xffffff, .8, 0, 2, .8], grass: ['grass', 0xffffff, 1, 0, 8, .7], dirt: ['dirt', 0xffffff, 1, 0, 6, 1],
    rubber: ['rubber', 0xffffff, .92, 0, 4, .6], plastic_black: ['plastic', 0x1a1c20, .48, 0, 3, .3], plastic_white: ['plastic', 0xeeeeee, .45, 0, 3, .3],
    glass: [null, 0xa8cfe4, .04, .1], emissive_warm: [null, 0xfff2d0, .5, 0], paint: [null, 0xff7a1a, .32, .28], curb_paint: [null, 0xc23a3a, .6, 0],
    skatepark_concrete: ['skatepark_concrete', 0xffffff, .72, 0, 4, .6]
  };

  return {
    get(name) {
      if (cache[name]) return cache[name];
      const d = DEF[name] || [null, 0xff00ff, .5, 0];
      const m = new T.MeshStandardMaterial({ color: d[1], roughness: d[2], metalness: d[3] });
      m.envMapIntensity = d[3] > .5 ? 1.1 : .7;
      if (d[0]) {
        try {
          const s = texSet(d[0]), rep = d[4] || 1;
          if (s.map) { m.map = s.map; }
          m.normalMap = s.normal; m.roughnessMap = s.rough; m.normalScale.set(d[5] || 1, d[5] || 1);
          for (const t of [s.map, s.normal, s.rough]) if (t) { t.repeat.set(rep, rep); }  /* shared textures: first user fixes repeat; clone via MATS.tex() for others */
        } catch (e) { console.warn('MATS texture', name, e); }
      }
      if (name === 'emissive_warm') { m.emissive.setHex(0xffd890); m.emissiveIntensity = 1; }
      if (name === 'glass') { m.transparent = true; m.opacity = .4; m.envMapIntensity = 1.6; }
      m.name = 'MATS.' + name;
      return (cache[name] = m);
    },
    /* shared detail maps for imported GLB materials: {normal, rough} (kind: asphalt|concrete|paver|brick|wood|metal|grain|dirt|grass) */
    detail(kind) {
      const map = { wood: 'wood_planks', metal: 'metal_painted', concrete_smooth: 'skatepark_concrete', plate: 'metal_plate' }[kind] || kind;
      if (!RECIPES[map]) return null;
      const s = texSet(map); return { normal: s.normal, rough: s.rough, map: s.map };
    },
    names() { return Object.keys(DEF); },
    texBytes() { return bytes; }
  };
})();
