/* Audio: engine/motor sound, SFX, ambience, music — 100 % synthesised WebAudio (no samples, no licence risk).
   OWNER: W8 Audio & Effects Developer.
   Contract (window.AUDIO):
     AUDIO.init()            create/resume the context (also done automatically on the first user gesture)
     AUDIO.play(name, opts)  one-shot by name: coin land crash collide jump whoosh chime fanfare jingle beep go click ...
     AUDIO.ui(name)          UI sounds for W5: click back toggle open close tab start buy error confirm tick
     AUDIO.setVolume('sfx'|'music', 0..1)   (writes GAME.settings through GAME.set)
     AUDIO.debug()           snapshot of the graph for QA (state, buses, loop gains, voices, music step/intensity)
   Graph: loops/one-shots -> sfx bus / amb bus / music bus -> master -> compressor -> destination (ONE AudioContext).
   Continuous sounds (motor, tyre, wind, brake, grind, ambience, music) are created ONCE and only modulated
   (gain / frequency) from a frame hook: no per-frame node creation. One-shots are short, voice-capped.
   Listens to GAME events: takeoff jump land crash collide wheelie grind:* trick:* combo:end coin score reward race:*
   mode:* achievement levelup zone:enter/leave settings state purchase equip upgrade respawn ui:*  — and suspends on document.hidden. */
