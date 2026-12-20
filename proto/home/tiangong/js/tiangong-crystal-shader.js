/**
 * tiangong-crystal-shader.js
 * 天工双晶 · 星穹旗舰级真背景折射光学材质扩展（纯原生 ES Module，零外部依赖，兼容 Three.js r170+ / WebGL2）
 */

export const CRYSTAL_OPTICS_PRESETS = Object.freeze({
  fluorite: Object.freeze({
    ior: 1.44,
    dispersion: 0.015,
    refractStrength: 0.062,
    filterColor: 0x5030be,
    causticColor: 0xa688ff,
    envHighlight: 0xf4f0ff,
    edgeBoost: 1.15,
    transparency: 0.54,
    fresnelPower: 3.8,
    causticStrength: 0.22,
  }),
  crimson: Object.freeze({
    ior: 1.78,
    dispersion: 0.016,
    refractStrength: 0.072,
    filterColor: 0x5c0606,
    causticColor: 0xe8481c,
    envHighlight: 0xffe8de,
    edgeBoost: 1.08,
    transparency: 0.38,
    fresnelPower: 3.6,
    causticStrength: 0.22,
  }),
  obsidian: Object.freeze({
    ior: 1.62,
    dispersion: 0.005,
    refractStrength: 0.020,
    filterColor: 0x05070e,
    causticColor: 0x8ea8d8,
    envHighlight: 0xdcebff,
    edgeBoost: 1.25,
    transparency: 0.04,
    fresnelPower: 3.4,
    causticStrength: 0.08,
  }),
  crystal: Object.freeze({
    ior: 1.544,
    dispersion: 0.024,
    refractStrength: 0.078,
    filterColor: 0xd6e2f6,
    causticColor: 0xc8e4ff,
    envHighlight: 0xffffff,
    edgeBoost: 1.15,
    transparency: 0.84,
    fresnelPower: 4.0,
    causticStrength: 0.18,
  }),
  astral_heart: Object.freeze({
    ior: 1.544,
    dispersion: 0.032,
    refractStrength: 0.078,
    filterColor: 0x9b8ed8,
    causticColor: 0xc290ff,
    envHighlight: 0xf4f0ff,
    edgeBoost: 1.38,
    transparency: 0.84,
    fresnelPower: 3.8,
    causticStrength: 0.30,
  }),
});

const OPTICS_SHADER_MARKER = 'TIANGONG_CRYSTAL_OPTICS_V1';

const VERTEX_DECL_CHUNK = /* glsl */ `
// ${OPTICS_SHADER_MARKER}
attribute vec3 aEdgeMask;
varying vec3 vOptLocalPos;
varying vec3 vOptViewPos;
varying vec3 vOptViewNorm;
varying vec3 vOptEdgeBary;
`;

const VERTEX_ASSIGN_FROM_VIEWPOS_CHUNK = /* glsl */ `
{
  vOptLocalPos = transformed;
  vOptViewPos = -vViewPosition;
  float optNormLen = length( transformedNormal );
  vOptViewNorm = optNormLen > 1e-5 ? ( transformedNormal / optNormLen ) : vec3( 0.0, 0.0, 1.0 );
  vOptEdgeBary = aEdgeMask;
}
`;

const VERTEX_ASSIGN_FROM_MVPOS_CHUNK = /* glsl */ `
{
  vOptLocalPos = transformed;
  vOptViewPos = mvPosition.xyz;
  float optNormLen = length( transformedNormal );
  vOptViewNorm = optNormLen > 1e-5 ? ( transformedNormal / optNormLen ) : vec3( 0.0, 0.0, 1.0 );
  vOptEdgeBary = aEdgeMask;
}
`;

const FRAGMENT_DECL_CHUNK = /* glsl */ `
// ${OPTICS_SHADER_MARKER}
varying vec3 vOptLocalPos;
varying vec3 vOptViewPos;
varying vec3 vOptViewNorm;
varying vec3 vOptEdgeBary;

uniform sampler2D uBgTex;
uniform float uHasBgTex;
uniform vec2 uResolution;
uniform float uOptRefr;
uniform float uOptDisp;
uniform float uOptTrans;
uniform float uOptEdgeBoost;
uniform vec3 uOptFilter;
uniform vec3 uOptCaustic;
uniform vec3 uOptEnvHi;
uniform float uOptCausticAmt;
uniform float uOptFresnelPow;
uniform vec3 uPaletteTint;
uniform float uOptIor;
uniform float uHeartStyle;
uniform float uRealmMode;

float crystLuma( vec3 c ) {
  return dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
}
`;

