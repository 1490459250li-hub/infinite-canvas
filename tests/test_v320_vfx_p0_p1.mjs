import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function makeFakeElement(tag) {
  const attrs = new Map();
  const styles = new Map();
  const classes = new Set();
  const children = [];
  const el = {
    tagName: String(tag || 'div').toUpperCase(),
    id: '',
    children,
    parentNode: null,
    style: {
      cssText: '',
      setProperty(k, v) { styles.set(k, String(v)); },
      getPropertyValue(k) { return styles.get(k) || ''; },
      removeProperty(k) { styles.delete(k); },
    },
    classList: {
      add(...cs) { cs.forEach((c) => classes.add(c)); },
      remove(...cs) { cs.forEach((c) => classes.delete(c)); },
      contains(c) { return classes.has(c); },
      toggle(c, f) { if (f === undefined) { if (classes.has(c)) classes.delete(c); else classes.add(c); } else if (f) classes.add(c); else classes.delete(c); },
    },
    setAttribute(k, v) { attrs.set(k, String(v)); if (k === 'id') el.id = String(v); },
    setAttributeNS(_ns, k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    removeAttribute(k) { attrs.delete(k); },
    appendChild(child) { child.parentNode = el; children.push(child); return child; },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx >= 0) children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    querySelector() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 120 }; },
    getContext() {
      return {
        fillStyle: '',
        fillRect() {},
        createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4) }; },
        putImageData() {},
      };
    },
    toDataURL() { return 'data:image/png;base64,iVBORw0KGgo='; },
  };
  return el;
}

function runOpticsInEnv({ ua, cssSupportsBackdropUrl }) {
  const docEl = makeFakeElement('html');
  const head = makeFakeElement('head');
  const body = makeFakeElement('body');
  const byId = new Map();
  const track = (el) => {
    const origAppend = el.appendChild.bind(el);
    el.appendChild = (c) => {
      if (c.id) byId.set(c.id, c);
      return origAppend(c);
    };
  };
  track(head);
  track(body);

  const listeners = [];
  const doc = {
    readyState: 'complete',
    hidden: false,
    documentElement: docEl,
    head,
    body,
    createElement: (t) => makeFakeElement(t),
    createElementNS: (_ns, t) => makeFakeElement(t),
    getElementById: (id) => byId.get(id) || null,
    addEventListener: (ev, fn) => listeners.push({ target: 'document', ev, fn }),
  };

  const sandbox = {
    window: null,
    document: doc,
    navigator: { userAgent: ua },
    CSS: {
      supports: (prop, val) => {
        if (prop === 'backdrop-filter' && String(val).includes('url(')) {
          return Boolean(cssSupportsBackdropUrl);
        }
        return true;
      },
    },
    matchMedia: () => ({ matches: false }),
    performance: { now: () => 100 },
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout,
    clearTimeout,
    addEventListener: (ev, fn) => listeners.push({ target: 'window', ev, fn }),
    innerWidth: 1440,
    innerHeight: 900,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('proto/home/shared/ui/optics.js'), sandbox, { filename: 'optics.js' });
  return { api: sandbox.SNC_OPTICS, docEl, byId, listeners };
}

// 1. JS syntax check across all touched/new JS files
const jsFiles = [
  'proto/home/shared/ui/optics.js',
  'proto/home/shared/ui/arcana-loader.js',
  'proto/home/shared/ui/portal.js',
  'proto/home/shared/ui/wave-glow.js',
  'proto/home/shared/ui/crystal-bg.js',
  'proto/home/shared/ui/dither-ui.js',
  'proto/home/shared/ui/spring.js',
  'proto/home/shared/ui/vfx-enhance.js',
  'proto/home/js/astral_engine.js',
  'proto/home/js/draw-ritual-overlay.js',
  'proto/lab/app.js',
];
for (const rel of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(ROOT, rel)], { stdio: 'pipe' });
}
console.log(`PASS: node --check (${jsFiles.length} JS files)`);

