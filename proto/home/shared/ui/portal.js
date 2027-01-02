/**
 * Infinite Canvas · 3-Act Cinematic Liquid Portal Transition (portal.js)
 * Zero-dependency GPU-composited orchestrator exposed on window.SNC_PORTAL
 */
(function initSncPortal(global) {
  'use strict';

  const TIMING = Object.freeze({
    ENTER_TOTAL: 780,
    ACT1_DIVE_END: 280,
    ACT2_START: 220,
    ACT2_END: 560,
    BEFORE_REVEAL_AT: 280,
    ACT3_START: 440,
    FLIGHT_START: 16,
    FLIGHT_END: 640,

    RETURN_TOTAL: 580,
    RETURN_CLOSE_START: 110,
    RETURN_CLOSE_END: 520,
  });

  // 第 3 幕浮岛阶梯延迟 + 自适应弹簧时长（确保全部在 780ms 归零收尾前自然落稳）
  const ISLAND_SPECS = Object.freeze([
    { selector: '.snc-top',    delay: 0,   dur: 320, exitDelay: 80 },
    { selector: '.snc-doc',    delay: 45,  dur: 290, exitDelay: 60 },
    { selector: '.snc-rail',   delay: 90,  dur: 245, exitDelay: 40 },
    { selector: '.snc-agent',  delay: 135, dur: 205, exitDelay: 20 },
    { selector: '.snc-zoomer', delay: 160, dur: 180, exitDelay: 0  },
  ]);

  const CLASS_ACTIVE = 'snc-portal-active';
  const CLASS_HOME_MASKED = 'snc-portal-home--masked';
  const CLASS_ISLAND_PREP = 'snc-portal-island--prep';
  const CLASS_ISLAND_ENTER = 'snc-portal-island--enter';
  const CLASS_ISLAND_EXIT = 'snc-portal-island--exit';

  // 防重入运行态状态机
  const state = {
    runId: 0,
    phase: 'idle', // 'idle' | 'entering' | 'returning'
    rafId: 0,
    resolveActive: null,
  };

  /* ------------------------------------------------------------------------
     基础工具与安全桥接
     ------------------------------------------------------------------------ */
  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // 晶心引力俯冲缓动（顺滑推进）
  function easeOutCubic(t) {
    const u = 1 - clamp01(t);
    return 1 - u * u * u;
  }

  // 液态破膜缓动（初破表面张力轻柔，中段顺滑加速，边缘柔和泄能）
  function easeMembraneOpen(t) {
    const x = clamp01(t);
    return x < 0.25
      ? 2.2 * x * x * x + 0.35 * x
      : 1 - Math.pow(1 - x, 3.15) * 0.92;
  }

  // 逆向归穹合拢缓动
  function easeInOutCubic(t) {
    const x = clamp01(t);
    return x < 0.5
      ? 4 * x * x * x
      : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  // FLIP 飞行贝塞尔缓动（Apple Motion 经典快速起飞 + 柔和落位）
  function easeFlight(t) {
    const x = clamp01(t);
    return 1 - Math.pow(1 - x, 3.6);
  }

  function safeCall(fn, ...args) {
    if (typeof fn !== 'function') return;
    try {
      fn(...args);
    } catch (err) {
      console.warn('[SNC_PORTAL] callback error:', err);
    }
  }

  function playAudio(eventName, payload) {
    try {
      if (global.SNC_AUDIO && typeof global.SNC_AUDIO.play === 'function') {
        global.SNC_AUDIO.play(eventName, payload);
      }
    } catch (err) {
      console.warn('[SNC_PORTAL] audio play error:', err);
    }
  }

  function setWorkspaceAudio(isWorkspace) {
    try {
      if (global.SNC_AUDIO && typeof global.SNC_AUDIO.setWorkspaceMode === 'function') {
        global.SNC_AUDIO.setWorkspaceMode(Boolean(isWorkspace));
      }
    } catch (err) {
      console.warn('[SNC_PORTAL] audio mode error:', err);
    }
  }

  function setShockwave(progress01, strength) {
    try {
      if (global.SNC_OPTICS && typeof global.SNC_OPTICS.setShockwave === 'function') {
        if (arguments.length >= 2) {
          global.SNC_OPTICS.setShockwave(progress01, strength);
        } else {
          global.SNC_OPTICS.setShockwave(progress01);
        }
      }
    } catch (err) {
      console.warn('[SNC_PORTAL] optics shockwave error:', err);
    }
  }

  function isReducedOrInstant(opts) {
    if (opts && opts.instant === true) return true;
    return document.documentElement.getAttribute('data-motion') === 'reduced';
  }

  function getHomeEl() {
    return document.getElementById('sncHome');
  }

  function getStageEl() {
    return document.getElementById('sncStage');
  }

  function getIslands() {
    const list = [];
    for (let i = 0; i < ISLAND_SPECS.length; i++) {
      const spec = ISLAND_SPECS[i];
      const el = document.querySelector(spec.selector);
      if (el) list.push({ el, spec });
    }
    return list;
  }

  function normalizeRealm(realm) {
    return realm === 'inner' ? 'inner' : 'surface';
  }

  const PALETTE_ACCENTS = Object.freeze({
    obsidian: 'rgba(235, 116, 48, 0.80)',
    bronze: 'rgba(212, 170, 94, 0.80)',
    cobalt: 'rgba(72, 136, 255, 0.80)',
    basalt: 'rgba(227, 75, 54, 0.80)',
    inkslate: 'rgba(140, 200, 182, 0.78)',
    original: 'rgba(186, 138, 255, 0.78)',
    celadon: 'rgba(116, 198, 214, 0.78)',
    parchment: 'rgba(229, 197, 133, 0.78)',
    dunhuang: 'rgba(124, 168, 255, 0.78)',
    jade: 'rgba(126, 214, 190, 0.78)',
  });

  function applyPalette(el, palette) {
    if (!el) return;
    if (typeof palette === 'string' && palette.trim()) {
      const val = palette.trim();
      el.setAttribute('data-portal-palette', val);
      if (PALETTE_ACCENTS[val]) {
        el.style.setProperty('--portal-accent', PALETTE_ACCENTS[val]);
      } else if (/^(#|rgb|hsl|oklch|oklab|color\()/i.test(val)) {
        el.style.setProperty('--portal-accent', val);
      } else {
        el.style.removeProperty('--portal-accent');
      }
    } else {
      el.removeAttribute('data-portal-palette');
      el.style.removeProperty('--portal-accent');
    }
  }

  /* ------------------------------------------------------------------------
     DOM 节点管理：#sncPortalVeil & #sncPortalFlight
     ------------------------------------------------------------------------ */
  function ensureVeil() {
    let veil = document.getElementById('sncPortalVeil');
    if (veil) return veil;

    veil = document.createElement('div');
    veil.id = 'sncPortalVeil';
    veil.setAttribute('aria-hidden', 'true');

    const clip = document.createElement('div');
    clip.className = 'snc-portal-veil__clip';

    const ring = document.createElement('div');
    ring.className = 'snc-portal-veil__ring';

    const caustic = document.createElement('div');
    caustic.className = 'snc-portal-veil__caustic';

    clip.appendChild(ring);
    clip.appendChild(caustic);
    veil.appendChild(clip);
    document.body.appendChild(veil);
    return veil;
  }

  function removeFlightEl() {
    const existing = document.getElementById('sncPortalFlight');
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }

  function setPortalVars(targets, oxPx, oyPx, radiusPx, featherPx, ringAlpha, causticDeg) {
    const ox = `${oxPx.toFixed(1)}px`;
    const oy = `${oyPx.toFixed(1)}px`;
    const r = `${Math.max(0, radiusPx).toFixed(1)}px`;
    const f = `${Math.max(0, featherPx).toFixed(1)}px`;
    const a = clamp01(ringAlpha).toFixed(3);
    const rot = `${causticDeg.toFixed(1)}deg`;

    for (let i = 0; i < targets.length; i++) {
      const el = targets[i];
      if (!el) continue;
      el.style.setProperty('--portal-ox', ox);
      el.style.setProperty('--portal-oy', oy);
      el.style.setProperty('--portal-r', r);
      el.style.setProperty('--portal-feather', f);
      el.style.setProperty('--portal-ring-alpha', a);
      el.style.setProperty('--portal-caustic-rot', rot);
    }
  }

  function clearPortalVars(el) {
    if (!el) return;
    el.style.removeProperty('--portal-ox');
    el.style.removeProperty('--portal-oy');
    el.style.removeProperty('--portal-r');
    el.style.removeProperty('--portal-feather');
    el.style.removeProperty('--portal-ring-alpha');
    el.style.removeProperty('--portal-caustic-rot');
  }

  function clearIslands() {
    const islands = getIslands();
    for (let i = 0; i < islands.length; i++) {
      const { el } = islands[i];
      el.classList.remove(CLASS_ISLAND_PREP, CLASS_ISLAND_ENTER, CLASS_ISLAND_EXIT);
      el.style.removeProperty('--portal-delay');
      el.style.removeProperty('--portal-dur');
      el.style.removeProperty('--portal-exit-delay');
    }
  }

  function cleanupTransientDOM() {
    document.documentElement.classList.remove(CLASS_ACTIVE);

    const home = getHomeEl();
    if (home) {
      home.classList.remove(CLASS_HOME_MASKED);
      home.style.removeProperty('transform');
      home.style.removeProperty('opacity');
      home.style.removeProperty('filter');
      clearPortalVars(home);
    }

    const veil = document.getElementById('sncPortalVeil');
    if (veil) {
      veil.classList.remove('is-active');
      clearPortalVars(veil);
    }

    removeFlightEl();
    clearIslands();
    setShockwave(0);
  }

  /**
   * 防重入锁：安全终止前一次未完成的 rAF 与临时状态，绝不卡死在中间态
   */
  function abortActive() {
    state.runId += 1;
    if (state.rafId) {
      global.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    const prevResolve = state.resolveActive;
    state.resolveActive = null;
    state.phase = 'idle';

    cleanupTransientDOM();

    if (prevResolve) {
      prevResolve({ cancelled: true });
    }
  }

  /* ------------------------------------------------------------------------
     FLIP 贝塞尔飞行胶囊替身工厂 (#sncPortalFlight)
     ------------------------------------------------------------------------ */
  function createFlightController(fromRect, targetEl, realm, palette) {
    if (!fromRect || fromRect.width <= 0 || fromRect.height <= 0) {
      return null;
    }

    removeFlightEl();

    const vw = global.innerWidth || 1280;
    const vh = global.innerHeight || 800;

    // 读取真实落点（若 targetEl 尚未挂载尺寸，则优雅回落至 .snc-agent 或底部中央）
    const resolvedTarget = targetEl || document.querySelector('.snc-agent');
    let rawTargetRect = resolvedTarget ? resolvedTarget.getBoundingClientRect() : null;
    if (!rawTargetRect || rawTargetRect.width < 24 || rawTargetRect.height < 16) {
      rawTargetRect = {
        left: vw * 0.5 - 220,
        top: vh - 96,
        width: Math.min(440, vw * 0.6),
        height: 54,
      };
    }

    const targetW = rawTargetRect.width;
    const targetH = rawTargetRect.height;

    const flight = document.createElement('div');
    flight.id = 'sncPortalFlight';
    flight.setAttribute('aria-hidden', 'true');
    flight.setAttribute('data-portal-realm', realm);
    applyPalette(flight, palette);

    // 标准 FLIP：元素基础尺寸设为终态 Last，飞行全程仅走纯 GPU transform
    flight.style.width = `${targetW.toFixed(1)}px`;
    flight.style.height = `${targetH.toFixed(1)}px`;
    document.body.appendChild(flight);

    const sx = fromRect.left + fromRect.width * 0.5;
    const sy = fromRect.top + fromRect.height * 0.5;
    const ex = rawTargetRect.left + targetW * 0.5;
    const ey = rawTargetRect.top + targetH * 0.5;

    // 构造柔和引力弧线控制点（向屏幕中心略微抬升，呈现液态抛物韵律）
    const dx = ex - sx;
    const dy = ey - sy;
    const arcLift = Math.max(42, Math.min(130, Math.hypot(dx, dy) * 0.24));
    const cx = (sx + ex) * 0.5 + (Math.abs(dx) < 30 ? 28 : dx * -0.08);
    const cy = Math.min(sy, ey) - arcLift;

    const startScaleX = fromRect.width / targetW;
    const startScaleY = fromRect.height / targetH;
    const halfW = targetW * 0.5;
    const halfH = targetH * 0.5;

    function update(elapsedMs) {
      const rawT = clamp01(
        (elapsedMs - TIMING.FLIGHT_START) / (TIMING.FLIGHT_END - TIMING.FLIGHT_START)
      );
      const t = easeFlight(rawT);
      const inv = 1 - t;

      // 二次贝塞尔曲线 B(t) = (1-t)^2 P0 + 2(1-t)t P1 + t^2 P2
      const x = inv * inv * sx + 2 * inv * t * cx + t * t * ex;
      const y = inv * inv * sy + 2 * inv * t * cy + t * t * ey;

      // 飞行中段加入极轻微液态速度拉伸
      const pulse = Math.sin(rawT * Math.PI);
      const scX = lerp(startScaleX, 1, t) * (1 + pulse * 0.045);
      const scY = lerp(startScaleY, 1, t) * (1 - pulse * 0.035);

      // 起飞前 10% 柔显，末段 18% 融解交棒给真实 .snc-agent 胶囊
      let alpha = 1;
      if (rawT < 0.08) {
        alpha = lerp(0.86, 1, rawT / 0.08);
      } else if (rawT > 0.80) {
        alpha = 1 - easeOutCubic((rawT - 0.80) / 0.20);
      }

      flight.style.transform =
        `translate3d(${(x - halfW).toFixed(2)}px, ${(y - halfH).toFixed(2)}px, 0) ` +
        `scale(${scX.toFixed(4)}, ${scY.toFixed(4)})`;
      flight.style.opacity = clamp01(alpha).toFixed(3);
    }

    // 立即锁定首帧坐标，杜绝首帧跳变
    update(0);

    return { update };
  }

  /* ------------------------------------------------------------------------
     正向 3 幕式转场：首页 -> 主画布 (enterCanvas, ~780ms)
     ------------------------------------------------------------------------ */
  function enterCanvas(opts) {
    const cfg = opts || {};
    abortActive();

    const home = getHomeEl();
    const stage = getStageEl();
    const realm = normalizeRealm(cfg.realm);
    const isInner = realm === 'inner';

    // 确保底层主画布全程实打实就绪
    if (stage) {
      stage.hidden = false;
      stage.style.opacity = '1';
    }

    // 极速 / 无障碍分支：0ms 瞬切并立即回调
    if (isReducedOrInstant(cfg)) {
      setWorkspaceAudio(true);
      setShockwave(0);
      safeCall(cfg.onBeforeReveal);
      if (home) home.hidden = true;
      safeCall(cfg.onDone);
      return Promise.resolve({ instant: true, cancelled: false });
    }

    const myRunId = state.runId;
    state.phase = 'entering';

    return new Promise((resolve) => {
      state.resolveActive = resolve;

      const vw = global.innerWidth || 1280;
      const vh = global.innerHeight || 800;
      const ox = vw * 0.5;
      const oy = vh * 0.5;
      const maxRadius = Math.hypot(ox, oy) + 110;

      const veil = ensureVeil();
      veil.setAttribute('data-portal-realm', realm);
      applyPalette(veil, cfg.palette);

      document.documentElement.classList.add(CLASS_ACTIVE);

      // 让浮岛在幕布背后就位待命（opacity: 0 + 极微位移）
      const islands = getIslands();
      for (let i = 0; i < islands.length; i++) {
        const { el, spec } = islands[i];
        el.classList.remove(CLASS_ISLAND_ENTER, CLASS_ISLAND_EXIT);
        el.classList.add(CLASS_ISLAND_PREP);
        el.style.setProperty('--portal-delay', `${spec.delay}ms`);
        el.style.setProperty('--portal-dur', `${spec.dur}ms`);
      }

      if (home) {
        home.hidden = false;
        home.style.opacity = '1';
        home.style.transform = 'scale(1) translateZ(0)';
        setPortalVars([home, veil], ox, oy, 0, 0, 0, 0);
      }

      // 第 1 幕触发：通知首页 3D 晶心镜头俯冲 + 音频系统
      safeCall(cfg.onDiveHome, true);
      playAudio('portal.enterCanvas', { isInner });
      setWorkspaceAudio(true);

      // 若来自首页胶囊，生成 FLIP 液态毛玻璃飞行替身
      const flightCtrl = createFlightController(cfg.fromCapsuleRect, cfg.targetEl, realm, cfg.palette);

      let act2Started = false;
      let didBeforeReveal = false;
      let act3Started = false;
      const startTime = performance.now();

      function tick(now) {
        if (myRunId !== state.runId) return;

        const elapsed = now - startTime;

        // ── 第 1 幕（0–280ms · 晶心引力俯冲）──────────────────────────────
        if (home) {
          const diveT = easeOutCubic(elapsed / TIMING.ACT1_DIVE_END);
          const scale = lerp(1, 1.06, diveT);
          home.style.transform = `scale(${scale.toFixed(4)}) translateZ(0)`;
        }

        if (flightCtrl) {
          flightCtrl.update(elapsed);
        }

        // ── 280ms 准点触发 onBeforeReveal（主画布卡片与助手准备）─────────
        if (!didBeforeReveal && elapsed >= TIMING.BEFORE_REVEAL_AT) {
          didBeforeReveal = true;
          safeCall(cfg.onBeforeReveal);
        }

        // ── 第 2 幕（220–560ms · 液态折光膜破界涟漪）───────────────────────
        if (elapsed >= TIMING.ACT2_START && elapsed <= TIMING.ACT2_END + 40) {
          if (!act2Started) {
            act2Started = true;
            veil.classList.add('is-active');
            if (home) home.classList.add(CLASS_HOME_MASKED);
          }

          const rawP = clamp01(
            (elapsed - TIMING.ACT2_START) / (TIMING.ACT2_END - TIMING.ACT2_START)
          );
          const easedP = clamp01(easeMembraneOpen(rawP));
          const radius = easedP * maxRadius;
          // 羽化半径随水滴半径平滑生长，确保 r=0 时零针孔、中段如丝绸液膜
          const feather = Math.min(62, radius * 0.58);

          // 折光环透明度：平滑起光 -> 饱满色散 -> 破屏柔隐
          let ringAlpha;
          if (rawP < 0.16) {
            ringAlpha = easeOutCubic(rawP / 0.16);
          } else if (rawP > 0.72) {
            ringAlpha = 1 - easeOutCubic((rawP - 0.72) / 0.28);
          } else {
            ringAlpha = 1;
          }

          const causticDeg = lerp(-18, 42, easedP);
          setPortalVars([home, veil], ox, oy, radius, feather, ringAlpha, causticDeg);

          // 同步驱动阶段 1 光学折光引擎，并将 SVG 冲击波滤镜实时挂载到 #sncHome 膜层（仅 Chromium 引擎）
          const opticsSvgOk = global.SNC_OPTICS &&
            typeof global.SNC_OPTICS.getQuality === 'function' &&
            global.SNC_OPTICS.getQuality() !== 'off' &&
            (typeof global.SNC_OPTICS.supportsSvgBackdrop !== 'function' || global.SNC_OPTICS.supportsSvgBackdrop());
          setShockwave(rawP < 1 ? easedP : 0, 34);
          if (home && opticsSvgOk) {
            if (rawP > 0 && rawP < 0.98) {
              home.style.filter = 'url(#snc-portal-shockwave)';
            } else {
              home.style.removeProperty('filter');
            }
          }

          if (rawP >= 1) {
            veil.classList.remove('is-active');
            if (home) {
              home.style.opacity = '0';
              home.style.removeProperty('filter');
            }
          }
        }

        // ── 第 3 幕（440–780ms · 毛玻璃浮岛错峰弹簧凝结）───────────────────
        if (!act3Started && elapsed >= TIMING.ACT3_START) {
          act3Started = true;
          for (let i = 0; i < islands.length; i++) {
            const { el } = islands[i];
            el.classList.remove(CLASS_ISLAND_PREP);
            el.classList.add(CLASS_ISLAND_ENTER);
          }
        }

        // ── 780ms 完整归零收尾（或切后台时立即安全收口）───────────────────
        if (elapsed >= TIMING.ENTER_TOTAL || document.hidden) {
          state.rafId = 0;
          state.phase = 'idle';
          state.resolveActive = null;

          cleanupTransientDOM();
          if (home) home.hidden = true;
          safeCall(cfg.onDone);
          resolve({ instant: Boolean(document.hidden), cancelled: false });
          return;
        }

        state.rafId = global.requestAnimationFrame(tick);
      }

      state.rafId = global.requestAnimationFrame(tick);
    });
  }

  /* ------------------------------------------------------------------------
     逆向转场：主画布 -> 首页 (returnHome, ~580ms · 收卷归穹)
     ------------------------------------------------------------------------ */
  function returnHome(opts) {
    const cfg = opts || {};
    abortActive();

    const home = getHomeEl();
    const realm = normalizeRealm(cfg.realm);
    const isInner = realm === 'inner';

    // 极速 / 无障碍分支
    if (isReducedOrInstant(cfg)) {
      setWorkspaceAudio(false);
      setShockwave(0);
      if (home) home.hidden = false;
      safeCall(cfg.onDiveHome, false);
      safeCall(cfg.onBeforeReveal);
      safeCall(cfg.onDone);
      return Promise.resolve({ instant: true, cancelled: false });
    }

    const myRunId = state.runId;
    state.phase = 'returning';

    return new Promise((resolve) => {
      state.resolveActive = resolve;

      const vw = global.innerWidth || 1280;
      const vh = global.innerHeight || 800;
      const ox = vw * 0.5;
      const oy = vh * 0.5;
      const maxRadius = Math.hypot(ox, oy) + 110;

      const veil = ensureVeil();
      veil.setAttribute('data-portal-realm', realm);
      applyPalette(veil, cfg.palette);

      document.documentElement.classList.add(CLASS_ACTIVE);

      // 提前唤醒 #sncHome 并通知宿主恢复 WebGL 帧循环，同时初始遮罩孔洞全开（完全透出主画布）
      if (home) {
        home.hidden = false;
        home.style.opacity = '1';
        home.style.transform = 'scale(1.045) translateZ(0)';
        home.classList.add(CLASS_HOME_MASKED);
        setPortalVars([home, veil], ox, oy, maxRadius, 62, 0, 36);
      }

      safeCall(cfg.onDiveHome, false);
      safeCall(cfg.onBeforeReveal);
      playAudio('portal.returnHome', { isInner });
      setWorkspaceAudio(false);

      // 浮岛先轻巧向外微退
      const islands = getIslands();
      for (let i = 0; i < islands.length; i++) {
        const { el, spec } = islands[i];
        el.classList.remove(CLASS_ISLAND_PREP, CLASS_ISLAND_ENTER);
        el.style.setProperty('--portal-exit-delay', `${spec.exitDelay}ms`);
        el.classList.add(CLASS_ISLAND_EXIT);
      }

      let veilShown = false;
      const startTime = performance.now();

      function tick(now) {
        if (myRunId !== state.runId) return;

        const elapsed = now - startTime;

        // 液态水晶膜从四周柔和向中心合拢揭开星穹首页
        if (elapsed >= TIMING.RETURN_CLOSE_START) {
          if (!veilShown) {
            veilShown = true;
            veil.classList.add('is-active');
          }

          const rawP = clamp01(
            (elapsed - TIMING.RETURN_CLOSE_START) /
              (TIMING.RETURN_CLOSE_END - TIMING.RETURN_CLOSE_START)
          );
          const easedP = easeInOutCubic(rawP);

          const radius = (1 - easedP) * maxRadius;
          const feather = Math.min(58, radius * 0.58);

          // 首页镜头从 1.045 柔和退回 1.0 稳定星穹视角
          if (home) {
            const scale = lerp(1.045, 1, easedP);
            home.style.transform = `scale(${scale.toFixed(4)}) translateZ(0)`;
          }

          // 折光波纹柔和合拢，并在中心闭合瞬间自然消散
          let ringAlpha;
          if (rawP < 0.2) {
            ringAlpha = easeOutCubic(rawP / 0.2) * 0.9;
          } else if (rawP > 0.78) {
            ringAlpha = (1 - easeOutCubic((rawP - 0.78) / 0.22)) * 0.9;
          } else {
            ringAlpha = 0.9;
          }

          const causticDeg = lerp(36, -12, easedP);
          setPortalVars([home, veil], ox, oy, radius, feather, ringAlpha, causticDeg);

          // 向心收拢冲击波：中段轻微折光，闭合后归零（仅 Chromium 引擎）
          const opticsSvgOk = global.SNC_OPTICS &&
            typeof global.SNC_OPTICS.getQuality === 'function' &&
            global.SNC_OPTICS.getQuality() !== 'off' &&
            (typeof global.SNC_OPTICS.supportsSvgBackdrop !== 'function' || global.SNC_OPTICS.supportsSvgBackdrop());
          const shockProgress = rawP < 1 ? Math.sin(rawP * Math.PI) * 0.65 : 0;
          setShockwave(shockProgress, 24);
          if (home && opticsSvgOk) {
            if (rawP > 0.04 && rawP < 0.96) {
              home.style.filter = 'url(#snc-portal-shockwave)';
            } else {
              home.style.removeProperty('filter');
            }
          }

          if (rawP >= 1) {
            veil.classList.remove('is-active');
            if (home) {
              home.classList.remove(CLASS_HOME_MASKED);
              home.style.removeProperty('filter');
            }
          }
        }

        // 580ms 完整收尾（或切后台时立即安全收口）
        if (elapsed >= TIMING.RETURN_TOTAL || document.hidden) {
          state.rafId = 0;
          state.phase = 'idle';
          state.resolveActive = null;

          cleanupTransientDOM();
          if (home) home.hidden = false;
          safeCall(cfg.onDone);
          resolve({ instant: Boolean(document.hidden), cancelled: false });
          return;
        }

        state.rafId = global.requestAnimationFrame(tick);
      }

      state.rafId = global.requestAnimationFrame(tick);
    });
  }

  /* ------------------------------------------------------------------------
     对外暴露 window.SNC_PORTAL
     ------------------------------------------------------------------------ */
  global.SNC_PORTAL = Object.freeze({
    TIMING,
    enterCanvas,
    returnHome,
    cancel: abortActive,
    isTransitioning: function isTransitioning() {
      return state.phase !== 'idle';
    },
    getPhase: function getPhase() {
      return state.phase;
    },
  });
})(window);