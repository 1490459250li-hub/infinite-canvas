/**
 * astral-card-renderer.js
 * Shared Theme 1 (星穹昼宵) Tarot / 28-Mansion / 12-Bigua card artwork renderer.
 * Reused by Tiangong Ch02 cards inside the brushed metal deck_frames.glb shell.
 * Zero external dependencies — reads offline S7_CN_STARS / S7_WEST_STARS / S7_ESOTERIC_PATHS / GEMINI_VERIFIED_SVGS if present.
 */

const ZH_FONT = '"Zhuque Fangsong", "FangSong", "STFangsong", "Songti SC", serif';
const EN_ENGRAVED = '"Cinzel", "Cormorant SC", Georgia, serif';
const EN_SERIF = '"Cormorant Garamond", "Cormorant SC", Georgia, serif';

export const RING5_CARD_SPECS = [
  { id: 'IX',    numeral: 'IX',    title: '隐者 · 处女',     frenchTarot: "L'ERMITE",           frenchSub: 'Virgo · Lucerna',       motif: 'hermit',   esotericIcon: 'sign-virgo',        cnBranch: '午', cnStation: '鹑首', cnXiu: '井 鬼',    cnHexName: '天风姤',   cnHexPhase: '一阴初生 · 午宫', cnHexBits: [0,1,1,1,1,1], initDeg: 105 },
  { id: 'XXI',   numeral: 'XXI',   title: '世界 · 土星',     frenchTarot: 'LE MONDE',           frenchSub: 'Saturnus · Corona',     motif: 'world',    esotericIcon: 'planet-saturn',     cnBranch: '未', cnStation: '鹑火', cnXiu: '柳 星 张', cnHexName: '天山遯',   cnHexPhase: '二阴浸长 · 未宫', cnHexBits: [0,0,1,1,1,1], initDeg:  75 },
  { id: 'VII',   numeral: 'VII',   title: '战车 · 巨蟹',     frenchTarot: 'LE CHARIOT',         frenchSub: 'Cancer · Currus',       motif: 'chariot',  esotericIcon: 'sign-cancer',       cnBranch: '申', cnStation: '鹑尾', cnXiu: '翼 轸',    cnHexName: '天地否',   cnHexPhase: '三阴内积 · 申宫', cnHexBits: [0,0,0,1,1,1], initDeg:  45 },
  { id: 'X',     numeral: 'X',     title: '命运之轮 · 木星', frenchTarot: 'LA ROUE DE FORTUNE', frenchSub: 'Iuppiter · Rota',       motif: 'wheel',    esotericIcon: 'planet-jupiter',    cnBranch: '酉', cnStation: '寿星', cnXiu: '角 亢',    cnHexName: '风地观',   cnHexPhase: '四阴渐盛 · 酉宫', cnHexBits: [0,0,0,0,1,1], initDeg:  15 },
  { id: 'II',    numeral: 'II',    title: '女祭司 · 太阴',   frenchTarot: 'LA PAPESSE',         frenchSub: 'Luna · Velum',          motif: 'rift',     esotericIcon: 'planet-moon',       cnBranch: '戌', cnStation: '大火', cnXiu: '氐 房 心', cnHexName: '山地剥',   cnHexPhase: '五阴剥蚀 · 戌宫', cnHexBits: [0,0,0,0,0,1], initDeg: -15 },
  { id: 'III',   numeral: 'III',   title: '皇后 · 金星',     frenchTarot: "L'IMPÉRATRICE",      frenchSub: 'Venus · Flora',         motif: 'rift',     esotericIcon: 'planet-venus',      cnBranch: '亥', cnStation: '析木', cnXiu: '尾 箕',    cnHexName: '坤为地',   cnHexPhase: '六阴纯坤 · 亥宫', cnHexBits: [0,0,0,0,0,0], initDeg: -45 },
  { id: 'VI',    numeral: 'VI',    title: '恋人 · 双子',     frenchTarot: "L'AMOUREUX",         frenchSub: 'Gemini · Foedus',       motif: 'rift',     esotericIcon: 'sign-gemini',       cnBranch: '子', cnStation: '星纪', cnXiu: '斗 牛',    cnHexName: '地雷复',   cnHexPhase: '一阳初动 · 子宫', cnHexBits: [1,0,0,0,0,0], initDeg: -75 },
  { id: 'XI',    numeral: 'XI',    title: '力量 · 狮子',     frenchTarot: 'LA FORCE',           frenchSub: 'Leo · Vis',             motif: 'rift',     esotericIcon: 'sign-leo',          cnBranch: '丑', cnStation: '玄枵', cnXiu: '女 虚 危', cnHexName: '地泽临',   cnHexPhase: '二阳浸长 · 丑宫', cnHexBits: [1,1,0,0,0,0], initDeg: -105 },
  { id: 'XIV',   numeral: 'XIV',   title: '节制 · 射手',     frenchTarot: 'TEMPÉRANCE',         frenchSub: 'Sagittarius · Modus',   motif: 'rift',     esotericIcon: 'sign-sagittarius',  cnBranch: '寅', cnStation: '娵訾', cnXiu: '室 壁',    cnHexName: '地天泰',   cnHexPhase: '三阳开泰 · 寅宫', cnHexBits: [1,1,1,0,0,0], initDeg: -135 },
  { id: 'XVII',  numeral: 'XVII',  title: '星星 · 水瓶',     frenchTarot: "L'ÉTOILE",           frenchSub: 'Aquarius · Stella',     motif: 'star',     esotericIcon: 'sign-aquarius',     cnBranch: '卯', cnStation: '降娄', cnXiu: '奎 娄',    cnHexName: '雷天大壮', cnHexPhase: '四阳贞壮 · 卯宫', cnHexBits: [1,1,1,1,0,0], initDeg: 195 },
  { id: 'XVIII', numeral: 'XVIII', title: '月亮 · 双鱼',     frenchTarot: 'LA LUNE',            frenchSub: 'Pisces · Nox',          motif: 'moon',     esotericIcon: 'sign-pisces',       cnBranch: '辰', cnStation: '大梁', cnXiu: '胃 昴 毕', cnHexName: '泽天夬',   cnHexPhase: '五阳决阴 · 辰宫', cnHexBits: [1,1,1,1,1,0], initDeg: 165 },
  { id: 'I',     numeral: 'I',     title: '魔术师 · 水星',   frenchTarot: 'LE BATELEUR',        frenchSub: 'Mercurius · Initium',   motif: 'magician', esotericIcon: 'planet-mercury',    cnBranch: '巳', cnStation: '实沈', cnXiu: '觜 参',    cnHexName: '乾为天',   cnHexPhase: '六阳纯乾 · 巳宫', cnHexBits: [1,1,1,1,1,1], initDeg: 135 },
];

