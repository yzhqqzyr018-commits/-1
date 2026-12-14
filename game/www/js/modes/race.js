/* City races: CITY RACE (3 laps) and CITY SPRINT (1 lap) on the ring road, with real 3D checkpoint gates, next-gate arrow and beacon,
   lap/time/medal HUD (MODES.hud -> #hud-mode), gold/silver/bronze medals and a ghost of your best run.
   OWNER: W6 Game Modes Developer.
   Contract: window.RACE = {start(opts), reset(), state, medals(id)}; RACE.start() == MODES.start('city_race').
   Events: 'race:countdown' {n}, 'race:start' {id, flying?}, 'race:gate' {gate, split, delta?}, 'race:lap' {lap, time},
           'race:finish' {id, time, best, reward, newBest, bestLap, medal}   (+ MODES: 'mode:start' / 'mode:end', one 'reward' per finish).
   Ghost: position/heading sampled at 10 Hz during every run; the best run per race is stored in MODES.store.ghost (localStorage
   'esp3.modes') and replayed as a translucent copy of the player's scooter + rider (cloned from the live rig). */
(function () {
  const C = window.CITY; if (!C || !C.route || !window.MODES) return;
  const M = window.MODES, NCP = 6, HIT = 4.2, HALF = 4.4;
  const Rr = C.route, N = Rr.length, G = C.g;
  const P = Rr.map((p, i) => { const a = Rr[(i + N - 1) % N], b = Rr[(i + 1) % N], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: p[0], z: p[1], tx: dx / l, tz: dz / l, h: Math.atan2(dx, dz) }; });
  let LEN = 0; for (let i = 0; i < N; i++) { const a = Rr[i], b = Rr[(i + 1) % N]; LEN += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const cps = []; for (let i = 0; i < NCP; i++) cps.push(Math.round(i * N / NCP) % N);
  const RACES = {
    city_race: { laps: 3, lap: [14, 20, 32], start: 3, reward: t => Math.max(100, Math.round(900 - t * 6)) },
    city_sprint: { laps: 1, lap: [14, 20, 32], start: 3, reward: t => Math.max(60, Math.round(330 - t * 4)) }
  };
  const medals = id => { const r = RACES[id]; return r.lap.map(l => +(r.start + r.laps * l).toFixed(1)); };   /* [gold, silver, bronze] seconds */
  const fmt = t => M.fmtTime(t);
  const root = new T.Group(); root.name = 'RaceTrack'; sc.add(root);
  const U = T.BufferGeometryUtils;

  /* ---- chevrons painted on the road (instanced) ---- */
  { const sh = new T.Shape(); sh.moveTo(0, .9); sh.lineTo(.85, -.45); sh.lineTo(.5, -.6); sh.lineTo(0, .2); sh.lineTo(-.5, -.6); sh.lineTo(-.85, -.45); sh.closePath();
    const cg = new T.ShapeGeometry(sh); cg.rotateX(Math.PI / 2);
    const cm = new T.MeshBasicMaterial({ color: 0x19e6ff, transparent: true, opacity: .9, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const chev = new T.InstancedMesh(cg, cm, Math.ceil(N / 2)); const dm = new T.Object3D(); let ci = 0;
    for (let i = 0; i < N; i += 2) { dm.position.set(P[i].x, G + .05, P[i].z); dm.rotation.set(0, P[i].h, 0); dm.scale.setScalar(.7); dm.updateMatrix(); chev.setMatrixAt(ci++, dm.matrix); }
    chev.count = ci; chev.instanceMatrix.needsUpdate = true; chev.frustumCulled = false; root.add(chev); }

  /* ---- gate: posts + beam (one merged geometry, shared) + light curtain + banner ---- */
  const structGeo = (function () {
    const parts = [], col = new T.Color();
    const box = (w, h, d, x, y, z, hex) => { let g = new T.BoxGeometry(w, h, d); g.translate(x, y, z); g.deleteAttribute('uv'); g = g.toNonIndexed(); col.setHex(hex); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } g.setAttribute('color', new T.BufferAttribute(a, 3)); parts.push(g); };
    const H2 = 5.4;
    for (const s of [-1, 1]) {
      box(.5, H2, .5, s * HALF, H2 / 2, 0, 0x2b3547); box(1.1, .25, 1.1, s * HALF, .125, 0, 0x10151f);          /* post + base plate */
      box(.56, .22, .56, s * HALF, 1.2, 0, 0x19e6ff); box(.56, .22, .56, s * HALF, 3.2, 0, 0x19e6ff);           /* light rings */
      box(.62, .5, .62, s * HALF, H2 + .1, 0, 0x19e6ff);                                                        /* cap */
    }
    box(HALF * 2 + .5, .55, .55, 0, H2 + .1, 0, 0x2b3547); box(HALF * 2 - .4, .12, .6, 0, H2 - .22, 0, 0x19e6ff); /* beam + light strip */
    return U && U.mergeBufferGeometries ? U.mergeBufferGeometries(parts) : parts[0];
  })();
  const structMat = new T.MeshStandardMaterial({ vertexColors: true, roughness: .55, metalness: .35, emissive: 0x06303a, emissiveIntensity: .8 });
  const grad = (w, h, stops) => { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), g = x.createLinearGradient(0, 0, 0, h); stops.forEach(s => g.addColorStop(s[0], s[1])); x.fillStyle = g; x.fillRect(0, 0, w, h); const t = new T.CanvasTexture(cv); return t; };
  const curtainAlpha = grad(4, 64, [[0, '#fff'], [.5, '#777'], [1, '#000']]);
  const curtainGeo = new T.PlaneGeometry(HALF * 2 - .5, 5.0);
  const bannerGeo = new T.PlaneGeometry(HALF * 2 - .3, 1.15);
  function bannerTex(gi) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128; const x = cv.getContext('2d');
    if (gi === 0) { for (let a = 0; a < 32; a++) for (let b = 0; b < 8; b++) { x.fillStyle = (a + b) % 2 ? '#fff' : '#101418'; x.fillRect(a * 16, b * 16, 16, 16); } x.fillStyle = '#000b'; x.fillRect(0, 32, 512, 64); x.fillStyle = '#fff'; x.font = '900 52px system-ui,Arial'; x.textAlign = 'center'; x.fillText('START / FINISH', 256, 82); }
    else { const g = x.createLinearGradient(0, 0, 512, 0); g.addColorStop(0, '#0b1a28'); g.addColorStop(.5, '#10324a'); g.addColorStop(1, '#0b1a28'); x.fillStyle = g; x.fillRect(0, 0, 512, 128); x.fillStyle = '#19e6ff'; x.fillRect(0, 0, 512, 8); x.fillRect(0, 120, 512, 8); x.fillStyle = '#fff'; x.font = '900 64px system-ui,Arial'; x.textAlign = 'center'; x.fillText('GATE ' + gi, 256, 88); }
    const t = new T.CanvasTexture(cv); t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }
  const gates = cps.map((pi, gi) => {
    const p = P[pi], g = new T.Group(); g.position.set(p.x, G, p.z); g.rotation.y = p.h;
    const st = new T.Mesh(structGeo, structMat); g.add(st);
    const cm = new T.MeshBasicMaterial({ color: 0xffffff, alphaMap: curtainAlpha, transparent: true, opacity: .4, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: true });
    const cu = new T.Mesh(curtainGeo, cm); cu.position.y = 2.75; g.add(cu);
    const bn = new T.Mesh(bannerGeo, new T.MeshBasicMaterial({ map: bannerTex(gi), side: T.DoubleSide, fog: true })); bn.position.set(0, 5.5, -.32); bn.rotation.y = Math.PI; g.add(bn);
    root.add(g); return { g, cm };
  });
  /* beacon: tall translucent column over the next gate */
  const beacon = new T.Mesh(new T.CylinderGeometry(.5, .5, 46, 12, 1, true), new T.MeshBasicMaterial({ color: 0x5dff7a, alphaMap: grad(4, 64, [[0, '#000'], [.7, '#555'], [1, '#fff']]), transparent: true, opacity: .55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
  beacon.visible = false; beacon.position.y = G + 23; root.add(beacon);
  /* next-gate arrow above the rider */
  const arrow = new T.Group();
  { const m = new T.MeshBasicMaterial({ color: 0xffb020 }); const c = new T.Mesh(new T.ConeGeometry(.28, .7, 4), m); c.rotation.x = Math.PI / 2; c.position.z = .35; const b = new T.Mesh(new T.BoxGeometry(.14, .1, .5), m); b.position.z = -.25; arrow.add(c, b); arrow.visible = false; sc.add(arrow); }
  /* countdown + boost indicator */
  const cd = document.createElement('div'); cd.id = 'hud-count'; document.body.appendChild(cd);
  const bst = document.createElement('div'); bst.id = 'BST'; document.body.appendChild(bst);
  const btn = document.createElement('div'); btn.className = 'm'; btn.id = 'rc'; btn.innerHTML = 'Race<br>Start'; const TB = document.getElementById('T'); if (TB) TB.appendChild(btn);
  btn.onclick = () => RACE.start();

  /* ---- ghost ---- */
  let ghost = null, ghostData = null, rec = [], recT = 0, splits = [];
  function ghostify(o) {
    o.traverse(n => { if (n.isMesh) { n.castShadow = false; const f = m => { const c = m.clone(); c.transparent = true; c.opacity = .38; c.depthWrite = false; if (c.emissive) { c.emissive.setHex(0x0a8aa8); c.emissiveIntensity = .9; } return c; }; n.material = Array.isArray(n.material) ? n.material.map(f) : f(n.material); } });
  }
  function makeGhost() {
    if (ghost) return ghost;
    const g = new T.Group(); g.name = 'RaceGhost';
    try {
      const SU = T.SkeletonUtils || window.SkeletonUtils; const src = (typeof B !== 'undefined') ? B : null;
      if (src) { const cl = SU && SU.clone ? SU.clone(src) : src.clone(true); cl.position.set(0, 0, 0); cl.rotation.set(0, 0, 0); g.add(cl); }
    } catch (e) { console.warn('ghost clone failed', e); }
    if (!g.children.length) { const b = new T.Mesh(new T.BoxGeometry(.5, 1.5, 1.6), new T.MeshBasicMaterial({ color: 0x19e6ff })); b.position.y = .8; g.add(b); }
    ghostify(g); g.visible = false; g.frustumCulled = false; sc.add(g); return ghost = g;
  }
  function placeGhost(t) {
    const d = ghostData && ghostData.d; if (!d || !ghost) return false;
    const n = d.length / 4 | 0, f = t * 10, i = Math.floor(f); if (i >= n - 1) return false;
    const a = f - i, o = i * 4, o2 = o + 4;
    let dh = (d[o2 + 3] - d[o + 3]) / 100; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    ghost.position.set((d[o] + (d[o2] - d[o]) * a) / 10, (d[o + 1] + (d[o2 + 1] - d[o + 1]) * a) / 10, (d[o + 2] + (d[o2 + 2] - d[o + 2]) * a) / 10);
    ghost.rotation.y = d[o + 3] / 100 + dh * a; return true;
  }

  /* ---- race state ---- */
  const RS = { st: 'idle', id: 'city_race', laps: 3, lap: 1, next: 1, t: 0, cd: 0, lt: 0, bestLap: 0, prevD: null, medal: null };
  const idx = () => ((RS.next) % NCP);
  function paintGates() {
    const run = RS.st === 'run' || RS.st === 'cd', nx = idx();
    gates.forEach((o, i) => {
      const vis = run ? (i === nx || i === (nx + 1) % NCP || i === 0) : (i === 0);
      o.g.visible = vis; const cur = run && i === nx;
      o.cm.color.setHex(i === 0 ? 0xffffff : cur ? 0x5dff7a : 0xffb020); o.cm.userData.base = cur ? .5 : (i === 0 ? .32 : .22);
    });
    beacon.visible = RS.st === 'run' && gateDist(RS.next) > 18;
    if (beacon.visible) { const p = P[cps[nx]]; beacon.position.set(p.x, G + 23, p.z); beacon.material.color.setHex(nx === 0 ? 0xffffff : 0x5dff7a); }
  }
  paintGates();
  function gateDist(i) { const p = P[cps[i % NCP]]; return Math.hypot(S.x - p.x, S.z - p.z); }
  function clear() { RS.st = 'idle'; RS.prevD = null; arrow.visible = false; beacon.visible = false; cd.style.opacity = 0; if (ghost) ghost.visible = false; paintGates(); }
  function reset() { const was = RS.st !== 'idle'; clear(); if (was && !M.busy && M.active && M.active.spec.type === 'race') M.abort('reset'); }
  function begin(id, opts) {
    const r = RACES[id]; RS.id = id; RS.laps = r.laps; RS.medal = null;
    const flying = !!(opts && opts.flying);
    if (!flying) { M.busy = true; try { clear(); if (window.teleport) window.teleport('city'); } finally { M.busy = false; } }
    RS.lap = 1; RS.next = 1; RS.t = 0; RS.lt = 0; RS.bestLap = 0; RS.prevD = null; rec = []; recT = 0; splits = [];
    ghostData = M.store.ghost[id] || null; if (ghostData) makeGhost();
    if (flying) { RS.st = 'run'; M.hud.set({ obj: '', ratio: 0 }); if (window.pop) pop('GO!', 900); GAME.emit('race:start', { id, flying: true }); }
    else { RS.st = 'cd'; RS.cd = 3.99; GAME.emit('race:countdown', { id, n: 3 }); }
    paintGates();
  }
  function medalOf(id, t) { const m = medals(id); return t <= m[0] ? 'gold' : t <= m[1] ? 'silver' : t <= m[2] ? 'bronze' : null; }
  function finish() {
    RS.st = 'done'; arrow.visible = false; beacon.visible = false;
    const id = RS.id, t = RS.t, spec = RACES[id], st = M.store.get(id), prev = st.best, newBest = !prev || t < prev;
    const medal = medalOf(id, t), stars = medal === 'gold' ? 3 : medal === 'silver' ? 2 : 1;
    const f = medal === 'gold' ? 1 : medal === 'silver' ? .85 : medal === 'bronze' ? .7 : .5, reward = Math.max(id === 'city_race' ? 100 : 60, Math.round(spec.reward(t) * f));
    if (newBest) { M.store.ghost[id] = { t, d: rec, sp: splits }; if (id === 'city_race') { try { localStorage.bestRace = t; } catch (e) { } } }
    RS.medal = medal;
    const mm = medals(id), he = GAME.settings.lang === 'he';
    const lines = [[he ? 'זמן' : 'TIME', fmt(t)], [he ? 'הקפה מהירה' : 'BEST LAP', fmt(RS.bestLap)], [he ? 'שיא' : 'BEST', fmt(newBest ? t : prev)],
      ['GOLD / SILVER / BRONZE', fmt(mm[0]) + ' / ' + fmt(mm[1]) + ' / ' + fmt(mm[2])]];
    if (newBest) lines.unshift([he ? 'שיא חדש!' : 'NEW RECORD!', '']);
    M.finish({ success: true, stars, medal, value: t, time: t, cash: reward, xp: Math.round(reward / 4), lines });
    GAME.emit('race:finish', { id, time: t, best: newBest ? t : prev, reward, newBest, bestLap: RS.bestLap, medal });
    paintGates();
  }
  let hudAcc = 0, chk = 0;
  function updateHud() {
    const nx = idx(), d = Math.round(gateDist(RS.next)), mm = medals(RS.id);
    const tgt = RS.t < mm[0] ? ['GOLD', mm[0]] : RS.t < mm[1] ? ['SILVER', mm[1]] : RS.t < mm[2] ? ['BRONZE', mm[2]] : null;
    const gate = nx === 0 ? (RS.lap >= RS.laps ? 'FINISH' : 'LINE') : 'GATE ' + nx + '/' + (NCP - 1);
    M.hud.set({ obj: RS.st === 'cd' ? 'GET READY' : gate + '  ' + d + ' m', time: fmt(RS.t), val: 'LAP ' + RS.lap + '/' + RS.laps, ratio: ((RS.next - 1) % NCP + (RS.lap - 1) * NCP) / (NCP * RS.laps),
      extra: tgt ? tgt[0] + ' ' + fmt(tgt[1]) + (ghostData ? '   BEST ' + fmt(ghostData.t) : '') : (ghostData ? 'BEST ' + fmt(ghostData.t) : '') });
  }
  function update(dt) {
    const a = M.active;
    /* leaving the route (teleport/respawn far away) cancels the race */
    if ((RS.st === 'run' || RS.st === 'cd') && ++chk % 30 === 0) { let bd = 1e9; for (let i = 0; i < N; i += 2) { const d = Math.abs(P[i].x - S.x) + Math.abs(P[i].z - S.z); if (d < bd) bd = d; } if (bd > 190) { reset(); return; } }
    if (RS.st === 'cd') {
      k.t = k.w = k.j = 0; S.v = 0; const n0 = Math.ceil(RS.cd); RS.cd -= dt; const n = Math.ceil(RS.cd);
      if (RS.cd <= 0) { RS.st = 'run'; RS.t = 0; RS.lt = 0; cd.textContent = 'GO!'; cd.className = 'go'; cd.style.opacity = 1; setTimeout(() => cd.style.opacity = 0, 750); paintGates(); GAME.emit('race:start', { id: RS.id }); }
      else { if (n !== n0 || cd.textContent !== String(n)) { cd.textContent = n; cd.className = 'n'; void cd.offsetWidth; cd.className = 'n pulse'; GAME.emit('race:countdown', { id: RS.id, n }); } cd.style.opacity = 1; }
    }
    /* flying start: cross the line while no mode runs */
    const s0 = P[0]; const d0 = (S.x - s0.x) * s0.tx + (S.z - s0.z) * s0.tz, l0 = Math.abs((S.x - s0.x) * s0.tz - (S.z - s0.z) * s0.tx);
    if ((RS.st === 'idle' || RS.st === 'done') && (!a || a.id === 'free')) {
      if (RS.prevD !== null && RS.prevD < 0 && d0 >= 0 && l0 < HALF && S.v > 2 && Math.abs(S.y - G) < 3 && !S.crash) M.start('city_race', { flying: true });
    }
    RS.prevD = d0;
    if (RS.st === 'run') {
      RS.t += dt; RS.lt += dt; recT += dt;
      while (recT >= .1) { recT -= .1; rec.push(Math.round(S.x * 10), Math.round(S.y * 10), Math.round(S.z * 10), Math.round(S.h * 100)); }
      if (ghost && ghostData) { const ok = placeGhost(RS.t); if (ghost.visible !== ok) ghost.visible = ok; }
      if (gateDist(RS.next) < HIT) {
        const gi = RS.next, sp = RS.t; splits[gi] = sp; let delta = null;
        if (ghostData && ghostData.sp && ghostData.sp[gi] != null) delta = sp - ghostData.sp[gi];
        if (RS.next % NCP === 0) {
          if (!RS.bestLap || RS.lt < RS.bestLap) RS.bestLap = RS.lt; const lt = RS.lt; RS.lt = 0;
          if (RS.lap >= RS.laps) { finish(); RS.next = 1; return; }
          RS.lap++; if (window.pop) pop('LAP ' + RS.lap + '/' + RS.laps + (delta != null ? '   ' + (delta <= 0 ? '' : '+') + delta.toFixed(1) + 's' : ''), 1400); GAME.emit('race:lap', { lap: RS.lap, time: lt, split: sp, delta });
        } else { if (window.pop) pop('Gate ' + (RS.next % NCP) + '/' + (NCP - 1) + (delta != null ? '   ' + (delta <= 0 ? '' : '+') + delta.toFixed(1) + 's' : ''), 800); GAME.emit('race:gate', { gate: RS.next % NCP, split: sp, delta }); }
        RS.next++; paintGates();
      }
    }
    if ((RS.st === 'run' || RS.st === 'cd') && (hudAcc += dt) >= .1) { hudAcc = 0; updateHud(); }
    if (RS.st === 'run') {
      const p = P[cps[RS.next % NCP]], dx = p.x - S.x, dz = p.z - S.z; arrow.visible = true; arrow.position.set(S.x, S.y + 2.6 + Math.sin(performance.now() / 180) * .08, S.z); arrow.rotation.y = Math.atan2(dx, dz);
    } else arrow.visible = false;
    bst.style.opacity = (S.boost && S.wh > .2) ? 1 : 0;
  }
  GAME.hook('prestep', () => { if (RS.st === 'cd') { k.t = k.w = k.j = 0; S.v = 0; } }, 10);
  GAME.hook('step', update, 20);
  GAME.hook('frame', () => { const on = RS.st === 'run' || RS.st === 'cd'; if (!on) return; const now = performance.now() / 1000; const o = gates[idx()]; if (o) o.cm.opacity = (o.cm.userData.base || .4) + .22 * Math.sin(now * 5); beacon.material.opacity = .45 + .15 * Math.sin(now * 3); }, 74);

  /* ---- registration ---- */
  const lblMedals = id => { const m = medals(id); return ['GOLD ' + fmt(m[0]), 'SILVER ' + fmt(m[1]), 'BRONZE ' + fmt(m[2])]; };
  const reg = (id, title, he, laps, desc, hed, cash) => M.register({
    id, title, he, type: 'race', zone: 'city', bestMode: 'low', unit: 's', reward: { cash, xp: Math.round(cash / 4) }, laps,
    goal: laps + ' lap' + (laps > 1 ? 's' : '') + ' around the city ring road - pass every gate', goalHe: laps + ' הקפות בכביש ההיקפי של העיר דרך כל השערים', desc, hed, starsInfo: lblMedals(id).reverse(),
    start(run, opts) { begin(id, opts); }, stop() { clear(); }
  });
  reg('city_race', 'CITY RACE', 'מירוץ העיר', 3, 'Three laps around the ring road. Beat the gold time and your own ghost.', 'שלוש הקפות בכביש ההיקפי. נצחו את זמן הזהב ואת הרוח של עצמכם.', 900);
  reg('city_sprint', 'CITY SPRINT', 'ספרינט העיר', 1, 'One fast lap - the quick time trial.', 'הקפה מהירה אחת - מירוץ נגד השעון.', 330);
  window.RACE = { start(opts) { return M.start((opts && opts.id) || 'city_race', opts); }, reset, state: RS, medals, length: LEN, ghost: () => ghost, gates };
})();
