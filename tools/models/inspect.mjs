#!/usr/bin/env node
/* Inspect GLB files: size, nodes, meshes (verts/tris per primitive), materials, textures, skins.
   usage: node tools/models/inspect.mjs game/www/models/rider.glb [--json out.json] [--meshes] */
import fs from 'node:fs';
import path from 'node:path';
import { io as makeIO, sharp } from './npm.mjs';

const args = process.argv.slice(2);
const files = args.filter(a => a.endsWith('.glb'));
const jsonOut = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const showMeshes = args.includes('--meshes');
const io = await makeIO();
const out = {};
for (const f of files) {
  const doc = await io.read(f);
  const root = doc.getRoot();
  const info = { file: path.basename(f), bytes: fs.statSync(f).size, nodes: root.listNodes().length, meshes: [], materials: [], textures: [], skins: [], animations: root.listAnimations().length, extensionsUsed: root.listExtensionsUsed().map(e => e.extensionName) };
  let tv = 0, tt = 0, tp = 0;
  for (const mesh of root.listMeshes()) {
    let v = 0, t = 0; const prims = [];
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION'); const idx = p.getIndices();
      const vc = pos ? pos.getCount() : 0; const tc = (idx ? idx.getCount() : vc) / 3;
      v += vc; t += tc; tp++;
      prims.push({ mat: p.getMaterial() && p.getMaterial().getName(), v: vc, t: tc, attrs: p.listSemantics().join(','), indexType: idx ? idx.getComponentType() : null, mode: p.getMode() });
    }
    tv += v; tt += t;
    const nodes = root.listNodes().filter(n => n.getMesh() === mesh).map(n => n.getName());
    info.meshes.push({ name: mesh.getName(), nodes, v, t, prims });
  }
  info.vertices = tv; info.triangles = tt; info.primitives = tp;
  for (const m of root.listMaterials()) {
    const tex = (t) => t ? t.getName() || t.getURI() || '(tex)' : null;
    info.materials.push({ name: m.getName(), base: m.getBaseColorFactor().map(x => +x.toFixed(3)), alpha: m.getAlphaMode(), cutoff: m.getAlphaCutoff(), double: m.getDoubleSided(),
      metal: m.getMetallicFactor(), rough: m.getRoughnessFactor(), emissive: m.getEmissiveFactor().map(x => +x.toFixed(3)),
      baseTex: tex(m.getBaseColorTexture()), mrTex: tex(m.getMetallicRoughnessTexture()), normalTex: tex(m.getNormalTexture()), emTex: tex(m.getEmissiveTexture()), occTex: tex(m.getOcclusionTexture()),
      ext: m.listExtensions().map(e => e.extensionName) });
  }
  const S = sharp();
  for (const t of root.listTextures()) {
    const img = t.getImage(); let meta = {};
    try { meta = await S(Buffer.from(img)).metadata(); } catch (e) { }
    const users = t.listParents().filter(p => p.propertyType === 'Material').map(p => p.getName());
    info.textures.push({ name: t.getName(), mime: t.getMimeType(), bytes: img ? img.byteLength : 0, w: meta.width, h: meta.height, alpha: meta.hasAlpha, channels: meta.channels, users });
  }
  for (const s of root.listSkins()) {
    info.skins.push({ name: s.getName(), joints: s.listJoints().map(j => j.getName()), ibm: !!s.getInverseBindMatrices(), skeleton: s.getSkeleton() && s.getSkeleton().getName() });
  }
  out[info.file] = info;
  console.log(`\n=== ${info.file}  ${(info.bytes / 1e6).toFixed(2)} MB  nodes=${info.nodes} meshes=${info.meshes.length} prims=${tp} verts=${tv} tris=${tt} materials=${info.materials.length} textures=${info.textures.length} skins=${info.skins.length} anims=${info.animations} ext=[${info.extensionsUsed}]`);
  const texBytes = info.textures.reduce((a, t) => a + t.bytes, 0);
  console.log(`  texture bytes ${(texBytes / 1e6).toFixed(2)} MB`);
  for (const t of info.textures) console.log(`  TEX ${t.name || '-'} ${t.mime} ${t.w}x${t.h} ${(t.bytes / 1024).toFixed(0)}KB alpha=${t.alpha} ch=${t.channels} users=${t.users.join('|')}`);
  for (const m of info.materials) console.log(`  MAT ${m.name} base=${m.base} a=${m.alpha}${m.alpha !== 'OPAQUE' ? '/' + m.cutoff : ''} dbl=${m.double} met=${m.metal} rgh=${m.rough} em=${m.emissive} tex=${[m.baseTex, m.mrTex, m.normalTex, m.emTex, m.occTex].map(x => x || '-').join(',')} ext=${m.ext}`);
  const big = [...info.meshes].sort((a, b) => b.t - a.t);
  for (const m of (showMeshes ? big : big.slice(0, 25))) console.log(`  MESH ${m.name} nodes=${m.nodes.join('|').slice(0, 60)} v=${m.v} t=${m.t} prims=${m.prims.length} [${m.prims.map(p => p.mat + ':' + p.attrs).join(' ; ').slice(0, 160)}]`);
  for (const s of info.skins) console.log(`  SKIN ${s.name} joints=${s.joints.length} ibm=${s.ibm} skeleton=${s.skeleton} [${s.joints.join(',')}]`);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(out, null, 1));
