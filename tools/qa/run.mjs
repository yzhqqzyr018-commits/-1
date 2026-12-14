#!/usr/bin/env node
/*
 * E-Scooter Park QA harness.
 * Serves game/www over HTTP, opens it in headless Chromium (software WebGL), runs a scripted
 * scenario and writes screenshots + report.json (console errors, page errors, renderer stats).
 *
 * usage:
 *   node tools/qa/run.mjs --scenario tools/qa/scenarios/smoke.json --out /tmp/qa/smoke
 *   node tools/qa/run.mjs --scenario smoke --out DIR [--dpr 2] [--w 915 --h 412] [--root game/www]
 *   node tools/qa/run.mjs --scenario smoke --root build/stage/www --file   (APK emulation: file://, bundled models)
 *
 * Scenario = JSON array of steps (executed in order):
 *   {"wait": 1500}                         sleep ms
 *   {"waitFor": "window.cityReady&&window.parkReady", "timeout": 120000}
 *   {"click": "#go"}                       DOM click (selector)
 *   {"tap": "#go"}                         pointerdown+pointerup on element (touch buttons)
 *   {"hold": {"t":1,"r":1}, "ms": 2000}    hold game keys (sets k.* through keyboard events)
 *   {"hold": {"t":1}, "until": "S.v > 5", "ms": 30000}   hold until the condition is true (max ms) — use this
 *                                          instead of fixed times: the game runs slower than wall time under load
 *   {"press": "Space", "ms": 120}          press a keyboard key
 *   {"eval": "teleport('city')"}           run JS in page (return value is logged)
 *   {"assert": "S.cash > 0", "msg": "..."} run JS; falsy -> recorded as a step error (report.asserts)
 *   {"shot": "name"}                       screenshot -> OUT/name.png
 *   {"stats": "label"}                     record renderer.info + perf numbers under label
 *
 * Keys for "hold": t throttle, b brake, l left, r right, j jump, w wheelie/boost, nh no-hands, oh one-hand, x TRICK
 * Only ESP_QA_SLOTS (default 2) harness runs execute at once on this machine; extra runs wait for a slot.
 * Options: --no-lock (skip the slot queue), --timeout MS (whole run, default 600000),
 *          --jpeg 82 (save screenshots as JPEG quality 82 — use this for shots you copy into docs/)
 */
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return a;
}, []));
const ROOT = path.resolve(REPO, args.root || 'game/www');
let scenarioPath = args.scenario || 'smoke';
if (!scenarioPath.endsWith('.json')) scenarioPath = path.join(__dirname, 'scenarios', scenarioPath + '.json');
const steps = JSON.parse(fs.readFileSync(scenarioPath, 'utf8'));
const OUT = path.resolve(args.out || path.join('/tmp', 'esp-qa', path.basename(scenarioPath, '.json')));
fs.mkdirSync(OUT, { recursive: true });
const W = +(args.w || 915), H = +(args.h || 412), DPR = +(args.dpr || 1);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.glb': 'model/gltf-binary', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.bin': 'application/octet-stream' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const p = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(p).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(p).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const KEYMAP = { t: 'ArrowUp', b: 'ArrowDown', l: 'ArrowLeft', r: 'ArrowRight', j: ' ', w: 'q', nh: 'e', oh: 'r', x: 'f' };
const report = { scenario: scenarioPath, viewport: [W, H, DPR], console: [], errors: [], stats: {}, evals: [], asserts: [], shots: [], timeline: [] };
const t0 = Date.now();
/* ---- machine-wide QA slots: the studio's workers share one machine (4 CPUs), so at most
   ESP_QA_SLOTS (default 2) browsers run at once; others wait here. --no-lock skips this. ---- */
const LOCK_DIR = process.env.ESP_QA_LOCKDIR || path.join(os.tmpdir(), 'esp-qa-locks');
const SLOTS = +(process.env.ESP_QA_SLOTS || 2);
async function acquireSlot() {
  fs.mkdirSync(LOCK_DIR, { recursive: true });
  const started = Date.now(); let warned = false;
  for (;;) {
    for (let i = 0; i < SLOTS; i++) {
      const d = path.join(LOCK_DIR, 'slot' + i);
      try { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'pid'), String(process.pid)); return d; }
      catch (e) {
        try {
          const pid = +fs.readFileSync(path.join(d, 'pid'), 'utf8');
          let alive = true; try { process.kill(pid, 0); } catch (_) { alive = false; }
          if (!alive || Date.now() - fs.statSync(d).mtimeMs > 15 * 60e3) fs.rmSync(d, { recursive: true, force: true });
        } catch (_) {
          try { if (Date.now() - fs.statSync(d).mtimeMs > 60e3) fs.rmSync(d, { recursive: true, force: true }); } catch (__) { }
        }
      }
    }
    if (!warned && Date.now() - started > 5000) { console.log('[qa] waiting for a free QA slot (' + SLOTS + ' max) ...'); warned = true; }
    await new Promise(r => setTimeout(r, 1500));
  }
}
const slot = args['no-lock'] ? null : await acquireSlot();
const releaseSlot = () => { if (slot) try { fs.rmSync(slot, { recursive: true, force: true }); } catch (e) { } };
process.on('exit', releaseSlot);
process.on('SIGINT', () => process.exit(130));
process.on('SIGTERM', () => process.exit(143));
setTimeout(() => { console.error('[qa] global timeout (' + (args.timeout || 600000) + ' ms) - aborting'); process.exit(3); }, +(args.timeout || 600000)).unref();

