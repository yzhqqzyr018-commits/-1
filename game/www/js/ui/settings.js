/* Settings screen (every GAME.settings key has a control; changes go through GAME.set so 'settings' events fire),
   pause menu actions, language switch EN/HE (full RTL).
   OWNER: W5 UI/UX Designer.
   Keys: quality, sfx, music, muted, sensitivity, controlsScale, controlsOpacity, lang, showFps, cameraShake, vibration. */
window.UI = window.UI || {};
(function () {
  const UI = window.UI; let tab = 'gen';
  const row = (lab, ctl, hint) => { const r = document.createElement('div'); r.className = 'srow'; const l = document.createElement('label'); l.innerHTML = '<span></span>' + (hint ? '<small></small>' : ''); l.firstChild.textContent = UI.t(lab); if (hint) l.lastChild.textContent = UI.t(hint); r.append(l, ctl); return r; };
  const seg = (key, opts) => { const d = document.createElement('div'); d.className = 'seg'; opts.forEach(o => { const i = document.createElement('i'); i.textContent = o.l !== undefined ? o.l : UI.t(o.t); i.className = GAME.settings[key] === o.v ? 'on' : ''; i.onclick = () => { GAME.set(key, o.v); [...d.children].forEach(c => c.classList.toggle('on', c === i)); }; d.appendChild(i); }); return d; };
  const tog = key => { const d = document.createElement('div'); d.className = 'sw' + (GAME.settings[key] ? ' on' : ''); d.setAttribute('role', 'switch'); d.onclick = () => { GAME.set(key, !GAME.settings[key]); d.classList.toggle('on', !!GAME.settings[key]); }; d.innerHTML = '<u></u>'; return d; };
  const sld = (key, min, max, step, fmt) => {
    const d = document.createElement('div'); d.className = 'sld'; const inp = document.createElement('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = GAME.settings[key];
    const v = document.createElement('b'); const show = () => { v.textContent = fmt(+inp.value); inp.style.setProperty('--p', ((inp.value - min) / (max - min) * 100) + '%'); }; show();
    inp.oninput = () => { GAME.set(key, +inp.value); show(); }; inp.onchange = () => UI.snd('click'); d.append(inp, v); return d;
  };
  const pct = v => Math.round(v * 100) + '%', mult = v => v.toFixed(2) + 'x';
  const btn = (txt, cls, fn) => { const b = document.createElement('button'); b.className = 'sbtn ' + (cls || ''); b.textContent = UI.t(txt); b.onclick = fn; return b; };
  const TABS = ['gen', 'rid', 'gfx', 'aud', 'ctl'];
  const PAGES = {
    gen: b => {
      b.append(row('set.lang', seg('lang', [{ v: 'en', l: 'English' }, { v: 'he', l: 'עברית' }])));
      b.append(row('set.vib', tog('vibration'), 'set.vib.h'));
      b.append(row('set.shake', tog('cameraShake'), 'set.shake.h'));
      b.append(row('set.reset', btn('set.reset.b', 'danger', async () => {
        if (await UI.confirm({ title: UI.t('set.reset.t'), text: UI.t('set.reset.p'), yes: UI.t('set.reset.y'), no: UI.t('cancel') })) { if (window.PROG) PROG.resetAll(); UI.toast(UI.t('set.reset.done')); }
      }), 'set.reset.h'));
      const v = document.createElement('div'); v.className = 'ver2'; v.textContent = 'E-Scooter Park v' + GAME.version; b.append(v);
    },
    rid: b => {   /* rider look (W3 RIDER API; persisted by W3) */
      const R = window.RIDER; if (!R || !R.setOutfit) { const p = document.createElement('p'); p.className = 'ver2'; p.textContent = UI.t('rid.none'); b.append(p); return; }
      const cur = R.outfit || 'street', od = document.createElement('div'); od.className = 'seg';
      [['street', 'rid.street'], ['helmet', 'rid.helmet']].forEach(([v, t]) => { const i = document.createElement('i'); i.textContent = UI.t(t); i.className = cur === v ? 'on' : ''; i.onclick = () => { R.setOutfit(v); [...od.children].forEach(c => c.classList.toggle('on', c === i)); }; od.appendChild(i); });
      b.append(row('rid.outfit', od, 'rid.outfit.h'));
      let sk = 0; try { sk = +localStorage.getItem('w3skin') || 0; } catch (e) { }
      const sd = document.createElement('div'); sd.className = 'seg skin'; (R.skinTones || [0, 1, 2, 3, 4]).forEach((tn, n) => {
        const i = document.createElement('i'); const c = typeof tn === 'number' ? '#' + tn.toString(16).padStart(6, '0') : (tn && tn.getHexString ? '#' + tn.getHexString() : '#c8a07a'); i.style.setProperty('--c', c);
        i.className = sk === n ? 'on' : ''; i.onclick = () => { R.setSkin(n); [...sd.children].forEach(x => x.classList.toggle('on', x === i)); }; sd.appendChild(i);
      }); b.append(row('rid.skin', sd));
    },
    gfx: b => {
      b.append(row('set.quality', seg('quality', [{ v: 'auto', t: 'q.auto' }, { v: 'low', t: 'q.low' }, { v: 'medium', t: 'q.med' }, { v: 'high', t: 'q.high' }]), 'set.quality.h'));
      b.append(row('set.fps', tog('showFps')));
      b.append(row('set.minimap', tog('minimap'), 'set.minimap.h'));
    },
    aud: b => {
      b.append(row('set.mute', tog('muted')));
      b.append(row('set.sfx', sld('sfx', 0, 1, .05, pct)));
      b.append(row('set.music', sld('music', 0, 1, .05, pct)));
    },
    ctl: b => {
      b.append(row('set.sens', sld('sensitivity', .4, 2, .05, mult), 'set.sens.h'));
      b.append(row('set.csize', sld('controlsScale', .7, 1.4, .05, pct)));
      b.append(row('set.cop', sld('controlsOpacity', .3, 1, .05, pct)));
      const pv = document.createElement('div'); pv.className = 'cpv'; pv.innerHTML = '<div class="b" style="--s:60"><svg><use href="#i-jump"/></svg></div><div class="b big" style="--s:84"><svg><use href="#i-up"/></svg></div><div class="b sm" style="--s:62"><svg><use href="#i-trick"/></svg></div>'; b.append(pv);
    }
  };
  function build() {
    const tb = $('settabs'), bd = $('setbody'); tb.innerHTML = ''; bd.innerHTML = '';
    TABS.forEach(t => { const e = document.createElement('button'); e.className = 'tab' + (t === tab ? ' on' : ''); e.textContent = UI.t('set.tab.' + t); e.onclick = () => { tab = t; build(); }; tb.appendChild(e); });
    PAGES[tab](bd);
  }
  UI.openSettings = () => { build(); UI.open('SET'); };
  $('setb').onclick = () => UI.close('SET');
  GAME.on('ui:lang', () => { if (UI.isOpen('SET')) build(); });

  /* ---------- pause menu ---------- */
  $('p_res').onclick = () => UI.resume();
  $('p_rst').onclick = () => { UI.resume(); if (typeof respawn === 'function') respawn(); };
  $('p_race').onclick = () => { if (window.MODES) UI.startMode('city_race'); else UI.toast(UI.t('modes.locked')); };
  $('p_mod').onclick = () => UI.openModes();
  $('p_map').onclick = () => openWorldMap();
  $('p_gar').onclick = () => openShop();
  $('p_tune').onclick = () => { openShop(); setTimeout(() => { const u = $('sup'); if (u && u.scrollIntoView) u.scrollIntoView({ block: 'center' }); }, 60); };
  $('p_crate').onclick = () => { const r = window.PROG ? PROG.openCrate() : { ok: false }; UI.toast(!r.ok ? UI.t('need.cash', { n: UI.fmt(100 - S.cash) }) : r.win > 0 ? UI.t('crate.win', { n: UI.fmt(r.win) }) : UI.t('crate.empty')); };
  $('p_sw').onclick = () => { if (typeof riderSwitch === 'function') riderSwitch(); UI.toast(UI.t('pause.switched')); };
  $('p_set').onclick = () => UI.openSettings();
  $('p_mnu').onclick = () => { UI.close('PAU'); if (window.MODES && MODES.abort) { try { MODES.abort(); } catch (e) { } } UI.showMenu(); };
})();
