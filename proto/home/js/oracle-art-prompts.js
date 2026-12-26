/**
 * oracle-art-prompts.js
 * 离线神谕艺术提示词映射与合成引擎（零外链、无外部依赖）
 * 视觉基调：中式水墨建筑 × 宋代青绿山水 × 巴洛克星象铜版画 × 暗黑奇幻光影
 */
(function (global) {
  'use strict';

  const MAJOR_ARCANA_KEYS = [
    '0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X',
    'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'
  ];

  /**
   * 22 张大阿卡纳视觉锚点映射表
   * 每项包含：sceneZh, sceneEn, paletteMood, lightingKey
   */
  const TAROT_PROMPTS = {
    '0': {
      sceneZh: '云海断崖尽头的悬空青石栈道，风蚀白鹤铜铃木牌坊半隐于碎云，石栏边一只青铜星盘怀表悬于银链摇晃，远天初升苍白新月与细长陨星尾迹',
      sceneEn: 'cantilevered bluestone cliff walkway above a sea of clouds, weathered wooden pailou arch with bronze crane bells half-veiled in mist, brass astrolabe pocket watch dangling on a silver chain at the ledge, pale crescent moon and meteor streak in the distant sky',
      paletteMood: '石青与月白交融、苍茫清透的旅途晨雾调',
      lightingKey: '高空侧逆冷白晨光穿透云隙，勾勒飞檐与铜铃银边'
    },
    'I': {
      sceneZh: '穹顶蚀刻黄道星轨的黑曜石观星阁，长条玄铁祭案上并列鎏金浑天仪、青铜古剑、青玉圣杯与刻符青石板，悬空黄铜无穷大光环在穹顶星轨间缓转',
      sceneEn: 'obsidian astronomical pavilion with zodiac star-map dome engravings, dark iron altar displaying a gilded armillary sphere, bronze ritual sword, celadon jade chalice, and rune-carved slate, levitating brass lemniscate ring spinning along ceiling rails',
      paletteMood: '玄墨、鎏金与朱砂点缀的炼金秘仪质感',
      lightingKey: '穹顶星芒天光与祭案上方冷金法阵辉光交汇'
    },
    'II': {
      sceneZh: '黑白双色太湖石巨柱夹峙的临水藏经阁门廊，半透银丝星纹帷幔垂落于黑漆石阶，阶前静潭倒映悬垂满月、石榴浮雕铜门与袅袅轻烟的青铜博山炉',
      sceneEn: 'waterside sutra-pavilion portico flanked by twin black-and-white Taihu stone pillars, translucent silver-thread starlight veil draping over dark lacquer stone steps, still black pond mirroring a full moon, pomegranate-relief bronze doors, and a smoking boshan censer',
      paletteMood: '花青、银灰与深潭黛黑交织的幽静秘境调',
      lightingKey: '低饱和冷月顶光配合水面细碎银辉反光'
    },
    'III': {
      sceneZh: '宋式青绿梯田环抱的汉白玉琉璃花温室，雕花黄铜拱廊缠绕重瓣牡丹与金穗藤蔓浮雕，廊心十二星镶嵌的天球仪立于溪畔青石，远山云岚缥缈',
      sceneEn: 'white marble and glazed-tile conservatory nestled within Song-style blue-green terraced mountains, ornate brass arches entwined with peony and wheat-sheaf reliefs, twelve-star inlaid celestial globe beside a mountain brook, drifting valley mist',
      paletteMood: '三绿、石青、胭脂与暖鎏金的丰饶矿物色系',
      lightingKey: '柔和琥珀色斜阳穿过琉璃穹顶形成丁达尔光束'
    },
    'IV': {
      sceneZh: '玄武岩绝壁之巅的重檐赤铜要塞，黑曜石殿阶矗立公羊首青铜方鼎与朱砂石雕宝座，粗砺石柱悬挂玄铁星旗，铅灰云层裂开金红日柱映照城垛',
      sceneEn: 'double-eaved crimson-bronze fortress atop a volcanic basalt cliff, obsidian steps flanked by ram-headed bronze square cauldrons and a cinnabar-stone throne, iron star banners on rough pillars, crimson-gold sunbeams piercing storm clouds over battlements',
      paletteMood: '朱砂、熟赭、铁灰与暗金构筑的威严冷峻调',
      lightingKey: '戏剧性高压顶裂金红光柱与深重玄铁硬阴影'
    },
    'V': {
      sceneZh: '巴洛克肋拱与中式斗拱藻井交融的古老藏典大殿，两枚交叉的巨型雕花黄铜古钥悬于红松经橱前，青铜长明灯阵照亮星象彩绘高窗与石雕讲坛',
      sceneEn: 'ancient archive hall fusing Baroque ribbed vaults with Chinese dougong caisson ceilings, two giant crossed ornate brass keys suspended before cedar scripture cabinets, rows of bronze eternal lamps illuminating stained celestial clerestory windows and a stone lectern',
      paletteMood: '古铜、深褐、群青与烛火暖金的庄严古籍调',
      lightingKey: '高窗斜射尘埃光束与暖黄烛火漫反射交织'
    },
    'VI': {
      sceneZh: '镜湖中央以双弧青石鹊桥相连的对称水上双亭，左岸石榴古树缀满暗红琉璃宫灯，右岸虬枝苍松缠绕银雕双蛇铜柱，天顶日轮与星云蚀刻天幕交辉',
      sceneEn: 'symmetrical waterside twin pavilions linked by a double-arched bluestone bridge over a mirror lake, ancient pomegranate tree hung with crimson glass lanterns on the left bank, gnarled pine entwining a silver twin-serpent bronze pillar on the right, solar disc and engraved nebula sky above',
      paletteMood: '青绿山水底色配绯红宫灯与银白星辉的对比调',
      lightingKey: '冷暖双光源对峙：暖红灯影与天穹冷银星光映于湖面'
    },
    'VII': {
      sceneZh: '凌空星桥上疾驰的青铜雕花四轮战车，黑白两尊石雕狮身瑞兽拉曳鎏金铁链，车顶悬垂深蓝黄道绣幔与新月铜徽，桥下云涛翻涌如墨',
      sceneEn: 'ornate bronze four-wheeled celestial chariot surging across a sky-bridge, twin black-and-white carved stone guardian sphinxes pulling gilded iron chains, deep indigo zodiac canopy and crescent bronze crest billowing above churning ink-like clouds',
      paletteMood: '深靛蓝、玄黑、月白与冷冽黄铜的锋锐速度感',
      lightingKey: '强逆光破云耀斑与高速飞溅的金属高光拖尾'
    },
    'VIII': {
      sceneZh: '青苔覆石的半毁古石拱回廊紧邻山涧飞泉，驯伏的铜鬃赤石狮静卧于镌刻无穷符号的青石古坛旁，野生白蔷薇与紫藤缠绕斑驳雕花廊柱',
      sceneEn: 'moss-draped half-ruined stone colonnade beside a mountain waterfall, tamed bronze-maned red stone lion resting beside a bluestone altar inscribed with an infinity sigil, wild white roses and wisteria climbing weathered carved columns',
      paletteMood: '苍翠石绿、暖赭石、青苔灰与赤金的沉稳韧性调',
      lightingKey: '山谷林隙柔和金光洒满石狮与苔藓肌理，暗部保留冷青环境光'
    },
    'IX': {
      sceneZh: '深山雪竹石阶悬六芒青铜提灯的孤亭，重檐积覆厚雪，亭内青石案摆放古旧星历卷轴与枯梅禅杖，千山寒雾低垂，幽暗天幕仅浮微弱北极星芒',
      sceneEn: 'solitary pavilion atop snow-covered bamboo stone steps in deep mountains with a hanging hexagram bronze lantern, heavy snow on upturned eaves, stone table holding antique star-chart scrolls and a gnarled plum-wood staff, dense cold mountain fog beneath a faint polar star',
      paletteMood: '寒墨、宣纸雪白、幽青与一豆孤灯暖金的极简孤寂调',
      lightingKey: '青铜提灯局部温暖点光源穿透冷蓝雪夜雾霭'
    },
    'X': {
      sceneZh: '悬浮于云隙古塔中庭的巨型多层黄铜齿轮星盘，轮缘精细蚀刻炼金符文与先天八卦刻度，四角翼狮、苍鹰、玄牛与古贤石雕镇守云纹铜柱',
      sceneEn: 'colossal multi-tiered brass geared astrolabe wheel levitating inside a cloud-piercing ancient tower atrium, rims finely etched with alchemical sigils and Bagua markings, four carved stone winged-beast guardians anchoring cloud-motif bronze pillars',
      paletteMood: '氧化青铜、鎏金、靛青与暗夜星尘的机械史诗调',
      lightingKey: '轮轴核心辐射幽蓝星芒，齿轮边缘反射冷金金属锐光'
    },
    'XI': {
      sceneZh: '黑曜石与汉白玉严密对称拼接的肃穆法殿中轴，双翼黄铜天平自藻井垂链悬停，竖立的寒铁双刃长剑映照深红丝绒帷幕与冰冷星象地砖',
      sceneEn: 'strictly symmetrical judicial hall paved in alternating obsidian and white marble, winged brass balance scales suspended by chains from a caisson ceiling, upright cold-iron double-edged sword reflecting crimson velvet drapes and engraved celestial floor tiles',
      paletteMood: '绛红、玄黑、象牙白与寒铁银的冷静平衡调',
      lightingKey: '垂直中轴冷白顶光，切割出锐利对称的明暗分界线'
    },
    'XII': {
      sceneZh: '悬于墨绿深潭之上的倒生百年古柏巨枝，枝干垂下编织金绳与倒悬的蚀刻黄铜光环，平滑如镜的水面清晰倒映出颠倒的宋式飞檐亭台与璀璨银河',
      sceneEn: 'century-old cypress bough overhanging an ink-green abyssal pool, braided golden ropes suspending an inverted etched brass halo ring, mirror-still water reflecting an upside-down Song-style eaves pavilion and vivid starlight galaxy',
      paletteMood: '黛青、松烟墨、暗金与星河银蓝的静谧悬置调',
      lightingKey: '倒影水光向上漫射，与黄铜光环的柔和金晕形成颠倒光影'
    },
    'XIII': {
      sceneZh: '残垣白骨青石桥横跨漆黑忘川河谷，披覆黑铁马铠的古雕战马驻足于黑底五瓣白蔷薇古旗之下，远方两座宋式青石双塔之间升起苍白冷冽的破晓日轮',
      sceneEn: 'ruined bone-relief bluestone bridge spanning a pitch-black river canyon, dark iron-barded stone steed standing beneath a black banner bearing a five-petal white rose, pale stark dawn sun rising between distant twin Song-style stone pagodas',
      paletteMood: '焦墨、骨白、铁青与破晓冷银灰的肃杀蜕变调',
      lightingKey: '双塔间极低角度冷白破晓逆光，拉长石桥与战马剪影'
    },
    'XIV': {
      sceneZh: '飞瀑注入青碧深潭的山谷玉石阶，两只悬空的鎏金银爵在半空倾注交融的琉璃清泉与淡金微焰双流，潭畔蓝色鸢尾花丛与远山云端金虹遥相呼应',
      sceneEn: 'jade stone steps beside a cascading waterfall feeding a turquoise valley pool, two levitating gilded silver chalices pouring an intertwined stream of glassy spring water and pale golden flame, blue iris clusters along the shore echoing a distant golden cloud rainbow',
      paletteMood: '孔雀石绿、湖蓝、琥珀金与月白的清澈炼金调',
      lightingKey: '水雾折射虹彩柔光，交融水焰双流自带微弱内发光'
    },
    'XV': {
      sceneZh: '熔岩暗隙深处的暗黑巴洛克铁铸地宫，粗重黑铁锁链自倒五芒青铜吊灯垂落玄石祭台，幽暗火光舔舐雕满荆棘、石榴与蝠翼纹饰的玄铁柱廊',
      sceneEn: 'dark Baroque cast-iron subterranean vault above glowing magma fissures, heavy black iron chains descending from an inverted-pentagram bronze chandelier to a basalt altar, dim ember glow licking iron colonnades carved with thorns and bat-wing motifs',
      paletteMood: '炭黑、暗熔岩红、锈铁褐与硫磺暗金的窒息压迫调',
      lightingKey: '地底裂隙低角度暗红底光与吊灯幽暗火舌剪影'
    },
    'XVI': {
      sceneZh: '孤峰绝顶遭紫金惊雷当空劈裂的青石观星尖塔，巨型镀金铜冠自崩塌的飞檐与巴洛克拱窗间凌空坠落，火星、碎瓦与星图残页在翻涌乌云中四溅',
      sceneEn: 'solitary peak stone observatory spire split in half by a jagged violet-gold lightning bolt, colossal gilded bronze crown tumbling off shattering eaves and Baroque arched windows, embers, broken tiles, and torn star charts scattering across churning storm clouds',
      paletteMood: '乌云铅黑、电光紫银、炽橙火星与残石青灰的剧烈崩塌调',
      lightingKey: '瞬间高对比紫白闪电强光撕裂漆黑暴雨夜空'
    },
    'XVII': {
      sceneZh: '午夜高山静湖畔的残雪青石观星露台，巨型八芒银星与七颗铜版星芒垂照深蓝天幕，两只青花玉壶凌空倾泻星辉水脉，一支汇入湖心，一支润泽岸边古梅枯木',
      sceneEn: 'snow-dusted bluestone terrace beside an alpine lake at midnight, radiant eight-pointed silver star and seven engraved companion stars glowing in a deep indigo sky, two blue-and-white jade pitchers pouring luminous starlight streams into the lake and onto a gnarled plum tree',
      paletteMood: '藏青、青花钴蓝、星辉银白与冷玉青的澄澈治愈调',
      lightingKey: '纯粹清冷星光自天顶垂洒，水面泛起柔和萤蓝星尘微光'
    },
    'XVIII': {
      sceneZh: '浓雾锁闭的曲折青石古道穿过两座对峙的斑驳青砖烽火台，幽暗池沼浮出青铜螯甲纹石阶，低垂铅云间一轮带巴洛克蚀刻侧影的惨白冷月洒下银霜',
      sceneEn: 'winding mist-shrouded bluestone path passing between two weathered gray-brick watchtowers, bronze crustacean-relief stone steps emerging from a dark marsh pool, pale eerie moon with Baroque engraved profile shedding silver frost through low storm clouds',
      paletteMood: '雾灰、靛黑、幽碧沼泽绿与惨白月银的迷离幻梦调',
      lightingKey: '云隙散射惨白冷月光，浓雾产生强烈层次感与未知暗角'
    },
    'XIX': {
      sceneZh: '盛开金色向日葵的宋式青绿庭院与雕花照壁，巨型黄铜日晷矗立于汉白玉石阶中央，万丈鎏金日光穿透巴洛克云纹星象天幕倾泻于朱漆长廊',
      sceneEn: 'Song-style blue-green courtyard blooming with golden sunflowers beside a carved screen wall, monumental brass sundial standing atop white marble steps, radiant gilded sunbeams piercing a Baroque engraved cloud canopy across crimson-lacquer corridors',
      paletteMood: '藤黄、鎏金、石青、朱红与暖白的辉煌晴朗调',
      lightingKey: '高饱和温暖正午金光漫洒，建筑细节通透明亮'
    },
    'XX': {
      sceneZh: '云海裂谷高空悬浮的巨型黄铜星象长号，十字赤白锦旗在罡风中猎猎舒展，下方群山古青石墓群盖板开启，万千金色星尘与飞鹤虚影盘旋升向天穹',
      sceneEn: 'monumental brass celestial trumpet levitating above a cloud-filled canyon, crimson-and-white cross banner unfurling in high winds, ancient bluestone mountain tombs opening below as thousands of golden motes and spectral cranes spiral skyward',
      paletteMood: '冷青石、苍白流云、赤金霞光与破晓绯红的宏大觉醒调',
      lightingKey: '云海上方圣洁逆光天穹裂隙，万千金色光尘逆流而上'
    },
    'XXI': {
      sceneZh: '悬空黄铜星环环绕的对称水上琉璃坛城，月桂枝编织的椭圆形青铜花环悬浮于镜湖中心，四角雕琢星象瑞兽浮雕石碑，穹顶银河与湖面星图完全重合',
      sceneEn: 'symmetrical glazed-tile mandala sanctuary on water encircled by levitating brass astrolabe rings, oval bronze laurel wreath floating over the mirror-lake center, four corner stone steles carved with celestial emblems mirroring the overhead Milky Way',
      paletteMood: '青绿琉璃、孔雀蓝、星河深靛与鎏金铜环的圆满史诗调',
      lightingKey: '天体环光与水上坛城对称辉光交融，呈现宇宙秩序般的澄明质感'
    }
  };

  /**
   * 易经八宫东方山水建筑母题、气象雾效与矿物色系映射表
   * 配合 64 卦的 palace 字段自动合成提示词
   */
  const YIJING_PALACE_STYLES = {
    '乾宫': {
      name: '乾宫',
      trigram: '乾',
      element: '天 · 金',
      architectureMotif: '绝岭云海之巅的重檐金顶祈年天坛、九级汉白玉星阶与悬空青铜浑天仪，飞檐挂满巴洛克黄道刻纹风铎',
      architectureEn: 'double-eaved golden-roofed celestial altar atop sea-of-clouds peaks, nine-tier white marble star steps and levitating bronze armillary sphere',
      weatherAtmosphere: '高空浩荡罡风、翻涌平流云海与撕裂苍穹的万丈破云日柱',
      mineralPalette: '钛白、鎏金、深石青与浓松烟墨',
      lightingKey: '天穹高位神圣金白逆光，勾勒玉阶与铜仪威严轮廓'
    },
    '坎宫': {
      name: '坎宫',
      trigram: '坎',
      element: '水 · 渊',
      architectureMotif: '幽深黑石峡谷间的悬瀑水阁、九曲残缺青石断桥与悬链镇渊青铜灯塔，栏杆雕琢玄武水波浮雕',
      architectureEn: 'cliffside waterfall pavilion in a black-stone gorge, zigzag broken bluestone bridge and chained abyssal bronze beacon tower',
      weatherAtmosphere: '寒潭浓雾弥漫、细密夜雨涟漪与月光浸润的幽冷寒气',
      mineralPalette: '花青、玄黑、月白与冷霜银',
      lightingKey: '冷蓝幽月穿雾折射，水面暗涌细碎银辉与孤灯倒影'
    },
    '艮宫': {
      name: '艮宫',
      trigram: '艮',
      element: '山 · 止',
      architectureMotif: '千仞青绿绝壁嵌岩悬空古刹、盘山凿石栈道石窟与苔藓覆顶的青石孤亭，庭前立巨型太湖石星碑',
      architectureEn: 'cliff-embedded suspended monastery on blue-green precipices, carved mountain plank steps, moss-roofed stone pavilion and Taihu stone stele',
      weatherAtmosphere: '山腰凝滞岚气、沉静不动的层叠云海与冷冽晨霜微霭',
      mineralPalette: '熟赭、石绿、苍青灰与焦墨',
      lightingKey: '低角度冷暖交界晨曦拂过山脊岩壁，深谷保留厚重冷影'
    },
    '震宫': {
      name: '震宫',
      trigram: '震',
      element: '雷 · 动',
      architectureMotif: '断崖绝岭间的雷击千年古柏、朱漆重檐悬钟鼓楼与青铜饕餮纹惊雷碑，屋脊矗立引雷鎏金铜脊兽',
      architectureEn: 'lightning-struck ancient cypress on a craggy ridge, vermilion-lacquer bell tower and bronze thunder-stele with gilded roof finials',
      weatherAtmosphere: '疾风劲草、低垂铅黑积雨云与瞬间划破长空的紫金分支惊雷',
      mineralPalette: '青黛、电光紫银、石青与浓焦墨',
      lightingKey: '骤闪雷电强高对比照明，瞬间定格飞檐、雨丝与飘摇树影'
    },
    '巽宫': {
      name: '巽宫',
      trigram: '巽',
      element: '风 · 入',
      architectureMotif: '深幽翠竹云谷中的悬空九曲廊桥、八角玲珑观风木塔与飘曳青纱星图经幡，檐角悬垂百枚铜铃',
      architectureEn: 'suspended winding bamboo-valley corridor bridge, octagonal wooden wind-observatory pagoda draped in fluttering indigo star-chart banners and bronze bells',
      weatherAtmosphere: '穿林疾掠的流岚山风、起伏如浪的竹海烟雾与漫天飞絮流云',
      mineralPalette: '三绿、竹青、烟白与淡赭金',
      lightingKey: '流动云影下的明暗斑驳天光，风雾中呈现丝绸般动态光轨'
    },
    '离宫': {
      name: '离宫',
      trigram: '离',
      element: '火 · 明',
      architectureMotif: '丹霞赤壁上的赤瓦琉璃观火高阁、鎏金铜雀飞檐与殿心九枝长明青铜灯树，石壁镌刻太阳星轮蚀刻画',
      architectureEn: 'vermilion-glazed fire-observatory pavilion perched on Danxia red cliffs, gilded bronze-phoenix eaves and nine-branched eternal lamp tree beside solar-wheel rock carvings',
      weatherAtmosphere: '炽热丹霞晚照、缭绕升腾的沉香烟霞与随风飘散的零星金烬',
      mineralPalette: '朱砂、雄黄、赤金与焦茶墨',
      lightingKey: '炽烈暖橙霞光与青铜灯树跃动火光交映，暗部呈深紫冷阴影'
    },
    '坤宫': {
      name: '坤宫',
      trigram: '坤',
      element: '地 · 载',
      architectureMotif: '苍茫古原之上的规整四方青石地坛、夯土重墙古堡院落与刻满节气星历的石坊长道，远眺连绵丘陵麦田',
      architectureEn: 'square bluestone earth-altar complex on vast ancient plains, rammed-earth walled citadel and ceremonial stone archway etched with solar-term calendars',
      weatherAtmosphere: '低垂厚重的黄昏平流云、广袤大地升起的暖尘薄岚与沉静暮霭',
      mineralPalette: '泥金、藤黄、熟赭与玄褐墨',
      lightingKey: '低斜醇厚琥珀暮光铺满石坛大地，营造深沉包容的体积阴影'
    },
    '兑宫': {
      name: '兑宫',
      trigram: '兑',
      element: '泽 · 悦',
      architectureMotif: '烟波浩渺的镜湖琉璃水榭、白玉曲栏九孔拱桥与青铜莲台秋芦石舫，水面矗立微斜的星象日晷石柱',
      architectureEn: 'glazed waterside pavilion on a misty mirror lake, nine-arch white jade bridge and bronze-lotus stone boat amid autumn reeds with a waterbound celestial sundial',
      weatherAtmosphere: '湖面浮动的清冷白雾、碎金夕照鳞波与微凉秋露水汽',
      mineralPalette: '蛤粉白、湖绿、浅鎏金与淡青灰',
      lightingKey: '湖面碎金波光与清冷暮蓝天光柔和交融，剔透如琉璃镜影'
    }
  };

  /**
   * 内部辅助：规范化大阿卡纳索引（支持 "0".."XXI"、数字 0..21 或对象）
   */
  function resolveTarotEntry(specOrHex) {
    if (!specOrHex && specOrHex !== 0) {
      return { key: '0', entry: TAROT_PROMPTS['0'], label: '' };
    }

    let rawKey = '';
    let label = '';

    if (typeof specOrHex === 'number') {
      rawKey = MAJOR_ARCANA_KEYS[specOrHex] || '0';
    } else if (typeof specOrHex === 'string') {
      const trimmed = specOrHex.trim();
      const asNum = Number(trimmed);
      if (trimmed !== '' && !Number.isNaN(asNum) && MAJOR_ARCANA_KEYS[asNum]) {
        rawKey = MAJOR_ARCANA_KEYS[asNum];
      } else {
        rawKey = trimmed.toUpperCase();
      }
    } else if (typeof specOrHex === 'object') {
      const candidate =
        specOrHex.roman ??
        specOrHex.key ??
        specOrHex.id ??
        specOrHex.index ??
        specOrHex.numeral;
      label = specOrHex.nameZh || specOrHex.titleZh || specOrHex.name || '';
      if (typeof candidate === 'number') {
        rawKey = MAJOR_ARCANA_KEYS[candidate] || '0';
      } else if (typeof candidate === 'string') {
        const trimmed = candidate.trim();
        const asNum = Number(trimmed);
        rawKey =
          trimmed !== '' && !Number.isNaN(asNum) && MAJOR_ARCANA_KEYS[asNum]
            ? MAJOR_ARCANA_KEYS[asNum]
            : trimmed.toUpperCase();
      }
    }

    const entry = TAROT_PROMPTS[rawKey] || TAROT_PROMPTS['0'];
    const key = TAROT_PROMPTS[rawKey] ? rawKey : '0';
    return { key, entry, label };
  }

  /**
   * 内部辅助：规范化易经八宫查找（支持 "乾"、"乾宫" 或包含 palace 字段的 64 卦对象）
   */
  function resolvePalaceEntry(specOrHex) {
    let palaceName = '';
    let hexName = '';
    let extraImagery = '';

    if (typeof specOrHex === 'string') {
      palaceName = specOrHex.trim();
    } else if (specOrHex && typeof specOrHex === 'object') {
      palaceName = String(
        specOrHex.palace || specOrHex.gong || specOrHex.trigram || ''
      ).trim();
      hexName = String(
        specOrHex.nameZh || specOrHex.name || specOrHex.title || ''
      ).trim();

      const upper = specOrHex.upperTrigram || specOrHex.upper || '';
      const lower = specOrHex.lowerTrigram || specOrHex.lower || '';
      const motif = specOrHex.motif || specOrHex.imagery || specOrHex.xiang || '';

      const detailParts = [];
      if (upper && lower) {
        detailParts.push(`上${upper}下${lower}天地格局`);
      }
      if (motif) {
        detailParts.push(String(motif).trim());
      }
      extraImagery = detailParts.join('，');
    }

    if (palaceName && !palaceName.endsWith('宫')) {
      palaceName = `${palaceName}宫`;
    }

    const style = YIJING_PALACE_STYLES[palaceName] || YIJING_PALACE_STYLES['乾宫'];
    return { style, hexName, extraImagery };
  }

  /**
   * 内部辅助：将用户所问提炼为克制、有画面感的隐喻意境锚点
   */
  function synthesizeQuestionCue(question) {
    if (!question || typeof question !== 'string') return '';
    const cleaned = question
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/["""'<>]/g, '')
      .trim()
      .slice(0, 36);
    if (!cleaned) return '';

    const themeRules = [
      { re: /(爱|情|恋|婚|伴侣|复合|缘|心动|关系)/, cue: '画面隐含红线微光、双影回响与幽微羁绊意象' },
      { re: /(事业|工作|升职|跳槽|创业|学业|考试|前途|项目)/, cue: '画面突出登阶远望、星轨刻度与破局阶梯的纵深张力' },
      { re: /(财|钱|投资|收益|生意|合作|买房)/, cue: '画面点缀古铜星币刻痕、金箔微芒与稳固石基结构' },
      { re: /(选择|抉择|方向|迷茫|去留|决定|未来)/, cue: '画面营造岔路石桥、雾中灯塔与双重力场交汇的悬念感' },
      { re: /(健康|情绪|睡眠|焦虑|平静|治愈|内耗)/, cue: '画面强调呼吸感留白、静水微澜与疗愈清冷微光' }
    ];

    for (let i = 0; i < themeRules.length; i++) {
      if (themeRules[i].re.test(cleaned)) {
        return `意境呼应「${cleaned}」之问，${themeRules[i].cue}`;
      }
    }
    return `画面隐喻呼应「${cleaned}」的潜藏心象与命运留白`;
  }

  const YIJING_PALACE_EN = {
    '乾宫': {
      nameEn: 'Qian Palace (Heaven · Metal)',
      atmosphereEn: 'sweeping high-altitude winds, surging sea of clouds, and shafts of celestial sunlight piercing the sky',
      paletteEn: 'titanium white, gilded gold, deep azurite blue, and rich pine-soot ink',
      lightingEn: 'sacred high-angle golden-white rim light outlining marble steps and bronze instruments'
    },
    '坎宫': {
      nameEn: 'Kan Palace (Water · Abyss)',
      atmosphereEn: 'chilling gorge mist, fine night rain ripples, and moon-drenched stillness',
      paletteEn: 'indigo wash, obsidian black, moonlight white, and cold frost silver',
      lightingEn: 'cool blue moonlight refracting through mist with silver shimmer and a lone lantern reflection on water'
    },
    '艮宫': {
      nameEn: 'Gen Palace (Mountain · Stillness)',
      atmosphereEn: 'still mountainside haze, layered tranquil cloud-sea, and crisp dawn frost',
      paletteEn: 'burnt sienna, malachite mineral green, weathered slate grey, and dark ink',
      lightingEn: 'low-angle warm-cool dawn light grazing ridge cliffs while deep valleys hold dense cool shadows'
    },
    '震宫': {
      nameEn: 'Zhen Palace (Thunder · Awakening)',
      atmosphereEn: 'whipping gale, low lead-black thunderheads, and jagged violet-gold lightning splitting the sky',
      paletteEn: 'slate indigo, electric violet-silver, mineral azurite, and deep charcoal ink',
      lightingEn: 'dramatic high-contrast lightning flash freezing upturned eaves, rain streaks, and wind-swept branches'
    },
    '巽宫': {
      nameEn: 'Xun Palace (Wind · Penetration)',
      atmosphereEn: 'flowing mountain breeze sweeping through bamboo forests, rolling mist waves, and drifting cloud ribbons',
      paletteEn: 'mineral celadon green, bamboo teal, smoke white, and pale ochre gold',
      lightingEn: 'dappled moving skylight beneath drifting clouds tracing silky luminous air currents through the mist'
    },
    '离宫': {
      nameEn: 'Li Palace (Fire · Radiance)',
      atmosphereEn: 'incandescent crimson twilight, rising incense haze, and drifting golden embers in the air',
      paletteEn: 'cinnabar red, orpiment yellow, burnished gold, and deep umber ink',
      lightingEn: 'radiant warm amber twilight intertwined with flickering bronze lamp flames against deep violet shadows'
    },
    '坤宫': {
      nameEn: 'Kun Palace (Earth · Receptivity)',
      atmosphereEn: 'broad low-hanging dusk clouds, warm earthy mist rising across vast plains, and serene evening haze',
      paletteEn: 'ochre gold, gamboge yellow, burnt sienna, and dark earth umber',
      lightingEn: 'low-slanting rich amber dusk light washing across stone altars with grounded volumetric shadows'
    },
    '兑宫': {
      nameEn: 'Dui Palace (Lake · Joy)',
      atmosphereEn: 'cool white mist drifting over mirror waters, shattered golden sunset ripples, and crisp autumn dew',
      paletteEn: 'shell white, lake jade green, pale gilded gold, and soft slate blue',
      lightingEn: 'sparkling golden water reflections harmonizing with cool twilight sky in crystalline clarity'
    }
  };

  function detectActiveLang(explicitLang) {
    if (explicitLang && typeof explicitLang === 'string') return explicitLang.trim();
    try {
      if (typeof window !== 'undefined') {
        if (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.getLang === 'function') {
          const l = window.SNC_HOME_I18N.getLang();
          if (l) return l;
        }
        if (typeof window.SNC_LANG === 'function') {
          const l = window.SNC_LANG();
          if (l) return l;
        }
        const docLang = document.documentElement && (document.documentElement.getAttribute('lang') || document.documentElement.getAttribute('data-lang'));
        if (docLang) return docLang;
      }
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem('snc.lang.v1') || localStorage.getItem('snc.home.lang');
        if (saved) return saved;
      }
    } catch (e) {}
    return 'zh-CN';
  }

  function synthesizeQuestionCueEn(question) {
    if (!question || typeof question !== 'string') return '';
    const cleaned = question
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/["""'<>]/g, '')
      .trim()
      .slice(0, 60);
    if (!cleaned) return '';

    const rules = [
      { re: /(love|heart|romance|partner|marriage|relationship|爱|情|恋|婚|伴侣|缘)/i, cue: 'subtle motif of glowing crimson silk threads, mirrored silhouettes, and quiet emotional resonance' },
      { re: /(career|work|job|study|exam|business|startup|project|future|事业|工作|升职|创业|学业|前途)/i, cue: 'ascending stone stairways, astronomical elevation scales, and dramatic architectural depth suggesting breakthrough' },
      { re: /(wealth|money|finance|invest|deal|fortune|财|钱|投资|收益|生意)/i, cue: 'subtle accents of antique bronze star-coins, delicate gold-leaf glints, and grounded monolithic masonry' },
      { re: /(choice|decision|path|direction|lost|crossroad|选择|抉择|方向|迷茫|去留)/i, cue: 'forked misty stone bridges, a distant coastal beacon, and tension between twin luminous paths' },
      { re: /(health|calm|peace|sleep|heal|anxiety|stress|健康|情绪|平静|治愈|焦虑)/i, cue: 'generous serene negative space, tranquil mirror water, and gentle restorative pale moonlight' }
    ];
    for (let i = 0; i < rules.length; i++) {
      if (rules[i].re.test(cleaned)) {
        return `atmospheric undertone echoing "${cleaned}", with ${rules[i].cue}`;
      }
    }
    return `poetic visual metaphor echoing "${cleaned}" in quiet symbolic negative space`;
  }

  function buildCanvasPromptEn({ realm = 'tarot', specOrHex, reversed = false, question = '' } = {}) {
    const normalizedRealm = String(realm || 'tarot').trim().toLowerCase();
    const isYijing =
      normalizedRealm === 'yijing' ||
      normalizedRealm === 'iching' ||
      normalizedRealm === 'hexagram' ||
      normalizedRealm === '易经' ||
      normalizedRealm === '周易';

    const styleHeader =
      'Masterpiece Eastern dark-fantasy concept art fusing Chinese ink-wash architecture, Song-dynasty blue-green mineral landscape painting, and intricate Baroque celestial copperplate etching';
    const qualityTail =
      'mineral pigment on fine xuan paper texture paired with precision engraved brass details, epic architectural depth, cinematic volumetric mist, pure composition, no text, no letters, no watermark';

    const segments = [styleHeader];

    if (isYijing) {
      const { style, hexName } = resolvePalaceEntry(specOrHex);
      const enMeta = YIJING_PALACE_EN[style.name] || YIJING_PALACE_EN['乾宫'];
      const enTitle = (specOrHex && typeof specOrHex === 'object' && (specOrHex.nameEn || specOrHex.titleEn)) || hexName || enMeta.nameEn;
      segments.push(`I-Ching "${enTitle}" (${enMeta.nameEn}) motif: ${style.architectureEn}`);
      segments.push(`atmosphere of ${enMeta.atmosphereEn}`);
      segments.push(`Song-dynasty mineral color palette of ${enMeta.paletteEn}`);
      if (reversed) {
        segments.push('changing-line tension composition: low brooding mist, subtly tilted mirror reflection, high-contrast chiaroscuro rim light and mysterious fissure glow');
      } else {
        segments.push(`harmonious upright composition: ${enMeta.lightingEn}, balanced negative space interwoven with fine brass celestial lines`);
      }
    } else {
      const { key, entry, label } = resolveTarotEntry(specOrHex);
      const enTitle = (specOrHex && typeof specOrHex === 'object' && (specOrHex.nameEn || specOrHex.titleEn || specOrHex.en)) || '';
      const cardTag = enTitle ? `Major Arcana ${key} (${enTitle}) scene: ` : (label ? `Major Arcana ${key} scene: ` : `Major Arcana ${key} scene: `);
      segments.push(`${cardTag}${entry.sceneEn}`);
      if (reversed) {
        segments.push('reversed emotional lighting: slightly tilted brooding perspective, fractured mirror reflections, subdued desaturated chiaroscuro backlighting, lingering mist and introspective tension');
      } else {
        segments.push('upright ceremonial lighting: solemn balanced classical perspective, luminous celestial clarity, intricate engraved astronomical instruments');
      }
    }

    const qCue = synthesizeQuestionCueEn(question);
    if (qCue) segments.push(qCue);
    segments.push(qualityTail);

    return segments.filter(Boolean).join(', ').replace(/,\s*,+/g, ', ').trim();
  }

  /**
   * 合成可直接送入画布绘图框的高质量概念词（自动按当前界面语言切换中 / 英文提示词）
   * @param {Object} params
   * @param {'tarot'|'yijing'} params.realm - 占卜体系（'tarot' 或 'yijing'）
   * @param {string|number|Object} params.specOrHex - 塔罗牌号/对象，或易经卦象对象（含 palace 字段）/八宫名
   * @param {boolean} [params.reversed=false] - 正逆位或动变逆势情绪倾向
   * @param {string} [params.question=''] - 用户所问
   * @param {string} [params.lang] - 显式指定语言；省略时自动读取当前界面语言（非中文默认输出高质量英文提示词）
   * @returns {string} 纯净概念艺术提示词
   */
  function buildCanvasPrompt({ realm = 'tarot', specOrHex, reversed = false, question = '', lang } = {}) {
    const activeLang = detectActiveLang(lang);
    if (!/^zh/i.test(activeLang)) {
      return buildCanvasPromptEn({ realm, specOrHex, reversed, question });
    }
    return buildCanvasPromptZh({ realm, specOrHex, reversed, question });
  }

  function buildCanvasPromptZh({ realm = 'tarot', specOrHex, reversed = false, question = '' } = {}) {
    const normalizedRealm = String(realm || 'tarot').trim().toLowerCase();
    const isYijing =
      normalizedRealm === 'yijing' ||
      normalizedRealm === 'iching' ||
      normalizedRealm === 'hexagram' ||
      normalizedRealm === '易经' ||
      normalizedRealm === '周易';

    const styleHeader =
      '大师级东方暗黑奇幻概念原画，融合中式水墨建筑、宋代青绿山水设色与巴洛克星象铜版画精细蚀刻线条';
    const qualityTail =
      '矿物颜料宣纸肌理与精密金属镌刻质感并存，史诗级空间纵深，电影级体积光雾，纯粹画面构图，无任何文字、字母与水印';

    const questionCue = synthesizeQuestionCue(question);
    const segments = [styleHeader];

    if (isYijing) {
      const { style, hexName, extraImagery } = resolvePalaceEntry(specOrHex);
      const hexPrefix = hexName ? `易经「${hexName}」（${style.name}·${style.element}）意象：` : `${style.name}（${style.element}）山水意象：`;

      segments.push(`${hexPrefix}${style.architectureMotif}`);
      if (extraImagery) {
        segments.push(`卦象格局暗合${extraImagery}`);
      }
      segments.push(`气象氛围为${style.weatherAtmosphere}`);
      segments.push(`设色采用${style.mineralPalette}的宋代青绿矿物色系`);

      if (reversed) {
        segments.push(
          `动变逆势构图：冷冽暗涌雾霭压低天际，水面映出微倾倒影，光影收束为高对比暗黑奇幻逆光与悬疑裂隙感`
        );
      } else {
        segments.push(
          `本卦正象构图：气韵沉稳开阔，${style.lightingKey}，山水留白与星象铜线浑然一体`
        );
      }
    } else {
      const { key, entry, label } = resolveTarotEntry(specOrHex);
      const cardTag = label ? `大阿卡纳 ${key}「${label}」场景：` : `大阿卡纳 ${key} 核心场景：`;

      segments.push(`${cardTag}${entry.sceneZh}`);
      segments.push(`色调基调为${entry.paletteMood}`);

      if (reversed) {
        segments.push(
          `逆位情绪光影：采用略微倾斜的压迫式透视与破碎镜面水影，${entry.lightingKey}转为幽微低饱和暗影逆光，空气弥漫隐秘裂隙、滞重雾气与内省暗流`
        );
      } else {
        segments.push(
          `正位秩序光影：庄重平衡的古典建筑透视，${entry.lightingKey}，天象星轨与器物细节清晰澄明`
        );
      }
    }

    if (questionCue) {
      segments.push(questionCue);
    }

    segments.push(qualityTail);

    return segments
      .filter(Boolean)
      .join('，')
      .replace(/，+/g, '，')
      .replace(/：，/g, '：')
      .trim();
  }

  const API = {
    TAROT_PROMPTS,
    YIJING_PALACE_STYLES,
    YIJING_PALACE_EN,
    buildCanvasPrompt,
    buildCanvasPromptZh,
    buildCanvasPromptEn
  };

  if (typeof window !== 'undefined') {
    window.SNC_ORACLE_ART_PROMPTS = API;
  } else if (global) {
    global.SNC_ORACLE_ART_PROMPTS = API;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = API;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);