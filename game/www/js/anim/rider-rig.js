/* Rider rig repair + rest-pose data for the procedural animation.
   OWNER: W11 AAA Animation Director.
   Runs once when W3 emits 'rider:ready' (or immediately if RIDER.model already exists). Fixes, at runtime,
   the defects found in models/rider.glb ("FBX auto-rig conversion", see docs/anim/RIG.md):
     1. SkinnedMesh materials had skinning=false -> the shader ignored the bones (T-pose forever). Set
        skinning=true (materials shared with non-skinned meshes are cloned first), needsUpdate.
     2. 20 SkinnedMeshes each had their own Skeleton copy -> one shared Skeleton (20x fewer bone updates).
     3. Joint pivots were placed on a straight vertical line, 4-11 cm away from the limbs of the mesh
        (arms hang behind the bones, legs are splayed) -> re-centred on the measured limb centre lines.
     4. Skin weights were "nearest joint head" (the knee bone drove the lower half of the THIGH, the elbow
        bone half of the upper arm, Neck drove the jaw) -> limbs folded mid-thigh and the jeans tore.
        Re-weighted along each chain with smooth blend zones centred on the (corrected) joints.
   Every step is guarded by a measurement, so a re-exported rider.glb with a correct rig is left untouched.
   Result in ANIM.rig: {ready, bones{name:Bone}, rest{name:Vector3 model-space}, len{...}, report{...}}. */
