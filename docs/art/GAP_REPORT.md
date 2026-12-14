# GAP REPORT (W9 Visual Director, round 2) — reference vs our game, state of the W9 worktree on main 7e1b1a7 + W9 changes
Boards: docs/studio/shots/W09/r2-board-A-E-F.jpg (A, E, F), r2-board-B.jpg. Ours are rendered in the W10 kit showcase (4000,4000)
with a free camera; the rider is not in the frame (W4 chase cam is not on in that scenario). Framing C (tailwhip) cannot be produced yet (no whip in the kit scene).
Already closed this round: palette of ramps/rails/concrete/steel (orange wood vs charcoal vs signal red now match), Classic Park re-dressed (no more parking lot), calibrated light.

## A — drop-in from the tower overlooking the park
1. [W2] No mountains: the reference horizon is a snow ridge 1.5-4 km away, 300-900 m high (snow above 55 %, grey rock base, pine foothills, #F4F6FA / #7D7F86). We show a flat grey ground edge. Fix: mountain ring mesh, vertex colours, `rock_mountain` + `snow` MATS, hazeFar to 3500, camera far >= 4500 (W4).
2. [W2] Ground is an endless flat plane with no valley: reference has pine forest ring, dry golden hills (`grass_dry` #B8A06A) and a turquoise lake (`water_lake`) visible below the tower. Fix: terrain skirt at -6 m with grass_dry, lake plane 120x80 m.
3. [W10] Pines: black-green near-silhouettes with white flecks; reference pine is #2F4A2E with warm lit side. Fix: pine_hi foliage vertex colours x1.5 brighter on the sun side, remove the white speckle (backface/normal artefact).
4. [W2] Park density: reference has about 14 obstacles in the first view (ledges, rails, stairs, ESP logo on the concrete). Ours shows 3 qp banks + 2 kickers. Fix: place ledge_red/stairs_set/rails in the roll-out zone, ESP ground decal 12 m wide.
5. [W3/W11] Rider is 35-40 % of frame height in the reference; check once the chase cam shows him (not visible in this board).

## B — riding up the quarter-pipe bank
1. [W4] Camera is level and far; the reference looks up the wall with the sky above it (pitch +12..18 deg on the slope, rider 40 % height). Fix: pitch follows surface normal.
2. [W10] Wood is correct in colour but the coping/deck edge is a thin grey line; reference has a clearly visible #8C9095 steel coping 6-8 cm round and a charcoal #3B3D42 side wall 20 cm thick at the bank ends. Fix: thicker coping tube r=0.04, wall panels visible from the front.
3. [W9 done / W4] Concrete in the foreground reads cool and dark (#80858B); reference is warmer #A7A6A3 lit. Fix W4: `warmth` .35 in post (not implemented), W9 will lift plaza K .82 -> .9 if boss agrees.
4. [W4] Motion blur on near ground missing (reference blurs lower 25 % of the frame at speed). Fix: directional blur strip, 6 px at 16 m/s.
5. [W10] Seam lines on wood are good, but there is no wheel-polish gradient at the transition; optional vertex colour darken at the flat bottom.

## C — tailwhip air
1. [W11] Deck orbit around the headtube, wide straddle (see anim strips). 2. [W4] Camera holds, whip follow +4 deg FOV. 3. [W4] Sky behind the rider: reference zenith #2F6FC0 is deeper (ours is washed by big white clouds; cloud coverage should be ~25 %, W4 sky dome `cloudAmount` .35). 4. [W2] Background must show the mountain ridge behind the rider (see A1). 5. [W8] Contact shadow below the rider at 30 % opacity even in the air (soft blob, 1.2 m).

## D — plaza ledge
1. [W10] ledge_red is a flat grey box with a hairline red top; reference box is concrete with a 12 cm red angle-iron edge on the top front (paint_red, 12x12 cm), and visible joint lines every 3 m on the top. Fix: widen the red edge, UV the box top with `concrete_plaza` (tileM 3).
2. [W10] Ledge sides are bare; add the charcoal footer plate (ramp_side, 10 cm).
3. [W9] Ground joints are right, add faint rubber/wheel streaks and one oil stain decal near ledges (W9 R3).
4. [W2] Add manual pad (+10 cm, 3 m) and stairs flanking the ledge as in the reference.
5. [W4] Shadows: reference shadows are long and soft-blue; sun 40 deg but shadow tint missing (`shadowTint` unused by renderer).

## E — stair-rail grind with sparks
1. [W10] Stairs: the reference has 6-7 visible wooden treads #9A5A2E with darker risers; ours is a solid grey block with no treads in the board (stairs_set top-down only). Fix: confirm the stair_wood UV on treads and add riser darkening.
2. [W10] Handrails are thin and short; reference rails are 5 cm tubes, red, with 3 posts every 1.4 m and visible mounting plates.
3. [W8] Sparks: yellow-white at contact, 12 particles, 0.25 s, plus glow sprite. 4. [W11] Crouched grind pose over rail. 5. [W4] Speed blur + depth of field on the background (far blur) not present.

## F — ride under the arch
1. [W10] truss_arch: thin red tubes; reference truss is a 40 cm square lattice with two big red end columns (1 m) and a dark sign face with the logo. Ours reads as a light frame: thicken chords to 8 cm, add column bases.
2. [W2] No grandstand/tent detail depth: tent roofs are tiny; reference tents are 6x6 m with red-white stripes.
3. [W10] LED screen is small and low; reference screen is 8x4.5 m, bright content (emissiveIntensity 1.25 is right).
4. [W4] Banners: white, flat. Use `MATS.tinted('fabric_banner', 0xD3202A / 0x2F6FC0)` and 2 sway motions. 5. [W2] Sky/balloons are good; add pine density behind the arch (3 rows, 2-14 m tall).

## TOP 10 (ranked)
1. Mountain ring + snow (W2, A1)  2. Valley: golden hills, lake, forest ring (W2, A2)  3. Obstacle density/line in the plaza + ESP ground logo (W2, A4)
4. Camera pitch on ramp slope and 38 % rider size (W4, B1)  5. Warm light grade: warmth/shadowTint/saturation post (W4, B3/D5)
6. Truss arch + red end columns, thicker rails and coping (W10, F1/E2/B2)  7. Ledge red angle-iron edge + concrete top UVs (W10, D1)
8. Pine foliage colour (W10, A3)  9. Sky: deeper blue, fewer clouds (W4, C3)  10. Motion blur lower band + grind sparks (W4/W8, B4/E3)
