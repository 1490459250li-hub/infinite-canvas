/* ==========================================================================
 * oracle-yijing-engine.js — Stage B 纯离线易学核心算核
 * 1. 五卦位运算：本卦 / 之卦(变卦) / 互卦 / 错卦 / 综卦
 * 2. 京房八宫十六变（世应/宫属/五行）+ 浑天甲子纳支 + 六亲 + 六神 + 旬空 + 伏神 + 朱熹动爻断法
 * 3. 梅花易数：时间起卦 / 数字报数 / 汉字灵词起卦 + 本互变三联 + 体用生克 + 月建旺相休囚死
 * 4. 每日一签（确定性日期种子 + 连续打卡 Streak + 与星盘 31 日锚点联动）
 * Policy : 100% Pure Offline · MITNC-1.0 Clean-Room Implementation
 * Depends: window.SNC_YIJING_64_DATA, optional window.Solar (lunar.min.js)
 * Global : window.SNC_YIJING_ENGINE
 * ========================================================================== */
(function (global) {
  'use strict';

  var LS_DAILY = 'snc.oracle.daily.v1';

  /* ── 基础五行生克表 ─────────────────────────────────────────────────────── */
  // 五行序：木(0) 生 火(1) 生 土(2) 生 金(3) 生 水(4) 生 木(0)
  // 五行克：木(0) 克 土(2) 克 水(4) 克 火(1) 克 金(3) 克 木(0)
  var ELEMENTS = ['木', '火', '土', '金', '水'];
  var ELEMENT_EN = { '木': 'Wood', '火': 'Fire', '土': 'Earth', '金': 'Metal', '水': 'Water' };
  var ELEMENT_IDX = { '木': 0, '火': 1, '土': 2, '金': 3, '水': 4 };

  // 返回 elemB 相对 elemA 的五行生克关系
  function compareElements(selfEl, otherEl) {
    var a = ELEMENT_IDX[selfEl], b = ELEMENT_IDX[otherEl];
    if (a == null || b == null) return 'same';
    if (a === b) return 'same';           // 比和（同我）
    if ((b + 1) % 5 === a) return 'genMe'; // 生我
    if ((a + 1) % 5 === b) return 'meGen'; // 我生
    if ((a + 2) % 5 === b) return 'meCtrl';// 我克
    return 'ctrlMe';                       // 克我
  }

  /* ── 先天八卦元表（1乾 2兑 3离 4震 5巽 6坎 7艮 8坤） ──────────────────── */
  // bits 自下而上 [初, 中, 上]
  var XIANTIAN = [
    null,
    { num: 1, name: '乾', en: 'Qian (Heaven)',   symbol: '☰', element: '金', bits: [1, 1, 1], binKey: '111' },
    { num: 2, name: '兑', en: 'Dui (Lake)',      symbol: '☱', element: '金', bits: [1, 1, 0], binKey: '110' },
    { num: 3, name: '离', en: 'Li (Fire)',       symbol: '☲', element: '火', bits: [1, 0, 1], binKey: '101' },
    { num: 4, name: '震', en: 'Zhen (Thunder)',  symbol: '☳', element: '木', bits: [1, 0, 0], binKey: '100' },
    { num: 5, name: '巽', en: 'Xun (Wind)',      symbol: '☴', element: '木', bits: [0, 1, 1], binKey: '011' },
    { num: 6, name: '坎', en: 'Kan (Water)',     symbol: '☵', element: '水', bits: [0, 1, 0], binKey: '010' },
    { num: 7, name: '艮', en: 'Gen (Mountain)',  symbol: '☶', element: '土', bits: [0, 0, 1], binKey: '001' },
    { num: 8, name: '坤', en: 'Kun (Earth)',     symbol: '☷', element: '土', bits: [0, 0, 0], binKey: '000' }
  ];

  var TRIGRAM_BY_BIN = Object.create(null);
  var TRIGRAM_BY_NAME = Object.create(null);
  for (var ti = 1; ti <= 8; ti++) {
    TRIGRAM_BY_BIN[XIANTIAN[ti].binKey] = XIANTIAN[ti];
    TRIGRAM_BY_NAME[XIANTIAN[ti].name] = XIANTIAN[ti];
  }

  /* ── 浑天甲子纳甲地支与天干表 ──────────────────────────────────────────── */
  // 阳卦顺行隔位：乾震(子寅辰/午申戌)、坎(寅辰午/申戌子)、艮(辰午申/戌子寅)
  // 阴卦逆行隔位：坤(未巳卯/丑亥酉)、巽(丑亥酉/未巳卯)、离(卯丑亥/酉未巳)、兑(巳卯丑/亥酉未)
  var NAJIA_TABLE = {
    '乾': { innerB: ['子', '寅', '辰'], outerB: ['午', '申', '戌'], innerS: '甲', outerS: '壬' },
    '震': { innerB: ['子', '寅', '辰'], outerB: ['午', '申', '戌'], innerS: '庚', outerS: '庚' },
    '坎': { innerB: ['寅', '辰', '午'], outerB: ['申', '戌', '子'], innerS: '戊', outerS: '戊' },
    '艮': { innerB: ['辰', '午', '申'], outerB: ['戌', '子', '寅'], innerS: '丙', outerS: '丙' },
    '坤': { innerB: ['未', '巳', '卯'], outerB: ['丑', '亥', '酉'], innerS: '乙', outerS: '癸' },
    '巽': { innerB: ['丑', '亥', '酉'], outerB: ['未', '巳', '卯'], innerS: '辛', outerS: '辛' },
    '离': { innerB: ['卯', '丑', '亥'], outerB: ['酉', '未', '巳'], innerS: '己', outerS: '己' },
    '兑': { innerB: ['巳', '卯', '丑'], outerB: ['亥', '酉', '未'], innerS: '丁', outerS: '丁' }
  };

  var BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];

  var BRANCH_ELEMENT = {
    '子': '水', '丑': '土', '寅': '木', '卯': '木', '辰': '土', '巳': '火',
    '午': '火', '未': '土', '申': '金', '酉': '金', '戌': '土', '亥': '水'
  };
  var BRANCH_CLASH = {
    '子': '午', '午': '子', '丑': '未', '未': '丑', '寅': '申', '申': '寅',
    '卯': '酉', '酉': '卯', '辰': '戌', '戌': '辰', '巳': '亥', '亥': '巳'
  };
  // 进神 / 退神（动爻化同五行相邻地支）
  var ADVANCE_MAP = { '亥': '子', '寅': '卯', '巳': '午', '申': '酉', '丑': '辰', '辰': '未', '未': '戌', '戌': '丑' };
  var RETREAT_MAP = { '子': '亥', '卯': '寅', '午': '巳', '酉': '申', '辰': '丑', '未': '辰', '戌': '未', '丑': '戌' };

  /* ── 京房八宫十六变数学完备表（64 卦全覆盖，100% 离线推演） ──────────────── */
  // 每宫 8 卦：0本宫(世6应3), 1一世(世1应4), 2二世(世2应5), 3三世(世3应6),
  //           4四世(世4应1), 5五世(世5应2), 6游魂(世4应1), 7归魂(世3应6)
  var GEN_META = [
    { gen: 0, label: '本宫', en: 'Root Palace', shi: 5, ying: 2 },
    { gen: 1, label: '一世', en: '1st Gen',     shi: 0, ying: 3 },
    { gen: 2, label: '二世', en: '2nd Gen',     shi: 1, ying: 4 },
    { gen: 3, label: '三世', en: '3rd Gen',     shi: 2, ying: 5 },
    { gen: 4, label: '四世', en: '4th Gen',     shi: 3, ying: 0 },
    { gen: 5, label: '五世', en: '5th Gen',     shi: 4, ying: 1 },
    { gen: 6, label: '游魂', en: 'Wandering',   shi: 3, ying: 0 },
    { gen: 7, label: '归魂', en: 'Returning',   shi: 2, ying: 5 }
  ];

  var PALACE_MAP = Object.create(null);
  (function buildPalaceTable() {
    for (var p = 1; p <= 8; p++) {
      var tg = XIANTIAN[p];
      var base = tg.bits.concat(tg.bits); // 纯卦 6 位
      var seq = [
        base.slice(),                                                                  // 0 本宫
        [base[0]^1, base[1],   base[2],   base[3],   base[4],   base[5]],              // 1 一世
        [base[0]^1, base[1]^1, base[2],   base[3],   base[4],   base[5]],              // 2 二世
        [base[0]^1, base[1]^1, base[2]^1, base[3],   base[4],   base[5]],              // 3 三世
        [base[0]^1, base[1]^1, base[2]^1, base[3]^1, base[4],   base[5]],              // 4 四世
        [base[0]^1, base[1]^1, base[2]^1, base[3]^1, base[4]^1, base[5]],              // 5 五世
        [base[0]^1, base[1]^1, base[2]^1, base[3],   base[4]^1, base[5]],              // 6 游魂（五世退翻四爻）
        [base[0],   base[1],   base[2],   base[3],   base[4]^1, base[5]]               // 7 归魂（游魂内卦归本宫）
      ];
      for (var g = 0; g < 8; g++) {
        var key = seq[g].join('');
        PALACE_MAP[key] = {
          palaceName: tg.name + '宫',
          palaceTrigram: tg.name,
          palaceElement: tg.element,
          palaceBits: base.slice(),
          gen: g,
          genLabel: GEN_META[g].label,
          genEn: GEN_META[g].en,
          shiIdx: GEN_META[g].shi,   // 0..5
          yingIdx: GEN_META[g].ying  // 0..5
        };
      }
    }
  })();

  /* ── 六亲 & 六神 ──────────────────────────────────────────────────────── */
  var REL_MAP = {
    genMe:  { zh: '父母', short: '父', en: 'Parents' },
    same:   { zh: '兄弟', short: '兄', en: 'Siblings' },
    meGen:  { zh: '子孙', short: '孙', en: 'Offspring' },
    meCtrl: { zh: '妻财', short: '财', en: 'Wealth' },
    ctrlMe: { zh: '官鬼', short: '官', en: 'Official' }
  };

  var SIX_SPIRITS_BASE = [
    { zh: '青龙', en: 'Azure Dragon' },
    { zh: '朱雀', en: 'Vermilion Bird' },
    { zh: '勾陈', en: 'Hook Chen' },
    { zh: '腾蛇', en: 'Soaring Snake' },
    { zh: '白虎', en: 'White Tiger' },
    { zh: '玄武', en: 'Black Tortoise' }
  ];

  // 日干起六神起始索引（甲乙0青龙、丙丁1朱雀、戊2勾陈、己3腾蛇、庚辛4白虎、壬癸5玄武）
  var STEM_SPIRIT_START = {
    '甲': 0, '乙': 0, '丙': 1, '丁': 1, '戊': 2,
    '己': 3, '庚': 4, '辛': 4, '壬': 5, '癸': 5
  };

  function getSixSpirits(dayStem) {
    var start = STEM_SPIRIT_START[dayStem];
    if (start == null) start = 0;
    var out = [];
    for (var i = 0; i < 6; i++) {
      out.push(SIX_SPIRITS_BASE[(start + i) % 6]);
    }
    return out;
  }

  /* ── 工具：64 卦查询（支持多语） ──────────────────────────────────────── */
  function lookupHexByBits(bits, lang) {
    var key = Array.isArray(bits) ? bits.join('') : String(bits || '');
    var yj = global.SNC_YIJING_64_DATA;
    if (!yj || !yj.BY_KEY) return null;
    var base = yj.BY_KEY[key];
    if (!base) return null;
    if (lang && !/^zh-cn$/i.test(lang) && typeof yj.forLang === 'function') {
      try {
        var locList = yj.forLang(lang);
        if (locList && locList[base.num - 1]) {
          return Object.assign({}, base, locList[base.num - 1]);
        }
      } catch (_) {}
    }
    return base;
  }

  /* ── 工具：农历/干支/旬空读取（优先 lunar.min.js，兜底简化历算） ──────── */
  function resolveSolarLib() {
    if (global.Solar && typeof global.Solar.fromYmdHms === 'function') return global.Solar;
    try {
      if (global.parent && global.parent !== global && global.parent.Solar) return global.parent.Solar;
    } catch (_) {}
    return null;
  }

  function calcXunKongFromGZ(dayGZ) {
    if (!dayGZ || dayGZ.length < 2) return '';
    var sIdx = STEMS.indexOf(dayGZ[0]);
    var bIdx = BRANCHES.indexOf(dayGZ[1]);
    if (sIdx < 0 || bIdx < 0) return '';
    var xunStartB = ((bIdx - sIdx) % 12 + 12) % 12;
    return BRANCHES[(xunStartB + 10) % 12] + BRANCHES[(xunStartB + 11) % 12];
  }

  function getTimeContext(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var SolarLib = resolveSolarLib();
    var hourBranchIdx = Math.floor(((d.getHours() + 1) % 24) / 2); // 0=子..11=亥
    var ctx = {
      date: d,
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
      yearGZ: '',
      monthGZ: '',
      dayGZ: '',
      timeGZ: '',
      dayStem: '甲',
      dayBranch: '子',
      monthBranch: BRANCHES[(d.getMonth() + 1) % 12],
      yearBranchNum: ((d.getFullYear() - 4) % 12 + 12) % 12 + 1,
      lunarMonthAbs: d.getMonth() + 1,
      lunarDay: d.getDate(),
      hourBranchNum: hourBranchIdx + 1,
      hourBranch: BRANCHES[hourBranchIdx],
      xunKong: '',
      lunarLabel: ''
    };
    if (!SolarLib) {
      ctx.xunKong = '戌亥';
      return ctx;
    }
    try {
      var sol = SolarLib.fromYmdHms(d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
      var lun = sol.getLunar();
      var ec = lun.getEightChar ? lun.getEightChar() : null;
      ctx.yearGZ = (ec && ec.getYear) ? ec.getYear() : lun.getYearInGanZhi();
      ctx.lunarYearGZ = lun.getYearInGanZhi ? lun.getYearInGanZhi() : ctx.yearGZ;
      ctx.monthGZ = (ec && ec.getMonth) ? ec.getMonth() : lun.getMonthInGanZhi();
      ctx.dayGZ = (ec && ec.getDay) ? ec.getDay() : lun.getDayInGanZhi();
      ctx.timeGZ = (ec && ec.getTime) ? ec.getTime() : lun.getTimeInGanZhi();
      ctx.dayStem = ctx.dayGZ.charAt(0) || '甲';
      ctx.dayBranch = ctx.dayGZ.charAt(1) || '子';
      ctx.monthBranch = ctx.monthGZ.charAt(1) || ctx.monthBranch;
      var yb = lun.getYearZhi ? lun.getYearZhi() : ctx.yearGZ.charAt(1);
      var ybIdx = BRANCHES.indexOf(yb);
      if (ybIdx >= 0) ctx.yearBranchNum = ybIdx + 1;
      ctx.lunarMonthAbs = Math.abs(lun.getMonth());
      ctx.lunarDay = lun.getDay();
      var tb = ctx.timeGZ.charAt(1) || ctx.hourBranch;
      var tbIdx = BRANCHES.indexOf(tb);
      if (tbIdx >= 0) { ctx.hourBranchNum = tbIdx + 1; ctx.hourBranch = tb; }
      ctx.xunKong = (lun.getDayXunKong && lun.getDayXunKong()) || calcXunKongFromGZ(ctx.dayGZ);
      ctx.lunarLabel = (lun.getMonth() < 0 ? '闰' : '') + lun.getMonthInChinese() + '月' + lun.getDayInChinese();
    } catch (_) {}
    return ctx;
  }

  /* ── 1. 五卦位运算：本 / 之 / 互 / 错 / 综 ────────────────────────────── */
  function computeFiveHexagrams(bits, movingIndices, lang) {
    var b = (Array.isArray(bits) && bits.length === 6)
      ? bits.map(function (x) { return x ? 1 : 0; })
      : [1, 1, 1, 1, 1, 1];
    var mvSet = Object.create(null);
    var mv = [];
    if (Array.isArray(movingIndices)) {
      movingIndices.forEach(function (idx) {
        var n = Number(idx);
        if (n >= 0 && n <= 5 && !mvSet[n]) {
          mvSet[n] = true;
          mv.push(n);
        }
      });
      mv.sort(function (a, c) { return a - c; });
    }

    var zhiBits = b.map(function (bit, idx) { return mvSet[idx] ? (bit ^ 1) : bit; });
    var huBits = [b[1], b[2], b[3], b[2], b[3], b[4]];
    var cuoBits = b.map(function (bit) { return bit ^ 1; });
    var zongBits = b.slice().reverse();

    return {
      movingIndices: mv,
      hasChange: mv.length > 0,
      benBits: b,
      zhiBits: zhiBits,
      huBits: huBits,
      cuoBits: cuoBits,
      zongBits: zongBits,
      ben: lookupHexByBits(b, lang),
      zhi: mv.length > 0 ? lookupHexByBits(zhiBits, lang) : null,
      hu: lookupHexByBits(huBits, lang),
      cuo: lookupHexByBits(cuoBits, lang),
      zong: lookupHexByBits(zongBits, lang)
    };
  }

  /* ── 为任意 6 位卦装纳支、纳干、六亲（相对指定本宫五行） ──────────────── */
  function mountNajiaLines(bits, palaceElement) {
    var lowBin = '' + bits[0] + bits[1] + bits[2];
    var upBin = '' + bits[3] + bits[4] + bits[5];
    var lowTg = TRIGRAM_BY_BIN[lowBin];
    var upTg = TRIGRAM_BY_BIN[upBin];
    var lowNj = NAJIA_TABLE[lowTg.name];
    var upNj = NAJIA_TABLE[upTg.name];
    var out = [];
    for (var i = 0; i < 6; i++) {
      var isUpper = i >= 3;
      var branch = isUpper ? upNj.outerB[i - 3] : lowNj.innerB[i];
      var stem = isUpper ? upNj.outerS : lowNj.innerS;
      var el = BRANCH_ELEMENT[branch];
      var relKey = compareElements(palaceElement, el);
      var rel = REL_MAP[relKey];
      out.push({
        index: i,
        bit: bits[i],
        trigram: isUpper ? upTg.name : lowTg.name,
        stem: stem,
        branch: branch,
        element: el,
        relationKey: relKey,
        relation: rel.zh,
        relationShort: rel.short,
        relationEn: rel.en
      });
    }
    return out;
  }

  /* ── 朱熹《易学启蒙》用爻断法指南 ─────────────────────────────────────── */
  function zhuxiRule(five) {
    var mv = five.movingIndices;
    var cnt = mv.length;
    var ben = five.ben;
    var zhi = five.zhi;
    var staticIdx = [0, 1, 2, 3, 4, 5].filter(function (i) { return mv.indexOf(i) < 0; });
    var posName = ['初爻', '二爻', '三爻', '四爻', '五爻', '上爻'];

    if (cnt === 0) {
      return {
        count: 0, focusTarget: 'ben', highlightLines: [],
        ruleZh: '六爻安静无动，依朱熹断法专观本卦卦辞。',
        ruleEn: 'No moving lines — focus on the main hexagram judgment.',
        focusTexts: ben ? [ben.judgmentCn] : []
      };
    }
    if (cnt === 1) {
      var i1 = mv[0];
      return {
        count: 1, focusTarget: 'ben', highlightLines: [i1],
        ruleZh: '一爻独动，以本卦' + posName[i1] + '爻辞为主断，兼参之卦大势。',
        ruleEn: 'Single moving line (' + (i1 + 1) + ') — read its line text as primary.',
        focusTexts: (ben && ben.yaoLines && ben.yaoLines[i1]) ? [ben.yaoLines[i1]] : []
      };
    }
    if (cnt === 2) {
      var hi = mv[1], lo = mv[0];
      return {
        count: 2, focusTarget: 'ben', highlightLines: [lo, hi],
        ruleZh: '二爻同动，兼观本卦' + posName[lo] + '、' + posName[hi] + '，以上位' + posName[hi] + '为主。',
        ruleEn: 'Two moving lines — read both, giving greater weight to the upper line (' + (hi + 1) + ').',
        focusTexts: (ben && ben.yaoLines) ? [ben.yaoLines[hi], ben.yaoLines[lo]].filter(Boolean) : []
      };
    }
    if (cnt === 3) {
      return {
        count: 3, focusTarget: 'both', highlightLines: mv.slice(),
        ruleZh: '三爻变动，贞悔并观：以本卦卦辞为现况（贞），之卦卦辞为趋向（悔）。',
        ruleEn: 'Three moving lines — read both main (present) and changed (outcome) judgments.',
        focusTexts: [ben && ben.judgmentCn, zhi && zhi.judgmentCn].filter(Boolean)
      };
    }
    if (cnt === 4) {
      var sLo = staticIdx[0], sHi = staticIdx[1];
      return {
        count: 4, focusTarget: 'zhi', highlightLines: [sLo, sHi],
        ruleZh: '四爻俱动，转观之卦二静爻（' + posName[sLo] + '、' + posName[sHi] + '），以下位静爻为主。',
        ruleEn: 'Four moving lines — inspect the two still lines of the changed hexagram, focusing on the lower (' + (sLo + 1) + ').',
        focusTexts: (zhi && zhi.yaoLines) ? [zhi.yaoLines[sLo], zhi.yaoLines[sHi]].filter(Boolean) : []
      };
    }
    if (cnt === 5) {
      var sOnly = staticIdx[0];
      return {
        count: 5, focusTarget: 'zhi', highlightLines: [sOnly],
        ruleZh: '五爻皆动，专以之卦唯一静爻（' + posName[sOnly] + '）爻辞断之。',
        ruleEn: 'Five moving lines — read the single still line (' + (sOnly + 1) + ') of the changed hexagram.',
        focusTexts: (zhi && zhi.yaoLines && zhi.yaoLines[sOnly]) ? [zhi.yaoLines[sOnly]] : []
      };
    }
    // 6 动
    var isQian = five.benBits.join('') === '111111';
    var isKun = five.benBits.join('') === '000000';
    return {
      count: 6, focusTarget: 'zhi', highlightLines: [],
      ruleZh: isQian
        ? '六爻全动（乾卦），观「用九：见群龙无首，吉」并参坤卦大势。'
        : (isKun ? '六爻全动（坤卦），观「用六：利永贞」并参乾卦大势。' : '六爻全变，专以之卦卦辞为主断。'),
      ruleEn: 'All six lines moving — read the changed hexagram judgment (or Yong Jiu/Liu for Qian/Kun).',
      focusTexts: isQian
        ? ['用九：见群龙无首，吉。']
        : (isKun ? ['用六：利永贞。'] : (zhi ? [zhi.judgmentCn] : []))
    };
  }

  /* ── 2. 六爻京房纳甲全量排盘 ──────────────────────────────────────────── */
  function analyzeLiuyao(opts) {
    opts = opts || {};
    var lang = opts.lang || 'zh-CN';
    var five = computeFiveHexagrams(opts.bits, opts.movingIndices, lang);
    var benKey = five.benBits.join('');
    var pInfo = PALACE_MAP[benKey];
    var timeCtx = getTimeContext(opts.date);
    var spirits = getSixSpirits(timeCtx.dayStem);

    // 装本卦纳甲
    var benLines = mountNajiaLines(five.benBits, pInfo.palaceElement);
    // 装变卦纳甲（仍以本卦本宫五行为准！）
    var zhiLines = five.hasChange ? mountNajiaLines(five.zhiBits, pInfo.palaceElement) : null;
    // 本宫纯卦纳甲（用于推算伏神）
    var rootLines = mountNajiaLines(pInfo.palaceBits, pInfo.palaceElement);

    // 检测缺失六亲 → 检索伏神
    var presentRels = Object.create(null);
    benLines.forEach(function (l) { presentRels[l.relation] = true; });
    var missingRels = ['父母', '兄弟', '子孙', '妻财', '官鬼'].filter(function (r) { return !presentRels[r]; });
    var fuShenByIdx = Object.create(null);
    missingRels.forEach(function (mr) {
      for (var ri = 0; ri < 6; ri++) {
        if (rootLines[ri].relation === mr) {
          fuShenByIdx[ri] = {
            relation: rootLines[ri].relation,
            relationShort: rootLines[ri].relationShort,
            relationEn: rootLines[ri].relationEn,
            stem: rootLines[ri].stem,
            branch: rootLines[ri].branch,
            element: rootLines[ri].element
          };
          break;
        }
      }
    });

    var mvSet = Object.create(null);
    five.movingIndices.forEach(function (idx) { mvSet[idx] = true; });

    var lines = benLines.map(function (bl, i) {
      var moving = Boolean(mvSet[i]);
      var zLine = zhiLines ? zhiLines[i] : null;
      var changeNote = '';
      var changeNoteEn = '';
      if (moving && zLine) {
        if (ADVANCE_MAP[bl.branch] === zLine.branch) {
          changeNote = '化进神'; changeNoteEn = 'Advancing';
        } else if (RETREAT_MAP[bl.branch] === zLine.branch) {
          changeNote = '化退神'; changeNoteEn = 'Retreating';
        } else {
          var backRel = compareElements(bl.element, zLine.element);
          if (backRel === 'genMe') { changeNote = '回头生'; changeNoteEn = 'Feeds back'; }
          else if (backRel === 'ctrlMe') { changeNote = '回头克'; changeNoteEn = 'Clashes back'; }
          else if (backRel === 'same') { changeNote = '化比和'; changeNoteEn = 'Harmonizes'; }
          else if (backRel === 'meGen') { changeNote = '化泄'; changeNoteEn = 'Drains'; }
          else if (backRel === 'meCtrl') { changeNote = '化克'; changeNoteEn = 'Controls'; }
        }
      }

      var rawLine = (Array.isArray(opts.rawLines) && opts.rawLines[i]) ? opts.rawLines[i] : null;
      var sumVal = rawLine ? rawLine.sum : (moving ? (bl.bit ? 9 : 6) : (bl.bit ? 7 : 8));

      return {
        index: i,
        posNum: i + 1,
        bit: bl.bit,
        sum: sumVal,
        moving: moving,
        mark: moving ? (bl.bit ? '○' : '✕') : '',
        isShi: i === pInfo.shiIdx,
        isYing: i === pInfo.yingIdx,
        spirit: spirits[i].zh,
        spiritEn: spirits[i].en,
        stem: bl.stem,
        branch: bl.branch,
        element: bl.element,
        elementEn: ELEMENT_EN[bl.element],
        relation: bl.relation,
        relationShort: bl.relationShort,
        relationEn: bl.relationEn,
        isVoid: timeCtx.xunKong.indexOf(bl.branch) >= 0,
        isMonthBreak: BRANCH_CLASH[timeCtx.monthBranch] === bl.branch,
        isDayClash: BRANCH_CLASH[timeCtx.dayBranch] === bl.branch,
        fuShen: fuShenByIdx[i] || null,
        changed: (moving && zLine) ? {
          bit: zLine.bit,
          stem: zLine.stem,
          branch: zLine.branch,
          element: zLine.element,
          relation: zLine.relation,
          relationShort: zLine.relationShort,
          relationEn: zLine.relationEn,
          changeNote: changeNote,
          changeNoteEn: changeNoteEn
        } : null
      };
    });

    var zhuxi = zhuxiRule(five);
    return {
      oracleType: 'liuyao',
      time: timeCtx,
      palace: pInfo,
      five: five,
      lines: lines,
      missingRelations: missingRels,
      zhuxi: zhuxi,
      chartSummary: buildLiuyaoPromptSummary(five, pInfo, lines, timeCtx, zhuxi)
    };
  }

  function buildLiuyaoPromptSummary(five, pInfo, lines, timeCtx, zhuxi) {
    var parts = [];
    parts.push('本卦：' + (five.ben ? five.ben.fullName : '') + '（' + pInfo.palaceName + pInfo.palaceElement + ' · ' + pInfo.genLabel + '，世在' + (pInfo.shiIdx + 1) + '爻、应在' + (pInfo.yingIdx + 1) + '爻）');
    if (five.zhi) parts.push('之卦：' + five.zhi.fullName);
    if (five.hu) parts.push('互卦：' + five.hu.fullName);
    if (timeCtx.monthGZ || timeCtx.dayGZ) {
      parts.push('干支：' + [timeCtx.monthGZ && (timeCtx.monthGZ + '月'), timeCtx.dayGZ && (timeCtx.dayGZ + '日'), timeCtx.xunKong && ('旬空' + timeCtx.xunKong)].filter(Boolean).join(' '));
    }
    var mvDesc = lines.filter(function (l) { return l.moving; }).map(function (l) {
      return (l.index + 1) + '爻' + l.spirit + l.relation + l.branch + l.element + (l.isVoid ? '(空)' : '') +
        (l.changed ? ('→' + l.changed.relation + l.changed.branch + l.changed.element + (l.changed.changeNote ? '(' + l.changed.changeNote + ')' : '')) : '');
    });
    if (mvDesc.length) parts.push('动爻：' + mvDesc.join('；'));
    else parts.push('六爻皆静');
    if (zhuxi && zhuxi.ruleZh) parts.push('用爻参考：' + zhuxi.ruleZh);
    return parts.join('\n');
  }

  /* ── 3. 梅花易数（时间 / 数字 / 汉字灵词 + 体用生克 + 旺相休囚死） ─────── */
  function mod1toN(val, n) {
    var r = ((Math.abs(Math.floor(Number(val) || 0)) % n) + n) % n;
    return r === 0 ? n : r;
  }

  var TI_YONG_VERDICT = {
    genMe:  { key: 'yong_gen_ti',  level: 'great',    zh: '用生体 · 大吉', en: 'Yong Nourishes Ti · Very Auspicious', descZh: '外势相生助益，事半功倍，顺势推进自有贵人或机缘相扶。', descEn: 'External momentum supports your core position; favorable tailwinds.' },
    same:   { key: 'bihe',         level: 'good',     zh: '体用比和 · 吉', en: 'Ti-Yong Harmony · Auspicious',        descZh: '内外同气相求，协和稳健，适合合作共创与按部就班落地。', descEn: 'Inner intent and outer conditions resonate in harmony.' },
    meCtrl: { key: 'ti_ctrl_yong', level: 'fair',     zh: '体克用 · 小吉', en: 'Ti Overcomes Yong · Favorable with Effort', descZh: '主动权在己，虽略有阻力或耗神，笃定着力终可成事。', descEn: 'You hold the initiative; achievable through steady effort.' },
    meGen:  { key: 'ti_gen_yong',  level: 'caution',  zh: '体生用 · 泄耗', en: 'Ti Drains to Yong · Energy Outflow',  descZh: '投入付出偏多、回报节奏偏慢，宜收束战线并量力而行。', descEn: 'Energy flows outward; conserve focus and avoid overextension.' },
    ctrlMe: { key: 'yong_ctrl_ti', level: 'guard',    zh: '用克体 · 慎行', en: 'Yong Restrains Ti · Caution Advised', descZh: '外境牵制较强，切忌硬冲冒进，宜退一步蓄势待时或转圜策略。', descEn: 'External friction is strong; pause, refine strategy, and wait.' }
  };

  // 月建五行旺相休囚死（相对当月地支五行）
  var SEASON_STRENGTH = {
    same:   { zh: '旺', en: 'Prosperous (Wang)', descZh: '得月令当权，气势最盛' },
    genMe:  { zh: '相', en: 'Rising (Xiang)',    descZh: '得月令相生，生机充沛' },
    meGen:  { zh: '休', en: 'Resting (Xiu)',     descZh: '气势渐歇，宜休养守正' },
    meCtrl: { zh: '囚', en: 'Confined (Qiu)',    descZh: '受时势羁绊，宜巧劲破局' },
    ctrlMe: { zh: '死', en: 'Dormant (Si)',      descZh: '不得月令之助，宜静待转机' }
  };

  function buildMeihuaResult(upperNum, lowerNum, movingLine, method, seedLabel, date, lang) {
    var uTg = XIANTIAN[mod1toN(upperNum, 8)];
    var lTg = XIANTIAN[mod1toN(lowerNum, 8)];
    var mvLine = mod1toN(movingLine, 6); // 1..6
    var mvIdx = mvLine - 1;              // 0..5
    var benBits = lTg.bits.concat(uTg.bits);
    var five = computeFiveHexagrams(benBits, [mvIdx], lang);
    var timeCtx = getTimeContext(date);

    // 动在下卦(1..3) -> 上为体、下为用；动在上卦(4..6) -> 下为体、上为用
    var tiIsUpper = mvLine <= 3;
    var tiTg = tiIsUpper ? uTg : lTg;
    var yongTg = tiIsUpper ? lTg : uTg;

    // 变卦中的新用卦（动爻所在半卦改变）
    var zhiLowTg = TRIGRAM_BY_BIN['' + five.zhiBits[0] + five.zhiBits[1] + five.zhiBits[2]];
    var zhiUpTg = TRIGRAM_BY_BIN['' + five.zhiBits[3] + five.zhiBits[4] + five.zhiBits[5]];
    var zhiYongTg = tiIsUpper ? zhiLowTg : zhiUpTg;

    var mainRelKey = compareElements(tiTg.element, yongTg.element);
    var endRelKey = compareElements(tiTg.element, zhiYongTg.element);
    var mainVerdict = TI_YONG_VERDICT[mainRelKey];
    var endVerdict = TI_YONG_VERDICT[endRelKey];

    // 月建旺衰（体卦五行相对月建地支五行）
    var monthEl = BRANCH_ELEMENT[timeCtx.monthBranch] || '土';
    var seasonKey = compareElements(tiTg.element, monthEl);
    var season = SEASON_STRENGTH[seasonKey];

    var res = {
      oracleType: 'meihua',
      method: method,          // 'time' | 'number' | 'text'
      seedLabel: seedLabel,
      time: timeCtx,
      upperNum: uTg.num,
      lowerNum: lTg.num,
      movingLine: mvLine,      // 1..6
      movingIdx: mvIdx,        // 0..5
      five: five,
      ti: {
        pos: tiIsUpper ? 'upper' : 'lower',
        posZh: tiIsUpper ? '上卦' : '下卦',
        posEn: tiIsUpper ? 'Upper' : 'Lower',
        trigram: tiTg.name,
        trigramEn: tiTg.en,
        symbol: tiTg.symbol,
        element: tiTg.element,
        elementEn: ELEMENT_EN[tiTg.element]
      },
      yong: {
        pos: tiIsUpper ? 'lower' : 'upper',
        posZh: tiIsUpper ? '下卦' : '上卦',
        posEn: tiIsUpper ? 'Lower' : 'Upper',
        trigram: yongTg.name,
        trigramEn: yongTg.en,
        symbol: yongTg.symbol,
        element: yongTg.element,
        elementEn: ELEMENT_EN[yongTg.element]
      },
      zhiYong: {
        trigram: zhiYongTg.name,
        trigramEn: zhiYongTg.en,
        symbol: zhiYongTg.symbol,
        element: zhiYongTg.element,
        elementEn: ELEMENT_EN[zhiYongTg.element]
      },
      verdict: mainVerdict,
      endVerdict: endVerdict,
      monthElement: monthEl,
      season: season,
      movingYaoText: (five.ben && five.ben.yaoLines && five.ben.yaoLines[mvIdx]) ? five.ben.yaoLines[mvIdx] : ''
    };
    res.chartSummary = [
      '起卦方式：梅花易数（' + seedLabel + '）',
      '三联卦象：本卦 ' + (five.ben ? five.ben.fullName : '') + ' → 互卦 ' + (five.hu ? five.hu.fullName : '') + ' → 变卦 ' + (five.zhi ? five.zhi.fullName : ''),
      '体用关系：体卦 ' + res.ti.trigram + res.ti.element + '（' + res.ti.posZh + '） / 用卦 ' + res.yong.trigram + res.yong.element + '（' + res.yong.posZh + '） → ' + mainVerdict.zh,
      '结局走势：变用 ' + res.zhiYong.trigram + res.zhiYong.element + ' → ' + endVerdict.zh,
      '月建气势：' + timeCtx.monthBranch + '月（' + monthEl + '）· 体卦处于「' + season.zh + '」态',
      '动爻（第' + mvLine + '爻）：' + res.movingYaoText
    ].join('\n');
    return res;
  }

  function castMeihuaByTime(date, lang) {
    var t = getTimeContext(date);
    var sumBase = t.yearBranchNum + t.lunarMonthAbs + t.lunarDay;
    var sumAll = sumBase + t.hourBranchNum;
    var mhYearGZ = t.lunarYearGZ || t.yearGZ;
    var label = (mhYearGZ ? (mhYearGZ + '年 ') : '') + (t.lunarLabel || (t.lunarMonthAbs + '月' + t.lunarDay + '日')) + ' ' + t.hourBranch + '时';
    return buildMeihuaResult(sumBase, sumAll, sumAll, 'time', label, t.date, lang);
  }

  function castMeihuaByNumbers(n1, n2, n3, date, lang) {
    var a = Math.max(1, Math.abs(Math.floor(Number(n1) || 1)));
    var b = Math.max(1, Math.abs(Math.floor(Number(n2) || 1)));
    var t = getTimeContext(date);
    var hasC = n3 !== '' && n3 != null && isFinite(Number(n3)) && Number(n3) > 0;
    var c = hasC ? Math.floor(Number(n3)) : (a + b + t.hourBranchNum);
    var label = hasC ? ('报数 ' + a + ' · ' + b + ' · ' + c) : ('报数 ' + a + ' · ' + b + '（加' + t.hourBranch + '时）');
    return buildMeihuaResult(a, b, c, 'number', label, t.date, lang);
  }

  function charWeight(ch) {
    var cp = ch.codePointAt(0) || 1;
    // 对汉字/拉丁字符给出确定且分布均匀的纯离线数理权值（1..24）
    return ((cp * 31 + (cp >> 4)) % 24) + 1;
  }

  function castMeihuaByText(text, date, lang) {
    var clean = String(text || '').replace(/\s+/g, '');
    var chars = Array.from(clean);
    var t = getTimeContext(date);
    if (!chars.length) return castMeihuaByTime(date, lang);
    var s1 = 0, s2 = 0;
    if (chars.length === 1) {
      s1 = charWeight(chars[0]);
      s2 = t.hourBranchNum;
    } else {
      var mid = Math.floor(chars.length / 2);
      for (var i = 0; i < mid; i++) s1 += charWeight(chars[i]);
      for (var j = mid; j < chars.length; j++) s2 += charWeight(chars[j]);
    }
    var label = '灵词「' + clean.slice(0, 10) + (clean.length > 10 ? '…' : '') + '」';
    return buildMeihuaResult(s1, s2, s1 + s2 + t.hourBranchNum, 'text', label, t.date, lang);
  }

  /* ── 4. 每日一签（确定性日期种子 + 连续打卡 Streak） ──────────────────── */
  function hashSeed32(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function dateKeyOf(d) {
    var dt = d instanceof Date ? d : new Date(d || Date.now());
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  function loadDailyState() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(LS_DAILY);
      var o = raw ? JSON.parse(raw) : null;
      if (o && typeof o === 'object') return o;
    } catch (_) {}
    return { lastDate: '', streak: 0, claimed: {} };
  }

  function saveDailyState(st) {
    try {
      if (global.localStorage) global.localStorage.setItem(LS_DAILY, JSON.stringify(st));
    } catch (_) {}
  }

  function isYesterday(prevKey, curKey) {
    if (!prevKey || !curKey) return false;
    var p = prevKey.split('-'), c = curKey.split('-');
    var d1 = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]), 12, 0, 0);
    var d2 = new Date(Number(c[0]), Number(c[1]) - 1, Number(c[2]), 12, 0, 0);
    return Math.round((d2.getTime() - d1.getTime()) / 86400000) === 1;
  }

  function getDailySignStatus(date) {
    var dk = dateKeyOf(date);
    var st = loadDailyState();
    var claimedInner = Boolean(st.claimed && st.claimed[dk + ':inner']);
    var claimedSurface = Boolean(st.claimed && st.claimed[dk + ':surface']);
    var streak = st.streak || 0;
    if (st.lastDate && st.lastDate !== dk && !isYesterday(st.lastDate, dk)) {
      streak = 0;
    }
    return {
      dateKey: dk,
      streak: streak,
      claimedToday: claimedInner || claimedSurface,
      claimedInner: claimedInner,
      claimedSurface: claimedSurface
    };
  }

  function claimDailySign(opts) {
    opts = opts || {};
    var realm = opts.realm === 'surface' ? 'surface' : 'inner';
    var lang = opts.lang || 'zh-CN';
    var d = opts.date instanceof Date ? opts.date : new Date();
    var dk = dateKeyOf(d);
    var seed = hashSeed32('SNC_DAILY_SIGN_V1|' + dk + '|' + realm);

    var st = loadDailyState();
    if (!st.claimed) st.claimed = {};
    if (st.lastDate !== dk) {
      st.streak = isYesterday(st.lastDate, dk) ? ((st.streak || 0) + 1) : 1;
      st.lastDate = dk;
    } else if (!st.streak) {
      st.streak = 1;
    }

    var payload;
    if (realm === 'inner') {
      // 确定性生成 6 位卦象 + 0 或 1 个动爻
      var bits = [];
      for (var i = 0; i < 6; i++) bits.push((seed >>> i) & 1);
      var hasMove = ((seed >>> 6) % 5) !== 0; // 80% 单动爻，20% 静卦
      var mv = hasMove ? [(seed >>> 9) % 6] : [];
      var liuyao = analyzeLiuyao({ bits: bits, movingIndices: mv, date: d, lang: lang });
      payload = {
        realm: 'inner',
        isDaily: true,
        dateKey: dk,
        streak: st.streak,
        binKey: bits.join(''),
        bits: bits,
        movingIndices: mv,
        hex: liuyao.five.ben,
        liuyao: liuyao
      };
    } else {
      var tarotIdx = seed % 22;
      var reversed = ((seed >>> 8) % 10) < 3; // 30% 逆位
      payload = {
        realm: 'surface',
        isDaily: true,
        dateKey: dk,
        streak: st.streak,
        tarotIndex: tarotIdx,
        reversed: reversed
      };
    }

    st.claimed[dk + ':' + realm] = { ts: Date.now(), key: payload.binKey || String(payload.tarotIndex) };
    // 只保留最近 60 条打卡键防止膨胀
    var keys = Object.keys(st.claimed);
    if (keys.length > 60) {
      keys.sort().slice(0, keys.length - 60).forEach(function (k) { delete st.claimed[k]; });
    }
    saveDailyState(st);
    return payload;
  }

  global.SNC_YIJING_ENGINE = {
    XIANTIAN: XIANTIAN,
    NAJIA_TABLE: NAJIA_TABLE,
    PALACE_MAP: PALACE_MAP,
    TI_YONG_VERDICT: TI_YONG_VERDICT,
    SEASON_STRENGTH: SEASON_STRENGTH,
    compareElements: compareElements,
    getTimeContext: getTimeContext,
    computeFiveHexagrams: computeFiveHexagrams,
    analyzeLiuyao: analyzeLiuyao,
    castMeihuaByTime: castMeihuaByTime,
    castMeihuaByNumbers: castMeihuaByNumbers,
    castMeihuaByText: castMeihuaByText,
    getDailySignStatus: getDailySignStatus,
    claimDailySign: claimDailySign
  };
})(typeof window !== 'undefined' ? window : globalThis);
