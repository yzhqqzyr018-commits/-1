/* Park <-> City link road: asphalt with lane markings, curbs + sidewalks, guard rails on the embankment,
   park gate arch, street lights and signs.  Heights/physics live in terrain.js (WORLD.surface / WORLD.carve).
   OWNER: W2 World Designer. */
(function () {
  'use strict';
  const T = THREE, W = window.WORLD, U = W.util, N = W.N, group = new T.Group(); group.name = 'LinkRoad'; sc.add(group);
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('link-road:' + n, e); } };
  const I_END = N - 1;
  /* which stretches need a guard rail: ground beside the road is > 1 m below the road */
  const railL = new Uint8Array(N), railR = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (W.X[i] < 66 || W.X[i] > 112) continue;
    for (const sd of [-1, 1]) {
      const lat = sd * 11.5, x = W.X[i] - W.TZ[i] * lat, z = W.Z[i] + W.TX[i] * lat;
      if (W.Y[i] - H0b(x, z) > 1.0) (sd > 0 ? railR : railL)[i] = 1;
    }
  }
  /* smooth: widen each flagged run by 3 stations so rails do not stop abruptly */
  for (const a of [railL, railR]) { const c = a.slice(); for (let i = 0; i < N; i++) if (c[i]) for (let k = -3; k <= 3; k++) if (i + k >= 0 && i + k < N) a[i + k] = 1; }
  W.railed = (s, lat) => { const i = Math.max(0, Math.min(N - 1, Math.round(s))); return (lat > 0 ? railR : railL)[i] === 1; };
  W.railRuns = [];
  const i0 = W.X.findIndex(x => x >= 56), iGate = W.X.findIndex(x => x >= 62.5), iWalk = W.X.findIndex(x => x >= 60), iEnd = Math.min(I_END, W.X.findIndex(x => x >= 124));

  /* ---------- asphalt ---------- */
  safe('asphalt', () => {
    const tex = U.asphaltTex();
    const g = U.sweep([[-W.ROAD_HALF, 0, 0], [W.ROAD_HALF, 0, 1]], i0, iEnd, { dy: .035, vScale: .125 });
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: tex, roughness: .92, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; m.name = 'LinkRoad_Asphalt'; group.add(m);
  });
  /* ---------- curbs + sidewalks (both sides, one mesh) ---------- */
  safe('walk', () => {
    const prof = [[W.ROAD_HALF, .035, .0], [W.ROAD_HALF + .06, .15, .03], [W.WALK_HALF, .15, 1.35], [W.WALK_HALF, -.2, 1.4]];
    const gs = [U.sweep(prof, iWalk, iEnd, { vScale: .5 }), U.sweep(prof, iWalk, iEnd, { vScale: .5, mirror: true })];
    const m = new T.Mesh(U.mergeGeos(gs), new T.MeshStandardMaterial({ map: U.paveTex(), roughness: .95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    m.receiveShadow = true; m.name = 'LinkRoad_Sidewalk'; group.add(m);
  });
  /* ---------- guard rails (W-beam) + posts, only where the ground drops away ---------- */
  safe('rails', () => {
    const geos = [], beam = [[-.05, .55, 0], [-.05, 1.0, 0], [.05, 1.0, 0], [.05, .55, 0]];
    for (const [arr, sd] of [[railL, -1], [railR, 1]]) {
      let i = 0;
      while (i < N) {
        if (!arr[i]) { i++; continue; }
        let j = i; while (j + 1 < N && arr[j + 1]) j++;
        if (j - i >= 3) {
          const prof = [[W.RAIL_LAT - .06, .5, 0], [W.RAIL_LAT - .06, 1.05, .1], [W.RAIL_LAT + .06, 1.05, .2], [W.RAIL_LAT + .06, .5, .3], [W.RAIL_LAT - .06, .5, 0]];
          geos.push(U.sweep(prof, i, j, { mirror: sd < 0, step: 1 }));
          for (let k = i; k <= j; k += 2) { const lat = sd * W.RAIL_LAT, x = W.X[k] - W.TZ[k] * lat, z = W.Z[k] + W.TX[k] * lat; geos.push(U.box(.12, 1.05, .12, x, W.Y[k] + .52, z, Math.atan2(W.TX[k], W.TZ[k]))); }
          W.railRuns.push({ side: sd, i0: i, i1: j });
        }
        i = j + 1;
      }
    }
    if (!geos.length) return;
    geos.forEach(g => { if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); if (g.index === null) g.setIndex([...Array(g.attributes.position.count).keys()]); });
    const m = new T.Mesh(U.mergeGeos(geos), new T.MeshStandardMaterial({ color: 0xaeb4ba, roughness: .45, metalness: .35 }));
    m.castShadow = true; m.name = 'LinkRoad_GuardRail'; group.add(m);
  });
  /* ---------- gate arch at the park exit ---------- */
  safe('gate', () => {
    const k = iGate, gx = W.X[k], gz = W.Z[k], hd = Math.atan2(W.TX[k], W.TZ[k]), gy = W.Y[k];
    const g = new T.Group(); g.position.set(gx, gy, gz); g.rotation.y = hd; g.name = 'ParkGate';
    const conc = new T.MeshStandardMaterial({ color: 0x8f9296, roughness: .9 }), accent = new T.MeshStandardMaterial({ color: 0xff7a1a, roughness: .6, emissive: 0x3a1500 }), dark = new T.MeshStandardMaterial({ color: 0x23272d, roughness: .6, metalness: .4 });
    const part = (m, geo) => { const o = new T.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
    const PX = 7.0;
    for (const sd of [-1, 1]) {
      part(conc, new T.BoxGeometry(1.3, 7.2, 1.3).translate(sd * PX, 3.6, 0));
      part(accent, new T.BoxGeometry(1.36, .5, 1.36).translate(sd * PX, 1.2, 0));
      part(accent, new T.BoxGeometry(1.36, .5, 1.36).translate(sd * PX, 6.6, 0));
      part(dark, new T.BoxGeometry(1.9, .35, 1.9).translate(sd * PX, .17, 0));
    }
    part(conc, new T.BoxGeometry(2 * PX + 1.8, 1.7, 1.1).translate(0, 7.1, 0));
    part(accent, new T.BoxGeometry(2 * PX + 1.9, .22, 1.18).translate(0, 8.05, 0));
    const mkSign = (tex, flip) => { const m = new T.Mesh(new T.PlaneGeometry(9.2, 1.4), new T.MeshBasicMaterial({ map: tex, fog: true })); m.position.set(0, 7.1, flip ? -.57 : .57); if (flip) m.rotation.y = Math.PI; g.add(m); };
    mkSign(U.signTex('SKATEPARK', 'ESCOOTER PARK  •  FREE RIDE', '#ff7a1a', '#ffffff'), false);
    mkSign(U.signTex('CITY  ▶', 'PARK ROAD • CITY RACE', '#1b6fe0', '#ffffff'), true);
    group.add(g); group.updateMatrixWorld(true); const gb = U.bake(g, group); group.remove(g); gb.name = 'ParkGate';
    if (window.GAME && GAME.world) for (const sd of [-1, 1]) {
      const lx = gx + (-W.TZ[k]) * sd * PX, lz = gz + W.TX[k] * sd * PX;
      GAME.world.addCollider({ shape: 'box', x: lx, z: lz, hw: .7, hd: .7, rot: hd, top: gy + 7.2, tag: 'park-gate' });
    }
  });
  /* ---------- props: street lights, signs, barriers, cones, trees (PROPS = W10 models or placeholders) ---------- */
  safe('props', () => {
    if (!window.PROPS) return; U.beginArea('link');
    const lamps = [], signs = [], bars = [], cones = [], trees = [];
    for (let i = iWalk + 8, n = 0; i < iEnd - 4; i += 22, n++) {
      const sd = n % 2 ? -1 : 1, lat = sd * (W.WALK_HALF - .9), x = W.X[i] - W.TZ[i] * lat, z = W.Z[i] + W.TX[i] * lat;
      if (x > 100.6) { /* inside the city the city streets have their own lights; only keep a few near the join */ if (n % 2) continue; }
      lamps.push({ x, y: W.Y[i] + .15, z, ry: Math.atan2(-(-W.TZ[i]) * sd, -(W.TX[i]) * sd) });
    }
    const sgn = (i, sd, type) => { const lat = sd * (W.WALK_HALF - .5), x = W.X[i] - W.TZ[i] * lat, z = W.Z[i] + W.TX[i] * lat; signs.push({ type, x, y: W.Y[i] + .15, z, ry: Math.atan2(W.TZ[i] * sd, -W.TX[i] * sd) }); };
    for (let i = iGate + 3, n = 0; i < iGate + 12; i += 2, n++) { const lat = (n % 2 ? 1 : -1) * 2.4, x = W.X[i] - W.TZ[i] * lat, z = W.Z[i] + W.TX[i] * lat; if (n < 6) cones.push({ x, y: W.Y[i] + .035, z, ry: 0 }); }
    for (const sd of [-1, 1]) { const i = iGate + 1, lat = sd * 5.5, x = W.X[i] - W.TZ[i] * lat, z = W.Z[i] + W.TX[i] * lat; bars.push({ x, y: W.Y[i] + .035, z, ry: Math.atan2(W.TX[i], W.TZ[i]) }); }
    for (let i = iWalk + 18, n = 0; i < iEnd - 6; i += 13, n++) {
      const sd = n % 2 ? 1 : -1, lat = sd * (W.WALK_HALF + 5 + (n * 7 % 4)), x = W.X[i] - W.TZ[i] * lat, z = W.Z[i] + W.TX[i] * lat;
      if (x > 100) continue; trees.push({ x, y: H(x, z), z, ry: n * 1.9, s: .9 + (n % 3) * .12 });
    }
    safe('p-lamps', () => { const b = U.placeProps('streetlight', lamps); b && (b.name = 'LinkRoad_Lights'); });
    safe('p-bars', () => { U.placeProps('barrier', bars); U.placeProps('cone', cones); });
    safe('p-trees', () => { U.placeProps('tree_broadleaf', trees); });
    safe('p-signs', () => { const k = iGate + 16, k2 = iEnd - 10; sgn(k, 1, 'sign_speed'); const b = U.placeProps('sign_speed', signs.filter(s => s.type === 'sign_speed')); b && (b.name = 'LinkRoad_Signs'); });
    U.flushArea();
    lamps.forEach(l => U.propCollider('streetlight', l.x, l.z, l.ry, l.y));
    trees.forEach(l => U.propCollider('tree_broadleaf', l.x, l.z, l.ry, l.y, l.s));
    bars.forEach(l => U.propCollider('barrier', l.x, l.z, l.ry, l.y));
  });
  /* ---------- pedestrian walking lines + map data + spawn ---------- */
  safe('data', () => {
    const line = sd => { const pts = []; for (let i = iWalk; i <= iEnd; i += 4) { const lat = sd * (W.WALK_HALF - 1.1); pts.push([W.X[i] - W.TZ[i] * lat, W.Y[i] + .15, W.Z[i] + W.TX[i] * lat]); } return pts; };
    if (GAME.world) { GAME.world.addPath({ id: 'link-walk-n', kind: 'sidewalk', pts: line(-1), loop: false }); GAME.world.addPath({ id: 'link-walk-s', kind: 'sidewalk', pts: line(1), loop: false });
      const c = []; for (let i = i0; i <= iEnd; i += 6) c.push([W.X[i], W.Y[i], W.Z[i]]); GAME.world.addPath({ id: 'link-road', kind: 'road', pts: c, loop: false }); }
    const pts = []; for (let i = i0; i <= iEnd; i += 3) pts.push([+W.X[i].toFixed(1), +W.Z[i].toFixed(1)]);
    window.WORLD_MAP_DATA = window.WORLD_MAP_DATA || { roads: [], areas: [] };
    WORLD_MAP_DATA.roads.push({ id: 'link', name: 'PARK ROAD', width: 9.2, pts, color: '#424a54', dash: '#e8e4c9' });
  });
  window.LINK_ROAD_READY = true;
})();
