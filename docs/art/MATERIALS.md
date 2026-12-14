# MATS — material library (W9)

`MATS.get(name)` returns ONE shared `THREE.MeshStandardMaterial` per name (never mutate; clone or use `MATS.tinted`).
Textures are procedural canvases, generated lazily on first use and cached (albedo sRGB + Sobel normal + roughness in G),
mipmapped, anisotropy 4 (round 2) / 8 (round 1), 256-512 px. `MATS.texBytes()` = GPU bytes allocated so far.
Other API: `MATS.tileM(name)` metres per texture repeat; `MATS.tinted(name, hex)` cached clone sharing textures;
`MATS.detail(kind)` shared detail maps for imported GLB materials; `MATS.names()`.

## UV convention for the round-2 materials (W2 / W10 geometry)
Give geometry UVs in **world metres divided by `MATS.tileM(name)`** and leave `texture.repeat` at 1.
Default tile = **2.44 m (two 1.22 m plywood sheets)**, so `uv = metres / 2.44` makes seams fall every 1.22 m on both axes.
Exceptions (match W10's `PROPS.kit.TILE`): `coping_steel`, `paint_red`, `stair_wood`, `steel_galv` 1 m; `concrete_plaza` 3.0 m (one expansion joint per tile border = every 3 m), `led_screen` 1 (the picture covers the
whole screen, UV 0..1, clamped), `pine_needles` 1.5, `rock_mountain` 6, `snow` 4, `grass_dry` 4, `water_lake` 8.
Direction: wood grain, brushing and stair boards run along **U**. For a quarter pipe put U along the ride direction.

## Round-2 recipes (reference palette)
| name | look | albedo | rough / metal | tex | notes |
|---|---|---|---|---|---|
| `ramp_wood` | orange-brown Skatelite/plywood, 2x2 sheets per tile | #C2652A, lit #D47A3A, seams #8C4A20 (groove + soft bevel highlight) | .6 (map .5-.9) / 0 | 512, 2.44 m | fine grain along U, per-sheet tone, screws every ~19 cm on sheet edges, faint wheel scuffs (lighter and darker streaks) |
| `ramp_side` | charcoal painted side panels | #3B3D42 | .6 (map .42-.85) / .25 | 512, 2.44 m | seams every 1.22 m, bolt rows every ~15 cm with highlight dome, sparse paint chips |
| `coping_steel` | polished brushed steel | #8C9095 | .3 (map .22-.42) / .85 | 256, 1 m | brushing along U, hairline scratches, envMapIntensity 1.3 |
| `paint_red` | signal red, slightly glossy | #D3202A | .38 (map .3-.62) / .05 | 256, 1 m | orange-peel normal, chips and scratches showing grey metal (edge wear) |
| `concrete_plaza` | smooth trowelled light concrete | displays as #A7A6A3, joints #8E8D8A (albedo = hex x 0.82, because the calibrated sun lifts it back; do NOT tint it darker) | .85 (map .72-1) / 0 | 512, **3.0 m** | joint on the tile border (every 3 m both ways) with soft shadow, big soft stains, fine aggregate, 2 hairline cracks |
| `stair_wood` | stained treads | #9A5A2E | .65 / 0 | 512, 1 m | 5 boards per tile (20 cm), dark gaps, grain along U |
| `steel_galv` | galvanised scaffold steel | #B6BBC1 | .45 / .8 | 256, 1 m | spangle cells (7x7 per tile), envMapIntensity 1.3 |
| `fabric_banner` | white cloth, tint with `MATS.tinted` | ~#ECECEC | .92 / 0 | 256, 2.44 m | 4 px weave (3.8 cm thread), soft folds |
| `led_screen` | dark glossy panel + emissive picture | #0C0D13 | .14 / .35 | 256 + emissive 512x256, UV 0..1 | emissive = ESP gradient + wordmark with LED pixel grid, emissiveIntensity 1.25 |
| `pine_needles` | conifer foliage | #2F4A2E (+-) | .9 / 0 | 256, 1.5 m | needle strokes in 3 greens, vertexColors = true (kit geometry always has a colour attribute) |
| `rock_mountain` | grey strata rock | #7D7F86 | .95 / 0 | 512, 6 m, vertexColors = true | horizontal strata, cracks, slight warm bands |
| `snow` | fresh snow | #F4F6FA | .62 / 0 | 256, 4 m | bluish drift shading, sparkle specks |
| `grass_dry` | golden dry grass | #B8A06A | 1 / 0 | 256, 4 m | streaks + clumps |
| `water_lake` | turquoise lake | #4FB3BF | .07 (map .04-.14) / .05 | 256, 8 m | opaque, tileable ripple normal (6 sine sums + fbm), envMapIntensity 1.5 |

## Round-1 recipes (unchanged)
asphalt, road_marking, concrete, sidewalk/paver, brick, plaster, metal_painted, steel, chrome, aluminium, metal_plate,
wood_planks, grass, dirt, rubber, plastic_black, plastic_white, glass, emissive_warm, paint, curb_paint, skatepark_concrete.
Their `texture.repeat` is baked into the material (v2.9 convention, first user wins).

Roughness note: three multiplies `material.roughness` by the roughness map (G). Round-2 materials keep `material.roughness = 1` and the map carries the real range, so the values in the table are the final ones.
