import { findSpecByBranch, renderAstralCardToContext } from '../../shared/astral-card-renderer.js';

const __ORACLE_MOD__ = (() => {
/**
 * oracle_decks.js
 * 东方玄幻双面天文表盘 · 三套术数牌组（3×12 = 36 张）+ 激光内雕多通道贴图引擎 + 建筑/景观「化象入词」库
 * 视觉体系：路线 A（宋代石刻金石拓片 × 高透光学厚玻璃 3D 激光内雕 × 瑞士精密测绘仪器）
 * UV 契约：texture.flipY = false；严格对齐 deck_frames.glb (art_plane_tablet/vernier/mirror)
 */
const DECK_IDS = ['deck_bigua', 'deck_xingguan', 'deck_qimen'];

const DECK_DIMENSIONS = {
  deck_bigua: { width: 640, height: 1140 },
  deck_xingguan: { width: 720, height: 1120 },
  deck_qimen: { width: 800, height: 1104 },
};

const FONT_ZH = '"Zhuque Fangsong", "FangSong", "STFangsong", "Songti SC", serif';
const FONT_EN = '"Cinzel", "Cormorant SC", Georgia, serif';

// ============================================================================
// 一、3 套 × 12 张 = 36 张东方术数考据数据（bits[0]=初爻在最下，bits[5]=上爻在最上）
// ============================================================================

const BIGUA_CARDS = [
  {
    id: 'bigua_00_fu', index: 0, deckId: 'deck_bigua',
    title: '复', subtitle: '子月 · 一阳复始', latinTag: 'HEXAGRAM XXIV · FU · SOLSTICE',
    symbolCode: '䷗', element: '雷地 · 震下坤上', direction: '正北 · 子月',
    seasonOrTime: '冬至 · 十一月建子', omen: '一阳来复于九地之下，静待生机破晓。',
    poem: '冬至寒渊一阳生，素雪凝阶寂无声。莫道长夜深如铁，微光已动九重城。',
    promptZh: '冬至黎明前蓝调时刻的极简深灰玄武岩庭院建筑，低矮檐廊内透出一道克制的2700K暖金微光缝隙，冷峻积雪与湿润黑石地面形成微弱倒影，静谧而蕴含破晓生机的建筑摄影大片。',
    lightingTag: '破晓前冷蓝天光 · 单缝暖金微光', compositionTag: '低机位平视 · 沉稳水平留白',
    meta: { bits: [1, 0, 0, 0, 0, 0], roman: 'I', upperTrigram: '坤', lowerTrigram: '震', phaseLabel: '一阳初复', sealChar: '子', solarTerm: '冬至 · 子月', yangPercent: 16.7, yinPercent: 83.3 }
  },
  {
    id: 'bigua_01_lin', index: 1, deckId: 'deck_bigua',
    title: '临', subtitle: '丑月 · 二阳浸长', latinTag: 'HEXAGRAM XIX · LIN · APPROACH',
    symbolCode: '䷒', element: '地泽 · 兑下坤上', direction: '东北偏北 · 丑月',
    seasonOrTime: '大寒 · 十二月建丑', omen: '二阳浸长，居高临泽，势渐舒展。',
    poem: '寒泽冰初释，高台临素川。二阳徐上进，清影落寒烟。',
    promptZh: '冬末微晴清晨的临水悬挑清水混凝土观景平台，平静浅池映出冷灰几何建筑体块，低角度清冽晨光斜擦浅米灰石材墙面，微起薄雾，克制高雅的现代滨水建筑摄影。',
    lightingTag: '冬晨低角清光 · 水面柔漫反射', compositionTag: '临水悬挑 · 镜面上下对称',
    meta: { bits: [1, 1, 0, 0, 0, 0], roman: 'II', upperTrigram: '坤', lowerTrigram: '兑', phaseLabel: '二阳浸长', sealChar: '丑', solarTerm: '大寒 · 丑月', yangPercent: 33.3, yinPercent: 66.7 }
  },
  {
    id: 'bigua_02_tai', index: 2, deckId: 'deck_bigua',
    title: '泰', subtitle: '寅月 · 三阳开泰', latinTag: 'HEXAGRAM XI · TAI · HARMONY',
    symbolCode: '䷊', element: '地天 · 乾下坤上', direction: '东北偏东 · 寅月',
    seasonOrTime: '雨水 · 正月建寅', omen: '天地交泰，阴阳平衡，万象通达和谐。',
    poem: '天地交融万物通，素廊明净沐春风。三阳既立乾坤正，光影平分一院中。',
    promptZh: '初春晴朗上午的现代东方中庭建筑，浅灰花岗岩基座承托大面积通透超白玻璃连廊，35度自然日光精准平分庭院明暗边界，疏朗早春新绿点缀石池，均衡典雅的建筑空间摄影。',
    lightingTag: '35° 春日平衡自然光 · 明暗等分', compositionTag: '中轴庭院 · 天地交融构图',
    meta: { bits: [1, 1, 1, 0, 0, 0], roman: 'III', upperTrigram: '坤', lowerTrigram: '乾', phaseLabel: '三阳开泰', sealChar: '寅', solarTerm: '雨水 · 寅月', yangPercent: 50.0, yinPercent: 50.0 }
  },
  {
    id: 'bigua_03_dazhuang', index: 3, deckId: 'deck_bigua',
    title: '大壮', subtitle: '卯月 · 四阳刚健', latinTag: 'HEXAGRAM XXXIV · DAZHUANG',
    symbolCode: '䷡', element: '雷天 · 乾下震上', direction: '正东 · 卯月',
    seasonOrTime: '春分 · 二月建卯', omen: '四阳刚盛，雷在天上，结构雄浑挺拔。',
    poem: '雷震长空势欲飞，巨楹千尺立朝晖。刚健不失规矩度，石骨铮铮映翠微。',
    promptZh: '春分晴日下的高耸大跨度清水混凝土与深灰钢结构文化展馆，宏伟巨柱阵列承载大悬挑屋顶，锐利明朗的上午硬光切割出极具雕塑感的深邃柱影，充满力量感的建筑摄影。',
    lightingTag: '明朗硬朗侧顶光 · 强雕塑感柱影', compositionTag: '低视角仰拍 · 宏伟立柱阵列',
    meta: { bits: [1, 1, 1, 1, 0, 0], roman: 'IV', upperTrigram: '震', lowerTrigram: '乾', phaseLabel: '四阳刚健', sealChar: '卯', solarTerm: '春分 · 卯月', yangPercent: 66.7, yinPercent: 33.3 }
  },
  {
    id: 'bigua_04_guai', index: 4, deckId: 'deck_bigua',
    title: '夬', subtitle: '辰月 · 五阳决阴', latinTag: 'HEXAGRAM XLIII · GUAI · RESOLVE',
    symbolCode: '䷪', element: '泽天 · 乾下兑上', direction: '东南偏东 · 辰月',
    seasonOrTime: '谷雨 · 三月建辰', omen: '五阳盛决一阴，利落明断，去芜存菁。',
    poem: '五阳决尽残云暗，利刃分天露玉颜。莫留冗余乱清格，一笔直裁沧海间。',
    promptZh: '雨过天晴瞬间的高耸浅灰石灰岩极简建筑立面，一道干净利落的45度锐利斜向天窗切缝破开屋顶，清澈锐利的强日光如刀锋般直落室内素墙，极致干脆的建筑摄影。',
    lightingTag: '雨后高透锐日光 · 45° 刀锋光束', compositionTag: '几何斜切天窗 · 极简构成',
    meta: { bits: [1, 1, 1, 1, 1, 0], roman: 'V', upperTrigram: '兑', lowerTrigram: '乾', phaseLabel: '五阳决阴', sealChar: '辰', solarTerm: '谷雨 · 辰月', yangPercent: 83.3, yinPercent: 16.7 }
  },
  {
    id: 'bigua_05_qian', index: 5, deckId: 'deck_bigua',
    title: '乾', subtitle: '巳月 · 六阳纯健', latinTag: 'HEXAGRAM I · QIAN · SOVEREIGN',
    symbolCode: '䷀', element: '纯阳 · 乾下乾上', direction: '东南偏南 · 巳月',
    seasonOrTime: '小满 · 四月建巳', omen: '六阳纯健，天行健，君子以自强不息。',
    poem: '六龙御天正中阳，白石高台接穹苍。万里无云影如铁，气吞山河立纲常。',
    promptZh: '晴朗正午高反差建筑摄影，强烈清晰的几何阴影切割，浅灰清水混凝土与低反射超白玻璃幕墙，宏大中轴对称透视，冷冽克制、材质细节极度锐利，博物馆级建筑大片。',
    lightingTag: '正午纯阳高反差 · 锐利几何深影', compositionTag: '宏大中轴对称 · 庄严平视透视',
    meta: { bits: [1, 1, 1, 1, 1, 1], roman: 'VI', upperTrigram: '乾', lowerTrigram: '乾', phaseLabel: '六阳纯健', sealChar: '巳', solarTerm: '小满 · 巳月', yangPercent: 100.0, yinPercent: 0.0 }
  },
  {
    id: 'bigua_06_gou', index: 6, deckId: 'deck_bigua',
    title: '姤', subtitle: '午月 · 一阴初生', latinTag: 'HEXAGRAM XLIV · GOU · ENCOUNTER',
    symbolCode: '䷫', element: '天风 · 巽下乾上', direction: '正南 · 午月',
    seasonOrTime: '夏至 · 五月建午', omen: '盛阳极处一阴初萌，微风拂檐，动静相逢。',
    poem: '夏至炽阳极处生，檐下初来一缕清。明暗忽逢风过竹，静观幽影落玉坪。',
    promptZh: '盛夏午后强日光下的深挑檐东方现代建筑，屋外刺眼白石广场与深邃清凉的阴影廊下形成极致明暗碰撞，微风吹动廊外细竹在灰墙上投下清晰摇曳的冷影，质感丰富的建筑摄影。',
    lightingTag: '盛夏极强明暗比 · 深檐冷阴避光', compositionTag: '半室外深灰空间 · 框景透视',
    meta: { bits: [0, 1, 1, 1, 1, 1], roman: 'VII', upperTrigram: '乾', lowerTrigram: '巽', phaseLabel: '一阴初生', sealChar: '午', solarTerm: '夏至 · 午月', yangPercent: 83.3, yinPercent: 16.7 }
  },
  {
    id: 'bigua_07_dun', index: 7, deckId: 'deck_bigua',
    title: '遁', subtitle: '未月 · 二阴退藏', latinTag: 'HEXAGRAM XXXIII · DUN · RETREAT',
    symbolCode: '䷠', element: '天山 · 艮下乾上', direction: '西南偏南 · 未月',
    seasonOrTime: '大暑 · 六月建未', omen: '二阴渐长，藏锋敛迹，退入深山静修。',
    poem: '山色苍茫隐玉楼，退藏幽谷避炎流。大音希声藏大象，云深一径自清幽。',
    promptZh: '半隐于深青色群山云岚间的极简石材与炭化木山居美术馆，建筑退居画面右侧黄金分割位，大面积留白山雾与低矮深色屋脊融为一体，柔和阴天漫射光，静谧克制的东方景观摄影。',
    lightingTag: '山岚柔漫射天光 · 低对比深调', compositionTag: '右置黄金割线 · 大面积山雾留白',
    meta: { bits: [0, 0, 1, 1, 1, 1], roman: 'VIII', upperTrigram: '乾', lowerTrigram: '艮', phaseLabel: '二阴退藏', sealChar: '未', solarTerm: '大暑 · 未月', yangPercent: 66.7, yinPercent: 33.3 }
  },
  {
    id: 'bigua_08_pi', index: 8, deckId: 'deck_bigua',
    title: '否', subtitle: '申月 · 三阴闭塞', latinTag: 'HEXAGRAM XII · PI · STILLNESS',
    symbolCode: '䷋', element: '天地 · 坤下乾上', direction: '西南偏西 · 申月',
    seasonOrTime: '处暑 · 七月建申', omen: '上下隔绝，固守内城，宜敛神静思。',
    poem: '铅云压壁静无波，玄石高墙锁暮歌。不向纷华争片刻，内守清虚度沉疴。',
    promptZh: '厚重铅灰阴云压境下的封闭式哑光深灰混凝土纪念性建筑，高大无窗素墙仅在底部留一道极窄入口切缝，冷硬平光突显模板肌理与石材粗粝感，极具静默压迫感的粗野主义建筑摄影。',
    lightingTag: '铅灰阴天冷平光 · 极低饱和度', compositionTag: '封闭巨墙立面 · 极窄底缝入口',
    meta: { bits: [0, 0, 0, 1, 1, 1], roman: 'IX', upperTrigram: '乾', lowerTrigram: '坤', phaseLabel: '三阴闭塞', sealChar: '申', solarTerm: '处暑 · 申月', yangPercent: 50.0, yinPercent: 50.0 }
  },
  {
    id: 'bigua_09_guan', index: 9, deckId: 'deck_bigua',
    title: '观', subtitle: '酉月 · 四阴仰观', latinTag: 'HEXAGRAM XX · GUAN · CONTEMPLATE',
    symbolCode: '䷓', element: '风地 · 坤下巽上', direction: '正西 · 酉月',
    seasonOrTime: '秋分 · 八月建酉', omen: '风行地上，登高望远，观天地之秩序。',
    poem: '秋高风净上危台，万里城郭入镜来。四阴澄澈尘埃落，秩序井然天地开。',
    promptZh: '秋分傍晚清澈高空下的55度高角度城市公园与滨水建筑鸟瞰，斜照暖金秋阳拉出规整有序的林荫步道与广场几何长影，浅灰铺装与深绿乔木层次分明，建筑规划航拍大片。',
    lightingTag: '秋分斜阳低角金光 · 规整长影', compositionTag: '55° 高角鸟瞰 · 宏观秩序格局',
    meta: { bits: [0, 0, 0, 0, 1, 1], roman: 'X', upperTrigram: '巽', lowerTrigram: '坤', phaseLabel: '四阴仰观', sealChar: '酉', solarTerm: '秋分 · 酉月', yangPercent: 33.3, yinPercent: 66.7 }
  },
  {
    id: 'bigua_10_bo', index: 10, deckId: 'deck_bigua',
    title: '剥', subtitle: '戌月 · 五阴剥落', latinTag: 'HEXAGRAM XXIII · BO · WEATHERING',
    symbolCode: '䷖', element: '山地 · 坤下艮上', direction: '西北偏西 · 戌月',
    seasonOrTime: '霜降 · 九月建戌', omen: '浮华剥尽，唯留磐石真骨，顺时而藏。',
    poem: '霜落繁华尽剥离，独留铁骨立寒溪。莫叹秋深凋木叶，真质方从素壁齐。',
    promptZh: '深秋霜降薄暮的耐候锈钢与风化青砖历史改造建筑，剥落感金属氧化肌理与崭新极简超白玻璃切口形成跨越时间的材质对话，冷冽夕阳微光掠过粗粝墙面，极具质感张力的建筑细部摄影。',
    lightingTag: '深秋斜掠微暖光 · 强材质肌理', compositionTag: '立面局部特写 · 新旧材质对撞',
    meta: { bits: [0, 0, 0, 0, 0, 1], roman: 'XI', upperTrigram: '艮', lowerTrigram: '坤', phaseLabel: '五阴剥落', sealChar: '戌', solarTerm: '霜降 · 戌月', yangPercent: 16.7, yinPercent: 83.3 }
  },
  {
    id: 'bigua_11_kun', index: 11, deckId: 'deck_bigua',
    title: '坤', subtitle: '亥月 · 六阴厚载', latinTag: 'HEXAGRAM II · KUN · RECEPTIVE',
    symbolCode: '䷁', element: '纯阴 · 坤下坤上', direction: '西北偏北 · 亥月',
    seasonOrTime: '小雪 · 十月建亥', omen: '六阴纯静，地势坤，君子以厚德载物。',
    poem: '六阴静谧覆玄原，厚土无言载万轩。雪夜星沉灯火微，沉潜蓄力待春温。',
    promptZh: '初冬静谧深夜的低矮覆土式大地建筑美术馆，水平延展的深色夯土与黑色玄武岩墙体沉稳贴合大地，极克制的暖白地埋洗墙灯勾勒出绵长水平线，深邃石墨夜空寂静无声，史诗级大地建筑夜景摄影。',
    lightingTag: '静夜纯暗天光 · 极微水平地埋灯', compositionTag: '超宽幅水平延展 · 大地覆土构图',
    meta: { bits: [0, 0, 0, 0, 0, 0], roman: 'XII', upperTrigram: '坤', lowerTrigram: '坤', phaseLabel: '六阴厚载', sealChar: '亥', solarTerm: '小雪 · 亥月', yangPercent: 0.0, yinPercent: 100.0 }
  },
];

const XINGGUAN_CARDS = [
  {
    id: 'xingguan_00_zi', index: 0, deckId: 'deck_xingguan',
    title: '子 · 玄枵', subtitle: '玄武 · 女虚危', latinTag: 'ZI · XUANXIAO · ECL 300°-330°',
    symbolCode: '子/虚', element: '水 · 北方玄武', direction: '正北 · 子位',
    seasonOrTime: '大寒至立春 · 23:00-01:00', omen: '玄武当令，子夜虚危澄明，万籁归静。',
    poem: '玄枵正北枕寒星，女虚危连照玉庭。子夜黑池平如镜，一廊微火守幽宁。',
    promptZh: '子夜深寒时分的黑色玄武岩静水庭院，极简深钢玻璃亭阁倒映于绝对无波的水面，深蓝黑夜空清冽通透，仅水下暗藏一缕极弱冷银泛光，幽玄静谧的建筑夜景摄影。',
    lightingTag: '子夜深空天光 · 极微水下冷银光', compositionTag: '正北对称静水 · 倒影居中',
    meta: { branch: '子', xingci: '玄枵', beast: '玄武', beastSeal: '玄武', mansions: ['女', '虚', '危'], eclipticStart: 300, eclipticEnd: 330, roman: 'I',
      stars: [
        { x: -0.60, y: 0.24, mag: 0.92, name: '女一' }, { x: -0.44, y: -0.02, mag: 0.85 }, { x: -0.32, y: 0.16, mag: 0.82 },
        { x: -0.04, y: 0.28, mag: 1.25, name: '虚一', primary: true }, { x: -0.04, y: -0.22, mag: 0.96 },
        { x: 0.34, y: -0.28, mag: 1.15, name: '危一' }, { x: 0.56, y: 0.02, mag: 0.98 }, { x: 0.66, y: 0.32, mag: 0.90 }
      ],
      edges: [[0,1],[1,2],[2,0],[3,4],[5,6],[6,7]] }
  },
  {
    id: 'xingguan_01_chou', index: 1, deckId: 'deck_xingguan',
    title: '丑 · 星纪', subtitle: '玄武 · 斗牛', latinTag: 'CHOU · XINGJI · ECL 270°-300°',
    symbolCode: '丑/斗', element: '土水 · 北方玄武', direction: '东北偏北 · 丑位',
    seasonOrTime: '冬至至大寒 · 01:00-03:00', omen: '南斗注生，牵牛守渡，岁序重启之纪。',
    poem: '星纪冬深斗柄回，河鼓牵牛映雪台。石桥卧水清霜重，万象玄机暗里开。',
    promptZh: '冬夜清霜笼罩的现代极简石材拱桥与滨水广场，桥身底部嵌入纤细古铜色线性洗光勾勒几何弧线，冷冽深黑河面微泛星光倒影，结构严谨的景观桥梁夜景摄影。',
    lightingTag: '寒夜冷空气 · 桥腹古铜线性光', compositionTag: '滨水石桥 · 低视角斜向跨度',
    meta: { branch: '丑', xingci: '星纪', beast: '玄武', beastSeal: '玄武', mansions: ['斗', '牛'], eclipticStart: 270, eclipticEnd: 300, roman: 'II',
      stars: [
        { x: -0.64, y: 0.32, mag: 1.10, name: '斗一' }, { x: -0.46, y: 0.12, mag: 1.05 }, { x: -0.26, y: 0.02, mag: 1.28, primary: true },
        { x: -0.18, y: -0.34, mag: 1.02 }, { x: 0.06, y: -0.26, mag: 0.95 }, { x: 0.02, y: 0.14, mag: 0.92 },
        { x: 0.38, y: -0.28, mag: 1.18, name: '牛一' }, { x: 0.56, y: 0.04, mag: 0.96 }, { x: 0.42, y: 0.34, mag: 0.88 }
      ],
      edges: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,2],[6,7],[7,8]] }
  },
  {
    id: 'xingguan_02_yin', index: 2, deckId: 'deck_xingguan',
    title: '寅 · 析木', subtitle: '青龙 · 尾箕', latinTag: 'YIN · XIMU · ECL 240°-270°',
    symbolCode: '寅/尾', element: '木 · 东方青龙', direction: '东北偏东 · 寅位',
    seasonOrTime: '小雪至冬至 · 03:00-05:00', omen: '析木津渡，苍龙振尾，东方青气欲萌。',
    poem: '析木天津晓雾轻，苍龙尾宿列寒星。林间木阁初承露，一缕青光破四溟。',
    promptZh: '寅时破晓微光中的深色原木与浅灰石材森林栈道建筑，薄雾穿梭于高大杉木树干间，天际初露一抹极淡冷青鱼肚白，建筑结构轻盈悬浮于湿润苔藓地貌之上，自然建筑摄影。',
    lightingTag: '破晓鱼肚白冷青光 · 林间薄雾', compositionTag: '森林架空栈道 · 纵深林木框景',
    meta: { branch: '寅', xingci: '析木', beast: '青龙', beastSeal: '青龙', mansions: ['尾', '箕'], eclipticStart: 240, eclipticEnd: 270, roman: 'III',
      stars: [
        { x: -0.64, y: -0.34, mag: 1.05, name: '尾一' }, { x: -0.52, y: -0.04, mag: 1.02 }, { x: -0.36, y: 0.24, mag: 1.12 },
        { x: -0.10, y: 0.38, mag: 1.32, name: '尾八', primary: true }, { x: 0.12, y: 0.14, mag: 1.05 }, { x: 0.02, y: -0.14, mag: 0.95 },
        { x: 0.34, y: -0.26, mag: 1.08, name: '箕一' }, { x: 0.64, y: -0.18, mag: 0.96 }, { x: 0.56, y: 0.28, mag: 1.02 }, { x: 0.32, y: 0.22, mag: 0.92 }
      ],
      edges: [[0,1],[1,2],[2,3],[3,4],[4,5],[6,7],[7,8],[8,9],[9,6]] }
  },
  {
    id: 'xingguan_03_mao', index: 3, deckId: 'deck_xingguan',
    title: '卯 · 大火', subtitle: '青龙 · 氐房心', latinTag: 'MAO · DAHUO · ECL 210°-240°',
    symbolCode: '卯/心', element: '木火 · 东方青龙', direction: '正东 · 卯位',
    seasonOrTime: '霜降至小雪 · 05:00-07:00', omen: '心宿大火，明堂正东，赤耀天心。',
    poem: '大火东升映赤霞，明堂房氐列星华。晨光初照高墙立，一粒朱砂镇碧纱。',
    promptZh: '日出瞬间第一缕低角度赤金色晨光斜射在东方极简清水混凝土美术馆立面，墙面切角处亮起锐利暖红金高光边，其余暗面保持深邃冷青灰调，极具仪式感的日出建筑摄影。',
    lightingTag: '日出首缕赤金光 · 冷青暗面对比', compositionTag: '高耸切角立面 · 仰视纪念碑构图',
    meta: { branch: '卯', xingci: '大火', beast: '青龙', beastSeal: '青龙', mansions: ['氐', '房', '心'], eclipticStart: 210, eclipticEnd: 240, roman: 'IV',
      stars: [
        { x: -0.64, y: -0.24, mag: 1.05, name: '氐一' }, { x: -0.34, y: -0.30, mag: 0.98 }, { x: -0.30, y: 0.20, mag: 0.94 }, { x: -0.60, y: 0.24, mag: 0.92 },
        { x: -0.02, y: -0.38, mag: 0.96, name: '房四' }, { x: 0.04, y: -0.12, mag: 1.02 }, { x: 0.04, y: 0.14, mag: 0.98 }, { x: -0.02, y: 0.38, mag: 0.92 },
        { x: 0.36, y: -0.16, mag: 1.00 }, { x: 0.50, y: 0.04, mag: 1.42, name: '心宿二', primary: true, cinnabar: true }, { x: 0.66, y: 0.26, mag: 0.98 }
      ],
      edges: [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[8,9],[9,10]] }
  },
  {
    id: 'xingguan_04_chen', index: 4, deckId: 'deck_xingguan',
    title: '辰 · 寿星', subtitle: '青龙 · 角亢', latinTag: 'CHEN · SHOUXING · ECL 180°-210°',
    symbolCode: '辰/角', element: '土木 · 东方青龙', direction: '东南偏东 · 辰位',
    seasonOrTime: '秋分至霜降 · 07:00-09:00', omen: '角亢天门，龙首昂举，清朗轩昂。',
    poem: '寿星辰位启天门，角宿双辉照素轩。九曲清溪穿石过，晨风徐度满庭春。',
    promptZh: '上午八点清朗明澈日光下的现代书院双阙门廊，浅米白洞石双柱如天门矗立，清澈溪水穿过几何石槽引入庭院，清爽通透的空气透视与柔和天空蓝，宁静轩昂的建筑景观摄影。',
    lightingTag: '上午清澈日光 · 高通透度空气感', compositionTag: '双阙门廊 · 溪水引导线透视',
    meta: { branch: '辰', xingci: '寿星', beast: '青龙', beastSeal: '青龙', mansions: ['角', '亢'], eclipticStart: 180, eclipticEnd: 210, roman: 'V',
      stars: [
        { x: -0.44, y: 0.34, mag: 1.38, name: '角一', primary: true }, { x: -0.40, y: -0.32, mag: 1.12, name: '角二' },
        { x: 0.08, y: -0.10, mag: 0.98, name: '亢一' }, { x: 0.28, y: -0.32, mag: 1.02 }, { x: 0.50, y: -0.26, mag: 0.96 }, { x: 0.64, y: 0.06, mag: 1.00 }
      ],
      edges: [[0,1],[2,3],[3,4],[4,5]] }
  },
  {
    id: 'xingguan_05_si', index: 5, deckId: 'deck_xingguan',
    title: '巳 · 鹑尾', subtitle: '朱雀 · 翼轸', latinTag: 'SI · CHUNWEI · ECL 150°-180°',
    symbolCode: '巳/翼', element: '火 · 南方朱雀', direction: '东南偏南 · 巳位',
    seasonOrTime: '处暑至秋分 · 09:00-11:00', omen: '朱雀舒翼，风行四方，轻盈飞举。',
    poem: '鹑尾凌空翼轸开，轻檐展翅映瑶台。晴云淡抹长廊净，光影翩跹入户来。',
    promptZh: '明媚上午阳光下的大悬挑轻盈金属翼型屋顶展亭，超薄白色与浅钛灰双曲屋面如鸟翼舒展于开阔绿地与浅水池之上，精致细柱阵列投下灵动交错的斜向光影，轻盈现代建筑摄影。',
    lightingTag: '明媚上午直射光 · 轻盈屋檐投影', compositionTag: '翼型大悬挑 · 3/4 经典展示角',
    meta: { branch: '巳', xingci: '鹑尾', beast: '朱雀', beastSeal: '朱雀', mansions: ['翼', '轸'], eclipticStart: 150, eclipticEnd: 180, roman: 'VI',
      stars: [
        { x: -0.66, y: -0.22, mag: 0.96, name: '翼一' }, { x: -0.42, y: -0.04, mag: 1.12, primary: true }, { x: -0.18, y: -0.04, mag: 1.04 },
        { x: 0.06, y: -0.22, mag: 0.92 }, { x: -0.46, y: 0.30, mag: 0.90 }, { x: -0.14, y: 0.30, mag: 0.90 },
        { x: 0.30, y: -0.24, mag: 1.15, name: '轸一' }, { x: 0.62, y: -0.20, mag: 1.08 }, { x: 0.56, y: 0.28, mag: 1.04 }, { x: 0.28, y: 0.24, mag: 0.96 }
      ],
      edges: [[0,1],[1,2],[2,3],[1,4],[2,5],[4,5],[6,7],[7,8],[8,9],[9,6]] }
  },
  {
    id: 'xingguan_06_wu', index: 6, deckId: 'deck_xingguan',
    title: '午 · 鹑火', subtitle: '朱雀 · 柳星张', latinTag: 'WU · CHUNHUO · ECL 120°-150°',
    symbolCode: '午/星', element: '纯火 · 南方朱雀', direction: '正南 · 午位',
    seasonOrTime: '大暑至处暑 · 11:00-13:00', omen: '鹑火中天，南正离明，文明炽盛。',
    poem: '鹑火当空午日明，星张柳宿耀南溟。素墙垂直收烈影，一殿澄辉见大成。',
    promptZh: '正午烈日当空下的极简白色洞石与拉丝古铜格栅文化中心主立面，垂直天顶光在深邃立面凹槽内投下浓黑如墨的几何切影，澄澈高饱和湛蓝晴空衬托极致明快的建筑雕塑感。',
    lightingTag: '正午垂直强日光 · 墨黑几何深影', compositionTag: '正南立面平视 · 严谨模数网格',
    meta: { branch: '午', xingci: '鹑火', beast: '朱雀', beastSeal: '朱雀', mansions: ['柳', '星', '张'], eclipticStart: 120, eclipticEnd: 150, roman: 'VII',
      stars: [
        { x: -0.68, y: -0.06, mag: 0.96, name: '柳一' }, { x: -0.52, y: -0.26, mag: 0.92 }, { x: -0.34, y: -0.22, mag: 0.95 }, { x: -0.26, y: 0.08, mag: 0.90 },
        { x: -0.04, y: 0.02, mag: 1.38, name: '星一', primary: true, cinnabar: true }, { x: 0.12, y: -0.18, mag: 0.94 }, { x: 0.06, y: 0.30, mag: 0.92 },
        { x: 0.36, y: -0.24, mag: 1.02, name: '张一' }, { x: 0.62, y: -0.12, mag: 0.98 }, { x: 0.60, y: 0.24, mag: 0.94 }, { x: 0.36, y: 0.16, mag: 0.90 }
      ],
      edges: [[0,1],[1,2],[2,3],[4,5],[4,6],[7,8],[8,9],[9,10],[10,7]] }
  },
  {
    id: 'xingguan_07_wei', index: 7, deckId: 'deck_xingguan',
    title: '未 · 鹑首', subtitle: '朱雀 · 井鬼', latinTag: 'WEI · CHUNSHOU · ECL 90°-120°',
    symbolCode: '未/井', element: '土火 · 南方朱雀', direction: '西南偏南 · 未位',
    seasonOrTime: '夏至至大暑 · 13:00-15:00', omen: '东井法水，舆鬼积尸，明察法度与水脉。',
    poem: '鹑首初移午影斜，东井方池纳天华。水光微动穿石牖，静照回廊半壁霞。',
    promptZh: '午后两点的下沉式方形天井水院建筑，四面高墙如东井合围，阳光斜切入井底浅水池激起细腻的水波焦散光斑映上哑光灰墙，清凉幽静且充满几何秩序的庭院建筑摄影。',
    lightingTag: '午后斜切天井光 · 水波焦散墙影', compositionTag: '下沉方形水井院 · 俯视框景',
    meta: { branch: '未', xingci: '鹑首', beast: '朱雀', beastSeal: '朱雀', mansions: ['井', '鬼'], eclipticStart: 90, eclipticEnd: 120, roman: 'VIII',
      stars: [
        { x: -0.58, y: -0.36, mag: 1.18, name: '井一' }, { x: -0.52, y: 0.02, mag: 1.05 }, { x: -0.56, y: 0.36, mag: 1.02 },
        { x: -0.16, y: -0.34, mag: 1.32, name: '井三', primary: true }, { x: -0.18, y: 0.04, mag: 1.04 }, { x: -0.12, y: 0.38, mag: 1.00 },
        { x: 0.28, y: -0.24, mag: 0.98, name: '鬼一' }, { x: 0.62, y: -0.20, mag: 0.96 }, { x: 0.58, y: 0.26, mag: 0.96 }, { x: 0.26, y: 0.24, mag: 0.94 }, { x: 0.44, y: 0.02, mag: 0.88 }
      ],
      edges: [[0,1],[1,2],[3,4],[4,5],[1,4],[6,7],[7,8],[8,9],[9,6]] }
  },
  {
    id: 'xingguan_08_shen', index: 8, deckId: 'deck_xingguan',
    title: '申 · 实沈', subtitle: '白虎 · 觜参', latinTag: 'SHEN · SHISHEN · ECL 60°-90°',
    symbolCode: '申/参', element: '金 · 西方白虎', direction: '西南偏西 · 申位',
    seasonOrTime: '小满至夏至 · 15:00-17:00', omen: '参伐七星，白虎威肃，金石砺刃。',
    poem: '实沈西列参星明，三曜横腰镇铁城。斜阳渐冷锋芒出，石壁铮然剑气生。',
    promptZh: '午后四点低角度冷金阳光照射下的暗枪灰阳极氧化铝与深灰花岗岩现代博物馆，建筑体块以锐利45度折角交错咬合，棱线折射锋利冷白高光，极具威严与工业力量感的建筑摄影。',
    lightingTag: '午后冷金斜照 · 金属折角刀锋光', compositionTag: '多体块锐角穿插 · 强透视仰拍',
    meta: { branch: '申', xingci: '实沈', beast: '白虎', beastSeal: '白虎', mansions: ['觜', '参'], eclipticStart: 60, eclipticEnd: 90, roman: 'IX',
      stars: [
        { x: 0.00, y: -0.46, mag: 0.86, name: '觜一' }, { x: 0.08, y: -0.38, mag: 0.78 }, { x: -0.10, y: -0.36, mag: 0.76 },
        { x: -0.44, y: -0.24, mag: 1.32, name: '参四', primary: true }, { x: 0.36, y: -0.28, mag: 1.15 },
        { x: -0.16, y: 0.04, mag: 1.08, name: '参三' }, { x: 0.00, y: 0.00, mag: 1.12 }, { x: 0.16, y: -0.04, mag: 1.08 },
        { x: -0.36, y: 0.40, mag: 1.05 }, { x: 0.44, y: 0.34, mag: 1.35, name: '参七' }
      ],
      edges: [[0,1],[1,2],[2,0],[3,5],[4,7],[5,6],[6,7],[5,8],[7,9],[3,4],[8,9]] }
  },
  {
    id: 'xingguan_09_you', index: 9, deckId: 'deck_xingguan',
    title: '酉 · 大梁', subtitle: '白虎 · 胃昴毕', latinTag: 'YOU · DALIANG · ECL 30°-60°',
    symbolCode: '酉/毕', element: '纯金 · 西方白虎', direction: '正西 · 酉位',
    seasonOrTime: '清明至谷雨 · 17:00-19:00', omen: '昴毕金精，西照肃清，柱列成序，光影修长。',
    poem: '大梁西照肃秋霜，胃昴毕网列寒光。百柱长阴铺素石，一庭清寂近苍茫。',
    promptZh: '傍晚西斜低角度银金色阳光横扫狭长浅灰石灰岩柱廊广场，数十根等距极简方柱在整洁石板地面拉出极其修长平行的阴影韵律，远端建筑立面沐浴克制的淡金余晖，古典秩序感现代建筑摄影。',
    lightingTag: '西斜低角银金光 · 平行长柱影', compositionTag: '无尽柱廊 · 节奏重复透视',
    meta: { branch: '酉', xingci: '大梁', beast: '白虎', beastSeal: '白虎', mansions: ['胃', '昴', '毕'], eclipticStart: 30, eclipticEnd: 60, roman: 'X',
      stars: [
        { x: -0.64, y: -0.20, mag: 0.96, name: '胃一' }, { x: -0.44, y: -0.32, mag: 0.90 }, { x: -0.48, y: -0.06, mag: 0.85 },
        { x: -0.14, y: -0.16, mag: 1.05, name: '昴团' }, { x: -0.06, y: -0.22, mag: 0.78 }, { x: -0.04, y: -0.10, mag: 0.78 }, { x: -0.18, y: -0.08, mag: 0.72 },
        { x: 0.20, y: 0.24, mag: 0.92 }, { x: 0.34, y: 0.14, mag: 0.96 }, { x: 0.48, y: 0.04, mag: 1.35, name: '毕五', primary: true },
        { x: 0.64, y: -0.10, mag: 0.96 }, { x: 0.38, y: 0.28, mag: 0.90 }, { x: 0.56, y: 0.34, mag: 0.92 }
      ],
      edges: [[0,1],[1,2],[2,0],[3,4],[4,5],[5,6],[6,3],[7,8],[8,9],[9,10],[7,11],[11,12]] }
  },
  {
    id: 'xingguan_10_xu', index: 10, deckId: 'deck_xingguan',
    title: '戌 · 降娄', subtitle: '白虎 · 奎娄', latinTag: 'XU · JIANGLOU · ECL 0°-30°',
    symbolCode: '戌/奎', element: '土金 · 西方白虎', direction: '西北偏西 · 戌位',
    seasonOrTime: '惊蛰至春分 · 19:00-21:00', omen: '奎主文章府库，娄聚万民，暮色初合而灯火明肃。',
    poem: '降娄薄暮启文渊，奎宿连珠绕画檐。粗石低墙藏暖焰，清寒天际渐生烟。',
    promptZh: '秋末薄暮时分的干砌深灰板岩矮墙庭院，低矮石阶内嵌极克制的暖白暗藏灯带，勾勒出粗粝石材的层次轮廓，地平线余留一抹渐退的冷金灰暮光，静谧而富有书院人文气质的建筑景观摄影。',
    lightingTag: '薄暮冷金天际 · 踏步微暖暗灯', compositionTag: '石阶转折庭院 · 低视角纵深',
    meta: { branch: '戌', xingci: '降娄', beast: '白虎', beastSeal: '白虎', mansions: ['奎', '娄'], eclipticStart: 0, eclipticEnd: 30, roman: 'XI',
      stars: [
        { x: -0.62, y: -0.26, mag: 1.05, name: '奎一' }, { x: -0.44, y: -0.34, mag: 0.92 }, { x: -0.24, y: -0.22, mag: 0.95 },
        { x: -0.14, y: 0.04, mag: 1.15, primary: true }, { x: -0.26, y: 0.28, mag: 0.92 }, { x: -0.48, y: 0.34, mag: 0.88 },
        { x: -0.58, y: 0.12, mag: 0.84 }, { x: -0.40, y: -0.02, mag: 0.82 },
        { x: 0.30, y: -0.18, mag: 1.02 }, { x: 0.48, y: -0.02, mag: 1.20, name: '娄一' }, { x: 0.64, y: 0.20, mag: 0.95 }
      ],
      edges: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,0],[8,9],[9,10]] }
  },
  {
    id: 'xingguan_11_hai', index: 11, deckId: 'deck_xingguan',
    title: '亥 · 娵訾', subtitle: '玄武 · 室壁', latinTag: 'HAI · JUZI · ECL 330°-360°',
    symbolCode: '亥/室', element: '水 · 北方玄武', direction: '西北偏北 · 亥位',
    seasonOrTime: '雨水至惊蛰 · 21:00-23:00', omen: '定之方中，作于楚宫；室壁方正，乃营造宫室之象。',
    poem: '营室方中度尺规，东壁图书照夜池。寒星清冽悬玄幕，一阁明灯静若诗。',
    promptZh: '冬夜静谧湖畔的方正超白玻璃与深色炭化木书阁建筑，室内均匀克制的低色温暖光透过严谨模数化木格栅透出，漆黑静水完整倒映建筑几何方格，澄澈深蓝夜空微现疏星，静雅建筑夜景大片。',
    lightingTag: '澄澈星夜天光 · 室内模数暖透', compositionTag: '临湖方正书阁 · 经典夜景构图',
    meta: { branch: '亥', xingci: '娵訾', beast: '玄武', beastSeal: '玄武', mansions: ['室', '壁'], eclipticStart: 330, eclipticEnd: 360, roman: 'XII',
      stars: [
        { x: -0.44, y: 0.28, mag: 1.25, name: '室一', primary: true }, { x: -0.42, y: -0.28, mag: 1.15, name: '室二' },
        { x: 0.36, y: -0.26, mag: 1.12, name: '壁二' }, { x: 0.38, y: 0.28, mag: 1.18, name: '壁一' },
        { x: -0.66, y: -0.10, mag: 0.78 }, { x: -0.62, y: 0.08, mag: 0.76 }, { x: 0.62, y: -0.06, mag: 0.80 }
      ],
      edges: [[0,1],[1,2],[2,3],[3,0],[1,4],[4,5],[2,6]] }
  },
];

