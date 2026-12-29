(function (global) {
  'use strict';

  function getHostBridgeParent() {
    try {
      if (global.parent && global.parent !== global && global.parent.location.origin === global.location.origin) {
        return global.parent;
      }
    } catch (_e) {}
    return null;
  }

  function filesToDataUrls(files) {
    var arr = Array.from(files || []).filter(function (f) {
      return f && ((f.type && f.type.indexOf('image/') === 0) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || ''));
    });
    return Promise.all(arr.map(function (f) {
      return new Promise(function (resolve) {
        var fr = new FileReader();
        fr.onload = function () { resolve(String(fr.result || '')); };
        fr.onerror = function () { resolve(''); };
        fr.readAsDataURL(f);
      });
    })).then(function (list) {
      return list.filter(function (u) { return u && u.indexOf('data:image/') === 0; });
    });
  }

  function submitToHostCanvas(text, files, opts) {
    var cleanText = String(text || '').trim();
    var p = getHostBridgeParent();
    return filesToDataUrls(files).then(function (dataUrls) {
      if (p && typeof p.SNC_HOME_SUBMIT === 'function') {
        p.SNC_HOME_SUBMIT(cleanText, dataUrls);
        return { handedOff: true, dataUrls: dataUrls, text: cleanText };
      }
      if (opts && typeof opts.onStandalone === 'function') {
        opts.onStandalone(cleanText, dataUrls);
      }
      return { handedOff: false, dataUrls: dataUrls, text: cleanText };
    });
  }

  function enterHostCanvas(opts) {
    var p = getHostBridgeParent();
    if (p && typeof p.SNC_ENTER_CANVAS === 'function') {
      p.SNC_ENTER_CANVAS();
      return true;
    }
    if (opts && typeof opts.onStandalone === 'function') {
      opts.onStandalone();
    }
    return false;
  }

  function bindImageDropZone(opts) {
    var cfg = opts || {};
    var dropVeil = cfg.dropVeil || null;
    var onDropImages = typeof cfg.onDropImages === 'function' ? cfg.onDropImages : null;
    var dragDepth = 0;

    function hasDraggedFiles(e) {
      var dt = e && e.dataTransfer;
      if (!dt || !dt.types) return false;
      return Array.from(dt.types).indexOf('Files') !== -1;
    }

    function onDragEnter(e) {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      dragDepth++;
      if (dropVeil) dropVeil.classList.add('on');
    }
    function onDragOver(e) {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
    }
    function onDragLeave(e) {
      if (!hasDraggedFiles(e)) return;
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0 && dropVeil) dropVeil.classList.remove('on');
    }
    function onDrop(e) {
      if (!hasDraggedFiles(e)) return;
      e.preventDefault();
      dragDepth = 0;
      if (dropVeil) dropVeil.classList.remove('on');
      var files = (e.dataTransfer && e.dataTransfer.files) ? Array.from(e.dataTransfer.files) : [];
      var imgs = files.filter(function (f) {
        return f && ((f.type && f.type.indexOf('image/') === 0) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || ''));
      });
      if (!imgs.length) return;
      if (onDropImages) onDropImages(imgs);
      else submitToHostCanvas(typeof cfg.getPromptText === 'function' ? cfg.getPromptText() : '', imgs);
    }

    global.addEventListener('dragenter', onDragEnter);
    global.addEventListener('dragover', onDragOver);
    global.addEventListener('dragleave', onDragLeave);
    global.addEventListener('drop', onDrop);

    return function unbind() {
      global.removeEventListener('dragenter', onDragEnter);
      global.removeEventListener('dragover', onDragOver);
      global.removeEventListener('dragleave', onDragLeave);
      global.removeEventListener('drop', onDrop);
    };
  }

  function openHostAstro(tab, opts) {
    var t = (tab === 'wheel' || tab === 'calendar') ? tab : 'calendar';
    var p = getHostBridgeParent();
    if (p) {
      try {
        if (typeof p.SNC_OPEN_ASTRO === 'function' && p.SNC_OPEN_ASTRO(t)) return true;
        if (p.SNC_ASTRO_UI && typeof p.SNC_ASTRO_UI.open === 'function') {
          p.SNC_ASTRO_UI.open(t);
          return true;
        }
        p.postMessage({ type: 'snc-home:open-astro', tab: t }, global.location.origin);
        return true;
      } catch (_e) {}
    }
    if (global.SNC_ASTRO_UI && typeof global.SNC_ASTRO_UI.open === 'function') {
      global.SNC_ASTRO_UI.open(t);
      return true;
    }
    if (opts && typeof opts.onStandalone === 'function') {
      opts.onStandalone(t);
    }
    return false;
  }

  /* ── Apple Liquid Glass 全局通透度同步总线（56%–94%，默认 72%，WCAG AA 安全护栏） ── */
  var LS_GLASS = 'snc.glassAlpha.v1';
  function clampGlassPct(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return 72;
    return Math.max(56, Math.min(94, n));
  }
  function getGlassAlpha() {
    try {
      var raw = localStorage.getItem(LS_GLASS);
      if (raw != null && raw !== '') return clampGlassPct(raw);
    } catch (_) {}
    return 72;
  }
  function applyGlassAlpha(pct, persist) {
    var safe = clampGlassPct(pct);
    var lightA = (safe / 100).toFixed(2);
    var darkA = (Math.max(48, safe - 6) / 100).toFixed(2);
    var blurPx = Math.round(22 + ((94 - safe) / 38) * 10); // 越通透，磨砂半径越高（22–32px），护航文字可读性
    try {
      var root = document.documentElement;
      if (root) {
        root.style.setProperty('--snc-glass-alpha', lightA);
        root.style.setProperty('--snc-glass-alpha-dark', darkA);
        root.style.setProperty('--snc-glass-blur', blurPx + 'px');
      }
      if (persist) localStorage.setItem(LS_GLASS, String(safe));
    } catch (_) {}
    return safe;
  }
  applyGlassAlpha(getGlassAlpha(), false);
  global.addEventListener('storage', function (ev) {
    if (ev && ev.key === LS_GLASS && ev.newValue != null) applyGlassAlpha(ev.newValue, false);
  });
  global.addEventListener('message', function (ev) {
    if (ev && ev.origin === global.location.origin && ev.data && ev.data.type === 'snc:glass-alpha') {
      applyGlassAlpha(ev.data.value, false);
    }
  });

  global.SNC_BRIDGE_CORE = {
    getHostBridgeParent: getHostBridgeParent,
    filesToDataUrls: filesToDataUrls,
    submitToHostCanvas: submitToHostCanvas,
    enterHostCanvas: enterHostCanvas,
    openHostAstro: openHostAstro,
    bindImageDropZone: bindImageDropZone,
    getGlassAlpha: getGlassAlpha,
    applyGlassAlpha: applyGlassAlpha
  };
})(typeof window !== 'undefined' ? window : this);
