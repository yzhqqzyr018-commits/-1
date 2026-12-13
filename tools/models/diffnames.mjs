/* usage: node tools/models/diffnames.mjs a.glb b.glb  -> compares node / mesh / material / texture / joint names (order-sensitive for joints) */
import { io as makeIO } from './npm.mjs';
const io = await makeIO();
const names = async (f) => { const r = (await io.read(f)).getRoot(); return { nodes: r.listNodes().map(n => n.getName()), meshes: r.listMeshes().map(n => n.getName()), materials: r.listMaterials().map(n => n.getName()), textures: r.listTextures().map(n => n.getName()), joints: r.listSkins().map(s => s.listJoints().map(j => j.getName()).join(',')) }; };
const a = await names(process.argv[2]), b = await names(process.argv[3]); let bad = 0;
for (const k of Object.keys(a)) { const same = JSON.stringify(a[k]) === JSON.stringify(b[k]); if (!same) bad++; console.log(k, a[k].length, b[k].length, same ? 'IDENTICAL' : 'DIFFERENT'); }
process.exit(bad ? 1 : 0);
