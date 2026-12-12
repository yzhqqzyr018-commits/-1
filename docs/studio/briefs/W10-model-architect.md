# W10 — Senior 3D Model Architect & Asset Quality Inspector (ארכיטקט מודלים ומבקר איכות)
Owns: `js/assets/gltf-lite.js`, `js/assets/props-lib.js`, `js/props/**` (new), `models/*.glb`, `tools/models/**`,
`docs/models/**`, `tools/qa/scenarios/w10-*.json`, `docs/studio/reports/W10.md`, `docs/studio/shots/W10/`.

## Mission
Inspect every model, replace weak ones safely with better ones, build the prop library, and make the assets fast.
**Never delete a model before checking where the game uses it; replace safely and verify all systems still work.**

## Must do (priority order)
1. **Model audit** `docs/models/AUDIT.md`: every model (the 4 GLBs per mesh/material/texture; procedural models in
   `js/world/legacy-props.js`, `js/world/*.js`, fallback scooter/rider) rated 1–10 for geometric quality, realism,
   material quality, world fit, visual quality, performance → keep / improve / replace, with where it is used.
2. **GLB optimisation** (`tools/models/`, Node + `@gltf-transform/*` + `meshoptimizer` + `sharp` from the shared npm
   folder `/tmp/claude-0/s/756969670203/scratchpad/npm`): weld+index `rider.glb` (55k tris but 166k verts) keeping
   the skin, simplify the over-detailed scooter bolts (`Bolt.005` 25k tris, `Bolt.002` 9k), resize/recompress
   textures (JPEG where no alpha, ≤ 1024, 2048 only for hero), dedupe. Output must stay loadable by `gltf-lite.js`
   (no Draco/meshopt compression unless you add a decoder). Replace a `models/*.glb` only after before/after
   screenshots look the same and all scenarios are green.
3. **Loader** (`gltf-lite.js`): fix the 87× "Texture marked for update but image is undefined" warnings; give
   SkinnedMesh materials `skinning = true` (clone if shared with static meshes — W11 also guards this at runtime,
   both must be idempotent); keep emissive/clearcoat support.
4. **Prop library** (`PROPS.register/make/instance/footprint`): implement every promised type in `props-lib.js` /
   `js/props/*.js` with real modelled detail (tapered lamp poles with arms + emissive heads, slatted benches with
   cast sides, layered tree canopies — not single spheres, cars with shaped bodies, glass, wheels and lights, …),
   shared materials (use `MATS` when present), 2-level LOD, instancing, footprint/collider data for W2.
5. **Safe replacement plan** for weak legacy props (they live in W2's files): list exact swaps in the audit and under
   REQUESTS; prove the new prop works in the gallery before W2 swaps it.

## Acceptance
* `w10-props.json`: a prop gallery (spawn every type in a row in the park via eval) — screenshots.
* Size/vertex/triangle table before→after for every optimised GLB; APK size before→after; loader warnings gone.
* `contracts` green dev + APK; `smoke` 0 errors; rider still animates (bones intact).
