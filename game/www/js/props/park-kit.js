/* PROPS — "Summit Park" ramp & event kit (W10, round 2).
   Ramp kit (ride surfaces, each also described analytically by PROPS.physics):
     qp_wood {h:3.4, R:3, w:4.8, modules:1..3, deck:2.4, vert:.25}   origin = bottom tangent line, centred; the wall rises toward +Z, deck behind it
     halfpipe {h:2.2, R:2, w:6, flat:5, deck:1.2, vert:.2}           origin = centre of the flat bottom, walls at -Z and +Z
     rollin_tower {h:7, w:4, roll:9}                                 origin below the roll-in lip; deck at -Z, roll-in drops toward +Z
     spine {h:2.6, R:2.4, w:5}                                       origin = ridge centre; walls rise toward the centre from -Z and +Z
     kicker_wood {h:1.1, len:3, w:2.4}, bank {h:1.8, len:5, w:4, deck:1.2}   origin = bottom of the ramp, rising toward +Z
     ledge_red {len:3.5, h:.5, w:.6}, manual_pad {len:3.5, w:1.6, h:.3}      centred
     hubba {steps:5, len, w:.7} / stairs_set {steps:6, rise:.17, run:.32, w:4, rails:'both'|'left'|'right'|'none', kinked:false}
                                                                     origin = top edge of the stairs (z=0), steps descend toward +Z, podium behind (-Z)
     rail_flat_red {len:6, h:.45}, rail_kinked_red {len1:2.5, len2:3, drop:.8, len3:0, h:.45}   along X, centred
   Event kit: truss_arch {span:13, height:6.2}, scaffold_tower {h:10}, led_screen {w:9, h:5}, banner_pole {h:6, variant:0..3},
     event_tent {size:3}, grandstand {rows:5, w:8}, balloon {d:12}, pine_hi (3 LODs + billboard; use PROPS.instance).
   World-metre UVs: every textured part has UV = metres / PROPS.kit.TILE[key] (tile edge in metres), so pieces tile identically.
   TILE: ramp_wood 2.44, ramp_side 2.44, concrete_plaza 3, stair_wood 1, paint_red 1, steel_galv 1, coping_steel 1.
   Materials are looked up by name through the kit: ramp_wood, ramp_side, coping_steel, paint_red, concrete_plaza, stair_wood, steel_galv,
   fabric_banner, led_screen, pine_needles, rock_mountain, snow. window.MATS recipes (MATS.names() contains the name) win; otherwise the
   procedural canvas fallbacks below are used (generated once, cached). A MATS recipe must tile its map once per TILE metres (repeat 1).
   All ride pieces are lifted 1 cm (LIFT) above groundY so they never z-fight with the terrain; PROPS.physics includes the lift. */
