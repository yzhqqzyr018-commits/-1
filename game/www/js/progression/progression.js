/* Progression: save game, cash, scooter catalog, purchases, tuning, crates, achievements.
   OWNER: W7 Progression Developer.  (Phase-0 split of v2.9 game.js save/crates/tuning + shop.js catalog)
   Contract (window.PROG):
     PROG.cash / PROG.addCash(n, reason)        cash lives in S.cash (v2.9 compat) — always go through addCash
     PROG.catalog() -> [{id,name,price,level,desc,stats:{speed,accel,handling,jump}, hue?}]
     PROG.catalogItem(id), PROG.owned(id), PROG.buy(id) -> {ok,msg}, PROG.equip(id)
     PROG.save() / PROG.load()                  localStorage, versioned, migrates the v2.9 'g' key
     listens 'reward' {cash, xp, reason}  — every gameplay payout arrives through this event
     emits 'cash' {delta,total,reason}, 'equip' {id}, 'purchase' {id}, 'levelup', 'achievement'
   Sets GAME.vehicle (physics tuning) whenever the equipped scooter or its upgrades change. */
window.PROG = (function () {
  'use strict';
  const CATALOG = [
    { id: 'classic', name: 'CITY RIDER', price: 0, hue: 0, bonus: 0, acc: 1, img: 'img/shop-classic.png', desc: 'The original mint-green scooter. Easy to control, great for learning tricks.' },
    { id: 'blaze', name: 'BLAZE X', price: 400, hue: 190, bonus: 22, acc: 1.35, img: 'img/shop-blaze.png', desc: 'Same frame, fire-red paint and a tuned motor. +22 km/h top speed and a much faster launch.' }
  ];
  const byId = id => CATALOG.find(s => s.id === id) || CATALOG[0];
  function load() {
    try { const sv = JSON.parse(localStorage.g || '{}'); S.cash = sv.c | 0; S.lvl = sv.l | 0; S.own = Array.isArray(sv.o) ? sv.o : ['classic']; S.eq = sv.e || 'classic'; } catch (e) { }
    S.own = S.own || ['classic']; S.eq = S.eq || 'classic';
  }
  function save() { try { localStorage.g = JSON.stringify({ c: S.cash, l: S.lvl, o: S.own, e: S.eq }); } catch (e) { } }
  function applyVehicle() { const s = byId(S.eq); window.scBonus = s.bonus; window.scAcc = s.acc; }
  load(); applyVehicle();
  let saveT = 0;
  GAME.hook('frame', dt => { saveT += dt; if (saveT > 3) { saveT = 0; save(); } }, 95);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  const P = {
    get cash() { return S.cash; },
    addCash(n, reason) { S.cash = Math.max(0, S.cash + n); GAME.emit('cash', { delta: n, total: S.cash, reason }); },
    catalog() { return CATALOG.slice(); },
    catalogItem: byId,
    owned(id) { return S.own.includes(id); },
    buy(id) {
      const s = byId(id);
      if (S.own.includes(id)) return { ok: true, msg: s.name + ' already owned' };
      if (S.cash < s.price) return { ok: false, msg: 'Not enough cash — need $' + (s.price - S.cash) + ' more' };
      P.addCash(-s.price, 'buy:' + id); S.own.push(id); save(); GAME.emit('purchase', { id }); return { ok: true, msg: s.name + ' purchased!' };
    },
    equip(id) { if (!S.own.includes(id)) return false; S.eq = id; applyVehicle(); save(); GAME.emit('equip', { id }); return true; },
    cycleOwned() { const i = S.own.indexOf(S.eq); P.equip(S.own[(i + 1) % S.own.length]); return byId(S.eq).name; },
    tuningCost() { return 200 + 150 * S.lvl; },
    buyTuning() { const c = P.tuningCost(); if (S.cash < c) return { ok: false, msg: 'Tuning costs $' + c }; P.addCash(-c, 'tuning'); S.lvl++; save(); return { ok: true, msg: 'Tuning Lv ' + S.lvl + ' (+5 km/h)' }; },
    openCrate() { if (S.cash < 100) return { ok: false, msg: 'Not enough cash' }; P.addCash(-100, 'crate'); const w = [0, 50, 50, 150, 300, 1000][R() * 6 | 0]; P.addCash(w, 'crate-win'); save(); return { ok: true, msg: 'Crate: +$' + w, win: w }; },
    save, load
  };
  /* the ONLY way gameplay pays the player: GAME.emit('reward', {cash, xp, reason}) (W6 score/modes, coins, races) */
  GAME.on('reward', e => { if (e && e.cash) P.addCash(e.cash | 0, e.reason || 'reward'); });
  return P;
})();
