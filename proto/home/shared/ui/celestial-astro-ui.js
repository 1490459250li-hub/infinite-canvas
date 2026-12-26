/* ==========================================================================
 * 《无限画布》实时月相 + 极简星盘 + A/B 天象倒计时与 24h 昼夜弧线控制器
 * File   : celestial-astro-ui.js
 * Policy : 100% Offline Instant Math · Network Calibration/Locate ONLY on Manual Click
 * Depends: window.SNC_ASTRO (celestial-astro.js)
 * Global : window.SNC_ASTRO_UI
 * ========================================================================== */
(function (global) {
  'use strict';

  var LS_LOC = 'snc.astro.loc.v1';
  var WEEKDAYS_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var WEEKDAYS_ZH = ['日', '一', '二', '三', '四', '五', '六'];

  var state = {
    open: false,
    tab: 'calendar',       // 'calendar' | 'wheel'
    viewYear: 2026,
    viewMonth: 0,
    selectedDate: new Date(),
    selectedBody: 'moon',
    copyOk: false,
    locOpen: false,
    locQuery: '',
    locBusy: false,
    syncBusy: false,
    loc: null,             // { zh, en, lat, lon, tz }
    calibCache: {}         // key: 'lat,lon,YYYY-MM-DD' -> { source, sunrise, sunset, cloudCover, daylightMin }
  };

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

  function locName(loc) {
    if (!loc) return isZhLang() ? '北京' : 'Beijing';
    return isZhLang() ? (loc.zh || loc.en || '自定义') : (loc.en || loc.zh || 'Custom');
  }

  function loadLocation() {
    var astro = global.SNC_ASTRO;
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

  /* ── 渲染 24 小时昼夜光弧 SVG（离线秒算 + 手动公开源校准） ─────────────── */
  function renderDayArcSVG(dn) {
    var W = 320, H = 68, yHor = 40;
    var sr = dn.sunriseMin != null ? dn.sunriseMin : 390;
    var ss = dn.sunsetMin != null ? dn.sunsetMin : 1050;
    var noon = (sr + ss) * 0.5;
    var xOf = function (min) { return 10 + (Math.max(0, Math.min(1440, min)) / 1440) * (W - 20); };

    // 构造平滑 24h 日照正弦弧线
    var pts = [];
    var halfDay = Math.max(60, (ss - sr) * 0.5);
    for (var i = 0; i <= 48; i++) {
      var m = (i / 48) * 1440;
      var x = xOf(m);
      var y;
      if (m >= sr && m <= ss) {
        var u = (m - sr) / (ss - sr);
        y = yHor - Math.sin(u * Math.PI) * 28;
      } else {
        var dist = m < sr ? (sr - m) : (m - ss);
        var nightHalf = Math.max(60, (1440 - (ss - sr)) * 0.5);
        var v = Math.min(1, dist / nightHalf);
        y = yHor + Math.sin(v * Math.PI * 0.5) * 18;
      }
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }

    var xSr = xOf(sr), xSs = xOf(ss), xNoon = xOf(noon);
    var xNow = xOf(dn.nowMin);
    var yNow;
    if (dn.nowMin >= sr && dn.nowMin <= ss) {
      yNow = yHor - Math.sin(((dn.nowMin - sr) / Math.max(1, ss - sr)) * Math.PI) * 28;
    } else {
      var dN = dn.nowMin < sr ? (sr - dn.nowMin) : (dn.nowMin - ss);
      var nh = Math.max(60, (1440 - (ss - sr)) * 0.5);
      yNow = yHor + Math.sin(Math.min(1, dN / nh) * Math.PI * 0.5) * 18;
    }

    // 日出到日落的浅色日间弧填充
    var dayPts = [xSr.toFixed(1) + ',' + yHor];
    for (var k = 0; k <= 24; k++) {
      var uu = k / 24;
      var xm = xOf(sr + uu * (ss - sr));
      var ym = yHor - Math.sin(uu * Math.PI) * 28;
      dayPts.push(xm.toFixed(1) + ',' + ym.toFixed(1));
    }
    dayPts.push(xSs.toFixed(1) + ',' + yHor);

    return '<svg class="snc-dayarc-svg" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' +
      '<defs><linearGradient id="sncDayFill" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="var(--accent-bright, var(--accent))" stop-opacity="0.32"/>' +
        '<stop offset="100%" stop-color="var(--accent)" stop-opacity="0.02"/>' +
      '</linearGradient></defs>' +
      '<polygon points="' + dayPts.join(' ') + '" fill="url(#sncDayFill)"/>' +
      '<line x1="10" y1="' + yHor + '" x2="' + (W - 10) + '" y2="' + yHor + '" stroke="var(--line2)" stroke-width="1" stroke-dasharray="3 3"/>' +
      '<polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--accent-strong, var(--accent))" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + xSr.toFixed(1) + '" cy="' + yHor + '" r="2.6" fill="var(--inkStrong)"/>' +
      '<circle cx="' + xSs.toFixed(1) + '" cy="' + yHor + '" r="2.6" fill="var(--inkStrong)"/>' +
      (dn.isToday
        ? '<circle cx="' + xNow.toFixed(1) + '" cy="' + yNow.toFixed(1) + '" r="6" fill="var(--accent-bright, var(--accent))" opacity="0.26"/>' +
          '<circle cx="' + xNow.toFixed(1) + '" cy="' + yNow.toFixed(1) + '" r="3.4" fill="var(--inkStrong)" stroke="var(--accent-strong, var(--accent))" stroke-width="1.4"/>'
        : '') +
      '<text x="' + xSr.toFixed(1) + '" y="62" text-anchor="middle" font-size="9.5" fill="var(--muted)">' + dn.sunrise + '</text>' +
      '<text x="' + xNoon.toFixed(1) + '" y="10" text-anchor="middle" font-size="9" fill="var(--muted)">12:00</text>' +
      '<text x="' + xSs.toFixed(1) + '" y="62" text-anchor="middle" font-size="9.5" fill="var(--muted)">' + dn.sunset + '</text>' +
    '</svg>';
  }

  /* ── 渲染极简双圈 SVG 星盘 ─────────────────────────────────────────────── */
  function renderWheelSVG(snap) {
    var cx = 200, cy = 200;
    var rOut = 178, rSign = 148, rMid = 114, rIn = 46;
    var parts = [];
    parts.push('<svg class="snc-wheel-svg" viewBox="0 0 400 400" role="img" aria-label="Astrolabe">');
    parts.push('<defs><radialGradient id="sncWheelBg" cx="50%" cy="46%" r="54%">' +
      '<stop offset="0%" stop-color="var(--accent-wash, rgba(124,196,250,0.08))"/>' +
      '<stop offset="100%" stop-color="transparent"/>' +
      '</radialGradient></defs>');
    parts.push('<circle cx="200" cy="200" r="' + rOut + '" fill="url(#sncWheelBg)" stroke="var(--line2)" stroke-width="1.2"/>');
    parts.push('<circle cx="200" cy="200" r="' + rSign + '" fill="none" stroke="var(--line)" stroke-width="1"/>');
    parts.push('<circle cx="200" cy="200" r="' + rMid + '" fill="none" stroke="var(--line)" stroke-width="0.9" stroke-dasharray="3 4"/>');
    parts.push('<circle cx="200" cy="200" r="' + rIn + '" fill="color-mix(in srgb, var(--panel) 84%, transparent)" stroke="var(--line2)" stroke-width="1"/>');

    var signs = global.SNC_ASTRO.SIGNS;
    for (var i = 0; i < 12; i++) {
      var a0 = (i * 30 - 90) * Math.PI / 180;
      parts.push('<line x1="' + (cx + Math.cos(a0) * rSign).toFixed(1) + '" y1="' + (cy + Math.sin(a0) * rSign).toFixed(1) +
        '" x2="' + (cx + Math.cos(a0) * rOut).toFixed(1) + '" y2="' + (cy + Math.sin(a0) * rOut).toFixed(1) + '" stroke="var(--line)" stroke-width="1"/>');
      var am = ((i * 30 + 15) - 90) * Math.PI / 180;
      parts.push('<text x="' + (cx + Math.cos(am) * ((rOut + rSign) * 0.5)).toFixed(1) +
        '" y="' + (cy + Math.sin(am) * ((rOut + rSign) * 0.5) + 5).toFixed(1) + '" text-anchor="middle" font-size="13.5" fill="var(--ink3)">' + signs[i].sym + '</text>');
    }

    var placed = snap.bodies.map(function (b) { return { b: b, lon: b.lon, r: rMid }; });
    placed.sort(function (a, b) { return a.lon - b.lon; });
    for (var j = 1; j < placed.length; j++) {
      if (Math.abs(placed[j].lon - placed[j - 1].lon) < 15) {
        placed[j].r = placed[j - 1].r === rMid ? rMid - 24 : rMid;
      }
    }

    placed.forEach(function (item) {
      var b = item.b;
      var rad = (b.lon - 90) * Math.PI / 180;
      var px = cx + Math.cos(rad) * item.r;
      var py = cy + Math.sin(rad) * item.r;
      var ex = cx + Math.cos(rad) * rSign;
      var ey = cy + Math.sin(rad) * rSign;
      var hot = b.key === state.selectedBody;
      var strokeCol = hot ? 'var(--accent-strong, var(--accent))' : b.color;

      parts.push('<line x1="' + px.toFixed(1) + '" y1="' + py.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '" stroke="' + (hot ? strokeCol : 'var(--line2)') + '" stroke-width="' + (hot ? '1.6' : '0.85') + '" opacity="' + (hot ? '0.92' : '0.45') + '"/>');
      parts.push('<g class="snc-wheel-planet" data-astro-body="' + b.key + '">');
      if (hot) parts.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="18" fill="var(--accent-wash, rgba(124,196,250,0.18))"/>');
      parts.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="' + (hot ? 13 : 11) + '" fill="var(--panel)" stroke="' + strokeCol + '" stroke-width="' + (hot ? '2' : '1.3') + '"/>');
      parts.push('<text x="' + px.toFixed(1) + '" y="' + (py + 4.5).toFixed(1) + '" text-anchor="middle" font-size="13" fill="' + strokeCol + '">' + b.sym + '</text>');
      parts.push('</g>');
    });

    parts.push('<foreignObject x="168" y="168" width="64" height="64">' +
      '<div xmlns="http://www.w3.org/1999/xhtml" style="width:64px;height:64px;display:grid;place-items:center;">' +
      global.SNC_ASTRO.renderMoonSVG(snap.moon.phase, { size: 54, glow: true }) +
      '</div></foreignObject>');
    parts.push('</svg>');
    return parts.join('');
  }

  /* ── 手动点击才触发：公开天文源校准（Open-Meteo / Sunrise-Sunset） ──── */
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
      // file:// 预览页支持直接手动请求公开免 Key 源 Open-Meteo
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

  /* ── 渲染模态框主体 ────────────────────────────────────────────────────── */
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
          state.selectedDate = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0);
          state.viewYear = state.selectedDate.getFullYear();
          state.viewMonth = state.selectedDate.getMonth();
          renderModal();
        }
      }
    });

    dlg.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target : null;
      if (!t) return;
      if (t.closest('[data-astro-close]')) { close(); return; }
      var tabBtn = t.closest('[data-astro-tab]');
      if (tabBtn) {
        state.tab = tabBtn.getAttribute('data-astro-tab');
        renderModal();
        return;
      }
      var nav = t.closest('[data-astro-nav]');
      if (nav) {
        var dir = nav.getAttribute('data-astro-nav');
        if (dir === 'prev') {
          state.viewMonth -= 1;
          if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear -= 1; }
        } else if (dir === 'next') {
          state.viewMonth += 1;
          if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear += 1; }
        } else if (dir === 'today') {
          var now = new Date();
          state.viewYear = now.getFullYear();
          state.viewMonth = now.getMonth();
          state.selectedDate = now;
        }
        renderModal();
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
        state.selectedDate = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]), 12, 0, 0);
        state.viewYear = state.selectedDate.getFullYear();
        state.viewMonth = state.selectedDate.getMonth();
        renderModal();
        return;
      }
      var bodyEl = t.closest('[data-astro-body]');
      if (bodyEl) {
        state.selectedBody = bodyEl.getAttribute('data-astro-body');
        renderModal();
        return;
      }
      if (t.closest('[data-astro-copy]')) {
        copySkySummary();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.open) {
        if (state.locOpen) { state.locOpen = false; renderModal(); }
        else close();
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

  function renderModal() {
    var astro = global.SNC_ASTRO;
    if (!astro) return;
    if (!state.loc) loadLocation();
    var dom = ensureModalDOM();
    var zh = isZhLang();
    var snap = astro.getSolarSystemSnapshot(state.selectedDate);
    var up = astro.getUpcomingEvents(state.selectedDate);
    var dn = astro.getDayNightTimes(state.selectedDate, state.loc.lat, state.loc.lon, state.loc.tz);
    var dsSel = fmtDate(state.selectedDate);

    // 若用户曾手动点击校准过该日期+坐标，叠加公开源校准值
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

    var leftViewHtml = '';
    if (state.tab === 'calendar') {
      var cal = astro.getMonthCalendar(state.viewYear, state.viewMonth);
      var wds = zh ? WEEKDAYS_ZH : WEEKDAYS_EN;
      leftViewHtml =
        '<div class="snc-cal-card">' +
          '<div class="snc-cal-wds">' + wds.map(function (w) { return '<span>' + w + '</span>'; }).join('') + '</div>' +
          '<div class="snc-cal-grid">' +
            cal.cells.map(function (c) {
              var ds = fmtDate(c.date);
              var cls = 'snc-cal-cell' + (c.inMonth ? '' : ' is-out') + (c.isToday ? ' is-today' : '') + (ds === dsSel ? ' is-sel' : '');
              return '<button type="button" class="' + cls + '" data-astro-date="' + ds + '" title="' +
                ds + ' · ' + phaseLabel(c.moon) + ' (' + c.moon.illuminationPct + '%)">' +
                '<span class="snc-cal-day">' + c.day + '</span>' +
                astro.renderMoonSVG(c.moon.phase, { size: 22, glow: c.inMonth }) +
              '</button>';
            }).join('') +
          '</div>' +
        '</div>';
    } else {
      leftViewHtml =
        '<div class="snc-wheel-card">' +
          renderWheelSVG(snap) +
          '<div class="snc-wheel-tip">' +
            TT('astro.wheelTip', zh ? '点击任意星体查看精确黄经、距日角与轨道周期' : 'Click any planet to inspect ecliptic longitude, elongation & orbit') +
          '</div>' +
        '</div>';
    }

    // 方案 A：未来关键天象倒计时 3 联条（点击即穿越）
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

    var planetChipsHtml = '<div class="snc-planet-chips">' +
      snap.bodies.map(function (b) {
        return '<button type="button" class="snc-planet-chip' + (b.key === focus.key ? ' is-on' : '') + '" data-astro-body="' + b.key + '">' +
          '<i class="snc-planet-dot" style="background:' + (b.key === focus.key ? 'var(--accent-strong, var(--accent))' : b.color) + '"></i>' +
          '<span>' + b.sym + ' ' + planetLabel(b) + '</span>' +
        '</button>';
      }).join('') +
    '</div>';

    var elongTxt = focus.key === 'sun'
      ? (zh ? ('当前节气「' + snap.solarTerm.zh + '」') : ('Solar term: ' + snap.solarTerm.en))
      : (zh ? ('距日角 ' + focus.elongDeg + '°（' + (focus.elongSide === 'E' ? '日东' : '日西') + '）')
            : ('Elongation ' + focus.elongDeg + '° ' + focus.elongSide));

    var readDesc = zh
      ? (focus.kindZh + ' · ' + focus.periodZh + '。地心黄经 ' + focus.lon.toFixed(1) + '°，' + elongTxt + '。')
      : (focus.kindEn + ' · ' + focus.periodEn + '. Ecliptic lon ' + focus.lon.toFixed(1) + '°, ' + elongTxt + '.');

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
          '<button type="button" class="snc-astro-close" data-astro-close="1" aria-label="Close">×</button>' +
        '</div>' +
      '</div>' +
      locPopHtml +
      '<div class="snc-astro-body">' +
        '<div class="snc-astro-main">' + leftViewHtml + upcomingHtml + '</div>' +
        '<aside class="snc-astro-side">' +
          '<div class="snc-astro-hero">' +
            '<div class="snc-astro-hero-moon">' + astro.renderMoonSVG(m.phase, { size: 56, glow: true }) + '</div>' +
            '<div class="snc-astro-hero-info">' +
              '<b>' + phaseLabel(m) + '</b>' +
              '<span>' + dsSel + ' · ' + TT('astro.illum', zh ? '光照面' : 'Lit') + ' ' + m.illuminationPct + '%</span>' +
              '<span>' + TT('astro.age', zh ? '月龄' : 'Lunar age') + ' ' + m.ageDays + (zh ? ' 日' : ' d') + ' · ' + (zh ? snap.solarTerm.zh : snap.solarTerm.en) + '</span>' +
            '</div>' +
          '</div>' +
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
    var dom = ensureModalDOM();
    renderModal();
    dom.scrim.hidden = false;
    dom.dlg.hidden = false;
    state.open = true;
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
    var btn = document.getElementById('sncMoonBtn');
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function init() {
    loadLocation();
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
