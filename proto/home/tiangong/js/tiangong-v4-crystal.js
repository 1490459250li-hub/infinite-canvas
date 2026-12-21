/**
 * tiangong-v4-crystal.js
 * 100% Fidelity Port of Fluorite V4 (紫萤石) & Crimson v3 (赤红条纹矿晶)
 * 5-Pass Optical Crystal + 34 Anisotropic Voronoi Watertight Shards + 180 Micro-Splinters
 * + Zero-G Fracture & 3-Beat Cubic-Bezier Magnetic Restoration Engine.
 *
 * Offline-first: loads lossless binary `.sncry` assets via native `DecompressionStream('gzip')`.
 */

const MAX_SHARDS = 40;

/* ============================================================================
 * 1. Binary `.sncry` Decoder (Zero Base64 Bloat, Native Parallel Gzip)
 * ============================================================================ */

async function gunzipBytes(bytes) {
  const ds = new DecompressionStream('gzip');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function decodeIndicesBlob(bytes, count) {
  const raw = await gunzipBytes(bytes);
  const out = new Uint32Array(count);
  const p1 = count, p2 = count * 2, p3 = count * 3;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    const zz = (raw[i] | (raw[p1 + i] << 8) | (raw[p2 + i] << 16) | (raw[p3 + i] << 24)) >>> 0;
    acc += (zz >>> 1) ^ -(zz & 1);
    out[i] = acc >>> 0;
  }
  return out;
}

async function decodePosBlob(bytes, vertexCount, pmin, prange) {
  const count = vertexCount * 3;
  const raw = await gunzipBytes(bytes);
  const out = new Float32Array(count);
  const sx = prange[0] / 65535.0, sy = prange[1] / 65535.0, sz = prange[2] / 65535.0;
  const mx = pmin[0], my = pmin[1], mz = pmin[2];
  let acc = 0;
  for (let i = 0; i < count; i += 3) {
    acc = (acc + (raw[i] | (raw[count + i] << 8))) & 0xffff;
    out[i] = acc * sx + mx;
    acc = (acc + (raw[i + 1] | (raw[count + i + 1] << 8))) & 0xffff;
    out[i + 1] = acc * sy + my;
    acc = (acc + (raw[i + 2] | (raw[count + i + 2] << 8))) & 0xffff;
    out[i + 2] = acc * sz + mz;
  }
  return out;
}

async function decodeUVBlob(bytes, vertexCount) {
  const count = vertexCount * 2;
  const raw = await gunzipBytes(bytes);
  const out = new Float32Array(count);
  const inv = 1.0 / 65535.0;
  let acc = 0;
  for (let i = 0; i < count; i++) {
    acc = (acc + (raw[i] | (raw[count + i] << 8))) & 0xffff;
    out[i] = acc * inv;
  }
  return out;
}

async function decodeNormalsBlob(bytes, vertexCount) {
  const raw = await gunzipBytes(bytes);
  const i8 = new Int8Array(raw.buffer, raw.byteOffset, vertexCount * 3);
  const out = new Float32Array(vertexCount * 3);
  const inv = 1.0 / 127.0;
  for (let i = 0; i < out.length; i++) out[i] = i8[i] * inv;
  return out;
}

function sliceBlob(ab, dataStart, blobs, key) {
  const entry = blobs[key];
  if (!entry) return null;
  return new Uint8Array(ab, dataStart + entry[0], entry[1]);
}

async function decodeFloat32Blob(bytes) {
  const raw = await gunzipBytes(bytes);
  return new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength >> 2);
}

async function loadWebPTextureFromBytes(THREE, bytes, isSRGB, maxAniso) {
  const blob = new Blob([bytes], { type: 'image/webp' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const tex = new THREE.Texture(img);
    tex.flipY = false;
    tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.anisotropy = maxAniso;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function buildLayerGeometry(THREE, layerMeta, ab, dataStart, blobs, pmin, prange) {
  const f = layerMeta.fields;
  const vc = layerMeta.vertexCount;
  const [indices, pos, uv, nrm, ftRaw, sidRaw] = await Promise.all([
    decodeIndicesBlob(sliceBlob(ab, dataStart, blobs, f.c_idx), layerMeta.indexCount),
    decodePosBlob(sliceBlob(ab, dataStart, blobs, f.c_pos), vc, pmin, prange),
    decodeUVBlob(sliceBlob(ab, dataStart, blobs, f.c_uv), vc),
    decodeNormalsBlob(sliceBlob(ab, dataStart, blobs, f.c_nrm), vc),
    f.c_ft ? gunzipBytes(sliceBlob(ab, dataStart, blobs, f.c_ft)) : Promise.resolve(null),
    f.c_sid ? gunzipBytes(sliceBlob(ab, dataStart, blobs, f.c_sid)) : Promise.resolve(null),
  ]);

  const faceType = new Float32Array(vc);
  if (ftRaw) {
    for (let i = 0; i < vc; i++) faceType[i] = ftRaw[i] > 0 ? 1.0 : 0.0;
  }

  const shardId = new Float32Array(vc);
  if (sidRaw) {
    for (let i = 0; i < vc; i++) shardId[i] = sidRaw[i] === 255 ? -1.0 : sidRaw[i];
  } else {
    shardId.fill(-1.0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('aFaceType', new THREE.BufferAttribute(faceType, 1));
  geo.setAttribute('aShardId', new THREE.BufferAttribute(shardId, 1));
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Load & decode a `.sncry` crystal asset once into reusable GPU geometries & textures.
 */
export async function loadV4CrystalAsset(THREE, url, renderer) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`V4 crystal asset HTTP ${res.status}: ${url}`);
  const ab = await res.arrayBuffer();
  const dv = new DataView(ab);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'SNCR') throw new Error(`Invalid .sncry magic: ${magic}`);
  const headerLen = dv.getUint32(4, true);
  const headerStr = new TextDecoder().decode(new Uint8Array(ab, 8, headerLen)).replace(/\0+$/, '');
  const meta = JSON.parse(headerStr);
  const dataStart = 8 + headerLen;
  const blobs = meta.blobs;
  const maxAniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);

  const inf = meta.internal.fields;
  const [
    sharedBodyGeo, intactZoneGeo, fracturedCapGeo, shardsGeo,
    fracPos, fracNrm, fracMeta, incPos, incNrm, incSeed,
    texBase, texRcrys, texNrm
  ] = await Promise.all([
    buildLayerGeometry(THREE, meta.layers.sharedBody, ab, dataStart, blobs, meta.pmin, meta.prange),
    buildLayerGeometry(THREE, meta.layers.intactZone, ab, dataStart, blobs, meta.pmin, meta.prange),
    buildLayerGeometry(THREE, meta.layers.fracturedCap, ab, dataStart, blobs, meta.pmin, meta.prange),
    buildLayerGeometry(THREE, meta.layers.shards, ab, dataStart, blobs, meta.pmin, meta.prange),
    decodeFloat32Blob(sliceBlob(ab, dataStart, blobs, inf.frac_pos)),
    decodeFloat32Blob(sliceBlob(ab, dataStart, blobs, inf.frac_nrm)),
    decodeFloat32Blob(sliceBlob(ab, dataStart, blobs, inf.frac_meta)),
    decodeFloat32Blob(sliceBlob(ab, dataStart, blobs, inf.inc_pos)),
    decodeFloat32Blob(sliceBlob(ab, dataStart, blobs, inf.inc_nrm)),
    decodeFloat32Blob(sliceBlob(ab, dataStart, blobs, inf.inc_seed)),
    loadWebPTextureFromBytes(THREE, sliceBlob(ab, dataStart, blobs, 'tex_base'), true, maxAniso),
    loadWebPTextureFromBytes(THREE, sliceBlob(ab, dataStart, blobs, 'tex_rcrys'), false, maxAniso),
    loadWebPTextureFromBytes(THREE, sliceBlob(ab, dataStart, blobs, 'tex_nrm'), false, maxAniso),
  ]);

  const fracGeo = new THREE.BufferGeometry();
  fracGeo.setAttribute('position', new THREE.BufferAttribute(fracPos, 3));
  fracGeo.setAttribute('normal', new THREE.BufferAttribute(fracNrm, 3));
  fracGeo.setAttribute('aMeta', new THREE.BufferAttribute(fracMeta, 3));

  const incGeo = new THREE.BufferGeometry();
  incGeo.setAttribute('position', new THREE.BufferAttribute(incPos, 3));
  incGeo.setAttribute('normal', new THREE.BufferAttribute(incNrm, 3));
  incGeo.setAttribute('aSeed', new THREE.BufferAttribute(incSeed, 1));

  const ax = meta.internal.crys_axes;
  const crysMat = new THREE.Matrix3().set(ax[0], ax[1], ax[2], ax[3], ax[4], ax[5], ax[6], ax[7], ax[8]);

  return {
    kind: meta.kind,
    meta,
    sharedBodyGeo,
    intactZoneGeo,
    fracturedCapGeo,
    shardsGeo,
    fracGeo,
    incGeo,
    texBase,
    texRcrys,
    texNrm,
    crysMat,
    dispose() {
      [sharedBodyGeo, intactZoneGeo, fracturedCapGeo, shardsGeo, fracGeo, incGeo].forEach((g) => g?.dispose?.());
      [texBase, texRcrys, texNrm].forEach((t) => t?.dispose?.());
    }
  };
}

/* ============================================================================
 * 2. Dedicated Mineral Studio Darkroom HDR Cubemaps (1:1 Port)
 * ============================================================================ */

export function createMineralCubeEnv(THREE, renderer, kind) {
  const isCrimson = kind === 'crimson';
  const envScene = new THREE.Scene();
  const envRig = new THREE.Group();
  envScene.add(envRig);

  const domeUniforms = isCrimson ? {
    uBot: { value: new THREE.Color(0.018, 0.008, 0.012) },
    uMid: { value: new THREE.Color(0.010, 0.010, 0.016) },
    uTop: { value: new THREE.Color(0.003, 0.003, 0.007) }
  } : {
    uBot: { value: new THREE.Color(0.025, 0.022, 0.042) },
    uMid: { value: new THREE.Color(0.011, 0.010, 0.020) },
    uTop: { value: new THREE.Color(0.003, 0.003, 0.007) }
  };

  const domeMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: domeUniforms,
    vertexShader: `
      out vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uBot;
      uniform vec3 uMid;
      uniform vec3 uTop;
      in vec3 vDir;
      out vec4 outColor;
      void main() {
        float y = vDir.y * 0.5 + 0.5;
        vec3 col = mix(uBot, uMid, smoothstep(0.16, 0.55, y));
        col = mix(col, uTop, smoothstep(0.55, 0.92, y));
        outColor = vec4(col, 1.0);
      }
    `
  });
  const domeGeo = new THREE.SphereGeometry(32, 32, 20);
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const disposables = [domeGeo, domeMat];
  const addPanel = (hex, intensity, w, h, pos, lookAt) => {
    const c = new THREE.Color(hex).multiplyScalar(intensity);
    const g = new THREE.PlaneGeometry(w, h);
    const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false });
    disposables.push(g, m);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...pos);
    mesh.lookAt(...lookAt);
    envRig.add(mesh);
  };

  if (isCrimson) {
    // Crimson v3 Darkroom HDR Light Banks
    addPanel('#f8fbff', 6.2, 8.6, 5.2, [-2.8, 11.4, 2.2], [0, 0, 0]);
    addPanel('#d4e8ff', 4.8, 5.8, 4.2, [-9.4, 7.2, 4.6], [0, 0, 0]);
    addPanel('#e4f0ff', 4.8, 2.8, 12.0, [10.4, 4.6, 2.2], [0, 0, 0]);
    addPanel('#ffffff', 9.6, 1.4, 1.4, [4.8, 9.8, 5.4], [0, 0, 0]);
    addPanel('#dff0ff', 7.6, 1.4, 1.6, [-5.8, 9.4, -2.0], [0, 0, 0]);
    addPanel('#fff2ee', 5.8, 9.0, 5.8, [0.0, 2.2, -11.4], [0, 0, 0]);
    addPanel('#ffdcd4', 4.8, 4.4, 9.8, [-8.6, 3.0, -8.2], [0, 0, 0]);
    addPanel('#ffe4dc', 4.8, 4.4, 9.8, [8.6, 3.0, -8.2], [0, 0, 0]);
    addPanel('#561214', 1.6, 10.5, 10.5, [0.0, -9.4, 0.0], [0, 0, 0]);
    addPanel('#010102', 1.0, 10.0, 12.0, [-10.5, 0.4, 0.5], [0, 0, 0]);
    addPanel('#010102', 1.0, 10.0, 12.0, [10.2, 0.2, -1.5], [0, 0, 0]);
    addPanel('#010102', 1.0, 9.0, 7.0, [7.2, -1.2, 8.0], [0, 0, 0]);
    addPanel('#010102', 1.0, 9.0, 7.0, [-7.2, -1.2, 8.0], [0, 0, 0]);
  } else {
    // Fluorite V4 Darkroom HDR Light Banks
    addPanel('#fffdf8', 9.6, 11.5, 6.5, [-2.5, 11.2, -7.2], [0, 0, 0]);
    addPanel('#cce0ff', 8.4, 6.6, 4.0, [-8.8, 8.0, 4.2], [0, 0, 0]);
    addPanel('#eef5ff', 9.0, 3.0, 13.0, [10.6, 4.4, 2.2], [0, 0, 0]);
    addPanel('#ffffff', 16.5, 1.5, 1.5, [5.4, 9.6, 5.8], [0, 0, 0]);
    addPanel('#d8e8ff', 14.0, 1.4, 1.8, [-6.0, 9.5, -2.5], [0, 0, 0]);
    addPanel('#e4e0ff', 5.0, 8.8, 5.4, [0.4, 2.4, -12.0], [0, 0, 0]);
    addPanel('#9d82ff', 2.4, 9.5, 3.6, [0.0, 0.2, -11.5], [0, 0, 0]);
    addPanel('#c8d0ee', 1.45, 8.0, 2.8, [0.0, 2.2, 13.5], [0, 0, 0]);
    addPanel('#403b54', 0.95, 18.0, 18.0, [0.0, -9.2, 0.0], [0, 0, 0]);
    addPanel('#010102', 1.0, 10.0, 12.0, [-10.0, 1.0, -2.0], [0, 0, 0]);
    addPanel('#010102', 1.0, 9.5, 11.0, [7.5, 0.5, -8.0], [0, 0, 0]);
    addPanel('#010103', 1.0, 8.5, 6.5, [8.5, -1.5, 7.5], [0, 0, 0]);
    addPanel('#010103', 1.0, 8.0, 6.0, [-7.0, -2.0, 8.0], [0, 0, 0]);
  }

  const cubeRT = new THREE.WebGLCubeRenderTarget(512, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter
  });
  const cubeCam = new THREE.CubeCamera(0.1, 65, cubeRT);

  const updateEnv = (rotDeg = 0) => {
    envRig.rotation.y = rotDeg * Math.PI / 180;
    const prevTM = renderer.toneMapping;
    const prevRT = renderer.getRenderTarget();
    const prevAC = renderer.autoClear;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = true;
    cubeCam.update(renderer, envScene);
    renderer.toneMapping = prevTM;
    renderer.autoClear = prevAC;
    renderer.setRenderTarget(prevRT);
  };
  updateEnv(0);

  return {
    envTex: cubeRT.texture,
    updateEnv,
    dispose() {
      cubeRT.dispose();
      disposables.forEach((d) => d?.dispose?.());
    }
  };
}

