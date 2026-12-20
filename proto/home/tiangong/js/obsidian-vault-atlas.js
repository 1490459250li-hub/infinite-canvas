/**
 * obsidian-vault-atlas.js
 * 零外部依赖原生 ES Module：为 Three.js 程序化生成 4 阶递归微结构「黑曜密匣（Obsidian Vault）」贴图集
 * (heightMap / normalMap / roughnessMap / aoMap)
 */

const H_TOP = 1.0;     // 齐平外表面（镜面黑曜甲板）
const H_STEP1 = 0.82;  // 一阶浅蚀台阶 / 回字外框 / 精细微甲板
const H_STEP2 = 0.65;  // 二阶次甲板 / 百叶鳍片 / L 型卡扣
const H_STEP3 = 0.42;  // 三阶凹腔 / 导轨底床 / 内舱平台
const H_STEP4 = 0.15;  // 四阶深蚀微槽 / 发丝深沟 / 百叶缝底
const H_TRENCH = 0.0;  // 最深闭合主分缝 / 锁扣槽 / 微孔底

// 3 档粗糙度区间（映射到 Uint8 0..255）
// 顶层镜面甲板：0.04 ~ 0.10 (10 ~ 26)
// 中层拉丝次甲板与百叶：0.16 ~ 0.28 (41 ~ 71)
// 深层微槽与缝隙：0.50 ~ 0.68 (128 ~ 173)
const R_TOP_MIN = 0.04;
const R_TOP_MAX = 0.10;
const R_MID_MIN = 0.16;
const R_MID_MAX = 0.28;
const R_DEEP_MIN = 0.50;
const R_DEEP_MAX = 0.68;

const IS_LITTLE_ENDIAN =
  new Uint8Array(new Uint32Array([0x11223344]).buffer)[0] === 0x44;

function createMulberry32(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    chance: (p) => next() < p,
  };
}

function createCanvasSurface(size) {
  const canvas =
    typeof document !== 'undefined'
      ? document.createElement('canvas')
      : new OffscreenCanvas(size, size);
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: false });
  const imgData = ctx.createImageData(size, size);
  return { canvas, ctx, imgData };
}