export function findSpecByBranch(branchChar) {
  return RING5_CARD_SPECS.find((s) => s.cnBranch === branchChar) || RING5_CARD_SPECS[0];
}

function getGlobalStarData() {
  /* eslint-disable no-undef */
  const t22 = typeof window !== 'undefined' && window.SNC_TAROT_22_DATA ? window.SNC_TAROT_22_DATA : null;
  return {
    cnStars: typeof S7_CN_STARS !== 'undefined' ? S7_CN_STARS : (globalThis.S7_CN_STARS || null),
    westStars: typeof S7_WEST_STARS !== 'undefined' ? S7_WEST_STARS : (globalThis.S7_WEST_STARS || null),
    esoteric: typeof S7_ESOTERIC_PATHS !== 'undefined' ? S7_ESOTERIC_PATHS : (globalThis.S7_ESOTERIC_PATHS || null),
    geminiSvgs: typeof GEMINI_VERIFIED_SVGS !== 'undefined' ? GEMINI_VERIFIED_SVGS : (globalThis.GEMINI_VERIFIED_SVGS || null),
    arcanaSvgs: (t22 && t22.NEW_ARCANA_SVGS) ? t22.NEW_ARCANA_SVGS : null,
  };
  /* eslint-enable no-undef */
}

const _svgImageCache = new Map();

