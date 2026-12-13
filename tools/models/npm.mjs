/* Shared loader for the studio's npm packages (gltf-transform v4, meshoptimizer, sharp).
   They are NOT installed in the repo: set ESP_NPM to a folder whose node_modules holds them
   (default: the studio's shared scratch npm folder). */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const CANDIDATES = [process.env.ESP_NPM, '/tmp/claude-0/s/756969670203/scratchpad/npm'].filter(Boolean);
const base = CANDIDATES.find(d => fs.existsSync(path.join(d, 'node_modules', '@gltf-transform', 'core')));
if (!base) {
  console.error('tools/models: cannot find @gltf-transform. Install @gltf-transform/core|functions|extensions@4, ' +
    'meshoptimizer and sharp into a folder and point ESP_NPM at it.');
  process.exit(2);
}
export const require = createRequire(path.join(base, 'package.json'));
export const core = require('@gltf-transform/core');
export const functions = require('@gltf-transform/functions');
export const extensions = require('@gltf-transform/extensions');
export async function meshopt() { const m = await import(path.join(base, 'node_modules', 'meshoptimizer', 'index.js')); return m; }
export function sharp() { return require('sharp'); }
export async function io() {
  const io = new core.NodeIO().registerExtensions(extensions.ALL_EXTENSIONS);
  return io;
}
