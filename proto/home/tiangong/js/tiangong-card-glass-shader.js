// 缓存每个 THREE 实例对应的 1x1 透明占位纹理，避免 sampler2D 绑定 null 产生告警
const fallbackTextureCache = new WeakMap();

function getFallbackTexture(THREE) {
  let tex = fallbackTextureCache.get(THREE);
  if (!tex) {
    const data = new Uint8Array([0, 0, 0, 0]);
    tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    fallbackTextureCache.set(THREE, tex);
  }
  return tex;
}

function applyPaletteTint(targetColor, tint) {
  if (tint === undefined || tint === null) return;
  if (tint.isColor) {
    targetColor.copy(tint);
  } else if (typeof tint === 'number' || typeof tint === 'string') {
    targetColor.set(tint);
  } else if (
    typeof tint === 'object' &&
    'r' in tint &&
    'g' in tint &&
    'b' in tint
  ) {
    targetColor.setRGB(tint.r, tint.g, tint.b);
  }
}

const VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewPosition;

void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewPosition = -mvPosition.xyz;
  vViewNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPosition;
}
`;

function buildFragmentShader(THREE) {
  const colorSpaceChunk = THREE.ShaderChunk?.colorspace_fragment
    ? '#include <colorspace_fragment>'
    : '#include <encodings_fragment>';

  return /* glsl */ `
uniform sampler2D uColorMap;
uniform sampler2D uEmissiveMap;
uniform sampler2D uBumpMap;
uniform sampler2D uBgTexture;

uniform float uHasColorMap;
uniform float uHasEmissiveMap;
uniform float uHasBumpMap;
uniform float uHasBgTexture;

uniform vec2 uResolution;
uniform vec3 uPaletteTint;
uniform float uIsInner;
uniform float uMode;
uniform float uHover;
uniform float uBumpScale;

varying vec2 vUv;
varying vec3 vViewNormal;
varying vec3 vViewPosition;

// 屏幕空间导数计算凹凸法线扰动（无需几何体预计算 tangent）
vec2 dHdxy_fwd(vec2 uv) {
  vec2 dSTdx = dFdx(uv);
  vec2 dSTdy = dFdy(uv);
  float Hll = uBumpScale * texture2D(uBumpMap, uv).r;
  float dBx = uBumpScale * texture2D(uBumpMap, uv + dSTdx).r - Hll;
  float dBy = uBumpScale * texture2D(uBumpMap, uv + dSTdy).r - Hll;
  return vec2(dBx, dBy);
}

vec3 perturbNormalArb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDirection) {
  vec3 vSigmaX = dFdx(surfPos);
  vec3 vSigmaY = dFdy(surfPos);
  vec3 R1 = cross(vSigmaY, surfNorm);
  vec3 R2 = cross(surfNorm, vSigmaX);

  float fDet = dot(vSigmaX, R1) * faceDirection;
  if (abs(fDet) < 1e-7) return surfNorm;

  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surfNorm - vGrad);
}

// 简易薄膜干涉虹彩近似
vec3 thinFilmIridescence(float cosTheta, float shift) {
  float phase = (1.0 - cosTheta) * 5.0 + shift;
  return 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));
}

