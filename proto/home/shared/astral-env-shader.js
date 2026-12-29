/**
 * Shared Astral Dual-Realm GLSL Environment & 10-Palette Bus (Zero External Dependencies)
 * Unified visual universe for 「星穹·表里」.
 */

function createSeededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return function () {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const FALLBACK_OBSIDIAN_PALETTE = {
  id: 'obsidian',
  label: '曜石钛铁',
  paperTint:    [0.955, 0.962, 0.976],
  ambientMist:  [0.745, 0.772, 0.818],
  tlOuter:      [0.220, 0.255, 0.315],
  tlInner:      [0.068, 0.082, 0.110],
  paleFog:      [0.720, 0.752, 0.805],
  smokyFog:     [0.195, 0.228, 0.280],
  cosmosA:      [0.024, 0.028, 0.036],
  cosmosB:      [0.082, 0.095, 0.122],
  cosmosGlow:   [0.620, 0.310, 0.140],
  innerSkyA:    [0.072, 0.084, 0.108],
  innerSkyB:    [0.016, 0.020, 0.028],
  innerNebA:    [0.165, 0.195, 0.250],
  innerNebB:    [0.460, 0.235, 0.115],
  domeHalo:     [0.880, 0.520, 0.280],
  mistRefl:     [0.935, 0.950, 0.972],
  ringBase0:    [0.890, 0.435, 0.165],
  ringCore0:    [1.000, 0.910, 0.840],
  ringBase1:    [0.720, 0.775, 0.855],
  ringCore1:    [0.955, 0.972, 0.995],
  crystFilter:  [0.720, 0.765, 0.835],
  crystCaustic: [0.920, 0.505, 0.215],
  crystEnvHi:   [0.800, 0.840, 0.900],
  cssAccent:    '#d66220',
};

function resolvePalette(paletteId) {
  let bank = null;
  try {
    if (typeof S8_PALETTES !== 'undefined' && S8_PALETTES) bank = S8_PALETTES;
  } catch (_) {}
  if (!bank && typeof globalThis !== 'undefined' && globalThis.S8_PALETTES) {
    bank = globalThis.S8_PALETTES;
  }
  if (!bank && typeof window !== 'undefined' && window.S8_PALETTES) {
    bank = window.S8_PALETTES;
  }
  if (bank && bank[paletteId]) return bank[paletteId];
  if (bank && bank.obsidian) return bank.obsidian;
  return FALLBACK_OBSIDIAN_PALETTE;
}

export function buildCleanPaperTexture(THREE, options = {}) {
  const size = options.size || 2048;
  const watermarkChars = options.watermarkChars || ['星', '穹'];
  const watermarkSub = options.watermarkSub || 'ASTRAL';
  const zhFont = options.zhFont || '"Zhuque Fangsong", "FangSong", "STFangsong", "Songti SC", serif';
  const enFont = options.enFont || '"Cinzel", "Cormorant SC", Georgia, serif';

  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rand = createSeededRandom(202605);

  const bg = ctx.createRadialGradient(size * 0.52, size * 0.46, 120, size * 0.5, size * 0.5, size * 0.78);
  bg.addColorStop(0, '#f8f6fd');
  bg.addColorStop(0.60, '#f1edf9');
  bg.addColorStop(1, '#e8e2f3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.lineWidth = 1;
  for (let i = 0; i < 1800; i++) {
    const x = rand() * size, y = rand() * size;
    const len = 12 + rand() * 48, ang = rand() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(132, 118, 166, 0.036)' : 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  ctx.save();
  const gridGrad = ctx.createRadialGradient(size * 0.76, size * 0.26, 30, size * 0.76, size * 0.26, size * 0.26);
  gridGrad.addColorStop(0, 'rgba(116, 98, 162, 0.16)');
  gridGrad.addColorStop(1, 'rgba(116, 98, 162, 0.0)');
  ctx.strokeStyle = gridGrad;
  ctx.lineWidth = 1.0;
  for (let x = size * 0.50; x <= size * 0.98; x += 34) {
    ctx.beginPath(); ctx.moveTo(x, size * 0.04); ctx.lineTo(x, size * 0.52); ctx.stroke();
  }
  for (let y = size * 0.04; y <= size * 0.52; y += 34) {
    ctx.beginPath(); ctx.moveTo(size * 0.50, y); ctx.lineTo(size * 0.98, y); ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(112, 94, 152, 0.040)';
  ctx.font = '400 280px ' + zhFont;
  if (watermarkChars[0]) ctx.fillText(watermarkChars[0], size * 0.42, size * 0.26);
  if (watermarkChars[1]) ctx.fillText(watermarkChars[1], size * 0.76, size * 0.35);
  ctx.font = '400 118px ' + enFont;
  ctx.fillStyle = 'rgba(112, 94, 152, 0.028)';
  ctx.fillText(watermarkSub, size * 0.66, size * 0.72);
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = options.anisotropy || 4;
  tex.needsUpdate = true;
  return tex;
}

const COLOR_UNIFORM_KEYS = [
  ['paperTint',   'uPaperTint',   'cPaperTint'],
  ['ambientMist', 'uAmbientMist', 'cAmbientMist'],
  ['tlOuter',     'uTlOuter',     'cTlOuter'],
  ['tlInner',     'uTlInner',     'cTlInner'],
  ['paleFog',     'uPaleFog',     'cPaleFog'],
  ['smokyFog',    'uSmokyFog',    'cSmokyFog'],
  ['cosmosA',     'uCosmosA',     'cCosmosA'],
  ['cosmosB',     'uCosmosB',     'cCosmosB'],
  ['cosmosGlow',  'uCosmosGlow',  'cCosmosGlow'],
  ['innerSkyA',   'uInnerSkyA',   'cInnerSkyA'],
  ['innerSkyB',   'uInnerSkyB',   'cInnerSkyB'],
  ['innerNebA',   'uInnerNebA',   'cInnerNebA'],
  ['innerNebB',   'uInnerNebB',   'cInnerNebB'],
  ['domeHalo',    'uDomeHalo',    'cDomeHalo'],
  ['mistRefl',    'uMistRefl',    'cMistRefl'],
];

export function createAstralEnvPass(THREE, options = {}) {
  const width = Math.max(1, options.width || 1280);
  const height = Math.max(1, options.height || 720);
  const dpr = options.dpr || 1;
  const initPal = resolvePalette(options.paletteId || 'obsidian');

  const paperTex = buildCleanPaperTexture(THREE, {
    watermarkChars: options.watermarkChars || ['星', '穹'],
    watermarkSub: options.watermarkSub || 'ASTRAL',
  });

  let targetPalette = initPal;
  let realmTarget = 0.0;
  let realmCur = 0.0;
  let realmOverride = null;
  let eclipseTarget = 0.0;
  let eclipseCur = 0.0;

  const palState = { tTmp: new THREE.Color() };
  const uniforms = {
    uPaperTex:     { value: paperTex },
    uTime:         { value: 0.0 },
    uAspect:       { value: width / height },
    uParallax:     { value: new THREE.Vector2(0, 0) },
    uMode:         { value: 0.0 },
    uEclipse:      { value: 0.0 },
    uShowContext:  { value: 1.0 },
    uWashBoost:       { value: 1.00 },
    uRiftWidth:       { value: 1.00 },
    uMistSoft:        { value: 1.00 },
    uMistSeaBoost:    { value: 1.00 },
    uMistHeightScale: { value: options.mistHeightScale ?? 1.0 },
    uMistMaxAlpha:    { value: options.mistMaxAlpha ?? 0.98 },
    uMistCenterCarve:    { value: options.mistCenterCarve ?? 0.0 },
    uInnerDomeBoost:     { value: options.innerDomeBoost ?? 1.0 },
    uDomeRingAlpha:      { value: options.domeRingAlpha ?? 1.0 },
    uTlCloudYOffset:     { value: options.tlCloudYOffset ?? 0.0 },
    uTlCloudRadiusScale: { value: options.tlCloudRadiusScale ?? 1.0 },
    uHudPaperClean:      { value: options.hudPaperClean ?? 0.0 },
  };
  for (const [palKey, uniKey, stateKey] of COLOR_UNIFORM_KEYS) {
    const rgb = initPal[palKey] || FALLBACK_OBSIDIAN_PALETTE[palKey];
    const col = new THREE.Color(rgb[0], rgb[1], rgb[2]);
    palState[stateKey] = col;
    uniforms[uniKey] = { value: col };
  }

  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const envMat = new THREE.ShaderMaterial({
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    uniforms,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uPaperTex;
      uniform float uTime;
      uniform float uAspect;
      uniform vec2 uParallax;
      uniform float uMode;
      uniform float uEclipse;
      uniform float uShowContext;
      uniform float uWashBoost;
      uniform float uRiftWidth;
      uniform float uMistSoft;
      uniform float uMistSeaBoost;
      uniform float uMistHeightScale;
      uniform float uMistMaxAlpha;
      uniform float uMistCenterCarve;
      uniform float uInnerDomeBoost;
      uniform float uDomeRingAlpha;
      uniform float uTlCloudYOffset;
      uniform float uTlCloudRadiusScale;
      uniform float uHudPaperClean;
      uniform vec3 uPaperTint;
      uniform vec3 uAmbientMist;
      uniform vec3 uTlOuter;
      uniform vec3 uTlInner;
      uniform vec3 uPaleFog;
      uniform vec3 uSmokyFog;
      uniform vec3 uCosmosA;
      uniform vec3 uCosmosB;
      uniform vec3 uCosmosGlow;
      uniform vec3 uInnerSkyA;
      uniform vec3 uInnerSkyB;
      uniform vec3 uInnerNebA;
      uniform vec3 uInnerNebB;
      uniform vec3 uDomeHalo;
      uniform vec3 uMistRefl;
      varying vec2 vUv;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 6; i++) {
          v += a * noise(p);
          p = r * p * 2.02;
          a *= 0.5;
        }
        return v;
      }
      vec3 planckStarColor(float h, vec3 themeTint) {
        vec3 col = h < 0.30
          ? vec3(0.80, 0.89, 1.00)
          : (h < 0.74 ? vec3(1.00, 0.99, 0.97) : vec3(1.00, 0.87, 0.68));
        return mix(col, mix(vec3(1.0), themeTint, 0.55), 0.16);
      }
      vec3 sampleAstralStars(vec2 p, vec2 par, float t, vec3 themeTint, float density) {
        vec2 g3 = (p + par * 0.25) * (64.0 * density);
        vec2 id3 = floor(g3);
        vec2 f3  = fract(g3) - 0.5;
        float r3 = hash(id3);
        vec2 j3  = vec2(hash(id3 + 13.7) - 0.5, hash(id3 + 37.9) - 0.5) * 0.64;
        vec2 d3  = f3 - j3;
        float dust3 = exp(-dot(d3, d3) * 240.0) * smoothstep(0.66, 0.96, r3);
        float tw3   = 0.62 + 0.38 * sin(t * 1.8 + r3 * 62.0);
        vec3 col = mix(vec3(0.92, 0.90, 1.00), themeTint, 0.18) * dust3 * tw3 * 0.58;

        vec2 g2 = (p + par * 0.44) * (29.0 * density) + vec2(11.4, 7.2);
        vec2 id2 = floor(g2);
        vec2 f2  = fract(g2) - 0.5;
        float r2 = hash(id2);
        vec2 j2  = vec2(hash(id2 + 19.3) - 0.5, hash(id2 + 53.1) - 0.5) * 0.62;
        vec2 d2  = f2 - j2;
        float dd2 = dot(d2, d2);
        float star2 = (exp(-dd2 * 190.0) + exp(-dd2 * 28.0) * 0.22) * step(0.84, r2);
        float tw2   = 0.66 + 0.34 * sin(t * 1.45 + r2 * 48.0);
        col += planckStarColor(fract(r2 * 17.3), themeTint) * star2 * tw2 * 0.86;

        vec2 g1 = (p + par * 0.62) * (14.5 * density) + vec2(23.7, 5.9);
        vec2 id1 = floor(g1);
        vec2 f1  = fract(g1) - 0.5;
        float r1 = hash(id1);
        vec2 j1  = vec2(hash(id1 + 29.1) - 0.5, hash(id1 + 71.7) - 0.5) * 0.58;
        vec2 d1  = f1 - j1;
        float dd1 = dot(d1, d1);
        float cross1 = exp(-abs(d1.x) * 28.0) * exp(-abs(d1.y) * 155.0)
                     + exp(-abs(d1.y) * 28.0) * exp(-abs(d1.x) * 155.0);
        float star1 = (exp(-dd1 * 320.0) + exp(-dd1 * 36.0) * 0.28 + cross1 * 0.46) * step(0.932, r1);
        float tw1   = 0.68 + 0.32 * sin(t * 1.15 + r1 * 39.0);
        col += planckStarColor(fract(r1 * 31.7), themeTint) * star1 * tw1 * 1.05;

        return col;
      }

      void main() {
        vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0) + uParallax;
        float rCenter = length(p);

        if (uShowContext < 0.5) {
          vec3 neutral = mix(vec3(0.11, 0.095, 0.15), vec3(0.045, 0.038, 0.068), smoothstep(0.1, 1.0, rCenter));
          gl_FragColor = vec4(neutral, 1.0);
          return;
        }

        // ---------- 表世界：宣纸 + 飘散雾气云团 + -20° 深空星云雾谷 ----------
        vec2 paperUv = clamp(vec2(0.5) + p * 0.54, 0.002, 0.998);
        vec3 paper = texture2D(uPaperTex, paperUv).rgb * uPaperTint;
        paper += (noise((vUv + uParallax) * 980.0) - 0.5) * 0.014;
        vec3 purePaper = paper;

        vec2 driftA = vec2(uTime * 0.012, -uTime * 0.006);
        vec2 driftB = vec2(-uTime * 0.009, uTime * 0.007);
        float mistField1 = fbm(p * 2.4 + driftA);
        float mistField2 = fbm(p * 4.2 + driftB + mistField1 * 0.85);
        float softCloud = smoothstep(0.26, 0.82, mistField1 * 0.6 + mistField2 * 0.4);

        float topMist = smoothstep(0.76, 0.06, length((p - vec2(-0.10, 0.40)) * vec2(0.82, 1.25)));
        float rightMist = smoothstep(0.72, 0.06, length((p - vec2(0.58, 0.24)) * vec2(0.95, 1.20)));
        float botRightMist = smoothstep(0.68, 0.08, length((p - vec2(0.42, -0.40)) * vec2(0.88, 1.28)));
        float botLeftMist = smoothstep(0.62, 0.08, length((p - vec2(-0.58, -0.36)) * vec2(0.95, 1.25)));
        float ambientMist = (topMist * 0.54 + rightMist * 0.42 + botRightMist * 0.36 + botLeftMist * 0.32) * softCloud * uWashBoost;
        paper = mix(paper, uAmbientMist, clamp(ambientMist * 0.56, 0.0, 0.56));

        vec2 tlCenter = vec2(-0.54 * max(1.12, uAspect * 0.70), 0.35 + uTlCloudYOffset);
        float tlCloudN = fbm(p * 3.0 + vec2(2.4, -1.1) + driftA * 0.7);
        float tlDist = (length((p - tlCenter) * vec2(0.88, 1.32)) + (tlCloudN - 0.5) * 0.32) / max(0.35, uTlCloudRadiusScale);
        float tlMask = (1.0 - smoothstep(0.10, 0.58, tlDist)) * clamp(uWashBoost, 0.0, 1.35);
        vec3 tlCol = mix(uTlOuter, uTlInner, smoothstep(0.50, 0.08, tlDist));
        tlCol += sampleAstralStars(p, uParallax * 0.45, uTime, uCosmosGlow, 1.05) * 0.82;
        paper = mix(paper, tlCol, clamp(tlMask * 0.88, 0.0, 0.92));

        float ang = radians(-20.0);
        mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
        vec2 rp = rot * (p - vec2(0.0, -0.04));

        vec2 flow1 = vec2(uTime * 0.018, -uTime * 0.008);
        vec2 flow2 = vec2(-uTime * 0.011, uTime * 0.010);
        vec2 q = vec2(
          fbm(rp * vec2(2.8, 3.6) + flow1),
          fbm(rp * vec2(2.8, 3.6) + vec2(4.7, 1.9) + flow2)
        );
        float billow = fbm(rp * vec2(3.6, 4.8) + q * 1.45);
        float wisp   = fbm(rp * vec2(6.5, 8.2) - q * 1.10 + flow1 * 1.3);

        vec2 ell = vec2(rp.x * 0.76, rp.y * (2.45 / max(0.55, uRiftWidth)));
        float dBase = length(ell);
        float dMist = dBase + (billow - 0.50) * 0.38 * uMistSoft + (wisp - 0.50) * 0.16 * uMistSoft;

        float outerHaze  = 1.0 - smoothstep(0.42, 0.84 + 0.10 * uMistSoft, dMist);
        float midSmoke   = 1.0 - smoothstep(0.38, 0.64 + 0.06 * uMistSoft, dMist);
        float innerCore  = 1.0 - smoothstep(0.34, 0.50 + 0.04 * uMistSoft, dMist);

        float neb1 = fbm(rp * 4.8 - vec2(uTime * 0.014, -uTime * 0.008));
        float neb2 = fbm(rp * 9.2 + vec2(2.1, uTime * 0.010));
        vec3 cosmos = mix(uCosmosA, uCosmosB, smoothstep(0.24, 0.82, neb1));
        cosmos += uCosmosGlow * smoothstep(0.56, 0.90, neb2) * 0.42;
        cosmos += (uCosmosB * 1.55) * exp(-length(rp * vec2(1.8, 3.2)) * 1.7) * 0.45;
        cosmos += sampleAstralStars(p, uParallax * 0.60, uTime, uCosmosGlow, 1.15) * 1.12;

        vec3 surfCol = mix(paper, uPaleFog, clamp(outerHaze * (0.45 + 0.40 * wisp) * uWashBoost, 0.0, 0.78));
        surfCol = mix(surfCol, uSmokyFog, clamp(midSmoke * (0.58 + 0.35 * billow), 0.0, 0.88));
        surfCol = mix(surfCol, cosmos, innerCore);
        // 宣纸左侧留白：保持深色文字清晰度同时保留珠光瓷釉层次，杜绝纯白过曝
        float hudPaperFade = smoothstep(0.28, 0.10, vUv.x) * clamp(uHudPaperClean, 0.0, 1.0);
        surfCol = mix(surfCol, purePaper * 0.92, hudPaperFade * 0.56);

        // ---------- 里世界：深邃星穹 + 底部 25% 同源白雾海 ----------
        vec2 ip = p - vec2(0.0, 0.02);
        float rInner = length(ip);
        float iNeb1 = fbm(ip * 2.6 + vec2(uTime * 0.008, -uTime * 0.005));
        float iNeb2 = fbm(ip * 5.0 - vec2(uTime * 0.006, uTime * 0.007) + iNeb1 * 0.75);

        vec3 innerSky = mix(uInnerSkyA, uInnerSkyB, smoothstep(0.0, 0.88, rInner));
        innerSky += uInnerNebA * smoothstep(0.32, 0.84, iNeb1) * (0.28 + 0.30 * smoothstep(0.85, 0.15, rInner)) * uInnerDomeBoost;
        innerSky += uInnerNebB * smoothstep(0.56, 0.90, iNeb2) * 0.20 * uInnerDomeBoost;

        float outerDomeHalo = exp(-pow((rInner - 0.56) * 5.8, 2.0)) * 0.15 * uInnerDomeBoost * uDomeRingAlpha;
        float outerDomeRim  = exp(-pow((rInner - 0.565) * 55.0, 2.0)) * 0.09 * uInnerDomeBoost * uDomeRingAlpha;
        innerSky += uDomeHalo * outerDomeHalo + mix(uDomeHalo, vec3(1.0), 0.55) * outerDomeRim;
        innerSky += uInnerNebA * exp(-pow(rInner * 2.55, 2.0)) * 0.14 * uInnerDomeBoost;
        innerSky += sampleAstralStars(p, uParallax * 0.48, uTime, uDomeHalo, 1.02) * 1.06;

        // A1 可调远景薄纱雾海（默认 1.0/0.98/0.0 对星穹首页 100% 原封不动；天工下压至底部 12% 并挖暗表盘投影区）
        float sideRise = pow(abs(vUv.x - 0.5) * 2.0, 1.7) * 0.095 * uMistHeightScale;
        float dBottomMist = vUv.y - (0.20 * uMistHeightScale + sideRise) + (billow - 0.50) * 0.22 * uMistSoft * uMistHeightScale + (wisp - 0.50) * 0.10 * uMistSoft * uMistHeightScale;
        float centerCarve = 1.0 - clamp(uMistCenterCarve, 0.0, 0.85) * exp(-pow((vUv.x - 0.52) * 3.2, 2.0));
        float seaMul = clamp(uMistSeaBoost, 0.0, 1.4) * centerCarve;
        float bOuterHaze = (1.0 - smoothstep(-0.02, (0.20 + 0.05 * uMistSoft) * uMistHeightScale, dBottomMist)) * seaMul;
        float bMidCloud  = (1.0 - smoothstep(-0.06, (0.11 + 0.03 * uMistSoft) * uMistHeightScale, dBottomMist)) * seaMul;
        float bCoreWhite = (1.0 - smoothstep(-0.10, 0.04 * uMistHeightScale, dBottomMist)) * seaMul;

        vec3 pureSeaPaper = mix(paper, vec3(0.985, 0.980, 0.998), 0.78);
        vec3 innerCol = mix(innerSky, uSmokyFog, clamp(bOuterHaze * (0.48 + 0.36 * billow) * uMistMaxAlpha, 0.0, 0.72 * uMistMaxAlpha));
        innerCol = mix(innerCol, uPaleFog * 1.12, clamp(bMidCloud * (0.62 + 0.34 * wisp) * uMistMaxAlpha, 0.0, 0.86 * uMistMaxAlpha));
        innerCol = mix(innerCol, pureSeaPaper, clamp(bCoreWhite * uMistMaxAlpha, 0.0, uMistMaxAlpha));
        float sancRefl = exp(-pow((vUv.x - 0.5) * 4.4, 2.0)) * bMidCloud * (1.0 - smoothstep(0.04, 0.28 * uMistHeightScale, vUv.y));
        innerCol = mix(innerCol, uMistRefl, sancRefl * 0.22 * uMistMaxAlpha);

        vec3 baseCol = mix(surfCol, innerCol, smoothstep(0.0, 1.0, uMode));
        vec3 voidCol = vec3(0.0008, 0.0008, 0.0020);
        gl_FragColor = vec4(mix(baseCol, voidCol, clamp(uEclipse, 0.0, 1.0)), 1.0);
      }
    `,
  });

  const envScene = new THREE.Scene();
  const envCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const envMesh = new THREE.Mesh(quadGeo, envMat);
  envMesh.frustumCulled = false;
  envScene.add(envMesh);

  let rtBg = new THREE.WebGLRenderTarget(
    Math.max(1, Math.round(width * dpr * 0.60)),
    Math.max(1, Math.round(height * dpr * 0.60)),
    {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    }
  );

  const blitUniforms = {
    tBg: { value: rtBg.texture },
    uToLinear: { value: 0.0 },
  };
  const blitMat = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: blitUniforms,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tBg;
      uniform float uToLinear;
      varying vec2 vUv;
      void main() {
        vec3 c = texture2D(tBg, vUv).rgb;
        if (uToLinear > 0.5) {
          float hi = smoothstep(0.55, 0.95, max(c.r, max(c.g, c.b)));
          c = pow(max(c, vec3(0.0)), vec3(2.2)) * mix(1.0, 1.04, hi);
        }
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });
  const blitScene = new THREE.Scene();
  const blitMesh = new THREE.Mesh(quadGeo, blitMat);
  blitMesh.frustumCulled = false;
  blitScene.add(blitMesh);

  function setPalette(paletteId, instant = false) {
    targetPalette = resolvePalette(paletteId);
    if (instant) {
      for (const [palKey, , stateKey] of COLOR_UNIFORM_KEYS) {
        const rgb = targetPalette[palKey] || FALLBACK_OBSIDIAN_PALETTE[palKey];
        palState[stateKey].setRGB(rgb[0], rgb[1], rgb[2]);
      }
    }
    return targetPalette;
  }

  function setRealm(realm, instant = false) {
    realmOverride = null;
    realmTarget = realm === 'inner' ? 1.0 : 0.0;
    if (instant) {
      realmCur = realmTarget;
      uniforms.uMode.value = realmCur;
    }
  }

  function setRealmBlend(val) {
    realmOverride = Math.max(0, Math.min(1, Number(val) || 0));
    realmCur = realmOverride;
    uniforms.uMode.value = realmCur;
  }

  function setEclipse(val, instant = false) {
    eclipseTarget = Math.max(0, Math.min(1, Number(val) || 0));
    if (instant) {
      eclipseCur = eclipseTarget;
      uniforms.uEclipse.value = eclipseCur;
    }
  }

  function setParallax(px, py) {
    uniforms.uParallax.value.set(px || 0, py || 0);
  }

  function update(dt, elapsed) {
    uniforms.uTime.value = elapsed || 0;
    const step = Math.min(1, (dt || 0.016) * 4.5);
    for (const [palKey, , stateKey] of COLOR_UNIFORM_KEYS) {
      const rgb = targetPalette[palKey] || FALLBACK_OBSIDIAN_PALETTE[palKey];
      palState.tTmp.setRGB(rgb[0], rgb[1], rgb[2]);
      palState[stateKey].lerp(palState.tTmp, step);
    }
    if (realmOverride === null) {
      realmCur += (realmTarget - realmCur) * Math.min(1, (dt || 0.016) * 5.0);
      uniforms.uMode.value = realmCur;
    }
    eclipseCur += (eclipseTarget - eclipseCur) * Math.min(1, (dt || 0.016) * 6.0);
    uniforms.uEclipse.value = eclipseCur;
  }

  function resize(w, h, nextDpr = 1) {
    const sw = Math.max(1, w || 1);
    const sh = Math.max(1, h || 1);
    uniforms.uAspect.value = sw / sh;
    rtBg.setSize(
      Math.max(1, Math.round(sw * nextDpr * 0.60)),
      Math.max(1, Math.round(sh * nextDpr * 0.60))
    );
  }

  function renderBackground(renderer, targetRT = null) {
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(rtBg);
    renderer.clear();
    renderer.render(envScene, envCam);

    blitUniforms.uToLinear.value = targetRT ? 1.0 : 0.0;
    renderer.setRenderTarget(targetRT || null);
    renderer.clear(true, true, true);
    renderer.render(blitScene, envCam);
    renderer.clearDepth();
    renderer.autoClear = prevAutoClear;
  }

  function getPalette() {
    return targetPalette;
  }

  function getState() {
    return {
      uMode: uniforms.uMode.value,
      uEclipse: uniforms.uEclipse.value,
      uDomeRingAlpha: uniforms.uDomeRingAlpha.value,
      paperTint: uniforms.uPaperTint.value.toArray(),
      tlOuter: uniforms.uTlOuter.value.toArray(),
      cosmosGlow: uniforms.uCosmosGlow.value.toArray(),
    };
  }

  function dispose() {
    quadGeo.dispose();
    envMat.dispose();
    blitMat.dispose();
    paperTex.dispose();
    rtBg.dispose();
  }

  return {
    setPalette,
    setRealm,
    setRealmBlend,
    setEclipse,
    setParallax,
    update,
    resize,
    renderBackground,
    getBgTexture: () => rtBg.texture,
    getPalette,
    getState,
    dispose,
  };
}
