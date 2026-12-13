/* Lightweight GLB 2.0 loader for the bundled Three.js r128 game.
   OWNER: W10 Senior 3D Model Architect & Asset Quality Inspector.
   Contract:
     loadGLB(url, opts?) -> Promise<THREE.Group 'GLBRoot'>     (each bundled APK model can be loaded ONCE: clone it)
       Node hierarchy and names are kept exactly as in the file (nodes = Group/Bone, primitives = Mesh children).
       The promise resolves only after every texture image is decoded, so callers may freely set
       texture.needsUpdate / anisotropy right away (v2.9 printed 87x "Texture marked for update but image is undefined").
       opts.normals: 'smooth' (default, v2.9 look) | 'flat' | 'crease'  — how to build normals for primitives
                     that ship without NORMAL (glTF says flat; 'crease' = smooth below 50 deg, hard edges above).
     loadGLB.parse(arrayBuffer, opts?) -> Promise<Group>         (same, from bytes)
     loadGLB.stats[url] = {ms, meshes, triangles, textures, materials, skinned}
   Material support: baseColor factor/texture, metallic/roughness factor/texture, normal map, occlusion (uv2),
   emissive factor/texture + KHR_materials_emissive_strength, KHR_materials_clearcoat (-> MeshPhysicalMaterial),
   KHR_materials_unlit, KHR_texture_transform, alphaMode MASK (alphaTest) and BLEND (textured -> alpha cutout,
   untextured -> transparent), doubleSided, vertex colours (COLOR_0), TEXCOORD_1.
   Skinning: one THREE.Skeleton per glTF skin (shared by its primitives, updated once per frame) and
   material.skinning = true on every SkinnedMesh material (cloned if the material is also used by a static mesh).
   Idempotent with any runtime guard that sets skinning = true again (W11). */
