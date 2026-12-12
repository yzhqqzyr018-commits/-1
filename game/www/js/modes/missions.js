/* Game modes registry: missions, stunt challenges, time trials, checkpoint sprints.
   OWNER: W6 Game Modes Developer.
   Contract (window.MODES):
     MODES.list() -> [{id, title, desc, type:'race'|'stunt'|'collect'|'trial'|'free', zone, reward:{cash,xp},
                       best, stars(0-3), locked, unlockLevel}]
     MODES.start(id), MODES.abort(), MODES.active -> {id, state, timeLeft, objective, progress}
     emits 'mode:start' {id}, 'mode:progress' {id, text, ratio}, 'mode:end' {id, success, stars, reward}
   Phase-0: only the v2.9 city race + free ride exist. */
window.MODES = (function () {
  const list = [
    { id: 'free', title: 'FREE RIDE', desc: 'Explore the skatepark and the city.', type: 'free', reward: null },
    { id: 'city_race', title: 'CITY RACE', desc: '3 laps around the city ring road.', type: 'race', reward: { cash: 100 } }
  ];
  return {
    active: null,
    list() { return list.slice(); },
    start(id) { if (id === 'city_race' && window.RACE) RACE.start(); GAME.emit('mode:start', { id }); },
    abort() { if (window.RACE) RACE.reset(); this.active = null; }
  };
})();
