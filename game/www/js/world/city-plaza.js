/* City stunt plaza on the open west square of the city (x 102..120, z -45..-8): stairs + handrail, gap, ledges, funbox,
   kickers, quarter pipe, paved floor, street furniture.  cityHeightAt() gets the exact feature heights added.   OWNER: W2 */
(function () {
  'use strict';
  const T = THREE, W = window.WORLD, U = W.util, C = window.CITY, GY = C ? C.g : 5.903, PI = Math.PI;
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('city-plaza:' + n, e); } };
  const grp = new T.Group(); grp.name = 'CityPlaza'; sc.add(grp);
  safe('floor', () => {
    const tex = U.paveTex(); tex.repeat.set(10, 22); const g = new T.PlaneGeometry(20, 44); g.rotateX(-PI / 2);
    const m = new T.Mesh(g, new T.MeshStandardMaterial({ map: tex, roughness: .92, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    m.position.set(111, GY + .02, -29); m.receiveShadow = true; m.name = 'PlazaFloor'; grp.add(m);
    /* painted lines + crosswalk stripes on a second small decal */
    const t2 = U.canvasTex(256, 512, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.85)'; for (let i = 0; i < 8; i++) x.fillRect(20 + i * 28, 20, 16, 110); x.fillStyle = 'rgba(255,200,40,.9)'; x.fillRect(0, 260, w, 8); x.fillRect(0, 290, w, 8); }, false);
    const d = new T.Mesh(new T.PlaneGeometry(8, 16).rotateX(-PI / 2), new T.MeshBasicMaterial({ map: t2, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
    d.position.set(111, GY + .03, -9.5); d.renderOrder = 2; d.name = 'PlazaCrosswalk'; grp.add(d);
  });
  safe('features', () => {
    const F = W.features.build({ name: 'PlazaFeatures', baseY: GY, group: grp, list: [
      { type: 'stairs', id: 'plaza-stairs', x: 104, z: -30, a: 0, w: 4, n: 7, rise: .17, tread: .45, top: 4 },
      { type: 'box', id: 'plaza-gapbox', x: 115.5, z: -30, a: 0, w: 4, len: 3.5, h: 1.0 },
      { type: 'ledge', id: 'plaza-ledgeA', x: 106, z: -22, a: 0, w: 1.4, len: 8, h: .45 }, { type: 'ledge', id: 'plaza-ledgeB', x: 106, z: -19, a: 0, w: 1.4, len: 8, h: .6 },
      { type: 'kicker', x: 104, z: -42, a: 0, w: 3.5 }, { type: 'funbox', id: 'plaza-funbox', x: 112, z: -42, a: 0, w: 5 },
      { type: 'qp', x: 132, z: -42, a: PI, w: 6 }
    ] });
    const base = window.cityHeightAt;
    window.cityHeightAt = (x, z) => { const g = base(x, z); return (g === null || g === undefined) ? g : g + F.extraAt(x, z); };
    window.CITY_PLAZA = F;
  });
  safe('props', () => {
    if (!window.PROPS) return; U.beginArea('plaza'); try {
    const put = (type, list) => { U.placeProps(type, list.map(p => ({ x: p.x, y: GY, z: p.z, ry: p.ry || 0, s: p.s }))); list.forEach(p => U.propCollider(type, p.x, p.z, p.ry || 0, GY, p.s || 1)); };
    put('streetlight', [{ x: 102.8, z: -46, ry: PI / 2 }, { x: 102.8, z: -34, ry: PI / 2 }, { x: 102.8, z: -22, ry: PI / 2 }, { x: 119, z: -46, ry: -PI / 2 }, { x: 119, z: -14, ry: -PI / 2 }]);
    put('bench', [{ x: 118, z: -26, ry: -PI / 2 }, { x: 118, z: -22, ry: -PI / 2 }, { x: 108, z: -12, ry: PI }]);
    put('planter', [{ x: 118.2, z: -36 }, { x: 118.2, z: -16 }, { x: 103.5, z: -47 }, { x: 118.2, z: -47 }]);
    put('bin', [{ x: 118.5, z: -28.5 }, { x: 111, z: -11 }]);
    put('bollard', [-14, -13, -12, -11, -10].map(z => ({ x: 103.2, z })).concat([106, 108, 110, 112, 114, 116].map(x => ({ x, z: -8.2 }))));
    put('tree_broadleaf', [{ x: 119.5, z: -40, s: .9 }, { x: 103.2, z: -9, s: .85 }]);
    put('sign_stop', [{ x: 107, z: -7.5, ry: PI }]);
} finally { U.flushArea(); }
  });
  ZONES.add({ id: 'plaza', name: 'STUNT PLAZA', center: [111, -29], radius: 24, kind: 'plaza' });
  GAME.world.setSpawn('plaza', { x: 111, z: -15.5, h: PI });
  if (GAME.world) {
    const pts = [[103.5, GY + .02, -48], [103.5, GY + .02, -8], [118, GY + .02, -8]];
    GAME.world.addPath({ id: 'plaza-walk-w', kind: 'sidewalk', pts, loop: false });
    GAME.world.addPath({ id: 'plaza-walk-e', kind: 'sidewalk', pts: [[118.8, GY + .02, -8], [118.8, GY + .02, -48]], loop: false });
  }
  window.CITY_PLAZA_READY = true;
})();
