/* New explorable areas (link road park<->city, stunt zone, plaza, …).
   OWNER: W2 World Designer.
   Contract: register zones with window.ZONES.add({id, name, center:[x,z], radius}) so the map/HUD/modes can
   show them; emit GAME.emit('zone:enter', {id, name}) when the rider enters one. Collision/height for new
   geometry must be added through H(x,z) (terrain.js) or window.zoneHeightAt(x,z) — physics reads H(). */
window.ZONES = (function () {
  const list = [];
  return { add(z) { list.push(z); return z; }, list() { return list.slice(); }, get(id) { return list.find(z => z.id === id); } };
})();
ZONES.add({ id: 'park', name: 'SKATEPARK', center: [0, 0], radius: 85 });
ZONES.add({ id: 'city', name: 'CITY', center: [150, -10], radius: 60 });
/* ---- v3 zones, spawns and zone enter/leave events ---- */
ZONES.add({ id: 'link', name: 'PARK ROAD', center: [84, 21], radius: 30, kind: 'road' });
(function () {
  const sp = GAME.world.setSpawn;
  sp('park', { x: -8, z: -8, h: 0 });
  sp('city', window.cityStart ? { x: cityStart.x, z: cityStart.z, h: cityStart.h } : { x: 136.4, z: -17, h: -Math.PI / 2 });
  sp('link', { x: 64, z: 22, h: Math.PI / 2 });
  /* nearest-zone tracking (every 6th frame, no allocation): emits zone:enter / zone:leave {id, name} */
  let cur = null, tick = 0;
  GAME.hook('frame', () => {
    if ((tick = (tick + 1) % 6) || typeof S === 'undefined') return;
    let best = null, bd = 1e9; const L = ZONES.list();
    for (let i = 0; i < L.length; i++) { const z = L[i], d = Math.hypot(S.x - z.center[0], S.z - z.center[1]) / z.radius; if (d < 1 && d < bd) { bd = d; best = z; } }
    if ((best && best.id) !== (cur && cur.id)) { if (cur) GAME.emit('zone:leave', { id: cur.id, name: cur.name }); cur = best; if (cur) GAME.emit('zone:enter', { id: cur.id, name: cur.name }); }
  }, 77);
})();
/* surface under (x,z): 'asphalt' | 'concrete' | 'wood' | 'grass' | 'metal' (audio / dust). Allocation free. */
window.surfaceAt = function (x, z) {
  if (window.cityHeightAt && Number.isFinite(window.cityHeightAt(x, z))) return 'asphalt';
  const r = WORLD.surface(x, z);
  if (r !== null) { const q = WORLD.query(x, z); return Math.abs(q.lat) <= WORLD.ROAD_HALF ? 'asphalt' : 'concrete'; }
  const ph = window.parkHeightAt ? window.parkHeightAt(x, z) : null;
  if (ph !== null && ph !== undefined) { if (window.PARK_FEATURES && window.PARK_FEATURES.woodAt && window.PARK_FEATURES.woodAt(x, z)) return 'wood'; return 'concrete'; }
  if (window.HARBOUR && window.HARBOUR.surfaceAt) { const s = window.HARBOUR.surfaceAt(x, z); if (s) return s; }
  return 'grass';
};
