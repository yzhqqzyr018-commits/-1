/* Scooter animation + rig placement: rig follows physics, wheel spin, steering, suspension, lean,
   jump/landing squash, crash stars.
   OWNER: W11 AAA Animation Director.   (Phase-0: v2.9 per-frame code moved here unchanged)
   Rules: piv = physics truth (position/heading/pitch/lean straight from S, no lag). Any extra
   visual motion (suspension, bar steering, wheel spin, landing squash, trick part rotation) goes on
   B / SB / the model's userData.parts — never write S. */
/* ---- per-frame: place the rig from the physics state ---- */
GAME.hook('frame', dt => {
  piv.position.set(S.x, S.y + .7 - Math.abs(S.cz) * .35, S.z);
  piv.rotation.set(S.air ? S.pit : S.gp - S.wh, S.h + S.spin, S.lean + S.cz);
  fw.rotation.x += S.v * dt / .13; rw.rotation.x += S.v * dt / .13;
  st.visible = !!S.crash; st.rotation.y += 6 * dt;
}, 20);
