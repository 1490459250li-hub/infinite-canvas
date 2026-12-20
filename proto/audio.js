(function () {
  'use strict';

  // Same-origin iframe proxy: share single AudioContext with host window
  try {
    if (window.parent && window.parent !== window &&
        window.parent.location.origin === window.location.origin &&
        window.parent.SNC_AUDIO) {
      window.SNC_AUDIO = window.parent.SNC_AUDIO;
      return;
    }
  } catch (e) {}

  var LS_EN = 'snc.audio.enabled';
  var LS_VOL = 'snc.audio.volume';

  var SURF_SCALE = [587.33, 659.25, 739.99, 830.61, 880.00, 987.77, 1108.73, 1174.66, 1318.51, 1479.98, 1567.98, 1760.00];
  var INNER_SCALE = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66];

  var enabled = true;
  var volume = 0.55;
  try {
    var sEn = localStorage.getItem(LS_EN);
    if (sEn === '0' || sEn === 'false') enabled = false;
    var sVol = parseFloat(localStorage.getItem(LS_VOL));
    if (!isNaN(sVol) && sVol >= 0 && sVol <= 1) volume = sVol;
  } catch (e) {}

  var ctx = null;
  var masterGain = null;
  var surfDroneGain = null;
  var innerDroneGain = null;
  var initialized = false;
  var workspaceMode = false;
  var lastRealmBlend = 0;
  var lastHoverCardId = null;
  var lastHoverTime = 0;
  var lastEventTime = {};
  var listeners = [];

  function notify() {
    listeners.forEach(function (fn) {
      try { fn({ enabled: enabled, volume: volume }); } catch (e) {}
    });
    try {
      window.dispatchEvent(new CustomEvent('snc-audio-change', { detail: { enabled: enabled, volume: volume } }));
    } catch (e) {}
  }

  function initCtx() {
    if (initialized) return;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      masterGain = ctx.createGain();
      masterGain.gain.value = enabled ? Math.max(0.0001, volume * 0.8) : 0.0001;
      masterGain.connect(ctx.destination);

      surfDroneGain = ctx.createGain();
      surfDroneGain.gain.value = 0.0;
      surfDroneGain.connect(masterGain);
      [293.66, 440.0, 659.25].forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.value = idx === 0 ? 0.022 : (idx === 1 ? 0.014 : 0.008);
        osc.connect(g); g.connect(surfDroneGain);
        osc.start();
      });

      innerDroneGain = ctx.createGain();
      innerDroneGain.gain.value = 0.0;
      innerDroneGain.connect(masterGain);
      [130.81, 196.00, 293.66, 392.00].forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.value = freq;
        g.gain.value = idx === 0 ? 0.026 : (idx === 1 ? 0.018 : 0.009);
        var lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 520;
        osc.connect(lp); lp.connect(g); g.connect(innerDroneGain);
        osc.start();
      });

      initialized = true;
    } catch (e) {}
  }

  function unlockOnGesture() {
    if (!enabled) return;
    initCtx();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(function () {});
    }
    if (!workspaceMode) syncRealmMix(lastRealmBlend);
  }
  if (typeof document !== 'undefined') {
    ['pointerdown', 'keydown'].forEach(function (ev) {
      document.addEventListener(ev, unlockOnGesture, { once: true, passive: true, capture: true });
    });
  }

  function ensureReady() {
    if (!enabled) return false;
    if (!initialized) initCtx();
    if (!ctx || !masterGain) return false;
    if (ctx.state === 'suspended') ctx.resume().catch(function () {});
    return true;
  }

  function xToPan(x) {
    if (typeof x !== 'number' || !isFinite(x)) return 0;
    if (x >= -1 && x <= 1) return Math.max(-0.72, Math.min(0.72, x));
    var w = Math.max(320, window.innerWidth || 1440);
    return Math.max(-0.72, Math.min(0.72, ((x / w) * 2 - 1) * 0.72));
  }

  function makePanner(panVal) {
    if (!ctx) return masterGain;
    if (typeof ctx.createStereoPanner === 'function') {
      var p = ctx.createStereoPanner();
      p.pan.value = Math.max(-0.8, Math.min(0.8, panVal || 0));
      p.connect(masterGain);
      return p;
    }
    return masterGain;
  }

  function applyMasterGain() {
    if (!ctx || !masterGain) return;
    var now = ctx.currentTime;
    masterGain.gain.cancelScheduledValues(now);
    masterGain.gain.setTargetAtTime(enabled ? Math.max(0.0001, volume * 0.8) : 0.0001, now, 0.06);
  }

  function setEnabled(on) {
    enabled = !!on;
    try { localStorage.setItem(LS_EN, enabled ? '1' : '0'); } catch (e) {}
    if (enabled) {
      initCtx();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(function () {});
    }
    applyMasterGain();
    if (enabled && !workspaceMode) syncRealmMix(lastRealmBlend);
    notify();
  }

  function setVolume(v) {
    var nv = Math.max(0, Math.min(1, parseFloat(v)));
    if (isNaN(nv)) return;
    volume = nv;
    try { localStorage.setItem(LS_VOL, String(volume)); } catch (e) {}
    applyMasterGain();
    notify();
  }

  function syncRealmMix(rb) {
    lastRealmBlend = Math.max(0, Math.min(1, Number(rb) || 0));
    if (!initialized || !ctx || !surfDroneGain || !innerDroneGain) return;
    var now = ctx.currentTime;
    if (!enabled || workspaceMode) {
      surfDroneGain.gain.setTargetAtTime(0.0001, now, 0.14);
      innerDroneGain.gain.setTargetAtTime(0.0001, now, 0.14);
      return;
    }
    surfDroneGain.gain.setTargetAtTime((1.0 - lastRealmBlend) * 0.85, now, 0.12);
    innerDroneGain.gain.setTargetAtTime(lastRealmBlend * 0.95, now, 0.12);
  }

  function setWorkspaceMode(on) {
    workspaceMode = !!on;
    syncRealmMix(lastRealmBlend);
  }

  function playNoiseSweep(fStart, fEnd, durSec, peak, qVal, panVal) {
    if (!ensureReady()) return;
    var now = ctx.currentTime;
    var len = Math.max(128, Math.floor(ctx.sampleRate * durSec));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * 0.5;
    var src = ctx.createBufferSource();
    src.buffer = buf;
    var bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = qVal || 2.8;
    bp.frequency.setValueAtTime(fStart, now);
    bp.frequency.exponentialRampToValueAtTime(fEnd, now + durSec);
    var g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(peak, now + durSec * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + durSec);
    src.connect(bp); bp.connect(g); g.connect(makePanner(panVal || 0));
    src.start(now);
  }

  function playCardHover(cardIdx, panX, isInner, customDecay) {
    if (!ensureReady()) return;
    var now = ctx.currentTime;
    if (cardIdx === lastHoverCardId && now - lastHoverTime < 0.18) return;
    lastHoverCardId = cardIdx;
    lastHoverTime = now;

    var scale = isInner ? INNER_SCALE : SURF_SCALE;
    var baseFreq = scale[((cardIdx % 12) + 12) % 12];
    var out = makePanner(xToPan(panX));
    var decay = customDecay || (workspaceMode ? 0.32 : (isInner ? 1.35 : 0.85));
    var basePeak = workspaceMode ? 0.022 : (isInner ? 0.075 : 0.055);

    [1.0, isInner ? 2.756 : 2.002].forEach(function (ratio, k) {
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * ratio, now);
      var peak = k === 0 ? basePeak : basePeak * 0.38;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(peak, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(g); g.connect(out);
      osc.start(now);
      osc.stop(now + decay + 0.06);
    });
  }

  function playTransitionCinema(toInner, slowMo) {
    if (!ensureReady()) return;
    var now = ctx.currentTime;
    var s = slowMo ? 2.6 : 1.0;
    playNoiseSweep(toInner ? 240 : 1400, toInner ? 1600 : 280, 0.95 * s, 0.11, 3.2, 0);

    var tHit = now + 0.86 * s;
    var sub = ctx.createOscillator();
    var subG = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, tHit);
    sub.frequency.exponentialRampToValueAtTime(34, tHit + 0.65 * s);
    subG.gain.setValueAtTime(0.0001, tHit);
    subG.gain.exponentialRampToValueAtTime(0.24, tHit + 0.025);
    subG.gain.exponentialRampToValueAtTime(0.0001, tHit + 0.75 * s);
    sub.connect(subG); subG.connect(masterGain);
    sub.start(tHit); sub.stop(tHit + 0.8 * s);

    [1760, 2093, 2489, 2793, 3136, 3520, 3951, 4186, 2349, 2960].forEach(function (f, idx) {
      var dtShard = tHit + idx * 0.032 * s + Math.random() * 0.02;
      var out = makePanner((idx % 2 === 0 ? -1 : 1) * (0.2 + (idx / 10) * 0.55));
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f * (0.96 + Math.random() * 0.08), dtShard);
      g.gain.setValueAtTime(0.0001, dtShard);
      g.gain.exponentialRampToValueAtTime(0.032, dtShard + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, dtShard + 0.55 * s);
      o.connect(g); g.connect(out);
      o.start(dtShard); o.stop(dtShard + 0.62 * s);
    });
  }

  function playOracleChime(isInner, panCenter) {
    if (!ensureReady()) return;
    var now = ctx.currentTime;
    var notes = isInner ? [392.0, 523.25, 659.25, 783.99] : [587.33, 880.0, 1108.73, 1479.98];
    var basePan = xToPan(panCenter);
    notes.forEach(function (f, idx) {
      var t0 = now + idx * 0.058;
      var out = makePanner(Math.max(-0.75, Math.min(0.75, basePan * 0.4 + (-0.3 + idx * 0.2))));
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.046, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.82);
      o.connect(g); g.connect(out);
      o.start(t0); o.stop(t0 + 0.88);
    });
  }

  function playClockTick() {
    if (!ensureReady()) return;
    var now = ctx.currentTime;
    var out = makePanner(-0.55);
    var o = ctx.createOscillator();
    var g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(1240, now);
    o.frequency.exponentialRampToValueAtTime(680, now + 0.045);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.016, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    o.connect(g); g.connect(out);
    o.start(now); o.stop(now + 0.085);
  }

  function play(eventName, opts) {
    opts = opts || {};
    if (!ensureReady()) return;
    var now = ctx.currentTime;
    if (lastEventTime[eventName] && now - lastEventTime[eventName] < 0.04) return;
    lastEventTime[eventName] = now;
    var pan = xToPan(opts.x);

    switch (eventName) {
      case 'ui.click': {
        var out = makePanner(pan * 0.5);
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(1180, now);
        o.frequency.exponentialRampToValueAtTime(880, now + 0.036);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.032, now + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
        o.connect(g); g.connect(out);
        o.start(now); o.stop(now + 0.045);
        break;
      }
      case 'ui.toggle': {
        var on = opts.on !== false;
        var outT = makePanner(pan);
        var oT = ctx.createOscillator();
        var gT = ctx.createGain();
        oT.type = 'sine';
        oT.frequency.setValueAtTime(on ? 587.33 : 659.25, now);
        oT.frequency.exponentialRampToValueAtTime(on ? 880.0 : 440.0, now + 0.055);
        gT.gain.setValueAtTime(0.0001, now);
        gT.gain.exponentialRampToValueAtTime(0.028, now + 0.008);
        gT.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
        oT.connect(gT); gT.connect(outT);
        oT.start(now); oT.stop(now + 0.075);
        break;
      }
      case 'card.hover': {
        playCardHover(opts.cardIdx || 0, opts.x || 0, !!opts.isInner);
        break;
      }
      case 'modal.open': {
        playNoiseSweep(420, 1100, 0.11, 0.020, 2.8, 0);
        break;
      }
      case 'modal.close': {
        playNoiseSweep(900, 320, 0.10, 0.018, 2.8, 0);
        break;
      }
      case 'node.select':
      case 'node.snap': {
        var outN = makePanner(pan);
        [1.0, 2.756].forEach(function (ratio, k) {
          var oN = ctx.createOscillator();
          var gN = ctx.createGain();
          oN.type = 'sine';
          oN.frequency.setValueAtTime(783.99 * ratio, now);
          gN.gain.setValueAtTime(0.0001, now);
          gN.gain.exponentialRampToValueAtTime(k === 0 ? 0.034 : 0.012, now + 0.006);
          gN.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
          oN.connect(gN); gN.connect(outN);
          oN.start(now); oN.stop(now + 0.095);
        });
        break;
      }
      case 'wire.connect': {
        var outW = makePanner(pan);
        [587.33, 880.0].forEach(function (freq, idx) {
          var t0 = now + idx * 0.045;
          var oW = ctx.createOscillator();
          var gW = ctx.createGain();
          oW.type = 'sine';
          oW.frequency.setValueAtTime(freq, t0);
          gW.gain.setValueAtTime(0.0001, t0);
          gW.gain.exponentialRampToValueAtTime(0.044, t0 + 0.008);
          gW.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
          oW.connect(gW); gW.connect(outW);
          oW.start(t0); oW.stop(t0 + 0.18);
        });
        break;
      }
      case 'gen.start': {
        var lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 520;
        lp.connect(masterGain);
        [{ f: 196.0, type: 'triangle', p: 0.040 }, { f: 293.66, type: 'sine', p: 0.028 }].forEach(function (cfg) {
          var oG = ctx.createOscillator();
          var gG = ctx.createGain();
          oG.type = cfg.type;
          oG.frequency.setValueAtTime(cfg.f, now);
          gG.gain.setValueAtTime(0.0001, now);
          gG.gain.exponentialRampToValueAtTime(cfg.p, now + 0.025);
          gG.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
          oG.connect(gG); gG.connect(lp);
          oG.start(now); oG.stop(now + 0.28);
        });
        break;
      }
      case 'gen.reveal': {
        playOracleChime(!!opts.isInner, opts.x);
        break;
      }
      case 'gen.error':
      case 'action.cancel': {
        var lpE = ctx.createBiquadFilter();
        lpE.type = 'lowpass';
        lpE.frequency.value = 460;
        lpE.connect(masterGain);
        var oE = ctx.createOscillator();
        var gE = ctx.createGain();
        oE.type = 'triangle';
        oE.frequency.setValueAtTime(220, now);
        oE.frequency.exponentialRampToValueAtTime(146.83, now + 0.12);
        gE.gain.setValueAtTime(0.0001, now);
        gE.gain.exponentialRampToValueAtTime(0.036, now + 0.012);
        gE.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        oE.connect(gE); gE.connect(lpE);
        oE.start(now); oE.stop(now + 0.16);
        break;
      }
      case 'realm.enterCanvas':
      case 'realm.returnHome': {
        var toCanvas = eventName === 'realm.enterCanvas';
        playNoiseSweep(toCanvas ? 360 : 980, toCanvas ? 1280 : 340, 0.36, 0.055, 2.6, 0);
        [1108.73, 1479.98, 1760.0].forEach(function (f, idx) {
          var t0 = now + 0.08 + idx * 0.055;
          var outR = makePanner((idx - 1) * 0.42);
          var oR = ctx.createOscillator();
          var gR = ctx.createGain();
          oR.type = 'sine';
          oR.frequency.setValueAtTime(f, t0);
          gR.gain.setValueAtTime(0.0001, t0);
          gR.gain.exponentialRampToValueAtTime(0.026, t0 + 0.01);
          gR.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
          oR.connect(gR); gR.connect(outR);
          oR.start(t0); oR.stop(t0 + 0.38);
        });
        break;
      }
    }
  }

  window.SNC_AUDIO = {
    isEnabled: function () { return enabled; },
    setEnabled: setEnabled,
    toggle: function () { setEnabled(!enabled); return enabled; },
    getVolume: function () { return volume; },
    setVolume: setVolume,
    syncRealmMix: syncRealmMix,
    setWorkspaceMode: setWorkspaceMode,
    play: play,
    playCardHover: playCardHover,
    playTransitionCinema: playTransitionCinema,
    playOracleChime: playOracleChime,
    playClockTick: playClockTick,
    onChange: function (cb) { if (typeof cb === 'function') listeners.push(cb); }
  };
})();
