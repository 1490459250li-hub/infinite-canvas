import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createAstralEnvPass } from '../../shared/astral-env-shader.js';
import { createObsidianVaultAtlas } from './obsidian-vault-atlas.js';
import { HdrCrossGlarePass } from './hdr-cross-glare-shader.js';
import { SelectiveBloomPass } from './selective-bloom-pass.js';
import {
  createCrystalOpticsUniforms,
  applyCrystalOpticsToShader,
  syncCrystalOpticsPreset,
} from './tiangong-crystal-shader.js';
import {
  loadV4CrystalAsset,
  createMineralCubeEnv,
  createV4CrystalRig,
} from './tiangong-v4-crystal.js';
import {
  parseShardsGLBBytes,
  createFloatingShardsField,
} from './tiangong-floating-shards.js';
import {
  createCardGlassMaterial,
  syncCardGlassUniforms,
} from './tiangong-card-glass-shader.js';
import { DIAL_UV_BANDS, createThreeDialTextures } from './dial-textures.js';
import { DECK_IDS, ORACLE_DECKS, createDeckThreeTextures, drawOracleCard, createMechanicalCardBackTexture } from './oracle-decks.js';
import {
  MASTERPIECE_GALLERY,
  SIDE_MASTERPIECES,
  buildParchmentSketchFromCanvas,
  buildMasterpieceDepthCanvas,
  createProceduralMasterpieceCanvas,
  cropImageToUnifiedFrame,
  createMasterpieceGalleryPack,
  createSideMasterpiecePack
} from './living-painting.js';

const PHI = 1.618033988749895;
const TWO_PI = Math.PI * 2;
const DECK_SLOT_COUNT = 12;

const PORTAL_FORMATIONS = [
  {
    name: '黄金沙龙',
    poses: [
      { pos: [-2.02, 0.04, -0.22], rot: [0,  0.24, 0], scale: 1.00 },
      { pos: [ 0.00, 0.10,  0.22], rot: [0,  0.00, 0], scale: 1.00 },
      { pos: [ 2.08, 0.02, -0.20], rot: [0, -0.22, 0], scale: 1.00 },
    ],
  },
  {
    name: '景深叠影',
    poses: [
      { pos: [-1.58, -0.06,  0.24], rot: [0,  0.17, -0.02], scale: 0.92 },
      { pos: [ 0.00,  0.16, -0.52], rot: [0,  0.03,  0.00], scale: 1.00 },
      { pos: [ 1.66, -0.12,  0.64], rot: [0, -0.17,  0.02], scale: 0.90 },
    ],
  },
  {
    name: '画廊扇屏',
    poses: [
      { pos: [-2.42, 0.08,  0.12], rot: [0,  0.11, 0], scale: 0.95 },
      { pos: [ 0.00, 0.06, -0.12], rot: [0,  0.00, 0], scale: 1.00 },
      { pos: [ 2.48, 0.08,  0.12], rot: [0, -0.11, 0], scale: 0.95 },
    ],
  },
  {
    name: '焦点巡礼',
    dynamicSpotlight: true,
  },
  {
    name: '黄道阶梯',
    poses: [
      { pos: [-1.64, -0.24,  0.48], rot: [0,  0.17, 0], scale: 0.96 },
      { pos: [ 0.02,  0.06,  0.02], rot: [0,  0.00, 0], scale: 0.98 },
      { pos: [ 1.70,  0.32, -0.46], rot: [0, -0.17, 0], scale: 0.96 },
    ],
  },
];

function getPortalSpotlightPose(frameIdx, spotIdx) {
  if (frameIdx === spotIdx) {
    return { pos: [0, 0.14, 0.72], rot: [0, 0, 0], scale: 1.05 };
  }
  const others = [0, 1, 2].filter((i) => i !== spotIdx);
  const isLeft = frameIdx === others[0];
  return {
    pos: [isLeft ? -1.86 : 1.86, isLeft ? 0.02 : 0.08, isLeft ? -0.54 : -0.86],
    rot: [0, isLeft ? 0.24 : -0.24, 0],
    scale: 0.84,
  };
}

// Exact zero-overlap 8x8 harmonious square dissection (1*4x4 + 2*3x3 + 4*2x2 + 14*1x1 = 64; 21 tiles/face * 6 = 126)
const GOLDEN_SQUARE_TILES = (() => {
  const placed = [
    [0, 0, 4], [4, 0, 3], [0, 4, 3],
    [4, 3, 2], [6, 3, 2], [3, 5, 2], [5, 5, 2],
  ];
  const grid = Array.from({ length: 8 }, () => new Uint8Array(8));
  for (const [x, y, s] of placed) {
    for (let dy = 0; dy < s; dy++) {
      for (let dx = 0; dx < s; dx++) {
        if (grid[y + dy][x + dx]) throw new Error(`GOLDEN_SQUARE_TILES overlap at ${x + dx},${y + dy}`);
        grid[y + dy][x + dx] = 1;
      }
    }
  }
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      if (!grid[y][x]) placed.push([x, y, 1]);
    }
  }
  return placed;
})();

function attachCrystalEdgeMask(rawGeo) {
  const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
  g.computeVertexNormals();
  const posArr = g.attributes.position.array;
  const normArr = g.attributes.normal.array;
  const nv = g.attributes.position.count;
  const ntris = Math.floor(nv / 3);
  const vKey = (i) => {
    const o = i * 3;
    return `${Math.round(posArr[o] * 2000)}_${Math.round(posArr[o + 1] * 2000)}_${Math.round(posArr[o + 2] * 2000)}`;
  };
  const eKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const edgeMap = new Map();
  const triKeys = new Array(ntris);
  for (let t = 0; t < ntris; t++) {
    const b = t * 3;
    const k0 = vKey(b), k1 = vKey(b + 1), k2 = vKey(b + 2);
    triKeys[t] = [eKey(k1, k2), eKey(k2, k0), eKey(k0, k1)];
    const no = b * 3;
    const nVec = [normArr[no], normArr[no + 1], normArr[no + 2]];
    for (const ek of triKeys[t]) {
      let arr = edgeMap.get(ek);
      if (!arr) { arr = []; edgeMap.set(ek, arr); }
      arr.push(nVec);
    }
  }
  const isSharp = (ek, nx, ny, nz) => {
    const list = edgeMap.get(ek);
    if (!list || list.length < 2) return true;
    let same = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (nx * m[0] + ny * m[1] + nz * m[2] > 0.94) {
        same++;
        if (same >= 2) return false;
      }
    }
    return true;
  };
  const edgeMask = new Float32Array(nv * 3);
  for (let t = 0; t < ntris; t++) {
    const b = t * 3;
    const no = b * 3;
    const nx = normArr[no], ny = normArr[no + 1], nz = normArr[no + 2];
    const [e0, e1, e2] = triKeys[t];
    const s0 = isSharp(e0, nx, ny, nz) ? 0.0 : 1.0;
    const s1 = isSharp(e1, nx, ny, nz) ? 0.0 : 1.0;
    const s2 = isSharp(e2, nx, ny, nz) ? 0.0 : 1.0;
    const o0 = b * 3, o1 = (b + 1) * 3, o2 = (b + 2) * 3;
    edgeMask[o0] = 1; edgeMask[o0 + 1] = s1; edgeMask[o0 + 2] = s2;
    edgeMask[o1] = s0; edgeMask[o1 + 1] = 1; edgeMask[o1 + 2] = s2;
    edgeMask[o2] = s0; edgeMask[o2 + 1] = s1; edgeMask[o2 + 2] = 1;
  }
  g.setAttribute('aEdgeMask', new THREE.BufferAttribute(edgeMask, 3));
  return g;
}
const CHANNELS = [
  {
    id: '01',
    key: 'seals',
    title: '天枢双晶',
    latin: 'Crystallum Armillare',
    desc: '紫萤 · 熔曜 · 碎愈',
    deckId: null,
    actionLabel: '启晶示象',
    actionSub: 'Resonare',
  },
  {
    id: '02',
    key: 'bigua',
    title: '十二辟卦',
    latin: 'Duodecim Hexagrammata',
    desc: '玉简 · 抽签 · 定气韵',
    deckId: 'deck_bigua',
    actionLabel: '抽一卦定气',
    actionSub: 'Tirer',
  },
  {
    id: '03',
    key: 'xingguan',
    title: '星官机枢匣',
    latin: 'Arca Siderum Crystallina',
    desc: '水晶 · 切分 · 情绪解压',
    deckId: 'deck_xingguan',
    actionLabel: '切换律动',
    actionSub: 'Resonare',
  },
  {
    id: '04',
    key: 'qimen',
    title: '奇门玄鉴',
    latin: 'Speculum Octo Portarum',
    desc: '八角 · 司南 · 定格局',
    deckId: 'deck_qimen',
    actionLabel: '拨针定格局',
    actionSub: 'Orientare',
  },
  {
    id: '05',
    key: 'ephemeris',
    title: '浑天星历',
    latin: 'Ephemeris Caelestis',
    desc: '五层 · 节气 · 周天',
    deckId: null,
    actionLabel: '校准时辰',
    actionSub: 'Calibrare',
  },
  {
    id: '06',
    key: 'canvas',
    title: '无限画布',
    latin: 'Tabula Infinita',
    desc: '活画 · 视窗 · 无限界',
    deckId: null,
    actionLabel: '穿画入画布',
    actionSub: 'Entrer',
  },
];

function easeInOutQuart(t) {
  return t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2;
}
function easeOutExpo(t) {
  return t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
}
function easeOutBackSoft(t) {
  const c1 = 1.15;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * 程序化截角八面体几何工具
 */
function createTruncatedOctahedronGeometry(radius = 0.34) {
  const rawVerts = [];
  const base = [0, 1, 2];
  const perms = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
  const seen = new Set();
  for (const p of perms) {
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const x = base[p[0]] * sx, y = base[p[1]] * sy, z = base[p[2]] * sz;
      const k = `${x},${y},${z}`;
      if (!seen.has(k)) { seen.add(k); rawVerts.push(new THREE.Vector3(x, y, z)); }
    }
  }
  const scale = radius / Math.sqrt(5);
  const verts = rawVerts.map((v) => v.clone().multiplyScalar(scale));
  const planes = [
    { n: new THREE.Vector3(1,0,0), d: 2 }, { n: new THREE.Vector3(-1,0,0), d: 2 },
    { n: new THREE.Vector3(0,1,0), d: 2 }, { n: new THREE.Vector3(0,-1,0), d: 2 },
    { n: new THREE.Vector3(0,0,1), d: 2 }, { n: new THREE.Vector3(0,0,-1), d: 2 },
    { n: new THREE.Vector3(1,1,1), d: 3 }, { n: new THREE.Vector3(1,1,-1), d: 3 },
    { n: new THREE.Vector3(1,-1,1), d: 3 }, { n: new THREE.Vector3(1,-1,-1), d: 3 },
    { n: new THREE.Vector3(-1,1,1), d: 3 }, { n: new THREE.Vector3(-1,1,-1), d: 3 },
    { n: new THREE.Vector3(-1,-1,1), d: 3 }, { n: new THREE.Vector3(-1,-1,-1), d: 3 },
  ];
  const pos = [], norm = [], uv = [];
  for (const pl of planes) {
    const fv = [];
    for (let i = 0; i < rawVerts.length; i++) {
      if (Math.abs(rawVerts[i].dot(pl.n) - pl.d) < 1e-4) fv.push(verts[i]);
    }
    if (fv.length < 3) continue;
    const n = pl.n.clone().normalize();
    const c = new THREE.Vector3();
    fv.forEach((v) => c.add(v)); c.divideScalar(fv.length);
    const up = Math.abs(n.y) > 0.9 ? new THREE.Vector3(1,0,0) : new THREE.Vector3(0,1,0);
    const u = new THREE.Vector3().crossVectors(up, n).normalize();
    const v = new THREE.Vector3().crossVectors(n, u).normalize();
    fv.sort((a, b) => Math.atan2(a.clone().sub(c).dot(v), a.clone().sub(c).dot(u)) -
                      Math.atan2(b.clone().sub(c).dot(v), b.clone().sub(c).dot(u)));
    if (fv[1].clone().sub(fv[0]).cross(fv[2].clone().sub(fv[0])).dot(n) < 0) fv.reverse();
    for (let i = 1; i < fv.length - 1; i++) {
      for (const p of [fv[0], fv[i], fv[i + 1]]) {
        pos.push(p.x, p.y, p.z); norm.push(n.x, n.y, n.z);
        const rel = p.clone().sub(c);
        uv.push(0.5 + rel.dot(u) / (radius * 2), 0.5 + rel.dot(v) / (radius * 2));
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}


const DEG2RAD = Math.PI / 180;


// ============================================================================
// v17 频道 03 十二时辰实时天光预设（与 XINGGUAN_CARDS 1:1 映射，实时驱动 3D 主灯角度与色温）
// ============================================================================
const SHICHEN_LIGHTING = [
  { idx: 0,  hour: '23:00–01:00', kelvin: '8400K · 子夜蓝调',   keyPos: [-6, 8, -10],  keyColor: '#7ea8e8', keyInt: 1.55, rimColor: '#98bef2', centerColor: '#6f96d8', exposure: 0.94, skyTint: '#162848' },
  { idx: 1,  hour: '01:00–03:00', kelvin: '7800K · 寒夜清霜',   keyPos: [-9, 7, -6],   keyColor: '#92b6e6', keyInt: 1.62, rimColor: '#b5ceee', centerColor: '#8cb0df', exposure: 0.96, skyTint: '#1a2d4a' },
  { idx: 2,  hour: '03:00–05:00', kelvin: '6800K · 破晓青白',   keyPos: [-12, 5, 2],   keyColor: '#a8cbe8', keyInt: 1.78, rimColor: '#c2d8ea', centerColor: '#9abfd4', exposure: 1.00, skyTint: '#233b4e' },
  { idx: 3,  hour: '05:00–07:00', kelvin: '2950K · 卯时日出',   keyPos: [-13, 3.8, 7], keyColor: '#ffad72', keyInt: 2.38, rimColor: '#7ca2d8', centerColor: '#f29a58', exposure: 1.08, skyTint: '#4f2f28' },
  { idx: 4,  hour: '07:00–09:00', kelvin: '4800K · 辰时清朗',   keyPos: [-9, 9.5, 9],  keyColor: '#fff1d9', keyInt: 2.25, rimColor: '#b8d2ef', centerColor: '#e9cc95', exposure: 1.09, skyTint: '#2b445e' },
  { idx: 5,  hour: '09:00–11:00', kelvin: '5400K · 巳时明媚',   keyPos: [-4, 13, 10],  keyColor: '#fffaf0', keyInt: 2.32, rimColor: '#d9c292', centerColor: '#efd69f', exposure: 1.11, skyTint: '#2a4666' },
  { idx: 6,  hour: '11:00–13:00', kelvin: '6000K · 正午纯阳',   keyPos: [0.5, 16, 6],  keyColor: '#ffffff', keyInt: 2.55, rimColor: '#d2dfef', centerColor: '#f4e3b8', exposure: 1.14, skyTint: '#223e60' },
  { idx: 7,  hour: '13:00–15:00', kelvin: '5200K · 午后斜切',   keyPos: [6, 13.5, 8],  keyColor: '#fff4df', keyInt: 2.32, rimColor: '#d9bb80', centerColor: '#eccb8a', exposure: 1.10, skyTint: '#30435a' },
  { idx: 8,  hour: '15:00–17:00', kelvin: '4200K · 申时冷金',   keyPos: [11, 8.5, 9],  keyColor: '#ffe0b4', keyInt: 2.28, rimColor: '#9ebce2', centerColor: '#e8b976', exposure: 1.08, skyTint: '#3e3946' },
  { idx: 9,  hour: '17:00–19:00', kelvin: '3100K · 酉时黄金',   keyPos: [13, 4.2, 7],  keyColor: '#ffb774', keyInt: 2.42, rimColor: '#8baad8', centerColor: '#f0a25e', exposure: 1.10, skyTint: '#52342c' },
  { idx: 10, hour: '19:00–21:00', kelvin: '3600K · 戌时薄暮',   keyPos: [11, 5.5, -3], keyColor: '#d6a488', keyInt: 1.85, rimColor: '#7f9fd0', centerColor: '#d89b6a', exposure: 1.00, skyTint: '#2c273b' },
  { idx: 11, hour: '21:00–23:00', kelvin: '7200K · 亥时星夜',   keyPos: [5, 9, -9],    keyColor: '#8cb2e4', keyInt: 1.65, rimColor: '#a6c2e8', centerColor: '#7ea2d6', exposure: 0.96, skyTint: '#14223a' },
];

/**
 * 频道 03 黑曜星官机枢匣：1024×1024 精密微电路 / 机械凹槽凹凸 + 粗糙度贴图
 * 专吃近距贴面点光源的掠射高光，让黑曜基底与金属微块拥有视频级毫米雕琢感
 */
function createVaultMicroGreebleMaps() {
  const size = 1024;
  const cBmp = document.createElement('canvas'); cBmp.width = size; cBmp.height = size;
  const cRgh = document.createElement('canvas'); cRgh.width = size; cRgh.height = size;
  const bCtx = cBmp.getContext('2d');
  const rCtx = cRgh.getContext('2d');

  bCtx.fillStyle = '#808080'; bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#929292'; rCtx.fillRect(0, 0, size, size);

  let seed = 91873;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // 递归四叉树剖分刻槽（模仿建筑微结构散热槽与正交嵌板）
  const subdiv = (x, y, w, h, depth) => {
    if (depth >= 4 || (depth >= 2 && rnd() < 0.28)) {
      const pad = 4;
      const bw = Math.max(4, w - pad * 2), bh = Math.max(4, h - pad * 2);
      const isGlossy = rnd() < 0.42;
      const elev = Math.round(95 + rnd() * 130);
      bCtx.fillStyle = `rgb(${elev},${elev},${elev})`;
      bCtx.fillRect(x + pad, y + pad, bw, bh);
      // 深色切槽阴影边界
      bCtx.strokeStyle = '#181818';
      bCtx.lineWidth = 2.2;
      bCtx.strokeRect(x + pad, y + pad, bw, bh);
      // 高亮倒角内边
      bCtx.strokeStyle = '#dcdcdc';
      bCtx.lineWidth = 1.0;
      bCtx.strokeRect(x + pad + 2, y + pad + 2, Math.max(1, bw - 4), Math.max(1, bh - 4));

      // 哑光黑曜 vs 高抛光铬银微面粗糙度对比
      rCtx.fillStyle = isGlossy ? '#222222' : '#b8b8b8';
      rCtx.fillRect(x + pad, y + pad, bw, bh);
      rCtx.strokeStyle = '#101010';
      rCtx.lineWidth = 1.5;
      rCtx.strokeRect(x + pad, y + pad, bw, bh);

      // 细密平行散热微鳍
      if (bw > 28 && bh > 28 && rnd() < 0.45) {
        const horiz = rnd() < 0.5;
        bCtx.strokeStyle = '#303030'; bCtx.lineWidth = 1.4;
        const step = 6;
        if (horiz) {
          for (let yy = y + pad + 6; yy < y + h - pad - 4; yy += step) {
            bCtx.beginPath(); bCtx.moveTo(x + pad + 4, yy); bCtx.lineTo(x + w - pad - 4, yy); bCtx.stroke();
          }
        } else {
          for (let xx = x + pad + 6; xx < x + w - pad - 4; xx += step) {
            bCtx.beginPath(); bCtx.moveTo(xx, y + pad + 4); bCtx.lineTo(xx, y + h - pad - 4); bCtx.stroke();
          }
        }
      }
      return;
    }
    const splitX = x + w * (0.36 + rnd() * 0.28);
    const splitY = y + h * (0.36 + rnd() * 0.28);
    subdiv(x, y, splitX - x, splitY - y, depth + 1);
    subdiv(splitX, y, x + w - splitX, splitY - y, depth + 1);
    subdiv(x, splitY, splitX - x, y + h - splitY, depth + 1);
    subdiv(splitX, splitY, x + w - splitX, y + h - splitY, depth + 1);
  };
  subdiv(0, 0, size, size, 0);

  const bumpMap = new THREE.CanvasTexture(cBmp);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(cRgh);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;
  return { bumpMap, roughnessMap };
}

/**
 * 频道 04 考据级专业奇门罗盘：1024×1024 精工五层同心盘面（零重叠、零杂框！）
 * 严格遵循传统罗经「坐北朝南、上南下北、左东右西」规范：
 *   - 第一层（中央天池 0..0.22R）：深邃凹池 + 垂直朱砂海底子午线 + 正北(子)端双红校准点
 *   - 第二层（构图微铭 0.22..0.37R）：洁净八门构图短签（彻底移除旧版重叠交错方框！）
 *   - 第三层（后天九宫八门 0.37..0.64R）：景/死/惊/开/休/生/伤/杜 + 离九至坎一 + 三爻 + 吉凶微印
 *   - 第四层（地盘正针二十四山 0.64..0.81R）：完整顺时针 壬子癸·丑艮寅·甲卯乙·辰巽巳·丙午丁·未坤申·庚酉辛·戌乾亥
 *   - 第五层（周天360°精密分度 0.81..0.96R）：按标准方位角标注 0°(子北) / 90°(卯东) / 180°(午南) / 270°(酉西)
 */
function createQimenCompassDialTexture(isInner = false, anisotropy = 8) {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5, cy = size * 0.5, R = size * 0.475;

  // 深色盘底（表界冷墨石漆盘 / 裏界深黑曜盘）
  const bg = ctx.createRadialGradient(cx, cy, R * 0.04, cx, cy, R);
  if (isInner) {
    bg.addColorStop(0, '#060910');
    bg.addColorStop(0.24, '#090E18');
    bg.addColorStop(0.68, '#0F1624');
    bg.addColorStop(1, '#070A10');
  } else {
    bg.addColorStop(0, '#10141D');
    bg.addColorStop(0.24, '#181D27');
    bg.addColorStop(0.68, '#131720');
    bg.addColorStop(1, '#0B0E14');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const ink    = isInner ? '#E6EEF9' : '#F3E7CC';
  const bronze = isInner ? '#9EC0E8' : '#D9B568';
  const hair   = isInner ? 'rgba(158,192,232,0.32)' : 'rgba(217,181,104,0.34)';
  const subTxt = isInner ? 'rgba(212,226,246,0.78)' : 'rgba(236,216,172,0.82)';
  const cinn   = '#D44234';

  // --- 同心五层标准界环 ---
  for (const [rr, lw, col] of [
    [0.965, 2.8, bronze], [0.925, 1.0, hair], [0.815, 2.2, bronze],
    [0.645, 2.2, bronze], [0.375, 2.0, bronze], [0.220, 2.4, bronze], [0.205, 1.0, hair],
  ]) {
    ctx.strokeStyle = col; ctx.lineWidth = lw;
    ctx.beginPath(); ctx.arc(cx, cy, R * rr, 0, TWO_PI); ctx.stroke();
  }

  // --- 第一层：专业罗盘中央天池（深凹底 + 朱砂海底子午线 + 北端/子位双红校准点）---
  const poolR = R * 0.202;
  const poolBg = ctx.createRadialGradient(cx, cy, poolR * 0.1, cx, cy, poolR);
  poolBg.addColorStop(0, isInner ? '#04070C' : '#0B0E14');
  poolBg.addColorStop(1, isInner ? '#0B1220' : '#141923');
  ctx.fillStyle = poolBg;
  ctx.beginPath(); ctx.arc(cx, cy, poolR, 0, TWO_PI); ctx.fill();

  // 朱砂海底线（垂直贯通正南午↑ 与 正北子↓）
  ctx.strokeStyle = cinn;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(cx, cy - poolR * 0.88);
  ctx.lineTo(cx, cy + poolR * 0.88);
  ctx.stroke();

  // 南端（上方 12点·午）极小朱砂箭尖
  ctx.fillStyle = cinn;
  ctx.beginPath();
  ctx.moveTo(cx, cy - poolR * 0.92);
  ctx.lineTo(cx - 5.5, cy - poolR * 0.74);
  ctx.lineTo(cx + 5.5, cy - poolR * 0.74);
  ctx.closePath();
  ctx.fill();

  // 北端（下方 6点·子）传统罗盘「海底双红点」（磁针带孔/叉尾须夹压此双红点校准子午！）
  for (const sx of [-1, 1]) {
    ctx.fillStyle = cinn;
    ctx.beginPath();
    ctx.arc(cx + sx * 11, cy + poolR * 0.66, 4.4, 0, TWO_PI);
    ctx.fill();
  }
  // 天池极淡东西准线
  ctx.strokeStyle = 'rgba(217,181,104,0.22)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - poolR * 0.68, cy);
  ctx.lineTo(cx + poolR * 0.68, cy);
  ctx.stroke();

  // --- 第五层：周天 360° 精密分度（按罗盘真方位：正北子=0°在6点、正东卯=90°在9点、正南午=180°在12点、正西酉=270°在3点）---
  for (let d = 0; d < 360; d += 1) {
    // screenDeg: 0° = 12点(正南), 顺时针增加; 标准罗盘度数 trueDeg = (screenDeg + 180) % 360
    const screenDeg = (d + 180) % 360;
    const rad = ((screenDeg - 90) * Math.PI) / 180;
    const is45 = d % 45 === 0, is15 = d % 15 === 0, is5 = d % 5 === 0;
    const r0 = R * 0.965;
    const r1 = R * (is45 ? 0.875 : is15 ? 0.895 : is5 ? 0.915 : 0.935);
    ctx.strokeStyle = is45 ? cinn : (is15 ? bronze : hair);
    ctx.lineWidth = is45 ? 2.6 : (is15 ? 1.5 : (is5 ? 1.0 : 0.65));
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(rad) * r0, cy + Math.sin(rad) * r0);
    ctx.lineTo(cx + Math.cos(rad) * r1, cy + Math.sin(rad) * r1);
    ctx.stroke();

    if (d % 30 === 0) {
      ctx.save();
      ctx.translate(cx + Math.cos(rad) * R * 0.848, cy + Math.sin(rad) * R * 0.848);
      ctx.rotate(rad + Math.PI * 0.5);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '500 16px "JetBrains Mono", monospace';
      ctx.fillStyle = (d % 90 === 0) ? cinn : bronze;
      ctx.fillText(`${d}°`, 0, 0);
      ctx.restore();
    }
  }

  // --- 第四层：地盘正针二十四山（24 格，每山 15°，从正北子 180°screen 起顺时针排布）---
  // 严格考据顺序：坎(壬子癸) → 艮(丑艮寅) → 震(甲卯乙) → 巽(辰巽巳) → 离(丙午丁) → 坤(未坤申) → 兑(庚酉辛) → 乾(戌乾亥)
  const MOUNTAINS_24 = [
    { ch: '午', sDeg: 0,   cinn: true  }, { ch: '丁', sDeg: 15,  cinn: false },
    { ch: '未', sDeg: 30,  cinn: false }, { ch: '坤', sDeg: 45,  cinn: true  }, { ch: '申', sDeg: 60,  cinn: false },
    { ch: '庚', sDeg: 75,  cinn: false }, { ch: '酉', sDeg: 90,  cinn: true  }, { ch: '辛', sDeg: 105, cinn: false },
    { ch: '戌', sDeg: 120, cinn: false }, { ch: '乾', sDeg: 135, cinn: true  }, { ch: '亥', sDeg: 150, cinn: false },
    { ch: '壬', sDeg: 165, cinn: false }, { ch: '子', sDeg: 180, cinn: true  }, { ch: '癸', sDeg: 195, cinn: false },
    { ch: '丑', sDeg: 210, cinn: false }, { ch: '艮', sDeg: 225, cinn: true  }, { ch: '寅', sDeg: 240, cinn: false },
    { ch: '甲', sDeg: 255, cinn: false }, { ch: '卯', sDeg: 270, cinn: true  }, { ch: '乙', sDeg: 285, cinn: false },
    { ch: '辰', sDeg: 300, cinn: false }, { ch: '巽', sDeg: 315, cinn: true  }, { ch: '巳', sDeg: 330, cinn: false },
    { ch: '丙', sDeg: 345, cinn: false },
  ];
  for (const m of MOUNTAINS_24) {
    const divRad = ((m.sDeg - 7.5 - 90) * Math.PI) / 180;
    const isPalaceEdge = ((m.sDeg - 7.5 + 360) % 45) === 22.5;
    ctx.strokeStyle = isPalaceEdge ? bronze : hair;
    ctx.lineWidth = isPalaceEdge ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(divRad) * R * 0.645, cy + Math.sin(divRad) * R * 0.645);
    ctx.lineTo(cx + Math.cos(divRad) * R * 0.815, cy + Math.sin(divRad) * R * 0.815);
    ctx.stroke();

    const midRad = ((m.sDeg - 90) * Math.PI) / 180;
    ctx.save();
    ctx.translate(cx + Math.cos(midRad) * R * 0.730, cy + Math.sin(midRad) * R * 0.730);
    ctx.rotate(midRad + Math.PI * 0.5);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `${m.cinn ? '600 30px' : '500 26px'} "Zhuque Fangsong", "Songti SC", serif`;
    ctx.fillStyle = m.cinn ? (isInner ? '#E5EEF9' : '#F3CF86') : subTxt;
    ctx.fillText(m.ch, 0, 0);
    ctx.restore();
  }

  // --- 第二层（构图微铭）& 第三层（后天九宫与奇门八门主环）---
  const GATES = ORACLE_DECKS.deck_qimen.cards.slice(0, 8);
  const LAYOUT_SHORT = ['静水对称', '叠层石园', '斜切峡谷', '重栅障景', '黄金仰拍', '荒原巨石', '悬崖孤构', '轴线敞廊'];
  for (let i = 0; i < 8; i++) {
    const g = GATES[i];
    const deg = g.meta.azimuthDeg; // 0°=正南离九(12点), 180°=正北坎一(6点), 270°=正东震三(9点), 90°=正西兑七(3点)
    const divRad = ((deg - 22.5 - 90) * Math.PI) / 180;
    ctx.strokeStyle = bronze; ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(divRad) * R * 0.220, cy + Math.sin(divRad) * R * 0.220);
    ctx.lineTo(cx + Math.cos(divRad) * R * 0.645, cy + Math.sin(divRad) * R * 0.645);
    ctx.stroke();

    const midRad = ((deg - 90) * Math.PI) / 180;
    // 第三层：八门主名 + 九宫三爻 + 吉凶圆印
    ctx.save();
    ctx.translate(cx + Math.cos(midRad) * R * 0.515, cy + Math.sin(midRad) * R * 0.515);
    ctx.rotate(midRad + Math.PI * 0.5);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '600 40px "Zhuque Fangsong", "Songti SC", serif';
    ctx.fillStyle = ink;
    ctx.fillText(g.title, 0, -16);

    ctx.font = '500 20px "Zhuque Fangsong", "Songti SC", serif';
    ctx.fillStyle = bronze;
    ctx.fillText(`${g.meta.palace} · ${g.meta.trigram}`, 0, 22);

    // 三吉门（开休生）点鎏金小徽，三凶门（死惊伤）点暗朱小徽
    const isAusp = (g.meta.category === '吉门');
    const isOmin = (g.meta.category === '凶门');
    if (isAusp || isOmin) {
      ctx.fillStyle = isAusp ? '#E8C574' : cinn;
      ctx.beginPath(); ctx.arc(0, -44, 4.0, 0, TWO_PI); ctx.fill();
    }
    ctx.restore();

    // 第二层：洁净独立的构图微铭环带（绝无杂框重叠！）
    ctx.save();
    ctx.translate(cx + Math.cos(midRad) * R * 0.298, cy + Math.sin(midRad) * R * 0.298);
    ctx.rotate(midRad + Math.PI * 0.5);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '500 16px "Zhuque Fangsong", "Songti SC", serif';
    ctx.fillStyle = subTxt;
    ctx.fillText(LAYOUT_SHORT[i], 0, 0);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 频道 06 高定博物馆画框：三大文艺复兴神性名画统一 5:3 (1280×768 = 1.667:1) 策展配置
 * - 统一画框内径比例 1.67:1（黄金分割延展），三幅原画长宽比介于 1.54:1 ~ 2.04:1，智能焦点裁切后单边裁剪均 < 9%，绝不截断核心人物与穹顶！
 * - 自动异步拉取 Wikimedia Commons 公有领域高清原画，同时内置高完成度文艺复兴油画程序化即刻底画，确保离线/弱网零黑屏！
 */

const FALLBACK_TERMS_24 = [
  '春分','清明','谷雨','立夏','小满','芒种',
  '夏至','小暑','大暑','立秋','处暑','白露',
  '秋分','寒露','霜降','立冬','小雪','大雪',
  '冬至','小寒','大寒','立春','雨水','惊蛰',
];
function getSharedSolarTerms24() {
  const ext = (typeof window !== 'undefined' && window.SNC_TIANGONG_ALMANAC && Array.isArray(window.SNC_TIANGONG_ALMANAC.SOLAR_TERMS_24))
    ? window.SNC_TIANGONG_ALMANAC.SOLAR_TERMS_24
    : null;
  if (ext && ext.length === 24) {
    // snc_tiangong_almanac begins at 小寒; keep Vernal Equinox (0° lon) aligned array here
    if (ext[0] === '春分') return ext;
  }
  return FALLBACK_TERMS_24;
}

function computeLiveAstronomy(date = new Date()) {
  const y0 = date.getUTCFullYear();
  const m0 = date.getUTCMonth() + 1;
  const d0 = date.getUTCDate() + (date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600) / 24;
  const y = m0 <= 2 ? y0 - 1 : y0;
  const m = m0 <= 2 ? m0 + 12 : m0;
  const A = Math.floor(y / 100);
  const B = 2 - A + Math.floor(A / 4);
  const jd = Math.floor(365.25 * (y + 4716)) + Math.floor(30.6001 * (m + 1)) + d0 + B - 1524.5;
  const n = jd - 2451545.0;
  const L = ((280.460 + 0.9856474 * n) % 360 + 360) % 360;
  const g = (((357.528 + 0.9856003 * n) % 360 + 360) % 360) * DEG2RAD;
  const sunLonDeg = ((L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360 + 360) % 360;
  const termIdx = Math.floor(sunLonDeg / 15) % 24;
  // 朔望月周期 29.53058867 天（基准新月 JD 2451550.09765）
  const synodic = 29.53058867;
  const moonCycle = (((jd - 2451550.09765) / synodic) % 1 + 1) % 1;
  const moonLonDeg = (sunLonDeg + moonCycle * 360) % 360;
  return {
    sunLonDeg,
    moonLonDeg,
    moonPhaseRad: moonCycle * TWO_PI,
    termName: getSharedSolarTerms24()[termIdx],
  };
}

/**
 * 频道 05 黄道斜环：2048×128 阴刻廿四节气 + 360° 瑞士游标刻度环带贴图
 */
function createEclipticBandTexture(isInner = false, anisotropy = 8) {
  const w = 2048, h = 128;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');

  // 蓝宝石通透珐琅底带（昼=黑曜香槟金，宵=午夜星海铂银，彻底杜绝黑环与刺眼红字）
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  if (isInner) {
    grad.addColorStop(0, 'rgba(130, 158, 206, 0.52)');
    grad.addColorStop(0.18, 'rgba(22, 34, 62, 0.58)');
    grad.addColorStop(0.5, 'rgba(12, 20, 42, 0.62)');
    grad.addColorStop(0.82, 'rgba(22, 34, 62, 0.58)');
    grad.addColorStop(1, 'rgba(130, 158, 206, 0.52)');
  } else {
    grad.addColorStop(0, 'rgba(218, 184, 108, 0.56)');
    grad.addColorStop(0.18, 'rgba(42, 36, 52, 0.58)');
    grad.addColorStop(0.5, 'rgba(22, 18, 34, 0.62)');
    grad.addColorStop(0.82, 'rgba(42, 36, 52, 0.58)');
    grad.addColorStop(1, 'rgba(218, 184, 108, 0.56)');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 上下边缘细金线
  ctx.strokeStyle = isInner ? 'rgba(214,226,245,0.78)' : 'rgba(240,212,138,0.88)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 12); ctx.lineTo(w, 12);
  ctx.moveTo(0, h - 12); ctx.lineTo(w, h - 12);
  ctx.stroke();

  // 360° 游标刻度齿（全金/铂金，零刺眼红）
  for (let d = 0; d < 360; d++) {
    const x = (d / 360) * w;
    const isTerm = d % 15 === 0;
    const is5 = d % 5 === 0;
    const len = isTerm ? 20 : (is5 ? 12 : 7);
    ctx.strokeStyle = isTerm
      ? (d % 90 === 0 ? '#F0D48A' : (isInner ? '#E5EEF9' : '#F6DFAA'))
      : (isInner ? 'rgba(196,214,240,0.52)' : 'rgba(232,202,137,0.54)');
    ctx.lineWidth = isTerm ? 2.2 : (is5 ? 1.2 : 0.8);
    ctx.beginPath();
    ctx.moveTo(x, 12); ctx.lineTo(x, 12 + len);
    ctx.moveTo(x, h - 12); ctx.lineTo(x, h - 12 - len);
    ctx.stroke();
  }

  // 廿四节气汉字 + 四正黄经度数
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 24; i++) {
    const x = ((i + 0.5) / 24) * w;
    const isCard = i % 6 === 0;
    ctx.font = `${isCard ? '600 32px' : '500 26px'} "Zhuque Fangsong", "Songti SC", "STSong", serif`;
    ctx.fillStyle = isCard
      ? (isInner ? '#F0D48A' : '#FFF2D2')
      : (isInner ? '#E2EAF6' : '#E8CA89');
    ctx.fillText(getSharedSolarTerms24()[i], x, h * 0.52);

    if (isCard) {
      const degTxt = `${String(i * 15).padStart(3, '0')}°`;
      ctx.font = '500 14px "JetBrains Mono", monospace';
      ctx.fillStyle = isInner ? '#D8E4F8' : '#E5C785';
      ctx.fillText(degTxt, (i / 24) * w + 22, h * 0.52);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}


/**
 * 瑞士高级制表鱼鳞打磨纹（Perlage）程序化凹凸 + 粗糙度贴图
 */
function createPerlageTextures() {
  const size = 512;
  const cBump = document.createElement('canvas');
  cBump.width = size; cBump.height = size;
  const bCtx = cBump.getContext('2d');
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  const step = 32;
  const rad = 22;
  for (let row = -1; row <= size / step + 1; row++) {
    for (let col = -1; col <= size / step + 1; col++) {
      const cx = col * step + (row % 2 === 0 ? 0 : step * 0.5);
      const cy = row * step;
      for (let r = rad; r >= 4; r -= 3.2) {
        const lum = 92 + Math.round(((r / rad) * 110) * (0.75 + 0.25 * Math.sin(r * 1.4)));
        bCtx.strokeStyle = `rgba(${lum},${lum},${lum},0.48)`;
        bCtx.lineWidth = 1.6;
        bCtx.beginPath();
        bCtx.arc(cx, cy, r, 0, TWO_PI);
        bCtx.stroke();
      }
    }
  }
  const tex = new THREE.CanvasTexture(cBump);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.5, 2.5);
  return tex;
}

/**
 * 分体月相球亮半球：真实月海暗斑 + 85 座微雕环形山缎面铂银贴图
 */
function createEmbossedSilverMoonTextures() {
  const w = 512, h = 256;
  const cCol = document.createElement('canvas'); cCol.width = w; cCol.height = h;
  const cBmp = document.createElement('canvas'); cBmp.width = w; cBmp.height = h;
  const cRgh = document.createElement('canvas'); cRgh.width = w; cRgh.height = h;
  const col = cCol.getContext('2d');
  const bmp = cBmp.getContext('2d');
  const rgh = cRgh.getContext('2d');

  let seed = 13729;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  col.fillStyle = '#CFD6E0'; col.fillRect(0, 0, w, h);
  bmp.fillStyle = '#848484'; bmp.fillRect(0, 0, w, h);
  rgh.fillStyle = '#747474'; rgh.fillRect(0, 0, w, h);

  const maria = [
    [0.24, 0.36, 56, 40], [0.46, 0.44, 72, 48], [0.68, 0.38, 60, 44],
    [0.34, 0.62, 50, 34], [0.76, 0.60, 58, 36], [0.55, 0.28, 42, 30],
  ];
  for (const [fx, fy, rx, ry] of maria) {
    const cx = fx * w, cy = fy * h;
    const g1 = col.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g1.addColorStop(0, 'rgba(132, 144, 162, 0.52)');
    g1.addColorStop(0.65, 'rgba(155, 166, 182, 0.24)');
    g1.addColorStop(1, 'rgba(195, 204, 216, 0)');
    col.fillStyle = g1;
    col.beginPath(); col.ellipse(cx, cy, rx, ry, 0.2, 0, TWO_PI); col.fill();

    const g2 = bmp.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g2.addColorStop(0, 'rgba(56, 56, 56, 0.55)');
    g2.addColorStop(1, 'rgba(132, 132, 132, 0)');
    bmp.fillStyle = g2;
    bmp.beginPath(); bmp.ellipse(cx, cy, rx, ry, 0.2, 0, TWO_PI); bmp.fill();

    const g3 = rgh.createRadialGradient(cx, cy, 4, cx, cy, rx);
    g3.addColorStop(0, 'rgba(156, 156, 156, 0.55)');
    g3.addColorStop(1, 'rgba(116, 116, 116, 0)');
    rgh.fillStyle = g3;
    rgh.beginPath(); rgh.ellipse(cx, cy, rx, ry, 0.2, 0, TWO_PI); rgh.fill();
  }

  for (let i = 0; i < 85; i++) {
    const cx = rnd() * w;
    const cy = 20 + rnd() * (h - 40);
    const r = 3 + Math.pow(rnd(), 2.2) * 18;
    bmp.fillStyle = 'rgba(42, 42, 42, 0.45)';
    bmp.beginPath(); bmp.arc(cx, cy, r * 0.85, 0, TWO_PI); bmp.fill();
    bmp.strokeStyle = 'rgba(228, 228, 228, 0.62)';
    bmp.lineWidth = Math.max(1.0, r * 0.20);
    bmp.beginPath(); bmp.arc(cx, cy, r, 0, TWO_PI); bmp.stroke();

    col.fillStyle = 'rgba(118, 128, 144, 0.22)';
    col.beginPath(); col.arc(cx, cy, r * 0.82, 0, TWO_PI); col.fill();
    col.strokeStyle = 'rgba(232, 238, 246, 0.36)';
    col.lineWidth = Math.max(0.8, r * 0.16);
    col.beginPath(); col.arc(cx, cy, r, 0, TWO_PI); col.stroke();
  }

  for (let i = 0; i < 420; i++) {
    const x = rnd() * w, y = rnd() * h, len = 8 + rnd() * 24;
    col.strokeStyle = rnd() > 0.5 ? 'rgba(242,246,252,0.10)' : 'rgba(110,122,138,0.09)';
    col.lineWidth = 0.8;
    col.beginPath(); col.moveTo(x, y); col.lineTo(x + len, y); col.stroke();
  }

  const map = new THREE.CanvasTexture(cCol); map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(cBmp);
  const roughnessMap = new THREE.CanvasTexture(cRgh);
  return { map, bumpMap, roughnessMap };
}

/**
 * 分体月相球暗半球：午夜砂金石玻璃（Midnight Aventurine Glass）
 */
function createAventurineGlassTextures() {
  const w = 512, h = 256;
  const cCol = document.createElement('canvas'); cCol.width = w; cCol.height = h;
  const cEm  = document.createElement('canvas'); cEm.width  = w; cEm.height  = h;
  const cRgh = document.createElement('canvas'); cRgh.width = w; cRgh.height = h;
  const col = cCol.getContext('2d');
  const em  = cEm.getContext('2d');
  const rgh = cRgh.getContext('2d');

  let seed = 48271;
  const rnd = () => { seed = (seed * 48271) % 2147483647; return (seed - 1) / 2147483646; };

  const bg = col.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#070B14');
  bg.addColorStop(0.5, '#0B1222');
  bg.addColorStop(1, '#060912');
  col.fillStyle = bg; col.fillRect(0, 0, w, h);

  em.fillStyle = '#000000'; em.fillRect(0, 0, w, h);
  rgh.fillStyle = '#202020'; rgh.fillRect(0, 0, w, h);

  for (let i = 0; i < 320; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const sz = 0.6 + Math.pow(rnd(), 3.2) * 2.1;
    const isGold = rnd() < 0.28;
    const alpha = 0.25 + rnd() * 0.72;
    col.fillStyle = isGold ? `rgba(228, 198, 132, ${alpha})` : `rgba(206, 224, 248, ${alpha})`;
    col.beginPath(); col.arc(x, y, sz, 0, TWO_PI); col.fill();

    if (alpha > 0.68) {
      em.fillStyle = isGold ? `rgba(170, 140, 82, ${alpha * 0.55})` : `rgba(165, 192, 232, ${alpha * 0.65})`;
      em.beginPath(); em.arc(x, y, sz * 0.9, 0, TWO_PI); em.fill();
    }
    rgh.fillStyle = '#080808';
    rgh.beginPath(); rgh.arc(x, y, sz, 0, TWO_PI); rgh.fill();
  }

  const map = new THREE.CanvasTexture(cCol); map.colorSpace = THREE.SRGBColorSpace;
  const emissiveMap = new THREE.CanvasTexture(cEm); emissiveMap.colorSpace = THREE.SRGBColorSpace;
  const roughnessMap = new THREE.CanvasTexture(cRgh);
  return { map, emissiveMap, roughnessMap };
}

/**
 * Layer 5 顶/底面阴刻「宋代几何回纹 + 廿四节气微篆」360°整圈贯通环带贴图（配合方案A侧抱耳扣零遮挡）
 */
function createOuterRailRuneTextures(anisotropy = 8) {
  const size = 2048;
  const cCol = document.createElement('canvas'); cCol.width = size; cCol.height = size;
  const cBmp = document.createElement('canvas'); cBmp.width = size; cBmp.height = size;
  const cRgh = document.createElement('canvas'); cRgh.width = size; cRgh.height = size;

  const col = cCol.getContext('2d');
  const bmp = cBmp.getContext('2d');
  const rgh = cRgh.getContext('2d');
  const cx = size / 2, cy = size / 2, R = size / 2;
  const u = size / 2048;

  col.clearRect(0, 0, size, size);
  bmp.fillStyle = '#808080'; bmp.fillRect(0, 0, size, size);
  rgh.fillStyle = '#404040'; rgh.fillRect(0, 0, size, size);

  const SOLAR_TERMS = [
    '夏至','小暑','大暑','立秋','处暑','白露',
    '秋分','寒露','霜降','立冬','小雪','大雪',
    '冬至','小寒','大寒','立春','雨水','惊蛰',
    '春分','清明','谷雨','立夏','小满','芒种',
  ];

  const ringRadii = [0.950, 0.955, 0.988, 0.994];
  for (const rr of ringRadii) {
    col.strokeStyle = 'rgba(20, 24, 32, 0.72)'; col.lineWidth = 1.6 * u;
    col.beginPath(); col.arc(cx, cy, rr * R, 0, TWO_PI); col.stroke();
    bmp.strokeStyle = '#181818'; bmp.lineWidth = 2.0 * u;
    bmp.beginPath(); bmp.arc(cx, cy, rr * R, 0, TWO_PI); bmp.stroke();
    rgh.strokeStyle = '#C8C8C8'; rgh.lineWidth = 2.0 * u;
    rgh.beginPath(); rgh.arc(cx, cy, rr * R, 0, TWO_PI); rgh.stroke();
  }

  for (let i = 0; i < 24; i++) {
    const centerDeg = i * 15;
    const rad = ((centerDeg - 90) * Math.PI) / 180;
    const rot = (centerDeg * Math.PI) / 180;
    const rMid = 0.9715 * R;
    const tx = cx + Math.cos(rad) * rMid;
    const ty = cy + Math.sin(rad) * rMid;

    const isSolsticeEquinox = i % 6 === 0;
    const fontStr = `600 ${Math.round((isSolsticeEquinox ? 22 : 19) * u)}px "Zhuque Fangsong", "Songti SC", "STSong", serif`;

    col.save();
    col.translate(tx, ty); col.rotate(rot);
    col.font = fontStr; col.textAlign = 'center'; col.textBaseline = 'middle';
    col.fillStyle = isSolsticeEquinox ? 'rgba(232, 202, 137, 0.94)' : 'rgba(26, 32, 42, 0.88)';
    col.fillText(SOLAR_TERMS[i], 0, 0);
    col.restore();

    bmp.save();
    bmp.translate(tx, ty); bmp.rotate(rot);
    bmp.font = fontStr; bmp.textAlign = 'center'; bmp.textBaseline = 'middle';
    bmp.fillStyle = '#141414';
    bmp.fillText(SOLAR_TERMS[i], 0, 0);
    bmp.restore();

    rgh.save();
    rgh.translate(tx, ty); rgh.rotate(rot);
    rgh.font = fontStr; rgh.textAlign = 'center'; rgh.textBaseline = 'middle';
    rgh.fillStyle = '#D0D0D0';
    rgh.fillText(SOLAR_TERMS[i], 0, 0);
    rgh.restore();

    for (const dOff of [4.8, 7.5, 10.2]) {
      const hd = centerDeg + dOff;
      const hrad = ((hd - 90) * Math.PI) / 180;
      const hrot = (hd * Math.PI) / 180;
      const hx = cx + Math.cos(hrad) * rMid;
      const hy = cy + Math.sin(hrad) * rMid;

      const drawMeander = (ctx, stroke, lw) => {
        ctx.save();
        ctx.translate(hx, hy); ctx.rotate(hrot);
        ctx.strokeStyle = stroke; ctx.lineWidth = lw;
        ctx.beginPath();
        const hw = 14 * u, hh = 8 * u;
        ctx.moveTo(-hw, hh); ctx.lineTo(-hw, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw, hh);
        ctx.lineTo(-hw * 0.45, hh); ctx.lineTo(-hw * 0.45, -hh * 0.35);
        ctx.lineTo(hw * 0.45, -hh * 0.35); ctx.lineTo(hw * 0.45, hh * 0.35);
        ctx.stroke();
        ctx.restore();
      };
      drawMeander(col, 'rgba(205, 170, 98, 0.56)', 1.5 * u);
      drawMeander(bmp, '#1E1E1E', 1.8 * u);
      drawMeander(rgh, '#B4B4B4', 1.8 * u);
    }
  }

  col.save();
  col.globalCompositeOperation = 'destination-out';
  col.beginPath(); col.arc(cx, cy, 0.946 * R, 0, TWO_PI); col.fill();
  col.restore();

  const map = new THREE.CanvasTexture(cCol); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = anisotropy;
  const bumpMap = new THREE.CanvasTexture(cBmp); bumpMap.flipY = false; bumpMap.anisotropy = anisotropy;
  const roughnessMap = new THREE.CanvasTexture(cRgh); roughnessMap.flipY = false; roughnessMap.anisotropy = anisotropy;
  return { map, bumpMap, roughnessMap };
}

function createSolidArcGeometry(rIn, rOut, thickness, startAngle, endAngle, segs = 48) {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, startAngle, endAngle, false);
  shape.absarc(0, 0, rIn, endAngle, startAngle, true);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.005, thickness * 0.25),
    bevelSize: Math.min(0.005, (rOut - rIn) * 0.16),
    bevelSegments: 1,
    curveSegments: segs,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thickness * 0.5, 0);
  return g;
}

function createSpurGearGeometry(teeth, pitchR, addendum, dedendum, holeR, thickness, spokes = 5) {
  const rOut = pitchR + addendum;
  const rRoot = pitchR - dedendum;
  const shape = new THREE.Shape();
  const step = TWO_PI / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.20;
    const a2 = a0 + step * 0.32;
    const a3 = a0 + step * 0.62;
    const a4 = a0 + step * 0.74;
    const pts = [
      [Math.cos(a0) * rRoot, Math.sin(a0) * rRoot],
      [Math.cos(a1) * rRoot, Math.sin(a1) * rRoot],
      [Math.cos(a2) * rOut,  Math.sin(a2) * rOut],
      [Math.cos(a3) * rOut,  Math.sin(a3) * rOut],
      [Math.cos(a4) * rRoot, Math.sin(a4) * rRoot],
    ];
    if (i === 0) shape.moveTo(pts[0][0], pts[0][1]);
    else shape.lineTo(pts[0][0], pts[0][1]);
    for (let k = 1; k < pts.length; k++) shape.lineTo(pts[k][0], pts[k][1]);
  }
  shape.closePath();

  const centerHole = new THREE.Path();
  centerHole.absarc(0, 0, holeR, 0, TWO_PI, true);
  shape.holes.push(centerHole);

  const winIn = holeR + 0.045;
  const winOut = rRoot - 0.055;
  if (spokes > 0 && winOut - winIn > 0.04) {
    const spokeStep = TWO_PI / spokes;
    const gapAng = 0.24;
    for (let s = 0; s < spokes; s++) {
      const sa = s * spokeStep + gapAng;
      const ea = (s + 1) * spokeStep - gapAng;
      if (ea <= sa + 0.08) continue;
      const h = new THREE.Path();
      h.absarc(0, 0, winOut, sa, ea, false);
      h.absarc(0, 0, winIn, ea, sa, true);
      h.closePath();
      shape.holes.push(h);
    }
  }

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.006, thickness * 0.22),
    bevelSize: 0.005,
    bevelSegments: 1,
    curveSegments: 12,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thickness * 0.5, 0);
  return g;
}

function createSkeletonBridgeGeometry(len, wNear, wFar, thickness) {
  const shape = new THREE.Shape();
  shape.moveTo(0, -wNear * 0.5);
  shape.lineTo(len, -wFar * 0.5);
  shape.lineTo(len,  wFar * 0.5);
  shape.lineTo(0,  wNear * 0.5);
  shape.closePath();

  const addSlot = (x0, x1, yMid, hw) => {
    const r = hw * 0.5;
    if (x1 - x0 <= r * 2.2) return;
    const p = new THREE.Path();
    p.moveTo(x0 + r, yMid - r);
    p.lineTo(x1 - r, yMid - r);
    p.absarc(x1 - r, yMid, r, -Math.PI * 0.5, Math.PI * 0.5, false);
    p.lineTo(x0 + r, yMid + r);
    p.absarc(x0 + r, yMid, r, Math.PI * 0.5, Math.PI * 1.5, false);
    p.closePath();
    shape.holes.push(p);
  };
  const slotH = Math.min(0.11, len * 0.24);
  addSlot(len * 0.16, len * 0.82,  wNear * 0.25, slotH);
  addSlot(len * 0.16, len * 0.82, -wNear * 0.25, slotH);

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -thickness * 0.5, 0);
  return g;
}

function createBluedSteelScrew(radius, height, bluedMat, slotMat, sign = 1) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 0.95, height, 14), bluedMat);
  g.add(head);
  const slot = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.85, height * 0.35, radius * 0.28), slotMat);
  slot.position.y = sign * (height * 0.42);
  g.add(slot);
  return g;
}

function createGemBearingAssembly(opts) {
  const { radius = 0.048, gemMat, reflectorMat, chatonMat, bluedMat, slotMat, sign = 1, withScrews = true } = opts;
  const g = new THREE.Group();

  const shape = new THREE.Shape();
  shape.absarc(0, 0, radius, 0, TWO_PI, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius * 0.66, 0, TWO_PI, true);
  shape.holes.push(hole);
  const chatonGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.030, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 24,
  });
  chatonGeom.rotateX(-Math.PI / 2);
  chatonGeom.translate(0, -0.015, 0);
  g.add(new THREE.Mesh(chatonGeom, chatonMat));

  const cup = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.68, radius * 0.46, 0.016, 20), reflectorMat);
  cup.position.y = -sign * 0.006;
  g.add(cup);

  const cab = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.68, 22, 14, 0, TWO_PI, 0, Math.PI * 0.56), gemMat);
  cab.scale.set(1, 0.72, 1);
  if (sign < 0) cab.rotation.x = Math.PI;
  cab.position.y = sign * 0.003;
  g.add(cab);

  if (withScrews) {
    const sr = radius * 0.26;
    for (const sx of [-1, 1]) {
      const sc = createBluedSteelScrew(sr, 0.020, bluedMat, slotMat, sign);
      sc.position.set(sx * (radius + sr * 0.75), sign * 0.004, 0);
      sc.rotation.y = sx * 0.45;
      g.add(sc);
    }
  }
  return g;
}

function createFacetedCrownGemGeometry(radius = 0.088, halfH = 0.125) {
  const pts = [
    new THREE.Vector2(0.001, -halfH),
    new THREE.Vector2(radius * 0.68, -halfH * 0.55),
    new THREE.Vector2(radius, -halfH * 0.14),
    new THREE.Vector2(radius,  halfH * 0.14),
    new THREE.Vector2(radius * 0.68,  halfH * 0.55),
    new THREE.Vector2(0.001,  halfH),
  ];
  const g = new THREE.LatheGeometry(pts, 8);
  const nonIdx = g.index ? g.toNonIndexed() : g;
  nonIdx.computeVertexNormals();
  if (nonIdx !== g) g.dispose();
  return nonIdx;
}

function createBaguetteGemGeometry(w = 0.050, h = 0.21, d = 0.028) {
  const shape = new THREE.Shape();
  const hw = w * 0.5, hh = h * 0.5, c = w * 0.18;
  shape.moveTo(-hw + c, -hh);
  shape.lineTo( hw - c, -hh);
  shape.lineTo( hw, -hh + c);
  shape.lineTo( hw,  hh - c);
  shape.lineTo( hw - c,  hh);
  shape.lineTo(-hw + c,  hh);
  shape.lineTo(-hw,  hh - c);
  shape.lineTo(-hw, -hh + c);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: d, bevelEnabled: true, bevelThickness: d * 0.42, bevelSize: w * 0.22, bevelSegments: 1,
  });
  g.translate(0, 0, -d * 0.5);
  const nonIdx = g.index ? g.toNonIndexed() : g;
  nonIdx.computeVertexNormals();
  if (nonIdx !== g) g.dispose();
  return nonIdx;
}

function createLunarSubdialTexture(isInner = false, anisotropy = 8) {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2, cy = size / 2, R = size / 2;

  const bg = ctx.createRadialGradient(cx, cy, R * 0.12, cx, cy, R * 0.99);
  bg.addColorStop(0, isInner ? '#070A12' : '#0B101A');
  bg.addColorStop(1, isInner ? '#0D1320' : '#141B29');
  ctx.fillStyle = bg;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.99, 0, TWO_PI); ctx.fill();

  for (let i = 0; i < 64; i++) {
    const a = i * 2.39996;
    const rr = R * (0.48 + ((i * 37) % 38) / 100);
    ctx.fillStyle = i % 5 === 0 ? 'rgba(232, 202, 137, 0.62)' : 'rgba(215, 228, 246, 0.48)';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, (i % 6 === 0 ? 1.9 : 1.0), 0, TWO_PI);
    ctx.fill();
  }

  ctx.strokeStyle = '#C5A059'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.95, 0, TWO_PI); ctx.stroke();
  ctx.strokeStyle = 'rgba(197, 160, 89, 0.48)'; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.82, 0, TWO_PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.56, 0, TWO_PI); ctx.stroke();

  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * TWO_PI - Math.PI / 2;
    const isQuad = i % 14 === 0;
    const isDay = i % 2 === 0;
    const r1 = R * (isQuad ? 0.82 : isDay ? 0.86 : 0.90);
    const r2 = R * 0.945;
    ctx.strokeStyle = isQuad ? '#E8CA89' : isDay ? 'rgba(216, 226, 240, 0.58)' : 'rgba(197, 160, 89, 0.34)';
    ctx.lineWidth = isQuad ? 2.5 : isDay ? 1.3 : 0.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    ctx.stroke();
  }

  const labels = isInner
    ? [{ t: '晦', a: -90 }, { t: '玄', a: 0 }, { t: '望', a: 90 }, { t: '幽', a: 180 }]
    : [{ t: '朔', a: -90 }, { t: '弦', a: 0 }, { t: '望', a: 90 }, { t: '弦', a: 180 }];
  ctx.fillStyle = '#E8CA89';
  ctx.font = '600 26px "Zhuque Fangsong", "Songti SC", "Noto Serif SC", serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const lb of labels) {
    const rad = (lb.a * Math.PI) / 180;
    ctx.fillText(lb.t, cx + Math.cos(rad) * R * 0.69, cy + Math.sin(rad) * R * 0.69);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function disposeTextureBundle(bundle) {
  if (!bundle) return;
  if (typeof bundle.dispose === 'function') { try { bundle.dispose(); } catch (_) {} }
  const seen = new Set();
  const walk = (o) => {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (o.isTexture) { o.dispose(); return; }
    if (Array.isArray(o)) { o.forEach(walk); return; }
    Object.values(o).forEach(walk);
  };
  walk(bundle);
}

function resolveDialTextureSet(bundle, slotName) {
  if (!bundle || typeof bundle !== 'object') return null;
  const root = bundle.textures || bundle.sets || bundle;
  const shortKey = slotName.replace(/^mat_dial_/, '');
  return root[slotName] || root[shortKey] || null;
}

function unpackDualCrystalsV10(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let off = 4; // skip "TGX0"

  function readTris() {
    const ntris = dv.getUint32(off, true); off += 4;
    const nv = ntris * 3;
    const pos = new Float32Array(nv * 3);
    const norm = new Float32Array(nv * 3);
    const inner = new Float32Array(nv);
    for (let i = 0; i < ntris; i++) {
      const vBase = i * 9;
      for (let k = 0; k < 9; k++) {
        pos[vBase + k] = dv.getInt16(off, true) / 10000.0;
        off += 2;
      }
      const nx = dv.getInt8(off++) / 127.0;
      const ny = dv.getInt8(off++) / 127.0;
      const nz = dv.getInt8(off++) / 127.0;
      const inF = dv.getUint8(off++) & 1;
      for (let v = 0; v < 3; v++) {
        const vi = i * 3 + v;
        norm[vi * 3 + 0] = nx; norm[vi * 3 + 1] = ny; norm[vi * 3 + 2] = nz;
        inner[vi] = inF;
      }
    }
    return { ntris, pos, norm, inner };
  }

  function readCrystal() {
    const impactDir = new THREE.Vector3(dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true));
    off += 12;
    const intact = readTris();
    const body = readTris();
    const chunkCount = dv.getUint32(off, true); off += 4;
    const headers = [];
    for (let c = 0; c < chunkCount; c++) {
      const h = [];
      for (let k = 0; k < 13; k++) { h.push(dv.getFloat32(off, true)); off += 4; }
      const tc = dv.getUint32(off, true); off += 4;
      headers.push({ h, tc });
    }
    const plume = readTris();
    const nv = plume.ntris * 3;
    const aCenter = new Float32Array(nv * 3);
    const aBurst  = new Float32Array(nv * 3);
    const aAxis   = new Float32Array(nv * 3);
    const aMeta   = new Float32Array(nv * 4);
    let vCursor = 0;
    for (const { h, tc } of headers) {
      const countV = tc * 3;
      for (let k = 0; k < countV; k++) {
        const vi = vCursor + k;
        const i3 = vi * 3, i4 = vi * 4;
        aCenter[i3] = h[0]; aCenter[i3 + 1] = h[1]; aCenter[i3 + 2] = h[2];
        aBurst[i3]  = h[3]; aBurst[i3 + 1]  = h[4]; aBurst[i3 + 2]  = h[5];
        aAxis[i3]   = h[6]; aAxis[i3 + 1]   = h[7]; aAxis[i3 + 2]   = h[8];
        aMeta[i4]   = h[9]; aMeta[i4 + 1]   = h[10]; aMeta[i4 + 2]  = h[11]; aMeta[i4 + 3] = h[12];
      }
      vCursor += countV;
    }
    plume.aCenter = aCenter; plume.aBurst = aBurst; plume.aAxis = aAxis;
    plume.aMeta = aMeta; plume.chunkCount = chunkCount;
    return { impactDir, intact, body, plume };
  }

  return { fluorite: readCrystal(), crimson: readCrystal() };
}

function buildCrystalBufferGeom(data, isPlume) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(data.pos, 3));
  g.setAttribute('normal',   new THREE.BufferAttribute(data.norm, 3));
  g.setAttribute('aInner',   new THREE.BufferAttribute(data.inner, 1));
  const nv = data.pos.length / 3;
  // Exact O(N) non-coplanar dihedral crease mask (hides coplanar quad diagonals)
  const ntris = nv / 3;
  const posArr = data.pos;
  const normArr = data.norm;
  const vKey = (vi) => {
    const o = vi * 3;
    return `${Math.round(posArr[o] * 2000)},${Math.round(posArr[o + 1] * 2000)},${Math.round(posArr[o + 2] * 2000)}`;
  };
  const eKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const edgeMap = new Map();
  const triKeys = new Array(ntris);
  for (let t = 0; t < ntris; t++) {
    const b = t * 3;
    const k0 = vKey(b), k1 = vKey(b + 1), k2 = vKey(b + 2);
    const e0 = eKey(k1, k2), e1 = eKey(k2, k0), e2 = eKey(k0, k1);
    triKeys[t] = [e0, e1, e2];
    const no = b * 3;
    const nVec = [normArr[no], normArr[no + 1], normArr[no + 2]];
    for (const ek of triKeys[t]) {
      let arr = edgeMap.get(ek);
      if (!arr) { arr = []; edgeMap.set(ek, arr); }
      arr.push(nVec);
    }
  }
  const isSharpEdge = (ek, nx, ny, nz) => {
    const list = edgeMap.get(ek);
    if (!list || list.length < 2) return true;
    let sharedSame = 0;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (nx * m[0] + ny * m[1] + nz * m[2] > 0.96) {
        sharedSame++;
        if (sharedSame >= 2) return false;
      }
    }
    return true;
  };
  const edgeMask = new Float32Array(nv * 3);
  for (let t = 0; t < ntris; t++) {
    const b = t * 3;
    const no = b * 3;
    const nx = normArr[no], ny = normArr[no + 1], nz = normArr[no + 2];
    const [e0, e1, e2] = triKeys[t];
    const s0 = isSharpEdge(e0, nx, ny, nz) ? 0.0 : 1.0;
    const s1 = isSharpEdge(e1, nx, ny, nz) ? 0.0 : 1.0;
    const s2 = isSharpEdge(e2, nx, ny, nz) ? 0.0 : 1.0;
    const o0 = b * 3, o1 = (b + 1) * 3, o2 = (b + 2) * 3;
    edgeMask[o0] = 1.0; edgeMask[o0 + 1] = s1;  edgeMask[o0 + 2] = s2;
    edgeMask[o1] = s0;  edgeMask[o1 + 1] = 1.0; edgeMask[o1 + 2] = s2;
    edgeMask[o2] = s0;  edgeMask[o2 + 1] = s1;  edgeMask[o2 + 2] = 1.0;
  }
  g.setAttribute('aEdgeMask', new THREE.BufferAttribute(edgeMask, 3));
  if (isPlume) {
    g.setAttribute('aCenter', new THREE.BufferAttribute(data.aCenter, 3));
    g.setAttribute('aBurst',  new THREE.BufferAttribute(data.aBurst, 3));
    g.setAttribute('aAxis',   new THREE.BufferAttribute(data.aAxis, 3));
    g.setAttribute('aMeta',   new THREE.BufferAttribute(data.aMeta, 4));
  } else {
    g.setAttribute('aCenter', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute('aBurst',  new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute('aAxis',   new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    g.setAttribute('aMeta',   new THREE.BufferAttribute(new Float32Array(nv * 4), 4));
  }
  return g;
}

/**
 * 100% 光学光滑镜面物理晶体材质注入：
 * - GPU 参差弹坑破碎与子弹时间微漂浮扩散
 * - 透明背景兼容的物理玻璃 Fresnel Alpha（即使在 92% 极透水晶下，刀锋镜面高光与棱镜色散仍 100% 锐利）
 */
function attachCrystalBulletKinematics(material, uniforms, isPlume, opticsUniforms = null) {
  material.customProgramCacheKey = () => isPlume ? 'tgx-home-plume-v11' : 'tgx-home-body-v11';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uIsPlume     = { value: isPlume ? 1.0 : 0.0 };
    shader.uniforms.uImpact      = uniforms.uImpact;
    shader.uniforms.uTension     = uniforms.uTension;
    shader.uniforms.uDriftTime   = uniforms.uDriftTime;
    shader.uniforms.uDriftMul    = uniforms.uDriftMul;
    shader.uniforms.uImpactDir   = uniforms.uImpactDir;
    shader.uniforms.uCrackGlow   = uniforms.uCrackGlow;
    shader.uniforms.uHealFlash   = uniforms.uHealFlash;
    shader.uniforms.uGlowColor   = uniforms.uGlowColor;
    shader.uniforms.uPhysGlass   = uniforms.uPhysGlass;
    shader.uniforms.uPrismFire   = uniforms.uPrismFire;
    shader.uniforms.uRimTint     = uniforms.uRimTint;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aInner;
        attribute vec3 aCenter;
        attribute vec3 aBurst;
        attribute vec3 aAxis;
        attribute vec4 aMeta;
        uniform float uIsPlume;
        uniform float uImpact;
        uniform float uTension;
        uniform float uDriftTime;
        uniform float uDriftMul;
        uniform vec3  uImpactDir;
        varying float vInnerFrac;
        varying vec3  vGlassVPos;
        varying vec3  vGlassVNorm;

        vec3 tgxRotateAxis(vec3 v, vec3 axis, float ang) {
          float c = cos(ang), s = sin(ang);
          return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
        }
        // 五次 Smootherstep（首尾一阶/二阶导数均为 0：松动缓慢起步，离体丝滑过渡，逆流合榫零冲击）
        float tgxSmootherStep(float t) {
          float x = clamp(t, 0.0, 1.0);
          return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
        }`
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        vInnerFrac = aInner;
        float tgxAng = 0.0;
        float tgxSc = 1.0;
        float tgxBurstE = 0.0;
        float tgxGentleDrift = 1.0;
        float tgxSwirlAng = 0.0;
        vec3  tgxFloatWave = vec3(0.0);
        if (uIsPlume > 0.5) {
          float delay   = aMeta.x;
          float spinSpd = aMeta.y;
          float isMicro = aMeta.z;
          float phase   = aMeta.w;
          // 将原本挤在 [0, 0.069] 的延迟拉开至 [0.00, 0.44]，实现外层→中层→细微晶尘的渐进剥离
          float stagger = clamp(delay * 5.2 + isMicro * 0.11, 0.0, 0.44);
          float tRaw = clamp((uImpact - stagger) / max(0.18, 1.0 - stagger), 0.0, 1.0);
          // 五次 S 型丝滑漂离，彻底消除瞬间炸开感
          tgxBurstE = tgxSmootherStep(tRaw);
          tgxSc = (isMicro > 0.5) ? smoothstep(0.04, 0.42, tRaw) : 1.0;
          float dt = uDriftTime * uDriftMul * smoothstep(0.18, 0.85, tRaw);
          tgxGentleDrift = 1.0 + 0.14 * log(1.0 + dt * 0.48);
          tgxSwirlAng = tgxBurstE * (0.28 + 0.18 * isMicro);
          tgxFloatWave = vec3(
            sin(dt * 0.78 + phase) * 0.024,
            cos(dt * 0.62 + phase * 1.37) * 0.030 + 0.014 * sin(dt * 0.40 + phase),
            sin(dt * 0.70 + phase * 2.11) * 0.024
          ) * (0.60 + 0.65 * isMicro) * smoothstep(0.16, 0.82, tRaw) * uDriftMul;
          tgxAng = tgxBurstE * spinSpd * 1.15 + dt * spinSpd * 0.22;
          objectNormal = normalize(tgxRotateAxis(objectNormal, normalize(aAxis + vec3(1e-4)), tgxAng));
          objectNormal = normalize(tgxRotateAxis(objectNormal, vec3(0.0, 1.0, 0.0), tgxSwirlAng));
        }`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (uIsPlume > 0.5) {
          vec3 rPos = tgxRotateAxis(transformed * tgxSc, normalize(aAxis + vec3(1e-4)), tgxAng);
          // 蓄势期微毫米松动发丝缝（随 uTension 轻度张开，预告解离而不突兀）
          vec3 preCrack = aBurst * (uTension * 0.018 * (1.0 - aMeta.z));
          vec3 offset = aBurst * (tgxBurstE * tgxGentleDrift) + preCrack;
          offset = tgxRotateAxis(offset, vec3(0.0, 1.0, 0.0), tgxSwirlAng);
          transformed = aCenter + offset + tgxFloatWave + rPos;
        } else {
          // 取消暴力后坐力踢动，替换为克制的内部应力微共振呼吸
          float microVib = sin(uDriftTime * 28.0) * uTension * 0.0045;
          transformed += uImpactDir * microVib;
        }`
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vGlassVPos = mvPosition.xyz;
        vGlassVNorm = normalize(transformedNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vInnerFrac;
        varying vec3  vGlassVPos;
        varying vec3  vGlassVNorm;
        uniform float uCrackGlow;
        uniform float uHealFlash;
        uniform vec3  uGlowColor;
        uniform float uPhysGlass;
        uniform float uPrismFire;
        uniform vec3  uRimTint;`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += uGlowColor * (vInnerFrac * uCrackGlow * 0.95 + uHealFlash * 0.32);`
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uPhysGlass > 0.5) {
          vec3 vDir = normalize(-vGlassVPos);
          vec3 nDir = normalize(vGlassVNorm);
          float ndv = clamp(abs(dot(nDir, vDir)), 0.0, 1.0);
          float fres = pow(1.0 - ndv, 3.2);
          // 物理棱镜边角微色散与晶棱火彩（100%光滑，无噪点无拉丝）
          float phase = dot(nDir, vec3(2.8, 4.1, 3.3));
          vec3 spectrum = vec3(
            0.5 + 0.5 * sin(phase),
            0.5 + 0.5 * sin(phase + 2.094),
            0.5 + 0.5 * sin(phase + 4.188)
          );
          outgoingLight += (uRimTint * 0.22 + spectrum * uPrismFire * 0.34) * fres;
          outgoingLight = min(outgoingLight, vec3(3.6));
          float specLum = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
          float physA = clamp(diffuseColor.a + fres * 0.28 + smoothstep(1.35, 3.6, specLum) * 0.36, diffuseColor.a, 0.94);
          gl_FragColor = vec4(outgoingLight, physA);
        } else {
          #include <opaque_fragment>
        }
        // __TGX_CRYSTAL_OPTICS_HOOK__`
      );
    if (opticsUniforms) {
      applyCrystalOpticsToShader(shader, opticsUniforms);
    }
  };
  return material;
}

const CRYSTAL_MATERIAL_PROFILES = {
  fluorite_native: {
    label: '原生晶色 · 阶梯紫萤石',
    envKey: 'fluorite',
    ior: 1.434,
    dispersion: 0.34,
    envMapIntensity: 1.22,
    outer: {
      color: 0x261a5c,
      transparent: true,
      opacity: 0.74,
      roughness: 0.022,
      metalness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.010,
      specularIntensity: 0.95,
      specularColor: 0xf4f0ff,
      depthWrite: true,
    },
    physGlass: 1.0,
    rimTint: new THREE.Color(0x8f7ae6),
    core: {
      visible: true,
      color: 0x3b2c4e,
      emissive: 0x241645,
      emissiveIntensity: 0.34,
      roughness: 0.12,
      metalness: 0.08,
      envMapIntensity: 1.05,
    },
    glowColor: new THREE.Color(0x8e78e6),
  },
  crimson_native: {
    label: '原生晶色 · 深红熔曜棱柱',
    envKey: 'crimson',
    ior: 1.77,
    dispersion: 0.24,
    envMapIntensity: 1.12,
    outer: {
      color: 0x4e0608,
      transparent: true,
      opacity: 0.82,
      roughness: 0.012,
      metalness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.008,
      specularIntensity: 0.96,
      specularColor: 0xffffff,
      depthWrite: true,
    },
    physGlass: 1.0,
    rimTint: new THREE.Color(0xe6462b),
    core: {
      visible: true,
      color: 0x2a0204,
      emissive: 0xb81804,
      emissiveIntensity: 0.64,
      roughness: 0.08,
      metalness: 0.05,
      envMapIntensity: 1.35,
    },
    glowColor: new THREE.Color(0xf04818),
  },
  obsidian: {
    label: '暗黑曜石 · 纯黑高反火山玻璃',
    envKey: 'obsidian',
    ior: 1.50,
    dispersion: 0.0,
    envMapIntensity: 1.45,
    outer: {
      color: 0x04060a,
      transparent: false,
      opacity: 1.0,
      roughness: 0.045,
      metalness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.012,
      specularIntensity: 1.0,
      specularColor: 0xf0f6ff,
      depthWrite: true,
    },
    physGlass: 0.0,
    rimTint: new THREE.Color(0xc8dcf8),
    core: {
      visible: false,
      color: 0x050609, emissive: 0x000000, emissiveIntensity: 0.0,
      roughness: 0.10, metalness: 0.0, envMapIntensity: 0.5,
    },
    glowColor: new THREE.Color(0x88b4ff),
  },
  crystal: {
    label: '透明水晶 · 天然无色光学水晶',
    envKey: 'crystal',
    ior: 1.544,
    dispersion: 1.35,
    envMapIntensity: 1.05,
    outer: {
      color: 0x161c28,
      transparent: true,
      opacity: 0.20,
      roughness: 0.008,
      metalness: 0.02,
      clearcoat: 1.0,
      clearcoatRoughness: 0.006,
      specularIntensity: 1.0,
      specularColor: 0xffffff,
      depthWrite: true,
    },
    physGlass: 1.0,
    rimTint: new THREE.Color(0xffffff),
    core: {
      visible: false,
      color: 0xffffff, emissive: 0x000000, emissiveIntensity: 0.0,
      roughness: 0.04, metalness: 0.0, envMapIntensity: 1.0,
    },
    glowColor: new THREE.Color(0xf0f6ff),
  },
};

class TiangongEngine {
  constructor(container, options = {}) {
    if (!container) throw new Error('TiangongEngine: 必须传入有效 DOM 容器');
    this.container = container;
    this.options = {
      assetBase: './',
      initialRealm: 'surface',
      initialChannel: '01',
      preferWebGPU: false,
      performanceMode: false,
      audioEnabled: true,
      onProgress: null,
      onReady: null,
      onRealmChange: null,
      onChannelChange: null,
      onViewModeChange: null, // 'lobby' | 'detail'
      onCardSelect: null,
      onPortalComplete: null,
      ...options,
    };
    if (!this.options.assetBase.endsWith('/')) this.options.assetBase += '/';

    this.realm = this.options.initialRealm === 'inner' ? 'inner' : 'surface';
    this.paletteId = this.options.initialPalette || 'obsidian';
    this.channelId = CHANNELS.some((c) => c.id === this.options.initialChannel) ? this.options.initialChannel : '01';
    this.viewMode = 'lobby'; // 'lobby' | 'detail'
    this.audioEnabled = Boolean(this.options.audioEnabled);
    this.performanceMode = Boolean(this.options.performanceMode);
    this.backend = 'webgl2';
    this.isReady = false;
    this.isDisposed = false;
    this.isPaused = false;
    this.narrowDistBoost = 0;
    this._manualPaused = false;
    this._rafId = null;

    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.astralEnv = null;
    this.floatingShards = null;
    this._obsidianVaultAtlas = null;
    this._vaultStudioEnvMap = null;
    this.hdrGlarePass = null;
    this._vaultTimelineTime = 0;
    this._vaultManualTime = null;
    this._batchedDialGeos = [];
    this.pmremGenerator = null;
    this.envMaps = { surface: null, inner: null };
    this.lights = {};

    // 核心层级：worldTiltRig (参考视频 11.5° 斜切) -> flipPivot (00:36.5 侧立硬币式 180° 翻转)
    this.worldTiltRig = new THREE.Group();
    this.worldTiltRig.name = 'engine_world_tilt_rig';
    this.flipPivot = new THREE.Group();
    this.flipPivot.name = 'engine_flip_pivot';
    this.worldTiltRig.add(this.flipPivot);

    this.dialNodes = {};
    this.dialRoot = null;
    this.flipBloom = 0;
    this.dialArmillaryTiltMul = 1.0;
    this.dialMechanics = {
      parallaxMeshes: [],
      glassRimMeshes: [],
      tourbGears: [],
      tourbCages: [],
      moonAssemblies: [],
      moonHands: [],
      crownJewels: [],
      armillary: {
        pivots: [],
        ring1Precess: null,
        ring1Tilt: null,
        sunOrbCarrier: null,
        ring2TiltA: null,
        ring2TiltB: null,
        ring2HalfA: null,
        ring2HalfB: null,
        ring3Spin: null,
        ring3Tilt: null,
      },
    };
    this.sealTemplates = { dragon: null, ghost: null };
    this.deckTemplates = {};
    this.knobFallbackStatus = { dragon: false, ghost: false };

    // 上下双面镜像 Hero 舞台（严格挂载在 flipPivot 内，随 180° 翻转一起侧立倒置！）
    this.heroStageTop = new THREE.Group();
    this.heroStageTop.name = 'hero_stage_top';
    this.heroStageBottom = new THREE.Group();
    this.heroStageBottom.name = 'hero_stage_bottom';
    this.heroStageBottom.rotation.z = Math.PI; // 倒悬于盘底，且正面依然朝向 +Z！
    this.flipPivot.add(this.heroStageTop, this.heroStageBottom);

    // 当前活跃 Hero 的动态槽位与状态
    this.activeHero = {
      channelId: null,
      topObjects: [],
      bottomObjects: [],
      cardSlotsTop: [],
      cardSlotsBottom: [],
      orbitRingGroupTop: null,
      orbitRingGroupBottom: null,
      celestialRings: [],
      scaleBlend: 1,
      scaleTarget: 1,
      drawnCardIndex: -1,
      selectedOrbitalIndex: 0,
      orbitAngleOffset: 0,
      orbitAngleTarget: 0,
      ephemerisTargetAngle: null,
      ephemerisSunTargetDeg: null,
      ephemerisSunCurrentDeg: null,
      ephemerisIsLive: true,
      armillaryRigs: [],
      vaultRigs: [],
      compassRigs: [],
      portalRigs: [],
      disposables: [],
      shichenIndex: 9,        // 03 默认黄金时刻（酉时）
      vaultSplit: { active: false, progress: 1.0, twistDir: 1, baseTwistY: 0, targetTwistY: 0, snappedAudio: true },
      vaultHover: { active: false, localHit: new THREE.Vector3(0.45, 0.35, 0.92), localNormal: new THREE.Vector3(0, 0, 1) },
      vaultBurst: 0.0,
      vaultBurstVel: 0.0,
      cardFanShift: 0,
      cardFanTarget: 0,
      cardDrag: { active: false, pointerId: null, startX: 0, lastX: 0, moved: false, startShift: 0, picked: null },
      compassDrag: { active: false, pointerId: null, startX: 0, startY: 0, lastAngle: 0, moved: false, lastGateIdx: 4, picked: null },
      armillaryDrag: { active: false, pointerId: null, startX: 0, lastX: 0, moved: false, lastTermIdx: -1, picked: null },
      armillaryPulse: 0.0,
      armillaryHoverPart: null,
      qimenGateIndex: 4,      // 04 默认景门（正南午位 180°）
      qimenHoverGate: -1,
      qimenNeedleAngle: 0,
      qimenNeedleTarget: 0,
      qimenNeedleVel: 0,
    };
    this.vaultMood = 'meteor'; // 默认星雨律动
    this._heroCrystalUniforms = createCrystalOpticsUniforms(THREE, 'astral_heart');
    syncCrystalOpticsPreset(THREE, this._heroCrystalUniforms, 'astral_heart', {
      transparency: 0.84,
      refractStrength: 0.078,
      dispersion: 0.032,
      edgeBoost: 1.38,
    });
    if (this._heroCrystalUniforms.uHeartStyle) this._heroCrystalUniforms.uHeartStyle.value = 1.0;
    this._tileTmpDummy = new THREE.Object3D();
    this._tileTmpVec = new THREE.Vector3();
    this.portalMode = 'torch'; // 默认进入 03 神光活画（3 幅文艺复兴名画按住拖动切换），同步保留 02 异界橱窗
    this.portalMouseUv = new THREE.Vector2(0.5, 0.5);
    this.portalInteraction = {
      torchStage: 2,          // 默认 2=全彩神光活画（单击切 0=羊皮纸手稿提灯 | 1=文艺复兴淡彩 | 2=全彩神光活画）
      torchStageBlend: 2,
      artIndex: 0,            // 0=最后的晚餐 | 1=雅典学院 | 2=创造亚当
      nextArtIndex: 1,
      artSources: ['procedural', 'procedural', 'procedural'],
      sideSources: { mona_lisa: 'procedural', starry_night: 'procedural' },
      dragging: false,
      dragMoved: false,
      dragFrameIndex: 1,
      dragStartX: 0,
      dragStartY: 0,
      dragLastX: 0,
      dragVelX: 0,
      slideOffset: 0,         // [-1, +1]：向左拖 <0（下一幅从右滑入），向右拖 >0（上一幅从左滑入）
      slideTarget: 0,
      slideCommitDir: 0,      // ±1 表示释放后正在完成切画过渡
      parallaxSmooth: new THREE.Vector2(0, 0),
      // Phase 3B: Triptych 5-formation choreography & hover-to-pause
      formationIndex: 0,
      spotlightIndex: 1,
      cycleElapsed: 0,
      cycleDuration: 5.5,
      manualPaused: false,
      pausedByHover: false,
      hoveredFrameIndex: -1,
      hoverLeaveTimer: 0,
      frameStages: [2, 2, 2],
      frameStageBlends: [2, 2, 2],
      /* v3.13.1 · 随机单幅「提灯照画」：不再三幅一起变，也不用按底部测试键
         lureIndex = 当前被随机唤醒的那一幅（-1 表示无）；lureLeft 无互动倒计时；
         lureTimer 下一次唤醒倒计时；lureHold 悬停离开后的余温保持。 */
      lureIndex: -1,
      lurePrev: -1,
      lureTimer: 5.0,
      lureLeft: 0,
      lureHold: 0,
      manualStageFrame: -1,
      manualStageUntil: 0,
      _lastHudSyncTs: 0,
    };

    // 贴图与材质资源池
    this.materials = {};
    this.proceduralTextures = [];
    this.dialTexturesBundle = null;
    this.deckTextureCache = {}; // key: `${deckId}_${realm}`
    this.heroCache = new Map(); // channelId -> pooled { topSlot, bottomSlot, arrays..., crystalRigs }
    this._activeHeroSlotId = null;
    this.ambientDust = null;
    this.astralBokeh = null;

    // 暗房逆光微距一镜到底开屏状态机（对标 Cartier 2025 × Lusion Oryzo AI）
    this.openingState = {
      active: true,
      progress: 0,
      duration: 2.35,
      gearEngaged: false,
      hudRevealed: false,
      dimmer: 0.0,
      macroPos: new THREE.Vector3(0.95, 1.96, 4.35),
      macroLook: new THREE.Vector3(0.06, 1.32, 0.0),
      macroFov: 25.5,
      macroTiltZ: 0.04,
      macroTiltX: -0.045,
    };

    // WebGL GLSL 光学后处理转场系统（方案 A 变焦移轴切频道 / 方案 B 蓝宝石折射波 / 方案 C 45°光学裂隙）
    this.realmFxMode = 'wave'; // 'wave' (B) | 'slit' (C)
    this.postRT = null;
    this.postScene = null;
    this.postCamera = null;
    this.postMat = null;
    this.opticalFx = {
      zoom: 0,
      chromatic: 0,
      waveActive: false,
      waveProgress: 0,
      waveDuration: 0.92,
      waveRadius: 0,
      waveStrength: 0,
      waveTint: new THREE.Color('#E5C785'),
      slitActive: false,
      slitProgress: 0,
      slitDuration: 0.86,
      slitPos: -0.35,
      slitDir: -1, // -1: 右上暗→左下明 (surface->inner), +1: 左下明→右上暗 (inner->surface)
      slitStrength: 0,
      slitTint: new THREE.Color('#E5C785'),
    };
    this.channelShift = {
      active: false,
      timer: 0,
      duration: 0.44,
      pendingChannelId: null,
      swapped: false,
      dir: 1,
    };
    this.baseLightIntensities = {
      key: 1.65,
      rimBronze: 1.38,
      rimCool: 1.25,
      hemi: 0.85,
      centerPoint: 0.85,
      mirrorPoint: 0.95,
      exposure: 1.06,
    };

    // 动画状态机
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.wheelAccum = 0;
    this.wheelImpulse = 0;
    this._lastWheelSwitchTime = 0;
    this._lastWheelTickAudio = 0;
    this.dialAzimuth = 0;

    this.pointer = new THREE.Vector2(0, 0);
    this.pointerSmooth = new THREE.Vector2(0, 0);
    this.raycaster = new THREE.Raycaster();
    this.hoveredTarget = null;
    this.orbitDrag = {
      active: false,
      pointerId: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      movedPx: 0,
      yaw: 0,
      targetYaw: 0,
      pitch: 0,
      targetPitch: 0,
      zoomOffset: 0,
      targetZoomOffset: 0,
      pendingPicked: null,
    };
    this._orbitOffsetScratch = new THREE.Vector3();
    this._orbitRightScratch = new THREE.Vector3();
    this._orbitUpAxis = new THREE.Vector3(0, 1, 0);

    // 侧立 180° 硬币式翻转状态机（复刻视频 00:36.5）
    this.flipState = {
      active: false,
      progress: 0,
      duration: 2.15,
      fromZ: this.realm === 'inner' ? Math.PI : 0,
      toZ: this.realm === 'inner' ? Math.PI : 0,
      targetRealm: this.realm,
      swappedMid: false,
      startFrac: 0.0,
    };

    // 镜头 & 舞台倾斜平滑目标（微调拉远以完整收录 4A 浑天三斜环恢弘剪影）
    this.camPos = new THREE.Vector3(0, 5.25, 18.6);
    this.camPosTarget = new THREE.Vector3(0, 5.25, 18.6);
    this.camLook = new THREE.Vector3(-0.55, 0.25, 0);
    this.camLookTarget = new THREE.Vector3(-0.55, 0.25, 0);
    this.tiltZTarget = 0.19;
    this.tiltXTarget = 0.0;
    this.rigPosTarget = new THREE.Vector3(-0.55, -0.22, 0);

    // 穿膜入画布状态
    this.portalState = {
      active: false,
      direction: 'idle',
      progress: 0,
      duration: 0.72,
      startPos: new THREE.Vector3(),
      startLook: new THREE.Vector3(),
    };
    this.sealPulse = 0;
    this.dualCrystalsData = null;
    this.v4CrystalAssets = { fluorite: null, crimson: null };
    this.v4CrystalEnvs = { fluorite: null, crimson: null };
    this.v4BgRT = null;
    this.crystalEnvMaps = {};
    this.crystalRigs = [];
    this.selectiveBloomPass = null;
    this._bloomTintScratch = new THREE.Color(0xf4f7ff);
    this._bloomPalScratch = new THREE.Color();
    this._crystalPalTintScratch = new THREE.Color(1, 1, 1);
    this.crystalPairing = 'dual';
    this.crystalToneKey = 'native';
    this.manualFractureOverride = null;
    this.flipAudioTriggers = { shattered: false, reformed: false };
    this.orbitControls = null;
    this.studioTuning = {
      crystalScale: 1.00,
      crystalTransparency: 0.78,
      driftMul: 1.00,
      iorOverride: null,
      envOverride: null,
      dispersionOverride: null,
      ringRadius: 2.68,
      ringSpeed: 1.0,
      showHeroRings: true,
      showDialHalos: true,
      fov: 34,
      camDistOffset: 0.0,
      camYOffset: 0.0,
      tiltZOffset: 0.0,
      freeOrbit: false,
    };

    this._onResize = this._handleResize.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);
    this._onDblClick = this._handleDblClick.bind(this);
    this._onWheel = this._handleWheel.bind(this);
    this._onKeyDown = this._handleKeyDown.bind(this);
    this._onVisibilityChange = this._handleVisibilityChange.bind(this);
    this._tick = this._animate.bind(this);
  }

  async init() {
    this._reportProgress(0.06, '初始化透明光学与影棚管线');
    await this._initRendererAndScene();
    this._initProceduralStudioEnvironments();
    this._initLightingRig();
    this._initBaseMaterials();
    this._initAmbientDust();
    this._initAstralBokehLayer();

    this.scene.add(this.worldTiltRig);
    this.worldTiltRig.position.copy(this.rigPosTarget);
    this.worldTiltRig.rotation.z = this.tiltZTarget;

    this._reportProgress(0.20, '生成 2K 天工双面星历表盘纹理');
    this._initDialTextures();

    this._reportProgress(0.35, '载入五层天工表盘、双机制黑曜石晶体与三套卦碑资产');
    await this._loadAllAssets();

    this._reportProgress(0.92, 'DARKROOM · 启封');
    this._buildHeroForChannel(this.channelId, true);
    this._applyRealmLighting(this.realm);
    this.flipPivot.rotation.z = this.realm === 'inner' ? Math.PI : 0;
    for (const pv of this.dialMechanics.armillary.pivots) {
      pv.rotation.z = this.flipPivot.rotation.z;
    }
    if (this.dialRoot && this.realm === 'inner') {
      this.dialRoot.rotation.y = Math.PI;
    }
    this._syncHeroStageVisibility();
    this._syncCameraTargets();
    this._beginZeroCutOpening(true);

    this._bindEvents();
    this._handleResize();

    this.isReady = true;
    this._reportProgress(1.0, 'CALIBRATED');
    this.clock.start();
    this._startLoop();

    if (typeof this.options.onReady === 'function') {
      this.options.onReady(this.getStatus());
    }
    return this;
  }

  /* ========================================================================
   * 一、透明背景渲染器（叠加 HTML 45° 对角明暗二分幕布）+ 高对比徕卡影棚环境
   * ====================================================================== */

  async _initRendererAndScene() {
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    // 关键：alpha: true 让 Three.js 透明叠加在底层 45° 对角明暗分割背景上（零锯齿、100% 匹配视频版式对比）
    let renderer = null;
    if (this.options.preferWebGPU && typeof navigator !== 'undefined' && navigator.gpu) {
      try {
        const mod = await import('three/webgpu');
        if (mod?.WebGPURenderer) {
          renderer = new mod.WebGPURenderer({ antialias: true, alpha: true });
          await renderer.init();
          this.backend = 'webgpu';
        }
      } catch (_) { renderer = null; }
    }
    if (!renderer) {
      renderer = new THREE.WebGLRenderer({
        antialias: !this.performanceMode,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: true,
      });
      this.backend = renderer.capabilities?.isWebGL2 ? 'webgl2' : 'webgl1';
    }

    const dpr = this._computeDpr(width);
    renderer.setClearColor(0x07090d, 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;

    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    this.container.innerHTML = '';
    this.container.appendChild(renderer.domElement);
    this.renderer = renderer;

    this.scene = new THREE.Scene();
    this.astralEnv = createAstralEnvPass(THREE, {
      width,
      height,
      dpr,
      paletteId: this.paletteId,
      watermarkChars: ['天', '工'],
      watermarkSub: 'TIANGONG',
      mistHeightScale: 0.24,
      mistMaxAlpha: 0.05,
      mistCenterCarve: 0.65,
      innerDomeBoost: 1.02,
      tlCloudYOffset: 0.26,
      tlCloudRadiusScale: 0.56,
      hudPaperClean: 0.15,
    });
    this.astralEnv.setRealm(this.realm, true);
    // 昼仪整体白雾浓度削弱 80%：uMode = 0.72 → smoothstep = 0.8087，仅保留 ~19% 清透晨雾罩于浩瀚星穹之上
    this.astralEnv.setRealmBlend?.(this.realm === 'inner' ? 1.0 : 0.72);

    // 长焦电影感视角 (FOV 34°) — 消除大广角廉价畸变，拉出参考视频的扁椭圆轮盘张力
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 160);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.orbitControls = new OrbitControls(this.camera, renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.06;
    this.orbitControls.target.set(0, 1.35, 0);
    this.orbitControls.minDistance = 2.0;
    this.orbitControls.maxDistance = 28.0;
    this.orbitControls.enabled = false;
    this._initOpticalPostPipeline(width, height);
  }

  _computeDpr(w) {
    if (this.performanceMode) return 1.0;
    const raw = window.devicePixelRatio || 1;
    const cap = w > 1920 ? 1.25 : 1.5;
    return Math.min(raw, cap);
  }

  /**
   * WebGL GLSL 光学后处理管线（空闲时直出 0% 额外开销；转场瞬间切换离屏 MSAA FBO）
   * - 方案 A：12-tap 径向电影镜头变焦模糊 + 边缘棱镜色散
   * - 方案 B：厚光学蓝宝石折射波纹（曲线透镜法线折射 + 3通道 RGB IOR 色散 + 焦散锋脊）
   * - 方案 C：45° 光学裂隙扫屏（柱面透镜变形 + 对角棱镜分色 + 古铜高光光刃）
   */
  _initOpticalPostPipeline(width, height) {
    const isWebGL2 = Boolean(this.renderer?.capabilities?.isWebGL2);
    const dpr = this.renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(width * dpr));
    const rtH = Math.max(1, Math.floor(height * dpr));

    this.postRT = new THREE.WebGLRenderTarget(rtW, rtH, {
      format: THREE.RGBAFormat,
      type: isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: (isWebGL2 && !this.performanceMode) ? 2 : 0,
    });

    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postScene = new THREE.Scene();

    this.postMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.postRT.texture },
        uResolution: { value: new THREE.Vector2(rtW, rtH) },
        uCenter: { value: new THREE.Vector2(0.55, 0.49) },
        // 方案 A：镜头变焦模糊 + 边缘色散
        uZoom: { value: 0.0 },
        uChromatic: { value: 0.0 },
        // 方案 B：液态蓝宝石折射波纹
        uWaveRadius: { value: 0.0 },
        uWaveWidth: { value: 0.165 },
        uWaveStrength: { value: 0.0 },
        uWaveTint: { value: new THREE.Color('#E5C785') },
        // 方案 C：45° 光学裂隙扫屏
        uSlitPos: { value: -0.35 },
        uSlitWidth: { value: 0.115 },
        uSlitStrength: { value: 0.0 },
        uSlitTint: { value: new THREE.Color('#E5C785') },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform sampler2D tDiffuse;
        uniform vec2 uResolution;
        uniform vec2 uCenter;
        uniform float uZoom;
        uniform float uChromatic;
        uniform float uWaveRadius;
        uniform float uWaveWidth;
        uniform float uWaveStrength;
        uniform vec3 uWaveTint;
        uniform float uSlitPos;
        uniform float uSlitWidth;
        uniform float uSlitStrength;
        uniform vec3 uSlitTint;
        varying vec2 vUv;

        vec4 sampleSafe(vec2 p) {
          return texture2D(tDiffuse, clamp(p, vec2(0.001), vec2(0.999)));
        }

        void main() {
          float aspect = uResolution.x / max(1.0, uResolution.y);
          vec2 uv = vUv;
          vec2 toC = uv - uCenter;
          vec2 toCAspect = vec2(toC.x * aspect, toC.y);
          float dist = length(toCAspect);
          vec2 radialDir = dist > 1e-4 ? (toCAspect / dist) : vec2(0.0);
          vec2 radialUv = vec2(radialDir.x / aspect, radialDir.y);

          vec2 refractUv = uv;
          vec2 rgbSplit = vec2(0.0);
          vec3 fxGlow = vec3(0.0);

          // === 方案 B：液态蓝宝石折射波纹（厚曲面玻璃透镜折射 + 3通道 IOR 色散 + 焦散亮脊）===
          if (uWaveStrength > 0.001) {
            float d = dist - uWaveRadius;
            float w = max(0.02, uWaveWidth);
            float env = exp(-(d * d) / (w * w));
            float slope = (-2.0 * d / (w * w)) * env;
            float trailMask = smoothstep(-w * 2.2, 0.0, d) * smoothstep(w * 0.65, -w * 0.25, d);
            float ripple = sin(d * 54.0) * 0.16 * trailMask;

            float bend = (slope * 0.024 + ripple * 0.008) * uWaveStrength;
            refractUv -= radialUv * bend;
            rgbSplit += radialUv * (0.0115 * env + abs(ripple) * 0.004) * uWaveStrength;

            float crest = exp(-(d * d) / (w * w * 0.085));
            float innerRim = exp(-pow(d + w * 0.42, 2.0) / (w * w * 0.16));
            fxGlow += uWaveTint * (crest * 0.56 + innerRim * 0.20) * uWaveStrength;
            fxGlow += vec3(0.96, 0.98, 1.0) * pow(crest, 3.0) * 0.42 * uWaveStrength;
          }

          // === 方案 C：45° 光学裂隙扫屏（与大厅 45° 对角分界同角锁定的柱面透镜光刃）===
          if (uSlitStrength > 0.001) {
            float diag = (uv.x - (1.0 - uv.y) * 0.49 + 0.49) / 1.49;
            float sd = diag - uSlitPos;
            float sw = max(0.015, uSlitWidth);
            float sEnv = exp(-(sd * sd) / (sw * sw));
            float sSlope = (-2.0 * sd / (sw * sw)) * sEnv;
            vec2 diagNormal = normalize(vec2(1.0 / aspect, 0.49));

            refractUv -= diagNormal * (sSlope * 0.018 * uSlitStrength);
            rgbSplit += diagNormal * (0.0135 * sEnv * uSlitStrength);

            float hairCore = exp(-(sd * sd) / (sw * sw * 0.028));
            float wingGlow = exp(-(sd * sd) / (sw * sw * 0.36));
            fxGlow += uSlitTint * (wingGlow * 0.38 + hairCore * 0.65) * uSlitStrength;
            fxGlow += vec3(1.0, 0.99, 0.96) * pow(hairCore, 2.5) * 0.62 * uSlitStrength;
          }

          // === 方案 A：电影镜头径向变焦模糊 + 边缘棱镜色散 ===
          vec4 accum = vec4(0.0);
          if (uZoom > 0.001 || uChromatic > 0.001) {
            float periph = smoothstep(0.06, 0.72, dist);
            vec2 zoomStep = toC * (uZoom * 0.095 * periph);
            vec2 chromOff = radialUv * (uChromatic * 0.0125 * periph) + rgbSplit;

            const int TAPS = 12;
            float wSum = 0.0;
            for (int i = 0; i < TAPS; i++) {
              float fi = float(i) / float(TAPS - 1);
              float tapOff = (fi - 0.35);
              float wt = 1.0 - abs(fi - 0.35) * 0.65;
              vec2 p = refractUv - zoomStep * tapOff;

              vec4 sR = sampleSafe(p + chromOff);
              vec4 sG = sampleSafe(p);
              vec4 sB = sampleSafe(p - chromOff);
              float a = max(sG.a, max(sR.a, sB.a) * 0.92);
              accum += vec4(sR.r, sG.g, sB.b, a) * wt;
              wSum += wt;
            }
            accum /= max(0.0001, wSum);
          } else if (length(rgbSplit) > 0.0001) {
            vec4 sR = sampleSafe(refractUv + rgbSplit);
            vec4 sG = sampleSafe(refractUv);
            vec4 sB = sampleSafe(refractUv - rgbSplit);
            float a = max(sG.a, max(sR.a, sB.a) * 0.94);
            accum = vec4(sR.r, sG.g, sB.b, a);
          } else {
            accum = sampleSafe(refractUv);
          }

          // 解预乘 → Three.js 标准 ACESFilmic ToneMapping + sRGB 编码 → 精准预乘回写（与直出色彩 100% 一致）
          float alpha = clamp(accum.a, 0.0, 1.0);
          vec3 linRgb = alpha > 0.0005 ? (accum.rgb / alpha) : vec3(0.0);
          gl_FragColor = vec4(linRgb, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>

          vec3 outPremul = gl_FragColor.rgb * alpha + fxGlow;
          float glowLum = max(fxGlow.r, max(fxGlow.g, fxGlow.b));
          float outAlpha = clamp(alpha + glowLum * 0.72, 0.0, 1.0);
          gl_FragColor = vec4(outPremul, outAlpha);
        }
      `,
      transparent: false,
      depthTest: false,
      depthWrite: false,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMat);
    quad.frustumCulled = false;
    this.postScene.add(quad);

    if (this.hdrGlarePass) {
      this.hdrGlarePass.dispose();
      this.hdrGlarePass = null;
    }
    this.hdrGlarePass = new HdrCrossGlarePass(THREE, rtW, rtH, {
      resolutionScale: 0.5,
      threshold: 1.98,
      knee: 0.45,
      maxFirefly: 8.5,
      strength: 0.90,
      streakIntensity: 0.68,
      horizontalWeight: 1.0,
      verticalWeight: 1.05,
      verticalUpWeight: 1.0,
      verticalDownWeight: 1.0,
      attenuation: 0.942,
      streakStepScale: 0.74,
      bloomIntensity: 0.22,
      streakTint: 0xebf5ff,
      bloomTint: 0xd8ecff,
      chromaticAberration: 1.1,
      chromaticStrength: 0.45,
      toneMapping: true,
      exposure: 1.0,
    });

    if (this.selectiveBloomPass) {
      this.selectiveBloomPass.dispose();
      this.selectiveBloomPass = null;
    }
    this.selectiveBloomPass = new SelectiveBloomPass(THREE, rtW, rtH, {
      resolutionScale: 0.35,
      threshold: 1.62,
      knee: 0.22,
      maxFirefly: 11.0,
      strength: 0.18,
      innerWeight: 0.65,
      outerWeight: 0.45,
      tint: 0xf4f7ff,
      toneMapping: true,
      exposure: this.baseLightIntensities.exposure,
      softVignette: 0.0,
    });
  }

  _getObsidianVaultAtlas() {
    if (!this._obsidianVaultAtlas) {
      this._obsidianVaultAtlas = createObsidianVaultAtlas(THREE, {
        size: this.performanceMode ? 1024 : 2048,
        seed: 20261218,
        anisotropy: 8,
      });
      if (this._obsidianVaultAtlas.aoMap) {
        this._obsidianVaultAtlas.aoMap.channel = 0;
      }
      const maxAniso = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 8);
      for (const texKey of ['map', 'roughnessMap', 'metalnessMap', 'normalMap', 'heightMap', 'bumpMap', 'aoMap']) {
        const tx = this._obsidianVaultAtlas[texKey];
        if (tx) {
          tx.generateMipmaps = true;
          tx.minFilter = THREE.LinearMipmapLinearFilter;
          tx.magFilter = THREE.LinearFilter;
          tx.anisotropy = maxAniso;
          tx.needsUpdate = true;
        }
      }
    }
    return this._obsidianVaultAtlas;
  }

  _getVaultStudioEnvMap() {
    if (this._vaultStudioEnvMap) return this._vaultStudioEnvMap;
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#030407');
    const addStrip = (w, h, pos, rgb) => {
      const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      m.color.setRGB(rgb[0], rgb[1], rgb[2]);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      p.position.set(pos[0], pos[1], pos[2]);
      p.lookAt(0, 0, 0);
      envScene.add(p);
    };
    // Reflection-vector-matched 6-strip studio PMREM (deep obsidian base + crisp silver bevels + subtle gold/violet)
    addStrip(14.0, 2.8, [0.0, 11.5, -7.2], [7.5, 8.0, 9.2]);     // Overhead cool-silver top strip
    addStrip(10.0, 1.4, [0.8, 4.4, -12.2], [7.2, 5.4, 2.6]);     // Upper-rear champagne-gold grazing rim
    addStrip(5.5, 14.0, [-11.5, -3.5, -3.8], [4.2, 4.6, 5.5]);   // Left-lower tall silver architectural strip
    addStrip(5.2, 13.5, [11.5, -4.5, -2.2], [4.2, 4.6, 5.6]);    // Right-lower tall gunmetal-silver strip
    addStrip(3.2, 12.0, [-7.5, 4.5, 9.5], [4.8, 5.2, 6.4]);      // Front-upper-left silver fill strip
    addStrip(1.4, 11.0, [-12.0, 2.5, -7.5], [2.2, 2.8, 6.2]);    // Far-left cool-violet hairline rim
    const rt = this.pmremGenerator.fromScene(envScene, 0.012);
    envScene.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
    });
    this._vaultStudioEnvMap = rt.texture;
    return this._vaultStudioEnvMap;
  }

  setVaultTimelineTime(sec = null) {
    if (sec === null || sec === undefined || Number.isNaN(Number(sec))) {
      this._vaultManualTime = null;
      return;
    }
    this._vaultManualTime = Math.max(0, Number(sec));
  }

  _initProceduralStudioEnvironments() {
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    if (this.pmremGenerator.compileEquirectangularShader) {
      this.pmremGenerator.compileEquirectangularShader();
    }
    this.envMaps.surface = this._buildStudioEnvMap('surface');
    this.envMaps.inner = this._buildStudioEnvMap('inner');
    this.scene.environment = this.envMaps[this.realm];
    this.crystalEnvMaps = {
      fluorite: this._buildCrystalHDRStudioEnv('fluorite'),
      crimson:  this._buildCrystalHDRStudioEnv('crimson'),
      obsidian: this._buildCrystalHDRStudioEnv('obsidian'),
      crystal:  this._buildCrystalHDRStudioEnv('crystal'),
    };
  }

  _buildCrystalHDRStudioEnv(preset) {
    const envScene = new THREE.Scene();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(28, 28, 28),
      new THREE.MeshBasicMaterial({
        color: preset === 'fluorite' ? new THREE.Color(0.045, 0.040, 0.072)
             : preset === 'crimson'  ? new THREE.Color(0.016, 0.009, 0.014)
             : preset === 'crystal'  ? new THREE.Color(0.022, 0.025, 0.032)
             :                         new THREE.Color(0.006, 0.008, 0.014),
        side: THREE.BackSide,
      })
    );
    envScene.add(box);

    const addPanel = (w, h, pos, rgb) => {
      const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
      mat.color.setRGB(rgb[0], rgb[1], rgb[2]);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    };
    const addBlackFlag = (w, h, pos) => addPanel(w, h, pos, [0.001, 0.001, 0.0015]);

    if (preset === 'fluorite') {
      addPanel(10.0, 2.2, [-1.8, 11.5, 2.5], [2.6, 2.7, 3.5]);
      addPanel(1.6, 12.0, [-11.5, 2.5, 3.0], [2.2, 2.3, 3.1]);
      addPanel(1.6, 11.0, [11.5, 1.5, 3.5], [1.8, 1.5, 2.2]);
      addPanel(6.5, 1.8, [0, 4.5, 12.0], [1.2, 1.2, 1.6]);
      addPanel(8.0, 2.0, [0, 3.5, -12.0], [1.9, 2.0, 2.6]);
      addPanel(9.0, 4.5, [0, -11.5, 0], [0.45, 0.42, 0.60]);
      addBlackFlag(8.0, 15, [-6.8, 0, -9.2]);
      addBlackFlag(8.0, 15, [7.2, 0, -9.0]);
      addBlackFlag(4.8, 12, [4.8, 1.0, 10.2]);
      addPanel(0.85, 0.85, [-4.5, 9.5, 7.5], [5.8, 5.7, 7.0]);
      addPanel(0.85, 0.85, [4.5, 8.5, -7.5], [5.2, 5.0, 6.4]);
    } else if (preset === 'crimson') {
      addPanel(8.0, 1.6, [-1.8, 11.5, 2.0], [3.4, 3.5, 4.0]);
      addPanel(1.4, 12.0, [-11.5, 1.8, 4.0], [2.6, 3.1, 4.2]);
      addPanel(1.8, 11.0, [11.5, 1.2, 4.2], [3.8, 0.42, 0.16]);
      addPanel(8.0, 8.0, [0, -11.5, 1.5], [2.4, 0.38, 0.08]);
      addPanel(7.0, 1.8, [0, 7.5, -11.5], [3.0, 3.1, 3.6]);
      addPanel(1.6, 10.0, [-8.5, 1.0, -9.5], [3.2, 0.36, 0.12]);
      addBlackFlag(6.5, 14.0, [-6.5, 0, -8.5]);
      addBlackFlag(6.5, 14.0, [6.5, 0, -8.5]);
      addPanel(0.85, 0.85, [-3.0, 8.5, 8.5], [6.2, 6.0, 6.8]);
      addPanel(0.85, 0.85, [6.5, -4.0, 8.5], [4.2, 0.65, 0.18]);
    } else if (preset === 'obsidian') {
      addPanel(14.0, 7.0, [-2.5, 11.5, 5.5], [2.6, 2.9, 3.6]);
      addPanel(7.0, 13.0, [-11.2, 2.2, 6.2], [1.8, 2.2, 3.0]);
      addPanel(5.5, 12.0, [11.2, 1.5, 4.8], [0.95, 1.05, 1.30]);
      addPanel(10.0, 4.5, [0, 6.5, -11.5], [2.0, 2.3, 2.9]);
      addPanel(10.0, 5.0, [0, -6.5, 11.0], [0.38, 0.48, 0.70]);
      addBlackFlag(6.5, 14.0, [6.2, 0, -8.8]);
      addPanel(1.1, 1.1, [-4.2, 6.5, 10.5], [5.8, 6.2, 7.2]);
      addPanel(1.1, 1.1, [4.2, 6.8, -9.5], [5.0, 5.4, 6.4]);
    } else {
      addPanel(9.5, 1.4, [0, 11.5, 1.5], [3.4, 3.5, 3.8]);
      addPanel(1.1, 13.5, [-11.5, 1.5, 3.5], [3.0, 3.1, 3.4]);
      addPanel(1.1, 13.5, [11.5, 1.5, 3.5], [2.9, 2.8, 2.8]);
      addPanel(8.5, 1.3, [0, 5.5, -11.5], [3.0, 3.1, 3.4]);
      addPanel(9.0, 3.5, [0, -11.5, 2.0], [1.1, 1.15, 1.25]);
      addBlackFlag(6.5, 15.0, [-7.2, 0, -8.5]);
      addBlackFlag(6.5, 15.0, [7.2, 0, -8.5]);
      addBlackFlag(5.0, 14.0, [5.5, 0, 9.5]);
      addPanel(0.8, 0.8, [-4.2, 8.2, 8.5], [6.8, 6.9, 7.3]);
      addPanel(0.8, 0.8, [5.0, 7.5, -8.0], [6.2, 6.3, 6.7]);
      addPanel(0.8, 0.8, [2.8, -5.5, 9.0], [5.4, 5.5, 5.8]);
    }

    const rt = this.pmremGenerator.fromScene(envScene, 0.014);
    envScene.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
    });
    return rt.texture;
  }

  _buildStudioEnvMap(mode) {
    const envScene = new THREE.Scene();
    const isSurface = mode === 'surface';
    envScene.background = new THREE.Color(isSurface ? '#101420' : '#0b1020');

    // 高级暗场腕表摄影棚天穹（昼=暖香槟拂晓黑曜，宵=冷星辉午夜蓝）
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      toneMapped: false,
      uniforms: {
        uTop: { value: new THREE.Color(isSurface ? '#1c1a24' : '#182442') },
        uHor: { value: new THREE.Color(isSurface ? '#101420' : '#0e162a') },
        uBot: { value: new THREE.Color(isSurface ? '#08090d' : '#060912') },
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uHor;
        uniform vec3 uBot;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHor, uTop, smoothstep(0.0, 0.85, y))
            : mix(uHor, uBot, smoothstep(0.0, 0.85, -y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), domeMat));

    const addStrip = (pos, rot, scale, rgb) => {
      const m = new THREE.MeshBasicMaterial({
        color: new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2]),
        side: THREE.DoubleSide,
      });
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
      strip.position.set(pos[0], pos[1], pos[2]);
      strip.rotation.set(rot[0], rot[1], rot[2]);
      strip.scale.set(scale[0], scale[1], 1);
      envScene.add(strip);
    };

    if (isSurface) {
      addStrip([0, 15, 3], [Math.PI / 2, 0, 0], [20, 4.8], [3.6, 3.1, 2.3]);
      addStrip([-14, 6, 6], [0, Math.PI / 2.5, 0], [3.4, 16], [3.8, 3.3, 2.5]);
      addStrip([14, 5, -4], [0, -Math.PI / 2.2, 0], [3.2, 15], [3.1, 2.55, 1.75]);
      addStrip([0, -14, 4], [-Math.PI / 2, 0, 0], [18, 6.0], [1.1, 1.15, 1.3]);
      addStrip([6, 9, 13], [0.4, -0.3, 0], [12, 1.2], [2.8, 2.9, 3.2]);
      // 窄黑负向反光旗：强化香槟金与黑曜钛金属倒角对比
      addStrip([-9, 3, -12], [0, 0.65, 0], [4.5, 14], [0.02, 0.025, 0.045]);
      addStrip([9, 2, 11], [0, -0.68, 0], [3.8, 12], [0.02, 0.025, 0.045]);
    } else {
      addStrip([0, 15, 2], [Math.PI / 2, 0, 0], [20, 4.5], [3.8, 4.3, 5.2]);
      addStrip([-14, 6, 5], [0, Math.PI / 2.4, 0], [3.2, 16], [4.0, 4.5, 5.5]);
      addStrip([14, 5, -5], [0, -Math.PI / 2.3, 0], [3.0, 15], [3.2, 2.5, 1.6]);
      addStrip([0, -14, 3], [-Math.PI / 2, 0, 0], [18, 6.0], [1.4, 1.7, 2.3]);
      addStrip([0, -2, -15], [0, 0, 0], [20, 1.2], [2.2, 0.9, 0.65]);
    }

    const rt = this.pmremGenerator.fromScene(envScene, 0.02);
    envScene.traverse((o) => {
      if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
    });
    return rt.texture;
  }

  _initLightingRig() {
    // 暗场黑曜金奢表布光：昼=暖香槟，宵=冷星辉
    const key = new THREE.DirectionalLight('#f5e4c3', 1.48);
    key.position.set(8, 13, 10);
    this.scene.add(key);

    const rimBronze = new THREE.DirectionalLight('#e5c785', 1.32);
    rimBronze.position.set(-10, 6, -8);
    this.scene.add(rimBronze);

    const rimCool = new THREE.DirectionalLight('#9cb6dc', 1.15);
    rimCool.position.set(7, -6, 8);
    this.scene.add(rimCool);

    const hemi = new THREE.HemisphereLight('#9fb4d4', '#181e2c', 0.42);
    this.scene.add(hemi);

    const centerPoint = new THREE.PointLight('#e8ca86', 0.85, 10.0, 2.0);
    centerPoint.position.set(0, 1.4, 2.2);
    this.scene.add(centerPoint);

    const mirrorPoint = new THREE.PointLight('#b4cef0', 0.95, 10.0, 2.0);
    mirrorPoint.position.set(0, -2.0, 2.0);
    this.scene.add(mirrorPoint);

    this.lights = { key, rimBronze, rimCool, hemi, centerPoint, mirrorPoint };
  }

  _initBaseMaterials() {
    const brushedTex = this._createBrushedMetalTexture();
    const crackTex = this._createIceCrackTexture();

    // 清透冰晶蓝宝石表镜（去灰黑烟底，微冷蓝宝石色泽让刻线与表环更锐利）
    this.materials.mat_glass_optical = new THREE.MeshPhysicalMaterial({
      name: 'mat_glass_optical',
      color: new THREE.Color('#bcd3f2'),
      transparent: true,
      opacity: 0.16,
      roughness: 0.025,
      metalness: 0.04,
      ior: 1.77,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      specularColor: new THREE.Color('#f4f9ff'),
      envMapIntensity: 1.75,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.materials.mat_glass_obsidian = new THREE.MeshPhysicalMaterial({
      name: 'mat_glass_obsidian',
      color: new THREE.Color('#c8d8f0'),
      transparent: true,
      opacity: 0.16,
      roughness: 0.03,
      metalness: 0.05,
      ior: 1.77,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      specularColor: new THREE.Color('#eef5ff'),
      envMapIntensity: 1.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 大明火午夜黑曜珐琅表盘底材（百达翡丽星空 / 积家暗金级质感）
    this.materials.mat_dial_enamel_obsidian = new THREE.MeshPhysicalMaterial({
      name: 'mat_dial_enamel_obsidian',
      color: new THREE.Color('#0b0e18'),
      transparent: true,
      opacity: 0.88,
      roughness: 0.06,
      metalness: 0.14,
      ior: 1.62,
      clearcoat: 1.0,
      clearcoatRoughness: 0.025,
      specularColor: new THREE.Color('#f0dfb6'),
      envMapIntensity: 1.9,
      depthWrite: true,
    });

    // 铂金拉丝钛钢（暗场高定冷银枪灰质感）
    this.materials.mat_metal_titanium = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_titanium',
      color: new THREE.Color('#94a3b8'),
      metalness: 0.94,
      roughness: 0.18,
      roughnessMap: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.004,
      clearcoat: 0.42,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.55,
    });

    // 宝玑 5N 香槟古金
    this.materials.mat_metal_bronze = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_bronze',
      color: new THREE.Color('#d4af37'),
      metalness: 0.94,
      roughness: 0.15,
      roughnessMap: brushedTex,
      bumpMap: brushedTex,
      bumpScale: 0.005,
      clearcoat: 0.44,
      clearcoatRoughness: 0.10,
      envMapIntensity: 1.60,
    });

    this.materials.mat_inlay_cinnabar = new THREE.MeshPhysicalMaterial({
      name: 'mat_inlay_cinnabar',
      color: new THREE.Color('#b89246'),
      emissive: new THREE.Color('#2c2008'),
      emissiveIntensity: 0.35,
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 0.8,
    });

    // 表界光学晶玻辅材
    this.materials.mat_seal_amethyst_glass = new THREE.MeshPhysicalMaterial({
      name: 'mat_seal_amethyst_glass',
      color: new THREE.Color('#4c5568'),
      transparent: true,
      opacity: 0.72,
      roughness: 0.07,
      metalness: 0.10,
      ior: 1.58,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      specularColor: new THREE.Color('#f0dfb6'),
      envMapIntensity: 2.1,
    });

    // 裏界冰裂黑曜石辅材
    this.materials.mat_seal_ghost_obsidian = new THREE.MeshPhysicalMaterial({
      name: 'mat_seal_ghost_obsidian',
      color: new THREE.Color('#141923'),
      transparent: true,
      opacity: 0.80,
      roughness: 0.09,
      roughnessMap: crackTex,
      bumpMap: crackTex,
      bumpScale: 0.015,
      metalness: 0.12,
      ior: 1.64,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      specularColor: new THREE.Color('#dbe8f8'),
      envMapIntensity: 2.25,
    });
    this.materials.mat_seal_obsidian_glass = this.materials.mat_seal_ghost_obsidian;

    // 碎晶旋涡高反光材质（表界冷银白 + 古青铜高光，里界深钢冷银火彩）
    this.materials.mat_crystal_shard = new THREE.MeshPhysicalMaterial({
      name: 'mat_crystal_shard',
      color: new THREE.Color('#dce5f2'),
      emissive: new THREE.Color('#3b3324'),
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.08,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.90,
      envMapIntensity: 2.2,
    });

    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    const perlageTex = createPerlageTextures();
    const silverMoonTex = createEmbossedSilverMoonTextures();
    const aventurineTex = createAventurineGlassTextures();
    const outerRuneTex = createOuterRailRuneTextures(Math.min(8, maxAniso));
    const lunarSubSurfTex = createLunarSubdialTexture(false, Math.min(8, maxAniso));
    const lunarSubInnTex  = createLunarSubdialTexture(true, Math.min(8, maxAniso));
    this.proceduralTextures.push(
      perlageTex,
      silverMoonTex.map, silverMoonTex.bumpMap, silverMoonTex.roughnessMap,
      aventurineTex.map, aventurineTex.emissiveMap, aventurineTex.roughnessMap,
      outerRuneTex.map, outerRuneTex.bumpMap, outerRuneTex.roughnessMap,
      lunarSubSurfTex, lunarSubInnTex
    );
    this._lunarSubTextures = { surface: lunarSubSurfTex, inner: lunarSubInnTex };

    this.materials.mat_metal_titanium_dark = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_titanium_dark',
      color: new THREE.Color('#2a3345'),
      metalness: 0.92, roughness: 0.20,
      roughnessMap: brushedTex, bumpMap: brushedTex, bumpScale: 0.004,
      clearcoat: 0.42, envMapIntensity: 1.50,
    });

    this.materials.mat_metal_perlage = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_perlage',
      color: new THREE.Color('#8e9cb2'),
      metalness: 0.92, roughness: 0.20,
      roughnessMap: perlageTex, bumpMap: perlageTex, bumpScale: 0.008,
      clearcoat: 0.42, envMapIntensity: 1.55,
    });

    this.materials.mat_metal_bronze_bright = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_bronze_bright',
      color: new THREE.Color('#f0d48a'),
      metalness: 0.94, roughness: 0.10,
      clearcoat: 0.50, envMapIntensity: 1.85,
    });

    this.materials.mat_metal_silver_track = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_silver_track',
      color: new THREE.Color('#cfdbee'),
      metalness: 0.90, roughness: 0.18,
      clearcoat: 0.34, envMapIntensity: 1.95,
    });

    this.materials.mat_metal_blued_steel = new THREE.MeshPhysicalMaterial({
      name: 'mat_metal_blued_steel',
      color: new THREE.Color('#1a3d73'),
      metalness: 0.94, roughness: 0.13,
      clearcoat: 0.65, clearcoatRoughness: 0.08,
      envMapIntensity: 2.25,
    });

    this.materials.mat_screw_slot = new THREE.MeshStandardMaterial({
      name: 'mat_screw_slot',
      color: new THREE.Color('#091224'),
      metalness: 0.6, roughness: 0.6,
    });

    this.materials.mat_reflector_gold = new THREE.MeshPhysicalMaterial({
      name: 'mat_reflector_gold',
      color: new THREE.Color('#f0d494'),
      metalness: 1.0, roughness: 0.05, envMapIntensity: 2.8,
    });

    this.materials.mat_reflector_rhodium = new THREE.MeshPhysicalMaterial({
      name: 'mat_reflector_rhodium',
      color: new THREE.Color('#d6e5f8'),
      metalness: 1.0, roughness: 0.05, envMapIntensity: 2.8,
    });

    // 博物馆级鸽血红宝石 (IOR 1.77，取代廉价亮红灯珠)
    this.materials.mat_gem_ruby = new THREE.MeshPhysicalMaterial({
      name: 'mat_gem_ruby',
      color: new THREE.Color('#6b0a16'),
      emissive: new THREE.Color('#240206'),
      emissiveIntensity: 0.36,
      metalness: 0.04, roughness: 0.03, ior: 1.77,
      clearcoat: 1.0, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.88, envMapIntensity: 2.1,
    });

    // 午夜蓝宝石 (IOR 1.77)
    this.materials.mat_gem_sapphire = new THREE.MeshPhysicalMaterial({
      name: 'mat_gem_sapphire',
      color: new THREE.Color('#0c224e'),
      emissive: new THREE.Color('#040c20'),
      emissiveIntensity: 0.34,
      metalness: 0.05, roughness: 0.03, ior: 1.77,
      clearcoat: 1.0, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.88, envMapIntensity: 2.1,
    });

    // 暖琥珀黄宝石（黄道太阳曜珠 Citrine）
    this.materials.mat_gem_citrine = new THREE.MeshPhysicalMaterial({
      name: 'mat_gem_citrine',
      color: new THREE.Color('#c98824'),
      emissive: new THREE.Color('#422505'),
      emissiveIntensity: 0.42,
      metalness: 0.04, roughness: 0.03, ior: 1.56,
      clearcoat: 1.0, clearcoatRoughness: 0.02,
      transparent: true, opacity: 0.90, envMapIntensity: 2.0,
    });

    // 烟晶黑曜石副宝石
    this.materials.mat_gem_obsidian = new THREE.MeshPhysicalMaterial({
      name: 'mat_gem_obsidian',
      color: new THREE.Color('#141924'),
      metalness: 0.20, roughness: 0.04, ior: 1.54,
      clearcoat: 1.0, clearcoatRoughness: 0.02, envMapIntensity: 2.6,
    });

    this.materials.mat_glass_dome = new THREE.MeshPhysicalMaterial({
      name: 'mat_glass_dome',
      color: new THREE.Color('#eef5ff'),
      transparent: true, opacity: 0.18,
      roughness: 0.025, metalness: 0.05, ior: 1.68, clearcoat: 1.0,
      envMapIntensity: 2.8, depthWrite: false,
    });

    this.materials.mat_glass_edge_fresnel = new THREE.MeshPhysicalMaterial({
      name: 'mat_glass_edge_fresnel',
      color: new THREE.Color('#eef6ff'),
      emissive: new THREE.Color('#b8d6f6'),
      emissiveIntensity: 0.52,
      transparent: true, opacity: 0.62,
      roughness: 0.03, metalness: 0.15, clearcoat: 1.0,
      envMapIntensity: 2.2, depthWrite: false,
    });

    // 赤道游标刻度专用：冰透光学玻璃垫底环
    this.materials.mat_glass_vernier_band = new THREE.MeshPhysicalMaterial({
      name: 'mat_glass_vernier_band',
      color: new THREE.Color('#dce8fa'),
      transparent: true, opacity: 0.19,
      roughness: 0.04, metalness: 0.06, ior: 1.62,
      clearcoat: 1.0, clearcoatRoughness: 0.025,
      envMapIntensity: 1.9, depthWrite: false, side: THREE.DoubleSide,
    });

    // 瑞士高定表壳侧壁专用：清透蓝宝石透视窗玻璃（可直视内部旋转的 96 枚精密渐开线齿环）
    this.materials.mat_case_sapphire_window = new THREE.MeshPhysicalMaterial({
      name: 'mat_case_sapphire_window',
      color: new THREE.Color('#e4f0ff'),
      transparent: true, opacity: 0.15,
      roughness: 0.025, metalness: 0.05, ior: 1.77,
      clearcoat: 1.0, clearcoatRoughness: 0.02,
      envMapIntensity: 1.9, depthWrite: false, side: THREE.DoubleSide,
    });

    this.materials.mat_moon_silver = new THREE.MeshPhysicalMaterial({
      name: 'mat_moon_silver',
      map: silverMoonTex.map,
      bumpMap: silverMoonTex.bumpMap,
      bumpScale: 0.018,
      roughnessMap: silverMoonTex.roughnessMap,
      roughness: 0.52, metalness: 0.84,
      clearcoat: 0.16, clearcoatRoughness: 0.35,
      envMapIntensity: 1.55,
    });

    this.materials.mat_moon_aventurine = new THREE.MeshPhysicalMaterial({
      name: 'mat_moon_aventurine',
      map: aventurineTex.map,
      emissiveMap: aventurineTex.emissiveMap,
      emissive: new THREE.Color('#b8d0f2'),
      emissiveIntensity: 0.55,
      roughnessMap: aventurineTex.roughnessMap,
      roughness: 0.16, metalness: 0.22,
      ior: 1.58, clearcoat: 1.0, clearcoatRoughness: 0.04,
      envMapIntensity: 2.1,
    });

    this.materials.mat_outer_rune_band = new THREE.MeshStandardMaterial({
      name: 'mat_outer_rune_band',
      map: outerRuneTex.map,
      bumpMap: outerRuneTex.bumpMap,
      bumpScale: 0.016,
      roughnessMap: outerRuneTex.roughnessMap,
      roughness: 0.88, metalness: 0.72,
      transparent: true, alphaTest: 0.01, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
  }

  _initAmbientDust() {
    const count = this.performanceMode ? 90 : 180;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 2.0 + Math.random() * 9.5;
      const a = Math.random() * TWO_PI;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 6.5;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const dustCanvas = document.createElement('canvas');
    dustCanvas.width = 32;
    dustCanvas.height = 32;
    const dustCtx = dustCanvas.getContext('2d');
    const dustGrad = dustCtx.createRadialGradient(16, 16, 0, 16, 16, 16);
    dustGrad.addColorStop(0.0, 'rgba(255,255,255,0.92)');
    dustGrad.addColorStop(0.45, 'rgba(255,255,255,0.38)');
    dustGrad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    dustCtx.fillStyle = dustGrad;
    dustCtx.fillRect(0, 0, 32, 32);
    const dustTex = new THREE.CanvasTexture(dustCanvas);
    dustTex.needsUpdate = true;
    this._ambientDustTex = dustTex;
    const m = new THREE.PointsMaterial({
      color: new THREE.Color('#d2ba88'),
      map: dustTex,
      size: 0.048,
      transparent: true,
      opacity: 0.44,
      alphaTest: 0.01,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ambientDust = new THREE.Points(g, m);
    this.scene.add(this.ambientDust);
  }

  _initAstralBokehLayer() {
    // 复用星穹同源 3D 柔焦星斑层（单 Draw Call），在裏界与 10 套 S8_PALETTES 动态联动
    const count = this.performanceMode ? 70 : 140;
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count * 4);
    let s = 48271;
    const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rnd() - 0.5) * 26.0;
      pos[i * 3 + 1] = -0.8 + rnd() * 9.0;
      pos[i * 3 + 2] = -4.5 - rnd() * 9.5;
      seed[i * 4] = rnd() * TWO_PI;
      seed[i * 4 + 1] = 0.55 + rnd() * 1.35;
      seed[i * 4 + 2] = 4.6 + Math.pow(rnd(), 2.2) * 12.0;
      seed[i * 4 + 3] = rnd();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uMode: { value: this.realm === 'inner' ? 1.0 : 0.0 },
        uDpr: { value: this.renderer?.getPixelRatio?.() || 1.0 },
        uTintA: { value: new THREE.Color('#c8d8f8') },
        uTintB: { value: new THREE.Color('#e8d2a2') },
      },
      vertexShader: /* glsl */`
        attribute vec4 aSeed;
        uniform float uTime;
        uniform float uMode;
        uniform float uDpr;
        varying float vAlpha;
        varying float vDefocus;
        varying float vTemp;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.14 * aSeed.y + aSeed.x) * 0.14;
          p.y += cos(uTime * 0.11 * aSeed.y + aSeed.x * 1.3) * 0.10;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vDefocus = clamp(abs(p.z + 8.5) / 6.0, 0.0, 1.0);
          gl_PointSize = aSeed.z * uDpr * (1.0 + vDefocus * 0.75) * (9.5 / max(2.2, -mv.z));
          float realmVis = mix(0.24, 0.85, smoothstep(0.15, 0.85, uMode));
          float tw = 0.56 + 0.44 * sin(uTime * aSeed.y * 1.45 + aSeed.x * 5.0);
          vAlpha = realmVis * tw * (0.42 + 0.36 * (1.0 - vDefocus * 0.45));
          vTemp = aSeed.w;
        }
      `,
      fragmentShader: /* glsl */`
        uniform vec3 uTintA;
        uniform vec3 uTintB;
        varying float vAlpha;
        varying float vDefocus;
        varying float vTemp;
        void main() {
          if (vAlpha < 0.01) discard;
          float r = length(gl_PointCoord - 0.5) * 2.0;
          if (r > 1.0) discard;
          float sharp = exp(-r * r * 7.8);
          float disk = smoothstep(1.0, 0.18, r) * (0.46 + 0.54 * smoothstep(0.32, 0.76, r));
          float intensity = mix(sharp, disk, vDefocus * 0.65);
          vec3 col = mix(uTintA, vec3(1.0, 0.99, 0.97), smoothstep(0.15, 0.55, vTemp));
          col = mix(col, uTintB, smoothstep(0.58, 0.95, vTemp));
          gl_FragColor = vec4(col, intensity * vAlpha * 0.72);
        }
      `,
    });
    this.astralBokeh = new THREE.Points(g, m);
    this.astralBokeh.name = 'tiangong_astral_bokeh';
    this.scene.add(this.astralBokeh);
  }

  _createBrushedMetalTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const s = 114 + Math.floor(Math.sin(y * 0.8) * 9 + (Math.random() - 0.5) * 24);
      ctx.fillStyle = `rgb(${s},${s},${s})`; ctx.fillRect(0, y, 256, 1);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(3, 3);
    this.proceduralTextures.push(tex);
    return tex;
  }

  _createIceCrackTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 512; canvas.height = 512;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#7a7a7a'; ctx.fillRect(0, 0, 512, 512);
    let seed = 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    ctx.strokeStyle = 'rgba(220, 232, 245, 0.42)'; ctx.lineWidth = 1.3;
    for (let i = 0; i < 36; i++) {
      let x = rand() * 512, y = rand() * 512;
      ctx.beginPath(); ctx.moveTo(x, y);
      for (let s = 0; s < 3 + Math.floor(rand() * 5); s++) {
        x += (rand() - 0.5) * 140; y += (rand() - 0.5) * 140; ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    this.proceduralTextures.push(tex);
    return tex;
  }

  _initDialTextures() {
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 8;
    const size = this.performanceMode ? 1024 : 2048;
    try {
      this.dialTexturesBundle = createThreeDialTextures(THREE, { size, anisotropy: Math.min(8, maxAniso) });
    } catch (e) {
      console.warn('[TiangongEngine] createThreeDialTextures 异常:', e);
    }

    const slots = [
      { name: 'mat_dial_core_surface', inner: false },
      { name: 'mat_dial_core_inner', inner: true },
      { name: 'mat_dial_bagua_surface', inner: false },
      { name: 'mat_dial_bagua_inner', inner: true },
      { name: 'mat_dial_xingguan_surface', inner: false },
      { name: 'mat_dial_xingguan_inner', inner: true },
    ];
    for (const s of slots) {
      const ts = resolveDialTextureSet(this.dialTexturesBundle, s.name);
      this.materials[s.name] = new THREE.MeshStandardMaterial({
        name: s.name,
        map: ts?.color || null,
        bumpMap: ts?.bump || null,
        bumpScale: 0.017,
        roughnessMap: ts?.roughness || null,
        roughness: ts?.roughness ? 1.0 : 0.26,
        emissiveMap: ts?.emissive || null,
        emissive: new THREE.Color(s.inner ? '#c8ddf6' : '#e5c785'),
        emissiveIntensity: s.inner ? 0.92 : 0.56,
        metalness: s.inner ? 0.34 : 0.38,
        transparent: true,
        alphaTest: 0.01,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      this.materials[`${s.name}_parallax`] = new THREE.MeshBasicMaterial({
        name: `${s.name}_parallax`,
        map: ts?.color || null,
        color: new THREE.Color(s.inner ? '#8cb0de' : '#c9a962'),
        transparent: true,
        opacity: s.inner ? 0.28 : 0.22,
        alphaTest: 0.02,
        depthWrite: false,
      });
    }
  }

  /* ========================================================================
   * 二、GLB 加载与表盘增强（增设参考视频同款外围发光轨道丝环）
   * ====================================================================== */

  async _loadAllAssets() {
    const loader = new GLTFLoader();
    const withTimeout = (p, ms, label) => Promise.race([
      p,
      new Promise((_, reject) => setTimeout(() => reject(new Error(label + ' 加载超时，请确认通过本地 HTTP 服务打开')), ms))
    ]);
    this._reportProgress(0.45, 'OPTICAL CORE · 凝晶');
    const base = this.options.assetBase || './';
    const [framesG, cryAb, v4Fluorite, v4Crimson] = await withTimeout(Promise.all([
      loader.loadAsync(base + 'assets/models/deck_frames.glb'),
      fetch(base + 'assets/models/dual_crystals_v10.glb').then((r) => {
        if (!r.ok) throw new Error('dual_crystals_v10.glb HTTP ' + r.status);
        return r.arrayBuffer();
      }),
      loadV4CrystalAsset(THREE, base + 'assets/models/fluorite_v4_space.sncry', this.renderer).catch((err) => {
        console.warn('[TiangongEngine] V4 Fluorite .sncry 加载回退:', err?.message || err);
        return null;
      }),
      loadV4CrystalAsset(THREE, base + 'assets/models/crimson_v3_space.sncry', this.renderer).catch((err) => {
        console.warn('[TiangongEngine] v3 Crimson .sncry 加载回退:', err?.message || err);
        return null;
      }),
    ]), 16000, '3D 离线模型资产');
    this.dualCrystalsData = unpackDualCrystalsV10(new Uint8Array(cryAb));
    if (v4Fluorite) {
      this.v4CrystalAssets.fluorite = v4Fluorite;
      this.v4CrystalEnvs.fluorite = createMineralCubeEnv(THREE, this.renderer, 'fluorite');
    }
    if (v4Crimson) {
      this.v4CrystalAssets.crimson = v4Crimson;
      this.v4CrystalEnvs.crimson = createMineralCubeEnv(THREE, this.renderer, 'crimson');
    }
    if (v4Fluorite || v4Crimson) {
      const glCtx = this.renderer.getContext();
      const hasHF = !!(glCtx.getExtension('EXT_color_buffer_float') || glCtx.getExtension('EXT_color_buffer_half_float'));
      const bw = Math.max(64, this.renderer.domElement.width || window.innerWidth);
      const bh = Math.max(64, this.renderer.domElement.height || window.innerHeight);
      this.v4BgRT = new THREE.WebGLRenderTarget(bw, bh, {
        type: hasHF ? THREE.HalfFloatType : THREE.UnsignedByteType,
        format: THREE.RGBAFormat,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      });
    }

    this._reportProgress(0.78, 'ARMILLARY · 铸环');
    const dialScene = this._buildProceduralTiangongDial();
    this._mountDial({ scene: dialScene });

    this.knobFallbackStatus.dragon = false;
    this.knobFallbackStatus.ghost = false;

    this._extractDeckTemplates(framesG);

    // G1: 加载并挂载同源浮空碎晶场（<= 6 Draw Calls，Ch03 黑曜密匣独奏态自动隐藏）
    try {
      let shardGeos = [];
      try {
        const shardsRes = await withTimeout(fetch(base + '../assets/models/sanctuary_shards.glb'), 6000, '浮空碎晶资产');
        if (shardsRes.ok) {
          const shardsAb = await shardsRes.arrayBuffer();
          const parsed = parseShardsGLBBytes(new Uint8Array(shardsAb), THREE);
          shardGeos = parsed?.list ? parsed.list.map((it) => it.geo) : [];
        }
      } catch (fetchErr) {
        console.warn('[TiangongEngine] sanctuary_shards.glb 回退至程序化晶碎:', fetchErr?.message || fetchErr);
      }
      if (!shardGeos.length) {
        shardGeos = [
          new THREE.OctahedronGeometry(0.45, 0),
          new THREE.TetrahedronGeometry(0.50, 0),
          new THREE.OctahedronGeometry(0.32, 0),
        ];
      }
      const sw = Math.max(1, this.container.clientWidth || window.innerWidth);
      const sh = Math.max(1, this.container.clientHeight || window.innerHeight);
      const sdpr = this.renderer?.getPixelRatio?.() || 1;
      this.floatingShards = createFloatingShardsField(THREE, shardGeos, {
        count: 48,
        width: sw,
        height: sh,
        dpr: sdpr,
        bgTexture: this.astralEnv?.getBgTexture?.() || null,
      });
      // 释放临时解析的 76 份未持有原始几何体（场内已克隆其 6 个原型）
      shardGeos.forEach((g) => g?.dispose?.());
      this.floatingShards.setPalette(this.astralEnv?.getPalette?.());
      this.scene.add(this.floatingShards.group);
    } catch (e) {
      console.warn('[TiangongEngine] FloatingShards 初始化异常:', e);
    }
  }

  /**
   * 构筑 100% 契约合规的精工五层天工浑天玄仪机械表盘（V10 定稿）：
   * - P0 径向零遮挡 + 四通道粗糙度贴图
   * - P1 双轨立体桁架（H=0.48）+ 方案 A 侧抱耳扣（顶面 360° 廿四节气回纹零遮挡贯通）+ 宝石点位5侧壁长条红宝
   * - P2 左前8:30分体银月×砂金石月相副盘 + 右后2:00三真齿陀飞轮（已取消游丝）+ 鱼鳞纹镂空窗格桥臂
   * - P4 玻璃双层视差 + 切割亮边 + 复杂双护桥多切面红/蓝宝石表冠
   */
  _buildProceduralTiangongDial() {
    const root = new THREE.Group();
    root.name = 'root_tiangong_dial';
    const M = this.materials;
    const dm = this.dialMechanics;
    const dummy = new THREE.Object3D();

    const makePlanarAnnulus = (rIn, rOut, uvOuterR, yOff, flipFace, seg = 128) => {
      const g = new THREE.RingGeometry(Math.max(0.0001, rIn), rOut, seg, 1);
      g.rotateX(-Math.PI / 2);
      if (flipFace) g.rotateX(Math.PI);
      const pos = g.attributes.position;
      const uv = g.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        const u = 0.5 + x / (2 * uvOuterR);
        const v = flipFace ? (0.5 - z / (2 * uvOuterR)) : (0.5 + z / (2 * uvOuterR));
        uv.setXY(i, u, v);
      }
      uv.needsUpdate = true;
      g.translate(0, yOff, 0);
      return g;
    };

    const makeBevelRing = (rIn, rOut, halfH, mat, seg = 128, bevelScale = 1.0) => {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, rOut, 0, TWO_PI, false);
      if (rIn > 0.01) {
        const hole = new THREE.Path();
        hole.absarc(0, 0, rIn, 0, TWO_PI, true);
        shape.holes.push(hole);
      }
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: halfH * 2,
        bevelEnabled: true,
        bevelThickness: Math.min(0.018, halfH * 0.34) * bevelScale,
        bevelSize: Math.min(0.022, (rOut - rIn) * 0.22) * bevelScale,
        bevelSegments: 2,
        curveSegments: seg,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -halfH, 0);
      return new THREE.Mesh(g, mat);
    };

    const addEngravedPair = (parent, rIn, rOut, yTop, slotSurf, slotInn, nameSurf, nameInn) => {
      const mSurf = new THREE.Mesh(makePlanarAnnulus(rIn, rOut, rOut, yTop, false), M[slotSurf]);
      mSurf.name = nameSurf;
      const mInn  = new THREE.Mesh(makePlanarAnnulus(rIn, rOut, rOut, -yTop, true), M[slotInn]);
      mInn.name = nameInn;
      parent.add(mSurf, mInn);

      const pDepth = 0.018;
      const pSurf = new THREE.Mesh(makePlanarAnnulus(rIn, rOut, rOut, yTop - pDepth, false), M[`${slotSurf}_parallax`]);
      const pInn  = new THREE.Mesh(makePlanarAnnulus(rIn, rOut, rOut, -(yTop - pDepth), true), M[`${slotInn}_parallax`]);
      parent.add(pSurf, pInn);
      dm.parallaxMeshes.push(pSurf, pInn);
    };

    const addGlassEdgeRims = (parent, rIn, rOut, halfH) => {
      const rimIn  = makeBevelRing(rIn, rIn + 0.012, halfH * 0.92, M.mat_glass_edge_fresnel, 128, 0.4);
      const rimOut = makeBevelRing(rOut - 0.012, rOut, halfH * 0.92, M.mat_glass_edge_fresnel, 128, 0.4);
      parent.add(rimIn, rimOut);
      dm.glassRimMeshes.push(rimIn, rimOut);
    };

    // ======================================================================
    // LAYER 1: 核心光学镜台 (R = 0..2.22, y = ±0.132, 12×2 烤蓝钢微螺钉)
    // ======================================================================
    const layer1 = new THREE.Group();
    layer1.name = 'layer1_core_pedestal';
    layer1.add(new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.12, 0.23, 128), M.mat_dial_enamel_obsidian || M.mat_glass_optical));
    layer1.add(makeBevelRing(2.08, 2.22, 0.132, M.mat_metal_bronze, 128));
    layer1.add(makeBevelRing(2.05, 2.10, 0.136, M.mat_metal_titanium, 96, 0.7));

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TWO_PI + Math.PI / 12;
      const sx = Math.cos(a) * 2.155, sz = Math.sin(a) * 2.155;
      for (const sgn of [1, -1]) {
        const sc = createBluedSteelScrew(0.027, 0.022, M.mat_metal_blued_steel, M.mat_screw_slot, sgn);
        sc.position.set(sx, sgn * 0.136, sz);
        sc.rotation.y = -a + 0.35;
        layer1.add(sc);
      }
    }

    addEngravedPair(layer1, 0.001, 2.09, 0.120, 'mat_dial_core_surface', 'mat_dial_core_inner', 'core_mirror_surface', 'core_mirror_inner');

    const sockD = new THREE.Object3D(); sockD.name = 'socket_seal_dragon'; sockD.position.y = 0.14;
    const sockG = new THREE.Object3D(); sockG.name = 'socket_seal_ghost';  sockG.position.y = -0.14;
    layer1.add(sockD, sockG);
    root.add(layer1);

    // ======================================================================
    // LAYER 2: 浑天双轴陀螺仪槽 (R = 2.24..2.40, 几何云气卡榫耳 + 红/蓝宝石柱承)
    // ======================================================================
    const layer2 = new THREE.Group();
    layer2.name = 'layer2_gimbal_arcs';
    layer2.add(makeBevelRing(2.26, 2.38, 0.036, M.mat_metal_titanium, 128, 0.8));
    layer2.add(makeBevelRing(2.29, 2.35, 0.052, M.mat_metal_bronze, 128, 0.7));

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TWO_PI;
      const g = new THREE.Group();
      g.rotation.y = a;

      const lugBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.125, 0.13), M.mat_metal_titanium_dark);
      lugBase.position.set(2.32, 0, 0);
      const lugFlange = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.142, 0.19), M.mat_metal_bronze);
      lugFlange.position.set(2.32, 0, 0);
      const lugCap = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.150, 0.24), M.mat_metal_titanium);
      lugCap.position.set(2.32, 0, 0);
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.23, 14), M.mat_metal_bronze_bright);
      pin.rotation.z = Math.PI / 2;
      pin.position.set(2.32, 0, 0);
      g.add(lugBase, lugFlange, lugCap, pin);

      // 宝石点位 2：表界鸽血红宝石柱承 (+Y) / 裏界午夜蓝宝石柱承 (-Y)
      const topRuby = createGemBearingAssembly({
        radius: 0.044, gemMat: M.mat_gem_ruby, reflectorMat: M.mat_reflector_gold,
        chatonMat: M.mat_metal_bronze_bright, bluedMat: M.mat_metal_blued_steel, slotMat: M.mat_screw_slot,
        sign: 1, withScrews: false,
      });
      topRuby.position.set(2.32, 0.076, 0);

      const botSapphire = createGemBearingAssembly({
        radius: 0.044, gemMat: M.mat_gem_sapphire, reflectorMat: M.mat_reflector_rhodium,
        chatonMat: M.mat_metal_silver_track, bluedMat: M.mat_metal_blued_steel, slotMat: M.mat_screw_slot,
        sign: -1, withScrews: false,
      });
      botSapphire.position.set(2.32, -0.076, 0);
      g.add(topRuby, botSapphire);

      for (const sgn of [1, -1]) {
        const ptr = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.105, 4), M.mat_metal_bronze_bright);
        ptr.rotation.z = -Math.PI / 2;
        ptr.position.set(2.415, sgn * 0.088, 0);
        g.add(ptr);
      }
      layer2.add(g);
    }

    for (const sideAngle of [0, Math.PI]) {
      for (const sgn of [1, -1]) {
        const pts = [];
        for (let k = 0; k <= 24; k++) {
          const t = (k / 24) * 2 - 1;
          const ang = sideAngle + t * 0.42;
          const yArch = sgn * (0.055 + Math.cos(t * Math.PI * 0.5) * 0.12);
          pts.push(new THREE.Vector3(Math.cos(ang) * 2.32, yArch, Math.sin(ang) * 2.32));
        }
        layer2.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.017, 8, false), M.mat_metal_bronze));
      }
    }
    root.add(layer2);

    // ======================================================================
    // LAYER 3: 八卦奇门旋转环 (R = 2.41..3.74, 贴图 2.48..3.66 零遮挡!)
    // ======================================================================
    const layer3 = new THREE.Group();
    layer3.name = 'layer3_bagua_qimen';
    layer3.add(makeBevelRing(2.46, 3.68, 0.056, M.mat_dial_enamel_obsidian || M.mat_glass_optical, 128, 0.7));
    addGlassEdgeRims(layer3, 2.46, 3.68, 0.056);
    layer3.add(makeBevelRing(2.41, 2.48, 0.072, M.mat_metal_titanium, 128, 0.8));
    layer3.add(makeBevelRing(3.66, 3.74, 0.082, M.mat_metal_bronze, 128, 0.9));

    const studGeom = new THREE.CylinderGeometry(0.025, 0.032, 0.174, 8);
    const studInst = new THREE.InstancedMesh(studGeom, M.mat_metal_bronze_bright, 8);
    for (let i = 0; i < 8; i++) {
      const a = ((i * 45 + 22.5) * Math.PI) / 180;
      dummy.position.set(Math.cos(a) * 3.70, 0, Math.sin(a) * 3.70);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      studInst.setMatrixAt(i, dummy.matrix);
    }
    studInst.instanceMatrix.needsUpdate = true;
    layer3.add(studInst);

    addEngravedPair(layer3, 2.48, 3.66, 0.062, 'mat_dial_bagua_surface', 'mat_dial_bagua_inner', 'ring_bagua_surface', 'ring_bagua_inner');
    root.add(layer3);

    // ======================================================================
    // LAYER 4: 二十八宿星官差速齿环 (R = 3.77..5.145, 贴图 3.84..4.98 零遮挡!)
    // ======================================================================
    const layer4 = new THREE.Group();
    layer4.name = 'layer4_xingguan_gears';
    layer4.add(makeBevelRing(3.82, 5.02, 0.038, M.mat_dial_enamel_obsidian || M.mat_glass_obsidian, 128, 0.6));
    addGlassEdgeRims(layer4, 3.82, 5.02, 0.038);
    layer4.add(makeBevelRing(3.77, 3.84, 0.064, M.mat_metal_titanium, 128, 0.8));
    layer4.add(makeBevelRing(4.98, 5.07, 0.070, M.mat_metal_bronze, 128, 0.85));

    const toothShape = new THREE.Shape();
    toothShape.moveTo(0, -0.026);
    toothShape.lineTo(0.088, -0.015);
    toothShape.lineTo(0.088,  0.015);
    toothShape.lineTo(0,  0.026);
    toothShape.closePath();
    const toothGeom = new THREE.ExtrudeGeometry(toothShape, {
      depth: 0.076, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.005, bevelSegments: 1,
    });
    toothGeom.rotateX(-Math.PI / 2);
    toothGeom.translate(0, -0.038, 0);

    const teethInst = new THREE.InstancedMesh(toothGeom, M.mat_metal_titanium, 96);
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * TWO_PI;
      dummy.position.set(Math.cos(a) * 5.06, 0, Math.sin(a) * 5.06);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      teethInst.setMatrixAt(i, dummy.matrix);
    }
    teethInst.instanceMatrix.needsUpdate = true;
    layer4.add(teethInst);

    addEngravedPair(layer4, 3.84, 4.98, 0.045, 'mat_dial_xingguan_surface', 'mat_dial_xingguan_inner', 'ring_xingguan_surface', 'ring_xingguan_inner');
    root.add(layer4);

    // ======================================================================
    // LAYER 5: P1 双轨立体桁架 + 方案 A 侧抱耳扣（顶面 360° 廿四节气回纹零遮挡）+ 侧壁长条红宝
    // ======================================================================
    const layer5 = new THREE.Group();
    layer5.name = 'layer5_outer_rail';
    // 内侧上下阶梯护唇（留空中段 y ∈ [-0.095, +0.095]，确保透过蓝宝石侧窗可直视内侧 96 枚旋转齿环！）
    const innerLipTop = makeBevelRing(5.16, 5.24, 0.022, M.mat_metal_titanium_dark, 128, 0.6);
    innerLipTop.position.y = 0.125;
    const innerLipBot = makeBevelRing(5.16, 5.24, 0.022, M.mat_metal_titanium_dark, 128, 0.6);
    innerLipBot.position.y = -0.125;
    layer5.add(innerLipTop, innerLipBot);

    const upperRail = makeBevelRing(5.18, 5.46, 0.046, M.mat_metal_titanium, 128, 0.9);
    upperRail.position.y = 0.185;
    const lowerRail = makeBevelRing(5.18, 5.46, 0.046, M.mat_metal_titanium, 128, 0.9);
    lowerRail.position.y = -0.185;
    layer5.add(upperRail, lowerRail);

    const upperLip = makeBevelRing(5.22, 5.48, 0.015, M.mat_metal_bronze, 128, 0.7);
    upperLip.position.y = 0.232;
    const lowerLip = makeBevelRing(5.22, 5.48, 0.015, M.mat_metal_bronze, 128, 0.7);
    lowerLip.position.y = -0.232;
    layer5.add(upperLip, lowerLip);

    // 顶/底面 360° 整圈贯通阴刻「宋代回纹 + 廿四节气微篆」（y = ±0.251，方案 A 下零任何构件穿插！）
    const topRunes = new THREE.Mesh(makePlanarAnnulus(5.19, 5.47, 5.47, 0.251, false, 144), M.mat_outer_rune_band);
    const botRunes = new THREE.Mesh(makePlanarAnnulus(5.19, 5.47, 5.47, -0.251, true, 144), M.mat_outer_rune_band);
    layer5.add(topRunes, botRunes);

    // ======================================================================
    // 【方案 1 · 瑞士高定表壳侧壁】：取消 48 根 X 斜拉工业杆与 24 根细柱，
    //   改用「深石墨钛钢钱币滚花凹槽腰身 + 12 扇古铜倒角蓝宝石透视窗 + 侧壁烤蓝钢微螺钉」
    // ======================================================================
    // 1) 上/下内收表壳腰槽环（y = ±0.118, 承托钱币滚花纹）
    const waistUpper = makeBevelRing(5.24, 5.412, 0.027, M.mat_metal_titanium_dark, 144, 0.5);
    waistUpper.position.y = 0.118;
    const waistLower = makeBevelRing(5.24, 5.412, 0.027, M.mat_metal_titanium_dark, 144, 0.5);
    waistLower.position.y = -0.118;
    layer5.add(waistUpper, waistLower);

    // 2) 瑞士钱币滚花纹 (Coin-Edge Fluting)：上下腰槽细密滚花 + 桥墩两侧通高竖向滚花壁柱
    const fluteBandGeom = new THREE.BoxGeometry(0.018, 0.048, 0.016);
    const fluteFullGeom = new THREE.BoxGeometry(0.022, 0.285, 0.018);
    const bandFluteMatrices = [];
    const fullFluteMatrices = [];
    const totalFlutes = 216;
    for (let i = 0; i < totalFlutes; i++) {
      const deg = (i / totalFlutes) * 360;
      const mod30 = ((deg % 30) + 30) % 30;
      const distPier = Math.min(mod30, 30 - mod30);
      // 避开桥墩正中（±1.6°）
      if (distPier < 1.6) continue;
      const a = deg * DEG2RAD;
      if (distPier <= 5.4) {
        // 桥墩左右紧邻的通高钱币纹表壳肩壁（±1.6°..±5.4°）
        dummy.position.set(Math.cos(a) * 5.418, 0, Math.sin(a) * 5.418);
        dummy.rotation.set(0, -a, 0);
        dummy.updateMatrix();
        fullFluteMatrices.push(dummy.matrix.clone());
      } else {
        // 透视窗上下方的精致腰槽钱币纹
        for (const sy of [1, -1]) {
          dummy.position.set(Math.cos(a) * 5.418, sy * 0.118, Math.sin(a) * 5.418);
          dummy.rotation.set(0, -a, 0);
          dummy.updateMatrix();
          bandFluteMatrices.push(dummy.matrix.clone());
        }
      }
    }
    const bandFluteInst = new THREE.InstancedMesh(fluteBandGeom, M.mat_metal_titanium, bandFluteMatrices.length);
    bandFluteMatrices.forEach((m, idx) => bandFluteInst.setMatrixAt(idx, m));
    bandFluteInst.instanceMatrix.needsUpdate = true;

    const fullFluteInst = new THREE.InstancedMesh(fluteFullGeom, M.mat_metal_titanium, fullFluteMatrices.length);
    fullFluteMatrices.forEach((m, idx) => fullFluteInst.setMatrixAt(idx, m));
    fullFluteInst.instanceMatrix.needsUpdate = true;
    layer5.add(bandFluteInst, fullFluteInst);

    // 3) 12 扇弧形长腰圆「烟熏蓝宝石透视窗」+ 古青铜倒角窗框 + 侧壁烤蓝钢微螺钉（位于每 30° 桥墩正中 15°±8.2°）
    const winHalfDeg = 8.0;
    const winSpanRad = (winHalfDeg * 2) * DEG2RAD;
    const winPaneGeom = createSolidArcGeometry(5.365, 5.392, 0.168, -winSpanRad * 0.5, winSpanRad * 0.5, 20);
    const winSillGeom = createSolidArcGeometry(5.352, 5.424, 0.018, -winSpanRad * 0.5 - 0.008, winSpanRad * 0.5 + 0.008, 20);
    const winMullionGeom = new THREE.BoxGeometry(0.068, 0.194, 0.032);
    const winShoulderGeom = new THREE.BoxGeometry(0.056, 0.270, 0.052);

    for (let i = 0; i < 12; i++) {
      const bayMidDeg = i * 30 + 15;
      const bayGrp = new THREE.Group();
      // createSolidArcGeometry 的角度 a 映射到 (cos(a), 0, -sin(a))，绕 Y 旋转 +bayMidRad 对齐每扇窗中心
      bayGrp.rotation.y = bayMidDeg * DEG2RAD;

      // 弧形烟熏蓝宝石透视窗玻璃（可穿透看到内侧旋转的 96 齿环）
      const pane = new THREE.Mesh(winPaneGeom, M.mat_case_sapphire_window);
      bayGrp.add(pane);

      // 上/下古青铜倒角窗框压条
      const sillTop = new THREE.Mesh(winSillGeom, M.mat_metal_bronze_bright);
      sillTop.position.y = 0.088;
      const sillBot = new THREE.Mesh(winSillGeom, M.mat_metal_bronze_bright);
      sillBot.position.y = -0.088;
      bayGrp.add(sillTop, sillBot);

      // 左/右古青铜竖挺 + 深灰表壳实体肩柱 + 水平径向烤蓝钢固定微螺钉
      for (const sgn of [-1, 1]) {
        const edgeA = sgn * (winHalfDeg * DEG2RAD);
        const mullion = new THREE.Mesh(winMullionGeom, M.mat_metal_bronze);
        mullion.position.set(Math.cos(edgeA) * 5.388, 0, -Math.sin(edgeA) * 5.388);
        mullion.rotation.y = edgeA;
        bayGrp.add(mullion);

        const shA = sgn * ((winHalfDeg + 1.4) * DEG2RAD);
        const shoulder = new THREE.Mesh(winShoulderGeom, M.mat_metal_titanium_dark);
        shoulder.position.set(Math.cos(shA) * 5.388, 0, -Math.sin(shA) * 5.388);
        shoulder.rotation.y = shA;
        bayGrp.add(shoulder);

        const scA = sgn * ((winHalfDeg + 1.4) * DEG2RAD);
        const sc = createBluedSteelScrew(0.019, 0.018, M.mat_metal_blued_steel, M.mat_screw_slot, 1);
        sc.position.set(Math.cos(scA) * 5.424, 0, -Math.sin(scA) * 5.424);
        sc.rotation.set(0, scA, -Math.PI * 0.5);
        bayGrp.add(sc);
      }

      layer5.add(bayGrp);
    }

    // 【方案 A】：12 组内嵌桥墩（|y| <= 0.185）+ 外侧壁下沉式「侧抱钛钢耳扣」（|y| <= 0.223 < 0.232 青铜顶面！）
    const pierGeom = new THREE.BoxGeometry(0.28, 0.37, 0.088);
    const pierInst = new THREE.InstancedMesh(pierGeom, M.mat_metal_bronze, 12);
    const sideClaspOutGeom = new THREE.BoxGeometry(0.068, 0.056, 0.145);
    const sideClaspOutInst = new THREE.InstancedMesh(sideClaspOutGeom, M.mat_metal_titanium_dark, 24);
    const sideClaspInGeom = new THREE.BoxGeometry(0.045, 0.046, 0.120);
    const sideClaspInInst = new THREE.InstancedMesh(sideClaspInGeom, M.mat_metal_titanium_dark, 24);
    const baguetteGeom = createBaguetteGemGeometry(0.050, 0.21, 0.028);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TWO_PI;
      dummy.position.set(Math.cos(a) * 5.32, 0, Math.sin(a) * 5.32);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      pierInst.setMatrixAt(i, dummy.matrix);

      // 外侧抱边耳扣（止于 y = ±0.223，绝对不翻越顶面截断节气文字）
      dummy.position.set(Math.cos(a) * 5.465,  0.195, Math.sin(a) * 5.465); dummy.updateMatrix(); sideClaspOutInst.setMatrixAt(i * 2, dummy.matrix);
      dummy.position.set(Math.cos(a) * 5.465, -0.195, Math.sin(a) * 5.465); dummy.updateMatrix(); sideClaspOutInst.setMatrixAt(i * 2 + 1, dummy.matrix);

      // 内侧微托耳扣（y = ±0.165）
      dummy.position.set(Math.cos(a) * 5.175,  0.165, Math.sin(a) * 5.175); dummy.updateMatrix(); sideClaspInInst.setMatrixAt(i * 2, dummy.matrix);
      dummy.position.set(Math.cos(a) * 5.175, -0.165, Math.sin(a) * 5.175); dummy.updateMatrix(); sideClaspInInst.setMatrixAt(i * 2 + 1, dummy.matrix);

      // 宝石点位 5：0° / 90° / 180° / 270° 四正桥墩侧壁垂直镶嵌长条梯形切工鸽血红宝石
      if (i % 3 === 0) {
        const bgGrp = new THREE.Group();
        bgGrp.position.set(Math.cos(a) * 5.478, 0, Math.sin(a) * 5.478);
        bgGrp.rotation.y = -a + Math.PI * 0.5;

        const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.078, 0.255, 0.032), M.mat_metal_bronze_bright);
        const mirrorBack = new THREE.Mesh(new THREE.PlaneGeometry(0.056, 0.22), M.mat_reflector_gold);
        mirrorBack.position.z = 0.012;
        const baguette = new THREE.Mesh(baguetteGeom, M.mat_gem_ruby);
        baguette.position.z = 0.020;

        for (const sy of [-1, 1]) {
          const claw = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.018, 0.044), M.mat_metal_blued_steel);
          claw.position.set(0, sy * 0.118, 0.010);
          bgGrp.add(claw);
        }
        bgGrp.add(bezel, mirrorBack, baguette);
        layer5.add(bgGrp);
      }
    }
    pierInst.instanceMatrix.needsUpdate = true;
    sideClaspOutInst.instanceMatrix.needsUpdate = true;
    sideClaspInInst.instanceMatrix.needsUpdate = true;
    layer5.add(pierInst, sideClaspOutInst, sideClaspInInst);

    // ======================================================================
    // P4 + 宝石点位 3：左右复杂表冠双护桥交互翻转拨片（16切面鸽血红宝 / 午夜蓝宝）
    // ======================================================================
    const makeCrownTab = (name, xSign, ySign, mainMat, accentMat, gemMat, reflectorMat) => {
      const g = new THREE.Group();
      g.name = name;
      g.position.set(xSign * 5.44, 0, 0);

      for (const zSgn of [-1, 1]) {
        const guardShape = new THREE.Shape();
        guardShape.moveTo(0, 0);
        guardShape.lineTo(xSign * 0.42, zSgn * 0.16);
        guardShape.lineTo(xSign * 0.34, zSgn * 0.36);
        guardShape.lineTo(0, zSgn * 0.44);
        guardShape.closePath();
        const guardGeom = new THREE.ExtrudeGeometry(guardShape, {
          depth: 0.16, bevelEnabled: true, bevelThickness: 0.018, bevelSize: 0.014, bevelSegments: 2,
        });
        guardGeom.rotateX(-Math.PI / 2);
        guardGeom.translate(0, -0.08, 0);
        const guardMesh = new THREE.Mesh(guardGeom, accentMat);
        guardMesh.userData.isCrownMainFrame = true;
        g.add(guardMesh);

        for (const ys of [1, -1]) {
          const sc = createBluedSteelScrew(0.022, 0.018, M.mat_metal_blued_steel, M.mat_screw_slot, ys);
          sc.position.set(xSign * 0.16, ys * 0.095, zSgn * 0.25);
          g.add(sc);
        }
      }

      const frameTop = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.040, 0.34), mainMat);
      frameTop.position.set(xSign * 0.22, 0.115, 0);
      frameTop.userData.isCrownMainFrame = true;
      const frameBot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.040, 0.34), mainMat);
      frameBot.position.set(xSign * 0.22, -0.115, 0);
      frameBot.userData.isCrownMainFrame = true;
      g.add(frameTop, frameBot);

      const crownCore = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 0.15, 24), mainMat);
      crownCore.rotation.z = Math.PI / 2;
      crownCore.position.set(xSign * 0.46, 0, 0);
      crownCore.userData.isCrownMainFrame = true;
      g.add(crownCore);

      const fluteGeom = new THREE.BoxGeometry(0.135, 0.018, 0.022);
      const fluteInst = new THREE.InstancedMesh(fluteGeom, M.mat_metal_bronze_bright, 20);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * TWO_PI;
        dummy.position.set(xSign * 0.46, Math.cos(a) * 0.148, Math.sin(a) * 0.148);
        dummy.rotation.set(a, 0, 0);
        dummy.updateMatrix();
        fluteInst.setMatrixAt(i, dummy.matrix);
      }
      fluteInst.instanceMatrix.needsUpdate = true;
      g.add(fluteInst);

      const gemPivot = new THREE.Group();
      gemPivot.position.set(xSign * 0.24, ySign * 0.005, 0);
      const facetedGem = new THREE.Mesh(createFacetedCrownGemGeometry(0.088, 0.125), gemMat);
      const innerCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.036, 0), reflectorMat);
      gemPivot.add(facetedGem, innerCore);
      g.add(gemPivot);
      dm.crownJewels.push(gemPivot);

      return g;
    };

    layer5.add(makeCrownTab('tab_surface',  1,  1, M.mat_metal_bronze, M.mat_metal_titanium, M.mat_gem_ruby, M.mat_reflector_gold));
    layer5.add(makeCrownTab('tab_inner',   -1, -1, M.mat_metal_titanium, M.mat_metal_bronze, M.mat_gem_sapphire, M.mat_reflector_rhodium));
    root.add(layer5);

    // ======================================================================
    // P2-A: 左前 8:30 · 双材质分体「浮雕银月 × 午夜砂金石」月相副盘 + 镂空桥臂
    // ======================================================================
    {
      const moonRoot = new THREE.Group();
      moonRoot.name = 'p2_lunar_complication';
      const angle = 142 * DEG2RAD;
      const rCenter = 4.02;
      const cx = Math.cos(angle) * rCenter, cz = Math.sin(angle) * rCenter;

      // 桥臂起于副盘外缘 r=4.80，榫接嵌入 Layer 5 内壁 r=5.21（所有 4 颗烤蓝钢螺钉位于 4.88 & 5.11 全裸露，零压顶面节气！）
      const bStart = 0.78, bEnd = 5.21 - rCenter;
      const bridgeSpan = bEnd - bStart;
      const skelBridgeGeom = createSkeletonBridgeGeometry(bridgeSpan, 0.46, 0.54, 0.044);

      for (const sgn of [1, -1]) {
        const g = new THREE.Group();
        g.position.set(cx, sgn * 0.168, cz);

        const bridgeGrp = new THREE.Group();
        bridgeGrp.rotation.y = -angle;
        const bridgeMesh = new THREE.Mesh(skelBridgeGeom, M.mat_metal_perlage);
        bridgeMesh.position.set(bStart, -sgn * 0.015, 0);
        const rib = new THREE.Mesh(new THREE.BoxGeometry(bridgeSpan * 0.86, 0.022, 0.036), M.mat_metal_bronze);
        rib.position.set(bStart + bridgeSpan * 0.48, sgn * 0.010, 0);
        const clampEnd = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.058, 0.58), M.mat_metal_bronze);
        clampEnd.position.set(bEnd - 0.06, -sgn * 0.008, 0);
        bridgeGrp.add(bridgeMesh, rib, clampEnd);

        for (const [sx, sz] of [[bEnd - 0.10, 0.21], [bEnd - 0.10, -0.21], [bStart + 0.08, 0.18], [bStart + 0.08, -0.18]]) {
          const sc = createBluedSteelScrew(0.023, 0.022, M.mat_metal_blued_steel, M.mat_screw_slot, sgn);
          sc.position.set(sx, sgn * 0.024, sz);
          bridgeGrp.add(sc);
        }
        g.add(bridgeGrp);

        g.add(makeBevelRing(0.66, 0.78, 0.055, M.mat_metal_bronze, 64, 0.9));
        g.add(makeBevelRing(0.77, 0.83, 0.036, M.mat_metal_titanium_dark, 64, 0.7));

        const plateMat = new THREE.MeshStandardMaterial({
          map: sgn > 0 ? this._lunarSubTextures.surface : this._lunarSubTextures.inner,
          metalness: 0.48, roughness: 0.34, side: THREE.DoubleSide,
        });
        this.materials[`mat_lunar_subplate_${sgn > 0 ? 's' : 'i'}`] = plateMat;
        const plate = new THREE.Mesh(new THREE.CircleGeometry(0.67, 64), plateMat);
        plate.rotation.x = sgn > 0 ? -Math.PI / 2 : Math.PI / 2;
        plate.position.y = -sgn * 0.018;
        g.add(plate);

        // 分体月相球：浮雕铂银半球 + 午夜砂金石半球 + 实体古青铜赤道箍 + 4 定位销
        const moonPivot = new THREE.Group();
        moonPivot.position.y = sgn * 0.032;
        const mr = 0.255;
        moonPivot.add(
          new THREE.Mesh(new THREE.SphereGeometry(mr, 40, 28, 0, Math.PI, 0, Math.PI), M.mat_moon_silver),
          new THREE.Mesh(new THREE.SphereGeometry(mr, 40, 28, Math.PI, Math.PI, 0, Math.PI), M.mat_moon_aventurine)
        );
        const seamHoop = new THREE.Mesh(new THREE.TorusGeometry(mr + 0.005, 0.011, 10, 48), M.mat_metal_bronze_bright);
        seamHoop.scale.set(1, 1, 0.65);
        moonPivot.add(seamHoop);

        for (let k = 0; k < 4; k++) {
          const ka = (k / 4) * TWO_PI + Math.PI * 0.25;
          const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.026, 8), M.mat_metal_bronze);
          pin.position.set(Math.cos(ka) * (mr + 0.006), Math.sin(ka) * (mr + 0.006), 0);
          pin.rotation.z = ka - Math.PI * 0.5;
          moonPivot.add(pin);
        }
        g.add(moonPivot);
        dm.moonAssemblies.push({ mesh: moonPivot, sign: sgn });

        const occArc = new THREE.Mesh(createSolidArcGeometry(0.275, 0.425, 0.026, -Math.PI * 0.42, Math.PI * 0.42, 32), M.mat_metal_bronze_bright);
        occArc.position.y = sgn * 0.088;
        g.add(occArc);

        const handGrp = new THREE.Group();
        handGrp.position.y = sgn * 0.072;
        const handBlade = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.20, 4), M.mat_metal_bronze_bright);
        handBlade.rotation.z = -Math.PI / 2;
        handBlade.position.set(0.51, 0, 0);
        handGrp.add(handBlade);
        g.add(handGrp);
        dm.moonHands.push({ mesh: handGrp, sign: sgn });

        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.68, 40, 16, 0, TWO_PI, 0, Math.PI * 0.24), M.mat_glass_dome);
        dome.position.y = -sgn * 0.48;
        if (sgn < 0) dome.rotation.x = Math.PI;
        g.add(dome);

        moonRoot.add(g);
      }
      root.add(moonRoot);
    }

    // ======================================================================
    // P2-B: 右后 2:00 · 节气游星陀飞轮（三真齿啮合 + 鸽血红宝石轴承 + 鱼鳞纹夹板，已取消游丝！）
    // ======================================================================
    {
      const tourbRoot = new THREE.Group();
      tourbRoot.name = 'p2_tourbillon_complication';
      const angle = -38 * DEG2RAD;
      const rCenter = 4.08;
      const cx = Math.cos(angle) * rCenter, cz = Math.sin(angle) * rCenter;

      const gSunGeom = createSpurGearGeometry(18, 0.35, 0.036, 0.038, 0.065, 0.040, 5);
      const gPl1Geom = createSpurGearGeometry(12, 0.233, 0.034, 0.036, 0.045, 0.038, 4);
      const gPl2Geom = createSpurGearGeometry(10, 0.194, 0.032, 0.034, 0.040, 0.036, 4);

      const bStart = 0.82, bEnd = 5.21 - rCenter;
      const bridgeSpan = bEnd - bStart;
      const skelBridgeGeom = createSkeletonBridgeGeometry(bridgeSpan, 0.52, 0.60, 0.044);

      for (const sgn of [1, -1]) {
        const g = new THREE.Group();
        g.position.set(cx, sgn * 0.162, cz);

        const anchorGrp = new THREE.Group();
        anchorGrp.rotation.y = -angle;
        const bridgeMesh = new THREE.Mesh(skelBridgeGeom, M.mat_metal_perlage);
        bridgeMesh.position.set(bStart, -sgn * 0.016, 0);
        const rib = new THREE.Mesh(new THREE.BoxGeometry(bridgeSpan * 0.86, 0.022, 0.038), M.mat_metal_bronze);
        rib.position.set(bStart + bridgeSpan * 0.48, sgn * 0.010, 0);
        const clampBlk = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.060, 0.62), M.mat_metal_bronze);
        clampBlk.position.set(bEnd - 0.06, -sgn * 0.008, 0);
        anchorGrp.add(bridgeMesh, rib, clampBlk);

        for (const [sx, sz] of [[bEnd - 0.09, 0.22], [bEnd - 0.09, -0.22], [bStart + 0.08, 0.20], [bStart + 0.08, -0.20]]) {
          const sc = createBluedSteelScrew(0.023, 0.022, M.mat_metal_blued_steel, M.mat_screw_slot, sgn);
          sc.position.set(sx, sgn * 0.024, sz);
          anchorGrp.add(sc);
        }
        g.add(anchorGrp);

        g.add(makeBevelRing(0.76, 0.88, 0.048, M.mat_metal_perlage, 64, 0.85));
        g.add(makeBevelRing(0.73, 0.77, 0.058, M.mat_metal_bronze, 64, 0.75));

        // 3 枚精确啮合镂空真齿齿轮（无弹簧游丝，盘心澄净利落）
        const sunGear = new THREE.Mesh(gSunGeom, M.mat_metal_bronze);
        sunGear.position.y = sgn * 0.008;
        g.add(sunGear);
        dm.tourbGears.push({ mesh: sunGear, ratio: 1.0 * sgn });

        const a1 = 0.62, d1 = 0.583;
        const p1x = Math.cos(a1) * d1, p1z = Math.sin(a1) * d1;
        const pl1 = new THREE.Mesh(gPl1Geom, M.mat_metal_titanium);
        pl1.position.set(p1x, sgn * 0.008, p1z);
        g.add(pl1);
        dm.tourbGears.push({ mesh: pl1, ratio: -(18 / 12) * sgn, phaseOffset: 0.18 });

        const a2 = -2.25, d2 = 0.544;
        const p2x = Math.cos(a2) * d2, p2z = Math.sin(a2) * d2;
        const pl2 = new THREE.Mesh(gPl2Geom, M.mat_metal_bronze_bright);
        pl2.position.set(p2x, sgn * 0.008, p2z);
        g.add(pl2);
        dm.tourbGears.push({ mesh: pl2, ratio: -(18 / 10) * sgn, phaseOffset: 0.10 });

        // 微型青铜擒纵叉
        const fork = new THREE.Group();
        fork.position.set(-0.26, sgn * 0.036, 0.20);
        fork.rotation.y = 0.6;
        const fStem = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.012, 0.016), M.mat_metal_bronze_bright);
        const fArmA = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.014), M.mat_metal_bronze_bright);
        fArmA.position.set(0.09, 0, 0.035); fArmA.rotation.y = -0.55;
        const fArmB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.012, 0.014), M.mat_metal_bronze_bright);
        fArmB.position.set(0.09, 0, -0.035); fArmB.rotation.y = 0.55;
        fork.add(fStem, fArmA, fArmB);
        g.add(fork);

        // 悬浮旋转摆轮框架
        const cage = new THREE.Group();
        cage.position.y = sgn * 0.060;
        cage.add(makeBevelRing(0.67, 0.71, 0.011, M.mat_metal_bronze_bright, 48, 0.5));
        for (let k = 0; k < 3; k++) {
          const ka = (k / 3) * TWO_PI;
          const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.013, 0.022), M.mat_metal_bronze);
          spoke.position.set(Math.cos(ka) * 0.34, 0, Math.sin(ka) * 0.34);
          spoke.rotation.y = -ka;
          cage.add(spoke);
        }
        g.add(cage);
        dm.tourbCages.push({ mesh: cage, sign: sgn });

        // 鱼鳞打磨夹板桥 + 两端烤蓝钢固定螺钉
        const cock = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.022, 0.076), M.mat_metal_perlage);
        cock.position.y = sgn * 0.090;
        cock.rotation.y = 0.45;
        g.add(cock);

        for (const endSgn of [-1, 1]) {
          const ea = -0.45;
          const sc = createBluedSteelScrew(0.024, 0.024, M.mat_metal_blued_steel, M.mat_screw_slot, sgn);
          sc.position.set(Math.cos(ea) * 0.73 * endSgn, sgn * 0.100, Math.sin(ea) * 0.73 * endSgn);
          g.add(sc);
        }

        // 宝石点位 1：3 枚齿轮轴心精工尺寸鸽血红宝石轴承 + 黄金套筒 + 烤蓝钢微螺钉
        for (const js of [{ x: 0, z: 0, r: 0.052, screws: true }, { x: p1x, z: p1z, r: 0.042, screws: false }, { x: p2x, z: p2z, r: 0.040, screws: false }]) {
          const bearing = createGemBearingAssembly({
            radius: js.r, gemMat: M.mat_gem_ruby, reflectorMat: M.mat_reflector_gold,
            chatonMat: M.mat_metal_bronze_bright, bluedMat: M.mat_metal_blued_steel, slotMat: M.mat_screw_slot,
            sign: sgn, withScrews: js.screws,
          });
          bearing.position.set(js.x, sgn * 0.094, js.z);
          g.add(bearing);
        }

        tourbRoot.add(g);
      }
      root.add(tourbRoot);
    }

    // 静态非透明零件无损合批（保持 100% 原版 MeshPhysicalMaterial 材质参数，大幅削减 Draw Calls）
    const dialProtected = new Set([
      ...dm.crownJewels,
      ...dm.moonAssemblies.map((x) => x.mesh),
      ...dm.moonHands.map((x) => x.mesh),
      ...dm.tourbGears.map((x) => x.mesh),
      ...dm.tourbCages.map((x) => x.mesh),
      ...dm.glassRimMeshes,
    ]);
    root.updateMatrixWorld(true);
    for (const sub of root.children) {
      if (sub.name === 'layer1_core_pedestal' || sub.name === 'layer2_gimbal_arcs' ||
          sub.name === 'layer3_bagua_qimen' || sub.name === 'layer4_xingguan_gears' ||
          sub.name === 'layer5_outer_rail' || sub.name === 'p2_lunar_complication' ||
          sub.name === 'p2_tourbillon_complication') {
        this._batchStaticDialSubtree(sub, dialProtected);
      }
    }

    return root;
  }

  _batchStaticDialSubtree(container, protectedSet = new Set()) {
    if (!container) return;
    container.updateMatrixWorld(true);
    const invContainer = container.matrixWorld.clone().invert();
    const relMat = new THREE.Matrix4();
    const buckets = new Map();
    const candidates = [];

    const visit = (node) => {
      if (!node || protectedSet.has(node)) return;
      if (node.name === 'tab_surface' || node.name === 'tab_inner') return;
      if (node.isMesh && !node.isInstancedMesh && node.geometry && node.material && !Array.isArray(node.material)) {
        const nm = node.name || '';
        const isDialFace = nm.startsWith('core_mirror_') || nm.startsWith('ring_bagua_') || nm.startsWith('ring_xingguan_');
        if (!node.material.transparent && !node.userData?.interactiveType && !isDialFace) {
          relMat.multiplyMatrices(invContainer, node.matrixWorld);
          if (relMat.determinant() > 0) {
            let bucket = buckets.get(node.material);
            if (!bucket) {
              bucket = [];
              buckets.set(node.material, bucket);
            }
            bucket.push({ node, matrix: relMat.clone() });
          }
        }
      }
      if (node.children?.length) {
        for (const ch of node.children) visit(ch);
      }
    };
    for (const ch of container.children) visit(ch);

    for (const [mat, list] of buckets.entries()) {
      if (list.length < 2) continue;
      const geos = [];
      for (const item of list) {
        const srcGeo = item.node.geometry;
        const g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
        g.applyMatrix4(item.matrix);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (!g.attributes.uv && g.attributes.position) {
          const cnt = g.attributes.position.count;
          g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(cnt * 2), 2));
        }
        for (const key of Object.keys(g.attributes)) {
          if (key !== 'position' && key !== 'normal' && key !== 'uv') g.deleteAttribute(key);
        }
        geos.push(g);
      }
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.userData._batched = true;
      this._batchedDialGeos.push(merged);
      const batchedMesh = new THREE.Mesh(merged, mat);
      batchedMesh.name = `${container.name || 'dial'}_batched`;
      container.add(batchedMesh);
      candidates.push(...list.map((it) => it.node));
    }

    for (const n of candidates) {
      n.parent?.remove(n);
      if (n.geometry && !n.geometry.userData?._batched && !n.geometry.userData?._shared) {
        try { n.geometry.dispose(); } catch (_) {}
      }
    }
  }

  /**
   * 方案 4A：浑天仪三道立体斜环（挂于 worldTiltRig 下，严格球面嵌套零穿插，表·裏翻转错峰展开立体球笼）
   */
  _buildArmillaryOuterRings4A() {
    const M = this.materials;
    const arm = this.dialMechanics.armillary;
    const makeBevelRingLocal = (rIn, rOut, halfH, mat, seg = 144, bevelScale = 0.75) => {
      const shape = new THREE.Shape();
      shape.absarc(0, 0, rOut, 0, TWO_PI, false);
      const hole = new THREE.Path();
      hole.absarc(0, 0, rIn, 0, TWO_PI, true);
      shape.holes.push(hole);
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: halfH * 2,
        bevelEnabled: true,
        bevelThickness: Math.min(0.018, halfH * 0.34) * bevelScale,
        bevelSize: Math.min(0.022, (rOut - rIn) * 0.22) * bevelScale,
        bevelSegments: 2,
        curveSegments: seg,
      });
      g.rotateX(-Math.PI / 2);
      g.translate(0, -halfH, 0);
      return new THREE.Mesh(g, mat);
    };

    const makePivot = (name, lag) => {
      const pv = new THREE.Group();
      pv.name = name;
      pv.userData.flipLag = lag;
      pv.rotation.z = this.realm === 'inner' ? Math.PI : 0;
      this.worldTiltRig.add(pv);
      arm.pivots.push(pv);
      return pv;
    };

    // 1) 三辰黄道斜环 (R = 6.11..6.24, 常态 14° 斜倾 + 暖琥珀太阳曜珠沿轨滑行)
    const pv1 = makePivot('arm_pivot_1_ecliptic', 0.00);
    const r1Precess = new THREE.Group();
    const r1Tilt = new THREE.Group();
    r1Tilt.rotation.x = 14 * DEG2RAD;
    r1Tilt.rotation.z = -4 * DEG2RAD;

    r1Tilt.add(makeBevelRingLocal(6.14, 6.24, 0.018, M.mat_metal_bronze, 144, 0.75));
    r1Tilt.add(makeBevelRingLocal(6.11, 6.14, 0.010, M.mat_metal_silver_track, 144, 0.5));

    const eclTickGeom = new THREE.BoxGeometry(0.075, 0.018, 0.016);
    const eclTicks = new THREE.InstancedMesh(eclTickGeom, M.mat_metal_bronze_bright, 24);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TWO_PI;
      dummy.position.set(Math.cos(a) * 6.07, 0, Math.sin(a) * 6.07);
      dummy.rotation.set(0, -a, 0);
      dummy.updateMatrix();
      eclTicks.setMatrixAt(i, dummy.matrix);
    }
    eclTicks.instanceMatrix.needsUpdate = true;
    r1Tilt.add(eclTicks);

    // 宝石点位 4A：黄道滑行暖琥珀太阳曜珠 + 四爪青铜托架
    const sunCarrier = new THREE.Group();
    const sunPod = new THREE.Group();
    sunPod.position.set(6.19, 0, 0);
    const sunCradle = makeBevelRingLocal(0.082, 0.115, 0.022, M.mat_metal_bronze_bright, 24, 0.7);
    sunCradle.rotation.z = Math.PI * 0.5;
    const sunOrb = new THREE.Mesh(new THREE.SphereGeometry(0.088, 24, 20), M.mat_gem_citrine);
    const sunInnerCore = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), M.mat_reflector_gold);
    const sunBracket = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.064, 0.18), M.mat_metal_titanium_dark);
    sunPod.add(sunCradle, sunOrb, sunInnerCore, sunBracket);
    for (let k = 0; k < 4; k++) {
      const ka = (k / 4) * TWO_PI + Math.PI * 0.25;
      const prong = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.016, 0.14), M.mat_metal_bronze_bright);
      prong.position.set(0, Math.cos(ka) * 0.072, Math.sin(ka) * 0.072);
      sunPod.add(prong);
    }
    sunCarrier.add(sunPod);
    r1Tilt.add(sunCarrier);

    r1Precess.add(r1Tilt);
    pv1.add(r1Precess);
    arm.ring1Precess = r1Precess;
    arm.ring1Tilt = r1Tilt;
    arm.sunOrbCarrier = sunCarrier;

    // 2) 四游赤道双弧环 (R = 6.325..6.56)：加装「冷雾微烟熏厚光学玻璃垫底环」承托 60 枚嵌入式金属刻度齿 + 蓝宝石/黑曜卡尺游标
    const pv2 = makePivot('arm_pivot_2_equatorial', 0.041);
    arm.eqGlassBands = [];
    const buildEquatorialHalf = (startDeg, endDeg, tiltSign) => {
      const tiltGrp = new THREE.Group();
      const spinGrp = new THREE.Group();
      tiltGrp.rotation.x = tiltSign * 9 * DEG2RAD;
      tiltGrp.rotation.z = tiltSign * 3.5 * DEG2RAD;

      const sa = startDeg * DEG2RAD, ea = endDeg * DEG2RAD;

      // ① 透明光学玻璃垫底环带（严格同弧段 R=6.325..6.555，厚度 0.026，彻底消除刻度悬空单薄感！）
      const glassBacking = new THREE.Mesh(createSolidArcGeometry(6.325, 6.555, 0.026, sa, ea, 72), M.mat_glass_vernier_band);
      spinGrp.add(glassBacking);
      arm.eqGlassBands.push(glassBacking);

      // ② 光学玻璃内外切割折射亮边（Edge Fresnel）
      const rimIn  = new THREE.Mesh(createSolidArcGeometry(6.325, 6.335, 0.024, sa, ea, 64), M.mat_glass_edge_fresnel);
      const rimOut = new THREE.Mesh(createSolidArcGeometry(6.545, 6.555, 0.024, sa, ea, 64), M.mat_glass_edge_fresnel);
      spinGrp.add(rimIn, rimOut);
      arm.eqGlassBands.push(rimIn, rimOut);

      // ③ 精密金属镶边主轨（外侧拉丝冷银轨 + 内侧极细古青铜镶边 + 两端封口端盖）
      spinGrp.add(new THREE.Mesh(createSolidArcGeometry(6.485, 6.542, 0.032, sa, ea, 64), M.mat_metal_silver_track));
      spinGrp.add(new THREE.Mesh(createSolidArcGeometry(6.336, 6.358, 0.028, sa + 0.012, ea - 0.012, 64), M.mat_metal_bronze));

      const capGeom = new THREE.BoxGeometry(0.235, 0.036, 0.030);
      for (const endA of [sa, ea]) {
        const cap = new THREE.Mesh(capGeom, M.mat_metal_bronze);
        cap.position.set(Math.cos(endA) * 6.44, 0, -Math.sin(endA) * 6.44);
        cap.rotation.y = endA;
        spinGrp.add(cap);
      }

      // ④ 60 枚嵌入式双面金属刻度短齿（严格与 createSolidArcGeometry 同侧 z = -sin(a)*r，半嵌于光学玻璃环带之上！）
      const tickMajGeom = new THREE.BoxGeometry(0.115, 0.034, 0.018);
      const tickMinGeom = new THREE.BoxGeometry(0.068, 0.032, 0.011);
      const steps = 60;
      for (let i = 0; i <= steps; i++) {
        const a = lerp(sa + 0.035, ea - 0.035, i / steps);
        const isMaj = i % 5 === 0;
        const rT = isMaj ? 6.418 : 6.442;
        const tm = new THREE.Mesh(isMaj ? tickMajGeom : tickMinGeom, isMaj ? M.mat_metal_bronze_bright : M.mat_metal_silver_track);
        tm.position.set(Math.cos(a) * rT, 0, -Math.sin(a) * rT);
        tm.rotation.y = a;
        spinGrp.add(tm);
      }

      // ⑤ 宝石点位 4B：精密卡尺式游标滑块（双面镶嵌方形阶梯切工午夜蓝宝石 & 烟晶黑曜石，稳固抱夹光学玻璃环带！）
      [lerp(sa, ea, 0.24), lerp(sa, ea, 0.76)].forEach((ca, idx) => {
        const cGrp = new THREE.Group();
        cGrp.rotation.y = ca;
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.064, 0.22), M.mat_metal_titanium_dark);
        body.position.set(6.45, 0, 0);
        const rimFrame = new THREE.Mesh(new THREE.BoxGeometry(0.265, 0.044, 0.16), M.mat_metal_bronze);
        rimFrame.position.set(6.45, 0, 0);
        const ptr = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 4), M.mat_metal_bronze_bright);
        ptr.rotation.z = Math.PI / 2;
        ptr.position.set(6.345, 0, 0);
        cGrp.add(body, rimFrame, ptr);

        // 表/裏双面均嵌方形阶梯切工蓝宝石/烟晶黑曜石
        const gemMat = idx % 2 === 0 ? M.mat_gem_sapphire : M.mat_gem_obsidian;
        for (const sy of [1, -1]) {
          const gemBezel = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.020, 0.072), M.mat_metal_bronze_bright);
          gemBezel.position.set(6.48, sy * 0.038, 0);
          const sqGem = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.024, 0.052), gemMat);
          sqGem.position.set(6.48, sy * 0.044, 0);
          cGrp.add(gemBezel, sqGem);
        }
        spinGrp.add(cGrp);
      });

      // ⑥ 弧段中点极细实体倒角古铜短箭簇
      const midA = (sa + ea) * 0.5;
      const arrow = new THREE.Group();
      arrow.rotation.y = midA;
      const chev = new THREE.Mesh(new THREE.ConeGeometry(0.050, 0.16, 4), M.mat_metal_bronze_bright);
      chev.rotation.z = Math.PI / 2;
      chev.scale.set(0.55, 1, 1);
      chev.position.set(6.62, 0, 0);
      arrow.add(chev);
      spinGrp.add(arrow);

      tiltGrp.add(spinGrp);
      return { tiltGrp, spinGrp };
    };

    const halfA = buildEquatorialHalf(17, 163,  1);
    const halfB = buildEquatorialHalf(197, 343, -1);
    pv2.add(halfA.tiltGrp, halfB.tiltGrp);
    arm.ring2TiltA = halfA.tiltGrp;
    arm.ring2TiltB = halfB.tiltGrp;
    arm.ring2HalfA = halfA.spinGrp;
    arm.ring2HalfB = halfB.spinGrp;

    // 3) 太虚子午外环 (R = 6.75..6.834, 正交 -11° 极细拉丝钛钢薄环 + 四正实体短箭簇)
    const pv3 = makePivot('arm_pivot_3_meridian', 0.081);
    const r3Tilt = new THREE.Group();
    const r3Spin = new THREE.Group();
    r3Tilt.rotation.x = -11 * DEG2RAD;
    r3Tilt.rotation.z =  7 * DEG2RAD;

    r3Spin.add(makeBevelRingLocal(6.75, 6.815, 0.015, M.mat_metal_titanium, 160, 0.65));
    r3Spin.add(makeBevelRingLocal(6.815, 6.834, 0.009, M.mat_metal_bronze, 160, 0.5));

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TWO_PI;
      const ag = new THREE.Group();
      ag.rotation.y = a;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.15, 4), M.mat_metal_bronze_bright);
      tip.rotation.z = Math.PI / 2;
      tip.scale.set(0.55, 1, 1);
      tip.position.set(6.91, 0, 0);
      ag.add(tip);
      r3Spin.add(ag);
    }

    r3Tilt.add(r3Spin);
    pv3.add(r3Tilt);
    arm.ring3Tilt = r3Tilt;
    arm.ring3Spin = r3Spin;

    const armProtected = new Set([arm.sunOrbCarrier, ...arm.eqGlassBands]);
    pv1.updateMatrixWorld(true);
    this._batchStaticDialSubtree(r1Tilt, armProtected);
    pv2.updateMatrixWorld(true);
    this._batchStaticDialSubtree(halfA.spinGrp, armProtected);
    this._batchStaticDialSubtree(halfB.spinGrp, armProtected);
    pv3.updateMatrixWorld(true);
    this._batchStaticDialSubtree(r3Spin, armProtected);
  }


  _resolveCrystalProfileKey(kind) {
    if (this.crystalToneKey === 'native') {
      return kind === 'crimson' ? 'crimson_native' : 'fluorite_native';
    }
    return this.crystalToneKey === 'obsidian' ? 'obsidian' : 'crystal';
  }

  _computeCrystalPaletteTint(targetColor) {
    const out = targetColor || new THREE.Color(1, 1, 1);
    out.setRGB(1, 1, 1);
    const pal = this.astralEnv?.getPalette?.();
    if (!pal) return out;
    const rgb = (this.realm === 'inner' ? pal.domeHalo : pal.crystEnvHi) || pal.ringBase0;
    if (rgb) {
      this._bloomPalScratch.setRGB(rgb[0], rgb[1], rgb[2]);
      out.lerp(this._bloomPalScratch, 0.28);
      out.setRGB(Math.max(0.72, out.r), Math.max(0.72, out.g), Math.max(0.72, out.b));
    }
    return out;
  }

  _applyCrystalMaterialProfile(rig) {
    if (!rig) return;
    if (rig.isV4Crystal) {
      rig.applyToneAndTuning(this.crystalToneKey, this.studioTuning);
      return;
    }
    const profileKey = this._resolveCrystalProfileKey(rig.kind);
    const p = CRYSTAL_MATERIAL_PROFILES[profileKey] || CRYSTAL_MATERIAL_PROFILES.fluorite_native;
    const envTex = this.crystalEnvMaps[p.envKey] || this.envMaps[this.realm];
    const t = this.studioTuning;

    const effIor = t.iorOverride !== null ? t.iorOverride : p.ior;
    const effEnv = t.envOverride !== null ? t.envOverride : p.envMapIntensity;
    const effDisp = t.dispersionOverride !== null ? t.dispersionOverride : p.dispersion;

    // 透明度滑杆在「透明水晶」下 0%~100% 精准生效，原生晶色保持其宝石标定通透度
    let effOpacity = p.outer.opacity;
    if (profileKey === 'crystal') {
      effOpacity = clamp(0.46 - t.crystalTransparency * 0.34, 0.14, 0.56);
    }

    for (const m of [rig.matBody, rig.matPlume]) {
      m.color.setHex(p.outer.color);
      m.transparent = p.outer.transparent;
      m.opacity = effOpacity;
      m.ior = effIor;
      m.roughness = p.outer.roughness;
      m.metalness = p.outer.metalness;
      m.clearcoat = p.outer.clearcoat;
      m.clearcoatRoughness = p.outer.clearcoatRoughness;
      m.specularIntensity = p.outer.specularIntensity;
      m.specularColor.setHex(p.outer.specularColor);
      m.depthWrite = p.outer.depthWrite;
      m.envMap = envTex;
      m.envMapIntensity = effEnv;
      m.needsUpdate = true;
    }

    rig.coreGrp.visible = p.core.visible;
    rig.matCore.color.setHex(p.core.color);
    rig.matCore.emissive.setHex(p.core.emissive);
    rig.matCore.emissiveIntensity = p.core.emissiveIntensity;
    rig.matCore.roughness = p.core.roughness;
    rig.matCore.metalness = p.core.metalness;
    rig.matCore.envMap = envTex;
    rig.matCore.envMapIntensity = p.core.envMapIntensity;
    rig.matCore.needsUpdate = true;

    rig.uniforms.uGlowColor.value.copy(p.glowColor);
    rig.uniforms.uPhysGlass.value = p.physGlass;
    rig.uniforms.uPrismFire.value = effDisp;
    rig.uniforms.uRimTint.value.copy(p.rimTint);
    rig.uniforms.uDriftMul.value = t.driftMul;

    if (rig.opticsUniforms) {
      const opticsKey = profileKey.replace(/_native$/, '');
      const bgTex = this.astralEnv?.getBgTexture?.() || null;
      rig.opticsUniforms.uBgTex.value = bgTex;
      rig.opticsUniforms.uHasBgTex.value = bgTex ? 1.0 : 0.0;
      const optDisp = t.dispersionOverride !== null
        ? clamp(t.dispersionOverride * 0.018, 0.0, 0.045)
        : undefined;
      const optTrans = opticsKey === 'crystal'
        ? clamp(0.20 + t.crystalTransparency * 0.72, 0.18, 0.90)
        : (opticsKey === 'obsidian' ? 0.06 : undefined);
      syncCrystalOpticsPreset(THREE, rig.opticsUniforms, opticsKey, {
        ior: effIor,
        dispersion: optDisp,
        transparency: optTrans,
        paletteTint: this._computeCrystalPaletteTint(this._crystalPalTintScratch),
      });
    }
  }

  _createDualCrystalRig(kind, realmSide, opts = {}) {
    const safeKind = kind === 'crimson' ? 'crimson' : 'fluorite';
    const v4Asset = this.v4CrystalAssets?.[safeKind];
    const v4Env = this.v4CrystalEnvs?.[safeKind];
    if (v4Asset && v4Env && this.v4BgRT) {
      const rw = Math.max(64, this.renderer?.domElement?.width || window.innerWidth);
      const rh = Math.max(64, this.renderer?.domElement?.height || window.innerHeight);
      const v4Rig = createV4CrystalRig(THREE, this.renderer, v4Asset, v4Env.envTex, this.v4BgRT, {
        realmSide,
        scale: opts.scale ?? 1.62,
        width: rw,
        height: rh,
      });
      v4Rig.root.scale.setScalar(opts.scale ?? 1.62);
      if (this.scene && v4Rig.backlightHalo) {
        this.scene.add(v4Rig.backlightHalo);
      }
      v4Rig.applyToneAndTuning(this.crystalToneKey, this.studioTuning);
      this.crystalRigs.push(v4Rig);
      return v4Rig;
    }

    const data = this.dualCrystalsData[safeKind];
    const isCrimson = safeKind === 'crimson';
    const allowFracture = opts.allowFracture !== false;
    const baseScale = opts.scale ?? 1.48;

    const root = new THREE.Group();
    root.name = `crystal_rig_${safeKind}_${realmSide}`;
    root.scale.setScalar(baseScale);

    const sharedUniforms = {
      uImpact:    { value: 0.0 },
      uTension:   { value: 0.0 },
      uDriftTime: { value: 0.0 },
      uDriftMul:  { value: this.studioTuning.driftMul },
      uImpactDir: { value: data.impactDir.clone() },
      uCrackGlow: { value: 0.0 },
      uHealFlash: { value: 0.0 },
      uGlowColor: { value: new THREE.Color(isCrimson ? 0xf04818 : 0x8e78e6) },
      uPhysGlass: { value: 1.0 },
      uPrismFire: { value: isCrimson ? 0.24 : 0.34 },
      uRimTint:   { value: new THREE.Color(isCrimson ? 0xe6462b : 0x8f7ae6) },
    };

    const opticsUniforms = createCrystalOpticsUniforms(THREE, safeKind);
    const dpr = this.renderer?.getPixelRatio?.() || 1;
    const cw = Math.max(1, this.container.clientWidth || window.innerWidth);
    const ch = Math.max(1, this.container.clientHeight || window.innerHeight);
    opticsUniforms.uResolution.value.set(Math.max(1, Math.floor(cw * dpr)), Math.max(1, Math.floor(ch * dpr)));
    const bgTex = this.astralEnv?.getBgTexture?.() || null;
    opticsUniforms.uBgTex.value = bgTex;
    opticsUniforms.uHasBgTex.value = bgTex ? 1.0 : 0.0;

    const matBody  = attachCrystalBulletKinematics(new THREE.MeshPhysicalMaterial(), sharedUniforms, false, opticsUniforms);
    const matPlume = attachCrystalBulletKinematics(new THREE.MeshPhysicalMaterial(), sharedUniforms, true, opticsUniforms);
    const matCore  = new THREE.MeshStandardMaterial();

    const gIntact = buildCrystalBufferGeom(data.intact, false);
    const gBody   = buildCrystalBufferGeom(data.body, false);
    const gPlume  = buildCrystalBufferGeom(data.plume, true);

    const mIntact = new THREE.Mesh(gIntact, matBody);
    mIntact.userData.interactiveType = 'crystal';
    mIntact.userData.realmSide = realmSide;
    mIntact.renderOrder = 3;

    const mBody = new THREE.Mesh(gBody, matBody);
    mBody.userData.interactiveType = 'crystal';
    mBody.userData.realmSide = realmSide;
    mBody.renderOrder = 3;

    const mPlume = new THREE.Mesh(gPlume, matPlume);
    mPlume.frustumCulled = false;
    mPlume.userData.interactiveType = 'crystal';
    mPlume.userData.realmSide = realmSide;
    mPlume.renderOrder = 4;

    const intactGrp = new THREE.Group();
    intactGrp.add(mIntact);
    const fracGrp = new THREE.Group();
    fracGrp.add(mBody, mPlume);
    fracGrp.visible = false;

    const coreScale = isCrimson ? 0.66 : 0.72;
    const mCoreIntact = new THREE.Mesh(gIntact, matCore);
    mCoreIntact.scale.setScalar(coreScale);
    if (isCrimson) mCoreIntact.position.y = -0.06;
    mCoreIntact.renderOrder = 2;

    const mCoreBody = new THREE.Mesh(gBody, matCore);
    mCoreBody.scale.setScalar(coreScale);
    if (isCrimson) mCoreBody.position.y = -0.06;
    mCoreBody.visible = false;
    mCoreBody.renderOrder = 2;

    const coreGrp = new THREE.Group();
    coreGrp.add(mCoreIntact, mCoreBody);

    // 已彻底移除破碎扩散光波/音波环，保持纯净光学晶体断口质感
    root.add(coreGrp, intactGrp, fracGrp);

    const rig = {
      root,
      kind: safeKind,
      realmSide,
      baseScale,
      allowFracture,
      intactGrp,
      fracGrp,
      coreGrp,
      mCoreIntact,
      mCoreBody,
      matBody,
      matPlume,
      matCore,
      gIntact,
      gBody,
      gPlume,
      impactDir: data.impactDir.clone(),
      uniforms: sharedUniforms,
      opticsUniforms,
      fracture: 0.0,
      driftTime: 0.0,
    };

    this._applyCrystalMaterialProfile(rig);
    this.crystalRigs.push(rig);
    return rig;
  }

  _applyCrystalFracturePose(rig, frac, crackGlow, healFlash, dt, tension = 0.0) {
    if (!rig || !rig.allowFracture) return;
    if (rig.isV4Crystal) return;
    rig.fracture = frac;
    // 蓄势裂隙期（tension > 0.02）提前切入分段流形，让内部裂纹先渗光并产生微毫米预松动，杜绝突然切帧感
    const isFrac = frac > 0.002 || tension > 0.02;
    rig.intactGrp.visible = !isFrac;
    rig.fracGrp.visible = isFrac;
    rig.mCoreIntact.visible = !isFrac;
    rig.mCoreBody.visible = isFrac;

    if (isFrac) {
      rig.driftTime += Math.min(dt || 0.016, 0.05) * (0.35 + 0.65 * Math.max(frac, tension * 0.5));
    } else {
      rig.driftTime = 0.0;
    }

    // 取消暴力后坐力位移，核心晶核保持稳重悬浮并仅作极细微的应力呼吸
    const coreBreath = Math.sin(rig.driftTime * 28.0) * tension * 0.003;
    rig.coreGrp.position.copy(rig.impactDir).multiplyScalar(coreBreath);

    rig.uniforms.uImpact.value = frac;
    rig.uniforms.uTension.value = tension;
    rig.uniforms.uDriftTime.value = rig.driftTime;
    rig.uniforms.uDriftMul.value = this.studioTuning.driftMul;
    rig.uniforms.uCrackGlow.value = crackGlow + (frac > 0.01 ? 0.12 + 0.05 * Math.sin(this.elapsed * 2.6) : 0.0);
    rig.uniforms.uHealFlash.value = healFlash;
  }

  _syncAllCrystalMaterials() {
    for (const rig of this.crystalRigs) {
      this._applyCrystalMaterialProfile(rig);
    }
  }

  setCrystalTone(key) {
    if (!['native', 'obsidian', 'crystal'].includes(key)) return;
    this.crystalToneKey = key;
    this.studioTuning.iorOverride = null;
    this.studioTuning.envOverride = null;
    this.studioTuning.dispersionOverride = null;
    this._syncAllCrystalMaterials();
    this.options.onCrystalToneChange?.(key);
  }

  setCrystalPairing(mode) {
    if (!['dual', 'fluorite', 'crimson'].includes(mode)) return;
    if (mode === this.crystalPairing) return;
    this.crystalPairing = mode;
    if (this.channelId === '01' || this.channelId === '03' || this.channelId === '05') {
      this._buildHeroForChannel(this.channelId, true, true);
    }
  }

  setStudioParam(param, val) {
    const t = this.studioTuning;
    if (param === 'manualFracture') {
      this.manualFractureOverride = val <= 0.002 ? null : val;
      const activeV4 = this.getActiveV4CrystalRig?.();
      if (activeV4) activeV4.setManualSpread(val);
    }
    else if (param === 'crystalTransparency') {
      t.crystalTransparency = clamp(val, 0.0, 1.0);
      this._syncAllCrystalMaterials();
    }
    else if (param === 'driftMul') { t.driftMul = val; this._syncAllCrystalMaterials(); }
    else if (param === 'ior') { t.iorOverride = val; this._syncAllCrystalMaterials(); }
    else if (param === 'envIntensity') { t.envOverride = val; this._syncAllCrystalMaterials(); }
    else if (param === 'dispersion') { t.dispersionOverride = val; this._syncAllCrystalMaterials(); }
    else if (param === 'crystalScale') {
      t.crystalScale = val;
      for (const rig of this.crystalRigs) {
        if (this.channelId === '01') rig.root.scale.setScalar(rig.baseScale * val);
      }
    }
    else if (param === 'ringRadius') {
      t.ringRadius = val;
      this.dialArmillaryTiltMul = val;
    }
    else if (param === 'ringSpeed') { t.ringSpeed = val; }
    else if (param === 'showHeroRings') {
      t.showHeroRings = Boolean(val);
      const bands = this.dialMechanics?.armillary?.eqGlassBands || [];
      for (const b of bands) b.visible = t.showHeroRings;
    }
    else if (param === 'showDialHalos') {
      t.showDialHalos = Boolean(val);
      if (this.rimHalos) this.rimHalos.forEach(l => { l.visible = t.showDialHalos; });
    }
    else if (param === 'fov' && this.camera) {
      t.fov = val;
      this.camera.fov = val;
      this.camera.updateProjectionMatrix();
    }
    else if (param === 'camDistOffset') { t.camDistOffset = val; }
    else if (param === 'camYOffset') { t.camYOffset = val; }
    else if (param === 'tiltZOffset') { t.tiltZOffset = val; }
    else if (param === 'freeOrbit') {
      t.freeOrbit = Boolean(val);
      if (this.orbitControls) {
        this.orbitControls.enabled = t.freeOrbit;
        if (t.freeOrbit) {
          this.orbitControls.target.copy(this.camLook);
          this.orbitControls.update();
        }
      }
    }
  }
  _mountDial(gltf) {
    const root = gltf.scene.getObjectByName('root_tiangong_dial') || gltf.scene;
    this.dialRoot = root;
    this.flipPivot.add(root);

    const names = [
      'root_tiangong_dial', 'layer1_core_pedestal', 'core_mirror_surface', 'core_mirror_inner',
      'socket_seal_dragon', 'socket_seal_ghost', 'layer2_gimbal_arcs', 'layer3_bagua_qimen',
      'ring_bagua_surface', 'ring_bagua_inner', 'layer4_xingguan_gears', 'ring_xingguan_surface',
      'ring_xingguan_inner', 'layer5_outer_rail', 'tab_surface', 'tab_inner',
    ];
    for (const n of names) {
      const f = root.getObjectByName(n);
      if (f) this.dialNodes[n] = f;
    }

    // 替换全部 11 个契约材质槽
    root.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        const slot = m?.name || '';
        if (this.materials[slot]) return this.materials[slot];
        const fallback = {
          core_mirror_surface: 'mat_dial_core_surface', core_mirror_inner: 'mat_dial_core_inner',
          ring_bagua_surface: 'mat_dial_bagua_surface', ring_bagua_inner: 'mat_dial_bagua_inner',
          ring_xingguan_surface: 'mat_dial_xingguan_surface', ring_xingguan_inner: 'mat_dial_xingguan_inner',
        }[o.name];
        return (fallback && this.materials[fallback]) ? this.materials[fallback] : m;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });

    // 为多 primitive 的 tab_surface / tab_inner 挂接悬停高光与射线点击翻转
    for (const side of ['surface', 'inner']) {
      const tab = this.dialNodes[`tab_${side}`];
      if (!tab) continue;
      const im = (side === 'surface' ? this.materials.mat_metal_bronze : this.materials.mat_metal_titanium).clone();
      im.name = `mat_tab_${side}_interactive`;
      this.materials[im.name] = im;
      tab.traverse((c) => {
        if (!c.isMesh) return;
        c.userData.interactiveType = 'flipTab';
        c.userData.tabSide = side;
        if (c.userData.isCrownMainFrame) c.material = im;
      });
    }

    // 方案 4A：装配三道立体浑天斜环（替代旧版 1px THREE.Line，兼容调校台 showDialHalos 开关）
    this._buildArmillaryOuterRings4A();
    this.rimHalos = this.dialMechanics.armillary.pivots;
    this.rimHalos.forEach((pv) => { pv.visible = this.studioTuning.showDialHalos; });
  }


  _extractDeckTemplates(gltf) {
    for (const def of [
      { frame: 'frame_tablet', art: 'art_plane_tablet' },
      { frame: 'frame_vernier', art: 'art_plane_vernier' },
      { frame: 'frame_mirror', art: 'art_plane_mirror' },
    ]) {
      const found = gltf.scene.getObjectByName(def.frame);
      if (!found) continue;
      found.traverse((o) => {
        if (!o.isMesh) return;
        if (o.geometry) {
          if (!o.geometry.userData) o.geometry.userData = {};
          o.geometry.userData._shared = true;
        }
        if (o.name === def.art) return;
        const mn = o.material?.name || '';
        if (this.materials[mn]) o.material = this.materials[mn];
      });
      this.deckTemplates[def.frame] = { root: found, artName: def.art };
    }
  }

  _getDeckTextures(deckId, realm, indices = null) {
    const key = `${deckId}_${realm}`;
    if (this.deckTextureCache[key]) {
      const existing = this.deckTextureCache[key];
      if (Array.isArray(indices) && existing.ensure) {
        for (const i of indices) existing.ensure(i);
      }
      return existing;
    }
    const maxAniso = this.renderer?.capabilities?.getMaxAnisotropy?.() || 4;
    const bundle = createDeckThreeTextures(THREE, deckId, realm, {
      scale: this.performanceMode ? 0.75 : 1,
      anisotropy: Math.min(4, maxAniso),
      indices: Array.isArray(indices) ? indices : undefined,
    });
    this.deckTextureCache[key] = bundle;
    return bundle;
  }

  // 旧版 320 灰白碎块已彻底移除，升级为 WebGL GLSL 光学变焦移轴与蓝宝石折射管线

  /* ========================================================================
   * 三、6 频道中心 C 位双面镜像 Hero 装配器（池化复用：切换频道零销毁/零重编着色器）
   * ====================================================================== */

  _disposeHeroEntry(entry) {
    if (!entry) return;
    const toDisposeGeo = new Set();
    const disposeGroup = (grp) => {
      if (!grp) return;
      grp.traverse((node) => {
        if ((node.isMesh || node.isLine || node.isPoints) && node.geometry && !(node.geometry.userData && node.geometry.userData._shared)) {
          toDisposeGeo.add(node.geometry);
        }
      });
      while (grp.children.length > 0) grp.remove(grp.children[0]);
      grp.parent?.remove?.(grp);
    };
    for (const s of [...(entry.cardSlotsTop || []), ...(entry.cardSlotsBottom || [])]) {
      s.artMaterial?.dispose?.();
    }
    disposeGroup(entry.topSlot);
    disposeGroup(entry.bottomSlot);
    for (const g of toDisposeGeo) {
      try { g.dispose(); } catch (_) {}
    }
    if (entry.disposables?.length) {
      for (const res of entry.disposables) {
        try { res?.dispose?.(); } catch (_) {}
      }
    }
    for (const rig of (entry.crystalRigs || [])) {
      if (rig.isV4Crystal) {
        try { rig.dispose?.(); } catch (_) {}
        continue;
      }
      rig.matBody?.dispose?.();
      rig.matPlume?.dispose?.();
      rig.matCore?.dispose?.();
      rig.gIntact?.dispose?.();
      rig.gBody?.dispose?.();
      rig.gPlume?.dispose?.();
    }
  }

  _clearActiveHero() {
    if (this.heroCache && this.heroCache.size > 0) {
      for (const entry of this.heroCache.values()) {
        this._disposeHeroEntry(entry);
      }
      this.heroCache.clear();
    }
    this._activeHeroSlotId = null;
    this.activeHero.topObjects = [];
    this.activeHero.bottomObjects = [];
    this.activeHero.cardSlotsTop = [];
    this.activeHero.cardSlotsBottom = [];
    this.activeHero.orbitRingGroupTop = null;
    this.activeHero.orbitRingGroupBottom = null;
    this.activeHero.celestialRings = [];
    this.activeHero.armillaryRigs = [];
    this.activeHero.vaultRigs = [];
    this.activeHero.compassRigs = [];
    this.activeHero.portalRigs = [];
    this.activeHero.disposables = [];
    this.activeHero.drawnCardIndex = -1;
    this.crystalRigs = [];
  }

  _applyHeroEntryToActive(entry, channelId, immediateVisible) {
    this.activeHero.channelId = channelId;
    this.activeHero.topObjects = entry.topObjects;
    this.activeHero.bottomObjects = entry.bottomObjects;
    this.activeHero.cardSlotsTop = entry.cardSlotsTop;
    this.activeHero.cardSlotsBottom = entry.cardSlotsBottom;
    this.activeHero.orbitRingGroupTop = entry.orbitRingGroupTop;
    this.activeHero.orbitRingGroupBottom = entry.orbitRingGroupBottom;
    this.activeHero.celestialRings = entry.celestialRings;
    this.activeHero.armillaryRigs = entry.armillaryRigs;
    this.activeHero.vaultRigs = entry.vaultRigs;
    this.activeHero.compassRigs = entry.compassRigs;
    this.activeHero.portalRigs = entry.portalRigs;
    this.activeHero.disposables = entry.disposables;
    this.crystalRigs = entry.crystalRigs;
    this.activeHero.scaleBlend = immediateVisible ? 1 : 0.02;
    this.activeHero.scaleTarget = 1;
    this._activeHeroSlotId = channelId;
  }

  _buildHeroForChannel(channelId, immediateVisible = true, forceRebuild = false) {
    // 隐藏当前缓存槽位，不销毁已建好的 3D 几何与材质
    if (this._activeHeroSlotId && this.heroCache.has(this._activeHeroSlotId)) {
      const prev = this.heroCache.get(this._activeHeroSlotId);
      if (prev.topSlot) prev.topSlot.visible = false;
      if (prev.bottomSlot) prev.bottomSlot.visible = false;
    }

    if (channelId !== '03') {
      this._restoreDefaultLighting();
    }

    if (!forceRebuild && this.heroCache.has(channelId)) {
      const cached = this.heroCache.get(channelId);
      if (cached.topSlot) cached.topSlot.visible = true;
      if (cached.bottomSlot) cached.bottomSlot.visible = true;
      this._applyHeroEntryToActive(cached, channelId, immediateVisible);
      // 同步当前色盘 / 分辨率到缓存中的卡片玻璃材质
      if (cached.cardSlotsTop.length || cached.cardSlotsBottom.length) {
        const pal = this.astralEnv?.getPalette?.();
        const curW = Math.max(1, this.container.clientWidth || window.innerWidth);
        const curH = Math.max(1, this.container.clientHeight || window.innerHeight);
        const curDpr = this.renderer?.getPixelRatio?.() || 1;
        for (const s of [...cached.cardSlotsTop, ...cached.cardSlotsBottom]) {
          if (!s.artMaterial?.uniforms) continue;
          const isIn = s.realm === 'inner';
          const palRgb = pal ? (isIn ? pal.domeHalo : pal.crystEnvHi) : null;
          if (palRgb && s.artMaterial.uniforms.uPaletteTint) {
            s.artMaterial.uniforms.uPaletteTint.value.setRGB(palRgb[0], palRgb[1], palRgb[2]);
          }
          if (s.artMaterial.uniforms.uResolution) {
            s.artMaterial.uniforms.uResolution.value.set(Math.max(1, Math.floor(curW * curDpr)), Math.max(1, Math.floor(curH * curDpr)));
          }
        }
      }
      this.heroStageTop.scale.setScalar(this.activeHero.scaleBlend);
      this.heroStageBottom.scale.setScalar(this.activeHero.scaleBlend);
      this._syncHeroStageVisibility();
      return;
    }

    if (forceRebuild && this.heroCache.has(channelId)) {
      this._disposeHeroEntry(this.heroCache.get(channelId));
      this.heroCache.delete(channelId);
    }

    const origTop = this.heroStageTop;
    const origBot = this.heroStageBottom;
    const topSlot = new THREE.Group();
    const bottomSlot = new THREE.Group();
    topSlot.name = `hero_pool_top_${channelId}`;
    bottomSlot.name = `hero_pool_bottom_${channelId}`;
    origTop.add(topSlot);
    origBot.add(bottomSlot);

    this.activeHero.channelId = channelId;
    this.activeHero.topObjects = [];
    this.activeHero.bottomObjects = [];
    this.activeHero.cardSlotsTop = [];
    this.activeHero.cardSlotsBottom = [];
    this.activeHero.orbitRingGroupTop = null;
    this.activeHero.orbitRingGroupBottom = null;
    this.activeHero.celestialRings = [];
    this.activeHero.armillaryRigs = [];
    this.activeHero.vaultRigs = [];
    this.activeHero.compassRigs = [];
    this.activeHero.portalRigs = [];
    this.activeHero.disposables = [];
    this.activeHero.drawnCardIndex = -1;
    this.crystalRigs = [];

    this.heroStageTop = topSlot;
    this.heroStageBottom = bottomSlot;
    try {
      if (channelId === '01') {
        this._buildHeroSeals();
      } else if (channelId === '02') {
        this._buildHeroCardFan('deck_bigua', 'frame_tablet', 1.56);
      } else if (channelId === '03') {
        this._buildHeroObsidianVault();
      } else if (channelId === '04') {
        this._buildHeroQimenCompass();
      } else if (channelId === '05') {
        this._buildHeroEphemeris();
      } else {
        this._buildHeroPortalGate();
      }
    } finally {
      this.heroStageTop = origTop;
      this.heroStageBottom = origBot;
    }

    const entry = {
      topSlot,
      bottomSlot,
      topObjects: this.activeHero.topObjects,
      bottomObjects: this.activeHero.bottomObjects,
      cardSlotsTop: this.activeHero.cardSlotsTop,
      cardSlotsBottom: this.activeHero.cardSlotsBottom,
      orbitRingGroupTop: this.activeHero.orbitRingGroupTop,
      orbitRingGroupBottom: this.activeHero.orbitRingGroupBottom,
      celestialRings: this.activeHero.celestialRings,
      armillaryRigs: this.activeHero.armillaryRigs,
      vaultRigs: this.activeHero.vaultRigs,
      compassRigs: this.activeHero.compassRigs,
      portalRigs: this.activeHero.portalRigs,
      disposables: this.activeHero.disposables,
      crystalRigs: this.crystalRigs,
    };
    this.heroCache.set(channelId, entry);
    this._activeHeroSlotId = channelId;
    this.activeHero.scaleBlend = immediateVisible ? 1 : 0.02;
    this.activeHero.scaleTarget = 1;
    this.heroStageTop.scale.setScalar(this.activeHero.scaleBlend);
    this.heroStageBottom.scale.setScalar(this.activeHero.scaleBlend);
    this._syncHeroStageVisibility();
  }

  _syncHeroStageVisibility() {
    // 03 · 星官机枢匣：保留下方完整星盘表盘、浑天斜环、微尘、光斑与碎晶景深！
    if (this.dialRoot) this.dialRoot.visible = true;
    if (this.dialMechanics?.armillary?.pivots?.length) {
      for (const pv of this.dialMechanics.armillary.pivots) pv.visible = true;
    }
    if (this.ambientDust) this.ambientDust.visible = true;
    if (this.astralBokeh) this.astralBokeh.visible = true;
    this.floatingShards?.setVisible?.(true);

    const dualTransparent = this.channelId === '01' || this.flipState.active || this.studioTuning.freeOrbit;
    if (dualTransparent) {
      this.heroStageTop.visible = true;
      this.heroStageBottom.visible = true;
    } else {
      this.heroStageTop.visible = this.realm === 'surface';
      this.heroStageBottom.visible = this.realm === 'inner';
    }
  }

  /**
   * 频道 01：天枢双晶（表界天文阶梯紫萤 + 裏界高切工八角宝石棱镜，表裏翻转触发秩序碎裂与愈合）
   */
  _buildHeroSeals() {
    const t = this.studioTuning;
    const topKind = this.crystalPairing === 'crimson' ? 'crimson' : 'fluorite';
    const botKind = this.crystalPairing === 'fluorite' ? 'fluorite' : 'crimson';

    const mountSide = (stage, realmSide, kind) => {
      const wrap = new THREE.Group();
      const hasV4 = Boolean(this.v4CrystalAssets?.[kind]);
      const baseSc = hasV4 ? 1.62 : 1.48;
      const rig = this._createDualCrystalRig(kind, realmSide, { scale: baseSc * t.crystalScale, allowFracture: true });
      rig.baseScale = baseSc;
      rig.root.position.y = hasV4 ? 2.02 : 1.96;
      wrap.add(rig.root);

      const isCurrentActive = (this.realm === realmSide);
      if (rig.isV4Crystal) {
        if (isCurrentActive) {
          if (this.manualFractureOverride && this.manualFractureOverride > 0.002) {
            rig.setManualSpread(this.manualFractureOverride);
          } else {
            rig.resetIntactImmediate();
          }
        } else {
          rig.triggerShatter(true);
        }
      } else {
        const initFrac = isCurrentActive ? (this.manualFractureOverride ?? 0.0) : 1.0;
        this._applyCrystalFracturePose(rig, initFrac, 0.0, 0.0, 0.016);
      }


      // 全频道已统一取消旧版平面双细金环，释放表盘与主体纯净视线

      stage.add(wrap);
      return wrap;
    };

    const topWrap = mountSide(this.heroStageTop, 'surface', topKind);
    const botWrap = mountSide(this.heroStageBottom, 'inner', botKind);
    this.activeHero.topObjects.push(topWrap);
    this.activeHero.bottomObjects.push(botWrap);
  }

  /**
   * 频道 02（十二辟卦）& 频道 04（奇门玄鉴）：
   * 1:1 复刻视频 00:16.5（大厅态：盘心 5 张巨型扇形立牌 + 盘底 5 张镜像倒影）
   * 与视频 00:18.5（进入态：平滑展开为 3 张巨型特写悬空主牌！）
   */
  _buildHeroCardFan(deckId, frameKey, baseScale = 1.55) {
    const template = this.deckTemplates[frameKey] || Object.values(this.deckTemplates)[0];
    if (!template) return;

    const buildFanOnStage = (stage, realmForSide, slotsArr) => {
      // 仅按需生成当前 C 位展示的 5 张扇阵牌面纹理，大幅消除首次切入 Ch02 的卡顿
      const pickIndices = [0, 2, 5, 8, 10];
      const bundle = this._getDeckTextures(deckId, realmForSide, pickIndices);
      const texList = bundle?.textures || [];
      const isInner = realmForSide === 'inner';

      for (let slot = 0; slot < 5; slot++) {
        const cardIdx = pickIndices[slot] % Math.max(1, texList.length);
        const texEntry = texList[cardIdx] || {};

        const cardGroup = new THREE.Group();
        const frameClone = template.root.clone(true);
        cardGroup.add(frameClone);

        // G2: 星穹半透切角玻璃着色器（保留 deck_frames.glb 机械金属边框，双面可 360° 拖动环视）
        const curW = Math.max(1, this.container.clientWidth || window.innerWidth);
        const curH = Math.max(1, this.container.clientHeight || window.innerHeight);
        const curDpr = this.renderer?.getPixelRatio?.() || 1;
        const pal = this.astralEnv?.getPalette?.();
        const palRgb = pal ? (isInner ? pal.domeHalo : pal.crystEnvHi) : null;
        const cardTint = palRgb ? new THREE.Color().setRGB(palRgb[0], palRgb[1], palRgb[2]) : new THREE.Color(isInner ? 0xb8d4ff : 0xe6c88a);
        const artMat = createCardGlassMaterial(THREE, {
          colorMap: texEntry.color || null,
          emissiveMap: texEntry.emissive || null,
          bumpMap: texEntry.bump || null,
          bgTexture: this.astralEnv?.getBgTexture?.() || null,
          isInner,
          width: Math.max(1, Math.floor(curW * curDpr)),
          height: Math.max(1, Math.floor(curH * curDpr)),
          paletteTint: cardTint,
        });
        if (!this.activeHero.disposables) this.activeHero.disposables = [];
        this.activeHero.disposables.push(artMat);

        const artMeshes = new Set();
        const artNode = frameClone.getObjectByName(template.artName);
        if (artNode) {
          artNode.traverse((c) => {
            if (c.isMesh) {
              c.material = artMat;
              c.renderOrder = 4;
              artMeshes.add(c);
            }
          });
        }
        // Ch02 mechanical outer frame: restore brushed gunmetal titanium + 5N champagne gold metal shell
        frameClone.traverse((c) => {
          if (c.isMesh && !artMeshes.has(c) && c.geometry) {
            const matName = String(c.material?.name || '').toLowerCase();
            if (matName.includes('glass')) {
              const gm = new THREE.MeshPhysicalMaterial({
                color: new THREE.Color(isInner ? '#cfd6f8' : '#f4f2ff'),
                roughness: 0.04,
                metalness: 0.0,
                transparent: true,
                opacity: 0.06,
                depthWrite: false,
                side: THREE.FrontSide,
              });
              c.material = gm;
              c.renderOrder = 5;
              this.activeHero.disposables.push(gm);
              return;
            }
            if (matName.includes('bronze')) {
              c.material = this.materials.mat_metal_bronze;
            } else if (matName.includes('cinnabar')) {
              c.material = this.materials.mat_metal_bronze_bright;
            } else {
              c.material = this.materials.mat_metal_titanium;
            }
          }
        });
        // Invariant #1: keep art_plane_tablet strictly THREE.FrontSide; add separate FrontSide back-plate for 180° flip!
        const backBox = artNode ? new THREE.Box3().setFromObject(artNode) : null;
        const backSize = backBox ? backBox.getSize(new THREE.Vector3()) : new THREE.Vector3(0.62, 1.08, 0.01);
        const backW = Math.max(0.45, backSize.x || 0.62);
        const backH = Math.max(0.80, backSize.y || 1.08);
        const backMat = new THREE.MeshStandardMaterial({
          map: texEntry.card ? createMechanicalCardBackTexture(THREE, texEntry.card, realmForSide) : null,
          metalness: 0.42,
          roughness: 0.34,
          side: THREE.FrontSide,
        });
        const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(backW, backH), backMat);
        backMesh.name = 'card_back_plate';
        backMesh.position.set(0, 0, -0.018);
        backMesh.rotation.y = Math.PI;
        backMesh.renderOrder = 4;
        backMesh.userData.interactiveType = 'heroCard';
        backMesh.userData.fanSlot = slot;
        backMesh.userData.cardIndex = cardIdx;
        cardGroup.add(backMesh);
        this.activeHero.disposables.push(backMesh.geometry, backMat);

        frameClone.traverse((c) => {
          if (c.isMesh) {
            c.userData.interactiveType = 'heroCard';
            c.userData.fanSlot = slot;
            c.userData.cardIndex = cardIdx;
          }
        });

        // 计算大厅态 5 张扇阵坐标（1:1 对照视频 00:16.5）
        const offset = slot - 2; // -2, -1, 0, +1, +2
        const lobbyPos = new THREE.Vector3(
          offset * 1.18,
          1.78 - Math.abs(offset) * 0.14,
          -Math.abs(offset) * 0.38 + (slot === 2 ? 0.28 : 0)
        );
        const lobbyRot = new THREE.Euler(
          -0.06,
          -offset * 0.19,
          -offset * 0.13
        );
        const lobbyScale = baseScale * (slot === 2 ? 1.14 : (Math.abs(offset) === 1 ? 1.0 : 0.88));

        // 计算进入态 3 张巨型特写坐标（1:1 对照视频 00:18.5：中间 3 张放大横铺，外侧 2 张优雅退隐）
        let detailPos, detailRot, detailScale;
        if (Math.abs(offset) <= 1) {
          detailPos = new THREE.Vector3(
            offset * 2.04,
            1.78 + (offset === 0 ? 0.16 : -0.06),
            offset === 0 ? 0.65 : 0.15
          );
          detailRot = new THREE.Euler(0.02, -offset * 0.24, -offset * 0.16);
          detailScale = baseScale * (offset === 0 ? 1.24 : 1.06);
        } else {
          detailPos = new THREE.Vector3(offset * 3.1, 1.05, -2.6);
          detailRot = new THREE.Euler(0.1, -offset * 0.35, -offset * 0.25);
          detailScale = 0.01;
        }

        cardGroup.position.copy(lobbyPos);
        cardGroup.rotation.copy(lobbyRot);
        cardGroup.scale.setScalar(lobbyScale);
        stage.add(cardGroup);

        slotsArr.push({
          slot,
          baseOffset: offset,
          cardIndex: cardIdx,
          deckId,
          realm: realmForSide,
          group: cardGroup,
          frameClone,
          backMesh,
          backMaterial: backMat,
          artMaterial: artMat,
          hoverBlend: 0,
          flipAngle: 0,
          flipTarget: 0,
          tiltX: 0,
          tiltY: 0,
          lobbyPos, lobbyRot, lobbyScale,
          detailPos, detailRot, detailScale,
          spinBoost: 0,
        });
      }

      // 全频道已统一取消旧版平面双细金环
    };

    buildFanOnStage(this.heroStageTop, 'surface', this.activeHero.cardSlotsTop);
    buildFanOnStage(this.heroStageBottom, 'inner', this.activeHero.cardSlotsBottom);
  }

  /**
   * 频道 03（星官机枢匣）：黑曜精密机械方仪（1:1 致敬参考视频前 10 秒「黑曜密匣」）
   * - 2×2×2 = 8 象限精密机械子模块，六面采用递归四叉树 Greeble 生成 800+ 正交微建筑模块（合并为 3 材质极速渲染）
   * - 光标贴面短距强点光 + GLSL 十字星芒色散眩光（Anamorphic Cross Flare），划过之处微结构纤毫毕现
   * - 切换十二时辰时触发三幕「8 象限正交十字裂解 → 露出内嵌发光星官日核并实时改写 3D 天光 → 90° 错位磁吸合榫」！
   */
  /**
   * 频道 03（星官机枢匣）：黄金切分 6 面正方形通透水晶方阵 × 三档情绪解压仪（静息 / 潮汐 / 星雨）
   * - 下方完整保留星盘表盘、浑天斜环、微尘、光斑与碎晶景深（彻底去除纯黑日蚀孤立）
   * - 每面采用 8×8 严格正方形黄金谐调切分（1 个 4×4 + 2 个 3×3 + 3 个 2×2 + 18 个 1×1 = 24 块/面 × 6 面 = 144 块）
   * - 全量合并为单 InstancedMesh 复用真背景折射水晶 Shader + 内嵌发光星官陀飞轮晶核！
   */
  _buildHeroObsidianVault() {
    const track = (res) => { if (res) this.activeHero.disposables.push(res); return res; };
    const CUBE_SIZE = 2.02;
    const HALF = CUBE_SIZE * 0.5;
    const CELL = CUBE_SIZE / 8.0;

    // 单位斜切水晶方砖几何（带真实二面角折痕 aEdgeMask 属性供折射着色器渲染锋利切面晶棱）
    const gTileRaw = new THREE.BoxGeometry(0.955, 0.955, 1.0, 1, 1, 1);
    const gTile = track(attachCrystalEdgeMask(gTileRaw));
    gTileRaw.dispose();

    const gHitBox = track(new THREE.BoxGeometry(2.26, 2.26, 2.26));

    // Deterministic per-face 8x8 rotation/mirror transforms so all 6 faces feel organic & asymmetric
    const faces = [
      { n: [0, 0, 1],  u: [1, 0, 0],  v: [0, 1, 0],  rot: 0, flip: false },
      { n: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0],  rot: 1, flip: true },
      { n: [1, 0, 0],  u: [0, 0, -1], v: [0, 1, 0],  rot: 2, flip: false },
      { n: [-1, 0, 0], u: [0, 0, 1],  v: [0, 1, 0],  rot: 3, flip: true },
      { n: [0, 1, 0],  u: [1, 0, 0],  v: [0, 0, -1], rot: 1, flip: false },
      { n: [0, -1, 0], u: [1, 0, 0],  v: [0, 0, 1],  rot: 2, flip: true },
    ];

    const tileMeta = [];
    const rotMatTmp = new THREE.Matrix4();
    const xAxis = new THREE.Vector3();
    const yAxis = new THREE.Vector3();
    const zAxis = new THREE.Vector3();

    faces.forEach((f, fi) => {
      zAxis.set(f.n[0], f.n[1], f.n[2]).normalize();
      xAxis.set(f.u[0], f.u[1], f.u[2]).normalize();
      yAxis.set(f.v[0], f.v[1], f.v[2]).normalize();
      rotMatTmp.makeBasis(xAxis, yAxis, zAxis);
      const qFace = new THREE.Quaternion().setFromRotationMatrix(rotMatTmp);

      GOLDEN_SQUARE_TILES.forEach(([gx, gy, s], ti) => {
        let lx = gx, ly = gy;
        if (f.flip) lx = 8 - lx - s;
        for (let r = 0; r < f.rot; r++) {
          const nx = 8 - ly - s;
          const ny = lx;
          lx = nx;
          ly = ny;
        }
        const cx = ((lx + s * 0.5) - 4.0) * CELL;
        const cy = ((ly + s * 0.5) - 4.0) * CELL;
        const basePos = new THREE.Vector3()
          .addScaledVector(xAxis, cx)
          .addScaledVector(yAxis, cy)
          .addScaledVector(zAxis, HALF - 0.04);
        const worldSize = s * CELL;
        const thickness = 0.14 + (5 - s) * 0.025;
        const seed = ((fi * 31 + ti * 17 + 7) % 97) / 97;
        tileMeta.push({
          faceIdx: fi,
          sizeCells: s,
          worldSize,
          thickness,
          basePos,
          normal: zAxis.clone(),
          quat: qFace.clone(),
          phase: seed * TWO_PI,
          speed: 0.65 + seed * 0.95 + (s === 1 ? 0.35 : 0.0),
          curPush: 0.0,
          velPush: 0.0,
        });
      });
    });

    const mountSide = (stage, isInner) => {
      const g = new THREE.Group();
      const stagePivot = new THREE.Group();
      stagePivot.position.set(0, 1.94, 0);
      g.add(stagePivot);

      const vaultRoot = new THREE.Group();
      vaultRoot.rotation.set(0.46, 0.72, 0.0);
      stagePivot.add(vaultRoot);

      // Single InstancedMesh for all 126 golden-ratio crystal square prisms (Theme 1 Heart Crystal)
      const mCrystalTile = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#a494df' : '#e6e2f8'),
        roughness: 0.08,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.90,
      }));
      mCrystalTile.onBeforeCompile = (shader) => {
        applyCrystalOpticsToShader(shader, this._heroCrystalUniforms);
      };

      const instMesh = new THREE.InstancedMesh(gTile, mCrystalTile, tileMeta.length);
      instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      instMesh.userData.interactiveType = 'vaultCube';
      instMesh.userData.realmSide = isInner ? 'inner' : 'surface';
      instMesh.renderOrder = 5;

      const cTmp = new THREE.Color();
      tileMeta.forEach((m, idx) => {
        if (m.sizeCells >= 4) cTmp.set(isInner ? '#cfc4f8' : '#f2efff');
        else if (m.sizeCells === 3) cTmp.set(isInner ? '#9c8cd8' : '#dfd8f8');
        else if (m.sizeCells === 2) cTmp.set(isInner ? '#e4deff' : '#ccc2ec');
        else cTmp.set(isInner ? '#8274c4' : '#ebe7fb');
        instMesh.setColorAt(idx, cTmp);
      });
      if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;
      vaultRoot.add(instMesh);

      // 中空通透星雨立方体：移除内胆核心与星环，呈现纯净黄金切分水晶阵面
      // Invisible precise pick box for smooth cursor ripple tracking
      const hitMat = track(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false }));
      const hitMesh = new THREE.Mesh(gHitBox, hitMat);
      hitMesh.userData.interactiveType = 'vaultCube';
      hitMesh.userData.realmSide = isInner ? 'inner' : 'surface';
      vaultRoot.add(hitMesh);

      this.activeHero.vaultRigs.push({
        isInner,
        stagePivot,
        root: vaultRoot,
        instMesh,
        tileMeta: tileMeta.map((m) => ({ ...m, basePos: m.basePos.clone(), normal: m.normal.clone(), quat: m.quat.clone() })),
        hitMesh,
        coreGroup: null,
        coreMesh: null,
        ringA: null,
        ringB: null,
        mCoreGlow: null,
        coreLight: null,
        mCrystalTile,
      });

      stage.add(g);
      return g;
    };

    this.activeHero.topObjects.push(mountSide(this.heroStageTop, false));
    this.activeHero.bottomObjects.push(mountSide(this.heroStageBottom, true));
  }

  /**
   * 频道 04（奇门玄鉴）：考据级八角实体罗盘构图仪
   * - 已彻底移除所有与盘面重叠的浮空方框与内双框！
   * - 1024×1024 五层传统专业罗盘：中央天池（朱砂海底线+北端双红校准点）→ 构图微铭 → 后天九宫八门 → 地盘正针二十四山 → 周天360°
   * - 中央 3D 立体古铜司南磁针（真实弹簧阻尼偏转锁止）+ 八门直接点击拨针
   */
  _buildHeroQimenCompass() {
    const track = (res) => { if (res) this.activeHero.disposables.push(res); return res; };
    const maxAniso = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 8);
    const dialTexSurf = track(createQimenCompassDialTexture(false, maxAniso));
    const dialTexInn  = track(createQimenCompassDialTexture(true, maxAniso));

    // 八边形外壳与内凹阶梯环几何
    const makeOctShape = (r) => {
      const sh = new THREE.Shape();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TWO_PI + Math.PI / 8;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
      }
      sh.closePath();
      return sh;
    };
    const outerSh = makeOctShape(2.04);
    const innerHole = new THREE.Path();
    innerHole.absarc(0, 0, 1.66, 0, TWO_PI, true);
    outerSh.holes.push(innerHole);
    const gOctBezelRaw = new THREE.ExtrudeGeometry(outerSh, {
      depth: 0.16, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.022, bevelSegments: 2,
    });
    gOctBezelRaw.translate(0, 0, -0.08);
    const gOctBezel = track(attachCrystalEdgeMask(gOctBezelRaw));
    gOctBezelRaw.dispose();

    const trimSh = makeOctShape(1.95);
    const trimHole = new THREE.Path();
    trimHole.absarc(0, 0, 1.72, 0, TWO_PI, true);
    trimSh.holes.push(trimHole);
    const gOctTrimRaw = new THREE.ExtrudeGeometry(trimSh, {
      depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1,
    });
    gOctTrimRaw.translate(0, 0, 0.072);
    const gOctTrim = track(attachCrystalEdgeMask(gOctTrimRaw));
    gOctTrimRaw.dispose();

    const gBackPlate = track(new THREE.CylinderGeometry(1.74, 1.82, 0.10, 8));
    gBackPlate.rotateX(Math.PI * 0.5);
    gBackPlate.rotateZ(Math.PI / 8);

    const gDialFace  = track(new THREE.CircleGeometry(1.68, 64));
    const gGlassCap  = track(new THREE.CircleGeometry(1.67, 64));
    const gInnerRingRaw = new THREE.TorusGeometry(1.67, 0.022, 10, 64);
    const gInnerRing = track(attachCrystalEdgeMask(gInnerRingRaw));
    gInnerRingRaw.dispose();
    // 独立天池精密压环（对应盘面第一层天池 0.220R）
    const gPoolRing  = track(new THREE.TorusGeometry(1.68 * 0.215, 0.012, 10, 48));

    // 8 个可点选八门透明扇区碰撞片（覆盖 0.37R..1.68R）
    const gSectorHit = track(new THREE.RingGeometry(0.42, 1.68, 12, 1, -Math.PI / 8, Math.PI / 4));

    // 3D 立体传统罗盘司南磁针（细长尖首指午南 + 尾端双叉环夹压北端双红点，绝不遮挡文字！）
    const needleSh = new THREE.Shape();
    needleSh.moveTo(0, 1.32);
    needleSh.lineTo(0.068, 0.06);
    needleSh.lineTo(0, -0.46);
    needleSh.lineTo(-0.068, 0.06);
    needleSh.closePath();
    const gNeedleBody = track(new THREE.ExtrudeGeometry(needleSh, {
      depth: 0.028, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 1,
    }));
    gNeedleBody.translate(0, 0, -0.014);
    const gTailRing = track(new THREE.TorusGeometry(0.088, 0.015, 10, 24));
    const gTipGem   = track(new THREE.OctahedronGeometry(0.044, 0));

    const mountSide = (stage, isInner) => {
      const g = new THREE.Group();
      const compRoot = new THREE.Group();
      compRoot.position.set(0, 1.92, 0.0);
      compRoot.rotation.x = -0.46;
      g.add(compRoot);

      const mBody = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#9f90db' : '#e4e0f6'),
        roughness: 0.08,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.90,
      }));
      mBody.onBeforeCompile = (shader) => { applyCrystalOpticsToShader(shader, this._heroCrystalUniforms); };
      const mTrimHeart = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#c4b8f2' : '#d2c9ee'),
        roughness: 0.07,
        metalness: 0.14,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        transparent: true,
        opacity: 0.92,
      }));
      mTrimHeart.onBeforeCompile = (shader) => { applyCrystalOpticsToShader(shader, this._heroCrystalUniforms); };
      const mBronze = isInner ? this.materials.mat_metal_silver_track : this.materials.mat_metal_bronze_bright;
      const mGem    = isInner ? this.materials.mat_gem_sapphire : this.materials.mat_gem_ruby;
      const mRefl   = isInner ? this.materials.mat_reflector_rhodium : this.materials.mat_reflector_gold;
      const mCinn   = this.materials.mat_inlay_cinnabar;

      // 1. 八角双阶外框 + 底板 + 内压环 + 天池金环（主题 1 心形水晶光学统一）
      compRoot.add(new THREE.Mesh(gOctBezel, mBody));
      compRoot.add(new THREE.Mesh(gOctTrim, mTrimHeart));
      const back = new THREE.Mesh(gBackPlate, this.materials.mat_metal_perlage);
      back.position.z = -0.095;
      compRoot.add(back);
      const inRing = new THREE.Mesh(gInnerRing, mTrimHeart);
      inRing.position.z = 0.09;
      compRoot.add(inRing);
      const poolRing = new THREE.Mesh(gPoolRing, mBronze);
      poolRing.position.z = 0.028;
      compRoot.add(poolRing);

      // 8 角烤蓝钢螺钉 + 4 隅红/蓝宝石轴承
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TWO_PI + Math.PI / 8;
        const sc = createBluedSteelScrew(0.032, 0.034, this.materials.mat_metal_blued_steel, this.materials.mat_screw_slot, 1);
        sc.rotation.x = Math.PI * 0.5;
        sc.position.set(Math.cos(a) * 1.86, Math.sin(a) * 1.86, 0.105);
        compRoot.add(sc);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TWO_PI + Math.PI / 4;
        const br = createGemBearingAssembly({
          radius: 0.068, gemMat: mGem, reflectorMat: mRefl, chatonMat: mBronze,
          bluedMat: this.materials.mat_metal_blued_steel, slotMat: this.materials.mat_screw_slot,
          sign: 1, withScrews: false,
        });
        br.rotation.x = Math.PI * 0.5;
        br.position.set(Math.cos(a) * 1.83, Math.sin(a) * 1.83, 0.102);
        compRoot.add(br);
      }

      // 2. 五层考据级罗盘盘面（零重叠！）
      const dialMat = track(new THREE.MeshStandardMaterial({
        map: isInner ? dialTexInn : dialTexSurf,
        metalness: 0.34,
        roughness: 0.44,
      }));
      const dialMesh = new THREE.Mesh(gDialFace, dialMat);
      dialMesh.position.z = 0.012;
      compRoot.add(dialMesh);

      // 8 个可点选扇区与柔和扇区高光
      const GATES = ORACLE_DECKS.deck_qimen.cards.slice(0, 8);
      const hitMat = track(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false }));
      const hlMat  = track(new THREE.MeshBasicMaterial({
        color: isInner ? 0x9ec4f0 : 0xe8c474,
        transparent: true, opacity: 0.15, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      const sectorHighlights = [];
      const sectorCrystals = [];
      const sectorCrystalMat = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#9cc4f8' : '#f0d494'),
        roughness: 0.08,
        metalness: 0.04,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }));
      for (let i = 0; i < 8; i++) {
        const azm = GATES[i].meta.azimuthDeg;
        const rotZ = (90 - azm) * DEG2RAD;
        const hitMesh = new THREE.Mesh(gSectorHit, hitMat);
        hitMesh.position.z = 0.05;
        hitMesh.rotation.z = rotZ;
        hitMesh.userData.interactiveType = 'qimenSector';
        hitMesh.userData.gateIndex = i;
        hitMesh.userData.realmSide = isInner ? 'inner' : 'surface';
        compRoot.add(hitMesh);

        const hlMesh = new THREE.Mesh(gSectorHit, hlMat);
        hlMesh.position.z = 0.022;
        hlMesh.rotation.z = rotZ;
        hlMesh.visible = (i === this.activeHero.qimenGateIndex);
        compRoot.add(hlMesh);
        sectorHighlights.push(hlMesh);

        const cSlice = new THREE.Mesh(gSectorHit, sectorCrystalMat);
        cSlice.position.z = 0.028;
        cSlice.rotation.z = rotZ;
        compRoot.add(cSlice);
        sectorCrystals.push(cSlice);
      }

      // Slender additive azimuth starlight lock beam stopping neatly inside the crystal bezel
      const gBeam = track(new THREE.PlaneGeometry(0.036, 1.42));
      gBeam.translate(0, 0.96, 0);
      const mBeam = track(new THREE.MeshBasicMaterial({
        color: isInner ? 0x9ec6ff : 0xf4ce78,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const azimuthBeam = new THREE.Mesh(gBeam, mBeam);
      azimuthBeam.position.z = 0.11;
      compRoot.add(azimuthBeam);

      // 3. 3D 立体古铜司南磁针（纤细不遮字 + 真实弹簧阻尼锁止）
      const needlePivot = new THREE.Group();
      needlePivot.position.z = 0.086;
      const needleMesh = new THREE.Mesh(gNeedleBody, mBronze);
      const tailMesh   = new THREE.Mesh(gTailRing, mBronze);
      tailMesh.position.y = -0.54;
      const tipGem     = new THREE.Mesh(gTipGem, mCinn);
      tipGem.position.set(0, 1.35, 0.01);
      needlePivot.add(needleMesh, tailMesh, tipGem);

      // 中央宝石轴心帽
      const hub = createGemBearingAssembly({
        radius: 0.118, gemMat: mGem, reflectorMat: mRefl, chatonMat: mBronze,
        bluedMat: this.materials.mat_metal_blued_steel, slotMat: this.materials.mat_screw_slot,
        sign: 1, withScrews: false,
      });
      hub.rotation.x = Math.PI * 0.5;
      hub.position.z = 0.024;
      needlePivot.add(hub);
      compRoot.add(needlePivot);

      // 4. 高透无畸变蓝宝石玻璃盖板
      const glassCap = new THREE.Mesh(gGlassCap, isInner ? this.materials.mat_glass_obsidian : this.materials.mat_glass_optical);
      glassCap.position.z = 0.145;
      compRoot.add(glassCap);

      this.activeHero.compassRigs.push({
        isInner,
        root: compRoot,
        needlePivot,
        sectorHighlights,
        sectorCrystals,
        azimuthBeam,
      });

      stage.add(g);
      return g;
    };

    const initAzm = ORACLE_DECKS.deck_qimen.cards[this.activeHero.qimenGateIndex]?.meta?.azimuthDeg ?? 0;
    this.activeHero.qimenNeedleTarget = -initAzm * DEG2RAD;
    this.activeHero.qimenNeedleAngle  = -initAzm * DEG2RAD;
    this.activeHero.qimenNeedleVel    = 0;

    this.activeHero.topObjects.push(mountSide(this.heroStageTop, false));
    this.activeHero.bottomObjects.push(mountSide(this.heroStageBottom, true));
  }

  /**
   * 频道 05（浑天星历）：专属四层嵌套微缩三轴浑天仪（地平定规外环 · 子午双经环 · 23.44°黄道廿四节气环 · 白道月相球 · 星图玻璃球核）
   * 接入真实实时太阳黄经与月相算法，并与右侧四正节气弧轨精确联动
   */
  _buildHeroEphemeris() {
    const track = (res) => { if (res) this.activeHero.disposables.push(res); return res; };
    const astro = computeLiveAstronomy(new Date());
    if (this.activeHero.ephemerisSunCurrentDeg === null) {
      this.activeHero.ephemerisSunCurrentDeg = astro.sunLonDeg;
      this.activeHero.ephemerisSunTargetDeg = astro.sunLonDeg;
      this.activeHero.ephemerisIsLive = true;
    }

    const maxAniso = Math.min(8, this.renderer?.capabilities?.getMaxAnisotropy?.() || 8);
    const eclTexSurf = track(createEclipticBandTexture(false, maxAniso));
    const eclTexInn  = track(createEclipticBandTexture(true, maxAniso));

    // 共用精密零件几何（统一纳入 disposables 零泄漏）
    const gHorizTopRaw = createSolidArcGeometry(1.56, 1.70, 0.036, 0, TWO_PI, 72);
    const gHorizTop    = track(attachCrystalEdgeMask(gHorizTopRaw));
    gHorizTopRaw.dispose();
    const gHorizBot    = track(createSolidArcGeometry(1.58, 1.68, 0.024, 0, TWO_PI, 72));
    const gHorizFillet = track(new THREE.TorusGeometry(1.63, 0.011, 10, 72));
    gHorizFillet.rotateX(Math.PI * 0.5);
    const gTickTooth   = track(new THREE.BoxGeometry(0.012, 0.024, 0.068));
    const gStrutPin    = track(new THREE.CylinderGeometry(0.014, 0.014, 0.145, 8));
    const gCardinalPtr = track(new THREE.ConeGeometry(0.036, 0.125, 4));
    gCardinalPtr.rotateX(Math.PI * 0.5);

    const gMeridianRaw = createSolidArcGeometry(1.42, 1.50, 0.044, 0, TWO_PI, 72);
    const gMeridian    = track(attachCrystalEdgeMask(gMeridianRaw));
    gMeridianRaw.dispose();
    const gColureRaw   = createSolidArcGeometry(1.36, 1.42, 0.030, 0, TWO_PI, 64);
    const gColure      = track(attachCrystalEdgeMask(gColureRaw));
    gColureRaw.dispose();
    const gEclipticCyl = track(new THREE.CylinderGeometry(1.16, 1.16, 0.145, 80, 1, true));
    const gEclFlange   = track(new THREE.TorusGeometry(1.164, 0.011, 10, 80));
    gEclFlange.rotateX(Math.PI * 0.5);
    const gSolarRail   = track(new THREE.TorusGeometry(1.32, 0.0085, 8, 80));
    gSolarRail.rotateX(Math.PI * 0.5);
    const gEqRing      = track(new THREE.TorusGeometry(1.06, 0.009, 10, 72));
    gEqRing.rotateX(Math.PI * 0.5);

    const gLunarRing   = track(new THREE.TorusGeometry(0.86, 0.011, 10, 64));
    gLunarRing.rotateX(Math.PI * 0.5);
    const gLunarInner  = track(new THREE.TorusGeometry(0.83, 0.0055, 8, 64));
    gLunarInner.rotateX(Math.PI * 0.5);

    // 太阳鎏金切面日轮 + 微缩分体月相球（外轨日轮 R=1.32 · 中环黄道 R=1.16 · 内轨白道 R=0.86 · 晶核 R=0.44）
    const gSunCore     = track(new THREE.OctahedronGeometry(0.082, 1));
    const gSunCoronaA  = track(new THREE.TorusGeometry(0.122, 0.006, 8, 32));
    const gSunCoronaB  = track(new THREE.TorusGeometry(0.152, 0.004, 8, 32));
    const gMoonHemiA   = track(new THREE.SphereGeometry(0.068, 24, 16, 0, Math.PI));
    const gMoonHemiB   = track(new THREE.SphereGeometry(0.068, 24, 16, Math.PI, Math.PI));
    const gMoonSeam    = track(new THREE.TorusGeometry(0.070, 0.004, 8, 32));
    gMoonSeam.rotateY(Math.PI * 0.5);

    // 天枢极轴与中央星图晶球核（带折射水晶棱线 aEdgeMask）
    const gGlobeShellRaw = new THREE.SphereGeometry(0.44, 32, 20);
    const gGlobeShell    = track(attachCrystalEdgeMask(gGlobeShellRaw));
    gGlobeShellRaw.dispose();
    const gGlobeWire   = track(new THREE.WireframeGeometry(new THREE.SphereGeometry(0.405, 16, 10)));
    const gAxisSpindle = track(new THREE.CylinderGeometry(0.009, 0.009, 3.16, 12));
    const gAxisCollar  = track(new THREE.CylinderGeometry(0.056, 0.042, 0.09, 16));
    const gPoleFinial  = track(createFacetedCrownGemGeometry(0.068, 0.115));

    // 中央晶球内 160 颗微星点
    const starPositions = new Float32Array(160 * 3);
    for (let i = 0; i < 160; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * TWO_PI;
      const phi = Math.acos(2 * v - 1);
      const r = 0.24 + Math.random() * 0.15;
      starPositions[i * 3]     = r * Math.sin(phi) * Math.cos(theta);
      starPositions[i * 3 + 1] = r * Math.cos(phi);
      starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    const gInnerStars = track(new THREE.BufferGeometry());
    gInnerStars.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));

    const mountSide = (stage, isInner) => {
      const g = new THREE.Group();
      const armRoot = new THREE.Group();
      armRoot.position.y = 1.92;
      g.add(armRoot);

      const mMainMetal   = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#9f90db' : '#e4e0f6'),
        roughness: 0.08,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.88,
      }));
      mMainMetal.onBeforeCompile = (shader) => { applyCrystalOpticsToShader(shader, this._heroCrystalUniforms); };
      const mTrimBronze  = isInner ? this.materials.mat_metal_silver_track : this.materials.mat_metal_bronze_bright;
      const mBronzeCore  = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#b8a8ec' : '#dcd6f4'),
        roughness: 0.08,
        metalness: 0.10,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity: 0.84,
      }));
      mBronzeCore.onBeforeCompile = (shader) => { applyCrystalOpticsToShader(shader, this._heroCrystalUniforms); };
      const mPerlage     = this.materials.mat_metal_perlage;
      const mGem         = isInner ? this.materials.mat_gem_sapphire : this.materials.mat_gem_obsidian;
      const mRefl        = isInner ? this.materials.mat_reflector_rhodium : this.materials.mat_reflector_gold;

      const mEclBand = track(new THREE.MeshStandardMaterial({
        map: isInner ? eclTexInn : eclTexSurf,
        metalness: 0.42,
        roughness: 0.16,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        side: THREE.DoubleSide,
      }));
      const mSunMat = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(isInner ? '#e6c884' : '#f2d38a'),
        emissive: new THREE.Color(isInner ? '#b07b2e' : '#c89238'),
        emissiveIntensity: isInner ? 0.65 : 0.85,
        metalness: 0.88,
        roughness: 0.14,
        clearcoat: 0.9,
      }));
      const mGlobeWire = track(new THREE.LineBasicMaterial({
        color: isInner ? 0xa9c3e6 : 0xd9b870,
        transparent: true,
        opacity: 0.36,
      }));
      const mStarPts = track(new THREE.PointsMaterial({
        color: isInner ? 0xdbe9ff : 0xfff0c8,
        size: 0.028,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }));

      // === 1. 地平定规外环（双轨镂空桁架 + 48 道游标齿 + 4 方位朱砂校针 + 4 宝石轴承）===
      const horizonGrp = new THREE.Group();
      const hTop = new THREE.Mesh(gHorizTop, mMainMetal);
      hTop.position.y = 0.068;
      const hBot = new THREE.Mesh(gHorizBot, mPerlage);
      hBot.position.y = -0.068;
      const hFilTop = new THREE.Mesh(gHorizFillet, mTrimBronze);
      hFilTop.position.y = 0.088;
      const hFilBot = new THREE.Mesh(gHorizFillet, mTrimBronze);
      hFilBot.position.y = -0.088;
      horizonGrp.add(hTop, hBot, hFilTop, hFilBot);

      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TWO_PI;
        const strut = new THREE.Mesh(gStrutPin, mBronzeCore);
        strut.position.set(Math.cos(a) * 1.63, 0, Math.sin(a) * 1.63);
        horizonGrp.add(strut);
      }
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TWO_PI;
        const isCard = i % 12 === 0;
        const tooth = new THREE.Mesh(gTickTooth, isCard ? this.materials.mat_reflector_gold : mTrimBronze);
        tooth.position.set(Math.cos(a) * 1.70, 0.072, Math.sin(a) * 1.70);
        tooth.rotation.y = -a + Math.PI * 0.5;
        if (isCard) tooth.scale.set(1.25, 1.15, 1.35);
        horizonGrp.add(tooth);
      }
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TWO_PI;
        const ptr = new THREE.Mesh(gTickTooth, mTrimBronze);
        ptr.scale.set(1.6, 1.2, 1.8);
        ptr.position.set(Math.cos(a) * 1.56, 0.078, Math.sin(a) * 1.56);
        ptr.rotation.y = -a + Math.PI * 0.5;
        horizonGrp.add(ptr);

        const bearing = createGemBearingAssembly({
          radius: 0.062,
          gemMat: mGem,
          reflectorMat: mRefl,
          chatonMat: mTrimBronze,
          bluedMat: this.materials.mat_metal_blued_steel,
          slotMat: this.materials.mat_screw_slot,
          sign: 1,
          withScrews: true,
        });
        bearing.position.set(Math.cos(a + Math.PI * 0.25) * 1.63, 0.095, Math.sin(a + Math.PI * 0.25) * 1.63);
        bearing.rotation.y = -(a + Math.PI * 0.25);
        horizonGrp.add(bearing);
      }
      armRoot.add(horizonGrp);

      // === 2. 子午双经环（倾角极轴支架，建立天球南北极）===
      const polarFrame = new THREE.Group();
      polarFrame.rotation.z = 21.5 * DEG2RAD; // 优雅北极仰角，令大厅斜切镜头下浑天球笼轮廓极致通透
      armRoot.add(polarFrame);

      const merA = new THREE.Mesh(gMeridian, mBronzeCore);
      merA.rotation.x = Math.PI * 0.5;
      const merB = new THREE.Mesh(gColure, mMainMetal);
      merB.rotation.z = Math.PI * 0.5;
      polarFrame.add(merA, merB);

      // 赤道参考细丝环（垂直于天极轴）
      const eqRing = new THREE.Mesh(gEqRing, mTrimBronze);
      polarFrame.add(eqRing);

      // 天枢穿心极轴 + 南北双宝石极枢尖顶
      const axisMesh = new THREE.Mesh(gAxisSpindle, mTrimBronze);
      polarFrame.add(axisMesh);
      for (const sgn of [-1, 1]) {
        const col = new THREE.Mesh(gAxisCollar, mMainMetal);
        col.position.y = sgn * 1.48;
        const fin = new THREE.Mesh(gPoleFinial, mGem);
        fin.position.y = sgn * 1.66;
        polarFrame.add(col, fin);
      }

      // === 3. 23.44° 黄道廿四节气斜环（随右侧冬至/春分/夏至/秋分与实时黄经精确转动）===
      const eclipticSpin = new THREE.Group();
      polarFrame.add(eclipticSpin);

      const eclipticTilt = new THREE.Group();
      eclipticTilt.rotation.x = 23.44 * DEG2RAD;
      eclipticSpin.add(eclipticTilt);

      const eclBand = new THREE.Mesh(gEclipticCyl, mEclBand);
      const eclTopFlange = new THREE.Mesh(gEclFlange, mTrimBronze);
      eclTopFlange.position.y = 0.074;
      const eclBotFlange = new THREE.Mesh(gEclFlange, mTrimBronze);
      eclBotFlange.position.y = -0.074;
      const solarRail = new THREE.Mesh(gSolarRail, mTrimBronze);
      eclipticTilt.add(eclBand, eclTopFlange, eclBotFlange, solarRail);

      // 实时太阳黄经载具 + 缎面鎏金切面日轮（独立外轨 R=1.32，与黄道环零穿模！）
      const sunCarrier = new THREE.Group();
      eclipticTilt.add(sunCarrier);

      const sunOrbGroup = new THREE.Group();
      sunOrbGroup.position.set(1.32, 0, 0);
      const sunCore = new THREE.Mesh(gSunCore, mSunMat);
      const sunCorA = new THREE.Mesh(gSunCoronaA, mTrimBronze);
      sunCorA.rotation.x = Math.PI * 0.42;
      const sunCorB = new THREE.Mesh(gSunCoronaB, mTrimBronze);
      sunCorB.rotation.y = Math.PI * 0.35;
      sunOrbGroup.add(sunCore, sunCorA, sunCorB);
      sunCarrier.add(sunOrbGroup);

      // === 4. 5.14° 白道月轨 + 分体月相球（独立内轨 R=0.86，与黄道及晶核清晰分离！）===
      const lunarTilt = new THREE.Group();
      lunarTilt.rotation.x = 5.14 * DEG2RAD;
      lunarTilt.rotation.z = -3.8 * DEG2RAD;
      eclipticTilt.add(lunarTilt);

      lunarTilt.add(new THREE.Mesh(gLunarRing, this.materials.mat_metal_silver_track));
      lunarTilt.add(new THREE.Mesh(gLunarInner, mTrimBronze));

      const moonCarrier = new THREE.Group();
      moonCarrier.rotation.y = astro.moonLonDeg * DEG2RAD;
      lunarTilt.add(moonCarrier);

      const moonOrbGroup = new THREE.Group();
      moonOrbGroup.position.set(0.86, 0, 0);
      const mHemiSilver = new THREE.Mesh(gMoonHemiA, this.materials.mat_moon_silver);
      const mHemiDark   = new THREE.Mesh(gMoonHemiB, this.materials.mat_moon_aventurine);
      const mSeam       = new THREE.Mesh(gMoonSeam, mTrimBronze);
      moonOrbGroup.add(mHemiSilver, mHemiDark, mSeam);
      moonOrbGroup.rotation.y = astro.moonPhaseRad;
      moonCarrier.add(moonOrbGroup);

      // === 5. 中央光学星图玻璃球核（真折射水晶球壳 + 黄金经纬网 + 160 颗微星辰）===
      const starGlobe = new THREE.Group();
      const globeShell = new THREE.Mesh(gGlobeShell, mMainMetal);
      globeShell.userData.armillaryPart = 'globe';
      const globeLat   = new THREE.LineSegments(gGlobeWire, mGlobeWire);
      const globePts   = new THREE.Points(gInnerStars, mStarPts);
      starGlobe.add(globeShell, globeLat, globePts);
      polarFrame.add(starGlobe);

      // 绑定交互拾取标签（区分星核 / 黄道 / 白道 / 环框）
      armRoot.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.interactiveType = 'armillary';
          obj.userData.realmSide = isInner ? 'inner' : 'surface';
          if (!obj.userData.armillaryPart) obj.userData.armillaryPart = 'ring';
        }
      });
      eclipticTilt.traverse((obj) => { if (obj.isMesh) obj.userData.armillaryPart = 'ecliptic'; });
      lunarTilt.traverse((obj) => { if (obj.isMesh) obj.userData.armillaryPart = 'lunar'; });
      starGlobe.traverse((obj) => { if (obj.isMesh) obj.userData.armillaryPart = 'globe'; });

      this.activeHero.armillaryRigs.push({
        isInner,
        root: armRoot,
        horizonGrp,
        polarFrame,
        eclipticSpin,
        sunCarrier,
        sunOrbGroup,
        sunCorA,
        sunCorB,
        moonCarrier,
        moonOrbGroup,
        starGlobe,
        globeLat,
        globePts,
        mGlobeWire,
        mStarPts,
      });

      stage.add(g);
      return g;
    };

    this.activeHero.topObjects.push(mountSide(this.heroStageTop, false));
    this.activeHero.bottomObjects.push(mountSide(this.heroStageBottom, true));
  }

  /**
   * 频道 06（无限画布）：高定博物馆雕刻画框 × 保留双精品模式（02 异界橱窗 & 03 暗房显影）
   * - 画框全面升级：三阶雕塑感深胡桃乌木外框 + 内凹45°斜切鎏金画线 + 四角浮雕包角与红/蓝宝石镶座 + 顶部弧形黄铜画廊射灯杆 + 底部精刻铜铭牌
   * - 模式 02 stencil：深化真 3D 异界橱窗（带暗盒内壁、起翘重檐水阁、前景古松剪影、桥上缓步提灯人，并与 03 时辰天光实时同步！）
   * - 模式 03 torch  ：深化暗房提灯显影（支持一键试贴达芬奇/神性名画 JPG，自动实时生成精准边缘素描线稿层与全彩层！）
   */
  _buildHeroPortalGate() {
    const track = (res) => { if (res) this.activeHero.disposables.push(res); return res; };

    // 高定透明水晶古典三联画框（无上下支架、无白色底座、三框全部采用真背景折射水晶材质！）
    const W = 2.40, H = 1.60;
    const hw = 1.04, hh = 0.645; // 中幅画布尺寸 2.08 × 1.29 (1.618:1)
    const makeRectFrame = (ow, oh, iw, ih, depth, bevT, bevS, zOff = 0) => {
      const sh = new THREE.Shape();
      sh.moveTo(-ow, -oh); sh.lineTo(ow, -oh); sh.lineTo(ow, oh); sh.lineTo(-ow, oh); sh.closePath();
      const hl = new THREE.Path();
      hl.moveTo(-iw, -ih); hl.lineTo(-iw, ih); hl.lineTo(iw, ih); hl.lineTo(iw, -ih); hl.closePath();
      sh.holes.push(hl);
      const g = new THREE.ExtrudeGeometry(sh, {
        depth, bevelEnabled: true, bevelThickness: bevT, bevelSize: bevS, bevelSegments: 2,
      });
      g.translate(0, 0, zOff - depth * 0.5);
      return track(attachCrystalEdgeMask(g));
    };

    const gPlaque      = track(new THREE.BoxGeometry(0.68, 0.068, 0.020));
    const gCanvasPlane = track(new THREE.PlaneGeometry(hw * 2.01, hh * 2.01));

    // 中幅 方案 B（法式巴洛克路易十四）透明水晶雕刻几何（无灯架、无底座）
    const gBaroqueBole   = makeRectFrame(hw + 0.20, hh + 0.20, hw + 0.145, hh + 0.145, 0.11, 0.018, 0.014, -0.01);
    const gBaroqueOuter  = makeRectFrame(hw + 0.175, hh + 0.175, hw + 0.065, hh + 0.065, 0.09, 0.020, 0.016, 0.0);
    const gBaroqueCove   = makeRectFrame(hw + 0.070, hh + 0.070, hw + 0.022, hh + 0.022, 0.068, 0.010, 0.008, 0.014);
    const gBaroqueFillet = track(new THREE.ExtrudeGeometry((() => {
      const sh = new THREE.Shape();
      sh.moveTo(-(hw + 0.028), -(hh + 0.028)); sh.lineTo(hw + 0.028, -(hh + 0.028));
      sh.lineTo(hw + 0.028, hh + 0.028); sh.lineTo(-(hw + 0.028), hh + 0.028); sh.closePath();
      const hl = new THREE.Path();
      hl.moveTo(-hw, -hh); hl.lineTo(-hw, hh); hl.lineTo(hw, hh); hl.lineTo(hw, -hh); hl.closePath();
      sh.holes.push(hl); return sh;
    })(), { depth: 0.056, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.005, bevelSegments: 1 }));
    gBaroqueFillet.translate(0, 0, -0.012);

    const scrollSh = new THREE.Shape();
    scrollSh.moveTo(0, 0);
    scrollSh.quadraticCurveTo(0.16, 0.02, 0.19, 0.13);
    scrollSh.quadraticCurveTo(0.13, 0.13, 0.10, 0.10);
    scrollSh.quadraticCurveTo(0.09, 0.16, 0.02, 0.19);
    scrollSh.quadraticCurveTo(-0.02, 0.10, 0, 0);
    const gBaroqueScroll = track(attachCrystalEdgeMask(new THREE.ExtrudeGeometry(scrollSh, {
      depth: 0.046, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.008, bevelSegments: 2,
    })));
    const gCrestTorus = track(attachCrystalEdgeMask(new THREE.TorusGeometry(0.078, 0.020, 8, 20)));
    const gBeadGeo    = track(new THREE.SphereGeometry(0.012, 8, 8));
    const gGemOct     = track(new THREE.OctahedronGeometry(0.026, 0));

    // 模式 03：中幅 3 幅文艺复兴名画 + 左右两幅公有领域名画（蒙娜丽莎 & 星月夜）
    const onArtUpgraded = (artIdx, srcType) => {
      this.portalInteraction.artSources[artIdx] = srcType;
      this.options.onPortalModeState?.({
        mode: this.portalMode,
        torchStage: this.portalInteraction.torchStage,
        artIndex: this.portalInteraction.artIndex,
        artSource: this.portalInteraction.artSources[this.portalInteraction.artIndex],
      });
    };
    const gallerySurf = createMasterpieceGalleryPack(false, onArtUpgraded);
    const galleryInn  = createMasterpieceGalleryPack(true, null);
    const onSideUpgraded = (id, srcType) => { this.portalInteraction.sideSources[id] = srcType; };
    const monaSurf = createSideMasterpiecePack('mona_lisa', false, onSideUpgraded);
    const monaInn  = createSideMasterpiecePack('mona_lisa', true, null);
    const starSurf = createSideMasterpiecePack('starry_night', false, onSideUpgraded);
    const starInn  = createSideMasterpiecePack('starry_night', true, null);
    this.activeHero.disposables.push(gallerySurf, galleryInn, monaSurf, monaInn, starSurf, starInn);

    // 统一水晶折射画框材质工厂（共享实时背景折射 Uniform）
    const makeCrystalFrameMat = (hex, opacity = 0.88, opts = null) => {
      const m = track(new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(hex),
        roughness: opts?.roughness ?? 0.09,
        metalness: opts?.metalness ?? 0.08,
        emissive: opts?.emissive ? new THREE.Color(opts.emissive) : new THREE.Color(0x000000),
        emissiveIntensity: opts?.emissiveIntensity ?? 0.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        transparent: true,
        opacity,
      }));
      m.onBeforeCompile = (shader) => { applyCrystalOpticsToShader(shader, this._heroCrystalUniforms); };
      return m;
    };

    const mCassettaOuter = makeCrystalFrameMat('#8e82be', 0.90, { roughness: 0.10, metalness: 0.14, emissive: '#1e1938', emissiveIntensity: 0.22 });
    const mCassettaGold  = makeCrystalFrameMat('#c8bef0', 0.90, { roughness: 0.08, metalness: 0.10 });
    const mBaroqueBole   = makeCrystalFrameMat('#8674b8', 0.88, { roughness: 0.10, metalness: 0.14, emissive: '#22183c', emissiveIntensity: 0.22 });
    const mBaroqueGold   = makeCrystalFrameMat('#e8e0ff', 0.90, { roughness: 0.07, metalness: 0.12 });
    const mWalnutCrystal = makeCrystalFrameMat('#2f2a56', 0.94, { roughness: 0.12, metalness: 0.18, emissive: '#14102e', emissiveIntensity: 0.26 });
    const mWalnutInner   = makeCrystalFrameMat('#201c42', 0.92, { roughness: 0.14, metalness: 0.16 });
    const mCollarCrystal = makeCrystalFrameMat('#3b346b', 0.95, { roughness: 0.12, metalness: 0.22, emissive: '#1b1640', emissiveIntensity: 0.28 });

    const makePlaqueTex = (text) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 68;
      const ctx = c.getContext('2d');
      const pg = ctx.createLinearGradient(0, 0, 512, 68);
      pg.addColorStop(0, '#1d160e'); pg.addColorStop(0.5, '#2e2315'); pg.addColorStop(1, '#1a140d');
      ctx.fillStyle = pg; ctx.fillRect(0, 0, 512, 68);
      ctx.strokeStyle = 'rgba(232, 199, 128, 0.85)'; ctx.lineWidth = 3;
      ctx.strokeRect(5, 5, 502, 58);
      ctx.fillStyle = '#fae7b4'; ctx.font = '700 20px "Cinzel", Georgia, serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 35);
      const tex = track(new THREE.CanvasTexture(c));
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };
    const makePlaqueMat = (text) => track(new THREE.MeshBasicMaterial({ map: makePlaqueTex(text) }));

    const makeSideShaderMat = (pack, isInner) => {
      const sp = pack.spec;
      return track(new THREE.ShaderMaterial({
        uniforms: {
          tPaint: { value: pack.paintTex },
          tSketch: { value: pack.sketchTex },
          tDepth: { value: pack.depthTex },
          uAspect: { value: sp.aspectW / sp.aspectH },
          uLightPos: { value: new THREE.Vector2(sp.lightPos[0], sp.lightPos[1]) },
          uLightDir: { value: new THREE.Vector2((sp.lightDir || [0, -1])[0], (sp.lightDir || [0, -1])[1]) },
          uRaySpread: { value: sp.raySpread || 0.6 },
          uLightCol: { value: new THREE.Color(sp.lightColor) },
          uParallaxStr: { value: sp.parallaxStrength || 0.032 },
          uParallax: { value: new THREE.Vector2(0, 0) },
          uTime: { value: 0 },
          uMouse: { value: new THREE.Vector2(0.5, 0.5) },
          uHover: { value: 0 },
          uFocusDim: { value: 1.0 },
          uStage: { value: 2.0 },
          uRealm: { value: isInner ? 1.0 : 0.0 },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D tPaint; uniform sampler2D tSketch; uniform sampler2D tDepth;
          uniform float uAspect; uniform vec2 uLightPos; uniform vec2 uLightDir;
          uniform float uRaySpread; uniform vec3 uLightCol; uniform float uParallaxStr;
          uniform vec2 uParallax; uniform float uTime; uniform vec2 uMouse;
          uniform float uHover; uniform float uFocusDim; uniform float uStage; uniform float uRealm;
          varying vec2 vUv;
          float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
          float noise2(vec2 p){
            vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
            float a=hash21(i), b=hash21(i+vec2(1.0,0.0)), c=hash21(i+vec2(0.0,1.0)), d=hash21(i+vec2(1.0,1.0));
            return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
          }
          void main() {
            vec2 edge = smoothstep(0.0,0.10,vUv)*smoothstep(0.0,0.10,1.0-vUv);
            float eMask = edge.x*edge.y;
            vec2 pUv = vUv;
            for(int i=0;i<3;i++){ float d=texture2D(tDepth,clamp(pUv,0.004,0.996)).r; pUv=vUv-uParallax*uParallaxStr*(d-0.44)*eMask; }
            pUv=clamp(pUv,0.002,0.998);
            vec3 colP=texture2D(tPaint,pUv).rgb;
            vec3 colS=texture2D(tSketch,pUv).rgb;
            vec2 asp=vec2(max(uAspect,0.5),1.0);
            float distL=length((pUv-uLightPos)*asp);
            float glow=exp(-distL*4.2)*(0.18+0.07*sin(uTime*1.3)+0.16*uHover)*mix(0.9,0.72,uRealm);
            vec3 liv=colP+uLightCol*glow;
            float lum=dot(liv,vec3(0.299,0.587,0.114));
            vec3 wash=mix(vec3(lum*0.95,lum*0.89,lum*0.79),liv,0.42);
            vec3 base=mix(colS,wash,clamp(uStage,0.0,1.0));
            base=mix(base,liv,clamp(uStage-1.0,0.0,1.0));
            float dm=length((vUv-uMouse)*asp);
            float brushNoise=noise2(vUv*14.0+uTime*0.4)*0.075;
            float lampR=mix(0.22,0.36,uHover);
            float reveal=smoothstep(lampR+0.11,lampR-0.08,dm+brushNoise)*uHover;
            vec3 col;
            if (uStage > 1.5) {
              float spot=exp(-dm*3.1)*0.16*uHover;
              col=base+uLightCol*spot;
            } else {
              col=mix(base,liv,reveal);
              float rim=exp(-pow(dm+brushNoise-lampR,2.0)*240.0)*0.48*uHover;
              col+=mix(vec3(0.96,0.80,0.46),vec3(0.76,0.80,1.0),uRealm)*rim;
            }
            gl_FragColor=vec4(col*uFocusDim,1.0);
          }
        `,
        side: THREE.DoubleSide,
      }));
    };

    // 模式 02 深化 3D 异界橱窗共用几何（起翘重檐水阁 + 折桥 + 提灯行者 + 暗盒内壁）
    const gPavRoofLo  = track(new THREE.ConeGeometry(0.98, 0.30, 4));
    gPavRoofLo.rotateY(Math.PI * 0.25);
    const gPavRoofHi  = track(new THREE.ConeGeometry(0.64, 0.26, 4));
    gPavRoofHi.rotateY(Math.PI * 0.25);
    const gPavPillar  = track(new THREE.CylinderGeometry(0.025, 0.028, 0.58, 8));
    const gPavPlinth  = track(new THREE.BoxGeometry(1.48, 0.14, 1.48));
    const gPavScreen  = track(new THREE.BoxGeometry(0.84, 0.44, 0.84));
    const gBridgeDeck = track(new THREE.BoxGeometry(1.35, 0.045, 0.24));
    const gWalkerBody = track(new THREE.ConeGeometry(0.045, 0.24, 8));
    const gWalkerHead = track(new THREE.SphereGeometry(0.026, 10, 8));
    const gWalkerLamp = track(new THREE.OctahedronGeometry(0.024, 0));
    const gMoonDisc   = track(new THREE.CircleGeometry(0.58, 40));
    const gLantern    = track(new THREE.CylinderGeometry(0.032, 0.026, 0.064, 8));
    const gWaterFloor = track(new THREE.PlaneGeometry(7.6, 6.6));
    gWaterFloor.rotateX(-Math.PI * 0.5);
    const gMtnPeak    = track(new THREE.ConeGeometry(1.45, 1.85, 5));
    const gStepStone  = track(new THREE.CylinderGeometry(0.18, 0.20, 0.04, 12));
    const gPineTrunk  = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.85, -0.30, 0.72),
      new THREE.Vector3(-1.42,  0.22, 0.68),
      new THREE.Vector3(-0.92,  0.54, 0.62),
    ]), 16, 0.028, 7, false));
    const gPinePad    = track(new THREE.SphereGeometry(0.24, 10, 8));

    // 高级胡桃乌木漆面材质（高光清漆 + 深沉温润木纹基调）
    const mLuxuryFrame = track(new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#181412'),
      metalness: 0.36,
      roughness: 0.24,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.55,
    }));

    const mountSide = (stage, isInner) => {
      const g = new THREE.Group();
      const stageWrap = new THREE.Group();
      stageWrap.position.y = 1.98;
      g.add(stageWrap);

      const gateRoot = new THREE.Group();
      stageWrap.add(gateRoot);

      const mGilt  = isInner ? this.materials.mat_metal_silver_track : this.materials.mat_metal_bronze_bright;
      const mGem   = isInner ? this.materials.mat_gem_sapphire : this.materials.mat_gem_ruby;

      // 1. 中幅：方案 B 法式巴洛克路易十四透明水晶画框（无上下支架、无底座）
      gateRoot.add(
        new THREE.Mesh(gBaroqueBole, mBaroqueBole),
        new THREE.Mesh(gBaroqueOuter, mBaroqueGold),
        new THREE.Mesh(gBaroqueCove, mBaroqueBole),
        new THREE.Mesh(gBaroqueFillet, mGilt)
      );
      const centerPlaque = new THREE.Mesh(gPlaque, makePlaqueMat("L'ULTIMA CENA · DA VINCI"));
      centerPlaque.position.set(0, -(hh + 0.11), 0.088);
      gateRoot.add(centerPlaque);

      for (const sx of [-1, 1]) {
        for (const sy of [-1, 1]) {
          const sc = new THREE.Mesh(gBaroqueScroll, mBaroqueGold);
          sc.position.set(sx * (hw + 0.165), sy * (hh + 0.165), 0.056);
          sc.scale.set(-sx, -sy, 1);
          const gem = new THREE.Mesh(gGemOct, mGilt);
          gem.position.set(sx * (hw + 0.112), sy * (hh + 0.112), 0.115);
          gem.scale.set(1, 1, 0.55);
          gateRoot.add(sc, gem);
        }
      }
      for (const sy of [1, -1]) {
        const crest = new THREE.Mesh(gCrestTorus, mBaroqueGold);
        crest.position.set(0, sy * (hh + 0.132), 0.095);
        crest.scale.set(1.65, sy > 0 ? 0.72 : 0.55, 0.62);
        const cab = new THREE.Mesh(gGemOct, mGem);
        cab.position.set(0, sy * (hh + 0.132), 0.112);
        cab.scale.set(1.15, 0.85, 0.55);
        gateRoot.add(crest, cab);
      }
      for (let i = -7; i <= 7; i++) {
        if (i === 0) continue;
        for (const sy of [1, -1]) {
          const bead = new THREE.Mesh(gBeadGeo, mGilt);
          bead.position.set(i * (hw * 0.12), sy * (hh + 0.044), 0.072);
          gateRoot.add(bead);
        }
      }

      // 构建左幅（蒙娜丽莎 · 方案 A 文艺复兴卡塞塔透明水晶框）与右幅（星月夜 · 方案 C MoMA 烟晶金线框）
      const buildSideFrame = (pack, styleKey, triptychIdx) => {
        const grp = new THREE.Group();
        const sw = pack.spec.aspectW, sh = pack.spec.aspectH;
        const shw = sw * 0.5, shh = sh * 0.5;
        const sMat = makeSideShaderMat(pack, isInner);
        const sPane = new THREE.Mesh(track(new THREE.PlaneGeometry(sw, sh)), sMat);
        sPane.position.z = 0.002;
        sPane.userData.interactiveType = 'portalCanvas';
        sPane.userData.triptychIndex = triptychIdx;
        sPane.userData.realmSide = isInner ? 'inner' : 'surface';
        grp.add(sPane);

        if (styleKey === 'cassetta') {
          grp.add(
            new THREE.Mesh(makeRectFrame(shw + 0.165, shh + 0.165, shw + 0.122, shh + 0.122, 0.092, 0.015, 0.011, -0.012), mCassettaOuter),
            new THREE.Mesh(makeRectFrame(shw + 0.126, shh + 0.126, shw + 0.038, shh + 0.038, 0.072, 0.010, 0.008, 0.0), mCassettaGold),
            new THREE.Mesh(makeRectFrame(shw + 0.042, shh + 0.042, shw - 0.002, shh - 0.002, 0.056, 0.006, 0.005, 0.010), mGilt)
          );
          for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
            const boss = new THREE.Mesh(track(attachCrystalEdgeMask(new THREE.BoxGeometry(0.11, 0.11, 0.042))), mCassettaGold);
            boss.position.set(sx * (shw + 0.086), sy * (shh + 0.086), 0.058);
            const ros = new THREE.Mesh(gGemOct, mGilt);
            ros.position.set(sx * (shw + 0.086), sy * (shh + 0.086), 0.082);
            ros.scale.set(1, 1, 0.45);
            grp.add(boss, ros);
          }
        } else {
          grp.add(
            new THREE.Mesh(makeRectFrame(shw + 0.140, shh + 0.140, shw + 0.054, shh + 0.054, 0.088, 0.010, 0.008, -0.012), mWalnutCrystal),
            new THREE.Mesh(makeRectFrame(shw + 0.056, shh + 0.056, shw + 0.024, shh + 0.024, 0.060, 0.004, 0.003, 0.0), mWalnutInner),
            new THREE.Mesh(makeRectFrame(shw + 0.026, shh + 0.026, shw - 0.002, shh - 0.002, 0.050, 0.005, 0.004, 0.010), mGilt),
            new THREE.Mesh(makeRectFrame(shw + 0.172, shh + 0.172, shw + 0.144, shh + 0.144, 0.048, 0.008, 0.008, 0.006), mCollarCrystal)
          );
        }
        const pq = new THREE.Mesh(gPlaque, makePlaqueMat(pack.spec.plaque));
        pq.scale.set(0.84, 0.92, 1.0);
        pq.position.set(0, -(shh + 0.095), 0.072);
        grp.add(pq);

        // Generous raycast hit plane seated slightly behind sPane so hovering painting hits exact 1:1 UV
        const hit = new THREE.Mesh(
          track(new THREE.PlaneGeometry(sw + 0.34, sh + 0.34)),
          track(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false }))
        );
        hit.position.z = -0.008;
        hit.userData.interactiveType = 'portalCanvas';
        hit.userData.triptychIndex = triptychIdx;
        hit.userData.realmSide = isInner ? 'inner' : 'surface';
        grp.add(hit);

        stageWrap.add(grp);
        return { root: grp, mat: sMat, mouseUv: new THREE.Vector2(0.5, 0.5), parallax: new THREE.Vector2(0, 0), hoverVal: 0, pos: new THREE.Vector3(), velPos: new THREE.Vector3(), rot: new THREE.Vector3(), velRot: new THREE.Vector3(), scale: 1, velScale: 0 };
      };

      const sideLeft  = buildSideFrame(isInner ? monaInn : monaSurf, 'cassetta', 0);
      const sideRight = buildSideFrame(isInner ? starInn : starSurf, 'walnut', 2);

      // =====================================================================
      // 模式 02：stencil — 深化真 3D 异界橱窗（硬件 Stencil + 提灯行者 + 03 天光联动）
      // =====================================================================
      const grpStencil = new THREE.Group();
      const sRef = isInner ? 2 : 1;

      const maskMat = track(new THREE.MeshBasicMaterial({
        colorWrite: false, depthWrite: false,
        stencilWrite: true, stencilRef: sRef,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilFail: THREE.KeepStencilOp,
        stencilZFail: THREE.KeepStencilOp,
        stencilZPass: THREE.ReplaceStencilOp,
      }));
      const maskMesh = new THREE.Mesh(gCanvasPlane, maskMat);
      maskMesh.position.z = -0.002;
      maskMesh.renderOrder = 10;
      maskMesh.userData.interactiveType = 'portalCanvas';
      maskMesh.userData.realmSide = isInner ? 'inner' : 'surface';
      grpStencil.add(maskMesh);

      const makeStencilMat = (MatClass, params) => track(new MatClass({
        ...params,
        stencilWrite: true,
        stencilRef: sRef,
        stencilFunc: THREE.EqualStencilFunc,
        stencilFail: THREE.KeepStencilOp,
        stencilZFail: THREE.KeepStencilOp,
        stencilZPass: THREE.KeepStencilOp,
      }));

      const portalSkyMat = makeStencilMat(THREE.ShaderMaterial, {
        uniforms: {
          uTopCol: { value: new THREE.Color(isInner ? '#060a14' : '#121b2d') },
          uBotCol: { value: new THREE.Color(isInner ? '#1a2538' : '#4a352d') },
        },
        vertexShader: /* glsl */`
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */`
          uniform vec3 uTopCol;
          uniform vec3 uBotCol;
          varying vec2 vUv;
          void main() {
            gl_FragColor = vec4(mix(uBotCol, uTopCol, smoothstep(0.16, 0.90, vUv.y)), 1.0);
          }
        `,
        depthWrite: false,
      });
      const portalSky = new THREE.Mesh(track(new THREE.PlaneGeometry(11.5, 7.8)), portalSkyMat);
      portalSky.position.set(0, 0.2, -5.4);
      portalSky.renderOrder = 11;
      grpStencil.add(portalSky);

      const miniWorld = new THREE.Group();
      miniWorld.position.set(0, -0.42, -1.85);
      grpStencil.add(miniWorld);

      const mPavDark  = makeStencilMat(THREE.MeshStandardMaterial, { color: '#171c26', metalness: 0.72, roughness: 0.26 });
      const mPavGold  = makeStencilMat(THREE.MeshStandardMaterial, { color: isInner ? '#9ec0e8' : '#deb86a', metalness: 0.88, roughness: 0.22 });
      const mPavStone = makeStencilMat(THREE.MeshStandardMaterial, { color: '#333b48', roughness: 0.68, metalness: 0.15 });
      const mScreen   = makeStencilMat(THREE.MeshBasicMaterial, { color: isInner ? 0x6ea6df : 0xf4bd6e, transparent: true, opacity: 0.78 });
      const mWater    = makeStencilMat(THREE.MeshStandardMaterial, { color: isInner ? '#09111f' : '#111a28', metalness: 0.84, roughness: 0.10 });
      const mMoon     = makeStencilMat(THREE.MeshBasicMaterial, { color: isInner ? 0xdcecff : 0xfff0d0 });
      const mMtn      = makeStencilMat(THREE.MeshStandardMaterial, { color: isInner ? '#0f1726' : '#192332', roughness: 0.88 });
      const mLantern  = makeStencilMat(THREE.MeshBasicMaterial, { color: isInner ? 0xaad4ff : 0xffbe68 });
      const mPineWood = makeStencilMat(THREE.MeshStandardMaterial, { color: '#1b1614', roughness: 0.85 });
      const mPineLeaf = makeStencilMat(THREE.MeshStandardMaterial, { color: isInner ? '#12262e' : '#19352b', roughness: 0.82 });

      const waterMesh = new THREE.Mesh(gWaterFloor, mWater);
      waterMesh.position.set(0, -0.32, -0.6);
      miniWorld.add(waterMesh);

      const pavGrp = new THREE.Group();
      pavGrp.position.set(0.28, -0.24, -0.35);
      pavGrp.add(new THREE.Mesh(gPavPlinth, mPavStone));
      for (const sx of [-0.50, 0.50]) for (const sz of [-0.50, 0.50]) {
        const pil = new THREE.Mesh(gPavPillar, mPavGold);
        pil.position.set(sx, 0.36, sz);
        pavGrp.add(pil);
      }
      const scr = new THREE.Mesh(gPavScreen, mScreen);
      scr.position.y = 0.34;
      const roofLo = new THREE.Mesh(gPavRoofLo, mPavDark);
      roofLo.position.y = 0.79;
      const roofHi = new THREE.Mesh(gPavRoofHi, mPavDark);
      roofHi.position.y = 1.08;
      pavGrp.add(scr, roofLo, roofHi);
      miniWorld.add(pavGrp);

      const bridge = new THREE.Mesh(gBridgeDeck, mPavStone);
      bridge.position.set(-0.62, -0.24, 0.25);
      bridge.rotation.y = 0.26;
      miniWorld.add(bridge);

      const walkerGrp = new THREE.Group();
      const wb = new THREE.Mesh(gWalkerBody, mPavDark); wb.position.y = 0.12;
      const wh = new THREE.Mesh(gWalkerHead, mPavDark); wh.position.y = 0.26;
      const wl = new THREE.Mesh(gWalkerLamp, mLantern); wl.position.set(0.08, 0.16, 0.04);
      walkerGrp.add(wb, wh, wl);
      walkerGrp.position.set(-0.62, -0.22, 0.25);
      miniWorld.add(walkerGrp);

      const pineGrp = new THREE.Group();
      pineGrp.add(new THREE.Mesh(gPineTrunk, mPineWood));
      for (const [px, py, pz, sx, sy] of [[-1.32, 0.38, 0.66, 1.3, 0.45], [-0.95, 0.58, 0.60, 1.5, 0.42], [-1.58, 0.16, 0.70, 1.1, 0.40]]) {
        const pad = new THREE.Mesh(gPinePad, mPineLeaf);
        pad.position.set(px, py, pz);
        pad.scale.set(sx, sy, 0.7);
        pineGrp.add(pad);
      }
      miniWorld.add(pineGrp);

      for (let st = 0; st < 4; st++) {
        const stone = new THREE.Mesh(gStepStone, mPavStone);
        stone.position.set(-0.35 + st * 0.28, -0.30, 0.76 - st * 0.18);
        miniWorld.add(stone);
      }
      const moonMesh = new THREE.Mesh(gMoonDisc, mMoon);
      moonMesh.position.set(-1.12, 1.16, -2.62);
      miniWorld.add(moonMesh);

      for (const [mx, my, mz, ms] of [[-2.05, 0.18, -2.35, 1.15], [1.78, 0.26, -2.55, 1.38], [0.22, 0.06, -2.95, 1.05]]) {
        const pk = new THREE.Mesh(gMtnPeak, mMtn);
        pk.position.set(mx, my, mz);
        pk.scale.set(ms * 1.18, ms, ms);
        miniWorld.add(pk);
      }
      const skyLanterns = [];
      for (let li = 0; li < 9; li++) {
        const lm = new THREE.Mesh(gLantern, mLantern);
        const lx = (Math.random() - 0.5) * 3.1;
        const ly = -0.1 + Math.random() * 1.9;
        const lz = -1.6 + Math.random() * 1.8;
        lm.position.set(lx, ly, lz);
        miniWorld.add(lm);
        skyLanterns.push({ mesh: lm, baseX: lx, baseY: ly, speed: 0.14 + Math.random() * 0.16, phase: li * 1.4 });
      }
      miniWorld.traverse((o) => { if (o.isMesh) o.renderOrder = 12; });
      gateRoot.add(grpStencil);

      // =====================================================================
      // 模式 03：torch — 三大文艺复兴神性名画「2.5D 深度视差 × 动态神光 × 按住拖动切画」
      // =====================================================================
      const grpTorch = new THREE.Group();
      const gal = isInner ? galleryInn : gallerySurf;
      const sp0 = gal[0].spec, sp1 = gal[1].spec;
      const torchMat = track(new THREE.ShaderMaterial({
        uniforms: {
          tPaintA:      { value: gal[0].paintTex },
          tSketchA:     { value: gal[0].sketchTex },
          tDepthA:      { value: gal[0].depthTex },
          uLightPosA:   { value: new THREE.Vector2(sp0.lightPos[0], sp0.lightPos[1]) },
          uLightDirA:   { value: new THREE.Vector2((sp0.lightDir || [0, -1])[0], (sp0.lightDir || [0, -1])[1]) },
          uRaySpreadA:  { value: sp0.raySpread || 0.5 },
          uLightColA:   { value: new THREE.Color(sp0.lightColor) },
          uParallaxStrA:{ value: sp0.parallaxStrength },

          tPaintB:      { value: gal[1].paintTex },
          tSketchB:     { value: gal[1].sketchTex },
          tDepthB:      { value: gal[1].depthTex },
          uLightPosB:   { value: new THREE.Vector2(sp1.lightPos[0], sp1.lightPos[1]) },
          uLightDirB:   { value: new THREE.Vector2((sp1.lightDir || [0, -1])[0], (sp1.lightDir || [0, -1])[1]) },
          uRaySpreadB:  { value: sp1.raySpread || 0.5 },
          uLightColB:   { value: new THREE.Color(sp1.lightColor) },
          uParallaxStrB:{ value: sp1.parallaxStrength },

          uSlideOffset: { value: 0.0 }, // [-1, 1]: 鼠标按住左右拖动实时推滑切换下一幅名画！
          uParallax:    { value: new THREE.Vector2(0.0, 0.0) },
          uTime:        { value: 0.0 },
          uMouse:       { value: new THREE.Vector2(0.5, 0.5) },
          uHover:       { value: 0.0 },
          uStage:       { value: 2.0 }, // 0=手稿提灯 | 1=淡彩 | 2=电影级全彩神光活画
          uRealm:       { value: isInner ? 1.0 : 0.0 },
        },
        vertexShader: /* glsl */`
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: /* glsl */`
          uniform sampler2D tPaintA;
          uniform sampler2D tSketchA;
          uniform sampler2D tDepthA;
          uniform vec2 uLightPosA;
          uniform vec2 uLightDirA;
          uniform float uRaySpreadA;
          uniform vec3 uLightColA;
          uniform float uParallaxStrA;

          uniform sampler2D tPaintB;
          uniform sampler2D tSketchB;
          uniform sampler2D tDepthB;
          uniform vec2 uLightPosB;
          uniform vec2 uLightDirB;
          uniform float uRaySpreadB;
          uniform vec3 uLightColB;
          uniform float uParallaxStrB;

          uniform float uSlideOffset;
          uniform vec2 uParallax;
          uniform float uTime;
          uniform vec2 uMouse;
          uniform float uHover;
          uniform float uStage;
          uniform float uRealm;
          varying vec2 vUv;

          float hash21(vec2 p) {
            p = fract(p * vec2(123.34, 456.21));
            p += dot(p, p + 45.32);
            return fract(p.x * p.y);
          }

          float noise2(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
                       mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
          }

          // 5 阶迭代 2.5D 浮雕视差采样（比单次偏移更细腻立体，边缘绝不撕裂！）
          vec2 computeParallaxUV(vec2 uv, sampler2D depthMap, float str) {
            vec2 pUv = uv;
            vec2 dir = uParallax * str;
            // 边缘阻尼保护：越接近画框四周，位移平滑衰减至 0，彻底消除边缘拉伸伪影
            vec2 edge = smoothstep(0.0, 0.10, uv) * smoothstep(0.0, 0.10, 1.0 - uv);
            float eMask = edge.x * edge.y;
            for (int i = 0; i < 4; i++) {
              float d = texture2D(depthMap, clamp(pUv, 0.004, 0.996)).r;
              pUv = uv - dir * (d - 0.42) * eMask;
            }
            return clamp(pUv, 0.002, 0.998);
          }

          // 渲染单幅神性活画（2.5D 深度视差 + 体积圣光束 + 浮空金尘粒子 + 暗房手稿显影）
          vec3 renderLivingPainting(
            vec2 uv,
            sampler2D tPaint,
            sampler2D tSketch,
            sampler2D tDepth,
            vec2 lightPos,
            vec2 lightDir,
            float raySpread,
            vec3 lightCol,
            float pStr
          ) {
            vec2 pUv = computeParallaxUV(uv, tDepth, pStr);
            float depthVal = texture2D(tDepth, pUv).r;

            // 微呼吸油画动态（远景微动，前景更稳）
            vec2 microFlow = vec2(
              sin(uTime * 0.85 + pUv.y * 5.0),
              cos(uTime * 0.70 + pUv.x * 4.5)
            ) * 0.00075 * (1.1 - depthVal * 0.6);

            vec3 colPaint  = texture2D(tPaint, clamp(pUv + microFlow, 0.002, 0.998)).rgb;
            vec3 colSketch = texture2D(tSketch, pUv).rgb;

            // === 动态体积神光束（Radial Crepuscular God-Rays）===
            vec2 toLight = pUv - lightPos;
            vec2 aspVec = toLight * vec2(1.667, 1.0);
            float distL = length(aspVec);
            float angL = atan(aspVec.y, aspVec.x);

            // 多频率缓动圣光放射束
            float rayA = pow(0.5 + 0.5 * sin(angL * 9.0 + uTime * 0.42 + noise2(vec2(angL * 2.5, uTime * 0.14)) * 2.2), 2.6);
            float rayB = pow(0.5 + 0.5 * cos(angL * 15.0 - uTime * 0.31), 3.4);
            float dirDot = dot(normalize(aspVec + vec2(1e-5, 0.0)), normalize(lightDir + vec2(0.0, -1e-5)));
            float dirCone = smoothstep(cos(clamp(raySpread, 0.18, 1.45) * 1.45), 1.0, dirDot);
            float rays = (rayA * 0.65 + rayB * 0.35) * exp(-distL * 1.85) * mix(0.32, 1.35, dirCone);
            // 核心圣辉光晕（光标靠近神光核心时神光柔和增强！）
            float cursorNear = exp(-length((uMouse - lightPos) * vec2(1.667, 1.0)) * 2.8) * uHover;
            float coreGlow = exp(-distL * 4.2) * (0.34 + 0.10 * sin(uTime * 1.45) + cursorNear * 0.28);
            // 深度遮蔽调制：圣光穿过中远景后在前景人物边缘形成细腻伦勃朗轮廓光！
            float depthMod = mix(1.15, 0.58, smoothstep(0.35, 0.92, depthVal));
            vec3 divineLight = lightCol * (rays * 0.36 + coreGlow) * depthMod;
            divineLight *= mix(1.0, 0.82, uRealm);

            // === 浮空金尘微粒（受 2.5D 深度视差影响，真如悬浮于画境空气中！）===
            float motes = 0.0;
            for (int k = 0; k < 2; k++) {
              float fk = float(k) + 1.0;
              vec2 mUv = uv * vec2(16.0 * fk, 10.0 * fk) - uParallax * (0.85 * fk) + vec2(uTime * 0.08 * fk, -uTime * 0.16 * fk);
              vec2 cell = floor(mUv);
              vec2 f = fract(mUv) - 0.5;
              float rnd = hash21(cell + fk * 19.3);
              vec2 off = vec2(sin(uTime * 0.9 + rnd * 12.0), cos(uTime * 0.7 + rnd * 9.0)) * 0.28;
              float dMote = length(f - off);
              float blink = 0.5 + 0.5 * sin(uTime * 2.1 + rnd * 30.0);
              float isSpark = step(0.84, rnd);
              motes += isSpark * exp(-dMote * 18.0) * blink * (0.45 + 0.55 * exp(-distL * 1.6));
            }
            vec3 livingPaint = colPaint + divineLight + lightCol * motes * 0.55;

            // 三态画风融合（0=羊皮纸手稿 | 1=文艺复兴淡彩 | 2=电影级全彩神光活画）
            float lum = dot(livingPaint, vec3(0.299, 0.587, 0.114));
            vec3 colWash = mix(vec3(lum * 0.95, lum * 0.89, lum * 0.79), livingPaint, 0.42);
            vec3 baseCol = mix(colSketch, colWash, clamp(uStage, 0.0, 1.0));
            baseCol = mix(baseCol, livingPaint, clamp(uStage - 1.0, 0.0, 1.0));

            // 鼠标暗房提灯：在全彩神光活画下提亮神光与笔触；在手稿/淡彩态下将所照之处点活成全彩神光！
            vec2 dVec = (uv - uMouse) * vec2(1.667, 1.0);
            float d = length(dVec);
            float brushNoise = noise2(uv * 16.0 + uTime * 0.4) * 0.075;
            float lampR = mix(0.20, 0.34, uHover);
            float reveal = smoothstep(lampR + 0.11, lampR - 0.08, d + brushNoise) * uHover;

            vec3 col;
            if (uStage > 1.5) {
              // 全彩神光活画态：光标化作一盏温暖柔和的博物馆策展聚光灯
              float spot = exp(-d * 3.1) * 0.16 * uHover;
              col = baseCol + lightCol * spot;
            } else {
              // 手稿 / 淡彩态：提灯划过处瞬间显影成带神光与金尘的全彩活画！
              col = mix(baseCol, livingPaint, reveal);
              float rim = exp(-pow(d + brushNoise - lampR, 2.0) * 260.0) * 0.42 * uHover;
              col += mix(vec3(0.95, 0.78, 0.46), vec3(0.68, 0.85, 1.0), uRealm) * rim;
            }
            return col;
          }

          void main() {
            vec2 uv = vUv;
            vec3 finalCol;

            if (abs(uSlideOffset) < 0.001) {
              finalCol = renderLivingPainting(uv, tPaintA, tSketchA, tDepthA, uLightPosA, uLightDirA, uRaySpreadA, uLightColA, uParallaxStrA);
            } else {
              // 鼠标按住左右拖动时的物理双画推滑 + 古青铜鎏金分缝光刃！
              float s = uSlideOffset;
              float seam;
              if (s < 0.0) {
                seam = 1.0 + s;
                if (uv.x < seam) {
                  vec2 uvA = vec2(uv.x - s, uv.y);
                  finalCol = renderLivingPainting(uvA, tPaintA, tSketchA, tDepthA, uLightPosA, uLightDirA, uRaySpreadA, uLightColA, uParallaxStrA);
                } else {
                  vec2 uvB = vec2(uv.x - seam, uv.y);
                  finalCol = renderLivingPainting(uvB, tPaintB, tSketchB, tDepthB, uLightPosB, uLightDirB, uRaySpreadB, uLightColB, uParallaxStrB);
                }
              } else {
                seam = s;
                if (uv.x > seam) {
                  vec2 uvA = vec2(uv.x - s, uv.y);
                  finalCol = renderLivingPainting(uvA, tPaintA, tSketchA, tDepthA, uLightPosA, uLightDirA, uRaySpreadA, uLightColA, uParallaxStrA);
                } else {
                  vec2 uvB = vec2(uv.x + (1.0 - seam), uv.y);
                  finalCol = renderLivingPainting(uvB, tPaintB, tSketchB, tDepthB, uLightPosB, uLightDirB, uRaySpreadB, uLightColB, uParallaxStrB);
                }
              }
              // 分缝两侧柔暗阴影 + 极克制鎏金滑槽光刃
              float distSeam = abs(uv.x - seam);
              float grooveShadow = smoothstep(0.0, 0.055, distSeam);
              finalCol *= mix(0.32, 1.0, grooveShadow);
              float giltEdge = exp(-distSeam * 190.0) * 0.85;
              finalCol += vec3(0.92, 0.78, 0.48) * giltEdge;
            }

            gl_FragColor = vec4(finalCol, 1.0);
          }
        `,
        side: THREE.DoubleSide,
      }));
      const torchPane = new THREE.Mesh(gCanvasPlane, torchMat);
      torchPane.position.z = -0.002;
      torchPane.userData.interactiveType = 'portalCanvas';
      torchPane.userData.triptychIndex = 1;
      torchPane.userData.realmSide = isInner ? 'inner' : 'surface';
      grpTorch.add(torchPane);
      gateRoot.add(grpTorch);

      const modeGroups = { stencil: grpStencil, torch: grpTorch };
      for (const [k, grp] of Object.entries(modeGroups)) {
        grp.visible = (k === this.portalMode);
      }

      const initPoses = PORTAL_FORMATIONS[0].poses;
      const centerState = {
        root: gateRoot,
        pos: new THREE.Vector3(...initPoses[1].pos),
        velPos: new THREE.Vector3(),
        rot: new THREE.Vector3(...initPoses[1].rot),
        velRot: new THREE.Vector3(),
        scale: initPoses[1].scale,
        velScale: 0,
      };
      sideLeft.pos.set(...initPoses[0].pos);
      sideLeft.rot.set(...initPoses[0].rot);
      sideLeft.scale = initPoses[0].scale;
      sideLeft.root.position.copy(sideLeft.pos);
      sideLeft.root.rotation.set(sideLeft.rot.x, sideLeft.rot.y, sideLeft.rot.z);
      sideLeft.root.scale.setScalar(sideLeft.scale);

      sideRight.pos.set(...initPoses[2].pos);
      sideRight.rot.set(...initPoses[2].rot);
      sideRight.scale = initPoses[2].scale;
      sideRight.root.position.copy(sideRight.pos);
      sideRight.root.rotation.set(sideRight.rot.x, sideRight.rot.y, sideRight.rot.z);
      sideRight.root.scale.setScalar(sideRight.scale);

      gateRoot.position.copy(centerState.pos);

      this.activeHero.portalRigs.push({
        isInner,
        root: gateRoot,
        centerState,
        triptychFrames: [sideLeft, centerState, sideRight],
        sideFrames: [sideLeft, sideRight],
        modeGroups,
        gallery: gal,
        portalSkyMat,
        miniWorld,
        walkerGrp,
        skyLanterns,
        moonMesh,
        torchMat,
        centerPlaque,
        plaqueTexFactory: makePlaqueTex,
        hoverBlend: 0,
      });

      stage.add(g);
      return g;
    };

    this.activeHero.topObjects.push(mountSide(this.heroStageTop, false));
    this.activeHero.bottomObjects.push(mountSide(this.heroStageBottom, true));
    this._syncPortalGalleryUniforms();
  }

  /**
   * 同步 06 画框当前展位(A)与拖拽预览展位(B)的贴图与神光参数
   */
  _syncPortalGalleryUniforms() {
    const pi = this.portalInteraction;
    const n = MASTERPIECE_GALLERY.length;
    const idxA = ((pi.artIndex % n) + n) % n;
    const idxB = ((pi.nextArtIndex % n) + n) % n;
    for (const rig of this.activeHero.portalRigs || []) {
      const a = rig.gallery[idxA], b = rig.gallery[idxB];
      const u = rig.torchMat.uniforms;
      u.tPaintA.value       = a.paintTex;
      u.tSketchA.value      = a.sketchTex;
      u.tDepthA.value       = a.depthTex;
      u.uLightPosA.value.set(a.spec.lightPos[0], a.spec.lightPos[1]);
      if (u.uLightDirA && a.spec.lightDir) u.uLightDirA.value.set(a.spec.lightDir[0], a.spec.lightDir[1]);
      if (u.uRaySpreadA) u.uRaySpreadA.value = a.spec.raySpread || 0.5;
      u.uLightColA.value.set(a.spec.lightColor);
      u.uParallaxStrA.value = a.spec.parallaxStrength;

      u.tPaintB.value       = b.paintTex;
      u.tSketchB.value      = b.sketchTex;
      u.tDepthB.value       = b.depthTex;
      u.uLightPosB.value.set(b.spec.lightPos[0], b.spec.lightPos[1]);
      if (u.uLightDirB && b.spec.lightDir) u.uLightDirB.value.set(b.spec.lightDir[0], b.spec.lightDir[1]);
      if (u.uRaySpreadB) u.uRaySpreadB.value = b.spec.raySpread || 0.5;
      u.uLightColB.value.set(b.spec.lightColor);
      u.uParallaxStrB.value = b.spec.parallaxStrength;
      if (rig.centerPlaque?.material && rig.plaqueTexFactory && rig._plaqueArtIdx !== idxA) {
        const plaqueLabels = ["L'ULTIMA CENA · DA VINCI", "SCUOLA DI ATENE · RAPHAEL", "CREAZIONE DI ADAMO · MICHELANGELO"];
        rig.centerPlaque.material.map = rig.plaqueTexFactory(plaqueLabels[idxA] || plaqueLabels[0]);
        rig.centerPlaque.material.needsUpdate = true;
        rig._plaqueArtIdx = idxA;
      }
    }
  }

  /**
   * 程序触发平滑切到下一幅 / 上一幅名画（供按钮或键盘调用，复用同一套物理滑屏过渡）
   */
  stepPortalArtwork(delta = 1) {
    const pi = this.portalInteraction;
    if (pi.slideCommitDir !== 0) return;
    const n = MASTERPIECE_GALLERY.length;
    const dir = delta >= 0 ? 1 : -1;
    pi.nextArtIndex = (pi.artIndex + dir + n) % n;
    this._syncPortalGalleryUniforms();
    // dir = +1（下一幅）：从左滑出 -> slideOffset 0 -> -1；dir = -1（上一幅）：0 -> +1
    pi.slideCommitDir = dir;
    pi.slideTarget = -dir;
    pi.slideOffset = -dir * 0.02;
    this._playAudio('oracleDraw', { realm: this.realm });
  }

  /**
   * 实时切换频道 06 保留的双精品模式（02 stencil / 03 torch）
   */
  setPortalFormation(idx, snap = false) {
    const pi = this.portalInteraction;
    const n = PORTAL_FORMATIONS.length;
    pi.formationIndex = ((idx % n) + n) % n;
    pi.cycleElapsed = 0;
    if (PORTAL_FORMATIONS[pi.formationIndex].dynamicSpotlight) {
      pi.spotlightIndex = (pi.spotlightIndex + 1) % 3;
    }
    if (snap) {
      const form = PORTAL_FORMATIONS[pi.formationIndex];
      for (const rig of this.activeHero.portalRigs || []) {
        (rig.triptychFrames || []).forEach((tf, fi) => {
          const p = form.dynamicSpotlight ? getPortalSpotlightPose(fi, pi.spotlightIndex) : form.poses[fi];
          tf.pos.set(...p.pos); tf.velPos.set(0, 0, 0);
          tf.rot.set(...p.rot); tf.velRot.set(0, 0, 0);
          tf.scale = p.scale; tf.velScale = 0;
          tf.root.position.copy(tf.pos);
          tf.root.rotation.set(tf.rot.x, tf.rot.y, tf.rot.z);
          tf.root.scale.setScalar(tf.scale);
        });
      }
    }
    this._playAudio('dialTick', { speed: 1.15 });
    this.options.onPortalModeState?.({
      mode: this.portalMode,
      torchStage: pi.torchStage,
      artIndex: pi.artIndex,
      artSource: pi.artSources[pi.artIndex],
      formationIndex: pi.formationIndex,
      pausedByHover: pi.pausedByHover,
      manualPaused: pi.manualPaused,
      hoveredFrameIndex: pi.hoveredFrameIndex,
    });
  }

  togglePortalAutoCycle() {
    const pi = this.portalInteraction;
    pi.manualPaused = !pi.manualPaused;
    this._playAudio('click');
    this.options.onPortalModeState?.({
      mode: this.portalMode,
      torchStage: pi.torchStage,
      artIndex: pi.artIndex,
      artSource: pi.artSources[pi.artIndex],
      formationIndex: pi.formationIndex,
      pausedByHover: pi.pausedByHover,
      manualPaused: pi.manualPaused,
      hoveredFrameIndex: pi.hoveredFrameIndex,
    });
    return !pi.manualPaused;
  }

  setPortalMode(mode) {
    if (!['stencil', 'torch'].includes(mode)) return;
    this.portalMode = mode;
    for (const rig of this.activeHero.portalRigs || []) {
      for (const [k, grp] of Object.entries(rig.modeGroups)) {
        grp.visible = (k === mode);
      }
    }
    this._playAudio('dialTick', { speed: 1.35 });
  }

  /**
   * 本地替换当前展位名画 JPG（自动按当前展位智能焦点裁切到 1280×768 统一画框 + 生成羊皮纸手稿 + 融合 2.5D 深度图！）
   */
  loadCustomPortalArtwork(imgEl) {
    const pi = this.portalInteraction;
    const idx = pi.artIndex;
    const spec = MASTERPIECE_GALLERY[idx] || MASTERPIECE_GALLERY[0];
    const pCanvas = cropImageToUnifiedFrame(imgEl, spec.focusX, spec.focusY);
    const dCanvas = buildMasterpieceDepthCanvas(spec.id, pCanvas);

    for (const rig of this.activeHero.portalRigs || []) {
      const slot = rig.gallery[idx];
      const sCanvas = buildParchmentSketchFromCanvas(pCanvas, rig.isInner);
      slot.paintTex.image  = pCanvas; slot.paintTex.needsUpdate = true;
      slot.sketchTex.image = sCanvas; slot.sketchTex.needsUpdate = true;
      slot.depthTex.image  = dCanvas; slot.depthTex.needsUpdate = true;
      slot.source = 'local';
    }
    pi.artSources[idx] = 'local';
    this._syncPortalGalleryUniforms();
    this.setPortalMode('torch');
    this.options.onPortalModeState?.({
      mode: 'torch',
      torchStage: pi.torchStage,
      artIndex: idx,
      artSource: 'local',
    });
    this._playAudio('genDone');
  }

  triggerPortalModeAction() {
    const pi = this.portalInteraction;
    if (this.portalMode === 'stencil') {
      this._playAudio('dialTick', { speed: 1.2 });
      this.sealPulse = 1.0;
    } else if (this.portalMode === 'torch') {
      /* v3.13.1 · 只切换中幅这一张（不再 [next,next,next] 三幅齐变），并标记手动覆盖 */
      const next = (pi.frameStages[1] + 1) % 3;
      pi.frameStages[1] = next;
      pi.torchStage = next;
      pi.manualStageFrame = 1;
      pi.manualStageUntil = this.elapsed + 20;
      this._playAudio('oracleDraw', { realm: this.realm });
    }
    return {
      mode: this.portalMode,
      torchStage: pi.torchStage,
      artIndex: pi.artIndex,
      artSource: pi.artSources[pi.artIndex],
      formationIndex: pi.formationIndex,
      pausedByHover: pi.pausedByHover,
      manualPaused: pi.manualPaused,
      hoveredFrameIndex: pi.hoveredFrameIndex,
    };
  }

  setVaultMood(mode) {
    const valid = ['still', 'tide', 'meteor'];
    const next = valid.includes(mode) ? mode : 'tide';
    this.vaultMood = next;
    this._playAudio('dialTick', { speed: next === 'meteor' ? 1.5 : (next === 'tide' ? 1.05 : 0.72) });
    this.options.onVaultMoodChange?.(next);
    return next;
  }

  triggerVaultBurst() {
    this.activeHero.vaultBurstVel = 5.4;
    this._playAudio('shardShatter', { speed: 1.1 });
    return true;
  }

  _syncBiguaFanCards(shiftInt) {
    const deckId = 'deck_bigua';
    const base = ((Math.round(shiftInt) % DECK_SLOT_COUNT) + DECK_SLOT_COUNT) % DECK_SLOT_COUNT;
    for (const [realmForSide, slots] of [['surface', this.activeHero.cardSlotsTop], ['inner', this.activeHero.cardSlotsBottom]]) {
      const bundle = this._getDeckTextures(deckId, realmForSide, [base]);
      for (const s of slots || []) {
        const idx = ((base + (s.baseOffset || 0)) % DECK_SLOT_COUNT + DECK_SLOT_COUNT) % DECK_SLOT_COUNT;
        if (s.cardIndex === idx) continue;
        s.cardIndex = idx;
        s.flipTarget = 0;
        const texEntry = bundle?.ensure ? bundle.ensure(idx) : bundle?.textures?.[idx];
        if (texEntry && s.artMaterial?.isShaderMaterial) {
          syncCardGlassUniforms(s.artMaterial, {
            colorMap: texEntry.color || null,
            bumpMap: texEntry.bump || null,
            emissiveMap: texEntry.emissive || null,
          });
        }
        if (texEntry?.card && s.backMaterial) {
          s.backMaterial.map = createMechanicalCardBackTexture(THREE, texEntry.card, realmForSide);
          s.backMaterial.needsUpdate = true;
        }
        if (s.frameClone) {
          s.frameClone.traverse((c) => {
            if (c.isMesh) c.userData.cardIndex = idx;
          });
        }
        if (s.backMesh) s.backMesh.userData.cardIndex = idx;
      }
    }
  }

  selectShichen(idx, emit = true) {
    const safeIdx = ((idx % 12) + 12) % 12;
    this.activeHero.shichenIndex = safeIdx;
    this.wheelImpulse = clamp(this.wheelImpulse + 1.8, -4.5, 4.5);

    // 触发 03 黑曜星官机枢匣「8 象限十字裂解 → 旋转换天光 → 磁吸合榫」三幕机械编舞！
    const vs = this.activeHero.vaultSplit;
    vs.active = true;
    vs.progress = 0.0;
    vs.twistDir = (safeIdx % 2 === 0) ? 1 : -1;
    vs.baseTwistY = vs.targetTwistY;
    vs.targetTwistY = vs.baseTwistY + vs.twistDir * (Math.PI * 0.5);
    vs.snappedAudio = false;

    this._playAudio('shardShatter', { speed: 1.15 });
    const card = ORACLE_DECKS.deck_xingguan.cards[safeIdx];
    const lp = SHICHEN_LIGHTING[safeIdx];
    const payload = {
      deckId: 'deck_xingguan',
      stageRole: 'light',
      realm: this.realm,
      slotIndex: safeIdx,
      raw: card,
      lightPreset: lp,
    };
    if (emit) this.options.onCardSelect?.(payload);
    return payload;
  }

  selectQimenGate(idx, emit = true) {
    const safeIdx = ((idx % 8) + 8) % 8;
    this.activeHero.qimenGateIndex = safeIdx;
    const card = ORACLE_DECKS.deck_qimen.cards[safeIdx];
    const targetAng = -(card?.meta?.azimuthDeg ?? 0) * DEG2RAD;
    const cur = this.activeHero.qimenNeedleAngle;
    let delta = ((targetAng - cur + Math.PI * 3) % TWO_PI) - Math.PI;
    this.activeHero.qimenNeedleTarget = cur + delta;
    this.activeHero.qimenNeedleVel += Math.sign(delta || 1) * 2.4;

    for (const rig of this.activeHero.compassRigs || []) {
      rig.sectorHighlights.forEach((m, i) => { m.visible = (i === safeIdx); });
    }
    this._playAudio('snapLock');
    const payload = {
      deckId: 'deck_qimen',
      stageRole: 'layout',
      realm: this.realm,
      slotIndex: safeIdx,
      raw: card,
    };
    if (emit) this.options.onCardSelect?.(payload);
    return payload;
  }

  _restoreDefaultLighting() {
    if (!this.lights.key) return;
    const isInner = this.realm === 'inner';
    const bl = this.baseLightIntensities;
    this.lights.key.position.set(8, 13, 10);
    this.lights.key.color.set(isInner ? '#d4e4f8' : '#f5e4c3');
    this.lights.rimBronze.color.set(isInner ? '#a8c2e2' : '#e5c785');
    this.lights.centerPoint.color.set(isInner ? '#bad4f2' : '#e5c785');
    if (this.lights.rimCool) this.lights.rimCool.intensity = bl.rimCool;
    if (this.lights.rimBronze) this.lights.rimBronze.intensity = bl.rimBronze;
    if (this.lights.hemi) {
      this.lights.hemi.color.set(isInner ? '#b4ccf0' : '#9fb4d4');
      this.lights.hemi.groundColor.set(isInner ? '#141d34' : '#181e2c');
      this.lights.hemi.intensity = isInner ? 0.46 : 0.42;
    }
    if (this.lights.centerPoint) this.lights.centerPoint.intensity = bl.centerPoint;
    if (this.lights.mirrorPoint) this.lights.mirrorPoint.intensity = bl.mirrorPoint;
    if (!this.openingState.active) {
      this.lights.key.intensity = isInner ? 1.56 : 1.48;
      this.renderer.toneMappingExposure = isInner ? 1.08 : 1.04;
    }
  }

  resetOrbitView(instant = false) {
    if (!this.orbitDrag) return;
    this.orbitDrag.targetYaw = 0;
    this.orbitDrag.targetPitch = 0;
    this.orbitDrag.targetZoomOffset = 0;
    if (instant) {
      this.orbitDrag.yaw = 0;
      this.orbitDrag.pitch = 0;
      this.orbitDrag.zoomOffset = 0;
    }
  }

  /* ========================================================================
   * 四、核心交互 API：切频道碎晶旋涡 / 大厅⇄进入推镜 / 侧立 180° 表里翻转 / 抽卦
   * ====================================================================== */

  selectChannel(channelId, forceImmediate = false) {
    if (!CHANNELS.some((c) => c.id === channelId)) return;
    if (channelId === this.channelId && !forceImmediate && !this.channelShift.active) return;

    if (this.openingState.active) this._finishZeroCutOpeningImmediate();

    if (this.viewMode === 'detail') {
      this.exitDetail(true);
    }
    if (this.portalInteraction) {
      this.portalInteraction.pausedByHover = false;
      this.portalInteraction.hoveredFrameIndex = -1;
    }
    this.resetOrbitView(false);

    const curIdx = CHANNELS.findIndex((c) => c.id === this.channelId);
    const nxtIdx = CHANNELS.findIndex((c) => c.id === channelId);
    const dir = nxtIdx >= curIdx ? 1 : -1;
    // 方案 A：浑天仪齿轮借惯性猛拨一档 + 精密棘爪声
    this.wheelImpulse = clamp(this.wheelImpulse + dir * 3.1, -5.2, 5.2);

    if (forceImmediate) {
      this.channelId = channelId;
      this._buildHeroForChannel(channelId, true);
      this.astralEnv?.setEclipse?.(0.0, true);
      this._syncCameraTargets();
      this.options.onChannelChange?.(channelId);
      return;
    }

    // 方案 A：光学变焦移轴 + 边缘微色散（干脆利落 440ms，零碎片干扰）
    this._playAudio('dialTick', { speed: 1.55 });
    this.channelShift.active = true;
    this.channelShift.timer = 0;
    this.channelShift.pendingChannelId = channelId;
    this.channelShift.swapped = false;
    this.channelShift.dir = dir;
    this.activeHero.scaleTarget = 0.84;

    // 立即通知 HUD 更新左侧标题与右侧弧轨高亮，实现零延迟跟手
    this.channelId = channelId;
    this.options.onChannelChange?.(channelId);
  }

  setRealmFxMode(mode) {
    if (mode === 'wave' || mode === 'slit') this.realmFxMode = mode;
  }

  triggerRealmOpticalFx(targetRealm = this.realm, forceMode = null) {
    const mode = forceMode || this.realmFxMode;
    const isInner = targetRealm === 'inner';
    const fx = this.opticalFx;
    if (mode === 'slit') {
      fx.slitActive = true;
      fx.slitProgress = 0;
      fx.slitDir = isInner ? -1 : 1; // surface->inner: 右上暗扫向左下明；inner->surface: 左下明扫向右上暗
      fx.slitPos = isInner ? 1.15 : -0.15;
      fx.slitTint.set(isInner ? '#E47D6A' : '#E8CA89');
      document.body.classList.add('slit-wiping');
    } else {
      fx.waveActive = true;
      fx.waveProgress = 0;
      fx.waveRadius = 0.0;
      fx.waveTint.set(isInner ? '#B7D4F6' : '#E8CA89');
    }
  }

  _beginZeroCutOpening(isInitial = false) {
    const op = this.openingState;
    op.active = true;
    op.progress = 0;
    op.gearEngaged = false;
    op.hudRevealed = false;
    op.dimmer = 0.0;

    if (!isInitial && this.viewMode !== 'lobby') {
      this.viewMode = 'lobby';
      this._syncCameraTargets();
      this.options.onViewModeChange?.('lobby', this.channelId);
    }

    // 立即锁定暗房微距起始机位（零跳帧一镜到底）
    this.camPos.copy(op.macroPos);
    this.camLook.copy(op.macroLook);
    this.camera.position.copy(op.macroPos);
    this.camera.fov = op.macroFov;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(op.macroLook);
    this.worldTiltRig.rotation.z = op.macroTiltZ;
    this.worldTiltRig.rotation.x = op.macroTiltX;
    this._applyOpeningDimmer(0.0);

    document.body.dataset.opening = 'active';
    const ow = document.getElementById('opening-whisper');
    if (ow) {
      ow.classList.remove('fadeout');
      ow.classList.add('show');
    }
  }

  replayOpening() {
    this._beginZeroCutOpening(false);
    this._playAudio('portalTransition', { direction: 'return' });
  }

  _finishZeroCutOpeningImmediate(snapCamera = false) {
    const op = this.openingState;
    if (op.active) {
      op.active = false;
      op.progress = 1;
      op.dimmer = 1;
      this._applyOpeningDimmer(1.0);
      document.body.dataset.opening = 'done';
      const ow = document.getElementById('opening-whisper');
      if (ow) { ow.classList.remove('show'); ow.classList.add('fadeout'); }
    }
    if (snapCamera && this.camera) {
      this._syncCameraTargets();
      this.camera.fov = this.studioTuning.fov;
      this.camera.updateProjectionMatrix();
      this.camPos.copy(this.camPosTarget);
      this.camPos.z += this.studioTuning.camDistOffset + (this.narrowDistBoost || 0);
      this.camPos.y += this.studioTuning.camYOffset;
      this.camLook.copy(this.camLookTarget);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.worldTiltRig.position.copy(this.rigPosTarget);
      this.worldTiltRig.rotation.z = this.tiltZTarget + this.studioTuning.tiltZOffset;
      this.worldTiltRig.rotation.x = this.tiltXTarget;
    }
  }

  _applyOpeningDimmer(d) {
    const bl = this.baseLightIntensities;
    if (!this.lights.key) return;
    const smooth = d * d * (3 - 2 * d);
    this.lights.key.intensity = lerp(bl.key * 0.07, bl.key, smooth);
    this.lights.hemi.intensity = lerp(bl.hemi * 0.08, bl.hemi, smooth);
    this.lights.rimCool.intensity = lerp(bl.rimCool * 0.16, bl.rimCool, smooth);
    this.lights.centerPoint.intensity = lerp(bl.centerPoint * 0.42, bl.centerPoint, smooth);
    this.lights.mirrorPoint.intensity = lerp(bl.mirrorPoint * 0.22, bl.mirrorPoint, smooth);
    // 暗房期拉高古青铜轮廓逆光（Cartier 暗房微距经典塑形），随主灯亮起自然回落至平衡值
    this.lights.rimBronze.intensity = lerp(bl.rimBronze * 1.95, bl.rimBronze, smooth);
    if (this.renderer) {
      this.renderer.toneMappingExposure = lerp(0.76, bl.exposure, smooth);
    }
  }

  stepChannel(delta) {
    const idx = CHANNELS.findIndex((c) => c.id === this.channelId);
    const next = (idx + delta + CHANNELS.length) % CHANNELS.length;
    this.selectChannel(CHANNELS[next].id);
  }

  /**
   * 点击「进入 Enter」：大厅态 → 进入特写态（或 06 频道直接穿膜入画布）
   */
  enterDetail() {
    if (this.channelId === '06') {
      this.enterPortal();
      return;
    }
    if (this.viewMode === 'detail') return;
    this.viewMode = 'detail';
    this.resetOrbitView(false);
    this._playAudio('click');
    this._syncCameraTargets();
    this.options.onViewModeChange?.('detail', this.channelId);
  }

  /**
   * 点击「回厅 Retour Esc」：进入特写态 → 退回大厅斜切全景
   */
  exitDetail(silent = false) {
    if (this.viewMode === 'lobby') return;
    this.viewMode = 'lobby';
    this.activeHero.drawnCardIndex = -1;
    this.resetOrbitView(false);
    if (!silent) {
      this._playAudio('click');
      this.options.onCardSelect?.(null);
    }
    this._syncCameraTargets();
    this.options.onViewModeChange?.('lobby', this.channelId);
  }

  /**
   * 侧立 180° 硬币式「表 ⇄ 裏」翻转剧场（1:1 复刻参考视频 00:36.5！）
   */
  setRealm(targetRealm, immediate = false) {
    const nxt = targetRealm === 'inner' ? 'inner' : 'surface';
    if (nxt === this.realm && !this.flipState.active) {
      if (immediate) {
        const z = nxt === 'inner' ? Math.PI : 0;
        if (this.flipPivot) this.flipPivot.rotation.z = z;
        for (const pv of this.dialMechanics.armillary.pivots) pv.rotation.z = z;
        if (this.dialRoot) this.dialRoot.rotation.y = z;
        this.opticalFx.waveActive = false;
        this.opticalFx.waveStrength = 0;
        this.opticalFx.slitActive = false;
        this.opticalFx.slitStrength = 0;
        this.opticalFx.zoom = 0;
        this.opticalFx.chromatic = 0;
        this.astralEnv?.setRealm?.(nxt, true);
        this.astralEnv?.setRealmBlend?.(nxt === 'inner' ? 1.0 : 0.72);
        this._syncHeroStageVisibility();
      }
      return;
    }
    if (this.openingState.active) this._finishZeroCutOpeningImmediate(Boolean(immediate));

    if (immediate) {
      this.flipState.active = false;
      this.flipState.progress = 1;
      this.flipState.fromZ = nxt === 'inner' ? Math.PI : 0;
      this.flipState.toZ = this.flipState.fromZ;
      this.flipState.targetRealm = nxt;
      this.flipState.swappedMid = true;
      this.flipBloom = 0;
      if (this.flipPivot) this.flipPivot.rotation.z = this.flipState.toZ;
      for (const pv of this.dialMechanics.armillary.pivots) {
        pv.rotation.z = this.flipState.toZ;
      }
      this.realm = nxt;
      if (this.dialRoot) {
        this.dialRoot.rotation.y = this.realm === 'inner' ? Math.PI : 0;
      }
      this.opticalFx.waveActive = false;
      this.opticalFx.waveStrength = 0;
      this.opticalFx.slitActive = false;
      this.opticalFx.slitStrength = 0;
      this.opticalFx.zoom = 0;
      this.opticalFx.chromatic = 0;
      this.astralEnv?.setRealm?.(nxt, true);
      this.astralEnv?.setRealmBlend?.(nxt === 'inner' ? 1.0 : 0.72);
      this._applyRealmLighting(nxt);
      this._syncHeroStageVisibility();
      for (const rig of (this.crystalRigs || [])) {
        if (rig.isV4Crystal) {
          if (rig.realmSide === nxt) rig.resetIntactImmediate();
          else rig.triggerShatter(true);
        }
      }
      this.options.onRealmChange?.(nxt);
      return;
    }

    // 触发方案 B（液态蓝宝石折射波纹）或方案 C（45° 光学裂隙扫屏）
    this.triggerRealmOpticalFx(nxt);
    this._playAudio('dialFlip', { realm: nxt });
    this.flipState.active = true;
    this.flipState.progress = 0;
    this.flipState.fromZ = this.flipPivot.rotation.z;
    this.flipState.toZ = nxt === 'inner' ? Math.PI : 0;
    this.flipState.targetRealm = nxt;
    this.flipState.swappedMid = false;
    this.flipState.startFrac = this.manualFractureOverride !== null ? this.manualFractureOverride : 0.0;
    this.manualFractureOverride = null;
    this.flipAudioTriggers = { shattered: false, reformed: false };
    for (const rig of (this.crystalRigs || [])) {
      if (rig.isV4Crystal && rig.realmSide === nxt) {
        rig.triggerShatter(true);
      }
    }
    this.options.onFlipStart?.(nxt);
  }

  toggleRealm() {
    const cur = this.flipState.active ? this.flipState.targetRealm : this.realm;
    const nxt = cur === 'surface' ? 'inner' : 'surface';
    this.setRealm(nxt);
    return nxt;
  }

  getActiveV4CrystalRig() {
    if (!this.crystalRigs?.length) return null;
    return this.crystalRigs.find((r) => r.isV4Crystal && r.realmSide === this.realm)
      || this.crystalRigs.find((r) => r.isV4Crystal)
      || null;
  }

  triggerCrystalShatter() {
    const rig = this.getActiveV4CrystalRig();
    if (!rig) return false;
    if (rig.simState === 'INTACT') {
      rig.triggerShatter(false);
      this._playAudio('shardShatter');
      return true;
    }
    return false;
  }

  triggerCrystalRestore() {
    const rig = this.getActiveV4CrystalRig();
    if (!rig) return false;
    if (rig.simState === 'FRACTURED') {
      rig.triggerRestore();
      this._playAudio('shardReform');
      return true;
    }
    return false;
  }

  toggleCrystalFracture() {
    const rig = this.getActiveV4CrystalRig();
    if (!rig) return null;
    const nextState = rig.toggleFracture();
    if (nextState === 'FRACTURED') this._playAudio('shardShatter');
    else if (nextState === 'REASSEMBLING') this._playAudio('shardReform');
    return nextState;
  }

  /**
   * 在进入态或底部触发当前频道的术数抽牌 / 启印 / 星历校准
   */
  triggerChannelAction(seedText = '') {
    const ch = CHANNELS.find((c) => c.id === this.channelId);
    if (!ch) return null;

    if (ch.id === '06') {
      this.enterPortal();
      return null;
    }

    if (ch.id === '01') {
      this.sealPulse = 1.0;
      const v4 = this.getActiveV4CrystalRig();
      if (v4) {
        this.toggleCrystalFracture();
      } else {
        this._playAudio(this.realm === 'surface' ? 'sealDragon' : 'sealGhost');
      }
      const card = drawOracleCard('deck_bigua', seedText || (this.realm === 'surface' ? '阶梯紫萤' : '深红熔曜'), this.realm);
      const payload = { deckId: 'deck_bigua', realm: this.realm, slotIndex: card.index, raw: card };
      this.options.onCardSelect?.(payload);
      return payload;
    }

    if (ch.id === '05') {
      const live = computeLiveAstronomy(new Date());
      this._playAudio('snapLock');
      this.wheelImpulse = 2.6;
      this.activeHero.ephemerisTargetAngle = null;
      this.activeHero.ephemerisSunTargetDeg = live.sunLonDeg;
      this.activeHero.ephemerisIsLive = true;
      this.options.onEphemerisSync?.({ mode: 'live', sunLonDeg: live.sunLonDeg, termName: live.termName });
      return null;
    }

    // 03 星官机枢匣：纯情绪解压仪（静息 / 潮汐 / 星雨）— 与画布提示词彻底解耦！
    if (ch.id === '03') {
      const order = ['still', 'tide', 'meteor'];
      const nxt = order[(order.indexOf(this.vaultMood) + 1) % order.length];
      this.setVaultMood(nxt);
      return null;
    }

    // 04 奇门玄鉴：八角实体罗盘构图仪 → 拨动 3D 司南磁针锁止八门建筑构图！
    if (ch.id === '04') {
      const drawn = drawOracleCard('deck_qimen', seedText, this.realm);
      const gateIdx = seedText ? (drawn.index % 8) : (this.activeHero.qimenGateIndex + 1) % 8;
      return this.selectQimenGate(gateIdx, true);
    }

    // 02 十二辟卦：唯一扇形玉简抽签（定气韵）
    const deckId = ch.deckId || 'deck_bigua';
    const drawn = drawOracleCard(deckId, seedText, this.realm);
    this._playAudio('oracleDraw', { realm: this.realm });

    const slots = this.realm === 'inner' ? this.activeHero.cardSlotsBottom : this.activeHero.cardSlotsTop;
    const bundle = this._getDeckTextures(deckId, this.realm);
    const texEntry = bundle?.textures?.[drawn.index];

    if (slots.length >= 3 && texEntry) {
      const centerSlot = slots[2];
      centerSlot.cardIndex = drawn.index;
      if (centerSlot.artMaterial?.isShaderMaterial) {
        syncCardGlassUniforms(centerSlot.artMaterial, {
          colorMap: texEntry.color || null,
          bumpMap: texEntry.bump || null,
          emissiveMap: texEntry.emissive || null,
          mode: 1.5,
        });
      } else {
        centerSlot.artMaterial.map = texEntry.color;
        centerSlot.artMaterial.bumpMap = texEntry.bump;
        centerSlot.artMaterial.emissiveMap = texEntry.emissive;
        centerSlot.artMaterial.needsUpdate = true;
      }
      centerSlot.spinBoost = Math.PI * 2;
      this.activeHero.drawnCardIndex = 2;
    }

    const payload = { deckId, stageRole: 'aura', realm: this.realm, slotIndex: drawn.index, raw: drawn };
    this.options.onCardSelect?.(payload);
    return payload;
  }

  /**
   * 频道 05 右侧节气弧线点击：旋转五层星历环精确对齐对应黄经方位
   */
  focusSolarTerm(azimuthDeg, eclipticDeg = null) {
    this._playAudio('dialTick', { speed: 1.4 });
    this.wheelImpulse = 2.6;
    this.activeHero.ephemerisTargetAngle = THREE.MathUtils.degToRad(azimuthDeg);
    if (typeof eclipticDeg === 'number' && isFinite(eclipticDeg)) {
      this.activeHero.ephemerisSunTargetDeg = ((eclipticDeg % 360) + 360) % 360;
      this.activeHero.ephemerisIsLive = false;
    }
  }

  enterPortal() {
    if (this.openingState.active) this._finishZeroCutOpeningImmediate();
    this.triggerRealmOpticalFx(this.realm, this.realmFxMode);
    this._playAudio('portalTransition', { direction: 'enter' });
    this.portalState.active = true;
    this.portalState.direction = 'in';
    this.portalState.progress = 0;
    this.portalState.startPos.copy(this.camera.position);
    this.portalState.startLook.copy(this.camLook);
  }

  exitPortal() {
    this.resume();
    this._playAudio('portalTransition', { direction: 'return' });
    this.portalState.active = true;
    this.portalState.direction = 'out';
    this.portalState.progress = 0;
    this.portalState.startPos.copy(this.camera.position);
    this.portalState.startLook.copy(this.camLook);
    this.viewMode = 'lobby';
    this._syncCameraTargets();
    this.options.onViewModeChange?.('lobby', this.channelId);
  }

  /* ========================================================================
   * 五、镜头编排、照明适配与主循环
   * ====================================================================== */

  _syncCameraTargets() {
    if (this.channelId === '03') {
      // 频道 03 黑曜密匣：1:1 对齐参考视频前 10 秒死锁正中长焦构图（无斜切、零底座、纯黑孤立）
      this.camPosTarget.set(0.0, 1.96, this.viewMode === 'detail' ? 6.25 : 7.65);
      this.camLookTarget.set(0.0, 1.96, 0.0);
      this.tiltZTarget = 0.0;
      this.tiltXTarget = 0.0;
      this.rigPosTarget.set(0.0, 0.0, 0.0);
      return;
    }
    if (this.viewMode === 'lobby') {
      // 大厅态：略微后拉 ~11% 给顶部紫萤晶冠与底部灵感胶囊留足呼吸余量（1366×820 零裁切）
      this.camPosTarget.set(0.0, 5.55, 20.6);
      this.camLookTarget.set(-0.55, 0.15, 0.0);
      this.tiltZTarget = 0.19; // +11° 左低右高斜切张力
      this.tiltXTarget = 0.0;
      this.rigPosTarget.set(-0.48, -0.30, 0);
      return;
    }

    // 进入特写态（按频道 1:1 匹配视频进入画面构图！）
    if (this.channelId === '01') {
      this.camPosTarget.set(-0.7, 2.85, 7.6);
      this.camLookTarget.set(-0.55, 1.45, 0);
      this.tiltZTarget = 0.12;
      this.rigPosTarget.set(0.55, -0.25, 0);
    } else if (this.channelId === '02') {
      // 频道 02 十二辟卦：三张特写玉简立牌（留足右侧「否」牌外框余量）
      this.camPosTarget.set(-0.18, 2.58, 9.15);
      this.camLookTarget.set(-0.42, 1.65, 0.25);
      this.tiltZTarget = 0.06;
      this.rigPosTarget.set(0.50, -0.25, 0);
    } else if (this.channelId === '03') {
      // 频道 03 黑曜星官机枢匣：微距精密机械特写，完整展露递归 Greeble 与贴面十字星芒！
      this.camPosTarget.set(-0.38, 2.65, 6.75);
      this.camLookTarget.set(-0.42, 1.82, 0.0);
      this.tiltZTarget = 0.07;
      this.rigPosTarget.set(0.42, -0.24, 0);
    } else if (this.channelId === '04') {
      // 频道 04 八角实体罗盘构图仪：清晰特写俯视角，司南磁针与建筑构图光栅纤毫毕现
      this.camPosTarget.set(-0.38, 3.15, 7.25);
      this.camLookTarget.set(-0.46, 1.62, 0.05);
      this.tiltZTarget = 0.06;
      this.rigPosTarget.set(0.48, -0.24, 0);
    } else if (this.channelId === '05') {
      // 频道 05 浑天星历进入特写：黄金中近景斜俯视，完整框取四层三轴浑天仪 + 底层五层星历表盘
      this.camPosTarget.set(-0.85, 4.15, 9.15);
      this.camLookTarget.set(-0.42, 1.38, 0.0);
      this.tiltZTarget = 0.14;
      this.rigPosTarget.set(0.42, -0.25, 0);
    }
  }

  _applyRealmLighting(targetRealm) {
    const isInner = targetRealm === 'inner';
    this.scene.environment = this.envMaps[targetRealm];
    this.baseLightIntensities.exposure = isInner ? 1.06 : 1.10;
    this.baseLightIntensities.key = isInner ? 1.54 : 1.62;

    this.lights.key.color.set(isInner ? '#d4e4f8' : '#fff2dc');
    this.lights.rimBronze.color.set(isInner ? '#a8c2e2' : '#e5c785');
    this.lights.centerPoint.color.set(isInner ? '#bad4f2' : '#e5c785');
    this.lights.mirrorPoint.color.set(isInner ? '#d9b56c' : '#9ab8dc');
    if (this.lights.hemi) {
      this.lights.hemi.color.set(isInner ? '#b4ccf0' : '#f4f0e8');
      this.lights.hemi.groundColor.set(isInner ? '#141d34' : '#58524a');
      this.lights.hemi.intensity = isInner ? 0.46 : 0.64;
    }
    if (this.materials.mat_glass_obsidian) {
      this.materials.mat_glass_obsidian.color.set(isInner ? '#243554' : '#2a3448');
      this.materials.mat_glass_obsidian.opacity = isInner ? 0.20 : 0.16;
    }
    if (this.materials.mat_metal_titanium_dark) {
      this.materials.mat_metal_titanium_dark.color.set(isInner ? '#232d40' : '#2a3345');
    }
    if (this.openingState.active) {
      this._applyOpeningDimmer(this.openingState.dimmer);
    } else {
      this.renderer.toneMappingExposure = this.baseLightIntensities.exposure;
      this.lights.key.intensity = this.baseLightIntensities.key;
    }
    this._syncPaletteAccentLights();
  }

  _syncPaletteAccentLights() {
    const pal = this.astralEnv?.getPalette?.();
    if (!pal) return;
    const isInner = this.realm === 'inner';
    if (this.ambientDust?.material) {
      const rgb = isInner ? pal.ringBase1 : pal.ringBase0;
      if (rgb) this.ambientDust.material.color.setRGB(rgb[0], rgb[1], rgb[2]);
    }
    if (this.lights.rimCool) {
      const rgb = isInner ? pal.domeHalo : pal.crystEnvHi;
      if (rgb) this.lights.rimCool.color.setRGB(rgb[0], rgb[1], rgb[2]);
    }
    if (this.lights.rimBronze) {
      const baseHex = isInner ? '#a8c2e2' : '#e8c88c';
      const pRgb = isInner ? (pal.crystCaustic || pal.ringBase1) : pal.ringBase0;
      this.lights.rimBronze.color.set(baseHex);
      if (pRgb) {
        this.lights.rimBronze.color.lerp(new THREE.Color().setRGB(pRgb[0], pRgb[1], pRgb[2]), 0.35);
      }
    }
    if (this.lights.centerPoint) {
      const baseHex = isInner ? '#bad4f2' : '#e5c176';
      const pRgb = isInner ? pal.domeHalo : pal.cosmosGlow;
      this.lights.centerPoint.color.set(baseHex);
      if (pRgb) {
        this.lights.centerPoint.color.lerp(new THREE.Color().setRGB(pRgb[0], pRgb[1], pRgb[2]), 0.40);
      }
    }
    if (this.astralBokeh?.material?.uniforms) {
      const u = this.astralBokeh.material.uniforms;
      if (pal.domeHalo) u.uTintA.value.setRGB(pal.domeHalo[0], pal.domeHalo[1], pal.domeHalo[2]);
      if (pal.ringBase1) u.uTintB.value.setRGB(pal.ringBase1[0], pal.ringBase1[1], pal.ringBase1[2]);
    }
    if (this.crystalRigs?.length) {
      for (const rig of this.crystalRigs) {
        if (rig.opticsUniforms?.uPaletteTint) {
          this._computeCrystalPaletteTint(rig.opticsUniforms.uPaletteTint.value);
        }
      }
    }
    if (this._heroCrystalUniforms?.uPaletteTint) {
      this._computeCrystalPaletteTint(this._heroCrystalUniforms.uPaletteTint.value);
      // Softly tint Theme 1 Heart Crystal optics with active palette while preserving amethyst-diamond clarity
      const fBase = new THREE.Color(0x9b8ed8);
      const cBase = new THREE.Color(0xc290ff);
      const eBase = new THREE.Color(0xf4f0ff);
      if (pal.crystFilter) fBase.lerp(new THREE.Color().setRGB(pal.crystFilter[0], pal.crystFilter[1], pal.crystFilter[2]), 0.30);
      if (pal.crystCaustic) cBase.lerp(new THREE.Color().setRGB(pal.crystCaustic[0], pal.crystCaustic[1], pal.crystCaustic[2]), 0.28);
      if (pal.crystEnvHi) eBase.lerp(new THREE.Color().setRGB(pal.crystEnvHi[0], pal.crystEnvHi[1], pal.crystEnvHi[2]), 0.25);
      this._heroCrystalUniforms.uOptFilter?.value?.copy?.(fBase);
      this._heroCrystalUniforms.uOptCaustic?.value?.copy?.(cBase);
      this._heroCrystalUniforms.uOptEnvHi?.value?.copy?.(eBase);
    }
    this.floatingShards?.setPalette?.(pal);
    const cardSlotsAll = [...(this.activeHero?.cardSlotsTop || []), ...(this.activeHero?.cardSlotsBottom || [])];
    if (cardSlotsAll.length) {
      for (const cs of cardSlotsAll) {
        if (cs.artMaterial?.isShaderMaterial) {
          const isCardInner = cs.realm === 'inner';
          const rgb = isCardInner ? pal.domeHalo : pal.crystEnvHi;
          if (rgb) {
            syncCardGlassUniforms(cs.artMaterial, {
              paletteTint: { r: rgb[0], g: rgb[1], b: rgb[2] },
            });
          }
        }
      }
    }
  }

  setPalette(paletteId, instant = false) {
    this.paletteId = paletteId || 'obsidian';
    this.astralEnv?.setPalette?.(this.paletteId, instant);
    this._syncPaletteAccentLights();
  }

  _startLoop() {
    if (this.isDisposed || this.isPaused || this._rafId !== null) return;
    this.clock.getDelta();
    this._rafId = requestAnimationFrame(this._tick);
  }

  _animate() {
    if (this.isDisposed || this.isPaused) { this._rafId = null; return; }
    this._rafId = requestAnimationFrame(this._tick);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    this._updatePointer(dt);
    this._updateZeroCutOpening(dt);
    this._updateDialGears(dt);
    this._updateFlipTheater(dt);
    this._syncHeroStageVisibility();
    this._updateActiveHero(dt);
    this._updateOpticalTransitions(dt);
    this._updateCameraAndTilt(dt);

    if (this.ambientDust) {
      this.ambientDust.rotation.y += dt * 0.025;
    }

    let envBlend = this.realm === 'inner' ? 1.0 : 0.0;
    if (this.flipState.active) {
      const endVal = this.flipState.targetRealm === 'inner' ? 1.0 : 0.0;
      const startVal = this.flipState.targetRealm === 'inner' ? 0.0 : 1.0;
      envBlend = lerp(startVal, endVal, clamp((this.flipState.progress - 0.12) / 0.72, 0, 1));
    }
    // 昼仪整体白雾削弱 80%：仅背景着色器 uMode 映射至 [0.72, 1.0]（保留 ~19% 清透晨雾于星穹之上）
    // 晶体、碎晶、散景与泛光继续保持完整的 0.0 ↔ 1.0 昼/宵区分
    const bgEnvBlend = lerp(0.72, 1.0, envBlend);

    if (this.astralEnv) {
      this.astralEnv.setRealmBlend(bgEnvBlend);
      this.astralEnv.setEclipse(0.0);
      const od = this.orbitDrag;
      this.astralEnv.setParallax(
        this.pointerSmooth.x * 0.032 + Math.sin(od.yaw) * 0.045,
        this.pointerSmooth.y * 0.020 + od.pitch * 0.03
      );
      this.astralEnv.update(dt, this.elapsed);
      if (this._heroCrystalUniforms) {
        const bgTex = this.astralEnv.getBgTexture?.() || null;
        this._heroCrystalUniforms.uBgTex.value = bgTex;
        this._heroCrystalUniforms.uHasBgTex.value = bgTex ? 1.0 : 0.0;
        if (this._heroCrystalUniforms.uRealmMode) this._heroCrystalUniforms.uRealmMode.value = envBlend;
        if (this.renderer?.domElement) {
          this._heroCrystalUniforms.uResolution.value.set(
            Math.max(1, this.renderer.domElement.width),
            Math.max(1, this.renderer.domElement.height)
          );
        }
      }
      if (this.astralBokeh?.material?.uniforms) {
        this.astralBokeh.material.uniforms.uTime.value = this.elapsed;
        this.astralBokeh.material.uniforms.uMode.value = envBlend;
      }
    }
    if (this.floatingShards) {
      this.floatingShards.update(dt, this.elapsed, envBlend, {
        x: this.pointerSmooth.x + Math.sin(this.orbitDrag.yaw) * 0.45,
        y: this.pointerSmooth.y + this.orbitDrag.pitch * 0.35,
      });
    }

    // 空闲时直出渲染；光学变焦/折射波/45°裂隙激活时切入 WebGL GLSL 后处理管线
    const fx = this.opticalFx;
    const usePost = Boolean(
      this.postRT && this.postMat &&
      (fx.zoom > 0.002 || fx.chromatic > 0.002 || fx.waveStrength > 0.002 || fx.slitStrength > 0.002)
    );
    const useVaultHdrGlare = false;
    const useSelectiveBloom = Boolean(
      !usePost &&
      !useVaultHdrGlare &&
      !this.performanceMode &&
      this.postRT &&
      this.selectiveBloomPass
    );
    // V4 Fluorite & v3 Crimson 5-Pass Pre-Render (ONLY runs when a V4 crystal rig is visible!)
    this._renderV4CrystalPasses(useSelectiveBloom);

    this.renderer.autoClear = false;
    if (useVaultHdrGlare) {
      this.renderer.setRenderTarget(this.postRT);
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.camera);
      this._lastSceneDrawCalls = this.renderer.info.render.calls;
      const ov = this._vaultGlareOverride || {};
      this.hdrGlarePass.render(this.renderer, this.postRT.texture, null, {
        strength: ov.strength ?? 1.0,
        exposure: 1.0,
        attenuation: ov.attenuation ?? 0.946,
        horizontalWeight: ov.horizontalWeight ?? 1.0,
        verticalWeight: ov.verticalWeight ?? 1.05,
        verticalUpWeight: ov.verticalUpWeight ?? 1.0,
        verticalDownWeight: ov.verticalDownWeight ?? 1.0,
        toneMapping: true,
        outputSRGB: true,
      });
    } else if (usePost) {
      this.postMat.uniforms.uZoom.value = fx.zoom;
      this.postMat.uniforms.uChromatic.value = fx.chromatic;
      this.postMat.uniforms.uWaveRadius.value = fx.waveRadius;
      this.postMat.uniforms.uWaveStrength.value = fx.waveStrength;
      this.postMat.uniforms.uWaveTint.value.copy(fx.waveTint);
      this.postMat.uniforms.uSlitPos.value = fx.slitPos;
      this.postMat.uniforms.uSlitStrength.value = fx.slitStrength;
      this.postMat.uniforms.uSlitTint.value.copy(fx.slitTint);

      if (this.astralEnv) {
        this.astralEnv.renderBackground(this.renderer, this.postRT);
      } else {
        this.renderer.setRenderTarget(this.postRT);
        this.renderer.clear();
      }
      this.renderer.render(this.scene, this.camera);
      this._lastSceneDrawCalls = this.renderer.info.render.calls;
      this.renderer.setRenderTarget(null);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.postScene, this.postCamera);
    } else if (useSelectiveBloom) {
      if (this.astralEnv) {
        this.astralEnv.renderBackground(this.renderer, this.postRT);
      } else {
        this.renderer.setRenderTarget(this.postRT);
        this.renderer.clear(true, true, true);
      }
      this.renderer.render(this.scene, this.camera);
      this._lastSceneDrawCalls = this.renderer.info.render.calls;

      const pal = this.astralEnv?.getPalette?.();
      this._bloomTintScratch.setRGB(1, 1, 1);
      if (pal) {
        const rgb = envBlend >= 0.5 ? pal.domeHalo : pal.crystEnvHi;
        if (rgb) {
          this._bloomPalScratch.setRGB(rgb[0], rgb[1], rgb[2]);
          this._bloomTintScratch.lerp(this._bloomPalScratch, 0.25);
        }
      }
      this.selectiveBloomPass.render(this.renderer, this.postRT.texture, null, {
        strength: lerp(0.20, 0.28, envBlend),
        threshold: lerp(1.68, 1.40, envBlend),
        knee: lerp(0.20, 0.24, envBlend),
        exposure: this.renderer.toneMappingExposure,
        tint: this._bloomTintScratch,
        toneMapping: true,
        outputSRGB: true,
      });
    } else {
      if (this.astralEnv) {
        this.astralEnv.renderBackground(this.renderer, null);
      } else {
        this.renderer.setRenderTarget(null);
        this.renderer.clear();
      }
      this.renderer.render(this.scene, this.camera);
      this._lastSceneDrawCalls = this.renderer.info.render.calls;
    }
  }

  _renderV4CrystalPasses(useLinearOutput) {
    if (!this.v4BgRT || !this.crystalRigs?.length) return;
    const visRigs = [];
    for (const rig of this.crystalRigs) {
      if (!rig.isV4Crystal) continue;
      const stage = rig.realmSide === 'surface' ? this.heroStageTop : this.heroStageBottom;
      if (stage && stage.visible && rig.root.visible) visRigs.push(rig);
    }
    if (!visRigs.length) return;

    const savedTM = this.renderer.toneMapping;
    const savedAC = this.renderer.autoClear;
    const savedRT = this.renderer.getRenderTarget();

    // PASS 1A: Capture live Tiangong scene backdrop (armillary + starfield + hidden backlight snoot) into v4BgRT
    const prevVis = visRigs.map((r) => r.specimenRoot.visible);
    for (const r of visRigs) r.specimenRoot.visible = false;

    const primaryRig = visRigs.find((r) => r.realmSide === this.realm) || visRigs[0];
    if (primaryRig && primaryRig.backlightHalo) {
      primaryRig.positionBacklightSnoot(this.camera);
      primaryRig.backlightHalo.visible = true;
    }

    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.autoClear = false;
    if (this.astralEnv) {
      this.astralEnv.renderBackground(this.renderer, this.v4BgRT);
    } else {
      this.renderer.setRenderTarget(this.v4BgRT);
      this.renderer.clear(true, true, true);
    }
    this.renderer.render(this.scene, this.camera);

    if (primaryRig && primaryRig.backlightHalo) {
      primaryRig.backlightHalo.visible = false;
    }
    for (let i = 0; i < visRigs.length; i++) {
      visRigs[i].specimenRoot.visible = prevVis[i];
    }

    this.renderer.toneMapping = savedTM;
    this.renderer.autoClear = savedAC;
    this.renderer.setRenderTarget(savedRT);

    // PASS 1B (Internal Cleavage + Micro-Inclusions) + PASS 2 (Thickness) + PASS 3 (Back-Face Normal)
    for (const rig of visRigs) {
      rig.renderPrePasses(this.camera, useLinearOutput);
    }
  }

  _updatePointer(dt) {
    this.pointerSmooth.lerp(this.pointer, 1 - Math.exp(-5.5 * dt));
  }

  _updateDialGears(dt) {
    this.wheelImpulse *= Math.exp(-3.6 * dt);
    if (Math.abs(this.wheelImpulse) < 0.0005) this.wheelImpulse = 0;

    const openGearMul = this.openingState.active ? lerp(0.04, 1.0, clamp((this.openingState.progress - 0.24) / 0.26, 0, 1)) : 1.0;
    const delta = (0.08 * openGearMul + this.wheelImpulse) * dt;
    this.dialAzimuth += delta;

    const { layer2_gimbal_arcs, layer3_bagua_qimen, layer4_xingguan_gears } = this.dialNodes;
    if (this.channelId === '05' && this.viewMode === 'detail' && this.activeHero.ephemerisTargetAngle !== null) {
      const kE = 1 - Math.exp(-4.2 * dt);
      const tgt = this.activeHero.ephemerisTargetAngle;
      if (layer3_bagua_qimen) layer3_bagua_qimen.rotation.y = lerp(layer3_bagua_qimen.rotation.y, tgt, kE);
      if (layer4_xingguan_gears) layer4_xingguan_gears.rotation.y = lerp(layer4_xingguan_gears.rotation.y, -tgt * 0.5, kE);
    } else {
      if (layer3_bagua_qimen) layer3_bagua_qimen.rotation.y += delta;
      if (layer4_xingguan_gears) layer4_xingguan_gears.rotation.y -= delta * PHI;
    }
    if (layer2_gimbal_arcs) {
      layer2_gimbal_arcs.rotation.y += delta / PHI;
      layer2_gimbal_arcs.rotation.x = Math.sin(this.elapsed * 0.55) * 0.032;
    }

    // 驱动 P2 陀飞轮三真齿精确反向啮合（无弹簧游丝）+ P2 分体月相球 + 4A 浑天三斜环 + P4 表冠宝石
    const dm = this.dialMechanics;
    const gearDrive = this.dialAzimuth * 4.2 + this.elapsed * 0.42;
    for (const item of dm.tourbGears) {
      item.mesh.rotation.y = gearDrive * item.ratio + (item.phaseOffset || 0);
    }
    for (const c of dm.tourbCages) {
      c.mesh.rotation.y = -gearDrive * 0.26 * c.sign;
    }

    const moonRad = 120 * DEG2RAD + this.elapsed * 0.22 + this.dialAzimuth * 0.35;
    for (const m of dm.moonAssemblies) {
      m.mesh.rotation.x = moonRad * m.sign;
    }
    for (const h of dm.moonHands) {
      h.mesh.rotation.y = -moonRad * 0.5 * h.sign;
    }

    const arm = dm.armillary;
    const tm = this.dialArmillaryTiltMul;
    const bloom = this.flipBloom || 0;
    const spdArm = Math.max(0.35, 1.0 + Math.abs(this.wheelImpulse) * 1.4) * this.studioTuning.ringSpeed;
    const pulseTilt = clamp(Math.abs(this.wheelImpulse) * 0.036, 0, 0.13);

    if (arm.ring1Precess) {
      arm.ring1Precess.rotation.y += dt * 0.042 * spdArm;
      arm.ring1Tilt.rotation.x = (14 * tm + bloom * 11) * DEG2RAD;
      arm.ring1Tilt.rotation.z = (-4 * tm - bloom * 5) * DEG2RAD;
      arm.sunOrbCarrier.rotation.y += dt * 0.34 * spdArm;
    }
    if (arm.ring2TiltA && arm.ring2TiltB) {
      const nutation = Math.sin(this.elapsed * 0.42) * 2.4 * DEG2RAD;
      const baseEq = (9 * tm + bloom * 13) * DEG2RAD + pulseTilt;
      arm.ring2TiltA.rotation.x =  baseEq + nutation;
      arm.ring2TiltB.rotation.x = -baseEq - nutation;
      arm.ring2TiltA.rotation.z =  (3.5 * tm + bloom * 6) * DEG2RAD;
      arm.ring2TiltB.rotation.z = -(3.5 * tm + bloom * 6) * DEG2RAD;
    }
    if (arm.ring3Tilt && arm.ring3Spin) {
      arm.ring3Tilt.rotation.x = (-11 * tm - bloom * 12) * DEG2RAD;
      arm.ring3Tilt.rotation.z = ( 7 * tm + bloom * 8) * DEG2RAD;
      arm.ring3Spin.rotation.y -= dt * 0.028 * spdArm;
    }

    for (const j of dm.crownJewels) {
      j.rotation.y += dt * 0.95;
      j.rotation.x = Math.sin(this.elapsed * 1.4) * 0.14;
    }

    for (const side of ['surface', 'inner']) {
      const m = this.materials[`mat_tab_${side}_interactive`];
      if (!m) continue;
      const hov = (this.hoveredTarget?.interactiveType || this.hoveredTarget?.type) === 'flipTab' && this.hoveredTarget.tabSide === side;
      m.emissive.set(side === 'surface' ? '#dfb970' : '#a8c6e8');
      m.emissiveIntensity = lerp(m.emissiveIntensity, hov ? 0.72 : 0.08, 1 - Math.exp(-10 * dt));
    }
  }

  /**
   * 侧立 180° 硬币式翻转（复刻视频 00:36.5：整座表盘+上下双 Hero 绕 Z 轴竖立劈开屏幕再落锁 180°！）
   */
  _updateFlipTheater(dt) {
    if (!this.flipState.active) {
      this.flipBloom = lerp(this.flipBloom || 0, 0, 1 - Math.exp(-8 * dt));
      return;
    }

    this.flipState.progress = Math.min(1, this.flipState.progress + dt / this.flipState.duration);
    const p = this.flipState.progress;

    const eased = p < 0.88
      ? easeInOutQuart(p / 0.88) * 1.008
      : lerp(1.008, 1.0, easeOutExpo((p - 0.88) / 0.12));

    this.flipPivot.rotation.z = lerp(this.flipState.fromZ, this.flipState.toZ, eased);

    // 方案 4A 浑天错峰球笼展开：三道外斜环按 0ms / 88ms / 175ms 依次滞后跟随翻转
    for (const pv of this.dialMechanics.armillary.pivots) {
      const lag = pv.userData.flipLag || 0;
      const pRing = clamp((p - lag) / (1.0 - lag), 0, 1);
      pv.rotation.z = lerp(this.flipState.fromZ, this.flipState.toZ, easeInOutQuart(pRing));
    }
    this.flipBloom = Math.sin(p * Math.PI);

    // 90° 侧立过零点：切换里/表状态，同时把 dialRoot.rotation.y 补偿 π 使里世界表盘文字 100% 正立！
    if (!this.flipState.swappedMid && p >= 0.5) {
      this.flipState.swappedMid = true;
      this.realm = this.flipState.targetRealm;
      if (this.dialRoot) {
        this.dialRoot.rotation.y = this.realm === 'inner' ? Math.PI : 0;
      }
      this._applyRealmLighting(this.realm);
      this.options.onRealmChange?.(this.realm);
    }

    if (p >= 1) {
      this.flipState.active = false;
      this.flipPivot.rotation.z = this.flipState.toZ;
      for (const pv of this.dialMechanics.armillary.pivots) {
        pv.rotation.z = this.flipState.toZ;
      }
      this.flipBloom = 0;
    }
  }

  _updateActiveHero(dt) {
    const ah = this.activeHero;
    const k = 1 - Math.exp(-7.8 * dt);

    // 整体显现/溶解缩放（配合碎晶旋涡）
    ah.scaleBlend = lerp(ah.scaleBlend, ah.scaleTarget, 1 - Math.exp(-11 * dt));
    this.heroStageTop.scale.setScalar(Math.max(0.001, ah.scaleBlend));
    this.heroStageBottom.scale.setScalar(Math.max(0.001, ah.scaleBlend));

    // 双晶呼吸浮沉 + 表⇄裏切换「秩序破碎 & 旋涡愈合」双机制实时编舞
    this.sealPulse = Math.max(0, this.sealPulse - dt * 1.6);
    const breath = Math.sin(this.elapsed * 1.4) * 0.042 + Math.sin(this.sealPulse * Math.PI) * 0.14;
    for (const obj of [...ah.topObjects, ...ah.bottomObjects]) {
      obj.position.y = breath;
      obj.rotation.y = Math.sin(this.elapsed * 0.36) * 0.14 + this.pointerSmooth.x * 0.22;
    }

    // 频道 05：驱动四层微缩三轴浑天仪差速运转 + 实时太阳黄经日轮阻尼对齐 + 二十八宿星核脉冲
    if (ah.armillaryRigs?.length) {
      const kE = 1 - Math.exp(-5.2 * dt);
      const prevSun = ah.ephemerisSunCurrentDeg ?? 266;
      if (ah.ephemerisSunTargetDeg !== null) {
        if (ah.ephemerisSunCurrentDeg === null) ah.ephemerisSunCurrentDeg = ah.ephemerisSunTargetDeg;
        let diff = ((ah.ephemerisSunTargetDeg - ah.ephemerisSunCurrentDeg + 540) % 360) - 180;
        ah.ephemerisSunCurrentDeg = ((ah.ephemerisSunCurrentDeg + diff * kE) % 360 + 360) % 360;
      }
      const sunDeg = ah.ephemerisSunCurrentDeg ?? 266;
      const sunRad = sunDeg * DEG2RAD;
      let dSun = ((sunDeg - prevSun + 540) % 360) - 180;
      if (Math.abs(dSun) > 45) dSun = 0;
      ah.armillaryPulse = Math.max(0, (ah.armillaryPulse || 0) - dt * 1.4);
      const pulse = Math.sin(ah.armillaryPulse * Math.PI);
      for (const rig of ah.armillaryRigs) {
        rig.sunCarrier.rotation.y = -sunRad;
        rig.eclipticSpin.rotation.y += dt * (0.14 + this.wheelImpulse * 0.35);
        rig.sunOrbGroup.rotation.y += dt * (0.72 + pulse * 1.8);
        rig.sunCorA.rotation.z += dt * (0.85 + pulse * 2.2);
        rig.sunCorB.rotation.x -= dt * (0.62 + pulse * 1.5);
        // 真实会合周期耦合：太阳每走 Δλ，白道月轨与月相联动推进约 13.37×！
        rig.moonCarrier.rotation.y += dt * 0.24 - dSun * DEG2RAD * 13.37 * 0.16;
        rig.moonOrbGroup.rotation.y = (rig.moonCarrier.rotation.y - rig.sunCarrier.rotation.y);
        rig.starGlobe.rotation.y -= dt * 0.18;
        const gs = 1.0 + pulse * 0.16;
        rig.starGlobe.scale.setScalar(gs);
        if (rig.mGlobeWire) rig.mGlobeWire.opacity = 0.36 + pulse * 0.56 + (ah.armillaryHoverPart === 'globe' ? 0.20 : 0.0);
        if (rig.mStarPts) rig.mStarPts.size = 0.028 + pulse * 0.026;
      }
    }

    // 频道 03：黄金切分 6 面正方形通透水晶方阵 × 三档情绪解压仪（静息 / 潮汐 / 星雨）
    if (ah.vaultRigs?.length) {
      const mood = this.vaultMood || 'tide';
      const freq = mood === 'still' ? 0.55 : (mood === 'meteor' ? 2.65 : 1.32);
      const ampBase = mood === 'still' ? 0.08 : (mood === 'meteor' ? 0.27 : 0.17);
      const moodHex = mood === 'still' ? '#8ab8f0' : (mood === 'meteor' ? '#f6cf78' : '#7dd2c8');
      const coreCol = new THREE.Color(moodHex);

      // Physical spring for double-click radial scatter & magnetic re-lock
      const burstK = 22.0, burstD = 6.2;
      const bAcc = (0.0 - ah.vaultBurst) * burstK - ah.vaultBurstVel * burstD;
      ah.vaultBurstVel += bAcc * dt;
      ah.vaultBurst = clamp(ah.vaultBurst + ah.vaultBurstVel * dt, -0.06, 1.35);
      if (ah.vaultBurst > 0.05 && ah.vaultBurstVel < -0.25 && !this._vaultReLockSounded) {
        this._vaultReLockSounded = true;
        this._playAudio('shardReform');
      } else if (ah.vaultBurst <= 0.02) {
        this._vaultReLockSounded = false;
      }

      const dummy = this._tileTmpDummy;
      const tmpPos = this._tileTmpVec;
      const hovActive = Boolean(ah.vaultHover?.active && this.channelId === '03');
      const hovPt = ah.vaultHover?.localHit;

      for (const rig of ah.vaultRigs) {
        rig.root.rotation.x = 0.44 - this.pointerSmooth.y * 0.14;
        rig.root.rotation.y += dt * (mood === 'still' ? 0.10 : (mood === 'meteor' ? 0.26 : 0.17));
        rig.root.rotation.y = lerp(rig.root.rotation.y, rig.root.rotation.y + this.pointerSmooth.x * 0.015, 0.2);

        const inst = rig.instMesh;
        const tiles = rig.tileMeta;
        if (inst && tiles) {
          for (let i = 0; i < tiles.length; i++) {
            const m = tiles[i];
            const weight = m.sizeCells === 1 ? 1.0 : (m.sizeCells === 2 ? 0.72 : (m.sizeCells === 3 ? 0.46 : 0.28));
            let wave;
            if (mood === 'meteor') {
              const s = Math.sin(this.elapsed * freq * m.speed + m.phase);
              wave = Math.pow(Math.max(0, s), 5.0) * 1.35 - 0.15;
            } else if (mood === 'tide') {
              wave = Math.sin(this.elapsed * freq + m.basePos.x * 1.3 + m.basePos.y * 1.1 + m.phase * 0.45);
            } else {
              wave = Math.sin(this.elapsed * freq * 0.9 + m.phase) * 0.65;
            }
            let targetOut = wave * ampBase * weight + ah.vaultBurst * (0.48 + (m.faceIdx % 3) * 0.14 + (5 - m.sizeCells) * 0.08);

            // Cursor ripple wave push (spring-damped keycap depression + ring rebound!)
            if (hovActive && hovPt) {
              const dist = m.basePos.distanceTo(hovPt);
              if (dist < 0.85) {
                const falloff = 1.0 - dist / 0.85;
                targetOut += -0.18 * falloff * falloff + Math.sin(dist * 9.0 - this.elapsed * 8.0) * 0.045 * falloff;
              }
            }

            const tAcc = (targetOut - m.curPush) * 42.0 - m.velPush * 8.2;
            m.velPush += tAcc * dt;
            m.curPush += m.velPush * dt;

            tmpPos.copy(m.basePos).addScaledVector(m.normal, m.curPush);
            dummy.position.copy(tmpPos);
            dummy.quaternion.copy(m.quat);
            dummy.scale.set(m.worldSize, m.worldSize, m.thickness);
            dummy.updateMatrix();
            inst.setMatrixAt(i, dummy.matrix);
          }
          inst.instanceMatrix.needsUpdate = true;
        }

        if (rig.coreGroup) {
          rig.coreGroup.visible = false;
        }
      }
    }

    // 频道 04：驱动水晶八角罗盘 3D 司南磁针弹簧阻尼偏转锁止 + 悬停扇区浮起 + 方位星光束
    if (ah.compassRigs?.length) {
      const prePull = (!ah.compassDrag?.active && ah.qimenHoverGate >= 0 && ah.qimenHoverGate !== ah.qimenGateIndex)
        ? (() => {
            const gCard = ORACLE_DECKS.deck_qimen.cards[ah.qimenHoverGate];
            const gAng = -(gCard?.meta?.azimuthDeg ?? 0) * DEG2RAD;
            const dAng = ((gAng - ah.qimenNeedleTarget + Math.PI * 3) % TWO_PI) - Math.PI;
            return Math.sign(dAng) * Math.min(Math.abs(dAng) * 0.22, 0.16);
          })()
        : 0;
      if (!ah.compassDrag?.active) {
        const springK = 36.0, damping = 6.2;
        const acc = ((ah.qimenNeedleTarget + prePull) - ah.qimenNeedleAngle) * springK - ah.qimenNeedleVel * damping;
        ah.qimenNeedleVel += acc * dt;
        ah.qimenNeedleAngle += ah.qimenNeedleVel * dt;
      }
      const targetTiltX = this.viewMode === 'detail' ? -0.22 : -0.46;
      for (const rig of ah.compassRigs) {
        rig.root.rotation.x = lerp(rig.root.rotation.x, targetTiltX, 1 - Math.exp(-6.5 * dt));
        rig.needlePivot.rotation.z = ah.qimenNeedleAngle + Math.sin(this.elapsed * 2.1) * 0.010;
        if (rig.azimuthBeam) {
          rig.azimuthBeam.rotation.z = ah.qimenNeedleAngle;
        }
        if (rig.sectorCrystals?.length) {
          rig.sectorCrystals.forEach((sc, i) => {
            const isLock = i === ah.qimenGateIndex;
            const isHov = i === ah.qimenHoverGate;
            const tz = isHov ? 0.072 : (isLock ? 0.048 : 0.022);
            sc.position.z = lerp(sc.position.z, tz, 1 - Math.exp(-10.0 * dt));
          });
        }
      }
    }

    // 频道 06：高定透明水晶古典三联画框（5 组编排轮巡 + 悬停即停 + 2.5D视差）& 02 异界橱窗
    if (ah.portalRigs?.length) {
      const pHovered = (this.hoveredTarget?.interactiveType || this.hoveredTarget?.type) === 'portalCanvas';
      const hovIdx = (pHovered && this.portalMode === 'torch' && !this.portalInteraction.dragging)
        ? (this.hoveredTarget?.triptychIndex ?? 1)
        : -1;
      const pi = this.portalInteraction;

      const prevPaused = pi.pausedByHover;
      const prevForm = pi.formationIndex;
      const prevHov = pi.hoveredFrameIndex;

      if (hovIdx >= 0) {
        pi.hoveredFrameIndex = hovIdx;
        pi.pausedByHover = true;
        pi.hoverLeaveTimer = 0;
      } else {
        pi.hoveredFrameIndex = -1;
        if (pi.pausedByHover) {
          pi.hoverLeaveTimer += dt;
          if (pi.hoverLeaveTimer >= 0.65) {
            pi.pausedByHover = false;
            pi.hoverLeaveTimer = 0;
          }
        }
      }

      if (this.channelId === '06' && this.portalMode === 'torch' && !pi.pausedByHover && !pi.manualPaused && !pi.dragging) {
        pi.cycleElapsed += dt;
        if (pi.cycleElapsed >= pi.cycleDuration) {
          pi.cycleElapsed = 0;
          if (PORTAL_FORMATIONS[pi.formationIndex].dynamicSpotlight) {
            pi.spotlightIndex = (pi.spotlightIndex + 1) % 3;
          }
          pi.formationIndex = (pi.formationIndex + 1) % PORTAL_FORMATIONS.length;
        }
      }

      if (prevPaused !== pi.pausedByHover || prevForm !== pi.formationIndex || prevHov !== pi.hoveredFrameIndex) {
        this.options.onPortalModeState?.({
          mode: this.portalMode,
          torchStage: pi.torchStage,
          artIndex: pi.artIndex,
          artSource: pi.artSources[pi.artIndex],
          formationIndex: pi.formationIndex,
          pausedByHover: pi.pausedByHover,
          manualPaused: pi.manualPaused,
          hoveredFrameIndex: pi.hoveredFrameIndex,
        });
      }

      // 按住拖动切画的物理惯性与磁吸归位（中幅）
      if (!pi.dragging) {
        const kSlide = 1 - Math.exp(-10.5 * dt);
        pi.slideOffset = lerp(pi.slideOffset, pi.slideTarget, kSlide);
        if (pi.slideCommitDir !== 0 && Math.abs(pi.slideOffset - pi.slideTarget) < 0.015) {
          const n = MASTERPIECE_GALLERY.length;
          pi.artIndex = (pi.artIndex + pi.slideCommitDir + n) % n;
          pi.nextArtIndex = (pi.artIndex + 1) % n;
          pi.slideOffset = 0;
          pi.slideTarget = 0;
          pi.slideCommitDir = 0;
          this._syncPortalGalleryUniforms();
          this.options.onPortalModeState?.({
            mode: this.portalMode,
            torchStage: pi.torchStage,
            artIndex: pi.artIndex,
            artSource: pi.artSources[pi.artIndex],
            formationIndex: pi.formationIndex,
            pausedByHover: pi.pausedByHover,
            manualPaused: pi.manualPaused,
            hoveredFrameIndex: pi.hoveredFrameIndex,
          });
        } else if (pi.slideCommitDir === 0 && Math.abs(pi.slideOffset) < 0.002) {
          pi.slideOffset = 0;
        }
      }

      pi.torchStageBlend = lerp(pi.torchStageBlend, pi.frameStages[1], 1 - Math.exp(-5.0 * dt));
      pi.frameStageBlends[0] = lerp(pi.frameStageBlends[0], pi.frameStages[0], 1 - Math.exp(-5.0 * dt));
      pi.frameStageBlends[2] = lerp(pi.frameStageBlends[2], pi.frameStages[2], 1 - Math.exp(-5.0 * dt));

      /* ===== v3.13.1 · 随机单幅「提灯照画」调度 =====
         进入 06 后静默运行：每次只随机挑 1 幅（避开上次那幅）降为羊皮纸手稿态作为微光提示；
         用户把光标移到这幅画上（悬停）时，Shader 的 uHover/uMouse 把光标变成一盏提灯，
         所照之处显影成神光全彩；离开 2.5s 后余温散尽，约 15s 无互动则自动熄灭，8–12s 后再换一幅。
         其余两幅始终保持全彩活画，不再三幅一起变。 */
      if (this.channelId === '06' && this.portalMode === 'torch') {
        if (pi.lureIndex < 0) {
          pi.lureTimer -= dt;
          if (pi.lureTimer <= 0 && !pi.dragging) {
            let pick = Math.floor(Math.random() * 3);
            if (pick === pi.lurePrev) pick = (pick + 1 + Math.floor(Math.random() * 2)) % 3;
            pi.lurePrev = pick;
            pi.lureIndex = pick;
            pi.lureLeft = 15.0;
            pi.lureHold = 0;
          }
        } else {
          const luredHovered = (pi.hoveredFrameIndex === pi.lureIndex) && !pi.dragging;
          if (luredHovered) {
            pi.lureHold = 2.5;
          } else if (pi.lureHold > 0) {
            pi.lureHold = Math.max(0, pi.lureHold - dt);
          } else {
            pi.lureLeft -= dt;
          }
          if (pi.lureLeft <= 0) {
            pi.lureIndex = -1;
            pi.lureTimer = 8 + Math.random() * 4;
            pi.manualStageFrame = -1;
          }
        }
        const manualLive = pi.manualStageFrame >= 0 && this.elapsed < pi.manualStageUntil;
        for (let i = 0; i < 3; i++) {
          if (manualLive && pi.manualStageFrame === i) continue;
          pi.frameStages[i] = (pi.lureIndex === i) ? 0 : 2;
        }
        pi.torchStage = pi.frameStages[1];
      }
      const t = this.elapsed;
      const lp = SHICHEN_LIGHTING[ah.shichenIndex] || SHICHEN_LIGHTING[9];

      const targetPx = (pHovered && hovIdx === 1) ? (this.portalMouseUv.x - 0.5) * 2.0 : Math.sin(t * 0.52) * 0.30;
      const targetPy = (pHovered && hovIdx === 1) ? (this.portalMouseUv.y - 0.5) * 2.0 : Math.cos(t * 0.40) * 0.20;
      pi.parallaxSmooth.x = lerp(pi.parallaxSmooth.x, targetPx, 1 - Math.exp(-6.5 * dt));
      pi.parallaxSmooth.y = lerp(pi.parallaxSmooth.y, targetPy, 1 - Math.exp(-6.5 * dt));

      const springStep = (cur, vel, target, k) => {
        const d = 2.0 * Math.sqrt(k) * 0.90;
        const nv = vel + ((target - cur) * k - vel * d) * dt;
        return [cur + nv * dt, nv];
      };
      const form = PORTAL_FORMATIONS[pi.formationIndex];
      const isStencil = this.portalMode === 'stencil';

      for (const rig of ah.portalRigs) {
        rig.hoverBlend = lerp(rig.hoverBlend, ((pHovered && hovIdx === 1) || (pi.dragging && pi.dragFrameIndex === 1)) ? 1.0 : 0.0, 1 - Math.exp(-8.5 * dt));

        // 临界阻尼弹簧驱动三幅透明水晶古典画框在 5 组编排间丝滑过渡！
        (rig.triptychFrames || []).forEach((tf, fi) => {
          let pose;
          if (isStencil) {
            pose = fi === 1
              ? { pos: [0, 0.06, 0.36], rot: [0, 0, 0], scale: 1.06 }
              : { pos: [fi === 0 ? -2.85 : 2.85, -0.05, -0.82], rot: [0, fi === 0 ? 0.32 : -0.32, 0], scale: 0.72 };
          } else {
            pose = form.dynamicSpotlight ? getPortalSpotlightPose(fi, pi.spotlightIndex) : form.poses[fi];
          }
          const isH = !isStencil && pi.hoveredFrameIndex === fi;
          const bob = isH ? 0.008 : Math.sin(t * 0.9 + fi * 2.1) * 0.024;
          const tx = pose.pos[0];
          const ty = pose.pos[1] + bob + (isH ? 0.06 : 0);
          const tz = pose.pos[2] + (isH ? (fi === 1 ? 0.42 : 0.96) : 0);
          const rY = (isH ? pose.rot[1] * 0.28 : pose.rot[1]) + (fi === 1 ? pi.slideOffset * 0.08 : 0);
          const rX = pose.rot[0] + (fi === 1 ? -pi.parallaxSmooth.y * 0.02 : 0);
          const rZ = isH ? 0.0 : pose.rot[2];
          const tS = pose.scale * (isH ? 1.075 : 1.0);

          const k = 28.0;
          let nx, nvx, ny, nvy, nz, nvz;
          [nx, nvx] = springStep(tf.pos.x, tf.velPos.x, tx, k);
          [ny, nvy] = springStep(tf.pos.y, tf.velPos.y, ty, k);
          [nz, nvz] = springStep(tf.pos.z, tf.velPos.z, tz, k);
          tf.pos.set(nx, ny, nz); tf.velPos.set(nvx, nvy, nvz);
          let rx, rvx, ry, rvy, rz, rvz;
          [rx, rvx] = springStep(tf.rot.x, tf.velRot.x, rX, k);
          [ry, rvy] = springStep(tf.rot.y, tf.velRot.y, rY, k);
          [rz, rvz] = springStep(tf.rot.z, tf.velRot.z, rZ, k);
          tf.rot.set(rx, ry, rz); tf.velRot.set(rvx, rvy, rvz);
          [tf.scale, tf.velScale] = springStep(tf.scale, tf.velScale, tS, k);

          tf.root.position.copy(tf.pos);
          tf.root.rotation.set(tf.rot.x, tf.rot.y, tf.rot.z);
          tf.root.scale.setScalar(tf.scale);

          if (fi !== 1 && tf.mat) {
            const anyH = pi.hoveredFrameIndex >= 0;
            const dimTarget = anyH ? (isH ? 1.08 : 0.72) : 1.0;
            tf.mat.uniforms.uFocusDim.value = lerp(tf.mat.uniforms.uFocusDim.value, dimTarget, 1 - Math.exp(-6.5 * dt));
            tf.hoverVal = lerp(tf.hoverVal, isH ? 1.0 : 0.0, 1 - Math.exp(-8.0 * dt));
            const px = (tf.mouseUv.x - 0.5) * 1.1 * tf.hoverVal + Math.sin(t * 0.35 + fi) * 0.14;
            const py = (tf.mouseUv.y - 0.5) * 1.1 * tf.hoverVal + Math.cos(t * 0.30 + fi) * 0.10;
            tf.parallax.x = lerp(tf.parallax.x, px, 1 - Math.exp(-7.0 * dt));
            tf.parallax.y = lerp(tf.parallax.y, py, 1 - Math.exp(-7.0 * dt));
            tf.mat.uniforms.uParallax.value.copy(tf.parallax);
            tf.mat.uniforms.uMouse.value.copy(tf.mouseUv);
            tf.mat.uniforms.uHover.value = tf.hoverVal;
            tf.mat.uniforms.uStage.value = pi.frameStageBlends[fi];
            tf.mat.uniforms.uTime.value = t;
          }
        });

        // 模式 02：深化真 3D 异界橱窗
        if (rig.modeGroups.stencil.visible) {
          rig.miniWorld.rotation.y = lerp(rig.miniWorld.rotation.y, -this.pointerSmooth.x * 0.36, 1 - Math.exp(-6.5 * dt));
          rig.miniWorld.rotation.x = lerp(rig.miniWorld.rotation.x,  this.pointerSmooth.y * 0.18, 1 - Math.exp(-6.5 * dt));
          rig.miniWorld.position.x = lerp(rig.miniWorld.position.x, -this.pointerSmooth.x * 0.44, 1 - Math.exp(-6.5 * dt));
          rig.portalSkyMat.uniforms.uBotCol.value.lerp(new THREE.Color(lp.skyTint), 1 - Math.exp(-3.0 * dt));
          rig.moonMesh.scale.setScalar(1.0 + Math.sin(t * 1.2) * 0.03 + this.sealPulse * 0.18);

          const walkAmp = pHovered ? 0.24 : 0.48;
          const wx = -0.62 + Math.sin(t * 0.42) * walkAmp;
          const wz =  0.25 - Math.sin(t * 0.42) * walkAmp * 0.25;
          rig.walkerGrp.position.set(wx, -0.22 + Math.abs(Math.sin(t * 3.8)) * 0.012, wz);
          rig.walkerGrp.rotation.y = Math.cos(t * 0.42) >= 0 ? 0.35 : -2.6;

          for (const sl of rig.skyLanterns) {
            const cycleY = ((sl.baseY + t * sl.speed + 0.3) % 2.4) - 0.2;
            sl.mesh.position.y = cycleY;
            sl.mesh.position.x = sl.baseX + Math.sin(t * 0.8 + sl.phase) * 0.14;
          }
        }

        // 模式 03：中幅文艺复兴活画
        if (rig.modeGroups.torch.visible) {
          const u = rig.torchMat.uniforms;
          u.uTime.value = t;
          u.uMouse.value.copy(this.portalMouseUv);
          u.uHover.value = rig.hoverBlend;
          u.uStage.value = pi.torchStageBlend;
          u.uSlideOffset.value = pi.slideOffset;
          u.uParallax.value.copy(pi.parallaxSmooth);
        }
      }
    }

    for (const rig of this.crystalRigs) {
      if (rig.isV4Crystal) {
        rig.root.rotation.y += dt * (rig.kind === 'crimson' ? 0.16 : 0.14);
        if (this.flipState.active) {
          const p = this.flipState.progress;
          const incomingRealm = this.flipState.targetRealm;
          const isOutgoing = (rig.realmSide !== incomingRealm);
          if (isOutgoing) {
            if (!this.flipAudioTriggers.shattered && p >= 0.06) {
              this.flipAudioTriggers.shattered = true;
              if (rig.simState === 'INTACT') rig.triggerShatter(false);
              this._playAudio('shardShatter');
            }
          } else {
            if (!this.flipAudioTriggers.reformed && p >= 0.30) {
              this.flipAudioTriggers.reformed = true;
              if (rig.simState === 'FRACTURED') rig.triggerRestore();
              this._playAudio('shardReform');
            }
          }
        }
        rig.update(dt, this.elapsed);
        continue;
      }
      rig.root.rotation.y += dt * (rig.kind === 'crimson' ? 0.24 : 0.18);

      let targetFrac = 0.0;
      let crackGlow = 0.0;
      let healFlash = 0.0;
      let tension = 0.0;

      if (this.flipState.active) {
        const p = this.flipState.progress;
        const incomingRealm = this.flipState.targetRealm;
        const isOutgoing = (rig.realmSide !== incomingRealm);

        if (isOutgoing) {
          // 【四幕渐进剥离编舞 — 离场晶体】
          // 第 1 幕 (0.00 -> 0.20)：裂纹蓄势预告，内部断口光柔缓渗亮，微毫米松动发丝缝，绝不瞬间炸开
          const tensionIn  = clamp(p / 0.18, 0, 1);
          const tensionOut = 1.0 - clamp((p - 0.22) / 0.16, 0, 1);
          tension = Math.sin(tensionIn * Math.PI * 0.5) * tensionOut;

          // 第 2 幕 (0.16 -> 0.76)：交由 Shader 内五次 Smootherstep + 44% 错峰逐层剥离（零双指数爆炸）
          const peelT = clamp((p - 0.16) / 0.60, 0, 1);
          const sf = this.flipState.startFrac || 0.0;
          targetFrac = lerp(sf, 1.0, peelT * peelT * (3.0 - 2.0 * peelT));
          crackGlow = Math.sin(clamp(p / 0.44, 0, 1) * Math.PI) * 0.78;

          if (!this.flipAudioTriggers.shattered && p >= 0.19) {
            this.flipAudioTriggers.shattered = true;
            this._playAudio('shardShatter');
          }
        } else {
          // 【四幕渐进逆流编舞 — 入场晶体】
          // 第 3 幕 (0.34 -> 0.90)：对侧晶体由失重碎晶星云按内→中→外逆序丝滑回拢
          const healT = clamp((p - 0.34) / 0.56, 0, 1);
          const healEase = healT * healT * (3.0 - 2.0 * healT);
          targetFrac = 1.0 - healEase;
          crackGlow = Math.sin(clamp((p - 0.52) / 0.40, 0, 1) * Math.PI) * 0.52;
          // 第 4 幕 (0.86 -> 1.00)：零末速度轻柔合榫，仅留克制的温润内蕴微光（无刺眼闪光、无光波环）
          healFlash = Math.sin(clamp((p - 0.86) / 0.14, 0, 1) * Math.PI) * 0.45;
          if (!this.flipAudioTriggers.reformed && p >= 0.85) {
            this.flipAudioTriggers.reformed = true;
            this._playAudio('shardReform');
          }
        }
      } else {
        const isCurrentActive = (rig.realmSide === this.realm);
        if (isCurrentActive) {
          targetFrac = this.manualFractureOverride !== null ? this.manualFractureOverride : 0.0;
          healFlash = Math.sin(this.sealPulse * Math.PI) * 0.42;
          crackGlow = targetFrac > 0.01 ? (1.0 - Math.abs(targetFrac - 0.35)) * 0.25 : 0.0;
          tension = targetFrac > 0.001 && targetFrac < 0.15 ? Math.sin((targetFrac / 0.15) * Math.PI) * 0.5 : 0.0;
        } else {
          targetFrac = 1.0;
        }
      }

      this._applyCrystalFracturePose(rig, targetFrac, crackGlow, healFlash, dt, tension);
    }

    // 倾斜量角仪环慢速反向自转
    for (const ringGrp of ah.celestialRings) {
      if (ringGrp.userData?.ringPair) {
        const rs = this.studioTuning.ringSpeed;
        ringGrp.userData.ringPair[0].rotation.z += dt * 0.14 * rs;
        ringGrp.userData.ringPair[1].rotation.z -= dt * 0.20 * rs;
      } else {
        ringGrp.rotation.y += dt * 0.12;
      }
    }

    // 03 星官环形轨道旋转平滑追踪
    ah.orbitAngleOffset = lerp(ah.orbitAngleOffset, ah.orbitAngleTarget + (this.viewMode === 'detail' ? 0 : this.elapsed * 0.12), k);
    if (ah.orbitRingGroupTop) ah.orbitRingGroupTop.rotation.y = ah.orbitAngleOffset;
    if (ah.orbitRingGroupBottom) ah.orbitRingGroupBottom.rotation.y = ah.orbitAngleOffset;

    // 02 / 03 / 04 牌组在大厅态 ⇄ 进入态之间丝滑变形！
    const isDetail = this.viewMode === 'detail';
    for (const slots of [ah.cardSlotsTop, ah.cardSlotsBottom]) {
      for (const s of slots) {
        const tPos = (isDetail ? s.detailPos : s.lobbyPos).clone();
        const tRot = isDetail ? s.detailRot : s.lobbyRot;
        let tScale = isDetail ? s.detailScale : s.lobbyScale;

        // 呼吸波浪浮沉
        tPos.y += Math.sin(this.elapsed * 1.45 + s.slot * 0.65) * 0.055;

        // 悬停或抽中主牌微前突放大
        const isHov = this.hoveredTarget &&
          (((this.hoveredTarget.interactiveType || this.hoveredTarget.type) === 'heroCard' && this.hoveredTarget.fanSlot === s.slot) ||
           ((this.hoveredTarget.interactiveType || this.hoveredTarget.type) === 'orbitalCard' && this.hoveredTarget.cardIndex === s.cardIndex));
        if (isHov) { tPos.y += 0.16; tPos.z += 0.24; tScale *= 1.07; }
        s.hoverBlend = lerp(s.hoverBlend || 0, isHov ? 1.0 : 0.0, 1 - Math.exp(-10 * dt));
        s.tiltX = lerp(s.tiltX || 0, isHov ? -this.pointer.y * 0.14 : 0.0, 1 - Math.exp(-9 * dt));
        s.tiltY = lerp(s.tiltY || 0, isHov ? this.pointer.x * 0.16 : 0.0, 1 - Math.exp(-9 * dt));
        s.flipAngle = lerp(s.flipAngle || 0, s.flipTarget || 0, 1 - Math.exp(-8.5 * dt));
        if (s.artMaterial?.isShaderMaterial) {
          syncCardGlassUniforms(s.artMaterial, {
            hover: s.hoverBlend,
            mode: isDetail ? 1.0 : 0.0,
          });
        }

        if (s.spinBoost > 0.001) s.spinBoost *= Math.exp(-6.5 * dt);
        else s.spinBoost = 0;

        s.group.position.lerp(tPos, k);
        s.group.rotation.x = lerp(s.group.rotation.x, tRot.x + s.tiltX, k);
        s.group.rotation.y = lerp(s.group.rotation.y, tRot.y + s.spinBoost + s.flipAngle + s.tiltY, k);
        s.group.rotation.z = lerp(s.group.rotation.z, tRot.z, k);
        const curS = lerp(s.group.scale.x, Math.max(0.001, tScale), k);
        s.group.scale.setScalar(curS);
      }
    }
  }

  /**
   * 暗房逆光微距 → 博物馆调光台拉升 → 齿轮咬合 → 电影级后拉全景（一镜到底）
   */
  _updateZeroCutOpening(dt) {
    const op = this.openingState;
    if (!op.active) return;

    op.progress = Math.min(1, op.progress + dt / op.duration);
    const p = op.progress;

    // 1. 0.26 节点：机械齿轮轻脆咬合起转
    if (!op.gearEngaged && p >= 0.26) {
      op.gearEngaged = true;
      this.wheelImpulse = 1.65;
      this._playAudio('snapLock');
    }

    // 2. 0.16 → 0.78：博物馆暗房调光台平滑提亮（主灯拉升 + 轮廓逆光归衡）
    const dimP = clamp((p - 0.16) / 0.62, 0, 1);
    op.dimmer = dimP;
    this._applyOpeningDimmer(dimP);

    // 3. 0.54 节点：45° 羽化冷宣光域展开 + 左右杂志排版 HUD 错峰浮现
    if (!op.hudRevealed && p >= 0.54) {
      op.hudRevealed = true;
      document.body.dataset.opening = 'reveal';
      const ow = document.getElementById('opening-whisper');
      if (ow) { ow.classList.remove('show'); ow.classList.add('fadeout'); }
    }

    if (p >= 1) {
      op.active = false;
      op.dimmer = 1.0;
      this._applyOpeningDimmer(1.0);
      document.body.dataset.opening = 'done';
    }
  }

  /**
   * 驱动三大 GLSL 光学转场（方案 A 变焦移轴 / 方案 B 蓝宝石折射波 / 方案 C 45°光学裂隙）
   */
  _updateOpticalTransitions(dt) {
    const fx = this.opticalFx;
    const cs = this.channelShift;
    const bgLayer = document.getElementById('backdrop-layer');
    const bgWave = document.getElementById('optical-bg-wave');
    const splitPlane = document.querySelector('.split-light-plane');

    // === 方案 A：光学变焦移轴 + 边缘微色散（切频道）===
    if (cs.active) {
      cs.timer += dt;
      const p = clamp(cs.timer / cs.duration, 0, 1);
      const peak = Math.sin(Math.pow(p, 0.82) * Math.PI);
      fx.zoom = peak * 0.40;
      fx.chromatic = peak * 0.36;

      if (!cs.swapped && p >= 0.42) {
        cs.swapped = true;
        this._buildHeroForChannel(cs.pendingChannelId, false);
        this.activeHero.scaleBlend = 0.84;
        this.activeHero.scaleTarget = 1.0;
        this._playAudio('snapLock');
      }
      if (p >= 1) {
        cs.active = false;
        fx.zoom = 0;
        fx.chromatic = 0;
        this.activeHero.scaleTarget = 1.0;
      }
    } else {
      fx.zoom = lerp(fx.zoom, 0, 1 - Math.exp(-14 * dt));
      fx.chromatic = lerp(fx.chromatic, 0, 1 - Math.exp(-14 * dt));
    }

    // 同步背景微缩放呼吸（镜头变焦时星空与弧线同步呼吸）
    if (bgLayer) {
      if (fx.zoom > 0.004) {
        const sc = 1.0 + fx.zoom * 0.026;
        bgLayer.style.transform = `scale(${sc.toFixed(4)})`;
      } else if (bgLayer.style.transform) {
        bgLayer.style.transform = '';
      }
    }

    // === 方案 B：液态蓝宝石折射波纹（表⇄裏翻转 & 穿膜入画布）===
    if (fx.waveActive) {
      fx.waveProgress = Math.min(1, fx.waveProgress + dt / fx.waveDuration);
      const wp = fx.waveProgress;
      const easeW = 1 - Math.pow(1 - wp, 2.85);
      fx.waveRadius = 0.04 + easeW * 1.38;
      fx.waveStrength = Math.sin(Math.min(1, wp * 1.15) * Math.PI) * (1 - wp * 0.35);

      if (bgWave) {
        const rPct = (fx.waveRadius * 72).toFixed(1);
        const rIn = Math.max(0, fx.waveRadius * 72 - 12).toFixed(1);
        const rOut = (fx.waveRadius * 72 + 12).toFixed(1);
        const tint = this.realm === 'inner' ? '183, 212, 246' : '232, 202, 137';
        bgWave.style.opacity = (fx.waveStrength * 0.55).toFixed(3);
        bgWave.style.background = `radial-gradient(circle at 55% 49%, transparent ${rIn}%, rgba(${tint}, 0.28) ${rPct}%, transparent ${rOut}%)`;
      }

      if (wp >= 1) {
        fx.waveActive = false;
        fx.waveStrength = 0;
        if (bgWave) bgWave.style.opacity = '0';
      }
    }

    // === 方案 C：45° 光学裂隙扫屏（像素锁定大厅 45° 对角分界擦除）===
    if (fx.slitActive) {
      fx.slitProgress = Math.min(1, fx.slitProgress + dt / fx.slitDuration);
      const sp = fx.slitProgress;
      const easeS = easeInOutQuart(sp);
      fx.slitPos = fx.slitDir < 0 ? lerp(1.12, -0.14, easeS) : lerp(-0.14, 1.12, easeS);
      fx.slitStrength = Math.sin(sp * Math.PI) * 1.05;

      // 与 GLSL diag 方程精确同源：x_top = 1.49*s - 0.49, x_bot = 1.49*s
      if (splitPlane && document.body.dataset.view === 'lobby' && !document.body.dataset.bgmode) {
        const xTop = ((1.49 * fx.slitPos - 0.49) * 100).toFixed(2);
        const xBot = ((1.49 * fx.slitPos) * 100).toFixed(2);
        splitPlane.style.clipPath = `polygon(0% 0%, ${xTop}% 0%, ${xBot}% 100%, 0% 100%)`;
      }

      if (sp >= 1) {
        fx.slitActive = false;
        fx.slitStrength = 0;
        document.body.classList.remove('slit-wiping');
        if (splitPlane) splitPlane.style.clipPath = '';
      }
    }
  }

  _updateCameraAndTilt(dt) {
    if (this.portalState.active) {
      this.portalState.progress = Math.min(1, this.portalState.progress + dt / this.portalState.duration);
      const e = easeInOutQuart(this.portalState.progress);
      if (this.portalState.direction === 'in') {
        const plungePos = new THREE.Vector3(0, 1.5, 0.4);
        const plungeLook = new THREE.Vector3(0, 0.2, -3.0);
        this.camera.position.lerpVectors(this.portalState.startPos, plungePos, e);
        this.camLook.lerpVectors(this.portalState.startLook, plungeLook, e);
        this.camera.lookAt(this.camLook);
        if (this.portalState.progress >= 1) {
          this.portalState.active = false;
          this.portalState.direction = 'idle';
          this.options.onPortalComplete?.();
        }
      } else {
        this.camera.position.lerpVectors(this.portalState.startPos, this.camPosTarget, e);
        this.camLook.lerpVectors(this.portalState.startLook, this.camLookTarget, e);
        this.camera.lookAt(this.camLook);
        if (this.portalState.progress >= 1) {
          this.portalState.active = false;
          this.portalState.direction = 'idle';
        }
      }
      return;
    }

    const k = 1 - Math.exp(-4.8 * dt);
    // 180° 侧立翻转瞬间镜头自动后撤 2.8 单位，保证 10 直径表盘立起时完整入画绝不裁切！
    const flipPullback = this.flipState.active ? Math.sin(this.flipState.progress * Math.PI) * 2.8 : 0;

    if (this.studioTuning.freeOrbit && this.orbitControls) {
      this.orbitControls.update();
      this.camPos.copy(this.camera.position);
      this.camLook.copy(this.orbitControls.target);
      this.worldTiltRig.position.lerp(this.rigPosTarget, k);
      this.worldTiltRig.rotation.z = lerp(this.worldTiltRig.rotation.z, this.tiltZTarget + this.studioTuning.tiltZOffset, k);
      this.worldTiltRig.rotation.x = lerp(this.worldTiltRig.rotation.x, this.tiltXTarget, k);
      return;
    }

    // 一镜到底暗房微距 → 电影级后拉全景（丝滑弧线运镜 + FOV 打开 + 斜切入位）
    if (this.openingState.active) {
      const op = this.openingState;
      const moveP = clamp((op.progress - 0.22) / 0.78, 0, 1);
      const dolly = easeInOutQuart(moveP);
      const microSweep = Math.sin(op.progress * Math.PI) * 0.55;

      const lobbyCam = this.camPosTarget.clone();
      lobbyCam.z += this.studioTuning.camDistOffset + (this.narrowDistBoost || 0);
      lobbyCam.y += this.studioTuning.camYOffset;

      this.camPos.lerpVectors(op.macroPos, lobbyCam, dolly);
      this.camPos.x += microSweep * (1 - dolly * 0.85);
      this.camLook.lerpVectors(op.macroLook, this.camLookTarget, dolly);

      const openFov = lerp(op.macroFov, this.studioTuning.fov, dolly);
      if (Math.abs(this.camera.fov - openFov) > 0.02) {
        this.camera.fov = openFov;
        this.camera.updateProjectionMatrix();
      }
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      this.worldTiltRig.position.lerp(this.rigPosTarget, k);
      this.worldTiltRig.rotation.z = lerp(op.macroTiltZ, this.tiltZTarget + this.studioTuning.tiltZOffset, dolly);
      this.worldTiltRig.rotation.x = lerp(op.macroTiltX, this.tiltXTarget, dolly);
      return;
    }

    // 方案 A：切频道光学变焦呼吸 + 360° 阻尼自由拖拽球面环视
    const od = this.orbitDrag;
    const ok = 1 - Math.exp(-8.5 * dt);
    od.yaw = lerp(od.yaw, od.targetYaw, ok);
    od.pitch = lerp(od.pitch, od.targetPitch, ok);
    od.zoomOffset = lerp(od.zoomOffset || 0, od.targetZoomOffset || 0, ok);

    const zoomBreath = this.opticalFx.zoom;
    const desiredCam = this.camPosTarget.clone();
    desiredCam.z += flipPullback + this.studioTuning.camDistOffset + (this.narrowDistBoost || 0) + od.zoomOffset - zoomBreath * 0.85;
    desiredCam.x += this.pointerSmooth.x * 0.48;
    desiredCam.y += this.pointerSmooth.y * 0.30 + this.studioTuning.camYOffset;

    if (Math.abs(od.yaw) > 0.0005 || Math.abs(od.pitch) > 0.0005) {
      const off = this._orbitOffsetScratch.subVectors(desiredCam, this.camLookTarget);
      off.applyAxisAngle(this._orbitUpAxis, od.yaw);
      const right = this._orbitRightScratch.crossVectors(off, this._orbitUpAxis);
      if (right.lengthSq() > 1e-6) {
        right.normalize();
        const curPitch = Math.asin(clamp(off.y / Math.max(0.001, off.length()), -0.98, 0.98));
        const clampedDeltaPitch = clamp(curPitch + od.pitch, -1.08, 1.18) - curPitch;
        off.applyAxisAngle(right, clampedDeltaPitch);
      }
      desiredCam.copy(this.camLookTarget).add(off);
    }

    this.camPos.lerp(desiredCam, k);
    this.camLook.lerp(this.camLookTarget, k);
    this.camera.position.copy(this.camPos);

    const baseFov = this.channelId === '03' ? 34.0 : this.studioTuning.fov;
    const targetFov = baseFov + zoomBreath * 5.2;
    if (Math.abs(this.camera.fov - targetFov) > 0.02) {
      this.camera.fov = lerp(this.camera.fov, targetFov, 1 - Math.exp(-16 * dt));
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.camLook);

    this.worldTiltRig.position.lerp(this.rigPosTarget, k);
    this.worldTiltRig.rotation.z = lerp(this.worldTiltRig.rotation.z, this.tiltZTarget + this.studioTuning.tiltZOffset - this.pointerSmooth.x * 0.035, k);
    this.worldTiltRig.rotation.x = lerp(this.worldTiltRig.rotation.x, this.tiltXTarget - this.pointerSmooth.y * 0.04, k);
  }

  /* ========================================================================
   * 六、交互事件（滚轮翻页 + 3D 射线拾取 + Esc 回厅）
   * ====================================================================== */

  _bindEvents() {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown);
    document.addEventListener('visibilitychange', this._onVisibilityChange);
    dom.addEventListener('pointermove', this._onPointerMove);
    dom.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointerup', this._onPointerUp);
    window.addEventListener('pointercancel', this._onPointerUp);
    dom.addEventListener('dblclick', this._onDblClick);
    dom.addEventListener('wheel', this._onWheel, { passive: false });
  }

  _handleResize() {
    if (!this.renderer || !this.camera) return;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const aspect = w / h;
    this.narrowDistBoost = (aspect < 1.65 ? clamp((1.65 - aspect) * 1.9, 0, 1.15) : 0) + (w <= 1340 ? 0.42 : 0);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const dpr = this._computeDpr(w);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.astralEnv?.resize?.(w, h, dpr);
    if (this.astralBokeh?.material?.uniforms) {
      this.astralBokeh.material.uniforms.uDpr.value = dpr;
    }
    const rtW = Math.max(1, Math.floor(w * dpr));
    const rtH = Math.max(1, Math.floor(h * dpr));
    this.floatingShards?.resize?.(rtW, rtH);
    const cardSlotsResize = [...(this.activeHero?.cardSlotsTop || []), ...(this.activeHero?.cardSlotsBottom || [])];
    for (const cs of cardSlotsResize) {
      if (cs.artMaterial?.isShaderMaterial) {
        syncCardGlassUniforms(cs.artMaterial, { width: rtW, height: rtH });
      }
    }
    if (this.v4BgRT) {
      this.v4BgRT.setSize(rtW, rtH);
    }
    for (const rig of (this.crystalRigs || [])) {
      if (rig.isV4Crystal) rig.resize(rtW, rtH);
    }
    if (this.postRT && this.postMat) {
      this.postRT.setSize(rtW, rtH);
      this.postMat.uniforms.uResolution.value.set(rtW, rtH);
      this.hdrGlarePass?.resize?.(rtW, rtH);
      this.selectiveBloomPass?.resize?.(rtW, rtH);
      for (const rig of this.crystalRigs) {
        if (!rig.isV4Crystal) rig.opticsUniforms?.uResolution?.value?.set(rtW, rtH);
      }
    }
  }

  _getNDC(ev) {
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: ((ev.clientX - r.left) / Math.max(1, r.width)) * 2 - 1, y: -((ev.clientY - r.top) / Math.max(1, r.height)) * 2 + 1 };
  }

  _pick(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    const targets = [];
    if (this.dialNodes.tab_surface) targets.push(this.dialNodes.tab_surface);
    if (this.dialNodes.tab_inner) targets.push(this.dialNodes.tab_inner);
    targets.push(this.realm === 'inner' ? this.heroStageBottom : this.heroStageTop);

    const hits = this.raycaster.intersectObjects(targets, true);
    let hitVault = false;
    let hitQimen = -1;
    let hitArmPart = null;
    for (const h of hits) {
      const itype = h.object?.userData?.interactiveType;
      if (itype) {
        if (h.uv && itype === 'portalCanvas') {
          const fi = h.object.userData.triptychIndex ?? 1;
          if (fi === 1) this.portalMouseUv.copy(h.uv);
          for (const rig of this.activeHero.portalRigs || []) {
            const tf = rig.triptychFrames?.[fi];
            if (tf && tf.mouseUv) tf.mouseUv.copy(h.uv);
          }
        } else if (itype === 'vaultCube' && h.object.parent) {
          hitVault = true;
          this.activeHero.vaultHover.active = true;
          const localPt = h.object.parent.worldToLocal(h.point.clone());
          this.activeHero.vaultHover.localHit.copy(localPt);
          if (h.face) this.activeHero.vaultHover.localNormal.copy(h.face.normal).normalize();
        } else if (itype === 'qimenSector') {
          hitQimen = h.object.userData.gateIndex;
        } else if (itype === 'armillary') {
          hitArmPart = h.object.userData.armillaryPart || 'ring';
        }
        if (this.activeHero) {
          this.activeHero.qimenHoverGate = hitQimen;
          this.activeHero.armillaryHoverPart = hitArmPart;
        }
        return h.object.userData;
      }
    }
    if (!hitVault && this.activeHero?.vaultHover) {
      this.activeHero.vaultHover.active = false;
    }
    if (this.activeHero) {
      this.activeHero.qimenHoverGate = -1;
      this.activeHero.armillaryHoverPart = null;
    }
    return null;
  }

  _handlePointerMove(ev) {
    if (this.isPaused || !this.isReady) return;
    const ndc = this._getNDC(ev);
    this.pointer.set(ndc.x, ndc.y);

    // 频道 06 神光活画：鼠标按住画作左右拖动实时推滑切换下一幅名画！
    const pi = this.portalInteraction;
    if (pi.dragging && this.channelId === '06' && this.portalMode === 'torch') {
      const dx = ev.clientX - pi.dragStartX;
      pi.dragVelX = ev.clientX - pi.dragLastX;
      pi.dragLastX = ev.clientX;
      if (Math.abs(dx) > 8) pi.dragMoved = true;

      if (pi.dragMoved) {
        const spanPx = Math.max(240, Math.min(460, window.innerWidth * 0.34));
        const norm = clamp(dx / spanPx, -0.98, 0.98);
        const n = MASTERPIECE_GALLERY.length;
        // 向左拖(dx < 0)预览下一幅(+1)；向右拖(dx > 0)预览上一幅(-1)
        const desiredNext = norm <= 0 ? (pi.artIndex + 1) % n : (pi.artIndex - 1 + n) % n;
        if (desiredNext !== pi.nextArtIndex) {
          pi.nextArtIndex = desiredNext;
          this._syncPortalGalleryUniforms();
        }
        pi.slideOffset = norm;
        pi.slideTarget = norm;
      }
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    // 频道 02 十二辟卦：横向拖拽甩牌轮转 12 张卦牌
    const cd = this.activeHero?.cardDrag;
    if (cd?.active && this.channelId === '02') {
      const dx = ev.clientX - cd.startX;
      if (Math.abs(dx) > 8) cd.moved = true;
      if (cd.moved) {
        this.activeHero.cardFanShift = cd.startShift - dx / 135;
        const roundIdx = Math.round(this.activeHero.cardFanShift);
        if (roundIdx !== this.activeHero.cardFanTarget) {
          this.activeHero.cardFanTarget = roundIdx;
          this._syncBiguaFanCards(roundIdx);
          this._playAudio('dialTick', { speed: 1.15 });
        }
      }
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    // 频道 04 奇门罗盘：直接按住拖拽拨盘旋转 + 棘轮刻度音
    const cpd = this.activeHero?.compassDrag;
    if (cpd?.active && this.channelId === '04') {
      const dist = Math.hypot(ev.clientX - cpd.startX, ev.clientY - cpd.startY);
      if (dist > 6) cpd.moved = true;
      if (cpd.moved) {
        const cx = window.innerWidth * 0.5;
        const cy = window.innerHeight * 0.46;
        const ang = Math.atan2(-(ev.clientY - cy), ev.clientX - cx);
        let dAng = ang - cpd.lastAngle;
        if (dAng > Math.PI) dAng -= TWO_PI;
        if (dAng < -Math.PI) dAng += TWO_PI;
        cpd.lastAngle = ang;
        this.activeHero.qimenNeedleAngle += dAng;
        this.activeHero.qimenNeedleTarget = this.activeHero.qimenNeedleAngle;
        this.activeHero.qimenNeedleVel = 0;
        const degNow = (((-this.activeHero.qimenNeedleAngle / DEG2RAD) % 360) + 360) % 360;
        const nearGate = Math.round(degNow / 45) % 8;
        if (nearGate !== cpd.lastGateIdx) {
          cpd.lastGateIdx = nearGate;
          this._playAudio('dialTick', { speed: 1.25 });
        }
      }
      this.renderer.domElement.style.cursor = 'grabbing';
      return;
    }

    // 频道 05 浑天星历：横向拖拽推演太阳黄经与月相
    const ad = this.activeHero?.armillaryDrag;
    if (ad?.active && this.channelId === '05') {
      const dx = ev.clientX - ad.lastX;
      ad.lastX = ev.clientX;
      if (Math.abs(ev.clientX - ad.startX) > 6) ad.moved = true;
      if (ad.moved) {
        this.activeHero.ephemerisIsLive = false;
        const cur = this.activeHero.ephemerisSunTargetDeg ?? 266;
        const next = ((cur + dx * 0.65) % 360 + 360) % 360;
        this.activeHero.ephemerisSunTargetDeg = next;
        this.activeHero.ephemerisTargetAngle = -next * DEG2RAD;
        const termIdx = Math.floor(next / 15);
        if (termIdx !== ad.lastTermIdx) {
          ad.lastTermIdx = termIdx;
          this._playAudio('dialTick', { speed: 1.1 });
          this.options.onEphemerisSync?.({ mode: 'scrub', sunLonDeg: next });
        }
      }
      this.renderer.domElement.style.cursor = 'ew-resize';
      return;
    }

    // 360° 自由拖拽环视（>= 5.5px 进入球面环绕；< 5.5px 松手视为点击）
    const od = this.orbitDrag;
    if (od.active) {
      const dx = ev.clientX - od.lastX;
      const dy = ev.clientY - od.lastY;
      od.lastX = ev.clientX;
      od.lastY = ev.clientY;
      od.movedPx += Math.hypot(dx, dy);
      if (od.movedPx >= 5.5) {
        od.targetYaw -= dx * 0.0072;
        od.targetPitch = clamp(od.targetPitch + dy * 0.0058, -0.78, 0.92);
        this.renderer.domElement.style.cursor = 'grabbing';
      }
      return;
    }

    this.hoveredTarget = this._pick(ndc);
    const ht = this.hoveredTarget?.interactiveType || this.hoveredTarget?.type;
    if (ht === 'portalCanvas' && this.portalMode === 'torch') {
      this.renderer.domElement.style.cursor = 'grab';
    } else {
      this.renderer.domElement.style.cursor = this.hoveredTarget ? 'pointer' : 'grab';
    }
  }

  _handlePointerDown(ev) {
    if (this.isPaused || !this.isReady || ev.button !== 0) return;
    if (this.studioTuning.freeOrbit) return;
    const picked = this._pick(this._getNDC(ev));
    const pType = picked?.interactiveType || picked?.type;

    // 频道 06 神光活画画框内仍优先保留「按住左右拖切换名画」
    if (pType === 'portalCanvas' || pType === 'portalGate') {
      const pi = this.portalInteraction;
      const fi = picked?.triptychIndex ?? 1;
      if (this.portalMode === 'torch' && pi.slideCommitDir === 0) {
        pi.dragging = true;
        pi.dragMoved = false;
        pi.dragFrameIndex = fi;
        pi.dragStartX = ev.clientX;
        pi.dragStartY = ev.clientY;
        pi.dragLastX  = ev.clientX;
        pi.dragVelX   = 0;
        pi.pointerId  = ev.pointerId;
        try { this.renderer.domElement.setPointerCapture?.(ev.pointerId); } catch (_) {}
        this.renderer.domElement.style.cursor = 'grabbing';
      } else if (this.portalMode === 'stencil') {
        this.sealPulse = 1.0;
        this._playAudio('dialTick', { speed: 1.25 });
      }
      return;
    }

    // 频道 02 十二辟卦牌阵拖拽/翻牌
    if (pType === 'heroCard' && this.channelId === '02') {
      const cd = this.activeHero.cardDrag;
      cd.active = true; cd.pointerId = ev.pointerId; cd.startX = ev.clientX; cd.lastX = ev.clientX;
      cd.moved = false; cd.startShift = this.activeHero.cardFanShift; cd.picked = picked;
      try { this.renderer.domElement.setPointerCapture?.(ev.pointerId); } catch (_) {}
      return;
    }
    // 频道 04 奇门罗盘拖拽拨盘
    if (pType === 'qimenSector' && this.channelId === '04') {
      const cpd = this.activeHero.compassDrag;
      const cx = window.innerWidth * 0.5, cy = window.innerHeight * 0.46;
      cpd.active = true; cpd.pointerId = ev.pointerId; cpd.startX = ev.clientX; cpd.startY = ev.clientY;
      cpd.lastAngle = Math.atan2(-(ev.clientY - cy), ev.clientX - cx);
      cpd.moved = false; cpd.lastGateIdx = this.activeHero.qimenGateIndex; cpd.picked = picked;
      try { this.renderer.domElement.setPointerCapture?.(ev.pointerId); } catch (_) {}
      return;
    }
    // 频道 05 浑天仪拖拽推演节气
    if (pType === 'armillary' && this.channelId === '05') {
      const ad = this.activeHero.armillaryDrag;
      ad.active = true; ad.pointerId = ev.pointerId; ad.startX = ev.clientX; ad.lastX = ev.clientX;
      ad.moved = false; ad.lastTermIdx = Math.floor((this.activeHero.ephemerisSunCurrentDeg ?? 0) / 15);
      ad.picked = picked;
      try { this.renderer.domElement.setPointerCapture?.(ev.pointerId); } catch (_) {}
      return;
    }

    const od = this.orbitDrag;
    od.active = true;
    od.pointerId = ev.pointerId;
    od.startX = ev.clientX;
    od.startY = ev.clientY;
    od.lastX = ev.clientX;
    od.lastY = ev.clientY;
    od.movedPx = 0;
    od.pendingPicked = picked || null;
    try { this.renderer.domElement.setPointerCapture?.(ev.pointerId); } catch (_) {}
  }

  _triggerPickedClick(picked) {
    if (!picked) return;
    const pType = picked.interactiveType || picked.type;
    if (pType === 'flipTab') {
      this.toggleRealm();
      return;
    }
    if (pType === 'seal' || pType === 'crystal') {
      this.sealPulse = 1.0;
      const v4 = this.getActiveV4CrystalRig();
      if (v4 && this.channelId === '01') {
        this.toggleCrystalFracture();
        return;
      }
      this._playAudio(picked.realmSide === 'inner' ? 'sealGhost' : 'sealDragon');
      if (this.viewMode === 'lobby') this.enterDetail();
      return;
    }
    if (pType === 'armillary') {
      if (picked.armillaryPart === 'globe') {
        const live = computeLiveAstronomy(new Date());
        this.activeHero.armillaryPulse = 1.0;
        this.activeHero.ephemerisSunTargetDeg = live.sunLonDeg;
        this.activeHero.ephemerisTargetAngle = null;
        this.activeHero.ephemerisIsLive = true;
        this._playAudio('snapLock');
        this.options.onEphemerisSync?.({ mode: 'live', sunLonDeg: live.sunLonDeg, termName: live.termName });
        return;
      }
      this._playAudio('dialTick', { speed: 1.5 });
      if (this.viewMode === 'lobby') this.enterDetail();
      else this.triggerChannelAction();
      return;
    }
    if (pType === 'vaultCube') {
      this.triggerChannelAction();
      return;
    }
    if (pType === 'qimenSector') {
      this.selectQimenGate(picked.gateIndex, true);
      return;
    }
    if (pType === 'heroCard' || pType === 'orbitalCard') {
      if (this.channelId === '02' && picked.fanSlot !== undefined) {
        const slots = this.realm === 'inner' ? this.activeHero.cardSlotsBottom : this.activeHero.cardSlotsTop;
        const slotObj = slots[picked.fanSlot];
        if (picked.fanSlot === 2 && slotObj) {
          slotObj.flipTarget = slotObj.flipTarget > 0.5 ? 0.0 : Math.PI;
          this._playAudio('oracleDraw', { realm: this.realm });
          return;
        }
      }
      if (this.viewMode === 'lobby') {
        this.enterDetail();
      } else {
        const ch = CHANNELS.find((c) => c.id === this.channelId);
        const deckId = ch?.deckId || 'deck_bigua';
        const cards = ORACLE_DECKS[deckId]?.cards || [];
        const card = cards[picked.cardIndex] || cards[0];
        this._playAudio('click');
        if (pType === 'orbitalCard') {
          this.activeHero.orbitAngleTarget = -(picked.cardIndex / DECK_SLOT_COUNT) * TWO_PI;
        }
        this.options.onCardSelect?.({ deckId, realm: this.realm, slotIndex: picked.cardIndex, raw: card, source: 'click' });
      }
    }
  }

  _handlePointerUp() {
    const cd = this.activeHero?.cardDrag;
    if (cd?.active) {
      cd.active = false;
      try { if (cd.pointerId !== null) this.renderer.domElement.releasePointerCapture?.(cd.pointerId); } catch (_) {}
      cd.pointerId = null;
      if (cd.moved) {
        this._syncBiguaFanCards(Math.round(this.activeHero.cardFanShift));
        this._playAudio('snapLock');
        const centerSlots = this.realm === 'inner' ? this.activeHero.cardSlotsBottom : this.activeHero.cardSlotsTop;
        const cSlot = centerSlots[2];
        if (cSlot) {
          const card = ORACLE_DECKS.deck_bigua.cards[cSlot.cardIndex];
          this.options.onCardSelect?.({ deckId: 'deck_bigua', stageRole: 'aura', realm: this.realm, slotIndex: cSlot.cardIndex, raw: card });
        }
      } else if (cd.picked) {
        this._triggerPickedClick(cd.picked);
      }
      cd.picked = null;
      this.renderer.domElement.style.cursor = this.hoveredTarget ? 'pointer' : 'grab';
      return;
    }

    const cpd = this.activeHero?.compassDrag;
    if (cpd?.active) {
      cpd.active = false;
      try { if (cpd.pointerId !== null) this.renderer.domElement.releasePointerCapture?.(cpd.pointerId); } catch (_) {}
      cpd.pointerId = null;
      if (cpd.moved) {
        const curDeg = (((-this.activeHero.qimenNeedleAngle / DEG2RAD) % 360) + 360) % 360;
        const gates = ORACLE_DECKS.deck_qimen.cards.slice(0, 8);
        let bestIdx = 0, bestDist = 999;
        gates.forEach((g, idx) => {
          const a = ((g.meta?.azimuthDeg ?? 0) + 360) % 360;
          const d = Math.min(Math.abs(curDeg - a), 360 - Math.abs(curDeg - a));
          if (d < bestDist) { bestDist = d; bestIdx = idx; }
        });
        this.selectQimenGate(bestIdx, true);
      } else if (cpd.picked) {
        this._triggerPickedClick(cpd.picked);
      }
      cpd.picked = null;
      this.renderer.domElement.style.cursor = this.hoveredTarget ? 'pointer' : 'grab';
      return;
    }

    const ad = this.activeHero?.armillaryDrag;
    if (ad?.active) {
      ad.active = false;
      try { if (ad.pointerId !== null) this.renderer.domElement.releasePointerCapture?.(ad.pointerId); } catch (_) {}
      ad.pointerId = null;
      if (!ad.moved && ad.picked) {
        this._triggerPickedClick(ad.picked);
      }
      ad.picked = null;
      this.renderer.domElement.style.cursor = this.hoveredTarget ? 'pointer' : 'grab';
      return;
    }

    const od = this.orbitDrag;
    if (od.active) {
      const wasClick = od.movedPx < 5.5;
      const pending = od.pendingPicked;
      od.active = false;
      od.pendingPicked = null;
      if (od.pointerId !== null && od.pointerId !== undefined) {
        try { this.renderer.domElement.releasePointerCapture?.(od.pointerId); } catch (_) {}
        od.pointerId = null;
      }
      this.renderer.domElement.style.cursor = this.hoveredTarget ? 'pointer' : 'grab';
      if (wasClick && pending) {
        this._triggerPickedClick(pending);
      }
    }
    const pi = this.portalInteraction;
    if (pi.dragging) {
      pi.dragging = false;
      if (pi.pointerId !== undefined) {
        try { this.renderer.domElement.releasePointerCapture?.(pi.pointerId); } catch (_) {}
        pi.pointerId = undefined;
      }
      if (pi.dragMoved) {
        // 拖过 18% 画幅或快滑惯性即磁吸切换至下一幅/上一幅名画！
        const commitNext = (pi.slideOffset < -0.18 || (pi.slideOffset < -0.05 && pi.dragVelX < -7));
        const commitPrev = (pi.slideOffset >  0.18 || (pi.slideOffset >  0.05 && pi.dragVelX >  7));
        if (commitNext) {
          pi.slideCommitDir = 1;
          pi.slideTarget = -1.0;
          this._playAudio('oracleDraw', { realm: this.realm });
        } else if (commitPrev) {
          pi.slideCommitDir = -1;
          pi.slideTarget = 1.0;
          this._playAudio('oracleDraw', { realm: this.realm });
        } else {
          pi.slideCommitDir = 0;
          pi.slideTarget = 0.0;
          this._playAudio('snapLock');
        }
      } else if (this.portalMode === 'torch') {
        const fi = pi.dragFrameIndex ?? 1;
        clearTimeout(this._portalClickTimer);
        this._portalClickTimer = setTimeout(() => {
          pi.frameStages[fi] = (pi.frameStages[fi] + 1) % 3;
          /* 手动点击的那一幅保留用户选择 20 秒，不被随机调度立刻覆盖 */
          pi.manualStageFrame = fi;
          pi.manualStageUntil = this.elapsed + 20;
          if (fi === 1) pi.torchStage = pi.frameStages[1];
          this._playAudio('click');
          this.options.onPortalModeState?.({
            mode: 'torch',
            torchStage: pi.torchStage,
            artIndex: pi.artIndex,
            artSource: pi.artSources[pi.artIndex],
            formationIndex: pi.formationIndex,
            pausedByHover: pi.pausedByHover,
            manualPaused: pi.manualPaused,
            hoveredFrameIndex: pi.hoveredFrameIndex,
          });
        }, 220);
      }
      pi.dragMoved = false;
      this.renderer.domElement.style.cursor = 'grab';
    }
  }

  _handleDblClick(ev) {
    clearTimeout(this._portalClickTimer);
    if (this.isPaused || !this.isReady) return;
    if (this.channelId === '03') {
      this.triggerVaultBurst();
      return;
    }
    if (this.channelId === '06') {
      const picked = this._pick(this._getNDC(ev));
      if (picked && (picked.interactiveType === 'portalCanvas' || picked.interactiveType === 'portalGate')) {
        this.enterPortal();
        return;
      }
    }
    this.resetOrbitView(false);
    this._playAudio('snapLock');
  }

  _handleWheel(ev) {
    if (this.isPaused || !this.isReady || this.studioTuning.freeOrbit) return;
    // 右侧档位区域滚轮切频道由 hud-controller 处理；其余任意画布位置滚轮平滑缩放 3D 镜头！
    if (ev.target && ev.target.closest && ev.target.closest('#right-rail')) return;
    if (ev.cancelable) ev.preventDefault();

    this.wheelImpulse = clamp(this.wheelImpulse + clamp(ev.deltaY * 0.0022, -0.5, 0.5), -2.2, 2.2);
    const now = performance.now();
    if (now - this._lastWheelTickAudio > 120) {
      this._lastWheelTickAudio = now;
      this._playAudio('dialTick', { speed: clamp(0.85 + Math.abs(this.wheelImpulse) * 0.3, 0.75, 1.8) });
    }
    if (this.orbitDrag) {
      const dz = clamp(ev.deltaY, -180, 180) * 0.0085;
      this.orbitDrag.targetZoomOffset = clamp((this.orbitDrag.targetZoomOffset || 0) + dz, -5.2, 5.8);
    }
  }

  _handleKeyDown(ev) {
    if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
    if (this.channelId === '01' && this.getActiveV4CrystalRig()) {
      if (ev.code === 'Space') {
        ev.preventDefault();
        this.toggleCrystalFracture();
        return;
      }
      if (ev.code === 'KeyR' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        ev.preventDefault();
        this.triggerCrystalRestore();
        return;
      }
    }
    if (ev.key === 'Escape' && this.viewMode === 'detail' && !document.body.classList.contains('drawer-open')) this.exitDetail();
    else if (ev.key === 'Enter' && this.viewMode === 'lobby') this.enterDetail();
    else if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') { if (this.viewMode === 'lobby') this.stepChannel(1); }
    else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') { if (this.viewMode === 'lobby') this.stepChannel(-1); }
  }

  _handleVisibilityChange() {
    if (document.hidden) this._pauseInternal();
    else if (!this._manualPaused) this._resumeInternal();
  }

  _playAudio(name, opts) {
    if (!this.audioEnabled || typeof window === 'undefined' || !window.SncAudio) return;
    try { window.SncAudio.play(name, opts); } catch (_) {}
  }

  _reportProgress(r, label) { this.options.onProgress?.(clamp(r, 0, 1), label); }

  setAudioEnabled(en) {
    this.audioEnabled = Boolean(en);
    window.SncAudio?.setEnabled?.(this.audioEnabled);
  }

  pause() { this._manualPaused = true; this._pauseInternal(); }
  _pauseInternal() { this.isPaused = true; if (this._rafId !== null) { cancelAnimationFrame(this._rafId); this._rafId = null; } }
  resume() { this._manualPaused = false; if (!document.hidden) this._resumeInternal(); }
  _resumeInternal() { if (this.isDisposed || !this.isReady) return; this.isPaused = false; this.clock.getDelta(); this._startLoop(); }

  setPerformanceMode(en) {
    const next = Boolean(en);
    if (next === this.performanceMode) return;
    this.performanceMode = next;
    const w = Math.max(1, this.container.clientWidth || window.innerWidth);
    this.renderer?.setPixelRatio(this._computeDpr(w));
    this._handleResize();
  }

  getStatus() {
    const deg = (((this.dialAzimuth * 180) / Math.PI) % 360 + 360) % 360;
    const v4 = this.getActiveV4CrystalRig?.();
    return {
      backend: this.backend,
      realm: this.realm,
      channelId: this.channelId,
      viewMode: this.viewMode,
      paused: this.isPaused,
      dialAzimuthDeg: deg,
      knobFallback: { ...this.knobFallbackStatus },
      v4Crystal: v4 ? {
        active: true,
        kind: v4.kind,
        simState: v4.simState,
        shardCount: v4.shardCount,
        dustCount: v4.dustCount,
        cleavageCount: v4.cleavageCount,
        inclusionCount: v4.inclusionCount,
      } : null,
    };
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this._pauseInternal();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._onKeyDown);
    document.removeEventListener('visibilitychange', this._onVisibilityChange);
    window.removeEventListener('pointerup', this._onPointerUp);
    window.removeEventListener('pointercancel', this._onPointerUp);
    if (this.renderer?.domElement) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointermove', this._onPointerMove);
      dom.removeEventListener('pointerdown', this._onPointerDown);
      dom.removeEventListener('dblclick', this._onDblClick);
      dom.removeEventListener('wheel', this._onWheel);
    }
    this._clearActiveHero();
    if (this._batchedDialGeos?.length) {
      for (const g of this._batchedDialGeos) {
        try { g?.dispose?.(); } catch (_) {}
      }
      this._batchedDialGeos = [];
    }
    this.astralEnv?.dispose?.();
    if (this._ambientDustTex) {
      this._ambientDustTex.dispose?.();
      this._ambientDustTex = null;
    }
    if (this.astralBokeh) {
      this.astralBokeh.geometry?.dispose?.();
      this.astralBokeh.material?.dispose?.();
      this.scene?.remove?.(this.astralBokeh);
      this.astralBokeh = null;
    }
    this.hdrGlarePass?.dispose?.();
    this.selectiveBloomPass?.dispose?.();
    this.selectiveBloomPass = null;
    this.floatingShards?.dispose?.();
    this.floatingShards = null;
    this._obsidianVaultAtlas?.dispose?.();
    this._vaultStudioEnvMap?.dispose?.();
    disposeTextureBundle(this.dialTexturesBundle);
    Object.values(this.deckTextureCache).forEach(disposeTextureBundle);
    this.proceduralTextures.forEach((t) => t?.dispose?.());
    this.envMaps.surface?.dispose?.();
    this.envMaps.inner?.dispose?.();
    this.pmremGenerator?.dispose?.();
    this.postRT?.dispose?.();
    this.postMat?.dispose?.();
    this.v4BgRT?.dispose?.();
    this.v4BgRT = null;
    this.v4CrystalEnvs?.fluorite?.dispose?.();
    this.v4CrystalEnvs?.crimson?.dispose?.();
    this.v4CrystalAssets?.fluorite?.dispose?.();
    this.v4CrystalAssets?.crimson?.dispose?.();
    Object.values(this.materials).forEach((m) => m?.dispose?.());
    this.renderer?.dispose?.();
  }
}

export {
  CHANNELS,
  SHICHEN_LIGHTING,
  MASTERPIECE_GALLERY,
  CRYSTAL_MATERIAL_PROFILES,
  computeLiveAstronomy,
  TiangongEngine
};
export default TiangongEngine;
