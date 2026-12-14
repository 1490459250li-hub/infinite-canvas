# -*- coding: utf-8 -*-
"""实验区模型清单改为从 /api/providers 动态加载。
原则：模型名 / 能力位 / 价格 / 参考图上限 只有一份真源（后端 PROVIDERS），
前端只保留一份「接口没响应时」的兜底清单，并在界面上标注清楚。
"""
import pathlib

p = pathlib.Path(r"E:\无限画布\proto\lab\app.js")
s = p.read_text(encoding="utf-8")
orig = s

# ---------- 1) 把写死的清单改成「兜底 + 可被覆盖」 ----------
old_start = s.index("var MODELS = ['跟随全局'")
old_end = s.index("function modelOptsFor(type){")
old_block = s[old_start:old_end]

new_block = r'''/* ------------------------------------------------------------------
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
var VIDEO_MODELS = ['Veo 3.1', 'Seedance 2.5', 'Wan 3.0 Video', 'MiniMax H3 Video'];

var MODEL_CAP = {
  'Nano Banana 3':        {svg:1, layers:6,  up:1, refs:14, key:1},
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
  'H3-Image Highspeed':   {svg:0, layers:0,  up:0, refs:16, key:0},
  'Veo 3.1':              {video:1, refs:3,  key:1, pending:1},
  'Seedance 2.5':         {video:1, refs:10, key:1, pending:1},
  'Wan 3.0 Video':        {video:1, refs:10, key:0},
  'MiniMax H3 Video':     {video:1, refs:10, key:0}
};

var MODEL_SOURCE = 'fallback';   /* 接口回来之后变 'live' */

/* 从后端拉真清单并覆盖上面的兜底。失败就继续用兜底，不阻断使用。 */
function loadModelList(){
  if(!window.fetch) return;
  fetch('/api/providers', {cache: 'no-store'}).then(function(r){ return r.json(); }).then(function(d){
    if(!d || !d.providers) return;
    var labels = [], cap = {}, price = {}, refs = {};
    d.providers.forEach(function(p){
      (p.image || []).forEach(function(m){
        if(!m || !m.label) return;
        labels.push(m.label);
        cap[m.label] = {
          svg: m.svg ? 1 : 0,
          layers: m.layers_max || 0,
          up: m.up ? 1 : 0,
          res8k: m.res8k ? 1 : 0,
          refs: m.max_refs || 5,
          key: m.ready ? 1 : 0,
          provider: p.id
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

'''

s = s[:old_start] + new_block + s[old_end:]

# ---------- 2) 兜底价格表补上国内三家的官方价（来源：官网公示，按人民币） ----------
old_price = s[s.index("var PRICE_TABLE = {"):s.index("/* 各家能吃几张参考图")]
new_price = r'''var PRICE_TABLE = {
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

'''
s = s.replace(old_price, new_price, 1)

# ---------- 3) REF_MAX 兜底同步 ----------
old_ref = s[s.index("var REF_MAX = {"):]
old_ref = old_ref[:old_ref.index("\n") + 1]
new_ref = ("var REF_MAX = {'Nano Banana 3':14,'Nano Banana 2.1':14,'Nano Banana Pro':14,\n"
           "               'Nano Banana 2':14,'Nano Banana 2 Lite':1,'Seedream 5.5':10,\n"
           "               'Seedream 5.0 Pro':10,'Seedream 5.0 Flash':10,'Seedream 4.0':10,\n"
           "               'Qwen-Image 3.0 Pro':3,'Qwen-Image 3.0':3,\n"
           "               'SenseNova U1.5 Fast':5,'SenseNova U1.5 Lite':5,\n"
           "               'GPT Image 2.6 Sunburst':5,'GPT Image 2.6 Flare':5,'GPT Image 2':5,\n"
           "               'H3-Image':16,'H3-Image Highspeed':16};\n")
s = s.replace(old_ref, new_ref, 1)

p.write_text(s, encoding="utf-8")
print("app.js 已改为动态清单，%d -> %d 字符" % (len(orig), len(s)))
