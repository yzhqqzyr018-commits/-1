/* E-Scooter Park 3.0 — core engine (owner: HEAD DIRECTOR).
   One shared namespace (GAME) so every studio module talks through a stable contract:
     GAME.on/off/emit      event bus          (see docs/STUDIO_PLAN.md for the event list)
     GAME.hook/run         ordered frame hooks: 'prestep' | 'step' (fixed 60 Hz) | 'frame' (per render) | 'resize'
     GAME.settings         persisted player settings (graphics, audio, controls, language)
     GAME.assets           bundled-asset helpers (base64 in the APK, plain files in dev)
     GAME.state            'boot' | 'menu' | 'play' | 'pause'
   Globals kept from v2.9 for compatibility: T, R, PI, $, sm, lcg. */
const T = THREE, R = Math.random, PI = Math.PI, $ = i => document.getElementById(i);
const sm = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const lcg = seed => { let s = seed >>> 0; return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; };

window.GAME = (function () {
  'use strict';
  const listeners = Object.create(null);
  const hooks = Object.create(null);
  const failures = new Map();
  const SETTINGS_KEY = 'esp3.settings';
  const DEFAULT_SETTINGS = {
    quality: 'auto',        // 'auto' | 'low' | 'medium' | 'high'
    sfx: 0.8, music: 0.5,   // 0..1
    muted: false,
    sensitivity: 1,         // camera drag sensitivity
    controlsScale: 1,       // touch button size multiplier
    controlsOpacity: 0.45,  // clean screen (reference): low-opacity touch controls
    minimap: true,          // W5 HUD minimap on/off
    lang: 'en',             // 'en' | 'he'
    showFps: false,
    cameraShake: true,
    vibration: true
  };
  function loadSettings() {
    try { return Object.assign({}, DEFAULT_SETTINGS, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
    catch (e) { return Object.assign({}, DEFAULT_SETTINGS); }
  }

  const G = {
    version: '3.0',
    state: 'boot',
    time: 0,                 // seconds since boot (render time)
    settings: loadSettings(),
    defaults: DEFAULT_SETTINGS,

    /* ---- events ---- */
    on(evt, fn) { (listeners[evt] || (listeners[evt] = [])).push(fn); return fn; },
    once(evt, fn) { const w = d => { G.off(evt, w); fn(d); }; return G.on(evt, w); },
    off(evt, fn) { const l = listeners[evt]; if (!l) return; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); },
    emit(evt, data) {
      const l = listeners[evt]; if (!l) return;
      for (const fn of l.slice()) { try { fn(data); } catch (e) { console.warn('[GAME] listener for "' + evt + '" failed', e); } }
    },

    /* ---- ordered hooks ----
       prestep(dt)  before player physics (fixed 1/60 s)  e.g. countdown freezes
       step(dt)     after player physics (fixed 1/60 s)   e.g. race gates, coins, respawn
       frame(dt)    once per rendered frame (real dt)      e.g. visuals, camera, audio, fx, hud
       resize(w,h)  viewport changed
       A hook that throws 5 times is disabled (logged) so one module can never stop the game. */
    hook(name, fn, order = 50) {
      const l = hooks[name] || (hooks[name] = []);
      l.push({ fn, order }); l.sort((a, b) => a.order - b.order); return fn;
    },
    unhook(name, fn) { const l = hooks[name]; if (!l) return; const i = l.findIndex(h => h.fn === fn); if (i >= 0) l.splice(i, 1); },
    run(name, a, b) {
      const l = hooks[name]; if (!l) return;
      for (let i = 0; i < l.length; i++) {
        const h = l[i];
        try { h.fn(a, b); }
        catch (e) {
          const n = (failures.get(h.fn) || 0) + 1; failures.set(h.fn, n);
          console.warn('[GAME] ' + name + ' hook failed (' + n + ')', e);
          if (n >= 5) { console.error('[GAME] disabling broken ' + name + ' hook', h.fn.name || ''); l.splice(i, 1); i--; }
        }
      }
    },

    /* ---- state ---- */
    setState(s) { if (G.state === s) return; const prev = G.state; G.state = s; G.emit('state', { state: s, prev }); },
    isPlaying() { return G.state === 'play'; },

    /* ---- settings ---- */
    set(key, value) {
      G.settings[key] = value;
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(G.settings)); } catch (e) { }
      G.emit('settings', { key, value });
    },

    /* ---- bundled assets ----
       In the APK every file under www/assets/ is base64-bundled into assets/asset-data.js
       (window.ASSET_DATA[path]); in dev the plain file is served over HTTP. */
    assets: (function () {
      const urlCache = Object.create(null);
      const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml',
        ogg: 'audio/ogg', mp3: 'audio/mpeg', wav: 'audio/wav', woff2: 'font/woff2', json: 'application/json', bin: 'application/octet-stream', glb: 'model/gltf-binary' };
      function bytes(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
      return {
        has(path) { return !!(window.ASSET_DATA && window.ASSET_DATA[path]); },
        /* URL usable by <img>, TextureLoader, CSS (blob: URL when bundled) */
        url(path) {
          if (urlCache[path]) return urlCache[path];
          const d = window.ASSET_DATA && window.ASSET_DATA[path];
          if (!d) return path;
          const ext = path.split('.').pop().toLowerCase();
          return (urlCache[path] = URL.createObjectURL(new Blob([bytes(d)], { type: MIME[ext] || 'application/octet-stream' })));
        },
        arrayBuffer(path) {
          const d = window.ASSET_DATA && window.ASSET_DATA[path];
          if (d) return Promise.resolve(bytes(d).buffer);
          return fetch(path).then(r => { if (!r.ok) throw new Error(path + ' ' + r.status); return r.arrayBuffer(); });
        },
        texture(path, opts = {}) {
          const t = new T.TextureLoader().load(this.url(path), opts.onLoad, undefined, e => console.warn('texture failed', path, e));
          t.encoding = opts.linear ? T.LinearEncoding : T.sRGBEncoding;
          if (opts.repeat) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(opts.repeat[0], opts.repeat[1] || opts.repeat[0]); }
          t.anisotropy = opts.anisotropy || 4;
          return t;
        }
      };
    })(),

    /* ---- shared world data: written by world/props modules (W2, W10), read by physics (W1),
       animation/AI (W11, W6) and the minimap (W5). Shapes are in world units (metres), y up.
         collider  {shape:'circle', x, z, r, top, tag}  |  {shape:'box', x, z, hw, hd, rot, top, tag}
                   top = world-space height of the obstacle top (rider can't pass below it)
         rail      {a:[x,y,z], b:[x,y,z], kind:'rail'|'ledge'|'box', id}   grindable edge
         path      {id, kind:'sidewalk'|'road'|'race', pts:[[x,y,z],...], loop:bool}   walk/drive lines
         spawn     name -> {x, z, h}  (heading h in radians, 0 = +Z)
         surface   analytic ride surface (ramp kit pieces: quarter pipes, banks, kickers, decks, boxes, spines, roll-ins)
                   {id, kind:'qp'|'bank'|'kicker'|'deck'|'box'|'spine'|'stairs'|'roll'|'flat', mat:'wood'|'concrete'|'metal',
                    x, z, r,                    bounding circle in world space (used by the spatial index)
                    heightAt(x, z) -> y|null    world-space top height at world (x,z); null/undefined outside the piece
                    tr?: {ox, oz, dx, dz, y0, R, lipY, vert, len}
                         transition description for vert physics (quarter pipes, half-pipe walls, spine sides):
                         (ox,oz) point on the bottom line where the curve meets the flat, (dx,dz) horizontal unit vector
                         pointing UP the wall, y0 flat height at the bottom, R curve radius (m), lipY coping height,
                         vert straight vertical extension below the coping (m, 0 = none), len coping length (m, centred
                         on (ox,oz) along the perpendicular of (dx,dz)) }
                   Heights are analytic (no baked grid), so transitions stay smooth at any speed.
                   surfaceAt(x, z, yHint) -> {y, s} | null : the highest surface under (x,z); with yHint, the highest
                   one whose top is <= yHint + 0.6 (lets riders roll UNDER decks/platforms). H(x,z) (W2) folds it in. */
    world: {
      colliders: [], rails: [], paths: [], spawns: Object.create(null), surfaces: [],
      addCollider(c) { G.world.colliders.push(c); G.emit('world:collider', c); return c; },
      addRail(r) { G.world.rails.push(r); G.emit('world:rail', r); return r; },
      addPath(p) { G.world.paths.push(p); G.emit('world:path', p); return p; },
      setSpawn(name, s) { G.world.spawns[name] = s; return s; },
      _sgrid: new Map(), _SC: 8,
      _skey(gx, gz) { return (gx + 32768) * 65536 + (gz + 32768); },
      addSurface(s) {
        const W = G.world, C = W._SC, r = Math.max(.5, s.r || 10);
        s._cells = [];
        for (let gx = Math.floor((s.x - r) / C); gx <= Math.floor((s.x + r) / C); gx++)
          for (let gz = Math.floor((s.z - r) / C); gz <= Math.floor((s.z + r) / C); gz++) {
            const key = W._skey(gx, gz); let l = W._sgrid.get(key);
            if (!l) W._sgrid.set(key, l = []);
            l.push(s); s._cells.push(key);
          }
        W.surfaces.push(s); G.emit('world:surface', s); return s;
      },
      removeSurface(s) {
        const W = G.world, i = W.surfaces.indexOf(s); if (i < 0) return false;
        W.surfaces.splice(i, 1);
        for (const key of s._cells || []) { const l = W._sgrid.get(key); if (l) { const j = l.indexOf(s); if (j >= 0) l.splice(j, 1); } }
        G.emit('world:surface-removed', s); return true;
      },
      surfaceAt(x, z, yHint) {
        const W = G.world, l = W._sgrid.get(W._skey(Math.floor(x / W._SC), Math.floor(z / W._SC)));
        if (!l || !l.length) return null;
        const lim = Number.isFinite(yHint) ? yHint + .6 : Infinity;
        let best = null, by = -Infinity;
        for (const s of l) {
          const y = s.heightAt(x, z);
          if (y === null || y === undefined || !Number.isFinite(y) || y > lim) continue;
          if (y > by) { by = y; best = s; }
        }
        return best ? { y: by, s: best } : null;
      }
    },

    /* ---- art direction values (W9 decides them, W4's renderer applies them) ---- */
    look: {
      exposure: 1.1,
      sunColor: 0xffe8c4, sunIntensity: 2.3,
      hemiSky: 0xcfe3ff, hemiGround: 0x6b6a5a, hemiIntensity: 1.05,
      fogColor: 0xcfe0ee, fogNear: 130, fogFar: 480,
      envIntensity: 1.0
    },
    setLook(partial) { Object.assign(G.look, partial || {}); G.emit('look', G.look); },

    /* ---- simple loading tracker for the loading screen ---- */
    loading: (function () {
      const tasks = Object.create(null);
      return {
        start(id, label) { tasks[id] = { label: label || id, done: false }; G.emit('loading', G.loading.progress()); },
        done(id) { if (tasks[id]) tasks[id].done = true; G.emit('loading', G.loading.progress()); },
        progress() { const all = Object.values(tasks); const d = all.filter(t => t.done).length;
          return { done: d, total: all.length, ratio: all.length ? d / all.length : 0, pending: all.filter(t => !t.done).map(t => t.label) }; }
      };
    })()
  };
  return G;
})();
