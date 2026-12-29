/* ==========================================================================
 * tarot-celestial-cards.js — Phase 7B (#10) 唯一统一 78 牌极简星龛线绘引擎
 *   & 博物馆级双典籍原画考据系统（Entry A 牌内即时考据 + Entry B 156 帧典籍原画志）
 * 1. 全软件唯一塔罗牌面视觉引擎：单牌 / 圣三角 / 五牌十字 / 凯尔特 10 牌 /
 *    悬停放大镜 / 对开全牌阵详析 / 离线导出签卡全部复用同一套「主页典藏星龛线绘卡」
 * 2. 大阿卡纳 22 张直调主页真星图矢量 (GEMINI_VERIFIED_SVGS + NEW_ARCANA_SVGS)，
 *    小阿卡纳 56 张 (40 数字星位轨 + 16 宫廷四阶星冠) 纯离线高精度矢量生成
 * 3. 双古版历史原画馆藏 (100% 公版离线 WebP):
 *    - 1909 莱德-韦特首版 78 帧 (assets/tarot78/{id}.webp)
 *    - 1701 法国 BnF 让·多达尔马赛古版 78 帧 (assets/tarot-marseille/{id}.webp)
 *    自动精确桥接历史上著名的「VIII 正义 ↔ XI 力量」编号互换考据
 * Global: window.SNC_TAROT_CELESTIAL
 * ========================================================================== */
