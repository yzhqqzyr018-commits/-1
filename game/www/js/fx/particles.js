/* Visual effects: dust/sparks/smoke/coin sparkle/confetti (one pooled THREE.Points = 1 draw call),
   skid marks + speed lines (one pooled quad mesh = 1 draw call), screen shake.
   OWNER: W8 Audio & Effects Developer.
   Contract (window.FX):
     FX.burst(type, pos, opts)   type: 'dust' 'sparks' 'smoke' 'sparkle' 'confetti' 'impact' 'splash'
                                 pos {x,y,z}; opts {n, color(hex), speed, up, size, life, dir:{x,z}}
     FX.skid(x, z, h, w)         lay one skid-mark segment (pooled ring of 96)
     FX.shake(amount, seconds)   amount ~0.05 (tiny) .. 0.4 (big); FX.shakeOffset (THREE.Vector3) is updated every
                                 frame (frame hook order 35, before the camera at 40) — the camera adds it to its position.
                                 Honours GAME.settings.cameraShake.
     FX.stats()                  {particles, skids, drawCalls: 2}
   Budget: exactly 2 draw calls total, no per-frame allocation (typed arrays + preallocated scratch), pool of 420 particles.
   Listens to GAME events (jump land crash collide grind:* coin race:finish achievement levelup …) and S each frame. */
