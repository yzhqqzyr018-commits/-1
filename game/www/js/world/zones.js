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
