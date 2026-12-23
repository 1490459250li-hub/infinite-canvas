// 无限画布 · 多语言检查器（方案 B：语义 key + 模板）
// 用法：
//   node tools/i18n-check.mjs            # 结构检查（zh-CN / en-US 覆盖 + 占位符一致 + data-i18n 键存在）
//   node tools/i18n-check.mjs --strict   # 同上，发现结构错误时退出码 1
//   node tools/i18n-check.mjs --debt     # 额外输出「词典/模板外仍硬编码中文」的存量清单（不失败）
//   node tools/i18n-check.mjs --json     # 机器可读
//
// 路径跟随脚本自身：开发目录 repo/tools/ → 源码在 ../proto；归档目录 tools/ 旁就是 proto。
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = fs.existsSync(path.join(HERE, '..', 'canvas.src.html'))
  ? path.resolve(HERE, '..')
  : path.resolve(HERE, '..', 'proto');
const PROTO = ROOT;
const CANVAS = fs.existsSync(path.join(PROTO, 'canvas.src.html')) ? path.join(PROTO, 'canvas.src.html') : path.join(ROOT, 'canvas.src.html');
const DICT_DIR = path.join(PROTO, 'home', 'shared', 'ui', 'i18n');
const LOCS = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'fr-FR', 'de-DE', 'es-ES'];
const argv = new Set(process.argv.slice(2));
const STRICT = argv.has('--strict');
const DEBT = argv.has('--debt');
const JSONOUT = argv.has('--json');

function loadDict(loc) {
  const fp = path.join(DICT_DIR, 'canvas.' + loc + '.js');
  if (!fs.existsSync(fp)) return null;
  const ctx = { window: {} };
  ctx.globalThis = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(fp, 'utf8'), ctx);
  return (ctx.window.SNC_CANVAS_I18N || {})[loc] || {};
}

const dicts = {};
for (const loc of LOCS) dicts[loc] = loadDict(loc);
const errors = [];
const warnings = [];
for (const loc of LOCS) if (!dicts[loc]) errors.push('缺少词典文件：canvas.' + loc + '.js');

const zh = dicts['zh-CN'] || {};
const en = dicts['en-US'] || {};
const zhKeys = new Set(Object.keys(zh));
const enKeys = new Set(Object.keys(en));

