/* ================= 数据：38 个工具 + 参数表 ================= */
var LIB = {
  '图像生成': ['图像生成'],
  '图层': ['拆图层', '分层 SVG'],
  '室外': ['建筑精细渲染','建筑灵感渲染','建筑视角转换','建筑平面图','景观精细渲染','景观植物设计','景观平面设计','景观灵感渲染','城市精细渲染','城市平面转鸟瞰'],
  '室内': ['室内精细渲染','室内灵感渲染','室内风格转换','室内设计迁移','室内家具替换'],
  '时尚': ['服饰穿搭'],
  '产品': ['产品摄影'],
  '图像编辑': ['分镜生成','高清放大','图像增强','色彩校正','图像修复','人物修复','图像文本编辑','太阳方位控制','局部重绘','图像扩展','图像通道','背景移除','抠图（透明底）','精确改色','文字翻译','物体替换','材质替换','物体提取','材质提取'],
  '视频节点': ['视频生成','视频高清放大'],
  '基础节点': ['文本','图像对比','图像切割']
};
var ORDER = ['图像生成','图层','室外','室内','时尚','产品','图像编辑','视频节点','基础节点'];

var SCHEMA = {
  __default: [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述你想生成的画面…' },
    { k:'ratio', lb:'比例', t:'select', opt:['自动','1:1','4:3','16:9','9:16'], v:'自动' },
    { k:'res', lb:'分辨率', t:'select', opt:['1K','2K','4K'], v:'2K' }
  ],
  '图像生成': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述你想生成的画面…' },
    { k:'ratio', lb:'比例', t:'select', opt:['自动','1:1','4:3','16:9'], v:'自动' },
    { k:'res', lb:'分辨率', t:'select', opt:['1K','2K','4K'], v:'2K' }
  ],
  '景观植物设计': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述植物配置意图…' },
    { k:'layer', lb:'种植层次', t:'seg', opt:['乔木','灌木','地被'], v:'乔木' },
    { k:'density', lb:'种植密度', t:'slider', min:0, max:100, v:70 },
    { k:'preserve', lb:'场景保护', t:'chips', opt:['结构','材质','视角'], on:['结构','视角'] },
    { k:'res', lb:'分辨率', t:'select', opt:['2K','4K'], v:'2K' }
  ],
  '景观精细渲染': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述氛围、季节与光照…' },
    { k:'season', lb:'季节', t:'select', opt:['自动','春','夏','秋','冬'], v:'秋' },
    { k:'time', lb:'时刻', t:'select', opt:['自动','清晨','正午','黄昏','夜晚'], v:'黄昏' },
    { k:'preserve', lb:'场景保护', t:'chips', opt:['结构','材质','视角'], on:['结构','材质','视角'] },
    { k:'res', lb:'分辨率', t:'select', opt:['2K','4K'], v:'4K' }
  ],
  '服饰穿搭': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述穿搭与场景…' },
    { k:'gender', lb:'性别', t:'select', opt:['女','男','不限'], v:'女' },
    { k:'posture', lb:'姿势', t:'select', opt:['站姿','坐姿','走姿'], v:'站姿' },
    { k:'preserve', lb:'产品保护', t:'chips', opt:['版型','面料','细节','品牌'], on:['版型','细节'] },
    { k:'res', lb:'分辨率', t:'select', opt:['2K','4K'], v:'4K' }
  ],
  '产品摄影': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述产品拍摄意图…' },
    { k:'scene', lb:'场景类型', t:'select', opt:['纯色','生活场景','自然','棚拍'], v:'纯色' },
    { k:'res', lb:'分辨率', t:'select', opt:['1K','2K'], v:'2K' }
  ],
  '视频生成': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述画面与运镜…' }
    /* 模型 / 时长 / 分辨率 / 比例 由 videoSchemaOf() 按后端能力位补齐 */
  ],
  '分层 SVG': [],
  /* Nano Banana 3 的三件「按图操作」本事，参数都是它自己支持的 */
  '抠图（透明底）': [
    { k:'edge', lb:'边缘', t:'seg', opt:['自动','羽化','硬边'], v:'自动' },
    { k:'format', lb:'输出格式', t:'select', opt:['PNG（透明）','WebP（透明）'], v:'PNG（透明）' }
  ],
  '精确改色': [
    { k:'hex', lb:'目标颜色', t:'text', ph:'#E0603A' },
    { k:'scope', lb:'作用范围', t:'seg', opt:['仅选中物体','相似色'], v:'仅选中物体' }
  ],
  '文字翻译': [
    { k:'lang', lb:'目标语言', t:'select', opt:['英文','日文','韩文','繁體中文','西班牙文'], v:'英文' },
    { k:'keep', lb:'保持排版', t:'chips', opt:['字号','位置','颜色'], on:['字号','位置','颜色'] }
  ],
  '拆图层': [
    { k:'parts', lb:'拆成哪些层', t:'chips', opt:['背景','主体','文字','阴影'], on:['背景','主体','文字'] },
    { k:'note', lb:'说明', t:'text', ph:'可选：告诉模型怎么分' }
  ],
  '高清放大': [
    { k:'scale', lb:'放大倍数', t:'seg', opt:['2×','4×'], v:'2×' },
    { k:'engine', lb:'方式', t:'select', opt:['本地无损超分（免费）','AI 重绘放大（按张计费）'], v:'本地无损超分（免费）' }
  ]
};
/* 模型下拉：所有出图 / 改图节点都该能选模型（原来只有「图像生成」一个节点有，
   这是「漏了无法选模型」的直接原因）。默认「跟随全局」，避免每张卡都要选一次。 */
var GLOBAL_MODEL = 'Nano Banana 3';
/* ------------------------------------------------------------------
   模型清单的唯一真源是后端 PROVIDERS（server.py）→ /api/providers。
   这里写死的一份只是「接口没响应时」的兜底，界面上会标出来。
   ⚠️ 教训：v3.9.x 这里曾写死 9 个模型，而后端实际有 18 个，
      连名字都错了（写的是 SenseNova U1 Pro，实际是 U1.5 Fast）。
      所以凡是从后端能拿到的，一律不在这里重复维护。
------------------------------------------------------------------ */
var MODELS = ['跟随全局', 'Nano Banana 3', 'Nano Banana 2.1', 'Nano Banana Pro',
              'Nano Banana 2', 'Nano Banana 2 Lite', 'Seedream 5.5', 'Seedream 5.0 Pro',
              'Seedream 5.0 Flash', 'Seedream 4.0', 'Qwen-Image 3.0 Pro', 'Qwen-Image 3.0',
              'SenseNova U1.5 Fast', 'SenseNova U1.5 Lite', 'GPT Image 2.6 Sunburst',
              'GPT Image 2.6 Flare', 'GPT Image 2', 'H3-Image', 'H3-Image Highspeed'];

/* 视频模型后端还没有通道，只能先列出来并标注「通道待接入」 */
/* 后端起不来时的兜底（正常情况会被 /api/providers 覆盖） */
var VIDEO_MODELS = ['Gemini Omni 1.2', 'Gemini Omni 1.1', 'Seedance 2.5', 'Seedance 2.0'];

var MODEL_CAP = {
  'Nano Banana 3':        {svg:1, layers:6,  up:1, res8k:1, refs:14, key:1},
  'Nano Banana 2.1':      {svg:0, layers:0,  up:0, refs:14, key:1},
  'Nano Banana Pro':      {svg:0, layers:0,  up:0, refs:14, key:1},
  'Nano Banana 2':        {svg:0, layers:0,  up:0, refs:14, key:1},
  'Nano Banana 2 Lite':   {svg:0, layers:0,  up:0, refs:1,  key:1},
  'Seedream 5.5':         {svg:0, layers:99, up:0, refs:10, key:1},
  'Seedream 5.0 Pro':     {svg:0, layers:0,  up:0, refs:10, key:1},
  'Seedream 5.0 Flash':   {svg:0, layers:0,  up:0, refs:10, key:1},
  'Seedream 4.0':         {svg:0, layers:0,  up:0, refs:10, key:1},
  'Qwen-Image 3.0 Pro':   {svg:0, layers:0,  up:0, refs:3,  key:0},
  'Qwen-Image 3.0':       {svg:0, layers:0,  up:0, refs:3,  key:0},
  'SenseNova U1.5 Fast':  {svg:0, layers:0,  up:0, refs:5,  key:1, cny:'¥0.50'},
  'SenseNova U1.5 Lite':  {svg:0, layers:0,  up:0, refs:5,  key:1, cny:'¥0.01'},
  'GPT Image 2.6 Sunburst':{svg:0, layers:0, up:0, refs:5,  key:0},
  'GPT Image 2.6 Flare':  {svg:0, layers:0,  up:0, refs:5,  key:0},
  'GPT Image 2':          {svg:0, layers:0,  up:0, refs:5,  key:0},
  'H3-Image':             {svg:0, layers:0,  up:0, refs:16, key:0},
  'H3-Image Highspeed':   {svg:0, layers:0,  up:0, refs:16, key:0}
  /* v3.10 · 视频模型不再写在这里：后端 /api/providers 的 video 段会补进来，
     写死一份就会和真实名单打架（之前就出现了「Veo 3.1」和「Gemini Omni」
     同时出现在下拉里）。 */
};

var MODEL_SOURCE = 'fallback';   /* 接口回来之后变 'live' */

/* 从后端拉真清单并覆盖上面的兜底。失败就继续用兜底，不阻断使用。 */
function loadModelList(){
  if(!window.fetch) return;
  fetch('/api/providers', {cache: 'no-store'}).then(function(r){ return r.json(); }).then(function(d){
    if(!d || !d.providers) return;
    var labels = [], cap = {}, price = {}, refs = {};
    d.providers.forEach(function(p){
      /* v3.10 · 视频模型也过来：时长/分辨率/比例/参考图上限都在能力位里，
         前端不再自己编一套。 */
      (p.video || []).forEach(function(m){
        if(!m || !m.label) return;
        /* 注意：不 push 到 labels —— 视频模型不能出现在「图像生成」的下拉里 */
        cap[m.label] = {
          video: 1, key: m.ready ? 1 : 0, provider: p.id,
          durations: m.durations || [5],
          resolutions: m.resolutions || [],
          ratios: (m.ratios || []).filter(function(x){ return x !== "adaptive"; }),
          refs: m.max_images || 9,
          id: m.id || m.key
        };
      });
      (p.image || []).forEach(function(m){
        if(!m || !m.label) return;
        labels.push(m.label);
        cap[m.label] = {
          svg: m.svg ? 1 : 0,
          layers: m.layers_max || 0,
          up: m.up ? 1 : 0,
          res8k: m.res8k ? 1 : 0,
          maxSide: m.max_side || 4096,      // v3.12.4 · 档位要按它收敛
          refs: m.max_refs || 5,
          key: m.ready ? 1 : 0,
          provider: p.id,
          id: m.id || m.key
        };
        if(m.price && Object.keys(m.price).length) price[m.label] = m.price;
        refs[m.label] = m.max_refs || 5;
      });
    });
    if(!labels.length) return;

    /* 去重（同名模型不同家时加供应商前缀） */
    var seen = {}, uniq = [];
    labels.forEach(function(l){ if(!seen[l]){ seen[l] = 1; uniq.push(l); } });

    MODELS = ['跟随全局'].concat(uniq);
    for(var k in cap) if(MODEL_CAP[k]) MODEL_CAP[k] = cap[k];
    /* 后端新出现的模型直接并入（不再需要改前端） */
    for(var k2 in cap) MODEL_CAP[k2] = cap[k2];

    MODEL_SOURCE = 'live';
    /* 用后端价格覆盖本地：Google 按档位给了美元价，直接转成显示串 */
    for(var name in price){
      var t = {}, any = false;
      for(var tier in price[name]){
        if(typeof price[name][tier] === 'number'){
          t[tier] = '$' + (price[name][tier] >= 0.01
            ? price[name][tier].toFixed(3) : price[name][tier].toFixed(4));
          any = true;
        }
      }
      if(any) PRICE_TABLE[name] = t;
    }
    for(var name2 in refs) REF_MAX[name2] = refs[name2];

    if(window.__labOnModels) window.__labOnModels(MODEL_SOURCE);
  }).catch(function(){ /* 接口没起来：继续用兜底，界面会标「内置清单」 */ });
}

