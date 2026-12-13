/* Scooter animation + rig placement: rig follows physics, wheel spin from the real wheel radius, handlebar
   steering about the real (raked) steering axis, suspension (spring-damper: landings, bumps, brake dive,
   throttle squat), road vibration, lean about the tyre contact line, trick part motion (barspin/tailwhip).
   OWNER: W11 AAA Animation Director.
   Rules: piv = physics truth (position/heading/pitch/lean from S). Extra visual motion goes on the scooter
   model's parts — never write S.
   Parts: W3's contract (root.userData.parts = {deck, steer, bar, wheelF, wheelR, ...}, userData.anchors =
   {gripL, gripR, footF, footR}, userData.wheelRadius) is used when present. Until then the parts are DERIVED
   from the GLB scooter once at load: meshes are grouped by their bounding boxes into body / steer / front
   wheel / rear wheel pivots (the single mesh that holds both tyres is split in two), and anchor markers are
   placed on the grips and the deck top (found by ray casts).
   Exposes ANIM.scooter = {ready, model, derived, wheelRadius, steer, comp, anchorsB{gripL,gripR,footF,footR}
   (B-space Vector3, updated every frame), deckY(z), barSpin, tailWhip, kick(dv)}. */
(function () {
  'use strict';
  const A = window.ANIM, T3 = THREE;
  const SC = A.scooter = {
    ready: false, model: null, derived: false, wheelRadius: .135, steer: 0, comp: 0, pitch: 0, roll: 0,
    barSpin: 0, tailWhip: 0, extraPitch: 0, extraRoll: 0, extraYaw: 0, lift: 0,
    anchorsB: { gripL: new T3.Vector3(.25, 1.2, .4), gripR: new T3.Vector3(-.25, 1.2, .4), footF: new T3.Vector3(0, .25, .1), footR: new T3.Vector3(0, .25, -.3) },
    barB: new T3.Vector3(0, 1.2, .4), axisB: new T3.Vector3(0, 1, 0), deck: { y: .25, zMin: -.5, zMax: .3, slope: 0 }
  };
  const sComp = new A.Spring(0, 2.6, .38);     // suspension travel (m, + = compressed), bouncy
  const sPitch = new A.Spring(0, 2.2, .55);    // body pitch from dive/squat (rad)
  const sSteer = new A.Spring(0, 4.5, .85);    // handlebar angle (rad)
  let wheelF = 0, wheelR = 0, vPrev = 0, accS = 0, time = 0, lastAir = 0, lastGp = 0;
  const v1 = new T3.Vector3(), v2 = new T3.Vector3(), q1 = new T3.Quaternion(), q2 = new T3.Quaternion(), m1 = new T3.Matrix4(), mB = new T3.Matrix4();
  let P = null;   // active parts {body, steer, wheelF, wheelR, axisF, axisR, steerAxis (parent-local), anchors{}, rest quats}

  /* ---------- derive pivots from an un-rigged GLB scooter ---------- */
  function boxB(mesh, model) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    m1.copy(model.matrix);
    const chain = []; let o = mesh; while (o && o !== model) { chain.push(o); o = o.parent; }
    for (let i = chain.length - 1; i >= 0; i--) { chain[i].updateMatrix(); m1.multiply(chain[i].matrix); }
    return mesh.geometry.boundingBox.clone().applyMatrix4(m1);
  }
  function splitByZ(mesh, model, zCut) {
    /* split a mesh that contains both tyres into front/rear meshes (by triangle centroid along B forward) */
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
    mesh.updateWorldMatrix(true, false); B.updateMatrixWorld(true);
    const M = new T3.Matrix4().copy(B.matrixWorld).invert().multiply(mesh.matrixWorld);   // mesh-local -> B space (full parent chain)
    const tri = idx ? idx.count / 3 : pos.count / 3, front = [], rear = [];
    const a = new T3.Vector3();
    for (let t = 0; t < tri; t++) {
      let z = 0;
      for (let c = 0; c < 3; c++) { const vi = idx ? idx.getX(t * 3 + c) : t * 3 + c; a.fromBufferAttribute(pos, vi).applyMatrix4(M); z += a.z; }
      (z / 3 > zCut ? front : rear).push(t);
    }
    const make = list => {
      const ng = new T3.BufferGeometry();
      for (const name in g.attributes) ng.setAttribute(name, g.attributes[name]);
      const arr = new (idx && idx.count > 65535 || pos.count > 65535 ? Uint32Array : Uint16Array)(list.length * 3);
      list.forEach((t, i) => { for (let c = 0; c < 3; c++) arr[i * 3 + c] = idx ? idx.getX(t * 3 + c) : t * 3 + c; });
      ng.setIndex(new T3.BufferAttribute(arr, 1)); ng.computeBoundingBox(); ng.computeBoundingSphere();
      const m = new T3.Mesh(ng, mesh.material); m.name = mesh.name + (list === front ? '_F' : '_R');
      m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale);
      m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.userData.w11Split = true;
      mesh.parent.add(m); return m;
    };
    const f = make(front), r = make(rear);
    mesh.visible = false; mesh.userData.w11Replaced = true;
    return [f, r];
  }
  function pivotAt(parent, pointB, model, name) {
    const g = new T3.Group(); g.name = name; g.userData.w11 = true;
    parent.add(g);
    /* position in parent-local coordinates from a B-space point */
    parent.updateMatrixWorld(true);
    const inv = new T3.Matrix4().copy(parent.matrixWorld).invert();
    g.position.copy(pointB).applyMatrix4(B.matrixWorld).applyMatrix4(inv);
    return g;
  }
  function derive(model) {
    model.updateMatrix(); B.updateMatrixWorld(true);
    const meshes = []; model.traverse(o => { if (o.isMesh && o.visible && !o.userData.w11Replaced) meshes.push(o); });
    const all = new T3.Box3(); const info = meshes.map(m => { const b = boxB(m, model); all.union(b); return { m, b, c: b.getCenter(new T3.Vector3()), s: b.getSize(new T3.Vector3()) }; });
    const L = all.max.z - all.min.z, Hs = all.max.y - all.min.y, midZ = (all.max.z + all.min.z) / 2;
    /* tyres: meshes touching the ground */
    let tyres = info.filter(i => i.b.min.y < all.min.y + .02 && i.s.y < Hs * .4);
    let front = [], rear = [];
    for (const t of tyres) {
      if (t.s.z > L * .6) { const [f, r] = splitByZ(t.m, model, midZ); front.push(f); rear.push(r); }
      else (t.c.z > midZ ? front : rear).push(t.m);
    }
    const tb = list => { const b = new T3.Box3(); list.forEach(m => b.union(boxB(m, model))); return b; };
    const fb = tb(front), rb = tb(rear);
    const R = Math.max(.05, ((fb.max.y - fb.min.y) + (rb.max.y - rb.min.y)) / 4);
    const axF = new T3.Vector3(0, fb.min.y + R, fb.max.z - R), axR = new T3.Vector3(0, rb.min.y + R, rb.min.z + R);
    /* bars: widest mesh in the top quarter; deck: longest flat mesh low down */
    const top = info.filter(i => i.c.y > all.min.y + Hs * .75).sort((a, b) => b.s.x - a.s.x)[0];
    const barC = top ? top.c.clone() : new T3.Vector3(0, all.max.y - .03, axF.z - .3), barHalf = top ? top.s.x / 2 : .25;
    const deckI = info.filter(i => i.c.y < Hs * .3 && i.b.min.y > all.min.y + .02).sort((a, b) => b.s.z - a.s.z)[0];
    const deckFront = deckI ? deckI.b.max.z : midZ + .2;
    /* steering axis: from the bar centre to the front axle (rake of the stem) */
    const axisDir = barC.clone().sub(axF).normalize();
    const used = new Set([...front, ...rear]);
    const wheelPart = (i, ax) => i.c.distanceTo(ax) < R * .4 && i.s.y < R * 2.3;
    const groups = { body: [], steer: [], wf: [...front], wr: [...rear] };
    for (const i of info) {
      if (used.has(i.m) || i.m.userData.w11Replaced) continue;
      if (wheelPart(i, axF)) groups.wf.push(i.m);
      else if (wheelPart(i, axR)) groups.wr.push(i.m);
      else if (i.c.z > deckFront - .02 || i.c.y > all.min.y + Hs * .4) groups.steer.push(i.m);
      else groups.body.push(i.m);
    }
    /* build hierarchy (attach keeps world transforms) */
    const body = pivotAt(model, axR.clone().setY(all.min.y), model, 'w11_body');
    for (const m of groups.body) body.attach(m);
    const wr = pivotAt(body, axR, model, 'w11_wheelR'); for (const m of groups.wr) wr.attach(m);
    const steerPt = axF.clone().addScaledVector(axisDir, (barC.y - axF.y) * .45 / Math.max(.2, axisDir.y));
    const steer = pivotAt(body, steerPt, model, 'w11_steer'); for (const m of groups.steer) steer.attach(m);
    const wf = pivotAt(steer, axF, model, 'w11_wheelF'); for (const m of groups.wf) wf.attach(m);
    /* anchors (markers) */
    const anchors = {
      gripL: pivotAt(steer, new T3.Vector3(barC.x + barHalf - .055, barC.y, barC.z), model, 'w11_gripL'),
      gripR: pivotAt(steer, new T3.Vector3(barC.x - barHalf + .055, barC.y, barC.z), model, 'w11_gripR'),
      footF: null, footR: null
    };
    /* deck top profile by ray casts straight down onto the body meshes */
    const rc = new T3.Raycaster(); B.updateMatrixWorld(true);
    const deckMeshes = groups.body.filter(m => m.isMesh);
    const deckY = z => {
      const o = new T3.Vector3(0, all.max.y + 1, z).applyMatrix4(B.matrixWorld), d = new T3.Vector3(0, -1, 0).transformDirection(B.matrixWorld);
      rc.set(o, d); const h = rc.intersectObjects(deckMeshes, false)[0];
      return h ? h.point.clone().applyMatrix4(new T3.Matrix4().copy(B.matrixWorld).invert()).y : null;
    };
    const zMin = deckI ? deckI.b.min.z : midZ - .3, zMax = deckFront;
    const samples = []; for (let k = 0; k <= 8; k++) { const z = zMin + (zMax - zMin) * k / 8, y = deckY(z); if (y != null) samples.push([z, y]); }
    const deckTop = samples.length ? samples.reduce((s, p) => s + p[1], 0) / samples.length : (deckI ? deckI.b.max.y : .25);
    const zF = zMin + (zMax - zMin) * .72, zR = zMin + (zMax - zMin) * .26;
    const yAt = z => { let best = null; for (const p of samples) if (!best || Math.abs(p[0] - z) < Math.abs(best[0] - z)) best = p; return best ? best[1] : deckTop; };
    anchors.footF = pivotAt(body, new T3.Vector3(0, yAt(zF), zF), model, 'w11_footF');
    anchors.footR = pivotAt(body, new T3.Vector3(0, yAt(zR), zR), model, 'w11_footR');
    const invQ = model.quaternion.clone().invert();
    return {
      derived: true, body, steer, wheelF: wf, wheelR: wr, anchors,
      axisLocal: axisDir.clone().applyQuaternion(invQ), axleLocal: new T3.Vector3(1, 0, 0).applyQuaternion(invQ),
      radius: R, barC, barHalf, axisB: axisDir, deck: { y: deckTop, zMin, zMax, samples }, wheelbase: axF.z - axR.z,
      counts: { body: groups.body.length, steer: groups.steer.length, wheelF: groups.wf.length, wheelR: groups.wr.length },
      bodyRest: body.position.clone(), wfRest: wf.position.clone(), wrRest: wr.position.clone()
    };
  }

  /* ---------- W3 contract parts (preferred when present) ---------- */
  function fromContract(model) {
    const p = model.userData.parts, an = model.userData.anchors;
    if (!p || !an || !p.steer || !p.wheelF || !p.wheelR) return null;
    model.updateMatrixWorld(true);
    /* steer axis: steer pivot's local Y in its parent frame (W3: "steer pivots on the stem axis") */
    return {
      derived: false, body: p.deck || null, steer: p.steer, bar: p.bar, wheelF: p.wheelF, wheelR: p.wheelR, anchors: an,
      axisLocal: new T3.Vector3(0, 1, 0), axleLocal: new T3.Vector3(1, 0, 0), radius: model.userData.wheelRadius || .135,
      steerRest: p.steer.quaternion.clone(), wfRest: p.wheelF.quaternion.clone(), wrRest: p.wheelR.quaternion.clone(),
      bodyRest: p.deck ? p.deck.position.clone() : null, deck: null
    };
  }

  function setup(model) {
    if (!model || model === SC.model) return;
    let parts = null;
    try { parts = fromContract(model) || (model.userData.w11Parts || (model.userData.w11Parts = derive(model))); }
    catch (e) { console.warn('[ANIM] scooter rig derivation failed', e); parts = null; }
    SC.model = model; P = parts; SC.parts = parts; SC.ready = !!parts;
    if (!parts) return;
    SC.derived = parts.derived; SC.wheelRadius = parts.radius; SC.counts = parts.counts;
    if (!parts.steerRest) parts.steerRest = parts.steer.quaternion.clone();
    parts.steerPosRest = parts.steer.position.clone();
    parts.wfQ = parts.wheelF.quaternion.clone(); parts.wrQ = parts.wheelR.quaternion.clone();
    /* B-space "down" in the model's local frame (the GLB is rotated inside B) + wheelbase */
    parts.downLocal = new T3.Vector3(0, -1, 0).applyQuaternion(model.quaternion.clone().invert());
    if (parts.deck) SC.deck = parts.deck;
    GAME.emit('anim:scooter-ready', SC);
  }
  SC.setup = setup;
  GAME.on('scooter:ready', e => setup(e && e.model));

  /* ---------- events: landing impact, collisions -> suspension kicks ---------- */
  let impactQueued = 0;
  GAME.on('land', e => { const imp = Math.max(0, +(e && e.impact) || 0); impactQueued = Math.max(impactQueued, imp); });
  GAME.on('collide', e => { sComp.kick(Math.min(.6, (+(e && e.impact) || 0) * .04)); });
  SC.kick = dv => sComp.kick(dv);

  /* ---------- per-frame ---------- */
  const invB = new T3.Matrix4();
  function anchorB(obj, out) { return out.setFromMatrixPosition(obj.matrixWorld).applyMatrix4(invB); }
  function frame(dt) {
    if (typeof S === 'undefined') return;
    time += dt;
    /* the GLB may have been swapped (equip / W3 rebuild) */
    const cur = (window.SCOOTERS && SCOOTERS.current) || (typeof importedScooter !== 'undefined' ? importedScooter : null);
    if (cur && cur !== SC.model && cur.isObject3D && cur !== (typeof SB !== 'undefined' ? SB : null)) setup(cur);

    /* rig placement from physics: lean (and crash roll) pivot about the tyre contact line, not the rig centre */
    const pitch = S.air ? S.pit : S.gp - S.wh, roll = S.lean + S.cz;
    piv.rotation.set(pitch, S.h + S.spin, roll);
    piv.quaternion.setFromEuler(piv.rotation);
    v1.set(0, .7, 0).applyQuaternion(piv.quaternion);
    piv.position.set(S.x + v1.x, S.y + v1.y, S.z + v1.z);
    st.visible = !!S.crash; st.rotation.y += 6 * dt;

    /* longitudinal acceleration estimate (S.acc/S.brk from W1 when present) */
    const v = S.v || 0, rawAcc = dt > 0 ? (v - vPrev) / dt : 0; vPrev = v;
    accS = A.damp(accS, A.clamp(rawAcc, -20, 12), 6, dt);
    const brake = S.brk != null ? +S.brk : (k.b && !S.air ? 1 : 0), thr = S.acc != null ? +S.acc : ((k.t || k.w) ? 1 : 0);
    SC.acc = accS;

    /* suspension: static sag + dive/squat + bumps (ground pitch change) + landing impact kick */
    if (!S.air && lastAir && impactQueued <= 0) impactQueued = Math.max(0, -(S.pvy || 0));
    if (impactQueued > 0) { sComp.kick(Math.min(1.6, .08 + impactQueued * .085)); sPitch.kick(-.4 * Math.min(1, impactQueued / 8)); impactQueued = 0; }
    lastAir = S.air ? 1 : 0;
    const dGp = S.gp - lastGp; lastGp = S.gp;
    if (!S.air && Math.abs(dGp) > .002 && v > 1) sComp.kick(Math.min(.25, Math.abs(dGp) * v * .25));
    const susp = S.susp != null ? +S.susp : 0;   // W1 may provide a physical value
    const vib = S.air || S.crash ? 0 : (Math.sin(time * 37.1) * .6 + Math.sin(time * 23.3 + 1.7) * .4) * .0028 * Math.min(1, v / 8);
    const compT = S.air ? -.012 : .008 + brake * .012 * Math.min(1, v / 4) + Math.max(0, -accS) * .0012 + susp * .05;
    SC.comp = sComp.step(compT, dt) + vib;
    if (SC.comp > .055) { SC.comp = .055; sComp.v = Math.min(0, sComp.v); }
    const pitchT = S.air ? 0 : (brake * .018 * Math.min(1, v / 4) - thr * .006 * (1 - Math.min(1, v / 20)));
    SC.pitch = sPitch.step(pitchT, dt);

    /* steering: bars turn about the raked stem axis; full lock at walking pace, small angles at speed */
    const sv = A.clamp(v / 14, 0, 1), maxSteer = .62 - .48 * Math.sqrt(sv);
    const wob = S.wob != null ? +S.wob : 0;
    const steerT = S.crash ? SC.steer * .98 : -(S.st || 0) * maxSteer + Math.sin(time * 6.3) * .006 * sv + wob * .15;
    SC.steer = sSteer.step(S.air ? steerT * .3 : steerT, dt);

    /* wheels: spin from the real radius (air: free spin decays, brake locks the rear) */
    const R = SC.wheelRadius || .135;
    const spinV = S.air ? Math.max(0, v * .97) : v;
    wheelF += spinV * dt / R; wheelR += (brake && v > 1 && !S.air ? spinV * .35 : spinV) * dt / R;
    wheelF %= Math.PI * 2; wheelR %= Math.PI * 2;

    if (P) {
      if (P.derived) {
        /* body: suspension travel + pitch about the rear contact point; the wheels stay on the ground */
        const dn = P.downLocal, bp = SC.pitch + (SC.extraPitch || 0);
        P.body.position.copy(P.bodyRest).addScaledVector(dn, SC.comp);
        P.body.quaternion.setFromAxisAngle(P.axleLocal, bp);
        P.wheelR.position.copy(P.wrRest).addScaledVector(dn, -SC.comp);
        P.wheelF.position.copy(P.wfRest).addScaledVector(dn, -(SC.comp + Math.sin(bp) * (P.wheelbase || 1)));
        /* tailwhip: the deck (with the rear wheel) swings about the STEM axis (through the steer pivot), the bars and the
           front wheel stay put: rotate the body about that axis line, then counter-rotate the steer group below */
        if (SC.tailWhip) {
          q2.setFromAxisAngle(P.axisLocal, SC.tailWhip); P.body.quaternion.premultiply(q2);
          v2.copy(P.steerPosRest).add(P.bodyRest);               // stem pivot, model-local, at rest
          v1.copy(P.body.position).sub(v2).applyQuaternion(q2).add(v2); P.body.position.copy(v1);
        }
      }
      /* steer group: bar angle + barspin about the steering axis; counter-rotate a tailwhip */
      q1.setFromAxisAngle(P.axisLocal, SC.steer + SC.barSpin - (P.derived ? SC.tailWhip : 0));
      P.steer.quaternion.copy(P.steerRest).multiply(q1);
      q1.setFromAxisAngle(P.axleLocal, wheelF); P.wheelF.quaternion.copy(P.wfQ).multiply(q1);
      q1.setFromAxisAngle(P.axleLocal, wheelR); P.wheelR.quaternion.copy(P.wrQ).multiply(q1);
      /* anchors in B space for the rider IK */
      piv.updateMatrixWorld(true);
      invB.copy(B.matrixWorld).invert();
      const an = P.anchors, o = SC.anchorsB;
      if (an.gripL) anchorB(an.gripL, o.gripL); if (an.gripR) anchorB(an.gripR, o.gripR);
      if (an.footF) anchorB(an.footF, o.footF); if (an.footR) anchorB(an.footR, o.footR);
    } else {
      /* built-in fallback scooter (SB): wheels only */
      if (typeof fw !== 'undefined') { fw.rotation.x = wheelF; rw.rotation.x = wheelR; }
      piv.updateMatrixWorld(true);
    }
  }
  GAME.hook('frame', A.timed('scooter', frame), 10);
})();
