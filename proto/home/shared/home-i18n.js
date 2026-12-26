/* Offline shared i18n controller for both flagship homepages (Astral & Tiangong).
 * Zero external deps. Language source of truth is localStorage['snc.lang'] (shared with
 * the canvas host); ?lang= is only a first-boot fallback.
 *
 * v3.13.1 · 修复「设置里切回中文，主页仍是英文」：
 *   主页是画布里的 iframe，启动时 URL 带着当时的 ?lang=en-US。以前 apply() 无参调用时
 *   总是先读 URL 里的 ?lang=，于是宿主通过 bridge 切到中文后，只要主页内部再触发一次
 *   apply()（切昼夜、切频道、星历刷新…），语言就被 URL 里的旧值拽回英文。
 *   现在：运行期以已生效的 _current 为准；首次启动先读 localStorage，再读 URL。
 *
 * v3.15 · 方案 B（语义 key + 模板）：
 *   - 所有文案迁到 shared/ui/i18n/home.<locale>.js（window.SNC_HOME_UI_I18N），页面用
 *     data-i18n / data-i18n-title / data-i18n-aria / data-i18n-ph 挂 key，JS 用 H(key) 取词。
 *   - 删除按中文原文兜底的 applyStaticResidue / SNC_ATTR_EN / SNC_PALETTE_EN / SNC_TEXT_EN。
 *   - 回退：当前语种 →（繁中先回退 zh-CN）→ en-US → zh-CN → key 本身。
 */