const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl',
    '--autoplay-policy=no-user-gesture-required', '--disable-renderer-backgrounding']
});
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, hasTouch: true });
const page = await ctx.newPage();
page.on('console', m => {
  const t = m.text();
  if (/Failed to load resource: the server responded with a status of 404/.test(t)) return; // reported via 'response' below
  if (/GPU stall due to ReadPixels/.test(t)) return; // headless screenshot artefact
  if (['error', 'warning'].includes(m.type()) || args.verbose) report.console.push(`[${m.type()}] ${t}`.slice(0, 600));
});
page.on('response', r => { if (r.status() >= 400 && !/-data\.js$|asset-data\.js$/.test(r.url())) report.console.push('[http ' + r.status() + '] ' + r.url().replace(/^http:\/\/127\.0\.0\.1:\d+/, '')); });
page.on('pageerror', e => report.errors.push(String(e && e.stack || e).slice(0, 1200)));
page.on('requestfailed', r => { const u = r.url(); if (!/-data\.js$|asset-data\.js$/.test(u)) report.console.push('[requestfailed] ' + u.replace(/^http:\/\/127\.0\.0\.1:\d+/, '')); });
/* --file : open the staged APK build (build/stage/www) through file:// like the Android WebView does */
const url = args.file ? 'file://' + path.join(ROOT, 'index.html') : `http://127.0.0.1:${port}/index.html`;
await page.goto(url, { waitUntil: 'load', timeout: 180000 });
report.timeline.push(['loaded', Date.now() - t0]);

const statsJS = `(()=>{const r=window.QA_RENDERER||(typeof rn!=='undefined'?rn:null);const i=r&&r.info;
  const g=window.GAME||{};return {calls:i&&i.render.calls,triangles:i&&i.render.triangles,geometries:i&&i.memory.geometries,textures:i&&i.memory.textures,
  programs:i&&i.programs&&i.programs.length,pixelRatio:r&&r.getPixelRatio(),fps:window.QA_FPS||null,
  heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1e6):null,
  player:(typeof S!=='undefined')?{x:+S.x.toFixed(2),y:+S.y.toFixed(2),z:+S.z.toFixed(2),v:+(S.v*3.6).toFixed(1),air:S.air,cash:S.cash}:null}})()`;

for (const st of steps) {
  const label = JSON.stringify(st).slice(0, 120);
  try {
    if (st.wait) await page.waitForTimeout(st.wait);
    if (st.waitFor) await page.waitForFunction(st.waitFor, null, { timeout: st.timeout || 120000, polling: 250 });
    if (st.click) {
      /* W5's splash (#SP) covers the menu until loading has eased to 100 %; at headless frame rates that can take 20 s+ */
      try { await page.waitForFunction(() => { const e = document.getElementById('SP'); return !e || getComputedStyle(e).display === 'none'; }, null, { timeout: 90000 }); } catch (e) { }
      await page.click(st.click, { timeout: st.timeout || 15000, force: !!st.force });
    }
    if (st.tap) await page.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error('no ' + sel);
      const o = { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true };
      e.dispatchEvent(new PointerEvent('pointerdown', o)); e.dispatchEvent(new PointerEvent('pointerup', o)); e.click && e.click(); }, st.tap);
    if (st.hold) {
      const keys = Object.keys(st.hold).filter(k => st.hold[k]).map(k => KEYMAP[k] || k);
      for (const k of keys) await page.keyboard.down(k);
      if (st.until) { /* hold until a JS condition is true (software GL runs the game slower than wall time), at most ms */
        const t0 = Date.now(); while (Date.now() - t0 < (st.ms || 30000)) { if (await page.evaluate(st.until)) break; await page.waitForTimeout(100); }
      } else await page.waitForTimeout(st.ms || 1000);
      for (const k of keys) await page.keyboard.up(k);
    }
    if (st.press) await page.keyboard.press(st.press, { delay: st.ms || 80 });
    if (st.eval) { const v = await page.evaluate(st.eval); report.evals.push([st.eval.slice(0, 160), v === undefined ? null : v]); }
    if (st.assert) {
      const v = await page.evaluate(st.assert);
      report.asserts.push([st.msg || st.assert.slice(0, 120), !!v]);
      if (!v) throw new Error('ASSERT FAILED: ' + (st.msg || st.assert.slice(0, 160)));
    }
    if (st.shot) {
      const q = +(st.jpeg || args.jpeg || 0), f = path.join(OUT, st.shot + (q ? '.jpg' : '.png'));
      await page.screenshot(q ? { path: f, type: 'jpeg', quality: q } : { path: f }); report.shots.push(f);
    }
    if (st.stats) report.stats[st.stats] = await page.evaluate(statsJS);
    report.timeline.push([label, Date.now() - t0]);
  } catch (e) {
    report.errors.push('STEP FAILED ' + label + ': ' + String(e.message || e).split('\n')[0]);
    if (st.required) break;
  }
}
report.final = await page.evaluate(statsJS).catch(e => String(e));
report.ms = Date.now() - t0;
fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 2));
await browser.close();
server.close();
const errs = report.errors.length, cerr = report.console.filter(c => c.startsWith('[error]') || c.startsWith('[requestfailed]')).length;
const failedAsserts = report.asserts.filter(a => !a[1]).length;
console.log(`QA ${path.basename(scenarioPath)}: ${report.shots.length} shots, ${report.asserts.length - failedAsserts}/${report.asserts.length} asserts ok, ${errs} page/step errors, ${cerr} console errors, ${report.ms} ms -> ${OUT}`);
if (errs) console.log(report.errors.join('\n'));
