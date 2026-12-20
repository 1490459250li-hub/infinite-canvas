import * as THREE from 'three';

const TWO_PI = Math.PI * 2;
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function lerp(a, b, t) { return a + (b - a) * t; }

const SIDE_MASTERPIECES = {
  mona_lisa: {
    id: 'mona_lisa',
    title: '蒙娜丽莎',
    plaque: 'MONA LISA · LEONARDO DA VINCI',
    artist: '达芬奇 · Leonardo da Vinci',
    shortLabel: '蒙娜丽莎 · 达芬奇',
    year: '1503–1519',
    focusX: 0.50,
    focusY: 0.40,
    lightPos: [0.34, 0.72],
    lightDir: [0.25, -0.92],
    lightColor: '#ffe2ad',
    raySpread: 0.62,
    parallaxStrength: 0.032,
    aspectW: 1.08,
    aspectH: 1.62,
    urls: ['./assets/art/mona_lisa.jpg'],
  },
  starry_night: {
    id: 'starry_night',
    title: '星月夜',
    plaque: 'THE STARRY NIGHT · VINCENT VAN GOGH',
    artist: '梵高 · Vincent van Gogh',
    shortLabel: '星月夜 · 梵高',
    year: '1889',
    focusX: 0.50,
    focusY: 0.50,
    lightPos: [0.80, 0.78],
    lightDir: [-0.72, -0.25],
    lightColor: '#ffe38e',
    raySpread: 0.78,
    parallaxStrength: 0.038,
    aspectW: 1.50,
    aspectH: 1.20,
    urls: ['./assets/art/starry_night.jpg'],
  },
};

const MASTERPIECE_GALLERY = [
  {
    id: 'last_supper',
    index: 0,
    title: '最后的晚餐',
    artist: '达芬奇 · Leonardo da Vinci',
    shortLabel: '最后的晚餐 · 达芬奇',
    year: '1495–1498 · 2.00:1 → 焦点居中裁切',
    // 原画 9600×4800 (2:1)，高度满铺，左右极边深色挂毯各裁 ~8.3%，13 位人物与三联天光窗 100% 完整
    focusX: 0.50,
    focusY: 0.50,
    // 动态神光锚点（UV 坐标，y=0 底部，y=1 顶部）：正中天窗基督圣光晕
    lightPos: [0.50, 0.64],
    lightDir: [0.0, -1.0],
    lightColor: '#ffe3a8',
    raySpread: 0.52,
    parallaxStrength: 0.036,
    urls: ['./assets/art/last_supper.jpg'],
  },
  {
    id: 'school_of_athens',
    index: 1,
    title: '雅典学院',
    artist: '拉斐尔 · Raffaello Sanzio',
    shortLabel: '雅典学院 · 拉斐尔',
    year: '1509–1511 · 1.54:1 → 偏上穹顶裁切',
    // 原画约 1.54:1，宽度满铺，纵向偏上焦点(focusY=0.44)轻裁底边空白地砖，完整保留巨型藻井拱顶与台阶群贤
    focusX: 0.50,
    focusY: 0.44,
    // 动态神光锚点：左上方殿堂穹顶斜射圣光柱，掠过柏拉图与亚里士多德
    lightPos: [0.35, 0.84],
    lightDir: [0.42, -0.90],
    lightColor: '#fff0c8',
    raySpread: 0.44,
    parallaxStrength: 0.042,
    urls: ['./assets/art/school_of_athens.jpg'],
  },
  {
    id: 'creation_of_adam',
    index: 2,
    title: '创造亚当',
    artist: '米开朗基罗 · Michelangelo',
    shortLabel: '创造亚当 · 米开朗基罗',
    year: 'c. 1512 · 2.04:1 → 指尖神火居中裁切',
    // 原画约 2.04:1，高度满铺，水平焦点锚定神与亚当指尖微隙(focusX=0.51, focusY=0.48)，左右均完整呈现
    focusX: 0.51,
    focusY: 0.48,
    // 动态神光锚点：上帝与亚当指尖之间的创世神火微隙！
    lightPos: [0.48, 0.58],
    lightDir: [-0.28, -0.22],
    lightColor: '#ffdf9e',
    raySpread: 0.62,
    parallaxStrength: 0.046,
    urls: ['./assets/art/creation_of_adam.jpg'],
  },
];

/**
 * 基于 Sobel 边缘算子从任意 1280×768 名画实时提取「达芬奇羊皮纸银针手稿层」
 */
