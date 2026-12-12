/* Scooter physics: speed, steering, slopes, jumps, air tricks, landings, crashes, collisions.
   OWNER: W1 Gameplay Developer.  (Phase-0 split of v2.9 game.js)
   Contract:
     global S (player state), step(dt) fixed 1/60 s, bail(), land(), moveCol(), H(x,z) from terrain.js
     reads  GAME.vehicle = {topSpeed km/h, accel, handling, jump, spin}  (set by progression on equip/upgrade)
     emits  'takeoff' {speed, vy}   'jump' {vy}   'land' {spin, flips, clean, impact, air, hands}
            'crash' {impact, reason}   'wheelie' {time}   'collide' {impact}
   Physics never pays cash or shows trick text: it only emits events. W6 (score.js) turns them into
   points/combos and emits 'reward' {cash, xp, reason}; W7 (progression) is the only place cash changes. */
const CS0 = window.cityStart || { x: 136.4, z: -17, h: -PI / 2 };
const S = { x: CS0.x, z: CS0.z, h: CS0.h, v: 0, y: 0, vy: 0, pvy: 0, air: 0, spin: 0, pit: 0, lean: 0, gp: 0, wh: 0, whT: 0, whS: 0, cash: 0, crash: 0, cs: 1, cz: 0, mode: 1, lvl: 0, hand: 0, jd: 0, fp: 0, own: ['classic'], eq: 'classic' };
const MX = [35, 62, 92], MN = ['ECO', 'SPORT', 'RACE'];
GAME.vehicle = GAME.vehicle || { topSpeed: 0, accel: 1, handling: 1, jump: 1, spin: 1 };
window.onParkHeightReady = () => { S.y = H(S.x, S.z); S.pvy = 0; };
window.onCityHeightReady = () => { S.y = H(S.x, S.z); S.pvy = 0; cam.position.set(S.x - Math.sin(S.h) * 6, S.y + 3, S.z - Math.cos(S.h) * 6); };
function bail() {
  GAME.emit('crash', { impact: Math.abs(S.vy) + S.v, speed: S.v });
  S.crash = 2.4; S.v *= .4; S.air = 0; S.spin = S.pit = 0; S.cs = R() < .5 ? 1 : -1; S.whT = 0; pop('Wipeout!', 2000);
}
function land() {
  const a = Math.abs(S.spin), n = Math.round(a / PI), es = Math.abs(a - n * PI), fl = Math.round(-S.pit / (2 * PI)), ef = Math.abs(-S.pit - fl * 2 * PI);
  const impact = -S.vy;
  if ((n || fl || S.vy < -14) && (es > .8 || ef > .9 || S.vy < -14)) bail();
  else {
    GAME.emit('land', { spin: n * 180, flips: fl, clean: es < .35 && ef < .4, impact, hands: S.hand, manual: S.whS });
  }
  S.air = 0; S.spin = 0; S.pit = 0; S.vy = 0; S.hand = 0;
}
/* collision: move (dx,dz); block void/edges and walls taller than maxStep above y. returns true if blocked */
function moveCol(dx, dz, maxStep, allowPit) {
  if (!window.parkReady) { S.x += dx; S.z += dz; return false; }
  const ox = S.x, oz = S.z, ok = (x, z) => { const g = H(x, z), ph = window.parkHeightAt ? window.parkHeightAt(x, z) : null, blocked = window.cityBlockedAt && window.cityBlockedAt(x, z); return Number.isFinite(g) && g - S.y <= maxStep && !blocked && (allowPit || !Number.isFinite(ph) || ph >= 5.29); };
  const nx = ox + dx, nz = oz + dz;
  moveCol.bx = 0; moveCol.bz = 0;
  if (ok(nx, nz)) { S.x = nx; S.z = nz; return false; }
  if (ok(nx, oz)) { S.x = nx; moveCol.bz = 1; return true; }
  if (ok(ox, nz)) { S.z = nz; moveCol.bx = 1; return true; }
  moveCol.bx = moveCol.bz = 1; return true;
}
function hitWall() {
  const v = S.v, f = [Math.sin(S.h), Math.cos(S.h)], bx = moveCol.bx, bz = moveCol.bz, imp = bx && bz ? v : bx ? Math.abs(f[0]) * v : Math.abs(f[1]) * v;
  if (imp > 12 && !S.crash) { bail(); return; }
  S.v = v * (1 - .5 * Math.min(1, imp / Math.max(v, .1)));
  if (bx !== bz) { const hT = bx ? (f[1] >= 0 ? 0 : PI) : (f[0] >= 0 ? PI / 2 : -PI / 2); let d = hT - S.h; d = ((d + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; if (Math.abs(d) < 1.25) S.h += Math.max(-.05, Math.min(.05, d * .35)); }
  if (imp > 6 && !S.crash && (!hitWall.t || performance.now() - hitWall.t > 900)) { hitWall.t = performance.now(); pop('Bonk!', 500); GAME.emit('collide', { impact: imp }); }
}
function treeHit(t) { const dx = S.x - t[0], dz = S.z - t[1], d2 = dx * dx + dz * dz; if (d2 < .6 && S.y - t[2] < 4) { const d = Math.sqrt(d2) || .01; S.x += dx / d * .12; S.z += dz / d * .12; if (S.v > 11 && !S.crash) bail(); else S.v *= .8; } }
function step(dt) {
  const veh = GAME.vehicle, mx = (MX[S.mode] + S.lvl * 5 + (window.scBonus || 0) + (veh.topSpeed || 0)) / 3.6, sg = (k.r ? 1 : 0) - (k.l ? 1 : 0), f = [Math.sin(S.h), Math.cos(S.h)];
  if (S.crash) { S.crash -= dt; if (S.crash <= 0) { S.crash = 0; S.v = 0; S.pvy = 0; S.lean = 0; } S.v *= Math.max(0, 1 - 3 * dt); if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, 1.0, false)) S.v = 0; S.y = H(S.x, S.z); }
  else if (S.air) {
    S.vy -= 9.8 * dt; S.y += S.vy * dt; if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, .5, true)) S.v *= .4; S.spin -= sg * 7 * dt; if (k.b) S.pit -= 7 * dt; if (k.nh || k.oh) S.hand = 1;
    const g = H(S.x, S.z);
    if (S.y <= g) { S.y = g; land(); if (window.parkReady && window.parkPit && window.parkPit(S.x, S.z)) { S.x = S.lx !== undefined ? S.lx : -8; S.z = S.lz !== undefined ? S.lz : -8; S.v = 0; S.y = H(S.x, S.z); pop('Oops! Back to the park', 1400); } }
  }
  else {
    const wOn = !!(k.w && (S.v > 2 || S.wh > .05)), cap = mx * (wOn ? 1.25 : 1); S.boost = wOn;
    if (k.t || k.w) S.v += (6 + (wOn ? 5 : 0)) * (window.scAcc || 1) * (veh.accel || 1) * Math.max(0, 1 - S.v / cap) * dt;
    S.v -= (.22 + .009 * S.v) * dt; if (k.b) S.v -= 16 * dt; S.v = Math.max(0, S.v); S.v = Math.min(wOn ? cap : Math.max(mx, S.v - 8 * dt), S.v);
    const sl = (H(S.x + f[0] * .6, S.z + f[1] * .6) - H(S.x - f[0] * .6, S.z - f[1] * .6)) / 1.2; S.v = Math.max(0, S.v - 7.2 * sl * dt * .65); S.gp += (-Math.atan(sl) - S.gp) * Math.min(1, dt * 10);
    S.st = (S.st || 0) + (sg - (S.st || 0)) * Math.min(1, dt * 11); S.h -= S.st * 2.7 * Math.min(1, S.v / 2.5) / (1 + S.v / 15) * dt; if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, .9) && S.v > .5) hitWall();
    const g = H(S.x, S.z), dy = g - S.y, vs = Math.max(-30, Math.min(30, dy / dt));
    if (S.v > 3 && vs - S.pvy < -8) { S.air = 1; S.vy = S.pvy; S.spin = 0; S.pit = 0; S.hand = 0; GAME.emit('takeoff', { speed: S.v, vy: S.vy }); } else { S.pvy += (vs - S.pvy) * .5; S.y = g; }
    if (k.j && !S.jd && !S.air) { S.jd = 1; S.air = 1; S.vy = S.pvy + 4.2; S.spin = 0; S.pit = 0; GAME.emit('jump', { vy: S.vy, speed: S.v }); }
    if (k.w && S.v > 2) { S.wh += (.5 - S.wh) * Math.min(1, dt * 6); S.whT += dt; }
    else { S.wh -= S.wh * Math.min(1, dt * 8); if (S.whT > .4) GAME.emit('wheelie', { time: S.whT }); S.whS = S.whT; S.whT = 0; }
    for (const t of trees) treeHit(t); if (window.envTrees) for (const t of window.envTrees) treeHit(t);
    S.lean += (sg * Math.min(S.v / 18, 1) * .35 - S.lean) * Math.min(1, dt * 8);
  }
  if (!k.j) S.jd = 0; S.x = Math.max(-270, Math.min(270, S.x)); S.z = Math.max(-270, Math.min(270, S.z));
  if (!Number.isFinite(H(S.x, S.z))) { S.x = S.lx !== undefined ? S.lx : 136.4; S.z = S.lz !== undefined ? S.lz : -17; S.v = 0; S.y = H(S.x, S.z); S.air = 0; S.vy = 0; } else { S.lx = S.x; S.lz = S.z; }
  if (S.crash) { S.cz += (1.45 * S.cs - S.cz) * Math.min(1, dt * 8); } else S.cz -= S.cz * Math.min(1, dt * 10);
}