/* 哪些节点必须靠模型能力才能成立 */
var CAP_NEED = { '分层 SVG':'svg', '拆图层':'layers', '视频生成':'video', '视频高清放大':'video' };

/* v3.11 · 视频工作区：场景 / 机位 / 运镜三组参数。
   场景只收 8 条固定四件套（和主程序「相机机位」面板同一批数据），
   完整的手选表（17 机身 / 29 镜头 / 13 焦距 / 10 光圈）留在主程序，
   实验区不重复那一大张表 —— 两处各存一份迟早会不一致。
   机位的落点就是那行 camline 文本，用户看得见、改得动。 */
var CAM8 = [
  { n:'建筑外观', body:'Canon EOS R5', lens:'RF 15-35mm f/2.8L', fl:'24mm', ap:'f/8',
    look:'平视一点透视，垂直线保持直立，全景深，晨光侧照，材质清晰锐利，建筑摄影' },
  { n:'室内空间', body:'Sony A7R V', lens:'FE 12-24mm f/2.8 GM', fl:'16mm', ap:'f/5.6',
    look:'超广角室内，自然窗光为主，木饰面与白墙过渡柔和，高解析，室内摄影' },
  { n:'景观远景', body:'Nikon Z8', lens:'Z 135mm f/1.8 Plena', fl:'135mm', ap:'f/4',
    look:'长焦压缩前后景，山峦层层叠加，空气透视明显，晨雾，风光摄影' },
  { n:'材质特写', body:'Fujifilm GFX 100 II', lens:'Otus 100mm f/2.8', fl:'100mm', ap:'f/2.8',
    look:'微距特写 1:1，织物纤维与金属拉丝清晰，柔和侧逆光，中画幅细腻过渡，产品摄影' },
  { n:'人像环境', body:'Sony A1 II', lens:'FE 85mm f/1.4 GM', fl:'85mm', ap:'f/1.4',
    look:'85mm 环境半身，背景奶油般化开，眼神光清晰，自然光，浅景深' },
  { n:'夜景氛围', body:'Leica M11', lens:'Noctilux-M 50mm f/0.95', fl:'50mm', ap:'f/1.2',
    look:'夜景大光圈光斑，暖色路灯与冷色霓虹对比，湿地面反光，胶片色彩' },
  { n:'航拍鸟瞰', body:'DJI Inspire 3 + X9-8K', lens:'DL 20mm f/2.8', fl:'20mm', ap:'f/5.6',
    look:'高空俯视 90 度，几何构成，道路与屋顶线条清晰，正午顶光，航拍摄影' },
  { n:'电影感', body:'ARRI ALEXA 35', lens:'Cooke Anamorphic/i 40mm', fl:'40mm', ap:'f/2.0',
    look:'2.39:1 变形宽银幕，水平拉丝光斑与椭圆虚化，高光柔和滚落，青橙调色，电影剧照' }
];

function camSentenceOf(sc){
  if(!sc) return '';
  return [sc.body, sc.lens, sc.fl, sc.ap].filter(Boolean).join(' · ') +
         (sc.look ? '，' + sc.look : '');
}

/* 把节点上的 场景/机位/运镜 拼成一段要并进提示词的话。
   没办法拼就返回空串，绝不编造内容。 */
function videoWords(n){
  var p = n.params || {};
  var bits = [];
  var cl = String(p.camline || '').trim();
  if(cl) bits.push(cl);
  var mv = (p.mv || []).join(' + ');
  if(mv){
    var sub = String(p.mvsub || '').trim();
    bits.push('运镜：' + mv + (sub ? '（' + sub + '）' : ''));
  }
  return bits.join('，');
}

function videoModels(){
  /* 后端报了什么视频模型就用什么，不在这里维护名单 */
  var out = [];
  for(var k in MODEL_CAP){ if(MODEL_CAP[k] && MODEL_CAP[k].video) out.push(k); }
  return out.length ? out : VIDEO_MODELS.slice();
}

function modelOptsFor(type){
  var need = CAP_NEED[type];
  if(!need) return MODELS.slice();
  var pool = (need === 'video') ? videoModels() : MODELS;
  /* 这几类节点不给「跟随全局」：全局是图像生成那条分流，
     跟过去很可能正好落在不支持这件事的模型上（比如全局是 Pro，做不了分层 SVG）。
     直接列能做的，选哪个都成立。 */
  var out = pool.filter(function(m){
    if(m === '跟随全局') return false;
    var c = MODEL_CAP[m];
    return !!(c && c[need]);
  });
  return out.length ? out : ['（当前无可用模型）'];
}
/* 官方单图定价（美元/张，按模型 × 输出档位）。导航栏里不再有「额度」这个概念，
   解析出价格就直接显示官方数字，用户点之前就知道这一下花多少。 */
var PRICE_TABLE = {
  /* Google 按美元计价；这些数字会在 /api/providers 回来后由后端覆盖，这里只是兜底 */
  'Nano Banana 3':   {'1K':'$0.0336','2K':'$0.0504','4K':'$0.113','8K':'$0.3402'},
  'Nano Banana 2.1': {'1K':'$0.034','2K':'$0.067','4K':'$0.113'},
  'Nano Banana Pro': {'1K':'$0.134','2K':'$0.134','4K':'$0.240'},
  'Nano Banana 2':   {'1K':'$0.067','2K':'$0.101','4K':'$0.151'},
  /* 国内通道按人民币；后端价格表暂无这几家，保留官网公示价并注明「以账单为准」 */
  'Seedream 5.5':    {'1K':'¥0.13','1.5K':'¥0.13','2K':'¥0.23','4K':'¥0.52'},
  'Seedream 5.0 Pro':{'1K':'¥0.13','2K':'¥0.23','4K':'¥0.52'},
  'Seedream 5.0 Flash':{'1K':'¥0.10','2K':'¥0.18','4K':'¥0.40'},
  'Seedream 4.0':    {'1K':'¥0.10','2K':'¥0.18','4K':'¥0.40'},
  'Qwen-Image 3.0 Pro':{'1K':'¥0.25','2K':'¥0.50','4K':'¥0.50'},
  'Qwen-Image 3.0':  {'1K':'¥0.18','2K':'¥0.18','4K':'¥0.18'},
  'SenseNova U1.5 Fast':{'1K':'¥0.50','2K':'¥0.50','4K':'¥0.50'},
  'SenseNova U1.5 Lite':{'1K':'¥0.01','2K':'¥0.01','4K':'¥0.01'}
};

/* 各家能吃几张参考图：NB 系列 14（2 Lite 只有 1），Seedream 10，MiniMax 16 */
var REF_MAX = {'Nano Banana 3':14,'Nano Banana 2.1':14,'Nano Banana Pro':14,
               'Nano Banana 2':14,'Nano Banana 2 Lite':1,'Seedream 5.5':10,
               'Seedream 5.0 Pro':10,'Seedream 5.0 Flash':10,'Seedream 4.0':10,
               'Qwen-Image 3.0 Pro':3,'Qwen-Image 3.0':3,
               'SenseNova U1.5 Fast':5,'SenseNova U1.5 Lite':5,
               'GPT Image 2.6 Sunburst':5,'GPT Image 2.6 Flare':5,'GPT Image 2':5,
               'H3-Image':16,'H3-Image Highspeed':16};
/* 8K 不再写死模型名：读后端下发的 res8k 能力位。
   以前写死 'Nano Banana 3'，将来换一代支持 8K 的模型就又要改前端。 */
function can8K(n){
  var m = modelOf(n);
  if(m === '跟随全局') return true;      /* 全局可能是 NB3，先不拦 */
  var c = MODEL_CAP[m];
  return !!(c && c.res8k);
}
/* v3.10 · 只有「完全不调模型」的节点才不显示模型。
   拆图层 / 分层 SVG / 高清放大 都必须能选：它们的能力差异全在模型上
   （分层 SVG 只有 NB3、拆图层 Seedream 99 层 vs NB3 6 层）。 */
var NO_MODEL = { '文本':1, '图像对比':1, '图像切割':1 };
function modelOf(n){
  var m = n.params && n.params.model;
  return (!m || m === '跟随全局') ? GLOBAL_MODEL : m;
}
function priceOf(n){
  var t = PRICE_TABLE[modelOf(n)];
  var r = (n.params && n.params.res) || '1K';
  return (t && t[r]) || '';
}
function refMaxOf(n){ return REF_MAX[modelOf(n)] || 5; }
function schemaOf(t, node){
  var s = (SCHEMA[t] || SCHEMA.__default).slice();
  var curModelValue = (node && node.params && node.params.model) || '';
  if(NO_MODEL[t]) return s;
  for(var i = 0; i < s.length; i++) if(s[i].k === 'model') return s;
  var at = 0;
  s.forEach(function(f, idx){ if(f.k === 'prompt') at = idx + 1; });
  var opts = modelOptsFor(t);
  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: opts, v: opts[0] || '跟随全局' });
  if(t === '视频生成' || t === '视频高清放大' || t === '视频放大'){
    /* 用当前选中的模型取档位；没选过才退回第一个 */
    var mv = (curModelValue && MODEL_CAP[curModelValue]) ? curModelValue : (opts[0] || '');
    var cap = MODEL_CAP[mv] || {};
    if(cap.durations && cap.durations.length){
      s.push({ k:'dur', lb:'时长', t:'select',
               opt: cap.durations.map(function(x){ return x + 's'; }),
               v: (cap.durations[0] + 's') });
    }
    if(cap.resolutions && cap.resolutions.length){
      var pickRes = cap.resolutions.indexOf('720p') >= 0 ? '720p'
                  : cap.resolutions[cap.resolutions.length - 1];
      s.push({ k:'vres', lb:'分辨率', t:'select', opt: cap.resolutions.slice(), v: pickRes });
    }
    if(cap.ratios && cap.ratios.length){
      s.push({ k:'vratio', lb:'比例', t:'select', opt: cap.ratios.slice(), v: cap.ratios[0] });
    }
    s.push({ k:'audio', lb:'生成声音', t:'seg', opt:['开','关'], v: (cap.key === 1 && t === '视频生成') ? '开' : '关' });
    /* v3.11 · 视频工作区三组：场景 / 机位 / 运镜 */
    if(t === '视频生成'){
      s.push({ k:'scene', lb:'场景', t:'select',
               opt: ['（不指定）'].concat(CAM8.map(function(x){ return x.n; })), v:'（不指定）' });
      s.push({ k:'camline', lb:'机位套装（并进提示词，可改）', t:'text',
               ph:'选场景后自动填；也可手写：Canon EOS R5 · RF 15-35mm f/2.8L · 24mm · f/8，平视一点透视…' });
      s.push({ k:'mv', lb:'运镜', t:'chips',
               opt:['推拉','摇移','环绕','跟随','航拍','固定'], on:['推拉'] });
      s.push({ k:'mvsub', lb:'推拉细分', t:'seg',
               opt:['推进','拉远','变焦推进','变焦拉远'], v:'变焦推进' });
    }
  }
  /* 能力门槛写清楚，别让人选了一个做不了这件事的模型还不知道 */
  var note = {
    '拆图层': '拆层能力：Nano Banana 3 最多 6 层（按张计费），Seedream 5.5 最多 99 层并带文字 OCR',
    '视频生成': '出片约 30 秒到几分钟，期间可以继续编辑画布；失败原因会写在节点上'
  }[t];
  if(note) s.splice(at + 1, 0, { k:'__cap', t:'hint', text: note });
  return s;
}

