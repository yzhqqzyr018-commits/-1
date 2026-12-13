/* Scooter physics: speed, steering, slopes, jumps, landings, grinds, crashes, collisions.
   OWNER: W1 Gameplay Developer.  (Phase-0 split of v2.9 game.js, rebuilt in v3.0)

   Fixed 60 Hz step: step(dt) is called by js/core/loop.js. Tricks live in tricks.js (TRICKS), respawn in respawn.js.
   Contract:
     global S (player state), step(dt), bail(), land(), moveCol(), H(x,z) from terrain.js
     reads  GAME.vehicle = {topSpeed km/h bonus, accel, handling, jump, spin}  (set by progression on equip/upgrade;
                defaults 0/1/1/1/1 reproduce v2.9)          window.scBonus / window.scAcc (v2.9 scooter stats, still honoured)
            GAME.input.analog = {steer -1..1, throttle 0..1} (optional joystick), GAME.world.colliders / rails / spawns
     emits  'takeoff' {speed, vy}   'jump' {vy, speed}
            'land'   {spin deg, flips, clean, impact, hands, manual, quality, air, front}   quality = 'perfect'|'clean'|'sloppy'
                     (a bailed landing emits 'crash' {reason:'landing', quality:'bail'} instead of 'land')
            'crash'  {impact, speed, reason}   'collide' {impact}   'wheelie' {time} (plain wheelie ended)
            'grind:start' {rail, kind, time:0}   'grind:end' {rail, kind, time, reason:'end'|'jump'|'fall', fail}
            trick events: see tricks.js
   Physics never pays cash or shows trick text: it only emits events. W6 (score.js) turns them into
   points/combos and emits 'reward' {cash, xp, reason}; W7 (progression) is the only place cash changes.

   S fields (v2.9): x y z h v vy pvy air spin pit lean gp wh whT whS st boost crash cs cz hand jd mode lvl cash own eq lx lz
   S fields for animation (W11) — all written only here, all safe to read every frame:
     S.acc    0..1   throttle load (smoothed; 1 = full throttle, ramps in ~0.15 s)
     S.brk    0..1   brake load (progressive: ramps in ~0.55 s of hold, releases fast)
     S.susp   0..1   suspension compression: impulse on landings / bumps / curbs, decays in ~0.3 s
     S.wob    0..1   landing / collision wobble (sloppy landing ~0.7), decays in ~0.6 s
     S.grind  null | rail id (string/number) while grinding; S.gkind 'grind'|'boardslide'; S.bal -1..1 balance on the rail
     S.manual bool   rider is on one wheel on the ground (manual, or nose manual when S.nose is true); wheelie boost keeps S.wh
     S.nose   bool   nose manual (front wheel only: brake + wheelie)
     S.ap     rad    scooter pitch attitude in the air (nose up +), eases to the ground slope when throttle is held
     S.airT   s      time since take-off (0 on the ground)
   Collider shapes (GAME.world.colliders): {shape:'circle',x,z,r,top} | {shape:'box',x,z,hw,hd,rot,top}; rot is a Y rotation
   (three.js sense: world = Ry(rot)*local). A collider whose top is <= 0.4 m above the rider's feet is ridden over
   (the ground rises to its top), anything taller blocks and the rider slides along it. */
const CS0 = window.cityStart || { x: 136.4, z: -17, h: -PI / 2 };
const S = { x: CS0.x, z: CS0.z, h: CS0.h, v: 0, y: 0, vy: 0, pvy: 0, air: 0, spin: 0, pit: 0, lean: 0, gp: 0, wh: 0, whT: 0, whS: 0, cash: 0, crash: 0, cs: 1, cz: 0, mode: 1, lvl: 0, hand: 0, jd: 0, fp: 0, own: ['classic'], eq: 'classic',
  st: 0, boost: false, acc: 0, brk: 0, susp: 0, wob: 0, grind: null, gkind: '', bal: 0, manual: false, nose: false, ap: 0, airT: 0 };
const MX = [35, 62, 92], MN = ['ECO', 'SPORT', 'RACE'];
const MODE_ACC = [.8, 1, 1.25];   /* per-mode thrust multiplier (ECO gentle, SPORT = v2.9, RACE punchy) */
GAME.vehicle = GAME.vehicle || { topSpeed: 0, accel: 1, handling: 1, jump: 1, spin: 1 };
window.onParkHeightReady = () => { S.y = H(S.x, S.z); S.pvy = 0; };
window.onCityHeightReady = () => { S.y = H(S.x, S.z); S.pvy = 0; cam.position.set(S.x - Math.sin(S.h) * 6, S.y + 3, S.z - Math.cos(S.h) * 6); };

