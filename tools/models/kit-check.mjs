#!/usr/bin/env node
/* W10 kit check (headless, no browser): builds every ramp/event type with THREE r128, compares PROPS.physics heightAt with a
   THREE.Raycaster hit on the built mesh (>=200 points per ride type), prints tris/draws per LOD.
   usage: node tools/models/kit-check.mjs [type ...]   (exit 1 if a ride type exceeds 0.02 m) */
import { createRequire } from 'node:module';
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire('/tmp/claude-0/s/756969670203/scratchpad/npm/');
const THREE = require('three');
const here = path.dirname(fileURLToPath(import.meta.url)), WWW = path.resolve(here, '..', '..', 'game', 'www');
const noop = new Proxy(function () {}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : (k === 'createRadialGradient' || k === 'createLinearGradient') ? () => ({ addColorStop() {} }) : noop, apply: () => noop, set: () => true });
globalThis.window = globalThis; globalThis.THREE = THREE;
globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => noop, style: {} }) };
for (const f of ['js/assets/props-lib.js', 'js/props/street.js', 'js/props/skate.js', 'js/props/nature.js', 'js/props/vehicles.js', 'js/props/park-kit.js']) (0, eval)(fs.readFileSync(path.join(WWW, f), 'utf8'));
const P = globalThis.PROPS;
export const RIDE = {
  qp_wood: [{}, { modules: 3 }, { h: 4, R: 3.2, w: 3 }], halfpipe: [{}], rollin_tower: [{}, { h: 5, roll: 8 }], spine: [{}], kicker_wood: [{}], bank: [{}], ledge_red: [{}], hubba: [{}], manual_pad: [{}],
  kicker: [{}], quarter_pipe: [{}], funbox: [{}], box_grind: [{}]
};
const FACE = /ramp_wood|concrete_plaza|:ply|:skcon/;
const SKIP_KIND = new Set(['stairs']);
const rc = new THREE.Raycaster(), dn = new THREE.Vector3(0, -1, 0);
let worst = 0, bad = 0;
const only = process.argv.slice(2);
for (const type of Object.keys(RIDE)) {
  if (only.length && !only.includes(type)) continue;
  for (const opts of RIDE[type]) {
    const x0 = 12.5, z0 = -7.25, rot = .7, gy = 1.5, sc = 1;
    const g = P.make(type, Object.assign({ lod: 0 }, opts)); g.position.set(x0, gy, z0); g.rotation.y = rot; g.scale.setScalar(sc); g.updateMatrixWorld(true);
    const meshes = []; g.traverse(o => { if (o.isMesh && FACE.test(o.name)) meshes.push(o); });
    const ph = P.physics(type, x0, z0, rot, gy, sc, opts);
    for (const s of ph.surfaces) {
      if (SKIP_KIND.has(s.kind)) continue;
      let n = 0, err = 0, miss = 0, at = null; const seed = (i) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; n < 240 && i < 40000; i++) {
        const x = s.x + (seed(i * 2 + 1) - .5) * 2 * s.r, z = s.z + (seed(i * 2 + 2) - .5) * 2 * s.r, y = s.heightAt(x, z);
        if (y === null || y === undefined) continue;
        n++; rc.set(new THREE.Vector3(x, y + 20, z), dn); const hit = rc.intersectObjects(meshes, false)[0];
        if (!hit) { miss++; continue; }
        const e = Math.abs(hit.point.y - y); if (e > err) { err = e; at = [x, z, y, hit.point.y]; }
      }
      worst = Math.max(worst, err); const ok = err <= .02 && miss === 0 && n >= 200; if (!ok) bad++;
      console.log((ok ? 'ok  ' : 'FAIL') + ` ${type}${JSON.stringify(opts)} ${s.id.split(':').slice(1).join(':')} kind=${s.kind} pts=${n} miss=${miss} maxErr=${(err * 1000).toFixed(1)}mm` + (ok ? '' : ' at ' + JSON.stringify(at)));
    }
  }
}
if (!only.length) {
  console.log('--- all kit types: tris/draws per LOD ---');
  for (const t of ['qp_wood', 'halfpipe', 'rollin_tower', 'spine', 'kicker_wood', 'bank', 'ledge_red', 'hubba', 'manual_pad', 'stairs_set', 'rail_flat_red', 'rail_kinked_red', 'truss_arch', 'scaffold_tower', 'led_screen', 'banner_pole', 'event_tent', 'grandstand', 'balloon', 'pine_hi']) {
    const s = P.stats(t, {}); console.log(t.padEnd(16), 'tris', JSON.stringify(s.tris), 'draws', JSON.stringify(s.draws));
  }
}
console.log(`worst error ${(worst * 1000).toFixed(1)} mm, failures ${bad}`);
process.exit(bad ? 1 : 0);
