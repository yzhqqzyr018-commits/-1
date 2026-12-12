/* Animation system core: pose layers, parametric blend (blend-tree equivalent), cross-fades,
   spring-damper secondary motion, two-bone IK for the rigged rider and the segmented NPCs.
   OWNER: W11 AAA Animation Director.
   Contract (window.ANIM): W11 defines it; other workers only call what is documented here.
     ANIM.state   current rider state name ('ride'|'brake'|'air'|'land'|'crash'|'getup'|'trick:<id>'|...)
   Phase-0: empty shell. */
window.ANIM = window.ANIM || { state: 'ride' };
