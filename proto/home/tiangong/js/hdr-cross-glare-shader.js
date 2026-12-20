/**
 * hdr-cross-glare-shader.js
 * 零外部依赖的纯原生 ES Module Three.js (r170+) 电影级后处理模块
 * 实现：HDR 阈值化双轴 (+) 正交光学衍射星芒 + 双层柔和白晕 (#D8ECFF 冷冰蓝过渡) + 1.5px 高亮边缘 RGB 微色散 + ACES Filmic 色调映射
 */

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// Pass 1: 13-tap Karis 均值降采样 + 平滑软膝部 HDR 亮部提取（抑制暗部噪点与单像素高光闪烁）
const BRIGHT_EXTRACT_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;
uniform float uMaxFirefly;

varying vec2 vUv;

float glareLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float karisWeight(vec3 c) {
  return 1.0 / (1.0 + glareLuma(c));
}

vec3 safeSample(vec2 uv) {
  vec3 c = texture2D(tDiffuse, uv).rgb;
  return clamp(max(c, vec3(0.0)), vec3(0.0), vec3(uMaxFirefly));
}

void main() {
  vec2 d = uTexelSize;

  vec3 a = safeSample(vUv + vec2(-2.0 * d.x,  2.0 * d.y));
  vec3 b = safeSample(vUv + vec2( 0.0,        2.0 * d.y));
  vec3 c = safeSample(vUv + vec2( 2.0 * d.x,  2.0 * d.y));

  vec3 d0 = safeSample(vUv + vec2(-2.0 * d.x, 0.0));
  vec3 e  = safeSample(vUv);
  vec3 f  = safeSample(vUv + vec2( 2.0 * d.x, 0.0));

  vec3 g = safeSample(vUv + vec2(-2.0 * d.x, -2.0 * d.y));
  vec3 h = safeSample(vUv + vec2( 0.0,       -2.0 * d.y));
  vec3 i = safeSample(vUv + vec2( 2.0 * d.x, -2.0 * d.y));

  vec3 j = safeSample(vUv + vec2(-d.x,  d.y));
  vec3 k = safeSample(vUv + vec2( d.x,  d.y));
  vec3 l = safeSample(vUv + vec2(-d.x, -d.y));
  vec3 m = safeSample(vUv + vec2( d.x, -d.y));

  vec3 g0 = (j + k + l + m) * 0.25;
  vec3 g1 = (a + b + d0 + e) * 0.25;
  vec3 g2 = (b + c + e + f) * 0.25;
  vec3 g3 = (d0 + e + g + h) * 0.25;
  vec3 g4 = (e + f + h + i) * 0.25;

  float w0 = karisWeight(g0) * 0.5;
  float w1 = karisWeight(g1) * 0.125;
  float w2 = karisWeight(g2) * 0.125;
  float w3 = karisWeight(g3) * 0.125;
  float w4 = karisWeight(g4) * 0.125;

  vec3 color = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / max(w0 + w1 + w2 + w3 + w4, 1e-5);

  float br = max(color.r, max(color.g, color.b));
  float knee = max(uKnee, 1e-4);
  float soft = clamp(br - uThreshold + knee, 0.0, 2.0 * knee);
  soft = (soft * soft) / (4.0 * knee + 1e-5);
  float contrib = max(soft, br - uThreshold) / max(br, 1e-5);

  // 抑制极低亮部残余噪点，并将极亮峰向钻石白去饱和，杜绝彩虹霓虹条带
  float noiseGate = smoothstep(0.0005, 0.012, contrib * br);
  vec3 extracted = color * contrib * noiseGate;
  float luma = glareLuma(extracted);
  extracted = mix(vec3(luma), extracted, 0.20);
  gl_FragColor = vec4(extracted, 1.0);
}
`;

// Pass 2 & Pass 3: 单向 7-tap Kawase Star Streak（初始 + 2 轮乒乓 = 3 轮精确基数 7 指数卷积，单侧覆盖 343 texels，零阶梯断层）
const STREAK_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uDirection;
uniform float uStride;
uniform float uStartOffset;
uniform float uAttenuation;
uniform float uGain;

varying vec2 vUv;

void main() {
  vec3 acc = vec3(0.0);

  for (int i = 0; i < 7; i++) {
    float idx = float(i) + uStartOffset;
    float dist = idx * uStride;
    float weight = pow(uAttenuation, dist);
    vec2 sampleUv = vUv + uDirection * dist;

    // 越界淡出防止边缘拉伸伪影
    float inside = step(0.0, sampleUv.x) * step(sampleUv.x, 1.0) *
                   step(0.0, sampleUv.y) * step(sampleUv.y, 1.0);
    acc += texture2D(tInput, clamp(sampleUv, vec2(0.0), vec2(1.0))).rgb * weight * inside;
  }

  gl_FragColor = vec4(acc * uGain, 1.0);
}
`;

