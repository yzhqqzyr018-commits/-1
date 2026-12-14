/* Ride-able obstacles with EXACT physics surfaces.  Each feature is a height profile h(lx) (metres above the base
   level) extruded over a width; the mesh is sampled from the same function the physics reads, so what you see is what
   you ride.  Usage: WORLD.features.build({baseY, name, list}) -> {extraAt(x,z)}.
   Feature = {type, x, z, a, w, ...}  (x,z = start of the profile, a = heading of the profile axis in the x/z plane).
   OWNER: W2 World Designer. */
(function () {
  const T = THREE, W = window.WORLD, U = W.util;
  const TYPES = {
    kicker: f => { const H = f.h || 1.1, L = f.len || 4.5; return { len: L, fn: l => H * (.25 * (l / L) + .75 * (l / L) ** 2), mat: 'wood', lip: true, brk: [L] }; },
    landing: f => { const H = f.h || 1.1, L = f.len || 7; return { len: L, fn: l => H * (1 - l / L) ** 1.6, mat: 'wood', brk: [0] }; },
    qp: f => { const R = f.r || 4.6, th = f.th || .915, run = R * Math.sin(th), H = R * (1 - Math.cos(th)), deck = f.deck || 1.6;
      return { len: run + deck, fn: l => l < run ? R - Math.sqrt(R * R - l * l) : H, mat: 'conc', lip: run, brk: [run + deck], H }; },
    mini: f => { const R = f.r || 4.2, th = f.th || .915, run = R * Math.sin(th), H = R * (1 - Math.cos(th)), mid = f.mid || 8, deck = 1.4, L = deck + run + mid + run + deck;
      return { len: L, fn: l => { if (l < deck) return H; l -= deck; if (l < run) { const u = run - l; return R - Math.sqrt(R * R - u * u); } l -= run; if (l < mid) return 0; l -= mid; if (l < run) return R - Math.sqrt(R * R - l * l); return H; },
        mat: 'conc', coping: [deck, deck + run + mid + run], brk: [0, L], H }; },
    funbox: f => { const H = f.h || .9, r = f.ramp || 3.6, top = f.top || 4, L = r + top + r;
      return { len: L, fn: l => l < r ? H * l / r : l < r + top ? H : H * (L - l) / r, mat: 'conc', brk: [0, L], H, sideRail: true, top0: r, top1: r + top }; },
    ledge: f => { const H = f.h || .45; return { len: f.len || 8, fn: () => H, mat: 'conc', brk: [0, f.len || 8], H, edgeRails: true }; },
    stairs: f => { const n = f.n || 6, rise = f.rise || .17, tr = f.tread || .45, L = n * tr, up = f.up !== false;
      return { len: L + (f.top || 0), fn: l => { const i = Math.min(n, Math.floor(l / tr) + 1); return l >= L ? n * rise : i * rise; }, mat: 'conc', brk: Array.from({ length: n + 1 }, (_, i) => i * tr).concat([L + (f.top || 0)]), H: n * rise, stairsRail: true, rise, tr, n }; },
    box: f => { const H = f.h || .6; return { len: f.len || 5, fn: () => H, mat: 'conc', brk: [0, f.len || 5], H, edgeRails: true }; }
  };
  function build(o) {
    const feats = [], geos = { conc: [], wood: [], steel: [] }, base = o.baseY, group = o.group || (() => { const g = new T.Group(); g.name = o.name || 'Features'; sc.add(g); return g; })();
    const concTex = U.canvasTex(256, 256, (x, w, h) => { const r = lcg(55); x.fillStyle = '#9a9b97'; x.fillRect(0, 0, w, h); U.speckle(x, w, h, 3000, v => v < .5 ? '#b1b2ad' : '#7c7d79', .12, .4, r); x.strokeStyle = 'rgba(40,40,40,.45)'; x.lineWidth = 2; x.strokeRect(1, 1, w - 2, h - 2); });
    for (const spec of o.list) {
      const t = TYPES[spec.type](spec), a = spec.a || 0, ca = Math.cos(a), sa = Math.sin(a), w = spec.w || 5;
      const F = { x: spec.x, z: spec.z, ca, sa, w, len: t.len, fn: t.fn, r2: (t.len + w) * (t.len + w) / 4 + 1, cx: spec.x + ca * t.len / 2, cz: spec.z + sa * t.len / 2 }; feats.push(F);
      /* stations: every .25 m plus both sides of each discontinuity */
      const st = new Set(); for (let l = 0; l <= t.len + 1e-6; l += .25) st.add(+l.toFixed(3)); st.add(+t.len.toFixed(3)); for (const b of (t.brk || [])) { st.add(+Math.max(0, b - .002).toFixed(3)); st.add(+Math.min(t.len, b + .002).toFixed(3)); }
      const L = [...st].sort((p, q) => p - q), pos = [], uv = [], idx = [], hw = w / 2;
      const P = (l, lz, y) => [spec.x + ca * l - sa * lz, base + y, spec.z + sa * l + ca * lz];
      const add = (p, u, v) => { pos.push(...p); uv.push(u, v); return pos.length / 3 - 1; };
      /* top strip */
      let prev = null;
      for (const l of L) {
        const h = l >= t.len ? t.fn(t.len - 1e-4) : t.fn(l), i0 = add(P(l, -hw, h), 0, l * .5), i1 = add(P(l, hw, h), w * .5, l * .5);
        if (prev) idx.push(prev[0], prev[1], i0, prev[1], i1, i0); prev = [i0, i1];
      }
      const sideStrip = sd => { let pv = null; for (const l of L) { const h = l >= t.len ? t.fn(t.len - 1e-4) : t.fn(l), top = add(P(l, sd * hw, h), l * .5, 0), bot = add(P(l, sd * hw, -.05), l * .5, h * .5);
        if (pv) { if (sd > 0) idx.push(pv[0], pv[1], top, pv[1], bot, top); else idx.push(pv[0], top, pv[1], pv[1], top, bot); } pv = [top, bot]; } };
      sideStrip(-1); sideStrip(1);
      const cap = (l, h, flip) => { const a0 = add(P(l, -hw, h), 0, 0), a1 = add(P(l, hw, h), 1, 0), b0 = add(P(l, -hw, -.05), 0, 1), b1 = add(P(l, hw, -.05), 1, 1); if (flip) idx.push(a0, b0, a1, a1, b0, b1); else idx.push(a0, a1, b0, a1, b1, b0); };
      cap(0, t.fn(0), true); cap(t.len, t.fn(t.len - 1e-4), false);
      geos[t.mat].push(U.geo(pos, uv, idx));
      /* steel coping / lips / rails */
      const cyl = (l, y, len, r) => { const g = new T.CylinderGeometry(r, r, len, 8); g.rotateX(Math.PI / 2); g.rotateY(-a); const c = P(l, 0, y); g.translate(c[0], c[1], c[2]); geos.steel.push(g); };
      if (typeof t.lip === 'number') cyl(t.lip, t.H + .02, w, .05); else if (t.lip) cyl(t.len - .02, t.fn(t.len - .01) + .02, w, .05);
      if (t.coping) for (const l of t.coping) cyl(l, t.H + .02, w, .05);
      const rail = (a0, a1, id, kind) => { if (window.GAME && GAME.world) GAME.world.addRail({ a: a0, b: a1, id, kind: kind || 'rail' }); };
      if (t.edgeRails) for (const sd of [-1, 1]) { const p0 = P(.02, sd * hw, t.H), p1 = P(t.len - .02, sd * hw, t.H); rail(p0, p1, (spec.id || spec.type) + '-e' + sd + '-' + feats.length, 'ledge'); const g = new T.BoxGeometry(t.len, .05, .07); g.rotateY(-a); const c = P(t.len / 2, sd * (hw - .03), t.H + .025); g.translate(c[0], c[1], c[2]); geos.steel.push(g); }
      if (t.sideRail) { /* handrail on the funbox top (visual posts + grindable rail 0.55 m above the deck) */
        const lz = hw - .5, p0 = P(t.top0 + .3, lz, t.H + .55), p1 = P(t.top1 - .3, lz, t.H + .55); rail(p0, p1, (spec.id || 'funbox') + '-rail' + feats.length, 'rail');
        const len = t.top1 - t.top0 - .6, g = new T.CylinderGeometry(.04, .04, len, 8); g.rotateZ(Math.PI / 2); g.rotateY(-a); const c = P((t.top0 + t.top1) / 2, lz, t.H + .55); g.translate(c[0], c[1], c[2]); geos.steel.push(g);
        for (const l of [t.top0 + .3, t.top1 - .3]) { const g2 = new T.CylinderGeometry(.04, .04, .55, 6); const c2 = P(l, lz, t.H + .275); g2.translate(c2[0], c2[1], c2[2]); geos.steel.push(g2); } }
      if (t.stairsRail) { /* handrail beside the stairs, sloped, grindable */
        for (const sd of [-1, 1]) { const p0 = P(.1, sd * (hw + .15), .95), p1 = P(t.n * t.tr - .1, sd * (hw + .15), t.H + .95); rail(p0, p1, (spec.id || 'stairs') + '-rail' + sd + '-' + feats.length, 'rail');
          const dl = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), g = new T.CylinderGeometry(.04, .04, dl, 8); const m = new T.Matrix4(); const up = new T.Vector3(0, 1, 0), dir = new T.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
          m.makeRotationFromQuaternion(new T.Quaternion().setFromUnitVectors(up, dir)); g.applyMatrix4(m); g.translate((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2); geos.steel.push(g);
          for (const l of [.1, t.n * t.tr - .1]) { const y = l < 1 ? .95 : t.H + .95, c2 = P(l, sd * (hw + .15), y / 2 - (l < 1 ? 0 : 0)), g2 = new T.CylinderGeometry(.04, .04, y, 6); g2.translate(c2[0], base + y / 2, c2[2]); geos.steel.push(g2); } } }
    }
    const mats = { conc: new T.MeshStandardMaterial({ map: concTex, roughness: .9 }), wood: new T.MeshStandardMaterial({ map: (typeof wood !== 'undefined' ? wood : null), color: 0xffd9a8, roughness: .8 }), steel: new T.MeshStandardMaterial({ color: 0xaab0b8, roughness: .35, metalness: .6 }) };
    for (const k of Object.keys(geos)) { if (!geos[k].length) continue;
      const list = geos[k].map(g => { let q = g; if (!q.index) { const n = q.attributes.position.count; q.setIndex([...Array(n).keys()]); } if (!q.attributes.uv) q.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2)); return q; });
      const m = new T.Mesh(U.mergeGeos(list), mats[k]); m.castShadow = true; m.receiveShadow = true; m.name = (o.name || 'Features') + '_' + k; group.add(m); }
    const extraAt = (x, z) => { let best = 0; for (let i = 0; i < feats.length; i++) { const f = feats[i], dx = x - f.cx, dz = z - f.cz; if (dx * dx + dz * dz > f.r2) continue;
      const px = x - f.x, pz = z - f.z, lx = px * f.ca + pz * f.sa, lz = -px * f.sa + pz * f.ca; if (lx < 0 || lx > f.len || lz < -f.w / 2 || lz > f.w / 2) continue; const h = f.fn(lx); if (h > best) best = h; } return best; };
    return { extraAt, feats, group };
  }
  W.features = { build, TYPES };
})();