/* 1) 画布源码里引用到的 key（data-i18n* 属性 + T("literal", …)） */
function readCanvas() { try { return fs.readFileSync(CANVAS, 'utf8'); } catch { return ''; } }
const src = readCanvas();
const usedKeys = new Set();
const usedKeysFallback = new Set();
for (const m of src.matchAll(/data-i18n(?:-[a-z]+)?="([a-zA-Z0-9_.-]+)"/g)) usedKeys.add(m[1]);
for (const m of src.matchAll(/\bT\(\s*"([^"]+)"(\s*,)?/g)) { if (!m[1].endsWith('.')) { if (m[2]) usedKeysFallback.add(m[1]); else usedKeys.add(m[1]); } }
for (const m of src.matchAll(/\bT\(\s*'([^']+)'(\s*,)?/g)) { if (!m[1].endsWith('.')) { if (m[2]) usedKeysFallback.add(m[1]); else usedKeys.add(m[1]); } }
const keyMissingZh = [...usedKeys].filter(k => !zhKeys.has(k) && !enKeys.has(k));
const keyMissingEn = [...usedKeys].filter(k => !enKeys.has(k) && !zhKeys.has(k));
if (keyMissingZh.length) errors.push('源码引用的 key 在 zh-CN / en-US 词典里都不存在：' + keyMissingZh.slice(0, 20).join(', '));
if (keyMissingEn.length) errors.push('源码引用的 key 在 en-US 词典里不存在（zh-CN 也没有）：' + keyMissingEn.slice(0, 20).join(', '));

/* 2) en-US 缺失（相对 zh-CN）——仅报 warning（toast 原文是 zh 的回退源） */
const enMissing = [...zhKeys].filter(k => !enKeys.has(k) && !k.startsWith('t:'));
// zh-CN 缺失（相对 en）——t: 整句 toast 表是历史设计：zh-CN 直接显示原文，不设键
const zhMissing = [...enKeys].filter(k => !zhKeys.has(k) && !k.startsWith('t:'));
if (enMissing.length) warnings.push('en-US 少于 zh-CN 的键（' + enMissing.length + '）：' + enMissing.slice(0, 12).join(', '));

/* 3) 各语种缺失情况 + 占位符一致性 */
const missingByLoc = {};
const placeholderIssues = [];
const phRe = /\{([a-zA-Z0-9_]+)\}/g;
for (const loc of LOCS) {
  if (!dicts[loc]) continue;
  if (loc === 'zh-CN' || loc === 'en-US') continue;
  const d = dicts[loc];
  const miss = [...zhKeys, ...enKeys].filter((k, i, a) => a.indexOf(k) === i)
    .filter(k => !k.startsWith('t:') && d[k] == null);
  missingByLoc[loc] = miss;
}
for (const loc of LOCS) {
  const d = dicts[loc]; if (!d) continue;
  for (const k of Object.keys(d)) {
    const ref = zh[k] != null ? zh[k] : en[k];
    if (ref == null) continue;
    const a = (ref.match(phRe) || []).sort().join(',');
    const b = (d[k].match(phRe) || []).sort().join(',');
    if (a !== b) placeholderIssues.push({ loc, key: k, expected: a, got: b });
  }
}
if (placeholderIssues.length) errors.push('占位符不一致（' + placeholderIssues.length + '）：' + placeholderIssues.slice(0, 10).map(x => x.loc + ':' + x.key).join(', '));

/* 3.5) 首页（星穹 / 天工）词典与模板检查：home.<locale>.js + data-i18n* + H('key') */
const HOME_LOCS = ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'fr-FR', 'de-DE', 'es-ES'];
const homeDicts = {};
for (const loc of HOME_LOCS) {
  const fp = path.join(DICT_DIR, 'home.' + loc + '.js');
  if (!fs.existsSync(fp)) { homeDicts[loc] = null; continue; }
  const ctx = { window: {} }; ctx.globalThis = ctx.window; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(fp, 'utf8'), ctx);
  homeDicts[loc] = (ctx.window.SNC_HOME_UI_I18N || {})[loc] || {};
}
const homeReport = { dicts: {}, usedKeys: 0, missing: [], twMissing: 0, errors: [], debt: null };
for (const loc of HOME_LOCS) {
  homeReport.dicts[loc] = homeDicts[loc] ? Object.keys(homeDicts[loc]).length : 'MISSING';
  if (!homeDicts[loc]) errors.push('缺少首页词典：home.' + loc + '.js');
}
{
  const homeKeys = new Set();
  const homePrefixes = new Set();
  for (const rel of ['index.html', 'tiangong/index.html']) {
    const fp = path.join(PROTO, 'home', rel);
    if (!fs.existsSync(fp)) continue;
    const t = fs.readFileSync(fp, 'utf8');
    for (const m of t.matchAll(/data-i18n(?:-(?:title|aria|ph))?="([^"]+)"/g)) homeKeys.add(m[1]);
  }
  const hjs = path.join(PROTO, 'home', 'shared', 'home-i18n.js');
  if (fs.existsSync(hjs)) {
    const t = fs.readFileSync(hjs, 'utf8');
    for (const m of t.matchAll(/\bH\(\s*['"]([a-zA-Z0-9_.-]+)['"]\s*\+/g)) homePrefixes.add(m[1]);
    for (const m of t.matchAll(/\bH\(\s*['"]([a-zA-Z0-9_.-]+)['"]\s*[,)]/g)) homeKeys.add(m[1]);
  }
  /* 动态 key 前缀（H('xx.' + k)）：要求词典里至少存在一个以该前缀开头的 key */
  const prefixMissing = [...homePrefixes].filter(p => !Object.keys(homeDicts['zh-CN'] || {}).some(k => k.startsWith(p)));
  if (prefixMissing.length) errors.push('首页动态 key 前缀在词典中没有任何词条：' + prefixMissing.join(', '));
  homeReport.dynamicPrefixes = [...homePrefixes];
  homeReport.usedKeys = homeKeys.size;
  const hz = homeDicts['zh-CN'] || {}, he = homeDicts['en-US'] || {}, htw = homeDicts['zh-TW'] || {};
  homeReport.missing = [...homeKeys].filter(k => hz[k] == null || he[k] == null);
  for (const loc of HOME_LOCS) { const dl = homeDicts[loc] || {}; const missL = Object.keys(hz).filter(k => dl[k] == null); if (missL.length) warnings.push('首页词典 ' + loc + ' 缺 ' + missL.length + ' 键：' + missL.slice(0, 8).join(', ')); }
  homeReport.twMissing = [...homeKeys].filter(k => htw[k] == null).length;
  if (homeReport.missing.length) errors.push('首页模板/H() 引用的 key 在 zh-CN/en-US 词典缺失（' + homeReport.missing.length + '）：' + homeReport.missing.slice(0, 12).join(', '));
  // 首页残余硬编码：home-i18n.js 中词典调用的中文字面量（不含注释）
  const debtLines = [];
  if (fs.existsSync(hjs)) {
    fs.readFileSync(hjs, 'utf8').split(/\r?\n/).forEach((line, i) => {
      const t = line.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (/i18n-exempt/.test(line)) return;
      const re = /(['"])((?:(?!\1).)*?[\u4e00-\u9fff](?:(?!\1).)*?)\1/g; let m;
      while ((m = re.exec(line))) { const v = m[2].trim(); if (v.length >= 2) debtLines.push({ line: i + 1, text: v.slice(0, 60) }); }
    });
  }
  homeReport.debt = debtLines.length ? debtLines : null;
}

/* 4) 存量化债：词典外仍硬编码的中文字符串字面量（只做统计，不判失败） */
let debt = null;
if (DEBT) {
  const lines = src.split(/\r?\n/);
  const items = [];
  const re = /(['"])((?:(?!\1).)*?[\u4e00-\u9fff](?:(?!\1).)*?)\1/g;
  lines.forEach((line, i) => {
    const t = line.trim();
    if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
    if (/i18n-exempt/.test(line)) return;
    re.lastIndex = 0; let m;
    while ((m = re.exec(line))) {
      const v = m[2].trim(); if (v.length < 2) continue;
      // 跳过纯提示词/指令类长中文（>48 字）——记入提示词类
      items.push({ line: i + 1, text: v.slice(0, 70), len: v.length });
    }
  });
  const promptLike = items.filter(x => x.len >= 48);
  const uiLike = items.filter(x => x.len < 48);
  // 按 2000 行分段汇总
  const buckets = {};
  for (const x of uiLike) { const b = Math.floor((x.line - 1) / 2000) * 2000; buckets[b] = (buckets[b] || 0) + 1; }
  debt = { total: items.length, uiLike: uiLike.length, promptLike: promptLike.length, buckets, sample: uiLike.slice(0, 25) };
}

/* 5) 输出 */
const report = {
  checkedCanvas: path.relative(ROOT, CANVAS),
  locales: LOCS.map(l => l + ':' + (dicts[l] ? Object.keys(dicts[l]).length : 'MISSING')).join(' '),
  usedKeys: usedKeys.size,
  missingByLocale: Object.fromEntries(Object.entries(missingByLoc).map(([k, v]) => [k, v.length])),
  home: homeReport,
  errors, warnings,
  debt
};
if (JSONOUT) {
  console.log(JSON.stringify(report, null, 1));
} else {
  console.log('== i18n-check · ' + report.checkedCanvas);
  console.log('词典键数：' + report.locales);
  console.log('源码引用 key：' + report.usedKeys + '；各语种缺键（不含 t: toast 表）：' +
    Object.entries(report.missingByLocale).map(([k, v]) => k + '=' + v).join(' '));
  console.log('首页词典：' + Object.entries(homeReport.dicts).map(([k, v]) => k + ':' + v).join(' ') +
    '；模板/H() 引用 ' + homeReport.usedKeys + ' 键；zh-TW 缺 ' + homeReport.twMissing +
    '；home-i18n.js 残余中文字面量 ' + (homeReport.debt ? homeReport.debt.length : 0));
  if (warnings.length) { console.log('WARN:'); warnings.forEach(w => console.log('  - ' + w)); }
  if (errors.length) { console.log('ERROR:'); errors.forEach(e => console.log('  - ' + e)); }
  if (debt) {
    console.log('存量硬编码中文：总 ' + debt.total + '（界面短串 ' + debt.uiLike + ' / 提示词类长串 ' + debt.promptLike + '）');
    console.log('按行段分布：' + Object.keys(debt.buckets).sort((a, b) => a - b).map(k => k + '-' + (+k + 2000) + ':' + debt.buckets[k]).join(' '));
    debt.sample.forEach(x => console.log('  L' + x.line + ': ' + x.text));
  }
  console.log(errors.length ? 'RESULT: FAIL (' + errors.length + ')' : 'RESULT: OK');
}
if (STRICT && errors.length) process.exit(1);
