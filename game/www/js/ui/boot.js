/* W5 UI boot: i18n core (EN/HE + RTL), bundled Rubik fonts (FontFace + GAME.assets.arrayBuffer — works in the APK),
   and the splash / loading screen with REAL progress (GAME.loading tasks + park/city flags).
   OWNER: W5 UI/UX Designer. Loaded right after engine.js + bundled assets, before every other module.
   API:  UI.t(key, vars)  UI.lang()  UI.applyLang()  UI.dict.en/he (strings live in lang.js)
         UI.loadRatio() 0..1 (monotonic)   events: 'ui:splash-done', 'ui:lang' {lang} */
window.UI = window.UI || {};
(function () {
  const UI = window.UI, doc = document, root = doc.documentElement;
  UI.dict = { en: {}, he: {} };
  UI.lang = () => (GAME.settings.lang === 'he' ? 'he' : 'en');
  UI.t = (k, v) => {
    let s = UI.dict[UI.lang()][k]; if (s === undefined) s = UI.dict.en[k]; if (s === undefined) s = k;
    return v ? s.replace(/\{(\w+)\}/g, (m, n) => (v[n] !== undefined ? v[n] : m)) : s;
  };
  UI.applyLang = function () {
    const he = UI.lang() === 'he'; root.lang = he ? 'he' : 'en'; root.dir = he ? 'rtl' : 'ltr';
    doc.querySelectorAll('[data-i]').forEach(e => { e.textContent = UI.t(e.dataset.i); });
    doc.querySelectorAll('[data-i-title]').forEach(e => { e.title = UI.t(e.dataset.iTitle); });
    const lb = $('lgb'); if (lb) lb.textContent = he ? 'עב' : 'EN';
    GAME.emit('ui:lang', { lang: UI.lang() });
  };
  GAME.on('settings', e => { if (e.key === 'lang') UI.applyLang(); });

  /* ---------- fonts ---------- */
  const RANGES = {
    latin: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD',
    hebrew: 'U+0307-0308,U+0590-05FF,U+200C-2010,U+20AA,U+25CC,U+FB1D-FB4F'
  };
  UI.fontsReady = Promise.all([500, 700, 900].flatMap(w => Object.keys(RANGES).map(s =>
    GAME.assets.arrayBuffer('assets/fonts/rubik-' + s + '-' + w + '.woff2').then(buf => {
      const f = new FontFace('Rubik', buf, { weight: String(w), unicodeRange: RANGES[s] });
      return f.load().then(() => doc.fonts.add(f));
    }).catch(e => console.warn('[UI] font ' + s + w + ' failed', e))
  ))).then(() => { root.classList.add('fonts'); });

  /* ---------- splash / loading ---------- */
  const SP = $('SP'), bar = $('spb'), pct = $('spp'), lbl = $('spl'), tip = $('spt'); const t0 = performance.now();
  let shown = 0, ended = false, tipI = (Math.random() * 6) | 0, tipT = 0;
  UI.loadRatio = () => shown;
  function target() {
    const p = GAME.loading.progress(); let r = p.total ? p.ratio : 0;
    if (p.total && p.ratio >= 1 && !(window.parkReady && window.cityReady)) r = .97;   /* tasks done, flags about to flip */
    return { r: .06 + .94 * r, p };
  }
  function showTip() { tip.textContent = UI.t('tip.' + (1 + (tipI++ % 8))); tip.style.opacity = 1; }
  function end() {
    if (ended) return; ended = true; bar.style.width = '100%'; pct.textContent = '100%';
    SP.style.opacity = 0; setTimeout(() => { SP.style.display = 'none'; GAME.emit('ui:splash-done', {}); }, 600);
  }
  UI.endSplash = end;
  (function tick(now) {
    if (ended) return; requestAnimationFrame(tick);
    const tg = target(); const el = (now - t0) / 1000;
    shown += (tg.r - shown) * .1; if (tg.r - shown < .002) shown = tg.r;
    bar.style.width = (shown * 100).toFixed(1) + '%'; pct.textContent = Math.round(shown * 100) + '%';
    lbl.textContent = tg.p.pending.length ? UI.t('load.pending', { what: tg.p.pending[0] }) : (tg.r >= 1 ? UI.t('load.ready') : UI.t('load.init'));
    if (now - tipT > 2600) { tipT = now; showTip(); }
    if (tg.r >= 1 && shown > .985 && el > 1.8) end();
    else if (el > 9 && shown > .5) end();     /* menu keeps showing progress on the ride button if loading is slow */
  })(performance.now());
  SP.addEventListener('click', () => { if (performance.now() - t0 > 1500) end(); });
  const v = SP.querySelector('.ver'); if (v) v.textContent = 'v' + GAME.version;
  doc.addEventListener('DOMContentLoaded', () => UI.applyLang());
  if (doc.readyState !== 'loading') UI.applyLang();
})();
