
(function(){
  var $ = function(s, r){ return (r || document).querySelector(s); };
  var $$ = function(s, r){ return [].slice.call((r || document).querySelectorAll(s)); };
  var toastEl = $('#toast'), tT = null;
  function toast(msg){
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(tT); tT = setTimeout(function(){ toastEl.classList.remove('on'); }, 2000);
  }
  function closePopups(){
    $('#cropOverlay').classList.add('hide');
    var _vm=$('#vMenu'); if(_vm) _vm.classList.add('hide');
    $('#pm').classList.add('hide');
    $('#barPm').classList.add('hide');
    $('#vPanel') && $('#vPanel').classList.add('hide');
  }

  $$('.pv-tab').forEach(function(b){
    b.addEventListener('click', function(){
      $$('.pv-tab').forEach(function(x){ x.classList.remove('on'); });
      b.classList.add('on');
      var v = b.dataset.view;
      $('#viewStart').classList.toggle('on', v === 'start');
      $('#viewMain').classList.toggle('on', v === 'main');
      $('#viewLab').classList.toggle('on', v === 'lab');
      closePopups();
      $('#viewer').classList.add('hide');
    });
  });
  function goMain(){ $('.pv-tab[data-view="main"]').click(); }
  function goLab(){ $('.pv-tab[data-view="lab"]').click(); }

  /* 示意图 */
  function paintScene(cv, variant){
    var c = cv.getContext('2d'), W = cv.width, H = cv.height;
    if(!W || !H) return;
    var sky = c.createLinearGradient(0, 0, 0, H * .62);
    if(variant === 0){ sky.addColorStop(0,'#1d2b3b'); sky.addColorStop(.55,'#3b4b5c'); sky.addColorStop(1,'#c08b5e'); }
    else if(variant === 1){ sky.addColorStop(0,'#9fb6cc'); sky.addColorStop(.6,'#cdd8e2'); sky.addColorStop(1,'#e6e9ea'); }
    else { sky.addColorStop(0,'#22303c'); sky.addColorStop(.5,'#4a5b6a'); sky.addColorStop(1,'#8fa0a8'); }
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.30)';
    for(var i = 0; i < 5; i++){
      c.beginPath();
      c.ellipse(W * (.12 + i * .19), H * (.12 + (i % 3) * .05), W * .1, H * .035, 0, 0, 7);
      c.fill();
    }
    c.fillStyle = variant === 1 ? '#f2f3f4' : '#e8e4de';
    c.fillRect(W * .08, H * .28, W * .84, H * .34);
    c.fillStyle = 'rgba(0,0,0,.14)';
    c.fillRect(W * .08, H * .58, W * .84, H * .04);
    c.fillStyle = 'rgba(30,42,58,.28)';
    for(var k = 0; k < 9; k++) c.fillRect(W * (.11 + k * .09), H * .31, W * .012, H * .27);
    c.fillStyle = variant === 1 ? '#7f9068' : '#4b5a4a';
    c.fillRect(0, H * .62, W, H * .38);
    for(var t = 0; t < 7; t++){
      c.fillStyle = variant === 1 ? 'rgba(90,110,70,.9)' : 'rgba(60,75,55,.95)';
      c.beginPath(); c.arc(W * (.06 + t * .15), H * (.70 + (t % 2) * .06), W * .045, 0, 7); c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,.92)';
    c.font = '600 ' + Math.round(W * .046) + 'px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('CHILL PARK', W / 2, H * .30);
  }
  paintScene($('#cardA canvas'), 1);
  paintScene($('#cardB canvas'), 0);
  paintScene($('#cropCanvas'), 1);
  paintScene($('#vCanvas'), 1);

  /* ============ 首页（三个方向） ============ */
  (function homeScreen(){
    var view = $('#viewStart');
    if(!view) return;

    /* 内置到本地的实拍图（proto/art/home/），不依赖外网，离线也能显示。
       来源：Unsplash 免费商用授权，建筑 / 室内 / 景观摄影。 */
    var IMGS = [
      '../proto/art/home/h1.jpg', '../proto/art/home/h2.jpg', '../proto/art/home/h3.jpg',
      '../proto/art/home/h4.jpg', '../proto/art/home/h5.jpg', '../proto/art/home/h6.jpg'
    ];
    var bg = $('#homeBg');

    /* 先放占位（带宽高比），避免图片加载完成时把布局顶一下（CLS） */
    IMGS.forEach(function(src, i){
      var im = document.createElement('img');
      im.alt = '';
      im.decoding = 'async';
      im.style.transitionDelay = (i * 70) + 'ms';
      im.addEventListener('load', function(){ im.classList.add('in'); });
      im.addEventListener('error', function(){ im.style.display = 'none'; });
      im.src = src;
      bg.appendChild(im);
    });
    var veil = document.createElement('div');
    veil.className = 'veil';
    bg.appendChild(veil);

    /* ---------- 版式切换 ---------- */
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $$('.style-pick button').forEach(function(btn){
      btn.addEventListener('click', function(){
        $$('.style-pick button').forEach(function(x){ x.classList.remove('on'); });
        btn.classList.add('on');
        view.dataset.style = btn.dataset.style;
        /* 切走时把视差留下的 transform 清掉，否则会和 Ken Burns 打架 */
        $$('.home-bg img', bg).forEach(function(im){
          im.style.setProperty('--px', '0px'); im.style.setProperty('--py', '0px');
        });
      });
    });

    /* ---------- 视差：只有画廊和便当格有，位移很小（≤8px） ---------- */
    var imgs = $$('.home-bg img', bg);
    if(!reduced){
      view.addEventListener('mousemove', function(e){
        var st = view.dataset.style;
        if(st === 'cinema') return;                 // 电影感是固定推移，不做鼠标跟随
        var cx = window.innerWidth / 2, cy = window.innerHeight / 2;
        var nx = (e.clientX - cx) / cx, ny = (e.clientY - cy) / cy;
        var k = st === 'bento' ? 4 : 7;
        imgs.forEach(function(im, i){
          var depth = 1 + (i % 3) * 0.5;
          im.style.setProperty('--px', (-nx * k * depth).toFixed(1) + 'px');
          im.style.setProperty('--py', (-ny * k * depth).toFixed(1) + 'px');
        });
      });
      view.addEventListener('mouseleave', function(){
        imgs.forEach(function(im){ im.style.setProperty('--px', '0px'); im.style.setProperty('--py', '0px'); });
      });
    }

    /* ---------- 发送：一句话带进助手输入框 ---------- */
    $('#startSend').addEventListener('click', function(){
      var v = $('#startInput').value.trim();
      if(!v){ $('#startInput').focus(); toast('先写一句想要什么'); return; }
      var ag = $('#agInput');
      if(ag) ag.value = v;
      goMain();
      toast('已带进助手输入框 · 新建画布后直接发送');
    });
    $('#startInput').addEventListener('keydown', function(e){
      if((e.ctrlKey || e.metaKey) && e.key === 'Enter') $('#startSend').click();
    });

    /* ---------- 香蕉彩蛋：点标题撒一把，按 B 也撒 ---------- */
    var BANANA = '<svg viewBox="0 0 64 64" width="100%" height="100%">'
      + '<path d="M14 12c2 20 12 34 32 38 6 1 10-2 10-6 0-3-3-5-7-6-13-3-21-13-23-27'
      + ' 0-3-2-5-5-5-4 0-7 2-7 6z" fill="#f5cf3a"/>'
      + '<path d="M14 12c2 20 12 34 32 38 3 .6 6 .4 8-.4-3 2-7 2.6-11 1.6C23 47 14 33 12 11'
      + 'c0-1 1-2 2-2z" fill="#d9ae1f" opacity=".55"/>'
      + '<path d="M12 8c3-1 6 0 7 3" stroke="#7d6a1e" stroke-width="2.4" fill="none" stroke-linecap="round"/></svg>';
    var bananas = [], raf = null, last = 0;

    function spawn(n, ox, oy){
      for(var i = 0; i < n && bananas.length < 40; i++){
        var el = document.createElement('div');
        el.className = 'banana';
        var size = 26 + Math.random() * 38;
        el.style.width = size + 'px'; el.style.height = size + 'px';
        el.innerHTML = BANANA;
        view.appendChild(el);
        var b = { el: el, x: ox + (Math.random() - .5) * 260, y: oy + (Math.random() - .5) * 80,
                  vx: (Math.random() - .5) * 2.4, vy: -2.4 - Math.random() * 3.6,
                  r: Math.random() * 360, vr: (Math.random() - .5) * 7, size: size, life: 0 };
        bananas.push(b);
        el.addEventListener('click', function(){
          el.style.transition = 'opacity .16s'; el.style.opacity = '0';
          setTimeout(function(){ el.remove(); }, 170);
          var k = bananas.indexOf(b); if(k >= 0) bananas.splice(k, 1);
        });
      }
      if(!raf){ last = performance.now(); raf = requestAnimationFrame(step); }
    }
    function step(t){
      var dt = Math.min(2.2, (t - last) / 16.7); last = t;
      var H = window.innerHeight;
      for(var i = bananas.length - 1; i >= 0; i--){
        var b = bananas[i];
        b.vy += 0.20 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.r += b.vr * dt;
        if(b.y > H - b.size * .32){
          b.y = H - b.size * .32;
          b.vy *= -0.42; b.vx *= 0.86; b.vr *= 0.6;
          if(Math.abs(b.vy) < 0.7){ b.vy = 0; b.vx *= .5; b.vr *= .4; }
        }
        b.life += dt;
        if(b.life > 170){
          b.el.style.opacity = String(Math.max(0, 1 - (b.life - 170) / 40));
          if(b.life > 210){ b.el.remove(); bananas.splice(i, 1); continue; }
        }
        b.el.style.transform = 'translate3d(' + b.x.toFixed(1) + 'px,' + b.y.toFixed(1) + 'px,0) rotate(' + b.r.toFixed(1) + 'deg)';
      }
      raf = bananas.length ? requestAnimationFrame(step) : null;
    }
    if(!reduced){
      $('#homeTitle').addEventListener('click', function(){
        var r = this.getBoundingClientRect();
        spawn(8, r.left + r.width / 2, r.top - 44 + 18);
      });
      document.addEventListener('keydown', function(e){
        if(e.key.toLowerCase() === 'b' && !/input|textarea/i.test(e.target.tagName)){
          spawn(6, window.innerWidth / 2, window.innerHeight * .32);
        }
      });
    }
  })();

  /* ============ 工具栏 ============ */
  $('#bar').addEventListener('click', function(e){
    var b = e.target.closest('button[data-act]');
    if(!b) return;
    var a = b.dataset.act;
    if(a === 'crop') openCrop();
    else if(a === 'video'){ closePopups(); $('#vPanel').classList.remove('hide'); }
    else if(a === 'to-svg') toast('做成可编辑 SVG · 已从右键移到放大后面');
    else if(a === 'upscale') toast('放大：AI 重绘 2K/4K · 官方直接超分 2K/4K/8K（仅 NB3）· 本地超分 2×/4×');
    else toast(b.dataset.tip || a);
  });
  $$('[data-lab="1"]').forEach(function(b){ b.addEventListener('click', goLab); });
  $$('[data-back="1"]').forEach(function(b){ b.addEventListener('click', goMain); });

  var _bm = $('#barMore');
  if(_bm) _bm.addEventListener('click', function(e){
    e.stopPropagation();
    var m = $('#barPm'), r = this.getBoundingClientRect();
    if(!m.classList.contains('hide')){ m.classList.add('hide'); return; }
    m.style.left = Math.max(12, Math.min(r.left - 60, window.innerWidth - 200)) + 'px';
    m.style.top = Math.max(56, r.top - 140) + 'px';
    m.classList.remove('hide');
  });
  var _bp = $('#barPm');
  if(_bp) _bp.addEventListener('click', function(e){
    var b = e.target.closest('button[data-ba]');
    if(!b) return;
    this.classList.add('hide');
    toast({cmp:'两图对比：两张已完成的图放进同一舞台左右对照',
           rec:'生成记录：版本 / 模型 / 比例 / 耗时',
           mark:'已标记 · 记录里可按「已标记」筛出来',
           exp:'导出：原图 / 选区 / 已标记 / SVG 源文件'}[b.dataset.ba]);
  });

  /* ============ 预览 + 反推 ============ */
  (function viewer(){
    var v = $('#viewer'), panel = $('#revPanel'), body = $('#revBody');
    var DEMO = '川东乡村土屋，青瓦坡屋顶，夯土与毛石混砌墙面，二层木质挑廊；前景晒谷场与土路，'
      + '右侧竹林与银杏，电线横穿画面；阴天散射光，色温偏冷，低饱和，纪实摄影，35mm 镜头，平视，浅景深，颗粒感，4:3 横幅';
    function close(){ v.classList.add('hide'); panel.classList.add('hide'); }
    $$('.card').forEach(function(c){
      c.addEventListener('dblclick', function(e){ e.stopPropagation(); v.classList.remove('hide'); });
    });
    $('#vClose').addEventListener('click', close);
    $('#vFit').addEventListener('click', function(){ toast('适应窗口（主程序里已有缩放与 1:1）'); });
    v.addEventListener('click', function(e){ if(e.target === v) close(); });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape') close(); });
    function run(){
      panel.classList.remove('hide');
      body.innerHTML = '<div class="rev-skel"><div class="sk" style="width:92%"></div>'
        + '<div class="sk" style="width:100%"></div><div class="sk" style="width:78%"></div>'
        + '<div class="sk" style="width:96%"></div><div class="sk" style="width:56%"></div></div>';
      setTimeout(function(){
        body.innerHTML = '<textarea id="revText" spellcheck="false"></textarea>';
        $('#revText').value = DEMO;
        toast('反推完成 · 结果可直接改，再点「填入编辑框」');
      }, 1100);
    }
    $('#revBtn').addEventListener('click', run);
    $('#revAgain').addEventListener('click', run);
    $('#revClose').addEventListener('click', function(){ panel.classList.add('hide'); });
    $('#revCopy').addEventListener('click', function(){
      var t = $('#revText');
      if(t && navigator.clipboard) navigator.clipboard.writeText(t.value).catch(function(){});
      toast('已复制提示词');
    });
    $('#revToEdit').addEventListener('click', function(){
      var t = $('#revText');
      if(!t || !t.value.trim()){ toast('先反推一次'); return; }
      close(); toast('已填入「编辑」的提示词框 · 改两个字就能生成同款');
    });
  })();

  /* ============ 视频面板 ============ */
  (function videoPanel(){
    var panel = $('#vPanel');
    if(!panel) return;
    paintScene($('.vp-thumb canvas'), 1);
    function close(){ panel.classList.add('hide'); }
    $('#vpClose').addEventListener('click', close);
    $('#vpx').addEventListener('click', close);
    $$('.vp-tab', panel).forEach(function(t){
      t.addEventListener('click', function(){
        $$('.vp-tab', panel).forEach(function(x){ x.classList.remove('on'); });
        t.classList.add('on');
        var k = t.dataset.vt;
        $('#vpScn').classList.toggle('hide', k !== 'scn');
        $('#vpCam').classList.toggle('hide', k !== 'cam');
        $('#vpMv').classList.toggle('hide', k !== 'mv');
      });
    });
    var ml = $('#vpModelList'), mb = $('#vpModelBtn');
    if(mb) mb.addEventListener('click', function(e){
      e.stopPropagation(); ml.classList.toggle('hide');
    });
    if(ml) ml.addEventListener('click', function(e){
      var row = e.target.closest('.vrow');
      if(!row) return;
      if(row.classList.contains('lock')){ toast('这个模型还没配置 Key：到「设置 → 大模型调用」里填上就解锁'); return; }
      mb.innerHTML = row.querySelector('b').textContent + ' <span style="color:var(--faint)">▾</span>';
      ml.classList.add('hide');
    });
    /* ================= 场景 = 机位套装 =================
       每个场景固定一套「机身 + 镜头 + 焦距 + 光圈 + 视觉描述」。
       选场景就带出这四件套；四件套最终会拼进提示词，所以下面那行
       camline 就是"将要进提示词的话"，可直接改。
       只收各家**旗舰**机型（用户要求），非旗舰的一律不列。 */
    var CAMS = {
      body: [
        ['Sony', [['A1 II', '全画幅旗舰'], ['A7R V', '高像素 6100万'], ['VENICE 2', '电影机 8.6K']]],
        ['Canon', [['EOS R1', '全画幅旗舰'], ['EOS R5 Mark II', '4500万'], ['EOS C400', '电影机 6K']]],
        ['Nikon', [['Z9', '全画幅旗舰'], ['Z8', '4570万'], ['Z6 III', '均衡']]],
        ['中画幅', [['GFX 100 II', '1.02亿'], ['X2D 100C', '1亿'], ['IQ4 150MP', '1.5亿商业']]],
        ['Leica', [['M11', '6000万旁轴'], ['SL3', '6000万']]],
        ['电影 / 航拍', [['ALEXA 35', '4.6K 17档'], ['V-RAPTOR XL', '8K VV'], ['Inspire 3 + X9-8K', '全画幅航拍']]]
      ],
      lens: [
        ['超广角 · 建筑室内', [
          ['RF 15-35mm f/2.8L', 'Canon'], ['FE 12-24mm f/2.8 GM', 'Sony'],
          ['Z 14-24mm f/2.8 S', 'Nikon'], ['GF 20-35mm f/4', 'Fuji'],
          ['XCD 21mm f/4', 'Hasselblad'], ['DL 20mm f/2.8', 'DJI']
        ]],
        ['移轴 · 建筑纠偏', [
          ['TS-E 24mm f/4L', 'Canon'], ['PC-E 19mm f/4', 'Nikon'], ['GF 30mm f/3.5 TS', 'Fuji']
        ]],
        ['标准变焦', [
          ['RF 24-70mm f/2.8L', 'Canon'], ['FE 24-70mm f/2.8 GM II', 'Sony'],
          ['Z 24-70mm f/2.8 S', 'Nikon'], ['XCD 35-75mm', 'Hasselblad']
        ]],
        ['人像 · 中长焦', [
          ['RF 85mm f/1.2L', 'Canon'], ['FE 85mm f/1.4 GM', 'Sony'], ['Z 85mm f/1.2 S', 'Nikon'],
          ['GF 110mm f/2', 'Fuji'], ['XCD 90V', 'Hasselblad'],
          ['Noctilux-M 50mm f/0.95', 'Leica'], ['FE 135mm f/1.8 GM', 'Sony'],
          ['Z 135mm f/1.8 Plena', 'Nikon']
        ]],
        ['微距 · 特写', [
          ['RF 100mm f/2.8L Macro', 'Canon'], ['FE 90mm f/2.8 Macro', 'Sony'],
          ['Z 105mm f/2.8 Macro', 'Nikon'], ['GF 120mm f/4 Macro', 'Fuji'],
          ['Otus 100mm f/2.8', 'Zeiss']
        ]],
        ['电影镜头', [
          ['Cooke Anamorphic/i 40mm', '变形'], ['Signature Prime 25mm', 'ARRI'],
          ['Supreme Prime 35mm', 'Zeiss']
        ]]
      ],
      fl: [
        ['12mm', '超广角·极端透视'], ['16mm', '超广角·室内显大'], ['20mm', '广角·建筑'],
        ['24mm', '广角·建筑标准'], ['28mm', '广角纪实'], ['35mm', '人文·接近人眼'],
        ['40mm', '电影标准'], ['50mm', '标准'], ['85mm', '人像·背景柔化'],
        ['100mm', '微距·细节'], ['135mm', '长焦·空间压缩'],
        ['200mm', '长焦·层次叠加'], ['400mm', '超长焦·极致压缩']
      ],
      ap: [
        ['f/0.95', '极致虚化'], ['f/1.2', '极浅景深'], ['f/1.4', '浅景深'],
        ['f/1.8', '人像虚化'], ['f/2.0', '电影浅景深'], ['f/2.8', '中等虚化'],
        ['f/4', '均衡'], ['f/5.6', '大部清晰'], ['f/8', '全景深'],
        ['f/11', '超全景深']
      ]
    };

    var SCENES = [
      { n: '建筑外观', bg: 'linear-gradient(160deg,#6f7f8c,#3d4a55)',
        body: 'Canon EOS R5', lens: 'RF 15-35mm f/2.8L', fl: '24mm', ap: 'f/8',
        look: '平视一点透视，垂直线保持直立，全景深，晨光侧照，材质清晰锐利，建筑摄影' },
      { n: '室内空间', bg: 'linear-gradient(160deg,#b3a189,#6f5f4b)',
        body: 'Sony A7R V', lens: 'FE 12-24mm f/2.8 GM', fl: '16mm', ap: 'f/5.6',
        look: '超广角室内，自然窗光为主，木饰面与白墙过渡柔和，高解析，室内摄影' },
      { n: '景观远景', bg: 'linear-gradient(160deg,#8fa27b,#4e6244)',
        body: 'Nikon Z8', lens: 'Z 135mm f/1.8 Plena', fl: '135mm', ap: 'f/4',
        look: '长焦压缩前后景，山峦层层叠加，空气透视明显，晨雾，风光摄影' },
      { n: '材质特写', bg: 'linear-gradient(160deg,#a08a74,#5d4a3a)',
        body: 'Fujifilm GFX 100 II', lens: 'Otus 100mm f/2.8', fl: '100mm', ap: 'f/2.8',
        look: '微距特写 1:1，织物纤维与金属拉丝清晰，柔和侧逆光，中画幅细腻过渡，产品摄影' },
      { n: '人像环境', bg: 'linear-gradient(160deg,#c08f7c,#7a4b3d)',
        body: 'Sony A1 II', lens: 'FE 85mm f/1.4 GM', fl: '85mm', ap: 'f/1.4',
        look: '85mm 环境半身，背景奶油般化开，眼神光清晰，自然光，浅景深' },
      { n: '夜景氛围', bg: 'linear-gradient(160deg,#4a5b7a,#1f2a3d)',
        body: 'Leica M11', lens: 'Noctilux-M 50mm f/0.95', fl: '50mm', ap: 'f/1.2',
        look: '夜景大光圈光斑，暖色路灯与冷色霓虹对比，湿地面反光，胶片色彩' },
      { n: '航拍鸟瞰', bg: 'linear-gradient(160deg,#7fa3a8,#3d5f66)',
        body: 'DJI Inspire 3 + X9-8K', lens: 'DL 20mm f/2.8', fl: '20mm', ap: 'f/5.6',
        look: '高空俯视 90 度，几何构成，道路与屋顶线条清晰，正午顶光，航拍摄影' },
      { n: '电影感', bg: 'linear-gradient(160deg,#5f5a7a,#2b2740)',
        body: 'ARRI ALEXA 35', lens: 'Cooke Anamorphic/i 40mm', fl: '40mm', ap: 'f/2.0',
        look: '2.39:1 变形宽银幕，水平拉丝光斑与椭圆虚化，高光柔和滚落，青橙调色，电影剧照' }
    ];

    var cur = { body: '', lens: '', fl: '', ap: '', look: '' };

    function shortBody(b){ return String(b).replace(/^(Canon|Sony|Nikon|Fujifilm|Hasselblad|Leica|DJI|ARRI)\s+/i, ''); }

    function renderScenes(){
      var list = $('#vpScnList');
      if(!list) return;
      list.innerHTML = SCENES.map(function(sc, i){
        return '<div class="scn-c' + (i === 0 ? ' on' : '') + '" data-i="' + i + '" style="background:' + sc.bg + '">' +
          '<b>' + sc.n + '</b>' +
          '<span>' + sc.fl + ' · ' + sc.ap + '</span>' +
          '<span class="cam">' + shortBody(sc.body) + ' · ' + sc.lens + '</span></div>';
      }).join('');
    }

    var DIM = ['body', 'lens', 'fl', 'ap'];
    var DIM_CN = ['机身', '镜头', '焦距', '光圈'];
    var dimOpen = 0;

    function renderCams(){
      var box = $('#vpCamList');
      if(!box) return;
      var seg = $('#vpCamSeg');
      /* 机身/镜头是「分组」结构，焦距/光圈是扁平结构，两种都要数对 */
      var counts = [CAMS.body, CAMS.lens, CAMS.fl, CAMS.ap].map(function(x){
        return x.reduce(function(a, g){
          return a + (g[1] && Array.isArray(g[1]) ? g[1].length : 1);
        }, 0);
      });
      if(seg) seg.querySelectorAll('button').forEach(function(b, i){
        b.textContent = DIM_CN[i] + ' ' + counts[i];
        b.classList.toggle('on', i === dimOpen);
      });

      var html = '';
      if(dimOpen === 0 || dimOpen === 1){
        /* 机身 / 镜头：按厂家分组 */
        (dimOpen === 0 ? CAMS.body : CAMS.lens).forEach(function(g){
          html += '<div class="camg">' + g[0] + '</div>';
          g[1].forEach(function(it){
            var v = it[0], note = it[1] || '';
            var on = cur[DIM[dimOpen]] === v;
            html += '<button data-v="' + v + '" class="' + (on ? 'on' : '') + '">' +
              '<span class="nm">' + v + '</span>' +
              (note ? '<small>' + note + '</small>' : '') +
              (on ? '<span class="ck">✓</span>' : '') + '</button>';
          });
        });
      }else{
        /* 焦距 / 光圈：一个值 + 一句它带来的视觉效果 */
        (dimOpen === 2 ? CAMS.fl : CAMS.ap).forEach(function(it){
          var v = it[0], note = it[1] || '';
          var on = cur[DIM[dimOpen]] === v;
          html += '<button data-v="' + v + '" class="' + (on ? 'on' : '') + '">' +
            '<span class="nm">' + v + '</span>' +
            (note ? '<small>' + note + '</small>' : '') +
            (on ? '<span class="ck">✓</span>' : '') + '</button>';
        });
      }
      box.innerHTML = '<div class="col">' + html + '</div>';
    }

    /* 拼成「真正要进提示词」的那句话 */
    function camSentence(){
      var parts = [];
      if(cur.body) parts.push(cur.body);
      if(cur.lens) parts.push(cur.lens);
      if(cur.fl) parts.push(cur.fl);
      if(cur.ap) parts.push(cur.ap);
      var head = parts.join(' · ');
      return (head ? head + '，' : '') + (cur.look || '');
    }

    function syncCamLine(){
      var t = $('#vpCamText');
      if(!t) return;
      var full = camSentence();
      t.textContent = full || '还没选机位';
      t.title = full || '';
      t.parentNode.title = full || '';
    }

    function applyScene(i){
      var sc = SCENES[i];
      if(!sc) return;
      cur = { body: sc.body, lens: sc.lens, fl: sc.fl, ap: sc.ap, look: sc.look };
      $('#vpScnList').querySelectorAll('.scn-c').forEach(function(x){
        x.classList.toggle('on', +x.dataset.i === i);
      });
      renderCams();
      syncCamLine();
    }

    renderScenes();
    renderCams();

    /* 场景点击（事件委托，重渲染后仍然有效） */
    var scnBox = $('#vpScnList');
    if(scnBox) scnBox.addEventListener('click', function(e){
      var c = e.target.closest('.scn-c');
      if(!c) return;
      applyScene(+c.dataset.i);
    });

    /* 机位点击：哪一列就写哪个槽位 */
    var camBox = $('#vpCamList');
    if(camBox) camBox.addEventListener('click', function(e){
      var b = e.target.closest('button[data-v]');
      if(!b) return;
      cur[DIM[dimOpen]] = b.dataset.v;
      /* 手动改任何一件，场景卡的高亮就撤掉——它已经不是那个场景了 */
      $('#vpScnList').querySelectorAll('.scn-c').forEach(function(x){ x.classList.remove('on'); });
      renderCams();
      syncCamLine();
    });

    var segBox = $('#vpCamSeg');
    if(segBox) segBox.addEventListener('click', function(e){
      var b = e.target.closest('button[data-d]');
      if(!b) return;
      dimOpen = +b.dataset.d;
      renderCams();
    });

    /* 改那段视觉描述 */
    var eb = $('#vpCamEdit');
    if(eb) eb.addEventListener('click', function(){
      var nv = prompt('视觉描述（会拼在这句话最后）', cur.look || '');
      if(nv === null) return;
      cur.look = nv.trim();
      syncCamLine();
    });

    /* 开场先套用第一个场景，别让面板是空的 */
    applyScene(0);
  })();

  /* ============ 裁图 / 分割 ============ */
  var box = $('#cropBox'), stageEl = $('#cropStage'), sizeEl = $('#cropSize');
  var gridEl = $('#sgrid'), splitTools = $('#splitTools');
  var curRatio = 'free', mode = 'crop';
  var vLines = [0.5], hLines = [0.5];

  function boxW(){ return parseFloat(box.style.width) || 0; }
  function boxH(){ return parseFloat(box.style.height) || 0; }
  function clampBox(x, y, w, h){
    var SW = stageEl.clientWidth, SH = stageEl.clientHeight;
    w = Math.max(48, Math.min(w, SW)); h = Math.max(48, Math.min(h, SH));
    x = Math.max(0, Math.min(x, SW - w)); y = Math.max(0, Math.min(y, SH - h));
    return {x:x, y:y, w:w, h:h};
  }
  function setBox(x, y, w, h){
    var b = clampBox(x, y, w, h);
    box.style.left = b.x + 'px'; box.style.top = b.y + 'px';
    box.style.width = b.w + 'px'; box.style.height = b.h + 'px';
    sizeEl.textContent = Math.round(b.w * 2) + ' × ' + Math.round(b.h * 2);
    buildSplit();
  }
  function openCrop(){
    closePopups();                       /* 先收别的浮层，否则会把裁图自己也收掉 */
    $('#cropOverlay').classList.remove('hide');
    setBox(80, 56, 400, 288);
  }

  $('#cropRatios').addEventListener('click', function(e){
    var b = e.target.closest('button[data-r]');
    if(!b) return;
    $$('#cropRatios button').forEach(function(x){ x.classList.remove('on'); });
    b.classList.add('on'); curRatio = b.dataset.r;
    if(curRatio === 'free') return;
    var p = curRatio.split(':'), r = +p[0] / +p[1];
    var w = boxW() || 400, h = w / r, SH = stageEl.clientHeight;
    if(h > SH - 20){ h = SH - 20; w = h * r; }
    setBox((stageEl.clientWidth - w) / 2, (SH - h) / 2, w, h);
  });

  function buildSplit(){
    gridEl.innerHTML = '';
    if(mode !== 'split'){ gridEl.classList.remove('on'); return; }
    gridEl.classList.add('on');
    var W = boxW(), H = boxH();
    if(!W || !H) return;
    var xs = [0].concat(vLines.slice().sort(function(a,b){ return a-b; }), [1]);
    var ys = [0].concat(hLines.slice().sort(function(a,b){ return a-b; }), [1]);
    for(var r = 0; r < ys.length - 1; r++){
      for(var c = 0; c < xs.length - 1; c++){
        var d = document.createElement('div');
        d.className = 'scell';
        d.style.cssText = 'left:' + (xs[c] * 100) + '%;top:' + (ys[r] * 100) + '%;width:' +
          ((xs[c + 1] - xs[c]) * 100) + '%;height:' + ((ys[r + 1] - ys[r]) * 100) + '%';
        d.addEventListener('click', function(ev){ ev.stopPropagation(); this.classList.toggle('off'); updateSelCount(); });
        gridEl.appendChild(d);
      }
    }
    vLines.forEach(function(p, i){
      var l = document.createElement('div');
      l.className = 'sline v'; l.style.left = (p * 100) + '%';
      l.innerHTML = '<i></i>'; l.dataset.k = 'v'; l.dataset.i = i;
      gridEl.appendChild(l);
    });
    hLines.forEach(function(p, i){
      var l = document.createElement('div');
      l.className = 'sline h'; l.style.top = (p * 100) + '%';
      l.innerHTML = '<i></i>'; l.dataset.k = 'h'; l.dataset.i = i;
      gridEl.appendChild(l);
    });
    updateSelCount();
  }
  function updateSelCount(){
    var all = $$('.scell', gridEl), off = $$('.scell.off', gridEl);
    var btn = $('#selAll');
    if(btn) btn.textContent = (all.length - off.length) + ' / ' + all.length + ' 全选';
  }

  var lineDrag = null;
  gridEl.addEventListener('pointerdown', function(e){
    var l = e.target.closest('.sline');
    if(!l) return;
    e.stopPropagation();
    lineDrag = {k:l.dataset.k, i:+l.dataset.i, rc:box.getBoundingClientRect()};
    l.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  gridEl.addEventListener('pointermove', function(e){
    if(!lineDrag) return;
    var rc = lineDrag.rc;
    var p = lineDrag.k === 'v' ? (e.clientX - rc.left) / rc.width : (e.clientY - rc.top) / rc.height;
    p = Math.max(0.06, Math.min(0.94, p));
    if(lineDrag.k === 'v') vLines[lineDrag.i] = p; else hLines[lineDrag.i] = p;
    buildSplit();
  });
  gridEl.addEventListener('pointerup', function(){ lineDrag = null; });

  var drag = null;
  box.addEventListener('pointerdown', function(e){
    if(e.target.closest('.sline')) return;
    var h = e.target.dataset && e.target.dataset.h;
    drag = {h:h || 'move', sx:e.clientX, sy:e.clientY, x:parseFloat(box.style.left),
            y:parseFloat(box.style.top), w:boxW(), hh:boxH()};
    box.setPointerCapture(e.pointerId); e.preventDefault();
  });
  /* 拖角改尺寸：锁定比例时按"对角为锚点"推算，并且**永远不许出图**。
     以前是各改各的再 setBox 兜底，比例一被边界截断就歪了。 */
  box.addEventListener('pointermove', function(e){
    if(!drag) return;
    var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if(drag.h === 'move'){ setBox(drag.x + dx, drag.y + dy, drag.w, drag.hh); return; }

    var SW = stageEl.clientWidth, SH = stageEl.clientHeight;
    var x0 = drag.x, y0 = drag.y, w0 = drag.w, h0 = drag.hh;
    var hd = drag.h;
    var r = null;
    if(curRatio !== 'free'){ var pp = curRatio.split(':'); r = +pp[0] / +pp[1]; }

    var x, y, w, h;
    if(hd === 'br'){
      var maxW = SW - x0, maxH = SH - y0;
      w = Math.max(48, w0 + dx); h = Math.max(48, h0 + dy);
      if(r){ w = Math.min(Math.max(48, w0 + dx), maxW); h = w / r; if(h > maxH){ h = maxH; w = h * r; } }
      else { w = Math.min(w, maxW); h = Math.min(h, maxH); }
      x = x0; y = y0;
    }else if(hd === 'tl'){
      var fixX = x0 + w0, fixY = y0 + h0;
      w = Math.max(48, w0 - dx); h = Math.max(48, h0 - dy);
      if(r){ w = Math.min(Math.max(48, w0 - dx), fixX); h = w / r; if(h > fixY){ h = fixY; w = h * r; } }
      else { w = Math.min(w, fixX); h = Math.min(h, fixY); }
      x = fixX - w; y = fixY - h;
    }else if(hd === 'tr'){
      var fixY2 = y0 + h0, maxW2 = SW - x0;
      w = Math.max(48, w0 + dx); h = Math.max(48, h0 - dy);
      if(r){ w = Math.min(Math.max(48, w0 + dx), maxW2); h = w / r; if(h > fixY2){ h = fixY2; w = h * r; } }
      else { w = Math.min(w, maxW2); h = Math.min(h, fixY2); }
      x = x0; y = fixY2 - h;
    }else{
      var fixX2 = x0 + w0, maxH2 = SH - y0;
      w = Math.max(48, w0 - dx); h = Math.max(48, h0 + dy);
      if(r){ h = Math.min(Math.max(48, h0 + dy), maxH2); w = h * r; if(w > fixX2){ w = fixX2; h = w / r; } }
      else { w = Math.min(w, fixX2); h = Math.min(h, maxH2); }
      x = fixX2 - w; y = y0;
    }
    setBox(x, y, w, h);
  });
  box.addEventListener('pointerup', function(){ drag = null; });

  function applyLayout(val){
    var lay = val.split('x');
    var rows = +lay[0] - 1, cols = +lay[1] - 1;
    vLines = []; hLines = [];
    for(var i = 1; i <= cols; i++) vLines.push(i / (cols + 1));
    for(var j = 1; j <= rows; j++) hLines.push(j / (rows + 1));
    $('#nv').textContent = vLines.length; $('#nh').textContent = hLines.length;
    buildSplit();
  }
  $$('.crop-foot [data-mode]').forEach(function(b){
    b.addEventListener('click', function(){
      $$('.crop-foot [data-mode]').forEach(function(x){ x.classList.remove('on'); });
      b.classList.add('on'); mode = b.dataset.mode;
      splitTools.classList.toggle('on', mode === 'split');
      if(mode === 'split') applyLayout($('#splitLayout').value); else buildSplit();
      $('#cropNote').innerHTML = mode === 'split'
        ? '拖白线改分割位置 · 点格子可取消某一块 · <b>每块都派生一张新图，原图不动</b>'
        : '拖动裁剪框移动 · 拖四角改尺寸 · <b>裁剪出来的是一张新卡，原图不动</b>';
    });
  });
  $('#splitLayout').addEventListener('change', function(){ applyLayout(this.value); });
  splitTools.addEventListener('click', function(e){
    var n = e.target.closest('[data-nudge]');
    if(n){
      var k = n.dataset.nudge;
      if(k === 'v+' && vLines.length < 6) vLines.push((vLines.length + 1) / (vLines.length + 2));
      if(k === 'v-' && vLines.length) vLines.pop();
      if(k === 'h+' && hLines.length < 6) hLines.push((hLines.length + 1) / (hLines.length + 2));
      if(k === 'h-' && hLines.length) hLines.pop();
      $('#nv').textContent = vLines.length; $('#nh').textContent = hLines.length;
      buildSplit(); return;
    }
    if(e.target.closest('#selAll')){
      var all = $$('.scell', gridEl);
      var anyOff = $$('.scell.off', gridEl).length > 0;
      all.forEach(function(c){ c.classList.toggle('off', !anyOff); });
      updateSelCount();
    }
  });

  $('.crop-foot [data-act="rot"]').addEventListener('click', function(){ toast('向左旋转 90°（预览不做真实旋转）'); });
  $('.crop-foot [data-act="del"]').addEventListener('click', function(){
    $('#cropOverlay').classList.add('hide'); toast('已取消，原图未改动');
  });
  $('.crop-foot [data-act="go"]').addEventListener('click', function(){
    $('#cropOverlay').classList.add('hide');
    if(mode === 'split'){
      var sel = $$('.scell', gridEl).filter(function(c){ return !c.classList.contains('off'); }).length;
      if(!sel){ toast('一块都没选，先点格子选上'); return; }
      toast('已分割为 ' + sel + ' 张新卡 · 原图保留');
    }else{
      toast('已裁剪 · 派生 1 张新卡（' + sizeEl.textContent + '）· 原图保留');
    }
  });

  /* ============ 助手模型卡 ============ */
  var mlist = $('#mlist'), mdetail = $('#mdetail');
  $('#modelBtn').addEventListener('click', function(e){
    e.stopPropagation();
    var open = mlist.classList.contains('hide');
    mlist.classList.toggle('hide', !open);
    mdetail.classList.toggle('hide', !open);
  });
  $$('.mrow', mlist).forEach(function(r){
    r.addEventListener('mouseenter', function(){
      $$('.mrow', mlist).forEach(function(x){ x.classList.remove('hot'); });
      r.classList.add('hot');
      $('.md-hd b', mdetail).textContent = r.querySelector('.nm').textContent;
      var bd = r.querySelector('.bd'), tag = mdetail.querySelector('.md-hd i');
      if(bd && bd.textContent){ tag.textContent = bd.textContent; tag.style.display = ''; }
      else tag.style.display = 'none';
    });
    r.addEventListener('click', function(){
      $$('.mrow .ck', mlist).forEach(function(c){ c.remove(); });
      var ck = document.createElement('span'); ck.className = 'ck'; ck.textContent = '✓';
      r.appendChild(ck);
      $('#modelBtn').innerHTML = r.querySelector('.nm').textContent + ' <span class="ar">▾</span>';
      mlist.classList.add('hide'); mdetail.classList.add('hide');
    });
  });
  $('#thinkSeg').addEventListener('click', function(e){
    var b = e.target.closest('button[data-t]');
    if(!b) return;
    $$('#thinkSeg button').forEach(function(x){ x.classList.remove('on'); });
    b.classList.add('on');
    toast('思考强度：' + b.textContent);
  });
  $('#outSeg').addEventListener('click', function(e){
    var b = e.target.closest('button[data-o]');
    if(!b) return;
    $$('#outSeg button').forEach(function(x){ x.classList.remove('on'); });
    b.classList.add('on');
    toast('单次输出上限：' + b.textContent + ' tokens（max_output_tokens，真能调的）');
  });

  /* ============ 实验区 ============ */
  var pm = $('#pm');
  function openPm(anchor, id){
    pm.innerHTML = '<button data-pa="rename">✎ 重命名</button><button data-pa="dup">⧉ 复制一份</button>'
      + '<div class="sp"></div><button data-pa="del" class="danger">🗑 删除项目</button>';
    var r = anchor.getBoundingClientRect();
    pm.style.left = (r.right + 4) + 'px'; pm.style.top = r.top + 'px';
    pm.classList.remove('hide'); pm.dataset.id = id;
  }
  $$('.proj').forEach(function(p){
    p.addEventListener('click', function(e){
      if(e.target.closest('.dots')) return;
      $$('.proj').forEach(function(x){ x.classList.remove('on'); });
      p.classList.add('on');
      $('#labName').textContent = p.querySelector('.nm').textContent;
    });
    var d = p.querySelector('.dots');
    if(d) d.addEventListener('click', function(e){ e.stopPropagation(); openPm(d, p.dataset.p); });
  });
  pm.addEventListener('click', function(e){
    var b = e.target.closest('button[data-pa]');
    if(!b) return;
    pm.classList.add('hide');
    toast({rename:'重命名项目（弹输入框）', dup:'已复制一份，可独立编辑', del:'删除前二次确认，删了不可恢复'}[b.dataset.pa]);
  });
  $('[data-newproj]').addEventListener('click', function(){ toast('新建项目：空白节点画布，与主画布互不影响'); });

  document.addEventListener('click', function(e){
    var x = e.target.closest('.chip .x');
    if(x){ e.stopPropagation(); x.closest('.chip').remove(); toast('已删除这个预设'); return; }
    var add = e.target.closest('[data-add]');
    if(add){
      var name = prompt('新预设名称', '新预设');
      if(!name) return;
      var b = document.createElement('button');
      b.className = 'chip';
      b.innerHTML = name + '<span class="x">×</span>';
      add.parentNode.insertBefore(b, add);
      toast('已添加预设：' + name); return;
    }
    var chip = e.target.closest('.chip');
    if(chip && !chip.classList.contains('add')) chip.classList.toggle('on');

    if(!e.target.closest('#vMenu') && !e.target.closest('[data-act="video"]')) var _vm=$('#vMenu'); if(_vm) _vm.classList.add('hide');
    if(!e.target.closest('#pm') && !e.target.closest('.dots')) pm.classList.add('hide');
    if(!e.target.closest('#barPm') && !e.target.closest('#barMore')) $('#barPm').classList.add('hide');
    if(!e.target.closest('#mlist') && !e.target.closest('#modelBtn')){ mlist.classList.add('hide'); mdetail.classList.add('hide'); }
  });

  $$('select[data-model]').forEach(function(sel){
    sel.addEventListener('change', function(){
      var opt = sel.options[sel.selectedIndex];
      var node = sel.closest('.node');
      var off = /不支持/.test(opt.textContent);
      if(node) node.classList.toggle('locked', off);
      if(off) toast('这个模型不支持该节点：' + opt.textContent);
    });
  });

  /* ============ 预设（列表式） ============ */
  var prePop = document.createElement('div');
  prePop.className = 'plist hide';
  document.body.appendChild(prePop);
  var preBtn = null;

  function preItems(btn){ return btn.dataset.preset.split('|').filter(Boolean); }
  function preCur(btn){ return btn.querySelector('.cur').textContent; }

  function openPre(btn){
    preBtn = btn;
    var opts = preItems(btn), cur = preCur(btn);
    prePop.innerHTML = opts.map(function(o){
      return '<div class="it' + (o === cur ? ' on' : '') + '" data-o="' + o + '">' + o +
        '<span class="' + (o === cur ? 'ck' : 'rm') + '">' + (o === cur ? '✓' : '×') + '</span></div>';
    }).join('') + '<div class="sp"></div><div class="it add" data-a="1">＋ 新增预设</div>';
    var r = btn.getBoundingClientRect();
    prePop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 210)) + 'px';
    prePop.style.top = (r.bottom + 6) + 'px';
    prePop.classList.remove('hide');
  }
  document.addEventListener('click', function(e){
    var btn = e.target.closest('.prebtn');
    if(btn){
      e.stopPropagation();
      if(prePop.classList.contains('hide')) openPre(btn);
      else if(preBtn === btn) prePop.classList.add('hide');
      else openPre(btn);
      return;
    }
    if(e.target.closest('#prePop') || e.target.closest('.plist')) return;
    if(!e.target.closest('.prebtn')) prePop.classList.add('hide');
  });
  prePop.addEventListener('click', function(e){
    e.stopPropagation();
    var it = e.target.closest('.it');
    if(!it || !preBtn) return;
    if(it.dataset.a){
      var name = prompt('新预设名称', '新预设');
      if(!name) return;
      var list = preItems(preBtn);
      if(list.indexOf(name) < 0) list.push(name);
      preBtn.dataset.preset = list.join('|');
      openPre(preBtn);
      return;
    }
    if(e.target.classList.contains('rm')){
      var arr = preItems(preBtn).filter(function(x){ return x !== it.dataset.o; });
      if(!arr.length){ toast('至少留一个预设'); return; }
      preBtn.dataset.preset = arr.join('|');
      if(preCur(preBtn) === it.dataset.o) preBtn.querySelector('.cur').textContent = arr[0];
      openPre(preBtn);
      return;
    }
    preBtn.querySelector('.cur').textContent = it.dataset.o;
    prePop.classList.add('hide');
    toast('预设：' + it.dataset.o);
  });

  /* ============ 视频：只显示已接入 ============ */
  var onlyReady = $('#onlyReady');
  function syncVideo(){
    var hide = onlyReady.classList.contains('on');
    $$('#vpModelList .vrow.lock').forEach(function(r){ r.style.display = hide ? 'none' : ''; });
  }
  if(onlyReady){
    onlyReady.parentNode.addEventListener('click', function(){
      onlyReady.classList.toggle('on'); syncVideo();
    });
    syncVideo();
  }

  /* ============ 分辨率：按模型能力锁档 ============ */
  var resPop = document.createElement('div');
  resPop.className = 'plist hide';
  document.body.appendChild(resPop);

  function resCapOf(){
    var nm = $('#modelBtn') ? $('#modelBtn').textContent : '';
    if(/Seedream/i.test(nm)) return {max:'2K', list:['1K','1.5K','2K'], note:'Seedream 5.5 官方只到 2K'};
    if(/Nano Banana 3/i.test(nm)) return {max:'8K', list:['1K','2K','4K','8K'], note:'Nano Banana 3 支持到 8K'};
    if(/Lite/i.test(nm)) return {max:'1K', list:['1K'], note:'Lite 只出 1K'};
    return {max:'4K', list:['1K','2K','4K'], note:'这一档最高 4K'};
  }
  var resBtn = $('#resBtn');
  if(resBtn){
    resBtn.addEventListener('click', function(e){
      e.stopPropagation();
      var cap = resCapOf(), cur = resBtn.textContent.trim().replace('▾','').trim();
      resPop.innerHTML = cap.list.map(function(o){
        return '<div class="it' + (o === cur ? ' on' : '') + '" data-o="' + o + '">' + o +
          '<span class="' + (o === cur ? 'ck' : '') + '">' + (o === cur ? '✓' : '') + '</span></div>';
      }).join('')
      + ['8K','4K'].filter(function(o){ return cap.list.indexOf(o) < 0; }).map(function(o){
          return '<div class="it lock" data-lock="1" style="opacity:.42;cursor:not-allowed">' + o +
            '<span class="rm" style="margin-left:auto">🔒</span></div>';
        }).join('')
      + '<div class="sp"></div><div class="it" style="color:var(--faint);font-size:11px;cursor:default">'
      + cap.note + '</div>';
      var r = resBtn.getBoundingClientRect();
      resPop.style.left = Math.max(8, Math.min(r.left - 120, window.innerWidth - 210)) + 'px';
      resPop.style.top = (r.top - 12 - 34 * 5) + 'px';
      resPop.classList.remove('hide');
    });
    resPop.addEventListener('click', function(e){
      e.stopPropagation();
      var it = e.target.closest('.it');
      if(!it) return;
      if(it.dataset.lock){ toast('这个模型不支持这一档：' + it.textContent.replace('🔒','')); return; }
      if(it.dataset.o){
        resBtn.innerHTML = it.dataset.o + ' <span class="ar">▾</span>';
        resPop.classList.add('hide');
      }
    });
    document.addEventListener('click', function(e){
      if(!e.target.closest('#resBtn') && !e.target.closest('.plist')) resPop.classList.add('hide');
    });
  }

  $('.pv-tab[data-view="start"]').click();
})();
