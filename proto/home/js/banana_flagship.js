/**
 * ============================================================================
 * 阶段 8 · 双旗舰调度与修复版 03 Gemini 香蕉游乐场引擎 (100% 离线)
 * 修复清单（对照 首页-独立.html 审计结果）：
 *   1. 修复 #textMorphCard 点击抛出 ReferenceError: cycleTextFont is not defined
 *   2. 修复 #bananaCanvas z-index 层级（置于卡片前方但对空白区域透传、不遮挡输入框）
 *   3. 新增刚体物理休眠阈值 + 切至 01 星图时完全暂停香蕉物理与渲染零耗电
 *   4. 悬停卡片 z-index 有界管理（仅短暂抬升当前悬停卡，绝不永久盖死贴纸）
 *   5. 缓存 .g-card-wrap 节点并用 rAF 节流视差，消灭 mousemove 全表 DOM 查询
 *   6. 空白区点落香蕉严格避让按钮/输入舱区域，窗口 resize 自动收敛香蕉边界
 * ============================================================================
 */
(function initDualFlagshipShell() {
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  function toast(msg) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast._tm);
    toast._tm = setTimeout(() => t.classList.remove('on'), 2100);
  }
  window.s8Toast = toast;

  const view = $('#viewStart');
  if (!view) return;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // 本地离线素材路径（已从 首页-独立.html 无损解包至 assets/banana/）
  const BENTO_IMGS = {
    imgTulip:     'assets/banana/tulip.jpg',
    imgCourtyard: 'assets/banana/courtyard.jpg',
    imgCliff:     'assets/banana/cliff.jpg',
    imgCloud:     'assets/banana/cloud.jpg',
    imgSpiral:    'assets/banana/spiral.jpg',
    imgPavilion:  'assets/banana/pavilion.jpg',
    imgQ1:        'assets/banana/spiral.jpg',
    imgQ2:        'assets/banana/pavilion.jpg',
    imgQ3:        'assets/banana/cliff.jpg',
    imgQ4:        'assets/banana/courtyard.jpg',
    imgVase:      'assets/banana/vase.jpg',
    imgSunburst:  'assets/banana/sunburst.jpg',
    imgEraser:    'assets/banana/eraser.webp',
    imgBunch:     'assets/banana/bunch.webp'
  };
  Object.entries(BENTO_IMGS).forEach(([id, src]) => {
    const el = document.getElementById(id);
    if (el) el.src = src;
  });

  const BANANA_PATHS = {
    whole:  'assets/banana/whole.webp',
    slice:  'assets/banana/slice.webp',
    peeled: 'assets/banana/peeled.webp',
    bunch:  'assets/banana/bunch.webp'
  };
  const banSprites = {};
  Object.entries(BANANA_PATHS).forEach(([k, src]) => {
    const im = new Image();
    im.src = src;
    banSprites[k] = im;
  });

  // 缓存 .g-card-wrap（修复每像素 mousemove 全表 DOM 查询）
  const cardWraps = $$('.g-card-wrap');
  const stageEl = $('#geminiStage');
  const bCanvas = $('#bananaCanvas');
  const bctx = bCanvas ? bCanvas.getContext('2d') : null;

  let W = window.innerWidth;
  let H = window.innerHeight;
  let DPR = Math.min(window.devicePixelRatio || 1, 2);
  let mx = W * 0.5, my = H * 0.5, parallaxDirty = false;

  // ---------------- 动态 text 6 字体循环切换（修复 cycleTextFont 报错！） ----------------
  const textGroups = $$('#textMorphSvg .g-tf');
  const textCaret = $('#textMorphCaret');
  const textCard = $('#textMorphCard');
  let tfIdx = 0;

  function applyTextFont(idx) {
    if (!textGroups.length) return;
    tfIdx = ((idx % textGroups.length) + textGroups.length) % textGroups.length;
    textGroups.forEach((g, i) => g.classList.toggle('on', i === tfIdx));
    if (textCaret && textGroups[tfIdx]) {
      const cx = textGroups[tfIdx].getAttribute('data-caret') || '114';
      textCaret.setAttribute('x1', cx);
      textCaret.setAttribute('x2', cx);
    }
  }
  applyTextFont(0);
  if (!reduced) {
    setInterval(() => {
      if (view.dataset.style === 'bento') applyTextFont(tfIdx + 1);
    }, 1350);
  }

  // ---------------- 3D 卡通香蕉刚体物理引擎（新增休眠检测 + 窗口边界收敛 + 离屏停帧） ----------------
  let bodies = [];
  let dragBody = null;
  let dragOffX = 0, dragOffY = 0, lastDragX = 0, lastDragY = 0;
  let physicsAwake = 0; // 活跃倒计时帧数，静止后自动休眠省电
  let rafId = null;

  function wakePhysics(frames = 220) {
    physicsAwake = Math.max(physicsAwake, frames);
    if (view.dataset.style === 'bento' && !rafId) {
      rafId = requestAnimationFrame(bentoLoop);
    }
  }

  function createBananaBody(x, y, kind) {
    const r = kind === 'slice' ? (28 + Math.random() * 14) : (kind === 'bunch' ? 40 : (31 + Math.random() * 12));
    return {
      x, y,
      vx: (Math.random() - 0.5) * 4,
      vy: Math.random() * 2,
      r,
      angle: (Math.random() - 0.5) * Math.PI * 2,
      va: (Math.random() - 0.5) * 0.07,
      kind
    };
  }

  function initBananaPile() {
    bodies = [];
    const count = Math.min(46, Math.max(24, Math.floor(W / 32)));
    for (let i = 0; i < count; i++) {
      const frac = i / Math.max(1, count - 1);
      const edgeBoost = Math.pow(Math.abs(frac - 0.5) * 2, 1.45) * 126;
      const x = 40 + frac * (W - 80) + (Math.random() - 0.5) * 32;
      const y = H - 34 - Math.random() * (96 + edgeBoost);
      const roll = Math.random();
      const kind = roll < 0.42 ? 'whole' : (roll < 0.74 ? 'slice' : (roll < 0.92 ? 'peeled' : 'bunch'));
      bodies.push(createBananaBody(x, y, kind));
    }
    wakePhysics(260);
  }

  function dropBananas(n, ox, oy) {
    for (let i = 0; i < n; i++) {
      if (bodies.length >= 76) bodies.shift();
      const roll = Math.random();
      const kind = roll < 0.44 ? 'whole' : (roll < 0.76 ? 'slice' : 'peeled');
      const bx = (ox !== undefined ? ox : W * (0.2 + Math.random() * 0.6)) + (Math.random() - 0.5) * 170;
      const by = (oy !== undefined ? oy : -36) - Math.random() * 120;
      const b = createBananaBody(bx, by, kind);
      b.vx = (Math.random() - 0.5) * 7.5;
      b.vy = 2 + Math.random() * 4;
      bodies.push(b);
    }
    wakePhysics(280);
  }

  function stepBananaPhysics() {
    let kinetic = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b === dragBody) { kinetic += 10; continue; }
      b.vy += 0.44;
      b.vx *= 0.988;
      b.vy *= 0.990;
      b.va *= 0.945;
      b.x += b.vx;
      b.y += b.vy;
      b.angle += b.va;
      if (b.y + b.r > H + 6) {
        b.y = H + 6 - b.r;
        if (Math.abs(b.vy) < 0.65) b.vy = 0;
        else b.vy *= -0.32;
        b.vx *= 0.82;
        b.va += b.vx * 0.006;
      }
      if (b.x - b.r < 0) { b.x = b.r; b.vx *= -0.42; }
      if (b.x + b.r > W) { b.x = W - b.r; b.vx *= -0.42; }
      if (Math.abs(b.vx) < 0.03) b.vx = 0;
      if (Math.abs(b.va) < 0.0015) b.va = 0;
      kinetic += Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.va) * 12;
    }

    for (let iter = 0; iter < 4; iter++) {
      for (let a = 0; a < bodies.length; a++) {
        for (let c = a + 1; c < bodies.length; c++) {
          const b1 = bodies[a], b2 = bodies[c];
          const dx = b2.x - b1.x, dy = b2.y - b1.y;
          const minDist = (b1.r + b2.r) * 0.84;
          const d2 = dx * dx + dy * dy;
          if (d2 > 0.001 && d2 < minDist * minDist) {
            const dist = Math.sqrt(d2), nx = dx / dist, ny = dy / dist;
            const overlap = (minDist - dist) * 0.5;
            if (b1 !== dragBody) { b1.x -= nx * overlap; b1.y -= ny * overlap; }
            if (b2 !== dragBody) { b2.x += nx * overlap; b2.y += ny * overlap; }
            const rvx = b2.vx - b1.vx, rvy = b2.vy - b1.vy, vel = rvx * nx + rvy * ny;
            if (vel < -0.08) {
              const imp = -1.16 * vel * 0.5;
              if (b1 !== dragBody) { b1.vx -= imp * nx; b1.vy -= imp * ny; b1.va -= (rvx * ny - rvy * nx) * 0.0016; }
              if (b2 !== dragBody) { b2.vx += imp * nx; b2.vy += imp * ny; b2.va += (rvx * ny - rvy * nx) * 0.0016; }
            }
          }
        }
      }
    }
    return kinetic;
  }

  function drawBananas() {
    if (!bctx) return;
    bctx.clearRect(0, 0, W, H);
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i], sp = banSprites[b.kind];
      if (!sp || !sp.complete || !sp.naturalWidth) continue;
      bctx.save();
      bctx.translate(b.x, b.y);
      bctx.rotate(b.angle);
      bctx.shadowColor = 'rgba(42, 32, 8, 0.22)';
      bctx.shadowBlur = 14;
      bctx.shadowOffsetY = 6;
      const aspect = sp.naturalWidth / sp.naturalHeight;
      let dw = b.r * 2.38, dh = dw / aspect;
      if (dh > b.r * 2.52) { dh = b.r * 2.52; dw = dh * aspect; }
      bctx.drawImage(sp, -dw * 0.5, -dh * 0.5, dw, dh);
      bctx.restore();
    }
  }

  function bentoLoop() {
    rafId = null;
    if (view.dataset.style !== 'bento') return;
    if (parallaxDirty) {
      parallaxDirty = false;
      const nx = mx / Math.max(1, W) - 0.5;
      const ny = my / Math.max(1, H) - 0.5;
      for (let i = 0; i < cardWraps.length; i++) {
        const d = 5 + (i % 3) * 4.5;
        cardWraps[i].style.setProperty('--px', (-nx * d).toFixed(1) + 'px');
        cardWraps[i].style.setProperty('--py', (-ny * d).toFixed(1) + 'px');
      }
    }
    let keepRunning = false;
    if (!reduced && (physicsAwake > 0 || dragBody)) {
      const kinetic = stepBananaPhysics();
      drawBananas();
      physicsAwake = dragBody ? 180 : (kinetic > 0.65 ? Math.max(physicsAwake - 1, 18) : physicsAwake - 3);
      if (physicsAwake > 0) keepRunning = true;
    } else if (reduced) {
      drawBananas();
    }
    if (keepRunning || parallaxDirty) {
      rafId = requestAnimationFrame(bentoLoop);
    }
  }

  // 香蕉画布交互（仅拦截点中香蕉体或真正底部空白区，绝不误截按钮周围点击！）
  if (bCanvas) {
    bCanvas.addEventListener('pointerdown', (e) => {
      if (view.dataset.style !== 'bento') return;
      const rect = bCanvas.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      for (let i = bodies.length - 1; i >= 0; i--) {
        const b = bodies[i];
        if (Math.hypot(x - b.x, y - b.y) <= b.r * 1.15) {
          dragBody = b;
          dragOffX = b.x - x;
          dragOffY = b.y - y;
          lastDragX = x;
          lastDragY = y;
          bCanvas.setPointerCapture(e.pointerId);
          wakePhysics(240);
          return;
        }
      }
      // 避让中间输入舱与模式按钮安全区（仅底部 32% 边缘空白可轻点落香蕉）
      const inCenterUi = Math.abs(x - W * 0.5) < 330 && y < H * 0.72;
      if (y > H * 0.58 && !inCenterUi) {
        dropBananas(3, x, y);
      }
    });
    bCanvas.addEventListener('pointermove', (e) => {
      if (!dragBody) return;
      const rect = bCanvas.getBoundingClientRect();
      const x = e.clientX - rect.left, y = e.clientY - rect.top;
      dragBody.vx = (x - lastDragX) * 0.85;
      dragBody.vy = (y - lastDragY) * 0.85;
      dragBody.x = x + dragOffX;
      dragBody.y = y + dragOffY;
      lastDragX = x;
      lastDragY = y;
      wakePhysics(200);
    });
    const endDrag = () => { dragBody = null; };
    bCanvas.addEventListener('pointerup', endDrag);
    bCanvas.addEventListener('pointercancel', endDrag);
  }

  // ---------------- 宿主通信桥（无限画布 iframe 隔离挂载协议） ----------------
  let hostActive = true;

  function getHostBridgeParent() {
    try {
      if (window.parent && window.parent !== window) return window.parent;
    } catch (e) {}
    return null;
  }

  function normalizeHostStyle(name) {
    if (name === 'cinema' || name === 'bento') return 'cinema';
    return 'gallery';
  }

  function filesToDataUrls(files) {
    const arr = Array.from(files || []).filter((f) =>
      f && ((f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || ''))
    );
    return Promise.all(arr.map((f) => new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result || ''));
      fr.onerror = () => resolve('');
      fr.readAsDataURL(f);
    }))).then((list) => list.filter((u) => u && u.startsWith('data:image/')));
  }

  function submitToHostCanvas(text, files) {
    const cleanText = String(text || '').trim();
    const p = getHostBridgeParent();
    filesToDataUrls(files).then((dataUrls) => {
      if (p && typeof p.SNC_HOME_SUBMIT === 'function') {
        p.SNC_HOME_SUBMIT(cleanText, dataUrls);
      } else {
        toast('已收到指令：「' + (cleanText || '参考图修改').slice(0, 18) + '」' + (dataUrls.length ? '（含 ' + dataUrls.length + ' 张参考图）' : ''));
      }
    });
  }
  window.SNC_SUBMIT_TO_HOST = submitToHostCanvas;

  function enterHostCanvas() {
    const p = getHostBridgeParent();
    if (p && typeof p.SNC_ENTER_CANVAS === 'function') {
      p.SNC_ENTER_CANVAS();
    } else {
      toast('当前为独立预览模式，接入无限画布后将直接进入画布');
    }
  }
  window.SNC_ENTER_HOST_CANVAS = enterHostCanvas;

  const enterCanvasBtn = $('#btn-enter-canvas');
  if (enterCanvasBtn) {
    enterCanvasBtn.addEventListener('click', enterHostCanvas);
  }

  // ---------------- 双旗舰风格切换（表里世界 [gallery] <-> Gemini风格 [cinema]） ----------------
  const styleBtns = $$('.style-pick button');
  const thumb = $('#styleThumb');

  function moveThumb(btn) {
    if (!thumb || !btn) return;
    thumb.style.width = btn.offsetWidth + 'px';
    thumb.style.transform = `translate3d(${btn.offsetLeft}px, 0, 0)`;
  }

  function resize() {
    W = window.innerWidth;
    H = window.innerHeight;
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    if (bCanvas && bctx) {
      bCanvas.width = Math.floor(W * DPR);
      bCanvas.height = Math.floor(H * DPR);
      bctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    if (stageEl) {
      const sc = Math.min(1.06, Math.max(0.56, Math.min((W - 20) / 1280, (H - 110) / 660)));
      stageEl.style.setProperty('--stage-scale', sc.toFixed(3));
    }
    // 窗口缩小时自动把香蕉收回新边界内
    for (let i = 0; i < bodies.length; i++) {
      bodies[i].x = Math.min(Math.max(bodies[i].r, bodies[i].x), Math.max(bodies[i].r, W - bodies[i].r));
      bodies[i].y = Math.min(bodies[i].y, H - bodies[i].r);
    }
    if (hostActive && view.dataset.style === 'bento') {
      drawBananas();
      wakePhysics(80);
    }
    moveThumb($('.style-pick button.on'));
  }

  function setFlagshipStyle(name, opts) {
    opts = opts || {};
    const hostStyle = normalizeHostStyle(name);
    const internalStyle = hostStyle === 'cinema' ? 'bento' : 'gallery';
    const btn = styleBtns.find((b) => b.dataset.style === hostStyle);
    if (!btn) return;

    styleBtns.forEach((b) => {
      const on = (b === btn);
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    view.dataset.style = internalStyle;
    view.classList.remove('g-entered');

    const wantAstralPaused = !hostActive || internalStyle !== 'gallery';
    window.__SNC_WANT_PAUSED = wantAstralPaused;
    if (window.AstralCardSlots && typeof window.AstralCardSlots.setPaused === 'function') {
      window.AstralCardSlots.setPaused(wantAstralPaused);
    }

    if (internalStyle === 'bento') {
      if (!bodies.length) initBananaPile();
      else if (hostActive) wakePhysics(180);
      drawBananas();
      requestAnimationFrame(() => requestAnimationFrame(() => view.classList.add('g-entered')));
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    moveThumb(btn);

    if (!opts.fromHost) {
      const p = getHostBridgeParent();
      if (p && typeof p.SNC_SET_HOME_STYLE === 'function') {
        try { p.SNC_SET_HOME_STYLE(hostStyle, true); } catch (e) {}
      } else {
        try { localStorage.setItem('snc.home.style', hostStyle); } catch (e) {}
      }
    }
  }
  window.setFlagshipStyle = setFlagshipStyle;

  window.SNC_HOME_BRIDGE = {
    setStyle(style) { setFlagshipStyle(style, { fromHost: true }); },
    setActive(on) {
      hostActive = !!on;
      const isGallery = view.dataset.style === 'gallery';
      const wantAstralPaused = !hostActive || !isGallery;
      window.__SNC_WANT_PAUSED = wantAstralPaused;
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setPaused === 'function') {
        window.AstralCardSlots.setPaused(wantAstralPaused);
      }
      if (!hostActive) {
        if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
      } else {
        resize();
        if (!isGallery) wakePhysics(140);
      }
    },
    setHostTheme(theme) {
      document.documentElement.dataset.hostTheme = theme || 'warm';
    }
  };

  styleBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const curHost = view.dataset.style === 'bento' ? 'cinema' : 'gallery';
      if (curHost !== btn.dataset.style) setFlagshipStyle(btn.dataset.style);
    });
  });

  // 修复悬停 z-index 无限自增：使用 CSS class `.is-lifted` 温和抬升卡片，绝不盖死贴纸！
  $$('.g-card').forEach((card) => {
    const wrap = card.parentElement;
    card.addEventListener('mouseenter', () => { if (wrap) wrap.classList.add('is-lifted'); });
    card.addEventListener('mouseleave', () => { if (wrap) wrap.classList.remove('is-lifted'); });
    card.addEventListener('click', () => {
      if (card === textCard) applyTextFont(tfIdx + 1); // 修复原 cycleTextFont 报错！
      const p = card.dataset.prompt;
      if (p) {
        const inp = $('#startInput');
        if (inp) { inp.value = p; inp.focus(); }
        toast('已载入灵感词');
      }
    });
  });

  const BENTO_PROMPTS = [
    { n: '建筑透视', p: '极简清水混凝土美术馆黄昏透视，柔和斜射光线与静水倒影' },
    { n: '空间光影', p: '教堂级高挑中庭天窗光束，丁达尔体积光切入深灰石材空间' },
    { n: '材质精修', p: '温润洞石与拉丝古铜微距材质表现，真实漫反射与细节肌理' },
    { n: '庭院水景', p: '侘寂下沉式庭院水景，青苔天然置石与低饱和雾气氛围' },
    { n: '室内氛围', p: '暗调奢华起居室，温暖壁炉光与大面积落地窗暮色景致' }
  ];
  const gCursor = $('#gCursor');
  if (gCursor) {
    gCursor.addEventListener('click', () => {
      const pick = BENTO_PROMPTS[Math.floor(Math.random() * BENTO_PROMPTS.length)];
      const inp = $('#startInput');
      if (inp) { inp.value = pick.p; inp.focus(); }
      toast('随机灵感：' + pick.n);
    });
  }
  const bananaBunch = $('#bananaBunch');
  if (bananaBunch) bananaBunch.addEventListener('click', () => { dropBananas(8, W * 0.14, H * 0.35); toast('3D 卡通香蕉瀑布！可拖拽抛掷'); });
  const exploreBtn = $('#exploreBtn');
  if (exploreBtn) exploreBtn.addEventListener('click', () => dropBananas(10, W * 0.5, -20));
  const eraserClear = $('#eraserClear');
  if (eraserClear) {
    eraserClear.addEventListener('click', () => {
      if (bodies.length > 18) { bodies.splice(0, bodies.length - 18); wakePhysics(160); toast('已用 3D 橡皮擦清理多余香蕉'); }
      else { initBananaPile(); toast('已重置满屏 3D 卡通香蕉堆'); }
    });
  }
  $$('#geminiModeRow button').forEach((b) => {
    b.addEventListener('click', () => {
      $$('#geminiModeRow button').forEach((x) => x.classList.toggle('on', x === b));
      toast('已切换模式：' + b.dataset.mode);
    });
  });

  // 模型菜单 + 参考图上传 + 保留全部业务回填钩子 (#startInput / #startSend)
  const modelBtn = $('#modelBtn'), modelMenu = $('#modelMenu'), modelLabel = $('#modelLabel');
  let currentModel = 'Nano Banana 3';
  function toggleMenu(force) {
    if (!modelMenu || !modelBtn) return;
    const open = typeof force === 'boolean' ? force : !modelMenu.classList.contains('open');
    modelMenu.classList.toggle('open', open);
    modelBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (modelBtn) modelBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(); });
  if (modelMenu) {
    $$('.model-opt', modelMenu).forEach((opt) => {
      opt.addEventListener('click', () => {
        currentModel = opt.dataset.model;
        if (modelLabel) modelLabel.textContent = currentModel;
        $$('.model-opt', modelMenu).forEach((o) => o.classList.toggle('on', o === opt));
        toggleMenu(false);
        toast('已切换模型：' + currentModel);
      });
    });
    document.addEventListener('click', (e) => {
      if (!modelMenu.contains(e.target) && e.target !== modelBtn) toggleMenu(false);
    });
  }

  const attachStrip = $('#attachStrip'), refInput = $('#refFileInput'), startBox = $('#startBox');
  const attached = [];
  function renderAttach() {
    if (!attachStrip) return;
    attachStrip.innerHTML = '';
    attachStrip.classList.toggle('has-items', attached.length > 0);
    attached.forEach((it, idx) => {
      const c = document.createElement('div');
      c.className = 'attach-chip';
      c.innerHTML = `<img src="${it.url}" alt=""><span>${it.name.slice(0, 14)}</span><button type="button" class="rm" aria-label="移除"><svg class="ico" style="width:11px;height:11px" viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg></button>`;
      c.querySelector('.rm').addEventListener('click', () => { URL.revokeObjectURL(it.url); attached.splice(idx, 1); renderAttach(); });
      attachStrip.appendChild(c);
    });
  }
  function addFiles(list) {
    let n = 0;
    Array.from(list).forEach((f) => {
      if (f.type && f.type.startsWith('image/') && attached.length < 4) {
        attached.push({ name: f.name, url: URL.createObjectURL(f), file: f });
        n++;
      }
    });
    if (n) { renderAttach(); toast('已添加 ' + n + ' 张参考图'); }
  }
  const attachBtn = $('#attachBtn');
  if (attachBtn && refInput) attachBtn.addEventListener('click', () => refInput.click());
  if (refInput) refInput.addEventListener('change', () => { if (refInput.files.length) addFiles(refInput.files); refInput.value = ''; });
  if (startBox) {
    startBox.addEventListener('dragover', (e) => { e.preventDefault(); startBox.classList.add('drag-over'); });
    startBox.addEventListener('dragleave', () => startBox.classList.remove('drag-over'));
    startBox.addEventListener('drop', (e) => { e.preventDefault(); startBox.classList.remove('drag-over'); if (e.dataTransfer.files) addFiles(e.dataTransfer.files); });
  }
  const startInput = $('#startInput'), startSend = $('#startSend');
  if (startInput && startSend) {
    startInput.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); startSend.click(); }
    });
    startSend.addEventListener('click', () => {
      const v = startInput.value.trim();
      if (!v && !attached.length) { startInput.focus(); toast('先写一句想要什么，或拖入参考图'); return; }
      const files = attached.map((x) => x.file);
      submitToHostCanvas(v, files);
      startInput.value = '';
      while (attached.length) {
        const it = attached.pop();
        if (it && it.url) URL.revokeObjectURL(it.url);
      }
      renderAttach();
    });
  }

  // 全窗拖拽参考图直达无限画布（表里世界松手直接进画布；Gemini 风格自动挂到参考图栏）
  const dropVeil = $('#homeDropVeil');
  let dragDepth = 0;
  function hasDraggedFiles(e) {
    const dt = e && e.dataTransfer;
    if (!dt || !dt.types) return false;
    return Array.from(dt.types).includes('Files');
  }
  window.addEventListener('dragenter', (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    if (dropVeil && view.dataset.style === 'gallery') dropVeil.classList.add('on');
  });
  window.addEventListener('dragover', (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasDraggedFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0 && dropVeil) dropVeil.classList.remove('on');
  });
  window.addEventListener('drop', (e) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    if (dropVeil) dropVeil.classList.remove('on');
    if (startBox && startBox.contains(e.target)) return;
    const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    const imgs = files.filter((f) => f && ((f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || '')));
    if (!imgs.length) return;
    if (view.dataset.style === 'gallery') {
      const oInp = $('#oracle-input');
      submitToHostCanvas(oInp ? oInp.value.trim() : '', imgs);
    } else {
      addFiles(imgs);
      if (startInput) startInput.focus();
    }
  });

  // 通用快捷键（1 / 2 切双风格，B 撒香蕉，Esc 在 Gemini 风格退出首页进画布；严格避让输入框！）
  document.addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName)) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === '1' && !e.altKey && !e.ctrlKey && view.dataset.style !== 'gallery') {
      setFlagshipStyle('gallery');
    } else if (e.key === '2' && !e.altKey && !e.ctrlKey && view.dataset.style !== 'bento') {
      setFlagshipStyle('cinema');
    } else if (e.key.toLowerCase() === 'b' && view.dataset.style === 'bento' && !reduced) {
      dropBananas(8, W * 0.5, H * 0.22);
    } else if (e.key === 'Escape' && view.dataset.style === 'bento') {
      if (modelMenu && modelMenu.classList.contains('open')) { toggleMenu(false); return; }
      enterHostCanvas();
    }
  });

  if (!reduced) {
    const homeTitle = $('#homeTitle');
    if (homeTitle) homeTitle.addEventListener('click', () => {
      const r = homeTitle.getBoundingClientRect();
      dropBananas(8, r.left + r.width * 0.5, r.top + 20);
    });
    view.addEventListener('mousemove', (e) => {
      mx = e.clientX;
      my = e.clientY;
      if (hostActive && view.dataset.style === 'bento') {
        parallaxDirty = true;
        if (!rafId) rafId = requestAnimationFrame(bentoLoop);
      }
    });
  }

  window.addEventListener('resize', resize);
  resize();
  // 读取宿主已保存的首页风格偏好（默认 gallery = 表里世界；兼容历史 bento -> cinema）
  let initStyle = 'gallery';
  try {
    const p = getHostBridgeParent();
    if (p && typeof p.SNC_HOME_STYLE === 'function') {
      initStyle = normalizeHostStyle(p.SNC_HOME_STYLE());
    } else {
      initStyle = normalizeHostStyle(localStorage.getItem('snc.home.style'));
    }
  } catch (e) {}
  setFlagshipStyle(initStyle, { fromHost: true });
})();
