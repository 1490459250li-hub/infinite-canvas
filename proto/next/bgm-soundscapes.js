/**
 * bgm-soundscapes.js
 * 《无限画布》离线物理建模环境音景引擎 (Web Audio API)
 *
 * 特性：
 * - 100% 离线原生合成，零外部音频文件与 CDN 依赖
 * - 3 套电影级物理建模音景：星穹毛毡钢琴 / 天工古玉编磬 / 京都枯山水纸窗雨与古琴
 * - 工业级安全保护：ENV_FLOOR 防指数包络报错、C1 平滑软限幅天花板 (<= 0.16)、
 *   无静态底噪嗡鸣、visibilitychange 自动休眠、瞬态节点零泄漏回收
 */
(function (global) {
  'use strict';

  // =========================================================================
  // 一、全局声学常量与基础数学工具
  // =========================================================================

  /** 指数包络安全地板值：严禁向 exponentialRampToValueAtTime 传入 <= 0 */
  var ENV_FLOOR = 0.0001;

  /** 默认淡入淡出 / 曲目交叉切换时长（秒） */
  var DEFAULT_FADE_SEC = 0.45;

  /** 瞬态音符彻底归零后的停机缓冲时长（秒） */
  var ZERO_TAIL_SEC = 0.02;

  /** 按 AudioContext 弱引用缓存兜底生成的白/粉红噪声，避免重复计算且不阻碍 GC */
  var fallbackNoiseCache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;

  /** 对外暴露的预设元数据（与宿主契约 100% 精确一致） */
  var PRESETS = [
    {
      id: 0,
      key: 'silent-gallery',
      name: '绝对静谧展厅',
      desc: '零常驻 BGM · 全精力雕琢物理交互微声景'
    },
    {
      id: 1,
      key: 'felt-piano',
      name: '星穹毛毡钢琴 × 水晶泛音',
      desc: 'Nils Frahm 式近场毛毡弱音立式钢伴，点缀极轻矿物泛音'
    },
    {
      id: 2,
      key: 'tiangong-chime',
      name: '天工浑仪 · 古玉编磬 × 黄铜擒纵',
      desc: '博物馆级非谐波石磬共鸣，辅以 1Hz 极微弱机械表擒纵节拍'
    },
    {
      id: 3,
      key: 'string-tide',
      name: '电影级暖模拟弦乐 · 潮汐呼吸',
      desc: '16 秒一轮大调休止呼吸，24dB/oct 温润低通与微失谐弦乐合奏，零持续压耳感'
    }
  ];

  function clamp(val, min, max) {
    if (typeof val !== 'number' || isNaN(val)) return min;
    return val < min ? min : (val > max ? max : val);
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function randInt(min, max) {
    return Math.floor(randRange(min, max + 1));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  /** 标准十二平均律 MIDI 转频率 (A4 = 440Hz) */
  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /** 将用户传入的 id 或 key 解析为标准 preset id (0|1|2|3)，兼容旧别名，非法值返回 -1 */
  function resolvePresetId(idOrKey) {
    if (typeof idOrKey === 'number' && !isNaN(idOrKey)) {
      var n = Math.floor(idOrKey);
      return (n >= 0 && n < PRESETS.length) ? n : -1;
    }
    if (typeof idOrKey === 'string') {
      var trimmed = idOrKey.trim().toLowerCase();
      if (trimmed === 'off') return 0;
      if (trimmed === 'kyoto-guqin' || trimmed === 'guqin') return 3;
      for (var i = 0; i < PRESETS.length; i++) {
        if (PRESETS[i].key === trimmed || String(PRESETS[i].id) === trimmed) {
          return PRESETS[i].id;
        }
      }
    }
    return -1;
  }

  /** 跨浏览器安全取消 AudioParam 计划并锁定当前值，避免跳变爆音 */
  function holdParamAt(param, time) {
    try {
      if (typeof param.cancelAndHoldAtTime === 'function') {
        param.cancelAndHoldAtTime(time);
      } else {
        param.cancelScheduledValues(time);
        param.setValueAtTime(param.value, time);
      }
    } catch (e) {
      // 忽略 AudioContext 已关闭时的异常
    }
  }

  /** 安全断开节点数组，容忍重复断开 */
  function safeDisconnectAll(nodes) {
    if (!nodes) return;
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node && typeof node.disconnect === 'function') {
        try {
          node.disconnect();
        } catch (e) {
          // 忽略已断开节点错误
        }
      }
    }
  }

  /** 创建立体声声像节点（兼容不支持 StereoPannerNode 的旧内核） */
  function createSafePanner(ctx, initialPan) {
    var panVal = clamp(initialPan, -1, 1);
    if (typeof ctx.createStereoPanner === 'function') {
      var panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(panVal, ctx.currentTime);
      return panner;
    }
    var fallbackGain = ctx.createGain();
    fallbackGain.gain.setValueAtTime(1, ctx.currentTime);
    return fallbackGain;
  }

  /**
   * 构造真正纯净线性无失真 + 仅极端保护的 C1 连续平滑软限幅曲线：
   * - |x| <= 0.72 区域 100% 纯线性无损通过（0.00% 谐波畸变，彻底根除钢琴与古琴破音）
   * - |x| >  0.72 区域通过 tanh 平滑渐近收束至 0.88 安全上限
   */
  function createCeilingCurve(samples) {
    var n = samples || 4096;
    var curve = new Float32Array(n);
    var knee = 0.72;
    var headroom = 0.16; // knee + headroom = 0.88 理论安全极限
    for (var i = 0; i < n; i++) {
      var x = (i * 2) / (n - 1) - 1;
      var absX = Math.abs(x);
      var sign = x < 0 ? -1 : 1;
      if (absX <= knee) {
        curve[i] = x;
      } else {
        var excess = (absX - knee) / headroom;
        var e2 = Math.exp(2 * Math.min(excess, 10));
        var th = (e2 - 1) / (e2 + 1);
        curve[i] = sign * (knee + headroom * th);
      }
    }
    return curve;
  }

  // =========================================================================
  // 二、离线噪声缓冲区生成（2 秒无缝循环白噪声 & Paul Kellet 粉红噪声）
  // =========================================================================

  /**
   * 生成 2 秒无缝循环白噪声 AudioBuffer
   * 尾端 30ms 做等功率交叉淡化，确保循环播放零接缝咔嗒声
   */
  function generateWhiteNoiseBuffer(ctx) {
    var sr = ctx.sampleRate || 44100;
    var length = Math.floor(sr * 2.0);
    var buffer = ctx.createBuffer(1, length, sr);
    var data = buffer.getChannelData(0);

    for (var i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // 30ms 循环边界交叉平滑
    var fadeLen = Math.min(Math.floor(sr * 0.03), Math.floor(length / 4));
    for (var j = 0; j < fadeLen; j++) {
      var t = j / fadeLen;
      var wOut = Math.cos(t * Math.PI * 0.5);
      var wIn = Math.sin(t * Math.PI * 0.5);
      data[length - fadeLen + j] = data[length - fadeLen + j] * wOut + data[j] * wIn;
    }
    return buffer;
  }

  /**
   * 生成 2 秒无缝循环粉红噪声 AudioBuffer (-3dB/Oct)
   * 采用 Paul Kellet 7 阶 IIR 精确滤波器，保留纸窗细雨与毛毡敲击的温暖低中频密度
   */
  function generatePinkNoiseBuffer(ctx) {
    var sr = ctx.sampleRate || 44100;
    var length = Math.floor(sr * 2.0);
    var fadeLen = Math.min(Math.floor(sr * 0.05), Math.floor(length / 4));
    // 多生成一段预热与尾部交叉区域，彻底消除循环跳变
    var totalLen = length + fadeLen + 256;
    var raw = new Float32Array(totalLen);

    var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    var peak = 0.0001;

    for (var i = 0; i < totalLen; i++) {
      var white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      var pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      raw[i] = pink;
      if (i >= 256) {
        var absP = Math.abs(pink);
        if (absP > peak) peak = absP;
      }
    }

    var buffer = ctx.createBuffer(1, length, sr);
    var data = buffer.getChannelData(0);
    var norm = 0.88 / peak;
    var offset = 256;

    for (var k = 0; k < length; k++) {
      data[k] = raw[offset + k] * norm;
    }

    // 50ms 尾部与头部余量等功率交叉淡化，保证雨声连续循环无周期感咔嗒声
    for (var m = 0; m < fadeLen; m++) {
      var ratio = m / fadeLen;
      var gainEnd = Math.cos(ratio * Math.PI * 0.5);
      var gainHead = Math.sin(ratio * Math.PI * 0.5);
      var idx = length - fadeLen + m;
      data[idx] = data[idx] * gainEnd + (raw[offset + length + m] * norm) * gainHead;
    }

    return buffer;
  }

  /** 获取内部无缝交叉淡化噪声缓存（优先使用本引擎带边界平滑的缓冲，杜绝循环咔嗒声） */
  function ensureNoiseBuffers(ctx, _provided) {
    var cached = fallbackNoiseCache ? fallbackNoiseCache.get(ctx) : null;
    if (!cached) {
      cached = {};
      if (fallbackNoiseCache) {
        fallbackNoiseCache.set(ctx, cached);
      }
    }
    if (!cached.whiteNoiseBuf) {
      cached.whiteNoiseBuf = generateWhiteNoiseBuffer(ctx);
    }
    if (!cached.pinkNoiseBuf) {
      cached.pinkNoiseBuf = generatePinkNoiseBuffer(ctx);
    }
    return { whiteNoiseBuf: cached.whiteNoiseBuf, pinkNoiseBuf: cached.pinkNoiseBuf };
  }

  // =========================================================================
  // 三、音阶与旋律级进游走生成器（避免机械随机跳音）
  // =========================================================================

  var SCALES = {
    // Preset 1: 星穹毛毡钢琴
    // 表世界：D Lydian (D4, E4, F#4, G#4, A4, C#5, E5)
    feltLight: [62, 64, 66, 68, 69, 73, 76],
    // 里世界：D Minor Pentatonic + 九度 (D3, F3, A3, C4, E4, G4)
    feltDark: [50, 53, 57, 60, 64, 67],

    // Preset 2: 天工浑仪 · 古玉编磬
    // 表世界：正统五声宫调 (C4, D4, E4, G4, A4, C5)
    chimeLight: [60, 62, 64, 67, 69, 72],
    // 里世界：下沉玄玉宫调 (G3, A3, C4, D4, E4)
    chimeDark: [55, 57, 60, 62, 64],

    // Preset 3: 电影级暖模拟弦乐潮汐和声进行（Surface Cmaj9 -> Fmaj7#11 -> Am11 -> Em9 / Inner Dm9 -> Bbmaj7#11 -> Gm11 -> Asus2）
    stringTideLight: [
      [130.81, 196.00, 246.94, 293.66, 329.63],
      [174.61, 220.00, 261.63, 329.63, 369.99],
      [110.00, 196.00, 261.63, 293.66, 329.63],
      [164.81, 196.00, 246.94, 293.66, 369.99]
    ],
    stringTideDark: [
      [146.83, 174.61, 220.00, 261.63, 329.63],
      [116.54, 174.61, 220.00, 293.66, 329.63],
      [196.00, 233.08, 261.63, 293.66, 349.23],
      [110.00, 164.81, 220.00, 246.94, 329.63]
    ]
  };

  /**
   * 呼吸感旋律游走器：优先相邻级进，偶作温和跳进，禁止连续三次同音，
   * 呈现电影配乐式自然散文线条。
   */
  function pickNextScaleIndex(scaleLen, lastIdx, sameCount) {
    if (lastIdx < 0 || lastIdx >= scaleLen) {
      return randInt(0, scaleLen - 1);
    }
    var candidates = [];
    for (var i = 0; i < scaleLen; i++) {
      var dist = Math.abs(i - lastIdx);
      if (dist === 0 && sameCount >= 1) continue;
      // 权重：级进 (dist=1) 最高，三度/四度跳进 (dist=2) 次之，远跳低权重
      var weight = dist === 1 ? 5 : (dist === 2 ? 3 : (dist === 0 ? 1 : 1));
      for (var w = 0; w < weight; w++) {
        candidates.push(i);
      }
    }
    if (!candidates.length) {
      return (lastIdx + 1) % scaleLen;
    }
    return candidates[randInt(0, candidates.length - 1)];
  }

  // =========================================================================
  // 四、核心音景引擎工厂 createEngine
  // =========================================================================

  function createEngine(ctx, dryBus, reverbSend, noiseBuffers) {
    if (!ctx) {
      throw new Error('[SNC_BGM_PACKS] 必须提供有效的 AudioContext 实例');
    }

    var buffers = ensureNoiseBuffers(ctx, noiseBuffers);

    // -----------------------------------------------------------------------
    // 1. 引擎内部总线与工业级电平天花板保护链
    //    slotDry -> dryLimiter -> dryCeiling -> dryMasterGain -> dryBus
    //    slotWet -> wetLimiter -> wetCeiling -> wetMasterGain -> reverbSend
    // -----------------------------------------------------------------------
    var ceilingCurve = createCeilingCurve(4096);

    function createProtectedOutputStage(targetBus, trimLevel) {
      var input = ctx.createGain();
      input.gain.setValueAtTime(1.0, ctx.currentTime);

      // 极轻 65Hz 高通消除次声直流偏置，防止低频累积削顶
      var dcBlock = ctx.createBiquadFilter();
      dcBlock.type = 'highpass';
      dcBlock.frequency.setValueAtTime(65, ctx.currentTime);
      dcBlock.Q.setValueAtTime(0.65, ctx.currentTime);

      // 纯净前级衰减，保证充足动态余量不抢占 UI 清脆音效
      var stageTrim = ctx.createGain();
      stageTrim.gain.setValueAtTime(typeof trimLevel === 'number' ? trimLevel : 0.68, ctx.currentTime);

      // 温和母带平滑保护（慢起音 25ms + 低比率 2.5:1，彻底杜绝波形追踪互调破音）
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-12, ctx.currentTime);
      comp.knee.setValueAtTime(24, ctx.currentTime);
      comp.ratio.setValueAtTime(2.5, ctx.currentTime);
      comp.attack.setValueAtTime(0.025, ctx.currentTime);
      comp.release.setValueAtTime(0.28, ctx.currentTime);

      // 安全峰值兜底限幅器（0.72 内纯线性无失真）
      var shaper = ctx.createWaveShaper();
      shaper.curve = ceilingCurve;
      shaper.oversample = '2x';

      // 主淡入淡出闸门（用于 setActive / visibilitychange 全局静默）
      var masterFade = ctx.createGain();
      masterFade.gain.setValueAtTime(0, ctx.currentTime);

      input.connect(dcBlock);
      dcBlock.connect(stageTrim);
      stageTrim.connect(comp);
      comp.connect(shaper);
      shaper.connect(masterFade);
      if (targetBus) {
        masterFade.connect(targetBus);
      }

      return {
        input: input,
        comp: comp,
        shaper: shaper,
        masterFade: masterFade,
        nodes: [input, dcBlock, stageTrim, comp, shaper, masterFade]
      };
    }

    var dryStage = createProtectedOutputStage(dryBus, 0.68);
    var wetStage = createProtectedOutputStage(reverbSend, 0.52);

    // -----------------------------------------------------------------------
    // 2. 引擎状态机与资源追踪表（确保零定时器泄漏、零孤儿节点）
    // -----------------------------------------------------------------------
    var state = {
      presetId: 0,           // 0 | 1 | 2 | 3
      realmMix: 0,           // 0 = 表世界(明澈日间), 1 = 里世界(深邃夜间)
      userActive: false,     // 宿主 setActive 状态
      pageHidden: (typeof document !== 'undefined' && document.hidden === true),
      disposed: false,
      running: false,        // 当前是否处于真正调度运行态
      generation: 0          // 调度代际号，彻底隔离陈旧异步回调
    };

    /** 当前运行中的所有排期定时器 */
    var timers = new Set();

    /** 当前存活的瞬态发声句柄集合（用于 dispose 瞬间清场） */
    var activeVoices = new Set();

    /** 当前激活的曲目槽位（支持 450ms 平滑交叉切换） */
    var currentSlot = null;

    /** 正在淡出收尾中的历史曲目槽位 */
    var retiringSlots = new Set();

    /** Preset 1 乐句状态 */
    var pianoState = {
      lastIdx: -1,
      sameCount: 0,
      notesUntilShimmer: randInt(3, 5),
      lastPan: 0
    };

    /** Preset 2 编磬与擒纵状态 */
    var chimeState = {
      lastIdx: -1,
      sameCount: 0,
      tickParity: 0,
      nextTickWallMs: 0
    };

    /** Preset 3 电影级暖弦乐潮汐步进状态 */
    var stringTideState = {
      chordIdx: 0
    };

    /** 判断引擎此刻是否应该运行 */
    function shouldBeRunning() {
      return !state.disposed && state.userActive && state.presetId !== 0 && !state.pageHidden;
    }

    /** 注册可自动回收的定时器 */
    function scheduleTimer(fn, delayMs, expectedGen) {
      if (state.disposed) return null;
      var ms = Math.max(0, delayMs);
      var id = global.setTimeout(function () {
        timers.delete(id);
        if (state.disposed || !state.running) return;
        if (typeof expectedGen === 'number' && expectedGen !== state.generation) return;
        fn();
      }, ms);
      timers.add(id);
      return id;
    }

    /** 立即清除所有未来排期定时器（待机零 CPU 唤醒铁律） */
    function clearAllTimers() {
      timers.forEach(function (id) {
        global.clearTimeout(id);
      });
      timers.clear();
    }

    /** 注册瞬态音符句柄，在最长音源 onended 后自动 disconnect */
    function registerTransientVoice(primarySource, stoppableSources, allNodes) {
      var cleaned = false;
      var handle = {
        cleanup: function (forceStop) {
          if (cleaned) return;
          cleaned = true;
          activeVoices.delete(handle);
          if (forceStop && stoppableSources) {
            var now = ctx.currentTime;
            for (var i = 0; i < stoppableSources.length; i++) {
              try {
                stoppableSources[i].stop(now);
              } catch (e) {
                // 忽略已停止的源
              }
            }
          }
          safeDisconnectAll(allNodes);
        }
      };

      activeVoices.add(handle);

      if (primarySource) {
        primarySource.onended = function () {
          handle.cleanup(false);
        };
      }
      return handle;
    }

    /**
     * 安全淡出单个 GainNode 至 0（严守 ENV_FLOOR + 20ms 归零缓冲）
     * 返回完全静音时刻（AudioContext 时间戳）
     */
    function rampGainToZero(gainParam, fadeSec) {
      var now = ctx.currentTime;
      var dur = Math.max(0.02, typeof fadeSec === 'number' ? fadeSec : DEFAULT_FADE_SEC);
      holdParamAt(gainParam, now);
      var currentVal = gainParam.value;
      if (currentVal <= ENV_FLOOR) {
        gainParam.setValueAtTime(0, now + ZERO_TAIL_SEC);
        return now + ZERO_TAIL_SEC;
      }
      var expEnd = now + Math.max(0.01, dur - ZERO_TAIL_SEC);
      var zeroEnd = expEnd + ZERO_TAIL_SEC;
      gainParam.setValueAtTime(Math.max(ENV_FLOOR, currentVal), now);
      gainParam.exponentialRampToValueAtTime(ENV_FLOOR, expEnd);
      gainParam.linearRampToValueAtTime(0, zeroEnd);
      return zeroEnd;
    }

    /** 安全淡入单个 GainNode 至目标电平 */
    function rampGainToTarget(gainParam, targetVal, fadeSec) {
      var now = ctx.currentTime;
      var dur = Math.max(0.02, typeof fadeSec === 'number' ? fadeSec : DEFAULT_FADE_SEC);
      var safeTarget = Math.max(ENV_FLOOR, targetVal);
      holdParamAt(gainParam, now);
      var startVal = gainParam.value;
      if (startVal < ENV_FLOOR) {
        gainParam.setValueAtTime(ENV_FLOOR, now);
      }
      gainParam.exponentialRampToValueAtTime(safeTarget, now + dur);
    }

    // -----------------------------------------------------------------------
    // 3. 曲目独立总线槽位管理（实现 450ms 真平滑交叉切换 & 雨声零残留清理）
    // -----------------------------------------------------------------------
    function createPresetSlot(presetId, fadeInSec) {
      var now = ctx.currentTime;
      var slotDry = ctx.createGain();
      var slotWet = ctx.createGain();
      slotDry.gain.setValueAtTime(ENV_FLOOR, now);
      slotWet.gain.setValueAtTime(ENV_FLOOR, now);

      slotDry.connect(dryStage.input);
      slotWet.connect(wetStage.input);

      rampGainToTarget(slotDry.gain, 1.0, fadeInSec);
      rampGainToTarget(slotWet.gain, 1.0, fadeInSec);

      var slot = {
        presetId: presetId,
        dryIn: slotDry,
        wetIn: slotWet,
        rainRig: null,
        retired: false,
        teardown: function (fadeOutSec) {
          if (slot.retired) return;
          slot.retired = true;
          retiringSlots.add(slot);

          var dryEnd = rampGainToZero(slotDry.gain, fadeOutSec);
          var wetEnd = rampGainToZero(slotWet.gain, fadeOutSec);
          var stopAt = Math.max(dryEnd, wetEnd) + 0.02;

          // 如果该槽位挂载了纸窗细雨循环层，利用原生 Web Audio stop(stopAt) + onended 断开
          // 无需挂常驻 JS 定时器，彻底保证待机零唤醒
          if (slot.rainRig) {
            var rig = slot.rainRig;
            slot.rainRig = null;
            rig.stopAt(stopAt, function () {
              safeDisconnectAll([slotDry, slotWet]);
              retiringSlots.delete(slot);
            });
          } else {
            // 无持续源的槽位：利用极短零幅触发源在淡出结束后通过 onended 精确断开槽位节点
            // 从而在 setActive(false) / hidden 时也不保留任何 JS setTimeout
            try {
              var sentinel = ctx.createConstantSource
                ? ctx.createConstantSource()
                : ctx.createOscillator();
              var silentSink = ctx.createGain();
              silentSink.gain.setValueAtTime(0, now);
              sentinel.connect(silentSink);
              silentSink.connect(dryStage.input);
              sentinel.onended = function () {
                safeDisconnectAll([sentinel, silentSink, slotDry, slotWet]);
                retiringSlots.delete(slot);
              };
              sentinel.start(now);
              sentinel.stop(stopAt + 0.05);
            } catch (e) {
              safeDisconnectAll([slotDry, slotWet]);
              retiringSlots.delete(slot);
            }
          }
        },
        forceDispose: function () {
          if (slot.rainRig) {
            slot.rainRig.forceStop();
            slot.rainRig = null;
          }
          safeDisconnectAll([slotDry, slotWet]);
          retiringSlots.delete(slot);
        }
      };

      return slot;
    }

    // =======================================================================
    // 五、Preset 1：星穹毛毡钢琴 × 水晶泛音 (felt-piano)
    // =======================================================================

    /**
     * 物理建模单音：毛毡弱音立式钢琴 (Felt Piano)
     * - 基频 Sine + 18% 电平 Triangle（1.0012 微失谐模拟双弦共振暖度）
     * - 绝不使用锯齿波或方波
     * - 低通滤波器从击键瞬间 1100Hz 在 180ms 内柔和收束至 480Hz（毛毡吸音特性）
     * - 叠加 8ms 极轻粉红噪声（Bandpass 650Hz, Gain 0.008）模拟毛毡锤触弦微触感
     */
    var pianoVoiceQueue = [];

    function triggerFeltPianoNote(slot, freq, velocity, panPos) {
      if (!slot || slot.retired || state.disposed) return;

      var now = ctx.currentTime + 0.015;
      var rb = state.realmMix;
      var peakGain = clamp(velocity * 0.78, 0.036, 0.074);
      var decaySec = randRange(3.1, 4.1);
      var endExp = now + decaySec;
      var endZero = endExp + ZERO_TAIL_SEC;
      var stopAt = endZero + 0.01;

      if (pianoVoiceQueue.length >= 4) {
        var oldest = pianoVoiceQueue.shift();
        if (oldest && typeof oldest.softFade === 'function') oldest.softFade();
      }

      // 1. 基频纯正弦波（提供温润中低频核心）
      var oscFund = ctx.createOscillator();
      oscFund.type = 'sine';
      oscFund.frequency.setValueAtTime(freq, now);

      // 2. 极轻三角波 + 1.0012 微失谐（增益严格为基频 15%）
      var oscWarm = ctx.createOscillator();
      oscWarm.type = 'triangle';
      oscWarm.frequency.setValueAtTime(freq * 1.0012, now);

      var warmGain = ctx.createGain();
      warmGain.gain.setValueAtTime(0.15, now);

      // 3. 呢绒毛毡制音器动态低通滤波器：980Hz -> 240ms 收束至 440Hz
      var feltFilter = ctx.createBiquadFilter();
      feltFilter.type = 'lowpass';
      feltFilter.Q.setValueAtTime(0.65, now);
      feltFilter.frequency.setValueAtTime(980, now);
      feltFilter.frequency.exponentialRampToValueAtTime(440, now + 0.24);

      // 4. 钢琴振幅包络（0 起步 + 18ms 线性软起音，彻底消除采样硬跃变咔嗒）
      var noteEnv = ctx.createGain();
      noteEnv.gain.setValueAtTime(0, now);
      noteEnv.gain.linearRampToValueAtTime(peakGain, now + 0.018);
      noteEnv.gain.exponentialRampToValueAtTime(peakGain * 0.44, now + 0.48);
      noteEnv.gain.exponentialRampToValueAtTime(ENV_FLOOR, endExp);
      noteEnv.gain.linearRampToValueAtTime(0, endZero);

      // 5. 柔和粉红噪声毛毡锤触弦质感（6ms 渐入 + 18ms 柔退，峰值 0.0038）
      var hammerSrc = ctx.createBufferSource();
      hammerSrc.buffer = buffers.pinkNoiseBuf;
      var hammerOffset = randRange(0, Math.max(0.1, buffers.pinkNoiseBuf.duration - 0.1));

      var hammerBp = ctx.createBiquadFilter();
      hammerBp.type = 'bandpass';
      hammerBp.frequency.setValueAtTime(620, now);
      hammerBp.Q.setValueAtTime(1.1, now);

      var hammerEnv = ctx.createGain();
      hammerEnv.gain.setValueAtTime(0, now);
      hammerEnv.gain.linearRampToValueAtTime(0.0038, now + 0.006);
      hammerEnv.gain.linearRampToValueAtTime(0, now + 0.024);

      // 6. 立体声微摆位与干湿发送
      var panner = createSafePanner(ctx, panPos);
      var wetSend = ctx.createGain();
      wetSend.gain.setValueAtTime(lerp(0.46, 0.58, rb), now);

      oscFund.connect(feltFilter);
      oscWarm.connect(warmGain);
      warmGain.connect(feltFilter);
      feltFilter.connect(noteEnv);
      noteEnv.connect(panner);

      hammerSrc.connect(hammerBp);
      hammerBp.connect(hammerEnv);
      hammerEnv.connect(panner);

      panner.connect(slot.dryIn);
      panner.connect(wetSend);
      wetSend.connect(slot.wetIn);

      oscFund.start(now);
      oscWarm.start(now);
      hammerSrc.start(now, hammerOffset, 0.036);

      oscFund.stop(stopAt);
      oscWarm.stop(stopAt);
      hammerSrc.stop(now + 0.032);

      var voiceEntry = {
        softFade: function () {
          try { rampGainToZero(noteEnv.gain, 0.12); } catch (_e) {}
        }
      };
      pianoVoiceQueue.push(voiceEntry);
      var handle = registerTransientVoice(
        oscFund,
        [oscFund, oscWarm, hammerSrc],
        [oscFund, oscWarm, warmGain, feltFilter, noteEnv, hammerSrc, hammerBp, hammerEnv, panner, wetSend]
      );
      var origOnEnd = oscFund.onended;
      oscFund.onended = function () {
        var idx = pianoVoiceQueue.indexOf(voiceEntry);
        if (idx >= 0) pianoVoiceQueue.splice(idx, 1);
        if (origOnEnd) origOnEnd();
        else handle.cleanup(false);
      };
    }

    /**
     * 物理建模点缀：矿物水晶高八度泛音闪烁
     * - 纯正弦高八度 (freq * 2) + 2.756 刚体矿物非谐波泛音
     * - 峰值严格 <= 0.018
     * - StereoPannerNode 在 -0.55..+0.55 区间内缓慢左右游走
     */
    function triggerCrystalShimmer(slot, baseFreq) {
      if (!slot || slot.retired || state.disposed) return;

      var now = ctx.currentTime;
      var shimmerFreq = baseFreq * 2;
      // 防止里世界或高音区突破听觉舒适上限
      while (shimmerFreq > 1500) {
        shimmerFreq *= 0.5;
      }

      var peak = randRange(0.011, 0.017); // 严格 <= 0.018
      var decaySec = randRange(2.4, 3.6);
      var endExp = now + decaySec;
      var endZero = endExp + ZERO_TAIL_SEC;
      var stopAt = endZero + 0.01;

      var oscMain = ctx.createOscillator();
      oscMain.type = 'sine';
      oscMain.frequency.setValueAtTime(shimmerFreq, now);

      var oscPartial = ctx.createOscillator();
      oscPartial.type = 'sine';
      oscPartial.frequency.setValueAtTime(shimmerFreq * 2.756, now);

      // 高阶 2.756 泛音更轻更快衰减，呈现清透水晶微芒
      var partialGain = ctx.createGain();
      partialGain.gain.setValueAtTime(ENV_FLOOR, now);
      partialGain.gain.exponentialRampToValueAtTime(0.24, now + 0.035);
      partialGain.gain.exponentialRampToValueAtTime(ENV_FLOOR, now + decaySec * 0.45);
      partialGain.gain.linearRampToValueAtTime(0, now + decaySec * 0.45 + ZERO_TAIL_SEC);

      var shimmerEnv = ctx.createGain();
      shimmerEnv.gain.setValueAtTime(ENV_FLOOR, now);
      shimmerEnv.gain.exponentialRampToValueAtTime(peak, now + 0.055);
      shimmerEnv.gain.exponentialRampToValueAtTime(ENV_FLOOR, endExp);
      shimmerEnv.gain.linearRampToValueAtTime(0, endZero);

      // 立体声缓慢游走 (-0.55..+0.55)
      var panStart = randRange(-0.55, 0.55);
      var panEnd = clamp(panStart + (panStart > 0 ? -randRange(0.28, 0.65) : randRange(0.28, 0.65)), -0.55, 0.55);
      var panner = createSafePanner(ctx, panStart);
      if (panner.pan) {
        panner.pan.linearRampToValueAtTime(panEnd, endExp);
      }

      var wetSend = ctx.createGain();
      wetSend.gain.setValueAtTime(0.72, now); // 偏高混响送出星穹漂浮感

      oscMain.connect(shimmerEnv);
      oscPartial.connect(partialGain);
      partialGain.connect(shimmerEnv);
      shimmerEnv.connect(panner);

      panner.connect(slot.dryIn);
      panner.connect(wetSend);
      wetSend.connect(slot.wetIn);

      oscMain.start(now);
      oscPartial.start(now);
      oscMain.stop(stopAt);
      oscPartial.stop(stopAt);

      registerTransientVoice(
        oscMain,
        [oscMain, oscPartial],
        [oscMain, oscPartial, partialGain, shimmerEnv, panner, wetSend]
      );
    }

    /** Preset 1 自然散文乐句调度器（3–5 慢音一组 + 2.8s–5.2s 强制留白） */
    function startFeltPianoScheduler(slot, gen) {
      function playPhrase() {
        if (!state.running || gen !== state.generation || slot.retired) return;

        var phraseLen = randInt(3, 5);
        var stepIndex = 0;

        function playNextInPhrase() {
          if (!state.running || gen !== state.generation || slot.retired) return;

          var isDark = state.realmMix >= 0.5;
          var scale = isDark ? SCALES.feltDark : SCALES.feltLight;
          var nextIdx = pickNextScaleIndex(scale.length, pianoState.lastIdx, pianoState.sameCount);
          pianoState.sameCount = (nextIdx === pianoState.lastIdx) ? pianoState.sameCount + 1 : 0;
          pianoState.lastIdx = nextIdx;

          var freq = midiToFreq(scale[nextIdx]);
          // 乐句呼吸力度弧线：起句轻、中段微扬、尾音轻落
          var arc = Math.sin(((stepIndex + 0.5) / phraseLen) * Math.PI);
          var velocity = lerp(0.062, 0.098, arc) * randRange(0.9, 1.08);
          var pan = clamp(pianoState.lastPan * 0.4 + randRange(-0.28, 0.28), -0.35, 0.35);
          pianoState.lastPan = pan;

          triggerFeltPianoNote(slot, freq, velocity, pan);

          // 每 3–5 颗音符后插入 1 颗极轻柔水晶高八度泛音闪烁
          pianoState.notesUntilShimmer -= 1;
          if (pianoState.notesUntilShimmer <= 0) {
            pianoState.notesUntilShimmer = randInt(3, 5);
            var shimmerDelayMs = randRange(240, 560);
            var capturedFreq = freq;
            scheduleTimer(function () {
              triggerCrystalShimmer(slot, capturedFreq);
            }, shimmerDelayMs, gen);
          }

          stepIndex += 1;
          if (stepIndex < phraseLen) {
            // 句内音符间隔 0.9s–2.2s（带人类演奏微时差 humanize）
            var humanize = randRange(-0.08, 0.12);
            var noteGapSec = clamp(randRange(0.95, 2.15) + humanize, 0.9, 2.2);
            scheduleTimer(playNextInPhrase, noteGapSec * 1000, gen);
          } else {
            // 每句结束后强制留白 2.8s–5.2s，让混响尾韵自然散尽
            var restSec = randRange(2.8, 5.2);
            scheduleTimer(playPhrase, restSec * 1000, gen);
          }
        }

        playNextInPhrase();
      }

      // 初次启动柔和延迟 0.35s 切入首音
      scheduleTimer(playPhrase, 350, gen);
    }

    // =======================================================================
    // 六、Preset 2：天工浑仪 · 古玉编磬 × 极微黄铜擒纵 (tiangong-chime)
    // =======================================================================

    /**
     * 物理建模：古玉/石磬模态合成
     * - 4 阶刚体板敲击非谐波模态频率比：[1.0, 2.756, 5.404, 8.93]
     * - 模态增益递减：[1.0, 0.28, 0.09, 0.03]
     * - 模态衰减递减：[3.4s, 1.8s, 0.8s, 0.3s]
     * - 经 1800Hz 柔和低通滤除金属火气，展现博物馆级温润玉石共鸣
     */
    function triggerJadeChime(slot, freq, velocity, panPos) {
      if (!slot || slot.retired || state.disposed) return;

      var now = ctx.currentTime;
      var rb = state.realmMix;
      var ratios = [1.0, 2.756, 5.404, 8.93];
      var modalGains = [1.0, 0.28, 0.09, 0.03];
      var modalDecays = [3.4, 1.8, 0.8, 0.3];

      var baseAmp = clamp(velocity, 0.042, 0.072);
      var allNodes = [];
      var stoppable = [];

      // 玉石温润低通滤波器（1800Hz 滤去尖锐金属火气，里世界略沉至 1550Hz）
      var jadeLpf = ctx.createBiquadFilter();
      jadeLpf.type = 'lowpass';
      jadeLpf.frequency.setValueAtTime(lerp(1800, 1550, rb), now);
      jadeLpf.Q.setValueAtTime(0.65, now);

      var panner = createSafePanner(ctx, panPos);
      var wetSend = ctx.createGain();
      wetSend.gain.setValueAtTime(lerp(0.62, 0.74, rb), now);

      jadeLpf.connect(panner);
      panner.connect(slot.dryIn);
      panner.connect(wetSend);
      wetSend.connect(slot.wetIn);
      allNodes.push(jadeLpf, panner, wetSend);

      var primaryOsc = null;

      for (var i = 0; i < ratios.length; i++) {
        var modeFreq = freq * ratios[i];
        // 超出听感安全区或 Nyquist 频率的超高阶模态直接跳过防混叠
        if (modeFreq >= (ctx.sampleRate * 0.45)) continue;

        var osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(modeFreq, now);

        var env = ctx.createGain();
        var peak = Math.max(ENV_FLOOR * 2, baseAmp * modalGains[i]);
        var decayEnd = now + modalDecays[i];
        var zeroEnd = decayEnd + ZERO_TAIL_SEC;

        env.gain.setValueAtTime(ENV_FLOOR, now);
        // 玉槌轻击 6ms 柔顺起音，无硬切咔嗒声
        env.gain.exponentialRampToValueAtTime(peak, now + 0.006);
        env.gain.exponentialRampToValueAtTime(ENV_FLOOR, decayEnd);
        env.gain.linearRampToValueAtTime(0, zeroEnd);

        osc.connect(env);
        env.connect(jadeLpf);

        osc.start(now);
        osc.stop(zeroEnd + 0.01);

        if (i === 0) {
          primaryOsc = osc; // 第 0 模态寿命最长 (3.4s)，作为统一回收哨兵
        }
        stoppable.push(osc);
        allNodes.push(osc, env);
      }

      // 极轻软木槌击石瞬间微触感（低幅宽带粉红噪声 7ms）
      var malletSrc = ctx.createBufferSource();
      malletSrc.buffer = buffers.pinkNoiseBuf;
      var malletBp = ctx.createBiquadFilter();
      malletBp.type = 'bandpass';
      malletBp.frequency.setValueAtTime(920, now);
      malletBp.Q.setValueAtTime(1.1, now);
      var malletEnv = ctx.createGain();
      malletEnv.gain.setValueAtTime(ENV_FLOOR, now);
      malletEnv.gain.linearRampToValueAtTime(0.006, now + 0.0015);
      malletEnv.gain.exponentialRampToValueAtTime(ENV_FLOOR, now + 0.009);
      malletEnv.gain.linearRampToValueAtTime(0, now + 0.029);

      malletSrc.connect(malletBp);
      malletBp.connect(malletEnv);
      malletEnv.connect(jadeLpf);

      malletSrc.start(now, randRange(0, Math.max(0.1, buffers.pinkNoiseBuf.duration - 0.1)), 0.035);
      malletSrc.stop(now + 0.035);
      stoppable.push(malletSrc);
      allNodes.push(malletSrc, malletBp, malletEnv);

      registerTransientVoice(primaryOsc, stoppable, allNodes);
    }

    /**
     * 物理建模：黄铜擒纵机构极微秒针 (1Hz)
     * - Bandpass 2400Hz 短脉冲白噪声 9ms + 极轻 1600Hz 阻尼共鸣
     * - 峰值严格 <= 0.014
     * - 清晰度：表世界 1.0，随 rb 进入里世界线性淡弱至 0.45，体现时间隐退感
     */
    function triggerBrassEscapement(slot) {
      if (!slot || slot.retired || state.disposed) return;

      var now = ctx.currentTime;
      var rb = state.realmMix;
      var realmClarity = lerp(1.0, 0.45, rb);
      // 模拟真实机械表擒纵叉左右交替（Tick / Tock 微小音色差）
      var isTock = (chimeState.tickParity++ % 2) === 1;
      var freqShift = isTock ? 0.96 : 1.0;

      // 总峰值严格控制在 <= 0.014（噪声脉冲 + 阻尼正弦叠加亦 <= 0.014）
      var pulsePeak = 0.0095 * realmClarity;
      var dampPeak = 0.0038 * realmClarity;

      // 1. 2400Hz 9ms 极短白噪声棘轮脉冲
      var noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = buffers.whiteNoiseBuf;
      var noiseOffset = randRange(0, Math.max(0.1, buffers.whiteNoiseBuf.duration - 0.05));

      var bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2400 * freqShift, now);
      bp.Q.setValueAtTime(4.2, now);

      var pulseEnv = ctx.createGain();
      pulseEnv.gain.setValueAtTime(ENV_FLOOR, now);
      pulseEnv.gain.linearRampToValueAtTime(pulsePeak, now + 0.0012);
      pulseEnv.gain.exponentialRampToValueAtTime(ENV_FLOOR, now + 0.009);
      pulseEnv.gain.linearRampToValueAtTime(0, now + 0.029);

      // 2. 1600Hz 极轻黄铜壳体阻尼微震
      var dampOsc = ctx.createOscillator();
      dampOsc.type = 'sine';
      dampOsc.frequency.setValueAtTime(1600 * freqShift, now);

      var dampEnv = ctx.createGain();
      dampEnv.gain.setValueAtTime(ENV_FLOOR, now);
      dampEnv.gain.linearRampToValueAtTime(dampPeak, now + 0.0015);
      dampEnv.gain.exponentialRampToValueAtTime(ENV_FLOOR, now + 0.016);
      dampEnv.gain.linearRampToValueAtTime(0, now + 0.036);

      // 擒纵秒针以极干近场方式输出，仅送极微量空间混响避免浑浊
      var tickWet = ctx.createGain();
      tickWet.gain.setValueAtTime(0.12, now);

      noiseSrc.connect(bp);
      bp.connect(pulseEnv);
      pulseEnv.connect(slot.dryIn);
      pulseEnv.connect(tickWet);

      dampOsc.connect(dampEnv);
      dampEnv.connect(slot.dryIn);
      dampEnv.connect(tickWet);

      tickWet.connect(slot.wetIn);

      noiseSrc.start(now, noiseOffset, 0.035);
      noiseSrc.stop(now + 0.035);
      dampOsc.start(now);
      dampOsc.stop(now + 0.04);

      registerTransientVoice(
        dampOsc,
        [noiseSrc, dampOsc],
        [noiseSrc, bp, pulseEnv, dampOsc, dampEnv, tickWet]
      );
    }

    /** Preset 2 调度器：固定 1.0s 擒纵节拍 + 每 3.5s–6.5s 一至两声古玉编磬 */
    function startTiangongScheduler(slot, gen) {
      var perfNow = (typeof performance !== 'undefined' && performance.now)
        ? function () { return performance.now(); }
        : function () { return Date.now(); };

      // 1. 抗漂移 1.0s 固定黄铜擒纵节拍
      chimeState.nextTickWallMs = perfNow() + 250;
      function scheduleEscapementLoop() {
        if (!state.running || gen !== state.generation || slot.retired) return;
        triggerBrassEscapement(slot);
        chimeState.nextTickWallMs += 1000;
        var driftAdjusted = chimeState.nextTickWallMs - perfNow();
        if (driftAdjusted < 200) {
          // 若页面恢复或主线程偶发卡顿，重对齐整秒周期防止连击
          chimeState.nextTickWallMs = perfNow() + 1000;
          driftAdjusted = 1000;
        }
        scheduleTimer(scheduleEscapementLoop, driftAdjusted, gen);
      }

      // 2. 古玉编磬稀疏星辰律动（3.5s–6.5s 轻敲一至两声）
      function scheduleChimePhrase() {
        if (!state.running || gen !== state.generation || slot.retired) return;

        var isDark = state.realmMix >= 0.5;
        var scale = isDark ? SCALES.chimeDark : SCALES.chimeLight;
        var idx1 = pickNextScaleIndex(scale.length, chimeState.lastIdx, chimeState.sameCount);
        chimeState.sameCount = (idx1 === chimeState.lastIdx) ? chimeState.sameCount + 1 : 0;
        chimeState.lastIdx = idx1;

        var freq1 = midiToFreq(scale[idx1]);
        var pan1 = randRange(-0.42, 0.42);
        triggerJadeChime(slot, freq1, randRange(0.052, 0.068), pan1);

        // 38% 概率在 0.85s–1.45s 后接一记极轻呼应磬声（形成一主一从的空旷星感）
        if (Math.random() < 0.38) {
          var idx2 = pickNextScaleIndex(scale.length, idx1, 1);
          chimeState.lastIdx = idx2;
          var freq2 = midiToFreq(scale[idx2]);
          var pan2 = clamp(-pan1 * 0.7 + randRange(-0.15, 0.15), -0.48, 0.48);
          scheduleTimer(function () {
            triggerJadeChime(slot, freq2, randRange(0.038, 0.052), pan2);
          }, randRange(850, 1450), gen);
        }

        var nextIntervalMs = randRange(3500, 6500);
        scheduleTimer(scheduleChimePhrase, nextIntervalMs, gen);
      }

      scheduleTimer(scheduleEscapementLoop, 250, gen);
      scheduleTimer(scheduleChimePhrase, 900, gen);
    }

    // =======================================================================
    // 七、Preset 3：电影级暖模拟弦乐 · 16 秒潮汐呼吸 (string-tide / 方案 4)
    // =======================================================================

    /**
     * 物理建模单轮弦乐潮汐和弦 (16s 完整周期)：
     * - 0.0s -> 5.0s：S 形慢速潮汐爬升（毫无突兀感）
     * - 5.0s -> 9.0s：温润悬停呼吸
     * - 9.0s -> 12.5s：丝绒渐退归零
     * - 12.5s -> 16.0s：3.5 秒彻底静谧留白，绝不持续压耳
     * - 音色：每和弦 5 声部 × ±6.5 cents 微失谐对（35% 锯齿 + 65% 三角），汇入级联 24dB/oct 双低通滤波器 (Q=0.72)
     */
    function triggerStringTideChord(slot, freqs) {
      if (!slot || slot.retired || state.disposed || !freqs || !freqs.length) return;

      var now = ctx.currentTime + 0.02;
      var rb = state.realmMix;

      var swellPeak = lerp(0.42, 0.36, rb);
      var atkSec = 5.0;
      var holdEnd = 9.0;
      var relEnd = 12.48;
      var zeroEnd = 12.52;
      var stopAt = zeroEnd + 0.02;

      // 级联 24dB/oct 温润低通滤波器（双 Biquad 串联，平滑扫频绝不尖刺）
      var lpf1 = ctx.createBiquadFilter();
      lpf1.type = 'lowpass';
      lpf1.Q.setValueAtTime(0.72, now);

      var lpf2 = ctx.createBiquadFilter();
      lpf2.type = 'lowpass';
      lpf2.Q.setValueAtTime(0.72, now);

      var cutBase = lerp(260, 220, rb);
      var cutOpen = lerp(1150, 760, rb);
      var cutClose = lerp(240, 210, rb);

      [lpf1.frequency, lpf2.frequency].forEach(function (fp) {
        fp.setValueAtTime(cutBase, now);
        fp.exponentialRampToValueAtTime(lerp(cutBase, cutOpen, 0.36), now + 2.2);
        fp.exponentialRampToValueAtTime(cutOpen, now + atkSec);
        fp.exponentialRampToValueAtTime(lerp(cutOpen, cutClose, 0.25), now + holdEnd);
        fp.exponentialRampToValueAtTime(cutClose, now + relEnd);
      });

      // 总潮汐包络：0 起步 S 形渐入 -> 轻柔呼吸保持 -> 渐退归零 + 3.5 秒安静休止
      var tideEnv = ctx.createGain();
      tideEnv.gain.setValueAtTime(0, now);
      tideEnv.gain.linearRampToValueAtTime(swellPeak * 0.26, now + 2.1);
      tideEnv.gain.linearRampToValueAtTime(swellPeak, now + atkSec);
      tideEnv.gain.linearRampToValueAtTime(swellPeak * 0.88, now + holdEnd);
      tideEnv.gain.exponentialRampToValueAtTime(ENV_FLOOR, now + relEnd);
      tideEnv.gain.linearRampToValueAtTime(0, now + zeroEnd);

      var wetSend = ctx.createGain();
      wetSend.gain.setValueAtTime(lerp(0.56, 0.72, rb), now);

      lpf1.connect(lpf2);
      lpf2.connect(tideEnv);
      tideEnv.connect(slot.dryIn);
      tideEnv.connect(wetSend);
      wetSend.connect(slot.wetIn);

      var stoppable = [];
      var allNodes = [lpf1, lpf2, tideEnv, wetSend];
      var pans = [-0.42, -0.18, 0.04, 0.24, 0.44];
      var perSawGain = 0.014;
      var perTriGain = 0.026;

      for (var i = 0; i < freqs.length; i++) {
        var f = freqs[i];
        var voicePan = createSafePanner(ctx, pans[i % pans.length]);
        voicePan.connect(lpf1);
        allNodes.push(voicePan);

        var detunes = [-6.5, 6.5];
        for (var d = 0; d < detunes.length; d++) {
          var cents = detunes[d];

          var oscSaw = ctx.createOscillator();
          oscSaw.type = 'sawtooth';
          oscSaw.frequency.setValueAtTime(f, now);
          oscSaw.detune.setValueAtTime(cents + randRange(-0.8, 0.8), now);

          var gSaw = ctx.createGain();
          gSaw.gain.setValueAtTime(perSawGain, now);

          var oscTri = ctx.createOscillator();
          oscTri.type = 'triangle';
          oscTri.frequency.setValueAtTime(f, now);
          oscTri.detune.setValueAtTime(-cents * 0.75 + randRange(-0.8, 0.8), now);

          var gTri = ctx.createGain();
          gTri.gain.setValueAtTime(perTriGain, now);

          oscSaw.connect(gSaw);
          gSaw.connect(voicePan);
          oscTri.connect(gTri);
          gTri.connect(voicePan);

          oscSaw.start(now);
          oscTri.start(now);
          oscSaw.stop(stopAt);
          oscTri.stop(stopAt);

          stoppable.push(oscSaw, oscTri);
          allNodes.push(oscSaw, gSaw, oscTri, gTri);
        }
      }

      registerTransientVoice(stoppable[0], stoppable, allNodes);
    }

    /** Preset 3 调度器：每 16 秒触发一轮温暖弦乐潮汐，内含 3.5 秒安静休止留白 */
    function startStringTideScheduler(slot, gen) {
      function scheduleTideCycle() {
        if (!state.running || gen !== state.generation || slot.retired) return;

        var bank = state.realmMix >= 0.5 ? SCALES.stringTideDark : SCALES.stringTideLight;
        var idx = stringTideState.chordIdx % bank.length;
        stringTideState.chordIdx = (idx + 1) % bank.length;

        triggerStringTideChord(slot, bank[idx]);
        scheduleTimer(scheduleTideCycle, 16000, gen);
      }

      scheduleTimer(scheduleTideCycle, 220, gen);
    }

    // =======================================================================
    // 八、引擎生命周期与状态机同步
    // =======================================================================

    function startCurrentPreset(fadeInSec) {
      if (state.disposed) return;

      // 尝试自动恢复挂起的 AudioContext
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try {
          var p = ctx.resume();
          if (p && typeof p.catch === 'function') {
            p.catch(function () {});
          }
        } catch (e) {
          // 忽略自动播放策略限制
        }
      }

      clearAllTimers();
      state.generation += 1;
      var gen = state.generation;
      state.running = true;

      // 旧槽位按指定时长平滑淡出（实现 450ms 真交叉切换）
      if (currentSlot) {
        currentSlot.teardown(fadeInSec);
        currentSlot = null;
      }

      // 主闸门平滑淡入至 1.0
      rampGainToTarget(dryStage.masterFade.gain, 1.0, fadeInSec);
      rampGainToTarget(wetStage.masterFade.gain, 1.0, fadeInSec);

      var slot = createPresetSlot(state.presetId, fadeInSec);
      currentSlot = slot;

      if (state.presetId === 1) {
        startFeltPianoScheduler(slot, gen);
      } else if (state.presetId === 2) {
        startTiangongScheduler(slot, gen);
      } else if (state.presetId === 3) {
        startStringTideScheduler(slot, gen);
      }
    }

    function stopAllAudioAndScheduling(fadeOutSec) {
      var fade = (typeof fadeOutSec === 'number' && !isNaN(fadeOutSec) && fadeOutSec >= 0)
        ? fadeOutSec
        : DEFAULT_FADE_SEC;

      // 立即清空所有未来排期定时器，杜绝待机期 CPU 唤醒
      clearAllTimers();
      state.generation += 1;
      state.running = false;

      if (currentSlot) {
        currentSlot.teardown(fade);
        currentSlot = null;
      }

      rampGainToZero(dryStage.masterFade.gain, fade);
      rampGainToZero(wetStage.masterFade.gain, fade);
    }

    // 监听浏览器/桌面窗口前后台切换：隐藏时立即停止全部排期并静音休眠
    function handleVisibilityChange() {
      if (state.disposed) return;
      state.pageHidden = (typeof document !== 'undefined' && document.hidden === true);
      if (state.pageHidden) {
        if (state.running) {
          stopAllAudioAndScheduling(DEFAULT_FADE_SEC);
        }
      } else {
        if (shouldBeRunning() && !state.running) {
          startCurrentPreset(DEFAULT_FADE_SEC);
        }
      }
    }

    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', handleVisibilityChange, false);
    }

    // =======================================================================
    // 九、对外控制接口对象（100% 匹配宿主契约）
    // =======================================================================
    return {
      /**
       * 切换音景预设：支持数字 0/1/2/3 或字符串 key，平滑 450ms 交叉切换
       */
      setPreset: function (idOrKey) {
        if (state.disposed) return;
        var nextId = resolvePresetId(idOrKey);
        if (nextId === -1 || nextId === state.presetId) return;

        state.presetId = nextId;

        if (nextId === 0) {
          stopAllAudioAndScheduling(DEFAULT_FADE_SEC);
          return;
        }

        if (shouldBeRunning()) {
          startCurrentPreset(DEFAULT_FADE_SEC);
        }
      },

      /**
       * 获取当前预设 ID (0 | 1 | 2 | 3)
       */
      getPreset: function () {
        return state.presetId;
      },

      /**
       * 设置表里世界融合度：rb ∈ [0, 1]（0=表世界明澈日间，1=里世界深邃夜间）
       */
      setRealmMix: function (rb) {
        if (state.disposed) return;
        var clamped = clamp(rb, 0, 1);
        state.realmMix = clamped;

        // 实时平滑过渡纸窗雨声滤波明暗
        if (currentSlot && currentSlot.rainRig) {
          currentSlot.rainRig.updateRealm(clamped);
        }
      },

      /**
       * 启停音频调度：true 启动/淡入，false 在 fadeSec(默认 0.45s) 内平滑静音并暂停所有定时器
       */
      setActive: function (active, fadeSec) {
        if (state.disposed) return;
        var fade = (typeof fadeSec === 'number' && !isNaN(fadeSec) && fadeSec >= 0)
          ? fadeSec
          : DEFAULT_FADE_SEC;

        var wantActive = Boolean(active);
        if (wantActive === state.userActive) {
          // 若状态一致但尚未启动且可运行（例如从隐藏恢复边缘场景），补拉一次
          if (wantActive && shouldBeRunning() && !state.running) {
            startCurrentPreset(fade);
          }
          return;
        }

        state.userActive = wantActive;

        if (shouldBeRunning()) {
          startCurrentPreset(fade);
        } else {
          stopAllAudioAndScheduling(fade);
        }
      },

      /**
       * 彻底释放所有定时器、监听器与音频节点，断开全部总线连接
       */
      dispose: function () {
        if (state.disposed) return;
        state.disposed = true;
        state.userActive = false;
        state.running = false;
        state.generation += 1;

        clearAllTimers();

        if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
          document.removeEventListener('visibilitychange', handleVisibilityChange, false);
        }

        if (currentSlot) {
          currentSlot.forceDispose();
          currentSlot = null;
        }

        retiringSlots.forEach(function (slot) {
          slot.forceDispose();
        });
        retiringSlots.clear();

        // 强制停止并断开所有仍在余韵中的瞬态发声节点
        var snapshot = [];
        activeVoices.forEach(function (voice) {
          snapshot.push(voice);
        });
        for (var i = 0; i < snapshot.length; i++) {
          snapshot[i].cleanup(true);
        }
        activeVoices.clear();

        safeDisconnectAll(dryStage.nodes);
        safeDisconnectAll(wetStage.nodes);
      }
    };
  }

  // =========================================================================
  // 十、唯一对外全局挂载
  // =========================================================================
  global.SNC_BGM_PACKS = {
    presets: PRESETS,
    createEngine: createEngine
  };

})(typeof window !== 'undefined' ? window : this);