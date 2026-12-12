# W8 — Audio & Effects Developer (מפתח אודיו ואפקטים)
Owns: `js/audio/*.js`, `js/fx/*.js` (+ new files there), `assets/audio/**`, `tools/qa/scenarios/w08-*.json`,
`docs/studio/reports/W08.md`, `docs/studio/shots/W08/`.

## Mission
Make the game sound and feel alive: riding sounds, impacts, tricks, ambience, music and visual effects.

## Must do (priority order)
1. **Audio engine** (WebAudio): master / sfx / music buses driven by `GAME.settings` (`sfx`, `music`, `muted`,
   listen to `settings`), unlock/resume on the first user gesture, suspend when hidden (keep the v2.9 fix).
   Synthesised sounds are preferred; small CC0 samples are allowed (bundle under `assets/audio/`, load with
   `GAME.assets.arrayBuffer`, note the licence).
2. **Scooter**: electric motor whine (pitch ∝ speed, level ∝ throttle `k.t` / `S.acc`, boost layer), tyre roll noise
   (∝ speed, surface variation park concrete / city asphalt / wood ramps), wind (∝ speed²), brake squeal, bumps.
3. **Events**: jump whoosh, landing thud ∝ impact + clean/perfect chime, crash (impact + scrape), collide bonk,
   coin chime (pitch rises with combo), trick whooshes, grind scrape loop, race countdown beeps + finish fanfare,
   achievement/level-up jingle, `AUDIO.ui(name)` for W5's buttons.
4. **Ambience** per zone (`zone:enter`): park (birds, distant skaters), city (traffic hum, distant horns), crossfades.
5. **Music**: a procedural loop (chill electronic) with intensity layers following speed/combo, ducking under stingers.
6. **FX (particles.js)**: pooled + instanced particle system (≤ 2 draw calls): landing dust (surface coloured), sparks
   (grind/crash), tyre smoke on hard braking, speed lines at high speed, coin sparkle, confetti (race finish /
   achievement), skid marks (pooled decal strips). `FX.burst(type, pos, opts)`; `FX.shake(amount, seconds)` exposes
   `FX.shakeOffset` (THREE.Vector3) that W4's camera adds every frame.

## Acceptance
* `w08-audio-fx.json`: trigger every event, assert the audio graph exists and no errors, screenshots of bursts.
* Report: list of sounds with how each is made; draw calls added by FX (≤ 2). `contracts` green dev + APK; `smoke` 0 errors.
