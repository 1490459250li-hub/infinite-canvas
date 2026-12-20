/**
 * ============================================================================
 * 《天工浑仪 v19》离线历法与物候数据模块
 * File: tiangong-almanac-data.js
 * Specs: 零外链、零依赖、浏览器直接挂载 window.SNC_TIANGONG_ALMANAC
 *
 * 历法与易象基准：
 * - 太阳黄经 (sunLonDeg)：以定气法立春 315° 起算，每气 15°，至大寒 300° 终
 * - 十二星次 (cnStation)：依《汉书·律历志》与北宋天文星次配属，每星次统二气
 * - 十二辟卦 (sovereignHex)：依京氏十二消息卦；binKey 为 6 位二进制串，
 *   自左向右对应【初爻 → 上爻】（"1" 为阳爻 —，"0" 为阴爻 --）
 * - 七十二候 (pentads)：参校《逸周书·时训解》《礼记·月令》与北宋《纪元历》通行本
 * ============================================================================
 */
(function (global) {
  "use strict";

  /** @type {ReadonlyArray<Object>} 完整二十四节气与七十二候历表（立春 -> 大寒） */
  const SOLAR_TERMS_24 = Object.freeze([
    {
      index: 0,
      name: "立春",
      sunLonDeg: 315,
      season: "春",
      cnStation: "娵訾",
      sovereignHex: { name: "地天泰", shortName: "泰", symbol: "䷊", binKey: "111000" },
      pentads: ["东风解冻", "蛰虫始振", "鱼陟负冰"],
      phenologyPoetic: "东风解冻，蛰虫初醒。河冰未泮而游鱼负霜，天地一阳舒展。",
      colorAccent: "#8FA99E" // 汝窑天青
    },
    {
      index: 1,
      name: "雨水",
      sunLonDeg: 330,
      season: "春",
      cnStation: "娵訾",
      sovereignHex: { name: "地天泰", shortName: "泰", symbol: "䷊", binKey: "111000" },
      pentads: ["獭祭鱼", "候雁北", "草木萌动"],
      phenologyPoetic: "水獭陈鱼祭岸，候雁北归云路。细雨濡润冻土，草木皆含新芽。",
      colorAccent: "#6B8E9B" // 官窑粉青
    },
    {
      index: 2,
      name: "惊蛰",
      sunLonDeg: 345,
      season: "春",
      cnStation: "降娄",
      sovereignHex: { name: "雷天大壮", shortName: "大壮", symbol: "䷡", binKey: "111100" },
      pentads: ["桃始华", "仓庚鸣", "鹰化为鸠"],
      phenologyPoetic: "桃夭初绽红霞，仓庚啭鸣深柳。惊雷震蛰醒山川，鸷鹰敛翼化鸠。",
      colorAccent: "#C46E5B" // 钧窑海棠红
    },
    {
      index: 3,
      name: "春分",
      sunLonDeg: 0,
      season: "春",
      cnStation: "降娄",
      sovereignHex: { name: "雷天大壮", shortName: "大壮", symbol: "䷡", binKey: "111100" },
      pentads: ["玄鸟至", "雷乃发声", "始电"],
      phenologyPoetic: "玄鸟衔泥入梁，雷声初动云端。昼夜均分赤道，电光破霭映春川。",
      colorAccent: "#7BA289" // 龙泉梅子青
    },
    {
      index: 4,
      name: "清明",
      sunLonDeg: 15,
      season: "春",
      cnStation: "大梁",
      sovereignHex: { name: "泽天夬", shortName: "夬", symbol: "䷪", binKey: "111110" },
      pentads: ["桐始华", "田鼠化为鴽", "虹始见"],
      phenologyPoetic: "白桐吐蕊清风，田鼠潜形化鴽。新霁长虹挂碧落，山河气清景明。",
      colorAccent: "#96B5A5" // 影青鸭卵青
    },
    {
      index: 5,
      name: "谷雨",
      sunLonDeg: 30,
      season: "春",
      cnStation: "大梁",
      sovereignHex: { name: "泽天夬", shortName: "夬", symbol: "䷪", binKey: "111110" },
      pentads: ["萍始生", "鸣鸠拂其羽", "戴胜降于桑"],
      phenologyPoetic: "浮萍生于春池，鸣鸠拂羽唤晴。戴胜栖桑催农务，膏雨润泽百谷。",
      colorAccent: "#5D8A78" // 龙泉豆青
    },
    {
      index: 6,
      name: "立夏",
      sunLonDeg: 45,
      season: "夏",
      cnStation: "实沈",
      sovereignHex: { name: "乾为天", shortName: "乾", symbol: "䷀", binKey: "111111" },
      pentads: ["蝼蝈鸣", "蚯蚓出", "王瓜生"],
      phenologyPoetic: "蝼蝈鸣于清沼，蚯蚓翻土出穴。王瓜蔓引翠藤长，熏风渐送初夏。",
      colorAccent: "#A35C48" // 建窑柿红赭
    },
    {
      index: 7,
      name: "小满",
      sunLonDeg: 60,
      season: "夏",
      cnStation: "实沈",
      sovereignHex: { name: "乾为天", shortName: "乾", symbol: "䷀", binKey: "111111" },
      pentads: ["苦菜秀", "靡草死", "麦秋至"],
      phenologyPoetic: "苦菜挺秀田塍，靡草畏阳而枯。麦浪初黄盈野，万物小得盈满。",
      colorAccent: "#C9A45B" // 哥窑米黄
    },
    {
      index: 8,
      name: "芒种",
      sunLonDeg: 75,
      season: "夏",
      cnStation: "鹑首",
      sovereignHex: { name: "天风姤", shortName: "姤", symbol: "䷫", binKey: "011111" },
      pentads: ["螳螂生", "鵙始鸣", "反舌无声"],
      phenologyPoetic: "螳螂破壳而出，伯劳感阴始鸣。反舌敛声绿荫深，有芒之谷可稼。",
      colorAccent: "#B88B4A" // 雄黄赭金
    },
    {
      index: 9,
      name: "夏至",
      sunLonDeg: 90,
      season: "夏",
      cnStation: "鹑首",
      sovereignHex: { name: "天风姤", shortName: "姤", symbol: "䷫", binKey: "011111" },
      pentads: ["鹿角解", "蜩始鸣", "半夏生"],
      phenologyPoetic: "鹿角感阴而解，高蜩曳韵枝头。半夏生于幽泽，日极北而影最短。",
      colorAccent: "#B34235" // 银朱祭红
    },
    {
      index: 10,
      name: "小暑",
      sunLonDeg: 105,
      season: "夏",
      cnStation: "鹑火",
      sovereignHex: { name: "天山遁", shortName: "遁", symbol: "䷠", binKey: "001111" },
      pentads: ["温风至", "蟋蟀居壁", "鹰始挚"],
      phenologyPoetic: "温风拂过重檐，蟋蟀避暑居壁。雏鹰搏风试清霄，伏气渐蒸云壑。",
      colorAccent: "#C86D44" // 珊瑚雄精
    },
    {
      index: 11,
      name: "大暑",
      sunLonDeg: 120,
      season: "夏",
      cnStation: "鹑火",
      sovereignHex: { name: "天山遁", shortName: "遁", symbol: "䷠", binKey: "001111" },
      pentads: ["腐草为萤", "土润溽暑", "大雨时行"],
      phenologyPoetic: "腐草化萤流夜，湿土蒸云溽暑。滂沱骤雨洗炎威，荷风一枕生凉。",
      colorAccent: "#9B3B3F" // 钧窑玫瑰紫
    },
    {
      index: 12,
      name: "立秋",
      sunLonDeg: 135,
      season: "秋",
      cnStation: "鹑尾",
      sovereignHex: { name: "天地否", shortName: "否", symbol: "䷋", binKey: "000111" },
      pentads: ["凉风至", "白露降", "寒蝉鸣"],
      phenologyPoetic: "凉风忽起梧桐，白露微凝草末。寒蝉咽韵诉西风，清商暗换岁华。",
      colorAccent: "#B69A6B" // 定窑牙黄
    },
    {
      index: 13,
      name: "处暑",
      sunLonDeg: 150,
      season: "秋",
      cnStation: "鹑尾",
      sovereignHex: { name: "天地否", shortName: "否", symbol: "䷋", binKey: "000111" },
      pentads: ["鹰乃祭鸟", "天地始肃", "禾乃登"],
      phenologyPoetic: "秋鹰陈鸟祭天，川原肃气渐凝。嘉禾低穗待金镰，残暑至此潜藏。",
      colorAccent: "#A67C52" // 吉州玳瑁褐
    },
    {
      index: 14,
      name: "白露",
      sunLonDeg: 165,
      season: "秋",
      cnStation: "寿星",
      sovereignHex: { name: "风地观", shortName: "观", symbol: "䷓", binKey: "000011" },
      pentads: ["鸿雁来", "玄鸟归", "群鸟养羞"],
      phenologyPoetic: "鸿雁排云初来，玄鸟辞巢南归。群鸟衔珍储寒粮，玉露宵凝葭苇。",
      colorAccent: "#A8B7BC" // 钧窑月白
    },
    {
      index: 15,
      name: "秋分",
      sunLonDeg: 180,
      season: "秋",
      cnStation: "寿星",
      sovereignHex: { name: "风地观", shortName: "观", symbol: "䷓", binKey: "000011" },
      pentads: ["雷始收声", "蛰虫坯户", "水始涸"],
      phenologyPoetic: "雷电敛声归蛰，百虫培土封户。秋水始涸映长天，昼夜复平星汉。",
      colorAccent: "#C29248" // 雌黄秋葵
    },
    {
      index: 16,
      name: "寒露",
      sunLonDeg: 195,
      season: "秋",
      cnStation: "大火",
      sovereignHex: { name: "山地剥", shortName: "剥", symbol: "䷖", binKey: "000001" },
      pentads: ["鸿雁来宾", "雀入大水为蛤", "菊有黄华"],
      phenologyPoetic: "鸿雁来宾云际，寒雀入水化蛤。东篱黄菊傲霜开，露气澄澈将凝。",
      colorAccent: "#7A8B99" // 哥窑灰青
    },
    {
      index: 17,
      name: "霜降",
      sunLonDeg: 210,
      season: "秋",
      cnStation: "大火",
      sovereignHex: { name: "山地剥", shortName: "剥", symbol: "䷖", binKey: "000001" },
      pentads: ["豺乃祭兽", "草木黄落", "蛰虫咸俯"],
      phenologyPoetic: "豺狼祭兽山林，草木黄落萧疏。蛰虫咸俯入深壤，严霜一夜染枫。",
      colorAccent: "#9E4B3E" // 郎窑朱赭
    },
    {
      index: 18,
      name: "立冬",
      sunLonDeg: 225,
      season: "冬",
      cnStation: "析木",
      sovereignHex: { name: "坤为地", shortName: "坤", symbol: "䷁", binKey: "000000" },
      pentads: ["水始冰", "地始冻", "雉入大水为蜃"],
      phenologyPoetic: "寒池初结薄冰，朔风渐冻平芜。野雉入海化大蜃，万物敛藏归根。",
      colorAccent: "#4A5D6E" // 霁蓝头青
    },
    {
      index: 19,
      name: "小雪",
      sunLonDeg: 240,
      season: "冬",
      cnStation: "析木",
      sovereignHex: { name: "坤为地", shortName: "坤", symbol: "䷁", binKey: "000000" },
      pentads: ["虹藏不见", "天气上升地气下降", "闭塞而成冬"],
      phenologyPoetic: "长虹隐迹苍穹，阴阳不交各归。天地闭塞而成冬，密云微霰飘零。",
      colorAccent: "#8C9BA5" // 定窑影白灰
    },
    {
      index: 20,
      name: "大雪",
      sunLonDeg: 255,
      season: "冬",
      cnStation: "星纪",
      sovereignHex: { name: "地雷复", shortName: "复", symbol: "䷗", binKey: "100000" },
      pentads: ["鹖鴠不鸣", "虎始交", "荔挺出"],
      phenologyPoetic: "寒号敛声不鸣，猛虎感阴始交。荔挺破寒吐翠芽，素雪纷飞覆瓦。",
      colorAccent: "#3D4E5E" // 墨青青花
    },
    {
      index: 21,
      name: "冬至",
      sunLonDeg: 270,
      season: "冬",
      cnStation: "星纪",
      sovereignHex: { name: "地雷复", shortName: "复", symbol: "䷗", binKey: "100000" },
      pentads: ["蚯蚓结", "麋角解", "水泉动"],
      phenologyPoetic: "蚯蚓蜷结冻土，麋角感阳而解。幽壑水泉暗涌温，一阳来复黄钟。",
      colorAccent: "#2E3A47" // 建窑曜变玄青
    },
    {
      index: 22,
      name: "小寒",
      sunLonDeg: 285,
      season: "冬",
      cnStation: "玄枵",
      sovereignHex: { name: "地泽临", shortName: "临", symbol: "䷒", binKey: "110000" },
      pentads: ["雁北乡", "鹊始巢", "雉始雊"],
      phenologyPoetic: "旅雁感阳北乡，灵鹊衔枝始巢。山雉振羽鸣寒林，梅梢暗度清香。",
      colorAccent: "#566B7A" // 苍青寒釉
    },
    {
      index: 23,
      name: "大寒",
      sunLonDeg: 300,
      season: "冬",
      cnStation: "玄枵",
      sovereignHex: { name: "地泽临", shortName: "临", symbol: "䷒", binKey: "110000" },
      pentads: ["鸡始乳", "征鸟厉疾", "水泽腹坚"],
      phenologyPoetic: "家鸡感春始乳，征鸟厉疾凌空。冰坚水泽至腹心，岁律将穷迎春。",
      colorAccent: "#6E7B85" // 磁州窑雪灰
    }
  ]);

  /**
   * 6 条浑仪各环篆刻巡游铭文（参仿北宋苏颂《新仪象法要》及历代浑仪铭制）
   * 每条严格控制于 10~18 字之间
   */
  const ARMILLARY_INSCRIPTIONS = Object.freeze([
    {
      id: "ring-equator",
      ring: "赤道环",
      text: "璇玑玉衡，以齐七政，周天如轮。"
    },
    {
      id: "ring-ecliptic",
      ring: "黄道环",
      text: "日躔黄道，寒暑代谢，岁功乃成。"
    },
    {
      id: "ring-horizon",
      ring: "地平环",
      text: "天圆地方，四维既正，八极归衡。"
    },
    {
      id: "ring-ke",
      ring: "百刻环",
      text: "激水运枢，昼夜百刻，毫厘不爽。"
    },
    {
      id: "ring-meridian",
      ring: "子午环",
      text: "南北极枢，中星定度，历象咸昭。"
    },
    {
      id: "ring-axis",
      ring: "天衡轴",
      text: "观象授时，天工开物，器以载道。"
    }
  ]);

  /**
   * 天工浑仪十二辟卦签谕（与 SOLAR_TERMS_24[].sovereignHex.binKey 精确对应）
   * 供首页卦象轮盘推演、节气换令题签与每日观象交互调用
   */
  const TIANGONG_ORACLES = Object.freeze([
    {
      id: 1,
      binKey: "111000",
      hexName: "地天泰",
      symbol: "䷊",
      lunarMonth: "寅月",
      cnStation: "娵訾",
      omen: "天地交泰 · 万象启新",
      oracle: "三阳开泰，阴阳和畅；草木萌达，百事咸亨。",
      counsel: "宜立纲陈纪、启程谋始，以柔承刚而顺天时。"
    },
    {
      id: 2,
      binKey: "111100",
      hexName: "雷天大壮",
      symbol: "䷡",
      lunarMonth: "卯月",
      cnStation: "降娄",
      omen: "雷震天行 · 刚健中正",
      oracle: "阳气大壮，震雷发声；非礼弗履，守正乃久。",
      counsel: "宜锐意进取、破旧立新，然须节其过刚以持盈。"
    },
    {
      id: 3,
      binKey: "111110",
      hexName: "泽天夬",
      symbol: "䷪",
      lunarMonth: "辰月",
      cnStation: "大梁",
      omen: "扬庭决断 · 泽润清霄",
      oracle: "五阳决阴，明辨是非；居德则忌，施禄及下。",
      counsel: "宜果敢断疑、革除积弊，功成之时当慎微防骄。"
    },
    {
      id: 4,
      binKey: "111111",
      hexName: "乾为天",
      symbol: "䷀",
      lunarMonth: "巳月",
      cnStation: "实沈",
      omen: "纯阳鼎盛 · 自强不息",
      oracle: "天行健朗，云行雨施；潜见跃飞，各安其位。",
      counsel: "宜奋发有为、笃行大业，盛极须知亢龙有悔之戒。"
    },
    {
      id: 5,
      binKey: "011111",
      hexName: "天风姤",
      symbol: "䷫",
      lunarMonth: "午月",
      cnStation: "鹑首",
      omen: "一阴初生 · 见微知著",
      oracle: "天下有风，施命诰四方；微阴既萌，履霜知渐。",
      counsel: "宜布令修文、察微防渐，顺势调和而不失其本。"
    },
    {
      id: 6,
      binKey: "001111",
      hexName: "天山遁",
      symbol: "䷠",
      lunarMonth: "未月",
      cnStation: "鹑火",
      omen: "藏锋避暑 · 远小不恶",
      oracle: "天下有山，君子知退；嘉遁贞吉，以退为守。",
      counsel: "宜敛耀养晦、暂避锋芒，于纷扰中留白以待清风。"
    },
    {
      id: 7,
      binKey: "000111",
      hexName: "天地否",
      symbol: "䷋",
      lunarMonth: "申月",
      cnStation: "鹑尾",
      omen: "俭德避难 · 蓄势待倾",
      oracle: "天地不交，肃气渐行；君子俭德，不可荣以禄。",
      counsel: "宜固本修内、收敛浮华，静待否极泰来之转机。"
    },
    {
      id: 8,
      binKey: "000011",
      hexName: "风地观",
      symbol: "䷓",
      lunarMonth: "酉月",
      cnStation: "寿星",
      omen: "省方观民 · 鉴古知今",
      oracle: "风行地上，仰观天文；俯察地理，盥而不荐。",
      counsel: "宜沉心省察、校订度衡，观万物之盈虚而明进退。"
    },
    {
      id: 9,
      binKey: "000001",
      hexName: "山地剥",
      symbol: "䷖",
      lunarMonth: "戌月",
      cnStation: "大火",
      omen: "硕果不食 · 厚下安宅",
      oracle: "山附于地，群木剥落；一阳在上，硕果留种。",
      counsel: "宜删繁就简、裁减浮冗，护持根柢以待来春萌发。"
    },
    {
      id: 10,
      binKey: "000000",
      hexName: "坤为地",
      symbol: "䷁",
      lunarMonth: "亥月",
      cnStation: "析木",
      omen: "厚德载物 · 归藏守静",
      oracle: "地势坤厚，含弘光大；牝马之贞，先迷后得。",
      counsel: "宜休养生息、积蓄资粮，以包容静谧承托万机。"
    },
    {
      id: 11,
      binKey: "100000",
      hexName: "地雷复",
      symbol: "䷗",
      lunarMonth: "子月",
      cnStation: "星纪",
      omen: "一阳来复 · 黄钟启律",
      oracle: "雷在地中，先王闭关；七日来复，可见天地之心。",
      counsel: "宜静坐涵养、温故知新，细护初生微阳切勿躁进。"
    },
    {
      id: 12,
      binKey: "110000",
      hexName: "地泽临",
      symbol: "䷒",
      lunarMonth: "丑月",
      cnStation: "玄枵",
      omen: "二阳浸长 · 容保无穷",
      oracle: "泽上有地，教思无穷；阳气渐临，岁律将新。",
      counsel: "宜筹策来年、惠下敦仁，乘阳长之势从容布新局。"
    }
  ]);

  /* ==========================================================================
   * 自检断言（Self-Verification Assertions）
   * 强校验：24 节气完整性、72 候非空性、黄经度数、短跋与铭文字数区间、辟卦映射
   * ========================================================================== */
  (function verifyAlmanacIntegrity() {
    function assert(condition, message) {
      if (!condition) {
        throw new Error("[SNC_TIANGONG_ALMANAC Self-Check Failed] " + message);
      }
    }

    assert(
      Array.isArray(SOLAR_TERMS_24) && SOLAR_TERMS_24.length === 24,
      "SOLAR_TERMS_24 必须精确包含 24 个节气项，当前长度：" + SOLAR_TERMS_24.length
    );

    const oracleBinKeys = new Set(TIANGONG_ORACLES.map(function (o) { return o.binKey; }));
    const hexColorRegex = /^#[0-9A-Fa-f]{6}$/;
    const binKeyRegex = /^[01]{6}$/;
    let totalValidPentads = 0;

    SOLAR_TERMS_24.forEach(function (term, idx) {
      const expectedLon = (315 + idx * 15) % 360;
      assert(term.index === idx, "节气 index 异常：" + term.name);
      assert(
        term.sunLonDeg === expectedLon,
        term.name + " 黄经应为 " + expectedLon + "°，实际为 " + term.sunLonDeg + "°"
      );
      assert(
        term.season === "春" || term.season === "夏" || term.season === "秋" || term.season === "冬",
        term.name + " season 非法：" + term.season
      );
      assert(
        typeof term.cnStation === "string" && term.cnStation.trim().length > 0,
        term.name + " 缺少十二星次 cnStation"
      );
      assert(
        term.sovereignHex &&
          typeof term.sovereignHex.name === "string" &&
          binKeyRegex.test(term.sovereignHex.binKey) &&
          oracleBinKeys.has(term.sovereignHex.binKey),
        term.name + " 辟卦 sovereignHex 或 binKey 校验失败"
      );
      assert(
        Array.isArray(term.pentads) && term.pentads.length === 3,
        term.name + " pentads 必须为长度 3 的数组"
      );

      term.pentads.forEach(function (p, pIdx) {
        assert(
          typeof p === "string" && p.trim().length > 0,
          term.name + " 第 " + (pIdx + 1) + " 候为空"
        );
        totalValidPentads += 1;
      });

      const poeticLen = term.phenologyPoetic.length;
      assert(
        typeof term.phenologyPoetic === "string" && poeticLen >= 22 && poeticLen <= 30,
        term.name + " 物候短跋字数需在 22~30 字之间，当前：" + poeticLen
      );
      assert(
        hexColorRegex.test(term.colorAccent),
        term.name + " colorAccent 非法 Hex：" + term.colorAccent
      );
    });

    assert(
      totalValidPentads === 72,
      "总物候数必须精确为 24 × 3 = 72 候，当前：" + totalValidPentads
    );

    assert(
      Array.isArray(ARMILLARY_INSCRIPTIONS) && ARMILLARY_INSCRIPTIONS.length === 6,
      "ARMILLARY_INSCRIPTIONS 必须包含 6 条铭文"
    );

    ARMILLARY_INSCRIPTIONS.forEach(function (item, idx) {
      const len = item && typeof item.text === "string" ? item.text.length : 0;
      assert(
        len >= 10 && len <= 18,
        "第 " + (idx + 1) + " 条浑仪铭文字数需在 10~18 字之间，当前：" + len
      );
    });

    assert(
      Array.isArray(TIANGONG_ORACLES) && TIANGONG_ORACLES.length === 12,
      "TIANGONG_ORACLES 必须包含完整的 12 条辟卦签谕"
    );
  })();

  /* ==========================================================================
   * 全局挂载（兼容浏览器 window 与无头运行环境）
   * ========================================================================== */
  const SNC_TIANGONG_ALMANAC = Object.freeze({
    SOLAR_TERMS_24: SOLAR_TERMS_24,
    ARMILLARY_INSCRIPTIONS: ARMILLARY_INSCRIPTIONS,
    TIANGONG_ORACLES: TIANGONG_ORACLES
  });

  if (typeof window !== "undefined") {
    window.SNC_TIANGONG_ALMANAC = SNC_TIANGONG_ALMANAC;
  } else if (global) {
    global.SNC_TIANGONG_ALMANAC = SNC_TIANGONG_ALMANAC;
  }
})(typeof globalThis !== "undefined" ? globalThis : this);