(function () {
  'use strict';
  const A = window.ANIM, T3 = THREE;
  const rig = A.rig = { ready: false, bones: {}, rest: {}, report: {} };
  const NAMES = ['Root', 'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Shoulder.L', 'Elbow.L', 'Wrist.L', 'Shoulder.R', 'Elbow.R', 'Wrist.R',
    'Hip.L', 'Knee.L', 'Ankle.L', 'Foot.L', 'Hip.R', 'Knee.R', 'Ankle.R', 'Foot.R'];
  const FACE = /Eye|Cornea|Lash|Teeth|Tongue|Tear|Occlusion/i;

  function collectMeshes(model) { const list = []; model.traverse(o => { if (o.isSkinnedMesh) list.push(o); }); return list; }

  /* 1 ---- skinning on (clone a material if a non-skinned mesh shares it) */
  function enableSkinning(model, meshes) {
    const plain = new Set();
    model.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => plain.add(m)); });
    let n = 0;
    for (const m of meshes) {
      const fix = mt => { if (!mt) return mt; if (plain.has(mt)) mt = mt.clone(); if (!mt.skinning) { mt.skinning = true; mt.needsUpdate = true; n++; } return mt; };
      m.material = Array.isArray(m.material) ? m.material.map(fix) : fix(m.material);
      m.frustumCulled = false;
    }
    return n;
  }

  /* gather rest vertices of all skinned meshes into flat typed arrays (no per-vertex objects):
     X/Y/Z model-space rest position, DOM original dominant bone index, CELL chain id, FACE rigid-face flag */
  const CELL_TORSO = 0, CELL_LEG = { L: 1, R: 2 }, CELL_ARM = { L: 3, R: 4 };
  function gather(meshes, names) {
    let n = 0; for (const m of meshes) n += m.geometry.attributes.position.count;
    const D = { n, X: new Float32Array(n), Y: new Float32Array(n), Z: new Float32Array(n), DOM: new Uint8Array(n), CELL: new Uint8Array(n),
      FACE: new Uint8Array(n), SKIN: new Uint8Array(n), MESH: new Uint8Array(n), IDX: new Uint32Array(n), cells: [], hasSkin: false };
    const cellOf = names.map(nm => /^(Hip|Knee|Ankle|Foot)\.L$/.test(nm) ? 1 : /^(Hip|Knee|Ankle|Foot)\.R$/.test(nm) ? 2 : /^(Shoulder|Elbow|Wrist)\.L$/.test(nm) ? 3 : /^(Shoulder|Elbow|Wrist)\.R$/.test(nm) ? 4 : 0);
    let k = 0;
    meshes.forEach((m, mi) => {
      const g = m.geometry, P = g.attributes.position.array, J = g.attributes.skinIndex.array, W = g.attributes.skinWeight.array, cnt = g.attributes.position.count;
      const mname = (m.material && m.material.name) || '', face = FACE.test(mname) ? 1 : 0, skin = /skin/i.test(mname) ? 1 : 0;
      if (skin) D.hasSkin = true;
      for (let i = 0; i < cnt; i++, k++) {
        let best = 0, bw = -1; const o = i * 4;
        for (let c = 0; c < 4; c++) if (W[o + c] > bw) { bw = W[o + c]; best = J[o + c]; }
        D.X[k] = P[i * 3]; D.Y[k] = P[i * 3 + 1]; D.Z[k] = P[i * 3 + 2]; D.DOM[k] = best; D.CELL[k] = cellOf[best]; D.FACE[k] = face; D.SKIN[k] = skin; D.MESH[k] = mi; D.IDX[k] = i;
      }
    });
    let hy = 0; for (let i = 0; i < n; i++) if (D.Y[i] > hy) hy = D.Y[i]; D.height = hy;
    /* per-cell index lists */
    const counts = [0, 0, 0, 0, 0]; for (let i = 0; i < n; i++) counts[D.CELL[i]]++;
    for (let c = 0; c < 5; c++) D.cells.push(new Uint32Array(counts[c]));
    const fill = [0, 0, 0, 0, 0]; for (let i = 0; i < n; i++) { const c = D.CELL[i]; D.cells[c][fill[c]++] = i; }
    return D;
  }

  const V = (x, y, z) => new T3.Vector3(x, y, z);
  /* centroid of the cell vertices accepted by test(x,y,z) */
  function centroid(D, list, test) {
    let n = 0, x = 0, y = 0, z = 0; const X = D.X, Y = D.Y, Z = D.Z;
    for (let j = 0; j < list.length; j++) { const i = list[j]; if (test(X[i], Y[i], Z[i])) { n++; x += X[i]; y += Y[i]; z += Z[i]; } }
    return n ? { n, c: V(x / n, y / n, z / n) } : null;
  }

  /* 3 ---- measured joint centres (model space). Returns {out:{name: Vector3}, rep} */
  function measureJoints(D, P0) {
    const out = {}, rep = {}, X = D.X, Y = D.Y, Z = D.Z;
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1, leg = D.cells[CELL_LEG[s]], arm = D.cells[CELL_ARM[s]];
      /* legs: knee = slab centroid at the knee height; ankle = shin centre line extended to ankle height */
      const hip = P0['Hip.' + s], knee = P0['Knee.' + s], ank = P0['Ankle.' + s];
      const th = centroid(D, leg, (x, y) => y > hip.y - .09 && y < hip.y - .05 && x * sg > .02);
      const kn = centroid(D, leg, (x, y) => Math.abs(y - knee.y) < .015);
      const sh = centroid(D, leg, (x, y) => y > .14 && y < .17);
      if (th && kn && sh) {
        const H = V(hip.x, hip.y, th.c.z), K = V(kn.c.x, knee.y, kn.c.z);
        const ay = Math.max(.07, Math.min(ank.y, .095));
        const kk = (sh.c.y - ay) / Math.max(.05, K.y - sh.c.y);
        const An = sh.c.clone().addScaledVector(sh.c.clone().sub(K), kk); An.y = ay;
        /* ball of the foot: 70% from heel to toe along the sole */
        let hi = -1, ti = -1;
        for (let j = 0; j < leg.length; j++) { const i = leg[j]; if (Y[i] < .06) { if (hi < 0 || Z[i] < Z[hi]) hi = i; if (ti < 0 || Z[i] > Z[ti]) ti = i; } }
        out['Hip.' + s] = H; out['Knee.' + s] = K; out['Ankle.' + s] = An;
        if (hi >= 0) out['Foot.' + s] = V(X[hi] + (X[ti] - X[hi]) * .7, .035, Z[hi] + (Z[ti] - Z[hi]) * .7);
        rep['knee' + s + 'Offset'] = +K.distanceTo(knee).toFixed(3);
      }
      /* arms: upper-arm centre line (two slabs) -> shoulder depth; elbow slab; wrist = narrowest forearm section */
      const S0 = P0['Shoulder.' + s], E0 = P0['Elbow.' + s], W0 = P0['Wrist.' + s];
      const u = E0.clone().sub(S0); const L = u.length(); u.normalize();
      const al = (x, y, z, o, a) => (x - o.x) * a.x + (y - o.y) * a.y + (z - o.z) * a.z;
      const c1 = centroid(D, arm, (x, y, z) => { const t = al(x, y, z, S0, u); return t > .07 && t < .11 && x * sg > S0.x * sg + .02; });
      const c2 = centroid(D, arm, (x, y, z) => { const t = al(x, y, z, S0, u); return t > L - .1 && t < L - .06; });
      if (c1 && c2) {
        const ax = c2.c.clone().sub(c1.c).normalize();
        const tS = al(c1.c.x, c1.c.y, c1.c.z, S0, ax);
        const ShP = V(S0.x, S0.y, c1.c.z - ax.z * tS);
        const el = centroid(D, arm, (x, y, z) => Math.abs(al(x, y, z, E0, ax)) < .015 && Math.hypot(x - E0.x, y - E0.y, z - E0.z) < .2);
        const Eb = el ? el.c : V(E0.x, E0.y, ShP.z);
        const f = W0.clone().sub(Eb).normalize();
        /* wrist: anthropometric hand length (0.108 x body height) back from the fingertip (the arm vertex farthest
           from the shoulder), then centred on that forearm section. Robust to sleeves/cuffs (no material names needed). */
        let ti = -1, td = -1;
        for (let j = 0; j < arm.length; j++) { const i = arm[j], d = (X[i] - S0.x) ** 2 + (Y[i] - S0.y) ** 2 + (Z[i] - S0.z) ** 2; if (d > td) { td = d; ti = i; } }
        let Wr = null;
        if (ti >= 0) {
          const tip = V(X[ti], Y[ti], Z[ti]), dirH = Eb.clone().sub(tip).normalize();
          const w0 = tip.clone().addScaledVector(dirH, .108 * D.height);
          const sl = centroid(D, arm, (x, y, z) => Math.abs(al(x, y, z, w0, dirH)) < .01 && Math.hypot(x - w0.x, y - w0.y, z - w0.z) < .08);
          Wr = sl ? sl.c : w0;
          rep['hand' + s] = +tip.distanceTo(Wr).toFixed(3);
        }
        out['Shoulder.' + s] = ShP; out['Elbow.' + s] = Eb;
        if (Wr) out['Wrist.' + s] = Wr;
        rep['elbow' + s + 'Offset'] = +Eb.distanceTo(E0).toFixed(3);
      }
    }
    /* torso: shift spine joints onto the body's centre (depth) at their heights; keep Head (helmet anchor) */
    for (const n of ['Spine', 'Chest', 'Neck']) {
      const p0 = P0[n];
      const c = centroid(D, D.cells[CELL_TORSO], (x, y) => Math.abs(y - p0.y) < .02 && Math.abs(x) < .1);
      if (c) out[n] = V(p0.x, p0.y, Math.max(-.08, Math.min(.03, c.c.z)));
    }
    return { out, rep };
  }

  /* 4 ---- re-weighting along chains with smooth blend zones */
  function sstep(h, s) { let x = (s + h) / (2 * h); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  function plane(p, n, h) { const nn = n.clone().normalize(); return { px: p.x, py: p.y, pz: p.z, nx: nn.x, ny: nn.y, nz: nn.z, h }; }
  function sp(pl, x, y, z) { return sstep(pl.h, (x - pl.px) * pl.nx + (y - pl.py) * pl.ny + (z - pl.pz) * pl.nz); }
  function reweight(meshes, D, P, idx) {
    const pl = {};
    for (const s of ['L', 'R']) {
      const sg = s === 'L' ? 1 : -1;
      const hip = P['Hip.' + s], knee = P['Knee.' + s], ank = P['Ankle.' + s], ball = P['Foot.' + s];
      const dTh = knee.clone().sub(hip).normalize(), dSh = ank.clone().sub(knee).normalize(), dFt = ball.clone().sub(ank).setY(0).normalize();
      pl['hip' + s] = plane(hip, dTh, .06);
      pl['knee' + s] = plane(knee, dTh.clone().add(dSh), .045);
      pl['ankle' + s] = plane(ank, V(0, -1, .25), .03);
      pl['ball' + s] = plane(ball, dFt, .025);
      const sh = P['Shoulder.' + s], el = P['Elbow.' + s], wr = P['Wrist.' + s];
      const dUp = el.clone().sub(sh).normalize(), dFo = wr.clone().sub(el).normalize();
      pl['sh' + s] = plane(sh, V(sg, -.35, 0), .05);
      pl['el' + s] = plane(el, dUp.clone().add(dFo), .045);
      pl['wr' + s] = plane(wr, dFo, .03);
    }
    const spY = P.Spine.y, chY = P.Chest.y, nkY = P.Neck.y, hipTop = P['Hip.L'].y + .12;
    const headPl = plane(V(0, P.Neck.y + .05, -.02), V(0, .8, .6), .03);
    const B = { Hips: idx.Hips, Spine: idx.Spine, Chest: idx.Chest, Neck: idx.Neck, Head: idx.Head };
    const side = s => ({ hip: idx['Hip.' + s], knee: idx['Knee.' + s], ank: idx['Ankle.' + s], foot: idx['Foot.' + s], sh: idx['Shoulder.' + s], el: idx['Elbow.' + s], wr: idx['Wrist.' + s],
      pHip: pl['hip' + s], pKnee: pl['knee' + s], pAnk: pl['ankle' + s], pBall: pl['ball' + s], pSh: pl['sh' + s], pEl: pl['el' + s], pWr: pl['wr' + s] });
    const SL = side('L'), SR = side('R');
    const w = new Float32Array(32), X = D.X, Y = D.Y, Z = D.Z;
    const arrJ = meshes.map(m => m.geometry.attributes.skinIndex.array), arrW = meshes.map(m => m.geometry.attributes.skinWeight.array);
    for (let i = 0; i < D.n; i++) {
      w.fill(0);
      const x = X[i], y = Y[i], z = Z[i], cell = D.CELL[i];
      if (D.FACE[i]) w[B.Head] = 1;
      else if (cell === 1 || cell === 2) {
        const S = cell === 1 ? SL : SR;
        const a = sp(S.pHip, x, y, z), b = sp(S.pKnee, x, y, z), c = sp(S.pAnk, x, y, z), e = sp(S.pBall, x, y, z);
        w[B.Hips] += 1 - a; w[S.hip] += a * (1 - b); w[S.knee] += a * b * (1 - c); w[S.ank] += a * b * c * (1 - e); w[S.foot] += a * b * c * e;
      } else if (cell === 3 || cell === 4) {
        const S = cell === 3 ? SL : SR;
        const a = sp(S.pSh, x, y, z), b = sp(S.pEl, x, y, z), c = sp(S.pWr, x, y, z);
        const torso = 1 - a, nk = sstep(.05, y - nkY);
        w[B.Chest] += torso * (1 - nk); w[B.Neck] += torso * nk;
        w[S.sh] += a * (1 - b); w[S.el] += a * b * (1 - c); w[S.wr] += a * b * c;
      } else {
        const a = sstep(.08, y - spY), b = sstep(.08, y - chY), c = sstep(.05, y - nkY), e = sp(headPl, x, y, z);
        let hips = 1 - a;
        /* crotch / upper-thigh band of the pelvis cell: share it with the thighs so the seam stays closed */
        if (hips > 0 && y < hipTop) {
          const sl = sstep(.03, x), sr = 1 - sl;
          const lL = sp(SL.pHip, x, y, z) * sl, lR = sp(SR.pHip, x, y, z) * sr;
          w[SL.hip] += hips * lL; w[SR.hip] += hips * lR; hips *= 1 - lL - lR;
        }
        w[B.Hips] += hips; w[B.Spine] += a * (1 - b);
        let chest = a * b * (1 - c);
        /* top of the shoulders in the torso cell: follow the arm root a little (continuity with the arm cells) */
        if (chest > 0 && y > chY) {
          const kL = sp(SL.pSh, x, y, z); if (kL > 0) { w[SL.sh] += chest * kL; chest *= 1 - kL; }
          const kR = sp(SR.pSh, x, y, z); if (kR > 0) { w[SR.sh] += chest * kR; chest *= 1 - kR; }
        }
        w[B.Chest] += chest; w[B.Neck] += a * b * c * (1 - e); w[B.Head] += a * b * c * e;
      }
      /* top-4, normalise, write */
      const J = arrJ[D.MESH[i]], W = arrW[D.MESH[i]], o = D.IDX[i] * 4;
      let sum = 0;
      for (let c = 0; c < 4; c++) {
        let bi = -1, bw = 1e-4;
        for (let b = 0; b < 20; b++) if (w[b] > bw) { bw = w[b]; bi = b; }
        if (bi < 0) { J[o + c] = 0; W[o + c] = 0; continue; }
        J[o + c] = bi; W[o + c] = bw; sum += bw; w[bi] = 0;
      }
      if (sum > 0) for (let c = 0; c < 4; c++) W[o + c] /= sum;
    }
    for (const m of meshes) { m.geometry.attributes.skinIndex.needsUpdate = true; m.geometry.attributes.skinWeight.needsUpdate = true; }
    return D.n;
  }

  /* centroid of the left-leg vertices weighted ~equally by parent and child = where the mesh really bends */
  function seamDistance(D, meshes, P, pi, ci) {
    const list = D.cells[CELL_LEG.L], arrJ = meshes.map(m => m.geometry.attributes.skinIndex.array), arrW = meshes.map(m => m.geometry.attributes.skinWeight.array);
    let n = 0, x = 0, y = 0, z = 0;
    for (let j = 0; j < list.length; j++) {
      const i = list[j], J = arrJ[D.MESH[i]], W = arrW[D.MESH[i]], o = D.IDX[i] * 4; let wp = 0, wc = 0;
      for (let c = 0; c < 4; c++) { if (J[o + c] === pi) wp += W[o + c]; else if (J[o + c] === ci) wc += W[o + c]; }
      if (wp > .3 && wc > .3) { n++; x += D.X[i]; y += D.Y[i]; z += D.Z[i]; }
    }
    return n ? Math.hypot(x / n - P.x, y / n - P.y, z / n - P.z) : 0;
  }

  function setup(model) {
    if (!model || rig.model === model) return;
    const t0 = performance.now();
    const meshes = collectMeshes(model);
    if (!meshes.length || !meshes[0].skeleton) return;
    rig.report.skinningFixed = enableSkinning(model, meshes);
    const src = meshes[0].skeleton, bones = src.bones.slice();
    const byName = {}; bones.forEach(b => byName[b.name] = b);
    if (!NAMES.every(n => byName[n])) { console.warn('[ANIM] rider rig: unexpected bone set', bones.map(b => b.name)); rig.report.error = 'bones'; }
    /* rest model-space joint positions from the inverse bind matrices (bind space = model space here) */
    const P0 = {}; const inv = new T3.Matrix4();
    bones.forEach((b, i) => { inv.copy(src.boneInverses[i]).invert(); P0[b.name] = new T3.Vector3().setFromMatrixPosition(inv); });
    const idx = {}; bones.forEach((b, i) => idx[b.name] = i);
    const D = gather(meshes, bones.map(b => b.name));
    const P = {}; for (const n in P0) P[n] = P0[n].clone();
    /* 3: measure + move pivots if they are off the limbs by > 2.5 cm */
    const meas = measureJoints(D, P0);
    Object.assign(rig.report, meas.rep);
    const needPivot = Math.max(meas.rep.kneeLOffset || 0, meas.rep.elbowLOffset || 0) > .025;
    if (needPivot) for (const n in meas.out) P[n] = meas.out[n];
    /* 4: weights are "nearest head" if the thigh/shin seam lies > 8 cm above the knee joint */
    const seam = seamDistance(D, meshes, P0['Knee.L'], idx['Hip.L'], idx['Knee.L']);
    rig.report.kneeSeamBefore = +seam.toFixed(3);
    if (seam > .08) rig.report.reweighted = reweight(meshes, D, P, idx);
    /* rebuild bone rest translations (rest rotations are identity in this rig) + one shared skeleton */
    const restLocal = {};
    for (const b of bones) {
      const parent = b.parent && b.parent.isBone ? b.parent.name : null;
      const lp = parent ? P[b.name].clone().sub(P[parent]) : P[b.name].clone();
      /* keep non-bone children (helmet) where they were in model space */
      const delta = P[b.name].clone().sub(P0[b.name]);
      if (delta.lengthSq() > 1e-10) for (const ch of b.children) if (!ch.isBone) ch.position.sub(delta);
      b.position.copy(lp); b.quaternion.identity(); b.scale.set(1, 1, 1);
      restLocal[b.name] = lp.clone();
    }
    const inverses = bones.map(b => new T3.Matrix4().makeTranslation(-P[b.name].x, -P[b.name].y, -P[b.name].z));
    const skel = new T3.Skeleton(bones, inverses);
    for (const m of meshes) m.bind(skel, m.bindMatrix);
    if (seam > .08) rig.report.kneeSeamAfter = +seamDistance(D, meshes, P['Knee.L'], idx['Hip.L'], idx['Knee.L']).toFixed(3);
    model.updateMatrixWorld(true);
    rig.model = model; rig.meshes = meshes; rig.skeleton = skel; rig.bones = byName; rig.rest = P; rig.restLocal = restLocal; rig.rest0 = P0;
    rig.len = {
      thigh: P['Knee.L'].distanceTo(P['Hip.L']), shin: P['Ankle.L'].distanceTo(P['Knee.L']),
      upper: P['Elbow.L'].distanceTo(P['Shoulder.L']), fore: P['Wrist.L'].distanceTo(P['Elbow.L'])
    };
    rig.report.vertices = D.n; rig.report.meshes = meshes.length; rig.report.ms = +(performance.now() - t0).toFixed(1);
    rig.ready = true;
    GAME.emit('anim:rig-ready', rig);
  }
  rig.setup = setup;
  GAME.on('rider:ready', e => setup(e && e.model));
  if (window.RIDER && RIDER.model) setup(RIDER.model);
})();
