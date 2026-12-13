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
      const imp = clamp(((o && o.impact) || 4) / 12, .15, 1), q = o && o.quality;
      tone({ f: 140, f2: 45, dur: .22, type: 'sine', vol: .45 * imp + .08, att: .002 });
      noise({ dur: .14, type: 'lowpass', f: 1800, f2: 300, q: .7, vol: .3 * imp + .04, pink: true });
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
    clang() {   // grind hit: inharmonic metal ring
      tone({ f: 1180, dur: .35, type: 'sine', vol: .08, att: .001 }); tone({ f: 1760, dur: .22, type: 'sine', vol: .05 }); tone({ f: 2630, dur: .12, type: 'sine', vol: .03 });
      noise({ dur: .09, type: 'highpass', f: 3500, vol: .1 });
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
    // tyre roll: pink noise through a band-pass, seam/bump LFO (surface dependent)
    const ty = loopNoise(noiseP, 'bandpass', 600, .9); ty.g.connect(bSfx);
    const lfo = AC.createOscillator(), lg = AC.createGain(), mod = AC.createGain(); lfo.type = 'sine'; lfo.frequency.value = 4; lg.gain.value = 0;
    mod.gain.value = 1; ty.g.disconnect(); ty.g.connect(mod); mod.connect(bSfx); lfo.connect(lg); lg.connect(mod.gain); lfo.start();
    L.tyre = Object.assign(ty, { lfo, lg, lvl: 0, surf: 0 });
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

  /* ------------------------------------------------------------ procedural music (chill electronic, 92 BPM) */
  const BPM = 92, STEP = 60 / BPM / 4, CH = [[57, 60, 64, 67], [53, 57, 60, 64], [48, 52, 55, 59], [55, 59, 62, 65]], BASS = [45, 41, 36, 43];
  const ARP = [0, 2, 3, 1, 3, 2, 1, 2];
  const M = { on: false, next: 0, step: 0, int: 0, tgt: 0, kick: null };
  function buildMusic() {
    M.on = false; M.next = 0; M.step = 0; M.kick = null;
  }
  function mTone(f, t, d, type, v, lp, att) {
    if (voices >= MAXV + 6) return;
    const o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.value = f; const a = att || .005;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d);
    let n = o; if (lp) { const fl = AC.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); n = fl; }
    n.connect(g); g.connect(bMus); voices++; o.onended = endVoice; o.start(t); o.stop(t + d + .03);
  }
  function mNoise(t, d, type, f, v) {
    if (voices >= MAXV + 6) return;
    const s = AC.createBufferSource(), fl = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noiseW; fl.type = type; fl.frequency.value = f;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(fl); fl.connect(g); g.connect(bMus); voices++; s.onended = endVoice; s.start(t, Math.random(), d + .02);
  }
  function musicTick(dt) {
    const play = GAME.state === 'play', paused = GAME.state === 'pause';
    let tgt = play ? clamp(S.v / 26 * .75 + Math.min(combo, 8) * .06 + (S.air ? .06 : 0), 0, 1) : .12;
    if (RACEon()) tgt = Math.max(tgt, .7);
    M.int = sm(M.int, tgt, 1.2, dt);
    // music bus level: base * duck (ducking under stingers) * pause dim
    duck += (1 - duck) * Math.min(1, dt / duckRel);
    bMus.gain.value = clamp(ST.music, 0, 1) * .5 * duck * (paused ? .5 : 1);
    if (!M.on) { M.on = true; M.next = AC.currentTime + .1; M.step = 0; }
    const now = AC.currentTime; if (M.next < now - .5) M.next = now + .05;   // resumed from suspend
    while (M.next < now + .6) {
      const s = M.step & 63, bar = s >> 4, st = s & 15, t = M.next, ch = CH[bar], I = M.int;
      if (st === 0) for (let i = 0; i < 4; i++) mTone(mtof(ch[i] + 12), t, STEP * 16, 'triangle', .035, 900 + I * 900, .5);       // pad
      if (st === 0 || (I > .25 && (st === 6 || st === 10))) mTone(mtof(BASS[bar]), t, STEP * (st === 0 ? 5 : 2.5), 'sine', .16 * (.5 + I * .5), 400);
      if (I > .3 && (st === 0 || st === 8 || (I > .6 && st === 11))) { const o = AC.createOscillator(), g = AC.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + .12); g.gain.setValueAtTime(.3, t); g.gain.exponentialRampToValueAtTime(.0001, t + .16); o.connect(g); g.connect(bMus); voices++; o.onended = endVoice; o.start(t); o.stop(t + .18); }
      if (I > .45 && (st & 1) === 0 && st % 4 !== 0) mNoise(t, .04, 'highpass', 7000, .035 + I * .03);
      if (I > .6 && (st === 4 || st === 12)) mNoise(t, .12, 'bandpass', 1800, .09);
      if (I > .38 && (st & 1) === 0) { const n = ch[ARP[(st >> 1) & 7] & 3] + 24; mTone(mtof(n), t, STEP * 2.2, 'triangle', .035 + I * .02, 2400, .004); }
      M.step++; M.next += STEP * (st & 1 ? 1.06 : .94);   // gentle swing
    }
  }
  function RACEon() { return window.RACE && RACE.state && (RACE.state.st === 'run'); }

  /* ------------------------------------------------------------ per-frame modulation */
  let combo = 0, lastCd = -1, lastJump = -9, grindOn = 0, lastSurf = 0, nextClang = 0;
  function frame(dt) {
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
    const ty = L.tyre, onPark = S.x < 93, ramp = Math.abs(S.gp || 0) > .13 && onPark;
    const surf = S.grind ? -1 : ramp ? 2 : onPark ? 0 : 1;      // 0 concrete, 1 asphalt, 2 wood ramp
    const ground = play && !air && !crash && !S.grind ? 1 : 0;
    const base = surf === 2 ? .2 : surf === 1 ? .16 : .13;
    ty.lvl = sm(ty.lvl, ground * base * clamp(v / 10, 0, 1.2) * (1 + (S.susp || 0) * 1.5), 10, dt); ty.g.gain.value = ty.lvl;
    if (surf !== lastSurf && surf >= 0) {
      lastSurf = surf;
      ty.f.frequency.setTargetAtTime(surf === 2 ? 260 : surf === 1 ? 420 : 700, t, .05); ty.f.Q.value = surf === 2 ? 2.2 : surf === 1 ? .7 : .9;
      ty.lg.gain.setTargetAtTime(surf === 2 ? .7 : surf === 1 ? .12 : .35, t, .05);   // seam / plank knock depth
    }
    ty.lfo.frequency.value = Math.max(.5, v / (surf === 2 ? 1.1 : surf === 1 ? 6 : 3.2));
    // --- wind
    const w = L.wind; w.lvl = sm(w.lvl, play ? .26 * spd * spd * (air ? 1.15 : 1) : 0, 6, dt); w.g.gain.value = w.lvl; w.f.frequency.value = 280 + spd * 1500;
    // --- brake squeal
    const br = L.brake, bT = ground && S.brk > .35 && v > 5 ? clamp(S.brk, 0, 1) * clamp((v - 4) / 14, 0, 1) * .045 : 0;
    br.lvl = sm(br.lvl, bT, 18, dt); br.g.gain.value = br.lvl; br.o1.frequency.value = 2200 + v * 22; br.o2.frequency.value = 2260 + v * 24;
    // --- grind
    const gr = L.grind, gT2 = play && S.grind ? .16 + clamp(v / 14, 0, 1) * .18 : 0;
    gr.lvl = sm(gr.lvl, gT2, 16, dt); gr.g.gain.value = gr.lvl * .6; gr.og.gain.value = gr.lvl * .12; gr.f.frequency.value = 1800 + v * 90 + Math.sin(GAME.time * 31) * 300; gr.o.frequency.value = 110 + v * 6;
    if (S.grind && !grindOn) { grindOn = 1; if (play) play_('clang'); } else if (!S.grind && grindOn) grindOn = 0;
    // --- ambience crossfade
    const zt = zoneId === 'city' ? 1 : zoneId === 'park' ? 0 : S.x > 93 ? 1 : 0;
    zoneMix = sm(zoneMix, zt, 1.4, dt);
    const ak = GAME.state === 'pause' ? .5 : 1;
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
  on('land', d => SND.land(d));
  on('crash', d => SND.crash(d));
  on('collide', d => SND.collide(d));
  on('wheelie', () => tone({ f: 300, f2: 500, dur: .15, type: 'sine', vol: .04 }));
  on('trick:start', d => { if (d.id === 'grind' || d.id === 'boardslide' || d.id === 'manual' || d.id === 'wheelie' || d.id === 'nosemanual') return; SND.whoosh({ pan: (d.dir || 1) * .5, s: 1 }); });
  on('trick', d => { if (d.air === false) { if (d.id === 'grind' || d.id === 'boardslide') tone({ f: 1500, f2: 700, dur: .2, type: 'sine', vol: .05 }); else SND.trickDone(d); } else SND.trickDone(d); });
  on('trick:fail', () => SND.fail());
  on('grind:end', d => { if (d.fail) SND.fail(); else tone({ f: 2200, f2: 1100, dur: .18, type: 'sine', vol: .04 }); });
  on('coin', d => SND.coin(d));
  GAME.on('score', d => { if (d && d.combo != null) combo = d.combo; });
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
  GAME.on('zone:enter', d => { if (d && d.id) zoneId = d.id === 'city' || d.id === 'park' ? d.id : zoneId; });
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
        ready: true, state: AC.state, contexts: 1, voices, duck, music: { on: M.on, step: M.step, intensity: +M.int.toFixed(3), gain: bMus.gain.value },
        buses: { master: master.gain.value, sfx: bSfx.gain.value, amb: bAmb.gain.value, mus: bMus.gain.value },
        loops: { motor: L.motor.g.gain.value, boost: L.boost.g.gain.value, tyre: L.tyre.g.gain.value, wind: L.wind.g.gain.value, brake: L.brake.g.gain.value, grind: L.grind.g.gain.value, park: L.park.g.gain.value, city: L.city.g.gain.value },
        zoneMix, sounds: Object.keys(SND).length
      };
    },
    _trigger: n => { try { SND[n] && SND[n](); } catch (e) { } }
  };
})();