function configureTexture(THREE, canvas, anisotropy) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if ('colorSpace' in tex && THREE.NoColorSpace !== undefined) {
    tex.colorSpace = THREE.NoColorSpace;
  }
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createObsidianVaultAtlas(THREE, options = {}) {
  if (!THREE || typeof THREE.CanvasTexture !== 'function') {
    throw new TypeError('createObsidianVaultAtlas: 需要传入有效的 Three.js 命名空间对象。');
  }

  const size = Math.max(256, Math.round(options.size ?? 2048));
  const seed = (options.seed ?? 20261218) >>> 0;
  const anisotropy = options.anisotropy ?? 8;

  const rng = createMulberry32(seed);
  const total = size * size;
  const scale = size / 2048;

  const px = (v, min = 1) => Math.max(min, Math.round(v * scale));
  const toRByte = (r) => Math.max(0, Math.min(255, Math.round(r * 255)));
  const randTopR = () => toRByte(rng.range(R_TOP_MIN, R_TOP_MAX));
  const randMidR = () => toRByte(rng.range(R_MID_MIN, R_MID_MAX));
  const randDeepR = () => toRByte(rng.range(R_DEEP_MIN, R_DEEP_MAX));

  // 核心高度场（Float32Array，供 Scharr 法线与 AO 精确计算）与粗糙度缓冲（Uint8Array）
  const height = new Float32Array(total);
  height.fill(H_TOP);

  const rough = new Uint8Array(total);
  rough.fill(toRByte(0.065));

  // 预计算确定性拉丝微纹理偏移表（仅作用于中层粗糙度，绝不产生高度噪点）
  const brushLut = new Int8Array(size);
  for (let i = 0; i < size; i++) {
    let h = Math.imul((i + seed) ^ 0x9e3779b9, 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
    brushLut[i] = ((h & 7) - 3); // 约 ±0.012 粗糙度细腻拉丝
  }

  const MID_MIN_BYTE = toRByte(R_MID_MIN);
  const MID_MAX_BYTE = toRByte(R_MID_MAX);

  // 高速扫描线矩形光栅化（向内凹蚀优先，brushed=1 为横向拉丝，brushed=2 为纵向拉丝）
  function fillRect(x, y, w, h, hVal, rByte, brushed = 0) {
    if (w <= 0 || h <= 0) return;
    const x0 = x < 0 ? 0 : x | 0;
    const y0 = y < 0 ? 0 : y | 0;
    const x1 = x + w > size ? size : (x + w) | 0;
    const y1 = y + h > size ? size : (y + h) | 0;
    if (x0 >= x1 || y0 >= y1) return;

    const clampedH = hVal > H_TOP ? H_TOP : hVal < 0 ? 0 : hVal;

    if (brushed === 1) {
      for (let yy = y0; yy < y1; yy++) {
        const off = yy * size;
        height.fill(clampedH, off + x0, off + x1);
        let rb = rByte + brushLut[yy];
        if (rb < MID_MIN_BYTE) rb = MID_MIN_BYTE;
        else if (rb > MID_MAX_BYTE) rb = MID_MAX_BYTE;
        rough.fill(rb, off + x0, off + x1);
      }
    } else if (brushed === 2) {
      for (let yy = y0; yy < y1; yy++) {
        const off = yy * size;
        height.fill(clampedH, off + x0, off + x1);
        for (let xx = x0; xx < x1; xx++) {
          let rb = rByte + brushLut[xx];
          if (rb < MID_MIN_BYTE) rb = MID_MIN_BYTE;
          else if (rb > MID_MAX_BYTE) rb = MID_MAX_BYTE;
          rough[off + xx] = rb;
        }
      }
    } else {
      for (let yy = y0; yy < y1; yy++) {
        const off = yy * size;
        height.fill(clampedH, off + x0, off + x1);
        rough.fill(rByte, off + x0, off + x1);
      }
    }
  }

  // 严格向内凹蚀矩形框（只画四边沟槽）
  function carveFrame(x, y, w, h, thick, hVal, rByte) {
    const t = Math.max(1, thick | 0);
    if (w <= t * 2 || h <= t * 2) return;
    fillRect(x, y, w, t, hVal, rByte, 0);
    fillRect(x, y + h - t, w, t, hVal, rByte, 0);
    fillRect(x, y + t, t, h - t * 2, hVal, rByte, 0);
    fillRect(x + w - t, y + t, t, h - t * 2, hVal, rByte, 0);
  }

  // 刻蚀单条正交线槽（带可选 1px 台阶倒肩）
  function carveSeamLine(x, y, w, h, hCore, rCore, shoulderH = -1, shoulderR = 0) {
    if (w <= 0 || h <= 0) return;
    if (shoulderH >= 0 && w >= 4 && h >= 4) {
      fillRect(x, y, w, h, shoulderH, shoulderR, 0);
      if (w > h) {
        fillRect(x, y + 1, w, Math.max(1, h - 2), hCore, rCore, 0);
      } else {
        fillRect(x + 1, y, Math.max(1, w - 2), h, hCore, rCore, 0);
      }
    } else {
      fillRect(x, y, w, h, hCore, rCore, 0);
    }
  }

  // 微孔阵列（严格正交排布）
  function drawMicroVias(x, y, count, pitch, viaW, viaH, horizontal = true) {
    const rDeep = randDeepR();
    for (let i = 0; i < count; i++) {
      const vx = horizontal ? x + i * pitch : x;
      const vy = horizontal ? y : y + i * pitch;
      fillRect(vx, vy, viaW, viaH, H_TRENCH, rDeep, 0);
    }
  }

  // 游标微刻度槽（Octave 4 发丝刻度）
  function drawVernierTicks(x, y, span, tickLen, pitch, horizontal = true) {
    const t = px(1.5, 1);
    const rDeep = randDeepR();
    const n = Math.floor(span / pitch);
    for (let i = 0; i < n; i++) {
      const isMajor = i % 4 === 0;
      const len = isMajor ? tickLen : Math.max(2, Math.round(tickLen * 0.62));
      if (horizontal) {
        fillRect(x + i * pitch, y, t, len, H_STEP4, rDeep, 0);
      } else {
        fillRect(x, y + i * pitch, len, t, H_STEP4, rDeep, 0);
      }
    }
  }

  // Octave 3: 平行超细横向散热片 / 百叶条纹阵列
  function drawLouverBank(x, y, w, h, allowVertical = false) {
    const rim = px(3, 1);
    if (w < rim * 4 || h < rim * 4) return;

    const rDeep = randDeepR();
    const rFin = randMidR();
    const rWall = randMidR();

    // 外凹槽边框与深腔底床
    fillRect(x, y, w, h, H_STEP4, rDeep, 0);
    const ix = x + rim;
    const iy = y + rim;
    const iw = w - rim * 2;
    const ih = h - rim * 2;

    // 内台阶细框
    carveFrame(x + 1, y + 1, w - 2, h - 2, Math.max(1, rim - 1), H_STEP3, rWall);

    const isHorizontal = !allowVertical || rng.chance(0.88);
    const finThick = px(rng.range(3.2, 4.8), 2);
    const slotThick = px(rng.range(3.0, 4.2), 2);
    const pitch = finThick + slotThick;

    if (isHorizontal) {
      // 超细平行横向散热片
      const count = Math.floor((ih + slotThick) / pitch);
      if (count < 2) return;
      const usedH = count * pitch - slotThick;
      const startY = iy + Math.floor((ih - usedH) * 0.5);

      for (let i = 0; i < count; i++) {
        const fy = startY + i * pitch;
        fillRect(ix, fy, iw, finThick, H_STEP2, rFin, 1);
        if (i < count - 1) {
          fillRect(ix, fy + finThick, iw, slotThick, H_TRENCH, rDeep, 0);
        }
      }

      // 宽散热区中央增加 1~2 条纵向加强筋与微槽，增强密匣精密机械感
      if (iw > px(96)) {
        const ribW = px(6, 2);
        const cx = ix + Math.floor((iw - ribW) * 0.5);
        fillRect(cx - px(2, 1), iy, ribW + px(4, 2), ih, H_TRENCH, rDeep, 0);
        fillRect(cx, iy, ribW, ih, H_STEP1, randMidR(), 2);
      }
    } else {
      const count = Math.floor((iw + slotThick) / pitch);
      if (count < 2) return;
      const usedW = count * pitch - slotThick;
      const startX = ix + Math.floor((iw - usedW) * 0.5);

      for (let i = 0; i < count; i++) {
        const fx = startX + i * pitch;
        fillRect(fx, iy, finThick, ih, H_STEP2, rFin, 2);
        if (i < count - 1) {
          fillRect(fx + finThick, iy, slotThick, ih, H_TRENCH, rDeep, 0);
        }
      }
    }
  }

  // Octave 3: L 型卡扣与互锁舱位
  function drawLClaspBay(x, y, w, h) {
    const pad = px(4, 2);
    if (w < pad * 6 || h < pad * 6) return;

    const rDeep = randDeepR();
    const rDeck = randMidR();
    const rArm = randMidR();
    const groove = px(2.5, 1);

    // 凹蚀舱室底面
    fillRect(x, y, w, h, H_TRENCH, rDeep, 0);
    fillRect(x + groove, y + groove, w - groove * 2, h - groove * 2, H_STEP3, rDeck, 1);

    const ix = x + pad;
    const iy = y + pad;
    const iw = w - pad * 2;
    const ih = h - pad * 2;

    const armW = Math.max(px(10, 4), Math.round(Math.min(iw, ih) * rng.range(0.24, 0.34)));
    const longX = Math.round(iw * rng.range(0.68, 0.84));
    const longY = Math.round(ih * rng.range(0.68, 0.84));
    const orient = rng.int(0, 3);

    // 绘制主 L 型锁扣臂（台阶高度 H_STEP1，拉丝金属质感）
    const drawArm = (ax, ay, horW, horH, verW, verH, flipX, flipY) => {
      const hx = flipX ? ax + iw - horW : ax;
      const hy = flipY ? ay + ih - horH : ay;
      const vx = flipX ? ax + iw - verW : ax;
      const vy = flipY ? ay + ih - verH : ay;

      // 周围锐利隔离深槽
      fillRect(hx - groove, hy - groove, horW + groove * 2, horH + groove * 2, H_TRENCH, rDeep, 0);
      fillRect(vx - groove, vy - groove, verW + groove * 2, verH + groove * 2, H_TRENCH, rDeep, 0);

      // L 型本体
      fillRect(hx, hy, horW, horH, H_STEP1, rArm, 1);
      fillRect(vx, vy, verW, verH, H_STEP1, rArm, 2);

      // 内嵌次台阶饰条
      const inset = px(3, 1);
      if (horW > inset * 4 && horH > inset * 3) {
        fillRect(hx + inset, hy + inset, horW - inset * 2, horH - inset * 2, H_STEP2, randMidR(), 1);
      }
    };

    const flipX = (orient & 1) !== 0;
    const flipY = (orient & 2) !== 0;
    drawArm(ix, iy, longX, armW, armW, longY, flipX, flipY);

    // 对角对称次卡扣或精密销槽
    const subW = iw - armW - pad;
    const subH = ih - armW - pad;
    if (subW > px(20) && subH > px(20)) {
      const sx = flipX ? ix : ix + armW + pad;
      const sy = flipY ? iy : iy + armW + pad;
      fillRect(sx, sy, subW, subH, H_STEP4, rDeep, 0);
      const innerPad = px(3, 1);
      if (subW > innerPad * 4 && subH > innerPad * 4) {
        fillRect(
          sx + innerPad,
          sy + innerPad,
          subW - innerPad * 2,
          subH - innerPad * 2,
          H_STEP2,
          randMidR(),
          1
        );
        // 锁定微孔
        const viaS = px(3, 1);
        const viaPitch = px(7, 3);
        const cnt = Math.min(5, Math.floor((subW - innerPad * 4) / viaPitch));
        if (cnt >= 2) {
          drawMicroVias(sx + innerPad * 2, sy + Math.floor((subH - viaS) * 0.5), cnt, viaPitch, viaS, viaS, true);
        }
      }
    }
  }

  // Octave 3: 精细导轨与台阶次甲板
  function drawGuideRailBay(x, y, w, h) {
    const groove = px(2.5, 1);
    if (w < px(28) || h < px(28)) return;

    const rDeep = randDeepR();
    const rDeck1 = randMidR();
    const rDeck2 = randMidR();

    // 台阶凹陷外围
    fillRect(x, y, w, h, H_STEP4, rDeep, 0);
    fillRect(x + groove, y + groove, w - groove * 2, h - groove * 2, H_STEP2, rDeck1, 1);

    const horizontal = w >= h;
    if (horizontal) {
      const trackH = px(3, 1);
      const marginY = Math.max(px(6, 2), Math.round(h * 0.22));
      // 两条平行精密导轨槽
      fillRect(x + groove * 2, y + marginY, w - groove * 4, trackH, H_TRENCH, rDeep, 0);
      fillRect(x + groove * 2, y + h - marginY - trackH, w - groove * 4, trackH, H_TRENCH, rDeep, 0);

      // 中央滑块次甲板
      const midY = y + marginY + trackH + px(2, 1);
      const midH = y + h - marginY - trackH - px(2, 1) - midY;
      if (midH >= px(6, 2)) {
        fillRect(x + groove * 2, midY, w - groove * 4, midH, H_STEP3, rDeck2, 1);
        // 滑块节点块（2~3 段正交滑块）
        const segs = rng.int(2, 3);
        const segGap = px(5, 2);
        const usableW = w - groove * 6;
        const segW = Math.floor((usableW - segGap * (segs - 1)) / segs);
        if (segW > px(10)) {
          for (let s = 0; s < segs; s++) {
            const sx = x + groove * 3 + s * (segW + segGap);
            fillRect(sx, midY + 1, segW, Math.max(2, midH - 2), H_STEP1, randMidR(), 1);
            // 滑块上的发丝中缝
            if (segW > px(18)) {
              fillRect(sx + Math.floor(segW * 0.5), midY + 1, px(1.5, 1), Math.max(2, midH - 2), H_STEP4, rDeep, 0);
            }
          }
        }
      }

      // 上沿游标刻度
      if (marginY > px(8)) {
        drawVernierTicks(x + groove * 3, y + groove + 1, w - groove * 6, Math.max(2, marginY - groove - 3), px(5, 2), true);
      }
    } else {
      const trackW = px(3, 1);
      const marginX = Math.max(px(6, 2), Math.round(w * 0.22));
      fillRect(x + marginX, y + groove * 2, trackW, h - groove * 4, H_TRENCH, rDeep, 0);
      fillRect(x + w - marginX - trackW, y + groove * 2, trackW, h - groove * 4, H_TRENCH, rDeep, 0);

      const midX = x + marginX + trackW + px(2, 1);
      const midW = x + w - marginX - trackW - px(2, 1) - midX;
      if (midW >= px(6, 2)) {
        fillRect(midX, y + groove * 2, midW, h - groove * 4, H_STEP3, rDeck2, 2);
        const segs = rng.int(2, 3);
        const segGap = px(5, 2);
        const usableH = h - groove * 6;
        const segH = Math.floor((usableH - segGap * (segs - 1)) / segs);
        if (segH > px(10)) {
          for (let s = 0; s < segs; s++) {
            const sy = y + groove * 3 + s * (segH + segGap);
            fillRect(midX + 1, sy, Math.max(2, midW - 2), segH, H_STEP1, randMidR(), 2);
          }
        }
      }
    }
  }

  // Octave 4: 微米级发丝蚀刻（0.6%~2% 宽度细分小甲板、1~2px 正交沟槽与微孔）
  function drawMicroSubStrip(x, y, w, h) {
    const hair = px(1.5, 1);
    const rDeep = randDeepR();
    const minTile = px(14, 6); // ~0.68%
    const maxTile = px(38, 14); // ~1.85%

    if (w < minTile || h < minTile) return;

    const horizontal = w >= h;
    if (horizontal) {
      let curX = x;
      while (curX < x + w - minTile) {
        const tw = Math.min(x + w - curX, rng.int(minTile, maxTile));
        const tierRoll = rng.next();
        if (tierRoll < 0.42) {
          // 保持顶层微镜面小甲板
          fillRect(curX, y, tw, h, H_TOP, randTopR(), 0);
        } else if (tierRoll < 0.80) {
          fillRect(curX, y, tw, h, H_STEP1, randMidR(), 1);
        } else {
          fillRect(curX, y, tw, h, H_STEP2, randMidR(), 1);
        }
        // 1~2px 锐利纵向发丝沟槽
        fillRect(curX + tw - hair, y, hair, h, H_STEP4, rDeep, 0);

        // 部分微甲板内部再做横向发丝细分或微孔
        if (h > px(22) && rng.chance(0.5)) {
          const splitY = y + Math.round(h * rng.range(0.35, 0.65));
          fillRect(curX, splitY, tw - hair, hair, H_STEP4, rDeep, 0);
        } else if (tw > px(18) && h > px(12) && rng.chance(0.45)) {
          const via = px(2.5, 1);
          fillRect(curX + px(4, 2), y + Math.floor((h - via) * 0.5), via, via, H_TRENCH, rDeep, 0);
        }
        curX += tw;
      }
    } else {
      let curY = y;
      while (curY < y + h - minTile) {
        const th = Math.min(y + h - curY, rng.int(minTile, maxTile));
        const tierRoll = rng.next();
        if (tierRoll < 0.42) {
          fillRect(x, curY, w, th, H_TOP, randTopR(), 0);
        } else if (tierRoll < 0.80) {
          fillRect(x, curY, w, th, H_STEP1, randMidR(), 1);
        } else {
          fillRect(x, curY, w, th, H_STEP2, randMidR(), 2);
        }
        fillRect(x, curY + th - hair, w, hair, H_STEP4, rDeep, 0);
        if (w > px(22) && rng.chance(0.5)) {
          const splitX = x + Math.round(w * rng.range(0.35, 0.65));
          fillRect(splitX, curY, hair, th - hair, H_STEP4, rDeep, 0);
        }
        curY += th;
      }
    }
  }

  // Octave 4: 面板表面正交发丝蚀刻线与微孔排布（不破坏顶面镜面整体感）
  function etchPanelHairlines(x, y, w, h, dense = false) {
    const hair = px(1.5, 1);
    const rDeep = randDeepR();
    const inset = px(rng.range(9, 15), 4);
    if (w < inset * 4 || h < inset * 4) return;

    // 1. 正交折线发丝走线（严格 90° 轴对齐，类黑硅激光刻蚀总线）
    const traceCount = dense ? rng.int(2, 4) : rng.int(1, 2);
    for (let t = 0; t < traceCount; t++) {
      const fromLeft = rng.chance(0.5);
      const startY = y + Math.round(h * rng.range(0.18, 0.82));
      const run1 = Math.round(w * rng.range(0.18, 0.48));
      const jogY = Math.round(h * rng.range(-0.22, 0.22));
      const turnY = Math.max(y + inset, Math.min(y + h - inset, startY + jogY));
      const run2 = Math.round(w * rng.range(0.12, 0.32));

      if (fromLeft) {
        const sx = x + inset;
        const ex1 = Math.min(x + w - inset, sx + run1);
        fillRect(sx, startY, ex1 - sx, hair, H_STEP4, rDeep, 0);
        const vy0 = Math.min(startY, turnY);
        const vy1 = Math.max(startY, turnY) + hair;
        fillRect(ex1 - hair, vy0, hair, vy1 - vy0, H_STEP4, rDeep, 0);
        const ex2 = Math.min(x + w - inset, ex1 + run2);
        fillRect(ex1 - hair, turnY, ex2 - ex1 + hair, hair, H_STEP4, rDeep, 0);
        // 端点微孔焊盘
        const via = px(3, 1);
        fillRect(ex2 - via, turnY - Math.floor((via - hair) * 0.5), via, via, H_TRENCH, rDeep, 0);
      } else {
        const sx = x + w - inset;
        const ex1 = Math.max(x + inset, sx - run1);
        fillRect(ex1, startY, sx - ex1, hair, H_STEP4, rDeep, 0);
        const vy0 = Math.min(startY, turnY);
        const vy1 = Math.max(startY, turnY) + hair;
        fillRect(ex1, vy0, hair, vy1 - vy0, H_STEP4, rDeep, 0);
        const ex2 = Math.max(x + inset, ex1 - run2);
        fillRect(ex2, turnY, ex1 - ex2 + hair, hair, H_STEP4, rDeep, 0);
        const via = px(3, 1);
        fillRect(ex2, turnY - Math.floor((via - hair) * 0.5), via, via, H_TRENCH, rDeep, 0);
      }
    }

    // 2. 边缘对齐微孔排
    if (rng.chance(dense ? 0.85 : 0.6)) {
      const via = px(2.5, 1);
      const pitch = px(7, 3);
      const cnt = rng.int(3, 7);
      const span = (cnt - 1) * pitch + via;
      if (w > span + inset * 2) {
        const vx = rng.chance(0.5) ? x + inset : x + w - inset - span;
        const vy = rng.chance(0.5) ? y + px(7, 3) : y + h - px(7, 3) - via;
        drawMicroVias(vx, vy, cnt, pitch, via, via, true);
      }
    }
  }

  // Octave 2 特色：2~3 重同心嵌套回字框（黑硅晶片 / 密匣舱门）
  function drawConcentricVaultHatch(x, y, w, h, topRByte) {
    // 保持最外圈为齐平顶层镜面黑曜甲板
    fillRect(x, y, w, h, H_TOP, topRByte, 0);

    const rings = rng.chance(0.55) ? 3 : 2;
    const rDeep = randDeepR();
    const hair = px(2, 1);

    let cx = x;
    let cy = y;
    let cw = w;
    let ch = h;

    const ringHeights = [H_STEP1, H_STEP2, H_STEP3];

    for (let r = 0; r < rings; r++) {
      const minSide = Math.min(cw, ch);
      const border = Math.max(px(12, 5), Math.round(minSide * rng.range(0.11, 0.16)));
      const grooveW = r === 0 ? px(3.5, 1) : px(2.5, 1);

      if (cw <= (border + grooveW) * 2 + px(24) || ch <= (border + grooveW) * 2 + px(24)) {
        break;
      }

      cx += border;
      cy += border;
      cw -= border * 2;
      ch -= border * 2;

      // 环槽深蚀（向内阶梯切入）
      fillRect(cx, cy, cw, ch, r === 0 ? H_TRENCH : H_STEP4, rDeep, 0);

      // 四角精密正交阶梯切角（增强硅片/密匣锁孔质感）
      if (r === 0) {
        const notch = px(8, 3);
        fillRect(cx - notch, cy, notch, grooveW, H_STEP4, rDeep, 0);
        fillRect(cx + cw, cy, notch, grooveW, H_STEP4, rDeep, 0);
        fillRect(cx - notch, cy + ch - grooveW, notch, grooveW, H_STEP4, rDeep, 0);
        fillRect(cx + cw, cy + ch - grooveW, notch, grooveW, H_STEP4, rDeep, 0);
      }

      // 环内次甲板台阶面
      cx += grooveW;
      cy += grooveW;
      cw -= grooveW * 2;
      ch -= grooveW * 2;

      const stepH = ringHeights[r];
      const stepR = r === 0 ? randMidR() : randMidR();
      fillRect(cx, cy, cw, ch, stepH, stepR, 1);

      // 环面边缘 1px 精致发丝框线
      if (cw > px(40) && ch > px(40)) {
        const innerOff = px(4, 2);
        carveFrame(cx + innerOff, cy + innerOff, cw - innerOff * 2, ch - innerOff * 2, px(1.2, 1), H_STEP4, rDeep);
      }

      // 四边中点对位刻度槽（类似光刻对准标记）
      const tickW = px(12, 4);
      const tickT = px(2, 1);
      if (cw > tickW * 3 && ch > tickW * 3) {
        const mx = cx + Math.floor((cw - tickW) * 0.5);
        const my = cy + Math.floor((ch - tickW) * 0.5);
        fillRect(mx, cy, tickW, tickT, H_TRENCH, rDeep, 0);
        fillRect(mx, cy + ch - tickT, tickW, tickT, H_TRENCH, rDeep, 0);
        fillRect(cx, my, tickT, tickW, H_TRENCH, rDeep, 0);
        fillRect(cx + cw - tickT, my, tickT, tickW, H_TRENCH, rDeep, 0);
      }
    }

    // 最内层核心处理：保持精致密匣芯（可选微百叶 / 齐平内镜面芯 / 微孔阵列）
    if (cw > px(36) && ch > px(36)) {
      const coreRoll = rng.next();
      const pad = px(6, 2);
      if (coreRoll < 0.42) {
        // 内芯回弹一层为齐平微镜面黑硅芯片（仍被深槽完全隔离，形成强对比高光芯）
        fillRect(cx + pad, cy + pad, cw - pad * 2, ch - pad * 2, H_TRENCH, rDeep, 0);
        fillRect(
          cx + pad + hair,
          cy + pad + hair,
          cw - (pad + hair) * 2,
          ch - (pad + hair) * 2,
          H_TOP,
          randTopR(),
          0
        );
        etchPanelHairlines(cx + pad + hair, cy + pad + hair, cw - (pad + hair) * 2, ch - (pad + hair) * 2, false);
      } else if (coreRoll < 0.72) {
        // 内嵌微型超细横向散热片
        drawLouverBank(cx + pad, cy + pad, cw - pad * 2, ch - pad * 2, false);
      } else {
        // 内凹精密微甲板阵列 + 对准微孔
        drawMicroSubStrip(cx + pad, cy + pad, cw - pad * 2, ch - pad * 2);
      }
    }

    // 外框顶面添加极克制的微孔对准点
    const via = px(2.5, 1);
    const viaOff = px(7, 3);
    if (w > px(60) && h > px(60)) {
      drawMicroVias(x + viaOff, y + viaOff, 3, px(6, 2), via, via, true);
      drawMicroVias(x + w - viaOff - px(14, 5), y + h - viaOff - via, 3, px(6, 2), via, via, true);
    }
  }

  // Octave 2 特色：洁净镜面大板 + 局部边缘精密导轨/百叶窗 + Octave 4 发丝蚀刻
  function drawMirrorArmorPanel(x, y, w, h, topRByte) {
    fillRect(x, y, w, h, H_TOP, topRByte, 0);

    const margin = px(10, 4);
    const rDeep = randDeepR();

    // 55% 几率在面板一侧嵌入一条克制的 Octave 3 精密功能带（保留 70%+ 干净镜面大板）
    if (rng.chance(0.62) && w > px(100) && h > px(100)) {
      const stripRatio = rng.range(0.18, 0.27);
      const side = rng.int(0, 3);
      let bx, by, bw, bh;
      if (side === 0) {
        // 顶部功能条
        bx = x + margin;
        by = y + margin;
        bw = w - margin * 2;
        bh = Math.max(px(28, 12), Math.round(h * stripRatio));
      } else if (side === 1) {
        // 底部功能条
        bh = Math.max(px(28, 12), Math.round(h * stripRatio));
        bx = x + margin;
        by = y + h - margin - bh;
        bw = w - margin * 2;
      } else if (side === 2) {
        // 左侧功能条
        bw = Math.max(px(28, 12), Math.round(w * stripRatio));
        bx = x + margin;
        by = y + margin;
        bh = h - margin * 2;
      } else {
        // 右侧功能条
        bw = Math.max(px(28, 12), Math.round(w * stripRatio));
        bx = x + w - margin - bw;
        by = y + margin;
        bh = h - margin * 2;
      }

      const motif = rng.next();
      if (motif < 0.45) {
        drawLouverBank(bx, by, bw, bh, false);
      } else if (motif < 0.75) {
        drawGuideRailBay(bx, by, bw, bh);
      } else {
        drawMicroSubStrip(bx, by, bw, bh);
      }
    }

    // 外围精细发丝蚀刻线框（极细 1px）
    if (rng.chance(0.55) && w > px(70) && h > px(70)) {
      const off = px(5, 2);
      carveFrame(x + off, y + off, w - off * 2, h - off * 2, px(1.2, 1), H_STEP4, rDeep);
    }

    etchPanelHairlines(x, y, w, h, false);
  }

  // Octave 2 特色：Octave 3 复合功能甲板（百叶散热 / L 型卡扣 / 导轨 / 细分微甲板正交组合）
  function drawCompositeTechPanel(x, y, w, h, topRByte, preferLouvers) {
    fillRect(x, y, w, h, H_TOP, topRByte, 0);

    const pad = px(7, 3);
    const gap = px(4, 2);
    const ix = x + pad;
    const iy = y + pad;
    const iw = w - pad * 2;
    const ih = h - pad * 2;
    if (iw < px(50) || ih < px(50)) {
      etchPanelHairlines(x, y, w, h, true);
      return;
    }

    // 切分为 2~3 个严格正交的 Octave 3 子区域（宽度约占全图 3%~8%）
    const subBays = [];
    const splitHoriz = ih >= iw ? true : rng.chance(0.35);

    if (splitHoriz) {
      const h1 = Math.round(ih * rng.range(0.38, 0.58));
      const h2 = ih - h1 - gap;
      // 上半再切分左右两舱
      const w1 = Math.round(iw * rng.range(0.42, 0.62));
      const w2 = iw - w1 - gap;
      subBays.push({ x: ix, y: iy, w: w1, h: h1 });
      subBays.push({ x: ix + w1 + gap, y: iy, w: w2, h: h1 });
      subBays.push({ x: ix, y: iy + h1 + gap, w: iw, h: h2 });
    } else {
      const w1 = Math.round(iw * rng.range(0.38, 0.58));
      const w2 = iw - w1 - gap;
      const h1 = Math.round(ih * rng.range(0.42, 0.62));
      const h2 = ih - h1 - gap;
      subBays.push({ x: ix, y: iy, w: w1, h: ih });
      subBays.push({ x: ix + w1 + gap, y: iy, w: w2, h: h1 });
      subBays.push({ x: ix + w1 + gap, y: iy + h1 + gap, w: w2, h: h2 });
    }

    const rDeep = randDeepR();
    // 在子舱之间刻蚀锐利分隔线
    for (let i = 0; i < subBays.length; i++) {
      const b = subBays[i];
      if (b.w < px(24) || b.h < px(24)) continue;

      if (i === 0) {
        if (preferLouvers) {
          drawLouverBank(b.x, b.y, b.w, b.h, false);
        } else {
          drawLClaspBay(b.x, b.y, b.w, b.h);
        }
      } else if (i === 1) {
        // 保留一块洁净镜面次大板，保证黑白灰与粗糙度层次张力
        fillRect(b.x, b.y, b.w, b.h, H_TOP, randTopR(), 0);
        carveFrame(b.x, b.y, b.w, b.h, px(2, 1), H_STEP4, rDeep);
        etchPanelHairlines(b.x, b.y, b.w, b.h, true);
      } else {
        const roll = rng.next();
        if (roll < 0.36) {
          drawGuideRailBay(b.x, b.y, b.w, b.h);
        } else if (roll < 0.72) {
          drawMicroSubStrip(b.x, b.y, b.w, b.h);
        } else if (preferLouvers) {
          drawLClaspBay(b.x, b.y, b.w, b.h);
        } else {
          drawLouverBank(b.x, b.y, b.w, b.h, false);
        }
      }
    }
  }

  // =========================================================================
  // 1. Octave 1：2×2 隐约闭合主分缝（极细发丝 0.16%，无十字亮框伪影，无缝平铺）
  // =========================================================================
  const seamTotal = Math.max(2, Math.round(size * 0.0016)); // 2048px -> 3px
  const seamHalf = Math.floor(seamTotal * 0.5);
  const seamCore = Math.max(1, Math.round(seamTotal * 0.5));
  const seamCoreHalf = Math.floor(seamCore * 0.5);
  const half = size >> 1;

  function applyOctave1MacroSeams() {
    const rCore = toRByte(0.32);
    const rShoulder = toRByte(0.18);

    // 水平微接缝：柔和 H_STEP2 肩 + H_STEP3 芯，融入 BSP 发丝层次
    fillRect(0, 0, size, Math.max(1, seamHalf), H_STEP2, rShoulder, 0);
    fillRect(0, size - Math.max(1, seamHalf), size, Math.max(1, seamHalf), H_STEP2, rShoulder, 0);
    fillRect(0, 0, size, Math.max(1, seamCoreHalf), H_STEP3, rCore, 0);
    fillRect(0, size - Math.max(1, seamCoreHalf), size, Math.max(1, seamCoreHalf), H_STEP3, rCore, 0);

    fillRect(0, half - seamHalf, size, seamTotal, H_STEP2, rShoulder, 0);
    fillRect(0, half - seamCoreHalf, size, seamCore, H_STEP3, rCore, 0);

    // 垂直微接缝
    fillRect(0, 0, Math.max(1, seamHalf), size, H_STEP2, rShoulder, 0);
    fillRect(size - Math.max(1, seamHalf), 0, Math.max(1, seamHalf), size, H_STEP2, rShoulder, 0);
    fillRect(0, 0, Math.max(1, seamCoreHalf), size, H_STEP3, rCore, 0);
    fillRect(size - Math.max(1, seamCoreHalf), 0, Math.max(1, seamCoreHalf), size, H_STEP3, rCore, 0);

    fillRect(half - seamHalf, 0, seamTotal, size, H_STEP2, rShoulder, 0);
    fillRect(half - seamCoreHalf, 0, seamCore, size, H_STEP3, rCore, 0);
  }

  // =========================================================================
  // 2. Octave 2：128 网格对齐递归 BSP 切分（12%~22% 中甲板）
  // =========================================================================
  const GRID = 128;
  const minSpanG = Math.round(GRID * 0.118); // ~15 格 ≈ 11.7%
  const maxSpanG = Math.round(GRID * 0.222); // ~28 格 ≈ 21.9%

  const panels = [];
  const bspSeams = [];

  function splitBSP(gx, gy, gw, gh) {
    const canSplitX = gw >= minSpanG * 2;
    const canSplitY = gh >= minSpanG * 2;
    const mustSplitX = gw > maxSpanG && canSplitX;
    const mustSplitY = gh > maxSpanG && canSplitY;

    if (!mustSplitX && !mustSplitY) {
      panels.push({ gx, gy, gw, gh });
      return;
    }

    let splitX;
    if (mustSplitX && mustSplitY) {
      // 优先切分较长边，保持装甲面板比例干练规整
      if (gw > gh * 1.15) splitX = true;
      else if (gh > gw * 1.15) splitX = false;
      else splitX = rng.chance(0.5);
    } else {
      splitX = mustSplitX;
    }

    if (splitX) {
      const low = Math.max(minSpanG, Math.round(gw * 0.38));
      const high = Math.min(gw - minSpanG, Math.round(gw * 0.62));
      const cut = low <= high ? rng.int(low, high) : Math.floor(gw * 0.5);
      bspSeams.push({ vertical: true, gPos: gx + cut, gStart: gy, gEnd: gy + gh });
      splitBSP(gx, gy, cut, gh);
      splitBSP(gx + cut, gy, gw - cut, gh);
    } else {
      const low = Math.max(minSpanG, Math.round(gh * 0.38));
      const high = Math.min(gh - minSpanG, Math.round(gh * 0.62));
      const cut = low <= high ? rng.int(low, high) : Math.floor(gh * 0.5);
      bspSeams.push({ vertical: false, gPos: gy + cut, gStart: gx, gEnd: gx + gw });
      splitBSP(gx, gy, gw, cut);
      splitBSP(gx, gy + cut, gw, gh - cut);
    }
  }

  // 对 4 个宏象限分别执行递归 BSP
  const halfG = GRID >> 1;
  splitBSP(0, 0, halfG, halfG);
  splitBSP(halfG, 0, halfG, halfG);
  splitBSP(0, halfG, halfG, halfG);
  splitBSP(halfG, halfG, halfG, halfG);

  // 将逻辑网格坐标精确转换为各象限内部像素区域（避开 Octave 1 主分缝）
  const panelGap = px(4, 2);
  const halfPanelGap = Math.floor(panelGap * 0.5);

  const gridToPxX = (g) => Math.round((g / GRID) * size);
  const gridToPxY = (g) => Math.round((g / GRID) * size);

  const pixelPanels = panels.map((p) => {
    let x0 = gridToPxX(p.gx);
    let y0 = gridToPxY(p.gy);
    let x1 = gridToPxX(p.gx + p.gw);
    let y1 = gridToPxY(p.gy + p.gh);

    // 贴近宏分缝边留出 seamHalf，贴近 BSP 内部切缝留出 halfPanelGap
    x0 += p.gx === 0 || p.gx === halfG ? seamHalf : halfPanelGap;
    y0 += p.gy === 0 || p.gy === halfG ? seamHalf : halfPanelGap;
    x1 -= p.gx + p.gw === halfG || p.gx + p.gw === GRID ? seamHalf : panelGap - halfPanelGap;
    y1 -= p.gy + p.gh === halfG || p.gy + p.gh === GRID ? seamHalf : panelGap - halfPanelGap;

    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  });

  // 确定性洗牌，精确保证 35% 的 Octave 2 大板生成 2~3 重同心嵌套回字框
  const order = new Int32Array(pixelPanels.length);
  for (let i = 0; i < order.length; i++) order[i] = i;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const tmp = order[i];
    order[i] = order[j];
    order[j] = tmp;
  }

  const concentricCount = Math.round(pixelPanels.length * 0.35);
  const mirrorCount = Math.round(pixelPanels.length * 0.25);
  const louverCount = Math.round(pixelPanels.length * 0.22);

  for (let k = 0; k < order.length; k++) {
    const p = pixelPanels[order[k]];
    const topR = randTopR();
    if (k < concentricCount) {
      drawConcentricVaultHatch(p.x, p.y, p.w, p.h, topR);
    } else if (k < concentricCount + mirrorCount) {
      drawMirrorArmorPanel(p.x, p.y, p.w, p.h, topR);
    } else if (k < concentricCount + mirrorCount + louverCount) {
      drawCompositeTechPanel(p.x, p.y, p.w, p.h, topR, true);
    } else {
      drawCompositeTechPanel(p.x, p.y, p.w, p.h, topR, false);
    }
  }

  // 刻蚀 Octave 2 BSP 中板间沟槽（带精致微倒肩）
  const rSeamDeep = toRByte(0.58);
  const rSeamShoulder = toRByte(0.24);
  for (let i = 0; i < bspSeams.length; i++) {
    const s = bspSeams[i];
    if (s.vertical) {
      const sx = gridToPxX(s.gPos) - halfPanelGap;
      const sy0 = gridToPxY(s.gStart);
      const sy1 = gridToPxY(s.gEnd);
      carveSeamLine(sx, sy0, panelGap, sy1 - sy0, H_TRENCH, rSeamDeep, H_STEP4, rSeamShoulder);
    } else {
      const sy = gridToPxY(s.gPos) - halfPanelGap;
      const sx0 = gridToPxX(s.gStart);
      const sx1 = gridToPxX(s.gEnd);
      carveSeamLine(sx0, sy, sx1 - sx0, panelGap, H_TRENCH, rSeamDeep, H_STEP4, rSeamShoulder);
    }
  }

  // 最后覆盖 Octave 1 宏分缝，确保 2×2 闭合主分缝贯通且 100% 无缝平铺
  applyOctave1MacroSeams();

  // =========================================================================
  // 3. 分离式无缝滑动窗口均值滤波（半径 2~3px） + 合并输出 height / roughness / ao
  // =========================================================================
  const aoRadius = size <= 1024 ? 2 : 3;
  const kernelW = aoRadius * 2 + 1;
  const invKernel = 1 / kernelW;

  const blurTmp = new Float32Array(total);

  // 3A. 水平无缝滑动窗口滤波
  for (let y = 0; y < size; y++) {
    const rowOff = y * size;
    let sum = 0;
    for (let dx = -aoRadius; dx <= aoRadius; dx++) {
      const sx = dx < 0 ? dx + size : dx;
      sum += height[rowOff + sx];
    }

    // 左边界环绕区
    for (let x = 0; x < aoRadius; x++) {
      blurTmp[rowOff + x] = sum * invKernel;
      sum += height[rowOff + x + aoRadius + 1] - height[rowOff + x - aoRadius + size];
    }
    // 内部无分支高速区
    const midEnd = size - aoRadius - 1;
    for (let x = aoRadius; x < midEnd; x++) {
      blurTmp[rowOff + x] = sum * invKernel;
      sum += height[rowOff + x + aoRadius + 1] - height[rowOff + x - aoRadius];
    }
    // 右边界环绕区
    for (let x = midEnd; x < size; x++) {
      blurTmp[rowOff + x] = sum * invKernel;
      if (x < size - 1) {
        sum += height[rowOff + x + aoRadius + 1 - size] - height[rowOff + x - aoRadius];
      }
    }
  }

  // 创建 4 张目标 Canvas 与 ImageData
  const heightSurf = createCanvasSurface(size);
  const normalSurf = createCanvasSurface(size);
  const roughSurf = createCanvasSurface(size);
  const aoSurf = createCanvasSurface(size);

  const heightU32 = new Uint32Array(heightSurf.imgData.data.buffer);
  const normalU32 = new Uint32Array(normalSurf.imgData.data.buffer);
  const roughU32 = new Uint32Array(roughSurf.imgData.data.buffer);
  const aoU32 = new Uint32Array(aoSurf.imgData.data.buffer);

  const heightBytes = heightSurf.imgData.data;
  const normalBytes = normalSurf.imgData.data;
  const roughBytes = roughSurf.imgData.data;
  const aoBytes = aoSurf.imgData.data;

  // 3B. 垂直行优先滑动窗口滤波 + 同步写入 heightMap / roughnessMap / aoMap
  const colSum = new Float32Array(size);
  for (let dy = -aoRadius; dy <= aoRadius; dy++) {
    const sy = dy < 0 ? dy + size : dy;
    const srcOff = sy * size;
    for (let x = 0; x < size; x++) {
      colSum[x] += blurTmp[srcOff + x];
    }
  }

  if (IS_LITTLE_ENDIAN) {
    for (let y = 0; y < size; y++) {
      const outOff = y * size;
      const subY = y - aoRadius < 0 ? y - aoRadius + size : y - aoRadius;
      const addY = y + aoRadius + 1 >= size ? y + aoRadius + 1 - size : y + aoRadius + 1;
      const subOff = subY * size;
      const addOff = addY * size;

      for (let x = 0; x < size; x++) {
        const idx = outOff + x;
        const cs = colSum[x];
        const bh = cs * invKernel;
        colSum[x] = cs + blurTmp[addOff + x] - blurTmp[subOff + x];

        const h = height[idx];
        const hByte = (h * 255 + 0.5) | 0;
        heightU32[idx] = 0xff000000 | (hByte << 16) | (hByte << 8) | hByte;

        const rByte = rough[idx];
        roughU32[idx] = 0xff000000 | (rByte << 16) | (rByte << 8) | rByte;

        // AO：顶面远离沟槽保持严格 1.0；沟槽边缘 2~3px 柔和微暗角；沟槽底部压暗至 0.06
        const baseAO = 0.06 + 0.94 * (h * (1.35 - 0.35 * h));
        const diff = bh - h;
        let ao = diff > 0 ? baseAO - diff * 0.75 : baseAO + diff * 0.32;
        if (ao < 0.06) ao = 0.06;
        else if (ao > 1.0) ao = 1.0;
        const aoByte = (ao * 255 + 0.5) | 0;
        aoU32[idx] = 0xff000000 | (aoByte << 16) | (aoByte << 8) | aoByte;
      }
    }
  } else {
    for (let y = 0; y < size; y++) {
      const outOff = y * size;
      const subY = y - aoRadius < 0 ? y - aoRadius + size : y - aoRadius;
      const addY = y + aoRadius + 1 >= size ? y + aoRadius + 1 - size : y + aoRadius + 1;
      const subOff = subY * size;
      const addOff = addY * size;

      for (let x = 0; x < size; x++) {
        const idx = outOff + x;
        const p4 = idx << 2;
        const cs = colSum[x];
        const bh = cs * invKernel;
        colSum[x] = cs + blurTmp[addOff + x] - blurTmp[subOff + x];

        const h = height[idx];
        const hByte = (h * 255 + 0.5) | 0;
        heightBytes[p4] = hByte;
        heightBytes[p4 + 1] = hByte;
        heightBytes[p4 + 2] = hByte;
        heightBytes[p4 + 3] = 255;

        const rByte = rough[idx];
        roughBytes[p4] = rByte;
        roughBytes[p4 + 1] = rByte;
        roughBytes[p4 + 2] = rByte;
        roughBytes[p4 + 3] = 255;

        const baseAO = 0.06 + 0.94 * (h * (1.35 - 0.35 * h));
        const diff = bh - h;
        let ao = diff > 0 ? baseAO - diff * 0.75 : baseAO + diff * 0.32;
        if (ao < 0.06) ao = 0.06;
        else if (ao > 1.0) ao = 1.0;
        const aoByte = (ao * 255 + 0.5) | 0;
        aoBytes[p4] = aoByte;
        aoBytes[p4 + 1] = aoByte;
        aoBytes[p4 + 2] = aoByte;
        aoBytes[p4 + 3] = 255;
      }
    }
  }

  // =========================================================================
  // 4. 精确无缝 Scharr 3×3 算子计算法线图（OpenGL 切线空间，1~2px 锐利刀锋倒角）
  // =========================================================================
  const normalStrength = 3.8;
  const scharrScale = normalStrength / 32;
  const FLAT_NORMAL_LE = 0xffff8080; // RGBA(128, 128, 255, 255)

  for (let y = 0; y < size; y++) {
    const yUp = (y === 0 ? size - 1 : y - 1) * size;
    const yMid = y * size;
    const yDn = (y === size - 1 ? 0 : y + 1) * size;

    for (let x = 0; x < size; x++) {
      const xm = x === 0 ? size - 1 : x - 1;
      const xp = x === size - 1 ? 0 : x + 1;

      const tl = height[yUp + xm];
      const tc = height[yUp + x];
      const tr = height[yUp + xp];
      const ml = height[yMid + xm];
      const mr = height[yMid + xp];
      const bl = height[yDn + xm];
      const bc = height[yDn + x];
      const br = height[yDn + xp];

      const rawGx = 3 * (tr - tl + br - bl) + 10 * (mr - ml);
      const rawGy = 3 * (bl - tl + br - tr) + 10 * (bc - tc);

      const idx = yMid + x;

      if (rawGx === 0 && rawGy === 0) {
        if (IS_LITTLE_ENDIAN) {
          normalU32[idx] = FLAT_NORMAL_LE;
        } else {
          const p4 = idx << 2;
          normalBytes[p4] = 128;
          normalBytes[p4 + 1] = 128;
          normalBytes[p4 + 2] = 255;
          normalBytes[p4 + 3] = 255;
        }
        continue;
      }

      // Three.js CanvasTexture (flipY = true, OpenGL TangentSpace):
      // nx = -dh/dx, ny = +dh/dy, nz = 1
      const nx = -rawGx * scharrScale;
      const ny = rawGy * scharrScale;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);

      const r = ((nx * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      const g = ((ny * invLen * 0.5 + 0.5) * 255 + 0.5) | 0;
      const b = ((invLen * 0.5 + 0.5) * 255 + 0.5) | 0;

      if (IS_LITTLE_ENDIAN) {
        normalU32[idx] = 0xff000000 | (b << 16) | (g << 8) | r;
      } else {
        const p4 = idx << 2;
        normalBytes[p4] = r;
        normalBytes[p4 + 1] = g;
        normalBytes[p4 + 2] = b;
        normalBytes[p4 + 3] = 255;
      }
    }
  }

  // 将 4 组 ImageData 一次性提交到 Canvas 并封装为 Three.js CanvasTexture
  heightSurf.ctx.putImageData(heightSurf.imgData, 0, 0);
  normalSurf.ctx.putImageData(normalSurf.imgData, 0, 0);
  roughSurf.ctx.putImageData(roughSurf.imgData, 0, 0);
  aoSurf.ctx.putImageData(aoSurf.imgData, 0, 0);

  const heightMap = configureTexture(THREE, heightSurf.canvas, anisotropy);
  const normalMap = configureTexture(THREE, normalSurf.canvas, anisotropy);
  const roughnessMap = configureTexture(THREE, roughSurf.canvas, anisotropy);
  const aoMap = configureTexture(THREE, aoSurf.canvas, anisotropy);

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    heightMap.dispose();
    normalMap.dispose();
    roughnessMap.dispose();
    aoMap.dispose();
    heightSurf.canvas.width = 0;
    heightSurf.canvas.height = 0;
    normalSurf.canvas.width = 0;
    normalSurf.canvas.height = 0;
    roughSurf.canvas.width = 0;
    roughSurf.canvas.height = 0;
    aoSurf.canvas.width = 0;
    aoSurf.canvas.height = 0;
  }

  return {
    heightMap,
    normalMap,
    roughnessMap,
    aoMap,
    dispose,
  };
}