window.FX = (function () {
  'use strict';
  const T = THREE, N = 420, NS = 96, NL = 14;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  /* ---------- particle pool: Points + tiny ShaderMaterial (soft disc, additive via alpha=0 trick, square for confetti) */
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), siz = new Float32Array(N), kind = new Float32Array(N);
  const vel = new Float32Array(N * 3), life = new Float32Array(N), maxLife = new Float32Array(N), grav = new Float32Array(N), drag = new Float32Array(N), sz0 = new Float32Array(N), grow = new Float32Array(N);
  for (let i = 0; i < N; i++) { pos[i * 3 + 1] = -9999; life[i] = 0; }
  const pg = new T.BufferGeometry();
  const aPos = new T.BufferAttribute(pos, 3), aCol = new T.BufferAttribute(col, 4), aSiz = new T.BufferAttribute(siz, 1), aKind = new T.BufferAttribute(kind, 1);
  [aPos, aCol, aSiz, aKind].forEach(a => a.setUsage(T.DynamicDrawUsage));
  pg.setAttribute('position', aPos); pg.setAttribute('color', aCol); pg.setAttribute('size', aSiz); pg.setAttribute('kind', aKind);
  const pm = new T.ShaderMaterial({
    uniforms: { scale: { value: 400 } },
    vertexShader: 'attribute vec4 color; attribute float size; attribute float kind; uniform float scale; varying vec4 vC; varying float vK;' +
      'void main(){ vC=color; vK=kind; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=clamp(size*scale/max(.5,-mv.z),1.,96.); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'precision mediump float; varying vec4 vC; varying float vK;' +
      'void main(){ vec2 c=gl_PointCoord-.5; float d=length(c); float a;' +
      ' if(vK>1.5){ a=1.-step(.5,max(abs(c.x),abs(c.y))*1.0); } else a=smoothstep(.5,vK>.5?.05:.2,d);' +
      ' a*=vC.a; if(a<.01) discard; gl_FragColor=vK>.5&&vK<1.5? vec4(vC.rgb*a,0.) : vec4(vC.rgb*a,a); }',
    transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation,
    blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor
  });
  const points = new T.Points(pg, pm); points.frustumCulled = false; points.renderOrder = 20; points.name = 'FX_particles';
  /* ---------- quad pool: skid marks (ring) + speed lines — one mesh */
  const NQ = NS + NL, qpos = new Float32Array(NQ * 4 * 3), qcol = new Float32Array(NQ * 4 * 4), qidx = new Uint16Array(NQ * 6);
  for (let i = 0; i < NQ; i++) { const b = i * 4; qidx.set([b, b + 1, b + 2, b, b + 2, b + 3], i * 6); }
  for (let i = 0; i < qpos.length; i += 3) qpos[i + 1] = -9999;
  const qg = new T.BufferGeometry(), qP = new T.BufferAttribute(qpos, 3), qC = new T.BufferAttribute(qcol, 4);
  qP.setUsage(T.DynamicDrawUsage); qC.setUsage(T.DynamicDrawUsage);
  qg.setAttribute('position', qP); qg.setAttribute('color', qC); qg.setIndex(new T.BufferAttribute(qidx, 1));
  const qm = new T.ShaderMaterial({
    vertexShader: 'attribute vec4 color; varying vec4 vC; void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'precision mediump float; varying vec4 vC; void main(){ if(vC.a<.01) discard; gl_FragColor=vec4(vC.rgb*vC.a,vC.a); }',
    transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation,
    blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const quads = new T.Mesh(qg, qm); quads.frustumCulled = false; quads.renderOrder = 10; quads.name = 'FX_quads';
  const skidAge = new Float32Array(NS).fill(99); let skidHead = 0, skidCount = 0, skidTouched = false;
  let attached = false;
  function attach() { if (attached || typeof sc === 'undefined') return; sc.add(quads); sc.add(points); attached = true; }

  /* ---------- helpers */
  let head = 0, live = 0; const cc = new T.Color();
  const rnd = () => Math.random();
  function spawn(x, y, z, vx, vy, vz, c, a, size, lf, g, dr, k, gr) {
    const i = head; head = (head + 1) % N; const p = i * 3, q = i * 4;
    pos[p] = x; pos[p + 1] = y; pos[p + 2] = z; vel[p] = vx; vel[p + 1] = vy; vel[p + 2] = vz;
    col[q] = c.r; col[q + 1] = c.g; col[q + 2] = c.b; col[q + 3] = a; sz0[i] = size; siz[i] = size; life[i] = maxLife[i] = lf; grav[i] = g; drag[i] = dr; kind[i] = k; grow[i] = gr || 0;
  }
  const lowQ = () => window.RENDER && RENDER.quality === 'low';
  function surfColor(x, out) {   // park concrete / city asphalt / wood ramps (ground pitch)
    return out.setHex(S.x < 93 ? (Math.abs(S.gp || 0) > .13 ? 0xa8855a : 0xc9c4b8) : 0x8a8a8f);
  }
  const POSS = { x: 0, y: 0, z: 0 };
  function P(p) { if (p) return p; POSS.x = S.x; POSS.y = S.y; POSS.z = S.z; return POSS; }
  const types = {
    dust(p, o) {
      const n = Math.round((o.n || 14) * (lowQ() ? .6 : 1)), sp = o.speed || 1.6; o.color != null ? cc.setHex(o.color) : surfColor(0, cc);
      for (let i = 0; i < n; i++) { const a = rnd() * 6.283, s = sp * (.4 + rnd()); spawn(p.x + Math.cos(a) * .15, p.y + .05, p.z + Math.sin(a) * .15, Math.cos(a) * s, (o.up != null ? o.up : .9) * (.3 + rnd()), Math.sin(a) * s, cc, .55, (o.size || .75) * (.7 + rnd() * .6), (o.life || .7) * (.6 + rnd() * .6), -.5, 2.8, 0, 1.4); }
    },
    smoke(p, o) {
      const n = Math.round((o.n || 4) * (lowQ() ? .5 : 1)); cc.setHex(o.color != null ? o.color : 0xdddddd);
      for (let i = 0; i < n; i++) spawn(p.x + (rnd() - .5) * .3, p.y + .12, p.z + (rnd() - .5) * .3, (rnd() - .5) * .6, .5 + rnd() * .5, (rnd() - .5) * .6, cc, .4, (o.size || .6), (o.life || .9), -.1, 1.2, 0, 1.8);
    },
    sparks(p, o) {
      const n = Math.round((o.n || 12) * (lowQ() ? .6 : 1)), sp = o.speed || 5; cc.setHex(o.color != null ? o.color : 0xffb347);
      const dx = o.dir ? o.dir.x : 0, dz = o.dir ? o.dir.z : 0;
      for (let i = 0; i < n; i++) { const a = rnd() * 6.283, s = sp * (.3 + rnd()); spawn(p.x, p.y + .1, p.z, Math.cos(a) * s + dx, (o.up != null ? o.up : 2.6) * (.4 + rnd()), Math.sin(a) * s + dz, cc, 1, (o.size || .16) * (.6 + rnd() * .7), (o.life || .5) * (.5 + rnd() * .7), 14, .6, 1, 0); }
    },
    sparkle(p, o) {
      const n = Math.round((o.n || 10) * (lowQ() ? .6 : 1)); cc.setHex(o.color != null ? o.color : 0xffe066);
      for (let i = 0; i < n; i++) { const a = rnd() * 6.283, e = rnd() * 3.14 - 1.57, s = (o.speed || 2.6) * (.5 + rnd() * .6); spawn(p.x, p.y, p.z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 1, Math.sin(a) * Math.cos(e) * s, cc, 1, (o.size || .26) * (.6 + rnd() * .6), .55 + rnd() * .35, -2, 1.6, 1, -.1); }
    },
    confetti(p, o) {
      const n = Math.round((o.n || 70) * (lowQ() ? .5 : 1)), cols = [0xff4d6d, 0xffd23f, 0x3bceac, 0x4cc9f0, 0xb388ff, 0xffffff];
      for (let i = 0; i < n; i++) { cc.setHex(cols[(rnd() * cols.length) | 0]); const a = rnd() * 6.283, s = 2 + rnd() * 5; spawn(p.x + (rnd() - .5) * 2, p.y + 1.6 + rnd() * 1.4, p.z + (rnd() - .5) * 2, Math.cos(a) * s, 4 + rnd() * 5, Math.sin(a) * s, cc, 1, .2 + rnd() * .12, 2.4 + rnd() * 1.4, -7, 1.1, 2, 0); }
    },
    impact(p, o) { types.sparks(p, { n: 16, speed: 6, size: .2 }); types.dust(p, { n: 20, speed: 2.8, size: 1, color: o.color }); },
    splash(p, o) { types.dust(p, o); }
  };
  const FXO = {};
  function burst(type, p, o) { const f = types[type]; if (!f) return; attach(); f(P(p), o || FXO); }

  /* ---------- skid marks + speed lines */
  let q = 0;
  function writeQuad(i, ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz, r, g, b, a) {
    const p = i * 12, c = i * 16;
    qpos[p] = ax; qpos[p + 1] = ay; qpos[p + 2] = az; qpos[p + 3] = bx; qpos[p + 4] = by; qpos[p + 5] = bz; qpos[p + 6] = cx; qpos[p + 7] = cy; qpos[p + 8] = cz; qpos[p + 9] = dx; qpos[p + 10] = dy; qpos[p + 11] = dz;
    for (let k = 0; k < 4; k++) { qcol[c + k * 4] = r; qcol[c + k * 4 + 1] = g; qcol[c + k * 4 + 2] = b; qcol[c + k * 4 + 3] = a; }
  }
  let lastSkX = 1e9, lastSkZ = 1e9;
  function skid(x, z, h, w) {
    attach(); w = w || .07; const sx = Math.cos(h), sz = -Math.sin(h);   // right vector of heading h (forward = sin h, cos h)
    const fx = Math.sin(h) * .45, fz = Math.cos(h) * .45, y = (typeof H === 'function' ? H(x, z) : 0) + .03;
    const y2 = (typeof H === 'function' ? H(x + fx, z + fz) : 0) + .03;
    const i = skidHead; skidHead = (skidHead + 1) % NS; skidAge[i] = 0; skidCount = Math.min(NS, skidCount + 1); skidTouched = true;
    writeQuad(i, x - sx * w, y, z - sz * w, x + sx * w, y, z + sz * w, x + fx + sx * w, y2, z + fz + sz * w, x + fx - sx * w, y2, z + fz - sz * w, .06, .06, .07, .55);
  }

  /* ---------- screen shake */
  const shakeOffset = new T.Vector3(); let shAmt = 0, shT = 0, shDur = 0.001;
  function shake(a, s) {
    if (GAME.settings.cameraShake === false) return;
    a = clamp(a || 0, 0, .6); if (a > shAmt * (shT / shDur)) { shAmt = a; shDur = shT = Math.max(.05, s || .3); }
  }

  /* ---------- per-frame update (no allocation) */
  let acc = 0, grindT = 0, smokeT = 0, skT = 0, slI = 0;
  function frame(dt) {
    attach(); if (!attached) return;
    dt = Math.min(dt, .08);
    // shake
    if (shT > 0) {
      shT -= dt; const k = Math.max(0, shT / shDur), a = shAmt * k * k, t = GAME.time * 47;
      shakeOffset.set(Math.sin(t * 1.3) * a, Math.sin(t * 1.9 + 1.7) * a * .8, Math.cos(t * 1.1 + .4) * a * .5);
      if (shT <= 0) { shAmt = 0; shakeOffset.set(0, 0, 0); }
    }
    pm.uniforms.scale.value = (window.innerHeight || 400) * 0.5 / Math.tan(cam.fov * Math.PI / 360) * (rn.getPixelRatio ? rn.getPixelRatio() : 1) * .5;
    // continuous emitters
    const play = GAME.state === 'play', ground = play && !S.air && !S.crash;
    if (play && S.grind) { grindT -= dt; if (grindT <= 0) { grindT = .035; const fx = Math.sin(S.h), fz = Math.cos(S.h); types.sparks({ x: S.x - fx * .3, y: S.y + .05, z: S.z - fz * .3 }, { n: 3, speed: 2.6, up: 2.2, dir: { x: -fx * S.v * .3, z: -fz * S.v * .3 }, size: .13, life: .4 }); } }
    const hard = ground && S.brk > .45 && S.v > 8;
    if (hard) {
      smokeT -= dt; if (smokeT <= 0) { smokeT = .07; types.smoke({ x: S.x - Math.sin(S.h) * .5, y: S.y, z: S.z - Math.cos(S.h) * .5 }, { n: 2, size: .55, life: .8 }); }
      const dx = S.x - lastSkX, dz = S.z - lastSkZ; if (dx * dx + dz * dz > .2) { lastSkX = S.x; lastSkZ = S.z; skid(S.x - Math.sin(S.h) * .45, S.z - Math.cos(S.h) * .45, S.h); }
    } else if (!ground) { lastSkX = 1e9; }
    // particles
    let alive = 0;
    for (let i = 0; i < N; i++) {
      if (life[i] <= 0) continue; const p = i * 3; life[i] -= dt;
      if (life[i] <= 0) { pos[p + 1] = -9999; col[i * 4 + 3] = 0; continue; }
      alive++; const f = Math.max(0, 1 - drag[i] * dt);
      vel[p] *= f; vel[p + 2] *= f; vel[p + 1] = (vel[p + 1] - grav[i] * dt) * (kind[i] === 0 ? f : 1);
      pos[p] += vel[p] * dt; pos[p + 1] += vel[p + 1] * dt; pos[p + 2] += vel[p + 2] * dt;
      const t = life[i] / maxLife[i];
      siz[i] = sz0[i] * (grow[i] >= 0 ? 1 + grow[i] * (1 - t) : Math.max(.2, 1 + grow[i] * (1 - t) * 3));
      col[i * 4 + 3] = (kind[i] === 0 ? .55 : 1) * Math.min(1, t * 2.2) * (kind[i] === 0 ? 1 : 1);
    }
    live = alive;
    if (alive || lastAlive) { aPos.needsUpdate = aCol.needsUpdate = aSiz.needsUpdate = aKind.needsUpdate = true; }
    lastAlive = alive; points.visible = alive > 0;
    // skid fade
    if (skidCount) {
      let any = false;
      for (let i = 0; i < NS; i++) { if (skidAge[i] >= 90) continue; skidAge[i] += dt; const a = skidAge[i] > 14 ? Math.max(0, .55 * (1 - (skidAge[i] - 14) / 6)) : .55; if (skidAge[i] > 20) { skidAge[i] = 99; for (let k = 0; k < 4; k++) qcol[i * 16 + k * 4 + 3] = 0; any = true; } else if (skidAge[i] > 14) { for (let k = 0; k < 4; k++) qcol[i * 16 + k * 4 + 3] = a; any = true; } }
      if (any || skidTouched) { qC.needsUpdate = qP.needsUpdate = true; skidTouched = false; }
    }
    // speed lines: thin camera-facing streaks ahead of the rider, only above ~16 m/s
    cam.getWorldDirection(fv); const fl = Math.hypot(fv.x, fv.z) || 1, fwx = fv.x / fl, fwz = fv.z / fl, rx = fwz, rz = -fwx;
    const sl = play ? clamp((S.v - 15) / 14, 0, 1) : 0;
    for (let n = 0; n < NL; n++) {
      const i = NS + n, c = i * 16;
      if (sl <= 0.02) { if (qcol[c + 3] !== 0) { for (let k = 0; k < 4; k++) qcol[c + k * 4 + 3] = 0; slDirty = true; } continue; }
      // each streak lives in a ring around the camera axis and slides toward the camera
      const ph = (GAME.time * (1.6 + (n % 5) * .25) + n * .37) % 1, ang = n * 2.39996 + Math.floor(GAME.time * 1.6 + n * .37) * 1.7;
      const r = 1.6 + (n % 4) * .55, d = 9 - ph * 7, len = 1.7 + sl * 2.4;
      const cx = cam.position.x + fwx * d + Math.cos(ang) * r * rx, cy = cam.position.y + Math.sin(ang) * r * .6 + .2, cz = cam.position.z + fwz * d + Math.cos(ang) * r * rz;
      const wx = rx * .035, wz = rz * .035, lx = fwx * len, lz = fwz * len;
      const a = sl * .5 * Math.sin(ph * 3.1416);
      writeQuad(i, cx - wx, cy, cz - wz, cx + wx, cy, cz + wz, cx + wx + lx, cy, cz + wz + lz, cx - wx + lx, cy, cz - wz + lz, 1, 1, 1, a);
      slDirty = true;
    }
    if (slDirty) { qC.needsUpdate = qP.needsUpdate = true; slDirty = sl > .02; }
    quads.visible = skidCount > 0 || slDirty || sl > .02;
  }
  let lastAlive = 0, slDirty = false; const fv = new T.Vector3();
  GAME.hook('frame', frame, 35);

  /* ---------- events */
  const fwd = () => ({ x: Math.sin(S.h), z: Math.cos(S.h) });
  GAME.on('jump', d => { burst('dust', null, { n: 8, speed: 1.1, up: .5, size: .6 }); });
  GAME.on('land', d => {
    const imp = clamp(((d && d.impact) || 4) / 12, .15, 1), q = d && d.quality;
    burst('dust', null, { n: Math.round(8 + imp * 22), speed: 1.4 + imp * 2.2, size: .6 + imp * .7 });
    if (imp > .5) burst('sparks', null, { n: 6, speed: 3, size: .12, color: 0xffd9a0 });
    if (q === 'perfect') burst('sparkle', null, { n: 18, speed: 3.4, size: .3, color: 0x7dffb0 }); else if (q === 'clean') burst('sparkle', null, { n: 8, speed: 2.4, color: 0xbfe9ff });
    shake(.04 + imp * .1, .22 + imp * .12);
  });
  GAME.on('crash', d => { const imp = clamp(((d && d.impact) || 8) / 20, .3, 1); burst('impact', null, {}); shake(.12 + imp * .26, .45 + imp * .3); });
  GAME.on('collide', d => { burst('sparks', null, { n: 10, speed: 4 }); burst('dust', null, { n: 8, speed: 1.6 }); shake(.06 + clamp(((d && d.impact) || 7) / 16, 0, 1) * .12, .25); });
  GAME.on('takeoff', () => { burst('dust', null, { n: 5, speed: 1, up: .4, size: .5 }); });
  GAME.on('coin', d => { if (d && d.x != null) burst('sparkle', { x: d.x, y: d.y != null ? d.y : S.y + 1, z: d.z }, { n: 10 }); });
  GAME.on('race:finish', () => { burst('confetti', null, { n: 90 }); });
  GAME.on('achievement', () => { burst('confetti', null, { n: 50 }); });
  GAME.on('levelup', () => { burst('confetti', null, { n: 70 }); });
  GAME.on('grind:start', () => { burst('sparks', null, { n: 8, speed: 3 }); });
  GAME.on('respawn', () => { burst('sparkle', null, { n: 14, speed: 2, color: 0x9fe8ff }); });
  GAME.on('state', () => { if (GAME.state === 'menu') { shT = 0; shakeOffset.set(0, 0, 0); } });

  return {
    burst, skid, shake, shakeOffset, update: frame,
    stats() { return { particles: live, skids: skidCount, drawCalls: 2, attached, shake: shT > 0 }; }
  };
})();
