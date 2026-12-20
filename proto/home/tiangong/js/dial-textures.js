const __DIAL_MOD__ = (() => {
/**
 * dial_textures.js
 * 东方玄幻双面天文表盘 · 瑞士制表级程序化多通道贴图引擎（ES Module / 零外部依赖）
 *
 * 视觉体系：路线 A（宋代石刻金石拓片 × 瑞士复杂功能腕表盘面 × 光学玻璃激光内雕）
 * UV 契约：texture.flipY = false；画布顶部 (cx, 0) = 12点钟(正南)，右侧 (size, cy) = 3点钟(正西)
 */
const DIAL_UV_BANDS = {
  core: [0, 1],
  bagua: [0.6776, 1],
  xingguan: [0.7711, 1],
};

// ============================================================================
// 一、视觉色板与字体栈规范（严格去紫、去荧光、去廉价光晕）
// ============================================================================

const FONTS = {
  hanzi: '"Zhuque Fangsong", "FangSong", "STFangsong", "Songti SC", serif',
  latin: '"Cinzel", "Cormorant SC", Georgia, serif',
};

const PALETTE_SURFACE = {
  mistBand: 'rgba(236, 239, 243, 0.16)',
  mistSubtle: 'rgba(236, 239, 243, 0.08)',
  ink: '#161A22',
  inkMuted: 'rgba(22, 26, 34, 0.78)',
  inkHair: 'rgba(22, 26, 34, 0.42)',
  bronze: '#C5A059',
  darkBronze: '#8C6F38',
  bronzeHair: 'rgba(140, 111, 56, 0.55)',
  cinnabar: '#C93B2B',
  emissiveStar: '#F3DFB4',
  emissiveRed: '#D84736',
  emissiveReticle: '#D6DEE8',
};

const PALETTE_INNER = {
  graphiteBand: 'rgba(10, 12, 16, 0.24)',
  graphiteSubtle: 'rgba(10, 12, 16, 0.14)',
  silver: '#DCE3EE',
  frost: '#9AA6B8',
  frostHair: 'rgba(154, 166, 184, 0.42)',
  bronze: '#C5A059',
  darkBronze: '#8C6F38',
  bronzeHair: 'rgba(197, 160, 89, 0.48)',
  cinnabar: '#C93B2B',
  emissiveStar: '#DCE6F5',
  emissiveBronze: '#D6B06A',
  emissiveRed: '#CF3E2E',
};

// ============================================================================
// 二、天文历法与周易奇门考据数据表（100% 完整）
// ============================================================================

// 文王后天八卦（上南12点离、下北6点坎、左东9点震、右西3点兑；bits = [初爻(内), 中爻(中), 上爻(外)]）
const LATER_HEAVEN_BAGUA = [
  { deg: 0,   name: '离', bits: [1, 0, 1], gate: '景门', dir: '南',   element: '火' },
  { deg: 45,  name: '坤', bits: [0, 0, 0], gate: '死门', dir: '西南', element: '土' },
  { deg: 90,  name: '兑', bits: [1, 1, 0], gate: '惊门', dir: '西',   element: '金' },
  { deg: 135, name: '乾', bits: [1, 1, 1], gate: '开门', dir: '西北', element: '金' },
  { deg: 180, name: '坎', bits: [0, 1, 0], gate: '休门', dir: '北',   element: '水' },
  { deg: 225, name: '艮', bits: [0, 0, 1], gate: '生门', dir: '东北', element: '土' },
  { deg: 270, name: '震', bits: [1, 0, 0], gate: '伤门', dir: '东',   element: '木' },
  { deg: 315, name: '巽', bits: [0, 1, 1], gate: '杜门', dir: '东南', element: '木' },
];

// 伏羲先天八卦（上南12点乾、下北6点坤、左东9点离、右西3点坎；bits = [初爻(内), 中爻(中), 上爻(外)]）
const EARLIER_HEAVEN_BAGUA = [
  { deg: 0,   name: '乾', bits: [1, 1, 1], deity: '值符', dir: '南' },
  { deg: 45,  name: '巽', bits: [0, 1, 1], deity: '腾蛇', dir: '西南' },
  { deg: 90,  name: '坎', bits: [0, 1, 0], deity: '太阴', dir: '西' },
  { deg: 135, name: '艮', bits: [0, 0, 1], deity: '六合', dir: '西北' },
  { deg: 180, name: '坤', bits: [0, 0, 0], deity: '白虎', dir: '北' },
  { deg: 225, name: '震', bits: [1, 0, 0], deity: '玄武', dir: '东北' },
  { deg: 270, name: '离', bits: [1, 0, 1], deity: '九地', dir: '东' },
  { deg: 315, name: '兑', bits: [1, 1, 0], deity: '九天', dir: '东南' },
];

// 八宫六十四卦完整名录（按后天八宫顺序，每宫 8 卦共 64 卦）
const SIXTY_FOUR_HEXAGRAMS_LATER = [
  // 离宫（12点）
  '离', '旅', '鼎', '未', '蒙', '涣', '讼', '同',
  // 坤宫（1:30）
  '坤', '复', '临', '泰', '壮', '夬', '需', '比',
  // 兑宫（3点）
  '兑', '困', '萃', '咸', '蹇', '谦', '过', '归',
  // 乾宫（4:30）
  '乾', '姤', '遁', '否', '观', '剥', '晋', '有',
  // 坎宫（6点）
  '坎', '节', '屯', '既', '革', '丰', '夷', '师',
  // 艮宫（7:30）
  '艮', '贲', '畜', '损', '睽', '履', '孚', '渐',
  // 震宫（9点）
  '震', '豫', '解', '恒', '升', '井', '大', '随',
  // 巽宫（10:30）
  '巽', '小', '家', '益', '妄', '嗑', '颐', '蛊',
];

// 先天六十四卦圆图序列（按乾、巽、坎、艮、坤、震、离、兑八宫顺序共 64 卦）
const SIXTY_FOUR_HEXAGRAMS_EARLIER = [
  // 乾宫
  '乾', '夬', '有', '壮', '小', '需', '畜', '泰',
  // 巽宫
  '姤', '大', '鼎', '恒', '巽', '井', '蛊', '升',
  // 坎宫
  '讼', '困', '未', '解', '涣', '坎', '蒙', '师',
  // 艮宫
  '遁', '咸', '旅', '过', '渐', '蹇', '艮', '谦',
  // 坤宫
  '否', '萃', '晋', '豫', '观', '比', '剥', '坤',
  // 震宫
  '妄', '随', '嗑', '震', '益', '屯', '颐', '复',
  // 离宫
  '同', '革', '离', '丰', '家', '既', '贲', '夷',
  // 兑宫
  '履', '兑', '睽', '归', '孚', '节', '损', '临',
];

// 十二地支与十二星次（传统罗盘方位：12点=午·鹑火，3点=酉·大梁，6点=子·玄枵，9点=卯·大火，顺时针排布）
const TWELVE_BRANCHES_SURFACE = [
  { deg: 0,   branch: '午', xingci: '鹑火', roman: 'XII' },
  { deg: 30,  branch: '未', xingci: '鹑首', roman: 'I' },
  { deg: 60,  branch: '申', xingci: '实沈', roman: 'II' },
  { deg: 90,  branch: '酉', xingci: '大梁', roman: 'III' },
  { deg: 120, branch: '戌', xingci: '降娄', roman: 'IV' },
  { deg: 150, branch: '亥', xingci: '娵訾', roman: 'V' },
  { deg: 180, branch: '子', xingci: '玄枵', roman: 'VI' },
  { deg: 210, branch: '丑', xingci: '星纪', roman: 'VII' },
  { deg: 240, branch: '寅', xingci: '析木', roman: 'VIII' },
  { deg: 270, branch: '卯', xingci: '大火', roman: 'IX' },
  { deg: 300, branch: '辰', xingci: '寿星', roman: 'X' },
  { deg: 330, branch: '巳', xingci: '鹑尾', roman: 'XI' },
];

// 里世界十二地支逆行排布（12点=午，顺时针逆溯：午巳辰卯寅丑子亥戌酉申未）
const TWELVE_BRANCHES_INNER = [
  { deg: 0,   branch: '午' },
  { deg: 30,  branch: '巳' },
  { deg: 60,  branch: '辰' },
  { deg: 90,  branch: '卯' },
  { deg: 120, branch: '寅' },
  { deg: 150, branch: '丑' },
  { deg: 180, branch: '子' },
  { deg: 210, branch: '亥' },
  { deg: 240, branch: '戌' },
  { deg: 270, branch: '酉' },
  { deg: 300, branch: '申' },
  { deg: 330, branch: '未' },
];

// 六十甲子（十天干 × 十二地支完整生成）
const HEAVENLY_STEMS = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const EARTHLY_BRANCHES_ORDER = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const SIXTY_JIAZI = Array.from({ length: 60 }, (_, i) => (
  HEAVENLY_STEMS[i % 10] + EARTHLY_BRANCHES_ORDER[i % 12]
));

// 二十八星宿完整四象数据 + 苏州石刻天文图几何星官连线（局部坐标 [-1, 1] × [-1, 1]）
// 方位排布严格遵循传统天球罗盘逆时针黄道次序，确保《尚书·尧典》四仲中星（星/午、昴/酉、虚/子、房/卯）精确对正四正位
const MANSION_QUADRANTS = [
  {
    quadrant: '南',
    beast: '朱雀',
    centerDeg: 0, // 正南 12点
    mansions: [
      {
        name: '井',
        stars: [[-0.55, -0.75], [-0.45, 0.0], [-0.50, 0.72], [0.48, -0.72], [0.45, 0.05], [0.55, 0.75]],
        edges: [[0, 1], [1, 2], [3, 4], [4, 5], [1, 4]],
      },
      {
        name: '鬼',
        stars: [[-0.55, -0.55], [0.55, -0.50], [0.50, 0.55], [-0.52, 0.52], [0.0, 0.0]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      },
      {
        name: '柳',
        stars: [[-0.78, -0.15], [-0.45, -0.55], [0.0, -0.58], [0.42, -0.25], [0.62, 0.25], [0.35, 0.68]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
      },
      {
        name: '星',
        stars: [[-0.65, -0.50], [-0.22, -0.15], [0.22, -0.35], [0.65, 0.10], [0.18, 0.65]],
        edges: [[0, 1], [1, 2], [2, 3], [1, 4]],
      },
      {
        name: '张',
        stars: [[-0.68, -0.25], [-0.15, -0.68], [0.58, -0.40], [0.68, 0.25], [0.08, 0.68], [-0.55, 0.35]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]],
      },
      {
        name: '翼',
        stars: [[-0.75, -0.45], [-0.25, -0.12], [0.25, -0.12], [0.75, -0.45], [-0.38, 0.58], [0.38, 0.58]],
        edges: [[0, 1], [1, 2], [2, 3], [1, 4], [2, 5], [4, 5]],
      },
      {
        name: '轸',
        stars: [[-0.58, -0.55], [0.58, -0.48], [0.42, 0.58], [-0.46, 0.52]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      },
    ],
  },
  {
    quadrant: '西',
    beast: '白虎',
    centerDeg: 90, // 正西 3点
    mansions: [
      {
        name: '奎',
        stars: [[-0.75, 0.05], [-0.32, -0.58], [0.32, -0.52], [0.78, 0.02], [0.30, 0.55], [-0.32, 0.58]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]],
      },
      {
        name: '娄',
        stars: [[-0.65, 0.32], [0.05, -0.45], [0.68, 0.18]],
        edges: [[0, 1], [1, 2]],
      },
      {
        name: '胃',
        stars: [[0.0, -0.62], [0.58, 0.45], [-0.58, 0.45]],
        edges: [[0, 1], [1, 2], [2, 0]],
      },
      {
        name: '昴',
        stars: [[-0.52, -0.28], [-0.15, -0.55], [0.38, -0.32], [0.52, 0.22], [0.05, 0.52], [-0.45, 0.30]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 4]],
      },
      {
        name: '毕',
        stars: [[-0.68, -0.62], [-0.28, -0.15], [0.02, 0.28], [0.32, -0.15], [0.70, -0.60], [0.02, 0.78]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [2, 5]],
      },
      {
        name: '觜',
        stars: [[0.0, -0.48], [0.42, 0.36], [-0.42, 0.36]],
        edges: [[0, 1], [1, 2], [2, 0]],
      },
      {
        name: '参',
        stars: [[-0.56, -0.72], [0.56, -0.68], [-0.24, 0.0], [0.0, 0.0], [0.24, 0.0], [-0.52, 0.72], [0.54, 0.72]],
        edges: [[0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]],
      },
    ],
  },
  {
    quadrant: '北',
    beast: '玄武',
    centerDeg: 180, // 正北 6点
    mansions: [
      {
        name: '斗',
        stars: [[-0.72, 0.52], [-0.36, 0.22], [0.02, 0.02], [0.22, -0.52], [0.68, -0.42], [0.58, 0.28]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 2]],
      },
      {
        name: '牛',
        stars: [[0.0, -0.68], [-0.52, -0.05], [0.52, -0.05], [0.0, 0.12], [0.0, 0.72]],
        edges: [[0, 1], [0, 2], [1, 3], [2, 3], [3, 4]],
      },
      {
        name: '女',
        stars: [[-0.48, -0.58], [0.48, -0.32], [0.42, 0.56], [-0.52, 0.34]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      },
      {
        name: '虚',
        stars: [[0.0, -0.62], [0.0, 0.62]],
        edges: [[0, 1]],
      },
      {
        name: '危',
        stars: [[-0.65, 0.32], [0.02, -0.52], [0.68, 0.28]],
        edges: [[0, 1], [1, 2]],
      },
      {
        name: '室',
        stars: [[-0.12, -0.66], [-0.12, 0.66], [0.45, -0.36], [0.45, 0.36]],
        edges: [[0, 1], [0, 2], [2, 3]],
      },
      {
        name: '壁',
        stars: [[0.0, -0.64], [0.0, 0.64]],
        edges: [[0, 1]],
      },
    ],
  },
  {
    quadrant: '东',
    beast: '青龙',
    centerDeg: 270, // 正东 9点
    mansions: [
      {
        name: '角',
        stars: [[0.0, -0.65], [0.0, 0.65]],
        edges: [[0, 1]],
      },
      {
        name: '亢',
        stars: [[-0.65, -0.28], [-0.22, -0.58], [0.25, -0.52], [0.68, -0.12]],
        edges: [[0, 1], [1, 2], [2, 3]],
      },
      {
        name: '氐',
        stars: [[-0.58, -0.45], [0.55, -0.55], [0.60, 0.48], [-0.48, 0.55]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      },
      {
        name: '房',
        stars: [[-0.10, -0.72], [0.12, -0.24], [0.14, 0.24], [-0.08, 0.72]],
        edges: [[0, 1], [1, 2], [2, 3]],
      },
      {
        name: '心',
        stars: [[-0.55, -0.35], [0.02, 0.06], [0.58, 0.44]],
        edges: [[0, 1], [1, 2]],
      },
      {
        name: '尾',
        stars: [[-0.58, -0.62], [-0.52, -0.05], [-0.30, 0.52], [0.22, 0.68], [0.64, 0.32], [0.54, -0.22]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
      },
      {
        name: '箕',
        stars: [[-0.58, -0.52], [0.58, -0.42], [0.42, 0.58], [-0.46, 0.50]],
        edges: [[0, 1], [1, 2], [2, 3], [3, 0]],
      },
    ],
  },
];

// 里世界核心镜面：逆旋北斗七星阵轨（极坐标：{ deg, rRatio, name, mag }）
// 围绕中央九叠篆方阵框逆旋布阵，避让裏界黑曜棱镜投影核心域 (r <= 0.33R)
const BIG_DIPPER_INNER = [
  { name: '天枢', deg: 342, rRatio: 0.455, mag: 1.0 },
  { name: '天璇', deg: 14,  rRatio: 0.448, mag: 0.92 },
  { name: '天玑', deg: 52,  rRatio: 0.528, mag: 0.88 },
  { name: '天权', deg: 86,  rRatio: 0.478, mag: 0.78 },
  { name: '玉衡', deg: 130, rRatio: 0.505, mag: 1.0 },
  { name: '开阳', deg: 174, rRatio: 0.542, mag: 0.94, companion: { deg: 171.2, rRatio: 0.562 } },
  { name: '摇光', deg: 222, rRatio: 0.518, mag: 0.96 },
];

// 里世界外星环：紫微垣/三台/天罡/勾陈/文昌深空星官轨道（每组星官按角区分布于 0.80R ~ 0.935R）
const ZIWEI_STAR_GROUPS = [
  {
    name: '紫微左垣',
    labelDeg: 0,
    stars: [
      { deg: 334, r: 0.900, chief: true },
      { deg: 343, r: 0.919 },
      { deg: 352, r: 0.936 },
      { deg: 0,   r: 0.946, chief: true },
      { deg: 9,   r: 0.942 },
      { deg: 17,  r: 0.930 },
      { deg: 24,  r: 0.913 },
      { deg: 30,  r: 0.896 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]],
  },
  {
    name: '天罡北极',
    labelDeg: 60,
    stars: [
      { deg: 44, r: 0.908 },
      { deg: 52, r: 0.923 },
      { deg: 60, r: 0.932, chief: true },
      { deg: 69, r: 0.925 },
      { deg: 77, r: 0.907 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4]],
  },
  {
    name: '三台星官',
    labelDeg: 120,
    stars: [
      { deg: 100, r: 0.907, chief: true }, { deg: 104, r: 0.933 },
      { deg: 118, r: 0.908, chief: true }, { deg: 122, r: 0.936 },
      { deg: 136, r: 0.907, chief: true }, { deg: 140, r: 0.933 },
    ],
    edges: [[0, 1], [2, 3], [4, 5], [1, 2], [3, 4]],
  },
  {
    name: '紫微右垣',
    labelDeg: 180,
    stars: [
      { deg: 154, r: 0.900, chief: true },
      { deg: 163, r: 0.921 },
      { deg: 172, r: 0.939 },
      { deg: 180, r: 0.946, chief: true },
      { deg: 189, r: 0.938 },
      { deg: 198, r: 0.921 },
      { deg: 206, r: 0.901 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]],
  },
  {
    name: '勾陈六星',
    labelDeg: 240,
    stars: [
      { deg: 222, r: 0.901, chief: true },
      { deg: 230, r: 0.918 },
      { deg: 239, r: 0.936 },
      { deg: 248, r: 0.940 },
      { deg: 256, r: 0.925 },
      { deg: 251, r: 0.905 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
  {
    name: '文昌六星',
    labelDeg: 300,
    stars: [
      { deg: 280, r: 0.905 },
      { deg: 288, r: 0.927 },
      { deg: 296, r: 0.942, chief: true },
      { deg: 305, r: 0.941 },
      { deg: 314, r: 0.925 },
      { deg: 320, r: 0.903 },
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]],
  },
];

// ============================================================================
// 三、底层几何与多通道精密绘制原语
// ============================================================================

/**
 * 时钟角度转 Canvas 弧度：0° = 12点钟(上)，90° = 3点钟(右)，180° = 6点钟(下)，270° = 9点钟(左)
 */
function degToRad(deg) {
  return ((deg - 90) * Math.PI) / 180;
}

function polarToXY(cx, cy, r, deg) {
  const rad = degToRad(deg);
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function createCanvas(size) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(size, size);
  }
  throw new Error('dial_textures.js requires a DOM Canvas or OffscreenCanvas environment.');
}

function isMetallicStyle(col) {
  if (!col || typeof col !== 'string') return false;
  const s = col.toLowerCase();
  return s.includes('c5a059') || s.includes('8c6f38') || s.includes('197, 160, 89') || s.includes('140, 111, 56') || s.includes('dce3ee') || s.includes('d6b06a') || s.includes('f3dfb4');
}

function createChannelSet(size) {
  const color = createCanvas(size);
  const bump = createCanvas(size);
  const emissive = createCanvas(size);
  const roughness = createCanvas(size);

  const cCtx = color.getContext('2d');
  const bCtx = bump.getContext('2d');
  const eCtx = emissive.getContext('2d');
  const rCtx = roughness.getContext('2d');

  // color 全透明底；bump/emissive 黑底；roughness 默认哑光石刻基准 (#D6D6D6 ≈ 0.84)
  cCtx.clearRect(0, 0, size, size);

  bCtx.fillStyle = '#000000';
  bCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#D6D6D6';
  rCtx.fillRect(0, 0, size, size);

  for (const ctx of [cCtx, bCtx, eCtx, rCtx]) {
    ctx.imageSmoothingEnabled = true;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  return { color, bump, emissive, roughness, cCtx, bCtx, eCtx, rCtx };
}

/**
 * 同步在 color 与 bump 通道描边同心圆
 */
function strokeRing(ch, cx, cy, r, lineWidth, colorStyle, bumpLevel = 210, dash = null) {
  const { cCtx, bCtx, rCtx } = ch;
  if (rCtx) {
    const rVal = isMetallicStyle(colorStyle) ? '#363636' : '#C8C8C8';
    rCtx.save();
    rCtx.beginPath();
    if (dash) rCtx.setLineDash(dash);
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.strokeStyle = rVal;
    rCtx.lineWidth = lineWidth;
    rCtx.stroke();
    rCtx.restore();
  }
  cCtx.save();
  cCtx.beginPath();
  if (dash) cCtx.setLineDash(dash);
  cCtx.arc(cx, cy, r, 0, Math.PI * 2);
  cCtx.strokeStyle = colorStyle;
  cCtx.lineWidth = lineWidth;
  cCtx.stroke();
  cCtx.restore();

  if (bumpLevel > 0) {
    bCtx.save();
    bCtx.beginPath();
    if (dash) bCtx.setLineDash(dash);
    bCtx.arc(cx, cy, r, 0, Math.PI * 2);
    bCtx.strokeStyle = `rgb(${bumpLevel},${bumpLevel},${bumpLevel})`;
    bCtx.lineWidth = lineWidth;
    bCtx.stroke();
    bCtx.restore();
  }
}

/**
 * 在 color 通道铺设极淡环形底色（保持内外透明穿透）
 */
function fillAnnulus(ctx, cx, cy, rInner, rOuter, fillStyle) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, Math.PI * 2, false);
  if (rInner > 0) {
    ctx.arc(cx, cy, rInner, 0, Math.PI * 2, true);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.restore();
}

/**
 * 强制裁切环形安全区，确保内圈绝对零像素泄漏（RGBA alpha === 0）
 */
function clearInnerHole(ch, cx, cy, holeRadius) {
  const { cCtx, bCtx, eCtx } = ch;
  cCtx.save();
  cCtx.globalCompositeOperation = 'destination-out';
  cCtx.beginPath();
  cCtx.arc(cx, cy, holeRadius, 0, Math.PI * 2);
  cCtx.fillStyle = '#000000';
  cCtx.fill();
  cCtx.restore();

  bCtx.save();
  bCtx.beginPath();
  bCtx.arc(cx, cy, holeRadius, 0, Math.PI * 2);
  bCtx.fillStyle = '#000000';
  bCtx.fill();
  bCtx.restore();

  eCtx.save();
  eCtx.beginPath();
  eCtx.arc(cx, cy, holeRadius, 0, Math.PI * 2);
  eCtx.fillStyle = '#000000';
  eCtx.fill();
  eCtx.restore();
}

/**
 * 绘制径向刻度线（同步 color & bump）
 */
function drawRadialTick(ch, cx, cy, deg, r1, r2, width, colorStyle, bumpLevel = 190) {
  const p1 = polarToXY(cx, cy, r1, deg);
  const p2 = polarToXY(cx, cy, r2, deg);
  const { cCtx, bCtx, rCtx } = ch;
  if (rCtx) {
    rCtx.save();
    rCtx.beginPath();
    rCtx.moveTo(p1.x, p1.y);
    rCtx.lineTo(p2.x, p2.y);
    rCtx.strokeStyle = isMetallicStyle(colorStyle) ? '#343434' : '#CCCCCC';
    rCtx.lineWidth = width;
    rCtx.stroke();
    rCtx.restore();
  }

  cCtx.save();
  cCtx.beginPath();
  cCtx.moveTo(p1.x, p1.y);
  cCtx.lineTo(p2.x, p2.y);
  cCtx.strokeStyle = colorStyle;
  cCtx.lineWidth = width;
  cCtx.lineCap = 'butt';
  cCtx.stroke();
  cCtx.restore();

  if (bumpLevel > 0) {
    bCtx.save();
    bCtx.beginPath();
    bCtx.moveTo(p1.x, p1.y);
    bCtx.lineTo(p2.x, p2.y);
    bCtx.strokeStyle = `rgb(${bumpLevel},${bumpLevel},${bumpLevel})`;
    bCtx.lineWidth = width;
    bCtx.lineCap = 'butt';
    bCtx.stroke();
    bCtx.restore();
  }
}

/**
 * 绘制沿切线排布、底部朝向圆心的文字（全环统一罗盘正读方向）
 */
function drawRadialText(ch, cx, cy, deg, r, text, font, colorStyle, bumpLevel = 235) {
  const pos = polarToXY(cx, cy, r, deg);
  const rot = (deg * Math.PI) / 180;
  const { cCtx, bCtx, rCtx } = ch;
  if (rCtx) {
    rCtx.save();
    rCtx.translate(pos.x, pos.y);
    rCtx.rotate(rot);
    rCtx.font = font;
    // 表界墨字保持哑光石刻 (#DCDCDC ≈ 0.86)，裏界银字/青铜字呈锐利金属反光 (#3C3C3C ≈ 0.24)
    rCtx.fillStyle = isMetallicStyle(colorStyle) ? '#3C3C3C' : '#DCDCDC';
    rCtx.textAlign = 'center';
    rCtx.textBaseline = 'middle';
    rCtx.fillText(text, 0, 0);
    rCtx.restore();
  }

  cCtx.save();
  cCtx.translate(pos.x, pos.y);
  cCtx.rotate(rot);
  cCtx.font = font;
  cCtx.fillStyle = colorStyle;
  cCtx.textAlign = 'center';
  cCtx.textBaseline = 'middle';
  cCtx.fillText(text, 0, 0);
  cCtx.restore();

  if (bumpLevel > 0) {
    bCtx.save();
    bCtx.translate(pos.x, pos.y);
    bCtx.rotate(rot);
    bCtx.font = font;
    bCtx.fillStyle = `rgb(${bumpLevel},${bumpLevel},${bumpLevel})`;
    bCtx.textAlign = 'center';
    bCtx.textBaseline = 'middle';
    bCtx.fillText(text, 0, 0);
    bCtx.restore();
  }
}

/**
 * 绘制极微朱砂校位十字或八角封印准星（同步极克制微光）
 */
function drawCalibrationCross(ch, x, y, armLen, lineWidth, colorStyle, emissiveColor = null) {
  const { cCtx, bCtx, eCtx } = ch;
  const gap = armLen * 0.28;

  const paint = (ctx, stroke, lw) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x - armLen, y);
    ctx.lineTo(x - gap, y);
    ctx.moveTo(x + gap, y);
    ctx.lineTo(x + armLen, y);
    ctx.moveTo(x, y - armLen);
    ctx.lineTo(x, y - gap);
    ctx.moveTo(x, y + gap);
    ctx.lineTo(x, y + armLen);
    ctx.stroke();

    ctx.fillStyle = stroke;
    ctx.beginPath();
    ctx.arc(x, y, lw * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  paint(cCtx, colorStyle, lineWidth);
  paint(bCtx, '#E8E8E8', lineWidth);
  if (emissiveColor) {
    eCtx.save();
    eCtx.fillStyle = emissiveColor;
    eCtx.beginPath();
    eCtx.arc(x, y, lineWidth * 1.05, 0, Math.PI * 2);
    eCtx.fill();
    eCtx.restore();
  }
}

/**
 * 绘制宋刻金石微朱砂方印（内置 3px 呼吸开窗清空底层刻度穿线，高定腕表开窗质感）
 */
function drawMicroCinnabarSeal(ch, cx, cy, deg, r, boxSize, charText, u, emissiveDot = true) {
  const pos = polarToXY(cx, cy, r, deg);
  const rot = (deg * Math.PI) / 180;
  const { cCtx, bCtx, eCtx } = ch;
  const half = boxSize / 2;
  const pad = 3.0 * u;

  // 三通道开窗清空底层穿线
  cCtx.save();
  cCtx.translate(pos.x, pos.y);
  cCtx.rotate(rot);
  cCtx.globalCompositeOperation = 'destination-out';
  cCtx.fillStyle = '#000000';
  cCtx.fillRect(-(half + pad), -(half + pad), boxSize + pad * 2, boxSize + pad * 2);
  cCtx.restore();

  bCtx.save();
  bCtx.translate(pos.x, pos.y);
  bCtx.rotate(rot);
  bCtx.fillStyle = '#000000';
  bCtx.fillRect(-(half + pad), -(half + pad), boxSize + pad * 2, boxSize + pad * 2);
  bCtx.restore();

  eCtx.save();
  eCtx.translate(pos.x, pos.y);
  eCtx.rotate(rot);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(-(half + pad), -(half + pad), boxSize + pad * 2, boxSize + pad * 2);
  eCtx.restore();

  cCtx.save();
  cCtx.translate(pos.x, pos.y);
  cCtx.rotate(rot);
  cCtx.fillStyle = 'rgba(201, 59, 43, 0.14)';
  cCtx.fillRect(-half, -half, boxSize, boxSize);
  cCtx.strokeStyle = PALETTE_SURFACE.cinnabar;
  cCtx.lineWidth = 1.6 * u;
  cCtx.strokeRect(-half, -half, boxSize, boxSize);
  if (charText) {
    cCtx.fillStyle = PALETTE_SURFACE.cinnabar;
    cCtx.font = `600 ${Math.round(boxSize * 0.66)}px ${FONTS.hanzi}`;
    cCtx.fillText(charText, 0, 0.6 * u);
  }
  cCtx.restore();

  bCtx.save();
  bCtx.translate(pos.x, pos.y);
  bCtx.rotate(rot);
  bCtx.strokeStyle = '#E0E0E0';
  bCtx.lineWidth = 1.6 * u;
  bCtx.strokeRect(-half, -half, boxSize, boxSize);
  bCtx.restore();

  if (emissiveDot) {
    eCtx.save();
    eCtx.translate(pos.x, pos.y);
    eCtx.rotate(rot);
    eCtx.strokeStyle = 'rgba(201, 59, 43, 0.55)';
    eCtx.lineWidth = 1.2 * u;
    eCtx.strokeRect(-half, -half, boxSize, boxSize);
    eCtx.restore();
  }
}

/**
 * 绘制精密星点（支持中心高光星核 + 细密外环，微发光仅赋能极小星核）
 */
function drawStarNode(ch, x, y, radius, fillColor, ringColor, emissiveColor = null) {
  const { cCtx, bCtx, eCtx, rCtx } = ch;
  if (rCtx) {
    rCtx.save();
    rCtx.beginPath();
    rCtx.arc(x, y, radius * 1.15, 0, Math.PI * 2);
    rCtx.fillStyle = '#282828';
    rCtx.fill();
    rCtx.restore();
  }

  cCtx.save();
  if (ringColor) {
    cCtx.beginPath();
    cCtx.arc(x, y, radius * 1.9, 0, Math.PI * 2);
    cCtx.strokeStyle = ringColor;
    cCtx.lineWidth = Math.max(0.8, radius * 0.32);
    cCtx.stroke();
  }
  cCtx.beginPath();
  cCtx.arc(x, y, radius, 0, Math.PI * 2);
  cCtx.fillStyle = fillColor;
  cCtx.fill();
  cCtx.restore();

  bCtx.save();
  bCtx.beginPath();
  bCtx.arc(x, y, radius * 1.05, 0, Math.PI * 2);
  bCtx.fillStyle = '#FFFFFF';
  bCtx.fill();
  bCtx.restore();

  if (emissiveColor) {
    eCtx.save();
    eCtx.beginPath();
    eCtx.arc(x, y, radius * 1.08, 0, Math.PI * 2);
    eCtx.fillStyle = emissiveColor;
    eCtx.fill();
    eCtx.restore();
  }
}

/**
 * 绘制硬朗实体矩形八卦爻线（严格由内环初爻 bits[0] 向外环上爻 bits[2] 绘制）
 */
function drawTrigramBars(ch, cx, cy, deg, innerYaoR, yaoStep, barLength, barThick, gapWidth, fillColor, bumpLevel = 250, bits = [1, 1, 1], accentCenterEmissive = null) {
  const { cCtx, bCtx, eCtx } = ch;
  const rot = (deg * Math.PI) / 180;

  const paintBars = (ctx, style) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = style;

    for (let i = 0; i < 3; i++) {
      // i = 0 初爻（最靠内），i = 1 中爻，i = 2 上爻（最靠外）
      // 坐标系已旋转使当前宫位指向正上方 (-Y)
      const r = innerYaoR + i * yaoStep;
      const yTop = -r - barThick / 2;
      const halfLen = barLength / 2;

      if (bits[i] === 1) {
        ctx.fillRect(-halfLen, yTop, barLength, barThick);
      } else {
        const segLen = (barLength - gapWidth) / 2;
        ctx.fillRect(-halfLen, yTop, segLen, barThick);
        ctx.fillRect(gapWidth / 2, yTop, segLen, barThick);
      }
    }
    ctx.restore();
  };

  paintBars(cCtx, fillColor);
  paintBars(bCtx, `rgb(${bumpLevel},${bumpLevel},${bumpLevel})`);

  // 中爻几何卦心极微准星点（克制微发光）
  if (accentCenterEmissive) {
    const midPos = polarToXY(cx, cy, innerYaoR + yaoStep, deg);
    eCtx.save();
    eCtx.fillStyle = accentCenterEmissive;
    eCtx.beginPath();
    eCtx.arc(midPos.x, midPos.y, barThick * 0.22, 0, Math.PI * 2);
    eCtx.fill();
    eCtx.restore();
  }
}

/**
 * 绘制里世界八卦宫位间的阴刻几何云雷纹分隔线
 */
function drawCloudThunderDivider(ch, cx, cy, deg, rStart, rEnd, u, colorStyle, bumpLevel = 180) {
  const { cCtx, bCtx } = ch;
  const rot = (deg * Math.PI) / 180;
  const len = rEnd - rStart;
  const segCount = 9;
  const step = len / segCount;
  const amp = 4.2 * u;

  const paint = (ctx, stroke, lw) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    // 主中脊细线
    ctx.beginPath();
    ctx.moveTo(0, -rStart);
    ctx.lineTo(0, -rEnd);
    ctx.stroke();

    // 两侧对称阴刻几何回纹齿
    for (let side of [-1, 1]) {
      ctx.beginPath();
      for (let i = 0; i < segCount; i++) {
        const y0 = -(rStart + i * step);
        const y1 = -(rStart + (i + 0.35) * step);
        const y2 = -(rStart + (i + 0.72) * step);
        const y3 = -(rStart + (i + 1.0) * step);
        const xBase = side * (3.2 * u);
        const xOut = side * (3.2 * u + amp);

        if (i === 0) ctx.moveTo(xBase, y0);
        ctx.lineTo(xOut, y0);
        ctx.lineTo(xOut, y2);
        ctx.lineTo(xBase + side * 1.4 * u, y2);
        ctx.lineTo(xBase + side * 1.4 * u, y1);
        ctx.moveTo(xBase, y3);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  paint(cCtx, colorStyle, 1.15 * u);
  paint(bCtx, `rgb(${bumpLevel},${bumpLevel},${bumpLevel})`, 1.15 * u);
}

/**
 * 绘制里世界核心中央「九叠篆几何回纹方阵框」（为裏界黑曜棱镜投影预留清晰中心域）
 */
function drawJiudieMeanderFrame(ch, cx, cy, halfOuter, u, palette) {
  const { cCtx, bCtx, eCtx } = ch;
  const bandW = 24 * u;
  const halfInner = halfOuter - bandW;

  const paintFrame = (ctx, primaryStroke, secondaryStroke, lwMain, lwFine) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    // 外、中、内三道极硬朗方框
    ctx.strokeStyle = primaryStroke;
    ctx.lineWidth = lwMain;
    ctx.strokeRect(-halfOuter, -halfOuter, halfOuter * 2, halfOuter * 2);

    ctx.strokeStyle = secondaryStroke;
    ctx.lineWidth = lwFine;
    ctx.strokeRect(-(halfOuter - 5 * u), -(halfOuter - 5 * u), (halfOuter - 5 * u) * 2, (halfOuter - 5 * u) * 2);
    ctx.strokeRect(-halfInner, -halfInner, halfInner * 2, halfInner * 2);

    // 四边九叠篆回字纹单元
    const cellCount = 11;
    const span = (halfOuter - 6 * u) * 2;
    const cell = span / cellCount;
    const pad = 3.2 * u;

    ctx.strokeStyle = secondaryStroke;
    ctx.lineWidth = 1.35 * u;

    for (let side = 0; side < 4; side++) {
      ctx.save();
      ctx.rotate((side * Math.PI) / 2);
      const yTop = -halfOuter + 6 * u;
      const yBot = -halfInner - 2 * u;
      const h = yBot - yTop;

      for (let i = 0; i < cellCount; i++) {
        const x0 = -span / 2 + i * cell + pad * 0.5;
        const w = cell - pad;
        ctx.beginPath();
        ctx.moveTo(x0, yBot);
        ctx.lineTo(x0, yTop);
        ctx.lineTo(x0 + w, yTop);
        ctx.lineTo(x0 + w, yBot);
        ctx.lineTo(x0 + w * 0.28, yBot);
        ctx.lineTo(x0 + w * 0.28, yTop + h * 0.36);
        ctx.lineTo(x0 + w * 0.72, yTop + h * 0.36);
        ctx.lineTo(x0 + w * 0.72, yBot - h * 0.28);
        ctx.lineTo(x0 + w * 0.48, yBot - h * 0.28);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 内部四角 L 形黑曜晶核落座准星
    const sealR = halfInner * 0.72;
    const arm = 22 * u;
    ctx.strokeStyle = primaryStroke;
    ctx.lineWidth = 1.6 * u;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(sx * sealR, sy * (sealR - arm));
        ctx.lineTo(sx * sealR, sy * sealR);
        ctx.lineTo(sx * (sealR - arm), sy * sealR);
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  paintFrame(cCtx, palette.silver, palette.bronze, 2.2 * u, 1.3 * u);
  paintFrame(bCtx, '#FFFFFF', '#BEBEBE', 2.2 * u, 1.3 * u);

  // 仅在方框四个顶点落极细冷银微光定位点
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const px = cx + sx * halfOuter;
      const py = cy + sy * halfOuter;
      eCtx.save();
      eCtx.fillStyle = palette.emissiveRed;
      eCtx.beginPath();
      eCtx.arc(px, py, 2.6 * u, 0, Math.PI * 2);
      eCtx.fill();
      eCtx.restore();
    }
  }
}

// ============================================================================
// 四、六大表盘面生成器
// ============================================================================

/**
 * 1. core_surface（第 1 层表世界核心镜面，r ∈ [0.00*R, 0.98*R]）
 */
function buildCoreSurface(size) {
  const ch = createChannelSet(size);
  const { cCtx, bCtx, eCtx } = ch;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;
  const u = size / 2048;
  const P = PALETTE_SURFACE;

  // 1) 极淡冷雾底环（仅铺外刻度带，中心保持高透玻璃折射）
  fillAnnulus(cCtx, cx, cy, 0.62 * R, 0.975 * R, P.mistBand);
  fillAnnulus(cCtx, cx, cy, 0.36 * R, 0.62 * R, P.mistSubtle);

  // 2) 外缘双细线界环
  strokeRing(ch, cx, cy, 0.976 * R, 2.6 * u, P.ink, 240);
  strokeRing(ch, cx, cy, 0.962 * R, 1.2 * u, P.bronze, 185);
  strokeRing(ch, cx, cy, 0.875 * R, 1.1 * u, P.bronzeHair, 145);
  strokeRing(ch, cx, cy, 0.728 * R, 1.4 * u, P.darkBronze, 175);
  strokeRing(ch, cx, cy, 0.620 * R, 2.2 * u, P.ink, 230);
  strokeRing(ch, cx, cy, 0.606 * R, 1.0 * u, P.bronze, 155);

  // 3) 360° 瑞士游标精密分度（0.875R ~ 0.960R）
  for (let d = 0; d < 360; d++) {
    const is30 = d % 30 === 0;
    const is10 = d % 10 === 0;
    const is5 = d % 5 === 0;
    const rOuter = 0.958 * R;
    const rInner = is30
      ? 0.878 * R
      : is10
        ? 0.904 * R
        : is5
          ? 0.918 * R
          : 0.934 * R;
    const lw = is30 ? 2.4 * u : is10 ? 1.6 * u : is5 ? 1.25 * u : 0.85 * u;
    const col = is30 ? P.ink : is10 ? P.darkBronze : P.bronze;
    const bmp = is30 ? 235 : is10 ? 185 : 135;
    drawRadialTick(ch, cx, cy, d, rInner, rOuter, lw, col, bmp);
  }

  // 4) 十二时辰汉字（0.798R）与罗马精密刻度（0.674R）
  for (const item of TWELVE_BRANCHES_SURFACE) {
    const isCardinal = item.deg % 90 === 0;
    // 时辰汉字
    drawRadialText(
      ch,
      cx,
      cy,
      item.deg,
      0.802 * R,
      item.branch,
      `${isCardinal ? 600 : 500} ${Math.round((isCardinal ? 54 : 46) * u)}px ${FONTS.hanzi}`,
      P.ink,
      245
    );
    // 罗马数字刻度
    drawRadialText(
      ch,
      cx,
      cy,
      item.deg,
      0.674 * R,
      item.roman,
      `500 ${Math.round(28 * u)}px ${FONTS.latin}`,
      isCardinal ? P.ink : P.darkBronze,
      205
    );
    // 半时辰微棱菱标（15° 偏置）
    const midDeg = item.deg + 15;
    const pMid = polarToXY(cx, cy, 0.802 * R, midDeg);
    drawStarNode(ch, pMid.x, pMid.y, 2.4 * u, P.bronze, null, null);
    drawRadialTick(ch, cx, cy, midDeg, 0.630 * R, 0.715 * R, 0.9 * u, P.bronzeHair, 120);
  }

  // 5) 四隅极小朱砂校位十字（45°, 135°, 225°, 315°）与正南朱砂基准微印
  for (const cornerDeg of [45, 135, 225, 315]) {
    const p = polarToXY(cx, cy, 0.764 * R, cornerDeg);
    drawCalibrationCross(ch, p.x, p.y, 11 * u, 1.5 * u, P.cinnabar, P.emissiveRed);
  }
  drawMicroCinnabarSeal(ch, cx, cy, 0, 0.918 * R, 24 * u, '午', u, true);

  // 6) 中央几何线构「太极阴阳玄仪」（双细线同心弧 + 精密光学十字准星，严禁粗俗实心黑白鱼）
  const taijiR = 0.548 * R;
  strokeRing(ch, cx, cy, taijiR, 1.8 * u, P.ink, 215);
  strokeRing(ch, cx, cy, taijiR - 9 * u, 1.0 * u, P.bronze, 155);
  strokeRing(ch, cx, cy, 0.435 * R, 0.95 * u, P.bronzeHair, 125, [6 * u, 6 * u]);
  strokeRing(ch, cx, cy, 0.274 * R, 1.15 * u, P.bronze, 150);
  strokeRing(ch, cx, cy, 0.082 * R, 1.3 * u, P.ink, 180);

  // 双细线几何太极 S 曲线（上下双半圆切弧）
  const halfTaiji = taijiR / 2;
  const paintTaijiArcs = (ctx, strokeA, strokeB) => {
    ctx.save();
    for (const offset of [-3.2 * u, 3.2 * u]) {
      ctx.strokeStyle = offset < 0 ? strokeA : strokeB;
      ctx.lineWidth = offset < 0 ? 1.6 * u : 1.05 * u;
      ctx.beginPath();
      // 上半圆弧（圆心 cx, cy - halfTaiji，半径 halfTaiji + offset，右侧弧）
      ctx.arc(cx, cy - halfTaiji, halfTaiji + offset, -Math.PI / 2, Math.PI / 2, false);
      ctx.stroke();

      ctx.beginPath();
      // 下半圆弧（圆心 cx, cy + halfTaiji，半径 halfTaiji - offset，左侧弧）
      ctx.arc(cx, cy + halfTaiji, halfTaiji - offset, -Math.PI / 2, Math.PI / 2, true);
      ctx.stroke();
    }

    // 阴阳双鱼眼：精密光学靶环而非实心粗圆
    for (const sy of [-1, 1]) {
      const ey = cy + sy * halfTaiji;
      ctx.strokeStyle = strokeA;
      ctx.lineWidth = 1.4 * u;
      ctx.beginPath();
      ctx.arc(cx, ey, 28 * u, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = strokeB;
      ctx.lineWidth = 1.0 * u;
      ctx.beginPath();
      ctx.arc(cx, ey, 14 * u, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };
  paintTaijiArcs(cCtx, P.ink, P.bronze);
  paintTaijiArcs(bCtx, '#E5E5E5', '#A8A8A8');

  // 阴阳鱼眼极细光学准星 + 克制微光点
  drawCalibrationCross(ch, cx, cy - halfTaiji, 10 * u, 1.2 * u, P.cinnabar, P.emissiveRed);
  drawCalibrationCross(ch, cx, cy + halfTaiji, 10 * u, 1.2 * u, P.ink, P.emissiveStar);

  // 精密光学十字准星（贯穿中央，留出中心微小圆心孔）
  const drawOpticCross = (ctx, stroke, lw) => {
    ctx.save();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(cx - 0.59 * R, cy);
    ctx.lineTo(cx - 0.095 * R, cy);
    ctx.moveTo(cx + 0.095 * R, cy);
    ctx.lineTo(cx + 0.59 * R, cy);
    ctx.moveTo(cx, cy - 0.59 * R);
    ctx.lineTo(cx, cy - 0.095 * R);
    ctx.moveTo(cx, cy + 0.095 * R);
    ctx.lineTo(cx, cy + 0.59 * R);
    ctx.stroke();

    // 十字游标微齿
    for (let k = 1; k <= 8; k++) {
      const dist = (0.14 + k * 0.05) * R;
      const tick = k % 2 === 0 ? 7 * u : 4 * u;
      ctx.beginPath();
      ctx.moveTo(cx - dist, cy - tick); ctx.lineTo(cx - dist, cy + tick);
      ctx.moveTo(cx + dist, cy - tick); ctx.lineTo(cx + dist, cy + tick);
      ctx.moveTo(cx - tick, cy - dist); ctx.lineTo(cx + tick, cy - dist);
      ctx.moveTo(cx - tick, cy + dist); ctx.lineTo(cx + tick, cy + dist);
      ctx.stroke();
    }
    ctx.restore();
  };
  drawOpticCross(cCtx, P.inkHair, 1.05 * u);
  drawOpticCross(bCtx, '#9A9A9A', 1.05 * u);

  // 7) 中央预留 r <= 0.56*R 的微淡方印定位框（供表界阶梯紫萤投影落座，对角半径 0.37*sqrt(2) = 0.523R <= 0.56R）
  const sealHalf = 0.365 * R;
  const cornerArm = 34 * u;
  const paintSealBox = (ctx, boxStroke, cornerStroke) => {
    ctx.save();
    ctx.strokeStyle = boxStroke;
    ctx.lineWidth = 1.0 * u;
    ctx.setLineDash([8 * u, 6 * u]);
    ctx.strokeRect(cx - sealHalf, cy - sealHalf, sealHalf * 2, sealHalf * 2);
    ctx.setLineDash([]);

    ctx.strokeStyle = cornerStroke;
    ctx.lineWidth = 2.0 * u;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = cx + sx * sealHalf;
        const y = cy + sy * sealHalf;
        ctx.beginPath();
        ctx.moveTo(x, y - sy * cornerArm);
        ctx.lineTo(x, y);
        ctx.lineTo(x - sx * cornerArm, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  };
  paintSealBox(cCtx, 'rgba(140, 111, 56, 0.36)', P.darkBronze);
  paintSealBox(bCtx, '#707070', '#DCDCDC');

  // P6 增设：表盘中心微细八方位子午经纬网 + 极淡洛书九宫虚线（透过晶体折射显露测绘底纹）
  cCtx.save();
  cCtx.strokeStyle = 'rgba(140, 111, 56, 0.22)';
  cCtx.lineWidth = 0.85 * u;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (i % 2 === 1) {
      cCtx.setLineDash([4 * u, 6 * u]);
      cCtx.beginPath();
      cCtx.moveTo(cx + Math.cos(a) * 0.11 * R, cy + Math.sin(a) * 0.11 * R);
      cCtx.lineTo(cx + Math.cos(a) * 0.54 * R, cy + Math.sin(a) * 0.54 * R);
      cCtx.stroke();
    }
  }
  const luoHalf = 0.275 * R;
  const luoStep = (luoHalf * 2) / 3;
  cCtx.setLineDash([3 * u, 5 * u]);
  cCtx.strokeStyle = 'rgba(22, 26, 34, 0.16)';
  for (let k = -1; k <= 1; k += 2) {
    const off = k * (luoStep * 0.5);
    cCtx.beginPath();
    cCtx.moveTo(cx - luoHalf, cy + off); cCtx.lineTo(cx + luoHalf, cy + off);
    cCtx.moveTo(cx + off, cy - luoHalf); cCtx.lineTo(cx + off, cy + luoHalf);
    cCtx.stroke();
  }
  cCtx.restore();

  // 中心圆心准星（极克制微光）
  drawStarNode(ch, cx, cy, 4.2 * u, P.ink, P.bronze, P.emissiveReticle);

  return { color: ch.color, bump: ch.bump, emissive: ch.emissive, roughness: ch.roughness };
}

/**
 * 2. core_inner（第 1 层里世界核心镜面，r ∈ [0.00*R, 0.98*R]）
 */
function buildCoreInner(size) {
  const ch = createChannelSet(size);
  const { cCtx, bCtx, eCtx } = ch;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;
  const u = size / 2048;
  const P = PALETTE_INNER;

  // 1) 极淡石墨暗底（保留黑曜石厚玻璃透视）
  fillAnnulus(cCtx, cx, cy, 0.62 * R, 0.976 * R, P.graphiteBand);
  fillAnnulus(cCtx, cx, cy, 0.0, 0.62 * R, P.graphiteSubtle);

  // 2) 外圈结构界线
  strokeRing(ch, cx, cy, 0.976 * R, 2.6 * u, P.silver, 245);
  strokeRing(ch, cx, cy, 0.962 * R, 1.15 * u, P.bronze, 180);
  strokeRing(ch, cx, cy, 0.855 * R, 1.0 * u, P.frostHair, 130);
  strokeRing(ch, cx, cy, 0.720 * R, 1.25 * u, P.bronze, 175);
  strokeRing(ch, cx, cy, 0.620 * R, 2.2 * u, P.silver, 235);
  strokeRing(ch, cx, cy, 0.604 * R, 1.0 * u, P.bronzeHair, 145);

  // 3) 阴遁漏刻分度（100 刻微尺，每刻 3.6°，每刻再细分 5 小格 = 500 细齿）
  const totalSubTicks = 500;
  for (let i = 0; i < totalSubTicks; i++) {
    const deg = (i * 360) / totalSubTicks;
    const isTenKe = i % 50 === 0; // 每 10 刻（36°）
    const isFiveKe = i % 25 === 0; // 每 5 刻（18°）
    const isOneKe = i % 5 === 0;   // 每 1 刻（3.6°）

    const rOut = 0.958 * R;
    const rIn = isTenKe
      ? 0.862 * R
      : isFiveKe
        ? 0.888 * R
        : isOneKe
          ? 0.910 * R
          : 0.934 * R;
    const lw = isTenKe ? 2.2 * u : isFiveKe ? 1.5 * u : isOneKe ? 1.1 * u : 0.75 * u;
    const col = isTenKe ? P.silver : isFiveKe ? P.bronze : isOneKe ? P.frost : P.frostHair;
    const bmp = isTenKe ? 235 : isFiveKe ? 185 : isOneKe ? 145 : 95;
    drawRadialTick(ch, cx, cy, deg, rIn, rOut, lw, col, bmp);
  }

  // 百刻文字铭标（每 10 刻：百/拾/贰拾...玖拾）
  const keLabels = ['百刻', '拾刻', '贰拾', '叁拾', '肆拾', '伍拾', '陆拾', '柒拾', '捌拾', '玖拾'];
  for (let k = 0; k < 10; k++) {
    const deg = k * 36;
    drawRadialText(
      ch,
      cx,
      cy,
      deg,
      0.808 * R,
      keLabels[k],
      `500 ${Math.round(28 * u)}px ${FONTS.hanzi}`,
      k === 0 ? P.silver : P.frost,
      205
    );
    drawRadialText(
      ch,
      cx,
      cy,
      deg,
      0.756 * R,
      String(k === 0 ? 100 : k * 10).padStart(2, '0'),
      `500 ${Math.round(20 * u)}px ${FONTS.latin}`,
      P.bronze,
      165
    );
  }

  // 4) 暗朱砂八角封印坐标点（8 方位，位于 0.672R 环道）
  strokeRing(ch, cx, cy, 0.672 * R, 0.95 * u, P.frostHair, 115, [4 * u, 6 * u]);
  for (let i = 0; i < 8; i++) {
    const deg = i * 45;
    const pos = polarToXY(cx, cy, 0.672 * R, deg);
    // 八角几何外菱框
    cCtx.save();
    cCtx.translate(pos.x, pos.y);
    cCtx.rotate((deg * Math.PI) / 180);
    cCtx.strokeStyle = P.cinnabar;
    cCtx.lineWidth = 1.5 * u;
    cCtx.beginPath();
    for (let s = 0; s < 8; s++) {
      const a = (s * Math.PI) / 4 + Math.PI / 8;
      const rx = Math.cos(a) * 11 * u;
      const ry = Math.sin(a) * 11 * u;
      if (s === 0) cCtx.moveTo(rx, ry);
      else cCtx.lineTo(rx, ry);
    }
    cCtx.closePath();
    cCtx.stroke();
    cCtx.restore();

    bCtx.save();
    bCtx.translate(pos.x, pos.y);
    bCtx.rotate((deg * Math.PI) / 180);
    bCtx.strokeStyle = '#DFDFDF';
    bCtx.lineWidth = 1.5 * u;
    bCtx.beginPath();
    for (let s = 0; s < 8; s++) {
      const a = (s * Math.PI) / 4 + Math.PI / 8;
      const rx = Math.cos(a) * 11 * u;
      const ry = Math.sin(a) * 11 * u;
      if (s === 0) bCtx.moveTo(rx, ry);
      else bCtx.lineTo(rx, ry);
    }
    bCtx.closePath();
    bCtx.stroke();
    bCtx.restore();

    // 中心暗朱砂微发光核心点
    drawStarNode(ch, pos.x, pos.y, 3.2 * u, P.cinnabar, null, P.emissiveRed);
  }

  // 5) 逆旋北斗七星阵轨（先绘底轨星环，再绘七星精确连线与冷银星点）
  strokeRing(ch, cx, cy, 0.515 * R, 1.0 * u, P.bronzeHair, 130, [10 * u, 6 * u]);
  strokeRing(ch, cx, cy, 0.455 * R, 0.85 * u, P.frostHair, 105);

  const dipperPts = BIG_DIPPER_INNER.map((s) => ({
    ...s,
    ...polarToXY(cx, cy, s.rRatio * R, s.deg),
  }));

  // 斗柄与斗魁星官连线（天枢-天璇-天玑-天权-玉衡-开阳-摇光 + 斗魁闭合辅助细线 天权-天枢）
  const paintDipperLines = (ctx, strokeMain, strokeSub) => {
    ctx.save();
    ctx.strokeStyle = strokeMain;
    ctx.lineWidth = 2.0 * u;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    dipperPts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    // 斗魁弱闭合线（天权 -> 天枢）
    ctx.strokeStyle = strokeSub;
    ctx.lineWidth = 1.15 * u;
    ctx.setLineDash([5 * u, 5 * u]);
    ctx.beginPath();
    ctx.moveTo(dipperPts[3].x, dipperPts[3].y);
    ctx.lineTo(dipperPts[0].x, dipperPts[0].y);
    ctx.stroke();
    ctx.restore();
  };
  paintDipperLines(cCtx, P.bronze, P.frostHair);
  paintDipperLines(bCtx, '#DCDCDC', '#8A8A8A');

  // 绘制北斗七星冷银星点、微发光星核与星名铭文
  for (const star of dipperPts) {
    const starR = (5.0 + star.mag * 2.2) * u;
    drawStarNode(ch, star.x, star.y, starR, P.silver, P.bronze, P.emissiveStar);

    // 开阳伴星（辅星）
    if (star.companion) {
      const cp = polarToXY(cx, cy, star.companion.rRatio * R, star.companion.deg);
      drawStarNode(ch, cp.x, cp.y, 2.3 * u, P.frost, null, P.emissiveStar);
    }

    // 沿外侧微距排布星名
    const labelR = (star.rRatio + 0.048) * R;
    drawRadialText(
      ch,
      cx,
      cy,
      star.deg,
      labelR,
      star.name,
      `500 ${Math.round(23 * u)}px ${FONTS.hanzi}`,
      P.frost,
      190
    );
  }

  // 6) 中央「九叠篆几何回纹方阵框」（为裏界黑曜棱镜投影预留中心域，halfOuter = 0.278R，对角 0.393R 不遮挡北斗阵轨）
  drawJiudieMeanderFrame(ch, cx, cy, 0.278 * R, u, P);

  // P6 增设：裏界中心八方位子午星轨虚线
  cCtx.save();
  cCtx.strokeStyle = 'rgba(197, 160, 89, 0.24)';
  cCtx.lineWidth = 0.85 * u;
  cCtx.setLineDash([4 * u, 6 * u]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    cCtx.beginPath();
    cCtx.moveTo(cx + Math.cos(a) * 0.08 * R, cy + Math.sin(a) * 0.08 * R);
    cCtx.lineTo(cx + Math.cos(a) * 0.58 * R, cy + Math.sin(a) * 0.58 * R);
    cCtx.stroke();
  }
  cCtx.restore();

  // 中心微细十字准星
  drawCalibrationCross(ch, cx, cy, 14 * u, 1.3 * u, P.frost, P.emissiveStar);

  return { color: ch.color, bump: ch.bump, emissive: ch.emissive, roughness: ch.roughness };
}

/**
 * 3. bagua_surface（P0 零遮挡校准：r ∈ [0.682*R, 0.992*R]，内圈 < 0.677*R 完全透明）
 *    对应物理半径 2.48 ~ 3.66，八卦三爻/卦名/八门/六十四卦 100% 无遮挡裸露
 */
function buildBaguaSurface(size) {
  const ch = createChannelSet(size);
  const { cCtx } = ch;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;
  const u = size / 2048;
  const P = PALETTE_SURFACE;

  // 1) 环形安全带冷雾底
  fillAnnulus(cCtx, cx, cy, 0.682 * R, 0.992 * R, P.mistBand);

  // 2) 由内向外分层双界线（严格落于 [0.684R, 0.990R]）
  strokeRing(ch, cx, cy, 0.685 * R, 2.5 * u, P.ink, 240);
  strokeRing(ch, cx, cy, 0.693 * R, 1.15 * u, P.bronze, 175);
  strokeRing(ch, cx, cy, 0.785 * R, 1.35 * u, P.darkBronze, 185);
  strokeRing(ch, cx, cy, 0.858 * R, 1.15 * u, P.bronzeHair, 155);
  strokeRing(ch, cx, cy, 0.933 * R, 1.65 * u, P.ink, 215);
  strokeRing(ch, cx, cy, 0.980 * R, 1.1 * u, P.bronze, 165);
  strokeRing(ch, cx, cy, 0.990 * R, 2.5 * u, P.ink, 240);

  // 3) 8 宫径向分界双线（偏置 22.5°）
  for (let i = 0; i < 8; i++) {
    const borderDeg = i * 45 + 22.5;
    drawRadialTick(ch, cx, cy, borderDeg, 0.685 * R, 0.990 * R, 2.0 * u, P.ink, 225);
    drawRadialTick(ch, cx, cy, borderDeg - 0.50, 0.693 * R, 0.933 * R, 0.85 * u, P.bronze, 140);
    drawRadialTick(ch, cx, cy, borderDeg + 0.50, 0.693 * R, 0.933 * R, 0.85 * u, P.bronze, 140);
  }

  // 4) 文王后天八卦 + 朱砂微印 + 奇门八门
  for (const gua of LATER_HEAVEN_BAGUA) {
    // 4a. 三道实体矩形阳爻/断阴爻（初爻 0.716R -> 中爻 0.739R -> 上爻 0.762R，100% 露出！）
    drawTrigramBars(
      ch, cx, cy, gua.deg,
      0.716 * R, 0.023 * R,
      138 * u, 12.2 * u, 24 * u,
      P.ink, 250, gua.bits, P.emissiveStar
    );

    // 4b. 卦名（0.822R）+ 朱砂微印 + 方位微字
    drawRadialText(
      ch, cx, cy, gua.deg, 0.822 * R,
      gua.name, `600 ${Math.round(50 * u)}px ${FONTS.hanzi}`, P.ink, 245
    );
    drawMicroCinnabarSeal(ch, cx, cy, gua.deg + 8.2, 0.822 * R, 23 * u, gua.element, u, gua.deg % 90 === 0);
    drawRadialText(
      ch, cx, cy, gua.deg - 8.6, 0.822 * R,
      gua.dir, `400 ${Math.round(20 * u)}px ${FONTS.hanzi}`, P.darkBronze, 165
    );

    // 4c. 奇门八门名（0.896R）
    drawRadialText(
      ch, cx, cy, gua.deg, 0.896 * R,
      gua.gate, `600 ${Math.round(46 * u)}px ${FONTS.hanzi}`, P.ink, 240
    );
    drawRadialTick(ch, cx, cy, gua.deg - 11.2, 0.888 * R, 0.904 * R, 1.3 * u, P.bronze, 145);
    drawRadialTick(ch, cx, cy, gua.deg + 11.2, 0.888 * R, 0.904 * R, 1.3 * u, P.bronze, 145);
  }

  // 5) 64 卦微细外缘分度刻度（0.933R ~ 0.990R，每卦 5.625°）
  for (let i = 0; i < 64; i++) {
    const boundaryDeg = -22.5 + i * 5.625;
    const centerDeg = boundaryDeg + 2.8125;
    const isPalace = i % 8 === 0;
    drawRadialTick(
      ch, cx, cy, boundaryDeg, 0.934 * R, 0.980 * R,
      isPalace ? 1.8 * u : 1.05 * u,
      isPalace ? P.ink : P.darkBronze,
      isPalace ? 215 : 155
    );
    for (let s = 1; s <= 3; s++) {
      const subDeg = boundaryDeg + (s * 5.625) / 4;
      drawRadialTick(ch, cx, cy, subDeg, 0.968 * R, 0.980 * R, 0.75 * u, P.bronze, 115);
    }
    drawRadialText(
      ch, cx, cy, centerDeg, 0.954 * R,
      SIXTY_FOUR_HEXAGRAMS_LATER[i],
      `500 ${Math.round(19 * u)}px ${FONTS.hanzi}`, P.inkMuted, 180
    );
  }

  clearInnerHole(ch, cx, cy, 0.677 * R);
  return { color: ch.color, bump: ch.bump, emissive: ch.emissive, roughness: ch.roughness };
}

/**
 * 4. bagua_inner（P0 零遮挡校准：r ∈ [0.682*R, 0.992*R]，内圈 < 0.677*R 完全透明）
 */
function buildBaguaInner(size) {
  const ch = createChannelSet(size);
  const { cCtx } = ch;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;
  const u = size / 2048;
  const P = PALETTE_INNER;

  fillAnnulus(cCtx, cx, cy, 0.682 * R, 0.992 * R, P.graphiteBand);

  strokeRing(ch, cx, cy, 0.685 * R, 2.5 * u, P.silver, 245);
  strokeRing(ch, cx, cy, 0.693 * R, 1.15 * u, P.bronze, 180);
  strokeRing(ch, cx, cy, 0.785 * R, 1.30 * u, P.bronze, 180);
  strokeRing(ch, cx, cy, 0.858 * R, 1.10 * u, P.frostHair, 145);
  strokeRing(ch, cx, cy, 0.933 * R, 1.65 * u, P.silver, 215);
  strokeRing(ch, cx, cy, 0.980 * R, 1.05 * u, P.bronze, 165);
  strokeRing(ch, cx, cy, 0.990 * R, 2.5 * u, P.silver, 245);

  for (let i = 0; i < 8; i++) {
    const borderDeg = i * 45 + 22.5;
    drawCloudThunderDivider(ch, cx, cy, borderDeg, 0.697 * R, 0.929 * R, u, P.bronze, 185);
    drawRadialTick(ch, cx, cy, borderDeg, 0.933 * R, 0.990 * R, 1.8 * u, P.silver, 220);

    const pInner = polarToXY(cx, cy, 0.693 * R, borderDeg);
    const pOuter = polarToXY(cx, cy, 0.933 * R, borderDeg);
    drawStarNode(ch, pInner.x, pInner.y, 2.8 * u, P.silver, null, P.emissiveStar);
    drawStarNode(ch, pOuter.x, pOuter.y, 2.8 * u, P.silver, null, P.emissiveStar);
  }

  for (const gua of EARLIER_HEAVEN_BAGUA) {
    drawTrigramBars(
      ch, cx, cy, gua.deg,
      0.716 * R, 0.023 * R,
      138 * u, 12.2 * u, 24 * u,
      P.silver, 250, gua.bits, P.emissiveStar
    );

    drawRadialText(
      ch, cx, cy, gua.deg, 0.822 * R,
      gua.name, `600 ${Math.round(50 * u)}px ${FONTS.hanzi}`, P.silver, 245
    );
    const pLeft = polarToXY(cx, cy, 0.822 * R, gua.deg - 7.8);
    const pRight = polarToXY(cx, cy, 0.822 * R, gua.deg + 7.8);
    drawStarNode(ch, pLeft.x, pLeft.y, 2.8 * u, P.silver, P.bronze, P.emissiveStar);
    drawStarNode(ch, pRight.x, pRight.y, 2.8 * u, P.silver, P.bronze, P.emissiveStar);

    drawRadialText(
      ch, cx, cy, gua.deg, 0.896 * R,
      gua.deity, `600 ${Math.round(46 * u)}px ${FONTS.hanzi}`, P.silver, 240
    );

    if (gua.deg % 90 === 0) {
      const pSeal = polarToXY(cx, cy, 0.858 * R, gua.deg);
      drawStarNode(ch, pSeal.x, pSeal.y, 3.4 * u, P.cinnabar, P.bronze, P.emissiveRed);
    }
  }

  for (let i = 0; i < 64; i++) {
    const boundaryDeg = -22.5 + i * 5.625;
    const centerDeg = boundaryDeg + 2.8125;
    const isPalace = i % 8 === 0;
    drawRadialTick(
      ch, cx, cy, boundaryDeg, 0.934 * R, 0.980 * R,
      isPalace ? 1.8 * u : 1.0 * u,
      isPalace ? P.silver : P.bronze,
      isPalace ? 215 : 150
    );
    for (let s = 1; s <= 3; s++) {
      const subDeg = boundaryDeg + (s * 5.625) / 4;
      drawRadialTick(ch, cx, cy, subDeg, 0.968 * R, 0.980 * R, 0.75 * u, P.frostHair, 110);
    }
    drawRadialText(
      ch, cx, cy, centerDeg, 0.954 * R,
      SIXTY_FOUR_HEXAGRAMS_EARLIER[i],
      `500 ${Math.round(19 * u)}px ${FONTS.hanzi}`, P.frost, 180
    );
  }

  clearInnerHole(ch, cx, cy, 0.677 * R);
  return { color: ch.color, bump: ch.bump, emissive: ch.emissive, roughness: ch.roughness };
}

/**
 * 5. xingguan_surface（P0 零遮挡校准：r ∈ [0.775*R, 0.992*R]，内圈 < 0.771*R 完全透明）
 *    对应物理半径 3.84 ~ 4.98，十二地支/十二星次/二十八宿/星座图/365.25° 全部 100% 裸露！
 */
function buildXingguanSurface(size) {
  const ch = createChannelSet(size);
  const { cCtx, bCtx } = ch;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;
  const u = size / 2048;
  const P = PALETTE_SURFACE;

  fillAnnulus(cCtx, cx, cy, 0.775 * R, 0.992 * R, P.mistBand);

  strokeRing(ch, cx, cy, 0.777 * R, 2.5 * u, P.ink, 240);
  strokeRing(ch, cx, cy, 0.783 * R, 1.0 * u, P.bronze, 165);
  strokeRing(ch, cx, cy, 0.831 * R, 0.95 * u, P.bronzeHair, 140);
  strokeRing(ch, cx, cy, 0.845 * R, 2.0 * u, P.ink, 225);
  strokeRing(ch, cx, cy, 0.851 * R, 1.15 * u, P.bronze, 175);
  strokeRing(ch, cx, cy, 0.898 * R, 0.95 * u, P.bronzeHair, 130);
  strokeRing(ch, cx, cy, 0.960 * R, 1.45 * u, P.darkBronze, 195);
  strokeRing(ch, cx, cy, 0.990 * R, 2.5 * u, P.ink, 240);

  // 内子环（0.778R ~ 0.844R）：十二地支 + 十二星次 + 1°/5° 游标细齿
  for (let d = 0; d < 360; d++) {
    const is30 = (d + 15) % 30 === 0;
    const is5 = d % 5 === 0;
    const rOut = 0.844 * R;
    const rIn = is30 ? 0.778 * R : is5 ? 0.831 * R : 0.837 * R;
    const lw = is30 ? 1.8 * u : is5 ? 1.15 * u : 0.75 * u;
    const col = is30 ? P.ink : is5 ? P.darkBronze : P.bronze;
    const bmp = is30 ? 220 : is5 ? 160 : 115;
    drawRadialTick(ch, cx, cy, d, rIn, rOut, lw, col, bmp);
  }

  for (const item of TWELVE_BRANCHES_SURFACE) {
    const isCardinal = item.deg % 90 === 0;
    drawRadialText(
      ch, cx, cy, item.deg - 4.8, 0.808 * R,
      item.branch, `600 ${Math.round(33 * u)}px ${FONTS.hanzi}`, P.ink, 235
    );
    drawRadialText(
      ch, cx, cy, item.deg + 4.8, 0.808 * R,
      item.xingci, `500 ${Math.round(24 * u)}px ${FONTS.hanzi}`,
      isCardinal ? P.ink : P.darkBronze, 200
    );
    if (isCardinal) {
      const pMark = polarToXY(cx, cy, 0.808 * R, item.deg - 10.6);
      drawStarNode(ch, pMark.x, pMark.y, 2.7 * u, P.cinnabar, null, P.emissiveRed);
    }
  }

  // 外子环（0.851R ~ 0.960R）：二十八星宿 + 真实几何星座连线
  const stepDeg = 90 / 7;
  for (const seamDeg of [45, 135, 225, 315]) {
    drawRadialTick(ch, cx, cy, seamDeg, 0.851 * R, 0.990 * R, 2.2 * u, P.ink, 235);
    drawRadialTick(ch, cx, cy, seamDeg - 0.35, 0.851 * R, 0.960 * R, 0.8 * u, P.cinnabar, 165);
    drawRadialTick(ch, cx, cy, seamDeg + 0.35, 0.851 * R, 0.960 * R, 0.8 * u, P.cinnabar, 165);
  }

  for (const quad of MANSION_QUADRANTS) {
    quad.mansions.forEach((mansion, idx) => {
      const centerDeg = quad.centerDeg + (3 - idx) * stepDeg;
      const rightEdgeDeg = centerDeg + stepDeg / 2;
      if (idx > 0) {
        drawRadialTick(ch, cx, cy, rightEdgeDeg, 0.851 * R, 0.960 * R, 1.15 * u, P.darkBronze, 170);
      }

      const isCenterMansion = idx === 3;
      drawRadialText(
        ch, cx, cy, centerDeg, 0.875 * R,
        mansion.name, `600 ${Math.round((isCenterMansion ? 35 : 31) * u)}px ${FONTS.hanzi}`, P.ink, 240
      );
      if (isCenterMansion) {
        const pPin = polarToXY(cx, cy, 0.875 * R, centerDeg + 4.1);
        drawStarNode(ch, pPin.x, pPin.y, 2.5 * u, P.cinnabar, null, P.emissiveRed);
      }

      const mapCenter = polarToXY(cx, cy, 0.929 * R, centerDeg);
      const rot = (centerDeg * Math.PI) / 180;
      const boxHalfW = 42 * u;
      const boxHalfH = 22 * u;

      const worldStars = mansion.stars.map(([sx, sy]) => {
        const lx = sx * boxHalfW;
        const ly = sy * boxHalfH;
        const cos = Math.cos(rot);
        const sin = Math.sin(rot);
        return {
          x: mapCenter.x + lx * cos - ly * sin,
          y: mapCenter.y + lx * sin + ly * cos,
        };
      });

      const paintEdges = (ctx, stroke, lw) => {
        ctx.save();
        ctx.strokeStyle = stroke;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (const [a, b] of mansion.edges) {
          ctx.moveTo(worldStars[a].x, worldStars[a].y);
          ctx.lineTo(worldStars[b].x, worldStars[b].y);
        }
        ctx.stroke();
        ctx.restore();
      };
      paintEdges(cCtx, P.darkBronze, 1.3 * u);
      paintEdges(bCtx, '#C8C8C8', 1.3 * u);

      worldStars.forEach((pt, sIdx) => {
        const isMain = sIdx === 0;
        drawStarNode(
          ch, pt.x, pt.y, (isMain ? 3.1 : 2.2) * u,
          P.ink, isMain ? P.bronze : null,
          isCenterMansion && isMain ? P.emissiveStar : null
        );
      });
    });
  }

  // 古天球 365.25° 周天刻度（0.960R ~ 0.989R）
  const ancientDays = 365.25;
  for (let i = 0; i < 365; i++) {
    const deg = (i * 360) / ancientDays;
    const isTen = i % 10 === 0;
    const isFive = i % 5 === 0;
    const rOut = 0.988 * R;
    const rIn = isTen ? 0.961 * R : isFive ? 0.968 * R : 0.974 * R;
    const lw = isTen ? 1.55 * u : isFive ? 1.1 * u : 0.75 * u;
    const col = isTen ? P.ink : isFive ? P.darkBronze : P.bronze;
    drawRadialTick(ch, cx, cy, deg, rIn, rOut, lw, col, isTen ? 210 : 135);
  }
  drawRadialTick(ch, cx, cy, (365 * 360) / ancientDays, 0.961 * R, 0.988 * R, 1.6 * u, P.cinnabar, 215);

  clearInnerHole(ch, cx, cy, 0.771 * R);
  return { color: ch.color, bump: ch.bump, emissive: ch.emissive, roughness: ch.roughness };
}

/**
 * 6. xingguan_inner（P0 零遮挡校准：r ∈ [0.775*R, 0.992*R]，内圈 < 0.771*R 完全透明）
 *    十二逆行地支 + 六十甲子 + 紫微垣深空星官轨道 + 360° 游标全部 100% 裸露！
 */
function buildXingguanInner(size) {
  const ch = createChannelSet(size);
  const { cCtx, bCtx } = ch;
  const cx = size / 2;
  const cy = size / 2;
  const R = size / 2;
  const u = size / 2048;
  const P = PALETTE_INNER;

  fillAnnulus(cCtx, cx, cy, 0.775 * R, 0.992 * R, P.graphiteBand);

  strokeRing(ch, cx, cy, 0.777 * R, 2.5 * u, P.silver, 245);
  strokeRing(ch, cx, cy, 0.783 * R, 1.0 * u, P.bronze, 165);
  strokeRing(ch, cx, cy, 0.815 * R, 0.95 * u, P.frostHair, 130);
  strokeRing(ch, cx, cy, 0.845 * R, 2.0 * u, P.silver, 225);
  strokeRing(ch, cx, cy, 0.851 * R, 1.15 * u, P.bronze, 175);
  strokeRing(ch, cx, cy, 0.916 * R, 0.85 * u, P.frostHair, 105, [7 * u, 7 * u]);
  strokeRing(ch, cx, cy, 0.960 * R, 1.45 * u, P.bronze, 195);
  strokeRing(ch, cx, cy, 0.990 * R, 2.5 * u, P.silver, 245);

  // 内子环：十二逆行地支（0.778R ~ 0.815R）+ 六十甲子（0.815R ~ 0.844R）
  for (const item of TWELVE_BRANCHES_INNER) {
    const borderDeg = item.deg - 15;
    drawRadialTick(ch, cx, cy, borderDeg, 0.778 * R, 0.815 * R, 1.6 * u, P.silver, 210);
    drawRadialText(
      ch, cx, cy, item.deg, 0.799 * R,
      item.branch, `600 ${Math.round(27 * u)}px ${FONTS.hanzi}`,
      item.deg % 90 === 0 ? P.silver : P.frost, 225
    );
  }

  for (let i = 0; i < 60; i++) {
    const centerDeg = ((180 - i * 6) % 360 + 360) % 360;
    const edgeDeg = (centerDeg + 3) % 360;
    const isTen = i % 10 === 0;
    drawRadialTick(
      ch, cx, cy, edgeDeg, 0.815 * R, 0.844 * R,
      isTen ? 1.45 * u : 0.85 * u,
      isTen ? P.bronze : P.frostHair,
      isTen ? 185 : 120
    );
    drawRadialText(
      ch, cx, cy, centerDeg, 0.830 * R,
      SIXTY_JIAZI[i], `500 ${Math.round(16.5 * u)}px ${FONTS.hanzi}`,
      isTen ? P.silver : P.frost, isTen ? 205 : 160
    );
  }

  // 外子环（0.851R ~ 0.960R）：紫微垣/三台/天罡/勾陈/文昌深空星官连线轨道
  for (let s = 0; s < 6; s++) {
    const sepDeg = s * 60 + 30;
    drawRadialTick(ch, cx, cy, sepDeg, 0.851 * R, 0.960 * R, 1.2 * u, P.frostHair, 145);
    const pPin = polarToXY(cx, cy, 0.905 * R, sepDeg);
    drawStarNode(ch, pPin.x, pPin.y, 2.7 * u, P.cinnabar, P.bronze, P.emissiveRed);
  }

  for (const group of ZIWEI_STAR_GROUPS) {
    const pts = group.stars.map((st) => ({
      ...st,
      ...polarToXY(cx, cy, st.r * R, st.deg),
    }));

    const paintLines = (ctx, stroke, lw) => {
      ctx.save();
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [a, b] of group.edges) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();
      ctx.restore();
    };
    paintLines(cCtx, P.bronze, 1.65 * u);
    paintLines(bCtx, '#D2D2D2', 1.65 * u);

    for (const pt of pts) {
      drawStarNode(
        ch, pt.x, pt.y, (pt.chief ? 4.2 : 2.8) * u,
        P.silver, pt.chief ? P.bronze : null,
        pt.chief ? P.emissiveStar : null
      );
    }

    drawRadialText(
      ch, cx, cy, group.labelDeg, 0.870 * R,
      group.name, `500 ${Math.round(23 * u)}px ${FONTS.hanzi}`, P.frost, 195
    );
  }

  // 360° 精密游标刻度与暗朱砂外缘星标（0.960R ~ 0.989R）
  for (let d = 0; d < 360; d++) {
    const is30 = d % 30 === 0;
    const is10 = d % 10 === 0;
    const is5 = d % 5 === 0;
    const rOut = 0.988 * R;
    const rIn = is30 ? 0.961 * R : is10 ? 0.966 * R : is5 ? 0.971 * R : 0.976 * R;
    const lw = is30 ? 1.8 * u : is10 ? 1.25 * u : is5 ? 0.95 * u : 0.7 * u;
    const col = is30 ? P.silver : is10 ? P.bronze : P.frostHair;
    drawRadialTick(ch, cx, cy, d, rIn, rOut, lw, col, is30 ? 225 : is10 ? 165 : 110);

    if (d % 45 === 0) {
      const pDot = polarToXY(cx, cy, 0.950 * R, d);
      drawStarNode(ch, pDot.x, pDot.y, 2.5 * u, P.cinnabar, null, P.emissiveRed);
    }
  }

  clearInnerHole(ch, cx, cy, 0.771 * R);
  return { color: ch.color, bump: ch.bump, emissive: ch.emissive, roughness: ch.roughness };
}

// ============================================================================
// 五、标准 ES Module 导出接口
// ============================================================================

/**
 * 生成全部 6 个表盘面 × 3 通道（color / bump / emissive）Canvas 对象
 * @param {{ size?: 1024 | 2048 | 4096 }} [options]
 */
function generateDialTextureCanvases(options = { size: 2048 }) {
  const size = Number(options?.size) || 2048;
  return {
    core_surface: buildCoreSurface(size),
    core_inner: buildCoreInner(size),
    bagua_surface: buildBaguaSurface(size),
    bagua_inner: buildBaguaInner(size),
    xingguan_surface: buildXingguanSurface(size),
    xingguan_inner: buildXingguanInner(size),
  };
}

/**
 * 直接封装为 Three.js CanvasTexture 集合（严格配置 flipY = false、sRGB 色彩空间、各向异性与 dispose()）
 * @param {object} THREE Three.js 命名空间对象
 * @param {{ size?: 1024 | 2048 | 4096, anisotropy?: number }} [options]
 */
function createThreeDialTextures(THREE, options = { size: 2048, anisotropy: 8 }) {
  if (!THREE || typeof THREE.CanvasTexture !== 'function') {
    throw new Error('createThreeDialTextures requires a valid THREE namespace with CanvasTexture.');
  }

  const size = Number(options?.size) || 2048;
  const anisotropy = Number(options?.anisotropy ?? 8);
  const canvases = generateDialTextureCanvases({ size });
  const createdTextures = [];

  const wrapTexture = (canvas, isSRGB) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = anisotropy;

    if (isSRGB) {
      if ('SRGBColorSpace' in THREE && 'colorSpace' in tex) {
        tex.colorSpace = THREE.SRGBColorSpace;
      } else if ('sRGBEncoding' in THREE) {
        tex.encoding = THREE.sRGBEncoding;
      }
    } else if ('NoColorSpace' in THREE && 'colorSpace' in tex) {
      tex.colorSpace = THREE.NoColorSpace;
    }

    tex.needsUpdate = true;
    createdTextures.push(tex);
    return tex;
  };

  const result = {
    uvBands: DIAL_UV_BANDS,
    canvases,
  };

  for (const key of Object.keys(canvases)) {
    const set = canvases[key];
    result[key] = {
      color: wrapTexture(set.color, true),
      bump: wrapTexture(set.bump, false),
      emissive: wrapTexture(set.emissive, true),
      roughness: wrapTexture(set.roughness, false),
    };
  }

  result.dispose = () => {
    for (const tex of createdTextures) {
      tex.dispose();
    }
    createdTextures.length = 0;
  };

  return result;
}
  return { DIAL_UV_BANDS, generateDialTextureCanvases, createThreeDialTextures };
})();
export const { DIAL_UV_BANDS, generateDialTextureCanvases, createThreeDialTextures } = __DIAL_MOD__;
export default __DIAL_MOD__;