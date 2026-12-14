/* ESP SUMMIT PARK — flagship flow park in a mountain valley (x -150..50, z -265..-110, flat pad y 5.85, terrain.js).
   Line: roll-in tower (7 m) -> run-out -> bank of 3 quarter pipes -> spine -> opposing bank ...; second line: big kicker gap;
   plaza: ledges, manual pad, 2 stair sets (one kinked), hubba, flat + kinked rails, half pipe.  Kit = W10 PROPS (visual) +
   PROPS.physics (identical args) registered through GAME.world.addSurface/addCollider/addRail.   OWNER: W2 */
(function () {
  'use strict';
  const T = THREE, W = window.WORLD, U = W.util, PI = Math.PI, SY = SUMMIT.y;
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('summit:' + n, e); } };
  if (!window.PROPS) return;
  const grp = new T.Group(); grp.name = 'Summit'; sc.add(grp);
  window.SUMMIT_PIECES = [];
  /* place one kit piece: visual (detail LOD only) into the pending batch + exact physics with identical args */
  function put(type, x, z, rot, o) {
    o = o || {}; const opts = o.opts || {}, s = o.s || 1, gy = o.y === undefined ? SY : o.y;
    const obj = PROPS.make(type, Object.assign({ lod: 0 }, opts)); if (obj.userData && obj.userData.placeholder) (W.placeholders = W.placeholders || []).push(type);
    obj.position.set(x, gy, z); obj.rotation.y = rot; if (s !== 1) obj.scale.setScalar(s); U._pend.add(obj);
    const ph = PROPS.physics(type, x, z, rot, gy, s, Object.assign({ lod: 0 }, opts));
    ph.surfaces.forEach(f => GAME.world.addSurface(f)); ph.colliders.forEach(c => GAME.world.addCollider(c)); ph.rails.forEach(r => GAME.world.addRail(r));
    SUMMIT_PIECES.push({ type, x, z, rot, s, surfaces: ph.surfaces.length, rails: ph.rails.length, colliders: ph.colliders.length });
    return ph;
  }
  U.beginArea('summit');
  try {
    safe('ramps', () => {
      put('rollin_tower', 22, -190, -PI / 2, { opts: { h: 7, w: 4.4, roll: 10 } });
      put('qp_wood', -2, -190, -PI / 2, { opts: { modules: 3 } });
      put('spine', -30, -190, PI / 2);
      put('qp_wood', -60, -190, PI / 2, { opts: { modules: 3 } });
      put('kicker_wood', -20, -216, -PI / 2, { s: 2 });
      put('bank', -42, -216, PI / 2, { s: 1.7 });
      put('halfpipe', -40, -150, 0);
      /* plaza */
      put('ledge_red', -112, -157, 0, { opts: { len: 8 } }); put('ledge_red', -112, -151, 0, { opts: { len: 8, h: .62 } });
      put('manual_pad', -98, -154, 0, { opts: { len: 5 } });
      put('stairs_set', -88, -172, 0, { opts: { steps: 6 } }); put('stairs_set', -76, -172, 0, { opts: { steps: 7, kinked: true } });
      put('hubba', -64, -170, 0, { opts: { steps: 5, len: 6 } });
      put('rail_flat_red', -110, -140, 0, { opts: { len: 7 } }); put('rail_flat_red', -96, -140, 0, { opts: { len: 6 } });
      put('rail_kinked_red', -82, -140, 0);
    });
    safe('event', () => {
      put('truss_arch', 30, -190, PI / 2);
      put('scaffold_tower', -20, -172, 0, { opts: { h: 10 } }); put('scaffold_tower', -20, -208, 0, { opts: { h: 10 } });
      put('led_screen', -30, -240, 0);
      for (let i = 0; i < 11; i++) put('banner_pole', -110 + i * 13, -233, 0, { opts: { variant: i % 4 } });
      put('event_tent', 15, -228, .2); put('event_tent', 6, -230, -.15, { opts: { size: 3 } });
      put('grandstand', -85, -240, 0, { opts: { rows: 5, w: 8 } });
      put('flag', 36, -178, 0); put('flag', 36, -202, 0);
    });
  } finally { U.flushArea(); }
  /* ---- ground: concrete slab with ESP logo, service road, lake ---- */
  safe('ground', () => {
    const tex = U.paveTex(); tex.repeat.set(85, 58); const g = new T.PlaneGeometry(170, 116); g.rotateX(-PI / 2);
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: tex, color: 0x8e8d8a, roughness: .93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(-50, SY + .03, -188); m.receiveShadow = true; m.name = 'Summit_Slab'; grp.add(m);
    const logo = U.canvasTex(1024, 512, (x, w, h) => {
      x.clearRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
      x.font = '900 300px Impact, system-ui, Arial, sans-serif'; x.lineWidth = 34; x.strokeStyle = '#ffffff'; x.strokeText('ESP', w / 2, 200);
      x.fillStyle = '#d3202a'; x.fillText('ESP', w / 2, 200); x.fillStyle = '#ff7a1a'; x.fillRect(110, 360, 804, 26);
      x.font = '800 74px system-ui, Arial, sans-serif'; x.fillStyle = '#23262b'; x.fillText('SUMMIT PARK', w / 2, 438);
    }, false);
    const d = new T.Mesh(new T.PlaneGeometry(36, 18).rotateX(-PI / 2).rotateY(PI / 2), new T.MeshBasicMaterial({ map: logo, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, color: 0xdddddd }));
    d.position.set(-30, SY + .06, -165); d.renderOrder = 2; d.name = 'Summit_Logo'; grp.add(d);
    /* service road from the link road */
    const pts = TRAIL, rows = [], pos = [], uv = [], idx = [];
    let acc = 0, prev = null;
    for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(L / 3), dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (let k = 0; k <= n; k++) { if (i && !k) continue; const t = k / n, cx = a[0] + (b[0] - a[0]) * t, cz = a[1] + (b[1] - a[1]) * t; rows.push([cx, cz, -dz, dx, acc + L * t]); } acc += L; }
    rows.forEach((r, i) => { for (const sd of [-1, 1]) { pos.push(r[0] + r[2] * 4.2 * sd, SY + .035, r[1] + r[3] * 4.2 * sd); uv.push(sd < 0 ? 0 : 1, r[4] / 8); } if (i) { const a = (i - 1) * 2, c = i * 2; idx.push(a, a + 1, c, a + 1, c + 1, c); } });
    const road = new T.Mesh(U.geo(pos, uv, idx), new T.MeshStandardMaterial({ map: U.asphaltTex(), roughness: .93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); road.receiveShadow = true; road.name = 'Summit_Road'; grp.add(road);
    GAME.world.addPath({ id: 'summit-road', kind: 'road', pts: pts.map(p => [p[0], SY + .04, p[1]]), loop: false });
    /* lake */
    const lake = new T.Mesh(new T.CircleGeometry(95, 40).rotateX(-PI / 2), new T.MeshStandardMaterial({ color: 0x4fb3bf, roughness: .12, metalness: .1, transparent: true, opacity: .93 }));
    lake.position.set(LAKE.x, LAKE.water, LAKE.z); lake.name = 'Summit_Lake'; grp.add(lake); window.SUMMIT_LAKE = lake;
    GAME.hook('frame', () => { if (S.x < -150 && S.y < LAKE.water - .2 && !S.air && typeof teleport === 'function') { teleport('summit'); if (typeof pop === 'function') pop('SPLASH! Back to the park', 1400); } }, 94);
  });
  /* ---- pine ring (W10 pine_hi, instanced + LOD), balloons ---- */
  safe('pines', () => {
    const r = lcg(2718), list = [];
    for (let n = 0; n < 4000 && list.length < 240; n++) {
      const x = -150 + r() * 205 - 5, z = -262 + r() * 156 + 0;
      const dx = Math.max(-148 - x, x - 48, 0), dz = Math.max(-262 - z, z + 112, 0);
      const inPad = x > -150 && x < 50 && z > -265 && z < -108; if (inPad && !(x < -140 || x > 44 || z < -258 || z > -116)) continue;
      if (trailD(x, z) < 12) continue; if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 30) continue;
      list.push({ x, y: H(x, z), z, ry: r() * 6, s: .85 + r() * .6 });
    }
    for (let n = 0; n < 160; n++) { const a = r() * 6.283, d = 120 + r() * 80, x = -60 + Math.cos(a) * (95 + d * .5), z = -188 + Math.sin(a) * (80 + d * .5); if (Math.abs(x) > 258 || z < -258 || z > -105 || trailD(x, z) < 12 || Math.hypot(x - LAKE.x, z - LAKE.z) < 60) continue; if (x > -150 && x < 50 && z > -265 && z < -108) continue; list.push({ x, y: H(x, z), z, ry: r() * 6, s: .9 + r() * .6 }); }
    const g = PROPS.instance('pine_hi', list, { lodDist: 70 }); g.name = 'Summit_Pines'; grp.add(g); window.SUMMIT_PINES = list.length;
  });
  safe('balloons', () => {
    U.beginArea('balloons'); const g = new T.Group(); try {
      [[-70, 62, -250, 0xd3202a], [-10, 70, -140, 0xff7a1a], [20, 56, -246, 0x1b6fe0]].forEach(b => { const o = PROPS.make('balloon', { lod: 0, tint: b[3] }); o.position.set(b[0], b[1], b[2]); U._pend.add(o); });
    } finally { window.SUMMIT_BALLOONS = U.flushArea(); }
    const bl = window.SUMMIT_BALLOONS; if (bl) { bl.name = 'Summit_Balloons'; let t = 0; GAME.hook('frame', (dt) => { t += (dt || .016); bl.position.y = Math.sin(t * .35) * 2.2; bl.rotation.y = Math.sin(t * .05) * .02; }, 91); }
  });
  /* ---- data: zone, spawns, map, paths ---- */
  const deckY = SY + 7 + .01;
  GAME.world.setSpawn('summit', { x: 24.2, z: -190, h: -PI / 2 });
  GAME.world.setSpawn('summit-plaza', { x: -72, z: -150, h: -PI / 2 });
  ZONES.add({ id: 'summit', name: 'ESP SUMMIT PARK', center: [-60, -188], radius: 105, kind: 'area' });
  GAME.world.addPath({ id: 'summit-walk', kind: 'sidewalk', pts: [[-125, SY + .04, -128], [-40, SY + .04, -128], [-40, SY + .04, -180]], loop: false });
  window.WORLD_MAP_DATA = window.WORLD_MAP_DATA || { roads: [], areas: [] };
  WORLD_MAP_DATA.roads.push({ id: 'summit-road', name: 'SUMMIT ROAD', width: 8, pts: TRAIL.map(p => p.slice()), color: '#424a54', dash: '#e8e4c9' });
  WORLD_MAP_DATA.areas.push({ id: 'summit', name: 'ESP SUMMIT PARK', rect: [-150, -265, 50, -110], lake: [LAKE.x, LAKE.z, 70], spawn: [24.2, -190] });
  window.SUMMIT_READY = true;
})();
