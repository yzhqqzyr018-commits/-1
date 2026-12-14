/* Minimap (player-centred, zoomed) + full-screen world map with teleport.
   OWNER: W5 UI/UX Designer.  Uses ZONES (W2), teleport (W1) and, when present, window.WORLD_MAP_DATA from W2:
     { roads: [{pts:[[x,z],..], w?, kind?} | [[x,z],..]], areas: [{id?, name?, nameHe?, x0,z0,x1,z1 | x,z,w,h (centre) | pts:[[x,z]..], color?}] }
   When roads are supplied they replace the hard-coded v2.9 park->city link road, so the map follows the real 3D world. */
const MAP_BOUNDS = { minX: -100, maxX: 220, minZ: -90, maxZ: 90 };
const CITY_MAP_X = 150;
function drawWorldMap(ctx, w, h, labels, view) {
  ctx.save(); ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#0e1620'; ctx.fillRect(0, 0, w, h);
  const spanX = MAP_BOUNDS.maxX - MAP_BOUNDS.minX, spanZ = MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ;
  let scale, ox, oy;
  if (view) { scale = view.scale; ox = w / 2 - (view.cx - MAP_BOUNDS.minX) * scale; oy = h / 2 - (MAP_BOUNDS.maxZ - view.cz) * scale; }
  else { scale = Math.min(w / spanX, h / spanZ); ox = (w - spanX * scale) / 2; oy = (h - spanZ * scale) / 2; }
  const X = x => ox + (x - MAP_BOUNDS.minX) * scale, Y = z => oy + (MAP_BOUNDS.maxZ - z) * scale;
  const rr = (x1, z1, x2, z2, r, fill, stroke) => {
    const l = X(x1), t = Y(z2), ww = (x2 - x1) * scale, hh = (z2 - z1) * scale;
    const rad = Math.max(1, r * scale); ctx.beginPath(); ctx.roundRect(l, t, ww, hh, rad); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.stroke(); }
  };
  ctx.strokeStyle = 'rgba(190,207,220,.07)'; ctx.lineWidth = 1;
  for (let x = -100; x <= 220; x += 20) { ctx.beginPath(); ctx.moveTo(X(x), Y(90)); ctx.lineTo(X(x), Y(-90)); ctx.stroke(); }
  for (let z = -80; z <= 80; z += 20) { ctx.beginPath(); ctx.moveTo(X(-100), Y(z)); ctx.lineTo(X(220), Y(z)); ctx.stroke(); }
  const WD = window.WORLD_MAP_DATA;
  if (WD && WD.areas && WD.areas.length) {
    for (const a of WD.areas) {
      ctx.beginPath();
      if (a.pts) a.pts.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))), ctx.closePath();
      else { const x0 = a.x0 !== undefined ? a.x0 : a.minX !== undefined ? a.minX : a.x - a.w / 2, x1 = a.x1 !== undefined ? a.x1 : a.maxX !== undefined ? a.maxX : a.x + a.w / 2, z0 = a.z0 !== undefined ? a.z0 : a.minZ !== undefined ? a.minZ : a.z - a.h / 2, z1 = a.z1 !== undefined ? a.z1 : a.maxZ !== undefined ? a.maxZ : a.z + a.h / 2; ctx.roundRect(X(x0), Y(z1), (x1 - x0) * scale, (z1 - z0) * scale, Math.max(1, 3 * scale)); }
      ctx.fillStyle = a.color || 'rgba(120,140,120,.28)'; ctx.fill(); ctx.strokeStyle = 'rgba(210,220,230,.35)'; ctx.lineWidth = Math.max(1, scale); ctx.stroke();
    }
  } else {
    rr(-86, -78, 86, 78, 7, '#5d6873', '#aab4bd'); rr(-78, -70, 78, 70, 4, '#8a949b', '#c9d0d6');
    const ramp = (x, z, ww, hh, rot = 0) => { ctx.save(); ctx.translate(X(x), Y(z)); ctx.rotate(rot); ctx.fillStyle = '#b07a4e'; ctx.strokeStyle = '#e1c29b'; ctx.lineWidth = Math.max(1, scale); ctx.fillRect(-ww * scale / 2, -hh * scale / 2, ww * scale, hh * scale); ctx.strokeRect(-ww * scale / 2, -hh * scale / 2, ww * scale, hh * scale); ctx.restore(); };
    ramp(-47, 33, 18, 8, -.12); ramp(-10, 31, 22, 7, .08); ramp(30, 32, 18, 8, -.1); ramp(-43, -23, 18, 8, .12); ramp(4, -24, 23, 8, -.05); ramp(49, -21, 16, 7, .08);
    ctx.strokeStyle = '#3f474f'; ctx.lineWidth = Math.max(1.5, 2.1 * scale);
    for (const z of [-48, -9, 42]) { ctx.beginPath(); ctx.moveTo(X(-65), Y(z)); ctx.lineTo(X(65), Y(z)); ctx.stroke(); }
  }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (WD && WD.roads && WD.roads.length) {
    for (const r of WD.roads) {
      const pts = r.pts || r; if (!pts || pts.length < 2) continue; const rw = (r.w || r.width || 7) * scale;
      ctx.strokeStyle = '#2f3740'; ctx.lineWidth = Math.max(2, rw); ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.stroke();
      ctx.strokeStyle = '#e8e4c9'; ctx.lineWidth = Math.max(1, rw * .12); ctx.setLineDash([5 * scale, 5 * scale]); ctx.stroke(); ctx.setLineDash([]);
    }
  } else {
    ctx.strokeStyle = '#2f3740'; ctx.lineWidth = Math.max(2, 8 * scale); ctx.beginPath(); ctx.moveTo(X(70), Y(-17)); ctx.lineTo(X(118), Y(-17)); ctx.stroke();
    ctx.strokeStyle = '#e8e4c9'; ctx.lineWidth = Math.max(1, 1.2 * scale); ctx.setLineDash([5 * scale, 5 * scale]); ctx.beginPath(); ctx.moveTo(X(72), Y(-17)); ctx.lineTo(X(116), Y(-17)); ctx.stroke(); ctx.setLineDash([]);
  }
  if (window.cityMap) {
    const m = window.cityMap, k2 = m.ppm * scale; ctx.save(); ctx.imageSmoothingEnabled = false; ctx.translate(X(m.x0), Y(m.z0)); ctx.scale(k2, -k2); ctx.drawImage(m.canvas, 0, 0); ctx.restore();
    if (window.CITY && CITY.route) { ctx.strokeStyle = '#19e6ff'; ctx.lineWidth = Math.max(1.5, 2.2 * scale); ctx.beginPath(); CITY.route.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.closePath(); ctx.stroke(); }
  }
  if (labels) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `900 ${Math.max(13, 17 * scale)}px Rubik,system-ui`; ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#07101b'; ctx.shadowBlur = 8;
    ctx.fillText(UI.t('map.park'), X(0), Y(62)); ctx.fillText(UI.t('map.city'), X(CITY_MAP_X), Y(36)); ctx.shadowBlur = 0;
  }
  const px = X(S.x), py = Y(S.z), size = Math.max(4, (view ? 3.2 : 7) * (view ? 1.9 : scale));
  if (labels) { const ph = (GAME.time * 1.5) % 1; ctx.strokeStyle = 'rgba(255,122,26,' + (0.7 * (1 - ph)) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(px, py, size * (1.2 + ph * 2), 0, 7); ctx.stroke(); }
  ctx.save(); ctx.translate(px, py); ctx.rotate(-S.h); ctx.fillStyle = '#ff7a1a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, 1.5 * (view ? 1 : scale)); ctx.beginPath(); ctx.moveTo(0, -size * 1.55); ctx.lineTo(size, size); ctx.lineTo(0, size * .45); ctx.lineTo(-size, size); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
}
(function () {
  const mc = $('M').getContext('2d'), mv = { scale: 1.5, cx: 0, cz: 0 };
  function map() { mv.cx = S.x; mv.cz = S.z; drawWorldMap(mc, 320, 180, false, mv); }
  const mapOverlay = $('WM'), mapCanvas = $('WMCanvas');
  const redraw = () => drawWorldMap(mapCanvas.getContext('2d'), mapCanvas.width, mapCanvas.height, true);
  window.openWorldMap = function () { for (const n in k) k[n] = 0; UI.open('WM', 'flex'); resizeWorldMap(); };
  window.closeWorldMap = function () { UI.close('WM'); };
  function go(where) { teleport(where); closeWorldMap(); if (GAME.state === 'pause') UI.resume(); pop(UI.t(where === 'city' ? 'map.tp.city' : where === 'summit' ? 'map.tp.summit' : 'map.tp.park')); }
  $('tpPark').onclick = () => go('park'); $('tpCity').onclick = () => go('city');
  const ts = $('tpSummit'); if (ts) ts.onclick = () => go('summit');
  $('M').addEventListener('click', openWorldMap); $('mapClose').addEventListener('click', closeWorldMap);
  mapOverlay.addEventListener('click', e => { if (e.target === mapOverlay) closeWorldMap(); });
  function resizeWorldMap() {
    const r = mapCanvas.getBoundingClientRect(), d = Math.min(2, window.devicePixelRatio || 1);
    mapCanvas.width = Math.max(320, Math.round(r.width * d)); mapCanvas.height = Math.max(180, Math.round(r.height * d));
    if (UI.isOpen('WM')) redraw();
  }
  addEventListener('resize', resizeWorldMap);
  { let mapTick = 0, big = 0; GAME.hook('frame', () => { if ((mapTick = (mapTick + 1) % 4) === 0) { if (GAME.state === 'play' || GAME.state === 'pause') map(); if (UI.isOpen('WM') && (big = (big + 1) % 3) === 0) redraw(); } }, 75); }
})();