const QIMEN_CARDS = [
  {
    id: 'qimen_00_xiu', index: 0, deckId: 'deck_qimen', title: '休门', subtitle: '坎一 · 水',
    latinTag: 'PORTA QUIETIS · KAN I', symbolCode: '☵/休', element: '水', direction: '正北 · 坎一宫',
    seasonOrTime: '冬至一阳 · 子时水旺', omen: '吉门 · 休养生息，润下静谧，宜见贵人与谋定后动。',
    poem: '坎水微澜映素阶，休门静谧涤尘埃。莫向喧嚣求捷径，一池清镜自明台。',
    promptZh: '雨后蓝调时刻静谧镜面水景，深蓝暮色天光倒映于黑色玄武岩水池，极克制暖黄低矮庭院洗墙灯，空气清冽湿润，黑石与深木廊亭形成沉静倒影，建筑摄影大片。',
    lightingTag: '雨后蓝调天光 · 低矮暖洗墙灯', compositionTag: '镜面水景庭院 · 极简倒影平衡',
    meta: { palace: '坎一', palaceNum: 1, trigram: '☵', elementChar: '水', azimuthDeg: 180, category: '吉门', isDeity: false, roman: 'I', compassLabel: '坎一', shortChar: '休' }
  },
  {
    id: 'qimen_01_sheng', index: 1, deckId: 'deck_qimen', title: '生门', subtitle: '艮八 · 土',
    latinTag: 'PORTA VITAE · GEN VIII', symbolCode: '☶/生', element: '土', direction: '东北 · 艮八宫',
    seasonOrTime: '立春生发 · 丑寅土旺', omen: '吉门 · 生发兴旺，厚积勃起，宜营建置业与启新篇。',
    poem: '艮岳初阳草木苏，生门开处万物舒。石阶青苔承露润，清风徐度竹间庐。',
    promptZh: '春日晨光中生机盎然的叠层庭院建筑，青苔微覆的粗凿火山岩景墙与浅米色洞石步梯错落咬合，清透斜射阳光穿透疏朗青枫枝叶洒下斑驳光斑，建筑与自然共生的现代景观摄影。',
    lightingTag: '春晨清透穿林光 · 斑驳叶影', compositionTag: '叠层石园 · 步移景异透视',
    meta: { palace: '艮八', palaceNum: 8, trigram: '☶', elementChar: '土', azimuthDeg: 225, category: '吉门', isDeity: false, roman: 'II', compassLabel: '艮八', shortChar: '生' }
  },
  {
    id: 'qimen_02_shang', index: 2, deckId: 'deck_qimen', title: '伤门', subtitle: '震三 · 木',
    latinTag: 'PORTA RUPTURAE · ZHEN III', symbolCode: '☳/伤', element: '木', direction: '正东 · 震三宫',
    seasonOrTime: '春分雷动 · 卯时木锐', omen: '凶门 · 锋锐破局，动中有折，宜精准决断而忌轻躁。',
    poem: '震雷东起裂长空，铁刃斜穿晓日红。莫畏险崖生峻折，破除陈障始能通。',
    promptZh: '晨间锐利侧光切割的解构主义耐候钢与清水混凝土峡谷通道，斜倾金属巨墙如刀锋般破开狭长天光，深黑花岗岩地面映出锋芒毕露的折线锐影，充满结构爆发力与先锋张力的现代建筑摄影。',
    lightingTag: '锐利晨间掠射 · 刀锋折线强影', compositionTag: '峡谷斜切通道 · 强烈动态透视',
    meta: { palace: '震三', palaceNum: 3, trigram: '☳', elementChar: '木', azimuthDeg: 270, category: '凶门', isDeity: false, roman: 'III', compassLabel: '震三', shortChar: '伤' }
  },
  {
    id: 'qimen_03_du', index: 3, deckId: 'deck_qimen', title: '杜门', subtitle: '巽四 · 木',
    latinTag: 'PORTA VELATA · XUN IV', symbolCode: '☴/杜', element: '木', direction: '东南 · 巽四宫',
    seasonOrTime: '立夏风行 · 辰巳幽藏', omen: '平门 · 藏锋蔽形，潜修研技，宜幽隐沉淀与保密攻坚。',
    poem: '巽风潜入翠微深，重障疏帘隔俗尘。休道杜门无去路，静中自有破云心。',
    promptZh: '隐于晨雾竹林深处的极简炭化木格栅茶室，数重错落叠加的细密格栅隔断与磨砂长虹玻璃构筑出幽深含蓄的空间遮蔽层次，漫射冷青绿晨雾光柔化建筑边界，幽玄克制的东方景观摄影。',
    lightingTag: '林雾冷青漫射 · 重栅柔光过滤', compositionTag: '重重障景 · 错落半遮透视',
    meta: { palace: '巽四', palaceNum: 4, trigram: '☴', elementChar: '木', azimuthDeg: 315, category: '平门', isDeity: false, roman: 'IV', compassLabel: '巽四', shortChar: '杜' }
  },
  {
    id: 'qimen_04_jing', index: 4, deckId: 'deck_qimen', title: '景门', subtitle: '离九 · 火',
    latinTag: 'PORTA SPLENDORIS · LI IX', symbolCode: '☲/景', element: '火', direction: '正南 · 离九宫',
    seasonOrTime: '夏至光盛 · 午时火明', omen: '中平 · 文明彰耀，视听宏丽，宜策展发布与文书呈象。',
    poem: '离明高照九霄开，金碧微芒落镜台。莫恋浮华虚影盛，且将真意刻瑶阶。',
    promptZh: '黄昏黄金时刻低角度暖阳侧照，超白玻璃幕墙与古铜金属竖向格栅折射出克制的琥珀鎏金光斑，室内暖光初亮，建筑立面光影层次极度分明，高级城市建筑摄影大片。',
    lightingTag: '黄金时刻侧照 · 幕墙鎏金微反', compositionTag: '高层建筑立面 · 45度经典仰拍',
    meta: { palace: '离九', palaceNum: 9, trigram: '☲', elementChar: '火', azimuthDeg: 0, category: '中平', isDeity: false, roman: 'V', compassLabel: '离九', shortChar: '景' }
  },
  {
    id: 'qimen_05_si', index: 5, deckId: 'deck_qimen', title: '死门', subtitle: '坤二 · 土',
    latinTag: 'PORTA SILENTII · KUN II', symbolCode: '☷/死', element: '土', direction: '西南 · 坤二宫',
    seasonOrTime: '立秋气敛 · 未申沉寂', omen: '凶门 · 绝地沉寂，归零断舍，宜止损清算与极简归真。',
    poem: '坤原寂寂绝尘声，玄石无言镇古铭。万虑归空如铁壁，静极方知大道宁。',
    promptZh: '荒漠边缘以哑光炭黑清水混凝土与压实素土构筑的极简纪念碑式建筑，苍白均匀阴天漫射光下不见一丝草木与装饰，厚重水平体块投下绝对静止的深沉阴影，极致肃穆永恒的建筑摄影。',
    lightingTag: '苍白阴天平光 · 绝对静默深影', compositionTag: '荒原巨石体块 · 极简水平构图',
    meta: { palace: '坤二', palaceNum: 2, trigram: '☷', elementChar: '土', azimuthDeg: 45, category: '凶门', isDeity: false, roman: 'VI', compassLabel: '坤二', shortChar: '死' }
  },
  {
    id: 'qimen_06_jing_shock', index: 6, deckId: 'deck_qimen', title: '惊门', subtitle: '兑七 · 金',
    latinTag: 'PORTA FULGURIS · DUI VII', symbolCode: '☱/惊', element: '金', direction: '正西 · 兑七宫',
    seasonOrTime: '秋分肃杀 · 酉时金鸣', omen: '凶门 · 惊雷警世，辩折震鸣，宜审险防微、言出必慎。',
    poem: '兑泽风急起寒涛，惊电穿云照铁皋。危崖孤阁凭栏立，愈是风声愈镇豪。',
    promptZh: '强风暴锋面逼近前的海岸悬崖钛钢玻璃展厅，翻涌的铅黑雷云边缘撕出一道冷银高亮天隙，锐利金属屋面与翻白海浪形成极强明暗冲突，风势感十足的高戏剧性建筑风光摄影。',
    lightingTag: '风暴前锋强反差 · 冷银云隙高光', compositionTag: '悬崖孤构 · 低机位广角压迫感',
    meta: { palace: '兑七', palaceNum: 7, trigram: '☱', elementChar: '金', azimuthDeg: 90, category: '凶门', isDeity: false, roman: 'VII', compassLabel: '兑七', shortChar: '惊' }
  },
  {
    id: 'qimen_07_kai', index: 7, deckId: 'deck_qimen', title: '开门', subtitle: '乾六 · 金',
    latinTag: 'PORTA APERTA · QIAN VI', symbolCode: '☰/开', element: '金', direction: '西北 · 乾六宫',
    seasonOrTime: '立冬启藏 · 戌亥金清', omen: '吉门 · 豁达通畅，乾纲洞开，宜立业远行与宏图启幕。',
    poem: '乾门洞启纳苍穹，万象澄明贯玉宫。长阶直向晴光去，步履从容御远风。',
    promptZh: '双层通高对称式浅灰石灰岩与无框超白玻璃城市公共大厅，敞开式巨幅门廊直通晴朗开阔的石材广场，清亮通透的自然日光倾泻铺满整洁哑光洞石地面，气度恢弘豁达的建筑空间摄影。',
    lightingTag: '通透自然日光 · 内外明亮贯通', compositionTag: '宏大敞廊 · 轴线开放透视',
    meta: { palace: '乾六', palaceNum: 6, trigram: '☰', elementChar: '金', azimuthDeg: 135, category: '吉门', isDeity: false, roman: 'VIII', compassLabel: '乾六', shortChar: '开' }
  },
  {
    id: 'qimen_08_zhifu', index: 8, deckId: 'deck_qimen', title: '值符', subtitle: '天枢总领 · 中五',
    latinTag: 'AXIS CAELI · ZHIFU', symbolCode: '枢/符', element: '木土 · 八神之首', direction: '中五 · 天枢立极',
    seasonOrTime: '统御八宫 · 随甲运转', omen: '至贵 · 众神总领，百恶消伏，执中驭繁，统摄全局。',
    poem: '天枢执柄镇中央，万曜归心列玉行。不怒自威衡法度，一轮清光定八方。',
    promptZh: '极简混凝土美术馆圆形穹顶中心大厅，正中圆形天窗垂直洒下一束纯粹洁净的天顶日光，精准笼罩于大厅中央一块哑光黑石基座，绝对严谨的中轴放射对称结构，庄严神圣的建筑空间摄影。',
    lightingTag: '穹顶中心天光柱 · 圣洁聚焦', compositionTag: '圆形穹顶大厅 · 绝对中轴对称',
    meta: { palace: '中五', palaceNum: 5, trigram: '⊕', elementChar: '枢', azimuthDeg: 0, category: '四镇神', isDeity: true, deityStyle: 'zenith', roman: 'IX', compassLabel: '中五', shortChar: '符' }
  },
  {
    id: 'qimen_09_jiutian', index: 9, deckId: 'deck_qimen', title: '九天', subtitle: '穹顶高举 · 乾威',
    latinTag: 'NONUM CAELUM · JIUTIAN', symbolCode: '穹/天', element: '乾金 · 高明飞扬', direction: '西北天门 · 乾穹',
    seasonOrTime: '凌虚高举 · 晴空万里', omen: '威扬 · 志在霄汉，宜高瞻远瞩、扬帆远举与宏构升维。',
    poem: '九天风阔御青冥，银脊凌云直上星。休向低洼寻旧迹，放眼长空万里晴。',
    promptZh: '极低机位垂直仰拍的拉丝阳极氧化铝与低反射超白玻璃超高层摩天塔尖，建筑凌厉几何脊线直刺高空稀薄卷云，清冷蔚蓝晴空渐变衬托精密银灰幕墙分格，极具升腾感与精密工业美学的建筑摄影。',
    lightingTag: '高空清冷晴光 · 银灰幕墙微反', compositionTag: '摩天塔尖 · 极度垂直仰视',
    meta: { palace: '乾穹', palaceNum: 6, trigram: '☰', elementChar: '天', azimuthDeg: 157.5, category: '四镇神', isDeity: true, deityStyle: 'soar', roman: 'X', compassLabel: '乾天', shortChar: '天' }
  },
  {
    id: 'qimen_10_jiudi', index: 10, deckId: 'deck_qimen', title: '九地', subtitle: '厚载深潜 · 坤固',
    latinTag: 'TERRA PROFUNDA · JIUDI', symbolCode: '坤/地', element: '坤土 · 沉潜坚固', direction: '西南地户 · 坤渊',
    seasonOrTime: '深根固柢 · 静守待成', omen: '稳固 · 深潜如渊，坚不可摧，宜长期主义与深筑根基。',
    poem: '九地深藏万仞岩，无声厚载岂平凡。任他尘世风涛急，盘石深根自泰安。',
    promptZh: '深入地下天然玄武岩层开凿的巨型阶梯式文化档案馆，粗犷原始的岩石断面与极度精准的深灰预制混凝土步道并置，克制的隐藏式间接暖白洗墙灯缓缓擦亮层叠地质纹理，深沉厚重的地下空间摄影。',
    lightingTag: '地下隐藏间接洗墙 · 岩层微光', compositionTag: '深渊阶梯空间 · 俯视向下纵深',
    meta: { palace: '坤渊', palaceNum: 2, trigram: '☷', elementChar: '地', azimuthDeg: 22.5, category: '四镇神', isDeity: true, deityStyle: 'deep', roman: 'XI', compassLabel: '坤地', shortChar: '地' }
  },
  {
    id: 'qimen_11_taiyin', index: 11, deckId: 'deck_qimen', title: '太阴', subtitle: '幽冥阴佑 · 兑润',
    latinTag: 'UMBRA LUNARIS · TAIYIN', symbolCode: '月/阴', element: '兑金 · 阴佑细密', direction: '正西阴垣 · 兑华',
    seasonOrTime: '月华清冷 · 静密暗助', omen: '暗佑 · 细腻清幽，善藏妙算，宜潜心策划与暗中得助。',
    poem: '太阴清影照寒庭，素壁疏枝静不惊。莫道幽微无妙用，一帘月色胜千灯。',
    promptZh: '清冷月夜下的极简枯山水内庭院，浅灰白砾石耙出细腻同心几何水纹，素白微水泥围墙上映出婆娑而柔和的孤松剪影，墙角嵌入式古铜微光地灯散发近乎呼吸感的极淡银暖微晕，诗意静谧的夜景摄影。',
    lightingTag: '清冷银色月华 · 极微古铜地晕', compositionTag: '枯山水内院 · 静谧平面留白',
    meta: { palace: '兑阴', palaceNum: 7, trigram: '☱', elementChar: '阴', azimuthDeg: 112.5, category: '四镇神', isDeity: true, deityStyle: 'lunar', roman: 'XII', compassLabel: '兑阴', shortChar: '阴' }
  },
];
const ORACLE_DECKS = {
  deck_bigua: {
    id: 'deck_bigua',
    name: '十二辟卦 · 琉璃玉简碑',
    shortName: '十二辟卦',
    subtitle: '十二消息卦阴阳消长玉简 · 1 : 1.78',
    frameNodeName: 'frame_tablet',
    aspect: 640 / 1140,
    baseWidth: DECK_DIMENSIONS.deck_bigua.width,
    baseHeight: DECK_DIMENSIONS.deck_bigua.height,
    cards: BIGUA_CARDS,
  },
  deck_xingguan: {
    id: 'deck_xingguan',
    name: '十二地支星官碑',
    shortName: '星官圭表',
    subtitle: '十二星次与四象廿八宿光学测绘板 · 1 : 1.55',
    frameNodeName: 'frame_vernier',
    aspect: 720 / 1120,
    baseWidth: DECK_DIMENSIONS.deck_xingguan.width,
    baseHeight: DECK_DIMENSIONS.deck_xingguan.height,
    cards: XINGGUAN_CARDS,
  },
  deck_qimen: {
    id: 'deck_qimen',
    name: '奇门八门玄鉴',
    shortName: '奇门玄鉴',
    subtitle: '后天九宫八门与四镇神八角罗盘鉴 · 1 : 1.38',
    frameNodeName: 'frame_mirror',
    aspect: 800 / 1104,
    baseWidth: DECK_DIMENSIONS.deck_qimen.width,
    baseHeight: DECK_DIMENSIONS.deck_qimen.height,
    cards: QIMEN_CARDS,
  },
};

