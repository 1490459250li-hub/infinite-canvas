/**
 * yijing-64-data.js
 * 双界占卜网页系统 · 里世界《周易》64卦全量离线数据池
 * 规范：bits 自下而上 [初爻, 二爻, 三爻, 四爻, 五爻, 上爻]，1=阳爻(—)，0=阴爻(--)
 * 星象：依宋代《苏州石刻天文图》十二星次与二十八宿星官次舍配属
 */
(function (root) {
  "use strict";

  const TRIGRAMS_META = {
    乾: { name: "乾", trigramIcon: "trigram-heaven", symbol: "☰", nature: "天 · 刚健", element: "金", xiantianDir: "正南", bits: [1, 1, 1], binKey: "111" },
    兑: { name: "兑", trigramIcon: "trigram-lake", symbol: "☱", nature: "泽 · 喜悦", element: "金", xiantianDir: "东南", bits: [1, 1, 0], binKey: "110" },
    离: { name: "离", trigramIcon: "trigram-fire", symbol: "☲", nature: "火 · 光明", element: "火", xiantianDir: "正东", bits: [1, 0, 1], binKey: "101" },
    震: { name: "震", trigramIcon: "trigram-thunder", symbol: "☳", nature: "雷 · 动发", element: "木", xiantianDir: "东北", bits: [1, 0, 0], binKey: "100" },
    巽: { name: "巽", trigramIcon: "trigram-wind", symbol: "☴", nature: "风 · 顺入", element: "木", xiantianDir: "西南", bits: [0, 1, 1], binKey: "011" },
    坎: { name: "坎", trigramIcon: "trigram-water", symbol: "☵", nature: "水 · 险陷", element: "水", xiantianDir: "正西", bits: [0, 1, 0], binKey: "010" },
    艮: { name: "艮", trigramIcon: "trigram-mountain", symbol: "☶", nature: "山 · 笃止", element: "土", xiantianDir: "西北", bits: [0, 0, 1], binKey: "001" },
    坤: { name: "坤", trigramIcon: "trigram-earth", symbol: "☷", nature: "地 · 厚载", element: "土", xiantianDir: "正北", bits: [0, 0, 0], binKey: "000" }
  };

  const BY_NUM = [
    {
      num: 1, binKey: "111111", name: "乾", fullName: "乾为天",
      upperTrigram: "乾", lowerTrigram: "乾", palace: "乾宫",
      bits: [1, 1, 1, 1, 1, 1], cnStation: "实沈", cnXiu: "觜 参",
      judgmentCn: "乾：元，亨，利，贞。",
      tuanSummary: "六阳纯健，天行不息，创始亨通而贵在守正不亢。",
      yaoLines: [
        "初九：潜龙，勿用。",
        "九二：见龙在田，利见大人。",
        "九三：君子终日乾乾，夕惕若，厉无咎。",
        "九四：或跃在渊，无咎。",
        "九五：飞龙在天，利见大人。",
        "上九：亢龙有悔。"
      ],
      innerKeywords: "纯阳 · 健行",
      innerVerse: "日躔实沈，参伐横空曜纯阳；六龙御天行健不息，首出庶物而万国咸宁。",
      innerOracle: "大势刚健当兴，宜自强不息而审时进退，切忌过满生亢。"
    },
    {
      num: 2, binKey: "000000", name: "坤", fullName: "坤为地",
      upperTrigram: "坤", lowerTrigram: "坤", palace: "坤宫",
      bits: [0, 0, 0, 0, 0, 0], cnStation: "析木", cnXiu: "尾 箕",
      judgmentCn: "坤：元，亨，利牝马之贞。君子有攸往，先迷后得主，利。西南得朋，东北丧朋。安贞，吉。",
      tuanSummary: "六阴至顺，厚德载物，顺承天道而不争先则安贞获吉。",
      yaoLines: [
        "初六：履霜，坚冰至。",
        "六二：直，方，大，不习无不利。",
        "六三：含章可贞。或从王事，无成有终。",
        "六四：括囊，无咎无誉。",
        "六五：黄裳，元吉。",
        "上六：龙战于野，其血玄黄。"
      ],
      innerKeywords: "厚载 · 顺承",
      innerVerse: "日宿析木，尾箕垂芒映重阴；大地含弘静默育化，顺承乾元而万物资生。",
      innerOracle: "宜守静顺势，借力而行勿强出头，以宽厚笃实筑牢根基。"
    },
    {
      num: 3, binKey: "100010", name: "屯", fullName: "水雷屯",
      upperTrigram: "坎", lowerTrigram: "震", palace: "坎宫",
      bits: [1, 0, 0, 0, 1, 0], cnStation: "星纪", cnXiu: "斗 牛",
      judgmentCn: "屯：元，亨，利，贞。勿用，有攸往，利建侯。",
      tuanSummary: "雷动险下，万物始生而盈塞未畅，宜立主经纶不可躁进。",
      yaoLines: [
        "初九：磐桓，利居贞，利建侯。",
        "六二：屯如邅如，乘马班如。匪寇婚媾，女子贞不字，十年乃字。",
        "六三：即鹿无虞，惟入于林中，君子几不如舍，往吝。",
        "六四：乘马班如，求婚媾，往吉，无不利。",
        "九五：屯其膏，小贞吉，大贞凶。",
        "上六：乘马班如，泣血涟如。"
      ],
      innerKeywords: "草昧 · 经纶",
      innerVerse: "斗牛寒凝，星纪初转云雷作；嫩芽破冻顶石而起，草昧屯难正待经纶。",
      innerOracle: "万事开头维艰，切忌急躁冒进，宜先立规矩广结贤助。"
    },
    {
      num: 4, binKey: "010001", name: "蒙", fullName: "山水蒙",
      upperTrigram: "艮", lowerTrigram: "坎", palace: "离宫",
      bits: [0, 1, 0, 0, 0, 1], cnStation: "玄枵", cnXiu: "女 虚",
      judgmentCn: "蒙：亨。匪我求童蒙，童蒙求我。初筮告，再三渎，渎则不告。利贞。",
      tuanSummary: "山下出泉，蒙昧初启，贵在诚心求教、循序果行育德。",
      yaoLines: [
        "初六：发蒙，利用刑人，用说桎梏，以往吝。",
        "九二：包蒙吉，纳妇吉，子克家。",
        "六三：勿用取女，见金夫，不有躬，无攸利。",
        "六四：困蒙，吝。",
        "六五：童蒙，吉。",
        "上九：击蒙，不利为寇，利御寇。"
      ],
      innerKeywords: "启蒙 · 养正",
      innerVerse: "玄枵寒深，女虚微照山下泉；蒙雾未开清流始泄，诚心问道自见澄明。",
      innerOracle: "局势尚有迷雾，宜虚心向明师请益，戒除轻率与反复试探。"
    },
    {
      num: 5, binKey: "111010", name: "需", fullName: "水天需",
      upperTrigram: "坎", lowerTrigram: "乾", palace: "坤宫",
      bits: [1, 1, 1, 0, 1, 0], cnStation: "娵訾", cnXiu: "室 壁",
      judgmentCn: "需：有孚，光亨，贞吉。利涉大川。",
      tuanSummary: "云升天上待时降雨，刚健而不轻犯险，笃信待时终得大亨。",
      yaoLines: [
        "初九：需于郊，利用恒，无咎。",
        "九二：需于沙，小有言，终吉。",
        "九三：需于泥，致寇至。",
        "六四：需于血，出自穴。",
        "九五：需于酒食，贞吉。",
        "上六：入于穴，有不速之客三人来，敬之终吉。"
      ],
      innerKeywords: "待时 · 守孚",
      innerVerse: "室壁含润，娵訾云气升碧霄；险水在前乾健不躁，饮食宴乐静候天时。",
      innerOracle: "时机尚未完全成熟，宜养精蓄锐、沉着等待，水到自可渠成。"
    },
    {
      num: 6, binKey: "010111", name: "讼", fullName: "天水讼",
      upperTrigram: "乾", lowerTrigram: "坎", palace: "离宫",
      bits: [0, 1, 0, 1, 1, 1], cnStation: "降娄", cnXiu: "奎 娄",
      judgmentCn: "讼：有孚，窒惕，中吉，终凶。利见大人，不利涉大川。",
      tuanSummary: "天水违行，上刚下险而生争端，知止于中则吉，终讼必凶。",
      yaoLines: [
        "初六：不永所事，小有言，终吉。",
        "九二：不克讼，归而逋，其邑人三百户，无眚。",
        "六三：食旧德，贞厉，终吉，或从王事，无成。",
        "九四：不克讼，复即命，渝安贞，吉。",
        "九五：讼，元吉。",
        "上九：或锡之鞶带，终朝三褫之。"
      ],
      innerKeywords: "违行 · 慎始",
      innerVerse: "奎娄分度，天行西北水东倾；两势相背是非乃起，作事谋始方免终凶。",
      innerOracle: "易生意见分歧或口舌之争，宜退让和解、寻求公断，切莫缠斗到底。"
    },
    {
      num: 7, binKey: "010000", name: "师", fullName: "地水师",
      upperTrigram: "坤", lowerTrigram: "坎", palace: "坎宫",
      bits: [0, 1, 0, 0, 0, 0], cnStation: "大梁", cnXiu: "胃 昴",
      judgmentCn: "师：贞，丈人，吉无咎。",
      tuanSummary: "地中有水，聚众行险，必以德望老成者统御、严明纪律方吉。",
      yaoLines: [
        "初六：师出以律，否臧凶。",
        "九二：在师中，吉无咎，王三锡命。",
        "六三：师或舆尸，凶。",
        "六四：师左次，无咎。",
        "六五：田有禽，利执言，无咎。长子帅师，弟子舆尸，贞凶。",
        "上六：大君有命，开国承家，小人勿用。"
      ],
      innerKeywords: "容民 · 律众",
      innerVerse: "大梁耀兵，胃昴精聚地中泉；一阳统众以正行险，出师有律乃克有功。",
      innerOracle: "面对硬仗须统一号令、严守章法，委任经验老道之人掌舵方胜。"
    },
    {
      num: 8, binKey: "000010", name: "比", fullName: "水地比",
      upperTrigram: "坎", lowerTrigram: "坤", palace: "坤宫",
      bits: [0, 0, 0, 0, 1, 0], cnStation: "大梁", cnXiu: "昴 毕",
      judgmentCn: "比：吉。原筮元永贞，无咎。不宁方来，后夫凶。",
      tuanSummary: "水润大地，众阴亲附一阳，诚信辅仁而及早结盟则吉。",
      yaoLines: [
        "初六：有孚比之，无咎。有孚盈缶，终来有它，吉。",
        "六二：比之自内，贞吉。",
        "六三：比之匪人。",
        "六四：外比之，贞吉。",
        "九五：显比，王用三驱，失前禽。邑人不诫，吉。",
        "上六：比之无首，凶。"
      ],
      innerKeywords: "亲辅 · 择交",
      innerVerse: "昴毕含泽，清流遍润厚坤原；众星拱极相亲无间，先机归附后至失期。",
      innerOracle: "利于合作联盟与凝聚人心，择善而从且行动宜早，切忌犹豫错失良机。"
    },
    {
      num: 9, binKey: "111011", name: "小畜", fullName: "风天小畜",
      upperTrigram: "巽", lowerTrigram: "乾", palace: "巽宫",
      bits: [1, 1, 1, 0, 1, 1], cnStation: "实沈", cnXiu: "觜 参",
      judgmentCn: "小畜：亨。密云不雨，自我西郊。",
      tuanSummary: "风行天上，以柔畜刚而力尚微，蓄势未足但渐聚可通。",
      yaoLines: [
        "初九：复自道，何其咎，吉。",
        "九二：牵复，吉。",
        "九三：舆说辐，夫妻反目。",
        "六四：有孚，血去惕出，无咎。",
        "九五：有孚挛如，富以其邻。",
        "上九：既雨既处，尚德载，妇贞厉。月几望，君子征凶。"
      ],
      innerKeywords: "懿文 · 微蓄",
      innerVerse: "风旋实沈，密云西起未成霖；以柔蓄刚势犹积微，修文蓄德以待雷雨。",
      innerOracle: "阻力虽小但蓄积未满，宜精进细节、温和斡旋，不宜强行突破。"
    },
    {
      num: 10, binKey: "110111", name: "履", fullName: "天泽履",
      upperTrigram: "乾", lowerTrigram: "兑", palace: "艮宫",
      bits: [1, 1, 0, 1, 1, 1], cnStation: "鹑火", cnXiu: "柳 星",
      judgmentCn: "履虎尾，不咥人，亨。",
      tuanSummary: "上天下泽，以和悦应刚健，谨守礼度如履虎尾而不伤。",
      yaoLines: [
        "初九：素履，往无咎。",
        "九二：履道坦坦，幽人贞吉。",
        "六三：眇能视，跛能履，履虎尾，咥人，凶。武人为于大君。",
        "九四：履虎尾，愬愬，终吉。",
        "九五：夬履，贞厉。",
        "上九：视履考祥，其旋元吉。"
      ],
      innerKeywords: "辨分 · 慎行",
      innerVerse: "柳星高照，上天下泽礼序明；柔悦随刚如履虎尾，敬慎循规乃得安亨。",
      innerOracle: "如临危境或与强者共事，唯有谦和守礼、步步留神，方可化险为夷。"
    },
    {
      num: 11, binKey: "111000", name: "泰", fullName: "地天泰",
      upperTrigram: "坤", lowerTrigram: "乾", palace: "坤宫",
      bits: [1, 1, 1, 0, 0, 0], cnStation: "娵訾", cnXiu: "室 壁",
      judgmentCn: "泰：小往大来，吉亨。",
      tuanSummary: "天气下降、地气上腾，阴阳交感通泰，然须居安防陂。",
      yaoLines: [
        "初九：拔茅茹，以其汇，征吉。",
        "九二：包荒，用冯河，不遐遗，朋亡，得尚于中行。",
        "九三：无平不陂，无往不复，艰贞无咎。勿恤其孚，于食有福。",
        "六四：翩翩不富，以其邻，不戒以孚。",
        "六五：帝乙归妹，以祉元吉。",
        "上六：城复于隍，勿用师。自邑告命，贞吝。"
      ],
      innerKeywords: "交感 · 亨通",
      innerVerse: "日临娵訾，室壁融春天地交；阳气升腾阴气下降，万象开泰而戒满盈。",
      innerOracle: "上下通达、人和气顺，正当大展宏图之际，切记居安思危守稳胜果。"
    },
    {
      num: 12, binKey: "000111", name: "否", fullName: "天地否",
      upperTrigram: "乾", lowerTrigram: "坤", palace: "乾宫",
      bits: [0, 0, 0, 1, 1, 1], cnStation: "鹑尾", cnXiu: "翼 轸",
      judgmentCn: "否之匪人，不利君子贞，大往小来。",
      tuanSummary: "天地不交、上下闭塞，君子宜俭德避难，静待否极泰来。",
      yaoLines: [
        "初六：拔茅茹，以其汇，贞吉亨。",
        "六二：包承，小人吉，大人否亨。",
        "六三：包羞。",
        "九四：有命无咎，畴离祉。",
        "九五：休否，大人吉。其亡其亡，系于苞桑。",
        "上九：倾否，先否后喜。"
      ],
      innerKeywords: "闭塞 · 俭德",
      innerVerse: "翼轸秋肃，鹑尾寒霜天地隔；气机闭塞清浊难融，敛华守正待倾否之时。",
      innerOracle: "沟通受阻、时运暂闭，切勿硬碰消耗，宜收敛锋芒深耕内功待转机。"
    },
    {
      num: 13, binKey: "101111", name: "同人", fullName: "天火同人",
      upperTrigram: "乾", lowerTrigram: "离", palace: "离宫",
      bits: [1, 0, 1, 1, 1, 1], cnStation: "鹑火", cnXiu: "星 张",
      judgmentCn: "同人于野，亨。利涉大川，利君子贞。",
      tuanSummary: "天火同明，以中正公心广结同道，破除私党则无往不利。",
      yaoLines: [
        "初九：同人于门，无咎。",
        "六二：同人于宗，吝。",
        "九三：伏戎于莽，升其高陵，三岁不兴。",
        "九四：乘其墉，弗克攻，吉。",
        "九五：同人，先号咷而后笑。大师克相遇。",
        "上九：同人于郊，无悔。"
      ],
      innerKeywords: "公心 · 和同",
      innerVerse: "星张丽天，离火上炎与乾同；豁达于野无分畛域，志同道合可济大川。",
      innerOracle: "利于跨界协作与求同存异，放下门户私见，以坦诚公心赢得广泛助力。"
    },
    {
      num: 14, binKey: "111101", name: "大有", fullName: "火天大有",
      upperTrigram: "离", lowerTrigram: "乾", palace: "乾宫",
      bits: [1, 1, 1, 1, 0, 1], cnStation: "实沈", cnXiu: "觜 参",
      judgmentCn: "大有：元亨。",
      tuanSummary: "火在天上，普照万物，柔得尊位而上下应之，盛德大业自亨。",
      yaoLines: [
        "初九：无交害，匪咎，艰则无咎。",
        "九二：大车以载，有攸往，无咎。",
        "九三：公用亨于天子，小人弗克。",
        "九四：匪其彭，无咎。",
        "六五：厥孚交如，威如，吉。",
        "上九：自天佑之，吉无不利。"
      ],
      innerKeywords: "丰盛 · 遏扬",
      innerVerse: "日辉实沈，离火高悬照大千；刚健文明丰饶并举，遏恶扬善顺天承休。",
      innerOracle: "资源丰沛、吉运亨通，然盛时更须谦抑守正、善待众人，方保长久。"
    },
    {
      num: 15, binKey: "001000", name: "谦", fullName: "地山谦",
      upperTrigram: "坤", lowerTrigram: "艮", palace: "兑宫",
      bits: [0, 0, 1, 0, 0, 0], cnStation: "星纪", cnXiu: "斗 牛",
      judgmentCn: "谦：亨，君子有终。",
      tuanSummary: "山藏地下，崇高而能自卑，裒多益寡、称物平施，六爻皆吉。",
      yaoLines: [
        "初六：谦谦君子，用涉大川，吉。",
        "六二：鸣谦，贞吉。",
        "九三：劳谦君子，有终，吉。",
        "六四：无不利，撝谦。",
        "六五：不富以其邻，利用侵伐，无不利。",
        "上六：鸣谦，利用行师，征邑国。"
      ],
      innerKeywords: "藏锋 · 有终",
      innerVerse: "斗牛敛光，星纪深山隐厚土；有功不居愈卑愈尊，天道益谦而万事有终。",
      innerOracle: "以退为进、以谦制胜之象，保持低调务实、平允待人，诸事必有善终。"
    },
    {
      num: 16, binKey: "000100", name: "豫", fullName: "雷地豫",
      upperTrigram: "震", lowerTrigram: "坤", palace: "震宫",
      bits: [0, 0, 0, 1, 0, 0], cnStation: "降娄", cnXiu: "奎 娄",
      judgmentCn: "豫：利建侯行师。",
      tuanSummary: "雷出地奋，顺理而动则人心和乐，然须防逸乐沉溺。",
      yaoLines: [
        "初六：鸣豫，凶。",
        "六二：介于石，不终日，贞吉。",
        "六三：盱豫，悔。迟有悔。",
        "九四：由豫，大有得。勿疑，朋盍簪。",
        "六五：贞疾，恒不死。",
        "上六：冥豫，成有渝，无咎。"
      ],
      innerKeywords: "顺动 · 戒逸",
      innerVerse: "降娄春雷，震响厚土万物苏；顺势而起众心悦服，介石早觉不溺欢愉。",
      innerOracle: "氛围轻快、利于启动计划与凝聚人心，但须居安知警，切忌贪图安逸。"
    },
    {
      num: 17, binKey: "100110", name: "随", fullName: "泽雷随",
      upperTrigram: "兑", lowerTrigram: "震", palace: "震宫",
      bits: [1, 0, 0, 1, 1, 0], cnStation: "娵訾", cnXiu: "室 壁",
      judgmentCn: "随：元亨利贞，无咎。",
      tuanSummary: "泽中有雷，刚来下柔，动而悦随，随时变通而不失正道。",
      yaoLines: [
        "初九：官有渝，贞吉。出门交有功。",
        "六二：系小子，失丈夫。",
        "六三：系丈夫，失小子。随有求得，利居贞。",
        "九四：随有获，贞凶。有孚在道，以明，何咎。",
        "九五：孚于嘉，吉。",
        "上六：拘系之，乃从维之。王用亨于西山。"
      ],
      innerKeywords: "随时 · 择善",
      innerVerse: "室壁含雷，泽水息动应天时；弃私从善随方就圆，入晦宴息以养新机。",
      innerOracle: "宜顺应时势灵活调整，主动走出舒适圈结交良师益友，切忌盲从。"
    },
    {
      num: 18, binKey: "011001", name: "蛊", fullName: "山风蛊",
      upperTrigram: "艮", lowerTrigram: "巽", palace: "巽宫",
      bits: [0, 1, 1, 0, 0, 1], cnStation: "降娄", cnXiu: "奎 娄",
      judgmentCn: "蛊：元亨，利涉大川。先甲三日，后甲三日。",
      tuanSummary: "风落山下，积弊腐败已生，审始虑终、大刀阔斧革新则元亨。",
      yaoLines: [
        "初六：干父之蛊，有子，考无咎，厉终吉。",
        "九二：干母之蛊，不可贞。",
        "九三：干父之蛊，小有悔，无大咎。",
        "六四：裕父之蛊，往见吝。",
        "六五：干父之蛊，用誉。",
        "上九：不事王侯，高尚其事。"
      ],
      innerKeywords: "饬弊 · 振新",
      innerVerse: "奎娄回风，山下郁滞积尘生；察其始末涤故鼎新，振民育德而百废俱兴。",
      innerOracle: "旧有隐患或流程积弊已显，不可姑息拖延，须查明根源果断整顿革新。"
    },
    {
      num: 19, binKey: "110000", name: "临", fullName: "地泽临",
      upperTrigram: "坤", lowerTrigram: "兑", palace: "坤宫",
      bits: [1, 1, 0, 0, 0, 0], cnStation: "玄枵", cnXiu: "女 虚",
      judgmentCn: "临：元，亨，利，贞。至于八月有凶。",
      tuanSummary: "二阳浸长，以上临下，教思无穷、容保无疆，且须远虑消长。",
      yaoLines: [
        "初九：咸临，贞吉。",
        "九二：咸临，吉无不利。",
        "六三：甘临，无攸利。既忧之，无咎。",
        "六四：至临，无咎。",
        "六五：知临，大君之宜，吉。",
        "上六：敦临，吉无咎。"
      ],
      innerKeywords: "浸长 · 敦临",
      innerVerse: "日转玄枵，女虚映泽二阳升；春潮渐盛泽及群生，居盛虑衰早防八月。",
      innerOracle: "运势正处上升通道，宜以诚恳与大度亲临推动事务，同时预留长远防线。"
    },
    {
      num: 20, binKey: "000011", name: "观", fullName: "风地观",
      upperTrigram: "巽", lowerTrigram: "坤", palace: "乾宫",
      bits: [0, 0, 0, 0, 1, 1], cnStation: "寿星", cnXiu: "角 亢",
      judgmentCn: "观：盥而不荐，有孚颙若。",
      tuanSummary: "风行地上，周遍省察，以至诚威仪垂范示下而化育人心。",
      yaoLines: [
        "初六：童观，小人无咎，君子吝。",
        "六二：窥观，利女贞。",
        "六三：观我生，进退。",
        "六四：观国之光，利用宾于王。",
        "九五：观我生，君子无咎。",
        "上九：观其生，君子无咎。"
      ],
      innerKeywords: "省察 · 垂范",
      innerVerse: "角亢秋清，寿星行风遍八荒；登高纵览反观己行，盥手存诚而万民仰化。",
      innerOracle: "此刻宜静观全局、反躬自省，莫以局部狭隘视角仓促定论，以身作则方服人。"
    },
    {
      num: 21, binKey: "100101", name: "噬嗑", fullName: "火雷噬嗑",
      upperTrigram: "离", lowerTrigram: "震", palace: "巽宫",
      bits: [1, 0, 0, 1, 0, 1], cnStation: "大火", cnXiu: "氐 房",
      judgmentCn: "噬嗑：亨。利用狱。",
      tuanSummary: "雷电交作，口中有物梗阻，必明察果断咬合去梗方能畅通。",
      yaoLines: [
        "初九：屦校灭趾，无咎。",
        "六二：噬肤灭鼻，无咎。",
        "六三：噬腊肉，遇毒，小吝，无咎。",
        "九四：噬干胏，得金矢，利艰贞，吉。",
        "六五：噬干肉，得黄金，贞厉，无咎。",
        "上九：何校灭耳，凶。"
      ],
      innerKeywords: "去梗 · 明断",
      innerVerse: "大火明威，氐房掣电震秋雷；中梗既除合而通畅，明罚敕法务求中正。",
      innerOracle: "事务中间存在卡点或阻碍，须查清症结、果决清理，软硬兼施方能贯通。"
    },
    {
      num: 22, binKey: "101001", name: "贲", fullName: "山火贲",
      upperTrigram: "艮", lowerTrigram: "离", palace: "艮宫",
      bits: [1, 0, 1, 0, 0, 1], cnStation: "寿星", cnXiu: "角 亢",
      judgmentCn: "贲：亨。小利有攸往。",
      tuanSummary: "山下有火，文采饰质，美其外而勿失其本，归于白贲乃真。",
      yaoLines: [
        "初九：贲其趾，舍车而徒。",
        "六二：贲其须。",
        "九三：贲如濡如，永贞吉。",
        "六四：贲如皤如，白马翰如，匪寇婚媾。",
        "六五：贲于丘园，束帛戋戋，吝，终吉。",
        "上九：白贲，无咎。"
      ],
      innerKeywords: "文质 · 白贲",
      innerVerse: "角亢澄明，山下丹霞映晚林；天文人文交相辉映，繁华落尽复归素朴。",
      innerOracle: "利于形象呈现、艺术审美与细节润色，但切忌华而不实，本质扎实最为要紧。"
    },
    {
      num: 23, binKey: "000001", name: "剥", fullName: "山地剥",
      upperTrigram: "艮", lowerTrigram: "坤", palace: "乾宫",
      bits: [0, 0, 0, 0, 0, 1], cnStation: "大火", cnXiu: "房 心",
      judgmentCn: "剥：不利有攸往。",
      tuanSummary: "五阴剥阳，山附于地而势渐倾，宜顺时静止、厚下安宅保硕果。",
      yaoLines: [
        "初六：剥床以足，蔑贞凶。",
        "六二：剥床以辨，蔑贞凶。",
        "六三：剥之，无咎。",
        "六四：剥床以肤，凶。",
        "六五：贯鱼，以宫人宠，无不利。",
        "上九：硕果不食，君子得舆，小人剥庐。"
      ],
      innerKeywords: "止损 · 硕果",
      innerVerse: "房心霜降，大火西沉万叶凋；孤阳独悬犹留硕果，顺而止之静待春回。",
      innerOracle: "外势走弱、资源易受侵蚀，此时切忌扩张妄动，务须断臂止损、保全核心火种。"
    },
    {
      num: 24, binKey: "100000", name: "复", fullName: "地雷复",
      upperTrigram: "坤", lowerTrigram: "震", palace: "坤宫",
      bits: [1, 0, 0, 0, 0, 0], cnStation: "星纪", cnXiu: "斗 牛",
      judgmentCn: "复：亨。出入无疾，朋来无咎。反复其道，七日来复，利有攸往。",
      tuanSummary: "一阳来复于重坤之下，剥极生机微动，顺势而行则通达。",
      yaoLines: [
        "初九：不远复，无祗悔，元吉。",
        "六二：休复，吉。",
        "六三：频复，厉无咎。",
        "六四：中行独复。",
        "六五：敦复，无悔。",
        "上六：迷复，凶，有灾眚，用行师，终有大败。"
      ],
      innerKeywords: "一阳 · 见心",
      innerVerse: "日极星纪，斗牛回标玄冬；一阳初动于重坤之下，雷蛰地中而见天心。",
      innerOracle: "剥极必复，新机方萌而尚微，宜闭关静养、知错即改，待其自壮。"
    },
    {
      num: 25, binKey: "100111", name: "无妄", fullName: "天雷无妄",
      upperTrigram: "乾", lowerTrigram: "震", palace: "巽宫",
      bits: [1, 0, 0, 1, 1, 1], cnStation: "寿星", cnXiu: "角 亢",
      judgmentCn: "无妄：元，亨，利，贞。其匪正有眚，不利有攸往。",
      tuanSummary: "天下雷行，物与无妄，动合天理诚实无伪则亨，妄念必招灾。",
      yaoLines: [
        "初九：无妄，往吉。",
        "六二：不耕获，不菑畲，则利有攸往。",
        "六三：无妄之灾，或系之牛，行人之得，邑人之灾。",
        "九四：可贞，无咎。",
        "九五：无妄之疾，勿药有喜。",
        "上九：无妄，行有眚，无攸利。"
      ],
      innerKeywords: "至诚 · 守正",
      innerVerse: "角亢高悬，天雷震动涤虚浮；率真顺命不存私计，无妄之行自合乾元。",
      innerOracle: "只问耕耘莫求侥幸，守住本心与正道即可逢凶化吉，妄动强求反易生灾。"
    },
    {
      num: 26, binKey: "111001", name: "大畜", fullName: "山天大畜",
      upperTrigram: "艮", lowerTrigram: "乾", palace: "艮宫",
      bits: [1, 1, 1, 0, 0, 1], cnStation: "鹑尾", cnXiu: "翼 轸",
      judgmentCn: "大畜：利贞，不家食吉，利涉大川。",
      tuanSummary: "天在山中，蕴蓄刚健大德，多识前言往行，蓄极而发可济大业。",
      yaoLines: [
        "初九：有厉，利已。",
        "九二：舆说輹。",
        "九三：良马逐，利艰贞。曰闲舆卫，利有攸往。",
        "六四：童牛之牿，元吉。",
        "六五：豮豕之牙，吉。",
        "上九：何天之衢，亨。"
      ],
      innerKeywords: "厚积 · 笃实",
      innerVerse: "翼轸藏锋，崇山之内蕴穹苍；厚蓄贤能砺兵秣马，蓄极通衢乃见天门。",
      innerOracle: "正值深厚积累期，宜潜心充实学养与资源，暂止躁进，厚积之后必有大通。"
    },
    {
      num: 27, binKey: "100001", name: "颐", fullName: "山雷颐",
      upperTrigram: "艮", lowerTrigram: "震", palace: "巽宫",
      bits: [1, 0, 0, 0, 0, 1], cnStation: "析木", cnXiu: "尾 箕",
      judgmentCn: "颐：贞吉。观颐，自求口实。",
      tuanSummary: "山下有雷，外实中虚象颐口，慎言语、节饮食，自养养人皆宜正。",
      yaoLines: [
        "初九：舍尔灵龟，观我朵颐，凶。",
        "六二：颠颐，拂经，于丘颐，征凶。",
        "六三：拂颐，贞凶，十年勿用，无攸利。",
        "六四：颠颐，吉，虎视眈眈，其欲逐逐，无咎。",
        "六五：拂经，居贞吉，不可涉大川。",
        "上九：由颐，厉吉，利涉大川。"
      ],
      innerKeywords: "慎言 · 颐养",
      innerVerse: "尾箕寒肃，山止雷动象灵颐；吐纳有节自求口实，养正身心而济天下。",
      innerOracle: "当留心言语分寸与身心调养，凡事宜自立谋生、守正知足，莫贪外物诱惑。"
    },
    {
      num: 28, binKey: "011110", name: "大过", fullName: "泽风大过",
      upperTrigram: "兑", lowerTrigram: "巽", palace: "震宫",
      bits: [0, 1, 1, 1, 1, 0], cnStation: "析木", cnXiu: "尾 箕",
      judgmentCn: "大过：栋挠，利有攸往，亨。",
      tuanSummary: "泽灭木，四阳过重而本末弱，非常之时须有独立不惧之担当。",
      yaoLines: [
        "初六：藉用白茅，无咎。",
        "九二：枯杨生稊，老夫得其女妻，无不利。",
        "九三：栋挠，凶。",
        "九四：栋隆，吉，有它吝。",
        "九五：枯杨生华，老妇得其士夫，无咎无誉。",
        "上六：过涉灭顶，凶，无咎。"
      ],
      innerKeywords: "担纲 · 慎微",
      innerVerse: "析木风急，泽水漫林栋宇危；独行不惧白茅慎始，非常之举乃济大过。",
      innerOracle: "负荷过重、结构承压，需以极其审慎的态度调整支点，勇于破格但不逞血气。"
    },
    {
      num: 29, binKey: "010010", name: "坎", fullName: "坎为水",
      upperTrigram: "坎", lowerTrigram: "坎", palace: "坎宫",
      bits: [0, 1, 0, 0, 1, 0], cnStation: "玄枵", cnXiu: "虚 危",
      judgmentCn: "习坎：有孚，维心亨，行有尚。",
      tuanSummary: "水流洊至，重险叠现，唯以中实诚信守心不乱、常德习教方脱险。",
      yaoLines: [
        "初六：习坎，入于坎窞，凶。",
        "九二：坎有险，求小得。",
        "六三：来之坎坎，险且枕，入于坎窞，勿用。",
        "六四：樽酒簋贰，用缶，纳约自牖，终无咎。",
        "九五：坎不盈，祗既平，无咎。",
        "上六：系用徽纆，置于丛棘，三岁不得，凶。"
      ],
      innerKeywords: "重险 · 维心",
      innerVerse: "虚危正北，玄枵玄水重渊深；盈科后进不舍昼夜，至诚维心自出重坎。",
      innerOracle: "正逢波折考验期，越是艰难越要稳住内心信念，步步求实不可慌乱冒险。"
    },
    {
      num: 30, binKey: "101101", name: "离", fullName: "离为火",
      upperTrigram: "离", lowerTrigram: "离", palace: "离宫",
      bits: [1, 0, 1, 1, 0, 1], cnStation: "鹑火", cnXiu: "柳 星",
      judgmentCn: "离：利贞，亨。畜牝牛，吉。",
      tuanSummary: "重明丽正，火必有所附丽方能长燃，中虚柔顺守正乃致光明。",
      yaoLines: [
        "初九：履错然，敬之无咎。",
        "六二：黄离，元吉。",
        "九三：日昃之离，不鼓缶而歌，则大耋之嗟，凶。",
        "九四：突如其来如，焚如，死如，弃如。",
        "六五：出涕沱若，戚嗟若，吉。",
        "上九：王用出征，有嘉折首，获匪其丑，无咎。"
      ],
      innerKeywords: "丽正 · 继明",
      innerVerse: "鹑火中天，柳星双耀重离明；虚心依正不炎不燥，大人继明而照四方。",
      innerOracle: "思路清晰、光彩易显，关键在于找准稳固依托与保持温和心态，切忌急躁焚灼。"
    },
    {
      num: 31, binKey: "001110", name: "咸", fullName: "泽山咸",
      upperTrigram: "兑", lowerTrigram: "艮", palace: "兑宫",
      bits: [0, 0, 1, 1, 1, 0], cnStation: "鹑首", cnXiu: "井 鬼",
      judgmentCn: "咸：亨，利贞，取女吉。",
      tuanSummary: "山上有泽，二气无心而感应相通，虚己受人、守正不私则亨吉。",
      yaoLines: [
        "初六：咸其拇。",
        "六二：咸其腓，凶，居吉。",
        "九三：咸其股，执其随，往吝。",
        "九四：贞吉悔亡，憧憧往来，朋从尔思。",
        "九五：咸其脢，无悔。",
        "上六：咸其辅、颊、舌。"
      ],
      innerKeywords: "无心 · 感通",
      innerVerse: "井鬼清辉，山泽通气两心倾；以虚受人感而遂通，守正无私乃结良缘。",
      innerOracle: "人际与情感感应极佳，宜敞开心扉真诚交流，但切忌思虑过多或浮于口舌。"
    },
    {
      num: 32, binKey: "011100", name: "恒", fullName: "雷风恒",
      upperTrigram: "震", lowerTrigram: "巽", palace: "震宫",
      bits: [0, 1, 1, 1, 0, 0], cnStation: "鹑火", cnXiu: "星 张",
      judgmentCn: "恒：亨，无咎，利贞，利有攸往。",
      tuanSummary: "雷风相与，日月得天久照，立不易方而随道变通，持恒方成。",
      yaoLines: [
        "初六：浚恒，贞凶，无攸利。",
        "九二：悔亡。",
        "九三：不恒其德，或承之羞，贞吝。",
        "九四：田无禽。",
        "六五：恒其德，贞，妇人吉，夫子凶。",
        "上六：振恒，凶。"
      ],
      innerKeywords: "不易 · 久道",
      innerVerse: "星张流辉，雷风相薄历四时；立志不移循序致远，久于其道而天下化成。",
      innerOracle: "胜在长期坚持而非一时冲动，定好方向后稳扎稳打，切忌朝三暮四或急于求成。"
    },
    {
      num: 33, binKey: "001111", name: "遁", fullName: "天山遁",
      upperTrigram: "乾", lowerTrigram: "艮", palace: "乾宫",
      bits: [0, 0, 1, 1, 1, 1], cnStation: "鹑火", cnXiu: "柳 星",
      judgmentCn: "遁：亨，小利贞。",
      tuanSummary: "天下有山，二阴浸长而阳知退避，见几抽身、不恶而严乃真亨。",
      yaoLines: [
        "初六：遁尾，厉，勿用有攸往。",
        "六二：执之用黄牛之革，莫之胜说。",
        "九三：系遁，有疾厉，畜臣妾吉。",
        "九四：好遁，君子吉，小人否。",
        "九五：嘉遁，贞吉。",
        "上九：肥遁，无不利。"
      ],
      innerKeywords: "见几 · 退藏",
      innerVerse: "鹑火西斜，高山仰天二阴生；君子知几抽身远害，不恶而严乃得肥遁。",
      innerOracle: "局势渐显不利，宜主动战略收缩、保留实力，干脆退一步反得从容主动权。"
    },
    {
      num: 34, binKey: "111100", name: "大壮", fullName: "雷天大壮",
      upperTrigram: "震", lowerTrigram: "乾", palace: "坤宫",
      bits: [1, 1, 1, 1, 0, 0], cnStation: "降娄", cnXiu: "奎 娄",
      judgmentCn: "大壮：利贞。",
      tuanSummary: "雷在天上，四阳壮盛，大者正也，须以礼节刚、非礼弗履方免触藩。",
      yaoLines: [
        "初九：壮于趾，征凶，有孚。",
        "九二：贞吉。",
        "九三：小人用壮，君子用罔，贞厉。羝羊触藩，羸其角。",
        "九四：贞吉悔亡，藩决不羸，壮于大舆之輹。",
        "六五：丧羊于易，无悔。",
        "上六：羝羊触藩，不能退，不能遂，无攸利，艰则吉。"
      ],
      innerKeywords: "正壮 · 礼节",
      innerVerse: "降娄仲春，惊雷激荡碧天高；阳气方盛当持正道，非礼弗履莫作触藩羊。",
      innerOracle: "气势强盛、底气充足，切忌意气用事或逞强蛮干，以理驭力方能破壁前行。"
    },
    {
      num: 35, binKey: "000101", name: "晋", fullName: "火地晋",
      upperTrigram: "离", lowerTrigram: "坤", palace: "乾宫",
      bits: [0, 0, 0, 1, 0, 1], cnStation: "娵訾", cnXiu: "室 壁",
      judgmentCn: "晋：康侯用锡马蕃庶，昼日三接。",
      tuanSummary: "明出地上，顺而丽乎大明，柔进上行，才德见赏而步步晋升。",
      yaoLines: [
        "初六：晋如，摧如，贞吉。罔孚，裕无咎。",
        "六二：晋如，愁如，贞吉。受兹介福，于其王母。",
        "六三：众允，悔亡。",
        "九四：晋如鼫鼠，贞厉。",
        "六五：悔亡，失得勿恤，往吉，无不利。",
        "上九：晋其角，维用伐邑，厉吉无咎，贞吝。"
      ],
      innerKeywords: "明出 · 进升",
      innerVerse: "室壁晓开，旭日初升耀广原；顺德明昭自昭其德，昼日三接进取有时。",
      innerOracle: "前景明朗、利于展示才华与争取晋升，保持坦荡胸襟，勿因小得小失分心。"
    },
    {
      num: 36, binKey: "101000", name: "明夷", fullName: "地火明夷",
      upperTrigram: "坤", lowerTrigram: "离", palace: "坎宫",
      bits: [1, 0, 1, 0, 0, 0], cnStation: "寿星", cnXiu: "角 亢",
      judgmentCn: "明夷：利艰贞。",
      tuanSummary: "明入地中，光明受损，内文明而外柔顺，晦明藏智以蒙大难。",
      yaoLines: [
        "初九：明夷于飞，垂其翼。君子于行，三日不食，有攸往，主人有言。",
        "六二：明夷，夷于左股，用拯马壮，吉。",
        "九三：明夷于南狩，得其大首，不可疾贞。",
        "六四：入于左腹，获明夷之心，于出门庭。",
        "六五：箕子之明夷，利贞。",
        "上六：不明晦，初登于天，后入于地。"
      ],
      innerKeywords: "晦明 · 守贞",
      innerVerse: "角亢暮沉，赤日敛光入厚坤；外晦内明隐忍待旦，蒙难守贞终见重明。",
      innerOracle: "外部环境晦暗或暂遭压制，务必低调藏锋、保全自身，坚持底线静待天明。"
    },
    {
      num: 37, binKey: "101011", name: "家人", fullName: "风火家人",
      upperTrigram: "巽", lowerTrigram: "离", palace: "巽宫",
      bits: [1, 0, 1, 0, 1, 1], cnStation: "实沈", cnXiu: "觜 参",
      judgmentCn: "家人：利女贞。",
      tuanSummary: "风自火出，由内及外，言有物而行有恒，齐家正位而后天下定。",
      yaoLines: [
        "初九：闲有家，悔亡。",
        "六二：无攸遂，在中馈，贞吉。",
        "九三：家人嗃嗃，悔厉吉；妇子嘻嘻，终吝。",
        "六四：富家，大吉。",
        "九五：王假有家，勿恤，吉。",
        "上九：有孚威如，终吉。"
      ],
      innerKeywords: "正内 · 恒常",
      innerVerse: "参觜朗清，风自离火出内庭；言行有恒各正其位，恩威并济而家道昌隆。",
      innerOracle: "重心应回归内部治理、团队默契或家庭关系，先安内、明权责，外部自然顺遂。"
    },
    {
      num: 38, binKey: "110101", name: "睽", fullName: "火泽睽",
      upperTrigram: "离", lowerTrigram: "兑", palace: "艮宫",
      bits: [1, 1, 0, 1, 0, 1], cnStation: "星纪", cnXiu: "斗 牛",
      judgmentCn: "睽：小事吉。",
      tuanSummary: "火上泽下，志向乖违，然天地睽而事同，于同中存异可办小事。",
      yaoLines: [
        "初九：悔亡，丧马勿逐，自复；见恶人，无咎。",
        "九二：遇主于巷，无咎。",
        "六三：见舆曳，其牛掣，其人天且劓，无初有终。",
        "九四：睽孤，遇元夫，交孚，厉无咎。",
        "六五：悔亡，厥宗噬肤，往何咎。",
        "上九：睽孤，见豕负涂，载鬼一车，先张之弧，后说之弧，匪寇婚媾，往遇雨则吉。"
      ],
      innerKeywords: "存异 · 化疑",
      innerVerse: "斗牛寒夜，火炎上空泽下流；形异志睽疑影丛生，释弧遇雨而群疑尽解。",
      innerOracle: "易现立场分歧或无端猜忌，不宜强推大事，宜放平心态、解开误会，求小成可吉。"
    },
    {
      num: 39, binKey: "001010", name: "蹇", fullName: "水山蹇",
      upperTrigram: "坎", lowerTrigram: "艮", palace: "兑宫",
      bits: [0, 0, 1, 0, 1, 0], cnStation: "析木", cnXiu: "尾 箕",
      judgmentCn: "蹇：利西南，不利东北；利见大人，贞吉。",
      tuanSummary: "山上有水，前险后止，见险能止方为大智，反身修德并求贤助。",
      yaoLines: [
        "初六：往蹇，来誉。",
        "六二：王臣蹇蹇，匪躬之故。",
        "九三：往蹇，来反。",
        "六四：往蹇，来连。",
        "九五：大蹇，朋来。",
        "上六：往蹇，来硕，吉，利见大人。"
      ],
      innerKeywords: "见险 · 反修",
      innerVerse: "尾箕风雪，山巅积水行路难；见险知止反身修德，广结贤朋共济蹇途。",
      innerOracle: "前方阻力重重，强行硬闯必致困顿，宜暂缓脚步、反思短板并积极寻求外援。"
    },
    {
      num: 40, binKey: "010100", name: "解", fullName: "雷水解",
      upperTrigram: "震", lowerTrigram: "坎", palace: "震宫",
      bits: [0, 1, 0, 1, 0, 0], cnStation: "降娄", cnXiu: "奎 娄",
      judgmentCn: "解：利西南，无所往，其来复吉。有攸往，夙吉。",
      tuanSummary: "雷雨作而百果草木甲坼，险难初解，宜宽赦休养、当行则速行。",
      yaoLines: [
        "初六：无咎。",
        "九二：田获三狐，得黄矢，贞吉。",
        "六三：负且乘，致寇至，贞吝。",
        "九四：解而拇，朋至斯孚。",
        "六五：君子维有解，吉，有孚于小人。",
        "上六：公用射隼于高墉之上，获之，无不利。"
      ],
      innerKeywords: "雷雨 · 纾难",
      innerVerse: "奎娄春分，雷雨交作冰冻开；险结既散万物舒畅，赦过宥罪而夙往获吉。",
      innerOracle: "困局迎来松动与化解之机，若需行动当果断提速，若已无事则宜休养生息。"
    },
    {
      num: 41, binKey: "110001", name: "损", fullName: "山泽损",
      upperTrigram: "艮", lowerTrigram: "兑", palace: "艮宫",
      bits: [1, 1, 0, 0, 0, 1], cnStation: "鹑尾", cnXiu: "翼 轸",
      judgmentCn: "损：有孚，元吉，无咎，可贞，利有攸往。曷之用，二簋可用享。",
      tuanSummary: "山下有泽，损下益上，惩忿窒欲、去浮存诚，损己济时反获大益。",
      yaoLines: [
        "初九：已事遄往，无咎，酌损之。",
        "九二：利贞，征凶，弗损益之。",
        "六三：三人行，则损一人；一人行，则得其友。",
        "六四：损其疾，使遄有喜，无咎。",
        "六五：或益之十朋之龟，弗克违，元吉。",
        "上九：弗损益之，无咎，贞吉，利有攸往，得臣无家。"
      ],
      innerKeywords: "减损 · 存诚",
      innerVerse: "翼轸秋澄，深泽减水崇山安；惩忿窒欲简其繁末，二簋至诚可享天心。",
      innerOracle: "当前宜做减法，克制浮躁欲望、精简不必要开销与负担，舍小利方能得大益。"
    },
    {
      num: 42, binKey: "100011", name: "益", fullName: "风雷益",
      upperTrigram: "巽", lowerTrigram: "震", palace: "巽宫",
      bits: [1, 0, 0, 0, 1, 1], cnStation: "玄枵", cnXiu: "虚 危",
      judgmentCn: "益：利有攸往，利涉大川。",
      tuanSummary: "风雷相助，损上益下而民说无疆，见善则迁、有过则改乃日进。",
      yaoLines: [
        "初九：利用为大作，元吉，无咎。",
        "六二：或益之十朋之龟，弗克违，永贞吉。王用享于帝，吉。",
        "六三：益之用凶事，无咎。有孚中行，告公用圭。",
        "六四：中行，告公从。利用为依迁国。",
        "九五：有孚惠心，勿问元吉。有孚惠我德。",
        "上九：莫益之，或击之，立心勿恒，凶。"
      ],
      innerKeywords: "相益 · 迁善",
      innerVerse: "虚危转阳，风助雷威益群生；损上惠下施舍无倦，迁善改过而福禄自来。",
      innerOracle: "顺风顺水、利于推进重大计划，主动让利于人、吸收良言，必获加倍正向回馈。"
    },
    {
      num: 43, binKey: "111110", name: "夬", fullName: "泽天夬",
      upperTrigram: "兑", lowerTrigram: "乾", palace: "坤宫",
      bits: [1, 1, 1, 1, 1, 0], cnStation: "大梁", cnXiu: "胃 昴",
      judgmentCn: "夬：扬于王庭，孚号，有厉。告自邑，不利即戎，利有攸往。",
      tuanSummary: "泽上于天，五阳决一阴，须光明正大宣理决断，尚健忌暴方无后患。",
      yaoLines: [
        "初九：壮于前趾，往不胜为咎。",
        "九二：惕号，莫夜有戎，勿恤。",
        "九三：壮于頄，有凶。君子夬夬，独行遇雨，若濡有愠，无咎。",
        "九四：臀无肤，其行次且。牵羊悔亡，闻言不信。",
        "九五：苋陆夬夬，中行无咎。",
        "上六：无号，终有凶。"
      ],
      innerKeywords: "决断 · 惕号",
      innerVerse: "日过大梁，胃昴清刚泽上天；五阳决阴势如破竹，显扬正道而戒轻兵。",
      innerOracle: "已到必须公开决断、切除隐患的关口，宜摆明原则、警惕暗患，切忌鲁莽动怒。"
    },
    {
      num: 44, binKey: "011111", name: "姤", fullName: "天风姤",
      upperTrigram: "乾", lowerTrigram: "巽", palace: "乾宫",
      bits: [0, 1, 1, 1, 1, 1], cnStation: "鹑首", cnXiu: "井 鬼",
      judgmentCn: "姤：女壮，勿用取女。",
      tuanSummary: "天下有风，一阴初生于五阳之下，不期而遇，须防微杜渐谨守正道。",
      yaoLines: [
        "初六：系于金柅，贞吉，有攸往，见凶，羸豕孚蹢躅。",
        "九二：包有鱼，无咎，不利宾。",
        "九三：臀无肤，其行次且，厉，无大咎。",
        "九四：包无鱼，起凶。",
        "九五：以杞包瓜，含章，有陨自天。",
        "上九：姤其角，吝，无咎。"
      ],
      innerKeywords: "初遇 · 防微",
      innerVerse: "日极鹑首，井鬼南风一阴生；微芒初萌潜流渐长，金柅早系以防未然。",
      innerOracle: "突发变数或意外邂逅悄然出现，莫因事小而轻视，及早设防并妥善包容方保平安。"
    },
    {
      num: 45, binKey: "000110", name: "萃", fullName: "泽地萃",
      upperTrigram: "兑", lowerTrigram: "坤", palace: "兑宫",
      bits: [0, 0, 0, 1, 1, 0], cnStation: "鹑尾", cnXiu: "翼 轸",
      judgmentCn: "萃：亨。王假有庙，利见大人，亨，利贞。用大牲吉，利有攸往。",
      tuanSummary: "泽上于地，万物荟萃，须有德主居中凝聚，且备戎器以防不虞。",
      yaoLines: [
        "初六：有孚不终，乃乱乃萃，若号，一握为笑，勿恤，往无咎。",
        "六二：引吉，无咎，孚乃利用禴。",
        "六三：萃如嗟如，无攸利，往无咎，小吝。",
        "九四：大吉，无咎。",
        "九五：萃有位，无咎。匪孚，元永贞，悔亡。",
        "上六：赍咨涕洟，无咎。"
      ],
      innerKeywords: "荟萃 · 戒虞",
      innerVerse: "翼轸清秋，百川汇泽聚坤原；人心向附菁英云集，除戎戒备乃保长聚。",
      innerOracle: "人脉、资金与机遇正在汇聚，利于团队整合与重大活动，同时做好风险应急预案。"
    },
    {
      num: 46, binKey: "011000", name: "升", fullName: "地风升",
      upperTrigram: "坤", lowerTrigram: "巽", palace: "震宫",
      bits: [0, 1, 1, 0, 0, 0], cnStation: "玄枵", cnXiu: "女 虚",
      judgmentCn: "升：元亨，用见大人，勿恤，南征吉。",
      tuanSummary: "地中生木，柔顺谦虚而日积高大，循序积小以成高大则元亨。",
      yaoLines: [
        "初六：允升，大吉。",
        "九二：孚乃利用禴，无咎。",
        "九三：升虚邑。",
        "六四：王用亨于岐山，吉，无咎。",
        "六五：贞吉，升阶。",
        "上六：冥升，利于不息之贞。"
      ],
      innerKeywords: "积微 · 渐升",
      innerVerse: "女虚春近，地中嘉木破尘生；顺德渐进积小成大，南征无恤步步登阶。",
      innerOracle: "成长势头稳健扎实，宜脚踏实地逐阶攀升、借力贵人，切忌盲目贪高失控。"
    },
    {
      num: 47, binKey: "010110", name: "困", fullName: "泽水困",
      upperTrigram: "兑", lowerTrigram: "坎", palace: "兑宫",
      bits: [0, 1, 0, 1, 1, 0], cnStation: "大火", cnXiu: "氐 房",
      judgmentCn: "困：亨，贞，大人吉，无咎，有言不信。",
      tuanSummary: "泽无水，刚为柔掩而身处穷厄，辩言难信，唯致命遂志守正乃亨。",
      yaoLines: [
        "初六：臀困于株木，入于幽谷，三岁不觌。",
        "九二：困于酒食，朱绂方来，利用亨祀，征凶，无咎。",
        "六三：困于石，据于蒺藜，入于其宫，不见其妻，凶。",
        "九四：来徐徐，困于金车，吝，有终。",
        "九五：劓刖，困于赤绂，乃徐有说，利用祭祀。",
        "上六：困于葛藟，于臲卼，曰动悔。有悔，征吉。"
      ],
      innerKeywords: "穷守 · 遂志",
      innerVerse: "大火西流，泽枯水竭困幽篁；多言无益唯持本志，历困不失其所乃亨。",
      innerOracle: "资源拮据、解释无力，此时少争辩、多实干，守住心志熬过低谷，缓步自有转机。"
    },
    {
      num: 48, binKey: "011010", name: "井", fullName: "水风井",
      upperTrigram: "坎", lowerTrigram: "巽", palace: "震宫",
      bits: [0, 1, 1, 0, 1, 0], cnStation: "实沈", cnXiu: "觜 参",
      judgmentCn: "井：改邑不改井，无丧无得，往来井井。汔至，亦未繘井，羸其瓶，凶。",
      tuanSummary: "木入水下汲泉养人，本体恒常而惠泽不穷，务须修浚到底莫功亏一篑。",
      yaoLines: [
        "初六：井泥不食，旧井无禽。",
        "九二：井谷射鲋，瓮敝漏。",
        "九三：井渫不食，为我心恻，可用汲，王明，并受其福。",
        "六四：井甃，无咎。",
        "九五：井冽，寒泉食。",
        "上六：井收勿幕，有孚元吉。"
      ],
      innerKeywords: "养源 · 慎终",
      innerVerse: "参觜清夜，木巽寒泉汲不穷；邑迁井在澄源待用，慎护其瓶勿败垂成。",
      innerOracle: "基础制度与核心能力贵在持续打磨、不改初心，临近收尾切忌大意导致功亏一篑。"
    },
    {
      num: 49, binKey: "101110", name: "革", fullName: "泽火革",
      upperTrigram: "兑", lowerTrigram: "离", palace: "坎宫",
      bits: [1, 0, 1, 1, 1, 0], cnStation: "大梁", cnXiu: "胃 昴",
      judgmentCn: "革：已日乃孚，元亨利贞，悔亡。",
      tuanSummary: "泽中有火，水火相息而变革生，顺天应人、审时改制则取信悔亡。",
      yaoLines: [
        "初九：巩用黄牛之革。",
        "六二：已日乃革之，征吉，无咎。",
        "九三：征凶，贞厉。革言三就，有孚。",
        "九四：悔亡，有孚改命，吉。",
        "九五：大人虎变，未占有孚。",
        "上六：君子豹变，小人革面，征凶，居贞吉。"
      ],
      innerKeywords: "改命 · 孚时",
      innerVerse: "大梁星移，泽火相煎旧局翻；治历明时顺人而变，虎变豹蔚焕然一新。",
      innerOracle: "旧模式已难以为继，须充分酝酿共识后推行实质变革，改革到位后宜稳守成效。"
    },
    {
      num: 50, binKey: "011101", name: "鼎", fullName: "火风鼎",
      upperTrigram: "离", lowerTrigram: "巽", palace: "离宫",
      bits: [0, 1, 1, 1, 0, 1], cnStation: "鹑首", cnXiu: "井 鬼",
      judgmentCn: "鼎：元吉，亨。",
      tuanSummary: "木上有火，烹饪化生，革故之后正位凝命、礼贤养士乃致大亨。",
      yaoLines: [
        "初六：鼎颠趾，利出否，得妾以其子，无咎。",
        "九二：鼎有实，我仇有疾，不我能即，吉。",
        "九三：鼎耳革，其行塞，雉膏不食，方雨亏悔，终吉。",
        "九四：鼎折足，覆公𫗧，其形渥，凶。",
        "六五：鼎黄耳金铉，利贞。",
        "上九：鼎玉铉，大吉，无不利。"
      ],
      innerKeywords: "凝命 · 鼎新",
      innerVerse: "井鬼辉朗，木火烹调大鼎成；出否纳新端正基位，玉铉调和而百福咸集。",
      innerOracle: "革故鼎新、确立新格局的吉象，宜广纳贤才、量力任事，稳重持正必成大器。"
    },
    {
      num: 51, binKey: "100100", name: "震", fullName: "震为雷",
      upperTrigram: "震", lowerTrigram: "震", palace: "震宫",
      bits: [1, 0, 0, 1, 0, 0], cnStation: "降娄", cnXiu: "奎 娄",
      judgmentCn: "震：亨。震来虩虩，笑言哑哑。震惊百里，不丧匕鬯。",
      tuanSummary: "洊雷震动，因惊生惧而修省不失常守，虽遇骤变终能转危为安。",
      yaoLines: [
        "初九：震来虩虩，后笑言哑哑，吉。",
        "六二：震来厉，亿丧贝，跻于九陵，勿逐，七日得。",
        "六三：震苏苏，震行无眚。",
        "九四：震遂泥。",
        "六五：震往来厉，亿无丧，有事。",
        "上六：震索索，视矍矍，征凶。震不于其躬，于其邻，无咎。"
      ],
      innerKeywords: "惊省 · 不丧",
      innerVerse: "降娄正东，洊雷破空骇百里；恐惧修省神色不乱，执守匕鬯而笑言哑哑。",
      innerOracle: "突发变动或震撼消息易惊动心神，切莫慌乱失措，稳住核心职责并及时反思即吉。"
    },
    {
      num: 52, binKey: "001001", name: "艮", fullName: "艮为山",
      upperTrigram: "艮", lowerTrigram: "艮", palace: "艮宫",
      bits: [0, 0, 1, 0, 0, 1], cnStation: "大火", cnXiu: "房 心",
      judgmentCn: "艮其背，不获其身，行其庭，不见其人，无咎。",
      tuanSummary: "兼山重艮，时止则止、时行则行，忘私止欲、思不出位乃无咎。",
      yaoLines: [
        "初六：艮其趾，无咎，利永贞。",
        "六二：艮其腓，不拯其随，其心不快。",
        "九三：艮其限，列其夤，厉薰心。",
        "六四：艮其身，无咎。",
        "六五：艮其辅，言有序，悔亡。",
        "上九：敦艮，吉。"
      ],
      innerKeywords: "时止 · 安位",
      innerVerse: "房心静寂，兼山叠翠峙玄苍；动静不失其时其度，思不出位而心镜空明。",
      innerOracle: "此刻贵在知止、定心与守界，不必强求外物回应，管好分内之事与言语即可安稳。"
    },
    {
      num: 53, binKey: "001011", name: "渐", fullName: "风山渐",
      upperTrigram: "巽", lowerTrigram: "艮", palace: "艮宫",
      bits: [0, 0, 1, 0, 1, 1], cnStation: "娵訾", cnXiu: "室 壁",
      judgmentCn: "渐：女归吉，利贞。",
      tuanSummary: "山上有木，由根而干循序长成，如鸿渐于陆，按部就班守正乃吉。",
      yaoLines: [
        "初六：鸿渐于干，小子厉，有言，无咎。",
        "六二：鸿渐于磐，饮食衎衎，吉。",
        "九三：鸿渐于陆，夫征不复，妇孕不育，凶；利御寇。",
        "六四：鸿渐于木，或得其桷，无咎。",
        "九五：鸿渐于陵，妇三岁不孕，终莫之胜，吉。",
        "上九：鸿渐于陆，其羽可用为仪，吉。"
      ],
      innerKeywords: "循序 · 鸿仪",
      innerVerse: "室壁风和，山木渐荣鸿雁翔；由干及磐步步有序，居贤善俗而羽仪可观。",
      innerOracle: "切忌揠苗助长或越级冒进，按规程一步一个脚印推进，水到渠成自然长久稳固。"
    },
    {
      num: 54, binKey: "110100", name: "归妹", fullName: "雷泽归妹",
      upperTrigram: "震", lowerTrigram: "兑", palace: "兑宫",
      bits: [1, 1, 0, 1, 0, 0], cnStation: "寿星", cnXiu: "角 亢",
      judgmentCn: "归妹：征凶，无攸利。",
      tuanSummary: "泽上有雷，以悦而动易失礼度，须永终知敝、克制冲动方免失节。",
      yaoLines: [
        "初九：归妹以娣，跛能履，征吉。",
        "九二：眇能视，利幽人之贞。",
        "六三：归妹以须，反归以娣。",
        "九四：归妹愆期，迟归有时。",
        "六五：帝乙归妹，其君之袂，不如其娣之袂良，月几望，吉。",
        "上六：女承筐无实，士刲羊无血，无攸利。"
      ],
      innerKeywords: "知敝 · 守节",
      innerVerse: "角亢秋雷，泽波涌动情难禁；悦动失序终多虚耗，慎终知敝以礼自持。",
      innerOracle: "切勿被一时热情或表象诱惑冲昏头脑，谨防名不副实之约，宁可延迟也须守正。"
    },
    {
      num: 55, binKey: "101100", name: "丰", fullName: "雷火丰",
      upperTrigram: "震", lowerTrigram: "离", palace: "坎宫",
      bits: [1, 0, 1, 1, 0, 0], cnStation: "鹑首", cnXiu: "井 鬼",
      judgmentCn: "丰：亨，王假之，勿忧，宜日中。",
      tuanSummary: "雷电皆至，明以动而致丰大，然日中则昃，当趁盛明之际果断作为。",
      yaoLines: [
        "初九：遇其配主，虽旬无咎，往有尚。",
        "六二：丰其蔀，日中见斗，往得疑疾，有孚发若，吉。",
        "九三：丰其沛，日中见沫，折其右肱，无咎。",
        "九四：丰其蔀，日中见斗，遇其夷主，吉。",
        "六五：来章，有庆誉，吉。",
        "上六：丰其屋，蔀其家，窥其户，阒其无人，三岁不觌，凶。"
      ],
      innerKeywords: "盛明 · 防昃",
      innerVerse: "井鬼盛夏，雷电交辉势正丰；日中普照莫蔽其明，趁时建功而戒盈虚。",
      innerOracle: "事业与能量正值巅峰期，宜把握盛势果断推进，同时警惕蒙蔽与盛极而衰的隐患。"
    },
    {
      num: 56, binKey: "001101", name: "旅", fullName: "火山旅",
      upperTrigram: "离", lowerTrigram: "艮", palace: "离宫",
      bits: [0, 0, 1, 1, 0, 1], cnStation: "大梁", cnXiu: "昴 毕",
      judgmentCn: "旅：小亨，旅贞吉。",
      tuanSummary: "山上有火，势难久留如客行在外，柔顺中正、谨小慎微乃保平安。",
      yaoLines: [
        "初六：旅琐琐，斯其所取灾。",
        "六二：旅即次，怀其资，得童仆贞。",
        "九三：旅焚其次，丧其童仆，贞厉。",
        "九四：旅于处，得其资斧，我心不快。",
        "六五：射雉，一矢亡，终以誉命。",
        "上九：鸟焚其巢，旅人先笑后号咷。丧牛于易，凶。"
      ],
      innerKeywords: "羁旅 · 慎微",
      innerVerse: "昴毕云行，山火不留客路遥；外处孤栖柔顺守贞，戒傲防焚乃安行次。",
      innerOracle: "身处变动或陌生环境，根基尚浅，宜谦和谨慎、保护资财与伙伴，切忌倨傲惹祸。"
    },
    {
      num: 57, binKey: "011011", name: "巽", fullName: "巽为风",
      upperTrigram: "巽", lowerTrigram: "巽", palace: "巽宫",
      bits: [0, 1, 1, 0, 1, 1], cnStation: "鹑尾", cnXiu: "翼 轸",
      judgmentCn: "巽：小亨，利有攸往，利见大人。",
      tuanSummary: "随风重巽，柔顺渗透而刚中志行，申命行事贵在果断而不优柔。",
      yaoLines: [
        "初六：进退，利武人之贞。",
        "九二：巽在床下，用史巫纷若，吉，无咎。",
        "九三：频巽，吝。",
        "六四：悔亡，田获三品。",
        "九五：贞吉悔亡，无不利，无初有终。先庚三日，后庚三日，吉。",
        "上九：巽在床下，丧其资斧，贞凶。"
      ],
      innerKeywords: "申命 · 柔入",
      innerVerse: "翼轸清风，重巽随行无孔不入；顺理申命浸润人心，果决守正莫失其断。",
      innerOracle: "宜采取柔性沟通与渐进渗透策略，但关键决策须拿出定力，切忌反复犹豫错失良机。"
    },
    {
      num: 58, binKey: "110110", name: "兑", fullName: "兑为泽",
      upperTrigram: "兑", lowerTrigram: "兑", palace: "兑宫",
      bits: [1, 1, 0, 1, 1, 0], cnStation: "寿星", cnXiu: "角 亢",
      judgmentCn: "兑：亨，利贞。",
      tuanSummary: "丽泽相滋，刚中而柔外，以正道和悦待人、朋友讲习乃致真亨。",
      yaoLines: [
        "初九：和兑，吉。",
        "九二：孚兑，吉，悔亡。",
        "六三：来兑，凶。",
        "九四：商兑未宁，介疾有喜。",
        "九五：孚于剥，有厉。",
        "上六：引兑。"
      ],
      innerKeywords: "丽泽 · 孚悦",
      innerVerse: "寿星正西，丽泽相润气清和；内刚外悦讲习相资，以诚致悦而戒媚从。",
      innerOracle: "利于交流洽谈、教学切磋与口碑传播，以真诚原则为底线，远离阿谀谄媚之徒。"
    },
    {
      num: 59, binKey: "010011", name: "涣", fullName: "风水涣",
      upperTrigram: "巽", lowerTrigram: "坎", palace: "离宫",
      bits: [0, 1, 0, 0, 1, 1], cnStation: "鹑首", cnXiu: "井 鬼",
      judgmentCn: "涣：亨。王假有庙，利涉大川，利贞。",
      tuanSummary: "风行水上，既散冰冻郁结，亦防人心离散，必以至诚信念收拢人心。",
      yaoLines: [
        "初六：用拯马壮，吉。",
        "九二：涣奔其机，悔亡。",
        "六三：涣其躬，无悔。",
        "六四：涣其群，元吉。涣有丘，匪夷所思。",
        "九五：涣汗其大号，涣王居，无咎。",
        "上九：涣其血，去逖出，无咎。"
      ],
      innerKeywords: "释结 · 凝散",
      innerVerse: "井鬼熏风，拂水成漪冰雪融；散其私党释其郁结，立庙凝神乃济大川。",
      innerOracle: "陈年僵局有望疏通化解，同时须防团队涣散，以透明号令与共同目标重新凝聚人心。"
    },
    {
      num: 60, binKey: "110010", name: "节", fullName: "水泽节",
      upperTrigram: "坎", lowerTrigram: "兑", palace: "坎宫",
      bits: [1, 1, 0, 0, 1, 0], cnStation: "鹑火", cnXiu: "星 张",
      judgmentCn: "节：亨。苦节不可贞。",
      tuanSummary: "泽上有水，筑堤制数以防溢流，节制适度则甘美通行，过苦难久。",
      yaoLines: [
        "初九：不出户庭，无咎。",
        "九二：不出门庭，凶。",
        "六三：不节若，则嗟若，无咎。",
        "六四：安节，亨。",
        "九五：甘节，吉，往有尚。",
        "上六：苦节，贞凶，悔亡。"
      ],
      innerKeywords: "制数 · 甘节",
      innerVerse: "星张耀度，泽水有涯四时分；立制明度不过不滥，甘节安行而长久可循。",
      innerOracle: "宜建立清晰边界、预算与节奏控制，做到张弛有度、合情合理，切忌苛刻过度。"
    },
    {
      num: 61, binKey: "110011", name: "中孚", fullName: "风泽中孚",
      upperTrigram: "巽", lowerTrigram: "兑", palace: "艮宫",
      bits: [1, 1, 0, 0, 1, 1], cnStation: "星纪", cnXiu: "斗 牛",
      judgmentCn: "中孚：豚鱼吉，利涉大川，利贞。",
      tuanSummary: "泽上有风，外实中虚，至诚感通如鹤鸣子和，信及豚鱼可涉大险。",
      yaoLines: [
        "初九：虞吉，有它不燕。",
        "九二：鸣鹤在阴，其子和之。我有好爵，吾与尔靡之。",
        "六三：得敌，或鼓或罢，或泣或歌。",
        "六四：月几望，马匹亡，无咎。",
        "九五：有孚挛如，无咎。",
        "上九：翰音登于天，贞凶。"
      ],
      innerKeywords: "虚中 · 至信",
      innerVerse: "星纪风清，泽波镜影鹤鸣阴；中虚无私至诚感物，信及豚鱼而万险可平。",
      innerOracle: "以诚动人、信义立身则无往不利，专一其志莫三心二意，亦忌虚名浮夸超过实绩。"
    },
    {
      num: 62, binKey: "001100", name: "小过", fullName: "雷山小过",
      upperTrigram: "震", lowerTrigram: "艮", palace: "兑宫",
      bits: [0, 0, 1, 1, 0, 0], cnStation: "玄枵", cnXiu: "虚 危",
      judgmentCn: "小过：亨，利贞。可小事，不可大事。飞鸟遗之音，不宜上，宜下，大吉。",
      tuanSummary: "山上有雷，阴柔过盛而阳微，行过乎恭、用过乎俭，宜下守小事。",
      yaoLines: [
        "初六：飞鸟以凶。",
        "六二：过其祖，遇其妣；不及其君，遇其臣，无咎。",
        "九三：弗过防之，从或戕之，凶。",
        "九四：无咎，弗过遇之。往厉必戒，勿用永贞。",
        "六五：密云不雨，自我西郊，公弋取彼在穴。",
        "上六：弗遇过之，飞鸟离之，凶，是谓灾眚。"
      ],
      innerKeywords: "宜下 · 谨小",
      innerVerse: "虚危寒云，雷掠崇山飞鸟鸣；高飞易离低栖乃安，恭俭慎小以度微过。",
      innerOracle: "只宜处理细微实务，不可好高骛远强揽大局，放低姿态、勤俭谨慎方保大吉。"
    },
    {
      num: 63, binKey: "101010", name: "既济", fullName: "水火既济",
      upperTrigram: "坎", lowerTrigram: "离", palace: "坎宫",
      bits: [1, 0, 1, 0, 1, 0], cnStation: "大火", cnXiu: "房 心",
      judgmentCn: "既济：亨，小利贞，初吉终乱。",
      tuanSummary: "水在火上，六爻当位交济功成，然盛极易懈，须思患豫防守其终。",
      yaoLines: [
        "初九：曳其轮，濡其尾，无咎。",
        "六二：妇丧其茀，勿逐，七日得。",
        "九三：高宗伐鬼方，三年克之，小人勿用。",
        "六四：繻有衣袽，终日戒。",
        "九五：东邻杀牛，不如西邻之禴祭，实受其福。",
        "上六：濡其首，厉。"
      ],
      innerKeywords: "功成 · 防乱",
      innerVerse: "房心朗曜，水火交烹万事成；六位皆正初吉易怠，思患豫防莫令濡首。",
      innerOracle: "目标基本达成、局面井然有序，此时最忌松懈傲慢，须备好防漏预案以守成。"
    },
    {
      num: 64, binKey: "010101", name: "未济", fullName: "火水未济",
      upperTrigram: "离", lowerTrigram: "坎", palace: "离宫",
      bits: [0, 1, 0, 1, 0, 1], cnStation: "析木", cnXiu: "尾 箕",
      judgmentCn: "未济：亨，小狐汔济，濡其尾，无攸利。",
      tuanSummary: "火在水上，功犹未竟而生机不绝，慎辨物居方、慎终如始则必济。",
      yaoLines: [
        "初六：濡其尾，吝。",
        "九二：曳其轮，贞吉。",
        "六三：未济，征凶，利涉大川。",
        "九四：贞吉悔亡，震用伐鬼方，三年有赏于大国。",
        "六五：贞吉，无悔，君子之光，有孚，吉。",
        "上九：有孚于饮酒，无咎，濡其首，有孚失是。"
      ],
      innerKeywords: "未竟 · 慎终",
      innerVerse: "尾箕回天，火上水下犹待渡；周易终篇生生不息，慎辨物方终成大济。",
      innerOracle: "大局尚未最终落定，恰是新循环孕育之时，沉住气理清秩序，临近终点切忌轻率。"
    }
  ];

  const BY_KEY = Object.create(null);
  for (let i = 0; i < BY_NUM.length; i++) {
    BY_KEY[BY_NUM[i].binKey] = BY_NUM[i];
  }

  const EXPORT_DATA = { BY_KEY, BY_NUM, TRIGRAMS_META };
  if (typeof window !== "undefined") {
    window.SNC_YIJING_64_DATA = EXPORT_DATA;
  } else if (root) {
    root.SNC_YIJING_64_DATA = EXPORT_DATA;
  }

  /* v3.14 · P3 多语言：按语言返回逐字段合并的 64 卦 / 卦字典 / 八卦元信息（缺字段回退 en → 原文） */
  var STATION_EN = { "实沈": "Shishen", "大火": "Dahuo", "析木": "Ximu", "星纪": "Xingji", "鹑尾": "Chunwei", "鹑首": "Chunshou", "寿星": "Shouxing", "玄枵": "Xuanxiao", "娵訾": "Juzi", "降娄": "Jianglou", "大梁": "Daliang", "鹑火": "Chunhuo" };
  function _yjLangKey(code) {
    var c = String(code || "").toLowerCase();
    if (c.indexOf("zh-tw") === 0 || c.indexOf("zh-hant") === 0 || c.indexOf("zh_hant") === 0) return "tw";
    if (!c || c.indexOf("zh") === 0) return "";
    if (c.indexOf("ja") === 0) return "ja";
    if (c.indexOf("ko") === 0) return "ko";
    if (c.indexOf("fr") === 0) return "fr";
    if (c.indexOf("de") === 0) return "de";
    if (c.indexOf("es") === 0) return "es";
    return "en";
  }
  function _yjEn(lang) {
    var key = _yjLangKey(lang);
    if (!key) return null;
    var pack = root.SNC_YIJING_I18N || (typeof window !== "undefined" && window.SNC_YIJING_I18N) || {};
    var en = pack.en || null;
    if (key === "tw") return pack.tw || en;
    if (!en) return null;
    var sec = (key !== "en" && pack[key]) || null;
    if (!sec) return en;
    /* 逐卦/逐卦元信息合并：该语种部分词典覆盖 en（ja/ko/fr/de/es 覆盖卦名与关键词） */
    var hex = {};
    Object.keys(en.hex || {}).concat(Object.keys(sec.hex || {})).forEach(function (k) {
      hex[k] = Object.assign({}, (en.hex || {})[k] || {}, (sec.hex || {})[k] || {});
    });
    var trigrams = {};
    Object.keys(en.trigrams || {}).concat(Object.keys(sec.trigrams || {})).forEach(function (k) {
      trigrams[k] = Object.assign({}, (en.trigrams || {})[k] || {}, (sec.trigrams || {})[k] || {});
    });
    return { hex: hex, trigrams: trigrams };
  }
  function _yjMerge(h, en) {
    if (!en) return h;
    var d = (en.hex || {})[String(h.num)] || {};
    var tri = en.trigrams || {};
    var upT = tri[h.upperTrigram] ? tri[h.upperTrigram].name : h.upperTrigram;
    var loT = tri[h.lowerTrigram] ? tri[h.lowerTrigram].name : h.lowerTrigram;
    var palBase = String(h.palace || "").replace("宫", "");
    var palEn = tri[palBase] ? (tri[palBase].name + " Palace") : h.palace;
    return Object.assign({}, h, {
      name: d.name || h.name,
      fullName: d.fullName || h.fullName,
      judgmentCn: d.judgment || h.judgmentCn,
      tuanSummary: d.tuan || h.tuanSummary,
      yaoLines: (d.yao && d.yao.length === 6) ? d.yao.slice() : h.yaoLines,
      innerKeywords: d.keywords || h.innerKeywords,
      innerVerse: d.verse || h.innerVerse,
      innerOracle: d.oracle || h.innerOracle,
      upperTrigramEn: upT, lowerTrigramEn: loT,
      palaceEn: palEn,
      cnStationEn: STATION_EN[h.cnStation] || h.cnStation
    });
  }
  EXPORT_DATA.forLang = function (lang) {
    var en = _yjEn(lang);
    return BY_NUM.map(function (h) { return _yjMerge(h, en); });
  };
  EXPORT_DATA.byBinKeyForLang = function (lang) {
    var en = _yjEn(lang), out = Object.create(null);
    BY_NUM.forEach(function (h) { out[h.binKey] = _yjMerge(h, en); });
    return out;
  };
  EXPORT_DATA.trigramsForLang = function (lang) {
    var en = _yjEn(lang), out = {};
    Object.keys(TRIGRAMS_META).forEach(function (k) {
      var t = TRIGRAMS_META[k], d = en && en.trigrams ? (en.trigrams[k] || {}) : {};
      out[k] = Object.assign({}, t, { name: d.name || t.name, nature: d.nature || t.nature, element: d.element || t.element, xiantianDir: d.dir || t.xiantianDir });
    });
    return out;
  };

  // 完整性与上下爻序自检断言
  (function selfVerify() {
    const assert = function (cond, msg) {
      if (!cond) {
        throw new Error("[SNC_YIJING_64_DATA 校验失败] " + msg);
      }
    };

    assert(Object.keys(BY_KEY).length === 64, "BY_KEY 键数必须为 64，当前：" + Object.keys(BY_KEY).length);
    assert(BY_NUM.length === 64, "BY_NUM 长度必须为 64，当前：" + BY_NUM.length);
    assert(BY_KEY["111111"] && BY_KEY["111111"].fullName === "乾为天", "乾为天锚点校验失败");
    assert(BY_KEY["000000"] && BY_KEY["000000"].fullName === "坤为地", "坤为地锚点校验失败");
    assert(BY_KEY["100000"] && BY_KEY["100000"].fullName === "地雷复", "地雷复锚点校验失败（上下爻序颠倒）");
    assert(BY_KEY["111110"] && BY_KEY["111110"].fullName === "泽天夬", "泽天夬锚点校验失败（上下爻序颠倒）");

    const posLabels = [
      ["初六", "初九"],
      ["六二", "九二"],
      ["六三", "九三"],
      ["六四", "九四"],
      ["六五", "九五"],
      ["上六", "上九"]
    ];

    for (let i = 0; i < BY_NUM.length; i++) {
      const h = BY_NUM[i];
      assert(h.num === i + 1, "卦序断层：第 " + (i + 1) + " 项 num=" + h.num);
      assert(Array.isArray(h.bits) && h.bits.length === 6, h.fullName + " bits 长度异常");
      assert(h.bits.join("") === h.binKey, h.fullName + " binKey 与 bits 不一致");

      const lower = TRIGRAMS_META[h.lowerTrigram];
      const upper = TRIGRAMS_META[h.upperTrigram];
      assert(lower && upper, h.fullName + " 上下卦元信息缺失");
      assert(
        lower.binKey + upper.binKey === h.binKey,
        h.fullName + " 上下卦拼合二进制与 binKey 不符"
      );

      assert(Array.isArray(h.yaoLines) && h.yaoLines.length === 6, h.fullName + " yaoLines 必须为 6 条");
      for (let y = 0; y < 6; y++) {
        const expectedPrefix = posLabels[y][h.bits[y]];
        assert(
          h.yaoLines[y].indexOf(expectedPrefix) === 0,
          h.fullName + " 第 " + (y + 1) + " 爻阴阳名不匹配，期望 " + expectedPrefix
        );
      }
    }
  })();
})(typeof globalThis !== "undefined" ? globalThis : this);