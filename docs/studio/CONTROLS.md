# E-Scooter Park 3.0 — Controls / שליטה

Owner: W1 (gameplay). Keyboard keys are for QA/desktop; every key has a touch button (W5).

## English

| Button (key) | On the ground | In the air |
|---|---|---|
| THROTTLE (W / Up) | accelerate (smooth ramp, per-mode: ECO gentle, SPORT normal, RACE punchy) | hold = level the scooter out -> **perfect** landings |
| BRAKE (S / Down) | progressive: tap = gentle, hold = stronger (full power after ~0.5 s) | **backflip** |
| LEFT / RIGHT (A D / arrows) | steer (turns tighter at low speed, carving at high speed) | **spin** 180 / 360 / 540 ... |
| JUMP (Space) | jump (also just after leaving a ramp lip; press just before landing = bunny-hop) | – |
| WHEELIE (Q) | with throttle: wheelie boost. Alone below 32 km/h: **manual** (balance on the back wheel, no boost). + BRAKE: **nose manual** | + BRAKE: **frontflip** |
| TRICK (F / X) | – | tap: **tailwhip**. Throttle held when you press: **barspin**. Tap again while it spins: double / triple |
| NO-HANDS (E) | – | hold: no-hander. **TRICK + NO-HANDS: superman** (release >= 0.2 s before landing) |
| ONE-HAND (R) | – | hold: one-hander |

Rules
* Tricks need real time: tailwhip 0.5 s, barspin 0.42 s, 360 spin 0.9 s, flip 0.77 s. A trick that cannot finish before you land is not started.
* Landing within 15 % of a finished rotation completes it. Landing mid-rotation (or still in superman) = **wipeout**.
* Landing quality (event `land.quality`): **perfect** (level, soft, no hands-off) / **clean** / **sloppy** (speed loss + wobble) / **bail** (wipeout).
  Hard drops (> ~14 m/s normal impact), bad rotation or no-hands at touch-down cost quality.
* Rails and ledges: jump onto a rail roughly along its direction = **grind** (50-50), across = **boardslide**. Steer left/right against the wobble to keep balance, JUMP to hop off. Losing balance drops you.
* Walls and obstacles: you slide along them; only hard head-on hits (> ~43 km/h into the wall) wipe you out. Low obstacles (curbs, < 0.4 m) are ridden over.

### Transitions, pumping, stalls, rails (round 2)

Quarter pipes, half-pipe walls and spine sides (ride surfaces with a `tr` block) are ridden in the wall's vertical plane: speed turns into height exactly (v² = v0² − 2·g·Δh, minus rolling friction), the rider pitch follows the curve (up to 90°), steering carves along the wall.

