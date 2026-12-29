(function () {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const view = $('#viewStart');
  const toastEl = $('#toast');
  let toastTimer = null;

  function toast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('on', 'show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('on', 'show'), 2200);
  }
  window.s8Toast = toast;

  function getHostBridgeParent() {
    try {
      if (window.parent && window.parent !== window && window.parent.location.origin === window.location.origin) {
        return window.parent;
      }
    } catch (e) {}
    return null;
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
    enterCanvasBtn.addEventListener('click', () => {
      if (window.SNC_AUDIO && typeof window.SNC_AUDIO.play === 'function') {
        window.SNC_AUDIO.play('ui.click', { x: enterCanvasBtn.getBoundingClientRect().left });
      }
      enterHostCanvas();
    });
  }

  let hostActive = true;
  if (view) {
    view.dataset.style = 'gallery';
  }

  window.SNC_HOME_BRIDGE = {
    setStyle() {
      if (view) view.dataset.style = 'gallery';
      window.__SNC_WANT_PAUSED = !hostActive;
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setPaused === 'function') {
        window.AstralCardSlots.setPaused(!hostActive);
      }
    },
    setActive(on) {
      hostActive = !!on;
      window.__SNC_WANT_PAUSED = !hostActive;
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setPaused === 'function') {
        window.AstralCardSlots.setPaused(!hostActive);
      }
    },
    setHostTheme(theme) {
      document.documentElement.dataset.hostTheme = theme || 'astral';
    },
    setPalette(paletteId) {
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setPalette === 'function') {
        window.AstralCardSlots.setPalette(paletteId, true);
      }
    },
    setCardFrame(scheme) {
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setCardFrame === 'function') {
        window.AstralCardSlots.setCardFrame(scheme, true);
      }
    },
    setGlassAlpha(pct) {
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setGlassAlpha === 'function') {
        window.AstralCardSlots.setGlassAlpha(pct);
      } else if (window.SNC_BRIDGE_CORE && typeof window.SNC_BRIDGE_CORE.applyGlassAlpha === 'function') {
        window.SNC_BRIDGE_CORE.applyGlassAlpha(pct, false);
      }
    },
    setRealm(realm, instant) {
      var r = realm === 'inner' ? 'inner' : 'surface';
      window.__SNC_INIT_REALM = r;
      if (window.AstralCardSlots && typeof window.AstralCardSlots.setMode === 'function') {
        window.AstralCardSlots.setMode(r, instant !== false);
      }
    },
    setLang(code) {
      if (window.SNC_HOME_I18N && typeof window.SNC_HOME_I18N.apply === 'function') {
        window.SNC_HOME_I18N.apply(code);
      }
    }
  };

  // Compatibility hook for hidden #startInput / #startSend
  const startInput = $('#startInput');
  const startSend = $('#startSend');
  if (startInput && startSend) {
    startInput.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        startSend.click();
      }
    });
    startSend.addEventListener('click', () => {
      const v = startInput.value.trim();
      if (!v) return;
      submitToHostCanvas(v, []);
      startInput.value = '';
    });
  }

  // Drag-and-drop image straight to infinite canvas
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
    if (dropVeil) dropVeil.classList.add('on');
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
    const files = e.dataTransfer && e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
    const imgs = files.filter((f) => f && ((f.type && f.type.startsWith('image/')) || /\.(png|jpe?g|webp|gif|bmp)$/i.test(f.name || '')));
    if (!imgs.length) return;
    const oInp = $('#oracle-input');
    submitToHostCanvas(oInp ? oInp.value.trim() : '', imgs);
  });

  // Esc enters canvas when not typing
  document.addEventListener('keydown', (e) => {
    if (e.target && /input|textarea/i.test(e.target.tagName)) {
      if (e.key === 'Escape') e.target.blur();
      return;
    }
    if (e.key === 'Escape') {
      enterHostCanvas();
    }
  });
})();