/* ================= 状态 ================= */
var S = {
  nodes: [], links: [],
  tx: 40, ty: 40, k: 0.72,
  sel: {}, gsel: null, drag: null,
  boardId: 'preview', boardName: '未命名画布'
};
var uid = 0;
function nid(p){ uid += 1; return p + '-' + uid; }

function mkNode(type, x, y, id){
  var p = {};
  schemaOf(type).forEach(function(f){
    if(f.t === 'chips') p[f.k] = (f.on || []).slice();
    else if(f.t === 'slider') p[f.k] = f.v;
    else if(f.opt) p[f.k] = f.v;
    else p[f.k] = '';
  });
  if(type === '视频生成' || type === '视频高清放大' || type === '视频放大'){
    var vm = modelOptsFor(type)[0] || '';
    var vc = MODEL_CAP[vm] || {};
    p.dur = ((vc.durations && vc.durations[0]) || 5) + 's';
    p.vres = (vc.resolutions && (vc.resolutions.indexOf('720p') >= 0 ? '720p'
             : vc.resolutions[vc.resolutions.length - 1])) || '720p';
    p.vratio = (vc.ratios && vc.ratios[0]) || '16:9';
    p.audio = '开';
  }
  if(type === '分层 SVG'){
    p.hidden = []; p.headline = '秋日上新';
    p.model = modelOptsFor('分层 SVG')[0] || 'Nano Banana 3';
  }
  return { id: id || nid('n'), type: type, x: x, y: y, params: p, collapsed: false };
}
/* ================= 工具函数 ================= */
function $(s){ return document.querySelector(s); }
function toast(msg){
  /* v3.12.11 · 提示语跟界面语言；整句命中才替换，带变量的原样显示 */
  var s0 = String(msg == null ? '' : msg);
  var tr = (typeof LAB_T === 'function') ? LAB_T('t:' + s0, null) : null;
  var t = $('#toast'); t.textContent = (tr != null ? tr : s0); t.classList.add('show');
  clearTimeout(t._t); t._t = setTimeout(function(){ t.classList.remove('show'); }, 1900);
}
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

function sizeOf(n){
  if(n.type === '__group') return { w: n.w, h: n.h };
  var el = document.querySelector('.node[data-id="' + n.id + '"]');
  if(el && el.offsetWidth) return { w: el.offsetWidth, h: el.offsetHeight };
  return { w: 252, h: n.collapsed ? 34 : 240 };
}

/* ================= 渲染 ================= */
function renderAll(){ renderNodes(); renderLinks(); applyView(); updateStat(); }

function applyView(){
  $('#world').style.transform = 'translate(' + S.tx + 'px,' + S.ty + 'px) scale(' + S.k + ')';
  $('#zoomv').textContent = Math.round(S.k * 100) + '%';
}
function updateStat(){
  $('#stat').textContent = S.nodes.filter(function(n){ return n.type !== '__group'; }).length +
    ' 节点 · ' + S.links.length + ' 连线';
}

var JUST_DONE = {};
function isNodeBusy(id){
  return Boolean((typeof GEN_BUSY !== 'undefined' && GEN_BUSY[id]) ||
                 (typeof VID_BUSY !== 'undefined' && VID_BUSY[id]));
}
function markNodeJustDone(id){
  JUST_DONE[id] = Date.now();
  setTimeout(function(){
    if(JUST_DONE[id] && (Date.now() - JUST_DONE[id]) >= 880){
      delete JUST_DONE[id];
      var nodeEl = document.querySelector('.node[data-id="' + id + '"]');
      if(nodeEl) nodeEl.classList.remove('is-just-done');
    }
  }, 940);
}

function renderNodes(){
  var world = $('#world');
  Array.prototype.forEach.call(world.querySelectorAll('.node,.gbox'), function(el){ el.remove(); });
  $('#empty').hidden = S.nodes.length > 0;

  S.nodes.filter(function(n){ return n.type === '__group'; }).forEach(function(g){
    var b = document.createElement('div');
    b.className = 'gbox' + (S.gsel === g.id ? ' sel' : '');
    b.style.cssText = 'left:' + g.x + 'px;top:' + g.y + 'px;width:' + g.w + 'px;height:' + g.h + 'px';
    b.dataset.id = g.id;
    var lb = document.createElement('div');
    lb.className = 'glabel'; lb.textContent = g.title;
    lb.addEventListener('mousedown', function(e){ e.stopPropagation(); selectGroup(g.id); });
    b.appendChild(lb);
    world.appendChild(b);
  });

  var nowTs = Date.now();
  S.nodes.filter(function(n){ return n.type !== '__group'; }).forEach(function(n){
    var el = document.createElement('div');
    var busy = isNodeBusy(n.id);
    var justDone = Boolean(JUST_DONE[n.id] && (nowTs - JUST_DONE[n.id]) < 920);
    el.className = 'node' +
      (S.sel[n.id] ? ' sel' : '') +
      (n.collapsed ? ' collapsed' : '') +
      (busy ? ' is-busy snc-border-beam' : '') +
      (justDone ? ' is-just-done' : '');
    el.style.cssText = 'left:' + n.x + 'px;top:' + n.y + 'px';
    el.dataset.id = n.id;
    var isV = n.type === '视频生成' || n.type === '视频高清放大' || n.type === '视频放大';
    var isSvg = n.type === '分层 SVG';
    var price = NO_MODEL[n.type] ? (n.type === '高清放大' ? '免费' : '') : priceOf(n);
    var genLabel = busy
      ? (isV ? '视频生成中…' : n.type === '高清放大' ? '超分放大中…' : '生成中…')
      : (isV ? '生成视频' : n.type === '高清放大' ? '开始放大' : '生成图像');
    var body = isSvg ? svgBody(n) :
      ((n.video ? '<div class="node-media-wrap"><video class="node-vid" src="' + n.video + '" controls preload="metadata"' +
                   ' style="width:100%;border-radius:8px;display:block"></video></div>' : '') +
       /* v3.12.2 · 图片节点以前根本没有展示位：出图了也没地方放。
          现在有 dataUrl 就把结果贴在参数上面，和视频节点一个位置。 */
       (n.dataUrl ? '<div class="node-media-wrap"><img class="node-img" src="' + n.dataUrl + '" alt="" draggable="false"' +
                    ' style="width:100%;border-radius:8px;display:block;background:#0a0b0d"></div>' : '') +
       (n.thumbOnly ? '<div class="cap-hint">预览用缩略图 · 重新生成可拿回原图</div>' : '') +
       (n.err ? '<div class="cap-hint" style="border-color:var(--warn-fg);color:var(--warn-fg)">' +
                esc(String(n.err).slice(0, 120)) + '</div>' : '') +
       (n.vidErr ? '<div class="cap-hint" style="border-color:var(--warn-fg);color:var(--warn-fg)">' +
                   esc(String(n.vidErr).slice(0, 120)) + '</div>' : '') +
       fieldsHTML(n) +
        '<div class="io"><span>参考图 ' + S.links.filter(function(l){ return l.to === n.id; }).length +
        ' / ' + refMaxOf(n) + '</span><span>输出 ' +
        S.links.filter(function(l){ return l.from === n.id; }).length + '</span></div>' +
        '<button class="gen' + (busy ? ' is-shimmer' : '') + '" data-gen="' + n.id + '"' + (busy ? ' disabled' : '') + '>' +
        genLabel +
        (!busy && price ? '<span class="dm">' + price + '</span>' : '') + '</button>');
    el.innerHTML =
      '<div class="node-hd">' +
        '<span class="node-ic">◆</span>' +
        '<span class="node-ti">' + esc(n.type) + '</span>' +
        '<span class="node-bd">' + (isV ? '视频' : isSvg ? '矢量' : '图像') + '</span>' +
        '<button class="node-fd" data-fold="' + n.id + '">' + (n.collapsed ? '▸' : '▾') + '</button>' +
      '</div>' +
      '<div class="node-body">' + body + '</div>' +
      '<span class="port in" data-node="' + n.id + '" data-kind="in" title="连入：接收上游图片"></span>' +
      '<span class="port out" data-node="' + n.id + '" data-kind="out" title="连出：拖到下一个节点"></span>';
    world.appendChild(el);
    if(justDone && window.SNC_VFX && typeof window.SNC_VFX.revealImage === 'function'){
      var mw = el.querySelector('.node-media-wrap');
      if(mw) window.SNC_VFX.revealImage(mw, { mode: 'optical' });
    }
  });
}

