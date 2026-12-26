/**
 * tiangong-luxury-card-modal.js (G3)
 * 天工浑天玄仪 · 奢华雕花卡牌详情窗（Scheme B 3D 视差星龛 + C1/C2/C3 烫金/冷箔/双界圣殿雕花框）
 * 严格遵循 luxury-card-frames.js 380×610 安全区契约：零叠字、零拉伸 32×32 圆形关闭钮、无「借此签灵感染画布」按钮。
 * 支持三套牌源：bigua12（Ch02 十二辟卦）/ tarot22（昼仪 22 大阿卡纳正逆位）/ yijing64（宵仪 周易 64 卦）
 */
(function (global) {
  'use strict';

  var STORAGE_SCHEME_KEY = 'snc.card.frame.scheme';
  var VALID_SCHEMES = { c1: true, c2: true, c3: true };
  var SCHEME_LABELS = { c1: 'C1 烫金', c2: 'C2 冷箔', c3: 'C3 圣殿' };
  var PALETTE_ACCENTS = {
    obsidian:  { a: '#c87638', soft: 'rgba(200,118,56,0.16)', foilA: '#7a5828', foilB: '#c89b52', foilC: '#f0d494', foilD: '#fff4d6' },
    cobalt:    { a: '#4f7fc8', soft: 'rgba(79,127,200,0.16)', foilA: '#3b5882', foilB: '#8fb4e6', foilC: '#cfe3ff', foilD: '#f2f7ff' },
    verdigris: { a: '#3d9986', soft: 'rgba(61,153,134,0.16)', foilA: '#2e6b60', foilB: '#7ac7b4', foilC: '#bdeee0', foilD: '#eefffb' },
    amber:     { a: '#c98e2b', soft: 'rgba(201,142,43,0.16)', foilA: '#7c5319', foilB: '#d9a441', foilC: '#f5d78c', foilD: '#fff8de' },
    crimson:   { a: '#b84b4b', soft: 'rgba(184,75,75,0.16)',  foilA: '#6e2c2e', foilB: '#cf7d72', foilC: '#f2c1b6', foilD: '#fff0ec' },
    graphite:  { a: '#7c8ba1', soft: 'rgba(124,139,161,0.16)', foilA: '#505a68', foilB: '#a6b3c7', foilC: '#dbe3f0', foilD: '#f7faff' },
    imperial:  { a: '#b08942', soft: 'rgba(176,137,66,0.16)', foilA: '#6e5220', foilB: '#c9a154', foilC: '#edd498', foilD: '#fff6de' },
    celadon:   { a: '#5b948f', soft: 'rgba(91,148,143,0.16)', foilA: '#3c6662', foilB: '#8fc2bd', foilC: '#cae8e4', foilD: '#f1fcfb' },
    sapphire:  { a: '#3e6eb8', soft: 'rgba(62,110,184,0.16)', foilA: '#2f4d80', foilB: '#7ea6e0', foilC: '#c2daff', foilD: '#eef5ff' },
    amethyst:  { a: '#7e62b5', soft: 'rgba(126,98,181,0.16)', foilA: '#543c7a', foilB: '#ad94de', foilC: '#dacbfa', foilD: '#f7f2ff' }
  };

  var BASE_12_ARCANA = [
    { id: 'I',    numeral: 'I',    title: '魔术师 · 水星', frenchTarot: 'LE BATELEUR',   frenchSub: 'Mercurius · Initium',   esotericIcon: 'planet-mercury' },
    { id: 'II',   numeral: 'II',   title: '女祭司 · 月相', frenchTarot: 'LA PAPESSE',    frenchSub: 'Luna · Secretum',       esotericIcon: 'planet-moon' },
    { id: 'III',  numeral: 'III',  title: '皇后 · 金星',   frenchTarot: "L'IMPÉRATRICE", frenchSub: 'Venus · Flora',         esotericIcon: 'planet-venus' },
    { id: 'VI',   numeral: 'VI',   title: '恋人 · 双子',   frenchTarot: "L'AMOUREUX",    frenchSub: 'Gemini · Foedus',       esotericIcon: 'sign-gemini' },
    { id: 'VII',  numeral: 'VII',  title: '战车 · 巨蟹',   frenchTarot: 'LE CHARIOT',    frenchSub: 'Cancer · Imperium',     esotericIcon: 'sign-cancer' },
    { id: 'IX',   numeral: 'IX',   title: '隐者 · 处女',   frenchTarot: "L'ERMITE",      frenchSub: 'Virgo · Lucerna',       esotericIcon: 'sign-virgo' },
    { id: 'X',    numeral: 'X',    title: '命运之轮 · 木星', frenchTarot: 'LA ROUE',     frenchSub: 'Jupiter · Rota',        esotericIcon: 'planet-jupiter' },
    { id: 'XI',   numeral: 'XI',   title: '力量 · 狮子',   frenchTarot: 'LA FORCE',      frenchSub: 'Leo · Virtus',          esotericIcon: 'sign-leo' },
    { id: 'XIV',  numeral: 'XIV',  title: '节制 · 射手',   frenchTarot: 'TEMPÉRANCE',    frenchSub: 'Sagittarius · Modulus', esotericIcon: 'sign-sagittarius' },
    { id: 'XVII', numeral: 'XVII', title: '星星 · 水瓶',   frenchTarot: "L'ÉTOILE",      frenchSub: 'Aquarius · Stella',     esotericIcon: 'sign-aquarius' },
    { id: 'XVIII',numeral: 'XVIII',title: '月亮 · 双鱼',   frenchTarot: 'LA LUNE',       frenchSub: 'Pisces · Somnium',      esotericIcon: 'sign-pisces' },
    { id: 'XXI',  numeral: 'XXI',  title: '世界 · 土星',   frenchTarot: 'LE MONDE',      frenchSub: 'Saturnus · Corona',     esotericIcon: 'planet-saturn' }
  ];

  var ARCANA_ORDER_22 = ['0','I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'];

  var BASE_12_EMBLEM_SVGS = {
    I: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><ellipse cx="120" cy="84" rx="34" ry="12"/><ellipse cx="120" cy="84" rx="18" ry="6"/><line x1="120" y1="112" x2="120" y2="236"/><circle cx="120" cy="112" r="9"/><path d="M72 176 H168"/><path d="M84 196 L96 226 L108 196 Z"/><circle cx="148" cy="212" r="14"/><path d="M120 250 L102 276 H138 Z"/><path d="M62 128 C78 148 92 156 120 156 C148 156 162 148 178 128" stroke-dasharray="3 4" opacity="0.65"/><circle cx="120" cy="156" r="32" opacity="0.35"/></svg>',
    II: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M120 68 C94 94 94 146 120 172 C104 150 104 90 120 68 Z"/><line x1="78" y1="100" x2="78" y2="256"/><line x1="162" y1="100" x2="162" y2="256"/><path d="M72 100 H84 M156 100 H168 M72 256 H84 M156 256 H168"/><rect x="102" y="186" width="36" height="52" rx="4"/><line x1="110" y1="202" x2="130" y2="202"/><line x1="110" y1="214" x2="130" y2="214"/><line x1="110" y1="226" x2="124" y2="226"/><circle cx="120" cy="130" r="46" opacity="0.35"/></svg>',
    III: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="120" cy="134" r="34"/><line x1="120" y1="168" x2="120" y2="236"/><line x1="94" y1="204" x2="146" y2="204"/><path d="M84 94 L98 110 L110 88 L120 106 L130 88 L142 110 L156 94"/><circle cx="120" cy="134" r="14" stroke-dasharray="2 3"/><path d="M76 236 C96 220 144 220 164 236"/><circle cx="120" cy="134" r="56" opacity="0.35"/><path d="M120 60 L124 72 L136 76 L124 80 L120 92 L116 80 L104 76 L116 72 Z"/></svg>',
    VI: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="120" cy="96" r="22"/><path d="M120 56 V66 M120 126 V136 M80 96 H90 M150 96 H160 M92 68 L99 75 M141 117 L148 124 M148 68 L141 75 M99 117 L92 124"/><circle cx="102" cy="196" r="42"/><circle cx="138" cy="196" r="42"/><path d="M120 164 C132 184 132 208 120 228 C108 208 108 184 120 164 Z"/><line x1="120" y1="238" x2="120" y2="268"/><circle cx="120" cy="196" r="6" opacity="0.8"/></svg>',
    VII: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M68 122 C68 84 172 84 172 122"/><rect x="78" y="122" width="84" height="96" rx="4"/><line x1="120" y1="86" x2="120" y2="262"/><circle cx="94" cy="238" r="22"/><circle cx="146" cy="238" r="22"/><path d="M100 156 L120 132 L140 156 L120 180 Z"/><path d="M88 122 V218 M152 122 V218" opacity="0.5"/><circle cx="120" cy="156" r="8"/></svg>',
    IX: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><line x1="120" y1="68" x2="120" y2="270"/><path d="M96 116 L120 90 L144 116 L138 164 H102 Z"/><path d="M120 112 L124 128 L140 132 L124 136 L120 152 L116 136 L100 132 L116 128 Z"/><circle cx="120" cy="132" r="54" stroke-dasharray="3 5" opacity="0.5"/><path d="M88 228 C104 206 136 206 152 228"/><circle cx="120" cy="132" r="5"/></svg>',
    X: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="120" cy="170" r="68"/><circle cx="120" cy="170" r="48"/><circle cx="120" cy="170" r="18"/><line x1="120" y1="88" x2="120" y2="252"/><line x1="38" y1="170" x2="202" y2="170"/><line x1="72" y1="122" x2="168" y2="218"/><line x1="168" y1="122" x2="72" y2="218"/><path d="M110 74 L120 62 L130 74 Z"/><circle cx="120" cy="170" r="5"/></svg>',
    XI: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M74 102 C74 82 104 82 120 102 C136 122 166 122 166 102 C166 82 136 82 120 102 C104 122 74 122 74 102 Z"/><circle cx="120" cy="196" r="48"/><path d="M90 196 C98 164 142 164 150 196 C142 228 98 228 90 196 Z"/><circle cx="120" cy="196" r="16"/><path d="M120 132 V260 M60 196 H180" opacity="0.35" stroke-dasharray="3 4"/><path d="M104 196 L120 176 L136 196 L120 216 Z"/></svg>',
    XIV: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M72 114 L96 160 L120 114 Z"/><path d="M120 226 L144 180 L168 226 Z"/><path d="M96 160 C112 172 128 168 144 180"/><path d="M96 160 C106 190 134 190 144 180" stroke-dasharray="2 3"/><circle cx="120" cy="170" r="64" opacity="0.38"/><path d="M120 68 L134 90 L120 104 L106 90 Z"/><line x1="78" y1="252" x2="162" y2="252"/><circle cx="120" cy="170" r="7"/></svg>',
    XVII: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M120 74 L132 118 L176 130 L132 142 L120 186 L108 142 L64 130 L108 118 Z"/><path d="M120 96 L148 130 L120 164 L92 130 Z" opacity="0.65"/><circle cx="120" cy="130" r="10"/><circle cx="76" cy="84" r="5"/><circle cx="164" cy="84" r="5"/><circle cx="82" cy="186" r="4"/><circle cx="158" cy="186" r="4"/><path d="M68 226 Q94 210 120 226 T172 226"/><path d="M76 248 Q100 234 120 248 T164 248" opacity="0.7"/><circle cx="120" cy="130" r="56" stroke-dasharray="2 5" opacity="0.4"/></svg>',
    XVIII: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="120" cy="116" r="38"/><path d="M132 82 A34 34 0 1 0 132 150 A26 26 0 1 1 132 82 Z" fill="currentColor" fill-opacity="0.16"/><rect x="64" y="182" width="28" height="62"/><rect x="148" y="182" width="28" height="62"/><path d="M64 182 L78 164 L92 182 M148 182 L162 164 L176 182"/><path d="M120 168 V244 M60 244 H180"/><path d="M84 260 Q120 244 156 260" opacity="0.65"/></svg>',
    XXI: '<svg viewBox="0 0 240 340" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><ellipse cx="120" cy="170" rx="58" ry="86"/><ellipse cx="120" cy="170" rx="44" ry="70" stroke-dasharray="3 4" opacity="0.7"/><path d="M120 112 L134 156 L160 170 L134 184 L120 228 L106 184 L80 170 L106 156 Z"/><circle cx="120" cy="170" r="14"/><circle cx="70" cy="96" r="7"/><circle cx="170" cy="96" r="7"/><circle cx="70" cy="244" r="7"/><circle cx="170" cy="244" r="7"/><line x1="120" y1="68" x2="120" y2="272" opacity="0.3"/></svg>'
  };

  function getSavedScheme() {
    try {
      var v = String(global.localStorage.getItem(STORAGE_SCHEME_KEY) || 'c1').toLowerCase();
      return VALID_SCHEMES[v] ? v : 'c1';
    } catch (_) {
      return 'c1';
    }
  }

  function saveScheme(scheme) {
    try { global.localStorage.setItem(STORAGE_SCHEME_KEY, scheme); } catch (_) {}
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildHexagramSvg(bits, strokeColor) {
    var col = strokeColor || 'currentColor';
    var arr = Array.isArray(bits) && bits.length === 6 ? bits : [1, 1, 1, 1, 1, 1];
    var parts = ['<svg viewBox="0 0 180 240" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'];
    parts.push('<circle cx="90" cy="120" r="74" stroke="' + col + '" stroke-opacity="0.22" stroke-width="0.9" stroke-dasharray="3 4"/>');
    parts.push('<circle cx="90" cy="120" r="56" stroke="' + col + '" stroke-opacity="0.30" stroke-width="0.8"/>');
    // bits[0]=初爻(最下), bits[5]=上爻(最上)
    for (var i = 0; i < 6; i++) {
      var y = 176 - i * 22;
      if (arr[i]) {
        parts.push('<rect x="34" y="' + (y - 4) + '" width="112" height="8" rx="4" fill="' + col + '" fill-opacity="0.94"/>');
      } else {
        parts.push('<rect x="34" y="' + (y - 4) + '" width="48" height="8" rx="4" fill="' + col + '" fill-opacity="0.90"/>');
        parts.push('<rect x="98" y="' + (y - 4) + '" width="48" height="8" rx="4" fill="' + col + '" fill-opacity="0.90"/>');
      }
    }
    parts.push('<circle cx="90" cy="24" r="3" fill="' + col + '" fill-opacity="0.72"/>');
    parts.push('<circle cx="90" cy="216" r="3" fill="' + col + '" fill-opacity="0.72"/>');
    parts.push('</svg>');
    return parts.join('');
  }

  function getCompleteTarotDeck22() {
    var t22 = global.SNC_TAROT_22_DATA || {};
    var map = Object.create(null);
    BASE_12_ARCANA.forEach(function (s) { map[s.id] = s; });
    (t22.NEW_ARCANA_SPECS || []).forEach(function (s) {
      map[s.id] = {
        id: s.id,
        numeral: s.numeral || s.id,
        title: s.title || s.name || s.id,
        frenchTarot: s.frenchTarot || s.fr || '',
        frenchSub: s.frenchSub || s.latin || '',
        esotericIcon: s.esotericIcon || 'planet-sun'
      };
    });
    var deck = ARCANA_ORDER_22.map(function (id) {
      var sp = map[id];
      if (!sp) return null;
      var oracle = (t22.ARCANA_22_ORACLES && t22.ARCANA_22_ORACLES[id]) || {};
      var svg = (t22.NEW_ARCANA_SVGS && t22.NEW_ARCANA_SVGS[id]) || BASE_12_EMBLEM_SVGS[id] || BASE_12_EMBLEM_SVGS.XVII;
      return {
        id: sp.id,
        numeral: sp.numeral,
        name: sp.title,
        title: sp.title,
        en: sp.frenchTarot || sp.frenchSub || '',
        frenchTarot: sp.frenchTarot || '',
        frenchSub: sp.frenchSub || '',
        glyph: sp.esotericIcon || '✦',
        svg: svg,
        uprightKeywords: oracle.uprightKeywords || '星辰 · 启示',
        uprightVerse: oracle.uprightVerse || '',
        uprightOracle: oracle.uprightOracle || '',
        reversedKeywords: oracle.reversedKeywords || '内省 · 归寂',
        reversedVerse: oracle.reversedVerse || '',
        reversedOracle: oracle.reversedOracle || ''
      };
    }).filter(Boolean);
    /* v3.14 · P3 多语言：非中文界面用英文牌名与签文（forLang，缺字段回退中文） */
    try {
      var zhUi = !global.SNC_HOME_I18N || global.SNC_HOME_I18N.isZh();
      var lang = (global.SNC_HOME_I18N && global.SNC_HOME_I18N.getLang && global.SNC_HOME_I18N.getLang()) || 'zh-CN';
      if (lang !== 'zh-CN' && typeof t22.forLang === 'function') {
        var loc = t22.forLang(lang);
        var names = typeof t22.namesForLang === 'function' ? t22.namesForLang(lang) : {};
        deck.forEach(function (c) {
          var d = loc[c.id] || {};
          var nm = names[c.id] || d.name;
          if (nm) { c.name = nm; c.title = nm; }
          ['uprightKeywords', 'uprightVerse', 'uprightOracle', 'reversedKeywords', 'reversedVerse', 'reversedOracle'].forEach(function (f) {
            if (d[f]) c[f] = d[f];
          });
        });
      }
    } catch (_) {}
    return deck;
  }

  function getYjDeck64() {
    var yj = global.SNC_YIJING_64_DATA || {};
    try {
      var zhUi = !global.SNC_HOME_I18N || global.SNC_HOME_I18N.isZh();
      var lang = (global.SNC_HOME_I18N && global.SNC_HOME_I18N.getLang && global.SNC_HOME_I18N.getLang()) || 'zh-CN';
      if (lang !== 'zh-CN' && typeof yj.forLang === 'function') return yj.forLang(lang);
    } catch (_) {}
    return Array.isArray(yj.BY_NUM) ? yj.BY_NUM : [];
  }

  function injectStyles() {
    if (document.getElementById('tg-card-modal-styles')) return;
    var css = [
      '#tg-card-modal{position:fixed;inset:0;z-index:8800;display:flex;align-items:center;justify-content:center;opacity:0;visibility:hidden;pointer-events:none;transition:opacity .28s ease,visibility .28s ease;--tg-cm-accent:#c87638;--tg-cm-accent-soft:rgba(200,118,56,.16);--foil-a:#7a5828;--foil-b:#c89b52;--foil-c:#f0d494;--foil-d:#fff4d6;}',
      '#tg-card-modal.open{opacity:1;visibility:visible;pointer-events:auto;}',
      '#tg-card-modal .tg-cm-backdrop{position:absolute;inset:0;backdrop-filter:blur(18px) saturate(1.18);-webkit-backdrop-filter:blur(18px) saturate(1.18);transition:background .28s ease;}',
      '#tg-card-modal[data-realm="surface"] .tg-cm-backdrop{background:rgba(235,239,248,.66);}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-backdrop{background:rgba(5,7,15,.76);}',
      '#tg-card-modal .tg-cm-stage{position:relative;z-index:2;perspective:1200px;display:flex;align-items:center;justify-content:center;padding:12px;}',
      '#tg-card-modal .tg-cm-card{position:relative;width:380px;height:610px;border-radius:18px;transform-style:preserve-3d;transform:rotateX(0deg) rotateY(0deg) scale(.94);transition:transform .42s cubic-bezier(.22,1,.36,1),box-shadow .3s ease,background .28s ease,color .28s ease;overflow:hidden;user-select:none;}',
      '#tg-card-modal.open .tg-cm-card{transform:rotateX(var(--rx,0deg)) rotateY(var(--ry,0deg)) scale(var(--fit,1));}',
      '#tg-card-modal[data-realm="surface"] .tg-cm-card{background:linear-gradient(168deg,#fcfbfe 0%,#f4f1f8 58%,#ece8f4 100%);color:#141923;box-shadow:0 30px 72px rgba(24,30,48,.24),0 2px 0 rgba(255,255,255,.9) inset,0 0 0 1px rgba(20,25,35,.10);}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-card{background:linear-gradient(168deg,#131827 0%,#0c101b 58%,#080b13 100%);color:#eef2fa;box-shadow:0 34px 86px rgba(0,0,0,.68),0 1px 0 rgba(255,255,255,.10) inset,0 0 0 1px rgba(220,230,250,.14);}',
      '#tg-card-modal .tg-cm-sheen{position:absolute;inset:0;pointer-events:none;z-index:1;opacity:0;transition:opacity .25s ease;mix-blend-mode:soft-light;}',
      '#tg-card-modal .tg-cm-card:hover .tg-cm-sheen{opacity:.95;}',
      '#tg-card-modal .tg-cm-foil-layer{position:absolute;inset:0;z-index:2;pointer-events:none;}',
      '#tg-card-modal .tg-cm-foil-layer svg{width:100%;height:100%;display:block;}',
      /* 严格对齐 luxury-card-frames.js 380×610 安全区 */
      '#tg-card-modal .tg-cm-top-bar{position:absolute;top:21px;left:34px;right:34px;height:30px;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:6px;}',
      '#tg-card-modal .tg-cm-realm-tag{font-size:10px;letter-spacing:.11em;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:112px;color:#7a4412;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-realm-tag{color:var(--foil-c,#f0d494);}',
      '#tg-card-modal .tg-cm-scheme-switch{display:inline-flex;align-items:center;padding:2px;border-radius:999px;gap:1px;border:1px solid rgba(20,25,35,.14);background:rgba(20,25,35,.05);}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-scheme-switch{border-color:rgba(220,230,250,.18);background:rgba(255,255,255,.06);}',
      '#tg-card-modal .tg-cm-scheme-btn{appearance:none;border:0;background:transparent;cursor:pointer;font-size:10px;line-height:1;padding:4px 7px;border-radius:999px;letter-spacing:.04em;color:#3f485e;transition:all .18s ease;white-space:nowrap;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-scheme-btn{color:#b6c2d8;}',
      '#tg-card-modal .tg-cm-scheme-btn.on{background:#141923;color:#f8f6fc;font-weight:600;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-scheme-btn.on{background:var(--foil-c,#f0d494);color:#111520;}',
      '#tg-card-modal .tg-cm-close{appearance:none;width:32px;height:32px;min-width:32px;max-width:32px;flex:0 0 32px;padding:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;border:1px solid rgba(20,25,35,.18);background:rgba(255,255,255,.78);color:#141923;transition:transform .2s ease,background .2s ease,color .2s ease;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-close{border-color:rgba(220,230,250,.24);background:rgba(255,255,255,.08);color:#eef2fa;}',
      '#tg-card-modal .tg-cm-close:hover{transform:rotate(90deg);background:#141923;color:#f8f6fc;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-close:hover{background:#eef2fa;color:#0e121d;}',
      '#tg-card-modal .tg-cm-close svg{width:12px;height:12px;display:block;}',
      '#tg-card-modal .tg-cm-numeral{position:absolute;top:54px;left:132px;right:132px;height:22px;z-index:4;display:flex;align-items:center;justify-content:center;gap:6px;font-family:"Cinzel",Georgia,serif;font-size:12px;letter-spacing:.2em;font-weight:600;color:#2b3346;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-numeral{color:var(--foil-c,#f0d494);}',
      '#tg-card-modal .tg-cm-rev-pill{font-size:9px;letter-spacing:.08em;padding:1px 5px;border-radius:999px;background:rgba(184,75,75,.15);color:#9f2d2d;border:1px solid rgba(184,75,75,.32);display:none;}',
      '#tg-card-modal .tg-cm-rev-pill.show{display:inline-block;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-rev-pill{background:rgba(242,130,120,.18);color:#ffbab3;border-color:rgba(242,130,120,.38);}',
      /* 杏仁星龛：centered (190,199), rx=82, ry=99 => width 164, height 198, top 100 */
      '#tg-card-modal .tg-cm-mandorla{position:absolute;top:100px;left:108px;width:164px;height:198px;z-index:4;border-radius:50%/50%;overflow:hidden;background:radial-gradient(circle at 50% 34%,#262148 0%,#120f24 62%,#07060f 100%);box-shadow:0 0 0 1px rgba(240,212,148,.44),0 14px 32px rgba(10,12,26,.34),inset 0 0 22px rgba(255,255,255,.06);transform-style:preserve-3d;cursor:pointer;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-mandorla{background:radial-gradient(circle at 50% 32%,#1f2b48 0%,#0b0f1e 64%,#04060d 100%);box-shadow:0 0 0 1px rgba(240,212,148,.52),0 18px 36px rgba(0,0,0,.55),inset 0 0 26px rgba(190,215,255,.08);}',
      '#tg-card-modal .tg-cm-starfield{position:absolute;inset:-14px;pointer-events:none;background-image:radial-gradient(1.2px 1.2px at 18% 24%,rgba(255,255,255,.92),transparent),radial-gradient(1px 1px at 72% 18%,rgba(240,212,148,.88),transparent),radial-gradient(1.4px 1.4px at 42% 68%,rgba(255,255,255,.82),transparent),radial-gradient(1px 1px at 82% 76%,rgba(190,220,255,.82),transparent),radial-gradient(1px 1px at 26% 80%,rgba(255,255,255,.7),transparent),radial-gradient(1.2px 1.2px at 62% 44%,rgba(240,212,148,.65),transparent);transform:translate3d(var(--sx,0px),var(--sy,0px),0);transition:transform .2s ease-out;}',
      '#tg-card-modal .tg-cm-emblem{position:absolute;inset:8px;display:flex;align-items:center;justify-content:center;color:#f5ebd6;transform:translate3d(var(--ex,0px),var(--ey,0px),0) rotate(var(--erot,0deg));transition:transform .38s cubic-bezier(.22,1,.36,1);filter:drop-shadow(0 0 8px rgba(240,212,148,.32));}',
      '#tg-card-modal .tg-cm-emblem svg{width:100%;height:100%;display:block;}',
      /* 正文安全区：y = 320..536, x = 40..340 */
      '#tg-card-modal .tg-cm-body{position:absolute;top:318px;left:40px;right:40px;bottom:74px;z-index:4;display:flex;flex-direction:column;align-items:center;text-align:center;overflow-y:auto;scrollbar-width:none;}',
      '#tg-card-modal .tg-cm-body::-webkit-scrollbar{display:none;}',
      '#tg-card-modal .tg-cm-title{font-family:"Zhuque Fangsong","Songti SC","STSong",serif;font-size:24px;line-height:1.2;letter-spacing:.12em;font-weight:600;color:#141923;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-title{color:#eef2fa;}',
      '#tg-card-modal .tg-cm-sub{margin-top:4px;font-size:11.5px;letter-spacing:.08em;color:#2c364d;font-style:normal;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-sub{color:#cdd9ee;}',
      '#tg-card-modal .tg-cm-tags{margin-top:8px;display:flex;align-items:center;justify-content:center;gap:6px;flex-wrap:wrap;}',
      '#tg-card-modal .tg-cm-kw{font-size:10px;letter-spacing:.1em;padding:2px 9px;border-radius:999px;background:rgba(20,25,35,.08);color:#141b28;border:1px solid rgba(20,25,35,.20);font-weight:600;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-kw{background:rgba(255,255,255,.09);color:#e6eefb;border-color:rgba(220,230,250,.22);}',
      '#tg-card-modal .tg-cm-pill-btn{appearance:none;cursor:pointer;font-size:10px;letter-spacing:.08em;padding:2px 8px;border-radius:999px;background:rgba(200,118,56,.14);color:#111722;border:1px solid rgba(122,68,18,.58);font-weight:600;transition:all .18s ease;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-pill-btn{color:#f3f6fc;}',
      '#tg-card-modal .tg-cm-verse{margin-top:9px;font-size:12px;line-height:1.62;color:#1a2234;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-verse{color:#d5dff0;}',
      '#tg-card-modal .tg-cm-oracle{margin-top:8px;width:100%;padding:8px 11px;border-radius:10px;font-size:11.5px;line-height:1.58;color:#121826;background:rgba(20,25,35,.055);border:1px dashed rgba(20,25,35,.24);}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-oracle{color:#e2eaf7;background:rgba(255,255,255,.05);border-color:rgba(220,230,250,.22);}',
      '#tg-card-modal .tg-cm-yao{display:none;width:100%;margin-top:8px;padding:7px 10px;border-radius:8px;text-align:left;font-size:10.5px;line-height:1.52;color:#2b3346;background:rgba(20,25,35,.04);border:1px solid rgba(20,25,35,.10);}',
      '#tg-card-modal .tg-cm-yao.open{display:block;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-yao{color:#c9d4e8;background:rgba(255,255,255,.04);border-color:rgba(220,230,250,.14);}',
      /* 底部导航安全区：y = 554..584, x = 42..338（严格无「借此签灵感染画布」按钮！） */
      '#tg-card-modal .tg-cm-nav{position:absolute;bottom:26px;left:42px;right:42px;height:30px;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:8px;}',
      '#tg-card-modal .tg-cm-nav-btn{appearance:none;cursor:pointer;height:28px;padding:0 11px;border-radius:999px;font-size:11px;letter-spacing:.08em;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;border:1px solid rgba(20,25,35,.16);background:rgba(20,25,35,.05);color:#141923;transition:all .18s ease;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-nav-btn{border-color:rgba(220,230,250,.20);background:rgba(255,255,255,.06);color:#eef2fa;}',
      '#tg-card-modal .tg-cm-nav-btn:hover{border-color:var(--tg-cm-accent);background:var(--tg-cm-accent-soft);}',
      '#tg-card-modal .tg-cm-nav-btn.primary{flex:1;font-weight:600;background:#141923;color:#f8f6fc;border-color:#141923;}',
      '#tg-card-modal[data-realm="inner"] .tg-cm-nav-btn.primary{background:var(--foil-c,#f0d494);color:#10141f;border-color:var(--foil-c,#f0d494);}'
    ].join('\n');
    var style = document.createElement('style');
    style.id = 'tg-card-modal-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  var state = {
    open: false,
    deckType: 'bigua12', // 'bigua12' | 'tarot22' | 'yijing64'
    cards: [],
    index: 0,
    realm: 'surface',
    reversed: false,
    yaoOpen: false,
    scheme: getSavedScheme(),
    paletteId: 'obsidian',
    ritualLauncher: null,
    question: '',
    prevOverflow: ''
  };

  var dom = null;

  function ensureDom() {
    if (dom) return dom;
    injectStyles();
    var root = document.createElement('div');
    root.id = 'tg-card-modal';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', '雕花签牌详情');
    root.setAttribute('data-realm', 'surface');
    root.innerHTML =
      '<div class="tg-cm-backdrop" data-act="close"></div>' +
      '<div class="tg-cm-stage">' +
        '<div class="tg-cm-card" id="tg-cm-card">' +
          '<div class="tg-cm-sheen" id="tg-cm-sheen" aria-hidden="true"></div>' +
          '<div class="tg-cm-foil-layer" id="tg-cm-foil-layer" aria-hidden="true"></div>' +
          '<div class="tg-cm-top-bar">' +
            '<span class="tg-cm-realm-tag" id="tg-cm-realm-tag">昼仪 · 辟卦</span>' +
            '<div class="tg-cm-scheme-switch" role="group" aria-label="雕花方案">' +
              '<button type="button" class="tg-cm-scheme-btn" data-scheme="c1">' + SCHEME_LABELS.c1 + '</button>' +
              '<button type="button" class="tg-cm-scheme-btn" data-scheme="c2">' + SCHEME_LABELS.c2 + '</button>' +
              '<button type="button" class="tg-cm-scheme-btn" data-scheme="c3">' + SCHEME_LABELS.c3 + '</button>' +
            '</div>' +
            '<button type="button" class="tg-cm-close" data-act="close" title="关闭 (Esc)" aria-label="关闭">' +
              '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.2 2.2l7.6 7.6M9.8 2.2L2.2 9.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="tg-cm-numeral"><span id="tg-cm-numeral-text">I</span><span class="tg-cm-rev-pill" id="tg-cm-rev-pill">逆位</span></div>' +
          '<div class="tg-cm-mandorla" id="tg-cm-mandorla" title="点击翻转正逆位 / 切换爻辞">' +
            '<div class="tg-cm-starfield" id="tg-cm-starfield" aria-hidden="true"></div>' +
            '<div class="tg-cm-emblem" id="tg-cm-emblem"></div>' +
          '</div>' +
          '<div class="tg-cm-body">' +
            '<div class="tg-cm-title" id="tg-cm-title">—</div>' +
            '<div class="tg-cm-sub" id="tg-cm-sub">—</div>' +
            '<div class="tg-cm-tags">' +
              '<span class="tg-cm-kw" id="tg-cm-kw">—</span>' +
              '<button type="button" class="tg-cm-pill-btn" id="tg-cm-ori-btn" style="display:none">正位</button>' +
              '<button type="button" class="tg-cm-pill-btn" id="tg-cm-yao-btn" style="display:none">六爻</button>' +
            '</div>' +
            '<div class="tg-cm-verse" id="tg-cm-verse"></div>' +
            '<div class="tg-cm-oracle" id="tg-cm-oracle"></div>' +
            '<div class="tg-cm-yao" id="tg-cm-yao"></div>' +
          '</div>' +
          '<div class="tg-cm-nav">' +
            '<button type="button" class="tg-cm-nav-btn" data-act="prev">‹ 上一张</button>' +
            '<button type="button" class="tg-cm-nav-btn primary" data-act="ritual">✦ 启阵抽牌</button>' +
            '<button type="button" class="tg-cm-nav-btn" data-act="next">下一张 ›</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    document.body.appendChild(root);

    dom = {
      root: root,
      card: root.querySelector('#tg-cm-card'),
      sheen: root.querySelector('#tg-cm-sheen'),
      foilLayer: root.querySelector('#tg-cm-foil-layer'),
      realmTag: root.querySelector('#tg-cm-realm-tag'),
      numeralText: root.querySelector('#tg-cm-numeral-text'),
      revPill: root.querySelector('#tg-cm-rev-pill'),
      mandorla: root.querySelector('#tg-cm-mandorla'),
      starfield: root.querySelector('#tg-cm-starfield'),
      emblem: root.querySelector('#tg-cm-emblem'),
      title: root.querySelector('#tg-cm-title'),
      sub: root.querySelector('#tg-cm-sub'),
      kw: root.querySelector('#tg-cm-kw'),
      oriBtn: root.querySelector('#tg-cm-ori-btn'),
      yaoBtn: root.querySelector('#tg-cm-yao-btn'),
      verse: root.querySelector('#tg-cm-verse'),
      oracle: root.querySelector('#tg-cm-oracle'),
      yaoBox: root.querySelector('#tg-cm-yao'),
      schemeBtns: Array.prototype.slice.call(root.querySelectorAll('.tg-cm-scheme-btn'))
    };

    root.addEventListener('click', function (ev) {
      var actEl = ev.target && ev.target.closest ? ev.target.closest('[data-act]') : null;
      if (actEl) {
        var act = actEl.getAttribute('data-act');
        if (act === 'close') close();
        else if (act === 'prev') step(-1);
        else if (act === 'next') step(1);
        else if (act === 'ritual') {
          close();
          if (typeof state.ritualLauncher === 'function') state.ritualLauncher();
          else if (global.SNC_DRAW_RITUAL) {
            global.SNC_DRAW_RITUAL.open({ realm: state.realm, frameScheme: state.scheme, spread: 1, allowReversed: true });
          }
        }
        return;
      }
      var sBtn = ev.target && ev.target.closest ? ev.target.closest('[data-scheme]') : null;
      if (sBtn) {
        setScheme(sBtn.getAttribute('data-scheme'));
      }
    });

    dom.oriBtn.addEventListener('click', function () {
      state.reversed = !state.reversed;
      renderCard();
    });
    dom.yaoBtn.addEventListener('click', function () {
      state.yaoOpen = !state.yaoOpen;
      dom.yaoBox.classList.toggle('open', state.yaoOpen);
    });
    dom.mandorla.addEventListener('click', function () {
      if (state.deckType === 'tarot22') {
        state.reversed = !state.reversed;
        renderCard();
      } else if (dom.yaoBtn.style.display !== 'none') {
        state.yaoOpen = !state.yaoOpen;
        dom.yaoBox.classList.toggle('open', state.yaoOpen);
      }
    });

    // Scheme B: 3D 鼠标视差星龛 + 实时烫金反光角度跟随
    dom.card.addEventListener('pointermove', function (ev) {
      var r = dom.card.getBoundingClientRect();
      var nx = ((ev.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      var ny = ((ev.clientY - r.top) / Math.max(1, r.height)) * 2 - 1;
      dom.card.style.setProperty('--rx', (-ny * 6.5).toFixed(2) + 'deg');
      dom.card.style.setProperty('--ry', (nx * 6.5).toFixed(2) + 'deg');
      dom.starfield.style.setProperty('--sx', (-nx * 10).toFixed(1) + 'px');
      dom.starfield.style.setProperty('--sy', (-ny * 8).toFixed(1) + 'px');
      dom.emblem.style.setProperty('--ex', (nx * 5.5).toFixed(1) + 'px');
      dom.emblem.style.setProperty('--ey', (ny * 4.5).toFixed(1) + 'px');
      var px = Math.round(((nx + 1) * 0.5) * 100);
      var py = Math.round(((ny + 1) * 0.5) * 100);
      dom.sheen.style.background = 'radial-gradient(circle at ' + px + '% ' + py + '%,rgba(255,248,224,.46) 0%,rgba(255,255,255,.12) 26%,transparent 62%)';
      var svgEl = dom.foilLayer.querySelector('svg');
      if (svgEl && global.SNC_CARD_FRAMES && typeof global.SNC_CARD_FRAMES.updateFoilAngle === 'function') {
        global.SNC_CARD_FRAMES.updateFoilAngle(svgEl, nx, ny);
      }
    });
    dom.card.addEventListener('pointerleave', function () {
      dom.card.style.setProperty('--rx', '0deg');
      dom.card.style.setProperty('--ry', '0deg');
      dom.starfield.style.setProperty('--sx', '0px');
      dom.starfield.style.setProperty('--sy', '0px');
      dom.emblem.style.setProperty('--ex', '0px');
      dom.emblem.style.setProperty('--ey', '0px');
    });

    return dom;
  }

  function applyFitScale() {
    if (!dom) return;
    var maxH = Math.max(460, window.innerHeight - 36);
    var maxW = Math.max(320, window.innerWidth - 28);
    var fit = Math.min(1, maxH / 610, maxW / 380);
    dom.card.style.setProperty('--fit', fit.toFixed(3));
  }

  function applyPalette(paletteId) {
    state.paletteId = paletteId || 'obsidian';
    if (!dom) return;
    var p = PALETTE_ACCENTS[state.paletteId] || PALETTE_ACCENTS.obsidian;
    dom.root.style.setProperty('--tg-cm-accent', p.a);
    dom.root.style.setProperty('--tg-cm-accent-soft', p.soft);
    dom.root.style.setProperty('--foil-a', p.foilA);
    dom.root.style.setProperty('--foil-b', p.foilB);
    dom.root.style.setProperty('--foil-c', p.foilC);
    dom.root.style.setProperty('--foil-d', p.foilD);
  }

  function renderFrame() {
    if (!dom) return;
    dom.schemeBtns.forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-scheme') === state.scheme);
    });
    if (global.SNC_CARD_FRAMES && typeof global.SNC_CARD_FRAMES.renderFrameSvg === 'function') {
      dom.foilLayer.innerHTML = global.SNC_CARD_FRAMES.renderFrameSvg(state.scheme, state.realm, 'tg-cm-' + state.scheme + '-' + state.realm);
    } else {
      dom.foilLayer.innerHTML = '';
    }
  }

  function renderCard() {
    if (!dom || !state.cards.length) return;
    var c = state.cards[state.index] || state.cards[0];
    var isInner = state.realm === 'inner';
    var zhUi = !global.SNC_HOME_I18N || global.SNC_HOME_I18N.isZh();
    dom.root.setAttribute('data-realm', isInner ? 'inner' : 'surface');
    applyPalette(state.paletteId);
    renderFrame();
    applyFitScale();

    if (state.deckType === 'tarot22') {
      dom.realmTag.textContent = (isInner ? (zhUi ? '宵仪' : 'NIGHT') : (zhUi ? '昼仪' : 'DAY')) + ' · ' + (zhUi ? '大阿卡纳' : 'Major Arcana');
      dom.numeralText.textContent = c.numeral || c.id || '';
      dom.revPill.textContent = zhUi ? '逆位' : 'Reversed';
      dom.revPill.classList.toggle('show', !!state.reversed);
      dom.emblem.innerHTML = c.svg || BASE_12_EMBLEM_SVGS.XVII;
      dom.emblem.style.setProperty('--erot', state.reversed ? '180deg' : '0deg');
      dom.title.textContent = c.title || c.name || '';
      dom.sub.textContent = [c.frenchTarot, c.frenchSub].filter(Boolean).join(' · ');
      dom.kw.textContent = state.reversed ? c.reversedKeywords : c.uprightKeywords;
      dom.oriBtn.style.display = 'inline-block';
      dom.oriBtn.textContent = state.reversed ? (zhUi ? '逆位' : 'Reversed') : (zhUi ? '正位' : 'Upright');
      dom.yaoBtn.style.display = 'none';
      dom.yaoBox.classList.remove('open');
      dom.verse.textContent = state.reversed ? c.reversedVerse : c.uprightVerse;
      dom.oracle.textContent = (state.reversed ? (zhUi ? '逆位启示：' : 'Reversed guidance: ') : (zhUi ? '星谕：' : 'Oracle: ')) + (state.reversed ? c.reversedOracle : c.uprightOracle);
    } else if (state.deckType === 'yijing64') {
      dom.realmTag.textContent = zhUi ? ('宵仪 · 第' + (c.num || (state.index + 1)) + '卦') : ('NIGHT · Hexagram ' + (c.num || (state.index + 1)));
      dom.numeralText.textContent = zhUi ? (c.palace || '周易六十四卦') : (c.palaceEn || c.palace || 'I Ching');
      dom.revPill.classList.remove('show');
      dom.emblem.innerHTML = buildHexagramSvg(c.bits, '#f5ebd6');
      dom.emblem.style.setProperty('--erot', '0deg');
      dom.title.textContent = c.fullName || c.name || '';
      dom.sub.textContent = zhUi
        ? [c.cnStation && ('星次 ' + c.cnStation), c.cnXiu && ('值宿 ' + c.cnXiu), c.upperTrigram && (c.upperTrigram + '上' + c.lowerTrigram + '下')].filter(Boolean).join(' · ')
        : [(c.cnStationEn || c.cnStation), (c.upperTrigramEn || c.upperTrigram) + ' above · ' + (c.lowerTrigramEn || c.lowerTrigram) + ' below'].filter(Boolean).join(' · ');
      dom.kw.textContent = c.innerKeywords || (zhUi ? '观象 · 演卦' : 'Image · Reading');
      dom.oriBtn.style.display = 'none';
      var hasYao = Array.isArray(c.yaoLines) && c.yaoLines.length > 0;
      dom.yaoBtn.style.display = hasYao ? 'inline-block' : 'none';
      dom.yaoBox.innerHTML = hasYao ? c.yaoLines.map(function (l) { return '<div>' + escapeHtml(l) + '</div>'; }).join('') : '';
      dom.yaoBox.classList.toggle('open', state.yaoOpen && hasYao);
      dom.verse.textContent = c.innerVerse || c.judgmentCn || '';
      dom.oracle.textContent = (zhUi ? '卦断：' : 'Reading: ') + (c.innerOracle || c.tuanSummary || c.judgmentCn || '');
    } else {
      // bigua12
      var m = c.meta || {};
      dom.realmTag.textContent = (isInner ? '宵仪' : '昼仪') + ' · 十二辟卦';
      dom.numeralText.textContent = m.roman || String(state.index + 1);
      dom.revPill.classList.remove('show');
      dom.emblem.innerHTML = buildHexagramSvg(m.bits, '#f5ebd6');
      dom.emblem.style.setProperty('--erot', '0deg');
      dom.title.textContent = (c.title || '') + (c.symbolCode ? ' ' + c.symbolCode : '');
      dom.sub.textContent = [c.subtitle, c.seasonOrTime].filter(Boolean).join(' · ');
      dom.kw.textContent = m.phaseLabel || c.element || '辟卦气韵';
      dom.oriBtn.style.display = 'none';
      dom.yaoBtn.style.display = 'none';
      dom.yaoBox.classList.remove('open');
      dom.verse.textContent = c.poem || '';
      dom.oracle.textContent = [c.omen, c.lightingTag, c.compositionTag].filter(Boolean).join(' · ');
    }

    if (global.SNC_ORACLE_CLOSURE && typeof global.SNC_ORACLE_CLOSURE.attach === 'function') {
      global.SNC_ORACLE_CLOSURE.attach({
        world: 'tiangong',
        realm: state.realm,
        deck: state.deckType,
        cardId: (c && (c.binKey || c.id || c.num)) ? String(c.binKey || c.id || c.num) : String(state.index),
        numeral: dom.numeralText ? dom.numeralText.textContent : '',
        title: dom.title ? dom.title.textContent : '',
        sub: dom.sub ? dom.sub.textContent : '',
        orientation: state.deckType === 'tarot22' ? (state.reversed ? (zhUi ? '逆位' : 'Reversed') : (zhUi ? '正位' : 'Upright')) : '',
        keywords: dom.kw ? dom.kw.textContent : '',
        verse: dom.verse ? dom.verse.textContent : '',
        omen: dom.oracle ? dom.oracle.textContent : '',
        question: state.question || '',
        bits: (c && Array.isArray(c.bits)) ? c.bits : ((c && c.meta && Array.isArray(c.meta.bits)) ? c.meta.bits : null)
      });
    }
  }

  function step(dir) {
    if (!state.cards.length) return;
    state.index = (state.index + dir + state.cards.length) % state.cards.length;
    state.yaoOpen = false;
    renderCard();
  }

  function onKeyDown(ev) {
    if (!state.open) return;
    if (ev.key === 'Escape') { ev.preventDefault(); close(); }
    else if (ev.key === 'ArrowLeft') { ev.preventDefault(); step(-1); }
    else if (ev.key === 'ArrowRight') { ev.preventDefault(); step(1); }
  }

  function open(opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    ensureDom();
    state.realm = o.realm === 'inner' ? 'inner' : 'surface';
    state.reversed = !!o.reversed;
    state.yaoOpen = false;
    state.question = o.question || '';
    if (o.paletteId) state.paletteId = o.paletteId;
    if (o.frameScheme && VALID_SCHEMES[o.frameScheme]) {
      state.scheme = o.frameScheme;
      saveScheme(state.scheme);
    }

    if (o.deckType === 'tarot22') {
      state.deckType = 'tarot22';
      state.cards = getCompleteTarotDeck22();
    } else if (o.deckType === 'yijing64') {
      state.deckType = 'yijing64';
      state.cards = getYjDeck64();
    } else if (Array.isArray(o.cards) && o.cards.length) {
      state.deckType = o.deckType || 'bigua12';
      state.cards = o.cards;
    } else {
      state.deckType = state.realm === 'inner' ? 'yijing64' : 'tarot22';
      state.cards = state.deckType === 'yijing64' ? getYjDeck64() : getCompleteTarotDeck22();
    }

    state.index = Math.max(0, Math.min(state.cards.length - 1, Number(o.index) || 0));

    if (!state.open) {
      state.prevOverflow = document.body.style.overflow || '';
      document.body.style.overflow = 'hidden';
      global.addEventListener('keydown', onKeyDown);
      global.addEventListener('resize', applyFitScale);
    }
    state.open = true;
    renderCard();
    dom.root.classList.add('open');
  }

  function openFromRitual(cardIdOrHex, opts) {
    var o = opts && typeof opts === 'object' ? opts : {};
    var isInner = o.realm === 'inner';
    if (isInner) {
      var list64 = (global.SNC_YIJING_64_DATA && Array.isArray(global.SNC_YIJING_64_DATA.BY_NUM)) ? global.SNC_YIJING_64_DATA.BY_NUM : [];
      var key = (cardIdOrHex && typeof cardIdOrHex === 'object') ? (cardIdOrHex.binKey || cardIdOrHex.id) : String(o.binKey || cardIdOrHex || '');
      var idx = list64.findIndex(function (h) { return h.binKey === key || ('hex-' + h.num) === key || String(h.num) === key || h.fullName === key; });
      open({ deckType: 'yijing64', index: idx >= 0 ? idx : 0, realm: 'inner', question: o.question, paletteId: state.paletteId });
      return;
    }
    var deck22 = getCompleteTarotDeck22();
    var targetId = (cardIdOrHex && typeof cardIdOrHex === 'object') ? cardIdOrHex.id : String(cardIdOrHex || '0');
    var tIdx = deck22.findIndex(function (c) { return String(c.id) === targetId || c.numeral === targetId; });
    open({ deckType: 'tarot22', index: tIdx >= 0 ? tIdx : 0, realm: 'surface', reversed: !!o.reversed, question: o.question, paletteId: state.paletteId });
  }

  function close() {
    if (!state.open || !dom) return;
    state.open = false;
    dom.root.classList.remove('open');
    if (global.SNC_ORACLE_CLOSURE && typeof global.SNC_ORACLE_CLOSURE.detach === 'function') {
      global.SNC_ORACLE_CLOSURE.detach();
    }
    global.removeEventListener('keydown', onKeyDown);
    global.removeEventListener('resize', applyFitScale);
    document.body.style.overflow = state.prevOverflow;
  }

  function setScheme(scheme) {
    var s = String(scheme || '').toLowerCase();
    if (!VALID_SCHEMES[s]) return;
    state.scheme = s;
    saveScheme(s);
    if (dom) renderFrame();
  }

  function setPalette(palId) {
    applyPalette(palId);
  }

  function setRitualLauncher(fn) {
    state.ritualLauncher = typeof fn === 'function' ? fn : null;
  }

  global.SNC_TIANGONG_CARD_MODAL = {
    open: open,
    openFromRitual: openFromRitual,
    close: close,
    isOpen: function () { return !!state.open; },
    setScheme: setScheme,
    setPalette: setPalette,
    setRitualLauncher: setRitualLauncher,
    getScheme: function () { return state.scheme; },
    getCompleteTarotDeck22: getCompleteTarotDeck22
  };

  // 为天工主页提供与星穹一致的 SNC_DRAW_RITUAL 宿主适配器
  if (!global.AstralCardSlots) {
    global.AstralCardSlots = {
      getSurfaceDeck22: function () {
        return getCompleteTarotDeck22();
      },
      openModal: function (cardIdOrHex, opts) {
        openFromRitual(cardIdOrHex, opts);
      },
      closeModal: close
    };
  }
})(window);
