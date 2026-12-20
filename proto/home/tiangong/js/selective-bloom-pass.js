/**
 * selective-bloom-pass.js
 * Zero-dependency ES Module Selective Bloom Post-Processing Pass for Three.js r170+ (WebGL2).
 */

const FULLSCREEN_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const COMMON_BLOOM_LUMA_GLSL = /* glsl */ `
float bloomLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}
`;

const BRIGHT_KARIS_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexelSize;
uniform float uThreshold;
uniform float uKnee;
uniform float uMaxFirefly;

varying vec2 vUv;

${COMMON_BLOOM_LUMA_GLSL}

vec3 sanitizeAndExtract(vec2 uv) {
  vec3 c = texture2D(tDiffuse, uv).rgb;
  c.r = (c.r > 0.0) ? c.r : 0.0;
  c.g = (c.g > 0.0) ? c.g : 0.0;
  c.b = (c.b > 0.0) ? c.b : 0.0;

  float luma = bloomLuma(c);
  if (luma > uMaxFirefly) {
    c *= (uMaxFirefly / max(luma, 1e-5));
    luma = uMaxFirefly;
  }

  float maxCh = max(c.r, max(c.g, c.b));
  float br = max(luma, maxCh * 0.85);
  float k = max(uKnee, 1e-5);
  float rq = clamp(br - uThreshold + k, 0.0, 2.0 * k);
  rq = (rq * rq) / (4.0 * k);
  float weight = max(rq, br - uThreshold) / max(br, 1e-5);
  return c * max(weight, 0.0);
}

float karisWeight(vec3 c) {
  return 1.0 / (1.0 + bloomLuma(c));
}

void main() {
  vec2 tx = uTexelSize;

  // 13-tap Jimenez downsample pattern
  vec3 a = sanitizeAndExtract(vUv + vec2(-2.0,  2.0) * tx);
  vec3 b = sanitizeAndExtract(vUv + vec2( 0.0,  2.0) * tx);
  vec3 c = sanitizeAndExtract(vUv + vec2( 2.0,  2.0) * tx);

  vec3 d = sanitizeAndExtract(vUv + vec2(-1.0,  1.0) * tx);
  vec3 e = sanitizeAndExtract(vUv + vec2( 1.0,  1.0) * tx);

  vec3 f = sanitizeAndExtract(vUv + vec2(-2.0,  0.0) * tx);
  vec3 g = sanitizeAndExtract(vUv);
  vec3 h = sanitizeAndExtract(vUv + vec2( 2.0,  0.0) * tx);

  vec3 i = sanitizeAndExtract(vUv + vec2(-1.0, -1.0) * tx);
  vec3 j = sanitizeAndExtract(vUv + vec2( 1.0, -1.0) * tx);

  vec3 k = sanitizeAndExtract(vUv + vec2(-2.0, -2.0) * tx);
  vec3 l = sanitizeAndExtract(vUv + vec2( 0.0, -2.0) * tx);
  vec3 m = sanitizeAndExtract(vUv + vec2( 2.0, -2.0) * tx);

  vec3 g0 = (d + e + i + j) * 0.25;
  vec3 g1 = (a + b + f + g) * 0.25;
  vec3 g2 = (b + c + g + h) * 0.25;
  vec3 g3 = (f + g + k + l) * 0.25;
  vec3 g4 = (g + h + l + m) * 0.25;

  float w0 = 0.5   * karisWeight(g0);
  float w1 = 0.125 * karisWeight(g1);
  float w2 = 0.125 * karisWeight(g2);
  float w3 = 0.125 * karisWeight(g3);
  float w4 = 0.125 * karisWeight(g4);

  float wSum = max(w0 + w1 + w2 + w3 + w4, 1e-5);
  vec3 result = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / wSum;

  gl_FragColor = vec4(result, 1.0);
}
`;

const BLUR_9TAP_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uDirection;

varying vec2 vUv;

void main() {
  // Bilinear-optimized 9-tap Gaussian kernel (sigma = 2.0, 5 texture fetches)
  vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.20416369;

  vec2 off1 = uDirection * 1.40733341;
  sum += texture2D(tDiffuse, vUv + off1).rgb * 0.30400536;
  sum += texture2D(tDiffuse, vUv - off1).rgb * 0.30400536;

  vec2 off2 = uDirection * 3.29421495;
  sum += texture2D(tDiffuse, vUv + off2).rgb * 0.09391280;
  sum += texture2D(tDiffuse, vUv - off2).rgb * 0.09391280;

  gl_FragColor = vec4(sum, 1.0);
}
`;

