/* Teleport, respawn, unstuck and out-of-bounds safety nets.
   OWNER: W1 Gameplay Developer.  (Phase-0 split of v2.9 game.js teleport + polish.js section 5)
   Contract: window.teleport('park'|'city'|zoneId), window.respawn(msg); emits 'respawn' {reason}. */
function teleport(dest) {
  if (typeof closeWorldMap === 'function') closeWorldMap();
  S.v = 0; S.air = 0; S.vy = 0; S.pvy = 0; S.crash = 0; S.spin = S.pit = 0; S.lean = S.cz = 0; S.wh = 0; S.whT = 0; S.hand = 0; cameraYaw = 0; cameraPitch = 0;
  if (window.RACE && RACE.state.st !== 'idle') RACE.reset();
  if (dest === 'city') { S.x = cityStart.x; S.z = cityStart.z; S.h = cityStart.h; } else { S.x = -8; S.z = -8; S.h = 0; }
  S.y = H(S.x, S.z); S.lx = S.x; S.lz = S.z; cam.position.set(S.x - Math.sin(S.h) * 6, S.y + 3, S.z - Math.cos(S.h) * 6);
  pop(dest === 'city' ? 'CITY · CROSS THE LINE TO RACE' : 'SKATEPARK', 1600);
  GAME.emit('respawn', { reason: 'teleport', dest });
}
window.teleport = teleport;
(function () {
  'use strict';
  const C = window.CITY;
  const blocked = (x, z) => !!(window.cityBlockedAt && window.cityBlockedAt(x, z));
  function respawn(msg) {
    S.v = 0; S.air = 0; S.vy = 0; S.pvy = 0; S.crash = 0; S.spin = S.pit = 0; S.lean = S.cz = 0; S.wh = 0; S.whT = 0; S.hand = 0; S.st = 0;
    const inCity = S.x > 93;
    if (inCity && C) {
      const Rr = C.route, N = Rr.length; let bi = 0, bd = 1e9;
      for (let i = 0; i < N; i++) { const d = Math.hypot(Rr[i][0] - S.x, Rr[i][1] - S.z); if (d < bd) { bd = d; bi = i; } }
      const a = Rr[bi], b = Rr[(bi + 2) % N]; S.x = a[0]; S.z = a[1]; S.h = Math.atan2(b[0] - a[0], b[1] - a[1]);
    } else { S.x = -8; S.z = -8; S.h = 0; }
    S.y = H(S.x, S.z); S.lx = S.x; S.lz = S.z; cameraYaw = 0; cameraPitch = 0;
    cam.position.set(S.x - Math.sin(S.h) * 6, S.y + 3, S.z - Math.cos(S.h) * 6);
    pop(msg || 'Back on track', 1300);
    GAME.emit('respawn', { reason: msg || 'manual' });
  }
  window.respawn = respawn;
  let stuck = 0, lastMsg = 0;
  function nudgeOut() {
    for (let r = .6; r <= 4; r += .6) for (let a = 0; a < 12; a++) { const x = S.x + Math.cos(a * .5236) * r, z = S.z + Math.sin(a * .5236) * r; if (!blocked(x, z)) { S.x = x; S.z = z; S.v = 0; return; } }
    respawn('Back on the road');
  }
  GAME.hook('step', dt => {
    if (window.parkReady && blocked(S.x, S.z) && !S.air) nudgeOut();
    if ((k.t || k.w) && S.v < .4 && !S.air && !S.crash && !(window.RACE && RACE.state.st === 'cd')) stuck += dt; else stuck = 0;
    if (stuck > 2.6 && performance.now() - lastMsg > 4000) { lastMsg = performance.now(); pop('Stuck? Tap Reset', 2200); }
    if (stuck > 7) { stuck = 0; respawn('Back on the road'); }
    if (Math.abs(S.x) > 268 || Math.abs(S.z) > 268) respawn('Out of bounds');
  }, 30);
})();
