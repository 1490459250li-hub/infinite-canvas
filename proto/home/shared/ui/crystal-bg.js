/**
 * 《无限画布》Scheme 3 ·「碎晶织梦 · Crystalline Facet Studio」
 * crystal-bg.js — 零依赖纯原生 Canvas2D 低功耗底层碎晶与二十八宿星轨视差引擎
 *
 * API: window.SNC_CRYSTAL_BG
 *   - mount(stageEl)
 *   - unmount()
 *   - setActive(on)
 *   - setView(x, y, k)
 *   - setTheme(realm, palette)
 *   - setBusy(isGenerating)
 *   - pulseWire(x1, y1, x2, y2)
 *
 * 功耗纪律：
 *   - 静止（无视口变化 + 非生图态 + 无脉冲光粒 + 鼠标静止 > 600ms）自动停止 rAF，CPU/GPU 归 0%。
 *   - data-motion="reduced" 严格仅绘制 1 帧静态星雾与碎晶剪影，永不空转循环。
 */
(function (global) {
  'use strict';

  /* ------------------------------------------------------------------------
     1. 5 套色盘映射（表世界白水晶折射 × 里世界深空棱镜鎏金）
     ------------------------------------------------------------------------ */
  var PALETTES = {
    // 0: 原片紫微（默认）
    original: {
      dark:  { primary: [157, 92, 255],  cyan: [216, 180, 254], gold: [223, 192, 133], star: [232, 224, 255] },
      light: { primary: [122, 62, 214],  cyan: [157, 92, 255],  gold: [176, 132, 56],  star: [62, 42, 98] }
    },
    // 1: 宋瓷天青
    celadon: {
      dark:  { primary: [61, 142, 160],  cyan: [156, 224, 236], gold: [201, 168, 106], star: [216, 240, 244] },
      light: { primary: [45, 118, 136],  cyan: [86, 168, 186],  gold: [164, 128, 62],  star: [42, 74, 88] }
    },
    // 2: 炼金羊皮
    parchment: {
      dark:  { primary: [184, 132, 70],  cyan: [229, 197, 133], gold: [248, 220, 162], star: [244, 232, 212] },
      light: { primary: [156, 104, 44],  cyan: [194, 146, 82],  gold: [178, 128, 48],  star: [82, 62, 44] }
    },
    // 3: 敦煌石青
    dunhuang: {
      dark:  { primary: [76, 126, 224],  cyan: [152, 186, 255], gold: [232, 122, 107], star: [224, 234, 255] },
      light: { primary: [52, 98, 192],   cyan: [92, 142, 224],  gold: [194, 72, 56],   star: [38, 56, 94] }
    },
    // 5: 曜石钛铁（默认工业硬朗）
    obsidian: {
      dark:  { primary: [214, 98, 32],   cyan: [188, 198, 214], gold: [240, 138, 75],  star: [228, 234, 244] },
      light: { primary: [186, 74, 16],   cyan: [82, 96, 117],   gold: [200, 82, 20],   star: [42, 52, 68] }
    },
    // 6: 浑仪青铜
    bronze: {
      dark:  { primary: [36, 123, 115],  cyan: [125, 211, 202], gold: [212, 170, 94],  star: [228, 236, 234] },
      light: { primary: [29, 104, 98],   cyan: [62, 150, 142],  gold: [158, 113, 36],  star: [44, 58, 56] }
    },
    // 7: 寒渊深靛
    cobalt: {
      dark:  { primary: [46, 104, 235],  cyan: [152, 186, 255], gold: [164, 188, 224], star: [224, 236, 255] },
      light: { primary: [29, 82, 204],   cyan: [85, 133, 242],  gold: [70, 95, 138],   star: [34, 54, 92] }
    },
    // 8: 玄武赤铁
    basalt: {
      dark:  { primary: [204, 59, 40],   cyan: [184, 190, 203], gold: [237, 106, 88],  star: [232, 234, 240] },
      light: { primary: [184, 46, 28],   cyan: [77, 82, 92],    gold: [184, 46, 28],   star: [46, 48, 56] }
    },
    // 9: 松烟冷墨
    inkslate: {
      dark:  { primary: [47, 110, 91],   cyan: [188, 199, 197], gold: [138, 201, 181], star: [228, 234, 233] },
      light: { primary: [36, 51, 48],    cyan: [70, 97, 91],    gold: [51, 102, 85],   star: [42, 52, 50] }
    },
    // 10: 霜银玄玉
    jade: {
      dark:  { primary: [63, 163, 138],  cyan: [148, 218, 202], gold: [212, 232, 224], star: [232, 246, 242] },
      light: { primary: [34, 120, 100],  cyan: [86, 158, 140],  gold: [120, 158, 146], star: [30, 62, 54] }
    },
    // 11: 冰雾深海
    frost: {
      dark:  { primary: [59, 130, 214],  cyan: [124, 196, 250], gold: [230, 239, 252], star: [247, 254, 254] },
      light: { primary: [50, 108, 168],  cyan: [74, 120, 168],  gold: [146, 167, 191], star: [51, 65, 85] }
    }
  };

  var PALETTE_ORDER = ['obsidian', 'bronze', 'cobalt', 'basalt', 'inkslate', 'original', 'celadon', 'parchment', 'dunhuang', 'jade', 'frost'];

  function resolvePalette(realm, palette) {
    var isLight = realm === 'surface' || realm === 'light' || realm === 'outer' || realm === 'day' || realm === false;
    var key = 'original';
    if (typeof palette === 'number') {
      key = PALETTE_ORDER[((palette % PALETTE_ORDER.length) + PALETTE_ORDER.length) % PALETTE_ORDER.length];
    } else if (typeof palette === 'string') {
      var p = palette.toLowerCase();
      if (PALETTES[p]) key = p;
      else if (p.indexOf('celadon') >= 0 || p.indexOf('cyan') >= 0 || p.indexOf('glacier') >= 0) key = 'celadon';
      else if (p.indexOf('parch') >= 0 || p.indexOf('gold') >= 0 || p.indexOf('solaris') >= 0) key = 'parchment';
      else if (p.indexOf('dunhuang') >= 0 || p.indexOf('blue') >= 0 || p.indexOf('aurora') >= 0) key = 'dunhuang';
      else if (p.indexOf('jade') >= 0 || p.indexOf('emerald') >= 0 || p.indexOf('green') >= 0) key = 'jade';
    }
    var palEntry = PALETTES[key] || PALETTES.original;
    return {
      isLight: isLight,
      colors: palEntry[isLight ? 'light' : 'dark']
    };
  }

  function rgba(rgb, a) {
    return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a.toFixed(4) + ')';
  }

  /* ------------------------------------------------------------------------
     2. 确定性伪随机数（确保星宿与 18 枚碎晶构图稳定克制）
     ------------------------------------------------------------------------ */
  function createRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------------
     3. 构建第 1 层数据：二十八宿微星点与四象星宿细线
     ------------------------------------------------------------------------ */
  function buildConstellations() {
    var rng = createRng(20260328);
    // 四象分区中心（避开画布正中心高频修图区，形成环抱式星穹）
    var quadrants = [
      { cx: 0.16, cy: 0.22, rx: 0.14, ry: 0.16 }, // 东方青龙 7 宿
      { cx: 0.84, cy: 0.24, rx: 0.14, ry: 0.16 }, // 北方玄武 7 宿
      { cx: 0.18, cy: 0.78, rx: 0.15, ry: 0.15 }, // 南方朱雀 7 宿
      { cx: 0.83, cy: 0.78, rx: 0.14, ry: 0.15 }  // 西方白虎 7 宿
    ];

    var stars = [];
    var links = [];

    for (var q = 0; q < 4; q++) {
      var quad = quadrants[q];
      var baseIdx = stars.length;
      for (var i = 0; i < 7; i++) {
        var angle = (i / 7) * Math.PI * 1.65 + q * 1.1 + (rng() - 0.5) * 0.35;
        var dist = 0.28 + rng() * 0.72;
        var u = quad.cx + Math.cos(angle) * quad.rx * dist;
        var v = quad.cy + Math.sin(angle) * quad.ry * dist;
        stars.push({
          u: Math.max(0.03, Math.min(0.97, u)),
          v: Math.max(0.04, Math.min(0.96, v)),
          r: i % 3 === 0 ? 1.55 : 0.9 + rng() * 0.55,
          bright: i % 3 === 0 ? 1.0 : 0.52 + rng() * 0.36,
          phase: rng() * Math.PI * 2
        });
      }
      // 宿内星轨连线（链式 + 1 条分叉）
      for (var j = 0; j < 6; j++) {
        links.push([baseIdx + j, baseIdx + j + 1]);
      }
      links.push([baseIdx + 1, baseIdx + 4]);
    }

    // 补充少量极微弱远景背景尘星（32 颗，仅作景深呼吸）
    var dust = [];
    for (var d = 0; d < 32; d++) {
      dust.push({
        u: 0.02 + rng() * 0.96,
        v: 0.02 + rng() * 0.96,
        r: 0.55 + rng() * 0.7,
        alpha: 0.25 + rng() * 0.45
      });
    }

    return { stars: stars, links: links, dust: dust };
  }

  /* ------------------------------------------------------------------------
     4. 构建第 2 层数据：18 枚参数化多面透明水晶碎片剪影
     ------------------------------------------------------------------------ */
  function buildCrystalShards() {
    var rng = createRng(1809427);
    var shards = [];
    // 18 枚围绕画布四周黄金比例散布，留白中心校色区
    var anchors = [
      [0.08, 0.14], [0.24, 0.09], [0.46, 0.07], [0.71, 0.10], [0.91, 0.15],
      [0.06, 0.42], [0.19, 0.36], [0.82, 0.35], [0.94, 0.44],
      [0.07, 0.68], [0.22, 0.62], [0.78, 0.64], [0.93, 0.70],
      [0.12, 0.90], [0.34, 0.92], [0.58, 0.93], [0.79, 0.89], [0.92, 0.88]
    ];

    for (var i = 0; i < 18; i++) {
      var depth = i % 3 === 0 ? 1.0 : (i % 3 === 1 ? 0.68 : 0.38); // 近/中/远景深分层
      var sides = 5 + Math.floor(rng() * 3); // 5~7 棱边
      var baseR = (22 + rng() * 30) * (0.68 + depth * 0.42);
      var stretch = 1.18 + rng() * 0.52; // 晶体拉长比
      var rot = rng() * Math.PI * 2;
      var verts = [];

      for (var k = 0; k < sides; k++) {
        var theta = (k / sides) * Math.PI * 2 + (rng() - 0.5) * 0.26;
        var rad = baseR * (0.76 + rng() * 0.36);
        verts.push({
          x: Math.cos(theta) * rad * stretch,
          y: Math.sin(theta) * rad
        });
      }

      // 内部脊尖（模拟 3D 棱晶切割面交点）
      var apex = {
        x: (rng() - 0.5) * baseR * 0.42,
        y: (rng() - 0.5) * baseR * 0.34
      };

      // 为每个三角切割面预计算法线朝向亮度系数（省去每帧三角函数）
      var facetShades = [];
      for (var f = 0; f < sides; f++) {
        var v1 = verts[f];
        var v2 = verts[(f + 1) % sides];
        var mx = (v1.x + v2.x + apex.x) / 3;
        var my = (v1.y + v2.y + apex.y) / 3;
        var len = Math.hypot(mx, my) || 1;
        // 假定主光源来自左上方 (-0.65, -0.76)
        var ndotl = (-0.65 * (mx / len) + -0.76 * (my / len)) * 0.5 + 0.5;
        facetShades.push(0.25 + ndotl * 0.75);
      }

      shards.push({
        u: anchors[i][0] + (rng() - 0.5) * 0.04,
        v: anchors[i][1] + (rng() - 0.5) * 0.04,
        depth: depth,
        rot: rot,
        verts: verts,
        apex: apex,
        facetShades: facetShades,
        tintMode: i % 3, // 0: primary, 1: cyan, 2: gold 棱面微色散
        phase: rng() * Math.PI * 2
      });
    }

    return shards;
  }

  /* ------------------------------------------------------------------------
     5. 引擎核心状态与按需渲染调度器
     ------------------------------------------------------------------------ */
  var IDLE_MOUSE_MS = 600;
  var EPS = 0.04;

  var state = {
    mounted: false,
    active: true,
    busy: false,
    stageEl: null,
    canvas: null,
    ctx: null,
    width: 0,
    height: 0,
    dpr: 1,

    realm: 'inner',
    palette: 'original',
    resolvedTheme: resolvePalette('inner', 'original'),

    // 画布视口状态（平滑阻尼后立刻收敛休眠）
    view: { x: 0, y: 0, k: 1 },
    targetView: { x: 0, y: 0, k: 1 },

    // 轻微鼠标视差（静止 600ms 后自动休眠）
    mouse: { nx: 0, ny: 0, tx: 0, ty: 0, lastMove: 0 },

    // 数据层
    constellations: buildConstellations(),
    shards: buildCrystalShards(),

    // 第 3 层：贝塞尔脉冲光粒队列
    pulses: [],
    lastAmbientSpawn: 0,

    // 调度句柄
    rafId: null,
    lastFrameTime: 0,
    resizeObserver: null,
    motionObserver: null,
    reducedMedia: null,
    listenersBound: false
  };

  function isReducedMotion() {
    var html = document.documentElement;
    if (html && html.getAttribute('data-motion') === 'reduced') return true;
    if (state.reducedMedia && state.reducedMedia.matches) return true;
    return false;
  }

  function resizeCanvas() {
    if (!state.stageEl || !state.canvas) return;
    var rect = state.stageEl.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width || window.innerWidth));
    var h = Math.max(1, Math.round(rect.height || window.innerHeight));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (w === state.width && h === state.height && dpr === state.dpr) return;

    state.width = w;
    state.height = h;
    state.dpr = dpr;
    state.canvas.width = Math.round(w * dpr);
    state.canvas.height = Math.round(h * dpr);
    state.canvas.style.width = w + 'px';
    state.canvas.style.height = h + 'px';
  }

  function stopLoop() {
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  function wake(forceSingleFrame) {
    if (!state.mounted || !state.active || document.hidden) return;
    if (isReducedMotion()) {
      stopLoop();
      renderFrame(performance.now(), true);
      return;
    }
    if (forceSingleFrame && state.rafId === null) {
      state.lastFrameTime = performance.now();
      state.rafId = requestAnimationFrame(tick);
      return;
    }
    if (state.rafId === null) {
      state.lastFrameTime = performance.now();
      state.rafId = requestAnimationFrame(tick);
    }
  }

  /* ------------------------------------------------------------------------
     6. 脉冲光粒生成（pulseWire 与 busy 环境星尘）
     ------------------------------------------------------------------------ */
  function spawnPulse(x1, y1, x2, y2, isAmbient) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    var dist = Math.hypot(dx, dy);
    if (dist < 4) return;

    // 计算优雅的垂直贝塞尔拱起控制点
    var mx = (x1 + x2) * 0.5;
    var my = (y1 + y2) * 0.5;
    var bend = Math.min(110, Math.max(24, dist * 0.22)) * (dx >= 0 ? -1 : 1);
    var nx = -dy / dist;
    var ny = dx / dist;

    state.pulses.push({
      x1: x1,
      y1: y1,
      cx: mx + nx * bend,
      cy: my + ny * bend,
      x2: x2,
      y2: y2,
      start: performance.now(),
      duration: isAmbient ? 1350 : Math.min(1100, Math.max(620, dist * 1.15)),
      ambient: !!isAmbient
    });

    // 上限保护，防止异常连发堆积
    if (state.pulses.length > 24) {
      state.pulses.shift();
    }
  }

  function evalQuadBezier(p, t) {
    var inv = 1 - t;
    return {
      x: inv * inv * p.x1 + 2 * inv * t * p.cx + t * t * p.x2,
      y: inv * inv * p.y1 + 2 * inv * t * p.cy + t * t * p.y2
    };
  }

  /* ------------------------------------------------------------------------
     7. 三层克制光学渲染管线（总视觉不透明度严控 7%–14%）
     ------------------------------------------------------------------------ */
  function renderFrame(now, isStatic) {
    var ctx = state.ctx;
    if (!ctx || state.width <= 0 || state.height <= 0) return;

    var w = state.width;
    var h = state.height;
    var theme = state.resolvedTheme;
    var col = theme.colors;
    var isLight = theme.isLight;

    // 主不透明度系数（克制而不寡淡，确保 1440px 下切面高光与星宿清晰辨识）
    var masterAlpha = isLight ? 0.165 : 0.195;
    var busyBoost = state.busy && !isStatic ? (0.022 + Math.sin(now * 0.0024) * 0.012) : 0;

    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // 温和缩放阻尼因子（避免大倍率缩放时背景剧烈跳跃）
    var zoomShift = 1 + (Math.max(0.25, Math.min(3, state.view.k)) - 1) * 0.06;

    /* ---- 第 1 层：远景星宿细线与二十八宿微星点（0.08× 平滑阻尼视差，永不跳变） ---- */
    var ox1 = Math.atan((state.view.x * 0.08) / Math.max(240, w * 0.45)) * (w * 0.14) + state.mouse.nx * -10;
    var oy1 = Math.atan((state.view.y * 0.08) / Math.max(200, h * 0.45)) * (h * 0.14) + state.mouse.ny * -8;
    var px1 = ox1;
    var py1 = oy1;

    ctx.save();
    // 1A. 极细天球经纬弧（仅在边缘若隐若现）
    ctx.strokeStyle = rgba(col.star, masterAlpha * 0.34);
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(w * 0.5 + px1 * 0.4, h * 0.5 + py1 * 0.4, Math.min(w, h) * 0.44 * zoomShift, 0, Math.PI * 2);
    ctx.stroke();

    // 1B. 四象二十八宿星轨连线
    var stars = state.constellations.stars;
    var links = state.constellations.links;
    ctx.strokeStyle = rgba(col.cyan, masterAlpha * 0.52);
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (var l = 0; l < links.length; l++) {
      var sa = stars[links[l][0]];
      var sb = stars[links[l][1]];
      var ax = sa.u * w + px1;
      var ay = sa.v * h + py1;
      var bx = sb.u * w + px1;
      var by = sb.v * h + py1;
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
    }
    ctx.stroke();

    // 1C. 二十八宿微星点（带轻度主星菱芒）
    for (var s = 0; s < stars.length; s++) {
      var st = stars[s];
      var sx = st.u * w + px1;
      var sy = st.v * h + py1;
      var twinkle = isStatic ? 1 : (0.85 + Math.sin(now * 0.0014 + st.phase) * 0.15);
      var saAlpha = (masterAlpha + busyBoost) * (0.62 + st.bright * 0.38) * twinkle;

      ctx.fillStyle = rgba(col.star, Math.min(0.36, saAlpha * 1.55));
      ctx.beginPath();
      ctx.arc(sx, sy, st.r * 1.12, 0, Math.PI * 2);
      ctx.fill();

      // 主星微十字星芒
      if (st.r > 1.35) {
        var arm = st.r * 4.0;
        ctx.strokeStyle = rgba(col.gold, Math.min(0.42, saAlpha * 1.15));
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(sx - arm, sy);
        ctx.lineTo(sx + arm, sy);
        ctx.moveTo(sx, sy - arm);
        ctx.lineTo(sx, sy + arm);
        ctx.stroke();
      }
    }

    // 1D. 远景微尘星
    var dust = state.constellations.dust;
    ctx.fillStyle = rgba(col.star, masterAlpha * 0.45);
    for (var d = 0; d < dust.length; d++) {
      var du = dust[d];
      ctx.fillRect(du.u * w + px1 * 0.65, du.v * h + py1 * 0.65, du.r, du.r);
    }
    ctx.restore();

    /* ---- 第 2 层：18 枚参数化多面透明水晶碎片剪影（0.16× 视差） ---- */
    var px2Base = state.view.x * 0.16 + state.mouse.nx * -22;
    var py2Base = state.view.y * 0.16 + state.mouse.ny * -18;
    var shards = state.shards;

    for (var i = 0; i < shards.length; i++) {
      var sh = shards[i];
      var depthParallax = 0.65 + sh.depth * 0.55;
      // 平滑环绕坐标，保证大幅拖拽画布后碎晶仍优雅分布
      var rawX = sh.u * w + px2Base * depthParallax;
      var rawY = sh.v * h + py2Base * depthParallax;
      var margin = 90;
      var spanX = w + margin * 2;
      var spanY = h + margin * 2;
      var cx = (((rawX + margin) % spanX) + spanX) % spanX - margin;
      var cy = (((rawY + margin) % spanY) + spanY) % spanY - margin;

      var tintRgb = sh.tintMode === 0 ? col.primary : (sh.tintMode === 1 ? col.cyan : col.gold);
      // 远景模拟柔和景深虚化（无需昂贵 ctx.filter，零 GPU 负担）
      var depthOpacity = (masterAlpha + busyBoost) * (0.48 + sh.depth * 0.52);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(sh.rot + (isStatic ? 0 : Math.sin(now * 0.00035 + sh.phase) * 0.025));
      ctx.scale(zoomShift, zoomShift);

      // 远景碎片添加极轻量光学景深晕染环
      if (sh.depth < 0.5) {
        var halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 52);
        halo.addColorStop(0, rgba(tintRgb, depthOpacity * 0.36));
        halo.addColorStop(1, rgba(tintRgb, 0));
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, Math.PI * 2);
        ctx.fill();
      }

      // 绘制多面三角切割棱面
      var verts = sh.verts;
      var apex = sh.apex;
      var n = verts.length;

      for (var f = 0; f < n; f++) {
        var v1 = verts[f];
        var v2 = verts[(f + 1) % n];
        var shade = sh.facetShades[f];
        var fAlpha = depthOpacity * (0.22 + shade * 0.52);

        ctx.beginPath();
        ctx.moveTo(apex.x, apex.y);
        ctx.lineTo(v1.x, v1.y);
        ctx.lineTo(v2.x, v2.y);
        ctx.closePath();

        ctx.fillStyle = rgba(shade > 0.72 ? col.gold : tintRgb, fAlpha);
        ctx.fill();

        // 内部棱脊高光线
        ctx.strokeStyle = rgba(isLight ? tintRgb : col.star, depthOpacity * (0.44 + shade * 0.48));
        ctx.lineWidth = sh.depth > 0.8 ? 0.95 : 0.65;
        ctx.stroke();
      }

      // 外轮廓色散棱镜高光边（顶部高光 + 金色折射点）
      ctx.beginPath();
      ctx.moveTo(verts[0].x, verts[0].y);
      for (var v = 1; v < n; v++) {
        ctx.lineTo(verts[v].x, verts[v].y);
      }
      ctx.closePath();
      ctx.strokeStyle = rgba(sh.depth > 0.8 ? col.gold : col.cyan, Math.min(0.55, depthOpacity * 1.38));
      ctx.lineWidth = sh.depth > 0.8 ? 1.3 : 0.9;
      ctx.stroke();

      // 棱晶顶点星芒微反光
      ctx.fillStyle = rgba(isLight ? col.primary : [255, 255, 255], Math.min(0.65, depthOpacity * 1.65));
      ctx.beginPath();
      ctx.arc(apex.x, apex.y, sh.depth > 0.8 ? 1.75 : 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    /* ---- 第 3 层：生图脉冲光粒（仅 busy 或 pulseWire 存在时渲染） ---- */
    if (!isStatic && state.pulses.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = isLight ? 'source-over' : 'lighter';

      for (var pIdx = state.pulses.length - 1; pIdx >= 0; pIdx--) {
        var pulse = state.pulses[pIdx];
        var rawT = (now - pulse.start) / pulse.duration;
        if (rawT >= 1) {
          state.pulses.splice(pIdx, 1);
          continue;
        }

        // 三次缓动
        var t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
        var head = evalQuadBezier(pulse, t);
        var fade = Math.sin(rawT * Math.PI);
        var pOpacity = (pulse.ambient ? 0.24 : 0.58) * fade;

        // 隐约显现的贝塞尔星轨弧
        ctx.strokeStyle = rgba(col.cyan, pOpacity * 0.22);
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(pulse.x1, pulse.y1);
        ctx.quadraticCurveTo(pulse.cx, pulse.cy, pulse.x2, pulse.y2);
        ctx.stroke();

        // 拖尾星尘彗尾（8 段平滑衰减）
        var tailSteps = 8;
        var prev = head;
        for (var ts = 1; ts <= tailSteps; ts++) {
          var tt = Math.max(0, t - ts * 0.024);
          var pt = evalQuadBezier(pulse, tt);
          var ratio = 1 - ts / tailSteps;
          ctx.strokeStyle = rgba(ts < 3 ? col.gold : col.cyan, pOpacity * ratio * 0.85);
          ctx.lineWidth = (pulse.ambient ? 1.6 : 2.5) * ratio;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
          prev = pt;
        }

        // 光粒核心星辉
        var glowR = pulse.ambient ? 9 : 14;
        var grad = ctx.createRadialGradient(head.x, head.y, 0.5, head.x, head.y, glowR);
        grad.addColorStop(0, rgba([255, 255, 255], Math.min(0.9, pOpacity * 1.4)));
        grad.addColorStop(0.35, rgba(col.gold, pOpacity * 0.85));
        grad.addColorStop(1, rgba(col.primary, 0));
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(head.x, head.y, glowR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    // 避免未使用变量告警
    void ox1;
    void oy1;
  }

  /* ------------------------------------------------------------------------
     8. 主动画循环 & 静止零功耗休眠判定
     ------------------------------------------------------------------------ */
  function tick(now) {
    state.rafId = null;

    if (!state.mounted || !state.active || document.hidden) return;
    if (isReducedMotion()) {
      renderFrame(now, true);
      return;
    }

    var root = document.documentElement;
    if (root && root.classList.contains('is-canvas-moving')) {
      // Canvas drag/zoom guardrail: cap crystal facet repaint to ~18fps to keep 60fps pan budget
      if (state.lastFrameTime && (now - state.lastFrameTime) < 55) {
        state.rafId = requestAnimationFrame(tick);
        return;
      }
    }

    var dt = Math.min(50, Math.max(8, now - (state.lastFrameTime || now)));
    state.lastFrameTime = now;
    var ease = 1 - Math.exp(-dt * 0.016);

    // 1. 视口平滑阻尼 + 阈值吸附
    var viewMoving = false;
    var dx = state.targetView.x - state.view.x;
    var dy = state.targetView.y - state.view.y;
    var dk = state.targetView.k - state.view.k;

    if (Math.abs(dx) > EPS || Math.abs(dy) > EPS || Math.abs(dk) > 0.001) {
      state.view.x += dx * ease;
      state.view.y += dy * ease;
      state.view.k += dk * ease;
      viewMoving = true;
    } else {
      state.view.x = state.targetView.x;
      state.view.y = state.targetView.y;
      state.view.k = state.targetView.k;
    }

    // 2. 鼠标轻度视差平滑阻尼 + 600ms 静止判定
    var mouseIdle = now - state.mouse.lastMove > IDLE_MOUSE_MS;
    var mouseMoving = false;
    var mdx = state.mouse.tx - state.mouse.nx;
    var mdy = state.mouse.ty - state.mouse.ny;

    if (Math.abs(mdx) > 0.002 || Math.abs(mdy) > 0.002) {
      state.mouse.nx += mdx * ease;
      state.mouse.ny += mdy * ease;
      mouseMoving = true;
    } else {
      state.mouse.nx = state.mouse.tx;
      state.mouse.ny = state.mouse.ty;
    }

    // 3. 生图态周期性星轨微脉冲
    if (state.busy && now - state.lastAmbientSpawn > 920) {
      state.lastAmbientSpawn = now;
      var links = state.constellations.links;
      var stars = state.constellations.stars;
      var pick = links[Math.floor((now * 0.017) % links.length)];
      if (pick) {
        var sa = stars[pick[0]];
        var sb = stars[pick[1]];
        spawnPulse(sa.u * state.width, sa.v * state.height, sb.u * state.width, sb.v * state.height, true);
      }
    }

    // 4. 绘制当前帧
    renderFrame(now, false);

    // 5. 静止零功耗休眠判定：全部静止且鼠标静止 > 600ms，则彻底停止 rAF！
    var needsNextFrame =
      state.busy ||
      state.pulses.length > 0 ||
      viewMoving ||
      mouseMoving ||
      !mouseIdle;

    if (needsNextFrame) {
      state.rafId = requestAnimationFrame(tick);
    }
  }

  /* ------------------------------------------------------------------------
     9. 事件监听与生命周期管理
     ------------------------------------------------------------------------ */
  function onPointerMove(e) {
    if (!state.mounted || !state.active || isReducedMotion() || state.width <= 0 || state.height <= 0) return;
    var rect = state.stageEl.getBoundingClientRect();
    var nx = ((e.clientX - rect.left) / state.width) * 2 - 1;
    var ny = ((e.clientY - rect.top) / state.height) * 2 - 1;
    state.mouse.tx = Math.max(-1, Math.min(1, nx));
    state.mouse.ty = Math.max(-1, Math.min(1, ny));
    state.mouse.lastMove = performance.now();
    wake();
  }

  function onResize() {
    if (!state.mounted) return;
    resizeCanvas();
    wake(true);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      stopLoop();
    } else if (state.mounted && state.active) {
      wake(true);
    }
  }

  function onMotionChange() {
    if (!state.mounted || !state.active) return;
    if (isReducedMotion()) {
      stopLoop();
      renderFrame(performance.now(), true);
    } else {
      wake(true);
    }
  }

  /* ------------------------------------------------------------------------
     10. 对外暴露公共 API：window.SNC_CRYSTAL_BG
     ------------------------------------------------------------------------ */
  var api = {
    mount: function (stageEl) {
      if (!stageEl || !(stageEl instanceof Element)) return;
      if (state.mounted) {
        if (state.stageEl === stageEl) {
          resizeCanvas();
          wake(true);
          return;
        }
        api.unmount();
      }

      var canvas = document.createElement('canvas');
      canvas.className = 'snc-crystal-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.position = 'absolute';
      canvas.style.inset = '0';
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.pointerEvents = 'none';
      canvas.style.zIndex = '0';

      // 插入至 stageEl 最底层
      if (stageEl.firstChild) {
        stageEl.insertBefore(canvas, stageEl.firstChild);
      } else {
        stageEl.appendChild(canvas);
      }

      state.stageEl = stageEl;
      state.canvas = canvas;
      state.ctx = canvas.getContext('2d', { alpha: true });
      state.mounted = true;

      resizeCanvas();

      // 绑定观察者与被动事件
      if (!state.listenersBound) {
        window.addEventListener('resize', onResize, { passive: true });
        window.addEventListener('pointermove', onPointerMove, { passive: true });
        document.addEventListener('visibilitychange', onVisibilityChange);

        if (typeof ResizeObserver !== 'undefined') {
          state.resizeObserver = new ResizeObserver(onResize);
          state.resizeObserver.observe(stageEl);
        }

        if (typeof MutationObserver !== 'undefined') {
          state.motionObserver = new MutationObserver(onMotionChange);
          state.motionObserver.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['data-motion']
          });
        }

        if (window.matchMedia) {
          state.reducedMedia = window.matchMedia('(prefers-reduced-motion: reduce)');
          if (state.reducedMedia.addEventListener) {
            state.reducedMedia.addEventListener('change', onMotionChange);
          } else if (state.reducedMedia.addListener) {
            state.reducedMedia.addListener(onMotionChange);
          }
        }
        state.listenersBound = true;
      }

      // 初始绘制 1 帧后若无交互则立即进入零功耗休眠
      if (state.active) {
        renderFrame(performance.now(), isReducedMotion());
        if (state.busy && !isReducedMotion()) wake();
      }
    },

    unmount: function () {
      stopLoop();
      if (state.listenersBound) {
        window.removeEventListener('resize', onResize);
        window.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        if (state.resizeObserver) {
          state.resizeObserver.disconnect();
          state.resizeObserver = null;
        }
        if (state.motionObserver) {
          state.motionObserver.disconnect();
          state.motionObserver = null;
        }
        if (state.reducedMedia) {
          if (state.reducedMedia.removeEventListener) {
            state.reducedMedia.removeEventListener('change', onMotionChange);
          } else if (state.reducedMedia.removeListener) {
            state.reducedMedia.removeListener(onMotionChange);
          }
          state.reducedMedia = null;
        }
        state.listenersBound = false;
      }

      if (state.canvas && state.canvas.parentNode) {
        state.canvas.parentNode.removeChild(state.canvas);
      }

      state.stageEl = null;
      state.canvas = null;
      state.ctx = null;
      state.pulses.length = 0;
      state.mounted = false;
      state.width = 0;
      state.height = 0;
    },

    setActive: function (on) {
      var next = !!on;
      state.active = next;
      if (!state.mounted || !state.canvas) return;
      state.canvas.style.display = next ? '' : 'none';
      if (next) {
        resizeCanvas();
        renderFrame(performance.now(), isReducedMotion());
        if (state.busy && !isReducedMotion()) wake();
      } else {
        stopLoop();
      }
    },

    setView: function (x, y, k) {
      var nx = Number.isFinite(x) ? x : state.targetView.x;
      var ny = Number.isFinite(y) ? y : state.targetView.y;
      var nk = Number.isFinite(k) && k > 0 ? k : state.targetView.k;

      if (
        Math.abs(nx - state.targetView.x) < 0.01 &&
        Math.abs(ny - state.targetView.y) < 0.01 &&
        Math.abs(nk - state.targetView.k) < 0.0005
      ) {
        return;
      }

      state.targetView.x = nx;
      state.targetView.y = ny;
      state.targetView.k = nk;

      if (isReducedMotion()) {
        state.view.x = nx;
        state.view.y = ny;
        state.view.k = nk;
      }
      wake(true);
    },

    setTheme: function (realm, palette) {
      if (realm !== undefined && realm !== null) state.realm = realm;
      if (palette !== undefined && palette !== null) state.palette = palette;
      state.resolvedTheme = resolvePalette(state.realm, state.palette);
      if (state.mounted && state.active) {
        renderFrame(performance.now(), isReducedMotion());
        if (state.busy && !isReducedMotion()) wake();
      }
    },

    setBusy: function (isGenerating) {
      var next = !!isGenerating;
      if (state.busy === next) return;
      state.busy = next;
      if (next) {
        state.lastAmbientSpawn = 0;
        wake();
      } else if (state.mounted && state.active && !isReducedMotion()) {
        // 结束生图时允许残留脉冲平滑播完后自动归零休眠
        wake(true);
      }
    },

    pulseWire: function (x1, y1, x2, y2) {
      if (!state.mounted || !state.active || isReducedMotion()) return;
      if (!Number.isFinite(x1) || !Number.isFinite(y1) || !Number.isFinite(x2) || !Number.isFinite(y2)) return;
      spawnPulse(x1, y1, x2, y2, false);
      wake();
    }
  };

  global.SNC_CRYSTAL_BG = api;
})(window);