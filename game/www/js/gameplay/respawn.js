/* Teleport, respawn, unstuck and out-of-bounds safety nets.
   OWNER: W1 Gameplay Developer.  (Phase-0 split of v2.9 game.js teleport + polish.js section 5)
   Contract: window.teleport('park'|'city'|zoneId), window.respawn(msg); emits 'respawn' {reason, x, z, dest?}.
   Spawn points: GAME.world.spawns[name] = {x, z, h} (W2). teleport(dest) looks for spawns[dest], then dest+'-start' /
   dest+'Start' / 'start-'+dest, then ZONES.get(dest).center, then the v2.9 defaults (park -8,-8 / cityStart).
   Every landing spot is checked ("never spawn inside objects": terrain hole, city blocks, park pit, colliders, trees) and
   moved to the nearest free spot. A safe-position log (last good ground position) is used for out-of-bounds / stuck recovery. */
const SPAWN_PARK = { x: -8, z: -8, h: 0 };
function isFree(x, z) {
  if (!Number.isFinite(H(x, z))) return false;
  if (window.cityBlockedAt && window.cityBlockedAt(x, z)) return false;
  if (window.parkReady && window.parkHeightAt && window.parkPit) { const ph = window.parkHeightAt(x, z); if (Number.isFinite(ph) && ph < 5.29) return false; }
  if (PHYS.colBlocked(x, z, PHYS.gTop(x, z), .45)) return false;
  for (let i = 0; i < trees.length; i++) { const t = trees[i], dx = x - t[0], dz = z - t[1]; if (dx * dx + dz * dz < 1.6) return false; }
  const et = window.envTrees; if (et) for (let i = 0; i < et.length; i++) { const t = et[i], dx = x - t[0], dz = z - t[1]; if (dx * dx + dz * dz < 1.6) return false; }
  return true;
}
/* nearest free point to (x,z) within maxR (returns {x,z} or null) */
const _fp = { x: 0, z: 0 };
function findFree(x, z, maxR) {
  if (isFree(x, z)) { _fp.x = x; _fp.z = z; return _fp; }
  for (let r = .7; r <= (maxR || 6); r += .7) { const n = Math.max(8, Math.round(r * 6)); for (let a = 0; a < n; a++) { const xx = x + Math.cos(a / n * 2 * PI) * r, zz = z + Math.sin(a / n * 2 * PI) * r; if (isFree(xx, zz)) { _fp.x = xx; _fp.z = zz; return _fp; } } }
  return null;
}
function spawnPoint(dest) {
  const sp = GAME.world.spawns, names = [dest, dest + '-start', dest + 'Start', 'start-' + dest, dest + '_start'];
  for (const n of names) { const s = sp[n]; if (s && Number.isFinite(s.x) && Number.isFinite(s.z)) return { x: s.x, z: s.z, h: s.h || 0 }; }
  if (dest === 'city') return { x: cityStart.x, z: cityStart.z, h: cityStart.h };
  if (dest === 'park' || !window.ZONES || !ZONES.get || !ZONES.get(dest)) return { x: SPAWN_PARK.x, z: SPAWN_PARK.z, h: SPAWN_PARK.h };
  const z = ZONES.get(dest), c = z.center || [0, 0]; return { x: c[0], z: c[1], h: 0 };
}
function placeAt(x, z, h) {
  PHYS.sync(); PHYS.resetState();
  const f = findFree(x, z, 8); if (f) { x = f.x; z = f.z; }
  S.x = x; S.z = z; S.h = h; S.y = PHYS.gTop(S.x, S.z); S.lx = S.x; S.lz = S.z; cameraYaw = 0; cameraPitch = 0;
  cam.position.set(S.x - Math.sin(S.h) * 6, S.y + 3, S.z - Math.cos(S.h) * 6);
}
function teleport(dest) {
  if (typeof closeWorldMap === 'function') closeWorldMap();
  if (window.RACE && RACE.state.st !== 'idle') RACE.reset();
  const sp = spawnPoint(dest || 'park'); placeAt(sp.x, sp.z, sp.h);
  pop(dest === 'city' ? 'CITY · CROSS THE LINE TO RACE' : dest === 'park' || !dest ? 'SKATEPARK' : (window.ZONES && ZONES.get(dest) && ZONES.get(dest).name) || 'TELEPORT', 1600);
  GAME.emit('respawn', { reason: 'teleport', dest, x: S.x, z: S.z });
}
window.teleport = teleport;
(function () {
  'use strict';
  const C = window.CITY, blocked = (x, z) => !!(window.cityBlockedAt && window.cityBlockedAt(x, z));
  /* ring buffer of recent safe ground positions (taken every 0.5 s while riding) */
  const LOG = 8, lx = new Float32Array(LOG), lz = new Float32Array(LOG), lh = new Float32Array(LOG); let ln = 0, lt = 0;
  function safeSpot() { if (ln < 4) return null; const i = (ln - 4) % LOG; return { x: lx[i], z: lz[i], h: lh[i] }; }
  function respawn(msg, safe) {
    let x, z, h; const sp = safe ? safeSpot() : null;
    if (sp) { x = sp.x; z = sp.z; h = sp.h; }
    else if (S.x > 93 && C) {
      const Rr = C.route, N = Rr.length; let bi = 0, bd = 1e9;
      for (let i = 0; i < N; i++) { const d = Math.hypot(Rr[i][0] - S.x, Rr[i][1] - S.z); if (d < bd) { bd = d; bi = i; } }
      const a = Rr[bi], b = Rr[(bi + 2) % N]; x = a[0]; z = a[1]; h = Math.atan2(b[0] - a[0], b[1] - a[1]);
    } else { const p = spawnPoint('park'); x = p.x; z = p.z; h = p.h; }
    placeAt(x, z, h); ln = 0; stuck = 0; still = 0;
    pop(msg || 'Back on track', 1300);
    GAME.emit('respawn', { reason: msg || 'manual', x: S.x, z: S.z });
  }
  window.respawn = respawn;
  let nudged = false, stuck = 0, lastMsg = 0, still = 0, ax = 0, az = 0, at = 0;
  function nudgeOut() {
    const f = findFree(S.x, S.z, 4);
    if (f) { S.x = f.x; S.z = f.z; S.v = 0; S.y = PHYS.gTop(S.x, S.z); return; }
    respawn('Back on the road', true);
  }
  GAME.hook('step', dt => {
    const grounded = !S.air && !S.crash && S.grind === null;
    if (window.parkReady && grounded && (blocked(S.x, S.z) || PHYS.colBlocked(S.x, S.z, S.y, .12))) nudgeOut();
    /* safe log */
    if (grounded && S.v > 1 && (lt += dt) > .5) { lt = 0; if (isFree(S.x, S.z)) { const i = ln % LOG; lx[i] = S.x; lz[i] = S.z; lh[i] = S.h; ln++; } }
    /* stuck: throttle held but not moving (also catches slow pushing against a wall) */
    const pushing = (k.t || k.w) && !S.air && !S.crash && S.grind === null && !(window.RACE && RACE.state.st === 'cd');
    if (pushing && S.v < .4) stuck += dt; else stuck = 0;
    if (pushing) { at += dt; if (at > 3) { const d = Math.hypot(S.x - ax, S.z - az); still = d < 1.0 ? still + 1 : 0; ax = S.x; az = S.z; at = 0; } } else { at = 0; still = 0; ax = S.x; az = S.z; }
    if (stuck > 2.6 && performance.now() - lastMsg > 4000) { lastMsg = performance.now(); pop('Stuck? Tap Reset', 2200); }
    if (stuck > 4.5 && !nudged) { nudged = true; nudgeOut(); }
    if (stuck <= 0) nudged = false;
    if (stuck > 8 || still >= 3) { stuck = 0; still = 0; respawn('Back on the road', true); }
    if (Math.abs(S.x) > 268 || Math.abs(S.z) > 268) respawn('Out of bounds', true);
  }, 30);
})();