const FRAGMENT_OPTICS_CHUNK = /* glsl */ `
{
  // 1. 视图空间几何基向量与平滑/平面切面双法线构建
  float optVLen = length( vOptViewPos );
  vec3 optV = optVLen > 1e-5 ? ( -vOptViewPos / optVLen ) : vec3( 0.0, 0.0, 1.0 );

  float optSnLen = length( vOptViewNorm );
  vec3 optSmoothN = optSnLen > 1e-5 ? ( vOptViewNorm / optSnLen ) : vec3( 0.0, 0.0, 1.0 );

  vec3 optDpdx = dFdx( vOptViewPos );
  vec3 optDpdy = dFdy( vOptViewPos );
  vec3 optFaceRaw = cross( optDpdx, optDpdy );
  float optFaceLen = length( optFaceRaw );
  vec3 optFaceN = optFaceLen > 1e-6 ? ( optFaceRaw / optFaceLen ) : optSmoothN;

  if ( dot( optFaceN, optSmoothN ) < 0.0 ) {
    optFaceN = -optFaceN;
  }
  if ( !gl_FrontFacing ) {
    optFaceN = -optFaceN;
    optSmoothN = -optSmoothN;
  }

  vec3 optN = normalize( mix( optSmoothN, optFaceN, 0.62 ) );
  float optNdv = clamp( abs( dot( optN, optV ) ), 0.001, 1.0 );

  // 物理 IOR 菲涅耳项
  float optIorSafe = max( uOptIor, 1.02 );
  float optR0 = ( optIorSafe - 1.0 ) / ( optIorSafe + 1.0 );
  float optF0 = optR0 * optR0;
  float optOneMinusNdv = clamp( 1.0 - optNdv, 0.0001, 1.0 );
  float optFresnel = clamp(
    optF0 + ( 1.0 - optF0 ) * pow( optOneMinusNdv, max( uOptFresnelPow, 1.0 ) ),
    0.0,
    1.0
  );

  // 2. Beer-Lambert 厚度吸收滤色（结合掠射角厚度与局部 Y 坐标渐变）
  float optHeightFactor = clamp( 0.58 - vOptLocalPos.y * 0.26, 0.18, 1.28 );
  float optThickness = clamp( ( 0.34 + ( 1.0 - optNdv ) * 1.48 ) * optHeightFactor, 0.12, 2.5 );
  vec3 optTintFilter = clamp( uOptFilter * uPaletteTint, vec3( 0.02 ), vec3( 1.0 ) );
  vec3 optSigma = -log( max( optTintFilter, vec3( 0.025 ) ) );
  vec3 optTransmittance = exp( -optSigma * optThickness * mix( 1.32, 0.62, clamp( uOptTrans, 0.0, 1.0 ) ) );

  vec3 optBaseCol = gl_FragColor.rgb;
  float optBaseA = gl_FragColor.a;
  float optVisMask = smoothstep( 0.0, 0.04, optBaseA );
  vec3 optPbrSoft = optBaseCol / ( vec3( 1.0 ) + max( optBaseCol, vec3( 0.0 ) ) * 0.35 );
  float optBaseLuma = crystLuma( optPbrSoft );

  // 真实二面角折痕 1.45px 抗锯齿棱线（严格隐藏共面三角对角线）
  vec3 optDEdge = max( fwidth( vOptEdgeBary ), vec3( 1e-4 ) );
  vec3 optEdgeAA = smoothstep( vec3( 0.0 ), optDEdge * 1.45, vOptEdgeBary );
  float optCreaseLine = 1.0 - min( min( optEdgeAA.x, optEdgeAA.y ), optEdgeAA.z );

  // 3. 屏幕空间真背景三通道 RGB 折射色散（严格能量守恒，绝不叠加爆白）
  vec3 optComped = optPbrSoft;
  float optBgLuma = 0.85;
  float optObliqueFace = 0.0;
  float optCrystalTir = 0.0;

  if ( uHasBgTex > 0.5 ) {
    vec2 optScreenUv = gl_FragCoord.xy / max( uResolution, vec2( 1.0 ) );
    float optGrazingScale = mix( 0.78, 1.32, 1.0 - optNdv );
    vec2 optRefrVec = optN.xy * optGrazingScale;

    vec2 optUvCenter = optScreenUv - optRefrVec * uOptRefr;
    vec2 optDispShift = optRefrVec * uOptDisp;

    vec2 optUvR = clamp( optUvCenter + optDispShift, vec2( 0.002 ), vec2( 0.998 ) );
    vec2 optUvG = clamp( optUvCenter,                vec2( 0.002 ), vec2( 0.998 ) );
    vec2 optUvB = clamp( optUvCenter - optDispShift, vec2( 0.002 ), vec2( 0.998 ) );

    vec3 optRefrRaw = vec3(
      texture2D( uBgTex, optUvR ).r,
      texture2D( uBgTex, optUvG ).g,
      texture2D( uBgTex, optUvB ).b
    );
    // astralEnv.getBgTexture() 输出 sRGB 色彩，而此处位于线性空间，且钳制高光防宣纸冲爆晶体
    optRefrRaw = min( pow( max( optRefrRaw, vec3( 0.0 ) ), vec3( 2.2 ) ), vec3( 0.88 ) );
    optBgLuma = clamp( crystLuma( optRefrRaw ), 0.0, 1.5 );

    if ( uOptTrans < 0.15 ) {
      // 黑曜石不透明火山玻璃：深邃玄黑内核 + 锐利高反菲涅耳对比
      vec3 optObsDepth = vec3( 0.003, 0.004, 0.007 ) * ( 0.40 + 0.60 * optNdv );
      optComped = optPbrSoft * mix( 0.68, 1.28, optFresnel ) + optObsDepth;
    } else {
      // 能量守恒菲涅耳透射/反射分流（绝不同时叠加满 PBR 与满折射！）
      vec3 optRefrFiltered = optRefrRaw * optTransmittance;
      float optGlowPreserve = smoothstep( 0.85, 2.2, optBaseLuma );
      float optRefrMix = clamp( uOptTrans * ( 1.0 - optFresnel * 0.76 ), 0.0, 0.88 ) * ( 1.0 - optGlowPreserve * 0.75 );
      vec3 optSurfaceLayer = optPbrSoft * mix( 0.22, 0.78, optFresnel );
      optComped = mix( optPbrSoft, optRefrFiltered * ( 1.0 - optFresnel * 0.55 ) + optSurfaceLayer, optRefrMix );

      float optLightBg = smoothstep( 0.32, 0.72, optBgLuma );
      optObliqueFace = smoothstep( 0.12, 0.85, optOneMinusNdv );
      optCrystalTir = smoothstep( 0.70, 0.86, uOptTrans ) * optLightBg;
      // 白宣底透明水晶：斜切面微靛折射阴影 + 连续 1px 暗靛折痕轮廓，中心保持通透可见表盘
      optComped *= mix( vec3( 1.0 ), vec3( 0.68, 0.74, 0.86 ), optObliqueFace * 0.55 * optCrystalTir );
      optComped = mix( optComped, vec3( 0.14, 0.19, 0.30 ), clamp( optCreaseLine * 0.72 * optCrystalTir, 0.0, 0.76 ) );
      // 白宣底彩晶（紫萤/熔曜）：深宝石切面暗棱勾勒，彻底杜绝奶白塑料雾
      float optColoredLight = ( 1.0 - smoothstep( 0.70, 0.86, uOptTrans ) ) * optLightBg;
      optComped = mix( optComped, optTintFilter * 0.18, optCreaseLine * 0.48 * optColoredLight );
    }
  }

  // 4. 连续二面角折痕棱线 + 导数辅助锐边钻石刃光
  float optFaceDelta = length( dFdx( optFaceN ) ) + length( dFdy( optFaceN ) );
  float optSmoothDelta = length( dFdx( optSmoothN ) ) + length( dFdy( optSmoothN ) );
  float optEdgeMetric = max( optFaceDelta, optSmoothDelta * 1.25 );
  float optFacetEdge = max( optCreaseLine, smoothstep( 0.12, 0.48, optEdgeMetric ) * 0.65 );

  vec3 optEdgeGlow;
  if ( uOptTrans < 0.15 ) {
    float optObsEdgeW = mix( 0.58, 1.0, optOneMinusNdv * 0.6 + optFresnel * 0.4 );
    optEdgeGlow = mix( uOptEnvHi, uOptCaustic, 0.22 ) * uPaletteTint * ( optFacetEdge * optObsEdgeW * uOptEdgeBoost * 0.78 );
  } else {
    float optEdgeWeight = mix( 0.48, 1.0, pow( optOneMinusNdv, 1.35 ) * 0.55 + optFresnel * 0.55 );
    vec3 optEdgeColor = mix( uOptEnvHi, uOptCaustic, 0.28 ) * uPaletteTint;
    optEdgeGlow = optEdgeColor * ( optFacetEdge * optEdgeWeight * uOptEdgeBoost * 0.82 * ( 1.0 - optCrystalTir * 0.55 ) );
  }

  // 极细外轮廓菲涅耳冷/暖棱边高光
  float optRimMask = pow( optOneMinusNdv, max( uOptFresnelPow + 1.1, 3.8 ) );
  vec3 optRimGlow = mix( uOptEnvHi, optTintFilter, 0.25 ) * uPaletteTint * ( optRimMask * uOptEdgeBoost * 0.24 );

  // 5. 内部透光焦散微芒
  vec3 optRefractRay = refract( -optV, optN, 1.0 / optIorSafe );
  vec3 optCausticCoord = vOptLocalPos * 2.5 + optRefractRay * 1.75;
  float optWave1 = sin( optCausticCoord.x * 3.1 + optCausticCoord.y * 2.2 ) * cos( optCausticCoord.z * 2.8 - optCausticCoord.y * 1.6 );
  float optWave2 = sin( optCausticCoord.y * 4.2 - optCausticCoord.z * 3.4 ) * cos( optCausticCoord.x * 2.6 + optCausticCoord.z * 2.1 );
  float optCausticNoise = pow( clamp( 0.5 + 0.5 * ( optWave1 * 0.6 + optWave2 * 0.4 ), 0.0001, 1.0 ), 3.0 );
  float optCausticAngle = smoothstep( 0.14, 0.86, 1.0 - optNdv );
  float optCausticBgGain = mix( 0.62, 1.38, clamp( optBgLuma, 0.0, 1.5 ) / 1.5 );
  vec3 optCausticGlow = uOptCaustic * uPaletteTint * ( optCausticAngle * mix( 0.48, 1.18, optCausticNoise ) * uOptCausticAmt * 0.68 * optCausticBgGain );

  // 6. 离散窄角切面钻石纯白微闪（仅极少数高角度斜切面触发，平面中心保持通透）
  vec3 optKey1 = normalize( vec3( 0.58, 0.72, 0.38 ) );
  vec3 optKey2 = normalize( vec3( -0.66, 0.48, 0.57 ) );
  vec3 optHalf1 = normalize( optKey1 + optV );
  vec3 optHalf2 = normalize( optKey2 + optV );

  float optSpec1 = pow( max( dot( optFaceN, optHalf1 ), 0.0001 ), 260.0 );
  float optSpec2 = pow( max( dot( optFaceN, optHalf2 ), 0.0001 ), 300.0 );
  float optObliqueGate = smoothstep( 0.82, 0.36, optNdv );
  float optGlint = ( smoothstep( 0.28, 0.88, optSpec1 ) + smoothstep( 0.32, 0.90, optSpec2 ) * 0.85 ) * optObliqueGate;
  vec3 optSparkle = uOptEnvHi * ( optGlint * ( 0.55 + uOptEdgeBoost * 0.35 ) );

  // 汇总光学层：绝不抬高透明水晶中心 Alpha，让 3D 表盘清晰透现
  // 可选：主题 1 心形水晶光学融合（uHeartStyle > 0.5 时激活，不影响 01 原生双晶）
  vec3 optHeartAdd = vec3( 0.0 );
  float optHeartBoostA = 0.0;
  if ( uHeartStyle > 0.5 ) {
    vec3 hR = reflect( -optV, optFaceN );
    float hFlashA = smoothstep( 0.84, 0.985, dot( hR, normalize( vec3( -0.56, 0.68, 0.47 ) ) ) );
    float hFlashB = smoothstep( 0.86, 0.985, dot( hR, normalize( vec3(  0.66, 0.56, 0.50 ) ) ) );
    float hRimC   = smoothstep( 0.74, 0.95,  dot( hR, normalize( vec3( -0.74, -0.32, 0.59 ) ) ) );
    vec3 hPrism   = 0.5 + 0.5 * cos( 6.28318 * ( optOneMinusNdv * 3.8 + vec3( 0.0, 0.33, 0.67 ) ) );
    float hPrismW = optFresnel * optObliqueFace * mix( 0.34, 0.52, uRealmMode );
    vec3 hEdgeCol = mix( vec3( 0.16, 0.14, 0.30 ), vec3( 0.94, 0.91, 1.02 ), uRealmMode );
    optComped = mix( optComped, hEdgeCol, clamp( optCreaseLine * mix( 0.56, 0.18, uRealmMode ), 0.0, 0.64 ) );
    optHeartAdd += vec3( 0.84, 0.80, 0.98 ) * ( hFlashA * 0.46 + hFlashB * 0.38 ) * optVisMask;
    optHeartAdd += vec3( 0.68, 0.56, 0.92 ) * hRimC * 0.28 * optVisMask;
    optHeartAdd += hPrism * hPrismW * optVisMask;
    optHeartAdd += vec3( 0.94, 0.91, 1.02 ) * optCreaseLine * uRealmMode * 0.42 * optVisMask;
    optHeartBoostA = ( hFlashA * 0.24 + hFlashB * 0.20 + hPrismW * 0.18 ) * optVisMask;
  }

  vec3 optAdditive = ( optEdgeGlow + optRimGlow + optCausticGlow + optSparkle ) * optVisMask + optHeartAdd;
  float optOutAlpha = clamp(
    optBaseA + ( optCreaseLine * ( 0.36 + 0.34 * optCrystalTir ) + optObliqueFace * 0.30 * optCrystalTir + optGlint * 0.38 ) * optVisMask + optHeartBoostA,
    0.0,
    1.0
  );

  gl_FragColor = vec4( optComped + optAdditive, optOutAlpha );
}
`;