(function (global) {
  'use strict';

  var STYLE_ID = 'snc-tarot-celestial-style-v1';

  /* 11 套与主页 / 对开卷 / 塔罗大殿 100% 同源的星龛卡与玻璃窗口色盘 */
  var PALETTES = {
    obsidian: {
      foilSurf: ['#854114', '#b85a1c', '#df7d3e', '#f5c39c'],
      foilInner: ['#8f4d20', '#d6783a', '#f4bd92', '#fff0e2'],
      bgSurf: 'linear-gradient(166deg, #fafbfe 0%, #eff2f7 58%, #e1e6ef 100%)',
      bgInner: 'linear-gradient(166deg, #141925 0%, #0b0e16 58%, #07090f 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #232b3e 0%, #0e131f 70%, #06080f 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #1f2738 0%, #0d111a 70%, #06080d 100%)',
      inkSurf: '#171d29', subSurf: '#4e5b70', accSurf: '#934112', embSurf: '#fff4e8',
      inkInner: '#f1f5fc', subInner: '#b4c2d8', accInner: '#f4c69a', embInner: '#fff6e8',
      shellLight: '246,248,252', footLight: '236,240,247', accRgbLight: '147,65,18',
      shellDark: '16,20,31', accRgbDark: '223,125,62',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(238,242,248,.48) 0%,rgba(218,224,234,.72) 74%,rgba(200,208,220,.84) 100%)',
      primaryBgLight: '#18202f', primaryFgLight: '#f8fafd'
    },
    bronze: {
      foilSurf: ['#195b54', '#7a5a24', '#bd954c', '#ebd39e'],
      foilInner: ['#2c7d73', '#b88f46', '#e6c883', '#fff5d8'],
      bgSurf: 'linear-gradient(166deg, #fbf9f3 0%, #f1ede2 58%, #e4decb 100%)',
      bgInner: 'linear-gradient(166deg, #0e1e1e 0%, #081212 58%, #040a0a 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #143230 0%, #0a1b1a 70%, #040d0d 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #163634 0%, #0a1c1b 70%, #040c0c 100%)',
      inkSurf: '#1d2220', subSurf: '#4c5750', accSurf: '#1d6159', embSurf: '#fbf1dc',
      inkInner: '#f4f1e6', subInner: '#b8c4bc', accInner: '#e6c883', embInner: '#fff6df',
      shellLight: '249,247,241', footLight: '239,235,224', accRgbLight: '29,97,89',
      shellDark: '12,24,24', accRgbDark: '214,178,108',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(244,241,234,.48) 0%,rgba(224,220,209,.72) 74%,rgba(206,202,190,.84) 100%)',
      primaryBgLight: '#18332f', primaryFgLight: '#f8f4e8'
    },
    cobalt: {
      foilSurf: ['#1b4299', '#2b5cc9', '#6692ea', '#bdd5ff'],
      foilInner: ['#2b54b8', '#5685ec', '#a6c4ff', '#eef4ff'],
      bgSurf: 'linear-gradient(166deg, #f6f9fe 0%, #eaf0fb 58%, #d7e3f7 100%)',
      bgInner: 'linear-gradient(166deg, #0c1630 0%, #060b19 58%, #03060f 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #172b5e 0%, #0a1533 70%, #04091a 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #172b5e 0%, #0a1533 70%, #04091a 100%)',
      inkSurf: '#141f38', subSurf: '#43557a', accSurf: '#1d46a8', embSurf: '#eef5ff',
      inkInner: '#eef4ff', subInner: '#adc0e4', accInner: '#9dc0ff', embInner: '#f3f8ff',
      shellLight: '242,246,254', footLight: '230,238,252', accRgbLight: '29,70,168',
      shellDark: '10,18,40', accRgbDark: '124,168,248',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(232,239,252,.48) 0%,rgba(208,220,242,.72) 74%,rgba(190,204,232,.84) 100%)',
      primaryBgLight: '#142654', primaryFgLight: '#f0f5ff'
    },
    basalt: {
      foilSurf: ['#8e2416', '#b83524', '#de6a58', '#f5b3a8'],
      foilInner: ['#8c2b1f', '#cf503e', '#f29e90', '#ffe6e2'],
      bgSurf: 'linear-gradient(166deg, #fbf9f8 0%, #f1edec 58%, #e4dddb 100%)',
      bgInner: 'linear-gradient(166deg, #18141a 0%, #0c0a0e 58%, #060508 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #311a1d 0%, #170c0e 70%, #0a0506 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #311a1d 0%, #170c0e 70%, #0a0506 100%)',
      inkSurf: '#241a1a', subSurf: '#5e4b4a', accSurf: '#932617', embSurf: '#fff0ed',
      inkInner: '#f7f1f0', subInner: '#c8b4b2', accInner: '#f09c8e', embInner: '#fff2ef',
      shellLight: '249,246,246', footLight: '240,234,233', accRgbLight: '147,38,23',
      shellDark: '20,16,22', accRgbDark: '232,126,110',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(244,238,237,.48) 0%,rgba(226,216,214,.72) 74%,rgba(210,198,196,.84) 100%)',
      primaryBgLight: '#301715', primaryFgLight: '#fdf3f1'
    },
    inkslate: {
      foilSurf: ['#1f5042', '#2f6d5a', '#63a38f', '#b5dfd1'],
      foilInner: ['#265c4c', '#4b8f7a', '#95cfc0', '#e2f7f0'],
      bgSurf: 'linear-gradient(166deg, #f6f9f8 0%, #ebf1ef 58%, #dae5e1 100%)',
      bgInner: 'linear-gradient(166deg, #0d1816 0%, #070d0c 58%, #030706 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #14322b 0%, #091a16 70%, #040c0a 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #14322b 0%, #091a16 70%, #040c0a 100%)',
      inkSurf: '#162420', subSurf: '#455c55', accSurf: '#1e5243', embSurf: '#eefaf6',
      inkInner: '#edf7f4', subInner: '#aec9c0', accInner: '#9ad3c1', embInner: '#f0fbf8',
      shellLight: '242,248,246', footLight: '230,240,237', accRgbLight: '30,82,67',
      shellDark: '11,22,20', accRgbDark: '126,196,174',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(232,242,239,.48) 0%,rgba(208,224,219,.72) 74%,rgba(190,210,204,.84) 100%)',
      primaryBgLight: '#163028', primaryFgLight: '#effaf6'
    },
    original: {
      foilSurf: ['#5e2791', '#8940bd', '#c783ee', '#efd6ff'],
      foilInner: ['#7038a8', '#b868e8', '#e2b2ff', '#faf0ff'],
      bgSurf: 'linear-gradient(166deg, #faf8fe 0%, #f1ecf9 58%, #e3d8f3 100%)',
      bgInner: 'linear-gradient(166deg, #1a1130 0%, #0d081a 58%, #06040e 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #2b1a4d 0%, #140b29 70%, #080414 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #2b1a4d 0%, #140b29 70%, #080414 100%)',
      inkSurf: '#1f1630', subSurf: '#544670', accSurf: '#652699', embSurf: '#f7f0ff',
      inkInner: '#f6f0ff', subInner: '#c4b4de', accInner: '#dfb0ff', embInner: '#faf5ff',
      shellLight: '248,245,253', footLight: '238,232,248', accRgbLight: '101,38,153',
      shellDark: '22,14,40', accRgbDark: '204,142,245',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(241,235,250,.48) 0%,rgba(222,212,240,.72) 74%,rgba(206,194,228,.84) 100%)',
      primaryBgLight: '#281542', primaryFgLight: '#f8f2ff'
    },
    celadon: {
      foilSurf: ['#6e5628', '#8f7238', '#bfa367', '#ecdfb9'],
      foilInner: ['#2e6678', '#a68b52', '#dec58c', '#faf1d8'],
      bgSurf: 'linear-gradient(166deg, #f8f7f1 0%, #edf1f0 58%, #dde6e5 100%)',
      bgInner: 'linear-gradient(166deg, #0f222b 0%, #081319 58%, #040a0e 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #16333f 0%, #0b1b22 70%, #050c10 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #16333f 0%, #0b1b22 70%, #050c10 100%)',
      inkSurf: '#182428', subSurf: '#485b61', accSurf: '#205161', embSurf: '#fbf5e6',
      inkInner: '#f1f5f6', subInner: '#b0c4cb', accInner: '#dec68f', embInner: '#fcf7eb',
      shellLight: '243,247,246', footLight: '231,239,238', accRgbLight: '32,81,97',
      shellDark: '12,28,36', accRgbDark: '208,184,132',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(233,241,240,.48) 0%,rgba(210,224,222,.72) 74%,rgba(192,210,208,.84) 100%)',
      primaryBgLight: '#17323c', primaryFgLight: '#f2f7f8'
    },
    parchment: {
      foilSurf: ['#6b4c1f', '#936a2e', '#c69b5c', '#f0d8ab'],
      foilInner: ['#7c5826', '#bd8e48', '#e9ca8f', '#fff4dc'],
      bgSurf: 'linear-gradient(166deg, #fcf8f0 0%, #f3ead9 58%, #e6d8be 100%)',
      bgInner: 'linear-gradient(166deg, #1d150f 0%, #0f0b07 58%, #070503 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #2e2214 0%, #161009 70%, #0a0704 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #2e2214 0%, #161009 70%, #0a0704 100%)',
      inkSurf: '#241b11', subSurf: '#5c4b37', accSurf: '#744f1c', embSurf: '#fff6e4',
      inkInner: '#f8f2e6', subInner: '#cbbba2', accInner: '#e7c688', embInner: '#fff7e8',
      shellLight: '251,248,242', footLight: '243,237,226', accRgbLight: '116,79,28',
      shellDark: '24,18,12', accRgbDark: '225,186,118',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(246,242,234,.48) 0%,rgba(228,221,210,.72) 74%,rgba(212,204,192,.84) 100%)',
      primaryBgLight: '#2a2013', primaryFgLight: '#faf3e4'
    },
    dunhuang: {
      foilSurf: ['#8f3327', '#b5493b', '#d97a6c', '#f5c2b9'],
      foilInner: ['#2f579e', '#c95e4e', '#f0a697', '#fde9e5'],
      bgSurf: 'linear-gradient(166deg, #faf7f2 0%, #edf0f7 58%, #dde3f0 100%)',
      bgInner: 'linear-gradient(166deg, #101d3c 0%, #080f22 58%, #040712 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #1a2d5c 0%, #0c1733 70%, #050a18 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #1a2d5c 0%, #0c1733 70%, #050a18 100%)',
      inkSurf: '#211b1d', subSurf: '#574c54', accSurf: '#963226', embSurf: '#fff2ee',
      inkInner: '#f6f2f0', subInner: '#bab8cb', accInner: '#f0a294', embInner: '#fff4f0',
      shellLight: '246,247,251', footLight: '234,238,247', accRgbLight: '150,50,38',
      shellDark: '14,24,50', accRgbDark: '232,146,130',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(237,240,248,.48) 0%,rgba(216,222,236,.72) 74%,rgba(198,205,224,.84) 100%)',
      primaryBgLight: '#281d38', primaryFgLight: '#fbf4f2'
    },
    jade: {
      foilSurf: ['#1c5c4e', '#2c7e6c', '#5eb39f', '#b8eadc'],
      foilInner: ['#256e5d', '#49a38d', '#93dec9', '#e3faf3'],
      bgSurf: 'linear-gradient(166deg, #f5faf8 0%, #e9f3f0 58%, #d6e9e3 100%)',
      bgInner: 'linear-gradient(166deg, #0c1f1b 0%, #06100e 58%, #030807 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #12362e 0%, #081c18 70%, #030d0b 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #12362e 0%, #081c18 70%, #030d0b 100%)',
      inkSurf: '#142622', subSurf: '#415e57', accSurf: '#195a4c', embSurf: '#edfaf6',
      inkInner: '#edf8f5', subInner: '#a9ccc2', accInner: '#8cdbc5', embInner: '#f1fcf9',
      shellLight: '240,249,246', footLight: '228,242,237', accRgbLight: '25,90,76',
      shellDark: '10,28,24', accRgbDark: '126,212,188',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(230,244,239,.48) 0%,rgba(205,228,220,.72) 74%,rgba(186,214,205,.84) 100%)',
      primaryBgLight: '#13332b', primaryFgLight: '#eefaf6'
    },
    frost: {
      foilSurf: ['#245282', '#326ca8', '#7aa4cf', '#dceaf3'],
      foilInner: ['#35507a', '#7cc4fa', '#b8dcff', '#f7fefe'],
      bgSurf: 'linear-gradient(166deg, #f7faff 0%, #eaf1f8 56%, #d5e1ee 100%)',
      bgInner: 'linear-gradient(166deg, #0b2146 0%, #06183d 52%, #030b26 100%)',
      mandSurf: 'radial-gradient(circle at 50% 36%, #1b3158 0%, #0b1833 68%, #040b1d 100%)',
      mandInner: 'radial-gradient(circle at 50% 36%, #19315e 0%, #0a1838 68%, #040b1d 100%)',
      inkSurf: '#152236', subSurf: '#405b7a', accSurf: '#2c6096', embSurf: '#f4f9ff',
      inkInner: '#eef5ff', subInner: '#a7c1e0', accInner: '#8bcaff', embInner: '#f5faff',
      shellLight: '242,247,253', footLight: '231,240,250', accRgbLight: '44,96,150',
      shellDark: '9,24,52', accRgbDark: '124,196,250',
      scrimLight: 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(232,240,250,.48) 0%,rgba(208,221,238,.72) 74%,rgba(190,206,226,.84) 100%)',
      primaryBgLight: '#15253d', primaryFgLight: '#eef6ff'
    }
  };

  function getRitualThemeTokens(isLight, paletteOverride) {
    var pid = (paletteOverride && PALETTES[paletteOverride]) ? paletteOverride : resolveActivePaletteId();
    var p = PALETTES[pid] || PALETTES.frost;
    if (isLight) {
      return {
        paletteId: pid,
        shellRgb: p.shellLight || '242,247,253',
        footRgb: p.footLight || '231,240,250',
        scrimBg: p.scrimLight || 'radial-gradient(ellipse 85% 75% at 50% 42%,rgba(232,240,250,.48) 0%,rgba(208,221,238,.72) 74%,rgba(190,206,226,.84) 100%)',
        accent: p.accSurf,
        accentBright: p.foilSurf[0],
        accentRgb: p.accRgbLight || '44,96,150',
        accentDim: 'rgba(' + (p.accRgbLight || '44,96,150') + ',.26)',
        accentGlow: 'rgba(' + (p.accRgbLight || '44,96,150') + ',.34)',
        text: p.inkSurf,
        textMuted: p.subSurf,
        primaryBg: p.primaryBgLight || '#15253d',
        primaryFg: p.primaryFgLight || '#eef6ff'
      };
    }
    return {
      paletteId: pid,
      shellRgb: p.shellDark || '12,16,30',
      footRgb: p.shellDark || '8,12,24',
      scrimBg: '',
      accent: p.foilInner[1],
      accentBright: p.accInner,
      accentRgb: p.accRgbDark || '124,196,250',
      accentDim: 'rgba(' + (p.accRgbDark || '124,196,250') + ',.28)',
      accentGlow: 'rgba(' + (p.accRgbDark || '124,196,250') + ',.42)',
      text: p.inkInner,
      textMuted: p.subInner,
      primaryBg: p.accInner,
      primaryFg: '#0a0f1c'
    };
  }

  /* 马赛罗马序号 <-> RWS mXX 精确双向映射（保留历史 VIII 正义 ↔ XI 力量 真相） */
  var MARSEILLE_ROMAN_LIST = [
    '0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
    'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'
  ];

  // RWS mXX -> Marseille SVG key & Jean Dodal file id
  function rwsMajorToMarseille(rwsId) {
    var m = /^m(\d{2})$/.exec(String(rwsId || ''));
    if (!m) return null;
    var n = parseInt(m[1], 10);
    if (n === 8) return { marseilleRoman: 'XI', marseilleFile: 'm11', swapped: true };   // Strength
    if (n === 11) return { marseilleRoman: 'VIII', marseilleFile: 'm08', swapped: true }; // Justice
    return { marseilleRoman: MARSEILLE_ROMAN_LIST[n] || '0', marseilleFile: 'm' + (n < 10 ? '0' + n : n), swapped: false };
  }

  // Marseille Roman ('0'..'XXI') -> RWS mXX & Jean Dodal file id
  function marseilleRomanToIds(roman) {
    var r = String(roman || '').trim().toUpperCase();
    var idx = MARSEILLE_ROMAN_LIST.indexOf(r);
    if (idx < 0) return null;
    var mFile = 'm' + (idx < 10 ? '0' + idx : idx);
    var rwsIdx = idx === 8 ? 11 : (idx === 11 ? 8 : idx);
    var rwsId = 'm' + (rwsIdx < 10 ? '0' + rwsIdx : rwsIdx);
    return { rwsId: rwsId, marseilleRoman: r, marseilleFile: mFile, swapped: (idx === 8 || idx === 11) };
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getLang() {
    try {
      if (global.SNC_HOME_I18N && typeof global.SNC_HOME_I18N.getLang === 'function') return global.SNC_HOME_I18N.getLang();
    } catch (_) {}
    try {
      var dl = document.documentElement.getAttribute('data-lang');
      if (dl) return dl;
    } catch (_) {}
    return 'zh-CN';
  }

  function isZhLang() {
    return /^zh/i.test(getLang());
  }

  function resolveAssetRoot() {
    try {
      if (document.getElementById('tiangong-stage') || /\/tiangong\//i.test(location.pathname || '')) {
        return '../assets/';
      }
    } catch (_) {}
    return 'assets/';
  }

  function resolveActivePaletteId() {
    try {
      var dp = document.documentElement.getAttribute('data-palette');
      if (dp && PALETTES[dp]) return dp;
    } catch (_) {}
    try {
      var saved = localStorage.getItem('snc.palette.v1');
      if (saved && PALETTES[saved]) return saved;
    } catch (_) {}
    return 'frost';
  }

  function resolveIsLightMode() {
    try {
      var b = document.body;
      if (b && b.classList) {
        if (b.classList.contains('light-hud')) return true;
        if (b.classList.contains('dark-hud')) return false;
      }
      var r = localStorage.getItem('snc.realm.v1');
      if (r === 'surface') return true;
      if (r === 'inner') return false;
    } catch (_) {}
    return true;
  }

  function resolveActiveScheme(explicit) {
    if (explicit === 'c1' || explicit === 'c2' || explicit === 'c3') return explicit;
    try {
      if (global.AstralCardSlots && typeof global.AstralCardSlots.getCardFrame === 'function') {
        var sc = global.AstralCardSlots.getCardFrame();
        if (sc === 'c1' || sc === 'c2' || sc === 'c3') return sc;
      }
    } catch (_) {}
    try {
      var ls = localStorage.getItem('snc.card.frame.scheme') || localStorage.getItem('snc_card_frame_scheme');
      if (ls === 'c1' || ls === 'c2' || ls === 'c3') return ls;
    } catch (_) {}
    return 'c3';
  }

  function buildPaletteInlineStyle(isLightOverride, paletteOverride) {
    var pid = (paletteOverride && PALETTES[paletteOverride]) ? paletteOverride : resolveActivePaletteId();
    var p = PALETTES[pid] || PALETTES.frost;
    var isLight = typeof isLightOverride === 'boolean' ? isLightOverride : resolveIsLightMode();
    var foil = isLight ? p.foilSurf : p.foilInner;
    return [
      '--foil-a:' + foil[0],
      '--foil-b:' + foil[1],
      '--foil-c:' + foil[2],
      '--foil-d:' + foil[3],
      '--cc-bg:' + (isLight ? p.bgSurf : p.bgInner),
      '--cc-mandorla:' + (isLight ? p.mandSurf : p.mandInner),
      '--cc-ink:' + (isLight ? p.inkSurf : p.inkInner),
      '--cc-sub:' + (isLight ? p.subSurf : p.subInner),
      '--cc-accent:' + (isLight ? p.accSurf : p.accInner),
      '--cc-emblem:' + (isLight ? p.embSurf : p.embInner)
    ].join(';');
  }

  /* =========================================================================
   * 1. 78 张统一极简星龛线绘矢量引擎（大阿卡纳 22 实机真矢量 + 小阿卡纳 56 纯离线线绘）
   * ========================================================================= */
  function polar(cx, cy, r, deg) {
    var a = (deg - 90) * Math.PI / 180;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  }

  function starPath(cx, cy, ro, ri, pts) {
    var d = '';
    for (var i = 0; i < pts * 2; i++) {
      var r = i % 2 === 0 ? ro : ri;
      var pt = polar(cx, cy, r, i * (360 / (pts * 2)));
      d += (i === 0 ? 'M' : 'L') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1);
    }
    return d + 'Z';
  }

  function renderSuitCore(suit, cx, cy, sc) {
    var s = sc || 1;
    if (suit === 'wands') {
      return '<g transform="translate(' + cx + ',' + cy + ') scale(' + s + ')" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
        '<line x1="0" y1="-34" x2="0" y2="38" stroke-width="2.0"/>' +
        '<line x1="-2.2" y1="-22" x2="-2.2" y2="32" stroke-width="0.7" opacity="0.55"/>' +
        '<path d="M0 -34 L-4 -42 L0 -48 L4 -42 Z" fill="currentColor" fill-opacity="0.22" stroke-width="1.3"/>' +
        '<circle cx="0" cy="-34" r="11" stroke-width="0.9" stroke-dasharray="2 3" opacity="0.75"/>' +
        '<path d="M0 -14 C-10 -20 -14 -12 -8 -4 C-5 -8 -2 -10 0 -14 Z" fill="currentColor" fill-opacity="0.16" stroke-width="1.2"/>' +
        '<path d="M0 -2 C11 -8 15 0 8 8 C5 4 2 2 0 -2 Z" fill="currentColor" fill-opacity="0.16" stroke-width="1.2"/>' +
        '<path d="M0 12 C-9 8 -12 15 -6 21" stroke-width="1.15"/>' +
        '<path d="M-8 38 L8 38" stroke-width="1.2" opacity="0.7"/>' +
      '</g>';
    }
    if (suit === 'cups') {
      return '<g transform="translate(' + cx + ',' + cy + ') scale(' + s + ')" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M-22 -22 L22 -22 C22 4 12 16 0 18 C-12 16 -22 4 -22 -22 Z" fill="currentColor" fill-opacity="0.12" stroke-width="1.8"/>' +
        '<ellipse cx="0" cy="-22" rx="22" ry="5.5" stroke-width="1.3"/>' +
        '<path d="M-12 -10 Q0 -4 12 -10" stroke-width="1" opacity="0.7"/>' +
        '<path d="M-5 -32 A8 8 0 1 0 5 -32 A6 6 0 1 1 -5 -32 Z" fill="currentColor" fill-opacity="0.82" stroke="none"/>' +
        '<line x1="0" y1="18" x2="0" y2="34" stroke-width="2"/>' +
        '<circle cx="0" cy="24" r="3.2" fill="currentColor" fill-opacity="0.25" stroke-width="1.2"/>' +
        '<path d="M-15 36 C-8 32 8 32 15 36 Z" fill="currentColor" fill-opacity="0.18" stroke-width="1.4"/>' +
        '<path d="M-26 42 Q-13 38 0 42 T26 42" stroke-width="0.95" opacity="0.65"/>' +
      '</g>';
    }
    if (suit === 'swords') {
      return '<g transform="translate(' + cx + ',' + cy + ') scale(' + s + ')" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
        '<circle cx="0" cy="-8" r="24" stroke-width="0.85" stroke-dasharray="2.2 3.2" opacity="0.68"/>' +
        '<path d="M0 -46 L4.5 -32 L3.2 14 L-3.2 14 L-4.5 -32 Z" fill="currentColor" fill-opacity="0.15" stroke-width="1.6"/>' +
        '<line x1="0" y1="-44" x2="0" y2="14" stroke-width="0.9" opacity="0.78"/>' +
        '<path d="M-20 14 Q0 10 20 14 L15 18 Q0 15 -15 18 Z" fill="currentColor" fill-opacity="0.22" stroke-width="1.4"/>' +
        '<line x1="0" y1="18" x2="0" y2="34" stroke-width="2.4"/>' +
        '<path d="M0 34 L5 40 L0 45 L-5 40 Z" fill="currentColor" fill-opacity="0.3" stroke-width="1.3"/>' +
        '<path d="M-24 -16 Q-14 -24 -8 -16 M8 -16 Q14 -24 24 -16" stroke-width="0.9" opacity="0.6"/>' +
      '</g>';
    }
    var pts = [];
    for (var i = 0; i < 5; i++) pts.push(polar(0, 0, 21, i * 72));
    var pentD = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1) +
      'L' + pts[2][0].toFixed(1) + ' ' + pts[2][1].toFixed(1) +
      'L' + pts[4][0].toFixed(1) + ' ' + pts[4][1].toFixed(1) +
      'L' + pts[1][0].toFixed(1) + ' ' + pts[1][1].toFixed(1) +
      'L' + pts[3][0].toFixed(1) + ' ' + pts[3][1].toFixed(1) + 'Z';
    return '<g transform="translate(' + cx + ',' + cy + ') scale(' + s + ')" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round">' +
      '<circle cx="0" cy="0" r="28" fill="currentColor" fill-opacity="0.08" stroke-width="1.7"/>' +
      '<circle cx="0" cy="0" r="23" stroke-width="0.9" stroke-dasharray="2 2.5" opacity="0.75"/>' +
      '<path d="' + pentD + '" fill="currentColor" fill-opacity="0.14" stroke-width="1.45"/>' +
      '<circle cx="0" cy="0" r="3.2" fill="currentColor"/>' +
      '<path d="M-24 24 Q-32 10 -28 -6 M24 24 Q32 10 28 -6" stroke-width="0.9" opacity="0.58"/>' +
    '</g>';
  }

  function renderCourtCrown(rank, cx, cy) {
    if (rank === 11) {
      return '<g transform="translate(' + cx + ',' + cy + ')" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round">' +
        '<path d="M-19 7 Q0 -6 19 7" opacity="0.9"/>' +
        '<path d="M-12 7 L0 0 L12 7" opacity="0.6"/>' +
        '<path d="' + starPath(0, -6, 9.5, 3.4, 4) + '" fill="currentColor" fill-opacity="0.45"/>' +
      '</g>';
    }
    if (rank === 12) {
      return '<g transform="translate(' + cx + ',' + cy + ')" fill="none" stroke="currentColor" stroke-width="1.35">' +
        '<path d="M-24 2 Q-14 -12 -4 -2 L0 -10 L4 -2 Q14 -12 24 2" stroke-linecap="round"/>' +
        '<path d="M-16 6 L0 -2 L16 6" opacity="0.65"/>' +
      '</g>';
    }
    if (rank === 13) {
      return '<g transform="translate(' + cx + ',' + cy + ')" fill="none" stroke="currentColor" stroke-width="1.35">' +
        '<path d="M-18 6 L-14 -6 L-6 1 L0 -10 L6 1 L14 -6 L18 6 Z" fill="currentColor" fill-opacity="0.16"/>' +
        '<circle cx="0" cy="-12" r="2.2" fill="currentColor"/>' +
        '<circle cx="-14" cy="-8" r="1.6" fill="currentColor"/>' +
        '<circle cx="14" cy="-8" r="1.6" fill="currentColor"/>' +
      '</g>';
    }
    return '<g transform="translate(' + cx + ',' + cy + ')" fill="none" stroke="currentColor" stroke-width="1.5">' +
      '<path d="M-21 7 L-18 -8 L-9 0 L0 -13 L9 0 L18 -8 L21 7 Z" fill="currentColor" fill-opacity="0.22"/>' +
      '<line x1="-21" y1="10" x2="21" y2="10" stroke-width="1.2"/>' +
      '<path d="' + starPath(0, -17, 4.5, 1.8, 4) + '" fill="currentColor"/>' +
    '</g>';
  }

  function renderMinorArcanaSvg(suit, rank) {
    var out = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 224" fill="none">',
      '<ellipse cx="90" cy="112" rx="72" ry="96" stroke="currentColor" stroke-width="0.65" stroke-dasharray="1.8 3.5" opacity="0.34"/>',
      '<circle cx="90" cy="112" r="56" stroke="currentColor" stroke-width="0.6" opacity="0.24"/>',
      '<line x1="90" y1="14" x2="90" y2="210" stroke="currentColor" stroke-width="0.5" opacity="0.2"/>',
      '<line x1="22" y1="112" x2="158" y2="112" stroke="currentColor" stroke-width="0.5" opacity="0.2"/>'
    ];
    if (rank >= 11) {
      out.push(renderCourtCrown(rank, 90, 46));
      out.push(renderSuitCore(suit, 90, 120, 1.08));
      out.push('<circle cx="90" cy="186" r="2.2" fill="currentColor" opacity="0.8"/>');
      out.push('<line x1="58" y1="186" x2="82" y2="186" stroke="currentColor" stroke-width="0.7" opacity="0.45"/>');
      out.push('<line x1="98" y1="186" x2="122" y2="186" stroke="currentColor" stroke-width="0.7" opacity="0.45"/>');
    } else if (rank === 1) {
      out.push('<path d="' + starPath(90, 112, 62, 54, 16) + '" stroke="currentColor" stroke-width="0.55" opacity="0.3"/>');
      out.push(renderSuitCore(suit, 90, 112, 1.24));
      out.push('<path d="' + starPath(90, 32, 8, 2.5, 4) + '" fill="currentColor" opacity="0.9"/>');
      out.push('<path d="' + starPath(90, 192, 6, 2, 4) + '" fill="currentColor" opacity="0.65"/>');
    } else {
      out.push(renderSuitCore(suit, 90, 112, 0.92));
      var rx = 60, ry = 76;
      for (var k = 0; k < rank; k++) {
        var deg = (360 / rank) * k;
        var pt = polar(90, 112, 1, deg);
        var px = 90 + (pt[0] - 90) * rx;
        var py = 112 + (pt[1] - 112) * ry;
        out.push('<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="6.2" fill="rgba(10,20,42,0.75)" stroke="currentColor" stroke-width="0.9" opacity="0.85"/>');
        out.push('<path d="' + starPath(px, py, 4.4, 1.5, 4) + '" fill="currentColor"/>');
      }
    }
    out.push('</svg>');
    return out.join('');
  }

  function lookupMajorSvg(marseilleRoman) {
    var key = String(marseilleRoman || '0').trim().toUpperCase();
    var gMap = (typeof GEMINI_VERIFIED_SVGS !== 'undefined' && GEMINI_VERIFIED_SVGS) || global.GEMINI_VERIFIED_SVGS || {};
    var t22 = (global.SNC_TAROT_22_DATA && global.SNC_TAROT_22_DATA.NEW_ARCANA_SVGS) || {};
    var raw = gMap[key] || t22[key] || '';
    if (!raw) return '';
    return raw.replace(/#ffffff/gi, 'currentColor');
  }

  /* 规范化任意卡对象（支持 Marseille 22 对象、RWS 78 DECK/Reading 对象、或纯 ID 字符串） */
  function normalizeCard(input) {
    if (!input) return null;
    if (typeof input === 'string') {
      var s = input.trim();
      var mIds = marseilleRomanToIds(s);
      if (mIds) {
        if (global.SNC_TAROT78 && global.SNC_TAROT78.getCardReading) {
          var rdM = global.SNC_TAROT78.getCardReading(mIds.rwsId, false, getLang());
          if (rdM) return normalizeCard(Object.assign({}, rdM, { marseilleRoman: mIds.marseilleRoman, _fromMarseille: true }));
        }
        return {
          id: mIds.rwsId, rwsId: mIds.rwsId, marseilleRoman: mIds.marseilleRoman, marseilleFile: mIds.marseilleFile,
          arcana: 'major', suit: 'major', num: MARSEILLE_ROMAN_LIST.indexOf(mIds.marseilleRoman),
          roman: mIds.marseilleRoman, name: mIds.marseilleRoman, en: '', suitTag: 'MAJOR ARCANA',
          swapped: mIds.swapped
        };
      }
      if (global.SNC_TAROT78 && global.SNC_TAROT78.getCardReading) {
        var rd = global.SNC_TAROT78.getCardReading(s, false, getLang());
        if (rd) return normalizeCard(rd);
      }
      return null;
    }

    var raw = input.raw || input;
    var idStr = String(input.id != null ? input.id : (raw.id != null ? raw.id : '')).trim();
    var numStr = String(input.roman || input.numeral || raw.roman || raw.numeral || '').trim();
    var suit = input.suit || raw.suit || '';
    var numVal = typeof input.num === 'number' ? input.num : (typeof raw.num === 'number' ? raw.num : -1);
    var arcana = input.arcana || raw.arcana || '';

    // 判断是否为 RWS 78 ID (m00..m21, w01..p14)
    var rwsMatch = /^([mwcsp])(\d{2})$/.exec(idStr);
    var rwsId = '';
    var marseilleRoman = input.marseilleRoman || raw.marseilleId || '';
    var marseilleFile = '';
    var swapped = false;

    if (rwsMatch) {
      rwsId = idStr;
      var pref = rwsMatch[1];
      var n2 = parseInt(rwsMatch[2], 10);
      if (pref === 'm') {
        arcana = 'major';
        suit = 'major';
        numVal = n2;
        var mapM = rwsMajorToMarseille(rwsId);
        marseilleRoman = marseilleRoman || mapM.marseilleRoman;
        marseilleFile = mapM.marseilleFile;
        swapped = mapM.swapped;
        if (!numStr) numStr = input._fromMarseille ? marseilleRoman : (MARSEILLE_ROMAN_LIST[n2] || String(n2));
      } else {
        arcana = 'minor';
        suit = pref === 'w' ? 'wands' : (pref === 'c' ? 'cups' : (pref === 's' ? 'swords' : 'pentacles'));
        numVal = n2;
        marseilleFile = rwsId;
      }
    } else {
      // Marseille 22 罗马序号 ID ('0', 'I'..'XXI')
      var mObj = marseilleRomanToIds(idStr || numStr);
      if (mObj) {
        arcana = 'major';
        suit = 'major';
        rwsId = mObj.rwsId;
        marseilleRoman = mObj.marseilleRoman;
        marseilleFile = mObj.marseilleFile;
        swapped = mObj.swapped;
        numVal = MARSEILLE_ROMAN_LIST.indexOf(mObj.marseilleRoman);
        if (!numStr) numStr = mObj.marseilleRoman;
      }
    }

    // 统一罗马/宫廷头标（与审定样张 100% 一致：ACE / II..X / PAGE / KNIGHT / QUEEN / KING）
    var displayRank = numStr;
    if (arcana === 'minor' && numVal >= 1 && numVal <= 14) {
      var RANK_HDR = {
        1: 'ACE', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII',
        8: 'VIII', 9: 'IX', 10: 'X', 11: 'PAGE', 12: 'KNIGHT', 13: 'QUEEN', 14: 'KING'
      };
      displayRank = RANK_HDR[numVal] || numStr;
    }

    var zh = isZhLang();
    var suitTag = '';
    if (arcana === 'major') {
      var astro = input.astro || raw.astro || (raw.latin ? String(raw.latin).split('·')[0].trim() : '');
      suitTag = 'MAJOR' + (astro ? (' · ' + String(astro).toUpperCase()) : ' · ARCANA');
    } else {
      var SUIT_TAGS = {
        wands: zh ? 'WANDS · 火元素' : 'WANDS · FIRE',
        cups: zh ? 'CUPS · 水元素' : 'CUPS · WATER',
        swords: zh ? 'SWORDS · 风元素' : 'SWORDS · AIR',
        pentacles: zh ? 'PENTACLES · 土元素' : 'PENTACLES · EARTH'
      };
      suitTag = SUIT_TAGS[suit] || 'MINOR ARCANA';
      if (numVal >= 11) {
        var CT_ZH = { 11: '侍从', 12: '骑士', 13: '王后', 14: '国王' };
        var CT_EN = { 11: 'PAGE', 12: 'KNIGHT', 13: 'QUEEN', 14: 'KING' };
        suitTag = String(suit || '').toUpperCase() + ' · ' + (zh ? CT_ZH[numVal] : CT_EN[numVal]);
      }
    }

    var name = input.name || raw.name || displayRank;
    var nameEn = input.nameEn || input.en || raw.nameEn || raw.en || raw.fr || '';
    var keywords = input.keywords || '';
    var meaning = input.meaning || input.verse || '';

    // 若为纯马赛对象且未携带关键词，按当前语种安全补全（绝不把中文漏到英文界面）
    if (!keywords && arcana === 'major' && marseilleRoman) {
      try {
        var o22 = null;
        if (zh && global.SNC_TAROT_22_DATA && global.SNC_TAROT_22_DATA.ARCANA_22_ORACLES) {
          o22 = global.SNC_TAROT_22_DATA.ARCANA_22_ORACLES[marseilleRoman];
        } else if (global.SNC_TAROT_22_DATA && typeof global.SNC_TAROT_22_DATA.forLang === 'function') {
          var loc22 = global.SNC_TAROT_22_DATA.forLang(getLang());
          o22 = loc22 && loc22[marseilleRoman];
        }
        if (o22) {
          keywords = o22.uprightKeywords || '';
          meaning = meaning || o22.uprightOracle || '';
        }
      } catch (_) {}
    }

    return {
      id: idStr || rwsId || marseilleRoman,
      rwsId: rwsId || 'm00',
      marseilleRoman: marseilleRoman || '0',
      marseilleFile: marseilleFile || rwsId || 'm00',
      arcana: arcana || 'major',
      suit: suit || 'major',
      num: numVal,
      roman: displayRank || '✦',
      name: name,
      en: nameEn,
      suitTag: suitTag,
      keywords: keywords,
      meaning: meaning,
      swapped: swapped
    };
  }

  function getCardSvg(cardInput) {
    var c = normalizeCard(cardInput);
    if (!c) return '';
    if (c.arcana === 'minor' && c.suit && c.num >= 1 && c.num <= 14) {
      return renderMinorArcanaSvg(c.suit, c.num);
    }
    var svg = lookupMajorSvg(c.marseilleRoman);
    if (svg) return svg;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 224" fill="none"><path d="' + starPath(90, 112, 46, 16, 8) + '" stroke="currentColor" stroke-width="1.6"/></svg>';
  }

  /* =========================================================================
   * 2. 唯一统一 380×610 像素锁定标准典藏卡（全软件所有尺寸统一等比缩放，零错位、零缺项！）
   * ========================================================================= */
  var _uidSeq = 1;
  function nextUid(prefix) {
    _uidSeq = (_uidSeq + 1) % 999999;
    return (prefix || 'snc-cc') + '-' + _uidSeq;
  }

  function renderFullCollectorCardHtml(cardInput, opts) {
    ensureStyles();
    opts = opts || {};
    var c = normalizeCard(cardInput);
    if (!c) return '';
    var reversed = Boolean(opts.reversed);
    var isLight = typeof opts.isLight === 'boolean' ? opts.isLight : resolveIsLightMode();
    var scheme = resolveActiveScheme(opts.scheme);
    var uid = opts.uid || nextUid('cc-std');
    var realmForFrame = isLight ? 'surface' : 'inner';
    var frameSvg = '';
    try {
      if (global.SNC_CARD_FRAMES && typeof global.SNC_CARD_FRAMES.renderFrameSvg === 'function') {
        frameSvg = global.SNC_CARD_FRAMES.renderFrameSvg(scheme, realmForFrame, uid);
      }
    } catch (_) {}
    var zh = isZhLang();
    var oriLabel = reversed ? (zh ? '逆位' : 'Reversed') : (zh ? '正位' : 'Upright');
    var kwHead = c.keywords ? c.keywords.split(/[·,，]/)[0].trim() : '';
    if (!zh && /[\u4e00-\u9fff]/.test(kwHead)) kwHead = '';
    var badgeTxt = opts.badgeText || (kwHead ? (oriLabel + ' · ' + kwHead) : oriLabel);
    var dispName = (!zh && c.name.indexOf(' · ') !== -1 && c.name.length > 15) ? c.name.split(' · ')[0].trim() : c.name;
    var dispEn = c.en && c.en.toLowerCase() !== dispName.toLowerCase() && dispName.toLowerCase().indexOf(c.en.toLowerCase()) !== 0 ? c.en : '';
    var wideRoman = String(c.roman || '').length >= 5;
    var inlineVars = buildPaletteInlineStyle(isLight, opts.paletteId);
    var stageCls = 'snc-cc-stage' + (opts.slotBoost ? ' is-slot-boost' : '') + (opts.extraClass ? (' ' + opts.extraClass) : '');
    var cardCls = 'snc-cc-master' + (isLight ? ' is-light' : ' is-dark') + (reversed ? ' is-reversed' : '') + (opts.isCross ? ' is-cross-face' : '');

    return '<div class="' + stageCls + ' snc-cc-full" style="' + inlineVars + '">' +
      '<div class="' + cardCls + '">' +
        '<div class="snc-cc-foil" aria-hidden="true">' + frameSvg + '</div>' +
        '<div class="snc-cc-suit-tag">' + esc(opts.topTag || c.suitTag) + '</div>' +
        '<div class="snc-cc-roman' + (wideRoman ? ' is-wide' : '') + '">' + esc(c.roman) + '</div>' +
        '<div class="snc-cc-mandorla" aria-hidden="true"><div class="snc-cc-mandorla-in">' + getCardSvg(c) + '</div></div>' +
        '<div class="snc-cc-foot">' +
          '<div class="snc-cc-name">' + esc(dispName) + '</div>' +
          (dispEn ? '<div class="snc-cc-en">' + esc(dispEn) + '</div>' : '') +
          '<span class="snc-cc-badge' + (reversed ? ' is-rev' : '') + '">' + esc(badgeTxt) + '</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* 所有牌阵槽位与右侧微缩阵图 100% 复用同一套 380×610 标准典藏卡（完整保留中英文、正逆位、C1/C2/C3 画框与星龛！） */
  function renderMiniCollectorCardHtml(cardInput, opts) {
    opts = opts || {};
    return renderFullCollectorCardHtml(cardInput, Object.assign({}, opts, {
      slotBoost: true,
      extraClass: 'snc-cc-mini' + (opts.microMap ? ' is-micro-map' : ' is-slot-framed') + (opts.extraClass ? (' ' + opts.extraClass) : '')
    }));
  }

  /* =========================================================================
   * 3. 156 帧双古版历史原画馆藏解析器（1909 RWS 78 + 1701 Jean Dodal BnF 78）
   * ========================================================================= */
  function getHistoricalPlates(cardInput) {
    var c = normalizeCard(cardInput);
    if (!c) return null;
    var base = resolveAssetRoot();
    var zh = isZhLang();
    var rwsUrl = base + 'tarot78/' + c.rwsId + '.webp';
    var marseilleUrl = base + 'tarot-marseille/' + c.marseilleFile + '.webp';

    var curatorNoteZh, curatorNoteEn;
    if (c.swapped) {
      if (c.marseilleRoman === 'XI') {
        curatorNoteZh = '【百年编号互换考据】1701 年法国里昂让·多达尔古版中，《力量（LA FORCE）》位列第 XI 位；1909 年伦敦莱德-韦特首版依据金色黎明占星体系（狮子座与天秤座对应），将其与《正义》互换至第 VIII 位。本软件现代星龛线绘保留狮子与无限冠冕之核心象征。';
        curatorNoteEn = "[Historical Numbering Swap] In Jean Dodal's c.1701 Lyon Marseille woodcut, Strength (La Force) stands at XI; in 1909 Rider-Waite-Smith, A.E. Waite swapped it with Justice to VIII to align Leo/Libra astrology.";
      } else {
        curatorNoteZh = '【百年编号互换考据】1701 年法国里昂让·多达尔古版中，《正义（LA JUSTICE）》位列第 VIII 位；1909 年伦敦莱德-韦特首版将其调至第 XI 位，以天秤座对位星象秩序。本软件现代星龛线绘以利剑天平几何线构凝练古今两脉。';
        curatorNoteEn = "[Historical Numbering Swap] In Jean Dodal's c.1701 Marseille deck, Justice (La Justice) holds position VIII; in 1909 Rider-Waite-Smith it moved to XI for astrological alignment.";
      }
    } else if (c.arcana === 'major') {
      curatorNoteZh = '【大阿卡纳古今对照】左侧 1701 法国国家图书馆（BnF）馆藏让·多达尔原版木刻承袭文艺复兴法式手绘版画传统；右侧 1909 莱德-韦特首版由史密斯女士以维多利亚水彩叙事重塑；现代星穹星龛版提炼二者核心原型符号，化繁为简。';
      curatorNoteEn = "[Major Arcana Lineage] Compare Jean Dodal's c.1701 BnF Lyon woodcut with Pamela Colman Smith's 1909 London watercolor plate and our distilled celestial mandorla line art.";
    } else if (c.num >= 11) {
      curatorNoteZh = '【宫廷牌百年演变】1701 马赛古版宫廷人物手持法式器物（权杖 Bâtons / 圣杯 Coupes / 宝剑 Épées / 星币 Deniers），姿态古朴典雅；1909 韦特赋予其风景叙事背景；现代星龛版以四阶几何星冠（羽星/双翼/花冠/帝冕）一眼界定位阶。';
      curatorNoteEn = "[Court Card Evolution] Jean Dodal's c.1701 court woodcuts hold classic French emblems; 1909 RWS places them in narrative landscapes; our celestial edition crowns each tier with distinct geometric crests.";
    } else {
      curatorNoteZh = '【小阿卡纳点数→叙事演变】1701 马赛数字牌属于纯几何点数木刻（接近古典纸牌排列）；1909 韦特首创为全部 40 张数字牌绘制故事插画；现代星龛版回归天文几何本源，以元素圣器与精确星位轨道呈现点数秩序。';
      curatorNoteEn = '[Minor Pip → Scenic Revolution] In c.1701 Marseille, numbered minors are pure geometric pip woodcuts; 1909 RWS pioneered full scenic storytelling for every pip card; our celestial edition unifies them as sacred geometry constellations.';
    }

    return {
      card: c,
      marseille1701: {
        key: 'marseille1701',
        url: marseilleUrl,
        year: 'c. 1701–1715',
        badge: zh ? '1701 马赛古版 · BnF' : '1701 Marseille · BnF',
        edition: zh ? '让·多达尔《马赛塔罗》（法国里昂 · BnF 馆藏原版）' : 'Tarot de Marseille · Jean Dodal (Lyon, BnF Original)',
        artist: zh ? 'Jean Dodal · 法国国家图书馆公共领域馆藏 (PD-Art)' : 'Jean Dodal · Bibliothèque nationale de France (Public Domain)',
        plateCode: c.arcana === 'major' ? ('Marseille · ' + c.marseilleRoman) : ('Marseille · ' + c.roman)
      },
      rws1909: {
        key: 'rws1909',
        url: rwsUrl,
        year: '1909',
        badge: zh ? '1909 韦特首版 · RWS' : '1909 Rider-Waite-Smith',
        edition: zh ? '莱德-韦特-史密斯首版（英国伦敦 · 公版原画）' : 'Rider-Waite-Smith First Edition (London, 1909)',
        artist: zh ? 'Pamela Colman Smith & A. E. Waite · 公共领域 (PD)' : 'Pamela Colman Smith & A. E. Waite (Public Domain)',
        plateCode: 'RWS 1909 · ' + c.roman
      },
      curatorNote: zh ? curatorNoteZh : curatorNoteEn
    };
  }

  /* =========================================================================
   * 4. Entry A · 牌内即时考据面板（嵌入右页对开详析卷，与左侧现代星龛卡并排对照）
   * ========================================================================= */
  function renderCuratorPanelHtml(cardInput, opts) {
    ensureStyles();
    opts = opts || {};
    var hp = getHistoricalPlates(cardInput);
    if (!hp) return '<div class="snc-ora-empty">—</div>';
    var zh = isZhLang();
    var activeEd = opts.edition === 'marseille1701' ? 'marseille1701' : (opts.edition === 'rws1909' ? 'rws1909' : (hp.card.arcana === 'major' && opts.preferMarseille ? 'marseille1701' : 'rws1909'));
    var curPlate = activeEd === 'marseille1701' ? hp.marseille1701 : hp.rws1909;
    var reversed = Boolean(opts.reversed);

    return '<div class="snc-cur-wrap" data-cur-card="' + esc(hp.card.rwsId) + '">' +
      '<div class="snc-cur-sw" role="tablist">' +
        '<button type="button" class="snc-cur-sw-btn' + (activeEd === 'rws1909' ? ' is-on' : '') + '" data-cur-ed="rws1909">' +
          esc(zh ? '1909 韦特首版' : '1909 RWS') +
        '</button>' +
        '<button type="button" class="snc-cur-sw-btn' + (activeEd === 'marseille1701' ? ' is-on' : '') + '" data-cur-ed="marseille1701">' +
          esc(zh ? '1701 马赛古版 (BnF)' : '1701 Marseille (BnF)') +
        '</button>' +
      '</div>' +
      '<div class="snc-cur-frame-stage">' +
        '<div class="snc-cur-mat">' +
          '<img class="snc-cur-img' + (reversed ? ' is-rev' : '') + '" src="' + esc(curPlate.url) + '" alt="' + esc(curPlate.edition) + '" loading="eager"/>' +
        '</div>' +
        '<div class="snc-cur-plaque">' +
          '<div class="snc-cur-plaque-top">' +
            '<span class="snc-cur-yr">' + esc(curPlate.year) + '</span>' +
            '<span class="snc-cur-code">' + esc(curPlate.plateCode) + '</span>' +
          '</div>' +
          '<div class="snc-cur-ed">' + esc(curPlate.edition) + '</div>' +
          '<div class="snc-cur-artist">' + esc(curPlate.artist) + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="snc-cur-note">' + esc(hp.curatorNote) + '</div>' +
      '<button type="button" class="snc-cur-open-all" data-cur-open-archive="1" data-cur-ed="' + esc(activeEd) + '" data-cur-card="' + esc(hp.card.rwsId) + '">' +
        esc(zh ? '📖 进入塔罗典籍档案室（浏览全 156 帧原画志）→' : '📖 Open Historical Tarot Archive (All 156 Plates) →') +
      '</button>' +
    '</div>';
  }

  /* =========================================================================
   * 5. Entry B · 塔罗历史典籍档案室（156 帧双全套博物馆图鉴 + 现代/古版双联对照）
   * ========================================================================= */
  var archState = {
    open: false,
    edition: 'rws1909', // 'rws1909' | 'marseille1701'
    suit: 'all',        // 'all' | 'major' | 'wands' | 'cups' | 'swords' | 'pentacles'
    query: '',
    selectedId: 'm00',
    rootEl: null
  };

  function getFullDeck78List() {
    if (global.SNC_TAROT78 && Array.isArray(global.SNC_TAROT78.DECK_78)) {
      var lang = getLang();
      return global.SNC_TAROT78.DECK_78.map(function (c) {
        var rd = global.SNC_TAROT78.getCardReading(c, false, lang);
        return normalizeCard(rd || c);
      });
    }
    // 若 tarot78 数据尚未加载，先用 22 张大牌兜底并异步加载
    var fallback = [];
    for (var i = 0; i < 22; i++) {
      fallback.push(normalizeCard('m' + (i < 10 ? '0' + i : i)));
    }
    return fallback;
  }

  function ensureTarot78Script(cb) {
    if (global.SNC_TAROT78) { cb(); return; }
    var s = document.createElement('script');
    var isTg = document.getElementById('tiangong-stage') || /\/tiangong\//i.test(location.pathname || '');
    s.src = (isTg ? '../shared/oracle-tarot78-data.js?v=20261227d' : 'shared/oracle-tarot78-data.js?v=20261227d');
    s.async = true;
    s.onload = function () { cb(); };
    s.onerror = function () { cb(); };
    document.head.appendChild(s);
  }

  function ensureArchiveRoot() {
    if (archState.rootEl && document.body.contains(archState.rootEl)) return archState.rootEl;
    var el = document.createElement('div');
    el.id = 'sncTarotArchiveRoot';
    el.className = 'snc-arch-root';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    document.body.appendChild(el);
    archState.rootEl = el;

    el.addEventListener('click', function (e) {
      if (e.target === el) { closeArchiveModal(); return; }
      var btn = e.target && e.target.closest ? e.target.closest('[data-arch-act]') : null;
      if (!btn) return;
      var act = btn.getAttribute('data-arch-act');
      var val = btn.getAttribute('data-arch-val') || '';
      if (act === 'close') { closeArchiveModal(); return; }
      if (act === 'edition') { archState.edition = val === 'marseille1701' ? 'marseille1701' : 'rws1909'; renderArchiveContent(); return; }
      if (act === 'suit') { archState.suit = val || 'all'; renderArchiveContent(); return; }
      if (act === 'select') { archState.selectedId = val || 'm00'; renderArchiveInspector(); updateArchiveSelection(); return; }
      if (act === 'toggle-ed') {
        archState.edition = archState.edition === 'rws1909' ? 'marseille1701' : 'rws1909';
        renderArchiveContent();
      }
    });

    el.addEventListener('input', function (e) {
      if (e.target && e.target.id === 'sncArchSearch') {
        archState.query = e.target.value || '';
        renderArchiveGrid();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && archState.open) {
        e.preventDefault();
        closeArchiveModal();
      }
    });

    return el;
  }

  function getFilteredArchiveCards() {
    var all = getFullDeck78List();
    // 1701 马赛古版浏览时，大阿卡纳按真实马赛顺序 (VIII 正义在第 9 位, XI 力量在第 12 位) 呈现
    if (archState.edition === 'marseille1701') {
      all = all.slice().sort(function (a, b) {
        if (a.arcana === 'major' && b.arcana === 'major') {
          return MARSEILLE_ROMAN_LIST.indexOf(a.marseilleRoman) - MARSEILLE_ROMAN_LIST.indexOf(b.marseilleRoman);
        }
        return 0;
      });
    }
    var q = String(archState.query || '').trim().toLowerCase();
    return all.filter(function (c) {
      if (archState.suit !== 'all' && c.suit !== archState.suit) return false;
      if (q) {
        var hay = (c.name + ' ' + c.en + ' ' + c.roman + ' ' + c.marseilleRoman + ' ' + c.suitTag).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderArchiveGrid() {
    if (!archState.rootEl) return;
    var grid = archState.rootEl.querySelector('#sncArchGrid');
    if (!grid) return;
    var cards = getFilteredArchiveCards();
    var isMars = archState.edition === 'marseille1701';
    var base = resolveAssetRoot();
    if (!cards.length) {
      grid.innerHTML = '<div class="snc-arch-empty">' + esc(isZhLang() ? '未找到匹配牌面' : 'No matching plates') + '</div>';
      return;
    }
    grid.innerHTML = cards.map(function (c) {
      var imgUrl = isMars ? (base + 'tarot-marseille/' + c.marseilleFile + '.webp') : (base + 'tarot78/' + c.rwsId + '.webp');
      var dispNum = (isMars && c.arcana === 'major') ? c.marseilleRoman : c.roman;
      var active = c.rwsId === archState.selectedId;
      return '<button type="button" class="snc-arch-item' + (active ? ' is-on' : '') + '" data-arch-act="select" data-arch-val="' + esc(c.rwsId) + '">' +
        '<div class="snc-arch-thumb">' +
          '<img src="' + esc(imgUrl) + '" alt="' + esc(c.name) + '" loading="lazy"/>' +
          '<span class="snc-arch-num">' + esc(dispNum) + '</span>' +
        '</div>' +
        '<div class="snc-arch-lbl">' + esc(c.name) + '</div>' +
      '</button>';
    }).join('');
  }

  function updateArchiveSelection() {
    if (!archState.rootEl) return;
    var items = archState.rootEl.querySelectorAll('.snc-arch-item');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.toggle('is-on', items[i].getAttribute('data-arch-val') === archState.selectedId);
    }
  }

  function renderArchiveInspector() {
    if (!archState.rootEl) return;
    var box = archState.rootEl.querySelector('#sncArchInspector');
    if (!box) return;
    var hp = getHistoricalPlates(archState.selectedId);
    if (!hp) return;
    var zh = isZhLang();
    var isMars = archState.edition === 'marseille1701';
    var plate = isMars ? hp.marseille1701 : hp.rws1909;
    var otherLabel = isMars ? (zh ? '切看 1909 韦特首版' : 'Compare 1909 RWS') : (zh ? '切看 1701 马赛古版' : 'Compare 1701 Marseille');
    var c = hp.card;
    var dispCard = Object.assign({}, c, { roman: (isMars && c.arcana === 'major') ? c.marseilleRoman : c.roman });

    box.innerHTML =
      '<div class="snc-arch-insp-hd">' +
        '<div>' +
          '<div class="snc-arch-insp-kicker">' + esc(zh ? '现代星龛 × 历史原画 · 双联考据台' : 'MODERN CELESTIAL × HISTORICAL PLATE') + '</div>' +
          '<div class="snc-arch-insp-title">' + esc(dispCard.roman + ' · ' + c.name) + ' <span>' + esc(c.en) + '</span></div>' +
        '</div>' +
        '<button type="button" class="snc-arch-swap-btn" data-arch-act="toggle-ed">⇄ ' + esc(otherLabel) + '</button>' +
      '</div>' +
      '<div class="snc-arch-dual">' +
        '<div class="snc-arch-col">' +
          '<div class="snc-arch-col-cap">' + esc(zh ? '现代 · 星穹极简星龛版' : 'Modern Celestial Edition') + '</div>' +
          '<div class="snc-arch-card-slot">' +
            renderFullCollectorCardHtml(dispCard, { isLight: resolveIsLightMode(), scheme: resolveActiveScheme(), uid: 'arch-mod-' + c.rwsId, compact: true }) +
          '</div>' +
        '</div>' +
        '<div class="snc-arch-col">' +
          '<div class="snc-arch-col-cap">' + esc(plate.badge + ' · ' + plate.year) + '</div>' +
          '<div class="snc-arch-plate-slot">' +
            '<img src="' + esc(plate.url) + '" alt="' + esc(plate.edition) + '" loading="eager"/>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="snc-arch-meta-card">' +
        '<div class="snc-arch-edline"><b>' + esc(plate.edition) + '</b> · ' + esc(plate.artist) + '</div>' +
        '<div class="snc-arch-noteline">' + esc(hp.curatorNote) + '</div>' +
        (c.meaning ? '<div class="snc-arch-meanline"><strong>' + esc(zh ? '牌义精要：' : 'Meaning: ') + '</strong>' + esc(c.meaning) + '</div>' : '') +
      '</div>';
  }

  function renderArchiveContent() {
    var root = ensureArchiveRoot();
    var isLight = resolveIsLightMode();
    root.setAttribute('data-theme-mode', isLight ? 'light' : 'dark');
    root.setAttribute('style', buildPaletteInlineStyle(isLight));
    var zh = isZhLang();
    var suits = [
      { k: 'all', lbl: zh ? '全部 78' : 'All 78' },
      { k: 'major', lbl: zh ? '大阿卡纳 22' : 'Major 22' },
      { k: 'wands', lbl: zh ? '权杖 · 火' : 'Wands' },
      { k: 'cups', lbl: zh ? '圣杯 · 水' : 'Cups' },
      { k: 'swords', lbl: zh ? '宝剑 · 风' : 'Swords' },
      { k: 'pentacles', lbl: zh ? '星币 · 土' : 'Pentacles' }
    ];
    root.innerHTML =
      '<div class="snc-arch-shell">' +
        '<header class="snc-arch-header">' +
          '<div class="snc-arch-brand">' +
            '<span class="snc-arch-tag">🏛 ' + esc(zh ? '塔罗历史典籍档案室 · 156 帧公版原画' : 'HISTORICAL TAROT ARCHIVE · 156 PLATES') + '</span>' +
          '</div>' +
          '<div class="snc-arch-ed-tabs" role="tablist">' +
            '<button type="button" class="snc-arch-ed-tab' + (archState.edition === 'rws1909' ? ' is-on' : '') + '" data-arch-act="edition" data-arch-val="rws1909">' + esc(zh ? '1909 韦特首版 · 78 帧' : '1909 RWS · 78') + '</button>' +
            '<button type="button" class="snc-arch-ed-tab' + (archState.edition === 'marseille1701' ? ' is-on' : '') + '" data-arch-act="edition" data-arch-val="marseille1701">' + esc(zh ? '1701 马赛古版 · 78 帧 (BnF)' : '1701 Marseille · 78 (BnF)') + '</button>' +
          '</div>' +
          '<button type="button" class="snc-arch-close" data-arch-act="close" aria-label="Close">×</button>' +
        '</header>' +
        '<div class="snc-arch-toolbar">' +
          '<div class="snc-arch-suits">' +
            suits.map(function (st) {
              return '<button type="button" class="snc-arch-suit' + (archState.suit === st.k ? ' is-on' : '') + '" data-arch-act="suit" data-arch-val="' + st.k + '">' + esc(st.lbl) + '</button>';
            }).join('') +
          '</div>' +
          '<input id="sncArchSearch" class="snc-arch-search" type="search" placeholder="' + esc(zh ? '检索牌名 / 序号 / 英文…' : 'Search card / numeral…') + '" value="' + esc(archState.query) + '"/>' +
        '</div>' +
        '<div class="snc-arch-body">' +
          '<div class="snc-arch-grid-pane"><div class="snc-arch-grid" id="sncArchGrid"></div></div>' +
          '<aside class="snc-arch-insp-pane" id="sncArchInspector"></aside>' +
        '</div>' +
      '</div>';

    renderArchiveGrid();
    renderArchiveInspector();
  }

  function openArchiveModal(opts) {
    ensureStyles();
    opts = opts || {};
    if (opts.edition === 'marseille1701' || opts.edition === 'rws1909') archState.edition = opts.edition;
    if (opts.suit) archState.suit = opts.suit;
    if (opts.cardId) {
      var nc = normalizeCard(opts.cardId);
      if (nc && nc.rwsId) archState.selectedId = nc.rwsId;
    }
    archState.open = true;
    var root = ensureArchiveRoot();
    ensureTarot78Script(function () {
      if (!archState.open) return;
      renderArchiveContent();
      global.requestAnimationFrame(function () {
        root.classList.add('is-open');
      });
    });
  }

  function closeArchiveModal() {
    archState.open = false;
    if (archState.rootEl) archState.rootEl.classList.remove('is-open');
  }

  /* =========================================================================
   * 6. 离线 Canvas2D 极简星龛卡绘制（供导出 1080×1520 分享签卡与牌阵图使用）
   * ========================================================================= */
  var _svgImgCache = {};
  function preloadCardSvgImage(cardInput) {
    var c = normalizeCard(cardInput);
    if (!c) return null;
    var cacheKey = c.rwsId + ':' + c.marseilleRoman;
    if (_svgImgCache[cacheKey]) return _svgImgCache[cacheKey];
    var svgStr = getCardSvg(c).replace(/currentColor/g, '#f4f9ff');
    var im = new Image();
    im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgStr);
    _svgImgCache[cacheKey] = im;
    return im;
  }

  function drawCelestialCardOnCanvas(g, cardInput, x, y, cw, ch, opts) {
    opts = opts || {};
    var c = normalizeCard(cardInput);
    if (!c) return;
    var isLight = typeof opts.isLight === 'boolean' ? opts.isLight : false;
    var pid = resolveActivePaletteId();
    var pal = PALETTES[pid] || PALETTES.frost;
    var foilCol = isLight ? pal.foilSurf[1] : pal.foilInner[2];
    var inkCol = isLight ? pal.inkSurf : pal.inkInner;
    var cardFill = isLight ? '#f4f7fc' : '#101624';
    var mandFill = isLight ? '#0c1936' : '#0b1120';

    g.save();
    g.translate(x, y);
    if (opts.rotate90) g.rotate(Math.PI / 2);

    // 外卡底 + 双层细金/冰蓝框
    g.fillStyle = cardFill;
    g.fillRect(-cw / 2, -ch / 2, cw, ch);
    g.strokeStyle = foilCol;
    g.lineWidth = 1.8;
    g.strokeRect(-cw / 2 + 1, -ch / 2 + 1, cw - 2, ch - 2);
    g.globalAlpha = 0.45;
    g.lineWidth = 0.9;
    g.strokeRect(-cw / 2 + 5, -ch / 2 + 5, cw - 10, ch - 10);
    g.globalAlpha = 1;

    // 顶部罗马数字 / 位阶
    g.fillStyle = foilCol;
    g.font = '700 ' + Math.max(9, Math.round(cw * 0.115)) + 'px "Cinzel", Georgia, serif';
    g.textAlign = 'center';
    g.fillText(c.roman, 0, -ch / 2 + Math.max(16, ch * 0.13));

    // 深海星夜杏仁星龛 + 矢量线绘
    var mRx = cw * 0.31;
    var mRy = ch * 0.25;
    var mCy = -ch * 0.02;
    g.save();
    g.beginPath();
    g.ellipse(0, mCy, mRx, mRy, 0, 0, Math.PI * 2);
    g.fillStyle = mandFill;
    g.fill();
    g.strokeStyle = foilCol;
    g.lineWidth = 1.1;
    g.stroke();
    g.clip();
    var svgIm = preloadCardSvgImage(c);
    if (svgIm && svgIm.complete && svgIm.naturalWidth > 0) {
      g.save();
      g.translate(0, mCy);
      if (opts.reversed) g.rotate(Math.PI);
      g.drawImage(svgIm, -mRx * 0.88, -mRy * 0.88, mRx * 1.76, mRy * 1.76);
      g.restore();
    } else {
      g.fillStyle = '#f4f9ff';
      g.font = '600 ' + Math.max(12, Math.round(cw * 0.2)) + 'px Georgia, serif';
      g.fillText('✦', 0, mCy + 6);
    }
    g.restore();

    // 底部中文牌名
    var shortNm = String(c.name || '').split(' · ')[0].trim();
    g.fillStyle = inkCol;
    g.font = '700 ' + Math.max(10, Math.round(cw * 0.12)) + 'px "Noto Serif SC", Georgia, serif';
    g.textAlign = 'center';
    g.fillText(shortNm.slice(0, 6), 0, ch / 2 - Math.max(11, ch * 0.085));
    g.restore();
  }

  /* =========================================================================
   * 7. 统一样式注入（100% 复刻审定样张与图 1 缩略格比例 + 博物馆档案室）
   * ========================================================================= */
  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var css = [
      /* ── 唯一标准 380×610 像素锁定典藏卡（严格对齐 luxury-card-frames.js viewBox="0 0 380 610"） ── */
      '.snc-cc-stage{',
      '  position:relative;width:100%;height:100%;border-radius:inherit;overflow:hidden;',
      '  background:var(--cc-bg);',
      '}',
      '.snc-cc-master{',
      '  position:absolute;top:0;left:0;width:380px;height:610px;',
      '  transform-origin:0 0;transform:scale(var(--cc-scale,1));',
      '  background:var(--cc-bg);color:var(--cc-ink);text-align:center;overflow:hidden;',
      '  -webkit-font-smoothing:antialiased;',
      '}',
      '.snc-cc-foil{position:absolute;inset:0;width:380px;height:610px;pointer-events:none;z-index:2;}',
      '.snc-cc-foil svg{width:380px;height:610px;display:block;}',
      /* Top Suit Tag: 严格锁定 y=22..48 安全区（位于 y=55..75 罗马数字铭牌框正上方，永不碰撞） */
      '.snc-cc-suit-tag{',
      '  position:absolute;top:24px;left:46px;right:46px;height:22px;z-index:4;',
      '  display:flex;align-items:center;justify-content:center;',
      '  font-size:13px;font-weight:600;letter-spacing:.15em;line-height:1;',
      '  color:var(--cc-sub);opacity:.88;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
      '}',
      /* Roman Numeral: 严格像素锁定 y=55..75 (center=65px), x=144..236 铭牌框正中（零错位！） */
      '.snc-cc-roman{',
      '  position:absolute;top:55px;left:144px;width:92px;height:20px;z-index:5;',
      '  display:flex;align-items:center;justify-content:center;',
      '  font-family:"Cinzel","Cormorant Garamond",Georgia,serif;',
      '  font-size:14.5px;font-weight:700;letter-spacing:.14em;line-height:1;',
      '  color:var(--cc-accent);white-space:nowrap;',
      '}',
      '.snc-cc-roman.is-wide{font-size:12px;letter-spacing:.08em;}',
      /* Mandorla: 严格像素锁定 cx=190, cy=199, rx=82, ry=99 -> top:100px, left:108px, 164×198px */
      '.snc-cc-mandorla{',
      '  position:absolute;top:100px;left:108px;width:164px;height:198px;z-index:4;',
      '  border-radius:50%;background:var(--cc-mandorla);color:var(--cc-emblem);',
      '  box-shadow:0 0 0 1.5px color-mix(in srgb,var(--foil-c) 65%,transparent),0 12px 26px rgba(6,12,28,.34),inset 0 0 24px rgba(0,0,0,.68);',
      '  display:flex;align-items:center;justify-content:center;padding:12px;overflow:hidden;',
      '}',
      '.snc-cc-mandorla::before{',
      '  content:"";position:absolute;inset:5px;border-radius:50%;pointer-events:none;',
      '  border:1px solid color-mix(in srgb,var(--foil-d) 40%,transparent);',
      '}',
      '.snc-cc-mandorla-in{width:100%;height:100%;display:flex;align-items:center;justify-content:center;transition:transform .42s cubic-bezier(.22,1,.36,1);}',
      '.snc-cc-master.is-reversed .snc-cc-mandorla-in{transform:rotate(180deg);}',
      '.snc-cc-mandorla svg{width:100%;height:100%;display:block;filter:drop-shadow(0 0 5px color-mix(in srgb,var(--foil-c) 45%,transparent));}',
      /* Lower Sanctuary: 严格像素锁定 y=332..534（位于 y=543 底分隔线正上方） */
      '.snc-cc-foot{',
      '  position:absolute;top:334px;left:36px;right:36px;height:196px;z-index:4;',
      '  display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;',
      '}',
      '.snc-cc-name{',
      '  font-family:"Noto Serif SC","Songti SC",Georgia,serif;',
      '  font-size:29px;font-weight:700;letter-spacing:.12em;line-height:1.2;',
      '  max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      '}',
      '.snc-cc-en{',
      '  font-family:"Cormorant Garamond",Georgia,serif;font-style:italic;',
      '  font-size:18px;letter-spacing:.06em;color:var(--cc-sub);line-height:1.2;',
      '  max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      '}',
      '.snc-cc-badge{',
      '  margin-top:4px;padding:4px 18px;border-radius:999px;',
      '  font-size:15.5px;font-weight:600;letter-spacing:.1em;line-height:1.3;',
      '  border:1.3px solid color-mix(in srgb,var(--cc-accent) 44%,transparent);',
      '  background:color-mix(in srgb,var(--cc-accent) 10%,transparent);color:var(--cc-accent);',
      '  max-width:94%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;',
      '}',
      '.snc-cc-badge.is-rev{',
      '  border-color:rgba(168,72,56,.48);background:rgba(168,72,56,.11);color:#a84434;',
      '}',
      '.snc-cc-master.is-dark .snc-cc-badge.is-rev{color:#f4aba0;border-color:rgba(244,171,160,.45);background:rgba(168,72,56,.22);}',
      /* 五牌/凯尔特小尺寸牌槽适度加粗字重与字号，在严格保持标准版式不变前提下提高微缩清晰度 */
      '.snc-cc-stage.is-slot-boost .snc-cc-suit-tag{font-size:15px;}',
      '.snc-cc-stage.is-slot-boost .snc-cc-roman{font-size:16px;}',
      '.snc-cc-stage.is-slot-boost .snc-cc-roman.is-wide{font-size:13.5px;letter-spacing:.06em;}',
      '.snc-cc-stage.is-slot-boost .snc-cc-foot{gap:9px;}',
      '.snc-cc-stage.is-slot-boost .snc-cc-name{font-size:38px;letter-spacing:.08em;}',
      '.snc-cc-stage.is-slot-boost .snc-cc-en{font-size:21px;}',
      '.snc-cc-stage.is-slot-boost .snc-cc-badge{font-size:19px;padding:5px 20px;border-width:1.8px;}',
      /* 凯尔特 2 号横越牌宿主（精确 90° 横置，保留完整 380×610 标准卡面！） */
      '.snc-mcard-slot.is-cross .snc-cc-mini-cross-host{',
      '  position:absolute;left:50%;top:50%;width:73px;height:118px;--cc-scale:0.1921;',
      '  transform:translate(-50%,-50%) rotate(90deg);',
      '}',
      '.snc-ritual-body.is-spread-done .snc-cc-cross .snc-mcard-slot.is-cross .snc-cc-mini-cross-host{',
      '  width:86px;height:138px;--cc-scale:0.2263;',
      '}',
      '.snc-ts-mini.is-cross .snc-cc-mini-cross-host{',
      '  position:absolute;left:50%;top:50%;width:34px;height:54.5px;--cc-scale:0.0895;',
      '  transform:translate(-50%,-50%) rotate(90deg);',
      '}',

      /* ── Entry A · 牌内即时古版原画考据视图（横排陈列：左古画框 + 右策展铭牌，全览一屏零裁切） ── */
      '.snc-cur-wrap{display:flex;flex-direction:column;gap:8px;padding:0;}',
      '.snc-cur-sw{display:grid;grid-template-columns:1fr 1fr;gap:5px;padding:3px;border-radius:10px;background:color-mix(in srgb,var(--ora-ink-accent,#326ca8) 9%,transparent);border:1px solid color-mix(in srgb,var(--ora-ink-accent,#326ca8) 20%,transparent);}',
      '.snc-cur-sw-btn{appearance:none;border:0;background:transparent;color:inherit;opacity:.76;padding:5px 6px;border-radius:7px;font-size:11px;font-weight:600;cursor:pointer;transition:all .18s ease;}',
      '.snc-cur-sw-btn:hover{opacity:1;}',
      '.snc-cur-sw-btn.is-on{opacity:1;background:var(--ora-btn-bg,#192130);color:var(--ora-btn-fg,#fff);box-shadow:0 3px 10px rgba(0,0,0,.18);}',
      '.snc-cur-frame-stage{display:grid;grid-template-columns:104px minmax(0,1fr);align-items:center;gap:11px;padding:9px 10px;border-radius:12px;background:rgba(12,16,26,.055);border:1px solid color-mix(in srgb,var(--ora-ink-accent,#326ca8) 22%,transparent);}',
      '.snc-ora-panel[data-realm="inner"] .snc-cur-frame-stage{background:rgba(255,255,255,.035);}',
      '.snc-cur-mat{padding:5px;border-radius:9px;background:linear-gradient(160deg,#1a1714 0%,#0f0d0b 100%);border:1.4px solid rgba(212,180,120,.54);box-shadow:0 8px 20px rgba(0,0,0,.24);display:flex;align-items:center;justify-content:center;}',
      '.snc-cur-img{display:block;width:92px;height:156px;object-fit:contain;border-radius:4px;background:#120f0c;}',
      '.snc-cur-img.is-rev{transform:rotate(180deg);}',
      '.snc-cur-plaque{width:100%;text-align:left;display:flex;flex-direction:column;gap:5px;min-width:0;}',
      '.snc-cur-plaque-top{display:flex;align-items:center;flex-wrap:wrap;gap:6px;font-size:9.8px;font-weight:700;letter-spacing:.1em;color:var(--ora-ink-accent,#326ca8);}',
      '.snc-cur-ed{font-size:12px;font-weight:700;line-height:1.38;}',
      '.snc-cur-artist{font-size:10.5px;opacity:.76;line-height:1.4;}',
      '.snc-cur-note{font-size:11px;line-height:1.56;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--ora-ink-accent,#326ca8) 7%,transparent);border:1px solid color-mix(in srgb,var(--ora-ink-accent,#326ca8) 18%,transparent);opacity:.92;}',
      '.snc-cur-open-all{appearance:none;width:100%;padding:8px 10px;border-radius:9px;border:1px solid color-mix(in srgb,var(--ora-ink-accent,#326ca8) 38%,transparent);background:color-mix(in srgb,var(--ora-ink-accent,#326ca8) 11%,transparent);color:var(--ora-ink-accent,#326ca8);font-size:11.5px;font-weight:600;cursor:pointer;transition:all .18s ease;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}',
      '.snc-cur-open-all:hover{background:var(--ora-btn-bg,#192130);color:var(--ora-btn-fg,#fff);border-color:transparent;}',

      /* ── Entry B · 塔罗历史典籍档案室（156 帧博物馆图鉴 + 双联对照台） ── */
      '.snc-arch-root{',
      '  position:fixed;inset:0;z-index:100040;display:flex;align-items:center;justify-content:center;padding:18px;',
      '  background:rgba(10,14,24,.72);backdrop-filter:blur(20px) saturate(165%);-webkit-backdrop-filter:blur(20px) saturate(165%);',
      '  opacity:0;pointer-events:none;transition:opacity .26s ease;',
      '  font-family:"PingFang SC","Microsoft YaHei","Noto Serif SC",system-ui,sans-serif;',
      '}',
      '.snc-arch-root[data-theme-mode="light"]{background:rgba(218,225,236,.72);}',
      '.snc-arch-root.is-open{opacity:1;pointer-events:auto;}',
      '.snc-arch-shell{',
      '  width:min(1260px,96vw);height:min(90vh,840px);border-radius:18px;overflow:hidden;',
      '  display:flex;flex-direction:column;background:var(--cc-bg);color:var(--cc-ink);',
      '  border:1px solid color-mix(in srgb,var(--foil-b) 36%,transparent);',
      '  box-shadow:0 28px 80px rgba(0,0,0,.44);',
      '}',
      '.snc-arch-header{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px;padding:13px 20px;border-bottom:1px solid color-mix(in srgb,var(--foil-b) 20%,transparent);}',
      '.snc-arch-tag{font-size:12px;font-weight:700;letter-spacing:.08em;color:var(--cc-accent);}',
      '.snc-arch-ed-tabs{display:inline-flex;gap:4px;padding:3px;border-radius:10px;background:color-mix(in srgb,var(--cc-accent) 10%,transparent);border:1px solid color-mix(in srgb,var(--cc-accent) 22%,transparent);}',
      '.snc-arch-ed-tab{appearance:none;border:0;background:transparent;color:var(--cc-sub);padding:6px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;transition:all .18s ease;}',
      '.snc-arch-ed-tab.is-on{background:var(--cc-ink);color:var(--cc-emblem);}',
      '.snc-arch-root[data-theme-mode="dark"] .snc-arch-ed-tab.is-on{background:var(--foil-c);color:#0b0f19;}',
      '.snc-arch-close{justify-self:end;appearance:none;width:32px;height:32px;border-radius:8px;border:1px solid color-mix(in srgb,var(--cc-accent) 26%,transparent);background:transparent;color:var(--cc-ink);font-size:18px;cursor:pointer;display:grid;place-items:center;}',
      '.snc-arch-close:hover{background:color-mix(in srgb,var(--cc-accent) 14%,transparent);}',
      '.snc-arch-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px 20px;border-bottom:1px solid color-mix(in srgb,var(--foil-b) 14%,transparent);flex-wrap:wrap;}',
      '.snc-arch-suits{display:flex;gap:6px;flex-wrap:wrap;}',
      '.snc-arch-suit{appearance:none;padding:5px 11px;border-radius:8px;border:1px solid color-mix(in srgb,var(--cc-accent) 22%,transparent);background:transparent;color:var(--cc-sub);font-size:11.5px;font-weight:600;cursor:pointer;}',
      '.snc-arch-suit.is-on{background:color-mix(in srgb,var(--cc-accent) 16%,transparent);border-color:var(--cc-accent);color:var(--cc-accent);}',
      '.snc-arch-search{height:30px;width:220px;padding:0 10px;border-radius:8px;border:1px solid color-mix(in srgb,var(--cc-accent) 28%,transparent);background:rgba(255,255,255,.55);color:var(--cc-ink);font-size:12px;outline:none;}',
      '.snc-arch-root[data-theme-mode="dark"] .snc-arch-search{background:rgba(255,255,255,.07);}',
      '.snc-arch-body{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(430px,.92fr);}',
      '.snc-arch-grid-pane{overflow-y:auto;padding:14px 16px;border-right:1px solid color-mix(in srgb,var(--foil-b) 18%,transparent);}',
      '.snc-arch-grid-pane::-webkit-scrollbar{width:4px;}',
      '.snc-arch-grid-pane::-webkit-scrollbar-thumb{background:color-mix(in srgb,var(--cc-accent) 32%,transparent);border-radius:99px;}',
      '.snc-arch-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:11px;}',
      '.snc-arch-item{appearance:none;border:1px solid color-mix(in srgb,var(--foil-b) 20%,transparent);border-radius:10px;padding:6px 5px 6px;background:rgba(255,255,255,.38);color:var(--cc-ink);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:5px;transition:all .16s ease;}',
      '.snc-arch-root[data-theme-mode="dark"] .snc-arch-item{background:rgba(255,255,255,.04);}',
      '.snc-arch-item:hover{transform:translateY(-2px);border-color:var(--cc-accent);}',
      '.snc-arch-item.is-on{border-color:var(--cc-accent);box-shadow:0 0 0 2px color-mix(in srgb,var(--cc-accent) 30%,transparent);background:color-mix(in srgb,var(--cc-accent) 12%,transparent);}',
      '.snc-arch-thumb{position:relative;width:74px;height:124px;border-radius:6px;overflow:hidden;background:#14110e;}',
      '.snc-arch-thumb img{width:100%;height:100%;object-fit:cover;display:block;}',
      '.snc-arch-num{position:absolute;top:3px;left:3px;padding:1px 4px;border-radius:4px;font-size:9px;font-weight:700;background:rgba(12,16,28,.86);color:#f4e3be;}',
      '.snc-arch-lbl{font-size:11px;font-weight:600;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
      '.snc-arch-insp-pane{overflow-y:auto;padding:16px 20px;display:flex;flex-direction:column;gap:14px;}',
      '.snc-arch-insp-hd{display:flex;align-items:center;justify-content:space-between;gap:10px;}',
      '.snc-arch-insp-kicker{font-size:10px;font-weight:700;letter-spacing:.14em;color:var(--cc-accent);margin-bottom:2px;}',
      '.snc-arch-insp-title{font-size:17px;font-weight:700;letter-spacing:.04em;}',
      '.snc-arch-insp-title span{font-size:12px;font-weight:400;color:var(--cc-sub);margin-left:6px;font-style:italic;}',
      '.snc-arch-swap-btn{appearance:none;padding:6px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--cc-accent) 36%,transparent);background:color-mix(in srgb,var(--cc-accent) 10%,transparent);color:var(--cc-accent);font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap;}',
      '.snc-arch-swap-btn:hover{background:var(--cc-accent);color:#fff;}',
      '.snc-arch-dual{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start;justify-items:center;}',
      '.snc-arch-col{display:flex;flex-direction:column;align-items:center;gap:7px;width:100%;}',
      '.snc-arch-col-cap{font-size:11px;font-weight:600;letter-spacing:.08em;color:var(--cc-sub);}',
      '.snc-arch-card-slot{width:206px;height:330.7px;--cc-scale:0.5421;border-radius:12px;box-shadow:0 16px 36px rgba(0,0,0,.24);overflow:hidden;}',
      '.snc-arch-plate-slot{width:206px;height:330px;padding:10px;border-radius:12px;background:linear-gradient(160deg,#1b1713 0%,#0e0c09 100%);border:1.5px solid rgba(212,180,120,.54);box-shadow:0 16px 36px rgba(0,0,0,.32);display:flex;align-items:center;justify-content:center;}',
      '.snc-arch-plate-slot img{width:100%;height:100%;object-fit:contain;border-radius:5px;}',
      '.snc-arch-meta-card{padding:12px 14px;border-radius:12px;background:color-mix(in srgb,var(--cc-accent) 7%,transparent);border:1px solid color-mix(in srgb,var(--cc-accent) 18%,transparent);display:flex;flex-direction:column;gap:7px;font-size:12px;line-height:1.62;}',
      '.snc-arch-edline{font-size:11.5px;color:var(--cc-sub);}',
      '.snc-arch-edline b{color:var(--cc-ink);}',
      '.snc-arch-meanline{padding-top:6px;border-top:1px dashed color-mix(in srgb,var(--cc-accent) 22%,transparent);}',
      '.snc-arch-empty{grid-column:1 / -1;text-align:center;padding:48px 16px;color:var(--cc-sub);font-size:13px;}',
      '@media (max-width:940px){.snc-arch-body{grid-template-columns:1fr;}.snc-arch-grid-pane{max-height:280px;border-right:0;border-bottom:1px solid color-mix(in srgb,var(--foil-b) 18%,transparent);}}'
    ].join('\n');

    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = css;
    document.head.appendChild(st);
  }

  global.SNC_TAROT_CELESTIAL = {
    PALETTES: PALETTES,
    getRitualThemeTokens: getRitualThemeTokens,
    normalizeCard: normalizeCard,
    getCardSvg: getCardSvg,
    renderMinorArcanaSvg: renderMinorArcanaSvg,
    renderFullCollectorCardHtml: renderFullCollectorCardHtml,
    renderMiniCollectorCardHtml: renderMiniCollectorCardHtml,
    getHistoricalPlates: getHistoricalPlates,
    renderCuratorPanelHtml: renderCuratorPanelHtml,
    openArchiveModal: openArchiveModal,
    closeArchiveModal: closeArchiveModal,
    preloadCardSvgImage: preloadCardSvgImage,
    drawCelestialCardOnCanvas: drawCelestialCardOnCanvas,
    ensureStyles: ensureStyles
  };
})(typeof window !== 'undefined' ? window : globalThis);