// 2. optics.js engine detection: macOS WKWebView/Safari MUST NOT inject url(#snc-lens-*)
{
  const safariEnv = runOpticsInEnv({
    ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
    cssSupportsBackdropUrl: false,
  });
  assert.equal(safariEnv.api.supportsSvgBackdrop(), false, 'macOS WKWebView must disable SVG backdrop url()');
  assert.equal(safariEnv.docEl.getAttribute('data-optics-engine'), 'webkit-fresnel');
  assert.equal(safariEnv.docEl.style.getPropertyValue('--snc-filter-pill').trim(), '', 'WKWebView must keep --snc-filter-pill empty');
  assert.equal(safariEnv.docEl.style.getPropertyValue('--snc-filter-island').trim(), '', 'WKWebView must keep --snc-filter-island empty');
  assert.equal(safariEnv.byId.has('sncOpticsSvg'), false, 'WKWebView should skip allocating SVG displacement maps');
  assert.ok(safariEnv.listeners.some((l) => l.ev === 'visibilitychange'), 'optics.js must bind visibilitychange');

  const chromeEnv = runOpticsInEnv({
    ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
    cssSupportsBackdropUrl: true,
  });
  assert.equal(chromeEnv.api.supportsSvgBackdrop(), true, 'WebView2/Chromium must enable SVG backdrop url()');
  assert.equal(chromeEnv.docEl.getAttribute('data-optics-engine'), 'chromium-svg');
  assert.equal(chromeEnv.docEl.style.getPropertyValue('--snc-filter-pill'), 'url(#snc-lens-pill)');
  assert.equal(chromeEnv.byId.has('sncOpticsSvg'), true, 'Chromium must build SVG displacement filters');
}
console.log('PASS: optics.js macOS WKWebView fallback & Chromium SVG path');

// 3. spring.js physics convergence & reduced-motion instant snap (0 rAF)
{
  const docEl = makeFakeElement('html');
  let rafCount = 0;
  const sandbox = {
    window: null,
    document: { hidden: false, documentElement: docEl },
    CSS: { supports: () => true },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => { rafCount++; return rafCount; },
    cancelAnimationFrame: () => {},
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('proto/home/shared/ui/spring.js'), sandbox, { filename: 'spring.js' });
  const sp = sandbox.SNC_SPRING;
  assert.ok(sp && typeof sp.step === 'function' && typeof sp.animate === 'function');
  assert.ok(docEl.style.getPropertyValue('--ease-spring-snappy').startsWith('linear('));

  // Verify convergence for all 3 presets
  for (const preset of ['snappy', 'liquid', 'gentle']) {
    const st = { value: 0, velocity: 0 };
    for (let i = 0; i < 120; i++) sp.step(st, 1, 0.016, { preset });
    assert.ok(Math.abs(st.value - 1) < 0.005, `${preset} spring did not converge: ${st.value}`);
    assert.ok(Number.isFinite(st.value) && Number.isFinite(st.velocity));
  }

  // Verify reduced-motion snaps immediately with 0 rAF
  docEl.setAttribute('data-motion', 'reduced');
  let finalVal = -1;
  let completed = false;
  const prevRaf = rafCount;
  sp.animate({
    from: 0,
    to: 42,
    onUpdate: (v) => { finalVal = v; },
    onComplete: () => { completed = true; },
  });
  assert.equal(finalVal, 42);
  assert.equal(completed, true);
  assert.equal(rafCount, prevRaf, 'Reduced-motion spring must schedule 0 rAF');
}
console.log('PASS: spring.js convergence, CSS linear() tokens & reduced-motion snap');