function resolvePreset(presetKey) {
  if (presetKey && Object.prototype.hasOwnProperty.call(CRYSTAL_OPTICS_PRESETS, presetKey)) {
    return CRYSTAL_OPTICS_PRESETS[presetKey];
  }
  return CRYSTAL_OPTICS_PRESETS.fluorite;
}

function assignColorUniform(uniform, value) {
  if (!uniform || !uniform.value || value === undefined || value === null) return;
  const target = uniform.value;
  if (typeof value === 'object' && typeof value.r === 'number' && typeof value.g === 'number' && typeof value.b === 'number') {
    if (typeof target.copy === 'function' && value.isColor) {
      target.copy(value);
    } else if (typeof target.setRGB === 'function') {
      target.setRGB(value.r, value.g, value.b);
    }
    return;
  }
  if (typeof target.set === 'function') {
    target.set(value);
  }
}

function injectAfterCommonOrBeforeMain(source, chunk) {
  if (source.includes('#include <common>')) {
    return source.replace('#include <common>', `#include <common>\n${chunk}`);
  }
  const mainMatch = source.match(/void\s+main\s*\(\s*\)\s*\{/);
  if (mainMatch && mainMatch.index !== undefined) {
    return `${source.slice(0, mainMatch.index)}\n${chunk}\n${source.slice(mainMatch.index)}`;
  }
  return `${chunk}\n${source}`;
}

export function createCrystalOpticsUniforms(THREE, presetKey = 'fluorite') {
  const preset = resolvePreset(presetKey);
  return {
    uBgTex: { value: null },
    uHasBgTex: { value: 0.0 },
    uResolution: { value: new THREE.Vector2(1440, 900) },
    uOptRefr: { value: preset.refractStrength },
    uOptDisp: { value: preset.dispersion },
    uOptTrans: { value: preset.transparency },
    uOptEdgeBoost: { value: preset.edgeBoost },
    uOptFilter: { value: new THREE.Color(preset.filterColor) },
    uOptCaustic: { value: new THREE.Color(preset.causticColor) },
    uOptEnvHi: { value: new THREE.Color(preset.envHighlight) },
    uOptCausticAmt: { value: preset.causticStrength },
    uOptFresnelPow: { value: preset.fresnelPower },
    uPaletteTint: { value: new THREE.Color(1, 1, 1) },
    uOptIor: { value: preset.ior },
    uHeartStyle: { value: 0.0 },
    uRealmMode: { value: 1.0 },
  };
}

export function applyCrystalOpticsToShader(shader, extraUniforms) {
  if (!shader || !shader.uniforms) return shader;

  // 1. 安全合并 uniform，绝不覆盖宿主已存在的破碎动力学等 uniform
  if (extraUniforms && typeof extraUniforms === 'object') {
    for (const key of Object.keys(extraUniforms)) {
      if (!Object.prototype.hasOwnProperty.call(shader.uniforms, key)) {
        shader.uniforms[key] = extraUniforms[key];
      }
    }
  }

  // 兜底默认值，防止外部传入部分缺失 uniform 导致 WebGL2 采样异常
  const fallbackScalarDefaults = {
    uHasBgTex: 0.0,
    uOptRefr: CRYSTAL_OPTICS_PRESETS.fluorite.refractStrength,
    uOptDisp: CRYSTAL_OPTICS_PRESETS.fluorite.dispersion,
    uOptTrans: CRYSTAL_OPTICS_PRESETS.fluorite.transparency,
    uOptEdgeBoost: CRYSTAL_OPTICS_PRESETS.fluorite.edgeBoost,
    uOptCausticAmt: CRYSTAL_OPTICS_PRESETS.fluorite.causticStrength,
    uOptFresnelPow: CRYSTAL_OPTICS_PRESETS.fluorite.fresnelPower,
    uOptIor: CRYSTAL_OPTICS_PRESETS.fluorite.ior,
    uHeartStyle: 0.0,
    uRealmMode: 1.0,
  };
  for (const key of Object.keys(fallbackScalarDefaults)) {
    if (!Object.prototype.hasOwnProperty.call(shader.uniforms, key)) {
      shader.uniforms[key] = { value: fallbackScalarDefaults[key] };
    }
  }
  if (!Object.prototype.hasOwnProperty.call(shader.uniforms, 'uBgTex')) {
    shader.uniforms.uBgTex = { value: null };
  }

  // 防止同一 shader 实例重复注入
  if (
    typeof shader.vertexShader === 'string' &&
    !shader.vertexShader.includes(OPTICS_SHADER_MARKER)
  ) {
    let vs = injectAfterCommonOrBeforeMain(shader.vertexShader, VERTEX_DECL_CHUNK);

    if (vs.includes('#include <worldpos_vertex>')) {
      vs = vs.replace(
        '#include <worldpos_vertex>',
        `${VERTEX_ASSIGN_FROM_VIEWPOS_CHUNK}\n#include <worldpos_vertex>`
      );
    } else if (vs.includes('#include <fog_vertex>')) {
      vs = vs.replace(
        '#include <fog_vertex>',
        `${VERTEX_ASSIGN_FROM_VIEWPOS_CHUNK}\n#include <fog_vertex>`
      );
    } else if (vs.includes('#include <project_vertex>')) {
      vs = vs.replace(
        '#include <project_vertex>',
        `#include <project_vertex>\n${VERTEX_ASSIGN_FROM_MVPOS_CHUNK}`
      );
    } else {
      const lastBrace = vs.lastIndexOf('}');
      if (lastBrace !== -1) {
        vs = `${vs.slice(0, lastBrace)}\n${VERTEX_ASSIGN_FROM_MVPOS_CHUNK}\n${vs.slice(lastBrace)}`;
      }
    }

    shader.vertexShader = vs;
  }

  if (
    typeof shader.fragmentShader === 'string' &&
    !shader.fragmentShader.includes(OPTICS_SHADER_MARKER)
  ) {
    let fs = injectAfterCommonOrBeforeMain(shader.fragmentShader, FRAGMENT_DECL_CHUNK);

    const hostHookMarker = '// __TGX_CRYSTAL_OPTICS_HOOK__';
    const hostPhysAssignRegex = /gl_FragColor\s*=\s*vec4\(\s*outgoingLight\s*,\s*physA\s*\)\s*;/;
    if (fs.includes(hostHookMarker)) {
      fs = fs.replace(hostHookMarker, `${hostHookMarker}\n${FRAGMENT_OPTICS_CHUNK}`);
    } else if (hostPhysAssignRegex.test(fs)) {
      fs = fs.replace(hostPhysAssignRegex, (match) => `${match}\n${FRAGMENT_OPTICS_CHUNK}`);
    } else if (fs.includes('#include <tonemapping_fragment>')) {
      fs = fs.replace(
        '#include <tonemapping_fragment>',
        `${FRAGMENT_OPTICS_CHUNK}\n#include <tonemapping_fragment>`
      );
    } else if (fs.includes('#include <dithering_fragment>')) {
      fs = fs.replace(
        '#include <dithering_fragment>',
        `${FRAGMENT_OPTICS_CHUNK}\n#include <dithering_fragment>`
      );
    } else {
      const lastBrace = fs.lastIndexOf('}');
      if (lastBrace !== -1) {
        fs = `${fs.slice(0, lastBrace)}\n${FRAGMENT_OPTICS_CHUNK}\n${fs.slice(lastBrace)}`;
      }
    }

    shader.fragmentShader = fs;
  }

  return shader;
}

export function syncCrystalOpticsPreset(THREE, uniforms, presetKey, overrides = {}) {
  if (!uniforms) return null;

  const preset = resolvePreset(presetKey);
  const safeOverrides = overrides && typeof overrides === 'object' ? overrides : {};

  const targetIor = Number.isFinite(safeOverrides.ior) ? safeOverrides.ior : preset.ior;
  const baseIorDelta = Math.max(preset.ior - 1.0, 0.05);
  const iorScale = Math.max(targetIor - 1.0, 0.05) / baseIorDelta;

  const targetRefr = Number.isFinite(safeOverrides.refractStrength)
    ? safeOverrides.refractStrength
    : preset.refractStrength * iorScale;

  const targetDisp = Number.isFinite(safeOverrides.dispersion)
    ? safeOverrides.dispersion
    : preset.dispersion;

  const targetTrans = Number.isFinite(safeOverrides.transparency)
    ? safeOverrides.transparency
    : preset.transparency;

  const targetEdgeBoost = Number.isFinite(safeOverrides.edgeBoost)
    ? safeOverrides.edgeBoost
    : preset.edgeBoost;

  const targetFresnelPow = Number.isFinite(safeOverrides.fresnelPower)
    ? safeOverrides.fresnelPower
    : preset.fresnelPower;

  const targetCausticAmt = Number.isFinite(safeOverrides.causticStrength)
    ? safeOverrides.causticStrength
    : preset.causticStrength;

  if (uniforms.uOptIor) uniforms.uOptIor.value = targetIor;
  if (uniforms.uOptRefr) uniforms.uOptRefr.value = targetRefr;
  if (uniforms.uOptDisp) uniforms.uOptDisp.value = targetDisp;
  if (uniforms.uOptTrans) uniforms.uOptTrans.value = targetTrans;
  if (uniforms.uOptEdgeBoost) uniforms.uOptEdgeBoost.value = targetEdgeBoost;
  if (uniforms.uOptFresnelPow) uniforms.uOptFresnelPow.value = targetFresnelPow;
  if (uniforms.uOptCausticAmt) uniforms.uOptCausticAmt.value = targetCausticAmt;

  assignColorUniform(
    uniforms.uOptFilter,
    safeOverrides.filterColor !== undefined ? safeOverrides.filterColor : preset.filterColor
  );
  assignColorUniform(
    uniforms.uOptCaustic,
    safeOverrides.causticColor !== undefined ? safeOverrides.causticColor : preset.causticColor
  );
  assignColorUniform(
    uniforms.uOptEnvHi,
    safeOverrides.envHighlight !== undefined ? safeOverrides.envHighlight : preset.envHighlight
  );

  if (uniforms.uPaletteTint) {
    if (safeOverrides.paletteTint === null) {
      if (typeof uniforms.uPaletteTint.value?.setRGB === 'function') {
        uniforms.uPaletteTint.value.setRGB(1, 1, 1);
      } else if (THREE && THREE.Color) {
        uniforms.uPaletteTint.value = new THREE.Color(1, 1, 1);
      }
    } else if (safeOverrides.paletteTint !== undefined) {
      assignColorUniform(uniforms.uPaletteTint, safeOverrides.paletteTint);
    } else if (!uniforms.uPaletteTint.value && THREE && THREE.Color) {
      uniforms.uPaletteTint.value = new THREE.Color(1, 1, 1);
    }
  }

  return uniforms;
}