function fieldsHTML(n){
  return schemaOf(n.type, n).map(function(f){
    var v = n.params[f.k];
    if(f.t === 'text'){
      return '<label class="f"><span class="f-lb">' + esc(f.lb) + '</span>' +
        '<textarea data-id="' + n.id + '" data-k="' + f.k + '" placeholder="' + esc(f.ph || '') + '">' +
        esc(v || '') + '</textarea></label>';
    }
    if(f.t === 'select'){
      var opts = f.opt.slice(), cur = v;
      /* v3.12.4 · 档位按模型能力收敛。
         Seedream 5.x 的 pixel_max 只到 2K，界面上给 4K，后端会悄悄降到 2K ——
         用户以为拿到了 4K。这里直接把模型撑不住的档位拿掉，选都选不到。 */
      if(f.k === 'res'){
        var cp0 = MODEL_CAP[modelOf(n)] || {};
        var side0 = cp0.maxSide || 4096;
        var allow = side0 >= 4096 ? ['1K', '2K', '4K']
                  : (side0 >= 2048 ? ['1K', '2K'] : ['1K']);
        if(cp0.res8k) allow.push('8K');
        opts = allow.slice();
        if(cur && allow.indexOf(cur) < 0){
          cur = allow[Math.max(0, allow.length - 1)];
          n.params.res = cur;        // 顺手修正节点值，别让提交时还发旧档位
        }
      }
      return '<label class="f"><span class="f-lb">' + esc(f.lb) + '</span><select data-id="' + n.id +
        '" data-k="' + f.k + '">' + opts.map(function(o){
          var dis = (f.k === 'res' && o === '8K' && !can8K(n));
          var tail = dis ? '（仅 NB3）' : '';
          /* v3.10 · 模型下拉如实标注：没配 Key 的置灰，通道没写的写清「待接入」 */
          if(f.k === 'model' && o !== '跟随全局'){
            var c = MODEL_CAP[o];
            if(c && !c.key){ dis = true; tail = '（未配置 Key）'; }
            else if(c && c.pending){ tail = '（通道待接入）'; }
          }
          return '<option value="' + esc(o) + '"' + (o === cur ? ' selected' : '') +
            (dis ? ' disabled' : '') + '>' + esc(o) + tail + '</option>';
        }).join('') + '</select></label>';
    }
    if(f.t === 'seg'){
      return '<div class="f"><span class="f-lb">' + esc(f.lb) + '</span><div class="seg">' +
        f.opt.map(function(o){
          return '<button class="' + (o === v ? 'on' : '') + '" data-seg="' + n.id + '" data-k="' + f.k +
            '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div></div>';
    }
    if(f.t === 'chips'){
      return '<div class="f"><span class="f-lb">' + esc(f.lb) + '</span><div class="chips">' +
        f.opt.map(function(o){
          return '<button class="pill' + ((v || []).indexOf(o) >= 0 ? ' on' : '') + '" data-pill="' + n.id +
            '" data-k="' + f.k + '" data-v="' + esc(o) + '">' + esc(o) + '</button>'; }).join('') + '</div></div>';
    }
    if(f.t === 'hint'){
      return '<div class="cap-hint">' + esc(f.text || '') + '</div>';
    }
    if(f.t === 'slider'){
      return '<div class="f"><span class="f-lb">' + esc(f.lb) + ' <b>' + v + '%</b></span>' +
        '<input class="rng" type="range" min="' + f.min + '" max="' + f.max + '" value="' + v +
        '" data-rng="' + n.id + '" data-k="' + f.k + '"></div>';
    }
    return '';
  }).join('');
}

/* ================= 分层 SVG：本地就能改字、开关图层、导出 =================
   Nano Banana 3 能直接吐分层 SVG（image/svg+xml）：背景 / 物体 / 文字各成一组，
   文字是「活」的。所以拿到之后改字、换语言、开关图层都不必再调模型——
   这一块纯前端就能做，也是实验区最值得先做出来的东西。 */
function svgDoc(n){
  var hid = n.params.hidden || [];
  var head = n.params.headline || '秋日上新';
  var off = function(k){ return hid.indexOf(k) >= 0 ? ' style="display:none"' : ''; };
  return '<svg class="svgdoc" viewBox="0 0 240 150" xmlns="http://www.w3.org/2000/svg">' +
    '<g id="bg"' + off('bg') + '>' +
      '<rect width="240" height="150" fill="#15181d"/>' +
      '<rect y="104" width="240" height="46" fill="#1d2228"/>' +
    '</g>' +
    '<g id="object"' + off('object') + '>' +
      '<rect x="96" y="52" width="48" height="62" rx="10" fill="var(--accent)"/>' +
      '<rect x="108" y="38" width="24" height="16" rx="4" fill="#c9532f"/>' +
    '</g>' +
    '<g id="text"' + off('text') + '>' +
      '<text id="hd" x="14" y="36" font-size="19" fill="#e9e7e2">' + esc(head) + '</text>' +
      '<text x="14" y="56" font-size="10" fill="#8f8c85">AUTUMN COLLECTION</text>' +
      '<text x="14" y="140" font-size="9" fill="#6f6b64">LIVE TEXT · 本地改字，不再调用模型</text>' +
    '</g>' +
  '</svg>';
}
function layerRow(n, k, label){
  var on = (n.params.hidden || []).indexOf(k) < 0;
  return '<button class="lrow' + (on ? ' on' : '') + '" data-layer="' + k + '" data-id="' + n.id + '">' +
    '<i class="ld"></i>' + label + '</button>';
}
function svgBody(n){
  /* 分层 SVG 是 NB3 独有的能力，模型必须能看见、也必须只有它一个可选 */
  var opts = modelOptsFor('分层 SVG');
  var cur = n.params.model || opts[0] || 'Nano Banana 3';
  if(opts.indexOf(cur) < 0) cur = opts[0] || 'Nano Banana 3';
  var modelHtml = '<label class="f"><span class="f-lb">模型</span><select data-id="' + n.id +
    '" data-k="model">' + opts.map(function(o){
      return '<option' + (o === cur ? ' selected' : '') + '>' + esc(o) + '</option>';
    }).join('') + '</select></label>' +
    '<div class="cap-hint">分层 SVG 只有 Nano Banana 3 能出（imageConfig.task = SVG_LAYERING，' +
    '只接受 1K/2K）。其它模型给不了可编辑的文字层。</div>';
  return modelHtml + '<div class="svgwrap">' + svgDoc(n) + '</div>' +
    '<div class="layers">' + layerRow(n, 'bg', '背景') + layerRow(n, 'object', '主体') +
    layerRow(n, 'text', '文字') + '</div>' +
    '<label class="f"><span class="f-lb">标题文字</span>' +
    '<input type="text" data-id="' + n.id + '" data-k="headline" value="' + esc(n.params.headline || '') +
    '" placeholder="直接改这里的字"></label>' +
    '<button class="gen" data-svgexport="' + n.id + '">导出 SVG（含图层）</button>';
}
function exportSvg(n){
  var src = svgDoc(n).replace('<svg class="svgdoc" ', '<svg ');
  var blob = new Blob(['<?xml version="1.0" encoding="UTF-8"?>\n' + src], {type: 'image/svg+xml'});
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = (n.params.headline || 'layers') + '.svg';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(url); }, 2000);
  toast('已导出 SVG：图层和文字都是活的可编辑');
}

function renderLinks(){
  var svg = $('#links');
  svg.innerHTML = '<defs><linearGradient id="labWireGrad" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stop-color="var(--edge, #8d92ab)" stop-opacity="0.72"/><stop offset="100%" stop-color="var(--accent)" stop-opacity="0.96"/></linearGradient></defs>';
  S.links.forEach(function(l){
    var a = byId(l.from), b = byId(l.to);
    if(!a || !b) return;
    var ra = sizeOf(a), rb = sizeOf(b);
    var x1 = a.x + ra.w, y1 = a.y + ra.h / 2, x2 = b.x, y2 = b.y + rb.h / 2;
    var pathD = bez(x1, y1, x2, y2);
    var hot = Boolean(S.sel && (S.sel[a.id] || S.sel[b.id]));
    var activeBeam = isNodeBusy(a.id) || isNodeBusy(b.id);
    var p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', pathD);
    p.setAttribute('fill', 'none');
    p.setAttribute('data-link', l.id);
    if(activeBeam){
      p.setAttribute('class', 'is-beam-base');
      svg.appendChild(p);
      var beam = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      beam.setAttribute('d', pathD);
      beam.setAttribute('class', 'is-beam');
      beam.setAttribute('aria-hidden', 'true');
      svg.appendChild(beam);
    } else {
      p.setAttribute('stroke', hot ? 'url(#labWireGrad)' : 'var(--line3)');
      p.setAttribute('stroke-width', hot ? '1.6' : '1.35');
      if(hot) p.setAttribute('class', 'is-flow');
      svg.appendChild(p);
    }
  });
}
function bez(x1, y1, x2, y2){
  var d = Math.max(40, Math.abs(x2 - x1) * 0.5);
  return 'M ' + x1 + ' ' + y1 + ' C ' + (x1 + d) + ' ' + y1 + ', ' + (x2 - d) + ' ' + y2 + ', ' + x2 + ' ' + y2;
}
function byId(id){
  for(var i = 0; i < S.nodes.length; i++) if(S.nodes[i].id === id) return S.nodes[i];
  return null;
}

/* ================= 撤销 / 重做 / 存档 ================= */
var undoStack = [], redoStack = [];
function snap(){ return JSON.stringify({ n: S.nodes, l: S.links }); }
function pushUndo(){
  undoStack.push(snap());
  if(undoStack.length > 50) undoStack.shift();
  redoStack.length = 0;
  syncUndo();
}
function syncUndo(){
  $('#btn-undo').disabled = !undoStack.length;
  $('#btn-redo').disabled = !redoStack.length;
}
function restore(raw){
  var d = JSON.parse(raw);
  S.nodes = d.n; S.links = d.l; S.sel = {}; S.gsel = null; $('#gbar').hidden = true;
  renderAll(); save();
}
function doUndo(){
  if(!undoStack.length) return;
  redoStack.push(snap());
  restore(undoStack.pop()); syncUndo();
  toast('已撤销');
}
function doRedo(){
  if(!redoStack.length) return;
  undoStack.push(snap());
  restore(redoStack.pop()); syncUndo();
  toast('已重做');
}

var saveT = null;
/* v3.12.2 · 存档里只放缩略图。
   localStorage 上限 5–10MB，一张 4K 原图的 base64 就有 5MB 以上，
   存两张就开始抛 QuotaExceeded。"能看图"比"存原图"重要，原图留在内存里。 */
function nodesForStore(){
  return S.nodes.map(function(n){
    if(!n.dataUrl) return n;
    var c = {}, k;
    for(k in n) if(Object.prototype.hasOwnProperty.call(n, k)) c[k] = n[k];
    if(n.thumb){ c.dataUrl = n.thumb; c.thumbOnly = 1; }
    else delete c.dataUrl;
    delete c.thumb;
    return c;
  });
}
function save(){
  clearTimeout(saveT);
  saveT = setTimeout(function(){
    try{
      localStorage.setItem('snc.lab.v1.' + S.boardId, JSON.stringify({
        v: 1, nodes: nodesForStore(), links: S.links, view: { tx: S.tx, ty: S.ty, k: S.k }
      }));
    }catch(e){ toast('本机存档失败：' + e.message); }
  }, 350);
}
function load(){
  var raw = null;
  try{ raw = localStorage.getItem('snc.lab.v1.' + S.boardId); }catch(e){ return false; }
  if(!raw) return false;
  try{
    var d = JSON.parse(raw);
    if(!d || !d.nodes) return false;
    S.nodes = d.nodes; S.links = d.links || [];
    if(d.view){ S.tx = d.view.tx; S.ty = d.view.ty; S.k = d.view.k; }
    var maxId = 0;
    S.nodes.forEach(function(n){
      var m = String((n && n.id) || '').match(/(\d+)$/);
      if(m) maxId = Math.max(maxId, parseInt(m[1], 10) || 0);
    });
    S.links.forEach(function(l){
      var m = String((l && l.id) || '').match(/(\d+)$/);
      if(m) maxId = Math.max(maxId, parseInt(m[1], 10) || 0);
    });
    uid = Math.max(S.nodes.length, maxId) + 1;
    return true;
  }catch(e){ return false; }
}

/* ================= v3.11 · 实验项目 =================
   以前实验区只有"当前这一个画布"：存档键写死成 snc.lab.v1.<父页 boardId>，
   想开第二个实验就得先删掉第一个。这里给它自己的项目表：
     · 项目清单存 snc.lab.projects.v1（id / name / at）
     · 每个项目的节点数据仍存 snc.lab.v1.<id>，和旧存档完全兼容
     · 主画布的画布列表不受影响 —— 实验项目是实验区内部的事
   切换项目时会先把当前项目落盘（saveNow），否则正在编辑的节点会丢。 */
var PROJ_KEY = 'snc.lab.projects.v1';
var PROJS = [];

