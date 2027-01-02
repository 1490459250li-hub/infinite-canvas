/* ==========================================================================
 * 《无限画布》 Infinite Canvas — Zero-Dep Analytical Spring Engine (spring.js)
 * Inspired by Motion's physical spring model (mass / stiffness / damping).
 * Zero Dependencies · ES5/ES6 Safe · 0 Idle rAF · Reduced-Motion & Hidden Safe
 * Global : window.SNC_SPRING
 * ========================================================================== */
(function (global) {
  'use strict';

  var PRESETS = {
    snappy: { stiffness: 420, damping: 32, mass: 1 },
    liquid: { stiffness: 260, damping: 24, mass: 1 },
    gentle: { stiffness: 170, damping: 22, mass: 1 }
  };

  function isReducedMotion() {
    try {
      var de = document.documentElement;
      if (de && de.getAttribute('data-motion') === 'reduced') return true;
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function resolveConfig(opts) {
    var base = PRESETS[(opts && opts.preset) || 'liquid'] || PRESETS.liquid;
    return {
      stiffness: (opts && typeof opts.stiffness === 'number' && opts.stiffness > 0) ? opts.stiffness : base.stiffness,
      damping: (opts && typeof opts.damping === 'number' && opts.damping > 0) ? opts.damping : base.damping,
      mass: (opts && typeof opts.mass === 'number' && opts.mass > 0) ? opts.mass : base.mass
    };
  }

  /**
   * Advances a 1D spring state { value, velocity } toward target by dtSec.
   * Uses sub-stepped semi-implicit Euler for unconditionally stable high stiffness.
   */
  function step(state, target, dtSec, cfg) {
    var c = resolveConfig(cfg);
    var dt = Math.min(0.04, Math.max(0.001, Number(dtSec) || 0.016));
    var subSteps = dt > 0.012 ? 2 : 1;
    var h = dt / subSteps;
    var v = state.value;
    var vel = state.velocity;

    for (var i = 0; i < subSteps; i++) {
      var force = -c.stiffness * (v - target) - c.damping * vel;
      var acc = force / c.mass;
      vel += acc * h;
      v += vel * h;
    }

    state.value = v;
    state.velocity = vel;
    return state;
  }

  /**
   * Samples a unit spring (0 -> 1) into a CSS linear(...) timing function string.
   */
  function buildCssLinear(presetName, samples) {
    var cfg = resolveConfig({ preset: presetName });
    var n = samples || 24;
    var st = { value: 0, velocity: 0 };
    var totalSec = presetName === 'snappy' ? 0.36 : (presetName === 'gentle' ? 0.62 : 0.48);
    var dt = totalSec / n;
    var pts = ['0'];
    for (var i = 1; i < n; i++) {
      step(st, 1, dt, cfg);
      pts.push(st.value.toFixed(4));
    }
    pts.push('1');
    return 'linear(' + pts.join(', ') + ')';
  }

  function injectCssSpringVars() {
    try {
      var root = document.documentElement;
      if (!root || !root.style) return;
      var supportsLinear = !!(global.CSS && typeof global.CSS.supports === 'function' &&
        global.CSS.supports('transition-timing-function', 'linear(0, 1)'));
      if (supportsLinear) {
        root.style.setProperty('--ease-spring-snappy', buildCssLinear('snappy', 20));
        root.style.setProperty('--ease-spring-liquid', buildCssLinear('liquid', 24));
        root.style.setProperty('--ease-spring-gentle', buildCssLinear('gentle', 26));
      } else {
        root.style.setProperty('--ease-spring-snappy', 'cubic-bezier(0.2, 1.12, 0.32, 1)');
        root.style.setProperty('--ease-spring-liquid', 'cubic-bezier(0.22, 1.04, 0.36, 1)');
        root.style.setProperty('--ease-spring-gentle', 'cubic-bezier(0.22, 1, 0.36, 1)');
      }
    } catch (_e) {}
  }

  /**
   * Animates a numeric value with physical spring damping.
   * Zero idle rAF: stops immediately once within precision and velocity threshold.
   */
  function animate(opts) {
    var cfg = resolveConfig(opts);
    var precision = (opts && typeof opts.precision === 'number') ? opts.precision : 0.002;
    var state = {
      value: (opts && typeof opts.from === 'number') ? opts.from : 0,
      velocity: (opts && typeof opts.velocity === 'number') ? opts.velocity : 0
    };
    var target = (opts && typeof opts.to === 'number') ? opts.to : 1;
    var onUpdate = opts && typeof opts.onUpdate === 'function' ? opts.onUpdate : null;
    var onComplete = opts && typeof opts.onComplete === 'function' ? opts.onComplete : null;
    var rafId = 0;
    var lastTs = 0;
    var cancelled = false;

    function finishNow() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      state.value = target;
      state.velocity = 0;
      if (onUpdate) onUpdate(target, 0);
      if (onComplete) onComplete(target);
    }

    if (isReducedMotion() || document.hidden) {
      finishNow();
      return {
        cancel: function () { cancelled = true; },
        setTarget: function (next) {
          target = Number(next);
          if (!cancelled) finishNow();
        }
      };
    }

    function frame(ts) {
      rafId = 0;
      if (cancelled) return;
      if (document.hidden || isReducedMotion()) {
        finishNow();
        return;
      }
      var dt = lastTs ? (ts - lastTs) / 1000 : 0.016;
      lastTs = ts;
      step(state, target, dt, cfg);

      var settled = Math.abs(state.value - target) <= precision && Math.abs(state.velocity) <= precision * 4;
      if (settled) {
        finishNow();
        return;
      }
      if (onUpdate) onUpdate(state.value, state.velocity);
      rafId = global.requestAnimationFrame(frame);
    }

    rafId = global.requestAnimationFrame(frame);

    return {
      cancel: function () {
        cancelled = true;
        if (rafId) {
          global.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      setTarget: function (next) {
        target = Number(next);
        if (cancelled) return;
        if (isReducedMotion() || document.hidden) {
          finishNow();
          return;
        }
        if (!rafId) {
          lastTs = 0;
          rafId = global.requestAnimationFrame(frame);
        }
      }
    };
  }

  injectCssSpringVars();

  global.SNC_SPRING = Object.freeze({
    PRESETS: PRESETS,
    step: step,
    animate: animate,
    buildCssLinear: buildCssLinear,
    refreshCssVars: injectCssSpringVars
  });
})(typeof window !== 'undefined' ? window : this);
