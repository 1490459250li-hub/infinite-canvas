/* ==========================================================================
 * 《无限画布》阶段 4 · DITHER/UI 点阵交互控制器 (dither-ui.js)
 * Zero WebGL · Zero Dependencies · Strictly Active Under data-skin="nothing"
 * Primitives:
 *   1. Hold-to-Confirm Bayer Dither Fill (destructive confirms ONLY)
 *   2. Bayer 4x4 Ordered-Dither 3D Status Globe (20fps throttled, 0% idle CPU)
 *   3. Toast Countdown Sync & Auto-Enhancer for real canvas.html modals/tasks
 * Global: window.SNC_DITHER_UI
 * ========================================================================== */
(function (global) {
  'use strict';

  var HOLD_DEFAULT_MS = 680;
  var BAYER4 = [
    0,  8,  2, 10,
    12, 4, 14,  6,
    3, 11,  1,  9,
    15, 7, 13,  5
  ];

  var globes = new Set();
  var globeRaf = 0;
  var lastGlobeTs = 0;

  function isNothingSkin() {
    var root = document.documentElement;
    return !!(root && root.getAttribute('data-skin') === 'nothing');
  }

  function isReducedMotion() {
    try {
      return (document.documentElement.getAttribute('data-motion') === 'reduced') ||
             (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_) {
      return false;
    }
  }

  function isZhLang() {
    var lang = '';
    try {
      lang = document.documentElement.getAttribute('data-lang')
          || localStorage.getItem('snc.lang')
          || localStorage.getItem('snc.lang.v1')
          || navigator.language || 'zh-CN';
    } catch (_) { lang = 'zh-CN'; }
    return /^zh/i.test(lang);
  }

  function TT(key, fallback) {
    if (typeof global.SNC_T === 'function') {
      var v = global.SNC_T(key, fallback);
      if (v) return v;
    }
    return fallback;
  }

  function readColor(prop, fallback) {
    try {
      var host = document.getElementById('snc') || document.documentElement;
      var tmp = document.createElement('span');
      tmp.style.color = 'var(' + prop + ',' + fallback + ')';
      tmp.style.display = 'none';
      host.appendChild(tmp);
      var rgb = global.getComputedStyle(tmp).color;
      host.removeChild(tmp);
      return rgb || fallback;
    } catch (_) {
      return fallback;
    }
  }

  /* ── 1. 高危操作「长按点阵充能确认」引擎 ────────────────────────────────── */
  function attachHold(btn, opts) {
    if (!btn || btn._dtHoldBound) return;
    btn._dtHoldBound = true;
    opts = opts || {};
    var holdMs = Number(btn.getAttribute('data-dither-ms') || opts.durationMs || HOLD_DEFAULT_MS);
    if (!isFinite(holdMs) || holdMs < 250) holdMs = HOLD_DEFAULT_MS;

    var rafId = 0;
    var holding = false;
    var startTs = 0;
    var progress = 0;
    var armedPass = false;
    var hintEl = null;

    function findHint() {
      if (hintEl && hintEl.isConnected) return hintEl;
      var foot = btn.closest('.snc-dlg-f, .snc-quit-acts');
      if (!foot) return null;
      hintEl = foot.querySelector('.snc-dt-hold-hint');
      if (!hintEl) {
        hintEl = document.createElement('span');
        hintEl.className = 'snc-dt-hold-hint';
        hintEl.textContent = TT('dither.holdTip', isZhLang() ? '长按确认以防误操作' : 'Hold to confirm');
        foot.insertBefore(hintEl, foot.firstChild);
      }
      return hintEl;
    }

    function setP(p) {
      progress = Math.max(0, Math.min(1, p));
      btn.style.setProperty('--dt-p', progress.toFixed(4));
      var h = findHint();
      if (h) {
        if (holding) {
          h.textContent = TT('dither.holding', isZhLang() ? '充能确认' : 'Confirming') + ' ' + Math.round(progress * 100) + '%';
        } else if (progress <= 0.001) {
          h.textContent = TT('dither.holdTip', isZhLang() ? '长按确认以防误操作' : 'Hold to confirm');
        }
      }
    }

    function stopTimers() {
      if (rafId) {
        global.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function drain() {
      stopTimers();
      holding = false;
      btn.classList.remove('is-dt-holding');
      function stepDrain() {
        if (holding) return;
        setP(progress - 0.14);
        if (progress > 0.005) {
          rafId = global.requestAnimationFrame(stepDrain);
        } else {
          setP(0);
          rafId = 0;
        }
      }
      if (progress > 0) rafId = global.requestAnimationFrame(stepDrain);
    }

    function complete() {
      stopTimers();
      holding = false;
      setP(1);
      btn.classList.remove('is-dt-holding');
      btn.classList.add('is-dt-done');
      var h = findHint();
      if (h) h.textContent = TT('dither.confirmed', isZhLang() ? '已确认执行' : 'Confirmed');
      if (global.SNC_AUDIO && typeof global.SNC_AUDIO.play === 'function') {
        try { global.SNC_AUDIO.play('ui.toggle', { on: true }); } catch (_) {}
      }
      armedPass = true;
      btn.click();
      setTimeout(function () {
        btn.classList.remove('is-dt-done');
        setP(0);
      }, 260);
    }

    function beginHold() {
      if (!isNothingSkin() || btn.disabled) return;
      findHint();
      stopTimers();
      holding = true;
      startTs = performance.now() - progress * holdMs;
      btn.classList.add('is-dt-holding');
      btn.classList.remove('is-dt-nudge', 'is-dt-done');

      function tick(now) {
        if (!holding) return;
        var p = (now - startTs) / holdMs;
        if (p >= 1) {
          complete();
          return;
        }
        setP(p);
        rafId = global.requestAnimationFrame(tick);
      }
      rafId = global.requestAnimationFrame(tick);
    }

    // 捕获阶段拦截轻点：点阵皮肤下必须长按完成才放行高危点击；其余 6 皮肤原样放行
    btn.addEventListener('click', function (ev) {
      if (!isNothingSkin()) return;
      if (armedPass) {
        armedPass = false;
        return;
      }
      ev.preventDefault();
      ev.stopImmediatePropagation();
      btn.classList.remove('is-dt-nudge');
      void btn.offsetWidth;
      btn.classList.add('is-dt-nudge');
      var h = findHint();
      if (h) h.textContent = TT('dither.holdTip', isZhLang() ? '请长按确认以防误操作' : 'Hold button to confirm');
    }, true);

    btn.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (!isNothingSkin()) return;
      try { btn.setPointerCapture(ev.pointerId); } catch (_) {}
      beginHold();
    });
    btn.addEventListener('pointerup', function () { if (holding) drain(); });
    btn.addEventListener('pointercancel', function () { if (holding) drain(); });
    btn.addEventListener('lostpointercapture', function () { if (holding) drain(); });

    btn.addEventListener('keydown', function (ev) {
      if (!isNothingSkin()) return;
      if ((ev.key === 'Enter' || ev.key === ' ') && !ev.repeat) {
        ev.preventDefault();
        beginHold();
      }
    });
    btn.addEventListener('keyup', function (ev) {
      if ((ev.key === 'Enter' || ev.key === ' ') && holding) {
        ev.preventDefault();
        drain();
      }
    });
    btn.addEventListener('blur', function () { if (holding) drain(); });

    // 初始化提示条（仅 nothing 皮肤通过 CSS 显示）
    findHint();
  }

  /* ── 2. 轻量 Bayer 4x4 旋转点阵状态星仪球（零 WebGL · 0% 闲置 CPU） ────── */
  function drawGlobeFrame(inst, angle) {
    var ctx = inst.ctx;
    var n = inst.grid;
    var scale = inst.scale;
    var cw = n * scale;
    ctx.clearRect(0, 0, cw, cw);

    var inkCol = inst.inkCol;
    var accentCol = inst.accentCol;
    var half = (n - 1) * 0.5;
    var r = n * 0.44;
    var invR = 1 / r;
    var cosA = Math.cos(angle), sinA = Math.sin(angle);
    var tilt = 0.38; // ~22 deg axial tilt
    var cosT = Math.cos(tilt), sinT = Math.sin(tilt);

    // 指向左上前方的主光源
    var lx = -0.52, ly = -0.44, lz = 0.73;

    for (var py = 0; py < n; py++) {
      var ny = (py - half) * invR;
      var ny2 = ny * ny;
      for (var px = 0; px < n; px++) {
        var nx = (px - half) * invR;
        var d2 = nx * nx + ny2;
        if (d2 > 1.0) continue;
        var nz = Math.sqrt(1.0 - d2);

        // 旋转经纬网格采样
        var ty = ny * cosT - nz * sinT;
        var tz = ny * sinT + nz * cosT;
        var rx = nx * cosA + tz * sinA;
        var rz = -nx * sinA + tz * cosA;
        var lon = Math.atan2(rx, rz);
        var lat = Math.asin(Math.max(-1, Math.min(1, ty)));

        var merid = Math.abs(Math.sin(lon * 4.0));
        var paral = Math.abs(Math.sin(lat * 3.0));
        var isGrid = (merid < 0.14 || paral < 0.14);

        var diff = Math.max(0, nx * lx + ny * ly + nz * lz);
        var rim = Math.pow(1.0 - nz, 2.2) * 0.55;
        var lum = Math.min(1, 0.12 + diff * 0.76 + rim + (isGrid ? 0.24 : 0));

        var bayer = (BAYER4[(py & 3) * 4 + (px & 3)] + 0.5) / 16.0;
        if (lum > bayer) {
          ctx.fillStyle = (isGrid && diff > 0.35) ? accentCol : inkCol;
          ctx.fillRect(px * scale, py * scale, scale, scale);
        }
      }
    }
  }

  function refreshGlobeColors(inst) {
    inst.inkCol = readColor('--nt-ink', '#e6effc');
    inst.accentCol = readColor('--nt-pip', '#7cc4fa');
  }

  function tickGlobes(ts) {
    globeRaf = 0;
    if (document.hidden || !globes.size) return;

    var root = document.documentElement;
    if (root && root.classList.contains('is-canvas-moving')) {
      if (!isReducedMotion()) {
        globeRaf = global.requestAnimationFrame(tickGlobes);
      }
      return;
    }

    var anyRunning = false;
    var step = (ts - lastGlobeTs) >= 48; // ~20fps throttle
    if (step) lastGlobeTs = ts;

    globes.forEach(function (inst) {
      if (!inst.el.isConnected) {
        globes.delete(inst);
        return;
      }
      if (!isNothingSkin() && !inst.force) return;
      if (inst.paused) return;

      anyRunning = true;
      if (step || !inst.drawnOnce) {
        inst.drawnOnce = true;
        if (ts - inst.colorTs > 1200) {
          refreshGlobeColors(inst);
          inst.colorTs = ts;
        }
        if (!isReducedMotion()) inst.angle += 0.085;
        drawGlobeFrame(inst, inst.angle);
      }
    });

    if (anyRunning && !isReducedMotion()) {
      globeRaf = global.requestAnimationFrame(tickGlobes);
    }
  }

  function ensureGlobeLoop() {
    if (!globeRaf && globes.size && !document.hidden) {
      globeRaf = global.requestAnimationFrame(tickGlobes);
    }
  }

  function mountGlobe(container, opts) {
    if (!container) return null;
    if (container._dtGlobe) return container._dtGlobe;
    opts = opts || {};
    var size = opts.size || 22;
    var grid = size >= 40 ? 24 : 16;
    var scale = Math.max(1, Math.round(size / grid));
    var pxSize = grid * scale;

    var wrap = document.createElement('span');
    wrap.className = 'snc-dt-globe';
    wrap.setAttribute('aria-hidden', 'true');
    if (opts.force) wrap.style.display = 'inline-flex';

    var canvas = document.createElement('canvas');
    canvas.width = pxSize;
    canvas.height = pxSize;
    canvas.style.width = size + 'px';
    canvas.style.height = size + 'px';
    wrap.appendChild(canvas);

    if (opts.prepend && container.firstChild) container.insertBefore(wrap, container.firstChild);
    else container.appendChild(wrap);

    var inst = {
      el: wrap,
      canvas: canvas,
      ctx: canvas.getContext('2d'),
      grid: grid,
      scale: scale,
      angle: 0.4,
      force: !!opts.force,
      paused: false,
      drawnOnce: false,
      colorTs: 0,
      inkCol: '#e6effc',
      accentCol: '#7cc4fa',
      destroy: function () {
        globes.delete(inst);
        if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
        container._dtGlobe = null;
      }
    };
    refreshGlobeColors(inst);
    drawGlobeFrame(inst, inst.angle);
    container._dtGlobe = inst;
    globes.add(inst);
    ensureGlobeLoop();
    return inst;
  }

  /* ── 3. 自动扫描真实 canvas.html 高危确认按钮与思考/生图等待态 ──────────── */
  function scanAndBind(root) {
    var scope = root || document;
    var holdTargets = scope.querySelectorAll('[data-dither-hold="1"], #sncConfirmYes, #sncQuit button[data-act="discard"]');
    for (var i = 0; i < holdTargets.length; i++) {
      attachHold(holdTargets[i]);
    }
    var typings = scope.querySelectorAll('.snc-ag-typing');
    for (var j = 0; j < typings.length; j++) {
      if (!typings[j]._dtGlobe) mountGlobe(typings[j], { size: 18, prepend: true });
    }
    var pills = scope.querySelectorAll('.snc-gen-stagepill');
    for (var k = 0; k < pills.length; k++) {
      if (!pills[k]._dtGlobe) mountGlobe(pills[k], { size: 18, prepend: true });
    }
  }

  function init() {
    scanAndBind(document);

    // 监听皮肤切换，切到 nothing 时立即唤醒星仪球与配色
    if (typeof MutationObserver === 'function') {
      var skinObs = new MutationObserver(function () {
        globes.forEach(function (inst) {
          refreshGlobeColors(inst);
          drawGlobeFrame(inst, inst.angle);
        });
        ensureGlobeLoop();
      });
      skinObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin', 'data-realm', 'data-palette'] });

      var snc = document.getElementById('snc') || document.body;
      var domObs = new MutationObserver(function (muts) {
        if (!isNothingSkin()) return;
        for (var i = 0; i < muts.length; i++) {
          var added = muts[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            var nd = added[j];
            if (nd && nd.nodeType === 1) scanAndBind(nd);
          }
        }
      });
      domObs.observe(snc, { childList: true, subtree: true });
    }

    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) ensureGlobeLoop();
    });
  }

  global.SNC_DITHER_UI = {
    attachHold: attachHold,
    mountGlobe: mountGlobe,
    scan: function () { scanAndBind(document); },
    isActive: isNothingSkin
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
