/* Visual effects: dust/sparks/landing puffs, tire marks, speed lines, confetti, screen shake.
   OWNER: W8 Audio & Effects Developer.
   Contract (window.FX): FX.burst(type, pos, opts), FX.shake(amount, seconds); listens to GAME events
   (land, crash, coin, jump, race:finish, achievement …). Must use pooled/instanced geometry (mobile). */
window.FX = { burst() { }, shake() { } };
