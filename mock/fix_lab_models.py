# -*- coding: utf-8 -*-
"""修实验区节点模型：假模型名 / 视频节点列图像模型 / 拆图层与分层SVG 无模型 / 无能力门控"""
import pathlib

p = pathlib.Path(r"E:\无限画布\proto\lab\app.js")
s = p.read_text(encoding="utf-8")
orig = s


def rep(old, new, cnt=1):
    global s
    assert old in s, "NOT FOUND: " + old[:70]
    s = s.replace(old, new, cnt)


# ---------- 1) 图像生成的假模型名删掉（交给 schemaOf 统一注入真实清单） ----------
rep("""    { k:'model', lb:'模型', t:'select', opt:['通用图像模型','快速草稿模型'], v:'通用图像模型' },\n""", "")

# ---------- 2) NO_MODEL 只留真正的纯处理节点 ----------
rep("var NO_MODEL = { '文本':1, '图像对比':1, '图像切割':1, '高清放大':1, '分层 SVG':1, '拆图层':1 };",
    """/* v3.10 · 只有「完全不调模型」的节点才不显示模型。
   拆图层 / 分层 SVG / 高清放大 都必须能选：它们的能力差异全在模型上
   （分层 SVG 只有 NB3、拆图层 Seedream 99 层 vs NB3 6 层）。 */
var NO_MODEL = { '文本':1, '图像对比':1, '图像切割':1 };""")

# ---------- 3) 能力矩阵 + 视频模型表 + 按能力取模型 ----------
rep("""var MODELS = ['跟随全局','Nano Banana 3','Nano Banana 2.1','Nano Banana Pro',
              'Nano Banana 2','Seedream 5.5','Qwen-Image 3.0',
              'SenseNova U1 Pro','SenseNova U1.5 Lite'];""",
    """var MODELS = ['跟随全局','Nano Banana 3','Nano Banana 2.1','Nano Banana Pro',
              'Nano Banana 2','Seedream 5.5','Qwen-Image 3.0',
              'SenseNova U1 Pro','SenseNova U1.5 Lite'];
var VIDEO_MODELS = ['跟随全局','Veo 3.1','Seedance 2.5','Wan 3.0 Video','MiniMax H3 Video'];

/* v3.10 · 每个模型的能力位，对齐后端 PROVIDERS。
   svg    : 能出分层 SVG（imageConfig.task=SVG_LAYERING）
   layers : 图层拆分上限（0=不支持）
   up     : 官方直接超分（task=UPSCALE）
   refs   : 参考图上限
   key    : 本机是否已配置密钥（false 时下拉里置灰并注明）
   pending: 有 Key 但后端通道还没写，避免让人以为点了能出 */
var MODEL_CAP = {
  'Nano Banana 3':       {svg:1, layers:6,  up:1, refs:14, key:1},
  'Nano Banana 2.1':     {svg:0, layers:0,  up:0, refs:14, key:1},
  'Nano Banana Pro':     {svg:0, layers:0,  up:0, refs:14, key:1},
  'Nano Banana 2':       {svg:0, layers:0,  up:0, refs:14, key:1},
  'Seedream 5.5':        {svg:0, layers:99, up:0, refs:10, key:1},
  'Qwen-Image 3.0':      {svg:0, layers:0,  up:0, refs:3,  key:0},
  'SenseNova U1 Pro':    {svg:0, layers:0,  up:0, refs:5,  key:1},
  'SenseNova U1.5 Lite': {svg:0, layers:0,  up:0, refs:5,  key:1},
  'Veo 3.1':             {video:1, refs:3,  key:1, pending:1},
  'Seedance 2.5':        {video:1, refs:10, key:1, pending:1},
  'Wan 3.0 Video':       {video:1, refs:10, key:0},
  'MiniMax H3 Video':    {video:1, refs:10, key:0}
};

/* 哪些节点必须靠模型能力才能成立 */
var CAP_NEED = { '分层 SVG':'svg', '拆图层':'layers', '视频生成':'video', '视频高清放大':'video' };

function modelOptsFor(type){
  var need = CAP_NEED[type];
  if(!need) return MODELS.slice();
  var pool = (need === 'video') ? VIDEO_MODELS : MODELS;
  var out = pool.filter(function(m){
    if(m === '跟随全局') return true;
    var c = MODEL_CAP[m];
    return !!(c && c[need]);
  });
  return out.length ? out : ['（当前无可用模型）'];
}""")

# ---------- 4) schemaOf 用 modelOptsFor ----------
rep("""  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: MODELS.slice(), v:'跟随全局' });
  return s;""",
    """  var opts = modelOptsFor(t);
  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: opts, v: opts[0] || '跟随全局' });
  return s;""")

# ---------- 5) fieldsHTML：模型下拉带「无 Key / 通道待接入」标注 ----------
rep("""      return '<label class="f"><span class="f-lb">' + esc(f.lb) + '</span><select data-id="' + n.id +
        '" data-k="' + f.k + '">' + opts.map(function(o){
          var dis = (f.k === 'res' && o === '8K' && !can8K(n));
          return '<option value="' + esc(o) + '"' + (o === cur ? ' selected' : '') +
            (dis ? ' disabled' : '') + '>' + esc(o) + (dis ? '（仅 NB3）' : '') + '</option>';
        }).join('') + '</select></label>';""",
    """      return '<label class="f"><span class="f-lb">' + esc(f.lb) + '</span><select data-id="' + n.id +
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
        }).join('') + '</select></label>';""")

# ---------- 6) 能力提示：加 hint 类型 ----------
rep("""    if(f.t === 'slider'){""",
    """    if(f.t === 'hint'){
      return '<div class="cap-hint">' + esc(f.text || '') + '</div>';
    }
    if(f.t === 'slider'){""")

# ---------- 7) schemaOf：给依赖能力的节点加一行说明 ----------
rep("""  var opts = modelOptsFor(t);
  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: opts, v: opts[0] || '跟随全局' });
  return s;""",
    """  var opts = modelOptsFor(t);
  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: opts, v: opts[0] || '跟随全局' });
  /* 能力门槛写清楚，别让人选了一个做不了这件事的模型还不知道 */
  var note = {
    '拆图层': '拆层能力：Nano Banana 3 最多 6 层（按张计费），Seedream 5.5 最多 99 层并带文字 OCR',
    '视频生成': '视频通道后端还没接：Veo / Seedance 的 Key 已有，Wan / MiniMax 需另配 Key'
  }[t];
  if(note) s.splice(at + 1, 0, { k:'__cap', t:'hint', text: note });
  return s;""")

# ---------- 8) 分层 SVG 卡片补模型下拉 ----------
rep("""function svgBody(n){
  return '<div class="svgwrap">' + svgDoc(n) + '</div>' +""",
    """function svgBody(n){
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
  return modelHtml + '<div class="svgwrap">' + svgDoc(n) + '</div>' +""")

# ---------- 9) mkNode：补默认 model 参数 ----------
rep("""  if(type === '分层 SVG'){ p.hidden = []; p.headline = '秋日上新'; }""",
    """  if(type === '分层 SVG'){
    p.hidden = []; p.headline = '秋日上新';
    p.model = modelOptsFor('分层 SVG')[0] || 'Nano Banana 3';
  }""")

p.write_text(s, encoding="utf-8")
print("app.js 已改，%d -> %d 字符" % (len(orig), len(s)))