function createGlowTex(THREE, innerHex, outerHex, stopMid = 0.44) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const ci = new THREE.Color(innerHex);
  const co = new THREE.Color(outerHex);
  const g = ctx.createRadialGradient(128, 128, 2, 128, 128, 126);
  g.addColorStop(0.0, `rgba(${Math.round(ci.r * 255)},${Math.round(ci.g * 255)},${Math.round(ci.b * 255)},1.0)`);
  g.addColorStop(stopMid, `rgba(${Math.round(co.r * 255)},${Math.round(co.g * 255)},${Math.round(co.b * 255)},0.48)`);
  g.addColorStop(1.0, `rgba(${Math.round(co.r * 255)},${Math.round(co.g * 255)},${Math.round(co.b * 255)},0.0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ============================================================================
 * 3. Shared Pass-2 (Thickness) & Pass-3 (Back-Face Normal) Shader Materials
 * ============================================================================ */

function createThicknessMaterial(THREE, uShardPivotArr, uShardOffsetArr, uShardQuatArr) {
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: {
      uShardPivot: { value: uShardPivotArr },
      uShardOffset: { value: uShardOffsetArr },
      uShardQuat: { value: uShardQuatArr }
    },
    vertexShader: `
      in float aFaceType;
      in float aShardId;
      uniform vec3 uShardPivot[40];
      uniform vec3 uShardOffset[40];
      uniform vec4 uShardQuat[40];

      vec3 qrot(vec4 q, vec3 v) {
        return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
      }

      out float vDepth;
      void main() {
        vec3 p = position;
        if (aShardId >= -0.5) {
          int sid = clamp(int(aShardId + 0.5), 0, 39);
          vec3 piv = uShardPivot[sid];
          p = piv + qrot(uShardQuat[sid], position - piv) + uShardOffset[sid];
        }
        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        vDepth = -mvPos.z;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      in float vDepth;
      out vec4 outColor;
      void main() {
        if (gl_FrontFacing) {
          outColor = vec4(0.0, vDepth, 0.0, 0.0);
        } else {
          outColor = vec4(vDepth, 0.0, 1.0, 0.0);
        }
      }
    `
  });
}

function createBackFaceMaterial(THREE, normalMap, isCrimson, uShardPivotArr, uShardOffsetArr, uShardQuatArr) {
  const nScale = isCrimson ? 1.08 : 1.15;
  const nMul = isCrimson ? 'uNormalScale * 0.45' : 'uNormalScale';
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.BackSide,
    depthTest: true,
    depthWrite: true,
    uniforms: {
      uNormalMap: { value: normalMap },
      uNormalScale: { value: nScale },
      uShardPivot: { value: uShardPivotArr },
      uShardOffset: { value: uShardOffsetArr },
      uShardQuat: { value: uShardQuatArr }
    },
    vertexShader: `
      in float aFaceType;
      in float aShardId;
      uniform vec3 uShardPivot[40];
      uniform vec3 uShardOffset[40];
      uniform vec4 uShardQuat[40];

      vec3 qrot(vec4 q, vec3 v) {
        return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
      }

      out vec3 vWorldPos;
      out vec3 vWorldNormal;
      out vec2 vUv;
      out float vDepth;
      out float vFaceType;
      void main() {
        vUv = uv;
        vFaceType = aFaceType;
        vec3 p = position;
        vec3 n = normal;
        if (aShardId >= -0.5) {
          int sid = clamp(int(aShardId + 0.5), 0, 39);
          vec3 piv = uShardPivot[sid];
          vec4 q = uShardQuat[sid];
          p = piv + qrot(q, position - piv) + uShardOffset[sid];
          n = normalize(qrot(q, normal));
        }
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * n);
        vec4 mv = viewMatrix * wp;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uNormalMap;
      uniform float uNormalScale;
      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in vec2 vUv;
      in float vDepth;
      in float vFaceType;
      out vec4 outColor;

      vec3 perturbBackNormal(vec3 N, vec3 pos, vec2 uv) {
        if (vFaceType > 0.5) return N;
        vec3 dp1 = dFdx(pos);
        vec3 dp2 = dFdy(pos);
        vec2 duv1 = dFdx(uv);
        vec2 duv2 = dFdy(uv);
        vec3 dp2perp = cross(dp2, N);
        vec3 dp1perp = cross(N, dp1);
        vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
        vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
        float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
        mat3 TBN = mat3(T * invmax, B * invmax, N);
        vec3 mapN = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
        mapN.xy *= ${nMul};
        return normalize(TBN * mapN);
      }

      void main() {
        vec3 N = perturbBackNormal(normalize(vWorldNormal), vWorldPos, vUv);
        outColor = vec4(N, vDepth);
      }
    `
  });
}

/* ============================================================================
 * 4. Pass-1B Internal Cleavage & Inclusion Shaders (Fluorite V4 vs Crimson v3)
 * ============================================================================ */

function createInternalMaterials(THREE, envTex, hitVec, isCrimson) {
  if (isCrimson) {
    const crackMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uEnvMap: { value: envTex },
        uCrackStrength: { value: 1.30 },
        uIridescence: { value: 1.05 },
        uLightRot: { value: 0.0 },
        uFractured: { value: 0.0 },
        uHitPoint: { value: hitVec.clone() }
      },
      vertexShader: `
        in vec3 aMeta;
        out vec3 vWorldPos;
        out vec3 vLocalPos;
        out vec3 vWorldNormal;
        out vec3 vMeta;
        void main() {
          vMeta = aMeta;
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform samplerCube uEnvMap;
        uniform float uCrackStrength;
        uniform float uIridescence;
        uniform float uLightRot;
        uniform float uFractured;
        uniform vec3 uHitPoint;
        in vec3 vWorldPos;
        in vec3 vLocalPos;
        in vec3 vWorldNormal;
        in vec3 vMeta;
        out vec4 outColor;

        vec3 rotY(vec3 v, float a) {
          float c = cos(a), s = sin(a);
          return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
        }

        vec3 thinFilmRuby(float cosTheta, float filmNm) {
          float d = 2.0 * filmNm * max(cosTheta, 0.14);
          vec3 lam = vec3(645.0, 540.0, 445.0);
          vec3 phase = 6.2831853 * d / lam;
          vec3 irid = 0.5 + 0.5 * cos(phase);
          vec3 rubyFilter = vec3(1.12, 0.46, 0.36);
          return mix(vec3(1.0, 0.45, 0.34), irid * rubyFilter * 1.32, 0.68);
        }

        void main() {
          if (uFractured > 0.5 && length(vLocalPos - uHitPoint) < 0.46) discard;
          float edgeFade = smoothstep(0.02, 0.42, vMeta.x);
          if (edgeFade < 0.01) discard;

          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          if (dot(N, V) < 0.0) N = -N;

          float ndv = clamp(dot(N, V), 0.0, 1.0);
          float grazing = pow(1.0 - ndv, 2.4);
          float fresnel = 0.10 + 0.90 * pow(1.0 - ndv, 2.8);

          vec3 R = reflect(-V, N);
          vec3 envSample = textureLod(uEnvMap, R, 0.45).rgb;

          vec3 L1 = normalize(rotY(vec3(-0.34, 0.86, 0.38), uLightRot));
          vec3 L2 = normalize(rotY(vec3(0.76, 0.52, 0.36), uLightRot));
          float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 72.0) * 1.65;
          float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 54.0) * 1.15;

          float filmNm = vMeta.y * 650.0 + sin(vWorldPos.x * 18.0 + vWorldPos.y * 15.0 + vMeta.z * 20.0) * 52.0;
          vec3 irid = thinFilmRuby(ndv, filmNm);
          vec3 sheenTint = mix(vec3(1.0, 0.42, 0.32), irid, clamp(uIridescence * 0.76, 0.0, 1.0));

          float rimMask = smoothstep(0.42, 0.06, vMeta.x) * smoothstep(0.02, 0.16, vMeta.x);
          vec3 crackRefl = (envSample * 0.42 + vec3(1.0, 0.78, 0.72) * (spec1 + spec2))
                         * sheenTint * (0.24 + 0.76 * fresnel) * edgeFade * uCrackStrength;
          crackRefl += vec3(0.95, 0.26, 0.16) * rimMask * (0.28 + 0.72 * grazing) * uCrackStrength * 0.24;

          float shadowMask = clamp(edgeFade * (0.18 + 0.28 * (1.0 - ndv)) * uCrackStrength * 0.44, 0.0, 0.44);
          outColor = vec4(crackRefl * 0.42, shadowMask);
        }
      `
    });

    const incMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      side: THREE.FrontSide,
      depthWrite: false,
      depthTest: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: {
        uEnvMap: { value: envTex },
        uIntensity: { value: 1.35 },
        uLightRot: { value: 0.0 },
        uFractured: { value: 0.0 },
        uHitPoint: { value: hitVec.clone() }
      },
      vertexShader: `
        in float aSeed;
        out vec3 vWorldPos;
        out vec3 vLocalPos;
        out vec3 vWorldNormal;
        out float vSeed;
        void main() {
          vSeed = aSeed;
          vLocalPos = position;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform samplerCube uEnvMap;
        uniform float uIntensity;
        uniform float uLightRot;
        uniform float uFractured;
        uniform vec3 uHitPoint;
        in vec3 vWorldPos;
        in vec3 vLocalPos;
        in vec3 vWorldNormal;
        in float vSeed;
        out vec4 outColor;

        vec3 rotY(vec3 v, float a) {
          float c = cos(a), s = sin(a);
          return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
        }

        void main() {
          if (uFractured > 0.5 && length(vLocalPos - uHitPoint) < 0.46) discard;
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          if (dot(N, V) < 0.0) N = -N;
          vec3 L1 = normalize(rotY(vec3(-0.34, 0.86, 0.38), uLightRot));
          vec3 L2 = normalize(rotY(vec3(0.74, 0.48, 0.34), uLightRot));
          float spec1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 84.0) * 2.6;
          float spec2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 60.0) * 1.6;
          vec3 env = textureLod(uEnvMap, reflect(-V, N), 0.25).rgb;
          vec3 tint = mix(vec3(1.12, 0.45, 0.28), vec3(1.10, 0.92, 0.86), fract(vSeed * 3.7));
          vec3 col = (env * 0.34 + (spec1 + spec2) * vec3(1.0, 0.88, 0.82)) * tint * uIntensity;
          float darkCore = clamp(0.14 * uIntensity, 0.0, 0.30);
          outColor = vec4(col * 0.48, darkCore);
        }
      `
    });
    return { crackMat, incMat };
  }

  // Fluorite V4 Internal Cleavage & Inclusions
  const crackMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: {
      uEnvMap: { value: envTex },
      uCrackStrength: { value: 1.45 },
      uIridescence: { value: 1.35 },
      uFractured: { value: 0.0 },
      uHitPoint: { value: hitVec.clone() }
    },
    vertexShader: `
      in vec3 aMeta;
      out vec3 vLocalPos;
      out vec3 vWorldPos;
      out vec3 vWorldNormal;
      out vec3 vMeta;
      void main() {
        vLocalPos = position;
        vMeta = aMeta;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform samplerCube uEnvMap;
      uniform float uCrackStrength;
      uniform float uIridescence;
      uniform float uFractured;
      uniform vec3 uHitPoint;
      in vec3 vLocalPos;
      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in vec3 vMeta;
      out vec4 outColor;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float vnoise(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z
        );
      }

      void main() {
        if (uFractured > 0.5 && length(vLocalPos - uHitPoint) < 0.56) discard;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vWorldNormal);
        if (dot(N, V) < 0.0) N = -N;

        float edge = vMeta.x;
        float seed = vMeta.y;
        float ftype = vMeta.z;
        float heroBoost = ftype > 0.25 && ftype < 0.75 ? 1.45 : 1.0;

        float n1 = vnoise(vLocalPos * 22.0 + seed * 19.0);
        float n2 = vnoise(vLocalPos * 46.0 - seed * 13.0);
        float stepLines = pow(0.5 + 0.5 * sin((edge * 22.0 + n1 * 4.5) * 3.14159), 4.0);

        float jaggedFade = smoothstep(0.0, 0.16 + 0.14 * n1, edge);
        float rimLine = exp(-pow((edge - 0.12) * 14.0, 2.0)) * 1.45;

        float NdotV = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = 0.22 + 0.78 * pow(1.0 - NdotV, 1.75);

        vec3 R = reflect(-V, N);
        vec3 envSample = textureLod(uEnvMap, R, 0.30).rgb;
        vec3 baseGlow = envSample * 0.65 + vec3(0.45, 0.50, 0.78) * 0.42;

        float gapNm = 260.0 + seed * 360.0 + (1.0 - edge) * 240.0 + n1 * 125.0;
        float opd = 2.0 * gapNm * (0.45 + 0.55 * NdotV);
        vec3 phase = (6.2831853 * opd) / vec3(640.0, 535.0, 445.0);
        vec3 rainbow = 0.5 + 0.5 * cos(phase);
        rainbow = pow(clamp(rainbow, 0.0, 1.0), vec3(0.85)) * vec3(1.18, 1.08, 1.32);

        float iridAmt = clamp(uIridescence * 0.62 * (ftype > 0.8 ? 0.35 : 1.0), 0.0, 0.95);
        vec3 tint = mix(vec3(0.90, 0.94, 1.12), rainbow, iridAmt);

        float pattern = jaggedFade * (0.34 + 0.66 * stepLines * (0.55 + 0.45 * n2)) + rimLine;
        vec3 flash = baseGlow * tint * fresnel * pattern * heroBoost * uCrackStrength * 0.44;
        float shadowAlpha = clamp((jaggedFade * 0.14 + rimLine * 0.12) * (0.45 + 0.55 * (1.0 - NdotV)) * uCrackStrength * heroBoost * 0.48, 0.0, 0.42);
        outColor = vec4(flash, shadowAlpha);
      }
    `
  });

  const incMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.FrontSide,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    uniforms: {
      uEnvMap: { value: envTex },
      uIntensity: { value: 1.40 },
      uFractured: { value: 0.0 },
      uHitPoint: { value: hitVec.clone() }
    },
    vertexShader: `
      in float aSeed;
      out vec3 vLocalPos;
      out vec3 vWorldPos;
      out vec3 vWorldNormal;
      out float vSeed;
      void main() {
        vLocalPos = position;
        vSeed = aSeed;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform samplerCube uEnvMap;
      uniform float uIntensity;
      uniform float uFractured;
      uniform vec3 uHitPoint;
      in vec3 vLocalPos;
      in vec3 vWorldPos;
      in vec3 vWorldNormal;
      in float vSeed;
      out vec4 outColor;
      void main() {
        if (uFractured > 0.5 && length(vLocalPos - uHitPoint) < 0.56) discard;
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vWorldNormal);
        vec3 R = reflect(-V, N);
        float ndv = max(dot(N, V), 0.0);
        float fres = 0.28 + 0.72 * pow(1.0 - ndv, 1.7);
        vec3 envC = textureLod(uEnvMap, R, 0.18).rgb;
        vec3 tint = mix(vec3(0.80, 0.94, 1.30), vec3(1.25, 0.88, 1.35), vSeed);
        vec3 sparkle = (envC * 0.82 + vec3(0.45, 0.50, 0.80)) * tint * fres * uIntensity * 0.72;
        float darkCore = clamp((1.0 - fres) * 0.25 * uIntensity, 0.0, 0.35);
        outColor = vec4(sparkle, darkCore);
      }
    `
  });

  return { crackMat, incMat };
}

/* ============================================================================
 * 5. Pass-4 Main Optical Crystal Shaders (1:1 Verbatim Port + Scale/HDR Guard)
 * ============================================================================ */

const SHARED_CRYSTAL_VS = `
  in float aFaceType;
  in float aShardId;
  uniform vec3 uShardPivot[40];
  uniform vec3 uShardOffset[40];
  uniform vec4 uShardQuat[40];

  vec3 qrot(vec4 q, vec3 v) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }

  out vec3 vWorldPos;
  out vec3 vLocalPos;
  out vec3 vWorldNormal;
  out vec2 vUv;
  out float vViewDepth;
  out float vFaceType;
  out float vShardId;
  void main() {
    vUv = uv;
    vLocalPos = position;
    vFaceType = aFaceType;
    vShardId = aShardId;
    vec3 p = position;
    vec3 n = normal;
    if (aShardId >= -0.5) {
      int sid = clamp(int(aShardId + 0.5), 0, 39);
      vec3 piv = uShardPivot[sid];
      vec4 q = uShardQuat[sid];
      p = piv + qrot(q, position - piv) + uShardOffset[sid];
      n = normalize(qrot(q, normal));
    }
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * n);
    vec4 mv = viewMatrix * wp;
    vViewDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const FLUORITE_V4_FS = `
  uniform sampler2D uBgMap;
  uniform sampler2D uInternalMap;
  uniform sampler2D uThickMap;
  uniform sampler2D uBackMap;
  uniform samplerCube uEnvMap;
  uniform sampler2D uBaseMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uRoughMap;

  uniform vec2 uResolution;
  uniform float uHasExactThick;
  uniform float uWorldScale;
  uniform float uOutputLinear;
  uniform float uRendererExposure;
  uniform mat3 uCrysMat;
  uniform mat3 uInvModelMat;
  uniform vec4 uShardQuat[40];

  uniform float uIOR;
  uniform float uDispersion;
  uniform float uDensity;
  uniform float uBottomContrast;
  uniform float uBgMix;
  uniform float uTIRStrength;
  uniform float uZoningInfluence;
  uniform float uEdgeGlint;
  uniform float uCreaseSnap;
  uniform float uNormalScale;
  uniform float uExposure;
  uniform float uLightRot;
  uniform vec3 uTopColor;
  uniform vec3 uBottomColor;

  uniform float uEnableVolume;
  uniform float uPhantomStrength;
  uniform float uGrainStrength;
  uniform float uVeilStrength;
  uniform float uHasInternalRT;

  uniform vec3 uHitPoint;
  uniform float uImpactPulse;
  uniform float uHealWave;
  uniform float uHealProgress;

  in vec3 vWorldPos;
  in vec3 vLocalPos;
  in vec3 vWorldNormal;
  in vec2 vUv;
  in float vViewDepth;
  in float vFaceType;
  in float vShardId;
  out vec4 outColor;

  vec3 qrot(vec4 q, vec3 v) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }
  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
          mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
          mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z
    );
  }
  float voronoiEdge3D(vec3 x) {
    vec3 base = floor(x - 0.5);
    float f1 = 8.0, f2 = 8.0;
    for (int k = 0; k <= 1; k++)
    for (int j = 0; j <= 1; j++)
    for (int i = 0; i <= 1; i++) {
      vec3 cell = base + vec3(float(i), float(j), float(k));
      vec3 rnd = 0.14 + 0.72 * hash33(cell);
      vec3 diff = (cell + rnd) - x;
      float d = dot(diff, diff);
      if (d < f1) { f2 = f1; f1 = d; }
      else if (d < f2) { f2 = d; }
    }
    return sqrt(f2) - sqrt(f1);
  }
  float max3(vec3 v) { return max(v.x, max(v.y, v.z)); }

  vec3 perturbConchoidal(vec3 N, vec3 locPos) {
    vec3 rel = locPos - uHitPoint;
    float r = length(rel) + 1e-4;
    vec3 rDir = rel / r;
    float wave = cos(r * 54.0 + vnoise3(locPos * 14.0) * 3.4) * 0.048;
    float stepFine = (vnoise3(locPos * 30.0) - 0.5) * 0.036;
    vec3 tang = normalize(rDir - N * dot(rDir, N) + vec3(1e-5, 2e-5, 0.0));
    vec3 bitang = cross(N, tang);
    return normalize(N + tang * wave + bitang * stepFine);
  }

  vec3 perturbNormal(vec3 N, vec3 pos, vec2 uv) {
    if (vFaceType > 0.5) return perturbConchoidal(N, vLocalPos);
    vec3 dp1 = dFdx(pos);
    vec3 dp2 = dFdy(pos);
    vec2 duv1 = dFdx(uv);
    vec2 duv2 = dFdy(uv);
    vec3 dp2perp = cross(dp2, N);
    vec3 dp1perp = cross(N, dp1);
    vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
    vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
    float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
    mat3 TBN = mat3(T * invmax, B * invmax, N);
    vec3 mapN = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
    mapN.xy *= uNormalScale;
    return normalize(TBN * mapN);
  }

  vec3 rotateY(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
  }

  float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
    vec3 H = normalize(V + L);
    float NdotH = max(dot(N, H), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    float a = max(0.012, rough * rough);
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159265 * denom * denom + 1e-5);
    return D * NdotL * 0.25;
  }

  vec3 acesFilmic(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec2 screenUV = gl_FragCoord.xy / uResolution;
    bool isCleavage = (vFaceType > 0.5);
    bool isShard = (vShardId >= -0.5);
    float invScale = 1.0 / max(uWorldScale, 0.05);

    vec3 Nvert = normalize(vWorldNormal);
    vec3 Nface = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
    if (dot(Nface, Nvert) < 0.0) Nface = -Nface;
    float faceDiff = 1.0 - clamp(dot(Nvert, Nface), 0.0, 1.0);
    float creaseBlend = isCleavage ? 0.90 : smoothstep(0.015, 0.14, faceDiff) * uCreaseSnap;
    vec3 Ngeom = normalize(mix(Nvert, Nface, creaseBlend));

    vec3 N = perturbNormal(Ngeom, vWorldPos, vUv);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 I = -V;
    float NdotV = clamp(dot(N, V), 0.0, 1.0);

    float edgeCurvature = clamp(length(fwidth(Ngeom)) * 4.2 + length(fwidth(N)) * 1.15, 0.0, 1.0);

    vec4 backData = texture(uBackMap, screenUV);
    vec3 Nback = length(backData.rgb) > 0.1 ? normalize(backData.rgb) : -N;
    float dFirst = max(0.025, (backData.a - vViewDepth) * invScale);

    float dSolid = dFirst;
    float layerCount = 1.0;
    if (uHasExactThick > 0.5) {
      vec4 tData = texture(uThickMap, screenUV);
      float exactD = (tData.r - tData.g) * invScale;
      if (exactD > 0.005) {
        dSolid = exactD;
        layerCount = max(1.0, tData.b);
      }
    }
    dSolid = clamp(dSolid, 0.02, 2.8);

    float hNorm = clamp(vLocalPos.y / 1.8614, 0.0, 1.0);
    vec3 origTex = isCleavage ? vec3(0.46, 0.42, 0.72) : texture(uBaseMap, vUv).rgb;
    float origLum = dot(origTex, vec3(0.2126, 0.7152, 0.0722));
    vec3 origChroma = clamp(origTex / max(origLum, 0.05), vec3(0.55), vec3(1.55));
    float darkZone = isCleavage ? 0.0 : clamp(1.0 - smoothstep(0.04, 0.28, origLum), 0.0, 1.0);
    float rough = isCleavage ? 0.020 : clamp(texture(uRoughMap, vUv).g, 0.014, 0.18);

    float disp = uDispersion * 0.016;
    float iorR = max(1.05, uIOR - disp * 0.75);
    float iorG = uIOR;
    float iorB = uIOR + disp * 1.15;

    vec3 refrInR = refract(I, N, 1.0 / iorR);
    vec3 refrInG = refract(I, N, 1.0 / iorG);
    vec3 refrInB = refract(I, N, 1.0 / iorB);

    vec3 exitNormal = -Nback;
    vec3 refrOutR = refract(refrInR, exitNormal, iorR);
    vec3 refrOutG = refract(refrInG, exitNormal, iorG);
    vec3 refrOutB = refract(refrInB, exitNormal, iorB);

    float tirMask = 1.0 - smoothstep(0.01, 0.15, length(refrOutG));
    vec3 tirDirR = reflect(refrInR, exitNormal);
    vec3 tirDirG = reflect(refrInG, exitNormal);
    vec3 tirDirB = reflect(refrInB, exitNormal);

    vec3 dirR = length(refrOutR) > 0.01 ? refrOutR : tirDirR;
    vec3 dirG = length(refrOutG) > 0.01 ? refrOutG : tirDirG;
    vec3 dirB = length(refrOutB) > 0.01 ? refrOutB : tirDirB;

    float refrLod = rough * 3.2 + clamp(dSolid * 0.36, 0.0, 1.0);
    vec3 envRefract = vec3(
      textureLod(uEnvMap, dirR, refrLod).r,
      textureLod(uEnvMap, dirG, refrLod).g,
      textureLod(uEnvMap, dirB, refrLod).b
    );

    vec3 viewN = normalize((viewMatrix * vec4(N - Nback * 0.42, 0.0)).xyz);
    float bendScale = (0.044 + 0.056 * clamp(dFirst, 0.1, 1.4)) * (uIOR - 1.0);
    vec2 offR = viewN.xy * bendScale * (1.0 - uDispersion * 0.16);
    vec2 offG = viewN.xy * bendScale;
    vec2 offB = viewN.xy * bendScale * (1.0 + uDispersion * 0.22);

    vec3 bgRefract = vec3(
      texture(uBgMap, clamp(screenUV - offR, 0.002, 0.998)).r,
      texture(uBgMap, clamp(screenUV - offG, 0.002, 0.998)).g,
      texture(uBgMap, clamp(screenUV - offB, 0.002, 0.998)).b
    );

    vec4 intSample = vec4(0.0);
    if (uHasInternalRT > 0.5 && !isShard) {
      vec3 frontVN = normalize((viewMatrix * vec4(N, 0.0)).xyz);
      vec2 intOff = frontVN.xy * bendScale * 0.55;
      vec2 iuvR = clamp(screenUV - intOff * (1.0 - uDispersion * 0.14), 0.002, 0.998);
      vec2 iuvG = clamp(screenUV - intOff, 0.002, 0.998);
      vec2 iuvB = clamp(screenUV - intOff * (1.0 + uDispersion * 0.18), 0.002, 0.998);
      intSample.r = texture(uInternalMap, iuvR).r;
      intSample.g = texture(uInternalMap, iuvG).g;
      intSample.b = texture(uInternalMap, iuvB).b;
      intSample.a = texture(uInternalMap, iuvG).a;
    }

    float thinSeeThrough = mix(uBgMix, min(0.94, uBgMix + 0.24), exp(-dSolid * 1.4));
    vec3 transmittedLight = mix(envRefract, bgRefract, thinSeeThrough * 0.52) + bgRefract * 0.52;
    transmittedLight *= exp(-intSample.a * 1.35);

    float cosIn = clamp(dot(-refrInG, -Nback), 0.0, 1.0);
    float f0 = pow((uIOR - 1.0) / (uIOR + 1.0), 2.0);
    float internalFresnel = mix(f0 + (1.0 - f0) * pow(1.0 - cosIn, 4.0), 1.0, tirMask);

    vec3 internalRefl = vec3(
      textureLod(uEnvMap, tirDirR, 0.45).r,
      textureLod(uEnvMap, tirDirG, 0.45).g,
      textureLod(uEnvMap, tirDirB, 0.45).b
    );
    vec3 internalBounce = internalRefl * (0.28 + 0.72 * internalFresnel) * uTIRStrength * (isShard ? 1.18 : 1.0);

    float bottomWeight = pow(1.0 - smoothstep(0.06, 0.76, hNorm), 1.25);
    vec3 topTransCol = clamp(uTopColor, vec3(0.08), vec3(0.98));
    vec3 botTransCol = clamp(uBottomColor, vec3(0.015), vec3(0.75));
    vec3 volColor = mix(topTransCol, botTransCol, bottomWeight);
    vec3 zonedCol = clamp(volColor * mix(vec3(1.0), origChroma, uZoningInfluence), vec3(0.012), vec3(0.99));
    vec3 baseSigma = -log(zonedCol);

    float clusterBoost = 1.0
      + bottomWeight * (uBottomContrast - 1.0)
      + clamp(layerCount - 1.0, 0.0, 3.5) * 0.25 * (0.4 + 0.6 * bottomWeight)
      + darkZone * uZoningInfluence * 1.05;

    vec3 backLightDir = normalize(rotateY(vec3(-0.42, 0.68, -0.60), uLightRot));
    float forwardScatter = pow(clamp(dot(V, -backLightDir) * 0.5 + 0.5, 0.0, 1.0), 2.0);

    vec3 transmittance;
    vec3 internalInScatter = vec3(0.0);

    if (uEnableVolume > 0.5) {
      int steps = isShard ? 8 : 20;
      float marchDist = min(dSolid, isShard ? 0.65 : 2.05);
      float dt = marchDist / float(steps);
      float jitter = ign(gl_FragCoord.xy);
      vec3 rayDirLocal = normalize(uInvModelMat * refrInG);
      if (isShard) {
        int sid = clamp(int(vShardId + 0.5), 0, 39);
        vec4 q = uShardQuat[sid];
        rayDirLocal = normalize(qrot(vec4(-q.xyz, q.w), rayDirLocal));
      }

      vec3 cTopCube = uCrysMat * vec3(-0.08, 1.26, 0.04);
      vec3 cMidCube = uCrysMat * vec3(0.26, 0.74, 0.02);
      vec3 cBotCube = uCrysMat * vec3(-0.18, 0.48, -0.04);

      vec3 runT = vec3(1.0);
      vec3 accumGlow = vec3(0.0);

      for (int s = 0; s < 20; s++) {
        if (s >= steps) break;
        float t = (float(s) + jitter) * dt;
        vec3 pLoc = vLocalPos + rayDirLocal * t;
        vec3 pc = uCrysMat * pLoc;

        float phNorm = clamp(pLoc.y / 1.8614, 0.0, 1.0);
        float pBotW = pow(1.0 - smoothstep(0.06, 0.76, phNorm), 1.25);

        float nWarp = (vnoise3(pc * 4.2) - 0.5) * 0.024;
        float dCube1 = max3(abs(pc - cTopCube)) + nWarp;
        float dCube2 = max3(abs(pc - cMidCube)) * 1.12 + nWarp;
        float dCube3 = max3(abs(pc - cBotCube)) * 1.20 + nWarp;
        float boxD = min(dCube1, min(dCube2, dCube3));

        float b1 = exp(-pow((boxD - 0.19) * 19.0, 2.0));
        float b2 = exp(-pow((boxD - 0.35) * 17.0, 2.0));
        float b3 = exp(-pow((boxD - 0.51) * 18.0, 2.0));
        float phantomBand = clamp(b1 * 1.15 + b2 * 1.25 + b3 * 1.05, 0.0, 1.65) * uPhantomStrength;
        float phantomEdge = (exp(-pow((boxD - 0.19) * 34.0, 2.0))
                           + exp(-pow((boxD - 0.35) * 32.0, 2.0)) * 1.1
                           + exp(-pow((boxD - 0.51) * 34.0, 2.0))) * uPhantomStrength;

        float vEdge = voronoiEdge3D(pc * 2.85);
        float grainWall = smoothstep(0.14, 0.012, vEdge) * (0.48 + 0.52 * pBotW) * uGrainStrength;
        float grainGlint = smoothstep(0.065, 0.006, vEdge) * (0.38 + 0.62 * forwardScatter) * uGrainStrength;

        float octSheet = pow(0.5 + 0.5 * sin(dot(pc, vec3(1.0, 1.0, 1.0)) * 11.0 + vnoise3(pc * 3.6) * 3.0), 2.2);
        float fbm = vnoise3(pc * 4.4) * 0.65 + vnoise3(pc * 9.5 + vec3(4.1, 1.7, 2.3)) * 0.35;
        float upperBias = smoothstep(0.22, 0.84, phNorm) * smoothstep(0.68, -0.42, pLoc.x);
        float veilDens = smoothstep(0.42, 0.80, fbm) * (0.32 + 0.68 * octSheet) * (0.28 + 0.72 * upperBias) * uVeilStrength;

        vec3 phantomSigma = vec3(2.85, 3.45, 0.62) * phantomBand * 1.65;
        vec3 grainSigma = vec3(1.95, 2.55, 0.85) * grainWall * 1.45;
        vec3 stepSigma = baseSigma * (uDensity * clusterBoost * 0.82) + phantomSigma + grainSigma + vec3(0.40, 0.34, 0.16) * veilDens;

        vec3 stepT = exp(-stepSigma * dt);

        vec3 veilCol = vec3(0.60, 0.72, 1.32) * (0.45 + 0.85 * forwardScatter) * veilDens * 1.35;
        vec3 phantomGlow = vec3(0.50, 0.58, 1.48) * phantomEdge * (0.35 + 0.65 * forwardScatter) * 0.78;
        vec3 grainSpark = vec3(0.72, 0.62, 1.35) * grainGlint * 0.58;
        vec3 stepScat = (veilCol + phantomGlow + grainSpark) * 1.25;

        accumGlow += runT * stepScat * dt;
        runT *= stepT;
      }

      if (dSolid > marchDist) {
        runT *= exp(-baseSigma * (dSolid - marchDist) * uDensity * clusterBoost);
      }
      transmittance = runT;
      internalInScatter = accumGlow;
    } else {
      float opticalPath = dSolid * uDensity * clusterBoost;
      transmittance = exp(-baseSigma * opticalPath);
      float upperLeftMask = smoothstep(0.40, 0.86, hNorm) * smoothstep(0.55, -0.45, vLocalPos.x);
      float cloudThickness = smoothstep(0.15, 0.95, dSolid) * exp(-dSolid * 0.45);
      internalInScatter = vec3(0.56, 0.64, 1.18) * (0.45 + 0.85 * forwardScatter) * upperLeftMask * cloudThickness * uVeilStrength * 0.45;
    }

    vec3 halfPathT = exp(-baseSigma * dFirst * 0.34 * uDensity * (0.7 + 0.5 * bottomWeight));
    vec3 explicitInternalRadiance = intSample.rgb * halfPathT * 1.15;

    vec3 tirTransmittance = exp(-baseSigma * (dFirst * 1.15 + dSolid * 0.30) * uDensity * (0.72 + 0.58 * bottomWeight));
    vec3 thinGlow = vec3(0.52, 0.50, 1.16) * exp(-dSolid * 2.25) * (0.25 + 0.75 * hNorm) * (isShard ? 0.32 : 0.24);

    vec3 interiorColor = transmittedLight * transmittance
                       + internalBounce * tirTransmittance * 0.64
                       + internalInScatter
                       + explicitInternalRadiance
                       + thinGlow;

    float fresnel = f0 + (1.0 - f0) * pow(1.0 - NdotV, 5.0);
    float crystalFresnel = clamp(fresnel * 1.38 + edgeCurvature * (isCleavage ? 0.28 : 0.22) * uEdgeGlint, 0.0, 0.96);

    vec3 Rsurf = reflect(I, N);
    vec3 surfRefl = textureLod(uEnvMap, Rsurf, rough * 3.8).rgb;
    vec3 coatRefl = textureLod(uEnvMap, reflect(I, normalize(mix(Ngeom, N, 0.65))), 0.18).rgb;
    vec3 totalRefl = mix(surfRefl, coatRefl, 0.58);

    vec3 L1 = normalize(rotateY(vec3(-0.38, 0.82, 0.42), uLightRot));
    vec3 L2 = normalize(rotateY(vec3(0.78, 0.52, 0.34), uLightRot));
    vec3 L3 = normalize(rotateY(vec3(-0.25, 0.72, -0.65), uLightRot));
    float spec1 = ggxSpec(N, V, L1, max(0.032, rough * 0.68)) * 1.72;
    float spec2 = ggxSpec(N, V, L2, max(0.028, rough * 0.58)) * 1.38;
    float spec3 = ggxSpec(N, V, L3, max(0.042, rough * 0.78)) * 1.08;
    vec3 ggxHighlights = vec3(1.0, 0.99, 0.98) * spec1
                       + vec3(0.86, 0.93, 1.0) * spec2
                       + vec3(0.82, 0.80, 1.0) * spec3;

    vec3 edgeSparkle = vec3(0.92, 0.91, 1.0) * edgeCurvature * (0.26 + 0.74 * fresnel)
                     * (0.38 + 0.62 * clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0))
                     * uEdgeGlint * (isCleavage ? 0.92 : 0.75);

    float distToHit = length(vLocalPos - uHitPoint);
    vec3 fxGlow = vec3(0.0);
    if (uImpactPulse > 0.002) {
      float shockZone = exp(-distToHit * 3.6) * (isCleavage ? 1.45 : 0.45);
      fxGlow += vec3(0.92, 0.78, 1.75) * shockZone * (edgeCurvature * 1.2 + 0.32) * uImpactPulse;
    }
    if (uHealWave > 0.002) {
      float waveRing = exp(-pow((distToHit - uHealProgress * 0.95) * 9.5, 2.0));
      float seamWeight = isCleavage ? 1.45 : 0.72;
      fxGlow += mix(vec3(0.72, 0.55, 1.45), vec3(0.82, 0.96, 1.30), 0.48) * waveRing * (0.45 + edgeCurvature * 1.2) * seamWeight * uHealWave;
    }

    vec3 finalLinear = interiorColor * (1.0 - crystalFresnel * 0.78)
                     + totalRefl * crystalFresnel
                     + ggxHighlights * 0.45
                     + edgeSparkle
                     + fxGlow;

    if (uOutputLinear > 0.5) {
      vec3 hdrCol = finalLinear * (uExposure / max(uRendererExposure, 0.1));
      outColor = vec4(min(hdrCol, vec3(2.4)), 1.0);
    } else {
      vec3 mapped = acesFilmic(finalLinear * uExposure);
      vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
      outColor = vec4(srgb, 1.0);
    }
  }
`;