const DOWNSAMPLE_TENT_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform vec2 uTexelSize;

varying vec2 vUv;

void main() {
  vec3 c  = texture2D(tDiffuse, vUv).rgb * 0.5;
  vec3 tl = texture2D(tDiffuse, vUv + vec2(-1.0,  1.0) * uTexelSize).rgb * 0.125;
  vec3 tr = texture2D(tDiffuse, vUv + vec2( 1.0,  1.0) * uTexelSize).rgb * 0.125;
  vec3 bl = texture2D(tDiffuse, vUv + vec2(-1.0, -1.0) * uTexelSize).rgb * 0.125;
  vec3 br = texture2D(tDiffuse, vUv + vec2( 1.0, -1.0) * uTexelSize).rgb * 0.125;

  gl_FragColor = vec4(c + tl + tr + bl + br, 1.0);
}
`;

const OUTPUT_COLOR_PIPELINE_GLSL = /* glsl */ `
vec3 rrtAndOdtFit(vec3 v) {
  vec3 a = v * (v + 0.0245786) - 0.000090537;
  vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
  return a / b;
}

vec3 acesFilmicToneMap(vec3 color) {
  mat3 acesInputMat = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777)
  );
  mat3 acesOutputMat = mat3(
    vec3( 1.60475, -0.10208, -0.00327),
    vec3(-0.53108,  1.10813, -0.07276),
    vec3(-0.07367, -0.00605,  1.07602)
  );

  color /= 0.6;
  color = acesInputMat * color;
  color = rrtAndOdtFit(color);
  color = acesOutputMat * color;
  return clamp(color, 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 clamped = max(c, vec3(0.0));
  vec3 lo = clamped * 12.92;
  vec3 hi = 1.055 * pow(clamped, vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), clamped));
}

vec3 applyOutputPipeline(vec3 color, vec2 uv, float exposure, float toneMapping, float outputSRGB, float softVignette) {
  color = max(color, vec3(0.0));

  if (softVignette > 0.0001) {
    vec2 d = uv - 0.5;
    float vig = clamp(1.0 - dot(d, d) * 1.45 * softVignette, 0.0, 1.0);
    color *= vig * vig;
  }

  color *= exposure;

  if (toneMapping > 0.5) {
    color = acesFilmicToneMap(color);
  }

  if (outputSRGB > 0.5) {
    color = linearToSRGB(clamp(color, 0.0, 1.0));
  }

  return color;
}
`;

const COMPOSITE_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform sampler2D tInnerBloom;
uniform sampler2D tOuterBloom;
uniform float uStrength;
uniform float uInnerWeight;
uniform float uOuterWeight;
uniform vec3 uTint;
uniform float uExposure;
uniform float uToneMapping;
uniform float uOutputSRGB;
uniform float uSoftVignette;

varying vec2 vUv;

${OUTPUT_COLOR_PIPELINE_GLSL}

void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 inner = texture2D(tInnerBloom, vUv).rgb;
  vec3 outer = texture2D(tOuterBloom, vUv).rgb;

  vec3 bloom = (inner * uInnerWeight + outer * uOuterWeight) * uTint * uStrength;
  vec3 color = base.rgb + bloom;

  color = applyOutputPipeline(color, vUv, uExposure, uToneMapping, uOutputSRGB, uSoftVignette);
  gl_FragColor = vec4(color, base.a);
}
`;

const PASSTHROUGH_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float uExposure;
uniform float uToneMapping;
uniform float uOutputSRGB;
uniform float uSoftVignette;

varying vec2 vUv;

${OUTPUT_COLOR_PIPELINE_GLSL}