function projLoad(){
  try{ PROJS = JSON.parse(localStorage.getItem(PROJ_KEY) || '[]') || []; }catch(e){ PROJS = []; }
  if(!PROJS.length){
    PROJS = [{ id: S.boardId, name: S.boardName || '未命名实验', at: Date.now() }];
    projSave();
  }
  return PROJS;
}
function projSave(){
  try{ localStorage.setItem(PROJ_KEY, JSON.stringify(PROJS)); }catch(e){}
}
function projTouch(id){
  PROJS.forEach(function(p){ if(p.id === id) p.at = Date.now(); });
  projSave();
}
/* 立刻落盘（切换 / 关闭前用，绕过 save() 的 350ms 防抖） */
function saveNow(){
  clearTimeout(saveT);
  try{
    localStorage.setItem('snc.lab.v1.' + S.boardId, JSON.stringify({
      v: 1, nodes: nodesForStore(), links: S.links, view: { tx: S.tx, ty: S.ty, k: S.k }
    }));
  }catch(e){}
}
function projRender(){
  var list = $('#proj-list');
  if(!list) return;
  var cnt = $('#proj-count');
  if(cnt) cnt.textContent = PROJS.length + ' 个';
  list.innerHTML = PROJS.slice().sort(function(a, b){ return (b.at || 0) - (a.at || 0); })
    .map(function(p){
      var on = p.id === S.boardId;
      var d = p.at ? new Date(p.at) : null;
      var at = d ? ((d.getMonth() + 1) + '/' + d.getDate()) : '';
      return '<div class="pm-row' + (on ? ' on' : '') + '" data-pid="' + esc(p.id) + '">' +
        '<span class="nm" title="' + esc(p.name) + '">' + esc(p.name) + '</span>' +
        '<span class="at">' + at + '</span>' +
        '<span class="ops">' +
          '<button type="button" class="pm-op" data-pop="rename" data-pid="' + esc(p.id) + '" title="重命名">✎</button>' +
          '<button type="button" class="pm-op" data-pop="dup" data-pid="' + esc(p.id) + '" title="复制一份">⧉</button>' +
          '<button type="button" class="pm-op danger" data-pop="del" data-pid="' + esc(p.id) + '" title="删除项目">🗑</button>' +
        '</span></div>';
    }).join('');
}
function projMenuToggle(force){
  var m = $('#projmenu');
  if(!m) return;
  var show = (force === undefined) ? m.hidden : !!force;
  if(show){ projRender(); m.hidden = false; }
  else m.hidden = true;
}
function projSwitch(id){
  if(!id || id === S.boardId) return;
  /* S.boardId 为空 = 从"删掉当前项目"里调过来的，这时不能落盘，
     否则会在 snc.lab.v1.（空后缀）留一份脏档 */
  if(S.boardId) saveNow();
  S.boardId = id;
  var meta = PROJS.filter(function(p){ return p.id === id; })[0];
  S.boardName = (meta && meta.name) || '未命名实验';
  S.nodes = []; S.links = []; S.sel = {}; S.gsel = null;
  undoStack = []; redoStack = [];
  uid = 0;
  load();
  $('#board-name').textContent = S.boardName;
  applyView(); renderNodes(); renderLinks(); syncUndo(); clearSel();
  projRender();
  toast('已切换到「' + S.boardName + '」');
}
function projNew(){
  saveNow();
  var id = 'p' + Date.now().toString(36);
  var name = '实验 ' + (PROJS.length + 1);
  PROJS.push({ id: id, name: name, at: Date.now() });
  projSave();
  S.boardId = id; S.boardName = name;
  S.nodes = []; S.links = []; S.sel = {}; S.gsel = null;
  undoStack = []; redoStack = []; uid = 0;
  $('#board-name').textContent = name;
  applyView(); renderNodes(); renderLinks(); syncUndo(); clearSel();
  projRender();
  toast('已新建「' + name + '」· 空画布');
}
function projRename(id){
  var meta = PROJS.filter(function(p){ return p.id === id; })[0];
  if(!meta) return;
  var nv = window.prompt('项目名称', meta.name);
  if(nv === null) return;
  nv = String(nv).trim().slice(0, 24);
  if(!nv) return;
  meta.name = nv;
  projSave();
  if(id === S.boardId){ S.boardName = nv; $('#board-name').textContent = nv; }
  projRender();
  toast('已重命名');
}
function projDup(id){
  var meta = PROJS.filter(function(p){ return p.id === id; })[0];
  if(!meta) return;
  saveNow();
  var raw = null;
  try{ raw = localStorage.getItem('snc.lab.v1.' + id); }catch(e){}
  var nid2 = 'p' + Date.now().toString(36);
  try{ if(raw) localStorage.setItem('snc.lab.v1.' + nid2, raw); }catch(e){}
  PROJS.push({ id: nid2, name: meta.name + ' 副本', at: Date.now() });
  projSave();
  projRender();
  toast('已复制一份，可独立编辑');
}
function projDel(id){
  if(PROJS.length <= 1){ toast('至少保留一个项目'); return; }
  var meta = PROJS.filter(function(p){ return p.id === id; })[0];
  if(!meta) return;
  if(!window.confirm('删除「' + meta.name + '」？其中的节点会一起删掉，不能恢复')) return;
  try{ localStorage.removeItem('snc.lab.v1.' + id); }catch(e){}
  PROJS = PROJS.filter(function(p){ return p.id !== id; });
  projSave();
  if(id === S.boardId){
    var next = PROJS.slice().sort(function(a, b){ return (b.at || 0) - (a.at || 0); })[0];
    S.boardId = '';            // 强制走一次切换
    projSwitch(next.id);
  }else{
    projRender();
  }
  toast('已删除项目');
}


/* ================= 交互：视口 ================= */
var vp = $('#viewport');
vp.addEventListener('mousedown', function(e){
  var onNode = e.target.closest('.node'), onGroup = e.target.closest('.gbox');
  if(e.button === 1 || e.button === 2){
    S.drag = { kind: 'pan', sx: e.clientX, sy: e.clientY, ox: S.tx, oy: S.ty };
    vp.style.cursor = 'grabbing'; e.preventDefault(); return;
  }
  if(e.button === 0 && !onNode && !onGroup){
    clearSel();
    S.drag = { kind: 'box', sx: e.clientX, sy: e.clientY };
  }
});
document.addEventListener('mousemove', function(e){
  var d = S.drag; if(!d) return;
  /* 松手兜底：鼠标在窗口外松开时收不到 mouseup，虚线会永远留在画布上。
     这里只要发现按键已经全松开，就按「取消」处理。 */
  if(d.kind === 'link' && e.buttons === 0){ cancelDrag(); return; }
  if(d.kind === 'pan'){
    S.tx = d.ox + (e.clientX - d.sx);
    S.ty = d.oy + (e.clientY - d.sy);
    applyView();
  }else if(d.kind === 'node'){
    var n = byId(d.id); if(!n) return;
    n.x = d.ox + (e.clientX - d.sx) / S.k;
    n.y = d.oy + (e.clientY - d.sy) / S.k;
    var el = document.querySelector('.node[data-id="' + n.id + '"]');
    if(el){ el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; }
    renderLinks();
  }else if(d.kind === 'link'){
    var wr = $('#world').getBoundingClientRect();
    var x2 = (e.clientX - wr.left) / S.k, y2 = (e.clientY - wr.top) / S.k;
    var from = byId(d.from);
    if(from){
      var r = sizeOf(from);
      $('#preview').innerHTML = '<path d="' + bez(from.x + r.w, from.y + r.h / 2, x2, y2) +
        '" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-dasharray="6 4"/>';
    }
  }else if(d.kind === 'box'){    var bx = $('#box');
    var x = Math.min(d.sx, e.clientX), y = Math.min(d.sy, e.clientY);
    bx.style.display = 'block';
    bx.style.left = x + 'px'; bx.style.top = y + 'px';
    bx.style.width = Math.abs(e.clientX - d.sx) + 'px';
    bx.style.height = Math.abs(e.clientY - d.sy) + 'px';
  }
});
document.addEventListener('mouseup', function(e){
  var d = S.drag; if(!d) return;
  if(d.kind === 'box'){
    $('#box').style.display = 'none';
    var wr = $('#world').getBoundingClientRect();
    var x1 = (Math.min(d.sx, e.clientX) - wr.left) / S.k, y1 = (Math.min(d.sy, e.clientY) - wr.top) / S.k;
    var x2 = (Math.max(d.sx, e.clientX) - wr.left) / S.k, y2 = (Math.max(d.sy, e.clientY) - wr.top) / S.k;
    S.sel = {};
    S.nodes.filter(function(n){ return n.type !== '__group'; }).forEach(function(n){
      var r = sizeOf(n);
      if(n.x + r.w > x1 && n.x < x2 && n.y + r.h > y1 && n.y < y2) S.sel[n.id] = 1;
    });
    renderNodes(); renderLinks();
  }else if(d.kind === 'link'){
    $('#preview').innerHTML = '';
    var el = document.elementFromPoint(e.clientX, e.clientY);
    var tgt = el && el.closest ? el.closest('.node') : null;
    if(tgt){
      var toId = tgt.dataset.id;
      var dup = S.links.some(function(l){ return l.from === d.from && l.to === toId; });
      if(toId !== d.from && !dup){
        pushUndo();
        S.links.push({ id: nid('l'), from: d.from, to: toId });
        renderAll(); save(); toast('已连接');
      }
    }
  }else if(d.kind === 'node' || d.kind === 'pan'){
    save();
  }
  S.drag = null; vp.style.cursor = '';
});
/* 拖动中途窗口失焦（切到别的程序）也要收干净，否则虚线/框选会僵在画布上 */
function cancelDrag(){
  if(!S.drag) return;
  if(S.drag.kind === 'link') $('#preview').innerHTML = '';
  if(S.drag.kind === 'box') $('#box').style.display = 'none';
  S.drag = null; vp.style.cursor = '';
}
window.addEventListener('blur', cancelDrag);

vp.addEventListener('wheel', function(e){
  e.preventDefault();
  var r = vp.getBoundingClientRect();
  var mx = e.clientX - r.left, my = e.clientY - r.top;
  var f = e.deltaY < 0 ? 1.1 : 0.9;
  var nk = Math.min(2, Math.max(0.25, S.k * f));
  S.tx = mx - (mx - S.tx) * (nk / S.k);
  S.ty = my - (my - S.ty) * (nk / S.k);
  S.k = nk; applyView(); save();
}, { passive: false });

/* ================= 交互：节点 ================= */
$('#world').addEventListener('mousedown', function(e){
  var port = e.target.closest('.port');
  if(port && port.dataset.kind === 'out'){
    S.drag = { kind: 'link', from: port.dataset.node }; e.preventDefault(); return;
  }
  if(port) return;
  if(e.target.closest('input,textarea,select,button,.f')) return;
  var el = e.target.closest('.node');
  if(el){
    var id = el.dataset.id;
    if(!e.shiftKey){ S.sel = {}; S.gsel = null; $('#gbar').hidden = true; }
    S.sel[id] = 1;
    var n = byId(id);
    pushUndo();
    S.drag = { kind: 'node', id: id, sx: e.clientX, sy: e.clientY, ox: n.x, oy: n.y };
    renderNodes(); renderLinks(); switchTab('prop'); showInsp(id); e.preventDefault();
  }
});

$('#world').addEventListener('input', function(e){
  var t = e.target;
  if(t.dataset.rng){
    var n = byId(t.dataset.rng); if(!n) return;
    n.params[t.dataset.k] = +t.value;
    t.closest('.f').querySelector('.f-lb b').textContent = t.value + '%';
    save();
  }else if(t.dataset.id && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT')){
    var m = byId(t.dataset.id); if(m){ m.params[t.dataset.k] = t.value; save();
      /* 分层 SVG 的标题是活文字：改输入框，图上的字当场跟着变，不重建节点 */
      if(t.dataset.k === 'headline'){
        var hd = document.querySelector('.node[data-id="' + m.id + '"] #hd');
        if(hd) hd.textContent = t.value;
      }
    }
  }
});
$('#world').addEventListener('change', function(e){
  var t = e.target;
  if(t.tagName === 'SELECT' && t.dataset.id){
    var n = byId(t.dataset.id); if(!n) return;
    n.params[t.dataset.k] = t.value;
    /* 选场景 = 套一整套机位：把那句话直接写进 camline，用户随后可以改 */
    if(t.dataset.k === 'scene'){
      if(t.value === '（不指定）'){
        n.params.camline = '';
      }else{
        var hit = CAM8.filter(function(x){ return x.n === t.value; })[0];
        if(hit) n.params.camline = camSentenceOf(hit);
      }
    }
    /* 从 NB3 切到别的模型时，8K 不再合法：退回 4K，别留一个出不来的档位 */
    if(t.dataset.k === 'model' && !can8K(n) && n.params.res === '8K'){
      n.params.res = '4K';
      toast('8K 只有 Nano Banana 3 支持，已退回 4K');
    }
    renderNodes(); renderLinks(); save(); showInsp(n.id);
  }
});
$('#world').addEventListener('click', function(e){
  var fold = e.target.closest('[data-fold]');
  if(fold){
    var n = byId(fold.dataset.fold);
    pushUndo(); n.collapsed = !n.collapsed; renderNodes(); renderLinks(); save(); return;
  }
  var seg = e.target.closest('[data-seg]');
  if(seg){
    var a = byId(seg.dataset.seg);
    pushUndo(); a.params[seg.dataset.k] = seg.dataset.v;
    seg.parentNode.querySelectorAll('button').forEach(function(b){ b.classList.remove('on'); });
    seg.classList.add('on'); save(); showInsp(a.id); return;
  }
  var pill = e.target.closest('[data-pill]');
  if(pill){
    var b = byId(pill.dataset.pill);
    pushUndo();
    pill.classList.toggle('on');
    b.params[pill.dataset.k] = Array.prototype.map.call(
      pill.closest('.chips').querySelectorAll('.pill.on'), function(x){ return x.dataset.v; });
    save(); showInsp(b.id); return;
  }
  var gen = e.target.closest('[data-gen]');
  if(gen){
    var g = byId(gen.dataset.gen);
    if(!g) return;
    if(g.type === '视频生成' || g.type === '视频高清放大' || g.type === '视频放大'){ runVideo(g); return; }
    if(g.type === '高清放大'){ runEsrgan(g); return; }
    runGen(g);
    return;
  }
  /* 分层 SVG：开关某一层 */
  var lrow = e.target.closest('[data-layer]');
  if(lrow){
    var sn = byId(lrow.dataset.id);
    pushUndo();
    var hid = (sn.params.hidden || []).slice();
    var k = lrow.dataset.layer, i = hid.indexOf(k);
    if(i >= 0) hid.splice(i, 1); else hid.push(k);
    sn.params.hidden = hid;
    renderNodes(); renderLinks(); save(); switchTab('prop'); showInsp(sn.id);
    return;
  }
  var ex = e.target.closest('[data-svgexport]');
  if(ex){
    var xn = byId(ex.dataset.svgexport);
    if(xn) exportSvg(xn);
    return;
  }
});