const PHYS = window.PHYS = (function () {
  const P = { t: 0, PR: .3, CSTEP: .4, ASTEP: .2 };
  /* ---------- tiny spatial hash (cell lists, no per-step allocation) ---------- */
  function Hash(cs) { this.cs = cs; this.m = new Map(); }
  Hash.prototype.key = function (ix, iz) { return ((ix + 1024) << 11) | (iz + 1024); };
  Hash.prototype.add = function (rec, x0, z0, x1, z1) {
    const cs = this.cs, a = Math.floor(x0 / cs), b = Math.floor(x1 / cs), c = Math.floor(z0 / cs), d = Math.floor(z1 / cs);
    for (let ix = a; ix <= b; ix++) for (let iz = c; iz <= d; iz++) { const kk = this.key(ix, iz); let l = this.m.get(kk); if (!l) { l = []; this.m.set(kk, l); } l.push(rec); }
  };
  Hash.prototype.at = function (x, z) { return this.m.get(this.key(Math.floor(x / this.cs), Math.floor(z / this.cs))); };
  const colH = new Hash(8), railH = new Hash(8);
  let colSrc = null, colN = -1, railSrc = null, railN = -1, dirty = true;
  P.nCol = 0; P.nRail = 0;
  GAME.on('world:collider', () => { dirty = true; }); GAME.on('world:rail', () => { dirty = true; });
  P.rebuild = function () {
    dirty = false; colH.m.clear(); railH.m.clear();
    const W = GAME.world, cl = W.colliders, rl = W.rails; colSrc = cl; colN = cl.length; railSrc = rl; railN = rl.length; P.nCol = P.nRail = 0;
    for (let i = 0; i < cl.length; i++) {
      const c = cl[i]; if (!c || c.solid === false || !Number.isFinite(c.x) || !Number.isFinite(c.z)) continue;
      const top = Number.isFinite(c.top) ? c.top : 99, isBox = c.shape === 'box';
      let rec;
      if (isBox) { const rot = c.rot || 0, hw = c.hw || .5, hd = c.hd || .5; rec = { box: 1, x: c.x, z: c.z, hw, hd, cs: Math.cos(rot), sn: Math.sin(rot), top }; const br = Math.hypot(hw, hd) + 1; colH.add(rec, c.x - br, c.z - br, c.x + br, c.z + br); }
      else { const r = c.r || .5; rec = { box: 0, x: c.x, z: c.z, r, top }; colH.add(rec, c.x - r - 1, c.z - r - 1, c.x + r + 1, c.z + r + 1); }
      P.nCol++;
    }
    for (let i = 0; i < rl.length; i++) {
      const r = rl[i]; if (!r || !r.a || !r.b) continue;
      const ax = r.a[0], ay = r.a[1], az = r.a[2], bx = r.b[0], by = r.b[1], bz = r.b[2], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
      if (len < .3) continue;
      const rec = { ax, ay, az, bx, by, bz, dx, dz, len, ux: dx / len, uz: dz / len, ang: Math.atan2(dx, dz), id: r.id !== undefined && r.id !== null ? r.id : 'rail' + i, kind: r.kind || 'rail' };
      railH.add(rec, Math.min(ax, bx) - 1.2, Math.min(az, bz) - 1.2, Math.max(ax, bx) + 1.2, Math.max(az, bz) + 1.2); P.nRail++;
    }
  };
  P.sync = function () { const W = GAME.world; if (dirty || colSrc !== W.colliders || colN !== W.colliders.length || railSrc !== W.rails || railN !== W.rails.length) P.rebuild(); };
  P.colAt = (x, z) => colH.at(x, z); P.railAt = (x, z) => railH.at(x, z);

  /* highest collider top under (x,z) that the rider can ride onto from height y (-1e9 when none) */
  P.colTop = function (x, z, y, step) {
    const l = colH.at(x, z); if (!l) return -1e9; let best = -1e9;
    for (let i = 0; i < l.length; i++) {
      const c = l[i], t = c.top; if (t <= best || t - y > step) continue;
      const dx = x - c.x, dz = z - c.z;
      if (c.box) { const lx = dx * c.cs - dz * c.sn, lz = dx * c.sn + dz * c.cs; if (lx < -c.hw || lx > c.hw || lz < -c.hd || lz > c.hd) continue; }
      else if (dx * dx + dz * dz > c.r * c.r) continue;
      best = t;
    }
    return best;
  };
  /* true when (x,z) at height y is inside a blocking collider (used by respawn "never spawn inside objects") */
  P.colBlocked = function (x, z, y, pad) {
    const l = colH.at(x, z); if (!l) return false; const pr = pad === undefined ? P.PR : pad;
    for (let i = 0; i < l.length; i++) {
      const c = l[i]; if (c.top - y <= P.CSTEP) continue; const dx = x - c.x, dz = z - c.z;
      if (c.box) { const lx = dx * c.cs - dz * c.sn, lz = dx * c.sn + dz * c.cs; if (Math.abs(lx) < c.hw + pr && Math.abs(lz) < c.hd + pr) return true; }
      else if (dx * dx + dz * dz < (c.r + pr) * (c.r + pr)) return true;
    }
    return false;
  };
  /* push the rider out of blocking colliders; returns true on contact, normal in P.nx/P.nz (pointing out of the obstacle) */
  P.nx = 0; P.nz = 0;
  P.colResolve = function (step) {
    const l = colH.at(S.x, S.z); if (!l) return false; let hit = false; const pr = P.PR;
    for (let i = 0; i < l.length; i++) {
      const c = l[i]; if (c.top - S.y <= step) continue; const dx = S.x - c.x, dz = S.z - c.z; let nx, nz, pen;
      if (c.box) {
        const lx = dx * c.cs - dz * c.sn, lz = dx * c.sn + dz * c.cs, qx = Math.max(-c.hw, Math.min(c.hw, lx)), qz = Math.max(-c.hd, Math.min(c.hd, lz)), ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
        let nlx, nlz;
        if (d2 > 1e-8) { if (d2 >= pr * pr) continue; const d = Math.sqrt(d2); nlx = ex / d; nlz = ez / d; pen = pr - d; }
        else { const px = c.hw - Math.abs(lx), pz = c.hd - Math.abs(lz); if (px < pz) { nlx = lx >= 0 ? 1 : -1; nlz = 0; pen = px + pr; } else { nlx = 0; nlz = lz >= 0 ? 1 : -1; pen = pz + pr; } }
        nx = nlx * c.cs + nlz * c.sn; nz = -nlx * c.sn + nlz * c.cs;
      } else {
        const d2 = dx * dx + dz * dz, rr = c.r + pr; if (d2 >= rr * rr) continue; const d = Math.sqrt(d2) || .001; nx = d2 > 1e-8 ? dx / d : 1; nz = d2 > 1e-8 ? dz / d : 0; pen = rr - d;
      }
      S.x += nx * pen; S.z += nz * pen; P.nx = nx; P.nz = nz; hit = true;
    }
    return hit;
  };
  /* ground height under (x,z): terrain or a ridable collider top */
  P.ground = function (x, z, y, step) { const g = H(x, z), t = P.colTop(x, z, y, step); return t > g ? t : g; };

  /* ---------- state helpers ---------- */
  P.resetState = function () {
    S.v = 0; S.vy = 0; S.pvy = 0; S.air = 0; S.crash = 0; S.spin = S.pit = 0; S.lean = S.cz = 0; S.wh = 0; S.whT = 0; S.whS = 0; S.hand = 0; S.st = 0; S.jd = 0;
    S.acc = S.brk = S.susp = S.wob = 0; S.grind = null; S.gkind = ''; S.bal = 0; S.manual = S.nose = false; S.ap = 0; S.airT = 0; S.boost = false;
    P.jbuf = 0; P.gcool = 0; P.coy = 0; P.pg = null; P.gr = null;
    if (window.TRICKS && TRICKS.reset) TRICKS.reset();
  };
  P.jbuf = 0; P.gcool = 0; P.coy = 0; P.pg = null; P.gr = null; P.gt = 0; P.gdir = 1; P.gseed = 0; P.jumped = false; P.lastWhManual = false;
  return P;
})();