function buildParchmentSketchFromCanvas(paintCanvas, isInner = false) {
  const w = paintCanvas.width, h = paintCanvas.height;
  const cSketch = document.createElement('canvas'); cSketch.width = w; cSketch.height = h;
  const pCtx = paintCanvas.getContext('2d', { willReadFrequently: true });
  const sCtx = cSketch.getContext('2d');
  const src = pCtx.getImageData(0, 0, w, h);
  const dst = sCtx.createImageData(w, h);
  const d = src.data, o = dst.data;
  const lum = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    lum[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  }
  const bgR = isInner ? 18 : 233, bgG = isInner ? 23 : 224, bgB = isInner ? 32 : 206;
  const lnR = isInner ? 218 : 44, lnG = isInner ? 228 : 34, lnB = isInner ? 244 : 24;
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = row + x;
      const gx = -lum[idx - w - 1] + lum[idx - w + 1] - 2 * lum[idx - 1] + 2 * lum[idx + 1] - lum[idx + w - 1] + lum[idx + w + 1];
      const gy = -lum[idx - w - 1] - 2 * lum[idx - w] - lum[idx - w + 1] + lum[idx + w - 1] + 2 * lum[idx + w] + lum[idx + w + 1];
      const edge = Math.min(255, Math.sqrt(gx * gx + gy * gy) * 1.38);
      const shade = (255 - lum[idx]) * 0.20;
      const ink = Math.min(1, (edge * 0.84 + shade) / 210);
      o[idx * 4]     = Math.round(bgR * (1 - ink) + lnR * ink);
      o[idx * 4 + 1] = Math.round(bgG * (1 - ink) + lnG * ink);
      o[idx * 4 + 2] = Math.round(bgB * (1 - ink) + lnB * ink);
      o[idx * 4 + 3] = 255;
    }
  }
  sCtx.putImageData(dst, 0, 0);
  // 叠一层极克制的文艺复兴透视辅助红 chalk 细线
  sCtx.strokeStyle = isInner ? 'rgba(160,192,232,0.16)' : 'rgba(168,88,62,0.16)';
  sCtx.lineWidth = 1.0;
  sCtx.beginPath();
  sCtx.moveTo(0, h * 0.5); sCtx.lineTo(w, h * 0.5);
  sCtx.moveTo(w * 0.5, 0); sCtx.lineTo(w * 0.5, h);
  sCtx.stroke();
  return cSketch;
}

/**
 * 为三幅名画定制专属 2.5D 建筑/人物深度图（白=前景突出，黑=极远苍穹/灭点）
 * 若加载了真实高清 JPG，自动融合 18% 图像结构亮暗深度线索，让 2.5D 视差严丝合缝！
 */
