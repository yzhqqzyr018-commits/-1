/* Trick detection layer (tailwhip, barspin, flips, spins, grinds, manuals, combos-in-air).
   OWNER: W1 Gameplay Developer.
   Contract:
     TRICKS.ids     fixed trick id list (W11 animates exactly these ids, W6 scores them):
                    'spin' 'backflip' 'frontflip' 'tailwhip' 'barspin' 'superman' 'nohander' 'onehander'
                    'wheelie' 'manual' 'nosemanual' 'grind' 'boardslide'
     TRICKS.active  null on the ground, else the trick being performed right now:
                    {id, t: seconds since start, dur: seconds for one full rotation/pose (0 = held pose),
                     dir: +1|-1, count: completed rotations so far}
     events  'trick:start' {id, dir}
             'trick'       {id, name, count, air, clean}   each completed trick element (on landing for air tricks)
             'trick:fail'  {id}                            bailed mid-trick
             'combo:end'   {tricks:[...], clean}           on landing / bail
     Input: k.x = TRICK button (W5 provides it on screen + keyboard F); W1 decides the trick mapping and
     documents it in this header and in docs/studio/CONTROLS.md. Phase-0: no tricks detected yet. */
window.TRICKS = {
  ids: ['spin', 'backflip', 'frontflip', 'tailwhip', 'barspin', 'superman', 'nohander', 'onehander',
        'wheelie', 'manual', 'nosemanual', 'grind', 'boardslide'],
  active: null,
  list: []
};
