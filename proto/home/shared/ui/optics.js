/* ==========================================================================
 * 《无限画布》 Infinite Canvas — Liquid Glass Optical Refraction Engine (optics.js)
 * Target : Windows WebView2 / macOS WKWebView / Linux Chromium · Zero Dependencies
 * Global : window.SNC_OPTICS
 * ========================================================================== */
(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var XLINK_NS = 'http://www.w3.org/1999/xlink';
  var SVG_ID = 'sncOpticsSvg';
  var GUARD_STYLE_ID = 'sncOpticsGuard';
  var DRAG_DEBOUNCE_MS = 140;

  /**
   * Detects whether the host engine supports SVG url(#...) inside backdrop-filter.
   * Chromium (WebView2 / Chrome / Linux Chromium / Edge) supports SVG displacement
   * inside backdrop-filter; WebKit (macOS WKWebView / Safari) and Gecko reject or
   * invalidate the entire backdrop-filter declaration when url(#...) is appended.
   */
  function detectBackdropSvgSupport() {
    try {
      var ua = (global.navigator && global.navigator.userAgent) ? String(global.navigator.userAgent) : '';
      var isChromium = /(?:Chrome|Chromium|Edg|OPR|CriOS)\//i.test(ua);
      if (!isChromium) return false;
      if (global.CSS && typeof global.CSS.supports === 'function') {
        return global.CSS.supports('backdrop-filter', 'blur(8px) url(#snc-lens-pill)');
      }
      return true;
    } catch (_e) {
      return false;
    }
  }

  var PRESETS = {
    high: {
      pill: 12,
      pillDispersion: 0.12,
      island: 8.5,
      modal: 6.5,
      shockDispersion: 0.14
    },
    balanced: {
      pill: 8,
      pillDispersion: 0,
      island: 5.5,
      modal: 4.5,
      shockDispersion: 0
    },
    off: {
      pill: 0,
      pillDispersion: 0,
      island: 0,
      modal: 0,
      shockDispersion: 0
    }
  };

  var state = {
    initialized: false,
    initTimeMs: 0,
    quality: 'high',
    supportsSvgBackdrop: false,
    isMoving: false,
    dragTimer: null,
    lifecycleBound: false,
    mapCache: {
      pill: null,
      island: null,
      modal: null,
      neutral: null
    },
    nodes: {
      svg: null,
      pillR: null,
      pillG: null,
      pillB: null,
      island: null,
      modal: null,
      shockImg: null,
      shockR: null,
      shockG: null,
      shockB: null
    },
    shock: {
      canvas: null,
      ctx: null,
      imgData: null,
      lastKey: ''
    },
    pointer: {
      x: 0,
      y: 0,
      rafId: 0,
      dirty: false,
      activeEl: null
    }
  };

  /* ── Math Utilities ─────────────────────────────────────────────────── */

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  /**
   * 2D Rounded-Box Signed Distance Field (center-origin).
   * Negative inside the box, 0 on the rounded boundary, positive outside.
   */
  function sdRoundedBox(px, py, bx, by, r) {
    var qx = Math.abs(px) - bx;
    var qy = Math.abs(py) - by;
    var ox = qx > 0 ? qx : 0;
    var oy = qy > 0 ? qy : 0;
    var outside = Math.sqrt(ox * ox + oy * oy);
    var inside = Math.min(Math.max(qx, qy), 0);
    return outside + inside - r;
  }

  /* ── Procedural Optical Displacement Map Generators ─────────────────── */

  /**
   * Generates a 1x1 neutral gray rgb(128,128,128) placeholder dataURL.
   */
  function getNeutralMap() {
    if (state.mapCache.neutral) return state.mapCache.neutral;
    var c = document.createElement('canvas');
    c.width = 2;
    c.height = 2;
    var ctx = c.getContext('2d');
    ctx.fillStyle = 'rgb(128,128,128)';
    ctx.fillRect(0, 0, 2, 2);
    state.mapCache.neutral = c.toDataURL('image/png');
    return state.mapCache.neutral;
  }

  /**
   * Procedurally renders a convex Liquid Glass bezel displacement map.
   * - Only pixels inside the outer bevel band (10%-16% of min edge) bend.
   * - Flat central region strictly outputs rgb(128,128,128) for 100% sharp text.
   * - R channel encodes X offset; G channel encodes Y offset.
   */
  function generateBevelMap(width, height, cornerRadius, bevelWidth, fresnelPower) {
    var canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext('2d');
    var imgData = ctx.createImageData(width, height);
    var data = imgData.data;

    var hw = width * 0.5;
    var hh = height * 0.5;
    var r = Math.min(cornerRadius, hw, hh);
    var bx = Math.max(0, hw - r);
    var by = Math.max(0, hh - r);
    var eps = 0.75;
    var invBevel = 1 / bevelWidth;
    var idx = 0;

    for (var y = 0; y < height; y++) {
      var py = y + 0.5 - hh;
      for (var x = 0; x < width; x++) {
        var px = x + 0.5 - hw;
        var sd = sdRoundedBox(px, py, bx, by, r);
        var depthInward = -sd;

        if (depthInward >= bevelWidth) {
          // Flat center zone: strictly neutral gray -> zero pixel distortion
          data[idx] = 128;
          data[idx + 1] = 128;
          data[idx + 2] = 128;
          data[idx + 3] = 255;
        } else {
          // Rim progress: u = 1 at outer edge, u = 0 at inner flat boundary
          // Outer 1.5px edge taper prevents Chromium feDisplacementMap from sampling out-of-bounds dark halos
          var outerTaper = smoothstep(0, 1.5, depthInward);
          var t = depthInward > 0 ? depthInward * invBevel : 0;
          var u = 1 - t;
          var s = u * u * (3 - 2 * u); // C1 smoothstep into flat center
          // Fresnel-steepened convex lens refraction magnitude
          var mag = s * outerTaper * (0.36 + 0.64 * Math.pow(u, fresnelPower));

          // Central-difference SDF normal (seam-free across corners & bevel miters)
          var gx = sdRoundedBox(px + eps, py, bx, by, r) - sdRoundedBox(px - eps, py, bx, by, r);
          var gy = sdRoundedBox(px, py + eps, bx, by, r) - sdRoundedBox(px, py - eps, bx, by, r);
          var len = Math.sqrt(gx * gx + gy * gy) || 1;
          var nx = gx / len;
          var ny = gy / len;

          // Convex edge pull bends rays inward along surface normal
          var dx = -nx * mag;
          var dy = -ny * mag;

          data[idx] = clamp(Math.round(128 + dx * 127), 0, 255);
          data[idx + 1] = clamp(Math.round(128 + dy * 127), 0, 255);
          data[idx + 2] = 128;
          data[idx + 3] = 255;
        }
        idx += 4;
      }
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL('image/png');
  }

  /**
   * Renders an expanding circular water-membrane shockwave displacement map
   * onto a compact reused offscreen canvas (aspect-corrected for circular rings).
   */
  function renderShockwaveMap(progress01) {
    var w = 96;
    var h = 54;
    if (!state.shock.canvas) {
      var c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      state.shock.canvas = c;
      state.shock.ctx = c.getContext('2d');
      state.shock.imgData = state.shock.ctx.createImageData(w, h);
    }

    var aspect = (global.innerWidth || 16) / Math.max(1, global.innerHeight || 9);
    var halfW = 0.5 * aspect;
    var maxRadius = Math.sqrt(halfW * halfW + 0.25);
    var bandWidth = 0.085 + progress01 * 0.075;
    var ringRadius = progress01 * (maxRadius + bandWidth * 1.15);
    var invBand = 1 / bandWidth;

    var data = state.shock.imgData.data;
    var idx = 0;

    for (var y = 0; y < h; y++) {
      var ny = (y + 0.5) / h - 0.5;
      for (var x = 0; x < w; x++) {
        var nx = ((x + 0.5) / w - 0.5) * aspect;
        var dist = Math.sqrt(nx * nx + ny * ny);
        var delta = (dist - ringRadius) * invBand;

        if (delta > 2.2 || delta < -2.6 || dist < 0.0001) {
          data[idx] = 128;
          data[idx + 1] = 128;
          data[idx + 2] = 128;
          data[idx + 3] = 255;
        } else {
          // Primary convex droplet crest + subtle secondary trailing trough
          var primary = Math.exp(-3.8 * delta * delta);
          var trailDelta = delta + 0.72;
          var trail = -0.26 * Math.exp(-4.4 * trailDelta * trailDelta);
          var edgeFade = smoothstep(0, 0.04, dist);
          var wave = clamp((primary + trail) * edgeFade, -1, 1);

          var rx = nx / dist;
          var ry = ny / dist;

          data[idx] = clamp(Math.round(128 - rx * wave * 127), 0, 255);
          data[idx + 1] = clamp(Math.round(128 - ry * wave * 127), 0, 255);
          data[idx + 2] = 128;
          data[idx + 3] = 255;
        }
        idx += 4;
      }
    }

    state.shock.ctx.putImageData(state.shock.imgData, 0, 0);
    return state.shock.canvas.toDataURL('image/png');
  }

  /* ── SVG Filter Graph Builders ──────────────────────────────────────── */

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (var key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key)) {
          el.setAttribute(key, String(attrs[key]));
        }
      }
    }
    return el;
  }

  function setImageHref(feImageEl, dataUrl) {
    feImageEl.setAttribute('href', dataUrl);
    feImageEl.setAttributeNS(XLINK_NS, 'xlink:href', dataUrl);
  }

  function buildChromaticFilter(id, mapUrl, baseScale, dispersion, refKeys) {
    var filter = createSvgEl('filter', {
      id: id,
      x: '0%',
      y: '0%',
      width: '100%',
      height: '100%',
      filterUnits: 'objectBoundingBox',
      'color-interpolation-filters': 'sRGB'
    });

    var feImg = createSvgEl('feImage', {
      preserveAspectRatio: 'none',
      result: 'dispMap'
    });
    setImageHref(feImg, mapUrl);
    filter.appendChild(feImg);

    var rScale = (baseScale * (1 + dispersion)).toFixed(2);
    var gScale = baseScale.toFixed(2);
    var bScale = (baseScale * (1 - dispersion)).toFixed(2);

    var dispR = createSvgEl('feDisplacementMap', {
      'in': 'SourceGraphic',
      in2: 'dispMap',
      scale: rScale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'dispR'
    });
    var matR = createSvgEl('feColorMatrix', {
      'in': 'dispR',
      type: 'matrix',
      values: '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0',
      result: 'chanR'
    });

    var dispG = createSvgEl('feDisplacementMap', {
      'in': 'SourceGraphic',
      in2: 'dispMap',
      scale: gScale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'dispG'
    });
    var matG = createSvgEl('feColorMatrix', {
      'in': 'dispG',
      type: 'matrix',
      values: '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0',
      result: 'chanG'
    });

    var dispB = createSvgEl('feDisplacementMap', {
      'in': 'SourceGraphic',
      in2: 'dispMap',
      scale: bScale,
      xChannelSelector: 'R',
      yChannelSelector: 'G',
      result: 'dispB'
    });
    var matB = createSvgEl('feColorMatrix', {
      'in': 'dispB',
      type: 'matrix',
      values: '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0',
      result: 'chanB'
    });

    // Exact premultiplied-alpha-safe RGB recombination for Chromium Skia (preserves full R/G/B with zero green cast)
    var blendRG = createSvgEl('feBlend', {
      'in': 'chanR',
      in2: 'chanG',
      mode: 'lighten',
      result: 'rg'
    });
    var blendRGB = createSvgEl('feBlend', {
      'in': 'rg',
      in2: 'chanB',
      mode: 'lighten'
    });

    filter.appendChild(dispR);
    filter.appendChild(matR);
    filter.appendChild(dispG);
    filter.appendChild(matG);
    filter.appendChild(dispB);
    filter.appendChild(matB);
    filter.appendChild(blendRG);
    filter.appendChild(blendRGB);

    if (refKeys.img) state.nodes[refKeys.img] = feImg;
    state.nodes[refKeys.r] = dispR;
    state.nodes[refKeys.g] = dispG;
    state.nodes[refKeys.b] = dispB;

    return filter;
  }

  function buildSinglePassFilter(id, mapUrl, baseScale, refKey) {
    var filter = createSvgEl('filter', {
      id: id,
      x: '0%',
      y: '0%',
      width: '100%',
      height: '100%',
      filterUnits: 'objectBoundingBox',
      'color-interpolation-filters': 'sRGB'
    });

    var feImg = createSvgEl('feImage', {
      preserveAspectRatio: 'none',
      result: 'dispMap'
    });
    setImageHref(feImg, mapUrl);

    var disp = createSvgEl('feDisplacementMap', {
      'in': 'SourceGraphic',
      in2: 'dispMap',
      scale: baseScale.toFixed(2),
      xChannelSelector: 'R',
      yChannelSelector: 'G'
    });

    filter.appendChild(feImg);
    filter.appendChild(disp);

    state.nodes[refKey] = disp;
    return filter;
  }

  function ensureGuardStyle() {
    if (document.getElementById(GUARD_STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = GUARD_STYLE_ID;
    style.textContent =
      'html[data-optics-quality="off"] .snc-glass-pill,' +
      'html[data-optics-quality="off"] .snc-glass-island,' +
      'html[data-optics-quality="off"] .snc-glass-modal,' +
      'html[data-optics-engine="webkit-fresnel"] .snc-glass-pill,' +
      'html[data-optics-engine="webkit-fresnel"] .snc-glass-island,' +
      'html[data-optics-engine="webkit-fresnel"] .snc-glass-modal,' +
      'html[data-motion="reduced"] .snc-glass-pill,' +
      'html[data-motion="reduced"] .snc-glass-island,' +
      'html[data-motion="reduced"] .snc-glass-modal{' +
        '-webkit-backdrop-filter:blur(var(--glass-blur,22px)) saturate(var(--glass-sat,180%))!important;' +
        'backdrop-filter:blur(var(--glass-blur,22px)) saturate(var(--glass-sat,180%))!important;' +
      '}' +
      'html[data-optics-engine="webkit-fresnel"][data-skin="liquid"]:not([data-optics-quality="off"]):not([data-motion="reduced"]) .snc-glass-pill,' +
      'html[data-optics-engine="webkit-fresnel"][data-skin="liquid"]:not([data-optics-quality="off"]):not([data-motion="reduced"]) .snc-glass-island,' +
      'html[data-optics-engine="webkit-fresnel"][data-skin="liquid"]:not([data-optics-quality="off"]):not([data-motion="reduced"]) .snc-glass-modal{' +
        'box-shadow:inset 0 1px 0.5px var(--glass-rim-top,rgba(255,255,255,.32)),' +
          'inset 0 -1px 0.5px var(--glass-rim-bot,rgba(255,255,255,.08)),' +
          'inset 1px 0 0 var(--glass-rim-side,rgba(255,255,255,.12)),' +
          'var(--shadow,0 14px 36px rgba(0,0,0,.28));' +
      '}';
    (document.head || document.documentElement).appendChild(style);
  }

  function applyQualityTokens(level) {
    var p = PRESETS[level] || PRESETS.high;
    var root = document.documentElement;
    var useSvgFilter = state.supportsSvgBackdrop && level !== 'off';
    if (root) {
      root.setAttribute('data-optics-quality', level);
      root.setAttribute('data-optics-engine', state.supportsSvgBackdrop ? 'chromium-svg' : 'webkit-fresnel');
      if (!useSvgFilter) {
        root.style.setProperty('--snc-filter-pill', ' ');
        root.style.setProperty('--snc-filter-island', ' ');
        root.style.setProperty('--snc-filter-modal', ' ');
      } else {
        root.style.setProperty('--snc-filter-pill', 'url(#snc-lens-pill)');
        root.style.setProperty('--snc-filter-island', 'url(#snc-lens-island)');
        root.style.setProperty('--snc-filter-modal', 'url(#snc-lens-modal)');
      }
    }

    if (state.nodes.pillR) {
      state.nodes.pillR.setAttribute('scale', (p.pill * (1 + p.pillDispersion)).toFixed(2));
      state.nodes.pillG.setAttribute('scale', p.pill.toFixed(2));
      state.nodes.pillB.setAttribute('scale', (p.pill * (1 - p.pillDispersion)).toFixed(2));
    }
    if (state.nodes.island) {
      state.nodes.island.setAttribute('scale', p.island.toFixed(2));
    }
    if (state.nodes.modal) {
      state.nodes.modal.setAttribute('scale', p.modal.toFixed(2));
    }
    if (level === 'off' && state.nodes.shockR) {
      state.nodes.shockR.setAttribute('scale', '0');
      state.nodes.shockG.setAttribute('scale', '0');
      state.nodes.shockB.setAttribute('scale', '0');
    }
  }

  function clearPointerHover() {
    if (state.pointer.rafId) {
      global.cancelAnimationFrame(state.pointer.rafId);
      state.pointer.rafId = 0;
    }
    state.pointer.dirty = false;
    if (state.pointer.activeEl) {
      state.pointer.activeEl.removeAttribute('data-optics-hover');
      state.pointer.activeEl = null;
    }
  }

  /* ── Core Lifecycle (Idempotent) ────────────────────────────────────── */

  function init() {
    if (state.initialized && (!state.supportsSvgBackdrop || document.getElementById(SVG_ID))) {
      return api;
    }
    if (!document.body) {
      return api;
    }

    var t0 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    state.supportsSvgBackdrop = detectBackdropSvgSupport();

    // Respect pre-existing reduced-motion preference on first boot
    var root = document.documentElement;
    var prefersReduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!state.initialized && (prefersReduced || (root && root.getAttribute('data-motion') === 'reduced'))) {
      state.quality = 'off';
    }

    if (state.supportsSvgBackdrop) {
      // Generate & cache procedural SDF displacement maps (outer 11.7%-14.8% bevel)
      if (!state.mapCache.pill) {
        state.mapCache.pill = generateBevelMap(192, 64, 32, 9.5, 1.55);
      }
      if (!state.mapCache.island) {
        state.mapCache.island = generateBevelMap(128, 128, 16, 15, 1.6);
      }
      if (!state.mapCache.modal) {
        state.mapCache.modal = generateBevelMap(128, 128, 18, 18, 1.45);
      }

      // Remove stale SVG if re-initializing after DOM reset
      var existing = document.getElementById(SVG_ID);
      if (existing && existing.parentNode) {
        existing.parentNode.removeChild(existing);
      }

      var svg = createSvgEl('svg', {
        id: SVG_ID,
        'aria-hidden': 'true',
        focusable: 'false'
      });
      svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;overflow:hidden;';

      var defs = createSvgEl('defs');
      var p = PRESETS[state.quality];

      defs.appendChild(
        buildChromaticFilter('snc-lens-pill', state.mapCache.pill, p.pill, p.pillDispersion, {
          r: 'pillR',
          g: 'pillG',
          b: 'pillB'
        })
      );
      defs.appendChild(
        buildSinglePassFilter('snc-lens-island', state.mapCache.island, p.island, 'island')
      );
      defs.appendChild(
        buildSinglePassFilter('snc-lens-modal', state.mapCache.modal, p.modal, 'modal')
      );
      defs.appendChild(
        buildChromaticFilter('snc-portal-shockwave', getNeutralMap(), 0, p.shockDispersion, {
          img: 'shockImg',
          r: 'shockR',
          g: 'shockG',
          b: 'shockB'
        })
      );

      svg.appendChild(defs);
      document.body.appendChild(svg);
      state.nodes.svg = svg;
    }

    ensureGuardStyle();
    applyQualityTokens(state.quality);

    if (!state.pointerBound && global.addEventListener) {
      state.pointerBound = true;
      global.addEventListener('pointermove', function (e) {
        if (document.hidden) return;
        updatePointerGlow(e.clientX, e.clientY);
      }, { passive: true });
    }
    if (!state.lifecycleBound && document.addEventListener) {
      state.lifecycleBound = true;
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) clearPointerHover();
      });
      global.addEventListener('blur', clearPointerHover);
    }

    state.initialized = true;
    var t1 = (global.performance && global.performance.now) ? global.performance.now() : Date.now();
    state.initTimeMs = Math.round((t1 - t0) * 100) / 100;

    return api;
  }

  /* ── Public API Methods ─────────────────────────────────────────────── */

  /**
   * High-FPS guardrail during infinite canvas panning / wheel zooming.
   * Immediately toggles html.is-canvas-moving; debounces 140ms on release.
   */
  function setDragThrottle(isMoving) {
    var root = document.documentElement;
    if (!root) return;

    if (isMoving) {
      if (state.dragTimer) {
        clearTimeout(state.dragTimer);
        state.dragTimer = null;
      }
      if (!state.isMoving) {
        state.isMoving = true;
        root.classList.add('is-canvas-moving');
      }
    } else {
      if (state.dragTimer) {
        clearTimeout(state.dragTimer);
      }
      state.dragTimer = setTimeout(function () {
        state.dragTimer = null;
        state.isMoving = false;
        root.classList.remove('is-canvas-moving');
      }, DRAG_DEBOUNCE_MS);
    }
  }

  /**
   * Switches optical quality tier: 'high' | 'balanced' | 'off'.
   */
  function setQuality(level) {
    if (level !== 'high' && level !== 'balanced' && level !== 'off') {
      level = 'high';
    }
    state.quality = level;
    if (!state.initialized && document.body) {
      init();
    } else {
      applyQualityTokens(level);
    }
    return state.quality;
  }

  /**
   * Updates the portal-entry radial shockwave filter in real time.
   * @param {number} progress01 - Normalized transition progress [0..1]
   * @param {number} [strength=36] - Peak pixel displacement scale
   */
  function setShockwave(progress01, strength) {
    if (!state.initialized && document.body) {
      init();
    }
    if (!state.supportsSvgBackdrop || !state.nodes.shockR) return;

    var p = clamp(Number(progress01) || 0, 0, 1);
    var peak = (typeof strength === 'number' && !isNaN(strength)) ? strength : 36;

    if (state.quality === 'off' || p <= 0 || p >= 1 || peak <= 0) {
      state.nodes.shockR.setAttribute('scale', '0');
      state.nodes.shockG.setAttribute('scale', '0');
      state.nodes.shockB.setAttribute('scale', '0');
      state.shock.lastKey = '';
      return;
    }

    var quantKey = Math.round(p * 180) + ':' + Math.round(((global.innerWidth || 16) / Math.max(1, global.innerHeight || 9)) * 20);
    if (state.shock.lastKey !== quantKey) {
      state.shock.lastKey = quantKey;
      setImageHref(state.nodes.shockImg, renderShockwaveMap(p));
    }

    // Smooth membrane-pierce envelope: fast rise on entry, graceful decay to 0
    var envelope = Math.sin(Math.pow(p, 0.78) * Math.PI);
    var scale = peak * envelope;
    var disp = PRESETS[state.quality].shockDispersion;

    state.nodes.shockR.setAttribute('scale', (scale * (1 + disp)).toFixed(2));
    state.nodes.shockG.setAttribute('scale', scale.toFixed(2));
    state.nodes.shockB.setAttribute('scale', (scale * (1 - disp)).toFixed(2));
  }

  /**
   * rAF-throttled Specular Pointer Tracking for Apple-style glass rim glow.
   * Updates :root --ptr-x/--ptr-y and hovered glass element --local-x/--local-y.
   */
  function flushPointerGlow() {
    state.pointer.rafId = 0;
    if (!state.pointer.dirty) return;
    state.pointer.dirty = false;

    if (document.hidden || state.quality === 'off' || state.isMoving) return;

    var x = state.pointer.x;
    var y = state.pointer.y;
    var root = document.documentElement;

    // Read phase first (zero layout thrashing)
    var hit = document.elementFromPoint ? document.elementFromPoint(x, y) : null;
    var target = (hit && hit.closest) ? hit.closest('.snc-glass-island, .snc-glass-pill') : null;
    var rect = target ? target.getBoundingClientRect() : null;

    // Write phase
    if (root) {
      root.style.setProperty('--ptr-x', x.toFixed(1) + 'px');
      root.style.setProperty('--ptr-y', y.toFixed(1) + 'px');
    }

    if (state.pointer.activeEl && state.pointer.activeEl !== target) {
      state.pointer.activeEl.removeAttribute('data-optics-hover');
    }

    if (target && rect) {
      target.style.setProperty('--local-x', (x - rect.left).toFixed(1) + 'px');
      target.style.setProperty('--local-y', (y - rect.top).toFixed(1) + 'px');
      if (state.pointer.activeEl !== target) {
        target.setAttribute('data-optics-hover', '1');
      }
    }

    state.pointer.activeEl = target || null;
  }

  function updatePointerGlow(clientX, clientY) {
    if (document.hidden) return;
    state.pointer.x = Number(clientX) || 0;
    state.pointer.y = Number(clientY) || 0;
    state.pointer.dirty = true;
    if (!state.pointer.rafId) {
      state.pointer.rafId = global.requestAnimationFrame(flushPointerGlow);
    }
  }

  /* ── Export & Auto-Boot ─────────────────────────────────────────────── */

  var api = {
    init: init,
    setDragThrottle: setDragThrottle,
    setQuality: setQuality,
    setShockwave: setShockwave,
    updatePointerGlow: updatePointerGlow,
    getQuality: function () { return state.quality; },
    supportsSvgBackdrop: function () { return state.supportsSvgBackdrop; },
    getInitTimeMs: function () { return state.initTimeMs; }
  };

  // Preserve idempotency if script is loaded twice
  if (!global.SNC_OPTICS) {
    global.SNC_OPTICS = api;
  } else {
    for (var k in api) {
      if (Object.prototype.hasOwnProperty.call(api, k)) {
        global.SNC_OPTICS[k] = api[k];
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(typeof window !== 'undefined' ? window : this);

// CSS 调用方式（推荐在 blur + saturate 之后串联，或通过 --snc-filter-* 自动响应降级）：
// 1. 胶囊/悬浮工具条：.snc-glass-pill { backdrop-filter: blur(16px) saturate(var(--glass-sat)) url(#snc-lens-pill); }
// 2. 侧边/文档浮岛：  .snc-glass-island { backdrop-filter: blur(var(--glass-blur)) saturate(var(--glass-sat)) url(#snc-lens-island); }
// 3. 弹窗/命令工作台：.snc-glass-modal { backdrop-filter: blur(26px) saturate(var(--glass-sat)) url(#snc-lens-modal); }
// 4. 配合鼠标高光流动：background: radial-gradient(220px circle at var(--local-x) var(--local-y), var(--glass-rim-top), transparent 70%);