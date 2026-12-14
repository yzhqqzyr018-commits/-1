/* Missions, stunt challenges and time trials (registered into MODES, see modes-core.js).
   OWNER: W6 Game Modes Developer.
   Every mission is data + two small handlers.  kind:'goal'  -> reach `target` before `limit` seconds, stars by time (star3 / star2 seconds)
                                                kind:'score' -> collect as many trick points as possible before the time is up,
                                                                stars = point thresholds [1*, 2*, 3*]
   A mission whose zone is not registered in ZONES is hidden (missions for new areas light up automatically; two generic
   missions are generated for every extra zone W2 registers).  Progress events: 'mission:progress' {id, value, target}. */
(function () {
  if (!window.MODES) return;
  const M = window.MODES;
  const route = {};                                    /* event name -> true (one global listener per event) */
  function ev(name) {
    if (route[name]) return; route[name] = true;
    GAME.on(name, e => { const a = M.active; if (a && a.spec.on && a.spec.on[name]) a.spec.on[name](e || {}, a); });
  }
  const set = (run, v) => { if (v > run.value) M.progress(run, v); };
  function mk(d) {
    const score = d.kind === 'score';
    const spec = Object.assign({ type: 'mission', bestMode: score ? 'high' : 'low', unit: score ? 'pts' : 's', limit: 120, needStars: 0 }, d);
    if (!spec.starsInfo) spec.starsInfo = score ? [spec.stars[0] + ' pts', spec.stars[1] + ' pts', spec.stars[2] + ' pts'] : ['complete', '< ' + spec.star2 + ' s', '< ' + spec.star3 + ' s'];
    if (score) spec.target = spec.stars[0];
    for (const n in (spec.on || {})) ev(n);
    spec.start = run => {
      run.score0 = SCORE.session; run.value = 0; run.target = spec.target; run.bestTrickT = 0;
      if (spec.init) spec.init(run);
      M.hud.set({ obj: spec.goal, ratio: 0, val: score ? '0 / ' + spec.stars[0] : '0 / ' + spec.target, time: M.fmtTime(spec.limit), extra: '', tone: '' });
      if (window.pop) pop((GAME.settings.lang === 'he' ? spec.goalHe : spec.goal) || spec.goal, 1800);
    };
    spec.tick = (run, dt) => {
      if (spec.poll) spec.poll(run, dt);
      if (score) { const v = Math.max(0, SCORE.session - run.score0); if (v !== run.value) { M.progress(run, v); } }
      const v = run.value, lim = spec.limit;
      const tl = Math.max(0, lim - run.t);
      M.hud.set({ time: M.fmtTime(tl), val: score ? Math.round(v) + ' / ' + spec.stars[0] : (spec.fmtVal ? spec.fmtVal(v) : Math.min(v, spec.target) + ' / ' + spec.target), ratio: score ? Math.min(1, v / spec.stars[2]) : Math.min(1, v / spec.target), tone: tl < 10 ? 'warn' : '' });
      if (score) {
        const st = v >= spec.stars[2] ? 3 : v >= spec.stars[1] ? 2 : v >= spec.stars[0] ? 1 : 0;
        if (v >= spec.stars[2] || tl <= 0) done(run, st > 0, st, v);
      } else if (v >= spec.target) {
        const st = run.t <= spec.star3 ? 3 : run.t <= spec.star2 ? 2 : 1; done(run, true, st, run.t);
      } else if (tl <= 0) done(run, false, 0, run.t);
    };
    M.register(spec); return spec;
  }
  function done(run, ok, stars, value) {
    const s = run.spec, lines = [[GAME.settings.lang === 'he' ? 'זמן' : 'TIME', M.fmtTime(run.t)]];
    if (s.kind === 'score') lines.push([GAME.settings.lang === 'he' ? 'ניקוד' : 'SCORE', Math.round(value) + ' pts']);
    else if (s.fmtVal && run.value) lines.push([GAME.settings.lang === 'he' ? 'תוצאה' : 'RESULT', s.fmtVal(run.value)]);
    const st = M.store.get(s.id); if (ok && st.best) lines.push([GAME.settings.lang === 'he' ? 'שיא' : 'BEST', s.kind === 'score' ? Math.max(st.best, Math.round(value)) + ' pts' : M.fmtTime(Math.min(st.best, value))]);
    if (ok && s.kind === 'score') value = Math.round(value);
    M.finish({ success: ok, stars, value: ok ? value : null, time: run.t, lines });
  }

  /* ---- park missions ---- */
  mk({ id: 'm_360', title: 'FIRST 360', he: 'סיבוב 360 ראשון', zone: 'park', kind: 'goal', target: 1, limit: 150, star3: 45, star2: 90, reward: { cash: 150, xp: 40 },
    goal: 'Land a 360 spin (hold LEFT or RIGHT in the air)', goalHe: 'נחתו על סיבוב 360 (החזיקו שמאלה/ימינה באוויר)', desc: 'Jump off a ramp, spin all the way round and land it clean.', hed: 'קפצו מרמפה, הסתובבו סיבוב שלם ונחתו נקי.',
    on: { trick: (e, r) => { if (e.id === 'spin' && (e.deg || e.count * 360) >= 360) set(r, 1); } } });
  mk({ id: 'm_backflip', title: 'BACKFLIP', he: 'סלטה אחורה', zone: 'park', kind: 'goal', target: 1, limit: 150, star3: 45, star2: 90, reward: { cash: 150, xp: 40 },
    goal: 'Land a backflip (BRAKE in the air)', goalHe: 'נחתו על סלטה אחורה (בלימה באוויר)', desc: 'Get big air and flip backwards.', hed: 'קבלו גובה וסובבו סלטה אחורה.',
    on: { trick: (e, r) => { if (e.id === 'backflip') set(r, 1); } } });
  mk({ id: 'm_frontflip', title: 'FRONTFLIP', he: 'סלטה קדימה', zone: 'park', kind: 'goal', target: 1, limit: 150, star3: 50, star2: 100, reward: { cash: 200, xp: 50 }, needStars: 2,
    goal: 'Land a frontflip (BRAKE + WHEELIE in the air)', goalHe: 'נחתו על סלטה קדימה (בלימה + וילי באוויר)', desc: 'Flip forward and stick the landing.', hed: 'סלטה קדימה ונחיתה יציבה.',
    on: { trick: (e, r) => { if (e.id === 'frontflip') set(r, 1); } } });
  mk({ id: 'm_tailwhip3', title: 'TAILWHIP x3', he: 'טייל-וויפ x3', zone: 'park', kind: 'goal', target: 3, limit: 180, star3: 70, star2: 120, reward: { cash: 250, xp: 60 },
    goal: 'Land 3 tailwhips (TRICK in the air)', goalHe: 'בצעו 3 טייל-וויפים (כפתור TRICK באוויר)', desc: 'Spin the board under your feet, three times.', hed: 'סובבו את הקרש מתחת לרגליים, שלוש פעמים.',
    on: { trick: (e, r) => { if (e.id === 'tailwhip') set(r, r.value + Math.max(1, e.count | 0)); } } });
  mk({ id: 'm_wheelie5', title: 'LONG WHEELIE', he: 'וילי ארוך', zone: 'park', kind: 'goal', target: 5, limit: 120, star3: 25, star2: 60, reward: { cash: 200, xp: 45 },
    goal: 'Hold a wheelie for 5 seconds', goalHe: 'החזיקו וילי 5 שניות', desc: 'Pull the front wheel up and balance it.', hed: 'הרימו את הגלגל הקדמי ושמרו על איזון.',
    fmtVal: v => v.toFixed(1) + ' / 5.0 s', poll: (r) => { const t = (S.whT > r.value && !S.air) ? S.whT : 0; if (t > r.value) M.progress(r, Math.min(5, +t.toFixed(1))); } ,
    on: { wheelie: (e, r) => set(r, Math.min(5, +(+e.time).toFixed(1))) } });
  mk({ id: 'm_grind3', title: 'RAIL RIDER', he: 'רוכב מעקות', zone: 'park', kind: 'goal', target: 3, limit: 180, star3: 60, star2: 110, reward: { cash: 250, xp: 60 },
    goal: 'Grind a rail for 3 seconds', goalHe: 'החליקו על מעקה 3 שניות', desc: 'Hop onto a rail and slide the full length.', hed: 'קפצו על מעקה והחליקו לכל אורכו.',
    fmtVal: v => v.toFixed(1) + ' / 3.0 s', poll: r => { const a = window.TRICKS && TRICKS.active; if (a && (a.id === 'grind' || a.id === 'boardslide') && a.t > r.value) M.progress(r, Math.min(3, +a.t.toFixed(1))); },
    on: { trick: (e, r) => { if ((e.id === 'grind' || e.id === 'boardslide') && e.time) set(r, Math.min(3, +(+e.time).toFixed(1))); } } });
  mk({ id: 'm_superman', title: 'SUPERMAN', he: 'סופרמן', zone: 'park', kind: 'goal', target: 1, limit: 180, star3: 60, star2: 120, reward: { cash: 300, xp: 70 }, needStars: 3,
    goal: 'Land a superman (TRICK + NO HANDS in the air)', goalHe: 'נחתו על סופרמן (TRICK + בלי ידיים באוויר)', desc: 'Stretch out flat over the bars - and land it.', hed: 'התמתחו מעל ההגה - ונחתו.',
    on: { trick: (e, r) => { if (e.id === 'superman') set(r, 1); } } });
  mk({ id: 'm_bigair', title: 'BIG AIR', he: 'אוויר גדול', zone: 'park', kind: 'goal', target: 1, limit: 150, star3: 50, star2: 100, reward: { cash: 200, xp: 50 },
    goal: 'Land a jump with 1.4 s of air time', goalHe: 'נחתו על קפיצה עם 1.4 שניות באוויר', desc: 'Find the biggest ramp and go fast.', hed: 'מצאו את הרמפה הגדולה ודהרו אליה.',
    on: { land: (e, r) => { if ((e.air || 0) >= 1.4) set(r, 1); } } });
  mk({ id: 'm_coins12', title: 'PARK COINS', he: 'מטבעות בפארק', zone: 'park', type: 'collect', kind: 'goal', target: 12, limit: 60, star3: 28, star2: 42, reward: { cash: 200, xp: 40 },
    goal: 'Collect 12 coins in 60 seconds', goalHe: 'אספו 12 מטבעות תוך 60 שניות', desc: 'Follow the coin trails across the skatepark.', hed: 'עקבו אחרי שבילי המטבעות בסקייטפארק.',
    on: { coin: (e, r) => set(r, r.value + 1) } });
  mk({ id: 'm_combo5', title: 'COMBO KING', he: 'מלך הקומבו', zone: 'park', kind: 'goal', target: 5, limit: 100, star3: 45, star2: 70, reward: { cash: 300, xp: 70 }, needStars: 2,
    goal: 'Chain tricks up to a x5 multiplier', goalHe: 'שרשרו טריקים עד מכפיל x5', desc: 'Every landed combo raises the multiplier - keep it alive before the timer runs out.', hed: 'כל קומבו שנחת מעלה את המכפיל - שמרו עליו לפני שהטיימר נגמר.',
    fmtVal: v => 'x' + v + ' / x5', poll: r => { if (SCORE.multiplier > r.value) M.progress(r, SCORE.multiplier); } });
  mk({ id: 'm_stunt5000', title: 'STUNT SCORE 5000', he: 'ניקוד פעלולים 5,000', zone: 'park', type: 'stunt', kind: 'score', limit: 60, stars: [5000, 8000, 12000], reward: { cash: 400, xp: 90 }, needStars: 3,
    goal: 'Score 5,000 trick points in 60 seconds', goalHe: 'צברו 5,000 נקודות פעלולים תוך 60 שניות', desc: 'Combos, variety and clean landings multiply your score.', hed: 'קומבואים, מגוון ונחיתות נקיות מכפילים את הניקוד.' });
  mk({ id: 'stunt_challenge', title: 'STUNT CHALLENGE', he: 'אתגר פעלולים', zone: 'park', type: 'stunt', kind: 'score', limit: 90, stars: [3000, 7000, 12000], reward: { cash: 350, xp: 80 },
    goal: 'Get the highest trick score in 90 seconds', goalHe: 'צברו את הניקוד הגבוה ביותר ב-90 שניות', desc: 'Skatepark score attack. Mix tricks for the variety bonus and land clean.', hed: 'מירוץ ניקוד בסקייטפארק. שלבו טריקים לבונוס מגוון ונחתו נקי.' });
  /* ---- city missions ---- */
  mk({ id: 'm_speed60', title: 'SPEED DEMON', he: 'שד המהירות', zone: 'city', kind: 'goal', target: 60, limit: 90, star3: 25, star2: 50, reward: { cash: 200, xp: 45 },
    goal: 'Reach 60 km/h (SPORT or RACE mode)', goalHe: 'הגיעו ל-60 קמ"ש (מצב SPORT או RACE)', desc: 'Open the throttle on the long city straights.', hed: 'פתחו מצערת בישורות הארוכות של העיר.',
    fmtVal: v => Math.round(v) + ' / 60 km/h', poll: r => { const v = Math.round(S.v * 3.6); if (v > r.value && !S.air) M.progress(r, Math.min(60, v)); } });
  mk({ id: 'm_coins20', title: 'COIN RUSH', he: 'מרוץ מטבעות', zone: 'city', type: 'collect', kind: 'goal', target: 20, limit: 60, star3: 35, star2: 48, reward: { cash: 300, xp: 60 },
    goal: 'Collect 20 coins in 60 seconds', goalHe: 'אספו 20 מטבעות תוך 60 שניות', desc: 'Grab the coins on the ring road and over the ramps.', hed: 'אספו את המטבעות בכביש ההיקפי ומעל הרמפות.',
    on: { coin: (e, r) => set(r, r.value + 1) } });
  mk({ id: 'm_cityscore', title: 'CITY STUNTS', he: 'פעלולים בעיר', zone: 'city', type: 'stunt', kind: 'score', limit: 60, stars: [2500, 5000, 8000], reward: { cash: 300, xp: 70 },
    goal: 'Score 2,500 trick points in 60 seconds', goalHe: 'צברו 2,500 נקודות פעלולים תוך 60 שניות', desc: 'Use the city ramps and rails.', hed: 'נצלו את הרמפות והמעקות של העיר.' });
  /* ---- park -> city time trial ---- */
  mk({ id: 'trial_link', title: 'PARK TO CITY', he: 'מהפארק לעיר', zone: 'park', type: 'trial', kind: 'goal', target: 1, limit: 150, star3: 60, star2: 95, reward: { cash: 500, xp: 100 }, needStars: 4,
    goal: 'Ride from the skatepark to the city gate as fast as you can', goalHe: 'רכבו מהסקייטפארק לשער העיר מהר ככל האפשר', desc: 'Time trial across the link road.', hed: 'מירוץ נגד השעון על כביש החיבור.',
    fmtVal: v => Math.round(v * 100) + ' %', init: r => { const c = (ZONES.get('city') || {}).center || [150, -10]; r.gx = c[0] - 20; r.gz = c[1]; r.d0 = Math.max(60, Math.hypot(S.x - r.gx, S.z - r.gz)); },
    poll: r => { const d = Math.hypot(S.x - r.gx, S.z - r.gz); if (d < 16) M.progress(r, 1); else M.progress(r, Math.max(r.value, +Math.max(0, Math.min(.99, 1 - d / r.d0)).toFixed(2))); } });

  /* ---- generic missions for every extra zone (new areas registered by W2) ---- */
  const made = {};
  function syncZones() {
    if (!window.ZONES || !ZONES.list) return;
    for (const z of ZONES.list()) {
      if (!z || !z.id || z.id === 'park' || z.id === 'city' || made[z.id]) continue; made[z.id] = 1;
      const nm = z.name || z.id, c = z.center || [0, 0];
      mk({ id: 'x_explore_' + z.id, title: 'EXPLORE: ' + nm, he: 'חקרו: ' + nm, zone: z.id, type: 'trial', kind: 'goal', target: 1, limit: 120, star3: 40, star2: 75, reward: { cash: 250, xp: 60 },
        goal: 'Ride to the middle of ' + nm, goalHe: 'רכבו למרכז ' + nm, desc: 'Discover the new area.', hed: 'גלו את האזור החדש.', fmtVal: v => Math.round(v * 100) + ' %',
        init: r => { r.d0 = 1; r.gx = c[0]; r.gz = c[1]; r.d0 = Math.max(30, Math.hypot(S.x - r.gx, S.z - r.gz)); },
        poll: r => { const d = Math.hypot(S.x - r.gx, S.z - r.gz); if (d < 14) M.progress(r, 1); else if (r.d0 > 0) M.progress(r, Math.max(r.value, +Math.max(0, Math.min(.99, 1 - d / r.d0)).toFixed(2))); } });
      mk({ id: 'x_stunt_' + z.id, title: 'STUNTS: ' + nm, he: 'פעלולים: ' + nm, zone: z.id, type: 'stunt', kind: 'score', limit: 60, stars: [2500, 5000, 8000], reward: { cash: 300, xp: 70 }, needStars: 2,
        goal: 'Score 2,500 trick points in 60 seconds', goalHe: 'צברו 2,500 נקודות פעלולים תוך 60 שניות', desc: 'Show what you can do in ' + nm + '.', hed: 'הראו מה אתם יודעים ב-' + nm + '.' });
    }
  }
  M.sync.push(syncZones); syncZones();
  GAME.on('world:park-ready', syncZones); GAME.on('world:city-ready', syncZones); GAME.on('zone:enter', syncZones);
})();
