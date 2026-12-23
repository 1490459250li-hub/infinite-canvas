import * as THREE from 'three';

// ============================================================================
// 1. 标准 GLB v2 二进制解析器
// ============================================================================

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_VERSION = 2;
const CHUNK_TYPE_JSON = 0x4e4f534a; // 'JSON'
const CHUNK_TYPE_BIN = 0x004e4942; // 'BIN\0'

const TYPE_NUM_COMPONENTS = {
  SCALAR: 1,
  VEC2: 2,
  VEC3: 3,
  VEC4: 4,
  MAT2: 4,
  MAT3: 9,
  MAT4: 16,
};

const COMPONENT_BYTE_SIZE = {
  5120: 1, // INT8
  5121: 1, // UINT8
  5122: 2, // INT16
  5123: 2, // UINT16
  5125: 4, // UINT32
  5126: 4, // FLOAT32
};

function readComponent(view, byteOffset, componentType) {
  switch (componentType) {
    case 5120: return view.getInt8(byteOffset);
    case 5121: return view.getUint8(byteOffset);
    case 5122: return view.getInt16(byteOffset, true);
    case 5123: return view.getUint16(byteOffset, true);
    case 5125: return view.getUint32(byteOffset, true);
    case 5126: return view.getFloat32(byteOffset, true);
    default:
      throw new Error(`[parseShardsGLBBytes] Unsupported componentType: ${componentType}`);
  }
}

function normalizeComponent(val, componentType) {
  switch (componentType) {
    case 5120: return Math.max(val / 127, -1);
    case 5121: return val / 255;
    case 5122: return Math.max(val / 32767, -1);
    case 5123: return val / 65535;
    default: return val;
  }
}

/**
 * 从 GLB BIN 块中按 accessor 解码出紧密排列的独立 TypedArray，
 * 自动兼容 byteStride 交错布局、非对齐偏移与 normalized 量化属性，
 * 且不持有原始 GLB ArrayBuffer 引用。
 */
