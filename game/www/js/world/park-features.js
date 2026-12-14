/* Skatepark additions: exact-physics obstacles on the open asphalt + detail around the spawn plaza.
   parkHeightAt() (park.js) adds window.parkExtraAt(x,z) on top of the model's height grid.   OWNER: W2 */
(function () {
  'use strict';
  const T = THREE, W = window.WORLD, U = W.util, BASE = 7.105, PI2 = Math.PI / 2;
  const safe = (n, f) => { try { f(); } catch (e) { console.warn('park-features:' + n, e); } };
  safe('obstacles', () => {
    const F = W.features.build({
      name: 'ParkFeatures', baseY: BASE, list: [
        { type: 'funbox', id: 'funbox', x: -6, z: -2.5, a: 0, w: 5.5 },
        { type: 'kicker', x: -34, z: -29, a: 0, w: 3.5 }, { type: 'landing', x: -22, z: -29, a: 0, w: 3.5 },
        { type: 'mini', id: 'mini', x: -30, z: 21, a: 0, w: 7 },
        { type: 'ledge', id: 'ledgeA', x: -22, z: -14, a: 0, w: 1.4, len: 8, h: .45 }, { type: 'ledge', id: 'ledgeB', x: -22, z: -10, a: 0, w: 1.4, len: 8, h: .6 },
        { type: 'qp', x: 6, z: -24.5, a: -PI2, w: 7 },
        { type: 'stairs', id: 'stairs', x: 8, z: -17, a: 0, w: 3.5, n: 6, top: 3 }
      ]
    });
    window.parkExtraAt = F.extraAt; window.PARK_FEATURES = F;
  });
  /* spawn plaza + wall detail via PROPS (W10 models; placeholders until merged) */
  safe('plaza', () => {
    if (!window.PROPS) return; U.beginArea('park'); try {
    const put = (type, list) => { const b = U.placeProps(type, list.map(p => ({ x: p.x, y: BASE, z: p.z, ry: p.ry || 0, s: p.s }))); list.forEach(p => U.propCollider(type, p.x, p.z, p.ry || 0, BASE, p.s || 1)); return b; };
    put('bench', [{ x: -12, z: -16.5, ry: Math.PI }, { x: -3, z: -16.5, ry: Math.PI }]);
    put('planter', [{ x: -16, z: -16.5 }, { x: -7.5, z: -16.5 }, { x: 1, z: -16.5 }]);
    put('bin', [{ x: -9.8, z: -16.8 }]);
    put('bollard', [-12, -10, -8, -6, -4].map(x => ({ x, z: -19 })));
    put('tree_broadleaf', [{ x: -18, z: -5, s: .9 }, { x: -2, z: -10, s: .8 }]);
    /* wall by the shop (x 25..40, z -6): benches, planters, bollards along the foot of the wall */
    put('bench', [{ x: 23.2, z: -9, ry: PI2 }, { x: 23.2, z: -3, ry: PI2 }]);
    put('planter', [{ x: 23.3, z: -12 }, { x: 23.3, z: 0 }, { x: 23.3, z: -6 }]);
    put('bike_rack', [{ x: 23.4, z: -15, ry: PI2 }]);
} finally { U.flushArea(); }
  });
  window.PARK_FEATURES_READY = true;
})();