// ============================================================================
// 二、配色系统与基础绘图工具（与 dial_textures.js 100% 同源，绝无紫粉光效）
// ============================================================================

function getPalette(realm, channel) {
  const isInner = realm === 'inner';
  if (channel === 'bump') {
    return {
      bgFill: '#7A7A7A',
      inkMain: '#ECECEC',
      inkDeep: '#1E1E1E',
      inkSoft: '#B6B6B6',
      bronze: '#CFCFCF',
      bronzeDark: '#9A9A9A',
      cinnabar: '#FFFFFF',
      cinnabarText: '#222222',
      yangBevel: '#FFFFFF',
      yinBevel: '#DCDCDC',
      parallaxGhost: 'rgba(30,30,30,0.45)',
      hairline: 'rgba(220,220,220,0.42)',
      panelWash: 'rgba(136,136,136,0.22)',
    };
  }
  if (channel === 'emissive') {
    return isInner
      ? {
          bgFill: '#000000',
          inkMain: 'rgba(220,227,238,0.52)',
          inkDeep: 'rgba(154,166,184,0.22)',
          inkSoft: 'rgba(154,166,184,0.28)',
          bronze: 'rgba(197,160,89,0.48)',
          bronzeDark: 'rgba(140,111,56,0.26)',
          cinnabar: 'rgba(201,59,43,0.82)',
          cinnabarText: '#090B0E',
          yangBevel: 'rgba(222,190,126,0.68)',
          yinBevel: 'rgba(216,227,242,0.58)',
          parallaxGhost: 'rgba(197,160,89,0.12)',
          hairline: 'rgba(197,160,89,0.16)',
          panelWash: 'rgba(197,160,89,0.03)',
        }
      : {
          bgFill: '#000000',
          inkMain: 'rgba(220,227,238,0.09)',
          inkDeep: 'rgba(0,0,0,0)',
          inkSoft: 'rgba(197,160,89,0.08)',
          bronze: 'rgba(197,160,89,0.28)',
          bronzeDark: 'rgba(140,111,56,0.16)',
          cinnabar: 'rgba(201,59,43,0.42)',
          cinnabarText: '#140806',
          yangBevel: 'rgba(214,179,108,0.36)',
          yinBevel: 'rgba(210,220,232,0.24)',
          parallaxGhost: 'rgba(255,255,255,0.04)',
          hairline: 'rgba(197,160,89,0.10)',
          panelWash: 'rgba(0,0,0,0)',
        };
  }
  return isInner
    ? {
        bgFill: null,
        mistFill: 'rgba(10,12,16,0.22)',
        inkMain: '#DCE3EE',
        inkDeep: '#9AA6B8',
        inkSoft: 'rgba(154,166,184,0.82)',
        bronze: '#C5A059',
        bronzeDark: '#8C6F38',
        cinnabar: '#C93B2B',
        cinnabarText: '#F2EFEA',
        yangBevel: '#DFC180',
        yinBevel: '#DCE3EE',
        parallaxGhost: 'rgba(154,166,184,0.26)',
        hairline: 'rgba(197,160,89,0.48)',
        panelWash: 'rgba(220,227,238,0.04)',
      }
    : {
        bgFill: null,
        mistFill: 'rgba(236,239,243,0.10)',
        inkMain: '#161A22',
        inkDeep: '#2A303C',
        inkSoft: 'rgba(22,26,34,0.74)',
        bronze: '#C5A059',
        bronzeDark: '#8C6F38',
        cinnabar: '#C93B2B',
        cinnabarText: '#F7F4EE',
        yangBevel: '#D5B26B',
        yinBevel: '#AEB8C7',
        parallaxGhost: 'rgba(22,26,34,0.18)',
        hairline: 'rgba(140,111,56,0.52)',
        panelWash: 'rgba(22,26,34,0.04)',
      };
}

function createCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w));
  canvas.height = Math.max(1, Math.round(h));
  return canvas;
}

function initChannelBackdrop(ctx, w, h, pal, channel, insetPathFn) {
  ctx.clearRect(0, 0, w, h);
  if (channel === 'bump' || channel === 'emissive') {
    ctx.fillStyle = pal.bgFill;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  ctx.save();
  if (insetPathFn) {
    insetPathFn(ctx);
    ctx.fillStyle = pal.mistFill;
    ctx.fill();
  } else {
    ctx.fillStyle = pal.mistFill;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

function drawVerticalText(ctx, text, cx, startY, stepY, font, fillStyle) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cx, startY + i * stepY);
  }
  ctx.restore();
}

function drawTrackedText(ctx, text, cx, cy, tracking, font, fillStyle) {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = fillStyle;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const chars = Array.from(text);
  let totalW = 0;
  const widths = chars.map((ch) => {
    const m = ctx.measureText(ch).width;
    totalW += m;
    return m;
  });
  totalW += tracking * Math.max(0, chars.length - 1);
  let cursor = cx - totalW * 0.5;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, cy);
    cursor += widths[i] + tracking;
  }
  ctx.restore();
}

function drawCinnabarSeal(ctx, text, cx, cy, size, pal, channel, relief = true) {
  const half = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  if (relief) {
    ctx.fillStyle = pal.cinnabar;
    ctx.fillRect(-half, -half, size, size);
    ctx.strokeStyle = channel === 'bump' ? '#2A2A2A' : pal.cinnabarText;
    ctx.lineWidth = Math.max(1.2, size * 0.045);
    ctx.strokeRect(-half + size * 0.08, -half + size * 0.08, size * 0.84, size * 0.84);
    ctx.fillStyle = pal.cinnabarText;
  } else {
    ctx.strokeStyle = pal.cinnabar;
    ctx.lineWidth = Math.max(1.8, size * 0.065);
    ctx.strokeRect(-half, -half, size, size);
    ctx.lineWidth = Math.max(0.8, size * 0.025);
    ctx.strokeRect(-half + size * 0.09, -half + size * 0.09, size * 0.82, size * 0.82);
    ctx.fillStyle = pal.cinnabar;
  }
  const chars = Array.from(text);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (chars.length === 1) {
    ctx.font = `700 ${Math.round(size * 0.58)}px ${FONT_ZH}`;
    ctx.fillText(chars[0], 0, size * 0.03);
  } else if (chars.length === 2) {
    ctx.font = `700 ${Math.round(size * 0.36)}px ${FONT_ZH}`;
    ctx.fillText(chars[0], 0, -size * 0.19);
    ctx.fillText(chars[1], 0, size * 0.21);
  } else {
    ctx.font = `700 ${Math.round(size * 0.30)}px ${FONT_ZH}`;
    ctx.fillText(text, 0, size * 0.02);
  }
  ctx.restore();
}

