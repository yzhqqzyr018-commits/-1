# W5 — UI/UX Designer (מעצב ממשק משתמש)
Owns: `index.html` (everything outside other workers' `[Wn]` blocks), `css/**`, `js/ui/**`, `js/gameplay/input.js`,
`img/**` (except `img/shop-*.png`), `assets/ui/**`, `assets/fonts/**`, `tools/qa/scenarios/w05-*.json`,
`docs/studio/reports/W05.md`, `docs/studio/shots/W05/`.

## Mission
A professional mobile game UI in Hebrew and English: splash/loading, menus, HUD, controls, shop, settings, pause.

## Must do (priority order)
1. **Splash + loading screen** with real progress (`GAME.loading` / `loading` event), a logo that is not cut off
   (v2.9 shows "E-SCOOTE"), tips.
2. **Main menu** redesign: Free Ride · Missions/Modes · Garage (shop + upgrades) · Settings · Profile/Achievements.
   Works from 16:9 to 21:9, safe areas (`env(safe-area-inset-*)`), 915×412 up to 2400×1080.
3. **HUD**: declutter (Crates/Tuning/My Rides/Race Start/Reset move into pause/garage/modes), speedometer + ride mode,
   cash, a score/combo area (listen to W6 `score`), a mode/race slot `#hud-mode` for W6, minimap polish, toast style
   for `pop()`.
4. **Touch controls**: ergonomic thumbs layout, reliable multi-touch, pressed states, size/opacity from settings,
   haptics (`navigator.vibrate`, `GAME.settings.vibration`), a **TRICK button for `k.x`** (new), every `k` key reachable.
5. **Pause menu** (`GAME.setState('pause')`, resume/restart/settings/menu) and **Settings** screen for every
   `GAME.settings` key (quality, sfx, music, mute, sensitivity, controls size/opacity, language EN/HE with RTL,
   show FPS, camera shake, vibration, reset progress with confirmation).
6. **Garage/Shop**: scooters from `PROG.catalog()` with a live 3D preview (`SCOOTERS.build(id)`), stat bars, buy/equip,
   upgrades (W7 adds `PROG.upgrades(id)` / `PROG.buyUpgrade(id, part)` in parallel — feature-detect).
7. **Modes/Missions screen** from `MODES.list()`, **results screen** (`mode:end`, `race:finish`), **achievements**
   (`PROG.achievements()` when present) — all feature-detected, they arrive in parallel.
8. **Fonts**: bundle a Hebrew-capable OFL font (Rubik/Heebo woff2 from the shared npm folder) under `assets/fonts/`
   and load it with `FontFace` + `GAME.assets.arrayBuffer` (CSS `url(assets/…)` does not work in the APK).
9. **World map**: keep it accurate to the 3D world (W2 builds the real park↔city road in parallel).
10. UI sounds: call `AUDIO.ui('click')` if it exists (W8).

## Acceptance
* Screenshots at 915×412 dpr 1, 1600×720 dpr 2, 2400×1080 dpr 2.6, English + Hebrew (RTL): menu, HUD, pause,
  settings, shop, modes, results.
* `w05-ui.json` taps every control and asserts the matching `k` key / screen state; no overlapping elements.
* `contracts` green dev + APK; `smoke` 0 errors (keep `#go` = FREE RIDE working — the harness uses it).
