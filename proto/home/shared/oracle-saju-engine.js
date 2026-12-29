/* ==========================================================================
 * oracle-saju-engine.js — Stage C 韩国四柱 만세력 & 东亚八字精密排盘引擎
 * 1. 精确到秒的立春换年 / 12 节令换月（复用 lunar.min.js v1.7.9 EightChar）
 * 2. 韩国真太阳时校正（진태양시 보정，首尔 -32 分 + 20 世纪韩国历史时区：
 *    1954-03-21~1961-08-09 UTC+8:30、1987-1988 奥运夏令时 UTC+10 等全覆盖）
 * 3. 早晚子分界开关（야자시 분리 sect=2 vs 조자시 통합 sect=1）
 * 4. 四柱八字（汉字+韩文音读+五行色标）、十神（天干/藏干）、十二运星、空亡、
 *    五行分布平衡条、身强/中和/身弱评定、日主性格原型、10 年大运 & 今年流年
 * Policy : 100% Offline · MITNC-1.0 Clean-Room Implementation
 * Depends: window.Solar (lunar.min.js)
 * Global : window.SNC_SAJU_ENGINE
 * ========================================================================== */
(function (global) {
  'use strict';

  /* ── 天干 / 地支 · 汉字 + 韩文 + 五行 + 阴阳 ───────────────────────────── */
  var STEMS = {
    '甲': { hanja: '甲', ko: '갑', el: '木', elKo: '목', elEn: 'Wood',  yinYang: '+', cls: 'el-wood',  archKo: '갑목(甲木) · 곧게 뻗는 거목', archZh: '甲木 · 参天巨木', archEn: 'Yang Wood · Towering Pine', descKo: '추진력과 개척 정신이 강하며 원칙을 지키는 리더 기질.', descZh: '生发向上、具领导开拓之气，重原则而富担当。', descEn: 'Pioneering, principled, and steady like a tall pine.' },
    '乙': { hanja: '乙', ko: '을', el: '木', elKo: '목', elEn: 'Wood',  yinYang: '-', cls: 'el-wood',  archKo: '을목(乙木) · 유연한 화초',   archZh: '乙木 · 灵秀藤蔓', archEn: 'Yin Wood · Graceful Vine',  descKo: '부드러운 적응력과 섬세한 미감, 끈기 있게 뻗어 나가는 생명력.', descZh: '柔韧灵巧、审美细腻，善借势调和且生命力绵长。', descEn: 'Adaptable, artistic, and resilient in any terrain.' },
    '丙': { hanja: '丙', ko: '병', el: '火', elKo: '화', elEn: 'Fire',  yinYang: '+', cls: 'el-fire',  archKo: '병화(丙火) · 만물을 비추는 태양', archZh: '丙火 · 朗照骄阳', archEn: 'Yang Fire · Radiant Sun',   descKo: '따뜻한 열정과 명랑한 표현력으로 주변을 환하게 밝히는 기운.', descZh: '光明磊落、热情感染力强，善以创意照亮全局。', descEn: 'Warm, expressive, and generous like midday sunlight.' },
    '丁': { hanja: '丁', ko: '정', el: '火', elKo: '화', elEn: 'Fire',  yinYang: '-', cls: 'el-fire',  archKo: '정화(丁火) · 은은한 등불',   archZh: '丁火 · 案头明烛', archEn: 'Yin Fire · Hearth Flame',   descKo: '깊은 몰입과 예리한 통찰, 어둠 속에서 본질을 비추는 장인 기질.', descZh: '内敛专注、洞察幽微，兼具诗意温度与匠心执着。', descEn: 'Focused, perceptive, and quietly illuminating.' },
    '戊': { hanja: '戊', ko: '무', el: '土', elKo: '토', elEn: 'Earth', yinYang: '+', cls: 'el-earth', archKo: '무토(戊土) · 묵직한 태산',   archZh: '戊土 · 厚重泰山', archEn: 'Yang Earth · Great Mountain', descKo: '넓은 포용력과 흔들리지 않는 신뢰감, 중심을 잡아주는 대들보.', descZh: '沉稳包容、守信笃实，善于统筹定盘而不轻动。', descEn: 'Grounded, trustworthy, and unshakably composed.' },
    '己': { hanja: '己', ko: '기', el: '土', elKo: '토', elEn: 'Earth', yinYang: '-', cls: 'el-earth', archKo: '기토(己土) · 비옥한 전답',   archZh: '己土 · 润物良田', archEn: 'Yin Earth · Fertile Soil',   descKo: '실용적 지혜와 세심한 배려, 아이디어를 현실로 길러내는 힘.', descZh: '务实温润、心思缜密，善将灵感落地培育成形。', descEn: 'Practical, nurturing, and skilled at bringing ideas to life.' },
    '庚': { hanja: '庚', ko: '경', el: '金', elKo: '금', elEn: 'Metal', yinYang: '+', cls: 'el-metal', archKo: '경금(庚金) · 단단한 원석',   archZh: '庚金 · 刚毅刀斧', archEn: 'Yang Metal · Forged Steel',  descKo: '명쾌한 결단력과 의리, 단련될수록 빛을 발하는 개혁의 기상.', descZh: '果断刚正、执行利落，愈经磨砺愈见锋芒。', descEn: 'Decisive, forthright, and strengthened through refinement.' },
    '辛': { hanja: '辛', ko: '신', el: '金', elKo: '금', elEn: 'Metal', yinYang: '-', cls: 'el-metal', archKo: '신금(辛金) · 정교한 보석',   archZh: '辛金 · 温润珠玉', archEn: 'Yin Metal · Polished Jewel', descKo: '예리한 심미안과 완벽주의, 정교한 디테일로 품격을 완성하는 기질.', descZh: '审美敏锐、追求极致质感，细节之中自有清雅贵气。', descEn: 'Refined, discerning, and devoted to precision craft.' },
    '壬': { hanja: '壬', ko: '임', el: '水', elKo: '수', elEn: 'Water', yinYang: '+', cls: 'el-water', archKo: '임수(壬水) · 광활한 대해',   archZh: '壬水 · 浩渺江海', archEn: 'Yang Water · Vast Ocean',    descKo: '유연한 스케일과 지혜, 시대의 흐름을 읽고 포용하는 창의력.', descZh: '胸怀广博、智思流动，善观大势而融会贯通。', descEn: 'Expansive, strategic, and fluidly inventive.' },
    '癸': { hanja: '癸', ko: '계', el: '水', elKo: '수', elEn: 'Water', yinYang: '-', cls: 'el-water', archKo: '계수(癸水) · 맑은 단비',     archZh: '癸水 · 润物甘露', archEn: 'Yin Water · Gentle Rain',    descKo: '맑은 직관과 깊은 공감력, 조용히 스며들어 변화를 일으키는 지혜.', descZh: '灵动清透、善解幽微，润物无声而富想象力。', descEn: 'Intuitive, empathetic, and quietly transformative.' }
  };

  var BRANCHES = {
    '子': { hanja: '子', ko: '자', el: '水', elKo: '수', elEn: 'Water', yinYang: '+', cls: 'el-water' },
    '丑': { hanja: '丑', ko: '축', el: '土', elKo: '토', elEn: 'Earth', yinYang: '-', cls: 'el-earth' },
    '寅': { hanja: '寅', ko: '인', el: '木', elKo: '목', elEn: 'Wood',  yinYang: '+', cls: 'el-wood' },
    '卯': { hanja: '卯', ko: '묘', el: '木', elKo: '목', elEn: 'Wood',  yinYang: '-', cls: 'el-wood' },
    '辰': { hanja: '辰', ko: '진', el: '土', elKo: '토', elEn: 'Earth', yinYang: '+', cls: 'el-earth' },
    '巳': { hanja: '巳', ko: '사', el: '火', elKo: '화', elEn: 'Fire',  yinYang: '-', cls: 'el-fire' },
    '午': { hanja: '午', ko: '오', el: '火', elKo: '화', elEn: 'Fire',  yinYang: '+', cls: 'el-fire' },
    '未': { hanja: '未', ko: '미', el: '土', elKo: '토', elEn: 'Earth', yinYang: '-', cls: 'el-earth' },
    '申': { hanja: '申', ko: '신', el: '金', elKo: '금', elEn: 'Metal', yinYang: '+', cls: 'el-metal' },
    '酉': { hanja: '酉', ko: '유', el: '金', elKo: '금', elEn: 'Metal', yinYang: '-', cls: 'el-metal' },
    '戌': { hanja: '戌', ko: '술', el: '土', elKo: '토', elEn: 'Earth', yinYang: '+', cls: 'el-earth' },
    '亥': { hanja: '亥', ko: '해', el: '水', elKo: '수', elEn: 'Water', yinYang: '-', cls: 'el-water' }
  };

  var SHISHEN_MAP = {
    '比肩': { zh: '比肩', ko: '비견', en: 'Friend' },
    '劫财': { zh: '劫财', ko: '겁재', en: 'Rob Wealth' },
    '食神': { zh: '食神', ko: '식신', en: 'Eating God' },
    '伤官': { zh: '伤官', ko: '상관', en: 'Hurting Officer' },
    '偏财': { zh: '偏财', ko: '편재', en: 'Indirect Wealth' },
    '正财': { zh: '正财', ko: '정재', en: 'Direct Wealth' },
    '七杀': { zh: '七杀', ko: '편관', en: 'Seven Killings' },
    '正官': { zh: '正官', ko: '정관', en: 'Direct Officer' },
    '偏印': { zh: '偏印', ko: '편인', en: 'Indirect Seal' },
    '正印': { zh: '正印', ko: '정인', en: 'Direct Seal' },
    '日主': { zh: '日主', ko: '일간', en: 'Day Master' }
  };

  var DISHI_MAP = {
    '长生': { zh: '长生', ko: '장생', en: 'Birth' },
    '沐浴': { zh: '沐浴', ko: '목욕', en: 'Bath' },
    '冠带': { zh: '冠带', ko: '관대', en: 'Crown' },
    '临官': { zh: '临官', ko: '건록', en: 'Prosperity' },
    '帝旺': { zh: '帝旺', ko: '제왕', en: 'Peak' },
    '衰':   { zh: '衰',   ko: '쇠',   en: 'Decline' },
    '病':   { zh: '病',   ko: '병',   en: 'Sickness' },
    '死':   { zh: '死',   ko: '사',   en: 'Stillness' },
    '墓':   { zh: '墓',   ko: '묘',   en: 'Storage' },
    '绝':   { zh: '绝',   ko: '절',   en: 'Extinction' },
    '胎':   { zh: '胎',   ko: '태',   en: 'Conception' },
    '养':   { zh: '养',   ko: '양',   en: 'Nurture' }
  };

  var EL_ORDER = ['木', '火', '土', '金', '水'];
  /* 宋瓷 · 敦煌矿石五色（低饱和高雅色阶，严禁荧光红黄蓝绿，符合 DESIGN.md WCAG AA） */
  var EL_INFO = {
    '木': { zh: '木', ko: '목', en: 'Wood',  cls: 'el-wood',  color: '#7eb89e', bar: '#6ba68b' },
    '火': { zh: '火', ko: '화', en: 'Fire',  cls: 'el-fire',  color: '#d68678', bar: '#c47264' },
    '土': { zh: '土', ko: '토', en: 'Earth', cls: 'el-earth', color: '#d4b67c', bar: '#c2a266' },
    '金': { zh: '金', ko: '금', en: 'Metal', cls: 'el-metal', color: '#cfd7e3', bar: '#b2bece' },
    '水': { zh: '水', ko: '수', en: 'Water', cls: 'el-water', color: '#85a8cc', bar: '#6e94ba' }
  };

  /* ── 常用出生地预设（含韩国全境与东亚/全球主要城市） ───────────────────── */
  var PRESET_CITIES = [
    { id: 'seoul',   ko: '서울',   zh: '首尔',   ja: 'ソウル',   en: 'Seoul',     lon: 126.9780, tzMode: 'kr', stdLon: 135 },
    { id: 'busan',   ko: '부산',   zh: '釜山',   ja: '釜山',     en: 'Busan',     lon: 129.0756, tzMode: 'kr', stdLon: 135 },
    { id: 'daegu',   ko: '대구',   zh: '大邱',   ja: '大邱',     en: 'Daegu',     lon: 128.6014, tzMode: 'kr', stdLon: 135 },
    { id: 'incheon', ko: '인천',   zh: '仁川',   ja: '仁川',     en: 'Incheon',   lon: 126.7052, tzMode: 'kr', stdLon: 135 },
    { id: 'gwangju', ko: '광주',   zh: '光州',   ja: '光州',     en: 'Gwangju',   lon: 126.8526, tzMode: 'kr', stdLon: 135 },
    { id: 'jeju',    ko: '제주',   zh: '济州',   ja: '済州',     en: 'Jeju',      lon: 126.5312, tzMode: 'kr', stdLon: 135 },
    { id: 'beijing', ko: '베이징', zh: '北京',   ja: '北京',     en: 'Beijing',   lon: 116.4074, tzMode: 'cn', stdLon: 120 },
    { id: 'shanghai',ko: '상하이', zh: '上海',   ja: '上海',     en: 'Shanghai',  lon: 121.4737, tzMode: 'cn', stdLon: 120 },
    { id: 'chengdu', ko: '청두',   zh: '成都',   ja: '成都',     en: 'Chengdu',   lon: 104.0668, tzMode: 'cn', stdLon: 120 },
    { id: 'taipei',  ko: '타이베이',zh: '台北',  ja: '台北',     en: 'Taipei',    lon: 121.5654, tzMode: 'cn', stdLon: 120 },
    { id: 'tokyo',   ko: '도쿄',   zh: '东京',   ja: '東京',     en: 'Tokyo',     lon: 139.6503, tzMode: 'jp', stdLon: 135 },
    { id: 'newyork', ko: '뉴욕',   zh: '纽约',   ja: 'ニューヨーク', en: 'New York', lon: -74.0060, tzMode: 'us', stdLon: -75 }
  ];

  /* ── 韩国 20 世纪历史标准时与夏令时（한국 역사 표준시 & 서머타임） ─────── */
  // 格式：[startYYYYMMDD, endYYYYMMDD]（闭区间，含首尾日）
  var KOREA_DST_RANGES = [
    [19480601, 19480912],
    [19490403, 19490910],
    [19500401, 19500909],
    [19510506, 19510908],
    [19550505, 19550908],
    [19560520, 19560929],
    [19570505, 19570921],
    [19580504, 19580920],
    [19590503, 19590919],
    [19600501, 19600917],
    [19870510, 19871010],
    [19880508, 19881008]
  ];

  function ymdInt(y, m, d) { return y * 10000 + m * 100 + d; }

  function getHistoricalStdInfo(year, month, day, tzMode, fallbackStdLon) {
    var v = ymdInt(year, month, day);
    if (tzMode === 'kr') {
      var isDst = false;
      for (var i = 0; i < KOREA_DST_RANGES.length; i++) {
        if (v >= KOREA_DST_RANGES[i][0] && v <= KOREA_DST_RANGES[i][1]) {
          isDst = true;
          break;
        }
      }
      // 1908-04-01~1911-12-31 与 1954-03-21~1961-08-09：韩国 UTC+8:30 (127.5°E)
      var isEarlyHalf = (v >= 19080401 && v <= 19111231);
      var isPostWarHalf = (v >= 19540321 && v <= 19610809);
      var isHalfEra = isEarlyHalf || isPostWarHalf;
      var halfSpan = isEarlyHalf ? '1908–11' : '1954–61';
      var baseOffsetMin = isHalfEra ? 510 : 540; // 8h30m vs 9h00m
      var totalOffsetMin = baseOffsetMin + (isDst ? 60 : 0);
      var stdLon = (totalOffsetMin / 60) * 15;
      var eraNoteKo = '';
      var eraNoteZh = '';
      var eraNoteEn = '';
      if (isDst && isHalfEra) {
        eraNoteKo = 'UTC+9:30 (' + halfSpan + ' 표준시 + 서머타임)';
        eraNoteZh = 'UTC+9:30（' + halfSpan + ' 半时区+夏令时）';
        eraNoteEn = 'UTC+9:30 (' + halfSpan + ' KST + DST)';
      } else if (isDst) {
        eraNoteKo = 'UTC+10:00 (한국 서머타임 적용)';
        eraNoteZh = 'UTC+10:00（韩国夏令时区间）';
        eraNoteEn = 'UTC+10:00 (Korea DST applied)';
      } else if (isHalfEra) {
        eraNoteKo = 'UTC+8:30 (' + halfSpan + ' 구 KST 127.5°E)';
        eraNoteZh = 'UTC+8:30（' + halfSpan + ' 韩国 127.5°E 标准时）';
        eraNoteEn = 'UTC+8:30 (' + halfSpan + ' historical KST)';
      } else {
        eraNoteKo = 'UTC+9:00 (KST 135°E)';
        eraNoteZh = 'UTC+9:00（韩国标准时 135°E）';
        eraNoteEn = 'UTC+9:00 (KST 135°E)';
      }
      return {
        offsetMin: totalOffsetMin,
        stdLon: stdLon,
        isDst: isDst,
        isHalfEra: isHalfEra,
        eraNoteKo: eraNoteKo,
        eraNoteZh: eraNoteZh,
        eraNoteEn: eraNoteEn
      };
    }
    var stdL = isFinite(fallbackStdLon) ? fallbackStdLon : (tzMode === 'cn' ? 120 : (tzMode === 'jp' ? 135 : Math.round(fallbackStdLon / 15) * 15));
    var off = Math.round((stdL / 15) * 60);
    return {
      offsetMin: off,
      stdLon: stdL,
      isDst: false,
      isHalfEra: false,
      eraNoteKo: 'UTC' + (off >= 0 ? '+' : '') + (off / 60),
      eraNoteZh: 'UTC' + (off >= 0 ? '+' : '') + (off / 60) + ' (' + Math.abs(stdL) + (stdL >= 0 ? '°E' : '°W') + ')',
      eraNoteEn: 'UTC' + (off >= 0 ? '+' : '') + (off / 60)
    };
  }

  // 均时差 Equation of Time（分钟，仅作辅助参考，经典韩国万世历默认使用纯经度差 -32 分）
  function equationOfTimeMin(year, month, day) {
    var dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    var start = new Date(Date.UTC(year, 0, 1, 0, 0, 0));
    var doy = Math.floor((dt.getTime() - start.getTime()) / 86400000) + 1;
    var B = (2 * Math.PI * (doy - 81)) / 365;
    return 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function resolveSolarLib() {
    if (global.Solar && typeof global.Solar.fromYmdHms === 'function') return global.Solar;
    try {
      if (global.parent && global.parent !== global && global.parent.Solar) return global.parent.Solar;
    } catch (_) {}
    return null;
  }

  function gzToHangul(gz) {
    if (!gz || gz.length < 2) return '';
    var s = STEMS[gz.charAt(0)];
    var b = BRANCHES[gz.charAt(1)];
    return (s ? s.ko : '') + (b ? b.ko : '');
  }

  function calcTenGod(dayStemChar, targetStemChar) {
    if (!dayStemChar || !targetStemChar) return SHISHEN_MAP['比肩'];
    if (dayStemChar === targetStemChar) return SHISHEN_MAP['比肩'];
    var ds = STEMS[dayStemChar], ts = STEMS[targetStemChar];
    if (!ds || !ts) return SHISHEN_MAP['比肩'];
    var samePol = ds.yinYang === ts.yinYang;
    var a = EL_ORDER.indexOf(ds.el), b = EL_ORDER.indexOf(ts.el);
    if (a === b) return samePol ? SHISHEN_MAP['比肩'] : SHISHEN_MAP['劫财'];
    if ((a + 1) % 5 === b) return samePol ? SHISHEN_MAP['食神'] : SHISHEN_MAP['伤官'];
    if ((a + 2) % 5 === b) return samePol ? SHISHEN_MAP['偏财'] : SHISHEN_MAP['正财'];
    if ((b + 2) % 5 === a) return samePol ? SHISHEN_MAP['七杀'] : SHISHEN_MAP['正官'];
    return samePol ? SHISHEN_MAP['偏印'] : SHISHEN_MAP['正印'];
  }

  function mapShiShen(raw) {
    return SHISHEN_MAP[raw] || { zh: raw || '', ko: raw || '', en: raw || '' };
  }

  var DISHI_SEQ = ['长生', '沐浴', '冠带', '临官', '帝旺', '衰', '病', '死', '墓', '绝', '胎', '养'];
  var BRANCH_ORDER = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
  var CHANGSHENG_START = {
    '甲': 11, '丙': 2, '戊': 2, '庚': 5, '壬': 8,
    '乙': 6,  '丁': 9, '己': 9, '辛': 0, '癸': 3
  };
  var HIDE_GAN_TABLE = {
    '子': ['癸'], '丑': ['己', '癸', '辛'], '寅': ['甲', '丙', '戊'], '卯': ['乙'],
    '辰': ['戊', '乙', '癸'], '巳': ['丙', '庚', '戊'], '午': ['丁', '己'], '未': ['己', '丁', '乙'],
    '申': ['庚', '壬', '戊'], '酉': ['辛'], '戌': ['戊', '辛', '丁'], '亥': ['壬', '甲']
  };

  function calcLifeStage(dayStemChar, branchChar) {
    var st = STEMS[dayStemChar];
    var bIdx = BRANCH_ORDER.indexOf(branchChar);
    var startIdx = CHANGSHENG_START[dayStemChar];
    if (!st || bIdx < 0 || startIdx == null) return mapDiShi('');
    var off = st.yinYang === '阳'
      ? ((bIdx - startIdx + 12) % 12)
      : ((startIdx - bIdx + 12) % 12);
    return mapDiShi(DISHI_SEQ[off]);
  }

  function mapDiShi(raw) {
    return DISHI_MAP[raw] || { zh: raw || '', ko: raw || '', en: raw || '' };
  }

  /* ── 核心排盘函数：calculateSaju(opts) ─────────────────────────────────── */
  function calculateSaju(opts) {
    opts = opts || {};
    var SolarLib = resolveSolarLib();
    if (!SolarLib) return null;

    var year = Math.max(1900, Math.min(2100, Number(opts.year) || 1995));
    var month = Math.max(1, Math.min(12, Number(opts.month) || 6));
    var day = Math.max(1, Math.min(31, Number(opts.day) || 15));
    var unknownTime = Boolean(opts.unknownTime);
    var hour = unknownTime ? 12 : Math.max(0, Math.min(23, Number(opts.hour) != null && isFinite(Number(opts.hour)) ? Number(opts.hour) : 12));
    var minute = unknownTime ? 0 : Math.max(0, Math.min(59, Number(opts.minute) || 0));
    var gender = opts.gender === 'female' ? 'female' : 'male';
    var useTrueSolar = opts.trueSolar !== false; // 默认开启真太阳时校正
    var includeEoT = Boolean(opts.includeEoT);
    var yajasiSplit = opts.yajasi !== false;     // 默认开启韩国现代主流「夜子时分离」(sect=2)

    var city = PRESET_CITIES.filter(function (c) { return c.id === opts.cityId; })[0] || PRESET_CITIES[0];
    var lon = isFinite(Number(opts.lon)) ? Number(opts.lon) : city.lon;
    var tzMode = opts.tzMode || city.tzMode || 'kr';
    var hist = getHistoricalStdInfo(year, month, day, tzMode, city.stdLon);

    // 计算真太阳时修正分钟数（首尔现代标准 KST = (126.978 - 135) * 4 = -32.09 -> -32 分）
    var lonCorrectionMin = (lon - hist.stdLon) * 4;
    var eotMin = equationOfTimeMin(year, month, day);
    var totalCorrectionMin = useTrueSolar
      ? Math.round(lonCorrectionMin + (includeEoT ? eotMin : 0))
      : 0;

    // 1. 本地真太阳时钟（专算日柱与时柱，处理跨午夜日期进退）
    var rawUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
    var adjUtcMs = rawUtcMs + totalCorrectionMin * 60000;
    var adjDt = new Date(adjUtcMs);
    var ay = adjDt.getUTCFullYear();
    var am = adjDt.getUTCMonth() + 1;
    var ad = adjDt.getUTCDate();
    var ah = adjDt.getUTCHours();
    var amin = adjDt.getUTCMinutes();

    var sol = SolarLib.fromYmdHms(ay, am, ad, ah, amin, 0);
    var lun = sol.getLunar();
    var ec = lun.getEightChar();
    ec.setSect(yajasiSplit ? 2 : 1);

    // 2. 全球统一 UTC+8 节气时钟（lunar.min.js 立春与 12 节严格按东八区存储，专算年柱、月柱与大运起运）
    var cstMs = rawUtcMs - hist.offsetMin * 60000 + 480 * 60000;
    var cstDt = new Date(cstMs);
    var solJieQi = SolarLib.fromYmdHms(
      cstDt.getUTCFullYear(), cstDt.getUTCMonth() + 1, cstDt.getUTCDate(),
      cstDt.getUTCHours(), cstDt.getUTCMinutes(), 0
    );
    var ecJieQi = solJieQi.getLunar().getEightChar();
    ecJieQi.setSect(yajasiSplit ? 2 : 1);

    var yGZ = ecJieQi.getYear(), mGZ = ecJieQi.getMonth(), dGZ = ec.getDay(), tGZ = ec.getTime();
    var dayStemChar = dGZ.charAt(0);
    var dayMaster = STEMS[dayStemChar] || STEMS['甲'];
    var dayVoid = ec.getDayXunKong ? ec.getDayXunKong() : '';
    var yearVoid = ecJieQi.getYearXunKong ? ecJieQi.getYearXunKong() : '';

    function buildPillar(key, gz, isDay, isUnknown) {
      if (isUnknown) {
        return { key: key, unknown: true, gz: '??', ko: '미상', stem: null, branch: null, stemGod: null, hidden: [], lifeStage: null, isVoid: false };
      }
      var sCh = gz.charAt(0), bCh = gz.charAt(1);
      var sMeta = STEMS[sCh], bMeta = BRANCHES[bCh];
      var hideArr = HIDE_GAN_TABLE[bCh] || [];
      var hList = hideArr.map(function (hChar) {
        return {
          hanja: hChar,
          ko: STEMS[hChar] ? STEMS[hChar].ko : '',
          el: STEMS[hChar] ? STEMS[hChar].el : '',
          god: calcTenGod(dayStemChar, hChar)
        };
      });
      return {
        key: key,
        unknown: false,
        gz: gz,
        ko: (sMeta ? sMeta.ko : '') + (bMeta ? bMeta.ko : ''),
        stem: sMeta,
        branch: bMeta,
        stemGod: isDay ? SHISHEN_MAP['日主'] : calcTenGod(dayStemChar, sCh),
        hidden: hList,
        lifeStage: calcLifeStage(dayStemChar, bCh),
        isVoid: !isDay && dayVoid.indexOf(bCh) >= 0
      };
    }

    // 韩国万世历传统右→左列序：时柱 | 日柱 | 月柱 | 年柱
    var pillars = {
      hour:  buildPillar('hour',  tGZ, false, unknownTime),
      day:   buildPillar('day',   dGZ, true,  false),
      month: buildPillar('month', mGZ, false, false),
      year:  buildPillar('year',  yGZ, false, false)
    };
    var pillarOrder = [pillars.hour, pillars.day, pillars.month, pillars.year];

    // ── 五行分布平衡计算（天干 1.0 · 月令 2.0 · 余支 1.2 · 藏干微权 0.35） ──
    var weights = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
    var counts = { '木': 0, '火': 0, '土': 0, '金': 0, '水': 0 };
    pillarOrder.forEach(function (pl) {
      if (pl.unknown) return;
      if (pl.stem) { weights[pl.stem.el] += 1.0; counts[pl.stem.el] += 1; }
      if (pl.branch) {
        weights[pl.branch.el] += (pl.key === 'month' ? 2.0 : 1.2);
        counts[pl.branch.el] += 1;
      }
      (pl.hidden || []).forEach(function (h) {
        if (h.el) weights[h.el] += 0.35;
      });
    });
    var totalW = EL_ORDER.reduce(function (s, k) { return s + weights[k]; }, 0) || 1;
    var elements = EL_ORDER.map(function (k) {
      return {
        key: k,
        zh: EL_INFO[k].zh,
        ko: EL_INFO[k].ko,
        en: EL_INFO[k].en,
        cls: EL_INFO[k].cls,
        color: EL_INFO[k].color,
        count: counts[k],
        pct: Math.round((weights[k] / totalW) * 100)
      };
    });

    // ── 身强 / 中和 / 身弱判定（生助党 = 比劫 + 印星占比） ────────────────
    var dmIdx = EL_ORDER.indexOf(dayMaster.el);
    var sealEl = EL_ORDER[(dmIdx + 4) % 5]; // 生我者为印
    var supportRatio = (weights[dayMaster.el] + weights[sealEl]) / totalW;
    var strength;
    if (supportRatio >= 0.56) {
      strength = { key: 'strong', ko: '신강 (身強)', zh: '身强 · 气盛', en: 'Strong Day Master', ratioPct: Math.round(supportRatio * 100), descKo: '주체성과 추진력이 뚜렷하여 식상·재성으로 에너지를 펼칠 때 빛납니다.', descZh: '日主得助气势充沛，宜借创作表达（食伤）与目标实践（财官）舒展锋芒。', descEn: 'Self-driven and vigorous; flourishes by channeling energy outward into creation.' };
    } else if (supportRatio <= 0.38) {
      strength = { key: 'weak', ko: '신약 (身弱)', zh: '身弱 · 灵秀', en: 'Delicate Day Master', ratioPct: Math.round(supportRatio * 100), descKo: '섬세한 감수성과 유연한 수용력이 돋보이며 인성·비겁의 조력이 힘이 됩니다.', descZh: '日主灵敏细腻、善感善悟，宜借学习滋养（印星）与同好协作（比劫）稳固底气。', descEn: 'Perceptive and nuanced; thrives with nourishment, reflection, and supportive allies.' };
    } else {
      strength = { key: 'balanced', ko: '중화 (中和)', zh: '中和 · 均衡', en: 'Balanced Day Master', ratioPct: Math.round(supportRatio * 100), descKo: '생조와 설기의 균형이 조화로워 환경 변화에도 안정적으로 중심을 잡습니다.', descZh: '生扶与克泄大体平衡，进退张弛有度，易在稳健中渐入佳境。', descEn: 'Harmoniously balanced between inward support and outward expression.' };
    }

    // ── 10 年大运（대운，严格按全球 UTC+8 交节时刻计算） & 今年流年（세운，按立春精确换年） ──
    var nowCst = new Date(Date.now() + 480 * 60000);
    var nowSolCst = SolarLib.fromYmdHms(
      nowCst.getUTCFullYear(), nowCst.getUTCMonth() + 1, nowCst.getUTCDate(),
      nowCst.getUTCHours(), nowCst.getUTCMinutes(), 0
    );
    var nowLunCst = nowSolCst.getLunar();
    var seunGZ = nowLunCst.getYearInGanZhiExact ? nowLunCst.getYearInGanZhiExact() : nowLunCst.getYearInGanZhi();
    // 若当前在立春前（1-2月），流年年份标定对应干支所属岁次
    var curYear = nowCst.getUTCFullYear();
    var midYearGZ = SolarLib.fromYmd(curYear, 6, 15).getLunar().getYearInGanZhi();
    var seunYear = (seunGZ !== midYearGZ && nowCst.getUTCMonth() < 3) ? (curYear - 1) : curYear;

    var daeunList = [];
    try {
      var yun = ecJieQi.getYun(gender === 'male' ? 1 : 0, 2);
      var rawDY = yun.getDaYun(10) || [];
      for (var di = 0; di < rawDY.length; di++) {
        var dy = rawDY[di];
        var dgz = dy.getGanZhi ? dy.getGanZhi() : '';
        if (!dgz || dgz.length < 2) continue;
        var sy = dy.getStartYear(), sa = dy.getStartAge();
        var sMetaD = STEMS[dgz.charAt(0)], bMetaD = BRANCHES[dgz.charAt(1)];
        daeunList.push({
          index: daeunList.length,
          startYear: sy,
          endYear: sy + 9,
          startAge: sa,
          gz: dgz,
          ko: gzToHangul(dgz),
          stem: sMetaD,
          branch: bMetaD,
          god: calcTenGod(dayStemChar, dgz.charAt(0)),
          isCurrent: seunYear >= sy && seunYear <= sy + 9
        });
        if (daeunList.length >= 8) break;
      }
    } catch (_) {}

    // 今年流年（세운：立春精确切换）
    var seun = {
      year: seunYear,
      gz: seunGZ,
      ko: gzToHangul(seunGZ),
      stem: STEMS[seunGZ.charAt(0)],
      branch: BRANCHES[seunGZ.charAt(1)],
      god: calcTenGod(dayStemChar, seunGZ.charAt(0))
    };

    var res = {
      oracleType: 'saju',
      input: {
        year: year, month: month, day: day, hour: hour, minute: minute,
        unknownTime: unknownTime, gender: gender, city: city, lon: lon,
        trueSolar: useTrueSolar, includeEoT: includeEoT, yajasi: yajasiSplit
      },
      timeCorrection: {
        applied: useTrueSolar,
        minutes: totalCorrectionMin,
        lonMinutes: Math.round(lonCorrectionMin * 10) / 10,
        eotMinutes: Math.round(eotMin * 10) / 10,
        rawText: year + '-' + pad2(month) + '-' + pad2(day) + (unknownTime ? '' : (' ' + pad2(hour) + ':' + pad2(minute))),
        adjustedText: ay + '-' + pad2(am) + '-' + pad2(ad) + (unknownTime ? '' : (' ' + pad2(ah) + ':' + pad2(amin))),
        hist: hist
      },
      lunarLabel: (lun.getMonth() < 0 ? '闰' : '') + lun.getMonthInChinese() + '月' + lun.getDayInChinese(),
      pillars: pillars,
      pillarOrder: pillarOrder,
      dayMaster: dayMaster,
      dayVoid: dayVoid,
      yearVoid: yearVoid,
      elements: elements,
      strength: strength,
      daeun: daeunList,
      seun: seun,
      selectedDaeunIdx: -1
    };

    res.chartSummary = buildSajuPromptSummary(res);
    return res;
  }

  function buildSajuPromptSummary(saju, focusDaeunIdx) {
    var p = saju.pillars;
    var pStr = [
      '年柱 ' + p.year.gz + '(' + p.year.ko + '/' + p.year.stemGod.zh + ')',
      '月柱 ' + p.month.gz + '(' + p.month.ko + '/' + p.month.stemGod.zh + ')',
      '日柱 ' + p.day.gz + '(' + p.day.ko + '/日主)',
      p.hour.unknown ? '时柱 未知' : ('时柱 ' + p.hour.gz + '(' + p.hour.ko + '/' + p.hour.stemGod.zh + ')')
    ].join(' · ');
    var elStr = saju.elements.map(function (e) { return e.zh + e.pct + '%'; }).join(' / ');
    var lines = [
      '四柱八字（' + (saju.input.gender === 'male' ? '乾造/男' : '坤造/女') + '）：' + pStr,
      '真太阳时校正：' + (saju.timeCorrection.applied ? (saju.timeCorrection.minutes + '分 · ' + saju.timeCorrection.adjustedText + ' · ' + saju.timeCorrection.hist.eraNoteZh) : '未开启') + ' · ' + (saju.input.yajasi ? '夜子时分离(야자시)' : '早子时合并(조자시)'),
      '日主原型：' + saju.dayMaster.archZh + '（' + saju.strength.zh + ' ' + saju.strength.ratioPct + '%）· 空亡：' + saju.dayVoid,
      '五行分布：' + elStr,
      '今年流年：' + saju.seun.year + ' ' + saju.seun.gz + '(' + saju.seun.ko + ' · ' + saju.seun.god.zh + ')'
    ];
    var fIdx = typeof focusDaeunIdx === 'number' && focusDaeunIdx >= 0 ? focusDaeunIdx : saju.daeun.findIndex(function (d) { return d.isCurrent; });
    if (fIdx >= 0 && saju.daeun[fIdx]) {
      var dy = saju.daeun[fIdx];
      lines.push('关注大运：' + dy.startAge + '岁起（' + dy.startYear + '–' + dy.endYear + '）' + dy.gz + '(' + dy.ko + ' · ' + dy.god.zh + ')');
    }
    return lines.join('\n');
  }

  global.SNC_SAJU_ENGINE = {
    STEMS: STEMS,
    BRANCHES: BRANCHES,
    PRESET_CITIES: PRESET_CITIES,
    getHistoricalStdInfo: getHistoricalStdInfo,
    equationOfTimeMin: equationOfTimeMin,
    calculateSaju: calculateSaju,
    buildSajuPromptSummary: buildSajuPromptSummary
  };
})(typeof window !== 'undefined' ? window : globalThis);
