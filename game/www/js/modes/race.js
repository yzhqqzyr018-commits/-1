/* City Race: 3-lap circuit along the ring road. Flying start: cross the line.
   OWNER: W6 Game Modes Developer.  (v2.9 race.js, Phase-0: monkey-patched step() replaced by GAME hooks)
   Contract: window.RACE = {start, reset, state}; emits 'race:start', 'race:gate' {gate}, 'race:lap' {lap},
   'race:finish' {time, best, reward, newBest}. */
(function () {
  const $ = i => document.getElementById(i);
  const C = window.CITY; if (!C || !C.route) return;
  const LAPS = 3, NCP = 6, GATE_R = 2.5, HIT = 3.8;
  const Rr = C.route, N = Rr.length, G = C.g;
  const P = Rr.map((p, i) => { const a = Rr[(i + N - 1) % N], b = Rr[(i + 1) % N], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { x: p[0], z: p[1], tx: dx / l, tz: dz / l, h: Math.atan2(dx, dz) }; });
  const cps = []; for (let i = 0; i < NCP; i++) cps.push(Math.round(i * N / NCP) % N);
  const root = new T.Group(); root.name = 'RaceTrack'; sc.add(root);
  /* chevrons painted on the road */
  const sh = new T.Shape(); sh.moveTo(0, .9); sh.lineTo(.85, -.45); sh.lineTo(.5, -.6); sh.lineTo(0, .2); sh.lineTo(-.5, -.6); sh.lineTo(-.85, -.45); sh.closePath();
  const cg = new T.ShapeGeometry(sh); cg.rotateX(Math.PI / 2);
  const cm = new T.MeshBasicMaterial({ color: 0x19e6ff, transparent: true, opacity: .9, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const chev = new T.InstancedMesh(cg, cm, Math.ceil(N / 2)); const dm = new T.Object3D(); let ci = 0;
  for (let i = 0; i < N; i += 2) { dm.position.set(P[i].x, G + .05, P[i].z); dm.rotation.set(0, P[i].h, 0); dm.scale.setScalar(.7); dm.updateMatrix(); chev.setMatrixAt(ci++, dm.matrix); }
  chev.count = ci; chev.instanceMatrix.needsUpdate = true; chev.frustumCulled = false; root.add(chev);
  /* gates */
  const ringGeo = new T.TorusGeometry(GATE_R, .14, 10, 40), postGeo = new T.CylinderGeometry(.16, .16, GATE_R * 2 + .4, 8);
  const gates = cps.map((pi, gi) => {
    const p = P[pi], g = new T.Group(); g.position.set(p.x, G, p.z); g.rotation.y = p.h;
    const m = new T.MeshBasicMaterial({ color: gi ? 0xffb020 : 0xffffff, transparent: true, opacity: .95, fog: true });
    const ring = new T.Mesh(ringGeo, m); ring.position.y = GATE_R + .15; g.add(ring);
    if (!gi) {
      for (const sx of [-1, 1]) { const po = new T.Mesh(postGeo, new T.MeshBasicMaterial({ color: 0x222222 })); po.position.set(sx * (GATE_R + .1), GATE_R + .2, 0); g.add(po); }
      const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const x = cv.getContext('2d');
      for (let a = 0; a < 16; a++) for (let b = 0; b < 4; b++) { x.fillStyle = (a + b) % 2 ? '#fff' : '#111'; x.fillRect(a * 16, b * 16, 16, 16); }
      x.fillStyle = '#0009'; x.fillRect(0, 16, 256, 32); x.fillStyle = '#fff'; x.font = '800 26px system-ui'; x.textAlign = 'center'; x.fillText('START / FINISH', 128, 41);
      const tx = new T.CanvasTexture(cv); tx.encoding = T.sRGBEncoding;
      const bn = new T.Mesh(new T.PlaneGeometry(GATE_R * 2 + .6, GATE_R * .5 + .1), new T.MeshBasicMaterial({ map: tx, side: T.DoubleSide })); bn.position.y = GATE_R * 2 + .55; bn.rotation.y = Math.PI; g.add(bn);
    }
    root.add(g); return g;
  });
  /* next-checkpoint arrow above the rider */
  const arrow = new T.Group();
  { const m = new T.MeshBasicMaterial({ color: 0xffb020 }); const c = new T.Mesh(new T.ConeGeometry(.28, .7, 4), m); c.rotation.x = Math.PI / 2; c.position.z = .35; const b = new T.Mesh(new T.BoxGeometry(.14, .1, .5), m); b.position.z = -.25; arrow.add(c, b); arrow.visible = false; sc.add(arrow); }
  /* HUD */
  const hud = document.createElement('div'); hud.id = 'RC';
  hud.innerHTML = '<div class=r1><span>LAP</span><b id=rl>-</b></div><div class=r1><span>TIME</span><b id=rtm>0:00.0</b></div><div class=r1><span>GATE</span><b id=rcp>-</b></div><small id=rms>CITY RACE · CROSS THE LINE</small><small id=rbest></small>';
  document.body.appendChild(hud);
  const cd = document.createElement('div'); cd.id = 'RCD'; document.body.appendChild(cd);
  const fin = document.createElement('div'); fin.id = 'RFIN'; fin.innerHTML = '<div><h2>FINISH!</h2><p id=rfp></p><button id=rfb>OK</button></div>'; document.body.appendChild(fin);
  $('rfb').onclick = () => fin.style.display = 'none';
  const bst = document.createElement('div'); bst.id = 'BST'; document.body.appendChild(bst);
  const btn = document.createElement('div'); btn.className = 'm'; btn.id = 'rc'; btn.innerHTML = 'Race<br>Start'; $('T').appendChild(btn);
  let best = 0; try { best = +localStorage.bestRace || 0; } catch (e) { }
  const fmt = t => { const m = t / 60 | 0, s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); };
  const RS = { st: 'idle', lap: 1, next: 1, t: 0, cd: 0, lt: 0, bestLap: 0, prevD: null };
  function showBest() { $('rbest').textContent = best ? 'BEST ' + fmt(best) : ''; } showBest();
  function paintGates() { gates.forEach((g, i) => { const on = RS.st === 'run' ? (i === RS.next % NCP) : (i === 0); g.visible = RS.st === 'run' ? (i === RS.next % NCP || i === 0 || i === (RS.next + 1) % NCP) : true; g.children[0].material.opacity = on ? 1 : .35; g.children[0].material.color.setHex(i === 0 ? 0xffffff : on ? 0x5dff7a : 0xffb020); }); }
  paintGates();
  function toStart() { if (window.teleport) window.teleport('city'); }
  function startRace() {
    toStart(); RS.st = 'cd'; RS.cd = 3.99; RS.lap = 1; RS.next = 1; RS.t = 0; RS.lt = 0; RS.bestLap = 0; fin.style.display = 'none';
    $('rms').textContent = 'GET READY'; paintGates(); GAME.emit('race:countdown', {});
  }
  function reset() { RS.st = 'idle'; RS.prevD = null; arrow.visible = false; cd.style.opacity = 0; fin.style.display = 'none'; $('rms').textContent = 'CITY RACE · CROSS THE LINE'; paintGates(); }
  window.RACE = { start: startRace, reset, state: RS };
  btn.onclick = startRace;
  function gateDist(i) { const p = P[cps[i % NCP]]; return Math.hypot(S.x - p.x, S.z - p.z); }
  function finish() {
    RS.st = 'done'; arrow.visible = false; const t = RS.t, newBest = !best || t < best; if (newBest) { best = t; try { localStorage.bestRace = best; } catch (e) { } }
    const reward = Math.max(100, Math.round(900 - t * 6)); GAME.emit('reward', { cash: reward, reason: 'race' });
    $('rfp').innerHTML = 'TIME <b>' + fmt(t) + '</b><br>BEST LAP <b>' + fmt(RS.bestLap) + '</b>' + (newBest ? '<br>NEW RECORD!' : '') + '<br>+$' + reward;
    fin.style.display = 'flex'; $('rms').textContent = 'RACE COMPLETE'; showBest(); paintGates();
    GAME.emit('race:finish', { time: t, best, reward, newBest, bestLap: RS.bestLap });
  }
  function update(dt) {
    if ((RS.st === 'run' || RS.st === 'cd') && S.x < 95) { reset(); return; }
    if (RS.st === 'cd') {
      k.t = k.w = k.j = 0; S.v = 0; RS.cd -= dt; const n = Math.ceil(RS.cd);
      if (RS.cd <= 0) { RS.st = 'run'; RS.t = 0; RS.lt = 0; cd.textContent = 'GO!'; cd.style.opacity = 1; setTimeout(() => cd.style.opacity = 0, 700); $('rms').textContent = ''; paintGates(); GAME.emit('race:start', {}); }
      else { cd.textContent = n; cd.style.opacity = 1; }
    }
    /* flying start when idle */
    const s0 = P[0]; const d0 = (S.x - s0.x) * s0.tx + (S.z - s0.z) * s0.tz, l0 = Math.abs((S.x - s0.x) * s0.tz - (S.z - s0.z) * s0.tx);
    if (RS.st === 'idle' || RS.st === 'done') {
      if (RS.prevD !== null && RS.prevD < 0 && d0 >= 0 && l0 < GATE_R + 1 && S.v > 2 && Math.abs(S.y - G) < 3) { RS.st = 'run'; RS.lap = 1; RS.next = 1; RS.t = 0; RS.lt = 0; RS.bestLap = 0; fin.style.display = 'none'; $('rms').textContent = ''; pop('GO!', 900); paintGates(); GAME.emit('race:start', { flying: true }); }
    }
    RS.prevD = d0;
    if (RS.st === 'run') {
      RS.t += dt; RS.lt += dt;
      if (gateDist(RS.next) < HIT) {
        if (RS.next % NCP === 0) {
          if (!RS.bestLap || RS.lt < RS.bestLap) RS.bestLap = RS.lt; RS.lt = 0;
          if (RS.lap >= LAPS) { finish(); RS.next = 1; return; }
          RS.lap++; pop('LAP ' + RS.lap + '/' + LAPS, 1200); GAME.emit('race:lap', { lap: RS.lap });
        } else { pop('Gate ' + (RS.next % NCP) + '/' + (NCP - 1), 600); GAME.emit('race:gate', { gate: RS.next % NCP }); }
        RS.next++; paintGates();
      }
    }
    const on = RS.st === 'run' || RS.st === 'cd';
    $('rl').textContent = on ? RS.lap + '/' + LAPS : '-'; $('rtm').textContent = fmt(RS.t); $('rcp').textContent = on ? ((RS.next - 1) % NCP + 1) + '/' + NCP : '-';
    hud.classList.toggle('idle', !on && RS.st !== 'done');
    if (RS.st === 'run') {
      const p = P[cps[RS.next % NCP]], dx = p.x - S.x, dz = p.z - S.z; arrow.visible = true; arrow.position.set(S.x, S.y + 2.6 + Math.sin(performance.now() / 180) * .08, S.z); arrow.rotation.y = Math.atan2(dx, dz);
      $('rms').textContent = Math.round(Math.hypot(dx, dz)) + ' m to gate';
    } else arrow.visible = false;
    bst.style.opacity = (S.boost && S.wh > .2) ? 1 : 0;
  }
  GAME.hook('prestep', () => { if (RS.st === 'cd') { k.t = k.w = k.j = 0; S.v = 0; } }, 10);
  GAME.hook('step', update, 20);
})();