/* ================= crash / landing ================= */
function bail(reason, quality) {
  GAME.emit('crash', { impact: Math.abs(S.vy) + S.v, speed: S.v, reason: reason || 'bail', quality: quality || 'bail' });
  if (S.grind !== null) endGrind('fall', true);
  if (window.TRICKS) TRICKS.fail();
  S.crash = 2.4; S.v *= .4; S.air = 0; S.spin = S.pit = 0; S.cs = R() < .5 ? 1 : -1; S.whT = 0; S.wh = 0; S.manual = S.nose = false; S.wob = 0; S.susp = .8; S.airT = 0; S.vy = 0; S.pvy = 0;
  pop('Wipeout!', 2000);
}
const QN = ['perfect', 'clean', 'sloppy', 'bail'];
/* landing severity 0 perfect / 1 clean / 2 sloppy / 3 bail from rotation error, normal impact speed, attitude and hands */
function landSeverity(onRail, gx, gz) {
  const a = Math.abs(S.spin), n = Math.round(a / PI), es = Math.abs(a - n * PI), fl = Math.round(-S.pit / (2 * PI)), ef = Math.abs(-S.pit - fl * 2 * PI);
  const f = [Math.sin(S.h), Math.cos(S.h)], sl = (H(S.x + f[0] * .6, S.z + f[1] * .6) - H(S.x - f[0] * .6, S.z - f[1] * .6)) / 1.2;
  const imp = Math.max(0, (sl * S.v - S.vy) / Math.sqrt(1 + sl * sl)) * (onRail ? .55 : 1), angErr = Math.abs(S.ap - Math.atan(sl));
  let sev = 0;
  const sImp = imp < 5.5 ? 0 : imp < 9.5 ? 1 : imp < 14 ? 2 : 3; if (sImp > sev) sev = sImp;
  const rs = es < .18 ? 0 : es < .4 ? 1 : es < .8 ? 2 : 3, fs = ef < .2 ? 0 : ef < .5 ? 1 : ef < .9 ? 2 : 3;
  const sRot = (n || a > 1.2) ? rs : Math.min(rs, 2), sFl = (fl || Math.abs(S.pit) > 1.2) ? fs : Math.min(fs, 2);
  if (sRot > sev) sev = sRot; if (sFl > sev) sev = sFl;
  const sAng = angErr < .16 ? 0 : angErr < .34 ? 1 : 2; if (sAng > sev) sev = sAng;
  const sHand = k.nh ? 2 : k.oh ? 1 : 0; if (sHand > sev) sev = sHand;
  if (window.TRICKS && TRICKS.midRotation()) sev = 3;
  land.imp = imp; land.n = n; land.fl = fl; land.es = es; land.ef = ef;
  return sev;
}
function land(onRail) {
  const sev = landSeverity(onRail), q = QN[sev], n = land.n, fl = land.fl, imp = land.imp, front = fl < 0, air = S.airT;
  if (sev >= 3) { bail('landing', 'bail'); S.pvy = 0; return false; }
  const clean = sev <= 1;
  S.susp = Math.max(S.susp, Math.min(1, .18 + imp / 15));
  if (sev === 2) { S.v *= .86; S.wob = .75; } else if (sev === 1) S.v *= .985; else S.v = Math.min(S.v * 1.012, S.v + .4);
  if (S.hand && k.nh) S.wob = Math.max(S.wob, .5);
  GAME.emit('land', { spin: n * 180, flips: Math.abs(fl), front, clean, impact: imp, hands: S.hand, manual: S.whS, quality: q, air });
  if (window.TRICKS) TRICKS.land(q, { spinN: n, flips: fl, hands: S.hand });
  S.whS = 0; S.air = 0; S.spin = 0; S.pit = 0; S.vy = 0; S.hand = 0; S.airT = 0; S.ap = 0;
  { const f = [Math.sin(S.h), Math.cos(S.h)]; S.pvy = Math.max(-6, Math.min(6, S.v * (H(S.x + f[0] * .6, S.z + f[1] * .6) - H(S.x - f[0] * .6, S.z - f[1] * .6)) / 1.2)); }
  if (PHYS.jbuf > 0 && !S.crash) { PHYS.jbuf = 0; startJump(true); }
  return true;
}
function startJump(bhop) {
  const veh = GAME.vehicle, jm = Math.sqrt(Math.max(.2, veh.jump || 1));
  S.jd = 1; S.air = 1; S.vy = S.pvy + 4.2 * jm * (bhop ? .85 : 1); S.spin = 0; S.pit = 0; S.airT = 0; S.ap = S.gp; S.hand = 0; PHYS.coy = 0; PHYS.jumped = true; S.susp = Math.max(S.susp, .35);
  GAME.emit('jump', { vy: S.vy, speed: S.v });
}

