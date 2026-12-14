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
   ROUND 2 (v3.0 vert/flow) — S fields: S.pump 0..1 (pumping a transition), S.stall null | {kind:'ledge'|'box'|'coping'|..., t} (stall pose),
     S.gx/gy/gz contact point of the current grind (updated every step while grinding, also set at grind:start/end), S.camH camera heading
     (S.h slewed at <= 3.2 rad/s so an air revert does not whip the camera round).
   Round-2 events: 'stall:start' {kind,x,y,z}  'stall:end' {kind,time,reason:'drop'|'jump'|'fall',x,y,z}  'grind:start/end' also carry {x,y,z,railKind}
     'takeoff' / 'land' carry {transition:true} for quarter-pipe / half-pipe lip airs.  Rules: docs/studio/CONTROLS.md ("Transitions").
   Ride surfaces (GAME.world.addSurface): PHYS.surf/gh/gTop read them without allocating; a surface with a `tr` block rides in the
   transition's vertical plane (trStep): energy-exact along the curve, straight-up lip launch, auto-revert, stalls at the coping.
   Collider shapes (GAME.world.colliders): {shape:'circle',x,z,r,top} | {shape:'box',x,z,hw,hd,rot,top}; rot is a Y rotation
   (three.js sense: world = Ry(rot)*local). A collider whose top is <= 0.4 m above the rider's feet is ridden over
   (the ground rises to its top), anything taller blocks and the rider slides along it. */
const CS0 = window.cityStart || { x: 136.4, z: -17, h: -PI / 2 };
const S = { x: CS0.x, z: CS0.z, h: CS0.h, v: 0, y: 0, vy: 0, pvy: 0, air: 0, spin: 0, pit: 0, lean: 0, gp: 0, wh: 0, whT: 0, whS: 0, cash: 0, crash: 0, cs: 1, cz: 0, mode: 1, lvl: 0, hand: 0, jd: 0, fp: 0, own: ['classic'], eq: 'classic',
  st: 0, boost: false, acc: 0, brk: 0, susp: 0, wob: 0, grind: null, gkind: '', bal: 0, manual: false, nose: false, ap: 0, airT: 0,
  pump: 0, stall: null, gx: 0, gy: 0, gz: 0, camH: CS0.h };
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
      const rec = { ax, ay, az, bx, by, bz, dx, dz, len, ux: dx / len, uz: dz / len, ang: Math.atan2(dx, dz), id: r.id !== undefined && r.id !== null ? r.id : 'rail' + i, kind: r.kind || 'rail', chain: r.chain };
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
  P.ground = function (x, z, y, step) { const g = P.gh(x, z, y), t = P.colTop(x, z, y, step); if (t > g) { P.ssup = null; return t; } return g; };

  /* ---------- analytic ride surfaces (GAME.world.addSurface): allocation-free lookup ----------
     PHYS.surf(x,z,yHint) -> bool; result in PHYS.ss (surface) / PHYS.sy (top). Same rule as GAME.world.surfaceAt (top <= yHint + .6).
     Stairs are smoothed (average of heightAt along the heading) so they ride as a slope; PHYS.raw = true reads the raw steps.
     PHYS.gh(x,z,yHint) = max(H, surface top) (works whether or not W2 folded surfaceAt into H); PHYS.ssup = supporting surface or null. */
  P.sy = 0; P.ss = null; P.ssup = null; P.raw = false;
  const STX = [-.45, -.3, -.15, 0, .15, .3, .45];
  function stairsY(s, x, z) {
    const fx = Math.sin(S.h), fz = Math.cos(S.h); let sum = 0, n = 0;
    for (let i = 0; i < 7; i++) { const y = s.heightAt(x + fx * STX[i], z + fz * STX[i]); if (y !== null && y !== undefined && y === y) { sum += y; n++; } }
    return n ? sum / n : null;
  }
  P.surf = function (x, z, yHint) {
    P.ss = null; P.sy = -1e9;
    const W = GAME.world; if (!W.surfaces.length) return false;
    const grid = W._sgrid, l = grid ? grid.get(W._skey(Math.floor(x / W._SC), Math.floor(z / W._SC))) : null;
    if (!l || !l.length) return false;
    const lim = Number.isFinite(yHint) ? yHint + .6 : Infinity;
    for (let i = 0; i < l.length; i++) {
      const s = l[i]; let y = s.heightAt(x, z);
      if (y === null || y === undefined || !(y === y) || y > lim) continue;
      if (s.kind === 'stairs' && !P.raw) { const ys = stairsY(s, x, z); if (ys !== null) y = ys; }
      if (y > P.sy) { P.sy = y; P.ss = s; }
    }
    return P.ss !== null;
  };
  P.gh = function (x, z, yHint) {
    const h = H(x, z); P.ssup = null;
    if (P.surf(x, z, yHint) && P.sy >= h - .03) { P.ssup = P.ss; return P.sy > h ? P.sy : h; }
    return h;
  };
  P.gTop = (x, z) => P.gh(x, z, undefined);
  /* height the rider will land on (used by tricks.js to know how long the air time is) */
  P.landY = function () { if (P.ta) { const q = P.ta, uC = q.R * Math.sin(q.th); return P.tu >= uC - 1e-6 ? q.lipY : q.y0 + q.R - Math.sqrt(Math.max(0, q.R * q.R - P.tu * P.tu)); } return P.gh(S.x, S.z, S.y); };
  /* transition (tr) geometry, cached on the surface. Profile in the vertical plane: u = horizontal distance up the wall from (ox,oz),
     arc length sg along the curve (quarter circle radius R, ends at slope angle th <= 90 deg) then a vertical extension vl up to the lip. */
  P.trp = function (s) {
    let q = s._trp; if (q) return q;
    const t = s.tr, dl = Math.hypot(t.dx, t.dz) || 1, dx = t.dx / dl, dz = t.dz / dl, R = Math.max(.3, t.R), hl = Math.max(.1, t.lipY - t.y0);
    const th = hl >= R ? PI / 2 : Math.acos(Math.max(-1, 1 - hl / R)), vl = hl >= R ? hl - R : 0;
    q = s._trp = { s, ox: t.ox, oz: t.oz, dx, dz, px: -dz, pz: dx, y0: t.y0, R, th, vl, sMax: R * th + vl, hw: t.len > 0 ? t.len / 2 : 1e9, lipY: t.lipY };
    return q;
  };

  /* ---------- state helpers ---------- */
  P.resetState = function () {
    S.v = 0; S.vy = 0; S.pvy = 0; S.air = 0; S.crash = 0; S.spin = S.pit = 0; S.lean = S.cz = 0; S.wh = 0; S.whT = 0; S.whS = 0; S.hand = 0; S.st = 0; S.jd = 0;
    S.acc = S.brk = S.susp = S.wob = 0; S.grind = null; S.gkind = ''; S.bal = 0; S.manual = S.nose = false; S.ap = 0; S.airT = 0; S.boost = false;
    P.jbuf = 0; P.gcool = 0; P.coy = 0; P.pg = null; P.gr = null;
    P.tp = null; P.ta = null; P.rev = false; S.pump = 0; S.stall = null; S.camH = S.h; P.sbr = -1e9;
    if (window.TRICKS && TRICKS.reset) TRICKS.reset();
  };
  P.tp = null; P.ta = null; P.rev = false; P.sbr = -1e9; P.thrPrev = false; P.rdir = 1; P.jbuf = 0; P.gcool = 0; P.coy = 0; P.pg = null; P.gr = null; P.gt = 0; P.gdir = 1; P.gseed = 0; P.jumped = false; P.lastWhManual = false;
  return P;
})();

