/* W5 UI core: screen stack, toast, confirm dialog, UI sounds (AUDIO.ui), haptics, layout scale, QA helpers.
   OWNER: W5 UI/UX Designer.
   API: UI.open(id) / UI.close(id|undefined=top) / UI.isOpen(id) / UI.anyOpen()   (screens are .scr elements)
        UI.toast(msg, ms)   UI.confirm({title,text,yes,no}) -> Promise<boolean>   UI.snd(name)   UI.haptic(ms|[..])
        UI.fmt(n)  UI.layout()  UI.overlaps(selectors) -> overlapping pairs (QA)
   Events emitted: 'ui:open' {id}, 'ui:close' {id}. */
(function () {
  const UI = window.UI, root = document.documentElement;
  UI.fmt = n => Math.round(+n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const SND = { levelup: 'confirm', achievement: 'confirm', reward: 'buy', upgrade: 'buy', win: 'confirm', fail: 'error' };   /* W8 names: click back toggle open close tab buy error confirm start tick */
  UI.snd = name => { try { if (window.AUDIO && typeof AUDIO.ui === 'function') AUDIO.ui(SND[name] || name); } catch (e) { } };
  UI.haptic = p => { try { if (GAME.settings.vibration !== false && navigator.vibrate) navigator.vibrate(p); } catch (e) { } };

  /* ---------- layout scale ---------- */
  UI.layout = function () {
    const h = innerHeight, s = GAME.settings, base = Math.min(1.25, Math.max(.85, h / 412));
    root.style.setProperty('--u', (base * (s.controlsScale || 1)).toFixed(3));   /* touch controls */
    root.style.setProperty('--m', Math.min(1.7, Math.max(.8, h / 412)).toFixed(3)); /* menus */
    root.style.setProperty('--op', String(s.controlsOpacity === undefined ? .85 : s.controlsOpacity));
  };
  /* clean-screen default: controls opacity .45 until the player picks a value (engine default is .85) */
  try { const st = JSON.parse(localStorage.getItem('esp3.settings') || '{}'); if (st.controlsOpacity === undefined) GAME.settings.controlsOpacity = .45; } catch (e) { }
  addEventListener('resize', UI.layout); GAME.on('settings', UI.layout); UI.layout();

  /* ---------- screen stack ---------- */
  const stack = [];
  UI.isOpen = id => stack.includes(id);
  UI.anyOpen = () => stack.length > 0;
  UI.open = function (id, display) {
    const el = $(id); if (!el) return; const i = stack.indexOf(id); if (i >= 0) stack.splice(i, 1); stack.push(id);
    el.style.display = display || el.dataset.d || 'block'; el.classList.remove('closing'); if (id !== 'SHOP' || 1) UI.snd('open'); void el.offsetWidth; el.classList.add('open');
    for (const n in k) k[n] = 0; GAME.emit('ui:open', { id });
  };
  UI.close = function (id) {
    id = id || stack[stack.length - 1]; const el = $(id); if (!el) return; const i = stack.indexOf(id); if (i >= 0) stack.splice(i, 1);
    el.classList.remove('open'); el.style.display = 'none'; UI.snd('close'); GAME.emit('ui:close', { id });
  };
  addEventListener('keydown', e => { if (e.key === 'Escape' && stack.length && !UI.noEsc) { UI.close(); } });

  /* ---------- toast ---------- */
  let gt = document.createElement('div'); gt.id = 'GT'; document.body.appendChild(gt); let gtT = 0;
  UI.toast = function (msg, ms) { gt.textContent = msg; gt.classList.add('on'); clearTimeout(gtT); gtT = setTimeout(() => gt.classList.remove('on'), ms || 2200); };

  /* ---------- confirm dialog ---------- */
  UI.confirm = function (o) {
    return new Promise(res => {
      $('cnft').textContent = o.title || ''; $('cnfp').textContent = o.text || '';
      $('cnfn').textContent = o.no || UI.t('cancel'); $('cnfy').textContent = o.yes || UI.t('ok');
      const done = v => { UI.close('CNF'); $('cnfn').onclick = $('cnfy').onclick = null; res(v); };
      $('cnfn').onclick = () => done(false); $('cnfy').onclick = () => done(true); UI.open('CNF', 'flex');
    });
  };

  /* ---------- sounds + haptics on every UI press ---------- */
  document.addEventListener('pointerdown', e => {
    const t = e.target.closest && e.target.closest('button,.b,[data-snd],.card,.mcard,.seg i,.sw,#K');
    if (!t || t.disabled) return;
    if (t.classList.contains('b')) { UI.haptic(7); return; }
    UI.snd(t.dataset.snd || (t.classList.contains('hero') ? 'start' : t.classList.contains('back') ? 'back' : t.classList.contains('tab') ? 'tab' : t.classList.contains('sw') ? 'toggle' : 'click')); UI.haptic(5);
  }, true);

  /* haptic + banner feedback for game events */
  GAME.on('crash', e => UI.haptic([30, 30, 50]));
  GAME.on('land', e => UI.haptic(e && e.clean ? 14 : 8));
  GAME.on('levelup', () => UI.haptic([20, 40, 20, 40, 60]));

  /* ---------- QA helper: which of these elements overlap each other (visible only, > 2 px) ---------- */
  UI.overlaps = function (sels) {
    const els = []; sels.forEach(s => document.querySelectorAll(s).forEach(e => {
      const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
      if (r.width > 1 && r.height > 1 && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > .05) els.push({ e, r, n: e.id || e.className || e.tagName });
    }));
    const out = [];
    for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
      const a = els[i].r, b = els[j].r, ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 2 && oy > 2) out.push(els[i].n + ' x ' + els[j].n);
    }
    return out;
  };
  UI.offscreen = function (sels) {
    const out = []; sels.forEach(s => document.querySelectorAll(s).forEach(e => {
      const r = e.getBoundingClientRect(); if (r.width < 1) return;
      if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) out.push((e.id || e.className) + ':' + [r.left, r.top, r.right, r.bottom].map(Math.round));
    })); return out;
  };
})();
