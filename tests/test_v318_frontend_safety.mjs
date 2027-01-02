// v3.18.0 前端安全、分片哈希、IDB 范围查询与单旗舰文案验证（P2-9, P2-2, P2-3 + 交接 P2）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const html = fs.readFileSync(path.join(ROOT, 'proto', 'canvas.src.html'), 'utf8');

function extractFunc(source, name) {
  const idx = source.indexOf(`function ${name}(`);
  assert.ok(idx >= 0, `missing function ${name}`);
  let depth = 0;
  let started = false;
  for (let i = idx; i < source.length; i++) {
    const ch = source[i];
    if (ch === '{') { depth++; started = true; }
    else if (ch === '}') {
      depth--;
      if (started && depth === 0) return source.slice(idx, i + 1);
    }
  }
  throw new Error(`unclosed function ${name}`);
}

const sandbox = {};
vm.runInNewContext(
  [
    extractFunc(html, 'chunkSig'),
    extractFunc(html, 'safeImgSrc'),
    extractFunc(html, 'sanitizeBackupObj'),
    extractFunc(html, 'needsChunks'),
  ].join('\n'),
  sandbox
);

// 1. P2-2: 等长且头尾 48 字符完全相同的 SVG 改色必须触发不同 chunkSig
const padHead = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g id="layer-main-content-pad">';
const padTail = '</g></svg><!-- trailing-padding-longer-than-48-characters-for-collision-test -->';
const svgRed = padHead + '<rect fill="#ff0000" width="10" height="10"/>' + padTail;
const svgGrn = padHead + '<rect fill="#00ff00" width="10" height="10"/>' + padTail;
assert.equal(svgRed.length, svgGrn.length);
assert.notEqual(
  sandbox.chunkSig(svgRed),
  sandbox.chunkSig(svgGrn),
  'chunkSig must distinguish equal-length mid-string SVG color mutations'
);

// 2. P2-9: safeImgSrc 必须阻断属性注入与 javascript: 载荷
assert.equal(sandbox.safeImgSrc('x" onerror="alert(1)'), '');
assert.equal(sandbox.safeImgSrc('javascript:alert(1)'), '');
assert.equal(sandbox.safeImgSrc('https://evil.example/a.png'), '');
assert.equal(sandbox.safeImgSrc('data:text/html;base64,PHNjcmlwdD4='), '');
assert.equal(
  sandbox.safeImgSrc('data:image/png;base64,iVBORw0KGgo='),
  'data:image/png;base64,iVBORw0KGgo='
);
assert.equal(sandbox.safeImgSrc('blob:http://127.0.0.1:8000/abc-123'), 'blob:http://127.0.0.1:8000/abc-123');
assert.equal(sandbox.safeImgSrc('/art/demo.webp'), '/art/demo.webp');

// 3. P2-9: sanitizeBackupObj 清洗恶意 .sncbak 中的节点 thumb/dataUrl 与非法 agentHist 键
const evilBackup = {
  format: 'snc-backup',
  ver: 1,
  boards: [{
    id: 'b-1',
    nodes: [{
      id: 'n-1',
      thumb: 'x" onerror="fetch(\'/api/config/clear\',{method:\'POST\'})',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      versions: [{ dataUrl: 'javascript:alert(2)' }],
    }],
  }],
  agentHist: {
    'b-1': '[{"role":"user","content":"ok"}]',
    '../evil key': 'bad',
  },
};
const clean = sandbox.sanitizeBackupObj(evilBackup);
assert.equal(clean.boards[0].nodes[0].thumb, '');
assert.equal(clean.boards[0].nodes[0].dataUrl, 'data:image/png;base64,iVBORw0KGgo=');
assert.equal(clean.boards[0].nodes[0].versions[0].dataUrl, '');
assert.ok('b-1' in clean.agentHist);
assert.ok(!('../evil key' in clean.agentHist));

// 4. 静态代码约束断言
const agHistBlock = extractFunc(html, 'agHistImgHTML');
assert.ok(agHistBlock.includes('safeImgSrc'), 'agHistImgHTML must sanitize via safeImgSrc');
assert.ok(agHistBlock.includes('escHtml'), 'agHistImgHTML must attribute-escape src');