(function () {
  const T = window.THREE;
  const COMPONENTS = {
    5120: { C: Int8Array, size: 1 },
    5121: { C: Uint8Array, size: 1 },
    5122: { C: Int16Array, size: 2 },
    5123: { C: Uint16Array, size: 2 },
    5125: { C: Uint32Array, size: 4 },
    5126: { C: Float32Array, size: 4 }
  };
  const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
  const WRAP = { 33071: T.ClampToEdgeWrapping, 33648: T.MirroredRepeatWrapping, 10497: T.RepeatWrapping };
  const MIN_FILTER = { 9728: T.NearestFilter, 9729: T.LinearFilter, 9984: T.NearestMipmapNearestFilter, 9985: T.LinearMipmapNearestFilter,
    9986: T.NearestMipmapLinearFilter, 9987: T.LinearMipmapLinearFilter };

  function parseGLB(buffer) {
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) {
      throw new Error('Unsupported GLB file');
    }
    let offset = 12, json = null, bin = new ArrayBuffer(0);
    while (offset + 8 <= buffer.byteLength) {
      const length = view.getUint32(offset, true);
      const type = view.getUint32(offset + 4, true);
      offset += 8;
      if (type === 0x4e4f534a) {
        json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, offset, length)).trim());
      } else if (type === 0x004e4942) {
        bin = buffer.slice(offset, offset + length);
      }
      offset += length;
    }
    if (!json) throw new Error('GLB JSON chunk missing');
    return { json, bin };
  }

  /* Accessor -> compact typed array (always a COPY, so the big GLB buffer can be garbage-collected after loading).
     normalized integer data is converted to Float32 (r128 skinning/normalize code expects real floats). */
  function accessorArray(gltf, bin, index) {
    const accessor = gltf.accessors[index];
    const info = COMPONENTS[accessor.componentType];
    const elements = TYPE_SIZE[accessor.type];
    const count = accessor.count * elements;
    let result;
    if (accessor.bufferView == null) {
      result = new info.C(count); // all zeros (sparse-only accessor)
    } else {
      const bufferView = gltf.bufferViews[accessor.bufferView];
      const base = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
      const packed = info.size * elements;
      const stride = bufferView.byteStride || packed;
      if (stride === packed) {
        result = base % info.size === 0
          ? new info.C(bin, base, count).slice()
          : new info.C(bin.slice(base, base + count * info.size));
      } else {
        result = new info.C(count);
        const dv = new DataView(bin);
        for (let i = 0; i < accessor.count; i++) {
          for (let j = 0; j < elements; j++) {
            const p = base + i * stride + j * info.size;
            let value;
            switch (accessor.componentType) {
              case 5120: value = dv.getInt8(p); break;
              case 5121: value = dv.getUint8(p); break;
              case 5122: value = dv.getInt16(p, true); break;
              case 5123: value = dv.getUint16(p, true); break;
              case 5125: value = dv.getUint32(p, true); break;
              default: value = dv.getFloat32(p, true);
            }
            result[i * elements + j] = value;
          }
        }
      }
    }
    if (accessor.sparse) applySparse(gltf, bin, accessor, result, elements);
    return accessor.normalized ? normalizeArray(result, accessor.componentType) : result;
  }

  function applySparse(gltf, bin, accessor, target, elements) {
    const sp = accessor.sparse, ib = gltf.bufferViews[sp.indices.bufferView], vb = gltf.bufferViews[sp.values.bufferView];
    const ic = COMPONENTS[sp.indices.componentType], vc = COMPONENTS[accessor.componentType];
    const io = (ib.byteOffset || 0) + (sp.indices.byteOffset || 0), vo = (vb.byteOffset || 0) + (sp.values.byteOffset || 0);
    const idx = new ic.C(bin.slice(io, io + sp.count * ic.size)), val = new vc.C(bin.slice(vo, vo + sp.count * elements * vc.size));
    for (let i = 0; i < sp.count; i++) for (let j = 0; j < elements; j++) target[idx[i] * elements + j] = val[i * elements + j];
  }

  function normalizeArray(arr, componentType) {
    if (arr instanceof Float32Array) return arr;
    const out = new Float32Array(arr.length);
    const scale = componentType === 5120 ? 127 : componentType === 5122 ? 32767 : componentType === 5121 ? 255 : componentType === 5123 ? 65535 : 1;
    for (let i = 0; i < arr.length; i++) out[i] = Math.max(-1, arr[i] / scale);
    return out;
  }

  /* ---- images: decode every embedded image BEFORE building textures (fixes the needsUpdate-before-load warnings) ---- */
  function loadImages(gltf, bin) {
    return Promise.all((gltf.images || []).map((image) => new Promise((resolve) => {
      let url = image.uri || null, owned = false;
      if (image.bufferView != null) {
        const bv = gltf.bufferViews[image.bufferView];
        const bytes = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
        url = URL.createObjectURL(new Blob([bytes], { type: image.mimeType || 'image/png' })); owned = true;
      }
      if (!url) { resolve(null); return; }
      const img = document.createElement('img');
      const done = (ok) => {
        img.onload = img.onerror = null;
        if (owned) URL.revokeObjectURL(url); // the decoded <img> stays usable; the blob copy is freed
        resolve(ok ? img : null);
      };
      img.onload = () => {
        if (img.decode) img.decode().then(() => done(true), () => done(true)); else done(true);
      };
      img.onerror = () => { console.warn('gltf-lite: image ' + (image.name || '') + ' failed to decode'); done(false); };
      img.src = url;
    })));
  }

  function createTextureFactory(gltf, images) {
    const cache = new Map();
    /* info = glTF textureInfo {index, texCoord, extensions}; colour = sRGB (baseColor/emissive) or linear data */
    return function texture(info, colour) {
      if (!info) return null;
      const def = (gltf.textures || [])[info.index];
      if (!def) return null;
      const ext = def.extensions || {};
      const source = def.source != null ? def.source : (ext.EXT_texture_webp || {}).source;
      const img = images[source];
      if (!img) return null;
      const tt = info.extensions && info.extensions.KHR_texture_transform;
      const key = info.index + (colour ? ':s' : ':l') + (tt ? ':' + JSON.stringify(tt) : '');
      if (cache.has(key)) return cache.get(key);
      const tex = new T.Texture(img);
      tex.name = def.name || (gltf.images[source] && gltf.images[source].name) || '';
      tex.flipY = false;
      tex.encoding = colour ? T.sRGBEncoding : T.LinearEncoding;
      const sampler = (gltf.samplers || [])[def.sampler] || {};
      tex.wrapS = WRAP[sampler.wrapS] || T.RepeatWrapping;
      tex.wrapT = WRAP[sampler.wrapT] || T.RepeatWrapping;
      tex.magFilter = sampler.magFilter === 9728 ? T.NearestFilter : T.LinearFilter;
      tex.minFilter = MIN_FILTER[sampler.minFilter] || T.LinearMipmapLinearFilter;
      if (tt) {
        if (tt.offset) tex.offset.fromArray(tt.offset);
        if (tt.rotation) tex.rotation = tt.rotation;
        if (tt.scale) tex.repeat.fromArray(tt.scale);
      }
      tex.needsUpdate = true; // safe: the image is already decoded
      cache.set(key, tex);
      return tex;
    };
  }

  function createMaterials(gltf, texture) {
    return (gltf.materials || []).map((matDef) => {
      const pbr = matDef.pbrMetallicRoughness || {};
      const ext = matDef.extensions || {};
      const factor = pbr.baseColorFactor || [1, 1, 1, 1];
      const map = texture(pbr.baseColorTexture, true);
      let mat;
      if (ext.KHR_materials_unlit) {
        mat = new T.MeshBasicMaterial({ color: new T.Color(factor[0], factor[1], factor[2]) });
      } else {
        const params = {
          color: new T.Color(factor[0], factor[1], factor[2]),
          roughness: pbr.roughnessFactor == null ? 1 : pbr.roughnessFactor,
          metalness: pbr.metallicFactor == null ? 1 : pbr.metallicFactor
        };
        const cc = ext.KHR_materials_clearcoat;
        if (cc && (cc.clearcoatFactor || 0) > 0) {
          mat = new T.MeshPhysicalMaterial(params);
          mat.clearcoat = cc.clearcoatFactor;
          mat.clearcoatRoughness = cc.clearcoatRoughnessFactor || 0;
          const cm = texture(cc.clearcoatTexture, false), crm = texture(cc.clearcoatRoughnessTexture, false);
          if (cm) mat.clearcoatMap = cm;
          if (crm) mat.clearcoatRoughnessMap = crm;
        } else mat = new T.MeshStandardMaterial(params);
        /* v2.9 loader defaulted missing metallicFactor to 0 (glTF default is 1); keep v2.9 behaviour for files
           that omit it, so no existing asset suddenly turns into chrome */
        if (pbr.metallicFactor == null && !pbr.metallicRoughnessTexture) mat.metalness = 0;
        const mr = texture(pbr.metallicRoughnessTexture, false);
        if (mr) { mat.roughnessMap = mr; mat.metalnessMap = mr; }
        if (matDef.normalTexture) {
          const nm = texture(matDef.normalTexture, false);
          if (nm) { const s = matDef.normalTexture.scale == null ? 1 : matDef.normalTexture.scale; mat.normalMap = nm; mat.normalScale.set(s, -s); }
        }
        if (matDef.occlusionTexture) {
          const ao = texture(matDef.occlusionTexture, false);
          if (ao) { mat.aoMap = ao; if (matDef.occlusionTexture.strength != null) mat.aoMapIntensity = matDef.occlusionTexture.strength; }
        }
        const em = matDef.emissiveFactor;
        if (em) mat.emissive.setRGB(em[0], em[1], em[2]);
        const emMap = texture(matDef.emissiveTexture, true);
        if (emMap) { mat.emissiveMap = emMap; if (!em) mat.emissive.setRGB(1, 1, 1); }
        if (ext.KHR_materials_emissive_strength && ext.KHR_materials_emissive_strength.emissiveStrength != null) {
          mat.emissiveIntensity = ext.KHR_materials_emissive_strength.emissiveStrength;
        }
      }
      if (map) mat.map = map;
      mat.name = matDef.name || '';
      mat.side = matDef.doubleSided ? T.DoubleSide : T.FrontSide;
      mat.opacity = factor[3];
      const mode = matDef.alphaMode || 'OPAQUE';
      if (mode === 'MASK') {
        mat.alphaTest = matDef.alphaCutoff == null ? 0.5 : matDef.alphaCutoff;
      } else if (mode === 'BLEND') {
        /* textured BLEND (foliage, scaffolding, road decals) -> alpha cutout: no sorting artefacts, correct depth,
           shadows; untextured BLEND (tinted glass) -> real transparency */
        if (map && factor[3] >= 1) mat.alphaTest = 0.5;
        else { mat.transparent = true; mat.depthWrite = false; }
      } else if (factor[3] < 1) {
        mat.transparent = true; // v2.9 behaviour for OPAQUE materials with alpha < 1
      }
      mat.userData.gltfIndex = gltf.materials.indexOf(matDef);
      mat.needsUpdate = true;
      return mat;
    });
  }

  /* ---- normals for primitives that ship without NORMAL ---- */
  function creaseNormals(geometry, angleDeg) {
    /* splits vertices along edges sharper than angleDeg, smooth elsewhere (Blender "auto smooth") */
    const pos = geometry.attributes.position, index = geometry.index;
    const triCount = index ? index.count / 3 : pos.count / 3;
    const vi = (i) => (index ? index.getX(i) : i);
    const fn = new Float32Array(triCount * 3);
    const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), ab = new T.Vector3(), cb = new T.Vector3();
    const incident = new Map();
    for (let f = 0; f < triCount; f++) {
      const i0 = vi(f * 3), i1 = vi(f * 3 + 1), i2 = vi(f * 3 + 2);
      a.fromBufferAttribute(pos, i0); b.fromBufferAttribute(pos, i1); c.fromBufferAttribute(pos, i2);
      cb.subVectors(c, b); ab.subVectors(a, b); cb.cross(ab);
      fn[f * 3] = cb.x; fn[f * 3 + 1] = cb.y; fn[f * 3 + 2] = cb.z; // area-weighted
      for (const v of [i0, i1, i2]) {
        const key = pos.getX(v).toFixed(5) + ',' + pos.getY(v).toFixed(5) + ',' + pos.getZ(v).toFixed(5);
        let l = incident.get(key); if (!l) incident.set(key, l = []); l.push(f);
      }
    }
    const cos = Math.cos(angleDeg * Math.PI / 180), unit = (f, o) => { const x = fn[f * 3], y = fn[f * 3 + 1], z = fn[f * 3 + 2], l = Math.hypot(x, y, z) || 1; o.set(x / l, y / l, z / l); return o; };
    const out = new Float32Array(triCount * 9), nf = new T.Vector3(), ng = new T.Vector3(), acc = new T.Vector3();
    for (let f = 0; f < triCount; f++) {
      unit(f, nf);
      for (let k = 0; k < 3; k++) {
        const v = vi(f * 3 + k), key = pos.getX(v).toFixed(5) + ',' + pos.getY(v).toFixed(5) + ',' + pos.getZ(v).toFixed(5);
        acc.set(0, 0, 0);
        for (const g of incident.get(key)) { if (unit(g, ng).dot(nf) >= cos) acc.x += fn[g * 3], acc.y += fn[g * 3 + 1], acc.z += fn[g * 3 + 2]; }
        acc.normalize();
        out[(f * 3 + k) * 3] = acc.x; out[(f * 3 + k) * 3 + 1] = acc.y; out[(f * 3 + k) * 3 + 2] = acc.z;
      }
    }
    /* rebuild an indexed geometry with per-corner normals, merging identical corners */
    const names = Object.keys(geometry.attributes), map = new Map(), idx = [], cols = {};
    for (const n of names) cols[n] = [];
    const nrm = [];
    for (let f = 0; f < triCount * 3; f++) {
      const v = vi(f), nx = out[f * 3], ny = out[f * 3 + 1], nz = out[f * 3 + 2];
      const key = v + '|' + nx.toFixed(3) + ',' + ny.toFixed(3) + ',' + nz.toFixed(3);
      let ni = map.get(key);
      if (ni === undefined) {
        ni = nrm.length / 3; map.set(key, ni); nrm.push(nx, ny, nz);
        for (const n of names) { const at = geometry.attributes[n]; for (let j = 0; j < at.itemSize; j++) cols[n].push(at.array[v * at.itemSize + j]); }
      }
      idx.push(ni);
    }
    const g = new T.BufferGeometry();
    for (const n of names) { const at = geometry.attributes[n]; g.setAttribute(n, new T.BufferAttribute(new at.array.constructor(cols[n]), at.itemSize, at.normalized)); }
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(nrm), 3));
    const vcount = nrm.length / 3;
    g.setIndex(new T.BufferAttribute(vcount > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    return g;
  }

  function buildScene(gltf, bin, materials, opts) {
    const root = new T.Group();
    root.name = 'GLBRoot';
    const jointSet = new Set();
    (gltf.skins || []).forEach((skin) => (skin.joints || []).forEach((index) => jointSet.add(index)));
    const pendingSkins = [];
    const variants = new Map(); // material variant cache (vertex colours / skinning / flat shading)
    const variant = (mat, kind) => {
      if (!mat) return mat;
      const key = mat.uuid + '|' + kind;
      if (variants.has(key)) return variants.get(key);
      const m = mat.clone();
      if (kind.includes('c')) m.vertexColors = true;
      if (kind.includes('f')) m.flatShading = true;
      if (kind.includes('s')) m.skinning = true;
      m.name = mat.name; m.userData = Object.assign({}, mat.userData);
      variants.set(key, m); return m;
    };
    const skinnedUse = new Set(), staticUse = new Set();
    (gltf.nodes || []).forEach((node) => {
      if (node.mesh == null) return;
      for (const p of (gltf.meshes[node.mesh].primitives || [])) if (p.material != null) (node.skin != null ? skinnedUse : staticUse).add(p.material);
    });
    let triangles = 0;
    const nodeObjects = (gltf.nodes || []).map((node, index) => {
      const obj = jointSet.has(index) ? new T.Bone() : new T.Group();
      obj.name = node.name || 'node';
      if (node.matrix) {
        const m = new T.Matrix4().fromArray(node.matrix);
        m.decompose(obj.position, obj.quaternion, obj.scale);
      } else {
        if (node.translation) obj.position.fromArray(node.translation);
        if (node.rotation) obj.quaternion.fromArray(node.rotation);
        if (node.scale) obj.scale.fromArray(node.scale);
      }
      if (node.mesh != null) {
        const meshDef = gltf.meshes[node.mesh];
        for (const primitive of (meshDef.primitives || [])) {
          if (primitive.mode != null && primitive.mode !== 4) continue;
          let geometry = new T.BufferGeometry();
          const attributes = primitive.attributes || {};
          if (attributes.POSITION != null) geometry.setAttribute('position', new T.BufferAttribute(accessorArray(gltf, bin, attributes.POSITION), 3));
          if (attributes.NORMAL != null) geometry.setAttribute('normal', new T.BufferAttribute(accessorArray(gltf, bin, attributes.NORMAL), 3));
          if (attributes.TEXCOORD_0 != null) geometry.setAttribute('uv', new T.BufferAttribute(accessorArray(gltf, bin, attributes.TEXCOORD_0), 2));
          if (attributes.TEXCOORD_1 != null) geometry.setAttribute('uv2', new T.BufferAttribute(accessorArray(gltf, bin, attributes.TEXCOORD_1), 2));
          if (attributes.COLOR_0 != null) {
            const colorIndex = attributes.COLOR_0;
            const colorAcc = gltf.accessors[colorIndex];
            geometry.setAttribute('color', new T.BufferAttribute(normalizeArray(accessorArray(gltf, bin, colorIndex), colorAcc.componentType), TYPE_SIZE[colorAcc.type]));
          }
          if (attributes.JOINTS_0 != null) geometry.setAttribute('skinIndex', new T.BufferAttribute(accessorArray(gltf, bin, attributes.JOINTS_0), 4));
          if (attributes.WEIGHTS_0 != null) geometry.setAttribute('skinWeight', new T.BufferAttribute(accessorArray(gltf, bin, attributes.WEIGHTS_0), 4));
          if (primitive.indices != null) geometry.setIndex(new T.BufferAttribute(accessorArray(gltf, bin, primitive.indices), 1));
          let flat = false;
          if (!geometry.attributes.normal) {
            const mode = opts.normals || 'smooth';
            if (mode === 'flat') { flat = true; geometry.computeVertexNormals(); }
            else if (mode === 'crease') geometry = creaseNormals(geometry, opts.creaseAngle || 50);
            else geometry.computeVertexNormals();
          }
          triangles += (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
          let material = primitive.material == null ? new T.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.8 }) : (materials[primitive.material] || materials[0]);
          const skinned = node.skin != null;
          let kind = '';
          if (geometry.attributes.color && material && !material.isMeshBasicMaterial) kind += 'c';
          if (flat) kind += 'f';
          if (skinned) {
            if (primitive.material != null && staticUse.has(primitive.material)) kind += 's';
            else if (material) material.skinning = true; // used by skinned meshes only: flag the shared material itself
          }
          if (kind) material = variant(material, kind);
          if (material && material.aoMap && !geometry.attributes.uv2 && geometry.attributes.uv) geometry.setAttribute('uv2', geometry.attributes.uv);
          const mesh = skinned ? new T.SkinnedMesh(geometry, material) : new T.Mesh(geometry, material);
          mesh.name = meshDef.name || obj.name;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          obj.add(mesh);
          if (skinned) pendingSkins.push({ mesh, skinIndex: node.skin });
        }
      }
      return obj;
    });
    (gltf.nodes || []).forEach((node, index) => {
      const obj = nodeObjects[index];
      (node.children || []).forEach((childIndex) => obj.add(nodeObjects[childIndex]));
    });
    const sceneDef = (gltf.scenes || [])[gltf.scene || 0];
    if (sceneDef && sceneDef.nodes) sceneDef.nodes.forEach((nodeIndex) => root.add(nodeObjects[nodeIndex]));
    else {
      const childSet = new Set();
      (gltf.nodes || []).forEach((n) => (n.children || []).forEach((i) => childSet.add(i)));
      nodeObjects.forEach((obj, i) => { if (!childSet.has(i)) root.add(obj); });
    }
    root.updateMatrixWorld(true);
    const skeletons = new Map(); // one Skeleton per glTF skin -> updated once per frame, one bone texture
    for (const pending of pendingSkins) {
      const skin = (gltf.skins || [])[pending.skinIndex];
      if (!skin) continue;
      let skeleton = skeletons.get(pending.skinIndex);
      if (!skeleton) {
        const bones = (skin.joints || []).map((index) => nodeObjects[index]);
        const inverses = [];
        if (skin.inverseBindMatrices != null) {
          const data = accessorArray(gltf, bin, skin.inverseBindMatrices);
          for (let i = 0; i < bones.length; i++) inverses.push(new T.Matrix4().fromArray(data, i * 16));
        }
        skeleton = new T.Skeleton(bones, inverses.length ? inverses : undefined);
        skeletons.set(pending.skinIndex, skeleton);
      }
      pending.mesh.bind(skeleton, pending.mesh.matrixWorld.clone());
      pending.mesh.normalizeSkinWeights();
      pending.mesh.userData.skeleton = skeleton;
      pending.mesh.userData.jointNames = skeleton.bones.map((bone) => bone.name);
    }
    root.updateMatrixWorld(true);
    root.userData.triangles = triangles;
    root.userData.skinned = pendingSkins.length;
    return root;
  }

  function getModelBuffer(url) {
    const bundled = window.GLB_MODELS && window.GLB_MODELS[url];
    if (bundled) {
      delete window.GLB_MODELS[url];
      const raw = atob(bundled);
      const n = raw.length, bytes = new Uint8Array(n);
      for (let i = 0; i < n; i++) bytes[i] = raw.charCodeAt(i);
      return Promise.resolve(bytes.buffer);
    }
    return fetch(url).then((response) => {
      if (!response.ok) throw new Error('Could not load ' + url + ' (' + response.status + ')');
      return response.arrayBuffer();
    });
  }

  function parse(buffer, opts, label) {
    const t0 = performance.now();
    const parsed = parseGLB(buffer);
    return loadImages(parsed.json, parsed.bin).then((images) => {
      const texture = createTextureFactory(parsed.json, images);
      const materials = createMaterials(parsed.json, texture);
      const object = buildScene(parsed.json, parsed.bin, materials, opts || {});
      object.userData.imageUrls = []; // v2.9 exposed blob URLs here; they are revoked once decoded now
      if (label) {
        loadGLB.stats[label] = { ms: Math.round(performance.now() - t0), meshes: (parsed.json.meshes || []).length, triangles: object.userData.triangles,
          textures: images.filter(Boolean).length, materials: materials.length, skinned: object.userData.skinned };
      }
      return object;
    });
  }

  function loadGLB(url, opts) {
    return getModelBuffer(url).then((buffer) => parse(buffer, opts, url));
  }
  loadGLB.parse = (buffer, opts) => parse(buffer, opts, null);
  loadGLB.stats = {};
  loadGLB.version = '3.0';
  window.loadGLB = loadGLB;
})();