/* 连线上点一下删除 */
$('#links').addEventListener('click', function(e){
  var p = e.target.closest('path'); if(!p) return;
  pushUndo();
  var id = p.getAttribute('data-link');
  S.links = S.links.filter(function(l){ return l.id !== id; });
  renderAll(); save(); toast('已删除连线');
});

/* ================= 属性面板 ================= */
function showInsp(id){
  var box = $('#insp');
  if(!id || !byId(id)){
    box.innerHTML = '<div class="insp-empty">选中画布上的节点<br>查看它的参数与输出</div>';
    return;
  }
  var n = byId(id);
  var inc = S.links.filter(function(l){ return l.to === n.id; }).length;
  var out = S.links.filter(function(l){ return l.from === n.id; }).length;
  var hasModel = !NO_MODEL[n.type];
  var cost = hasModel ? (priceOf(n) || '—')
    : (n.type === '高清放大' ? '免费（本地超分）' : '—');
  box.innerHTML =
    '<div class="insp-ti"><span class="node-ic">◆</span>' + esc(n.type) + '</div>' +
    '<div class="row"><span>节点 ID</span><b>' + esc(n.id) + '</b></div>' +
    (hasModel ? '<div class="row"><span>模型</span><b>' + esc(modelOf(n)) + '</b></div>' : '') +
    '<div class="row"><span>预计消耗</span><b>' + cost + '</b></div>' +
    '<div class="row"><span>输入 / 输出</span><b>' + inc + ' / ' + out + '</b></div>' +
    '<div class="row"><span>状态</span><b>参数已保存</b></div>' +
    '<div class="sect">参数快照</div><pre class="json">' + esc(JSON.stringify(n.params, null, 2)) + '</pre>' +
    '<div class="sect">输出</div><div class="hint">' +
    (n.type === '分层 SVG'
      ? '这是可编辑的分层文件：开关图层、改字都在本地，导出后能在设计软件里继续改。'
      : '还没出图。接入后这里显示结果缩略图，并可「送到主画布」。') + '</div>';
}

/* ================= 任务列表（本次按你的要求加回来） ================= */
var TASKS = [];
function hhmm(d){
  var p = function(n){ return (n < 10 ? '0' : '') + n; };
  return p(d.getHours()) + ':' + p(d.getMinutes());
}
/* v3.12.2 · 图片节点真调模型
   之前这里只有 addTask()：点「生成图像」只往任务面板塞一条记录，
   既不调 /api/generate，节点上也没有展示位 —— 用户看完只会觉得"点了没用"。
   现在补成真链路：拼提示词 → POST /api/generate → 结果贴到节点上。 */
var GEN_BUSY = {};
var RES_PX = { '1K': 1024, '1.5K': 1536, '2K': 2048, '4K': 4096, '8K': 8192 };

function resPxOf(n){
  var r = String((n.params && n.params.res) || '');
  return RES_PX[r] || 1024;
}
function ratioOf(n){
  var r = String((n.params && n.params.ratio) || '自动');
  return r === '自动' ? 'auto' : r;
}

/* 各节点的专有参数拼进提示词：lab 的节点是"参数化工具"，
   用户选的东西必须真的影响出图，否则那些下拉就是摆设。 */
function paramsToPrompt(n){
  var p = n.params || {}, out = [];
  var main = String(p.prompt || '').trim();
  if(main) out.push(main);
  ['layer', 'season', 'time', 'gender', 'posture', 'scene', 'camline'].forEach(function(k){
    var v = p[k];
    if(typeof v === 'string' && v && v !== '自动' && v !== '不指定' && v !== '（不指定）') out.push(v);
  });
  if(typeof p.density === 'number') out.push('种植密度 ' + p.density + '%');
  if(Array.isArray(p.preserve) && p.preserve.length) out.push('保持' + p.preserve.join('、'));
  var mv = (p.mv || []).join(' + ');
  if(mv) out.push('运镜：' + mv + (p.mvsub ? '（' + p.mvsub + '）' : ''));
  return out.join('，');
}

/* 存档里只放缩略图：localStorage 一共就 5–10MB，几张 4K 原图就能把它写爆 */
function makeLabThumb(n){
  if(!n || !n.dataUrl) return;
  var img = new Image();
  img.onload = function(){
    try{
      var max = 520, w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      var k = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      n.thumb = c.toDataURL('image/jpeg', 0.72);
      save();
    }catch(e){ /* 画不出来就不存缩略图，原图仍在内存里 */ }
  };
  img.src = n.dataUrl;
}

function runGen(n){
  if(!n || GEN_BUSY[n.id]) return;
  var mv = modelOf(n);
  var cap = MODEL_CAP[mv] || {};
  if(!cap.key){
    toast('「' + mv + '」还没配置 Key，换一个模型或到设置里填');
    return;
  }
  var prompt = paramsToPrompt(n);
  if(!prompt){
    toast('先写一句要生成什么');
    return;
  }
  GEN_BUSY[n.id] = true;
  n.err = '';
  var task = { id: 'T-' + (1000 + TASKS.length + 1), nodeId: n.id, type: n.type,
               at: new Date(), model: mv, status: 'running' };
  TASKS.unshift(task);
  renderTasks(); switchTab('task'); renderNodes(); renderLinks();
  toast('正在生成 · ' + mv + ' · 约 20–60 秒');

  var body = {
    provider: cap.provider || '',
    model: cap.id || '',
    prompt: prompt,
    ratio: ratioOf(n),
    res: resPxOf(n),
    images: []
  };
  /* 上游连进来的图当参考图 */
  S.links.filter(function(l){ return l.to === n.id; }).forEach(function(l){
    var up = byId(l.from);
    if(up && up.dataUrl) body.images.push(up.dataUrl);
  });

  fetch('/api/generate', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
  }).then(function(r){ return r.json(); }).then(function(d){
    GEN_BUSY[n.id] = false;
    if(!d || !d.ok){
      n.err = (d && d.error) || '生成失败';
      task.status = 'failed';
      renderNodes(); renderLinks(); renderTasks(); save();
      toast('失败：' + String(n.err).slice(0, 60));
      return;
    }
    if(!d.b64){
      n.err = '接口没有返回图片数据';
      task.status = 'failed';
      renderNodes(); renderLinks(); renderTasks();
      return;
    }
    n.dataUrl = 'data:image/' + (d.format || 'png') + ';base64,' + d.b64;
    n.realSize = d.size || '';
    n.modelUsed = d.model || mv;
    n.thumbOnly = 0;
    task.status = 'done';
    task.elapsed = Math.round((d.latencyMs || 0) / 1000);
    markNodeJustDone(n.id);
    renderNodes(); renderLinks(); renderTasks(); save();
    toast('出图完成 · ' + (d.size || '') + ' · ' + ((d.latencyMs || 0) / 1000).toFixed(0) + ' 秒');
    makeLabThumb(n);
  }).catch(function(e){
    GEN_BUSY[n.id] = false;
    n.err = '请求失败：' + ((e && e.message) || e);
    task.status = 'failed';
    renderNodes(); renderLinks(); renderTasks();
    toast('请求失败');
  });
}

/* v3.12.4 · 高清放大真跑本地超分（/api/esrgan，免费、确定）
   以前点「开始放大」只往任务面板记一条，节点不出图 —— 和图片生成一样的毛病。 */
function runEsrgan(n){
  if(!n || GEN_BUSY[n.id]) return;
  var up = null;
  S.links.filter(function(l){ return l.to === n.id; }).forEach(function(l){
    var src = byId(l.from);
    if(!up && src && src.dataUrl) up = src;
  });
  var img = (up && up.dataUrl) || n.dataUrl || '';
  if(!img){
    n.err = '先把一张图连到这个节点';
    renderNodes();
    toast('先把一张图连到这个节点');
    return;
  }
  var scale = /4/.test(String((n.params || {}).scale || '')) ? 4 : 2;
  GEN_BUSY[n.id] = true;
  n.err = '';
  var task = { id: 'T-' + (1000 + TASKS.length + 1), nodeId: n.id, type: n.type,
               at: new Date(), model: 'Real-ESRGAN ×' + scale, status: 'running' };
  TASKS.unshift(task);
  renderTasks(); switchTab('task'); renderNodes(); renderLinks();
  toast('本地超分中 · ×' + scale + ' · 免费但吃 CPU，可能要几十秒');

  fetch('/api/esrgan', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({image: img, scale: scale})
  }).then(function(r){ return r.json(); }).then(function(d){
    GEN_BUSY[n.id] = false;
    if(!d || !d.ok){
      n.err = (d && (d.error || d.message)) || '超分失败';
      task.status = 'failed';
      renderNodes(); renderLinks(); renderTasks();
      toast('超分失败：' + String(n.err).slice(0, 60));
      return;
    }
    n.dataUrl = 'data:image/' + (d.format || 'png') + ';base64,' + d.b64;
    n.realSize = (d.w || '') && (d.h || '') ? (d.w + '×' + d.h) : '';
    n.thumbOnly = 0;
    task.status = 'done';
    markNodeJustDone(n.id);
    renderNodes(); renderLinks(); renderTasks(); save();
    toast('放大完成 · ' + (n.realSize || '') + ' · 免费');
    makeLabThumb(n);
  }).catch(function(e){
    GEN_BUSY[n.id] = false;
    n.err = '请求失败：' + ((e && e.message) || e);
    task.status = 'failed';
    renderNodes(); renderLinks(); renderTasks();
    toast('超分请求失败');
  });
}

/* v3.10 · 视频真调后端：POST /api/video 同步等结果（Gemini 约 30s，Seedance 要轮询）。
   期间把节点置为生成中，任务卡同步状态；失败把原因写在节点上，不吞掉。 */
