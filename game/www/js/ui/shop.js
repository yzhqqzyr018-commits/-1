/* Garage (id #SHOP, opened with openShop()): scooter list with live 3D thumbnails, turntable preview of the selected
   scooter (SCOOTERS.build), stat bars (base + upgrade part), buy / equip, upgrades (PROG.upgrades / buyUpgrade),
   crate. OWNER: W5 UI/UX Designer.  Economy/catalog come from PROG (W7), models from SCOOTERS (W3).
   Feature-detects PROG.upgrades / PROG.catalog fields; localised (EN/HE) names come from nameHe/descHe. */
(function () {
  const UI = window.UI, SHOP = $('SHOP'), pvc = $('pvc'), list = $('sl');
  let sel = S.eq, Rr = null, scene, pcam, pivot, glow, models = {}, thumbs = {}, raf = 0, rotY = .6, drag = null, thumbQ = [], bumped = 0;
  const L = () => UI.lang() === 'he';
  const nm = s => (L() && s.nameHe) || s.name, ds = s => (L() && s.descHe) || s.desc;
  const STAT = [ /* key, label, scale(v) -> 0..1 */
    ['topSpeed', 'st.speed', v => (v + 8) / 70], ['accel', 'st.accel', v => (v - .6) / 2.0], ['handling', 'st.handling', v => (v - .6) / 1.1],
    ['jump', 'st.jump', v => (v - .6) / 1.3], ['spin', 'st.spin', v => (v - .5) / 1.2]];
  const PART_ICON = { motor: 'i-bolt', battery: 'i-bolt', tyres: 'i-wheelie', susp: 'i-jump' };
  const PART_KEY = { motor: 'up.motor', battery: 'up.battery', tyres: 'up.tyres', susp: 'up.susp' };
  const toast = m => UI.toast(m, 2000);

  function buildList() {
    list.innerHTML = ''; PROG.catalog().forEach(s => {
      const d = document.createElement('div'); d.className = 'card' + (s.id === sel ? ' sel' : '') + (!s.owned && !s.unlocked ? ' lock' : '') + (s.owned ? ' own' : '');
      const state = s.equipped ? UI.t('garage.equipped') : s.owned ? UI.t('garage.owned') : !s.unlocked ? UI.t('garage.lvl', { n: s.level }) : '$' + UI.fmt(s.price);
      d.innerHTML = '<img alt="">' + '<div class=t><span></span><em></em></div>' + (!s.owned && !s.unlocked ? '<svg class=lk><use href="#i-lock"/></svg>' : '') + (s.equipped ? '<svg class=ek><use href="#i-check"/></svg>' : '');
      d.querySelector('span').textContent = nm(s); d.querySelector('em').textContent = state; if (thumbs[s.id]) d.querySelector('img').src = thumbs[s.id];
      d.onclick = () => { sel = s.id; refresh(); }; list.appendChild(d);
    });
  }
  const bar = (b, f) => '<i><u class=b style="width:' + Math.max(3, Math.min(100, b * 100)).toFixed(0) + '%"></u><u class=a style="left:' + Math.max(3, Math.min(100, b * 100)).toFixed(0) + '%;width:' + Math.max(0, Math.min(100, (f - b) * 100)).toFixed(0) + '%"></u></i>';
  function refresh() {
    const s = PROG.catalog().find(x => x.id === sel) || PROG.catalog()[0]; sel = s.id; buildList();
    $('scash').textContent = '$' + UI.fmt(S.cash); $('sn').textContent = nm(s); $('sd').textContent = ds(s);
    const bd = $('sbadge'); bd.textContent = s.equipped ? UI.t('garage.equipped') : s.owned ? UI.t('garage.owned') : !s.unlocked ? UI.t('garage.lvl', { n: s.level }) : ''; bd.className = s.equipped ? 'eq' : s.owned ? 'ow' : s.unlocked ? '' : 'lk';
    $('sst').innerHTML = STAT.map(([key, lab, sc]) => '<div class=bar><span>' + UI.t(lab) + '</span>' + bar(sc(s.stats[key]), sc(s.final ? s.final[key] : s.stats[key])) + '</div>').join('');
    const ups = (PROG.upgrades ? PROG.upgrades(s.id) : []), up = $('sup'); up.innerHTML = '';
    ups.forEach(u => {
      const e = document.createElement('button'); e.className = 'upc' + (u.canBuy ? ' can' : '') + (u.cost == null ? ' max' : '') + (!s.owned ? ' off' : '');
      let pips = ''; for (let i = 0; i < u.max; i++) pips += '<s class="' + (i < u.level ? 'f' : '') + '"></s>';
      e.innerHTML = '<svg><use href="#' + (PART_ICON[u.part] || 'i-bolt') + '"/></svg><span class=n></span><span class=p>' + pips + '</span><em class=c></em>';
      e.querySelector('.n').textContent = L() ? u.nameHe || u.name : UI.t(PART_KEY[u.part]); e.querySelector('.c').textContent = u.cost == null ? UI.t('up.max') : '$' + UI.fmt(u.cost); e.title = u.effect || '';
      e.onclick = () => {
        if (!s.owned) return toast(UI.t('up.own'));
        if (u.cost == null) return toast(UI.t('up.max'));
        if (S.cash < u.cost) return toast(UI.t('need.cash', { n: UI.fmt(u.cost - S.cash) }));
        const r = PROG.buyUpgrade(s.id, u.part); if (r && r.ok) { UI.snd('upgrade'); UI.haptic(20); toast(UI.t('up.done', { p: (L() ? u.nameHe : UI.t(PART_KEY[u.part])), n: r.level })); bumped = 1; } refresh();
      };
      up.appendChild(e);
    });
    const b = $('sbuy'), eqd = s.equipped;
    b.className = eqd ? 'is-eq' : s.owned ? 'equip' : s.unlocked ? (S.cash >= s.price ? 'buy' : 'buy poor') : 'locked';
    b.disabled = eqd || (!s.owned && !s.unlocked);
    b.textContent = eqd ? UI.t('garage.equipped') : s.owned ? UI.t('garage.equip') : s.unlocked ? UI.t('garage.buy') + '  $' + UI.fmt(s.price) : UI.t('garage.lvl', { n: s.level });
    $('crp').textContent = '$100'; showModel(s);
  }
  $('sbuy').onclick = () => {
    const s = PROG.catalog().find(x => x.id === sel); if (!s) return;
    if (!s.owned) {
      if (!s.unlocked) return toast(UI.t('garage.lvl', { n: s.level }));
      if (S.cash < s.price) return toast(UI.t('need.cash', { n: UI.fmt(s.price - S.cash) }));
      const r = PROG.buy(s.id); if (!r.ok) return toast(r.msg); UI.snd('buy'); UI.haptic([15, 30, 30]); bumped = 1; toast(UI.t('garage.bought', { n: nm(s) }));
    } else toast(UI.t('garage.isequipped', { n: nm(s) }));
    PROG.equip(s.id); refresh();
  };
  $('crateb').onclick = () => {
    const r = PROG.openCrate(); if (!r.ok) return toast(UI.t('need.cash', { n: UI.fmt(100 - S.cash) }));
    UI.snd(r.win > 0 ? 'reward' : 'click'); UI.haptic(r.win > 0 ? [20, 30, 40] : 10); toast(r.win > 0 ? UI.t('crate.win', { n: UI.fmt(r.win) }) : UI.t('crate.empty')); refresh();
  };
  GAME.on('cash', () => { if (UI.isOpen('SHOP')) $('scash').textContent = '$' + UI.fmt(S.cash); });

  /* ---------- 3D preview ---------- */
  function initPreview() {
    if (Rr) return true; if (!window.THREE) return false;
    try { Rr = new THREE.WebGLRenderer({ canvas: pvc, antialias: true, alpha: true }); } catch (e) { Rr = null; return false; }
    Rr.outputEncoding = THREE.sRGBEncoding; Rr.toneMapping = THREE.ACESFilmicToneMapping; Rr.toneMappingExposure = 1.12; Rr.setClearColor(0, 0);
    scene = new THREE.Scene(); pcam = new THREE.PerspectiveCamera(30, 1, .1, 50);
    if (window.RENDER && RENDER.envMap) scene.environment = RENDER.envMap;
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x2a3320, .85));
    const kl = new THREE.DirectionalLight(0xfff0d8, 2.4); kl.position.set(3, 4.5, 2.5); scene.add(kl);
    const rim = new THREE.DirectionalLight(0x8fd11e, 2.0); rim.position.set(-3.5, 2, -3); scene.add(rim);
    const rim2 = new THREE.DirectionalLight(0x4cc3ff, .9); rim2.position.set(3, 1.5, -3.5); scene.add(rim2);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.98, 1.04, .07, 56), new THREE.MeshStandardMaterial({ color: 0x151a10, roughness: .35, metalness: .75 })); base.position.y = -.035; scene.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.99, .018, 8, 80).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8fd11e })); ring.position.y = .002; scene.add(ring);
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(143,209,30,.55)'); gr.addColorStop(.5, 'rgba(143,209,30,.14)'); gr.addColorStop(1, 'rgba(143,209,30,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    glow = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false })); glow.position.y = .006; scene.add(glow);
    pivot = new THREE.Group(); scene.add(pivot);
    pvc.addEventListener('pointerdown', e => { drag = { x: e.clientX }; try { pvc.setPointerCapture(e.pointerId); } catch (_) { } });
    pvc.addEventListener('pointermove', e => { if (drag) { rotY += (e.clientX - drag.x) * .013; drag.x = e.clientX; } });
    const up = () => drag = null; pvc.addEventListener('pointerup', up); pvc.addEventListener('pointercancel', up);
    return true;
  }
  function getModel(id) {
    if (models[id]) return models[id];
    let m = null; try { m = SCOOTERS.build(id); } catch (e) { console.warn('[garage] SCOOTERS.build failed', id, e); } if (!m) return null;
    m.position.set(0, 0, 0); m.rotation.set(0, Math.PI / 2, 0);
    const g = new THREE.Group(); g.add(m); m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(g), c = bb.getCenter(new THREE.Vector3()); m.position.x -= c.x; m.position.z -= c.z; m.position.y -= bb.min.y;
    const sz = bb.getSize(new THREE.Vector3()); g.scale.setScalar(1.5 / Math.max(sz.x, sz.y, sz.z)); return models[id] = g;
  }
  function showModel(s) { if (!initPreview()) return; const m = getModel(s.id); pivot.clear(); if (m) pivot.add(m); }
  function fit() {
    const r = pvc.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    Rr.setPixelRatio(dpr); Rr.setSize(r.width, r.height, false); pcam.aspect = r.width / Math.max(1, r.height); pcam.updateProjectionMatrix();
    const f = pcam.aspect < 1.1 ? 1.35 : 1; pcam.position.set(0, .95 * f, 4.3 * f); pcam.lookAt(0, .62, 0);
  }
  /* thumbnails: render every scooter once (one per frame), copy the canvas into a small data-URL */
  function queueThumbs() { thumbQ = PROG.catalog().map(s => s.id).filter(id => !thumbs[id]); }
  function doThumb() {
    const id = thumbQ.shift(); if (!id || !Rr) return; const m = getModel(id); if (!m) return;
    const keep = pivot.children.slice(), ry = pivot.rotation.y; pivot.clear(); pivot.add(m); pivot.rotation.y = .55; Rr.render(scene, pcam);
    const c = document.createElement('canvas'), w = pvc.width, h = pvc.height, ar = 2.1; c.width = 240; c.height = Math.round(240 / ar);
    const sh = Math.min(h, w / ar), sw = sh * ar; c.getContext('2d').drawImage(pvc, (w - sw) / 2, (h - sh) / 2 + h * .02, sw, sh, 0, 0, c.width, c.height);
    thumbs[id] = c.toDataURL('image/png'); pivot.clear(); keep.forEach(o => pivot.add(o)); pivot.rotation.y = ry;
    const idx = PROG.catalog().findIndex(s => s.id === id), im = list.children[idx] && list.children[idx].querySelector('img'); if (im) im.src = thumbs[id];
  }
  function loop() {
    raf = requestAnimationFrame(loop); if (!Rr) return; if (thumbQ.length) doThumb();
    if (!drag) rotY += .009; pivot.rotation.y = rotY; if (bumped > 0) { bumped = Math.max(0, bumped - .04); pivot.scale.setScalar(1 + Math.sin(bumped * 3.14) * .12); } else pivot.scale.setScalar(1);
    glow.material.opacity = .8 + Math.sin(performance.now() * .003) * .2; Rr.render(scene, pcam);
  }
  function open() {
    sel = S.eq; UI.open('SHOP'); refresh();
    if (initPreview()) { fit(); queueThumbs(); cancelAnimationFrame(raf); loop(); }
    GAME.emit('ui:shop', { open: true });
  }
  function close() { UI.close('SHOP'); cancelAnimationFrame(raf); GAME.emit('ui:shop', { open: false }); }
  $('sb').onclick = close; $('m_sh').onclick = open;
  addEventListener('resize', () => { if (Rr && UI.isOpen('SHOP')) fit(); });
  GAME.on('ui:lang', () => { if (UI.isOpen('SHOP')) refresh(); });
  GAME.on('equip', () => { if (UI.isOpen('SHOP')) refresh(); });
  window.openShop = open; window.closeShop = close;
})();
