# W6 — Game Modes Developer (מפתח מצבי משחק)
Owns: `js/modes/*.js` (+ new files in `js/modes/`), `css/modes.css` (new, link it inside your block),
`tools/qa/scenarios/w06-*.json`, `docs/studio/reports/W06.md`, `docs/studio/shots/W06/`.

## Mission
Give the player goals: a real scoring/combo system, missions, stunt challenges, better races, more modes.

## Must do (priority order)
1. **Scoring (score.js)**: points per trick from W1 events (`land`, `trick`, `combo:end`, `wheelie`, `grind:*`,
   `crash`), variety bonus, combo multiplier ×1…×10 with a timer, landing bonus (clean/perfect), bank on landing /
   timeout, lose on crash. Emit `score` (HUD) and `reward {cash, xp, reason}` — W7 is the only one who pays.
   Keep payouts in the same range as v2.9 (Phase 0 code shows them).
2. **Missions (missions.js)**: ≥ 12 missions across park/city/new area (land a 360, backflip, tailwhip ×3, wheelie
   5 s, grind 3 s, reach 60 km/h, 20 coins in 60 s, stunt score 5,000 in 60 s, park→city time trial, …) with
   1–3 stars, rewards, persistence (`localStorage 'esp3.modes'`), `mode:start` / `mode:end` / `mission:progress`,
   `MODES.list()` data rich enough for W5's screen (title EN+HE, description, type, zone, stars, best, reward).
3. **Race**: real 3D checkpoint gates, next-gate arrow, lap/time/medal HUD in `#hud-mode` (create it if missing),
   gold/silver/bronze, ghost of your best lap (record at 10 Hz, replay with `SCOOTERS.build` + `RIDER.createNPC`).
4. **Coins**: proper coin model (rim, emboss, emissive), spin/bob, on the ground (not floating), trails along lines,
   `coin` event (W8 sparkles/sound).
5. **Stunt challenge** mode in the skatepark and a **time trial**; `MODES.lastResult` for the results screen.

## Acceptance
* `w06-modes.json`: start each mode with `MODES.start(id)`, drive progress (real riding + emitted W1 events),
  assert `mode:end` + `reward` events, screenshots of gates, coins, HUD.
* Economy sanity table in the report (cash per minute of normal play). `contracts` green dev + APK; `smoke` 0 errors.