void main() {
  float faceDirection = gl_FrontFacing ? 1.0 : -1.0;
  vec3 N = normalize(vViewNormal) * faceDirection;
  vec3 V = normalize(vViewPosition);

  if (uHasBumpMap > 0.5) {
    N = perturbNormalArb(-vViewPosition, N, dHdxy_fwd(vUv), faceDirection);
  }

  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, mix(3.2, 2.2, uIsInner));

  // mode 支持 0(常态) / 1(激活) / 2(仪式显化) 或连续过渡值
  float modeActive = clamp(uMode, 0.0, 1.0);
  float modeRitual = clamp(uMode - 1.0, 0.0, 1.0);
  float hover = clamp(uHover, 0.0, 1.0);

  // 1. 屏幕空间背景折射 + 轻微色散
  vec2 screenUv = gl_FragCoord.xy / max(uResolution, vec2(1.0));
  float refractStrength = mix(0.016, 0.008, uIsInner) * (1.0 + 0.35 * hover + 0.25 * modeRitual);
  float dispersion = mix(0.14, 0.04, uIsInner) * (1.0 + 0.5 * hover);
  vec2 refractOffset = N.xy * refractStrength;

  vec3 bgColor;
  if (uHasBgTexture > 0.5) {
    vec2 uvR = clamp(screenUv + refractOffset * (1.0 + dispersion), vec2(0.002), vec2(0.998));
    vec2 uvG = clamp(screenUv + refractOffset, vec2(0.002), vec2(0.998));
    vec2 uvB = clamp(screenUv + refractOffset * (1.0 - dispersion), vec2(0.002), vec2(0.998));
    bgColor = vec3(
      texture2D(uBgTexture, uvR).r,
      texture2D(uBgTexture, uvG).g,
      texture2D(uBgTexture, uvB).b
    );
    bgColor = min(pow(max(bgColor, vec3(0.0)), vec3(2.2)), vec3(0.92));
  } else {
    // 未提供背景纹理时的星穹玻璃兜底底色
    bgColor = uPaletteTint * (0.08 + 0.14 * fresnel);
  }

  // 2. 玻璃体着色、边缘框光与高光反射
  vec2 edgeDist = min(vUv, 1.0 - vUv);
  float borderMask = 1.0 - smoothstep(0.0, 0.035, min(edgeDist.x, edgeDist.y));

  vec3 tintAbsorb = mix(vec3(1.0), uPaletteTint, mix(0.28, 0.18, uIsInner) + 0.12 * modeActive);
  vec3 glassColor = bgColor * tintAbsorb;

  // 双虚拟光源（主斜光 + 逆向轮廓光）
  vec3 L1 = normalize(vec3(0.45, 0.65, 0.62));
  vec3 L2 = normalize(vec3(-0.55, -0.35, 0.75));
  vec3 H1 = normalize(L1 + V);
  vec3 H2 = normalize(L2 + V);

  float specPower = mix(96.0, 48.0, uIsInner);
  float spec1 = pow(max(dot(N, H1), 0.0), specPower);
  float spec2 = pow(max(dot(N, H2), 0.0), specPower * 0.5) * 0.45;
  float specIntensity = mix(0.32, 0.25, uIsInner) * (1.0 + 0.45 * hover + 0.3 * modeActive);

  // 悬停斜向扫光与微弱虹彩（对齐主题 1 心形水晶紫银折射棱边）
  float sheenCoord = (vUv.x * 0.7 + vUv.y * 0.5) - (hover * 0.6 + modeActive * 0.2);
  float sheen = exp(-pow(sheenCoord * 4.5, 2.0)) * (0.14 * hover + 0.16 * modeRitual);
  vec3 iridescence = thinFilmIridescence(NdotV, hover * 0.35 + modeRitual * 0.5);

  vec3 heartEdge = mix(vec3(0.76, 0.72, 0.96), iridescence, 0.42 + 0.28 * hover);
  vec3 rimColor = mix(heartEdge, uPaletteTint, 0.34);
  float rimStrength = mix(0.72, 0.48, uIsInner) * (1.0 + 0.6 * hover + 0.45 * modeActive + 0.4 * modeRitual);

  glassColor += rimColor * (fresnel * rimStrength + borderMask * (0.36 + 0.38 * hover + 0.32 * modeActive));
  glassColor += mix(vec3(0.95, 0.92, 1.02), uPaletteTint, 0.22) * ((spec1 + spec2) * specIntensity + sheen);
  // 昼仪宣纸亮底下的冷紫靛斜切玻璃边缘描边
  glassColor = mix(glassColor, glassColor * vec3(0.50, 0.48, 0.74), borderMask * (1.0 - uIsInner) * 0.42);

  // 3. 卦象主贴图（仅正面渲染，背面为纯净通透蓝宝石磨砂玻璃，彻底消除双面镜像文字重影！）
  float frontFace = gl_FrontFacing ? 1.0 : 0.0;
  vec4 cardSample = (uHasColorMap > 0.5 && frontFace > 0.5) ? texture2D(uColorMap, vUv) : vec4(0.0);
  float cardAlpha = cardSample.a * frontFace;
  vec3 cardSurfRGB = pow(max(cardSample.rgb, vec3(0.0)), vec3(1.72)) * mix(vec3(1.42), uPaletteTint * 1.38, 0.16);
  vec3 cardInnerRGB = pow(max(cardSample.rgb, vec3(0.0)), vec3(1.72)) * mix(vec3(1.52), uPaletteTint * 1.45, 0.16);
  vec3 cardRGB = mix(cardSurfRGB, cardInnerRGB, uIsInner);

  // 昼宵统一暗场黑曜/午夜蓝宝石衬底，确保金银星图与铭文在金属壳内清锐呈现
  vec3 surfFrost = mix(glassColor * 0.36, vec3(0.055, 0.048, 0.072) + uPaletteTint * 0.042, 0.72);
  vec3 innerSmoke = mix(glassColor * 0.34, vec3(0.032, 0.050, 0.092) + uPaletteTint * 0.048, 0.72);
  vec3 frostGlass = mix(surfFrost, innerSmoke, uIsInner);
  float inkMask = mix(smoothstep(0.03, 0.52, cardAlpha), smoothstep(0.02, 0.38, cardAlpha), uIsInner);
  vec3 surfaceColor = mix(frostGlass, cardRGB + glassColor * mix(0.03, 0.03, uIsInner), inkMask);

  // 4. 发光铭文叠加（仅正面，严格线性化）
  vec3 emissiveColor = vec3(0.0);
  float emissiveLuma = 0.0;
  if (uHasEmissiveMap > 0.5 && frontFace > 0.5) {
    vec4 emSample = texture2D(uEmissiveMap, vUv);
    float emBoost = mix(0.30, 1.25, uIsInner) * (1.0 + 0.65 * hover + 0.45 * modeActive + 0.9 * modeRitual);
    emissiveColor = pow(max(emSample.rgb, vec3(0.0)), vec3(2.2)) * uPaletteTint * emBoost;
    emissiveLuma = max(emSample.r, max(emSample.g, emSample.b)) * emSample.a;
  }

  vec3 finalRGB = min(surfaceColor + emissiveColor, vec3(2.2));

  // 5. 透明通道计算：双仪保留切角折射边缘，同时适当增强底托不透明度保障小字清晰
  float baseGlassAlpha = mix(0.58, 0.76, uIsInner)
    + fresnel * mix(0.30, 0.38, uIsInner)
    + borderMask * (0.36 + 0.18 * hover);

  float finalAlpha = clamp(
    max(baseGlassAlpha, max(cardAlpha, emissiveLuma)) + (spec1 * 0.25 * (1.0 - uIsInner)),
    0.0,
    1.0
  );

  gl_FragColor = vec4(finalRGB, finalAlpha);

  #include <tonemapping_fragment>
  ${colorSpaceChunk}
}
`;
}

/**
 * 创建星穹玻璃卡面 ShaderMaterial
 * @param {typeof import('three')} THREE
 * @param {Object} options
 * @returns {import('three').ShaderMaterial}
 */
export function createCardGlassMaterial(THREE, options = {}) {
  const {
    colorMap = null,
    emissiveMap = null,
    bumpMap = null,
    bgTexture = null,
    isInner = false,
    width = 1,
    height = 1,
    paletteTint = 0xffffff,
  } = options;

  const fallback = getFallbackTexture(THREE);
  const tintColor = new THREE.Color(0xffffff);
  applyPaletteTint(tintColor, paletteTint);

  const uniforms = {
    uColorMap: { value: colorMap || fallback },
    uEmissiveMap: { value: emissiveMap || fallback },
    uBumpMap: { value: bumpMap || fallback },
    uBgTexture: { value: bgTexture || fallback },

    uHasColorMap: { value: colorMap ? 1.0 : 0.0 },
    uHasEmissiveMap: { value: emissiveMap ? 1.0 : 0.0 },
    uHasBumpMap: { value: bumpMap ? 1.0 : 0.0 },
    uHasBgTexture: { value: bgTexture ? 1.0 : 0.0 },

    uResolution: {
      value: new THREE.Vector2(Math.max(1, width), Math.max(1, height)),
    },
    uPaletteTint: { value: tintColor },
    uIsInner: { value: isInner ? 1.0 : 0.0 },
    uMode: { value: 0.0 },
    uHover: { value: 0.0 },
    uBumpScale: { value: isInner ? 0.06 : 0.05 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERTEX_SHADER,
    fragmentShader: buildFragmentShader(THREE),
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  // 挂在 userData 上，供 syncCardGlassUniforms 置空贴图时复用同一个占位纹理
  material.userData._cardGlassFallback = fallback;

  return material;
}

/**
 * 动态同步玻璃卡面材质 Uniforms（零额外对象分配，适合在每帧或交互回调中调用）
 * @param {import('three').ShaderMaterial} mat
 * @param {Object} updates
 */
export function syncCardGlassUniforms(mat, updates = {}) {
  if (!mat || !mat.uniforms || !updates) return mat;

  const u = mat.uniforms;
  const fallback = mat.userData?._cardGlassFallback || null;

  if ('bgTexture' in updates) {
    const tex = updates.bgTexture;
    u.uBgTexture.value = tex || fallback;
    u.uHasBgTexture.value = tex ? 1.0 : 0.0;
  }

  if ('colorMap' in updates) {
    const tex = updates.colorMap;
    u.uColorMap.value = tex || fallback;
    u.uHasColorMap.value = tex ? 1.0 : 0.0;
  }

  if ('emissiveMap' in updates) {
    const tex = updates.emissiveMap;
    u.uEmissiveMap.value = tex || fallback;
    u.uHasEmissiveMap.value = tex ? 1.0 : 0.0;
  }

  if ('bumpMap' in updates) {
    const tex = updates.bumpMap;
    u.uBumpMap.value = tex || fallback;
    u.uHasBumpMap.value = tex ? 1.0 : 0.0;
  }

  if (updates.width !== undefined || updates.height !== undefined) {
    const nextW =
      updates.width !== undefined ? Math.max(1, updates.width) : u.uResolution.value.x;
    const nextH =
      updates.height !== undefined ? Math.max(1, updates.height) : u.uResolution.value.y;
    u.uResolution.value.set(nextW, nextH);
  }

  if (updates.mode !== undefined) {
    u.uMode.value = Number(updates.mode) || 0.0;
  }

  if (updates.hover !== undefined) {
    u.uHover.value = Number(updates.hover) || 0.0;
  }

  if (updates.paletteTint !== undefined) {
    applyPaletteTint(u.uPaletteTint.value, updates.paletteTint);
  }

  return mat;
}