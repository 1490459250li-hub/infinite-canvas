/*!
 * SncAudio — Physical Modeling Sonic UX Engine for 「无限画布 · 天工浑天玄仪版」
 * Zero external assets · Zero dependencies · Modal Synthesis + Filtered Impulse
 */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (typeof root !== 'undefined') root.SncAudio = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this), function (root) {
  'use strict';

  var STORAGE_MODE = 'snc.audio.mode';
  var STORAGE_VOL = 'snc.audio.vol';
  var MASTER_REF = 0.32; // -10dB ~ -14dB 顶级生产力克制基准增益
  var THROTTLE_MS = 45;
  var VALID_MODES = { full: 1, subtle: 1, mute: 1 };
  var SUBTLE_ALLOW = { dialFlip: 1, genDone: 1, oracleDraw: 1, error: 1 };
  var EVENTS = [
    'dialFlip', 'dialTick', 'shardShatter', 'shardReform', 'portalTransition',
    'sealDragon', 'sealGhost', 'oracleDraw',
    'click', 'hover', 'zoomRatchet', 'snapLock', 'genDone', 'error'
  ];

  // 持久化状态读取（安全兼容无痕/沙盒环境）
  function readStore(key, fallback) {
    try {
      var v = root.localStorage && root.localStorage.getItem(key);
      return v === null || v === undefined ? fallback : v;
    } catch (_) { return fallback; }
  }
  function writeStore(key, val) {
    try { if (root.localStorage) root.localStorage.setItem(key, String(val)); } catch (_) {}
  }

  var savedMode = readStore(STORAGE_MODE, 'full');
  var state = {
    mode: VALID_MODES[savedMode] ? savedMode : 'full',
    lastActiveMode: VALID_MODES[savedMode] && savedMode !== 'mute' ? savedMode : 'full',
    vol: clamp(parseFloat(readStore(STORAGE_VOL, '1')), 0, 1, 1),
    unlocked: false
  };

  var ctx = null;
  var masterGain = null;
  var dryBus = null;
  var roomSend = null;
  var limiter = null;
  var noiseBuf = null;
  var analysers = null;
  var lastTrigger = Object.create(null);
  var delegateMap = typeof WeakMap === 'function' ? new WeakMap() : null;

  function clamp(v, lo, hi, def) {
    if (typeof v !== 'number' || !isFinite(v)) return def !== undefined ? def : lo;
    return v < lo ? lo : (v > hi ? hi : v);
  }
  function clampFreq(f) {
    var nyq = ctx ? ctx.sampleRate * 0.45 : 20000;
    return clamp(f, 28, nyq, 440);
  }
  // ±3.5% 微音高偏移 + ±6% 微音量扰动
  function pitchJitter() { return 1 + (Math.random() * 2 - 1) * 0.035; }
  function gainJitter() { return 1 + (Math.random() * 2 - 1) * 0.06; }

  function getHostBus() {
    return (root.SNC_AUDIO && typeof root.SNC_AUDIO.getSharedBus === 'function')
      ? root.SNC_AUDIO.getSharedBus()
      : null;
  }

  function effectiveEnabled() {
    var hb = getHostBus();
    if (hb) return hb.isEnabled();
    return state.mode !== 'mute';
  }

  function effectiveVol() {
    var hb = getHostBus();
    if (hb) return hb.getVolume();
    return state.vol;
  }

  function targetMasterGain() {
    var v = effectiveVol();
    if (!effectiveEnabled() || state.mode === 'mute' || v <= 0.001) return 0;
    return Math.pow(v, 1.35) * MASTER_REF;
  }

  // 构建 AudioContext 与轻石室早期反射总线（仅在用户手势后惰性初始化）
  var hostBound = false;
  function bindHostAudioSync() {
    if (hostBound) return;
    var hb = getHostBus();
    if (!hb) return;
    hostBound = true;
    hb.onChange(function () {
      applyVolume(false);
    });
  }

  function ensureContext() {
    bindHostAudioSync();
    if (ctx) return ctx;
    var hb = getHostBus();
    var AC = root.AudioContext || root.webkitAudioContext;
    try {
      ctx = hb ? hb.ensureContext(true) : (AC ? new AC() : null);
    } catch (_) { ctx = null; }
    if (!ctx) return null;

    masterGain = ctx.createGain();
    masterGain.gain.value = targetMasterGain();

    // 软限幅防叠加削波
    limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.12;

    dryBus = ctx.createGain();
    dryBus.gain.value = 1;
    dryBus.connect(masterGain);

    // 轻量双抽头古石室早期反射（无 Convolver 开销，赋予青铜编钟与玉磬空间呼吸感）
    roomSend = ctx.createGain();
    roomSend.gain.value = 0.22;
    var rFilter = ctx.createBiquadFilter();
    rFilter.type = 'lowpass';
    rFilter.frequency.value = 2800;
    var dL = ctx.createDelay(0.1); dL.delayTime.value = 0.019;
    var dR = ctx.createDelay(0.1); dR.delayTime.value = 0.031;
    var fbL = ctx.createGain(); fbL.gain.value = 0.18;
    var fbR = ctx.createGain(); fbR.gain.value = 0.16;
    var merge = ctx.createChannelMerger(2);

    roomSend.connect(rFilter);
    rFilter.connect(dL); rFilter.connect(dR);
    dL.connect(fbL); fbL.connect(dR);
    dR.connect(fbR); fbR.connect(dL);
    dL.connect(merge, 0, 0);
    dR.connect(merge, 0, 1);
    merge.connect(masterGain);

    var hbNow = getHostBus();
    var hostDry = hbNow && hbNow.getDryBus && hbNow.getDryBus();
    if (hostDry) {
      masterGain.connect(limiter);
      limiter.connect(hostDry);
      noiseBuf = hbNow.getNoiseBuffer && hbNow.getNoiseBuffer();
    } else {
      masterGain.connect(limiter);
      limiter.connect(ctx.destination);
    }

    if (!noiseBuf) {
      // 预生成 1.6s 白噪声缓冲，零 GC 抖动
      var len = Math.floor(ctx.sampleRate * 1.6);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var ch = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
    }

    return ctx;
  }

  function hasUserActivation() {
    if (state.unlocked) return true;
    try {
      if (root.navigator && root.navigator.userActivation && root.navigator.userActivation.hasBeenActive) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  function unlock() {
    state.unlocked = true;
    var c = ensureContext();
    if (c && c.state === 'suspended') {
      try { c.resume().catch(function () {}); } catch (_) {}
    }
    if (c && c.state === 'running') removeUnlockListeners();
    return c;
  }

  function onFirstGesture() { unlock(); }
  function removeUnlockListeners() {
    if (!root.removeEventListener) return;
    root.removeEventListener('pointerdown', onFirstGesture, true);
    root.removeEventListener('keydown', onFirstGesture, true);
  }
  if (root.addEventListener) {
    root.addEventListener('pointerdown', onFirstGesture, { capture: true, passive: true });
    root.addEventListener('keydown', onFirstGesture, { capture: true, passive: true });
  }

  function applyVolume(immediate) {
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    var tgt = targetMasterGain();
    try {
      masterGain.gain.cancelScheduledValues(now);
      if (immediate) masterGain.gain.setValueAtTime(tgt, now);
      else masterGain.gain.setTargetAtTime(tgt, now, 0.015);
    } catch (_) { masterGain.gain.value = tgt; }
  }

  // 创建声像路由节点（pan ∈ [-0.65, +0.65]，可选石室反射发送量）
  function makeRoute(panVal, roomAmt) {
    var p = clamp(panVal, -0.65, 0.65, 0);
    var node;
    if (ctx.createStereoPanner) {
      node = ctx.createStereoPanner();
      node.pan.value = p;
    } else {
      node = ctx.createGain();
    }
    node.connect(dryBus);
    if (roomAmt && roomAmt > 0) {
      var send = ctx.createGain();
      send.gain.value = roomAmt;
      node.connect(send);
      send.connect(roomSend);
    }
    return node;
  }

  // 物理建模原语 1：多模态金属/玉石泛音合成器（Modal Partials Bank）
  // partials: [[ratio, relAmp, relDecay, detuneHz?], ...]
  function modal(dest, t, baseFreq, partials, peakGain, dur, opts) {
    var o = opts || {};
    var atk = o.atk || 0.0025;
    var glide = o.glide || 1; // >1 起音微滑降，<1 微滑升
    var pj = o.noJitter ? 1 : pitchJitter();
    var gj = o.noJitter ? 1 : gainJitter();

    for (var i = 0; i < partials.length; i++) {
      var p = partials[i];
      var f = clampFreq(baseFreq * p[0] * pj + (p[3] || 0));
      var amp = Math.max(0.0002, peakGain * p[1] * gj);
      var d = Math.max(0.006, dur * p[2]);

      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'sine';
      if (glide !== 1) {
        osc.frequency.setValueAtTime(clampFreq(f * glide), t);
        osc.frequency.exponentialRampToValueAtTime(f, t + Math.min(0.045, d * 0.35));
      } else {
        osc.frequency.setValueAtTime(f, t);
      }

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + Math.min(atk, d * 0.35));
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);

      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + d + 0.015);
    }
  }

  // 物理建模原语 2：带通/低通滤波冲击与空气扫频（Filtered Impulse & Air Flow）
  function impulse(dest, t, freq, q, type, peakGain, dur, opts) {
    var o = opts || {};
    var atk = o.atk || 0.0012;
    var src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    var offset = Math.random() * Math.max(0.1, noiseBuf.duration - dur - 0.05);

    var flt = ctx.createBiquadFilter();
    flt.type = type || 'bandpass';
    var f0 = clampFreq(freq * (o.noJitter ? 1 : pitchJitter()));
    flt.frequency.setValueAtTime(f0, t);
    if (o.midFreq) {
      flt.frequency.exponentialRampToValueAtTime(clampFreq(o.midFreq), t + dur * (o.midPos || 0.45));
    }
    if (o.endFreq) {
      flt.frequency.exponentialRampToValueAtTime(clampFreq(o.endFreq), t + dur);
    }
    flt.Q.value = clamp(q, 0.3, 22, 2);

    var g = ctx.createGain();
    var amp = Math.max(0.0002, peakGain * (o.noJitter ? 1 : gainJitter()));
    if (o.reverse) {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(amp, t + dur * 0.92);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    } else {
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp, t + Math.min(atk, dur * 0.4));
      if (o.hold) g.gain.setValueAtTime(amp, t + Math.min(dur * 0.7, atk + o.hold));
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    }

    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(t, offset, dur + 0.02);
  }

  // 非谐波模态音色库（青铜编钟 / 古代玉磬 / 黑曜石玄磬 / 黄铜棘轮 / 光学玻璃）
  var M_BRONZE = [[1, 1, 1], [1.0025, 0.35, 0.88, 0.9], [2.012, 0.34, 0.62], [2.756, 0.22, 0.42], [3.89, 0.11, 0.25]];
  var M_JADE = [[1, 1, 1], [2.756, 0.28, 0.45], [5.404, 0.1, 0.2]];
  var M_OBSIDIAN = [[1, 1, 1], [1.503, 0.46, 0.82], [2.42, 0.26, 0.5], [3.78, 0.11, 0.24]];
  var M_BRASS = [[1, 0.9, 1], [1.84, 0.55, 0.65], [2.91, 0.28, 0.4]];
  var M_GLASS = [[1, 0.95, 1], [1.62, 0.45, 0.72], [2.37, 0.24, 0.48]];

  // =========================================================================
  // 14 个物理建模音色合成器（严禁方波/锯齿波，全部采用模态谐振 + 滤波冲击）
  // =========================================================================
  var SYNTHS = {
    // 1. 表盘 180° 空间翻转（三段式编排，总长 ~1.1s）
    dialFlip: function (o) {
      var realm = o.realm || o.toRealm || 'surface';
      var t = ctx.currentTime + 0.005;
      var pan = o.pan || 0;
      var dry = makeRoute(pan, 0.12);
      var wide = makeRoute(pan, 0.55);

      // ① 0ms 精密机械棘爪解锁轻咔
      impulse(dry, t, 2900, 3.8, 'bandpass', 0.42, 0.011, { atk: 0.0008 });
      modal(dry, t, 1880, M_BRASS, 0.22, 0.028, { atk: 0.001, glide: 1.04 });

      // ② 80ms~720ms 低沉空气切风扫频 + 6 次加减速精密齿轮咬合微哒
      impulse(makeRoute(pan * 0.6, 0.25), t + 0.08, 165, 2.2, 'bandpass', 0.34, 0.64, {
        atk: 0.18, midFreq: realm === 'surface' ? 540 : 390, midPos: 0.48, endFreq: 125
      });
      var ticks = [0.115, 0.215, 0.295, 0.368, 0.462, 0.605];
      var pitches = [1520, 1720, 1980, 2120, 1860, 1600];
      for (var i = 0; i < ticks.length; i++) {
        var tp = clamp(pan + ((i / 5) - 0.5) * 0.24, -0.65, 0.65);
        var tr = makeRoute(tp, 0.06);
        impulse(tr, t + ticks[i], pitches[i] * 1.35, 5.2, 'bandpass', 0.26, 0.009, { atk: 0.0007 });
        modal(tr, t + ticks[i], pitches[i], M_BRASS, 0.13, 0.018, { atk: 0.0008 });
      }

      // ③ 760ms 落锁定音（表界：古青铜编钟双音泛音 / 里界：黑曜石玄磬低频共鸣）
      var lockT = t + 0.76;
      impulse(dry, lockT, 1250, 2.6, 'lowpass', 0.45, 0.016, { atk: 0.001 });
      modal(dry, lockT, 920, [[1, 0.7, 1], [2.15, 0.35, 0.5]], 0.24, 0.032, { atk: 0.001 });

      if (realm === 'inner') {
        modal(wide, lockT + 0.006, 130.81, M_OBSIDIAN, 0.46, 0.52, { atk: 0.006, glide: 0.992 });
        modal(wide, lockT + 0.014, 196.0, [[1, 0.65, 1], [2.52, 0.22, 0.48]], 0.26, 0.44, { atk: 0.008 });
      } else {
        modal(wide, lockT + 0.005, 392.0, M_BRONZE, 0.34, 0.48, { atk: 0.003 });
        modal(wide, lockT + 0.022, 587.33, M_BRONZE, 0.24, 0.42, { atk: 0.004 });
      }
    },

    // 2. 滚轮旋转表盘刻度环（12ms 极短金属游标轻拨，音高随转速微升）
    dialTick: function (o) {
      var spd = clamp(o.speed, 0.4, 3.2, 1);
      var f = 2480 * (1 + (spd - 1) * 0.15);
      var t = ctx.currentTime + 0.002;
      var r = makeRoute(o.pan, 0.04);
      impulse(r, t, f * 1.45, 5.5, 'bandpass', 0.24, 0.004, { atk: 0.0005 });
      modal(r, t, f, [[1, 0.9, 1], [1.73, 0.45, 0.7], [2.68, 0.2, 0.45]], 0.16, 0.012, { atk: 0.0006 });
    },

    // 3. 晶屑解离飞散（7 颗错落 0~110ms 高 Q 光学玻璃薄片，左右散开）
    shardShatter: function (o) {
      var t0 = ctx.currentTime + 0.004;
      var basePan = clamp(o.pan, -0.4, 0.4, 0);
      var freqs = [2480, 3190, 4120, 2860, 4880, 3620, 5540];
      var delays = [0, 0.016, 0.031, 0.049, 0.068, 0.086, 0.108];
      var pans = [-0.48, 0.36, -0.22, 0.55, -0.6, 0.18, 0.44];

      for (var i = 0; i < freqs.length; i++) {
        var ti = t0 + delays[i] + Math.random() * 0.006;
        var pi = clamp(basePan + pans[i] * 0.75, -0.65, 0.65);
        var ri = makeRoute(pi, 0.35);
        var amp = 0.13 + (1 - i / freqs.length) * 0.09;
        var dur = 0.045 + Math.random() * 0.05;
        impulse(ri, ti, freqs[i] * 1.12, 16, 'bandpass', amp * 0.85, 0.008, { atk: 0.0005 });
        modal(ri, ti, freqs[i], M_GLASS, amp * 0.65, dur, { atk: 0.0007 });
      }
    },

    // 4. 晶屑凝结重组（反向能量汇聚 + 温润玉石合榫定音）
    shardReform: function (o) {
      var t0 = ctx.currentTime + 0.004;
      var pan = o.pan || 0;
      var center = makeRoute(pan, 0.48);

      // 反向汇聚空气吸合与 4 道收束玻璃泛音
      impulse(center, t0, 380, 2.4, 'bandpass', 0.28, 0.275, {
        reverse: true, midFreq: 1450, midPos: 0.65, endFreq: 2600
      });
      var revs = [
        { d: 0.02, p: -0.52, f: 4200 },
        { d: 0.075, p: 0.46, f: 3420 },
        { d: 0.135, p: -0.28, f: 2740 },
        { d: 0.19, p: 0.2, f: 2180 }
      ];
      for (var i = 0; i < revs.length; i++) {
        var r = makeRoute(clamp(pan + revs[i].p * 0.7, -0.65, 0.65), 0.25);
        var dt = 0.275 - revs[i].d;
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(clampFreq(revs[i].f * pitchJitter()), t0 + revs[i].d);
        osc.frequency.exponentialRampToValueAtTime(clampFreq(revs[i].f * 0.72), t0 + 0.278);
        g.gain.setValueAtTime(0.0001, t0 + revs[i].d);
        g.gain.exponentialRampToValueAtTime(0.085, t0 + 0.272);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.282);
        osc.connect(g); g.connect(r);
        osc.start(t0 + revs[i].d); osc.stop(t0 + 0.295);
      }

      // 280ms 温润玉石合榫定音
      var lockT = t0 + 0.28;
      impulse(center, lockT, 950, 1.8, 'lowpass', 0.42, 0.018, { atk: 0.001 });
      modal(center, lockT, 220, [[1, 0.8, 1], [2.42, 0.22, 0.4]], 0.34, 0.14, { atk: 0.002, glide: 1.05 });
      modal(center, lockT + 0.005, 440, M_JADE, 0.3, 0.42, { atk: 0.004 });
      modal(center, lockT + 0.012, 659.25, M_JADE, 0.18, 0.34, { atk: 0.006 });
    },

    // 5. 首页 ⇄ 主画布 720ms 穿膜入界
    portalTransition: function (o) {
      var enter = (o.direction || 'enter') !== 'return' && o.direction !== 'out';
      var t0 = ctx.currentTime + 0.005;
      var r = makeRoute(o.pan, 0.52);

      // 低频空气膜穿越扫频
      impulse(r, t0, enter ? 95 : 360, 2.0, 'bandpass', 0.4, 0.68, {
        atk: 0.16, midFreq: enter ? 460 : 210, midPos: 0.45, endFreq: enter ? 140 : 88
      });
      // 柔和气膜压力基频
      var sub = ctx.createOscillator();
      var sg = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(enter ? 76 : 112, t0);
      sub.frequency.exponentialRampToValueAtTime(enter ? 118 : 68, t0 + 0.56);
      sg.gain.setValueAtTime(0.0001, t0);
      sg.gain.linearRampToValueAtTime(0.24, t0 + 0.18);
      sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.66);
      sub.connect(sg); sg.connect(r);
      sub.start(t0); sub.stop(t0 + 0.68);

      // 单声清越玻璃泛音（enter 微扬 / return 微沉归位）
      var f1 = enter ? 587.33 : 523.25;
      var f2 = enter ? 659.25 : 440.0;
      modal(r, t0 + 0.14, f1, M_GLASS, 0.18, 0.52, { atk: 0.025, glide: f1 / f2 });
      modal(r, t0 + 0.22, f2, M_JADE, 0.24, 0.5, { atk: 0.012 });
    },

    // 6. 表世界表界阶梯紫萤（青铜钟磬五声音阶 宫-徵 + 极轻金石余韵）
    sealDragon: function (o) {
      var t0 = ctx.currentTime + 0.004;
      var r = makeRoute(o.pan, 0.62);
      // 黑曜晶核落印微沉质感
      impulse(r, t0, 620, 1.5, 'lowpass', 0.36, 0.02, { atk: 0.001 });
      modal(r, t0, 146.83, [[1, 0.75, 1], [2.01, 0.25, 0.5]], 0.28, 0.22, { atk: 0.003 });
      // 宫(D4 293.66Hz) -> 徵(A4 440Hz) 青铜编钟双音
      modal(r, t0 + 0.006, 293.66, M_BRONZE, 0.36, 0.68, { atk: 0.004 });
      modal(r, t0 + 0.044, 440.0, M_BRONZE, 0.28, 0.62, { atk: 0.005 });
      modal(r, t0 + 0.05, 880.0, M_JADE, 0.09, 0.45, { atk: 0.012 });
    },

    // 7. 里世界裏界黑曜棱镜（110Hz/165Hz/278Hz 非谐波玄铁古磬共振 + 极轻冷风摩擦）
    sealGhost: function (o) {
      var t0 = ctx.currentTime + 0.004;
      var r = makeRoute(o.pan, 0.65);
      // 玄铁古磬核心三非谐波模态（严格锚定 110 / 165 / 278 Hz）
      var ghostModes = [
        [1, 0.92, 1],
        [1.5, 0.68, 0.9, 0.55],     // 165 Hz 微拍频
        [2.5273, 0.42, 0.74],       // 278 Hz
        [4.11, 0.14, 0.42],
        [5.58, 0.07, 0.25]
      ];
      impulse(r, t0, 480, 2.2, 'bandpass', 0.26, 0.025, { atk: 0.002 });
      modal(r, t0 + 0.005, 110, ghostModes, 0.44, 0.88, { atk: 0.012, glide: 0.988 });
      // 极轻冷风摩擦
      impulse(makeRoute(clamp((o.pan || 0) * 0.5, -0.5, 0.5), 0.3), t0 + 0.02, 1480, 6.5, 'bandpass', 0.11, 0.62, {
        atk: 0.14, endFreq: 760
      });
    },

    // 8. 十二辟卦/星官/奇门抽牌起卦（厚玉简/竹木算筹双撞 + 极轻金石定音）
    oracleDraw: function (o) {
      var inner = (o.realm || 'surface') === 'inner';
      var t0 = ctx.currentTime + 0.003;
      var r1 = makeRoute(clamp((o.pan || 0) - 0.08, -0.65, 0.65), 0.18);
      var r2 = makeRoute(clamp((o.pan || 0) + 0.08, -0.65, 0.65), 0.26);

      // 第一次算筹碰撞
      impulse(r1, t0, 1450, 3.2, 'bandpass', 0.45, 0.011, { atk: 0.0007 });
      modal(r1, t0, 820, [[1, 0.85, 1], [2.14, 0.5, 0.6], [3.52, 0.22, 0.35]], 0.28, 0.036, { atk: 0.0008, glide: 1.06 });
      // 52ms 后第二次落定轻撞
      var t2 = t0 + 0.052;
      impulse(r2, t2, 1780, 3.6, 'bandpass', 0.36, 0.009, { atk: 0.0007 });
      modal(r2, t2, 980, [[1, 0.8, 1], [2.18, 0.45, 0.55], [3.6, 0.18, 0.3]], 0.22, 0.03, { atk: 0.0008 });

      // 85ms 极轻金石定音
      var rBell = makeRoute(o.pan, 0.48);
      if (inner) modal(rBell, t0 + 0.085, 246.94, M_OBSIDIAN, 0.22, 0.38, { atk: 0.005 });
      else modal(rBell, t0 + 0.085, 587.33, M_JADE, 0.2, 0.34, { atk: 0.004 });
    },

    // 9. 普通按钮/工具切换（8ms 黑曜石微动轻叩）
    click: function (o) {
      var t0 = ctx.currentTime + 0.002;
      var r = makeRoute(o.pan, 0);
      impulse(r, t0, 1650, 1.1, 'lowpass', 0.4, 0.0045, { atk: 0.0005 });
      modal(r, t0, 980, [[1, 0.9, 1], [2.42, 0.28, 0.6]], 0.26, 0.0085, { atk: 0.0006, glide: 1.04 });
    },

    // 10. 重要按钮/卡片微悬停（5ms 极低音量空气轻触，增益 0.18）
    hover: function (o) {
      var t0 = ctx.currentTime + 0.002;
      var r = makeRoute(o.pan, 0);
      impulse(r, t0, 2350, 1.8, 'bandpass', 0.18, 0.005, { atk: 0.0012 });
      modal(r, t0, 1520, [[1, 0.45, 1]], 0.075, 0.0055, { atk: 0.001 });
    },

    // 11. 画布缩放刻度（精密黄铜棘轮微哒，放大 +1 半音 / 缩小 -1 半音）
    zoomRatchet: function (o) {
      var dir = o.direction;
      var isOut = dir === 'out' || dir === 'down' || dir === -1 || dir < 0;
      var ratio = isOut ? 0.94387 : 1.05946; // 精确 ±1 半音 (2^(±1/12))
      var t0 = ctx.currentTime + 0.002;
      var r = makeRoute(o.pan, 0.04);
      impulse(r, t0, 2900 * ratio, 4.6, 'bandpass', 0.3, 0.0055, { atk: 0.0006 });
      modal(r, t0, 1860 * ratio, M_BRASS, 0.2, 0.011, { atk: 0.0006, glide: 1.03 });
    },

    // 12. 拖拽卡片对齐参考线磁吸（10ms 极干脆机械卡榫定位音）
    snapLock: function (o) {
      var t0 = ctx.currentTime + 0.002;
      var r = makeRoute(o.pan, 0.05);
      impulse(r, t0, 3200, 4.0, 'bandpass', 0.34, 0.004, { atk: 0.0005 });
      modal(r, t0 + 0.0025, 1420, [[1, 0.95, 1], [1.96, 0.45, 0.65]], 0.3, 0.01, { atk: 0.0006, glide: 0.97 });
    },

    // 13. AI 生图 / 超分 / 局部重绘完成显影（徕卡光学镜头合焦玻璃五度双音）
    genDone: function (o) {
      var t0 = ctx.currentTime + 0.003;
      var r = makeRoute(o.pan, 0.45);
      // 极微快门叶片轻响
      impulse(r, t0, 3600, 3.2, 'bandpass', 0.16, 0.004, { atk: 0.0005 });
      // 清澈玻璃纯五度短双音 (A5 880Hz -> E6 1318.5Hz)
      var focusPartials = [[1, 1, 1], [2.75, 0.16, 0.38], [4.12, 0.06, 0.2]];
      modal(r, t0 + 0.003, 880.0, focusPartials, 0.26, 0.16, { atk: 0.0025 });
      modal(r, t0 + 0.082, 1318.51, focusPartials, 0.3, 0.28, { atk: 0.003 });
    },

    // 14. 报错/操作被拒（低沉克制双声木石闷叩，绝无刺耳蜂鸣）
    error: function (o) {
      var t0 = ctx.currentTime + 0.003;
      var r = makeRoute(o.pan, 0.12);
      var dull = [[1, 1, 1], [1.68, 0.35, 0.55], [2.56, 0.12, 0.3]];
      // 第一闷叩
      impulse(r, t0, 420, 1.8, 'lowpass', 0.42, 0.018, { atk: 0.001 });
      modal(r, t0, 188, dull, 0.38, 0.085, { atk: 0.002, glide: 1.07 });
      // 115ms 后略低第二闷叩
      var t2 = t0 + 0.115;
      impulse(r, t2, 340, 1.8, 'lowpass', 0.38, 0.02, { atk: 0.001 });
      modal(r, t2, 154, dull, 0.36, 0.105, { atk: 0.002, glide: 1.06 });
    }
  };

  // =========================================================================
  // 对外标准接口契约（window.SncAudio）
  // =========================================================================
  function play(name, options) {
    var fn = SYNTHS[name];
    if (!fn) return false;
    if (!effectiveEnabled() || state.mode === 'mute' || effectiveVol() <= 0.001) return false;
    if (state.mode === 'subtle' && !SUBTLE_ALLOW[name]) return false;

    // 45ms 同类高频事件节流防抖
    var nowMs = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
    var prev = lastTrigger[name] || 0;
    if (nowMs - prev < THROTTLE_MS) return false;

    if (!hasUserActivation()) return false;
    var c = unlock();
    if (!c) return false;

    lastTrigger[name] = nowMs;
    var opts = options && typeof options === 'object' ? options : {
      pan: 0, realm: 'surface', speed: 1, direction: 'enter'
    };

    if (c.state === 'suspended') {
      try {
        c.resume().then(function () {
          try { fn(opts); } catch (_) {}
        }).catch(function () {});
      } catch (_) { return false; }
      return true;
    }
    if (c.state !== 'running') return false;
    try { fn(opts); } catch (_) { return false; }
    return true;
  }

  function setMode(mode) {
    if (!VALID_MODES[mode]) return state.mode;
    state.mode = mode;
    if (mode !== 'mute') state.lastActiveMode = mode;
    writeStore(STORAGE_MODE, mode);
    applyVolume(false);
    return state.mode;
  }
  function getMode() { return state.mode; }

  function setVolume(v) {
    state.vol = clamp(Number(v), 0, 1, state.vol);
    var hb = getHostBus();
    if (hb) hb.setVolume(state.vol);
    else writeStore(STORAGE_VOL, state.vol.toFixed(3));
    applyVolume(false);
    return effectiveVol();
  }
  function getVolume() { return effectiveVol(); }

  function setEnabled(bool) {
    var hb = getHostBus();
    if (hb) {
      hb.setEnabled(Boolean(bool));
      if (bool && state.mode === 'mute') state.mode = state.lastActiveMode || 'full';
      applyVolume(false);
      return hb.isEnabled();
    }
    if (bool) {
      if (state.mode === 'mute') setMode(state.lastActiveMode || 'full');
    } else {
      if (state.mode !== 'mute') state.lastActiveMode = state.mode;
      setMode('mute');
    }
    return isEnabled();
  }
  function isEnabled() {
    var hb = getHostBus();
    return hb ? (hb.isEnabled() && state.mode !== 'mute') : (state.mode !== 'mute');
  }

  // 供设置页「试听星铃」按钮调用（不受 subtle 限制，仅遵循静音开关）
  function testChime(realm) {
    if (!effectiveEnabled() || state.mode === 'mute' || effectiveVol() <= 0.001) return false;
    var c = unlock();
    if (!c) return false;
    var go = function () {
      var t0 = ctx.currentTime + 0.005;
      var r = makeRoute(0, 0.58);
      if (realm === 'inner') {
        modal(r, t0, 220, M_OBSIDIAN, 0.34, 0.58, { atk: 0.006 });
        modal(r, t0 + 0.09, 329.63, M_JADE, 0.24, 0.52, { atk: 0.005 });
      } else {
        modal(r, t0, 523.25, M_BRONZE, 0.3, 0.52, { atk: 0.003 });
        modal(r, t0 + 0.095, 783.99, M_JADE, 0.26, 0.48, { atk: 0.004 });
      }
    };
    if (c.state === 'suspended') {
      try { c.resume().then(go).catch(function () {}); } catch (_) {}
    } else {
      go();
    }
    return true;
  }

  function panFromClientX(clientX) {
    if (typeof clientX !== 'number' || !isFinite(clientX)) return 0;
    var w = (root.innerWidth || 1280);
    if (w <= 0) return 0;
    var norm = (clientX / w) * 2 - 1;
    return clamp(norm * 0.55, -0.55, 0.55, 0);
  }

  // 零侵入事件代理：自动挂载按钮点击、滑杆刻度与轻量悬停
  function attachAutoDelegates(rootEl) {
    var el = rootEl || root.document;
    if (!el || !el.addEventListener) return function () {};
    if (delegateMap && delegateMap.has(el)) return delegateMap.get(el);

    var CLICK_SEL = 'button, [role="button"], a[href], summary, select, [data-snc-sfx]';
    var HOVER_SEL = 'button, [role="button"], [data-snc-hover]';
    var lastHoverEl = null;
    var lastHoverAt = 0;

    function onPointerDown(e) {
      var target = e.target && e.target.closest ? e.target.closest(CLICK_SEL) : null;
      if (!target || target.disabled || target.getAttribute('aria-disabled') === 'true') return;
      var custom = target.getAttribute('data-snc-sfx');
      if (custom === 'none' || custom === 'off') return;
      var sfx = (custom && SYNTHS[custom]) ? custom : 'click';
      var realm = target.getAttribute('data-snc-realm') || 'surface';
      play(sfx, { pan: panFromClientX(e.clientX), realm: realm });
    }

    function onPointerOver(e) {
      if (state.mode !== 'full') return;
      var target = e.target && e.target.closest ? e.target.closest(HOVER_SEL) : null;
      if (!target || target === lastHoverEl || target.disabled) return;
      if (target.getAttribute('data-snc-sfx') === 'none') return;
      var now = (root.performance && root.performance.now) ? root.performance.now() : Date.now();
      if (now - lastHoverAt < 95) return;
      lastHoverEl = target;
      lastHoverAt = now;
      play('hover', { pan: panFromClientX(e.clientX) });
    }

    function onPointerOut(e) {
      if (lastHoverEl && e.target && lastHoverEl.contains(e.target)) {
        if (!e.relatedTarget || !lastHoverEl.contains(e.relatedTarget)) lastHoverEl = null;
      }
    }

    function onInput(e) {
      var t = e.target;
      if (t && t.tagName === 'INPUT' && t.type === 'range' && t.getAttribute('data-snc-sfx') !== 'none') {
        var rect = t.getBoundingClientRect ? t.getBoundingClientRect() : null;
        var cx = rect ? rect.left + rect.width * ((Number(t.value) - Number(t.min || 0)) / Math.max(1e-6, Number(t.max || 100) - Number(t.min || 0))) : undefined;
        play('dialTick', { pan: panFromClientX(cx), speed: 1.1 });
      }
    }

    el.addEventListener('pointerdown', onPointerDown, true);
    el.addEventListener('pointerover', onPointerOver, true);
    el.addEventListener('pointerout', onPointerOut, true);
    el.addEventListener('input', onInput, true);

    var detach = function () {
      el.removeEventListener('pointerdown', onPointerDown, true);
      el.removeEventListener('pointerover', onPointerOver, true);
      el.removeEventListener('pointerout', onPointerOut, true);
      el.removeEventListener('input', onInput, true);
      if (delegateMap) delegateMap.delete(el);
    };
    if (delegateMap) delegateMap.set(el, detach);
    return detach;
  }

  // 供调音台实时观测立体声波形与声场的惰性旁路分析器（生产环境不调用零开销）
  function getAnalysers() {
    var c = ensureContext();
    if (!c || !limiter) return null;
    if (analysers) return analysers;
    var split = c.createChannelSplitter(2);
    var aL = c.createAnalyser();
    var aR = c.createAnalyser();
    aL.fftSize = 1024; aR.fftSize = 1024;
    aL.smoothingTimeConstant = 0.72; aR.smoothingTimeConstant = 0.72;
    limiter.connect(split);
    split.connect(aL, 0);
    split.connect(aR, 1);
    analysers = { ctx: c, left: aL, right: aR };
    return analysers;
  }

  var publicApi = {
    EVENTS: EVENTS.slice(),
    play: play,
    playRaw: function (name, opts) {
      var fn = SYNTHS[name];
      if (!fn || !effectiveEnabled() || state.mode === 'mute' || effectiveVol() <= 0.001) return false;
      var c = ensureContext();
      if (!c) return false;
      try { fn(opts || {}); return true; } catch (_) { return false; }
    },
    setMode: setMode,
    getMode: getMode,
    setVolume: setVolume,
    getVolume: getVolume,
    setEnabled: setEnabled,
    isEnabled: isEnabled,
    testChime: testChime,
    panFromClientX: panFromClientX,
    attachAutoDelegates: attachAutoDelegates,
    unlock: unlock,
    getAnalysers: getAnalysers
  };
  if (typeof root !== 'undefined') root.SNC_METALLOPHONE_PACK = publicApi;
  bindHostAudioSync();
  return publicApi;
});