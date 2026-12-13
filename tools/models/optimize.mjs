#!/usr/bin/env node
/* GLB optimiser for the E-Scooter Park models. Keeps every node name + hierarchy, the skin (joints, inverse binds,
   weights) and stays loadable by js/assets/gltf-lite.js (NO Draco / meshopt / KTX2 / quantization).
   usage: node tools/models/optimize.mjs <in.glb> <out.glb> [--profile rider|scooter|city|park]
   rider   : weld + index (exact merge incl. joints/weights), small face textures downscaled
   scooter : simplify the bolt meshes (Bolt.005/.002/Bolt) by name, 4000px PNG textures -> <=1024 (gauge 2048), weld
   city    : indices -> Uint16 where possible (positions/uv untouched: the loader builds normals from the topology)
   park    : opaque PNG textures -> JPEG q86 (alpha ones stay PNG), indices -> Uint16 */
import fs from 'node:fs';
import { io as makeIO, functions, core, sharp, meshopt } from './npm.mjs';

const [inp, outp] = process.argv.slice(2);
const profile = process.argv.includes('--profile') ? process.argv[process.argv.indexOf('--profile') + 1] : 'rider';
const io = await makeIO();
const doc = await io.read(inp);
const root = doc.getRoot();
const S = sharp();
const before = { bytes: fs.statSync(inp).size };

async function resizeTex(tex, maxSize, opts = {}) {
  const buf = Buffer.from(tex.getImage());
  const meta = await S(buf).metadata();
  const hasAlpha = meta.hasAlpha && (opts.keepAlpha !== false) && await alphaUsed(buf);
  const w = Math.min(meta.width, maxSize), h = Math.min(meta.height, maxSize);
  const scale = Math.min(1, maxSize / Math.max(meta.width, meta.height));
  const nw = Math.max(4, Math.round(meta.width * scale)), nh = Math.max(4, Math.round(meta.height * scale));
  const toJpeg = opts.jpeg && !hasAlpha;
  if (scale === 1 && !toJpeg && !opts.force) return false;
  let p = S(buf).resize(nw, nh, { fit: 'fill', kernel: 'lanczos3' });
  if (toJpeg) { p = p.removeAlpha().jpeg({ quality: opts.q || 86, mozjpeg: true }); tex.setMimeType('image/jpeg'); }
  else { if (!hasAlpha) p = p.removeAlpha(); p = p.png({ compressionLevel: 9, palette: false }); tex.setMimeType('image/png'); }
  tex.setImage(new Uint8Array(await p.toBuffer()));
  return true;
}
async function alphaUsed(buf) {
  const { data, info } = await S(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 3; i < data.length; i += 4 * 7) if (data[i] < 250) return true;
  return false;
}
function shrinkIndices() {
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) {
    const idx = p.getIndices(); if (!idx) continue;
    const arr = idx.getArray(); let max = 0; for (let i = 0; i < arr.length; i++) if (arr[i] > max) max = arr[i];
    if (arr instanceof Uint32Array && max < 65535) idx.setArray(new Uint16Array(arr));
  }
}

if (profile === 'rider') {
  await doc.transform(functions.weld({ tolerance: 0 }));
  for (const t of root.listTextures()) {
    const n = (t.getName() || t.getURI() || '');
    const small = /Eye_Occlusion|Tearline|Tongue|Eyelash|Nails|Teeth|Cornea|Eye_[RL]/.test(n);
    await resizeTex(t, small ? 256 : 768, { jpeg: true, q: 88, force: small });
  }
} else if (profile === 'scooter') {
  const { MeshoptSimplifier } = await meshopt();
  await MeshoptSimplifier.ready;
  const ratios = { 'Bolt.005': 0.06, 'Bolt.002': 0.12, 'Bolt': 0.3 };
  for (const mesh of root.listMeshes()) {
    const r = ratios[mesh.getName()]; if (!r) continue;
    await doc.transform(functions.weld({ tolerance: 0.0001 })); // weld first (once is fine; idempotent)
    break;
  }
  const targets = root.listMeshes().filter(m => ratios[m.getName()]);
  for (const mesh of targets) {
    for (const prim of mesh.listPrimitives()) {
      const ratio = ratios[mesh.getName()];
      const idx = prim.getIndices(); const pos = prim.getAttribute('POSITION');
      if (!idx) continue;
      const [simpIdx] = MeshoptSimplifier.simplify(new Uint32Array(idx.getArray()), pos.getArray(), 3, Math.floor(idx.getCount() * ratio / 3) * 3, 0.02);
      const acc = doc.createAccessor().setType('SCALAR').setArray(pos.getCount() < 65535 ? new Uint16Array(simpIdx) : new Uint32Array(simpIdx));
      prim.setIndices(acc);
      functions.compactPrimitive(prim); // drop the vertices no triangle uses any more
    }
  }
  await doc.transform(functions.prune({ keepLeaves: true, keepAttributes: false }));
  for (const t of root.listTextures()) {
    const n = t.getName();
    const hero = /^Gauge/.test(n);
    await resizeTex(t, hero ? 2048 : 1024, { jpeg: false });
  }
  shrinkIndices();
} else if (profile === 'city') {
  shrinkIndices();
} else if (profile === 'park') {
  for (const t of root.listTextures()) await resizeTex(t, 512, { jpeg: true, q: 86, force: true });
  shrinkIndices();
}
await io.write(outp, doc);
const out = await makeIO().then(i => i.read(outp));
const cnt = (d) => { let v = 0, t = 0; for (const m of d.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const c = p.getAttribute('POSITION').getCount(); const i = p.getIndices(); v += c; t += (i ? i.getCount() : c) / 3; } return [v, t]; };
const [bv, bt] = cnt(await io.read(inp)), [av, at] = cnt(out);
console.log(JSON.stringify({ profile, file: inp, bytesBefore: before.bytes, bytesAfter: fs.statSync(outp).size, vertsBefore: bv, vertsAfter: av, trisBefore: Math.round(bt), trisAfter: Math.round(at) }));
