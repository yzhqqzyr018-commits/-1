/* Progression: save game, cash, XP/levels, scooter catalog, purchases, upgrades, achievements, stats, daily bonus, crates.
   OWNER: W7 Progression Developer.
   ---------------------------------------------------------------------------------------------------------------
   SAVE   localStorage['esp3.save'] = {version, cash, xp, level, owned[], equipped, upgrades{id:{motor,battery,tyres,susp}},
          achievements{id:timestamp}, stats{...}, daily{last,streak}}. Corruption-proof (try/catch + sanitising defaults).
          Migrates the v2.9 key localStorage.g = {c,l,o,e} (cash, global tuning level, owned, equipped) once, when no
          esp3.save exists: cash/owned/equipped are kept; v2.9 global tuning level N becomes motor level min(5,N) on every
          owned scooter (motor = +5 km/h per level, identical to v2.9); levels above 5 are refunded in cash.
          localStorage.g is still mirrored ({c,l:0,o,e}) so a downgrade never loses cash/scooters. localStorage.bestRace untouched.
          Autosave every 3 s (frame hook 95), on visibilitychange hidden, and after every purchase/upgrade/level-up.
   PHYSICS  GAME.vehicle = {topSpeed km/h ADDITIVE, accel, handling, jump, spin MULTIPLIERS} = base stats of the equipped
          scooter + its upgrades. Mutated in place; emits GAME.emit('vehicle', GAME.vehicle) when it changes.
          Because everything lives in GAME.vehicle, PROG forces S.lvl = 0, window.scBonus = 0, window.scAcc = 1 so the
          physics' legacy terms (S.lvl*5, scBonus, scAcc) add nothing (nothing is counted twice).
   CASH   S.cash is the live balance (v2.9 compat, S.own/S.eq mirror owned/equipped). Cash/XP change ONLY here:
          GAME.emit('reward', {cash, xp?, reason}) -> addCash + addXp (xp defaults to 40% of positive cash) — pays once.
          Level-up / achievement / daily bonuses are queued and paid from a frame hook (never inside the reward call).
   API (window.PROG)
     cash, level, xp (xp inside this level), xpToNext (xp needed for this level), totalXp, stats (live object)
     addCash(n, reason)  addXp(n, reason)  xpForLevel(l) (xp needed to go from l to l+1)  MAX_LEVEL
     catalog() -> [{id,name,nameHe,price,level,desc,descHe,img,hue,bonus,acc,stats:{topSpeed,accel,handling,jump,spin} (base),
                    final:{...} (base+upgrades), owned, equipped, unlocked}]   catalogItem(id)
     owned(id) buy(id)->{ok,msg} equip(id)->bool cycleOwned()
     upgrades(id) -> [{part,name,nameHe,desc,level,max,cost|null,canBuy,effect}]   parts: motor battery tyres susp
     buyUpgrade(id, part) -> {ok,msg,level}      vehicleFor(id) -> final stats        buyTuning() = motor upgrade of the equipped scooter
     achievements() -> [{id,name,nameHe,desc,descHe,cash,xp,done,time,progress,target}]     achievementDone(id)
     dailyStatus() -> {claimedToday, streak}     openCrate()     save() load() resetAll() suspendSave(bool)
   EVENTS emitted: cash {delta,total,reason}, xp {delta,level,xp,reason}, purchase {id}, equip {id}, upgrade {id,part,level},
          levelup {level,unlocks[]}, achievement {id,name}, vehicle (GAME.vehicle), daily {cash,xp,streak}.
   LISTENS reward, land (quality), crash, jump, trick, combo:end, score, wheelie, grind:end, coin, race:finish, state. */