// Pass 4: 轻量 9-tap 双线性优化可分离高斯模糊（用于双层柔和径向白晕）
const GAUSSIAN_BLUR_FRAG = /* glsl */ `
uniform sampler2D tInput;
uniform vec2 uDirection;
uniform vec3 uTint;
uniform float uGain;

varying vec2 vUv;

void main() {
  vec3 sum = texture2D(tInput, vUv).rgb * 0.2270270270;

  vec2 off1 = uDirection * 1.3846153846;
  vec2 off2 = uDirection * 3.2307692308;

  sum += texture2D(tInput, vUv + off1).rgb * 0.3162162162;
  sum += texture2D(tInput, vUv - off1).rgb * 0.3162162162;
  sum += texture2D(tInput, vUv + off2).rgb * 0.0702702703;
  sum += texture2D(tInput, vUv - off2).rgb * 0.0702702703;

  gl_FragColor = vec4(sum * uTint * uGain, 1.0);
}
`;

// 零开销直通 / 色调映射着色器（strength <= 0 时跳过全部星芒与白晕 Pass）
const PASSTHROUGH_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform float uExposure;
uniform float uToneMapping;
uniform float uOutputSRGB;

varying vec2 vUv;

vec3 acesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec4 base = texture2D(tScene, vUv);
  vec3 col = max(base.rgb, vec3(0.0));

  if (uToneMapping > 0.5) {
    col = acesFilmic(col * uExposure);
  }
  if (uOutputSRGB > 0.5) {
    col = linearToSRGB(col);
  }

  gl_FragColor = vec4(col, base.a);
}
`;

// 最终合成着色器：原图 + 正交十字长星芒 + 双层径向白晕 + 1.5px 高亮边缘 RGB 微色散 + ACES Filmic
const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBright;
uniform sampler2D tStreakH;
uniform sampler2D tStreakV;
uniform sampler2D tBloom;

uniform vec2 uInvResolution;
uniform float uStrength;
uniform float uStreakIntensity;
uniform float uHorizontalWeight;
uniform float uVerticalWeight;
uniform float uBloomIntensity;
uniform vec3 uStreakTint;
uniform vec3 uBloomCoreTint;
uniform float uChromaticOffset;
uniform float uChromaticStrength;
uniform float uExposure;
uniform float uToneMapping;
uniform float uOutputSRGB;

varying vec2 vUv;

float glareLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec3 acesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) * 1.055 - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

void main() {
  vec4 sceneSample = texture2D(tScene, vUv);
  vec3 baseColor = max(sceneSample.rgb, vec3(0.0));

  // 计算径向色散方向与 1.5px 偏移量
  vec2 centered = vUv - 0.5;
  float radialLen = length(centered);
  vec2 radialDir = radialLen > 1e-4 ? (centered / radialLen) : vec2(1.0, 0.0);
  vec2 caOffset = radialDir * (uChromaticOffset * uInvResolution);

  // 高亮边缘梯度检测，使 1.5px RGB 微色散精准聚焦于高光边缘与星芒锐边
  vec2 bStep = uInvResolution * 2.0;
  float bC = glareLuma(texture2D(tBright, vUv).rgb);
  float bL = glareLuma(texture2D(tBright, vUv - vec2(bStep.x, 0.0)).rgb);
  float bR = glareLuma(texture2D(tBright, vUv + vec2(bStep.x, 0.0)).rgb);
  float bU = glareLuma(texture2D(tBright, vUv + vec2(0.0, bStep.y)).rgb);
  float bD = glareLuma(texture2D(tBright, vUv - vec2(0.0, bStep.y)).rgb);
  float grad = length(vec2(bR - bL, bU - bD));
  float highlightEdgeMask = clamp(smoothstep(0.02, 0.45, grad + bC * 0.35), 0.0, 1.0);
  float caMix = highlightEdgeMask * uChromaticStrength * min(uStrength, 1.25);

  // 场景高亮边缘 1.5px 极细 RGB 微色散
  if (caMix > 0.001) {
    float rCh = max(texture2D(tScene, clamp(vUv + caOffset, vec2(0.0), vec2(1.0))).r, 0.0);
    float bCh = max(texture2D(tScene, clamp(vUv - caOffset, vec2(0.0), vec2(1.0))).b, 0.0);
    vec3 dispersedScene = vec3(rCh, baseColor.g, bCh);
    baseColor = mix(baseColor, dispersedScene, caMix * 0.85);
  }

  // 采样正交双轴十字星芒（克制微色散，保持钻石白锐利光束）
  vec2 streakCa = caOffset * (0.30 * uChromaticStrength);
  vec3 streakH = vec3(
    texture2D(tStreakH, clamp(vUv + vec2(streakCa.x, 0.0), vec2(0.0), vec2(1.0))).r,
    texture2D(tStreakH, vUv).g,
    texture2D(tStreakH, clamp(vUv - vec2(streakCa.x, 0.0), vec2(0.0), vec2(1.0))).b
  );
  vec3 streakV = vec3(
    texture2D(tStreakV, clamp(vUv + vec2(0.0, streakCa.y), vec2(0.0), vec2(1.0))).r,
    texture2D(tStreakV, vUv).g,
    texture2D(tStreakV, clamp(vUv - vec2(0.0, streakCa.y), vec2(0.0), vec2(1.0))).b
  );

  vec3 crossGlare = (streakH * uHorizontalWeight + streakV * uVerticalWeight) * uStreakTint;

  // 采样双层柔和径向白晕（中心纯白，外圈平滑过渡冷冰蓝 #D8ECFF）
  vec3 bloom = texture2D(tBloom, vUv).rgb * uBloomCoreTint;

  vec3 hdrColor = baseColor + (crossGlare * uStreakIntensity + bloom * uBloomIntensity) * uStrength;

  vec3 outColor = hdrColor;
  if (uToneMapping > 0.5) {
    outColor = acesFilmic(outColor * uExposure);
  }
  if (uOutputSRGB > 0.5) {
    outColor = linearToSRGB(outColor);
  }

  gl_FragColor = vec4(outColor, sceneSample.a);
}
`;