function drawCornerBrackets(ctx, x, y, w, h, len, color, lw) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.moveTo(x, y + len); ctx.lineTo(x, y); ctx.lineTo(x + len, y);
  ctx.moveTo(x + w - len, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + len);
  ctx.moveTo(x + w, y + h - len); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w - len, y + h);
  ctx.moveTo(x + len, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + h - len);
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// 三、牌组 1 渲染器：十二辟卦 · 琉璃玉简碑 (640 × 1140)
// ============================================================================

const BIGUA_CONSTELLATIONS = [
  // 12 authentic 28-mansion inspired asterisms mapped to Sovereign Hexagrams 0..11
  { name: '角亢', stars: [[-0.55,-0.32,1.2],[-0.15,-0.52,1.0],[0.38,-0.28,1.1],[0.52,0.22,0.9],[0.08,0.48,1.0],[-0.38,0.24,0.8]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[1,4]] },
  { name: '氐房', stars: [[-0.62,0.18,1.0],[-0.26,-0.16,1.1],[0.12,-0.38,1.2],[0.54,-0.12,1.0],[0.38,0.34,0.9],[-0.08,0.28,0.9]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[1,5]] },
  { name: '心尾', stars: [[-0.58,-0.46,0.9],[-0.28,-0.20,1.0],[0.00,0.06,1.35],[0.32,0.26,1.0],[0.58,0.42,0.9],[0.42,0.56,0.8],[0.16,0.52,0.85]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6]] },
  { name: '箕斗', stars: [[-0.52,-0.36,1.0],[-0.14,-0.44,1.1],[-0.02,-0.02,1.0],[-0.42,0.08,0.9],[0.26,0.18,1.1],[0.58,0.44,1.2],[0.16,0.52,0.9]], lines: [[0,1],[1,2],[2,3],[3,0],[2,4],[4,5],[4,6]] },
  { name: '牛女', stars: [[-0.48,-0.48,0.9],[-0.04,-0.26,1.25],[0.42,-0.40,1.0],[0.00,0.18,1.0],[0.36,0.46,0.9],[-0.42,0.34,0.85]], lines: [[0,1],[1,2],[1,3],[3,4],[3,5]] },
  { name: '虚危', stars: [[-0.56,-0.22,1.0],[-0.16,-0.42,1.15],[0.22,-0.26,1.1],[0.58,-0.44,0.9],[0.40,0.24,1.0],[-0.06,0.42,1.1],[-0.46,0.28,0.9]], lines: [[0,1],[1,2],[2,3],[2,4],[4,5],[5,6],[6,0]] },
  { name: '室壁', stars: [[-0.42,-0.44,1.2],[0.42,-0.44,1.15],[0.44,0.38,1.15],[-0.42,0.38,1.1],[0.02,-0.04,0.85],[0.00,-0.58,0.8]], lines: [[0,1],[1,2],[2,3],[3,0],[0,4],[2,4],[1,5]] },
  { name: '奎娄', stars: [[-0.60,-0.30,1.0],[-0.34,-0.02,1.1],[-0.10,-0.38,0.9],[0.16,-0.06,1.2],[0.42,0.22,1.0],[0.12,0.46,0.9],[-0.26,0.36,0.95]], lines: [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,1]] },
  { name: '胃昴', stars: [[-0.44,-0.32,1.1],[0.02,-0.50,1.0],[0.38,-0.16,1.2],[0.14,0.08,1.0],[-0.18,0.14,0.95],[0.42,0.40,0.9],[-0.38,0.48,0.85]], lines: [[0,1],[1,2],[2,3],[3,4],[4,0],[3,5],[4,6]] },
  { name: '毕参', stars: [[-0.50,-0.42,1.15],[0.46,-0.38,1.25],[-0.18,0.00,1.1],[0.00,-0.03,1.2],[0.18,-0.06,1.1],[-0.44,0.46,1.1],[0.44,0.42,1.25]], lines: [[0,2],[1,4],[2,3],[3,4],[2,5],[4,6],[0,1],[5,6]] },
  { name: '井鬼', stars: [[-0.42,-0.50,1.0],[0.36,-0.46,1.05],[-0.24,-0.08,1.1],[0.22,-0.04,1.15],[-0.38,0.38,0.95],[0.38,0.40,1.0],[0.00,0.18,0.9]], lines: [[0,2],[2,4],[1,3],[3,5],[2,3],[2,6],[3,6]] },
  { name: '柳星', stars: [[-0.60,-0.18,1.0],[-0.32,-0.44,1.1],[0.04,-0.28,1.25],[0.34,0.06,1.05],[0.56,0.38,0.95],[-0.12,0.28,0.9],[-0.44,0.42,0.85]], lines: [[0,1],[1,2],[2,3],[3,4],[2,5],[5,6]] },
];

function traceMandorlaPath(c, cx, cy, rx, ry) {
  c.beginPath();
  c.moveTo(cx, cy - ry);
  c.bezierCurveTo(cx + rx * 1.18, cy - ry * 0.44, cx + rx * 1.18, cy + ry * 0.44, cx, cy + ry);
  c.bezierCurveTo(cx - rx * 1.18, cy + ry * 0.44, cx - rx * 1.18, cy - ry * 0.44, cx, cy - ry);
  c.closePath();
}

