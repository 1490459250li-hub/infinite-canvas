/* ==========================================================================
 * oracle-jp-almanac.js — Stage C 日本文化术数引擎（100% 离线）
 * 1. UTC+9（JST）旧历六曜（先勝・友引・先負・仏滅・大安・赤口，闰月沿用前月号数）
 * 2. 九星気学（年星 / 月星 / 日星 · 一白水星～九紫火星 + 方位吉凶）
 * 3. 和纸朱印 おみくじ（24 支完整传统御神签 · 6 级吉凶 + 5 项分签 + 和歌汉诗）
 * Policy : 100% Offline · MITNC-1.0 Clean-Room Implementation
 * Depends: optional window.Solar (lunar.min.js)
 * Global : window.SNC_JP_ALMANAC
 * ========================================================================== */
(function (global) {
  'use strict';

  /* ── 1. 六曜元表（现代天保历通例：(旧暦月 + 旧暦日) % 6） ────────────── */
  var ROKUYO_META = [
    {
      idx: 0, key: 'daian', isDaian: true, score: 5,
      ja: '大安', zh: '大安', ko: '대안', en: 'Daian',
      hoursJa: '終日万事吉', hoursZh: '终日万事皆吉', hoursKo: '종일 만사 대길', hoursEn: 'Auspicious all day',
      noteJa: '大いに安し。何事においても吉とされ、新しい創作や門出に最良の日。',
      noteZh: '大安诸事皆宜，气场澄明顺遂，最适开启新创作与重要决定。',
      noteEn: 'Great peace — auspicious throughout the entire day for new beginnings.'
    },
    {
      idx: 1, key: 'shakko', isDaian: false, score: 2,
      ja: '赤口', zh: '赤口', ko: '적구', en: 'Shakkō',
      hoursJa: '11:00–13:00 のみ吉', hoursZh: '唯午时 11:00–13:00 吉', hoursKo: '정오(11~13시)만 길', hoursEn: 'Favorable 11:00–13:00 only',
      noteJa: '午の刻（11〜13時）のみ吉。朝夕は慎重に構え、刃物や焦りを避ける日。',
      noteZh: '唯午时前后两小时清吉，朝夕宜稳守细节、避开争执与急躁。',
      noteEn: 'Only midday (11:00–13:00) is favorable; move calmly in morning and evening.'
    },
    {
      idx: 2, key: 'sensho', isDaian: false, score: 4,
      ja: '先勝', zh: '先胜', ko: '선승', en: 'Senshō',
      hoursJa: '午前吉・午後凶', hoursZh: '午前吉 · 午后宜静', hoursKo: '오전 길 · 오후 신중', hoursEn: 'Morning favorable · Afternoon cautious',
      noteJa: '先んずれば即ち勝つ。午前中に肝要な作業を片付け、午後は整えに充てると吉。',
      noteZh: '先发制胜，重要推进宜安排在上午完成，午后转为收尾与沉淀。',
      noteEn: 'Early action succeeds — handle key work before noon and refine afterward.'
    },
    {
      idx: 3, key: 'tomobiki', isDaian: false, score: 3,
      ja: '友引', zh: '友引', ko: '우인', en: 'Tomobiki',
      hoursJa: '朝夕吉・昼（11–13時）凶', hoursZh: '朝夕吉 · 正午暂歇', hoursKo: '아침·저녁 길 · 정오 휴식', hoursEn: 'Morning & evening good · Midday quiet',
      noteJa: '良き縁を友に引く日。朝と夕刻が晴れやかで、昼間は一息入れるのが調和。',
      noteZh: '喜事相引、宜会友协作；朝夕清吉，正午前后宜稍作小憩。',
      noteEn: 'Draws companions together — best in morning and evening; pause at noon.'
    },
    {
      idx: 4, key: 'senbu', isDaian: false, score: 3,
      ja: '先負', zh: '先负', ko: '선부', en: 'Senbu',
      hoursJa: '午前凶・午後吉', hoursZh: '午前静守 · 午后转吉', hoursKo: '오전 정중 · 오후 길', hoursEn: 'Morning quiet · Afternoon favorable',
      noteJa: '急がず慌てず午後を待つ日。午前は下準備に専念し、午後から一気に花開く。',
      noteZh: '先静后动，上午宜筹备蓄力切忌操切，午后运势渐朗顺势而为。',
      noteEn: 'Patience wins — prepare quietly in the morning; momentum rises in the afternoon.'
    },
    {
      idx: 5, key: 'butsumetsu', isDaian: false, score: 1,
      ja: '仏滅', zh: '佛灭', ko: '불멸', en: 'Butsumetsu',
      hoursJa: '静養・内省・整理向き', hoursZh: '宜静修内省与断舍离', hoursKo: '정양·성찰·정리에 적합', hoursEn: 'Best for rest, reflection & clearing',
      noteJa: '万象いったん無に帰す節目の日。不要を削ぎ落とし、次なる芽吹きに備える静寂の時。',
      noteZh: '旧气归寂之日，适合清零杂念、复盘整理与静修蓄能，静待新局。',
      noteEn: 'A quiet reset day — clear clutter, reflect deeply, and prepare for renewal.'
    }
  ];

  /* ── 2. 九星気学元表（一白水星 ～ 九紫火星 · 宋瓷敦煌矿石低饱和色阶） ──── */
  var NINE_STARS = [
    null,
    { num: 1, ja: '一白水星', zh: '一白水星', ko: '일백수성', en: '1 White Water',  el: '水', elEn: 'Water', dirJa: '北',   dirZh: '正北', dirEn: 'North',     color: '#85a8cc', tipJa: '柔軟な知性と静かな浸透力。対話と学びが開運の鍵。', tipZh: '柔水涵智，宜深思交流、以柔克刚。', tipEn: 'Fluid insight and quiet diplomacy open doors.' },
    { num: 2, ja: '二黒土星', zh: '二黑土星', ko: '이흑토성', en: '2 Black Earth',  el: '土', elEn: 'Earth', dirJa: '南西', dirZh: '西南', dirEn: 'Southwest', color: '#c4a678', tipJa: '堅実な積み上げと慈愛。基礎固めが後の実りを支える。', tipZh: '厚土笃行，宜稳扎根基、耐心耕耘。', tipEn: 'Steady craftsmanship and patient nurturing pay off.' },
    { num: 3, ja: '三碧木星', zh: '三碧木星', ko: '삼벽목성', en: '3 Jade Wood',    el: '木', elEn: 'Wood',  dirJa: '東',   dirZh: '正东', dirEn: 'East',      color: '#7eb89e', tipJa: '春雷の如き閃きと行動力。新しい試みに勢いあり。', tipZh: '春雷震动，灵感迸发，宜果断试新。', tipEn: 'Fresh sparks and swift initiative bring breakthroughs.' },
    { num: 4, ja: '四緑木星', zh: '四绿木星', ko: '사록목성', en: '4 Green Wood',   el: '木', elEn: 'Wood',  dirJa: '南東', dirZh: '东南', dirEn: 'Southeast', color: '#6ea895', tipJa: '風のように縁と情報を運ぶ星。調和と信頼が整う。', tipZh: '巽风和畅，利于联络合作与声望传播。', tipEn: 'Harmonious winds carry good news and alliances.' },
    { num: 5, ja: '五黄土星', zh: '五黄土星', ko: '오황토성', en: '5 Yellow Earth', el: '土', elEn: 'Earth', dirJa: '中央', dirZh: '中宫', dirEn: 'Center',    color: '#d4b67c', tipJa: '万象の中心に座す帝王の星。主軸を定め動じぬ器量。', tipZh: '中宫厚德，宜统摄大局、戒急戒躁。', tipEn: 'Centered sovereignty — anchor your core before acting.' },
    { num: 6, ja: '六白金星', zh: '六白金星', ko: '육백금성', en: '6 White Metal',  el: '金', elEn: 'Metal', dirJa: '北西', dirZh: '西北', dirEn: 'Northwest', color: '#cfd7e3', tipJa: '天の気品を帯びる完成の星。高い志と端正な実行力。', tipZh: '乾金刚健，宜精益求精、礼敬长辈与师友。', tipEn: 'Refined discipline and high standards elevate your craft.' },
    { num: 7, ja: '七赤金星', zh: '七赤金星', ko: '칠적금성', en: '7 Red Metal',    el: '金', elEn: 'Metal', dirJa: '西',   dirZh: '正西', dirEn: 'West',      color: '#d68678', tipJa: '悦びと美意識の星。語らい・芸術・余白が福を招く。', tipZh: '兑泽喜悦，利于审美表达、欢谈与收获。', tipEn: 'Joy, eloquence, and aesthetic charm attract grace.' },
    { num: 8, ja: '八白土星', zh: '八白土星', ko: '팔백토성', en: '8 White Earth',  el: '土', elEn: 'Earth', dirJa: '北東', dirZh: '东北', dirEn: 'Northeast', color: '#c8a66b', tipJa: '山のように揺るがぬ転換の星。節目を変革の好機に。', tipZh: '艮山笃止，正值转折蓄势，宜守正谋变。', tipEn: 'Mountain stillness — a pivotal threshold for lasting change.' },
    { num: 9, ja: '九紫火星', zh: '九紫火星', ko: '구자화성', en: '9 Purple Fire',  el: '火', elEn: 'Fire',  dirJa: '南',   dirZh: '正南', dirEn: 'South',     color: '#b497cf', tipJa: '明晰な直観と華やぎの星。美・知性・情熱が輝く日。', tipZh: '离火昭明，直觉敏锐，最利艺术绽放与明断。', tipEn: 'Radiant clarity — illumination, vision, and artistic brilliance.' }
  ];

  /* ── 3. 24 支传统和纸御神签库（6 级吉凶 · 古印泥朱/青瓷/黛墨矿石色阶） ── */
  var TIERS = {
    daikichi: { key: 'daikichi', rank: 6, ja: '大吉', zh: '大吉', ko: '대길', en: 'Great Blessing',  color: '#a84838' },
    kichi:    { key: 'kichi',    rank: 5, ja: '吉',   zh: '吉',   ko: '길',   en: 'Blessing',        color: '#9a5b44' },
    chukichi: { key: 'chukichi', rank: 4, ja: '中吉', zh: '中吉', ko: '중길', en: 'Middle Blessing', color: '#8c6f38' },
    shokichi: { key: 'shokichi', rank: 3, ja: '小吉', zh: '小吉', ko: '소길', en: 'Small Blessing',  color: '#527364' },
    suekichi: { key: 'suekichi', rank: 2, ja: '末吉', zh: '末吉', ko: '말길', en: 'Future Blessing', color: '#586c82' },
    kyo:      { key: 'kyo',      rank: 1, ja: '凶',   zh: '凶',   ko: '흉',   en: 'Caution',         color: '#63606c' }
  };

  var KANJI_NUMS = [
    '', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '二十一', '二十二', '二十三', '二十四'
  ];

  // 紧凑可读数据格式：[num, tierKey, poemJa, poemZh, poemEn, noteJa, noteZh, noteEn, [wish, love, work, wealth, health] (each [ja, zh, en])]
  var OMIKUJI_RAW = [
    [1, 'daikichi',
      '朝づく日 雲間を分けて さし出づる 光あまねき 春の山里',
      '朝日破云出，清辉遍春山。万象皆明朗，前途自宽平。',
      'Dawn parts the mist above the spring hills; clear radiance warms every path ahead.',
      '雲が晴れ渡るように、温めてきた構想が一気に形を成す瑞兆。誠実な一歩が大きな実りを呼ぶ。',
      '如拨云见日，蓄势已久的构想正迎来明朗盛景，诚意迈步自有丰收。',
      'Clouds part for long-nurtured visions; sincere action brings abundant harvest.',
      [['叶う・思わぬ助力あり', '如愿得助，顺遂成就', 'Fulfilled with timely help'],
       ['真心の通う良縁', '真心相印，良缘渐近', 'Sincere bond deepens'],
       ['才覚が認められ飛躍', '才华显露，顺势跃升', 'Craft recognized; strong leap'],
       ['実り豊か・分かち合いで増す', '财流丰沛，善施益广', 'Abundant; grows through generosity'],
       ['気力充実・晴れやか', '元气充盈，神清气爽', 'Vibrant and clear']]],
    [2, 'daikichi',
      '松が枝に 鶴の巣ごもる 静けさや 千代の栄えを 告ぐる朝風',
      '青松栖白鹤，朝风报千秋。基深叶自茂，德厚福长留。',
      'A crane nests in ancient pine; the morning breeze foretells enduring flourishing.',
      '確かな土台の上に揺るぎない幸運が宿る。焦らず丁寧な仕事を重ねれば、長く愛される成果に。',
      '深厚根基托起持久佳运，沉心精雕细琢，必成经久流传之作。',
      'Lasting fortune rests on deep roots; patient excellence builds enduring work.',
      [['時を得て大きく叶う', '得时大成，毋须急躁', 'Grandly fulfilled in time'],
       ['穏やかで末永い絆', '温润长久，相敬如宾', 'Serene and lasting bond'],
       ['信頼が集まり大任を託さる', '众望所归，堪当大任', 'Trust gathers around your craft'],
       ['堅実に蓄え増す', '稳健蓄积，渐成丰盈', 'Steady and lasting prosperity'],
       ['すこやか・養生が効く', '安康稳健，调养见效', 'Strong and well-balanced']]],
    [3, 'daikichi',
      '白玉の 露を宿せる 蓮葉に 澄みたる月の 影ぞうつれる',
      '莲叶承玉露，明月映清波。心澄尘自净，妙悟涌灵河。',
      'Clear dew on a lotus leaf mirrors the bright moon — pure vision yields effortless grace.',
      '感性と直観が冴え渡る絶好期。迷いが消え、最も美しい答えが自然と浮かび上がる。',
      '灵感与直觉澄明通透，迷雾尽散，最契合的妙解正自然浮现。',
      'Clarity and intuition shine; the most graceful answer reveals itself naturally.',
      [['心澄ませば速やかに叶う', '澄心静意，速得佳音', 'Realized swiftly with clear focus'],
       ['気品ある美しき縁', '清雅知音，心神契合', 'Graceful meeting of minds'],
       ['独創が光り評価高まる', '独创生辉，备受赞誉', 'Originality shines brightly'],
       ['良き巡り合わせあり', '机缘巧合，进益顺畅', 'Fortunate flow arrives'],
       ['心身ともに軽やか', '身心轻安，作息调匀', 'Lightness of body and mind']]],
    [4, 'daikichi',
      '追い風を 帆にいっぱいに 孕みつつ 鏡の海を 渡る白舟',
      '轻帆乘顺风，明镜渡沧海。心定志无偏，万里一瞬至。',
      'Full sails catch a fair wind across a mirror sea; steady helm reaches distant shores.',
      '環境全体が味方する追い風の運気。大胆な発想を胸に、伸びやかに舵を切ってよし。',
      '天时地利皆成助力，不妨舒展格局，果敢掌舵驶向更广阔之境。',
      'Fair winds align with your course; steer boldly toward wider horizons.',
      [['思い通りに運ぶ', '顺风顺水，所愿皆通', 'Moves smoothly as hoped'],
       ['爽やかな進展あり', '明朗进展，喜讯频传', 'Refreshing forward step'],
       ['新天地にて大いに栄える', '开拓新境，势如破竹', 'Thrives in new territory'],
       ['巡りよく豊かな実り', '流通顺畅，回报可观', 'Brisk, rewarding returns'],
       ['活力に満ち快調', '精力饱满，状态极佳', 'Full of vitality']]],
    [5, 'daikichi',
      '百花の 咲き誇る野に 蝶舞いて 香りゆたかに 満つる昼どき',
      '百花竞春野，彩蝶舞晴昼。耕耘终有报，满园皆芬芳。',
      'Blossoms open across sunlit fields; past cultivation now blooms in full fragrance.',
      'これまでの努力が一斉に開花する慶びの兆し。人との分かち合いがさらなる福を引き寄せる。',
      '昔日点滴耕耘迎来齐放花期，与同好共享所成更添佳运。',
      'Past efforts bloom together; sharing joy multiplies your good fortune.',
      [['予想以上の良果を得る', '喜出望外，硕果盈枝', 'Exceeds expectations'],
       ['華やぎと温もりに満つ', '暖意融融，佳期可待', 'Warm and blossoming'],
       ['協働により大きく成就', '众力协同，大放异彩', 'Collaboration crowns success'],
       ['思いがけぬ実益あり', '意外喜获，财气兴旺', 'Unexpected welcome gain'],
       ['良好・笑顔が良薬', '康泰舒畅，心宽体健', 'Healthy; joy restores energy']]],
    [6, 'kichi',
      '谷川の せせらぎ清く 岩を越え やがて大河に 注ぐ行く末',
      '清溪越磐石，终汇大江流。不辞微步远，功到自然成。',
      'A clear mountain stream winds past stones to join the great river — persistence prevails.',
      '着実な歩みが確実に道を開く。小さな障りも水のようにしなやかに越えてゆける。',
      '细水长流、穿石成川，保持当下节奏，小阻自可柔韧化解。',
      'Steady flow overcomes small stones; stay consistent and the river widens.',
      [['焦らず続ければ叶う', '持之以恒，必见成效', 'Achieved through steady care'],
       ['誠実さが信頼を育む', '以诚相待，情谊渐深', 'Honesty nurtures trust'],
       ['丁寧な仕事が評価を呼ぶ', '精工细作，口碑渐隆', 'Thoughtful work earns praise'],
       ['節度を守れば安定', '量入为出，安稳有余', 'Stable with mindful balance'],
       ['規律ある暮らしで安泰', '作息有序，身心安稳', 'Steady with good rhythm']]],
    [7, 'kichi',
      '秋風に 稲穂の波の 黄金色 刈り入れ近き 里の賑わい',
      '秋风拂金穗，丰年在眼前。莫忘初耕苦，收成倍甘甜。',
      'Golden rice ears sway in the autumn breeze — harvest nears for patient hands.',
      '実りの季節が目前に迫る。仕上げのひと手間を惜しまぬことで完成度が格段に高まる。',
      '成果近在咫尺，最后收尾再添一分细致，成品将格外醇厚。',
      'Harvest is close; an extra touch of care in finishing elevates everything.',
      [['程なく良き報せ届く', '佳音将至，水到渠成', 'Good news arrives soon'],
       ['温かな実りを結ぶ', '瓜熟蒂落，安暖可期', 'Warm fulfillment matures'],
       ['積み重ねが成果に結実', '厚积薄发，收获满满', 'Accumulated work bears fruit'],
       ['手堅い実益あり', '脚踏实地，收益稳妥', 'Solid, earned reward'],
       ['概ね良好・冷えに注意', '大致安康，注意保暖', 'Good; guard against chill']]],
    [8, 'kichi',
      '山桜 霞の奥に ほころびて 尋ぬる人に 香をば送れる',
      '山樱隐轻霞，幽香引客来。不争闹市艳，自有知音寻。',
      'Mountain blossoms open softly in mist, sending fragrance to those who truly seek.',
      '派手さよりも本質を磨くことで、真に価値を知る人との出会いが訪れる。',
      '不逐浮华而专精内核，真正懂你的知音与机遇自会循香而来。',
      'Polish substance over noise; those who value depth will find you.',
      [['静かに願えば通ず', '静心以求，自得回响', 'Answered quietly and surely'],
       ['趣の合う良き出会い', '志趣相投，渐入佳境', 'Kindred spirit appears'],
       ['専門性が光る時期', '专精之处，渐显锋芒', 'Deep expertise shines'],
       ['質を重んじれば吉', '重质不贪多，财稳', 'Quality brings steady gain'],
       ['穏やか・深呼吸を忘れず', '平和稳健，宜多舒怀', 'Calm; remember to breathe']]],
    [9, 'kichi',
      '夜の空 雲を払いて 冴え渡る 北斗の星ぞ 道を照らせる',
      '夜空澄星斗，明指引归途。心中存准绳，行远不迷津。',
      'Clouds clear to reveal the North Star — an inner compass illuminates the night road.',
      '進むべき指針が明確になる。枝葉を払い、最も大切な一軸に集中すれば揺るぎない。',
      '方向明晰如北斗，删繁就简守住核心主轴，前行自有定力。',
      'Your compass is clear; trim distractions and follow your true north.',
      [['方針を定めれば叶う', '定准方向，顺势可达', 'Realized once focus is set'],
       ['言葉にすることで近づく', '坦诚表达，渐趋明朗', 'Honest words draw you closer'],
       ['計画通りに進行', '按图索骥，稳步推进', 'Progresses right on plan'],
       ['見通し良好・計画的に', '眉目清晰，宜有章法', 'Clear outlook with planning'],
       ['良・良質な睡眠を', '安好，宜保充足睡眠', 'Well; prioritize deep sleep']]],
    [10, 'kichi',
      '竹林の 涼風渡る 縁側で 汲み交わす茶の 香り穏やか',
      '修竹纳凉风，清茶对幽轩。心闲无俗扰，处处见真趣。',
      'Cool breeze moves through bamboo as tea is poured — unhurried calm brings quiet joy.',
      '心の余白が良運を呼び込む。肩の力を抜き、身近な美しさや対話を大切にすると整う。',
      '留白与松弛反生妙运，放缓紧绷心弦，日常微光中自有灵感。',
      'Ease and breathing room invite fortune; savor quiet craft and conversation.',
      [['自然体で臨めば吉', '顺其自然，反得其美', 'Flows well without forcing'],
       ['心地よい安らぎの縁', '轻松自在，细水长流', 'Comfortable, warm ease'],
       ['無理をせず質を高めよ', '劳逸结合，质感更佳', 'Unhurried focus lifts quality'],
       ['穏当・無駄遣い控えめに', '平顺安稳，微节即丰', 'Balanced; avoid impulse spend'],
       ['健やか・散歩が吉', '身心舒畅，散步尤宜', 'Healthy; walks refresh you']]],
    [11, 'chukichi',
      '春浅き 梅のつぼみの ほころびて 雪解け水に 影を映せり',
      '早春梅初绽，疏影照融溪。寒尽生机发，佳期渐可期。',
      'Early plum buds open above melting snow — warmth is returning step by step.',
      '冬が終わり春の気配が確かに届く頃。今はまだ七分咲きでも、焦らず育てれば満開へ。',
      '寒意渐退、新芽初萌，虽未至全盛，耐心养护必迎花开满枝。',
      'Winter recedes and buds open; nurture early momentum without rushing.',
      [['時を待てば次第に叶う', '静待花开，渐次圆满', 'Unfolds steadily with time'],
       ['ゆっくり育つ優しい縁', '徐徐升温，贵在耐心', 'Grows gently over time'],
       ['下地作りが実を結ぶ', '铺垫得力，渐入佳境', 'Preparation begins paying off'],
       ['少しずつ上向き', '循序渐进，缓步回升', 'Gradually rising'],
       ['回復基調・無理は禁物', '渐趋向好，忌过劳', 'Recovering; pace yourself']]],
    [12, 'chukichi',
      '高嶺より 望めば遠き 里の灯も 一歩重ねて たどり着くべし',
      '远灯映高岭，步履积成程。勿叹路迢递，行行自渐明。',
      'Distant village lights seem far from the ridge, yet each steady step brings them close.',
      '目標はやや高く見えても、段階を刻めば必ず届く。今日の小さな達成を祝う心が鍵。',
      '目标虽远但路径清晰，拆分为每日可触之步，积跬步以至千里。',
      'The summit feels distant only at a glance; break the climb into joyful steps.',
      [['段階を踏んで成就', '分步推进，终得所愿', 'Achieved stage by stage'],
       ['誠意を重ねて実る', '点滴用心，久必动人', 'Patience earns affection'],
       ['地道な検証が武器に', '扎实推敲，渐显优势', 'Methodical rigor wins'],
       ['着実に整う', '稳扎稳打，收支渐佳', 'Steadily improving'],
       ['安定・足腰を労われ', '安稳，宜舒展筋骨', 'Stable; stretch and rest well']]],
    [13, 'chukichi',
      '夕焼けの 染むる川面に 渡り鳥 翼そろえて 明日へ翔び立つ',
      '晚霞映江水，归雁齐翼飞。同心借风势，明朝更晴明。',
      'Birds align their wings over a sunset river — shared rhythm carries you into tomorrow.',
      '一人の力に閉じず、他者の視点を取り入れることで視界が開ける。素直な相談が吉。',
      '莫独坐苦思，多听良友异见或跨界切磋，豁然开朗就在转念间。',
      'Welcome fresh perspectives; collaboration lifts your work further than solitude.',
      [['人の助言で道開く', '借听良言，柳暗花明', 'Wise counsel opens the way'],
       ['語らいが距離を縮む', '坦率交流，心意相通', 'Open dialogue brings closeness'],
       ['チームワークで好転', '协同配合，事半功倍', 'Teamwork accelerates results'],
       ['情報交換にヒントあり', '互通有无，暗藏良机', 'Good insight from peers'],
       ['まずまず・気分転換を', '尚佳，适时换境舒心', 'Good; refresh your scenery']]],
    [14, 'chukichi',
      '古き書を ひもとく窓に 柔らかな 日差し差し込み 知恵を授くる',
      '晴窗展古卷，暖日照墨痕。温故生新悟，匠心自不凡。',
      'Soft sunlight falls across old pages — revisiting timeless craft sparks fresh invention.',
      '過去の経験や古典の中に、今の課題を解くヒントが眠る。温故知新の姿勢が実りをもたらす。',
      '回望经典或旧日笔记，温故知新往往藏着破解当下瓶颈的金钥。',
      'Revisit foundations and classic references; timeless wisdom unlocks today’s puzzle.',
      [['基本に立ち返れば叶う', '回归本心，顺理成章', 'Return to basics and succeed'],
       ['旧知との縁に温もり', '故人温情，倍感妥帖', 'Warmth from familiar ties'],
       ['学び直しが飛躍の礎', '深研打磨，奠定高阶', 'Deep study builds mastery'],
       ['堅実・知への投資は吉', '稳健，益智之资可投', 'Wise to invest in skill'],
       ['良好・目の休養を', '安好，注意护眼歇息', 'Good; rest your eyes']]],
    [15, 'chukichi',
      '雨上がり 石畳濡れ 虹の橋 ほのかに掛かる 夕暮れの街',
      '新雨润青石，微虹挂暮天。尘嚣初洗净，佳色自翩跹。',
      'After rain, wet cobblestones gleam beneath a faint rainbow — renewal follows clearing.',
      'ちょっとした停滞の後、爽やかな転換が訪れる。過去のこだわりを手放すほど軽やかに進める。',
      '短暂阴郁过后正逢晴朗转机，放下旧执念，轻装前行更见妙境。',
      'A gentle turning point arrives after rain; release old friction to move lightly.',
      [['転機を経て好転', '微转之后，渐入坦途', 'Turns bright after a shift'],
       ['誤解解け穏やかに', '冰释前嫌，言笑晏晏', 'Clear skies after clouds'],
       ['工夫一つで見違える', '略换思路，焕然一新', 'A clever tweak transforms it'],
       ['出費の後に巡り戻る', '先舍后得，流转自衡', 'Returns after mindful outlay'],
       ['次第に快調へ', '渐复轻爽，气色转佳', 'Brightening steadily']]],
    [16, 'shokichi',
      '軒端より 落ちるしずくの 音静か 小さき器 満ちるをぞ待つ',
      '檐角滴清露，静候小盏盈。莫嫌进步微，聚滴终成溪。',
      'Quiet raindrops fall from the eaves, filling a small vessel drop by steady drop.',
      '大きな変化は急には見えぬが、確かな蓄積が進んでいる。日々の小さな喜びを掬い上げよ。',
      '大势未骤变，然点滴积累皆非虚功，珍惜眼下微小而确切的进展。',
      'Quiet progress fills the vessel drop by drop; honor small daily wins.',
      [['小さくとも確かな実り', '小有所成，切忌贪急', 'Modest yet real progress'],
       ['さりげない気遣いが吉', '润物细无声，重在细节', 'Gentle gestures matter most'],
       ['足元を整える好機', '精修细节，稳固基础', 'Great time to polish details'],
       ['節約と工夫で安泰', '精打细算，安稳无虞', 'Safe with modest thrift'],
       ['小康・冷たい飲物控えめに', '平顺，饮食宜温润', 'Fair; favor warm nourishment']]],
    [17, 'shokichi',
      '霧深き 朝の林に 鳥の声 見えずとも道 確かに続けり',
      '晨林轻雾绕，鸟鸣引幽径。虽未见全貌，步稳自无惊。',
      'Birdsong echoes through morning mist — even before the full view clears, the path holds firm.',
      '先行きすべてが見通せなくとも、足元の一歩は確か。霧が晴れるまで慌てず歩調を保て。',
      '远景尚有轻雾，不必焦虑全貌，踏实走好眼前看得清的一步即可。',
      'You need not see the whole valley yet; trust the clear step right beneath your feet.',
      [['遅れて届く吉報', '虽稍迟缓，终有回音', 'Arrives gently in due course'],
       ['焦らず自然の成り行きに', '顺其节奏，莫强求速', 'Let warmth develop naturally'],
       ['仮説検証を重ねて吉', '小步试探，稳中求进', 'Iterate calmly and verify'],
       ['現状維持が最善', '守成保稳，不宜冒进', 'Maintain steady ground'],
       ['平穏・早寝早起き吉', '平和，早睡养神为佳', 'Calm; keep early rest']]],
    [18, 'shokichi',
      '庭の隅 名もなき草の 小さき花 誰知らずとも 凛と咲きたり',
      '幽庭无名草，寂然绽微花。不求众人瞩，自守一分雅。',
      'A tiny unnamed flower blooms quietly in the garden corner — serene dignity needs no applause.',
      '外の評価を気にしすぎず、自分だけの美意識を貫く時。静かなこだわりがやがて魅力になる。',
      '不必过度在意喧嚣评判，安守内心审美与本分，沉静质感终会发光。',
      'Stay true to your own aesthetic without chasing applause; quiet integrity lasts.',
      [['控えめな望みから叶う', '由微处起，渐见欢喜', 'Humbler hopes bloom first'],
       ['飾らぬ素顔が好印象', '本色示人，自有清欢', 'Authenticity charms quietly'],
       ['裏方の工夫が後で効く', '暗处打磨，日后见功', 'Quiet groundwork pays later'],
       ['小さく堅実に守る', '细水长流，守稳为宜', 'Small, safe steps'],
       ['可・心を緩める時間を', '平平安康，适度放空', 'Steady; give the mind rest']]],
    [19, 'shokichi',
      '夕凪の 浜に拾いし 桜貝 掌のなかに 淡き光あり',
      '晚潮静海滨，拾得樱花贝。微光掌中暖，珍重即清欢。',
      'At calm dusk you find a pale pink shell — gentle beauty awaits observant eyes.',
      '身近なところに小さな幸運が潜む。遠くへ求めず、手元にある資源を見直すと新たな発見。',
      '莫舍近求远，重新审视手边已有素材与旧藏，常能生出意外巧思。',
      'Look closely at what is already in hand; overlooked treasures spark new ideas.',
      [['身近な工夫で整う', '就地取材，巧思可成', 'Solved with what is at hand'],
       ['優しさに気づく時', '留心身边细微暖意', 'Notice quiet kindness nearby'],
       ['既存資産の再活用が吉', '复用旧积，事半功倍', 'Refining existing work shines'],
       ['小さき得あり', '偶有小获，知足常乐', 'Small pleasant windfall'],
       ['良・湯船で温めて吉', '安好，温浴舒缓尤佳', 'Good; warm rest restores']]],
    [20, 'suekichi',
      '冬木立 枝は寂しく 見ゆれども 土の底には 春の根の張る',
      '寒林枝虽疏，深土暗盘根。莫道今朝静，明春色更深。',
      'Winter branches look bare above, yet deep beneath the earth spring roots grow strong.',
      '今は表に見える結果より、内面の充実を養う時期。焦りを手放せば後に大きな実りが待つ。',
      '眼下重在暗处扎根而非急于显露，守住耐心，后劲将远超预期。',
      'Quiet inner growth matters more than visible speed right now; spring rewards deep roots.',
      [['後に大きく開ける', '先蓄后发，后运可期', 'Blooms richly later on'],
       ['急がば回れ・時間を味方に', '欲速不达，时间作证', 'Time is your quiet ally'],
       ['基礎研究・仕込みに最適', '深耕沉淀，莫急求成', 'Ideal for deep groundwork'],
       ['今は蓄え・投資は慎重に', '宜守不宜攻，留足余粮', 'Preserve reserves carefully'],
       ['冷えと疲労に早めの養生', '注意保暖，勿透支精力', 'Guard warmth and rest early']]],
    [21, 'suekichi',
      '遠雷の 音のみ響き まだ降らぬ 空を見上げて 傘をば備う',
      '远雷微动响，未雨先绸缪。心闲备蓑笠，云过任悠游。',
      'Distant thunder hints at change; preparing an umbrella early turns any shower into peace.',
      '先を見越した備えが運を守る。予定にゆとりを持たせ、代替案を用意すれば安心して進める。',
      '未雨绸缪、预留缓冲余地，多备一重稳妥预案则进退皆从容。',
      'Foresight protects your peace; leave margin and prepare a calm fallback.',
      [['備えあれば末に叶う', '有备无患，终得安成', 'Fulfilled once well prepared'],
       ['言葉選びを丁寧に', '温言细语，免生小隙', 'Choose words with care'],
       ['確認とバックアップが吉', '复核细节，备妥预案', 'Double-check and back up'],
       ['突発出費に備え堅実に', '留有余地，财务稳健', 'Keep a sensible buffer'],
       ['季節の変わり目に注意', '换季添衣，防微杜渐', 'Mind seasonal shifts']]],
    [22, 'suekichi',
      '峠道 ひと息入れて 振り返る 越え来し山の 思わぬ高さ',
      '山坳暂歇步，回望始知高。且饮清泉水，再赴下一程。',
      'Pausing at the mountain pass, you look back and marvel at how far you have already climbed.',
      '中だるみを感じたら、まずこれまで歩んできた軌跡を認めよ。一服の休息が後半の力となる。',
      '行至中段若觉微倦，不妨驻足回望已走过的长路，小憩片刻后运更朗。',
      'Pause to honor how far you have come; brief rest powers the second half.',
      [['一休みして後に進展', '小憩蓄力，后程转顺', 'Advances well after rest'],
       ['距離感を保つと穏やか', '适度留白，更觉舒适', 'Healthy space brings ease'],
       ['棚卸しと整理が吉', '阶段复盘，轻装再发', 'Review and tidy up first'],
       ['無駄を見直す好機', '梳理开支，去冗存精', 'Trim unneeded overhead'],
       ['休養優先で回復', '优先休养，元气速复', 'Rest brings quick renewal']]],
    [23, 'kyo',
      '荒波に 小舟を出すを ひと日待ち 港の灯りで 網をば繕う',
      '风急莫轻渡，且泊静港灯。细补渔网隙，晴朝满载归。',
      'Do not launch a small boat into rough surf today — mend your nets by harbor light for tomorrow’s clear sea.',
      '凶とは「今は動くより守れ」という優しい戒め。無理押しを避け道具と心を整えれば、却って災いを福に転ずる。',
      '「凶」并非厄运，而是提醒今日宜守不宜冲；安心修缮工具与节奏，避险即转吉。',
      'Caution is a gentle harbor sign: postpone risky leaps, mend your tools, and turn restraint into strength.',
      [['今は控え、機を改めよ', '暂缓强求，择晴再启', 'Wait for calmer skies'],
       ['感情の揺れに流されぬこと', '冷静沉心，莫因小事争执', 'Pause before reacting'],
       ['新規着手より保守点検', '宜检修防漏，忌仓促冒进', 'Audit and repair rather than rush'],
       ['大きな出費・契約は延期', '大额决策宜缓，守财为先', 'Postpone major outlays'],
       ['無理厳禁・静養を最優先', '切忌熬夜硬撑，静养为上', 'Prioritize gentle rest']]],
    [24, 'kyo',
      '曇り空 星は隠れて 見えねども 雲の上には 変わらぬ光',
      '云深星暂隐，非是光已消。静心待风起，苍穹仍朗照。',
      'Though clouds veil the stars tonight, their timeless light shines unchanged above the mist.',
      '一時的な曇り模様に心を曇らせる必要はない。余計な荷を下ろし静かに過ごせば、明朝には晴れ間が戻る。',
      '阴云遮星只是一时气象，莫因短暂滞涩自我否定，卸下杂负静候晴空。',
      'Cloud cover is temporary; shed extra weight and wait calmly for clear weather.',
      [['焦りを手放せば転じる', '放下焦躁，静待转机', 'Release urgency; skies clear'],
       ['沈黙と傾聴が誤解を防ぐ', '少言多听，以静制动', 'Quiet listening avoids friction'],
       ['手を広げず一点に絞れ', '收缩战线，切忌贪多', 'Narrow scope; simplify'],
       ['財布の紐を引き締めて吉', '谨慎守成，忌冲动消费', 'Guard resources tightly'],
       ['心を温め早めに休め', '早休养神，避开喧嚣', 'Rest early and stay warm']]]
  ];

  /* ── 工具函数 ───────────────────────────────────────────────────────────── */
  function resolveSolarLib() {
    if (global.Solar && typeof global.Solar.fromYmd === 'function') return global.Solar;
    try {
      if (global.parent && global.parent !== global && global.parent.Solar) return global.parent.Solar;
    } catch (_) {}
    return null;
  }

  // 严格按日本标准时 UTC+9（JST）提取公历年月日
  function toJstYmd(input) {
    if (input && typeof input === 'object' && !(input instanceof Date) && isFinite(input.year)) {
      return { year: Number(input.year), month: Number(input.month), day: Number(input.day) };
    }
    var d = input instanceof Date ? input : new Date(input || Date.now());
    var jst = new Date(d.getTime() + 9 * 3600000);
    return {
      year: jst.getUTCFullYear(),
      month: jst.getUTCMonth() + 1,
      day: jst.getUTCDate()
    };
  }

  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  /* ── 1. UTC+9 六曜解算 ─────────────────────────────────────────────────── */
  function getRokuyo(dateOrYmd) {
    var ymd = toJstYmd(dateOrYmd);
    var SolarLib = resolveSolarLib();
    var lunarMonth = ymd.month, lunarDay = ymd.day, isLeap = false, lunarLabel = '';
    if (SolarLib) {
      try {
        var sol = SolarLib.fromYmd(ymd.year, ymd.month, ymd.day);
        var lun = sol.getLunar();
        var lm = lun.getMonth();
        isLeap = lm < 0;
        // 日本天保历通例：闰月沿用前月号数（Math.abs(lm)）
        lunarMonth = Math.abs(lm);
        lunarDay = lun.getDay();
        lunarLabel = (isLeap ? '閏' : '') + lun.getMonthInChinese() + '月' + lun.getDayInChinese();
      } catch (_) {}
    }
    var idx = ((lunarMonth + lunarDay) % 6 + 6) % 6;
    var meta = ROKUYO_META[idx];
    return Object.assign({}, meta, {
      jstDateStr: ymd.year + '-' + pad2(ymd.month) + '-' + pad2(ymd.day),
      lunarMonth: lunarMonth,
      lunarDay: lunarDay,
      isLeapMonth: isLeap,
      lunarLabel: lunarLabel
    });
  }

  /* ── 2. 九星気学解算 ───────────────────────────────────────────────────── */
  function parseStarNum(str) {
    var m = String(str || '').match(/[一二三四五六七八九]/);
    if (!m) return 5;
    var map = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    return map[m[0]] || 5;
  }

  function toDayNum(y, m, d) {
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
  }

  function nearestJiaZiDayNum(sol) {
    var lun = sol.getLunar();
    var idx = lun.getDayGanIndex() !== undefined
      ? ((lun.getDayGanIndex() * 6 - lun.getDayZhiIndex() * 5) % 60 + 60) % 60
      : 0;
    // 60干支序号：求距 sol 最近的甲子日（-29..+30 天）
    var gzIdx = 0;
    for (var k = 0; k < 60; k++) {
      if ((k % 10) === lun.getDayGanIndex() && (k % 12) === lun.getDayZhiIndex()) { gzIdx = k; break; }
    }
    var delta = gzIdx <= 30 ? -gzIdx : (60 - gzIdx);
    return toDayNum(sol.getYear(), sol.getMonth(), sol.getDay()) + delta;
  }

  /* 精确日家九星解算（阳遁顺行自冬至最近甲子起一白，阴遁逆行自夏至最近甲子起九紫，
     严格跨公历年追踪前一个冬/夏至甲子日，根治 lunar.min.js 240 天半年跨年 +5 星跳变 Bug） */
  function calcJpDayNineStar(ymd, SolarLib) {
    try {
      var target = toDayNum(ymd.year, ymd.month, ymd.day);
      var anchors = [];
      for (var yr = ymd.year - 1; yr <= ymd.year + 1; yr++) {
        var jq = SolarLib.fromYmd(yr, 6, 15).getLunar().getJieQiTable();
        if (jq && jq['冬至']) anchors.push({ day: nearestJiaZiDayNum(jq['冬至']), yang: true });
        if (jq && jq['夏至']) anchors.push({ day: nearestJiaZiDayNum(jq['夏至']), yang: false });
      }
      anchors.sort(function (a, b) { return a.day - b.day; });
      var active = null;
      for (var i = 0; i < anchors.length; i++) {
        if (anchors[i].day <= target) active = anchors[i];
        else break;
      }
      if (!active) return 5;
      var diff = target - active.day;
      if (active.yang) {
        return (diff % 9) + 1; // 阳遁：甲子起一白顺行 1..9
      }
      return 9 - (diff % 9);   // 阴遁：甲子起九紫逆行 9..1
    } catch (_) {
      return 5;
    }
  }

  function getNineStar(dateOrYmd) {
    var ymd = toJstYmd(dateOrYmd);
    var SolarLib = resolveSolarLib();
    var yNum = 5, mNum = 5, dNum = 5;
    if (SolarLib) {
      try {
        var sol = SolarLib.fromYmd(ymd.year, ymd.month, ymd.day);
        var lun = sol.getLunar();
        if (lun.getYearNineStar) yNum = parseStarNum(lun.getYearNineStar().toString());
        if (lun.getMonthNineStar) mNum = parseStarNum(lun.getMonthNineStar().toString());
        dNum = calcJpDayNineStar(ymd, SolarLib);
      } catch (_) {}
    }
    return {
      jstDateStr: ymd.year + '-' + pad2(ymd.month) + '-' + pad2(ymd.day),
      year: NINE_STARS[yNum],
      month: NINE_STARS[mNum],
      day: NINE_STARS[dNum]
    };
  }

  /* ── 3. おみくじ抽签 ───────────────────────────────────────────────────── */
  function hydrateSlip(raw) {
    var num = raw[0];
    var tier = TIERS[raw[1]] || TIERS.kichi;
    var cats = raw[8];
    var catKeys = ['wish', 'love', 'work', 'wealth', 'health'];
    var fortunes = {};
    for (var i = 0; i < 5; i++) {
      fortunes[catKeys[i]] = { ja: cats[i][0], zh: cats[i][1], en: cats[i][2] };
    }
    return {
      num: num,
      numKanji: '第' + (KANJI_NUMS[num] || num) + '番',
      tier: tier,
      poemJa: raw[2],
      poemZh: raw[3],
      poemEn: raw[4],
      noteJa: raw[5],
      noteZh: raw[6],
      noteEn: raw[7],
      fortunes: fortunes
    };
  }

  function drawOmikuji(opts) {
    opts = opts || {};
    var idx;
    if (typeof opts.slipNum === 'number' && opts.slipNum >= 1 && opts.slipNum <= OMIKUJI_RAW.length) {
      idx = opts.slipNum - 1;
    } else if (typeof opts.seed === 'number') {
      idx = Math.abs(Math.floor(opts.seed)) % OMIKUJI_RAW.length;
    } else {
      idx = Math.floor(Math.random() * OMIKUJI_RAW.length);
    }
    var slip = hydrateSlip(OMIKUJI_RAW[idx]);
    var d = opts.date instanceof Date ? opts.date : new Date();
    var rokuyo = getRokuyo(d);
    var nineStar = getNineStar(d);

    var summary = [
      '御神籤：' + slip.numKanji + ' · ' + slip.tier.ja + '（' + slip.tier.en + '）',
      '和歌／詩文：' + slip.poemJa + ' / ' + slip.poemZh,
      '五項分籤：願望(' + slip.fortunes.wish.ja + ') · 恋愛(' + slip.fortunes.love.ja + ') · 仕事(' + slip.fortunes.work.ja + ') · 金運(' + slip.fortunes.wealth.ja + ') · 健康(' + slip.fortunes.health.ja + ')',
      '日本旧暦六曜（JST）：' + rokuyo.ja + '（' + rokuyo.hoursJa + '）',
      '九星気学：日星 ' + nineStar.day.ja + '（定宮：' + nineStar.day.dirJa + '）· 年星 ' + nineStar.year.ja
    ].join('\n');

    return {
      oracleType: 'omikuji',
      slip: slip,
      rokuyo: rokuyo,
      nineStar: nineStar,
      chartSummary: summary
    };
  }

  global.SNC_JP_ALMANAC = {
    ROKUYO_META: ROKUYO_META,
    NINE_STARS: NINE_STARS,
    TIERS: TIERS,
    SLIP_COUNT: OMIKUJI_RAW.length,
    toJstYmd: toJstYmd,
    getRokuyo: getRokuyo,
    getNineStar: getNineStar,
    drawOmikuji: drawOmikuji
  };
})(typeof window !== 'undefined' ? window : globalThis);