var VID_BUSY = {};
function runVideo(n){
  if(VID_BUSY[n.id]) return;
  var mv = modelOf(n);
  var cap = MODEL_CAP[mv] || {};
  if(!cap.key){
    toast('「' + mv + '」还没配置 Key，换一个模型或到设置里填');
    return;
  }
  VID_BUSY[n.id] = true;
  n.vidErr = '';
  var task = { id: 'T-' + (1000 + TASKS.length + 1), nodeId: n.id, type: n.type,
               at: new Date(), model: mv, status: 'running' };
  TASKS.unshift(task);
  renderTasks(); switchTab('task');
  renderNodes(); renderLinks();
  toast('正在生成视频 · ' + mv + ' · 可能需要 30 秒到几分钟');

  var dur = parseInt(String(n.params.dur || '5s'), 10) || 5;
  /* v3.11 · 机位与运镜并进提示词；用户没填的部分不硬编 */
  var extra = videoWords(n);
  var finalPrompt = String(n.params.prompt || '').trim();
  if(extra) finalPrompt = finalPrompt ? (finalPrompt.replace(/[。，,]\s*$/, '') + '。' + extra) : extra;
  var body = {
    provider: cap.provider || '',
    model: cap.id || '',
    prompt: finalPrompt,
    duration: dur,
    resolution: n.params.vres || '',
    ratio: n.params.vratio || '',
    audio: n.params.audio !== '关',
    images: []
  };
  /* 上游连进这个节点的图，作为参考图/首帧 */
  S.links.filter(function(l){ return l.to === n.id; }).forEach(function(l){
    var up = byId(l.from);
    if(up && up.dataUrl) body.images.push(up.dataUrl);
  });

  fetch('/api/video', {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)
  }).then(function(r){ return r.json(); }).then(function(d){
    VID_BUSY[n.id] = false;
    if(!d || !d.ok){
      n.vidErr = (d && d.error) || '生成失败';
      task.status = 'failed';
      renderTasks(); renderNodes(); renderLinks(); save();
      toast('视频生成失败：' + String(n.vidErr).slice(0, 60));
      return;
    }
    n.video = 'data:video/mp4;base64,' + d.b64;
    n.vidAt = Date.now();
    task.status = 'done';
    task.elapsed = d.elapsed || 0;
    markNodeJustDone(n.id);
    renderTasks(); renderNodes(); renderLinks(); save();
    toast('视频生成完成 · ' + Math.round((d.b64.length * 3 / 4) / 1048576 * 10) / 10 + ' MB');
  }).catch(function(e){
    VID_BUSY[n.id] = false;
    n.vidErr = '请求失败：' + (e && e.message ? e.message : e);
    task.status = 'failed';
    renderTasks(); renderNodes(); renderLinks();
    toast('视频请求失败');
  });
}

function addTask(n){
  TASKS.unshift({
    id: 'T-' + (1000 + TASKS.length + 1), nodeId: n.id, type: n.type,
    at: new Date(), model: n.params.model || '跟随全局'
  });
  renderTasks();
  switchTab('task');
  toast('「' + n.type + '」已加入任务 · 预计 ' + (priceOf(n) || '免费'));
}
function renderTasks(){
  var n = TASKS.length;
  $('#task-n').textContent = n;
  $('#tasks-empty').hidden = n > 0;
  $('#tasks-list').innerHTML = TASKS.map(function(t){
    return '<div class="task" data-task="' + esc(t.id) + '">' +
      '<div class="th">' + (t.type.indexOf('视频') >= 0 ? '视频' : '图像') + '</div>' +
      '<div class="mt"><div class="tn">' + esc(t.type) + '</div>' +
      '<div class="tm">' + esc(t.id) + ' · ' + hhmm(t.at) + ' · ' + esc(t.model) + '</div>' +
      '<div class="ts">' + (t.status === 'running' ? '生成中…'
        : t.status === 'done' ? ('完成' + (t.elapsed ? ' · ' + t.elapsed + 's' : ''))
        : t.status === 'failed' ? '失败' : '排队中 · 未接入真实出图') + '</div></div></div>';
  }).join('');
}
$('#tasks-list').addEventListener('click', function(e){
  var card = e.target.closest('[data-task]'); if(!card) return;
  var t = TASKS.filter(function(x){ return x.id === card.dataset.task; })[0];
  if(!t) return;
  var n = byId(t.nodeId);
  if(!n){ toast('这张卡已经不在了'); return; }
  S.sel = {}; S.sel[n.id] = 1;
  renderNodes(); renderLinks();
  centerOn(n); showInsp(n.id); switchTab('prop');
  toast('已定位到「' + n.type + '」');
});
function centerOn(n){
  var r = sizeOf(n);
  S.tx = $('#canvas').clientWidth / 2 - (n.x + r.w / 2) * S.k;
  S.ty = $('#canvas').clientHeight / 2 - (n.y + r.h / 2) * S.k;
  applyView(); save();
}
function switchTab(name){
  Array.prototype.forEach.call(document.querySelectorAll('.itab'), function(b){
    b.classList.toggle('on', b.dataset.tab === name);
  });
  $('#insp').hidden = name !== 'prop';
  $('#tasks').hidden = name !== 'task';
}
document.querySelector('.insp-tabs').addEventListener('click', function(e){
  var b = e.target.closest('.itab'); if(b) switchTab(b.dataset.tab);
});

function clearSel(){
  S.sel = {}; S.gsel = null; $('#gbar').hidden = true;
  renderNodes(); renderLinks(); showInsp(null);
}
function selectGroup(id){
  S.gsel = id; S.sel = {};
  renderNodes(); renderLinks();
  var g = byId(id);
  if(g){ $('#gbar').hidden = false; $('#gname').value = g.title; }
  showInsp(null);
}

/* ================= 左栏：节点库 ================= */
function renderLib(kw){
  var wrap = $('#lib-list');
  wrap.innerHTML = '';
  var k = (kw || '').trim().toLowerCase();
  ORDER.forEach(function(cat){
    var items = (LIB[cat] || []).filter(function(t){
      return !k || t.toLowerCase().indexOf(k) >= 0 || cat.toLowerCase().indexOf(k) >= 0;
    });
    if(!items.length) return;
    var g = document.createElement('div');
    g.className = 'grp';
    g.innerHTML = '<div class="grp-hd"><span>' + cat + ' <em>(' + items.length + ')</em></span>' +
      '<span style="color:var(--faint)">▾</span></div><div class="grp-items">' +
      items.map(function(t){ return '<button class="chip" data-add="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') +
      '</div>';
    g.querySelector('.grp-hd').addEventListener('click', function(){ g.classList.toggle('collapsed'); });
    wrap.appendChild(g);
  });
  if(!wrap.children.length) wrap.innerHTML = '<div class="hint" style="padding:8px 6px">没有匹配的工具</div>';
}

$('#lib-list').addEventListener('click', function(e){
  var b = e.target.closest('[data-add]'); if(!b) return;
  var sp = freeSpot();
  addNode(b.dataset.add, sp.x, sp.y);
});
$('#node-search').addEventListener('input', function(e){ renderLib(e.target.value); });

$('#btn-fold').addEventListener('click', function(){
  var lib = $('#lib');
  lib.classList.toggle('fold');
  this.textContent = lib.classList.contains('fold') ? '⟩' : '⟨';
  this.title = lib.classList.contains('fold') ? '展开节点库' : '折叠节点库';
});

/* v3.10 · 新节点不要都堆在画布中心：从中心向外按同心环找第一个不重叠的位置。
   以前固定「中心 ± 20px」，连加三个就完全叠住，拖都拖不开。 */
function freeSpot(){
  /* 占位按「最高的那类节点」估：分层 SVG 带预览图能到 400+，
     按 280 估就会出现看起来没叠、实际压住一半的情况。 */
  var W = 320, H = 410, GAP = 24;
  var wr = $('#world').getBoundingClientRect();
  var cx = ($('#canvas').clientWidth / 2 - wr.left) / S.k;
  var cy = ($('#canvas').clientHeight / 2 - wr.top) / S.k;

  function hits(x, y){
    return S.nodes.some(function(n){
      if(n.type === '__group') return false;
      var s2 = sizeOf(n);
      return !(x + W + GAP < n.x || x > n.x + s2.w + GAP ||
               y + H + GAP < n.y || y > n.y + s2.h + GAP);
    });
  }
  for(var r = 0; r < 14; r++){
    var slots = r === 0 ? 1 : r * 6;
    for(var i = 0; i < slots; i++){
      var ang = (i / slots) * Math.PI * 2 - Math.PI / 2;
      var x = cx + Math.cos(ang) * r * 180 - W / 2;
      var y = cy + Math.sin(ang) * r * 200 - H / 2;
      if(!hits(x, y)) return {x: Math.round(x), y: Math.round(y)};
    }
  }
  /* 找不到空位（画布太满）就往外甩，别叠在已有节点上 */
  return {x: Math.round(cx + 900), y: Math.round(cy + (Math.random() - .5) * 600)};
}

function addNode(type, x, y){
  pushUndo();
  var n = mkNode(type, x, y);
  S.nodes.push(n); renderAll(); showInsp(n.id); save();
  toast('已添加「' + type + '」节点');
}

/* ================= 命令面板 / 右键菜单 ================= */
var palItems = [];
function openPalette(kw){
  $('#palette').hidden = false;
  var inp = $('#pal-input');
  inp.value = kw || ''; inp.focus(); renderPal(inp.value);
}
function renderPal(kw){
  var k = (kw || '').trim().toLowerCase();
  palItems = [];
  ORDER.forEach(function(cat){
    (LIB[cat] || []).forEach(function(t){
      if(!k || t.toLowerCase().indexOf(k) >= 0) palItems.push({ t: t, c: cat });
    });
  });
  $('#pal-list').innerHTML = palItems.slice(0, 40).map(function(it, i){
    return '<div class="pitem' + (i === 0 ? ' hl' : '') + '" data-pick="' + esc(it.t) + '">' +
      '<span>' + esc(it.t) + '</span><span class="cat">' + esc(it.c) + '</span></div>';
  }).join('') || '<div class="hint" style="padding:8px 10px">没有匹配的工具</div>';
}
$('#pal-input').addEventListener('input', function(e){ renderPal(e.target.value); });
$('#pal-input').addEventListener('keydown', function(e){
  if(e.key === 'Enter' && palItems.length){
    /* 双击画布搜出来加节点时，落在鼠标附近；占位被占就自动挪开 */
    var sp = palAnchor ? {x: palAnchor.x, y: palAnchor.y} : freeSpot();
    addNode(palItems[0].t, sp.x, sp.y);
    closePal();
  }
  if(e.key === 'Escape') closePal();
});
$('#pal-list').addEventListener('click', function(e){
  var it = e.target.closest('[data-pick]'); if(!it) return;
  var sp = palAnchor ? {x: palAnchor.x, y: palAnchor.y} : freeSpot();
  addNode(it.dataset.pick, sp.x, sp.y);
  closePal();
});
function closePal(){ $('#palette').hidden = true; palAnchor = null; }

/* 双击画布时记下鼠标位置，加节点就落在那里（而不是又回画布中心） */
var palAnchor = null;
function palAt(clientX, clientY){
  var wr = $('#world').getBoundingClientRect();
  var x = (clientX - wr.left) / S.k - 150;
  var y = (clientY - wr.top) / S.k - 40;
  /* 附近已经有节点就往外挪一格，避免正好压住 */
  var tries = 0;
  while(tries < 8 && S.nodes.some(function(n){
    if(n.type === '__group') return false;
    var s2 = sizeOf(n);
    return !(x + 300 < n.x || x > n.x + s2.w + 18 || y + 280 < n.y || y > n.y + s2.h + 18);
  })){ x += 60; y += 48; tries++; }
  palAnchor = {x: Math.round(x), y: Math.round(y)};
}

$('#canvas').addEventListener('dblclick', function(e){
  if(e.target.closest('.node')) return;
  openPalette('');
});
$('#canvas').addEventListener('contextmenu', function(e){
  e.preventDefault();
  var m = $('#ctx');
  m.innerHTML =
    '<div class="ctx-item" data-a="group">创建分组</div>' +
    '<div class="ctx-item" data-a="all">全选</div>' +
    '<div class="ctx-sep"></div>' +
    '<div class="ctx-item" data-a="del">删除选中 <span>Del</span></div>' +
    '<div class="ctx-sep"></div>' +
    '<div class="ctx-item" data-a="undo">撤销 <span>Ctrl+Z</span></div>' +
    '<div class="ctx-item" data-a="redo">重做 <span>Ctrl+Y</span></div>';
  m.style.left = Math.min(e.clientX, innerWidth - 190) + 'px';
  m.style.top = Math.min(e.clientY, innerHeight - 240) + 'px';
  m.hidden = false;
});
document.addEventListener('mousedown', function(e){
  if(!e.target.closest('#ctx')) $('#ctx').hidden = true;
  if(!e.target.closest('#palette') && !e.target.closest('#canvas')) closePal();
});
$('#ctx').addEventListener('click', function(e){
  var it = e.target.closest('[data-a]'); if(!it) return;
  var a = it.dataset.a; $('#ctx').hidden = true;
  if(a === 'group') createGroup();
  else if(a === 'all'){
    S.nodes.forEach(function(n){ if(n.type !== '__group') S.sel[n.id] = 1; });
    renderNodes(); renderLinks(); toast('已全选');
  }
  else if(a === 'del') delSel();
  else if(a === 'undo') doUndo();
  else if(a === 'redo') doRedo();
});

function createGroup(){
  var ids = Object.keys(S.sel);
  if(ids.length < 2){ toast('先框选至少 2 个节点'); return; }
  var ns = ids.map(byId).filter(Boolean);
  var rs = ns.map(function(n){ return { n: n, r: sizeOf(n) }; });
  var pad = 34;
  var x = Math.min.apply(null, rs.map(function(o){ return o.n.x; })) - pad;
  var y = Math.min.apply(null, rs.map(function(o){ return o.n.y; })) - pad;
  var w = Math.max.apply(null, rs.map(function(o){ return o.n.x + o.r.w; })) - x + pad;
  var h = Math.max.apply(null, rs.map(function(o){ return o.n.y + o.r.h; })) - y + pad;
  pushUndo();
  var count = S.nodes.filter(function(n){ return n.type === '__group'; }).length;
  var g = { id: nid('g'), type: '__group', x: x, y: y, w: w, h: h, title: '组 ' + (count + 1), members: ids };
  S.nodes.push(g);
  selectGroup(g.id); renderAll(); save();
  toast('已创建分组');
}
function delSel(){
  var ids = Object.keys(S.sel); if(!ids.length) return;
  pushUndo();
  S.nodes = S.nodes.filter(function(n){ return ids.indexOf(n.id) < 0; });
  S.links = S.links.filter(function(l){ return ids.indexOf(l.from) < 0 && ids.indexOf(l.to) < 0; });
  clearSel(); save(); toast('已删除节点');
}
$('#gname').addEventListener('input', function(e){
  var g = byId(S.gsel); if(!g) return;
  g.title = e.target.value || '组 1';
  var el = document.querySelector('.gbox[data-id="' + g.id + '"] .glabel');
  if(el) el.textContent = g.title;
  save();
});
$('#btn-ungroup').addEventListener('click', function(){
  if(!S.gsel) return;
  pushUndo();
  var id = S.gsel;
  S.nodes = S.nodes.filter(function(n){ return n.id !== id; });
  clearSel(); save(); toast('已取消分组');
});

/* ================= 缩放 / 适应 ================= */
function fit(){
  var ns = S.nodes.filter(function(n){ return n.type !== '__group'; });
  if(!ns.length){ S.tx = 40; S.ty = 40; S.k = 0.72; applyView(); return; }
  var rs = ns.map(function(n){ return { n: n, r: sizeOf(n) }; });
  var a = Math.min.apply(null, rs.map(function(o){ return o.n.x; }));
  var b = Math.min.apply(null, rs.map(function(o){ return o.n.y; }));
  var c = Math.max.apply(null, rs.map(function(o){ return o.n.x + o.r.w; }));
  var d = Math.max.apply(null, rs.map(function(o){ return o.n.y + o.r.h; }));
  var vw = $('#canvas').clientWidth, vh = $('#canvas').clientHeight, pad = 60;
  var s = Math.min((vw - pad * 2) / (c - a), (vh - pad * 2) / (d - b), 1.1);
  S.k = Math.max(0.2, s);
  S.tx = pad - a * S.k; S.ty = pad - b * S.k;
  applyView(); save();
}
$('#btn-zi').addEventListener('click', function(){ S.k = Math.min(2, S.k * 1.15); applyView(); save(); });
$('#btn-zo').addEventListener('click', function(){ S.k = Math.max(0.25, S.k / 1.15); applyView(); save(); });
$('#btn-zf').addEventListener('click', fit);
if($('#btn-fit')) $('#btn-fit').addEventListener('click', fit);
$('#btn-undo').addEventListener('click', doUndo);
$('#btn-redo').addEventListener('click', doRedo);

/* ================= 键盘 ================= */
document.addEventListener('keydown', function(e){
  var tag = e.target.tagName;
  if(tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'){
    if(e.key === 'Escape'){ closePal(); }
    return;
  }
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z'){ e.preventDefault(); doUndo(); return; }
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y'){ e.preventDefault(); doRedo(); return; }
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a'){
    e.preventDefault();
    S.nodes.forEach(function(n){ if(n.type !== '__group') S.sel[n.id] = 1; });
    renderNodes(); renderLinks(); return;
  }
  if(e.key === 'Delete' || e.key === 'Backspace'){ e.preventDefault(); delSel(); return; }
  if(e.key === 'Escape'){
    $('#ctx').hidden = true;
    if(!$('#palette').hidden){ closePal(); return; }
    closeSelf();
  }
});

