// P4 多语言提示词包 · 前端切换逻辑回归测试
// 从 canvas.src.html 里抠出 packAssign / applyPackLang / SKILL_CN_INDEX 真实代码来跑，
// 不另写一份实现 —— 测的就是落地那份逻辑。
//
// 用法：node tools/test_pack_i18n.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTO = path.resolve(HERE, '..', 'proto');

const html = fs.readFileSync(path.join(PROTO, 'canvas.src.html'), 'utf8');
const serverSrc = fs.readFileSync(path.join(PROTO, 'server.py'), 'utf8');

const PACK_CN = JSON.parse(serverSrc.match(/PROMPT_PACK_JSON = r"""([\s\S]*?)"""/)[1]);
const PACK_TW = JSON.parse(fs.readFileSync(path.join(PROTO, 'pack-zh-TW.json'), 'utf8'));
const PACK_I18N = JSON.parse(fs.readFileSync(path.join(PROTO, 'pack-i18n.json'), 'utf8'));

// 抠出真实函数体
function grab(re, name) {
  const m = html.match(re);
  if (!m) throw new Error('抠不出 ' + name);
  return m[0];
}
const idxCode = grab(/var SKILL_CN_INDEX = \{\};[\s\S]*?\}\)\(\);/, 'SKILL_CN_INDEX');
const assignCode = grab(/function packAssign\(dst, src\)\{[\s\S]*?\n  \}/, 'packAssign');
const applyCode = grab(/function applyPackLang\(code\)\{[\s\S]*?\n  \}/, 'applyPackLang');

// 搭一个和页面同构的最小环境：SNC_PACK 用引用传递，ENHANCE/UPSCALE 是模块级变量
const env = {
  PACK_CN, PACK_TW, PACK_I18N,
  SNC_PACK: JSON.parse(JSON.stringify(PACK_CN)),
  ENHANCE_PROMPT: '', UPSCALE_PROMPT: '',
};
const factory = new Function(
  'PACK_CN', 'PACK_TW', 'PACK_I18N', 'SNC_PACK', 'ENHANCE_PROMPT', 'UPSCALE_PROMPT',
  idxCode + '\n' + assignCode + '\n' + applyCode +
  '\nreturn {applyPackLang: applyPackLang, SKILL_CN_INDEX: SKILL_CN_INDEX};'
);
const api = factory(
  env.PACK_CN, env.PACK_TW, env.PACK_I18N,
  env.SNC_PACK, env.ENHANCE_PROMPT, env.UPSCALE_PROMPT
);

let fail = 0;
function check(name, cond, detail) {
  if (cond) {
    console.log('  OK   ' + name);
  } else {
    fail++;
    console.log('  FAIL ' + name + (detail ? '  → ' + detail : ''));
  }
}

const skill = (id) => env.SNC_PACK.skills.find((s) => s.id === id);

console.log('1. 切到繁体');
api.applyPackLang('zh-TW');
check('技能名转繁体', skill('bi-night').name === '夜景轉換', skill('bi-night').name);
check('说明转繁体', skill('bi-style').desc.includes('結構'), skill('bi-style').desc);
check('指令正文转繁体', skill('bi-night').prompt.includes('轉換'), skill('bi-night').prompt.slice(0, 30));
check('STRUCT 键仍是简体', '指令' in env.SNC_PACK.arco.STRUCT.night);
check('控件 v 仍是英文', env.SNC_PACK.arco.CONTROLS.time[0].v === 'predawn');
check('控件标签转繁体', env.SNC_PACK.arco.CONTROLS.style[0].l === '鋼筆畫');
check('增强指令跟着换', /構圖|質感|強化/.test(env.SNC_PACK.enhance), env.SNC_PACK.enhance.slice(0, 30));
check('放大指令跟着换', /構圖|內容|解析度|重繪/.test(env.SNC_PACK.upscale), env.SNC_PACK.upscale.slice(0, 30));
/* ENHANCE_PROMPT / UPSCALE_PROMPT 是模块级 var，applyPackLang 在同一闭包里给它们赋值。
   测试脚手架用 new Function 包了一层，参数是值拷贝，测不到外部变量，
   所以这里改查源码：赋值语句确实存在，且写的是模块级变量名（不是 var 重新声明）。 */
const applySrc = html.match(/function applyPackLang\(code\)\{[\s\S]*?\n  \}/)[0];
check('源码给 ENHANCE_PROMPT 赋值', /ENHANCE_PROMPT = SNC_PACK\.enhance/.test(applySrc));
check('源码给 UPSCALE_PROMPT 赋值', /UPSCALE_PROMPT = SNC_PACK\.upscale/.test(applySrc));
check('赋值不是 var 重新声明', !/var\s+ENHANCE_PROMPT/.test(applySrc));

console.log('2. 切到英文（只翻技能名和说明）');
api.applyPackLang('en-US');
check('技能名变英文', skill('bi-night').name === 'Night Conversion', skill('bi-night').name);
check('说明变英文', skill('bi-night').desc.startsWith('Day to night'), skill('bi-night').desc);
check('指令正文保持中文', skill('bi-night').prompt.includes('转换'), skill('bi-night').prompt.slice(0, 30));
check('参数标签保持中文', env.SNC_PACK.arco.CONTROLS.style[0].l === '钢笔画');
check('STRUCT 键仍是简体', '指令' in env.SNC_PACK.arco.STRUCT.night);

console.log('3. 切回简体中文（不能被前面的切换污染）');
api.applyPackLang('zh-CN');
check('技能名恢复', skill('bi-night').name === '夜景转换', skill('bi-night').name);
check('说明恢复', skill('bi-style').desc.includes('结构'), skill('bi-style').desc);
check('指令正文恢复', skill('bi-night').prompt.includes('转换'));
check('参数标签恢复', env.SNC_PACK.arco.CONTROLS.style[0].l === '钢笔画');
check('原始包未被污染', PACK_CN.skills[0].name === '夜景转换', PACK_CN.skills[0].name);

console.log('4. 简繁来回切 5 轮（查累积污染）');
for (let i = 0; i < 5; i++) {
  api.applyPackLang('zh-TW');
  api.applyPackLang('en-US');
  api.applyPackLang('zh-CN');
}
check('多轮后仍是简体', skill('bi-night').name === '夜景转换', skill('bi-night').name);
check('多轮后控件标签正确', env.SNC_PACK.arco.CONTROLS.style[0].l === '钢笔画');

console.log('5. 搜索索引（繁体/英文界面下按简体词也要搜得到）');
check('索引是简体中文', api.SKILL_CN_INDEX['bi-night'].includes('夜景转换'));
check('索引含指令正文', api.SKILL_CN_INDEX['bi-night'].includes('转换'));

console.log('6. 八种语言都有词条');
for (const lang of ['zh-CN', 'zh-TW', 'en-US', 'ja-JP', 'ko-KR', 'fr-FR', 'de-DE', 'es-ES']) {
  const t = PACK_I18N[lang];
  check(lang + ' 覆盖 21 条技能', t && Object.keys(t).length === 21, t ? Object.keys(t).length : 'missing');
}

console.log('');
console.log(fail === 0 ? '全部通过' : ('有 ' + fail + ' 项未通过'));
process.exit(fail === 0 ? 0 : 1);
