/* ============================================================================
   ARCANA · 星穹昼宵 · 共享双仪星盘加载动效控制器
   ============================================================================ */
(function () {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var MOON_R = 62;
  var STAR_COUNT = 12;

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, attrs[k]);
      });
    }
    return el;
  }

  var LOADER_I18N = {
    astral: {
      'zh-CN': { brand: '星穹昼宵', phases: ['星盘校轨', '唤醒画境', '万象就绪'] },
      'zh-TW': { brand: '星穹晝宵', phases: ['星盤校軌', '喚醒畫境', '萬象就緒'] },
      'en-US': { brand: 'ASTRAL REALMS', phases: ['ALIGNING ASTROLABE', 'AWAKENING CANVAS', 'ALL REALMS READY'] },
      'ja-JP': { brand: '星穹昼宵', phases: ['星盤軌道校正中', '画境を覚醒中', '万象準備完了'] },
      'ko-KR': { brand: '성궁 주야', phases: ['성반 궤도 정렬', '화경 깨우는 중', '만상 준비 완료'] },
      'fr-FR': { brand: 'SPHÈRE ASTRALE', phases: ['CALIBRATION ASTROLABE', 'ÉVEIL DU STUDIO', 'TOUT EST PRÊT'] },
      'de-DE': { brand: 'ASTRAL-SPHÄRE', phases: ['ASTROLABIUM KALIBRIEREN', 'LEINWAND ERWECKEN', 'BEREIT ZUM START'] },
      'es-ES': { brand: 'ESFERA ASTRAL', phases: ['ALINEANDO ASTROLABIO', 'DESPERTANDO LIENZO', 'TODO LISTO'] }
    }
  };

  function detectLang() {
    try {
      var q = new URLSearchParams(window.location.search).get('lang');
      var ls = localStorage.getItem('snc.lang') || localStorage.getItem('snc.lang.v1');
      var raw = q || ls || 'zh-CN';
      if (LOADER_I18N.astral[raw]) return raw;
      var low = String(raw).toLowerCase();
      if (low.indexOf('zh-tw') === 0 || low.indexOf('zh-hk') === 0 || low.indexOf('zh-hant') === 0) return 'zh-TW';
      if (low.indexOf('zh') === 0) return 'zh-CN';
      if (low.indexOf('ja') === 0) return 'ja-JP';
      if (low.indexOf('ko') === 0) return 'ko-KR';
      if (low.indexOf('fr') === 0) return 'fr-FR';
      if (low.indexOf('de') === 0) return 'de-DE';
      if (low.indexOf('es') === 0) return 'es-ES';
      return 'en-US';
    } catch (_e) {
      return 'zh-CN';
    }
  }

  function detectInitialTheme() {
    try {
      var q = new URLSearchParams(window.location.search).get('realm');
      var ls = localStorage.getItem('snc.realm.v1');
      var r = (q === 'inner' || q === 'surface') ? q : ((ls === 'inner' || ls === 'surface') ? ls : 'surface');
      return r === 'inner' ? 'night' : 'day';
    } catch (_e) {
      return 'night';
    }
  }

  function mount(opts) {
    opts = opts || {};
    var root = document.getElementById(opts.containerId || 'loader');
    if (!root) return null;

    var uid = 'al' + Math.random().toString(36).slice(2, 7);
    var packSet = LOADER_I18N.astral;
    var activeLang = detectLang();
    var loc = packSet[activeLang] || packSet['zh-CN'];
    var brandEn = opts.brandEn || 'ARCANA';
    var brandZh = (activeLang === 'zh-CN' && opts.brandZh) ? opts.brandZh : loc.brand;
    var phases = (activeLang === 'zh-CN' && Array.isArray(opts.phases) && opts.phases.length === 3)
      ? opts.phases
      : loc.phases.slice();
    var initTheme = opts.theme || detectInitialTheme();

    root.classList.add('snc-arcana-loader');
    root.setAttribute('role', 'status');
    root.setAttribute('aria-live', 'polite');
    root.setAttribute('data-loader-theme', initTheme === 'day' ? 'day' : 'night');

    root.innerHTML =
      '<div class="al-nebula"></div>' +
      '<svg class="al-grain" aria-hidden="true">' +
        '<filter id="' + uid + '_grain">' +
          '<feTurbulence type="fractalNoise" baseFrequency="0.82" numOctaves="3" stitchTiles="stitch" />' +
          '<feColorMatrix type="saturate" values="0" />' +
        '</filter>' +
        '<rect width="100%" height="100%" filter="url(#' + uid + '_grain)" />' +
      '</svg>' +
      '<svg class="al-marks" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' +
        '<g stroke="var(--al-brass-dim)" stroke-width="0.6" fill="none">' +
          '<path d="M44 68 L44 44 L68 44" /><circle cx="44" cy="44" r="1.4" fill="var(--al-brass-dim)" />' +
          '<path d="M1532 44 L1556 44 L1556 68" /><circle cx="1556" cy="44" r="1.4" fill="var(--al-brass-dim)" />' +
          '<path d="M44 832 L44 856 L68 856" /><circle cx="44" cy="856" r="1.4" fill="var(--al-brass-dim)" />' +
          '<path d="M1532 856 L1556 856 L1556 832" /><circle cx="1556" cy="856" r="1.4" fill="var(--al-brass-dim)" />' +
        '</g>' +
        '<line x1="120" y1="450" x2="520" y2="450" stroke="var(--al-brass-hair)" stroke-width="0.5" />' +
        '<line x1="1080" y1="450" x2="1480" y2="450" stroke="var(--al-brass-hair)" stroke-width="0.5" />' +
        '<g data-al="stardust"></g>' +
      '</svg>' +
      '<header class="al-brand">' +
        '<div class="al-brand-en">' + brandEn + '</div>' +
        '<div class="al-brand-zh">' + brandZh + '</div>' +
      '</header>' +
      '<div class="al-pulse-ring"></div>' +
      '<div class="al-astrolabe-wrap">' +
        '<svg class="al-astrolabe-svg" viewBox="-260 -260 520 520" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
          '<defs>' +
            '<radialGradient id="' + uid + '_aura" cx="50%" cy="50%" r="50%">' +
              '<stop offset="0%" stop-color="var(--al-corona-color)" stop-opacity="0.72" />' +
              '<stop offset="48%" stop-color="var(--al-corona-outer)" stop-opacity="0.28" />' +
              '<stop offset="100%" stop-color="var(--al-corona-outer)" stop-opacity="0" />' +
            '</radialGradient>' +
            '<radialGradient id="' + uid + '_dark" cx="38%" cy="34%" r="72%">' +
              '<stop offset="0%" stop-color="var(--al-moon-dark-a)" />' +
              '<stop offset="100%" stop-color="var(--al-moon-dark-b)" />' +
            '</radialGradient>' +
            '<radialGradient id="' + uid + '_lit" cx="42%" cy="38%" r="65%">' +
              '<stop offset="0%" stop-color="var(--al-moon-lit-core)" />' +
              '<stop offset="68%" stop-color="var(--al-moon-lit-mid)" />' +
              '<stop offset="100%" stop-color="var(--al-moon-lit-edge)" />' +
            '</radialGradient>' +
            '<filter id="' + uid + '_coronaBlur" x="-60%" y="-60%" width="220%" height="220%">' +
              '<feGaussianBlur stdDeviation="7" result="blur" />' +
              '<feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>' +
            '</filter>' +
            '<filter id="' + uid + '_starGlow" x="-80%" y="-80%" width="260%" height="260%">' +
              '<feGaussianBlur stdDeviation="2.8" />' +
            '</filter>' +
            '<filter id="' + uid + '_maria">' +
              '<feTurbulence type="fractalNoise" baseFrequency="0.065" numOctaves="3" seed="17" />' +
              '<feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.24  0 0 0 0.16 0" />' +
            '</filter>' +
            '<clipPath id="' + uid + '_clip"><circle cx="0" cy="0" r="62" /></clipPath>' +
          '</defs>' +
          '<g stroke="var(--al-brass-hair)" stroke-width="0.5" fill="none">' +
            '<line x1="-242" y1="0" x2="242" y2="0" />' +
            '<line x1="0" y1="-242" x2="0" y2="242" />' +
            '<circle cx="0" cy="0" r="232" stroke-dasharray="1.5 6" />' +
            '<circle cx="0" cy="0" r="196" />' +
            '<circle cx="0" cy="0" r="144" />' +
          '</g>' +
          '<g class="al-ring-cw">' +
            '<circle cx="0" cy="0" r="218" fill="none" stroke="var(--al-brass-faint)" stroke-width="0.7" />' +
            '<circle cx="0" cy="0" r="210" fill="none" stroke="var(--al-brass-dim)" stroke-width="0.55" opacity="0.72" />' +
            '<g data-al="ticks"></g>' +
          '</g>' +
          '<g class="al-ring-ccw">' +
            '<circle cx="0" cy="0" r="184" fill="none" stroke="var(--al-brass-faint)" stroke-width="0.6" />' +
            '<ellipse cx="0" cy="-6" rx="176" ry="158" fill="none" stroke="var(--al-brass-hair)" stroke-width="0.5" />' +
            '<ellipse cx="5" cy="4" rx="164" ry="178" fill="none" stroke="var(--al-brass-hair)" stroke-width="0.45" stroke-dasharray="2 5" />' +
            '<g stroke="var(--al-brass-main)" stroke-width="0.65" fill="none" opacity="0.55">' +
              '<path d="M0 -192 L3 -184 L-3 -184 Z" fill="var(--al-brass-main)" />' +
              '<path d="M0 192 L3 184 L-3 184 Z" />' +
              '<path d="M-192 0 L-184 3 L-184 -3 Z" />' +
              '<path d="M192 0 L184 3 L184 -3 Z" />' +
            '</g>' +
          '</g>' +
          '<g data-al="stars"></g>' +
          '<g>' +
            '<g class="al-moon-aura-breath"><circle data-al="aura" cx="0" cy="0" r="118" fill="url(#' + uid + '_aura)" /></g>' +
            '<circle data-al="corona" cx="0" cy="0" r="64" fill="none" stroke="var(--al-brass-bright)" stroke-width="1.2" filter="url(#' + uid + '_coronaBlur)" opacity="0.18" />' +
            '<g data-al="rays" opacity="0"></g>' +
            '<circle cx="0" cy="0" r="62" fill="url(#' + uid + '_dark)" stroke="var(--al-moon-rim)" stroke-width="0.7" />' +
            '<path data-al="moon" d="" fill="url(#' + uid + '_lit)" clip-path="url(#' + uid + '_clip)" />' +
            '<circle cx="0" cy="0" r="62" filter="url(#' + uid + '_maria)" clip-path="url(#' + uid + '_clip)" opacity="0.65" />' +
            '<g clip-path="url(#' + uid + '_clip)" stroke="var(--al-brass-hair)" stroke-width="0.45" fill="none" opacity="0.55">' +
              '<ellipse cx="0" cy="0" rx="62" ry="20" />' +
              '<ellipse cx="0" cy="0" rx="22" ry="62" />' +
            '</g>' +
            '<circle cx="0" cy="0" r="62.5" fill="none" stroke="var(--al-brass-dim)" stroke-width="0.6" opacity="0.7" />' +
          '</g>' +
        '</svg>' +
      '</div>' +
      '<div class="al-readout">' +
        '<div class="al-percent"><span data-al="digits">00</span><span class="al-percent-sym">%</span></div>' +
        '<div class="al-status" id="loader-status">' + phases[0] + '</div>' +
      '</div>';

    var outerTicksLayer = root.querySelector('[data-al="ticks"]');
    var starsRingLayer = root.querySelector('[data-al="stars"]');
    var coronaRaysLayer = root.querySelector('[data-al="rays"]');
    var stardustLayer = root.querySelector('[data-al="stardust"]');
    var moonPhasePath = root.querySelector('[data-al="moon"]');
    var eclipseCorona = root.querySelector('[data-al="corona"]');
    var lunarAura = root.querySelector('[data-al="aura"]');
    var percentDigits = root.querySelector('[data-al="digits"]');
    var statusLine = root.querySelector('#loader-status');

    var starNodes = [];

    // 72 precision ticks
    for (var i = 0; i < 72; i++) {
      var deg = i * 5;
      var isCardinal = i % 18 === 0;
      var isMedium = i % 3 === 0;
      var rIn = isCardinal ? 201 : isMedium ? 206 : 211;
      var rad = (deg - 90) * (Math.PI / 180);
      outerTicksLayer.appendChild(createSvgEl('line', {
        x1: (Math.cos(rad) * rIn).toFixed(2),
        y1: (Math.sin(rad) * rIn).toFixed(2),
        x2: (Math.cos(rad) * 218).toFixed(2),
        y2: (Math.sin(rad) * 218).toFixed(2),
        stroke: isCardinal ? 'var(--al-brass-bright)' : isMedium ? 'var(--al-brass-main)' : 'var(--al-brass-dim)',
        'stroke-width': isCardinal ? '1.1' : isMedium ? '0.7' : '0.45',
        opacity: isCardinal ? '0.88' : isMedium ? '0.68' : '0.46'
      }));
    }

    // Roman numerals
    [{ l: 'XII', d: 0 }, { l: 'III', d: 90 }, { l: 'VI', d: 180 }, { l: 'IX', d: 270 }].forEach(function (n) {
      var rad = (n.d - 90) * (Math.PI / 180);
      var txt = createSvgEl('text', {
        x: (Math.cos(rad) * 192).toFixed(2),
        y: (Math.sin(rad) * 192 + 3.2).toFixed(2),
        'text-anchor': 'middle',
        fill: 'var(--al-brass-main)',
        'font-family': 'var(--al-font-serif)',
        'font-size': '8.5',
        'letter-spacing': '0.12em',
        opacity: '0.62'
      });
      txt.textContent = n.l;
      outerTicksLayer.appendChild(txt);
    });

    // 12 sequential diamond starpoints
    for (var s = 0; s < STAR_COUNT; s++) {
      var sRad = (s * 30 - 90) * (Math.PI / 180);
      var sx = Math.cos(sRad) * 144;
      var sy = Math.sin(sRad) * 144;
      var g = createSvgEl('g', {
        class: 'al-star-node',
        transform: 'translate(' + sx.toFixed(2) + ', ' + sy.toFixed(2) + ') scale(1)'
      });
      g.appendChild(createSvgEl('circle', { class: 'al-star-halo', cx: 0, cy: 0, r: 9, filter: 'url(#' + uid + '_starGlow)' }));
      var fl = createSvgEl('g', { class: 'al-star-flare' });
      fl.appendChild(createSvgEl('line', { x1: 0, y1: -11, x2: 0, y2: 11 }));
      fl.appendChild(createSvgEl('line', { x1: -11, y1: 0, x2: 11, y2: 0 }));
      g.appendChild(fl);
      g.appendChild(createSvgEl('path', {
        class: 'al-star-shape',
        d: 'M0 -6.2 L1.8 -1.8 L6.2 0 L1.8 1.8 L0 6.2 L-1.8 1.8 L-6.2 0 L-1.8 -1.8 Z'
      }));
      starsRingLayer.appendChild(g);
      starNodes.push({ el: g, x: sx, y: sy });
    }

    // 24 radial corona rays
    for (var r = 0; r < 24; r++) {
      var rRad = (r * 15) * (Math.PI / 180);
      var isLong = r % 2 === 0;
      coronaRaysLayer.appendChild(createSvgEl('line', {
        x1: (Math.cos(rRad) * 67).toFixed(2),
        y1: (Math.sin(rRad) * 67).toFixed(2),
        x2: (Math.cos(rRad) * (isLong ? 98 : 82)).toFixed(2),
        y2: (Math.sin(rRad) * (isLong ? 98 : 82)).toFixed(2),
        stroke: 'var(--al-brass-bright)',
        'stroke-width': isLong ? '0.65' : '0.4',
        opacity: isLong ? '0.7' : '0.45'
      }));
    }

    // 42 stardust motes
    for (var m = 0; m < 42; m++) {
      var mote = createSvgEl('circle', {
        class: 'al-dust-mote',
        cx: (Math.random() * 1600).toFixed(1),
        cy: (Math.random() * 900).toFixed(1),
        r: (0.6 + Math.random() * 1.4).toFixed(2)
      });
      mote.style.setProperty('--dur', (4.5 + Math.random() * 6.5).toFixed(2) + 's');
      mote.style.setProperty('--delay', (-Math.random() * 8).toFixed(2) + 's');
      mote.style.setProperty('--op-min', (0.06 + Math.random() * 0.14).toFixed(2));
      mote.style.setProperty('--op-max', (0.42 + Math.random() * 0.44).toFixed(2));
      stardustLayer.appendChild(mote);
    }

    var shownPct = 0;
    var targetPct = 8;
    var phaseText = phases[0];
    var customStatus = '';
    var doneRequested = false;
    var doneStartTs = 0;
    var doneStartPct = 0;
    var revealed = false;
    var rafId = 0;
    var revealTimer = 0;

    function isReducedMotion() {
      try {
        var de = document.documentElement;
        if (de && de.getAttribute('data-motion') === 'reduced') return true;
        return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      } catch (_e) {
        return false;
      }
    }

    var reducedInit = isReducedMotion();
    if (reducedInit) {
      root.classList.add('is-reduced');
    }

    function setPhaseLabel(next) {
      if (!statusLine || next === phaseText) return;
      phaseText = next;
      if (isReducedMotion()) {
        statusLine.classList.remove('is-fading');
        statusLine.textContent = next;
        return;
      }
      statusLine.classList.add('is-fading');
      setTimeout(function () {
        if (statusLine) {
          statusLine.textContent = next;
          statusLine.classList.remove('is-fading');
        }
      }, 180);
    }

    function applyVisual(val) {
      var clamped = Math.max(0, Math.min(100, val));
      var p = clamped / 100;
      var intVal = Math.round(clamped);
      if (percentDigits) percentDigits.textContent = intVal < 10 ? ('0' + intVal) : String(intVal);

      if (!customStatus) {
        var nextLabel = clamped < 40 ? phases[0] : (clamped < 90 ? phases[1] : phases[2]);
        setPhaseLabel(nextLabel);
      }

      if (p <= 0.002) {
        moonPhasePath.setAttribute('d', '');
      } else if (p >= 0.998) {
        moonPhasePath.setAttribute('d',
          'M 0 ' + (-MOON_R) + ' A ' + MOON_R + ' ' + MOON_R + ' 0 1 1 0 ' + MOON_R +
          ' A ' + MOON_R + ' ' + MOON_R + ' 0 1 1 0 ' + (-MOON_R) + ' Z');
      } else {
        var rx = Math.abs(MOON_R * Math.cos(Math.PI * p));
        var sweep = p < 0.5 ? 0 : 1;
        moonPhasePath.setAttribute('d',
          'M 0 ' + (-MOON_R) + ' A ' + MOON_R + ' ' + MOON_R + ' 0 0 1 0 ' + MOON_R +
          ' A ' + rx.toFixed(3) + ' ' + MOON_R + ' 0 0 ' + sweep + ' 0 ' + (-MOON_R) + ' Z');
      }

      eclipseCorona.setAttribute('opacity', (0.18 + Math.pow(p, 1.55) * 0.78).toFixed(3));
      eclipseCorona.setAttribute('stroke-width', (0.9 + p * 2.2).toFixed(2));
      lunarAura.setAttribute('r', (104 + p * 44).toFixed(1));
      coronaRaysLayer.setAttribute('opacity', (p > 0.55 ? ((p - 0.55) / 0.45) * 0.78 : 0).toFixed(3));

      for (var k = 0; k < STAR_COUNT; k++) {
        var threshold = ((k + 1) / STAR_COUNT) * 100 - 2.2;
        var lit = clamped >= threshold;
        var st = starNodes[k];
        st.el.classList.toggle('is-lit', lit);
        st.el.setAttribute('transform', 'translate(' + st.x.toFixed(2) + ', ' + st.y.toFixed(2) + ') scale(' + (lit ? 1.18 : 1) + ')');
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function scheduleTick() {
      if (revealed || document.hidden || isReducedMotion() || rafId) return;
      rafId = requestAnimationFrame(tick);
    }

    function triggerReveal() {
      if (revealed) return;
      revealed = true;
      stopLoop();
      clearTimeout(revealTimer);
      var reduced = isReducedMotion();
      revealTimer = setTimeout(function () {
        root.classList.add('is-revealing');
        setTimeout(function () {
          root.classList.add('is-revealed', 'hidden');
        }, reduced ? 140 : 600);
      }, reduced ? 30 : 220);
    }

    function tick() {
      rafId = 0;
      if (revealed || document.hidden) return;
      if (isReducedMotion()) {
        root.classList.add('is-reduced');
        shownPct = doneRequested ? 100 : targetPct;
        applyVisual(shownPct);
        if (doneRequested) triggerReveal();
        return;
      }
      if (doneRequested) {
        var elapsed = performance.now() - doneStartTs;
        var t = Math.min(1, elapsed / 240);
        var eased = 1 - Math.pow(1 - t, 3);
        shownPct = doneStartPct + (100 - doneStartPct) * eased;
        applyVisual(shownPct);
        if (t >= 1) {
          shownPct = 100;
          applyVisual(100);
          triggerReveal();
          return;
        }
        rafId = requestAnimationFrame(tick);
        return;
      }
      if (targetPct < 90) {
        // Gentle trickle so astrolabe feels alive while GLB/shaders compile
        targetPct = Math.min(90, targetPct + 0.35);
      }
      shownPct += (targetPct - shownPct) * 0.14;
      applyVisual(shownPct);
      rafId = requestAnimationFrame(tick);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopLoop();
      } else if (!revealed) {
        if (doneRequested && isReducedMotion()) {
          shownPct = 100;
          applyVisual(100);
          triggerReveal();
        } else {
          scheduleTick();
        }
      }
    });

    applyVisual(reducedInit ? targetPct : 0);
    if (!reducedInit && !document.hidden) {
      rafId = requestAnimationFrame(tick);
    }

    var api = {
      setProgress: function (pct, label) {
        var v = Math.max(0, Math.min(100, Number(pct) || 0));
        if (label) {
          customStatus = String(label);
          setPhaseLabel(customStatus);
        } else {
          customStatus = '';
        }
        if (v >= 100) {
          api.complete();
        } else {
          var reduced = isReducedMotion();
          root.classList.toggle('is-reduced', reduced);
          if (revealed || doneRequested) {
            clearTimeout(revealTimer);
            revealed = false;
            doneRequested = false;
            root.classList.remove('is-revealing', 'is-revealed', 'hidden');
            shownPct = v;
            targetPct = v;
            applyVisual(v);
            stopLoop();
            scheduleTick();
          } else {
            targetPct = Math.max(targetPct, Math.min(96, v));
            if (reduced) {
              shownPct = targetPct;
              applyVisual(shownPct);
            } else {
              scheduleTick();
            }
          }
        }
      },
      setTheme: function (theme) {
        var valid = (theme === 'day' || theme === 'surface') ? 'day' : 'night';
        root.setAttribute('data-loader-theme', valid);
      },
      setLang: function (code) {
        var nextPack = packSet[code] || packSet['en-US'] || packSet['zh-CN'];
        if (!nextPack) return;
        activeLang = code;
        phases = nextPack.phases.slice();
        var zhEl = root.querySelector('.al-brand-zh');
        if (zhEl) zhEl.textContent = nextPack.brand;
        if (!customStatus && statusLine) {
          var nextLabel = shownPct < 40 ? phases[0] : (shownPct < 90 ? phases[1] : phases[2]);
          phaseText = nextLabel;
          statusLine.textContent = nextLabel;
        }
      },
      complete: function (immediate) {
        customStatus = '';
        doneRequested = true;
        doneStartTs = performance.now();
        doneStartPct = shownPct;
        targetPct = 100;
        if (immediate) {
          shownPct = 100;
          applyVisual(100);
          revealed = true;
          stopLoop();
          root.classList.add('is-revealing', 'is-revealed', 'hidden');
        } else if (isReducedMotion()) {
          root.classList.add('is-reduced');
          shownPct = 100;
          applyVisual(100);
          triggerReveal();
        } else if (!revealed) {
          stopLoop();
          scheduleTick();
        }
      },
      fail: function (msg) {
        stopLoop();
        customStatus = String(msg || '初始化异常');
        if (statusLine) {
          statusLine.classList.remove('is-fading');
          statusLine.textContent = customStatus;
        }
      }
    };

    window.setLoadingProgress = api.setProgress;
    window.setLoadingTheme = api.setTheme;
    window.__SNC_ARCANA_LOADER_API = api;
    return api;
  }

  window.SNC_ARCANA_LOADER = { mount: mount };
})();
