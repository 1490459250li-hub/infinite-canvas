/* ==========================================================================
 * 《无限画布》轻量「分层波形光」指针追踪与文字护盾引擎 (wave-glow.js)
 * Target : Windows Edge WebView2 (Chromium) · Zero Dependencies · Event Delegation
 * Global : window.SNC_WAVE_GLOW
 * ========================================================================== */
(function (global) {
  'use strict';

  var LS_KEY = 'snc.waveglow.v1';
  var VALID_PRESETS = {
    auto: 1, lagoon: 1, aurora: 1, halo: 1, spark: 1, frost: 1, citrus: 1, off: 1
  };

  /* 仅作用于中/大型玻璃交互容器，绝不挂载到密集小按钮或画布批量节点 */
  var HOST_SELECTOR = [
    '.snc-wg',
    '.snc-sk',
    '.snc-prov',
    '.snc-route',
    '.snc-qt-card',
    '.snc-ag-pill',
    '.snc-dlg'
  ].join(',');

  /* 文字护盾区：悬停这些区域时压低光场强度，避免干扰输入和阅读 */
  var GUARD_SELECTOR = [
    'input', 'textarea', 'select', '[contenteditable="true"]',
    '[data-wg-guard]', '.snc-ag-body', '.snc-pane-d', '.snc-hint'
  ].join(',');

  var cfg = {
    preset: 'auto',
    intensity: 0.75,
    hueWidth: 60,
    dotReach: 150,
    flow: 1.0,
    textGuard: 0.55
  };

  var activeHost = null;
  var pendingX = 0;
  var pendingY = 0;
  var pendingTarget = null;
  var rafId = 0;

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function applyRootVars() {
    var root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-waveglow', cfg.preset);
    root.style.setProperty('--wg-intensity', String(clamp(cfg.intensity, 0, 1)));
    root.style.setProperty('--wg-hue-width', Math.round(clamp(cfg.hueWidth, 0, 160)) + 'px');
    root.style.setProperty('--wg-dot-reach', Math.round(clamp(cfg.dotReach, 40, 320)) + 'px');
    root.style.setProperty('--wg-flow', String(clamp(cfg.flow, 0, 2)));
    root.style.setProperty('--wg-text-guard', String(clamp(cfg.textGuard, 0, 1)));
  }

  function ensureLayers(host) {
    if (!host || host.getAttribute('data-wg-ready') === '1') return;
    try {
      if (global.getComputedStyle(host).position === 'static') {
        host.classList.add('snc-wg-rel');
      }
    } catch (_) {}
    host.setAttribute('data-wg-host', '1');
    host.setAttribute('data-wg-ready', '1');

    var fx = document.createElement('span');
    fx.className = 'snc-wg-fx';
    fx.setAttribute('aria-hidden', 'true');

    var rim = document.createElement('span');
    rim.className = 'snc-wg-rim';
    rim.setAttribute('aria-hidden', 'true');

    host.insertBefore(fx, host.firstChild);
    host.appendChild(rim);
  }

  function deactivate(host) {
    if (!host) return;
    host.classList.remove('is-wg-hot');
    host.style.setProperty('--wg-active', '0');
    host.style.setProperty('--wg-guard-mult', '1');
  }

  function isReducedMotion() {
    var root = document.documentElement;
    if (root && root.getAttribute('data-motion') === 'reduced') return true;
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function flushFrame() {
    rafId = 0;
    if (document.hidden || cfg.preset === 'off' || !activeHost) return;
    var root = document.documentElement;
    if ((root && root.classList.contains('is-canvas-moving')) || isReducedMotion()) {
      deactivate(activeHost);
      return;
    }
    var rect = activeHost.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    var lx = pendingX - rect.left;
    var ly = pendingY - rect.top;
    activeHost.style.setProperty('--wg-x', lx.toFixed(1) + 'px');
    activeHost.style.setProperty('--wg-y', ly.toFixed(1) + 'px');
    activeHost.style.setProperty('--wg-active', '1');

    var inGuard = !!(pendingTarget && pendingTarget.closest && pendingTarget.closest(GUARD_SELECTOR));
    var mult = inGuard ? clamp(1 - cfg.textGuard * 0.78, 0.16, 1) : 1;
    activeHost.style.setProperty('--wg-guard-mult', mult.toFixed(3));
    if (cfg.flow > 0.02) activeHost.classList.add('is-wg-hot');
    else activeHost.classList.remove('is-wg-hot');
  }

  function onPointerMove(e) {
    if (document.hidden || cfg.preset === 'off' || isReducedMotion()) return;
    var target = e.target;
    var host = target && target.closest ? target.closest(HOST_SELECTOR) : null;
    if (host !== activeHost) {
      if (activeHost) deactivate(activeHost);
      activeHost = host;
      if (activeHost) ensureLayers(activeHost);
    }
    if (!activeHost) return;
    pendingX = e.clientX;
    pendingY = e.clientY;
    pendingTarget = target;
    if (!rafId) rafId = global.requestAnimationFrame(flushFrame);
  }

  function onPointerLeaveDoc() {
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (activeHost) {
      deactivate(activeHost);
      activeHost = null;
    }
  }

  function setPreset(preset, silent) {
    var p = String(preset || 'auto').trim().toLowerCase();
    if (!VALID_PRESETS[p]) p = 'auto';
    cfg.preset = p;
    if (p === 'off' && activeHost) {
      deactivate(activeHost);
      activeHost = null;
    }
    applyRootVars();
    try { localStorage.setItem(LS_KEY, p); } catch (_) {}
    if (!silent && global.SNC_AUDIO && typeof global.SNC_AUDIO.play === 'function') {
      global.SNC_AUDIO.play('ui.toggle', { on: p !== 'off' });
    }
    return p;
  }

  function setParams(next) {
    if (!next || typeof next !== 'object') return getConfig();
    if (typeof next.intensity === 'number') cfg.intensity = clamp(next.intensity, 0, 1);
    if (typeof next.hueWidth === 'number') cfg.hueWidth = clamp(next.hueWidth, 0, 160);
    if (typeof next.dotReach === 'number') cfg.dotReach = clamp(next.dotReach, 40, 320);
    if (typeof next.flow === 'number') cfg.flow = clamp(next.flow, 0, 2);
    if (typeof next.textGuard === 'number') cfg.textGuard = clamp(next.textGuard, 0, 1);
    applyRootVars();
    return getConfig();
  }

  function getConfig() {
    return {
      preset: cfg.preset,
      intensity: cfg.intensity,
      hueWidth: cfg.hueWidth,
      dotReach: cfg.dotReach,
      flow: cfg.flow,
      textGuard: cfg.textGuard
    };
  }

  function init() {
    try {
      var saved = localStorage.getItem(LS_KEY);
      if (saved && VALID_PRESETS[saved]) cfg.preset = saved;
    } catch (_) {}
    applyRootVars();
    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerleave', onPointerLeaveDoc, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) onPointerLeaveDoc();
    });
    global.addEventListener('blur', onPointerLeaveDoc);
  }

  global.SNC_WAVE_GLOW = {
    setPreset: setPreset,
    setParams: setParams,
    getConfig: getConfig,
    refresh: applyRootVars
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