// 4. vfx-enhance.js skin-aware revealImage & triggerThemeIris
{
  const docEl = makeFakeElement('html');
  docEl.setAttribute('data-skin', 'liquid');
  let vtCalled = false;
  const doc = {
    readyState: 'complete',
    hidden: false,
    documentElement: docEl,
    querySelector: () => null,
    getElementById: () => null,
    addEventListener: () => {},
    startViewTransition(fn) {
      vtCalled = true;
      fn();
      return { ready: Promise.resolve(), finished: Promise.resolve() };
    },
  };
  docEl.animate = () => ({});
  const sandbox = {
    window: null,
    document: doc,
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    addEventListener: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
    innerWidth: 1280,
    innerHeight: 800,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(read('proto/home/shared/ui/vfx-enhance.js'), sandbox, { filename: 'vfx-enhance.js' });
  const vfx = sandbox.SNC_VFX;

  const box1 = makeFakeElement('div');
  assert.equal(vfx.revealImage(box1), true);
  assert.equal(box1.classList.contains('snc-reveal-optical'), true, 'liquid skin should use optical reveal');

  docEl.setAttribute('data-skin', 'nothing');
  const box2 = makeFakeElement('div');
  assert.equal(vfx.revealImage(box2), true);
  assert.equal(box2.classList.contains('snc-reveal-halftone'), true, 'nothing skin should use halftone reveal');

  let applied = false;
  assert.equal(vfx.triggerThemeIris(() => { applied = true; }, 100, 40), true);
  assert.equal(vtCalled, true);
  assert.equal(applied, true);

  // Reduced motion must bypass animations cleanly
  docEl.setAttribute('data-motion', 'reduced');
  const box3 = makeFakeElement('div');
  assert.equal(vfx.revealImage(box3), false);
  let appliedReduced = false;
  assert.equal(vfx.triggerThemeIris(() => { appliedReduced = true; }, 100, 40), false);
  assert.equal(appliedReduced, true);
}
console.log('PASS: vfx-enhance.js reveal modes, theme iris & reduced-motion bypass');

// 5. P0/P1 static contracts across codebase
{
  const loaderJs = read('proto/home/shared/ui/arcana-loader.js');
  assert.match(loaderJs, /prefers-reduced-motion/);
  assert.match(loaderJs, /visibilitychange/);
  const loaderCss = read('proto/home/shared/ui/arcana-loader.css');
  assert.match(loaderCss, /prefers-reduced-motion:\s*reduce/);

  const astralJs = read('proto/home/js/astral_engine.js');
  assert.match(astralJs, /visibilitychange/);
  assert.match(astralJs, /enginePaused\s*\|\|\s*docHidden/);

  const ritualJs = read('proto/home/js/draw-ritual-overlay.js');
  assert.match(ritualJs, /document\.hidden/);

  const portalJs = read('proto/home/shared/ui/portal.js');
  assert.match(portalJs, /supportsSvgBackdrop/);
  assert.match(portalJs, /document\.hidden/);

  const wgJs = read('proto/home/shared/ui/wave-glow.js');
  assert.match(wgJs, /visibilitychange/);
  assert.match(wgJs, /prefers-reduced-motion/);

  const crystalJs = read('proto/home/shared/ui/crystal-bg.js');
  assert.match(crystalJs, /is-canvas-moving/);

  const ditherJs = read('proto/home/shared/ui/dither-ui.js');
  assert.match(ditherJs, /is-canvas-moving/);

  // Lab P1 upgrades
  const labJs = read('proto/lab/app.js');
  assert.match(labJs, /function isNodeBusy/);
  assert.match(labJs, /is-busy snc-border-beam/);
  assert.match(labJs, /is-beam-base/);
  assert.match(labJs, /triggerThemeIris/);
  const labCss = read('proto/lab/style.css');
  assert.match(labCss, /\.links path\.is-beam/);
  assert.match(labCss, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(labCss, /\.node\s*\{[^}]*backdrop-filter/s, 'Lab .node bulk cards must not carry backdrop-filter');

  // Canvas source + built output parity
  const srcHtml = read('proto/canvas.src.html');
  const builtHtml = read('proto/canvas.html');
  assert.equal(srcHtml, builtHtml, 'proto/canvas.html must be freshly rebuilt from proto/canvas.src.html');
  for (const needle of ['vfx-enhance.css', 'spring.js', 'vfx-enhance.js', 'revealImage', 'is-beam-track', 'is-beam']) {
    assert.ok(builtHtml.includes(needle), `proto/canvas.html missing ${needle}`);
  }
}
console.log('PASS: all P0/P1 static contracts & canvas.html build parity');