const idbPutBlock = extractFunc(html, 'idbPut');
const idbDelBlock = extractFunc(html, 'idbDel');
assert.ok(idbPutBlock.includes('IDBKeyRange.bound'), 'idbPut must use IDBKeyRange.bound');
assert.ok(idbDelBlock.includes('IDBKeyRange.bound'), 'idbDel must use IDBKeyRange.bound');

// 5. EULA 与 8 语单旗舰文案断言
assert.ok(html.includes('Kling'), 'EULA must mention Kling');
assert.ok(html.includes('可灵 Kling'), 'Chinese EULA must mention 可灵 Kling');
assert.ok(html.includes('设置 → 模型与密钥'), 'Chinese EULA must use 设置 → 模型与密钥');
assert.ok(!html.includes('设置 → 大模型调用'), 'Chinese EULA must not use old 设置 → 大模型调用');

const zhCn = fs.readFileSync(
  path.join(ROOT, 'proto', 'home', 'shared', 'ui', 'i18n', 'canvas.zh-CN.js'),
  'utf8'
);
assert.ok(!zhCn.includes('双 3D 首页'), 'canvas.zh-CN.js must not mention 双 3D 首页');
assert.ok(!zhCn.includes('双首页'), 'canvas.zh-CN.js must not mention 双首页');

const enUs = fs.readFileSync(
  path.join(ROOT, 'proto', 'home', 'shared', 'ui', 'i18n', 'canvas.en-US.js'),
  'utf8'
);
assert.ok(!enUs.includes('both 3D home'), 'canvas.en-US.js must not mention both 3D home');
assert.ok(!enUs.includes('across both homes'), 'canvas.en-US.js must not mention across both homes');

// 6. Review Fix: needsChunks 必须识别 __svgChunk（纯矢量画布不可漏水合）
assert.equal(sandbox.needsChunks([{ id: 'n1', __svgChunk: 'b1::n1:svg' }]), true);
assert.equal(sandbox.needsChunks([{ id: 'n1', versions: [{ __svgChunk: 'b1::n1:v0:svg' }] }]), true);
assert.equal(sandbox.needsChunks([{ id: 'n1', text: 'plain' }]), false);

// 7. Review Fix: 旧 IDB 迁移不可全表 getAll chunks 不可吞错标 complete；恢复前取消 kv 写回
const migBlock = extractFunc(html, '_migrateLegacyIdbToStore');
assert.ok(migBlock.includes('IDBKeyRange.bound'), 'migration must read chunks per board via IDBKeyRange.bound');
assert.ok(!migBlock.includes('.catch(function(){})'), 'migration must not silently swallow upload failures');
assert.ok(migBlock.includes('hadError'), 'migration must track hadError before calling migrate/complete');

const impRawBlock = extractFunc(html, 'backupImportRawFile');
const applyBlock = extractFunc(html, 'backupApply');
assert.ok(impRawBlock.includes('SNC_KV_CANCEL'), 'backupImportRawFile must cancel pending kv mirror before reload');
assert.ok(applyBlock.includes('SNC_KV_CANCEL'), 'backupApply must cancel pending kv mirror before reload');

// 8. 助手文本模型对话模式与输入对齐回归断言
const agSendBlock = extractFunc(html, 'agSend');
const agFallbackBlock = extractFunc(html, 'agFallback');
const agPopBlock = extractFunc(html, 'agFillModelPop');
assert.ok(agSendBlock.includes('mode: textRow ? "chat" : "plan"'), 'agSend must send mode="chat" for text models');
assert.ok(agSendBlock.includes('agMentionsImage'), 'agSend must gate canvas thumbnail on explicit image mention in chat mode');
assert.ok(agFallbackBlock.includes('ag.chatFail'), 'agFallback must use clean ag.chatFail copy for text models');
assert.ok(!agFallbackBlock.includes('ag.textModelOnly'), 'agFallback must not append misleading drawing disclaimer on chat failure');
assert.ok(!agPopBlock.includes('/文本/'), 'agFillModelPop must use agTextRow instead of Chinese regex');

