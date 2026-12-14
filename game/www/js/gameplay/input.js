/* Input: touch buttons (data-k) + keyboard -> shared key state k.
   OWNER: W5 UI/UX Designer (touch layout/feel); W1 reads k in physics.
   Contract: global k with boolean-ish fields:
     t throttle, b brake, l left, r right, j jump, w wheelie/boost, nh no-hands, oh one-hand, x TRICK (keyboard F or X)
   Every key has an on-screen button (data-k="x" = TRICK).
   GAME.input.analog = {steer:-1..1, throttle:0..1} is optional (joystick support).
   Touch: one pointer per button (pointer events + capture), several fingers at once, a finger may slide between the two
   steering buttons, every pointer is released on cancel / lost capture / blur / tab hidden (no stuck keys). */
const k = {};
GAME.input = { keys: k, analog: { steer: 0, throttle: 0 } };
(function () {
  const cnt = {}, ptr = new Map();            /* key -> number of fingers holding it ; pointerId -> key */
  const btn = {};
  function set(n, v) { cnt[n] = Math.max(0, (cnt[n] || 0) + v); const on = cnt[n] > 0; k[n] = on ? 1 : 0; if (btn[n]) btn[n].classList.toggle('on', on); }
  function press(id, n) { if (ptr.get(id) === n) return; release(id); ptr.set(id, n); set(n, 1); }
  function release(id) { const n = ptr.get(id); if (n === undefined) return; ptr.delete(id); set(n, -1); }
  document.querySelectorAll('[data-k]').forEach(e => {
    const n = e.dataset.k; btn[n] = e; e.style.touchAction = 'none';
    e.addEventListener('pointerdown', ev => { ev.preventDefault(); try { e.setPointerCapture(ev.pointerId); } catch (_) { } press(ev.pointerId, n); });
    e.addEventListener('pointermove', ev => {
      if (!ptr.has(ev.pointerId) || (n !== 'l' && n !== 'r')) return;
      const a = btn.l.getBoundingClientRect(), b = btn.r.getBoundingClientRect(), mid = (a.right + b.left) / 2;
      const want = ev.clientX < mid ? 'l' : 'r'; if (want !== ptr.get(ev.pointerId) && ev.clientY > a.top - 40) press(ev.pointerId, want);
    });
    const up = ev => { release(ev.pointerId); };
    e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('lostpointercapture', up);
    e.addEventListener('contextmenu', ev => ev.preventDefault());
  });
  function releaseAll() { [...ptr.keys()].forEach(release); for (const n in k) { k[n] = 0; cnt[n] = 0; if (btn[n]) btn[n].classList.remove('on'); } }
  GAME.input.releaseAll = releaseAll;
  const KM = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 't', ArrowDown: 'b', a: 'l', d: 'r', w: 't', s: 'b', ' ': 'j', q: 'w', e: 'nh', r: 'oh', f: 'x', x: 'x' };
  addEventListener('keydown', e => { const n = KM[e.key]; if (n) { k[n] = 1; if (btn[n]) btn[n].classList.add('on'); if (e.key.startsWith('Arrow') || e.key === ' ') e.preventDefault(); } });
  addEventListener('keyup', e => { const n = KM[e.key]; if (n) { k[n] = cnt[n] > 0 ? 1 : 0; if (btn[n] && !cnt[n]) btn[n].classList.remove('on'); } });
  /* release everything when the app is backgrounded / loses focus (stuck throttle otherwise) */
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); });
  addEventListener('blur', () => [...ptr.keys()].forEach(release));
})();
