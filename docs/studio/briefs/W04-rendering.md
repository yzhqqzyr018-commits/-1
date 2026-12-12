# W4 — Graphics & Rendering Developer (מפתח גרפיקה ורינדור)
Owns: `js/core/render.js`, `js/core/loop.js`, `js/gameplay/camera.js`, `js/lib/three-extras/**`,
`tools/qa/scenarios/w04-*.json`, `docs/studio/reports/W04.md`, `docs/studio/shots/W04/`.

## Mission
A professional, stable rendering pipeline — lighting, shadows, sky, camera — that runs well on Android.

## Must do (priority order)
1. **Quality tiers** `low / medium / high` + `auto` (`GAME.settings.quality`, listen to `settings`):
   pixel-ratio cap, shadow map size/type/distance, anisotropy, fog distance, post-fx on/off, LOD hints.
   `auto` = detect (renderer string, cores, first seconds of measured fps) and settle. Emit `quality`.
2. **Environment lighting**: a PMREM environment from the sky (`sc.environment`, `RENDER.envMap`, intensity from
   `GAME.look.envIntensity`) so metals and glossy paint get real reflections (v2.9 had to clamp metalness ≤ .08
   because there was no env map — W9 restores materials once you provide it).
3. **Sky**: replace the flat gradient with a better sky (`THREE.Sky` is loaded, or an improved custom dome) whose sun
   matches the shadow light; clouds; horizon haze matching fog (`GAME.look`).
4. **Shadows**: stable (texel-snapped shadow camera, no shimmering while riding), crisp near the player, cheap.
5. **Camera** (`camera.js`): the city camera is too high/clips and loses the player (see
   `docs/studio/shots/baseline/v2.9-07-city-riding.jpg`). Smooth chase with look-ahead, speed-based distance + FOV,
   collision-aware pull-in without popping, air framing, crash camera, landing shake (call `FX.shake`
   when it exists, honour `GAME.settings.cameraShake`), orbit drag polish (`GAME.settings.sensitivity`).
6. **Post-fx (high tier only, if affordable)**: e.g. subtle bloom on emissive lights + vignette — off on medium/low.
7. **loop.js**: keep the hook order/semantics; better dynamic resolution, stop rendering when the app is hidden
   (battery), FPS overlay when `GAME.settings.showFps`.
8. Apply `GAME.look` (already wired in Phase 0) — W9 tunes the values; you own how they are applied.

## Acceptance
* Before/after screenshots (park + city, fixed camera), one per tier; draw calls/triangles/heap per tier.
* `w04-render.json`: switches tiers at runtime (assert no errors, pixel ratio/shadow size change), rides in the city
  and asserts the player stays in view (project `piv` to NDC, assert inside the frame and not occluded).
* `contracts` green dev + APK; `smoke` 0 errors. Medium tier must not be slower than v2.9.
