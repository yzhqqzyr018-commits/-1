/* Rendering core — renderer, scene, camera, sky, lights, shadows.
   OWNER: W4 Graphics & Rendering Developer.  (Phase-0 split of v2.9 world.js + polish.js sky/light)
   Contract (docs/STUDIO_PLAN.md): globals rn, sc, cam, sun, hemi, SO + window.RENDER API. */
const rn = new T.WebGLRenderer({ antialias: true });
rn.setPixelRatio(Math.min(devicePixelRatio, 1.5)); rn.outputEncoding = T.sRGBEncoding;
rn.toneMapping = T.ACESFilmicToneMapping; rn.toneMappingExposure = 1.05;
rn.shadowMap.enabled = true; rn.shadowMap.type = T.PCFSoftShadowMap;
document.body.prepend(rn.domElement); rn.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%';
const sc = new T.Scene, cam = new T.PerspectiveCamera(62, 1, .1, 700);
{
  const cv = document.createElement('canvas'); cv.width = 2; cv.height = 256;
  const cx = cv.getContext('2d'), gr = cx.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#2f6fc4'); gr.addColorStop(.45, '#7fb4e6'); gr.addColorStop(.8, '#cfe3f2'); gr.addColorStop(1, '#f4ead6');
  cx.fillStyle = gr; cx.fillRect(0, 0, 2, 256);
  sc.background = new T.CanvasTexture(cv); sc.background.encoding = T.sRGBEncoding;
}
sc.fog = new T.Fog(0xcfe0ee, 150, 520);
const hemi = new T.HemisphereLight(0xcfe3ff, 0x5c6a3c, 1.15); sc.add(hemi);
const sun = new T.DirectionalLight(0xffe9c8, 2.1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
{ const sh = sun.shadow.camera; sh.left = sh.bottom = -28; sh.right = sh.top = 28; sh.far = 140; }
sun.shadow.bias = -.0006; sc.add(sun, sun.target);
/* sun offset from the player (the shadow camera follows the rider) */
const SO = [44, 46, 26];

/* ---------- sky dome, warmer light (v2.9 polish) ---------- */
let skyDome = null;
try {
  const W = 1024, Hh = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, Hh);
  g.addColorStop(0, '#2a62b8'); g.addColorStop(.26, '#4a8fd8'); g.addColorStop(.44, '#9cc8ee'); g.addColorStop(.5, '#cfe0ee'); g.addColorStop(.58, '#e8e2d0'); g.addColorStop(1, '#cfe0ee');
  x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  const d = new T.Vector3(SO[0], SO[1], SO[2]).normalize(), th = Math.acos(d.y), ph = ((Math.atan2(d.z, -d.x) / (2 * Math.PI)) % 1 + 1) % 1, sx = ph * W, sy = th / Math.PI * Hh;
  const r = lcg(20261104);
  for (let i = 0; i < 24; i++) {
    const cx = r() * W, cy = Hh * (.2 + r() * .24), s = 34 + r() * 52;
    if (Math.hypot(cx - sx, (cy - sy) * 1.6) < 150) continue;
    for (let j = 0; j < 6; j++) {
      const px = cx + (r() - .5) * s * 1.8, py = cy + (r() - .5) * s * .25, rr = s * (.35 + r() * .5), rg = x.createRadialGradient(px, py, 0, px, py, rr);
      rg.addColorStop(0, 'rgba(255,255,255,.42)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = rg; x.beginPath(); x.ellipse(px, py, rr * 1.6, rr * .5, 0, 0, 6.2832); x.fill();
    }
  }
  const glow = x.createRadialGradient(sx, sy, 0, sx, sy, 170); glow.addColorStop(0, 'rgba(255,250,225,1)'); glow.addColorStop(.1, 'rgba(255,238,190,.85)'); glow.addColorStop(.35, 'rgba(255,226,170,.28)'); glow.addColorStop(1, 'rgba(255,220,160,0)');
  x.fillStyle = glow; x.fillRect(0, 0, W, Hh);
  const tex = new T.CanvasTexture(cv); tex.encoding = T.sRGBEncoding;
  skyDome = new T.Mesh(new T.SphereGeometry(600, 32, 16), new T.MeshBasicMaterial({ map: tex, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  skyDome.renderOrder = -100; skyDome.frustumCulled = false; sc.add(skyDome);
  sc.fog.near = 130; sc.fog.far = 480;
} catch (e) { console.warn('sky', e); }
hemi.intensity = 1.05; hemi.groundColor.setHex(0x6b6a5a);
sun.color.setHex(0xffe8c4); sun.intensity = 2.3; sun.shadow.mapSize.set(2048, 2048);
{ const c = sun.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.updateProjectionMatrix(); }
rn.toneMappingExposure = 1.1;

/* art direction values come from GAME.look (W9 sets them with GAME.setLook) */
function applyLook(L) {
  rn.toneMappingExposure = L.exposure;
  sun.color.setHex(L.sunColor); sun.intensity = L.sunIntensity;
  hemi.color.setHex(L.hemiSky); hemi.groundColor.setHex(L.hemiGround); hemi.intensity = L.hemiIntensity;
  sc.fog.color.setHex(L.fogColor); sc.fog.near = L.fogNear; sc.fog.far = L.fogFar;
}
applyLook(GAME.look); GAME.on('look', applyLook);

window.QA_RENDERER = rn;
window.RENDER = {
  renderer: rn, scene: sc, camera: cam, sun, hemi, sky: skyDome,
  quality: 'high',
  /* W4: implement real quality tiers (pixel ratio, shadows, post-fx, draw distance) */
  setQuality(q) { this.quality = q; GAME.emit('quality', { quality: q }); },
  render() { rn.render(sc, cam); }
};
/* shadow camera + sky follow the player/camera */
GAME.hook('frame', () => {
  if (typeof S !== 'undefined') { sun.position.set(S.x + SO[0], S.y + SO[1], S.z + SO[2]); sun.target.position.set(S.x, S.y, S.z); }
  if (skyDome) skyDome.position.copy(cam.position);
}, 90);