/* ================= 与主程序的桥 =================
   父页（canvas.src.html）用 iframe 打开本页：
   子页 → {type:'snc-lab:ready'}  →  父页回 {type:'snc-lab:init', boardId, boardName, theme}
   子页 → {type:'snc-lab:close'}  →  父页收起浮层
   独立打开（file:// 或直接访问 /lab/）时自动按默认画布启动，方便自测。 */
/* 实验区专属单皮肤：冰雾深海（Frost & Abyss），支持深海夜蓝(inner) / 冰雾浅色(surface)切换 */
function syncFrostToggleBtn(realm){
  var bt = $("#btn-theme");
  if(!bt) return;
  var T = window.LAB_T || function(_k, fb){ return fb; };
  bt.textContent = realm === "surface"
    ? T("lab.frostLight", "昼 · 冰雾")
    : T("lab.frostDark", "宵 · 深海");
}
function applyTheme(t){
  var raw = String(t || "").toLowerCase();
  var realm = (raw === "surface" || raw === "light" || raw === "day") ? "surface" : "inner";
  var de = document.documentElement;
  de.setAttribute("data-skin", "frost");
  de.setAttribute("data-palette", "frost");
  de.setAttribute("data-realm", realm);
  de.setAttribute("data-theme", realm === "surface" ? "light" : "dark");
  syncFrostToggleBtn(realm);
}
function readStoredTheme(){
  try{
    return localStorage.getItem("snc.lab.realm.v1")
        || localStorage.getItem("snc.realm.v1")
        || "inner";
  }catch(e){ return "inner"; }
}
function closeSelf(){
  if(window.parent && window.parent !== window) {
    try{ window.parent.postMessage({ type: "snc-lab:close" }, window.location.origin); }catch(e){}
  }
}

var booted = false;
function bootLab(){
  if(booted) return;
  booted = true;
  renderLib("");
  /* v3.11 · 先把项目表准备好：父页传进来的 boardId 作为第一个项目，
     之后用户可以自己新建，互不覆盖。 */
  projLoad();
  projRender();
  /* v3.10 · 首次打开就是空画布（用户要求）。
     以前会自动摆两个示例节点，而且它们不入撤销栈，撤不掉；
     现在空着，用中间那行提示告诉人怎么开始。 */
  load();
  renderAll();
  showInsp(null);
  renderTasks();
  fit();

  /* 模型清单以后端为准：拉回后会重建节点库与已开的卡片。
     接口没起来就用内置兜底，不阻断使用（底部提示条会标出来）。 */
  loadModelList();
  window.__labOnModels = function(src){
    try{
      renderLib($('#node-search') ? $('#node-search').value : '');
      renderAll();
      var sel = Object.keys(S.sel)[0];
      if(sel) showInsp(sel);
      var bar = $('#lab-src');
      if(bar) bar.textContent = src === 'live' ? '模型清单：来自本地服务' : '模型清单：内置（服务未响应）';
    }catch(e){}
  };
}

function initBridge(){
  applyTheme(readStoredTheme());
  $("#btn-back").addEventListener("click", closeSelf);

  /* v3.11 · 实验项目下拉 + 皮肤切换 */
  (function bindProj(){
    var bp = $("#btn-proj");
    if(bp) bp.addEventListener("click", function(e){
      e.stopPropagation();
      projMenuToggle();
    });
    var list = $("#proj-list");
    if(list) list.addEventListener("click", function(e){
      var op = e.target.closest("[data-pop]");
      if(op){
        e.stopPropagation();
        var pid = op.dataset.pid;
        if(op.dataset.pop === "rename") projRename(pid);
        else if(op.dataset.pop === "dup") projDup(pid);
        else if(op.dataset.pop === "del") projDel(pid);
        return;
      }
      var row = e.target.closest(".pm-row");
      if(row){
        projSwitch(row.dataset.pid);
        projMenuToggle(false);
      }
    });
    var pn = $("#proj-new");
    if(pn) pn.addEventListener("click", function(e){
      e.stopPropagation();
      projNew();
    });
    document.addEventListener("click", function(e){
      var m = $("#projmenu");
      if(!m || m.hidden) return;
      if(e.target.closest("#projmenu") || e.target.closest("#btn-proj")) return;
      m.hidden = true;
    });
    /* 冰雾深海单皮肤明暗切换（宵 · 深海夜蓝 ↔ 昼 · 冰雾浅色），支持源点日蚀圆形切换 */
    var bt = $("#btn-theme");
    var pendingRealm = null;
    if(bt) bt.addEventListener("click", function(ev){
      var cur = pendingRealm || document.documentElement.getAttribute("data-realm") || "inner";
      var next = cur === "surface" ? "inner" : "surface";
      pendingRealm = next;
      var ox = (ev && typeof ev.clientX === "number" && (ev.clientX > 0 || ev.clientY > 0)) ? ev.clientX : 0;
      var oy = (ev && typeof ev.clientY === "number" && (ev.clientX > 0 || ev.clientY > 0)) ? ev.clientY : 0;
      if(!ox && !oy && bt.getBoundingClientRect){
        var r = bt.getBoundingClientRect();
        ox = r.left + r.width * 0.5;
        oy = r.top + r.height * 0.5;
      }
      var doApply = function(){
        pendingRealm = null;
        applyTheme(next);
        try{ localStorage.setItem("snc.lab.realm.v1", next); }catch(e){}
      };
      if(window.SNC_VFX && typeof window.SNC_VFX.triggerThemeIris === "function"){
        window.SNC_VFX.triggerThemeIris(doApply, ox, oy);
      } else {
        doApply();
      }
      var T = window.LAB_T || function(_k, fb){ return fb; };
      toast(next === "surface" ? T("lab.frostLightToast", "冰雾深海 · 冰雾浅色") : T("lab.frostDarkToast", "冰雾深海 · 深海夜蓝"));
    });
  })();

  window.addEventListener("message", function(e){
    if(e.origin !== window.location.origin) return;
    var d = e.data;
    if(!d || typeof d !== "object" || d.type !== "snc-lab:init") return;
    var nextId = String(d.boardId || "default");
    var nextName = String(d.boardName || "未命名画布");
    if(d.realm) applyTheme(d.realm);
    else if(d.theme) applyTheme(d.theme);
    if(!booted){
      S.boardId = nextId;
      S.boardName = nextName;
      $("#board-name").textContent = S.boardName;
      bootLab();
      return;
    }
    if(nextId !== S.boardId){
      if(!PROJS.some(function(p){ return p.id === nextId; })){
        PROJS.push({ id: nextId, name: nextName, at: Date.now() });
        projSave();
      }
      projSwitch(nextId);
    } else if(nextName && nextName !== S.boardName){
      S.boardName = nextName;
      PROJS.forEach(function(p){ if(p.id === nextId) p.name = nextName; });
      projSave();
      $("#board-name").textContent = S.boardName;
      projRender();
    }
  });
  try{ window.parent.postMessage({ type: "snc-lab:ready" }, window.location.origin); }catch(e){}
  /* 父页没回话（独立打开 / 被直接访问）时，按默认画布自启，别留一片空白 */
  setTimeout(function(){ if(!booted) bootLab(); }, 800);
}

initBridge();
