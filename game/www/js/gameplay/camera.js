/* Chase camera + touch-drag orbit + geometry-aware camera collision.
   OWNER: W4 Graphics & Rendering Developer.  (v2.9 chase camera rebuilt for 3.0)
   Globals kept: cameraYaw, cameraPitch (orbit offsets from the touch drag; teleport/respawn reset them).
   API: window.CAMERA = {
     cfg                      tunables (distances, pitch, FOV, look-ahead, recenter delay ...)
     raycast(ox,oy,oz, dx,dy,dz, far) -> distance to the first static-world triangle (Infinity = clear)
     visible(full)            {ndc:[x,y], inFrame, occluded, dist} for the rider (full=true: exact scene raycast, QA)
     rebuild()                re-index the static world (also runs on world:park-ready / world:city-ready / world:changed)
     index                    {ready, meshes, tris, refs, ms}
     snap()                   jump to the ideal position (teleport/respawn do this through the 'respawn' event) }
   Rig: the camera orbits a pivot on the rider (spring-smoothed height) with its own smoothed yaw, pitch, distance
   and FOV, so speed never adds lag-distance (v2.9 lerped the position: at 25 m/s it trailed 5 m extra).
   Collision: every static world mesh (city, park, big props) is indexed once into an XZ grid of triangle refs;
   each frame a few rays (centre + 4 "thickness" rays + a ceiling probe) keep the camera out of walls, below
   awnings/decks and the rider in view. Pull-in is instant (no see-through), ease-out is smooth (no popping).
   World modules: set mesh.userData.camCollide = false on anything the camera may pass through (moving objects,
   foliage, ground planes), = true to force indexing of a small mesh; emit 'world:changed' after big edits.
   Frame hook order 40 (after rider anim 10 / scooter rig 20, before hud 70). */