window.AUDIO = (function () {
  'use strict';
  const ST = GAME.settings;
  let AC = null, master, comp, bSfx, bMus, bAmb, noiseW = null, noiseP = null;
  let voices = 0, volDirty = true, duck = 1, lastHidden = false;
  const MAXV = 26;
  const L = {};            // continuous loops
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sm = (c, t, r, dt) => c + (t - c) * Math.min(1, r * dt);
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  const muted = () => !!(window.muted || ST.muted);

  /* ------------------------------------------------------------ context + buses */
  function mkNoise(pink) {
    const n = AC.sampleRate * 2, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (!pink) { d[i] = w; continue; }
      b0 = .99886 * b0 + w * .0555179; b1 = .99332 * b1 + w * .0750759; b2 = .969 * b2 + w * .153852; b3 = .8665 * b3 + w * .3104856;
      b4 = .55 * b4 + w * .5329522; b5 = -.7616 * b5 - w * .016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * .5362) * .11; b6 = w * .115926;
    }
    return b;
  }
  function init() {
    if (AC) { if (AC.state !== 'running' && !document.hidden) { try { AC.resume(); } catch (e) { } } return; }
    try {
      AC = new (window.AudioContext || window.webkitAudioContext)();
      master = AC.createGain(); comp = AC.createDynamicsCompressor();
      comp.threshold.value = -14; comp.knee.value = 18; comp.ratio.value = 5; comp.attack.value = .004; comp.release.value = .2;
      master.connect(comp); comp.connect(AC.destination);
      bSfx = AC.createGain(); bMus = AC.createGain(); bAmb = AC.createGain();
      bSfx.connect(master); bMus.connect(master); bAmb.connect(master);
      noiseW = mkNoise(false); noiseP = mkNoise(true);
      buildLoops(); volDirty = true; applyVol(true);
      if (document.hidden) AC.suspend(); else AC.resume();
    } catch (e) { console.warn('[AUDIO] init failed', e); AC = null; }
  }
  function applyVol(now) {
    if (!AC) return;
    const off = muted() || document.hidden, t = AC.currentTime;
    const set = (g, v) => { if (now) g.gain.value = v; else g.gain.setTargetAtTime(v, t, .05); };
    set(master, off ? 0 : 1);
    set(bSfx, clamp(ST.sfx, 0, 1));
    set(bAmb, clamp(ST.sfx, 0, 1) * .75);
    volDirty = false;
  }

  /* ------------------------------------------------------------ one-shot helpers (pooled by voice cap) */
  function endVoice() { voices--; }
  function tone(o) {   // {f, f2, dur, type, vol, delay, bus, att, lp, pan}
    if (!AC || voices >= MAXV) return;
    const t = AC.currentTime + (o.delay || 0), d = o.dur || .15, osc = AC.createOscillator(), g = AC.createGain();
    osc.type = o.type || 'sine'; osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + d);
    const a = o.att || .005, v = Math.max(.0002, o.vol == null ? .2 : o.vol);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    let n = osc; if (o.lp) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.lp; n.connect(f); n = f; }
    n.connect(g); let out = g;
    if (o.pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; }
    out.connect(o.bus || bSfx); voices++; osc.onended = endVoice; osc.start(t); osc.stop(t + d + .03);
  }
  function noise(o) {  // {dur, type, f, f2, q, vol, delay, bus, att, pan, pink}
    if (!AC || voices >= MAXV) return;
    const t = AC.currentTime + (o.delay || 0), d = o.dur || .2, src = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
    src.buffer = o.pink ? noiseP : noiseW; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1;
    f.frequency.setValueAtTime(o.f || 1000, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.f2), t + d);
    const a = o.att || .004, v = Math.max(.0002, o.vol == null ? .2 : o.vol);
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    src.connect(f); f.connect(g); let out = g;
    if (o.pan && AC.createStereoPanner) { const p = AC.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; }
    out.connect(o.bus || bSfx); voices++; src.onended = endVoice; src.start(t, Math.random() * 1.5, d + .03);
  }
  function duckMusic(amt, rel) { duck = Math.min(duck, amt); duckRel = rel || 1.2; }
  let duckRel = 1.2;

  /* ------------------------------------------------------------ ride surface (what the tyres roll on)
     cls: 'asphalt' (city) | 'concrete' (park plaza / boxes / stairs) | 'wood' (ramps, decks, banks) | 'steel' (coping, rails).
     Sampled ~14x/s from GAME.world.surfaceAt (analytic ride surfaces, mat + kind); falls back to zone + ground pitch. */
  const SURF = { cls: 'concrete', mat: '', kind: '', prevKind: '', t: 0 };
  function classify(mat, kind) {
    const m = mat || '';
    if (/coping|steel|metal|galv|rail/.test(m)) return 'steel';
    if (/wood|ramp|stair_wood|plank/.test(m) && !/side/.test(m)) return 'wood';
    if (/concrete|plaza|smooth|paint|stone|asphalt/.test(m)) return 'concrete';
    return kind === 'qp' || kind === 'bank' || kind === 'kicker' || kind === 'roll' || kind === 'spine' || kind === 'deck' ? 'wood' : 'concrete';
  }
  function sampleSurface(dt, play) {
    SURF.t -= dt; if (SURF.t > 0 && !SURF.force) return; SURF.t = .07; SURF.force = false;
    if (!play) return;
    let cls = null, mat = '', kind = '';
    if (S.grind) { cls = 'steel'; kind = 'rail'; }
    else {
      const W = GAME.world, r = W && W.surfaceAt ? W.surfaceAt(S.x, S.z, S.y + .3) : null;
      if (r && r.s && Math.abs(r.y - S.y) < (S.air ? 1.5 : .5)) { mat = r.s.mat || ''; kind = r.s.kind || ''; cls = classify(mat, kind); }
      else if (S.x > 93 && zoneId !== 'summit') cls = 'asphalt';
      else if (zoneId === 'city') cls = 'asphalt';
      else cls = Math.abs(S.gp || 0) > .13 && !(r && r.s) && S.x < 93 ? 'wood' : 'concrete';
    }
    if (kind !== SURF.kind) {
      // lip crossings: roll over the steel coping when entering / leaving a transition at speed
      const lip = (SURF.kind === 'qp' || SURF.kind === 'bank' || SURF.kind === 'spine') !== (kind === 'qp' || kind === 'bank' || kind === 'spine');
      if (lip && !S.air && Math.abs(S.v) > 4 && (kind === 'deck' || SURF.kind === 'deck') && AC && !muted() && !document.hidden) SND.coping({ s: clamp(Math.abs(S.v) / 14, .25, 1) });
      SURF.prevKind = SURF.kind; SURF.kind = kind;
    }
    SURF.mat = mat; SURF.cls = cls;
  }

  /* ------------------------------------------------------------ the sound bank */
  const SND = {
    coin(o) {
      const c = clamp((o && o.combo) || 1, 1, 14), st = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31][c - 1], f = mtof(79 + st * .75);
      tone({ f, dur: .16, type: 'triangle', vol: .13, att: .002 }); tone({ f: f * 1.5, dur: .3, type: 'sine', vol: .1, delay: .05, att: .002 });
      tone({ f: f * 3, dur: .1, type: 'sine', vol: .03, delay: .05 });
    },
    jump(o) {
      const s = clamp(((o && o.speed) || 6) / 20, .3, 1);
      noise({ dur: .28, type: 'bandpass', f: 350, f2: 2200, q: 1.4, vol: .1 * s + .04 });
      tone({ f: 180, f2: 420, dur: .14, type: 'triangle', vol: .06 });
    },
    land(o) {
      const imp = clamp(((o && o.impact) || 4) / 12, .15, 1), q = o && o.quality, cls = SURF.cls;
      if (cls === 'wood') {         // deep hollow boom + plank rattle
        tone({ f: 96, f2: 38, dur: .55, type: 'sine', vol: .5 * imp + .1, att: .002 });
        tone({ f: 190, f2: 80, dur: .3, type: 'triangle', vol: .12 * imp, att: .002 });
        noise({ dur: .22, type: 'bandpass', f: 170, f2: 110, q: 2.2, vol: .34 * imp + .04, pink: true });
        noise({ dur: .18, type: 'bandpass', f: 800, f2: 420, q: 3, vol: .07 * imp, delay: .03, pink: true });
      } else if (cls === 'concrete') {   // sharp slap + hiss of the dust puff
        tone({ f: 150, f2: 62, dur: .14, type: 'sine', vol: .32 * imp + .06, att: .001 });
        noise({ dur: .05, type: 'highpass', f: 1400, q: .6, vol: .3 * imp + .06, att: .001 });
        noise({ dur: .2, type: 'bandpass', f: 3200, f2: 1500, q: .8, vol: .1 * imp, delay: .01, pink: true });
      } else if (cls === 'steel') {      // landing on metal: dull hit + clang
        tone({ f: 130, f2: 60, dur: .15, type: 'sine', vol: .26 * imp + .05, att: .001 });
        SND.clang({ s: .6 + imp * .6 });
      } else {
        tone({ f: 140, f2: 45, dur: .22, type: 'sine', vol: .45 * imp + .08, att: .002 });
        noise({ dur: .14, type: 'lowpass', f: 1800, f2: 300, q: .7, vol: .3 * imp + .04, pink: true });
      }
      noise({ dur: .07, type: 'highpass', f: 3000, q: .5, vol: .06 * imp });   // tyre chirp
      if (q === 'perfect') { SND.chime({ n: 3, bright: 1 }); }
      else if (q === 'clean' || (o && o.clean && q !== 'sloppy')) SND.chime({ n: 2 });
      else if (q === 'sloppy') noise({ dur: .3, type: 'bandpass', f: 900, q: 2, vol: .08, delay: .03, pink: true });
    },
    chime(o) {
      const n = (o && o.n) || 2, b = (o && o.bright) ? 1.3 : 1, base = 74;
      for (let i = 0; i < n; i++) { const f = mtof(base + [0, 4, 7, 12][i]); tone({ f, dur: .45, type: 'sine', vol: .09 * b, delay: .05 + i * .07, att: .003 }); tone({ f: f * 2.01, dur: .25, type: 'sine', vol: .03 * b, delay: .05 + i * .07 }); }
    },
    crash(o) {
      const imp = clamp(((o && o.impact) || 8) / 20, .3, 1);
      tone({ f: 120, f2: 30, dur: .45, type: 'sine', vol: .6 * imp, att: .002 });
      noise({ dur: .25, type: 'lowpass', f: 2500, f2: 200, vol: .45 * imp, pink: true });
      noise({ dur: .9, type: 'bandpass', f: 2600, f2: 380, q: 1.8, vol: .16 * imp, delay: .08 });           // asphalt scrape
      tone({ f: 330, f2: 90, dur: .3, type: 'square', vol: .05, delay: .02, lp: 900 });                       // plastic rattle
      duckMusic(.3, 1.6);
    },
    collide(o) {
      const imp = clamp(((o && o.impact) || 7) / 14, .3, 1);
      tone({ f: 220, f2: 80, dur: .16, type: 'sine', vol: .35 * imp, att: .002 });
      tone({ f: 900, f2: 400, dur: .05, type: 'triangle', vol: .12 * imp });
      noise({ dur: .08, type: 'bandpass', f: 1500, q: 1, vol: .15 * imp });
    },
    whoosh(o) {
      const p = (o && o.pan) || 0, s = (o && o.s) || 1;
      noise({ dur: .32, type: 'bandpass', f: 500, f2: 2600, q: 1.1, vol: .1 * s, pan: p, att: .06 });
      noise({ dur: .22, type: 'bandpass', f: 1800, f2: 500, q: 1, vol: .05 * s, pan: -p, delay: .18, att: .03 });
    },
    trickDone(o) { const c = clamp((o && o.count) || 1, 1, 6); tone({ f: mtof(76 + c * 2), dur: .2, type: 'triangle', vol: .09 }); tone({ f: mtof(83 + c * 2), dur: .3, type: 'sine', vol: .07, delay: .06 }); },
    fail() { tone({ f: 220, f2: 90, dur: .3, type: 'sawtooth', vol: .07, lp: 700 }); noise({ dur: .2, type: 'lowpass', f: 700, vol: .08, pink: true }); },
    cheer(o) {     // crowd cheer swell, scaled 0..1 (bigger = longer, louder, more claps / whoops)
      const sc = clamp((o && o.s) || .5, .1, 1), d = 1.1 + sc * 2.2, v = (.05 + sc * .12) * clamp((o && o.near) || .6, .25, 1), pn = Math.random() * .8 - .4;
      noise({ dur: d, type: 'bandpass', f: 520, f2: 1250, q: .9, vol: v, bus: bAmb, att: .22 + sc * .15, pink: true, pan: pn });
      noise({ dur: d * .8, type: 'bandpass', f: 1700, f2: 2700, q: 1.1, vol: v * .5, bus: bAmb, att: .3, delay: .05, pan: -pn });
      const nc = 2 + (sc * 7 | 0); for (let i = 0; i < nc; i++) noise({ dur: .05, type: 'bandpass', f: 1800 + Math.random() * 1400, q: 1.6, vol: v * .5, bus: bAmb, delay: .25 + Math.random() * d * .7, pan: Math.random() * 1.6 - .8 });
      if (sc > .45) for (let i = 0; i < 2; i++) tone({ f: 420 + Math.random() * 120, f2: 640 + Math.random() * 160, dur: .38, type: 'triangle', vol: v * .18, bus: bAmb, delay: .1 + i * .22 + Math.random() * .15, att: .05, lp: 1800, pan: Math.random() - .5 });
    },
    ooh(o) {       // crowd groan on a bail: falling vowel
      const v = .07 * clamp((o && o.near) || .6, .25, 1), pn = Math.random() * .6 - .3;
      noise({ dur: 1.1, type: 'bandpass', f: 560, f2: 280, q: 1.4, vol: v * 1.6, bus: bAmb, att: .14, pink: true, pan: pn });
      tone({ f: 300, f2: 170, dur: 1.0, type: 'sawtooth', vol: v * .35, bus: bAmb, lp: 520, att: .12, pan: pn });
      tone({ f: 226, f2: 130, dur: .95, type: 'sawtooth', vol: v * .3, bus: bAmb, lp: 480, att: .14, delay: .06, pan: -pn });
    },
    clang(o) {   // grind hit: inharmonic metal ring
      const s = (o && o.s) || 1;
      tone({ f: 1180, dur: .35, type: 'sine', vol: .08 * s, att: .001 }); tone({ f: 1760, dur: .22, type: 'sine', vol: .05 * s }); tone({ f: 2630, dur: .12, type: 'sine', vol: .03 * s });
      noise({ dur: .09, type: 'highpass', f: 3500, vol: .1 * s });
    },
    ringoff(o) {   // leaving a rail: the tube keeps ringing; pitch follows the speed, tail ~0.6 s
      const s = clamp((o && o.s) || .6, .2, 1), f = 1500 + s * 700;
      tone({ f, f2: f * .94, dur: .65, type: 'sine', vol: .06 * s, att: .002 }); tone({ f: f * 1.51, f2: f * 1.46, dur: .45, type: 'sine', vol: .035 * s });
      tone({ f: f * 2.34, dur: .3, type: 'sine', vol: .02 * s }); noise({ dur: .12, type: 'highpass', f: 4200, vol: .05 * s });
    },
    coping(o) {    // rolling across the steel coping lip: short metallic knock + ring
      const s = clamp((o && o.s) || .5, .2, 1);
      tone({ f: 640, f2: 560, dur: .22, type: 'sine', vol: .06 * s, att: .001 }); tone({ f: 1330, dur: .18, type: 'sine', vol: .035 * s });
      noise({ dur: .05, type: 'bandpass', f: 2400, q: 3, vol: .08 * s });
    },
    plank(o) {     // wood ramp panel seam thump
      const s = clamp((o && o.s) || .5, .2, 1);
      tone({ f: 130, f2: 90, dur: .09, type: 'sine', vol: .07 * s, att: .001 }); noise({ dur: .05, type: 'bandpass', f: 520, q: 1.6, vol: .05 * s });
    },
    joint(o) {     // concrete expansion joint clack
      const s = clamp((o && o.s) || .5, .2, 1);
      noise({ dur: .035, type: 'bandpass', f: 1500, q: 2.2, vol: .09 * s, att: .001 }); tone({ f: 210, f2: 150, dur: .05, type: 'sine', vol: .045 * s, att: .001 });
    },
    beep() { tone({ f: 523, dur: .2, type: 'sine', vol: .22, att: .003 }); tone({ f: 1046, dur: .12, type: 'sine', vol: .04 }); },
    go() { tone({ f: 1046, dur: .6, type: 'sine', vol: .26, att: .003 }); tone({ f: 1568, dur: .5, type: 'triangle', vol: .08 }); tone({ f: 523, dur: .6, type: 'triangle', vol: .08 }); },
    gate() { tone({ f: 1318, f2: 1568, dur: .1, type: 'sine', vol: .1 }); },
    lap() { tone({ f: 784, dur: .14, type: 'triangle', vol: .12 }); tone({ f: 1174, dur: .3, type: 'triangle', vol: .12, delay: .1 }); },
    fanfare() {
      const seq = [[60, 0], [64, .14], [67, .28], [72, .42], [76, .64], [79, .84]];
      seq.forEach(([m, d]) => { tone({ f: mtof(m), dur: .5, type: 'sawtooth', vol: .07, delay: d, lp: 2200, att: .01 }); tone({ f: mtof(m + 12), dur: .4, type: 'sine', vol: .05, delay: d }); });
      [60, 64, 67, 72].forEach(m => tone({ f: mtof(m), dur: 1.4, type: 'triangle', vol: .09, delay: 1.0, att: .02, lp: 1800 }));
      noise({ dur: 1.2, type: 'highpass', f: 6000, vol: .05, delay: 1.0, att: .05 });
      duckMusic(.25, 3.2);
    },
    jingle() {
      [72, 76, 79, 84].forEach((m, i) => { const f = mtof(m); tone({ f, dur: .5, type: 'sine', vol: .12, delay: i * .1, att: .003 }); tone({ f: f * 2, dur: .35, type: 'sine', vol: .05, delay: i * .1 }); tone({ f: f * 3.01, dur: .2, type: 'sine', vol: .02, delay: i * .1 }); });
      duckMusic(.4, 2);
    },
    buy() { tone({ f: 1568, dur: .12, type: 'triangle', vol: .1 }); tone({ f: 2093, dur: .5, type: 'sine', vol: .1, delay: .08 }); noise({ dur: .05, type: 'highpass', f: 5000, vol: .05, delay: .08 }); },
    respawn() { noise({ dur: .45, type: 'bandpass', f: 2400, f2: 300, q: 1.2, vol: .08, att: .1 }); tone({ f: 300, f2: 700, dur: .3, type: 'sine', vol: .05 }); },
    click() { tone({ f: 1500, f2: 900, dur: .05, type: 'triangle', vol: .09, att: .001 }); },
    back() { tone({ f: 900, f2: 500, dur: .07, type: 'triangle', vol: .09, att: .001 }); },
    toggle() { tone({ f: 700, dur: .05, type: 'triangle', vol: .08 }); tone({ f: 1050, dur: .06, type: 'triangle', vol: .07, delay: .05 }); },
    open() { tone({ f: 500, f2: 1000, dur: .12, type: 'sine', vol: .08 }); noise({ dur: .12, type: 'bandpass', f: 1200, f2: 2500, vol: .03 }); },
    close() { tone({ f: 900, f2: 450, dur: .12, type: 'sine', vol: .08 }); },
    tab() { tone({ f: 1200, dur: .04, type: 'sine', vol: .07, att: .001 }); },
    tick() { tone({ f: 2000, dur: .02, type: 'sine', vol: .05, att: .001 }); },
    start() { tone({ f: 392, dur: .12, type: 'triangle', vol: .1 }); tone({ f: 587, dur: .12, type: 'triangle', vol: .1, delay: .08 }); tone({ f: 784, dur: .35, type: 'triangle', vol: .12, delay: .16 }); },
    confirm() { tone({ f: 880, dur: .08, type: 'triangle', vol: .09 }); tone({ f: 1320, dur: .16, type: 'triangle', vol: .09, delay: .07 }); },
    error() { tone({ f: 200, dur: .14, type: 'square', vol: .06, lp: 600 }); tone({ f: 160, dur: .2, type: 'square', vol: .06, delay: .12, lp: 600 }); },
    upgrade() { [0, 4, 7, 12].forEach((s, i) => tone({ f: mtof(67 + s), dur: .18, type: 'triangle', vol: .09, delay: i * .06 })); }
  };
  const ALIAS = { bonk: 'collide', thud: 'land', win: 'fanfare', levelup: 'jingle', achievement: 'jingle', bell: 'chime', trick: 'trickDone', ding: 'lap', ui: 'click' };
  function play(name, opts) { if (!AC || muted() || document.hidden) return; const f = SND[ALIAS[name] || name]; if (f) { try { f(opts); } catch (e) { } } }
  function ui(name) { play(SND[name] ? name : 'click'); }

  /* ------------------------------------------------------------ continuous loops (created once) */
  function loopNoise(buf, type, f, q) {
    const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain();
    s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1; g.gain.value = 0;
    s.connect(fl); fl.connect(g); s.start(0, Math.random()); return { src: s, f: fl, g };
  }
  function buildLoops() {
    // electric motor: saw + sine whine (+ boost layer). pitch ~ speed, level ~ throttle
    const mo = AC.createGain(); mo.gain.value = 0; mo.connect(bSfx);
    const mf = AC.createBiquadFilter(); mf.type = 'lowpass'; mf.frequency.value = 700; mf.Q.value = 2; mf.connect(mo);
    const o1 = AC.createOscillator(), o2 = AC.createOscillator(), o3 = AC.createOscillator(), wg = AC.createGain(), bg = AC.createGain();
    o1.type = 'sawtooth'; o2.type = 'triangle'; o3.type = 'sine'; o1.frequency.value = o2.frequency.value = 80; o3.frequency.value = 700;
    wg.gain.value = .0; bg.gain.value = .35;
    o1.connect(mf); o2.connect(bg); bg.connect(mf); o3.connect(wg); wg.connect(mo); o1.start(); o2.start(); o3.start();
    L.motor = { g: mo, f: mf, o1, o2, o3, wg, lvl: 0, pf: 80 };
    const bo = AC.createOscillator(), bf = AC.createBiquadFilter(), bgn = AC.createGain();
    bo.type = 'sawtooth'; bo.frequency.value = 160; bf.type = 'bandpass'; bf.frequency.value = 900; bf.Q.value = 3; bgn.gain.value = 0;
    bo.connect(bf); bf.connect(bgn); bgn.connect(bSfx); bo.start();
    L.boost = { o: bo, f: bf, g: bgn, lvl: 0 };
    // tyre roll: two layers (A = pink rumble band-pass, B = white hiss band-pass) + roughness LFO; the surface class only moves
    // filter freq / Q / layer weights (setTargetAtTime / smoothed), so surface changes crossfade without clicks
    const ty = loopNoise(noiseP, 'bandpass', 600, .9), tb = loopNoise(noiseW, 'bandpass', 2600, .8);
    const lfo = AC.createOscillator(), lg = AC.createGain(), mod = AC.createGain(); lfo.type = 'sine'; lfo.frequency.value = 4; lg.gain.value = 0;
    mod.gain.value = 1; ty.g.connect(mod); mod.connect(bSfx); tb.g.connect(bSfx); lfo.connect(lg); lg.connect(mod.gain); lfo.start();
    L.tyre = Object.assign(ty, { lfo, lg, lvl: 0, surf: '', b: tb, wA: 1, wB: .25, dist: 0 });
    // wind
    const wi = loopNoise(noiseW, 'lowpass', 400, .5); wi.g.connect(bSfx); L.wind = Object.assign(wi, { lvl: 0 });
    // brake squeal: two detuned square waves, band-passed
    const sq1 = AC.createOscillator(), sq2 = AC.createOscillator(), sf = AC.createBiquadFilter(), sg = AC.createGain();
    sq1.type = sq2.type = 'square'; sq1.frequency.value = 2310; sq2.frequency.value = 2390; sf.type = 'bandpass'; sf.frequency.value = 2350; sf.Q.value = 6; sg.gain.value = 0;
    sq1.connect(sf); sq2.connect(sf); sf.connect(sg); sg.connect(bSfx); sq1.start(); sq2.start(); L.brake = { o1: sq1, o2: sq2, g: sg, lvl: 0 };
    // grind scrape: noise + low saw buzz
    const gr = loopNoise(noiseW, 'bandpass', 2600, 2.5); gr.g.connect(bSfx);
    const gs = AC.createOscillator(), gsg = AC.createGain(); gs.type = 'sawtooth'; gs.frequency.value = 150; gsg.gain.value = 0; gs.connect(gsg); gsg.connect(bSfx); gs.start();
    L.grind = Object.assign(gr, { o: gs, og: gsg, lvl: 0 });
    // ambience: park (air bed) and city (traffic hum), crossfaded by zone mix
    const pa = loopNoise(noiseP, 'lowpass', 1200, .4); pa.g.connect(bAmb); L.park = Object.assign(pa, { lvl: 0 });
    const ci = loopNoise(noiseP, 'lowpass', 230, .5); ci.g.connect(bAmb);
    const hu1 = AC.createOscillator(), hu2 = AC.createOscillator(), hf = AC.createBiquadFilter(), hg = AC.createGain();
    hu1.type = hu2.type = 'sawtooth'; hu1.frequency.value = 54; hu2.frequency.value = 57.5; hf.type = 'lowpass'; hf.frequency.value = 160; hg.gain.value = 0;
    hu1.connect(hf); hu2.connect(hf); hf.connect(hg); hg.connect(bAmb); hu1.start(); hu2.start();
    L.city = Object.assign(ci, { hg, hf, lvl: 0, hu1 });
    // summit valley: crowd bed (murmur + air), valley wind (+ faint whistle), PA beat echo of the music
    const cr = loopNoise(noiseP, 'bandpass', 640, .8); cr.g.connect(bAmb); const cr2 = loopNoise(noiseW, 'bandpass', 2300, .7); cr2.g.connect(bAmb);
    L.crowd = Object.assign(cr, { b: cr2, lvl: 0 });
    const vw = loopNoise(noiseP, 'lowpass', 360, .6); vw.g.connect(bAmb); const vw2 = loopNoise(noiseW, 'bandpass', 1050, 9); vw2.g.connect(bAmb);
    L.valley = Object.assign(vw, { b: vw2, lvl: 0 });
    const paG = AC.createGain(), paD = AC.createDelay(1), paF = AC.createBiquadFilter(), paF2 = AC.createBiquadFilter(), paFb = AC.createGain(), paO = AC.createGain();
    paG.gain.value = 0; paD.delayTime.value = .21; paF.type = 'highpass'; paF.frequency.value = 280; paF2.type = 'lowpass'; paF2.frequency.value = 3200; paFb.gain.value = .3; paO.gain.value = .55;
    bMus.connect(paG); paG.connect(paD); paD.connect(paF); paF.connect(paF2); paF2.connect(paO); paO.connect(bAmb); paF2.connect(paFb); paFb.connect(paD);
    L.pa = { g: paG, d: paD, lvl: 0 };
    buildMusic();
  }

  /* ------------------------------------------------------------ ambience one-shots (birds, skaters, horns) */
  let nextBird = 0, nextHorn = 0, nextSkate = 0, zoneMix = 0, zoneId = null;
  function bird() {
    const f = 2400 + Math.random() * 1800, n = 2 + (Math.random() * 3 | 0), p = Math.random() * 1.6 - .8;
    for (let i = 0; i < n; i++) tone({ f, f2: f * (1.25 + Math.random() * .3), dur: .07, type: 'sine', vol: .03, delay: i * .1, bus: bAmb, pan: p, att: .01 });
  }
  function horn() {
    const f = 330 + (Math.random() * 3 | 0) * 40, d = .25 + Math.random() * .4, p = Math.random() * 1.4 - .7;
    tone({ f, dur: d, type: 'sawtooth', vol: .02, bus: bAmb, lp: 700, pan: p, att: .02 }); tone({ f: f * 1.26, dur: d, type: 'sawtooth', vol: .016, bus: bAmb, lp: 700, pan: p, att: .02 });
  }
  function skater() {   // distant skater: soft rolling rumble + occasional clack
    const p = Math.random() * 1.8 - .9, d = .8 + Math.random() * .8;
    noise({ dur: d, type: 'bandpass', f: 380, f2: 520, q: 1.2, vol: .035, bus: bAmb, pan: p, pink: true, att: .2 });
    if (Math.random() < .6) noise({ dur: .05, type: 'bandpass', f: 1400, q: 2, vol: .035, bus: bAmb, pan: p, delay: d * .6 });
  }

  /* ------------------------------------------------------------ procedural music: original hip-hop / trap, 136 BPM, G minor
     All voices are PERSISTENT nodes driven by AudioParam automation scheduled ahead (lookahead scheduler): no node is created per
     note, so there is nothing to leak and the audio-thread cost is constant (~25 nodes).
     Form:  intro (8-bar loop, low-passed pad + sub, no drums; menu = calmer, quieter variant)  ->  riser (ends on a bar line)
            ->  DROP (full kit) the moment the player starts riding / does the first trick  ->  A (8 bars, lead hook) / B (8 bars,
            arp + heavier rolls) loop.  Intensity (speed, air, combo, race) opens the filters and adds hats / lead octave / arp. */
  const BPM = 136, STEP = 60 / BPM / 4, LOOKAHEAD = .5;
  const PROG = [   // Gm7 | Ebmaj7 | Bbmaj7 | F7 : chord tones (MIDI) + 808 root
    { n: [55, 58, 62, 65], r: 31 }, { n: [51, 55, 58, 62], r: 27 }, { n: [58, 62, 65, 69], r: 34 }, { n: [53, 57, 60, 63], r: 29 }];
  const HOOK = [   // original 4-bar lead hook: [step, MIDI, length in steps]
    [[0, 74, 2], [3, 72, 1], [4, 70, 2], [8, 67, 3], [12, 70, 1], [14, 72, 2]],
    [[0, 75, 2], [3, 74, 1], [4, 70, 2], [8, 67, 4], [13, 70, 1], [14, 74, 2]],
    [[0, 77, 2], [3, 74, 1], [4, 72, 2], [8, 74, 2], [11, 77, 1], [12, 74, 3]],
    [[0, 72, 2], [3, 69, 1], [4, 72, 2], [8, 75, 2], [10, 74, 2], [12, 72, 4]]];
  const B808 = [   // [step, semitones above root, length (steps), glide-to semitones | null]
    [[0, 0, 5], [6, 0, 2], [10, 0, 6, 7]], [[0, 0, 6], [7, 12, 1], [10, 0, 5]],
    [[0, 0, 5], [5, 0, 2], [8, 0, 4, 5], [12, 7, 3]], [[0, 0, 4], [4, 0, 3], [8, 0, 2], [10, 0, 6, 12]]];
  const KICKA = [[0, 10], [0, 6, 11], [0, 10, 13], [0, 3, 7, 10]], KICKB = [[0, 6, 10, 14], [0, 3, 10], [0, 6, 10, 13], [0, 3, 7, 10, 14]];
  const ARPI = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 1, 3, 2];
  const M = { on: false, next: 0, step: 0, int: 0, phase: 'intro', sbar: 0, riserLeft: 0, arm: false, toIntro: false, pg: .55, pgT: .55, n: null, drops: 0, kicks: 0, lastDrop: -1 };
  function buildMusic() {
    M.on = false; M.next = 0; M.step = 0; M.phase = 'intro'; M.sbar = 0; M.riserLeft = 0; M.arm = false; M.toIntro = false; M.drops = 0; M.kicks = 0;
    const mixG = AC.createGain(); mixG.gain.value = .55; mixG.connect(bMus);
    const sc = AC.createGain(); sc.connect(mixG);                    // sidechain-ish group (pad, lead, arp): pumps on the kick
    const g0 = () => { const g = AC.createGain(); g.gain.value = .0001; return g; };
    const nz = (type, f, q) => { const s = AC.createBufferSource(), fl = AC.createBiquadFilter(); s.buffer = noiseW; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q || .7; s.connect(fl); s.start(0, Math.random()); return fl; };
    // kick: sine with a fast pitch drop + click
    const ko = AC.createOscillator(), kg = g0(); ko.type = 'sine'; ko.frequency.value = 50; ko.connect(kg); kg.connect(mixG); ko.start();
    // 808: sine -> soft clip -> low-pass -> env
    const bo = AC.createOscillator(), bp = AC.createGain(), ws = AC.createWaveShaper(), bl = AC.createBiquadFilter(), bg = g0(), curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const x = i / 127.5 - 1; curve[i] = Math.tanh(x * 2.4) * .85; }
    bo.type = 'sine'; bo.frequency.value = 49; bp.gain.value = 1.15; ws.curve = curve; bl.type = 'lowpass'; bl.frequency.value = 700; bl.Q.value = .5;
    bo.connect(bp); bp.connect(ws); ws.connect(bl); bl.connect(bg); bg.connect(mixG); bo.start();
    // snare / clap (noise through band-pass) + riser noise + cymbal wash + hats
    const snF = nz('bandpass', 1650, .8), sg = g0(); snF.connect(sg); sg.connect(mixG);
    const sto = AC.createOscillator(), stg = g0(); sto.type = 'triangle'; sto.frequency.value = 190; sto.connect(stg); stg.connect(mixG); sto.start();
    const htF = nz('highpass', 7600, .5), hg = g0(); htF.connect(hg); hg.connect(mixG);
    const cyF = nz('highpass', 4200, .5), cg = g0(); cyF.connect(cg); cg.connect(mixG);
    const riF = nz('bandpass', 400, 1.6), rg = g0(); riF.connect(rg); rg.connect(mixG);
    const rio = AC.createOscillator(), rog = g0(); rio.type = 'sawtooth'; rio.frequency.value = 200; const rof = AC.createBiquadFilter(); rof.type = 'lowpass'; rof.frequency.value = 1800; rio.connect(rof); rof.connect(rog); rog.connect(mixG); rio.start();
    // pad: 4 voices x 2 detuned saws -> low-pass -> sidechain group
    const pf = AC.createBiquadFilter(), pg = AC.createGain(); pf.type = 'lowpass'; pf.frequency.value = 420; pf.Q.value = .8; pg.gain.value = .0001; pf.connect(pg); pg.connect(sc);
    const po = [];
    for (let i = 0; i < 4; i++) for (let d = 0; d < 2; d++) { const o = AC.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(PROG[0].n[i]); o.detune.value = d ? 7 : -7; const g = AC.createGain(); g.gain.value = .25; o.connect(g); g.connect(pf); o.start(); po.push(o); }
    // lead: saw + saw(+detune) -> low-pass -> env -> delay echo (dotted 8th) -> sidechain group
    const lo = AC.createOscillator(), lo2 = AC.createOscillator(), lf = AC.createBiquadFilter(), lg = g0(); lo.type = 'sawtooth'; lo2.type = 'square'; lo2.detune.value = 9; lf.type = 'lowpass'; lf.frequency.value = 2100; lf.Q.value = 1.2;
    const l2 = AC.createGain(); l2.gain.value = .4; lo.connect(lf); lo2.connect(l2); l2.connect(lf); lf.connect(lg); lg.connect(sc); lo.start(); lo2.start();
    const dl = AC.createDelay(1), dfb = AC.createGain(), dlp = AC.createBiquadFilter(), dsd = AC.createGain(); dl.delayTime.value = STEP * 3; dfb.gain.value = .36; dlp.type = 'lowpass'; dlp.frequency.value = 2400; dsd.gain.value = .45;
    lg.connect(dsd); dsd.connect(dl); dl.connect(dlp); dlp.connect(dfb); dfb.connect(dl); dlp.connect(sc);
    // arp pluck
    const ao = AC.createOscillator(), ag = g0(), af = AC.createBiquadFilter(); ao.type = 'triangle'; af.type = 'lowpass'; af.frequency.value = 3200; ao.connect(af); af.connect(ag); ag.connect(sc); ao.start();
    M.n = { mixG, sc, ko, kg, bo, bg, bl, snF, sg, stg, sto, hg, htF, cg, rg, riF, rio, rog, pf, pg, po, lo, lo2, lg, lf, ao, ag };
  }
  const E = (g, t, v, d) => { g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0008, t + d); };
  function mKick(t, v) {
    const N = M.n; N.ko.frequency.setValueAtTime(165, t); N.ko.frequency.exponentialRampToValueAtTime(46, t + .075); N.ko.frequency.setValueAtTime(46, t + .08);
    E(N.kg, t, v, .2); M.kicks++;
    N.sc.gain.setValueAtTime(.38, t); N.sc.gain.setTargetAtTime(1, t + .02, .075);
  }
  function mHat(t, v, d) { E(M.n.hg, t, v, d || .034); }
  function mSnare(t, v, big) {
    const N = M.n, g = N.sg.gain;
    for (let k = 0; k < 3; k++) { const tk = t + k * .011; g.setValueAtTime(v * (k ? .8 : 1), tk); g.exponentialRampToValueAtTime(v * .25, tk + .0095); }
    g.setValueAtTime(v * .95, t + .033); g.exponentialRampToValueAtTime(.0008, t + .033 + (big ? .2 : .13));
    N.sto.frequency.setValueAtTime(230, t); N.sto.frequency.exponentialRampToValueAtTime(160, t + .08); E(N.stg, t, v * .45, .09);
  }
  function mRoll(t, v) { E(M.n.sg, t, v, .024); }   // short snare roll tick
  function m808(t, root, off, len, glide, vol) {
    const N = M.n, f = mtof(root + off), d = len * STEP, ge = t + d - .01;
    N.bo.frequency.setValueAtTime(f * 1.7, t); N.bo.frequency.exponentialRampToValueAtTime(f, t + .035);
    if (glide != null) { const tg = t + d * .45; N.bo.frequency.setValueAtTime(f, tg); N.bo.frequency.exponentialRampToValueAtTime(mtof(root + glide), Math.min(ge, tg + .14)); }
    N.bg.gain.setValueAtTime(.0001, t); N.bg.gain.exponentialRampToValueAtTime(vol, t + .006); N.bg.gain.exponentialRampToValueAtTime(vol * .55, t + d * .6); N.bg.gain.exponentialRampToValueAtTime(.0008, ge);
  }
  function mLead(t, midi, len, v) {
    const N = M.n, d = Math.min(len * STEP * .92, 1.2), f = mtof(midi);
    N.lo.frequency.setValueAtTime(f, t); N.lo2.frequency.setValueAtTime(f, t); N.lg.gain.setValueAtTime(.0001, t); N.lg.gain.exponentialRampToValueAtTime(v, t + .006); N.lg.gain.exponentialRampToValueAtTime(v * .6, t + d * .5); N.lg.gain.exponentialRampToValueAtTime(.0008, t + d);
  }
  function mArp(t, midi, v) { const N = M.n; N.ao.frequency.setValueAtTime(mtof(midi), t); E(N.ag, t, v, STEP * .85); }
  function setChord(t, c) { const N = M.n, ch = PROG[c].n; for (let i = 0; i < 8; i++) N.po[i].frequency.setTargetAtTime(mtof(ch[i >> 1]), t, .025); }
  function musicTick(dt) {
    const N = M.n, st_ = GAME.state, play = st_ === 'play', paused = st_ === 'pause', now = AC.currentTime;
    let tgt = play ? clamp(S.v / 26 * .75 + Math.min(combo, 8) * .06 + (S.air ? .06 : 0), 0, 1) : .12;
    if (RACEon()) tgt = Math.max(tgt, .7);
    M.int = sm(M.int, tgt, 1.2, dt);
    duck += (1 - duck) * Math.min(1, dt / duckRel);
    bMus.gain.value = clamp(ST.music, 0, 1) * .5 * duck * (paused ? .5 : 1);
    // drop trigger: the player starts riding (or does a trick) -> riser -> drop at the next bar line; back in the menu -> intro again
    if (play && M.phase === 'intro' && (Math.abs(S.v) > 3 || M.trick)) M.arm = true;
    if (st_ === 'menu' && M.phase !== 'intro') M.toIntro = true;
    // smooth level / filters
    const calm = !play && !paused && M.phase === 'intro', I = M.int;
    M.pgT = M.phase === 'intro' ? (calm ? .42 : .6) : M.phase === 'riser' ? .78 : 1;   // the drop is ~3 dB louder than the intro
    M.pg = sm(M.pg, M.pgT, 3, dt); N.mixG.gain.value = M.pg;
    const intro = M.phase === 'intro' || M.phase === 'riser';
    N.pf.frequency.value = sm(N.pf.frequency.value, intro ? (calm ? 380 : 520 + (M.step % 128) * 6) : 900 + I * 2600, 2.5, dt);
    N.pg.gain.value = sm(N.pg.gain.value, intro ? .26 : .17 + I * .06, 3, dt);
    N.lf.frequency.value = 1500 + I * 2400; N.bl.frequency.value = 520 + I * 380;
    if (!M.on) { M.on = true; M.next = now + .1; M.step = 0; setChord(M.next, 0); }
    if (M.next < now - .5) M.next = now + .05;    // resumed from suspend
    while (M.next < now + LOOKAHEAD) {
      const t = M.next, s = M.step, st = s & 15, bar = s >> 4, c = bar & 3, ch = PROG[c], I2 = M.int;
      if (st === 0) {      // bar line
        setChord(t, c); M.sbar++;
        if (M.phase === 'A' && M.sbar >= 8) { M.phase = 'B'; M.sbar = 0; } else if (M.phase === 'B' && M.sbar >= 8) { M.phase = 'A'; M.sbar = 0; }
        if (M.toIntro && M.phase !== 'intro') { M.phase = 'intro'; M.sbar = 0; M.toIntro = false; M.arm = false; }
        if (M.phase === 'riser' && M.riserLeft <= 0) dropNow(t, c);
      }
      if (M.phase === 'intro' && M.arm && (st & 3) === 0 && !M.toIntro) {      // start the riser on a beat so it ends on a bar line
        const left = 16 - st; M.riserLeft = left >= 8 ? left : left + 16; M.phase = 'riser'; M.arm = false; M.trick = false; startRiser(t, M.riserLeft);
      }
      const ph = M.phase;
      if (ph === 'intro') {
        if (st === 0 && play) m808(t, ch.r, 0, 12, null, .42);                       // soft sub root once per bar (not in the menu)
        if (st === 0) { const h = HOOK[c][0]; mLead(t, h[1] - 12, 6, calm ? .03 : .05); }
        if (st === 8 && play && (M.sbar & 1)) mLead(t, ch.n[3] + 12, 6, .035);
      } else if (ph === 'riser') {
        const left = M.riserLeft;
        if (st === 0) m808(t, ch.r, 0, 14, null, .3);
        // snare roll: 1/4 -> 1/8 -> 1/16 -> 1/32 as the drop gets closer, last step silent (the "air" before the drop)
        if (left > 1) { const q = left <= 2 ? 4 : left <= 4 ? 2 : left <= 8 ? 1 : 0, v = .08 + (1 - left / (M.rs1 || 16)) * .2; if (q === 0) { if (left % 2 === 0) mRoll(t, v); } else for (let j = 0; j < q * 1; j++) mRoll(t + j * STEP / q, v); }
        M.riserLeft--;
      } else {
        sectionStep(t, s, st, bar, c, ch, I2, ph === 'B');
      }
      M.step++; M.next += STEP;
    }
  }
  function startRiser(t, steps) {
    const N = M.n, d = steps * STEP; M.rs0 = M.step; M.rs1 = steps;
    N.riF.frequency.setValueAtTime(300, t); N.riF.frequency.exponentialRampToValueAtTime(9000, t + d - STEP);
    N.rg.gain.setValueAtTime(.0001, t); N.rg.gain.exponentialRampToValueAtTime(.2, t + d - STEP * 1.2); N.rg.gain.exponentialRampToValueAtTime(.0008, t + d - STEP * .9);
    N.rio.frequency.setValueAtTime(110, t); N.rio.frequency.exponentialRampToValueAtTime(1800, t + d - STEP);
    N.rog.gain.setValueAtTime(.0001, t); N.rog.gain.exponentialRampToValueAtTime(.045, t + d - STEP * 1.2); N.rog.gain.exponentialRampToValueAtTime(.0008, t + d - STEP * .9);
  }
  function dropNow(t, c) {
    const N = M.n; M.phase = 'A'; M.sbar = 0; M.drops++; M.lastDrop = GAME.time; M.riserLeft = 0;
    E(N.cg, t, .16, 1.4);                                              // crash wash
    M.fresh = true;
  }
  function sectionStep(t, s, st, bar, c, ch, I, isB) {
    const N = M.n, kp = (isB ? KICKB : KICKA)[c], sb = M.sbar;
    // kick
    for (let i = 0; i < kp.length; i++) if (kp[i] === st) mKick(t, kp[i] === 0 ? .95 : .8);
    // snare / clap on beat 3 + pickup fill every 8th bar
    if (st === 8) mSnare(t, .3, sb === 7);
    if (sb === 7 && st >= 13 && !isB) mRoll(t, .12 + (st - 13) * .05);
    // 808
    if (st === 0 && M.fresh) { m808(t, ch.r, 0, Math.min(5, B808[c][1][0]), null, .8); M.fresh = false; }          // the drop's first sub hit lands with the kick
    else for (const n of B808[c]) if (n[0] === st) m808(t, ch.r, n[1], n[2], n[3] != null ? n[3] : null, .62 + I * .2);
    // hats: 8ths always, 16ths with intensity, rolls (1/32 and triplets) at the end of phrases (they replace the plain hats there)
    const rollBar = isB ? (sb & 1) === 1 : sb === 3 || sb === 7, rolling = (rollBar || (I > .6 && (sb & 3) === 1)) && ((st >= 10 && st <= 12) || st >= 14);
    if (rolling) {
      if (st === 10) for (let j = 0; j < 5; j++) mHat(t + j * STEP * 2 / 3, .03 + j * .012, .03);          // 1/16 triplet roll (crescendo)
      if (st === 14) for (let j = 0; j < 4; j++) mHat(t + j * STEP / 2, .04 + j * .02, .026);               // 1/32 roll into the next bar
    } else {
      if ((st & 1) === 0) mHat(t, st % 4 === 0 ? .07 : .045); else if (I > .2 && !(st === 15 && (c & 1) && I > .45)) mHat(t, .028 + I * .02);
      if (st === 14 && (c & 1) && I > .45) E(N.hg, t + STEP * .5, .06, .16);                              // open hat
    }
    // lead hook (A) / arp (B), octave double + extra rolls at high intensity
    if (!isB) { if (I > .18) for (const n of HOOK[c]) if (n[0] === st) mLead(t, n[1] + (I > .65 && sb >= 4 ? 12 : 0), n[2], .09 + I * .03); }
    else if (I > .1 || (st & 1) === 0) mArp(t, ch.n[ARPI[st]] + 12 + ((st >> 2) === 3 ? 12 : 0), .02 + I * .03);
    if (!isB && I > .7 && (st & 1) === 1) mArp(t, ch.n[ARPI[st]] + 24, .018);
  }
  function RACEon() { return window.RACE && RACE.state && (RACE.state.st === 'run'); }

  /* ------------------------------------------------------------ Summit Park atmosphere (zone 'summit', built by W2: feature-detected)
     inside = zone:enter/leave 'summit' (or, when ZONES has a 'summit' zone, the rider position inside its radius).
     Crowd / PA positions are found once by object name in the scene (grandstand|bleacher|tribune, LED screen) — until then a mid level. */
  let summitIn = false, summitMix = 0, sumT = 0, srcCrowd = null, srcLed = null, srcTries = 0, srcNext = 0, nearCrowd = .6, nearLed = 0, swell = 0, comboPeak = 0;
  const _wv = typeof THREE !== 'undefined' ? new THREE.Vector3() : null;
  function findSources() {
    srcTries++; srcNext = GAME.time + 4; if (typeof sc === 'undefined' || !_wv) return;
    let cr = null, led = null;
    sc.traverse(o => { const n = o.name; if (!n) return; if (!cr && /grandstand|bleacher|tribune/i.test(n)) cr = o; else if (!led && /(^|[_\s-])led([_\s-]|$)|screen/i.test(n)) led = o; });
    if (cr) { cr.getWorldPosition(_wv); srcCrowd = { x: _wv.x, z: _wv.z }; }
    if (led) { led.getWorldPosition(_wv); srcLed = { x: _wv.x, z: _wv.z }; }
  }
  function pollSummit() {
    const z = window.ZONES && ZONES.get && ZONES.get('summit'), zx = z && z.center ? z.center[0] : 0, zz = z && z.center ? z.center[1] : 0;
    summitIn = z ? (zoneId === 'summit' || Math.hypot(S.x - zx, S.z - zz) < (z.radius || 100)) : zoneId === 'summit';
    if (!summitIn) return;
    if ((!srcCrowd || !srcLed) && srcTries < 4 && GAME.time > srcNext) findSources();
    nearCrowd = srcCrowd ? clamp(1.05 - Math.hypot(S.x - srcCrowd.x, S.z - srcCrowd.z) / 75, .1, 1) : z ? clamp(1.1 - Math.hypot(S.x - zx, S.z - zz) / (z.radius || 100), .3, 1) : .6;
    nearLed = srcLed ? clamp(1.05 - Math.hypot(S.x - srcLed.x, S.z - srcLed.z) / 60, 0, 1) : .2;
  }
  function summitFrame(dt, ak) {
    sumT -= dt; if (sumT <= 0) { sumT = .4; pollSummit(); }
    summitMix = sm(summitMix, summitIn ? 1 : 0, 1.1, dt); swell *= Math.max(0, 1 - dt / 1.6);
    const cr = L.crowd, vw = L.valley, tm = GAME.time, k = summitMix * ak;
    const am = 1 + .16 * Math.sin(tm * 1.7) + .09 * Math.sin(tm * 4.3 + 1);
    cr.g.gain.value = k * nearCrowd * .085 * (1 + swell * 1.7) * am; cr.b.g.gain.value = k * nearCrowd * .02 * (1 + swell * 3) * am;
    cr.f.frequency.value = 520 + nearCrowd * 200 + swell * 260;
    const gust = .5 + .5 * Math.sin(tm * .31 + Math.sin(tm * .07) * 2);
    vw.g.gain.value = k * (.03 + .06 * gust); vw.f.frequency.value = 240 + gust * 280; vw.b.g.gain.value = k * .007 * gust * gust; vw.b.f.frequency.value = 880 + 260 * Math.sin(tm * .2);
    L.pa.g.gain.value = k * nearLed * (M.phase === 'intro' ? .35 : .6); L.pa.d.delayTime.value = STEP * 2;
  }

  /* ------------------------------------------------------------ per-frame modulation */
  let lastOoh = -9, grindBright = 1, combo = 0, lastCd = -1, lastJump = -9, grindOn = 0, nextClang = 0, tyNext = 0;
  const TYRE = {   // base level, rumble band (A) + hiss band (B): freq/Q/weight, roughness LFO depth + metres per cycle, seam spacing (m)
    asphalt:  { base: .16, fA: 420, qA: .7, wA: 1, fB: 1800, qB: .6, wB: .22, lfo: .12, lfoLen: 6, every: 0 },
    concrete: { base: .14, fA: 650, qA: .9, wA: .55, fB: 2900, qB: .7, wB: .75, lfo: .3, lfoLen: 3.2, every: 2.0 },
    wood:     { base: .22, fA: 210, qA: 2.4, wA: 1.5, fB: 700, qB: 1.2, wB: .12, lfo: .55, lfoLen: .15, every: 1.22 },
    steel:    { base: .12, fA: 1500, qA: 5, wA: .5, fB: 3300, qB: 6, wB: .45, lfo: .05, lfoLen: 9, every: 0 }
  };
  function frame(dt) {
    sampleSurface(dt, GAME.state === 'play');
    if (!AC) return;
    const hid = document.hidden; if (hid !== lastHidden) { lastHidden = hid; volDirty = true; }
    if (volDirty) applyVol(false);
    if (hid || AC.state === 'suspended') return;
    const play = GAME.state === 'play', v = play ? Math.abs(S.v) : 0, air = !!S.air && !S.grind, crash = S.crash > 0;
    const acc = play && !crash ? Math.max(S.acc || 0, (window.k && k.t) ? .6 : 0) : 0, t = AC.currentTime, spd = clamp(v / 26, 0, 1.3);
    // --- motor
    const M_ = L.motor;
    const run = play && !crash ? 1 : 0;
    const gT = run * (.012 + .085 * acc * clamp(v / 4 + .3, 0, 1) + .03 * spd);
    M_.lvl = sm(M_.lvl, gT, 14, dt); M_.g.gain.value = M_.lvl;
    const pf = 62 + v * 6.2 + acc * 14 + (S.boost ? 22 : 0); M_.pf = sm(M_.pf, pf, 10, dt);
    M_.o1.frequency.value = M_.pf; M_.o2.frequency.value = M_.pf * 2.005; M_.o3.frequency.value = 560 + v * 36 + acc * 90;
    M_.f.frequency.value = 450 + acc * 900 + spd * 600; M_.wg.gain.value = run * (.01 + .035 * clamp(v / 12, 0, 1) * (.4 + acc * .6));
    // boost layer
    const B = L.boost; B.lvl = sm(B.lvl, run && S.boost ? .1 : 0, 6, dt); B.g.gain.value = B.lvl; B.o.frequency.value = M_.pf * 1.5; B.f.frequency.value = 700 + v * 40;
    // --- tyre roll (surface variation)
    const ty = L.tyre, cls = SURF.cls, TP = TYRE[cls] || TYRE.concrete;
    const ground = play && !air && !crash && !S.grind ? 1 : 0;
    ty.lvl = sm(ty.lvl, ground * TP.base * clamp(v / 10, 0, 1.2) * (1 + (S.susp || 0) * 1.5), 10, dt);
    ty.wA = sm(ty.wA, TP.wA, 9, dt); ty.wB = sm(ty.wB, TP.wB, 9, dt);
    ty.g.gain.value = ty.lvl * ty.wA; ty.b.g.gain.value = ty.lvl * ty.wB;
    if (cls !== ty.surf) {      // class change: glide filters (no clicks), the weights above crossfade
      ty.surf = cls;
      ty.f.frequency.setTargetAtTime(TP.fA, t, .08); ty.f.Q.setTargetAtTime(TP.qA, t, .08);
      ty.b.f.frequency.setTargetAtTime(TP.fB, t, .08); ty.b.f.Q.setTargetAtTime(TP.qB, t, .08);
      ty.lg.gain.setTargetAtTime(TP.lfo, t, .08);       // roughness depth
    }
    ty.lfo.frequency.value = clamp(v / TP.lfoLen, .5, 90);
    // discrete texture: wood panel seams (every 1.22 m), concrete expansion joints (every ~2 m), steel knocks
    if (ground && v > 2.5) {
      ty.dist += v * dt; const step = TP.every;
      if (step && ty.dist >= step) { ty.dist %= step; if (t > tyNext && !muted()) { tyNext = t + .07; const sc = clamp(v / 16, .25, 1); if (cls === 'wood') SND.plank({ s: sc }); else if (cls === 'concrete') SND.joint({ s: sc }); else if (cls === 'steel') SND.coping({ s: sc * .5 }); } }
    } else ty.dist = 0;
    // --- wind
    const w = L.wind; w.lvl = sm(w.lvl, play ? .26 * spd * spd * (air ? 1.15 : 1) : 0, 6, dt); w.g.gain.value = w.lvl; w.f.frequency.value = 280 + spd * 1500;
    // --- brake squeal
    const br = L.brake, bT = ground && S.brk > .35 && v > 5 ? clamp(S.brk, 0, 1) * clamp((v - 4) / 14, 0, 1) * .045 : 0;
    br.lvl = sm(br.lvl, bT, 18, dt); br.g.gain.value = br.lvl; br.o1.frequency.value = 2200 + v * 22; br.o2.frequency.value = 2260 + v * 24;
    // --- grind
    const gr = L.grind, gT2 = play && S.grind ? .16 + clamp(v / 14, 0, 1) * .18 : 0;
    gr.lvl = sm(gr.lvl, gT2, 16, dt); gr.g.gain.value = gr.lvl * .6; gr.og.gain.value = gr.lvl * .12; gr.f.frequency.value = (1500 + v * 110 + Math.sin(GAME.time * 31) * 260) * (.55 + .45 * grindBright); gr.o.frequency.value = 100 + v * 7.5;
    if (S.grind && !grindOn) { grindOn = 1; if (play) play_('clang'); } else if (!S.grind && grindOn) grindOn = 0;
    // --- ambience crossfade
    const zt = zoneId === 'city' ? 1 : zoneId === 'park' || zoneId === 'summit' || summitIn ? 0 : S.x > 93 ? 1 : 0;
    zoneMix = sm(zoneMix, zt, 1.4, dt);
    const ak = GAME.state === 'pause' ? .5 : 1;
    summitFrame(dt, ak);
    L.park.lvl = (1 - zoneMix) * .05 * ak; L.park.g.gain.value = L.park.lvl; L.park.f.frequency.value = 900 + Math.sin(GAME.time * .3) * 400;
    L.city.g.gain.value = zoneMix * .16 * ak; L.city.hg.gain.value = zoneMix * .05 * ak; L.city.hf.frequency.value = 140 + Math.sin(GAME.time * .2) * 30;
    if (!muted()) {
      const now = GAME.time;
      if ((1 - zoneMix) > .6 && now > nextBird) { nextBird = now + 2.5 + Math.random() * 5; bird(); }
      if ((1 - zoneMix) > .6 && now > nextSkate) { nextSkate = now + 5 + Math.random() * 8; skater(); }
      if (zoneMix > .6 && now > nextHorn) { nextHorn = now + 6 + Math.random() * 10; horn(); }
    }
    // --- race countdown beeps
    if (window.RACE && RACE.state && RACE.state.st === 'cd') { const n = Math.ceil(RACE.state.cd); if (n !== lastCd && n > 0) { lastCd = n; play_('beep'); } } else lastCd = -1;
    musicTick(dt);
  }
  const play_ = n => { if (!muted() && !document.hidden) { try { SND[n](); } catch (e) { } } };

  /* ------------------------------------------------------------ events */
  const on = (e, f) => GAME.on(e, d => { if (!AC || muted() || document.hidden) return; try { f(d || {}); } catch (x) { } });
  on('jump', d => { lastJump = GAME.time; SND.jump(d); });
  on('takeoff', d => { if (GAME.time - lastJump > .3) SND.jump({ speed: d.speed, impact: 0 }); });
  on('land', d => { SURF.force = true; sampleSurface(0, true); SND.land(d); });
  on('crash', d => SND.crash(d));
  on('collide', d => SND.collide(d));
  on('wheelie', () => tone({ f: 300, f2: 500, dur: .15, type: 'sine', vol: .04 }));
  on('trick:start', d => { if (d.id === 'grind' || d.id === 'boardslide' || d.id === 'manual' || d.id === 'wheelie' || d.id === 'nosemanual') return; SND.whoosh({ pan: (d.dir || 1) * .5, s: 1 }); });
  on('trick', d => { if (d.air === false) { if (d.id === 'grind' || d.id === 'boardslide') tone({ f: 1500, f2: 700, dur: .2, type: 'sine', vol: .05 }); else SND.trickDone(d); } else SND.trickDone(d); });
  on('trick:fail', () => SND.fail());
  on('grind:start', d => { grindBright = d && (d.railKind === 'ledge' || d.railKind === 'box' || d.railKind === 'coping') ? .55 : 1; });
  on('grind:end', d => { if (d.fail) SND.fail(); else SND.ringoff({ s: clamp(Math.abs(S.v) / 12, .3, 1) * (grindBright < 1 ? .6 : 1) }); });
  on('coin', d => SND.coin(d));
  GAME.on('trick:start', () => { if (GAME.state === 'play') M.trick = true; });
  on('land', d => { if (summitMix < .3) return; const f = d.flips || 0, sp = Math.abs(d.spin || 0) / 360; if (d.quality === 'sloppy' || (f < 1 && sp < .5 && d.quality !== 'perfect')) return; swell = Math.min(1.2, swell + .5); SND.cheer({ s: .25 + f * .2 + sp * .12 + (d.quality === 'perfect' ? .2 : 0), near: nearCrowd + .15 }); });
  on('combo:end', d => { const pk = comboPeak; comboPeak = 0; if (summitMix < .3 || d.fail || !d.tricks || !d.tricks.length || !d.clean) return; const sc_ = clamp(pk / 900, .2, 1); swell = Math.min(1.4, swell + sc_ * .8); SND.cheer({ s: sc_, near: nearCrowd + .15 }); });
  on('crash', () => { if (summitMix > .3) SND.ooh({ near: nearCrowd + .15 }); });
  on('trick:fail', () => { if (summitMix > .3 && GAME.time - lastOoh > 1.5) { lastOoh = GAME.time; SND.ooh({ near: nearCrowd + .1 }); } });
  GAME.on('score', d => { if (d && d.combo != null) { combo = d.combo; if (d.combo > comboPeak) comboPeak = d.combo; } });
  GAME.on('combo:end', () => { combo = 0; });
  on('race:countdown', () => { lastCd = -1; });
  on('race:start', () => SND.go());
  on('race:gate', () => SND.gate());
  on('race:lap', () => SND.lap());
  on('race:finish', () => SND.fanfare());
  on('achievement', () => SND.jingle());
  on('levelup', () => { SND.jingle(); setTimeout(() => SND.fanfare(), 450); });
  on('mode:start', () => SND.confirm());
  on('mode:end', d => { if (d.medal || d.result === 'win' || d.result === 'complete') SND.jingle(); });
  on('purchase', () => SND.buy());
  on('equip', () => SND.confirm());
  on('upgrade', () => SND.upgrade());
  on('respawn', () => SND.respawn());
  on('ui:mode', () => SND.toggle());
  on('ui:shop', d => d.open ? SND.open() : SND.close());
  on('ui:menu', () => SND.open());
  on('ui:resume', () => SND.close());
  GAME.on('zone:enter', d => { if (d && d.id) { zoneId = d.id === 'city' || d.id === 'park' || d.id === 'summit' ? d.id : zoneId; if (d.id === 'summit') { sumT = 0; srcTries = 0; } } });
  GAME.on('zone:leave', d => { if (d && d.id === zoneId) zoneId = null; });
  GAME.on('settings', () => { volDirty = true; });
  GAME.on('game:start', () => { init(); if (AC) SND.start(); });
  GAME.on('state', () => { volDirty = true; });
  document.addEventListener('visibilitychange', () => { if (!AC) return; volDirty = true; if (document.hidden) AC.suspend(); else AC.resume(); });
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(e => addEventListener(e, init, { capture: true, passive: true }));
  GAME.hook('frame', frame, 80);

  return {
    init, play, ui,
    setVolume(kind, v) { if (kind === 'sfx' || kind === 'music') GAME.set(kind, clamp(+v || 0, 0, 1)); },
    get ctx() { return AC; },
    debug() {
      if (!AC) return { ready: false };
      return {
        ready: true, state: AC.state, contexts: 1, voices, duck, music: { on: M.on, step: M.step, intensity: +M.int.toFixed(3), gain: bMus.gain.value, bpm: BPM, phase: M.phase, sbar: M.sbar, armed: M.arm, drops: M.drops, kicks: M.kicks, level: M.pg, nodes: 40 },
        buses: { master: master.gain.value, sfx: bSfx.gain.value, amb: bAmb.gain.value, mus: bMus.gain.value },
        loops: { crowd: L.crowd.g.gain.value, valley: L.valley.g.gain.value, pa: L.pa.g.gain.value, summit: summitMix, swell, motor: L.motor.g.gain.value, boost: L.boost.g.gain.value, tyre: L.tyre.g.gain.value, wind: L.wind.g.gain.value, brake: L.brake.g.gain.value, grind: L.grind.g.gain.value, park: L.park.g.gain.value, city: L.city.g.gain.value },
        zoneMix, sounds: Object.keys(SND).length, surface: { cls: SURF.cls, mat: SURF.mat, kind: SURF.kind }, tyre: { gainA: L.tyre.g.gain.value, gainB: L.tyre.b.g.gain.value, fA: L.tyre.f.frequency.value, fB: L.tyre.b.f.frequency.value, wA: L.tyre.wA, wB: L.tyre.wB, lfo: L.tyre.lg.gain.value, cls: L.tyre.surf }
      };
    },
    surface: () => SURF,
    env: () => ({ cls: SURF.cls, zone: zoneId, summit: summitIn, summitMix }),
    _trigger: n => { try { SND[n] && SND[n](); } catch (e) { } }
  };
})();
