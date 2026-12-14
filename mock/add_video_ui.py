# -*- coding: utf-8 -*-
"""实验区视频节点接入真后端：
   · 模型/时长/分辨率/比例/声音 全部来自后端能力位（不写死）
   · 点「生成视频」→ POST /api/video → 节点里直接播放
   · 任务卡显示真实状态（排队 → 生成中 → 成功/失败）
"""
import pathlib

p = pathlib.Path(r"E:\无限画布\proto\lab\app.js")
s = p.read_text(encoding="utf-8")
orig = s


def rep(old, new, cnt=1):
    global s
    assert old in s, "NOT FOUND: " + old[:80]
    s = s.replace(old, new, cnt)


# ---------- 1) loadModelList 同时读 video 段 ----------
rep('''    d.providers.forEach(function(p){
      (p.image || []).forEach(function(m){''',
    '''    d.providers.forEach(function(p){
      /* v3.10 · 视频模型也过来：时长/分辨率/比例/参考图上限都在能力位里，
         前端不再自己编一套。 */
      (p.video || []).forEach(function(m){
        if(!m || !m.label) return;
        labels.push(m.label);
        cap[m.label] = {
          video: 1, key: m.ready ? 1 : 0, provider: p.id,
          durations: m.durations || [5],
          resolutions: m.resolutions || [],
          ratios: (m.ratios || []).filter(function(x){ return x !== "adaptive"; }),
          refs: m.max_images || 9,
          id: m.id || m.key
        };
      });
      (p.image || []).forEach(function(m){''')

# ---------- 2) 视频模型列表改为从能力位取 ----------
rep('''function modelOptsFor(type){
  var need = CAP_NEED[type];
  if(!need) return MODELS.slice();
  var pool = (need === 'video') ? VIDEO_MODELS : MODELS;''',
    '''function videoModels(){
  /* 后端报了什么视频模型就用什么，不在这里维护名单 */
  var out = [];
  for(var k in MODEL_CAP){ if(MODEL_CAP[k] && MODEL_CAP[k].video) out.push(k); }
  return out.length ? out : VIDEO_MODELS.slice();
}

function modelOptsFor(type){
  var need = CAP_NEED[type];
  if(!need) return MODELS.slice();
  var pool = (need === 'video') ? videoModels() : MODELS;''')

# ---------- 3) 视频节点：按能力位出参数 ----------
rep("""  '视频生成': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述视频内容…' },
    { k:'mode', lb:'生成模式', t:'select', opt:['首尾帧','参考图','纯文本'], v:'首尾帧' },
    { k:'dur', lb:'时长', t:'select', opt:['3s','5s','8s'], v:'5s' }
  ],""",
    """  '视频生成': [
    { k:'prompt', lb:'用户提示词', t:'text', ph:'描述画面与运镜…' }
    /* 模型 / 时长 / 分辨率 / 比例 由 videoSchemaOf() 按后端能力位补齐 */
  ],""")

# ---------- 4) schemaOf：给视频节点补真实档位 ----------
rep('''  var opts = modelOptsFor(t);
  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: opts, v: opts[0] || '跟随全局' });''',
    '''  var opts = modelOptsFor(t);
  s.splice(at, 0, { k:'model', lb:'模型', t:'select', opt: opts, v: opts[0] || '跟随全局' });
  if(t === '视频生成' || t === '视频放大'){
    var mv = opts[0] || '';
    var cap = MODEL_CAP[mv] || {};
    if(cap.durations && cap.durations.length){
      s.push({ k:'dur', lb:'时长', t:'select',
               opt: cap.durations.map(function(x){ return x + 's'; }),
               v: (cap.durations[0] + 's') });
    }
    if(cap.resolutions && cap.resolutions.length){
      s.push({ k:'vres', lb:'分辨率', t:'select', opt: cap.resolutions.slice(),
               v: cap.resolutions[cap.resolutions.length - 1] });
    }
    if(cap.ratios && cap.ratios.length){
      s.push({ k:'vratio', lb:'比例', t:'select', opt: cap.ratios.slice(), v: cap.ratios[0] });
    }
    s.push({ k:'audio', lb:'生成声音', t:'seg', opt:['开','关'], v: (cap.key === 1 && t === '视频生成') ? '开' : '关' });
  }''')