function loadTarotSvgImage(cardId, svgStr, onReady) {
  if (!svgStr || typeof Image === 'undefined' || typeof Blob === 'undefined') return null;
  const cached = _svgImageCache.get(cardId);
  if (cached) {
    if (cached.ready) return cached.img;
    if (onReady) cached.callbacks.push(onReady);
    return null;
  }
  const entry = { ready: false, img: null, callbacks: onReady ? [onReady] : [] };
  _svgImageCache.set(cardId, entry);
  try {
    const cleanSvg = svgStr.includes('xmlns=')
      ? svgStr
      : svgStr.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
    const blob = new Blob([cleanSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      entry.ready = true;
      entry.img = img;
      URL.revokeObjectURL(url);
      const cbs = entry.callbacks.splice(0, entry.callbacks.length);
      cbs.forEach((cb) => { try { cb(img); } catch (_) {} });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      entry.callbacks.length = 0;
    };
    img.src = url;
  } catch (_) {}
  return null;
}

function drawFallbackTarotMotif(ctx, motif, cx, cy, size, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.8, size * 0.016);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.88;
  const r = size * 0.28;
  if (motif === 'moon') {
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.9, 0.2 * Math.PI, 1.8 * Math.PI); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + r * 0.35, cy, r * 0.65, 0.25 * Math.PI, 1.75 * Math.PI); ctx.stroke();
  } else if (motif === 'star' || motif === 'world') {
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const lr = i % 2 === 0 ? r * 1.35 : r * 0.68;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * lr, cy + Math.sin(a) * lr);
      ctx.stroke();
    }
  } else if (motif === 'wheel' || motif === 'chariot') {
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.95, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * 0.42, cy + Math.sin(a) * r * 0.42);
      ctx.lineTo(cx + Math.cos(a) * r * 0.95, cy + Math.sin(a) * r * 0.95);
      ctx.stroke();
    }
  } else {
    // Classic diamond lantern / hermetic seal
    ctx.beginPath();
    ctx.moveTo(cx, cy - r * 1.25);
    ctx.lineTo(cx + r * 0.78, cy);
    ctx.lineTo(cx, cy + r * 1.25);
    ctx.lineTo(cx - r * 0.78, cy);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.24, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function traceRoundRect(ctx, x, y, rw, rh, rad) {
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + rw - rad, y);
  ctx.quadraticCurveTo(x + rw, y, x + rw, y + rad);
  ctx.lineTo(x + rw, y + rh - rad);
  ctx.quadraticCurveTo(x + rw, y + rh, x + rw - rad, y + rh);
  ctx.lineTo(x + rad, y + rh);
  ctx.quadraticCurveTo(x, y + rh, x, y + rh - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function traceMandorlaPath(ctx, cx, cy, cxOff, Rc) {
  const halfH = Math.sqrt(Math.max(0, Rc * Rc - cxOff * cxOff));
  const aHalf = Math.acos(Math.max(-1, Math.min(1, cxOff / Rc)));
  ctx.beginPath();
  ctx.moveTo(cx, cy - halfH);
  ctx.arc(cx - cxOff, cy, Rc, -aHalf, aHalf, false);
  ctx.arc(cx + cxOff, cy, Rc, Math.PI - aHalf, Math.PI + aHalf, false);
  ctx.closePath();
}

function drawCanvasHexagram(ctx, cx, cy, totalW, totalH, bits, color) {
  ctx.save();
  ctx.fillStyle = color;
  const halfW = totalW * 0.5;
  const gapHalf = totalW * 0.11;
  const barH = Math.max(4.5, totalH * 0.088);
  const tip = barH * 0.72;
  const drawLozenge = (x0, x1, y) => {
    const h2 = barH * 0.5;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x0 + tip, y - h2);
    ctx.lineTo(x1 - tip, y - h2);
    ctx.lineTo(x1, y);
    ctx.lineTo(x1 - tip, y + h2);
    ctx.lineTo(x0 + tip, y + h2);
    ctx.closePath();
    ctx.fill();
  };
  const offsets = [0.50, 0.32, 0.14, -0.14, -0.32, -0.50];
  for (let i = 0; i < 6; i++) {
    const y = cy + offsets[i] * totalH;
    ctx.globalAlpha = bits[i] === 1 ? 0.98 : 0.88;
    if (bits[i] === 1) {
      drawLozenge(cx - halfW, cx + halfW, y);
    } else {
      drawLozenge(cx - halfW, cx - gapHalf, y);
      drawLozenge(cx + gapHalf, cx + halfW, y);
    }
  }
  ctx.restore();
}

function drawProjectedStarMap(ctx, starData, cx, cy, rx, ry, alpha, isChineseStyle, color) {
  if (!starData || !starData.lines) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.globalAlpha = alpha * (isChineseStyle ? 0.92 : 0.68);
  ctx.lineWidth = isChineseStyle ? 2.6 : 1.7;
  for (let i = 0; i < starData.lines.length; i++) {
    const poly = starData.lines[i];
    if (poly.length < 2) continue;
    ctx.beginPath();
    for (let j = 0; j < poly.length; j++) {
      const px = cx + poly[j][0] * rx;
      const py = cy + poly[j][1] * ry;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  const stars = starData.stars || [];
  for (let i = 0; i < stars.length; i++) {
    const [nx, ny, deg] = stars[i];
    const px = cx + nx * rx;
    const py = cy + ny * ry;
    const isBright = deg >= 3 || i === 0;
    const r = isChineseStyle ? (isBright ? 6.2 : (deg >= 2 ? 4.8 : 3.6)) : (isBright ? 4.6 : 3.0);
    ctx.globalAlpha = alpha * (isBright ? 1.0 : 0.90);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
    if (isBright) {
      ctx.globalAlpha = alpha * 0.68;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(px, py, r + 5.0, 0, Math.PI * 2);
      ctx.stroke();
      const sp = r + 11;
      ctx.beginPath();
      ctx.moveTo(px - sp, py); ctx.lineTo(px + sp, py);
      ctx.moveTo(px, py - sp); ctx.lineTo(px, py + sp);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawEsotericIcon(ctx, iconKey, cx, cy, size, alpha, color, esotericMap) {
  const ico = esotericMap && esotericMap[iconKey];
  if (!ico || !ico.d || typeof Path2D === 'undefined') return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.translate(cx, cy);
  const sc = size / 24;
  ctx.scale(sc, sc);
  ctx.translate(-12, -12);
  ctx.fill(new Path2D(ico.d));
  ctx.restore();
}

/**
 * Render Theme 1's iconic astral card composition onto a canvas context.
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} spec - entry from RING5_CARD_SPECS
 * @param {'surface'|'inner'} realm
 * @param {number} w
 * @param {number} h
 * @param {'color'|'emissive'|'bump'} channel
 */
export function renderAstralCardToContext(ctx, spec, realm = 'surface', w = 640, h = 1140, channel = 'color', onAsyncUpdate = null) {
  const isInner = realm === 'inner';
  const isEmissive = channel === 'emissive';
  const isBump = channel === 'bump';
  const s = w / 768; // scale relative to Theme 1's 768×1136 golden proportion
  const { cnStars, westStars, esoteric, geminiSvgs, arcanaSvgs } = getGlobalStarData();

  ctx.save();
  ctx.clearRect(0, 0, w, h);

  // Palette tuned to Obsidian Gold (Day / surface) & Midnight Celestial (Night / inner)
  const strokeCol = isBump ? '#D8D8D8' : (isInner ? '#DCE6F5' : '#E5C785');
  const accentCol = isBump ? '#F0F0F0' : (isInner ? '#B4CCF0' : '#F2D898');
  const mutedCol  = isBump ? '#9A9A9A' : (isInner ? '#90A6C8' : '#C9AA68');
  const starCol   = isBump ? '#FFFFFF' : (isInner ? '#F0F6FF' : '#FFF1C8');

  // 1) Rich dark enamel base plate (only on color channel; emissive & bump stay dark/transparent outside ink)
  if (!isEmissive && !isBump) {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    if (isInner) {
      bg.addColorStop(0, '#0B1120');
      bg.addColorStop(0.5, '#10182C');
      bg.addColorStop(1, '#080C18');
    } else {
      bg.addColorStop(0, '#12101A');
      bg.addColorStop(0.5, '#191522');
      bg.addColorStop(1, '#0C0A12');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle micro-dust stars across the obsidian enamel plate
    for (let i = 0; i < 46; i++) {
      const rx = ((i * 197 + 43) % 97) / 97;
      const ry = ((i * 313 + 71) % 89) / 89;
      ctx.globalAlpha = 0.14 + (i % 4) * 0.06;
      ctx.fillStyle = starCol;
      ctx.beginPath();
      ctx.arc(rx * w, ry * h, (i % 7 === 0 ? 1.8 : 1.0) * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (isBump) {
    ctx.fillStyle = '#505050';
    ctx.fillRect(0, 0, w, h);
  }

  // 2) Double rounded hairline border (exact Theme 1 silhouette)
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = (isBump ? 3.2 : 2.6) * s;
  ctx.globalAlpha = isEmissive ? 0.55 : 0.88;
  traceRoundRect(ctx, 24 * s, 26 * s, w - 48 * s, h - 52 * s, 46 * s);
  ctx.stroke();

  ctx.lineWidth = 1.4 * s;
  ctx.globalAlpha = isEmissive ? 0.30 : 0.52;
  traceRoundRect(ctx, 40 * s, 42 * s, w - 80 * s, h - 84 * s, 34 * s);
  ctx.stroke();

  // 3) Top centered branch / Roman numeral header with flanking hairlines
  const numY = h * 0.102;
  const topText = isInner ? spec.cnBranch : spec.numeral;
  ctx.fillStyle = accentCol;
  ctx.globalAlpha = isEmissive ? 0.85 : 0.98;
  ctx.font = isInner ? `400 ${46 * s}px ${ZH_FONT}` : `500 ${40 * s}px ${EN_ENGRAVED}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(topText, w * 0.5, numY);

  const numW = Math.max(46 * s, ctx.measureText(topText).width * 0.5 + 26 * s);
  ctx.lineWidth = 1.5 * s;
  ctx.globalAlpha = isEmissive ? 0.35 : 0.58;
  ctx.beginPath();
  ctx.moveTo(w * 0.11, numY);
  ctx.lineTo(w * 0.5 - numW, numY);
  ctx.moveTo(w * 0.5 + numW, numY);
  ctx.lineTo(w * 0.89, numY);
  ctx.stroke();

  // 4) Radiating solar rays around the iconic pointed-oval Mandorla window
  const cx = w * 0.50;
  const cy = h * 0.455;
  const cxOff = 0.108 * w;
  const Rc = 0.392 * w;

  ctx.save();
  ctx.beginPath();
  ctx.rect(52 * s, h * 0.145, w - 104 * s, h * 0.625);
  ctx.clip();

  ctx.beginPath();
  ctx.rect(0, 0, w, h);
  const padRc = Rc + 14 * s;
  const aHalf = Math.acos(Math.max(-1, Math.min(1, cxOff / padRc)));
  const topPtY = cy - Math.sqrt(Math.max(0, padRc * padRc - cxOff * cxOff));
  ctx.moveTo(cx, topPtY);
  ctx.arc(cx - cxOff, cy, padRc, -aHalf, aHalf, false);
  ctx.arc(cx + cxOff, cy, padRc, Math.PI - aHalf, Math.PI + aHalf, false);
  ctx.closePath();
  ctx.clip('evenodd');

  const rayCount = isInner ? 36 : 48;
  ctx.strokeStyle = strokeCol;
  for (let i = 0; i < rayCount; i++) {
    const a = (i / rayCount) * Math.PI * 2;
    const isMaj = i % 2 === 0;
    const rLen = isMaj ? w * 0.62 : w * 0.46;
    ctx.lineWidth = (isMaj ? 1.4 : 0.9) * s;
    ctx.globalAlpha = (isEmissive ? 0.18 : 0.36) * (isMaj ? 1 : 0.62);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (w * 0.18), cy + Math.sin(a) * (w * 0.18));
    ctx.lineTo(cx + Math.cos(a) * rLen, cy + Math.sin(a) * rLen);
    ctx.stroke();
  }
  ctx.restore();

  // 5) Mandorla Window Interior (luminous astral nebula + star chart + hexagram/esoteric glyph)
  ctx.save();
  traceMandorlaPath(ctx, cx, cy, cxOff, Rc);
  if (!isEmissive && !isBump) {
    const wg = ctx.createRadialGradient(cx, cy - h * 0.08, 12 * s, cx, cy, Rc * 1.15);
    if (isInner) {
      wg.addColorStop(0, '#223154');
      wg.addColorStop(0.55, '#121B33');
      wg.addColorStop(1, '#070B16');
    } else {
      wg.addColorStop(0, '#2D273A');
      wg.addColorStop(0.55, '#181422');
      wg.addColorStop(1, '#09070F');
    }
    ctx.fillStyle = wg;
    ctx.fill();
  }
  ctx.clip();

  // Celestial fine crosshair & circles inside mandorla
  ctx.strokeStyle = strokeCol;
  ctx.globalAlpha = isEmissive ? 0.22 : 0.34;
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.arc(cx, h * 0.375, 138 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([5 * s, 8 * s]);
  ctx.globalAlpha = isEmissive ? 0.16 : 0.24;
  ctx.beginPath();
  ctx.arc(cx, h * 0.375, 96 * s, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (isInner) {
    // Night: Real Song-dynasty 28-mansion star map (upper) + 6-line Bigua hexagram (lower)
    if (cnStars && cnStars[spec.id]) {
      drawProjectedStarMap(ctx, cnStars[spec.id], cx, h * 0.375, 114 * s, 114 * s, isEmissive ? 0.92 : 1.0, true, starCol);
    }
    // Star divider
    const divY = h * 0.515;
    ctx.strokeStyle = strokeCol;
    ctx.fillStyle = accentCol;
    ctx.globalAlpha = isEmissive ? 0.45 : 0.62;
    ctx.lineWidth = 1.3 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 110 * s, divY); ctx.lineTo(cx - 14 * s, divY);
    ctx.moveTo(cx + 14 * s, divY); ctx.lineTo(cx + 110 * s, divY);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, divY - 6 * s); ctx.lineTo(cx + 6 * s, divY);
    ctx.lineTo(cx, divY + 6 * s); ctx.lineTo(cx - 6 * s, divY);
    ctx.closePath(); ctx.fill();

    drawCanvasHexagram(ctx, cx, h * 0.608, 152 * s, 108 * s, spec.cnHexBits, accentCol);
  } else {
    // Day: Western constellation star chart (background) + Theme 1 Tarot SVG artwork (or geometric motif) + esoteric glyph
    if (westStars && westStars[spec.id]) {
      drawProjectedStarMap(ctx, westStars[spec.id], cx, h * 0.405, 134 * s, 146 * s, isEmissive ? 0.42 : 0.56, false, starCol);
    }
    const rawSvg = (geminiSvgs && geminiSvgs[spec.id]) || (arcanaSvgs && arcanaSvgs[spec.id]) || '';
    const svgImg = rawSvg ? loadTarotSvgImage(spec.id, rawSvg, () => {
      const c = ctx.canvas;
      if (!c) return;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.scale(c.width / w, c.height / h);
      renderAstralCardToContext(ctx, spec, realm, w, h, channel, null);
      ctx.restore();
      if (typeof onAsyncUpdate === 'function') onAsyncUpdate();
    }) : null;
    if (svgImg) {
      const iw = svgImg.naturalWidth || 240;
      const ih = svgImg.naturalHeight || 340;
      const maxW = 248 * s;
      const maxH = 310 * s;
      const sc = Math.min(maxW / iw, maxH / ih);
      const dw = iw * sc;
      const dh = ih * sc;
      const off = document.createElement('canvas');
      off.width = Math.max(1, Math.ceil(dw));
      off.height = Math.max(1, Math.ceil(dh));
      const octx = off.getContext('2d');
      octx.drawImage(svgImg, 0, 0, off.width, off.height);
      octx.globalCompositeOperation = 'source-in';
      octx.fillStyle = accentCol;
      octx.fillRect(0, 0, off.width, off.height);
      ctx.save();
      ctx.globalAlpha = isEmissive ? 0.88 : 0.96;
      ctx.drawImage(off, cx - dw * 0.5, h * 0.415 - dh * 0.5, dw, dh);
      ctx.restore();
    } else {
      drawFallbackTarotMotif(ctx, spec.motif, cx, h * 0.415, 220 * s, accentCol);
    }
    const divY = h * 0.575;
    ctx.strokeStyle = strokeCol;
    ctx.globalAlpha = isEmissive ? 0.35 : 0.48;
    ctx.lineWidth = 1.2 * s;
    ctx.beginPath();
    ctx.moveTo(cx - 88 * s, divY); ctx.lineTo(cx - 24 * s, divY);
    ctx.moveTo(cx + 24 * s, divY); ctx.lineTo(cx + 88 * s, divY);
    ctx.stroke();
    drawEsotericIcon(ctx, spec.esotericIcon, cx, h * 0.625, 68 * s, isEmissive ? 0.90 : 0.98, accentCol, esoteric);
  }
  ctx.restore();

  // Crisp double-stroked Mandorla rim
  ctx.strokeStyle = accentCol;
  ctx.lineWidth = 2.6 * s;
  ctx.globalAlpha = isEmissive ? 0.72 : 0.92;
  traceMandorlaPath(ctx, cx, cy, cxOff, Rc);
  ctx.stroke();
  ctx.lineWidth = 1.0 * s;
  ctx.globalAlpha = isEmissive ? 0.35 : 0.50;
  traceMandorlaPath(ctx, cx, cy, cxOff, Rc + 8 * s);
  ctx.stroke();

  // 6) Bottom 3-line inscription (exact Theme 1 golden rhythm)
  const sepY = h * 0.778;
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 1.3 * s;
  ctx.globalAlpha = isEmissive ? 0.35 : 0.50;
  ctx.beginPath();
  ctx.moveTo(w * 0.14, sepY);
  ctx.lineTo(w * 0.86, sepY);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (isInner) {
    ctx.fillStyle = mutedCol;
    ctx.globalAlpha = isEmissive ? 0.55 : 0.88;
    ctx.font = `400 ${25 * s}px ${ZH_FONT}`;
    ctx.fillText(`${spec.cnStation}  ·  ${spec.cnXiu}`, w * 0.5, h * 0.822);

    ctx.fillStyle = accentCol;
    ctx.globalAlpha = isEmissive ? 0.92 : 0.99;
    const hexFs = spec.cnHexName.length >= 4 ? 52 : 56;
    ctx.font = `400 ${hexFs * s}px ${ZH_FONT}`;
    ctx.fillText(spec.cnHexName, w * 0.5, h * 0.880);

    ctx.fillStyle = mutedCol;
    ctx.globalAlpha = isEmissive ? 0.45 : 0.80;
    ctx.font = `400 ${22 * s}px ${ZH_FONT}`;
    ctx.fillText(spec.cnHexPhase, w * 0.5, h * 0.930);
  } else {
    ctx.fillStyle = mutedCol;
    ctx.globalAlpha = isEmissive ? 0.55 : 0.88;
    ctx.font = `500 ${21 * s}px ${EN_ENGRAVED}`;
    ctx.fillText(spec.frenchTarot.split('').join('\u2009'), w * 0.5, h * 0.822);

    ctx.fillStyle = accentCol;
    ctx.globalAlpha = isEmissive ? 0.92 : 0.99;
    const titleFs = spec.title.length >= 7 ? 42 : (spec.title.length >= 6 ? 46 : 50);
    ctx.font = `400 ${titleFs * s}px ${ZH_FONT}`;
    ctx.fillText(spec.title, w * 0.5, h * 0.880);

    ctx.fillStyle = mutedCol;
    ctx.globalAlpha = isEmissive ? 0.45 : 0.80;
    ctx.font = `italic 400 ${25 * s}px ${EN_SERIF}`;
    ctx.fillText(spec.frenchSub, w * 0.5, h * 0.930);
  }

  ctx.restore();
}

export function renderAstralCardCompositeCanvas(spec, realm = 'surface', w = 768, h = 1136) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  renderAstralCardToContext(ctx, spec, realm, w, h, 'color');
  return c;
}