const CRIMSON_V3_FS = `
  uniform sampler2D uBgMap;
  uniform sampler2D uInternalMap;
  uniform sampler2D uThickMap;
  uniform sampler2D uBackMap;
  uniform samplerCube uEnvMap;
  uniform sampler2D uBaseMap;
  uniform sampler2D uNormalMap;
  uniform sampler2D uRoughMap;

  uniform vec2 uResolution;
  uniform float uHasExactThick;
  uniform float uWorldScale;
  uniform float uOutputLinear;
  uniform float uRendererExposure;
  uniform mat3 uCrysMat;
  uniform mat3 uInvModelMat;
  uniform vec4 uShardQuat[40];

  uniform float uIOR;
  uniform float uDispersion;
  uniform float uDensity;
  uniform float uBottomContrast;
  uniform float uBgMix;
  uniform float uTIRStrength;
  uniform float uZoningInfluence;
  uniform float uEdgeGlint;
  uniform float uCreaseSnap;
  uniform float uNormalScale;
  uniform float uExposure;
  uniform float uLightRot;
  uniform float uChromaBoost;
  uniform vec3 uTopColor;
  uniform vec3 uBottomColor;

  uniform float uEnableVolume;
  uniform float uPhantomStrength;
  uniform float uGrainStrength;
  uniform float uVeilStrength;
  uniform float uHasInternalRT;

  uniform vec3 uHitPoint;
  uniform float uImpactPulse;
  uniform float uHealWave;
  uniform float uHealProgress;

  in vec3 vWorldPos;
  in vec3 vLocalPos;
  in vec3 vWorldNormal;
  in vec2 vUv;
  in float vViewDepth;
  in float vFaceType;
  in float vShardId;
  out vec4 outColor;

  vec3 qrot(vec4 q, vec3 v) {
    return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }
  float ign(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }
  vec3 hash33(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
          mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
          mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y), f.z
    );
  }
  float voronoiEdge3D(vec3 x) {
    vec3 base = floor(x - 0.5);
    float f1 = 8.0, f2 = 8.0;
    for (int k = 0; k <= 1; k++)
    for (int j = 0; j <= 1; j++)
    for (int i = 0; i <= 1; i++) {
      vec3 cell = base + vec3(float(i), float(j), float(k));
      vec3 pt = cell + 0.12 + 0.76 * hash33(cell);
      vec3 diff = pt - x;
      float d = dot(diff, diff);
      if (d < f1) { f2 = f1; f1 = d; }
      else if (d < f2) { f2 = d; }
    }
    return sqrt(f2) - sqrt(f1);
  }
  vec3 rotateY(vec3 v, float a) {
    float c = cos(a), s = sin(a);
    return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
  }

  vec3 perturbConchoidal(vec3 N, vec3 locPos) {
    vec3 rel = locPos - uHitPoint;
    float r = length(rel) + 1e-4;
    vec3 rDir = rel / r;
    float wave = cos(r * 58.0 + vnoise3(locPos * 14.0) * 3.8) * 0.055;
    float stepFine = (vnoise3(locPos * 32.0) - 0.5) * 0.040;
    vec3 tang = normalize(rDir - N * dot(rDir, N) + vec3(1e-5, 2e-5, 0.0));
    vec3 bitang = cross(N, tang);
    return normalize(N + tang * wave + bitang * stepFine);
  }

  vec3 perturbNormal(vec3 N, vec3 pos, vec2 uv) {
    if (vFaceType > 0.5) return perturbConchoidal(N, vLocalPos);
    vec3 dp1 = dFdx(pos);
    vec3 dp2 = dFdy(pos);
    vec2 duv1 = dFdx(uv);
    vec2 duv2 = dFdy(uv);
    vec3 dp2perp = cross(dp2, N);
    vec3 dp1perp = cross(N, dp1);
    vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
    vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
    float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-8);
    mat3 TBN = mat3(T * invmax, B * invmax, N);
    vec3 mapN = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
    mapN.xy *= uNormalScale * 0.44;
    return normalize(TBN * mapN);
  }

  float ggxSpec(vec3 N, vec3 V, vec3 L, float roughness) {
    vec3 H = normalize(V + L);
    float NdotH = max(dot(N, H), 0.0);
    float NdotL = max(dot(N, L), 0.0);
    float a = max(0.008, roughness * roughness);
    float a2 = a * a;
    float denom = NdotH * NdotH * (a2 - 1.0) + 1.0;
    float D = a2 / (3.14159265 * denom * denom + 1e-5);
    return D * NdotL * 0.25;
  }

  vec3 acesFilmic(vec3 x) {
    const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
    return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
  }

  void main() {
    vec2 screenUV = gl_FragCoord.xy / uResolution;
    bool isCleavage = (vFaceType > 0.5);
    bool isShard = (vShardId >= -0.5);
    float invScale = 1.0 / max(uWorldScale, 0.05);

    vec3 Nvert = normalize(vWorldNormal);
    vec3 Nface = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
    if (dot(Nface, Nvert) < 0.0) Nface = -Nface;
    float faceDiff = 1.0 - clamp(dot(Nvert, Nface), 0.0, 1.0);
    float creaseBlend = isCleavage ? 0.92 : smoothstep(0.010, 0.11, faceDiff) * uCreaseSnap;
    vec3 Ngeom = normalize(mix(Nvert, Nface, creaseBlend));

    vec3 N = perturbNormal(Ngeom, vWorldPos, vUv);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 I = -V;
    float NdotV = clamp(dot(N, V), 0.0, 1.0);

    float hNorm = clamp(vLocalPos.y / 1.9389, 0.0, 1.0);
    vec3 origTex = isCleavage ? vec3(0.42, 0.06, 0.07) : texture(uBaseMap, vUv).rgb;
    float origLum = dot(origTex, vec3(0.2126, 0.7152, 0.0722));
    float darkZone = isCleavage ? 0.0 : clamp(1.0 - smoothstep(0.015, 0.14, origLum), 0.0, 1.0);
    float brightFace = isCleavage ? 0.85 : smoothstep(0.06, 0.28, origTex.r);
    float rough = isCleavage ? 0.022 : clamp(texture(uRoughMap, vUv).g, 0.015, 0.20);

    float smoothFacet = isCleavage ? 1.0 : smoothstep(0.162, 0.072, rough);
    float baseZone = smoothstep(0.26, 0.04, hNorm);
    float pillarCleanMask = isCleavage ? 1.0 : clamp(smoothFacet * (1.0 - baseZone * 0.65), 0.0, 1.0);

    float geomEdgeRaw = length(fwidth(Ngeom));
    float sharpRidge = smoothstep(0.12, 0.42, geomEdgeRaw);

    vec4 backData = texture(uBackMap, screenUV);
    vec3 Nback = length(backData.rgb) > 0.1 ? normalize(backData.rgb) : -N;
    float dFirst = max(0.025, (backData.a - vViewDepth) * invScale);
    float dSolid = dFirst;
    float layerCount = 1.0;

    if (uHasExactThick > 0.5) {
      vec4 tData = texture(uThickMap, screenUV);
      float exactD = (tData.r - tData.g) * invScale;
      if (exactD > 0.008) {
        dSolid = exactD;
        layerCount = max(1.0, tData.b);
      }
    }
    dSolid = clamp(dSolid, 0.025, 2.8);
    float dEff = dSolid + (isShard ? 0.05 : 0.08);

    float disp = uDispersion * 0.020;
    float iorR = max(1.10, uIOR - disp * 0.75);
    float iorG = uIOR;
    float iorB = uIOR + disp * 1.15;

    vec3 refrInR = refract(I, N, 1.0 / iorR);
    vec3 refrInG = refract(I, N, 1.0 / iorG);
    vec3 refrInB = refract(I, N, 1.0 / iorB);

    vec3 exitNormal = -Nback;
    vec3 refrOutR = refract(refrInR, exitNormal, iorR);
    vec3 refrOutG = refract(refrInG, exitNormal, iorG);
    vec3 refrOutB = refract(refrInB, exitNormal, iorB);

    float tirMask = 1.0 - smoothstep(0.01, 0.15, length(refrOutG));
    vec3 tirDirR = reflect(refrInR, exitNormal);
    vec3 tirDirG = reflect(refrInG, exitNormal);
    vec3 tirDirB = reflect(refrInB, exitNormal);

    vec3 dirR = length(refrOutR) > 0.01 ? refrOutR : tirDirR;
    vec3 dirG = length(refrOutG) > 0.01 ? refrOutG : tirDirG;
    vec3 dirB = length(refrOutB) > 0.01 ? refrOutB : tirDirB;

    float refrLod = rough * 2.1 + clamp(dSolid * 0.20, 0.0, 0.65);
    vec3 envRefract = vec3(
      textureLod(uEnvMap, dirR, refrLod).r,
      textureLod(uEnvMap, dirG, refrLod).g,
      textureLod(uEnvMap, dirB, refrLod).b
    );
    vec3 envRefractSoft = textureLod(uEnvMap, normalize(mix(dirG, refrInG, 0.45)), refrLod + 1.15).rgb;
    vec3 studioRefract = envRefract * 0.80 + envRefractSoft * 0.34;

    vec3 viewN = normalize((viewMatrix * vec4(N - Nback * 0.44, 0.0)).xyz);
    float bendScale = (0.044 + 0.052 * clamp(dFirst, 0.08, 1.35)) * clamp(uIOR - 1.0, 0.25, 1.25);
    vec2 offR = viewN.xy * bendScale * (1.0 - uDispersion * 0.16);
    vec2 offG = viewN.xy * bendScale;
    vec2 offB = viewN.xy * bendScale * (1.0 + uDispersion * 0.22);

    vec3 bgRefract = vec3(
      texture(uBgMap, clamp(screenUV - offR, 0.002, 0.998)).r,
      texture(uBgMap, clamp(screenUV - offG, 0.002, 0.998)).g,
      texture(uBgMap, clamp(screenUV - offB, 0.002, 0.998)).b
    );

    vec4 intSample = vec4(0.0);
    if (uHasInternalRT > 0.5 && !isShard) {
      vec3 frontVN = normalize((viewMatrix * vec4(N, 0.0)).xyz);
      vec2 intOff = frontVN.xy * bendScale * 0.54;
      vec2 iuvR = clamp(screenUV - intOff * (1.0 - uDispersion * 0.14), 0.002, 0.998);
      vec2 iuvG = clamp(screenUV - intOff, 0.002, 0.998);
      vec2 iuvB = clamp(screenUV - intOff * (1.0 + uDispersion * 0.18), 0.002, 0.998);
      intSample.r = texture(uInternalMap, iuvR).r;
      intSample.g = texture(uInternalMap, iuvG).g;
      intSample.b = texture(uInternalMap, iuvB).b;
      intSample.a = texture(uInternalMap, iuvG).a;
    }

    float effBgMix = min(uBgMix, 0.34);
    float thinSeeThrough = mix(effBgMix, min(0.65, effBgMix + 0.16), exp(-dSolid * 1.8));
    vec3 transmittedLight = mix(studioRefract, bgRefract, thinSeeThrough);
    transmittedLight *= exp(-intSample.a * 1.40);

    float cosIn = clamp(dot(-refrInG, -Nback), 0.0, 1.0);
    float f0 = pow((uIOR - 1.0) / (uIOR + 1.0), 2.0);
    float internalFresnel = mix(f0 + (1.0 - f0) * pow(1.0 - cosIn, 3.6), 1.0, tirMask);

    vec3 internalRefl = vec3(
      textureLod(uEnvMap, tirDirR, 0.22).r,
      textureLod(uEnvMap, tirDirG, 0.22).g,
      textureLod(uEnvMap, tirDirB, 0.22).b
    );
    vec3 tirBounce2 = textureLod(uEnvMap, reflect(tirDirG, -N), 0.55).rgb;
    vec3 internalBounce = (internalRefl * 0.85 + tirBounce2 * 0.28) * (0.28 + 0.72 * internalFresnel) * uTIRStrength * (isShard ? 1.18 : 1.0);

    float coreDepthW = smoothstep(0.18, 1.65, dEff);
    float baseMatrixW = pow(1.0 - smoothstep(0.04, 0.70, hNorm), 1.30);
    float depthMix = clamp(coreDepthW * 0.64 + baseMatrixW * 0.36, 0.0, 1.0);

    vec3 topColLin = clamp(uTopColor, vec3(0.02, 0.0003, 0.0002), vec3(0.92, 0.45, 0.45));
    vec3 botColLin = clamp(uBottomColor, vec3(0.004, 0.0001, 0.0001), vec3(0.36, 0.10, 0.10));

    vec3 rawSigTop = -log(topColLin);
    vec3 rawSigBot = -log(botColLin);
    float minTop = min(rawSigTop.r, min(rawSigTop.g, rawSigTop.b));
    float minBot = min(rawSigBot.r, min(rawSigBot.g, rawSigBot.b));
    vec3 sigTop = minTop * 0.72 + (rawSigTop - minTop) * (1.0 + 2.10 * uChromaBoost);
    vec3 sigBot = minBot * 0.78 + (rawSigBot - minBot) * (1.0 + 1.50 * uChromaBoost);
    vec3 baseSigma = mix(sigTop, sigBot, depthMix);

    float grooveAbsorb = mix(1.0, 1.38 - 0.62 * brightFace, uZoningInfluence);
    float clusterBoost = (1.0
      + baseMatrixW * (uBottomContrast - 1.0) * 0.36
      + clamp(layerCount - 1.0, 0.0, 3.0) * 0.14
      + darkZone * uZoningInfluence * 0.95) * grooveAbsorb;

    vec3 backLightDir = normalize(rotateY(vec3(-0.22, -0.25, -0.94), uLightRot));
    float forwardScatter = pow(clamp(dot(V, -backLightDir) * 0.5 + 0.5, 0.0, 1.0), 2.2);

    vec3 transmittance;
    vec3 internalInScatter = vec3(0.0);

    if (uEnableVolume > 0.5) {
      int steps = isShard ? 8 : 18;
      float marchDist = min(dEff, isShard ? 0.65 : 2.05);
      float dt = marchDist / float(steps);
      float jitter = ign(gl_FragCoord.xy);
      vec3 rayDirLocal = normalize(uInvModelMat * refrInG);
      if (isShard) {
        int sid = clamp(int(vShardId + 0.5), 0, 39);
        vec4 q = uShardQuat[sid];
        rayDirLocal = normalize(qrot(vec4(-q.xyz, q.w), rayDirLocal));
      }

      vec3 cHero = uCrysMat * vec3(0.00, 1.05, 0.05);
      vec3 cTwin = uCrysMat * vec3(0.38, 0.66, 0.14);
      vec3 cLeft = uCrysMat * vec3(-0.36, 0.78, 0.08);

      vec3 runT = vec3(1.0);
      vec3 accumGlow = vec3(0.0);

      for (int s = 0; s < 18; s++) {
        if (s >= steps) break;
        float t = (float(s) + jitter) * dt;
        vec3 pLoc = vLocalPos + rayDirLocal * t;
        vec3 pc = uCrysMat * pLoc;

        float phNorm = clamp(pLoc.y / 1.9389, 0.0, 1.0);
        float pBotW = pow(1.0 - smoothstep(0.04, 0.65, phNorm), 1.2);

        float nWarp = (vnoise3(pc * 4.4) - 0.5) * 0.020;
        vec3 d1 = abs(pc - cHero);
        vec3 d2 = abs(pc - cTwin);
        vec3 d3 = abs(pc - cLeft);
        float pBox1 = max(max(d1.x * 1.28, d1.y), d1.z * 0.62) + nWarp;
        float pBox2 = max(max(d2.x * 1.24, d2.y), d2.z * 0.70) * 1.15 + nWarp;
        float pBox3 = max(max(d3.x * 1.24, d3.y), d3.z * 0.74) * 1.22 + nWarp;
        float prismD = min(pBox1, min(pBox2, pBox3));

        float b1 = exp(-pow((prismD - 0.18) * 19.0, 2.0));
        float b2 = exp(-pow((prismD - 0.34) * 17.5, 2.0));
        float b3 = exp(-pow((prismD - 0.50) * 18.0, 2.0));
        float lamella = pow(0.5 + 0.5 * sin(pc.y * 24.0 + nWarp * 16.0), 4.0) * 0.38;
        float phantomBand = clamp(b1 * 1.05 + b2 * 1.12 + b3 * 0.90 + lamella * 0.45, 0.0, 1.45) * uPhantomStrength;
        float phantomEdge = (exp(-pow((prismD - 0.18) * 38.0, 2.0))
                           + exp(-pow((prismD - 0.34) * 36.0, 2.0)) * 1.05
                           + exp(-pow((prismD - 0.50) * 38.0, 2.0))) * uPhantomStrength;

        float vEdge = voronoiEdge3D(pc * 2.95);
        float grainWall = smoothstep(0.13, 0.010, vEdge) * (0.42 + 0.58 * pBotW) * uGrainStrength;
        float grainGlint = smoothstep(0.052, 0.005, vEdge) * (0.35 + 0.65 * forwardScatter) * uGrainStrength;

        float fbm = vnoise3(pc * 4.2) * 0.65 + vnoise3(pc * 9.2 + vec3(3.1, 2.4, 1.9)) * 0.35;
        float basalPlane = pow(0.5 + 0.5 * sin(pc.z * 12.5 + fbm * 3.0), 2.2);
        float veilDens = smoothstep(0.44, 0.82, fbm) * (0.35 + 0.65 * basalPlane) * uVeilStrength;

        vec3 phantomSigma = vec3(0.42, 4.80, 5.60) * phantomBand * 0.95;
        vec3 grainSigma = vec3(0.58, 3.90, 4.80) * grainWall * 0.90;
        vec3 stepSigma = baseSigma * (uDensity * clusterBoost * 0.80) + phantomSigma + grainSigma + vec3(0.18, 1.10, 1.40) * veilDens;

        vec3 stepT = exp(-stepSigma * dt);

        vec3 veilCol = vec3(0.46, 0.022, 0.012) * (0.35 + 0.65 * forwardScatter) * veilDens * 0.42;
        vec3 phantomGlow = vec3(0.65, 0.032, 0.018) * phantomEdge * (0.35 + 0.65 * forwardScatter) * 0.28;
        vec3 grainSpark = vec3(0.60, 0.045, 0.018) * grainGlint * 0.24;
        vec3 stepScat = (veilCol + phantomGlow + grainSpark);

        accumGlow += runT * stepScat * dt;
        runT *= stepT;
      }

      if (dEff > marchDist) {
        runT *= exp(-baseSigma * (dEff - marchDist) * uDensity * clusterBoost);
      }
      transmittance = runT;
      internalInScatter = accumGlow;
    } else {
      float opticalPath = dEff * uDensity * clusterBoost;
      transmittance = exp(-baseSigma * opticalPath);
    }

    vec3 halfPathT = exp(-baseSigma * (dFirst + 0.08) * 0.36 * uDensity * (0.72 + 0.42 * baseMatrixW));
    vec3 explicitInternalRadiance = intSample.rgb * halfPathT * 0.96;

    vec3 tirTransmittance = exp(-baseSigma * ((dFirst + 0.08) * 0.72 + dEff * 0.22) * uDensity * (0.68 + 0.44 * baseMatrixW));

    vec3 interiorColor = transmittedLight * transmittance
                       + internalBounce * tirTransmittance * 0.80
                       + internalInScatter
                       + explicitInternalRadiance;

    vec3 Lkey = normalize(rotateY(vec3(-0.34, 0.86, 0.38), uLightRot));
    vec3 L2 = normalize(rotateY(vec3(0.76, 0.54, 0.36), uLightRot));
    vec3 L3 = normalize(rotateY(vec3(-0.28, 0.68, -0.68), uLightRot));
    if (!isCleavage) {
      interiorColor *= mix(vec3(1.0), clamp(origTex * 2.2 + vec3(0.55, 0.48, 0.48), vec3(0.62), vec3(1.25)), uZoningInfluence * 0.35);
    }

    float fresnel = f0 + (1.0 - f0) * pow(1.0 - NdotV, 5.0);
    float envShadowAO = isShard ? 1.0 : mix(0.28, 1.0, smoothstep(-0.55, 0.22, Ngeom.y));
    float topBevelMirror = smoothstep(0.58, 0.95, Ngeom.y) * smoothFacet * 0.14;
    float crystalFresnel = clamp(fresnel * mix(0.38, 1.0, smoothFacet) * envShadowAO + topBevelMirror, 0.0, 0.86);

    vec3 Rsurf = reflect(I, N);
    float surfLod = mix(3.4, rough * 2.4, smoothFacet);
    vec3 surfRefl = textureLod(uEnvMap, Rsurf, surfLod).rgb;
    vec3 coatRefl = textureLod(uEnvMap, reflect(I, normalize(mix(Ngeom, N, 0.55))), 0.10).rgb;
    vec3 totalRefl = mix(surfRefl, coatRefl, smoothFacet * 0.72) * envShadowAO;

    float specGate = mix(0.32, 1.0, smoothFacet) * envShadowAO;
    float spec1 = ggxSpec(N, V, Lkey, max(0.016, rough * 0.45)) * 1.68 * specGate;
    float spec2 = ggxSpec(N, V, L2, max(0.015, rough * 0.42)) * 1.28 * specGate;
    float spec3 = ggxSpec(N, V, L3, max(0.028, rough * 0.62)) * 0.84 * specGate;
    vec3 ggxHighlights = vec3(0.98, 0.99, 1.00) * spec1
                       + vec3(0.84, 0.93, 1.00) * spec2
                       + vec3(1.00, 0.62, 0.52) * spec3;

    vec3 H1 = normalize(V + Lkey);
    vec3 H2 = normalize(V + L2);
    vec3 H3 = normalize(V + L3);
    float ridgeSpec = clamp(
      pow(max(dot(Ngeom, H1), 0.0), 14.0) * 1.15
    + pow(max(dot(Ngeom, H2), 0.0), 12.0) * 0.90
    + pow(max(dot(Ngeom, H3), 0.0), 10.0) * 0.65,
      0.0, 1.35
    );
    float viewRim = 0.25 + 0.75 * pow(1.0 - NdotV, 2.2);

    vec3 crispWhiteRidge = vec3(0.96, 0.98, 1.00) * sharpRidge * ridgeSpec * pillarCleanMask * envShadowAO * (isCleavage ? 0.88 : 0.68);
    vec3 rubyPrismEdge = vec3(1.00, 0.12, 0.05) * sharpRidge * viewRim * (0.28 + 0.55 * pillarCleanMask) * (0.35 + 0.65 * envShadowAO) * (isCleavage ? 0.62 : 0.44);
    vec3 edgeSparkle = (crispWhiteRidge + rubyPrismEdge) * uEdgeGlint;

    float distToHit = length(vLocalPos - uHitPoint);
    vec3 fxGlow = vec3(0.0);
    if (uImpactPulse > 0.002) {
      float shockZone = exp(-distToHit * 3.8) * (isCleavage ? 1.55 : 0.55);
      float crackRim = sharpRidge * 1.35 + 0.35;
      fxGlow += vec3(1.85, 0.42, 0.18) * shockZone * crackRim * uImpactPulse;
    }
    if (uHealWave > 0.002) {
      float waveRing = exp(-pow((distToHit - uHealProgress * 0.95) * 9.5, 2.0));
      float seamWeight = isCleavage ? 1.50 : 0.75;
      fxGlow += mix(vec3(1.40, 0.22, 0.12), vec3(0.85, 0.96, 1.25), 0.45) * waveRing * (0.45 + sharpRidge * 1.4) * seamWeight * uHealWave;
    }

    vec3 finalLinear = interiorColor * (1.0 - crystalFresnel * 0.76)
                     + totalRefl * crystalFresnel
                     + ggxHighlights * 0.38
                     + edgeSparkle
                     + fxGlow;

    if (uOutputLinear > 0.5) {
      vec3 hdrCol = finalLinear * (uExposure / max(uRendererExposure, 0.1));
      outColor = vec4(min(hdrCol, vec3(2.4)), 1.0);
    } else {
      vec3 mapped = acesFilmic(finalLinear * uExposure);
      vec3 srgb = pow(mapped, vec3(1.0 / 2.2));
      outColor = vec4(srgb, 1.0);
    }
  }
`;

