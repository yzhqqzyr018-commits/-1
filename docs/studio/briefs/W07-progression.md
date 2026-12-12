# W7 — Progression Developer (מפתח התקדמות)
Owns: `js/progression/*.js` (+ new files there), `tools/qa/scenarios/w07-*.json`, `docs/studio/reports/W07.md`.

## Mission
A rewarding, safe progression loop: money, scooters, upgrades, XP/levels, achievements, saving.

## Must do (priority order)
1. **Versioned save** `localStorage['esp3.save']` = `{version, cash, xp, level, owned, equipped, upgrades, achievements,
   stats, daily}` with migration from v2.9 (`localStorage.g` = `{c,l,o,e}`; keep `bestRace` readable), corruption-proof
   (try/catch + defaults), autosave + save on `visibilitychange` hidden. Never lose a v2.9 player's cash/scooters.
2. **Catalog** of 5 scooters: `classic` CITY RIDER, `blaze` BLAZE X, `volt` VOLT, `atlas` ATLAS, `phantom` PHANTOM —
   price, unlock level, base stats `{topSpeed, accel, handling, jump, spin}`, names/descriptions EN+HE.
3. **Upgrades** per scooter: motor, battery, tyres, suspension × 5 levels, costs, effect on stats.
   `GAME.vehicle` = base + upgrades for the equipped scooter (W1 physics reads it). Migrate v2.9 global tuning
   (`S.lvl`) into motor levels of owned scooters.
4. **XP & levels**: XP from `reward.xp` + distance ridden, level curve, `levelup` event, unlocks.
5. **Achievements** ≥ 20 (first jump, 360, backflip, 1 km, 80 km/h, 100 coins, race gold, buy a scooter, all scooters,
   combo ×5, …) with `achievement {id, name}` events.
6. **Economy**: `reward` → cash/XP (the ONLY place cash changes), crates (keep), daily first-ride bonus, sane prices.
7. **Stats**: distance, top speed, air time, tricks landed, crashes, play time.
8. **API for W5**: `PROG.catalog()`, `PROG.upgrades(id)`, `PROG.buyUpgrade(id, part)`, `PROG.level`, `PROG.xp`,
   `PROG.xpToNext`, `PROG.achievements()`, `PROG.stats`, `PROG.resetAll()` — document in the file header.

## Acceptance
* `w07-progression.json`: put a v2.9 save in `localStorage.g`, `location.reload()`, assert migration; buy, equip,
  upgrade flows; `GAME.vehicle` changes measurable top speed; achievements fire; reward pays exactly once.
* `contracts` green dev + APK; `smoke` 0 errors.
