/**
 * oracle-closure.js — Phase 4 典籍双页对开 · 占卜闭环模块
 * 1. AI 深度解签 (POST /api/oracle/read，无缝复用官方及自定义供应商/套餐)
 * 2. 占卜历史记录 (localStorage['snc.oracle.history.v1']，最多 30 条，缓存 AI 解读/重览/删除)
 * 3. 一键导出典藏签卡 PNG (1080×1520 纯离线本地 Canvas2D 渲染)
 * 注：已按产品规范彻底移除「化象入画布」入口，保持纯粹的文化赏析与灵感体验。
 */
(function (global) {
  'use strict';

  var LS_HIST = 'snc.oracle.history.v1';
  var MAX_HIST = 30;

  var dom = null;
  var curCtx = null;
  var panelMode = ''; // '' | 'ai' | 'history'
  var aiBusy = false;

  function H(key, fb) {
    try {
      if (global.SNC_HOME_I18N && typeof global.SNC_HOME_I18N.h === 'function') {
        var v = global.SNC_HOME_I18N.h(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fb || key;
  }

  function getLang() {
    try {
      if (global.SNC_HOME_I18N && typeof global.SNC_HOME_I18N.getLang === 'function') {
        return global.SNC_HOME_I18N.getLang();
      }
      return global.localStorage.getItem('snc.lang') || 'zh-CN';
    } catch (_) {
      return 'zh-CN';
    }
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadHistory() {
    try {
      var raw = global.localStorage.getItem(LS_HIST);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (_) {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      global.localStorage.setItem(LS_HIST, JSON.stringify((list || []).slice(0, MAX_HIST)));
    } catch (_) {}
    syncCountBadge();
  }

  function recordDraw(ctx) {
    if (!ctx || !ctx.title) return null;
    var list = loadHistory();
    var now = Date.now();
    var head = list[0];
    if (head && head.title === ctx.title && head.realm === ctx.realm &&
        head.question === (ctx.question || '') && (now - (head.ts || 0)) < 12000) {
      head.orientation = ctx.orientation || head.orientation;
      head.omen = ctx.omen || head.omen;
      saveHistory(list);
      return head;
    }
    var item = {
      id: 'ora_' + now + '_' + Math.random().toString(36).slice(2, 6),
      ts: now,
      world: ctx.world || 'astral',
      realm: ctx.realm === 'inner' ? 'inner' : 'surface',
      deck: ctx.deck || (ctx.realm === 'inner' ? 'yijing64' : 'tarot22'),
      cardId: ctx.cardId || '',
      title: String(ctx.title || '').trim(),
      sub: String(ctx.sub || '').trim(),
      numeral: String(ctx.numeral || '').trim(),
      orientation: String(ctx.orientation || '').trim(),
      keywords: String(ctx.keywords || '').trim(),
      verse: String(ctx.verse || '').trim(),
      omen: String(ctx.omen || '').trim(),
      question: String(ctx.question || '').trim(),
      bits: Array.isArray(ctx.bits) ? ctx.bits.slice(0, 6) : null,
      aiReading: String(ctx.aiReading || '').trim(),
      aiMeta: String(ctx.aiMeta || '').trim()
    };
    list.unshift(item);
    saveHistory(list);
    return item;
  }

  function updateHistoryReading(id, reading, meta) {
    if (!id) return;
    var list = loadHistory();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        list[i].aiReading = reading;
        list[i].aiMeta = meta || '';
        saveHistory(list);
        break;
      }
    }
  }

  function formatTs(ts) {
    var d = new Date(ts || Date.now());
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function showToast(msg) {
    if (typeof global.s8Toast === 'function') {
      global.s8Toast(msg);
      return;
    }
    var t = document.getElementById('toast');
    if (t) {
      t.textContent = msg;
      t.classList.add('on', 'show');
      clearTimeout(t._oraTimer);
      t._oraTimer = setTimeout(function () { t.classList.remove('on', 'show'); }, 2400);
    }
  }

  /* ── 100% 离线 Canvas2D 典藏签卡 PNG 导出 (1080×1520) ────────────────── */
  function wrapLines(ctx, text, maxW, maxLines) {
    var str = String(text || '').replace(/\r/g, '').trim();
    if (!str) return [];
    var paras = str.split('\n');
    var lines = [];
    for (var p = 0; p < paras.length; p++) {
      var line = '';
      var chars = Array.from(paras[p]);
      for (var i = 0; i < chars.length; i++) {
        var test = line + chars[i];
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = chars[i];
          if (maxLines && lines.length >= maxLines) break;
        } else {
          line = test;
        }
      }
      if (line && (!maxLines || lines.length < maxLines)) lines.push(line);
      if (maxLines && lines.length >= maxLines) break;
    }
    return lines;
  }

  function renderShareCardCanvas(entry) {
    var W = 1080, Hh = 1520;
    var c = document.createElement('canvas');
    c.width = W;
    c.height = Hh;
    var g = c.getContext('2d');
    var isInner = entry.realm === 'inner';
    var zh = /^zh/i.test(getLang());

    var bg = g.createLinearGradient(0, 0, W, Hh);
    if (isInner) {
      bg.addColorStop(0, '#101526');
      bg.addColorStop(0.52, '#0a0e19');
      bg.addColorStop(1, '#060810');
    } else {
      bg.addColorStop(0, '#fcfaf5');
      bg.addColorStop(0.55, '#f3efe6');
      bg.addColorStop(1, '#eae4d7');
    }
    g.fillStyle = bg;
    g.fillRect(0, 0, W, Hh);

    var aura = g.createRadialGradient(W / 2, 490, 20, W / 2, 490, 380);
    if (isInner) {
      aura.addColorStop(0, 'rgba(229, 199, 133, 0.16)');
      aura.addColorStop(0.6, 'rgba(130, 110, 210, 0.07)');
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    } else {
      aura.addColorStop(0, 'rgba(197, 160, 89, 0.18)');
      aura.addColorStop(0.6, 'rgba(140, 111, 56, 0.05)');
      aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
    }
    g.fillStyle = aura;
    g.fillRect(0, 0, W, Hh);

    var gold = isInner ? '#e5c785' : '#8c6f38';
    var goldDim = isInner ? 'rgba(229, 199, 133, 0.36)' : 'rgba(140, 111, 56, 0.34)';
    var ink = isInner ? '#f3f5fa' : '#181d28';
    var inkSub = isInner ? 'rgba(226, 232, 245, 0.72)' : 'rgba(24, 29, 40, 0.68)';

    g.strokeStyle = goldDim;
    g.lineWidth = 2;
    g.strokeRect(46, 46, W - 92, Hh - 92);
    g.strokeStyle = isInner ? 'rgba(229, 199, 133, 0.20)' : 'rgba(140, 111, 56, 0.18)';
    g.lineWidth = 1;
    g.strokeRect(62, 62, W - 124, Hh - 124);

    [[46, 46], [W - 46, 46], [46, Hh - 46], [W - 46, Hh - 46]].forEach(function (pt) {
      g.save();
      g.translate(pt[0], pt[1]);
      g.rotate(Math.PI / 4);
      g.fillStyle = gold;
      g.fillRect(-5, -5, 10, 10);
      g.restore();
    });

    var now = new Date(entry.ts || Date.now());
    var moonStr = '';
    if (global.SNC_ASTRO && typeof global.SNC_ASTRO.getMoonPhase === 'function') {
      var mp = global.SNC_ASTRO.getMoonPhase(now);
      moonStr = (zh ? mp.nameZh : mp.nameEn) + ' ' + mp.illuminationPct + '%';
    }
    g.fillStyle = gold;
    g.font = '500 24px "Cormorant Garamond", Georgia, serif';
    g.textAlign = 'center';
    var topEyebrow = (isInner ? 'NOCTURNUM · 宵仪演卦' : 'DIURNUM · 昼仪星占') + (moonStr ? '  ·  ' + moonStr : '');
    g.fillText(topEyebrow, W / 2, 126);

    g.fillStyle = inkSub;
    g.font = '400 20px ui-monospace, Consolas, monospace';
    g.fillText(formatTs(entry.ts), W / 2, 162);

    var cy = 440;
    g.strokeStyle = goldDim;
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(W / 2, cy, 178, 0, Math.PI * 2); g.stroke();
    g.setLineDash([6, 8]);
    g.beginPath(); g.arc(W / 2, cy, 150, 0, Math.PI * 2); g.stroke();
    g.setLineDash([]);

    if (Array.isArray(entry.bits) && entry.bits.length === 6) {
      g.fillStyle = gold;
      for (var bi = 0; bi < 6; bi++) {
        var by = (cy + 85) - bi * 34;
        if (entry.bits[bi]) {
          g.fillRect(W / 2 - 92, by - 7, 184, 14);
        } else {
          g.fillRect(W / 2 - 92, by - 7, 76, 14);
          g.fillRect(W / 2 + 16, by - 7, 76, 14);
        }
      }
    } else {
      g.fillStyle = gold;
      g.font = '300 94px "Cormorant Garamond", Georgia, serif';
      g.fillText(entry.numeral || '✦', W / 2, cy + 32);
    }

    g.fillStyle = ink;
    g.font = '600 54px "Songti SC", "Noto Serif SC", Georgia, serif';
    g.fillText(entry.title || '—', W / 2, 706);

    if (entry.sub) {
      g.fillStyle = gold;
      g.font = '400 26px "Cormorant Garamond", "Noto Serif SC", serif';
      g.fillText(entry.sub, W / 2, 756);
    }

    var metaTag = [entry.orientation, entry.keywords].filter(Boolean).join('  ·  ');
    if (metaTag) {
      g.fillStyle = inkSub;
      g.font = '400 24px "Noto Serif SC", Georgia, serif';
      g.fillText(metaTag.slice(0, 44), W / 2, 804);
    }

    g.strokeStyle = goldDim;
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(220, 844); g.lineTo(W - 220, 844); g.stroke();

    var y = 900;
    if (entry.question) {
      g.fillStyle = gold;
      g.font = '500 24px "Noto Serif SC", Georgia, serif';
      var qLines = wrapLines(g, '「' + entry.question + '」', W - 220, 2);
      qLines.forEach(function (ln) {
        g.fillText(ln, W / 2, y);
        y += 38;
      });
      y += 14;
    }

    var bodyTxt = entry.aiReading || [entry.verse, entry.omen].filter(Boolean).join('\n');
    g.fillStyle = ink;
    g.font = '400 26px "Noto Serif SC", Georgia, serif';
    var bLines = wrapLines(g, bodyTxt, W - 210, 9);
    bLines.forEach(function (ln) {
      g.fillText(ln, W / 2, y);
      y += 42;
    });

    g.fillStyle = inkSub;
    g.font = '400 18px "Noto Sans SC", system-ui, sans-serif';
    g.fillText(H('ora.disclaimer', '仅供创作灵感与文化赏析 · 非现实决策依据'), W / 2, Hh - 118);

    g.fillStyle = gold;
    g.font = '500 20px "Cormorant Garamond", Georgia, serif';
    g.fillText('INFINITE CANVAS  ·  无限画布', W / 2, Hh - 82);

    return c;
  }

  function exportShareCard() {
    if (!curCtx) return;
    try {
      var canvas = renderShareCardCanvas(curCtx);
      var url = canvas.toDataURL('image/png');
      var a = document.createElement('a');
      var d = new Date();
      var p = function (n) { return String(n).padStart(2, '0'); };
      a.download = 'infinite-canvas-oracle-' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + '.png';
      a.href = url;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(H('ora.shareSaved', '典藏签卡已保存为 PNG'));
    } catch (_) {
      showToast(H('ora.aiFail', '导出失败'));
    }
  }

  /* ── AI 深度解签请求 ──────────────────────────────────────────────────── */
  function requestAiReading() {
    if (!curCtx || aiBusy) return;
    if (curCtx.aiReading) {
      openPanel('ai');
      return;
    }
    aiBusy = true;
    openPanel('ai');
    renderPanel();

    var payload = {
      question: curCtx.question || '',
      cardTitle: curCtx.title || '',
      cardSub: curCtx.sub || '',
      realm: curCtx.realm || 'surface',
      orientation: curCtx.orientation || '',
      keywords: curCtx.keywords || '',
      omen: [curCtx.verse, curCtx.omen].filter(Boolean).join(' '),
      lang: getLang()
    };

    fetch('/api/oracle/read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return { ok: false, code: 'server' }; });
    }).then(function (data) {
      aiBusy = false;
      if (data && data.ok && data.reading) {
        curCtx.aiReading = String(data.reading).trim();
        curCtx.aiMeta = [data.provider, data.model].filter(Boolean).join(' · ');
        updateHistoryReading(curCtx.id, curCtx.aiReading, curCtx.aiMeta);
      } else if (data && (data.code === 'no_text_key' || data.code === 'missing')) {
        curCtx._aiErr = H('ora.aiNoKey', '尚未配置文本模型密钥，请前往画布「设置 → 模型与密钥」配置后即可启用 AI 深度解签。');
      } else {
        curCtx._aiErr = (data && data.error) || H('ora.aiFail', 'AI 解签暂不可用，请稍后重试或检查模型密钥。');
      }
      renderPanel();
    }).catch(function () {
      aiBusy = false;
      curCtx._aiErr = H('ora.aiFail', 'AI 解签暂不可用，请稍后重试或检查模型密钥。');
      renderPanel();
    });
  }

  /* ── DOM 构建与典籍双页对开渲染 ────────────────────────────────────────── */
  function ensureDom() {
    if (dom) return dom;
    var dock = document.createElement('div');
    dock.id = 'sncOraDock';
    dock.className = 'snc-ora-dock';
    dock.innerHTML =
      '<button type="button" class="snc-ora-btn is-primary" id="sncOraAiBtn">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.2 6.2L20 11l-5.8 2.2L12 20l-2.2-6.8L4 11l5.8-1.8z"/></svg>' +
        '<span id="sncOraAiLbl"></span>' +
      '</button>' +
      '<button type="button" class="snc-ora-btn" id="sncOraShareBtn">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2"/></svg>' +
        '<span id="sncOraShareLbl"></span>' +
      '</button>' +
      '<button type="button" class="snc-ora-btn" id="sncOraHistBtn">' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>' +
        '<span id="sncOraHistLbl"></span>' +
        '<span class="snc-ora-count" id="sncOraHistCnt">0</span>' +
      '</button>';

    var panel = document.createElement('aside');
    panel.id = 'sncOraPanel';
    panel.className = 'snc-ora-panel';
    panel.setAttribute('role', 'region');
    panel.innerHTML =
      '<div class="snc-ora-hd">' +
        '<div class="snc-ora-tabs" role="tablist">' +
          '<button type="button" class="snc-ora-tab" id="sncOraTabAi" data-ora-tab="ai"></button>' +
          '<button type="button" class="snc-ora-tab" id="sncOraTabHist" data-ora-tab="history"></button>' +
        '</div>' +
        '<div class="snc-ora-hd-acts">' +
          '<button type="button" class="snc-ora-mini" id="sncOraClearBtn" hidden></button>' +
          '<button type="button" class="snc-ora-x" id="sncOraCloseBtn" aria-label="Close">×</button>' +
        '</div>' +
      '</div>' +
      '<div class="snc-ora-folio-head">' +
        '<div class="snc-ora-eyebrow" id="sncOraEyebrow">ARCANA · READING</div>' +
        '<h3 class="snc-ora-title" id="sncOraPanelTitle"></h3>' +
      '</div>' +
      '<div class="snc-ora-body" id="sncOraPanelBody"></div>' +
      '<div class="snc-ora-foot">' +
        '<div class="snc-ora-disc" id="sncOraDisc"></div>' +
      '</div>';

    document.body.appendChild(dock);
    document.body.appendChild(panel);

    dom = {
      dock: dock,
      panel: panel,
      aiBtn: document.getElementById('sncOraAiBtn'),
      aiLbl: document.getElementById('sncOraAiLbl'),
      shareBtn: document.getElementById('sncOraShareBtn'),
      shareLbl: document.getElementById('sncOraShareLbl'),
      histBtn: document.getElementById('sncOraHistBtn'),
      histLbl: document.getElementById('sncOraHistLbl'),
      histCnt: document.getElementById('sncOraHistCnt'),
      tabAi: document.getElementById('sncOraTabAi'),
      tabHist: document.getElementById('sncOraTabHist'),
      eyebrow: document.getElementById('sncOraEyebrow'),
      pTitle: document.getElementById('sncOraPanelTitle'),
      pBody: document.getElementById('sncOraPanelBody'),
      pDisc: document.getElementById('sncOraDisc'),
      clearBtn: document.getElementById('sncOraClearBtn'),
      closeBtn: document.getElementById('sncOraCloseBtn')
    };

    dom.aiBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (panelMode === 'ai' && dom.panel.classList.contains('open')) closePanel();
      else requestAiReading();
    });
    dom.shareBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      exportShareCard();
    });
    dom.histBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (panelMode === 'history' && dom.panel.classList.contains('open')) closePanel();
      else openPanel('history');
    });
    dom.tabAi.addEventListener('click', function (e) {
      e.stopPropagation();
      requestAiReading();
    });
    dom.tabHist.addEventListener('click', function (e) {
      e.stopPropagation();
      openPanel('history');
    });
    dom.closeBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      closePanel();
    });
    dom.clearBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      saveHistory([]);
      renderPanel();
    });

    dom.pBody.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-ora-act]') : null;
      if (!btn) return;
      e.stopPropagation();
      var act = btn.getAttribute('data-ora-act');
      var id = btn.getAttribute('data-ora-id');
      var list = loadHistory();
      var hit = list.filter(function (x) { return x.id === id; })[0];
      if (act === 'del') {
        saveHistory(list.filter(function (x) { return x.id !== id; }));
        renderPanel();
      } else if (act === 'reopen' && hit) {
        curCtx = Object.assign({}, hit);
        if (hit.aiReading) {
          openPanel('ai');
        } else if (global.AstralCardSlots && typeof global.AstralCardSlots.openModal === 'function') {
          global.AstralCardSlots.openModal(hit.cardId || hit.title, { realm: hit.realm, question: hit.question });
        }
      }
    });

    return dom;
  }

  function syncLabels() {
    if (!dom) return;
    dom.aiLbl.textContent = H('ora.aiRead', 'AI 深度解签');
    dom.shareLbl.textContent = H('ora.shareCard', '导出签卡');
    dom.histLbl.textContent = H('ora.history', '历史签录');
    dom.tabAi.textContent = H('ora.aiDone', 'AI 解读');
    dom.tabHist.textContent = H('ora.history', '历史签录');
    dom.clearBtn.textContent = H('ora.histClear', '清空');
    dom.pDisc.textContent = H('ora.disclaimer', '仅供创作灵感与文化赏析 · 非现实决策依据');
    syncCountBadge();
  }

  function syncCountBadge() {
    if (!dom) return;
    dom.histCnt.textContent = String(loadHistory().length);
  }

  function openPanel(mode) {
    ensureDom();
    panelMode = mode;
    dom.panel.dataset.realm = (curCtx && curCtx.realm === 'surface') ? 'surface' : 'inner';
    dom.aiBtn.classList.toggle('is-on', mode === 'ai');
    dom.histBtn.classList.toggle('is-on', mode === 'history');
    dom.tabAi.classList.toggle('is-on', mode === 'ai');
    dom.tabHist.classList.toggle('is-on', mode === 'history');
    document.body.classList.add('snc-ora-spread-open');
    renderPanel();
    dom.panel.classList.add('open');
  }

  function closePanel() {
    if (!dom) return;
    panelMode = '';
    dom.panel.classList.remove('open');
    document.body.classList.remove('snc-ora-spread-open');
    dom.aiBtn.classList.remove('is-on');
    dom.histBtn.classList.remove('is-on');
  }

  function renderPanel() {
    if (!dom || !panelMode) return;
    syncLabels();
    if (panelMode === 'ai') {
      dom.eyebrow.textContent = (curCtx && curCtx.realm === 'inner') ? 'NOCTURNUM · CODEX READING' : 'DIURNUM · ARCANA READING';
      dom.pTitle.textContent = (curCtx && curCtx.title) ? curCtx.title : H('ora.aiDone', 'AI 解读');
      dom.clearBtn.hidden = true;

      if (aiBusy) {
        dom.pBody.innerHTML = '<div class="snc-ora-empty">' + esc(H('ora.aiLoading', '正在凝神解签…')) + '</div>';
      } else if (curCtx && curCtx.aiReading) {
        dom.pBody.innerHTML =
          '<div class="snc-ora-reading">' + esc(curCtx.aiReading) + '</div>' +
          (curCtx.aiMeta ? '<div class="snc-ora-meta"><span>' + esc(curCtx.aiMeta) + '</span><span>' + esc(formatTs(curCtx.ts)) + '</span></div>' : '');
      } else {
        dom.pBody.innerHTML = '<div class="snc-ora-reading">' + esc((curCtx && curCtx._aiErr) || H('ora.aiNoKey', '尚未配置文本模型密钥')) + '</div>';
      }
      return;
    }

    var list = loadHistory();
    dom.eyebrow.textContent = 'ARCHIVUM · ' + list.length;
    dom.pTitle.textContent = H('ora.histTitle', '近期启占记录');
    dom.clearBtn.hidden = list.length === 0;
    if (!list.length) {
      dom.pBody.innerHTML = '<div class="snc-ora-empty">' + esc(H('ora.histEmpty', '尚无启占记录')) + '</div>';
      return;
    }
    dom.pBody.innerHTML = '<div class="snc-ora-hlist">' + list.map(function (it) {
      var qStr = it.question || H('ora.noQuestion', '（静心随缘启占）');
      var badge = it.orientation ? (' · ' + it.orientation) : '';
      return '<div class="snc-ora-hitem">' +
        '<div class="snc-ora-hitem-top">' +
          '<span class="snc-ora-hitem-title">' + esc(it.title + badge) + '</span>' +
          '<span class="snc-ora-hitem-time">' + esc(formatTs(it.ts)) + '</span>' +
        '</div>' +
        '<div class="snc-ora-hitem-q">' + esc(qStr) + '</div>' +
        '<div class="snc-ora-hitem-acts">' +
          '<button type="button" class="snc-ora-mini" data-ora-act="reopen" data-ora-id="' + esc(it.id) + '">' + esc(H('ora.histReopen', '重览')) + '</button>' +
          '<button type="button" class="snc-ora-mini" data-ora-act="del" data-ora-id="' + esc(it.id) + '">' + esc(H('ora.histDelete', '删除')) + '</button>' +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function attach(ctx) {
    ensureDom();
    var saved = recordDraw(ctx);
    curCtx = saved ? Object.assign({}, saved) : Object.assign({}, ctx || {});
    curCtx._aiErr = '';
    dom.dock.dataset.realm = curCtx.realm === 'surface' ? 'surface' : 'inner';
    syncLabels();
    dom.dock.classList.add('open');
    if (panelMode) renderPanel();
  }

  function detach() {
    if (!dom) return;
    closePanel();
    dom.dock.classList.remove('open');
    curCtx = null;
  }

  global.SNC_ORACLE_CLOSURE = {
    attach: attach,
    detach: detach,
    getHistory: loadHistory,
    clearHistory: function () { saveHistory([]); renderPanel(); },
    exportShareCard: exportShareCard,
    requestAiReading: requestAiReading,
    openHistory: function () { openPanel('history'); },
    renderShareCardCanvas: renderShareCardCanvas
  };
})(window);