(function () {
  const P = window.PROPS, K = P.kit, T = K.T, PI = Math.PI, at = K.at, TILE = K.TILE, LIFT = .01;
  const sq = Math.sqrt, abs = Math.abs;
  const rng = (seed) => { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };
  Object.assign(TILE, { ramp_wood: 2.44, ramp_side: 2.44, concrete_plaza: 3, stair_wood: 1, paint_red: 1, steel_galv: 1, coping_steel: 1, decal_esp: 1 });

  /* =============================== textures & materials =============================== */
  const tex = (key, w, h, draw) => K.canvasTex('pk_' + key, w, h, draw, { repeat: [1, 1] });
  const CAN = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  function woodTex() {
    return tex('wood', 512, 512, (x, w, h) => {
      const r = rng(11); x.fillStyle = '#C2652A'; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,170,90,.07)'; x.fillRect(0, 0, 256, h); x.fillStyle = 'rgba(90,30,0,.08)'; x.fillRect(256, 0, 256, h);
      for (let i = 0; i < 900; i++) {                                        // plywood grain, long streaks along the ride direction
        const px = r() * w, py = r() * h, len = 30 + r() * 220, d = r() < .5;
        x.strokeStyle = d ? `rgba(70,25,5,${.04 + r() * .08})` : `rgba(255,190,120,${.03 + r() * .06})`; x.lineWidth = .5 + r() * 1.6;
        x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 5, py + len); x.stroke();
      }
      for (let i = 0; i < 14; i++) { x.fillStyle = `rgba(60,20,0,${.03 + r() * .04})`; x.fillRect(r() * w, r() * h, 3 + r() * 6, 40 + r() * 150); }   // wheel scuffs
      x.fillStyle = '#8C4A20';                                               // panel seams every 1.22 m (u) / 2.44 m (v)
      for (const sx of [0, 256]) { x.fillRect(sx - 1.5, 0, 3, h); if (sx === 0) x.fillRect(w - 1.5, 0, 1.5, h); }
      x.fillRect(0, 0, w, 3); x.fillRect(0, h - 1.5, w, 1.5);
      x.fillStyle = 'rgba(255,205,150,.3)'; for (const sx of [2, 258]) x.fillRect(sx, 0, 1, h); x.fillRect(0, 3, w, 1);
      x.fillStyle = 'rgba(55,25,8,.85)';                                     // screws along the seams
      for (const sx of [0, 256]) for (let i = 0; i < 9; i++) for (const o of [-11, 11]) { x.beginPath(); x.arc((sx + o + w) % w, i * 58 + 10, 1.9, 0, 7); x.fill(); }
    });
  }
  function sideTex() {
    return tex('side', 512, 512, (x, w, h) => {
      const r = rng(5); x.fillStyle = '#3B3D42'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 5000; i++) { const g = r() < .5 ? 0 : 255; x.fillStyle = `rgba(${g},${g},${g},${.02 + r() * .05})`; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 3); }
      x.fillStyle = '#1f2125'; x.fillRect(0, 0, 3, h); x.fillRect(256, 0, 3, h); x.fillRect(0, 0, w, 3); x.fillRect(0, 256, w, 2);
      x.fillStyle = 'rgba(255,255,255,.07)'; x.fillRect(3, 0, 1, h); x.fillRect(259, 0, 1, h);
      x.fillStyle = 'rgba(15,15,18,.9)'; for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { x.beginPath(); x.arc(14 + (j % 2) * 228 + (i % 2) * 2, 20 + i * 62, 2.1, 0, 7); x.fill(); x.beginPath(); x.arc(270 + (j % 2) * 228, 20 + i * 62, 2.1, 0, 7); x.fill(); }
    });
  }
  function concreteTex() {
    return tex('concrete', 512, 512, (x, w, h) => {
      const r = rng(23); x.fillStyle = '#A7A6A3'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { const g = r() < .5 ? 0 : 255; x.fillStyle = `rgba(${g},${g},${g},${.025 + r() * .05})`; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
      for (let i = 0; i < 16; i++) {                                         // soft stains / wear
        const px = r() * w, py = r() * h, rr = 30 + r() * 90, g = x.createRadialGradient(px, py, 2, px, py, rr);
        g.addColorStop(0, r() < .5 ? 'rgba(70,64,56,.10)' : 'rgba(150,140,125,.09)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
      }
      x.strokeStyle = 'rgba(60,58,55,.35)'; x.lineWidth = .8;                // hairline cracks
      for (let i = 0; i < 3; i++) { let px = r() * w, py = r() * h; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 8; k++) { px += (r() - .3) * 28; py += (r() - .5) * 28; x.lineTo(px, py); } x.stroke(); }
      x.fillStyle = '#8E8D8A'; x.fillRect(0, 0, w, 3); x.fillRect(0, 0, 3, h); x.fillRect(w - 1.5, 0, 1.5, h); x.fillRect(0, h - 1.5, w, 1.5);   // expansion joints every 3 m
      x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(3, 3, w, 1); x.fillRect(3, 3, 1, h); x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(0, 4, w, 1);
    });
  }
  function stairTex() {
    return tex('stair', 256, 256, (x, w, h) => {
      const r = rng(7); x.fillStyle = '#9A5A2E'; x.fillRect(0, 0, w, h);
      for (let p = 0; p < 10; p++) {                                         // planks across the tread, 0.1 m wide
        const y0 = p * 25.6; x.fillStyle = `rgba(${r() < .5 ? '255,200,140' : '60,25,8'},${.05 + r() * .08})`; x.fillRect(0, y0, w, 25.6);
        x.fillStyle = 'rgba(50,22,6,.7)'; x.fillRect(0, y0, w, 1.6);
        for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(50,22,6,${.05 + r() * .1})`; x.lineWidth = .6; const gy = y0 + 2 + r() * 21, gx = r() * w; x.beginPath(); x.moveTo(gx, gy); x.lineTo(gx + 40 + r() * 120, gy + (r() - .5) * 2); x.stroke(); }
      }
    });
  }
  function redTex() {
    return tex('red', 256, 256, (x, w, h) => {
      const r = rng(31); x.fillStyle = '#D3202A'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { const g = r() < .5; x.fillStyle = g ? `rgba(255,120,110,${.03 + r() * .05})` : `rgba(80,0,0,${.03 + r() * .06})`; x.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
      for (let i = 0; i < 18; i++) { x.strokeStyle = `rgba(190,170,160,${.1 + r() * .25})`; x.lineWidth = .8; const px = r() * w, py = r() * h; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - .5) * 40, py + (r() - .5) * 8); x.stroke(); }   // worn scratches
    });
  }
  function bannerTex() {
    return K.canvasTex('pk_banner', 512, 512, (x, w, h) => {
      const D = [['#D3202A', '#FFFFFF', '#1c1d20'], ['#F4F4F2', '#D3202A', '#D3202A'], ['#2B2D33', '#FFFFFF', '#2AB7C4'], ['#E8791E', '#FFFFFF', '#2B2D33']], r = rng(3);
      D.forEach((d, i) => {
        const x0 = i * 128; x.fillStyle = d[0]; x.fillRect(x0, 0, 128, h);
        x.fillStyle = d[2]; x.fillRect(x0, 0, 128, 14); x.fillRect(x0, h - 26, 128, 26); x.fillRect(x0 + 6, 20, 5, h - 52); x.fillRect(x0 + 117, 20, 5, h - 52);
        x.fillStyle = d[1]; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 92px Arial Black, Arial, sans-serif';
        ['E', 'S', 'P'].forEach((c, k) => x.fillText(c, x0 + 64, 96 + k * 98));
        x.save(); x.translate(x0 + 64, 410); x.rotate(-PI / 2); x.font = 'bold 20px Arial, sans-serif'; x.fillText('E-SCOOTER PARK', 0, 0); x.restore();
        x.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < h; y += 3) x.fillRect(x0, y, 128, 1);
      });
    });
  }
  function ledTex() {
    return K.canvasTex('pk_led', 512, 256, (x, w, h) => {
      x.fillStyle = '#05070b'; x.fillRect(0, 0, w, h);
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#16202e'); g.addColorStop(1, '#2a0d12'); x.fillStyle = g; x.fillRect(0, 0, w, h);
      x.fillStyle = '#D3202A'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 150px Arial Black, Arial, sans-serif'; x.fillText('ESP', w / 2, h * .46);
      x.fillStyle = '#ffffff'; x.font = 'bold 30px Arial, sans-serif'; x.fillText('E-SCOOTER PARK', w / 2, h * .8);
      x.fillStyle = '#2AB7C4'; for (let i = 0; i < 24; i++) { const hh = 6 + ((i * 37) % 28); x.fillRect(14 + i * 20, h - 10 - hh, 12, hh); }
      x.fillStyle = 'rgba(0,0,0,.35)'; for (let i = 0; i < w; i += 4) x.fillRect(i, 0, 1, h); for (let j = 0; j < h; j += 4) x.fillRect(0, j, w, 1);   // pixel lattice
    });
  }
  function decalTex() {
    return K.canvasTex('pk_decal', 1024, 256, (x, w, h) => {
      x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = 'bold 180px Arial Black, Arial, sans-serif';
      x.lineWidth = 14; x.strokeStyle = 'rgba(20,20,22,.9)'; x.strokeText('ESP', w * .33, h * .46); x.fillStyle = '#F4F4F2'; x.fillText('ESP', w * .33, h * .46);
      x.fillStyle = '#D3202A'; x.fillRect(w * .58, h * .26, 10, h * .42);
      x.font = 'bold 56px Arial, sans-serif'; x.fillStyle = '#F4F4F2'; x.textAlign = 'left'; x.fillText('E-SCOOTER', w * .6, h * .36); x.fillText('PARK', w * .6, h * .6);
      x.fillStyle = '#2AB7C4'; x.fillRect(w * .6, h * .76, w * .3, 8);
    });
  }
  function pineBBTex() {
    return K.canvasTex('pk_pinebb', 128, 256, (x, w, h) => {
      x.fillStyle = 'rgba(47,74,46,.01)'; x.fillRect(0, 0, w, h); const r = rng(9);
      x.fillStyle = '#3a2c20'; x.fillRect(w / 2 - 3, h * .8, 6, h * .2);
      for (let i = 0; i < 11; i++) {
        const t = i / 10, y = h * .06 + t * h * .74, ww = 14 + t * 48, hh = 38;
        x.fillStyle = i % 2 ? '#2f4a2e' : '#385a35'; x.beginPath(); x.moveTo(w / 2, y - hh * .6); x.lineTo(w / 2 + ww, y + hh * .5 + r() * 3); x.lineTo(w / 2 + ww * .4, y + hh * .35); x.lineTo(w / 2 - ww * .4, y + hh * .35); x.lineTo(w / 2 - ww, y + hh * .5 + r() * 3); x.closePath(); x.fill();
      }
      x.fillStyle = 'rgba(180,220,160,.12)'; for (let i = 0; i < 60; i++) x.fillRect(w / 2 + (r() - .5) * 60 * (.2 + (i / 60)), h * .08 + r() * h * .7, 2, 1);
    });
  }
  const fromMats = (name) => { try { const M = window.MATS; if (M && M.names && M.names().indexOf(name) >= 0) return M.get(name); } catch (e) { /* fallback */ } return null; };
  const def = (name, make) => K.lazyMat(name, () => { const m = fromMats(name) || make(); if (!m.name) m.name = 'PROPS.' + name; return m; });
  const S = (o) => new T.MeshStandardMaterial(o);
  def('ramp_wood', () => S({ map: woodTex(), color: 0xffffff, roughness: .58, metalness: 0 }));
  def('ramp_side', () => S({ map: sideTex(), color: 0xffffff, roughness: .72, metalness: 0 }));
  def('coping_steel', () => S({ color: 0x8C9095, roughness: .3, metalness: .9 }));
  def('paint_red', () => S({ map: redTex(), color: 0xffffff, roughness: .38, metalness: .12 }));
  def('concrete_plaza', () => S({ map: concreteTex(), color: 0xffffff, roughness: .9, metalness: 0 }));
  def('stair_wood', () => S({ map: stairTex(), color: 0xffffff, roughness: .72, metalness: 0 }));
  def('steel_galv', () => S({ color: 0x9aa1a8, roughness: .42, metalness: .8 }));
  def('fabric_banner', () => S({ map: bannerTex(), color: 0xffffff, roughness: .86, metalness: 0 }));
  def('led_screen', () => { const m = S({ color: 0x0b0d12, emissive: 0xffffff, emissiveMap: ledTex(), emissiveIntensity: 1.15, roughness: .35, metalness: .1 }); return m; });
  def('pine_needles', () => S({ color: 0xffffff, vertexColors: true, roughness: .93, metalness: 0 }));
  def('rock_mountain', () => S({ color: 0xffffff, vertexColors: true, roughness: .96, metalness: 0, flatShading: true }));
  def('snow', () => S({ color: 0xF4F6FA, roughness: .82, metalness: 0 }));
  def('decal_esp', () => S({ map: decalTex(), transparent: true, roughness: .6, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  def('tent_fabric', () => S({ color: 0xffffff, vertexColors: true, roughness: .86, metalness: 0, side: T.DoubleSide }));
  def('balloon_fabric', () => S({ color: 0xffffff, vertexColors: true, roughness: .7, metalness: 0 }));
  def('pine_bb', () => S({ map: pineBBTex(), color: 0xffffff, vertexColors: true, roughness: .95, metalness: 0, alphaTest: .5, side: T.DoubleSide }));

  /* =============================== geometry helpers =============================== */
  const UP = new T.Vector3(0, 1, 0), _q = new T.Quaternion(), _d = new T.Vector3(), _mid = new T.Vector3(), _one = new T.Vector3(1, 1, 1), _sc = new T.Vector3();
  /* emitter: every part is added through the piece matrix `base`, UVs in metres */
  function E(b, base) {
    const e = {
      b, base,
      W(g, key, m, mode, tint) { b.addW(g, key, m ? base.clone().multiply(m) : base, mode || 'box', tint); },
      box(key, sx, sy, sz, x, y, z, ry) { e.W(new T.BoxGeometry(sx, sy, sz), key, at(x, y, z, 0, ry || 0, 0)); },
      tube(key, p, q, r, seg) {
        _d.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); const L = _d.length(); if (L < 1e-6) return; _d.divideScalar(L);
        _q.setFromUnitVectors(UP, _d); _mid.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
        e.W(new T.CylinderGeometry(r, r, 1, seg || 8, 1, false), key, new T.Matrix4().compose(_mid, _q, _sc.set(1, L, 1)));
      },
      bar(key, p, q, sx, sy) {            // box of cross-section sx*sy running from p to q (keeps +Y up)
        const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (L < 1e-6) return;
        const m = new T.Matrix4().lookAt(new T.Vector3(p[0], p[1], p[2]), new T.Vector3(q[0], q[1], q[2]), UP);
        _q.setFromRotationMatrix(m); _mid.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2);
        e.W(new T.BoxGeometry(sx, sy, L), key, new T.Matrix4().compose(_mid, _q, _one));
      },
      cylX(key, r, len, x, y, z, seg) { e.W(new T.CylinderGeometry(r, r, len, seg || 10), key, at(x, y, z, 0, 0, PI / 2)); },
      sph(key, r, x, y, z, ws, hs) { e.W(new T.SphereGeometry(r, ws || 8, hs || 6), key, at(x, y, z)); }
    };
    return e;
  }
  /* ruled surface over X (x0..x1) following a (z,y) profile; uv = (x metres, arc length metres) */
  function strip(pts, x0, x1, v0) {
    const n = pts.length, pos = [], uv = [], idx = []; let v = v0 || 0;
    for (let i = 0; i < n; i++) {
      if (i) v += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      pos.push(x0, pts[i][1], pts[i][0], x1, pts[i][1], pts[i][0]); uv.push(x0, v, x1, v);
    }
    for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  const arcLen = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
  /* a panel: (z,y) polygon extruded along X by d, its outer face at xEnd (panel spans xEnd-d..xEnd) */
  function panel(poly, d, xEnd) {
    const s = new T.Shape(); poly.forEach((q, i) => i ? s.lineTo(q[0], q[1]) : s.moveTo(q[0], q[1]));
    const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }); g.rotateY(-PI / 2); g.translate(xEnd, 0, 0); return g;
  }
  function decal(e, side, zc, yc, wd, ht, xo) {   // ESP decal on a vertical side face, readable from outside
    const g = new T.PlaneGeometry(wd, ht); g.rotateY(side > 0 ? PI / 2 : -PI / 2); g.translate(side * xo, yc, zc); e.W(g, 'decal_esp', null, 'geom');
  }
  /* uv-mapped quad (banner atlas column `col` of 4), hanging in the XY plane at z, optional ripple */
  function bannerQuad(e, col, wd, ht, cx, cy, cz, ry, ripple) {
    const sx = 3, sy = ripple ? 10 : 1, g = new T.PlaneGeometry(wd, ht, sx, sy), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { if (ripple) p.setZ(i, Math.sin(p.getY(i) * 2.1 + p.getX(i) * 3) * ripple * (.4 + .6 * (.5 - p.getY(i) / ht))); uv.setX(i, (col + uv.getX(i)) / 4); }
    g.computeVertexNormals();
    for (let k = 0; k < 2; k++) e.b.add(g.clone(), 'fabric_banner', e.base.clone().multiply(at(cx, cy, cz, 0, (ry || 0) + k * PI, 0)).multiply(at(0, 0, .004)));   // two single-sided quads: text reads correctly from both sides
  }
  /* geometry with its own per-vertex colours kept (Builder.add takes a single tint) */
  function addC(b, g, key, m) {
    if (g.index) { const ng = g.toNonIndexed(); g = ng; }
    const P0 = b.parts[key], before = P0 ? P0.col.length : 0; b.add(g, key, m);
    const P1 = b.parts[key], ca = g.attributes.color; let o = before;
    for (let i = 0; i < ca.count; i++) { P1.col[o++] = ca.getX(i); P1.col[o++] = ca.getY(i); P1.col[o++] = ca.getZ(i); }
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  const seg = (lod, hi, lo) => (lod ? lo : hi);
  const RED = 0xD3202A;


  /* =============================== quarter-pipe family =============================== */
  const qpP = (o) => {
    const h = o.h || 3.4, R = o.R || 3, w = o.w || 4.8, m = Math.max(1, Math.min(3, o.modules || 1)), D = o.deck == null ? 2.4 : o.deck, vert = o.vert == null ? .25 : o.vert;
    const Rc = Math.min(R, h - vert); return { h, R, w, m, W: w * m, D, Rc, vz: h - Rc, vert };
  };
  const hpP = (o) => { const p = qpP({ h: o.h || 2.2, R: o.R || 2, w: o.w || 6, deck: o.deck == null ? 1.2 : o.deck, vert: o.vert == null ? .2 : o.vert }); p.flat = o.flat || 5; return p; };
  const spP = (o) => { const p = qpP({ h: o.h || 2.6, R: o.R || 2.4, w: o.w || 5, deck: 0, vert: .2 }); p.t = .1; p.D = 0; return p; };
  const curvePts = (Rc, n) => { const c = []; for (let i = 0; i <= n; i++) { const t = i / n, a = (1 - (1 - t) * (1 - t)) * PI / 2;   /* denser toward the near-vertical top */ c.push([Rc * Math.sin(a), Rc - Rc * Math.cos(a)]); } return c; };
  const qpY = (Rc, z) => Rc - sq(Math.max(0, Rc * Rc - z * z));

  /* one wall in its own frame: bottom tangent line at z=0, wall rises toward +z, deck behind. mode 'qp' | 'half' | 'spine' */
  function qpWall(e, p, lod, mode) {
    const { W, Rc, h } = p, hx = W / 2, D = mode === 'spine' ? p.t : p.D, n = seg(lod, 30, 10), curve = curvePts(Rc, n);
    const ride = curve.concat([[Rc, h]]);
    e.W(strip(ride, -hx, hx, 0), 'ramp_wood', null, 'geom');
    if (D > 0) e.W(strip([[Rc, h], [Rc + D, h]], -hx, hx, arcLen(ride)), 'ramp_wood', null, 'geom');
    e.cylX('coping_steel', .045, W + .08, 0, h, Rc, seg(lod, 14, 8));
    if (!lod) { e.box('coping_steel', W, .05, .05, 0, h - .06, Rc - .035); for (const sx of [-1, 1]) e.cylX('coping_steel', .052, .02, sx * (hx + .05), h, Rc, 12); }
    const poly = curve.concat([[Rc, h], [Rc + D, h], [Rc + D, 0]]);
    for (const sx of [-1, 1]) e.W(panel(poly, .05, sx > 0 ? hx + .05 : -hx), 'ramp_side');
    if (!lod) {
      const nr = Math.max(1, Math.round(W / 1.2));
      for (let i = 1; i < nr; i++) e.W(panel(poly, .045, -hx + i * W / nr + .0225), 'ramp_side');
    }
    if (D > 0.3 && mode !== 'spine') {
      const zb = Rc + D;
      e.box('ramp_side', W, .38, .05, 0, h - .19, zb + .025);
      if (!lod) { e.box('ramp_side', W, .14, .09, 0, .3, zb - .06); e.box('ramp_side', W, .14, .09, 0, h * .55, zb - .06); }
      railing(e, p, lod, mode === 'qp');
      if (mode === 'qp') backStair(e, p, lod);
      decal(e, 1, Rc + D / 2, h * .5, Math.min(2, D * .85), Math.min(2, D * .85) * .26, hx + .054); decal(e, -1, Rc + D / 2, h * .5, Math.min(2, D * .85), Math.min(2, D * .85) * .26, hx + .004);
    }
  }
  const stairGap = (p) => [p.W / 2 - 1.4, p.W / 2 - .1];
  function railing(e, p, lod, gap) {
    const { W, Rc, h, D } = p, hx = W / 2, zb = Rc + D - .05, H = 1.05, r = .022, s = seg(lod, 8, 5), x0 = -hx + .06, x1 = hx - .06, g = gap ? stairGap(p) : null;
    const post = (x, z) => { e.tube('paint_red', [x, h, z], [x, h + H, z], r * 1.15, s); if (!lod) e.box('paint_red', .12, .012, .12, x, h + .006, z); };
    const run = (xa, xb, z) => {
      const L = xb - xa, n = Math.max(1, Math.ceil(L / 1.3));
      for (let i = 0; i <= n; i++) post(xa + L * i / n, z);
      e.tube('paint_red', [xa, h + H, z], [xb, h + H, z], r, s); if (!lod) e.tube('paint_red', [xa, h + H * .52, z], [xb, h + H * .52, z], r * .8, s);
    };
    if (g) { run(x0, g[0], zb); post(g[1], zb); e.tube('paint_red', [g[1], h + H, zb], [g[1], h + H, zb - .01], r, s); } else run(x0, x1, zb);
    for (const sx of [-1, 1]) {
      const x = sx * (hx - .06), za = Rc + .15, n = Math.max(1, Math.ceil((zb - za) / 1.3));
      for (let i = 0; i < n; i++) post(x, za + (zb - za) * i / n);
      e.tube('paint_red', [x, h + H, za], [x, h + H, zb], r, s); if (!lod) e.tube('paint_red', [x, h + H * .52, za], [x, h + H * .52, zb], r * .8, s);
    }
  }
  function backStair(e, p, lod) {
    const { W, Rc, h, D } = p, hx = W / 2, zb = Rc + D, g = stairGap(p), sx = (g[0] + g[1]) / 2, sw = .9, n = Math.max(4, Math.round(h / .22)), rise = h / n, run = .27;
    for (let i = 1; i <= n; i++) e.box('ramp_wood', sw, .04, run + .02, sx, h - i * rise - .02, zb + (i - .5) * run);
    for (const o of [-1, 1]) e.tube('ramp_side', [sx + o * (sw / 2 + .02), h - .05, zb], [sx + o * (sw / 2 + .02), 0, zb + n * run], .035, 5);
    if (!lod) for (const o of [-1, 1]) { const x = sx + o * (sw / 2 + .06); e.tube('paint_red', [x, h + .85, zb + .1], [x, .85, zb + n * run + .1], .02, 6); }
  }
  /* physics of one wall in its owner's frame: X = x, Z = sg*z_w + off */
  function wallPhys(p, sg, off, mode, id) {
    const { W, Rc, h, D } = p, hx = W / 2, Dk = mode === 'spine' ? p.t : D, out = { surfaces: [], colliders: [], rails: [] };
    const zr = (Z) => sg * (Z - off);
    out.surfaces.push({ id: id + 'qp', kind: mode === 'spine' ? 'spine' : 'qp', mat: 'wood', cx: 0, cz: sg * Rc / 2 + off, r: Math.hypot(hx, Rc / 2) + .6,
      h: (x, Z) => { const z = zr(Z); return abs(x) <= hx && z >= 0 && z <= Rc ? LIFT + qpY(Rc, z) : null; },
      tr: { ox: 0, oz: off, dx: 0, dz: sg, y0: LIFT, R: Rc, lipY: LIFT + h, vert: p.vz, len: W } });
    if (Dk > 0 && mode !== 'spine') out.surfaces.push({ id: id + 'deck', kind: 'deck', mat: 'wood', cx: 0, cz: sg * (Rc + Dk / 2) + off, r: Math.hypot(hx, Dk / 2) + .5,
      h: (x, Z) => { const z = zr(Z); return abs(x) <= hx && z > Rc && z <= Rc + Dk ? LIFT + h : null; } });
    out.rails.push({ a: [-hx, LIFT + h + .045, sg * Rc + off], b: [hx, LIFT + h + .045, sg * Rc + off], kind: 'coping', id: id + 'coping' });
    const tiers = [[0, .5], [.5, .8], [.8, 1]];
    for (const sx of [-1, 1]) for (const t of tiers) {
      const za = Rc * t[0], zb = Rc * t[1];
      out.colliders.push({ shape: 'box', x: sx * (hx + .03), z: sg * (za + zb) / 2 + off, hw: .06, hd: (zb - za) / 2 + .02, top: LIFT + qpY(Rc, zb) + .02, tag: 'qp-side' });
    }
    if (mode !== 'spine' && D > .3) {
      out.colliders.push({ shape: 'box', x: 0, z: sg * (Rc + .05 + (D - .05) / 2) + off, hw: hx, hd: (D - .05) / 2, top: LIFT + h, tag: 'qp-under-deck' });
      const top = LIFT + h + 1.05, zb = Rc + D - .05;
      out.colliders.push({ shape: 'box', x: 0, z: sg * zb + off, hw: hx, hd: .04, top, tag: 'deck-rail' });
      for (const sx of [-1, 1]) out.colliders.push({ shape: 'box', x: sx * (hx - .06), z: sg * (Rc + D / 2) + off, hw: .04, hd: D / 2, top, tag: 'deck-rail' });
    }
    return out;
  }
  const merge = (...a) => { const o = { surfaces: [], colliders: [], rails: [] }; a.forEach(x => { o.surfaces.push(...x.surfaces); o.colliders.push(...x.colliders); o.rails.push(...x.rails); }); return o; };

  P.register('qp_wood', (b, o, lod) => { qpWall(E(b, at(0, LIFT, 0)), qpP(o), lod, 'qp'); }, { shape: 'box', w: 4.8, d: 5.4, h: 3.4, solid: true });
  P.registerPhysics('qp_wood', (o) => wallPhys(qpP(o), 1, 0, 'qp', ''));

  P.register('halfpipe', (b, o, lod) => {
    const p = hpP(o), f = p.flat, hx = p.W / 2;
    qpWall(E(b, at(0, LIFT, -f / 2, 0, PI, 0)), p, lod, 'half'); qpWall(E(b, at(0, LIFT, f / 2)), p, lod, 'half');
    E(b, at(0, LIFT, 0)).W(strip([[-f / 2, 0], [f / 2, 0]], -hx, hx, 0), 'ramp_wood', null, 'geom');
  }, { shape: 'box', w: 6, d: 9, h: 2.2, solid: true });
  P.registerPhysics('halfpipe', (o) => {
    const p = hpP(o), f = p.flat, hx = p.W / 2, a = wallPhys(p, -1, -f / 2, 'half', 'A:'), b = wallPhys(p, 1, f / 2, 'half', 'B:');
    const fl = { surfaces: [{ id: 'flat', kind: 'flat', mat: 'wood', cx: 0, cz: 0, r: Math.hypot(hx, f / 2) + .5, h: (x, z) => abs(x) <= hx && abs(z) <= f / 2 ? LIFT : null }], colliders: [], rails: [] };
    return merge(a, b, fl);
  });

  P.register('spine', (b, o, lod) => {
    const p = spP(o), off = p.Rc + p.t;
    qpWall(E(b, at(0, LIFT, -off)), p, lod, 'spine'); qpWall(E(b, at(0, LIFT, off, 0, PI, 0)), p, lod, 'spine');
    const e = E(b, at(0, LIFT, 0)); const hx = p.W / 2;
    decal(e, 1, 0, p.h * .3, 1.6, .42, hx + .054); decal(e, -1, 0, p.h * .3, 1.6, .42, hx + .004);
  }, { shape: 'box', w: 5, d: 5.2, h: 2.6, solid: true });
  P.registerPhysics('spine', (o) => { const p = spP(o), off = p.Rc + p.t; return merge(wallPhys(p, 1, -off, 'spine', 'A:'), wallPhys(p, -1, off, 'spine', 'B:')); });

  /* =============================== roll-in tower =============================== */
  const rtP = (o) => {
    const h = o.h || 7, w = o.w || 4, L = o.roll || 9, Rb = Math.min(o.Rb || 6, L * .55), dk = o.deck || Math.max(4, w);
    let lo = .02, hi = 1.5;                                                  // straight slope angle so that the profile (slope + tangent arc) drops exactly h over L
    const f = (a) => (L - Rb * Math.sin(a)) * Math.tan(a) + Rb * (1 - Math.cos(a)) - h;
    for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (f(m) < 0) lo = m; else hi = m; }
    const th = (lo + hi) / 2, Ls = L - Rb * Math.sin(th);
    return { h, w, L, Rb, dk, th, Ls };
  };
  const rtY = (p, z) => z <= p.Ls ? p.h - z * Math.tan(p.th) : p.Rb - sq(Math.max(0, p.Rb * p.Rb - (z - p.L) * (z - p.L)));
  function rtProfile(p, lod) {
    const pts = [[0, p.h], [p.Ls, rtY(p, p.Ls)]], n = seg(lod, 22, 8);
    for (let i = 1; i <= n; i++) { const z = p.Ls + (p.L - p.Ls) * i / n; pts.push([z, rtY(p, z)]); }
    return pts;
  }
  P.register('rollin_tower', (b, o, lod) => {
    const p = rtP(o), e = E(b, at(0, LIFT, 0)), { h, w, L, dk } = p, hx = w / 2, prof = rtProfile(p, lod);
    e.W(strip(prof, -hx, hx, dk), 'ramp_wood', null, 'geom'); e.W(strip([[-dk, h], [0, h]], -hx, hx, 0), 'ramp_wood', null, 'geom');
    e.box('ramp_side', w, .14, dk, 0, h - .075, -dk / 2);                   // deck underside
    e.box('ramp_side', w + .1, .3, .06, 0, h - .15, -dk - .03);
    e.box('steel_galv', w, .05, .1, 0, h - .02, .02);                        // steel roll-in lip
    const poly = [[0, 0], [0, h]].concat(prof.slice(1));
    for (const sx of [-1, 1]) e.W(panel(poly, .05, sx > 0 ? hx + .05 : -hx), 'ramp_side');
    if (!lod) for (let i = 1; i < 3; i++) e.W(panel(poly, .045, -hx + i * w / 3 + .02), 'ramp_side');
    decal(e, 1, L * .5, rtY(p, L * .5) * .5 + .3, 2.2, .57, hx + .054); decal(e, -1, L * .5, rtY(p, L * .5) * .5 + .3, 2.2, .57, hx + .004);
    // scaffold legs, ledgers, cross bracing
    const lx = hx - .12, z0 = -.14, z1 = -dk + .14, s = seg(lod, 8, 5), lv = Math.max(2, Math.ceil(h / 1.8)), dh = h / lv;
    for (const x of [-lx, lx]) for (const z of [z0, z1]) e.tube('steel_galv', [x, 0, z], [x, h - .1, z], .055, s);
    for (let i = 1; i <= lv; i++) {
      const y = i * dh - (i === lv ? .12 : 0);
      for (const z of [z0, z1]) e.tube('steel_galv', [-lx, y, z], [lx, y, z], .035, s);
      for (const x of [-lx, lx]) e.tube('steel_galv', [x, y, z0], [x, y, z1], .035, s);
      const y0 = (i - 1) * dh;
      if (!lod || i % 2) {
        e.tube('steel_galv', [-lx, y0, z0], [lx, y, z0], .022, 4); e.tube('steel_galv', [lx, y0, z1], [-lx, y, z1], .022, 4);
        e.tube('steel_galv', [-lx, y0, z0], [-lx, y, z1], .022, 4); e.tube('steel_galv', [lx, y0, z1], [lx, y, z0], .022, 4);
      }
    }
    for (const x of [-lx, lx]) e.box('steel_galv', .26, .02, .26, x, .01, z0), e.box('steel_galv', .26, .02, .26, x, .01, z1);
    // ladder at the back
    const lzz = -dk - .22, top = h + 1.05;
    for (const x of [-.24, .24]) { e.tube('steel_galv', [x, 0, lzz], [x, top, lzz], .028, 6); e.tube('steel_galv', [x, .5, lzz], [x, .5, z1 - .1], .02, 4); e.tube('steel_galv', [x, h - .6, lzz], [x, h - .6, z1 - .1], .02, 4); }
    for (let y = .3; y < top - .1; y += .3) e.tube('steel_galv', [-.24, y, lzz], [.24, y, lzz], .016, 4);
    // deck railing (red): back with ladder gap, both sides; the lip side stays open
    const H = 1.1, r = .024, post = (x, z) => { e.tube('paint_red', [x, h, z], [x, h + H, z], r * 1.2, s); if (!lod) e.box('paint_red', .12, .012, .12, x, h + .006, z); };
    const rail = (a, c) => { e.tube('paint_red', [a[0], h + H, a[1]], [c[0], h + H, c[1]], r, s); if (!lod) e.tube('paint_red', [a[0], h + H * .5, a[1]], [c[0], h + H * .5, c[1]], r * .8, s); };
    const bz = -dk + .05;
    post(-hx + .06, bz); post(-.4, bz); post(.4, bz); post(hx - .06, bz); rail([-hx + .06, bz], [-.4, bz]); rail([.4, bz], [hx - .06, bz]);
    for (const sx of [-1, 1]) { const x = sx * (hx - .06); for (let i = 0; i < 4; i++) post(x, bz + (-.05 - bz) * i / 3); post(x, -.05); rail([x, bz], [x, -.05]); }
    // banners hanging on the side rails
    bannerQuad(e, 0, 2.2, .9, hx + .035, h + .55, -dk / 2, PI / 2); bannerQuad(e, 2, 2.2, .9, -hx - .035, h + .55, -dk / 2, -PI / 2);
    if (!lod) { e.tube('steel_galv', [-.5, h + H, bz - .02], [-.5, h + H + 1.6, bz - .02], .03, 6); bannerQuad(e, 1, .7, 1.4, -.5 + .36, h + H + .85, bz - .02, 0, .03); }
  }, { shape: 'box', w: 4, d: 13, h: 7, solid: true });
  P.registerPhysics('rollin_tower', (o) => {
    const p = rtP(o), { h, w, L, dk } = p, hx = w / 2, out = { surfaces: [], colliders: [], rails: [] };
    out.surfaces.push({ id: 'deck', kind: 'deck', mat: 'wood', cx: 0, cz: -dk / 2, r: Math.hypot(hx, dk / 2) + .5, h: (x, z) => abs(x) <= hx && z >= -dk && z <= 0 ? LIFT + h : null });
    out.surfaces.push({ id: 'roll', kind: 'roll', mat: 'wood', cx: 0, cz: L / 2, r: Math.hypot(hx, L / 2) + .6, h: (x, z) => abs(x) <= hx && z > 0 && z <= L ? LIFT + rtY(p, z) : null });
    const lx = hx - .12, top = LIFT + h + 1.1;
    for (const x of [-lx, lx]) for (const z of [-.14, -dk + .14]) out.colliders.push({ shape: 'circle', x, z, r: .1, top: LIFT + h - .05, tag: 'tower-leg' });
    const n = 6;
    for (const sx of [-1, 1]) for (let i = 0; i < n; i++) { const za = L * i / n, zb = L * (i + 1) / n; out.colliders.push({ shape: 'box', x: sx * (hx + .03), z: (za + zb) / 2, hw: .06, hd: (zb - za) / 2 + .02, top: LIFT + rtY(p, za) + .02, tag: 'roll-side' }); }
    out.colliders.push({ shape: 'box', x: 0, z: -dk + .05, hw: hx, hd: .04, top, tag: 'deck-rail' });
    for (const sx of [-1, 1]) out.colliders.push({ shape: 'box', x: sx * (hx - .06), z: -dk / 2, hw: .04, hd: dk / 2, top, tag: 'deck-rail' });
    return out;
  });

  /* =============================== kicker / bank =============================== */
  const kkP = (o) => ({ h: o.h || 1.1, len: o.len || 3, w: o.w || 2.4 });
  const kkY = (p, z) => { const Rk = (p.len * p.len + p.h * p.h) / (2 * p.h); return Rk - sq(Math.max(0, Rk * Rk - z * z)); };
  P.register('kicker_wood', (b, o, lod) => {
    const p = kkP(o), e = E(b, at(0, LIFT, 0)), hx = p.w / 2, n = seg(lod, 20, 8), pts = [];
    for (let i = 0; i <= n; i++) { const z = p.len * i / n; pts.push([z, kkY(p, z)]); }
    e.W(strip(pts, -hx, hx, 0), 'ramp_wood', null, 'geom');
    const poly = pts.concat([[p.len, 0]]);
    for (const sx of [-1, 1]) e.W(panel(poly, .05, sx > 0 ? hx + .05 : -hx), 'ramp_side');
    e.box('ramp_side', p.w, p.h - .02, .05, 0, (p.h - .02) / 2, p.len + .025);
    e.box('coping_steel', p.w, .05, .09, 0, p.h - .015, p.len - .04);
    if (!lod) { const nr = Math.max(1, Math.round(p.w / 1.0)); for (let i = 1; i < nr; i++) e.W(panel(poly, .04, -hx + i * p.w / nr + .02), 'ramp_side'); decal(e, 1, p.len * .55, p.h * .22, .9, .23, hx + .054); decal(e, -1, p.len * .55, p.h * .22, .9, .23, hx + .004); }
  }, { shape: 'box', w: 2.4, d: 3, h: 1.1, solid: true });
  P.registerPhysics('kicker_wood', (o) => {
    const p = kkP(o), hx = p.w / 2, out = { surfaces: [], colliders: [], rails: [] };
    out.surfaces.push({ id: 'kicker', kind: 'kicker', mat: 'wood', cx: 0, cz: p.len / 2, r: Math.hypot(hx, p.len / 2) + .5, h: (x, z) => abs(x) <= hx && z >= 0 && z <= p.len ? LIFT + kkY(p, z) : null });
    out.colliders.push({ shape: 'box', x: 0, z: p.len + .05, hw: hx, hd: .06, top: LIFT + p.h, tag: 'kicker-back' });
    for (const sx of [-1, 1]) for (const t of [[0, .6], [.6, 1]]) out.colliders.push({ shape: 'box', x: sx * (hx + .03), z: p.len * (t[0] + t[1]) / 2, hw: .06, hd: p.len * (t[1] - t[0]) / 2, top: LIFT + kkY(p, p.len * t[1]) + .02, tag: 'kicker-side' });
    return out;
  });
  const bkP = (o) => ({ h: o.h || 1.8, len: o.len || 5, w: o.w || 4, deck: o.deck == null ? 1.2 : o.deck });
  const bkY = (p, z) => { const t = Math.max(0, Math.min(1, z / p.len)); return p.h * smooth(t); };
  P.register('bank', (b, o, lod) => {
    const p = bkP(o), e = E(b, at(0, LIFT, 0)), hx = p.w / 2, n = seg(lod, 22, 8), pts = [];
    for (let i = 0; i <= n; i++) { const z = p.len * i / n; pts.push([z, bkY(p, z)]); }
    e.W(strip(pts, -hx, hx, 0), 'ramp_wood', null, 'geom'); e.W(strip([[p.len, p.h], [p.len + p.deck, p.h]], -hx, hx, arcLen(pts)), 'ramp_wood', null, 'geom');
    const poly = pts.concat([[p.len + p.deck, p.h], [p.len + p.deck, 0]]);
    for (const sx of [-1, 1]) e.W(panel(poly, .05, sx > 0 ? hx + .05 : -hx), 'ramp_side');
    e.box('ramp_side', p.w, p.h, .05, 0, p.h / 2, p.len + p.deck + .025);
    e.box('coping_steel', p.w, .05, .06, 0, p.h - .015, p.len + p.deck - .03);
    if (!lod) { const nr = Math.max(1, Math.round(p.w / 1.2)); for (let i = 1; i < nr; i++) e.W(panel(poly, .045, -hx + i * p.w / nr + .02), 'ramp_side'); decal(e, 1, p.len * .6, p.h * .3, 1.2, .31, hx + .054); decal(e, -1, p.len * .6, p.h * .3, 1.2, .31, hx + .004); }
  }, { shape: 'box', w: 4, d: 6.2, h: 1.8, solid: true });
  P.registerPhysics('bank', (o) => {
    const p = bkP(o), hx = p.w / 2, out = { surfaces: [], colliders: [], rails: [] };
    out.surfaces.push({ id: 'bank', kind: 'bank', mat: 'wood', cx: 0, cz: p.len / 2, r: Math.hypot(hx, p.len / 2) + .5, h: (x, z) => abs(x) <= hx && z >= 0 && z <= p.len ? LIFT + bkY(p, z) : null });
    out.surfaces.push({ id: 'deck', kind: 'deck', mat: 'wood', cx: 0, cz: p.len + p.deck / 2, r: Math.hypot(hx, p.deck / 2) + .5, h: (x, z) => abs(x) <= hx && z > p.len && z <= p.len + p.deck ? LIFT + p.h : null });
    out.colliders.push({ shape: 'box', x: 0, z: p.len + p.deck + .05, hw: hx, hd: .06, top: LIFT + p.h, tag: 'bank-back' });
    for (const sx of [-1, 1]) for (const t of [[0, .4], [.4, .7], [.7, 1]]) out.colliders.push({ shape: 'box', x: sx * (hx + .03), z: p.len * (t[0] + t[1]) / 2, hw: .06, hd: p.len * (t[1] - t[0]) / 2 + .02, top: LIFT + bkY(p, p.len * t[1]) + .02, tag: 'bank-side' });
    return out;
  });

  /* =============================== plaza: ledges, pad, stairs, hubba, rails =============================== */
  const ldP = (o) => ({ len: o.len || 3.5, h: o.h || .5, w: o.w || .6 });
  P.register('ledge_red', (b, o, lod) => {
    const p = ldP(o), e = E(b, at(0, LIFT, 0)), { len, h, w } = p, hx = len / 2, hz = w / 2;
    e.box('concrete_plaza', len, h, w, 0, h / 2, 0);
    if (!lod) { e.box('concrete_plaza', len + .1, .06, w + .1, 0, .03, 0); }
    for (const s of [-1, 1]) {                                               // long edges: top flange + side flange (red angle iron)
      e.box('paint_red', len, .012, .05, 0, h + .006, s * (hz - .025)); e.box('paint_red', len, .05, .012, 0, h - .025, s * (hz + .006));
      e.box('paint_red', .05, .012, w, s * (hx - .025), h + .006, 0); e.box('paint_red', .012, .05, w, s * (hx + .006), h - .025, 0);
    }
    if (!lod) for (let i = 0; i < 5; i++) for (const sg of [-1, 1]) e.box('coping_steel', .028, .028, .012, -hx + .3 + i * (len - .6) / 4, h - .025, sg * (hz + .013));
  }, { shape: 'box', w: 3.5, d: .7, h: .5, solid: true });
  P.registerPhysics('ledge_red', (o) => {
    const { len, h, w } = ldP(o), hx = len / 2, hz = w / 2, y = LIFT + h + .012, out = { surfaces: [], colliders: [], rails: [] };
    out.surfaces.push({ id: 'top', kind: 'box', mat: 'concrete', cx: 0, cz: 0, r: Math.hypot(hx, hz) + .3, h: (x, z) => abs(x) <= hx && abs(z) <= hz ? LIFT + h : null });
    out.colliders.push({ shape: 'box', x: 0, z: 0, hw: hx, hd: hz, top: LIFT + h, tag: 'ledge' });
    out.rails.push({ a: [-hx, y, -hz + .025], b: [hx, y, -hz + .025], kind: 'ledge', id: 'edgeL' }, { a: [-hx, y, hz - .025], b: [hx, y, hz - .025], kind: 'ledge', id: 'edgeR' });
    return out;
  });

  const mpP = (o) => ({ len: o.len || 3.5, w: o.w || 1.6, h: o.h || .3, bev: Math.min((o.len || 3.5) / 2 - .2, o.bevel || .7) });
  P.register('manual_pad', (b, o, lod) => {
    const p = mpP(o), e = E(b, at(0, LIFT, 0)), hx = p.len / 2, f = hx - p.bev, hz = p.w / 2;
    const g = K.extrude([[-hx, 0], [-f, p.h], [f, p.h], [hx, 0]], p.w); e.W(g, 'concrete_plaza');
    for (const s of [-1, 1]) { e.box('paint_red', f * 2, .012, .07, 0, p.h + .006, s * (hz - .035)); if (!lod) e.bar('paint_red', [-f, p.h + .006, s * (hz - .035)], [-hx + .02, .02, s * (hz - .035)], .07, .012); }
    if (!lod) for (const s of [-1, 1]) e.bar('paint_red', [f, p.h + .006, s * (hz - .035)], [hx - .02, .02, s * (hz - .035)], .07, .012);
  }, { shape: 'box', w: 3.5, d: 1.6, h: .3, solid: true });
  P.registerPhysics('manual_pad', (o) => {
    const p = mpP(o), hx = p.len / 2, f = hx - p.bev, hz = p.w / 2, out = { surfaces: [], colliders: [], rails: [] };
    out.surfaces.push({ id: 'pad', kind: 'box', mat: 'concrete', cx: 0, cz: 0, r: Math.hypot(hx, hz) + .3, h: (x, z) => abs(z) <= hz && abs(x) <= hx ? LIFT + p.h * Math.min(1, (hx - abs(x)) / p.bev) : null });
    out.colliders.push({ shape: 'box', x: 0, z: 0, hw: f, hd: hz, top: LIFT + p.h, tag: 'pad' });
    return out;
  });

  /* ---- stairs: stepped concrete body, wood-look treads, smooth physics slope along the nosings ---- */
  const stP = (o) => {
    const steps = Math.max(2, o.steps || 6), rise = o.rise || .17, run = o.run || .32, w = o.w || 4;
    return { steps, rise, run, w, H: steps * rise, Rs: steps * run, slope: rise / run, rails: o.rails == null ? 'both' : o.rails, kinked: !!o.kinked, railH: o.railH || .72, pd: o.podium == null ? 2.4 : o.podium };
  };
  const stepY = (p, z) => { if (z < 0) return p.H; const k = Math.floor(z / p.run) + 1; return Math.max(0, p.H - Math.min(k, p.steps) * p.rise); };
  function stairBody(e, p, lod, bw, pd) {
    const { steps, rise, run, w, H } = p, poly = [[-pd, 0], [-pd, H], [0, H]];
    for (let k = 1; k < steps; k++) { const y = H - k * rise - .03; poly.push([(k - 1) * run, y], [k * run, y]); }
    poly.push([(steps - 1) * run, 0]);
    e.W(panel(poly, bw, bw / 2), 'concrete_plaza');
    for (let k = 1; k < steps; k++) e.box('stair_wood', w, .03, run + .03, 0, H - k * rise - .015, (k - .5) * run + .015);
    e.box('stair_wood', w, .03, .12, 0, H - .015, .02);                      // top nosing plank
  }
  function chainRails(e, pts, post0, r, lod, key) {   // tube through pts + posts; pts = [x,y,z] polyline
    for (let i = 0; i < pts.length - 1; i++) e.tube('paint_red', pts[i], pts[i + 1], r, seg(lod, 8, 5));
    for (let i = 1; i < pts.length - 1; i++) e.sph('paint_red', r * 1.0, pts[i][0], pts[i][1], pts[i][2], 8, 6);
  }
  function stairRailPts(p, x) {   // grind line = tube axis
    const { H, Rs, railH } = p;
    return p.kinked ? [[x, H + railH, -1.0], [x, H + railH, 0], [x, railH, Rs], [x, railH, Rs + 1.0]] : [[x, H + railH, 0], [x, railH, Rs]];
  }
  const railXs = (p) => p.rails === 'both' ? [p.w / 2 + .12, -p.w / 2 - .12] : p.rails === 'left' ? [p.w / 2 + .12] : p.rails === 'right' ? [-p.w / 2 - .12] : [];
  function stairRails(e, p, lod) {
    for (const x of railXs(p)) {
      const pts = stairRailPts(p, x); chainRails(e, pts, 0, .03, lod);
      const zs = [], n = Math.max(2, Math.ceil(p.Rs / 1.3));
      if (p.kinked) zs.push(-1.0, -.4); zs.push(0); for (let i = 1; i < n; i++) zs.push(p.Rs * i / n); zs.push(p.Rs); if (p.kinked) zs.push(p.Rs + 1.0);
      for (const z of zs) {
        const ry = p.kinked && z <= 0 ? p.H + p.railH : p.kinked && z >= p.Rs ? p.railH : p.H - p.slope * z + p.railH, by = z < 0 ? p.H : z >= p.Rs ? 0 : stepY(p, Math.min(z, p.Rs - .001));
        e.tube('paint_red', [x, by, z], [x, ry, z], .02, seg(lod, 6, 4)); e.box('paint_red', .14, .012, .14, x, by + .006, z);
      }
    }
  }
  P.register('stairs_set', (b, o, lod) => {
    const p = stP(o), e = E(b, at(0, LIFT, 0)), bw = p.w + .5;
    stairBody(e, p, lod, bw, p.pd); stairRails(e, p, lod);
  }, { shape: 'box', w: 4.5, d: 4.5, h: 1.2, solid: true });
  const stairPhys = (p, id, cxo, bw) => {
    const hx = p.w / 2, out = { surfaces: [], colliders: [], rails: [] };
    out.surfaces.push({ id: id + 'stairs', kind: 'stairs', mat: 'concrete', cx: cxo, cz: p.Rs / 2, r: Math.hypot(hx, p.Rs / 2) + .5, h: (x, z) => abs(x - cxo) <= hx && z >= 0 && z <= p.Rs ? LIFT + p.H - p.slope * z : null });
    out.surfaces.push({ id: id + 'podium', kind: 'flat', mat: 'concrete', cx: cxo, cz: -p.pd / 2, r: Math.hypot(bw / 2, p.pd / 2) + .5, h: (x, z) => abs(x - cxo) <= bw / 2 && z >= -p.pd && z < 0 ? LIFT + p.H : null });
    out.colliders.push({ shape: 'box', x: cxo, z: -p.pd / 2 - .02, hw: bw / 2, hd: p.pd / 2 - .02, top: LIFT + p.H, tag: 'stairs-podium' });
    return out;
  };
  P.registerPhysics('stairs_set', (o) => {
    const p = stP(o), out = stairPhys(p, '', 0, p.w + .5);
    for (const x of railXs(p)) {
      const pts = stairRailPts(p, x), nm = x > 0 ? 'L' : 'R';
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], f = (q) => [q[0], LIFT + q[1] + .03, q[2]];
        out.rails.push({ a: f(a), b: f(b), kind: 'rail', id: nm + i, chain: nm, i });
      }
    }
    return out;
  });

  /* ---- hubba: ledge running down beside a stair set ---- */
  const hbP = (o) => {
    const p = stP({ steps: o.steps || 5, rise: o.rise, run: o.run, w: o.sw || 2.4, rails: 'none', podium: 1.6 });
    p.lw = o.w || .7; p.c = o.c || .45; const tot = o.len || (p.Rs + 2.4); p.lead = Math.max(.4, (tot - p.Rs) / 2); p.tail = p.lead; return p;
  };
  const hbY = (p, z) => z <= 0 ? p.H + p.c : z <= p.Rs ? p.H + p.c - p.slope * z : p.c;
  P.register('hubba', (b, o, lod) => {
    const p = hbP(o), e = E(b, at(0, LIFT, 0)), x0 = p.w / 2, xe = x0 + p.lw;
    stairBody(e, p, lod, p.w, p.pd);
    const poly = [[-p.lead, 0], [-p.lead, p.H + p.c], [0, p.H + p.c], [p.Rs, p.c], [p.Rs + p.tail, p.c], [p.Rs + p.tail, 0]];
    e.W(panel(poly, p.lw, xe), 'concrete_plaza');
    for (const x of [x0 + .025, xe - .025]) {
      e.bar('paint_red', [x, p.H + p.c + .006, -p.lead], [x, p.H + p.c + .006, 0], .05, .012);
      e.bar('paint_red', [x, p.H + p.c + .006, 0], [x, p.c + .006, p.Rs], .05, .012);
      e.bar('paint_red', [x, p.c + .006, p.Rs], [x, p.c + .006, p.Rs + p.tail], .05, .012);
    }
    e.bar('paint_red', [x0 - .006, p.H + p.c - .025, -p.lead], [x0 - .006, p.H + p.c - .025, 0], .012, .05);
    e.bar('paint_red', [x0 - .006, p.H + p.c - .025, 0], [x0 - .006, p.c - .025, p.Rs], .012, .05);
    e.bar('paint_red', [x0 - .006, p.c - .025, p.Rs], [x0 - .006, p.c - .025, p.Rs + p.tail], .012, .05);
  }, { shape: 'box', w: 3.2, d: 5.5, h: 1.3, solid: true });
  P.registerPhysics('hubba', (o) => {
    const p = hbP(o), x0 = p.w / 2, xe = x0 + p.lw, xm = (x0 + xe) / 2, out = stairPhys(p, '', 0, p.w);
    out.surfaces.push({ id: 'ledge', kind: 'box', mat: 'concrete', cx: xm, cz: (p.Rs + p.tail - p.lead) / 2, r: Math.hypot(p.lw / 2, (p.Rs + p.lead + p.tail) / 2) + .4,
      h: (x, z) => x >= x0 && x <= xe && z >= -p.lead && z <= p.Rs + p.tail ? LIFT + hbY(p, z) : null });
    const n = 4; for (let i = 0; i < n; i++) { const za = p.Rs * i / n, zb = p.Rs * (i + 1) / n; out.colliders.push({ shape: 'box', x: xm, z: (za + zb) / 2, hw: p.lw / 2, hd: (zb - za) / 2, top: LIFT + hbY(p, za), tag: 'hubba' }); }
    out.colliders.push({ shape: 'box', x: xm, z: -p.lead / 2, hw: p.lw / 2, hd: p.lead / 2, top: LIFT + p.H + p.c, tag: 'hubba' }, { shape: 'box', x: xm, z: p.Rs + p.tail / 2, hw: p.lw / 2, hd: p.tail / 2, top: LIFT + p.c, tag: 'hubba' });
    const y = (v) => LIFT + v + .012;
    [[x0 + .025, 'in'], [xe - .025, 'out']].forEach(([x, nm]) => {
      const pts = [[x, y(p.H + p.c), -p.lead], [x, y(p.H + p.c), 0], [x, y(p.c), p.Rs], [x, y(p.c), p.Rs + p.tail]];
      for (let i = 0; i < 3; i++) out.rails.push({ a: pts[i], b: pts[i + 1], kind: 'ledge', id: nm + i, chain: nm, i });
    });
    return out;
  });

  /* ---- round red rails ---- */
  function railPosts(e, pts, r, lod) {
    for (let i = 0; i < pts.length - 1; i++) e.tube('paint_red', pts[i], pts[i + 1], r, seg(lod, 10, 6));
    for (const q of [pts[0], pts[pts.length - 1]]) e.sph('paint_red', r * 1.05, q[0], q[1], q[2], 8, 6);
    for (let i = 1; i < pts.length - 1; i++) e.sph('paint_red', r, pts[i][0], pts[i][1], pts[i][2], 8, 6);
    const ps = [];
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], c = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(c[0] - a[0], c[2] - a[2]) / 1.5)); for (let k = (i ? 1 : 0); k <= n; k++) ps.push([a[0] + (c[0] - a[0]) * k / n, a[1] + (c[1] - a[1]) * k / n, a[2] + (c[2] - a[2]) * k / n]); }
    for (const q of ps) { e.tube('paint_red', [q[0], .012, q[2]], [q[0], q[1], q[2]], r * .75, seg(lod, 8, 5)); e.box('paint_red', .2, .014, .16, q[0], .007, q[2]); }
  }
  const rfP = (o) => ({ len: o.len || 6, h: o.h || .45 });
  const RR = .032;
  P.register('rail_flat_red', (b, o, lod) => { const p = rfP(o); railPosts(E(b, at(0, LIFT, 0)), [[-p.len / 2, p.h, 0], [p.len / 2, p.h, 0]], RR, lod); }, { shape: 'box', w: 6, d: .25, h: .5, solid: true });
  P.registerPhysics('rail_flat_red', (o) => { const p = rfP(o), y = LIFT + p.h + RR;
    return { surfaces: [], colliders: [{ shape: 'box', x: 0, z: 0, hw: p.len / 2, hd: .06, top: LIFT + p.h + RR, tag: 'rail' }], rails: [{ a: [-p.len / 2, y, 0], b: [p.len / 2, y, 0], kind: 'rail', id: 'rail' }] }; });
  const rkP = (o) => ({ l1: o.len1 || 2.5, l2: o.len2 || 3, drop: o.drop || .8, l3: o.len3 || 0, h: o.h || .45 });
  const rkPts = (p) => { const T0 = p.l1 + p.l2 + p.l3, x0 = -T0 / 2, pts = [[x0, p.h + p.drop, 0], [x0 + p.l1, p.h + p.drop, 0], [x0 + p.l1 + p.l2, p.h, 0]]; if (p.l3 > 0) pts.push([x0 + T0, p.h, 0]); return pts; };
  P.register('rail_kinked_red', (b, o, lod) => { railPosts(E(b, at(0, LIFT, 0)), rkPts(rkP(o)), RR, lod); }, { shape: 'box', w: 6, d: .25, h: 1.3, solid: true });
  P.registerPhysics('rail_kinked_red', (o) => {
    const p = rkP(o), pts = rkPts(p), out = { surfaces: [], colliders: [], rails: [] };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = [pts[i][0], LIFT + pts[i][1] + RR, 0], c = [pts[i + 1][0], LIFT + pts[i + 1][1] + RR, 0];
      out.rails.push({ a, b: c, kind: 'rail', id: 'k' + i, chain: 'kink', i });
      out.colliders.push({ shape: 'box', x: (a[0] + c[0]) / 2, z: 0, hw: Math.abs(c[0] - a[0]) / 2, hd: .06, top: Math.max(a[1], c[1]), tag: 'rail' });
    }
    return out;
  });

  /* =============================== event & environment kit =============================== */
  /* square box truss from p to q: 4 chords + zig-zag lacing on 4 faces (lod: one solid box) */
  function truss(e, p, q, s, lod, key) {
    key = key || 'paint_red';
    const d = new T.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L = d.length(); d.divideScalar(L);
    if (lod) { e.bar(key, p, q, s, s); return; }
    const ref = abs(d.y) > .9 ? new T.Vector3(1, 0, 0) : UP, a = new T.Vector3().crossVectors(d, ref).normalize(), b2 = new T.Vector3().crossVectors(d, a).normalize();
    const pt = (t, ua, ub) => [p[0] + d.x * t + (a.x * ua + b2.x * ub) * s / 2, p[1] + d.y * t + (a.y * ua + b2.y * ub) * s / 2, p[2] + d.z * t + (a.z * ua + b2.z * ub) * s / 2];
    const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (const c of cs) e.tube(key, pt(0, c[0], c[1]), pt(L, c[0], c[1]), .032, 5);
    const n = Math.max(2, Math.round(L / (s * 1.05)));
    for (let f = 0; f < 4; f++) {
      const c0 = cs[f], c1 = cs[(f + 1) % 4];
      for (let j = 0; j < n; j++) { const t0 = L * j / n, t1 = L * (j + 1) / n; e.tube(key, j % 2 ? pt(t0, c1[0], c1[1]) : pt(t0, c0[0], c0[1]), j % 2 ? pt(t1, c0[0], c0[1]) : pt(t1, c1[0], c1[1]), .016, 4); }
    }
    for (let j = 0; j <= n; j += 2) { const t = L * j / n; for (let f = 0; f < 4; f++) { const c0 = cs[f], c1 = cs[(f + 1) % 4]; e.tube(key, pt(t, c0[0], c0[1]), pt(t, c1[0], c1[1]), .014, 4); } }
  }
  const arP = (o) => ({ span: Math.max(12, Math.min(14, o.span || 13)), H: o.height || 6.2, s: .6 });
  P.register('truss_arch', (b, o, lod) => {
    const p = arP(o), e = E(b, at(0, LIFT, 0)), hx = p.span / 2, H = p.H, s = p.s;
    for (const sx of [-1, 1]) {
      truss(e, [sx * hx, .1, 0], [sx * hx, H - s / 2, 0], s, lod);
      e.box('ramp_side', 1.3, .35, 1.3, sx * hx, .175, 0); e.box('steel_galv', .8, .03, .8, sx * hx, .36, 0);
      if (!lod) for (const q of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) e.box('steel_galv', .06, .06, .06, sx * hx + q[0] * .3, .39, q[1] * .3);
    }
    truss(e, [-hx - .35, H, 0], [hx + .35, H, 0], s, lod);
    e.box('ramp_side', 5.2, 1.15, .1, 0, H + .575 + s / 2, 0); e.box('paint_red', 5.3, .08, .14, 0, H + s / 2 + .04, 0);
    const g = new T.PlaneGeometry(4.6, 1.15); g.translate(0, H + .575 + s / 2, .056); e.W(g, 'decal_esp', null, 'geom'); const g2 = new T.PlaneGeometry(4.6, 1.15); g2.rotateY(PI); g2.translate(0, H + .575 + s / 2, -.056); e.W(g2, 'decal_esp', null, 'geom');
    if (!lod) { bannerQuad(e, 0, 1.0, 2.6, -hx + 1.3, H - 1.6, .02, 0, .04); bannerQuad(e, 2, 1.0, 2.6, hx - 1.3, H - 1.6, .02, 0, .04); for (const sx of [-1, 1]) e.tube('steel_galv', [sx * (hx - 1.3) - .5, H - s / 2 - .02, .02], [sx * (hx - 1.3) + .5, H - s / 2 - .02, .02], .02, 5); }
  }, { shape: 'box', w: 13, d: 1.4, h: 6.2, solid: true });
  P.registerPhysics('truss_arch', (o) => {
    const p = arP(o), hx = p.span / 2;
    return { surfaces: [], rails: [], colliders: [-1, 1].map(sx => ({ shape: 'box', x: sx * hx, z: 0, hw: .65, hd: .65, top: LIFT + p.H, tag: 'arch' })) };
  });

  /* scaffold tower with spotlights */
  const scP = (o) => ({ h: Math.max(8, Math.min(12, o.h || 10)), w: o.w || 2 });
  P.register('scaffold_tower', (b, o, lod) => {
    const p = scP(o), e = E(b, at(0, LIFT, 0)), { h, w } = p, hw = w / 2, lv = Math.round(h / 2), dh = h / lv, s = seg(lod, 6, 4);
    const cs = [[-hw, -hw], [hw, -hw], [hw, hw], [-hw, hw]];
    for (const c of cs) { e.tube('steel_galv', [c[0], 0, c[1]], [c[0], h, c[1]], .05, s); e.box('steel_galv', .3, .02, .3, c[0], .01, c[1]); }
    for (let i = 1; i <= lv; i++) {
      const y = i * dh;
      for (let f = 0; f < 4; f++) {
        const a = cs[f], c = cs[(f + 1) % 4]; e.tube('steel_galv', [a[0], y, a[1]], [c[0], y, c[1]], .032, 4);
        if (!lod || i % 2) e.tube('steel_galv', i % 2 ? [a[0], y - dh, a[1]] : [c[0], y - dh, c[1]], i % 2 ? [c[0], y, c[1]] : [a[0], y, a[1]], .022, 4);
      }
    }
    e.box('steel_galv', w + .5, .07, w + .5, 0, h, 0);                       // top platform
    e.box('steel_galv', w + .3, .05, w + .3, 0, h * .5, 0);
    const H = 1.0; for (const c of cs) e.tube('steel_galv', [c[0] * 1.12, h, c[1] * 1.12], [c[0] * 1.12, h + H, c[1] * 1.12], .025, 4);
    for (let f = 0; f < 4; f++) { const a = cs[f], c = cs[(f + 1) % 4]; e.tube('steel_galv', [a[0] * 1.12, h + H, a[1] * 1.12], [c[0] * 1.12, h + H, c[1] * 1.12], .025, 4); }
    // lamp rig: two rows of spotlight heads on the front + one on each side
    const lamp = (x, y, z, ry, tilt) => {
      const m = at(x, y, z, tilt, ry, 0);
      e.W(new T.BoxGeometry(.36, .3, .4), 'iron', m); const lens = new T.CylinderGeometry(.13, .13, .02, 10); lens.rotateX(PI / 2); lens.translate(0, 0, .21); e.W(lens, 'lamp', m);
      if (!lod) { e.W(new T.BoxGeometry(.04, .3, .04), 'iron', m.clone().multiply(at(-.2, .15, -.05))); e.W(new T.BoxGeometry(.04, .3, .04), 'iron', m.clone().multiply(at(.2, .15, -.05))); }
    };
    e.tube('steel_galv', [-hw * 1.12 - .1, h + H - .1, hw * 1.12 + .2], [hw * 1.12 + .1, h + H - .1, hw * 1.12 + .2], .035, 5);
    for (let i = 0; i < 4; i++) lamp(-.75 + i * .5, h + H - .35, hw * 1.12 + .28, 0, .35);
    if (!lod) { for (let i = 0; i < 3; i++) lamp(-.5 + i * .5, h + .55 + .0, hw * 1.12 + .28, 0, .3); lamp(hw * 1.12 + .28, h + H - .4, 0, PI / 2, .3); lamp(-hw * 1.12 - .28, h + H - .4, 0, -PI / 2, .3); }
    bannerQuad(e, 3, 1.0, 2.2, 0, h * .5 + 1.6, hw + .05, 0, .02);
    if (!lod) { for (let y = .35; y < h * .5; y += .35) e.tube('steel_galv', [-.25, y, hw + .22], [.25, y, hw + .22], .016, 4); for (const x of [-.25, .25]) e.tube('steel_galv', [x, 0, hw + .22], [x, h * .5 + .9, hw + .22], .024, 4); }
  }, { shape: 'box', w: 2.3, d: 2.3, h: 10, solid: true });
  P.registerPhysics('scaffold_tower', (o) => { const p = scP(o); return { surfaces: [], rails: [], colliders: [{ shape: 'box', x: 0, z: 0, hw: p.w / 2 + .1, hd: p.w / 2 + .1, top: LIFT + p.h, tag: 'tower' }] }; });

  /* LED screen on scaffold */
  const lsP = (o) => ({ w: o.w || 9, h: o.h || 5, leg: o.legH || 3 });
  P.register('led_screen', (b, o, lod) => {
    const p = lsP(o), e = E(b, at(0, LIFT, 0)), { w, h, leg } = p, cy = leg + h / 2, hx = w / 2;
    const g = new T.PlaneGeometry(w - .3, h - .3); g.translate(0, cy, .16); e.W(g, 'led_screen', null, 'geom');
    e.box('iron', w, h, .3, 0, cy, 0);                                       // cabinet
    const g2 = new T.PlaneGeometry(w - .3, h - .3); g2.translate(0, cy, .16); // (screen sits in front of the cabinet)
    for (const [sx, sy, px, py] of [[w, .22, 0, leg + h - .01], [w, .22, 0, leg + .01], [.22, h, -hx + .01, cy], [.22, h, hx - .01, cy]]) e.box('iron', sx, sy, .38, px, py, .02);
    e.box('paint_red', w + .1, .06, .42, 0, leg + h + .02, .02);
    for (const sx of [-1, 1]) {                                              // scaffold towers behind the panel
      const x = sx * (hx - .7), top = leg + h + .4, z0 = -.5, z1 = -1.5, s = seg(lod, 6, 4);
      for (const xx of [x - .5, x + .5]) for (const z of [z0, z1]) { e.tube('steel_galv', [xx, 0, z], [xx, top, z], .05, s); e.box('steel_galv', .28, .02, .28, xx, .01, z); }
      const lv = Math.ceil(top / 2);
      for (let i = 1; i <= lv; i++) { const y = Math.min(top, i * 2), y0 = (i - 1) * 2; for (const z of [z0, z1]) e.tube('steel_galv', [x - .5, y, z], [x + .5, y, z], .03, 4); for (const xx of [x - .5, x + .5]) e.tube('steel_galv', [xx, y, z0], [xx, y, z1], .03, 4);
        if (!lod) { e.tube('steel_galv', [x - .5, y0, z1], [x + .5, y, z1], .02, 4); e.tube('steel_galv', [x - .5, y0, z0], [x - .5, y, z1], .02, 4); } }
    }
    if (!lod) { e.tube('steel_galv', [-hx + .9, leg + .3, -.2], [hx - .9, leg + h - .3, -.2], .03, 5); e.tube('steel_galv', [hx - .9, leg + .3, -.2], [-hx + .9, leg + h - .3, -.2], .03, 5); }
    e.box('iron', w + 1.2, .08, 1.6, 0, .04, -1.0);                          // ballast sleeper
  }, { shape: 'box', w: 9, d: 2, h: 8, solid: true });
  P.registerPhysics('led_screen', (o) => { const p = lsP(o), hx = p.w / 2; return { surfaces: [], rails: [], colliders: [-1, 1].map(sx => ({ shape: 'box', x: sx * (hx - .7), z: -1, hw: .7, hd: .7, top: LIFT + p.leg + p.h, tag: 'led' })).concat([{ shape: 'box', x: 0, z: 0, hw: hx, hd: .2, top: LIFT + p.leg + p.h, tag: 'led-panel' }]) }; });

  /* banner pole */
  P.register('banner_pole', (b, o, lod) => {
    const h = o.h || 6, v = (o.variant || 0) & 3, e = E(b, at(0, LIFT, 0)), s = seg(lod, 8, 5);
    e.W(new T.CylinderGeometry(.045, .075, h, s), 'steel_galv', at(0, h / 2, 0)); e.box('steel_galv', .4, .03, .4, 0, .015, 0);
    e.tube('steel_galv', [0, h - .15, 0], [1.25, h - .15, 0], .025, 5); e.tube('steel_galv', [0, h - .15 - .6, 0], [1.2, h - .18, 0], .016, 4);
    e.sph('steel_galv', .06, 0, h + .02, 0, 6, 5);
    bannerQuad(e, v, 1.0, 3.6, .7, h - .15 - 1.82, 0, 0, lod ? 0 : .045);
    if (!lod) e.tube('steel_galv', [.2, h - .17, 0], [1.2, h - .17, 0], .02, 4);
  }, { shape: 'circle', w: .3, h: 6, solid: true });
  P.registerPhysics('banner_pole', (o) => ({ surfaces: [], rails: [], colliders: [{ shape: 'circle', x: 0, z: 0, r: .12, top: LIFT + (o.h || 6), tag: 'pole' }] }));

  /* pop-up event tent */
  P.register('event_tent', (b, o, lod) => {
    const z = o.size || 3, e = E(b, at(0, LIFT, 0)), hz = z / 2, eave = 2.35, peak = 3.2, val = .3, col = o.colors || [RED, 0xF2F2EE];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { e.tube('steel_galv', [sx * (hz - .04), 0, sz * (hz - .04)], [sx * (hz - .04), eave, sz * (hz - .04)], .028, 5); e.box('steel_galv', .16, .015, .16, sx * (hz - .04), .008, sz * (hz - .04)); }
    const ov = .25, c = [[-hz - ov, -hz - ov], [hz + ov, -hz - ov], [hz + ov, hz + ov], [-hz - ov, hz + ov]], cc = new T.Color();
    const tri = (pa, pb, pc, hex, shade) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute([...pa, ...pb, ...pc], 3)); cc.setHex(hex); cc.multiplyScalar(shade || 1); g.setAttribute('color', new T.Float32BufferAttribute([cc.r, cc.g, cc.b, cc.r, cc.g, cc.b, cc.r, cc.g, cc.b], 3)); g.computeVertexNormals(); addC(b, g, 'tent_fabric', e.base); };
    const apex = [0, peak, 0], N = 3;
    for (let f = 0; f < 4; f++) {                                            // 4 roof faces, each cut in 3 stripes alternating red / white
      const a = c[f], d = c[(f + 1) % 4], ea = [a[0], eave, a[1]], ed = [d[0], eave, d[1]];
      for (let k = 0; k < N; k++) { const t0 = k / N, t1 = (k + 1) / N, L = (t) => [ea[0] + (ed[0] - ea[0]) * t, eave, ea[2] + (ed[2] - ea[2]) * t], hex = (k + f) % 2 ? col[1] : col[0];
        tri(L(t0), L(t1), apex, hex, 1); if (k) { /* none */ } }
      for (let k = 0; k < N; k++) { const t0 = k / N, t1 = (k + 1) / N, hex = (k + f) % 2 ? col[1] : col[0]; const P0 = [ea[0] + (ed[0] - ea[0]) * t0, eave, ea[2] + (ed[2] - ea[2]) * t0], P1 = [ea[0] + (ed[0] - ea[0]) * t1, eave, ea[2] + (ed[2] - ea[2]) * t1]; tri(P0, [P0[0], eave - val, P0[2]], P1, hex, .9); tri(P1, [P0[0], eave - val, P0[2]], [P1[0], eave - val, P1[2]], hex, .9); }
    }
    if (!lod) {
      for (const sz of [-1, 1]) bannerQuad(e, 1, 1.2, .26, 0, eave - val / 2, sz * (hz + ov + .01), sz > 0 ? 0 : PI);
      for (const sx of [-1, 1]) bannerQuad(e, 2, 1.2, .26, sx * (hz + ov + .01), eave - val / 2, 0, sx > 0 ? PI / 2 : -PI / 2);
      const wall = (px, pz, w, ry) => { const g = new T.PlaneGeometry(w, eave - val); g.rotateY(ry); g.translate(px, (eave - val) / 2, pz); const cn = new T.Color(0x2B2D33), a = []; for (let i = 0; i < g.attributes.position.count; i++) a.push(cn.r, cn.g, cn.b); g.setAttribute('color', new T.Float32BufferAttribute(a, 3)); addC(b, g, 'tent_fabric', e.base); };
      wall(0, -hz + .05, z - .1, 0); wall(-hz + .05, 0, z - .1, PI / 2);
      e.box('white', 1.8, .05, .7, 0, .85, -hz + .55); for (const sx of [-1, 1]) e.tube('steel_galv', [sx * .8, 0, -hz + .55], [sx * .8, .85, -hz + .55], .02, 4);
    }
  }, { shape: 'box', w: 3.4, d: 3.4, h: 3.2, solid: true });
  P.registerPhysics('event_tent', (o) => { const z = o.size || 3; return { surfaces: [], rails: [], colliders: [{ shape: 'box', x: 0, z: 0, hw: z / 2, hd: z / 2, top: LIFT + 2.4, tag: 'tent' }] }; });

  /* grandstand (aluminium bleacher) */
  const gsP = (o) => ({ rows: Math.max(4, Math.min(6, o.rows || 5)), w: o.w || 8, rise: .42, run: .8 });
  P.register('grandstand', (b, o, lod) => {
    const p = gsP(o), e = E(b, at(0, LIFT, 0)), { rows, w, rise, run } = p, hx = w / 2, D = rows * run, Hh = rows * rise;
    if (lod) {   // low: stepped solid
      const poly = [[0, 0]]; for (let k = 1; k <= rows; k++) poly.push([(k - 1) * run, k * rise], [k * run, k * rise]); poly.push([D, 0]);
      e.W(panel(poly, w, hx), 'alu'); return;
    }
    for (let k = 1; k <= rows; k++) {
      const z0 = (k - 1) * run, y = k * rise;
      for (let i = 0; i < 3; i++) e.box('alu', w, .035, run / 3 - .012, 0, y - .0175, z0 + run * (i + .5) / 3);
      e.box('alu', w, rise - .035, .025, 0, y - rise / 2 - .02, z0 + .02);   // riser
      e.box('alu', w - .1, .025, .24, 0, y + .26, z0 + run - .3);            // seat back plank (low rail)
    }
    const nf = Math.max(2, Math.ceil(w / 2) + 1);
    for (let i = 0; i < nf; i++) {
      const x = -hx + .06 + (w - .12) * i / (nf - 1);
      e.tube('steel_galv', [x, 0, -.0], [x, Hh - .05, D - .05], .035, 6);
      for (let k = 1; k <= rows; k++) { const z = (k - .5) * run; e.tube('steel_galv', [x, 0, z], [x, k * rise - .05, z], .03, 5); e.tube('steel_galv', [x, k * rise - .05, (k - 1) * run + .05], [x, k * rise - .05, k * run - .05], .025, 4); }
      e.tube('steel_galv', [x, 0, D - .05], [x, Hh - .05, D - .05], .035, 5);
    }
    e.tube('steel_galv', [-hx + .05, .25, D - .05], [hx - .05, .25, D - .05], .025, 4);
    const rl = (x) => { e.tube('steel_galv', [x, 1.0, 0], [x, Hh + 1.0, D - .05], .025, 6); for (let k = 0; k <= rows; k += 2) { const z = Math.min(D - .05, k * run); e.tube('steel_galv', [x, 0, z], [x, Hh * z / D + 1.0, z], .025, 5); } };
    rl(-hx + .04); rl(hx - .04);
    e.tube('steel_galv', [-hx, Hh + 1.0, D - .05], [hx, Hh + 1.0, D - .05], .025, 6); e.tube('steel_galv', [-hx, Hh + .55, D - .05], [hx, Hh + .55, D - .05], .02, 5);
    for (let i = 0; i < 5; i++) e.tube('steel_galv', [-hx + w * i / 4, Hh, D - .05], [-hx + w * i / 4, Hh + 1.0, D - .05], .025, 5);
  }, { shape: 'box', w: 8, d: 4, h: 2.1, solid: true });
  P.registerPhysics('grandstand', (o) => { const p = gsP(o); return { surfaces: [], rails: [], colliders: [{ shape: 'box', x: 0, z: p.rows * p.run / 2, hw: p.w / 2, hd: p.rows * p.run / 2, top: LIFT + p.rows * p.rise, tag: 'grandstand' }] }; });

  /* hot-air balloon in ESP colours (origin = basket floor) */
  P.register('balloon', (b, o, lod) => {
    const d = o.d || 12, R = d / 2, Hh = d * 1.08, y0 = 3.4 * d / 12, nS = seg(lod, 24, 12), nR = seg(lod, 16, 8), e = E(b, at(0, 0, 0)), bx = d / 12;
    const pal = [RED, 0xF2F2EE, RED, 0xF2F2EE, 0x2B2D33, 0xF2F2EE], cc = new T.Color();
    const prof = []; for (let j = 0; j <= nR; j++) { const t = j / nR, a = t * PI, rr = R * Math.pow(Math.sin(a), .72) * (.5 + .5 * Math.min(1, t * 3.2)); prof.push([rr, y0 + Hh * (1 - Math.cos(a)) / 2]); }
    const pos = [], col = [];
    for (let i = 0; i < nS; i++) {
      const a0 = i / nS * PI * 2, a1 = (i + 1) / nS * PI * 2;
      for (let j = 0; j < nR; j++) {
        const t = (j + .5) / nR; let hex = pal[i % pal.length]; if (t > .44 && t < .5) hex = 0x2AB7C4; else if (t >= .5 && t < .56) hex = 0xF2F2EE; else if (t < .1) hex = 0x2B2D33;
        cc.setHex(hex); const sh = .78 + .22 * Math.cos((i + .5) / nS * PI * 2 - .8) * .8 + .12 * (1 - t); cc.multiplyScalar(sh);
        const A = [Math.cos(a0) * prof[j][0], prof[j][1], Math.sin(a0) * prof[j][0]], B = [Math.cos(a1) * prof[j][0], prof[j][1], Math.sin(a1) * prof[j][0]],
          C = [Math.cos(a0) * prof[j + 1][0], prof[j + 1][1], Math.sin(a0) * prof[j + 1][0]], D = [Math.cos(a1) * prof[j + 1][0], prof[j + 1][1], Math.sin(a1) * prof[j + 1][0]];
        pos.push(...A, ...C, ...B, ...B, ...C, ...D); for (let q = 0; q < 6; q++) col.push(cc.r, cc.g, cc.b);
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
    // smooth shading: recompute normals from the analytic sphere-ish direction
    const na = g.attributes.normal, pa = g.attributes.position; for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), yy = pa.getY(i) - (y0 + Hh * .48), z = pa.getZ(i), l = Math.hypot(x, yy * .6, z) || 1; na.setXYZ(i, x / l, yy * .6 / l, z / l); }
    addC(b, g, 'balloon_fabric', e.base);
    const bw = 1.1 * bx, bh = .95 * bx;
    e.box('woodDark', bw * 1.5, .08, bw * 1.5, 0, .04, 0); for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) e.box('woodDark', sx ? .06 : bw * 1.5, bh, sz ? .06 : bw * 1.5, sx * bw * .75, bh / 2, sz * bw * .75);
    e.box('woodDark', bw * 1.5 + .06, .07, bw * 1.5 + .06, 0, bh, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { e.tube('iron', [sx * bw * .75, bh, sz * bw * .75], [sx * bw * .3, y0 + .2, sz * bw * .3], .018 * bx, 4); e.tube('iron', [sx * bw * .3, y0 + .2, sz * bw * .3], [sx * prof[0][0] * .7, y0 + .02, sz * prof[0][0] * .7], .014 * bx, 4); }
    e.tube('iron', [0, bh + .1, 0], [0, y0 - .5 * bx, 0], .04 * bx, 6); e.W(new T.ConeGeometry(.2 * bx, .6 * bx, 8, 1, true), 'lampY', at(0, y0 - .25 * bx, 0, PI));
    if (!lod) { e.W(new T.CylinderGeometry(.16 * bx, .16 * bx, .5 * bx, 8), 'iron', at(0, y0 - .8 * bx, 0)); }
  }, { shape: 'circle', w: 1.8, h: 4, solid: false });

  /* =============================== pine_hi: 3 LODs (~1.5k / ~400 tris / billboard) =============================== */
  P.register('pine_hi', (b, o, lod) => {
    const e = E(b, at(0, 0, 0)), r = rng(o.seed || 5), base = new T.Color(0x2F4A2E), tmp = new T.Color(), br = new T.Color(0x4a3626);
    if (lod === 2) {
      for (const ry of [0, PI / 2]) { const g = new T.PlaneGeometry(3.6, 9.4); g.translate(0, 4.7, 0); g.rotateY(ry); b.add(g, 'pine_bb', null); }
      return;
    }
    const tiers = lod ? 8 : 14, N = lod ? 10 : 26, H = 9.0;
    // trunk
    const tr = new T.CylinderGeometry(.1, .3, 3.2, lod ? 5 : 8, 1, true).toNonIndexed(), tc = []; for (let i = 0; i < tr.attributes.position.count; i++) tc.push(br.r, br.g, br.b);
    tr.setAttribute('color', new T.Float32BufferAttribute(tc, 3)); addC(b, tr, 'pine_needles', at(0, 1.6, 0));
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), R0 = (2.0 * Math.pow(1 - t, .85) + .22) * (lod ? 1.1 : 1), y = 1.3 + t * (H - 2.2), h = 1.5 - t * .5, drop = .22 + (1 - t) * .15;
      const ph = r() * 6, pos = [], col = [], ring = (k, rad, yy) => [Math.cos(k / N * PI * 2 + ph) * rad, yy, Math.sin(k / N * PI * 2 + ph) * rad];
      const apex = [0, y + h, 0], inner = [], outer = [], under = [0, y - .1, 0];
      for (let k = 0; k < N; k++) { const jag = k % 2 ? .78 : 1, wob = .9 + r() * .2; inner.push(ring(k, R0 * .55 * wob, y + h * .32)); outer.push(ring(k, R0 * jag * wob, y - drop * (k % 2 ? 1.4 : 1))); }
      const shade = (yy, yy0, yy1, k) => { const u = (yy - yy0) / (yy1 - yy0); tmp.copy(base).multiplyScalar(.55 + .55 * Math.max(0, Math.min(1, u)) + (r() - .5) * .08 + (1 - t) * .04); return tmp; };
      const push = (A, B, C, ca, cb, cc2) => { pos.push(...A, ...B, ...C); for (const c of [ca, cb, cc2]) col.push(c.r, c.g, c.b); };
      for (let k = 0; k < N; k++) {
        const k2 = (k + 1) % N, c0 = shade(1, 0, 2).clone(), cm = shade(y + h * .32, y - .2, y + h).clone(), ca = shade(y + h, y - .2, y + h).clone(), co = shade(y - drop, y - .3, y + h).clone().multiplyScalar(.82);
        push(apex, inner[k], inner[k2], ca, cm, cm);
        push(inner[k], outer[k], inner[k2], cm, co, cm); push(inner[k2], outer[k], outer[k2], cm, co, co);
        push(under, outer[k2], outer[k], co.clone().multiplyScalar(.55), co.clone().multiplyScalar(.7), co.clone().multiplyScalar(.7));
      }
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); addC(b, g, 'pine_needles', e.base);
    }
  }, { shape: 'circle', w: .6, h: 9, solid: true }, { lods: 3, dist: [42, 110] });
  P.registerPhysics('pine_hi', () => ({ surfaces: [], rails: [], colliders: [{ shape: 'circle', x: 0, z: 0, r: .3, top: 9, tag: 'tree' }] }));

  /* =============================== physics for the existing v1 ramp types =============================== */
  P.registerPhysics('kicker', () => {   // js/props/skate.js kicker: W 2, L 3, H 1, profile H*(.88t^2+.12t^3), centred
    const W = 2, L = 3, H = 1;
    return { colliders: [{ shape: 'box', x: 0, z: L / 2 + .02, hw: W / 2, hd: .04, top: H, tag: 'kicker' }], rails: [],
      surfaces: [{ id: 'ramp', kind: 'kicker', mat: 'wood', cx: 0, cz: 0, r: Math.hypot(W / 2, L / 2) + .4, h: (x, z) => { if (abs(x) > W / 2 || abs(z) > L / 2) return null; const t = (z + L / 2) / L; return H * (.88 * t * t + .12 * t * t * t); } }] };
  });
  P.registerPhysics('quarter_pipe', () => {   // W 6, D 3, H 2.5: surface z = -D/2 + D sin a, y = H (1 - cos a); deck 1.1 behind
    const W = 6, D = 3, H = 2.5, hx = W / 2;
    return { colliders: [{ shape: 'box', x: 0, z: D / 2 + .55, hw: hx, hd: .55, top: H, tag: 'qp-deck' }], rails: [{ a: [-hx, H + .04, D / 2], b: [hx, H + .04, D / 2], kind: 'coping', id: 'coping' }],
      surfaces: [{ id: 'wall', kind: 'qp', mat: 'wood', cx: 0, cz: 0, r: Math.hypot(hx, D / 2) + .4, h: (x, z) => { if (abs(x) > hx || z < -D / 2 || z > D / 2) return null; const u = (z + D / 2) / D; return H * (1 - sq(Math.max(0, 1 - u * u))); },
        tr: { ox: 0, oz: -D / 2, dx: 0, dz: 1, y0: 0, R: Math.min(D, H), lipY: H, vert: 0, len: W } },
        { id: 'deck', kind: 'deck', mat: 'concrete', cx: 0, cz: D / 2 + .55, r: Math.hypot(hx, .55) + .4, h: (x, z) => abs(x) <= hx && z > D / 2 && z <= D / 2 + 1.1 ? H : null }] };
  });
  P.registerPhysics('funbox', () => {   // plus-shaped: 2.4 deck at 1.0, four ramps of 1.8 m
    const A = 6, dk = 2.4, H = 1, rp = (A - dk) / 2, hd = dk / 2;
    return { colliders: [], rails: [{ a: [-hd, H + .05, dk / 2], b: [hd, H + .05, dk / 2], kind: 'box', id: 'lip' }],
      surfaces: [{ id: 'box', kind: 'box', mat: 'concrete', cx: 0, cz: 0, r: A * .6, h: (x, z) => {
        const ax = abs(x), az = abs(z); if (ax > A / 2 || az > A / 2) return null;
        if (ax <= hd + .03 && az <= hd + .03) return H; if (ax <= hd) return (H - .06) * (1 - (az - hd) / rp); if (az <= hd) return (H - .06) * (1 - (ax - hd) / rp); return null; } }] };
  });
  P.registerPhysics('box_grind', (o) => {
    const L = o.length || 4, W = 1, H = .5, hx = L / 2, y = H + .03;
    return { colliders: [{ shape: 'box', x: 0, z: 0, hw: hx, hd: W / 2, top: H + .005, tag: 'box' }],
      rails: [{ a: [-hx, y, -W / 2 + .02], b: [hx, y, -W / 2 + .02], kind: 'box', id: 'edgeL' }, { a: [-hx, y, W / 2 - .02], b: [hx, y, W / 2 - .02], kind: 'box', id: 'edgeR' }],
      surfaces: [{ id: 'top', kind: 'box', mat: 'concrete', cx: 0, cz: 0, r: Math.hypot(hx, W / 2) + .3, h: (x, z) => abs(x) <= hx && abs(z) <= W / 2 ? H + .005 : null }] };
  });
  P.registerPhysics('rail_grind', (o) => {
    const L = o.length || 6, y = .55 + .04;
    return { surfaces: [], colliders: [{ shape: 'box', x: 0, z: 0, hw: L / 2, hd: .08, top: y, tag: 'rail' }], rails: [{ a: [-L / 2, y, 0], b: [L / 2, y, 0], kind: 'rail', id: 'rail' }] };
  });
})();
