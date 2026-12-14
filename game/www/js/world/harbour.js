/* NEW AREA: Harbour promenade south of the city — boardwalk, three piers (one with a kicker + landing gap jump),
   sea with animated ripples, lighthouse, containers, quay rails (grindable) and street furniture.
   The terrain basin is carved in terrain.js (H0); boardwalk/piers/rails are solid in H via window.zoneHeightAt.   OWNER: W2 */
(function () {
  'use strict';
  const T = THREE, W = window.WORLD, U = W.util, PI = Math.PI, HY = 5.86;
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('harbour:' + n, e); } };
  const grp = new T.Group(); grp.name = 'Harbour'; sc.add(grp);
  /* ---- layout (world metres) ---- */
  const DECKS = [[98, 200, 50, 63], [130, 137, 63, 80], [130, 137, 87, 104], [168, 175, 63, 92]];
  const PIERS = [[130, 137], [168, 175]];                       // quay openings
  const WALLS = [[130, 130.35, 63, 80], [136.65, 137, 63, 80], [130, 130.35, 87, 104], [136.65, 137, 87, 104], [130, 137, 103.65, 104], [168, 168.35, 63, 92], [174.65, 175, 63, 92], [168, 175, 91.65, 92]];
  const QUAY_Z = [62.85, 63.25];
  const inR = (x, z, r) => x >= r[0] && x <= r[1] && z >= r[2] && z <= r[3];
  let F = null;
  window.zoneHeightAt = function (x, z) {
    if (x < 97 || x > 201 || z < 49 || z > 105) return null;
    for (let i = 0; i < WALLS.length; i++) if (inR(x, z, WALLS[i])) return HY + 1.15;
    if (z >= QUAY_Z[0] && z <= QUAY_Z[1] && x >= 98 && x <= 200 && !(x > PIERS[0][0] - .35 && x < PIERS[0][1] + .35) && !(x > PIERS[1][0] - .35 && x < PIERS[1][1] + .35)) return HY + 1.15;
    for (let i = 0; i < DECKS.length; i++) if (inR(x, z, DECKS[i])) return HY + (F ? F.extraAt(x, z) : 0);
    return null;
  };
  window.HARBOUR = { decks: DECKS, surfaceAt: (x, z) => (x > 97 && x < 201 && z > 49 && z < 105 && Number.isFinite(window.zoneHeightAt(x, z))) ? 'wood' : (z > 64 && x > 90 && x < 240 ? 'grass' : null), seaY: .4 };
  safe('decks', () => {
    const geos = [], uvs = .5;
    for (const d of DECKS) {
      const [x0, x1, z0, z1] = d, y = HY + .02, isPier = z0 >= 63;
      const q = (pts, uv) => U.geo(pts.flat(), uv, [0, 1, 2, 0, 2, 3]);
      geos.push(q([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [x0 * uvs, z0 * uvs, x0 * uvs, z1 * uvs, x1 * uvs, z1 * uvs, x1 * uvs, z0 * uvs]));
      if (isPier) { const yb = HY - .6; /* fascia on the 3 open sides */
        geos.push(q([[x0, yb, z1], [x0, y, z1], [x1, y, z1], [x1, yb, z1]].reverse().map(p => p), [0, 0, 1, 0, 1, 1, 0, 1]));
        geos.push(q([[x0, yb, z0], [x0, y, z0], [x0, y, z1], [x0, yb, z1]], [0, 0, 0, 1, 1, 1, 1, 0])); geos.push(q([[x1, yb, z0], [x1, yb, z1], [x1, y, z1], [x1, y, z0]], [0, 0, 0, 1, 1, 1, 1, 0])); }
    }
    const m = new T.Mesh(U.mergeGeos(geos), new T.MeshStandardMaterial({ map: (typeof wood !== 'undefined' ? wood : null), color: 0xd9c2a0, roughness: .85, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.receiveShadow = true; m.castShadow = true; m.name = 'Harbour_Deck'; grp.add(m);
  });
  safe('structure', () => {
    const dark = [], steel = [];
    /* piles under the piers */
    for (const d of DECKS.slice(1)) for (let z = d[2] + 1.5; z <= d[3] - 1; z += 4) for (const x of [d[0] + .6, d[1] - .6]) { const g = new T.CylinderGeometry(.22, .26, 8, 8); g.translate(x, HY - 4.4, z); dark.push(g); }
    /* quay rail (posts + bar) and pier rails */
    const bar = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), g = new T.BoxGeometry(L, .07, .07); g.rotateY(-Math.atan2(z1 - z0, x1 - x0)); g.translate((x0 + x1) / 2, HY + 1.0, (z0 + z1) / 2); steel.push(g);
      for (let t = 0; t <= L + .01; t += 2.5) { const f = Math.min(1, t / L), p = new T.BoxGeometry(.09, 1.0, .09); p.translate(x0 + (x1 - x0) * f, HY + .5, z0 + (z1 - z0) * f); steel.push(p); }
      GAME.world.addRail({ a: [x0, HY + 1.0, z0], b: [x1, HY + 1.0, z1], id: 'harbour-rail-' + GAME.world.rails.length, kind: 'rail' }); };
    const zq = 63.05; let xs = 98;
    for (const [p0, p1] of PIERS) { bar(xs, zq, p0 - .3, zq); xs = p1 + .3; } bar(xs, zq, 200, zq);
    for (const x of [130.18, 136.82]) { bar(x, 63.2, x, 80); bar(x, 87, x, 104); }
    bar(168.18, 63.2, 168.18, 92); bar(174.82, 63.2, 174.82, 92); bar(130.18, 103.82, 136.82, 103.82); bar(168.18, 91.82, 174.82, 91.82);
    const mk = (list, mat, name) => { const m = new T.Mesh(U.mergeGeos(list), mat); m.castShadow = true; m.receiveShadow = true; m.name = name; grp.add(m); };
    mk(dark, new T.MeshStandardMaterial({ color: 0x3b2c20, roughness: 1 }), 'Harbour_Piles');
    mk(steel, new T.MeshStandardMaterial({ color: 0x8fa0ae, roughness: .4, metalness: .45 }), 'Harbour_Rails');
  });
  safe('features', () => {
    F = W.features.build({ name: 'HarbourFeatures', baseY: HY, group: grp, list: [
      { type: 'kicker', id: 'pier-kicker', x: 133.5, z: 75.4, a: PI / 2, w: 3.8, h: 1.2, len: 4.6 },
      { type: 'landing', x: 133.5, z: 87.05, a: PI / 2, w: 3.8, h: 1.2, len: 7 },
      { type: 'funbox', id: 'quay-funbox', x: 150, z: 56, a: 0, w: 5.5 },
      { type: 'ledge', id: 'quay-ledge', x: 106, z: 58, a: 0, w: 1.4, len: 9, h: .5 }, { type: 'ledge', id: 'quay-ledge2', x: 106, z: 55, a: 0, w: 1.4, len: 9, h: .65 },
      { type: 'kicker', x: 172, z: 64.5, a: PI / 2, w: 3.6 }, { type: 'qp', x: 180, z: 56, a: PI, w: 6 }
    ] });
    window.HARBOUR_FEATURES = F;
  });
  safe('sea', () => {
    const tex = U.canvasTex(256, 256, (x, w, h) => { const r = lcg(31); x.fillStyle = '#2c86b0'; x.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { x.strokeStyle = `rgba(255,255,255,${.06 + r() * .12})`; x.lineWidth = 1 + r() * 2; x.beginPath(); const px = r() * w, py = r() * h; x.moveTo(px, py); x.bezierCurveTo(px + 20, py - 6, px + 40, py + 6, px + 60, py); x.stroke(); } });
    tex.repeat.set(30, 30);
    const g = new T.PlaneGeometry(240, 220); g.rotateX(-PI / 2);
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: tex, color: 0xbfe6ff, roughness: .18, metalness: .1, transparent: true, opacity: .9 }));
    m.position.set(160, .4, 172); m.name = 'Harbour_Sea'; m.receiveShadow = true; grp.add(m);
    let tk = 0; GAME.hook('frame', () => { if (S.x > 80 && S.z > 20) { tex.offset.x += .0006; tex.offset.y += .0004; } }, 92);
    window.HARBOUR.sea = m;
  });
  safe('lighthouse', () => {
    const tex = U.canvasTex(64, 256, (x, w, h) => { for (let i = 0; i < 6; i++) { x.fillStyle = i % 2 ? '#d8352a' : '#f2f0ea'; x.fillRect(0, i * h / 6, w, h / 6); } });
    tex.repeat.set(4, 1);
    const body = new T.Mesh(new T.CylinderGeometry(1.1, 1.6, 11, 16), new T.MeshStandardMaterial({ map: tex, roughness: .8 })); body.position.set(133.5, HY + 5.5, 100.5);
    const lamp = new T.Mesh(new T.CylinderGeometry(.8, .8, 1.2, 12), new T.MeshStandardMaterial({ color: 0xfff2b0, emissive: 0xffd36a, emissiveIntensity: 1.2 })); lamp.position.set(133.5, HY + 11.8, 100.5);
    const roof = new T.Mesh(new T.ConeGeometry(1.2, 1.2, 12), new T.MeshStandardMaterial({ color: 0x2b2f36, roughness: .6 })); roof.position.set(133.5, HY + 13, 100.5);
    [body, lamp, roof].forEach(o => { o.castShadow = true; grp.add(o); });
    GAME.world.addCollider({ shape: 'circle', x: 133.5, z: 100.5, r: 1.7, top: HY + 12, tag: 'lighthouse' });
  });
  safe('containers', () => {
    const geos = [], cols = [0xc0392b, 0x2e86c1, 0xd68910, 0x1e8449, 0x7d3c98];
    const tex = U.canvasTex(128, 64, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(0,0,0,.28)'; for (let i = 0; i < 16; i++) x.fillRect(i * 8, 0, 3, h); });
    const stack = [[186, 51.5, 0, 0], [186, 51.5, 0, 1], [191, 51.5, 1, 0], [196, 51.5, 2, 0], [188.5, 56.5, 3, 0], [193.5, 56.5, 4, 0], [193.5, 56.5, 0, 1]];
    for (const [x, z, c, lv] of stack) { const g = new T.BoxGeometry(4.6, 2.6, 2.3); g.translate(x, HY + 1.3 + lv * 2.6, z); const col = new T.Color(cols[c]), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new T.BufferAttribute(a, 3)); geos.push(g);
      GAME.world.addCollider({ shape: 'box', x, z, hw: 2.3, hd: 1.15, rot: 0, top: HY + 2.6 + lv * 2.6, tag: 'container' }); }
    const m = new T.Mesh(U.mergeGeos(geos), new T.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: .7, metalness: .2 })); m.castShadow = true; m.receiveShadow = true; m.name = 'Harbour_Containers'; grp.add(m);
  });
  safe('props', () => {
    if (!window.PROPS) return; U.beginArea('harbour'); try {
    const put = (type, list) => { U.placeProps(type, list.map(p => ({ x: p.x, y: HY, z: p.z, ry: p.ry || 0, s: p.s }))); list.forEach(p => U.propCollider(type, p.x, p.z, p.ry || 0, HY, p.s || 1)); };
    put('streetlight', [104, 118, 146, 160, 182].map(x => ({ x, z: 61.6, ry: PI })));
    put('bench', [{ x: 124, z: 60, ry: PI }, { x: 140, z: 60, ry: PI }, { x: 154, z: 61, ry: PI }, { x: 164, z: 60, ry: PI }]);
    put('bollard', [112, 122, 128, 140, 144, 162, 178].map(x => ({ x, z: 61.2 })));
    put('tree_palm', [102, 116, 126, 142, 158, 180].map((x, i) => ({ x, z: 49.5, s: .9 + (i % 3) * .1 })));
    put('bin', [{ x: 110, z: 60 }, { x: 170, z: 60.5 }]);
} finally { U.flushArea(); }
  });
  GAME.world.setSpawn('harbour', { x: 112, z: 56, h: PI / 2 });
  ZONES.add({ id: 'harbour', name: 'HARBOUR PROMENADE', center: [150, 70], radius: 62, kind: 'area' });
  { const pts = []; for (let x = 100; x <= 198; x += 6) pts.push([x, HY + .02, 60.5]); GAME.world.addPath({ id: 'harbour-walk', kind: 'sidewalk', pts, loop: false }); }
  window.WORLD_MAP_DATA = window.WORLD_MAP_DATA || { roads: [], areas: [] };
  WORLD_MAP_DATA.areas.push({ id: 'harbour', name: 'HARBOUR', deck: [98, 50, 200, 63], sea: [90, 63, 240, 120], piers: DECKS.slice(1) });
  /* falling into the sea sends the rider back to the quay */
  GAME.hook('frame', () => { if (S.z > 66 && S.x > 88 && S.x < 236 && S.y < .1 && !S.air && typeof teleport === 'function') { teleport('harbour'); if (typeof pop === 'function') pop('SPLASH! Back to the quay', 1400); } }, 93);
  window.HARBOUR_READY = true;
})();
