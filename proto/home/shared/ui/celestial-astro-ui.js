/* ==========================================================================
 * 《无限画布》实时月相 + 《旧时月》三环怀表星盘 + 偏心 31 日星盘控制器
 * File   : celestial-astro-ui.js
 * Policy : 100% Offline Instant Math · Network Calibration/Locate ONLY on Manual Click
 * Depends: window.SNC_ASTRO (celestial-astro.js), lazy-loaded lunar.min.js
 * Global : window.SNC_ASTRO_UI
 * ========================================================================== */
(function (global) {
  'use strict';

  var LS_LOC = 'snc.astro.loc.v1';
  var LS_CALMODE = 'snc.astro.calmode.v1';
  var WEEKDAYS_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];
  var WEEKDAYS_JA = ['日', '月', '火', '水', '木', '金', '土'];
  var WEEKDAYS_KO = ['일', '월', '화', '수', '목', '금', '토'];
  var ROMAN_CLOCK = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];

  var state = {
    open: false,
    tab: 'calendar',         // 'calendar' (31-day eccentric dial / 7x6 grid) | 'wheel' (3-ring pocket watch)
    calMode: 'dial',         // M1 default: 'dial' (偏心 31 日星盘) | 'grid' (经典 7×6)
    bezelStep: 'day',        // 'day' (1日步进) | 'month' (1月步进)
    filmOpen: false,         // 底部弧形天象快选带
    oraclePreviewId: '',     // 当日占卜签录展开预览 ID
    viewYear: 2026,
    viewMonth: 0,
    selectedDate: new Date(),
    selectedBody: 'moon',
    copyOk: false,
    locOpen: false,
    locQuery: '',
    locBusy: false,
    syncBusy: false,
    loc: null,               // { zh, en, lat, lon, tz }
    calibCache: {},          // key: 'lat,lon,YYYY-MM-DD'
    stampSeq: 1,
    morphDir: '',            // '' | 'to-dial' | 'to-watch'
    lunarLoading: false
  };

  var _watchTimer = null;
  var _morphTimer = null;
  var _wheelThrottle = 0;

  /* ── 语种与文案助手 ───────────────────────────────────────────────────── */
  function getLangCode() {
    var lang = '';
    try {
      lang = document.documentElement.getAttribute('data-lang')
          || localStorage.getItem('snc.lang')
          || localStorage.getItem('snc.lang.v1')
          || navigator.language || 'zh-CN';
    } catch (_) { lang = 'zh-CN'; }
    return String(lang || 'zh-CN');
  }

  function isZhLang() { return /^zh/i.test(getLangCode()); }
  function isJaLang() { return /^ja/i.test(getLangCode()); }
  function isKoLang() { return /^ko/i.test(getLangCode()); }

  function TT(key, fallback) {
    if (typeof global.SNC_T === 'function') {
      var v = global.SNC_T(key, fallback);
      if (v) return v;
    }
    return fallback;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function fmtMD(d) { return pad2(d.getMonth() + 1) + '/' + pad2(d.getDate()); }

  function phaseLabel(m) { return TT('astro.phase.' + m.phaseKey, isZhLang() ? m.nameZh : m.nameEn); }
  function signLabel(s)  { return TT('astro.sign.' + s.key, isZhLang() ? s.zh : s.en); }
  function planetLabel(b){ return TT('astro.planet.' + b.key, isZhLang() ? b.zh : b.en); }

  function rokuyoLabel(rk) {
    if (!rk) return '';
    if (isJaLang()) return rk.ja;
    if (isKoLang()) return rk.ko;
    if (isZhLang()) return rk.zh;
    return rk.en;
  }

  function rokuyoHint(rk) {
    if (!rk) return '';
    if (isJaLang()) return rk.hintJa;
    if (isZhLang()) return rk.hintZh;
    return rk.hintEn;
  }

  function locName(loc) {
    if (!loc) return isZhLang() ? '北京' : 'Beijing';
    return isZhLang() ? (loc.zh || loc.en || '自定义') : (loc.en || loc.zh || 'Custom');
  }

  function prefersReducedMotion() {
    try {
      if (document.documentElement.getAttribute('data-optics') === 'off') return true;
      return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (_) { return false; }
  }

  /* ── 懒加载 lunar.min.js（0 冷启动耗时，仅首次打开星盘时加载；ja-JP 同步按需挂载日本历法） ── */
  function ensureJpAlmanacLoaded() {
    if (!isJaLang() || global.SNC_JP_ALMANAC || state.jpAlmanacLoading) return;
    state.jpAlmanacLoading = true;
    var sc = document.createElement('script');
    var isHttp = /^https?:/i.test(global.location.protocol);
    sc.src = isHttp ? '/home/shared/oracle-jp-almanac.js?v=20261227e' : 'home/shared/oracle-jp-almanac.js';
    sc.async = true;
    sc.onload = function () {
      state.jpAlmanacLoading = false;
      if (state.open) renderModal();
    };
    sc.onerror = function () { state.jpAlmanacLoading = false; };
    document.head.appendChild(sc);
  }

  function ensureLunarLoaded() {
    ensureJpAlmanacLoaded();
    if (global.Solar && typeof global.Solar.fromYmd === 'function') return;
    try {
      if (global.parent && global.parent !== global && global.parent.Solar) return;
    } catch (_) {}
    if (state.lunarLoading) return;
    state.lunarLoading = true;
    var sc = document.createElement('script');
    var isHttp = /^https?:/i.test(global.location.protocol);
    sc.src = isHttp ? '/home/assets/vendor/lunar.min.js?v=1.7.9' : 'home/assets/vendor/lunar.min.js';
    sc.async = true;
    sc.onload = function () {
      state.lunarLoading = false;
      if (state.open) renderModal();
    };
    sc.onerror = function () { state.lunarLoading = false; };
    document.head.appendChild(sc);
  }

  /* ── 持久化设置读写 ───────────────────────────────────────────────────── */
  function loadPrefs() {
    var astro = global.SNC_ASTRO;
    try {
      var cm = localStorage.getItem(LS_CALMODE);
      if (cm === 'dial' || cm === 'grid') state.calMode = cm;
    } catch (_) {}
    try {
      var raw = localStorage.getItem(LS_LOC);
      if (raw) {
        var o = JSON.parse(raw);
        if (o && isFinite(o.lat) && isFinite(o.lon)) {
          state.loc = o;
          return;
        }
      }
    } catch (_) {}
    var def = astro ? astro.guessCityFromTimezone() : { zh: '北京', en: 'Beijing', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' };
    state.loc = { zh: def.zh, en: def.en, lat: def.lat, lon: def.lon, tz: def.tz || 'auto' };
  }

  function saveLocation(loc) {
    state.loc = {
      zh: loc.zh || loc.en || '自定义',
      en: loc.en || loc.zh || 'Custom',
      lat: Math.round(Number(loc.lat) * 10000) / 10000,
      lon: Math.round(Number(loc.lon) * 10000) / 10000,
      tz: loc.tz || 'auto'
    };
    try { localStorage.setItem(LS_LOC, JSON.stringify(state.loc)); } catch (_) {}
  }

  function toastNotify(msg) {
    if (typeof global.SNC_ASTRO_TOAST === 'function') global.SNC_ASTRO_TOAST(msg);
  }

  function hmToMin(hm) {
    if (!hm || hm.indexOf(':') < 0) return null;
    var p = hm.split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
    return (isFinite(h) && isFinite(m)) ? (h * 60 + m) : null;
  }

  function utcIsoToLocalHM(iso) {
    if (!iso) return '';
    try {
      var dt = new Date(iso);
      if (isNaN(dt.getTime())) return '';
      return pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
    } catch (_) { return ''; }
  }

  function selectDate(dt, opts) {
    opts = opts || {};
    var now = new Date();
    var isSameToday = dt.getFullYear() === now.getFullYear() &&
                      dt.getMonth() === now.getMonth() &&
                      dt.getDate() === now.getDate();
    var d = isSameToday ? now : new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 12, 0, 0);
    var changed = fmtDate(d) !== fmtDate(state.selectedDate);
    state.selectedDate = d;
    state.viewYear = d.getFullYear();
    state.viewMonth = d.getMonth();
    if (changed) {
      state.stampSeq += 1;
      state.oraclePreviewId = '';
    }
    if (!opts.silent) renderModal();
  }

  function stepSelectedDate(deltaDays) {
    var cur = state.selectedDate;
    var next = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + deltaDays, 12, 0, 0);
    selectDate(next);
  }

  function stepSelectedMonth(deltaMonths) {
    var cur = state.selectedDate;
    var y = cur.getFullYear();
    var m = cur.getMonth() + deltaMonths;
    var maxDay = new Date(y, m + 1, 0).getDate();
    var d = Math.min(cur.getDate(), maxDay);
    selectDate(new Date(y, m, d, 12, 0, 0));
  }

  /* ── 源点圆形日蚀换肤（View Transitions + clip-path 降级兜底） ──────────── */
  function triggerEclipseRealm(ev) {
    var cur = document.documentElement.getAttribute('data-realm') === 'surface' ? 'surface' : 'inner';
    var next = cur === 'inner' ? 'surface' : 'inner';
    var x = global.innerWidth * 0.5;
    var y = global.innerHeight * 0.5;
    if (ev && typeof ev.clientX === 'number' && (ev.clientX > 0 || ev.clientY > 0)) {
      x = ev.clientX;
      y = ev.clientY;
    } else if (ev && ev.target && ev.target.getBoundingClientRect) {
      var r = ev.target.getBoundingClientRect();
      x = r.left + r.width * 0.5;
      y = r.top + r.height * 0.5;
    }
    if (typeof global.SNC_TRIGGER_ECLIPSE_REALM === 'function') {
      global.SNC_TRIGGER_ECLIPSE_REALM(next, x, y);
      setTimeout(function () { if (state.open) renderModal(); }, 60);
      return;
    }
    var apply = function () {
      if (typeof global.SNC_SET_REALM === 'function') global.SNC_SET_REALM(next, false);
      else document.documentElement.setAttribute('data-realm', next);
      if (state.open) renderModal();
    };
    if (prefersReducedMotion() || typeof document.startViewTransition !== 'function') {
      apply();
      return;
    }
    try {
      var maxR = Math.hypot(Math.max(x, global.innerWidth - x), Math.max(y, global.innerHeight - y));
      document.documentElement.classList.add('snc-eclipse-vt');
      var vt = document.startViewTransition(apply);
      vt.ready.then(function () {
        document.documentElement.animate(
          { clipPath: ['circle(0px at ' + x + 'px ' + y + 'px)', 'circle(' + maxR.toFixed(0) + 'px at ' + x + 'px ' + y + 'px)'] },
          { duration: 520, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(function () {});
      vt.finished.finally(function () {
        document.documentElement.classList.remove('snc-eclipse-vt');
      });
    } catch (_) {
      document.documentElement.classList.remove('snc-eclipse-vt');
      apply();
    }
  }

  /* ── 刷新顶栏常驻实时月相徽标 ──────────────────────────────────────────── */
  function updateTopButton() {
    var astro = global.SNC_ASTRO;
    var btn = document.getElementById('sncMoonBtn');
    if (!astro || !btn) return;
    var now = new Date();
    var m = astro.getMoonPhase(now);
    var ico = btn.querySelector('.snc-moon-ico');
    var lbl = btn.querySelector('.snc-moon-lbl');
    if (ico) ico.innerHTML = astro.renderMoonSVG(m.phase, { size: 18, glow: true });
    if (lbl) lbl.textContent = fmtMD(now);
    var tip = phaseLabel(m) + ' · ' + m.illuminationPct + '% · ' +
      TT('astro.ageShort', isZhLang() ? '月龄' : 'Age') + ' ' + m.ageDays +
      (isZhLang() ? '日' : 'd');
    btn.title = tip;
    btn.setAttribute('aria-label', TT('astro.title', isZhLang() ? '月相与今日天象' : 'Moon & Sky') + ' — ' + tip);
  }

  /* ── 轻量级内联月相路径（供 31 日环形星盘与 8 相怀表槽高速渲染） ──────── */
  function miniMoonLitPath(phase, cx, cy, r) {
    var p = ((Number(phase) || 0) % 1 + 1) % 1;
    var rx = Math.abs(Math.cos(p * 2 * Math.PI)) * r;
    if (p <= 0.018 || p >= 0.982) return '';
    if (p >= 0.482 && p <= 0.518) {
      return 'M ' + cx.toFixed(1) + ' ' + (cy - r).toFixed(1) +
             ' A ' + r + ' ' + r + ' 0 1 1 ' + cx.toFixed(1) + ' ' + (cy + r).toFixed(1) +
             ' A ' + r + ' ' + r + ' 0 1 1 ' + cx.toFixed(1) + ' ' + (cy - r).toFixed(1) + ' Z';
    }
    if (p < 0.5) {
      var sw = p < 0.25 ? 0 : 1;
      return 'M ' + cx.toFixed(1) + ' ' + (cy - r).toFixed(1) +
             ' A ' + r + ' ' + r + ' 0 0 1 ' + cx.toFixed(1) + ' ' + (cy + r).toFixed(1) +
             ' A ' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + sw + ' ' + cx.toFixed(1) + ' ' + (cy - r).toFixed(1) + ' Z';
    }
    var sw2 = p < 0.75 ? 0 : 1;
    return 'M ' + cx.toFixed(1) + ' ' + (cy - r).toFixed(1) +
           ' A ' + r + ' ' + r + ' 0 0 0 ' + cx.toFixed(1) + ' ' + (cy + r).toFixed(1) +
           ' A ' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + sw2 + ' ' + cx.toFixed(1) + ' ' + (cy - r).toFixed(1) + ' Z';
  }

  /* ── 四角铜版古星图暗纹（紧贴四角深处，与外圈刻度保留 ≥18px 安全呼吸距） ─ */
  function renderCornerConstellationsSVG(W, H) {
    var lines = [
      // Top-Left: Ursa Major (compact tucked)
      [[12, 18], [26, 15], [37, 22], [47, 29], [60, 27], [58, 39], [45, 37], [47, 29]],
      // Top-Right: Cygnus
      [[W - 46, 14], [W - 35, 30], [W - 22, 46], [W - 35, 30], [W - 52, 36], [W - 18, 23]],
      // Bottom-Left: Taurus Hyades
      [[12, H - 38], [27, H - 29], [42, H - 22], [29, H - 17], [15, H - 14]],
      // Bottom-Right: Scorpius
      [[W - 16, H - 44], [W - 28, H - 37], [W - 36, H - 27], [W - 34, H - 17], [W - 24, H - 12], [W - 14, H - 17]]
    ];
    var out = ['<g class="snc-constellations" aria-hidden="true" opacity="0.62">'];
    lines.forEach(function (poly) {
      var pts = poly.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
      out.push('<polyline points="' + pts + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.6" stroke-dasharray="1.8 2.2"/>');
      poly.forEach(function (p, idx) {
        out.push('<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="' + (idx % 3 === 0 ? '1.3' : '0.85') + '" fill="var(--astro-gold)"/>');
      });
    });
    out.push('</g>');
    return out.join('');
  }

  /* ── 视图 1（M1 默认）：偏心 31 日月相星盘 + 跨层指针钉卡 ──────────────── */
  function renderEccentricDialSVG(markers, snap, almanac) {
    var W = 500, H = 452;
    var cx = 200, cy = 226;
    var rOuter = 206, rBadge = 194, rDay = 172, rMoon = 138, rInner = 100, rCore = 84;
    var n = markers.daysInMonth;
    var stepDeg = 360 / n;
    var selDay = (state.selectedDate.getFullYear() === markers.year && state.selectedDate.getMonth() === markers.month)
      ? state.selectedDate.getDate() : 1;
    // 将选中日精准对准 3 点钟方向（0°），让镂空指针穿过金环轻压右侧手札卡
    var wheelRot = -((selDay - 1) * stepDeg);
    var zh = isZhLang();
    var morphCls = state.morphDir ? (' is-morph-' + state.morphDir) : '';

    var p = [];
    p.push('<svg class="snc-dial31-svg snc-dial-interactive' + morphCls + '" data-dial-kind="dial31" data-cx="' + cx + '" data-cy="' + cy + '" data-step-deg="' + stepDeg.toFixed(4) + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="31-Day Lunar Astrolabe">');
    p.push('<defs>' +
      '<radialGradient id="sncDialHalo" cx="40%" cy="50%" r="54%">' +
        '<stop offset="0%" stop-color="var(--astro-gold-wash)"/>' +
        '<stop offset="70%" stop-color="transparent"/>' +
      '</radialGradient>' +
      '<radialGradient id="sncCoreFill" cx="46%" cy="38%" r="64%">' +
        '<stop offset="0%" stop-color="color-mix(in srgb, var(--panel) 94%, var(--astro-gold-wash))"/>' +
        '<stop offset="100%" stop-color="color-mix(in srgb, var(--panel) 84%, transparent)"/>' +
      '</radialGradient>' +
    '</defs>');

    // 四角细微古星图暗纹
    p.push(renderCornerConstellationsSVG(W, H));

    // 两道偏心微星椭圆轨（常驻缓转，机械转场时 3D 散射）
    p.push('<g class="snc-ecc-orbits">');
    p.push('<ellipse class="snc-orbit-a" cx="' + (cx + 4) + '" cy="' + (cy - 2) + '" rx="212" ry="194" transform="rotate(-14 ' + cx + ' ' + cy + ')" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.65" stroke-dasharray="2 5" opacity="0.58"/>');
    p.push('<ellipse class="snc-orbit-b" cx="' + (cx - 5) + '" cy="' + (cy + 3) + '" rx="198" ry="210" transform="rotate(22 ' + cx + ' ' + cy + ')" fill="none" stroke="var(--line2)" stroke-width="0.55" stroke-dasharray="1.5 4" opacity="0.48"/>');
    p.push('</g>');

    // 静盘背景同心环
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rOuter + '" fill="url(#sncDialHalo)" stroke="var(--astro-gold-line)" stroke-width="1"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (rOuter - 5) + '" fill="none" stroke="var(--line)" stroke-width="0.6" stroke-dasharray="1.5 3.5"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (rMoon + 17) + '" fill="none" stroke="var(--line)" stroke-width="0.7"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (rMoon - 17) + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.75" opacity="0.55"/>');

    // 可旋转 31 日星盘主体（SVG 原生圆心旋转，严禁与 CSS transform-box 混用）
    p.push('<g class="snc-dial-rot snc-dial31-rot" data-base-rot="' + wheelRot.toFixed(3) + '" transform="rotate(' + wheelRot.toFixed(3) + ' ' + cx + ' ' + cy + ')">');

    for (var i = 0; i < n; i++) {
      var d = markers.days[i];
      var deg = i * stepDeg; // day 1 at 0 deg (3 o'clock)
      var rad = deg * Math.PI / 180;
      var cosA = Math.cos(rad), sinA = Math.sin(rad);
      var isSel = d.day === selDay;
      var hasGoldAnchor = d.isFull || d.isNew || Boolean(d.solarTerm) || d.isDaian || d.hasOracle;

      // 放射细刻度线（限制在 rOuter-6 到 rOuter，绝不触碰徽标与数字）
      var tickIn = hasGoldAnchor ? (rOuter - 6.5) : (rOuter - 4.5);
      p.push('<line x1="' + (cx + cosA * tickIn).toFixed(1) + '" y1="' + (cy + sinA * tickIn).toFixed(1) +
        '" x2="' + (cx + cosA * rOuter).toFixed(1) + '" y2="' + (cy + sinA * rOuter).toFixed(1) +
        '" stroke="' + (hasGoldAnchor ? 'var(--astro-gold)' : 'var(--line2)') + '" stroke-width="' + (hasGoldAnchor ? '1.3' : '0.7') + '" opacity="' + (hasGoldAnchor ? '0.92' : '0.52') + '"/>');

      var tx = cx + cosA * rDay;
      var ty = cy + sinA * rDay;
      var mx = cx + cosA * rMoon;
      var my = cy + sinA * rMoon;

      p.push('<g class="snc-dial-slot' + (isSel ? ' is-sel' : '') + (d.isToday ? ' is-today' : '') + (hasGoldAnchor ? ' is-anchor' : '') + '" data-astro-date="' + d.dateStr + '">');
      p.push('<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="15" fill="transparent"/>');
      p.push('<circle cx="' + tx.toFixed(1) + '" cy="' + ty.toFixed(1) + '" r="13" fill="transparent"/>');

      // 永久古铜金锚点徽记（置于外轨 rBadge=194，距 rDay=172 整整 22px 零碰撞；选中日微偏 -4.5° 避让水平金针）
      var badgeRad = isSel ? ((deg - 4.8) * Math.PI / 180) : rad;
      var bx = cx + Math.cos(badgeRad) * rBadge;
      var by = cy + Math.sin(badgeRad) * rBadge;
      if (d.hasOracle) {
        p.push('<text x="' + bx.toFixed(1) + '" y="' + (by + 3).toFixed(1) + '" text-anchor="middle" font-size="8.6" fill="var(--astro-gold-hi)" transform="rotate(' + (-wheelRot).toFixed(2) + ' ' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')">✦</text>');
      } else if (d.isFull || d.isNew || d.solarTerm || d.isDaian) {
        if (d.isFull) {
          p.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="2.8" fill="var(--astro-moon-lit)" stroke="var(--astro-gold-hi)" stroke-width="1.2"/>');
        } else if (d.isNew) {
          p.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="2.8" fill="var(--astro-moon-dark)" stroke="var(--astro-gold)" stroke-width="1.15"/>');
        } else if (d.solarTerm) {
          p.push('<rect x="' + (bx - 2.1).toFixed(1) + '" y="' + (by - 2.1).toFixed(1) + '" width="4.2" height="4.2" fill="var(--astro-gold)" transform="rotate(45 ' + bx.toFixed(1) + ' ' + by.toFixed(1) + ')"/>');
        } else if (d.isDaian) {
          p.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="2.1" fill="var(--astro-vermilion)"/>');
        }
      }

      // 等宽日期数字（反向旋转保持绝对水平）
      var numCls = 'snc-dial-num' + (isSel ? ' is-sel' : '') + (hasGoldAnchor ? ' is-gold' : '');
      p.push('<text class="' + numCls + '" x="' + tx.toFixed(1) + '" y="' + (ty + 3.5).toFixed(1) +
        '" text-anchor="middle" transform="rotate(' + (-wheelRot).toFixed(2) + ' ' + tx.toFixed(1) + ' ' + ty.toFixed(1) + ')">' +
        pad2(d.day) + '</text>');

      // 迷你月相珠（反向旋转保持月相朝向真实不倒置）
      var mr = isSel ? 9.4 : (d.isFull || d.isNew ? 7.6 : 6.2);
      var litD = miniMoonLitPath(d.moon.phase, mx, my, mr - 0.6);
      p.push('<g transform="rotate(' + (-wheelRot).toFixed(2) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1) + ')">');
      if (isSel) {
        p.push('<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="' + (mr + 4) + '" fill="var(--astro-gold-wash)" stroke="var(--astro-gold)" stroke-width="0.9"/>');
      } else if (d.isFull) {
        p.push('<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="' + (mr + 2.3) + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.8"/>');
      }
      p.push('<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="' + mr + '" fill="var(--astro-moon-dark)" stroke="' + (isSel || hasGoldAnchor ? 'var(--astro-gold)' : 'var(--astro-moon-rim)') + '" stroke-width="' + (isSel ? '1.25' : '0.8') + '"/>');
      if (litD) {
        p.push('<path d="' + litD + '" fill="var(--astro-moon-lit)"/>');
      }
      p.push('</g>');
      p.push('</g>');
    }
    p.push('</g>'); // end .snc-dial31-rot

    // 中央铭文圆心（可点击切入三环怀表星盘）
    p.push('<g class="snc-dial-core" data-astro-morph="wheel" role="button" tabindex="0" aria-label="' + escHtml(TT('astro.openWatch', zh ? '怀表星盘' : 'Watch Dial')) + '">');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rInner + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.9" stroke-dasharray="1.5 3"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rCore + '" fill="url(#sncCoreFill)" stroke="var(--astro-gold)" stroke-width="1.15"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (rCore - 6) + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.6"/>');
    p.push('<text class="snc-core-eyebrow" x="' + cx + '" y="' + (cy - 42) + '" text-anchor="middle">' + markers.year + ' · ' + markers.romanMonth + '</text>');
    p.push('<text class="snc-core-month" x="' + cx + '" y="' + (cy - 4) + '" text-anchor="middle">' + escHtml(markers.engMonth) + '</text>');
    var subCenter = zh
      ? ((almanac && almanac.hasLunar ? almanac.lunarLabel : snap.solarTerm.zh) + ' · ' + snap.solarTerm.zh)
      : (snap.solarTerm.en);
    p.push('<text class="snc-core-sub" x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle">' + escHtml(subCenter) + '</text>');
    p.push('<rect x="' + (cx - 42) + '" y="' + (cy + 31) + '" width="84" height="20" rx="10" fill="var(--astro-gold-wash)" stroke="var(--astro-gold-line)" stroke-width="0.8"/>');
    p.push('<text class="snc-core-pill" x="' + cx + '" y="' + (cy + 44.5) + '" text-anchor="middle">◎ ' + escHtml(TT('astro.openWatch', zh ? '怀表星盘' : 'Watch Dial')) + '</text>');
    p.push('</g>');

    // 跨层古铜镂空指针“钉卡”构图（避让数字与星标，菱形锚头带暗衬净底干净落定卡片边框）
    var rxRet = cx + rMoon;   // 338
    var numX = cx + rDay;     // 372
    var rimX = cx + rOuter;   // 406
    p.push('<g class="snc-pin-pointer" pointer-events="none">');
    p.push('<circle cx="' + (cx + rCore) + '" cy="' + cy + '" r="3" fill="var(--astro-gold)"/>');
    p.push('<line x1="' + (cx + rCore + 3) + '" y1="' + cy + '" x2="' + (rxRet - 15) + '" y2="' + cy + '" stroke="var(--astro-gold)" stroke-width="1.35"/>');
    p.push('<circle cx="' + rxRet + '" cy="' + cy + '" r="15" fill="none" stroke="var(--astro-gold-hi)" stroke-width="1.4"/>');
    p.push('<circle cx="' + rxRet + '" cy="' + cy + '" r="18" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.65" stroke-dasharray="2 2"/>');
    p.push('<line x1="' + (rxRet + 15) + '" y1="' + cy + '" x2="' + (numX - 13.5) + '" y2="' + cy + '" stroke="var(--astro-gold)" stroke-width="1.2"/>');
    // 越过数字与外环刻度后直抵卡片外沿，绝不贯穿任何徽记
    p.push('<line x1="' + (numX + 13.5) + '" y1="' + cy + '" x2="' + (rimX - 4) + '" y2="' + cy + '" stroke="var(--astro-gold)" stroke-width="1.1" opacity="0.65"/>');
    p.push('<line x1="' + (rimX + 2) + '" y1="' + cy + '" x2="' + (W - 14) + '" y2="' + cy + '" stroke="var(--astro-gold-hi)" stroke-width="1.45"/>');
    // 菱形卡钉加背景护底，消除与卡片外框竖线的交叉穿刺感
    p.push('<polygon points="' + (W - 18) + ',' + cy + ' ' + (W - 10) + ',' + (cy - 6) + ' ' + (W - 2) + ',' + cy + ' ' + (W - 10) + ',' + (cy + 6) + '" fill="var(--panel)"/>');
    p.push('<polygon points="' + (W - 16) + ',' + cy + ' ' + (W - 10) + ',' + (cy - 4.4) + ' ' + (W - 4) + ',' + cy + ' ' + (W - 10) + ',' + (cy + 4.4) + '" fill="var(--astro-gold-hi)"/>');
    p.push('<circle cx="' + (W - 10) + '" cy="' + cy + '" r="1.4" fill="var(--panel)"/>');
    p.push('</g>');

    p.push('</svg>');
    return p.join('');
  }

  /* ── 视图 2：三环一体「天象怀表星盘」（实时走针 + 8相月轮 + 阻尼表圈） ──── */
  function renderPocketWatchSVG(snap, markers) {
    var W = 460, H = 456;
    var cx = 230, cy = 232;
    var rBezel = 204, rMoonRing = 180, rZodOut = 152, rZodIn = 128, rPlanet = 104, rCore = 68;
    var zh = isZhLang();
    var morphCls = state.morphDir ? (' is-morph-' + state.morphDir) : '';
    var astro = global.SNC_ASTRO;

    // 计算表圈旋钮角：月模式时按当前月对齐 12 点位，日模式时按当前月相/日期平滑旋转
    var bezelRot = state.bezelStep === 'month'
      ? -(state.viewMonth * 30)
      : -((snap.moon.phase) * 360);
    var stepDeg = state.bezelStep === 'month' ? 30 : 12;

    var p = [];
    p.push('<svg class="snc-watch-svg snc-dial-interactive' + morphCls + '" data-dial-kind="watch" data-cx="' + cx + '" data-cy="' + cy + '" data-step-deg="' + stepDeg + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Celestial Pocket Watch Astrolabe">');
    p.push('<defs>' +
      '<radialGradient id="sncWatchHalo" cx="50%" cy="48%" r="54%">' +
        '<stop offset="0%" stop-color="var(--astro-gold-wash)"/>' +
        '<stop offset="100%" stop-color="transparent"/>' +
      '</radialGradient>' +
      '<radialGradient id="sncWatchCoreBg" cx="44%" cy="34%" r="68%">' +
        '<stop offset="0%" stop-color="color-mix(in srgb, var(--panel) 96%, var(--astro-gold-wash))"/>' +
        '<stop offset="100%" stop-color="color-mix(in srgb, var(--panel) 84%, transparent)"/>' +
      '</radialGradient>' +
    '</defs>');

    // 四角细微古董星图
    p.push(renderCornerConstellationsSVG(W, H));

    // 两道偏心微星椭圆轨道（常驻缓转）
    p.push('<g class="snc-ecc-orbits">');
    p.push('<ellipse class="snc-orbit-a" cx="' + cx + '" cy="' + cy + '" rx="216" ry="198" transform="rotate(-18 ' + cx + ' ' + cy + ')" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.65" stroke-dasharray="2 5" opacity="0.62"/>');
    p.push('<ellipse class="snc-orbit-b" cx="' + cx + '" cy="' + cy + '" rx="196" ry="214" transform="rotate(26 ' + cx + ' ' + cy + ')" fill="none" stroke="var(--line2)" stroke-width="0.55" stroke-dasharray="1.5 4.5" opacity="0.48"/>');
    p.push('</g>');

    // 12 点位固定古铜金顶标 ▼
    p.push('<g class="snc-watch-index" pointer-events="none">');
    p.push('<polygon points="' + cx + ',22 ' + (cx - 6) + ',11 ' + (cx + 6) + ',11" fill="var(--astro-gold-hi)"/>');
    p.push('<line x1="' + cx + '" y1="22" x2="' + cx + '" y2="30" stroke="var(--astro-gold-hi)" stroke-width="1.2"/>');
    p.push('</g>');

    // ── 外环：可拖拽阻尼表圈 + 8 相铜版月轮 / 12 月罗马旋钮 ──
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rBezel + '" fill="url(#sncWatchHalo)" stroke="var(--astro-gold-line)" stroke-width="1.15"/>');
    p.push('<g class="snc-dial-rot snc-watch-bezel-rot" data-base-rot="' + bezelRot.toFixed(3) + '" transform="rotate(' + bezelRot.toFixed(3) + ' ' + cx + ' ' + cy + ')">');

    // 60 格怀表计时齿
    for (var tk = 0; tk < 60; tk++) {
      var ta = (tk * 6 - 90) * Math.PI / 180;
      var maj = tk % 5 === 0;
      var r1 = maj ? (rBezel - 9) : (rBezel - 4.5);
      p.push('<line x1="' + (cx + Math.cos(ta) * r1).toFixed(1) + '" y1="' + (cy + Math.sin(ta) * r1).toFixed(1) +
        '" x2="' + (cx + Math.cos(ta) * rBezel).toFixed(1) + '" y2="' + (cy + Math.sin(ta) * rBezel).toFixed(1) +
        '" stroke="' + (maj ? 'var(--astro-gold)' : 'var(--line2)') + '" stroke-width="' + (maj ? '1.15' : '0.6') + '" opacity="' + (maj ? '0.85' : '0.48') + '"/>');
    }

    if (state.bezelStep === 'month') {
      // 十二月罗马旋钮（有占卜历史记录的月份永久保持古铜金高亮！）
      for (var mi = 0; mi < 12; mi++) {
        var ma = (mi * 30 - 90) * Math.PI / 180;
        var mx = cx + Math.cos(ma) * rMoonRing;
        var my = cy + Math.sin(ma) * rMoonRing;
        var hasOraM = Boolean(markers.monthsWithOracle && markers.monthsWithOracle[mi]);
        var isCurM = mi === state.viewMonth;
        p.push('<g class="snc-watch-month-slot' + (isCurM ? ' is-on' : '') + (hasOraM ? ' is-gold' : '') + '" data-astro-jump-month="' + mi + '">');
        p.push('<circle cx="' + mx.toFixed(1) + '" cy="' + my.toFixed(1) + '" r="15" fill="' + (isCurM ? 'var(--astro-gold-wash)' : 'color-mix(in srgb, var(--panel) 78%, transparent)') + '" stroke="' + (isCurM || hasOraM ? 'var(--astro-gold)' : 'var(--line2)') + '" stroke-width="' + (isCurM ? '1.4' : '0.85') + '"/>');
        p.push('<text x="' + mx.toFixed(1) + '" y="' + (my + 4).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="' + (isCurM || hasOraM ? '700' : '500') + '" fill="' + (isCurM || hasOraM ? 'var(--astro-gold-hi)' : 'var(--ink2)') + '" transform="rotate(' + (-bezelRot).toFixed(2) + ' ' + mx.toFixed(1) + ' ' + my.toFixed(1) + ')">' + astro.ROMAN_MONTHS[mi] + '</text>');
        if (hasOraM) {
          p.push('<circle cx="' + (mx + Math.cos(ma) * 18).toFixed(1) + '" cy="' + (my + Math.sin(ma) * 18).toFixed(1) + '" r="2.2" fill="var(--astro-gold-hi)"/>');
        }
        p.push('</g>');
      }
    } else {
      // 8 相铜版月轮（每个槽位施加反向旋转 rotate(-θ) 保持月相水平正向）
      for (var pi = 0; pi < 8; pi++) {
        var pa = (pi * 45 - 90) * Math.PI / 180;
        var px = cx + Math.cos(pa) * rMoonRing;
        var py = cy + Math.sin(pa) * rMoonRing;
        var phaseVal = pi / 8;
        var isHotP = pi === snap.moon.phaseIndex;
        var litP = miniMoonLitPath(phaseVal, px, py, 10.6);
        p.push('<g class="snc-watch-phase-slot' + (isHotP ? ' is-on' : '') + '" data-astro-jump-phase="' + pi + '" transform="rotate(' + (-bezelRot).toFixed(2) + ' ' + px.toFixed(1) + ' ' + py.toFixed(1) + ')">');
        if (isHotP) {
          p.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="15.5" fill="var(--astro-gold-wash)" stroke="var(--astro-gold-hi)" stroke-width="1.2"/>');
        }
        p.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="11.4" fill="var(--astro-moon-dark)" stroke="' + (isHotP ? 'var(--astro-gold-hi)' : 'var(--astro-gold-line)') + '" stroke-width="' + (isHotP ? '1.3' : '0.85') + '"/>');
        if (litP) p.push('<path d="' + litP + '" fill="var(--astro-moon-lit)"/>');
        p.push('</g>');
      }
    }
    p.push('</g>'); // end outer rotating bezel

    // ── 中环：黄道 12 宫 + 七曜实时星位 + 选中星体距日角弧 ──
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rZodOut + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.95"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rZodIn + '" fill="none" stroke="var(--line)" stroke-width="0.8"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rPlanet + '" fill="none" stroke="var(--line)" stroke-width="0.75" stroke-dasharray="2.5 3.5"/>');

    var signs = astro.SIGNS;
    for (var s = 0; s < 12; s++) {
      var sa0 = (s * 30 - 90) * Math.PI / 180;
      p.push('<line x1="' + (cx + Math.cos(sa0) * rZodIn).toFixed(1) + '" y1="' + (cy + Math.sin(sa0) * rZodIn).toFixed(1) +
        '" x2="' + (cx + Math.cos(sa0) * rZodOut).toFixed(1) + '" y2="' + (cy + Math.sin(sa0) * rZodOut).toFixed(1) +
        '" stroke="var(--line)" stroke-width="0.75"/>');
      var sam = ((s * 30 + 15) - 90) * Math.PI / 180;
      var rm = (rZodOut + rZodIn) * 0.5;
      p.push('<text x="' + (cx + Math.cos(sam) * rm).toFixed(1) + '" y="' + (cy + Math.sin(sam) * rm + 4.5).toFixed(1) +
        '" text-anchor="middle" font-size="12" fill="var(--ink3)">' + signs[s].sym + '</text>');
    }

    // 绘制选中星体与太阳之间的距日角金色连弧
    var sunB = snap.bodies[0];
    var selB = snap.bodies.filter(function (b) { return b.key === state.selectedBody; })[0] || snap.bodies[1];
    if (selB && selB.key !== 'sun') {
      var aSun = (sunB.lon - 90) * Math.PI / 180;
      var aSel = (selB.lon - 90) * Math.PI / 180;
      var rArc = 82;
      var diff = ((selB.lon - sunB.lon) % 360 + 360) % 360;
      var sweep = diff <= 180 ? 1 : 0;
      var x1a = cx + Math.cos(aSun) * rArc, y1a = cy + Math.sin(aSun) * rArc;
      var x2a = cx + Math.cos(aSel) * rArc, y2a = cy + Math.sin(aSel) * rArc;
      p.push('<path d="M ' + x1a.toFixed(1) + ' ' + y1a.toFixed(1) + ' A ' + rArc + ' ' + rArc + ' 0 0 ' + sweep + ' ' + x2a.toFixed(1) + ' ' + y2a.toFixed(1) + '" fill="none" stroke="var(--astro-gold)" stroke-width="1.2" stroke-dasharray="3 2.5" opacity="0.72"/>');
    }

    // 多行星防碰撞角斥力 + 3 轨分层（保证任意星聚零重叠，且细射线精准指向真实黄经刻度）
    var placed = snap.bodies.map(function (b) { return { b: b, lon: b.lon, dispLon: b.lon, r: rPlanet }; });
    placed.sort(function (a, b) { return a.lon - b.lon; });
    for (var pass = 0; pass < 4; pass++) {
      for (var j = 0; j < placed.length; j++) {
        var nextIdx = (j + 1) % placed.length;
        var a1 = placed[j], a2 = placed[nextIdx];
        var dAng = ((a2.dispLon - a1.dispLon) % 360 + 360) % 360;
        if (dAng < 18) {
          var push = (18 - dAng) * 0.52;
          a1.dispLon = (a1.dispLon - push + 360) % 360;
          a2.dispLon = (a2.dispLon + push) % 360;
        }
      }
    }
    var laneRadii = [rPlanet + 4, rPlanet - 15, rPlanet + 4];
    for (var k2 = 1; k2 < placed.length; k2++) {
      var prevD = Math.abs(((placed[k2].lon - placed[k2 - 1].lon + 540) % 360) - 180);
      if (prevD < 20) {
        placed[k2].r = placed[k2 - 1].r === laneRadii[0] ? laneRadii[1] : laneRadii[0];
      }
    }
    placed.forEach(function (item) {
      var b = item.b;
      var trueRad = (b.lon - 90) * Math.PI / 180;
      var dispRad = (item.dispLon - 90) * Math.PI / 180;
      var bx = cx + Math.cos(dispRad) * item.r;
      var by = cy + Math.sin(dispRad) * item.r;
      var ex = cx + Math.cos(trueRad) * rZodIn;
      var ey = cy + Math.sin(trueRad) * rZodIn;
      var hot = b.key === state.selectedBody;
      var strokeCol = hot ? 'var(--astro-gold-hi)' : b.color;
      p.push('<line x1="' + bx.toFixed(1) + '" y1="' + by.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '" stroke="' + (hot ? strokeCol : 'var(--line2)') + '" stroke-width="' + (hot ? '1.5' : '0.8') + '" opacity="' + (hot ? '0.92' : '0.52') + '"/>');
      p.push('<circle cx="' + ex.toFixed(1) + '" cy="' + ey.toFixed(1) + '" r="1.6" fill="' + strokeCol + '"/>');
      p.push('<g class="snc-wheel-planet" data-astro-body="' + b.key + '">');
      if (hot) p.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="16" fill="var(--astro-gold-wash)"/>');
      p.push('<circle cx="' + bx.toFixed(1) + '" cy="' + by.toFixed(1) + '" r="' + (hot ? 11.8 : 10.2) + '" fill="var(--astro-planet-bg)" stroke="' + strokeCol + '" stroke-width="' + (hot ? '1.8' : '1.25') + '"/>');
      p.push('<text x="' + bx.toFixed(1) + '" y="' + (by + 4).toFixed(1) + '" text-anchor="middle" font-size="11.5" fill="' + strokeCol + '">' + b.sym + '</text>');
      p.push('</g>');
    });

    // ── 内芯：实时走时古董怀表表心（镂空宝玑金针 + 12点沉雕月窗 + 6点历窗） ──
    var now = new Date();
    var secDeg = now.getSeconds() * 6;
    var minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
    var hrDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;
    var miniLit = miniMoonLitPath(snap.moon.phase, cx, cy - 23, 8.6);

    p.push('<g class="snc-watch-core" data-astro-morph="calendar" role="button" tabindex="0"><title>' + escHtml(TT('astro.watchCoreTip', zh ? '点表心切换 31 日月相星盘' : 'Click watch core for 31-day lunar dial')) + '</title>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + rCore + '" fill="url(#sncWatchCoreBg)" stroke="var(--astro-gold)" stroke-width="1.35"/>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + (rCore - 5) + '" fill="none" stroke="var(--astro-gold-line)" stroke-width="0.65"/>');

    // 罗马时标 I–XII（有占卜记录的月份对应刻度永久亮金）
    for (var hi = 0; hi < 12; hi++) {
      var ha = (hi * 30 - 90) * Math.PI / 180;
      var rxH = cx + Math.cos(ha) * 53.5;
      var ryH = cy + Math.sin(ha) * 53.5;
      var mMatch = hi === 0 ? 11 : hi - 1;
      var goldH = Boolean(markers.monthsWithOracle && markers.monthsWithOracle[mMatch]);
      p.push('<text class="snc-watch-roman" x="' + rxH.toFixed(1) + '" y="' + (ryH + 3).toFixed(1) + '" text-anchor="middle" font-size="8.2" fill="' + (goldH ? 'var(--astro-gold-hi)' : 'var(--ink2)') + '">' + ROMAN_CLOCK[hi] + '</text>');
    }

    // 12 点位沉雕迷你月窗（深色凹槽衬底 + 古金细圈，绝不与表针融成白块）
    p.push('<circle cx="' + cx + '" cy="' + (cy - 23) + '" r="10.8" fill="var(--panel)" stroke="var(--astro-gold-line)" stroke-width="0.8"/>');
    p.push('<circle cx="' + cx + '" cy="' + (cy - 23) + '" r="9.2" fill="var(--astro-moon-dark)" stroke="var(--astro-gold)" stroke-width="0.9"/>');
    if (miniLit) p.push('<path d="' + miniLit + '" fill="var(--astro-moon-lit)"/>');

    // 6 点位沉雕日期历窗（清晰独立框体，表针尾部短配重绝不遮挡日期）
    p.push('<rect x="' + (cx - 19) + '" y="' + (cy + 20) + '" width="38" height="14" rx="3" fill="var(--astro-planet-bg)" stroke="var(--astro-gold-line)" stroke-width="0.75"/>');
    p.push('<text class="snc-watch-date-tag" x="' + cx + '" y="' + (cy + 30) + '" text-anchor="middle">' + pad2(state.selectedDate.getMonth() + 1) + '·' + pad2(state.selectedDate.getDate()) + '</text>');

    // 实时走时指针（暗描边宝玑镂空金针，任何重叠位置皆高对比清晰可辨）
    p.push('<g id="sncWatchH" transform="rotate(' + hrDeg.toFixed(1) + ' ' + cx + ' ' + cy + ')">' +
      '<line x1="' + cx + '" y1="' + (cy + 5) + '" x2="' + cx + '" y2="' + (cy - 27) + '" stroke="var(--panel)" stroke-width="3.6" stroke-linecap="round" opacity="0.85"/>' +
      '<line x1="' + cx + '" y1="' + (cy + 5) + '" x2="' + cx + '" y2="' + (cy - 27) + '" stroke="var(--astro-gold-hi)" stroke-width="1.9" stroke-linecap="round"/>' +
    '</g>');
    p.push('<g id="sncWatchM" transform="rotate(' + minDeg.toFixed(1) + ' ' + cx + ' ' + cy + ')">' +
      '<line x1="' + cx + '" y1="' + (cy + 6) + '" x2="' + cx + '" y2="' + (cy - 41) + '" stroke="var(--panel)" stroke-width="2.8" stroke-linecap="round" opacity="0.85"/>' +
      '<line x1="' + cx + '" y1="' + (cy + 6) + '" x2="' + cx + '" y2="' + (cy - 41) + '" stroke="var(--astro-gold)" stroke-width="1.25" stroke-linecap="round"/>' +
    '</g>');
    p.push('<g id="sncWatchS" transform="rotate(' + secDeg.toFixed(1) + ' ' + cx + ' ' + cy + ')">' +
      '<line x1="' + cx + '" y1="' + (cy + 9) + '" x2="' + cx + '" y2="' + (cy - 45) + '" stroke="var(--astro-vermilion)" stroke-width="0.85" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + (cy - 45) + '" r="1.4" fill="var(--astro-vermilion)"/>' +
    '</g>');
    p.push('<circle cx="' + cx + '" cy="' + cy + '" r="3.4" fill="var(--astro-gold-hi)" stroke="var(--panel)" stroke-width="1.1"/>');
    p.push('</g>');

    p.push('</svg>');
    return p.join('');
  }

  function updateWatchHands() {
    var hEl = document.getElementById('sncWatchH');
    var mEl = document.getElementById('sncWatchM');
    var sEl = document.getElementById('sncWatchS');
    if (!hEl || !mEl || !sEl) return;
    var now = new Date();
    var secDeg = now.getSeconds() * 6;
    var minDeg = now.getMinutes() * 6 + now.getSeconds() * 0.1;
    var hrDeg = (now.getHours() % 12) * 30 + now.getMinutes() * 0.5;
    hEl.setAttribute('transform', 'rotate(' + hrDeg.toFixed(1) + ' 230 232)');
    mEl.setAttribute('transform', 'rotate(' + minDeg.toFixed(1) + ' 230 232)');
    sEl.setAttribute('transform', 'rotate(' + secDeg.toFixed(1) + ' 230 232)');
  }

  function syncWatchTimer() {
    if (_watchTimer) { global.clearInterval(_watchTimer); _watchTimer = null; }
    if (state.open && state.tab === 'wheel') {
      updateWatchHands();
      _watchTimer = global.setInterval(updateWatchHands, 1000);
    }
  }

  /* ── 圆形天文观测邮戳 SVG（切换日期后 380ms 自动落章定格） ──────────── */
  function renderPostmarkSVG(dsSel, moon, almanac, loc) {
    var uid = 'sncPm' + state.stampSeq;
    var dateTop = dsSel.replace(/-/g, ' · ');
    var latS = (loc && isFinite(loc.lat)) ? (Math.abs(loc.lat).toFixed(1) + (loc.lat >= 0 ? '°N' : '°S')) : '39.9°N';
    var lonS = (loc && isFinite(loc.lon)) ? (Math.abs(loc.lon).toFixed(1) + (loc.lon >= 0 ? '°E' : '°W')) : '116.4°E';
    var centerMain = (almanac && almanac.rokuyo)
      ? rokuyoLabel(almanac.rokuyo)
      : (isZhLang() ? moon.nameZh.split(' ')[0] : moon.nameEn.split(' ')[0]);
    var centerSub = moon.illuminationPct + '%';

    var centerFontSize = centerMain.length > 6 ? '7.2' : (centerMain.length > 4 ? '8.2' : '9.5');

    return '<div class="snc-postmark" data-seq="' + state.stampSeq + '" aria-hidden="true">' +
      '<svg viewBox="0 0 96 96" width="62" height="62">' +
        '<defs>' +
          '<path id="' + uid + 't" d="M 16,48 A 32,32 0 1,1 80,48"/>' +
          '<path id="' + uid + 'b" d="M 80,50 A 32,32 0 1,1 16,50"/>' +
        '</defs>' +
        '<circle cx="48" cy="48" r="44" fill="none" stroke="var(--astro-stamp)" stroke-width="1.25" stroke-dasharray="3.2 1.8"/>' +
        '<circle cx="48" cy="48" r="39.5" fill="none" stroke="var(--astro-stamp)" stroke-width="0.75"/>' +
        '<circle cx="48" cy="48" r="24" fill="none" stroke="var(--astro-stamp)" stroke-width="0.6" stroke-dasharray="1.5 2"/>' +
        '<line x1="15" y1="48" x2="23" y2="48" stroke="var(--astro-stamp)" stroke-width="0.8"/>' +
        '<line x1="73" y1="48" x2="81" y2="48" stroke="var(--astro-stamp)" stroke-width="0.8"/>' +
        '<text font-size="6.8" letter-spacing="1.2" fill="var(--astro-stamp)" font-weight="600">' +
          '<textPath href="#' + uid + 't" startOffset="50%" text-anchor="middle">' + escHtml(dateTop) + '</textPath>' +
        '</text>' +
        '<text font-size="6.2" letter-spacing="0.8" fill="var(--astro-stamp)">' +
          '<textPath href="#' + uid + 'b" startOffset="50%" text-anchor="middle">' + escHtml(latS + ' ' + lonS) + '</textPath>' +
        '</text>' +
        '<text x="48" y="47" text-anchor="middle" font-size="' + centerFontSize + '" font-weight="700" fill="var(--astro-stamp)">' + escHtml(centerMain) + '</text>' +
        '<text x="48" y="57.5" text-anchor="middle" font-size="7.2" fill="var(--astro-stamp)" opacity="0.82">' + escHtml(centerSub) + '</text>' +
      '</svg>' +
    '</div>';
  }

  /* ── 渲染 24 小时昼夜光弧 SVG（离线秒算 + 手动公开源校准） ─────────────── */
  function renderDayArcSVG(dn) {
    var W = 320, H = 64, yHor = 38;
    var sr = dn.sunriseMin != null ? dn.sunriseMin : 390;
    var ss = dn.sunsetMin != null ? dn.sunsetMin : 1050;
    var noon = (sr + ss) * 0.5;
    var xOf = function (min) { return 10 + (Math.max(0, Math.min(1440, min)) / 1440) * (W - 20); };

    var pts = [];
    for (var i = 0; i <= 48; i++) {
      var m = (i / 48) * 1440;
      var x = xOf(m);
      var y;
      if (m >= sr && m <= ss) {
        y = yHor - Math.sin(((m - sr) / Math.max(1, ss - sr)) * Math.PI) * 26;
      } else {
        var dist = m < sr ? (sr - m) : (m - ss);
        var nightHalf = Math.max(60, (1440 - (ss - sr)) * 0.5);
        y = yHor + Math.sin(Math.min(1, dist / nightHalf) * Math.PI * 0.5) * 16;
      }
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }

    var xSr = xOf(sr), xSs = xOf(ss), xNoon = xOf(noon);
    var xNow = xOf(dn.nowMin);
    var yNow;
    if (dn.nowMin >= sr && dn.nowMin <= ss) {
      yNow = yHor - Math.sin(((dn.nowMin - sr) / Math.max(1, ss - sr)) * Math.PI) * 26;
    } else {
      var dN = dn.nowMin < sr ? (sr - dn.nowMin) : (dn.nowMin - ss);
      var nh = Math.max(60, (1440 - (ss - sr)) * 0.5);
      yNow = yHor + Math.sin(Math.min(1, dN / nh) * Math.PI * 0.5) * 16;
    }

    var dayPts = [xSr.toFixed(1) + ',' + yHor];
    for (var k = 0; k <= 24; k++) {
      var uu = k / 24;
      dayPts.push(xOf(sr + uu * (ss - sr)).toFixed(1) + ',' + (yHor - Math.sin(uu * Math.PI) * 26).toFixed(1));
    }
    dayPts.push(xSs.toFixed(1) + ',' + yHor);

    return '<svg class="snc-dayarc-svg" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' +
      '<defs><linearGradient id="sncDayFill" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="var(--astro-gold)" stop-opacity="0.30"/>' +
        '<stop offset="100%" stop-color="var(--astro-gold)" stop-opacity="0.02"/>' +
      '</linearGradient></defs>' +
      '<polygon points="' + dayPts.join(' ') + '" fill="url(#sncDayFill)"/>' +
      '<line x1="10" y1="' + yHor + '" x2="' + (W - 10) + '" y2="' + yHor + '" stroke="var(--astro-gold-line)" stroke-width="0.9" stroke-dasharray="3 3"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--astro-gold-hi)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + xSr.toFixed(1) + '" cy="' + yHor + '" r="2.4" fill="var(--inkStrong)"/>' +
      '<circle cx="' + xSs.toFixed(1) + '" cy="' + yHor + '" r="2.4" fill="var(--inkStrong)"/>' +
      (dn.isToday
        ? '<circle cx="' + xNow.toFixed(1) + '" cy="' + yNow.toFixed(1) + '" r="5.5" fill="var(--astro-gold)" opacity="0.28"/>' +
          '<circle cx="' + xNow.toFixed(1) + '" cy="' + yNow.toFixed(1) + '" r="3.1" fill="var(--inkStrong)" stroke="var(--astro-gold-hi)" stroke-width="1.3"/>'
        : '') +
      '<text x="' + xSr.toFixed(1) + '" y="59" text-anchor="middle" font-size="9.2" fill="var(--muted)">' + dn.sunrise + '</text>' +
      '<text x="' + xNoon.toFixed(1) + '" y="10" text-anchor="middle" font-size="8.8" fill="var(--muted)">12:00</text>' +
      '<text x="' + xSs.toFixed(1) + '" y="59" text-anchor="middle" font-size="9.2" fill="var(--muted)">' + dn.sunset + '</text>' +
    '</svg>';
  }

  /* ── 底部隐蔽片头 → 35mm 弧形天象快选带（联动 snc.oracle.history.v1） ──── */
  function renderFilmStripHtml(markers, dsSel) {
    var zh = isZhLang();
    var ja = isJaLang();
    var evs = markers.events || [];
    var peekBar =
      '<button type="button" class="snc-film-peek' + (state.filmOpen ? ' is-open' : '') + '" data-astro-film-toggle="1" aria-expanded="' + String(state.filmOpen) + '">' +
        '<span class="snc-film-perf" aria-hidden="true">▪ ▪ ▪</span>' +
        '<span class="snc-film-label">' +
          '<i class="snc-film-star">✦</i> ' +
          escHtml(TT('astro.filmPeek', zh ? '全月关键天象' : 'Month Sky Highlights')) +
          ' <em>' + evs.length + '</em>' +
        '</span>' +
        '<span class="snc-film-legend">' +
          '<span><i class="dot-full"></i>' + escHtml(TT('astro.anchorFull', zh ? '望月' : 'Full')) + '</span>' +
          '<span><i class="dot-new"></i>' + escHtml(TT('astro.anchorNew', zh ? '朔月' : 'New')) + '</span>' +
          '<span><i class="dot-term"></i>' + escHtml(TT('astro.anchorTerm', zh ? '节气' : 'Term')) + '</span>' +
          '<span><i class="dot-ora">✦</i>' + escHtml(TT('astro.anchorOracle', zh ? '签录' : 'Oracle')) + '</span>' +
        '</span>' +
        '<span class="snc-film-chev">' + (state.filmOpen ? '⌄' : '⌃') + '</span>' +
      '</button>';

    if (!state.filmOpen) {
      return '<div class="snc-film-dock">' + peekBar + '</div>';
    }

    var cards = evs.map(function (ev) {
      var lbl = ja ? (ev.labelJa || ev.labelZh) : (zh ? ev.labelZh : ev.labelEn);
      var on = ev.dateStr === dsSel;
      return '<button type="button" class="snc-film-frame is-' + ev.kind + (on ? ' is-sel' : '') + '" data-astro-date="' + ev.dateStr + '">' +
        '<span class="snc-film-day">' + pad2(ev.day) + '</span>' +
        '<span class="snc-film-tag">' + escHtml(lbl) + '</span>' +
      '</button>';
    }).join('');

    return '<div class="snc-film-dock is-open">' +
      peekBar +
      '<div class="snc-film-reel">' +
        '<button type="button" class="snc-film-arrow" data-astro-film-scroll="-1" aria-label="Scroll left">‹</button>' +
        '<div class="snc-film-track" id="sncFilmTrack">' + (cards || '<span class="snc-film-empty">—</span>') + '</div>' +
        '<button type="button" class="snc-film-arrow" data-astro-film-scroll="1" aria-label="Scroll right">›</button>' +
      '</div>' +
    '</div>';
  }

  /* ── 手动点击才触发：公开天文源校准（Open-Meteo） ────────────────────── */
  function calibrateSunOnline() {
    if (state.syncBusy || !state.loc) return;
    var zh = isZhLang();
    var ds = fmtDate(state.selectedDate);
    var ck = state.loc.lat.toFixed(2) + ',' + state.loc.lon.toFixed(2) + ',' + ds;
    state.syncBusy = true;
    renderModal();

    var isHttp = /^https?:/i.test(global.location.protocol);
    var reqPromise;
    if (isHttp) {
      var u = '/api/astro/sun?lat=' + encodeURIComponent(state.loc.lat) +
              '&lon=' + encodeURIComponent(state.loc.lon) +
              '&date=' + encodeURIComponent(ds) +
              '&tz=' + encodeURIComponent(state.loc.tz || 'auto');
      reqPromise = fetch(u).then(function (r) { return r.json(); });
    } else {
      var direct = 'https://api.open-meteo.com/v1/forecast?latitude=' + state.loc.lat +
                   '&longitude=' + state.loc.lon +
                   '&daily=sunrise,sunset,daylight_duration&hourly=cloud_cover&timezone=auto' +
                   '&start_date=' + ds + '&end_date=' + ds;
      reqPromise = fetch(direct).then(function (r) { return r.json(); }).then(function (d) {
        var daily = d && d.daily ? d.daily : {};
        var sr = (daily.sunrise && daily.sunrise[0] || '').split('T')[1] || '';
        var ss = (daily.sunset && daily.sunset[0] || '').split('T')[1] || '';
        var cc = d && d.hourly && d.hourly.cloud_cover ? d.hourly.cloud_cover.slice(19, 23) : [];
        var avgC = cc.length ? Math.round(cc.reduce(function (a, b) { return a + b; }, 0) / cc.length) : null;
        return sr && ss
          ? { ok: true, source: 'Open-Meteo', sunrise: sr.slice(0, 5), sunset: ss.slice(0, 5), cloudCover: avgC }
          : { ok: false };
      });
    }

    reqPromise.then(function (data) {
      state.syncBusy = false;
      if (data && data.ok) {
        var sr = data.sunrise || utcIsoToLocalHM(data.sunriseUtc);
        var ss = data.sunset || utcIsoToLocalHM(data.sunsetUtc);
        var cd = data.civilDawn || utcIsoToLocalHM(data.civilDawnUtc);
        var ckD = data.civilDusk || utcIsoToLocalHM(data.civilDuskUtc);
        if (sr && ss) {
          state.calibCache[ck] = {
            source: data.source || 'Open-Meteo',
            sunrise: sr,
            sunset: ss,
            civilDawn: cd || '',
            civilDusk: ckD || '',
            cloudCover: typeof data.cloudCover === 'number' ? data.cloudCover : null
          };
          toastNotify(TT('astro.syncOk', zh ? ('已接入 ' + (data.source || 'Open-Meteo') + ' 校准日出日落') : ('Calibrated via ' + (data.source || 'Open-Meteo'))));
        }
      } else {
        toastNotify(TT('astro.syncFail', zh ? '公开源暂不可达，已保留离线精确算核' : 'Public source unreachable; using offline ephemeris'));
      }
      if (state.open) renderModal();
    }).catch(function () {
      state.syncBusy = false;
      toastNotify(TT('astro.syncFail', zh ? '公开源暂不可达，已保留离线精确算核' : 'Public source unreachable; using offline ephemeris'));
      if (state.open) renderModal();
    });
  }

  /* ── 手动点击才触发：免费 IP 城市级定位 ───────────────────────────────── */
  function locateByIpManual() {
    if (state.locBusy) return;
    var zh = isZhLang();
    state.locBusy = true;
    renderModal();

    var isHttp = /^https?:/i.test(global.location.protocol);
    var req = isHttp
      ? fetch('/api/astro/locate').then(function (r) { return r.json(); })
      : fetch('https://ipwho.is/').then(function (r) { return r.json(); }).then(function (d) {
          if (!d || d.success === false) return { ok: false };
          return {
            ok: true,
            city: d.city || d.region || '',
            lat: d.latitude,
            lon: d.longitude,
            tz: (d.timezone && d.timezone.id) || 'auto',
            source: 'ipwho.is'
          };
        });

    req.then(function (d) {
      state.locBusy = false;
      if (d && d.ok && isFinite(d.lat) && isFinite(d.lon)) {
        saveLocation({ zh: d.city || '当前位置', en: d.city || 'Located', lat: d.lat, lon: d.lon, tz: d.tz || 'auto' });
        state.locOpen = false;
        toastNotify((zh ? '已定位到：' : 'Located: ') + locName(state.loc));
      } else {
        toastNotify(zh ? '自动定位暂不可达，请在城市库直接选择' : 'Auto-locate unavailable; please pick a city');
      }
      if (state.open) renderModal();
    }).catch(function () {
      state.locBusy = false;
      toastNotify(zh ? '自动定位暂不可达，请在城市库直接选择' : 'Auto-locate unavailable; please pick a city');
      if (state.open) renderModal();
    });
  }

  /* ── 机械解构切换（怀表星盘 ↔ 31 日月相星盘，480ms 3D 轨道散射） ──────── */
  function morphToTab(nextTab) {
    if (nextTab === state.tab) return;
    state.morphDir = nextTab === 'wheel' ? 'to-watch' : 'to-dial';
    if (nextTab === 'calendar') state.calMode = 'dial';
    state.tab = nextTab;
    renderModal();
    if (_morphTimer) global.clearTimeout(_morphTimer);
    _morphTimer = global.setTimeout(function () {
      state.morphDir = '';
      var dlg = document.getElementById('sncAstroDlg');
      if (dlg) {
        var svgs = dlg.querySelectorAll('.is-morph-to-dial, .is-morph-to-watch');
        for (var i = 0; i < svgs.length; i++) {
          svgs[i].classList.remove('is-morph-to-dial', 'is-morph-to-watch');
        }
      }
    }, 520);
  }

  /* ── 阻尼旋钮拖拽控制器（支持 31 日星盘 & 三环怀表表圈） ─────────────── */
  function bindDialInteractions(dlg) {
    var drag = null;

    dlg.addEventListener('pointerdown', function (ev) {
      var svg = ev.target && ev.target.closest ? ev.target.closest('.snc-dial-interactive') : null;
      if (!svg || ev.button !== 0) return;
      // 忽略点击中心按钮与直接星体/槽位（留给 click 精确响应，拖拽移动超过 6° 才进入旋钮模式）
      var rect = svg.getBoundingClientRect();
      var vb = svg.viewBox.baseVal;
      var cxRatio = Number(svg.getAttribute('data-cx') || (vb.width * 0.5)) / vb.width;
      var cyRatio = Number(svg.getAttribute('data-cy') || (vb.height * 0.5)) / vb.height;
      var px = rect.left + rect.width * cxRatio;
      var py = rect.top + rect.height * cyRatio;
      var startAng = Math.atan2(ev.clientY - py, ev.clientX - px) * 180 / Math.PI;
      drag = {
        svg: svg,
        kind: svg.getAttribute('data-dial-kind'),
        stepDeg: Number(svg.getAttribute('data-step-deg') || 12),
        px: px,
        py: py,
        lastAng: startAng,
        accum: 0,
        moved: false
      };
    });

    global.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      var curAng = Math.atan2(ev.clientY - drag.py, ev.clientX - drag.px) * 180 / Math.PI;
      var delta = curAng - drag.lastAng;
      if (delta > 180) delta -= 360;
      if (delta < -180) delta += 360;
      drag.lastAng = curAng;
      drag.accum += delta;
      if (Math.abs(drag.accum) > 5) drag.moved = true;

      if (drag.moved && Math.abs(drag.accum) >= drag.stepDeg) {
        var steps = drag.accum > 0 ? Math.floor(drag.accum / drag.stepDeg) : Math.ceil(drag.accum / drag.stepDeg);
        drag.accum -= steps * drag.stepDeg;
        // 顺时针拨动 = 回溯前一日/月；逆时针拨动 = 推进下一日/月（符合物理转盘惯性方向）
        if (drag.kind === 'watch' && state.bezelStep === 'month') {
          stepSelectedMonth(-steps);
        } else {
          stepSelectedDate(-steps);
        }
      }
    });

    global.addEventListener('pointerup', function () {
      if (drag && drag.moved) {
        // 吞掉拖放结束后的误触 click
        dlg._suppressClickUntil = Date.now() + 120;
      }
      drag = null;
    });

    dlg.addEventListener('wheel', function (ev) {
      var svg = ev.target && ev.target.closest ? ev.target.closest('.snc-dial-interactive') : null;
      if (!svg) return;
      ev.preventDefault();
      var nowTs = Date.now();
      if (nowTs - _wheelThrottle < 55) return;
      _wheelThrottle = nowTs;
      var dir = ev.deltaY > 0 ? 1 : -1;
      if (svg.getAttribute('data-dial-kind') === 'watch' && state.bezelStep === 'month') {
        stepSelectedMonth(dir);
      } else {
        stepSelectedDate(dir);
      }
    }, { passive: false });
  }

  /* ── 渲染模态框主体与事件委托 ──────────────────────────────────────────── */
  function ensureModalDOM() {
    var scrim = document.getElementById('sncAstroScrim');
    var dlg = document.getElementById('sncAstroDlg');
    if (scrim && dlg) return { scrim: scrim, dlg: dlg };

    var host = document.getElementById('snc') || document.body;
    scrim = document.createElement('div');
    scrim.id = 'sncAstroScrim';
    scrim.className = 'snc-astro-scrim';
    scrim.hidden = true;

    dlg = document.createElement('div');
    dlg.id = 'sncAstroDlg';
    dlg.className = 'snc-astro-dlg snc-wg';
    dlg.hidden = true;
    dlg.setAttribute('role', 'dialog');
    dlg.setAttribute('aria-modal', 'true');
    dlg.setAttribute('aria-labelledby', 'sncAstroTitle');

    host.appendChild(scrim);
    host.appendChild(dlg);

    scrim.addEventListener('click', close);
    bindDialInteractions(dlg);

    dlg.addEventListener('input', function (ev) {
      if (ev.target && ev.target.id === 'sncLocSearch') {
        state.locQuery = ev.target.value || '';
        renderLocGridOnly();
      }
    });

    dlg.addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'sncAstroDatePick') {
        var v = ev.target.value;
        if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
          var p = v.split('-');
          selectDate(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0));
        }
      }
    });

    dlg.addEventListener('click', function (ev) {
      if (dlg._suppressClickUntil && Date.now() < dlg._suppressClickUntil) return;
      var t = ev.target && ev.target.closest ? ev.target : null;
      if (!t) return;
      if (t.closest('[data-astro-close]')) { close(); return; }
      if (t.closest('[data-astro-realm]')) { triggerEclipseRealm(ev); return; }

      var tabBtn = t.closest('[data-astro-tab]');
      if (tabBtn) {
        morphToTab(tabBtn.getAttribute('data-astro-tab'));
        return;
      }
      var morphBtn = t.closest('[data-astro-morph]');
      if (morphBtn) {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          try { document.activeElement.blur(); } catch (_) {}
        }
        morphToTab(morphBtn.getAttribute('data-astro-morph'));
        return;
      }
      var modeBtn = t.closest('[data-astro-calmode]');
      if (modeBtn) {
        var nm = modeBtn.getAttribute('data-astro-calmode');
        if (nm === 'dial' || nm === 'grid') {
          state.calMode = nm;
          try { localStorage.setItem(LS_CALMODE, nm); } catch (_) {}
          renderModal();
        }
        return;
      }
      var stepBtn = t.closest('[data-astro-step]');
      if (stepBtn) {
        state.bezelStep = stepBtn.getAttribute('data-astro-step') === 'month' ? 'month' : 'day';
        renderModal();
        return;
      }
      if (t.closest('[data-astro-film-toggle]')) {
        state.filmOpen = !state.filmOpen;
        renderModal();
        return;
      }
      var fScr = t.closest('[data-astro-film-scroll]');
      if (fScr) {
        var trk = document.getElementById('sncFilmTrack');
        if (trk) trk.scrollBy({ left: Number(fScr.getAttribute('data-astro-film-scroll')) * 190, behavior: 'smooth' });
        return;
      }
      var oraBtn = t.closest('[data-astro-ora-id]');
      if (oraBtn) {
        var oid = oraBtn.getAttribute('data-astro-ora-id');
        state.oraclePreviewId = state.oraclePreviewId === oid ? '' : oid;
        renderModal();
        return;
      }
      var nav = t.closest('[data-astro-nav]');
      if (nav) {
        var dir = nav.getAttribute('data-astro-nav');
        if (dir === 'prev') {
          stepSelectedMonth(-1);
        } else if (dir === 'next') {
          stepSelectedMonth(1);
        } else if (dir === 'today') {
          selectDate(new Date());
        }
        return;
      }
      var jm = t.closest('[data-astro-jump-month]');
      if (jm) {
        var mIdx = parseInt(jm.getAttribute('data-astro-jump-month'), 10);
        if (isFinite(mIdx)) {
          var maxD = new Date(state.viewYear, mIdx + 1, 0).getDate();
          selectDate(new Date(state.viewYear, mIdx, Math.min(state.selectedDate.getDate(), maxD), 12, 0, 0));
        }
        return;
      }
      var jp = t.closest('[data-astro-jump-phase]');
      if (jp) {
        var pIdx = parseInt(jp.getAttribute('data-astro-jump-phase'), 10);
        if (isFinite(pIdx)) {
          var curPhase = global.SNC_ASTRO.getMoonPhase(state.selectedDate).phase;
          var targetP = pIdx / 8;
          var diffP = targetP - curPhase;
          if (diffP > 0.5) diffP -= 1;
          if (diffP < -0.5) diffP += 1;
          stepSelectedDate(Math.round(diffP * 29.53));
        }
        return;
      }
      if (t.closest('[data-astro-loc-toggle]')) {
        state.locOpen = !state.locOpen;
        state.locQuery = '';
        renderModal();
        var sInp = document.getElementById('sncLocSearch');
        if (sInp) setTimeout(function () { try { sInp.focus(); } catch (_) {} }, 20);
        return;
      }
      if (t.closest('[data-astro-ip-locate]')) {
        locateByIpManual();
        return;
      }
      var cityBtn = t.closest('[data-astro-city]');
      if (cityBtn) {
        var idx = parseInt(cityBtn.getAttribute('data-astro-city'), 10);
        var c = global.SNC_ASTRO.CITIES[idx];
        if (c) {
          saveLocation(c);
          state.locOpen = false;
          state.stampSeq += 1;
          renderModal();
        }
        return;
      }
      if (t.closest('[data-astro-coord-apply]')) {
        var latIn = document.getElementById('sncLocLat');
        var lonIn = document.getElementById('sncLocLon');
        var la = parseFloat(latIn && latIn.value);
        var lo = parseFloat(lonIn && lonIn.value);
        if (isFinite(la) && isFinite(lo) && la >= -90 && la <= 90 && lo >= -180 && lo <= 180) {
          saveLocation({ zh: la.toFixed(2) + '°, ' + lo.toFixed(2) + '°', en: la.toFixed(2) + '°, ' + lo.toFixed(2) + '°', lat: la, lon: lo, tz: 'auto' });
          state.locOpen = false;
          state.stampSeq += 1;
          renderModal();
        }
        return;
      }
      if (t.closest('[data-astro-sync]')) {
        calibrateSunOnline();
        return;
      }
      var cell = t.closest('[data-astro-date]');
      if (cell) {
        var parts = cell.getAttribute('data-astro-date').split('-');
        selectDate(new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0));
        return;
      }
      var bodyEl = t.closest('[data-astro-body]');
      if (bodyEl) {
        if (document.activeElement && typeof document.activeElement.blur === 'function') {
          try { document.activeElement.blur(); } catch (_) {}
        }
        updateSelectedBodyInPlace(bodyEl.getAttribute('data-astro-body'));
        return;
      }
      if (t.closest('[data-astro-copy]')) {
        copySkySummary();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!state.open) return;
      if (e.key === 'Escape') {
        if (state.locOpen) { state.locOpen = false; renderModal(); }
        else if (state.filmOpen) { state.filmOpen = false; renderModal(); }
        else close();
        return;
      }
      var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (state.tab === 'wheel' && state.bezelStep === 'month') stepSelectedMonth(-1);
        else stepSelectedDate(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (state.tab === 'wheel' && state.bezelStep === 'month') stepSelectedMonth(1);
        else stepSelectedDate(1);
      }
    });

    return { scrim: scrim, dlg: dlg };
  }

  function buildCityButtonsHtml() {
    var astro = global.SNC_ASTRO;
    var zh = isZhLang();
    var q = (state.locQuery || '').trim().toLowerCase();
    var out = [];
    for (var i = 0; i < astro.CITIES.length; i++) {
      var c = astro.CITIES[i];
      if (q && c.zh.toLowerCase().indexOf(q) < 0 && c.en.toLowerCase().indexOf(q) < 0) continue;
      var active = state.loc && Math.abs(state.loc.lat - c.lat) < 0.02 && Math.abs(state.loc.lon - c.lon) < 0.02;
      out.push('<button type="button" class="snc-loc-item' + (active ? ' is-on' : '') + '" data-astro-city="' + i + '">' + escHtml(zh ? c.zh : c.en) + '</button>');
    }
    return out.join('');
  }

  function renderLocGridOnly() {
    var grid = document.getElementById('sncLocGrid');
    if (grid) grid.innerHTML = buildCityButtonsHtml();
  }

  function buildPlanetReadHtml(snap, focus, zh) {
    var elongTxt = focus.key === 'sun'
      ? (zh ? ('当前节气「' + snap.solarTerm.zh + '」') : ('Solar term: ' + snap.solarTerm.en))
      : (zh ? ('<span class="snc-nowrap">距日角 ' + focus.elongDeg + '°（' + (focus.elongSide === 'E' ? '日东' : '日西') + '）。</span>')
            : ('<span class="snc-nowrap">Elongation ' + focus.elongDeg + '° ' + focus.elongSide + '.</span>'));
    var readDesc = zh
      ? (escHtml(focus.kindZh + ' · ' + focus.periodZh + '。地心黄经 ' + focus.lon.toFixed(1) + '°，') + elongTxt)
      : (escHtml(focus.kindEn + ' · ' + focus.periodEn + '. Ecliptic lon ' + focus.lon.toFixed(1) + '°, ') + elongTxt);
    return '<div class="snc-astro-read-hd"><b>' + focus.sym + ' ' + planetLabel(focus) + ' · ' + signLabel(focus.sign) + '</b><span>' + focus.sign.degText + '</span></div>' +
      '<p>' + readDesc + '</p>';
  }

  /* #2 原位局部更新七政选中态与释义，绝不重绘顶部月相卡（杜绝闪动与跳高） */
  function updateSelectedBodyInPlace(bodyKey) {
    if (!bodyKey || bodyKey === state.selectedBody) return;
    state.selectedBody = bodyKey;
    var astro = global.SNC_ASTRO;
    var dom = ensureModalDOM();
    if (!astro || !dom || !dom.dlg) { renderModal(); return; }
    var zh = isZhLang();
    var snap = astro.getSolarSystemSnapshot(state.selectedDate);
    var focus = snap.bodies.filter(function (b) { return b.key === state.selectedBody; })[0] || snap.bodies[1];
    if (!focus) return;

    // 1) 原位更新七政芯片高亮
    var chips = dom.dlg.querySelectorAll('.snc-planet-chip[data-astro-body]');
    for (var i = 0; i < chips.length; i++) {
      var k = chips[i].getAttribute('data-astro-body');
      var on = k === focus.key;
      chips[i].classList.toggle('is-on', on);
      var dot = chips[i].querySelector('.snc-planet-dot');
      if (dot) {
        var bObj = snap.bodies.filter(function (x) { return x.key === k; })[0];
        dot.style.background = on ? 'var(--astro-gold-hi)' : (bObj ? bObj.color : '');
      }
    }
    // 2) 原位更新释义框文本
    var readBox = dom.dlg.querySelector('.snc-astro-read');
    if (readBox) {
      readBox.innerHTML = buildPlanetReadHtml(snap, focus, zh);
    }
    // 3) 若在极简怀表星盘页，仅原位替换星盘 SVG 以同步距日角弧与星点高亮，不触碰右侧月相 Hero
    if (state.tab === 'wheel') {
      var oldSvg = dom.dlg.querySelector('.snc-watch-svg');
      if (oldSvg && oldSvg.parentNode) {
        var markers = astro.getMonthMarkers(state.viewYear, state.viewMonth);
        var tmp = document.createElement('div');
        tmp.innerHTML = renderPocketWatchSVG(snap, markers);
        var newSvg = tmp.querySelector('.snc-watch-svg');
        if (newSvg) {
          oldSvg.parentNode.replaceChild(newSvg, oldSvg);
          updateWatchHands();
        }
      }
    }
  }

  /* ── 渲染模态框全量内容 ────────────────────────────────────────────────── */
  function renderModal() {
    var astro = global.SNC_ASTRO;
    if (!astro) return;
    if (!state.loc) loadPrefs();
    var dom = ensureModalDOM();
    var zh = isZhLang();
    var snap = astro.getSolarSystemSnapshot(state.selectedDate);
    var up = astro.getUpcomingEvents(state.selectedDate);
    var dn = astro.getDayNightTimes(state.selectedDate, state.loc.lat, state.loc.lon, state.loc.tz);
    var markers = astro.getMonthMarkers(state.viewYear, state.viewMonth);
    var almanac = astro.getDayAlmanac(state.selectedDate);
    var dsSel = fmtDate(state.selectedDate);
    var dayOracleRecs = astro.getOracleRecordsForDate(dsSel);
    var isSurface = document.documentElement.getAttribute('data-realm') === 'surface';

    // 叠加手动校准缓存
    var ck = state.loc.lat.toFixed(2) + ',' + state.loc.lon.toFixed(2) + ',' + dsSel;
    var calHit = state.calibCache[ck];
    var srcLabel = TT('astro.srcOffline', zh ? '离线天文算核' : 'Offline Ephemeris');
    if (calHit) {
      dn.sunrise = calHit.sunrise;
      dn.sunset = calHit.sunset;
      var srM = hmToMin(calHit.sunrise), ssM = hmToMin(calHit.sunset);
      if (srM != null) dn.sunriseMin = srM;
      if (ssM != null) dn.sunsetMin = ssM;
      if (calHit.civilDusk && dn.sunset) dn.blueEve = dn.sunset + '–' + calHit.civilDusk;
      srcLabel = escHtml(calHit.source) + ' ' + TT('astro.srcSynced', zh ? '已校准' : 'Synced') +
        (typeof calHit.cloudCover === 'number' ? (' · ' + (zh ? '晚间云量 ' : 'Clouds ') + calHit.cloudCover + '%') : '');
    }

    var m = snap.moon;
    var moonBody = snap.bodies[1];
    var focus = snap.bodies.filter(function (b) { return b.key === state.selectedBody; })[0] || moonBody;

    // ── 左舞台：偏心 31 日星盘（M1 默认）/ 7×6 网格 / 三环怀表星盘 ──
    var leftViewHtml = '';
    if (state.tab === 'calendar') {
      var modeSwitchHtml =
        '<div class="snc-stage-tools">' +
          '<span class="snc-stage-badge">' + markers.year + ' · ' + markers.romanMonth + ' · ' + escHtml(zh ? snap.solarTerm.zh : markers.engMonth) + '</span>' +
          '<div class="snc-mode-pill" role="group">' +
            '<button type="button" class="snc-mode-btn' + (state.calMode === 'dial' ? ' is-on' : '') + '" data-astro-calmode="dial" title="' + escHtml(TT('astro.modeDial', zh ? '星盘' : 'Dial')) + '">◎ ' + escHtml(TT('astro.modeDial', zh ? '星盘' : 'Dial')) + '</button>' +
            '<button type="button" class="snc-mode-btn' + (state.calMode === 'grid' ? ' is-on' : '') + '" data-astro-calmode="grid" title="' + escHtml(TT('astro.modeGrid', zh ? '网格' : 'Grid')) + '">⊞ ' + escHtml(TT('astro.modeGrid', zh ? '网格' : 'Grid')) + '</button>' +
          '</div>' +
        '</div>';

      if (state.calMode === 'dial') {
        leftViewHtml =
          '<div class="snc-dial-stage' + (state.filmOpen ? ' has-film-open' : '') + '">' +
            modeSwitchHtml +
            renderEccentricDialSVG(markers, snap, almanac) +
            '<div class="snc-dial-hint">' + escHtml(TT('astro.dialHint', zh ? '拖转或滚轮拨动月相星盘 · 方向键 ←/→ 微调日期' : 'Drag or scroll to spin the 31-day lunar dial · ←/→ to step')) + '</div>' +
            renderFilmStripHtml(markers, dsSel) +
          '</div>';
      } else {
        var cal = astro.getMonthCalendar(state.viewYear, state.viewMonth);
        var wds = isJaLang() ? WEEKDAYS_JA : (isKoLang() ? WEEKDAYS_KO : (zh ? WEEKDAYS_ZH : WEEKDAYS_EN));
        var mMap = {};
        markers.days.forEach(function (md) { mMap[md.dateStr] = md; });
        leftViewHtml =
          '<div class="snc-cal-card' + (state.filmOpen ? ' has-film-open' : '') + '">' +
            modeSwitchHtml +
            '<div class="snc-cal-wds">' + wds.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
            '<div class="snc-cal-grid">' +
              cal.cells.map(function (c) {
                var ds = fmtDate(c.date);
                var mk = mMap[ds];
                var dotHtml = '';
                if (mk) {
                  if (mk.hasOracle) dotHtml = '<i class="snc-cal-anchor is-ora" title="✦">✦</i>';
                  else if (mk.isFull) dotHtml = '<i class="snc-cal-anchor is-full-bead" title="' + escHtml(TT('astro.anchorFull', zh ? '望月' : 'Full')) + '"></i>';
                  else if (mk.isNew) dotHtml = '<i class="snc-cal-anchor is-new-bead" title="' + escHtml(TT('astro.anchorNew', zh ? '朔月' : 'New')) + '"></i>';
                  else if (mk.solarTerm) dotHtml = '<i class="snc-cal-anchor is-term-bead" title="' + escHtml(zh ? mk.solarTerm.zh : mk.solarTerm.en) + '"></i>';
                  else if (mk.isDaian) dotHtml = '<i class="snc-cal-anchor is-daian-bead" title="' + escHtml(TT('astro.anchorDaian', zh ? '大安' : 'Daian')) + '"></i>';
                }
                var cls = 'snc-cal-cell' + (c.inMonth ? '' : ' is-out') + (c.isToday ? ' is-today' : '') + (ds === dsSel ? ' is-sel' : '') + (mk && mk.primaryAnchor ? ' has-anchor' : '');
                return '<button type="button" class="' + cls + '" data-astro-date="' + ds + '" title="' +
                  ds + ' · ' + phaseLabel(c.moon) + ' (' + c.moon.illuminationPct + '%)">' +
                  '<span class="snc-cal-day">' + c.day + '</span>' +
                  dotHtml +
                  astro.renderMoonSVG(c.moon.phase, { size: 22, glow: c.inMonth, style: 'engraved', ring: false }) +
                '</button>';
              }).join('') +
            '</div>' +
            renderFilmStripHtml(markers, dsSel) +
          '</div>';
      }
    } else {
      var stepSwitchHtml =
        '<div class="snc-stage-tools">' +
          '<span class="snc-stage-badge">' + dsSel + ' · ' + markers.romanMonth + '</span>' +
          '<div class="snc-mode-pill" role="group">' +
            '<button type="button" class="snc-mode-btn' + (state.bezelStep === 'day' ? ' is-on' : '') + '" data-astro-step="day">' + escHtml(TT('astro.stepDay', zh ? '1日' : '1d')) + '</button>' +
            '<button type="button" class="snc-mode-btn' + (state.bezelStep === 'month' ? ' is-on' : '') + '" data-astro-step="month">' + escHtml(TT('astro.stepMonth', zh ? '1月' : '1mo')) + '</button>' +
          '</div>' +
        '</div>';
      leftViewHtml =
        '<div class="snc-wheel-card">' +
          stepSwitchHtml +
          renderPocketWatchSVG(snap, markers) +
          '<div class="snc-wheel-tip">' +
            escHtml(TT('astro.watchHint', zh ? '拖转表圈或滚轮时间穿梭 · 点表心展开 31 日星盘' : 'Drag bezel or scroll to time-travel · Click dial core for 31-day ring')) +
          '</div>' +
        '</div>';
    }

    // 未来关键天象 3 联条（点击即穿越）
    var fmtDays = function (n) {
      if (n === 0) return zh ? '今日' : 'Today';
      return zh ? (n + ' 天后') : ('in ' + n + 'd');
    };
    var upcomingHtml = '<div class="snc-astro-upcoming">' +
      (up.nextFull ? '<button type="button" class="snc-up-chip" data-astro-date="' + up.nextFull.dateStr + '">' +
        '<div class="snc-up-chip-top"><span>' + TT('astro.nextFull', zh ? '下次满月' : 'Full Moon') + '</span><em>' + fmtDays(up.nextFull.daysLeft) + '</em></div>' +
        '<b>' + up.nextFull.dateStr + '</b></button>' : '') +
      (up.nextNew ? '<button type="button" class="snc-up-chip" data-astro-date="' + up.nextNew.dateStr + '">' +
        '<div class="snc-up-chip-top"><span>' + TT('astro.nextNew', zh ? '下次新月' : 'New Moon') + '</span><em>' + fmtDays(up.nextNew.daysLeft) + '</em></div>' +
        '<b>' + up.nextNew.dateStr + '</b></button>' : '') +
      (up.nextTerm ? '<button type="button" class="snc-up-chip" data-astro-date="' + up.nextTerm.dateStr + '">' +
        '<div class="snc-up-chip-top"><span>' + (zh ? up.nextTerm.zh : up.nextTerm.en) + '</span><em>' + fmtDays(up.nextTerm.daysLeft) + '</em></div>' +
        '<b>' + up.nextTerm.dateStr + '</b></button>' : '') +
    '</div>';

    // 当日占卜历史联动条（snc.oracle.history.v1）
    var oracleDayHtml = '';
    if (dayOracleRecs.length) {
      var activeRec = dayOracleRecs.filter(function (r) { return r.id === state.oraclePreviewId; })[0] || null;
      oracleDayHtml =
        '<div class="snc-astro-ora">' +
          '<div class="snc-astro-ora-hd">' +
            '<span>✦ ' + escHtml(TT('astro.oracleDayTitle', zh ? '当日启占签录' : 'Oracle Records on This Day')) + '</span>' +
            '<em>' + dayOracleRecs.length + '</em>' +
          '</div>' +
          '<div class="snc-astro-ora-pills">' +
            dayOracleRecs.slice(0, 4).map(function (r) {
              var on = r.id === state.oraclePreviewId;
              return '<button type="button" class="snc-ora-pill' + (on ? ' is-on' : '') + '" data-astro-ora-id="' + escHtml(r.id) + '">' +
                escHtml(r.title + (r.orientation ? (' · ' + r.orientation) : '')) +
              '</button>';
            }).join('') +
          '</div>' +
          (activeRec ? (
            '<div class="snc-astro-ora-slip">' +
              '<div class="snc-astro-ora-q">' + escHtml(activeRec.question || TT('astro.oracleNoQ', zh ? '静心随缘启占' : 'Open contemplation')) + '</div>' +
              (activeRec.verse ? '<div class="snc-astro-ora-v">' + escHtml(activeRec.verse) + '</div>' : '') +
              (activeRec.aiReading ? '<div class="snc-astro-ora-ai">' + escHtml(activeRec.aiReading.slice(0, 140) + (activeRec.aiReading.length > 140 ? '…' : '')) + '</div>' : '') +
            '</div>'
          ) : '') +
        '</div>';
    }

    var planetChipsHtml = '<div class="snc-planet-chips">' +
      snap.bodies.map(function (b) {
        return '<button type="button" class="snc-planet-chip' + (b.key === focus.key ? ' is-on' : '') + '" data-astro-body="' + b.key + '">' +
          '<i class="snc-planet-dot" style="background:' + (b.key === focus.key ? 'var(--astro-gold-hi)' : b.color) + '"></i>' +
          '<span>' + b.sym + ' ' + planetLabel(b) + '</span>' +
        '</button>';
      }).join('') +
    '</div>';

    var elongTxt = focus.key === 'sun'
      ? (zh ? ('当前节气「' + snap.solarTerm.zh + '」') : ('Solar term: ' + snap.solarTerm.en))
      : (zh ? ('<span class="snc-nowrap">距日角 ' + focus.elongDeg + '°（' + (focus.elongSide === 'E' ? '日东' : '日西') + '）。</span>')
            : ('<span class="snc-nowrap">Elongation ' + focus.elongDeg + '° ' + focus.elongSide + '.</span>'));

    var readDesc = zh
      ? (escHtml(focus.kindZh + ' · ' + focus.periodZh + '。地心黄经 ' + focus.lon.toFixed(1) + '°，') + elongTxt)
      : (escHtml(focus.kindEn + ' · ' + focus.periodEn + '. Ecliptic lon ' + focus.lon.toFixed(1) + '°, ') + elongTxt);

    var locPopHtml = state.locOpen ? (
      '<div class="snc-loc-pop">' +
        '<div class="snc-loc-pop-hd">' +
          '<b>' + TT('astro.locTitle', zh ? '选择城市或经纬度' : 'Location & Coordinates') + '</b>' +
          '<button type="button" class="snc-dayarc-sync' + (state.locBusy ? ' is-busy' : '') + '" data-astro-ip-locate="1">' +
            '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>' +
            '<span>' + (state.locBusy ? (zh ? '定位中…' : 'Locating…') : TT('astro.autoLocate', zh ? '一键 IP 定位' : 'IP Locate')) + '</span>' +
          '</button>' +
        '</div>' +
        '<input type="search" id="sncLocSearch" class="snc-loc-search" value="' + escHtml(state.locQuery) + '" placeholder="' + escHtml(TT('astro.locPh', zh ? '搜索城市（如 上海 / 成都 / Tokyo）…' : 'Search city (Beijing, Tokyo)…')) + '" />' +
        '<div class="snc-loc-grid" id="sncLocGrid">' + buildCityButtonsHtml() + '</div>' +
        '<div class="snc-loc-custom">' +
          '<input type="number" step="0.01" id="sncLocLat" value="' + state.loc.lat + '" placeholder="Lat" aria-label="Latitude"/>' +
          '<input type="number" step="0.01" id="sncLocLon" value="' + state.loc.lon + '" placeholder="Lon" aria-label="Longitude"/>' +
          '<button type="button" data-astro-coord-apply="1">' + (zh ? '应用' : 'Set') + '</button>' +
        '</div>' +
      '</div>'
    ) : '';

    var dayHours = dn.daylightMin != null
      ? (Math.floor(dn.daylightMin / 60) + (zh ? '时' : 'h ') + pad2(dn.daylightMin % 60) + (zh ? '分' : 'm'))
      : '--';

    // 农历与六曜/九星微信息行（已加载 lunar.min.js 时呈现）
    var almanacLine = '';
    if (almanac && almanac.hasLunar) {
      var rk = almanac.rokuyo;
      var jaMode = isJaLang();
      var nsBadge = (jaMode && almanac.jpNineStar && almanac.jpNineStar.day)
        ? (' · ' + almanac.jpNineStar.day.ja)
        : (jaMode && almanac.nineStar ? (' · ' + almanac.nineStar) : '');
      almanacLine =
        '<div class="snc-astro-almanac">' +
          '<span>' + escHtml(almanac.lunarLabel + ' · ' + almanac.ganZhiDay + '日' + nsBadge) + '</span>' +
          (rk ? '<em class="snc-rk-tag' + (rk.isDaian ? ' is-daian' : '') + '" title="' + escHtml(rokuyoHint(rk)) + '">' + escHtml(TT('astro.rokuyo', (zh || jaMode) ? '六曜' : 'Rokuyō') + ' · ' + rokuyoLabel(rk)) + '</em>' : '') +
        '</div>';
    }

    dom.dlg.innerHTML =
      '<div class="snc-astro-hd">' +
        '<div class="snc-astro-hd-l">' +
          '<h2 id="sncAstroTitle">' + TT('astro.title', zh ? '实时月相与今日天象' : 'Moon & Daily Sky') + '</h2>' +
          '<div class="snc-astro-tabs" role="tablist">' +
            '<button type="button" role="tab" class="snc-astro-tab' + (state.tab === 'calendar' ? ' is-on' : '') + '" data-astro-tab="calendar">' +
              TT('astro.tabCal', zh ? '月相月历' : 'Moon Calendar') +
            '</button>' +
            '<button type="button" role="tab" class="snc-astro-tab' + (state.tab === 'wheel' ? ' is-on' : '') + '" data-astro-tab="wheel">' +
              TT('astro.tabWheel', zh ? '极简星盘' : 'Simple Sky Wheel') +
            '</button>' +
          '</div>' +
        '</div>' +
        '<div class="snc-astro-hd-r">' +
          '<button type="button" class="snc-astro-navbtn" data-astro-nav="prev" aria-label="Previous month">‹</button>' +
          '<input type="date" id="sncAstroDatePick" class="snc-astro-datepick" value="' + dsSel + '" min="1900-01-01" max="2100-12-31" title="' + TT('astro.jumpDate', zh ? '选择任意日期或生日时间穿梭' : 'Jump to any date or birthday') + '"/>' +
          '<button type="button" class="snc-astro-navbtn" data-astro-nav="next" aria-label="Next month">›</button>' +
          '<button type="button" class="snc-astro-navbtn" data-astro-nav="today">' + TT('astro.today', zh ? '今天' : 'Today') + '</button>' +
          '<button type="button" class="snc-astro-navbtn' + (state.locOpen ? ' is-on' : '') + '" data-astro-loc-toggle="1" title="' + TT('astro.locTitle', zh ? '选择城市或经纬度' : 'Location') + '">' +
            '<svg viewBox="0 0 24 24"><path d="M12 21s-6-5.2-6-10a6 6 0 1112 0c0 4.8-6 10-6 10z"/><circle cx="12" cy="11" r="2.2"/></svg>' +
            '<span>' + escHtml(locName(state.loc)) + '</span>' +
          '</button>' +
          '<button type="button" class="snc-astro-navbtn snc-eclipse-btn" data-astro-realm="1" title="' + escHtml(TT('astro.eclipseToggle', zh ? '日蚀切换昼/夜' : 'Eclipse Day/Night toggle')) + '" aria-label="' + escHtml(TT('astro.eclipseToggle', zh ? '日蚀切换昼/夜' : 'Eclipse Day/Night toggle')) + '">' +
            (isSurface
              ? '<svg viewBox="0 0 24 24"><path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z"/></svg>'
              : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>') +
          '</button>' +
          '<button type="button" class="snc-astro-close" data-astro-close="1" aria-label="Close">×</button>' +
        '</div>' +
      '</div>' +
      locPopHtml +
      '<div class="snc-astro-body' + (state.tab === 'calendar' && state.calMode === 'dial' ? ' is-dial-pinned' : '') + '">' +
        '<div class="snc-astro-main">' + leftViewHtml + upcomingHtml + '</div>' +
        '<aside class="snc-astro-side snc-folio-card">' +
          '<span class="snc-folio-star tl" aria-hidden="true">✦</span>' +
          '<span class="snc-folio-star tr" aria-hidden="true">✦</span>' +
          '<span class="snc-folio-star bl" aria-hidden="true">✦</span>' +
          '<span class="snc-folio-star br" aria-hidden="true">✦</span>' +
          '<div class="snc-astro-hero is-developing" data-seq="' + state.stampSeq + '">' +
            '<div class="snc-astro-hero-moon">' + astro.renderMoonSVG(m.phase, { size: 64, glow: true, style: 'engraved' }) + '</div>' +
            '<div class="snc-astro-hero-info">' +
              '<b>' + phaseLabel(m) + '</b>' +
              '<span>' + dsSel + ' · ' + TT('astro.illum', zh ? '光照面' : 'Lit') + ' ' + m.illuminationPct + '%</span>' +
              '<span>' + TT('astro.age', zh ? '月龄' : 'Lunar age') + ' ' + m.ageDays + (zh ? ' 日' : ' d') + ' · ' + (zh ? snap.solarTerm.zh : snap.solarTerm.en) + '</span>' +
              almanacLine +
            '</div>' +
            renderPostmarkSVG(dsSel, m, almanac, state.loc) +
          '</div>' +
          oracleDayHtml +
          '<div class="snc-dayarc-card">' +
            '<div class="snc-dayarc-hd">' +
              '<b>' + TT('astro.dayArcTitle', zh ? '昼夜弧线 · 日月升落' : '24h Day/Night & Rise/Set') + '</b>' +
              '<button type="button" class="snc-dayarc-sync' + (state.syncBusy ? ' is-busy' : '') + '" data-astro-sync="1" title="' + TT('astro.syncTip', zh ? '手动请求公开天文源（Open-Meteo）校准日出日落' : 'Manually calibrate via Open-Meteo public API') + '">' +
                '<svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 11-2.6-6.4M21 3v6h-6"/></svg>' +
                '<span>' + (state.syncBusy ? (zh ? '校准中…' : 'Syncing…') : TT('astro.syncBtn', zh ? '联网校准' : 'Calibrate')) + '</span>' +
              '</button>' +
            '</div>' +
            renderDayArcSVG(dn) +
            '<div class="snc-dayarc-grid">' +
              '<div class="snc-dayarc-kv"><span>' + TT('astro.sunRS', zh ? '日出/日落' : 'Sun R/S') + '</span><b>' + dn.sunrise + ' / ' + dn.sunset + '</b></div>' +
              '<div class="snc-dayarc-kv"><span>' + TT('astro.moonRS', zh ? '月出/月落' : 'Moon R/S') + '</span><b>' + dn.moonrise + ' / ' + dn.moonset + '</b></div>' +
              '<div class="snc-dayarc-kv"><span>' + TT('astro.golden', zh ? '黄金时刻' : 'Golden Hr') + '</span><b>' + dn.goldenEve + '</b></div>' +
              '<div class="snc-dayarc-kv"><span>' + TT('astro.blue', zh ? '蓝调时刻' : 'Blue Hr') + '</span><b>' + dn.blueEve + '</b></div>' +
            '</div>' +
            '<div class="snc-dayarc-src">' +
              '<span>' + srcLabel + '</span>' +
              '<span>' + TT('astro.dayLen', zh ? '昼长' : 'Day') + ' ' + dayHours + '</span>' +
            '</div>' +
          '</div>' +
          planetChipsHtml +
          '<div class="snc-astro-read" data-wg-guard="1">' +
            '<div class="snc-astro-read-hd"><b>' + focus.sym + ' ' + planetLabel(focus) + ' · ' + signLabel(focus.sign) + '</b><span>' + focus.sign.degText + '</span></div>' +
            '<p>' + readDesc + '</p>' +
          '</div>' +
          '<div class="snc-astro-actions">' +
            '<button type="button" class="snc-astro-btn-sec snc-astro-copy-wide" data-astro-copy="1">' +
              (state.copyOk
                ? '<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg><span>' + TT('astro.copied', zh ? '已复制今日天象记录' : 'Sky record copied') + '</span>'
                : '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"/></svg><span>' + TT('astro.copySummary', zh ? '复制今日天象记录' : 'Copy sky record') + '</span>') +
            '</button>' +
          '</div>' +
        '</aside>' +
      '</div>';

    syncWatchTimer();
  }

  function copySkySummary() {
    var astro = global.SNC_ASTRO;
    if (!astro) return;
    var text = astro.formatSkySummary(state.selectedDate, isZhLang(), state.loc);
    var done = function () {
      state.copyOk = true;
      renderModal();
      setTimeout(function () {
        state.copyOk = false;
        if (state.open) renderModal();
      }, 1500);
      toastNotify(TT('astro.copied', isZhLang() ? '已复制今日天象记录' : 'Sky record copied'));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
    } else {
      fallbackCopy(text);
      done();
    }
  }

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (_) {}
  }

  function open(defaultTab) {
    if (defaultTab === 'calendar' || defaultTab === 'wheel') state.tab = defaultTab;
    var now = state.selectedDate || new Date();
    state.viewYear = now.getFullYear();
    state.viewMonth = now.getMonth();
    state.copyOk = false;
    state.locOpen = false;
    state.morphDir = '';
    state.stampSeq += 1;
    ensureLunarLoaded();
    var dom = ensureModalDOM();
    renderModal();
    dom.scrim.hidden = false;
    dom.dlg.hidden = false;
    state.open = true;
    syncWatchTimer();
    var btn = document.getElementById('sncMoonBtn');
    if (btn) btn.setAttribute('aria-expanded', 'true');
  }

  function close() {
    var scrim = document.getElementById('sncAstroScrim');
    var dlg = document.getElementById('sncAstroDlg');
    if (scrim) scrim.hidden = true;
    if (dlg) dlg.hidden = true;
    state.open = false;
    state.locOpen = false;
    syncWatchTimer();
    var btn = document.getElementById('sncMoonBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function init() {
    loadPrefs();
    var now = new Date();
    state.viewYear = now.getFullYear();
    state.viewMonth = now.getMonth();
    state.selectedDate = now;
    updateTopButton();

    var btn = document.getElementById('sncMoonBtn');
    if (btn && !btn._astroBound) {
      btn._astroBound = true;
      btn.addEventListener('click', function () {
        if (state.open) close();
        else open();
      });
    }
    global.setInterval(updateTopButton, 15 * 60 * 1000);
  }

  global.SNC_ASTRO_UI = {
    open: open,
    close: close,
    refresh: function () { updateTopButton(); if (state.open) renderModal(); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})(window);