function buildMasterpieceDepthCanvas(artId, paintCanvas = null) {
  const w = 512, h = 308;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  if (artId === 'last_supper') {
    // 1. 强单点透视修道院食堂漏斗：正中窗外天空最深(0.08)，四周藻井天顶与两侧壁毯向观众拉近(0.20 -> 0.88)
    const rg = ctx.createRadialGradient(w * 0.50, h * 0.42, 24, w * 0.50, h * 0.48, w * 0.56);
    rg.addColorStop(0.00, '#161616');
    rg.addColorStop(0.28, '#404040');
    rg.addColorStop(0.65, '#8c8c8c');
    rg.addColorStop(1.00, '#d8d8d8');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    // 远景三联窗（绝对远景）
    ctx.fillStyle = '#0c0c0c';
    ctx.fillRect(w * 0.44, h * 0.24, w * 0.12, h * 0.30);
    ctx.fillRect(w * 0.34, h * 0.28, w * 0.07, h * 0.24);
    ctx.fillRect(w * 0.59, h * 0.28, w * 0.07, h * 0.24);
    // 十二门徒与基督半身浮雕带（中前景）
    const figG = ctx.createLinearGradient(0, h * 0.36, 0, h * 0.68);
    figG.addColorStop(0, 'rgba(178,178,178,0.0)');
    figG.addColorStop(0.4, 'rgba(188,188,188,0.85)');
    figG.addColorStop(1, 'rgba(210,210,210,0.95)');
    ctx.fillStyle = figG; ctx.fillRect(w * 0.08, h * 0.38, w * 0.84, h * 0.30);
    // 白色长餐桌布与桌下阴影（最近前景！）
    const tblG = ctx.createLinearGradient(0, h * 0.62, 0, h);
    tblG.addColorStop(0, '#cecece');
    tblG.addColorStop(0.45, '#e8e8e8');
    tblG.addColorStop(1, '#fafafa');
    ctx.fillStyle = tblG; ctx.fillRect(0, h * 0.64, w, h * 0.36);
  } else if (artId === 'school_of_athens') {
    // 2. 拉斐尔三重凯旋拱门与台阶纵深：中央拱门外蓝天最远(0.06)，三级穹顶逐层递近，底部台阶群贤最前(0.95)
    const rg = ctx.createRadialGradient(w * 0.50, h * 0.42, 22, w * 0.50, h * 0.48, w * 0.58);
    rg.addColorStop(0.00, '#101010');
    rg.addColorStop(0.32, '#4a4a4a');
    rg.addColorStop(0.68, '#9c9c9c');
    rg.addColorStop(1.00, '#dfdfdf');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    // 中央远景拱窗
    ctx.fillStyle = '#0a0a0a';
    ctx.beginPath(); ctx.arc(w * 0.50, h * 0.44, w * 0.08, Math.PI, 0); ctx.lineTo(w * 0.58, h * 0.56); ctx.lineTo(w * 0.42, h * 0.56); ctx.closePath(); ctx.fill();
    // 柏拉图 & 亚里士多德剪影（中景立体层）
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(w * 0.455, h * 0.44, w * 0.09, h * 0.22);
    // 阶梯与前景哲学家群像（强前景凸出）
    const stG = ctx.createLinearGradient(0, h * 0.60, 0, h);
    stG.addColorStop(0, 'rgba(185,185,185,0.65)');
    stG.addColorStop(0.4, 'rgba(222,222,222,0.92)');
    stG.addColorStop(1, '#f8f8f8');
    ctx.fillStyle = stG; ctx.fillRect(0, h * 0.62, w, h * 0.38);
  } else if (artId === 'mona_lisa') {
    ctx.fillStyle = '#242424'; ctx.fillRect(0, 0, w, h);
    const halo = ctx.createRadialGradient(w * 0.50, h * 0.34, 18, w * 0.50, h * 0.44, w * 0.52);
    halo.addColorStop(0, '#c8c8c8'); halo.addColorStop(0.58, '#666666'); halo.addColorStop(1, 'rgba(36,36,36,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);
    const torso = ctx.createRadialGradient(w * 0.52, h * 0.72, 22, w * 0.50, h * 0.76, w * 0.46);
    torso.addColorStop(0, '#f2f2f2'); torso.addColorStop(0.62, '#c0c0c0'); torso.addColorStop(1, 'rgba(36,36,36,0)');
    ctx.fillStyle = torso; ctx.fillRect(0, 0, w, h);
    const face = ctx.createRadialGradient(w * 0.50, h * 0.28, 12, w * 0.50, h * 0.30, w * 0.24);
    face.addColorStop(0, '#dcdcdc'); face.addColorStop(0.7, '#9e9e9e'); face.addColorStop(1, 'rgba(36,36,36,0)');
    ctx.fillStyle = face; ctx.fillRect(0, 0, w, h);
  } else if (artId === 'starry_night') {
    ctx.fillStyle = '#262626'; ctx.fillRect(0, 0, w, h);
    const hills = ctx.createLinearGradient(0, h * 0.56, 0, h);
    hills.addColorStop(0, '#4d4d4d'); hills.addColorStop(0.45, '#8c8c8c'); hills.addColorStop(1, '#c8c8c8');
    ctx.fillStyle = hills; ctx.fillRect(0, h * 0.58, w, h * 0.42);
    const cypress = ctx.createRadialGradient(w * 0.16, h * 0.58, 12, w * 0.17, h * 0.56, w * 0.22);
    cypress.addColorStop(0, '#fafafa'); cypress.addColorStop(0.6, '#b8b8b8'); cypress.addColorStop(1, 'rgba(38,38,38,0)');
    ctx.fillStyle = cypress; ctx.fillRect(0, 0, w * 0.42, h);
    const moon = ctx.createRadialGradient(w * 0.82, h * 0.22, 6, w * 0.82, h * 0.22, w * 0.18);
    moon.addColorStop(0, '#787878'); moon.addColorStop(1, 'rgba(38,38,38,0)');
    ctx.fillStyle = moon; ctx.fillRect(w * 0.55, 0, w * 0.45, h * 0.5);
  } else {
    // 3. 米开朗基罗《创造亚当》：远空微暗(0.14)，左亚当斜坡(0.76)与右上帝红袍云团(0.84)立体悬浮，中央双手指尖最前(0.96)！
    ctx.fillStyle = '#222222'; ctx.fillRect(0, 0, w, h);
    // 左下大地斜坡与倚卧亚当
    const adamG = ctx.createRadialGradient(w * 0.24, h * 0.68, 18, w * 0.25, h * 0.68, w * 0.34);
    adamG.addColorStop(0, '#dadada'); adamG.addColorStop(0.65, '#9e9e9e'); adamG.addColorStop(1, 'rgba(34,34,34,0)');
    ctx.fillStyle = adamG; ctx.fillRect(0, 0, w, h);
    // 右上上帝与天使绯红披风云团
    const godG = ctx.createRadialGradient(w * 0.75, h * 0.38, 22, w * 0.74, h * 0.40, w * 0.36);
    godG.addColorStop(0, '#e6e6e6'); godG.addColorStop(0.62, '#aeaeae'); godG.addColorStop(1, 'rgba(34,34,34,0)');
    ctx.fillStyle = godG; ctx.fillRect(0, 0, w, h);
    // 伸出的双臂与指尖神火焦区（最近前景，视差最灵动！）
    const handG = ctx.createRadialGradient(w * 0.48, h * 0.44, 10, w * 0.48, h * 0.44, w * 0.16);
    handG.addColorStop(0, '#f8f8f8'); handG.addColorStop(0.6, 'rgba(225,225,225,0.65)'); handG.addColorStop(1, 'rgba(225,225,225,0)');
    ctx.fillStyle = handG; ctx.fillRect(0, 0, w, h);
  }

  // 若已有高清原画，叠加 16% 原画反差结构深度增强，再用微柔化避免视差锯齿
  if (paintCanvas) {
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(5px) grayscale(100%)';
    ctx.drawImage(paintCanvas, 0, 0, w, h);
    ctx.restore();
  }
  return c;
}

/**
 * 高完成度文艺复兴油画即刻程序化渲染（在高清原画加载前毫秒级出图，离线/无网时同样惊艳！）
 */
function createProceduralMasterpieceCanvas(artId) {
  const w = 1280, h = 768;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  if (artId === 'last_supper') {
    // 达芬奇《最后的晚餐》：一点透视修道院餐厅 + 三扇天光窗 + 基督三角圣光 + 十二门徒四组韵律 + 长餐桌
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#1c1714'); bg.addColorStop(0.55, '#3b2e24'); bg.addColorStop(1, '#1a1410');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    const vpX = w * 0.50, vpY = h * 0.41;

    // 透视藻井天花板
    ctx.fillStyle = '#2d231c';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w * 0.74, h * 0.22); ctx.lineTo(w * 0.26, h * 0.22); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(182,146,96,0.34)'; ctx.lineWidth = 2;
    for (let i = 0; i <= 6; i++) {
      const tx = (i / 6) * w;
      ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(vpX + (tx - vpX) * 0.48, h * 0.22); ctx.stroke();
    }
    for (let r = 1; r <= 4; r++) {
      const yy = h * 0.22 * (r / 4);
      const shrink = r / 4;
      ctx.beginPath(); ctx.moveTo(w * 0.26 * shrink, yy); ctx.lineTo(w - w * 0.26 * shrink, yy); ctx.stroke();
    }

    // 两侧透视壁毯
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#261d17';
      ctx.beginPath();
      ctx.moveTo(side < 0 ? 0 : w, 0);
      ctx.lineTo(side < 0 ? w * 0.26 : w * 0.74, h * 0.22);
      ctx.lineTo(side < 0 ? w * 0.26 : w * 0.74, h * 0.66);
      ctx.lineTo(side < 0 ? 0 : w, h * 0.78);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#15100d';
      for (let k = 0; k < 4; k++) {
        const f0 = 0.08 + k * 0.22, f1 = f0 + 0.14;
        const x0 = side < 0 ? w * 0.26 * f0 : w - w * 0.26 * f0;
        const x1 = side < 0 ? w * 0.26 * f1 : w - w * 0.26 * f1;
        const yTop0 = lerp(h * 0.14, h * 0.27, f0), yBot0 = lerp(h * 0.66, h * 0.58, f0);
        const yTop1 = lerp(h * 0.14, h * 0.27, f1), yBot1 = lerp(h * 0.66, h * 0.58, f1);
        ctx.beginPath(); ctx.moveTo(x0, yTop0); ctx.lineTo(x1, yTop1); ctx.lineTo(x1, yBot1); ctx.lineTo(x0, yBot0); ctx.closePath(); ctx.fill();
      }
    }

    // 后墙与三扇淡蓝金远景天窗
    ctx.fillStyle = '#5c4b3c'; ctx.fillRect(w * 0.26, h * 0.22, w * 0.48, h * 0.44);
    const winGrad = ctx.createLinearGradient(0, h * 0.26, 0, h * 0.54);
    winGrad.addColorStop(0, '#8ba8ba'); winGrad.addColorStop(0.55, '#d8d4be'); winGrad.addColorStop(1, '#f4d9a4');
    ctx.fillStyle = winGrad;
    ctx.fillRect(w * 0.435, h * 0.25, w * 0.13, h * 0.29);
    ctx.fillRect(w * 0.335, h * 0.29, w * 0.075, h * 0.24);
    ctx.fillRect(w * 0.59,  h * 0.29, w * 0.075, h * 0.24);
    // 中央圆弧山花窗楣
    ctx.strokeStyle = '#9a7e5c'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(vpX, h * 0.28, w * 0.075, Math.PI * 1.12, Math.PI * 1.88); ctx.stroke();

    // 基督圣光背晕
    const halo = ctx.createRadialGradient(vpX, h * 0.39, 10, vpX, h * 0.42, 220);
    halo.addColorStop(0, 'rgba(255,240,196,0.68)'); halo.addColorStop(0.5, 'rgba(232,188,118,0.22)'); halo.addColorStop(1, 'rgba(232,188,118,0)');
    ctx.fillStyle = halo; ctx.fillRect(0, 0, w, h);

    // 13 位人物经典油画群像剪影（左二组 6 人 · 中央基督金字塔 · 右二组 6 人）
    const robes = ['#324a62','#7a2e28','#8a6e3e','#2f463c','#7d3a2c','#394b63','#8e2624','#304c68','#7c5a34','#374b3e','#7a352a','#415164','#6e4d32'];
    const xs    = [0.13,0.18,0.23, 0.30,0.35,0.40, 0.50, 0.60,0.65,0.70, 0.77,0.82,0.87];
    for (let i = 0; i < 13; i++) {
      const fx = w * xs[i], isChrist = (i === 6);
      const fy = isChrist ? h * 0.43 : h * (0.455 + Math.sin(i * 1.9) * 0.018);
      const rw = isChrist ? 64 : 38;
      ctx.fillStyle = robes[i];
      ctx.beginPath();
      ctx.moveTo(fx, fy - (isChrist ? 24 : 16));
      ctx.quadraticCurveTo(fx + rw * 0.85, fy + 20, fx + rw, h * 0.64);
      ctx.lineTo(fx - rw, h * 0.64);
      ctx.quadraticCurveTo(fx - rw * 0.85, fy + 20, fx, fy - (isChrist ? 24 : 16));
      ctx.closePath(); ctx.fill();
      if (isChrist) {
        // 基督蓝袍右肩披饰
        ctx.fillStyle = '#294869';
        ctx.beginPath(); ctx.moveTo(fx + 6, fy - 12); ctx.lineTo(fx + 58, h * 0.64); ctx.lineTo(fx + 8, h * 0.64); ctx.closePath(); ctx.fill();
      }
      // 柔和油画受光头颅
      ctx.fillStyle = '#d8b48c';
      ctx.beginPath(); ctx.ellipse(fx, fy - 24, isChrist ? 15 : 12, isChrist ? 19 : 16, 0, 0, TWO_PI); ctx.fill();
    }

    // 圣洁白色亚麻长餐桌布与桌下透视暗影
    const cloth = ctx.createLinearGradient(0, h * 0.62, 0, h * 0.82);
    cloth.addColorStop(0, '#efe6d4'); cloth.addColorStop(0.5, '#d6c8b0'); cloth.addColorStop(1, '#9c8b72');
    ctx.fillStyle = cloth; ctx.fillRect(w * 0.06, h * 0.63, w * 0.88, h * 0.16);
    ctx.fillStyle = 'rgba(20,15,12,0.72)'; ctx.fillRect(w * 0.08, h * 0.79, w * 0.84, h * 0.21);
    // 桌面餐盘与圣杯暖金微光
    ctx.fillStyle = 'rgba(232,196,124,0.65)';
    for (let p = 0; p < 11; p++) {
      ctx.beginPath(); ctx.ellipse(w * (0.14 + p * 0.072), h * 0.648, 13, 3.5, 0, 0, TWO_PI); ctx.fill();
    }
  } else if (artId === 'school_of_athens') {
    // 拉斐尔《雅典学院》：三重罗马凯旋桶形藻井拱顶 + 湛蓝天穹 + 柏拉图/亚里士多德 + 大理石阶梯群像
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#5a4d3f'); bg.addColorStop(0.45, '#b89e7c'); bg.addColorStop(1, '#4c3e32');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    // 远景湛蓝晴空与浮云
    const sky = ctx.createLinearGradient(0, h * 0.26, 0, h * 0.58);
    sky.addColorStop(0, '#4f7ea8'); sky.addColorStop(0.65, '#9ab8cb'); sky.addColorStop(1, '#e6dcc8');
    ctx.fillStyle = sky;
    ctx.beginPath(); ctx.arc(w * 0.50, h * 0.48, w * 0.14, Math.PI, 0); ctx.lineTo(w * 0.64, h * 0.62); ctx.lineTo(w * 0.36, h * 0.62); ctx.closePath(); ctx.fill();

    // 三重嵌套宏伟罗马拱门与六边形藻井雕刻
    const arches = [
      { r: w * 0.44, y: h * 0.50, col: '#9e886c', stroke: '#6c5a46' },
      { r: w * 0.29, y: h * 0.50, col: '#b8a286', stroke: '#7b6852' },
      { r: w * 0.17, y: h * 0.50, col: '#cfc0a6', stroke: '#8c7962' },
    ];
    for (const a of arches) {
      ctx.strokeStyle = a.col; ctx.lineWidth = a.r * 0.16;
      ctx.beginPath(); ctx.arc(w * 0.50, a.y, a.r, Math.PI * 1.02, -0.02); ctx.stroke();
      ctx.strokeStyle = a.stroke; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(w * 0.50, a.y, a.r - a.r * 0.08, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.arc(w * 0.50, a.y, a.r + a.r * 0.08, Math.PI, 0); ctx.stroke();
    }
    // 左右阿波罗/雅典娜神龛壁柱
    ctx.fillStyle = '#8b775e';
    ctx.fillRect(w * 0.03, h * 0.20, w * 0.13, h * 0.48);
    ctx.fillRect(w * 0.84, h * 0.20, w * 0.13, h * 0.48);
    ctx.fillStyle = '#534538';
    ctx.fillRect(w * 0.06, h * 0.28, w * 0.07, h * 0.26);
    ctx.fillRect(w * 0.87, h * 0.28, w * 0.07, h * 0.26);

    // 宏大四级大理石台阶与棋盘几何地砖
    for (let s = 0; s < 5; s++) {
      ctx.fillStyle = s % 2 === 0 ? '#d8ccb8' : '#b2a18a';
      ctx.fillRect(0, h * (0.64 + s * 0.035), w, h * 0.035);
    }
    ctx.fillStyle = '#a4927a'; ctx.fillRect(0, h * 0.815, w, h * 0.185);
    ctx.strokeStyle = 'rgba(70,56,42,0.34)'; ctx.lineWidth = 1.5;
    for (let g = -6; g <= 6; g++) {
      ctx.beginPath(); ctx.moveTo(w * 0.5 + g * 38, h * 0.815); ctx.lineTo(w * 0.5 + g * 145, h); ctx.stroke();
    }

    // 柏拉图（绯红袍指天）& 亚里士多德（天蓝袍平掌）居中剪影
    const drawScholar = (x, y, sc, colA, colB) => {
      ctx.fillStyle = colA;
      ctx.beginPath(); ctx.moveTo(x, y - 55 * sc); ctx.lineTo(x + 26 * sc, y + 62 * sc); ctx.lineTo(x - 26 * sc, y + 62 * sc); ctx.closePath(); ctx.fill();
      ctx.fillStyle = colB;
      ctx.beginPath(); ctx.moveTo(x - 4 * sc, y - 48 * sc); ctx.lineTo(x + 22 * sc, y + 40 * sc); ctx.lineTo(x - 16 * sc, y + 40 * sc); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#dfbe9a';
      ctx.beginPath(); ctx.arc(x, y - 64 * sc, 11 * sc, 0, TWO_PI); ctx.fill();
    };
    drawScholar(w * 0.474, h * 0.565, 1.06, '#9c3a32', '#6a3048');
    drawScholar(w * 0.526, h * 0.568, 1.06, '#2b557a', '#b68948');
    // 台阶左右群贤（苏格拉底、毕达哥拉斯、赫拉克利特、欧几里得、托勒密）
    const groupPts = [
      [0.14,0.74,1.15,'#8a6a38','#3e5446'], [0.22,0.78,1.22,'#b84836','#d8c4a0'], [0.31,0.62,0.92,'#4b6b4e','#c4aa82'],
      [0.37,0.63,0.90,'#c6b08a','#5d4a3a'], [0.44,0.82,1.28,'#6a3c54','#c4a680'], [0.58,0.74,1.12,'#d4c6ae','#6e5c4a'],
      [0.71,0.78,1.22,'#963830','#c8a258'], [0.80,0.74,1.18,'#2e5874','#c49246'], [0.88,0.72,1.12,'#c8a862','#5a4434'],
    ];
    for (const [gx, gy, gs, c1, c2] of groupPts) drawScholar(w * gx, h * gy, gs, c1, c2);

    // 左上斜射圣光柱
    const rayG = ctx.createLinearGradient(w * 0.25, 0, w * 0.62, h * 0.72);
    rayG.addColorStop(0, 'rgba(255,244,210,0.28)'); rayG.addColorStop(1, 'rgba(255,244,210,0)');
    ctx.fillStyle = rayG; ctx.fillRect(0, 0, w, h);
  } else {
    // 米开朗基罗《创造亚当》：米暖石膏湿壁画苍穹 + 左下青褐大地倚卧亚当 + 右上绯红披风上帝云团 + 中央创世指尖神火
    const sky = ctx.createRadialGradient(w * 0.48, h * 0.42, 40, w * 0.50, h * 0.50, w * 0.68);
    sky.addColorStop(0, '#eee6d4'); sky.addColorStop(0.55, '#dcd0ba'); sky.addColorStop(1, '#b6a58e');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);

    // 左下大地山丘
    const hill = ctx.createLinearGradient(0, h * 0.48, w * 0.44, h);
    hill.addColorStop(0, '#626856'); hill.addColorStop(0.6, '#43493e'); hill.addColorStop(1, '#262922');
    ctx.fillStyle = hill;
    ctx.beginPath(); ctx.moveTo(0, h); ctx.lineTo(0, h * 0.42); ctx.quadraticCurveTo(w * 0.24, h * 0.52, w * 0.44, h); ctx.closePath(); ctx.fill();

    // 亚当雕塑感体态与伸向中心的左臂
    ctx.fillStyle = '#c89b74';
    ctx.beginPath(); ctx.ellipse(w * 0.24, h * 0.68, 125, 58, -0.35, 0, TWO_PI); ctx.fill();
    ctx.beginPath(); ctx.arc(w * 0.27, h * 0.48, 28, 0, TWO_PI); ctx.fill(); // 头颅
    ctx.strokeStyle = '#c89b74'; ctx.lineWidth = 26; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(w * 0.30, h * 0.52); ctx.quadraticCurveTo(w * 0.38, h * 0.43, w * 0.455, h * 0.425); ctx.stroke();

    // 右上上帝与群天使的绯红紫褐飞扬斗篷云团
    const cloak = ctx.createRadialGradient(w * 0.74, h * 0.38, 30, w * 0.75, h * 0.38, w * 0.30);
    cloak.addColorStop(0, '#8e3c42'); cloak.addColorStop(0.6, '#6e2e38'); cloak.addColorStop(1, '#3d1c24');
    ctx.fillStyle = cloak;
    ctx.beginPath(); ctx.ellipse(w * 0.75, h * 0.39, w * 0.23, h * 0.29, -0.14, 0, TWO_PI); ctx.fill();
    // 飘曳青绿云带
    ctx.strokeStyle = '#5f765a'; ctx.lineWidth = 28;
    ctx.beginPath(); ctx.moveTo(w * 0.60, h * 0.62); ctx.quadraticCurveTo(w * 0.78, h * 0.72, w * 0.96, h * 0.56); ctx.stroke();

    // 上帝灰白长袍与伸向中心的右臂
    ctx.fillStyle = '#dfd4c8';
    ctx.beginPath(); ctx.ellipse(w * 0.68, h * 0.38, 118, 52, -0.16, 0, TWO_PI); ctx.fill();
    ctx.fillStyle = '#d4a682';
    ctx.beginPath(); ctx.arc(w * 0.64, h * 0.30, 29, 0, TWO_PI); ctx.fill();
    ctx.strokeStyle = '#d4a682'; ctx.lineWidth = 24;
    ctx.beginPath(); ctx.moveTo(w * 0.62, h * 0.36); ctx.quadraticCurveTo(w * 0.56, h * 0.39, w * 0.502, h * 0.418); ctx.stroke();

    // 中央创世指尖微隙神火辉光！
    const spark = ctx.createRadialGradient(w * 0.48, h * 0.42, 4, w * 0.48, h * 0.42, 130);
    spark.addColorStop(0, 'rgba(255,250,224,0.92)'); spark.addColorStop(0.32, 'rgba(246,204,124,0.42)'); spark.addColorStop(1, 'rgba(246,204,124,0)');
    ctx.fillStyle = spark; ctx.fillRect(0, 0, w, h);
  }

  // 文艺复兴湿壁画微裂纹与古旧油画清漆暗角
  const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)'); vig.addColorStop(1, 'rgba(18,12,8,0.46)');
  ctx.fillStyle = vig; ctx.fillRect(0, 0, w, h);
  return c;
}