/* ================= collisions ================= */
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
function bonk(imp) {
  if (imp > 6 && !S.crash && (!hitWall.t || performance.now() - hitWall.t > 900)) { hitWall.t = performance.now(); pop('Bonk!', 500); GAME.emit('collide', { impact: imp }); }
  S.susp = Math.max(S.susp, Math.min(.7, imp / 16)); if (imp > 4) S.wob = Math.max(S.wob, Math.min(.5, imp / 20));
}
function hitWall() {
  const v = S.v, f = [Math.sin(S.h), Math.cos(S.h)], bx = moveCol.bx, bz = moveCol.bz, imp = bx && bz ? v : bx ? Math.abs(f[0]) * v : Math.abs(f[1]) * v;
  if (imp > 12 && !S.crash) { bail('wall'); return; }
  S.v = v * (1 - .5 * Math.min(1, imp / Math.max(v, .1)));
  if (bx !== bz) { const hT = bx ? (f[1] >= 0 ? 0 : PI) : (f[0] >= 0 ? PI / 2 : -PI / 2); let d = hT - S.h; d = ((d + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; if (Math.abs(d) < 1.25) S.h += Math.max(-.05, Math.min(.05, d * .35)); }
  bonk(imp);
}
/* collider hit with a known surface normal (n points away from the obstacle): slide along, bail only on hard impacts */
function hitNormal(nx, nz) {
  const v = S.v, fx = Math.sin(S.h), fz = Math.cos(S.h), into = Math.max(0, -(fx * nx + fz * nz)), imp = v * into;
  if (imp > 12 && !S.crash) { bail('wall'); return; }
  S.v = v * (1 - .5 * into);
  let tx = -nz, tz = nx; if (tx * fx + tz * fz < 0) { tx = -tx; tz = -tz; }
  let d = Math.atan2(tx, tz) - S.h; d = ((d + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI; if (Math.abs(d) < 1.25) S.h += Math.max(-.06, Math.min(.06, d * .4));
  bonk(imp);
}
function treeHit(t) { const dx = S.x - t[0], dz = S.z - t[1], d2 = dx * dx + dz * dz; if (d2 < .6 && S.y - t[2] < 4) { const d = Math.sqrt(d2) || .01; S.x += dx / d * .12; S.z += dz / d * .12; if (S.v > 11 && !S.crash) bail('tree'); else { S.v *= .8; bonk(S.v * .5); } } }

/* ================= grinds ================= */
const wrapA = a => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
function tryGrind(air) {
  if (PHYS.gcool > 0 || S.crash) return false;
  const l = PHYS.railAt(S.x, S.z); if (!l) return false;
  for (let i = 0; i < l.length; i++) {
    const r = l[i], rx = S.x - r.ax, rz = S.z - r.az, t = (rx * r.ux + rz * r.uz) / r.len; if (t < -.02 || t > 1) continue;
    const cx = r.ax + r.dx * t, cz = r.az + r.dz * t, lat = Math.hypot(S.x - cx, S.z - cz); if (lat > .6) continue;
    const yr = r.ay + (r.by - r.ay) * t, dy = S.y - yr;
    if (air) { if (S.vy > 2.2 || dy < -.55 || dy > .4) continue; } else if (Math.abs(dy) > .14 || S.v < 2.5) continue;
    const a = Math.abs(wrapA(S.h - r.ang)), al = Math.min(a, PI - a); if (al > 1.3) continue;
    if (air && S.airT < .12) continue;
    if (air) { PHYS.gr = r; PHYS.jbuf = 0; if (!land(true)) return true; } else PHYS.gr = r;
    startGrind(r, t, al > .55, Math.cos(S.h - r.ang) >= 0 ? 1 : -1); return true;
  }
  return false;
}
function startGrind(r, t, board, dir) {
  S.grind = r.id; S.gkind = board ? 'boardslide' : 'grind'; PHYS.gr = r; PHYS.gt = 0; PHYS.gdir = dir; PHYS.gseed = (typeof r.id === 'number' ? r.id : r.len) * 1.7; PHYS.gp = t;
  S.air = 0; S.vy = 0; S.pvy = 0; S.bal = 0; S.airT = 0; S.spin = 0; S.pit = 0; S.manual = S.nose = false; S.wh = 0;
  GAME.emit('grind:start', { rail: r.id, kind: S.gkind, time: 0 });
  if (window.TRICKS) TRICKS.grindStart(S.gkind, dir);
}
function endGrind(reason, fail) {
  const r = PHYS.gr, id = S.grind; if (id === null) return;
  const kind = S.gkind, time = PHYS.gt; S.grind = null; S.gkind = ''; PHYS.gcool = .45; PHYS.gr = null;
  if (reason === 'end' && r) { const slope = PHYS.gdir * (r.by - r.ay) / r.len; S.air = 1; S.vy = Math.max(-2, Math.min(3, slope * S.v)); S.airT = .02; S.ap = Math.atan(slope); PHYS.coy = .1; }
  else if (reason === 'jump') { const jm = Math.sqrt(Math.max(.2, GAME.vehicle.jump || 1)); S.air = 1; S.vy = 4.3 * jm; S.airT = 0; S.jd = 1; S.ap = 0; GAME.emit('jump', { vy: S.vy, speed: S.v }); }
  else { S.air = 1; S.vy = 1.2; S.airT = 0; S.ap = 0; S.v *= .75; S.wob = .6; }
  S.spin = S.pit = 0; S.hand = 0;
  GAME.emit('grind:end', { rail: id, kind, time, reason, fail: !!fail });
  if (window.TRICKS) TRICKS.grindEnd(kind, time, !!fail);
}
function grindStep(dt, sg) {
  const r = PHYS.gr; if (!r) { endGrind('end'); return; }
  PHYS.gt += dt;
  S.v = Math.max(0, S.v - (.9 + .05 * S.v) * dt); if (k.t) S.v += 1.6 * dt;
  PHYS.gp += PHYS.gdir * S.v * dt / r.len;
  const p = PHYS.gp, tc = Math.max(0, Math.min(1, p)), cx = r.ax + r.dx * tc, cz = r.az + r.dz * tc, yr = r.ay + (r.by - r.ay) * tc;
  S.x += (cx - S.x) * Math.min(1, dt * 16); S.z += (cz - S.z) * Math.min(1, dt * 16); S.y = yr; S.vy = 0;
  const th = PHYS.gdir > 0 ? r.ang : r.ang + PI; S.h += wrapA(th - S.h) * Math.min(1, dt * (S.gkind === 'boardslide' ? 7 : 11));
  const gt = PHYS.gt, drift = (.9 + .22 * gt) * Math.sin(gt * 2.1 + PHYS.gseed) + .3 * Math.sin(gt * 4.3 + PHYS.gseed * 2.3);
  S.bal += (drift * 1.0 - sg * 2.6) * dt; S.bal -= S.bal * .25 * dt; S.bal = Math.max(-1.2, Math.min(1.2, S.bal));
  S.lean += (S.bal * .22 - S.lean) * Math.min(1, dt * 8); S.st += (sg - S.st) * Math.min(1, dt * 11);
  S.susp = Math.max(S.susp, .12);
  if (k.j && !S.jd) { endGrind('jump'); return; }
  if (Math.abs(S.bal) >= 1) { endGrind('fall', true); return; }
  if (S.v < 1.0) { endGrind('fall', true); return; }
  if (p < 0 || p > 1) { endGrind('end'); return; }
  if (window.TRICKS) TRICKS.grindTick(dt);
}

/* ================= main step ================= */
function step(dt) {
  PHYS.t += dt; PHYS.sync();
  const veh = GAME.vehicle, mx = (MX[S.mode] + S.lvl * 5 + (window.scBonus || 0) + (veh.topSpeed || 0)) / 3.6, an = GAME.input && GAME.input.analog;
  const sgd = (k.r ? 1 : 0) - (k.l ? 1 : 0), sg = an && Math.abs(an.steer) > .05 ? Math.max(-1, Math.min(1, an.steer)) : sgd;
  const thrk = k.t ? 1 : 0, thr = an && an.throttle > .05 ? Math.max(thrk, Math.min(1, an.throttle)) : thrk;
  const f = [Math.sin(S.h), Math.cos(S.h)];
  if (PHYS.gcool > 0) PHYS.gcool -= dt;
  if (S.crash) {
    S.crash -= dt; if (S.crash <= 0) { S.crash = 0; S.v = 0; S.pvy = 0; S.lean = 0; }
    S.v *= Math.max(0, 1 - 3 * dt); if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, 1.0, false)) S.v = 0;
    if (PHYS.colResolve(PHYS.CSTEP)) S.v = 0;
    S.y = PHYS.ground(S.x, S.z, S.y, PHYS.CSTEP); S.acc = S.brk = 0;
  }
  else if (S.grind !== null) grindStep(dt, sg);
  else if (S.air) airStep(dt, sg, thr, f, veh);
  else groundStep(dt, sg, thr, f, veh, mx, an);
  if (!k.j) S.jd = 0;
  /* wobble after sloppy landings / hits: small heading + lean disturbance and drag */
  if (S.wob > .01) { const w = Math.sin(PHYS.t * 21) * S.wob; if (!S.crash && !S.air) { S.h += w * .5 * dt * Math.min(1, S.v / 6); S.lean += w * .08; S.v = Math.max(0, S.v - S.wob * 1.3 * dt); } S.wob = Math.max(0, S.wob - dt * 1.5); } else S.wob = 0;
  if (S.susp > .003) S.susp *= Math.exp(-dt * 8); else S.susp = 0;
  S.x = Math.max(-270, Math.min(270, S.x)); S.z = Math.max(-270, Math.min(270, S.z));
  if (!Number.isFinite(H(S.x, S.z))) { S.x = S.lx !== undefined ? S.lx : 136.4; S.z = S.lz !== undefined ? S.lz : -17; S.v = 0; S.y = H(S.x, S.z); S.air = 0; S.vy = 0; if (S.grind !== null) endGrind('fall', true); } else { S.lx = S.x; S.lz = S.z; }
  if (S.crash) { S.cz += (1.45 * S.cs - S.cz) * Math.min(1, dt * 8); } else S.cz -= S.cz * Math.min(1, dt * 10);
}

function airStep(dt, sg, thr, f, veh) {
  S.airT += dt; S.acc += (0 - S.acc) * Math.min(1, dt * 6); S.brk += (0 - S.brk) * Math.min(1, dt * 8); S.manual = S.nose = false;
  S.vy -= 9.8 * dt; S.y += S.vy * dt;
  if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, PHYS.ASTEP + .3, true)) S.v *= .4;
  if (PHYS.colResolve(PHYS.ASTEP)) { S.v *= .7; }
  /* rotation: spin (L/R), backflip (brake), frontflip (brake + wheelie button) — real time needed, landing assist when released */
  const sr = 7 * (veh.spin || 1), fr = 8.2 * (veh.spin || 1);
  if (sg) S.spin -= sg * sr * dt; else if (S.spin !== 0) { const tg = Math.round(S.spin / PI) * PI, e = tg - S.spin; if (Math.abs(e) < .9) S.spin += e * Math.min(1, dt * 5); }
  if (k.b) S.pit += (k.w ? 1 : -1) * fr * dt; else if (S.pit !== 0) { const tg = Math.round(S.pit / (2 * PI)) * 2 * PI, e = tg - S.pit; if (Math.abs(e) < .8) S.pit += e * Math.min(1, dt * 4.5); }
  if (k.nh || k.oh) S.hand = 1;
  /* attitude: follows the trajectory, levels out to the ground slope when throttle is held (-> perfect landings) */
  { const th = Math.atan2(S.vy, Math.max(S.v, 1)), gs = (H(S.x + f[0] * .8, S.z + f[1] * .8) - H(S.x, S.z)) / .8, gl = Math.atan(gs);
    S.ap += ((thr ? gl : th) - S.ap) * Math.min(1, dt * (thr ? 4.5 : 2.6)); }
  /* jump: coyote (just after leaving a ramp lip) and buffer (pressed just before touching down) */
  if (k.j && !S.jd) { S.jd = 1; if (PHYS.coy > 0 && !PHYS.jumped) { S.vy += 3.4 * Math.sqrt(Math.max(.2, veh.jump || 1)); PHYS.coy = 0; PHYS.jumped = true; GAME.emit('jump', { vy: S.vy, speed: S.v }); } else PHYS.jbuf = .14; }
  if (PHYS.coy > 0) PHYS.coy -= dt; if (PHYS.jbuf > 0) PHYS.jbuf -= dt;
  if (window.TRICKS) TRICKS.air(dt);
  if (S.grind === null && tryGrind(true)) return;
  const g = PHYS.ground(S.x, S.z, S.y, PHYS.ASTEP);
  if (S.y <= g) {
    S.y = g; const ok = land(false);
    if (ok && window.parkReady && window.parkPit && window.parkPit(S.x, S.z)) { S.x = S.lx !== undefined ? S.lx : -8; S.z = S.lz !== undefined ? S.lz : -8; S.v = 0; S.y = H(S.x, S.z); pop('Oops! Back to the park', 1400); }
    PHYS.pg = null;
  }
}

