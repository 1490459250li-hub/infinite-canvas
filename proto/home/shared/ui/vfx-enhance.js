/* ==========================================================================
 * 《无限画布》 P1 高感知动效控制器 (vfx-enhance.js)
 * Zero Dependencies · 0 Idle rAF · Event-Delegated · Reduced-Motion & Hidden Safe
 * Global : window.SNC_VFX
 * ========================================================================== */
(function (global) {
  'use strict';

  var REVEAL_MS = 740;
  var DOCK_SIGMA = 62;
  var DOCK_MAX_BOOST = 0.11;

  function isReducedMotion() {
    try {
      var de = document.documentElement;
      if (de && de.getAttribute('data-motion') === 'reduced') return true;
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function isCanvasMoving() {
    var de = document.documentElement;
    return !!(de && de.classList.contains('is-canvas-moving'));
  }

  function currentSkin() {
    var de = document.documentElement;
    return (de && de.getAttribute('data-skin')) || 'liquid';
  }

  /* ── 1. AI 生图完成显影（Optical Sharpen / Halftone 自动适配皮肤） ────── */
  function revealImage(containerEl, opts) {
    if (!containerEl || isReducedMotion() || document.hidden) return false;
    var mode = (opts && opts.mode) || '';
    if (!mode) {
      var sk = currentSkin();
      mode = (sk === 'nothing' || sk === 'editorial') ? 'halftone' : 'optical';
    }
    var cls = mode === 'halftone' ? 'snc-reveal-halftone' : 'snc-reveal-optical';
    containerEl.classList.remove('snc-reveal-optical', 'snc-reveal-halftone');
    // Force reflow only if re-triggering on same container
    if (containerEl._sncRevTimer) {
      clearTimeout(containerEl._sncRevTimer);
      void containerEl.offsetWidth;
    }
    containerEl.classList.add(cls);
    containerEl._sncRevTimer = setTimeout(function () {
      containerEl._sncRevTimer = 0;
      containerEl.classList.remove('snc-reveal-optical', 'snc-reveal-halftone');
    }, REVEAL_MS);
    return true;
  }

  /* ── 2. 共享昼↔宵源点圆形日蚀 View Transitions 切换 ───────────────────── */
  var activeVt = null;
  function triggerThemeIris(applyFn, clientX, clientY, opts) {
    if (typeof applyFn !== 'function') return false;
    var reduced = isReducedMotion() || document.hidden || (opts && opts.instant);
    if (reduced || typeof document.startViewTransition !== 'function') {
      applyFn();
      return false;
    }
    if (activeVt) {
      try { if (typeof activeVt.skipTransition === 'function') activeVt.skipTransition(); } catch (_e) {}
      activeVt = null;
      document.documentElement.classList.remove('snc-eclipse-vt');
      applyFn();
      return false;
    }
    var vw = global.innerWidth || 1280;
    var vh = global.innerHeight || 800;
    var hasOrigin = typeof clientX === 'number' && isFinite(clientX) &&
      typeof clientY === 'number' && isFinite(clientY) && (clientX > 0 || clientY > 0);
    var ox = hasOrigin ? clientX : (vw * 0.5);
    var oy = hasOrigin ? clientY : (vh * 0.5);
    var maxR = Math.hypot(Math.max(ox, vw - ox), Math.max(oy, vh - oy));
    var duration = (opts && typeof opts.duration === 'number') ? opts.duration : 460;

    try {
      document.documentElement.classList.add('snc-eclipse-vt');
      var vt = document.startViewTransition(function () {
        applyFn();
      });
      activeVt = vt;
      vt.ready.then(function () {
        if (activeVt !== vt) return;
        document.documentElement.animate(
          {
            clipPath: [
              'circle(0px at ' + ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px)',
              'circle(' + Math.ceil(maxR) + 'px at ' + ox.toFixed(1) + 'px ' + oy.toFixed(1) + 'px)'
            ]
          },
          {
            duration: duration,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)'
          }
        );
      }).catch(function () {});
      vt.finished.finally(function () {
        if (activeVt === vt) activeVt = null;
        document.documentElement.classList.remove('snc-eclipse-vt');
      });
      return true;
    } catch (_e) {
      activeVt = null;
      document.documentElement.classList.remove('snc-eclipse-vt');
      applyFn();
      return false;
    }
  }

  /* ── 3. 左侧悬浮工具栏轻量弹簧微磁吸（零空转 rAF） ────────────────────── */
  var dockCleanups = [];
  function bindRailDock(railEl) {
    if (!railEl || railEl._sncDockBound) return;
    railEl._sncDockBound = true;

    var rafId = 0;
    var pointerY = 0;
    var dirty = false;

    function getItems() {
      return railEl.querySelectorAll('.snc-tool, .snc-rail-btn');
    }

    function resetDock() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      dirty = false;
      railEl.classList.remove('is-dock-hot');
      var items = getItems();
      for (var i = 0; i < items.length; i++) {
        items[i].style.removeProperty('--rail-scale');
        items[i].style.removeProperty('--rail-tx');
      }
    }

    function flushDock() {
      rafId = 0;
      if (!dirty) return;
      dirty = false;
      if (document.hidden || isReducedMotion() || isCanvasMoving()) {
        resetDock();
        return;
      }
      var items = getItems();
      if (!items.length) return;
      railEl.classList.add('is-dock-hot');

      // Read phase first to avoid layout thrashing
      var rects = new Array(items.length);
      for (var i = 0; i < items.length; i++) {
        rects[i] = items[i].getBoundingClientRect();
      }

      // Write phase
      for (var j = 0; j < items.length; j++) {
        var r = rects[j];
        if (!r || r.height <= 0) continue;
        var cy = r.top + r.height * 0.5;
        var dist = Math.abs(pointerY - cy);
        var w = Math.exp(-(dist * dist) / (2 * DOCK_SIGMA * DOCK_SIGMA));
        var scale = 1 + w * DOCK_MAX_BOOST;
        var tx = w * 1.8;
        items[j].style.setProperty('--rail-scale', scale.toFixed(4));
        items[j].style.setProperty('--rail-tx', tx.toFixed(2) + 'px');
      }
    }

    railEl.addEventListener('pointermove', function (e) {
      if (document.hidden || isReducedMotion() || isCanvasMoving()) return;
      pointerY = e.clientY;
      dirty = true;
      if (!rafId) rafId = global.requestAnimationFrame(flushDock);
    }, { passive: true });

    railEl.addEventListener('pointerleave', resetDock, { passive: true });
    dockCleanups.push(resetDock);
  }

  /* ── 4. 选中卡片轻量镜面扫光（GlareHover · 仅作用于 .snc-node.is-sel） ── */
  var activeGlareCard = null;
  var glareRaf = 0;
  var glareX = 0;
  var glareY = 0;

  function ensureGlareLayer(card) {
    var body = card && card.querySelector('.snc-node-body');
    if (!body) return null;
    var layer = body.querySelector('.snc-glare-layer');
    if (!layer) {
      layer = document.createElement('span');
      layer.className = 'snc-glare-layer';
      layer.setAttribute('aria-hidden', 'true');
      body.appendChild(layer);
    }
    return layer;
  }

  function clearCardGlare() {
    if (glareRaf) {
      global.cancelAnimationFrame(glareRaf);
      glareRaf = 0;
    }
    if (activeGlareCard) {
      var layer = activeGlareCard.querySelector('.snc-glare-layer');
      if (layer) layer.style.setProperty('--glare-o', '0');
      activeGlareCard = null;
    }
  }

  function flushCardGlare() {
    glareRaf = 0;
    if (!activeGlareCard || document.hidden || isReducedMotion() || isCanvasMoving()) {
      clearCardGlare();
      return;
    }
    if (!activeGlareCard.classList.contains('is-sel') || activeGlareCard.classList.contains('is-gen-busy')) {
      clearCardGlare();
      return;
    }
    var layer = ensureGlareLayer(activeGlareCard);
    if (!layer) return;
    var rect = activeGlareCard.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;
    layer.style.setProperty('--glare-x', (glareX - rect.left).toFixed(1) + 'px');
    layer.style.setProperty('--glare-y', (glareY - rect.top).toFixed(1) + 'px');
    layer.style.setProperty('--glare-o', '1');
  }

  function bindCardGlare(rootEl) {
    if (!rootEl || rootEl._sncGlareBound) return;
    rootEl._sncGlareBound = true;

    rootEl.addEventListener('pointermove', function (e) {
      if (document.hidden || isReducedMotion() || isCanvasMoving()) {
        if (activeGlareCard) clearCardGlare();
        return;
      }
      var card = e.target && e.target.closest ? e.target.closest('.snc-node.is-sel:not(.is-gen-busy)') : null;
      if (card !== activeGlareCard) {
        if (activeGlareCard) clearCardGlare();
        activeGlareCard = card;
      }
      if (!activeGlareCard) return;
      glareX = e.clientX;
      glareY = e.clientY;
      if (!glareRaf) glareRaf = global.requestAnimationFrame(flushCardGlare);
    }, { passive: true });

    rootEl.addEventListener('pointerleave', clearCardGlare, { passive: true });
  }

  function resetAllInteractive() {
    clearCardGlare();
    for (var i = 0; i < dockCleanups.length; i++) {
      try { dockCleanups[i](); } catch (_e) {}
    }
  }

  function autoBoot() {
    var rail = document.querySelector('#snc .snc-rail');
    if (rail) bindRailDock(rail);
    var stage = document.getElementById('sncStage') || document.getElementById('snc');
    if (stage) bindCardGlare(stage);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) resetAllInteractive();
    });
    global.addEventListener('blur', resetAllInteractive);
  }

  global.SNC_VFX = Object.freeze({
    revealImage: revealImage,
    triggerThemeIris: triggerThemeIris,
    bindRailDock: bindRailDock,
    bindCardGlare: bindCardGlare,
    resetAll: resetAllInteractive
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoBoot, { once: true });
  } else {
    autoBoot();
  }
})(typeof window !== 'undefined' ? window : this);
