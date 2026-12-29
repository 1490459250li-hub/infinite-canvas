/* ==========================================================================
 * oracle-tarot78-data.js — Stage D 1909 公版韦特塔罗 78 张全牌组 × 凯尔特十字引擎
 * 1. 严格 1909 Public Domain Rider-Waite-Smith 78 张全牌组（22 大阿卡纳 + 56 小阿卡纳）
 *    离线 WebP 位于 assets/tarot78/{id}.webp（3.24 MB，零外链）
 * 2. 完整 4 套牌阵引擎：1 张直占 / 3 张圣三角 / 5 张十字抉择 / 10 张凯尔特十字（Celtic Cross）
 * 3. 四元素（火/水/风/土）矿物色标分析 + 大小阿卡纳比例 + 正逆位分布 + AI 全牌阵综述 Prompt
 * Policy : 100% Offline · MITNC-1.0 Clean-Room · Strictly 1909 Public Domain Artwork
 * Global : window.SNC_TAROT78
 * ========================================================================== */
(function (global) {
  'use strict';

  /* 宋瓷 · 敦煌低饱和矿物四元素色阶（与 Stage C 视觉规范 100% 统一，全暗底 WCAG AA >= 5.5:1） */
  var ELEMENTS = {
    fire:  { key: 'fire',  zh: '火', tw: '火', en: 'Fire',  ja: '火', ko: '불', fr: 'Feu',   de: 'Feuer',  es: 'Fuego',  color: '#e29a8e', cls: 'el-fire'  },
    water: { key: 'water', zh: '水', tw: '水', en: 'Water', ja: '水', ko: '물', fr: 'Eau',   de: 'Wasser', es: 'Agua',   color: '#8ab0d6', cls: 'el-water' },
    air:   { key: 'air',   zh: '风', tw: '風', en: 'Air',   ja: '風', ko: '바람',fr: 'Air',   de: 'Luft',   es: 'Aire',   color: '#d4dce8', cls: 'el-air'   },
    earth: { key: 'earth', zh: '土', tw: '土', en: 'Earth', ja: '地', ko: '흙', fr: 'Terre', de: 'Erde',   es: 'Tierra', color: '#dcc086', cls: 'el-earth' }
  };

  var SUITS = {
    major:     { key: 'major',     element: '',      zh: '大阿卡纳', tw: '大阿卡納', en: 'Major Arcana', ja: '大アルカナ', ko: '메이저 아르카나', fr: 'Arcanes Majeurs', de: 'Große Arkana', es: 'Arcanos Mayores' },
    wands:     { key: 'wands',     element: 'fire',  zh: '权杖',     tw: '權杖',     en: 'Wands',        ja: 'ワンド',     ko: '완드',           fr: 'Bâtons',          de: 'Stäbe',        es: 'Bastos' },
    cups:      { key: 'cups',      element: 'water', zh: '圣杯',     tw: '聖杯',     en: 'Cups',         ja: 'カップ',     ko: '컵',             fr: 'Coupes',          de: 'Kelche',       es: 'Copas' },
    swords:    { key: 'swords',    element: 'air',   zh: '宝剑',     tw: '寶劍',     en: 'Swords',       ja: 'ソード',     ko: '소드',           fr: 'Épées',           de: 'Schwerter',    es: 'Espadas' },
    pentacles: { key: 'pentacles', element: 'earth', zh: '星币',     tw: '星幣',     en: 'Pentacles',    ja: 'ペンタクル', ko: '펜타클',         fr: 'Deniers',         de: 'Münzen',       es: 'Oros' }
  };

  var RANKS = {
    1:  { roman: 'A',  zh: '王牌', tw: '王牌', en: 'Ace',    ja: 'エース', ko: '에이스', fr: 'As',        de: 'Ass',    es: 'As' },
    2:  { roman: 'II', zh: '二',   tw: '二',   en: 'Two',    ja: '2',      ko: '2',      fr: 'Deux',      de: 'Zwei',   es: 'Dos' },
    3:  { roman: 'III',zh: '三',   tw: '三',   en: 'Three',  ja: '3',      ko: '3',      fr: 'Trois',     de: 'Drei',   es: 'Tres' },
    4:  { roman: 'IV', zh: '四',   tw: '四',   en: 'Four',   ja: '4',      ko: '4',      fr: 'Quatre',    de: 'Vier',   es: 'Cuatro' },
    5:  { roman: 'V',  zh: '五',   tw: '五',   en: 'Five',   ja: '5',      ko: '5',      fr: 'Cinq',      de: 'Fünf',   es: 'Cinco' },
    6:  { roman: 'VI', zh: '六',   tw: '六',   en: 'Six',    ja: '6',      ko: '6',      fr: 'Six',       de: 'Sechs',  es: 'Seis' },
    7:  { roman: 'VII',zh: '七',   tw: '七',   en: 'Seven',  ja: '7',      ko: '7',      fr: 'Sept',      de: 'Sieben', es: 'Siete' },
    8:  { roman: 'VIII',zh:'八',   tw: '八',   en: 'Eight',  ja: '8',      ko: '8',      fr: 'Huit',      de: 'Acht',   es: 'Ocho' },
    9:  { roman: 'IX', zh: '九',   tw: '九',   en: 'Nine',   ja: '9',      ko: '9',      fr: 'Neuf',      de: 'Neun',   es: 'Nueve' },
    10: { roman: 'X',  zh: '十',   tw: '十',   en: 'Ten',    ja: '10',     ko: '10',     fr: 'Dix',       de: 'Zehn',   es: 'Diez' },
    11: { roman: 'P',  zh: '侍从', tw: '侍從', en: 'Page',   ja: 'ペイジ', ko: '시종',   fr: 'Valet',     de: 'Bube',   es: 'Sota' },
    12: { roman: 'Kn', zh: '骑士', tw: '騎士', en: 'Knight', ja: 'ナイト', ko: '기사',   fr: 'Cavalier',  de: 'Ritter', es: 'Caballero' },
    13: { roman: 'Q',  zh: '王后', tw: '王后', en: 'Queen',  ja: 'クイーン',ko: '여왕',   fr: 'Reine',     de: 'Königin',es: 'Reina' },
    14: { roman: 'K',  zh: '国王', tw: '國王', en: 'King',   ja: 'キング', ko: '왕',     fr: 'Roi',       de: 'König',  es: 'Rey' }
  };

  /* 22 大阿卡纳（注意 1909 RWS 编号：VIII=力量 Strength，XI=正义 Justice；marseilleId 用于无损复用既有 8 语种深度诗签） */
  var MAJOR_RAW = [
  [
    "m00",
    "0",
    "0",
    "air",
    "Uranus",
    "愚者",
    "愚者",
    "The Fool",
    "愚者",
    "바보",
    "Le Mat",
    "Der Narr",
    "El Loco"
  ],
  [
    "m01",
    "I",
    "I",
    "air",
    "Mercury",
    "魔术师",
    "魔術師",
    "The Magician",
    "魔術師",
    "마법사",
    "Le Bateleur",
    "Der Magier",
    "El Mago"
  ],
  [
    "m02",
    "II",
    "II",
    "water",
    "Moon",
    "女祭司",
    "女祭司",
    "The High Priestess",
    "女教皇",
    "여사제",
    "La Papesse",
    "Die Hohepriesterin",
    "La Sacerdotisa"
  ],
  [
    "m03",
    "III",
    "III",
    "earth",
    "Venus",
    "皇后",
    "皇后",
    "The Empress",
    "女帝",
    "여황제",
    "L'Impératrice",
    "Die Herrscherin",
    "La Emperatriz"
  ],
  [
    "m04",
    "IV",
    "IV",
    "fire",
    "Aries",
    "皇帝",
    "皇帝",
    "The Emperor",
    "皇帝",
    "황제",
    "L'Empereur",
    "Der Herrscher",
    "El Emperador"
  ],
  [
    "m05",
    "V",
    "V",
    "earth",
    "Taurus",
    "教皇",
    "教皇",
    "The Hierophant",
    "教皇",
    "교황",
    "Le Pape",
    "Der Hierophant",
    "El Sumo Sacerdote"
  ],
  [
    "m06",
    "VI",
    "VI",
    "air",
    "Gemini",
    "恋人",
    "戀人",
    "The Lovers",
    "恋人",
    "연인",
    "L'Amoureux",
    "Die Liebenden",
    "Los Enamorados"
  ],
  [
    "m07",
    "VII",
    "VII",
    "water",
    "Cancer",
    "战车",
    "戰車",
    "The Chariot",
    "戦車",
    "전차",
    "Le Chariot",
    "Der Wagen",
    "El Carro"
  ],
  [
    "m08",
    "VIII",
    "XI",
    "fire",
    "Leo",
    "力量",
    "力量",
    "Strength",
    "力",
    "힘",
    "La Force",
    "Die Kraft",
    "La Fuerza"
  ],
  [
    "m09",
    "IX",
    "IX",
    "earth",
    "Virgo",
    "隐者",
    "隱者",
    "The Hermit",
    "隠者",
    "은둔자",
    "L'Ermite",
    "Der Eremit",
    "El Ermitaño"
  ],
  [
    "m10",
    "X",
    "X",
    "fire",
    "Jupiter",
    "命运之轮",
    "命運之輪",
    "Wheel of Fortune",
    "運命の輪",
    "운명의 수레바퀴",
    "La Roue de Fortune",
    "Das Rad des Schicksals",
    "La Rueda de la Fortuna"
  ],
  [
    "m11",
    "XI",
    "VIII",
    "air",
    "Libra",
    "正义",
    "正義",
    "Justice",
    "正義",
    "정의",
    "La Justice",
    "Die Gerechtigkeit",
    "La Justicia"
  ],
  [
    "m12",
    "XII",
    "XII",
    "water",
    "Neptune",
    "倒吊人",
    "倒吊人",
    "The Hanged Man",
    "吊られた男",
    "매달린 사람",
    "Le Pendu",
    "Der Gehängte",
    "El Colgado"
  ],
  [
    "m13",
    "XIII",
    "XIII",
    "water",
    "Scorpio",
    "死神",
    "死神",
    "Death",
    "死神",
    "죽음",
    "La Mort",
    "Der Tod",
    "La Muerte"
  ],
  [
    "m14",
    "XIV",
    "XIV",
    "fire",
    "Sagittarius",
    "节制",
    "節制",
    "Temperance",
    "節制",
    "절제",
    "Tempérance",
    "Die Mäßigkeit",
    "La Templanza"
  ],
  [
    "m15",
    "XV",
    "XV",
    "earth",
    "Capricorn",
    "恶魔",
    "惡魔",
    "The Devil",
    "悪魔",
    "악마",
    "Le Diable",
    "Der Teufel",
    "El Diablo"
  ],
  [
    "m16",
    "XVI",
    "XVI",
    "fire",
    "Mars",
    "高塔",
    "高塔",
    "The Tower",
    "塔",
    "탑",
    "La Maison Dieu",
    "Der Turm",
    "La Torre"
  ],
  [
    "m17",
    "XVII",
    "XVII",
    "air",
    "Aquarius",
    "星星",
    "星星",
    "The Star",
    "星",
    "별",
    "L'Étoile",
    "Der Stern",
    "La Estrella"
  ],
  [
    "m18",
    "XVIII",
    "XVIII",
    "water",
    "Pisces",
    "月亮",
    "月亮",
    "The Moon",
    "月",
    "달",
    "La Lune",
    "Der Mond",
    "La Luna"
  ],
  [
    "m19",
    "XIX",
    "XIX",
    "fire",
    "Sun",
    "太阳",
    "太陽",
    "The Sun",
    "太陽",
    "태양",
    "Le Soleil",
    "Die Sonne",
    "El Sol"
  ],
  [
    "m20",
    "XX",
    "XX",
    "fire",
    "Pluto",
    "审判",
    "審判",
    "Judgement",
    "審判",
    "심판",
    "Le Jugement",
    "Das Gericht",
    "El Juicio"
  ],
  [
    "m21",
    "XXI",
    "XXI",
    "earth",
    "Saturn",
    "世界",
    "世界",
    "The World",
    "世界",
    "세계",
    "Le Monde",
    "Die Welt",
    "El Mundo"
  ]
];

  /* 56 小阿卡纳：[id, astro, kwUpZh, kwUpEn, kwRevZh, kwRevEn, upZh, upEn, revZh, revEn] */
  var MINOR_RAW = [
  [
    "w01",
    "Root of Fire",
    "新火 · 灵感 · 意志 · 开创",
    "spark · inspiration · will · new venture",
    "迟燃 · 热忱受阻 · 计划难产",
    "delay · listless · blocked spark",
    "新火初燃，灵感与意志同醒；是开创与行动的良机。",
    "A fresh flame ignites; inspiration and will awaken, offering the seed of bold new action.",
    "火种迟燃，热忱凝滞；计划难产，须找回最初那点火星。",
    "The kindling smoulders; energy lags, plans miscarry, and the first spark must be recovered."
  ],
  [
    "w02",
    "Mars in Aries",
    "远见 · 筹划 · 抉择 · 展望",
    "foresight · planning · decision · horizon",
    "畏难 · 迟疑 · 固守",
    "doubt · hesitation · comfort zone",
    "立于城头手托寰宇，目光已越过远山，筹谋将启的远行。",
    "Upon the battlement he holds the world, gaze beyond the hills, planning the journey not yet begun.",
    "困于高墙，畏难不前；筹谋未定，或耽于安逸而错失机缘。",
    "Walled in, he hesitates; plans drift unresolved, or comfort keeps him from the wider world."
  ],
  [
    "w03",
    "Sun in Aries",
    "远航 · 扩张 · 远见 · 期待",
    "expansion · foresight · enterprise · waiting",
    "受阻 · 延宕 · 失算",
    "delay · obstacles · stalled venture",
    "立于崖岸远眺舟帆，事业已扬帆出港，静待远方的回音。",
    "Standing on the cliff he watches sails depart; enterprise is launched, and he waits for distant returns.",
    "舟行遇阻，归期难料；远略不周，宏图或延宕于风浪之间。",
    "The ships are delayed; plans meet obstacles, foresight fails, and grand ventures stretch beyond their season."
  ],
  [
    "w04",
    "Venus in Aries",
    "欢庆 · 归乡 · 稳固 · 丰收",
    "celebration · homecoming · harmony · harvest",
    "失和 · 延期 · 根基动摇",
    "discord · postponed joy · shaky ground",
    "花环高悬，四柱成庭；是归乡、婚庆与丰收的欢聚时节。",
    "Garlands hang upon four staves; homecoming, wedding, and harvest gather friends beneath a bright, stable sky.",
    "庭院失和，欢聚散场；根基未稳，喜事延宕或暂告离别。",
    "The garlands wither; harmony at home frays, celebration is postponed, and the ground beneath feels uncertain."
  ],
  [
    "w05",
    "Saturn in Leo",
    "竞争 · 冲突 · 角逐 · 纷争",
    "conflict · rivalry · sparring · discord",
    "止争 · 暗斗 · 内耗",
    "truce · evaded strife · inner tension",
    "五人挥杖，各执一词；竞争与摩擦如乱风交击，胜负未分。",
    "Five staves clash in noisy rivalry; each voice contends, and the struggle scatters energy without clear victory.",
    "干戈暂息，争端暗藏；或避战求和，或内心缠斗未解。",
    "The clamor subsides; conflict is avoided or driven inward, and an uneasy truce hides unfinished quarrels."
  ],
  [
    "w06",
    "Jupiter in Leo",
    "凯旋 · 荣光 · 认可 · 自信",
    "victory · acclaim · triumph · confidence",
    "失意 · 骄矜 · 荣光迟来",
    "fallen pride · delayed praise · arrogance",
    "桂冠加额，骑士凯旋；众人簇拥之中，胜利被高高举起。",
    "Laurel crowns the rider; amid cheering crowds victory is lifted high, and effort earns its public acclaim.",
    "马蹄声寂，桂冠失色；迟来的认可，或骄傲遮蔽了真正的荣光。",
    "The cheers fade; recognition arrives late or not at all, and pride outruns the honor it claims."
  ],
  [
    "w07",
    "Mars in Leo",
    "坚守 · 勇气 · 卫护 · 不屈",
    "defiance · courage · defense · perseverance",
    "溃防 · 力竭 · 疑惧",
    "overwhelmed · giving way · self-doubt",
    "居高临下，独挡众杖；坚守所得，以勇气回应步步进逼。",
    "From higher ground he holds the line; courage answers every challenge and defends what was hard won.",
    "众杖压境，力竭难支；防线溃散，或因疑惧而弃守阵地。",
    "Outnumbered and weary, the defense collapses; doubt creeps in and the ground is surrendered."
  ],
  [
    "w08",
    "Mercury in Sagittarius",
    "迅捷 · 讯息 · 行进 · 顺势",
    "speed · messages · swift progress · momentum",
    "迟滞 · 散乱 · 误传",
    "delay · scattered effort · missed news",
    "八杖凌空疾飞，讯息与机遇接踵而至；万事顺流而速成。",
    "Eight staves fly through open sky; messages arrive, momentum quickens, and events rush forward like arrows.",
    "飞矢失准，音讯迟滞；步调散乱，急行者反被琐事绊住。",
    "The arrows stray; messages are delayed, energy scatters, and haste stumbles over small obstructions."
  ],
  [
    "w09",
    "Moon in Sagittarius",
    "坚韧 · 警觉 · 守望 · 余勇",
    "resilience · vigilance · grit · last stand",
    "疲惫 · 多疑 · 弃守",
    "exhaustion · suspicion · surrender",
    "虽负伤犹执杖而立，身后八杖成墙；警觉与韧性守到最后。",
    "Wounded yet he grips his staff; vigilance and grit hold the line to the very last.",
    "疲惫难继，疑惧丛生；固执己防，或终于放下最后的执念。",
    "Weariness sets in; suspicion grows, defenses turn stubborn, or the last burden is finally laid down."
  ],
  [
    "w10",
    "Saturn in Sagittarius",
    "重负 · 担当 · 劳碌 · 临近终点",
    "burden · duty · overwork · near completion",
    "卸负 · 分责 · 崩溃",
    "release · delegation · burnout",
    "十杖压肩，步履沉重；独负重任行至城下，收获近在眼前。",
    "Ten staves bend his back; he bears every burden alone, though town and harvest lie just ahead.",
    "卸下重担，分责于人；或至力竭崩溃，方知不可独揽一切。",
    "The load is set down or shared—or collapses outright, proving no one can carry everything alone."
  ],
  [
    "w11",
    "Earth of Fire",
    "热忱 · 探索 · 信使 · 新趣",
    "enthusiasm · exploration · messenger · free spirit",
    "浮躁 · 反复 · 失约",
    "haste · fickleness · broken promise",
    "少年持杖立于旷野，衣袂有风；热忱如新，跃跃欲试远方。",
    "A youth stands in the desert, staff in hand, sleeves windblown; bright enthusiasm leaps toward unknown horizons.",
    "三心二意，步调轻浮；热情来得快去得也快，消息或成空谈。",
    "Fickle and hasty, enthusiasm flares then fades; promises are broken or news arrives ill-timed."
  ],
  [
    "w12",
    "Fire of Fire",
    "冒险 · 热忱 · 果敢 · 魅力",
    "adventure · passion · daring · charm",
    "鲁莽 · 躁怒 · 半途",
    "recklessness · hot temper · false start",
    "烈马扬尘，骑士挥杖疾驰；以热忱赴险，所向皆成征途。",
    "A rider spurs his rearing steed, staff raised; passion charges forward, and every road becomes adventure.",
    "策马过急，烈焰灼身；冲动易怒，行至半途便意气消磨。",
    "Too fast he rides; temper flares, risks are ignored, and ardor burns out before the journey ends."
  ],
  [
    "w13",
    "Water of Fire",
    "自信 · 热情 · 独立 · 魅力",
    "confidence · warmth · independence · magnetism",
    "嫉妒 · 强横 · 不安",
    "jealousy · domineering · insecurity",
    "后执杖坐金座，日葵在手；自信明艳，以热忱统御四方。",
    "She holds the sunflower and wand; warm confidence and brave independence rule with grace.",
    "光芒收紧，心生嫉妒；或过于强势，或以忙乱掩饰不安。",
    "Her brightness dims; jealousy or insecurity creeps in, and warmth hardens into domineering control."
  ],
  [
    "w14",
    "Air of Fire",
    "远略 · 魄力 · 统御 · 创业",
    "vision · boldness · leadership · mastery",
    "专横 · 躁进 · 失威",
    "tyranny · recklessness · weakened rule",
    "王执权杖，火蜥蜴伏座；远见与胆略并举，一言而众心归。",
    "The king upon his salamander throne holds fire in calm command; vision and boldness inspire willing service.",
    "烈火失驭，威权成暴；妄念与急躁误判，或威严渐失其位。",
    "Fire unchecked turns tyrannous; rash ambition misfires, and authority either crushes or loses its power."
  ],
  [
    "c01",
    "Root of Water",
    "爱涌 · 慈悲 · 初心 · 灵恩",
    "overflowing love · compassion · new feeling · grace",
    "情塞 · 空寂 · 自爱缺位",
    "blocked feeling · emptiness · self-neglect",
    "圣杯自云中托出，五流倾注；爱如泉涌，心扉初启而满溢。",
    "A cup rises from the cloud, five streams overflowing; love pours forth and the heart opens.",
    "杯水倾覆，情意闭塞；心中空寂，或爱意未及己身。",
    "The cup spills; feeling is blocked or hollow, and love must first be poured back into oneself."
  ],
  [
    "c02",
    "Venus in Cancer",
    "结合 · 相知 · 誓约 · 和谐",
    "union · mutual love · partnership · harmony",
    "疏离 · 失衡 · 裂痕",
    "estrangement · imbalance · broken bond",
    "两人举杯相对，双蛇盘杖；心意相投，立下相守的誓约。",
    "Two figures raise their cups, twin serpents on the staff; hearts meet in equal pledge and harmony.",
    "杯盏相背，情意失衡；误解或疏离横生，誓约暂现裂痕。",
    "The cups turn away; affection falls out of balance, misunderstanding or distance cracks the bond."
  ],
  [
    "c03",
    "Mercury in Cancer",
    "友聚 · 欢庆 · 分享 · 丰盛",
    "friendship · celebration · reunion · shared joy",
    "闲言 · 纵乐 · 孤立",
    "gossip · excess · isolation",
    "三女举杯而舞，果实满地；友伴同庆，欢愉在分享中圆满。",
    "Three women dance with lifted cups, harvest at their feet; friendship multiplies joy by sharing it.",
    "欢宴散味，闲言暗生；或纵情过度，热闹背后各怀心事。",
    "The feast sours; gossip spreads, indulgence dulls the joy, or loneliness hides behind the crowd."
  ],
  [
    "c04",
    "Moon in Cancer",
    "倦怠 · 沉思 · 漠然 · 错失",
    "apathy · contemplation · withdrawal · missed gift",
    "苏醒 · 接纳 · 转机",
    "awakening · acceptance · renewed interest",
    "树下抱膝，三杯在前，云手另奉一杯；心不在焉，浑然不觉。",
    "Cross-legged beneath a tree he ignores three cups, and the fourth offered by a cloud.",
    "抬眼忽见新杯；倦意渐消，愿意接纳眼前的机缘。",
    "He lifts his eyes and takes the offered cup; apathy lifts, and fresh possibility is welcomed."
  ],
  [
    "c05",
    "Mars in Scorpio",
    "哀伤 · 失落 · 懊悔 · 沉溺",
    "grief · loss · regret · mourning",
    "释怀 · 转身 · 拾回希望",
    "acceptance · moving on · returning hope",
    "三杯倾地，黑袍人低头哀悼；却未见身后二杯尚立。",
    "Three cups lie spilled and a cloaked figure mourns, while behind him two still stand unnoticed.",
    "泪眼渐收，回身见杯；宽恕与放下让余下的仍可珍惜。",
    "Tears dry; he turns to the standing cups, and acceptance makes room for what still remains."
  ],
  [
    "c06",
    "Sun in Scorpio",
    "怀旧 · 纯真 · 馈赠 · 旧谊",
    "nostalgia · innocence · reunion · generosity",
    "恋旧 · 成长 · 前行",
    "stuck past · growing up · moving on",
    "庭院旧巷，孩童递花献杯；纯真记忆如暖光，照见旧时情谊。",
    "A child offers a flower-filled cup in an old courtyard; innocent memory glows with tenderness.",
    "沉湎往昔，旧梦难醒；或挥别童年，携记忆走向前路。",
    "Lost in yesterday, he idealizes the past—or finally sets childhood down and walks forward."
  ],
  [
    "c07",
    "Venus in Scorpio",
    "幻象 · 抉择 · 迷惘 · 诱惑",
    "illusion · choices · fantasy · temptation",
    "清醒 · 决断 · 务实",
    "clarity · decision · groundedness",
    "云中七杯幻象纷呈；珍宝、蛇与梦影环绕，最难是辨真伪。",
    "Seven cups hover in cloud, holding jewels, snakes, and dreams; choosing true from false is hardest.",
    "雾散梦醒，唯余一杯可握；脚踏实地，虚妄自心底退潮。",
    "The mist parts and one cup is chosen; grounded in reality, hollow fantasies quietly recede."
  ],
  [
    "c08",
    "Saturn in Pisces",
    "辞别 · 追寻 · 转身 · 远行",
    "leaving · seeking meaning · pilgrimage · letting go",
    "流连 · 怯行 · 回头",
    "lingering · fear of leaving · return",
    "月下八杯成列，旅人转身向山；所寻更深，故弃已成之局。",
    "Under the moon eight cups remain; he turns toward the mountains, leaving what no longer feeds his soul.",
    "行至山口复又回望；舍不得旧局，终在犹疑中往返徘徊。",
    "At the pass he falters; unable to let go, he lingers, returns, or drifts between both shores."
  ],
  [
    "c09",
    "Jupiter in Pisces",
    "如愿 · 满足 · 共乐 · 感恩",
    "wish fulfilled · contentment · pleasure · gratitude",
    "贪求 · 自满 · 空虚",
    "greed · smugness · hollow plenty",
    "九杯列于拱后，主人抱臂含笑；心愿得偿，安然受享丰足。",
    "Nine cups line the arch behind a contented host; the wish is granted and he savors his fill.",
    "杯满而心犹不足；贪求愈多，或沉溺安逸，忘了感恩。",
    "The cups brim, yet satisfaction rings hollow; greed, smugness, or indulgence leaves the deeper wish unmet."
  ],
  [
    "c10",
    "Mars in Pisces",
    "圆满 · 家睦 · 久爱 · 安宁",
    "harmony · family joy · lasting love · peace",
    "失和 · 裂痕 · 理想受挫",
    "discord · broken ideal · disconnection",
    "彩虹跨天，夫妇举臂，儿女绕膝；爱在人间，家园圆满如诗。",
    "A rainbow arcs above embracing parents and dancing children; love finds its lasting home on earth.",
    "虹影淡去，家室失和；理想之家现出裂痕，欢颜难以同席。",
    "The rainbow fades; household harmony cracks, the dream of perfect love strains, and peace feels out of reach."
  ],
  [
    "c11",
    "Earth of Water",
    "天真 · 灵感 · 讯息 · 敏感",
    "innocence · intuition · sweet message · openness",
    "敏感 · 逃避 · 空诺",
    "moodiness · escapism · hollow promise",
    "少年持杯，鱼跃杯中相语；天真灵感如细浪，带来温柔讯息。",
    "A youth lifts his cup and a fish speaks from it; gentle intuition brings a tender, surprising message.",
    "心绪如潮，遇事便躲；敏感成怯，甜言或只是泡影。",
    "Feelings ebb and flood; he hides in daydream, sensitivity turns fragile, and sweet words ring hollow."
  ],
  [
    "c12",
    "Fire of Water",
    "浪漫 · 柔情 · 循心 · 邀约",
    "romance · charm · following the heart · offer",
    "空诺 · 善变 · 幻灭",
    "moodiness · empty promise · illusion",
    "骑士缓辔捧杯而来；柔情作礼，循心而行，如一首行走的诗。",
    "The knight rides slowly, cup outstretched; he offers tender love and follows his heart like a living poem.",
    "杯中美意，或止于言辞；情深却飘忽，诺言易随潮退。",
    "The offered cup may be all words; moody ardor sways, promises dissolve, and romance courts illusion."
  ],
  [
    "c13",
    "Water of Water",
    "慈悲 · 直觉 · 深情 · 疗愈",
    "compassion · intuition · emotional depth · nurture",
    "泛滥 · 失衡 · 失守",
    "overwhelm · martyrdom · weak boundaries",
    "后坐水畔，凝望宝杯；温柔深湛如海，能照见他人未言之心。",
    "Seated by the water, she gazes into her cupped treasure; compassion runs deep, seeing what others leave unspoken.",
    "潮水漫过心岸，情绪反噬；或过度付出，忘了守住自己。",
    "Tides overwhelm the heart; she gives too much, absorbs every mood, and loses her own shore."
  ],
  [
    "c14",
    "Air of Water",
    "稳重 · 慈怀 · 圆融 · 掌舵",
    "mastery · kindness · diplomacy · calm counsel",
    "翻涌 · 操控 · 压抑",
    "volatility · manipulation · repression",
    "王坐浪中石座，持杯在掌；任波涛翻涌，心如止水，安而后定。",
    "On his sea-girt throne he holds cup and scepter; beneath moving waters, his heart stays wise.",
    "浪起覆舟，情潮反掌；或冷面藏怒，或借温柔暗操舟舵。",
    "The waves surge; feeling turns manipulative or cold, controlled beneath a calm surface that hides bitterness."
  ],
  [
    "s01",
    "风元素 · 根源",
    "清明 · 突破 · 真理 · 新念",
    "clarity · breakthrough · truth · new idea",
    "迷惘 · 混乱 · 误判 · 迟疑",
    "confusion · muddle · misjudgment · hesitation",
    "利刃破开迷雾，真相如晨光乍现，思想赢得决定性的清明。",
    "A blade of clarity cuts through the fog, and truth dawns sharp and decisive.",
    "思虑缠绕成结，利刃失去锋芒，判断在纷杂声音中摇摆不定。",
    "Thought tangles into knots, the blade dulls, and judgment wavers among conflicting voices."
  ],
  [
    "s02",
    "月亮在天秤座",
    "平衡 · 回避 · 抉择 · 静默",
    "balance · avoidance · choice · stillness",
    "失衡 · 逃避 · 信息闭塞 · 僵局",
    "imbalance · evasion · blindfold · stalemate",
    "蒙眼横剑端坐水畔，以静默换取平衡，迟迟不肯做出选择。",
    "Blindfolded between two blades, she keeps a quiet truce and refuses to choose just yet.",
    "眼罩松动，潮水涌入，回避的抉择终于逼到眼前无法再拖。",
    "The blindfold slips, tides rush in, and the avoided choice finally arrives at her feet."
  ],
  [
    "s03",
    "土星在天秤座",
    "心碎 · 哀恸 · 背叛 · 真相",
    "heartbreak · grief · betrayal · truth",
    "释怀 · 疗愈 · 隐痛 · 宽恕",
    "healing · release · hidden grief · forgiveness",
    "三刃穿心，乌云落雨，痛楚终究刺破了温柔的幻象。",
    "Three blades pierce the heart beneath rain clouds, and grief stabs through the gentle illusion.",
    "拔剑的伤口仍在，雨水洗去旧怨，泪光里开始缓慢愈合。",
    "The wound still aches, yet rain washes old resentment as slow healing begins in tears."
  ],
  [
    "s04",
    "木星在天秤座",
    "休憩 · 静养 · 复原 · 沉思",
    "rest · retreat · recovery · reflection",
    "倦怠 · 停滞 · 焦虑 · 被迫复出",
    "burnout · stagnation · restlessness · forced return",
    "石棺之上剑影静卧，闭目收回纷乱的心神，为下一程蓄力。",
    "Beneath three hanging swords, the knight lies still and gathers quiet strength for the road ahead.",
    "长久的静卧沦为枯坐，心绪躁动不安，倦怠催促着尚未准备好的起身。",
    "Rest hardens into stagnant waiting; restless thoughts stir and nag him to rise before he is ready."
  ],
  [
    "s05",
    "金星在水瓶座",
    "胜利 · 掠夺 · 冲突 · 骄傲",
    "victory · plunder · conflict · pride",
    "悔意 · 和解 · 旧怨 · 损耗",
    "regret · reconciliation · old grudge · loss",
    "拾剑而笑，胜过对手却失了人心，风中只余一人的孤傲。",
    "He gathers fallen swords with a cold grin, winning the field but losing the hearts of others.",
    "笑者转身，战利品渐轻，旧怨的海浪把悔意一遍遍推回。",
    "The victor turns away; spoils grow hollow as old grudges wash regret back in waves."
  ],
  [
    "s06",
    "水星在水瓶座",
    "渡岸 · 迁移 · 平静 · 疗伤",
    "passage · transition · calm · recovery",
    "滞留 · 抗拒 · 未愈 · 回头",
    "stagnation · resistance · unresolved · return",
    "扁舟载着疲惫驶向远岸，水波渐平，悲伤被留在身后的雾里。",
    "A small boat carries the weary toward a far shore, water calming as sorrow fades into mist behind.",
    "船头执意调转，旧岸的呼唤缠住船桨，伤口未愈便唤人回头。",
    "The prow turns back, old shores tug at the oars, and an unhealed wound calls the traveler home."
  ],
  [
    "s07",
    "月亮在水瓶座",
    "诡计 · 偷窃 · 独行 · 侥幸",
    "cunning · stealth · solo escape · luck",
    "败露 · 坦白 · 悔改 · 退缩",
    "exposure · confession · remorse · retreat",
    "怀剑潜行，回头张望营帐，孤身取巧却把退路系于侥幸。",
    "He tiptoes off with stolen blades, glancing back at the camp, trusting luck to guard his escape.",
    "藏不住的剑锋露了光，谎言将破，他终于停下脚步想坦白一切。",
    "Hidden blades catch the light, lies begin to break, and he halts at last to confess."
  ],
  [
    "s08",
    "木星在双子座",
    "束缚 · 自囚 · 无助 · 困局",
    "restriction · self-binding · helplessness · trap",
    "松绑 · 觉醒 · 出路 · 自强",
    "release · awakening · way out · resolve",
    "蒙眼缚绳立于剑阵，看似无路，实则绳索并未真正锁死。",
    "Bound and blindfolded among upright swords, she feels trapped, though her cords are looser than they seem.",
    "布条滑落，绳结松开，第一步迈出时剑阵便让出了一条窄路。",
    "The blindfold falls, the knots loosen, and her first step opens a narrow path through the swords."
  ],
  [
    "s09",
    "火星在双子座",
    "噩梦 · 忧思 · 失眠 · 内疚",
    "nightmare · dread · insomnia · guilt",
    "曙光 · 倾诉 · 释负 · 清醒",
    "dawn · confession · relief · clarity",
    "夜半惊坐，剑悬壁上，忧虑在黑暗里被放大成无法承受的山。",
    "Sitting upright at midnight, swords upon the wall, she lets worry swell into an unbearable mountain.",
    "窗外天色微明，把心事说出口，悬在墙上的剑影终于不再逼人。",
    "Dawn pales the window, and once she speaks her fear, the swords on the wall stop looming."
  ],
  [
    "s10",
    "太阳在双子座",
    "终结 · 谷底 · 背弃 · 解脱",
    "ending · rock bottom · betrayal · release",
    "复起 · 残痛 · 黎明 · 重生",
    "rising · lingering pain · dawn · rebirth",
    "十剑没入脊背，长夜至此耗尽，谷底反而露出天边一线微明。",
    "Ten blades sink into his back; the long night spends itself and a thin dawn shows at the horizon.",
    "剑已数尽，痛还未散，他撑着手臂从灰暗中一寸寸重新爬起。",
    "The blades are counted, the ache remains, and he pushes up inch by inch out of the gray."
  ],
  [
    "s11",
    "风中之土",
    "好奇 · 机敏 · 探询 · 初学",
    "curiosity · alertness · inquiry · beginner",
    "空谈 · 窥探 · 躁动 · 失言",
    "gossip · spying · restlessness · rash words",
    "少年持剑立于高岗，风掀衣角，目光搜寻着世间每一点新奇。",
    "A youth stands on a windy hill with a sword, eyes keen, questing after every new scrap of truth.",
    "话音快过思虑，打探变成窥私，风中的少年只落得一身浮躁。",
    "Words outrun thought, curiosity turns to spying, and the windy youth is left restless and scattered."
  ],
  [
    "s12",
    "风中之火",
    "冲锋 · 决断 · 疾行 · 锐气",
    "charge · decisiveness · speed · zeal",
    "鲁莽 · 冒进 · 狂躁 · 失控",
    "recklessness · haste · frenzy · loss of control",
    "策马逆风而驰，剑指前方，信念炽烈得不留半分回转余地。",
    "He spurs his horse against the gale, blade leveled, conviction burning too fierce for second thoughts.",
    "马缰脱手，缰绳变成鞭影，未及看清道路便已一头撞进乱局。",
    "The reins slip loose and whip the air; he crashes into chaos before seeing the road."
  ],
  [
    "s13",
    "风中之水",
    "洞察 · 独立 · 直言 · 边界",
    "discernment · independence · candor · boundaries",
    "冷漠 · 苛责 · 孤僻 · 刻薄",
    "coldness · harshness · isolation · bitterness",
    "高坐云端的执剑女王，以清醒目光辨真伪，言辞如霜亦如药。",
    "The queen enthroned above the clouds judges with clear eyes; her words cut like frost yet heal like medicine.",
    "霜刃转向自身与他人，真话变成刺，清醒退为不近人情的孤高。",
    "The frost-blade turns on herself and others; truth becomes a barb and clarity hardens into proud distance."
  ],
  [
    "s14",
    "风中之风",
    "理智 · 权威 · 公正 · 原则",
    "reason · authority · justice · principle",
    "专断 · 偏见 · 滥权 · 冷酷",
    "tyranny · bias · abuse of power · coldness",
    "王座之上持剑端坐，以法度与理性裁断纷争，风雨不动如山。",
    "Seated upon his throne with sword upright, he settles disputes by law and reason, unmoved by any storm.",
    "法度沦为私器，剑锋偏斜，以理性为名的裁决只剩冷硬的偏见。",
    "Law bends to private will, the blade tilts, and judgments spoken in reason's name turn cold and biased."
  ],
  [
    "p01",
    "土元素 · 根源",
    "机遇 · 丰饶 · 播种 · 起点",
    "opportunity · abundance · seed · beginning",
    "错失 · 贪念 · 空耗 · 迟滞",
    "missed chance · greed · waste · delay",
    "云中伸出手掌，托起一枚金币，园中花径通向硕果累累的远山。",
    "A hand from the clouds offers a single coin, with a flowering path leading toward distant fruitful hills.",
    "金币从掌心滑落，机缘远去，贪多求快反把沃土荒成一片碎石。",
    "The coin slips from the palm; opportunity drifts off while haste and greed leave rich soil stony."
  ],
  [
    "p02",
    "木星在摩羯座",
    "权衡 · 流转 · 平衡 · 变通",
    "juggling · flux · balance · adaptability",
    "失衡 · 过载 · 混乱 · 滑落",
    "imbalance · overload · disorder · slipping",
    "舞者手托两币，海船随浪起伏，于动荡中踏出轻快的平衡步。",
    "A dancer balances two coins while ships ride the waves, finding a light rhythm inside changing fortune.",
    "两币坠地，浪头高过船舷，琐事堆成乱麻，再难维持从容的节奏。",
    "Both coins fall, waves top the gunwale, and piled-up duties shatter the easy rhythm of balance."
  ],
  [
    "p03",
    "火星在摩羯座",
    "协作 · 技艺 · 奠基 · 认可",
    "teamwork · craft · foundation · recognition",
    "分歧 · 敷衍 · 孤立 · 返工",
    "discord · sloppy work · isolation · rework",
    "石匠立于拱门之下，与修士匠人共商图样，一砖一瓦皆成匠心。",
    "A mason consults with monk and architect beneath a vault, and good plans become carved stone.",
    "各执一词，图样不合，敷衍的手艺让华美的拱顶迟早出现裂缝。",
    "Each insists on his own design, and slipshod craft plants cracks that will later split the fine vault."
  ],
  [
    "p04",
    "太阳在摩羯座",
    "守成 · 积蓄 · 紧握 · 安稳",
    "security · saving · grasping · stability",
    "吝啬 · 放手 · 松动 · 挥霍",
    "hoarding · release · loosening · overspending",
    "抱币端坐城前，两脚踏稳，把所得紧紧收在怀中不肯松手。",
    "He hugs his coins before the city gate, feet planted firm, clutching all he owns and letting nothing go.",
    "十指终于松开，金币滚落尘土，囤积的城堡随风化作掌心流沙。",
    "Fingers open at last; coins roll in the dust, and the hoarded fortress turns to sand in his hands."
  ],
  [
    "p05",
    "水星在金牛座",
    "匮乏 · 贫寒 · 孤立 · 困顿",
    "hardship · poverty · exclusion · want",
    "转机 · 援手 · 复得 · 暖意",
    "turnaround · help · recovery · warmth",
    "风雪中跛者相扶走过彩窗，圣殿灯火明亮，他们却只低头看雪。",
    "Two poor figures limp through snow past a glowing stained-glass window, eyes lowered, missing the warmth beside them.",
    "推门入堂，暖气扑面，冻僵的手被陌生人握住，命运自此回春。",
    "The door opens to warmth, frozen hands are clasped by strangers, and fortune turns back toward spring."
  ],
  [
    "p06",
    "月亮在金牛座",
    "施予 · 慷慨 · 衡量 · 回馈",
    "charity · generosity · measure · return",
    "偏私 · 债务 · 依赖 · 强施",
    "strings attached · debt · dependence · control",
    "商人手持天平，一币予乞者，一币留己，善意在衡量中流转。",
    "A merchant holds a balance, giving one coin and keeping another, so kindness moves through careful measure.",
    "天平倾斜，施舍暗藏锁链，受者低头，赠予变成债务与权力。",
    "The scales tip; gifts hide chains, and the bowed receiver finds charity turned into debt and power."
  ],
  [
    "p07",
    "土星在金牛座",
    "耕耘 · 等待 · 评估 · 耐心",
    "cultivation · waiting · assessment · patience",
    "焦躁 · 荒废 · 怀疑 · 急成",
    "impatience · neglect · doubt · rushing",
    "农夫倚锄凝望藤蔓，青果尚小，他把半年的汗水交给时间评断。",
    "A farmer leans on his hoe watching green fruit swell, letting half a year's sweat be judged by time.",
    "锄头弃在田边，藤叶枯黄，焦急的目光等不及秋收便只剩怀疑。",
    "The hoe lies abandoned, vines yellow; anxious eyes cannot wait for autumn and see only doubt."
  ],
  [
    "p08",
    "太阳在处女座",
    "精进 · 专勤 · 手艺 · 锻造",
    "diligence · focus · craft · mastery",
    "敷衍 · 疲乏 · 重复 · 失准",
    "carelessness · fatigue · repetition · drift",
    "匠人低头凿刻金币，一锤一凿重复成色，把平凡日子磨成手艺。",
    "A craftsman bends over each coin, hammer tapping steady rhythm, turning ordinary days into honed skill.",
    "锤声渐乱，刻纹歪斜，重复消磨了心意，精巧活计沦为麻木的差事。",
    "Hammer blows falter, engravings skew; repetition wears intention thin and fine work turns numb routine."
  ],
  [
    "p09",
    "金星在处女座",
    "自足 · 优雅 · 收获 · 闲适",
    "self-sufficiency · grace · harvest · leisure",
    "依附 · 挥霍 · 虚荣 · 空园",
    "dependence · extravagance · vanity · hollow garden",
    "袍袖拂过葡萄园，掌上停着猎鹰，独享的丰盛是她亲手种下的。",
    "Her robe brushes the vineyard and a falcon perches on her glove; the abundance she enjoys she planted herself.",
    "华服遮不住空荡的园圃，猎鹰离去，依附与虚荣终将丰盛耗尽。",
    "Fine robes cannot hide a barren garden; the falcon gone, dependence and vanity drain the harvest dry."
  ],
  [
    "p10",
    "水星在处女座",
    "传承 · 家业 · 富足 · 根基",
    "legacy · household · abundance · foundation",
    "分家 · 债务 · 失根 · 败业",
    "division · debt · rootlessness · failed legacy",
    "白发长者与儿孙绕犬而坐，拱门之外，家业在几代人手中稳稳生根。",
    "Elders, children, and hounds gather beneath the arch, a family's wealth rooted firmly through generations.",
    "家产在争执中被分割，旧宅失修，根须松动后金山也会流散四方。",
    "The estate is split by quarrels, the old hall decays, and once the roots loosen even gold scatters."
  ],
  [
    "p11",
    "土中之土",
    "求学 · 勤勉 · 立项 · 踏实",
    "study · diligence · new venture · steadiness",
    "拖延 · 分心 · 空想 · 眼高手低",
    "procrastination · distraction · daydreaming · unrealistic",
    "少年捧币立于草坪，凝神端详，把一枚金币当作学业的第一个承诺。",
    "A youth holds a coin aloft on the green lawn, studying it like a first promise to a chosen craft.",
    "目光飘出田垄，金币在掌中变得冰凉，空想把计划一再推往明天。",
    "His gaze drifts past the field, the coin turns cold, and daydreams push the plan into tomorrow again."
  ],
  [
    "p12",
    "土中之火",
    "稳健 · 守时 · 吃苦 · 推进",
    "steadiness · reliability · endurance · progress",
    "停滞 · 固执 · 惰怠 · 机械",
    "stagnation · stubbornness · inertia · mechanical",
    "黑马伫立田边，骑士静观犁沟，一步一印却从不偏离既定方向。",
    "His dark horse stands still by plowed fields while he surveys the rows, each slow step faithful to the route.",
    "马足陷入泥沟，人也僵成石像，固执把稳重的节奏拖成了长久的停滞。",
    "Hooves sink in muddy furrows and the rider turns to stone; stubbornness drags steady rhythm into long stagnation."
  ],
  [
    "p13",
    "土中之水",
    "滋养 · 持家 · 丰盛 · 慈悲",
    "nurture · stewardship · abundance · compassion",
    "操心过度 · 失衡 · 匮乏 · 自耗",
    "overthinking · imbalance · neglect · self-drain",
    "王后俯身捧着金币，抬眼望向大地，把家计与慈悲打理成一方沃土。",
    "The queen holds her coin and lifts her eyes to the land, tending home and compassion into fertile ground.",
    "她忙于照看所有人，唯独忘了自己，丰盛的庭院渐渐只剩疲与空。",
    "Busy tending everyone but herself, she lets the fruitful garden thin into weariness and emptiness."
  ],
  [
    "p14",
    "土中之风",
    "富足 · 掌管 · 务本 · 厚德",
    "wealth · stewardship · mastery · benevolence",
    "贪财 · 顽固 · 铺张 · 苛吝",
    "greed · stubbornness · extravagance · stinginess",
    "王坐葡萄藤间，金币与权杖同握，以踏实与仁厚把财富炼成庇护。",
    "Crowned among vines, he holds coin and scepter, turning solid sense and goodwill into a shield of abundance.",
    "藤香染上铜臭，盘算胜过体恤，厚重的基石便成了压人的牢。",
    "Vines take on the smell of coin; calculation outweighs kindness, and heavy foundations harden into a crushing prison."
  ]
];

  var SPREADS = {
    1: {
      key: '1', count: 1,
      title: { zh: '单牌直占', tw: '單牌直占', en: 'Single Card', ja: 'ワンオラクル', ko: '원 카드', fr: 'Carte unique', de: 'Einzelkarte', es: 'Una carta' },
      slots: [
        { idx: 0, key: 'single', label: { zh: '主旨 · 启示', tw: '主旨 · 啟示', en: 'Theme · Message', ja: '主題 · 啓示', ko: '주제 · 계시', fr: 'Thème · Message', de: 'Thema · Impuls', es: 'Tema · Mensaje' } }
      ]
    },
    3: {
      key: '3', count: 3,
      title: { zh: '圣三角三牌阵', tw: '聖三角三牌陣', en: 'Three-Card Spread', ja: 'スリーカード', ko: '쓰리 카드', fr: 'Tirage en 3 cartes', de: 'Drei-Karten-Legung', es: 'Tirada de 3 cartas' },
      slots: [
        { idx: 0, key: 'origin',  label: { zh: '缘起 · 溯源', tw: '緣起 · 溯源', en: 'Past · Origin',    ja: '過去 · 縁起', ko: '과거 · 연원', fr: 'Passé · Origine', de: 'Vergangenheit', es: 'Pasado · Origen' } },
        { idx: 1, key: 'present', label: { zh: '此刻 · 当下', tw: '此刻 · 當下', en: 'Present · Now',    ja: '現在 · 此刻', ko: '현재 · 지금', fr: 'Présent',         de: 'Gegenwart',     es: 'Presente' } },
        { idx: 2, key: 'future',  label: { zh: '趋向 · 显化', tw: '趨向 · 顯化', en: 'Future · Outcome', ja: '未来 · 趨勢', ko: '미래 · 흐름', fr: 'Futur · Issue',   de: 'Zukunft',       es: 'Futuro · Rumbo' } }
      ]
    },
    5: {
      key: '5', count: 5,
      title: { zh: '五牌十字抉择', tw: '五牌十字抉擇', en: 'Five-Card Cross', ja: 'ファイブクロス', ko: '5카드 크로스', fr: 'Croix à 5 cartes', de: 'Fünf-Karten-Kreuz', es: 'Cruz de 5 cartas' },
      slots: [
        { idx: 0, key: 'core',   pos: 'center', label: { zh: '① 核心现状', tw: '① 核心現狀', en: '1 · Core Present',  ja: '① 核となる現状', ko: '① 핵심 현황', fr: '1 · Cœur présent',  de: '1 · Kernlage',      es: '1 · Núcleo actual' } },
        { idx: 1, key: 'past',   pos: 'left',   label: { zh: '② 过往牵引', tw: '② 過往牽引', en: '2 · Past Pull',     ja: '② 過去の牽引',   ko: '② 과거의 영향',fr: '2 · Passé',         de: '2 · Vergangenheit', es: '2 · Pasado' } },
        { idx: 2, key: 'future', pos: 'right',  label: { zh: '③ 未来流向', tw: '③ 未來流向', en: '3 · Emerging Path', ja: '③ これからの流れ',ko: '③ 다가올 흐름',fr: '3 · Avenir proche', de: '3 · Zukunftspfad',  es: '3 · Camino próximo' } },
        { idx: 3, key: 'above',  pos: 'top',    label: { zh: '④ 显意识目标',tw: '④ 顯意識目標',en: '4 · Higher Aim',   ja: '④ 顕在する目標', ko: '④ 의식적 목표',fr: '4 · Objectif haut', de: '4 · Höheres Ziel',  es: '4 · Meta consciente' } },
        { idx: 4, key: 'below',  pos: 'bottom', label: { zh: '⑤ 潜层根基', tw: '⑤ 潛層根基', en: '5 · Hidden Root',   ja: '⑤ 潜在的基盤',   ko: '⑤ 내면의 뿌리',fr: '5 · Racine cachée', de: '5 · Tiefe Wurzel',  es: '5 · Raíz oculta' } }
      ]
    },
    10: {
      key: '10', count: 10,
      title: { zh: '十牌凯尔特十字', tw: '十牌凱爾特十字', en: 'Celtic Cross (10)', ja: 'ケルト十字 (10枚)', ko: '켈틱 크로스 (10장)', fr: 'Croix Celtique (10)', de: 'Keltisches Kreuz (10)', es: 'Cruz Celta (10)' },
      slots: [
        { idx: 0, key: 'present',     pos: 'cc-1', label: { zh: '① 现状核心',   tw: '① 現狀核心',   en: '1 · The Present',    ja: '① 現状の核',     ko: '① 현재 핵심',   fr: '1 · Présent',         de: '1 · Gegenwart',        es: '1 · Presente' } },
        { idx: 1, key: 'crossing',    pos: 'cc-2', cross: true, label: { zh: '② 横越阻助', tw: '② 橫越阻助', en: '2 · The Crossing',   ja: '② 交差する課題', ko: '② 교차·도전',   fr: '2 · Défi croisé',     de: '2 · Kreuzung',         es: '2 · Cruce·Desafío' } },
        { idx: 2, key: 'foundation',  pos: 'cc-3', label: { zh: '③ 潜意识根基', tw: '③ 潛意識根基', en: '3 · Foundation',     ja: '③ 潜在的根底',   ko: '③ 잠재 기반',   fr: '3 · Fondations',      de: '3 · Fundament',        es: '3 · Base oculta' } },
        { idx: 3, key: 'recent_past', pos: 'cc-4', label: { zh: '④ 近期过往',   tw: '④ 近期過往',   en: '4 · Recent Past',    ja: '④ 近き過去',     ko: '④ 최근 과거',   fr: '4 · Passé récent',    de: '4 · Jüngste Verg.',    es: '4 · Pasado reciente' } },
        { idx: 4, key: 'crown',       pos: 'cc-5', label: { zh: '⑤ 显意识顶冠', tw: '⑤ 顯意識頂冠', en: '5 · Conscious Crown',ja: '⑤ 顕在意識·冠',  ko: '⑤ 의식·목표',   fr: '5 · Couronne',        de: '5 · Krone·Ziel',       es: '5 · Corona' } },
        { idx: 5, key: 'near_future', pos: 'cc-6', label: { zh: '⑥ 近期未来',   tw: '⑥ 近期未來',   en: '6 · Near Future',    ja: '⑥ 近き未来',     ko: '⑥ 가까운 미래', fr: '6 · Futur proche',    de: '6 · Nahe Zukunft',     es: '6 · Futuro cercano' } },
        { idx: 6, key: 'self',        pos: 'cc-7', label: { zh: '⑦ 自我姿态',   tw: '⑦ 自我姿態',   en: '7 · Self Attitude',  ja: '⑦ 自身の姿勢',   ko: '⑦ 내면 태도',   fr: '7 · Attitude de soi', de: '7 · Eigene Haltung',   es: '7 · Actitud propia' } },
        { idx: 7, key: 'environment', pos: 'cc-8', label: { zh: '⑧ 外在环境',   tw: '⑧ 外在環境',   en: '8 · Environment',    ja: '⑧ 周囲と環境',   ko: '⑧ 외부 환경',   fr: '8 · Environnement',   de: '8 · Umfeld',           es: '8 · Entorno' } },
        { idx: 8, key: 'hopes_fears', pos: 'cc-9', label: { zh: '⑨ 希冀与隐忧', tw: '⑨ 希冀與隱憂', en: '9 · Hopes & Fears',  ja: '⑨ 希望と恐れ',   ko: '⑨ 희망과 두려움',fr: '9 · Espoirs & Peurs', de: '9 · Hoffnungen',       es: '9 · Anhelos y miedos' } },
        { idx: 9, key: 'outcome',     pos: 'cc-10',label: { zh: '⑩ 最终显化',   tw: '⑩ 最終顯化',   en: '10 · Final Outcome', ja: '⑩ 最終的な帰結', ko: '⑩ 최종 결말',   fr: '10 · Issue finale',   de: '10 · Endergebnis',     es: '10 · Desenlace final' } }
      ]
    }
  };

  function normLang(lang) {
    var c = String(lang || 'zh-CN').toLowerCase();
    if (c.indexOf('tw') >= 0 || c.indexOf('hk') >= 0 || c.indexOf('hant') >= 0) return 'tw';
    if (c.indexOf('zh') === 0) return 'zh';
    if (c.indexOf('ja') === 0) return 'ja';
    if (c.indexOf('ko') === 0) return 'ko';
    if (c.indexOf('fr') === 0) return 'fr';
    if (c.indexOf('de') === 0) return 'de';
    if (c.indexOf('es') === 0) return 'es';
    return 'en';
  }

  function resolveAssetBase() {
    try {
      if (global.location && /\/tiangong\//i.test(global.location.pathname)) {
        return '../assets/tarot78/';
      }
    } catch (_) {}
    return 'assets/tarot78/';
  }

  function minorCardName(suitKey, rankNum, lk) {
    var s = SUITS[suitKey] || SUITS.wands;
    var r = RANKS[rankNum] || RANKS[1];
    if (lk === 'zh' || lk === 'tw') return s[lk] + r[lk];
    if (lk === 'ja') return s.ja + 'の' + r.ja;
    if (lk === 'ko') return s.ko + ' ' + r.ko;
    if (lk === 'fr') return r.fr + ' de ' + s.fr;
    if (lk === 'de') return r.de + ' der ' + s.de;
    if (lk === 'es') return r.es + ' de ' + s.es;
    return r.en + ' of ' + s.en;
  }

  function buildDeck() {
    var deck = [];
    // 1. 22 Major Arcana
    for (var i = 0; i < MAJOR_RAW.length; i++) {
      var m = MAJOR_RAW[i];
      deck.push({
        id: m[0],
        index: i,
        arcana: 'major',
        suit: 'major',
        num: i,
        roman: m[1],
        marseilleId: m[2],
        element: m[3],
        astro: m[4],
        names: { zh: m[5], tw: m[6], en: m[7], ja: m[8], ko: m[9], fr: m[10], de: m[11], es: m[12] },
        minorRow: null
      });
    }
    // 2. 56 Minor Arcana
    var suitByPrefix = { w: 'wands', c: 'cups', s: 'swords', p: 'pentacles' };
    for (var j = 0; j < MINOR_RAW.length; j++) {
      var r = MINOR_RAW[j];
      var cid = r[0];
      var sKey = suitByPrefix[cid.charAt(0)];
      var rNum = parseInt(cid.slice(1), 10);
      var sObj = SUITS[sKey];
      deck.push({
        id: cid,
        index: 22 + j,
        arcana: 'minor',
        suit: sKey,
        num: rNum,
        roman: (RANKS[rNum] && RANKS[rNum].roman) || String(rNum),
        marseilleId: '',
        element: sObj.element,
        astro: r[1],
        names: null,
        minorRow: r
      });
    }
    return deck;
  }

  var DECK_78 = buildDeck();
  var BY_ID = Object.create(null);
  for (var di = 0; di < DECK_78.length; di++) BY_ID[DECK_78[di].id] = DECK_78[di];

  var ASTRO_PAIRS = [
    ['Uranus', '天王星'], ['Mercury', '水星'], ['Moon', '月亮'], ['Venus', '金星'],
    ['Mars', '火星'], ['Jupiter', '木星'], ['Saturn', '土星'], ['Neptune', '海王星'],
    ['Pluto', '冥王星'], ['Sun', '太阳'],
    ['Aries', '白羊座'], ['Taurus', '金牛座'], ['Gemini', '双子座'], ['Cancer', '巨蟹座'],
    ['Leo', '狮子座'], ['Virgo', '处女座'], ['Libra', '天秤座'], ['Scorpio', '天蝎座'],
    ['Sagittarius', '射手座'], ['Capricorn', '摩羯座'], ['Aquarius', '水瓶座'], ['Pisces', '双鱼座'],
    ['Root of Fire', '火元素根源'], ['Root of Water', '水元素根源'],
    ['Root of Air', '风元素根源'], ['Root of Earth', '土元素根源'],
    ['Earth of Fire', '火中之土'], ['Fire of Fire', '火中之火'], ['Water of Fire', '火中之水'], ['Air of Fire', '火中之风'],
    ['Earth of Water', '水中之土'], ['Fire of Water', '水中之火'], ['Water of Water', '水中之水'], ['Air of Water', '水中之风'],
    ['Earth of Air', '风中之土'], ['Fire of Air', '风中之火'], ['Water of Air', '风中之水'], ['Air of Air', '风中之风'],
    ['Earth of Earth', '土中之土'], ['Fire of Earth', '土中之火'], ['Water of Earth', '土中之水'], ['Air of Earth', '土中之风']
  ];
  var ASTRO_EN_TO_ZH = Object.create(null);
  var ASTRO_ZH_TO_EN = Object.create(null);
  for (var ai = 0; ai < ASTRO_PAIRS.length; ai++) {
    ASTRO_EN_TO_ZH[ASTRO_PAIRS[ai][0]] = ASTRO_PAIRS[ai][1];
    ASTRO_ZH_TO_EN[ASTRO_PAIRS[ai][1]] = ASTRO_PAIRS[ai][0];
  }

  function localizeAstro(raw, lk) {
    if (!raw) return '';
    var s = String(raw).trim();
    var isZh = lk === 'zh' || lk === 'tw';
    if (isZh) {
      if (ASTRO_EN_TO_ZH[s]) return ASTRO_EN_TO_ZH[s];
      var mIn = s.match(/^([A-Za-z]+)\s+in\s+([A-Za-z]+)$/);
      if (mIn && ASTRO_EN_TO_ZH[mIn[1]] && ASTRO_EN_TO_ZH[mIn[2]]) {
        return ASTRO_EN_TO_ZH[mIn[1]] + '落' + ASTRO_EN_TO_ZH[mIn[2]];
      }
      return s.replace(/\s*·\s*/g, '').replace(/在/g, '落');
    } else {
      var clean = s.replace(/\s*·\s*/g, '');
      if (ASTRO_ZH_TO_EN[clean]) return ASTRO_ZH_TO_EN[clean];
      var mZh = clean.match(/^(.+?)在(.+)$/);
      if (mZh && ASTRO_ZH_TO_EN[mZh[1]] && ASTRO_ZH_TO_EN[mZh[2]]) {
        return ASTRO_ZH_TO_EN[mZh[1]] + ' in ' + ASTRO_ZH_TO_EN[mZh[2]];
      }
      return s;
    }
  }

  function getCardReading(cardOrId, reversed, lang) {
    var card = typeof cardOrId === 'string' ? BY_ID[cardOrId] : cardOrId;
    if (!card) return null;
    var lk = normLang(lang);
    var isZh = lk === 'zh' || lk === 'tw';
    var imgUrl = resolveAssetBase() + card.id + '.webp';
    var elMeta = ELEMENTS[card.element] || ELEMENTS.fire;
    var suitMeta = SUITS[card.suit] || SUITS.major;
    var name = card.arcana === 'major'
      ? (card.names[lk] || card.names.en)
      : minorCardName(card.suit, card.num, lk);
    var nameEn = card.arcana === 'major' ? card.names.en : minorCardName(card.suit, card.num, 'en');

    var kw = '', meaning = '', verse = '';
    if (card.arcana === 'major') {
      // 优先经由 SNC_TAROT_22_DATA.forLang(lang) 无损读取（zh-CN 纯简体原典、zh-TW 繁体、其余 6 语种自动合并）
      var hit = null;
      try {
        if (global.SNC_TAROT_22_DATA) {
          if (lk === 'zh' && global.SNC_TAROT_22_DATA.ARCANA_22_ORACLES) {
            hit = global.SNC_TAROT_22_DATA.ARCANA_22_ORACLES[card.marseilleId] || null;
          } else if (typeof global.SNC_TAROT_22_DATA.forLang === 'function') {
            var localized22 = global.SNC_TAROT_22_DATA.forLang(lang);
            hit = localized22 && localized22[card.marseilleId] || null;
          }
        }
      } catch (_) {}
      if (!hit) {
        var i18nMap = global.SNC_TAROT_I18N || {};
        hit = (i18nMap[lk] && i18nMap[lk][card.marseilleId]) || (i18nMap.en && i18nMap.en[card.marseilleId]) || null;
      }
      if (hit) {
        kw = reversed ? hit.reversedKeywords : hit.uprightKeywords;
        verse = reversed ? hit.reversedVerse : hit.uprightVerse;
        meaning = reversed ? hit.reversedOracle : hit.uprightOracle;
      }
      if (!meaning) {
        kw = isZh ? (reversed ? '内省 · 转折' : '启示 · 显化') : (reversed ? 'Reflection · Shift' : 'Arcana · Awakening');
        meaning = isZh ? (name + '象征命运大周期中的重要转折与觉醒。') : (nameEn + ' illuminates a pivotal archetype in your current journey.');
      }
    } else {
      var mr = card.minorRow;
      kw = reversed ? (isZh ? mr[4] : mr[5]) : (isZh ? mr[2] : mr[3]);
      meaning = reversed ? (isZh ? mr[8] : mr[9]) : (isZh ? mr[6] : mr[7]);
      verse = meaning;
    }

    return {
      id: card.id,
      arcana: card.arcana,
      suit: card.suit,
      suitLabel: suitMeta[lk] || suitMeta.en,
      num: card.num,
      roman: card.roman,
      name: name,
      nameEn: nameEn,
      element: elMeta,
      astro: localizeAstro(card.astro, lk),
      reversed: Boolean(reversed),
      imgUrl: imgUrl,
      keywords: kw,
      verse: verse,
      meaning: meaning
    };
  }

  function getSpreadDef(spreadCount, lang) {
    var def = SPREADS[spreadCount] || SPREADS[1];
    var lk = normLang(lang);
    return {
      key: def.key,
      count: def.count,
      title: def.title[lk] || def.title.en,
      slots: def.slots.map(function (sl) {
        return {
          idx: sl.idx,
          key: sl.key,
          pos: sl.pos || ('slot-' + sl.idx),
          cross: Boolean(sl.cross),
          label: sl.label[lk] || sl.label.en
        };
      })
    };
  }

  function analyzeSpread(spreadCount, picks, lang) {
    var lk = normLang(lang);
    var isZh = lk === 'zh' || lk === 'tw';
    var def = getSpreadDef(spreadCount, lang);
    var elCounts = { fire: 0, water: 0, air: 0, earth: 0 };
    var majorCount = 0, revCount = 0;

    var hydrated = (picks || []).map(function (p, i) {
      var cardId = (p && p.card && p.card.id) || (p && p.cardId) || 'm00';
      var r = getCardReading(cardId, Boolean(p && p.reversed), lang);
      var slot = def.slots[i] || { idx: i, key: 'slot' + i, pos: 's' + i, cross: false, label: '#' + (i + 1) };
      if (r) {
        if (elCounts[r.element.key] != null) elCounts[r.element.key] += 1;
        if (r.arcana === 'major') majorCount += 1;
        if (r.reversed) revCount += 1;
      }
      return {
        slotIndex: i,
        slotKey: slot.key,
        slotPos: slot.pos,
        slotLabel: slot.label,
        cross: slot.cross,
        card: r,
        reversed: Boolean(p && p.reversed)
      };
    });

    var total = hydrated.length || 1;
    var elements = ['fire', 'water', 'air', 'earth'].map(function (k) {
      var m = ELEMENTS[k];
      return {
        key: k,
        label: m[lk] || m.en,
        color: m.color,
        cls: m.cls,
        count: elCounts[k],
        pct: Math.round((elCounts[k] / total) * 100)
      };
    });

    var domEl = elements.slice().sort(function (a, b) { return b.count - a.count; })[0];
    var summaryLines = [
      (isZh ? '塔罗牌阵：' : 'Tarot Spread: ') + def.title + ' (' + hydrated.length + (isZh ? '张 · 1909 韦特 78 牌组' : ' cards · 1909 RWS 78-Card Deck') + ')',
      (isZh ? '四元素分布：' : 'Elements: ') + elements.map(function (e) { return e.label + ' ' + e.count + '(' + e.pct + '%)'; }).join(' · ') +
        ' | ' + (isZh ? ('大阿卡纳 ' + majorCount + '/' + hydrated.length + ' · 逆位 ' + revCount) : ('Major ' + majorCount + '/' + hydrated.length + ' · Reversed ' + revCount))
    ];
    hydrated.forEach(function (h) {
      if (!h.card) return;
      var ori = h.reversed ? (isZh ? '逆位' : 'Reversed') : (isZh ? '正位' : 'Upright');
      summaryLines.push(h.slotLabel + '：' + h.card.name + ' (' + h.card.nameEn + ', ' + ori + ') — ' + h.card.keywords);
    });

    return {
      oracleType: hydrated.length >= 3 ? 'tarot_spread' : 'tarot',
      spreadCount: def.count,
      spreadTitle: def.title,
      picks: hydrated,
      elements: elements,
      dominantElement: domEl,
      majorCount: majorCount,
      minorCount: hydrated.length - majorCount,
      reversedCount: revCount,
      chartSummary: summaryLines.join('\n')
    };
  }

  global.SNC_TAROT78 = {
    DECK_78: DECK_78,
    BY_ID: BY_ID,
    ELEMENTS: ELEMENTS,
    SUITS: SUITS,
    SPREADS: SPREADS,
    resolveAssetBase: resolveAssetBase,
    getCardReading: getCardReading,
    getSpreadDef: getSpreadDef,
    analyzeSpread: analyzeSpread
  };
})(typeof window !== 'undefined' ? window : globalThis);
