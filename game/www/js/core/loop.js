/* Main loop (owner: HEAD DIRECTOR; dynamic-resolution policy + FPS overlay + visibility co-owned with W4).
   Fixed-step physics at 60 Hz:  prestep hooks -> step(dt) (W1 physics) -> step hooks
   Once per rendered frame:      frame hooks (visuals, camera, audio, fx, hud) -> RENDER.render()
   Physics is frozen while GAME.state === 'pause'. Loaded LAST.
   W4 additions: dynamic resolution (frame-time based, quick down / slow up, floor 0.7), the tier's pixel-ratio cap,
   no simulation/rendering while the page is hidden (battery), FPS overlay (GAME.settings.showFps), auto-tier feed. */
(function () {
  const PR_FLOOR = .7;
  function rs() { rn.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); GAME.run('resize', innerWidth, innerHeight); }
  addEventListener('resize', rs);
  const FIXED_DT = 1 / 60;
  let lt = performance.now(), acc = 0, fpsE = 1 / 60, fpsT = 0, qaT = 0, qaN = 0, hidden = document.hidden, frameMs = 0;
  let prMax = RENDER.prCap, prDyn = prMax; rn.setPixelRatio(prMax); rs();
  GAME.dynamicResolution = true;
  /* a tier change (settings / auto) moves the pixel-ratio ceiling */
  GAME.on('quality', () => { prMax = RENDER.prCap; prDyn = Math.min(prDyn, prMax); if (prDyn < PR_FLOOR) prDyn = PR_FLOOR; rn.setPixelRatio(prDyn); rs(); });
  cam.position.set(150, 15, -17);
  document.addEventListener('visibilitychange', () => { hidden = document.hidden; lt = performance.now(); acc = 0; });

  /* ---- FPS overlay ---- */
  let fpsEl = null, ovT = 0;
  function overlay(ms) {
    if (!GAME.settings.showFps) { if (fpsEl) fpsEl.style.display = 'none'; return; }
    if (!fpsEl) {
      fpsEl = document.createElement('div');
      fpsEl.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;pointer-events:none;font:11px/1.35 ui-monospace,Menlo,monospace;color:#bfffcf;background:rgba(0,0,0,.55);padding:3px 6px;border-radius:5px;white-space:pre';
      document.body.appendChild(fpsEl);
    }
    const now = performance.now(); if (now - ovT < 400 && fpsEl.style.display === 'block') return; ovT = now; fpsEl.style.display = 'block';
    const i = rn.info.render;
    fpsEl.textContent = (window.QA_FPS || 0) + ' fps  ' + ms.toFixed(1) + ' ms  ' + RENDER.quality + (RENDER.mode === 'auto' ? '(auto)' : '') + '\nres x' + rn.getPixelRatio().toFixed(2) + '  calls ' + i.calls + '  tris ' + (i.triangles / 1000 | 0) + 'k';
  }

  (function loop(n) {
    requestAnimationFrame(loop);
    if (hidden || document.hidden) { lt = n; return; }                 // app in background: no physics, no render
    const elapsed = Math.min(.12, (n - lt) / 1000); lt = n; if (elapsed <= 0) return;
    GAME.time += elapsed;
    qaT += elapsed; qaN++; if (qaT >= 1) { window.QA_FPS = Math.round(qaN / qaT); qaT = 0; qaN = 0; }
    /* dynamic resolution: smoothed frame time, 1.2 s windows; drops fast when clearly slow, recovers slowly */
    if (GAME.dynamicResolution && window.cityReady && window.parkReady && elapsed < .1) {
      fpsE += (elapsed - fpsE) * .06; fpsT += elapsed;
      if (fpsT > 1.2) {
        const slow = fpsE > 1 / 40, vslow = fpsE > 1 / 28, fast = fpsE < 1 / 56;
        if (slow && prDyn > PR_FLOOR) { prDyn = Math.max(PR_FLOOR, prDyn - (vslow ? .2 : .1)); rn.setPixelRatio(prDyn); rs(); fpsT = 0; }
        else if (fast && prDyn < prMax && fpsT > 4) { prDyn = Math.min(prMax, prDyn + .05); rn.setPixelRatio(prDyn); rs(); fpsT = 0; }
        else if (fpsT > 4) fpsT = 0;
      }
      if (RENDER.perf) RENDER.perf(1 / fpsE, prDyn <= PR_FLOOR + .01, elapsed);
    }
    if (GAME.state !== 'pause') {
      acc += elapsed;
      let steps = 0;
      while (acc >= FIXED_DT && steps < 8) { GAME.run('prestep', FIXED_DT); step(FIXED_DT); GAME.run('step', FIXED_DT); acc -= FIXED_DT; steps++; }
      if (steps === 8) acc = 0;
    }
    GAME.run('frame', elapsed);
    const t0 = performance.now();
    RENDER.render();
    frameMs += (performance.now() - t0 - frameMs) * .1;
    overlay(frameMs);
  })(lt);
})();