window.PROG = (function () {
  'use strict';
  const VERSION = 1, KEY = 'esp3.save', MAX_LEVEL = 30, MAX_UP = 5;
  const PARTS = ['motor', 'battery', 'tyres', 'susp'];
  const PART_INFO = {
    motor: { name: 'MOTOR', nameHe: 'מנוע', base: 150, desc: '+5 km/h top speed, +4% acceleration per level', effect: l => '+' + l * 5 + ' km/h' },
    battery: { name: 'BATTERY', nameHe: 'סוללה', base: 120, desc: '+8% acceleration per level', effect: l => '+' + l * 8 + '% accel' },
    tyres: { name: 'TYRES', nameHe: 'צמיגים', base: 100, desc: '+4% handling per level', effect: l => '+' + l * 4 + '% grip' },
    susp: { name: 'SUSPENSION', nameHe: 'מתלים', base: 120, desc: '+4% jump, +3% spin speed per level', effect: l => '+' + l * 4 + '% jump' }
  };
  const CATALOG = [
    { id: 'classic', name: 'CITY RIDER', nameHe: 'סיטי ריידר', price: 0, level: 1, hue: 0, upMul: 1, stats: { topSpeed: 0, accel: 1, handling: 1, jump: 1, spin: 1 },
      desc: 'The original mint-green scooter. Easy to control, great for learning tricks.', descHe: 'הקורקינט המקורי בירוק מנטה. קל לשליטה ומושלם ללימוד טריקים.' },
    { id: 'blaze', name: 'BLAZE X', nameHe: 'בלייז X', price: 400, level: 2, hue: 190, upMul: 1.2, stats: { topSpeed: 22, accel: 1.35, handling: 1, jump: 1, spin: 1 },
      desc: 'Fire-red paint and a tuned motor. +22 km/h top speed and a much faster launch.', descHe: 'צבע אדום בוער ומנוע מכוון. +22 קמ"ש ומהירות זינוק גבוהה.' },
    { id: 'volt', name: 'VOLT', nameHe: 'וולט', price: 1200, level: 4, hue: 120, upMul: 1.5, stats: { topSpeed: 12, accel: 1.55, handling: 1.15, jump: 1, spin: 1.05 },
      desc: 'Electric and nimble: explosive acceleration and sharp turning for tight park lines.', descHe: 'חשמלי וזריז: האצה מתפרצת ופניות חדות לקווים צרים בפארק.' },
    { id: 'atlas', name: 'ATLAS', nameHe: 'אטלס', price: 2500, level: 7, hue: 40, upMul: 1.8, stats: { topSpeed: 8, accel: 1.1, handling: 1.1, jump: 1.4, spin: 0.9 },
      desc: 'Heavy-duty frame with long-travel suspension. Huge jumps and rock-solid landings.', descHe: 'שלדה חזקה עם מתלים ארוכים. קפיצות ענק ונחיתות יציבות.' },
    { id: 'pro', name: 'ESP PRO STUNT', nameHe: 'ESP פרו סטאנט', price: 3500, level: 8, hue: 0, upMul: 2, stats: { topSpeed: 6, accel: 1.25, handling: 1.3, jump: 1.3, spin: 1.5 },
      desc: 'A real park scooter: one-piece bar, 110 mm teal wheels and a deck built to whip. Fastest spins and tailwhips in the garage.', descHe: 'קורקינט פארק אמיתי: כידון מקשה אחת, גלגלי 110 מ"מ בטורקיז וסיפון שנבנה לטיילוויפ. הסיבובים המהירים במוסך.' },
    { id: 'phantom', name: 'PHANTOM', nameHe: 'פנטום', price: 5000, level: 10, hue: 270, upMul: 2.2, stats: { topSpeed: 34, accel: 1.6, handling: 1.2, jump: 1.2, spin: 1.25 },
      desc: 'The flagship. Top speed, grip and spin all beyond the rest of the garage.', descHe: 'הדגל. מהירות, אחיזה וסיבוב שמעל כל השאר.' }
  ];
  CATALOG.forEach(s => { s.img = 'img/shop-' + s.id + '.png'; s.bonus = s.stats.topSpeed; s.acc = s.stats.accel; });
  const byId = id => CATALOG.find(s => s.id === id) || CATALOG[0];
  const isId = id => CATALOG.some(s => s.id === id);

  /* ---------------- XP curve ---------------- */
  const xpForLevel = l => Math.round(100 * Math.pow(Math.max(1, l), 1.35) / 5) * 5;
  function levelFromXp(t) { let l = 1; while (l < MAX_LEVEL && t >= xpForLevel(l)) { t -= xpForLevel(l); l++; } return { level: l, into: l >= MAX_LEVEL ? 0 : t }; }

  /* ---------------- stats / achievements ---------------- */
  const STAT_DEFAULTS = { distance: 0, topSpeed: 0, airTime: 0, bestAir: 0, tricks: 0, spins: 0, flips: 0, jumps: 0, perfect: 0, crashes: 0, playTime: 0,
    coins: 0, races: 0, raceWins: 0, bestCombo: 0, bestWheelie: 0, grinds: 0, cashEarned: 0, crates: 0, upgrades: 0, purchases: 0 };
  const ACH = [
    { id: 'first_jump', name: 'Lift Off', nameHe: 'המראה', desc: 'Jump for the first time', descHe: 'קפוץ בפעם הראשונה', cash: 20, xp: 20, t: 1, p: s => s.jumps },
    { id: 'first_trick', name: 'Trickster', nameHe: 'טריקיסט', desc: 'Land your first trick', descHe: 'בצע טריק ראשון', cash: 30, xp: 30, t: 1, p: s => s.tricks },
    { id: 'spin360', name: 'Full Circle', nameHe: 'סיבוב מלא', desc: 'Land a 360 spin', descHe: 'נחת מסיבוב 360', cash: 50, xp: 40, t: 1, p: s => s.spins },
    { id: 'backflip', name: 'Flip Out', nameHe: 'סלטה', desc: 'Land a flip', descHe: 'נחת מסלטה', cash: 80, xp: 60, t: 1, p: s => s.flips },
    { id: 'dist1', name: 'First Kilometre', nameHe: 'קילומטר ראשון', desc: 'Ride 1 km', descHe: 'סע קילומטר אחד', cash: 50, xp: 40, t: 1000, p: s => s.distance },
    { id: 'dist10', name: 'Road Warrior', nameHe: 'לוחם כביש', desc: 'Ride 10 km', descHe: 'סע 10 ק"מ', cash: 250, xp: 200, t: 10000, p: s => s.distance },
    { id: 'dist50', name: 'Marathon', nameHe: 'מרתון', desc: 'Ride 50 km', descHe: 'סע 50 ק"מ', cash: 1000, xp: 600, t: 50000, p: s => s.distance },
    { id: 'speed80', name: 'Speed Demon', nameHe: 'שד המהירות', desc: 'Reach 80 km/h', descHe: 'הגע ל-80 קמ"ש', cash: 100, xp: 80, t: 80, p: s => s.topSpeed },
    { id: 'speed110', name: 'Redline', nameHe: 'קו אדום', desc: 'Reach 110 km/h', descHe: 'הגע ל-110 קמ"ש', cash: 300, xp: 200, t: 110, p: s => s.topSpeed },
    { id: 'coins100', name: 'Coin Collector', nameHe: 'אספן מטבעות', desc: 'Collect 100 coins', descHe: 'אסוף 100 מטבעות', cash: 100, xp: 80, t: 100, p: s => s.coins },
    { id: 'coins500', name: 'Treasure Hunter', nameHe: 'צייד אוצרות', desc: 'Collect 500 coins', descHe: 'אסוף 500 מטבעות', cash: 400, xp: 250, t: 500, p: s => s.coins },
    { id: 'race_first', name: 'On the Grid', nameHe: 'על קו הזינוק', desc: 'Finish a race', descHe: 'סיים מרוץ', cash: 80, xp: 60, t: 1, p: s => s.races },
    { id: 'race_gold', name: 'Gold Medal', nameHe: 'מדליית זהב', desc: 'Win gold in a race', descHe: 'זכה בזהב במרוץ', cash: 300, xp: 200, t: 1, p: s => s.raceWins },
    { id: 'buy_scooter', name: 'New Wheels', nameHe: 'גלגלים חדשים', desc: 'Buy a scooter', descHe: 'קנה קורקינט', cash: 100, xp: 100, t: 1, p: s => s.purchases },
    { id: 'all_scooters', name: 'Collector', nameHe: 'אספן', desc: 'Own every scooter', descHe: 'הוסף את כל הקורקינטים לאוסף', cash: 1500, xp: 800, t: 5, p: () => D.owned.length },
    { id: 'first_upgrade', name: 'Tinkerer', nameHe: 'חובב שיפורים', desc: 'Buy an upgrade', descHe: 'קנה שדרוג', cash: 60, xp: 50, t: 1, p: s => s.upgrades },
    { id: 'max_part', name: 'Maxed Out', nameHe: 'מקסימום', desc: 'Fully upgrade one part', descHe: 'שדרג חלק לרמה המלאה', cash: 400, xp: 300, t: MAX_UP, p: () => maxPartLevel() },
    { id: 'combo5', name: 'Combo x5', nameHe: 'קומבו x5', desc: 'Chain a x5 combo', descHe: 'שרשר קומבו x5', cash: 150, xp: 120, t: 5, p: s => s.bestCombo },
    { id: 'perfect10', name: 'Stick It', nameHe: 'נחיתה מושלמת', desc: 'Land 10 perfect landings', descHe: 'בצע 10 נחיתות מושלמות', cash: 200, xp: 150, t: 10, p: s => s.perfect },
    { id: 'wheelie5', name: 'Wheelie King', nameHe: 'מלך הווילי', desc: 'Hold a 5 s wheelie', descHe: 'שמור וילי 5 שניות', cash: 120, xp: 100, t: 5, p: s => s.bestWheelie },
    { id: 'air3', name: 'Hang Time', nameHe: 'זמן אוויר', desc: 'Stay airborne for 3 s', descHe: 'הישאר באוויר 3 שניות', cash: 150, xp: 120, t: 3, p: s => s.bestAir },
    { id: 'grind1', name: 'Grinder', nameHe: 'גרינדר', desc: 'Grind a rail', descHe: 'החלק על מעקה', cash: 80, xp: 60, t: 1, p: s => s.grinds },
    { id: 'crash10', name: 'Crash Test', nameHe: 'מבחן ריסוק', desc: 'Crash 10 times', descHe: 'התרסק 10 פעמים', cash: 60, xp: 50, t: 10, p: s => s.crashes },
    { id: 'tricks100', name: 'Trick Master', nameHe: 'אדון הטריקים', desc: 'Land 100 tricks', descHe: 'בצע 100 טריקים', cash: 500, xp: 400, t: 100, p: s => s.tricks },
    { id: 'level5', name: 'Rising Star', nameHe: 'כוכב עולה', desc: 'Reach level 5', descHe: 'הגע לרמה 5', cash: 150, xp: 0, t: 5, p: () => D.level },
    { id: 'level10', name: 'Veteran', nameHe: 'ותיק', desc: 'Reach level 10', descHe: 'הגע לרמה 10', cash: 500, xp: 0, t: 10, p: () => D.level },
    { id: 'rich', name: 'Big Spender', nameHe: 'כסף גדול', desc: 'Hold $5000 at once', descHe: 'החזק $5000 בו זמנית', cash: 0, xp: 150, t: 5000, p: () => S.cash },
    { id: 'daily3', name: 'Regular', nameHe: 'קבוע', desc: 'Ride 3 days in a row', descHe: 'סע 3 ימים ברצף', cash: 200, xp: 100, t: 3, p: () => D.daily.streak },
    { id: 'playtime', name: 'Park Rat', nameHe: 'חולדת פארק', desc: 'Play for one hour', descHe: 'שחק שעה', cash: 300, xp: 200, t: 3600, p: s => s.playTime }
  ];
  function maxPartLevel() { let m = 0; for (const id in D.upgrades) for (const p of PARTS) m = Math.max(m, D.upgrades[id][p] | 0); return m; }

  /* ---------------- save data ---------------- */
  let D = null, saveOff = false;
  const num = (v, d, lo, hi) => { v = +v; if (!isFinite(v)) v = d; return Math.min(hi == null ? 1e12 : hi, Math.max(lo == null ? 0 : lo, v)); };
  function defaults() { return { version: VERSION, cash: 0, xp: 0, level: 1, owned: ['classic'], equipped: 'classic', upgrades: {}, achievements: {}, stats: Object.assign({}, STAT_DEFAULTS), daily: { last: '', streak: 0 } }; }
  function sanitize(raw) {
    const d = defaults(); if (!raw || typeof raw !== 'object') return d;
    d.cash = Math.floor(num(raw.cash, 0)); d.xp = Math.floor(num(raw.xp, 0));
    if (Array.isArray(raw.owned)) { d.owned = raw.owned.filter((id, i, a) => isId(id) && a.indexOf(id) === i); }
    if (!d.owned.includes('classic')) d.owned.unshift('classic');
    d.equipped = d.owned.includes(raw.equipped) ? raw.equipped : 'classic';
    if (raw.upgrades && typeof raw.upgrades === 'object') for (const id of d.owned) { const u = raw.upgrades[id]; if (u && typeof u === 'object') { d.upgrades[id] = {}; for (const p of PARTS) d.upgrades[id][p] = Math.floor(num(u[p], 0, 0, MAX_UP)); } }
    if (raw.achievements && typeof raw.achievements === 'object') for (const a of ACH) if (raw.achievements[a.id]) d.achievements[a.id] = num(raw.achievements[a.id], 1);
    if (raw.stats && typeof raw.stats === 'object') for (const k in STAT_DEFAULTS) d.stats[k] = num(raw.stats[k], 0);
    if (raw.daily && typeof raw.daily === 'object') { d.daily.last = String(raw.daily.last || '').slice(0, 10); d.daily.streak = Math.floor(num(raw.daily.streak, 0, 0, 9999)); }
    d.level = levelFromXp(d.xp).level; return d;
  }
  function migrateV29(g) {
    const d = defaults(); const lvl = Math.floor(num(g.l, 0, 0, 1e6));
    d.cash = Math.floor(num(g.c, 0)); d.owned = Array.isArray(g.o) ? g.o.filter((id, i, a) => isId(id) && a.indexOf(id) === i) : ['classic'];
    if (!d.owned.includes('classic')) d.owned.unshift('classic'); d.equipped = d.owned.includes(g.e) ? g.e : 'classic';
    const keep = Math.min(MAX_UP, lvl);
    if (keep) for (const id of d.owned) d.upgrades[id] = { motor: keep, battery: 0, tyres: 0, susp: 0 };
    for (let i = MAX_UP; i < lvl; i++) d.cash += 200 + 150 * i; /* v2.9 tuning cost of the levels that no longer exist */
    return d;
  }
  function load() {
    let raw = null, legacy = null;
    try { raw = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { raw = null; }
    if (raw && typeof raw === 'object') D = sanitize(raw);
    else {
      try { legacy = JSON.parse(localStorage.getItem('g') || 'null'); } catch (e) { legacy = null; }
      D = legacy && typeof legacy === 'object' ? migrateV29(legacy) : defaults();
      if (legacy) { try { localStorage.setItem(KEY, JSON.stringify(D)); } catch (e) { } }
    }
    syncToS(); applyVehicle();
  }
  function syncToS() { S.cash = D.cash; S.own = D.owned; S.eq = D.equipped; S.lvl = 0; window.scBonus = 0; window.scAcc = 1; }
  function save() {
    if (saveOff || !D) return; D.cash = S.cash | 0; D.equipped = S.eq; D.version = VERSION;
    try { localStorage.setItem(KEY, JSON.stringify(D)); localStorage.setItem('g', JSON.stringify({ c: D.cash, l: 0, o: D.owned, e: D.equipped })); } catch (e) { }
  }

  /* ---------------- vehicle ---------------- */
  const upOf = id => D.upgrades[id] || (D.upgrades[id] = { motor: 0, battery: 0, tyres: 0, susp: 0 });
  function vehicleFor(id) {
    const s = byId(id), b = s.stats, u = upOf(s.id);
    return { topSpeed: b.topSpeed + u.motor * 5, accel: b.accel * (1 + u.motor * .04 + u.battery * .08), handling: b.handling * (1 + u.tyres * .04),
      jump: b.jump * (1 + u.susp * .04), spin: b.spin * (1 + u.susp * .03) };
  }
  function applyVehicle() {
    S.lvl = 0; window.scBonus = 0; window.scAcc = 1;
    const v = vehicleFor(D.equipped); GAME.vehicle = GAME.vehicle || { topSpeed: 0, accel: 1, handling: 1, jump: 1, spin: 1 };
    Object.assign(GAME.vehicle, v); GAME.emit('vehicle', GAME.vehicle);
  }

  /* ---------------- cash / xp / queue ---------------- */
  const queue = []; /* deferred bonuses, paid from the frame hook */
  function addCash(n, reason) {
    n = Math.round(n) || 0; const before = S.cash; S.cash = Math.max(0, S.cash + n); D.cash = S.cash;
    if (n > 0 && reason !== 'refund') D.stats.cashEarned += n;
    GAME.emit('cash', { delta: S.cash - before, total: S.cash, reason });
  }
  function addXp(n, reason) {
    n = Math.round(n) || 0; if (n <= 0 || D.level >= MAX_LEVEL) return; D.xp += n; const old = D.level; D.level = levelFromXp(D.xp).level;
    GAME.emit('xp', { delta: n, level: D.level, xp: P.xp, reason });
    for (let l = old + 1; l <= D.level; l++) {
      const unlocks = CATALOG.filter(s => s.level === l).map(s => s.id);
      queue.push({ cash: 50 * l, xp: 0, reason: 'levelup', after: () => { GAME.emit('levelup', { level: l, unlocks }); if (window.pop) pop('LEVEL ' + l + (unlocks.length ? ' — new scooter unlocked!' : '') + '  +$' + 50 * l, 2600); } });
    }
    if (D.level > old) checkAch();
  }
  function flushQueue() { while (queue.length) { const q = queue.shift(); if (q.cash) addCash(q.cash, q.reason); if (q.xp) addXp(q.xp, q.reason); if (q.after) q.after(); } }

  /* ---------------- achievements ---------------- */
  function checkAch() {
    for (const a of ACH) {
      if (D.achievements[a.id]) continue; if (a.p(D.stats) < a.t) continue;
      D.achievements[a.id] = Date.now();
      queue.push({ cash: a.cash, xp: a.xp, reason: 'achievement:' + a.id, after: () => { GAME.emit('achievement', { id: a.id, name: a.name }); if (window.pop) pop('ACHIEVEMENT: ' + a.name, 2400); } });
    }
  }

  /* ---------------- daily bonus ---------------- */
  const dayStr = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function claimDaily() {
    const now = new Date(), today = dayStr(now); if (D.daily.last === today) return null;
    const y = new Date(now.getTime() - 864e5); D.daily.streak = D.daily.last === dayStr(y) ? D.daily.streak + 1 : 1; D.daily.last = today;
    const cash = 100 + 50 * Math.min(6, D.daily.streak - 1), xp = 50, streak = D.daily.streak;
    queue.push({ cash, xp, reason: 'daily', after: () => { GAME.emit('daily', { cash, xp, streak }); if (window.pop) pop('DAILY BONUS +$' + cash + '  (day ' + streak + ')', 2800); } });
    checkAch(); return { cash, xp, streak };
  }

  /* ---------------- public API ---------------- */
  const P = {
    MAX_LEVEL, xpForLevel,
    get cash() { return S.cash; }, get level() { return D.level; }, get totalXp() { return D.xp; },
    get xp() { return D.level >= MAX_LEVEL ? 0 : levelFromXp(D.xp).into; }, get xpToNext() { return D.level >= MAX_LEVEL ? 0 : xpForLevel(D.level); },
    get stats() { return D.stats; },
    addCash, addXp,
    catalog() { return CATALOG.map(s => Object.assign({}, s, { stats: Object.assign({}, s.stats), final: vehicleFor(s.id), owned: D.owned.includes(s.id), equipped: D.equipped === s.id, unlocked: D.level >= s.level || D.owned.includes(s.id) })); },
    catalogItem: byId,
    owned(id) { return D.owned.includes(id); },
    vehicleFor,
    buy(id) {
      const s = byId(id);
      if (D.owned.includes(s.id)) return { ok: true, msg: s.name + ' already owned' };
      if (D.level < s.level) return { ok: false, msg: s.name + ' unlocks at level ' + s.level };
      if (S.cash < s.price) return { ok: false, msg: 'Not enough cash — need $' + (s.price - S.cash) + ' more' };
      addCash(-s.price, 'buy:' + s.id); D.owned.push(s.id); D.stats.purchases++; addXp(Math.round(s.price / 10), 'purchase');
      checkAch(); save(); GAME.emit('purchase', { id: s.id }); return { ok: true, msg: s.name + ' purchased!' };
    },
    equip(id) { if (!D.owned.includes(id)) return false; D.equipped = S.eq = id; applyVehicle(); save(); GAME.emit('equip', { id }); return true; },
    cycleOwned() { const i = D.owned.indexOf(D.equipped); P.equip(D.owned[(i + 1) % D.owned.length]); return byId(D.equipped).name; },
    upgrades(id) {
      const s = byId(id), u = upOf(s.id);
      return PARTS.map(p => { const lv = u[p], info = PART_INFO[p], cost = lv >= MAX_UP ? null : Math.round(info.base * s.upMul * Math.pow(1.7, lv) / 5) * 5;
        return { part: p, name: info.name, nameHe: info.nameHe, desc: info.desc, level: lv, max: MAX_UP, cost, effect: info.effect(lv), canBuy: D.owned.includes(s.id) && cost != null && S.cash >= cost }; });
    },
    buyUpgrade(id, part) {
      const s = byId(id); if (!D.owned.includes(s.id)) return { ok: false, msg: 'Buy ' + s.name + ' first' };
      if (!PARTS.includes(part)) return { ok: false, msg: 'Unknown part' };
      const info = P.upgrades(s.id).find(x => x.part === part);
      if (info.cost == null) return { ok: false, msg: info.name + ' is maxed' };
      if (S.cash < info.cost) return { ok: false, msg: info.name + ' costs $' + info.cost };
      addCash(-info.cost, 'upgrade:' + part); const u = upOf(s.id); u[part]++; D.stats.upgrades++; addXp(Math.round(info.cost / 10), 'upgrade');
      if (s.id === D.equipped) applyVehicle(); checkAch(); save(); GAME.emit('upgrade', { id: s.id, part, level: u[part] });
      return { ok: true, msg: info.name + ' Lv ' + u[part], level: u[part] };
    },
    tuningCost() { const m = P.upgrades(D.equipped)[0]; return m.cost == null ? 0 : m.cost; },
    buyTuning() { const r = P.buyUpgrade(D.equipped, 'motor'); if (r.ok) r.msg = 'Motor Lv ' + r.level + ' (+5 km/h)'; return r; },
    achievements() { return ACH.map(a => ({ id: a.id, name: a.name, nameHe: a.nameHe, desc: a.desc, descHe: a.descHe, cash: a.cash, xp: a.xp, done: !!D.achievements[a.id], time: D.achievements[a.id] || 0, progress: Math.min(a.t, Math.floor(a.p(D.stats))), target: a.t })); },
    achievementDone(id) { return !!D.achievements[id]; },
    dailyStatus() { return { claimedToday: D.daily.last === dayStr(new Date()), streak: D.daily.streak }; },
    openCrate() {
      if (S.cash < 100) return { ok: false, msg: 'Not enough cash' };
      addCash(-100, 'crate'); const t = [0, 0, 0, 0, 50, 50, 100, 150, 250, 400], w = Math.random() < .02 ? 1000 : t[(Math.random() * t.length) | 0];
      addCash(w, 'crate-win'); D.stats.crates++; addXp(10, 'crate'); save(); return { ok: true, msg: 'Crate: +$' + w, win: w };
    },
    suspendSave(v) { saveOff = !!v; },
    resetAll() {
      queue.length = 0; D = defaults(); syncToS(); saveOff = false; save(); applyVehicle();
      GAME.emit('cash', { delta: 0, total: 0, reason: 'reset' }); GAME.emit('equip', { id: 'classic' }); return true;
    },
    save, load
  };

  load();
  GAME.hook('frame', dt => { dt = Math.min(dt, .1); frameStats(dt); flushQueue(); saveT += dt; if (saveT > 3) { saveT = 0; save(); } }, 95);
  let saveT = 0, achT = 0, distAcc = 0;
  function frameStats(dt) {
    if (GAME.state !== 'play') return; const st = D.stats; st.playTime += dt;
    if (S.v > 1 && !S.crash) { const d = S.v * dt; st.distance += d; distAcc += d; if (distAcc >= 25) { const n = Math.floor(distAcc / 25); distAcc -= n * 25; addXp(n, 'distance'); } }
    const kmh = S.v * 3.6; if (kmh > st.topSpeed) st.topSpeed = kmh;
    if (S.air) st.airTime += dt;
    achT += dt; if (achT > 1.5) { achT = 0; checkAch(); }
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  /* ---------------- events ---------------- */
  GAME.on('reward', e => {
    if (!e) return; const c = e.cash | 0; if (c) addCash(c, e.reason || 'reward');
    const x = e.xp != null ? e.xp | 0 : (c > 0 ? Math.floor(c * .4) : 0); if (x > 0) addXp(x, e.reason || 'reward');
  });
  GAME.on('jump', () => { D.stats.jumps++; checkAch(); });
  GAME.on('land', e => {
    const st = D.stats; if (e.quality === 'perfect') st.perfect++;
    if (e.air > st.bestAir) st.bestAir = e.air;
    if (Math.abs(e.spin) >= 340) st.spins++; if (e.flips >= 1) st.flips++; checkAch();
  });
  GAME.on('trick', e => { if (e.clean !== false) { D.stats.tricks++; checkAch(); } });
  GAME.on('crash', () => { D.stats.crashes++; checkAch(); });
  GAME.on('wheelie', e => { if (e.time > D.stats.bestWheelie) D.stats.bestWheelie = e.time; checkAch(); });
  GAME.on('grind:end', e => { if (!e.fail) { D.stats.grinds++; checkAch(); } });
  GAME.on('score', e => { if (e.combo > D.stats.bestCombo) { D.stats.bestCombo = e.combo; checkAch(); } });
  GAME.on('coin', () => { D.stats.coins++; });
  GAME.on('race:finish', e => { D.stats.races++; if (e.medal === 'gold' || e.newBest) D.stats.raceWins++; checkAch(); });
  GAME.on('state', e => { if (e.state === 'play') claimDaily(); });
  return P;
})();
