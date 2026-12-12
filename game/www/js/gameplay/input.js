/* Input: touch buttons (data-k) + keyboard -> shared key state k.
   OWNER: W5 UI/UX Designer (touch layout/feel); W1 reads k in physics.
   Contract: global k with boolean-ish fields:
     t throttle, b brake, l left, r right, j jump, w wheelie/boost, nh no-hands, oh one-hand, x TRICK (keyboard F or X)
     W5 must give every key an on-screen touch button (x = "TRICK" button, new in v3.0).
   GAME.input.analog = {steer:-1..1, throttle:0..1} is optional (joystick support). */
const k = {};
GAME.input = { keys: k, analog: { steer: 0, throttle: 0 } };
document.querySelectorAll('[data-k]').forEach(e => {
  const n = e.dataset.k, d = v => ev => { ev.preventDefault(); k[n] = v; e.classList.toggle('on', !!v); };
  e.onpointerdown = ev => { e.setPointerCapture(ev.pointerId); d(1)(ev); };
  e.onpointerup = e.onpointercancel = d(0);
});
const KM = { ArrowLeft: 'l', ArrowRight: 'r', ArrowUp: 't', ArrowDown: 'b', a: 'l', d: 'r', w: 't', s: 'b', ' ': 'j', q: 'w', e: 'nh', r: 'oh', f: 'x', x: 'x' };
addEventListener('keydown', e => { if (KM[e.key]) k[KM[e.key]] = 1; });
addEventListener('keyup', e => { if (KM[e.key]) k[KM[e.key]] = 0; });
/* release everything when the app is backgrounded (stuck throttle otherwise) */
document.addEventListener('visibilitychange', () => { if (document.hidden) for (const n in k) k[n] = 0; });