| Situation | What happens |
|---|---|
| Reach the coping with upward speed > ~2 m/s | **Launch straight up.** The speed across the wall is removed, the speed along the coping is kept. Hold THROTTLE for a level, perfect landing as usual; spins / flips / tricks add on top. |
| Air above the lip | **Auto-revert**: the heading is mirrored across the wall (a full 180° when you went up square, less when you went up at an angle) during the first ~70 % of the air time, so you land facing your direction of travel, **back into the same ramp**, and roll out forward. A spin (LEFT/RIGHT) is added on top of the revert, the landing rules are unchanged. You never end up on the deck unless you stall there. |
| Not enough speed to reach the lip | You roll back down fakie and the heading reverts automatically (~0.45 s), then you roll out forward. |
| Reach the coping slowly (upward < 2 m/s, total < 3 m/s) | **Coping stall** (see below). |
| Landing from a lip air | Impact is the speed *into* the surface (0 on a vertical wall), so lip airs land perfect/clean unless you break the usual rules (hands off, rotation, flips). A bail uses the normal wipeout. |
| JUMP on the wall | Hop off the wall (keeps the momentum); you come back down onto the wall (landing rules as above). |
| Roll off a deck / roll-in edge onto a slope (up to ~80°) | The surface is followed: no take-off, no crash. Kickers and lips that end in the air still launch. |
| **PUMP**: THROTTLE + BRAKE together while going down a transition | Each pump adds ≈ 7-9 % of the bottom speed (one budget per descent, capped at 1.2 × the mode top speed). `S.pump` (0..1) is exposed for the animation. (A dedicated touch key would need W5's input.js.) |
| **STALL**: arrive on a ledge top / box / coping at low speed (< 3 m/s, roughly square-on) | The rider holds the pose (`S.stall = {kind, t}`, events `stall:start` / `stall:end`). **THROTTLE** (press again) drops back in, **JUMP** hops out (on the coping you re-enter the ramp). Holding throttle for 0.5 s also drops in. Thin rails are not stalled on: they grind. |
| Rails | Snap-on grind works on every rail kind (flat, kinked, stair handrails, ledges, coping). Segments of a kinked/stair rail hand over without a drop (matching end points, or the same `chain` tag). Down a sloped rail you speed up. `grind:start/end` carry `{x,y,z}` (also in `S.gx/gy/gz` every frame) for sparks. |
| Stairs (`kind:'stairs'`) | Ridden as a smooth slope with a small suspension bump on every step; no take-off unless you jump. |

## עברית

| כפתור (מקש) | על הקרקע | באוויר |
|---|---|---|
| גז (W / ↑) | האצה חלקה; ECO עדין, SPORT רגיל, RACE אגרסיבי | החזקה = יישור הקורקינט -> נחיתה **מושלמת** |
| בלם (S / ↓) | בלימה מדורגת: לחיצה קצרה עדינה, החזקה חזקה יותר | **סלטה אחורית** |
| שמאל / ימין (A D / חצים) | סיבוב (חד יותר במהירות נמוכה, "קרווינג" במהירות גבוהה) | **ספין** 180 / 360 / 540 |
| קפיצה (רווח) | קפיצה (גם רגע אחרי שעוזבים רמפה; לחיצה רגע לפני נחיתה = קפיצת ארנב) | – |
| וילי (Q) | עם גז: וילי + בוסט. לבד מתחת ל-32 קמ"ש: **מנואל** (איזון על הגלגל האחורי). + בלם: **מנואל אף** | + בלם: **סלטה קדימה** |
| טריק (F / X) | – | לחיצה: **טייל-וויפ**. גז לחוץ בזמן הלחיצה: **בארספין**. לחיצה נוספת תוך כדי: כפול / משולש |
| ללא ידיים (E) | – | החזקה: no-hander. **טריק + ללא ידיים: סופרמן** (לשחרר לפחות 0.2 שנ' לפני הנחיתה) |
| יד אחת (R) | – | החזקה: one-hander |

כללים
* לטריקים צריך זמן אמיתי: טייל-וויפ 0.5 שנ', בארספין 0.42, ספין 360 – 0.9, סלטה 0.77. טריק שלא יספיק להסתיים לפני הנחיתה לא מתחיל.
* נחיתה בטווח 15% מסיבוב שהושלם משלימה אותו. נחיתה באמצע סיבוב (או עדיין בסופרמן) = **נפילה**.
* איכות נחיתה: **perfect** / **clean** / **sloppy** (איבוד מהירות ורעידה) / **bail** (נפילה).
* מעקות וקצוות: קפיצה על מעקה בערך לאורכו = **גריינד**, לרוחבו = **בורדסלייד**. מאזנים עם שמאל/ימין, קפיצה = יציאה. אובדן שיווי משקל = נפילה מהמעקה.
* קירות ומכשולים: מחליקים לאורכם; רק פגיעה חזיתית חזקה (מעל ~43 קמ"ש) מפילה. מכשולים נמוכים (< 0.4 מ') נחצים.

### מעברים, פאמפ, סטול, מעקות (סבב 2)

רבע-פייפ, קירות חצי-פייפ וצדי ספיין נרכבים במישור האנכי של הקיר: מהירות הופכת לגובה (v² = v0² − 2·g·Δh פחות חיכוך), זווית הרוכב עוקבת אחרי העקומה, והיגוי חותך לאורך הקיר.

| מצב | מה קורה |
|---|---|
| הגעה לקצה העליון (coping) במהירות עלייה מעל ~2 מ'/שנ' | **שיגור ישר למעלה.** המהירות לרוחב הקיר מתאפסת, המהירות לאורך הקצה נשמרת. החזקת גז = נחיתה מושלמת; ספינים וטריקים נוספים מעל. |
| באוויר מעל הקצה | **רברט אוטומטי**: הכיוון מתהפך (180° כשעלית ישר) בשבעים האחוז הראשונים של זמן האוויר, כך שנוחתים עם הפנים לכיוון הנסיעה, **חזרה לתוך אותה רמפה**. לעולם לא נוחתים על הדק (אלא אם עושים סטול). |
| אין מספיק מהירות | גולשים אחורה (fakie) והכיוון מתהפך אוטומטית, ואז ממשיכים קדימה. |
| הגעה איטית לקצה | **סטול** על הקצה. |
| פאמפ: גז + בלם יחד בירידה במעבר | כל פאמפ מוסיף ≈ 7-9% מהירות (מוגבל). `S.pump` זמין לאנימציה. |
| סטול על מדף / קופינג במהירות < 3 מ'/שנ' | הרוכב נשאר במקום (`S.stall`). **גז** = נכנסים חזרה, **קפיצה** = יוצאים. |
| מעקות | גריינד נתפס על כל סוג מעקה, כולל מעקות שבורים ומעקות מדרגות; מעבר בין קטעים בלי נפילה. האירועים `grind:start/end` מכילים `x,y,z`. |
| מדרגות | נרכבות כשיפוע חלק עם קפיצת מתלים בכל מדרגה. |
