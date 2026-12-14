# GAME.look keys (W9, round 2) — reference-driven global look

Owner: W9 (values, `js/art/lookdev.js`). Renderer side: W4 (`js/core/render.js`, post). Everything is set with
`GAME.setLook({...})` and read from `GAME.look`; the `'look'` event fires on every change.
`LOOKDEV.skyCanvas(look, w, h)` paints the sky (equirect, sphere UV `u = phi/2pi`, `v = 1 - theta/pi`) so W4 can reuse it.

## Mood
Orange wood against a deep blue sky. Warm white sun about 40 degrees up, cool bluish fill, ACES filmic, +10 % saturation,
warm highlights / cool shadows. Haze exists only FAR away (mountains read blue-white); near fog never washes out the park.

## Keys
| key | value | who applies it | meaning |
|---|---|---|---|
| `exposure` | 1.0 | W4 (`applyLook`, already) | ACES exposure |
| `sunColor` / `sunIntensity` | 0xFFF1DC / 1.7 | W4 (already) | warm white key light |
| `sunElevation` / `sunAzimuth` | 40 / 60 (deg) | **new**; fallback in lookdev mutates `SO` (render.js) unless `RENDER.lookSun=true` | sun direction; `SO = 66 * (cosE sinA, sinE, cosE cosA)` |
| `hemiSky` / `hemiGround` / `hemiIntensity` | 0x7FA8E0 / 0x94805F / .5 | W4 (already) | bluish fill from the sky, warm bounce from the ground |
| `skyZenith` / `skyHorizon` / `skyGround` | 0x2F6FC0 / 0xA9CBE8 / 0xB9CFE6 | **new**; fallback in lookdev repaints `RENDER.sky.material.map` unless `RENDER.lookSky=true` | sky gradient (`horizon -> zenith` with `sin(elev)^0.6`) |
| `cloudAmount` / `cloudColor` / `cloudShade` | .55 / 0xFFFFFF / 0xC5D9EF | same | soft cumulus count, lit colour, underside colour |
| `hazeColor` / `hazeNear` / `hazeFar` | 0xB1CCE7 / 240 / 1700 | **new**; mirrored into `fogColor/fogNear/fogFar` so the v2.9 renderer works; fallback sets `sc.fog` unless `RENDER.lookHaze=true` | aerial perspective, linear. Camera far must be >= `hazeFar`; mountains at 1.5-4 km need `hazeFar` ~3500 (set it when they exist) |
| `fogColor` / `fogNear` / `fogFar` | = haze* | W4 (already) | legacy names, kept equal to haze* |
| `saturation` | 1.10 | **W4 post** | colour grade: `rgb = mix(luma, rgb, saturation)` after tone mapping |
| `warmth` | .35 | **W4 post** | split tone: highlights `+= warmth*(0.045, 0.012, -0.045)*luma^2`, shadows `+= warmth*(-0.02, 0.0, 0.035)*(1-luma)^2` |
| `contrast` | 1.06 | **W4 post** | `rgb = (rgb - .5) * contrast + .5` around mid-grey, after tone mapping |
| `shadowTint` | 0x2A3F66 | W4 (optional) | colour multiplied into the unlit side (cool shadows); the hemisphere light already gives most of it |
| `envIntensity` | 1.0 | W4 | scene.environment intensity |

## Flags W4 can set to take over from the lookdev fallbacks
`RENDER.lookSun`, `RENDER.lookSky`, `RENDER.lookHaze` (true = W4 applies that part itself, lookdev stops touching it);
`RENDER.lookGrade` (true = post grade implemented; informational).

## Fog vs near/far
Linear fog from `hazeNear` to `hazeFar`. At 240 / 1700 a thing 120 m away is untouched, 600 m is 25 % hazed, 1.5 km is 86 %.

## Calibration (why the intensities are low)
r128 non-physical lights: radiance = albedo * intensity * N.L, and three's ACES divides by 0.6 (x1.67 before the curve).
A sun of 3.4 over-exposed every procedural recipe (wood and concrete went white, steel glared). Calibrated so a flat lit
surface shows about its albedo hex: sun 1.7 (N.L .64 at 40 deg) + hemisphere .5 + env, exposure 1.0. Baked GLB albedos
(city, Classic Park) are darker, so lookdev multiplies their tint by `GAIN` 1.45.