/**
 * 智能焦点等比裁切任意高清名画到统一 1280×768 (5:3) 画框画布
 */
function cropImageToUnifiedFrame(imgEl, focusX = 0.5, focusY = 0.5) {
  const w = 1280, h = 768;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const iw = imgEl.naturalWidth || imgEl.width;
  const ih = imgEl.naturalHeight || imgEl.height;
  const ir = iw / Math.max(1, ih);
  const cr = w / h;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (ir > cr) {
    sw = ih * cr;
    sx = clamp(iw * focusX - sw * 0.5, 0, Math.max(0, iw - sw));
  } else {
    sh = iw / cr;
    sy = clamp(ih * focusY - sh * 0.5, 0, Math.max(0, ih - sh));
  }
  ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, w, h);
  return c;
}

/**
 * 构建 3 幅文艺复兴名画纹理包（即时程序化底画 + 异步升级 Wikimedia 高清真迹！）
 */
const _sharedLocalImgCache = new Map();
function loadLocalMasterpieceCanvas(spec) {
  if (_sharedLocalImgCache.has(spec.id)) return _sharedLocalImgCache.get(spec.id);
  const p = new Promise((resolve) => {
    const urls = spec.urls || [];
    const tryIdx = (idx) => {
      if (idx >= urls.length) { resolve(null); return; }
      const img = new Image();
      const timer = setTimeout(() => { img.src = ''; tryIdx(idx + 1); }, 8000);
      img.onload = () => {
        clearTimeout(timer);
        try {
          resolve(cropImageToUnifiedFrame(img, spec.focusX, spec.focusY));
        } catch (_) {
          tryIdx(idx + 1);
        }
      };
      img.onerror = () => { clearTimeout(timer); tryIdx(idx + 1); };
      img.src = urls[idx];
    };
    tryIdx(0);
  });
  _sharedLocalImgCache.set(spec.id, p);
  return p;
}