void main() {
  vec4 base = texture2D(tDiffuse, vUv);
  vec3 color = applyOutputPipeline(base.rgb, vUv, uExposure, uToneMapping, uOutputSRGB, uSoftVignette);
  gl_FragColor = vec4(color, base.a);
}
`;

export class SelectiveBloomPass {
  constructor(THREE, width, height, options = {}) {
    if (!THREE) {
      throw new Error('SelectiveBloomPass requires a Three.js namespace instance.');
    }

    this._THREE = THREE;
    this._disposed = false;

    this._options = {
      resolutionScale: Math.min(1.0, Math.max(0.125, options.resolutionScale ?? 0.5)),
      threshold: options.threshold ?? 1.08,
      knee: options.knee ?? 0.35,
      maxFirefly: options.maxFirefly ?? 12.0,
      strength: Math.max(0, options.strength ?? 0.38),
      innerWeight: options.innerWeight ?? 0.65,
      outerWeight: options.outerWeight ?? 0.45,
      tint: new THREE.Color(),
      toneMapping: options.toneMapping ?? true,
      exposure: options.exposure ?? 1.0,
      outputSRGB: options.outputSRGB ?? null,
      softVignette: options.softVignette ?? 0.0,
    };

    this._assignColor(this._options.tint, options.tint !== undefined ? options.tint : 0xf4f7ff);

    this._width = Math.max(1, Math.floor(width || 1));
    this._height = Math.max(1, Math.floor(height || 1));

    const { innerW, innerH, outerW, outerH } = this._computeMipSizes(this._width, this._height);
    this._innerWidth = innerW;
    this._innerHeight = innerH;
    this._outerWidth = outerW;
    this._outerHeight = outerH;

    // Render targets (HalfFloat RGBA, linear filtering, clamp to edge, no depth/stencil)
    this._brightRT = this._createRenderTarget(innerW, innerH);
    this._innerTempRT = this._createRenderTarget(innerW, innerH);
    this._innerBloomRT = this._createRenderTarget(innerW, innerH);
    this._outerTempRT = this._createRenderTarget(outerW, outerH);
    this._outerBloomRT = this._createRenderTarget(outerW, outerH);

    // Single fullscreen triangle geometry (3 vertices, zero diagonal seam)
    this._geometry = new THREE.BufferGeometry();
    this._geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)
    );
    this._geometry.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2)
    );

    // Shader materials
    this._brightMaterial = this._createMaterial(BRIGHT_KARIS_FRAGMENT_SHADER, {
      tDiffuse: { value: null },
      uTexelSize: { value: new THREE.Vector2(1 / this._width, 1 / this._height) },
      uThreshold: { value: this._options.threshold },
      uKnee: { value: this._options.knee },
      uMaxFirefly: { value: this._options.maxFirefly },
    });

    this._blurMaterial = this._createMaterial(BLUR_9TAP_FRAGMENT_SHADER, {
      tDiffuse: { value: null },
      uDirection: { value: new THREE.Vector2(1 / innerW, 0) },
    });

    this._downsampleMaterial = this._createMaterial(DOWNSAMPLE_TENT_FRAGMENT_SHADER, {
      tDiffuse: { value: null },
      uTexelSize: { value: new THREE.Vector2(1 / innerW, 1 / innerH) },
    });

    this._compositeMaterial = this._createMaterial(COMPOSITE_FRAGMENT_SHADER, {
      tDiffuse: { value: null },
      tInnerBloom: { value: this._innerBloomRT.texture },
      tOuterBloom: { value: this._outerBloomRT.texture },
      uStrength: { value: this._options.strength },
      uInnerWeight: { value: this._options.innerWeight },
      uOuterWeight: { value: this._options.outerWeight },
      uTint: { value: this._options.tint.clone() },
      uExposure: { value: this._options.exposure },
      uToneMapping: { value: this._options.toneMapping ? 1.0 : 0.0 },
      uOutputSRGB: { value: 1.0 },
      uSoftVignette: { value: this._options.softVignette },
    });

    this._passthroughMaterial = this._createMaterial(PASSTHROUGH_FRAGMENT_SHADER, {
      tDiffuse: { value: null },
      uExposure: { value: this._options.exposure },
      uToneMapping: { value: this._options.toneMapping ? 1.0 : 0.0 },
      uOutputSRGB: { value: 1.0 },
      uSoftVignette: { value: this._options.softVignette },
    });

    this._camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._mesh = new THREE.Mesh(this._geometry, this._passthroughMaterial);
    this._mesh.frustumCulled = false;

    this._scene = new THREE.Scene();
    this._scene.add(this._mesh);

    // Reusable scratch objects (zero per-frame allocations)
    this._savedClearColor = new THREE.Color();
  }

  _computeMipSizes(width, height) {
    const innerW = Math.max(1, Math.round(width * this._options.resolutionScale));
    const innerH = Math.max(1, Math.round(height * this._options.resolutionScale));
    const outerW = Math.max(1, Math.round(innerW * 0.5));
    const outerH = Math.max(1, Math.round(innerH * 0.5));
    return { innerW, innerH, outerW, outerH };
  }

  _createRenderTarget(width, height) {
    const THREE = this._THREE;
    return new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });
  }

  _createMaterial(fragmentShader, uniforms) {
    const THREE = this._THREE;
    return new THREE.ShaderMaterial({
      vertexShader: FULLSCREEN_VERTEX_SHADER,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
  }

  _assignColor(targetColor, input) {
    if (input && input.isColor) {
      targetColor.copy(input);
    } else if (Array.isArray(input) && input.length >= 3) {
      targetColor.setRGB(input[0], input[1], input[2]);
    } else {
      targetColor.set(input);
    }
  }

  resize(width, height) {
    if (this._disposed) return;

    const w = Math.max(1, Math.floor(width || 1));
    const h = Math.max(1, Math.floor(height || 1));
    this._width = w;
    this._height = h;

    const { innerW, innerH, outerW, outerH } = this._computeMipSizes(w, h);

    if (innerW !== this._innerWidth || innerH !== this._innerHeight) {
      this._innerWidth = innerW;
      this._innerHeight = innerH;
      this._brightRT.setSize(innerW, innerH);
      this._innerTempRT.setSize(innerW, innerH);
      this._innerBloomRT.setSize(innerW, innerH);
      this._downsampleMaterial.uniforms.uTexelSize.value.set(1 / innerW, 1 / innerH);
    }

    if (outerW !== this._outerWidth || outerH !== this._outerHeight) {
      this._outerWidth = outerW;
      this._outerHeight = outerH;
      this._outerTempRT.setSize(outerW, outerH);
      this._outerBloomRT.setSize(outerW, outerH);
    }
  }

  setStrength(val) {
    const s = Math.max(0, Number(val) || 0);
    this._options.strength = s;
    if (!this._disposed) {
      this._compositeMaterial.uniforms.uStrength.value = s;
    }
  }

  render(renderer, sceneRTTexture, targetRT = null, uniformsOverride = null) {
    if (this._disposed || !renderer || !sceneRTTexture) return;

    const sourceTexture = sceneRTTexture.isWebGLRenderTarget
      ? sceneRTTexture.texture
      : sceneRTTexture;

    const opts = this._options;
    const ov = uniformsOverride;

    const strength = Math.max(0, ov && ov.strength !== undefined ? ov.strength : opts.strength);
    const threshold = ov && ov.threshold !== undefined ? ov.threshold : opts.threshold;
    const knee = ov && ov.knee !== undefined ? ov.knee : opts.knee;
    const maxFirefly = ov && ov.maxFirefly !== undefined ? ov.maxFirefly : opts.maxFirefly;
    const innerWeight = ov && ov.innerWeight !== undefined ? ov.innerWeight : opts.innerWeight;
    const outerWeight = ov && ov.outerWeight !== undefined ? ov.outerWeight : opts.outerWeight;
    const exposure = ov && ov.exposure !== undefined ? ov.exposure : opts.exposure;
    const toneMapping = ov && ov.toneMapping !== undefined ? ov.toneMapping : opts.toneMapping;
    const softVignette = ov && ov.softVignette !== undefined ? ov.softVignette : opts.softVignette;

    const rawOutputSRGB = ov && ov.outputSRGB !== undefined ? ov.outputSRGB : opts.outputSRGB;
    const outputSRGB = rawOutputSRGB === null || rawOutputSRGB === undefined
      ? targetRT === null
      : Boolean(rawOutputSRGB);

    const prevRT = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.getClearColor(this._savedClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    try {
      renderer.autoClear = false;

      // Zero-overhead passthrough / tonemap branch when strength <= 0.0001
      if (strength <= 0.0001) {
        const pu = this._passthroughMaterial.uniforms;
        pu.tDiffuse.value = sourceTexture;
        pu.uExposure.value = exposure;
        pu.uToneMapping.value = toneMapping ? 1.0 : 0.0;
        pu.uOutputSRGB.value = outputSRGB ? 1.0 : 0.0;
        pu.uSoftVignette.value = softVignette;

        this._mesh.material = this._passthroughMaterial;
        renderer.setRenderTarget(targetRT);
        renderer.render(this._scene, this._camera);
        return;
      }

      // Resolve source texture dimensions for accurate 13-tap Karis texel offsets
      const img = sourceTexture.image;
      const srcW = img && img.width > 0 ? img.width : this._width;
      const srcH = img && img.height > 0 ? img.height : this._height;

      // Pass 1: 13-tap Karis average downsample + smooth soft-knee HDR bright extraction (0.5x)
      const bu = this._brightMaterial.uniforms;
      bu.tDiffuse.value = sourceTexture;
      bu.uTexelSize.value.set(1 / srcW, 1 / srcH);
      bu.uThreshold.value = threshold;
      bu.uKnee.value = knee;
      bu.uMaxFirefly.value = maxFirefly;

      this._mesh.material = this._brightMaterial;
      renderer.setRenderTarget(this._brightRT);
      renderer.render(this._scene, this._camera);

      // Pass 2: 0.5x separable 9-tap bilinear-optimized Gaussian blur H/V -> innerBloomRT
      const blurUniforms = this._blurMaterial.uniforms;
      this._mesh.material = this._blurMaterial;

      blurUniforms.tDiffuse.value = this._brightRT.texture;
      blurUniforms.uDirection.value.set(1 / this._innerWidth, 0);
      renderer.setRenderTarget(this._innerTempRT);
      renderer.render(this._scene, this._camera);

      blurUniforms.tDiffuse.value = this._innerTempRT.texture;
      blurUniforms.uDirection.value.set(0, 1 / this._innerHeight);
      renderer.setRenderTarget(this._innerBloomRT);
      renderer.render(this._scene, this._camera);

      // Pass 3: Downsample innerBloomRT (0.5x -> 0.25x) + separable 9-tap Gaussian blur H/V -> outerBloomRT
      const du = this._downsampleMaterial.uniforms;
      du.tDiffuse.value = this._innerBloomRT.texture;
      du.uTexelSize.value.set(1 / this._innerWidth, 1 / this._innerHeight);

      this._mesh.material = this._downsampleMaterial;
      renderer.setRenderTarget(this._outerBloomRT);
      renderer.render(this._scene, this._camera);

      this._mesh.material = this._blurMaterial;

      blurUniforms.tDiffuse.value = this._outerBloomRT.texture;
      blurUniforms.uDirection.value.set(1 / this._outerWidth, 0);
      renderer.setRenderTarget(this._outerTempRT);
      renderer.render(this._scene, this._camera);

      blurUniforms.tDiffuse.value = this._outerTempRT.texture;
      blurUniforms.uDirection.value.set(0, 1 / this._outerHeight);
      renderer.setRenderTarget(this._outerBloomRT);
      renderer.render(this._scene, this._camera);

      // Pass 4: Composite + ACES Filmic + Linear-to-sRGB
      const cu = this._compositeMaterial.uniforms;
      cu.tDiffuse.value = sourceTexture;
      cu.tInnerBloom.value = this._innerBloomRT.texture;
      cu.tOuterBloom.value = this._outerBloomRT.texture;
      cu.uStrength.value = strength;
      cu.uInnerWeight.value = innerWeight;
      cu.uOuterWeight.value = outerWeight;
      cu.uExposure.value = exposure;
      cu.uToneMapping.value = toneMapping ? 1.0 : 0.0;
      cu.uOutputSRGB.value = outputSRGB ? 1.0 : 0.0;
      cu.uSoftVignette.value = softVignette;

      if (ov && ov.tint !== undefined) {
        this._assignColor(cu.uTint.value, ov.tint);
      } else {
        cu.uTint.value.copy(opts.tint);
      }

      this._mesh.material = this._compositeMaterial;
      renderer.setRenderTarget(targetRT);
      renderer.render(this._scene, this._camera);
    } finally {
      renderer.setRenderTarget(prevRT);
      renderer.autoClear = prevAutoClear;
      renderer.setClearColor(this._savedClearColor, prevClearAlpha);
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    this._brightRT.dispose();
    this._innerTempRT.dispose();
    this._innerBloomRT.dispose();
    this._outerTempRT.dispose();
    this._outerBloomRT.dispose();

    this._brightMaterial.dispose();
    this._blurMaterial.dispose();
    this._downsampleMaterial.dispose();
    this._compositeMaterial.dispose();
    this._passthroughMaterial.dispose();

    this._geometry.dispose();

    this._brightRT = null;
    this._innerTempRT = null;
    this._innerBloomRT = null;
    this._outerTempRT = null;
    this._outerBloomRT = null;

    this._brightMaterial = null;
    this._blurMaterial = null;
    this._downsampleMaterial = null;
    this._compositeMaterial = null;
    this._passthroughMaterial = null;

    this._geometry = null;
    this._mesh = null;
    this._scene = null;
    this._camera = null;
  }
}

export default SelectiveBloomPass;