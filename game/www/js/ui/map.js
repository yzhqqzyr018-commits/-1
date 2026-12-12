/* Minimap + full-screen world map with teleport.
   OWNER: W5 UI/UX Designer.  (Phase-0 split of v2.9 game.js) — uses ZONES (W2) and teleport (W1). */
const MAP_BOUNDS = { minX: -100, maxX: 220, minZ: -90, maxZ: 90 };
const CITY_MAP_X = 150;
function drawWorldMap(ctx, w, h, labels) {
  ctx.save(); ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#111a27'; ctx.fillRect(0, 0, w, h);
  const spanX = MAP_BOUNDS.maxX - MAP_BOUNDS.minX, spanZ = MAP_BOUNDS.maxZ - MAP_BOUNDS.minZ;
  const scale = Math.min(w / spanX, h / spanZ), ox = (w - spanX * scale) / 2, oy = (h - spanZ * scale) / 2;
  const X = x => ox + (x - MAP_BOUNDS.minX) * scale, Y = z => oy + (MAP_BOUNDS.maxZ - z) * scale;
  const rr = (x1, z1, x2, z2, r, fill, stroke) => {
    const l = X(x1), t = Y(z2), ww = (x2 - x1) * scale, hh = (z2 - z1) * scale;
    const rad = Math.max(1, r * scale); ctx.beginPath(); ctx.roundRect(l, t, ww, hh, rad); ctx.fillStyle = fill; ctx.fill(); if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.stroke(); }
  };
  ctx.strokeStyle = 'rgba(190,207,220,.07)'; ctx.lineWidth = 1;
  for (let x = -100; x <= 220; x += 20) { ctx.beginPath(); ctx.moveTo(X(x), Y(90)); ctx.lineTo(X(x), Y(-90)); ctx.stroke(); }
  for (let z = -80; z <= 80; z += 20) { ctx.beginPath(); ctx.moveTo(X(-100), Y(z)); ctx.lineTo(X(220), Y(z)); ctx.stroke(); }
  rr(-86, -78, 86, 78, 7, '#707b86', '#b7c0c8');
  rr(-78, -70, 78, 70, 4, '#9ca4aa', '#d2d8dd');
  const ramp = (x, z, ww, hh, rot = 0) => { ctx.save(); ctx.translate(X(x), Y(z)); ctx.rotate(rot); ctx.fillStyle = '#946f4e'; ctx.strokeStyle = '#d1b08b'; ctx.lineWidth = Math.max(1, scale); ctx.fillRect(-ww * scale / 2, -hh * scale / 2, ww * scale, hh * scale); ctx.strokeRect(-ww * scale / 2, -hh * scale / 2, ww * scale, hh * scale); ctx.restore(); };
  ramp(-47, 33, 18, 8, -.12); ramp(-10, 31, 22, 7, .08); ramp(30, 32, 18, 8, -.1); ramp(-43, -23, 18, 8, .12); ramp(4, -24, 23, 8, -.05); ramp(49, -21, 16, 7, .08);
  ctx.strokeStyle = '#4b535b'; ctx.lineWidth = Math.max(1.5, 2.1 * scale);
  for (const z of [-48, -9, 42]) { ctx.beginPath(); ctx.moveTo(X(-65), Y(z)); ctx.lineTo(X(65), Y(z)); ctx.stroke(); }
  ctx.strokeStyle = '#424a54'; ctx.lineWidth = 8 * scale; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(X(70), Y(-17)); ctx.lineTo(X(118), Y(-17)); ctx.stroke();
  ctx.strokeStyle = '#e8e4c9'; ctx.lineWidth = Math.max(1, 1.2 * scale); ctx.setLineDash([5 * scale, 5 * scale]); ctx.beginPath(); ctx.moveTo(X(72), Y(-17)); ctx.lineTo(X(116), Y(-17)); ctx.stroke(); ctx.setLineDash([]);
  if (window.cityMap) {
    const m = window.cityMap, k2 = m.ppm * scale; ctx.save(); ctx.imageSmoothingEnabled = false; ctx.translate(X(m.x0), Y(m.z0)); ctx.scale(k2, -k2); ctx.drawImage(m.canvas, 0, 0); ctx.restore();
    ctx.strokeStyle = '#19e6ff'; ctx.lineWidth = Math.max(1.5, 2.2 * scale); ctx.lineJoin = 'round'; ctx.beginPath(); window.CITY.route.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.closePath(); ctx.stroke();
    ctx.strokeStyle = '#799078'; ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.strokeRect(X(m.x0), Y(m.z0 + 157 * m.ppm), 183 * m.ppm * scale, 157 * m.ppm * scale);
  }
  if (labels) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 ${Math.max(12, 18 * scale)}px system-ui`; ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#07101b'; ctx.shadowBlur = 8;
    ctx.fillText('SKATEPARK', X(0), Y(60)); ctx.fillText('CITY', X(CITY_MAP_X), Y(36)); ctx.shadowBlur = 0;
  }
  const px = X(S.x), py = Y(S.z), size = Math.max(4, 7 * scale);
  ctx.save(); ctx.translate(px, py); ctx.rotate(-S.h); ctx.fillStyle = '#ff7a1a'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1, 1.5 * scale); ctx.beginPath(); ctx.moveTo(0, -size * 1.55); ctx.lineTo(size, size); ctx.lineTo(0, size * .45); ctx.lineTo(-size, size); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  ctx.restore();
}
const mc = $('M').getContext('2d');
function map() { drawWorldMap(mc, 320, 180, false); }
const mapOverlay = $('WM'), mapCanvas = $('WMCanvas');
function openWorldMap() { mapOverlay.style.display = 'flex'; for (const n in k) k[n] = 0; drawWorldMap(mapCanvas.getContext('2d'), mapCanvas.width, mapCanvas.height, true); }
function closeWorldMap() { mapOverlay.style.display = 'none'; }
$('tpPark').onclick = () => teleport('park'); $('tpCity').onclick = () => teleport('city');
$('M').addEventListener('click', openWorldMap); $('mapClose').addEventListener('click', closeWorldMap);
mapOverlay.addEventListener('click', e => { if (e.target === mapOverlay) closeWorldMap(); });
function resizeWorldMap() { mapCanvas.width = Math.max(320, innerWidth); mapCanvas.height = Math.max(220, innerHeight); if (mapOverlay.style.display === 'flex') drawWorldMap(mapCanvas.getContext('2d'), mapCanvas.width, mapCanvas.height, true); }
addEventListener('resize', resizeWorldMap); resizeWorldMap();
{ let mapTick = 0; GAME.hook('frame', () => { if ((mapTick = (mapTick + 1) % 5) === 0) map(); }, 75); }