export class HdrCrossGlarePass {
  /**
   * @param {object} THREE - Three.js 命名空间 (兼容 r170+)
   * @param {number} width - 视口宽度（像素）
   * @param {number} height - 视口高度（像素）
   * @param {object} [options={}] - 可选参数
   */
  constructor(THREE, width, height, options = {}) {
    if (!THREE) {
      throw new Error('HdrCrossGlarePass: THREE instance is required.');
    }

    this.THREE = THREE;
    this.width = Math.max(1, Math.floor(width || 1));
    this.height = Math.max(1, Math.floor(height || 1));

    this.options = {
      resolutionScale: 0.5,
      threshold: 1.65,
      knee: 0.45,
      maxFirefly: 9.0,
      strength: 1.0,
      streakIntensity: 0.84,
      horizontalWeight: 1.0,
      verticalWeight: 1.05,
      verticalUpWeight: 1.0,
      verticalDownWeight: 1.0,
      attenuation: 0.946,
      streakStepScale: 0.74,
      bloomIntensity: 0.30,
      streakTint: 0xebf5ff,
      bloomTint: 0xd8ecff,
      chromaticAberration: 1.1,
      chromaticStrength: 0.45,
      toneMapping: true,
      exposure: 1.0,
      outputSRGB: null, // null 时自动判定：targetRT 为 null 输出 sRGB，否则输出线性
      ...options
    };

    this._disposed = false;
    this._camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._scene = new THREE.Scene();

    // 单全屏三角形几何体（比双三角形 Quad 更高效且无对角接缝）
    this._geometry = new THREE.BufferGeometry();
    const positions = new Float32Array([
      -1, -1, 0,
       3, -1, 0,
      -1,  3, 0
    ]);
    const uvs = new Float32Array([
      0, 0,
      2, 0,
      0, 2
    ]);
    this._geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this._geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));

    this._quad = new THREE.Mesh(this._geometry, null);
    this._quad.frustumCulled = false;
    this._scene.add(this._quad);

    // 复用颜色对象避免每帧 GC
    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();
    this._tmpClearColor = new THREE.Color();

    this._initRenderTargets();
    this._initMaterials();
  }

  _createRT(w, h) {
    const { THREE } = this;
    return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false
    });
  }

  _initRenderTargets() {
    const scale = Math.min(1.0, Math.max(0.125, this.options.resolutionScale));
    this._halfW = Math.max(1, Math.floor(this.width * scale));
    this._halfH = Math.max(1, Math.floor(this.height * scale));
    this._quarterW = Math.max(1, Math.floor(this._halfW * 0.5));
    this._quarterH = Math.max(1, Math.floor(this._halfH * 0.5));

    // Pass 1: HDR 亮部提取缓冲
    this.brightRT = this._createRT(this._halfW, this._halfH);

    // Pass 2 & Pass 3: 水平/垂直星芒输出与共享乒乓缓冲
    this.streakH_RT = this._createRT(this._halfW, this._halfH);
    this.streakV_RT = this._createRT(this._halfW, this._halfH);
    this._streakPingRT = this._createRT(this._halfW, this._halfH);
    this._streakPongRT = this._createRT(this._halfW, this._halfH);

    // Pass 4: 双层柔和径向白晕缓冲（半分辨率紧致内晕 + 四分之一分辨率冷冰蓝外晕）
    this.bloomRT = this._createRT(this._halfW, this._halfH);
    this._bloomTempRT = this._createRT(this._halfW, this._halfH);
    this._bloomQuarterRT = this._createRT(this._quarterW, this._quarterH);
    this._bloomQuarterTempRT = this._createRT(this._quarterW, this._quarterH);
  }

  _initMaterials() {
    const { THREE } = this;

    this._brightMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BRIGHT_EXTRACT_FRAG,
      uniforms: {
        tDiffuse: { value: null },
        uTexelSize: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        uThreshold: { value: this.options.threshold },
        uKnee: { value: this.options.knee },
        uMaxFirefly: { value: this.options.maxFirefly }
      },
      depthTest: false,
      depthWrite: false
    });

    this._streakMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: STREAK_FRAG,
      uniforms: {
        tInput: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uStride: { value: 1.0 },
        uStartOffset: { value: 0.0 },
        uAttenuation: { value: this.options.attenuation },
        uGain: { value: 1.0 }
      },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    });

    this._streakAddMat = this._streakMat.clone();
    this._streakAddMat.transparent = true;
    this._streakAddMat.blending = THREE.AdditiveBlending;

    this._blurMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: GAUSSIAN_BLUR_FRAG,
      uniforms: {
        tInput: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uTint: { value: new THREE.Color(1, 1, 1) },
        uGain: { value: 1.0 }
      },
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending
    });

    this._blurAddMat = this._blurMat.clone();
    this._blurAddMat.transparent = true;
    this._blurAddMat.blending = THREE.AdditiveBlending;

    this._passthroughMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: PASSTHROUGH_FRAG,
      uniforms: {
        tScene: { value: null },
        uExposure: { value: this.options.exposure },
        uToneMapping: { value: this.options.toneMapping ? 1.0 : 0.0 },
        uOutputSRGB: { value: 1.0 }
      },
      depthTest: false,
      depthWrite: false
    });

    this._compositeMat = new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      uniforms: {
        tScene: { value: null },
        tBright: { value: this.brightRT.texture },
        tStreakH: { value: this.streakH_RT.texture },
        tStreakV: { value: this.streakV_RT.texture },
        tBloom: { value: this.bloomRT.texture },
        uInvResolution: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        uStrength: { value: this.options.strength },
        uStreakIntensity: { value: this.options.streakIntensity },
        uHorizontalWeight: { value: this.options.horizontalWeight },
        uVerticalWeight: { value: this.options.verticalWeight },
        uBloomIntensity: { value: this.options.bloomIntensity },
        uStreakTint: { value: new THREE.Color(this.options.streakTint) },
        uBloomCoreTint: { value: new THREE.Color(1, 1, 1) },
        uChromaticOffset: { value: this.options.chromaticAberration },
        uChromaticStrength: { value: this.options.chromaticStrength },
        uExposure: { value: this.options.exposure },
        uToneMapping: { value: this.options.toneMapping ? 1.0 : 0.0 },
        uOutputSRGB: { value: 1.0 }
      },
      depthTest: false,
      depthWrite: false
    });
  }

  /**
   * 调整所有内部离屏缓冲尺寸
   * @param {number} width
   * @param {number} height
   */
  resize(width, height) {
    if (this._disposed) return;

    this.width = Math.max(1, Math.floor(width || 1));
    this.height = Math.max(1, Math.floor(height || 1));

    const scale = Math.min(1.0, Math.max(0.125, this.options.resolutionScale));
    this._halfW = Math.max(1, Math.floor(this.width * scale));
    this._halfH = Math.max(1, Math.floor(this.height * scale));
    this._quarterW = Math.max(1, Math.floor(this._halfW * 0.5));
    this._quarterH = Math.max(1, Math.floor(this._halfH * 0.5));

    this.brightRT.setSize(this._halfW, this._halfH);
    this.streakH_RT.setSize(this._halfW, this._halfH);
    this.streakV_RT.setSize(this._halfW, this._halfH);
    this._streakPingRT.setSize(this._halfW, this._halfH);
    this._streakPongRT.setSize(this._halfW, this._halfH);
    this.bloomRT.setSize(this._halfW, this._halfH);
    this._bloomTempRT.setSize(this._halfW, this._halfH);
    this._bloomQuarterRT.setSize(this._quarterW, this._quarterH);
    this._bloomQuarterTempRT.setSize(this._quarterW, this._quarterH);

    this._brightMat.uniforms.uTexelSize.value.set(1 / this.width, 1 / this.height);
    this._compositeMat.uniforms.uInvResolution.value.set(1 / this.width, 1 / this.height);
  }

  /**
   * 设置全局星芒与白晕强度（0.0 时零开销直通，1.0 为满血十字星芒）
   * @param {number} val
   */
  setStrength(val) {
    this.options.strength = Math.max(0.0, Number(val) || 0.0);
  }

  _draw(renderer, material, targetRT) {
    this._quad.material = material;
    renderer.setRenderTarget(targetRT);
    renderer.render(this._scene, this._camera);
  }

  /**
   * 执行单轴（水平或垂直）双向精确指数衰减 Kawase Star Streak（初始 Pass + 2 轮乒乓迭代）
   */
  _renderStreakAxis(renderer, dirX, dirY, targetRT, attenuation, stepScale, posWeight = 1.0, negWeight = 1.0) {
    const invW = 1.0 / this._halfW;
    const invH = 1.0 / this._halfH;
    const baseDx = dirX * invW * stepScale;
    const baseDy = dirY * invH * stepScale;

    let wroteBase = false;
    const runUnidirectional = (sign, startOffsetPass0, dirWeight) => {
      if (dirWeight <= 0.001) return;
      const dx = baseDx * sign;
      const dy = baseDy * sign;

      // Pass 0 (初始抽样，步长 1)：brightRT -> ping（能量归一化防爆光幕布）
      const u0 = this._streakMat.uniforms;
      u0.tInput.value = this.brightRT.texture;
      u0.uDirection.value.set(dx, dy);
      u0.uStride.value = 1.0;
      u0.uStartOffset.value = startOffsetPass0;
      u0.uAttenuation.value = attenuation;
      u0.uGain.value = 0.28;
      this._draw(renderer, this._streakMat, this._streakPingRT);

      // Ping-Pong 迭代 1（步长 7）：ping -> pong
      u0.tInput.value = this._streakPingRT.texture;
      u0.uStride.value = 7.0;
      u0.uStartOffset.value = 0.0;
      u0.uGain.value = 0.34;
      this._draw(renderer, this._streakMat, this._streakPongRT);

      // Ping-Pong 迭代 2（步长 49）：pong -> targetRT
      const finalMat = wroteBase ? this._streakAddMat : this._streakMat;
      const uF = finalMat.uniforms;
      uF.tInput.value = this._streakPongRT.texture;
      uF.uDirection.value.set(dx, dy);
      uF.uStride.value = 49.0;
      uF.uStartOffset.value = 0.0;
      uF.uAttenuation.value = attenuation;
      uF.uGain.value = 0.44 * dirWeight;
      this._draw(renderer, finalMat, targetRT);
      wroteBase = true;
    };

    // 正方向覆盖 [0 .. +342]，负方向覆盖 [-1 .. -343]；支持上下非对称瀑布光束
    runUnidirectional(1.0, 0.0, posWeight);
    runUnidirectional(-1.0, 1.0, negWeight);
    if (!wroteBase) {
      renderer.setRenderTarget(targetRT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
    }
  }

  /**
   * 执行后处理渲染
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Texture} sceneRTTexture - 主场景 HalfFloat 渲染纹理
   * @param {THREE.WebGLRenderTarget|null} [targetRT=null] - 目标缓冲，null 表示直接输出到屏幕
   * @param {object} [uniformsOverride=null] - 可选的逐帧参数覆盖
   */
  render(renderer, sceneRTTexture, targetRT = null, uniformsOverride = null) {
    if (this._disposed || !renderer || !sceneRTTexture) return;

    const opts = this.options;
    const ov = uniformsOverride || {};
    const pick = (key) => (ov[key] !== undefined ? ov[key] : opts[key]);

    const strength = Math.max(0.0, Number(pick('strength')) || 0.0);
    const toneMapping = Boolean(pick('toneMapping'));
    const exposure = Number(pick('exposure'));
    const outputSRGBOpt = pick('outputSRGB');
    const outputSRGB = outputSRGBOpt !== null && outputSRGBOpt !== undefined
      ? Boolean(outputSRGBOpt)
      : targetRT === null;

    // 保存外部渲染器状态，保证零副作用
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevClearAlpha = renderer.getClearAlpha();
    renderer.getClearColor(this._tmpClearColor);
    renderer.autoClear = false;

    // 强度为 0 时零开销直通：完全跳过 Pass 1~4
    if (strength <= 0.0001) {
      const pu = this._passthroughMat.uniforms;
      pu.tScene.value = sceneRTTexture;
      pu.uExposure.value = exposure;
      pu.uToneMapping.value = toneMapping ? 1.0 : 0.0;
      pu.uOutputSRGB.value = outputSRGB ? 1.0 : 0.0;

      this._draw(renderer, this._passthroughMat, targetRT);

      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
      renderer.setClearColor(this._tmpClearColor, prevClearAlpha);
      return;
    }

    // -------------------------------------------------------------------------
    // Pass 1: HDR 亮部提取 (brightRT)
    // -------------------------------------------------------------------------
    const bu = this._brightMat.uniforms;
    bu.tDiffuse.value = sceneRTTexture;
    bu.uThreshold.value = Number(pick('threshold'));
    bu.uKnee.value = Number(pick('knee'));
    bu.uMaxFirefly.value = Number(pick('maxFirefly'));
    this._draw(renderer, this._brightMat, this.brightRT);

    // -------------------------------------------------------------------------
    // Pass 2 & Pass 3: 0° 水平 + 90° 垂直长光束星芒 (streakH_RT, streakV_RT)
    // -------------------------------------------------------------------------
    const attenuation = Math.min(0.996, Math.max(0.8, Number(pick('attenuation'))));
    const stepScale = Math.max(0.5, Number(pick('streakStepScale')));
    const hWeight = Number(pick('horizontalWeight'));
    const vWeight = Number(pick('verticalWeight'));

    const vUpWeight = Math.max(0.0, Number(pick('verticalUpWeight')) ?? 1.0);
    const vDownWeight = Math.max(0.0, Number(pick('verticalDownWeight')) ?? 1.0);

    if (hWeight > 0.0001) {
      this._renderStreakAxis(renderer, 1.0, 0.0, this.streakH_RT, attenuation, stepScale, 1.0, 1.0);
    } else {
      renderer.setRenderTarget(this.streakH_RT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
    }

    if (vWeight > 0.0001 && (vUpWeight > 0.001 || vDownWeight > 0.001)) {
      this._renderStreakAxis(renderer, 0.0, 1.0, this.streakV_RT, attenuation, stepScale, vDownWeight, vUpWeight);
    } else {
      renderer.setRenderTarget(this.streakV_RT);
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
    }

    // -------------------------------------------------------------------------
    // Pass 4: 双层柔和径向白晕 (bloomRT)，中心纯白过渡外圈极淡冷冰蓝 #D8ECFF
    // -------------------------------------------------------------------------
    const invHalfW = 1.0 / this._halfW;
    const invHalfH = 1.0 / this._halfH;
    const invQuarterW = 1.0 / this._quarterW;
    const invQuarterH = 1.0 / this._quarterH;

    // 内层紧致白晕 (0.5x)
    const gu = this._blurMat.uniforms;
    gu.tInput.value = this.brightRT.texture;
    gu.uDirection.value.set(invHalfW * 1.25, 0.0);
    gu.uTint.value.setRGB(1.0, 1.0, 1.0);
    gu.uGain.value = 1.0;
    this._draw(renderer, this._blurMat, this._bloomTempRT);

    gu.tInput.value = this._bloomTempRT.texture;
    gu.uDirection.value.set(0.0, invHalfH * 1.25);
    gu.uGain.value = 0.65;
    this._draw(renderer, this._blurMat, this.bloomRT);

    // 外层宽广冷冰蓝晕 (0.25x)
    gu.tInput.value = this.bloomRT.texture;
    gu.uDirection.value.set(invQuarterW * 1.85, 0.0);
    gu.uTint.value.setRGB(1.0, 1.0, 1.0);
    gu.uGain.value = 1.0;
    this._draw(renderer, this._blurMat, this._bloomQuarterTempRT);

    gu.tInput.value = this._bloomQuarterTempRT.texture;
    gu.uDirection.value.set(0.0, invQuarterH * 1.85);
    gu.uGain.value = 1.0;
    this._draw(renderer, this._blurMat, this._bloomQuarterRT);

    // 将外层冷冰蓝白晕 (#D8ECFF) 叠加回 bloomRT
    this._tmpColorB.set(pick('bloomTint'));
    const ga = this._blurAddMat.uniforms;
    ga.tInput.value = this._bloomQuarterRT.texture;
    ga.uDirection.value.set(invQuarterW * 0.75, invQuarterH * 0.75);
    ga.uTint.value.copy(this._tmpColorB);
    ga.uGain.value = 0.85;
    this._draw(renderer, this._blurAddMat, this.bloomRT);

    // -------------------------------------------------------------------------
    // Final Pass: 合成原图 + 十字星芒 + 径向白晕 + 1.5px 微色散 + ACES Filmic
    // -------------------------------------------------------------------------
    this._tmpColorA.set(pick('streakTint'));
    const cu = this._compositeMat.uniforms;
    cu.tScene.value = sceneRTTexture;
    cu.tBright.value = this.brightRT.texture;
    cu.tStreakH.value = this.streakH_RT.texture;
    cu.tStreakV.value = this.streakV_RT.texture;
    cu.tBloom.value = this.bloomRT.texture;
    cu.uStrength.value = strength;
    cu.uStreakIntensity.value = Number(pick('streakIntensity'));
    cu.uHorizontalWeight.value = hWeight;
    cu.uVerticalWeight.value = vWeight;
    cu.uBloomIntensity.value = Number(pick('bloomIntensity'));
    cu.uStreakTint.value.copy(this._tmpColorA);
    cu.uChromaticOffset.value = Number(pick('chromaticAberration'));
    cu.uChromaticStrength.value = Number(pick('chromaticStrength'));
    cu.uExposure.value = exposure;
    cu.uToneMapping.value = toneMapping ? 1.0 : 0.0;
    cu.uOutputSRGB.value = outputSRGB ? 1.0 : 0.0;

    this._draw(renderer, this._compositeMat, targetRT);

    // 恢复渲染器状态
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
    renderer.setClearColor(this._tmpClearColor, prevClearAlpha);
  }

  /**
   * 彻底释放全部离屏缓冲、着色器材质与全屏三角形几何体，零显存泄漏
   */
  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    const rts = [
      this.brightRT,
      this.streakH_RT,
      this.streakV_RT,
      this._streakPingRT,
      this._streakPongRT,
      this.bloomRT,
      this._bloomTempRT,
      this._bloomQuarterRT,
      this._bloomQuarterTempRT
    ];
    for (let i = 0; i < rts.length; i++) {
      if (rts[i]) rts[i].dispose();
    }

    const mats = [
      this._brightMat,
      this._streakMat,
      this._streakAddMat,
      this._blurMat,
      this._blurAddMat,
      this._passthroughMat,
      this._compositeMat
    ];
    for (let i = 0; i < mats.length; i++) {
      if (mats[i]) mats[i].dispose();
    }

    if (this._geometry) {
      this._geometry.dispose();
    }

    this.brightRT = null;
    this.streakH_RT = null;
    this.streakV_RT = null;
    this._streakPingRT = null;
    this._streakPongRT = null;
    this.bloomRT = null;
    this._bloomTempRT = null;
    this._bloomQuarterRT = null;
    this._bloomQuarterTempRT = null;

    this._brightMat = null;
    this._streakMat = null;
    this._streakAddMat = null;
    this._blurMat = null;
    this._blurAddMat = null;
    this._passthroughMat = null;
    this._compositeMat = null;

    this._geometry = null;
    this._quad = null;
    this._scene = null;
    this._camera = null;
  }
}

export default HdrCrossGlarePass;