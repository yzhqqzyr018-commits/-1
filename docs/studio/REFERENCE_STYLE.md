# Reference style target — "Summit Park" upgrade (Director, 2026-12-13)

The owner sent two reference videos showing the exact style, graphics, animation, models and gameplay he wants.
**Adapt, don't copy:** no logos, names, layouts or assets from any existing game or real brand. Our park is
"ESP Summit Park", our branding is ESP / E-SCOOTER PARK. The reference frames stay OUT of the repo
(workers can view them at `/tmp/claude-0/s/756969670203/scratchpad/reference/`, see the end of this file).

## 1. What the videos are

- Both files hold the **same 19 s gameplay clip** of a third-person freestyle (stunt) scooter game:
  video 1 is 576×1024 portrait; video 2 is the same clip re-exported at 960×540 (16:9, stretched).
  Every frame matched (mean difference 0.3/255 at 64×64). The owner wants this look in **landscape on his phone**.
- Audio: an energetic hip-hop/trap track at **≈136 BPM**. A vocal intro (0–8 s) leads into a full-beat drop at about 8 s,
  roughly 3 dB louder. No UI sounds are audible.
- Shot list:
  - drop-in from a high wooden deck overlooking the whole park;
  - roll down a long ramp;
  - a bank of three tall quarter pipes, ridden up the wall;
  - a big air with a tailwhip;
  - landing back into the transition;
  - carving across the plaza;
  - a hop onto a ledge and a stall;
  - a rail grind down a stair set, with sparks at the contact point;
  - a ride out under a red truss gate.

## 2. What the owner loves (what we must reach)

1. **A big, dense, purpose-built action-sports park** where every obstacle flows into the next (a "line").
   - Tall wooden quarter pipes come in modular banks of three, with decks behind at lip height.
   - There is a high start tower with a roll-in, plus a spine/box jump.
   - The concrete plaza has ledges, manual pads, stair sets with handrails, and flat rails.
2. **Strong, readable art direction.** The palette is orange-brown wooden ramp surfaces, light-grey concrete,
   signal-red accents (every rail, box edge, coping on concrete and steel structure), dark charcoal ramp sides and
   steel, deep blue sky, and white snow-capped mountains. Orange against blue is the signature contrast.
3. **A spectacular setting.** A mountain valley with huge snowy peaks, pine forests, dry golden hills and a turquoise
   lake. Hot-air balloons hang in the sky. Event dressing includes scaffolding towers with spotlights, an LED screen,
   banners and flags, tents and a red truss arch gate.
4. **Cinematic third-person camera.** It is close behind the rider, who fills about 35–40 % of the frame height. It sits
   just above head height and tilts up with the ramp, so going up a quarter pipe you see the wall and the sky.
   - Speed is shown by motion blur on the near ground, and the background has a slight depth of field.
   - Soft contact shadows sit under the rider.
5. **Believable athletic animation.**
   - The riding stance is low, with knees bent and hips back. The chest sits over a waist-high bar and the arms are bent.
   - The rider kick-pushes, pumps through transitions, and tucks the knees in the air.
   - In a tailwhip, the deck orbits 360° around the headtube while the legs straddle wide, then both feet catch it.
   - Landings are absorbed deeply.
   - In a grind, both feet are on the deck, the body crouches over the rail and the eyes look down it.
   - In a ledge stall, the body leans over the ledge.
6. **A real stunt scooter and a styled rider.**
   - The scooter has a narrow matte-black deck, a one-piece T-bar at hip height, black grips and small wheels with
     **teal cores**.
   - The rider wears an oversized white hoodie with charcoal raglan sleeves and hood, relaxed beige pants, white low
     sneakers and a dark cap.
7. **Clean screen.** No clutter: the game image dominates, and trick names pop briefly.
8. **Flow gameplay.** Speed is carried from obstacle to obstacle. Quarter-pipe airs come back down into the same ramp,
   grinds snap on, and stalls and drop-ins are possible. The rider pumps to gain speed.

## 3. Our adaptation — targets per area (measurable)

### World (W2) — "ESP Summit Park", the new flagship zone and the default FREE RIDE spawn
- **Location:** a free area of at least 170×170 m. The existing S-Mart park stays as "Classic Park"; nothing that
  works is deleted.
- **Layout.** The line must be rideable without stopping:
  - a start tower (6–8 m deck) with a roll-in;
  - a run-out onto a bank of three quarter pipes (3.2–4 m tall, R ≈ 3 m) with a deck behind;
  - a spine or box jump;
  - the plaza: at least 2 ledges with red edges, a manual pad, 2 stair sets of 5–7 steps with red handrails,
    2 flat rails and 1 kinked rail;
  - a mini ramp / half pipe;
  - 1 big kicker gap.
