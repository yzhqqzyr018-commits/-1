/* Chase camera + touch-drag orbit.
   OWNER: W4 Graphics & Rendering Developer.  (Phase-0 split of v2.9 game.js)
   Globals kept: cameraYaw, cameraPitch (reset by teleport/respawn). */
let cameraYaw = 0, cameraPitch = 0, cameraDrag = null;
function attachCameraDrag() {
  const canvas = rn.domElement; if (canvas.dataset.cameraDrag) return;
  canvas.dataset.cameraDrag = '1'; canvas.style.touchAction = 'none';
  canvas.addEventListener('pointerdown', e => { cameraDrag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { canvas.setPointerCapture(e.pointerId); } catch (_) { } });
  canvas.addEventListener('pointermove', e => {
    if (!cameraDrag || cameraDrag.id !== e.pointerId) return;
    const s = GAME.settings.sensitivity || 1, dx = e.clientX - cameraDrag.x, dy = e.clientY - cameraDrag.y; cameraDrag.x = e.clientX; cameraDrag.y = e.clientY;
    cameraYaw -= dx * .008 * s; cameraPitch = Math.max(-.28, Math.min(.42, cameraPitch + dy * .0045 * s));
  });
  const stop = e => { if (cameraDrag && cameraDrag.id === e.pointerId) cameraDrag = null; };
  canvas.addEventListener('pointerup', stop); canvas.addEventListener('pointercancel', stop);
}
attachCameraDrag();
GAME.hook('frame', dt => {
  const d = 5.8 + S.v * .04, yaw = S.h + cameraYaw, pitch = Math.max(-.12, Math.min(.58, .16 + cameraPitch)), hd = d * Math.cos(pitch), tx = S.x - Math.sin(yaw) * hd, tz = S.z - Math.cos(yaw) * hd, ty = S.y + 2.0 + d * Math.sin(pitch), q = 1 - Math.exp(-5 * dt);
  let cf = 1; if (window.cityBlockedAt) { for (let i = 1; i <= 12; i++) { const u = i / 12; if (window.cityBlockedAt(S.x + (tx - S.x) * u, S.z + (tz - S.z) * u)) { cf = Math.max(.25, (i - 2) / 12); break; } } }
  cam.position.lerp(new T.Vector3(S.x + (tx - S.x) * cf, S.y + 2.0 + (ty - S.y - 2.0) * cf, S.z + (tz - S.z) * cf), cf < 1 ? Math.min(1, q + .3) : q);
  { const cg = window.parkReady ? window.parkHeightAt(cam.position.x, cam.position.z) : null; cam.position.y = Math.max(cam.position.y, (cg === null || cg === undefined ? S.y : Math.max(cg, S.y - 1)) + .8); }
  cam.lookAt(S.x + Math.sin(S.h) * 2.5, S.y + 1.2, S.z + Math.cos(S.h) * 2.5);
  cam.fov += (62 + Math.min(S.v, 28) * .7 + (S.boost && S.wh > .2 ? 6 : 0) - cam.fov) * Math.min(1, dt * 3);
  cam.updateProjectionMatrix();
}, 40);
