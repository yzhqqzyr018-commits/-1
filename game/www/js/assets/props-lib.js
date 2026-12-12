/* Procedural prop library — street furniture, vegetation, vehicles, skate features.
   OWNER: W10 Senior 3D Model Architect & Asset Quality Inspector.
   Contract:
     PROPS.make(type, opts?)            -> THREE.Object3D (origin at ground, +Z forward, metres)
     PROPS.instance(type, list, opts?)  -> THREE.Object3D with InstancedMesh(es) for many copies;
                                           list = [{x,y,z,ry,s}]
     PROPS.types()                      -> array of implemented type names
     PROPS.footprint(type)              -> {r} collision radius (m) or null
   Types promised to W2 (World): streetlight, bench, bin, hydrant, bollard, planter, bus_stop,
   traffic_light, sign_stop, sign_speed, billboard, barrier, cone, fence, rail_grind, box_grind,
   kicker, quarter_pipe, funbox, tree_broadleaf, tree_pine, tree_palm, bush, rock, car_sedan,
   car_hatch, van, bike_rack, picnic_table, flag, trash_bag, manhole.
   Phase-0 stub: every type returns a labelled placeholder box so world layout can start immediately. */
window.PROPS = (function () {
  const impl = Object.create(null);       // type -> function(opts) => Object3D   (W10 fills this)
  const SIZE = { streetlight: [.3, 6, .3], bench: [1.8, .9, .6], bin: [.6, 1, .6], hydrant: [.4, .8, .4], bollard: [.2, 1, .2],
    planter: [1.4, .8, 1.4], bus_stop: [4, 2.6, 1.6], traffic_light: [.4, 4.5, .4], sign_stop: [.8, 2.4, .1], sign_speed: [.8, 2.4, .1],
    billboard: [6, 5, .4], barrier: [2, 1, .5], cone: [.4, .7, .4], fence: [3, 1.2, .1], rail_grind: [6, .6, .2], box_grind: [4, .5, 1],
    kicker: [2, 1, 3], quarter_pipe: [6, 2.5, 3], funbox: [6, 1, 6], tree_broadleaf: [5, 8, 5], tree_pine: [3, 9, 3], tree_palm: [3, 8, 3],
    bush: [1.5, 1, 1.5], rock: [1.5, .9, 1.2], car_sedan: [1.8, 1.45, 4.6], car_hatch: [1.75, 1.5, 4], van: [2, 2.3, 5.2],
    bike_rack: [2, .9, .6], picnic_table: [1.8, .8, 1.6], flag: [.1, 6, .1], trash_bag: [.5, .6, .5], manhole: [.8, .02, .8] };
  const ph = new T.MeshStandardMaterial({ color: 0xff00aa, roughness: .6 });
  function placeholder(type) {
    const s = SIZE[type] || [1, 1, 1];
    const m = new T.Mesh(new T.BoxGeometry(s[0], s[1], s[2]), ph); m.position.y = s[1] / 2;
    const g = new T.Group(); g.add(m); g.name = 'PROP_PLACEHOLDER_' + type; g.userData.placeholder = true; return g;
  }
  return {
    register(type, fn) { impl[type] = fn; },
    make(type, opts = {}) { return impl[type] ? impl[type](opts) : placeholder(type); },
    instance(type, list, opts = {}) {
      const g = new T.Group(); g.name = 'PROPS_' + type;
      for (const p of list) { const o = this.make(type, opts); o.position.set(p.x, p.y || 0, p.z); o.rotation.y = p.ry || 0; if (p.s) o.scale.setScalar(p.s); g.add(o); }
      return g;
    },
    types() { return Object.keys(impl); },
    footprint(type) { const s = SIZE[type]; return s ? { r: Math.max(s[0], s[2]) / 2 } : null; }
  };
})();