- **Dressing:**
  - the ESP ground logo painted on the concrete;
  - a red truss arch gate;
  - 2 scaffolding towers with spotlights;
  - an LED screen frame;
  - a line of banners and flags;
  - 2 event tents;
  - a grandstand;
  - a dense pine-forest ring;
  - a turquoise lake;
  - 2–3 hot-air balloons (our colours).
- **Backdrop (visible from everywhere):** a ring of large snow-capped mountains, 1.5–4 km away and 300–900 m high, with
  snow above about 55 % of their height, a rocky grey base and pine-green foothills. They are drawn as cheap low-poly
  meshes with vertex colours and are hazed by distance.
- **Ride surfaces** go through the new analytic `GAME.world.addSurface` contract (engine.js). H(x,z) must fold in
  `GAME.world.surfaceAt(x,z)`, which keeps transitions smooth.
- Register rails (handrails, ledges, box edges, coping) with `addRail` and solid parts with `addCollider`.
- Add spawns: `summit` at the top of the start tower, and `summit-plaza`.

### Ramp kit v2 (W10) — `js/props/skate.js` + `props-lib.js`
- **New types, all with LOD and 2–6 draws each:**
  - `qp_wood`: modules of 1–3; with deck, steel coping and charcoal side panels.
  - `halfpipe`.
  - `rollin_tower`: deck, stairs or ladder, and scaffolding legs.
  - `spine`, `kicker_wood`, `bank`.
  - `ledge_red`: a concrete box with a red angle-iron edge.
  - `hubba`, `manual_pad`.
  - `stairs_set`: wooden-look treads with red handrails, flat or kinked.
  - `rail_flat_red`, `rail_kinked_red`.
  - `truss_arch`, `scaffold_tower` (with lamp heads), `led_screen`, `banner_pole`, `event_tent`, `grandstand`,
    `balloon`.
  - `pine_hi`: a better conifer with 3 LODs.
- **Materials.** Wood ramps show plywood/Skatelite panel seams about every 1.22 m and fine grain. Concrete has
  expansion joints every 3 m and soft stains. Red paint is slightly glossy with worn edges.
- **New API**: `PROPS.physics(type, x, z, rot, groundY, scale, opts)` returns `{surfaces:[], colliders:[], rails:[]}`
  in world space, in the engine.js formats.
  - Surfaces carry analytic `heightAt`; quarter pipes, half pipes and spines also carry the `tr` transition block.
  - The visual mesh and the physics description must match within 2 cm.

### Look (W9) + Rendering/camera (W4)
- **Sky:** zenith #2F6FC0 down to horizon #A9CBE8, with soft cumulus clouds. Never pale grey.
- **Sun:** warm white #FFF1DC, about 40° elevation, crisp but soft-edged shadows. The shadow camera stays tight
  around the rider, so contact shadows read.
- **Fill:** bluish hemisphere fill. ACES filmic tone mapping, saturation about +10 %, warm highlights and cool shadows.
- **Aerial perspective:** only far away, towards #B9CFE6 (the mountains read blue-white). Near fog must not
  wash out the park.
- **Palette:**

  | Element | Colour |
  |---|---|
  | Ramp wood | #C2652A (lit #D47A3A, seams #8C4A20) |
  | Coping | #8C9095, metallic |
  | Ramp sides | #3B3D42 |
  | Concrete | #A7A6A3 (joints #8E8D8A) |
  | Accent red | #D3202A |
  | Stair treads | #9A5A2E |
  | Pine | #2F4A2E |
  | Dry grass | #B8A06A |
  | Snow | #F4F6FA |
  | Rock | #7D7F86 |
  | Lake | #4FB3BF |

- **Chase camera (W4):**
  - Distance 3.2–3.8 m behind the hips; height about 1.7 m above the deck. The look target is 1 m ahead at chest
    height.
  - Rider about 35–40 % of the frame height in landscape.
  - Vertical FOV 62° at rest, rising to +8° at top speed.
  - Pitch follows the ground slope under the rider, so on a quarter pipe the camera looks up the wall. In the air it
    holds, then eases.
  - Low lag. It never clips into ramps or walls (check it against H and surfaces). A short "whip" follow on trick
    rotations.
- **Post (W4)**, cheap enough for Android, with each effect able to be turned off by the quality setting:
  - speed-based directional blur on the lower screen edge, or speed lines;
  - vignette;
  - optional far depth of field on High.
- The Low quality setting keeps 60 fps-class cost.

### Gameplay (W1) — transition ("vert") physics
- On surfaces with a `tr` block, speed converts along the curve: a vertical wall turns all speed into height.
- At the coping, the rider launches **straight up**. Horizontal velocity across the wall is removed; the component
  along the coping is kept.
- The rider comes back down into the same transition and lands forward with an automatic 180° "revert"; spins still
  add on top.
