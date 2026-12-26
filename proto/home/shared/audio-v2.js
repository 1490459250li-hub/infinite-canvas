/* ==========================================================================
 * 《无限画布》 Infinite Canvas — Physical Modeling Web Audio Engine (audio.js)
 * Aesthetic : Dual-Realm Astrolabe × Apple Liquid Glass Acoustics
 * Engine    : 100% Pure Web Audio API · Zero External Assets · IIFE Singleton
 * Features  : Mastering Compressor + 1.1s Algorithmic Stereo IR Micro-Reverb,
 *             Modal Glass/Jade Synthesis, Auto Stereo Panning & Humanization,
 *             Same-Origin Iframe Shared Host (window.parent.SNC_AUDIO)
 * ========================================================================== */
(function (global) {
  'use strict';

  /* ── 1. Same-Origin Iframe Host Sharing & Idempotency Guard ─────────── */
  try {
    if (global.parent && global.parent !== global &&
        global.parent.location.origin === global.location.origin &&
        global.parent.SNC_AUDIO) {
      global.SNC_AUDIO = global.parent.SNC_AUDIO;
      return;
    }
  } catch (_crossOriginErr) {
    // Cross-origin frame: proceed with isolated local audio engine
  }

  if (global.SNC_AUDIO && global.SNC_AUDIO.__engine === 'snc-liquid-glass-v2') {
    return;
  }

  /* ── 2. Constants, Storage Keys & Core Dual-Realm Scales ────────────── */
  var KEY_ENABLED = 'snc.audio.enabled';
  var KEY_VOLUME = 'snc.audio.volume';
  var KEY_BGM = 'snc.audio.bgmPreset';
  var CHANGE_EVENT = 'snc-audio-change';

  // 表世界 (Surface · 水晶清辉): Lydian D5
  var SCALE_SURFACE = [
    587.33, 659.25, 739.99, 830.61, 880.00, 987.77,
    1108.73, 1174.66, 1318.51, 1479.98, 1567.98, 1760.00
  ];

  // 里世界 (Inner · 古玉编磬): 五声羽调
  var SCALE_INNER = [
    261.63, 293.66, 329.63, 392.00, 440.00, 523.25,
    587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66
  ];

  // 古玉编磬非整数倍石磬模态泛音比 (Bianqing Acoustic Partials)
  var BIANQING_RATIOS = [1.0, 2.756, 5.404];
  // 琉璃晶柱微非谐波泛音比 (Liquid Glass Crystal Partials)
  var CRYSTAL_RATIOS = [1.0, 2.318, 4.12];

  // 最小防爆音起音时间 (>= 4ms)
  var MIN_ATTACK = 0.004;
  var ENV_FLOOR = 0.0001;

  // 防连发节流间隔 (ms)
  var THROTTLE_MS = {
    'ui.tick': 45,
    'ui.click': 26,
    'ui.seg': 35,
    'ui.toggle': 40,
    'node.select': 32,
    'node.snap': 42,
    'card.hover': 36,
    'clock.tick': 55,
    'skin.switch': 90
  };

  /* ── 3. Internal Engine State ───────────────────────────────────────── */
  function readBool(key, fallback) {
    try {
      var raw = global.localStorage && global.localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return raw === '1' || raw === 'true';
    } catch (_e) {
      return fallback;
    }
  }

  function readNum(key, fallback) {
    try {
      var raw = global.localStorage && global.localStorage.getItem(key);
      if (raw === null || raw === undefined || raw === '') return fallback;
      var n = parseFloat(raw);
      return isNaN(n) ? fallback : n;
    } catch (_e) {
      return fallback;
    }
  }

  function writeStorage(key, val) {
    try {
      if (global.localStorage) global.localStorage.setItem(key, String(val));
    } catch (_e) {
      // Ignore private mode / quota errors
    }
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  var state = {
    enabled: readBool(KEY_ENABLED, true),
    volume: clamp(readNum(KEY_VOLUME, 0.58), 0, 1),
    bgmPreset: clamp(Math.round(readNum(KEY_BGM, 1)), 0, 3),
    realmMix: 0,           // 0 = Surface, 1 = Inner
    workspaceMode: false,  // true = 静默创作区（关闭首页环境底噪）
    listeners: [],
    lastPlayTs: {},
    lastHoverCardId: null,
    lastHoverCardTs: 0,

    // Web Audio Graph Nodes
    ctx: null,
    dryBus: null,
    reverbSend: null,
    convolver: null,
    wetGain: null,
    masterGain: null,
    compressor: null,

    // Cached Procedural Buffers
    whiteNoiseBuf: null,
    pinkNoiseBuf: null,

    // Home Ambient Dual-Realm Bed
    ambient: {
      built: false,
      bgmEngine: null,
      master: null,
      surfaceGain: null,
      innerGain: null,
      nodes: []
    }
  };

  /* ── 4. AudioContext & Mastering Chain Construction ─────────────────── */

  /**
   * 实时合成 1.1 秒立体声算法卷积混响冲激响应 (Early Reflections + Diffuse Air Tail)
   */
  function buildImpulseResponse(ctx, durationSec) {
    var sr = ctx.sampleRate;
    var length = Math.max(1, Math.floor(sr * durationSec));
    var buffer = ctx.createBuffer(2, length, sr);

    // 早期反射时间点（秒）与增益，左右不对称营造自然建筑空间感
    var earlyTaps = [
      [0.011, 0.42, 0.28],
      [0.019, 0.24, 0.39],
      [0.029, 0.31, 0.22],
      [0.043, 0.19, 0.26],
      [0.061, 0.14, 0.17]
    ];

    for (var ch = 0; ch < 2; ch++) {
      var out = buffer.getChannelData(ch);
      var lp = 0;

      // 写入早期离散反射
      for (var t = 0; t < earlyTaps.length; t++) {
        var idx = Math.floor(earlyTaps[t][0] * sr);
        if (idx < length) {
          var tapAmp = earlyTaps[t][ch + 1];
          out[idx] += tapAmp * (ch === 0 ? 1 : -1);
          if (idx + 1 < length) out[idx + 1] += tapAmp * 0.35;
        }
      }

      // 写入指数衰减扩散尾韵（带随时间递增的高频空气吸收，杜绝金属刺耳感）
      for (var i = 0; i < length; i++) {
        var progress = i / length;
        var env = Math.pow(1 - progress, 2.85) * Math.exp(-3.4 * progress);
        var white = Math.random() * 2 - 1;
        // 一阶动态低通：早期清澈，尾音柔和收敛
        var alpha = 0.26 - 0.18 * progress;
        lp += alpha * (white - lp);
        var preDelayGate = i < Math.floor(0.014 * sr) ? (i / (0.014 * sr)) : 1;
        out[i] += lp * env * 0.48 * preDelayGate;
      }
    }
    return buffer;
  }

  /**
   * 预生成无缝循环白噪声与粉红噪声缓存（零运行时 GC 抖动 + 50ms 边界等功率交叉淡化）
   */
  function buildNoiseBuffers(ctx) {
    var sr = ctx.sampleRate || 44100;
    var len = Math.floor(sr * 2.0); // 2 秒循环缓冲

    var whiteBuf = ctx.createBuffer(1, len, sr);
    var wData = whiteBuf.getChannelData(0);
    for (var i = 0; i < len; i++) {
      wData[i] = Math.random() * 2 - 1;
    }
    var wFade = Math.min(Math.floor(sr * 0.03), Math.floor(len / 4));
    for (var j = 0; j < wFade; j++) {
      var tw = j / wFade;
      wData[len - wFade + j] = wData[len - wFade + j] * Math.cos(tw * Math.PI * 0.5) + wData[j] * Math.sin(tw * Math.PI * 0.5);
    }

    var pFade = Math.min(Math.floor(sr * 0.05), Math.floor(len / 4));
    var warmup = 256;
    var totalLen = len + pFade + warmup;
    var rawPink = new Float32Array(totalLen);
    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    var peak = 0.0001;
    for (var k = 0; k < totalLen; k++) {
      var w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      var pk = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362;
      b6 = w * 0.115926;
      rawPink[k] = pk;
      if (k >= warmup && Math.abs(pk) > peak) peak = Math.abs(pk);
    }
    var pinkBuf = ctx.createBuffer(1, len, sr);
    var pData = pinkBuf.getChannelData(0);
    var norm = 0.85 / peak;
    for (var m = 0; m < len; m++) {
      pData[m] = rawPink[warmup + m] * norm;
    }
    for (var n = 0; n < pFade; n++) {
      var tp = n / pFade;
      var idx = len - pFade + n;
      pData[idx] = pData[idx] * Math.cos(tp * Math.PI * 0.5) + (rawPink[warmup + len + n] * norm) * Math.sin(tp * Math.PI * 0.5);
    }

    state.whiteNoiseBuf = whiteBuf;
    state.pinkNoiseBuf = pinkBuf;
  }

  function ensureContext(allowCreate) {
    if (!state.ctx) {
      if (!allowCreate) return null;
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return null;

      try {
        state.ctx = new AC();
      } catch (_e) {
        return null;
      }

      var ctx = state.ctx;
      buildNoiseBuffers(ctx);

      // 母带级总线：Dry + Wet(1.1s IR 卷积微混响 21%) -> MasterGain -> DynamicsCompressor -> Destination
      var dryBus = ctx.createGain();
      dryBus.gain.value = 1.0;

      var reverbSend = ctx.createGain();
      reverbSend.gain.value = 1.0;

      var convolver = ctx.createConvolver();
      convolver.buffer = buildImpulseResponse(ctx, 1.1);

      // 混响湿声前后置塑形：切除 220Hz 以下浑浊低频与 6.4kHz 以上毛刺
      var wetHP = ctx.createBiquadFilter();
      wetHP.type = 'highpass';
      wetHP.frequency.value = 220;
      wetHP.Q.value = 0.7;

      var wetLP = ctx.createBiquadFilter();
      wetLP.type = 'lowpass';
      wetLP.frequency.value = 6400;
      wetLP.Q.value = 0.7;

      var wetGain = ctx.createGain();
      wetGain.gain.value = 0.21; // 严格克制在 18%-24% 之间

      var masterGain = ctx.createGain();
      masterGain.gain.value = state.enabled ? state.volume : 0;

      var compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -10;
      compressor.knee.value = 24;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.018;
      compressor.release.value = 0.24;

      dryBus.connect(masterGain);
      reverbSend.connect(convolver);
      convolver.connect(wetHP);
      wetHP.connect(wetLP);
      wetLP.connect(wetGain);
      wetGain.connect(masterGain);

      masterGain.connect(compressor);
      compressor.connect(ctx.destination);

      state.dryBus = dryBus;
      state.reverbSend = reverbSend;
      state.convolver = convolver;
      state.wetGain = wetGain;
      state.masterGain = masterGain;
      state.compressor = compressor;
    }

    if (state.ctx && state.ctx.state === 'suspended') {
      try {
        state.ctx.resume();
      } catch (_resumeErr) {
        // Will resume on next user gesture
      }
    }
    return state.ctx;
  }

  /* ── 5. Home Dual-Realm Ambient Soundscape & Silence Principle ──────── */

  function ensureAmbientBed() {
    var ctx = ensureContext(true);
    if (!ctx || state.ambient.built) return;

    if (global.SNC_BGM_PACKS && typeof global.SNC_BGM_PACKS.createEngine === 'function') {
      try {
        var bgmEngine = global.SNC_BGM_PACKS.createEngine(ctx, state.dryBus, state.reverbSend, {
          whiteNoiseBuf: state.whiteNoiseBuf,
          pinkNoiseBuf: state.pinkNoiseBuf
        });
        bgmEngine.setRealmMix(clamp(state.realmMix, 0, 1));
        bgmEngine.setPreset(state.bgmPreset);
        bgmEngine.setActive(state.enabled && !state.workspaceMode && state.bgmPreset !== 0, 0.55);
        state.ambient.bgmEngine = bgmEngine;
        state.ambient.built = true;
        return;
      } catch (_bgmErr) {
        // Fallback to legacy bed below if pack engine fails
      }
    }

    var ambMaster = ctx.createGain();
    ambMaster.gain.value = 0.0001;

    var surfaceGain = ctx.createGain();
    var innerGain = ctx.createGain();

    // 表世界底噪：柔和 D5/A5 玻璃空气微光（极低电平，仅烘托首页空间感）
    var sFilter = ctx.createBiquadFilter();
    sFilter.type = 'lowpass';
    sFilter.frequency.value = 1480;
    sFilter.Q.value = 0.6;

    var sOsc1 = ctx.createOscillator();
    sOsc1.type = 'sine';
    sOsc1.frequency.value = 293.66; // D4

    var sOsc2 = ctx.createOscillator();
    sOsc2.type = 'triangle';
    sOsc2.frequency.value = 440.00; // A4

    var sSubGain = ctx.createGain();
    sSubGain.gain.value = 0.36;

    sOsc1.connect(sFilter);
    sOsc2.connect(sSubGain);
    sSubGain.connect(sFilter);
    sFilter.connect(surfaceGain);

    // 里世界底噪：深空 C3/G3 温润玄玉低频共鸣
    var iFilter = ctx.createBiquadFilter();
    iFilter.type = 'lowpass';
    iFilter.frequency.value = 460;
    iFilter.Q.value = 0.9;

    var iOsc1 = ctx.createOscillator();
    iOsc1.type = 'sine';
    iOsc1.frequency.value = 130.81; // C3

    var iOsc2 = ctx.createOscillator();
    iOsc2.type = 'sine';
    iOsc2.frequency.value = 196.00; // G3

    var iSubGain = ctx.createGain();
    iSubGain.gain.value = 0.42;

    iOsc1.connect(iFilter);
    iOsc2.connect(iSubGain);
    iSubGain.connect(iFilter);
    iFilter.connect(innerGain);

    // 极慢呼吸 LFO 调制滤波器，避免静态死板
    var lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.14;
    var lfoDepthS = ctx.createGain();
    lfoDepthS.gain.value = 180;
    var lfoDepthI = ctx.createGain();
    lfoDepthI.gain.value = 65;
    lfo.connect(lfoDepthS);
    lfo.connect(lfoDepthI);
    lfoDepthS.connect(sFilter.frequency);
    lfoDepthI.connect(iFilter.frequency);

    surfaceGain.connect(ambMaster);
    innerGain.connect(ambMaster);
    ambMaster.connect(state.dryBus);
    ambMaster.connect(state.reverbSend);

    var now = ctx.currentTime;
    sOsc1.start(now);
    sOsc2.start(now);
    iOsc1.start(now);
    iOsc2.start(now);
    lfo.start(now);

    state.ambient.built = true;
    state.ambient.master = ambMaster;
    state.ambient.surfaceGain = surfaceGain;
    state.ambient.innerGain = innerGain;
    state.ambient.nodes = [sOsc1, sOsc2, iOsc1, iOsc2, lfo];

    updateAmbientMix(0.08);
    updateAmbientMaster(state.workspaceMode ? 0.05 : 0.6);
  }

  function updateAmbientMix(rampSec) {
    if (!state.ambient.built || !state.ctx) return;
    if (state.ambient.bgmEngine) {
      state.ambient.bgmEngine.setRealmMix(clamp(state.realmMix, 0, 1));
      return;
    }
    var now = state.ctx.currentTime;
    var rb = clamp(state.realmMix, 0, 1);
    var dur = Math.max(0.04, rampSec || 0.25);

    // 等功率交叉淡化（Equal-Power Crossfade）
    var sTarget = Math.max(ENV_FLOOR, Math.cos(rb * Math.PI * 0.5) * 0.036);
    var iTarget = Math.max(ENV_FLOOR, Math.sin(rb * Math.PI * 0.5) * 0.048);

    state.ambient.surfaceGain.gain.cancelScheduledValues(now);
    state.ambient.surfaceGain.gain.setTargetAtTime(sTarget, now, dur * 0.35);

    state.ambient.innerGain.gain.cancelScheduledValues(now);
    state.ambient.innerGain.gain.setTargetAtTime(iTarget, now, dur * 0.35);
  }

  function updateAmbientMaster(fadeSec) {
    if (!state.ambient.built || !state.ctx) return;
    if (state.ambient.bgmEngine) {
      state.ambient.bgmEngine.setActive(state.enabled && !state.workspaceMode && state.bgmPreset !== 0, fadeSec || 0.45);
      return;
    }
    var now = state.ctx.currentTime;
    var g = state.ambient.master.gain;
    g.cancelScheduledValues(now);

    var cur = Math.max(ENV_FLOOR, g.value);
    g.setValueAtTime(cur, now);

    if (state.workspaceMode || !state.enabled) {
      // 静默创作原则：450ms 内指数淡出归零
      var outDur = fadeSec || 0.45;
      g.exponentialRampToValueAtTime(ENV_FLOOR, now + outDur);
      g.linearRampToValueAtTime(0, now + outDur + 0.015);
    } else {
      var inDur = fadeSec || 0.55;
      g.exponentialRampToValueAtTime(1.0, now + inDur);
    }
  }

  /* ── 6. Synthesis Primitives (Panning, Detune, Anti-Click Envelopes) ── */

  function humanize(freq, pct) {
    var range = pct || 0.004; // ±0.4% 微小音高人性化抖动
    return freq * (1 + (Math.random() * 2 - 1) * range);
  }

  function resolvePan(opts) {
    if (!opts) return 0;
    if (typeof opts.pan === 'number' && !isNaN(opts.pan)) {
      return clamp(opts.pan, -0.85, 0.85);
    }
    if (typeof opts.x === 'number' && !isNaN(opts.x)) {
      var raw = opts.x;
      if (raw >= -1 && raw <= 1) {
        return clamp(raw * 0.82, -0.82, 0.82);
      }
      var w = (global.innerWidth && global.innerWidth > 0) ? global.innerWidth : 1440;
      var norm = (raw / w) * 2 - 1;
      return clamp(norm * 0.82, -0.82, 0.82);
    }
    return 0;
  }

  function createVoiceOut(ctx, panVal, wetAmount, ttlSec) {
    var outGain = ctx.createGain();
    outGain.gain.value = 1;

    var panner = null;
    var tailNode = outGain;
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = clamp(panVal || 0, -0.9, 0.9);
      outGain.connect(panner);
      tailNode = panner;
    }

    tailNode.connect(state.dryBus);

    var send = null;
    var sendLevel = (typeof wetAmount === 'number') ? wetAmount : 1.0;
    if (sendLevel > 0) {
      send = ctx.createGain();
      send.gain.value = sendLevel;
      tailNode.connect(send);
      send.connect(state.reverbSend);
    }

    // Automatic graph cleanup prevents transient node buildup across marathon sessions
    var cleanupMs = Math.max(400, Math.round(((ttlSec || 1.6) + 0.25) * 1000));
    setTimeout(function () {
      try { outGain.disconnect(); } catch (_e) {}
      try { if (panner) panner.disconnect(); } catch (_e) {}
      try { if (send) send.disconnect(); } catch (_e) {}
    }, cleanupMs);

    return outGain;
  }

  /**
   * 防爆音安全指数包络：起音 >= 4ms，衰减至 0.0001 后平滑归零
   */
  function applyEnvelope(gainParam, t0, peak, attack, decay) {
    var atk = Math.max(MIN_ATTACK, attack);
    var dec = Math.max(0.014, decay);
    var safePeak = Math.max(ENV_FLOOR * 2, peak);

    gainParam.setValueAtTime(ENV_FLOOR, t0);
    gainParam.exponentialRampToValueAtTime(safePeak, t0 + atk);
    gainParam.exponentialRampToValueAtTime(ENV_FLOOR, t0 + atk + dec);
    gainParam.linearRampToValueAtTime(0, t0 + atk + dec + 0.008);
    return t0 + atk + dec + 0.018;
  }

  /**
   * 播放单个物理模态正弦/三角振子
   */
  function triggerTone(ctx, dest, opts) {
    var t0 = opts.time || ctx.currentTime;
    var freq = opts.humanize === false ? opts.freq : humanize(opts.freq, opts.detunePct || 0.004);
    var osc = ctx.createOscillator();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);

    if (opts.freqEnd && opts.freqEnd !== opts.freq) {
      var slideDur = opts.slideDur || (opts.decay || 0.12);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.freqEnd), t0 + slideDur);
    }

    var env = ctx.createGain();
    var stopAt = applyEnvelope(env.gain, t0, opts.gain || 0.12, opts.attack || 0.005, opts.decay || 0.18);

    if (opts.filterFreq) {
      var flt = ctx.createBiquadFilter();
      flt.type = opts.filterType || 'lowpass';
      flt.frequency.setValueAtTime(opts.filterFreq, t0);
      if (opts.filterEnd) {
        flt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterEnd), t0 + (opts.decay || 0.2));
      }
      flt.Q.value = opts.filterQ || 0.8;
      osc.connect(flt);
      flt.connect(env);
    } else {
      osc.connect(env);
    }

    env.connect(dest);
    osc.start(t0);
    osc.stop(stopAt);
  }

  /**
   * 播放过滤噪声瞬态 / 气流扫频
   */
  function triggerNoise(ctx, dest, opts) {
    var t0 = opts.time || ctx.currentTime;
    var buf = opts.color === 'white' ? state.whiteNoiseBuf : state.pinkNoiseBuf;
    if (!buf) return;

    var src = ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    var flt = ctx.createBiquadFilter();
    flt.type = opts.filterType || 'bandpass';
    flt.Q.value = opts.Q || 1.2;
    flt.frequency.setValueAtTime(Math.max(40, opts.freqStart || 1200), t0);

    var dur = Math.max(0.012, opts.decay || 0.15);
    if (opts.freqEnd && opts.freqEnd !== opts.freqStart) {
      flt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqEnd), t0 + dur);
    }

    var env = ctx.createGain();
    var stopAt = applyEnvelope(env.gain, t0, opts.gain || 0.06, opts.attack || 0.005, dur);

    src.connect(flt);
    flt.connect(env);
    env.connect(dest);

    var offset = Math.random() * 1.4;
    src.start(t0, offset);
    src.stop(stopAt);
  }

  /**
   * 物理模态合成：水晶晶柱 (Surface) 或 古玉编磬 (Inner)
   */
  function triggerModalVoice(ctx, dest, baseFreq, isInner, gain, decay, time) {
    var ratios = isInner ? BIANQING_RATIOS : CRYSTAL_RATIOS;
    var amps = isInner ? [1.0, 0.30, 0.11] : [1.0, 0.28, 0.09];
    var decays = isInner ? [1.0, 0.56, 0.30] : [1.0, 0.62, 0.36];
    var f0 = humanize(baseFreq, 0.004);
    var t0 = time || ctx.currentTime;

    for (var i = 0; i < ratios.length; i++) {
      var pf = f0 * ratios[i];
      if (pf > 14000) continue; // 避免高频奈奎斯特混叠
      triggerTone(ctx, dest, {
        time: t0,
        freq: pf,
        humanize: false,
        type: 'sine',
        gain: gain * amps[i],
        attack: i === 0 ? 0.005 : 0.004,
        decay: decay * decays[i]
      });
    }
  }

  function isInnerActive(opts) {
    if (opts && typeof opts.isInner === 'boolean') return opts.isInner;
    return state.realmMix >= 0.5;
  }

  function shouldThrottle(key) {
    var limit = THROTTLE_MS[key];
    if (!limit) return false;
    var nowMs = Date.now();
    var prev = state.lastPlayTs[key] || 0;
    if (nowMs - prev < limit) return true;
    state.lastPlayTs[key] = nowMs;
    return false;
  }

  /* ── 7. Bespoke Acoustic Event Library ──────────────────────────────── */

  var EVENTS = {
    // 1) 高密度苹果琉璃微叩：双非谐波模态正弦 + 12ms 过滤晶石/木质瞬态
    'ui.click': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.45);
      var base = inner ? 920 : 1280;

      triggerTone(ctx, out, { time: t, freq: base, gain: 0.11, attack: 0.004, decay: 0.042 });
      triggerTone(ctx, out, { time: t, freq: base * 2.34, gain: 0.048, attack: 0.004, decay: 0.026 });
      triggerNoise(ctx, out, {
        time: t, color: 'white', filterType: 'bandpass',
        freqStart: inner ? 2400 : 3400, freqEnd: inner ? 1500 : 2100,
        Q: 2.2, gain: 0.055, attack: 0.004, decay: 0.012
      });
    },

    // 2) 液态水滴滑落音（opts.on 控制上行/下行丝滑音高滑移 + 柔润共鸣）
    'ui.toggle': function (ctx, opts) {
      var t = ctx.currentTime;
      var on = !(opts && opts.on === false);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.72);
      var fStart = on ? 520 : 840;
      var fEnd = on ? 960 : 480;

      triggerTone(ctx, out, {
        time: t, freq: fStart, freqEnd: fEnd, slideDur: 0.085,
        gain: 0.125, attack: 0.006, decay: 0.115
      });
      // 水滴尾部轻盈泛音泡
      triggerTone(ctx, out, {
        time: t + 0.028, freq: on ? 1318.51 : 739.99,
        gain: 0.042, attack: 0.006, decay: 0.13
      });
      triggerNoise(ctx, out, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: on ? 1400 : 2200, freqEnd: on ? 2600 : 1100,
        Q: 1.6, gain: 0.028, attack: 0.005, decay: 0.032
      });
    },

    // 分段控件切换（基于液态水滴微调，更敏捷轻巧）
    'ui.seg': function (ctx, opts) {
      var t = ctx.currentTime;
      var dir = (opts && opts.on === false) ? -1 : 1;
      var out = createVoiceOut(ctx, resolvePan(opts), 0.62);
      var base = isInnerActive(opts) ? 620 : 780;

      triggerTone(ctx, out, {
        time: t, freq: base, freqEnd: base * (dir > 0 ? 1.38 : 0.76), slideDur: 0.068,
        gain: 0.105, attack: 0.005, decay: 0.088
      });
      triggerTone(ctx, out, {
        time: t + 0.015, freq: base * (dir > 0 ? 2.15 : 1.5),
        gain: 0.032, attack: 0.005, decay: 0.065
      });
    },

    // 3) 星盘刻度微棘轮（画布缩放/滑杆微调，极轻柔低音量，45ms 节流）
    'ui.tick': function (ctx, opts) {
      var t = ctx.currentTime;
      var out = createVoiceOut(ctx, resolvePan(opts), 0.25);
      var pitch = (opts && opts.pitch) ? clamp(opts.pitch, 0.7, 1.5) : 1;

      triggerTone(ctx, out, {
        time: t, freq: 1860 * pitch, gain: 0.034, attack: 0.004, decay: 0.018
      });
      triggerNoise(ctx, out, {
        time: t, color: 'white', filterType: 'bandpass',
        freqStart: 4200 * pitch, Q: 3.4, gain: 0.024, attack: 0.004, decay: 0.010
      });
    },

    // 4) 毛玻璃浮岛滑开 / 收合（低 Q 粉红噪声气流扫频 + 极淡水晶谐波尾韵）
    'dock.open': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.85);

      triggerNoise(ctx, out, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: 320, freqEnd: 1850, Q: 0.75,
        gain: 0.068, attack: 0.018, decay: 0.19
      });
      triggerModalVoice(ctx, out, inner ? 587.33 : 880.00, inner, 0.042, 0.28, t + 0.035);
    },

    'dock.close': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.75);

      triggerNoise(ctx, out, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: 1680, freqEnd: 290, Q: 0.75,
        gain: 0.062, attack: 0.014, decay: 0.165
      });
      triggerModalVoice(ctx, out, inner ? 440.00 : 659.25, inner, 0.034, 0.21, t + 0.015);
    },

    // 5) 工作台 / 弹窗凝结与退散
    'modal.open': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.95);
      var notes = inner ? [392.00, 587.33] : [587.33, 880.00];

      triggerNoise(ctx, out, {
        time: t, color: 'pink', filterType: 'lowpass',
        freqStart: 260, freqEnd: 1600, Q: 0.7,
        gain: 0.055, attack: 0.025, decay: 0.24
      });
      triggerModalVoice(ctx, out, notes[0], inner, 0.068, 0.38, t + 0.01);
      triggerModalVoice(ctx, out, notes[1], inner, 0.058, 0.46, t + 0.075);
    },

    'modal.close': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.85);
      var notes = inner ? [523.25, 329.63] : [880.00, 587.33];

      triggerNoise(ctx, out, {
        time: t, color: 'pink', filterType: 'lowpass',
        freqStart: 1350, freqEnd: 240, Q: 0.7,
        gain: 0.048, attack: 0.012, decay: 0.19
      });
      triggerModalVoice(ctx, out, notes[0], inner, 0.052, 0.24, t);
      triggerModalVoice(ctx, out, notes[1], inner, 0.048, 0.30, t + 0.055);
    },

    // 6) 顶舱「表/里翻转星徽」专属标志音效
    'realm.flip': function (ctx, opts) {
      var t = ctx.currentTime;
      var toInner = (opts && typeof opts.toInner === 'boolean') ? opts.toInner : !isInnerActive();
      var basePan = resolvePan(opts);

      if (!toInner) {
        // 翻至表世界：清透 Lydian 晶柱折射三连散音 + 空气微亮扫频
        var airOut = createVoiceOut(ctx, basePan, 1.0);
        triggerNoise(ctx, airOut, {
          time: t, color: 'pink', filterType: 'bandpass',
          freqStart: 620, freqEnd: 3600, Q: 0.9,
          gain: 0.065, attack: 0.03, decay: 0.34
        });

        var triad = [739.99, 987.77, 1318.51]; // F#5 -> B5 -> E6 (Lydian shimmer)
        var pans = [-0.26, 0.0, 0.28];
        for (var i = 0; i < triad.length; i++) {
          var vOut = createVoiceOut(ctx, clamp(basePan + pans[i], -0.82, 0.82), 1.15);
          triggerModalVoice(ctx, vOut, triad[i], false, 0.088 - i * 0.01, 0.62 + i * 0.14, t + i * 0.068);
        }
      } else {
        // 翻至里世界：温润古玉编磬 (1.0 + 2.756 + 5.404) 沉稳下行共鸣
        var bedOut = createVoiceOut(ctx, basePan, 1.0);
        triggerNoise(ctx, bedOut, {
          time: t, color: 'pink', filterType: 'lowpass',
          freqStart: 1400, freqEnd: 260, Q: 0.8,
          gain: 0.065, attack: 0.025, decay: 0.40
        });
        // 深邃丝绒低频底座
        triggerTone(ctx, bedOut, {
          time: t + 0.04, freq: 130.81, freqEnd: 98.0, slideDur: 0.45,
          type: 'sine', gain: 0.11, attack: 0.03, decay: 0.65
        });

        var stones = [587.33, 440.00, 329.63]; // 五声羽调沉稳下行
        var sPans = [0.22, -0.18, 0.0];
        for (var j = 0; j < stones.length; j++) {
          var jOut = createVoiceOut(ctx, clamp(basePan + sPans[j], -0.82, 0.82), 1.2);
          triggerModalVoice(ctx, jOut, stones[j], true, 0.095 - j * 0.008, 0.78 + j * 0.18, t + j * 0.095);
        }
      }
    },

    // 7) 3 幕穿膜入界电影级音效 (portal.enterCanvas / realm.enterCanvas)
    'portal.enterCanvas': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var centerOut = createVoiceOut(ctx, 0, 1.0);

      // 第①幕 (0ms)：低频吸气风场
      triggerNoise(ctx, centerOut, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: 160, freqEnd: 1320, Q: 0.85,
        gain: 0.115, attack: 0.14, decay: 0.24
      });

      // 第②幕 (240ms)：112Hz -> 38Hz 丝绒 Sub 过膜低频脉冲
      var subOut = createVoiceOut(ctx, 0, 0.35);
      triggerTone(ctx, subOut, {
        time: t + 0.24, freq: 112, freqEnd: 38, slideDur: 0.26,
        humanize: false, type: 'sine', gain: 0.26, attack: 0.012, decay: 0.38
      });
      // 过膜瞬间微弱丝绸破水声
      triggerNoise(ctx, centerOut, {
        time: t + 0.24, color: 'pink', filterType: 'bandpass',
        freqStart: 2200, freqEnd: 460, Q: 1.1,
        gain: 0.085, attack: 0.008, decay: 0.22
      });

      // 第③幕 (280–520ms)：5 颗碎晶泛音在立体声左右穿梭散开
      var scale = inner ? SCALE_INNER : SCALE_SURFACE;
      var indices = inner ? [4, 6, 8, 9, 11] : [2, 4, 6, 8, 10];
      var stereoArc = [-0.68, 0.56, -0.40, 0.64, 0.0];
      for (var i = 0; i < 5; i++) {
        var tNote = t + 0.28 + i * 0.058;
        var pOut = createVoiceOut(ctx, stereoArc[i], 1.25);
        triggerModalVoice(ctx, pOut, scale[indices[i]], inner, 0.072 - i * 0.006, 0.52 + i * 0.08, tNote);
      }
    },

    // 穿膜返乡 (portal.returnHome / realm.returnHome)
    'portal.returnHome': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var centerOut = createVoiceOut(ctx, 0, 1.05);

      // 轻柔回流风场
      triggerNoise(ctx, centerOut, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: 1200, freqEnd: 240, Q: 0.85,
        gain: 0.09, attack: 0.08, decay: 0.30
      });
      // 温暖低频托举 (52Hz -> 96Hz -> 64Hz 柔滑回落)
      var subOut = createVoiceOut(ctx, 0, 0.4);
      triggerTone(ctx, subOut, {
        time: t + 0.12, freq: 62, freqEnd: 94, slideDur: 0.22,
        humanize: false, type: 'sine', gain: 0.18, attack: 0.03, decay: 0.36
      });

      // 5 颗星尘泛音由外向中心聚拢
      var scale = inner ? SCALE_INNER : SCALE_SURFACE;
      var indices = inner ? [9, 7, 6, 4, 3] : [9, 7, 5, 4, 0];
      var stereoIn = [0.64, -0.58, 0.34, -0.26, 0.0];
      for (var i = 0; i < 5; i++) {
        var pOut = createVoiceOut(ctx, stereoIn[i], 1.2);
        triggerModalVoice(ctx, pOut, scale[indices[i]], inner, 0.064, 0.56, t + 0.14 + i * 0.062);
      }
    },

    // 8) 选卡与磁吸对齐的玉质轻响
    'node.select': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.7);
      var freq = inner ? 523.25 : 739.99;

      triggerModalVoice(ctx, out, freq, true, 0.078, 0.14, t);
      triggerNoise(ctx, out, {
        time: t, color: 'white', filterType: 'bandpass',
        freqStart: 2600, Q: 2.5, gain: 0.026, attack: 0.004, decay: 0.011
      });
    },

    'node.snap': function (ctx, opts) {
      if (global.SNC_METALLOPHONE_PACK && typeof global.SNC_METALLOPHONE_PACK.playRaw === 'function') {
        global.SNC_METALLOPHONE_PACK.playRaw('snapLock', opts);
        return;
      }
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.65);
      var base = inner ? 440.00 : 659.25;

      // 磁吸先轻触后咬合的双脉冲玉质回弹
      triggerTone(ctx, out, { time: t, freq: base, gain: 0.065, attack: 0.004, decay: 0.045 });
      triggerModalVoice(ctx, out, base * 1.498, true, 0.082, 0.125, t + 0.022);
    },

    'canvas.zoom': function (ctx, opts) {
      if (global.SNC_METALLOPHONE_PACK && typeof global.SNC_METALLOPHONE_PACK.playRaw === 'function') {
        global.SNC_METALLOPHONE_PACK.playRaw('zoomRatchet', opts);
        return;
      }
      EVENTS['ui.tick'](ctx, opts);
    },

    'zoom.tick': function (ctx, opts) {
      EVENTS['canvas.zoom'](ctx, opts);
    },

    // 9) 星轨光纤咬合：纯五度泛音双音程 + 微光晶锁瞬态
    'wire.connect': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 0.95);
      var root = inner ? 440.00 : 587.33;
      var fifth = root * 1.4983; // 十二平均律纯五度

      triggerModalVoice(ctx, out, root, inner, 0.075, 0.34, t);
      triggerModalVoice(ctx, out, fifth, inner, 0.072, 0.42, t + 0.048);
      triggerNoise(ctx, out, {
        time: t + 0.044, color: 'white', filterType: 'bandpass',
        freqStart: 3800, freqEnd: 5600, Q: 2.8,
        gain: 0.024, attack: 0.004, decay: 0.022
      });
    },

    // 10) AI 发起生成：温润星璇低频蓄力（三角波低通 + 隐约星辉泛音）
    'gen.start': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 1.15);

      triggerTone(ctx, out, {
        time: t, freq: inner ? 146.83 : 196.00, freqEnd: inner ? 220.00 : 293.66,
        slideDur: 0.52, type: 'triangle',
        filterType: 'lowpass', filterFreq: 320, filterEnd: 960, filterQ: 1.4,
        gain: 0.13, attack: 0.12, decay: 0.58
      });
      // 隐约星辉双泛音
      triggerTone(ctx, out, {
        time: t + 0.09, freq: inner ? 783.99 : 1174.66,
        type: 'sine', gain: 0.036, attack: 0.08, decay: 0.52
      });
      triggerTone(ctx, out, {
        time: t + 0.18, freq: inner ? 1046.50 : 1479.98,
        type: 'sine', gain: 0.028, attack: 0.09, decay: 0.58
      });
    },

    // 11) 出图散雾启牌星铃琶音（支持 opts.batchIndex 阶梯上行如风铃奏鸣）
    'gen.reveal': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var scale = inner ? SCALE_INNER : SCALE_SURFACE;
      var batch = (opts && typeof opts.batchIndex === 'number' && !isNaN(opts.batchIndex))
        ? Math.max(0, Math.floor(opts.batchIndex))
        : 0;

      // batchIndex 逐阶攀升，超过音阶长度则温和回绕高八度感
      var rootIdx = batch % 7;
      var chord = [
        scale[rootIdx],
        scale[Math.min(scale.length - 1, rootIdx + 2)],
        scale[Math.min(scale.length - 1, rootIdx + 4)]
      ];
      var basePan = resolvePan(opts);

      // 散雾轻拂气流
      var mistOut = createVoiceOut(ctx, basePan, 1.0);
      triggerNoise(ctx, mistOut, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: 900, freqEnd: 2800, Q: 0.85,
        gain: 0.042, attack: 0.02, decay: 0.26
      });

      // 三音星铃风铃琶音
      for (var i = 0; i < chord.length; i++) {
        var notePan = clamp(basePan + (i - 1) * 0.20, -0.82, 0.82);
        var vOut = createVoiceOut(ctx, notePan, 1.25);
        triggerModalVoice(ctx, vOut, chord[i], inner, 0.078 - i * 0.008, 0.62 + i * 0.12, t + i * 0.056);
      }
    },

    // 12) 克制柔和的温润下行双音（不刺耳、不吓人）
    'gen.error': function (ctx, opts) {
      var t = ctx.currentTime;
      var out = createVoiceOut(ctx, resolvePan(opts), 0.78);

      triggerTone(ctx, out, {
        time: t, freq: 392.00, type: 'triangle',
        filterType: 'lowpass', filterFreq: 980,
        gain: 0.095, attack: 0.012, decay: 0.24
      });
      triggerTone(ctx, out, {
        time: t + 0.105, freq: 311.13, type: 'triangle',
        filterType: 'lowpass', filterFreq: 760,
        gain: 0.09, attack: 0.012, decay: 0.34
      });
    },

    'action.cancel': function (ctx, opts) {
      var t = ctx.currentTime;
      var out = createVoiceOut(ctx, resolvePan(opts), 0.68);

      triggerTone(ctx, out, {
        time: t, freq: 440.00, type: 'sine',
        gain: 0.072, attack: 0.008, decay: 0.14
      });
      triggerTone(ctx, out, {
        time: t + 0.072, freq: 349.23, type: 'sine',
        gain: 0.068, attack: 0.008, decay: 0.21
      });
    },

    // 13) 切换三套视觉皮肤或 5 套博物馆色盘时的微光定音
    'skin.switch': function (ctx, opts) {
      var t = ctx.currentTime;
      var inner = isInnerActive(opts);
      var out = createVoiceOut(ctx, resolvePan(opts), 1.1);

      var paletteOffsets = {
        obsidian: 0,
        bronze: 1,
        cobalt: 2,
        basalt: 3,
        inkslate: 4,
        original: 0,
        celadon: 1,
        parchment: 2,
        dunhuang: 3,
        jade: 4,
        frost: 2
      };
      var idx = 0;
      if (opts && typeof opts.palette === 'string' && paletteOffsets[opts.palette] !== undefined) {
        idx = paletteOffsets[opts.palette];
      } else if (opts && typeof opts.index === 'number') {
        idx = Math.abs(Math.floor(opts.index)) % 6;
      }

      var scale = inner ? SCALE_INNER : SCALE_SURFACE;
      var f1 = scale[idx + 2];
      var f2 = scale[Math.min(scale.length - 1, idx + 5)];

      triggerModalVoice(ctx, out, f1, inner, 0.068, 0.44, t);
      triggerModalVoice(ctx, out, f2, inner, 0.056, 0.56, t + 0.065);
    }
  };

  // 向下兼容旧事件别名与卡片悬停路由
  EVENTS['realm.enterCanvas'] = EVENTS['portal.enterCanvas'];
  EVENTS['realm.returnHome'] = EVENTS['portal.returnHome'];
  EVENTS['card.hover'] = function (_ctx, opts) {
    api.playCardHover(opts.cardIdx || 0, opts.x || 0, opts.isInner, opts.customDecay);
  };

  /* ── 8. Change Broadcast & Gesture Auto-Unlock ──────────────────────── */

  function emitChange() {
    var payload = {
      enabled: state.enabled,
      volume: state.volume,
      bgmPreset: state.bgmPreset,
      realmMix: state.realmMix,
      workspaceMode: state.workspaceMode
    };

    for (var i = 0; i < state.listeners.length; i++) {
      try {
        state.listeners[i](payload);
      } catch (_cbErr) {
        // Protect other listeners
      }
    }

    try {
      var evt;
      if (typeof global.CustomEvent === 'function') {
        evt = new global.CustomEvent(CHANGE_EVENT, { detail: payload });
      } else if (document.createEvent) {
        evt = document.createEvent('CustomEvent');
        evt.initCustomEvent(CHANGE_EVENT, false, false, payload);
      }
      if (evt && global.dispatchEvent) global.dispatchEvent(evt);
    } catch (_evtErr) {
      // Ignore non-DOM environment
    }
  }

  function applyMasterGain(rampSec) {
    if (!state.masterGain || !state.ctx) return;
    var now = state.ctx.currentTime;
    var g = state.masterGain.gain;
    var target = state.enabled ? state.volume : 0;
    g.cancelScheduledValues(now);
    g.setTargetAtTime(target, now, Math.max(0.012, (rampSec || 0.04) * 0.35));
  }

  function bindAutoUnlock() {
    if (!global.addEventListener) return;
    var events = ['pointerdown', 'keydown', 'touchstart'];
    var unlock = function () {
      if (state.enabled) {
        ensureContext(true);
        if (!state.workspaceMode) ensureAmbientBed();
      }
      for (var i = 0; i < events.length; i++) {
        global.removeEventListener(events[i], unlock, true);
      }
    };
    for (var i = 0; i < events.length; i++) {
      global.addEventListener(events[i], unlock, true);
    }
  }

  /* ── 9. Public Backward-Compatible API ──────────────────────────────── */

  var api = {
    __engine: 'snc-liquid-glass-v2',

    isEnabled: function () {
      return state.enabled;
    },

    setEnabled: function (on) {
      var next = !!on;
      if (state.enabled === next) return state.enabled;
      state.enabled = next;
      writeStorage(KEY_ENABLED, next ? '1' : '0');

      if (next) {
        ensureContext(true);
        if (!state.workspaceMode) ensureAmbientBed();
      }
      applyMasterGain(0.06);
      updateAmbientMaster(next ? 0.45 : 0.25);
      emitChange();
      return state.enabled;
    },

    toggle: function () {
      return api.setEnabled(!state.enabled);
    },

    getVolume: function () {
      return state.volume;
    },

    setVolume: function (v) {
      var n = parseFloat(v);
      if (isNaN(n)) return state.volume;
      state.volume = clamp(n, 0, 1);
      writeStorage(KEY_VOLUME, state.volume.toFixed(3));
      applyMasterGain(0.04);
      emitChange();
      return state.volume;
    },

    getBgmPresets: function () {
      return (global.SNC_BGM_PACKS && Array.isArray(global.SNC_BGM_PACKS.presets))
        ? global.SNC_BGM_PACKS.presets.slice()
        : [];
    },

    getBgmPreset: function () {
      return state.bgmPreset;
    },

    setBgmPreset: function (idOrKey) {
      var presets = (global.SNC_BGM_PACKS && Array.isArray(global.SNC_BGM_PACKS.presets))
        ? global.SNC_BGM_PACKS.presets
        : [];
      var nextId = -1;
      if (typeof idOrKey === 'number' && !isNaN(idOrKey)) {
        var r = Math.round(idOrKey);
        if (r >= 0 && r <= 3) nextId = r;
      } else if (typeof idOrKey === 'string') {
        var s = idOrKey.trim().toLowerCase();
        if (s === 'off') nextId = 0;
        else if (s === 'kyoto-guqin' || s === 'guqin') nextId = 3;
        for (var i = 0; i < presets.length && nextId === -1; i++) {
          if (presets[i].key === s || String(presets[i].id) === s) {
            nextId = presets[i].id;
            break;
          }
        }
        if (nextId === -1 && (s === '0' || s === '1' || s === '2' || s === '3')) {
          nextId = Number(s);
        }
      }
      if (nextId === -1) return state.bgmPreset;

      state.bgmPreset = nextId;
      writeStorage(KEY_BGM, String(nextId));
      // 方案 5（0=绝对静谧展厅）也主动开启交互微声景开关，仅停驻常驻 BGM
      if (!state.enabled) {
        state.enabled = true;
        writeStorage(KEY_ENABLED, '1');
      }

      var ctx = ensureContext(true);
      if (ctx) {
        applyMasterGain(0.06);
        if (!state.workspaceMode) ensureAmbientBed();
      }
      if (state.ambient.bgmEngine) {
        state.ambient.bgmEngine.setPreset(nextId);
        state.ambient.bgmEngine.setActive(state.enabled && !state.workspaceMode && nextId !== 0, 0.45);
      }
      emitChange();
      return state.bgmPreset;
    },

    /**
     * 同步表/里世界混合比例 (rb: 0 = 表世界 Surface, 1 = 里世界 Inner)
     */
    syncRealmMix: function (rb) {
      var n = parseFloat(rb);
      if (isNaN(n)) return;
      state.realmMix = clamp(n, 0, 1);
      if (state.ambient.built) {
        updateAmbientMix(0.28);
      }
    },

    /**
     * 静默创作模式：进入工作区后 450ms 内指数淡出首页环境底噪归零
     */
    setWorkspaceMode: function (on) {
      var next = !!on;
      if (state.workspaceMode === next) return;
      state.workspaceMode = next;
      if (!next && state.enabled && state.ctx) {
        ensureAmbientBed();
      }
      updateAmbientMaster(next ? 0.45 : 0.60);
      emitChange();
    },

    /**
     * 统一高定交互音效触发入口
     */
    play: function (eventName, opts) {
      if (!state.enabled) return false;
      var fn = EVENTS[eventName];
      if (!fn) return false;
      if (shouldThrottle(eventName)) return false;

      var ctx = ensureContext(true);
      if (!ctx) return false;

      try {
        fn(ctx, opts || {});
        return true;
      } catch (_playErr) {
        return false;
      }
    },

    /**
     * 卡片悬停音阶拨弦（保留原有签名）
     */
    playCardHover: function (cardIdx, panX, isInner, customDecay) {
      if (!state.enabled || shouldThrottle('card.hover')) return;
      var nowMs = Date.now();
      if (cardIdx === state.lastHoverCardId && nowMs - state.lastHoverCardTs < 180) return;
      state.lastHoverCardId = cardIdx;
      state.lastHoverCardTs = nowMs;
      var ctx = ensureContext(true);
      if (!ctx) return;

      var quietGallery = (state.bgmPreset === 0 && !state.workspaceMode);
      var inner = (typeof isInner === 'boolean') ? isInner : (state.realmMix >= 0.5);
      var scale = inner ? SCALE_INNER : SCALE_SURFACE;
      var idx = Math.abs(Math.floor(Number(cardIdx) || 0)) % scale.length;
      var freq = scale[idx];
      var pan = resolvePan({ x: panX });
      var decay = (typeof customDecay === 'number' && customDecay > 0.04)
        ? clamp(customDecay, 0.06, 1.8)
        : (state.workspaceMode ? 0.34 : (inner ? 0.58 : 0.42));
      if (quietGallery) decay *= 1.12;
      var peak = (state.workspaceMode ? 0.036 : 0.068) * (quietGallery ? 1.14 : 1.0);

      var t = ctx.currentTime;
      var out = createVoiceOut(ctx, pan, quietGallery ? 1.05 : 0.95, decay + 0.3);
      triggerModalVoice(ctx, out, freq, inner, peak, decay, t);
      if (quietGallery) {
        // 绝对静谧展厅专属：附加一缕极清透琉璃/古玉高八度微光泽泛音
        triggerTone(ctx, out, { time: t + 0.004, freq: freq * 2.0, gain: peak * 0.14, attack: 0.005, decay: decay * 0.65 });
      }
    },

    /**
     * 电影级表里转场音效（保留原有签名，支持 slowMo 时间延展）
     */
    playTransitionCinema: function (toInner, slowMo) {
      if (!state.enabled) return;
      var ctx = ensureContext(true);
      if (!ctx) return;

      var t = ctx.currentTime;
      var mul = slowMo ? 2.35 : 1.0;
      var inner = !!toInner;
      var centerOut = createVoiceOut(ctx, 0, 1.15);

      // 空气维度折射扫频
      triggerNoise(ctx, centerOut, {
        time: t, color: 'pink', filterType: 'bandpass',
        freqStart: inner ? 1800 : 280, freqEnd: inner ? 240 : 2600,
        Q: 0.9, gain: 0.095, attack: 0.06 * mul, decay: 0.55 * mul
      });

      // 深层引力低音托底
      var subOut = createVoiceOut(ctx, 0, 0.4);
      triggerTone(ctx, subOut, {
        time: t + 0.06 * mul,
        freq: inner ? 110 : 73.42,
        freqEnd: inner ? 55 : 146.83,
        slideDur: 0.52 * mul,
        humanize: false, type: 'sine',
        gain: 0.17, attack: 0.05 * mul, decay: 0.65 * mul
      });

      // 4 音双界星图琶音
      var notes = inner
        ? [587.33, 440.00, 329.63, 261.63]
        : [587.33, 739.99, 987.77, 1318.51];
      var pans = [-0.45, 0.35, -0.22, 0.18];
      for (var i = 0; i < notes.length; i++) {
        var vOut = createVoiceOut(ctx, pans[i], 1.25);
        triggerModalVoice(
          ctx, vOut, notes[i], inner,
          0.082 - i * 0.008, (0.72 + i * 0.14) * mul,
          t + (0.05 + i * 0.105) * mul
        );
      }
    },

    /**
     * 占卜星谕鸣钟（保留原有签名）
     */
    playOracleChime: function (isInner, panCenter) {
      if (!state.enabled) return;
      var ctx = ensureContext(true);
      if (!ctx) return;

      var t = ctx.currentTime;
      var quietGallery = (state.bgmPreset === 0 && !state.workspaceMode);
      var inner = (typeof isInner === 'boolean') ? isInner : (state.realmMix >= 0.5);
      var pan = (typeof panCenter === 'number') ? clamp(panCenter, -0.82, 0.82) : 0;
      var peakMul = quietGallery ? 1.12 : 1.0;
      var decMul = quietGallery ? 1.15 : 1.0;

      // 圣谕双音共鸣：表世界清亮 Lydian 增四度+五度光晕，里世界古玉编磬五度共鸣
      var notes = inner ? [392.00, 587.33, 880.00] : [880.00, 1108.73, 1318.51];
      for (var i = 0; i < notes.length; i++) {
        var p = clamp(pan + (i - 1) * 0.16, -0.82, 0.82);
        var out = createVoiceOut(ctx, p, 1.35);
        triggerModalVoice(ctx, out, notes[i], inner, (0.085 - i * 0.014) * peakMul, (1.05 + i * 0.22) * decMul, t + i * 0.075);
      }
    },

    /**
     * 星盘天文钟轻嘀（保留原有签名；静谧展厅下精雕青铜游标卡隼双层质感）
     */
    playClockTick: function () {
      if (!state.enabled || shouldThrottle('clock.tick')) return;
      var ctx = ensureContext(true);
      if (!ctx) return;

      var t = ctx.currentTime;
      var quietGallery = (state.bgmPreset === 0 && !state.workspaceMode);
      var out = createVoiceOut(ctx, 0, quietGallery ? 0.42 : 0.32);
      triggerTone(ctx, out, { time: t, freq: quietGallery ? 2260 : 2180, gain: quietGallery ? 0.048 : 0.042, attack: 0.004, decay: 0.022 });
      if (quietGallery) {
        triggerTone(ctx, out, { time: t, freq: 640, gain: 0.024, attack: 0.004, decay: 0.014 });
      }
      triggerNoise(ctx, out, {
        time: t, color: 'white', filterType: 'bandpass',
        freqStart: 4800, Q: 3.8, gain: quietGallery ? 0.032 : 0.028, attack: 0.004, decay: 0.011
      });
    },

    /**
     * 供同源音色子包（如天工金石 14 音）共享唯一 AudioContext 与总控音量/静音链路
     */
    getSharedBus: function () {
      return {
        ensureContext: function (allowCreate) { return ensureContext(allowCreate !== false); },
        getDryBus: function () { return state.dryBus; },
        getReverbSend: function () { return state.reverbSend; },
        getNoiseBuffer: function () { return state.whiteNoiseBuf; },
        isEnabled: function () { return state.enabled; },
        getVolume: function () { return state.volume; },
        setEnabled: function (on) { return api.setEnabled(on); },
        setVolume: function (v) { return api.setVolume(v); },
        onChange: function (cb) { return api.onChange(cb); }
      };
    },

    /**
     * 订阅状态变更（返回取消订阅函数）
     */
    onChange: function (cb) {
      if (typeof cb !== 'function') return function () {};
      state.listeners.push(cb);
      return function unsubscribe() {
        var i = state.listeners.indexOf(cb);
        if (i !== -1) state.listeners.splice(i, 1);
      };
    }
  };

  global.SNC_AUDIO = api;
  bindAutoUnlock();
})(typeof window !== 'undefined' ? window : this);

