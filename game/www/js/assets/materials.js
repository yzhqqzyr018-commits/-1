/* Shared PBR material + texture library.
   OWNER: W9 AAA Graphics Artist & Visual Director.
   Contract: MATS.get(name) -> shared THREE.MeshStandardMaterial (never mutate per-object; clone if needed).
   Names: asphalt, road_marking, concrete, sidewalk, brick, plaster, metal_painted, steel, chrome, aluminium,
   wood_planks, grass, dirt, rubber, plastic_black, plastic_white, glass, emissive_warm, paint (scooter body),
   skatepark_concrete  (+ new: paver, metal_plate, curb_paint).
   ROUND 2 (reference palette, see docs/art/MATERIALS.md): ramp_wood, ramp_side, coping_steel, paint_red, concrete_plaza,
   stair_wood, steel_galv, fabric_banner, led_screen, pine_needles, rock_mountain, snow, grass_dry, water_lake.
   UV convention for these: geometry UVs are in WORLD METRES / MATS.tileM(name) (1 texture repeat = 2.44 m = 2 plywood
   sheets; exceptions listed by MATS.tileM). Material texture.repeat stays 1. MATS.tinted(name, hex) = cached clone that
   shares the textures (banners, per-team colours).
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


  /* ===================== ROUND 2: reference palette recipes ===================== */
  /* anisotropic tileable fbm: period px along x, py along y (stretched noise = grain / strata / brushing) */
  function fbm2(N, px0, py0, oct, seed, gain) {
    const out = new Float32Array(N * N), r = rng(seed); gain = gain || .5; let amp = 1, tot = 0;
    for (let o = 0; o < oct; o++) {
      const px = px0 << o, py = py0 << o, g = new Float32Array(px * py); for (let i = 0; i < g.length; i++) g[i] = r();
      const sx = px / N, sy = py / N;
      for (let y = 0; y < N; y++) {
        const fy = y * sy, y0 = fy | 0, ty = fy - y0, wy = ty * ty * (3 - 2 * ty), y1 = (y0 + 1) % py;
        for (let x = 0; x < N; x++) {
          const fx = x * sx, x0 = fx | 0, tx = fx - x0, wx = tx * tx * (3 - 2 * tx), x1 = (x0 + 1) % px;
          const a = g[y0 * px + x0], b = g[y0 * px + x1], c = g[y1 * px + x0], d = g[y1 * px + x1];
          out[y * N + x] += amp * (a + (b - a) * wx + (c - a) * wy + (a - b - c + d) * wx * wy);
        }
      }
      tot += amp; amp *= gain;
    }
    for (let i = 0; i < out.length; i++) out[i] /= tot;
    return out;
  }
  const hx = h => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
  const sstep = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  /* distance (px) to the nearest panel edge on a wrapped grid of `cells` x `cells` panels */
  const edgeD = (x, y, cell) => { const fx = x % cell, fy = y % cell; return Math.min(fx + .5, cell - fx - .5, fy + .5, cell - fy - .5); };
  /* draw a soft round dot into a height/colour field (wrap-around) */
  function stamp(N, f, cx, cy, rad, v, mode) {
    const r = Math.ceil(rad) + 1;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dy); if (d > rad + .5) continue; const w = 1 - sstep(rad - 1, rad + .5, d), i = (((cy + dy) % N + N) % N) * N + (((cx + dx) % N + N) % N);
      f[i] = mode === 'max' ? Math.max(f[i], v * w) : f[i] + v * w;
    }
  }

  Object.assign(RECIPES, {
    /* orange-brown Skatelite / plywood: 2x2 sheets (1.22 m) per 2.44 m tile, seams, screws, fine grain, wheel scuffs */
    ramp_wood(N) {
      const cell = N >> 1, base = hx(0xC2652A), lit = hx(0xD47A3A), seam = hx(0x8C4A20), r = rng(301), pTone = [r(), r(), r(), r()], pShift = [r() * 6 | 0, r() * 6 | 0, r() * 6 | 0, r() * 6 | 0];
      const grain = fbm2(N, 2, 96, 3, 302, .55), grain2 = fbm2(N, 4, 24, 2, 303, .6), big = fbm(N, 3, 3, 304), fine = fbm(N, 128, 1, 305);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), scuff = new Float32Array(N * N), screw = new Float32Array(N * N);
      for (let k = 0; k < 26; k++) { /* faint wheel scuffs along the ride direction (x) */
        let x = r() * N, y = r() * N, l = 50 + r() * 190, w = r() < .3 ? 2 : 1, v = (r() < .7 ? 1 : -.7) * (.35 + r() * .5);
        for (let s = 0; s < l; s++) { x += 1; y += (r() - .5) * .35; for (let q = 0; q < w; q++) { const i = (((y | 0) + q) % N + N) % N * N + ((x | 0) % N); scuff[i] = v * (1 - s / l * .6); } }
      }
      const sp = 40, ins = 13; /* screws along every panel edge */
      for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) for (let k = ins; k < cell; k += sp) {
        const o = [[px * cell + k, py * cell + ins], [px * cell + k, py * cell + cell - ins], [px * cell + ins, py * cell + k], [px * cell + cell - ins, py * cell + k]];
        for (const q of o) stamp(N, screw, q[0] | 0, q[1] | 0, 1.7, 1, 'max');
      }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, pi = ((y / cell) | 0) * 2 + ((x / cell) | 0), d = edgeD(x, y, cell);
        const g = grain[i] * .7 + grain2[i] * .3, tone = .5 + (pTone[pi] - .5) * .5 + (big[i] - .5) * .55 + (g - .5) * .55 + (fine[i] - .5) * .12;
        let rr = base[0] + (lit[0] - base[0]) * tone * 1.15 - 6, gg = base[1] + (lit[1] - base[1]) * tone * 1.15 - 3, bb = base[2] + (lit[2] - base[2]) * tone * 1.15 - 1;
        const sc = scuff[i]; if (sc > 0) { rr += sc * 30; gg += sc * 26; bb += sc * 18; } else if (sc < 0) { rr += sc * 22; gg += sc * 14; bb += sc * 8; }
        const sm = 1 - sstep(.8, 2.8, d), hi = sstep(2.6, 3.2, d) * (1 - sstep(3.2, 4.6, d)) * .12; /* seam groove + soft bevel highlight */
        rr = rr + (seam[0] - rr) * sm + hi * 40; gg = gg + (seam[1] - gg) * sm + hi * 30; bb = bb + (seam[2] - bb) * sm + hi * 14;
        const sw = screw[i]; if (sw > 0) { rr *= 1 - sw * .42; gg *= 1 - sw * .45; bb *= 1 - sw * .5; }
        a[i * 3] = rr; a[i * 3 + 1] = gg; a[i * 3 + 2] = bb;
        h[i] = g * .22 + fine[i] * .05 - sm * .9 + (sc > 0 ? sc * .05 : 0) - sw * .5; rf[i] = clamp01(.5 + (1 - g) * .2 + fine[i] * .1 + sm * .35 - Math.max(0, sc) * .3 + sw * .2);
      }
      return { h, a, rf, str: 1.6, rl: .58, rh: .82 };
    },
    /* charcoal painted side panels, 2x2 sheets per tile, bolt rows along every seam */
    ramp_side(N) {
      const cell = N >> 1, base = hx(0x3B3D42), f = fbm(N, 6, 3, 311), fine = fbm(N, 96, 2, 312, .6), r = rng(313);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), bolt = new Float32Array(N * N), chip = new Float32Array(N * N);
      const sp = 32, ins = 12;
      for (let py = 0; py < 2; py++) for (let px = 0; px < 2; px++) for (let k = ins; k < cell - 6; k += sp) {
        for (const q of [[px * cell + k, py * cell + ins], [px * cell + k, py * cell + cell - ins], [px * cell + ins, py * cell + k], [px * cell + cell - ins, py * cell + k]]) stamp(N, bolt, q[0] | 0, q[1] | 0, 3, 1, 'max');
      }
      for (let k = 0; k < 150; k++) stamp(N, chip, r() * N | 0, r() * N | 0, .8 + r() * 1.3, .6 + r() * .4, 'max');
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, d = edgeD(x, y, cell), sm = 1 - sstep(.6, 2.4, d), edge = 1 - sstep(2.4, 6, d), t = 1 + (f[i] - .5) * .1 + (fine[i] - .5) * .08;
        let rr = base[0] * t, gg = base[1] * t, bb = base[2] * t;
        rr *= 1 - sm * .5; gg *= 1 - sm * .5; bb *= 1 - sm * .48; rr += edge * 4; gg += edge * 4; bb += edge * 5;
        const bo = bolt[i]; if (bo > 0) { const hl = bo > .7 ? 1 : .4; rr += bo * 30 * hl; gg += bo * 31 * hl; bb += bo * 34 * hl; }
        const ch = chip[i]; if (ch > 0) { rr += ch * 55; gg += ch * 56; bb += ch * 58; }
        a[i * 3] = rr; a[i * 3 + 1] = gg; a[i * 3 + 2] = bb; h[i] = bolt[i] * .9 - sm * .7 + fine[i] * .06 - chip[i] * .3; rf[i] = clamp01(.55 + fine[i] * .15 + sm * .3 + ch * -.25 - bo * .2);
      }
      return { h, a, rf, str: 2.0, rl: .45, rh: .8 };
    },
    /* polished steel, brushed along U (x) */
    coping_steel(N) {
      const r = rng(321), f = fbm2(N, 3, 8, 3, 322), line = new Float32Array(N), fine = fbm2(N, 2, 128, 2, 323, .6), sc = new Float32Array(N * N);
      for (let y = 0; y < N; y++) line[y] = r();
      for (let k = 0; k < 40; k++) { let x = r() * N, y = r() * N, l = 10 + r() * 60; for (let s = 0; s < l; s++) { x++; y += (r() - .5) * .3; sc[(((y | 0) % N + N) % N) * N + ((x | 0) % N)] = .5 + r() * .5; } }
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), b = hx(0x8C9095);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, l = line[y] * .5 + fine[i] * .5, t = 1 + (l - .5) * .14 + (f[i] - .5) * .1 + sc[i] * .12;
        a[i * 3] = b[0] * t; a[i * 3 + 1] = b[1] * t; a[i * 3 + 2] = b[2] * t * 1.01; h[i] = l * .4 - sc[i] * .2; rf[i] = clamp01(.3 + l * .5 + sc[i] * .25);
      }
      return { h, a, rf, str: .55, rl: .22, rh: .42 };
    },
    /* glossy signal red with fine orange peel, chips + edge scuffs showing grey metal */
    paint_red(N) {
      const r = rng(331), f = fbm(N, 4, 3, 332), peel = fbm(N, 64, 2, 333, .7), chip = new Float32Array(N * N), scr = new Float32Array(N * N), b = hx(0xD3202A);
      for (let k = 0; k < 70; k++) stamp(N, chip, r() * N | 0, r() * N | 0, .7 + r() * 1.6, .55 + r() * .45, 'max');
      for (let k = 0; k < 30; k++) { let x = r() * N, y = r() * N, ang = r() * 6.28, l = 8 + r() * 30; for (let s = 0; s < l; s++) { x += Math.cos(ang); y += Math.sin(ang); scr[(((y | 0) % N + N) % N) * N + (((x | 0) % N + N) % N)] = .5 + r() * .5; } }
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) {
        const t = 1 + (f[i] - .5) * .1 + (peel[i] - .5) * .05; let rr = b[0] * t, gg = b[1] * t, bb = b[2] * t;
        const w = Math.max(chip[i], scr[i] * .55); if (w > 0) { rr += (150 - rr) * w; gg += (60 - gg) * w * .8 + w * 8; bb += (62 - bb) * w * .8 + w * 8; if (chip[i] > .8) { rr = 140; gg = 142; bb = 146; } }
        a[i * 3] = rr; a[i * 3 + 1] = gg; a[i * 3 + 2] = bb; h[i] = peel[i] * .35 - chip[i] * .3; rf[i] = clamp01(.28 + peel[i] * .2 + w * .5);
      }
      return { h, a, rf, str: .7, rl: .3, rh: .55 };
    },
    /* smooth trowelled light concrete; expansion joints on the tile border (tile = 3 m -> one joint every 3 m) */
    concrete_plaza(N) {
      const K = .82, base = hx(0xA7A6A3).map(v => v * K), jc = hx(0x8E8D8A).map(v => v * K), big = fbm(N, 3, 4, 341), mid = fbm(N, 10, 3, 342), fine = fbm(N, 96, 2, 343, .65), r = rng(344);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), agg = new Float32Array(N * N), crack = new Float32Array(N * N);
      for (let k = 0; k < N * N / 90; k++) { const v = r() < .5 ? .5 + r() * .5 : -.4 - r() * .5; agg[(r() * N | 0) * N + (r() * N | 0)] = v; }
      for (let c = 0; c < 2; c++) { let x = r() * N, y = r() * N, ang = r() * 6.28; for (let s = 0; s < 90; s++) { ang += (r() - .5) * .6; x += Math.cos(ang); y += Math.sin(ang); crack[(((y | 0) % N + N) % N) * N + (((x | 0) % N + N) % N)] = 1; } }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, d = Math.min(x + .5, N - x - .5, y + .5, N - y - .5), jm = 1 - sstep(.5, 2.6, d), jsh = 1 - sstep(2.6, 9, d);
        const stain = big[i] > .55 ? (big[i] - .55) * 2.4 : 0, trowel = (mid[i] - .5) * .07 + (big[i] - .5) * .05, t = 1 + trowel - stain * .09 + agg[i] * .04 + (fine[i] - .5) * .05 - jsh * .03 - crack[i] * .1;
        let rr = base[0] * t, gg = base[1] * t, bb = base[2] * t;
        rr += (jc[0] - rr) * jm; gg += (jc[1] - gg) * jm; bb += (jc[2] - bb) * jm; bb += 1; /* very slightly cool */
        a[i * 3] = rr; a[i * 3 + 1] = gg; a[i * 3 + 2] = bb; h[i] = fine[i] * .22 + agg[i] * .12 - jm * .9 - crack[i] * .5; rf[i] = clamp01(.62 + stain * .5 + fine[i] * .22 + jm * .2);
      }
      return { h, a, rf, str: 1.4, rl: .8, rh: 1 };
    },
    /* dark-stained wooden stair treads, boards run along x */
    stair_wood(N) {
      const n = 5, bw = N / n, r = rng(351), tone = []; for (let i = 0; i < n; i++) tone.push(r());
      const g = fbm2(N, 2, 128, 3, 352, .55), g2 = fbm2(N, 3, 40, 2, 353), fine = fbm(N, 96, 1, 354), b = hx(0x9A5A2E);
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, bi = (y / bw) | 0, fy = y % bw, gap = 1 - sstep(.8, 2.6, Math.min(fy + .5, bw - fy - .5)), gr = g[i] * .65 + g2[i] * .35;
        const t = .86 + (tone[bi] - .5) * .24 + (gr - .5) * .5 + (fine[i] - .5) * .1; /* worn lighter centre line of the tread */
        a[i * 3] = b[0] * t * (1 - gap * .62); a[i * 3 + 1] = b[1] * t * (1 - gap * .62); a[i * 3 + 2] = b[2] * t * (1 - gap * .55);
        h[i] = gr * .3 + fine[i] * .05 - gap * .9; rf[i] = clamp01(.55 + gr * .25 + gap * .35);
      }
      return { h, a, rf, str: 1.8, rl: .6, rh: .9 };
    },
    /* hot-dip galvanised scaffold steel: spangle cells */
    steel_galv(N) {
      const G = 7, cs = N / G, r = rng(361), px = [], py = [], tn = [];
      for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { px.push((i + .15 + r() * .7) * cs); py.push((j + .15 + r() * .7) * cs); tn.push(r()); }
      const f = fbm(N, 6, 3, 362), fine = fbm(N, 96, 2, 363, .6), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const ci = (x / cs) | 0, cj = (y / cs) | 0; let best = 1e9, bt = 0, d2 = 1e9;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const gi = (ci + di + G) % G, gj = (cj + dj + G) % G, k = gj * G + gi, wx = di + ci < 0 ? -N : (di + ci >= G ? N : 0), wy = dj + cj < 0 ? -N : (dj + cj >= G ? N : 0);
          const d = Math.hypot(x - (px[k] + wx), y - (py[k] + wy)); if (d < best) { d2 = best; best = d; bt = tn[k]; } else if (d < d2) d2 = d;
        }
        const i = y * N + x, edge = 1 - sstep(0, 1.6, d2 - best), t = 1 + (bt - .5) * .16 + (f[i] - .5) * .12 + (fine[i] - .5) * .05 - edge * .09;
        a[i * 3] = 182 * t; a[i * 3 + 1] = 187 * t; a[i * 3 + 2] = 193 * t; h[i] = bt * .15 + fine[i] * .08 - edge * .3; rf[i] = clamp01(.42 + (1 - bt) * .2 + fine[i] * .2);
      }
      return { h, a, rf, str: .8, rl: .36, rh: .6 };
    },
    /* white cloth weave (multiplied by the material tint) with soft folds */
    fabric_banner(N) {
      const f = fbm(N, 3, 3, 371), fo = fbm2(N, 2, 5, 2, 372), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), P = 4;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, u = Math.sin(x / P * 6.2832) * .5 + .5, v = Math.sin(y / P * 6.2832) * .5 + .5, over = ((x / P | 0) + (y / P | 0)) & 1, wv = over ? u * .7 + v * .3 : v * .7 + u * .3;
        const t = 236 + (f[i] - .5) * 12 + (fo[i] - .5) * 10 - (1 - wv) * 9; a[i * 3] = t; a[i * 3 + 1] = t; a[i * 3 + 2] = t; h[i] = wv * .5 + f[i] * .06; rf[i] = .86 + wv * .1;
      }
      return { h, a, rf, str: 1.6, rl: .85, rh: 1 };
    },
    /* dark glossy LED panel albedo (pixel grid); the emissive picture is built in texSet via emCanvas */
    led_screen(N) {
      const px = 4, h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), f = fbm(N, 8, 2, 381);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, gx = x % px, gy = y % px, led = (gx > 0 && gy > 0) ? 1 : 0, t = 12 + (f[i] - .5) * 3;
        a[i * 3] = t; a[i * 3 + 1] = t * 1.03; a[i * 3 + 2] = t * 1.2; h[i] = led * .5; rf[i] = led ? .16 : .5;
      }
      return { h, a, rf, str: .8, rl: .1, rh: .5, em: true };
    },
    /* conifer foliage: dense needle strokes, dark green #2F4A2E */
    pine_needles(N) {
      const c = canvas(N), x = c.getContext('2d'), r = rng(391), b = hx(0x2F4A2E);
      x.fillStyle = `rgb(${b[0] * .85 | 0},${b[1] * .85 | 0},${b[2] * .85 | 0})`; x.fillRect(0, 0, N, N);
      for (let k = 0; k < N * 9; k++) {
        const px = r() * N, py = r() * N, ang = r() * 6.28 * .35 + (r() < .5 ? 1.2 : 2.0), l = 5 + r() * 10, t = r(), cl = t < .3 ? .55 : t < .85 ? 1 : 1.5;
        x.strokeStyle = `rgba(${b[0] * cl + (t > .85 ? 12 : 0) | 0},${b[1] * cl + (t > .85 ? 22 : 0) | 0},${b[2] * cl | 0},.85)`; x.lineWidth = 1;
        for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { if ((px + ox < -20 || px + ox > N + 20) || (py + oy < -20 || py + oy > N + 20)) continue; x.beginPath(); x.moveTo(px + ox, py + oy); x.lineTo(px + ox + Math.cos(ang) * l, py + oy + Math.sin(ang) * l); x.stroke(); }
      }
      const d = x.getImageData(0, 0, N, N).data, h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) { a[i * 3] = d[i * 4]; a[i * 3 + 1] = d[i * 4 + 1]; a[i * 3 + 2] = d[i * 4 + 2]; h[i] = d[i * 4 + 1] / 255; rf[i] = .8 + h[i] * .2; }
      return { h, a, rf, str: 2, rl: .85, rh: 1 };
    },
    /* grey mountain rock with strata + cracks */
    rock_mountain(N) {
      const f = fbm2(N, 2, 7, 4, 401, .55), big = fbm(N, 4, 4, 402), fine = fbm(N, 64, 3, 403, .6), r = rng(404), crack = new Float32Array(N * N), b = hx(0x7D7F86);
      for (let c = 0; c < 9; c++) { let x = r() * N, y = r() * N, ang = r() * 6.28; for (let s = 0; s < 80; s++) { ang += (r() - .5) * .9; x += Math.cos(ang); y += Math.sin(ang); crack[(((y | 0) % N + N) % N) * N + (((x | 0) % N + N) % N)] = 1; } }
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) {
        const ridge = 1 - Math.abs(big[i] * 2 - 1), t = 1 + (f[i] - .5) * .32 + (fine[i] - .5) * .2 + (ridge - .5) * .12 - crack[i] * .3, warm = (f[i] - .5) * 10;
        a[i * 3] = b[0] * t + warm; a[i * 3 + 1] = b[1] * t + warm * .4; a[i * 3 + 2] = b[2] * t - warm * .4; h[i] = ridge * .5 + fine[i] * .35 + f[i] * .3 - crack[i] * .7; rf[i] = clamp01(.88 + fine[i] * .12);
      }
      return { h, a, rf, str: 3.2, rl: .85, rh: 1 };
    },
    /* fresh snow: bright white-blue, soft drifts, sparkle */
    snow(N) {
      const f = fbm(N, 3, 4, 411), fine = fbm(N, 96, 2, 412, .6), r = rng(413), sp = new Float32Array(N * N), b = hx(0xF4F6FA);
      for (let k = 0; k < N * N / 60; k++) sp[(r() * N | 0) * N + (r() * N | 0)] = .5 + r() * .5;
      const h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) {
        const sh = (1 - f[i]) * .08 + (fine[i] - .5) * .02, s = sp[i];
        a[i * 3] = clamp01(b[0] / 255 - sh * 1.15 + s * .02) * 255; a[i * 3 + 1] = clamp01(b[1] / 255 - sh * .8 + s * .02) * 255; a[i * 3 + 2] = clamp01(b[2] / 255 - sh * .4) * 255; h[i] = f[i] * .6 + fine[i] * .1 + s * .1; rf[i] = clamp01(.55 + fine[i] * .2 - s * .3);
      }
      return { h, a, rf, str: 1.2, rl: .55, rh: .8 };
    },
    /* dry golden grass #B8A06A with streaks and clumps */
    grass_dry(N) {
      const f = fbm(N, 5, 4, 421), s = fbm2(N, 24, 4, 3, 422, .6), fine = fbm(N, 128, 2, 423, .7), b = hx(0xB8A06A), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N);
      for (let i = 0; i < N * N; i++) {
        const t = 1 + (f[i] - .5) * .3 + (s[i] - .5) * .24 + (fine[i] - .5) * .14, gr = Math.max(0, f[i] - .62) * .6;
        a[i * 3] = b[0] * t - gr * 34; a[i * 3 + 1] = b[1] * t - gr * 8; a[i * 3 + 2] = b[2] * t - gr * 30; h[i] = s[i] * .5 + fine[i] * .5; rf[i] = .92 + fine[i] * .08;
      }
      return { h, a, rf, str: 2, rl: .9, rh: 1 };
    },
    /* turquoise lake: colour + tileable ripple normal */
    water_lake(N) {
      const f = fbm(N, 4, 4, 431), w = new Float32Array(N * N), h = new Float32Array(N * N), a = new Float32Array(N * N * 3), rf = new Float32Array(N * N), b = hx(0x4FB3BF), K = 6.2832 / N;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const i = y * N + x, v = Math.sin((x * 3 + y * 1) * K) * .5 + Math.sin((x * -2 + y * 5) * K + 1.3) * .5 + Math.sin((x * 7 + y * 4) * K + 2.1) * .3 + Math.sin((x * 11 - y * 9) * K) * .2;
        h[i] = v * .35 + f[i] * .5; const t = 1 + (f[i] - .5) * .12 + v * .03; a[i * 3] = b[0] * t; a[i * 3 + 1] = b[1] * t; a[i * 3 + 2] = b[2] * t; rf[i] = .35 + f[i] * .3;
      }
      return { h, a, rf, str: 2.6, rl: .04, rh: .14 };
    }
  });

  /* LED screen picture (emissive map): ESP gradient + our own wordmark, drawn once on a 512x256 canvas, LED dot grid on top */
  function ledCanvas() {
    const W = 512, Hh = 256, c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, W, Hh); g.addColorStop(0, '#1d5fd0'); g.addColorStop(.55, '#12a8c8'); g.addColorStop(1, '#ff7a1a'); x.fillStyle = g; x.fillRect(0, 0, W, Hh);
    x.fillStyle = 'rgba(255,255,255,.12)'; for (let i = -4; i < 12; i++) { x.beginPath(); x.moveTo(i * 64, Hh); x.lineTo(i * 64 + 70, 0); x.lineTo(i * 64 + 100, 0); x.lineTo(i * 64 + 30, Hh); x.fill(); }
    x.fillStyle = '#e41f2b'; x.fillRect(0, Hh - 44, W, 14); x.fillStyle = '#fff';
    x.font = '900 86px Rubik, Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('ESP', W / 2, 92);
    x.font = '800 34px Rubik, Arial, sans-serif'; x.fillText('E-SCOOTER PARK', W / 2, 158); x.font = '700 22px Rubik, Arial, sans-serif'; x.fillStyle = 'rgba(255,255,255,.85)'; x.fillText('SUMMIT PARK', W / 2, 198);
    x.fillStyle = 'rgba(0,0,0,.42)'; for (let i = 0; i < W; i += 4) x.fillRect(i, 0, 1, Hh); for (let j = 0; j < Hh; j += 4) x.fillRect(0, j, W, 1); /* LED pixel grid */
    return c;
  }

  const SIZE = { asphalt: 512, concrete: 512, skatepark_concrete: 512, paver: 512, brick: 512, plaster: 256, metal_painted: 256, steel: 256, aluminium: 256, chrome: 256, metal_plate: 256, wood_planks: 512, grass: 256, dirt: 256, rubber: 256, plastic: 256, grain: 256,
    ramp_wood: 512, ramp_side: 512, coping_steel: 256, paint_red: 256, concrete_plaza: 512, stair_wood: 512, steel_galv: 256, fabric_banner: 256, led_screen: 256, pine_needles: 256, rock_mountain: 512, snow: 256, grass_dry: 256, water_lake: 256 };

  const R2 = { ramp_wood: 1, ramp_side: 1, coping_steel: 1, paint_red: 1, concrete_plaza: 1, stair_wood: 1, steel_galv: 1, fabric_banner: 1, led_screen: 1, pine_needles: 1, rock_mountain: 1, snow: 1, grass_dry: 1, water_lake: 1 };
  /* world metres covered by ONE texture repeat (geometry UV = metres / tileM). Default for round-2 recipes 2.44 m (2 plywood sheets). */
  const TILE = { ramp_wood: 2.44, ramp_side: 2.44, coping_steel: 1, paint_red: 1, concrete_plaza: 3.0, stair_wood: 1, steel_galv: 1, fabric_banner: 2.44, led_screen: 1, pine_needles: 1.5, rock_mountain: 6, snow: 4, grass_dry: 4, water_lake: 8 };

  /* one cached texture set per recipe: {map, normal, rough} */
  function texSet(kind) {
    if (texCache[kind]) return texCache[kind];
    const N = SIZE[kind] || 256, rc = RECIPES[kind](N), set = {};
    if (rc.a) {
      const c = canvas(N), x = c.getContext('2d'), id = x.createImageData(N, N), d = id.data;
      for (let i = 0; i < N * N; i++) { d[i * 4] = rc.a[i * 3]; d[i * 4 + 1] = rc.a[i * 3 + 1]; d[i * 4 + 2] = rc.a[i * 3 + 2]; d[i * 4 + 3] = 255; }
      x.putImageData(id, 0, 0); set.map = toTex(c, true, R2[kind] ? 4 : 8);
    }
    set.normal = toTex(normalFromHeight(rc.h, N, rc.str), false, R2[kind] ? 4 : 8);
    set.rough = toTex(roughCanvas(rc.rf, N, rc.rl, rc.rh), false, 4);
    if (rc.em) { set.emissive = toTex(ledCanvas(), true, 4); set.emissive.wrapS = set.emissive.wrapT = T.ClampToEdgeWrapping; set.emissive.minFilter = T.LinearMipmapLinearFilter; }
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
    skatepark_concrete: ['skatepark_concrete', 0xffffff, .72, 0, 4, .6],
    /* round 2: repeat 1 = TILE metres (geometry UVs in metres / tileM) */
    ramp_wood: ['ramp_wood', 0xffffff, 1, 0, 1, 1], ramp_side: ['ramp_side', 0xffffff, 1, .25, 1, .8], coping_steel: ['coping_steel', 0xffffff, 1, .85, 1, .5],
    paint_red: ['paint_red', 0xffffff, 1, .05, 1, .5], concrete_plaza: ['concrete_plaza', 0xffffff, 1, 0, 1, .8], stair_wood: ['stair_wood', 0xffffff, 1, 0, 1, .9],
    steel_galv: ['steel_galv', 0xffffff, 1, .8, 1, .5], fabric_banner: ['fabric_banner', 0xffffff, 1, 0, 1, .8], led_screen: ['led_screen', 0xffffff, 1, .35, 1, .4],
    pine_needles: ['pine_needles', 0xffffff, 1, 0, 1, .6], rock_mountain: ['rock_mountain', 0xffffff, 1, 0, 1, 1], snow: ['snow', 0xffffff, 1, 0, 1, .5],
    grass_dry: ['grass_dry', 0xffffff, 1, 0, 1, .6], water_lake: ['water_lake', 0xffffff, 1, .05, 1, .7]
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
      if (name === 'led_screen') { const s = texSet('led_screen'); m.emissive.setHex(0xffffff); m.emissiveMap = s.emissive; m.emissiveIntensity = 1.25; m.envMapIntensity = 1.2; }
      if (name === 'paint_red' || name === 'ramp_side') m.envMapIntensity = .9;
      if (name === 'coping_steel' || name === 'steel_galv') m.envMapIntensity = 1.3;
      if (name === 'water_lake') m.envMapIntensity = 1.5;
      if (name === 'snow') m.envMapIntensity = .5;
      if (name === 'pine_needles' || name === 'rock_mountain') m.vertexColors = true; /* kit geometry always carries a colour attribute (Builder) */
      if (TILE[name]) m.userData.tileM = TILE[name];
      if (name === 'glass') { m.transparent = true; m.opacity = .4; m.envMapIntensity = 1.6; }
      m.name = 'MATS.' + name;
      return (cache[name] = m);
    },
    /* metres per texture repeat for a round-2 material (geometry UV = metres / tileM); 2.44 for everything else */
    tileM(name) { return TILE[name] || 2.44; },
    /* cached clone sharing the textures, with its colour multiplied by hex (banners, flags, team colours). Never mutate the result. */
    tinted(name, hex) {
      const key = name + '#' + (hex >>> 0).toString(16); if (cache[key]) return cache[key];
      const m = this.get(name).clone(); m.color.multiply(new T.Color(hex)); m.name = 'MATS.' + key; return (cache[key] = m);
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