# ---------- 5) mkNode：视频默认参数 ----------
rep("""  if(type === '分层 SVG'){""",
    """  if(type === '视频生成' || type === '视频放大'){
    var vm = modelOptsFor(type)[0] || '';
    var vc = MODEL_CAP[vm] || {};
    p.dur = ((vc.durations && vc.durations[0]) || 5) + 's';
    p.vres = (vc.resolutions && vc.resolutions[vc.resolutions.length - 1]) || '720p';
    p.vratio = (vc.ratios && vc.ratios[0]) || '16:9';
    p.audio = '开';
  }
  if(type === '分层 SVG'){""")

# ---------- 6) 节点卡片：有结果就播放 ----------
rep("""    var body = isSvg ? svgBody(n) :
      (fieldsHTML(n) +""",
    """    var body = isSvg ? svgBody(n) :
      ((n.video ? '<video class="node-vid" src="' + n.video + '" controls preload="metadata"' +
                   ' style="width:100%;border-radius:8px;margin-bottom:8px;display:block"></video>' : '') +
       (n.vidErr ? '<div class="cap-hint" style="border-color:var(--warn);color:var(--warn)">' +
                   esc(String(n.vidErr).slice(0, 120)) + '</div>' : '') +
       fieldsHTML(n) +""")

# ---------- 7) 点「生成」：视频真调用 ----------
rep("""  var gen = e.target.closest('[data-gen]');
  if(gen){
    var g = byId(gen.dataset.gen);
    if(g) addTask(g);
    return;
  }""",
    """  var gen = e.target.closest('[data-gen]');
  if(gen){
    var g = byId(gen.dataset.gen);
    if(!g) return;
    if(g.type === '视频生成' || g.type === '视频放大'){ runVideo(g); return; }
    addTask(g);
    return;
  }""")

# ---------- 8) runVideo 实现 ----------
rep("""function addTask(n){""",
    """/* v3.10 · 视频真调后端：POST /api/video 同步等结果（Gemini 约 30s，Seedance 要轮询）。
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
  renderNodes();
  toast('正在生成视频 · ' + mv + ' · 可能需要 30 秒到几分钟');

  var dur = parseInt(String(n.params.dur || '5s'), 10) || 5;
  var body = {
    provider: cap.provider || '',
    model: cap.id || '',
    prompt: String(n.params.prompt || '').trim(),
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
      renderTasks(); renderNodes(); save();
      toast('视频生成失败：' + String(n.vidErr).slice(0, 60));
      return;
    }
    n.video = 'data:video/mp4;base64,' + d.b64;
    n.vidAt = Date.now();
    task.status = 'done';
    task.elapsed = d.elapsed || 0;
    renderTasks(); renderNodes(); save();
    toast('视频生成完成 · ' + Math.round((d.b64.length * 3 / 4) / 1048576 * 10) / 10 + ' MB');
  }).catch(function(e){
    VID_BUSY[n.id] = false;
    n.vidErr = '请求失败：' + (e && e.message ? e.message : e);
    task.status = 'failed';
    renderTasks(); renderNodes();
    toast('视频请求失败');
  });
}

function addTask(n){""")

# ---------- 9) 任务卡显示真实状态 ----------
rep("""      '<div class="ts">排队中 · 未接入真实出图</div></div></div>';""",
    """      '<div class="ts">' + (t.status === 'running' ? '生成中…'
        : t.status === 'done' ? ('完成' + (t.elapsed ? ' · ' + t.elapsed + 's' : ''))
        : t.status === 'failed' ? '失败' : '排队中 · 未接入真实出图') + '</div></div></div>';""")

p.write_text(s, encoding="utf-8")
print("视频前端接入完成，%d -> %d 字符" % (len(orig), len(s)))
