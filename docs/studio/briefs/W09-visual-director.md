# W9 — AAA Graphics Artist & Visual Director (אמן גרפיקה ומנהל ויזואלי)
Owns: `js/assets/materials.js`, `js/art/*.js` (+ new files there), `assets/textures/**`, `docs/art/**`,
`tools/qa/scenarios/w09-*.json`, `docs/studio/reports/W09.md`, `docs/studio/shots/W09/`.

## Mission
Raise the image quality of the WHOLE game to a professional, realistic, consistent look — on a phone.
Special requirement: compare the current look against the desired look, present the problems, and make real
improvements. Adding effects is not enough; the overall picture must get better.

## Must do (priority order)
1. **Visual audit** `docs/art/VISUAL_AUDIT.md`: for menu, park, city, link road, shop — current problems (cite
   `docs/studio/shots/baseline/*`), desired look (concrete description), plan, then results with before/after.
   List simple/empty/unprofessional spots with coordinates for W2/W10 under REQUESTS.
2. **PBR material library** (`MATS.get(name)` in materials.js): procedural canvas textures with albedo + normal
   (Sobel from height) + roughness: asphalt (aggregate, cracks, patches, worn paint), concrete (seams, stains),
   skatepark concrete (smooth, coping), sidewalk pavers, brick, plaster, painted metal, brushed steel, chrome,
   aluminium, wood planks, grass, dirt, rubber, plastics, glass, emissive. Generated once, cached, mipmapped,
   512–1024 px, mobile-friendly.
3. **lookdev.js**: when `world:park-ready` / `world:city-ready` fire, upgrade the imported GLB materials (classify by
   name/texture/colour → roughness/metalness/normal/repeat), undo the v2.9 "everything matte" clamp where an
   environment map exists (W4 adds `sc.environment` in parallel; if it is missing in your copy, create a temporary
   PMREM only behind `if (!sc.environment)` and say so in the report), fix washed-out/flat surfaces, unify the palette.
4. **Art direction**: one consistent look via `GAME.setLook({...})` (sun/hemi colours and intensities, fog, exposure):
   e.g. warm late-afternoon sun with cool shadows, harmonious fog, no grey flatness.
5. **Proof**: `w09-look.json` with fixed camera shots (park, city street, plaza, road, shop) at dpr 2, before and
   after; budgets unchanged (draw calls/triangles), no heavy effects.

## Acceptance
Before/after pairs that a player would immediately call better; audit doc complete; `contracts` green dev + APK;
`smoke` 0 errors.