export function createMasterpieceGalleryPack(isInner = false, onArtworkUpgraded = null) {
  let cancelled = false;
  const makeTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };

  const slots = MASTERPIECE_GALLERY.map((spec) => {
    const pCanvas = createProceduralMasterpieceCanvas(spec.id);
    const sCanvas = buildParchmentSketchFromCanvas(pCanvas, isInner);
    const dCanvas = buildMasterpieceDepthCanvas(spec.id, pCanvas);
    return {
      spec,
      source: 'procedural',
      disposed: false,
      paintTex:  makeTex(pCanvas, true),
      sketchTex: makeTex(sCanvas, true),
      depthTex:  makeTex(dCanvas, false),
    };
  });

  slots.forEach((slot) => {
    loadLocalMasterpieceCanvas(slot.spec).then((pCanvas) => {
      if (cancelled || slot.disposed || !pCanvas) return;
      const sCanvas = buildParchmentSketchFromCanvas(pCanvas, isInner);
      const dCanvas = buildMasterpieceDepthCanvas(slot.spec.id, pCanvas);
      slot.paintTex.image  = pCanvas; slot.paintTex.needsUpdate = true;
      slot.sketchTex.image = sCanvas; slot.sketchTex.needsUpdate = true;
      slot.depthTex.image  = dCanvas; slot.depthTex.needsUpdate = true;
      slot.source = 'local';
      if (typeof onArtworkUpgraded === 'function') onArtworkUpgraded(slot.spec.index, 'local');
    });
  });

  slots.dispose = () => {
    cancelled = true;
    for (const sl of slots) {
      sl.disposed = true;
      try { sl.paintTex?.dispose?.(); } catch (_) {}
      try { sl.sketchTex?.dispose?.(); } catch (_) {}
      try { sl.depthTex?.dispose?.(); } catch (_) {}
    }
  };

  return slots;
}