/* ==========================================================================
 * 完整事件测试清单 (DevTools Console 一键逐项试听)
 * ==========================================================================
 * ── 基础交互微触感 ──
 * SNC_AUDIO.play('ui.click', { x: 420 });
 * SNC_AUDIO.play('ui.toggle', { on: true, x: 0.3 });
 * SNC_AUDIO.play('ui.toggle', { on: false, x: 0.3 });
 * SNC_AUDIO.play('ui.seg', { on: true, x: -0.2 });
 * SNC_AUDIO.play('ui.tick', { x: 0, pitch: 1.05 });
 *
 * ── 毛玻璃容器动效 ──
 * SNC_AUDIO.play('dock.open', { x: -0.7 });
 * SNC_AUDIO.play('dock.close', { x: -0.7 });
 * SNC_AUDIO.play('modal.open');
 * SNC_AUDIO.play('modal.close');
 *
 * ── 表里翻转与电影级穿膜 ──
 * SNC_AUDIO.play('realm.flip', { toInner: false });
 * SNC_AUDIO.play('realm.flip', { toInner: true });
 * SNC_AUDIO.play('portal.enterCanvas');         // 兼容 'realm.enterCanvas'
 * SNC_AUDIO.play('portal.returnHome');          // 兼容 'realm.returnHome'
 *
 * ── 无限画布节点与 AI 生成工作流 ──
 * SNC_AUDIO.play('node.select', { x: 640 });
 * SNC_AUDIO.play('node.snap', { x: 640 });
 * SNC_AUDIO.play('wire.connect', { x: 0.25 });
 * SNC_AUDIO.play('gen.start');
 * [0, 1, 2, 3].forEach((i) => setTimeout(() => SNC_AUDIO.play('gen.reveal', { batchIndex: i }), i * 240));
 * SNC_AUDIO.play('gen.error');
 * SNC_AUDIO.play('action.cancel');
 * SNC_AUDIO.play('skin.switch', { palette: 'celadon' });
 *
 * ── 既有向下兼容方法与静默工作区切换 ──
 * SNC_AUDIO.syncRealmMix(0);                    // 0=表世界 / 1=里世界
 * SNC_AUDIO.setWorkspaceMode(true);             // 450ms 指数淡出首页环境底噪
 * SNC_AUDIO.playCardHover(4, 0.35, false);
 * SNC_AUDIO.playTransitionCinema(true, false);
 * SNC_AUDIO.playOracleChime(false, 0);
 * SNC_AUDIO.playClockTick();
 * ========================================================================== */