function groundStep(dt, sg, thr, f, veh, mx, an) {
  const wasManual = S.manual;
  /* ---- manual / nose manual / wheelie boost ---- */
  const thrK = k.t || (an && an.throttle > .05);
  const nose = !!(k.b && k.w && S.v > 2.5), manual = !nose && !!(k.w && !thrK && !k.b && S.v < 9 && (S.v > 1.6 || wasManual && S.v > .8));
  const wOn = !nose && !manual && !!(k.w && (S.v > 2 || S.wh > .05)), cap = mx * (wOn ? 1.25 : 1);
  S.manual = nose || manual; S.nose = nose; S.boost = wOn;
  /* ---- throttle: smoothed load, mode curve, soft launch torque ---- */
  const wantT = (thr || (k.w && !manual && !nose && S.v >= 9) ? 1 : 0) * (an && an.throttle > .05 && !k.t ? an.throttle : 1);
  S.acc += (wantT - S.acc) * Math.min(1, dt * (wantT > S.acc ? 7 : 10));
  if (S.acc > .01 && !nose) S.v += (6 + (wOn ? 5 : 0)) * MODE_ACC[S.mode] * (window.scAcc || 1) * (veh.accel || 1) * (1 + .25 * Math.max(0, 1 - S.v / 3)) * S.acc * Math.max(0, 1 - S.v / cap) * dt;
  /* ---- resistance + progressive brake ---- */
  S.v -= (.22 + .009 * S.v) * dt;
  const bk = k.b && !(k.w && nose) ? 1 : 0; S.brk += (bk - S.brk) * Math.min(1, dt * (bk ? 1.8 : 9));
  if (k.b) S.v -= (6.5 + 12.5 * S.brk) * (nose ? .5 : 1) * dt;
  S.v = Math.max(0, S.v);
  /* soft speed cap (boost can exceed mode top speed, then eases back) */
  if (S.v > cap) S.v += (cap - S.v) * Math.min(1, dt * (wOn ? 6 : 3));
  /* ---- slope ---- */
  const sl = (H(S.x + f[0] * .6, S.z + f[1] * .6) - H(S.x - f[0] * .6, S.z - f[1] * .6)) / 1.2; S.v = Math.max(0, S.v - 7.2 * sl * dt * .65); S.gp += (-Math.atan(sl) - S.gp) * Math.min(1, dt * 10);
  /* ---- steering: speed sensitive, carving scrub ---- */
  S.st += (sg - S.st) * Math.min(1, dt * 11);
  const hnd = veh.handling || 1, carve = Math.abs(S.st) * Math.min(S.v / 12, 1);
  S.h -= S.st * 2.7 * hnd * Math.min(1, S.v / 2.5) / (1 + S.v / 15) * dt;
  if (carve > .05) S.v = Math.max(0, S.v - S.v * .045 * carve * dt);
  if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, .9) && S.v > .5) hitWall();
  if (PHYS.colResolve(PHYS.CSTEP) && S.v > .3) hitNormal(PHYS.nx, PHYS.nz);
  /* ---- ground following: no snapping on small steps, bump impulses, take-off detection ---- */
  const g = PHYS.ground(S.x, S.z, S.y, PHYS.CSTEP), pg = PHYS.pg === null ? g : PHYS.pg, vs = Math.max(-30, Math.min(30, (g - pg) / dt)); PHYS.pg = g;
  if (S.v > 3 && vs - S.pvy < -8) { S.air = 1; S.vy = S.pvy; S.spin = 0; S.pit = 0; S.hand = 0; S.airT = 0; S.ap = S.gp; PHYS.coy = .13; PHYS.jumped = false; PHYS.jbuf = 0; S.manual = S.nose = false; GAME.emit('takeoff', { speed: S.v, vy: S.vy }); }
  else {
    const jerk = vs - S.pvy; if (jerk > 1.6 && S.v > 2) S.susp = Math.max(S.susp, Math.min(.55, jerk / 14));
    S.pvy += (vs - S.pvy) * .5;
    const dy = g - S.y; S.y = dy > 0 && dy < .45 ? S.y + dy * Math.min(1, dt * 30) : g;
  }
  /* ---- jump ---- */
  if (k.j && !S.jd && !S.air && !S.crash) startJump(false);
  /* ---- wheelie / manual bookkeeping ---- */
  const wheel = (k.w && S.v > 2) && !nose;
  if (wheel) { S.wh += (.5 - S.wh) * Math.min(1, dt * 6); S.whT += dt; PHYS.lastWhManual = manual; }
  else { S.wh -= S.wh * Math.min(1, dt * 8); if (S.whT > .4 && !PHYS.lastWhManual) GAME.emit('wheelie', { time: S.whT }); if (S.whT > 0) S.whS = S.whT; S.whT = 0; }
  if (window.TRICKS) TRICKS.ground(dt, nose ? 'nosemanual' : manual ? 'manual' : (wOn && S.wh > .2 ? 'wheelie' : ''));
  if (!S.air && tryGrind(false)) return;
  for (const t of trees) treeHit(t); if (window.envTrees) for (const t of window.envTrees) treeHit(t);
  S.lean += (S.st * Math.min(S.v / 18, 1) * .35 - S.lean) * Math.min(1, dt * 8);
}