// 9. 输入框四季微景 T1 月份判季与南半球自动翻转断言
const agSeasonsSrc = fs.readFileSync(
  path.join(ROOT, 'proto', 'home', 'shared', 'ui', 'ag-seasons.js'),
  'utf8'
);
const mockStore = {};
const agEnv = {
  window: {},
  document: {
    readyState: 'loading',
    documentElement: {
      setAttribute() {},
      getAttribute() { return ''; },
      classList: { contains() { return false; } },
    },
    addEventListener() {},
    getElementById() { return null; },
    querySelectorAll() { return []; },
  },
  localStorage: {
    getItem(k) { return Object.prototype.hasOwnProperty.call(mockStore, k) ? mockStore[k] : null; },
    setItem(k, v) { mockStore[k] = String(v); },
  },
};
agEnv.window = agEnv;
vm.runInNewContext(agSeasonsSrc, agEnv);
const S = agEnv.SNC_AG_SEASONS;
assert.ok(S && typeof S.detectSeasonT1 === 'function', 'ag-seasons.js must expose SNC_AG_SEASONS.detectSeasonT1');
assert.equal(S.detectSeasonT1(new Date(2027, 0, 1)), 'winter');   // Jan -> winter
assert.equal(S.detectSeasonT1(new Date(2027, 1, 15)), 'winter');  // Feb -> winter
assert.equal(S.detectSeasonT1(new Date(2027, 2, 1)), 'spring');   // Mar -> spring
assert.equal(S.detectSeasonT1(new Date(2027, 4, 31)), 'spring');  // May -> spring
assert.equal(S.detectSeasonT1(new Date(2027, 5, 1)), 'summer');   // Jun -> summer
assert.equal(S.detectSeasonT1(new Date(2027, 7, 20)), 'summer');  // Aug -> summer
assert.equal(S.detectSeasonT1(new Date(2027, 8, 1)), 'autumn');   // Sep -> autumn
assert.equal(S.detectSeasonT1(new Date(2027, 10, 30)), 'autumn'); // Nov -> autumn
assert.equal(S.detectSeasonT1(new Date(2027, 11, 1)), 'winter');  // Dec -> winter
// Southern Hemisphere (e.g. Sydney lat -33.87) mirrors seasons automatically
mockStore['snc.astro.city.v1'] = JSON.stringify({ name: 'Sydney', lat: -33.87, lon: 151.21 });
assert.equal(S.detectSeasonT1(new Date(2027, 0, 1)), 'summer');
assert.equal(S.detectSeasonT1(new Date(2027, 3, 15)), 'autumn');
assert.equal(S.detectSeasonT1(new Date(2027, 6, 15)), 'winter');
assert.equal(S.detectSeasonT1(new Date(2027, 9, 15)), 'spring');

// 10. v3.19.0 跨平台窗口壳：snc-shell 仅允许在 win_state().frameless === true 时挂载，杜绝 macOS/Linux 双标题栏
const winFrameStart = html.indexOf('var bar = document.getElementById("sncWinbar");');
assert.ok(winFrameStart >= 0, 'missing sncWinFrame shell script');
const winFrameBlock = html.slice(winFrameStart, winFrameStart + 7000);
const bindBlock = extractFunc(winFrameBlock, 'bind');
assert.ok(
  bindBlock.includes('win_state'),
  'sncWinFrame bind() must query win_state() before enabling custom snc-shell chrome'
);
assert.ok(
  bindBlock.includes('frameless'),
  'sncWinFrame bind() must gate snc-shell strictly on frameless === true'
);
assert.ok(
  !bindBlock.includes('classList.add("snc-shell")'),
  'sncWinFrame bind() must not unconditionally add snc-shell before checking frameless'
);

// 11. v3.19.0 跨平台升级：/api/update/apply 返回 should_quit === false（如 Linux .deb）时禁止强退并展示提示
const updApplyIdx = html.indexOf('fetch("/api/update/apply"');
assert.ok(updApplyIdx >= 0, 'missing /api/update/apply handler');
const updApplyBlock = html.slice(updApplyIdx, updApplyIdx + 1200);
assert.ok(
  updApplyBlock.includes('should_quit === false'),
  '/api/update/apply handler must check a.should_quit === false before scheduling win_quit()'
);
assert.ok(
  updApplyBlock.includes('a.message'),
  '/api/update/apply handler must display a.message for manual upgrade instructions (e.g. sudo apt install)'
);

console.log('test_v318_frontend_safety: ALL PASS');