/* ================= crash / landing ================= */
function bail(reason, quality) {
  GAME.emit('crash', { impact: Math.abs(S.vy) + S.v, speed: S.v, reason: reason || 'bail', quality: quality || 'bail' });
  if (S.grind !== null) endGrind('fall', true);
  if (S.stall) stallEnd('fall', true);
  PHYS.tp = null; PHYS.ta = null; PHYS.rev = false; S.pump = 0;
  if (window.TRICKS) TRICKS.fail();
  S.crash = 2.4; S.v *= .4; S.air = 0; S.spin = S.pit = 0; S.cs = R() < .5 ? 1 : -1; S.whT = 0; S.wh = 0; S.manual = S.nose = false; S.wob = 0; S.susp = .8; S.airT = 0; S.vy = 0; S.pvy = 0;
  pop('Wipeout!', 2000);
}
const QN = ['perfect', 'clean', 'sloppy', 'bail'];
/* landing severity 0 perfect / 1 clean / 2 sloppy / 3 bail from rotation error, normal impact speed, attitude and hands */
function landSeverity(onRail, trImp) {
  const a = Math.abs(S.spin), n = Math.round(a / PI), es = Math.abs(a - n * PI), fl = Math.round(-S.pit / (2 * PI)), ef = Math.abs(-S.pit - fl * 2 * PI);
  const tr = trImp !== undefined, fx = Math.sin(S.h), fz = Math.cos(S.h), sl = tr ? 0 : (PHYS.gh(S.x + fx * .6, S.z + fz * .6, S.y) - PHYS.gh(S.x - fx * .6, S.z - fz * .6, S.y)) / 1.2;
  /* transition lip airs: impact = speed into the wall surface (0 on a vertical wall), attitude is not judged (the revert owns it) */
  const imp = tr ? trImp : Math.max(0, (sl * S.v - S.vy) / Math.sqrt(1 + sl * sl)) * (onRail ? .55 : 1), angErr = tr ? 0 : Math.abs(S.ap - Math.atan(sl));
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
function land(onRail, trImp) {
  const sev = landSeverity(onRail, trImp), q = QN[sev], n = land.n, fl = land.fl, imp = land.imp, front = fl < 0, air = S.airT;
  if (sev >= 3) { bail('landing', 'bail'); S.pvy = 0; return false; }
  const clean = sev <= 1;
  S.susp = Math.max(S.susp, Math.min(1, .18 + imp / 15));
  if (sev === 2) { S.v *= .86; S.wob = .75; } else if (sev === 1) S.v *= .985; else S.v = Math.min(S.v * 1.012, S.v + .4);
  if (S.hand && k.nh) S.wob = Math.max(S.wob, .5);
  GAME.emit('land', { spin: n * 180, flips: Math.abs(fl), front, clean, impact: imp, hands: S.hand, manual: S.whS, quality: q, air, transition: trImp !== undefined });
  if (window.TRICKS) TRICKS.land(q, { spinN: n, flips: fl, hands: S.hand });
  S.whS = 0; S.air = 0; S.spin = 0; S.pit = 0; S.vy = 0; S.hand = 0; S.airT = 0; S.ap = 0;
  if (trImp !== undefined) { PHYS.jbuf = 0; S.pvy = 0; return true; }
  { const fx = Math.sin(S.h), fz = Math.cos(S.h); S.pvy = Math.max(-6, Math.min(6, S.v * (PHYS.gh(S.x + fx * .6, S.z + fz * .6, S.y) - PHYS.gh(S.x - fx * .6, S.z - fz * .6, S.y)) / 1.2)); }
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
  const ox = S.x, oz = S.z, stp = Math.hypot(dx, dz) * 3.5, ok = (x, z) => { const g = PHYS.gh(x, z, S.y), ph = window.parkHeightAt ? window.parkHeightAt(x, z) : null, blocked = window.cityBlockedAt && window.cityBlockedAt(x, z); return Number.isFinite(g) && g - S.y <= maxStep + (PHYS.ssup ? stp : 0) && !blocked && (allowPit || !Number.isFinite(ph) || ph >= 5.29); };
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

/* ================= grinds / stalls ================= */
const wrapA = a => ((a + PI) % (2 * PI) + 2 * PI) % (2 * PI) - PI;
function tryGrind(air) {
  if (PHYS.gcool > 0 || S.crash || PHYS.ta) return false;
  const l = PHYS.railAt(S.x, S.z); if (!l) return false;
  for (let i = 0; i < l.length; i++) {
    const r = l[i], rx = S.x - r.ax, rz = S.z - r.az, t = (rx * r.ux + rz * r.uz) / r.len; if (t < -.02 || t > 1) continue;
    const cx = r.ax + r.dx * t, cz = r.az + r.dz * t, lat = Math.hypot(S.x - cx, S.z - cz); if (lat > .6) continue;
    const yr = r.ay + (r.by - r.ay) * t, dy = S.y - yr;
    if (air) { if (S.vy > 2.2 || dy < -.55 || dy > .4) continue; } else if (Math.abs(dy) > .14) continue;
    const a = Math.abs(wrapA(S.h - r.ang)), al = Math.min(a, PI - a);
    if (al > 1.3) {   /* (nearly) square-on to a ledge / box / coping at low speed = stall; thin rails are not stalled on */
      if (r.kind !== 'rail' && S.v < 3 && (air || S.v > .4) && !(air && S.airT < .12)) { if (air) { PHYS.jbuf = 0; if (!land(true)) return true; } stallStart(r.kind, cx, yr, cz, null); return true; }
      continue;
    }
    if (!air && S.v < 2.5) continue;
    if (air && S.airT < .12) continue;
    if (air) { PHYS.gr = r; PHYS.jbuf = 0; if (!land(true)) return true; } else PHYS.gr = r;
    startGrind(r, t, al > .55, Math.cos(S.h - r.ang) >= 0 ? 1 : -1); return true;
  }
  return false;
}
function startGrind(r, t, board, dir) {
  S.grind = r.id; S.gkind = board ? 'boardslide' : 'grind'; PHYS.gr = r; PHYS.gt = 0; PHYS.gdir = dir; PHYS.gseed = (typeof r.id === 'number' ? r.id : r.len) * 1.7; PHYS.gp = t;
  S.air = 0; S.vy = 0; S.pvy = 0; S.bal = 0; S.airT = 0; S.spin = 0; S.pit = 0; S.manual = S.nose = false; S.wh = 0; PHYS.tp = null; PHYS.ta = null; PHYS.rev = false;
  const tc = Math.max(0, Math.min(1, t)); S.gx = r.ax + r.dx * tc; S.gz = r.az + r.dz * tc; S.gy = r.ay + (r.by - r.ay) * tc;
  GAME.emit('grind:start', { rail: r.id, kind: S.gkind, time: 0, x: S.gx, y: S.gy, z: S.gz, railKind: r.kind });
  if (window.TRICKS) TRICKS.grindStart(S.gkind, dir);
}
function endGrind(reason, fail) {
  const r = PHYS.gr, id = S.grind; if (id === null) return;
  const kind = S.gkind, time = PHYS.gt; S.grind = null; S.gkind = ''; PHYS.gcool = .45; PHYS.gr = null;
  if (reason === 'end' && r) { const slope = PHYS.gdir * (r.by - r.ay) / r.len; S.air = 1; S.vy = Math.max(-2, Math.min(3, slope * S.v)); S.airT = .02; S.ap = Math.atan(slope); PHYS.coy = .1; }
  else if (reason === 'jump') { const jm = Math.sqrt(Math.max(.2, GAME.vehicle.jump || 1)); S.air = 1; S.vy = 4.3 * jm; S.airT = 0; S.jd = 1; S.ap = 0; GAME.emit('jump', { vy: S.vy, speed: S.v }); }
  else { S.air = 1; S.vy = 1.2; S.airT = 0; S.ap = 0; S.v *= .75; S.wob = .6; }
  S.spin = S.pit = 0; S.hand = 0;
  GAME.emit('grind:end', { rail: id, kind, time, reason, fail: !!fail, x: S.gx, y: S.gy, z: S.gz, railKind: r ? r.kind : '' });
  if (window.TRICKS) TRICKS.grindEnd(kind, time, !!fail);
}
/* hand over to the next segment of a chain (kinked rail, stair handrail with landings): the segment whose end point touches the
   point we just left (same `chain` tag: 0.6 m tolerance, else 0.3 m) and that continues in roughly the same direction */
function chainNext(r, atEnd) {
  const ex = atEnd ? r.bx : r.ax, ey = atEnd ? r.by : r.ay, ez = atEnd ? r.bz : r.az, l = PHYS.railAt(ex, ez); if (!l) return null;
  const tx = (atEnd ? 1 : -1) * r.ux, tz = (atEnd ? 1 : -1) * r.uz; let best = null, bd = 1e9, bdir = 1;
  for (let i = 0; i < l.length; i++) {
    const n = l[i]; if (n === r) continue;
    const da = Math.hypot(n.ax - ex, n.ay - ey, n.az - ez), db = Math.hypot(n.bx - ex, n.by - ey, n.bz - ez), tol = n.chain !== undefined && n.chain === r.chain ? .6 : .3;
    const useA = da <= db, d = useA ? da : db; if (d > tol || d >= bd) continue;
    const dir = useA ? 1 : -1; if (dir * (n.ux * tx + n.uz * tz) < .26) continue;
    best = n; bd = d; bdir = dir;
  }
  if (best) PHYS.gdir = bdir;
  return best;
}
function grindStep(dt, sg) {
  const r = PHYS.gr; if (!r) { endGrind('end'); return; }
  PHYS.gt += dt;
  const m = PHYS.gdir * (r.by - r.ay) / r.len;   /* uphill positive: down a stair rail the rider speeds up */
  S.v = Math.max(0, S.v - (.9 + .05 * S.v) * dt - 4.7 * m / (1 + .6 * m * m) * dt); if (k.t) S.v += 1.6 * dt;
  PHYS.gp += PHYS.gdir * S.v * dt / r.len;
  const p = PHYS.gp;
  if (p < 0 || p > 1) {
    const atEnd = p > 1, nx = chainNext(r, atEnd);
    if (nx) { const carry = (atEnd ? p - 1 : -p) * r.len; PHYS.gr = nx; PHYS.gp = PHYS.gdir > 0 ? carry / nx.len : 1 - carry / nx.len; }
  }
  const rr = PHYS.gr, pp = PHYS.gp, tc = Math.max(0, Math.min(1, pp)), cx = rr.ax + rr.dx * tc, cz = rr.az + rr.dz * tc, yr = rr.ay + (rr.by - rr.ay) * tc;
  S.x += (cx - S.x) * Math.min(1, dt * 16); S.z += (cz - S.z) * Math.min(1, dt * 16); S.y = S.y + (yr - S.y) * Math.min(1, dt * 40); S.vy = 0;
  S.gx = cx; S.gy = yr; S.gz = cz;
  const th = PHYS.gdir > 0 ? rr.ang : rr.ang + PI; S.h += wrapA(th - S.h) * Math.min(1, dt * (S.gkind === 'boardslide' ? 7 : 11));
  const gt = PHYS.gt, drift = (.9 + .22 * gt) * Math.sin(gt * 2.1 + PHYS.gseed) + .3 * Math.sin(gt * 4.3 + PHYS.gseed * 2.3);
  S.bal += (drift * 1.0 - sg * 2.6) * dt; S.bal -= S.bal * .25 * dt; S.bal = Math.max(-1.2, Math.min(1.2, S.bal));
  S.lean += (S.bal * .22 - S.lean) * Math.min(1, dt * 8); S.st += (sg - S.st) * Math.min(1, dt * 11);
  S.susp = Math.max(S.susp, .12);
  if (k.j && !S.jd) { endGrind('jump'); return; }
  if (Math.abs(S.bal) >= 1) { endGrind('fall', true); return; }
  if (S.v < 1.0) { endGrind('fall', true); return; }
  if (pp < 0 || pp > 1) { endGrind('end'); return; }
  if (window.TRICKS) TRICKS.grindTick(dt);
}

/* ---- stalls: hold a pose on a ledge top / the coping until throttle (drop in) or jump ---- */
const ST = { kind: '', t: 0 };
function stallStart(kind, x, y, z, q) {
  S.stall = ST; ST.kind = kind || 'ledge'; ST.t = 0; PHYS.sx = x; PHYS.sy2 = y; PHYS.sz = z; PHYS.sq = q; PHYS.sthr = 0;
  S.x = x; S.z = z; S.y = y; S.v = 0; S.vy = 0; S.pvy = 0; S.air = 0; S.airT = 0; S.spin = S.pit = 0; S.hand = 0; S.manual = S.nose = false; S.wh = 0;
  PHYS.tp = null; PHYS.ta = null; PHYS.rev = false; S.gx = x; S.gy = y; S.gz = z;
  GAME.emit('stall:start', { kind: ST.kind, x, y, z });
}
function stallEnd(reason) {
  if (!S.stall) return;
  const kind = ST.kind, time = ST.t, q = PHYS.sq; S.stall = null; PHYS.gcool = .7; PHYS.sq = null;
  const jm = Math.sqrt(Math.max(.2, GAME.vehicle.jump || 1));
  if (reason === 'fall') { /* bailed: nothing else to do */ }
  else if (q) {
    const w = (S.x - q.ox) * q.px + (S.z - q.oz) * q.pz;
    if (reason === 'jump') { S.jd = 1; GAME.emit('jump', { vy: 3.8 * jm, speed: 0 }); PHYS.tsg = q.sMax; trLaunch(q, 3.8 * jm, 0, 0, w, true); }
    else { S.h = trHead(q, PI); PHYS.rdir = 1; trEnter(q, q.sMax, -.7, 0, w); }
  } else if (reason === 'jump') startJump(false);
  else S.v = 1.8;
  GAME.emit('stall:end', { kind, time, reason, x: S.x, y: S.y, z: S.z });
}
function stallStep(dt, thr) {
  ST.t += dt; S.v = 0; S.vy = 0; S.x = PHYS.sx; S.z = PHYS.sz; S.y = PHYS.sy2; S.gx = S.x; S.gy = S.y; S.gz = S.z;
  S.acc += (0 - S.acc) * Math.min(1, dt * 8); S.brk += (0 - S.brk) * Math.min(1, dt * 8); S.st += (0 - S.st) * Math.min(1, dt * 8); S.lean += (0 - S.lean) * Math.min(1, dt * 8);
  S.gp += ((PHYS.sq ? -.5 : 0) - S.gp) * Math.min(1, dt * 8);
  PHYS.sthr = thr ? PHYS.sthr + dt : 0;
  const edge = thr && !PHYS.thrPrev;
  if (ST.t > .22 && ((k.j && !S.jd) || edge || PHYS.sthr > .5)) stallEnd(k.j && !S.jd ? 'jump' : 'drop');
}

/* ================= transitions (surfaces with a `tr` block) =================
   Rider state on the wall: arc length PHYS.tsg along the profile, tangential speed PHYS.tc (+ up the wall), lateral speed PHYS.tvw (along the
   coping), lateral position PHYS.tw. dc/dt = -g sin(slope): speed converts to height exactly (v^2 = v0^2 - 2 g dh), minus rolling friction.
   Reaching the coping with c > 2 m/s launches straight up (PHYS.ta = air above the lip: no motion across the wall, lateral speed kept). */
const trSin = (q, sg) => sg >= q.R * q.th ? Math.sin(q.th) : Math.sin(sg / q.R);
const trCos = (q, sg) => sg >= q.R * q.th ? Math.cos(q.th) : Math.cos(sg / q.R);
const trU = (q, sg) => sg <= 0 ? sg : sg >= q.R * q.th ? q.R * Math.sin(q.th) + (sg - q.R * q.th) * Math.cos(q.th) : q.R * Math.sin(sg / q.R);
const trY = (q, sg) => sg <= 0 ? q.y0 : sg >= q.R * q.th ? q.y0 + q.R * (1 - Math.cos(q.th)) + (sg - q.R * q.th) * Math.sin(q.th) : q.y0 + q.R * (1 - Math.cos(sg / q.R));
/* plane angle psi (0 = up the wall, +pi/2 = along +perp) <-> world heading */
const trHead = (q, psi) => Math.atan2(Math.cos(psi) * q.dx + Math.sin(psi) * q.px, Math.cos(psi) * q.dz + Math.sin(psi) * q.pz);
const trPsi = (q, h) => { const fx = Math.sin(h), fz = Math.cos(h); return Math.atan2(fx * q.px + fz * q.pz, fx * q.dx + fz * q.dz); };
function trPlace(q) { const u = trU(q, PHYS.tsg), w = PHYS.tw; S.x = q.ox + q.dx * u + q.px * w; S.z = q.oz + q.dz * u + q.pz * w; S.y = trY(q, PHYS.tsg); }
function trEnter(q, sg, c, vw, w) {
  PHYS.tp = q; PHYS.rvt = false; PHYS.tsg = sg; PHYS.tc = c; PHYS.tvw = vw; PHYS.tw = w; PHYS.ta = null; PHYS.tbud = .09; PHYS.rdir = vw < -.5 ? -1 : 1;
  S.air = 0; S.vy = 0; S.pvy = 0; S.manual = S.nose = false; S.wh = 0; S.whT = 0; PHYS.pg = null; S.airT = 0;
  trPlace(q); S.v = Math.hypot(c, vw);
}
/* wall -> ground at the bottom of the curve */
function trLeave(q, c, vw) {
  PHYS.tp = null; const s3 = Math.hypot(c, vw); S.v = s3; if (s3 > .3) S.h = trHead(q, Math.atan2(vw, c));
  S.y = q.y0; S.vy = 0; S.pvy = 0; PHYS.pg = null; S.pump = 0;
}
/* wall -> free air (hop off the wall or slid off the side) */
function trLaunch(q, vy, vu, vw, w, rev) {
  PHYS.tp = null; PHYS.ta = q; PHYS.tu = trU(q, PHYS.tsg); if (rev && !(vu === 0 && vy > 0)) rev = false;
  PHYS.tw = w; PHYS.tvu = vu; PHYS.tvw = vw;
  S.air = 1; S.vy = vy; S.airT = 0; S.spin = 0; S.pit = 0; S.hand = 0; S.manual = S.nose = false; S.ap = Math.atan2(vy, Math.max(Math.abs(vw), 1)); PHYS.coy = 0; PHYS.jumped = true; PHYS.jbuf = 0; S.pump = 0;
  S.v = Math.hypot(vu, vw, vy);
  PHYS.rev = !!rev;
  if (rev) {
    /* auto-revert: the heading is mirrored across the wall (exactly 180 deg when you went up square) over ~70 % of the air time */
    const tgt = trHead(q, PI - Math.atan2(vw, vy)); let d = wrapA(tgt - S.h);
    if (Math.abs(d) > PI - .35) { PHYS.rdir = vw < -.5 ? -1 : vw > .5 ? 1 : (S.st < -.2 ? 1 : S.st > .2 ? -1 : PHYS.rdir || 1); d = PHYS.rdir > 0 ? (d < 0 ? d + 2 * PI : d) : (d > 0 ? d - 2 * PI : d); }
    PHYS.rh0 = S.h; PHYS.rdl = d; PHYS.rt = 0; PHYS.rT = Math.max(.22, Math.min(.9, .7 * 2 * vy / 9.8));
  }
  GAME.emit('takeoff', { speed: S.v, vy: S.vy, transition: true });
}
/* ground -> wall: rider has rolled onto the curve of a surface with a `tr` block */
function trCheck() {
  if (!GAME.world.surfaces.length || !PHYS.surf(S.x, S.z, S.y) || !PHYS.ss.tr) return false;
  const q = PHYS.trp(PHYS.ss), rx = S.x - q.ox, rz = S.z - q.oz, u = rx * q.dx + rz * q.dz, w = rx * q.px + rz * q.pz, uC = q.R * Math.sin(q.th);
  if (u < .03 || Math.abs(w) > q.hw || u > uC + .05) return false;
  const sg = u < uC - .001 ? q.R * Math.asin(Math.min(1, u / q.R)) : q.R * q.th + Math.max(0, Math.min(q.vl, S.y - (q.y0 + q.R * (1 - Math.cos(q.th)))));
  if (Math.abs(S.y - trY(q, sg)) > .5) return false;
  const fx = Math.sin(S.h), fz = Math.cos(S.h), cosT = trCos(q, sg), c = S.v * (fx * q.dx + fz * q.dz) / Math.max(.7, cosT), vw = S.v * (fx * q.px + fz * q.pz);
  if (c <= 0 && trSin(q, sg) < .3) return false;
  trEnter(q, sg, c, vw, w); return true;
}
function trStep(dt, sg, thr, veh, mx) {
  const q = PHYS.tp; let c = PHYS.tc, vw = PHYS.tvw, sgm = PHYS.tsg, s3 = Math.hypot(c, vw);
  S.boost = false; S.manual = S.nose = false;
  S.acc += ((thr ? 1 : 0) - S.acc) * Math.min(1, dt * (thr && S.acc < 1 ? 7 : 10));
  const pumping = !!(k.t && k.b && c < -.3), bk = k.b && !pumping ? 1 : 0;
  S.brk += (bk - S.brk) * Math.min(1, dt * (bk ? 1.8 : 9));
  /* steering turns the facing; the velocity direction in the wall plane follows it (carve). Rolling backwards = auto-revert */
  S.st += (sg - S.st) * Math.min(1, dt * 11);
  S.h -= S.st * 2.7 * (veh.handling || 1) * Math.min(1, s3 / 2.5) / (1 + s3 / 15) * dt;
  if (s3 > .25) {
    const psiV = Math.atan2(vw, c), dif = wrapA(psiV - trPsi(q, S.h));
    if (Math.abs(dif) >= 1.9) PHYS.rvt = true; else if (Math.abs(dif) < .06) PHYS.rvt = false;
    if (!PHYS.rvt) {
      const np = psiV - dif * Math.min(1, dt * 5); c = s3 * Math.cos(np); vw = s3 * Math.sin(np);
      S.h += wrapA(trHead(q, np) - S.h) * Math.min(1, dt * 1.5);
    } else {
      const tg = trHead(q, psiV), dh = wrapA(tg - S.h), st = 7 * dt;
      if (Math.abs(dh) <= st) S.h = tg; else S.h += (Math.abs(dh) > 2.9 ? PHYS.rdir : dh > 0 ? 1 : -1) * st;
    }
  }
  /* friction / brake / throttle / pump */
  const sinT = trSin(q, sgm), cosT = trCos(q, sgm);
  let dr = (.22 + .009 * s3) * dt; if (bk) dr += (6.5 + 12.5 * S.brk) * dt;
  let th = 0; if (S.acc > .01) th = 6 * MODE_ACC[S.mode] * (window.scAcc || 1) * (veh.accel || 1) * S.acc * Math.max(0, 1 - s3 / mx) * Math.max(0, cosT) * dt;
  let s3n = Math.max(0, s3 - dr + th);
  if (pumping && PHYS.tbud > 0) {   /* energy injection worth ~9 % of the speed the rider will have at the bottom (vb), spread over the descent */
    const g = Math.min(PHYS.tbud, .2 * dt), vb2 = s3n * s3n + 19.6 * Math.max(0, S.y - q.y0); PHYS.tbud -= g;
    s3n = Math.min(Math.sqrt(s3n * s3n + 2 * g * vb2), Math.max(s3n, mx * 1.2));
  }
  if (c > .5) PHYS.tbud = .09;
  S.pump += ((pumping && PHYS.tbud > 0 ? 1 : 0) - S.pump) * Math.min(1, dt * 10);
  if (s3 > 1e-4) { const f = s3n / s3; c *= f; vw *= f; }
  /* gravity along the curve (2 sub-steps) */
  const hh = dt * .5;
  for (let i = 0; i < 2; i++) { c -= 9.8 * trSin(q, sgm) * hh; sgm += c * hh; if (sgm <= 0) break; }
  PHYS.tw += vw * dt;
  S.lean += (S.st * Math.min(s3 / 18, 1) * .35 - S.lean) * Math.min(1, dt * 8);
  S.susp = Math.max(S.susp, Math.min(.3, .03 * s3 * sinT));
  if (sgm <= 0) { PHYS.tsg = 0; trPlaceFlat(q); trLeave(q, c, vw); return; }
  if (PHYS.tw > q.hw || PHYS.tw < -q.hw) {   /* slid off the side of the wall: free fall with the velocity we had */
    const sT = trSin(q, sgm), cT = trCos(q, sgm), vx = c * cT * q.dx + vw * q.px, vz = c * cT * q.dz + vw * q.pz;
    PHYS.tp = null; S.air = 1; S.vy = c * sT; S.v = Math.hypot(vx, vz); if (S.v > .3) S.h = Math.atan2(vx, vz); S.airT = 0; S.ap = Math.atan2(S.vy, Math.max(S.v, 1)); PHYS.coy = 0; PHYS.jumped = true;
    GAME.emit('takeoff', { speed: S.v, vy: S.vy, transition: true }); return;
  }
  if (sgm >= q.sMax) {
    PHYS.tsg = sgm = q.sMax; PHYS.tc = c; PHYS.tvw = vw; trPlace(q); S.v = Math.hypot(c, vw);
    if (c > 2) { trLaunch(q, c, 0, vw, PHYS.tw, true); return; }
    if (S.v >= 2.5 && tryGrind(false)) return;
    if (c > .2 && S.v < 3) { stallStart('coping', S.x, S.y, S.z, q); return; }
    c = Math.min(c, 0);
  }
  PHYS.tc = c; PHYS.tvw = vw; PHYS.tsg = sgm; trPlace(q); S.v = Math.hypot(c, vw);
  { const psiF = trPsi(q, S.h), gt = -Math.atan2(trSin(q, sgm) * Math.cos(psiF), trCos(q, sgm)); S.gp += (gt - S.gp) * Math.min(1, dt * 18); }
  if (k.j && !S.jd && !S.crash) {   /* hop off the wall (keeps the momentum, pushes away from the surface) */
    S.jd = 1; const jm = 3.6 * Math.sqrt(Math.max(.2, GAME.vehicle.jump || 1)), sT = trSin(q, sgm), cT = trCos(q, sgm);
    GAME.emit('jump', { vy: c * sT + jm * cT, speed: S.v });
    trLaunch(q, c * sT + jm * cT, c * cT - jm * sT, vw, PHYS.tw, false); return;
  }
  if (window.TRICKS) TRICKS.ground(dt, '');
}
function trPlaceFlat(q) { S.x = q.ox + q.px * PHYS.tw; S.z = q.oz + q.pz * PHYS.tw; S.y = q.y0; }
/* air above a transition: motion is analytic (u across the wall, w along it), the heading reverts, landing re-enters the wall */
function trAirMove(dt) {
  const q = PHYS.ta, uC = q.R * Math.sin(q.th);
  PHYS.tu += PHYS.tvu * dt; PHYS.tw += PHYS.tvw * dt;
  if (PHYS.tu >= uC) { PHYS.tu = uC; if (PHYS.tvu > 0) PHYS.tvu = 0; }
  if (PHYS.rev) { PHYS.rt += dt; const p = Math.min(1, PHYS.rt / PHYS.rT), e = p * p * (3 - 2 * p); S.h = PHYS.rh0 + PHYS.rdl * e; }
  S.x = q.ox + q.dx * PHYS.tu + q.px * PHYS.tw; S.z = q.oz + q.dz * PHYS.tu + q.pz * PHYS.tw;
  if (PHYS.tu <= 0 || Math.abs(PHYS.tw) > q.hw + .05) {   /* left the wall: ordinary air with the same velocity */
    const vx = PHYS.tvu * q.dx + PHYS.tvw * q.px, vz = PHYS.tvu * q.dz + PHYS.tvw * q.pz;
    PHYS.ta = null; S.v = Math.hypot(vx, vz); if (S.v > .5) S.h = Math.atan2(vx, vz); PHYS.rev = false;
  }
}
function trAirLand() {
  const q = PHYS.ta, u = PHYS.tu, uC = q.R * Math.sin(q.th), top = u >= uC - 1e-6, yw = PHYS.landY();
  if (S.vy > 0 || S.y > yw) return false;
  const sT = top ? Math.sin(q.th) : u / q.R, cT = top ? Math.cos(q.th) : Math.sqrt(Math.max(0, 1 - sT * sT)), sgm = top ? q.sMax : q.R * Math.asin(Math.min(1, sT));
  const cl = PHYS.tvu * cT + S.vy * sT, imp = Math.max(0, PHYS.tvu * sT - S.vy * cT), vw = PHYS.tvw, s3 = Math.hypot(cl, vw);
  S.y = yw; S.v = s3;
  if (PHYS.rev) { S.h = PHYS.rh0 + PHYS.rdl; PHYS.rev = false; }
  const w = PHYS.tw; PHYS.ta = null;
  if (!land(false, imp)) return true;
  const f = s3 > 1e-3 ? S.v / s3 : 1;
  trEnter(q, sgm, cl * f, vw * f, w);
  return true;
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
  else if (S.stall) stallStep(dt, thr);
  else if (S.grind !== null) grindStep(dt, sg);
  else if (S.air) airStep(dt, sg, thr, f, veh);
  else if (PHYS.tp) trStep(dt, sg, thr, veh, mx);
  else groundStep(dt, sg, thr, f, veh, mx, an);
  PHYS.thrPrev = !!thr;
  if (S.pump > 0 && !PHYS.tp) { S.pump -= dt * 4; if (S.pump < 0) S.pump = 0; }
  { const d = wrapA(S.h - S.camH), m = 3.2 * dt; S.camH += Math.abs(d) <= m ? d : (d > 0 ? m : -m); }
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
  if (PHYS.ta) trAirMove(dt);
  if (!PHYS.ta) {
    if (moveCol(Math.sin(S.h) * S.v * dt, Math.cos(S.h) * S.v * dt, PHYS.ASTEP + .3, true)) S.v *= .4;
    if (PHYS.colResolve(PHYS.ASTEP)) { S.v *= .7; }
  }
  /* rotation: spin (L/R), backflip (brake), frontflip (brake + wheelie button) — real time needed, landing assist when released */
  const sr = 7 * (veh.spin || 1), fr = 8.2 * (veh.spin || 1);
  if (sg) S.spin -= sg * sr * dt; else if (S.spin !== 0) { const tg = Math.round(S.spin / PI) * PI, e = tg - S.spin; if (Math.abs(e) < .9) S.spin += e * Math.min(1, dt * 5); }
  if (k.b) S.pit += (k.w ? 1 : -1) * fr * dt; else if (S.pit !== 0) { const tg = Math.round(S.pit / (2 * PI)) * 2 * PI, e = tg - S.pit; if (Math.abs(e) < .8) S.pit += e * Math.min(1, dt * 4.5); }
  if (k.nh || k.oh) S.hand = 1;
  /* attitude: follows the trajectory, levels out to the ground slope when throttle is held (-> perfect landings) */
  if (PHYS.ta) { const th = Math.atan2(S.vy, Math.max(Math.abs(PHYS.tvw), 1)); S.ap += (th - S.ap) * Math.min(1, dt * 6); }
  else { const fx = Math.sin(S.h), fz = Math.cos(S.h), th = Math.atan2(S.vy, Math.max(S.v, 1)), gs = (PHYS.gh(S.x + fx * .8, S.z + fz * .8, S.y) - PHYS.gh(S.x, S.z, S.y)) / .8, gl = Math.atan(gs);
    S.ap += ((thr ? gl : th) - S.ap) * Math.min(1, dt * (thr ? 4.5 : 2.6)); }
  /* jump: coyote (just after leaving a ramp lip) and buffer (pressed just before touching down) */
  if (k.j && !S.jd) { S.jd = 1; if (PHYS.coy > 0 && !PHYS.jumped) { S.vy += 3.4 * Math.sqrt(Math.max(.2, veh.jump || 1)); PHYS.coy = 0; PHYS.jumped = true; GAME.emit('jump', { vy: S.vy, speed: S.v }); } else PHYS.jbuf = .14; }
  if (PHYS.coy > 0) PHYS.coy -= dt; if (PHYS.jbuf > 0) PHYS.jbuf -= dt;
  if (window.TRICKS) TRICKS.air(dt);
  if (PHYS.ta) { trAirLand(); return; }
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
  const sl = (PHYS.gh(S.x + f[0] * .6, S.z + f[1] * .6, S.y) - PHYS.gh(S.x - f[0] * .6, S.z - f[1] * .6, S.y)) / 1.2;
  S.v = Math.max(0, S.v - 7.2 * (sl / (1 + .6 * sl * sl)) * dt * .65); S.gp += (-Math.atan(sl) - S.gp) * Math.min(1, dt * (Math.abs(sl) > .6 ? 20 : 10));
  /* ---- steering: speed sensitive, carving scrub ---- */
  S.st += (sg - S.st) * Math.min(1, dt * 11);
  const hnd = veh.handling || 1, carve = Math.abs(S.st) * Math.min(S.v / 12, 1);
  S.h -= S.st * 2.7 * hnd * Math.min(1, S.v / 2.5) / (1 + S.v / 15) * dt;
  if (carve > .05) S.v = Math.max(0, S.v - S.v * .045 * carve * dt);
  if (moveCol(f[0] * S.v * dt, f[1] * S.v * dt, .9) && S.v > .5) hitWall();
  if (PHYS.colResolve(PHYS.CSTEP) && S.v > .3) hitNormal(PHYS.nx, PHYS.nz);
  /* ---- rolled onto the curve of a quarter pipe / half-pipe wall: switch to the transition's vertical plane ---- */
  if (trCheck()) return;
  /* ---- ground following: no snapping on small steps, bump impulses, take-off detection ---- */
  const g = PHYS.ground(S.x, S.z, S.y, PHYS.CSTEP), pg = PHYS.pg === null ? g : PHYS.pg, vs = Math.max(-30, Math.min(30, (g - pg) / dt)); PHYS.pg = g;
  /* a surface that keeps going under the rider (roll-in, drop-in, stairs, bank) is followed, never a take-off */
  const follow = PHYS.ssup !== null && S.y - g < 1.1;
    if (PHYS.ssup && PHYS.ssup.kind === 'stairs') {   /* per-step suspension bumps */
    const ry = PHYS.ssup.heightAt(S.x, S.z);
    if (ry !== null && ry !== undefined && PHYS.sbr > -1e8 && Math.abs(ry - PHYS.sbr) > .05 && S.v > 1.5) S.susp = Math.max(S.susp, Math.min(.45, Math.abs(ry - PHYS.sbr) * 3 + S.v * .01));
    PHYS.sbr = ry === null || ry === undefined ? -1e9 : ry;
  } else PHYS.sbr = -1e9;
  if (!follow && S.v > 3 && vs - S.pvy < -8) { S.air = 1; S.vy = S.pvy; S.spin = 0; S.pit = 0; S.hand = 0; S.airT = 0; S.ap = S.gp; PHYS.coy = .13; PHYS.jumped = false; PHYS.jbuf = 0; S.manual = S.nose = false; GAME.emit('takeoff', { speed: S.v, vy: S.vy }); }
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