function cropImageToAspectCanvas(imgEl, tw, th, focusX = 0.5, focusY = 0.5) {
  const c = document.createElement('canvas'); c.width = tw; c.height = th;
  const ctx = c.getContext('2d');
  const iw = imgEl.naturalWidth || imgEl.width;
  const ih = imgEl.naturalHeight || imgEl.height;
  const ir = iw / Math.max(1, ih);
  const cr = tw / th;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (ir > cr) {
    sw = ih * cr;
    sx = clamp(iw * focusX - sw * 0.5, 0, Math.max(0, iw - sw));
  } else {
    sh = iw / cr;
    sy = clamp(ih * focusY - sh * 0.5, 0, Math.max(0, ih - sh));
  }
  ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, tw, th);
  return c;
}

function createSideMasterpiecePack(artId, isInner = false, onArtworkUpgraded = null) {
  const spec = SIDE_MASTERPIECES[artId];
  if (!spec) return null;
  let cancelled = false;
  const longSide = 1024;
  const tw = spec.aspectW >= spec.aspectH ? longSide : Math.round(longSide * (spec.aspectW / spec.aspectH));
  const th = spec.aspectH > spec.aspectW ? longSide : Math.round(longSide * (spec.aspectH / spec.aspectW));

  const makeTex = (canvas, isColor) => {
    const t = new THREE.CanvasTexture(canvas);
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };

  const placeholder = document.createElement('canvas'); placeholder.width = tw; placeholder.height = th;
  const pCtx = placeholder.getContext('2d');
  const pg = pCtx.createLinearGradient(0, 0, 0, th);
  pg.addColorStop(0, artId === 'starry_night' ? '#122042' : '#2a241b');
  pg.addColorStop(1, '#10141e');
  pCtx.fillStyle = pg; pCtx.fillRect(0, 0, tw, th);

  const slot = {
    spec,
    source: 'procedural',
    disposed: false,
    paintTex: makeTex(placeholder, true),
    sketchTex: makeTex(buildParchmentSketchFromCanvas(placeholder, isInner), true),
    depthTex: makeTex(buildMasterpieceDepthCanvas(artId, null), false),
    dispose: () => {
      cancelled = true;
      slot.disposed = true;
      try { slot.paintTex?.dispose?.(); } catch (_) {}
      try { slot.sketchTex?.dispose?.(); } catch (_) {}
      try { slot.depthTex?.dispose?.(); } catch (_) {}
    },
  };

  const img = new Image();
  img.onload = () => {
    if (cancelled || slot.disposed) return;
    const pCanvas = cropImageToAspectCanvas(img, tw, th, spec.focusX, spec.focusY);
    const sCanvas = buildParchmentSketchFromCanvas(pCanvas, isInner);
    const dCanvas = buildMasterpieceDepthCanvas(artId, pCanvas);
    slot.paintTex.image = pCanvas; slot.paintTex.needsUpdate = true;
    slot.sketchTex.image = sCanvas; slot.sketchTex.needsUpdate = true;
    slot.depthTex.image = dCanvas; slot.depthTex.needsUpdate = true;
    slot.source = 'local';
    if (typeof onArtworkUpgraded === 'function') onArtworkUpgraded(artId, 'local');
  };
  img.src = spec.urls[0];
  return slot;
}

export {
  MASTERPIECE_GALLERY,
  SIDE_MASTERPIECES,
  buildParchmentSketchFromCanvas,
  buildMasterpieceDepthCanvas,
  createProceduralMasterpieceCanvas,
  cropImageToUnifiedFrame,
  cropImageToAspectCanvas,
  createSideMasterpiecePack
};