function renderBiguaChannel(ctx, card, realm, channel, w, h) {
  const pal = getPalette(realm, channel);
  const { meta } = card;
  const cx = w * 0.5;
  const padX = 36;
  const padY = 36;

  initChannelBackdrop(ctx, w, h, pal, channel, (c) => {
    c.beginPath();
    c.rect(padX - 10, padY - 10, w - (padX - 10) * 2, h - (padY - 10) * 2);
  });

  // Outer mechanical frame & vernier side ticks
  ctx.save();
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.8;
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1.0;
  ctx.strokeRect(padX + 10, padY + 10, w - (padX + 10) * 2, h - (padY + 10) * 2);
  drawCornerBrackets(ctx, padX - 6, padY - 6, w - (padX - 6) * 2, h - (padY - 6) * 2, 24, pal.inkMain, 2.2);

  ctx.strokeStyle = pal.bronzeDark;
  ctx.lineWidth = 1;
  for (let y = 148; y <= h - 148; y += 22) {
    const isMajor = (y - 148) % 110 === 0;
    const len = isMajor ? 10 : 5;
    ctx.beginPath();
    ctx.moveTo(padX + 10, y); ctx.lineTo(padX + 10 + len, y);
    ctx.moveTo(w - padX - 10, y); ctx.lineTo(w - padX - 10 - len, y);
    ctx.stroke();
  }
  ctx.restore();

  // Header serial & 36-tick brass ruler
  const headerY = 86;
  ctx.save();
  drawTrackedText(ctx, `NO. ${meta.roman}`, cx, headerY - 6, 6, `600 24px ${FONT_EN}`, pal.inkMain);
  drawTrackedText(ctx, 'SOVEREIGN ASTROLABE TABLET', cx, headerY + 24, 3.0, `500 10.5px ${FONT_EN}`, pal.bronzeDark);

  const rulerY = 138;
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(82, rulerY); ctx.lineTo(w - 82, rulerY);
  ctx.stroke();
  const ticks = 36;
  const span = w - 164;
  for (let t = 0; t <= ticks; t++) {
    const tx = 82 + (span * t) / ticks;
    const major = t % 6 === 0;
    const mid = t % 3 === 0;
    const th = major ? 10 : mid ? 6 : 3.5;
    ctx.strokeStyle = major ? pal.inkMain : pal.bronzeDark;
    ctx.lineWidth = major ? 1.4 : 0.9;
    ctx.beginPath();
    ctx.moveTo(tx, rulerY - th * 0.5);
    ctx.lineTo(tx, rulerY + th * 0.5);
    ctx.stroke();
  }
  ctx.restore();

  // Center C-Spot: Mechanical Pointed-Oval Mandorla (Astral 28-Mansion Star Chart + Compact Hexagram)
  const mandCy = 442;
  const mandRx = 166;
  const mandRy = 262;
  const constellation = BIGUA_CONSTELLATIONS[(card.index || 0) % BIGUA_CONSTELLATIONS.length];

  // Radial sunburst calibration lines behind the mandorla
  ctx.save();
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 0.85;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const isCard = i % 6 === 0;
    const r0 = isCard ? 196 : 206;
    const r1 = isCard ? 236 : 222;
    ctx.globalAlpha = isCard ? 0.52 : 0.24;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0 * 0.88, mandCy + Math.sin(a) * r0 * 1.12);
    ctx.lineTo(cx + Math.cos(a) * r1 * 0.88, mandCy + Math.sin(a) * r1 * 1.12);
    ctx.stroke();
  }
  ctx.restore();

  // Outer brass mechanical mandorla rings
  ctx.save();
  traceMandorlaPath(ctx, cx, mandCy, mandRx + 14, mandRy + 16);
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1.0;
  ctx.setLineDash([4, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Mandorla interior wash + double engraved rim
  traceMandorlaPath(ctx, cx, mandCy, mandRx, mandRy);
  if (channel === 'bump') {
    ctx.fillStyle = '#383838';
  } else if (channel === 'emissive') {
    ctx.fillStyle = 'rgba(18, 22, 34, 0.28)';
  } else {
    const mg = ctx.createRadialGradient(cx, mandCy - 52, 18, cx, mandCy, mandRy);
    if (realm === 'inner') {
      mg.addColorStop(0.0, 'rgba(30, 44, 72, 0.88)');
      mg.addColorStop(0.58, 'rgba(12, 18, 30, 0.94)');
      mg.addColorStop(1.0, 'rgba(6, 9, 16, 0.98)');
    } else {
      mg.addColorStop(0.0, 'rgba(248, 245, 236, 0.92)');
      mg.addColorStop(0.65, 'rgba(232, 226, 214, 0.94)');
      mg.addColorStop(1.0, 'rgba(208, 198, 180, 0.96)');
    }
    ctx.fillStyle = mg;
  }
  ctx.fill();

  ctx.save();
  traceMandorlaPath(ctx, cx, mandCy, mandRx, mandRy);
  ctx.clip();

  // Upper 58%: Astrolabe declination rings & 28-Mansion constellation map
  const starCy = 368;
  ctx.strokeStyle = channel === 'bump' ? '#9a9a9a' : pal.hairline;
  ctx.lineWidth = 1.0;
  ctx.beginPath(); ctx.arc(cx, starCy, 118, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([4, 6]);
  ctx.beginPath(); ctx.arc(cx, starCy, 82, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(cx, starCy - 134); ctx.lineTo(cx, starCy + 134);
  ctx.moveTo(cx - 134, starCy); ctx.lineTo(cx + 134, starCy);
  ctx.stroke();

  // Constellation edges
  const starColor = channel === 'bump' ? '#F0F0F0' : (channel === 'emissive' ? pal.yangBevel : pal.inkMain);
  const lineColor = channel === 'bump' ? '#D6D6D6' : pal.bronze;
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = channel === 'emissive' ? 2.4 : 1.9;
  for (const [a, b] of constellation.lines) {
    const sa = constellation.stars[a];
    const sb = constellation.stars[b];
    ctx.beginPath();
    ctx.moveTo(cx + sa[0] * 98, starCy + sa[1] * 98);
    ctx.lineTo(cx + sb[0] * 98, starCy + sb[1] * 98);
    ctx.stroke();
  }
  // Constellation star nodes (multi-magnitude + 4-point diamond flare)
  for (const [sx, sy, mag] of constellation.stars) {
    const px = cx + sx * 98;
    const py = starCy + sy * 98;
    const r = 4.2 * mag;
    if (channel !== 'bump') {
      const glow = ctx.createRadialGradient(px, py, 0, px, py, r * 3.2);
      glow.addColorStop(0, realm === 'inner' || channel === 'emissive' ? 'rgba(232,202,137,0.68)' : 'rgba(138,98,34,0.34)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(px, py, r * 3.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = starColor;
    ctx.beginPath(); ctx.arc(px, py, r, 0, Math.PI * 2); ctx.fill();
    if (mag >= 1.1) {
      const fl = r * 2.4;
      ctx.strokeStyle = starColor;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px - fl, py); ctx.lineTo(px + fl, py);
      ctx.moveTo(px, py - fl); ctx.lineTo(px, py + fl);
      ctx.stroke();
    }
  }

  // Mansion micro label above hexagram
  drawTrackedText(ctx, `${constellation.name} · 宿`, cx, 496, 3.0, `500 13px ${FONT_ZH}`, pal.bronze);

  // Mid diamond hairline inside mandorla
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - 102, 524); ctx.lineTo(cx - 10, 524);
  ctx.moveTo(cx + 10, 524); ctx.lineTo(cx + 102, 524);
  ctx.stroke();
  ctx.save();
  ctx.translate(cx, 524); ctx.rotate(Math.PI * 0.25);
  ctx.fillStyle = pal.bronze; ctx.fillRect(-3.5, -3.5, 7, 7);
  ctx.restore();

  // Lower 34%: Compact diamond-chamfered mechanical 6-line hexagram bars inside mandorla
  const yaoWidth = 148;
  const yaoX = cx - yaoWidth * 0.5;
  const yaoHeight = 11;
  const yaoGap = 9;
  const yaoPitch = yaoHeight + yaoGap;
  const yaoBottomY = 648;
  const yinSplitGap = 24;

  const drawMiniBar = (bx, by, bw, bh, isYang) => {
    const cut = 3;
    ctx.beginPath();
    ctx.moveTo(bx + cut, by); ctx.lineTo(bx + bw - cut, by);
    ctx.lineTo(bx + bw, by + bh * 0.5);
    ctx.lineTo(bx + bw - cut, by + bh); ctx.lineTo(bx + cut, by + bh);
    ctx.lineTo(bx, by + bh * 0.5); ctx.closePath();
    if (channel === 'bump') {
      ctx.fillStyle = isYang ? '#EFEFEF' : '#C8C8C8';
      ctx.fill();
    } else if (channel === 'emissive') {
      ctx.fillStyle = isYang ? pal.yangBevel : 'rgba(180,196,216,0.45)';
      ctx.fill();
    } else {
      ctx.fillStyle = isYang ? pal.bronze : pal.inkSoft;
      ctx.fill();
      ctx.strokeStyle = pal.inkMain;
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  };
  for (let i = 0; i < 6; i++) {
    const isYang = meta.bits[i] === 1;
    const by = yaoBottomY - i * yaoPitch;
    if (isYang) {
      drawMiniBar(yaoX, by, yaoWidth, yaoHeight, true);
    } else {
      const segW = (yaoWidth - yinSplitGap) * 0.5;
      drawMiniBar(yaoX, by, segW, yaoHeight, false);
      drawMiniBar(yaoX + segW + yinSplitGap, by, segW, yaoHeight, false);
    }
  }
  ctx.restore(); // end mandorla clip

  // Double rim stroke over clip edge
  traceMandorlaPath(ctx, cx, mandCy, mandRx, mandRy);
  ctx.strokeStyle = channel === 'bump' ? '#FFFFFF' : pal.bronze;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  traceMandorlaPath(ctx, cx, mandCy, mandRx - 8, mandRy - 10);
  ctx.strokeStyle = pal.inkMain;
  ctx.lineWidth = 1.0;
  ctx.stroke();
  // Apex cardinal finials
  for (const sgn of [-1, 1]) {
    ctx.save();
    ctx.translate(cx, mandCy + sgn * (mandRy + 2));
    ctx.rotate(Math.PI * 0.25);
    ctx.fillStyle = channel === 'bump' ? '#FFFFFF' : pal.bronze;
    ctx.fillRect(-5, -5, 10, 10);
    ctx.restore();
  }
  ctx.restore();

  // Flanking mechanical annotations & cinnabar seal
  ctx.save();
  const leftNote = `${meta.upperTrigram}上${meta.lowerTrigram}下`;
  drawVerticalText(ctx, leftNote, 84, 338, 28, `500 20px ${FONT_ZH}`, pal.inkSoft);
  drawVerticalText(ctx, meta.phaseLabel, w - 84, 338, 28, `500 20px ${FONT_ZH}`, pal.bronze);
  ctx.font = `400 30px ${FONT_ZH}`;
  ctx.fillStyle = pal.bronzeDark;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(card.symbolCode, 84, 650);
  drawCinnabarSeal(ctx, meta.sealChar, w - 84, 650, 40, pal, channel, true);
  ctx.restore();

  // Bottom Main Title Plate (large hexagram name relocated here!)
  const divY = 740;
  ctx.save();
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(82, divY); ctx.lineTo(cx - 16, divY);
  ctx.moveTo(cx + 16, divY); ctx.lineTo(w - 82, divY);
  ctx.stroke();
  ctx.translate(cx, divY); ctx.rotate(Math.PI * 0.25);
  ctx.strokeRect(-5, -5, 10, 10);
  ctx.restore();

  const titleChars = Array.from(card.title);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const titleFont = titleChars.length === 1
    ? `500 124px ${FONT_ZH}`
    : (titleChars.length <= 3 ? `500 84px ${FONT_ZH}` : `500 64px ${FONT_ZH}`);
  ctx.font = titleFont;
  ctx.fillStyle = pal.parallaxGhost;
  ctx.fillText(card.title, cx + 2.5, 836 + 2.5);
  ctx.fillStyle = channel === 'bump' ? '#F0F0F0' : pal.inkMain;
  ctx.fillText(card.title, cx, 836);
  // Subtle framing ticks flanking bottom title
  drawCornerBrackets(ctx, 96, 766, w - 192, 134, 14, pal.hairline, 1.2);
  ctx.restore();

  // Solar term & YANG/YIN% vernier bar
  const scaleTop = 930;
  const barX = 84;
  const barW = w - 168;
  const barY = scaleTop + 42;
  const barH = 12;

  ctx.save();
  ctx.font = `500 20px ${FONT_ZH}`;
  ctx.fillStyle = pal.inkMain;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(meta.solarTerm, barX, scaleTop + 18);

  ctx.font = `600 14px ${FONT_EN}`;
  ctx.fillStyle = pal.bronze;
  ctx.textAlign = 'right';
  ctx.fillText(`YANG ${meta.yangPercent.toFixed(1)}% / YIN ${meta.yinPercent.toFixed(1)}%`, barX + barW, scaleTop + 18);

  ctx.strokeStyle = pal.bronzeDark;
  ctx.lineWidth = 1.2;
  ctx.strokeRect(barX, barY, barW, barH);

  const yangFillW = (barW * meta.yangPercent) / 100;
  if (yangFillW > 0.5) {
    ctx.fillStyle = channel === 'bump' ? '#D6D6D6' : pal.bronze;
    ctx.fillRect(barX + 2, barY + 2, Math.max(0, yangFillW - 4), barH - 4);
  }
  for (let s = 0; s <= 12; s++) {
    const sx = barX + (barW * s) / 12;
    const isMajor = s % 2 === 0;
    ctx.strokeStyle = isMajor ? pal.inkMain : pal.bronzeDark;
    ctx.lineWidth = isMajor ? 1.3 : 0.9;
    ctx.beginPath();
    ctx.moveTo(sx, barY + barH);
    ctx.lineTo(sx, barY + barH + (isMajor ? 11 : 6));
    ctx.stroke();
  }
  drawTrackedText(ctx, card.latinTag, cx, h - 72, 3.2, `500 13px ${FONT_EN}`, pal.inkSoft);
  ctx.restore();
}

// ============================================================================
// 四、牌组 2 渲染器：十二地支星官碑 (720 × 1120)
// ============================================================================

function renderXingguanChannel(ctx, card, realm, channel, w, h) {
  const pal = getPalette(realm, channel);
  const { meta } = card;
  const padX = 34;
  const padY = 34;

  initChannelBackdrop(ctx, w, h, pal, channel, (c) => {
    c.beginPath();
    c.rect(padX - 8, padY - 8, w - (padX - 8) * 2, h - (padY - 8) * 2);
  });

  ctx.save();
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1.0;
  ctx.strokeRect(padX + 12, padY + 12, w - (padX + 12) * 2, h - (padY + 12) * 2);
  drawCornerBrackets(ctx, padX - 5, padY - 5, w - (padX - 5) * 2, h - (padY - 5) * 2, 26, pal.inkMain, 2.2);
  ctx.restore();

  ctx.save();
  drawTrackedText(ctx, `ECL ${meta.eclipticStart}° — ${meta.eclipticEnd}° · SECTOR ${meta.roman}`, w * 0.5, 82, 3.2, `600 13px ${FONT_EN}`, pal.bronze);
  ctx.font = `500 66px ${FONT_ZH}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.parallaxGhost;
  ctx.fillText(card.title, w * 0.5 + 2.5, 148 + 2.5);
  ctx.fillStyle = pal.inkMain;
  ctx.fillText(card.title, w * 0.5, 148);

  const mansionText = `${meta.beast} · ${meta.mansions.join(' ')}宿`;
  drawTrackedText(ctx, mansionText, w * 0.5, 206, 4, `500 21px ${FONT_ZH}`, pal.inkSoft);

  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(88, 240); ctx.lineTo(w - 88, 240); ctx.stroke();
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 0.8;
  ctx.beginPath(); ctx.moveTo(88, 246); ctx.lineTo(w - 88, 246); ctx.stroke();
  ctx.restore();

  const vernierTop = 276;
  const vernierBot = 860;
  const vernierH = vernierBot - vernierTop;
  const leftScaleX = 68;
  const rightScaleX = w - 68;

  ctx.save();
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(leftScaleX, vernierTop); ctx.lineTo(leftScaleX, vernierBot);
  ctx.moveTo(rightScaleX, vernierTop); ctx.lineTo(rightScaleX, vernierBot);
  ctx.stroke();

  for (let deg = 0; deg <= 30; deg++) {
    const ty = vernierTop + (vernierH * deg) / 30;
    const isTen = deg % 10 === 0;
    const isFive = deg % 5 === 0;
    const len = isTen ? 20 : isFive ? 13 : 7;

    ctx.strokeStyle = isTen ? pal.inkMain : isFive ? pal.bronze : pal.bronzeDark;
    ctx.lineWidth = isTen ? 1.5 : isFive ? 1.1 : 0.8;
    ctx.beginPath();
    ctx.moveTo(leftScaleX, ty); ctx.lineTo(leftScaleX + len, ty);
    ctx.moveTo(rightScaleX, ty); ctx.lineTo(rightScaleX - len, ty);
    ctx.stroke();

    if (isTen) {
      const eclDeg = meta.eclipticStart + deg;
      ctx.font = `600 11px ${FONT_EN}`;
      ctx.fillStyle = pal.inkSoft;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${deg.toString().padStart(2, '0')}°`, leftScaleX + 24, ty);
      ctx.textAlign = 'right';
      ctx.fillText(`${eclDeg}°`, rightScaleX - 24, ty);
    }
  }

  const subStartY = vernierTop + vernierH * 0.35;
  const subEndY = vernierTop + vernierH * 0.65;
  ctx.strokeStyle = pal.inkMain;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftScaleX - 10, subStartY); ctx.lineTo(leftScaleX - 10, subEndY);
  ctx.moveTo(rightScaleX + 10, subStartY); ctx.lineTo(rightScaleX + 10, subEndY);
  ctx.stroke();
  for (let k = 0; k <= 10; k++) {
    const ky = subStartY + ((subEndY - subStartY) * k) / 10;
    const kl = k % 5 === 0 ? 9 : 5;
    ctx.beginPath();
    ctx.moveTo(leftScaleX - 10, ky); ctx.lineTo(leftScaleX - 10 + kl, ky);
    ctx.moveTo(rightScaleX + 10, ky); ctx.lineTo(rightScaleX + 10 - kl, ky);
    ctx.stroke();
  }
  ctx.restore();

  const cx = w * 0.5;
  const cy = 566;
  const chartR = 236;

  ctx.save();
  ctx.fillStyle = pal.panelWash;
  ctx.beginPath(); ctx.arc(cx, cy, chartR, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.arc(cx, cy, chartR, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = pal.hairline; ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(cx, cy, chartR * 0.68, 0, Math.PI * 2);
  ctx.arc(cx, cy, chartR * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  ctx.setLineDash([5, 6]);
  ctx.strokeStyle = pal.hairline;
  ctx.beginPath();
  ctx.moveTo(cx - chartR, cy); ctx.lineTo(cx + chartR, cy);
  ctx.moveTo(cx, cy - chartR); ctx.lineTo(cx, cy + chartR);
  ctx.stroke();
  ctx.setLineDash([]);

  const arcPivotY = cy + 360;
  const arcRadius = 430;
  const halfAngle = (15 * Math.PI) / 180;
  const baseAngle = -Math.PI * 0.5;

  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, chartR - 2, 0, Math.PI * 2); ctx.clip();
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, arcPivotY, arcRadius, baseAngle - halfAngle * 1.15, baseAngle + halfAngle * 1.15); ctx.stroke();
  ctx.strokeStyle = pal.hairline; ctx.lineWidth = 1.0;
  ctx.beginPath(); ctx.arc(cx, arcPivotY, arcRadius + 16, baseAngle - halfAngle * 1.15, baseAngle + halfAngle * 1.15); ctx.stroke();

  for (let d = -15; d <= 15; d++) {
    const a = baseAngle + (d * Math.PI) / 180;
    const isMajor = d % 5 === 0;
    const r0 = arcRadius;
    const r1 = arcRadius + (isMajor ? 16 : 8);
    ctx.strokeStyle = isMajor ? pal.inkMain : pal.bronzeDark;
    ctx.lineWidth = isMajor ? 1.3 : 0.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, arcPivotY + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, arcPivotY + Math.sin(a) * r1);
    ctx.stroke();
    if (d % 10 === 0) {
      ctx.strokeStyle = pal.hairline; ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (arcRadius - 280), arcPivotY + Math.sin(a) * (arcRadius - 280));
      ctx.lineTo(cx + Math.cos(a) * (arcRadius + 180), arcPivotY + Math.sin(a) * (arcRadius + 180));
      ctx.stroke();
    }
  }
  ctx.restore();

  const starScale = chartR * 0.72;
  const pts = meta.stars.map((s) => ({ ...s, px: cx + s.x * starScale, py: cy + s.y * starScale }));

  ctx.save();
  ctx.strokeStyle = pal.parallaxGhost; ctx.lineWidth = 2.0;
  for (const [aIdx, bIdx] of meta.edges) {
    const a = pts[aIdx]; const b = pts[bIdx];
    if (!a || !b) continue;
    ctx.beginPath(); ctx.moveTo(a.px + 3, a.py + 3.5); ctx.lineTo(b.px + 3, b.py + 3.5); ctx.stroke();
  }
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 2.0;
  for (const [aIdx, bIdx] of meta.edges) {
    const a = pts[aIdx]; const b = pts[bIdx];
    if (!a || !b) continue;
    ctx.beginPath(); ctx.moveTo(a.px, a.py); ctx.lineTo(b.px, b.py); ctx.stroke();
  }
  ctx.restore();

  for (const p of pts) {
    const r = 3.2 + (p.mag || 0.9) * 3.2;
    ctx.save();
    if (p.primary) {
      ctx.strokeStyle = p.cinnabar ? pal.cinnabar : pal.bronze;
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(p.px, p.py, r + 8, 0, Math.PI * 2); ctx.stroke();
      const ray = r + 15;
      ctx.beginPath();
      ctx.moveTo(p.px - ray, p.py); ctx.lineTo(p.px - r - 2, p.py);
      ctx.moveTo(p.px + r + 2, p.py); ctx.lineTo(p.px + ray, p.py);
      ctx.moveTo(p.px, p.py - ray); ctx.lineTo(p.px, p.py - r - 2);
      ctx.moveTo(p.px, p.py + r + 2); ctx.lineTo(p.px, p.py + ray);
      ctx.stroke();
    } else {
      ctx.strokeStyle = pal.hairline; ctx.lineWidth = 1.0;
      ctx.beginPath(); ctx.arc(p.px, p.py, r + 3.5, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.fillStyle = p.cinnabar ? pal.cinnabar : pal.inkMain;
    ctx.beginPath(); ctx.arc(p.px, p.py, r * 0.72, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = channel === 'bump' ? '#FFFFFF' : (p.primary ? pal.yangBevel : pal.yinBevel);
    ctx.beginPath(); ctx.arc(p.px - r * 0.18, p.py - r * 0.18, Math.max(1.2, r * 0.24), 0, Math.PI * 2); ctx.fill();
    if (p.name) {
      ctx.font = `500 15px ${FONT_ZH}`;
      ctx.fillStyle = p.cinnabar ? pal.cinnabar : pal.inkMain;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(p.name, p.px + r + 10, p.py - 8);
    }
    ctx.restore();
  }
  ctx.restore();

  const footY = 918;
  ctx.save();
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(84, footY - 22); ctx.lineTo(w - 84, footY - 22); ctx.stroke();
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = `500 22px ${FONT_ZH}`; ctx.fillStyle = pal.inkMain;
  ctx.fillText(`${card.direction} · ${card.element}`, 90, footY + 14);
  ctx.font = `400 18px ${FONT_ZH}`; ctx.fillStyle = pal.inkSoft;
  ctx.fillText(card.seasonOrTime, 90, footY + 52);
  ctx.font = `600 12px ${FONT_EN}`; ctx.fillStyle = pal.bronzeDark;
  ctx.fillText(card.latinTag, 90, footY + 90);
  drawCinnabarSeal(ctx, meta.beastSeal, w - 122, footY + 46, 62, pal, channel, true);
  ctx.restore();
}

// ============================================================================
// 五、牌组 3 渲染器：奇门八门玄鉴 (800 × 1104)
// ============================================================================

function buildOctagonPoints(cx, cy, rx, ry, cutRatio = 0.27) {
  const cutX = rx * 2 * cutRatio;
  const cutY = ry * 2 * cutRatio;
  const x0 = cx - rx, x1 = cx + rx, y0 = cy - ry, y1 = cy + ry;
  return [
    { x: x0 + cutX, y: y0 }, { x: x1 - cutX, y: y0 },
    { x: x1, y: y0 + cutY }, { x: x1, y: y1 - cutY },
    { x: x1 - cutX, y: y1 }, { x: x0 + cutX, y: y1 },
    { x: x0, y: y1 - cutY }, { x: x0, y: y0 + cutY },
  ];
}

function tracePolygon(ctx, pts) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[i].x, pts[i].y);
    else ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function drawOctagonHuiwen(ctx, outerPts, innerPts, color, lw) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  const lerpPt = (p, q, t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
  for (let i = 0; i < outerPts.length; i++) {
    const a0 = outerPts[i], b0 = outerPts[(i + 1) % outerPts.length];
    const a1 = innerPts[i], b1 = innerPts[(i + 1) % innerPts.length];
    const edgeLen = Math.hypot(b0.x - a0.x, b0.y - a0.y);
    const units = Math.max(4, Math.floor(edgeLen / 30));
    for (let u = 0; u < units; u++) {
      const t0 = u / units, t1 = (u + 1) / units, tm = (t0 + t1) * 0.5;
      const oStart = lerpPt(a0, b0, t0 + 0.08 / units);
      const oEnd = lerpPt(a0, b0, t1 - 0.08 / units);
      const iStart = lerpPt(a1, b1, t0 + 0.08 / units);
      const iEnd = lerpPt(a1, b1, t1 - 0.08 / units);
      const oMid = lerpPt(a0, b0, tm);
      const iMid = lerpPt(a1, b1, tm);

      const p1 = lerpPt(oStart, iStart, 0.22);
      const p2 = lerpPt(oEnd, iEnd, 0.22);
      const p3 = lerpPt(oEnd, iEnd, 0.78);
      const p4 = lerpPt(oMid, iMid, 0.78);
      const p5 = lerpPt(oMid, iMid, 0.45);
      const p6 = lerpPt(oStart, iStart, 0.45);
      const p7 = lerpPt(oStart, iStart, 0.78);

      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.lineTo(p3.x, p3.y);
      ctx.lineTo(p4.x, p4.y); ctx.lineTo(p5.x, p5.y); ctx.lineTo(p6.x, p6.y); ctx.lineTo(p7.x, p7.y);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function renderQimenChannel(ctx, card, realm, channel, w, h) {
  const pal = getPalette(realm, channel);
  const { meta } = card;
  const cx = w * 0.5;
  const cy = h * 0.5;

  const outerOct = buildOctagonPoints(cx, cy, w * 0.465, h * 0.468, 0.23);
  const midOct = buildOctagonPoints(cx, cy, w * 0.432, h * 0.440, 0.23);
  const innerOct = buildOctagonPoints(cx, cy, w * 0.415, h * 0.425, 0.23);

  initChannelBackdrop(ctx, w, h, pal, channel, (c) => { tracePolygon(c, outerOct); });

  ctx.save();
  tracePolygon(ctx, outerOct); ctx.strokeStyle = pal.inkMain; ctx.lineWidth = 2.4; ctx.stroke();
  drawOctagonHuiwen(ctx, outerOct, midOct, pal.bronze, 1.15);
  tracePolygon(ctx, midOct); ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.6; ctx.stroke();
  tracePolygon(ctx, innerOct); ctx.strokeStyle = pal.hairline; ctx.lineWidth = 1.0; ctx.stroke();
  ctx.restore();

  ctx.save();
  drawTrackedText(ctx, `QIMEN MIRROR · ${meta.roman}`, cx, 118, 3.6, `600 13px ${FONT_EN}`, pal.bronze);
  drawTrackedText(ctx, meta.isDeity ? '四 镇 神 枢' : `八 门 · ${meta.category}`, cx, 152, 4, `500 20px ${FONT_ZH}`, pal.inkSoft);
  ctx.restore();

  const compY = 486;
  const rOuter = 264, rTickIn = 244, rPalaceOut = 236, rPalaceIn = 166, rInner = 112, rHub = 34;
  const PALACES = [
    { label: '离九', trigram: '☲', angleDeg: 0 },
    { label: '坤二', trigram: '☷', angleDeg: 45 },
    { label: '兑七', trigram: '☱', angleDeg: 90 },
    { label: '乾六', trigram: '☰', angleDeg: 135 },
    { label: '坎一', trigram: '☵', angleDeg: 180 },
    { label: '艮八', trigram: '☶', angleDeg: 225 },
    { label: '震三', trigram: '☳', angleDeg: 270 },
    { label: '巽四', trigram: '☴', angleDeg: 315 },
  ];

  ctx.save();
  ctx.fillStyle = pal.panelWash;
  ctx.beginPath(); ctx.arc(cx, compY, rOuter, 0, Math.PI * 2); ctx.fill();

  for (const rs of [
    { r: rOuter, c: pal.bronze, lw: 2.0 }, { r: rTickIn, c: pal.hairline, lw: 1.0 },
    { r: rPalaceOut, c: pal.bronze, lw: 1.4 }, { r: rPalaceIn, c: pal.bronze, lw: 1.5 },
    { r: rInner, c: pal.hairline, lw: 1.0 }, { r: rInner - 14, c: pal.bronzeDark, lw: 0.9 },
  ]) {
    ctx.strokeStyle = rs.c; ctx.lineWidth = rs.lw;
    ctx.beginPath(); ctx.arc(cx, compY, rs.r, 0, Math.PI * 2); ctx.stroke();
  }

  for (let deg = 0; deg < 360; deg += 2) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const is45 = deg % 45 === 0, is15 = deg % 15 === 0, is5 = deg % 10 === 0;
    const len = is45 ? 19 : is15 ? 13 : is5 ? 9 : 5;
    ctx.strokeStyle = is45 ? pal.inkMain : is15 ? pal.bronze : pal.bronzeDark;
    ctx.lineWidth = is45 ? 1.6 : is15 ? 1.1 : 0.7;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * rOuter, compY + Math.sin(rad) * rOuter);
    ctx.lineTo(cx + Math.cos(rad) * (rOuter - len), compY + Math.sin(rad) * (rOuter - len));
    ctx.stroke();
  }

  for (const item of PALACES) {
    const divAngle = ((item.angleDeg - 22.5 - 90) * Math.PI) / 180;
    ctx.strokeStyle = pal.bronzeDark; ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(divAngle) * rPalaceIn, compY + Math.sin(divAngle) * rPalaceIn);
    ctx.lineTo(cx + Math.cos(divAngle) * rPalaceOut, compY + Math.sin(divAngle) * rPalaceOut);
    ctx.stroke();

    const isActive = item.label === meta.palace || (!meta.isDeity && Math.abs(item.angleDeg - meta.azimuthDeg) < 1);
    const midRad = ((item.angleDeg - 90) * Math.PI) / 180;

    if (isActive) {
      const aStart = ((item.angleDeg - 21 - 90) * Math.PI) / 180;
      const aEnd = ((item.angleDeg + 21 - 90) * Math.PI) / 180;
      ctx.save();
      ctx.fillStyle = channel === 'bump' ? 'rgba(210,210,210,0.18)' : 'rgba(197,160,89,0.28)';
      ctx.beginPath();
      ctx.arc(cx, compY, rPalaceOut - 2, aStart, aEnd);
      ctx.arc(cx, compY, rPalaceIn + 2, aEnd, aStart, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = pal.bronze; ctx.lineWidth = 2.0; ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(cx + Math.cos(midRad) * 204, compY + Math.sin(midRad) * 204);
    ctx.rotate(midRad + Math.PI * 0.5);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${isActive ? '700' : '500'} 22px ${FONT_ZH}`;
    ctx.fillStyle = isActive ? pal.inkMain : pal.inkSoft;
    ctx.fillText(item.label, 0, -10);
    ctx.font = `400 18px ${FONT_ZH}`;
    ctx.fillStyle = isActive ? pal.bronze : pal.bronzeDark;
    ctx.fillText(item.trigram, 0, 14);
    ctx.restore();
  }

  ctx.save();
  ctx.translate(cx, compY);
  const sq = rInner * 0.62;
  ctx.strokeStyle = pal.hairline; ctx.lineWidth = 1.0;
  ctx.strokeRect(-sq, -sq, sq * 2, sq * 2);
  ctx.rotate(Math.PI * 0.25);
  ctx.strokeRect(-sq, -sq, sq * 2, sq * 2);
  if (meta.isDeity) {
    ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.4;
    ctx.strokeRect(-sq * 0.78, -sq * 0.78, sq * 1.56, sq * 1.56);
  }
  ctx.restore();

  const needleRad = ((meta.azimuthDeg - 90) * Math.PI) / 180;
  const tipDist = rPalaceIn - 8, tailDist = 74;
  ctx.save();
  ctx.translate(cx, compY);
  ctx.rotate(needleRad + Math.PI * 0.5);

  ctx.save();
  ctx.translate(3.5, 4);
  ctx.fillStyle = pal.parallaxGhost;
  ctx.beginPath();
  ctx.moveTo(0, -tipDist); ctx.lineTo(11, 0); ctx.lineTo(0, tailDist); ctx.lineTo(-11, 0);
  ctx.closePath(); ctx.fill();
  ctx.restore();

  ctx.beginPath(); ctx.moveTo(0, -tipDist); ctx.lineTo(-10, -8); ctx.lineTo(0, 0); ctx.closePath();
  ctx.fillStyle = channel === 'bump' ? '#F5F5F5' : pal.yangBevel; ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, -tipDist); ctx.lineTo(10, -8); ctx.lineTo(0, 0); ctx.closePath();
  ctx.fillStyle = channel === 'bump' ? '#585858' : pal.inkMain; ctx.fill();

  ctx.strokeStyle = pal.inkMain; ctx.lineWidth = 2.0;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, tailDist - 14); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, tailDist - 6, 8.5, 0, Math.PI * 2);
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 2.2; ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, -tipDist); ctx.lineTo(10, -8); ctx.lineTo(0, 12); ctx.lineTo(-10, -8); ctx.closePath();
  ctx.strokeStyle = pal.inkMain; ctx.lineWidth = 1.3; ctx.stroke();

  if (meta.deityStyle === 'zenith') {
    ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-78, 0); ctx.lineTo(78, 0); ctx.stroke();
  }

  ctx.beginPath(); ctx.arc(0, -tipDist - 7, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = pal.cinnabar; ctx.fill();
  if (channel === 'color' || channel === 'emissive') {
    ctx.beginPath(); ctx.arc(0, -tipDist - 7, 9.5, 0, Math.PI * 2);
    ctx.strokeStyle = channel === 'emissive' ? 'rgba(201,59,43,0.55)' : 'rgba(201,59,43,0.45)';
    ctx.lineWidth = 1.2; ctx.stroke();
  }

  ctx.beginPath(); ctx.arc(0, 0, rHub * 0.54, 0, Math.PI * 2);
  ctx.fillStyle = channel === 'bump' ? '#D0D0D0' : (realm === 'inner' ? '#141820' : '#ECEFF3');
  ctx.fill();
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.inkMain; ctx.fill();
  ctx.restore();
  ctx.restore();

  const botTop = 790;
  ctx.save();
  ctx.strokeStyle = pal.bronze; ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(132, botTop); ctx.lineTo(cx - 72, botTop);
  ctx.moveTo(cx + 72, botTop); ctx.lineTo(w - 132, botTop);
  ctx.stroke();
  drawTrackedText(ctx, `AZM ${meta.azimuthDeg.toFixed(1)}°`, cx, botTop, 2.4, `600 13px ${FONT_EN}`, pal.bronze);

  ctx.font = `500 84px ${FONT_ZH}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = pal.parallaxGhost; ctx.fillText(card.title, cx + 2.5, botTop + 72 + 2.5);
  ctx.fillStyle = pal.inkMain; ctx.fillText(card.title, cx, botTop + 72);

  const badgeY = botTop + 72;
  ctx.strokeStyle = pal.bronzeDark; ctx.lineWidth = 1.2;
  ctx.strokeRect(148, badgeY - 26, 94, 52);
  ctx.font = `500 24px ${FONT_ZH}`; ctx.fillStyle = pal.inkMain;
  ctx.fillText(meta.palace, 195, badgeY + 2);
  drawCinnabarSeal(ctx, meta.elementChar, w - 195, badgeY, 52, pal, channel, !meta.isDeity);

  drawTrackedText(ctx, `${card.direction} · ${card.element}`, cx, botTop + 148, 3, `500 19px ${FONT_ZH}`, pal.inkSoft);
  drawTrackedText(ctx, card.latinTag, cx, botTop + 188, 3.2, `500 12px ${FONT_EN}`, pal.bronzeDark);
  ctx.restore();
}

// ============================================================================
// 六、公开导出 API
// ============================================================================

function resolveCardObject(cardOrId) {
  if (cardOrId && typeof cardOrId === 'object' && cardOrId.deckId) return cardOrId;
  if (typeof cardOrId === 'string') {
    for (const deckId of DECK_IDS) {
      const found = ORACLE_DECKS[deckId].cards.find((c) => c.id === cardOrId);
      if (found) return found;
    }
  }
  throw new Error(`[oracle_decks] 无效的卡片对象或 ID: ${String(cardOrId)}`);
}
function renderCardTextureSet(card, realm = 'surface', scale = 1, onAsyncUpdate = null) {
  const cardObj = resolveCardObject(card);
  const safeRealm = realm === 'inner' ? 'inner' : 'surface';
  const safeScale = Math.max(0.25, Math.min(3, Number(scale) || 1));
  const dims = DECK_DIMENSIONS[cardObj.deckId] || { width: 640, height: 1140 };
  const outW = Math.round(dims.width * safeScale);
  const outH = Math.round(dims.height * safeScale);

  const renderFn =
    cardObj.deckId === 'deck_bigua'
      ? (ctx, c, r, ch, ww, hh) => renderAstralCardToContext(ctx, findSpecByBranch(c.meta?.sealChar || '子'), r, ww, hh, ch, onAsyncUpdate ? () => onAsyncUpdate(ch) : null)
      : cardObj.deckId === 'deck_xingguan'
        ? renderXingguanChannel
        : renderQimenChannel;

  const result = {};
  for (const ch of ['color', 'bump', 'emissive']) {
    const canvas = createCanvas(outW, outH);
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(safeScale, safeScale);
    renderFn(ctx, cardObj, safeRealm, ch, dims.width, dims.height);
    ctx.restore();
    result[ch] = canvas;
  }
  return result;
}
function createDeckThreeTextures(THREE, deckId, realm = 'surface', options = { scale: 1, anisotropy: 4 }) {
  const deck = ORACLE_DECKS[deckId];
  if (!deck) throw new Error(`[oracle_decks] 未知的牌组 ID: ${deckId}`);
  if (!THREE || typeof THREE.CanvasTexture !== 'function') {
    throw new Error('[oracle_decks] 请传入有效的 THREE 命名空间对象。');
  }

  const scale = options && options.scale != null ? options.scale : 1;
  const anisotropy = options && options.anisotropy != null ? options.anisotropy : 4;
  const safeRealm = realm === 'inner' ? 'inner' : 'surface';

  const makeTex = (canvas, isColorSpace) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = false;
    tex.anisotropy = anisotropy;
    tex.generateMipmaps = true;
    if (THREE.LinearMipmapLinearFilter) tex.minFilter = THREE.LinearMipmapLinearFilter;
    if (THREE.LinearFilter) tex.magFilter = THREE.LinearFilter;
    if (isColorSpace) {
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      else if ('encoding' in tex && THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    }
    tex.needsUpdate = true;
    return tex;
  };

  const buildCardTex = (idx) => {
    const card = deck.cards[idx];
    if (!card) return null;
    const entry = {
      id: card.id,
      index: card.index,
      card,
      color: null,
      bump: null,
      emissive: null,
    };
    const canvases = renderCardTextureSet(card, safeRealm, scale, (ch) => {
      if (entry[ch]) entry[ch].needsUpdate = true;
    });
    entry.color = makeTex(canvases.color, true);
    entry.bump = makeTex(canvases.bump, false);
    entry.emissive = makeTex(canvases.emissive, true);
    return entry;
  };

  const textures = new Array(deck.cards.length).fill(null);
  const reqIdx = Array.isArray(options && options.indices) && options.indices.length
    ? options.indices
    : deck.cards.map((_, i) => i);
  for (const idx of reqIdx) {
    if (idx >= 0 && idx < deck.cards.length && !textures[idx]) {
      textures[idx] = buildCardTex(idx);
    }
  }

  const ensure = (idx) => {
    if (idx < 0 || idx >= deck.cards.length) return null;
    if (!textures[idx]) textures[idx] = buildCardTex(idx);
    return textures[idx];
  };

  const dispose = () => {
    for (const item of textures) {
      if (!item) continue;
      item.color?.dispose?.();
      item.bump?.dispose?.();
      item.emissive?.dispose?.();
    }
  };

  return {
    deckId,
    realm: safeRealm,
    textures,
    ensure,
    dispose,
    [Symbol.iterator]: () => textures[Symbol.iterator](),
  };
}

function hashSeedText(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
function drawOracleCard(deckId, seedText = '', realm = 'surface') {
  const safeDeckId = ORACLE_DECKS[deckId] ? deckId : 'deck_bigua';
  const deck = ORACLE_DECKS[safeDeckId];
  const safeRealm = realm === 'inner' ? 'inner' : 'surface';
  const normalizedSeed = typeof seedText === 'string' ? seedText.trim() : '';

  let idx = 0;
  let hashHex = '';
  let drawMode = 'random';

  if (normalizedSeed.length > 0) {
    drawMode = 'seeded';
    const hash = hashSeedText(`${safeDeckId}|${safeRealm}|${normalizedSeed}`);
    idx = hash % deck.cards.length;
    hashHex = hash.toString(16).toUpperCase().padStart(8, '0');
  } else {
    let randUint = Math.floor(Math.random() * 0xffffffff);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      randUint = buf[0];
    }
    idx = randUint % deck.cards.length;
    hashHex = randUint.toString(16).toUpperCase().padStart(8, '0');
  }

  const card = deck.cards[idx];
  return {
    ...card,
    deckName: deck.name,
    frameNodeName: deck.frameNodeName,
    realm: safeRealm,
    seedText: normalizedSeed,
    drawMode,
    hashHex,
    drawnAt: new Date().toISOString(),
  };
}

const _backTexCache = new Map();
function createMechanicalCardBackTexture(THREE, card, realm = 'surface') {
  const safeRealm = realm === 'inner' ? 'inner' : 'surface';
  const key = `${card?.id || 'default'}_${safeRealm}`;
  if (_backTexCache.has(key)) return _backTexCache.get(key);

  const w = 640, h = 1140;
  const cx = w * 0.5, cy = h * 0.5;
  const c = createCanvas(w, h);
  const ctx = c.getContext('2d');
  const pal = getPalette(safeRealm, 'color');

  // Deep engraved metallic/parchment back-plate
  const bg = ctx.createRadialGradient(cx, cy, 40, cx, cy, h * 0.62);
  if (safeRealm === 'inner') {
    bg.addColorStop(0.0, '#182236');
    bg.addColorStop(0.65, '#0d1320');
    bg.addColorStop(1.0, '#070a12');
  } else {
    bg.addColorStop(0.0, '#f4efe2');
    bg.addColorStop(0.65, '#e2d8c5');
    bg.addColorStop(1.0, '#cdc0a8');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Double frame + corner brackets
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 2.0;
  ctx.strokeRect(42, 42, w - 84, h - 84);
  ctx.strokeStyle = pal.hairline;
  ctx.lineWidth = 1.0;
  ctx.strokeRect(56, 56, w - 112, h - 112);
  drawCornerBrackets(ctx, 32, 32, w - 64, h - 64, 28, pal.inkMain, 2.2);

  // Astrolabe gear medallion & 28-mansion compass ring
  ctx.save();
  ctx.translate(cx, cy - 30);
  for (const r of [210, 178, 128, 72]) {
    ctx.strokeStyle = r === 178 ? pal.bronze : pal.hairline;
    ctx.lineWidth = r === 178 ? 2.2 : 1.1;
    ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  }
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r0 = i % 7 === 0 ? 156 : 168;
    ctx.strokeStyle = i % 7 === 0 ? pal.bronze : pal.bronzeDark;
    ctx.lineWidth = i % 7 === 0 ? 2.0 : 1.1;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * 196, Math.sin(a) * 196);
    ctx.stroke();
  }
  // 8-point geometric star gear
  ctx.strokeStyle = pal.bronze;
  ctx.lineWidth = 1.4;
  for (let k = 0; k < 2; k++) {
    ctx.save();
    ctx.rotate(k * Math.PI * 0.25);
    ctx.strokeRect(-90, -90, 180, 180);
    ctx.restore();
  }
  ctx.restore();

  // Back inscription: hexagram title + short omen + cinnabar seal
  if (card) {
    drawTrackedText(ctx, `NO. ${card.meta?.roman || 'I'} · 背铭星印`, cx, 146, 4.0, `500 18px ${FONT_EN}`, pal.bronze);
    ctx.save();
    ctx.font = `500 92px ${FONT_ZH}`;
    ctx.fillStyle = pal.inkMain;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(card.title || '', cx, cy - 30);
    ctx.restore();
    drawTrackedText(ctx, card.subtitle || '', cx, cy + 236, 3.0, `500 22px ${FONT_ZH}`, pal.bronze);
    const omen = String(card.omen || card.promptZh || '').slice(0, 26);
    if (omen) {
      ctx.save();
      ctx.font = `400 18px ${FONT_ZH}`;
      ctx.fillStyle = pal.inkSoft;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(omen, cx, cy + 292);
      ctx.restore();
    }
    drawCinnabarSeal(ctx, card.meta?.sealChar || '印', cx, h - 156, 48, pal, 'color', true);
  }
  drawTrackedText(ctx, 'TIANGONG · CELESTIAL ARCHIVE', cx, h - 78, 3.0, `500 12px ${FONT_EN}`, pal.inkSoft);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _backTexCache.set(key, tex);
  return tex;
}

  return { DECK_IDS, ORACLE_DECKS, renderCardTextureSet, createDeckThreeTextures, drawOracleCard, createMechanicalCardBackTexture };
})();
export const { DECK_IDS, ORACLE_DECKS, renderCardTextureSet, createDeckThreeTextures, drawOracleCard, createMechanicalCardBackTexture } = __ORACLE_MOD__;
if (typeof window !== 'undefined') window.SNC_TIANGONG_ORACLES = ORACLE_DECKS;
export default __ORACLE_MOD__;