/* Scooter shop / garage screen with a live 3D preview.
   OWNER: W5 UI/UX Designer.  (v2.9 shop.js UI; catalog/economy now come from PROG, models from SCOOTERS) */
(function () {
  const SHOP = $('SHOP'), pvc = $('pvc'), list = $('sl'); let sel = S.eq, tt, Rr = null, scene, pcam, pivot, models = {}, raf = 0, rotY = .6, drag = null;
  function toast(m) { const t = $('stoast'); t.textContent = m; t.style.opacity = 1; clearTimeout(tt); tt = setTimeout(() => t.style.opacity = 0, 1800); }
  function buildList() {
    list.innerHTML = ''; PROG.catalog().forEach(s => {
      const d = document.createElement('div'); d.className = 'card' + (s.id === sel ? ' sel' : '');
      const owned = PROG.owned(s.id), eq = S.eq === s.id;
      d.innerHTML = `<img src="${s.img}" alt=""><div class=t><span>${s.name}</span><em>${owned ? '' : '$' + s.price}</em></div>${eq ? '<div class=tag>EQUIPPED</div>' : owned ? '<div class=tag>OWNED</div>' : ''}`;
      d.onclick = () => { sel = s.id; refresh(); }; list.appendChild(d);
    });
  }
  function refresh() {
    const s = PROG.catalogItem(sel), owned = PROG.owned(s.id), eq = S.eq === s.id; buildList();
    $('scash').textContent = '$' + S.cash; $('sn').textContent = s.name; $('sd').textContent = s.desc;
    $('bs').style.width = (45 + (s.bonus || 0) * 1.6) + '%'; $('ba').style.width = (40 + ((s.acc || 1) - 1) * 110) + '%';
    $('bst').textContent = s.bonus ? '+' + s.bonus + ' km/h' : 'standard'; $('bat').textContent = s.acc > 1 ? '+' + Math.round((s.acc - 1) * 100) + '%' : 'standard';
    const b = $('sbuy'); b.disabled = eq; b.textContent = eq ? 'EQUIPPED' : owned ? 'EQUIP' : 'BUY  $' + s.price;
    showModel(s);
  }
  $('sbuy').onclick = () => {
    const s = PROG.catalogItem(sel);
    if (!PROG.owned(s.id)) { const r = PROG.buy(s.id); toast(r.msg); if (!r.ok) return; } else toast(s.name + ' equipped');
    PROG.equip(s.id); refresh();
  };
  function initPreview() {
    if (Rr || !window.THREE) return true;
    try { Rr = new THREE.WebGLRenderer({ canvas: pvc, antialias: true, alpha: true }); } catch (e) { Rr = null; return false; }
    Rr.outputEncoding = THREE.sRGBEncoding; Rr.toneMapping = THREE.ACESFilmicToneMapping; Rr.toneMappingExposure = 1.15; Rr.setClearColor(0, 0);
    scene = new THREE.Scene(); pcam = new THREE.PerspectiveCamera(32, 1, .1, 50);
    scene.add(new THREE.HemisphereLight(0xdfeaff, 0x303820, 1.1));
    const kl = new THREE.DirectionalLight(0xfff0d8, 2.2); kl.position.set(3, 4, 2); scene.add(kl);
    const rim = new THREE.DirectionalLight(0x8fd11e, 1.6); rim.position.set(-3, 2, -3); scene.add(rim);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(.95, 1, .06, 48), new THREE.MeshStandardMaterial({ color: 0x14180c, roughness: .5, metalness: .6 })); base.position.y = -.03; scene.add(base);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.97, .015, 8, 64).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x8fd11e })); ring.position.y = .01; scene.add(ring);
    pivot = new THREE.Group(); scene.add(pivot);
    pvc.addEventListener('pointerdown', e => { drag = { x: e.clientX }; try { pvc.setPointerCapture(e.pointerId); } catch (_) { } });
    pvc.addEventListener('pointermove', e => { if (drag) { rotY += (e.clientX - drag.x) * .012; drag.x = e.clientX; } });
    const up = () => drag = null; pvc.addEventListener('pointerup', up); pvc.addEventListener('pointercancel', up);
    return true;
  }
  function showModel(s) {
    if (!initPreview()) return;
    if (!models[s.id]) {
      const m = SCOOTERS.build(s.id); if (!m) return;
      m.position.set(0, 0, 0); m.rotation.set(0, Math.PI / 2, 0);
      const g = new THREE.Group(); g.add(m); m.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(g); const c = bb.getCenter(new THREE.Vector3()); m.position.x -= c.x; m.position.z -= c.z; m.position.y -= bb.min.y;
      const sz = bb.getSize(new THREE.Vector3()), k2 = 1.45 / Math.max(sz.x, sz.y, sz.z); g.scale.setScalar(k2); models[s.id] = g;
    }
    pivot.clear(); pivot.add(models[s.id]);
  }
  function fit() {
    const r = pvc.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    Rr.setPixelRatio(dpr); Rr.setSize(r.width, r.height, false); pcam.aspect = r.width / Math.max(1, r.height); pcam.updateProjectionMatrix();
    pcam.position.set(0, .95, 4.1); pcam.lookAt(0, .66, 0);
  }
  function loop() { raf = requestAnimationFrame(loop); if (!Rr) return; if (!drag) rotY += .008; pivot.rotation.y = rotY; Rr.render(scene, pcam); }
  function open() { SHOP.style.display = 'block'; sel = S.eq; refresh(); if (Rr) { fit(); cancelAnimationFrame(raf); loop(); } else if (initPreview()) { fit(); loop(); } GAME.emit('ui:shop', { open: true }); }
  function close() { SHOP.style.display = 'none'; cancelAnimationFrame(raf); GAME.emit('ui:shop', { open: false }); }
  $('sb').onclick = close; $('m_sh').onclick = open; addEventListener('resize', () => { if (Rr && SHOP.style.display !== 'none') fit(); });
  window.openShop = open;
})();
