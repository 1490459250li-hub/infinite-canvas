/**
 * draw-ritual-overlay.js
 * 《无限画布》3D 玄穹首页 · 表/里双界仪式感抽牌覆层（100% 离线零依赖独立模块）
 *
 * 对外 API：
 *   window.SNC_DRAW_RITUAL = {
 *     open(options), // { realm: 'surface'|'inner', question, allowReversed, frameScheme?: 'c1'|'c2'|'c3', spread?: 1|3, onPick?: (result) => void }
 *     close(),
 *     isOpen()
 *   }
 */
(function (global) {
  'use strict';

  var STYLE_ID = 'snc-draw-ritual-style';
  var ROOT_ID = 'snc-draw-ritual-root';
  var VALID_SCHEMES = { c1: true, c2: true, c3: true };
  var REVERSED_PROBABILITY = 0.3;

  /* v3.14 · P3 多语言：R(中文原文, 变量) 按当前语言取文案（中文=原文；其它语种先取英文词典，缺键回退中文） */
  function ritualLang() {
    try { return (global.SNC_HOME_I18N && global.SNC_HOME_I18N.getLang && global.SNC_HOME_I18N.getLang()) || 'zh-CN'; } catch (_) {}
    return 'zh-CN';
  }
  function isZhUi() { return /^zh/i.test(String(ritualLang())); }
  /* v3.15 · zh-TW 也走多语数据层（繁体词典），只有 zh-CN 直接用原创简体 */
  function needsLocalData() { return !/^zh[-_]?cn$/i.test(String(ritualLang() || "zh-CN")); }
  function substVars(s, vars) {
    if (!vars) return s;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) { return (vars[k] != null ? vars[k] : m); });
  }
  function ritualPackKey() {
    var c = String(ritualLang() || '').toLowerCase();
    if (c.indexOf('ja') === 0) return 'ja';
    if (c.indexOf('ko') === 0) return 'ko';
    if (c.indexOf('fr') === 0) return 'fr';
    if (c.indexOf('de') === 0) return 'de';
    if (c.indexOf('es') === 0) return 'es';
    return 'en';
  }
  function R(text, vars) {
    var out = text;
    var all = global.SNC_RITUAL_I18N || {};
    if (!isZhUi()) {
      var pack = all[ritualPackKey()] || {};
      var en = all.en || {};
      if (Object.prototype.hasOwnProperty.call(pack, text)) out = pack[text];
      else if (Object.prototype.hasOwnProperty.call(en, text)) out = en[text];
    } else if (/hant|zh[-_]tw|zh[-_]hk|zh[-_]mo/i.test(String(ritualLang() || ""))) {
      /* 繁體：有 tw 詞條就換繁體，缺鍵保留原文 */
      var tw = all.tw || {};
      if (Object.prototype.hasOwnProperty.call(tw, text)) out = tw[text];
    }
    return substVars(out, vars);
  }

  var SPREAD_SLOTS = {
    1: [{ key: 'single', labelKey: '主旨 · 启示', shortKey: '直占' }],
    3: [
      { key: 'origin', labelKey: '缘起 · 溯源', shortKey: '缘起' },
      { key: 'present', labelKey: '此刻 · 当下', shortKey: '此刻' },
      { key: 'future', labelKey: '趋向 · 显化', shortKey: '趋向' }
    ]
  };
  function spreadSlotDefs(spread) {
    var raw = SPREAD_SLOTS[spread] || SPREAD_SLOTS[1];
    return raw.map(function (it) { return { key: it.key, label: R(it.labelKey), shortLabel: R(it.shortKey) }; });
  }

  var YAO_POSITIONS = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];
  function yaoPos(i) { return R(YAO_POSITIONS[i] || ''); }
  var COIN_INSCRIPTIONS = [
    { top: '甲', bottom: '子', left: '天', right: '元' },
    { top: '丙', bottom: '寅', left: '地', right: '灵' },
    { top: '戊', bottom: '辰', left: '玄', right: '枢' }
  ];

  var DEFAULT_SCHEME_PALETTES = {
    c1: {
      name: '星穹鎏金',
      accent: '#d8b673',
      accentBright: '#f5e2b8',
      accentDim: 'rgba(216, 182, 115, 0.24)',
      accentGlow: 'rgba(216, 182, 115, 0.42)',
      foilTint: 'rgba(232, 241, 255, 0.72)',
      foilEdge: 'rgba(245, 226, 184, 0.78)'
    },
    c2: {
      name: '寒月银箔',
      accent: '#a9c5e8',
      accentBright: '#e3f0ff',
      accentDim: 'rgba(169, 197, 232, 0.24)',
      accentGlow: 'rgba(169, 197, 232, 0.46)',
      foilTint: 'rgba(220, 240, 255, 0.85)',
      foilEdge: 'rgba(210, 232, 255, 0.85)'
    },
    c3: {
      name: '紫微星绛',
      accent: '#c89be6',
      accentBright: '#edd8ff',
      accentDim: 'rgba(200, 155, 230, 0.24)',
      accentGlow: 'rgba(200, 155, 230, 0.46)',
      foilTint: 'rgba(236, 224, 255, 0.8)',
      foilEdge: 'rgba(229, 198, 255, 0.82)'
    }
  };

  var ROMAN_22 = [
    '0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
    'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'
  ];

  // 模块内部状态
  var state = {
    open: false,
    sessionId: 0,
    realm: 'surface',
    question: '',
    allowReversed: true,
    scheme: 'c1',
    spread: 1,
    onPick: null,

    // 表世界状态（U1 典藏双馆：单牌/三牌默认马赛金线，五牌/凯尔特十字自动切换 1909 韦特 78 牌）
    deckMode: 'marseille22',   // 'marseille22' (星穹金线 · 马赛 22) | 'rws78' (古典彩绘 · 韦特 78)
    tarot78Loading: false,
    autoDealing: false,
    moreMenuOpen: false,
    deck: [],
    pickedIndices: Object.create(null),
    picks: [],
    shuffling: false,
    animatingPick: false,
    surfaceComplete: false,

    // 里世界状态
    innerMode: 'manual', // 'manual' | 'auto' | 'meihua' | 'daily'
    lines: [],           // { index, coins: [3|2,3|2,3|2], sum: 6|7|8|9, bit: 0|1, name, moving }
    casting: false,
    autoRunning: false,
    innerComplete: false,
    matchedHex: null,
    matchedBinKey: '',

    // 梅花易数 & 每日一签状态（Stage B）
    meihuaSub: 'time',   // 'time' | 'number' | 'text'
    mhNum1: '18',
    mhNum2: '26',
    mhNum3: '',
    mhText: '',
    meihuaResult: null,
    dailyResult: null,

    // 日本御神签 & 韩国四柱万世历状态（Stage C）
    originRealm: 'surface',
    omikujiShaking: false,
    omikujiResult: null,
    sajuDate: '1995-06-15',
    sajuTime: '14:30',
    sajuUnknownTime: false,
    sajuGender: 'male',
    sajuCityId: '',
    sajuTrueSolar: true,
    sajuYajasi: true,
    sajuResult: null,

    // DOM 与资源管理
    rootEl: null,
    timers: [],
    flyNodes: [],
    prevOverflow: '',
    resizeBound: false
  };

  // =========================================================================
  // 样式注入（严格 Scoped，深空毛玻璃 + c1/c2/c3 雕花色调体系，零外部资源）
  // =========================================================================
  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var css = [
      '.snc-ritual-root{',
      '  --snc-accent:#d8b673;--snc-accent-bright:#f5e2b8;--snc-accent-dim:rgba(216,182,115,.24);--snc-accent-glow:rgba(216,182,115,.42);',
      '  --snc-foil-tint:rgba(232,241,255,.78);--snc-foil-edge:rgba(245,226,184,.78);',
      '  --snc-glass-bg:rgba(7,10,20,.82);--snc-panel-bg:rgba(13,18,34,.68);--snc-border:rgba(255,255,255,.11);',
      '  --snc-text:#eef2fb;--snc-text-muted:rgba(214,224,245,.66);',
      '  --snc-ease-spring:cubic-bezier(.22,1.16,.36,1);--snc-ease-silk:cubic-bezier(.19,1,.22,1);',
      '  position:fixed;inset:0;z-index:99990;display:flex;align-items:center;justify-content:center;',
      '  padding:clamp(10px,2vw,24px);box-sizing:border-box;color:var(--snc-text);',
      '  font-family:"PingFang SC","Noto Serif SC","Songti SC","Hiragino Sans GB",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;',
      '  background:radial-gradient(ellipse 85% 75% at 50% 42%,rgba(22,30,56,.62) 0%,rgba(5,7,15,.92) 72%,rgba(2,4,10,.97) 100%);',
      '  backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%);',
      '  opacity:0;pointer-events:none;transition:opacity .38s var(--snc-ease-silk);overflow:hidden;',
      '}',
      '.snc-ritual-root.is-visible{opacity:1;pointer-events:auto;}',
      '.snc-ritual-root *{box-sizing:border-box;}',
      '.snc-ritual-root[data-realm="inner"]{',
      '  background:radial-gradient(ellipse 80% 72% at 50% 46%,rgba(24,22,42,.66) 0%,rgba(6,7,14,.93) 72%,rgba(3,3,9,.98) 100%);',
      '}',

      /* 背景星轨光环 */
      '.snc-ritual-cosmos{position:absolute;inset:0;pointer-events:none;overflow:hidden;}',
      '.snc-ritual-cosmos::before,.snc-ritual-cosmos::after{',
      '  content:"";position:absolute;left:50%;top:50%;border-radius:50%;transform:translate(-50%,-50%);',
      '  border:1px solid var(--snc-accent-dim);pointer-events:none;',
      '}',
      '.snc-ritual-cosmos::before{width:min(82vw,840px);height:min(82vw,840px);opacity:.48;box-shadow:0 0 110px var(--snc-accent-dim) inset;}',
      '.snc-ritual-cosmos::after{width:min(62vw,620px);height:min(62vw,620px);border-style:dashed;opacity:.3;animation:snc-orbit-spin 84s linear infinite;}',
      '@keyframes snc-orbit-spin{from{transform:translate(-50%,-50%) rotate(0deg);}to{transform:translate(-50%,-50%) rotate(360deg);}}',

      /* 主毛玻璃容器（#11 放大画幅 + 取消四角 L 形装饰 + 接入苹果液态玻璃总线 + 11 套色盘实时联动） */
      '.snc-ritual-shell{',
      '  position:relative;width:min(1220px,96vw);height:min(92vh,860px);max-height:min(92vh,860px);display:flex;flex-direction:column;',
      '  background:rgba(var(--snc-shell-rgb,12,16,30),var(--snc-glass-alpha-dark,.76));',
      '  backdrop-filter:blur(var(--snc-glass-blur,26px)) saturate(175%);-webkit-backdrop-filter:blur(var(--snc-glass-blur,26px)) saturate(175%);',
      '  border:1px solid var(--snc-accent-dim);border-radius:20px;',
      '  box-shadow:0 28px 90px rgba(0,0,0,.68),inset 0 1px 0 rgba(255,255,255,.14),0 0 42px var(--snc-accent-dim);',
      '  overflow:hidden;transform:translateY(16px) scale(.975);transition:transform .44s var(--snc-ease-silk),background .25s ease;',
      '}',
      '.snc-ritual-root.is-visible .snc-ritual-shell{transform:translateY(0) scale(1);}',

      /* ── 昼仪亮色液态玻璃大殿（100% 跟随 11 套色盘实时联动，彻底消灭淡黄硬编码！） ── */
      '.snc-ritual-root[data-theme-mode="light"]{',
      '  --snc-glass-bg:rgba(var(--snc-shell-rgb,242,247,253),.86);--snc-panel-bg:rgba(255,255,255,.68);--snc-border:rgba(var(--snc-accent-rgb,44,96,150),.15);',
      '  background:var(--snc-scrim-bg,radial-gradient(ellipse 85% 75% at 50% 42%,rgba(232,240,250,.48) 0%,rgba(208,221,238,.72) 74%,rgba(190,206,226,.84) 100%));',
      '  backdrop-filter:blur(22px) saturate(165%);-webkit-backdrop-filter:blur(22px) saturate(165%);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-shell{',
      '  background:rgba(var(--snc-shell-rgb,242,247,253),var(--snc-glass-alpha,.84));',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.30);',
      '  box-shadow:0 28px 72px rgba(20,32,54,.18),inset 0 1px 0 rgba(255,255,255,.94),inset 0 -1px 0 rgba(var(--snc-accent-rgb,44,96,150),.12);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-header{',
      '  border-bottom-color:rgba(var(--snc-accent-rgb,44,96,150),.12);',
      '  background:linear-gradient(180deg,rgba(255,255,255,.56) 0%,rgba(255,255,255,0) 100%);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-realm-tag{',
      '  color:var(--snc-accent-bright);background:rgba(var(--snc-accent-rgb,44,96,150),.11);border-color:rgba(var(--snc-accent-rgb,44,96,150),.28);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-tabs{',
      '  background:rgba(var(--snc-accent-rgb,44,96,150),.07);border-color:rgba(var(--snc-accent-rgb,44,96,150),.14);box-shadow:none;',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-tab{color:var(--snc-text-muted);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-tab:hover{color:var(--snc-text);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-tab.is-active{',
      '  background:var(--snc-primary-bg,#15253d);color:var(--snc-primary-fg,#eef6ff);box-shadow:0 4px 14px rgba(var(--snc-accent-rgb,44,96,150),.24);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-tab.is-daily{color:var(--snc-accent);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-tab.is-daily.is-active{background:var(--snc-primary-bg,#15253d) !important;color:var(--snc-primary-fg,#eef6ff) !important;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-quick,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-close{',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.18);background:rgba(255,255,255,.66);color:var(--snc-text);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-quick:hover,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-close:hover{',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.54);background:rgba(var(--snc-accent-rgb,44,96,150),.12);color:var(--snc-accent-bright);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-question-bar{',
      '  background:rgba(var(--snc-accent-rgb,44,96,150),.055);border-bottom-color:rgba(var(--snc-accent-rgb,44,96,150),.10);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-footer{',
      '  background:rgba(var(--snc-foot-rgb,231,240,250),.62);border-top-color:rgba(var(--snc-accent-rgb,44,96,150),.12);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-btn{',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.22);background:rgba(255,255,255,.72);color:var(--snc-text);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-btn:hover:not(:disabled){',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.56);background:rgba(var(--snc-accent-rgb,44,96,150),.12);color:var(--snc-accent-bright);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-btn.is-primary{',
      '  background:var(--snc-primary-bg,#15253d);color:var(--snc-primary-fg,#eef6ff);border-color:var(--snc-primary-bg,#15253d);box-shadow:0 8px 22px rgba(var(--snc-accent-rgb,44,96,150),.24);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-deck-pill{',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.18);background:rgba(255,255,255,.66);color:var(--snc-text-muted);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-deck-pill.is-on{',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.56);background:rgba(var(--snc-accent-rgb,44,96,150),.14);color:var(--snc-accent-bright);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-slot-frame{',
      '  background:rgba(255,255,255,.64);border-color:rgba(var(--snc-accent-rgb,44,96,150),.34);box-shadow:inset 0 6px 18px rgba(24,36,62,.06);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-slot.is-filled .snc-ritual-slot-frame{',
      '  background:transparent;border-color:rgba(var(--snc-accent-rgb,44,96,150),.38);',
      '  box-shadow:0 14px 30px rgba(24,36,62,.16);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-slot-placeholder{color:var(--snc-text-muted);opacity:.72;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-orient-badge{',
      '  background:rgba(var(--snc-accent-rgb,44,96,150),.10);border-color:rgba(var(--snc-accent-rgb,44,96,150),.36);color:var(--snc-accent-bright);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-orient-badge.is-reversed{',
      '  background:rgba(168,72,56,.10);border-color:rgba(168,72,56,.42);color:#983c2e;',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-cc-cross,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-cc-staff,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-altar,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-hex-panel,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-om-altar,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-om-preview,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-form,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-preview{',
      '  background:rgba(255,255,255,.68);border-color:rgba(var(--snc-accent-rgb,44,96,150),.15);box-shadow:0 8px 24px rgba(24,36,62,.07);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-om-preview.is-washi{',
      '  background:linear-gradient(170deg,#faf7f0 0%,#f2ece0 100%);border-color:rgba(140,111,56,.38);color:#1f1d1b;',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-om-washi-poem{background:rgba(140,111,56,.07);color:#2c241b;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-om-washi-mcell{background:rgba(255,255,255,.72);color:#2c241b;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-om-washi-cta{background:var(--snc-primary-bg,#15253d) !important;color:var(--snc-primary-fg,#eef6ff) !important;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-mcard-slot{',
      '  background:rgba(255,255,255,.64);border-color:rgba(var(--snc-accent-rgb,44,96,150),.34);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-mcard-slot.is-filled{',
      '  background:transparent;border-color:rgba(var(--snc-accent-rgb,44,96,150),.44);box-shadow:0 8px 20px rgba(24,36,62,.15);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-fan-stage.is-compact{background:rgba(255,255,255,.46);border-top-color:rgba(var(--snc-accent-rgb,44,96,150),.24);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-plate{',
      '  background:radial-gradient(circle at 50% 45%,rgba(240,234,222,.92) 0%,rgba(226,218,204,.88) 72%,rgba(210,200,182,.92) 100%);',
      '  box-shadow:inset 0 0 32px rgba(24,30,48,.12),0 6px 20px rgba(24,30,48,.08);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-yao-pos,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-yao-meta{color:#4e586e;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-diamond{background:rgba(28,34,50,.11);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-yao-row.is-lit.is-yin .snc-ritual-diamond{',
      '  background:linear-gradient(90deg,#526f94 0%,#7392b8 50%,#526f94 100%);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-in,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-sel,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-mh-in{',
      '  background:rgba(255,255,255,.86);border-color:rgba(28,34,50,.16);color:#1b202c;color-scheme:light;',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-segbtn,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-tog,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-mh-subbtn{',
      '  background:rgba(255,255,255,.68);border-color:rgba(28,34,50,.14);color:#465066;',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-segbtn.is-on,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-tog.is-on,',
      '.snc-ritual-root[data-theme-mode="light"] .snc-mh-subbtn.is-on{',
      '  background:rgba(var(--snc-accent-rgb,44,96,150),.14);border-color:rgba(var(--snc-accent-rgb,44,96,150),.54);color:var(--snc-accent-bright);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-mcol{background:rgba(255,255,255,.76);border-color:rgba(28,34,50,.10);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-mtile.el-wood{background:rgba(46,120,90,.10);border-color:rgba(46,120,90,.36);color:#1e6248;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-mtile.el-fire{background:rgba(168,72,56,.10);border-color:rgba(168,72,56,.38);color:#983c2e;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-mtile.el-earth{background:rgba(154,116,44,.12);border-color:rgba(154,116,44,.40);color:#7c5b1b;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-mtile.el-metal{background:rgba(76,94,120,.10);border-color:rgba(76,94,120,.34);color:#39485f;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-sj-mtile.el-water{background:rgba(48,96,144,.10);border-color:rgba(48,96,144,.38);color:#265682;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-more-menu{',
      '  background:rgba(var(--snc-shell-rgb,242,247,253),.96);border-color:rgba(var(--snc-accent-rgb,44,96,150),.30);box-shadow:0 16px 38px rgba(24,36,62,.16);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-more-item{color:var(--snc-text);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-more-item:hover{background:rgba(var(--snc-accent-rgb,44,96,150),.12);color:var(--snc-accent-bright);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-more-item.is-active{background:var(--snc-primary-bg,#15253d);color:var(--snc-primary-fg,#eef6ff);}',

      /* 宵仪精简顶栏「更多仪轨 ▾」弹层 */
      '.snc-ritual-more-wrap{position:relative;display:inline-flex;align-items:center;}',
      '.snc-ritual-more-menu{',
      '  position:absolute;top:calc(100% + 8px);right:0;min-width:146px;padding:5px;border-radius:12px;z-index:40;',
      '  background:rgba(14,19,34,.96);border:1px solid var(--snc-accent-dim);',
      '  box-shadow:0 18px 44px rgba(0,0,0,.62);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);',
      '  display:flex;flex-direction:column;gap:3px;',
      '}',
      '.snc-ritual-more-menu[hidden]{display:none !important;}',
      '.snc-ritual-more-item{',
      '  appearance:none;border:0;background:transparent;color:var(--snc-text);border-radius:8px;',
      '  padding:7px 11px;font-size:12px;letter-spacing:.05em;text-align:left;cursor:pointer;white-space:nowrap;',
      '  transition:background .16s ease,color .16s ease;',
      '}',
      '.snc-ritual-more-item:hover{background:var(--snc-accent-dim);color:var(--snc-accent-bright);}',
      '.snc-ritual-more-item.is-active{background:linear-gradient(135deg,var(--snc-accent-bright) 0%,var(--snc-accent) 100%);color:#0c101b;font-weight:600;}',

      /* #11 已取消旧四角 L 形装饰，采用净面苹果毛玻璃细框 */

      /* 顶栏 */
      '.snc-ritual-header{',
      '  position:relative;z-index:3;display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:10px;',
      '  padding:14px 20px 12px;border-bottom:1px solid rgba(255,255,255,.08);',
      '  background:linear-gradient(180deg,rgba(255,255,255,.035) 0%,rgba(255,255,255,0) 100%);',
      '}',
      '.snc-ritual-brand{display:flex;align-items:center;gap:8px;min-width:0;}',
      '.snc-ritual-realm-tag{',
      '  display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:11.5px;letter-spacing:.12em;',
      '  color:var(--snc-accent-bright);background:var(--snc-accent-dim);border:1px solid var(--snc-accent-dim);white-space:nowrap;',
      '}',
      '.snc-ritual-tabs{',
      '  display:inline-flex;align-items:center;justify-self:center;max-width:100%;overflow:visible;',
      '  padding:3px;border-radius:999px;gap:2px;',
      '  background:rgba(4,7,16,.66);border:1px solid rgba(255,255,255,.1);box-shadow:0 2px 12px rgba(0,0,0,.3) inset;',
      '}',
      '.snc-ritual-tabs::-webkit-scrollbar{display:none;}',
      '.snc-ritual-tab{',
      '  appearance:none;border:0;background:transparent;color:var(--snc-text-muted);cursor:pointer;',
      '  padding:6px 11px;border-radius:999px;font-size:12px;letter-spacing:.06em;white-space:nowrap;',
      '  transition:all .26s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-tab:hover{color:var(--snc-text);}',
      '.snc-ritual-tab.is-active{',
      '  color:#0c101b;font-weight:600;',
      '  background:linear-gradient(135deg,var(--snc-accent-bright) 0%,var(--snc-accent) 100%);',
      '  box-shadow:0 0 18px var(--snc-accent-glow);',
      '}',
      '.snc-ritual-header-right{display:flex;align-items:center;justify-content:flex-end;gap:7px;}',
      '.snc-ritual-quick{',
      '  appearance:none;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.045);',
      '  color:var(--snc-text-muted);border-radius:999px;padding:5px 10px;font-size:11.5px;letter-spacing:.05em;',
      '  cursor:pointer;white-space:nowrap;transition:all .22s ease;',
      '}',
      '.snc-ritual-quick:hover{border-color:var(--snc-accent);color:var(--snc-accent-bright);background:var(--snc-accent-dim);}',
      '.snc-ritual-close{',
      '  appearance:none;width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.14);',
      '  background:rgba(255,255,255,.04);color:var(--snc-text);font-size:18px;line-height:1;cursor:pointer;',
      '  display:inline-flex;align-items:center;justify-content:center;transition:all .24s ease;',
      '}',
      '.snc-ritual-close:hover{border-color:var(--snc-accent);color:var(--snc-accent-bright);transform:rotate(90deg);background:var(--snc-accent-dim);}',

      /* 问卜题签条 */
      '.snc-ritual-question-bar{',
      '  position:relative;z-index:2;display:flex;align-items:center;justify-content:center;gap:10px;',
      '  padding:9px 22px;background:rgba(4,7,15,.38);border-bottom:1px solid rgba(255,255,255,.05);',
      '  font-size:13px;color:var(--snc-text-muted);text-align:center;',
      '}',
      '.snc-ritual-question-glyph{color:var(--snc-accent);font-size:12px;opacity:.9;}',
      '.snc-ritual-question-text{',
      '  color:var(--snc-text);max-width:720px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      '  letter-spacing:.05em;font-weight:400;',
      '}',

      /* 主舞台（#11 上下独立物理分区：上方牌阵展示区 + 下方独立盲扇停靠抽屉，数学零重叠） */
      '.snc-ritual-body{',
      '  position:relative;z-index:2;flex:1;min-height:0;display:flex;flex-direction:column;',
      '  padding:12px 24px 10px;overflow-y:auto;overflow-x:hidden;',
      '}',
      '.snc-ritual-spread-zone{',
      '  flex:1 1 auto;min-height:0;width:100%;display:flex;align-items:center;justify-content:center;',
      '  position:relative;z-index:2;padding:4px 0;',
      '}',
      '.snc-ritual-body::-webkit-scrollbar{width:4px;height:4px;}',
      '.snc-ritual-body::-webkit-scrollbar-button{display:none !important;}',
      '.snc-ritual-body::-webkit-scrollbar-track{background:transparent;}',
      '.snc-ritual-body::-webkit-scrollbar-thumb{background:transparent;border-radius:999px;transition:background 180ms ease;}',
      '.snc-ritual-body:hover::-webkit-scrollbar-thumb{background:rgba(216,182,115,.30);}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-body:hover::-webkit-scrollbar-thumb{background:rgba(30,35,50,.22);}',

      /* 底部控制条 */
      '.snc-ritual-footer{',
      '  position:relative;z-index:3;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;',
      '  padding:12px 22px 15px;border-top:1px solid rgba(255,255,255,.08);background:rgba(4,7,15,.46);',
      '}',
      '.snc-ritual-status{display:flex;align-items:center;gap:10px;font-size:12.5px;color:var(--snc-text-muted);letter-spacing:.05em;}',
      '.snc-ritual-dot{width:7px;height:7px;border-radius:50%;background:var(--snc-accent);box-shadow:0 0 10px var(--snc-accent-glow);}',
      '.snc-ritual-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap;}',
      '.snc-ritual-btn{',
      '  appearance:none;display:inline-flex;align-items:center;justify-content:center;gap:7px;',
      '  padding:8px 16px;border-radius:999px;font-size:12.5px;letter-spacing:.09em;cursor:pointer;',
      '  border:1px solid var(--snc-accent-dim);background:rgba(255,255,255,.045);color:var(--snc-text);',
      '  transition:all .24s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-btn:hover:not(:disabled){',
      '  border-color:var(--snc-accent);background:var(--snc-accent-dim);color:var(--snc-accent-bright);',
      '  box-shadow:0 0 20px var(--snc-accent-dim);transform:translateY(-1px);',
      '}',
      '.snc-ritual-btn:disabled{opacity:.42;cursor:not-allowed;transform:none;}',
      '.snc-ritual-btn.is-primary{',
      '  border-color:transparent;color:#0b0f1b;font-weight:600;',
      '  background:linear-gradient(135deg,var(--snc-accent-bright) 0%,var(--snc-accent) 100%);',
      '  box-shadow:0 6px 24px var(--snc-accent-glow);',
      '}',
      '.snc-ritual-btn.is-primary:hover:not(:disabled){filter:brightness(1.07);transform:translateY(-1.5px);}',

      /* ================= 表世界：卡槽区（#11 放大画幅 + #9 落槽零二次过渡） ================= */
      '.snc-ritual-slots{',
      '  display:flex;align-items:stretch;justify-content:center;gap:clamp(18px,3.2vw,42px);',
      '  margin:auto;width:100%;max-width:860px;',
      '}',
      '.snc-ritual-slot{',
      '  position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;width:176px;--cc-scale:0.4632;',
      '}',
      '.snc-ritual-slots.is-single .snc-ritual-slot{width:202px;--cc-scale:0.5316;}',
      '.snc-ritual-slot-frame{',
      '  position:relative;width:100%;aspect-ratio:380/610;border-radius:12px;',
      '  border:1px dashed var(--snc-accent-dim);background:rgba(8,12,24,.56);',
      '  box-shadow:0 10px 28px rgba(0,0,0,.38) inset;display:flex;align-items:center;justify-content:center;',
      '  overflow:hidden;transition:border-color .22s ease,box-shadow .22s ease,transform .22s ease;',
      '}',
      '.snc-ritual-slot.is-instant .snc-ritual-slot-frame,',
      '.snc-ritual-slot.is-instant .snc-ritual-slot-art,',
      '.snc-mcard-slot.is-instant{transition:none !important;animation:none !important;}',
      '.snc-ritual-slot.is-next .snc-ritual-slot-frame{',
      '  border-style:solid;border-color:var(--snc-accent);',
      '  box-shadow:0 0 24px var(--snc-accent-dim),0 0 18px var(--snc-accent-dim) inset;',
      '  animation:snc-slot-pulse 2.2s ease-in-out infinite;',
      '}',
      '@keyframes snc-slot-pulse{0%,100%{box-shadow:0 0 16px var(--snc-accent-dim),0 0 12px var(--snc-accent-dim) inset;}50%{box-shadow:0 0 30px var(--snc-accent-glow),0 0 22px var(--snc-accent-dim) inset;}}',
      '.snc-ritual-slot.is-filled .snc-ritual-slot-frame{',
      '  border-style:solid;border-color:var(--snc-accent);cursor:pointer;',
      '  background:radial-gradient(circle at 50% 24%,rgba(42,50,82,.72) 0%,rgba(11,15,28,.96) 80%);',
      '  box-shadow:0 12px 30px rgba(0,0,0,.55),0 0 22px var(--snc-accent-dim);',
      '}',
      '.snc-ritual-slot.is-filled .snc-ritual-slot-frame:hover{transform:translateY(-3px);box-shadow:0 16px 34px rgba(0,0,0,.62),0 0 28px var(--snc-accent-glow);}',
      '.snc-ritual-slot-placeholder{',
      '  display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px;text-align:center;',
      '  color:rgba(214,224,245,.38);font-size:11px;letter-spacing:.12em;',
      '}',
      '.snc-ritual-slot-placeholder-icon{font-size:20px;color:var(--snc-accent);opacity:.55;}',
      '.snc-ritual-slot-label{font-size:11.5px;letter-spacing:.12em;color:var(--snc-text-muted);white-space:nowrap;}',
      '.snc-ritual-slot.is-next .snc-ritual-slot-label{color:var(--snc-accent-bright);}',
      '.snc-ritual-slot-card{',
      '  position:relative;width:100%;height:100%;padding:8px 7px 7px;display:flex;flex-direction:column;',
      '  align-items:center;justify-content:space-between;text-align:center;gap:3px;',
      '}',
      '.snc-ritual-slot-card.is-just-dealt{animation:snc-card-settle .24s var(--snc-ease-spring) both;}',
      '@keyframes snc-card-settle{from{opacity:0;transform:scale(.94);}to{opacity:1;transform:scale(1);}}',
      '.snc-ritual-slot-card::before{',
      '  content:"";position:absolute;inset:4px;border-radius:8px;border:1px solid var(--snc-accent-dim);pointer-events:none;',
      '}',
      '.snc-ritual-slot-numeral{font-size:10.5px;letter-spacing:.2em;color:var(--snc-accent-bright);opacity:.92;line-height:1;flex:none;}',
      '.snc-ritual-slot-art{',
      '  position:relative;width:82%;flex:1 1 auto;min-height:0;border-radius:999px;',
      '  display:flex;align-items:center;justify-content:center;padding:5px;',
      '  border:1px solid var(--snc-accent-dim);overflow:hidden;',
      '  background:radial-gradient(ellipse at 50% 42%,rgba(196,170,248,.18) 0%,rgba(26,22,48,.68) 62%,rgba(8,10,20,.92) 100%);',
      '  box-shadow:0 0 18px rgba(0,0,0,.45) inset,0 0 14px var(--snc-accent-dim);',
      '  transition:transform .4s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-slot-art svg{',
      '  display:block;width:100%;height:100%;max-width:100%;max-height:100%;',
      '  filter:drop-shadow(0 0 6px var(--snc-accent-glow));pointer-events:none;',
      '}',
      '.snc-ritual-slot-art.is-glyph-only svg{width:54%;height:54%;}',
      '.snc-ritual-slot-art.is-rws{position:relative;border-radius:8px;padding:3px;width:92%;background:#0a0d16;border-color:rgba(216,182,115,.40);}',
      '.snc-ritual-slot-art.is-rws::after{content:"";position:absolute;inset:3px;border-radius:5px;box-shadow:inset 0 0 12px rgba(10,12,22,.36);pointer-events:none;}',
      '.snc-ritual-slot-art.is-rws img{display:block;width:100%;height:100%;object-fit:cover;border-radius:5px;filter:saturate(.76) sepia(.14) contrast(1.04) brightness(.97);}',
      '.snc-ritual-slot-card.is-reversed .snc-ritual-slot-art{transform:rotate(180deg);}',

      /* Stage D + Phase 7B (#11) · 放大五牌/凯尔特阵图，上下分区严保 0px 重叠 */
      '.snc-deck-strip{display:flex;align-items:center;justify-content:center;gap:8px;margin:0 0 6px;padding-top:2px;flex:0 0 auto;}',
      '.snc-deck-pill{appearance:none;height:26px;padding:0 13px;border-radius:999px;border:1px solid rgba(222,226,240,.22);background:rgba(255,255,255,.045);color:rgba(222,226,240,.80);font-size:11px;letter-spacing:.06em;cursor:pointer;transition:all .18s ease;}',
      '.snc-deck-pill:hover:not(:disabled){border-color:var(--snc-accent-dim);color:var(--snc-text);}',
      '.snc-deck-pill.is-on{border-color:var(--snc-accent);background:var(--snc-accent-dim);color:var(--snc-accent-bright);font-weight:600;}',
      '.snc-deck-pill:disabled{opacity:.64;border-style:dashed;color:rgba(214,218,235,.72);cursor:not-allowed;}',
      '.snc-t5-board{display:grid;grid-template-columns:repeat(3,144px);grid-template-rows:repeat(3,158px);justify-content:center;align-items:center;gap:4px 28px;margin:auto;transition:all .28s var(--snc-ease-silk);}',
      '.snc-t5-cell{display:flex;flex-direction:column;align-items:center;gap:4px;}',
      '.snc-t5-cell.pos-top{grid-column:2;grid-row:1;}',
      '.snc-t5-cell.pos-left{grid-column:1;grid-row:2;}',
      '.snc-t5-cell.pos-center{grid-column:2;grid-row:2;}',
      '.snc-t5-cell.pos-right{grid-column:3;grid-row:2;}',
      '.snc-t5-cell.pos-bottom{grid-column:2;grid-row:3;}',
      '.snc-t5-board .snc-mcard-slot{width:84px;height:135px;--cc-scale:0.2211;border-radius:9px;}',
      '.snc-ritual-body.is-spread-done .snc-t5-board{grid-template-columns:repeat(3,168px);grid-template-rows:repeat(3,194px);gap:10px 42px;}',
      '.snc-ritual-body.is-spread-done .snc-t5-board .snc-mcard-slot{width:106px;height:170px;--cc-scale:0.2789;}',
      '.snc-cc-board{display:grid;grid-template-columns:minmax(0,1fr) 286px;gap:18px;width:100%;max-width:1048px;margin:auto;align-items:center;}',
      '.snc-cc-cross{display:grid;grid-template-columns:repeat(3,148px);grid-template-rows:repeat(3,148px);justify-content:center;align-items:center;gap:5px 20px;padding:8px 14px;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:rgba(8,11,22,.46);}',
      '.snc-cc-cell{display:flex;flex-direction:column;align-items:center;gap:4px;position:relative;}',
      '.snc-cc-cell.pos-cc-5{grid-column:2;grid-row:1;}',
      '.snc-cc-cell.pos-cc-4{grid-column:1;grid-row:2;}',
      '.snc-cc-cell.pos-cc-core{grid-column:2;grid-row:2;width:148px;height:148px;justify-content:center;}',
      '.snc-cc-core-stack{position:relative;width:124px;height:126px;display:flex;align-items:center;justify-content:center;}',
      '.snc-cc-cell.pos-cc-6{grid-column:3;grid-row:2;}',
      '.snc-cc-cell.pos-cc-3{grid-column:2;grid-row:3;}',
      '.snc-cc-staff{display:grid;grid-template-rows:repeat(4,108px);gap:6px;padding:8px 12px;border-radius:14px;border:1px solid rgba(255,255,255,.08);background:rgba(8,11,22,.46);}',
      '.snc-cc-staff-row{display:flex;align-items:center;gap:12px;}',
      '.snc-cc-staff-lbl{font-size:11px;color:var(--snc-text-muted);line-height:1.35;min-width:0;flex:1;}',
      '.snc-cc-staff-lbl b{display:block;font-size:11.8px;color:var(--snc-accent-bright);font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.snc-mcard-slot{position:relative;width:78px;height:125px;--cc-scale:0.2053;border-radius:8px;border:1px dashed var(--snc-accent-dim);background:rgba(8,12,24,.62);display:flex;align-items:center;justify-content:center;overflow:hidden;transition:border-color .2s ease,box-shadow .2s ease,transform .2s ease;}',
      '.snc-cc-staff .snc-mcard-slot{width:64px;height:103px;--cc-scale:0.1684;flex:none;border-radius:7px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-cross{grid-template-columns:repeat(3,168px);grid-template-rows:repeat(3,178px);gap:6px 26px;padding:10px 16px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-cell.pos-cc-core{width:168px;height:178px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-core-stack{width:144px;height:154px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-cross .snc-mcard-slot:not(.is-cross){width:96px;height:154px;--cc-scale:0.2526;}',
      '.snc-ritual-body.is-spread-done .snc-cc-cross .snc-mcard-slot.is-cross{width:138px;height:86px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-cross .snc-mcard-slot.is-cross img{width:86px;height:138px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-staff{grid-template-rows:repeat(4,132px);gap:8px;padding:10px 14px;}',
      '.snc-ritual-body.is-spread-done .snc-cc-staff .snc-mcard-slot{width:80px;height:128px;--cc-scale:0.2105;}',
      '.snc-mcard-slot.is-next{border-style:solid;border-color:var(--snc-accent);box-shadow:0 0 18px var(--snc-accent-dim);}',
      '.snc-mcard-slot.is-filled{border-style:solid;border-color:rgba(124,180,232,.52);cursor:pointer;background:transparent;box-shadow:0 8px 20px rgba(0,0,0,.44);}',
      '.snc-mcard-slot.is-filled:hover{transform:translateY(-2px) scale(1.04);border-color:var(--snc-accent-bright);z-index:12;}',
      /* 2号横越牌：外框正立横置(114×70)，仅旋转内层牌画90°/270°，确保序号与逆位标签始终正立清晰 */
      '.snc-mcard-slot.is-cross{position:absolute;left:50%;top:54%;width:114px;height:70px;transform:translate(-50%,-50%);z-index:4;box-shadow:0 8px 22px rgba(0,0,0,.76);}',
      '.snc-mcard-slot.is-cross.is-filled:hover{transform:translate(-50%,-50%) scale(1.06);z-index:15;}',
      '.snc-mcard-slot img{width:100%;height:100%;object-fit:cover;display:block;filter:saturate(.76) sepia(.14) contrast(1.04) brightness(.97);}',
      '.snc-mcard-slot.is-rev img{transform:rotate(180deg);}',
      '.snc-mcard-slot.is-cross img{position:absolute;left:50%;top:50%;width:70px;height:114px;transform:translate(-50%,-50%) rotate(90deg);object-fit:cover;}',
      '.snc-mcard-slot.is-cross.is-rev img{transform:translate(-50%,-50%) rotate(270deg);}',
      '.snc-mcard-idx{position:absolute;top:2px;left:2px;z-index:2;font-size:9.5px;font-weight:700;padding:0 4.5px;border-radius:3px;background:rgba(9,13,24,.90);color:#f4e0b5;font-variant-numeric:tabular-nums;}',
      '.snc-mcard-rev{position:absolute;bottom:2px;right:2px;z-index:2;font-size:8.5px;padding:0 3.5px;border-radius:3px;background:rgba(154,62,48,.92);color:#f8ece9;}',
      '.snc-mcard-ph{font-size:13px;color:rgba(216,182,115,.55);font-variant-numeric:tabular-nums;}',
      '.snc-mcard-lbl{font-size:10.5px;color:var(--snc-accent-bright);white-space:nowrap;max-width:158px;overflow:hidden;text-overflow:ellipsis;text-align:center;line-height:1.2;}',
      '.snc-mcard-sub{font-size:9.8px;color:var(--snc-text-muted);white-space:nowrap;max-width:158px;overflow:hidden;text-overflow:ellipsis;text-align:center;line-height:1.2;}',
      '.snc-ritual-fan-stage.is-compact{height:98px;min-height:98px;flex:0 0 98px;margin-top:6px;padding:6px 12px 8px;border-top:1px dashed var(--snc-accent-dim);border-radius:12px;background:rgba(255,255,255,.025);overflow:hidden;}',
      '.snc-ritual-fan-stage.is-compact .snc-ritual-fan-arc{height:84px;}',
      '.snc-ritual-fan-stage.is-compact .snc-ritual-fan-card{bottom:10px;}',
      '.snc-ritual-fan-stage.is-compact.is-done{display:none;}',
      '@media (max-height:830px){',
      '  .snc-t5-board{grid-template-columns:repeat(3,128px);grid-template-rows:repeat(3,136px);gap:4px 22px;}',
      '  .snc-t5-board .snc-mcard-slot{width:76px;height:118px;}',
      '  .snc-cc-cross{grid-template-columns:repeat(3,130px);grid-template-rows:repeat(3,128px);gap:4px 14px;padding:6px 10px;}',
      '  .snc-cc-cell.pos-cc-core{width:130px;height:128px;}',
      '  .snc-cc-core-stack{width:104px;height:108px;}',
      '  .snc-mcard-slot{width:66px;height:102px;}',
      '  .snc-mcard-slot.is-cross{width:96px;height:58px;}',
      '  .snc-mcard-slot.is-cross img{width:58px;height:96px;}',
      '  .snc-cc-staff{grid-template-rows:repeat(4,92px);padding:6px 8px;}',
      '  .snc-cc-staff .snc-mcard-slot{width:56px;height:86px;}',
      '}',
      '@media (max-width:780px){.snc-cc-board{grid-template-columns:1fr;}}',
      /* 阵图悬浮放大镜（悬停任意已落牌即清晰展示完整画面与牌义） */
      '.snc-ritual-loupe{',
      '  position:fixed;z-index:100020;width:194px;padding:10px 10px 9px;border-radius:14px;',
      '  border:1px solid rgba(229,199,133,.50);background:rgba(12,16,28,.94);color:#f4efe3;',
      '  backdrop-filter:blur(22px) saturate(165%);-webkit-backdrop-filter:blur(22px) saturate(165%);',
      '  box-shadow:0 24px 56px rgba(0,0,0,.64),inset 0 1px 0 rgba(255,255,255,.16);',
      '  display:flex;flex-direction:column;align-items:center;gap:7px;pointer-events:none;',
      '  opacity:0;transform:scale(.94);transition:opacity 140ms ease,transform 160ms var(--snc-ease-silk);',
      '}',
      '.snc-ritual-loupe.is-light{',
      '  background:rgba(var(--snc-shell-rgb,242,247,253),.96);border-color:rgba(var(--snc-accent-rgb,44,96,150),.42);color:#152236;',
      '  box-shadow:0 22px 50px rgba(24,36,62,.22),inset 0 1px 0 rgba(255,255,255,.94);',
      '}',
      '.snc-ritual-loupe.show{opacity:1;transform:scale(1);}',
      '.snc-ritual-loupe-card{width:176px;height:282.5px;--cc-scale:0.4632;border-radius:10px;overflow:hidden;box-shadow:0 10px 24px rgba(0,0,0,.28);}',
      '.snc-ritual-loupe b{font-size:12.5px;text-align:center;letter-spacing:.05em;line-height:1.25;}',
      '.snc-ritual-loupe span{font-size:10.2px;opacity:.78;text-align:center;line-height:1.35;}',
      '.snc-ritual-slot-meta{width:100%;flex:none;display:flex;flex-direction:column;align-items:center;gap:1px;}',
      '.snc-ritual-slot-name{font-size:12.5px;font-weight:600;letter-spacing:.08em;color:var(--snc-text);line-height:1.22;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;}',
      '.snc-ritual-slot-en{font-size:8.5px;letter-spacing:.07em;color:var(--snc-text-muted);text-transform:uppercase;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.snc-ritual-orient-badge{',
      '  flex:none;padding:1.5px 7px;border-radius:999px;font-size:9.5px;letter-spacing:.12em;',
      '  border:1px solid var(--snc-accent-dim);color:var(--snc-accent-bright);background:rgba(255,255,255,.05);',
      '}',
      '.snc-ritual-orient-badge.is-reversed{border-color:rgba(232,126,154,.45);color:#ffb7cb;background:rgba(232,126,154,.14);}',

      /* ================= 表世界：22 张弧形盲扇（#11 独立停靠区，绝不向上侵占牌槽或撑出滚动条） ================= */
      '.snc-ritual-fan-stage{',
      '  position:relative;flex:0 0 180px;height:180px;min-height:180px;margin-top:6px;',
      '  display:flex;align-items:flex-end;justify-content:center;',
      '  padding:10px 8px 10px;border-top:1px dashed var(--snc-accent-dim);',
      '  overflow:hidden;user-select:none;-webkit-user-select:none;',
      '}',
      '.snc-ritual-fan-arc{position:relative;width:100%;height:158px;display:flex;align-items:flex-end;justify-content:center;}',
      '.snc-ritual-fan-card{',
      '  position:absolute;left:50%;bottom:20px;width:var(--snc-card-w,86px);aspect-ratio:380/610;',
      '  margin-left:calc(var(--snc-card-w,86px) * -0.5);transform-origin:50% 92%;',
      '  transform:translate3d(var(--fan-x,0px),var(--fan-y,0px),0) rotate(var(--fan-angle,0deg)) scale(1);',
      '  transition:transform .56s var(--snc-ease-spring),opacity .32s ease;',
      '  transition-delay:var(--fan-delay,0ms);cursor:pointer;border:0;padding:0;background:transparent;outline:none;',
      '}',
      '.snc-ritual-fan-card:hover,.snc-ritual-fan-card:focus-visible{z-index:90 !important;}',
      '.snc-ritual-fan-card.is-converged{',
      '  transform:translate3d(0px,14px,0) rotate(var(--converge-rot,0deg)) scale(.92);',
      '  transition:transform .38s cubic-bezier(.42,0,.2,1);transition-delay:var(--converge-delay,0ms);',
      '}',
      /* #9 被点击的盲牌立刻零过渡瞬隐交棒给飞行克隆体，彻底消灭盲扇原位二次弹跳残影 */
      '.snc-ritual-fan-card.is-picked{opacity:0 !important;pointer-events:none !important;transition:none !important;}',
      '.snc-ritual-fan-card.is-picked .snc-ritual-fan-card-inner{transition:none !important;}',
      '.snc-ritual-fan-card.is-locked{pointer-events:none;}',

      /* 内层卡面：负责 18px 上浮 + 冷箔高亮（外层保持稳定热区，零抖动） */
      '.snc-ritual-fan-card-inner{',
      '  position:relative;width:100%;height:100%;border-radius:9px;overflow:hidden;',
      '  background:#090d19;border:1px solid rgba(255,255,255,.16);',
      '  box-shadow:0 10px 24px rgba(0,0,0,.62),0 0 0 1px rgba(255,255,255,.05) inset;',
      '  transform:translateY(0) scale(1);',
      '  transition:transform .3s var(--snc-ease-spring),box-shadow .28s ease,border-color .28s ease,filter .28s ease;',
      '}',
      '.snc-ritual-fan-card-inner svg{display:block;width:100%;height:100%;pointer-events:none;}',
      '.snc-ritual-fan-card-inner::after{',
      '  content:"";position:absolute;inset:-40% -80%;pointer-events:none;opacity:0;',
      '  background:linear-gradient(115deg,transparent 34%,rgba(216,236,255,.16) 44%,var(--snc-foil-tint) 50%,rgba(216,236,255,.14) 56%,transparent 66%);',
      '  transform:translateX(-45%) rotate(8deg);transition:opacity .28s ease,transform .58s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-fan-card:not(.is-converged):not(.is-picked):not(.is-locked):hover .snc-ritual-fan-card-inner,',
      '.snc-ritual-fan-card:not(.is-converged):not(.is-picked):not(.is-locked):focus-visible .snc-ritual-fan-card-inner{',
      '  transform:translateY(-18px) scale(1.045);',
      '  border-color:var(--snc-foil-edge);',
      '  filter:brightness(1.12) contrast(1.04);',
      '  box-shadow:0 22px 38px rgba(0,0,0,.72),0 0 24px var(--snc-accent-glow),0 0 14px rgba(210,235,255,.45);',
      '}',
      '.snc-ritual-fan-card:not(.is-converged):not(.is-picked):not(.is-locked):hover .snc-ritual-fan-card-inner::after,',
      '.snc-ritual-fan-card:not(.is-converged):not(.is-picked):not(.is-locked):focus-visible .snc-ritual-fan-card-inner::after{',
      '  opacity:1;transform:translateX(45%) rotate(8deg);',
      '}',

      /* 3D 飞牌翻面克隆体（#9 挂入 .snc-ritual-root 内部，100% 继承明暗主题与落槽同款正面，实现单次无跳变落槽） */
      '.snc-ritual-fly-wrap{',
      '  position:fixed;z-index:99999;pointer-events:none;perspective:1100px;transform-origin:50% 50%;',
      '  transition:left .52s var(--snc-ease-silk),top .52s var(--snc-ease-silk),width .52s var(--snc-ease-silk),height .52s var(--snc-ease-silk),transform .52s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-fly-card{',
      '  position:relative;width:100%;height:100%;transform-style:preserve-3d;',
      '  transition:transform .52s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-fly-card.is-flipped{transform:rotateY(180deg);}',
      '.snc-ritual-fly-face{',
      '  position:absolute;inset:0;border-radius:12px;overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;',
      '  border:1px solid var(--snc-accent);box-shadow:0 12px 30px rgba(0,0,0,.55),0 0 22px var(--snc-accent-dim);',
      '}',
      '.snc-ritual-fly-back{background:#090d19;}',
      '.snc-ritual-fly-back svg{width:100%;height:100%;display:block;}',
      '.snc-ritual-fly-front{',
      '  transform:rotateY(180deg);display:flex;align-items:center;justify-content:center;',
      '  background:radial-gradient(circle at 50% 24%,rgba(42,50,82,.72) 0%,rgba(11,15,28,.96) 80%);color:var(--snc-text);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-fly-face{',
      '  border-color:rgba(var(--snc-accent-rgb,44,96,150),.54);box-shadow:0 12px 28px rgba(24,36,62,.16);',
      '}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-fly-front{',
      '  background:transparent;color:var(--snc-text);',
      '}',
      '.snc-ritual-fly-front.is-mini{background:transparent;border-color:rgba(var(--snc-accent-rgb,44,96,150),.56);border-radius:9px;}',
      '.snc-ritual-root[data-theme-mode="light"] .snc-ritual-fly-front.is-mini{background:transparent;border-color:rgba(var(--snc-accent-rgb,44,96,150),.54);}',
      '.snc-ritual-fly-front.is-mini img{width:100%;height:100%;object-fit:cover;display:block;filter:saturate(.76) sepia(.14) contrast(1.04) brightness(.97);}',
      '.snc-ritual-fly-front.is-mini.is-rev img{transform:rotate(180deg);}',

      /* ================= 里世界：周易六掷铜钱仪式 ================= */
      '.snc-ritual-inner-grid{',
      '  display:grid;grid-template-columns:1.12fr .88fr;gap:22px;align-items:stretch;flex:1;min-height:380px;',
      '}',
      '.snc-ritual-altar,.snc-ritual-hex-panel{',
      '  position:relative;border-radius:16px;padding:18px 20px;',
      '  background:linear-gradient(160deg,rgba(14,19,36,.72) 0%,rgba(7,10,20,.82) 100%);',
      '  border:1px solid rgba(255,255,255,.09);display:flex;flex-direction:column;',
      '}',
      '.snc-ritual-altar{align-items:center;justify-content:space-between;gap:14px;}',
      '.snc-ritual-plate{',
      '  position:relative;width:min(340px,100%);aspect-ratio:1/1;max-height:260px;border-radius:50%;',
      '  display:flex;align-items:center;justify-content:center;gap:clamp(12px,2.2vw,22px);',
      '  background:radial-gradient(circle at 50% 45%,rgba(28,36,64,.55) 0%,rgba(7,10,19,.86) 68%,rgba(4,6,13,.95) 100%);',
      '  border:1px solid var(--snc-accent-dim);',
      '  box-shadow:0 0 46px rgba(0,0,0,.55) inset,0 0 32px var(--snc-accent-dim);',
      '  perspective:900px;',
      '}',
      '.snc-ritual-plate::before{',
      '  content:"";position:absolute;inset:12px;border-radius:50%;border:1px dashed var(--snc-accent-dim);pointer-events:none;opacity:.65;',
      '}',
      '.snc-ritual-coin{',
      '  position:relative;width:clamp(66px,8.5vw,84px);height:clamp(66px,8.5vw,84px);',
      '  transform-style:preserve-3d;transition:transform .56s var(--snc-ease-spring);',
      '}',
      '.snc-ritual-coin.is-yin{transform:rotateY(180deg);}',
      '.snc-ritual-coin.is-tossing-0{animation:snc-coin-toss-a .64s cubic-bezier(.24,.84,.34,1) forwards;}',
      '.snc-ritual-coin.is-tossing-1{animation:snc-coin-toss-b .68s cubic-bezier(.24,.84,.34,1) forwards;}',
      '.snc-ritual-coin.is-tossing-2{animation:snc-coin-toss-c .72s cubic-bezier(.24,.84,.34,1) forwards;}',
      '@keyframes snc-coin-toss-a{0%{transform:translateY(0) rotateX(0) rotateY(0) scale(1);}35%{transform:translateY(-64px) rotateX(540deg) rotateY(180deg) scale(1.12);}72%{transform:translateY(6px) rotateX(1040deg) rotateY(var(--coin-end-y,0deg)) scale(.96);}100%{transform:translateY(0) rotateX(1080deg) rotateY(var(--coin-end-y,0deg)) scale(1);}}',
      '@keyframes snc-coin-toss-b{0%{transform:translateY(0) rotateX(0) rotateY(0) scale(1);}38%{transform:translateY(-76px) rotateX(620deg) rotateY(220deg) scale(1.14);}75%{transform:translateY(5px) rotateX(1050deg) rotateY(var(--coin-end-y,0deg)) scale(.96);}100%{transform:translateY(0) rotateX(1080deg) rotateY(var(--coin-end-y,0deg)) scale(1);}}',
      '@keyframes snc-coin-toss-c{0%{transform:translateY(0) rotateX(0) rotateY(0) scale(1);}32%{transform:translateY(-58px) rotateX(500deg) rotateY(150deg) scale(1.1);}70%{transform:translateY(6px) rotateX(1045deg) rotateY(var(--coin-end-y,0deg)) scale(.96);}100%{transform:translateY(0) rotateX(1080deg) rotateY(var(--coin-end-y,0deg)) scale(1);}}',
      '.snc-ritual-coin-face{',
      '  position:absolute;inset:0;border-radius:50%;backface-visibility:hidden;-webkit-backface-visibility:hidden;',
      '  filter:drop-shadow(0 8px 14px rgba(0,0,0,.62));',
      '}',
      '.snc-ritual-coin-face.back{transform:rotateY(180deg);}',
      '.snc-ritual-coin-face svg{width:100%;height:100%;display:block;}',

      '.snc-ritual-cast-readout{',
      '  min-height:36px;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;',
      '  font-size:12.5px;color:var(--snc-text-muted);letter-spacing:.06em;text-align:center;',
      '}',
      '.snc-ritual-coin-chip{',
      '  padding:3px 9px;border-radius:999px;font-size:11.5px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:var(--snc-text);',
      '}',
      '.snc-ritual-coin-chip.is-yang{border-color:var(--snc-accent-dim);color:var(--snc-accent-bright);}',
      '.snc-ritual-cast-cta{padding:11px 28px;font-size:13.5px;letter-spacing:.14em;}',

      /* 六爻菱形条带区 */
      '.snc-ritual-hex-head{',
      '  display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:12px;',
      '  border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:14px;',
      '}',
      '.snc-ritual-hex-title{font-size:15px;font-weight:600;letter-spacing:.12em;color:var(--snc-accent-bright);}',
      '.snc-ritual-hex-code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;letter-spacing:.16em;color:var(--snc-text-muted);}',
      '.snc-ritual-yao-stack{',
      '  flex:1;display:flex;flex-direction:column-reverse;justify-content:space-between;gap:10px;padding:4px 0;',
      '}',
      '.snc-ritual-yao-row{',
      '  display:grid;grid-template-columns:44px 1fr 78px;align-items:center;gap:12px;',
      '  opacity:.74;transition:opacity .35s ease,transform .35s var(--snc-ease-spring);',
      '}',
      '.snc-ritual-yao-row.is-lit{opacity:1;}',
      '.snc-ritual-yao-row.is-just-lit{animation:snc-yao-ignite .52s var(--snc-ease-spring);}',
      '@keyframes snc-yao-ignite{0%{opacity:.25;transform:scale(.94);}60%{opacity:1;transform:scale(1.03);}100%{opacity:1;transform:scale(1);}}',
      '.snc-ritual-yao-pos{font-size:12px;letter-spacing:.1em;color:#aebfd9;}',
      '.snc-ritual-yao-row.is-lit .snc-ritual-yao-pos{color:var(--snc-accent-bright);}',

      /* 菱形条带本体 */
      '.snc-ritual-yao-bar{position:relative;height:18px;display:flex;align-items:center;justify-content:space-between;gap:14px;}',
      '.snc-ritual-diamond{',
      '  position:relative;height:100%;flex:1;',
      '  clip-path:polygon(11px 0%,calc(100% - 11px) 0%,100% 50%,calc(100% - 11px) 100%,11px 100%,0% 50%);',
      '  background:rgba(255,255,255,.07);transition:all .42s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-yao-row.is-lit.is-yang .snc-ritual-diamond{',
      '  background:linear-gradient(90deg,var(--snc-accent) 0%,var(--snc-accent-bright) 50%,var(--snc-accent) 100%);',
      '  filter:drop-shadow(0 0 8px var(--snc-accent-glow));',
      '}',
      '.snc-ritual-yao-row.is-lit.is-yin .snc-ritual-diamond{',
      '  background:linear-gradient(90deg,rgba(154,184,228,.75) 0%,rgba(224,240,255,.95) 50%,rgba(154,184,228,.75) 100%);',
      '  filter:drop-shadow(0 0 8px rgba(169,197,232,.52));',
      '}',
      '.snc-ritual-yao-row.is-moving .snc-ritual-yao-bar::after{',
      '  content:attr(data-moving-mark);position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);',
      '  font-size:11px;font-weight:700;color:#0b0f1b;background:var(--snc-accent-bright);',
      '  width:18px;height:18px;border-radius:50%;display:flex;align-items:center;justify-content:center;',
      '  box-shadow:0 0 12px var(--snc-accent-glow);',
      '}',
      '.snc-ritual-yao-row.is-yin.is-moving .snc-ritual-yao-bar::after{background:#ffb7cb;color:#1a0a12;box-shadow:0 0 12px rgba(255,183,203,.68);}',
      '.snc-ritual-yao-meta{font-size:11.5px;text-align:right;letter-spacing:.06em;color:#a8bad6;white-space:nowrap;}',
      '.snc-ritual-yao-row.is-lit .snc-ritual-yao-meta{color:var(--snc-text);}',
      '.snc-ritual-yao-row.is-moving .snc-ritual-yao-meta{color:var(--snc-accent-bright);font-weight:600;}',

      '.snc-ritual-hex-result{',
      '  margin-top:12px;padding:10px 12px;border-radius:10px;border:1px solid var(--snc-accent-dim);',
      '  background:rgba(255,255,255,.035);min-height:54px;display:flex;align-items:center;justify-content:space-between;gap:10px;',
      '}',
      '.snc-ritual-hex-symbol{font-size:28px;line-height:1;color:var(--snc-accent-bright);}',
      '.snc-ritual-hex-summary{flex:1;min-width:0;font-size:12px;color:var(--snc-text-muted);line-height:1.45;}',
      '.snc-ritual-hex-summary strong{display:block;font-size:13.5px;color:var(--snc-text);letter-spacing:.08em;margin-bottom:2px;}',

      /* Stage B · 梅花易数 & 每日一签仪式面板 */
      '.snc-mh-wrap,.snc-daily-wrap{display:flex;flex-direction:column;gap:14px;width:100%;max-width:780px;margin:0 auto;padding:6px 4px;}',
      '.snc-mh-subbar{display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;}',
      '.snc-mh-subbtn{height:30px;padding:0 14px;border-radius:999px;border:1px solid var(--snc-border);background:rgba(255,255,255,.04);color:var(--snc-text-muted);font-size:12px;letter-spacing:.06em;cursor:pointer;transition:all .16s ease;}',
      '.snc-mh-subbtn:hover{border-color:var(--snc-accent-dim);color:var(--snc-text);}',
      '.snc-mh-subbtn.is-on{background:var(--snc-accent-dim);border-color:var(--snc-accent);color:var(--snc-accent-bright);font-weight:600;}',
      '.snc-mh-inputs{display:flex;align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:10px 14px;border-radius:12px;border:1px solid var(--snc-border);background:rgba(255,255,255,.03);}',
      '.snc-mh-field{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--snc-text-muted);}',
      '.snc-mh-in{height:32px;padding:0 10px;border-radius:8px;border:1px solid var(--snc-accent-dim);background:rgba(6,10,20,.72);color:var(--snc-text);font-size:13px;font-variant-numeric:tabular-nums;outline:none;width:82px;-moz-appearance:textfield;appearance:textfield;}',
      '.snc-mh-in::-webkit-inner-spin-button,.snc-mh-in::-webkit-outer-spin-button{-webkit-appearance:none;margin:0;}',
      '.snc-mh-in.is-wide{width:240px;}',
      '.snc-mh-in:focus{border-color:var(--snc-accent-bright);box-shadow:0 0 0 2px var(--snc-accent-dim);}',
      '.snc-mh-seednote{font-size:12px;color:var(--snc-accent-bright);letter-spacing:.06em;text-align:center;}',
      '.snc-mh-triptych{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;}',
      '.snc-mh-card{position:relative;padding:14px 12px;border-radius:12px;border:1px solid var(--snc-accent-dim);background:var(--snc-panel-bg);display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;}',
      '.snc-mh-card.is-main{border-color:var(--snc-accent);box-shadow:0 0 22px -10px var(--snc-accent-glow);}',
      '.snc-mh-role{font-size:10.5px;letter-spacing:.14em;color:var(--snc-accent);text-transform:uppercase;}',
      '.snc-mh-name{font-size:16px;font-weight:600;color:var(--snc-text);letter-spacing:.08em;}',
      '.snc-mh-bars{display:flex;flex-direction:column;gap:4px;width:68px;margin:4px 0;}',
      '.snc-mh-bar{height:5px;display:flex;gap:8px;position:relative;}',
      '.snc-mh-bar i{flex:1;border-radius:2px;background:var(--snc-accent);opacity:.85;}',
      '.snc-mh-bar.is-mv i{background:var(--snc-accent-bright);box-shadow:0 0 10px var(--snc-accent-glow);}',
      '.snc-mh-meta{font-size:11px;color:var(--snc-text-muted);}',
      '.snc-mh-verdict{padding:12px 16px;border-radius:12px;border:1px solid var(--snc-accent-dim);background:rgba(216,182,115,.08);display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}',
      '.snc-mh-vmain{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1;}',
      '.snc-mh-vmain strong{font-size:14px;color:var(--snc-accent-bright);letter-spacing:.06em;}',
      '.snc-mh-vmain span{font-size:12px;color:var(--snc-text-muted);line-height:1.45;}',
      '.snc-mh-pills{display:flex;align-items:center;gap:6px;flex-wrap:wrap;}',
      '.snc-mh-pill{padding:3px 9px;border-radius:999px;border:1px solid var(--snc-accent-dim);background:rgba(255,255,255,.04);font-size:11px;color:var(--snc-text);white-space:nowrap;}',
      '.snc-daily-card{padding:24px 22px;border-radius:16px;border:1px solid var(--snc-accent);background:radial-gradient(circle at 50% 24%,rgba(216,182,115,.14),transparent 65%),var(--snc-panel-bg);display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;}',
      '.snc-daily-seal{width:76px;height:76px;border-radius:50%;border:1.5px dashed rgba(223,125,99,.78);background:rgba(223,125,99,.12);display:grid;place-items:center;color:#f7b6a3;font-size:13px;font-weight:700;letter-spacing:.12em;box-shadow:inset 0 0 0 4px rgba(223,125,99,.14),0 0 24px -8px rgba(223,125,99,.45);}',
      '.snc-daily-streak{padding:4px 12px;border-radius:999px;border:1px solid var(--snc-accent-dim);background:rgba(216,182,115,.12);font-size:11.5px;color:var(--snc-accent-bright);font-variant-numeric:tabular-nums;}',
      '.snc-daily-title{font-size:20px;font-weight:600;color:var(--snc-text);letter-spacing:.1em;}',
      '.snc-daily-sub{font-size:12.5px;color:var(--snc-text-muted);max-width:460px;line-height:1.6;}',
      '.snc-ritual-tab.is-daily{border-color:rgba(216,182,115,.38);color:var(--snc-accent-bright);}',
      '.snc-ritual-tab.is-daily.is-active{color:#101524 !important;border-color:transparent !important;}',

      /* Stage C · 日本和纸朱印御神签仪式舞台（O1 浅草寺斜筒摇签 + 三层圆孔遮罩 + 和纸展开） */
      '.snc-om-stage{display:grid;grid-template-columns:.92fr 1.08fr;gap:18px;width:100%;max-width:820px;margin:0 auto;align-items:stretch;min-height:372px;}',
      '.snc-om-altar,.snc-om-preview{position:relative;border-radius:16px;padding:16px 18px;border:1px solid rgba(255,255,255,.1);background:linear-gradient(162deg,rgba(16,21,38,.78) 0%,rgba(8,11,22,.88) 100%);display:flex;flex-direction:column;}',
      '.snc-om-altar{align-items:center;justify-content:space-between;gap:10px;overflow:hidden;background:radial-gradient(circle at 50% 42%,rgba(200,75,49,.14) 0%,rgba(12,16,30,.86) 68%,rgba(7,10,20,.94) 100%);border-color:rgba(216,182,115,.26);}',
      '.snc-om-fx-canvas{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4;}',
      '.snc-om-alm-ribbon{position:relative;z-index:2;display:inline-flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;padding:4px 12px;border-radius:999px;border:1px solid rgba(216,182,115,.3);background:rgba(216,182,115,.08);font-size:11px;color:var(--snc-accent-bright);font-variant-numeric:tabular-nums;}',
      '.snc-om-cyl-wrap{position:relative;z-index:2;width:184px;height:224px;display:flex;align-items:center;justify-content:center;cursor:pointer;}',
      '.snc-om-cyl-svg{width:164px;height:224px;display:block;overflow:visible;filter:drop-shadow(0 14px 26px rgba(0,0,0,.62));transform-origin:50% 64%;transition:transform .28s var(--snc-ease-silk);}',
      '.snc-om-cyl-wrap:hover .snc-om-cyl-svg:not(.is-shaking){transform:translateY(-3px) rotate(-3deg);}',
      '.snc-om-cyl-svg.is-shaking{animation:snc-om-tilt-shake .72s cubic-bezier(.36,.07,.19,.97) both;}',
      '.snc-om-cyl-svg.is-settling{animation:snc-om-settle .42s var(--snc-ease-spring) both;}',
      '@keyframes snc-om-tilt-shake{0%{transform:translate(0,0) rotate(0deg);}12%{transform:translate(-10px,-14px) rotate(-36deg);}24%{transform:translate(-16px,6px) rotate(-44deg);}38%{transform:translate(-8px,-16px) rotate(-32deg);}52%{transform:translate(-15px,8px) rotate(-42deg);}66%{transform:translate(-6px,-12px) rotate(-28deg);}82%{transform:translate(4px,3px) rotate(8deg);}100%{transform:translate(0,0) rotate(0deg);}}',
      '@keyframes snc-om-settle{0%{transform:translateY(3px) rotate(5deg) scale(.985);}55%{transform:translateY(-2px) rotate(-1.5deg) scale(1.01);}100%{transform:translateY(0) rotate(0deg) scale(1);}}',
      '.snc-om-stick-g{transform:translateY(64px);opacity:0;}',
      '.snc-om-cyl-svg.has-stick .snc-om-stick-g{transform:translateY(0px);opacity:1;}',
      '.snc-om-cyl-svg.has-stick.is-emerging .snc-om-stick-g{animation:snc-om-stick-emerge .54s cubic-bezier(.18,1.18,.32,1) both;}',
      '@keyframes snc-om-stick-emerge{0%{transform:translateY(64px);opacity:.2;}22%{opacity:1;}74%{transform:translateY(-5px);opacity:1;}100%{transform:translateY(0px);opacity:1;}}',
      '.snc-om-hole-glow{opacity:0;transition:opacity .45s ease;}',
      '.snc-om-cyl-svg.has-stick .snc-om-hole-glow{opacity:.88;}',
      '.snc-om-preview{justify-content:space-between;gap:12px;perspective:900px;}',
      /* 宵仪暗夜殿堂内采用「烟墨和纸 × 沉朱鎏金」材质，彻底消除刺眼亮黄白块割裂感 */
      '.snc-om-preview.is-washi{background:radial-gradient(circle at 84% 14%,rgba(196,112,96,.13),transparent 52%),linear-gradient(166deg,rgba(22,26,40,.94) 0%,rgba(13,16,27,.97) 58%,rgba(10,13,22,.98) 100%);color:var(--snc-text);border-color:rgba(216,182,115,.36);box-shadow:0 16px 40px rgba(0,0,0,.52),inset 0 0 0 1px rgba(216,182,115,.14);}',
      '.snc-om-preview.is-washi.is-unfolding{transform-origin:50% 0%;animation:snc-om-washi-unfold .52s var(--snc-ease-silk) .14s both;}',
      '@keyframes snc-om-washi-unfold{0%{opacity:0;transform:rotateX(-14deg) translateY(10px) scaleY(.92);}100%{opacity:1;transform:rotateX(0deg) translateY(0) scaleY(1);}}',
      '.snc-om-washi-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding-bottom:8px;border-bottom:1px solid rgba(216,182,115,.22);}',
      '.snc-om-washi-num{font-size:12px;letter-spacing:.18em;color:var(--snc-accent-bright);font-weight:600;}',
      '.snc-om-washi-stamp{padding:2px 6px;border:1.3px solid rgba(214,134,120,.65);border-radius:3px;background:rgba(214,134,120,.10);color:#e4a599;font-size:10px;font-weight:700;letter-spacing:.12em;line-height:1.15;}',
      '.snc-om-washi-tier{font-size:34px;font-weight:700;letter-spacing:.18em;line-height:1.15;font-family:"Noto Serif JP","Songti SC","Noto Serif SC",serif;text-align:center;margin:2px 0;color:var(--snc-accent-bright) !important;text-shadow:0 0 22px rgba(216,182,115,.26);}',
      '.snc-om-washi-poem{position:relative;padding:10px 12px 10px 14px;border-radius:8px;background:rgba(216,182,115,.065);border:1px solid rgba(216,182,115,.15);font-size:13px;line-height:1.72;color:#eae4d8;font-family:"Noto Serif JP","Songti SC","Noto Serif SC",serif;}',
      '.snc-om-washi-poem::before{content:"";position:absolute;left:0;top:9px;bottom:9px;width:2px;border-radius:2px;background:#cf7f70;}',
      '.snc-om-washi-cta{background:linear-gradient(135deg,var(--snc-accent-bright) 0%,var(--snc-accent) 100%) !important;color:#0e121e !important;border-color:transparent !important;box-shadow:0 6px 22px var(--snc-accent-glow) !important;}',
      '.snc-om-washi-cta:hover{filter:brightness(1.06);}',
      '.snc-om-washi-mini{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.snc-om-washi-mcell{padding:7px 9px;border-radius:7px;background:rgba(255,255,255,.038);border:1px solid rgba(216,182,115,.18);font-size:11.5px;line-height:1.42;color:#dfe4ee;}',
      '.snc-om-washi-mcell span{display:inline-block;margin-right:5px;padding:0 4px;border-radius:3px;border:1px solid rgba(214,134,120,.45);color:#e2a296;font-size:10px;font-weight:700;}',
      '.snc-om-idle-box{display:flex;flex-direction:column;justify-content:center;gap:12px;flex:1;}',
      '.snc-om-idle-title{font-size:16px;font-weight:600;letter-spacing:.1em;color:var(--snc-accent-bright);}',
      '.snc-om-idle-desc{font-size:12.5px;line-height:1.68;color:var(--snc-text-muted);}',
      '.snc-om-idle-cards{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.snc-om-idle-kv{padding:10px 12px;border-radius:10px;border:1px solid var(--snc-accent-dim);background:rgba(255,255,255,.035);display:flex;flex-direction:column;gap:3px;}',
      '.snc-om-idle-kv span{font-size:10.5px;letter-spacing:.1em;color:var(--snc-accent);}',
      '.snc-om-idle-kv b{font-size:13px;color:var(--snc-text);font-weight:600;}',
      '.snc-om-idle-kv small{font-size:11px;color:var(--snc-text-muted);line-height:1.4;}',

      /* Stage C · 韩国四柱万世历排盘舞台 */
      '.snc-sj-stage{display:grid;grid-template-columns:1.02fr .98fr;gap:18px;width:100%;max-width:860px;margin:0 auto;align-items:stretch;min-height:368px;}',
      '.snc-sj-form,.snc-sj-preview{border-radius:16px;padding:15px 17px;border:1px solid rgba(255,255,255,.1);background:linear-gradient(162deg,rgba(14,19,35,.8) 0%,rgba(8,11,22,.9) 100%);display:flex;flex-direction:column;justify-content:space-between;gap:10px;}',
      '.snc-sj-row2{display:grid;grid-template-columns:1fr 1fr;gap:10px;}',
      '.snc-sj-lbl{display:flex;flex-direction:column;gap:5px;font-size:11px;letter-spacing:.08em;color:var(--snc-text-muted);}',
      '.snc-sj-lbl-row{display:flex;align-items:center;justify-content:space-between;gap:6px;}',
      '.snc-sj-in,.snc-sj-sel{width:100%;height:34px;padding:0 10px;border-radius:9px;border:1px solid var(--snc-accent-dim);background:rgba(6,10,20,.82);color:var(--snc-text);font-size:12.5px;font-variant-numeric:tabular-nums;outline:none;color-scheme:dark;}',
      '.snc-sj-in:focus,.snc-sj-sel:focus{border-color:var(--snc-accent-bright);box-shadow:0 0 0 2px var(--snc-accent-dim);}',
      '.snc-sj-in:disabled{opacity:.42;cursor:not-allowed;}',
      '.snc-sj-unk{display:inline-flex;align-items:center;gap:4px;font-size:10.5px;color:var(--snc-accent-bright);cursor:pointer;white-space:nowrap;}',
      '.snc-sj-seg{display:grid;grid-template-columns:1fr 1fr;gap:6px;}',
      '.snc-sj-segbtn,.snc-sj-tog{appearance:none;height:34px;padding:0 10px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:var(--snc-text-muted);font-size:12px;cursor:pointer;transition:all .18s ease;white-space:nowrap;}',
      '.snc-sj-segbtn.is-on,.snc-sj-tog.is-on{border-color:var(--snc-accent);background:var(--snc-accent-dim);color:var(--snc-accent-bright);font-weight:600;}',
      '.snc-sj-toggles{display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.snc-sj-era-box{padding:9px 12px;border-radius:10px;border:1px solid rgba(229,199,133,.32);background:rgba(229,199,133,.07);display:flex;flex-direction:column;gap:4px;}',
      '.snc-sj-era-top{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:11.5px;color:var(--snc-accent-bright);font-variant-numeric:tabular-nums;}',
      '.snc-sj-era-note{font-size:11px;color:var(--snc-text-muted);line-height:1.45;}',
      '.snc-sj-prev-hd{display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.08);}',
      '.snc-sj-prev-title{font-size:13.5px;font-weight:600;letter-spacing:.08em;color:var(--snc-accent-bright);}',
      '.snc-sj-prev-arch{font-size:11px;padding:2px 9px;border-radius:999px;border:1px solid var(--snc-accent-dim);background:rgba(255,255,255,.04);color:var(--snc-text);white-space:nowrap;}',
      '.snc-sj-mini-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;}',
      '.snc-sj-mcol{display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 4px;border-radius:10px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);}',
      '.snc-sj-mcol.is-day{border-color:rgba(229,199,133,.5);background:rgba(229,199,133,.06);}',
      '.snc-sj-mhd{font-size:10px;color:var(--snc-text-muted);letter-spacing:.06em;}',
      '.snc-sj-mgod{font-size:10px;color:var(--snc-accent-bright);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;}',
      '.snc-sj-mtile{width:100%;padding:6px 2px;border-radius:7px;display:flex;flex-direction:column;align-items:center;gap:1px;border:1px solid rgba(255,255,255,.12);}',
      '.snc-sj-mtile b{font-size:20px;line-height:1.1;font-family:"Noto Serif SC","Songti SC",serif;}',
      '.snc-sj-mtile em{font-style:normal;font-size:9.5px;opacity:.86;}',
      '.snc-sj-mtile.el-wood{background:rgba(126,184,158,.10);border-color:rgba(126,184,158,.38);color:#8bc4aa;}',
      '.snc-sj-mtile.el-fire{background:rgba(214,134,120,.10);border-color:rgba(214,134,120,.40);color:#dea094;}',
      '.snc-sj-mtile.el-earth{background:rgba(212,182,124,.10);border-color:rgba(212,182,124,.42);color:#dfc38d;}',
      '.snc-sj-mtile.el-metal{background:rgba(205,214,228,.08);border-color:rgba(205,214,228,.36);color:#dce3ee;}',
      '.snc-sj-mtile.el-water{background:rgba(133,168,204,.10);border-color:rgba(133,168,204,.40);color:#96b7d8;}',
      '.snc-sj-mtile.is-empty{background:rgba(255,255,255,.04);color:var(--snc-text-muted);}',
      '.snc-sj-elstrip{display:flex;flex-direction:column;gap:5px;}',
      '.snc-sj-elbar-row{display:flex;height:6px;border-radius:999px;overflow:hidden;gap:2px;background:rgba(255,255,255,.06);}',
      '.snc-sj-el-legend{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;font-size:10.5px;color:var(--snc-text-muted);}',
      '@media (max-width:760px){.snc-om-stage,.snc-sj-stage{grid-template-columns:1fr;}}',
      '@media (max-width:640px){.snc-mh-triptych{grid-template-columns:1fr;}}',

      /* 响应式适配 */
      '@media (max-width:860px){',
      '  .snc-ritual-header{grid-template-columns:1fr auto;grid-template-rows:auto auto;gap:10px;}',
      '  .snc-ritual-tabs{grid-column:1 / -1;justify-self:center;order:3;}',
      '  .snc-ritual-inner-grid{grid-template-columns:1fr;gap:14px;}',
      '  .snc-ritual-plate{max-height:210px;}',
      '  .snc-ritual-fan-arc{height:195px;}',
      '}',
      '@media (prefers-reduced-motion:reduce){',
      '  .snc-ritual-root *,.snc-ritual-cosmos::after{animation-duration:.01ms !important;transition-duration:.01ms !important;}',
      '}'
    ].join('\n');

    var styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
  }

  // =========================================================================
  // 宿主能力桥接（严格复用宿主契约，仅在宿主缺失时做最小安全兜底）
  // =========================================================================
  function resolveScheme(requested) {
    if (requested && VALID_SCHEMES[requested]) return requested;
    try {
      if (global.AstralCardSlots && typeof global.AstralCardSlots.getCardFrame === 'function') {
        var hostScheme = global.AstralCardSlots.getCardFrame();
        if (hostScheme && VALID_SCHEMES[hostScheme]) return hostScheme;
      }
    } catch (_) {}
    return 'c1';
  }

  function resolveSchemePalette(scheme) {
    var base = DEFAULT_SCHEME_PALETTES[scheme] || DEFAULT_SCHEME_PALETTES.c1;
    var out = {
      name: base.name,
      accent: base.accent,
      accentBright: base.accentBright,
      accentDim: base.accentDim,
      accentGlow: base.accentGlow,
      foilTint: base.foilTint,
      foilEdge: base.foilEdge
    };
    try {
      var metaMap = global.SNC_CARD_FRAMES && global.SNC_CARD_FRAMES.meta;
      var meta = metaMap && metaMap[scheme];
      if (meta && typeof meta === 'object') {
        if (meta.name || meta.label || meta.title) out.name = meta.name || meta.label || meta.title;
        if (meta.accent || meta.primary || meta.color) out.accent = meta.accent || meta.primary || meta.color;
        if (meta.accentBright || meta.highlight || meta.light) out.accentBright = meta.accentBright || meta.highlight || meta.light;
        if (meta.glow) out.accentGlow = meta.glow;
      }
    } catch (_) {}
    return out;
  }

  function renderHostCardBackSvg(scheme, uid) {
    try {
      if (global.SNC_CARD_FRAMES && typeof global.SNC_CARD_FRAMES.renderBackSvg === 'function') {
        var svg = global.SNC_CARD_FRAMES.renderBackSvg(scheme, uid);
        if (typeof svg === 'string' && svg.indexOf('<svg') !== -1) return svg;
      }
    } catch (_) {}
    // 宿主未挂载时的离线最小对称卡背兜底
    var palette = resolveSchemePalette(scheme);
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 610" aria-hidden="true">' +
        '<rect width="380" height="610" rx="22" fill="#0b1020"/>' +
        '<rect x="16" y="16" width="348" height="578" rx="14" fill="none" stroke="' + palette.accent + '" stroke-width="2" stroke-opacity="0.72"/>' +
        '<rect x="28" y="28" width="324" height="554" rx="10" fill="none" stroke="' + palette.accent + '" stroke-width="1" stroke-opacity="0.35"/>' +
        '<circle cx="190" cy="305" r="88" fill="none" stroke="' + palette.accent + '" stroke-width="1.6" stroke-opacity="0.68"/>' +
        '<polygon points="190,190 250,305 190,420 130,305" fill="none" stroke="' + palette.accentBright + '" stroke-width="1.4" stroke-opacity="0.72"/>' +
        '<circle cx="190" cy="305" r="14" fill="' + palette.accent + '" fill-opacity="0.75"/>' +
      '</svg>'
    );
  }

  var _tarot78Promise = null;
  function ensureTarot78Loaded(cb) {
    if (global.SNC_TAROT78) {
      if (cb) cb(global.SNC_TAROT78);
      return;
    }
    if (!_tarot78Promise) {
      _tarot78Promise = new Promise(function (resolve) {
        var s = document.createElement('script');
        s.src = 'shared/oracle-tarot78-data.js?v=20261227d';
        s.async = true;
        s.onload = function () { resolve(global.SNC_TAROT78 || null); };
        s.onerror = function () { resolve(null); };
        document.head.appendChild(s);
      });
    }
    state.tarot78Loading = true;
    _tarot78Promise.then(function (api) {
      state.tarot78Loading = false;
      if (cb) cb(api);
    });
  }

  function getActiveTarotDeck() {
    if (state.deckMode === 'rws78' && global.SNC_TAROT78) {
      var T = global.SNC_TAROT78;
      var lang = ritualLang();
      return T.DECK_78.map(function (c) {
        var rd = T.getCardReading(c, false, lang);
        return {
          raw: c,
          id: c.id,
          numeral: c.roman,
          name: rd.name,
          en: rd.nameEn,
          imgUrl: rd.imgUrl,
          glyph: '✦',
          isRws78: true
        };
      });
    }
    return getHostTarotDeck();
  }

  function activeSpreadSlotDefs(spread) {
    if (global.SNC_TAROT78 && (spread === 5 || spread === 10 || state.deckMode === 'rws78')) {
      var def = global.SNC_TAROT78.getSpreadDef(spread, ritualLang());
      return def.slots.map(function (sl) {
        return { key: sl.key, pos: sl.pos, cross: sl.cross, label: sl.label, shortLabel: sl.label.split(' · ')[0] };
      });
    }
    if (spread === 5 || spread === 10) {
      var fallbackSlots = [];
      for (var fi = 0; fi < spread; fi++) {
        fallbackSlots.push({ key: 'p' + (fi + 1), label: '#' + (fi + 1), shortLabel: '#' + (fi + 1) });
      }
      return fallbackSlots;
    }
    return spreadSlotDefs(spread);
  }

  function getHostTarotDeck() {
    if (global.AstralCardSlots && typeof global.AstralCardSlots.getSurfaceDeck22 === 'function') {
      try {
        var engineDeck = global.AstralCardSlots.getSurfaceDeck22();
        if (Array.isArray(engineDeck) && engineDeck.length >= 22) {
          var engineMapped = engineDeck.slice(0, 22).map(function (item, idx) {
            return {
              raw: item,
              id: item.id != null ? item.id : idx,
              numeral: item.numeral || ROMAN_22[idx],
              name: item.name || ('大阿卡纳 ' + (item.numeral || ROMAN_22[idx])),
              en: item.en || '',
              glyph: item.glyph || '✦'
            };
          });
          /* 引擎牌堆也要本地化牌名：原来这里直接 return，非中文界面牌面仍是中文 */
          if (needsLocalData()) {
            var _nameMap = (global.SNC_TAROT_22_DATA && typeof global.SNC_TAROT_22_DATA.namesForLang === 'function')
              ? global.SNC_TAROT_22_DATA.namesForLang(ritualLang()) : {};
            engineMapped = engineMapped.map(function (c) {
              if (_nameMap[c.id]) c.name = _nameMap[c.id];
              return c;
            });
          }
          return engineMapped;
        }
      } catch (_) {}
    }
    var raw = global.SNC_TAROT_22_DATA;
    var list = [];
    if (Array.isArray(raw)) {
      list = raw.slice(0, 22);
    } else if (raw && Array.isArray(raw.NEW_ARCANA_SPECS)) {
      list = raw.NEW_ARCANA_SPECS.slice(0, 22);
    } else if (raw && typeof raw === 'object') {
      var keys = Object.keys(raw);
      for (var k = 0; k < keys.length && list.length < 22; k++) {
        list.push(raw[keys[k]]);
      }
    }
    var normalized = [];
    for (var i = 0; i < 22; i++) {
      var item = list[i];
      if (item && typeof item === 'object') {
        var id = item.id != null ? item.id : (item.key != null ? item.key : (item.code != null ? item.code : i));
        var numeral = item.roman || item.numeral || (item.number != null ? (ROMAN_22[item.number] || String(item.number)) : ROMAN_22[i]);
        normalized.push({
          raw: item,
          id: id,
          numeral: numeral,
          name: item.name || item.nameZh || item.zh || item.title || item.label || ('大阿卡纳 ' + numeral),
          en: item.en || item.fr || item.nameEn || item.enName || item.subtitle || '',
          glyph: item.glyph || item.symbol || item.icon || '✦'
        });
      } else {
        normalized.push({
          raw: item != null ? item : null,
          id: item != null ? item : i,
          numeral: ROMAN_22[i],
          name: '大阿卡纳 · ' + ROMAN_22[i],
          en: 'Major Arcana ' + ROMAN_22[i],
          glyph: '✦'
        });
      }
    }
    /* v3.15 · 非简体界面用本地化牌名（含 zh-TW 繁体） */
    if (needsLocalData()) {
      var nameMap = (global.SNC_TAROT_22_DATA && typeof global.SNC_TAROT_22_DATA.namesForLang === 'function')
        ? global.SNC_TAROT_22_DATA.namesForLang(ritualLang()) : {};
      normalized = normalized.map(function (c) {
        if (nameMap[c.id]) c.name = nameMap[c.id];
        return c;
      });
    }
    return normalized;
  }

  function lookupHostHexagram(binKey) {
    try {
      var yj = global.SNC_YIJING_64_DATA;
      var byKey = (yj && needsLocalData() && typeof yj.byBinKeyForLang === 'function') ? yj.byBinKeyForLang(ritualLang()) : (yj && yj.BY_KEY);
      if (byKey && Object.prototype.hasOwnProperty.call(byKey, binKey)) {
        return byKey[binKey];
      }
    } catch (_) {}
    return null;
  }

  function playHoverAudio(payload) {
    try {
      if (global._s7Audio && typeof global._s7Audio.playCardHover === 'function') {
        var idx = 0;
        if (typeof payload === 'number') idx = payload;
        else if (payload && typeof payload.index === 'number') idx = payload.index;
        else if (payload && typeof payload.slotIndex === 'number') idx = payload.slotIndex * 3;
        global._s7Audio.playCardHover(idx, 0, state.realm === 'inner');
      }
    } catch (_) {}
  }

  function playChimeAudio(payload) {
    try {
      if (global._s7Audio && typeof global._s7Audio.playOracleChime === 'function') {
        var isInner = (typeof payload === 'boolean') ? payload : (state.realm === 'inner');
        global._s7Audio.playOracleChime(isInner);
      }
    } catch (_) {}
  }

  function openHostModal(cardIdOrHex, opts) {
    try {
      var merged = Object.assign({
        reversed: false,
        realm: state.realm,
        question: state.question || '',
        fromRitual: true
      }, opts || {});
      if (global.SNC_ORACLE_CLOSURE && typeof global.SNC_ORACLE_CLOSURE.setPendingMeta === 'function') {
        global.SNC_ORACLE_CLOSURE.setPendingMeta({
          oracleType: merged.oracleType || (merged.realm === 'inner' ? 'liuyao' : 'tarot'),
          movingIndices: Array.isArray(merged.movingIndices) ? merged.movingIndices.slice() : [],
          rawLines: Array.isArray(merged.lines) ? merged.lines.slice() : null,
          meihua: merged.meihua || null,
          liuyao: merged.liuyao || null,
          isDaily: Boolean(merged.isDaily),
          streak: merged.streak || 0,
          autoOpenChart: Boolean(merged.autoOpenChart)
        });
      }
      var keepOpen = Boolean(merged.keepOpen);
      if (!keepOpen) close();
      if (global.AstralCardSlots && typeof global.AstralCardSlots.openModal === 'function') {
        global.AstralCardSlots.openModal(cardIdOrHex, merged);
      }
    } catch (_) {}
  }

  // =========================================================================
  // 核心算法与通用工具
  // =========================================================================
  function fisherYatesShuffle(arr) {
    var out = arr.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function schedule(fn, delay) {
    var token = state.sessionId;
    var id = global.setTimeout(function () {
      var idx = state.timers.indexOf(id);
      if (idx !== -1) state.timers.splice(idx, 1);
      if (!state.open || token !== state.sessionId) return;
      fn();
    }, delay);
    state.timers.push(id);
    return id;
  }

  function clearTimers() {
    while (state.timers.length) {
      global.clearTimeout(state.timers.pop());
    }
  }

  function clearFlyNodes() {
    while (state.flyNodes.length) {
      var node = state.flyNodes.pop();
      if (node && node.parentNode) node.parentNode.removeChild(node);
    }
  }

  // =========================================================================
  // 古铜钱 SVG 生成器（纯离线矢量 · 始终保持温润古青铜色泽，不随紫微色盘变紫）
  // =========================================================================
  function renderCoinSvg(idx, side, scheme) {
    var ins = COIN_INSCRIPTIONS[idx % COIN_INSCRIPTIONS.length];
    var uid = 'snc-coin-' + state.sessionId + '-' + idx + '-' + side;
    var isYang = side === 'yang';
    var rimColor = '#e4c580';
    var midColor = '#8a6530';
    var deepColor = '#291c0d';

    var innerDetail = isYang
      ? (
        '<path d="M26 24 C36 16, 64 16, 74 24" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.78" stroke-linecap="round"/>' +
        '<path d="M26 76 C36 84, 64 84, 74 76" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.78" stroke-linecap="round"/>' +
        '<path d="M24 30 C16 40, 16 60, 24 70" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.68" stroke-linecap="round"/>' +
        '<path d="M76 30 C84 40, 84 60, 76 70" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.68" stroke-linecap="round"/>' +
        '<circle cx="50" cy="20" r="2.2" fill="' + rimColor + '" fill-opacity="0.85"/>' +
        '<circle cx="50" cy="80" r="2.2" fill="' + rimColor + '" fill-opacity="0.85"/>'
      )
      : (
        '<text x="50" y="25" text-anchor="middle" fill="#f7e7c2" font-size="13" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.top + '</text>' +
        '<text x="50" y="84" text-anchor="middle" fill="#f7e7c2" font-size="13" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.bottom + '</text>' +
        '<text x="21" y="54.5" text-anchor="middle" fill="#f7e7c2" font-size="12.5" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.left + '</text>' +
        '<text x="79" y="54.5" text-anchor="middle" fill="#f7e7c2" font-size="12.5" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.right + '</text>'
      );

    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true">' +
        '<defs>' +
          '<radialGradient id="' + uid + '-g" cx="35%" cy="30%" r="72%">' +
            '<stop offset="0%" stop-color="' + rimColor + '"/>' +
            '<stop offset="56%" stop-color="' + midColor + '"/>' +
            '<stop offset="100%" stop-color="' + deepColor + '"/>' +
          '</radialGradient>' +
          '<mask id="' + uid + '-m">' +
            '<rect width="100" height="100" fill="#fff"/>' +
            '<rect x="37" y="37" width="26" height="26" rx="2.5" fill="#000"/>' +
          '</mask>' +
        '</defs>' +
        '<g mask="url(#' + uid + '-m)">' +
          '<circle cx="50" cy="50" r="47" fill="url(#' + uid + '-g)" stroke="' + rimColor + '" stroke-width="2.4"/>' +
          '<circle cx="50" cy="50" r="40" fill="none" stroke="' + rimColor + '" stroke-width="1.1" stroke-opacity="0.58"/>' +
          innerDetail +
        '</g>' +
        '<rect x="36.5" y="36.5" width="27" height="27" rx="2.5" fill="none" stroke="' + rimColor + '" stroke-width="2"/>' +
      '</svg>'
    );
  }

  // =========================================================================
  // DOM 构建与渲染
  // =========================================================================
  function ensureRoot() {
    injectStyles();
    var existing = document.getElementById(ROOT_ID);
    if (existing) {
      state.rootEl = existing;
      return existing;
    }
    var root = document.createElement('div');
    root.id = ROOT_ID;
    root.className = 'snc-ritual-root';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', R('玄穹仪式抽牌覆层'));

    root.addEventListener('click', function (e) {
      if (e.target === root) close();
    });

    document.body.appendChild(root);
    state.rootEl = root;
    return root;
  }

  function detectHostThemeMode() {
    try {
      return document.body.classList.contains('dark-hud') ? 'dark' : 'light';
    } catch (_) {
      return state.realm === 'surface' ? 'light' : 'dark';
    }
  }

  function applyThemeTokens(root, scheme) {
    var palette = resolveSchemePalette(scheme);
    var themeMode = detectHostThemeMode();
    var isLight = themeMode === 'light';
    root.setAttribute('data-scheme', scheme);
    root.setAttribute('data-realm', state.realm);
    root.setAttribute('data-theme-mode', themeMode);
    if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.getRitualThemeTokens === 'function') {
      var rt = global.SNC_TAROT_CELESTIAL.getRitualThemeTokens(isLight);
      root.setAttribute('data-palette', rt.paletteId);
      root.style.setProperty('--snc-shell-rgb', rt.shellRgb);
      root.style.setProperty('--snc-foot-rgb', rt.footRgb);
      if (rt.scrimBg) root.style.setProperty('--snc-scrim-bg', rt.scrimBg);
      else root.style.removeProperty('--snc-scrim-bg');
      root.style.setProperty('--snc-accent', rt.accent);
      root.style.setProperty('--snc-accent-bright', rt.accentBright);
      root.style.setProperty('--snc-accent-rgb', rt.accentRgb);
      root.style.setProperty('--snc-accent-dim', rt.accentDim);
      root.style.setProperty('--snc-accent-glow', rt.accentGlow);
      root.style.setProperty('--snc-text', rt.text);
      root.style.setProperty('--snc-text-muted', rt.textMuted);
      root.style.setProperty('--snc-primary-bg', rt.primaryBg);
      root.style.setProperty('--snc-primary-fg', rt.primaryFg);
    } else if (isLight) {
      root.style.removeProperty('--snc-accent');
      root.style.removeProperty('--snc-accent-bright');
      root.style.removeProperty('--snc-accent-dim');
      root.style.removeProperty('--snc-accent-glow');
    } else {
      root.style.setProperty('--snc-accent', palette.accent);
      root.style.setProperty('--snc-accent-bright', palette.accentBright);
      root.style.setProperty('--snc-accent-dim', palette.accentDim);
      root.style.setProperty('--snc-accent-glow', palette.accentGlow);
    }
    root.style.setProperty('--snc-foil-tint', palette.foilTint);
    root.style.setProperty('--snc-foil-edge', palette.foilEdge);
    return palette;
  }

  function defaultSajuCityForLang() {
    var c = String(ritualLang() || '').toLowerCase();
    if (c.indexOf('ko') === 0) return 'seoul';
    if (c.indexOf('ja') === 0) return 'tokyo';
    if (c.indexOf('zh') === 0) return 'beijing';
    return 'seoul';
  }

  function defaultInnerModeForLang() {
    var c = String(ritualLang() || '').toLowerCase();
    if (c.indexOf('ja') === 0) return 'omikuji';
    if (c.indexOf('ko') === 0) return 'saju';
    return 'manual';
  }

  function orderedInnerModes() {
    var c = String(ritualLang() || '').toLowerCase();
    if (c.indexOf('ja') === 0) return ['omikuji', 'manual', 'daily', 'auto', 'meihua', 'saju'];
    if (c.indexOf('ko') === 0) return ['saju', 'manual', 'daily', 'auto', 'meihua', 'omikuji'];
    return ['manual', 'meihua', 'daily', 'auto', 'omikuji', 'saju'];
  }

  function detectWorld() {
    return 'astral';
  }

  function renderOverlay() {
    var root = ensureRoot();
    var palette = applyThemeTokens(root, state.scheme);
    var isSurface = state.realm === 'surface';
    var defaultInnerPrompt = state.innerMode === 'meihua'
      ? R('以时数心念瞬时成卦，体用五行照见过程与结局')
      : (state.innerMode === 'omikuji'
        ? R('凝神摇动木签筒，抽取今日和纸朱印御神签与六曜九星')
        : (state.innerMode === 'saju'
          ? R('输入生辰与出生地，离线精算真太阳时校正四柱八字与十年大运')
          : (state.innerMode === 'daily'
            ? R('以今日干支历序定象，每日唯得一签并与星盘金星联动')
            : R('诚心起念，掷铜钱六次以成周易本卦'))));
    var questionText = state.question
      ? state.question
      : (isSurface ? R('静心凝念，择取与你共振的命运牌面') : defaultInnerPrompt);
    var realmBadgeText = isSurface
      ? R('✦ 昼仪 · 塔罗盲扇')
      : (state.innerMode === 'meihua'
        ? R('☯ 宵仪 · 梅花易数')
        : (state.innerMode === 'omikuji'
          ? R('⛩ 宵仪 · 和纸御神签')
          : (state.innerMode === 'saju'
            ? R('☯ 宵仪 · 四柱万世历')
            : (state.innerMode === 'daily' ? R('✦ 宵仪 · 每日一签') : R('☯ 宵仪 · 周易金钱课')))));

    var INNER_TAB_LABELS = {
      manual: R('六掷铜钱'),
      auto: R('一念起卦'),
      meihua: R('梅花易数'),
      omikuji: R('御神签'),
      saju: R('四柱万世历'),
      daily: '✦ ' + R('每日一签')
    };

    var allInner = orderedInnerModes();
    var primaryInner = allInner.slice(0, 3);
    var moreInner = allInner.slice(3);
    var moreActive = moreInner.indexOf(state.innerMode) !== -1;
    var moreLabel = moreActive ? (INNER_TAB_LABELS[state.innerMode] + ' ▾') : (R('更多仪轨') + ' ▾');

    var tabsHtml = isSurface
      ? (
        '<div class="snc-ritual-tabs" role="tablist" aria-label="' + escapeHtml(R('塔罗牌阵切换')) + '">' +
          '<button type="button" class="snc-ritual-tab' + (state.spread === 1 ? ' is-active' : '') + '" data-action="spread" data-value="1">' + escapeHtml(R('单牌直占')) + '</button>' +
          '<button type="button" class="snc-ritual-tab' + (state.spread === 3 ? ' is-active' : '') + '" data-action="spread" data-value="3">' + escapeHtml(R('圣三角 · 3牌')) + '</button>' +
          '<button type="button" class="snc-ritual-tab' + (state.spread === 5 ? ' is-active' : '') + '" data-action="spread" data-value="5">' + escapeHtml(R('五牌十字')) + '</button>' +
          '<button type="button" class="snc-ritual-tab' + (state.spread === 10 ? ' is-active' : '') + '" data-action="spread" data-value="10">' + escapeHtml(R('凯尔特十字 · 10牌')) + '</button>' +
          '<button type="button" class="snc-ritual-tab is-daily" data-action="claim-daily-surface">✦ ' + escapeHtml(R('每日一签')) + '</button>' +
        '</div>'
      )
      : (
        '<div class="snc-ritual-tabs" role="tablist" aria-label="' + escapeHtml(R('周易起卦模式')) + '">' +
          primaryInner.map(function (mKey) {
            return '<button type="button" class="snc-ritual-tab' +
              (mKey === 'daily' ? ' is-daily' : '') +
              (state.innerMode === mKey ? ' is-active' : '') +
              '" data-action="inner-mode" data-value="' + mKey + '">' +
              escapeHtml(INNER_TAB_LABELS[mKey]) + '</button>';
          }).join('') +
          '<div class="snc-ritual-more-wrap">' +
            '<button type="button" class="snc-ritual-tab' + (moreActive ? ' is-active' : '') + '" data-action="toggle-more-inner" aria-expanded="' + (state.moreMenuOpen ? 'true' : 'false') + '">' +
              escapeHtml(moreLabel) +
            '</button>' +
            '<div class="snc-ritual-more-menu"' + (state.moreMenuOpen ? '' : ' hidden') + '>' +
              moreInner.map(function (mKey) {
                var ico = mKey === 'omikuji' ? '⛩ ' : (mKey === 'saju' ? '☯ ' : (mKey === 'auto' ? '⚡ ' : ''));
                return '<button type="button" class="snc-ritual-more-item' + (state.innerMode === mKey ? ' is-active' : '') + '" data-action="inner-mode" data-value="' + mKey + '">' +
                  escapeHtml(ico + INNER_TAB_LABELS[mKey]) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
        '</div>'
      );

    var isKoLang = String(ritualLang() || '').toLowerCase().indexOf('ko') === 0;
    var archiveBtnHtml = '<button type="button" class="snc-ritual-quick" data-action="open-tarot-archive">📖 ' + escapeHtml(isZhUi() ? '典籍原画志' : 'Archive') + '</button>';
    var quickRightHtml = isSurface
      ? (archiveBtnHtml + (isKoLang
        ? '<button type="button" class="snc-ritual-quick" data-action="jump-inner-mode" data-value="saju">☯ ' + escapeHtml(R('四柱万世历')) + '</button>' +
          '<button type="button" class="snc-ritual-quick" data-action="jump-inner-mode" data-value="omikuji">⛩ ' + escapeHtml(R('御神签')) + '</button>'
        : '<button type="button" class="snc-ritual-quick" data-action="jump-inner-mode" data-value="omikuji">⛩ ' + escapeHtml(R('御神签')) + '</button>' +
          '<button type="button" class="snc-ritual-quick" data-action="jump-inner-mode" data-value="saju">☯ ' + escapeHtml(R('四柱万世历')) + '</button>'))
      : (state.originRealm === 'surface'
        ? '<button type="button" class="snc-ritual-quick" data-action="return-surface">← ' + escapeHtml(R('返回塔罗')) + '</button>'
        : '');

    root.innerHTML =
      '<div class="snc-ritual-cosmos" aria-hidden="true"></div>' +
      '<div class="snc-ritual-shell">' +
        '<header class="snc-ritual-header">' +
          '<div class="snc-ritual-brand">' +
            '<span class="snc-ritual-realm-tag">' + escapeHtml(realmBadgeText) + '</span>' +
          '</div>' +
          tabsHtml +
          '<div class="snc-ritual-header-right">' +
            quickRightHtml +
            '<button type="button" class="snc-ritual-close" data-action="close" aria-label="' + escapeHtml(R('关闭抽牌覆层')) + '">×</button>' +
          '</div>' +
        '</header>' +
        '<div class="snc-ritual-question-bar">' +
          '<span class="snc-ritual-question-glyph">❖</span>' +
          '<span class="snc-ritual-question-text" title="' + escapeHtml(questionText) + '">' + escapeHtml(questionText) + '</span>' +
          '<span class="snc-ritual-question-glyph">❖</span>' +
        '</div>' +
        '<main class="snc-ritual-body">' +
          (isSurface ? buildSurfaceBodyHtml() : buildInnerBodyHtml()) +
        '</main>' +
        '<footer class="snc-ritual-footer">' +
          (isSurface ? buildSurfaceFooterHtml() : buildInnerFooterHtml()) +
        '</footer>' +
      '</div>';

    bindOverlayEvents(root);

    if (isSurface) {
      layoutFanCards(false);
    }
  }

  // =========================================================================
  // 表世界：HTML 构建、扇面排布、洗牌与飞牌翻面
  // =========================================================================
  function renderTarotFaceArtHtml(card, reversed) {
    if (card && card.imgUrl) {
      var rotS = reversed ? ' style="transform:rotate(180deg);"' : '';
      return '<div class="snc-ritual-slot-art is-rws"' + rotS + ' aria-hidden="true"><img src="' + escapeHtml(card.imgUrl) + '" alt="' + escapeHtml(card.en || card.name || '') + '"/></div>';
    }
    var artSvg = '';
    var isGlyphOnly = false;
    try {
      var idKey = card && (card.id != null ? String(card.id) : (card.numeral ? String(card.numeral) : ''));
      var numKey = card && card.numeral ? String(card.numeral) : '';
      var gMap = (typeof GEMINI_VERIFIED_SVGS !== 'undefined' && GEMINI_VERIFIED_SVGS) || global.GEMINI_VERIFIED_SVGS || null;
      var t22Map = (global.SNC_TAROT_22_DATA && global.SNC_TAROT_22_DATA.NEW_ARCANA_SVGS) || null;
      var rawArt = (gMap && (gMap[idKey] || gMap[numKey])) || (t22Map && (t22Map[idKey] || t22Map[numKey])) || '';
      if (typeof rawArt === 'string' && rawArt.indexOf('<svg') !== -1) {
        artSvg = rawArt.replace(/#ffffff/gi, 'var(--snc-accent-bright,#f4e4c1)');
      } else {
        var esoMap = (typeof S7_ESOTERIC_PATHS !== 'undefined' && S7_ESOTERIC_PATHS) || global.S7_ESOTERIC_PATHS || null;
        var gKey = (card && (card.glyph || (card.raw && card.raw.esotericIcon))) || '';
        var ico = esoMap && gKey ? esoMap[gKey] : null;
        if (ico && ico.d) {
          isGlyphOnly = true;
          artSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (ico.vb || '0 0 24 24') + '" aria-hidden="true">' +
            '<path d="' + ico.d + '" fill="var(--snc-accent-bright,#f4e4c1)"/></svg>';
        }
      }
    } catch (_) {}
    if (!artSvg) {
      isGlyphOnly = true;
      var fallbackChar = (card && card.glyph && !/^(sign-|planet-|trigram-)/.test(String(card.glyph))) ? String(card.glyph) : '✦';
      artSvg = '<span style="font-size:24px;color:var(--snc-accent-bright);">' + escapeHtml(fallbackChar) + '</span>';
    }
    var rotStyle = reversed ? ' style="transform:rotate(180deg);"' : '';
    return '<div class="snc-ritual-slot-art' + (isGlyphOnly ? ' is-glyph-only' : '') + '"' + rotStyle + ' aria-hidden="true">' + artSvg + '</div>';
  }

  function renderMiniSpreadSlot(slotIdx, slotDef, isCross) {
    var sd = slotDef || { label: '#' + (slotIdx + 1) };
    var pick = state.picks[slotIdx];
    var isNext = !pick && slotIdx === state.picks.length && !state.surfaceComplete;
    var cls = 'snc-mcard-slot' +
      (pick ? ' is-filled' : '') +
      (isNext ? ' is-next' : '') +
      (isCross ? ' is-cross' : '') +
      (pick && pick.reversed ? ' is-rev' : '');
    var inner;
    if (pick) {
      var isLight = detectHostThemeMode() === 'light';
      if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml === 'function') {
        if (isCross) {
          inner = '<div class="snc-cc-mini-cross-host">' +
              global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml(pick.card, {
                reversed: pick.reversed, isLight: isLight, scheme: state.scheme, showIndex: false, isCross: true
              }) +
            '</div>';
        } else {
          inner = global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml(pick.card, {
            reversed: pick.reversed, isLight: isLight, scheme: state.scheme, showIndex: false, isCross: false
          });
        }
      } else {
        inner = '<img loading="eager" decoding="sync" src="' + escapeHtml(pick.card.imgUrl || '') + '" alt="' + escapeHtml(pick.card.name || '') + '"/>' +
          '<span class="snc-mcard-idx">' + (slotIdx + 1) + '</span>' +
          (pick.reversed ? '<span class="snc-mcard-rev">' + escapeHtml(R('逆位')) + '</span>' : '');
      }
    } else {
      inner = '<span class="snc-mcard-ph">' + (slotIdx + 1) + '</span>';
    }
    return '<div class="' + cls + '" data-slot-index="' + slotIdx + '" data-action="' + (pick ? 'inspect-slot' : '') + '" title="' + escapeHtml(sd.label + (pick ? (' · ' + pick.card.name) : '')) + '">' + inner + '</div>';
  }

  function buildSurfaceSlotsHtml() {
    var slotDefs = activeSpreadSlotDefs(state.spread);
    if (state.spread === 10) {
      var sdAt = function (k) { return slotDefs[k] || { label: '#' + (k + 1) }; };
      var crossCell = function (posCls, k) {
        var sd = sdAt(k);
        return '<div class="snc-cc-cell ' + posCls + '">' +
          renderMiniSpreadSlot(k, sd, false) +
          '<span class="snc-mcard-lbl">' + escapeHtml(sd.label) + '</span>' +
        '</div>';
      };
      var coreCapHtml = '<span class="snc-mcard-lbl">' + escapeHtml(sdAt(0).shortLabel + ' · ' + sdAt(1).shortLabel) + '</span>';
      var staffRows = [9, 8, 7, 6].map(function (idx) {
        var sd = sdAt(idx);
        var pk = state.picks[idx];
        return '<div class="snc-cc-staff-row">' +
          renderMiniSpreadSlot(idx, sd, false) +
          '<div class="snc-cc-staff-lbl"><b>' + escapeHtml(sd.label) + '</b>' +
            escapeHtml(pk ? pk.card.name : R('待启')) +
          '</div>' +
        '</div>';
      }).join('');
      return '<section class="snc-ritual-slots snc-cc-board" aria-label="' + escapeHtml(R('凯尔特十字 · 10牌')) + '">' +
        '<div class="snc-cc-cross">' +
          crossCell('pos-cc-5', 4) +
          crossCell('pos-cc-4', 3) +
          '<div class="snc-cc-cell pos-cc-core">' +
            '<div class="snc-cc-core-stack">' + renderMiniSpreadSlot(0, sdAt(0), false) + renderMiniSpreadSlot(1, sdAt(1), true) + '</div>' +
            coreCapHtml +
          '</div>' +
          crossCell('pos-cc-6', 5) +
          crossCell('pos-cc-3', 2) +
        '</div>' +
        '<div class="snc-cc-staff">' + staffRows + '</div>' +
      '</section>';
    }
    if (state.spread === 5) {
      var order5 = [
        { idx: 3, cls: 'pos-top' },
        { idx: 1, cls: 'pos-left' },
        { idx: 0, cls: 'pos-center' },
        { idx: 2, cls: 'pos-right' },
        { idx: 4, cls: 'pos-bottom' }
      ];
      return '<section class="snc-ritual-slots snc-t5-board" aria-label="' + escapeHtml(R('五牌十字')) + '">' +
        order5.map(function (it) {
          var sd = slotDefs[it.idx] || { label: '#' + (it.idx + 1) };
          var pk = state.picks[it.idx];
          return '<div class="snc-t5-cell ' + it.cls + '">' +
            renderMiniSpreadSlot(it.idx, sd, false) +
            '<span class="snc-mcard-lbl">' + escapeHtml(sd.label) + '</span>' +
          '</div>';
        }).join('') +
      '</section>';
    }
    var slotsHtml = '<section class="snc-ritual-slots' + (state.spread === 1 ? ' is-single' : '') + '" aria-label="' + escapeHtml(R('已抽卡槽')) + '">';
    for (var s = 0; s < slotDefs.length; s++) {
      var pick = state.picks[s];
      var isNext = !pick && s === state.picks.length && !state.surfaceComplete;
      var cls = 'snc-ritual-slot' + (pick ? ' is-filled' : '') + (isNext ? ' is-next' : '');
      var innerHtml;
      if (pick) {
        innerHtml = buildFilledSlotCardHtml(pick.card, pick.reversed);
      } else {
        innerHtml =
          '<div class="snc-ritual-slot-placeholder">' +
            '<span class="snc-ritual-slot-placeholder-icon">✧</span>' +
            '<span>' + escapeHtml(slotDefs[s].shortLabel) + '</span>' +
          '</div>';
      }
      slotsHtml +=
        '<div class="' + cls + '" data-slot-index="' + s + '">' +
          '<div class="snc-ritual-slot-frame" data-action="' + (pick ? 'inspect-slot' : '') + '" data-slot-index="' + s + '">' +
            innerHtml +
          '</div>' +
          '<span class="snc-ritual-slot-label">' + escapeHtml(slotDefs[s].label) + '</span>' +
        '</div>';
    }
    slotsHtml += '</section>';
    return slotsHtml;
  }

  function buildFilledSlotCardHtml(card, reversed) {
    if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml === 'function') {
      return global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml(card, {
        reversed: Boolean(reversed),
        isLight: detectHostThemeMode() === 'light',
        scheme: state.scheme
      });
    }
    return '<div class="snc-ritual-slot-card' + (reversed ? ' is-reversed' : '') + '">' +
      '<span class="snc-ritual-slot-numeral">' + escapeHtml(card.numeral) + '</span>' +
      renderTarotFaceArtHtml(card, false) +
      '<div class="snc-ritual-slot-meta">' +
        '<div class="snc-ritual-slot-name">' + escapeHtml(card.name) + '</div>' +
        (card.en ? '<div class="snc-ritual-slot-en">' + escapeHtml(card.en) + '</div>' : '') +
      '</div>' +
      '<span class="snc-ritual-orient-badge' + (reversed ? ' is-reversed' : '') + '">' + escapeHtml(reversed ? R('逆位') : R('正位')) + '</span>' +
    '</div>';
  }

  function buildSurfaceBodyHtml() {
    var zh = isZhUi();
    var deckStrip =
      '<div class="snc-deck-strip">' +
        '<button type="button" class="snc-deck-pill' + (state.deckMode === 'marseille22' ? ' is-on' : '') + '" data-action="deck-mode" data-value="marseille22"' + (state.spread >= 5 ? ' disabled' : '') + '>' + escapeHtml(zh ? '星穹星图 · 马赛 22' : R('星穹金线 · 马赛 22')) + '</button>' +
        '<button type="button" class="snc-deck-pill' + (state.deckMode === 'rws78' ? ' is-on' : '') + '" data-action="deck-mode" data-value="rws78">' + escapeHtml(zh ? '星穹全牌 · 韦特 78' : 'Celestial · RWS 78') + '</button>' +
      '</div>';

    var slotsHtml = '<div class="snc-ritual-spread-zone">' + buildSurfaceSlotsHtml() + '</div>';
    var isCompactFan = state.spread >= 5;
    var isFanDone = isCompactFan && state.surfaceComplete;
    var fanCount = Math.min(22, state.deck.length);
    var fanHtml = '<section class="snc-ritual-fan-stage' + (isCompactFan ? ' is-compact' : '') + (isFanDone ? ' is-done' : '') + '" aria-label="' + escapeHtml(R('22 张大阿卡纳盲扇')) + '"><div class="snc-ritual-fan-arc">';
    for (var i = 0; i < fanCount; i++) {
      var isPicked = !!state.pickedIndices[i];
      var locked = state.surfaceComplete || state.shuffling || state.animatingPick || state.autoDealing;
      var cardCls = 'snc-ritual-fan-card' + (isPicked ? ' is-picked' : '') + (locked ? ' is-locked' : '');
      var uid = 'snc-fan-' + state.sessionId + '-' + i;
      var backSvg = renderHostCardBackSvg(state.scheme, uid);
      fanHtml +=
        '<button type="button" class="' + cardCls + '" data-action="pick-card" data-card-index="' + i + '" ' +
          'style="z-index:' + (10 + i) + ';" aria-label="' + escapeHtml(R('第 {n} 张盲牌', { n: i + 1 })) + '">' +
          '<div class="snc-ritual-fan-card-inner">' + backSvg + '</div>' +
        '</button>';
    }
    fanHtml += '</div></section>';

    return deckStrip + slotsHtml + fanHtml;
  }

  function buildSurfaceFooterHtml() {
    var total = state.spread;
    var count = state.picks.length;
    var deckNote = state.deckMode === 'rws78' ? R('1909 韦特 78 牌') : R('马赛 22 秘仪');
    var statusText;
    if (state.shuffling) {
      statusText = R('正在以 Fisher-Yates 星轨洗牌重排…');
    } else if (state.surfaceComplete) {
      statusText = R('牌阵已定 · 点击上方牌面可随时重阅签文');
    } else {
      statusText = deckNote + ' · ' + R('已择 {c} / {t} 牌 · 逆位机制：{r}', {
        c: count, t: total, r: state.allowReversed ? R('开启（约30%）') : R('关闭')
      });
    }

    var actions = '';
    if (!state.surfaceComplete) {
      actions +=
        '<button type="button" class="snc-ritual-btn" data-action="shuffle"' +
          (state.shuffling || state.animatingPick || state.autoDealing || count > 0 ? ' disabled' : '') +
        '>' + escapeHtml(R('↻ 洗牌重排')) + '</button>';
      if (state.spread >= 3) {
        actions +=
          '<button type="button" class="snc-ritual-btn is-primary" data-action="auto-deal-spread"' +
            (state.shuffling || state.animatingPick || state.autoDealing ? ' disabled' : '') +
          '>' + escapeHtml(R('✦ 一键发满牌阵')) + '</button>';
      }
    } else {
      actions +=
        '<button type="button" class="snc-ritual-btn" data-action="reset-surface">' + escapeHtml(R('↻ 重新起占')) + '</button>' +
        '<button type="button" class="snc-ritual-btn is-primary" data-action="open-primary-modal">' + escapeHtml(state.deckMode === 'rws78' || state.spread >= 5 ? R('✦ 启封全牌阵详析') : R('✦ 查看完整签文')) + '</button>';
    }

    return (
      '<div class="snc-ritual-status"><span class="snc-ritual-dot"></span><span>' + escapeHtml(statusText) + '</span></div>' +
      '<div class="snc-ritual-actions">' + actions + '</div>'
    );
  }

  function layoutFanCards(staggered) {
    if (!state.rootEl || state.realm !== 'surface') return;
    var arcEl = state.rootEl.querySelector('.snc-ritual-fan-arc');
    if (!arcEl) return;
    var allCards = arcEl.querySelectorAll('.snc-ritual-fan-card');
    var cards = [];
    for (var ci = 0; ci < allCards.length; ci++) {
      if (!allCards[ci].classList.contains('is-picked')) cards.push(allCards[ci]);
    }
    var n = cards.length;
    if (!n) return;

    var stageW = Math.max(300, arcEl.clientWidth || 760);
    var isCompact = state.spread >= 5;
    var cardW = isCompact
      ? Math.max(38, Math.min(44, Math.round(stageW * 0.042)))
      : Math.max(64, Math.min(82, Math.round(stageW * 0.080)));
    var maxAngle = isCompact ? 14 : 24;
    var maxSpanX = Math.max(120, Math.min(isCompact ? 340 : 380, (stageW - cardW) * 0.44));
    var radiusY = isCompact
      ? Math.max(12, Math.min(18, stageW * 0.018))
      : Math.max(58, Math.min(92, stageW * 0.092));

    for (var i = 0; i < n; i++) {
      var cardEl = cards[i];
      var norm = n > 1 ? ((i / (n - 1)) * 2 - 1) : 0; // -1 .. +1
      var angleDeg = norm * maxAngle;
      var rad = angleDeg * Math.PI / 180;
      var x = (Math.sin(rad) / Math.sin(maxAngle * Math.PI / 180)) * maxSpanX;
      var y = (1 - Math.cos(rad)) * radiusY;

      cardEl.style.setProperty('--snc-card-w', cardW + 'px');
      cardEl.style.setProperty('--fan-angle', angleDeg.toFixed(2) + 'deg');
      cardEl.style.setProperty('--fan-x', x.toFixed(1) + 'px');
      cardEl.style.setProperty('--fan-y', y.toFixed(1) + 'px');
      cardEl.style.setProperty('--fan-delay', staggered ? (Math.abs(i - 10.5) * 16).toFixed(0) + 'ms' : '0ms');
      cardEl.style.setProperty('--converge-rot', ((i - 10.5) * 0.45).toFixed(2) + 'deg');
      cardEl.style.setProperty('--converge-delay', (i * 8) + 'ms');
    }
  }

  function triggerShuffle() {
    if (state.shuffling || state.animatingPick || state.picks.length > 0 || !state.rootEl) return;
    state.shuffling = true;
    playHoverAudio({ type: 'shuffle-start' });
    updateSurfaceFooter();

    var cards = state.rootEl.querySelectorAll('.snc-ritual-fan-card');
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.add('is-converged', 'is-locked');
    }

    // 收敛完成 -> Fisher-Yates 真洗牌 -> 弹簧重新展开
    schedule(function () {
      state.deck = fisherYatesShuffle(state.deck);
      playChimeAudio({ type: 'shuffle-spread', count: state.deck.length });

      layoutFanCards(true);
      var refreshed = state.rootEl.querySelectorAll('.snc-ritual-fan-card');
      for (var j = 0; j < refreshed.length; j++) {
        refreshed[j].classList.remove('is-converged');
      }

      schedule(function () {
        state.shuffling = false;
        var doneCards = state.rootEl.querySelectorAll('.snc-ritual-fan-card');
        for (var k = 0; k < doneCards.length; k++) {
          doneCards[k].classList.remove('is-locked');
          doneCards[k].style.setProperty('--fan-delay', '0ms');
        }
        updateSurfaceFooter();
      }, 560);
    }, 430);
  }

  function handlePickCard(cardIndex, btnEl) {
    if (state.shuffling || state.animatingPick || state.autoDealing || state.surfaceComplete) return;
    if (state.pickedIndices[cardIndex]) return;
    var slotDefs = activeSpreadSlotDefs(state.spread);
    var targetSlotIdx = state.picks.length;
    if (targetSlotIdx >= slotDefs.length) return;

    var card = state.deck[cardIndex];
    if (!card) return;

    state.animatingPick = true;
    state.pickedIndices[cardIndex] = true;
    var reversed = state.allowReversed ? (Math.random() < REVERSED_PROBABILITY) : false;

    playChimeAudio({ type: 'card-pick', slotIndex: targetSlotIdx, reversed: reversed });

    var slotFrameEl = state.rootEl.querySelector('.snc-ritual-slot[data-slot-index="' + targetSlotIdx + '"] .snc-ritual-slot-frame') ||
      state.rootEl.querySelector('.snc-mcard-slot[data-slot-index="' + targetSlotIdx + '"]');
    var innerBtn = btnEl.querySelector('.snc-ritual-fan-card-inner') || btnEl;
    var startBox = innerBtn.getBoundingClientRect();
    var trueW = btnEl.offsetWidth || Math.round(startBox.width);
    var trueH = btnEl.offsetHeight || Math.round(trueW * 610 / 380);
    var startLeft = startBox.left + (startBox.width - trueW) * 0.5;
    var startTop = startBox.top + (startBox.height - trueH) * 0.5;
    var endRect = slotFrameEl ? slotFrameEl.getBoundingClientRect() : { left: startLeft, top: startTop, width: trueW, height: trueH };
    var isMiniSlot = state.spread >= 5;
    var isCrossSlot = state.spread === 10 && targetSlotIdx === 1;

    btnEl.classList.add('is-picked');
    lockAllFanCards(true);

    // #9 生成同主题 1:1 翻牌飞行克隆（挂载在 state.rootEl 内继承明暗主题变量，精确匹配落槽画面，杜绝二次动画）
    var flyWrap = document.createElement('div');
    flyWrap.className = 'snc-ritual-fly-wrap';
    flyWrap.style.left = startLeft.toFixed(1) + 'px';
    flyWrap.style.top = startTop.toFixed(1) + 'px';
    flyWrap.style.width = trueW.toFixed(1) + 'px';
    flyWrap.style.height = trueH.toFixed(1) + 'px';
    var targetScaleW = isCrossSlot ? (endRect.height || trueW) : (endRect.width || trueW);
    flyWrap.style.setProperty('--cc-scale', (targetScaleW / 380).toFixed(4));
    var startAngle = btnEl.style.getPropertyValue('--fan-angle') || '0deg';
    flyWrap.style.transform = 'rotate(' + startAngle + ')';

    var flyUid = 'snc-fly-' + state.sessionId + '-' + targetSlotIdx;
    var isLightFly = detectHostThemeMode() === 'light';
    var frontHtml = isMiniSlot
      ? ('<div class="snc-ritual-fly-face snc-ritual-fly-front is-mini' + (reversed ? ' is-rev' : '') + '">' +
          ((global.SNC_TAROT_CELESTIAL && global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml)
            ? global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml(card, { reversed: reversed, isLight: isLightFly, scheme: state.scheme, slotIndex: targetSlotIdx })
            : ((card.imgUrl ? '<img src="' + escapeHtml(card.imgUrl) + '" alt="' + escapeHtml(card.name || '') + '"/>' : '') +
               '<span class="snc-mcard-idx">' + (targetSlotIdx + 1) + '</span>' +
               (reversed ? '<span class="snc-mcard-rev">' + escapeHtml(R('逆位')) + '</span>' : ''))) +
         '</div>')
      : ('<div class="snc-ritual-fly-face snc-ritual-fly-front">' +
          buildFilledSlotCardHtml(card, reversed) +
         '</div>');

    flyWrap.innerHTML =
      '<div class="snc-ritual-fly-card">' +
        '<div class="snc-ritual-fly-face snc-ritual-fly-back">' + renderHostCardBackSvg(state.scheme, flyUid) + '</div>' +
        frontHtml +
      '</div>';

    state.rootEl.appendChild(flyWrap);
    state.flyNodes.push(flyWrap);

    // 单轨平滑飞翻至目标卡槽真实几何位置
    void flyWrap.offsetWidth;
    if (isCrossSlot) {
      // 凯尔特 2 号横越牌：以竖立卡尺寸飞至中心再旋转 90°
      var cw = endRect.height, ch = endRect.width;
      flyWrap.style.left = (endRect.left + (endRect.width - cw) * 0.5).toFixed(1) + 'px';
      flyWrap.style.top = (endRect.top + (endRect.height - ch) * 0.5).toFixed(1) + 'px';
      flyWrap.style.width = cw.toFixed(1) + 'px';
      flyWrap.style.height = ch.toFixed(1) + 'px';
      flyWrap.style.transform = 'rotate(90deg)';
    } else {
      flyWrap.style.left = endRect.left.toFixed(1) + 'px';
      flyWrap.style.top = endRect.top.toFixed(1) + 'px';
      flyWrap.style.width = endRect.width.toFixed(1) + 'px';
      flyWrap.style.height = endRect.height.toFixed(1) + 'px';
      flyWrap.style.transform = 'rotate(0deg)';
    }
    var flyCard = flyWrap.querySelector('.snc-ritual-fly-card');
    if (flyCard) flyCard.classList.add('is-flipped');

    schedule(function () {
      state.picks.push({
        slotIndex: targetSlotIdx,
        slotLabel: slotDefs[targetSlotIdx].label,
        cardIndex: cardIndex,
        card: card,
        reversed: reversed
      });
      state.animatingPick = false;

      var allDone = state.picks.length >= slotDefs.length;
      if (allDone) {
        state.surfaceComplete = true;
      }

      // 先静默写入终态卡槽（禁 transition），下一帧再撤去飞行体，实现肉眼 0 跳变、零二次动画交接
      refreshSurfaceSlots(targetSlotIdx, false, true);
      if (state.spread < 5) layoutFanCards(false);
      updateSurfaceFooter();

      global.requestAnimationFrame(function () {
        if (flyWrap.parentNode) flyWrap.parentNode.removeChild(flyWrap);
        var fIdx = state.flyNodes.indexOf(flyWrap);
        if (fIdx !== -1) state.flyNodes.splice(fIdx, 1);
      });

      if (!allDone) {
        lockAllFanCards(false);
      } else {
        completeSurfaceRitual();
      }
    }, 530);
  }

  function lockAllFanCards(locked) {
    if (!state.rootEl) return;
    var cards = state.rootEl.querySelectorAll('.snc-ritual-fan-card');
    for (var i = 0; i < cards.length; i++) {
      if (locked) cards[i].classList.add('is-locked');
      else cards[i].classList.remove('is-locked');
    }
  }

  function autoDealRemainingSpread() {
    if (state.shuffling || state.animatingPick || state.autoDealing || state.surfaceComplete) return;
    var slotDefs = activeSpreadSlotDefs(state.spread);
    if (state.picks.length >= slotDefs.length) return;
    state.autoDealing = true;
    lockAllFanCards(true);
    updateSurfaceFooter();

    function stepDeal() {
      if (!state.open || state.realm !== 'surface' || !state.autoDealing) return;
      if (state.picks.length >= slotDefs.length) {
        state.autoDealing = false;
        state.surfaceComplete = true;
        refreshSurfaceSlots();
        updateSurfaceFooter();
        completeSurfaceRitual();
        return;
      }
      var fanLimit = Math.min(22, state.deck.length);
      var mid = Math.floor(fanLimit / 2);
      var nextIdx = -1;
      // 由盲扇正中左右对称交替抽牌，确保发牌过程中盲扇始终视觉居中不偏斜
      for (var step = 0; step < fanLimit; step++) {
        var cand = step % 2 === 0 ? (mid + Math.floor(step / 2)) : (mid - Math.ceil(step / 2));
        if (cand >= 0 && cand < fanLimit && !state.pickedIndices[cand]) { nextIdx = cand; break; }
      }
      if (nextIdx < 0) {
        for (var i = 0; i < state.deck.length; i++) {
          if (!state.pickedIndices[i]) { nextIdx = i; break; }
        }
      }
      if (nextIdx < 0) {
        state.autoDealing = false;
        return;
      }
      state.pickedIndices[nextIdx] = true;
      var card = state.deck[nextIdx];
      var reversed = state.allowReversed ? (Math.random() < REVERSED_PROBABILITY) : false;
      var slotIdx = state.picks.length;
      state.picks.push({
        slotIndex: slotIdx,
        slotLabel: slotDefs[slotIdx].label,
        cardIndex: nextIdx,
        card: card,
        reversed: reversed
      });
      var fanBtn = state.rootEl && state.rootEl.querySelector('.snc-ritual-fan-card[data-card-index="' + nextIdx + '"]');
      if (fanBtn) fanBtn.classList.add('is-picked');
      playHoverAudio({ type: 'card-pick', slotIndex: slotIdx });
      if (state.picks.length >= slotDefs.length) {
        state.autoDealing = false;
        state.surfaceComplete = true;
        refreshSurfaceSlots(slotIdx, true);
        if (state.spread < 5) layoutFanCards(false);
        updateSurfaceFooter();
        completeSurfaceRitual();
        return;
      }
      refreshSurfaceSlots(slotIdx, true);
      updateSurfaceFooter();
      schedule(stepDeal, 85);
    }
    stepDeal();
  }

  function openTarotSpreadFolio(focusIndex) {
    if (!global.SNC_TAROT78 || !global.SNC_ORACLE_CLOSURE || typeof global.SNC_ORACLE_CLOSURE.openStandalone !== 'function') return false;
    var ts = global.SNC_TAROT78.analyzeSpread(state.spread, state.picks, ritualLang());
    var qStr = state.question;
    var sch = state.scheme;
    close();
    global.SNC_ORACLE_CLOSURE.openStandalone({
      oracleType: 'tarot_spread',
      tarotSpread: ts,
      focusIndex: typeof focusIndex === 'number' ? focusIndex : 0,
      scheme: sch,
      question: qStr,
      world: detectWorld()
    });
    return true;
  }

  function refreshSurfaceSlots(justSlotIdx, animateSettle, instantHandoff) {
    if (!state.rootEl) return;
    var container = state.rootEl.querySelector('.snc-ritual-slots');
    if (!container) return;
    var temp = document.createElement('div');
    temp.innerHTML = buildSurfaceSlotsHtml();
    var freshSlots = temp.querySelector('.snc-ritual-slots');
    if (freshSlots) {
      // 单牌/圣三角：就地仅更新目标卡槽与下一空槽高亮，彻底杜绝整树替换导致的已落牌闪烁与飞牌落地二次弹跳
      if (typeof justSlotIdx === 'number' && state.spread < 5) {
        var curSlotEl = container.querySelector('.snc-ritual-slot[data-slot-index="' + justSlotIdx + '"]');
        var newSlotEl = freshSlots.querySelector('.snc-ritual-slot[data-slot-index="' + justSlotIdx + '"]');
        if (curSlotEl && newSlotEl) {
          if (instantHandoff) {
            newSlotEl.classList.add('is-instant');
          } else if (animateSettle) {
            var cardNode = newSlotEl.querySelector('.snc-ritual-slot-card');
            if (cardNode) cardNode.classList.add('is-just-dealt');
          }
          curSlotEl.parentNode.replaceChild(newSlotEl, curSlotEl);
          var allCur = container.querySelectorAll('.snc-ritual-slot');
          for (var si = 0; si < allCur.length; si++) {
            var sIdx = Number(allCur[si].getAttribute('data-slot-index'));
            allCur[si].classList.toggle('is-next', !state.picks[sIdx] && sIdx === state.picks.length && !state.surfaceComplete);
          }
        } else {
          container.parentNode.replaceChild(freshSlots, container);
        }
      } else {
        if (instantHandoff && typeof justSlotIdx === 'number') {
          var newMini = freshSlots.querySelector('.snc-mcard-slot[data-slot-index="' + justSlotIdx + '"]');
          if (newMini) newMini.classList.add('is-instant');
        }
        container.parentNode.replaceChild(freshSlots, container);
      }
    }
    var fanStage = state.rootEl.querySelector('.snc-ritual-fan-stage.is-compact');
    if (fanStage) {
      fanStage.classList.toggle('is-done', Boolean(state.surfaceComplete));
    }
    var bodyEl = state.rootEl.querySelector('.snc-ritual-body');
    if (bodyEl) {
      bodyEl.classList.toggle('is-spread-done', Boolean(state.surfaceComplete && state.spread >= 5));
    }
  }

  function updateSurfaceFooter() {
    if (!state.rootEl) return;
    var footer = state.rootEl.querySelector('.snc-ritual-footer');
    if (footer) footer.innerHTML = buildSurfaceFooterHtml();
  }

  function completeSurfaceRitual() {
    playChimeAudio({ type: 'spread-complete', spread: state.spread });
    var primary = state.picks[0];
    if (!primary) return;

    var result = {
      realm: 'surface',
      question: state.question,
      spread: state.spread,
      frameScheme: state.scheme,
      cardId: primary.card.id,
      card: primary.card.raw || primary.card,
      reversed: primary.reversed,
      picks: state.picks.map(function (p) {
        return {
          slotIndex: p.slotIndex,
          slotLabel: p.slotLabel,
          cardId: p.card.id,
          card: p.card.raw || p.card,
          reversed: p.reversed
        };
      })
    };

    if (typeof state.onPick === 'function') {
      try { state.onPick(result); } catch (_) {}
    }
    // 抽牌完成后停留在仪式界面，由用户点击「查看完整签文」或上方牌面再进入签文详情
  }

  // =========================================================================
  // 里世界：梅花易数 & 每日一签 HTML 构建（Stage B）
  // =========================================================================
  function renderMiniHexBarsHtml(bits, movingIdx) {
    if (!Array.isArray(bits) || bits.length !== 6) return '';
    var rows = [];
    for (var i = 5; i >= 0; i--) {
      var isYang = !!bits[i];
      var isMv = i === movingIdx;
      rows.push(
        '<div class="snc-mh-bar' + (isMv ? ' is-mv' : '') + '">' +
          (isYang ? '<i></i>' : '<i></i><i></i>') +
        '</div>'
      );
    }
    return '<div class="snc-mh-bars">' + rows.join('') + '</div>';
  }

  function computeCurrentMeihua() {
    var eng = global.SNC_YIJING_ENGINE;
    if (!eng) return null;
    var lang = ritualLang();
    if (state.meihuaSub === 'number') {
      return eng.castMeihuaByNumbers(state.mhNum1 || 18, state.mhNum2 || 26, state.mhNum3, new Date(), lang);
    }
    if (state.meihuaSub === 'text') {
      var txt = (state.mhText || state.question || '').trim();
      return txt ? eng.castMeihuaByText(txt, new Date(), lang) : eng.castMeihuaByTime(new Date(), lang);
    }
    return eng.castMeihuaByTime(new Date(), lang);
  }

  function buildMeihuaBodyHtml() {
    var mh = state.meihuaResult || computeCurrentMeihua();
    state.meihuaResult = mh;
    var zh = isZhUi();
    var subBar =
      '<div class="snc-mh-subbar">' +
        '<button type="button" class="snc-mh-subbtn' + (state.meihuaSub === 'time' ? ' is-on' : '') + '" data-action="mh-sub" data-value="time">' + escapeHtml(R('时间起卦')) + '</button>' +
        '<button type="button" class="snc-mh-subbtn' + (state.meihuaSub === 'number' ? ' is-on' : '') + '" data-action="mh-sub" data-value="number">' + escapeHtml(R('数字报数')) + '</button>' +
        '<button type="button" class="snc-mh-subbtn' + (state.meihuaSub === 'text' ? ' is-on' : '') + '" data-action="mh-sub" data-value="text">' + escapeHtml(R('灵词起卦')) + '</button>' +
      '</div>';

    var inputBar = '';
    if (state.meihuaSub === 'number') {
      inputBar =
        '<div class="snc-mh-inputs">' +
          '<label class="snc-mh-field"><span>' + escapeHtml(zh ? '上数' : 'Upper') + '</span><input class="snc-mh-in" type="number" min="1" max="9999" data-mh-field="mhNum1" value="' + escapeHtml(state.mhNum1) + '"/></label>' +
          '<label class="snc-mh-field"><span>' + escapeHtml(zh ? '下数' : 'Lower') + '</span><input class="snc-mh-in" type="number" min="1" max="9999" data-mh-field="mhNum2" value="' + escapeHtml(state.mhNum2) + '"/></label>' +
          '<label class="snc-mh-field"><span>' + escapeHtml(zh ? '动数(选填)' : 'Line(opt)') + '</span><input class="snc-mh-in" type="number" min="1" max="9999" data-mh-field="mhNum3" placeholder="' + escapeHtml(zh ? '时辰' : 'Auto') + '" value="' + escapeHtml(state.mhNum3) + '"/></label>' +
        '</div>';
    } else if (state.meihuaSub === 'text') {
      inputBar =
        '<div class="snc-mh-inputs">' +
          '<label class="snc-mh-field"><span>' + escapeHtml(zh ? '心念灵词' : 'Word / Phrase') + '</span><input class="snc-mh-in is-wide" type="text" maxlength="24" data-mh-field="mhText" placeholder="' + escapeHtml(zh ? '输入心中浮现的汉字或词句…' : 'Enter a word or phrase…') + '" value="' + escapeHtml(state.mhText || state.question || '') + '"/></label>' +
        '</div>';
    } else if (mh) {
      inputBar = '<div class="snc-mh-seednote">✦ ' + escapeHtml(mh.seedLabel) + '</div>';
    }

    if (!mh || !mh.five || !mh.five.ben) {
      return '<div class="snc-mh-wrap">' + subBar + inputBar + '</div>';
    }
    var ben = mh.five.ben, hu = mh.five.hu, zhi = mh.five.zhi;
    var triHtml =
      '<div class="snc-mh-triptych">' +
        '<div class="snc-mh-card is-main">' +
          '<span class="snc-mh-role">' + escapeHtml(zh ? '本卦 · 现况' : 'PRIMARY') + '</span>' +
          renderMiniHexBarsHtml(mh.five.benBits, mh.movingIdx) +
          '<div class="snc-mh-name">' + escapeHtml(ben.fullName) + '</div>' +
          '<div class="snc-mh-meta">' + escapeHtml(zh ? ('体 ' + mh.ti.trigram + mh.ti.element + ' / 用 ' + mh.yong.trigram + mh.yong.element) : ('Ti ' + mh.ti.elementEn + ' / Yong ' + mh.yong.elementEn)) + '</div>' +
        '</div>' +
        '<div class="snc-mh-card">' +
          '<span class="snc-mh-role">' + escapeHtml(zh ? '互卦 · 过程' : 'MUTUAL · PROCESS') + '</span>' +
          renderMiniHexBarsHtml(mh.five.huBits, -1) +
          '<div class="snc-mh-name">' + escapeHtml(hu ? hu.fullName : '—') + '</div>' +
          '<div class="snc-mh-meta">' + escapeHtml(hu ? (hu.upperTrigram + '上' + hu.lowerTrigram + '下') : '') + '</div>' +
        '</div>' +
        '<div class="snc-mh-card">' +
          '<span class="snc-mh-role">' + escapeHtml(zh ? '变卦 · 结局' : 'CHANGED · OUTCOME') + '</span>' +
          renderMiniHexBarsHtml(mh.five.zhiBits, mh.movingIdx) +
          '<div class="snc-mh-name">' + escapeHtml(zhi ? zhi.fullName : '—') + '</div>' +
          '<div class="snc-mh-meta">' + escapeHtml(zh ? ('第' + mh.movingLine + '爻动 · ' + mh.endVerdict.zh) : ('Line ' + mh.movingLine + ' · ' + mh.endVerdict.en)) + '</div>' +
        '</div>' +
      '</div>';

    var verdHtml =
      '<div class="snc-mh-verdict">' +
        '<div class="snc-mh-vmain">' +
          '<strong>' + escapeHtml(zh ? mh.verdict.zh : mh.verdict.en) + '</strong>' +
          '<span>' + escapeHtml(zh ? mh.verdict.descZh : mh.verdict.descEn) + '</span>' +
        '</div>' +
        '<div class="snc-mh-pills">' +
          '<span class="snc-mh-pill">' + escapeHtml(zh ? ('体卦 · ' + mh.ti.trigram + mh.ti.element + '（' + mh.ti.posZh + '）') : ('Ti · ' + mh.ti.elementEn)) + '</span>' +
          '<span class="snc-mh-pill">' + escapeHtml(zh ? ('月令 · ' + mh.season.zh) : ('Qi · ' + mh.season.en)) + '</span>' +
        '</div>' +
      '</div>';

    return '<div class="snc-mh-wrap">' + subBar + inputBar + triHtml + verdHtml + '</div>';
  }

  function buildDailyBodyHtml() {
    var eng = global.SNC_YIJING_ENGINE;
    var zh = isZhUi();
    var st = eng ? eng.getDailySignStatus(new Date()) : { dateKey: '', streak: 0, claimedInner: false };
    var tCtx = eng ? eng.getTimeContext(new Date()) : { lunarLabel: '', dayGZ: '' };
    var dr = state.dailyResult;
    var streakTxt = zh ? ('连续打卡 ' + st.streak + ' 天') : ('Streak: ' + st.streak + ' d');
    var dateMeta = [st.dateKey, tCtx.lunarLabel, tCtx.dayGZ ? (tCtx.dayGZ + '日') : ''].filter(Boolean).join(' · ');

    if (dr && dr.hex) {
      var mvTxt = (dr.movingIndices && dr.movingIndices.length)
        ? (zh ? ('动爻：' + yaoPos(dr.movingIndices[0])) : ('Moving line ' + (dr.movingIndices[0] + 1)))
        : (zh ? '六爻皆静 · 守本卦' : 'Still hexagram');
      return '<div class="snc-daily-wrap"><div class="snc-daily-card">' +
        '<div class="snc-daily-seal">' + escapeHtml(zh ? '今日日签' : 'DAILY') + '</div>' +
        '<div class="snc-daily-streak">✦ ' + escapeHtml(dateMeta) + ' · ' + escapeHtml(streakTxt) + '</div>' +
        renderMiniHexBarsHtml(dr.bits, dr.movingIndices && dr.movingIndices.length ? dr.movingIndices[0] : -1) +
        '<div class="snc-daily-title">' + escapeHtml(dr.hex.fullName) + '</div>' +
        '<div class="snc-daily-sub">' + escapeHtml(mvTxt + ' · ' + (dr.hex.innerOracle || dr.hex.tuanSummary || '')) + '</div>' +
        '<button type="button" class="snc-ritual-btn is-primary" data-action="open-daily-modal">' + escapeHtml(R('☯ 启封今日日签与纳甲盘')) + '</button>' +
      '</div></div>';
    }

    return '<div class="snc-daily-wrap"><div class="snc-daily-card">' +
      '<div class="snc-daily-seal">' + escapeHtml(zh ? '日签' : 'SIGN') + '</div>' +
      '<div class="snc-daily-streak">✦ ' + escapeHtml(dateMeta) + ' · ' + escapeHtml(streakTxt) + '</div>' +
      '<div class="snc-daily-title">' + escapeHtml(zh ? '每日一签 · 随缘定象' : 'Daily Oracle Sign') + '</div>' +
      '<div class="snc-daily-sub">' + escapeHtml(zh ? '以今日干支历序为引，每日唯得一卦，自动归档至历史签录并在 31 日月相星盘上点亮金星锚点。' : 'Deterministic daily sign anchored to today’s date, synced to your history and illuminated on the 31-day lunar astrolabe.') + '</div>' +
      '<button type="button" class="snc-ritual-btn is-primary" data-action="claim-daily-inner">' + escapeHtml(st.claimedInner ? R('✦ 重览今日一签') : R('✦ 领取今日一签')) + '</button>' +
    '</div></div>';
  }

  // =========================================================================
  // Stage C：日本和纸朱印御神签（O1 三层圆孔遮罩 + 竹木撞击声效 + 金樱微粒）
  // =========================================================================
  function playOmikujiRattleAudio() {
    try {
      if (global._s7Audio && global._s7Audio.muted) return;
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return;
      var ctx = global._sncOmAudioCtx || (global._sncOmAudioCtx = new AC());
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {});
      var now = ctx.currentTime;
      // 模拟 7 次竹签在六角桧木筒内壁撞击的短促木质共振 + 高频竹节沙沙声
      var hits = [0.02, 0.11, 0.19, 0.29, 0.38, 0.49, 0.59];
      for (var i = 0; i < hits.length; i++) {
        var t = now + hits[i];
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = 'triangle';
        var baseF = 880 + (i % 3) * 260 + Math.random() * 140;
        osc.frequency.setValueAtTime(baseF, t);
        osc.frequency.exponentialRampToValueAtTime(baseF * 0.42, t + 0.032);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.055, t + 0.004);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.04);
      }
    } catch (_) {}
  }

  function spawnOmikujiParticles(altarEl) {
    if (!altarEl || document.hidden) return;
    try {
      var de = document.documentElement;
      if ((de && de.getAttribute('data-motion') === 'reduced') ||
          (global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
        return;
      }
      var prev = altarEl.querySelector('.snc-om-fx-canvas');
      if (prev && prev.parentNode) prev.parentNode.removeChild(prev);
      var rect = altarEl.getBoundingClientRect();
      var w = Math.max(200, Math.round(rect.width || 340));
      var h = Math.max(240, Math.round(rect.height || 360));
      var dpr = Math.min(2, global.devicePixelRatio || 1);
      var cvs = document.createElement('canvas');
      cvs.className = 'snc-om-fx-canvas';
      cvs.width = Math.round(w * dpr);
      cvs.height = Math.round(h * dpr);
      altarEl.appendChild(cvs);
      var g = cvs.getContext('2d');
      g.scale(dpr, dpr);

      var ox = w * 0.5, oy = h * 0.34;
      var parts = [];
      for (var i = 0; i < 24; i++) {
        var isPetal = i % 3 === 0;
        var ang = -Math.PI * 0.5 + (Math.random() - 0.5) * Math.PI * 1.15;
        var spd = 0.7 + Math.random() * 1.9;
        parts.push({
          x: ox + (Math.random() - 0.5) * 18,
          y: oy + (Math.random() - 0.5) * 8,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 0.55,
          rot: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.12,
          size: isPetal ? (4.5 + Math.random() * 3.5) : (2 + Math.random() * 2.4),
          isPetal: isPetal,
          life: 1,
          decay: 0.011 + Math.random() * 0.008
        });
      }
      var token = state.sessionId;
      function tick() {
        if (!state.open || token !== state.sessionId || !cvs.parentNode) return;
        if (document.hidden) {
          if (cvs.parentNode) cvs.parentNode.removeChild(cvs);
          return;
        }
        g.clearRect(0, 0, w, h);
        var alive = 0;
        for (var j = 0; j < parts.length; j++) {
          var p = parts[j];
          if (p.life <= 0) continue;
          alive++;
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.022;
          p.vx *= 0.99;
          p.rot += p.vr;
          p.life -= p.decay;
          g.save();
          g.globalAlpha = Math.max(0, Math.min(1, p.life));
          g.translate(p.x, p.y);
          g.rotate(p.rot);
          if (p.isPetal) {
            g.fillStyle = '#f2a7a0';
            g.beginPath();
            g.ellipse(0, 0, p.size, p.size * 0.54, 0, 0, Math.PI * 2);
            g.fill();
          } else {
            g.fillStyle = '#f3d48c';
            g.fillRect(-p.size * 0.5, -p.size * 0.5, p.size, p.size);
          }
          g.restore();
        }
        if (alive > 0) global.requestAnimationFrame(tick);
        else if (cvs.parentNode) cvs.parentNode.removeChild(cvs);
      }
      global.requestAnimationFrame(tick);
    } catch (_) {}
  }

  function renderOmikujiCylinderSvg(hasStick, slipNumKanji, shaking, justDrawn) {
    var uid = 'sncOm-' + state.sessionId;
    var cls = 'snc-om-cyl-svg' +
      (shaking ? ' is-shaking' : '') +
      (hasStick ? ' has-stick' : '') +
      (justDrawn ? ' is-settling is-emerging' : '');
    var rawChars = Array.from(String(slipNumKanji || '第一番'));
    var c0 = rawChars[0] || '第', c1 = rawChars[1] || '一', c2 = rawChars[2] || '番';
    var c3 = rawChars[3] || '';
    var textEls = c3
      ? ('<text x="80" y="25.5" text-anchor="middle" fill="#3a2818" font-size="7.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c0) + '</text>' +
         '<text x="80" y="34" text-anchor="middle" fill="#3a2818" font-size="7.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c1) + '</text>' +
         '<text x="80" y="42.5" text-anchor="middle" fill="#3a2818" font-size="7.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c2) + '</text>' +
         '<text x="80" y="51" text-anchor="middle" fill="#3a2818" font-size="7.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c3) + '</text>')
      : ('<text x="80" y="28.5" text-anchor="middle" fill="#3a2818" font-size="8.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c0) + '</text>' +
         '<text x="80" y="39" text-anchor="middle" fill="#3a2818" font-size="8.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c1) + '</text>' +
         '<text x="80" y="49.5" text-anchor="middle" fill="#3a2818" font-size="8.6" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">' + escapeHtml(c2) + '</text>');

    return (
      '<svg class="' + cls + '" viewBox="0 0 160 226" aria-hidden="true">' +
        '<defs>' +
          '<linearGradient id="' + uid + '-wL" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="#8b6239"/><stop offset="100%" stop-color="#624120"/>' +
          '</linearGradient>' +
          '<linearGradient id="' + uid + '-wM" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="#bf8f57"/><stop offset="48%" stop-color="#dab179"/><stop offset="100%" stop-color="#a1723e"/>' +
          '</linearGradient>' +
          '<linearGradient id="' + uid + '-wR" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="#76502a"/><stop offset="100%" stop-color="#482e15"/>' +
          '</linearGradient>' +
          '<linearGradient id="' + uid + '-lid" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#e7c796"/><stop offset="100%" stop-color="#c69960"/>' +
          '</linearGradient>' +
          '<radialGradient id="' + uid + '-hole" cx="50%" cy="62%" r="60%">' +
            '<stop offset="0%" stop-color="#090502"/><stop offset="72%" stop-color="#231409"/><stop offset="100%" stop-color="#462a14"/>' +
          '</radialGradient>' +
          '<radialGradient id="' + uid + '-glow" cx="50%" cy="50%" r="50%">' +
            '<stop offset="0%" stop-color="#ffe4a3" stop-opacity="0.65"/><stop offset="100%" stop-color="#ffe4a3" stop-opacity="0"/>' +
          '</radialGradient>' +
          '<linearGradient id="' + uid + '-stk" x1="0" y1="0" x2="1" y2="0">' +
            '<stop offset="0%" stop-color="#ebd5a7"/><stop offset="52%" stop-color="#fbf0d5"/><stop offset="100%" stop-color="#d7b983"/>' +
          '</linearGradient>' +
          '<linearGradient id="' + uid + '-stkSh" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#1a0e05" stop-opacity="0.52"/>' +
          '</linearGradient>' +
          /* 精确三层圆孔遮罩：沿圆孔下沿椭圆弧 (70,61 -> 80,65.8 -> 90,61) 精确裁切，竹签严格自黑洞中央滑出 */
          '<clipPath id="' + uid + '-clip">' +
            '<path d="M 0,-36 L 160,-36 L 160,61 L 90,61 A 10,4.8 0 0,1 70,61 L 0,61 Z"/>' +
          '</clipPath>' +
        '</defs>' +
        /* 底部微投影 */
        '<ellipse cx="80" cy="214" rx="46" ry="6.5" fill="rgba(0,0,0,0.42)"/>' +
        /* 第一层：六角桧木筒身 + 顶盖 + 深邃出签圆孔 */
        '<polygon points="32,66 55,72 55,202 32,191" fill="url(#' + uid + '-wL)" stroke="#4a2f15" stroke-width="1"/>' +
        '<polygon points="55,72 105,72 105,206 55,206" fill="url(#' + uid + '-wM)" stroke="#5b3b1e" stroke-width="1"/>' +
        '<polygon points="105,72 128,66 128,191 105,202" fill="url(#' + uid + '-wR)" stroke="#3a230f" stroke-width="1"/>' +
        /* 细微桧木竖纹 */
        '<line x1="63" y1="74" x2="63" y2="204" stroke="rgba(91,59,30,0.18)" stroke-width="0.8"/>' +
        '<line x1="97" y1="74" x2="97" y2="204" stroke="rgba(91,59,30,0.18)" stroke-width="0.8"/>' +
        /* 沉朱神社双箍 + 古金圆钉（低饱和博物馆漆器质感） */
        '<polygon points="32,90 55,96 105,96 128,90 128,104 105,110 55,110 32,104" fill="#8f3a2e" fill-opacity="0.94"/>' +
        '<polygon points="32,178 55,184 105,184 128,178 128,188 105,194 55,194 32,188" fill="#8f3a2e" fill-opacity="0.90"/>' +
        '<circle cx="63" cy="103" r="2.1" fill="#e5c785"/><circle cx="97" cy="103" r="2.1" fill="#e5c785"/>' +
        /* 正面御神籤铭牌 */
        '<rect x="65" y="117" width="30" height="58" rx="3" fill="#f3ede1" stroke="#7d5d32" stroke-width="1.1"/>' +
        '<text x="80" y="134" text-anchor="middle" fill="#2b1e12" font-size="12" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">御</text>' +
        '<text x="80" y="150" text-anchor="middle" fill="#2b1e12" font-size="12" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">神</text>' +
        '<text x="80" y="166" text-anchor="middle" fill="#9a3e30" font-size="12" font-weight="700" font-family="Noto Serif JP,Songti SC,serif">籤</text>' +
        /* 六角顶盖与圆孔内腔 */
        '<polygon points="46,56 80,45 114,56 128,66 80,77 32,66" fill="url(#' + uid + '-lid)" stroke="#5b3b1e" stroke-width="1.2"/>' +
        '<polyline points="35,66 80,75.6 125,66" fill="none" stroke="rgba(255,244,218,0.48)" stroke-width="0.9"/>' +
        '<ellipse cx="80" cy="61" rx="10.5" ry="5.1" fill="#5e3c1d"/>' +
        '<ellipse cx="80" cy="61.5" rx="9.4" ry="4.4" fill="url(#' + uid + '-hole)"/>' +
        '<ellipse class="snc-om-hole-glow" cx="80" cy="60.5" rx="16" ry="8" fill="url(#' + uid + '-glow)"/>' +
        /* 第二层：竹签（位于顶盖之后、前唇缘之前，且受圆孔下沿椭圆精确裁切） */
        '<g clip-path="url(#' + uid + '-clip)">' +
          '<g class="snc-om-stick-g">' +
            '<rect x="74.5" y="6" width="11" height="66" rx="2.2" fill="url(#' + uid + '-stk)" stroke="#8a6532" stroke-width="0.95"/>' +
            '<rect x="74.5" y="6" width="11" height="11.5" rx="2" fill="#9a3e30"/>' +
            '<line x1="75" y1="17.5" x2="85" y2="17.5" stroke="#f3d48c" stroke-width="1"/>' +
            textEls +
            '<rect x="74.5" y="55" width="11" height="12" fill="url(#' + uid + '-stkSh)"/>' +
          '</g>' +
        '</g>' +
        /* 第三层：圆孔前半木质唇缘高光（遮挡在竹签底部前方，形成真实穿孔景深） */
        '<path d="M 70.2,61.2 A 9.8,4.7 0 0,0 89.8,61.2" fill="none" stroke="#e9c896" stroke-width="1.35" stroke-linecap="round"/>' +
      '</svg>'
    );
  }

  function buildOmikujiBodyHtml(justDrawn) {
    var jp = global.SNC_JP_ALMANAC;
    var lang = ritualLang();
    var isJa = /^ja/i.test(lang);
    var isKo = /^ko/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var now = new Date();
    var rk = jp ? jp.getRokuyo(now) : null;
    var ns = jp ? jp.getNineStar(now) : null;
    var rkLbl = rk ? (isJa ? rk.ja : (isKo ? rk.ko : (isZh ? rk.zh : rk.en))) : '—';
    var rkHours = rk ? (isJa ? rk.hoursJa : (isKo ? rk.hoursKo : (isZh ? rk.hoursZh : rk.hoursEn))) : '';
    var nsLbl = ns && ns.day ? (isJa ? ns.day.ja : (isKo ? ns.day.ko : (isZh ? ns.day.zh : ns.day.en))) : '—';
    var nsDir = ns && ns.day ? (isJa ? ns.day.dirJa : (isZh ? ns.day.dirZh : ns.day.dirEn)) : '';
    var om = state.omikujiResult;

    var btnCls = om ? 'snc-ritual-btn' : 'snc-ritual-btn is-primary';
    var btnLbl = state.omikujiShaking
      ? R('摇签中…')
      : (om ? R('↻ 重摇一签') : R('⛩ 摇签筒 · 求御神签'));

    var altarHtml =
      '<section class="snc-om-altar">' +
        '<div class="snc-om-alm-ribbon">JST ' + escapeHtml(rk ? rk.jstDateStr : '') + ' · ' + escapeHtml(rkLbl) + ' · ' + escapeHtml(nsLbl) + '</div>' +
        '<div class="snc-om-cyl-wrap" data-action="shake-omikuji" role="button" tabindex="0" aria-label="' + escapeHtml(R('⛩ 摇签筒 · 求御神签')) + '">' +
          renderOmikujiCylinderSvg(Boolean(om), om && om.slip ? om.slip.numKanji : '', state.omikujiShaking, Boolean(justDrawn && om)) +
        '</div>' +
        '<button type="button" class="' + btnCls + '" data-action="shake-omikuji"' + (state.omikujiShaking ? ' disabled' : '') + '>' + escapeHtml(btnLbl) + '</button>' +
      '</section>';

    var previewHtml;
    if (om && om.slip) {
      var sl = om.slip;
      var tierTxt = isJa ? sl.tier.ja : (isKo ? sl.tier.ko : (isZh ? sl.tier.zh : (sl.tier.ja + ' · ' + sl.tier.en)));
      var poemTxt = isJa ? sl.poemJa : (isZh ? sl.poemZh : (sl.poemJa + ' — ' + sl.poemEn));
      var wishTxt = isJa ? sl.fortunes.wish.ja : (isZh ? sl.fortunes.wish.zh : sl.fortunes.wish.en);
      var workTxt = isJa ? sl.fortunes.work.ja : (isZh ? sl.fortunes.work.zh : sl.fortunes.work.en);
      var numHead = isJa ? sl.numKanji : (sl.numKanji + ' · ' + sl.tier.en);
      previewHtml =
        '<section class="snc-om-preview is-washi' + (justDrawn ? ' is-unfolding' : '') + '">' +
          '<div class="snc-om-washi-head">' +
            '<span class="snc-om-washi-num">' + escapeHtml(numHead) + '</span>' +
            '<span class="snc-om-washi-stamp">無限神籤</span>' +
          '</div>' +
          '<div class="snc-om-washi-tier" style="color:' + escapeHtml(sl.tier.color) + '">' + escapeHtml(tierTxt) + '</div>' +
          '<div class="snc-om-washi-poem">' + escapeHtml(poemTxt) + '</div>' +
          '<div class="snc-om-washi-mini">' +
            '<div class="snc-om-washi-mcell"><span>' + escapeHtml(isJa ? '願望' : (isZh ? '愿望' : 'Wish')) + '</span>' + escapeHtml(wishTxt) + '</div>' +
            '<div class="snc-om-washi-mcell"><span>' + escapeHtml(isJa ? '仕事' : (isZh ? '事业' : 'Work')) + '</span>' + escapeHtml(workTxt) + '</div>' +
          '</div>' +
          '<button type="button" class="snc-ritual-btn is-primary snc-om-washi-cta" style="width:100%;" data-action="open-omikuji-modal">' + escapeHtml(R('⛩ 启封和纸御神签')) + '</button>' +
        '</section>';
    } else {
      previewHtml =
        '<section class="snc-om-preview">' +
          '<div class="snc-om-idle-box">' +
            '<div class="snc-om-idle-title">⛩ ' + escapeHtml(R('和纸朱印 · 廿四签谱')) + '</div>' +
            '<div class="snc-om-idle-desc">' + escapeHtml(R('点击左侧木签筒摇出竹签，自动结合今日日本旧历六曜与九星气学呈现完整签文。')) + '</div>' +
            '<div class="snc-om-idle-cards">' +
              '<div class="snc-om-idle-kv"><span>' + escapeHtml(isJa ? '本日の六曜 (JST)' : (isZh ? '今日日本六曜 (JST)' : 'Rokuyō (JST)')) + '</span><b>' + escapeHtml(rkLbl) + '</b><small>' + escapeHtml(rkHours) + '</small></div>' +
              '<div class="snc-om-idle-kv"><span>' + escapeHtml(isJa ? '九星気学 · 日星' : (isZh ? '九星气学 · 日星' : 'Nine Star Ki')) + '</span><b>' + escapeHtml(nsLbl) + '</b><small>' + escapeHtml(nsDir) + '</small></div>' +
            '</div>' +
          '</div>' +
        '</section>';
    }

    return '<div class="snc-om-stage">' + altarHtml + previewHtml + '</div>';
  }

  function computeCurrentSaju() {
    var eng = global.SNC_SAJU_ENGINE;
    if (!eng || typeof eng.calculateSaju !== 'function') return null;
    var dp = String(state.sajuDate || '1995-06-15').split('-');
    var tp = String(state.sajuTime || '14:30').split(':');
    var y = parseInt(dp[0], 10); if (!isFinite(y) || y < 1901 || y > 2099) y = 1995;
    var m = parseInt(dp[1], 10); if (!isFinite(m) || m < 1 || m > 12) m = 6;
    var d = parseInt(dp[2], 10); if (!isFinite(d) || d < 1 || d > 31) d = 15;
    var hh = parseInt(tp[0], 10); if (!isFinite(hh) || hh < 0 || hh > 23) hh = 14;
    var mm = parseInt(tp[1], 10); if (!isFinite(mm) || mm < 0 || mm > 59) mm = 30;
    return eng.calculateSaju({
      year: y, month: m, day: d, hour: hh, minute: mm,
      unknownTime: Boolean(state.sajuUnknownTime),
      gender: state.sajuGender === 'female' ? 'female' : 'male',
      cityId: state.sajuCityId || defaultSajuCityForLang(),
      trueSolar: Boolean(state.sajuTrueSolar),
      yajasi: Boolean(state.sajuYajasi)
    });
  }

  function buildSajuEraBoxHtml(sj) {
    if (!sj) return '<div class="snc-sj-era-box"></div>';
    var lang = ritualLang();
    var isKo = /^ko/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var tc = sj.timeCorrection;
    var cityLbl = isKo ? sj.input.city.ko : (isZh ? sj.input.city.zh : sj.input.city.en);
    var eraNote = isKo ? tc.hist.eraNoteKo : (isZh ? tc.hist.eraNoteZh : tc.hist.eraNoteEn);
    var offsetStr = tc.applied
      ? (cityLbl + ' ' + (tc.minutes >= 0 ? '+' : '') + tc.minutes + (isKo ? '분' : (isZh ? '分' : 'm')))
      : (isKo ? '표준시' : (isZh ? '标准时' : 'Std Time'));
    var timeArrow = sj.input.unknownTime
      ? tc.rawText
      : (tc.rawText + (tc.applied && tc.minutes !== 0 ? (' → ' + tc.adjustedText.slice(5)) : ''));
    return '<div class="snc-sj-era-box">' +
      '<div class="snc-sj-era-top"><b>' + escapeHtml(timeArrow) + '</b><span>' + escapeHtml(offsetStr) + '</span></div>' +
      '<div class="snc-sj-era-note">' + escapeHtml(eraNote) + ' · ' + escapeHtml(sj.lunarLabel) + '</div>' +
    '</div>';
  }

  function buildSajuPreviewHtml(sj) {
    if (!sj) return '<section class="snc-sj-preview"></section>';
    var lang = ritualLang();
    var isKo = /^ko/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var colLbls = isKo ? ['시주', '일주', '월주', '년주'] : (isZh ? ['时柱', '日柱', '月柱', '年柱'] : ['Hour', 'Day', 'Month', 'Year']);
    var pickGod = function (g) { return !g ? '—' : (isKo ? g.ko : (isZh ? g.zh : g.en)); };
    var archLbl = isKo ? sj.dayMaster.archKo : (isZh ? sj.dayMaster.archZh : sj.dayMaster.archEn);
    var stLbl = isKo ? sj.strength.ko : (isZh ? sj.strength.zh : sj.strength.en);

    var colsHtml = sj.pillarOrder.map(function (pl, i) {
      if (pl.unknown) {
        return '<div class="snc-sj-mcol">' +
          '<span class="snc-sj-mhd">' + escapeHtml(colLbls[i]) + '</span>' +
          '<span class="snc-sj-mgod">—</span>' +
          '<div class="snc-sj-mtile is-empty"><b>?</b><em>—</em></div>' +
          '<div class="snc-sj-mtile is-empty"><b>?</b><em>—</em></div>' +
        '</div>';
      }
      var stemMini = isKo
        ? (pl.stem.ko + ' ' + pl.stem.yinYang + pl.stem.elKo)
        : (isZh ? ((pl.stem.yinYang === '+' ? '阳' : '阴') + pl.stem.el) : (pl.stem.yinYang + pl.stem.elEn));
      var branchMini = isKo
        ? (pl.branch.ko + ' ' + pl.branch.yinYang + pl.branch.elKo)
        : (isZh ? ((pl.branch.yinYang === '+' ? '阳' : '阴') + pl.branch.el) : (pl.branch.yinYang + pl.branch.elEn));
      return '<div class="snc-sj-mcol' + (pl.key === 'day' ? ' is-day' : '') + '">' +
        '<span class="snc-sj-mhd">' + escapeHtml(colLbls[i]) + '</span>' +
        '<span class="snc-sj-mgod">' + escapeHtml(pickGod(pl.stemGod)) + '</span>' +
        '<div class="snc-sj-mtile ' + escapeHtml(pl.stem.cls) + '"><b>' + escapeHtml(pl.stem.hanja) + '</b><em>' + escapeHtml(stemMini) + '</em></div>' +
        '<div class="snc-sj-mtile ' + escapeHtml(pl.branch.cls) + '"><b>' + escapeHtml(pl.branch.hanja) + '</b><em>' + escapeHtml(branchMini) + '</em></div>' +
      '</div>';
    }).join('');

    var barSegs = sj.elements.map(function (el) {
      return '<span style="flex:' + Math.max(4, el.pct) + ';background:' + escapeHtml(el.color) + ';" title="' + escapeHtml(el.zh + ' ' + el.pct + '%') + '"></span>';
    }).join('');
    var legTxt = sj.elements.map(function (el) {
      return (isKo ? el.ko : (isZh ? el.zh : el.en)) + ' ' + el.pct + '%';
    }).join(' · ');

    return '<section class="snc-sj-preview">' +
      '<div class="snc-sj-prev-hd">' +
        '<span class="snc-sj-prev-title">' + escapeHtml(R('四柱八字 · 实时命盘')) + '</span>' +
        '<span class="snc-sj-prev-arch">' + escapeHtml(archLbl) + '</span>' +
      '</div>' +
      '<div class="snc-sj-mini-grid">' + colsHtml + '</div>' +
      '<div class="snc-sj-elstrip">' +
        '<div class="snc-sj-elbar-row">' + barSegs + '</div>' +
        '<div class="snc-sj-el-legend"><span>' + escapeHtml(legTxt) + '</span><strong style="color:var(--snc-accent-bright);">' + escapeHtml(stLbl) + '</strong></div>' +
      '</div>' +
      '<button type="button" class="snc-ritual-btn is-primary" style="width:100%;" data-action="open-saju-modal">' + escapeHtml(R('☯ 排盘 · 启封四柱万世历')) + '</button>' +
    '</section>';
  }

  function buildSajuBodyHtml() {
    var eng = global.SNC_SAJU_ENGINE;
    if (!state.sajuCityId) state.sajuCityId = defaultSajuCityForLang();
    var sj = state.sajuResult || computeCurrentSaju();
    state.sajuResult = sj;
    var lang = ritualLang();
    var isKo = /^ko/i.test(lang);
    var isJa = /^ja/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var cities = (eng && eng.PRESET_CITIES) ? eng.PRESET_CITIES : [];
    var cityOpts = cities.map(function (c) {
      var lbl = isKo ? c.ko : (isJa ? c.ja : (isZh ? c.zh : c.en));
      var lonStr = Math.abs(c.lon).toFixed(1) + (c.lon >= 0 ? '°E' : '°W');
      return '<option value="' + escapeHtml(c.id) + '"' + (c.id === state.sajuCityId ? ' selected' : '') + '>' + escapeHtml(lbl + ' (' + lonStr + ')') + '</option>';
    }).join('');

    var formHtml =
      '<section class="snc-sj-form">' +
        '<div class="snc-sj-row2">' +
          '<label class="snc-sj-lbl"><span>' + escapeHtml(R('出生日期')) + '</span>' +
            '<input class="snc-sj-in" type="date" min="1901-01-01" max="2099-12-31" data-saju-field="sajuDate" value="' + escapeHtml(state.sajuDate) + '"/>' +
          '</label>' +
          '<label class="snc-sj-lbl">' +
            '<span class="snc-sj-lbl-row"><span>' + escapeHtml(R('出生时刻')) + '</span>' +
              '<span class="snc-sj-unk" data-action="saju-toggle" data-value="sajuUnknownTime">' + (state.sajuUnknownTime ? '☑ ' : '☐ ') + escapeHtml(R('时辰未知')) + '</span>' +
            '</span>' +
            '<input class="snc-sj-in" type="time" data-saju-field="sajuTime" value="' + escapeHtml(state.sajuTime) + '"' + (state.sajuUnknownTime ? ' disabled' : '') + '/>' +
          '</label>' +
        '</div>' +
        '<div class="snc-sj-row2">' +
          '<div class="snc-sj-lbl"><span>' + escapeHtml(R('性别')) + '</span>' +
            '<div class="snc-sj-seg">' +
              '<button type="button" class="snc-sj-segbtn' + (state.sajuGender === 'male' ? ' is-on' : '') + '" data-action="saju-gender" data-value="male">' + escapeHtml(R('乾造 · 男')) + '</button>' +
              '<button type="button" class="snc-sj-segbtn' + (state.sajuGender === 'female' ? ' is-on' : '') + '" data-action="saju-gender" data-value="female">' + escapeHtml(R('坤造 · 女')) + '</button>' +
            '</div>' +
          '</div>' +
          '<label class="snc-sj-lbl"><span>' + escapeHtml(R('出生地经度')) + '</span>' +
            '<select class="snc-sj-sel" data-saju-field="sajuCityId">' + cityOpts + '</select>' +
          '</label>' +
        '</div>' +
        '<div class="snc-sj-toggles">' +
          '<button type="button" class="snc-sj-tog' + (state.sajuTrueSolar ? ' is-on' : '') + '" data-action="saju-toggle" data-value="sajuTrueSolar">' + (state.sajuTrueSolar ? '✓ ' : '○ ') + escapeHtml(R('真太阳时校正')) + '</button>' +
          '<button type="button" class="snc-sj-tog' + (state.sajuYajasi ? ' is-on' : '') + '" data-action="saju-toggle" data-value="sajuYajasi">' + (state.sajuYajasi ? '✓ ' : '○ ') + escapeHtml(R('夜子时分离')) + '</button>' +
        '</div>' +
        buildSajuEraBoxHtml(sj) +
      '</section>';

    return '<div class="snc-sj-stage">' + formHtml + buildSajuPreviewHtml(sj) + '</div>';
  }

  // =========================================================================
  // 里世界：《周易》六掷铜钱成卦仪式
  // =========================================================================
  function buildInnerBodyHtml() {
    if (state.innerMode === 'meihua') return buildMeihuaBodyHtml();
    if (state.innerMode === 'omikuji') return buildOmikujiBodyHtml();
    if (state.innerMode === 'saju') return buildSajuBodyHtml();
    if (state.innerMode === 'daily') return buildDailyBodyHtml();
    var latest = state.lines.length ? state.lines[state.lines.length - 1] : null;
    var coinVals = latest ? latest.coins : [3, 2, 3];

    var coinsHtml = '';
    for (var c = 0; c < 3; c++) {
      var isYin = coinVals[c] === 2;
      coinsHtml +=
        '<div class="snc-ritual-coin' + (isYin ? ' is-yin' : '') + '" data-coin-index="' + c + '">' +
          '<div class="snc-ritual-coin-face front">' + renderCoinSvg(c, 'yang', state.scheme) + '</div>' +
          '<div class="snc-ritual-coin-face back">' + renderCoinSvg(c, 'yin', state.scheme) + '</div>' +
        '</div>';
    }

    var readoutHtml;
    if (latest) {
      readoutHtml =
        latest.coins.map(function (v) {
          return '<span class="snc-ritual-coin-chip' + (v === 3 ? ' is-yang' : '') + '">' + escapeHtml(v === 3 ? R('阳面 · 3') : R('阴面 · 2')) + '</span>';
        }).join('') +
        '<span class="snc-ritual-coin-chip is-yang">' + escapeHtml(R('合 {sum} · {name}{mv}', {
          sum: latest.sum, name: R(latest.name), mv: latest.moving ? R('（动爻）') : ''
        })) + '</span>';
    } else {
      readoutHtml = '<span>' + escapeHtml(R('古铜钱三枚已备（背面花纹=阳3，字面=阴2），自初爻至上爻次第成卦')) + '</span>';
    }

    var nextPos = state.lines.length < 6 ? yaoPos(state.lines.length) : R('成卦');
    var ctaLabel;
    if (state.innerComplete) {
      ctaLabel = R('☯ 六爻已成 · 启封卦辞');
    } else if (state.innerMode === 'auto') {
      ctaLabel = state.autoRunning ? R('星铜连掷中…') : R('☯ 一念起卦 · 自动六连掷');
    } else {
      ctaLabel = state.casting ? R('铜钱落盘中…') : R('☯ 掷 {pos}（{n} / 6）', { pos: nextPos, n: state.lines.length + 1 });
    }

    var ctaAction = state.innerComplete ? 'open-hex-modal' : (state.innerMode === 'auto' ? 'cast-auto' : 'cast-once');
    var ctaDisabled = (!state.innerComplete && (state.casting || state.autoRunning)) ? ' disabled' : '';

    var yaoRowsHtml = '';
    for (var y = 0; y < 6; y++) {
      var line = state.lines[y];
      var isLit = !!line;
      var rowCls = 'snc-ritual-yao-row' +
        (isLit ? ' is-lit' : '') +
        (isLit && line.bit === 1 ? ' is-yang' : '') +
        (isLit && line.bit === 0 ? ' is-yin' : '') +
        (isLit && line.moving ? ' is-moving' : '');
      var movingMark = isLit && line.moving ? (line.sum === 9 ? '○' : '✕') : '';
      var barInner = (!isLit || line.bit === 1)
        ? '<span class="snc-ritual-diamond"></span>'
        : '<span class="snc-ritual-diamond"></span><span class="snc-ritual-diamond"></span>';
      var metaText = isLit ? (R(line.name) + ' · ' + line.sum) : R('待显');

      yaoRowsHtml +=
        '<div class="' + rowCls + '" data-yao-index="' + y + '">' +
          '<span class="snc-ritual-yao-pos">' + escapeHtml(yaoPos(y)) + '</span>' +
          '<div class="snc-ritual-yao-bar" data-moving-mark="' + movingMark + '">' + barInner + '</div>' +
          '<span class="snc-ritual-yao-meta">' + metaText + '</span>' +
        '</div>';
    }

    var binPreview = '';
    for (var b = 0; b < 6; b++) {
      binPreview += (b < state.lines.length ? String(state.lines[b].bit) : '·');
    }

    var hexResultHtml = buildHexSummaryHtml();

    return (
      '<div class="snc-ritual-inner-grid">' +
        '<section class="snc-ritual-altar" aria-label="' + escapeHtml(R('古铜钱掷卦盘')) + '">' +
          '<div class="snc-ritual-plate">' + coinsHtml + '</div>' +
          '<div class="snc-ritual-cast-readout">' + readoutHtml + '</div>' +
          '<button type="button" class="snc-ritual-btn is-primary snc-ritual-cast-cta" data-action="' + ctaAction + '"' + ctaDisabled + '>' +
            escapeHtml(ctaLabel) +
          '</button>' +
        '</section>' +
        '<section class="snc-ritual-hex-panel" aria-label="' + escapeHtml(R('六爻菱形条带')) + '">' +
          '<div class="snc-ritual-hex-head">' +
            '<span class="snc-ritual-hex-title">' + escapeHtml(R('六爻星带（初爻 → 上爻）')) + '</span>' +
            '<span class="snc-ritual-hex-code">KEY: ' + binPreview + '</span>' +
          '</div>' +
          '<div class="snc-ritual-yao-stack">' + yaoRowsHtml + '</div>' +
          '<div class="snc-ritual-hex-result">' + hexResultHtml + '</div>' +
        '</section>' +
      '</div>'
    );
  }

  function buildHexSummaryHtml() {
    if (!state.innerComplete) {
      return (
        '<span class="snc-ritual-hex-symbol">䷀</span>' +
        '<div class="snc-ritual-hex-summary">' +
          '<strong>' + escapeHtml(R('等待六爻具足')) + '</strong>' +
          '<span>' + escapeHtml(R('老阳(9)·少阳(7) 为阳爻(—) · 老阴(6)·少阴(8) 为阴爻(--)')) + '</span>' +
        '</div>'
      );
    }
    var hex = state.matchedHex;
    var symbol = (hex && (hex.unicode || hex.symbol || hex.char || hex.glyph)) || '☯';
    var title = (hex && (hex.fullName || hex.name || hex.title || hex.zh)) || R('卦象 {k}', { k: state.matchedBinKey });
    var movingNames = [];
    var movingIdx = [];
    for (var i = 0; i < state.lines.length; i++) {
      if (state.lines[i].moving) {
        movingNames.push(yaoPos(i) + ' ' + R(state.lines[i].name));
        movingIdx.push(i);
      }
    }
    var zhiHint = '';
    if (movingIdx.length && global.SNC_YIJING_ENGINE) {
      var bits0 = state.lines.map(function (l) { return l.bit; });
      var five0 = global.SNC_YIJING_ENGINE.computeFiveHexagrams(bits0, movingIdx, ritualLang());
      if (five0 && five0.zhi) zhiHint = ' → ' + five0.zhi.fullName;
    }
    var sub = movingNames.length
      ? (R('动爻：{list}', { list: movingNames.join(isZhUi() ? '、' : ', ') }) + (zhiHint ? (' · ' + (isZhUi() ? '之卦' : 'Changed') + zhiHint) : ''))
      : ((hex && (hex.trigrams || hex.nature || hex.summary)) || R('六爻皆静 · 宜守本卦'));

    return (
      '<span class="snc-ritual-hex-symbol">' + escapeHtml(symbol) + '</span>' +
      '<div class="snc-ritual-hex-summary">' +
        '<strong>' + escapeHtml(title + zhiHint + '（' + state.matchedBinKey + '）') + '</strong>' +
        '<span>' + escapeHtml(sub) + '</span>' +
      '</div>'
    );
  }

  function buildInnerFooterHtml() {
    if (state.innerMode === 'meihua') {
      var mh = state.meihuaResult;
      var mhTxt = mh && mh.five && mh.five.ben
        ? (mh.five.ben.fullName + ' → ' + (mh.five.zhi ? mh.five.zhi.fullName : '') + ' · ' + (isZhUi() ? mh.verdict.zh : mh.verdict.en))
        : R('梅花易数已备 · 体用五行即时解算');
      return (
        '<div class="snc-ritual-status"><span class="snc-ritual-dot"></span><span>' + escapeHtml(mhTxt) + '</span></div>' +
        '<div class="snc-ritual-actions">' +
          '<button type="button" class="snc-ritual-btn is-primary" data-action="open-meihua-modal">' + escapeHtml(R('☯ 梅花成卦 · 启封体用盘')) + '</button>' +
        '</div>'
      );
    }
    if (state.innerMode === 'omikuji') {
      var jpF = global.SNC_JP_ALMANAC;
      var rkF = jpF ? jpF.getRokuyo(new Date()) : null;
      var nsF = jpF ? jpF.getNineStar(new Date()) : null;
      var isJaF = /^ja/i.test(ritualLang());
      var omFoot = rkF && nsF
        ? ('JST ' + rkF.jstDateStr + ' · ' + (isJaF ? rkF.ja : rkF.zh) + ' (' + (isJaF ? rkF.hoursJa : rkF.hoursZh) + ') · ' + (isJaF ? nsF.day.ja : nsF.day.zh))
        : R('和纸朱印 · 廿四签谱');
      return (
        '<div class="snc-ritual-status"><span class="snc-ritual-dot"></span><span>' + escapeHtml(omFoot) + '</span></div>' +
        '<div class="snc-ritual-actions">' +
          '<button type="button" class="snc-ritual-btn" data-action="close">' + escapeHtml(R('返回星穹')) + '</button>' +
        '</div>'
      );
    }
    if (state.innerMode === 'saju') {
      var sjF = state.sajuResult;
      var isKoF = /^ko/i.test(ritualLang());
      var seunStr = sjF && sjF.seun ? (' · ' + sjF.seun.year + ' ' + sjF.seun.gz + (isKoF ? ('(' + sjF.seun.ko + ')') : '')) : '';
      return (
        '<div class="snc-ritual-status"><span class="snc-ritual-dot"></span><span>' + escapeHtml(R('立春精确换年 · 12节气换月 · 100% 离线精算') + seunStr) + '</span></div>' +
        '<div class="snc-ritual-actions">' +
          '<button type="button" class="snc-ritual-btn" data-action="close">' + escapeHtml(R('返回星穹')) + '</button>' +
        '</div>'
      );
    }
    if (state.innerMode === 'daily') {
      var engD = global.SNC_YIJING_ENGINE;
      var stD = engD ? engD.getDailySignStatus(new Date()) : { streak: 0, claimedInner: false };
      return (
        '<div class="snc-ritual-status"><span class="snc-ritual-dot"></span><span>' + escapeHtml(isZhUi() ? ('每日一签与星盘金星锚点同步 · 连续打卡 ' + stD.streak + ' 天') : ('Synced with Lunar Astrolabe · Streak ' + stD.streak + ' d')) + '</span></div>' +
        '<div class="snc-ritual-actions">' +
          '<button type="button" class="snc-ritual-btn" data-action="close">' + escapeHtml(R('返回星穹')) + '</button>' +
        '</div>'
      );
    }
    var statusText;
    if (state.innerComplete) {
      statusText = R('六爻成卦（{k}）· 已精确命中周易六十四卦库', { k: state.matchedBinKey });
    } else if (state.autoRunning) {
      statusText = R('一念起卦进行中：第 {n} / 6 掷…', { n: Math.min(6, state.lines.length + 1) });
    } else {
      statusText = R('已得 {n} / 6 爻 · 自下而上点亮六爻菱形条带', { n: state.lines.length });
    }

    var actions = '<button type="button" class="snc-ritual-btn" data-action="reset-inner"' +
      (state.casting || state.autoRunning ? ' disabled' : '') + '>' + escapeHtml(R('↻ 重新起卦')) + '</button>';
    if (state.innerComplete) {
      actions += '<button type="button" class="snc-ritual-btn is-primary" data-action="open-hex-modal">' + escapeHtml(R('☯ 查看完整卦辞')) + '</button>';
    }

    return (
      '<div class="snc-ritual-status"><span class="snc-ritual-dot"></span><span>' + escapeHtml(statusText) + '</span></div>' +
      '<div class="snc-ritual-actions">' + actions + '</div>'
    );
  }

  function rollThreeCoins() {
    var coins = [
      Math.random() < 0.5 ? 3 : 2,
      Math.random() < 0.5 ? 3 : 2,
      Math.random() < 0.5 ? 3 : 2
    ];
    var sum = coins[0] + coins[1] + coins[2];
    var bit = (sum === 9 || sum === 7) ? 1 : 0; // 老阳(9=1)/少阴(8=0)/少阳(7=1)/老阴(6=0)
    var nameMap = { 9: '老阳', 8: '少阴', 7: '少阳', 6: '老阴' };
    return {
      index: state.lines.length,
      position: YAO_POSITIONS[state.lines.length],
      coins: coins,
      sum: sum,
      bit: bit,
      name: nameMap[sum],
      moving: sum === 9 || sum === 6
    };
  }

  function performSingleCast(onDone) {
    if (state.casting || state.innerComplete || state.lines.length >= 6 || !state.rootEl) return;
    state.casting = true;
    var rolled = rollThreeCoins();
    playHoverAudio({ type: 'coin-toss', yaoIndex: rolled.index });

    // 触发 3 枚干支铜钱 3D 掷落动画
    var coinEls = state.rootEl.querySelectorAll('.snc-ritual-coin');
    for (var i = 0; i < coinEls.length; i++) {
      var el = coinEls[i];
      el.classList.remove('is-tossing-0', 'is-tossing-1', 'is-tossing-2', 'is-yin');
      void el.offsetWidth;
      var endDeg = rolled.coins[i] === 2 ? '180deg' : '0deg';
      el.style.setProperty('--coin-end-y', endDeg);
      el.classList.add('is-tossing-' + i);
    }

    updateInnerControls();

    schedule(function () {
      state.casting = false;
      state.lines.push(rolled);
      playChimeAudio({ type: 'yao-lit', yaoIndex: rolled.index, sum: rolled.sum, bit: rolled.bit });

      var reachedSix = state.lines.length >= 6;
      if (reachedSix) {
        var bits = [];
        for (var b = 0; b < 6; b++) bits.push(state.lines[b].bit);
        state.matchedBinKey = bits.join('');
        state.matchedHex = lookupHostHexagram(state.matchedBinKey);
        state.innerComplete = true;
        state.autoRunning = false;
      }

      refreshInnerStage(rolled.index);

      if (reachedSix) {
        completeInnerRitual();
      } else if (typeof onDone === 'function') {
        onDone();
      }
    }, 700);
  }

  function performAutoCast() {
    if (state.autoRunning || state.casting || state.innerComplete) return;
    state.autoRunning = true;
    updateInnerControls();

    function nextThrow() {
      if (!state.open || state.realm !== 'inner' || !state.autoRunning || state.innerComplete) return;
      performSingleCast(function () {
        schedule(nextThrow, 140);
      });
    }
    nextThrow();
  }

  function refreshInnerStage(justLitIdx) {
    if (!state.rootEl) return;
    var body = state.rootEl.querySelector('.snc-ritual-body');
    if (body) {
      if (state.innerMode === 'manual' || state.innerMode === 'auto') {
        var tempI = document.createElement('div');
        tempI.innerHTML = buildInnerBodyHtml();
        var curRead = body.querySelector('.snc-ritual-cast-readout');
        var newRead = tempI.querySelector('.snc-ritual-cast-readout');
        if (curRead && newRead) curRead.innerHTML = newRead.innerHTML;
        var curCta = body.querySelector('.snc-ritual-cast-cta');
        var newCta = tempI.querySelector('.snc-ritual-cast-cta');
        if (curCta && newCta) curCta.parentNode.replaceChild(newCta, curCta);
        var curCode = body.querySelector('.snc-ritual-hex-code');
        var newCode = tempI.querySelector('.snc-ritual-hex-code');
        if (curCode && newCode) curCode.textContent = newCode.textContent;
        var curRes = body.querySelector('.snc-ritual-hex-result');
        var newRes = tempI.querySelector('.snc-ritual-hex-result');
        if (curRes && newRes) curRes.innerHTML = newRes.innerHTML;
        var curRow = body.querySelector('.snc-ritual-yao-row[data-yao-index="' + justLitIdx + '"]');
        var newRow = tempI.querySelector('.snc-ritual-yao-row[data-yao-index="' + justLitIdx + '"]');
        if (curRow && newRow) {
          newRow.classList.add('is-just-lit');
          curRow.parentNode.replaceChild(newRow, curRow);
        } else {
          body.innerHTML = tempI.innerHTML;
        }
      } else {
        body.innerHTML = buildInnerBodyHtml();
      }
    }
    updateInnerControls();
  }

  function updateInnerControls() {
    if (!state.rootEl) return;
    var footer = state.rootEl.querySelector('.snc-ritual-footer');
    if (footer) footer.innerHTML = buildInnerFooterHtml();
    var cta = state.rootEl.querySelector('.snc-ritual-cast-cta');
    if (cta && !state.innerComplete) {
      cta.disabled = state.casting || state.autoRunning;
    }
  }

  function completeInnerRitual() {
    playChimeAudio({ type: 'hexagram-complete', binKey: state.matchedBinKey });

    var bits = [];
    var movingIndices = [];
    for (var i = 0; i < state.lines.length; i++) {
      bits.push(state.lines[i].bit);
      if (state.lines[i].moving) movingIndices.push(i);
    }

    var result = {
      realm: 'inner',
      question: state.question,
      frameScheme: state.scheme,
      binKey: state.matchedBinKey,
      hex: state.matchedHex,
      bits: bits,
      lines: state.lines.slice(),
      movingIndices: movingIndices
    };

    if (typeof state.onPick === 'function') {
      try { state.onPick(result); } catch (_) {}
    }
    // 六爻成卦后停留在起卦界面，由用户点击「查看完整卦辞」或「启封卦辞」再进入卦辞详情
  }

  // =========================================================================
  // 事件绑定
  // =========================================================================
  function bindOverlayEvents(root) {
    if (root._sncBound) return;
    root._sncBound = true;

    root.addEventListener('click', function (e) {
      var target = e.target.closest('[data-action]');
      if (!target || !root.contains(target)) return;
      var action = target.getAttribute('data-action');
      if (!action) return;

      switch (action) {
        case 'close':
          close();
          break;
        case 'spread': {
          var vSp = Number(target.getAttribute('data-value'));
          var nextSpread = (vSp === 3 || vSp === 5 || vSp === 10) ? vSp : 1;
          if (nextSpread !== state.spread) {
            clearTimers();
            clearFlyNodes();
            state.spread = nextSpread;
            // U1 典藏双馆：五牌/凯尔特十字自动切换 1909 韦特 78 牌；切回单牌/圣三角默认回归马赛金线
            state.deckMode = nextSpread >= 5 ? 'rws78' : 'marseille22';
            if (state.deckMode === 'rws78' && !global.SNC_TAROT78) {
              ensureTarot78Loaded(function () {
                resetSurfaceState();
                renderOverlay();
              });
            } else {
              resetSurfaceState();
              renderOverlay();
            }
          }
          break;
        }
        case 'deck-mode': {
          var dm = target.getAttribute('data-value') === 'marseille22' ? 'marseille22' : 'rws78';
          if (dm === 'marseille22' && state.spread >= 5) break;
          if (dm !== state.deckMode) {
            clearTimers();
            clearFlyNodes();
            state.deckMode = dm;
            if (dm === 'rws78' && !global.SNC_TAROT78) {
              ensureTarot78Loaded(function () {
                resetSurfaceState();
                renderOverlay();
              });
            } else {
              resetSurfaceState();
              renderOverlay();
            }
          }
          break;
        }
        case 'auto-deal-spread':
          autoDealRemainingSpread();
          break;
        case 'toggle-more-inner': {
          state.moreMenuOpen = !state.moreMenuOpen;
          var mm = root.querySelector('.snc-ritual-more-menu');
          if (mm) mm.hidden = !state.moreMenuOpen;
          target.setAttribute('aria-expanded', state.moreMenuOpen ? 'true' : 'false');
          break;
        }
        case 'inner-mode': {
          var vMode = target.getAttribute('data-value');
          var mode = (vMode === 'auto' || vMode === 'meihua' || vMode === 'omikuji' || vMode === 'saju' || vMode === 'daily') ? vMode : 'manual';
          state.moreMenuOpen = false;
          if (mode !== state.innerMode && !state.autoRunning && !state.casting && !state.omikujiShaking) {
            state.innerMode = mode;
            if (mode === 'meihua') state.meihuaResult = computeCurrentMeihua();
            if (mode === 'saju') state.sajuResult = computeCurrentSaju();
            renderOverlay();
          }
          break;
        }
        case 'jump-inner-mode': {
          var jMode = target.getAttribute('data-value');
          if ((jMode === 'omikuji' || jMode === 'saju') && !state.shuffling && !state.animatingPick) {
            clearTimers();
            clearFlyNodes();
            state.realm = 'inner';
            state.innerMode = jMode;
            if (jMode === 'saju') state.sajuResult = computeCurrentSaju();
            renderOverlay();
          }
          break;
        }
        case 'return-surface': {
          if (!state.casting && !state.autoRunning && !state.omikujiShaking) {
            clearTimers();
            state.realm = 'surface';
            renderOverlay();
          }
          break;
        }
        case 'shake-omikuji': {
          if (state.omikujiShaking || !global.SNC_JP_ALMANAC) break;
          state.omikujiShaking = true;
          playOmikujiRattleAudio();
          playHoverAudio({ type: 'coin-toss' });
          var cylEl = root.querySelector('.snc-om-cyl-svg');
          if (cylEl) {
            cylEl.classList.remove('is-shaking', 'has-stick', 'is-settling', 'is-emerging');
            void cylEl.offsetWidth;
            cylEl.classList.add('is-shaking');
          }
          var shakeBtns = root.querySelectorAll('button[data-action="shake-omikuji"]');
          for (var si = 0; si < shakeBtns.length; si++) {
            shakeBtns[si].disabled = true;
            shakeBtns[si].textContent = R('摇签中…');
          }
          schedule(function () {
            state.omikujiShaking = false;
            state.omikujiResult = global.SNC_JP_ALMANAC.drawOmikuji({ date: new Date() });
            playChimeAudio({ type: 'hexagram-complete' });
            var body = root.querySelector('.snc-ritual-body');
            if (body) {
              body.innerHTML = buildOmikujiBodyHtml(true);
              spawnOmikujiParticles(body.querySelector('.snc-om-altar'));
            }
            var footer = root.querySelector('.snc-ritual-footer');
            if (footer) footer.innerHTML = buildInnerFooterHtml();
          }, 720);
          break;
        }
        case 'open-omikuji-modal': {
          var omRes = state.omikujiResult;
          if (omRes && global.SNC_ORACLE_CLOSURE && typeof global.SNC_ORACLE_CLOSURE.openStandalone === 'function') {
            playChimeAudio({ type: 'hexagram-complete' });
            if (typeof state.onPick === 'function') {
              try {
                state.onPick({ realm: 'surface', oracleType: 'omikuji', question: state.question, omikuji: omRes });
              } catch (_) {}
            }
            var qOm = state.question;
            close();
            global.SNC_ORACLE_CLOSURE.openStandalone({
              oracleType: 'omikuji',
              omikuji: omRes,
              question: qOm,
              world: detectWorld()
            });
          }
          break;
        }
        case 'saju-gender': {
          var gVal = target.getAttribute('data-value') === 'female' ? 'female' : 'male';
          if (gVal !== state.sajuGender) {
            state.sajuGender = gVal;
            state.sajuResult = computeCurrentSaju();
            renderOverlay();
          }
          break;
        }
        case 'saju-toggle': {
          var tKey = target.getAttribute('data-value');
          if (tKey === 'sajuTrueSolar' || tKey === 'sajuYajasi' || tKey === 'sajuUnknownTime') {
            state[tKey] = !state[tKey];
            state.sajuResult = computeCurrentSaju();
            renderOverlay();
          }
          break;
        }
        case 'open-saju-modal': {
          var sjRes = computeCurrentSaju();
          state.sajuResult = sjRes;
          if (sjRes && global.SNC_ORACLE_CLOSURE && typeof global.SNC_ORACLE_CLOSURE.openStandalone === 'function') {
            playChimeAudio({ type: 'hexagram-complete' });
            if (typeof state.onPick === 'function') {
              try {
                state.onPick({ realm: 'inner', oracleType: 'saju', question: state.question, saju: sjRes });
              } catch (_) {}
            }
            var qSj = state.question;
            close();
            global.SNC_ORACLE_CLOSURE.openStandalone({
              oracleType: 'saju',
              saju: sjRes,
              question: qSj,
              world: detectWorld()
            });
          }
          break;
        }
        case 'mh-sub': {
          var sub = target.getAttribute('data-value');
          if (sub === 'time' || sub === 'number' || sub === 'text') {
            state.meihuaSub = sub;
            state.meihuaResult = computeCurrentMeihua();
            renderOverlay();
          }
          break;
        }
        case 'open-meihua-modal': {
          var mhRes = computeCurrentMeihua();
          state.meihuaResult = mhRes;
          if (mhRes && mhRes.five && mhRes.five.ben) {
            playChimeAudio({ type: 'hexagram-complete', binKey: mhRes.five.benBits.join('') });
            if (typeof state.onPick === 'function') {
              try {
                state.onPick({
                  realm: 'inner', oracleType: 'meihua', question: state.question,
                  binKey: mhRes.five.benBits.join(''), hex: mhRes.five.ben, hexagram: mhRes.five.ben,
                  bits: mhRes.five.benBits, movingIndices: [mhRes.movingIdx], meihua: mhRes
                });
              } catch (_) {}
            }
            openHostModal(mhRes.five.ben, {
              realm: 'inner',
              oracleType: 'meihua',
              binKey: mhRes.five.benBits.join(''),
              movingIndices: [mhRes.movingIdx],
              meihua: mhRes,
              autoOpenChart: true
            });
          }
          break;
        }
        case 'claim-daily-inner': {
          var engI = global.SNC_YIJING_ENGINE;
          if (engI) {
            state.dailyResult = engI.claimDailySign({ realm: 'inner', lang: ritualLang() });
            playChimeAudio({ type: 'hexagram-complete', binKey: state.dailyResult.binKey });
            renderOverlay();
          }
          break;
        }
        case 'open-daily-modal': {
          var dr = state.dailyResult;
          if (dr && dr.hex) {
            if (typeof state.onPick === 'function') {
              try {
                state.onPick({
                  realm: 'inner', oracleType: 'liuyao', isDaily: true, streak: dr.streak,
                  question: state.question, binKey: dr.binKey, hex: dr.hex, hexagram: dr.hex,
                  bits: dr.bits, movingIndices: dr.movingIndices, liuyao: dr.liuyao
                });
              } catch (_) {}
            }
            openHostModal(dr.hex, {
              realm: 'inner',
              oracleType: 'liuyao',
              binKey: dr.binKey,
              movingIndices: dr.movingIndices,
              liuyao: dr.liuyao,
              isDaily: true,
              streak: dr.streak,
              autoOpenChart: true
            });
          }
          break;
        }
        case 'claim-daily-surface': {
          var engS = global.SNC_YIJING_ENGINE;
          if (engS) {
            var ds = engS.claimDailySign({ realm: 'surface', lang: ritualLang() });
            var deck22 = getHostTarotDeck();
            var pickedCard = deck22[ds.tarotIndex % deck22.length] || deck22[0];
            if (pickedCard) {
              playChimeAudio({ type: 'spread-complete', spread: 1 });
              if (typeof state.onPick === 'function') {
                try {
                  state.onPick({
                    realm: 'surface', isDaily: true, streak: ds.streak, question: state.question,
                    spread: 1, cardId: pickedCard.id, card: pickedCard.raw || pickedCard, reversed: ds.reversed
                  });
                } catch (_) {}
              }
              openHostModal(pickedCard.id, {
                realm: 'surface',
                reversed: ds.reversed,
                oracleType: 'tarot',
                isDaily: true,
                streak: ds.streak,
                keepOpen: false
              });
            }
          }
          break;
        }
        case 'open-tarot-archive':
          if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.openArchiveModal === 'function') {
            global.SNC_TAROT_CELESTIAL.openArchiveModal({
              edition: state.deckMode === 'rws78' ? 'rws1909' : 'marseille1701'
            });
          }
          break;
        case 'shuffle':
          triggerShuffle();
          break;
        case 'pick-card': {
          var cardIdx = Number(target.getAttribute('data-card-index'));
          if (!isNaN(cardIdx)) handlePickCard(cardIdx, target);
          break;
        }
        case 'inspect-slot': {
          var slotIdx = Number(target.getAttribute('data-slot-index'));
          var picked = state.picks[slotIdx];
          if (picked) {
            playHoverAudio({ type: 'slot-open', slotIndex: slotIdx });
            if ((state.deckMode === 'rws78' || state.spread >= 5) && openTarotSpreadFolio(slotIdx)) {
              break;
            }
            openHostModal(picked.card.id, {
              reversed: picked.reversed,
              slotIndex: slotIdx,
              keepOpen: state.spread === 3
            });
          }
          break;
        }
        case 'open-primary-modal': {
          var first = state.picks[0];
          if (first) {
            if ((state.deckMode === 'rws78' || state.spread >= 5) && openTarotSpreadFolio(0)) {
              break;
            }
            var picksPayload = state.picks.map(function (p) {
              return {
                slotIndex: p.slotIndex,
                slotLabel: p.slotLabel,
                cardId: p.card.id,
                card: p.card.raw || p.card,
                reversed: p.reversed
              };
            });
            openHostModal(first.card.id, { reversed: first.reversed, spread: state.spread, picks: picksPayload, keepOpen: false });
          }
          break;
        }
        case 'reset-surface':
          clearTimers();
          clearFlyNodes();
          resetSurfaceState();
          renderOverlay();
          break;
        case 'cast-once':
          performSingleCast();
          break;
        case 'cast-auto':
          performAutoCast();
          break;
        case 'reset-inner':
          if (!state.casting && !state.autoRunning) {
            clearTimers();
            resetInnerState();
            renderOverlay();
          }
          break;
        case 'open-hex-modal':
          if (state.innerComplete) {
            var movingIdx = [];
            for (var mi = 0; mi < state.lines.length; mi++) {
              if (state.lines[mi].moving) movingIdx.push(mi);
            }
            openHostModal(state.matchedHex || state.matchedBinKey, {
              reversed: false,
              oracleType: 'liuyao',
              binKey: state.matchedBinKey,
              lines: state.lines.slice(),
              movingIndices: movingIdx,
              autoOpenChart: true
            });
          }
          break;
      }
    });

    function syncSajuPreviewInPlace() {
      state.sajuResult = computeCurrentSaju();
      var eraEl = root.querySelector('.snc-sj-era-box');
      var prevEl = root.querySelector('.snc-sj-preview');
      var tempS = document.createElement('div');
      tempS.innerHTML = buildSajuEraBoxHtml(state.sajuResult) + buildSajuPreviewHtml(state.sajuResult);
      var nEra = tempS.querySelector('.snc-sj-era-box');
      var nPrev = tempS.querySelector('.snc-sj-preview');
      if (eraEl && nEra) eraEl.parentNode.replaceChild(nEra, eraEl);
      if (prevEl && nPrev) prevEl.parentNode.replaceChild(nPrev, prevEl);
      var footerS = root.querySelector('.snc-ritual-footer');
      if (footerS) footerS.innerHTML = buildInnerFooterHtml();
    }

    // 梅花易数 & 四柱万世历输入框即时重算（仅更新预览与底部提示，不破坏输入框焦点）
    root.addEventListener('input', function (e) {
      var sFld = e.target && e.target.getAttribute ? e.target.getAttribute('data-saju-field') : null;
      if (sFld) {
        state[sFld] = e.target.value;
        syncSajuPreviewInPlace();
        return;
      }
      var fld = e.target && e.target.getAttribute ? e.target.getAttribute('data-mh-field') : null;
      if (!fld) return;
      state[fld] = e.target.value;
      state.meihuaResult = computeCurrentMeihua();
      var tri = root.querySelector('.snc-mh-triptych');
      var verd = root.querySelector('.snc-mh-verdict');
      var temp = document.createElement('div');
      temp.innerHTML = buildMeihuaBodyHtml();
      var nTri = temp.querySelector('.snc-mh-triptych');
      var nVerd = temp.querySelector('.snc-mh-verdict');
      if (tri && nTri) tri.parentNode.replaceChild(nTri, tri);
      if (verd && nVerd) verd.parentNode.replaceChild(nVerd, verd);
      var footer = root.querySelector('.snc-ritual-footer');
      if (footer) footer.innerHTML = buildInnerFooterHtml();
    });

    root.addEventListener('change', function (e) {
      var sFld = e.target && e.target.getAttribute ? e.target.getAttribute('data-saju-field') : null;
      if (sFld) {
        state[sFld] = e.target.value;
        syncSajuPreviewInPlace();
      }
    });

    // 悬停扇面牌音效 + 5/10 牌阵悬浮放大镜 (#6)
    var ritualLoupe = document.getElementById('sncRitualLoupe');
    if (!ritualLoupe) {
      ritualLoupe = document.createElement('div');
      ritualLoupe.id = 'sncRitualLoupe';
      ritualLoupe.className = 'snc-ritual-loupe';
      ritualLoupe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(ritualLoupe);
    }
    root.addEventListener('pointerenter', function (e) {
      var cardBtn = e.target && e.target.closest ? e.target.closest('.snc-ritual-fan-card') : null;
      if (cardBtn && !cardBtn.classList.contains('is-picked') && !cardBtn.classList.contains('is-locked')) {
        var idx = Number(cardBtn.getAttribute('data-card-index'));
        playHoverAudio({ type: 'fan-card', index: idx });
        return;
      }
      var mSlot = e.target && e.target.closest ? e.target.closest('.snc-mcard-slot.is-filled') : null;
      if (mSlot) {
        var sIdx = Number(mSlot.getAttribute('data-slot-index'));
        var pk = state.picks[sIdx];
        if (!pk || !pk.card) return;
        var isLightLp = detectHostThemeMode() === 'light';
        ritualLoupe.classList.toggle('is-rev', Boolean(pk.reversed));
        ritualLoupe.classList.toggle('is-light', isLightLp);
        if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml === 'function') {
          ritualLoupe.innerHTML =
            '<div class="snc-ritual-loupe-card">' +
              global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml(pk.card, { reversed: pk.reversed, isLight: isLightLp, scheme: state.scheme }) +
            '</div>' +
            '<b>' + escapeHtml(pk.slotLabel) + '</b>' +
            '<span>' + escapeHtml(pk.card.name + ' · ' + (pk.reversed ? R('逆位') : R('正位'))) + '</span>';
        } else {
          ritualLoupe.innerHTML =
            '<img src="' + escapeHtml(pk.card.imgUrl || '') + '" alt="' + escapeHtml(pk.card.en || pk.card.name || '') + '"/>' +
            '<b>' + escapeHtml(pk.card.name) + '</b>' +
            '<span>' + escapeHtml(pk.slotLabel + ' · ' + (pk.reversed ? R('逆位') : R('正位'))) + '</span>';
        }
        var rect = mSlot.getBoundingClientRect();
        var boardEl = state.rootEl && (state.rootEl.querySelector('.snc-t5-board') || state.rootEl.querySelector('.snc-cc-board'));
        var br = boardEl ? boardEl.getBoundingClientRect() : null;
        var lx;
        if (state.spread === 5 && br) {
          // 五牌十字：将悬浮放大镜贴靠阵图右侧留白区，绝不遮挡 3 号牌或顶栏切换胶囊
          lx = Math.min(window.innerWidth - 196, br.right + 20);
          if (rect.left > br.left + br.width * 0.62 && br.left > 210) {
            lx = Math.max(16, br.left - 204);
          }
        } else {
          lx = rect.right + 16;
          if (lx + 190 > window.innerWidth) lx = Math.max(12, rect.left - 198);
        }
        var ly = Math.max(16, Math.min(window.innerHeight - 332, rect.top - 56));
        ritualLoupe.style.left = Math.round(lx) + 'px';
        ritualLoupe.style.top = Math.round(ly) + 'px';
        ritualLoupe.classList.add('show');
      }
    }, true);
    root.addEventListener('pointerleave', function (e) {
      var mSlot = e.target && e.target.closest ? e.target.closest('.snc-mcard-slot.is-filled') : null;
      if (mSlot && ritualLoupe) ritualLoupe.classList.remove('show');
    }, true);
    root.addEventListener('click', function (e) {
      if (state.moreMenuOpen && (!e.target || !e.target.closest || !e.target.closest('.snc-ritual-more-wrap'))) {
        state.moreMenuOpen = false;
        var mm = root.querySelector('.snc-ritual-more-menu');
        if (mm) mm.hidden = true;
      }
    });
  }

  function onKeyDown(e) {
    if (e.key === 'Escape' && state.open) {
      var detailModal = global.document && global.document.getElementById('card-detail-modal');
      if (detailModal && detailModal.classList.contains('open')) return;
      close();
    }
  }

  function onResize() {
    if (state.open && state.realm === 'surface') {
      layoutFanCards(false);
    }
  }

  function resetSurfaceState() {
    state.deck = fisherYatesShuffle(getActiveTarotDeck());
    state.pickedIndices = Object.create(null);
    state.picks = [];
    state.shuffling = false;
    state.animatingPick = false;
    state.autoDealing = false;
    state.surfaceComplete = false;
  }

  function resetInnerState() {
    state.lines = [];
    state.casting = false;
    state.autoRunning = false;
    state.omikujiShaking = false;
    state.innerComplete = false;
    state.matchedHex = null;
    state.matchedBinKey = '';
    state.meihuaResult = null;
    state.dailyResult = null;
    state.omikujiShaking = false;
    state.omikujiResult = null;
    state.sajuResult = null;
  }

  // =========================================================================
  // 对外公开 API：open / close / isOpen
  // =========================================================================
  function open(options) {
    var opts = options && typeof options === 'object' ? options : {};
    clearTimers();
    clearFlyNodes();

    state.sessionId += 1;
    state.realm = opts.realm === 'inner' ? 'inner' : 'surface';
    state.originRealm = state.realm;
    state.question = typeof opts.question === 'string' ? opts.question.trim() : '';
    state.allowReversed = opts.allowReversed !== false;
    state.scheme = resolveScheme(opts.frameScheme);
    state.spread = (opts.spread === 3 || opts.spread === 5 || opts.spread === 10) ? opts.spread : 1;
    // U1 典藏双馆：单牌/圣三角默认马赛金线（与主页风格零冲突），五牌/凯尔特十字默认 1909 韦特 78 牌
    if (opts.deckMode === 'rws78' || state.spread >= 5) state.deckMode = 'rws78';
    else if (opts.deckMode === 'marseille22') state.deckMode = 'marseille22';
    else state.deckMode = 'marseille22';
    state.moreMenuOpen = false;
    state.onPick = typeof opts.onPick === 'function' ? opts.onPick : null;
    var validInner = { manual: 1, auto: 1, meihua: 1, omikuji: 1, saju: 1, daily: 1 };
    state.innerMode = (opts.innerMode && validInner[opts.innerMode]) ? opts.innerMode : defaultInnerModeForLang();
    state.sajuCityId = opts.sajuCityId || defaultSajuCityForLang();

    if (state.realm === 'surface') {
      if (state.deckMode === 'rws78' && !global.SNC_TAROT78) {
        resetSurfaceState();
        ensureTarot78Loaded(function () {
          if (state.open && state.realm === 'surface' && state.deckMode === 'rws78' && state.picks.length === 0) {
            resetSurfaceState();
            renderOverlay();
            global.requestAnimationFrame(function () {
              if (state.open && state.realm === 'surface') layoutFanCards(true);
            });
          }
        });
      } else {
        resetSurfaceState();
      }
    } else {
      resetInnerState();
    }

    if (!state.open) {
      state.prevOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
      global.addEventListener('keydown', onKeyDown);
      if (!state.resizeBound) {
        global.addEventListener('resize', onResize);
        state.resizeBound = true;
      }
    }

    state.open = true;
    renderOverlay();

    // 下一帧点亮覆层淡入过渡
    global.requestAnimationFrame(function () {
      if (state.rootEl && state.open) {
        state.rootEl.classList.add('is-visible');
        if (state.realm === 'surface') {
          layoutFanCards(true);
        }
      }
    });
  }

  function close() {
    if (!state.open) return;
    clearTimers();
    clearFlyNodes();
    state.open = false;
    state.shuffling = false;
    state.animatingPick = false;
    state.casting = false;
    state.autoRunning = false;
    state.omikujiShaking = false;

    global.removeEventListener('keydown', onKeyDown);
    document.body.style.overflow = state.prevOverflow;

    if (state.rootEl) {
      state.rootEl.classList.remove('is-visible');
    }
    var lp = document.getElementById('sncRitualLoupe');
    if (lp) lp.classList.remove('show');
    state.moreMenuOpen = false;
  }

  function isOpen() {
    return !!state.open;
  }

  global.SNC_DRAW_RITUAL = {
    open: open,
    close: close,
    isOpen: isOpen
  };
})(window);