/* ============================================================================
 * 6. V4 Crystal Rig Instance (Zero-G Fracture + Bezier Reassembly + 5-Pass RT)
 * ============================================================================ */

function easeInOutQuint(t) {
  return t < 0.5 ? 16 * t * t * t * t * t : 1 - Math.pow(-2 * t + 2, 5) / 2;
}

export function createV4CrystalRig(THREE, renderer, asset, envTex, sharedBgRT, opts = {}) {
  const isCrimson = asset.kind === 'crimson';
  const gl = renderer.getContext();
  const hasFloatFBO = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.getExtension('EXT_float_blend');
  const rtType = hasFloatFBO ? THREE.HalfFloatType : THREE.UnsignedByteType;

  const rtW = Math.max(64, opts.width || renderer.domElement.width || 1280);
  const rtH = Math.max(64, opts.height || renderer.domElement.height || 720);
  const makeRT = (scale) => new THREE.WebGLRenderTarget(
    Math.max(64, Math.floor(rtW * scale)),
    Math.max(64, Math.floor(rtH * scale)),
    {
      type: rtType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false
    }
  );
  const internalRT = makeRT(0.75);
  const thickRT = makeRT(0.5);
  const backRT = makeRT(0.75);

  // Per-rig 40-slot GPU shard uniform arrays (1 DrawCall!)
  const uShardPivotArr = Array.from({ length: MAX_SHARDS }, () => new THREE.Vector3());
  const uShardOffsetArr = Array.from({ length: MAX_SHARDS }, () => new THREE.Vector3());
  const uShardQuatArr = Array.from({ length: MAX_SHARDS }, () => new THREE.Vector4(0, 0, 0, 1));

  const meta = asset.meta;
  const hitVec = new THREE.Vector3(...meta.hitPoint);
  const craterNormal = new THREE.Vector3(...meta.craterNormal).normalize();
  const shardMeta = meta.shardMeta || [];
  for (let i = 0; i < shardMeta.length && i < MAX_SHARDS; i++) {
    uShardPivotArr[i].set(...shardMeta[i].pivot);
  }

  const thicknessMat = createThicknessMaterial(THREE, uShardPivotArr, uShardOffsetArr, uShardQuatArr);
  const backFaceMat = createBackFaceMaterial(THREE, asset.texNrm, isCrimson, uShardPivotArr, uShardOffsetArr, uShardQuatArr);
  const { crackMat, incMat } = createInternalMaterials(THREE, envTex, hitVec, isCrimson);

  const baseUniforms = isCrimson ? {
    uIOR: { value: 1.660 },
    uDispersion: { value: 0.95 },
    uDensity: { value: 0.76 },
    uBottomContrast: { value: 1.85 },
    uBgMix: { value: 0.24 },
    uTIRStrength: { value: 1.58 },
    uZoningInfluence: { value: 0.22 },
    uEdgeGlint: { value: 0.95 },
    uCreaseSnap: { value: 0.68 },
    uNormalScale: { value: 1.08 },
    uExposure: { value: 1.12 },
    uLightRot: { value: 0.0 },
    uChromaBoost: { value: 1.05 },
    uTopColor: { value: new THREE.Color('#e01008') },
    uBottomColor: { value: new THREE.Color('#2c0204') },
    uPhantomStrength: { value: 1.15 },
    uGrainStrength: { value: 0.95 },
    uVeilStrength: { value: 0.28 },
  } : {
    uIOR: { value: 1.434 },
    uDispersion: { value: 0.85 },
    uDensity: { value: 0.68 },
    uBottomContrast: { value: 2.05 },
    uBgMix: { value: 0.70 },
    uTIRStrength: { value: 1.22 },
    uZoningInfluence: { value: 0.22 },
    uEdgeGlint: { value: 1.18 },
    uCreaseSnap: { value: 0.48 },
    uNormalScale: { value: 1.15 },
    uExposure: { value: 1.14 },
    uLightRot: { value: 0.0 },
    uTopColor: { value: new THREE.Color('#a59cff') },
    uBottomColor: { value: new THREE.Color('#2c0b5c') },
    uPhantomStrength: { value: 1.35 },
    uGrainStrength: { value: 1.15 },
    uVeilStrength: { value: 0.85 },
  };

  const crystalMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.FrontSide,
    toneMapped: false,
    uniforms: {
      uBgMap: { value: sharedBgRT.texture },
      uInternalMap: { value: internalRT.texture },
      uThickMap: { value: thickRT.texture },
      uBackMap: { value: backRT.texture },
      uEnvMap: { value: envTex },
      uBaseMap: { value: asset.texBase },
      uNormalMap: { value: asset.texNrm },
      uRoughMap: { value: asset.texRcrys },
      uResolution: { value: new THREE.Vector2(rtW, rtH) },
      uHasExactThick: { value: hasFloatFBO ? 1.0 : 0.0 },
      uWorldScale: { value: 1.0 },
      uOutputLinear: { value: 1.0 },
      uRendererExposure: { value: renderer.toneMappingExposure || 1.0 },
      uCrysMat: { value: asset.crysMat.clone() },
      uInvModelMat: { value: new THREE.Matrix3() },
      uShardPivot: { value: uShardPivotArr },
      uShardOffset: { value: uShardOffsetArr },
      uShardQuat: { value: uShardQuatArr },
      ...baseUniforms,
      uEnableVolume: { value: 1.0 },
      uHasInternalRT: { value: 1.0 },
      uHitPoint: { value: hitVec.clone() },
      uImpactPulse: { value: 0.0 },
      uHealWave: { value: 0.0 },
      uHealProgress: { value: 0.0 }
    },
    vertexShader: SHARED_CRYSTAL_VS,
    fragmentShader: isCrimson ? CRIMSON_V3_FS : FLUORITE_V4_FS
  });

  // Root mounted into Tiangong's heroStageTop / heroStageBottom
  const root = new THREE.Group();
  root.name = `v4_crystal_${asset.kind}_${opts.realmSide || 'surface'}`;
  const specimenRoot = new THREE.Group();
  // Shift geometry vertically so crystal's visual centroid sits at root origin
  const centerY = -(meta.model_height || 1.9) * 0.48;
  specimenRoot.position.y = centerY;
  root.add(specimenRoot);

  const realmSide = opts.realmSide || 'surface';
  const makeCrystalLayer = (geo, visible) => {
    const m = new THREE.Mesh(geo, crystalMat);
    m.visible = visible;
    m.frustumCulled = false;
    m.renderOrder = 10;
    m.userData.interactiveType = 'crystal';
    m.userData.realmSide = realmSide;
    m.userData.crystalKind = asset.kind;
    specimenRoot.add(m);
    return m;
  };
  const bodyMesh = makeCrystalLayer(asset.sharedBodyGeo, true);
  const intactMesh = makeCrystalLayer(asset.intactZoneGeo, true);
  const capMesh = makeCrystalLayer(asset.fracturedCapGeo, false);
  const shardsMesh = makeCrystalLayer(asset.shardsGeo, false);

  // Mirrored Pass Scenes (synced to specimenRoot.matrixWorld every rendered frame!)
  const thickScene = new THREE.Scene();
  const thickPivot = new THREE.Group();
  thickScene.add(thickPivot);
  const makePassLayer = (parent, geo, mat, visible) => {
    const m = new THREE.Mesh(geo, mat);
    m.visible = visible;
    m.frustumCulled = false;
    parent.add(m);
    return m;
  };
  const thickBody = makePassLayer(thickPivot, asset.sharedBodyGeo, thicknessMat, true);
  const thickIntact = makePassLayer(thickPivot, asset.intactZoneGeo, thicknessMat, true);
  const thickCap = makePassLayer(thickPivot, asset.fracturedCapGeo, thicknessMat, false);
  const thickShards = makePassLayer(thickPivot, asset.shardsGeo, thicknessMat, false);

  const backScene = new THREE.Scene();
  const backPivot = new THREE.Group();
  backScene.add(backPivot);
  const backBody = makePassLayer(backPivot, asset.sharedBodyGeo, backFaceMat, true);
  const backIntact = makePassLayer(backPivot, asset.intactZoneGeo, backFaceMat, true);
  const backCap = makePassLayer(backPivot, asset.fracturedCapGeo, backFaceMat, false);
  const backShards = makePassLayer(backPivot, asset.shardsGeo, backFaceMat, false);

  const internalScene = new THREE.Scene();
  const internalPivot = new THREE.Group();
  internalScene.add(internalPivot);
  const crackMesh = new THREE.Mesh(asset.fracGeo, crackMat);
  crackMesh.frustumCulled = false;
  internalPivot.add(crackMesh);
  const incMesh = new THREE.Mesh(asset.incGeo, incMat);
  incMesh.frustumCulled = false;
  internalPivot.add(incMesh);

  // Hidden linear backlight snoot (ONLY rendered into bgRT!)
  const snootTex = isCrimson
    ? createGlowTex(THREE, '#fff0e8', '#ff6a50', 0.44)
    : createGlowTex(THREE, '#f4f2ff', '#9c86ff', 0.44);
  const snootMat = new THREE.MeshBasicMaterial({
    map: snootTex,
    transparent: true,
    depthWrite: false,
    toneMapped: false
  });
  const snootGeo = new THREE.PlaneGeometry(5.6, 5.6);
  const backlightHalo = new THREE.Mesh(snootGeo, snootMat);
  backlightHalo.visible = false;

  // 180 Faceted Micro-Crystal Splinters (InstancedMesh)
  const DUST_COUNT = 180;
  const microGeo = new THREE.OctahedronGeometry(0.015, 0);
  microGeo.scale(0.55, 1.85, 0.72);
  const microMat = new THREE.MeshPhysicalMaterial(isCrimson ? {
    color: new THREE.Color('#d8140c'),
    emissive: new THREE.Color('#5a0604'),
    emissiveIntensity: 0.45,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMap: envTex,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.94
  } : {
    color: new THREE.Color('#b4a4ff'),
    emissive: new THREE.Color('#422a94'),
    emissiveIntensity: 0.48,
    roughness: 0.08,
    metalness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMap: envTex,
    envMapIntensity: 2.2,
    transparent: true,
    opacity: 0.92
  });
  const dustInst = new THREE.InstancedMesh(microGeo, microMat, DUST_COUNT);
  dustInst.visible = false;
  dustInst.frustumCulled = false;
  dustInst.renderOrder = 11;
  specimenRoot.add(dustInst);

  const dustData = [];
  let dSeed = isCrimson ? 54321 : 13579;
  const drand = () => { dSeed = (dSeed * 1664525 + 1013904223) >>> 0; return dSeed / 4294967296; };
  for (let i = 0; i < DUST_COUNT; i++) {
    const spreadDir = new THREE.Vector3(
      craterNormal.x + (drand() - 0.5) * 1.35,
      craterNormal.y + (drand() - 0.5) * 1.35,
      craterNormal.z + (drand() - 0.5) * 1.25
    ).normalize();
    const origin = hitVec.clone().addScaledVector(
      new THREE.Vector3(drand() - 0.5, drand() - 0.5, drand() - 0.5),
      0.26
    );
    dustData.push({
      origin,
      dir: spreadDir,
      pos: origin.clone(),
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(drand() * 6.28, drand() * 6.28, drand() * 6.28)),
      spinAxis: new THREE.Vector3(drand() - 0.5, drand() - 0.5, drand() - 0.5).normalize(),
      spinSpeed: (drand() * 2.4 + 0.5) * (drand() < 0.5 ? 1 : -1),
      speed: 0.55 + Math.pow(drand(), 1.5) * 1.55,
      scale: 0.35 + Math.pow(drand(), 2.2) * 1.55,
      phase: drand() * 6.28,
      startPos: new THREE.Vector3(),
      ctrl1: new THREE.Vector3(),
      ctrl2: new THREE.Vector3(),
      startQuat: new THREE.Quaternion(),
      delay: 0.32 + drand() * 0.42,
      dur: 0.95 + drand() * 0.45
    });
  }

  // Per-shard zero-G physics state (all 34 unique anisotropic Voronoi shards!)
  const shardStates = shardMeta.map((sm, i) => {
    const pivot = new THREE.Vector3(...sm.pivot);
    const ejectDir = new THREE.Vector3(...sm.ejectDir).normalize();
    const massNorm = Math.max(0.04, sm.volPct / 0.18);
    const baseTargetDist = (0.20 + 0.44 / (Math.pow(massNorm, 0.34) + 0.38)) * (0.86 + 0.28 * ((i * 29) % 11) / 11.0);
    const sAxis = new THREE.Vector3(
      Math.sin(i * 4.13 + 0.7),
      Math.cos(i * 2.71 + 1.4),
      Math.sin(i * 6.07 + 2.3)
    ).normalize();
    const burstSpin = (1.35 + 1.65 / (Math.pow(massNorm, 0.35) + 0.5)) * (i % 2 === 0 ? 1 : -1);
    const driftSpin = (0.14 + 0.26 / (Math.pow(massNorm, 0.30) + 0.6)) * (i % 2 === 0 ? 1 : -1);
    return {
      id: i,
      pivot,
      ejectDir,
      volPct: sm.volPct,
      distHit: sm.distHit,
      baseTargetDist,
      offset: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      spinAxis: sAxis,
      burstSpin,
      driftSpin,
      floatPhase: i * 1.37 + 0.5,
      floatFreq: 0.42 + (i % 7) * 0.075,
      rStartOff: new THREE.Vector3(),
      rCtrl1: new THREE.Vector3(),
      rCtrl2: new THREE.Vector3(),
      rStartQuat: new THREE.Quaternion(),
      rDelay: 0.0,
      rDur: 1.35
    };
  });

  // Simulation state
  const state = {
    simState: 'INTACT', // 'INTACT' | 'FRACTURED' | 'REASSEMBLING'
    spreadFactor: isCrimson ? 1.34 : 1.08,
    floatAmp: 0.72,
    shardSpinMult: 1.0,
    dustScaleMult: 1.0,
    snootStrength: isCrimson ? 1.15 : 1.12,
    hitStopTimer: 0.0,
    fractureAge: 0.0,
    reassembleTimer: 0.0,
    healPostTimer: 0.0,
    recoilPos: new THREE.Vector3(),
    recoilVel: new THREE.Vector3(),
    recoilRot: new THREE.Vector3(),
    recoilRotVel: new THREE.Vector3(),
  };

  const u = crystalMat.uniforms;
  const tmpObj = new THREE.Object3D();
  const tmpQ = new THREE.Quaternion();
  const tmpQ2 = new THREE.Quaternion();
  const idQuat = new THREE.Quaternion();
  const decPos = new THREE.Vector3();
  const decQuat = new THREE.Quaternion();
  const decScale = new THREE.Vector3();
  const rotMat4 = new THREE.Matrix4();
  const rotMat3 = new THREE.Matrix3();
  const worldCenter = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  const prevClearColor = new THREE.Color();

  function setFracturedVisibility(isFrac) {
    intactMesh.visible = !isFrac;
    capMesh.visible = isFrac;
    shardsMesh.visible = isFrac;

    thickIntact.visible = !isFrac;
    thickCap.visible = isFrac;
    thickShards.visible = isFrac;

    backIntact.visible = !isFrac;
    backCap.visible = isFrac;
    backShards.visible = isFrac;

    dustInst.visible = isFrac;
    crackMat.uniforms.uFractured.value = isFrac ? 1.0 : 0.0;
    incMat.uniforms.uFractured.value = isFrac ? 1.0 : 0.0;
  }

  function triggerShatter(instantHalo = false) {
    state.simState = 'FRACTURED';
    state.fractureAge = instantHalo ? 1.8 : 0.0;
    state.hitStopTimer = instantHalo ? 0.0 : 0.040;
    u.uImpactPulse.value = instantHalo ? 0.0 : 1.15;
    u.uHealWave.value = 0.0;
    setFracturedVisibility(true);

    if (!instantHalo) {
      const recoilDir = craterNormal.clone().negate();
      state.recoilVel.copy(recoilDir).multiplyScalar(0.28);
      state.recoilRotVel.set(0.20, -0.30, -0.22);
    }

    for (let i = 0; i < shardStates.length; i++) {
      const s = shardStates[i];
      if (instantHalo) {
        s.offset.copy(s.ejectDir).multiplyScalar(s.baseTargetDist * state.spreadFactor);
        s.vel.set(0, 0, 0);
        s.quat.setFromAxisAngle(s.spinAxis, (i * 0.73) % 3.14);
        uShardOffsetArr[i].copy(s.offset);
        uShardQuatArr[i].set(s.quat.x, s.quat.y, s.quat.z, s.quat.w);
      } else {
        s.offset.set(0, 0, 0);
        s.quat.identity();
        const vMag = s.baseTargetDist * 3.85 * state.spreadFactor;
        s.vel.copy(s.ejectDir).multiplyScalar(vMag);
        uShardOffsetArr[i].set(0, 0, 0);
        uShardQuatArr[i].set(0, 0, 0, 1);
      }
    }

    for (let i = 0; i < DUST_COUNT; i++) {
      const d = dustData[i];
      if (instantHalo) {
        d.pos.copy(d.origin).addScaledVector(d.dir, d.speed * 0.85 * state.spreadFactor);
        d.vel.set(0, 0, 0);
      } else {
        d.pos.copy(d.origin);
        d.vel.copy(d.dir).multiplyScalar(d.speed * 2.9 * state.spreadFactor);
      }
      tmpObj.position.copy(d.pos);
      tmpObj.quaternion.copy(d.quat);
      tmpObj.scale.setScalar(d.scale * state.dustScaleMult);
      tmpObj.updateMatrix();
      dustInst.setMatrixAt(i, tmpObj.matrix);
    }
    dustInst.instanceMatrix.needsUpdate = true;
  }

  function triggerRestore() {
    if (state.simState !== 'FRACTURED') return false;
    state.simState = 'REASSEMBLING';
    state.reassembleTimer = 0.0;

    const maxDist = Math.max(...shardStates.map((s) => s.distHit), 0.5);
    for (let i = 0; i < shardStates.length; i++) {
      const s = shardStates[i];
      s.rStartOff.copy(s.offset);
      s.rStartQuat.copy(s.quat);

      const tangent = new THREE.Vector3().crossVectors(craterNormal, s.ejectDir);
      if (tangent.lengthSq() < 1e-4) tangent.set(0, 1, 0);
      tangent.normalize();
      const swirlSign = (i % 2 === 0 ? 1 : -1);
      const distMag = s.rStartOff.length();

      s.rCtrl1.copy(s.rStartOff)
        .addScaledVector(s.ejectDir, distMag * 0.24)
        .addScaledVector(tangent, distMag * 0.28 * swirlSign);
      s.rCtrl2.copy(s.ejectDir).multiplyScalar(Math.max(0.08, distMag * 0.34));

      const sizeOrder = 1.0 - Math.min(1.0, s.volPct / 0.68);
      s.rDelay = 0.22 + sizeOrder * 0.36 + (s.distHit / maxDist) * 0.14;
      s.rDur = 0.92 + sizeOrder * 0.24;
    }

    for (let i = 0; i < DUST_COUNT; i++) {
      const d = dustData[i];
      d.startPos.copy(d.pos);
      d.startQuat.copy(d.quat);
      const tang = new THREE.Vector3().crossVectors(craterNormal, d.dir).normalize();
      d.ctrl1.copy(d.startPos).addScaledVector(tang, 0.35);
      d.ctrl2.copy(d.origin).addScaledVector(d.dir, 0.18);
    }
    return true;
  }

  function finishRestore() {
    state.simState = 'INTACT';
    state.healPostTimer = 0.65;
    setFracturedVisibility(false);
    for (let i = 0; i < shardStates.length; i++) {
      shardStates[i].offset.set(0, 0, 0);
      shardStates[i].quat.identity();
      uShardOffsetArr[i].set(0, 0, 0);
      uShardQuatArr[i].set(0, 0, 0, 1);
    }
  }

  function resetIntactImmediate() {
    state.simState = 'INTACT';
    state.healPostTimer = 0.0;
    u.uImpactPulse.value = 0.0;
    u.uHealWave.value = 0.0;
    setFracturedVisibility(false);
    for (let i = 0; i < shardStates.length; i++) {
      shardStates[i].offset.set(0, 0, 0);
      shardStates[i].quat.identity();
      uShardOffsetArr[i].set(0, 0, 0);
      uShardQuatArr[i].set(0, 0, 0, 1);
    }
  }

  function toggleFracture() {
    if (state.simState === 'INTACT') {
      triggerShatter(false);
      return 'FRACTURED';
    }
    if (state.simState === 'FRACTURED') {
      triggerRestore();
      return 'REASSEMBLING';
    }
    return state.simState;
  }

  function setManualSpread(frac) {
    if (frac === null || frac === undefined) return;
    if (frac <= 0.002) {
      if (state.simState === 'FRACTURED') triggerRestore();
    } else {
      state.spreadFactor = 0.35 + frac * 1.55;
      if (state.simState === 'INTACT') triggerShatter(false);
    }
  }

  function update(rawDt, elapsed) {
    let dt = Math.min(rawDt || 0.016, 0.05);
    if (state.hitStopTimer > 0) {
      state.hitStopTimer = Math.max(0, state.hitStopTimer - dt);
      dt *= 0.08;
    }

    // Zero-G subtle harmonic micro-float & recoil spring on specimenRoot
    const fA = state.floatAmp;
    const floatX = (Math.sin(elapsed * 0.43) * 0.016 + Math.cos(elapsed * 0.27) * 0.009) * fA;
    const floatY = (Math.sin(elapsed * 0.58 + 1.1) * 0.022 + Math.sin(elapsed * 0.23) * 0.010) * fA;
    const floatZ = (Math.cos(elapsed * 0.37 + 0.6) * 0.014) * fA;
    const pitch = Math.sin(elapsed * 0.31) * 0.020 * fA;
    const yaw = Math.cos(elapsed * 0.24 + 0.8) * 0.024 * fA;
    const roll = Math.sin(elapsed * 0.39 + 2.1) * 0.018 * fA;

    state.recoilVel.addScaledVector(state.recoilPos, -3.2 * dt);
    state.recoilVel.multiplyScalar(Math.exp(-2.6 * dt));
    state.recoilPos.addScaledVector(state.recoilVel, dt);

    state.recoilRotVel.addScaledVector(state.recoilRot, -3.8 * dt);
    state.recoilRotVel.multiplyScalar(Math.exp(-2.8 * dt));
    state.recoilRot.addScaledVector(state.recoilRotVel, dt);

    specimenRoot.position.set(floatX + state.recoilPos.x, centerY + floatY + state.recoilPos.y, floatZ + state.recoilPos.z);
    specimenRoot.rotation.set(pitch + state.recoilRot.x, yaw + state.recoilRot.y, roll + state.recoilRot.z);

    if (u.uImpactPulse.value > 0.001) {
      u.uImpactPulse.value *= Math.exp(-3.4 * dt);
    }

    if (state.simState === 'FRACTURED') {
      state.fractureAge += dt;
      const damp = Math.exp(-3.35 * dt);
      for (let i = 0; i < shardStates.length; i++) {
        const s = shardStates[i];
        s.offset.addScaledVector(s.vel, dt);
        s.vel.multiplyScalar(damp);

        const desiredDist = s.baseTargetDist * state.spreadFactor;
        const curProj = s.offset.dot(s.ejectDir);
        if (state.fractureAge > 0.35) {
          s.offset.addScaledVector(s.ejectDir, (desiredDist - curProj) * 2.2 * dt);
        }

        const f1 = Math.sin(elapsed * s.floatFreq + s.floatPhase) * 0.018 * fA;
        const f2 = Math.cos(elapsed * (s.floatFreq * 0.77) + s.floatPhase * 1.4) * 0.015 * fA;
        const f3 = Math.sin(elapsed * (s.floatFreq * 0.61) + s.floatPhase * 0.8) * 0.014 * fA;
        uShardOffsetArr[i].set(s.offset.x + f1, s.offset.y + f2, s.offset.z + f3);

        const wRate = (s.driftSpin + (s.burstSpin - s.driftSpin) * Math.exp(-state.fractureAge * 2.6)) * state.shardSpinMult;
        tmpQ.setFromAxisAngle(s.spinAxis, wRate * dt);
        s.quat.premultiply(tmpQ).normalize();
        uShardQuatArr[i].set(s.quat.x, s.quat.y, s.quat.z, s.quat.w);
      }

      const dustDamp = Math.exp(-2.85 * dt);
      for (let i = 0; i < DUST_COUNT; i++) {
        const d = dustData[i];
        d.pos.addScaledVector(d.vel, dt);
        d.vel.multiplyScalar(dustDamp);
        tmpQ.setFromAxisAngle(d.spinAxis, d.spinSpeed * (0.28 + 0.72 * Math.exp(-state.fractureAge * 2.0)) * state.shardSpinMult * dt);
        d.quat.premultiply(tmpQ).normalize();

        const bob = Math.sin(elapsed * 0.9 + d.phase) * 0.014 * fA;
        tmpObj.position.set(d.pos.x, d.pos.y + bob, d.pos.z);
        tmpObj.quaternion.copy(d.quat);
        tmpObj.scale.setScalar(d.scale * state.dustScaleMult);
        tmpObj.updateMatrix();
        dustInst.setMatrixAt(i, tmpObj.matrix);
      }
      dustInst.instanceMatrix.needsUpdate = true;
    } else if (state.simState === 'REASSEMBLING') {
      state.reassembleTimer += dt;
      let allDone = true;

      if (state.reassembleTimer < 0.40) {
        u.uHealWave.value = Math.sin((state.reassembleTimer / 0.40) * Math.PI) * 0.48;
        u.uHealProgress.value = 0.15;
      } else if (state.reassembleTimer > 1.55) {
        const wp = Math.min(1.0, (state.reassembleTimer - 1.55) / 0.55);
        u.uHealWave.value = Math.sin(wp * Math.PI) * 1.45;
        u.uHealProgress.value = wp;
      } else {
        u.uHealWave.value *= Math.exp(-5.0 * dt);
      }

      for (let i = 0; i < shardStates.length; i++) {
        const s = shardStates[i];
        if (state.reassembleTimer < s.rDelay) {
          allDone = false;
          const qAmp = 0.0055 * Math.sin(state.reassembleTimer * 28.0 + s.floatPhase);
          uShardOffsetArr[i].copy(s.rStartOff).addScaledVector(s.ejectDir, qAmp);
          uShardQuatArr[i].set(s.rStartQuat.x, s.rStartQuat.y, s.rStartQuat.z, s.rStartQuat.w);
        } else {
          const rawT = Math.min(1.0, (state.reassembleTimer - s.rDelay) / s.rDur);
          if (rawT < 1.0) allDone = false;
          const t = easeInOutQuint(rawT);
          const om = 1.0 - t;
          const w0 = om * om * om;
          const w1 = 3 * om * om * t;
          const w2 = 3 * om * t * t;
          uShardOffsetArr[i].set(
            w0 * s.rStartOff.x + w1 * s.rCtrl1.x + w2 * s.rCtrl2.x,
            w0 * s.rStartOff.y + w1 * s.rCtrl1.y + w2 * s.rCtrl2.y,
            w0 * s.rStartOff.z + w1 * s.rCtrl1.z + w2 * s.rCtrl2.z
          );
          tmpQ2.copy(s.rStartQuat).slerp(idQuat, t);
          uShardQuatArr[i].set(tmpQ2.x, tmpQ2.y, tmpQ2.z, tmpQ2.w);
        }
      }

      for (let i = 0; i < DUST_COUNT; i++) {
        const d = dustData[i];
        const rawT = Math.max(0.0, Math.min(1.0, (state.reassembleTimer - d.delay) / d.dur));
        const t = easeInOutQuint(rawT);
        const om = 1.0 - t;
        const w0 = om * om * om, w1 = 3 * om * om * t, w2 = 3 * om * t * t, w3 = t * t * t;
        tmpObj.position.set(
          w0 * d.startPos.x + w1 * d.ctrl1.x + w2 * d.ctrl2.x + w3 * d.origin.x,
          w0 * d.startPos.y + w1 * d.ctrl1.y + w2 * d.ctrl2.y + w3 * d.origin.y,
          w0 * d.startPos.z + w1 * d.ctrl1.z + w2 * d.ctrl2.z + w3 * d.origin.z
        );
        tmpObj.quaternion.copy(d.startQuat);
        tmpObj.scale.setScalar(d.scale * state.dustScaleMult * (1.0 - Math.pow(rawT, 3.0)));
        tmpObj.updateMatrix();
        dustInst.setMatrixAt(i, tmpObj.matrix);
      }
      dustInst.instanceMatrix.needsUpdate = true;

      if (allDone || state.reassembleTimer >= 2.15) {
        finishRestore();
      }
    } else if (state.healPostTimer > 0) {
      state.healPostTimer = Math.max(0, state.healPostTimer - dt);
      const wp = 1.0 - state.healPostTimer / 0.65;
      u.uHealWave.value = Math.sin(wp * Math.PI) * 0.95;
      u.uHealProgress.value = wp;
    } else if (u.uHealWave.value > 0.001) {
      u.uHealWave.value = 0.0;
    }
  }

  /**
   * Sync mirrored Pass-1B/2/3 transforms to specimenRoot.matrixWorld & render
   * internalRT, thickRT, backRT before the main scene pass.
   */
  function renderPrePasses(camera, outputLinear) {
    specimenRoot.updateWorldMatrix(true, false);
    specimenRoot.matrixWorld.decompose(decPos, decQuat, decScale);

    // Pure inverse world rotation for volumetric raymarching in local crystal space
    rotMat4.makeRotationFromQuaternion(decQuat);
    rotMat3.setFromMatrix4(rotMat4).transpose();
    u.uInvModelMat.value.copy(rotMat3);
    u.uWorldScale.value = Math.max(0.05, (Math.abs(decScale.x) + Math.abs(decScale.y) + Math.abs(decScale.z)) / 3.0);
    u.uOutputLinear.value = outputLinear ? 1.0 : 0.0;
    u.uRendererExposure.value = renderer.toneMappingExposure || 1.0;

    for (const pv of [internalPivot, thickPivot, backPivot]) {
      pv.position.copy(decPos);
      pv.quaternion.copy(decQuat);
      pv.scale.copy(decScale);
      pv.updateMatrixWorld(true);
    }

    const savedTM = renderer.toneMapping;
    const savedRT = renderer.getRenderTarget();
    const savedAC = renderer.autoClear;
    renderer.getClearColor(prevClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.toneMapping = THREE.NoToneMapping;
    renderer.autoClear = false;

    // PASS 1B: Internal {111} Iridescent Cleavage Fractures + Micro-Inclusions
    u.uHasInternalRT.value = 1.0;
    renderer.setClearColor(0x000000, 0.0);
    renderer.setRenderTarget(internalRT);
    renderer.clear(true, true, false);
    renderer.render(internalScene, camera);

    // PASS 2: Multi-Lobe Exact Solid Optical Thickness (Parent + All 34 Shards!)
    if (hasFloatFBO) {
      renderer.setClearColor(0x000000, 0.0);
      renderer.setRenderTarget(thickRT);
      renderer.clear(true, false, false);
      renderer.render(thickScene, camera);
    }

    // PASS 3: Nearest Back-Face World Normal & Depth (Parent + All 34 Shards!)
    renderer.setClearColor(0x000000, 0.0);
    renderer.setRenderTarget(backRT);
    renderer.clear(true, true, false);
    renderer.render(backScene, camera);

    renderer.setClearColor(prevClearColor, prevClearAlpha);
    renderer.toneMapping = savedTM;
    renderer.autoClear = savedAC;
    renderer.setRenderTarget(savedRT);
  }

  function positionBacklightSnoot(camera) {
    root.updateWorldMatrix(true, false);
    worldCenter.setFromMatrixPosition(root.matrixWorld);
    camDir.subVectors(worldCenter, camera.position).normalize();
    backlightHalo.position.copy(worldCenter).addScaledVector(camDir, 2.65);
    backlightHalo.lookAt(camera.position);
    const s = state.snootStrength;
    if (isCrimson) {
      snootMat.color.setRGB(1.85 * s, 0.92 * s, 0.85 * s);
    } else {
      snootMat.color.setRGB(1.42 * s, 1.34 * s, 1.98 * s);
    }
    snootMat.opacity = Math.min(1.0, s);
  }

  function applyToneAndTuning(toneKey, studioTuning) {
    const t = studioTuning || {};
    if (toneKey === 'obsidian') {
      u.uTopColor.value.set('#383c48');
      u.uBottomColor.value.set('#0a0b10');
      u.uDensity.value = 1.45;
      u.uBgMix.value = 0.16;
      u.uTIRStrength.value = 1.35;
      u.uIOR.value = t.iorOverride ?? 1.54;
    } else if (toneKey === 'crystal') {
      u.uTopColor.value.set('#e8f2ff');
      u.uBottomColor.value.set('#9bb4d8');
      u.uDensity.value = 0.24;
      u.uBgMix.value = 0.78;
      u.uTIRStrength.value = 1.68;
      u.uIOR.value = t.iorOverride ?? 1.56;
    } else {
      // 'native' -> 100% locked Fluorite V4 / Crimson v3 baseline!
      if (isCrimson) {
        u.uTopColor.value.set('#e01008');
        u.uBottomColor.value.set('#2c0204');
        u.uDensity.value = 0.76;
        u.uBgMix.value = 0.24;
        u.uTIRStrength.value = 1.58;
        u.uIOR.value = t.iorOverride ?? 1.660;
      } else {
        u.uTopColor.value.set('#a59cff');
        u.uBottomColor.value.set('#2c0b5c');
        u.uDensity.value = 0.68;
        u.uBgMix.value = 0.70;
        u.uTIRStrength.value = 1.22;
        u.uIOR.value = t.iorOverride ?? 1.434;
      }
    }
    if (t.dispersionOverride != null) {
      u.uDispersion.value = Math.max(0.2, Math.min(2.2, t.dispersionOverride * 12.0));
    } else {
      u.uDispersion.value = isCrimson ? 0.95 : 0.85;
    }
    if (t.driftMul != null) {
      state.spreadFactor = Math.max(0.55, Math.min(1.85, 1.05 * t.driftMul));
    }
  }

  function resize(w, h) {
    const rw = Math.max(64, Math.floor(w));
    const rh = Math.max(64, Math.floor(h));
    internalRT.setSize(Math.max(64, Math.floor(rw * 0.75)), Math.max(64, Math.floor(rh * 0.75)));
    thickRT.setSize(Math.max(64, Math.floor(rw * 0.5)), Math.max(64, Math.floor(rh * 0.5)));
    backRT.setSize(Math.max(64, Math.floor(rw * 0.75)), Math.max(64, Math.floor(rh * 0.75)));
    u.uResolution.value.set(rw, rh);
  }

  function dispose() {
    internalRT.dispose();
    thickRT.dispose();
    backRT.dispose();
    thicknessMat.dispose();
    backFaceMat.dispose();
    crackMat.dispose();
    incMat.dispose();
    crystalMat.dispose();
    snootTex.dispose();
    snootMat.dispose();
    snootGeo.dispose();
    microGeo.dispose();
    microMat.dispose();
    if (backlightHalo.parent) backlightHalo.parent.remove(backlightHalo);
  }

  return {
    isV4Crystal: true,
    kind: asset.kind,
    realmSide,
    allowFracture: true,
    root,
    specimenRoot,
    backlightHalo,
    uniforms: u,
    opticsUniforms: u,
    get simState() { return state.simState; },
    get shardCount() { return shardStates.length; },
    get dustCount() { return DUST_COUNT; },
    get cleavageCount() { return meta.internal?.frac_cnt || 0; },
    get inclusionCount() { return meta.internal?.inc_cnt || 0; },
    baseScale: opts.scale || 1.48,
    triggerShatter,
    triggerRestore,
    finishRestore,
    resetIntactImmediate,
    toggleFracture,
    setManualSpread,
    update,
    renderPrePasses,
    positionBacklightSnoot,
    applyToneAndTuning,
    resize,
    dispose
  };
}