let cameraYaw = 0, cameraPitch = 0, cameraDrag = null;
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrap = a => a - TAU * Math.floor((a + Math.PI) / TAU);   // -> [-PI, PI)
  /* critically damped spring (Game Programming Gems 4 / Unity SmoothDamp): stable for any dt */
  function damp(cur, target, vel, key, time, dt) {
    const om = 2 / Math.max(1e-4, time), x = om * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);
    const ch = cur - target, tmp = (vel[key] + om * ch) * dt;
    vel[key] = (vel[key] - om * tmp) * e; return target + (ch + tmp) * e;
  }

  const cfg = {
    height: .9,                   // orbit pivot above the deck (hips). camera height = height + dist*sin(pitch) ~ 1.7 m
    park: { dist: 3.5, distFast: 3.9, pitch: .23, pitchFast: .2 },    // reference style: 3.2-3.8 m behind, ~1.7 m up
    city: { dist: 3.3, distFast: 3.7, pitch: .22, pitchFast: .19 },
    speedRef: 25,                 // m/s where the "fast" values are reached
    vfov: 62, vfovFast: 8, vfovBoost: 3, whipFov: 4,   // vertical FOV 62 deg (+8 at top speed); portrait screens widen it
    slopeGain: .62, slopeMin: -.35, slopeMax: 1.25, slopeProbe: 1.3, // camera pitch follows the ground slope under the rider
    lookAhead: 1.0, lookAheadFast: 1.8,
    margin: .3, minDist: 1.6, ceilingGap: .32, side: .55, up: .24,
    yawRate: 3.4, yawRateSpeed: .12, airYawRate: 1.0, whipYawRate: 4.5,
    autoRecenter: 2.6             // seconds after the last drag before the orbit eases back behind the rider (0 = off)
  };

  /* ================= static-world ray index ================= */
  const CELL = 1.5, MAX_CELLS_PER_TRI = 2500;
  const IX = { ready: false, meshes: 0, tris: 0, refs: 0, ms: 0, x0: 0, z0: 0, nx: 0, nz: 0,
    start: null, ref: null, pflag: null, triMesh: null, triY: null, mStart: null, mPos: [], mIdx: [], mObj: [], stamp: null, qid: 0, hitNy: 0, hitTri: -1 };
  let job = null, jobQueued = false;
  const _box = new T.Box3(), _ident = new T.Matrix4(), _v = new T.Vector3();

  function eligible(o) {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position) return false;
    for (let p = o; p; p = p.parent) {
      if (!p.visible || p.userData.camCollide === false || p.userData.dynamic) return false;
      if (typeof piv !== 'undefined' && p === piv) return false;
    }
    if (o.userData.camCollide === true) return true;
    if (o.name === 'Terrain') return false;                         // ground is handled with H(x,z)
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.isShaderMaterial || (m.transparent && m.opacity < .6) || m.alphaTest > 0) return false;
    const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox();
    _box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
    const sx = _box.max.x - _box.min.x, sy = _box.max.y - _box.min.y, sz = _box.max.z - _box.min.z;
    if (Math.max(sx, sy, sz) < 1.0) return false;   // tiny props. Poles, lamp arms, signs, cars stay: indexed as hideable 'props'
    return true;
  }

  function* buildJob() {
    const t0 = performance.now();
    sc.updateMatrixWorld();
    const list = [];
    sc.traverse(o => { if (eligible(o)) list.push(o); });
    let total = 0, minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    const mPos = [], mIdx = [], mObj = [], counts = [], props = [];
    for (const o of list) {
      const g = o.geometry, pa = g.attributes.position, idx = g.index ? g.index.array : null;
      let pos;
      if (o.matrixWorld.equals(_ident) && !pa.isInterleavedBufferAttribute && pa.itemSize === 3) pos = pa.array;
      else {
        pos = new Float32Array(pa.count * 3);
        for (let i = 0; i < pa.count; i++) { _v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); pos[3 * i] = _v.x; pos[3 * i + 1] = _v.y; pos[3 * i + 2] = _v.z; }
      }
      const n = Math.floor((idx ? idx.length : pa.count) / 3); if (!n) continue;
      mPos.push(pos); mIdx.push(idx); mObj.push(o); counts.push(n); total += n;
      if (!g.boundingBox) g.computeBoundingBox();
      _box.copy(g.boundingBox).applyMatrix4(o.matrixWorld);
      { const bx = _box.max.x - _box.min.x, by = _box.max.y - _box.min.y, bz = _box.max.z - _box.min.z;
        props.push(bx * by * bz < 40 && Math.max(bx, by, bz) < 12 && o.userData.camCollide !== true ? 1 : 0); }   // small things: hidden when they block the view instead of pulling the camera in
      minX = Math.min(minX, _box.min.x); minZ = Math.min(minZ, _box.min.z); maxX = Math.max(maxX, _box.max.x); maxZ = Math.max(maxZ, _box.max.z);
      yield;
    }
    if (!total) { IX.ready = false; return; }
    const x0 = minX - CELL, z0 = minZ - CELL, nx = Math.ceil((maxX - x0) / CELL) + 2, nz = Math.ceil((maxZ - z0) / CELL) + 2;
    const triMesh = new Uint16Array(total), triY = new Float32Array(total * 2), mStart = new Uint32Array(mPos.length + 1);
    const cnt = new Uint32Array(nx * nz + 1);
    const cellRange = new Int32Array(4);
    function range(P, a, b, c) {            // XZ cell range of a triangle -> cellRange, returns cell count
      const ax = P[a], az = P[a + 2], bx = P[b], bz = P[b + 2], cx = P[c], cz = P[c + 2];
      const i0 = Math.floor((Math.min(ax, bx, cx) - x0) / CELL), i1 = Math.floor((Math.max(ax, bx, cx) - x0) / CELL);
      const j0 = Math.floor((Math.min(az, bz, cz) - z0) / CELL), j1 = Math.floor((Math.max(az, bz, cz) - z0) / CELL);
      cellRange[0] = Math.max(0, i0); cellRange[1] = Math.min(nx - 1, i1); cellRange[2] = Math.max(0, j0); cellRange[3] = Math.min(nz - 1, j1);
      return (cellRange[1] - cellRange[0] + 1) * (cellRange[3] - cellRange[2] + 1);
    }
    /* pass A: per-triangle y-range + cell counts */
    let g = 0, tick = performance.now();
    for (let mi = 0; mi < mPos.length; mi++) {
      mStart[mi] = g; const P = mPos[mi], I = mIdx[mi], n = counts[mi];
      for (let t = 0; t < n; t++, g++) {
        const a = (I ? I[3 * t] : 3 * t) * 3, b = (I ? I[3 * t + 1] : 3 * t + 1) * 3, c = (I ? I[3 * t + 2] : 3 * t + 2) * 3;
        triMesh[g] = mi; triY[2 * g] = Math.min(P[a + 1], P[b + 1], P[c + 1]); triY[2 * g + 1] = Math.max(P[a + 1], P[b + 1], P[c + 1]);
        if (range(P, a, b, c) > MAX_CELLS_PER_TRI) { triY[2 * g] = 1e9; continue; }       // huge ground slabs: skip
        for (let j = cellRange[2]; j <= cellRange[3]; j++) for (let i = cellRange[0]; i <= cellRange[1]; i++) cnt[j * nx + i]++;
        if ((t & 2047) === 0 && performance.now() - tick > 6) { yield; tick = performance.now(); }
      }
    }
    mStart[mPos.length] = g;
    const start = new Uint32Array(nx * nz + 1);
    for (let i = 0, s = 0; i < nx * nz; i++) { start[i] = s; s += cnt[i]; start[i + 1] = s; }
    const refs = start[nx * nz], ref = new Uint32Array(Math.max(1, refs)), cur = start.slice(0, nx * nz);
    yield;
    /* pass B: fill the cell lists */
    g = 0; tick = performance.now();
    for (let mi = 0; mi < mPos.length; mi++) {
      const P = mPos[mi], I = mIdx[mi], n = counts[mi];
      for (let t = 0; t < n; t++, g++) {
        if (triY[2 * g] === 1e9) continue;
        const a = (I ? I[3 * t] : 3 * t) * 3, b = (I ? I[3 * t + 1] : 3 * t + 1) * 3, c = (I ? I[3 * t + 2] : 3 * t + 2) * 3;
        range(P, a, b, c);
        for (let j = cellRange[2]; j <= cellRange[3]; j++) for (let i = cellRange[0]; i <= cellRange[1]; i++) ref[cur[j * nx + i]++] = g;
        if ((t & 2047) === 0 && performance.now() - tick > 6) { yield; tick = performance.now(); }
      }
    }
    Object.assign(IX, { ready: true, meshes: mPos.length, tris: total, refs, x0, z0, nx, nz, start, ref, triMesh, triY, mStart,
      pflag: Uint8Array.from(props), mPos, mIdx, mObj, stamp: new Uint32Array(total), qid: 0, ms: Math.round(performance.now() - t0) });
  }
  function rebuild() { jobQueued = true; }
  /* runs a slice of the index job every frame until it is done (keeps frames smooth on phones) */
  function pumpJob() {
    if (!job && jobQueued) { jobQueued = false; restoreAll(); job = buildJob(); }
    if (!job) return;
    const t0 = performance.now();
    try { while (performance.now() - t0 < 7) { if (job.next().done) { job = null; GAME.emit('camera:index', { tris: IX.tris, meshes: IX.meshes, ms: IX.ms }); break; } } }
    catch (e) { console.warn('[camera] collision index failed', e); job = null; }
  }
  GAME.on('world:park-ready', rebuild); GAME.on('world:city-ready', rebuild); GAME.on('world:changed', rebuild);
  /* late additions (ramps, props, lookdev swaps) — one more pass a little after both worlds are up */
  (function late() { if (window.parkReady && window.cityReady) setTimeout(rebuild, 1500); else setTimeout(late, 1000); })();

  /* ray vs indexed triangles (2D DDA over the XZ grid). d must be normalised. Returns hit distance or Infinity. */
  function raycast(ox, oy, oz, dx, dy, dz, far, mode) {   // mode 0 solids only (default), 1 visible props, 2 solids+visible props, 3 hidden props
    if (!IX.ready) return Infinity;
    let qid = ++IX.qid; if (qid > 0xfffffff0) { IX.stamp.fill(0); qid = IX.qid = 1; }
    const { x0, z0, nx, nz, start, ref, triMesh, triY, mStart, mPos, mIdx, stamp, pflag } = IX; mode = mode | 0;
    const ylo = Math.min(oy, oy + dy * far) - .02, yhi = Math.max(oy, oy + dy * far) + .02;
    let cx = Math.floor((ox - x0) / CELL), cz = Math.floor((oz - z0) / CELL);
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) > 1e-9 ? CELL / Math.abs(dx) : Infinity, tdz = Math.abs(dz) > 1e-9 ? CELL / Math.abs(dz) : Infinity;
    let tmx = Math.abs(dx) > 1e-9 ? ((x0 + (cx + (dx > 0 ? 1 : 0)) * CELL) - ox) / dx : Infinity;
    let tmz = Math.abs(dz) > 1e-9 ? ((z0 + (cz + (dz > 0 ? 1 : 0)) * CELL) - oz) / dz : Infinity;
    let best = far, ny = 0, ht = -1;
    for (let guard = 0; guard < 400; guard++) {
      if (cx >= 0 && cz >= 0 && cx < nx && cz < nz) {
        const c = cz * nx + cx;
        for (let r = start[c], re = start[c + 1]; r < re; r++) {
          const tri = ref[r];
          if (stamp[tri] === qid) continue; stamp[tri] = qid;
          if (triY[2 * tri + 1] < ylo || triY[2 * tri] > yhi) continue;
          const mi = triMesh[tri], pf = pflag[mi];
          if (mode === 3 ? (!(pf & 2) || (pf & 4)) : ((pf & 2) || (mode === 0 && (pf & 1)) || (mode === 1 && !(pf & 1)))) continue;   // bits: 1 prop, 2 hidden, 4 refreshed this frame
          const P = mPos[mi], I = mIdx[mi], l = tri - mStart[mi];
          const a = (I ? I[3 * l] : 3 * l) * 3, b = (I ? I[3 * l + 1] : 3 * l + 1) * 3, e = (I ? I[3 * l + 2] : 3 * l + 2) * 3;
          const vx = P[a], vy = P[a + 1], vz = P[a + 2];
          const e1x = P[b] - vx, e1y = P[b + 1] - vy, e1z = P[b + 2] - vz, e2x = P[e] - vx, e2y = P[e + 1] - vy, e2z = P[e + 2] - vz;
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-10 && det < 1e-10) continue;
          const inv = 1 / det, tx = ox - vx, ty = oy - vy, tz = oz - vz;
          const u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
          const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-4 && t < best) {
            best = t; ht = tri;
            const nX = e1y * e2z - e1z * e2y, nY = e1z * e2x - e1x * e2z, nZ = e1x * e2y - e1y * e2x, ln = Math.hypot(nX, nY, nZ) || 1;
            ny = (nX * dx + nY * dy + nZ * dz > 0 ? -nY : nY) / ln;      // normal facing the ray
          }
        }
      }
      const tn = tmx < tmz ? tmx : tmz;
      if (best <= tn || tn > far) break;
      if (tmx < tmz) { cx += sx; tmx += tdx; } else { cz += sz; tmz += tdz; }
    }
    IX.hitNy = ny; IX.hitTri = ht;
    return best < far ? best : Infinity;
  }


  /* ---- occluders: thin / small things (poles, lamp arms, signs, cars) between the lens and the rider, or right at the lens,
     are hidden (mesh.visible=false) while they block, and come back 0.45 s after they stop blocking ---- */
  const hid = [], hidT = [];
  const OCC_HOLD = .45;
  function hideProp(mi) {
    const o = IX.mObj[mi]; if (!o) return;
    IX.pflag[mi] |= 2; o.visible = false; hid.push(mi); hidT.push(GAME.time);
  }
  function restoreAll() { for (let i = hid.length - 1; i >= 0; i--) { IX.mObj[hid[i]].visible = true; IX.pflag[hid[i]] &= ~6; } hid.length = hidT.length = 0; }
  function occRay(ox, oy, oz, dx, dy, dz, far) {
    for (let k = 0; k < 3; k++) { if (raycast(ox, oy, oz, dx, dy, dz, far, 1) === Infinity) break; hideProp(IX.triMesh[IX.hitTri]); }
    if (hid.length) for (let k = 0; k < 3; k++) {
      if (raycast(ox, oy, oz, dx, dy, dz, far, 3) === Infinity) break;
      const mi = IX.triMesh[IX.hitTri], j = hid.indexOf(mi); IX.pflag[mi] |= 4; if (j >= 0) hidT[j] = GAME.time;
    }
  }
  const LENS = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, -.5, 0]];
  let occFrame = 0;
  function occlusion(px, py, pz) {
    if (!IX.ready) return;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    let dx = px - cx, dy = py - cy, dz = pz - cz; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
    const far = Math.max(0, dl - .45);
    occRay(cx, cy, cz, dx, dy, dz, far);
    /* head and feet of the rider, so a pole beside the view line is not left covering half the screen */
    { const hx = px - cx, hy = py + .55 - cy, hz = pz - cz, hl = Math.hypot(hx, hy, hz) || 1; occRay(cx, cy, cz, hx / hl, hy / hl, hz / hl, Math.max(0, hl - .45)); }
    if ((occFrame++ & 1) === 0) {
      /* lens clearance: anything within ~1.4 m around the lens (right/left/up in view space) */
      const rx = -dz, rz = dx, rl = Math.hypot(rx, rz) || 1;
      for (let i = 0; i < LENS.length; i++) {
        const L = LENS[i]; let lx = L[0] * rx / rl + dx * .6, ly = L[1] + L[2] + dy * .6, lz = L[0] * rz / rl + dz * .6; const ll = Math.hypot(lx, ly, lz) || 1;
        occRay(cx, cy, cz, lx / ll, ly / ll, lz / ll, 1.6);
      }
    }
    for (let i = hid.length - 1; i >= 0; i--) {
      const mi = hid[i]; IX.pflag[mi] &= ~4;
      if (GAME.time - hidT[i] > OCC_HOLD) { IX.mObj[mi].visible = true; IX.pflag[mi] &= ~6; hid.splice(i, 1); hidT.splice(i, 1); }
    }
  }

  /* ================= touch / mouse drag orbit ================= */
  let lastDrag = -1e9;
  function attachCameraDrag() {
    const canvas = rn.domElement; if (canvas.dataset.cameraDrag) return;
    canvas.dataset.cameraDrag = '1'; canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', e => { if (cameraDrag) return; cameraDrag = { id: e.pointerId, x: e.clientX, y: e.clientY }; lastDrag = performance.now(); try { canvas.setPointerCapture(e.pointerId); } catch (_) { } });
    canvas.addEventListener('pointermove', e => {
      if (!cameraDrag || cameraDrag.id !== e.pointerId) return;
      const s = GAME.settings.sensitivity || 1, dx = e.clientX - cameraDrag.x, dy = e.clientY - cameraDrag.y; cameraDrag.x = e.clientX; cameraDrag.y = e.clientY;
      cameraYaw -= dx * .008 * s; cameraPitch = clamp(cameraPitch + dy * .0045 * s, -.3, .5); lastDrag = performance.now();
    });
    const stop = e => { if (cameraDrag && cameraDrag.id === e.pointerId) { cameraDrag = null; lastDrag = performance.now(); } };
    canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop); canvas.addEventListener('lostpointercapture', stop);
  }
  attachCameraDrag();

  /* ================= rig ================= */
  const OFFS = [.5, -.5, 1.0, -1.0];
  const st = { bias: 0, biasT: 0, slope: 0, slopeHold: 0, whip: 0, lastH: 0, yaw: 0, pitch: .2, dist: 5, pivY: 0, dip: 0, fov: 60, oYaw: 0, oPitch: 0, zone: 0, air: 0, snap: true,
    shakeT: 0, shakeA: 0, ceil: Infinity, allow: 99, frame: 0 };
  const vel = { bias: 0, slope: 0, pivY: 0, dip: 0, dist: 0, fov: 0, pitch: 0, oYaw: 0, oPitch: 0 };
  const look = new T.Vector3(), camPos = new T.Vector3(), shake = new T.Vector3();
  function snap() { st.snap = true; }
  GAME.on('respawn', snap);
  GAME.on('land', e => {
    const imp = e && e.impact || 0; if (imp < 3.5) return;
    vel.dip -= Math.min(6, imp * .5);                                        // camera dips with the landing
    if (GAME.settings.cameraShake === false) return;
    const a = Math.min(.5, (imp - 3) * .05);
    if (window.FX && typeof FX.shake === 'function') FX.shake(a, .35);
    st.shakeA = Math.max(st.shakeA, a * .25); st.shakeT = .35;              // used only when FX.shakeOffset is missing
  });
  GAME.on('crash', e => {
    if (GAME.settings.cameraShake === false) return;
    if (window.FX && typeof FX.shake === 'function') FX.shake(.45, .5);
    st.shakeA = Math.max(st.shakeA, .1); st.shakeT = .5;
  });

  function zoneTarget() {
    const C = window.CITY;
    return C && S.x > C.minX - 6 && S.x < C.maxX + 6 && S.z > C.minZ - 6 && S.z < C.maxZ + 6 ? 1 : 0;
  }
  /* max allowed distance along (dx,dy,dz) from the pivot, with 4 "thickness" rays around the end point */
  function allowedDist(px, py, pz, dx, dy, dz, want) {
    const far = want + cfg.margin;
    let allow = want, t = raycast(px, py, pz, dx, dy, dz, far);
    if (t < far) allow = t - cfg.margin;
    /* right = (cos yaw, 0, -sin yaw) of the view, up ~ world up */
    const rx = -dz, rz = dx, rl = Math.hypot(rx, rz) || 1;
    for (let k = 0; k < 4; k++) {
      const sx = (k & 1 ? 1 : -1) * cfg.side, su = (k & 2 ? 1 : -1) * cfg.up;
      const ex = dx * want + rx / rl * sx, ey = dy * want + su, ez = dz * want + rz / rl * sx, el = Math.hypot(ex, ey, ez);
      const tt = raycast(px, py, pz, ex / el, ey / el, ez / el, el + cfg.margin);
      if (tt < el + cfg.margin) allow = Math.min(allow, (tt - cfg.margin) * want / el);
    }
    return allow;
  }
  /* v2.9 fallback (before the index exists): 2D city grid samples */
  function allowedDist2D(px, pz, dx, dz, want) {
    if (!window.cityBlockedAt) return want;
    const h = Math.hypot(dx, dz) || 1;
    for (let i = 1; i <= 12; i++) { const u = i / 12 * want; if (window.cityBlockedAt(px + dx / h * u, pz + dz / h * u)) return Math.max(cfg.minDist, u - .6); }
    return want;
  }

  /* ground height incl. analytic ride surfaces (quarter pipes etc.): max(H, surfaceAt) */
  function groundY(x, z, yHint) {
    let g = H(x, z); const W = GAME.world, su = W && W.surfaceAt && W.surfaceAt(x, z, yHint);
    if (su && Number.isFinite(su.y) && (!Number.isFinite(g) || su.y > g)) g = su.y;
    return g;
  }
  let fixed = null;            // QA / photo mode: {pos:[x,y,z], look:[x,y,z], fov} bypasses the rig
  function update(dt) {
    if (typeof S === 'undefined') return;
    pumpJob();
    if (fixed) {
      cam.position.fromArray(fixed.pos); cam.lookAt(fixed.look[0], fixed.look[1], fixed.look[2]);
      if (fixed.fov && cam.fov !== fixed.fov) { cam.fov = fixed.fov; cam.updateProjectionMatrix(); }
      st.snap = true; return;
    }
    dt = Math.min(dt, .1);
    const HH = Number.isFinite(S.camH) ? S.camH : S.h;      // W1's slewed camera heading (does not flip during vert airs)
    const v = Math.max(0, S.v || 0), vn = clamp(v / cfg.speedRef, 0, 1), crashing = S.crash > 0, air = !!S.air;
    if (st.snap) {
      st.yaw = HH; st.oYaw = cameraYaw; st.oPitch = cameraPitch; st.pivY = S.y + cfg.height; st.zone = zoneTarget();
      for (const k in vel) vel[k] = 0;
    }
    /* zone (park / city framing) blends over ~1 s */
    st.zone += (zoneTarget() - st.zone) * (1 - Math.exp(-1.5 * dt));
    const Z0 = cfg.park, Z1 = cfg.city, zk = st.zone;
    /* user orbit: auto-recenter behind the rider a while after the last drag */
    if (!cameraDrag && cfg.autoRecenter > 0 && performance.now() - lastDrag > cfg.autoRecenter * 1000 && v > 2.5 && !crashing) {
      const f = Math.exp(-1.4 * dt); cameraYaw = wrap(cameraYaw) * f; cameraPitch *= f;
    }
    const oyT = st.oYaw + wrap(cameraYaw - st.oYaw);
    st.oYaw = st.snap ? cameraYaw : damp(st.oYaw, oyT, vel, 'oYaw', .09, dt);
    st.oPitch = st.snap ? cameraPitch : damp(st.oPitch, cameraPitch, vel, 'oPitch', .09, dt);
    /* heading follow: exponential, faster with speed; slow in the air (spins don't swing the camera), frozen in a crash */
    /* whip: while the rider spins in the air the camera follows quicker for a moment (reads as a tailwhip / 360 camera swing) */
    const mirrored = Math.abs(wrap(S.h - HH)) > 1.5;      // W1 mirrors S.h during quarter-pipe lip airs: not a spin
    const spinRate = mirrored ? 0 : Math.abs(wrap(S.h - st.lastH)) / Math.max(dt, 1e-3); st.lastH = S.h;
    st.whip += ((air && spinRate > 5 ? 1 : 0) - st.whip) * (1 - Math.exp(-6 * dt));
    const rate = crashing ? 0 : air ? lerp(cfg.airYawRate, cfg.whipYawRate, st.whip) : cfg.yawRate + v * cfg.yawRateSpeed;
    st.yaw += wrap(HH - st.yaw) * (1 - Math.exp(-rate * dt));
    /* pivot height: quick on the ground, lazy in the air (jumps read as height), landing dip via vel.pivY */
    st.air = air ? st.air + dt : 0;
    const pivT = S.y + cfg.height - (crashing ? .5 : 0);
    st.pivY = st.snap ? pivT : damp(st.pivY, pivT, vel, 'pivY', air ? .32 : .09, dt);
    st.dip = st.snap ? 0 : damp(st.dip, 0, vel, 'dip', .16, dt);
    const pivY = st.pivY + st.dip;
    /* targets */
    let pitchT = lerp(lerp(Z0.pitch, Z1.pitch, zk), lerp(Z0.pitchFast, Z1.pitchFast, zk), vn) + st.oPitch + (air ? .07 : 0) + (crashing ? .2 : 0);
    let distT = lerp(lerp(Z0.dist, Z1.dist, zk), lerp(Z0.distFast, Z1.distFast, zk), vn) + (air ? Math.min(.8, st.air * 1.2) : 0) + (crashing ? 1.1 : 0);
    /* ground slope under the rider along its heading (quarter pipes: the camera tilts up the wall). In the air it holds, then eases. */
    {
      let sl = st.slopeHold;
      if (!air) {
        const fx = Math.sin(HH) * cfg.slopeProbe, fz = Math.cos(HH) * cfg.slopeProbe, h1 = groundY(S.x + fx, S.z + fz, S.y + .8), h0 = groundY(S.x - fx * .6, S.z - fz * .6, S.y + .8);
        sl = Number.isFinite(h1) && Number.isFinite(h0) ? Math.atan2(h1 - h0, cfg.slopeProbe * 1.6) : 0;
        sl = clamp(sl, cfg.slopeMin, cfg.slopeMax); st.slopeHold = sl;
      } else st.slopeHold *= Math.exp(-.7 * dt);
      st.slope = st.snap ? sl : damp(st.slope, sl, vel, 'slope', air ? .5 : .14, dt);
    }
    pitchT -= st.slope * cfg.slopeGain;          // camera sits behind AND down the slope; the look target (below) goes up it -> we look up the wall, sky in view
    pitchT = clamp(pitchT, -.5, 1.3);
    /* ceiling probe above the rider: stay under awnings / decks instead of being pushed into the rider's head */
    if (IX.ready && (st.frame++ & 1) === 0) { const t = raycast(S.x, S.y + 1.1, S.z, 0, 1, 0, 4); st.ceil = t < Infinity && IX.hitNy < -.3 ? S.y + 1.1 + t : Infinity; }
    if (st.ceil < Infinity) { const room = st.ceil - cfg.ceilingGap - st.pivY; pitchT = Math.min(pitchT, Math.asin(clamp(room / Math.max(distT, 1), -1, 1))); }
    st.pitch = st.snap ? pitchT : damp(st.pitch, pitchT, vel, 'pitch', .18, dt);
    if (st.ceil < Infinity) { const room = st.ceil - cfg.ceilingGap - st.pivY, pm = Math.asin(clamp(room / Math.max(st.dist, 1), -1, 1)); if (st.pitch > pm) { st.pitch = pm; vel.pitch = 0; } }
    /* camera direction (from the pivot) */
    const cp = Math.cos(st.pitch), dy = Math.sin(st.pitch), yaw0 = st.yaw + st.oYaw;
    /* cramped (wall / overpass beside the rider): prefer swinging the camera around the rider to the side with more room
       instead of pulling in. The bias is damped, so there is no popping. */
    let biasT = 0;
    if (IX.ready && !crashing && (st.frame & 1) === 1) {
      const a0 = allowedDist(S.x, pivY, S.z, -Math.sin(yaw0 + st.bias) * cp, dy, -Math.cos(yaw0 + st.bias) * cp, distT);
      if (a0 < 2.9) {
        let best = a0, bo = st.bias;
        for (let i = 0; i < 4; i++) { const o = OFFS[i], a = allowedDist(S.x, pivY, S.z, -Math.sin(yaw0 + o) * cp, dy, -Math.cos(yaw0 + o) * cp, distT) - .5 * Math.abs(o - st.bias) * .5; if (a > best + .4) { best = a; bo = o; } }
        st.biasT = bo;
      } else st.biasT = 0;
    }
    st.bias = st.snap ? 0 : damp(st.bias, st.biasT, vel, 'bias', .4, dt);
    const yawC = yaw0 + st.bias, dx = -Math.sin(yawC) * cp, dz = -Math.cos(yawC) * cp;
    /* collision: instant pull-in, smooth ease-out */
    const allow = Math.max(cfg.minDist, IX.ready ? allowedDist(S.x, pivY, S.z, dx, dy, dz, distT) : allowedDist2D(S.x, S.z, dx, dz, distT));
    st.allow = allow;
    const want = Math.min(distT, allow);
    if (st.snap || want < st.dist) { st.dist = want; vel.dist = 0; } else st.dist = damp(st.dist, want, vel, 'dist', .5, dt);
    camPos.set(S.x + dx * st.dist, pivY + dy * st.dist, S.z + dz * st.dist);
    /* keep above the ground (never pops over walls: the floor is capped near the rider's level) */
    const g = H(camPos.x, camPos.z);
    if (Number.isFinite(g)) camPos.y = Math.max(camPos.y, Math.min(g, S.y + .5) + .32);
    { const W = GAME.world, su = W && W.surfaceAt && W.surfaceAt(camPos.x, camPos.z, camPos.y + .6); if (su && Number.isFinite(su.y) && su.y < S.y + 2.2) camPos.y = Math.max(camPos.y, su.y + .3); }   // ramps / decks (analytic surfaces)
    /* look target: ahead of the rider along its heading (into turns), fades when the user orbits */
    const la = crashing ? 0 : lerp(cfg.lookAhead, cfg.lookAheadFast, vn) * Math.max(0, Math.cos(st.oYaw));
    const ly = crashing ? S.y + .5 : pivY + .3 + Math.tan(clamp(st.slope, -.5, 1.0)) * la * .8;    // chest height, ~1 m ahead, up the slope
    look.set(S.x + Math.sin(HH) * la, ly, S.z + Math.cos(HH) * la);
    /* shake: W8's FX.shakeOffset when present, else a small internal fallback; honours settings.cameraShake */
    if (GAME.settings.cameraShake !== false) {
      const fo = window.FX && FX.shakeOffset;
      if (fo && fo.isVector3) camPos.add(fo);
      else if (st.shakeT > 0) {
        st.shakeT -= dt; const a = st.shakeA * Math.max(0, st.shakeT) / .35, t = GAME.time * 47;
        shake.set(Math.sin(t) * a, Math.sin(t * 1.31 + 1.7) * a, Math.sin(t * .87 + 3.1) * a); camPos.add(shake);
        if (st.shakeT <= 0) st.shakeA = 0;
      }
    }
    cam.position.copy(camPos);
    cam.lookAt(look);
    occlusion(S.x, S.y + 1.05, S.z);
    /* FOV: horizontal FOV widens with speed (+ boost kick), converted per aspect so 20:9 phones are not fish-eyed */
    let vf = cfg.vfov + cfg.vfovFast * vn + (S.boost && S.wh > .2 ? cfg.vfovBoost : 0) + cfg.whipFov * st.whip;
    if (cam.aspect < 1.5) vf = 2 * Math.atan(Math.tan(vf * Math.PI / 360) * 1.5 / Math.max(.5, cam.aspect)) * 180 / Math.PI;   // portrait: keep the horizontal view
    vf = Math.min(vf, 95);
    st.fov = st.snap ? vf : damp(st.fov, vf, vel, 'fov', .4, dt);
    if (Math.abs(cam.fov - st.fov) > 1e-3) { cam.fov = st.fov; cam.updateProjectionMatrix(); }
    st.snap = false;
  }
  GAME.hook('frame', update, 40);

  /* QA / debug: is the rider on screen and unoccluded? full=true uses an exact scene raycast (slow, QA only) */
  const _p = new T.Vector3(), _d = new T.Vector3(), _rc = new T.Raycaster();
  function visible(full) {
    cam.updateMatrixWorld(); _p.set(S.x, S.y + 1.0, S.z);
    const dist = _p.distanceTo(cam.position);
    _d.copy(_p).project(cam);
    const ndc = [+_d.x.toFixed(3), +_d.y.toFixed(3)], inFrame = Math.abs(_d.x) < .95 && Math.abs(_d.y) < .95 && _d.z < 1;
    let occluded = false, hit = null;
    _d.copy(_p).sub(cam.position).normalize();
    if (full) {
      _rc.set(cam.position, _d); _rc.far = dist - .35;
      const hits = _rc.intersectObjects(sc.children, true).filter(h => { for (let o = h.object; o; o = o.parent) { if (o === piv || !o.visible || o.userData.camCollide === false) return false; } const m = h.object.material; return !(m && (m.transparent || m.alphaTest > 0 || m.isShaderMaterial)); });
      if (hits.length) { occluded = true; hit = [hits[0].object.name || hits[0].object.type, +hits[0].distance.toFixed(2)]; }
    } else occluded = raycast(cam.position.x, cam.position.y, cam.position.z, _d.x, _d.y, _d.z, dist - .35, 2) < Infinity;
    return { ndc, inFrame, occluded, dist: +dist.toFixed(2), hit };
  }
  function hitInfo() {
    if (IX.hitTri < 0) return null; const o = IX.mObj[IX.triMesh[IX.hitTri]], m = o && (Array.isArray(o.material) ? o.material[0] : o.material);
    const path = []; for (let p = o; p && p !== sc; p = p.parent) path.push(p.name || p.type);
    return { path: path.join('<'), mat: m && (m.name || m.type), color: m && m.color && m.color.getHexString(), ny: +IX.hitNy.toFixed(2) };
  }
  window.CAMERA = { cfg, raycast, visible, rebuild, snap, hitInfo, get index() { return { ready: IX.ready, meshes: IX.meshes, tris: IX.tris, refs: IX.refs, ms: IX.ms, building: !!job }; }, get state() { return st; }, get fixed() { return fixed; }, set fixed(v) { fixed = v || null; if (!v) st.snap = true; } };
})();
