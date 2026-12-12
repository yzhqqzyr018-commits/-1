/* Shared PBR material + texture library.
   OWNER: W9 AAA Graphics Artist & Visual Director.
   Contract: MATS.get(name) -> shared THREE.MeshStandardMaterial (never mutate per-object; clone if needed).
   Names promised to other workers: asphalt, road_marking, concrete, sidewalk, brick, plaster, metal_painted,
   steel, chrome, aluminium, wood_planks, grass, dirt, rubber, plastic_black, plastic_white, glass, emissive_warm,
   paint (scooter body), skatepark_concrete. Phase-0 stubs return plain colored materials. */

/* v2.9 helper: flat colour + speckle noise canvas texture (used by terrain, props, scooter grip) */
function nt(a, rep) {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.fillStyle = a; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2800; i++) { const g = R() * 255 | 0; x.fillStyle = `rgba(${g},${g},${g},.1)`; x.fillRect(R() * 128, R() * 128, 2, 2); }
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(rep, rep); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
}

window.MATS = (function () {
  const cache = Object.create(null);
  const STUB = {
    asphalt: [0x3b3d40, .95, 0], road_marking: [0xf2f0e6, .8, 0], concrete: [0x9a9a96, .9, 0], sidewalk: [0xb4b0a6, .9, 0],
    brick: [0x9b5a43, .9, 0], plaster: [0xd8d0c0, .9, 0], metal_painted: [0x4a5560, .5, .5], steel: [0xaab0b8, .3, .9],
    chrome: [0xe8e8e8, .12, 1], aluminium: [0xc8ccd0, .35, .9], wood_planks: [0xb58a55, .85, 0], grass: [0x5f7a4a, 1, 0],
    dirt: [0x7a6248, 1, 0], rubber: [0x111113, .95, 0], plastic_black: [0x16181c, .5, 0], plastic_white: [0xeeeeee, .5, 0],
    glass: [0x9fc3d8, .05, .1], emissive_warm: [0xfff2d0, .5, 0], paint: [0xff7a1a, .35, .3], skatepark_concrete: [0xa8a8a4, .85, 0]
  };
  return {
    get(name) {
      if (cache[name]) return cache[name];
      const s = STUB[name] || [0xff00ff, .5, 0];
      const m = new T.MeshStandardMaterial({ color: s[0], roughness: s[1], metalness: s[2] });
      if (name === 'emissive_warm') { m.emissive.setHex(0xffd890); m.emissiveIntensity = 1; }
      if (name === 'glass') { m.transparent = true; m.opacity = .45; }
      m.name = 'MATS.' + name;
      return (cache[name] = m);
    },
    names() { return Object.keys(STUB); }
  };
})();
