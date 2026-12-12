/* Main loop (owner: HEAD DIRECTOR; dynamic-resolution policy co-owned with W4).
   Fixed-step physics at 60 Hz:  prestep hooks -> step(dt) (W1 physics) -> step hooks
   Once per rendered frame:      frame hooks (visuals, camera, audio, fx, hud) -> RENDER.render()
   Physics is frozen while GAME.state === 'pause'. Loaded LAST. */
(function () {
  function rs() { rn.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); GAME.run('resize', innerWidth, innerHeight); }
  addEventListener('resize', rs); rs();
  const FIXED_DT = 1 / 60;
  let lt = performance.now(), acc = 0, fpsE = 1 / 60, fpsT = 0, qaT = 0, qaN = 0;
  const prMax = Math.min(devicePixelRatio || 1, 1.35); let prDyn = prMax; rn.setPixelRatio(prMax);
  GAME.dynamicResolution = true;
  cam.position.set(150, 15, -17);
  (function loop(n) {
    requestAnimationFrame(loop);
    const elapsed = Math.min(.12, (n - lt) / 1000); lt = n; if (elapsed <= 0) return;
    GAME.time += elapsed;
    /* QA / FPS counter (window.QA_FPS read by tools/qa and the optional FPS overlay) */
    qaT += elapsed; qaN++; if (qaT >= 1) { window.QA_FPS = Math.round(qaN / qaT); qaT = 0; qaN = 0; }
    if (GAME.dynamicResolution && window.cityReady && window.parkReady && elapsed < .1) {
      fpsE += (elapsed - fpsE) * .05; fpsT += elapsed;
      if (fpsT > 2.5) { fpsT = 0; if (fpsE > 1 / 42 && prDyn > .8) { prDyn = Math.max(.8, prDyn - .15); rn.setPixelRatio(prDyn); rs(); } else if (fpsE < 1 / 57 && prDyn < prMax) { prDyn = Math.min(prMax, prDyn + .1); rn.setPixelRatio(prDyn); rs(); } }
    }
    if (GAME.state !== 'pause') {
      acc += elapsed;
      let steps = 0;
      while (acc >= FIXED_DT && steps < 8) { GAME.run('prestep', FIXED_DT); step(FIXED_DT); GAME.run('step', FIXED_DT); acc -= FIXED_DT; steps++; }
      if (steps === 8) acc = 0;
    }
    GAME.run('frame', elapsed);
    RENDER.render();
  })(lt);
})();
