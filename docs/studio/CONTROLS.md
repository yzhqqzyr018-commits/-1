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
