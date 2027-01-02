/* ==========================================================================
 * 《无限画布》助手双行玻璃匣四季微景引擎 (ag-seasons.js)
 * Target : Windows Edge WebView2 / Chromium · Pure Canvas 2D · Zero Dependencies
 * Global : window.SNC_AG_SEASONS
 * Seasons: auto (T1 meteorological months 3-5/6-8/9-11/12-2) | spring | summer | autumn | winter | off
 * ========================================================================== */
(function (global) {
  'use strict';

  var LS_KEY = 'snc.agseason.v1';
  var VALID = { auto: 1, spring: 1, summer: 1, autumn: 1, winter: 1, off: 1 };

  var pref = 'auto';
  var thinking = false;
  var thinkMix = 0;
  var mounted = false;
  var rafId = 0;
  var lastTs = 0;

  var agentEl = null;
  var dockEl = null;
  var pillEl = null;
  var inputEl = null;
  var stageEl = null;
  var canvasEl = null;
  var ctx = null;
  var pondCanvasEl = null;
  var pondCtx = null;
  var pondShown = false;

  var inputFocused = false;
  var typeFadeProg = 0;

  var geom = { w: 360, h: 170, pillLeft: 12, pillRight: 348, pillTop: 82, pillBottom: 162, pillW: 336, pillH: 80, radius: 18 };
  var ptr = { active: false, x: 0, y: 0, vx: 0, vy: 0, lx: 0, ly: 0 };
  var pondPtr = { active: false, x: 0, y: 0, vx: 0, vy: 0, lx: 0, ly: 0, lastRippleAt: 0 };

  var engines = null;
  var resizeObs = null;
  var mutObs = null;

  /* ── T1 System-Time Season Detection (3-5 Spring, 6-8 Summer, 9-11 Autumn, 12-2 Winter) ── */
  function isSouthernHemisphere() {
    try {
      var raw = localStorage.getItem('snc.astro.city.v1') || localStorage.getItem('snc.astro.loc.v1');
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj.lat === 'number' && isFinite(obj.lat)) return obj.lat < 0;
      }
      if (global.SNC_ASTRO && typeof global.SNC_ASTRO.guessCityFromTimezone === 'function') {
        var guessed = global.SNC_ASTRO.guessCityFromTimezone();
        if (guessed && typeof guessed.lat === 'number' && isFinite(guessed.lat)) return guessed.lat < 0;
      }
    } catch (_e) {}
    return false;
  }

  function detectSeasonT1(date) {
    var d = (date && typeof date.getMonth === 'function') ? date : new Date();
    var m = d.getMonth() + 1;
    var s;
    if (m >= 3 && m <= 5) s = 'spring';
    else if (m >= 6 && m <= 8) s = 'summer';
    else if (m >= 9 && m <= 11) s = 'autumn';
    else s = 'winter';

    if (isSouthernHemisphere()) {
      var mirror = { spring: 'autumn', summer: 'winter', autumn: 'spring', winter: 'summer' };
      s = mirror[s] || s;
    }
    return s;
  }

  function getResolvedSeason(date) {
    if (pref === 'off') return 'off';
    if (pref === 'auto') return detectSeasonT1(date);
    return pref;
  }

  function isLight() {
    return document.documentElement.getAttribute('data-realm') === 'surface';
  }

  function isReducedMotion() {
    if (document.documentElement.getAttribute('data-motion') === 'reduced') return true;
    try {
      return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (_e) {
      return false;
    }
  }

  function shouldRun() {
    if (!mounted || !canvasEl || !ctx) return false;
    if (pref === 'off') return false;
    if (document.hidden || isReducedMotion()) return false;
    if (document.documentElement.classList.contains('is-canvas-moving')) return false;
    if (agentEl && !agentEl.classList.contains('is-on')) return false;
    return true;
  }

  /* ── Deterministic 2D Value Noise & fBM for Organic Frosted-Glass Texture ── */
  function hash2(ix, iy) {
    var n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  }
  function vnoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = hash2(ix, iy), b = hash2(ix + 1, iy);
    var c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function fbm(x, y) {
    return vnoise(x, y) * 0.55 + vnoise(x * 2.13 + 7.1, y * 2.13 + 3.4) * 0.30 + vnoise(x * 4.5 + 13.7, y * 4.5 + 9.2) * 0.15;
  }

  var frostCache = { dark: null, light: null };
  function buildFrostPatch(w, h, cornerType, light, seedOffset) {
    var off = document.createElement('canvas');
    off.width = w; off.height = h;
    var oc = off.getContext('2d');
    var img = oc.createImageData(w, h);
    var data = img.data;

    var baseR = light ? 128 : 222;
    var baseG = light ? 168 : 240;
    var baseB = light ? 212 : 255;

    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var nx = (cornerType === 'tr' || cornerType === 'br') ? ((w - 1 - x) / w) : (x / w);
        var ny = (cornerType === 'bl' || cornerType === 'br') ? ((h - 1 - y) / h) : (y / h);
        var edgeCreep = Math.min(nx * 1.15, ny * 1.35);
        var dist = Math.hypot(nx * 0.96, ny * 1.04) * 0.72 + edgeCreep * 0.36;
        var n1 = fbm(x * 0.065 + seedOffset, y * 0.065 + seedOffset * 1.3);
        var n2 = vnoise(x * 0.24 + seedOffset * 2.1, y * 0.24 - seedOffset);
        var grain = hash2(x + seedOffset * 11, y - seedOffset * 7);

        var mask = 1.0 - (dist - (n1 - 0.5) * 0.44);
        if (mask <= 0.02) continue;
        var fxEdge = nx > 0.68 ? Math.max(0, 1 - (nx - 0.68) / 0.32) : 1;
        var fyEdge = ny > 0.68 ? Math.max(0, 1 - (ny - 0.68) / 0.32) : 1;
        var edgeFade = (fxEdge * fxEdge * (3 - 2 * fxEdge)) * (fyEdge * fyEdge * (3 - 2 * fyEdge));
        mask = Math.pow(Math.max(0, Math.min(1, mask)), 1.65) * edgeFade;
        if (mask <= 0.01) continue;

        var crystalRidge = Math.pow(Math.max(0, 1 - Math.abs(n2 - 0.5) * 3.2), 2.2);
        var sparkle = grain > 0.93 ? (grain - 0.93) * 7.5 : 0;
        var strength = mask * (0.28 + n1 * 0.36 + crystalRidge * 0.42 + sparkle * 0.38);

        var maxA = cornerType === 'tr' ? 0.52 : cornerType === 'bl' ? 0.42 : 0.22;
        var idx = (y * w + x) * 4;
        data[idx]     = Math.min(255, baseR + Math.round(sparkle * 26));
        data[idx + 1] = Math.min(255, baseG + Math.round(sparkle * 18));
        data[idx + 2] = Math.min(255, baseB + Math.round(sparkle * 8));
        data[idx + 3] = Math.min(255, Math.round(strength * maxA * 255));
      }
    }
    oc.putImageData(img, 0, 0);

    oc.save();
    oc.lineCap = 'round';
    var hairCount = cornerType === 'tr' ? 88 : cornerType === 'bl' ? 54 : 24;
    var ox = (cornerType === 'tr' || cornerType === 'br') ? w : 0;
    var oy = (cornerType === 'bl' || cornerType === 'br') ? h : 0;
    var sxDir = (cornerType === 'tr' || cornerType === 'br') ? -1 : 1;
    var syDir = (cornerType === 'bl' || cornerType === 'br') ? -1 : 1;

    for (var i = 0; i < hairCount; i++) {
      var r1 = hash2(i + seedOffset * 17, 3.1);
      var r2 = hash2(i + seedOffset * 29, 7.7);
      var r3 = hash2(i + seedOffset * 41, 11.3);
      var startX = ox + sxDir * (r1 * r1 * w * 0.62);
      var startY = oy + syDir * (r2 * r2 * h * 0.62);
      var ang = Math.atan2(syDir * (0.25 + r2 * 0.9), sxDir * (0.25 + r1 * 0.9)) + (r3 - 0.5) * 1.1;
      var len = 5 + r3 * (cornerType === 'tr' ? 19 : 13);
      var ex = startX + Math.cos(ang) * len;
      var ey = startY + Math.sin(ang) * len;
      var cx = (startX + ex) * 0.5 + (r1 - 0.5) * 5;
      var cy = (startY + ey) * 0.5 + (r2 - 0.5) * 5;
      var dFall = Math.max(0, 1 - Math.hypot((startX - ox) / w, (startY - oy) / h) * 1.15);
      var a = dFall * (0.09 + r3 * 0.22);
      if (a < 0.02) continue;

      oc.strokeStyle = light
        ? ('rgba(108, 152, 200, ' + a.toFixed(3) + ')')
        : ('rgba(232, 246, 255, ' + a.toFixed(3) + ')');
      oc.lineWidth = 0.35 + r2 * 0.28;
      oc.beginPath();
      oc.moveTo(startX, startY);
      oc.quadraticCurveTo(cx, cy, ex, ey);
      oc.stroke();

      if (r1 > 0.45) {
        var bx = (startX + cx) * 0.5, by = (startY + cy) * 0.5;
        var bAng = ang + (r2 > 0.5 ? 0.55 : -0.55);
        oc.beginPath();
        oc.moveTo(bx, by);
        oc.lineTo(bx + Math.cos(bAng) * len * 0.36, by + Math.sin(bAng) * len * 0.36);
        oc.stroke();
      }
    }
    oc.restore();
    return off;
  }

  function getFrostSprites(light) {
    var k = light ? 'light' : 'dark';
    if (!frostCache[k]) {
      frostCache[k] = {
        tr: buildFrostPatch(118, 86, 'tr', light, 1.4),
        bl: buildFrostPatch(82, 62, 'bl', light, 5.2),
        tl: buildFrostPatch(58, 44, 'tl', light, 9.7),
        br: buildFrostPatch(62, 46, 'br', light, 14.1)
      };
    }
    return frostCache[k];
  }

  /* ── Shared Geometry Helpers ── */
  function resize() {
    if (!stageEl || !pillEl || !canvasEl || !ctx) return;
    var sr = stageEl.getBoundingClientRect();
    var pr = pillEl.getBoundingClientRect();
    if (sr.width <= 0 || sr.height <= 0 || pr.width <= 0 || pr.height <= 0) return;
    var dpr = Math.min(2, global.devicePixelRatio || 1);
    var w = Math.max(180, Math.round(sr.width));
    var h = Math.max(120, Math.round(sr.height));
    if (canvasEl.width !== Math.round(w * dpr) || canvasEl.height !== Math.round(h * dpr)) {
      canvasEl.width = Math.round(w * dpr);
      canvasEl.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    geom.w = w;
    geom.h = h;
    geom.pillLeft = pr.left - sr.left;
    geom.pillRight = pr.right - sr.left;
    geom.pillTop = pr.top - sr.top;
    geom.pillBottom = pr.bottom - sr.top;
    geom.pillW = pr.width;
    geom.pillH = pr.height;
    try {
      var rad = parseFloat(global.getComputedStyle(pillEl).borderTopLeftRadius);
      geom.radius = isFinite(rad) ? Math.max(2, Math.min(28, rad)) : 18;
    } catch (_e) {
      geom.radius = 18;
    }
    if (pondCanvasEl && pondCtx) {
      var pw = Math.max(120, Math.round(geom.pillW));
      var ph = Math.max(48, Math.round(geom.pillH));
      if (pondCanvasEl.width !== Math.round(pw * dpr) || pondCanvasEl.height !== Math.round(ph * dpr)) {
        pondCanvasEl.width = Math.round(pw * dpr);
        pondCanvasEl.height = Math.round(ph * dpr);
      }
      pondCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function clipInner(c) {
    var x = geom.pillLeft + 1, y = geom.pillTop + 1;
    var w = Math.max(2, geom.pillW - 2), h = Math.max(2, geom.pillH - 2);
    var r = Math.min(Math.max(1, geom.radius - 1), w * 0.5, h * 0.5);
    c.beginPath();
    c.moveTo(x + r, y); c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
    c.clip();
  }

  function rimYAt(x) {
    var L = geom.pillLeft, R = geom.pillRight, r = geom.radius;
    if (x < L + 3 || x > R - 3) return null;
    if (x < L + r) {
      var dx = (L + r) - x;
      return geom.pillTop + r - Math.sqrt(Math.max(0, r * r - dx * dx));
    }
    if (x > R - r) {
      var dx2 = x - (R - r);
      return geom.pillTop + r - Math.sqrt(Math.max(0, r * r - dx2 * dx2));
    }
    return geom.pillTop;
  }

  function domeFade(x, y) {
    var cx = geom.pillLeft + geom.pillW * 0.5;
    var nx = (x - cx) / Math.max(60, geom.pillW * 0.56);
    var ny = Math.max(0, (geom.pillTop - y) / Math.max(52, geom.pillTop));
    return Math.max(0, Math.min(1, 1 - Math.pow(Math.hypot(nx * 0.85, ny * 1.05), 2.3)));
  }

  /* ── Borderless Open-Air AI Thinking Atmosphere (zero border seam!) ── */
  function drawSeamlessThinkingAura(c, season, ts, light, mix) {
    if (mix <= 0.01) return;
    var cx = geom.pillLeft + geom.pillW * (0.5 + 0.14 * Math.sin(ts * 0.0011));
    var cy = geom.pillTop - 22;
    var rx = Math.max(70, geom.pillW * 0.44);
    var ry = 32;
    var breath = 0.60 + 0.40 * Math.sin(ts * 0.0018);

    var rgb = season === 'spring' ? (light ? '236,136,168' : '255,176,204')
            : season === 'autumn' ? (light ? '218,118,42'  : '238,128,48')
            : season === 'winter' ? (light ? '96,158,218'  : '176,222,255')
            : (light ? '42,152,134' : '116,224,200');

    c.save();
    c.translate(cx, cy);
    c.scale(1, ry / rx);
    var grd = c.createRadialGradient(0, 0, 0, 0, 0, rx);
    var peak = (light ? 0.10 : 0.12) * mix * breath;
    grd.addColorStop(0, 'rgba(' + rgb + ',' + peak.toFixed(4) + ')');
    grd.addColorStop(0.55, 'rgba(' + rgb + ',' + (peak * 0.30).toFixed(4) + ')');
    grd.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = grd;
    c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  /* ========================================================================
     1) WINTER (APPROVED): 3D Snow Cap + Organic Corner Frost Texture + Corner Glassy Icicles
     ======================================================================== */
  function createWinterEngine() {
    var BINS = 92;
    var drift = new Float32Array(BINS);
    var backDrift = new Float32Array(BINS);
    var frostMaturity = 0.96;
    var warmX = -1, warmHeat = 0;

    for (var i = 0; i < BINS; i++) {
      var u = i / (BINS - 1), edge = Math.sin(u * Math.PI);
      var w1 = 0.72 + 0.28 * Math.sin(u * 13.5 + 0.5) * Math.cos(u * 5.2);
      var w2 = 0.78 + 0.22 * Math.sin(u * 8.8 + 1.8);
      drift[i] = Math.max(0, Math.pow(edge, 0.36) * 7.6 * w1);
      backDrift[i] = Math.max(0, Math.pow(edge, 0.28) * 10.8 * w2);
    }

    var icicles = [
      { u: 0.058, len: 6.5,  w: 1.15, skew: -0.2 },
      { u: 0.072, len: 12.0, w: 1.65, skew: 0.1  },
      { u: 0.088, len: 5.5,  w: 0.95, skew: 0.2  },
      { u: 0.106, len: 8.0,  w: 1.10, skew: -0.1 },
      { u: 0.792, len: 6.0,  w: 1.00, skew: -0.15 },
      { u: 0.812, len: 11.5, w: 1.45, skew: 0.1  },
      { u: 0.828, len: 8.2,  w: 1.05, skew: -0.2 },
      { u: 0.854, len: 15.5, w: 1.85, skew: 0.15 },
      { u: 0.872, len: 9.0,  w: 1.15, skew: -0.1 },
      { u: 0.896, len: 13.5, w: 1.60, skew: 0.2  },
      { u: 0.916, len: 7.5,  w: 1.05, skew: -0.15 },
      { u: 0.934, len: 10.5, w: 1.25, skew: 0.1  }
    ];

    var flakes = [], puffs = [];
    function spawnFlake(randomY) {
      var layer = Math.random();
      var r = layer < 0.52 ? (0.85 + Math.random() * 0.9) : (layer < 0.88 ? (1.6 + Math.random() * 1.1) : (2.5 + Math.random() * 1.2));
      return {
        x: geom.pillLeft - 12 + Math.random() * (geom.pillW + 24),
        y: randomY ? Math.random() * (geom.pillTop - 4) : (-4 - Math.random() * 24),
        r: r, crystal: layer > 0.88, fg: layer > 0.92,
        vy: 0.22 + layer * 0.36 + Math.random() * 0.15,
        vx: (Math.random() - 0.5) * 0.18,
        swayPh: Math.random() * Math.PI * 2, swayAmp: 0.15 + Math.random() * 0.24,
        rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 0.024,
        alpha: 0.32 + layer * 0.62
      };
    }
    for (var f = 0; f < 40; f++) flakes.push(spawnFlake(true));

    function puffAt(x, y, vxBase, vyBase, count) {
      for (var i = 0; i < count; i++) {
        puffs.push({ x: x + (Math.random() - 0.5) * 8, y: y - Math.random() * 3, vx: vxBase + (Math.random() - 0.5) * 2.2, vy: vyBase - Math.random() * 1.8, r: 0.9 + Math.random() * 1.6, life: 1, decay: 0.018 + Math.random() * 0.015 });
      }
    }

    function drawCrystal(c, x, y, r, rot, col, alpha) {
      c.save(); c.translate(x, y); c.rotate(rot);
      c.strokeStyle = col; c.globalAlpha = alpha; c.lineWidth = 0.8; c.lineCap = 'round';
      for (var a = 0; a < 3; a++) { c.beginPath(); c.moveTo(-r, 0); c.lineTo(r, 0); c.stroke(); c.rotate(Math.PI / 3); }
      c.restore();
    }

    function drawGlassyIcicle(c, bx, by, L, hw, skew, light) {
      if (L < 3) return;
      c.save();
      var ig = c.createLinearGradient(bx, by, bx, by + L);
      if (light) {
        ig.addColorStop(0, 'rgba(138, 182, 224, 0.52)');
        ig.addColorStop(0.45, 'rgba(186, 220, 248, 0.34)');
        ig.addColorStop(0.85, 'rgba(218, 238, 255, 0.16)');
        ig.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
      } else {
        ig.addColorStop(0, 'rgba(222, 244, 255, 0.56)');
        ig.addColorStop(0.42, 'rgba(168, 214, 244, 0.32)');
        ig.addColorStop(0.82, 'rgba(188, 228, 255, 0.15)');
        ig.addColorStop(1, 'rgba(225, 246, 255, 0.01)');
      }
      c.fillStyle = ig;
      c.beginPath();
      c.moveTo(bx - hw * 1.35, by - 0.5);
      c.quadraticCurveTo(bx - hw * 0.72, by + L * 0.28, bx - hw * 0.28 + skew, by + L * 0.68);
      c.quadraticCurveTo(bx - 0.15, by + L * 0.92, bx + skew * 0.5, by + L);
      c.quadraticCurveTo(bx + 0.25, by + L * 0.90, bx + hw * 0.34 + skew, by + L * 0.62);
      c.quadraticCurveTo(bx + hw * 0.78, by + L * 0.26, bx + hw * 1.35, by - 0.5);
      c.closePath();
      c.fill();

      var rg = c.createLinearGradient(bx, by, bx, by + L * 0.88);
      rg.addColorStop(0, light ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.62)');
      rg.addColorStop(0.65, light ? 'rgba(255,255,255,0.28)' : 'rgba(216,244,255,0.24)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      c.strokeStyle = rg; c.lineWidth = 0.55;
      c.beginPath();
      c.moveTo(bx - hw * 0.28, by + 0.6);
      c.quadraticCurveTo(bx - hw * 0.10, by + L * 0.45, bx + skew * 0.35, by + L * 0.86);
      c.stroke();

      if (L > 10.5) {
        c.beginPath();
        c.arc(bx + skew * 0.4, by + L * 0.84, 0.75, 0, Math.PI * 2);
        c.fillStyle = light ? 'rgba(255,255,255,0.68)' : 'rgba(236,250,255,0.58)';
        c.fill();
      }
      c.restore();
    }

    function brush(px, py, pvx) {
      var u = (px - geom.pillLeft) / geom.pillW;
      if (u < 0.02 || u > 0.98) return;
      var ry = rimYAt(px);
      if (ry === null || Math.abs(py - ry) > 22) return;
      var center = Math.round(u * (BINS - 1)), carved = 0;
      for (var d = -4; d <= 4; d++) {
        var idx = center + d;
        if (idx > 1 && idx < BINS - 2) {
          var fall = Math.exp(-(d * d) / 6.5);
          var take = Math.min(drift[idx], (0.38 + Math.min(1.2, Math.abs(pvx) * 0.15)) * fall);
          if (take > 0.08) { drift[idx] -= take; backDrift[idx] = Math.max(drift[idx], backDrift[idx] - take * 0.45); carved += take; }
        }
      }
      if (carved > 0.24 && puffs.length < 80) puffAt(px, ry - 2, pvx * 0.26, -0.75, Math.min(7, Math.ceil(carved * 2.2)));
    }

    return {
      onType: function (ratio) {
        warmX = ratio || 0.35; warmHeat = 1.0;
        var idx = Math.max(6, Math.min(BINS - 7, Math.round(warmX * (BINS - 1))));
        var x = geom.pillLeft + (idx / (BINS - 1)) * geom.pillW, ry = rimYAt(x) || geom.pillTop;
        if (drift[idx] > 1.4) { drift[idx] -= 0.28; puffAt(x, ry - drift[idx], (Math.random() - 0.5) * 0.6, -0.45, 2); }
      },
      onGust: function () {
        frostMaturity = Math.max(0.35, frostMaturity * 0.52);
        for (var i = 2; i < BINS - 2; i += 3) {
          if (drift[i] > 1.0) {
            var x = geom.pillLeft + (i / (BINS - 1)) * geom.pillW, ry = rimYAt(x) || geom.pillTop;
            puffAt(x, ry - drift[i] * 0.6, 1.9 + Math.random() * 2.2, -1.2 - Math.random() * 1.4, 2);
          }
        }
        for (var j = 0; j < BINS; j++) { drift[j] *= 0.42; backDrift[j] *= 0.54; }
        flakes.forEach(function (fl) { fl.vx += 1.6 + Math.random() * 1.2; fl.vy -= 0.32; });
      },
      step: function (c, ts, light, mix) {
        frostMaturity = Math.min(1, frostMaturity + 0.0012);
        if (warmHeat > 0.01 && warmX >= 0) {
          warmHeat *= 0.96;
          var wi = Math.max(4, Math.min(BINS - 5, Math.round(warmX * (BINS - 1))));
          drift[wi] = Math.max(1.2, drift[wi] - 0.025 * warmHeat);
        }
        if (ptr.active && (Math.abs(ptr.vx) + Math.abs(ptr.vy) > 0.4)) brush(ptr.x, ptr.y, ptr.vx);

        for (var s = 1; s < BINS - 1; s++) {
          drift[s] += ((drift[s - 1] + drift[s + 1]) * 0.5 - drift[s]) * 0.075;
          backDrift[s] += ((backDrift[s - 1] + backDrift[s + 1]) * 0.5 - backDrift[s]) * 0.06;
          if (drift[s] > 10.0) drift[s] = 10.0;
          if (backDrift[s] < drift[s]) backDrift[s] = drift[s];
          if (backDrift[s] > 12.0) backDrift[s] = 12.0;
        }
        drift[0] = backDrift[0] = 0; drift[BINS - 1] = backDrift[BINS - 1] = 0;

        c.save();
        clipInner(c);
        var spr = getFrostSprites(light);
        c.globalAlpha = frostMaturity;
        c.drawImage(spr.tr, geom.pillRight - spr.tr.width, geom.pillTop);
        c.drawImage(spr.bl, geom.pillLeft, geom.pillBottom - spr.bl.height);
        c.drawImage(spr.tl, geom.pillLeft, geom.pillTop);
        c.drawImage(spr.br, geom.pillRight - spr.br.width, geom.pillBottom - spr.br.height);
        c.globalAlpha = 1;

        var topMist = c.createLinearGradient(0, geom.pillTop, 0, geom.pillTop + 14);
        topMist.addColorStop(0, light ? 'rgba(136,178,220,0.14)' : 'rgba(204,234,255,0.14)');
        topMist.addColorStop(1, 'rgba(204,234,255,0)');
        c.fillStyle = topMist;
        c.fillRect(geom.pillLeft, geom.pillTop, geom.pillW, 14);

        for (var ic = 0; ic < icicles.length; ic++) {
          var o = icicles[ic];
          var bx = geom.pillLeft + o.u * geom.pillW;
          var by = rimYAt(bx);
          if (by === null) continue;
          var bi = Math.round(o.u * (BINS - 1));
          var dScale = Math.min(1, 0.45 + drift[bi] / 6.0);
          drawGlassyIcicle(c, bx, by, o.len * dScale * frostMaturity, o.w, o.skew, light);
        }
        c.restore();

        c.save();
        function traceSnow(arr, yLift, insetX) {
          c.beginPath();
          var sx = geom.pillLeft + insetX, ex = geom.pillRight - insetX;
          c.moveTo(sx, (rimYAt(sx) || geom.pillTop) + 1.6);
          for (var b = 1; b < BINS - 1; b++) {
            var u = b / (BINS - 1), x = sx + u * (ex - sx), by = rimYAt(x);
            if (by !== null) c.lineTo(x, by - arr[b] - yLift);
          }
          c.lineTo(ex, (rimYAt(ex) || geom.pillTop) + 1.6);
          for (var b2 = BINS - 2; b2 >= 1; b2--) {
            var u2 = b2 / (BINS - 1), x2 = sx + u2 * (ex - sx), by2 = rimYAt(x2);
            if (by2 !== null) c.lineTo(x2, by2 + 1.2);
          }
          c.closePath();
        }
        traceSnow(backDrift, 0.6, 8);
        var bgSnow = c.createLinearGradient(0, geom.pillTop - 13, 0, geom.pillTop + 1);
        if (light) { bgSnow.addColorStop(0, 'rgba(248,252,255,0.92)'); bgSnow.addColorStop(1, 'rgba(182,208,234,0.82)'); }
        else { bgSnow.addColorStop(0, 'rgba(232,243,255,0.88)'); bgSnow.addColorStop(1, 'rgba(134,166,204,0.68)'); }
        c.fillStyle = bgSnow; c.fill();

        traceSnow(drift, 0, 5);
        var fgSnow = c.createLinearGradient(0, geom.pillTop - 10, 0, geom.pillTop + 2.5);
        if (light) { fgSnow.addColorStop(0, '#ffffff'); fgSnow.addColorStop(0.62, '#eef5fc'); fgSnow.addColorStop(1, '#cadced'); }
        else { fgSnow.addColorStop(0, '#ffffff'); fgSnow.addColorStop(0.56, '#e6f1fc'); fgSnow.addColorStop(1, '#a9c5e2'); }
        c.shadowColor = light ? 'rgba(65,105,155,0.22)' : 'rgba(120,185,245,0.26)';
        c.shadowBlur = light ? 4 : 6; c.shadowOffsetY = 1;
        c.fillStyle = fgSnow; c.fill(); c.shadowBlur = 0;

        for (var gl = 0; gl < 3; gl++) {
          var sp = Math.sin(ts * 0.0026 + gl * 2.3);
          if (sp > 0.72) {
            var gi = gl === 0 ? 19 : (gl === 1 ? 48 : 74);
            var gx = geom.pillLeft + 5 + (gi / (BINS - 1)) * (geom.pillW - 10);
            var gy = (rimYAt(gx) || geom.pillTop) - drift[gi] + 1;
            if (drift[gi] > 2.2) drawCrystal(c, gx, gy, 2.4 * (sp - 0.65) * 3, ts * 0.001, light ? '#5694db' : '#ffffff', 0.85);
          }
        }
        c.restore();

        var slow = 1.0 - mix * 0.38;
        var windBase = 0.13 * slow;
        var flakeFill = light ? 'rgba(255,255,255,0.96)' : 'rgba(242,249,255,0.94)';
        var flakeStroke = light ? 'rgba(88,128,176,0.70)' : 'rgba(232,246,255,0.94)';

        for (var i2 = 0; i2 < flakes.length; i2++) {
          var fl = flakes[i2];
          var sway = Math.sin(ts * 0.0015 + fl.swayPh) * fl.swayAmp;
          if (ptr.active) {
            var dx = fl.x - ptr.x, dy = fl.y - ptr.y, d2 = dx * dx + dy * dy;
            if (d2 < 1500 && d2 > 1) { fl.vx += (ptr.vx * 0.036 + dx / Math.sqrt(d2) * 0.08); fl.vy += ptr.vy * 0.015; }
          }
          fl.vx += (windBase + sway - fl.vx) * 0.04;
          fl.vy += ((0.38 * slow) * (0.65 + fl.r * 0.18) - fl.vy) * 0.03;
          fl.x += fl.vx; fl.y += fl.vy; fl.rot += fl.vrot * slow;

          if (fl.x > geom.w + 8) fl.x = -6; if (fl.x < -8) fl.x = geom.w + 6;
          var ry = rimYAt(fl.x), u2 = (fl.x - geom.pillLeft) / geom.pillW;
          var passFront = fl.fg && (u2 < 0.14 || u2 > 0.86);
          if (ry !== null && !passFront) {
            var bi2 = Math.max(2, Math.min(BINS - 3, Math.round(u2 * (BINS - 1))));
            if (fl.y >= ry - drift[bi2] + 1) {
              var add = 0.18 + fl.r * 0.12;
              drift[bi2] = Math.min(10.0, drift[bi2] + add);
              drift[bi2 - 1] = Math.min(10.0, drift[bi2 - 1] + add * 0.45);
              drift[bi2 + 1] = Math.min(10.0, drift[bi2 + 1] + add * 0.45);
              backDrift[bi2] = Math.min(12.0, Math.max(backDrift[bi2], drift[bi2] + 1.4));
              flakes[i2] = spawnFlake(false); continue;
            }
          }
          if (fl.y > (passFront ? geom.pillBottom - 4 : geom.pillTop + 14)) { flakes[i2] = spawnFlake(false); continue; }
          var df = domeFade(fl.x, Math.min(fl.y, geom.pillTop));
          var passFade = passFront && fl.y > geom.pillTop ? Math.max(0, 1 - (fl.y - geom.pillTop) / 26) : 1;
          var alpha = fl.alpha * df * passFade;
          if (alpha < 0.02) continue;

          if (fl.crystal) drawCrystal(c, fl.x, fl.y, fl.r, fl.rot, flakeStroke, alpha);
          else {
            c.beginPath(); c.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
            c.fillStyle = flakeFill; c.globalAlpha = alpha; c.fill();
            if (light && fl.r > 1.3) { c.strokeStyle = 'rgba(96,134,178,0.40)'; c.lineWidth = 0.55; c.stroke(); }
          }
        }
        for (var p = puffs.length - 1; p >= 0; p--) {
          var pf = puffs[p]; pf.x += pf.vx; pf.y += pf.vy; pf.vx *= 0.96; pf.vy += 0.04; pf.life -= pf.decay;
          if (pf.life <= 0) { puffs.splice(p, 1); continue; }
          c.beginPath(); c.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
          c.fillStyle = light ? '#7aa4d4' : '#ffffff'; c.globalAlpha = pf.life * 0.86; c.fill();
        }
        c.globalAlpha = 1;
      }
    };
  }

  /* ========================================================================
     2) SPRING (APPROVED): Pure Sakura Petals + 5-Petal Blossoms + Natural Gust Cycle
     ======================================================================== */
  function createSpringEngine() {
    var airborne = [], perched = [], MAX_PERCH = 14;
    function spawnSakura(randomY) {
      var full = Math.random() < 0.13;
      return {
        x: geom.pillLeft - 14 + Math.random() * (geom.pillW + 28),
        y: randomY ? Math.random() * (geom.pillTop - 6) : (-8 - Math.random() * 26),
        vx: (Math.random() - 0.32) * 0.42, vy: full ? (0.28 + Math.random() * 0.22) : (0.30 + Math.random() * 0.32),
        size: full ? (5.2 + Math.random() * 1.8) : (4.4 + Math.random() * 2.8),
        rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 0.036,
        tilt: Math.random() * Math.PI * 2, vtilt: 0.028 + Math.random() * 0.038,
        swayPh: Math.random() * Math.PI * 2, tone: Math.random(), full: full, alpha: 0.78 + Math.random() * 0.20
      };
    }
    [0.08, 0.105, 0.14, 0.28, 0.43, 0.58, 0.76, 0.855, 0.89, 0.92].forEach(function (u, idx) {
      var full = (idx === 1 || idx === 8);
      perched.push({ u: u + (Math.random() - 0.5) * 0.015, yOff: (idx % 2) * -0.9, size: full ? 5.6 : (4.6 + Math.random() * 2.2), rot: (Math.random() - 0.5) * 0.85, shiver: 0, tone: Math.random(), full: full, alpha: 0.94 });
    });
    for (var i = 0; i < 16; i++) airborne.push(spawnSakura(true));

    function drawSakuraPetal(c, x, y, size, rot, tiltScale, tone, alpha, shadow, light) {
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, Math.max(0.28, Math.abs(tiltScale))); c.globalAlpha = alpha;
      if (shadow) { c.shadowColor = light ? 'rgba(130, 56, 82, 0.20)' : 'rgba(0, 0, 0, 0.45)'; c.shadowBlur = 3; c.shadowOffsetY = 1.1; }
      var grd = c.createRadialGradient(0, size * 0.55, size * 0.08, 0, -size * 0.15, size * 1.15);
      if (light) { grd.addColorStop(0, tone > 0.5 ? '#ec83a3' : '#f295b1'); grd.addColorStop(0.55, '#f9c2d3'); grd.addColorStop(1, 'rgba(255, 245, 249, 0.92)'); }
      else { grd.addColorStop(0, tone > 0.5 ? '#f598b5' : '#ffabc4'); grd.addColorStop(0.55, '#ffd4e2'); grd.addColorStop(1, 'rgba(255, 248, 251, 0.90)'); }
      c.fillStyle = grd; c.beginPath(); c.moveTo(0, size * 0.85);
      c.bezierCurveTo(-size * 0.84, size * 0.24, -size * 0.78, -size * 0.68, -size * 0.16, -size * 0.82);
      c.lineTo(0, -size * 0.50); c.lineTo(size * 0.16, -size * 0.82);
      c.bezierCurveTo(size * 0.78, -size * 0.68, size * 0.84, size * 0.24, 0, size * 0.85);
      c.closePath(); c.fill(); c.restore();
    }
    function drawFullSakura(c, x, y, size, rot, tiltScale, alpha, shadow, light) {
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, Math.max(0.42, Math.abs(tiltScale))); c.globalAlpha = alpha;
      if (shadow) { c.shadowColor = light ? 'rgba(130, 56, 82, 0.24)' : 'rgba(0, 0, 0, 0.45)'; c.shadowBlur = 3.5; c.shadowOffsetY = 1.2; }
      var pLen = size * 0.78;
      for (var p = 0; p < 5; p++) {
        c.save(); c.rotate((p * Math.PI * 2) / 5);
        var pg = c.createLinearGradient(0, 0, 0, -pLen);
        pg.addColorStop(0, light ? '#f08aa9' : '#ff9ebb'); pg.addColorStop(0.65, '#ffd7e4'); pg.addColorStop(1, '#fff5f8');
        c.fillStyle = pg; c.beginPath(); c.moveTo(0, 0);
        c.bezierCurveTo(-pLen * 0.52, -pLen * 0.35, -pLen * 0.48, -pLen * 0.92, -pLen * 0.10, -pLen);
        c.lineTo(0, -pLen * 0.76); c.lineTo(pLen * 0.10, -pLen);
        c.bezierCurveTo(pLen * 0.48, -pLen * 0.92, pLen * 0.52, -pLen * 0.35, 0, 0);
        c.closePath(); c.fill(); c.restore();
      }
      c.shadowBlur = 0; c.fillStyle = '#f8c65a'; c.beginPath(); c.arc(0, 0, size * 0.18, 0, Math.PI * 2); c.fill(); c.restore();
    }
    function liftPerched(idx, vx, vy) {
      var p = perched[idx], x = geom.pillLeft + p.u * geom.pillW, y = (rimYAt(x) || geom.pillTop) - 1;
      perched.splice(idx, 1);
      airborne.push({ x: x, y: y - 2, vx: vx, vy: vy, size: p.size, rot: p.rot, vrot: (Math.random() - 0.5) * 0.14, tilt: Math.random() * Math.PI, vtilt: 0.08 + Math.random() * 0.05, swayPh: Math.random() * Math.PI * 2, tone: p.tone, full: p.full, alpha: 0.94, noLandUntil: performance.now() + 900 });
    }
    return {
      onType: function () {
        perched.forEach(function (p) { p.shiver = 0.24 + Math.random() * 0.18; });
        if (perched.length > 5 && Math.random() < 0.32) liftPerched(Math.floor(Math.random() * perched.length), (Math.random() - 0.25) * 1.4, -1.2 - Math.random() * 0.8);
      },
      onGust: function () {
        while (perched.length) liftPerched(0, 2.0 + Math.random() * 2.5, -1.8 - Math.random() * 1.7);
        airborne.forEach(function (p) { p.vx += 2.3 + Math.random() * 1.5; p.vy -= 1.1 + Math.random() * 0.9; p.vrot += 0.08; });
      },
      step: function (c, ts, light, mix) {
        var cycle = (ts % 5200) / 5200;
        var gustFactor = ((cycle > 0.68 && cycle < 0.96) ? Math.sin(((cycle - 0.68) / 0.28) * Math.PI) : 0) * (1 - mix * 0.72);
        var breezeX = 0.12 + gustFactor * 0.72 + mix * 0.08;
        c.save(); clipInner(c);
        var pinkGrad = c.createLinearGradient(0, geom.pillTop, 0, geom.pillTop + 22);
        pinkGrad.addColorStop(0, light ? 'rgba(244, 150, 180, 0.16)' : 'rgba(255, 178, 204, 0.14)');
        pinkGrad.addColorStop(1, 'rgba(255, 178, 204, 0)');
        c.fillStyle = pinkGrad; c.fillRect(geom.pillLeft, geom.pillTop, geom.pillW, 24); c.restore();

        if (ptr.active && (Math.abs(ptr.vx) + Math.abs(ptr.vy) > 0.55)) {
          for (var k = perched.length - 1; k >= 0; k--) {
            var px = geom.pillLeft + perched[k].u * geom.pillW, py = rimYAt(px) || geom.pillTop;
            var d = Math.hypot(px - ptr.x, py - ptr.y);
            if (d < 30) liftPerched(k, ptr.vx * 0.28 + (Math.random() - 0.5) * 1.2, -1.45 - Math.random() * 1.2);
            else if (d < 56) perched[k].shiver = Math.max(perched[k].shiver, 0.22);
          }
        }
        for (var i = 0; i < perched.length; i++) {
          var pr = perched[i]; pr.shiver *= 0.90;
          var x = geom.pillLeft + pr.u * geom.pillW, ry = rimYAt(x);
          if (ry === null) continue;
          var slope = pr.u < 0.12 ? -0.36 : (pr.u > 0.88 ? 0.36 : 0);
          var wobble = Math.sin(ts * 0.011 + i) * (pr.shiver + gustFactor * 0.09);
          if (pr.full) drawFullSakura(c, x, ry - 1.2 + pr.yOff, pr.size, pr.rot + slope + wobble, 0.72, pr.alpha, true, light);
          else drawSakuraPetal(c, x, ry - 0.5 + pr.yOff, pr.size, pr.rot + slope + wobble, 0.52, pr.tone, pr.alpha, true, light);
        }
        var calm = 1 - mix * 0.28;
        for (var j = airborne.length - 1; j >= 0; j--) {
          var a = airborne[j], sway = Math.sin(ts * 0.002 + a.swayPh) * (0.45 + gustFactor * 0.35) * calm;
          if (ptr.active) {
            var dx = a.x - ptr.x, dy = a.y - ptr.y, d2 = dx * dx + dy * dy;
            if (d2 < 2400 && d2 > 1) { a.vx += ptr.vx * 0.045; a.vy += ptr.vy * 0.03 - 0.06; a.vrot += ptr.vx * 0.003; }
          }
          a.vx += (breezeX + sway - a.vx) * 0.04; a.vy += ((0.35 * calm) - a.vy) * 0.035;
          a.x += a.vx; a.y += a.vy; a.rot += a.vrot * calm; a.tilt += a.vtilt * calm;
          if (a.x > geom.w + 16) a.x = -10; if (a.x < -16) a.x = geom.w + 10;
          var ry2 = rimYAt(a.x);
          if (ry2 !== null && a.y >= ry2 - 1.5 && a.vy > 0 && (!a.noLandUntil || ts > a.noLandUntil)) {
            var u = (a.x - geom.pillLeft) / geom.pillW;
            if (u > 0.06 && u < 0.94 && Math.random() < 0.68) {
              if (perched.length >= MAX_PERCH) perched.shift();
              perched.push({ u: u, yOff: (Math.random() - 0.5) * 1.4, size: a.size, rot: (Math.random() - 0.5) * 0.85, shiver: 0.18, tone: a.tone, full: a.full, alpha: 0.94 });
              airborne[j] = spawnSakura(false); continue;
            }
          }
          if (a.y > geom.pillTop + 16 || a.y < -60) { if (airborne.length > 16) airborne.splice(j, 1); else airborne[j] = spawnSakura(false); continue; }
          var alpha = a.alpha * domeFade(a.x, Math.min(a.y, geom.pillTop));
          if (alpha < 0.03) continue;
          if (a.full) drawFullSakura(c, a.x, a.y, a.size, a.rot, Math.cos(a.tilt), alpha, false, light);
          else drawSakuraPetal(c, a.x, a.y, a.size, a.rot, Math.cos(a.tilt), a.tone, alpha, false, light);
        }
        while (airborne.length < 16) airborne.push(spawnSakura(false));
      }
    };
  }

  /* ========================================================================
     3) AUTUMN (APPROVED): 14-Vertex Veined Maple Leaves + Ginkgo Pile + Russet Glow
     ======================================================================== */
  function createAutumnEngine() {
    var airborne = [], pile = [], dust = [], MAX_PILE = 24;
    var PALETTES = [['#c92a2a','#e8590c'],['#d9480f','#f76707'],['#a6261b','#d9480f'],['#e67700','#fcc419'],['#b83227','#f08c00']];
    function pickColor(isGinkgo) { return isGinkgo ? ['#e09f1f', '#ffd452'] : PALETTES[Math.floor(Math.random() * PALETTES.length)]; }
    function spawnLeaf(randomY) {
      var ginkgo = Math.random() < 0.14;
      return {
        x: geom.pillLeft - 14 + Math.random() * (geom.pillW + 28), y: randomY ? Math.random() * (geom.pillTop - 6) : (-12 - Math.random() * 28),
        vx: 0.25 + (Math.random() - 0.3) * 0.5, vy: 0.38 + Math.random() * 0.34,
        size: ginkgo ? (5.4 + Math.random() * 1.8) : (6.8 + Math.random() * 3.0),
        rot: Math.random() * Math.PI * 2, vrot: (Math.random() - 0.5) * 0.052,
        tilt: Math.random() * Math.PI * 2, vtilt: 0.036 + Math.random() * 0.045,
        swayPh: Math.random() * Math.PI * 2, cols: pickColor(ginkgo), ginkgo: ginkgo, alpha: 0.85 + Math.random() * 0.15
      };
    }
    var layout = [
      { u:0.09,y:0.5,l:0 },{ u:0.14,y:-0.6,l:0 },{ u:0.22,y:0.2,l:0 },{ u:0.34,y:0.0,l:0 },
      { u:0.45,y:-0.8,l:0 },{ u:0.54,y:-1.4,l:0 },{ u:0.61,y:-1.8,l:0 },{ u:0.67,y:-2.2,l:0 },
      { u:0.73,y:-2.0,l:0 },{ u:0.79,y:-1.6,l:0 },{ u:0.85,y:-0.8,l:0 },{ u:0.91,y:0.2,l:0 },
      { u:0.58,y:-4.2,l:1 },{ u:0.65,y:-5.2,l:1 },{ u:0.71,y:-5.0,l:1 },{ u:0.77,y:-4.0,l:1 },
      { u:0.83,y:-2.8,l:1 },{ u:0.49,y:-3.2,l:1 },{ u:0.12,y:-2.0,l:1 }
    ];
    layout.forEach(function (it, idx) {
      var ginkgo = (idx === 3 || idx === 14);
      pile.push({ u: it.u + (Math.random() - 0.5) * 0.015, yOff: it.y, layer: it.l, size: ginkgo ? 6.0 : (6.8 + Math.random() * 2.4), rot: (Math.random() - 0.5) * 1.35, shiver: 0, cols: pickColor(ginkgo), ginkgo: ginkgo, alpha: 0.96 });
    });
    for (var i = 0; i < 13; i++) airborne.push(spawnLeaf(true));

    function drawMaple(c, x, y, size, rot, tiltScale, cols, alpha, shadow, light) {
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, Math.max(0.32, Math.abs(tiltScale))); c.globalAlpha = alpha;
      if (shadow) { c.shadowColor = light ? 'rgba(85, 32, 12, 0.28)' : 'rgba(0, 0, 0, 0.58)'; c.shadowBlur = 4; c.shadowOffsetY = 1.4; }
      var grd = c.createRadialGradient(0, size * 0.15, size * 0.08, 0, -size * 0.1, size * 1.05);
      grd.addColorStop(0, cols[1]); grd.addColorStop(1, cols[0]); c.fillStyle = grd;
      var s = size; c.beginPath();
      c.moveTo(0, s*0.38); c.lineTo(s*0.42, s*0.42); c.lineTo(s*0.34, s*0.16); c.lineTo(s*0.88, s*0.04);
      c.lineTo(s*0.50, -s*0.16); c.lineTo(s*0.68, -s*0.54); c.lineTo(s*0.26, -s*0.40); c.lineTo(0, -s*0.98);
      c.lineTo(-s*0.26, -s*0.40); c.lineTo(-s*0.68, -s*0.54); c.lineTo(-s*0.50, -s*0.16); c.lineTo(-s*0.88, s*0.04);
      c.lineTo(-s*0.34, s*0.16); c.lineTo(-s*0.42, s*0.42); c.closePath(); c.fill();
      c.shadowBlur = 0; c.strokeStyle = light ? 'rgba(120,34,12,0.24)' : 'rgba(255,206,130,0.34)'; c.lineWidth = 0.55; c.stroke();
      c.strokeStyle = cols[0]; c.lineWidth = 0.9; c.beginPath(); c.moveTo(0, s*0.34); c.lineTo(0.4, s*0.82); c.stroke();
      c.strokeStyle = 'rgba(255,232,185,0.36)'; c.lineWidth = 0.55; c.beginPath();
      c.moveTo(0, s*0.28); c.lineTo(0, -s*0.68); c.moveTo(0, s*0.12); c.lineTo(s*0.52, -s*0.06); c.moveTo(0, s*0.12); c.lineTo(-s*0.52, -s*0.06);
      c.stroke(); c.restore();
    }
    function drawGinkgo(c, x, y, size, rot, tiltScale, cols, alpha, shadow) {
      c.save(); c.translate(x, y); c.rotate(rot); c.scale(1, Math.max(0.35, Math.abs(tiltScale))); c.globalAlpha = alpha;
      if (shadow) { c.shadowColor = 'rgba(0,0,0,0.42)'; c.shadowBlur = 3; c.shadowOffsetY = 1.2; }
      var grd = c.createLinearGradient(0, size * 0.5, 0, -size * 0.7);
      grd.addColorStop(0, cols[0]); grd.addColorStop(1, cols[1]); c.fillStyle = grd; c.beginPath();
      c.moveTo(0, size*0.55); c.quadraticCurveTo(-size*0.95, -size*0.1, -size*0.62, -size*0.76);
      c.quadraticCurveTo(-size*0.16, -size*0.94, -size*0.05, -size*0.42); c.lineTo(0, -size*0.24);
      c.lineTo(size*0.05, -size*0.42); c.quadraticCurveTo(size*0.16, -size*0.94, size*0.62, -size*0.76);
      c.quadraticCurveTo(size*0.95, -size*0.1, 0, size*0.55); c.closePath(); c.fill(); c.restore();
    }
    function liftPile(idx, vx, vy) {
      var p = pile[idx], x = geom.pillLeft + p.u * geom.pillW, y = (rimYAt(x) || geom.pillTop) + p.yOff;
      pile.splice(idx, 1);
      airborne.push({ x: x, y: y - 2, vx: vx, vy: vy, size: p.size, rot: p.rot, vrot: (Math.random() - 0.5) * 0.18, tilt: Math.random() * Math.PI, vtilt: 0.09 + Math.random() * 0.06, swayPh: Math.random() * Math.PI * 2, cols: p.cols, ginkgo: p.ginkgo, alpha: 0.96, noLandUntil: performance.now() + 950 });
      if (dust.length < 36) dust.push({ x: x, y: y, vx: vx * 0.5 + (Math.random() - 0.5), vy: -0.6 - Math.random() * 0.8, r: 1.2 + Math.random() * 1.1, life: 1 });
    }
    return {
      onType: function () {
        pile.forEach(function (p) { p.shiver = 0.20 + Math.random() * 0.16; });
        if (pile.length > 10 && Math.random() < 0.35) liftPile(pile.length - 1, 0.8 + Math.random() * 1.2, -1.0 - Math.random() * 0.9);
      },
      onGust: function () {
        for (var i = pile.length - 1; i >= 4; i--) liftPile(i, 2.4 + Math.random() * 2.8, -1.9 - Math.random() * 2.0);
        airborne.forEach(function (a) { a.vx += 2.6 + Math.random() * 1.6; a.vy -= 1.2 + Math.random() * 1.1; a.vrot += 0.10; });
      },
      step: function (c, ts, light, mix) {
        c.save(); clipInner(c);
        var breath = 1 + 0.35 * Math.sin(ts * 0.0020) * mix;
        var hg = c.createLinearGradient(0, geom.pillTop, 0, geom.pillTop + 28);
        if (light) { hg.addColorStop(0, 'rgba(218, 108, 36, ' + (0.16 * breath).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(218, 108, 36, 0)'); }
        else { hg.addColorStop(0, 'rgba(196, 88, 28, ' + (0.22 * breath).toFixed(3) + ')'); hg.addColorStop(0.55, 'rgba(148, 58, 18, 0.07)'); hg.addColorStop(1, 'rgba(148, 58, 18, 0)'); }
        c.fillStyle = hg; c.fillRect(geom.pillLeft, geom.pillTop, geom.pillW, 28); c.restore();

        if (ptr.active && (Math.abs(ptr.vx) + Math.abs(ptr.vy) > 0.65)) {
          for (var k = pile.length - 1; k >= 0; k--) {
            var px = geom.pillLeft + pile[k].u * geom.pillW, py = (rimYAt(px) || geom.pillTop) + pile[k].yOff;
            var d = Math.hypot(px - ptr.x, py - ptr.y);
            if (d < 32 && (pile.length > 5 || k >= 3)) liftPile(k, ptr.vx * 0.32 + (Math.random() - 0.5) * 1.4, -1.6 - Math.random() * 1.3);
            else if (d < 56) pile[k].shiver = Math.max(pile[k].shiver, 0.24);
          }
        }
        for (var i = 0; i < pile.length; i++) {
          var pr = pile[i]; pr.shiver *= 0.89;
          var x = geom.pillLeft + pr.u * geom.pillW, ry = rimYAt(x); if (ry === null) continue;
          var slope = pr.u < 0.12 ? -0.32 : (pr.u > 0.88 ? 0.32 : 0);
          var wobble = Math.sin(ts * 0.012 + i) * pr.shiver;
          if (pr.ginkgo) drawGinkgo(c, x, ry + pr.yOff, pr.size, pr.rot + slope + wobble, 0.62, pr.cols, pr.alpha, true);
          else drawMaple(c, x, ry + pr.yOff, pr.size, pr.rot + slope + wobble, 0.62, pr.cols, pr.alpha, true, light);
        }
        var calm = 1 - mix * 0.32;
        for (var j = airborne.length - 1; j >= 0; j--) {
          var a = airborne[j], sway = Math.sin(ts * 0.0022 + a.swayPh) * 0.58 * calm;
          if (ptr.active) {
            var dx = a.x - ptr.x, dy = a.y - ptr.y, d2 = dx * dx + dy * dy;
            if (d2 < 2600 && d2 > 1) { a.vx += ptr.vx * 0.048; a.vy += ptr.vy * 0.03 - 0.06; a.vrot += ptr.vx * 0.004; }
          }
          a.vx += (0.24 * calm + sway - a.vx) * 0.038; a.vy += ((0.44 * calm) - a.vy) * 0.035;
          a.x += a.vx; a.y += a.vy; a.rot += a.vrot * calm; a.tilt += a.vtilt * calm;
          if (a.x > geom.w + 18) a.x = -12; if (a.x < -18) a.x = geom.w + 12;
          var ry2 = rimYAt(a.x);
          if (ry2 !== null && a.y >= ry2 - 2 && a.vy > 0 && (!a.noLandUntil || ts > a.noLandUntil)) {
            var u = (a.x - geom.pillLeft) / geom.pillW;
            if (u > 0.07 && u < 0.93 && Math.random() < 0.68) {
              if (pile.length >= MAX_PILE) pile.splice(4, 1);
              var hump = Math.exp(-Math.pow((u - 0.68) / 0.24, 2));
              pile.push({ u: u, yOff: -0.6 - hump * (Math.random() * 4.4), layer: 1, size: a.size, rot: (Math.random() - 0.5) * 1.4, shiver: 0.16, cols: a.cols, ginkgo: a.ginkgo, alpha: 0.96 });
              airborne[j] = spawnLeaf(false); continue;
            }
          }
          if (a.y > geom.pillTop + 18 || a.y < -64) { if (airborne.length > 13) airborne.splice(j, 1); else airborne[j] = spawnLeaf(false); continue; }
          var alpha = a.alpha * domeFade(a.x, Math.min(a.y, geom.pillTop));
          if (alpha < 0.03) continue;
          if (a.ginkgo) drawGinkgo(c, a.x, a.y, a.size, a.rot, Math.cos(a.tilt), a.cols, alpha, false);
          else drawMaple(c, a.x, a.y, a.size, a.rot, Math.cos(a.tilt), a.cols, alpha, false, light);
        }
        while (airborne.length < 13) airborne.push(spawnLeaf(false));
        for (var d = dust.length - 1; d >= 0; d--) {
          var p = dust[d]; p.x += p.vx; p.y += p.vy; p.vx *= 0.96; p.life -= 0.022;
          if (p.life <= 0) { dust.splice(d, 1); continue; }
          c.beginPath(); c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          c.fillStyle = '#fcc465'; c.globalAlpha = p.life * 0.72; c.fill();
        }
        c.globalAlpha = 1;
      }
    };
  }

  /* ========================================================================
     4) SUMMER (APPROVED S3 · 夏 · 翠竹听雨 · 池底游鱼)
     - Interior Pond Canvas: domain-warped seamless Voronoi caustics + 4 subtle 30%-smaller
       9-segment articulated koi/minnows + concentric water ripples (zero inner divider).
     - Foreground Stage: 9 lossless Concept-S3 WebP bamboo sprites with parent-child stem
       hierarchy, 2D Newtonian torque (tau = rx*Fy - ry*Fx) + vertical sag + zeta~0.88 damping,
       and 1.45s staggered C2 smootherstep typing dissolve (1.70s bloom-back) preserving top canopy.
     ======================================================================== */
  var SUMMER_BAMBOO_URLS = {"sp_right_crown":"data:image/webp;base64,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","sp_right_f4":"data:image/webp;base64,UklGRmIFAABXRUJQVlA4WAoAAAAQAAAAPQAAOAAAQUxQSOEBAAABkGxte9pGv70MM5ruNsu2wzNbZmZmZuYprJjsASVSNeDK//l0AxHhwG3bSLI1qOE59kwfQSlrTZLsWf+zOBRUrR0ppr49vrEVLqm1limUknJ1bFcX3MrluS+J3uhf4tumPFLJDb/aHsTa4J/jDaQGTYeo9ViaWNvdcWDaXqf/Dpa0MV7qwchRSlWztHgYFBxCujKzbkYunOpCKT2UOsO/7vkuUrcypeVkWADqssiUVnOHWjj670c62/FhHI7/UjFIDjZguOGi5sR//2EU5TuCQ3KjC8N7zkKc7zm4a4Ys7nsu6prg2zoH+dFHxcKemCM9euehaO2eU6yT9/wCKoaTrCi/HWihbojmWaj4cBFE8WTCi8/LBHJzELOWr7gtvnVPcPg5aOLm/C6L+GoJNue9mxzU98CF4T3jMHzpOzD61xYU47/+3sNRjCYZiEd9Au5SLG6U7TLrk1Xk2aJd5quERWZpKSIowZulrPC9iqUcvhxmLS5hg/fwp5nJkLB2usfmlXnOqmgK0aTMrsAv9mJRmSs45WhSmCt86J9eULwKOe1DQ2UBcr1zG0r1/xor5fdlZbjGRlmJJhXjGuzApsv/lb2SU8G3m6WI7JJaLD4idYvFR4y+B0Q2y4XnJZtUqhUCAFZQOCBaAwAAEBIAnQEqPgA5AD4pEIZCIaELhbccDAFCWMAaS2wp4i3TP8wHQr/1W+S7x5XMX0D8SesVWa2tOPuIvvHfzjiBi93915Svyr+5/9H3Af43/Of9x/bPaA9i3oTfrCSaKWogRdJhqZADeEcTys2LzWMC4mqCEV/33lg6A+u9SN8usx+AbIUh7Glf5WjLgXjXyBJ+tRj9TrpN4GoAAP7+v32JaDqSYVynrnNLKioHYdyxw43v/JC7zr0GljSD5Im2X3YL0ul09ZhtDynnmmPdseT2gqJzbaw7/oOFP+jHQbuWKLPeWwZpR1akANxVQfkRVwh2Fu/+pMHCn/A/5x0seugomYXGVNeuAHomrR/85N/rvnX2C/+F7wU2cWjUTRD/KxNRTmfED3suRWjV1Q2RqjwreSQ/Jr8RA43pfoeoVHCwVYJl4vo+mlWXZOryn/l4lTvYtXbB9P98hjvPP2JMRflL4g77r+sq2+Tg6t/kmw6h4AQ5+hBdbRy+xQKGpbRpLfwMW64N1o8kDPLOxZdrLMwCDd2i4RAoyLi1Mt6n5UjEMnS06/V36G45c7eaxsUqb0fzqv1HIchIxIqF1wyuepXiFxINbNifWGVo5+30HIpwyRYL6Fd1tZZMdJghTMJCDB+ONuqrxU+qVFZjUkxTCf2L5deO/Hz1CENuZRvpmjcb+7m2/tcdjHMta/uGU8UqfoMHC6K99/wcS0cSvGDEmMaH7Ab2xiaY7JM9WEZGRBfsfuLomnZPz2CGp1YkaYXl4tlZv1XfMUFx3kCBSUMPBv2n/PRGU8vDt//yptWpSSf8cnw19TSERcguRpRP1bY24DOeXEoWY7Ui7vS3k6WzcnIo6vWvZ2UwNVhaE33egsfVE/pjXZfK17v0zJLaIW8M+6fS5T4BUgLUSS2IR5RbxA442/SrV4Y5lxD8HDn1AwQa/Fnt38TswjDlf3b4aeRV0hxvUwXhLbK41bBHUZEXxoF+Ii3rjTxTZofNAjfteJAYx0ufflHlNtW+XjiiTQGKbCj/7PShxk7iUDKmE0l0WoaE8BvSl2Wfsk1mlMDmnvS14+DZgOVKpe1Zb0J7or7w9rIrvyjLOfg1uH6WEalvkflxFvCVUM/cc7DF03H9+K5hsLBo28/ZVhHH1AAA","sp_right_f3":"data:image/webp;base64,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","sp_right_f2":"data:image/webp;base64,UklGRkAIAABXRUJQVlA4WAoAAAAQAAAAHgAAhgAAQUxQSEECAAABkC0AbNpG6vZ2TRzr+Mr/cPSbzE/MzMzMzMx3WXUMvrnVKLZ03QdExASALrMKsw4zM4h7YGYP4jzaQ0MMRg00Sip/z2Sg4ffOAHlmpnpJjpl5AEGlc9PKMTNTE3RylGNm9tcyMR7jWKp0QozHupfpMNWFuNAfNCIcmKMStfoEOPhlVWlwXxrFkTnGcCz9Z9xb3Ft/teZ9V5qyy6n02QdeBXCAlai36krmkNfBnHWapGPvdHSwzfHd1zaElOoS/AmLzFEv0HlmizBnQX8rK6qSyJG0IFnrJP6sTQrs665A9/4MKERiQWqWlBDGi7qSOeAlXgRkdySoBQH3RDDAvu5K1AKqxIJuXVKQrHcia4rs445Ee2Z/ARIL+qsIOqeNjtuc6lANlHDcqCuZw17ijS2yL7sC/qQpqhILuiXlgmStk8grUGjfsKA/mhYhSbiViQ5VQQl7K1fyV6wONUDnI+r4m5nSaRNSFXALygHJKhdHFQg0R70AhqQSeVB2Lc4fNyHJThdFdQjNLvuotxh2L8ofNkH2eSfm69z+sBdRNBnCXsZhxKtuzEclt7wclt33EXkFwu29CH/eRJhTEW5xOSLd/y+MKhCZLHdhOcZAhYL8fhOFYVSH6GqQv5RFTVjxN4QaEF+lIBTAoFzJ70118hqouI2JDtVACZVeKFELdJ6hDrVACXvk3ViPpcwpP4qaIJxuGxz1GKWgRsxMTRDHMbC3XihRC3Ry1PjI/ohRMMc81UGz3m6jCj7/rAONC1anz4A8AFZQOCDYBQAA8BoAnQEqHwCHAD4hDoVCIYcbJYAGAIEsYBkR7kB8Mw81Q3HwHKPOs2znNFftV7it4r9Bf+G/7Prbb8A7Ve93xOebfaXkicq+Jf7W/hvy25D5TD4DzM+p3oV/lP9+/Jn3k8KOgH/JP6p/ifzQ/43xxf4f3Ve6H6B/4/uHfyr+l/6/83fiV6iz9Nmg0ydmGmZLH6uVo2K/gIU3sg1K+NzUuAzOBw6OI2Lr3SCSOiPqPO7UKkIqRrK6Yjwd+p2u2VrOgx2rwyoAMyVk/gbInXoiFT2YzDkBSZr5GiDetMJg40AA/v+PvjyMqt9YsLtORTPfNVx3eS1cRf4elwFeomnH+nGn780TobB9v1B79yb3KoRSbvpyQp2kiFL5VPfxKV33nh1XydACy/MxyhtC0RqvFTUloPGjXV+2ObImML+QQHHEAEB2JJvR8YxvpsHg9tkOS2qZxpv7dN//bCtKJJbR4o5c1y5ll6x1mz4l7YB+SOuClnH1FxHa20H60d6MTqbF1Y4cd2r5WCciXvqbeppcbmuPYlSa1ooOmi/1/3FTI7G52WIpjJ/frTA/BMaQDZy76yQWhwCzM+1gmfMt1hqmCWHvg/kuSIKBOxRdzjmkzEZAju66tS/nwIk8kp08uZmepXfTH18Jx6Uc7Oq1eMapC32Q/+CJZLfL/x1ehzhNWHImzbB3GhGtQf/7rgOSEq9HJG9hfx/ymVV2gti77786987P/Y9YmVi38aNGnlwU5JWDWHXgWRsrfqpG68cHGxIDK6wZ9xUrGIs1PfH27vW9C78HXd0mU6tS7eWEj0vTRr4A6kSWDoR/BOCnVDZqRa31AJjIzx2EAu7kQBPv5UlBNanLFjU6woX/ZBq/VyN07PaNWaYpP9yrXpteivgkHWpL1mRum2KBwJMRVh/H2wcP8/3RT+nrDQzp6P1rFJVFp6u8BznTGhqSWC/r/PJr78Jk2AVkfVB/wBMsNnaeBefD7i/Sh0vLw5qu15Mz4akP/wunw9XP958PeBAssP7ynfIJf1lsLH38snsPlOAqvyVEPCnuDUOOXWwfHavMpMOTVRqie23/nNi+wOwXinCSfxZhleHSXUZgLoFVKdRpTgX5AoxfY4rZriMF3b9c2Ai/oiLwwV7R9KqVm37isttINIPzH+imD2/iHPJlN3w8lc8pjkKzomIWsNlICGB49jol6F0f4JjZZMgBUXRw0PfyOgJE9Rah9h9+smZhSLw4TKnX+6XA2aYD6Ce+X/fyMgykW/Ig/3oTnkr9soN53CKMS4AXy+qj9MuuxMeaXqL11LEQR2BtQaMjz90+Ur0Wcv1Yk6ZP0fa5ed7spjJQ+JYNw4/5gn7e/sTN1BPb1P+FNaMVc+zr1sZXDqzNDbfyyjmfJOb8N4rzQZy3szVDnfIABEYD83+4OzfMmOH9X5DU6vwdARe8GwQcx0V5KwLSyo80YDaollW+xk8V1SVjSEb4v6Xcjc9uD4ZNZW3u+oUEcCBKMaYpK3S92Lb5lHW1AN/86zwqg6G1fYtF9/Uk117kl9A8q3/5tqN984rnNhfzJQjQ+el+F8IM/LD5p//tuZ2PnHN9Wtn2bCiuQ7t8dKNs975jkXpsH9CxO2A/Urzl2j+j2W6vkgcAA91mBSuuDVLTEcyD1DDb98lGf6zPVVKbVg9czeH9iGaOB+c6GLMbO5QTJX3ASzE/J05lEfEnlXhHD+xJYLQakEhXEOaSuj9/VaaD7ULORPwLyPlbhRv/ZSvuCYs/Iw5/CCdLU2C0buYlaNNVqmeVJ4wyb5c67WVQC+9o4H/wa/9El5hQCt0T0kfbFns+viyK0oZ/j1RSoTPG6NfepbWW6gHMCoA1ENaz5vT9d5MOZNnwltuqEbWDSHvzrOVIE5VAz57/hEb8mpK/3Gg/0MReFjr5VMAGfkQJyV9EfhBOGn7RwluaFWRlurG+ODNZi7EpSO23u36/EE8vAGcWqgSKuYdVmgHVwXLKc6WD3DPvOAAAAAA=","sp_right_f1":"data:image/webp;base64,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","sp_right_branch":"data:image/webp;base64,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","sp_right_corner":"data:image/webp;base64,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","sp_left_top":"data:image/webp;base64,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","sp_left_side":"data:image/webp;base64,UklGRmwFAABXRUJQVlA4WAoAAAAQAAAAHwAAQAAAQUxQSK8CAAANoGZbe9pWe6TXGPNlZuY7/ynAx1BmCLOdOJb0I278dgYRMQG4RiEJuuIjx41b1qTHRV788k1i8sN9Hulnb175ergoL9ssFHz43CoKZSC9goG88M1jmWsAEK5qJP2bz+6KYQluGX54HaixAreIPj/HrDS4WjUJ3twrV9hUzxtYyc18gk1V0bY3M2VROQFdYfT0vyreQEgSi9yyCACMVqvVaGd8S9aRFE5yM3DyYm60QbUYtfv9EWWEdemHsXvnSbAcd04m+aJatXc6lbYzT2Ldjr68FZPxvHvZbp/2uwNl2xT4DgnU+ve/xvn50cH+eT8v8pJSC6EjcLXz+KW42No6HYzK1PekQ0JgY2lF0/P906LlOyTAqZcXe6dTNyRwEhSg2pOCCKxeQKMSUArM3qNX07/m4Kf0q9c+Gl5D9DEcXo5nfP6zp+PxIldslH7Vq0IrwyXCD+7MVFKDO3zzqG9gBAyT9+xdUQGQQvNQ+p1WAISjFU/0yZ8BgBTg8Z8965s1bkq/VRXWtQFxRB/dGWpNSRze82d9U4fcsprJ5KupUL+ccbgvkhnqq1H3pmgk3KdGXTH+y3bQWN5OhqZusXORoXnriVWg1kz/FdSMsieFrpv/vwjRvPXKy1G76u6FshndfpLrmmryU3hoHrzyCtROfkwjNLfvPZybmmLv6IZkCN7bJdar4b+WheaUPirMmpn8Kn0w2vecAuv59lkGTusGlWtV/z+XWEQoFQA9/aV9cAo7WWpAz/8ZpGC177emgJptnd0inuCdXsHMfj+8aYHVeXJvDMz/2s8IXG4J1f7TI/AKKzbK5FuVA2aZ+XNTDc4CweW9tAs13ZI+mIX3QCzHf/QycNMNazT46/AWsdkPzOnOdkhgpyA/PNIO+KvLfluFuMbFztEiFNeB2aEtwAoAVlA4IJYCAACQDQCdASogAEEAPiUOhUIhhmcBgAYAkSxgGKF2Szfbj7iXeO95rwAD+gdi3+A5Ss/BrTNsv+AdJr/J/8Dyd/OHsC/p5/u+BE/YBV/WbCg/mC2lugNL+T+1NhBiSCtVJxeflZnqQGBbE3+LEK02IdvNOSMR4kAA/v+6J3ui4g3xf/Ko9FkiUbPa1oXWKlewxpVEeFa+VhMSkmSMG98tkzbsNovzI/QQ2dgF/T4wAJM+FWXS2MMbBLDIiYxYJeVYt6cd//fKdadssbDEL47nmyIkvY/cYG3/5d/ucFd6Uph+f1x/QSUo6OH3RBklSvPRm+9GyF0vxrOavteK0JDbCAPGbjgz3CwAbCaY40u0hnL36zI+TftnIDQWTWDqU3cSdFDOUnIWrp47UbEJ/yZChv5h+H5JWHvsRVf+Gju2LBg1AZzjdPCqFg/GcoyANNr/FgYf4kTUYy5DVTVHXf/aCTMRMs+SHgDOi1BNscMsYJSxrxrU2BOJqww0cIWFvQX90MklMlI9d4EhEkMA10gTJ+EDi38qM8DNAJzklqnQu2PqzRvwRWUvRwuFZ6bxIdV7xQFtdXP0YjPn4Rm4LeX0JHr8HTvGiG5X+btsHugPfWdP2VfqpMn5n2vqHL5O45vrJanPpU4JhXOlVUgl5Mz0YZWc5UVirpJmtwCdiTevwa4nAdoAP9rPUY7MbMWYmlb9aKMpkXRsh0qUb3v0Juqs7YuqX0r1sKFJlZs8t1cZLGCwoyTUedMwVz/v6/szzeH8rrx+1Flo/yufvGhxUh/x5MlvwKsGQ5LdoWJ0RBbi0a8M0My7cRuCIeiz2u+bx75/uCs34hVpsCMDI6glHecoMR/ZEGd0Qz+1UV1cNMUacvj/5c+AAAAAAA=="};

  function createSummerEngine() {
    var causticsCache = { dark: null, light: null };
    function buildCausticsTile(light) {
      var S = 256;
      var off = document.createElement('canvas');
      off.width = S; off.height = S;
      var c = off.getContext('2d');
      var img = c.createImageData(S, S);
      var d = img.data;
      var pts = [];
      for (var i = 0; i < 24; i++) {
        var sx = Math.sin(i * 127.1 + 31.7) * 43758.5453;
        var sy = Math.sin(i * 269.5 + 17.3) * 43758.5453;
        pts.push([sx - Math.floor(sx), sy - Math.floor(sy)]);
      }
      var cr = light ? 26 : 148;
      var cg = light ? 128 : 232;
      var cb = light ? 126 : 228;
      var TWO_PI = Math.PI * 2;
      for (var y = 0; y < S; y++) {
        var ny = y / S;
        for (var x = 0; x < S; x++) {
          var nx = x / S;
          var wx = nx + 0.044 * Math.sin(TWO_PI * ny + 0.7) + 0.017 * Math.cos(TWO_PI * 2 * (nx - ny));
          var wy = ny + 0.044 * Math.cos(TWO_PI * nx - 0.5) + 0.017 * Math.sin(TWO_PI * 2 * (nx + ny));
          wx = wx - Math.floor(wx);
          wy = wy - Math.floor(wy);
          var d1 = 9, d2 = 9;
          for (var k = 0; k < pts.length; k++) {
            var dx = wx - pts[k][0];
            var dy = wy - pts[k][1];
            if (dx > 0.5) dx -= 1; else if (dx < -0.5) dx += 1;
            if (dy > 0.5) dy -= 1; else if (dy < -0.5) dy += 1;
            var dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < d1) { d2 = d1; d1 = dist; }
            else if (dist < d2) { d2 = dist; }
          }
          var edge = Math.max(0, 1 - (d2 - d1) * 8.6);
          var web = Math.pow(edge, 2.8);
          var knot = Math.pow(edge, 6.2) * 0.60;
          var v = Math.min(1, web * 0.68 + knot);
          var idx = (y * S + x) * 4;
          d[idx]     = Math.min(255, cr + Math.round(knot * 75));
          d[idx + 1] = Math.min(255, cg + Math.round(knot * 22));
          d[idx + 2] = Math.min(255, cb + Math.round(knot * 18));
          d[idx + 3] = Math.round(v * 255);
        }
      }
      c.putImageData(img, 0, 0);
      return off;
    }
    function getCausticsTile(light) {
      var key = light ? 'light' : 'dark';
      if (!causticsCache[key]) causticsCache[key] = buildCausticsTile(light);
      return causticsCache[key];
    }

    /* ── Pond Ripples, Micro-Motes & 4 Subtle 30%-Smaller Swimming Koi ── */
    var pondRipples = [];
    var motes = [];
    function addPondRipple(x, y, maxR, alpha) {
      if (pondRipples.length > 24) pondRipples.shift();
      pondRipples.push({
        x: x, y: y, r: 2.2,
        maxR: maxR || (22 + Math.random() * 16),
        spd: 0.42 + Math.random() * 0.20,
        alpha: alpha || 0.30, life: 1
      });
    }
    for (var mi = 0; mi < 16; mi++) {
      motes.push({
        x: Math.random() * Math.max(160, geom.pillW),
        y: Math.random() * Math.max(60, geom.pillH),
        r: 0.55 + Math.random() * 1.1,
        vx: (Math.random() - 0.5) * 0.11,
        vy: -0.05 - Math.random() * 0.09,
        ph: Math.random() * Math.PI * 2,
        a: 0.14 + Math.random() * 0.22
      });
    }

    var FISH_SPECIES = [
      {
        name: 'kohaku', size: 17.5, depth: 0.88, baseSpeed: 0.44,
        bodyHead: '#dfd7cf', bodyTail: '#c8c0b8', finColor: 'rgba(232, 224, 218, 0.34)',
        spots: [{ idx: 1.2, r: 0.92, col: '#c9563c' }, { idx: 3.3, r: 1.06, col: '#c44d34' }, { idx: 5.2, r: 0.74, col: '#ce6146' }]
      },
      {
        name: 'gold', size: 15.4, depth: 0.78, baseSpeed: 0.40,
        bodyHead: '#d4a962', bodyTail: '#b57b3a', finColor: 'rgba(236, 206, 148, 0.32)',
        spots: [{ idx: 2.2, r: 0.88, col: '#dfc084' }, { idx: 4.5, r: 0.68, col: '#aa662c' }]
      },
      {
        name: 'ink', size: 14.7, depth: 0.60, baseSpeed: 0.36,
        bodyHead: '#a9c2be', bodyTail: '#739490', finColor: 'rgba(176, 214, 208, 0.28)',
        spots: [{ idx: 1.9, r: 0.84, col: '#283d46' }, { idx: 4.1, r: 0.88, col: '#20333c' }, { idx: 5.8, r: 0.60, col: '#314952' }]
      },
      {
        name: 'fry', size: 11.6, depth: 0.52, baseSpeed: 0.48,
        bodyHead: '#b6d6d2', bodyTail: '#80aaa6', finColor: 'rgba(196, 232, 226, 0.26)',
        spots: [{ idx: 2.5, r: 0.62, col: '#699c9b' }]
      }
    ];
    var PROFILE = [0.0, 0.72, 1.0, 0.92, 0.72, 0.48, 0.29, 0.16, 0.085];
    var fishes = [];
    for (var fi = 0; fi < FISH_SPECIES.length; fi++) {
      var fsp = FISH_SPECIES[fi];
      var fw0 = Math.max(180, geom.pillW), fh0 = Math.max(68, geom.pillH);
      var fu = (fi + 0.5) / FISH_SPECIES.length;
      var fx0 = 28 + fu * Math.max(60, fw0 - 56) + (Math.random() - 0.5) * 24;
      var fy0 = 18 + Math.random() * Math.max(22, fh0 - 36);
      var fang = Math.random() * Math.PI * 2;
      var fseg = fsp.size * 0.138;
      var fnodes = [];
      for (var fn = 0; fn < 9; fn++) {
        fnodes.push({ x: fx0 - Math.cos(fang) * fseg * fn, y: fy0 - Math.sin(fang) * fseg * fn });
      }
      fishes.push({
        spec: fsp, nodes: fnodes, segLen: fseg, ang: fang,
        speed: fsp.baseSpeed, boost: 0, phase: Math.random() * Math.PI * 2,
        wanderAng: fang, wanderTimer: 60 + Math.random() * 140, rippleCd: 80 + Math.random() * 120
      });
    }

    function angleDiff(a, b) {
      var d = (b - a + Math.PI) % (Math.PI * 2);
      if (d < 0) d += Math.PI * 2;
      return d - Math.PI;
    }

    function scatterFish(ox, oy, power) {
      for (var i = 0; i < fishes.length; i++) {
        var f = fishes[i], head = f.nodes[0];
        var dx = head.x - ox, dy = head.y - oy;
        var dist = Math.hypot(dx, dy) || 1;
        if (dist < 150 || power > 1.0) {
          f.wanderAng = Math.atan2(dy, dx) + (Math.random() - 0.5) * 0.65;
          f.boost = Math.min(1.45, Math.max(f.boost, 0.72 * power * Math.max(0.4, 1 - dist / 240)));
        }
      }
    }

    function stepFish(dt, ts, mix) {
      var w = Math.max(120, geom.pillW), h = Math.max(48, geom.pillH);
      var padX = 22, padY = 15;
      var calm = 1 - mix * 0.38;
      var dtScale = dt / 16.6;

      for (var i = 0; i < fishes.length; i++) {
        var f = fishes[i], head = f.nodes[0];
        f.wanderTimer -= dt * 0.06;
        if (f.wanderTimer <= 0) {
          f.wanderTimer = 70 + Math.random() * 150;
          var tx = padX + 10 + Math.random() * Math.max(36, w - (padX + 10) * 2);
          var ty = padY + 6 + Math.random() * Math.max(18, h - (padY + 6) * 2);
          f.wanderAng = Math.atan2(ty - head.y, tx - head.x);
        }

        if (pondPtr.active) {
          var pdx = head.x - pondPtr.x, pdy = head.y - pondPtr.y;
          var pdist = Math.hypot(pdx, pdy), pspd = Math.hypot(pondPtr.vx, pondPtr.vy);
          if (pdist < 44 && pspd > 2.2) {
            f.wanderAng = Math.atan2(pdy, pdx);
            f.boost = Math.max(f.boost, Math.min(1.25, pspd * 0.09));
            if (f.rippleCd <= 0) {
              addPondRipple(head.x, head.y, 22, 0.28);
              f.rippleCd = 40;
            }
          } else if (pdist < 105 && pdist > 42 && pspd < 1.5) {
            f.wanderAng += angleDiff(f.wanderAng, Math.atan2(-pdy, -pdx)) * 0.015;
          }
        }

        var steerX = Math.cos(f.wanderAng), steerY = Math.sin(f.wanderAng);
        var wallX = 42, wallY = 24;
        if (head.x < wallX) steerX += (wallX - head.x) / wallX * 2.2;
        if (head.x > w - wallX) steerX -= (head.x - (w - wallX)) / wallX * 2.2;
        if (head.y < wallY) steerY += (wallY - head.y) / wallY * 2.4;
        if (head.y > h - wallY) steerY -= (head.y - (h - wallY)) / wallY * 2.4;

        for (var j = 0; j < fishes.length; j++) {
          if (i === j) continue;
          var o = fishes[j].nodes[0];
          var ox = head.x - o.x, oy = head.y - o.y, od = Math.hypot(ox, oy);
          if (od > 0.5 && od < 24) {
            steerX += (ox / od) * (24 - od) * 0.045;
            steerY += (oy / od) * (24 - od) * 0.045;
          }
        }

        if (mix > 0.08) {
          var orbitT = ts * 0.00045 + i * 1.65;
          var oxT = w * (0.5 + 0.34 * Math.sin(orbitT));
          var oyT = h * (0.5 + 0.24 * Math.sin(orbitT * 2));
          var orbitAng = Math.atan2(oyT - head.y, oxT - head.x);
          steerX += Math.cos(orbitAng) * mix * 1.1;
          steerY += Math.sin(orbitAng) * mix * 1.1;
        }

        var desiredAng = Math.atan2(steerY, steerX);
        var diff = angleDiff(f.ang, desiredAng);
        var maxTurn = (0.042 + f.boost * 0.036) * dtScale;
        f.ang += Math.max(-maxTurn, Math.min(maxTurn, diff * 0.095));

        f.boost *= Math.pow(0.955, dtScale);
        var spd = (f.spec.baseSpeed * calm + f.boost * 1.25) * dtScale;
        f.speed = spd;

        head.x = Math.max(12, Math.min(w - 12, head.x + Math.cos(f.ang) * spd));
        head.y = Math.max(10, Math.min(h - 10, head.y + Math.sin(f.ang) * spd));
        f.phase += (0.085 + spd * 0.145) * dtScale;

        for (var k = 1; k < f.nodes.length; k++) {
          var prev = f.nodes[k - 1], cur = f.nodes[k];
          var segAng = Math.atan2(cur.y - prev.y, cur.x - prev.x);
          var frac = k / 8;
          segAng += Math.sin(f.phase - k * 0.58) * (0.055 + f.boost * 0.04) * frac * frac;
          cur.x = prev.x + Math.cos(segAng) * f.segLen;
          cur.y = prev.y + Math.sin(segAng) * f.segLen;
        }

        f.rippleCd -= dt * 0.06;
        if (f.rippleCd <= 0 && f.spec.depth > 0.72 && Math.random() < 0.015) {
          addPondRipple(head.x, head.y, 17 + Math.random() * 10, 0.15);
          f.rippleCd = 140 + Math.random() * 120;
        }
      }
    }

    function buildFishContour(f, halfWScale) {
      var left = [], right = [], n = f.nodes.length;
      var maxHalfW = f.spec.size * 0.175 * (halfWScale || 1);
      for (var i = 0; i < n; i++) {
        var cur = f.nodes[i];
        var tangent = i === 0 ? f.ang : Math.atan2(f.nodes[i - 1].y - cur.y, f.nodes[i - 1].x - cur.x);
        var nx = -Math.sin(tangent), ny = Math.cos(tangent);
        var hw = PROFILE[i] * maxHalfW;
        left.push({ x: cur.x + nx * hw, y: cur.y + ny * hw });
        right.push({ x: cur.x - nx * hw, y: cur.y - ny * hw });
      }
      return { left: left, right: right };
    }

    function traceBodyPath(c, contour, ox, oy) {
      var L = contour.left, R = contour.right, n = L.length;
      c.beginPath();
      c.moveTo(L[0].x + ox, L[0].y + oy);
      for (var i = 1; i < n; i++) {
        c.quadraticCurveTo(L[i - 1].x + ox, L[i - 1].y + oy, (L[i - 1].x + L[i].x) * 0.5 + ox, (L[i - 1].y + L[i].y) * 0.5 + oy);
      }
      c.lineTo(L[n - 1].x + ox, L[n - 1].y + oy);
      c.lineTo(R[n - 1].x + ox, R[n - 1].y + oy);
      for (var j = n - 2; j >= 0; j--) {
        c.quadraticCurveTo(R[j + 1].x + ox, R[j + 1].y + oy, (R[j + 1].x + R[j].x) * 0.5 + ox, (R[j + 1].y + R[j].y) * 0.5 + oy);
      }
      c.closePath();
    }

    function drawTailFin(c, f, ox, oy, fillStyle) {
      var base = f.nodes[8], prev = f.nodes[7];
      var backAng = Math.atan2(base.y - prev.y, base.x - prev.x);
      var wag = Math.sin(f.phase - 4.7) * (0.34 + f.boost * 0.16);
      var tailLen = f.spec.size * 0.42, spread = f.spec.size * 0.21;
      var tipAng = backAng + wag;
      var midX = base.x + ox + Math.cos(tipAng) * (tailLen * 0.62);
      var midY = base.y + oy + Math.sin(tipAng) * (tailLen * 0.62);
      var lx = base.x + ox + Math.cos(tipAng - 0.36) * tailLen;
      var ly = base.y + oy + Math.sin(tipAng - 0.36) * tailLen;
      var rx = base.x + ox + Math.cos(tipAng + 0.36) * tailLen;
      var ry = base.y + oy + Math.sin(tipAng + 0.36) * tailLen;
      c.beginPath();
      c.moveTo(base.x + ox, base.y + oy);
      c.quadraticCurveTo(base.x + ox + Math.cos(backAng - 0.45) * (spread * 0.8), base.y + oy + Math.sin(backAng - 0.45) * (spread * 0.8), lx, ly);
      c.quadraticCurveTo(midX, midY, rx, ry);
      c.quadraticCurveTo(base.x + ox + Math.cos(backAng + 0.45) * (spread * 0.8), base.y + oy + Math.sin(backAng + 0.45) * (spread * 0.8), base.x + ox, base.y + oy);
      c.closePath();
      c.fillStyle = fillStyle;
      c.fill();
    }

    function drawPectoralFins(c, f, ox, oy, fillStyle) {
      var joint = f.nodes[2], prev = f.nodes[1];
      var fwd = Math.atan2(prev.y - joint.y, prev.x - joint.x);
      var finLen = f.spec.size * 0.26, stroke = Math.sin(f.phase * 0.85) * 0.16;
      for (var side = -1; side <= 1; side += 2) {
        var a1 = fwd + side * (1.28 + stroke * side);
        var a2 = fwd + side * (2.28 + stroke * side * 0.6);
        var sx = joint.x + ox + Math.cos(fwd + side * Math.PI * 0.5) * (f.spec.size * 0.13);
        var sy = joint.y + oy + Math.sin(fwd + side * Math.PI * 0.5) * (f.spec.size * 0.13);
        c.beginPath();
        c.moveTo(sx, sy);
        c.quadraticCurveTo(sx + Math.cos(a1) * finLen * 0.95, sy + Math.sin(a1) * finLen * 0.95, sx + Math.cos((a1 + a2) * 0.5) * finLen, sy + Math.sin((a1 + a2) * 0.5) * finLen);
        c.quadraticCurveTo(sx + Math.cos(a2) * finLen * 0.65, sy + Math.sin(a2) * finLen * 0.65, sx - Math.cos(fwd) * (f.spec.size * 0.08), sy - Math.sin(fwd) * (f.spec.size * 0.08));
        c.closePath();
        c.fillStyle = fillStyle;
        c.fill();
      }
    }

    function drawSingleFish(c, f, light) {
      var sp = f.spec;
      var contour = buildFishContour(f, 1.0);
      var depthAlpha = (light ? 0.24 : 0.20) + sp.depth * (light ? 0.22 : 0.22);

      var shX = 1.6 + sp.depth * 1.5, shY = 2.0 + sp.depth * 1.8;
      var outerContour = buildFishContour(f, 1.24);
      var shOuter = light ? 'rgba(14, 62, 66, 0.042)' : 'rgba(2, 12, 16, 0.11)';
      var shInner = light ? 'rgba(14, 62, 66, 0.068)' : 'rgba(2, 12, 16, 0.16)';
      c.save();
      traceBodyPath(c, outerContour, shX + 0.5, shY + 0.6); c.fillStyle = shOuter; c.fill();
      traceBodyPath(c, contour, shX, shY); c.fillStyle = shInner; c.fill();
      drawTailFin(c, f, shX, shY, shOuter);
      c.restore();

      c.save();
      c.globalAlpha = depthAlpha * 0.88;
      drawPectoralFins(c, f, 0, 0, sp.finColor);
      var tailGrad = c.createLinearGradient(f.nodes[7].x, f.nodes[7].y, f.nodes[8].x + (f.nodes[8].x - f.nodes[7].x) * 3.4, f.nodes[8].y + (f.nodes[8].y - f.nodes[7].y) * 3.4);
      tailGrad.addColorStop(0, sp.finColor);
      tailGrad.addColorStop(1, 'rgba(255,255,255,0.02)');
      drawTailFin(c, f, 0, 0, tailGrad);

      traceBodyPath(c, contour, 0, 0);
      var bodyGrad = c.createLinearGradient(f.nodes[0].x, f.nodes[0].y, f.nodes[8].x, f.nodes[8].y);
      bodyGrad.addColorStop(0, sp.bodyHead);
      bodyGrad.addColorStop(1, sp.bodyTail);
      c.fillStyle = bodyGrad;
      c.fill();

      c.save();
      c.clip();
      for (var s = 0; s < sp.spots.length; s++) {
        var spot = sp.spots[s];
        var i0 = Math.min(7, Math.floor(spot.idx)), frac = spot.idx - i0;
        var sx = f.nodes[i0].x + (f.nodes[i0 + 1].x - f.nodes[i0].x) * frac;
        var sy = f.nodes[i0].y + (f.nodes[i0 + 1].y - f.nodes[i0].y) * frac;
        var rad = sp.size * 0.145 * spot.r;
        c.beginPath();
        c.ellipse(sx, sy, rad * 1.15, rad * 0.85, f.ang, 0, Math.PI * 2);
        c.fillStyle = spot.col;
        c.globalAlpha = depthAlpha * 0.84;
        c.fill();
      }
      c.beginPath();
      c.moveTo(f.nodes[1].x, f.nodes[1].y);
      for (var d = 2; d <= 6; d++) c.lineTo(f.nodes[d].x, f.nodes[d].y);
      c.strokeStyle = 'rgba(255, 255, 255, 0.18)';
      c.lineWidth = Math.max(0.65, sp.size * 0.048);
      c.lineCap = 'round';
      c.stroke();
      c.restore();

      var n1 = f.nodes[1];
      var exOff = -Math.sin(f.ang) * (sp.size * 0.095), eyOff = Math.cos(f.ang) * (sp.size * 0.095);
      c.fillStyle = 'rgba(12, 20, 24, 0.56)';
      c.beginPath(); c.arc(n1.x + exOff, n1.y + eyOff, 0.62, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(n1.x - exOff, n1.y - eyOff, 0.62, 0, Math.PI * 2); c.fill();

      traceBodyPath(c, contour, 0, 0);
      c.fillStyle = sp.depth < 0.72
        ? (light ? 'rgba(34, 118, 116, 0.28)' : 'rgba(10, 48, 56, 0.44)')
        : (light ? 'rgba(42, 128, 124, 0.18)' : 'rgba(12, 52, 60, 0.30)');
      c.fill();
      c.restore();
    }

    function renderPond(pc, ts, dt, light, mix) {
      if (!pc) return;
      var w = Math.max(120, Math.round(geom.pillW)), h = Math.max(48, Math.round(geom.pillH));
      var r = Math.min(geom.radius, w * 0.5, h * 0.5);
      pc.clearRect(0, 0, w, h);
      pc.save();
      // Clip cleanly to rounded pill inner silhouette
      pc.beginPath();
      pc.moveTo(r, 0); pc.lineTo(w - r, 0); pc.quadraticCurveTo(w, 0, w, r);
      pc.lineTo(w, h - r); pc.quadraticCurveTo(w, h, w - r, h);
      pc.lineTo(r, h); pc.quadraticCurveTo(0, h, 0, h - r);
      pc.lineTo(0, r); pc.quadraticCurveTo(0, 0, r, 0);
      pc.closePath();
      pc.clip();

      var waterGrad = pc.createLinearGradient(0, 0, 0, h);
      if (light) {
        waterGrad.addColorStop(0, 'rgba(72, 166, 152, 0.13)');
        waterGrad.addColorStop(0.45, 'rgba(54, 142, 138, 0.075)');
        waterGrad.addColorStop(1, 'rgba(34, 108, 112, 0.11)');
      } else {
        waterGrad.addColorStop(0, 'rgba(34, 126, 120, 0.17)');
        waterGrad.addColorStop(0.45, 'rgba(14, 62, 74, 0.13)');
        waterGrad.addColorStop(1, 'rgba(8, 30, 42, 0.24)');
      }
      pc.fillStyle = waterGrad;
      pc.fillRect(0, 0, w, h);

      // Seamless dual-drift domain-warped Voronoi caustics
      var tile = getCausticsTile(light);
      var baseA = (light ? 0.088 : 0.086) * (1 - mix * 0.22);
      var ox1 = (ts * 0.0075) % 256, oy1 = (ts * 0.0046) % 256;
      var T2 = 224;
      var ox2 = (T2 - ((ts * 0.0052) % T2)) % T2, oy2 = (ts * 0.0038) % T2;
      pc.save();
      if (!light) pc.globalCompositeOperation = 'screen';
      pc.globalAlpha = baseA;
      for (var tx = -256; tx < w + 256; tx += 256) {
        for (var ty = -256; ty < h + 256; ty += 256) pc.drawImage(tile, tx + ox1, ty + oy1);
      }
      pc.globalAlpha = baseA * 0.56;
      for (var tx2 = -T2; tx2 < w + T2; tx2 += T2) {
        for (var ty2 = -T2; ty2 < h + T2; ty2 += T2) pc.drawImage(tile, tx2 + ox2, ty2 + oy2, T2, T2);
      }
      pc.restore();

      var calmMask = pc.createRadialGradient(w * 0.5, h * 0.6, 10, w * 0.5, h * 0.55, Math.max(w * 0.56, 110));
      calmMask.addColorStop(0, light ? 'rgba(235, 246, 244, 0.22)' : 'rgba(9, 20, 28, 0.28)');
      calmMask.addColorStop(1, 'rgba(9, 20, 28, 0)');
      pc.fillStyle = calmMask;
      pc.fillRect(0, 0, w, h);

      for (var m = 0; m < motes.length; m++) {
        var mt = motes[m];
        mt.x += mt.vx + Math.sin(ts * 0.0009 + mt.ph) * 0.08;
        mt.y += mt.vy;
        if (mt.y < -4) { mt.y = h + 3; mt.x = Math.random() * w; }
        if (mt.x < -4) mt.x = w + 3;
        if (mt.x > w + 4) mt.x = -3;
        pc.beginPath();
        pc.arc(mt.x, mt.y, mt.r, 0, Math.PI * 2);
        pc.fillStyle = light ? ('rgba(34, 120, 114, ' + (mt.a * 0.65).toFixed(3) + ')') : ('rgba(176, 238, 228, ' + (mt.a * 0.65).toFixed(3) + ')');
        pc.fill();
      }

      stepFish(dt, ts, mix);
      var ordered = fishes.slice().sort(function (a, b) { return a.spec.depth - b.spec.depth; });
      for (var fIdx = 0; fIdx < ordered.length; fIdx++) drawSingleFish(pc, ordered[fIdx], light);

      var rcol = light ? 'rgba(32, 124, 118,' : 'rgba(182, 240, 234,';
      var dtScale = dt / 16.6;
      for (var ri = pondRipples.length - 1; ri >= 0; ri--) {
        var rp = pondRipples[ri];
        rp.r += rp.spd * dtScale;
        rp.life = Math.max(0, 1 - rp.r / rp.maxR);
        if (rp.life <= 0.02) { pondRipples.splice(ri, 1); continue; }
        var a = rp.life * rp.life * rp.alpha;
        pc.strokeStyle = rcol + a.toFixed(3) + ')';
        pc.lineWidth = 0.85;
        pc.beginPath();
        pc.ellipse(rp.x, rp.y, rp.r, rp.r * 0.52, 0, 0, Math.PI * 2);
        pc.stroke();
        if (rp.r > 7) {
          pc.strokeStyle = rcol + (a * 0.45).toFixed(3) + ')';
          pc.lineWidth = 0.6;
          pc.beginPath();
          pc.ellipse(rp.x, rp.y, rp.r * 0.62, rp.r * 0.32, 0, 0, Math.PI * 2);
          pc.stroke();
        }
      }

      var topGlow = pc.createLinearGradient(0, 0, 0, 16);
      topGlow.addColorStop(0, light ? 'rgba(54, 154, 134, 0.14)' : 'rgba(134, 224, 206, 0.12)');
      topGlow.addColorStop(1, 'rgba(134, 224, 206, 0)');
      pc.fillStyle = topGlow;
      pc.fillRect(0, 0, w, 16);
      pc.restore();
    }

    /* ── 9 Articulated Concept-S3 Photorealistic Bamboo Sprites + Newtonian Rain Physics ── */
    var RIGHT_ROOT_X = 246;
    var RIGHT_ROOT_Y = 74;
    var BAMBOO_SPECS = [
      { id: 'sp_right_crown', side: 'r', parent: null, relX: -142, relY: -83, natW: 96, natH: 80, pivotU: 0.740, pivotV: 0.875, swayAmp: 0.0085, swayPh: 0.55, typeMinAlpha: 1.0, fadeWin: null, fadeZone: null, dripU: -1, dripV: -1, shadow: false, kAng: 22, cAng: 8.3, maxAng: 0.024, maxY: 1.4, torqueScale: 0.0030 },
      { id: 'sp_right_f4', side: 'r', parent: 'sp_right_branch', relX: -133, relY: -9, natW: 62, natH: 57, attachX: 241, attachY: 77, pivotU: 0.081, pivotV: 0.053, swayAmp: 0.006, swayPh: 1.25, typeMinAlpha: 0.14, fadeWin: [0.34, 1.00], fadeZone: null, dripU: -1, dripV: -1, shadow: true, kAng: 21, cAng: 8.1, maxAng: 0.032, maxY: 2.0, torqueScale: 0.0044 },
      { id: 'sp_right_f3', side: 'r', parent: 'sp_right_branch', relX: -145, relY: 0, natW: 44, natH: 108, attachX: 229, attachY: 89, pivotU: 0.114, pivotV: 0.056, swayAmp: 0.007, swayPh: 0.92, typeMinAlpha: 0.07, fadeWin: [0.26, 0.94], fadeZone: null, dripU: -1, dripV: -1, shadow: true, kAng: 19, cAng: 7.7, maxAng: 0.034, maxY: 2.5, torqueScale: 0.0042 },
      { id: 'sp_right_f2', side: 'r', parent: 'sp_right_branch', relX: -174, relY: 7, natW: 31, natH: 135, attachX: 220, attachY: 96, pivotU: 0.806, pivotV: 0.044, swayAmp: 0.0075, swayPh: 0.65, typeMinAlpha: 0.04, fadeWin: [0.16, 0.86], fadeZone: null, dripU: -1, dripV: -1, shadow: true, kAng: 18, cAng: 7.6, maxAng: 0.026, maxY: 3.1, torqueScale: 0.0032 },
      { id: 'sp_right_f1', side: 'r', parent: 'sp_right_branch', relX: -243, relY: 0, natW: 106, natH: 84, attachX: 226, attachY: 88, pivotU: 0.943, pivotV: 0.060, swayAmp: 0.007, swayPh: 0.35, typeMinAlpha: 0.05, fadeWin: [0.06, 0.76], fadeZone: null, dripU: -1, dripV: -1, shadow: true, kAng: 19, cAng: 7.8, maxAng: 0.034, maxY: 2.4, torqueScale: 0.0040 },
      { id: 'sp_right_branch', side: 'r', parent: null, relX: -369, relY: -71, natW: 273, natH: 131, pivotU: 0.901, pivotV: 0.473, swayAmp: 0.0105, swayPh: 0.0, typeMinAlpha: 1.0, fadeWin: [0.00, 0.68], fadeZone: { x0: 0, x1: 176, yStart: 62, yEnd: 92, minAlpha: 0.10 }, dripU: 0.205, dripV: 0.969, shadow: true, kAng: 20, cAng: 8.0, maxAng: 0.028, maxY: 1.6, torqueScale: 0.0024 },
      { id: 'sp_right_corner', side: 'r', parent: null, relX: -36, relY: 65, natW: 94, natH: 100, pivotU: 0.44, pivotV: 0.12, swayAmp: 0.011, swayPh: 1.65, typeMinAlpha: 1.0, fadeWin: null, fadeZone: null, dripU: -1, dripV: -1, shadow: true, kAng: 22, cAng: 8.4, maxAng: 0.028, maxY: 1.8, torqueScale: 0.0036 },
      { id: 'sp_left_top', side: 'l', parent: null, relX: 16, relY: -34, natW: 123, natH: 72, pivotU: 0.72, pivotV: 0.48, swayAmp: 0.010, swayPh: 2.35, typeMinAlpha: 1.0, fadeWin: [0.00, 0.58], fadeZone: { x0: 0, x1: 123, yStart: 36, yEnd: 62, minAlpha: 0.22 }, dripU: -1, dripV: -1, shadow: true, kAng: 22, cAng: 8.4, maxAng: 0.028, maxY: 1.6, torqueScale: 0.0034 },
      { id: 'sp_left_side', side: 'l', parent: null, relX: -32, relY: 37, natW: 32, natH: 65, pivotU: 0.96, pivotV: 0.28, swayAmp: 0.010, swayPh: 3.1, typeMinAlpha: 1.0, fadeWin: null, fadeZone: null, dripU: -1, dripV: -1, shadow: false, kAng: 24, cAng: 8.8, maxAng: 0.028, maxY: 1.5, torqueScale: 0.0038 }
    ];

    var bambooSprites = [];
    var bambooById = {};
    if (typeof Image !== 'undefined') {
      for (var bi = 0; bi < BAMBOO_SPECS.length; bi++) {
        (function (sp) {
          var item = {
            spec: sp, img: new Image(), ready: false,
            alphaMask: null, mw: 0, mh: 0,
            dispAng: 0, velAng: 0, dispY: 0, velY: 0,
            hitCd: 0, wet: 0.2, localFade: 0, effAlpha: 1.0,
            workCanvas: null, workCtx: null, lastFadeVal: -1,
            x: 0, y: 0, w: 0, h: 0, px: 0, py: 0, ang: 0, sc: 0.45
          };
          item.img.onload = function () {
            item.ready = true;
            var mw = Math.max(8, Math.round(sp.natW * 0.5));
            var mh = Math.max(8, Math.round(sp.natH * 0.5));
            var mc = document.createElement('canvas');
            mc.width = mw; mc.height = mh;
            var mctx = mc.getContext('2d');
            mctx.drawImage(item.img, 0, 0, mw, mh);
            var idata = mctx.getImageData(0, 0, mw, mh).data;
            var mask = new Uint8Array(mw * mh);
            for (var p = 0; p < mw * mh; p++) mask[p] = idata[p * 4 + 3];
            item.alphaMask = mask;
            item.mw = mw; item.mh = mh;
            if (sp.fadeZone) {
              item.workCanvas = document.createElement('canvas');
              item.workCanvas.width = sp.natW;
              item.workCanvas.height = sp.natH;
              item.workCtx = item.workCanvas.getContext('2d');
            }
          };
          item.img.src = SUMMER_BAMBOO_URLS[sp.id];
          bambooSprites.push(item);
          bambooById[sp.id] = item;
        })(BAMBOO_SPECS[bi]);
      }
    }

    var rain = [], rimRipples = [], flecks = [], tipDrips = [], squall = 0;
    function spawnRain(layer, randY) {
      var len = layer === 0 ? (15 + Math.random() * 10) : layer === 1 ? (24 + Math.random() * 13) : (30 + Math.random() * 14);
      var spd = layer === 0 ? (7.0 + Math.random() * 2.2) : layer === 1 ? (10.2 + Math.random() * 3.0) : (13.0 + Math.random() * 3.2);
      return {
        layer: layer,
        x: geom.pillLeft - 14 + Math.random() * (geom.pillW + 60),
        y: randY ? Math.random() * (geom.pillTop - 1) : (-len - Math.random() * 36),
        vxOff: 0, len: len, spd: spd,
        w: layer === 0 ? 0.52 : layer === 1 ? 0.78 : 1.0,
        a: layer === 0 ? (0.11 + Math.random() * 0.09) : layer === 1 ? (0.25 + Math.random() * 0.20) : (0.40 + Math.random() * 0.18)
      };
    }
    for (var i0 = 0; i0 < 18; i0++) rain.push(spawnRain(0, true));
    for (var i1 = 0; i1 < 18; i1++) rain.push(spawnRain(1, true));
    for (var i2 = 0; i2 < 5; i2++) rain.push(spawnRain(2, true));

    function leafFadeEase(prog, win) {
      var a = win ? win[0] : 0, b = win ? win[1] : 1;
      var u = Math.max(0, Math.min(1, (prog - a) / Math.max(0.01, b - a)));
      return u * u * u * (u * (u * 6 - 15) + 10);
    }

    function stepLeafSpring(it, dtSec, dtMs) {
      var sp = it.spec;
      if (it.hitCd > 0) it.hitCd = Math.max(0, it.hitCd - dtMs);
      var accAng = -sp.kAng * it.dispAng - sp.cAng * it.velAng;
      it.velAng += accAng * dtSec;
      it.dispAng += it.velAng * dtSec;
      if (it.dispAng > sp.maxAng) { it.dispAng = sp.maxAng; it.velAng *= 0.15; }
      if (it.dispAng < -sp.maxAng) { it.dispAng = -sp.maxAng; it.velAng *= 0.15; }

      var accY = -26 * it.dispY - 9.0 * it.velY;
      it.velY += accY * dtSec;
      it.dispY += it.velY * dtSec;
      if (it.dispY > sp.maxY) { it.dispY = sp.maxY; it.velY *= 0.15; }
      if (it.dispY < -0.6) { it.dispY = -0.6; it.velY *= 0.15; }
    }

    function updateBambooPhysics(ts, dt, mix, fadeProg) {
      var scH = geom.pillH / 192;
      var scW = geom.pillW / 860;
      var sc = Math.max(0.40, Math.min(0.60, Math.min(scH, Math.max(0.44, scW * 1.15))));
      var calm = 1 - mix * 0.38;
      var dtSec = Math.min(0.033, dt * 0.001);

      for (var i = 0; i < bambooSprites.length; i++) {
        var it = bambooSprites[i], sp = it.spec;
        if (sp.parent) continue;
        stepLeafSpring(it, dtSec, dt);
        var localFade = leafFadeEase(fadeProg, sp.fadeWin);
        it.localFade = localFade;
        it.effAlpha = 1 - (1 - sp.typeMinAlpha) * localFade;

        var breeze = (Math.sin(ts * 0.00092 + sp.swayPh) * sp.swayAmp + Math.sin(ts * 0.00182 + sp.swayPh * 1.3) * (sp.swayAmp * 0.34) - squall * 0.022) * calm;
        it.ang = breeze + it.dispAng;
        it.sc = sc; it.w = sp.natW * sc; it.h = sp.natH * sc;
        it.x = sp.side === 'r' ? (geom.pillRight + sp.relX * sc) : (geom.pillLeft + sp.relX * sc);
        it.y = geom.pillTop + sp.relY * sc;
        if (sp.id === 'sp_left_side') it.x = Math.max(0, geom.pillLeft - it.w * 0.78);
        if (sp.id === 'sp_right_corner') it.x = Math.min(geom.w - it.w + 4, geom.pillRight - it.w * 0.50);

        it.px = it.x + it.w * sp.pivotU;
        it.py = it.y + it.h * sp.pivotV + it.dispY;

        if (sp.dripU >= 0 && it.wet >= 1.0 && localFade < 0.55) {
          it.wet = 0.08;
          var lx = (sp.dripU - sp.pivotU) * it.w, ly = (sp.dripV - sp.pivotV) * it.h;
          var ca = Math.cos(it.ang), sa = Math.sin(it.ang);
          tipDrips.push({ x: it.px + lx * ca - ly * sa, y: it.py + lx * sa + ly * ca + 1, vy: 0.45, r: 1.35 * sc * 2, life: 1 });
          it.velAng += 0.045;
        }
      }

      var parent = bambooById['sp_right_branch'];
      if (parent) {
        var caP = Math.cos(parent.ang), saP = Math.sin(parent.ang);
        for (var j = 0; j < bambooSprites.length; j++) {
          var ch = bambooSprites[j], csp = ch.spec;
          if (csp.parent !== 'sp_right_branch') continue;
          stepLeafSpring(ch, dtSec, dt);
          var chFade = leafFadeEase(fadeProg, csp.fadeWin);
          ch.localFade = chFade;
          ch.effAlpha = 1 - (1 - csp.typeMinAlpha) * chFade;
          ch.sc = sc; ch.w = csp.natW * sc; ch.h = csp.natH * sc;
          var dxJ = (csp.attachX - RIGHT_ROOT_X) * sc, dyJ = (csp.attachY - RIGHT_ROOT_Y) * sc;
          ch.px = parent.px + dxJ * caP - dyJ * saP;
          ch.py = parent.py + dxJ * saP + dyJ * caP + ch.dispY;
          ch.ang = parent.ang + Math.sin(ts * 0.00105 + csp.swayPh) * csp.swayAmp * calm + ch.dispAng;
        }
      }
    }

    function hitTestBambooAlpha(wx, wy) {
      for (var i = bambooSprites.length - 1; i >= 0; i--) {
        var it = bambooSprites[i];
        if (!it.ready || !it.alphaMask || it.effAlpha < 0.36) continue;
        var dx = wx - it.px, dy = wy - it.py;
        var ca = Math.cos(-it.ang), sa = Math.sin(-it.ang);
        var lx = dx * ca - dy * sa + it.w * it.spec.pivotU;
        var ly = dx * sa + dy * ca + it.h * it.spec.pivotV;
        if (lx < 0 || lx >= it.w || ly < 0 || ly >= it.h) continue;
        var u = lx / it.w, v = ly / it.h;
        var fz = it.spec.fadeZone;
        if (fz && (it.localFade || 0) > 0.5) {
          var origX = u * it.spec.natW, origY = v * it.spec.natH;
          if (origX >= fz.x0 && origX <= fz.x1 && origY > fz.yStart + 8) continue;
        }
        var mx = Math.floor(u * it.mw), my = Math.floor(v * it.mh);
        if (mx >= 0 && mx < it.mw && my >= 0 && my < it.mh && it.alphaMask[my * it.mw + mx] > 95) {
          return { idx: i, u: u, v: v };
        }
      }
      return null;
    }

    function getBranchDrawable(it) {
      var fz = it.spec.fadeZone;
      var mix = it.localFade || 0;
      if (!fz || mix <= 0.004 || !it.workCanvas) return it.img;
      if (Math.abs(mix - it.lastFadeVal) > 0.004) {
        it.lastFadeVal = mix;
        var wc = it.workCtx, w = it.spec.natW, h = it.spec.natH;
        wc.clearRect(0, 0, w, h);
        wc.globalCompositeOperation = 'source-over';
        wc.globalAlpha = 1;
        wc.drawImage(it.img, 0, 0);
        var eraseStrength = mix * (1 - fz.minAlpha);
        if (eraseStrength > 0.003) {
          wc.save();
          wc.globalCompositeOperation = 'destination-out';
          var grd = wc.createLinearGradient(0, fz.yStart, 0, fz.yEnd);
          grd.addColorStop(0, 'rgba(0,0,0,0)');
          grd.addColorStop(1, 'rgba(0,0,0,' + eraseStrength.toFixed(4) + ')');
          wc.fillStyle = grd;
          wc.fillRect(fz.x0, fz.yStart, fz.x1 - fz.x0, h - fz.yStart);
          wc.restore();
        }
      }
      return it.workCanvas;
    }

    function drawBambooSprites(c, light) {
      for (var i = 0; i < bambooSprites.length; i++) {
        var it = bambooSprites[i];
        if (!it.ready || it.effAlpha <= 0.01) continue;
        var src = getBranchDrawable(it);
        c.save();
        c.globalAlpha = it.effAlpha;
        c.translate(it.px, it.py);
        c.rotate(it.ang);
        if (it.spec.shadow && it.effAlpha > 0.35) {
          var shFade = Math.min(1, (it.effAlpha - 0.35) / 0.65);
          c.shadowColor = light ? ('rgba(12, 46, 36, ' + (0.18 * shFade).toFixed(3) + ')') : ('rgba(2, 8, 14, ' + (0.46 * shFade).toFixed(3) + ')');
          c.shadowBlur = light ? 5 : 8;
          c.shadowOffsetX = 1.5;
          c.shadowOffsetY = 3.2;
        }
        c.drawImage(src, -it.w * it.spec.pivotU, -it.h * it.spec.pivotV, it.w, it.h);
        c.restore();
      }
    }

    return {
      onType: function (ratio) {
        var rx = 20 + Math.max(0, Math.min(1, ratio || 0.3)) * Math.max(36, geom.pillW - 44);
        addPondRipple(rx, 20 + Math.random() * 14, 18, 0.22);
      },
      onPondTap: function (px, py) {
        addPondRipple(px, py, 30, 0.34);
        scatterFish(px, py, 0.85);
      },
      onPondMove: function (px, py, spd) {
        var now = performance.now();
        if (spd > 4.5 && now - pondPtr.lastRippleAt > 110) {
          addPondRipple(px, py, 22 + Math.random() * 10, 0.24);
          pondPtr.lastRippleAt = now;
        }
      },
      onGust: function () {
        squall = 1.0;
        for (var i = 0; i < bambooSprites.length; i++) {
          var it = bambooSprites[i], sp = it.spec;
          var dir = (sp.id === 'sp_right_f3' || sp.id === 'sp_right_f4' || sp.id === 'sp_right_corner') ? 1 : -1;
          it.velAng += dir * (0.09 + Math.random() * 0.06);
          it.velY += 4.2 + Math.random() * 3.0;
        }
        scatterFish(geom.pillW * 0.5, geom.pillH * 0.45, 1.10);
        addPondRipple(geom.pillW * 0.32, geom.pillH * 0.4, 30, 0.28);
        addPondRipple(geom.pillW * 0.68, geom.pillH * 0.55, 28, 0.24);
      },
      step: function (c, ts, light, mix, dt, pCtx, fadeProg) {
        var dtMs = dt || 16.6;
        var dtScale = dtMs / 16.6;

        // 1. Render tranquil submerged pond + Voronoi caustics + 4 subtle koi inside #sncAgPill
        renderPond(pCtx, ts, dtMs, light, mix);

        // 2. Update 9 articulated bamboo sprites + pixel-collision transforms
        updateBambooPhysics(ts, dtMs, mix, fadeProg || 0);

        // Soft ambient moisture bloom along top-center glass edge
        c.save();
        var tmRx = Math.max(70, geom.pillW * 0.34), tmRy = 18;
        c.translate(geom.pillLeft + geom.pillW * 0.46, geom.pillTop);
        c.scale(1, tmRy / tmRx);
        var topMist = c.createRadialGradient(0, 0, 0, 0, 0, tmRx);
        topMist.addColorStop(0, light ? 'rgba(64, 158, 146, 0.10)' : 'rgba(136, 228, 218, 0.13)');
        topMist.addColorStop(0.55, light ? 'rgba(64, 158, 146, 0.03)' : 'rgba(136, 228, 218, 0.038)');
        topMist.addColorStop(1, 'rgba(136, 228, 218, 0)');
        c.fillStyle = topMist;
        c.beginPath(); c.arc(0, 0, tmRx, 0, Math.PI * 2); c.fill();
        c.restore();

        squall *= Math.pow(0.962, dtScale);
        var pace = 1.0 - mix * 0.32 + squall * 0.38;
        var slant = -0.17 - squall * 0.22 + mix * 0.04;

        // 3. Falling diagonal rain with pixel-exact bamboo alpha collision + Newtonian torque
        for (var r1 = 0; r1 < rain.length; r1++) {
          var d = rain[r1], sp = d.spd * pace * dtScale;
          if (ptr.active) {
            var dx = d.x - ptr.x, dy = d.y - ptr.y;
            if (dx * dx + dy * dy < 1600) d.vxOff += ptr.vx * 0.032;
          }
          d.vxOff *= 0.90;
          d.x += slant * sp + d.vxOff;
          d.y += sp;

          if (d.layer >= 1 && d.y >= geom.pillTop - 50 && d.y <= geom.pillTop + 72) {
            var hit = hitTestBambooAlpha(d.x, d.y);
            if (hit) {
              var bIt = bambooSprites[hit.idx], bSp = bIt.spec;
              var rx = d.x - bIt.px, ry = d.y - bIt.py;
              var dist = Math.max(10, Math.hypot(rx, ry));
              var torque = rx * 1.0 - ry * slant;
              var axialDown = Math.max(0.18, Math.max(0, ry / dist));
              var dropWeight = d.layer === 2 ? 1.0 : 0.62;
              var cdScale = bIt.hitCd > 0 ? 0.18 : 1.0;

              bIt.velAng += Math.max(-0.14, Math.min(0.14, torque * bSp.torqueScale * dropWeight)) * cdScale;
              bIt.velY += (3.8 + axialDown * 7.2) * dropWeight * cdScale;
              if (bIt.hitCd <= 0) bIt.hitCd = 280 + Math.random() * 90;

              if (bSp.parent && bambooById[bSp.parent] && cdScale > 0.5) {
                var par = bambooById[bSp.parent];
                var pTorque = (d.x - par.px) * 1.0 - (d.y - par.py) * slant;
                par.velAng += Math.max(-0.024, Math.min(0.024, pTorque * 0.00032 * dropWeight));
                par.velY += 0.95 * dropWeight;
              }
              if (bSp.dripU >= 0 && hit.u < 0.60) bIt.wet = Math.min(1.05, bIt.wet + 0.16);

              var numFlecks = d.layer === 2 ? 3 : 2;
              for (var sf = 0; sf < numFlecks; sf++) {
                var sAng = -Math.PI * (0.18 + Math.random() * 0.64), sSpd = 0.62 + Math.random() * 0.95;
                flecks.push({ x: d.x, y: d.y - 0.5, vx: Math.cos(sAng) * sSpd, vy: Math.sin(sAng) * sSpd, r: 0.44 + Math.random() * 0.34, floorY: Math.min(geom.pillTop + 18, d.y + 18), life: 1 });
              }
              rain[r1] = spawnRain(d.layer, false);
              continue;
            }
          }

          var ryRim = rimYAt(d.x);
          if (ryRim !== null && d.y >= ryRim && d.layer >= 1) {
            var u = (d.x - geom.pillLeft) / geom.pillW;
            if (u > 0.04 && u < 0.96) {
              rimRipples.push({ x: d.x, y: ryRim + 0.4, r: 1.4, maxR: (8.5 + Math.random() * 6.5) * (d.layer === 2 ? 1.12 : 0.84), spd: 0.42 + Math.random() * 0.20, life: 1 });
              for (var f = 0; f < 2; f++) {
                var dir = f === 0 ? -1 : 1;
                flecks.push({ x: d.x + dir * 0.8, y: ryRim - 0.5, vx: dir * (0.55 + Math.random() * 0.85), vy: -(0.95 + Math.random() * 1.10), r: 0.46 + Math.random() * 0.34, floorY: ryRim + 2, life: 1 });
              }
              if (Math.random() < 0.32) addPondRipple(d.x - geom.pillLeft, 6 + Math.random() * 14, 18 + Math.random() * 14, 0.20);
            }
            rain[r1] = spawnRain(d.layer, false);
            continue;
          }

          if (d.y > geom.pillTop + 8 || d.x < -18) { rain[r1] = spawnRain(d.layer, false); continue; }
          var alpha = d.a * (1 - mix * 0.24) * domeFade(d.x, Math.min(d.y, geom.pillTop));
          if (alpha < 0.02) continue;
          var tx = d.x - (slant + d.vxOff * 0.05) * d.len, ty = d.y - d.len;
          var rg = c.createLinearGradient(tx, ty, d.x, d.y);
          if (light) { rg.addColorStop(0, 'rgba(54, 120, 126, 0)'); rg.addColorStop(0.7, 'rgba(54, 120, 126, ' + (alpha * 0.56).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(32, 98, 108, ' + (alpha * 0.88).toFixed(3) + ')'); }
          else { rg.addColorStop(0, 'rgba(176, 232, 234, 0)'); rg.addColorStop(0.7, 'rgba(182, 238, 238, ' + (alpha * 0.52).toFixed(3) + ')'); rg.addColorStop(1, 'rgba(232, 252, 250, ' + (alpha * 0.92).toFixed(3) + ')'); }
          c.strokeStyle = rg; c.lineWidth = d.w; c.lineCap = 'round';
          c.beginPath(); c.moveTo(tx, ty); c.lineTo(d.x, d.y); c.stroke();
        }

        var rc = light ? 'rgba(42, 124, 120,' : 'rgba(196, 246, 238,';
        for (var r2 = rimRipples.length - 1; r2 >= 0; r2--) {
          var rp = rimRipples[r2]; rp.r += rp.spd * dtScale; rp.life = Math.max(0, 1 - rp.r / rp.maxR);
          if (rp.life <= 0.02) { rimRipples.splice(r2, 1); continue; }
          c.strokeStyle = rc + (rp.life * rp.life * (light ? 0.42 : 0.48)).toFixed(3) + ')';
          c.lineWidth = 0.72;
          c.beginPath(); c.ellipse(rp.x, rp.y, rp.r, Math.max(0.55, rp.r * 0.16), 0, 0, Math.PI * 2); c.stroke();
        }

        drawBambooSprites(c, light);

        for (var td = tipDrips.length - 1; td >= 0; td--) {
          var dr = tipDrips[td];
          dr.vy += 0.24 * dtScale; dr.y += dr.vy * dtScale;
          if (dr.y >= geom.pillTop + 30) {
            addPondRipple(dr.x - geom.pillLeft, Math.max(10, dr.y - geom.pillTop), 22, 0.24);
            tipDrips.splice(td, 1); continue;
          }
          c.beginPath(); c.ellipse(dr.x, dr.y, dr.r * 0.72, dr.r * 1.32, 0, 0, Math.PI * 2);
          c.fillStyle = light ? 'rgba(64, 152, 148, 0.68)' : 'rgba(206, 246, 242, 0.78)';
          c.fill();
        }

        for (var fk = flecks.length - 1; fk >= 0; fk--) {
          var fl = flecks[fk];
          fl.x += fl.vx * dtScale; fl.y += fl.vy * dtScale; fl.vy += 0.20 * dtScale; fl.life -= 0.072 * dtScale;
          if (fl.life <= 0 || fl.y > (fl.floorY || geom.pillTop + 4)) { flecks.splice(fk, 1); continue; }
          c.beginPath(); c.arc(fl.x, fl.y, fl.r, 0, Math.PI * 2);
          c.fillStyle = light ? ('rgba(54, 134, 128, ' + (fl.life * 0.62).toFixed(3) + ')') : ('rgba(222, 252, 246, ' + (fl.life * 0.78).toFixed(3) + ')');
          c.fill();
        }
      }
    };
  }

  /* ── Loop Management (0% CPU when hidden / collapsed / off / reduced motion) ── */
  function hidePondCanvas() {
    if (pondCtx && pondCanvasEl) {
      pondCtx.clearRect(0, 0, Math.max(120, Math.round(geom.pillW)), Math.max(48, Math.round(geom.pillH)));
    }
    if (pondCanvasEl && pondShown) {
      pondCanvasEl.style.display = 'none';
      pondShown = false;
    }
  }

  function stopLoop() {
    if (rafId) {
      global.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (ctx && canvasEl) {
      ctx.clearRect(0, 0, geom.w, geom.h);
    }
    hidePondCanvas();
  }

  function tick(ts) {
    rafId = 0;
    if (!shouldRun()) {
      if (ctx) ctx.clearRect(0, 0, geom.w, geom.h);
      hidePondCanvas();
      return;
    }
    var rawDt = lastTs ? Math.min(250, Math.max(0, ts - lastTs)) : 16;
    var dt = Math.min(48, rawDt);
    lastTs = ts;

    ctx.clearRect(0, 0, geom.w, geom.h);
    var targetMix = thinking ? 1 : 0;
    thinkMix += (targetMix - thinkMix) * Math.min(1, rawDt * 0.006);
    if (thinkMix < 0.003 && !thinking) thinkMix = 0;

    // Unhurried 1.45s typing dissolve / 1.70s restore progression (driven directly by #sncAgInput state)
    var hasText = !!(inputEl && inputEl.value && inputEl.value.length > 0);
    var targetFade = hasText ? 1.0 : (inputFocused ? 0.28 : 0.0);
    var stepPerMs = targetFade > typeFadeProg ? (1 / 1450) : (1 / 1700);
    var fadeDiff = targetFade - typeFadeProg;
    var maxFadeStep = rawDt * stepPerMs;
    if (Math.abs(fadeDiff) <= maxFadeStep) typeFadeProg = targetFade;
    else typeFadeProg += fadeDiff > 0 ? maxFadeStep : -maxFadeStep;

    var active = getResolvedSeason();
    var light = isLight();
    if (active === 'summer') {
      if (pondCanvasEl && !pondShown) {
        pondCanvasEl.style.display = 'block';
        pondShown = true;
      }
    } else {
      hidePondCanvas();
    }

    if (thinkMix > 0.01 && active !== 'off') {
      drawSeamlessThinkingAura(ctx, active, ts, light, thinkMix);
    }
    if (engines && engines[active]) {
      engines[active].step(ctx, ts, light, thinkMix, dt, pondCtx, typeFadeProg);
    }
    rafId = global.requestAnimationFrame(tick);
  }

  function ensureLoop() {
    if (shouldRun()) {
      resize();
      if (!rafId) {
        lastTs = 0;
        rafId = global.requestAnimationFrame(tick);
      }
    } else {
      stopLoop();
    }
  }

  /* ── Settings Dynamic Subtitle Helper (8-language aware via window.T / SNC_T) ── */
  function tr(key, fallback) {
    try {
      if (typeof global.SNC_T === 'function') {
        var v = global.SNC_T(key);
        if (v && v !== key) return v;
      }
    } catch (_e) {}
    return fallback;
  }

  function refreshDesc() {
    var el = document.getElementById('sncSetAgSeasonDesc');
    if (!el) return;
    var autoS = detectSeasonT1();
    var seasonLbl = tr('agseason.' + autoS, autoS);
    var tpl;
    if (pref === 'auto') {
      tpl = tr('theme.agSeasonDescAuto', '随系统时间自动切换（3–5春 / 6–8夏 / 9–11秋 / 12–2冬）· 当前：{season}');
      el.textContent = tpl.replace('{season}', seasonLbl);
    } else if (pref === 'off') {
      el.textContent = tr('theme.agSeasonDescOff', '已关闭输入框四季微景，保持纯净玻璃匣。');
    } else {
      var curLbl = tr('agseason.' + pref, pref);
      tpl = tr('theme.agSeasonDescManual', '已手动锁定为 {current} · 切回「随时间自动」将按系统时间展示 {auto}');
      el.textContent = tpl.replace('{current}', curLbl).replace('{auto}', seasonLbl);
    }
  }

  function setPref(nextPref, silent) {
    var v = VALID[String(nextPref || '')] ? String(nextPref) : 'auto';
    pref = v;
    try { localStorage.setItem(LS_KEY, v); } catch (_e) {}
    document.documentElement.setAttribute('data-agseason', v);
    Array.prototype.forEach.call(document.querySelectorAll('[data-set-agseason]'), function (btn) {
      btn.classList.toggle('is-on', btn.getAttribute('data-set-agseason') === v);
    });
    refreshDesc();
    ensureLoop();
    if (!silent && global.SNC_AUDIO && typeof global.SNC_AUDIO.play === 'function') {
      try { global.SNC_AUDIO.play('ui.toggle', { on: v !== 'off' }); } catch (_e) {}
    }
  }

  function onPointerUpdate(clientX, clientY) {
    if (!stageEl || !shouldRun()) return;
    var sr = stageEl.getBoundingClientRect();
    var lx = clientX - sr.left, ly = clientY - sr.top;
    if (lx >= -10 && lx <= geom.w + 10 && ly >= -10 && ly <= geom.h + 10) {
      ptr.vx = ptr.active ? (lx - ptr.lx) : 0;
      ptr.vy = ptr.active ? (ly - ptr.ly) : 0;
      ptr.x = lx; ptr.y = ly; ptr.lx = lx; ptr.ly = ly; ptr.active = true;
    } else {
      ptr.active = false;
    }
    if (pillEl) {
      var pr = pillEl.getBoundingClientRect();
      var px = clientX - pr.left, py = clientY - pr.top;
      if (px >= 0 && px <= pr.width && py >= 0 && py <= pr.height) {
        pondPtr.vx = pondPtr.active ? (px - pondPtr.lx) : 0;
        pondPtr.vy = pondPtr.active ? (py - pondPtr.ly) : 0;
        pondPtr.x = px; pondPtr.y = py; pondPtr.lx = px; pondPtr.ly = py; pondPtr.active = true;
        if (engines && engines.summer && getResolvedSeason() === 'summer') {
          engines.summer.onPondMove(px, py, Math.hypot(pondPtr.vx, pondPtr.vy));
        }
      } else {
        pondPtr.active = false;
      }
    }
  }

  function init() {
    if (mounted) { ensureLoop(); refreshDesc(); return; }
    agentEl = document.getElementById('sncAgent');
    dockEl = document.getElementById('sncAgDock');
    pillEl = document.getElementById('sncAgPill');
    inputEl = document.getElementById('sncAgInput');
    if (!dockEl || !pillEl) return;

    try {
      var saved = localStorage.getItem(LS_KEY);
      if (saved && VALID[saved]) pref = saved;
    } catch (_e) {}
    document.documentElement.setAttribute('data-agseason', pref);

    stageEl = document.getElementById('sncAgSeasonStage');
    if (!stageEl) {
      stageEl = document.createElement('div');
      stageEl.id = 'sncAgSeasonStage';
      stageEl.className = 'snc-ag-season-stage';
      stageEl.setAttribute('aria-hidden', 'true');
      canvasEl = document.createElement('canvas');
      canvasEl.id = 'sncAgSeasonCanvas';
      canvasEl.className = 'snc-ag-season-canvas';
      stageEl.appendChild(canvasEl);
      dockEl.insertBefore(stageEl, dockEl.firstChild);
    } else {
      canvasEl = stageEl.querySelector('canvas');
    }
    ctx = canvasEl ? canvasEl.getContext('2d') : null;
    if (!ctx) return;

    pondCanvasEl = document.getElementById('sncAgPondCanvas');
    if (!pondCanvasEl) {
      pondCanvasEl = document.createElement('canvas');
      pondCanvasEl.id = 'sncAgPondCanvas';
      pondCanvasEl.className = 'snc-ag-pond-canvas';
      pondCanvasEl.setAttribute('aria-hidden', 'true');
      pillEl.insertBefore(pondCanvasEl, pillEl.firstChild);
    }
    pondCtx = pondCanvasEl ? pondCanvasEl.getContext('2d') : null;

    mounted = true;
    resize();
    engines = {
      winter: createWinterEngine(),
      spring: createSpringEngine(),
      autumn: createAutumnEngine(),
      summer: createSummerEngine()
    };

    if (inputEl) {
      inputEl.addEventListener('focus', function () { inputFocused = true; });
      inputEl.addEventListener('blur', function () { inputFocused = false; });
    }
    pillEl.addEventListener('pointerdown', function (e) {
      if (!shouldRun() || !engines || getResolvedSeason() !== 'summer') return;
      var pr = pillEl.getBoundingClientRect();
      engines.summer.onPondTap(e.clientX - pr.left, e.clientY - pr.top);
    });

    var ptrHost = agentEl || dockEl;
    ptrHost.addEventListener('pointermove', function (e) { onPointerUpdate(e.clientX, e.clientY); });
    ptrHost.addEventListener('pointerleave', function () { ptr.active = false; ptr.vx = 0; ptr.vy = 0; pondPtr.active = false; });
    ptrHost.addEventListener('touchmove', function (e) {
      if (e.touches && e.touches[0]) onPointerUpdate(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: true });
    ptrHost.addEventListener('touchend', function () { ptr.active = false; ptr.vx = 0; ptr.vy = 0; pondPtr.active = false; });

    if (typeof ResizeObserver !== 'undefined') {
      resizeObs = new ResizeObserver(function () { if (shouldRun()) resize(); });
      resizeObs.observe(pillEl);
      if (agentEl) resizeObs.observe(agentEl);
    }
    global.addEventListener('resize', function () { if (shouldRun()) resize(); });
    document.addEventListener('visibilitychange', function () {
      refreshDesc();
      ensureLoop();
    });
    global.addEventListener('storage', function (e) {
      if (e && e.key === LS_KEY && e.newValue && VALID[e.newValue]) setPref(e.newValue, true);
    });

    if (typeof MutationObserver !== 'undefined') {
      mutObs = new MutationObserver(function () {
        resize();
        ensureLoop();
      });
      mutObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-skin', 'data-realm', 'class'] });
      if (agentEl) mutObs.observe(agentEl, { attributes: true, attributeFilter: ['class'] });
    }

    setPref(pref, true);
  }

  global.SNC_AG_SEASONS = {
    LS_KEY: LS_KEY,
    init: init,
    setPref: setPref,
    getPref: function () { return pref; },
    getResolvedSeason: getResolvedSeason,
    detectSeasonT1: detectSeasonT1,
    setThinking: function (on) { thinking = Boolean(on); },
    onType: function (ratio) {
      if (!shouldRun() || !engines) return;
      var eng = engines[getResolvedSeason()];
      if (eng && eng.onType) eng.onType(ratio);
    },
    onGust: function () {
      if (!shouldRun() || !engines) return;
      var eng = engines[getResolvedSeason()];
      if (eng && eng.onGust) eng.onGust();
    },
    refreshDesc: refreshDesc,
    resize: resize
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
