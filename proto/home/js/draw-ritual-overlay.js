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

    // 表世界状态
    deck: [],
    pickedIndices: Object.create(null),
    picks: [],
    shuffling: false,
    animatingPick: false,
    surfaceComplete: false,

    // 里世界状态
    innerMode: 'manual', // 'manual' | 'auto'
    lines: [],           // { index, coins: [3|2,3|2,3|2], sum: 6|7|8|9, bit: 0|1, name, moving }
    casting: false,
    autoRunning: false,
    innerComplete: false,
    matchedHex: null,
    matchedBinKey: '',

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

      /* 主毛玻璃容器 */
      '.snc-ritual-shell{',
      '  position:relative;width:min(1080px,100%);max-height:min(94vh,840px);display:flex;flex-direction:column;',
      '  background:linear-gradient(165deg,rgba(16,22,40,.84) 0%,rgba(8,11,22,.9) 55%,rgba(11,15,29,.88) 100%);',
      '  border:1px solid var(--snc-accent-dim);border-radius:22px;',
      '  box-shadow:0 28px 90px rgba(0,0,0,.72),0 0 0 1px rgba(255,255,255,.05) inset,0 0 42px var(--snc-accent-dim);',
      '  overflow:hidden;transform:translateY(16px) scale(.975);transition:transform .44s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-root.is-visible .snc-ritual-shell{transform:translateY(0) scale(1);}',

      /* 四角雕花角饰 */
      '.snc-ritual-corner{position:absolute;width:22px;height:22px;pointer-events:none;z-index:4;opacity:.78;}',
      '.snc-ritual-corner::before,.snc-ritual-corner::after{content:"";position:absolute;background:var(--snc-accent);}',
      '.snc-ritual-corner.tl{top:10px;left:10px;}.snc-ritual-corner.tl::before{top:0;left:0;width:16px;height:1.5px;}.snc-ritual-corner.tl::after{top:0;left:0;width:1.5px;height:16px;}',
      '.snc-ritual-corner.tr{top:10px;right:10px;}.snc-ritual-corner.tr::before{top:0;right:0;width:16px;height:1.5px;}.snc-ritual-corner.tr::after{top:0;right:0;width:1.5px;height:16px;}',
      '.snc-ritual-corner.bl{bottom:10px;left:10px;}.snc-ritual-corner.bl::before{bottom:0;left:0;width:16px;height:1.5px;}.snc-ritual-corner.bl::after{bottom:0;left:0;width:1.5px;height:16px;}',
      '.snc-ritual-corner.br{bottom:10px;right:10px;}.snc-ritual-corner.br::before{bottom:0;right:0;width:16px;height:1.5px;}.snc-ritual-corner.br::after{bottom:0;right:0;width:1.5px;height:16px;}',

      /* 顶栏 */
      '.snc-ritual-header{',
      '  position:relative;z-index:3;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;',
      '  padding:16px 22px 14px;border-bottom:1px solid rgba(255,255,255,.08);',
      '  background:linear-gradient(180deg,rgba(255,255,255,.035) 0%,rgba(255,255,255,0) 100%);',
      '}',
      '.snc-ritual-brand{display:flex;align-items:center;gap:10px;min-width:0;}',
      '.snc-ritual-realm-tag{',
      '  display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;font-size:12px;letter-spacing:.14em;',
      '  color:var(--snc-accent-bright);background:var(--snc-accent-dim);border:1px solid var(--snc-accent-dim);white-space:nowrap;',
      '}',
      '.snc-ritual-tabs{',
      '  display:inline-flex;align-items:center;padding:3px;border-radius:999px;',
      '  background:rgba(4,7,16,.66);border:1px solid rgba(255,255,255,.1);box-shadow:0 2px 12px rgba(0,0,0,.3) inset;',
      '}',
      '.snc-ritual-tab{',
      '  appearance:none;border:0;background:transparent;color:var(--snc-text-muted);cursor:pointer;',
      '  padding:6px 14px;border-radius:999px;font-size:12.5px;letter-spacing:.08em;white-space:nowrap;',
      '  transition:all .26s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-tab:hover{color:var(--snc-text);}',
      '.snc-ritual-tab.is-active{',
      '  color:#0c101b;font-weight:600;',
      '  background:linear-gradient(135deg,var(--snc-accent-bright) 0%,var(--snc-accent) 100%);',
      '  box-shadow:0 0 18px var(--snc-accent-glow);',
      '}',
      '.snc-ritual-header-right{display:flex;align-items:center;justify-content:flex-end;gap:10px;}',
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

      /* 主舞台 */
      '.snc-ritual-body{',
      '  position:relative;z-index:2;flex:1;min-height:0;display:flex;flex-direction:column;',
      '  padding:16px 24px 12px;overflow-y:auto;overflow-x:hidden;',
      '  scrollbar-width:none;-ms-overflow-style:none;',
      '}',
      '.snc-ritual-body::-webkit-scrollbar{display:none;}',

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

      /* ================= 表世界：卡槽区 ================= */
      '.snc-ritual-slots{',
      '  display:flex;align-items:stretch;justify-content:center;gap:clamp(14px,3vw,34px);',
      '  margin:2px auto 10px;width:100%;max-width:780px;',
      '}',
      '.snc-ritual-slot{',
      '  position:relative;display:flex;flex-direction:column;align-items:center;gap:7px;width:clamp(124px,14.8vw,154px);',
      '}',
      '.snc-ritual-slot-frame{',
      '  position:relative;width:100%;aspect-ratio:380/610;border-radius:12px;',
      '  border:1px dashed var(--snc-accent-dim);background:rgba(8,12,24,.56);',
      '  box-shadow:0 10px 28px rgba(0,0,0,.38) inset;display:flex;align-items:center;justify-content:center;',
      '  overflow:hidden;transition:all .35s var(--snc-ease-silk);',
      '}',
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
      '  animation:snc-card-settle .46s var(--snc-ease-spring) both;',
      '}',
      '@keyframes snc-card-settle{from{opacity:0;transform:scale(.88);}to{opacity:1;transform:scale(1);}}',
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
      '.snc-ritual-slot-card.is-reversed .snc-ritual-slot-art{transform:rotate(180deg);}',
      '.snc-ritual-slot-meta{width:100%;flex:none;display:flex;flex-direction:column;align-items:center;gap:1px;}',
      '.snc-ritual-slot-name{font-size:12.5px;font-weight:600;letter-spacing:.08em;color:var(--snc-text);line-height:1.22;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;}',
      '.snc-ritual-slot-en{font-size:8.5px;letter-spacing:.07em;color:var(--snc-text-muted);text-transform:uppercase;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.snc-ritual-orient-badge{',
      '  flex:none;padding:1.5px 7px;border-radius:999px;font-size:9.5px;letter-spacing:.12em;',
      '  border:1px solid var(--snc-accent-dim);color:var(--snc-accent-bright);background:rgba(255,255,255,.05);',
      '}',
      '.snc-ritual-orient-badge.is-reversed{border-color:rgba(232,126,154,.45);color:#ffb7cb;background:rgba(232,126,154,.14);}',

      /* ================= 表世界：22 张 -32°~+32° 弧形盲扇 ================= */
      '.snc-ritual-fan-stage{',
      '  position:relative;flex:1;min-height:245px;display:flex;align-items:flex-end;justify-content:center;',
      '  padding-bottom:14px;overflow:visible;user-select:none;-webkit-user-select:none;',
      '}',
      '.snc-ritual-fan-arc{position:relative;width:100%;height:230px;display:flex;align-items:flex-end;justify-content:center;}',
      '.snc-ritual-fan-card{',
      '  position:absolute;left:50%;bottom:12px;width:var(--snc-card-w,96px);aspect-ratio:380/610;',
      '  margin-left:calc(var(--snc-card-w,96px) * -0.5);transform-origin:50% 92%;',
      '  transform:translate3d(var(--fan-x,0px),var(--fan-y,0px),0) rotate(var(--fan-angle,0deg)) scale(1);',
      '  transition:transform .56s var(--snc-ease-spring),opacity .32s ease;',
      '  transition-delay:var(--fan-delay,0ms);cursor:pointer;border:0;padding:0;background:transparent;outline:none;',
      '}',
      '.snc-ritual-fan-card:hover,.snc-ritual-fan-card:focus-visible{z-index:90 !important;}',
      '.snc-ritual-fan-card.is-converged{',
      '  transform:translate3d(0px,14px,0) rotate(var(--converge-rot,0deg)) scale(.92);',
      '  transition:transform .38s cubic-bezier(.42,0,.2,1);transition-delay:var(--converge-delay,0ms);',
      '}',
      '.snc-ritual-fan-card.is-picked{opacity:0;pointer-events:none;transform:translate3d(var(--fan-x,0px),calc(var(--fan-y,0px) - 34px),0) rotate(var(--fan-angle,0deg)) scale(.86);}',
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

      /* 3D 飞牌翻面克隆体 */
      '.snc-ritual-fly-wrap{',
      '  position:fixed;z-index:99999;pointer-events:none;perspective:1100px;',
      '  transition:left .62s var(--snc-ease-silk),top .62s var(--snc-ease-silk),width .62s var(--snc-ease-silk),height .62s var(--snc-ease-silk),transform .62s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-fly-card{',
      '  position:relative;width:100%;height:100%;transform-style:preserve-3d;',
      '  transition:transform .62s var(--snc-ease-silk);',
      '}',
      '.snc-ritual-fly-card.is-flipped{transform:rotateY(180deg);}',
      '.snc-ritual-fly-face{',
      '  position:absolute;inset:0;border-radius:11px;overflow:hidden;backface-visibility:hidden;-webkit-backface-visibility:hidden;',
      '  border:1px solid var(--snc-accent);box-shadow:0 18px 46px rgba(0,0,0,.72),0 0 28px var(--snc-accent-glow);',
      '}',
      '.snc-ritual-fly-back{background:#090d19;}',
      '.snc-ritual-fly-back svg{width:100%;height:100%;display:block;}',
      '.snc-ritual-fly-front{',
      '  transform:rotateY(180deg);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:10px;',
      '  background:radial-gradient(circle at 50% 25%,rgba(46,56,92,.88) 0%,rgba(11,15,28,.98) 82%);color:var(--snc-text);',
      '}',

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
  // 古铜钱 SVG 生成器（纯离线矢量，阳面干支文字 / 阴面云纹方孔）
  // =========================================================================
  function renderCoinSvg(idx, side, scheme) {
    var ins = COIN_INSCRIPTIONS[idx % COIN_INSCRIPTIONS.length];
    var uid = 'snc-coin-' + state.sessionId + '-' + idx + '-' + side;
    var isYang = side === 'yang';
    var rimColor = scheme === 'c2' ? '#b8cee8' : (scheme === 'c3' ? '#d4a6ea' : '#dfbe7a');
    var midColor = scheme === 'c2' ? '#62768f' : (scheme === 'c3' ? '#6d4b82' : '#7b5e2e');
    var deepColor = scheme === 'c2' ? '#1c2432' : (scheme === 'c3' ? '#24182e' : '#261d10');

    var innerDetail = isYang
      ? (
        '<text x="50" y="25" text-anchor="middle" fill="#f7e7c2" font-size="13" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.top + '</text>' +
        '<text x="50" y="84" text-anchor="middle" fill="#f7e7c2" font-size="13" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.bottom + '</text>' +
        '<text x="21" y="54.5" text-anchor="middle" fill="#f7e7c2" font-size="12.5" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.left + '</text>' +
        '<text x="79" y="54.5" text-anchor="middle" fill="#f7e7c2" font-size="12.5" font-weight="700" font-family="Songti SC,Noto Serif SC,serif">' + ins.right + '</text>'
      )
      : (
        '<path d="M26 24 C36 16, 64 16, 74 24" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.72" stroke-linecap="round"/>' +
        '<path d="M26 76 C36 84, 64 84, 74 76" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.72" stroke-linecap="round"/>' +
        '<path d="M24 30 C16 40, 16 60, 24 70" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.62" stroke-linecap="round"/>' +
        '<path d="M76 30 C84 40, 84 60, 76 70" fill="none" stroke="' + rimColor + '" stroke-width="1.8" stroke-opacity="0.62" stroke-linecap="round"/>' +
        '<circle cx="50" cy="20" r="2.2" fill="' + rimColor + '" fill-opacity="0.8"/>' +
        '<circle cx="50" cy="80" r="2.2" fill="' + rimColor + '" fill-opacity="0.8"/>'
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

  function applyThemeTokens(root, scheme) {
    var palette = resolveSchemePalette(scheme);
    root.setAttribute('data-scheme', scheme);
    root.setAttribute('data-realm', state.realm);
    root.style.setProperty('--snc-accent', palette.accent);
    root.style.setProperty('--snc-accent-bright', palette.accentBright);
    root.style.setProperty('--snc-accent-dim', palette.accentDim);
    root.style.setProperty('--snc-accent-glow', palette.accentGlow);
    root.style.setProperty('--snc-foil-tint', palette.foilTint);
    root.style.setProperty('--snc-foil-edge', palette.foilEdge);
    return palette;
  }

  function renderOverlay() {
    var root = ensureRoot();
    var palette = applyThemeTokens(root, state.scheme);
    var isSurface = state.realm === 'surface';
    var questionText = state.question
      ? state.question
      : (isSurface ? R('静心凝念，择取与你共振的命运牌面') : R('诚心起念，掷铜钱六次以成周易本卦'));

    var tabsHtml = isSurface
      ? (
        '<div class="snc-ritual-tabs" role="tablist" aria-label="' + escapeHtml(R('塔罗牌阵切换')) + '">' +
          '<button type="button" class="snc-ritual-tab' + (state.spread === 1 ? ' is-active' : '') + '" data-action="spread" data-value="1">' + escapeHtml(R('单牌直占')) + '</button>' +
          '<button type="button" class="snc-ritual-tab' + (state.spread === 3 ? ' is-active' : '') + '" data-action="spread" data-value="3">' + escapeHtml(R('圣三角三牌阵 · 缘起 / 此刻 / 趋向')) + '</button>' +
        '</div>'
      )
      : (
        '<div class="snc-ritual-tabs" role="tablist" aria-label="' + escapeHtml(R('周易起卦模式')) + '">' +
          '<button type="button" class="snc-ritual-tab' + (state.innerMode === 'manual' ? ' is-active' : '') + '" data-action="inner-mode" data-value="manual">' + escapeHtml(R('六掷铜钱')) + '</button>' +
          '<button type="button" class="snc-ritual-tab' + (state.innerMode === 'auto' ? ' is-active' : '') + '" data-action="inner-mode" data-value="auto">' + escapeHtml(R('一念起卦 · 自动六连掷')) + '</button>' +
        '</div>'
      );

    root.innerHTML =
      '<div class="snc-ritual-cosmos" aria-hidden="true"></div>' +
      '<div class="snc-ritual-shell">' +
        '<span class="snc-ritual-corner tl"></span><span class="snc-ritual-corner tr"></span>' +
        '<span class="snc-ritual-corner bl"></span><span class="snc-ritual-corner br"></span>' +
        '<header class="snc-ritual-header">' +
          '<div class="snc-ritual-brand">' +
            '<span class="snc-ritual-realm-tag">' + escapeHtml(isSurface ? R('✦ 昼仪 · 塔罗盲扇') : R('☯ 宵仪 · 周易金钱课')) + '</span>' +
            
          '</div>' +
          tabsHtml +
          '<div class="snc-ritual-header-right">' +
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

  function buildSurfaceBodyHtml() {
    var slotDefs = spreadSlotDefs(state.spread);
    var slotsHtml = '<section class="snc-ritual-slots" aria-label="' + escapeHtml(R('已抽卡槽')) + '">';
    for (var s = 0; s < slotDefs.length; s++) {
      var pick = state.picks[s];
      var isNext = !pick && s === state.picks.length && !state.surfaceComplete;
      var cls = 'snc-ritual-slot' + (pick ? ' is-filled' : '') + (isNext ? ' is-next' : '');
      var innerHtml;
      if (pick) {
        innerHtml =
          '<div class="snc-ritual-slot-card' + (pick.reversed ? ' is-reversed' : '') + '">' +
            '<span class="snc-ritual-slot-numeral">' + escapeHtml(pick.card.numeral) + '</span>' +
            renderTarotFaceArtHtml(pick.card, false) +
            '<div class="snc-ritual-slot-meta">' +
              '<div class="snc-ritual-slot-name">' + escapeHtml(pick.card.name) + '</div>' +
              (pick.card.en ? '<div class="snc-ritual-slot-en">' + escapeHtml(pick.card.en) + '</div>' : '') +
            '</div>' +
            '<span class="snc-ritual-orient-badge' + (pick.reversed ? ' is-reversed' : '') + '">' + escapeHtml(pick.reversed ? R('逆位') : R('正位')) + '</span>' +
          '</div>';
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

    var fanHtml = '<section class="snc-ritual-fan-stage" aria-label="' + escapeHtml(R('22 张大阿卡纳盲扇')) + '"><div class="snc-ritual-fan-arc">';
    for (var i = 0; i < state.deck.length; i++) {
      var isPicked = !!state.pickedIndices[i];
      var locked = state.surfaceComplete || state.shuffling || state.animatingPick;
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

    return slotsHtml + fanHtml;
  }

  function buildSurfaceFooterHtml() {
    var total = state.spread;
    var count = state.picks.length;
    var statusText;
    if (state.shuffling) {
      statusText = R('正在以 Fisher-Yates 星轨洗牌重排 22 张大阿卡纳…');
    } else if (state.surfaceComplete) {
      statusText = R('牌阵已定 · 点击上方牌面可随时重阅签文');
    } else {
      statusText = R('已择 {c} / {t} 牌 · 逆位机制：{r}', {
        c: count, t: total, r: state.allowReversed ? R('开启（约30%）') : R('关闭')
      });
    }

    var actions = '';
    if (!state.surfaceComplete) {
      actions +=
        '<button type="button" class="snc-ritual-btn" data-action="shuffle"' +
          (state.shuffling || state.animatingPick || count > 0 ? ' disabled' : '') +
        '>' + escapeHtml(R('↻ 洗牌重排')) + '</button>';
    } else {
      actions +=
        '<button type="button" class="snc-ritual-btn" data-action="reset-surface">' + escapeHtml(R('↻ 重新起占')) + '</button>' +
        '<button type="button" class="snc-ritual-btn is-primary" data-action="open-primary-modal">' + escapeHtml(R('✦ 查看完整签文')) + '</button>';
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
    var cards = arcEl.querySelectorAll('.snc-ritual-fan-card');
    var n = cards.length;
    if (!n) return;

    var stageW = Math.max(300, arcEl.clientWidth || 760);
    var cardW = Math.max(66, Math.min(104, Math.round(stageW * 0.106)));
    var maxSpanX = Math.max(120, Math.min(340, (stageW - cardW) * 0.46));
    var radiusY = Math.max(210, Math.min(430, stageW * 0.44));

    for (var i = 0; i < n; i++) {
      var cardEl = cards[i];
      var norm = n > 1 ? ((i / (n - 1)) * 2 - 1) : 0; // -1 .. +1
      var angleDeg = norm * 32;                       // 严格 -32° ~ +32°
      var rad = angleDeg * Math.PI / 180;
      var x = (Math.sin(rad) / Math.sin(32 * Math.PI / 180)) * maxSpanX;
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
    if (state.shuffling || state.animatingPick || state.surfaceComplete) return;
    if (state.pickedIndices[cardIndex]) return;
    var slotDefs = spreadSlotDefs(state.spread);
    var targetSlotIdx = state.picks.length;
    if (targetSlotIdx >= slotDefs.length) return;

    var card = state.deck[cardIndex];
    if (!card) return;

    state.animatingPick = true;
    state.pickedIndices[cardIndex] = true;
    var reversed = state.allowReversed ? (Math.random() < REVERSED_PROBABILITY) : false;

    playChimeAudio({ type: 'card-pick', slotIndex: targetSlotIdx, reversed: reversed });

    var slotFrameEl = state.rootEl.querySelector('.snc-ritual-slot[data-slot-index="' + targetSlotIdx + '"] .snc-ritual-slot-frame');
    var startRect = btnEl.getBoundingClientRect();
    var endRect = slotFrameEl ? slotFrameEl.getBoundingClientRect() : startRect;

    btnEl.classList.add('is-picked');
    lockAllFanCards(true);

    // 生成 3D 翻牌飞行克隆
    var flyWrap = document.createElement('div');
    flyWrap.className = 'snc-ritual-fly-wrap';
    flyWrap.style.left = startRect.left + 'px';
    flyWrap.style.top = startRect.top + 'px';
    flyWrap.style.width = startRect.width + 'px';
    flyWrap.style.height = startRect.height + 'px';
    var startAngle = btnEl.style.getPropertyValue('--fan-angle') || '0deg';
    flyWrap.style.transform = 'rotate(' + startAngle + ')';

    var flyUid = 'snc-fly-' + state.sessionId + '-' + targetSlotIdx;
    flyWrap.innerHTML =
      '<div class="snc-ritual-fly-card">' +
        '<div class="snc-ritual-fly-face snc-ritual-fly-back">' + renderHostCardBackSvg(state.scheme, flyUid) + '</div>' +
        '<div class="snc-ritual-fly-face snc-ritual-fly-front">' +
          '<span class="snc-ritual-slot-numeral">' + escapeHtml(card.numeral) + '</span>' +
          renderTarotFaceArtHtml(card, reversed) +
          '<div class="snc-ritual-slot-name">' + escapeHtml(card.name) + '</div>' +
          '<span class="snc-ritual-orient-badge' + (reversed ? ' is-reversed' : '') + '">' + escapeHtml(reversed ? R('逆位') : R('正位')) + '</span>' +
        '</div>' +
      '</div>';

    document.body.appendChild(flyWrap);
    state.flyNodes.push(flyWrap);

    // 强制重排触发平滑飞行 + 180° 翻转
    void flyWrap.offsetWidth;
    flyWrap.style.left = endRect.left + 'px';
    flyWrap.style.top = endRect.top + 'px';
    flyWrap.style.width = endRect.width + 'px';
    flyWrap.style.height = endRect.height + 'px';
    flyWrap.style.transform = 'rotate(0deg)';
    var flyCard = flyWrap.querySelector('.snc-ritual-fly-card');
    if (flyCard) flyCard.classList.add('is-flipped');

    schedule(function () {
      if (flyWrap.parentNode) flyWrap.parentNode.removeChild(flyWrap);
      var fIdx = state.flyNodes.indexOf(flyWrap);
      if (fIdx !== -1) state.flyNodes.splice(fIdx, 1);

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

      refreshSurfaceSlots();
      updateSurfaceFooter();
      if (!allDone) {
        lockAllFanCards(false);
      } else {
        completeSurfaceRitual();
      }
    }, 640);
  }

  function lockAllFanCards(locked) {
    if (!state.rootEl) return;
    var cards = state.rootEl.querySelectorAll('.snc-ritual-fan-card');
    for (var i = 0; i < cards.length; i++) {
      if (locked) cards[i].classList.add('is-locked');
      else cards[i].classList.remove('is-locked');
    }
  }

  function refreshSurfaceSlots() {
    if (!state.rootEl) return;
    var container = state.rootEl.querySelector('.snc-ritual-slots');
    if (!container) return;
    var temp = document.createElement('div');
    temp.innerHTML = buildSurfaceBodyHtml();
    var freshSlots = temp.querySelector('.snc-ritual-slots');
    if (freshSlots) {
      container.parentNode.replaceChild(freshSlots, container);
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
  // 里世界：《周易》六掷铜钱成卦仪式
  // =========================================================================
  function buildInnerBodyHtml() {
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
      readoutHtml = '<span>' + escapeHtml(R('古铜钱三枚已备（字面=阳3，背面=阴2），自初爻至上爻次第成卦')) + '</span>';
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
    for (var i = 0; i < state.lines.length; i++) {
      if (state.lines[i].moving) movingNames.push(yaoPos(i) + ' ' + R(state.lines[i].name));
    }
    var sub = (hex && (hex.trigrams || hex.nature || hex.summary || hex.judgment)) ||
      (movingNames.length ? R('动爻：{list}', { list: movingNames.join(isZhUi() ? '、' : ', ') }) : R('六爻皆静 · 宜守本卦'));

    return (
      '<span class="snc-ritual-hex-symbol">' + escapeHtml(symbol) + '</span>' +
      '<div class="snc-ritual-hex-summary">' +
        '<strong>' + escapeHtml(R('{title}（{key}）', { title: title, key: state.matchedBinKey })) + '</strong>' +
        '<span>' + escapeHtml(sub) + '</span>' +
      '</div>'
    );
  }

  function buildInnerFooterHtml() {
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
      body.innerHTML = buildInnerBodyHtml();
      var litRow = body.querySelector('.snc-ritual-yao-row[data-yao-index="' + justLitIdx + '"]');
      if (litRow) litRow.classList.add('is-just-lit');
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
          var nextSpread = Number(target.getAttribute('data-value')) === 3 ? 3 : 1;
          if (nextSpread !== state.spread) {
            clearTimers();
            clearFlyNodes();
            state.spread = nextSpread;
            resetSurfaceState();
            renderOverlay();
          }
          break;
        }
        case 'inner-mode': {
          var mode = target.getAttribute('data-value') === 'auto' ? 'auto' : 'manual';
          if (mode !== state.innerMode && !state.autoRunning && !state.casting) {
            state.innerMode = mode;
            renderOverlay();
          }
          break;
        }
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
              binKey: state.matchedBinKey,
              lines: state.lines.slice(),
              movingIndices: movingIdx
            });
          }
          break;
      }
    });

    // 悬停扇面牌时触发宿主音效
    root.addEventListener('pointerenter', function (e) {
      var cardBtn = e.target && e.target.closest ? e.target.closest('.snc-ritual-fan-card') : null;
      if (!cardBtn || cardBtn.classList.contains('is-picked') || cardBtn.classList.contains('is-locked')) return;
      var idx = Number(cardBtn.getAttribute('data-card-index'));
      playHoverAudio({ type: 'fan-card', index: idx });
    }, true);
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
    state.deck = fisherYatesShuffle(getHostTarotDeck());
    state.pickedIndices = Object.create(null);
    state.picks = [];
    state.shuffling = false;
    state.animatingPick = false;
    state.surfaceComplete = false;
  }

  function resetInnerState() {
    state.lines = [];
    state.casting = false;
    state.autoRunning = false;
    state.innerComplete = false;
    state.matchedHex = null;
    state.matchedBinKey = '';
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
    state.question = typeof opts.question === 'string' ? opts.question.trim() : '';
    state.allowReversed = opts.allowReversed !== false;
    state.scheme = resolveScheme(opts.frameScheme);
    state.spread = opts.spread === 3 ? 3 : 1;
    state.onPick = typeof opts.onPick === 'function' ? opts.onPick : null;
    state.innerMode = 'manual';

    if (state.realm === 'surface') {
      resetSurfaceState();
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

    global.removeEventListener('keydown', onKeyDown);
    document.body.style.overflow = state.prevOverflow;

    if (state.rootEl) {
      state.rootEl.classList.remove('is-visible');
    }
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