function readAccessorAsFloat32(json, binView, binOffset, accessorIndex) {
  const accessor = json.accessors[accessorIndex];
  if (!accessor || accessor.bufferView === undefined) return null;

  const bufferView = json.bufferViews[accessor.bufferView];
  const itemSize = TYPE_NUM_COMPONENTS[accessor.type];
  const compSize = COMPONENT_BYTE_SIZE[accessor.componentType];
  const count = accessor.count;
  const stride = bufferView.byteStride || itemSize * compSize;
  const baseOffset = binOffset + (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
  const normalized = Boolean(accessor.normalized);

  const out = new Float32Array(count * itemSize);

  // 快速路径：紧密排列且 4 字节对齐的 Float32
  if (
    accessor.componentType === 5126 &&
    stride === itemSize * 4 &&
    (binView.byteOffset + baseOffset) % 4 === 0
  ) {
    const src = new Float32Array(
      binView.buffer,
      binView.byteOffset + baseOffset,
      count * itemSize
    );
    out.set(src);
    return { array: out, itemSize, count };
  }

  let writeIdx = 0;
  for (let i = 0; i < count; i++) {
    const elemOffset = baseOffset + i * stride;
    for (let c = 0; c < itemSize; c++) {
      const raw = readComponent(binView, elemOffset + c * compSize, accessor.componentType);
      out[writeIdx++] = normalized ? normalizeComponent(raw, accessor.componentType) : raw;
    }
  }

  return { array: out, itemSize, count };
}

function readIndicesAccessor(json, binView, binOffset, accessorIndex) {
  const accessor = json.accessors[accessorIndex];
  if (!accessor || accessor.bufferView === undefined) return null;

  const bufferView = json.bufferViews[accessor.bufferView];
  const compSize = COMPONENT_BYTE_SIZE[accessor.componentType];
  const count = accessor.count;
  const stride = bufferView.byteStride || compSize;
  const baseOffset = binOffset + (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);

  const out =
    accessor.componentType === 5125 ? new Uint32Array(count) : new Uint16Array(count);

  for (let i = 0; i < count; i++) {
    out[i] = readComponent(binView, baseOffset + i * stride, accessor.componentType);
  }
  return out;
}

/**
 * 标准 GLB v2 二进制解析：读取 POSITION, NORMAL, TEXCOORD_0, indices
 * 返回 { map, list: [{ name, geo, tris }], byteLength, totalArchetypeTris }
 * 所有返回的 BufferGeometry 均已调用 computeBoundingSphere()
 */
export function parseShardsGLBBytes(arrayBuffer, ThreeLib = THREE) {
  if (!arrayBuffer) {
    throw new Error('[parseShardsGLBBytes] arrayBuffer is required');
  }

  const isView = ArrayBuffer.isView(arrayBuffer);
  const rawBuffer = isView ? arrayBuffer.buffer : arrayBuffer;
  const viewOffset = isView ? arrayBuffer.byteOffset : 0;
  const byteLength = arrayBuffer.byteLength;

  if (byteLength < 12) {
    throw new Error('[parseShardsGLBBytes] Invalid GLB: shorter than 12-byte header');
  }

  const dv = new DataView(rawBuffer, viewOffset, byteLength);
  const magic = dv.getUint32(0, true);
  const version = dv.getUint32(4, true);
  const declaredLength = dv.getUint32(8, true);

  if (magic !== GLB_MAGIC) {
    throw new Error(`[parseShardsGLBBytes] Invalid GLB magic: 0x${magic.toString(16)}`);
  }
  if (version !== GLB_VERSION) {
    throw new Error(`[parseShardsGLBBytes] Unsupported GLB version: ${version}`);
  }

  const limit = Math.min(declaredLength, byteLength);
  let offset = 12;
  let json = null;
  let binOffset = -1;

  while (offset + 8 <= limit) {
    const chunkLength = dv.getUint32(offset, true);
    const chunkType = dv.getUint32(offset + 4, true);
    const chunkDataOffset = offset + 8;

    if (chunkDataOffset + chunkLength > limit) {
      throw new Error('[parseShardsGLBBytes] Truncated GLB chunk');
    }

    if (chunkType === CHUNK_TYPE_JSON) {
      const jsonBytes = new Uint8Array(rawBuffer, viewOffset + chunkDataOffset, chunkLength);
      const jsonStr = new TextDecoder('utf-8').decode(jsonBytes);
      json = JSON.parse(jsonStr);
    } else if (chunkType === CHUNK_TYPE_BIN) {
      binOffset = chunkDataOffset;
    }

    offset = chunkDataOffset + chunkLength;
  }

  if (!json) {
    throw new Error('[parseShardsGLBBytes] Missing JSON chunk');
  }
  if (binOffset < 0) {
    throw new Error('[parseShardsGLBBytes] Missing BIN chunk');
  }

  // 若 mesh 未命名，回退查找引用该 mesh 的 node 名称
  const meshFallbackNames = new Map();
  if (Array.isArray(json.nodes)) {
    for (const node of json.nodes) {
      if (node.mesh !== undefined && node.name && !meshFallbackNames.has(node.mesh)) {
        meshFallbackNames.set(node.mesh, node.name);
      }
    }
  }

  const map = Object.create(null);
  const list = [];
  let totalArchetypeTris = 0;

  const meshes = Array.isArray(json.meshes) ? json.meshes : [];
  for (let m = 0; m < meshes.length; m++) {
    const mesh = meshes[m];
    const primitives = Array.isArray(mesh.primitives) ? mesh.primitives : [];
    const baseName = mesh.name || meshFallbackNames.get(m) || `shard_${m}`;

    for (let p = 0; p < primitives.length; p++) {
      const prim = primitives[p];
      const attrs = prim.attributes || {};
      if (attrs.POSITION === undefined) continue;

      const posData = readAccessorAsFloat32(json, dv, binOffset, attrs.POSITION);
      if (!posData) continue;

      const geo = new ThreeLib.BufferGeometry();
      geo.setAttribute('position', new ThreeLib.BufferAttribute(posData.array, posData.itemSize));

      if (attrs.NORMAL !== undefined) {
        const normData = readAccessorAsFloat32(json, dv, binOffset, attrs.NORMAL);
        if (normData) {
          geo.setAttribute('normal', new ThreeLib.BufferAttribute(normData.array, normData.itemSize));
        }
      }

      if (attrs.TEXCOORD_0 !== undefined) {
        const uvData = readAccessorAsFloat32(json, dv, binOffset, attrs.TEXCOORD_0);
        if (uvData) {
          geo.setAttribute('uv', new ThreeLib.BufferAttribute(uvData.array, uvData.itemSize));
        }
      }

      let tris = 0;
      if (prim.indices !== undefined) {
        const idxArray = readIndicesAccessor(json, dv, binOffset, prim.indices);
        if (idxArray) {
          geo.setIndex(new ThreeLib.BufferAttribute(idxArray, 1));
          tris = Math.floor(idxArray.length / 3);
        }
      } else {
        tris = Math.floor(posData.count / 3);
      }

      if (!geo.getAttribute('normal')) {
        geo.computeVertexNormals();
      }

      geo.computeBoundingBox();
      geo.computeBoundingSphere();

      let name = primitives.length > 1 ? `${baseName}_${p}` : baseName;
      if (map[name]) {
        let suffix = 1;
        while (map[`${name}_${suffix}`]) suffix++;
        name = `${name}_${suffix}`;
      }

      const entry = { name, geo, tris };
      map[name] = geo;
      list.push(entry);
      totalArchetypeTris += tris;
    }
  }

  return {
    map,
    list,
    byteLength,
    totalArchetypeTris,
  };
}

// ============================================================================
// 2. 浮空晶碎场（InstancedMesh + 折射色散 + 表界/裏界混合）
// ============================================================================

// v3.13.1 · 表盘 / 画框物理禁区
// 实测浑天表盘（含浑天斜环）外接半径约 6.4、顶面 y≈1.06；三联名画画框在 |x|≤2.6、y∈[-0.4,1.6]、z∈[-1,1]。
// 规则：在表盘上下安全余量之内（y∈[-2.8, 3.8]），碎片与 Y 轴的水平距离必须 ≥ 7.9，
// 且不允许停留在镜头与表盘之间的前半球（z>-1.2）——前半球碎片一律让到侧翼/表盘后侧，
// 这样碎片只分布在「外环星带 / 深景层 / 表盘上方高空」，任何视角都不会穿透表盘或画框。
const DIAL_KEEPOUT = { r: 7.9, yMin: -2.8, yMax: 3.8, frontZ: -1.2 };
function keepOutOfDial(p) {
  if (p.y > DIAL_KEEPOUT.yMax || p.y < DIAL_KEEPOUT.yMin) return;
  const r = Math.hypot(p.x, p.z);
  if (r >= DIAL_KEEPOUT.r) return;
  const z = Math.min(p.z, DIAL_KEEPOUT.frontZ);
  const needX = Math.sqrt(Math.max(0.25, DIAL_KEEPOUT.r * DIAL_KEEPOUT.r - z * z));
  p.x = (p.x >= 0 ? 1 : -1) * needX;
  p.z = z;
}

function createMulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeArchetypeGeos(shardGeos) {
  if (!shardGeos) return [];
  if (Array.isArray(shardGeos)) {
    return shardGeos
      .map((item) => (item && item.isBufferGeometry ? item : item && item.geo))
      .filter((g) => g && g.isBufferGeometry);
  }
  if (Array.isArray(shardGeos.list)) {
    return normalizeArchetypeGeos(shardGeos.list);
  }
  if (shardGeos instanceof Map) {
    return normalizeArchetypeGeos(Array.from(shardGeos.values()));
  }
  if (typeof shardGeos === 'object') {
    return normalizeArchetypeGeos(Object.values(shardGeos));
  }
  return [];
}

function applyRGBToColor(target, val) {
  if (!val) return;
  if (val.isColor) {
    target.copy(val);
    return;
  }
  if (Array.isArray(val) && val.length >= 3) {
    const maxV = Math.max(val[0], val[1], val[2]);
    const scale = maxV > 1.01 ? 1 / 255 : 1;
    target.setRGB(val[0] * scale, val[1] * scale, val[2] * scale);
    return;
  }
  if (typeof val === 'number' || typeof val === 'string') {
    target.set(val);
  }
}

const SHARD_VERTEX_SHADER = /* glsl */ `
attribute vec4 aInstData; // x: phase, y: tintShift, z: rimBoost, w: depthLayer

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vLocalPos;
varying vec4 vInstData;

void main() {
  vLocalPos = position;
  vInstData = aInstData;

  vec4 localPos = vec4(position, 1.0);
  vec3 instNormal = normal;

  #ifdef USE_INSTANCING
    localPos = instanceMatrix * localPos;
    // 兼容非等比缩放的法线逆转置计算（无 inverse()，WebGL1/WebGL2 全兼容）
    mat3 m3 = mat3(instanceMatrix);
    vec3 c0 = m3[0] / max(dot(m3[0], m3[0]), 1e-6);
    vec3 c1 = m3[1] / max(dot(m3[1], m3[1]), 1e-6);
    vec3 c2 = m3[2] / max(dot(m3[2], m3[2]), 1e-6);
    instNormal = normalize(mat3(c0, c1, c2) * normal);
  #endif

  vec4 worldPos = modelMatrix * localPos;
  vWorldPos = worldPos.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * instNormal);
  vViewNormal = normalize(mat3(viewMatrix) * vWorldNormal);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const SHARD_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform float uEnvBlend;       // 0.0 = 表界, 1.0 = 裏界
uniform vec2 uResolution;      // 物理像素宽高 (rtW, rtH)
uniform sampler2D uBgTexture;
uniform float uHasBgTexture;

uniform vec3 uDomeHalo;
uniform vec3 uRingBase1;
uniform vec3 uCrystEnvHi;
uniform vec3 uCrystCaustic;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vViewNormal;
varying vec3 vLocalPos;
varying vec4 vInstData;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

// 晶体内焦散纹理干涉场
float causticPattern(vec3 p, float t, float phase) {
  vec3 q = p * 2.4 + vec3(0.0, t * 0.35, t * 0.22) + phase * 3.14159;
  float w1 = sin(q.x * 2.1 + cos(q.y * 2.6 + t * 0.6));
  float w2 = cos(q.z * 2.4 - sin(q.x * 2.2 - t * 0.45));
  float ridge = 1.0 - abs(w1 * w2);
  return pow(clamp(ridge, 0.0, 1.0), 4.0);
}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 VN = normalize(vViewNormal);
  if (!gl_FrontFacing) VN = -VN;

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - ndotv, 3.0);
  float grazing = pow(1.0 - ndotv, 5.2);

  // 屏幕空间折射与 RGB 色散
  vec2 screenUV = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  float refractAmp = mix(0.032, 0.052, uEnvBlend) * (0.65 + 0.35 * (1.0 - vInstData.w));
  float dispersion = mix(0.008, 0.017, uEnvBlend);
  vec2 refractDir = VN.xy * refractAmp;

  vec2 uvR = clamp(screenUV - refractDir * (1.0 - dispersion * 16.0), 0.002, 0.998);
  vec2 uvG = clamp(screenUV - refractDir, 0.002, 0.998);
  vec2 uvB = clamp(screenUV - refractDir * (1.0 + dispersion * 16.0), 0.002, 0.998);

  vec3 bgSample;
  if (uHasBgTexture > 0.5) {
    bgSample = vec3(
      texture2D(uBgTexture, uvR).r,
      texture2D(uBgTexture, uvG).g,
      texture2D(uBgTexture, uvB).b
    );
    bgSample = min(pow(max(bgSample, vec3(0.0)), vec3(2.2)), vec3(0.90));
  } else {
    float grad = clamp(screenUV.y + VN.y * 0.25, 0.0, 1.0);
    bgSample = mix(uRingBase1 * 0.55, uDomeHalo * 0.85, grad);
  }

  // 晶体内部吸收与体色：清透冰蓝白水晶折射，杜绝泥灰/浊褐块感
  vec3 outerTint = mix(vec3(0.82, 0.89, 0.99), mix(uCrystEnvHi, vec3(0.92, 0.96, 1.0), 0.65), 0.5 + 0.35 * vInstData.y);
  vec3 innerTint = mix(vec3(0.14, 0.22, 0.40), mix(uDomeHalo, vec3(0.68, 0.82, 1.0), 0.62), 0.38 + 0.35 * vInstData.y);
  vec3 bodyTint = mix(outerTint, innerTint, uEnvBlend);

  float transmission = mix(0.84, 0.72, uEnvBlend);
  vec3 refracted = bgSample * mix(vec3(1.0), bodyTint * 1.18, 0.28);

  // 内部焦散流光（冷银星辉为主，微融色盘高光）
  float caustic = causticPattern(vLocalPos, uTime, vInstData.x);
  vec3 causticTint = mix(vec3(0.76, 0.88, 1.0), uCrystCaustic, 0.22);
  vec3 causticColor = causticTint * caustic * mix(0.28, 0.62, uEnvBlend) * (0.4 + 0.6 * fresnel);

  // 双光源锐利镜面高光
  vec3 L1 = normalize(vec3(0.55, 0.82, 0.62));
  vec3 L2 = normalize(vec3(-0.72, -0.35, 0.58));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  float spec1 = pow(max(dot(N, H1), 0.0), mix(64.0, 108.0, uEnvBlend));
  float spec2 = pow(max(dot(N, H2), 0.0), 32.0);
  vec3 specular = mix(vec3(1.0), uCrystEnvHi, 0.25) * spec1 * mix(1.05, 1.45, uEnvBlend)
                + vec3(0.82, 0.90, 1.0) * spec2 * 0.40;

  // 菲涅耳边缘反射与宵仪冷银边缘增亮
  vec3 rimColor = mix(vec3(0.88, 0.94, 1.0), mix(vec3(0.72, 0.84, 1.0), uDomeHalo, 0.24), uEnvBlend);
  vec3 rim = rimColor * fresnel * vInstData.z * mix(0.62, 1.15, uEnvBlend)
           + vec3(0.95, 0.98, 1.0) * grazing * 0.52;

  // 远景大气微融
  vec3 col = mix(bodyTint * 0.42, refracted, transmission) + causticColor + rim + specular;
  float farHaze = vInstData.w * mix(0.14, 0.22, uEnvBlend);
  col = mix(col, mix(vec3(0.90, 0.93, 0.98), vec3(0.08, 0.12, 0.22), uEnvBlend), farHaze);

  // 极轻微晶体微粒闪烁，避免大片纯平感
  float microGlint = smoothstep(0.96, 1.0, hash31(floor(vLocalPos * 24.0)) * (0.6 + 0.4 * spec1));
  col += vec3(0.95, 0.98, 1.0) * microGlint * 0.22;

  // 昼仪宣纸亮底下的冷靛蓝棱边描线，确保通透水晶碎屑在白宣上依然轮廓利落
  float surfEdge = smoothstep(0.32, 0.88, fresnel) * (1.0 - uEnvBlend);
  col = mix(col, vec3(0.16, 0.23, 0.38), surfEdge * 0.46);
  col = min(col, vec3(1.85));

  float alpha = clamp(mix(0.12, 0.20, uEnvBlend) + fresnel * mix(0.56, 0.62, uEnvBlend) + spec1 * 0.32, 0.0, 0.86);
  gl_FragColor = vec4(col, alpha);

  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/**
 * 创建浮空晶碎场
 * options: { count?: 52, width?: 1440, height?: 900, dpr?: 1, seed?: 20261219, bgTexture?: null }
 */
export function createFloatingShardsField(ThreeLib, shardGeos, options = {}) {
  const T = ThreeLib || THREE;
  const {
    count = 52,
    width = 1440,
    height = 900,
    dpr = 1,
    seed = 20261219,
    bgTexture = null,
  } = options;

  const group = new T.Group();
  group.name = 'FloatingShardsField';

  const sourceGeos = normalizeArchetypeGeos(shardGeos);
  if (sourceGeos.length === 0 || count <= 0) {
    return {
      group,
      update() {},
      setPalette() {},
      setBgTexture() {},
      resize() {},
      setVisible(v) {
        group.visible = Boolean(v);
      },
      getBatchCount() {
        return 0;
      },
      dispose() {
        group.clear();
      },
    };
  }

  // 严格限制原型批次数 <= 6（对应 <= 6 Draw Calls），避免 sanctuary_shards.glb 76 网格引发 Draw Call 暴涨
  const maxArch = Math.min(6, sourceGeos.length);
  const pickedGeos = [];
  if (sourceGeos.length > maxArch) {
    const step = sourceGeos.length / maxArch;
    for (let m = 0; m < maxArch; m++) pickedGeos.push(sourceGeos[Math.floor(m * step)]);
  } else {
    pickedGeos.push(...sourceGeos);
  }

  const rand = createMulberry32(seed);

  // 1x1 占位纹理，防止未绑定 bgTexture 时触发 WebGL 采样警告
  const fallbackTex = new T.DataTexture(new Uint8Array([16, 20, 32, 255]), 1, 1);
  fallbackTex.needsUpdate = true;

  const uniforms = {
    uTime: { value: 0 },
    uEnvBlend: { value: 0 },
    uResolution: { value: new T.Vector2(Math.max(1, width * dpr), Math.max(1, height * dpr)) },
    uBgTexture: { value: bgTexture || fallbackTex },
    uHasBgTexture: { value: bgTexture ? 1.0 : 0.0 },
    uDomeHalo: { value: new T.Color(0.68, 0.80, 0.98) },
    uRingBase1: { value: new T.Color(0.20, 0.26, 0.42) },
    uCrystEnvHi: { value: new T.Color(0.92, 0.96, 1.0) },
    uCrystCaustic: { value: new T.Color(0.45, 0.86, 1.0) },
  };

  const material = new T.ShaderMaterial({
    vertexShader: SHARD_VERTEX_SHADER,
    fragmentShader: SHARD_FRAGMENT_SHADER,
    uniforms,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: T.FrontSide,
  });

  // 按原型分组分配实例，确保各原型数量均衡
  const archetypeCount = pickedGeos.length;
  const buckets = Array.from({ length: archetypeCount }, () => []);
  const shuffledOrder = Array.from({ length: archetypeCount }, (_, i) => i);
  for (let i = shuffledOrder.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    const tmp = shuffledOrder[i];
    shuffledOrder[i] = shuffledOrder[j];
    shuffledOrder[j] = tmp;
  }

  for (let i = 0; i < count; i++) {
    const archIdx = shuffledOrder[i % archetypeCount];

    // 三层景深分布：0=前景(20%), 1=中景环(50%), 2=远景(30%)
    const tierRoll = rand();
    let depthLayer;
    let radiusMin;
    let radiusMax;
    let zMin;
    let zMax;
    let scaleMin;
    let scaleMax;
    let parallaxGain;

    if (tierRoll < 0.2) {
      depthLayer = 0.05 + rand() * 0.18;
      radiusMin = 6.6;
      radiusMax = 9.4;
      zMin = 0.4;
      zMax = 3.0;
      scaleMin = 0.34;
      scaleMax = 0.64;
      parallaxGain = 1.25 + rand() * 0.45;
    } else if (tierRoll < 0.7) {
      depthLayer = 0.32 + rand() * 0.33;
      radiusMin = 6.2;
      radiusMax = 11.2;
      zMin = -4.2;
      zMax = 1.2;
      scaleMin = 0.44;
      scaleMax = 0.92;
      parallaxGain = 0.72 + rand() * 0.35;
    } else {
      depthLayer = 0.72 + rand() * 0.28;
      radiusMin = 7.4;
      radiusMax = 13.8;
      zMin = -10.5;
      zMax = -4.2;
      scaleMin = 0.58;
      scaleMax = 1.18;
      parallaxGain = 0.30 + rand() * 0.25;
    }

    // 黄金角 + 扰动环状布点，严格避让中心表盘与主结晶主体区域
    const angle = (i * 2.39996323 + rand() * 0.55) % (Math.PI * 2);
    const radius = radiusMin + Math.pow(rand(), 0.75) * (radiusMax - radiusMin);
    let baseX = Math.cos(angle) * radius * 1.28;
    let baseY = Math.sin(angle) * radius * 0.76 + (rand() - 0.5) * 1.4 + 0.85;
    let baseZ = zMin + rand() * (zMax - zMin);
    if (Math.abs(baseX) < 5.2 && Math.abs(baseY - 0.85) < 3.4 && baseZ > -1.2) {
      const dx = baseX;
      const dy = baseY - 0.85;
      const dist = Math.hypot(dx, dy) || 1;
      const push = 6.8 / dist;
      baseX = dx * push;
      baseY = dy * push + 0.85;
    }
    // 避让左侧实时时钟与黄历 HUD 区域（防止碎晶挡住 23:44）
    if (baseX < -3.0 && baseY > -1.2 && baseY < 3.8) {
      baseX = Math.abs(baseX) * 0.92 + 3.2;
      baseY = baseY + (baseY >= 1.2 ? 0.6 : -0.6);
    }
    // 避让左上角品牌标题与右下角 NOCTURNUM · 宵仪 / 导航区域
    if (baseX < -2.2 && baseY > 2.6) {
      baseX = Math.abs(baseX) * 0.78 + 2.4;
      baseY = Math.min(baseY, 2.4);
    }
    if (baseX > 3.0 && baseY < 0.8) {
      baseY = Math.abs(baseY) + 2.8;
    }
    // 避让右上角 IOR 读数与控制坞区域
    if (baseX > 2.0 && baseY > 2.2) {
      baseY = Math.min(baseY - 2.6, 1.8);
    }
    // v3.13.1 · 表盘 / 画框禁区：放到外环星带、表盘后方深景或表盘上方高空
    {
      const probe = { x: baseX, y: baseY, z: baseZ };
      keepOutOfDial(probe);
      baseX = probe.x; baseY = probe.y; baseZ = probe.z;
    }

    const baseScale = scaleMin + rand() * (scaleMax - scaleMin);
    const scaleX = baseScale * (0.85 + rand() * 0.32);
    const scaleY = baseScale * (0.90 + rand() * 0.42);
    const scaleZ = baseScale * (0.85 + rand() * 0.32);

    // 随机自转轴（归一化）
    const ax = rand() * 2 - 1;
    const ay = rand() * 2 - 1;
    const az = rand() * 2 - 1;
    const alen = Math.hypot(ax, ay, az) || 1;

    buckets[archIdx].push({
      baseX,
      baseY,
      baseZ,
      scaleX,
      scaleY,
      scaleZ,
      initQuat: new T.Quaternion().setFromEuler(
        new T.Euler(rand() * Math.PI * 2, rand() * Math.PI * 2, rand() * Math.PI * 2)
      ),
      spinAxis: new T.Vector3(ax / alen, ay / alen, az / alen),
      spinSpeed: (0.14 + rand() * 0.44) * (rand() < 0.5 ? 1 : -1),
      bobAmpY: 0.14 + rand() * 0.34,
      bobAmpX: 0.06 + rand() * 0.18,
      bobFreq: 0.35 + rand() * 0.55,
      orbitSpeed: (0.015 + rand() * 0.032) * (rand() < 0.5 ? 1 : -1),
      phase: rand() * Math.PI * 2,
      parallaxGain,
      tintShift: rand(),
      rimBoost: 0.75 + rand() * 0.65,
      depthLayer,
    });
  }

  // 为每个原型构建独立 InstancedMesh，并克隆几何体以便 dispose() 彻底释放
  const instancedBatches = [];
  const ownedGeos = [];
  const tempPos = new T.Vector3();
  const tempQuat = new T.Quaternion();
  const tempSpinQuat = new T.Quaternion();
  const tempScale = new T.Vector3();
  const tempMat = new T.Matrix4();

  for (let archIdx = 0; archIdx < archetypeCount; archIdx++) {
    const items = buckets[archIdx];
    if (items.length === 0) continue;

    const geo = pickedGeos[archIdx].clone();
    geo.center();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();

    // 归一化原型尺寸到合理范围，避免不同模型导出尺度差异过大
    const rawRadius = geo.boundingSphere ? geo.boundingSphere.radius : 1;
    const normFactor = rawRadius > 1e-4 ? 0.55 / rawRadius : 1;

    const instDataArr = new Float32Array(items.length * 4);
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      it.scaleX *= normFactor;
      it.scaleY *= normFactor;
      it.scaleZ *= normFactor;

      instDataArr[k * 4 + 0] = it.phase;
      instDataArr[k * 4 + 1] = it.tintShift;
      instDataArr[k * 4 + 2] = it.rimBoost;
      instDataArr[k * 4 + 3] = it.depthLayer;
    }

    geo.setAttribute('aInstData', new T.InstancedBufferAttribute(instDataArr, 4));
    ownedGeos.push(geo);

    const mesh = new T.InstancedMesh(geo, material, items.length);
    mesh.name = `ShardBatch_${archIdx}`;
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);

    instancedBatches.push({ mesh, items });
  }

  // 平滑视差与内部状态
  let disposed = false;
  let smoothPx = 0;
  let smoothPy = 0;
  let internalElapsed = 0;

  function update(dt = 0.016, elapsed, envBlend = 0, parallax = null) {
    if (disposed || !group.visible) return;

    const safeDt = Math.min(Math.max(Number.isFinite(dt) ? dt : 0.016, 0), 0.1);
    const t = Number.isFinite(elapsed) ? elapsed : (internalElapsed += safeDt);
    const blend = Math.min(Math.max(Number.isFinite(envBlend) ? envBlend : 0, 0), 1);

    const targetPx = parallax && Number.isFinite(parallax.x) ? parallax.x : 0;
    const targetPy = parallax && Number.isFinite(parallax.y) ? parallax.y : 0;
    const damp = 1 - Math.exp(-safeDt * 6.5);
    smoothPx += (targetPx - smoothPx) * damp;
    smoothPy += (targetPy - smoothPy) * damp;

    uniforms.uTime.value = t;
    uniforms.uEnvBlend.value = blend;

    // 裏界下悬浮扰动略增、微幅外扩增强空间压迫与失重感
    const driftBoost = 1 + blend * 0.35;
    const radialSpread = 1 + blend * 0.06;

    for (let b = 0; b < instancedBatches.length; b++) {
      const { mesh, items } = instancedBatches[b];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];

        const orbitAng = t * it.orbitSpeed * driftBoost;
        const cosO = Math.cos(orbitAng);
        const sinO = Math.sin(orbitAng);

        const ox = (it.baseX * cosO - it.baseZ * sinO * 0.25) * radialSpread;
        const oz = it.baseZ * cosO + it.baseX * sinO * 0.12;

        const bobX = Math.cos(t * it.bobFreq * 0.72 + it.phase) * it.bobAmpX * driftBoost;
        const bobY = Math.sin(t * it.bobFreq + it.phase) * it.bobAmpY * driftBoost;
        const bobZ = Math.sin(t * it.bobFreq * 0.55 + it.phase * 1.7) * (it.bobAmpX * 0.8);

        tempPos.set(
          ox + bobX + smoothPx * 1.45 * it.parallaxGain,
          it.baseY + bobY + smoothPy * 1.05 * it.parallaxGain,
          oz + bobZ
        );
        // 逐帧约束：公转 / 视差摆动后仍不得进入表盘与画框禁区
        keepOutOfDial(tempPos);

        // 动态避让左上品牌标题与右下 NOCTURNUM · 宵仪角标区域（零额外 Draw Call）
        let hudFade = 1.0;
        if (tempPos.z > -6.0) {
          if (tempPos.x < -2.4 && tempPos.y > 2.4) {
            const fx = Math.min(1.0, Math.max(0.0, (-2.4 - tempPos.x) / 1.4));
            const fy = Math.min(1.0, Math.max(0.0, (tempPos.y - 2.4) / 1.2));
            hudFade = Math.min(hudFade, 1.0 - fx * fy);
          }
          if (tempPos.x > 3.2 && tempPos.y < 0.8) {
            const fx = Math.min(1.0, Math.max(0.0, (tempPos.x - 3.2) / 1.4));
            const fy = Math.min(1.0, Math.max(0.0, (0.8 - tempPos.y) / 1.2));
            hudFade = Math.min(hudFade, 1.0 - fx * fy);
          }
          if (tempPos.x > 2.0 && tempPos.y > 2.2) {
            const fx = Math.min(1.0, Math.max(0.0, (tempPos.x - 2.0) / 1.4));
            const fy = Math.min(1.0, Math.max(0.0, (tempPos.y - 2.2) / 1.2));
            hudFade = Math.min(hudFade, 1.0 - fx * fy);
          }
        }
        const safeFade = Math.max(0.001, hudFade);

        tempSpinQuat.setFromAxisAngle(it.spinAxis, t * it.spinSpeed * driftBoost);
        tempQuat.copy(it.initQuat).premultiply(tempSpinQuat);
        tempScale.set(it.scaleX * safeFade, it.scaleY * safeFade, it.scaleZ * safeFade);

        tempMat.compose(tempPos, tempQuat, tempScale);
        mesh.setMatrixAt(i, tempMat);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  function setPalette(palObj) {
    if (disposed || !palObj || typeof palObj !== 'object') return;
    if (palObj.domeHalo) applyRGBToColor(uniforms.uDomeHalo.value, palObj.domeHalo);
    if (palObj.ringBase1) applyRGBToColor(uniforms.uRingBase1.value, palObj.ringBase1);
    if (palObj.crystEnvHi) applyRGBToColor(uniforms.uCrystEnvHi.value, palObj.crystEnvHi);
    if (palObj.crystCaustic) applyRGBToColor(uniforms.uCrystCaustic.value, palObj.crystCaustic);
  }

  function setBgTexture(tex) {
    if (disposed) return;
    if (tex) {
      uniforms.uBgTexture.value = tex;
      uniforms.uHasBgTexture.value = 1.0;
    } else {
      uniforms.uBgTexture.value = fallbackTex;
      uniforms.uHasBgTexture.value = 0.0;
    }
  }

  function resize(rtW, rtH) {
    if (disposed) return;
    if (rtW > 0 && rtH > 0) {
      uniforms.uResolution.value.set(rtW, rtH);
    }
  }

  function setVisible(v) {
    if (disposed) return;
    group.visible = Boolean(v);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;

    for (let i = 0; i < instancedBatches.length; i++) {
      const { mesh } = instancedBatches[i];
      group.remove(mesh);
      if (typeof mesh.dispose === 'function') {
        mesh.dispose();
      }
    }
    instancedBatches.length = 0;

    for (let i = 0; i < ownedGeos.length; i++) {
      ownedGeos[i].dispose();
    }
    ownedGeos.length = 0;

    material.dispose();
    fallbackTex.dispose();
    uniforms.uBgTexture.value = null;
    group.clear();
  }

  // 初始化首帧实例矩阵，防止未调用 update 前全部聚在原点
  update(0, 0, 0, { x: 0, y: 0 });

  return {
    group,
    update,
    setPalette,
    setBgTexture,
    resize,
    setVisible,
    getBatchCount: () => instancedBatches.length,
    dispose,
  };
}