(function () {
  'use strict';

  var LS_KEY = 'snc.lang';
  var _current = '';
  var _applying = false;
  var _observer = null;

  function normalizeLang(raw) {
    var c = String(raw || '').trim().replace(/_/g, '-');
    if (!c) return '';
    var low = c.toLowerCase();
    if (low === 'zh' || low === 'zh-cn' || low === 'zh-hans' || low === 'zh-sg') return 'zh-CN';
    if (low === 'zh-tw' || low === 'zh-hk' || low === 'zh-mo' || low === 'zh-hant') return 'zh-TW';
    if (low === 'en' || low.indexOf('en-') === 0) return 'en-US';
    if (low === 'ja' || low.indexOf('ja-') === 0) return 'ja-JP';
    if (low === 'ko' || low.indexOf('ko-') === 0) return 'ko-KR';
    if (low === 'fr' || low.indexOf('fr-') === 0) return 'fr-FR';
    if (low === 'de' || low.indexOf('de-') === 0) return 'de-DE';
    if (low === 'es' || low.indexOf('es-') === 0) return 'es-ES';
    return c;
  }

  function resolveLang(explicit) {
    if (explicit && typeof explicit === 'string') {
      var e = normalizeLang(explicit);
      if (e) return e;
    }
    /* 已经生效过的语言优先：URL 里的旧 ?lang= 不能把运行期切换覆盖回去 */
    if (_current) return _current;
    var code = '';
    try {
      code = normalizeLang(localStorage.getItem(LS_KEY));
    } catch (_e) {}
    if (!code) {
      try {
        code = normalizeLang(new URLSearchParams(window.location.search).get('lang'));
      } catch (_e) {}
    }
    if (!code) code = 'en-US';
    return code;
  }

  function getLangMode(code) {
    var c = normalizeLang(code || _current || resolveLang()).toLowerCase();
    if (c === 'zh-tw') return 'tw';
    if (c.indexOf('zh-') === 0) return 'zh';
    if (c.indexOf('ja-') === 0) return 'ja';
    if (c.indexOf('ko-') === 0) return 'ko';
    if (c.indexOf('fr-') === 0) return 'fr';
    if (c.indexOf('de-') === 0) return 'de';
    if (c.indexOf('es-') === 0) return 'es';
    return 'en';
  }
  /* v3.14 · P3 · 三态：只有 zh / tw 算中文；ja / ko / fr / de / es 走各自词典，缺键回退英文 */
  function isZh(code) {
    var m = getLangMode(code);
    return m === 'zh' || m === 'tw';
  }

  /* ---------------- 词典与 H() ---------------- */
  function dictOf(loc) {
    var pack = (typeof window !== 'undefined' && window.SNC_HOME_UI_I18N) || {};
    return pack[loc] || null;
  }
  /* H(key[, vars])：语义 key 取词。当前语种 →（繁中先 zh-CN）→ en-US → zh-CN → key */
  function H(key, vars) {
    var cur = normalizeLang(_current || resolveLang());
    var chain = cur === 'zh-TW' ? ['zh-TW', 'zh-CN', 'en-US'] : [cur, 'en-US', 'zh-CN'];
    var val;
    for (var i = 0; i < chain.length; i++) {
      var d = dictOf(chain[i]);
      if (d && d[key] != null) { val = d[key]; break; }
    }
    if (val == null) return key;
    if (vars && typeof val === 'string' && val.indexOf('{') >= 0) {
      val = val.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? String(vars[k]) : m; });
    }
    return val;
  }

  function setText(el, val) {
    if (el && typeof val === 'string' && el.textContent !== val) {
      el.textContent = val;
    }
  }

  function setAttr(el, name, val) {
    if (el && typeof val === 'string' && el.getAttribute(name) !== val) {
      el.setAttribute(name, val);
    }
  }

  function setHtml(el, val) {
    if (el && typeof val === 'string' && el.innerHTML !== val) {
      el.innerHTML = val;
    }
  }

  /* 静态模板：data-i18n（textContent）/ data-i18n-title / data-i18n-aria / data-i18n-ph */
  function applyKeyed(root) {
    var scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach(function (el) {
      var key = el.getAttribute('data-i18n');
      if (!key) return;
      var v = H(key);
      if (v != null && v !== key) setText(el, v);
    });
    [['data-i18n-title', 'title'], ['data-i18n-aria', 'aria-label'], ['data-i18n-ph', 'placeholder']].forEach(function (pair) {
      scope.querySelectorAll('[' + pair[0] + ']').forEach(function (el) {
        var key = el.getAttribute(pair[0]);
        if (!key) return;
        var v = H(key);
        if (v != null) setAttr(el, pair[1], v);
      });
    });
  }

  function applyAstral(zh) {
    var inner = document.body.classList.contains('inner-mode');

    setText(document.querySelector('#loader .loader-title'), H('astral.loaderTitle'));
    var ls = document.getElementById('loader-status');
    if (ls && (ls.textContent.indexOf('载入') >= 0 || ls.textContent.indexOf('Loading') >= 0)) { /* i18n-exempt: detector */
      setText(ls, H('astral.loaderStatus'));
    }

    var trig = document.getElementById('hud-realm-trigger');
    setAttr(trig, 'title', H('attr.astralRealmToggle'));
    setText(document.getElementById('hud-title'), H(inner ? 'astral.titleInner' : 'astral.titleSurf'));
    setText(document.getElementById('hud-realm-char'), H(inner ? 'astral.realmNight' : 'astral.realmDay'));
    if (!zh) {
      setText(document.getElementById('hud-realm-sub'), H(inner ? 'astral.subInner' : 'astral.subSurf'));
      var ct = document.getElementById('hud-coord-text');
      if (ct && /[\u4e00-\u9fff]/.test(ct.textContent || '')) {
        setText(ct, H(inner ? 'astral.coordInner' : 'astral.coordSurf'));
      }
      setText(document.getElementById('hud-left-rail'), H(inner ? 'astral.railInner' : 'astral.railSurf'));
      var now = new Date();
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      var dateTop = document.getElementById('hud-inner-date-top');
      if (dateTop && /[\u4e00-\u9fff]/.test(dateTop.textContent || '')) {
        setText(dateTop, wk[now.getDay()] + ' · ' + months[now.getMonth()] + ' ' + now.getDate() + ', ' + now.getFullYear());
      }
      var dateBot = document.getElementById('hud-inner-date-bot');
      if (dateBot && /[\u4e00-\u9fff]/.test(dateBot.textContent || '')) {
        setText(dateBot, H('astral.dateBot'));
      }
      var icFoot = document.getElementById('ic-foot');
      if (icFoot && /[\u4e00-\u9fff]/.test(icFoot.textContent || '')) {
        setText(icFoot, H('astral.icFoot'));
      }
    }
    setText(document.getElementById('hud-switch-whisper'), H(inner ? 'astral.whisperToSurf' : 'astral.whisperToInner'));

    var unitZh = document.querySelector('.hud-tr-unit-zh');
    if (unitZh) setText(unitZh, H('astral.unitDay'));
    var icClock = document.getElementById('hud-inner-clock');
    setAttr(icClock, 'title', H('attr.clockToggle'));
    var icZh = document.getElementById('ic-status-zh');
    if (icZh) {
      var paused = /凝|滯|HOLD|HELD|PAUSE/i.test(icZh.textContent || '');
      setText(icZh, H(paused ? 'astral.clockHold' : 'astral.clockRun'));
    }

    var enterBtn = document.getElementById('btn-enter-canvas');
    if (enterBtn) {
      setAttr(enterBtn, 'title', H('attr.enterCanvas'));
      setText(enterBtn.querySelector('span'), H('astral.enterCanvas'));
    }

    var bgmBtn = document.getElementById('btn-bgm-picker');
    setAttr(bgmBtn, 'title', H('attr.switchBgm'));
    var activeBgmEl = document.querySelector('#bgm-popover .bgm-opt.on');
    var activeBgm = activeBgmEl ? (activeBgmEl.getAttribute('data-bgm') || '1') : '1';
    if (['1', '2', '3', '0'].indexOf(activeBgm) < 0) activeBgm = '1';
    setText(document.getElementById('bgm-pill-label'), H('bgm.pill.' + activeBgm));

    setText(document.querySelector('#bgm-popover .bgm-pop-head'), H('bgm.popHead'));
    document.querySelectorAll('#bgm-popover .bgm-opt').forEach(function (opt) {
      var id = opt.getAttribute('data-bgm');
      if (['1', '2', '3', '0'].indexOf(id) < 0) return;
      setText(opt.querySelector('.bgm-opt-title'), H('bgm.opt.' + id + '.title'));
      setText(opt.querySelector('.bgm-opt-sub'), H('bgm.opt.' + id + '.sub'));
    });

    setAttr(document.getElementById('btn-toggle-audio'), 'title', H('attr.audio'));
    setAttr(document.getElementById('btn-toggle-panel'), 'title', H('attr.panel'));

    var oBtnAtt = document.getElementById('oracle-attach-btn');
    setAttr(oBtnAtt, 'title', H('attr.oracleAttach'));
    setAttr(oBtnAtt, 'aria-label', H('aria.oracleAttach'));
    setAttr(document.getElementById('oracle-input'), 'placeholder', H('ph.oracleInput'));
    var oSub = document.getElementById('oracle-submit');
    setText(oSub, H('astral.oracleBtn'));
    setAttr(oSub, 'title', H('attr.oracleSubmit'));
    var oCan = document.getElementById('oracle-to-canvas');
    setText(oCan, H('astral.oracleToCanvas'));
    setAttr(oCan, 'title', H('attr.oracleToCanvas'));

    setText(document.querySelector('#homeDropVeil .home-drop-title'), H('astral.dropTitle'));
    setText(document.querySelector('#homeDropVeil .home-drop-sub'), H('astral.dropSub'));

    document.querySelectorAll('#bottom-scale-nav .scale-nav-node').forEach(function (node) {
      var k = node.getAttribute('data-nav');
      if (!/^(map|wake|salon|audit|settings)$/.test(k || '')) return;
      var spZh = node.querySelector('.scale-nav-zh');
      var spFr = node.querySelector('.scale-nav-fr');
      if (spZh) {
        setAttr(spZh, 'data-surf', H('astral.nav.' + k + '.s'));
        setAttr(spZh, 'data-inner', H('astral.nav.' + k + '.i'));
        setText(spZh, inner ? H('astral.nav.' + k + '.i') : H('astral.nav.' + k + '.s'));
      }
      if (spFr) {
        setAttr(spFr, 'data-surf', H('astral.nav.' + k + '.fs'));
        setAttr(spFr, 'data-inner', H('astral.nav.' + k + '.fi'));
        setText(spFr, inner ? H('astral.nav.' + k + '.fi') : H('astral.nav.' + k + '.fs'));
      }
    });

    setText(document.getElementById('eph-head-title'), H('astral.ephemerisTitle'));
    var ephCols = document.querySelectorAll('#ephemeris-popover .eph-col');
    if (ephCols[0]) {
      setText(ephCols[0].querySelector('.eph-col-tag'), H('astral.ephDayTag'));
      var k0 = ephCols[0].querySelectorAll('.eph-k');
      for (var i0 = 0; i0 < k0.length && i0 < 4; i0++) setText(k0[i0], H('astral.ephDayK' + i0));
    }
    if (ephCols[1]) {
      setText(ephCols[1].querySelector('.eph-col-tag'), H('astral.ephNightTag'));
      var k1 = ephCols[1].querySelectorAll('.eph-k');
      for (var i1 = 0; i1 < k1.length && i1 < 4; i1++) setText(k1[i1], H('astral.ephNightK' + i1));
    }

    setText(document.getElementById('cdm-view-surf'), H('astral.cdmSurf'));
    setText(document.getElementById('cdm-view-inner'), H('astral.cdmInner'));
    setText(document.getElementById('cdm-prev'), H('astral.cdmPrev'));
    setText(document.getElementById('cdm-next'), H('astral.cdmNext'));
    var oriBtn = document.getElementById('cdm-ori-btn');
    if (oriBtn) {
      var isRev = /逆|Rev/i.test(oriBtn.textContent || '');
      setText(oriBtn, H(isRev ? 'astral.oriRev' : 'astral.oriUp'));
    }
    setText(document.getElementById('cdm-yao-btn'), H('astral.yaoBtn'));
    setText(document.getElementById('cdm-yao-title'), H('astral.yaoTitle'));
    setText(document.getElementById('cdm-yao-close'), H('astral.yaoClose'));

    /* 外观与展厅抽屉 */
    setText(document.getElementById('tp-title'), H('astral.tpTitle'));
    setText(document.getElementById('tp-lbl-home'), H('astral.tpHome'));
    setText(document.getElementById('tp-lbl-realm'), H('astral.tpRealm'));
    setText(document.getElementById('tp-lbl-pal-ind'), H('astral.tpPalInd'));
    setText(document.getElementById('tp-lbl-pal-mus'), H('astral.tpPalMus'));
    setText(document.getElementById('tp-lbl-bgm'), H('astral.tpBgm'));
    setText(document.getElementById('tp-lbl-card'), H('astral.tpCard'));
    document.querySelectorAll('#tuning-panel [data-home-theme]').forEach(function (b) {
      var k = b.getAttribute('data-home-theme');
      setText(b, H(k === 'tiangong' ? 'astral.themeTiangong' : 'astral.themeAstral'));
    });
    setText(document.getElementById('btn-mode-surface'), H('astral.modeDay'));
    setText(document.getElementById('btn-mode-inner'), H('astral.modeNight'));
    setText(document.getElementById('btn-render-full'), H('astral.renderFull'));
    setText(document.getElementById('btn-render-eco'), H('astral.renderEco'));
    setText(document.getElementById('btn-open-host-settings'), H('astral.openSettings'));
  }

  function tgChannelId(id) {
    return /^0[1-6]$/.test(id || '') ? id : '01';
  }

  function applyTiangong(zh, mode) {
    var chId = tgChannelId(document.body.dataset.channel);
    var realm = document.body.dataset.realm || 'surface';
    var view = document.body.dataset.view || 'lobby';
    var isInner = realm === 'inner';

    setText(document.getElementById('tg-brand-name'), H('tg.brand'));
    setText(document.getElementById('lbl-realm-char'), H(isInner ? 'tg.realmCharNight' : 'tg.realmCharDay'));
    setText(document.getElementById('lbl-surf'), H('tg.surfDay'));
    setText(document.getElementById('lbl-inner'), H('tg.surfNight'));
    setAttr(document.getElementById('btn-realm-toggle'), 'title', H('tg.realmToggleTitle'));

    setText(document.getElementById('tg-enter-canvas-lbl'), H('tg.navEnter'));
    setAttr(document.getElementById('btn-tg-enter-canvas'), 'title', H('tg.enterCanvasTitle'));
    setAttr(document.getElementById('btn-tg-audio-top'), 'title', H('tg.audioTitle'));
    setAttr(document.getElementById('btn-open-studio'), 'title', H('tg.studioTitle'));

    var tgBgmBtn = document.getElementById('btn-bgm-picker');
    if (tgBgmBtn) {
      setAttr(tgBgmBtn, 'title', H('attr.switchBgm'));
      var tgActBgm = document.querySelector('#bgm-popover .bgm-opt.on');
      var tgBgmId = tgActBgm ? (tgActBgm.getAttribute('data-bgm') || '2') : '2';
      if (['1', '2', '3', '0'].indexOf(tgBgmId) < 0) tgBgmId = '2';
      setText(document.getElementById('bgm-pill-label'), H('bgm.pill.' + tgBgmId));
      setText(document.querySelector('#bgm-popover .bgm-pop-head'), H('bgm.popHead'));
      document.querySelectorAll('#bgm-popover .bgm-opt').forEach(function (opt) {
        var id = opt.getAttribute('data-bgm');
        if (['1', '2', '3', '0'].indexOf(id) < 0) return;
        setText(opt.querySelector('.bgm-opt-title'), H('bgm.opt.' + id + '.title'));
        setText(opt.querySelector('.bgm-opt-sub'), H('bgm.opt.' + id + '.sub'));
      });
    }

    setText(document.getElementById('ch-title'), H('tg.ch.' + chId + '.title'));
    setText(document.getElementById('ch-desc'), H('tg.ch.' + chId + '.desc'));
    setText(document.getElementById('act-label'), H('tg.ch.' + chId + '.act'));

    var trsL = document.getElementById('trs-left');
    if (trsL) {
      setText(trsL, H(isInner ? 'tg.realmLabelNight' : 'tg.realmLabelDay') + ' · ' + H('tg.ch.' + chId + '.trs'));
    }

    document.querySelectorAll('#rail-items-layer .rail-item').forEach(function (btn) {
      var id = btn.dataset.id;
      if (!/^0[1-6]$/.test(id || '')) return;
      setText(btn.querySelector('span:first-child'), H('tg.ch.' + id + '.title'));
    });

    setText(document.querySelector('.alm-eyebrow-lbl'), H('tg.almEyebrow'));
    if (!zh) {
      var shEl = document.getElementById('alm-shichen');
      if (shEl && /[\u4e00-\u9fff]/.test(shEl.textContent || '')) setText(shEl, 'LOCAL');
      var gzEl = document.getElementById('alm-ganzhi');
      if (gzEl && /[\u4e00-\u9fff]/.test(gzEl.textContent || '')) {
        var dNow = new Date();
        var wks = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
        setText(gzEl, wks[dNow.getDay()] + ' · SOLAR DIAL');
      }
      var yiji = document.getElementById('alm-yiji');
      if (yiji && /[\u4e00-\u9fff]/.test(yiji.textContent || '')) {
        setHtml(yiji, '<span class="alm-tag yi">DO</span><span>Focus · Refine · Craft</span><span class="alm-yiji-gap"></span><span class="alm-tag ji">AVOID</span><span>Drift</span>');
      }
    }
    var inscS = document.querySelector('#rail-insc-surf .cn');
    if (inscS) setText(inscS, H('tg.inscSurf'));
    var inscI = document.querySelector('#rail-insc-inner .cn');
    if (inscI) setText(inscI, H('tg.inscInner'));

    setText(document.getElementById('nav-zh'), H(view === 'detail' ? 'tg.navBack' : 'tg.navEnter'));
    setText(document.getElementById('nav-en'), view === 'detail' ? 'Esc' : H('tg.navEnterEn'));

    document.querySelectorAll('#ephemeris-arc .eph-node').forEach(function (btn) {
      var ecl = btn.getAttribute('data-ecl');
      if (['270', '0', '90', '180'].indexOf(ecl) < 0) return;
      setText(btn.querySelector('span:last-child'), H('tg.eph.' + ecl));
    });

    setText(document.getElementById('portal-mode-hint'), H('tg.portalHint'));
    document.querySelectorAll('#pm-form-group [data-pform]').forEach(function (b, idx) {
      if (idx <= 4) setText(b, H('tg.pform.' + idx));
    });
    document.querySelectorAll('#portal-mode-bar .pm-btn').forEach(function (b) {
      var pm = b.getAttribute('data-pmode');
      var sp = b.querySelector('span:last-child');
      if (pm === 'torch') setText(sp, H('tg.pmTorch'));
      if (pm === 'stencil') setText(sp, H('tg.pmStencil'));
    });
    setText(document.getElementById('btn-pm-upload'), H('tg.pmUpload'));

    setText(document.querySelector('#opening-whisper .ow-zh'), H('tg.openingWhisper'));
    var dv = document.querySelector('#homeDropVeil > div > div:last-child');
    setText(dv, H('tg.dropVeil'));

    /* 外观抽屉 */
    setText(document.getElementById('tg-sd-home-lbl'), H('tg.sdHome'));
    setText(document.getElementById('tg-sd-realm-lbl'), H('tg.sdRealm'));
    setText(document.getElementById('tg-sd-pal-lbl'), H('tg.sdPal'));
    setText(document.getElementById('tg-sd-mat-lbl'), H('tg.sdMat'));
    setText(document.getElementById('tg-sd-card-lbl'), H('tg.sdCard'));
    setText(document.getElementById('sd-reset'), H('tg.sdReset'));
    document.querySelectorAll('#studio-drawer [data-home-theme]').forEach(function (b) {
      var k = b.getAttribute('data-home-theme');
      setText(b, H(k === 'tiangong' ? 'tg.themeTiangong' : 'tg.themeAstral'));
    });
    setText(document.getElementById('btn-tg-surface'), H('tg.modeDay'));
    setText(document.getElementById('btn-tg-inner'), H('tg.modeNight'));
    setText(document.getElementById('btn-open-host-settings'), H('tg.openSettings'));
    var ab = document.getElementById('btn-audio');
    if (ab) setText(ab, H(ab.classList.contains('on') ? 'tg.audioOn' : 'tg.audioOff'));
    var pb = document.getElementById('btn-perf');
    if (pb) setText(pb, H(pb.classList.contains('on') ? 'tg.perfOn' : 'tg.perfOff'));
    var ob = document.getElementById('tg-orbit');
    if (ob) setText(ob, H(ob.classList.contains('on') ? 'tg.orbitOn' : 'tg.orbitOff'));
  }

  function apply(code) {
    if (_applying) return _current;
    _applying = true;
    try {
      _current = resolveLang(code);
      try {
        document.documentElement.setAttribute('lang', _current);
        /* CSS 按 data-lang 切分语系字体 / 字距（拉丁语系不再硬套朱雀仿宋） */
        document.documentElement.setAttribute('data-lang', _current);
      } catch (_e) {}
      var mode = getLangMode(_current);
      var zh = (mode === 'zh' || mode === 'tw');
      if (document.getElementById('astralFlagshipRoot')) {
        applyAstral(zh, mode);
      } else if (document.getElementById('tiangong-stage')) {
        applyTiangong(zh, mode);
      }
      applyKeyed(document);
    } finally {
      _applying = false;
    }
    return _current;
  }

  function attachObserver() {
    if (_observer || typeof MutationObserver !== 'function' || !document.body) return;
    var isAstral = !!document.getElementById('astralFlagshipRoot');
    var isTg = !!document.getElementById('tiangong-stage');
    if (!isAstral && !isTg) return;
    _observer = new MutationObserver(function () {
      if (_applying) return;
      apply(_current);
    });
    _observer.observe(document.body, {
      attributes: true,
      attributeFilter: isAstral ? ['class'] : ['data-realm', 'data-channel', 'data-view']
    });
  }

  window.SNC_HOME_I18N = {
    getLang: function () { return _current || resolveLang(); },
    getMode: function (c) { return getLangMode(c); },
    normalize: normalizeLang,
    isZh: function (c) { return isZh(c); },
    apply: apply,
    h: H,
    /* 兼容旧签名：t(zhTxt, enTxt) */
    t: function (zhTxt, enTxt) { return isZh(_current) ? zhTxt : enTxt; }
  };

  function boot() {
    apply();
    attachObserver();
    window.addEventListener('storage', function (e) {
      if (e && e.key === LS_KEY) apply(e.newValue || 'en-US');
    });
    /* 双保险：宿主 iframe 桥接还没挂好时，用 postMessage 也能切语言 */
    window.addEventListener('message', function (e) {
      var m = e && e.data;
      if (!m) return;
      if ((m.type === 'snc:lang' || m.type === 'SET_LANG') && m.lang) apply(m.lang);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
