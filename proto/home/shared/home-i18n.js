/* Offline shared i18n controller for both flagship homepages (Astral & Tiangong).
 * Zero external deps. Defaults to en-US unless ?lang= or localStorage['snc.lang'] specifies Chinese.
 */
(function () {
  'use strict';

  var LS_KEY = 'snc.lang';
  var _current = '';
  var _applying = false;
  var _observer = null;

  function resolveLang(explicit) {
    var code = '';
    if (explicit && typeof explicit === 'string') {
      code = explicit.trim();
    } else {
      try {
        var q = new URLSearchParams(window.location.search).get('lang');
        if (q) code = q.trim();
      } catch (_e) {}
      if (!code) {
        try {
          var ls = localStorage.getItem(LS_KEY);
          if (ls) code = ls.trim();
        } catch (_e) {}
      }
    }
    if (!code) code = 'en-US';
    return code;
  }

  function isZh(code) {
    var c = String(code || _current || resolveLang()).toLowerCase();
    return c === 'zh' || c.indexOf('zh-') === 0 || c.indexOf('zh_') === 0;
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

  var ASTRAL_BGM_LABELS = {
    '1': { zh: '星穹钢琴', en: 'Felt Piano' },
    '2': { zh: '古玉编磬', en: 'Jade Chimes' },
    '3': { zh: '暖弦潮汐', en: 'Warm Strings' },
    '0': { zh: '静谧展厅', en: 'Silent Hall' }
  };

  var ASTRAL_BGM_OPTS = {
    '1': {
      zh: ['1 · 星穹毛毡钢琴 × 水晶泛音', 'D Lydian / 五声暖呢毛毡伴奏'],
      en: ['1 · Felt Piano × Crystal Harmonics', 'D Lydian / warm intimate upright piano']
    },
    '2': {
      zh: ['2 · 天工浑仪 · 古玉编磬 × 擒纵', '非谐波石磬共鸣 × 1Hz 黄铜微针'],
      en: ['2 · Armillary · Jade Chimes × Escapement', 'Inharmonic stone chimes × 1Hz brass tick']
    },
    '3': {
      zh: ['3 · 电影级暖模拟弦乐 · 潮汐呼吸', '16 秒大调休止呼吸 × 24dB 温润低通'],
      en: ['3 · Warm Analog Strings · Tidal Breath', '16s major breathing swell × 24dB soft filter']
    },
    '0': {
      zh: ['0 · 绝对静谧展厅', '零常驻 BGM，专精水晶/古玉物理微声景'],
      en: ['0 · Silent Gallery Hall', 'No ambient BGM, tactile interaction sounds only']
    }
  };

  var ASTRAL_NAV = {
    map: {
      zh: { s: '星穹', i: '玄穹', fs: 'astra', fi: '紫微' },
      en: { s: 'Astral', i: 'Arcana', fs: 'day', fi: 'night' }
    },
    wake: {
      zh: { s: '启牌', i: '演卦', fs: 'arcana', fi: '起卦' },
      en: { s: 'Draw', i: 'Cast', fs: 'arcana', fi: 'hexagram' }
    },
    salon: {
      zh: { s: '占问', i: '问卜', fs: 'oraculum', fi: '卜辞' },
      en: { s: 'Oracle', i: 'Divination', fs: 'ask', fi: 'reading' }
    },
    audit: {
      zh: { s: '星历', i: '历象', fs: 'ephemeris', fi: '节气' },
      en: { s: 'Ephemeris', i: 'Almanac', fs: 'stars', fi: 'solar' }
    },
    settings: {
      zh: { s: '仪象', i: '浑仪', fs: 'astrolabe', fi: '枢机' },
      en: { s: 'Astrolabe', i: 'Studio', fs: 'dial', fi: 'controls' }
    }
  };

  function applyAstral(zh) {
    var inner = document.body.classList.contains('inner-mode');

    setText(document.querySelector('#loader .loader-title'), zh ? '星穹 · 玄穹 · 表里双界' : 'ASTRAL · ARCANA · DUAL REALM');
    var ls = document.getElementById('loader-status');
    if (ls && (ls.textContent.indexOf('载入') >= 0 || ls.textContent.indexOf('Loading') >= 0)) {
      setText(ls, zh ? '正在载入本地 4 套 C++17 真 .glb 模型与离线朱雀仿宋星图…' : 'Loading local 3D .glb assets & offline star charts…');
    }

    var trig = document.getElementById('hud-realm-trigger');
    setAttr(trig, 'title', zh ? '点击切换昼仪/宵仪（快捷键 Space）' : 'Click to toggle Day / Night realm (Space)');
    setText(document.getElementById('hud-title'), zh ? (inner ? '玄 穹' : '星 穹') : (inner ? 'ARCANA' : 'ASTRAL'));
    setText(document.getElementById('hud-realm-char'), zh ? (inner ? '宵' : '昼') : (inner ? 'NIGHT' : 'DAY'));
    if (!zh) {
      setText(document.getElementById('hud-realm-sub'), inner ? 'ZIWEI · I CHING · NOCTURNUM' : 'TABULA CAELESTIS · DIURNUM');
      var ct = document.getElementById('hud-coord-text');
      if (ct && /[\u4e00-\u9fff]/.test(ct.textContent || '')) {
        setText(ct, inner ? 'POLARIS · CELESTIAL AXIS · LIVE' : 'LOCAL SIDEREAL TIME · LIVE');
      }
      setText(document.getElementById('hud-left-rail'), inner ? 'NOCTURNUM · ORBIS STELLARUM' : 'DIURNUM · ORBIS ZODIACI');
      var now = new Date();
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var wk = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      var dateTop = document.getElementById('hud-inner-date-top');
      if (dateTop && /[\u4e00-\u9fff]/.test(dateTop.textContent || '')) {
        setText(dateTop, wk[now.getDay()] + ' · ' + months[now.getMonth()] + ' ' + now.getDate() + ', ' + now.getFullYear());
      }
      var dateBot = document.getElementById('hud-inner-date-bot');
      if (dateBot && /[\u4e00-\u9fff]/.test(dateBot.textContent || '')) {
        setText(dateBot, 'NOCTURNAL WATCH · LIVE ALMANAC');
      }
      var icFoot = document.getElementById('ic-foot');
      if (icFoot && /[\u4e00-\u9fff]/.test(icFoot.textContent || '')) {
        setText(icFoot, 'LOCAL TIME · LIVE CLEPSYDRA');
      }
    }
    setText(
      document.getElementById('hud-switch-whisper'),
      zh
        ? (inner ? '点击穿膜 · 归星穹昼仪' : '点击穿膜 · 入玄穹宵仪')
        : (inner ? 'Click to shift · Return to Astral Day' : 'Click to shift · Enter Arcana Night')
    );

    var unitZh = document.querySelector('.hud-tr-unit-zh');
    if (unitZh) setText(unitZh, zh ? '星历日' : 'day');
    var icClock = document.getElementById('hud-inner-clock');
    setAttr(icClock, 'title', zh ? '点击切换更漏清流 / 凝滞' : 'Click to pause / resume live clock');
    var icZh = document.getElementById('ic-status-zh');
    if (icZh) {
      var paused = /凝|HOLD|PAUSE/i.test(icZh.textContent || '');
      if (zh) {
        setText(icZh, paused ? '⏸ 更 漏 凝 滞' : '▶ 更 漏 清 流');
      } else {
        setText(icZh, paused ? '⏸ CLEPSYDRA HELD' : '▶ CLEPSYDRA');
      }
    }

    var enterBtn = document.getElementById('btn-enter-canvas');
    if (enterBtn) {
      setAttr(enterBtn, 'title', zh ? '收起首页直接进入画布（快捷键 Esc）' : 'Enter the Infinite Canvas (Esc)');
      setText(enterBtn.querySelector('span'), zh ? '进入画布' : 'Enter Canvas');
    }

    var bgmBtn = document.getElementById('btn-bgm-picker');
    setAttr(bgmBtn, 'title', zh ? '切换首页物理建模背景音景' : 'Switch ambient soundscape');
    var activeBgmEl = document.querySelector('#bgm-popover .bgm-opt.on');
    var activeBgm = activeBgmEl ? (activeBgmEl.getAttribute('data-bgm') || '1') : '1';
    var lblMap = ASTRAL_BGM_LABELS[activeBgm] || ASTRAL_BGM_LABELS['1'];
    setText(document.getElementById('bgm-pill-label'), zh ? lblMap.zh : lblMap.en);

    setText(document.querySelector('#bgm-popover .bgm-pop-head'), zh ? '物理建模音景 × 静谧展厅' : 'Physical Soundscapes · Gallery');
    document.querySelectorAll('#bgm-popover .bgm-opt').forEach(function (opt) {
      var id = opt.getAttribute('data-bgm');
      var entry = ASTRAL_BGM_OPTS[id];
      if (!entry) return;
      var pair = zh ? entry.zh : entry.en;
      setText(opt.querySelector('.bgm-opt-title'), pair[0]);
      setText(opt.querySelector('.bgm-opt-sub'), pair[1]);
    });

    setAttr(document.getElementById('btn-toggle-audio'), 'title', zh ? '开启 / 静音空间音效' : 'Mute / unmute spatial audio');
    setAttr(document.getElementById('btn-toggle-panel'), 'title', zh ? '仪象调校与主题配色' : 'Astrolabe & theme settings');

    var oBtnAtt = document.getElementById('oracle-attach-btn');
    setAttr(oBtnAtt, 'title', zh ? '附参考图直达无限画布（支持整窗拖入图片）' : 'Attach reference image for Canvas (or drop anywhere)');
    setAttr(oBtnAtt, 'aria-label', zh ? '添加参考图' : 'Attach reference image');
    setAttr(document.getElementById('oracle-input'), 'placeholder', zh ? '写下所问启占，或输入绘图词直达画布…' : 'Ask an oracle, or type a prompt…');
    var oSub = document.getElementById('oracle-submit');
    setText(oSub, zh ? '启 占' : 'Oracle');
    setAttr(oSub, 'title', zh ? '启牌演卦（塔罗 / 周易签文）' : 'Draw an oracle card (Tarot / I Ching)');
    var oCan = document.getElementById('oracle-to-canvas');
    setText(oCan, zh ? '发往画布 ↗' : 'To Canvas ↗');
    setAttr(oCan, 'title', zh ? '发往无限画布新建绘图（Ctrl+Enter）' : 'Send prompt to Infinite Canvas (Ctrl+Enter)');

    setText(document.querySelector('#homeDropVeil .home-drop-title'), zh ? '松开图片 · 直达无限画布' : 'Drop image · Open in Canvas');
    setText(document.querySelector('#homeDropVeil .home-drop-sub'), zh ? '将自动新建画布并把所拖图片作为参考图喂给助手' : 'Creates a new canvas and attaches this image as a reference');

    document.querySelectorAll('#bottom-scale-nav .scale-nav-node').forEach(function (node) {
      var k = node.getAttribute('data-nav');
      var cfg = ASTRAL_NAV[k];
      if (!cfg) return;
      var d = zh ? cfg.zh : cfg.en;
      var spZh = node.querySelector('.scale-nav-zh');
      var spFr = node.querySelector('.scale-nav-fr');
      if (spZh) {
        setAttr(spZh, 'data-surf', d.s);
        setAttr(spZh, 'data-inner', d.i);
        setText(spZh, inner ? d.i : d.s);
      }
      if (spFr) {
        setAttr(spFr, 'data-surf', d.fs);
        setAttr(spFr, 'data-inner', d.fi);
        setText(spFr, inner ? d.fi : d.fs);
      }
    });

    setText(document.getElementById('eph-head-title'), zh ? '实时双界天文星历 · 历象总览' : 'Live Dual-Realm Ephemeris');
    var ephCols = document.querySelectorAll('#ephemeris-popover .eph-col');
    if (ephCols[0]) {
      setText(ephCols[0].querySelector('.eph-col-tag'), zh ? '昼 · OCCIDENS ASTROLABIUM' : 'DAY · WESTERN ASTROLABE');
      var k0 = ephCols[0].querySelectorAll('.eph-k');
      var l0 = zh ? ['太阳黄经', '黄道星宫', '实时月相', '本地恒星时'] : ['Solar Longitude', 'Zodiac Sign', 'Moon Phase', 'Sidereal Time'];
      l0.forEach(function (t, i) { setText(k0[i], t); });
    }
    if (ephCols[1]) {
      setText(ephCols[1].querySelector('.eph-col-tag'), zh ? '宵 · 中华古天文与周易' : 'NIGHT · LUNAR & I CHING');
      var k1 = ephCols[1].querySelectorAll('.eph-k');
      var l1 = zh ? ['岁次干支', '节气物候', '值日星宿', '当令辟卦'] : ['Stem-Branch', 'Solar Term', 'Lunar Mansion', 'Hexagram'];
      l1.forEach(function (t, i) { setText(k1[i], t); });
    }

    setText(document.getElementById('cdm-view-surf'), zh ? '昼 · 星占' : 'Day · Tarot');
    setText(document.getElementById('cdm-view-inner'), zh ? '宵 · 演卦' : 'Night · I Ching');
    setText(document.getElementById('cdm-prev'), zh ? '‹ 上一卦' : '‹ Prev');
    setText(document.getElementById('cdm-next'), zh ? '下一卦 ›' : 'Next ›');
    var oriBtn = document.getElementById('cdm-ori-btn');
    if (oriBtn) {
      var isRev = /逆|Rev/i.test(oriBtn.textContent || '');
      setText(oriBtn, zh ? (isRev ? '逆位' : '正位') : (isRev ? 'Reversed' : 'Upright'));
    }
    setText(document.getElementById('cdm-yao-btn'), zh ? '六爻' : 'Lines');
    setText(document.getElementById('cdm-yao-title'), zh ? '六爻爻辞（自下而上）' : 'Six Hexagram Lines');
    setText(document.getElementById('cdm-yao-close'), zh ? '收起' : 'Close');

    // Phase 2 slimmed Astral drawer
    setText(document.getElementById('tp-title'), zh ? '外观与展厅' : 'Appearance & Studio');
    setText(document.getElementById('tp-lbl-home'), zh ? '首页世界主题' : 'Homepage World');
    setText(document.getElementById('tp-lbl-realm'), zh ? '昼 / 宵双仪（明暗联动）' : 'Day / Night Realm');
    setText(document.getElementById('tp-lbl-pal-ind'), zh ? '硬朗工业 · 中性五色' : 'Industrial Neutral');
    setText(document.getElementById('tp-lbl-pal-mus'), zh ? '典藏博物 · 原有五色' : 'Archive Classics');
    setText(document.getElementById('tp-lbl-bgm'), zh ? '首页背景音景（纯离线）' : 'Soundscapes (Offline)');
    setText(document.getElementById('tp-lbl-card'), zh ? '典藏卡牌雕花与性能' : 'Card Frame & Performance');
    document.querySelectorAll('#tuning-panel [data-home-theme]').forEach(function (b) {
      var k = b.getAttribute('data-home-theme');
      setText(b, k === 'tiangong' ? (zh ? '天工浑天玄仪' : 'Tiangong Armillary') : (zh ? '星穹昼宵' : 'Astral Dual-Realm'));
    });
    setText(document.getElementById('btn-mode-surface'), zh ? '昼仪 · 亮色' : 'Day · Light');
    setText(document.getElementById('btn-mode-inner'), zh ? '宵仪 · 暗色' : 'Night · Dark');
    setText(document.getElementById('btn-render-full'), zh ? '全特效' : 'Full FX');
    setText(document.getElementById('btn-render-eco'), zh ? '省电轻效' : 'Eco Mode');
    setText(document.getElementById('btn-open-host-settings'), zh ? '打开画布完整设置 ↗' : 'Open Canvas Settings ↗');
  }

  var TG_CHANNELS = {
    '01': {
      zh: { title: '天枢双晶', desc: '紫萤 · 熔曜 · 碎愈', act: '启晶示象', trs: '双晶光学' },
      en: { title: 'Twin Crystals', desc: 'Fluorite · Obsidian · Fracture', act: 'Resonate', trs: 'Optics' }
    },
    '02': {
      zh: { title: '十二辟卦', desc: '玉简 · 抽签 · 定气韵', act: '抽一卦定气', trs: '辟卦气韵' },
      en: { title: '12 Hexagrams', desc: 'Jade Slips · Cast · Mood', act: 'Draw Hexagram', trs: 'Hexagrams' }
    },
    '03': {
      zh: { title: '星官机枢匣', desc: '水晶 · 切分 · 情绪解压', act: '切换律动', trs: '水晶解压方阵' },
      en: { title: 'Crystal Lattice Cube', desc: 'Crystal · Mosaic · Unwind', act: 'Cycle Mood', trs: 'Crystal Cube' }
    },
    '04': {
      zh: { title: '奇门玄鉴', desc: '八角 · 司南 · 定格局', act: '拨针定格局', trs: '奇门罗盘' },
      en: { title: 'Eight Gates', desc: 'Octagon · Compass · Layout', act: 'Turn Compass', trs: 'Compass' }
    },
    '05': {
      zh: { title: '浑天星历', desc: '五层 · 节气 · 周天', act: '校准时辰', trs: '实时星历' },
      en: { title: 'Armillary Dial', desc: '5-Ring · Terms · Ecliptic', act: 'Calibrate', trs: 'Ephemeris' }
    },
    '06': {
      zh: { title: '无限画布', desc: '活画 · 视窗 · 无限界', act: '穿画入画布', trs: '神光活画' },
      en: { title: 'Infinite Canvas', desc: 'Living Art · Portal · Studio', act: 'Enter Canvas', trs: 'Living Art' }
    }
  };

  var TG_EPH = {
    '270': { zh: '冬至 · 子正', en: 'Winter Solstice' },
    '0':   { zh: '春分 · 卯正', en: 'Vernal Equinox' },
    '90':  { zh: '夏至 · 午正', en: 'Summer Solstice' },
    '180': { zh: '秋分 · 酉正', en: 'Autumn Equinox' }
  };

  function applyTiangong(zh) {
    var chId = document.body.dataset.channel || '01';
    var realm = document.body.dataset.realm || 'surface';
    var view = document.body.dataset.view || 'lobby';
    var isInner = realm === 'inner';
    var chCfg = TG_CHANNELS[chId] || TG_CHANNELS['01'];
    var cd = zh ? chCfg.zh : chCfg.en;

    setText(document.querySelector('.hud-top-left .brand-name'), zh ? '无限画布' : 'Infinite Canvas');
    setText(document.getElementById('lbl-surf'), zh ? '昼' : 'DAY');
    setText(document.getElementById('lbl-inner'), zh ? '宵' : 'NIGHT');
    setAttr(document.getElementById('btn-realm-toggle'), 'title', zh ? '点击侧立 180° 翻转昼/宵双仪' : 'Flip 180° between Day & Night realms');

    var stBtn = document.getElementById('btn-open-studio');
    if (stBtn) {
      setAttr(stBtn, 'title', zh ? '打开/收起精密调校台（快捷键 T）' : 'Toggle precision studio drawer (T)');
      var stSpan = stBtn.querySelector('span:last-child');
      setText(stSpan, zh ? '调校' : 'Studio');
    }

    setText(document.getElementById('ch-title'), cd.title);
    setText(document.getElementById('ch-desc'), cd.desc);
    setText(document.getElementById('act-label'), cd.act);

    var trsL = document.getElementById('trs-left');
    if (trsL) {
      setText(trsL, (zh ? (isInner ? '宵仪' : '昼仪') : (isInner ? 'NIGHT' : 'DAY')) + ' · ' + cd.trs);
    }

    document.querySelectorAll('#rail-items-layer .rail-item').forEach(function (btn) {
      var id = btn.dataset.id;
      var rc = TG_CHANNELS[id];
      if (!rc) return;
      var txtEl = btn.querySelector('span:first-child');
      setText(txtEl, zh ? rc.zh.title : rc.en.title);
    });

    setText(document.querySelector('.alm-eyebrow span:last-child'), zh ? 'EPHEMERIS · 岁次黄历' : 'EPHEMERIS · ALMANAC');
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
      var cMeta = document.getElementById('alm-c-meta');
      if (cMeta && /[\u4e00-\u9fff]/.test(cMeta.textContent || '')) setText(cMeta, 'LOCAL · SOLAR ALMANAC');
      var inscS = document.querySelector('#rail-insc-surf .cn');
      if (inscS) setText(inscS, 'DAY');
      var inscI = document.querySelector('#rail-insc-inner .cn');
      if (inscI) setText(inscI, 'NIGHT');
    } else {
      var inscSz = document.querySelector('#rail-insc-surf .cn');
      if (inscSz) setText(inscSz, '昼 仪');
      var inscIz = document.querySelector('#rail-insc-inner .cn');
      if (inscIz) setText(inscIz, '宵 仪');
    }
    setAttr(document.getElementById('oracle-seed'), 'placeholder', zh ? '输入心念或空间意向…' : 'Enter a mood or prompt idea…');
    setText(document.getElementById('btn-copy-prompt'), zh ? '复制提示词' : 'Copy Prompt');
    setText(document.getElementById('btn-go-canvas-with-prompt'), zh ? '携词入画布 ↗ →' : 'Send to Canvas ↗');

    var hs = document.getElementById('hint-scroll');
    if (hs) {
      if (view === 'detail') {
        setHtml(hs, zh ? '<span>Esc 回厅 · 点击牌面检视</span>' : '<span>Esc Back · Click card to inspect</span>');
      } else {
        setHtml(
          hs,
          '<svg class="scroll-arrow-svg" viewBox="0 0 24 9" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M23 4.5H1.5M5 1L1.5 4.5L5 8" stroke="currentColor" stroke-width="0.9"/></svg>' +
          '<span>' + (zh ? '滚动 · 翻页' : 'Scroll · Flip') + '</span>' +
          '<svg class="scroll-arrow-svg" viewBox="0 0 24 9" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 4.5H22.5M19 1L22.5 4.5L19 8" stroke="currentColor" stroke-width="0.9"/></svg>'
        );
      }
    }

    setText(document.getElementById('nav-zh'), view === 'detail' ? (zh ? '回厅' : 'Back') : (zh ? '进入' : 'Enter'));
    setText(document.getElementById('nav-en'), view === 'detail' ? 'Esc' : '→');
    setText(document.getElementById('nav-sub-hint'), zh ? '点击查看 · 拖动环视 · 滚轮缩放 · Esc 回厅' : 'Click to enter · Drag to orbit · Scroll to zoom · Esc back');

    document.querySelectorAll('#ephemeris-arc .eph-node').forEach(function (btn) {
      var ecl = btn.getAttribute('data-ecl');
      var entry = TG_EPH[ecl];
      if (!entry) return;
      setText(btn.querySelector('span:last-child'), zh ? entry.zh : entry.en);
    });

    setText(
      document.getElementById('portal-mode-hint'),
      zh
        ? '悬停任意画幅立即暂停轮巡赏析 · 中幅左右拖动切换名画 · 单击切换手稿显影 · 双击入画布'
        : 'Hover any painting to pause & inspect · Drag center to switch art · Click for sketch · Double-click for Canvas'
    );
    var pFormLabels = zh ? ['① 沙龙', '② 叠影', '③ 扇屏', '④ 巡礼', '⑤ 阶梯'] : ['① Salon', '② Stack', '③ Fan', '④ Focus', '⑤ Ecliptic'];
    document.querySelectorAll('#pm-form-group [data-pform]').forEach(function (b, idx) {
      if (pFormLabels[idx]) setText(b, pFormLabels[idx]);
    });
    document.querySelectorAll('#portal-mode-bar .pm-btn').forEach(function (b) {
      var mode = b.getAttribute('data-pmode');
      var sp = b.querySelector('span:last-child');
      if (mode === 'torch') setText(sp, zh ? '神光活画' : 'Living Art');
      if (mode === 'stencil') setText(sp, zh ? '异界橱窗' : 'Portal Window');
    });
    setText(document.getElementById('btn-pm-upload'), zh ? '本地换画' : 'Replace Art');
    var pmActBtn = document.getElementById('btn-pm-action');
    if (pmActBtn && !pmActBtn.dataset.customLabel) {
      var curTxt = (pmActBtn.textContent || '');
      if (/手稿|Sketch/i.test(curTxt)) setText(pmActBtn, zh ? '提灯：手稿显影' : 'Lantern: Sketch');
      else if (/淡彩|Wash/i.test(curTxt)) setText(pmActBtn, zh ? '提灯：淡彩显影' : 'Lantern: Wash');
      else if (/神光|Living/i.test(curTxt)) setText(pmActBtn, zh ? '提灯：神光活画' : 'Lantern: Living');
    }

    setText(document.querySelector('#opening-whisper .ow-zh'), zh ? '天工浑天玄仪' : 'TIANGONG ARMILLARY');
    var dv = document.querySelector('#homeDropVeil > div > div:last-child');
    setText(dv, zh ? '松开参考图 · 携天工提示词直达无限画布' : 'Drop reference image · Open in Infinite Canvas');

    // Phase 2 slimmed Tiangong drawer
    setText(document.getElementById('tg-sd-home-lbl'), zh ? '首页世界主题' : 'Homepage World');
    setText(document.getElementById('tg-sd-realm-lbl'), zh ? '昼 / 宵双仪（明暗联动）' : 'Day / Night Realm');
    setText(document.getElementById('tg-sd-pal-lbl'), zh ? '双仪十套色盘' : 'Dual-Realm Palettes');
    setText(document.getElementById('tg-sd-mat-lbl'), zh ? '双晶材质（天工专属）' : 'Crystal Finish');
    setText(document.getElementById('tg-sd-card-lbl'), zh ? '卡牌雕花与运行' : 'Card Frame & Runtime');
    setText(document.getElementById('sd-reset'), zh ? '恢复默认' : 'Reset');
    document.querySelectorAll('#studio-drawer [data-home-theme]').forEach(function (b) {
      var k = b.getAttribute('data-home-theme');
      setText(b, k === 'tiangong' ? (zh ? '天工浑天玄仪' : 'Tiangong Armillary') : (zh ? '星穹昼宵' : 'Astral Dual-Realm'));
    });
    setText(document.getElementById('btn-tg-surface'), zh ? '昼仪 · 亮色' : 'Day · Light');
    setText(document.getElementById('btn-tg-inner'), zh ? '宵仪 · 暗色' : 'Night · Dark');
    setText(document.getElementById('btn-open-host-settings'), zh ? '打开画布完整设置 ↗' : 'Open Canvas Settings ↗');
    // Phase 3A: unified top-left world switch + Ch03 mood bar
    setText(document.getElementById('btn-tg-world-switch'), zh ? '天工 ⇄ 星穹' : 'Tiangong ⇄ Astral');
    var vmLabels = { still: zh ? '静息' : 'Still', tide: zh ? '潮汐' : 'Tide', meteor: zh ? '星雨' : 'Starfall' };
    document.querySelectorAll('#vault-mood-bar [data-vmood]').forEach(function (b) {
      var m = b.getAttribute('data-vmood');
      if (vmLabels[m]) setText(b, vmLabels[m]);
    });
    setText(document.getElementById('btn-vault-burst'), zh ? '散裂重组' : 'Burst & Reform');
  }

  function apply(code) {
    if (_applying) return _current;
    _applying = true;
    try {
      _current = resolveLang(code);
      try { document.documentElement.setAttribute('lang', _current); } catch (_e) {}
      var zh = isZh(_current);
      if (document.getElementById('astralFlagshipRoot')) {
        applyAstral(zh);
      } else if (document.getElementById('tiangong-stage')) {
        applyTiangong(zh);
      }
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
    isZh: function (c) { return isZh(c); },
    apply: apply,
    t: function (zhTxt, enTxt) { return isZh(_current) ? zhTxt : enTxt; }
  };

  function boot() {
    apply();
    attachObserver();
    window.addEventListener('storage', function (e) {
      if (e && e.key === LS_KEY) apply(e.newValue || 'en-US');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
