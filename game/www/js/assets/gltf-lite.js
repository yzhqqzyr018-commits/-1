/* Lightweight GLB 2.0 loader for the bundled Three.js r128 game. */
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

  function accessorArray(gltf, bin, index) {
    const accessor = gltf.accessors[index];
    const info = COMPONENTS[accessor.componentType];
    const count = accessor.count * TYPE_SIZE[accessor.type];
    const bufferView = gltf.bufferViews[accessor.bufferView];
    const base = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const stride = bufferView.byteStride || info.size * TYPE_SIZE[accessor.type];
    if (stride === info.size * TYPE_SIZE[accessor.type]) {
      const aligned = base % info.size === 0 ? base : base + (info.size - base % info.size);
      const arr = new info.C(bin, aligned, count);
      return accessor.normalized ? normalizeArray(arr, accessor.componentType) : arr;
    }
    const result = new info.C(count);
    const dv = new DataView(bin);
    const elements = TYPE_SIZE[accessor.type];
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
    return accessor.normalized ? normalizeArray(result, accessor.componentType) : result;
  }

  function normalizeArray(arr, componentType) {
    const out = new Float32Array(arr.length);
    const scale = componentType === 5120 ? 127 : componentType === 5122 ? 32767 : componentType === 5121 ? 255 : componentType === 5123 ? 65535 : 1;
    for (let i = 0; i < arr.length; i++) out[i] = Math.max(-1, arr[i] / scale);
    return out;
  }

  function createImages(gltf, bin) {
    const urls = [];
    for (const image of (gltf.images || [])) {
      if (image.bufferView == null) { urls.push(image.uri || null); continue; }
      const bv = gltf.bufferViews[image.bufferView];
      const bytes = bin.slice(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
      const blob = new Blob([bytes], { type: image.mimeType || 'image/png' });
      urls.push(URL.createObjectURL(blob));
    }
    return urls;
  }

  function createMaterials(gltf, imageUrls) {
    const loader = new T.TextureLoader();
    const textures = (gltf.textures || []).map((texDef) => {
      const source = (gltf.images || [])[texDef.source];
      const url = imageUrls[texDef.source];
      if (!url) return null;
      const texture = loader.load(url);
      texture.flipY = false;
      texture.encoding = T.sRGBEncoding;
      const sampler = (gltf.samplers || [])[texDef.sampler] || {};
      texture.wrapS = sampler.wrapS === 33071 ? T.ClampToEdgeWrapping : sampler.wrapS === 33648 ? T.MirroredRepeatWrapping : T.RepeatWrapping;
      texture.wrapT = sampler.wrapT === 33071 ? T.ClampToEdgeWrapping : sampler.wrapT === 33648 ? T.MirroredRepeatWrapping : T.RepeatWrapping;
      texture.magFilter = sampler.magFilter === 9728 ? T.NearestFilter : T.LinearFilter;
      texture.minFilter = sampler.minFilter === 9728 ? T.NearestFilter : sampler.minFilter === 9984 ? T.NearestMipmapNearestFilter : sampler.minFilter === 9985 ? T.NearestMipmapLinearFilter : sampler.minFilter === 9986 ? T.LinearMipmapNearestFilter : sampler.minFilter === 9987 ? T.LinearMipmapLinearFilter : T.LinearMipmapLinearFilter;
      return texture;
    });
    return (gltf.materials || []).map((matDef) => {
      const pbr = matDef.pbrMetallicRoughness || {};
      const factor = pbr.baseColorFactor || [1, 1, 1, 1];
      const mat = new T.MeshStandardMaterial({
        color: new T.Color(factor[0], factor[1], factor[2]),
        opacity: factor[3],
        transparent: factor[3] < 1,
        roughness: pbr.roughnessFactor == null ? 1 : pbr.roughnessFactor,
        metalness: pbr.metallicFactor == null ? 0 : pbr.metallicFactor,
        side: matDef.doubleSided ? T.DoubleSide : T.FrontSide
      });
      if (pbr.baseColorTexture) mat.map = textures[pbr.baseColorTexture.index] || null;
      if (matDef.emissiveFactor) mat.emissive.setRGB(matDef.emissiveFactor[0], matDef.emissiveFactor[1], matDef.emissiveFactor[2]);
      mat.needsUpdate = true;
      return mat;
    });
  }

  function buildScene(gltf, bin, materials) {
    const root = new T.Group();
    root.name = 'GLBRoot';
    const jointSet = new Set();
    (gltf.skins || []).forEach((skin) => (skin.joints || []).forEach((index) => jointSet.add(index)));
    const pendingSkins = [];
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
          const geometry = new T.BufferGeometry();
          const attributes = primitive.attributes || {};
          if (attributes.POSITION != null) geometry.setAttribute('position', new T.BufferAttribute(accessorArray(gltf, bin, attributes.POSITION), 3));
          if (attributes.NORMAL != null) geometry.setAttribute('normal', new T.BufferAttribute(accessorArray(gltf, bin, attributes.NORMAL), 3));
          if (attributes.TEXCOORD_0 != null) geometry.setAttribute('uv', new T.BufferAttribute(accessorArray(gltf, bin, attributes.TEXCOORD_0), 2));
          if (attributes.COLOR_0 != null) {
            const colorIndex = attributes.COLOR_0;
            const colorAcc = gltf.accessors[colorIndex];
            geometry.setAttribute('color', new T.BufferAttribute(accessorArray(gltf, bin, colorIndex), TYPE_SIZE[colorAcc.type]));
          }
          if (attributes.JOINTS_0 != null) geometry.setAttribute('skinIndex', new T.BufferAttribute(accessorArray(gltf, bin, attributes.JOINTS_0), 4));
          if (attributes.WEIGHTS_0 != null) geometry.setAttribute('skinWeight', new T.BufferAttribute(accessorArray(gltf, bin, attributes.WEIGHTS_0), 4));
          if (primitive.indices != null) geometry.setIndex(new T.BufferAttribute(accessorArray(gltf, bin, primitive.indices), 1));
          if (!geometry.attributes.normal) geometry.computeVertexNormals();
          const material = primitive.material == null ? new T.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.8 }) : (materials[primitive.material] || materials[0]);
          const mesh = node.skin != null ? new T.SkinnedMesh(geometry, material) : new T.Mesh(geometry, material);
          mesh.name = meshDef.name || obj.name;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          obj.add(mesh);
          if (node.skin != null) pendingSkins.push({ mesh, skinIndex: node.skin });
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
    for (const pending of pendingSkins) {
      const skin = (gltf.skins || [])[pending.skinIndex];
      if (!skin) continue;
      const bones = (skin.joints || []).map((index) => nodeObjects[index]);
      let inverses = [];
      if (skin.inverseBindMatrices != null) {
        const data = accessorArray(gltf, bin, skin.inverseBindMatrices);
        for (let i = 0; i < bones.length; i++) inverses.push(new T.Matrix4().fromArray(data.slice(i * 16, i * 16 + 16)));
      }
      const skeleton = new T.Skeleton(bones, inverses.length ? inverses : undefined);
      pending.mesh.bind(skeleton, pending.mesh.matrixWorld.clone());
      pending.mesh.normalizeSkinWeights();
      pending.mesh.userData.skeleton = skeleton;
      pending.mesh.userData.jointNames = bones.map((bone) => bone.name);
    }
    root.updateMatrixWorld(true);
    return root;
  }

  function getModelBuffer(url) {
    const bundled = window.GLB_MODELS && window.GLB_MODELS[url];
    if (bundled) {
      delete window.GLB_MODELS[url];
      const raw = atob(bundled);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      return Promise.resolve(bytes.buffer);
    }
    return fetch(url).then((response) => {
      if (!response.ok) throw new Error('Could not load ' + url + ' (' + response.status + ')');
      return response.arrayBuffer();
    });
  }

  window.loadGLB = function (url) {
    return getModelBuffer(url).then((buffer) => {
      const parsed = parseGLB(buffer);
      const imageUrls = createImages(parsed.json, parsed.bin);
      const materials = createMaterials(parsed.json, imageUrls);
      const object = buildScene(parsed.json, parsed.bin, materials);
      object.userData.imageUrls = imageUrls;
      return object;
    });
  };
})();
