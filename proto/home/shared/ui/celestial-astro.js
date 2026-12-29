/* ==========================================================================
 * 《无限画布》纯离线实时天文、月相、昼夜弧线与节气引擎 (celestial-astro.js)
 * Zero Network · Zero Dependencies · Jean Meeus + NOAA Solar + JPL Standish
 * Features (Plan A + B):
 *   - Real-time Moon Phase / Illumination / Lunar Age / 42-Cell Month Calendar
 *   - 7 Classical Planets (Sun..Saturn) Geocentric Longitudes & Elongation
 *   - Upcoming Events Countdown (Next Full Moon, New Moon, Solar Term) + Time Travel
 *   - Offline NOAA Sun Rise/Set/Noon/Golden Hour/Blue Hour & Meeus Moon Rise/Set
 *   - Built-in 68 Major Chinese + Global Cities Offline Table & Timezone Fallback
 * Global : window.SNC_ASTRO
 * ========================================================================== */
(function (global) {
  'use strict';

  var DEG = Math.PI / 180;
  var RAD = 180 / Math.PI;
  var SYNODIC_MONTH = 29.530588853;

  function norm360(x) {
    var r = x % 360;
    return r < 0 ? r + 360 : r;
  }

  function julianDay(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    return d.getTime() / 86400000 + 2440587.5;
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function fmtDateStr(d) {
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function fmtMinHM(mins) {
    if (mins == null || !isFinite(mins)) return '--:--';
    var m = Math.round(mins) % 1440;
    if (m < 0) m += 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }

  /* ── 太阳地心真黄经（Meeus Ch.25，精度 < 0.01°） ─────────────────────── */
  function sunLongitude(jd) {
    var T = (jd - 2451545.0) / 36525.0;
    var L0 = norm360(280.46646 + 36000.76983 * T + 0.0003032 * T * T);
    var M = norm360(357.52911 + 35999.05029 * T - 0.0001537 * T * T);
    var Mr = M * DEG;
    var C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(Mr)
          + (0.019993 - 0.000101 * T) * Math.sin(2 * Mr)
          + 0.000289 * Math.sin(3 * Mr);
    return norm360(L0 + C);
  }

  /* ── 月球地心黄经 & 黄纬（Meeus Ch.47 主摄动项） ──────────────────────── */
  function moonEcliptic(jd) {
    var T = (jd - 2451545.0) / 36525.0;
    var Lp = norm360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T);
    var D  = norm360(297.8501921 + 445267.1114034 * T - 0.0018819 * T * T) * DEG;
    var M  = norm360(357.5291092 + 35999.0502909 * T - 0.0001536 * T * T) * DEG;
    var Mp = norm360(134.9633964 + 477198.8675055 * T + 0.0087414 * T * T) * DEG;
    var F  = norm360(93.2720950  + 483202.0175233 * T - 0.0036539 * T * T) * DEG;

    var dLon = 6.288774 * Math.sin(Mp)
             + 1.274027 * Math.sin(2 * D - Mp)
             + 0.658314 * Math.sin(2 * D)
             + 0.213618 * Math.sin(2 * Mp)
             - 0.185116 * Math.sin(M)
             - 0.114332 * Math.sin(2 * F)
             + 0.058793 * Math.sin(2 * D - 2 * Mp)
             + 0.057066 * Math.sin(2 * D - M - Mp)
             + 0.053322 * Math.sin(2 * D + Mp)
             + 0.045758 * Math.sin(2 * D - M)
             - 0.040923 * Math.sin(M - Mp)
             - 0.034720 * Math.sin(D)
             - 0.030383 * Math.sin(M + Mp);
    var lat = 5.128122 * Math.sin(F)
            + 0.280602 * Math.sin(Mp + F)
            + 0.277693 * Math.sin(Mp - F)
            + 0.173237 * Math.sin(2 * D - F);
    return { lon: norm360(Lp + dLon), lat: lat };
  }

  function moonLongitude(jd) {
    return moonEcliptic(jd).lon;
  }

  /* ── JPL Standish J2000 行星轨道根数（地球及水/金/火/木/土） ──────────── */
  var ORBITS = {
    earth:   { a: 1.00000261, da: 0.00000562, e: 0.01671123, de: -0.00004392, I: -0.00001531, dI: -0.01294668, L: 100.46457166, dL: 35999.37244981, w: 102.93768193, dw: 0.32327364, O: 0.0, dO: 0.0 },
    mercury: { a: 0.38709927, da: 0.00000037, e: 0.20563593, de: 0.00001906,  I: 7.00497902,  dI: -0.00594749, L: 252.25032350, dL: 149472.67411175, w: 77.45779628,  dw: 0.16047689, O: 48.33076593,  dO: -0.12534081 },
    venus:   { a: 0.72333566, da: 0.00000390, e: 0.00677672, de: -0.00004107, I: 3.39467605,  dI: -0.00078890, L: 181.97909950, dL: 58517.81538729,  w: 131.60246718, dw: 0.00268329, O: 76.67984255,  dO: -0.27769418 },
    mars:    { a: 1.52371034, da: 0.00001847, e: 0.09339410, de: 0.00007882,  I: 1.84969142,  dI: -0.00813131, L: -4.55343205,  dL: 19140.30268499,  w: -23.94362959, dw: 0.44441088, O: 49.55953891,  dO: -0.29257343 },
    jupiter: { a: 5.20288700, da: -0.00011607,e: 0.04838624, de: -0.00013253, I: 1.30439695,  dI: -0.00183714, L: 34.39644051,  dL: 3034.74612775,   w: 14.72847983,  dw: 0.21252668, O: 100.47390909, dO: 0.20469106 },
    saturn:  { a: 9.53667594, da: -0.00125060,e: 0.05386179, de: -0.00050991, I: 2.48599187,  dI: 0.00193609,  L: 49.95424423,  dL: 1222.49362201,   w: 92.59887831,  dw: -0.41897216,O: 113.66242448, dO: -0.28867794 }
  };

  function helioXYZ(key, T) {
    var o = ORBITS[key];
    var a = o.a + o.da * T;
    var e = o.e + o.de * T;
    var I = (o.I + o.dI * T) * DEG;
    var L = norm360(o.L + o.dL * T);
    var wbar = norm360(o.w + o.dw * T);
    var node = norm360(o.O + o.dO * T);
    var argP = (wbar - node) * DEG;
    var Om = node * DEG;
    var M = norm360(L - wbar) * DEG;

    var E = M + e * Math.sin(M);
    for (var i = 0; i < 6; i++) {
      var dE = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
      E -= dE;
      if (Math.abs(dE) < 1e-7) break;
    }
    var xp = a * (Math.cos(E) - e);
    var yp = a * Math.sqrt(1 - e * e) * Math.sin(E);

    var cosO = Math.cos(Om), sinO = Math.sin(Om);
    var cosW = Math.cos(argP), sinW = Math.sin(argP);
    var cosI = Math.cos(I);

    var x = (cosO * cosW - sinO * sinW * cosI) * xp + (-cosO * sinW - sinO * cosW * cosI) * yp;
    var y = (sinO * cosW + cosO * sinW * cosI) * xp + (-sinO * sinW + cosO * cosW * cosI) * yp;
    return [x, y];
  }

  function geocentricLongitude(planetKey, jd) {
    if (planetKey === 'sun') return sunLongitude(jd);
    if (planetKey === 'moon') return moonLongitude(jd);
    var T = (jd - 2451545.0) / 36525.0;
    var pe = helioXYZ('earth', T);
    var pp = helioXYZ(planetKey, T);
    return norm360(Math.atan2(pp[1] - pe[1], pp[0] - pe[0]) * RAD);
  }

  /* ── 星座、行星、月相、24 节气元表 ──────────────────────────────────── */
  var SIGNS = [
    { key: 'aries',       sym: '♈\uFE0E', zh: '白羊座', en: 'Aries' },
    { key: 'taurus',      sym: '♉\uFE0E', zh: '金牛座', en: 'Taurus' },
    { key: 'gemini',      sym: '♊\uFE0E', zh: '双子座', en: 'Gemini' },
    { key: 'cancer',      sym: '♋\uFE0E', zh: '巨蟹座', en: 'Cancer' },
    { key: 'leo',         sym: '♌\uFE0E', zh: '狮子座', en: 'Leo' },
    { key: 'virgo',       sym: '♍\uFE0E', zh: '处女座', en: 'Virgo' },
    { key: 'libra',       sym: '♎\uFE0E', zh: '天秤座', en: 'Libra' },
    { key: 'scorpio',     sym: '♏\uFE0E', zh: '天蝎座', en: 'Scorpio' },
    { key: 'sagittarius', sym: '♐\uFE0E', zh: '射手座', en: 'Sagittarius' },
    { key: 'capricorn',   sym: '♑\uFE0E', zh: '摩羯座', en: 'Capricorn' },
    { key: 'aquarius',    sym: '♒\uFE0E', zh: '水瓶座', en: 'Aquarius' },
    { key: 'pisces',      sym: '♓\uFE0E', zh: '双鱼座', en: 'Pisces' }
  ];

  var PLANETS = [
    { key: 'sun',     sym: '☉\uFE0E', cssVar: '--astro-c-sun',     color: 'var(--astro-c-sun)',     zh: '太阳', en: 'Sun',     kindZh: '黄道视运动',   kindEn: 'Apparent Ecliptic', periodZh: '回归年 365.24 日', periodEn: '365.24 d tropical year' },
    { key: 'moon',    sym: '☽\uFE0E', cssVar: '--astro-c-moon',    color: 'var(--astro-c-moon)',    zh: '月亮', en: 'Moon',    kindZh: '地球天然卫星', kindEn: 'Natural Satellite', periodZh: '朔望月 29.53 日',  periodEn: '29.53 d synodic cycle' },
    { key: 'mercury', sym: '☿\uFE0E', cssVar: '--astro-c-mercury', color: 'var(--astro-c-mercury)', zh: '水星', en: 'Mercury', kindZh: '类地内行星',   kindEn: 'Inner Terrestrial', periodZh: '公转 87.97 日',    periodEn: '87.97 d orbit' },
    { key: 'venus',   sym: '♀\uFE0E', cssVar: '--astro-c-venus',   color: 'var(--astro-c-venus)',   zh: '金星', en: 'Venus',   kindZh: '类地内行星',   kindEn: 'Inner Terrestrial', periodZh: '公转 224.7 日',    periodEn: '224.7 d orbit' },
    { key: 'mars',    sym: '♂\uFE0E', cssVar: '--astro-c-mars',    color: 'var(--astro-c-mars)',    zh: '火星', en: 'Mars',    kindZh: '类地外行星',   kindEn: 'Outer Terrestrial', periodZh: '公转 687.0 日',    periodEn: '687.0 d orbit' },
    { key: 'jupiter', sym: '♃\uFE0E', cssVar: '--astro-c-jupiter', color: 'var(--astro-c-jupiter)', zh: '木星', en: 'Jupiter', kindZh: '气态巨行星',   kindEn: 'Gas Giant',         periodZh: '公转 11.86 年',    periodEn: '11.86 yr orbit' },
    { key: 'saturn',  sym: '♄\uFE0E', cssVar: '--astro-c-saturn',  color: 'var(--astro-c-saturn)',  zh: '土星', en: 'Saturn',  kindZh: '光环巨行星',   kindEn: 'Ringed Giant',      periodZh: '公转 29.46 年',    periodEn: '29.46 yr orbit' }
  ];

  var SOLAR_TERMS = [
    ['春分','Vernal Equinox'], ['清明','Pure Brightness'], ['谷雨','Grain Rain'],
    ['立夏','Start of Summer'], ['小满','Grain Buds'], ['芒种','Grain in Ear'],
    ['夏至','Summer Solstice'], ['小暑','Minor Heat'], ['大暑','Major Heat'],
    ['立秋','Start of Autumn'], ['处暑','End of Heat'], ['白露','White Dew'],
    ['秋分','Autumnal Equinox'], ['寒露','Cold Dew'], ['霜降','Frost Descent'],
    ['立冬','Start of Winter'], ['小雪','Minor Snow'], ['大雪','Major Snow'],
    ['冬至','Winter Solstice'], ['小寒','Minor Cold'], ['大寒','Major Cold'],
    ['立春','Start of Spring'], ['雨水','Rain Water'], ['惊蛰','Awakening of Insects']
  ];

  var PHASES = [
    { key: 'new',             zh: '朔月 · 新月', en: 'New Moon' },
    { key: 'waxing_crescent', zh: '蛾眉月',      en: 'Waxing Crescent' },
    { key: 'first_quarter',   zh: '上弦月',      en: 'First Quarter' },
    { key: 'waxing_gibbous',  zh: '盈凸月',      en: 'Waxing Gibbous' },
    { key: 'full',            zh: '望月 · 满月', en: 'Full Moon' },
    { key: 'waning_gibbous',  zh: '亏凸月',      en: 'Waning Gibbous' },
    { key: 'last_quarter',    zh: '下弦月',      en: 'Last Quarter' },
    { key: 'waning_crescent', zh: '残月',        en: 'Waning Crescent' }
  ];

  var ROKUYO = [
    { key: 'daian',      zh: '大安', ja: '大安', ko: '대안', en: 'Daian',      isDaian: true,  hintZh: '终日万事吉',         hintJa: '終日万事吉',             hintEn: 'Auspicious all day' },
    { key: 'shakko',     zh: '赤口', ja: '赤口', ko: '적구', en: 'Shakkō',     isDaian: false, hintZh: '午时 11–13 时吉',    hintJa: '11:00–13:00 のみ吉',     hintEn: 'Favorable 11:00–13:00' },
    { key: 'sensho',     zh: '先胜', ja: '先勝', ko: '선승', en: 'Senshō',     isDaian: false, hintZh: '午前吉 · 午后慎',    hintJa: '午前吉・午後凶',         hintEn: 'Morning favorable' },
    { key: 'tomobiki',   zh: '友引', ja: '友引', ko: '우인', en: 'Tomobiki',   isDaian: false, hintZh: '朝夕吉 · 午间避',    hintJa: '朝夕吉・昼凶',           hintEn: 'Morning & evening good' },
    { key: 'senbu',      zh: '先负', ja: '先負', ko: '선부', en: 'Senbu',      isDaian: false, hintZh: '午前静守 · 午后吉',  hintJa: '午前凶・午後吉',         hintEn: 'Afternoon favorable' },
    { key: 'butsumetsu', zh: '佛灭', ja: '仏滅', ko: '불멸', en: 'Butsumetsu', isDaian: false, hintZh: '宜静修内省',         hintJa: '静養・内省向き',         hintEn: 'Rest & reflection' }
  ];

  var ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  var ENG_MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  var ZH_MONTH_SEASON = ['小寒·岁初', '立春·孟春', '惊蛰·仲春', '清明·季春', '立夏·孟夏', '芒种·仲夏', '小暑·季夏', '立秋·孟秋', '白露·仲秋', '寒露·季秋', '立冬·孟冬', '大雪·仲冬'];
  var ORACLE_HIST_KEY = 'snc.oracle.history.v1';

  /* ── 离线城市库（国内 56 + 全球 12 = 68 座常用城市，支持 0 联网秒选） ──── */
  var CITIES = [
    { zh: '北京', en: 'Beijing', lat: 39.9042, lon: 116.4074, tz: 'Asia/Shanghai' },
    { zh: '上海', en: 'Shanghai', lat: 31.2304, lon: 121.4737, tz: 'Asia/Shanghai' },
    { zh: '广州', en: 'Guangzhou', lat: 23.1291, lon: 113.2644, tz: 'Asia/Shanghai' },
    { zh: '深圳', en: 'Shenzhen', lat: 22.5431, lon: 114.0579, tz: 'Asia/Shanghai' },
    { zh: '杭州', en: 'Hangzhou', lat: 30.2741, lon: 120.1551, tz: 'Asia/Shanghai' },
    { zh: '成都', en: 'Chengdu', lat: 30.5728, lon: 104.0668, tz: 'Asia/Shanghai' },
    { zh: '重庆', en: 'Chongqing', lat: 29.5630, lon: 106.5516, tz: 'Asia/Shanghai' },
    { zh: '武汉', en: 'Wuhan', lat: 30.5928, lon: 114.3055, tz: 'Asia/Shanghai' },
    { zh: '南京', en: 'Nanjing', lat: 32.0603, lon: 118.7969, tz: 'Asia/Shanghai' },
    { zh: '西安', en: 'Xian', lat: 34.3416, lon: 108.9398, tz: 'Asia/Shanghai' },
    { zh: '苏州', en: 'Suzhou', lat: 31.2989, lon: 120.5853, tz: 'Asia/Shanghai' },
    { zh: '天津', en: 'Tianjin', lat: 39.0842, lon: 117.2009, tz: 'Asia/Shanghai' },
    { zh: '长沙', en: 'Changsha', lat: 28.2282, lon: 112.9388, tz: 'Asia/Shanghai' },
    { zh: '郑州', en: 'Zhengzhou', lat: 34.7466, lon: 113.6253, tz: 'Asia/Shanghai' },
    { zh: '厦门', en: 'Xiamen', lat: 24.4798, lon: 118.0894, tz: 'Asia/Shanghai' },
    { zh: '青岛', en: 'Qingdao', lat: 36.0671, lon: 120.3826, tz: 'Asia/Shanghai' },
    { zh: '宁波', en: 'Ningbo', lat: 29.8683, lon: 121.5440, tz: 'Asia/Shanghai' },
    { zh: '合肥', en: 'Hefei', lat: 31.8206, lon: 117.2272, tz: 'Asia/Shanghai' },
    { zh: '福州', en: 'Fuzhou', lat: 26.0745, lon: 119.2965, tz: 'Asia/Shanghai' },
    { zh: '昆明', en: 'Kunming', lat: 24.8801, lon: 102.8329, tz: 'Asia/Shanghai' },
    { zh: '沈阳', en: 'Shenyang', lat: 41.8057, lon: 123.4315, tz: 'Asia/Shanghai' },
    { zh: '大连', en: 'Dalian', lat: 38.9140, lon: 121.6147, tz: 'Asia/Shanghai' },
    { zh: '哈尔滨', en: 'Harbin', lat: 45.8038, lon: 126.5349, tz: 'Asia/Shanghai' },
    { zh: '长春', en: 'Changchun', lat: 43.8171, lon: 125.3235, tz: 'Asia/Shanghai' },
    { zh: '济南', en: 'Jinan', lat: 36.6512, lon: 117.1201, tz: 'Asia/Shanghai' },
    { zh: '贵阳', en: 'Guiyang', lat: 26.6470, lon: 106.6302, tz: 'Asia/Shanghai' },
    { zh: '南宁', en: 'Nanning', lat: 22.8170, lon: 108.3665, tz: 'Asia/Shanghai' },
    { zh: '兰州', en: 'Lanzhou', lat: 36.0611, lon: 103.8343, tz: 'Asia/Shanghai' },
    { zh: '乌鲁木齐', en: 'Urumqi', lat: 43.8256, lon: 87.6168, tz: 'Asia/Shanghai' },
    { zh: '拉萨', en: 'Lhasa', lat: 29.6500, lon: 91.1000, tz: 'Asia/Shanghai' },
    { zh: '呼和浩特', en: 'Hohhot', lat: 40.8426, lon: 111.7492, tz: 'Asia/Shanghai' },
    { zh: '银川', en: 'Yinchuan', lat: 38.4872, lon: 106.2309, tz: 'Asia/Shanghai' },
    { zh: '西宁', en: 'Xining', lat: 36.6171, lon: 101.7782, tz: 'Asia/Shanghai' },
    { zh: '海口', en: 'Haikou', lat: 20.0440, lon: 110.1999, tz: 'Asia/Shanghai' },
    { zh: '三亚', en: 'Sanya', lat: 18.2528, lon: 109.5119, tz: 'Asia/Shanghai' },
    { zh: '珠海', en: 'Zhuhai', lat: 22.2710, lon: 113.5767, tz: 'Asia/Shanghai' },
    { zh: '佛山', en: 'Foshan', lat: 23.0215, lon: 113.1214, tz: 'Asia/Shanghai' },
    { zh: '东莞', en: 'Dongguan', lat: 23.0207, lon: 113.7518, tz: 'Asia/Shanghai' },
    { zh: '无锡', en: 'Wuxi', lat: 31.4912, lon: 120.3119, tz: 'Asia/Shanghai' },
    { zh: '常州', en: 'Changzhou', lat: 31.8112, lon: 119.9741, tz: 'Asia/Shanghai' },
    { zh: '南通', en: 'Nantong', lat: 31.9802, lon: 120.8943, tz: 'Asia/Shanghai' },
    { zh: '温州', en: 'Wenzhou', lat: 27.9938, lon: 120.6994, tz: 'Asia/Shanghai' },
    { zh: '嘉兴', en: 'Jiaxing', lat: 30.7468, lon: 120.7555, tz: 'Asia/Shanghai' },
    { zh: '绍兴', en: 'Shaoxing', lat: 30.0297, lon: 120.5802, tz: 'Asia/Shanghai' },
    { zh: '金华', en: 'Jinhua', lat: 29.0791, lon: 119.6474, tz: 'Asia/Shanghai' },
    { zh: '泉州', en: 'Quanzhou', lat: 24.8741, lon: 118.6757, tz: 'Asia/Shanghai' },
    { zh: '烟台', en: 'Yantai', lat: 37.4638, lon: 121.4479, tz: 'Asia/Shanghai' },
    { zh: '潍坊', en: 'Weifang', lat: 36.7067, lon: 119.1618, tz: 'Asia/Shanghai' },
    { zh: '洛阳', en: 'Luoyang', lat: 34.6197, lon: 112.4540, tz: 'Asia/Shanghai' },
    { zh: '南昌', en: 'Nanchang', lat: 28.6829, lon: 115.8582, tz: 'Asia/Shanghai' },
    { zh: '太原', en: 'Taiyuan', lat: 37.8706, lon: 112.5489, tz: 'Asia/Shanghai' },
    { zh: '石家庄', en: 'Shijiazhuang', lat: 38.0428, lon: 114.5149, tz: 'Asia/Shanghai' },
    { zh: '台北', en: 'Taipei', lat: 25.0330, lon: 121.5654, tz: 'Asia/Taipei' },
    { zh: '高雄', en: 'Kaohsiung', lat: 22.6273, lon: 120.3014, tz: 'Asia/Taipei' },
    { zh: '香港', en: 'Hong Kong', lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' },
    { zh: '澳门', en: 'Macau', lat: 22.1987, lon: 113.5439, tz: 'Asia/Macau' },
    { zh: '东京', en: 'Tokyo', lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
    { zh: '首尔', en: 'Seoul', lat: 37.5665, lon: 126.9780, tz: 'Asia/Seoul' },
    { zh: '新加坡', en: 'Singapore', lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' },
    { zh: '伦敦', en: 'London', lat: 51.5072, lon: -0.1276, tz: 'Europe/London' },
    { zh: '巴黎', en: 'Paris', lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
    { zh: '柏林', en: 'Berlin', lat: 52.5200, lon: 13.4050, tz: 'Europe/Berlin' },
    { zh: '马德里', en: 'Madrid', lat: 40.4168, lon: -3.7038, tz: 'Europe/Madrid' },
    { zh: '纽约', en: 'New York', lat: 40.7128, lon: -74.0060, tz: 'America/New_York' },
    { zh: '旧金山', en: 'San Francisco', lat: 37.7749, lon: -122.4194, tz: 'America/Los_Angeles' },
    { zh: '洛杉矶', en: 'Los Angeles', lat: 34.0522, lon: -118.2437, tz: 'America/Los_Angeles' },
    { zh: '多伦多', en: 'Toronto', lat: 43.6532, lon: -79.3832, tz: 'America/Toronto' },
    { zh: '悉尼', en: 'Sydney', lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' }
  ];

  function guessCityFromTimezone() {
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (_) {}
    for (var i = 0; i < CITIES.length; i++) {
      if (CITIES[i].tz === tz) return CITIES[i];
    }
    var offMin = -new Date().getTimezoneOffset(); // e.g. +480 for UTC+8
    if (offMin >= 450 && offMin <= 510) return CITIES[0]; // Beijing
    if (offMin >= 510 && offMin <= 570) return CITIES[56]; // Tokyo
    return CITIES[0];
  }

  function phaseIndexOf(p) {
    if (p < 0.03 || p >= 0.97) return 0;
    if (p < 0.22) return 1;
    if (p < 0.28) return 2;
    if (p < 0.47) return 3;
    if (p < 0.53) return 4;
    if (p < 0.72) return 5;
    if (p < 0.78) return 6;
    return 7;
  }

  function getMoonPhase(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var jd = julianDay(d);
    var sLon = sunLongitude(jd);
    var mLon = moonLongitude(jd);
    var angle = norm360(mLon - sLon);
    var phase = angle / 360.0;
    var illum = (1 - Math.cos(angle * DEG)) * 0.5;
    var age = phase * SYNODIC_MONTH;
    var pIdx = phaseIndexOf(phase);
    var meta = PHASES[pIdx];
    return {
      date: d,
      phase: phase,
      angleDeg: angle,
      illumination: illum,
      illuminationPct: Math.round(illum * 1000) / 10,
      ageDays: Math.round(age * 10) / 10,
      phaseIndex: pIdx,
      phaseKey: meta.key,
      nameZh: meta.zh,
      nameEn: meta.en,
      isWaxing: phase < 0.5
    };
  }

  function signOfLongitude(lon) {
    var n = norm360(lon);
    var idx = Math.floor(n / 30) % 12;
    var degIn = n - idx * 30;
    var dInt = Math.floor(degIn);
    var mInt = Math.floor((degIn - dInt) * 60);
    var s = SIGNS[idx];
    return {
      index: idx,
      key: s.key,
      sym: s.sym,
      zh: s.zh,
      en: s.en,
      deg: degIn,
      degText: dInt + '°' + (mInt < 10 ? '0' : '') + mInt + '′'
    };
  }

  function getSolarTerm(date) {
    var jd = julianDay(date);
    var sLon = sunLongitude(jd);
    var idx = Math.floor(norm360(sLon) / 15) % 24;
    return { index: idx, zh: SOLAR_TERMS[idx][0], en: SOLAR_TERMS[idx][1], sunLon: sLon };
  }

  function getSolarSystemSnapshot(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var jd = julianDay(d);
    var moon = getMoonPhase(d);
    var term = getSolarTerm(d);
    var sLon = sunLongitude(jd);
    var bodies = PLANETS.map(function (pl) {
      var lon = geocentricLongitude(pl.key, jd);
      var sign = signOfLongitude(lon);
      var rel = norm360(lon - sLon);
      var elongDeg = rel <= 180 ? rel : 360 - rel;
      var elongSide = pl.key === 'sun' ? '—' : (rel <= 180 ? 'E' : 'W');
      return {
        key: pl.key,
        sym: pl.sym,
        cssVar: pl.cssVar,
        color: pl.color,
        zh: pl.zh,
        en: pl.en,
        kindZh: pl.kindZh,
        kindEn: pl.kindEn,
        periodZh: pl.periodZh,
        periodEn: pl.periodEn,
        lon: lon,
        elongDeg: Math.round(elongDeg * 10) / 10,
        elongSide: elongSide,
        sign: sign
      };
    });
    return { date: d, jd: jd, moon: moon, solarTerm: term, bodies: bodies };
  }

  /* ── 方案 A：未来关键天象倒计时（下次满月 / 下次新月 / 下个节气） ──────── */
  function findNextCrossing(startDate, targetDeg, fnAngle, maxDays) {
    var base = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate(), 12, 0, 0);
    var t0 = base.getTime();
    var prevDiff = norm360(fnAngle(julianDay(new Date(t0))) - targetDeg);
    if (prevDiff > 180) prevDiff -= 360;
    for (var day = 1; day <= maxDays; day++) {
      var t1 = t0 + day * 86400000;
      var curDiff = norm360(fnAngle(julianDay(new Date(t1))) - targetDeg);
      if (curDiff > 180) curDiff -= 360;
      if (prevDiff <= 0 && curDiff >= 0) {
        var frac = (curDiff - prevDiff) > 1e-6 ? (-prevDiff / (curDiff - prevDiff)) : 0.5;
        var hit = new Date(t0 + (day - 1 + frac) * 86400000);
        var hitMid = new Date(hit.getFullYear(), hit.getMonth(), hit.getDate(), 12, 0, 0);
        var daysLeft = Math.max(0, Math.round((hitMid.getTime() - t0) / 86400000));
        return { date: hitMid, dateStr: fmtDateStr(hitMid), daysLeft: daysLeft };
      }
      prevDiff = curDiff;
    }
    return null;
  }

  function getUpcomingEvents(fromDate) {
    var d = fromDate instanceof Date ? fromDate : new Date(fromDate || Date.now());
    var phaseAngle = function (jd) { return norm360(moonLongitude(jd) - sunLongitude(jd)); };
    var nextFull = findNextCrossing(d, 180, phaseAngle, 34);
    var nextNew = findNextCrossing(d, 0, phaseAngle, 34);

    var curTerm = getSolarTerm(d);
    var nextTermIdx = (curTerm.index + 1) % 24;
    var nextTermLon = nextTermIdx * 15;
    var nextTermHit = findNextCrossing(d, nextTermLon, sunLongitude, 22);
    var nextTerm = nextTermHit ? {
      index: nextTermIdx,
      zh: SOLAR_TERMS[nextTermIdx][0],
      en: SOLAR_TERMS[nextTermIdx][1],
      date: nextTermHit.date,
      dateStr: nextTermHit.dateStr,
      daysLeft: nextTermHit.daysLeft
    } : null;

    return { nextFull: nextFull, nextNew: nextNew, nextTerm: nextTerm };
  }

  /* ── 方案 B：纯离线 NOAA 日出/日落/黄金/蓝调 + Meeus 月出/月落 ─────────── */
  function solarEquatorial(jd) {
    var T = (jd - 2451545.0) / 36525.0;
    var eps = (23.439291 - 0.0130042 * T) * DEG;
    var lam = sunLongitude(jd) * DEG;
    var sinDec = Math.sin(eps) * Math.sin(lam);
    var dec = Math.asin(sinDec);
    var ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    return { ra: ra, dec: dec, eps: eps };
  }

  function gmstRad(jd) {
    var T = (jd - 2451545.0) / 36525.0;
    var deg = norm360(280.46061837 + 360.98564736629 * (jd - 2451545.0) + 0.000387933 * T * T);
    return deg * DEG;
  }

  function sunAltitudeDeg(jd, latDeg, lonDeg) {
    var eq = solarEquatorial(jd);
    var lat = latDeg * DEG;
    var lst = gmstRad(jd) + lonDeg * DEG;
    var H = lst - eq.ra;
    var sinAlt = Math.sin(lat) * Math.sin(eq.dec) + Math.cos(lat) * Math.cos(eq.dec) * Math.cos(H);
    return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD;
  }

  function moonAltitudeDeg(jd, latDeg, lonDeg) {
    var T = (jd - 2451545.0) / 36525.0;
    var eps = (23.439291 - 0.0130042 * T) * DEG;
    var ec = moonEcliptic(jd);
    var lam = ec.lon * DEG;
    var bet = ec.lat * DEG;
    var sinDec = Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam);
    var dec = Math.asin(Math.max(-1, Math.min(1, sinDec)));
    var ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
    var lat = latDeg * DEG;
    var lst = gmstRad(jd) + lonDeg * DEG;
    var H = lst - ra;
    var sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
    return Math.asin(Math.max(-1, Math.min(1, sinAlt))) * RAD;
  }

  function scanCrossings(dayStartMs, altFn, targetAltDeg) {
    var riseMin = null, setMin = null;
    var step = 12; // 12-min coarse step -> 120 samples (<0.3ms)
    var prevAlt = altFn(julianDay(new Date(dayStartMs))) - targetAltDeg;
    for (var m = step; m <= 1440; m += step) {
      var curAlt = altFn(julianDay(new Date(dayStartMs + m * 60000))) - targetAltDeg;
      if ((prevAlt < 0 && curAlt >= 0) || (prevAlt >= 0 && curAlt < 0)) {
        var lo = m - step, hi = m, aLo = prevAlt;
        for (var k = 0; k < 7; k++) {
          var mid = (lo + hi) * 0.5;
          var aMid = altFn(julianDay(new Date(dayStartMs + mid * 60000))) - targetAltDeg;
          if ((aLo < 0 && aMid < 0) || (aLo >= 0 && aMid >= 0)) { lo = mid; aLo = aMid; }
          else { hi = mid; }
        }
        var hit = (lo + hi) * 0.5;
        if (prevAlt < 0 && curAlt >= 0 && riseMin == null) riseMin = hit;
        if (prevAlt >= 0 && curAlt < 0 && setMin == null) setMin = hit;
      }
      prevAlt = curAlt;
    }
    return { rise: riseMin, set: setMin };
  }

  function getTzOffsetMinutes(date, tzName, lonDeg) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    if (tzName && tzName !== 'auto' && typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
      try {
        var fmt = new Intl.DateTimeFormat('en-US', {
          timeZone: tzName,
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit', second: '2-digit',
          hourCycle: 'h23'
        });
        var parts = fmt.formatToParts(d);
        var map = {};
        for (var i = 0; i < parts.length; i++) map[parts[i].type] = parts[i].value;
        var y = parseInt(map.year, 10), mo = parseInt(map.month, 10), da = parseInt(map.day, 10);
        var hh = parseInt(map.hour, 10) % 24, mm = parseInt(map.minute, 10), ss = parseInt(map.second, 10);
        if (isFinite(y) && isFinite(mo) && isFinite(da) && isFinite(hh) && isFinite(mm)) {
          var asUtc = Date.UTC(y, mo - 1, da, hh, mm, isFinite(ss) ? ss : 0);
          return Math.round((asUtc - d.getTime()) / 60000);
        }
      } catch (_) {}
    }
    if (isFinite(lonDeg)) return Math.round(lonDeg / 15) * 60;
    return -d.getTimezoneOffset();
  }

  function getDayNightTimes(date, latDeg, lonDeg, tzName) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var lat = isFinite(latDeg) ? latDeg : 39.9042;
    var lon = isFinite(lonDeg) ? lonDeg : 116.4074;
    // 以目标城市的当地 00:00 为扫描起点（避免选择海外城市时本机时区导致 sunset < sunrise）
    var noonUtc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0));
    var tzOffMin = getTzOffsetMinutes(noonUtc, tzName, lon);
    var dayStartMs = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0) - tzOffMin * 60000;

    var sAlt = function (jd) { return sunAltitudeDeg(jd, lat, lon); };
    var mAlt = function (jd) { return moonAltitudeDeg(jd, lat, lon); };

    var sunRS = scanCrossings(dayStartMs, sAlt, -0.833);
    var civil = scanCrossings(dayStartMs, sAlt, -6.0);
    var gold  = scanCrossings(dayStartMs, sAlt, 6.0);
    var moonRS = scanCrossings(dayStartMs, mAlt, 0.125); // horizon accounting lunar parallax & refraction

    var daylightMin = null;
    if (sunRS.rise != null && sunRS.set != null) {
      var diff = sunRS.set - sunRS.rise;
      if (diff < 0) diff += 1440;
      daylightMin = Math.max(0, Math.min(1440, Math.round(diff)));
    }
    var now = new Date();
    var nowTarget = new Date(now.getTime() + tzOffMin * 60000);
    var isToday = nowTarget.getUTCFullYear() === d.getFullYear() &&
                  nowTarget.getUTCMonth() === d.getMonth() &&
                  nowTarget.getUTCDate() === d.getDate();
    var nowMin = isToday ? (nowTarget.getUTCHours() * 60 + nowTarget.getUTCMinutes()) : 720;
    var curSunAlt = sAlt(julianDay(isToday ? now : new Date(dayStartMs + 720 * 60000)));

    return {
      dateStr: fmtDateStr(d),
      lat: lat,
      lon: lon,
      tzOffsetMin: tzOffMin,
      sunriseMin: sunRS.rise,
      sunsetMin: sunRS.set,
      civilDawnMin: civil.rise,
      civilDuskMin: civil.set,
      goldenMornEndMin: gold.rise,
      goldenEveStartMin: gold.set,
      moonriseMin: moonRS.rise,
      moonsetMin: moonRS.set,
      sunrise: fmtMinHM(sunRS.rise),
      sunset: fmtMinHM(sunRS.set),
      civilDawn: fmtMinHM(civil.rise),
      civilDusk: fmtMinHM(civil.set),
      goldenEve: (gold.set != null && sunRS.set != null) ? (fmtMinHM(gold.set) + '–' + fmtMinHM(sunRS.set)) : '--:--',
      blueEve: (sunRS.set != null && civil.set != null) ? (fmtMinHM(sunRS.set) + '–' + fmtMinHM(civil.set)) : '--:--',
      moonrise: fmtMinHM(moonRS.rise),
      moonset: fmtMinHM(moonRS.set),
      daylightMin: daylightMin,
      nowMin: nowMin,
      isToday: isToday,
      sunAltDeg: Math.round(curSunAlt * 10) / 10,
      source: 'offline'
    };
  }

  /* ── 占卜历史记录按日期聚合（联动 snc.oracle.history.v1） ────────────── */
  function getOracleHistoryMap() {
    var map = {};
    try {
      var raw = global.localStorage && global.localStorage.getItem(ORACLE_HIST_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(arr)) return map;
      for (var i = 0; i < arr.length; i++) {
        var it = arr[i];
        if (!it || !it.ts) continue;
        var d = new Date(it.ts);
        if (isNaN(d.getTime())) continue;
        var ds = fmtDateStr(d);
        if (!map[ds]) map[ds] = [];
        map[ds].push(it);
      }
    } catch (_) {}
    return map;
  }

  function getOracleRecordsForDate(dateOrStr) {
    var ds = typeof dateOrStr === 'string' ? dateOrStr : fmtDateStr(dateOrStr instanceof Date ? dateOrStr : new Date(dateOrStr || Date.now()));
    var map = getOracleHistoryMap();
    return map[ds] || [];
  }

  function resolveSolarLib() {
    if (global.Solar && typeof global.Solar.fromYmd === 'function') return global.Solar;
    try {
      if (global.parent && global.parent !== global && global.parent.Solar && typeof global.parent.Solar.fromYmd === 'function') {
        return global.parent.Solar;
      }
    } catch (_) {}
    return null;
  }

  /* ── 单日干支 / 农历 / 六曜 / 九星（优先复用 lunar.min.js，未加载时优雅降级） */
  function getDayAlmanac(date) {
    var d = date instanceof Date ? date : new Date(date || Date.now());
    var SolarLib = resolveSolarLib();
    var mIdx = d.getMonth();
    var base = {
      dateStr: fmtDateStr(d),
      romanMonth: ROMAN_MONTHS[mIdx],
      engMonth: ENG_MONTHS_SHORT[mIdx],
      seasonZh: ZH_MONTH_SEASON[mIdx],
      hasLunar: false,
      lunarLabel: '',
      lunarMonthCn: '',
      lunarDayCn: '',
      ganZhiYear: '',
      ganZhiMonth: '',
      ganZhiDay: '',
      jieQi: '',
      rokuyo: null,
      nineStar: '',
      yi: [],
      ji: []
    };
    if (!SolarLib) return base;
    try {
      var sol = SolarLib.fromYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
      var lun = sol.getLunar();
      var lm = lun.getMonth();
      var ld = lun.getDay();
      var isLeap = lm < 0;
      var mCn = lun.getMonthInChinese();
      var dCn = lun.getDayInChinese();
      var rkIdx = ((Math.abs(lm) + ld) % 6 + 6) % 6;
      var rk = ROKUYO[rkIdx];
      var ns = '';
      try { ns = lun.getDayNineStar ? String(lun.getDayNineStar().toString() || '') : ''; } catch (_) {}
      var yi = [], ji = [];
      try { yi = lun.getDayYi ? lun.getDayYi().slice(0, 3) : []; } catch (_) {}
      try { ji = lun.getDayJi ? lun.getDayJi().slice(0, 3) : []; } catch (_) {}
      base.hasLunar = true;
      base.lunarMonth = lm;
      base.lunarDay = ld;
      base.lunarMonthCn = (isLeap ? '闰' : '') + mCn + '月';
      base.lunarDayCn = dCn;
      base.lunarLabel = base.lunarMonthCn + dCn;
      base.ganZhiYear = lun.getYearInGanZhi ? lun.getYearInGanZhi() : '';
      base.ganZhiMonth = lun.getMonthInGanZhi ? lun.getMonthInGanZhi() : '';
      base.ganZhiDay = lun.getDayInGanZhi ? lun.getDayInGanZhi() : '';
      base.jieQi = lun.getJieQi ? (lun.getJieQi() || '') : '';
      base.rokuyo = rk;
      base.nineStar = ns;
      base.yi = yi;
      base.ji = ji;
      if (global.SNC_JP_ALMANAC && typeof global.SNC_JP_ALMANAC.getRokuyo === 'function') {
        try {
          var ymdArg = { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
          var jpRk = global.SNC_JP_ALMANAC.getRokuyo(ymdArg);
          var jpNs = global.SNC_JP_ALMANAC.getNineStar(ymdArg);
          base.jpRokuyo = jpRk;
          base.jpNineStar = jpNs;
          if (jpRk) {
            base.rokuyo = Object.assign({}, rk, {
              ja: jpRk.ja, zh: jpRk.zh, ko: jpRk.ko, en: jpRk.en,
              isDaian: jpRk.key === 'daian',
              hintJa: jpRk.hoursJa + ' · ' + jpRk.noteJa,
              hintZh: jpRk.hoursZh + ' · ' + jpRk.noteZh,
              hintEn: jpRk.hoursEn
            });
          }
          if (jpNs && jpNs.day) {
            base.nineStar = jpNs.day.ja;
          }
        } catch (_) {}
      }
    } catch (_) {}
    return base;
  }

  function angDistDeg(a, b) {
    var diff = Math.abs(norm360(a) - norm360(b));
    return diff > 180 ? 360 - diff : diff;
  }

  /* ── 全月天象 / 节气 / 六曜大安 / 占卜历史锚点聚合（驱动 31 日星盘与弧形快选带） */
  function getMonthMarkers(year, monthIndex) {
    var daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    var today = new Date();
    var ty = today.getFullYear(), tm = today.getMonth(), td = today.getDate();
    var oraMap = getOracleHistoryMap();
    var days = [];
    var prevTermIdx = getSolarTerm(new Date(year, monthIndex, 1, 0, 0, 0)).index;

    for (var day = 1; day <= daysInMonth; day++) {
      var dt = new Date(year, monthIndex, day, 12, 0, 0);
      var dtEnd = new Date(year, monthIndex, day + 1, 0, 0, 0);
      var ds = fmtDateStr(dt);
      var moon = getMoonPhase(dt);
      var alm = getDayAlmanac(dt);
      var termHit = null;
      var endTerm = getSolarTerm(dtEnd);
      if (alm && alm.hasLunar) {
        // 已加载 lunar.min.js 时严格以精确交节日期为准，杜绝跨时区或午时采样导致的日期偏差/重复标记
        if (alm.jieQi) {
          for (var ti = 0; ti < SOLAR_TERMS.length; ti++) {
            if (SOLAR_TERMS[ti][0] === alm.jieQi) {
              termHit = { index: ti, zh: SOLAR_TERMS[ti][0], en: SOLAR_TERMS[ti][1] };
              break;
            }
          }
        }
        prevTermIdx = endTerm.index;
      } else if (endTerm.index !== prevTermIdx) {
        termHit = endTerm;
        prevTermIdx = endTerm.index;
      }
      var recs = oraMap[ds] || [];
      days.push({
        day: day,
        date: dt,
        dateStr: ds,
        isToday: year === ty && monthIndex === tm && day === td,
        moon: moon,
        almanac: alm,
        oracleRecords: recs,
        isFull: false,
        isNew: false,
        isFirstQ: false,
        isLastQ: false,
        solarTerm: termHit,
        isDaian: Boolean(alm.rokuyo && alm.rokuyo.isDaian),
        hasOracle: recs.length > 0,
        anchors: [],
        primaryAnchor: ''
      });
    }

    // 精确定位当月朔/望/上弦/下弦峰值单日（避免连续两日重复高亮）
    var targets = [
      { flag: 'isFull',   deg: 180, tol: 14 },
      { flag: 'isNew',    deg: 0,   tol: 14 },
      { flag: 'isFirstQ', deg: 90,  tol: 13 },
      { flag: 'isLastQ',  deg: 270, tol: 13 }
    ];
    targets.forEach(function (tg) {
      for (var i = 0; i < days.length; i++) {
        var dCur = angDistDeg(days[i].moon.angleDeg, tg.deg);
        if (dCur > tg.tol) continue;
        var dPrev = i > 0 ? angDistDeg(days[i - 1].moon.angleDeg, tg.deg) : 999;
        var dNext = i < days.length - 1 ? angDistDeg(days[i + 1].moon.angleDeg, tg.deg) : 999;
        if (dCur <= dPrev && dCur < dNext) {
          days[i][tg.flag] = true;
        }
      }
    });

    var events = [];
    var monthOracleCount = 0;
    days.forEach(function (d) {
      if (d.hasOracle) {
        d.anchors.push('oracle');
        monthOracleCount += d.oracleRecords.length;
        events.push({
          day: d.day, dateStr: d.dateStr, kind: 'oracle',
          labelZh: '签录 · ' + (d.oracleRecords[0].title || ''),
          labelEn: 'Oracle · ' + (d.oracleRecords[0].title || ''),
          labelJa: '占録 · ' + (d.oracleRecords[0].title || ''),
          moon: d.moon, records: d.oracleRecords
        });
      }
      if (d.isFull) {
        d.anchors.push('full');
        events.push({ day: d.day, dateStr: d.dateStr, kind: 'full', labelZh: '望月 · 满月', labelEn: 'Full Moon', labelJa: '満月', moon: d.moon });
      }
      if (d.isNew) {
        d.anchors.push('new');
        events.push({ day: d.day, dateStr: d.dateStr, kind: 'new', labelZh: '朔月 · 新月', labelEn: 'New Moon', labelJa: '新月', moon: d.moon });
      }
      if (d.solarTerm) {
        d.anchors.push('term');
        events.push({ day: d.day, dateStr: d.dateStr, kind: 'term', labelZh: '节气 · ' + d.solarTerm.zh, labelEn: d.solarTerm.en, labelJa: d.solarTerm.zh, moon: d.moon });
      }
      if (d.isFirstQ) {
        d.anchors.push('quarter');
        events.push({ day: d.day, dateStr: d.dateStr, kind: 'quarter', labelZh: '上弦月', labelEn: 'First Quarter', labelJa: '上弦の月', moon: d.moon });
      }
      if (d.isLastQ) {
        d.anchors.push('quarter');
        events.push({ day: d.day, dateStr: d.dateStr, kind: 'quarter', labelZh: '下弦月', labelEn: 'Last Quarter', labelJa: '下弦の月', moon: d.moon });
      }
      if (d.isDaian) {
        d.anchors.push('daian');
        events.push({ day: d.day, dateStr: d.dateStr, kind: 'daian', labelZh: '六曜 · 大安', labelEn: 'Daian', labelJa: '大安', moon: d.moon });
      }
      d.primaryAnchor = d.anchors[0] || '';
    });

    // 统计哪些月份存在历史占卜记录（供 12 月怀表旋钮永久点亮古铜金罗马月标）
    var monthsWithOracle = {};
    Object.keys(oraMap).forEach(function (dsKey) {
      var p = dsKey.split('-');
      if (p.length >= 2 && Number(p[0]) === year) {
        monthsWithOracle[Number(p[1]) - 1] = (monthsWithOracle[Number(p[1]) - 1] || 0) + oraMap[dsKey].length;
      }
    });

    return {
      year: year,
      month: monthIndex,
      romanMonth: ROMAN_MONTHS[monthIndex],
      engMonth: ENG_MONTHS_SHORT[monthIndex],
      seasonZh: ZH_MONTH_SEASON[monthIndex],
      daysInMonth: daysInMonth,
      days: days,
      events: events,
      monthOracleCount: monthOracleCount,
      monthsWithOracle: monthsWithOracle
    };
  }

  /* ── 月相月历数据（42 格：SUN..SAT） ──────────────────────────────────── */
  function getMonthCalendar(year, monthIndex) {
    var first = new Date(year, monthIndex, 1, 12, 0, 0);
    var startDow = first.getDay();
    var gridStart = new Date(year, monthIndex, 1 - startDow, 12, 0, 0);
    var today = new Date();
    var ty = today.getFullYear(), tm = today.getMonth(), td = today.getDate();
    var cells = [];
    for (var i = 0; i < 42; i++) {
      var dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i, 12, 0, 0);
      var inMonth = dt.getMonth() === monthIndex;
      var isToday = dt.getFullYear() === ty && dt.getMonth() === tm && dt.getDate() === td;
      cells.push({
        date: dt,
        day: dt.getDate(),
        inMonth: inMonth,
        isToday: isToday,
        moon: getMoonPhase(dt)
      });
    }
    return { year: year, month: monthIndex, cells: cells };
  }

  function buildMoonLitPath(phase) {
    var p = ((Number(phase) || 0) % 1 + 1) % 1;
    var r = 42, cx = 50, cy = 50;
    var rx = Math.abs(Math.cos(p * 2 * Math.PI)) * r;
    if (p <= 0.015 || p >= 0.985) return '';
    if (p >= 0.485 && p <= 0.515) {
      return 'M ' + cx + ' ' + (cy - r) +
             ' A ' + r + ' ' + r + ' 0 1 1 ' + cx + ' ' + (cy + r) +
             ' A ' + r + ' ' + r + ' 0 1 1 ' + cx + ' ' + (cy - r) + ' Z';
    }
    if (p < 0.5) {
      var sweepT = p < 0.25 ? 0 : 1;
      return 'M ' + cx + ' ' + (cy - r) +
             ' A ' + r + ' ' + r + ' 0 0 1 ' + cx + ' ' + (cy + r) +
             ' A ' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + sweepT + ' ' + cx + ' ' + (cy - r) + ' Z';
    }
    var sweepW = p < 0.75 ? 0 : 1;
    return 'M ' + cx + ' ' + (cy - r) +
           ' A ' + r + ' ' + r + ' 0 0 0 ' + cx + ' ' + (cy + r) +
           ' A ' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + sweepW + ' ' + cx + ' ' + (cy - r) + ' Z';
  }

  var _svgUid = 0;
  function renderMoonSVG(phase, opts) {
    opts = opts || {};
    var size = opts.size || 24;
    var glow = opts.glow !== false;
    var engraved = opts.style === 'engraved';
    var litPath = buildMoonLitPath(phase);
    var gid = 'sncM' + (++_svgUid);

    if (engraved) {
      // 古董铜版蚀刻月相（斜排雕版线 + 暗面微星尘点画 + 古月海轮廓线）
      var eDefs = '<defs>' +
        '<radialGradient id="' + gid + 'ed" cx="38%" cy="32%" r="72%">' +
          '<stop offset="0%" stop-color="var(--astro-moon-dark-hi, #1d2a42)"/>' +
          '<stop offset="100%" stop-color="var(--astro-moon-dark, #0d1423)"/>' +
        '</radialGradient>' +
        '<radialGradient id="' + gid + 'el" cx="38%" cy="32%" r="74%">' +
          '<stop offset="0%" stop-color="var(--astro-moon-lit-hi, #fffdf7)"/>' +
          '<stop offset="68%" stop-color="var(--astro-moon-lit, #f2ead8)"/>' +
          '<stop offset="100%" stop-color="var(--astro-moon-lit-edge, #cdb98e)"/>' +
        '</radialGradient>' +
        '<radialGradient id="' + gid + 'limb" cx="44%" cy="42%" r="58%">' +
          '<stop offset="62%" stop-color="rgba(0,0,0,0)"/>' +
          '<stop offset="100%" stop-color="rgba(26,20,10,0.26)"/>' +
        '</radialGradient>' +
        '<pattern id="' + gid + 'hatch" width="4.5" height="4.5" patternUnits="userSpaceOnUse" patternTransform="rotate(36)">' +
          '<line x1="0" y1="0" x2="0" y2="4.5" stroke="var(--astro-etch-dark, rgba(212,186,130,0.28))" stroke-width="0.72"/>' +
          '<circle cx="2.2" cy="2.2" r="0.5" fill="var(--astro-etch-dark, rgba(212,186,130,0.22))"/>' +
        '</pattern>' +
        '<pattern id="' + gid + 'stip" width="4.8" height="4.8" patternUnits="userSpaceOnUse" patternTransform="rotate(-26)">' +
          '<circle cx="1.2" cy="1.4" r="0.72" fill="var(--astro-etch-lit, rgba(94,72,38,0.36))"/>' +
          '<circle cx="3.7" cy="3.6" r="0.55" fill="var(--astro-etch-lit, rgba(94,72,38,0.28))"/>' +
          '<line x1="0" y1="4.4" x2="4.8" y2="4.4" stroke="var(--astro-etch-lit, rgba(94,72,38,0.16))" stroke-width="0.45"/>' +
        '</pattern>' +
        '<clipPath id="' + gid + 'clip"><circle cx="50" cy="50" r="41.5"/></clipPath>' +
        (litPath ? '<clipPath id="' + gid + 'lclip"><path d="' + litPath + '"/></clipPath>' : '') +
        (glow ? '<filter id="' + gid + 'eg" x="-26%" y="-26%" width="152%" height="152%">' +
          '<feGaussianBlur stdDeviation="2.4" result="b"/>' +
          '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>' +
        '</filter>' : '') +
      '</defs>';

      var mareEtch =
        '<g clip-path="url(#' + gid + 'clip)" opacity="0.96">' +
          '<circle cx="50" cy="50" r="42" fill="url(#' + gid + 'hatch)"/>' +
          '<circle cx="33" cy="34" r="0.95" fill="var(--astro-gold, #d4ba82)" opacity="0.62"/>' +
          '<circle cx="64" cy="41" r="0.75" fill="var(--astro-gold, #d4ba82)" opacity="0.48"/>' +
          '<circle cx="45" cy="67" r="0.85" fill="var(--astro-gold, #d4ba82)" opacity="0.52"/>' +
          (litPath ? '<path d="' + litPath + '" fill="url(#' + gid + 'el)"' + (glow ? ' filter="url(#' + gid + 'eg)"' : '') + '/>' : '') +
          // 亮面古董月海铜版点画、环形山与微球面暗角（严格裁切于亮月区内）
          (litPath ? (
            '<g clip-path="url(#' + gid + 'lclip)">' +
              '<path d="M 24 38 C 31 26, 48 27, 52 38 C 54 46, 41 53, 30 48 C 23 45, 22 41, 24 38 Z" fill="url(#' + gid + 'stip)"/>' +
              '<path d="M 52 43 C 62 37, 75 44, 71 56 C 68 65, 55 66, 51 57 C 48 51, 49 46, 52 43 Z" fill="url(#' + gid + 'stip)"/>' +
              '<path d="M 33 56 C 41 54, 49 60, 47 69 C 45 75, 34 74, 30 67 C 28 62, 29 58, 33 56 Z" fill="url(#' + gid + 'stip)" opacity="0.72"/>' +
              '<circle cx="46" cy="66" r="6.8" fill="none" stroke="var(--astro-etch-lit, rgba(94,72,38,0.38))" stroke-width="0.8" stroke-dasharray="2 1.4"/>' +
              '<circle cx="60" cy="33" r="4.5" fill="none" stroke="var(--astro-etch-lit, rgba(94,72,38,0.32))" stroke-width="0.75"/>' +
              '<circle cx="35" cy="38" r="3.4" fill="none" stroke="var(--astro-etch-lit, rgba(94,72,38,0.28))" stroke-width="0.65"/>' +
              '<circle cx="50" cy="50" r="42" fill="url(#' + gid + 'limb)"/>' +
            '</g>'
          ) : '') +
        '</g>';

      var outerRing = opts.ring === false ? '' :
        '<circle cx="50" cy="50" r="45.2" fill="none" stroke="var(--astro-gold-line, rgba(212,186,130,0.34))" stroke-width="0.7" stroke-dasharray="1.5 2.4"/>';

      return '<svg class="snc-moon-svg is-engraved" viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true">' +
        eDefs +
        outerRing +
        '<circle cx="50" cy="50" r="42" fill="url(#' + gid + 'ed)" stroke="var(--astro-moon-rim, rgba(212,186,130,0.52))" stroke-width="1.4"/>' +
        mareEtch +
        '<circle cx="50" cy="50" r="42" fill="none" stroke="var(--astro-moon-rim, rgba(212,186,130,0.52))" stroke-width="1.2"/>' +
      '</svg>';
    }

    var defs = '<defs>' +
      '<radialGradient id="' + gid + 'd" cx="38%" cy="32%" r="72%">' +
        '<stop offset="0%" stop-color="var(--astro-moon-dark-hi, #1a335c)"/>' +
        '<stop offset="100%" stop-color="var(--astro-moon-dark, #0b1b3a)"/>' +
      '</radialGradient>' +
      '<radialGradient id="' + gid + 'l" cx="36%" cy="30%" r="74%">' +
        '<stop offset="0%" stop-color="var(--astro-moon-lit-hi, #ffffff)"/>' +
        '<stop offset="72%" stop-color="var(--astro-moon-lit, #eef6ff)"/>' +
        '<stop offset="100%" stop-color="var(--astro-moon-lit-edge, #c8ddf6)"/>' +
      '</radialGradient>' +
      (glow ? '<filter id="' + gid + 'g" x="-30%" y="-30%" width="160%" height="160%">' +
        '<feGaussianBlur stdDeviation="3.4" result="b"/>' +
        '<feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>' +
      '</filter>' : '') +
      '</defs>';

    return '<svg class="snc-moon-svg" viewBox="0 0 100 100" width="' + size + '" height="' + size + '" aria-hidden="true">' +
      defs +
      '<circle cx="50" cy="50" r="42" fill="url(#' + gid + 'd)" stroke="var(--astro-moon-rim, rgba(143,168,207,0.42))" stroke-width="2.2"/>' +
      '<circle cx="38" cy="40" r="7" fill="rgba(255,255,255,0.045)"/>' +
      '<circle cx="60" cy="58" r="10" fill="rgba(255,255,255,0.035)"/>' +
      (litPath ? '<path d="' + litPath + '" fill="url(#' + gid + 'l)"' + (glow ? ' filter="url(#' + gid + 'g)"' : '') + '/>' : '') +
    '</svg>';
  }

  function formatSkySummary(date, isZh, loc) {
    var snap = getSolarSystemSnapshot(date);
    var m = snap.moon;
    var sun = snap.bodies[0];
    var moonB = snap.bodies[1];
    var dn = loc ? getDayNightTimes(date, loc.lat, loc.lon, loc.tz) : null;
    if (isZh !== false) {
      var tail = dn ? (' · ' + (loc.zh || loc.name || '') + ' 日出 ' + dn.sunrise + ' / 日落 ' + dn.sunset) : '';
      return fmtDateStr(snap.date) + ' · ' + m.nameZh + '（光照 ' + m.illuminationPct + '% · 月龄 ' + m.ageDays + '日）· ' +
        snap.solarTerm.zh + ' · 太阳 ' + sun.sign.zh + ' ' + sun.sign.degText + ' · 月亮 ' + moonB.sign.zh + ' ' + moonB.sign.degText + tail;
    }
    var tailEn = dn ? (' · ' + (loc.en || loc.name || '') + ' Sunrise ' + dn.sunrise + ' / Sunset ' + dn.sunset) : '';
    return fmtDateStr(snap.date) + ' · ' + m.nameEn + ' (' + m.illuminationPct + '% lit · Age ' + m.ageDays + 'd) · ' +
      snap.solarTerm.en + ' · Sun ' + sun.sign.en + ' ' + sun.sign.degText + ' · Moon ' + moonB.sign.en + ' ' + moonB.sign.degText + tailEn;
  }

  global.SNC_ASTRO = {
    SIGNS: SIGNS,
    PLANETS: PLANETS,
    PHASES: PHASES,
    ROKUYO: ROKUYO,
    ROMAN_MONTHS: ROMAN_MONTHS,
    ENG_MONTHS_SHORT: ENG_MONTHS_SHORT,
    SOLAR_TERMS: SOLAR_TERMS,
    CITIES: CITIES,
    julianDay: julianDay,
    guessCityFromTimezone: guessCityFromTimezone,
    getMoonPhase: getMoonPhase,
    getSolarTerm: getSolarTerm,
    getSolarSystemSnapshot: getSolarSystemSnapshot,
    getUpcomingEvents: getUpcomingEvents,
    getDayNightTimes: getDayNightTimes,
    getMonthCalendar: getMonthCalendar,
    getDayAlmanac: getDayAlmanac,
    getMonthMarkers: getMonthMarkers,
    getOracleHistoryMap: getOracleHistoryMap,
    getOracleRecordsForDate: getOracleRecordsForDate,
    renderMoonSVG: renderMoonSVG,
    formatSkySummary: formatSkySummary
  };
})(window);