- Drop-in from decks.
- Pumping: pressing down (brake + throttle, or a dedicated input) at the bottom of transitions gains speed.
- Stalls: stopping on a ledge or coping with low speed holds a pose until the next input.
- Rails: snap-on grinds work on all kit rails, including kinked ones. Emit `grind:start/end` with
  `{kind, x, y, z}` so FX can put sparks at the contact point.

### Animation (W11)
- Low athletic stance by default:
  - knees about 30°, hips back, chest over the bar;
  - hands at hip height on a T-bar, elbows bent and out;
  - the head looks toward travel or the landing.
- **Kick-push:** below about 8 km/h, or while accelerating from rest, the back foot pushes in 2–3 strides.
- **Pump:** compress at the bottom of a transition, extend up the wall.
- **Air:**
  - tuck at the apex.
  - Tailwhip: the deck orbits 360° around the headtube axis (true scooter-part rotation, not a pose). The legs open
    into a wide straddle, then both feet catch the deck.
  - Barspin: the bar and fork spin 360° around the headtube while the deck stays.
  - Combos (whip + 180, double whip).
- **Landing:** a 0.2–0.3 s deep absorb.
- **Grind:** both feet on the deck, crouched, body over the rail, slight lean, arms extended, eyes down the rail.
- **Stall:** weight forward over the ledge.
- **Drop-in:** lean forward, then compress.

### Models (W3)
- Rider outfit **"Street"** becomes the default look:
  - oversized white hoodie body with charcoal raglan sleeves and hood, and a ribbed hem;
  - relaxed beige pants with folds;
  - white low sneakers;
  - a dark cap, worn forward.
- The helmet outfit stays as an option. Skin tone is selectable.
- New scooter **"ESP Pro Stunt"**, an electric stunt scooter:
  - narrow matte-black deck (about 12×50 cm) with grip tape, and an integrated headtube;
  - one-piece satin-black T-bar with its top at about 0.85 m, black grips with bar ends, and a compact clamp;
  - 110 mm solid-core wheels with **teal cores**;
  - a slim battery under the deck, a small rear hub motor and a thin LED strip.
- Its deck, bar/fork and wheels must be separate nodes, so W11 can whip and barspin them.

### UI (W5)
- Clean screen in play:
  - the speed readout is small;
  - trick buttons are contextual: shown only when they can be used, or folded into gestures and one TRICK button;
  - the top-bar menu buttons collapse into the pause menu.
- Trick and combo popups sit top-centre for about 1.2 s with the combo score, then fade.
- Controls opacity is about 0.45 by default.

### FX/Audio (W8)
- **FX:**
  - bright yellow-white grind sparks with a small glow at the contact point;
  - dust puffs on concrete landings;
  - wood-ramp landing thuds.
- **Rolling sound per surface:** a hollow rumble on wood, a gritty roll on concrete, a metal screech while grinding.
- **Music:** an original 130–140 BPM drum-driven beat. It plays an intro and builds to a drop when the rider is
  moving, and gains layers with the combo multiplier.

### Modes (W6)
- Summit Park session goals: 2-minute score attack, "lines" (hit 3–5 named obstacles in order), collectible letters
  E-S-C-O-O-T-E-R, and gap names (e.g. "Tower Drop", "Plaza Rail").

## 4. Director acceptance (side-by-side)

The boss renders our game at the reference framings and compares them with the reference frames:
- **A:** drop-in from the tower overlooking the park;
- **B:** riding up the quarter-pipe bank;
- **C:** a tailwhip air;
- **D:** a plaza ledge;
- **E:** a stair-rail grind with sparks;
- **F:** riding under the arch.

Work is accepted only if each pair clearly reads as the same class of game: the same palette and lighting mood,
the same camera feel, a believable pose, and no placeholder or flat-shaded boxes. Budgets stay hard:
- park ≤ 160 draw calls; city ≤ 200;
- ≤ 450k triangles visible;
- APK heap ≤ 300 MB.

## Reference frames (scratchpad only — never copy into the repo)
- `/tmp/claude-0/s/756969670203/scratchpad/reference/BOARD-keyframes.jpg` — 8 key frames:
  1. drop-in overview
  2. quarter-pipe bank
  3. riding to the bank
  4. tailwhip air over the plaza
  5. ledge stall
  6. stair-rail grind with sparks
  7. kinked rail
  8. plaza ride-out
- `/tmp/claude-0/s/756969670203/scratchpad/reference/anim-0to4.jpg`, `anim-6to10.jpg`, `anim-11to15.jpg` — 6 fps
  motion strips (tailwhip, quarter-pipe ride, ledge hop and stall, stair-rail grind).
- `/tmp/claude-0/s/756969670203/scratchpad/reference/v1hd/f01.jpg … f19.jpg` — one full-resolution frame per second.
