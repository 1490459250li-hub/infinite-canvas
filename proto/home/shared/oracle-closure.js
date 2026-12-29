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
  var pendingMeta = null;
  var soloOpen = false;
  var panelMode = ''; // '' | 'chart' | 'ai' | 'history'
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
      oracleType: ctx.oracleType || (ctx.realm === 'inner' ? 'liuyao' : 'tarot'),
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
      movingIndices: Array.isArray(ctx.movingIndices) ? ctx.movingIndices.slice(0, 6) : [],
      omikujiSlipNum: ctx.omikuji && ctx.omikuji.slip ? ctx.omikuji.slip.num : (ctx.omikujiSlipNum || 0),
      sajuInput: ctx.saju && ctx.saju.input ? {
        year: ctx.saju.input.year, month: ctx.saju.input.month, day: ctx.saju.input.day,
        hour: ctx.saju.input.hour, minute: ctx.saju.input.minute,
        unknownTime: Boolean(ctx.saju.input.unknownTime),
        gender: ctx.saju.input.gender,
        cityId: ctx.saju.input.city ? ctx.saju.input.city.id : 'seoul',
        trueSolar: Boolean(ctx.saju.input.trueSolar),
        yajasi: Boolean(ctx.saju.input.yajasi)
      } : (ctx.sajuInput || null),
      tarotSpreadInput: ctx.tarotSpread ? {
        spreadCount: ctx.tarotSpread.spreadCount,
        scheme: ctx.scheme || 'c1',
        picks: (ctx.tarotSpread.picks || []).map(function (pk) {
          return { cardId: pk.card ? pk.card.id : 'm00', reversed: Boolean(pk.reversed) };
        })
      } : (ctx.tarotSpreadInput || null),
      isDaily: Boolean(ctx.isDaily),
      streak: Number(ctx.streak) || 0,
      chartSummary: String(ctx.chartSummary || '').trim(),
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

  function formatJstTs(ts) {
    var d = new Date((ts || Date.now()) + 9 * 3600000);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return 'JST ' + d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }

  function formatKstTs(ts) {
    var d = new Date((ts || Date.now()) + 9 * 3600000);
    var p = function (n) { return String(n).padStart(2, '0'); };
    return 'KST ' + d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + ' ' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
  }

  function localizeMoonName(mp, lang) {
    if (!mp) return '';
    var c = String(lang || '').toLowerCase();
    if (c.indexOf('zh') === 0) return mp.nameZh;
    var JA_MOON = {
      new_moon: '新月', waxing_crescent: '三日月', first_quarter: '上弦の月', waxing_gibbous: '十三夜月',
      full_moon: '満月', waning_gibbous: '居待月', last_quarter: '下弦の月', waning_crescent: '有明の月'
    };
    var KO_MOON = {
      new_moon: '삭월', waxing_crescent: '초승달', first_quarter: '상현달', waxing_gibbous: '상현망',
      full_moon: '보름달', waning_gibbous: '하현망', last_quarter: '하현달', waning_crescent: '그믐달'
    };
    if (c.indexOf('ja') === 0 && JA_MOON[mp.phaseKey]) return JA_MOON[mp.phaseKey];
    if (c.indexOf('ko') === 0 && KO_MOON[mp.phaseKey]) return KO_MOON[mp.phaseKey];
    return mp.nameEn;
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
    var isOmikuji = entry.oracleType === 'omikuji';
    var isSaju = entry.oracleType === 'saju';
    var isTarotSpread = entry.oracleType === 'tarot_spread' && entry.tarotSpread;
    if (isOmikuji) {
      bg.addColorStop(0, '#f9f7f3');
      bg.addColorStop(0.55, '#f3efe8');
      bg.addColorStop(1, '#ece7de');
      isInner = false;
    } else if (isTarotSpread) {
      bg.addColorStop(0, '#121625');
      bg.addColorStop(0.55, '#0b0e18');
      bg.addColorStop(1, '#070911');
      isInner = true;
    } else if (isInner) {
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

    var lang = getLang();
    var isJa = /^ja/i.test(lang);
    var isKo = /^ko/i.test(lang);
    var zh = /^zh/i.test(lang);
    var now = new Date(entry.ts || Date.now());
    var moonStr = '';
    if (global.SNC_ASTRO && typeof global.SNC_ASTRO.getMoonPhase === 'function') {
      var mp = global.SNC_ASTRO.getMoonPhase(now);
      moonStr = localizeMoonName(mp, lang) + ' ' + mp.illuminationPct + '%';
    }
    g.fillStyle = gold;
    g.font = '500 24px "Cormorant Garamond", Georgia, serif';
    g.textAlign = 'center';
    var topEyebrow;
    if (isOmikuji) {
      topEyebrow = (isJa ? 'OMIKUJI · 和紙朱印御神籤' : (isKo ? 'OMIKUJI · 화지 주인 오미쿠지' : (zh ? 'OMIKUJI · 和纸朱印御神签' : 'OMIKUJI · SHRINE FORTUNE'))) + (moonStr ? '  ·  ' + moonStr : '');
    } else if (isSaju) {
      topEyebrow = (isKo ? 'MANSEORYEOK · 사주 만세력' : (isJa ? 'MANSEORYEOK · 四柱万世暦' : (zh ? 'BAZI · 四柱八字命盘' : 'MANSEORYEOK · FOUR PILLARS'))) + (moonStr ? '  ·  ' + moonStr : '');
    } else if (isTarotSpread) {
      topEyebrow = 'RIDER–WAITE–SMITH 1909 · ' + (entry.tarotSpread.spreadTitle || 'TAROT SPREAD') + (moonStr ? '  ·  ' + moonStr : '');
    } else {
      topEyebrow = ((isInner ? (zh ? 'NOCTURNUM · 宵仪演卦' : 'NOCTURNUM · I CHING') : (zh ? 'DIURNUM · 昼仪星占' : 'DIURNUM · ARCANA')) + (moonStr ? '  ·  ' + moonStr : ''));
    }
    g.fillText(topEyebrow, W / 2, 126);

    g.fillStyle = inkSub;
    g.font = '400 20px ui-monospace, Consolas, monospace';
    g.fillText(isOmikuji ? formatJstTs(entry.ts) : ((isSaju && isKo) ? formatKstTs(entry.ts) : formatTs(entry.ts)), W / 2, 162);

    /* ── Stage D 专属：1080×1520 78 张 1909 公版韦特塔罗全牌阵典藏海报 ── */
    if (isTarotSpread) {
      var ts = entry.tarotSpread;
      var picks = ts.picks || [];
      var imgMap = ts._imgMap || {};

      function drawRwsCard(x, y, cw, ch, pk, rotate90) {
        if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.drawCelestialCardOnCanvas === 'function' && pk && pk.card) {
          global.SNC_TAROT_CELESTIAL.drawCelestialCardOnCanvas(g, pk.card, x, y, cw, ch, {
            rotate90: rotate90, reversed: Boolean(pk.reversed), isLight: !isInner
          });
        } else {
          g.save();
          g.translate(x, y);
          if (rotate90) g.rotate(Math.PI / 2);
          g.fillStyle = '#0d111e';
          g.fillRect(-cw / 2, -ch / 2, cw, ch);
          var im = pk && pk.card ? imgMap[pk.card.id] : null;
          if (im && im.complete && im.naturalWidth > 0) {
            g.save();
            if (pk.reversed) g.rotate(Math.PI);
            g.drawImage(im, -cw / 2 + 3, -ch / 2 + 3, cw - 6, ch - 6);
            g.restore();
          } else {
            g.fillStyle = gold;
            g.font = '600 20px Georgia, serif';
            g.textAlign = 'center';
            g.fillText(pk && pk.card ? pk.card.roman : '✦', 0, 7);
          }
          g.strokeStyle = gold;
          g.lineWidth = 1.8;
          g.strokeRect(-cw / 2, -ch / 2, cw, ch);
          g.restore();
        }
        // 牌位数字角标始终在未旋转坐标系正立渲染（杜绝 2 号横越牌数字侧倒）
        var bx = rotate90 ? (x - ch / 2 + 4) : (x - cw / 2 + 4);
        var by = rotate90 ? (y - cw / 2 + 4) : (y - ch / 2 + 4);
        g.save();
        g.fillStyle = 'rgba(11, 14, 24, 0.90)';
        g.fillRect(bx, by, 24, 22);
        g.strokeStyle = 'rgba(229, 199, 133, 0.52)';
        g.lineWidth = 0.8;
        g.strokeRect(bx, by, 24, 22);
        g.fillStyle = '#f4e0b5';
        g.font = '700 13px ui-monospace, Consolas, monospace';
        g.textAlign = 'center';
        g.fillText(String((pk ? pk.slotIndex : 0) + 1), bx + 12, by + 15.5);
        g.restore();
      }

      // 阵图区域框（y: 196..816）
      g.strokeStyle = goldDim;
      g.lineWidth = 1.1;
      g.strokeRect(86, 196, W - 172, 620);

      if (picks.length >= 10) {
        // 正宗凯尔特十字：左十字 (1-6, 2号横压90°) + 虚线分隔 + 右权杖柱 (7-10自下而上)
        var cx = 432, cyC = 508, cw = 112, ch = 186;
        drawRwsCard(cx, cyC - 196, cw, ch, picks[4], false); // 5 顶冠
        drawRwsCard(cx, cyC + 196, cw, ch, picks[2], false); // 3 根基
        drawRwsCard(cx - 178, cyC, cw, ch, picks[3], false); // 4 过往
        drawRwsCard(cx + 178, cyC, cw, ch, picks[5], false); // 6 未来
        drawRwsCard(cx, cyC, cw, ch, picks[0], false);       // 1 现状
        drawRwsCard(cx + 4, cyC + 6, cw * 0.92, ch * 0.92, picks[1], true); // 2 横越 90°
        // 典籍细金虚线分隔十字与权杖柱
        g.save();
        g.strokeStyle = 'rgba(229, 199, 133, 0.24)';
        g.lineWidth = 1;
        g.setLineDash([5, 6]);
        g.beginPath();
        g.moveTo(732, 224);
        g.lineTo(732, 790);
        g.stroke();
        g.restore();
        // 右侧权杖柱 7→10（自下而上）
        var sx = 836, sw = 88, sh = 142;
        drawRwsCard(sx, 730, sw, sh, picks[6], false); // 7
        drawRwsCard(sx, 582, sw, sh, picks[7], false); // 8
        drawRwsCard(sx, 434, sw, sh, picks[8], false); // 9
        drawRwsCard(sx, 286, sw, sh, picks[9], false); // 10
      } else if (picks.length === 5) {
        var cx5 = W / 2, cy5 = 506, cw5 = 110, ch5 = 182;
        drawRwsCard(cx5, cy5 - 194, cw5, ch5, picks[3], false); // top
        drawRwsCard(cx5, cy5 + 194, cw5, ch5, picks[4], false); // bottom
        drawRwsCard(cx5 - 204, cy5, cw5, ch5, picks[1], false); // left
        drawRwsCard(cx5 + 204, cy5, cw5, ch5, picks[2], false); // right
        drawRwsCard(cx5, cy5, cw5, ch5, picks[0], false);       // center
      } else {
        var nC = picks.length || 1;
        var cwS = nC === 1 ? 240 : 184;
        var chS = nC === 1 ? 404 : 310;
        var gapS = nC === 1 ? 0 : 230;
        var sx0 = W / 2 - ((nC - 1) * gapS) / 2;
        for (var si = 0; si < nC; si++) {
          drawRwsCard(sx0 + si * gapS, 506, cwS, chS, picks[si], false);
        }
      }

      // 下半区：问卜题签 + 全牌位清单（2列对称对齐）+ 矿物四元素比例条
      var ty = 864;
      if (entry.question) {
        var qClean = String(entry.question).trim().slice(0, 34);
        if (zh) qClean = qClean.replace(/\?/g, '？');
        g.fillStyle = gold;
        g.font = '500 24px "Noto Serif SC", "Noto Serif JP", "Noto Serif KR", Georgia, serif';
        g.textAlign = 'center';
        g.fillText('「' + qClean + '」', W / 2, ty);
        ty += 42;
      }

      // 牌位名称网格（两列对称平衡，每列最多 5 行）
      var cols = picks.length >= 5 ? 2 : 1;
      var rowsPerCol = Math.ceil(picks.length / cols);
      g.font = '400 18px "Noto Serif SC", "Noto Serif JP", "Noto Serif KR", Georgia, serif';
      for (var li = 0; li < picks.length; li++) {
        var pkL = picks[li];
        if (!pkL || !pkL.card) continue;
        var colI = cols === 2 ? Math.floor(li / rowsPerCol) : 0;
        var rowI = cols === 2 ? (li % rowsPerCol) : li;
        var lx = cols === 2 ? (colI === 0 ? 104 : 584) : 160;
        var ly = ty + rowI * 38;
        var oriTxt = pkL.reversed
          ? (isJa ? '逆' : (isKo ? '역' : (zh ? '逆' : 'Rev')))
          : (isJa ? '正' : (isKo ? '정' : (zh ? '正' : 'Up')));
        var rawSlot = pkL.slotLabel.replace(/^[①-⑩\d\s·]+/, '');
        var slotShort = rawSlot.length > 13 ? (rawSlot.slice(0, 12) + '…') : rawSlot;
        g.textAlign = 'left';
        g.fillStyle = gold;
        g.fillText((li + 1) + '. ' + slotShort, lx, ly);
        g.fillStyle = ink;
        var cNm = pkL.card.name;
        if (cNm.length > 20) cNm = cNm.slice(0, 19) + '…';
        g.fillText(cNm + ' (' + oriTxt + ')', lx + 158, ly);
      }

      // 四元素矿物比例条
      var elTop = Math.max(ty + rowsPerCol * 38 + 26, 1188);
      g.strokeStyle = goldDim;
      g.lineWidth = 1.1;
      g.beginPath(); g.moveTo(104, elTop - 16); g.lineTo(W - 104, elTop - 16); g.stroke();
      var segW = (W - 208) / 4;
      for (var eiT = 0; eiT < ts.elements.length; eiT++) {
        var elT = ts.elements[eiT];
        var ex = 104 + eiT * segW;
        g.textAlign = 'left';
        g.fillStyle = elT.color;
        g.font = '600 19px "Noto Sans SC", "Noto Sans KR", sans-serif';
        g.fillText(elT.label + ' ' + elT.count + ' (' + elT.pct + '%)', ex, elTop + 14);
        g.fillStyle = 'rgba(229, 199, 133, 0.12)';
        g.fillRect(ex, elTop + 26, segW - 22, 8);
        if (elT.count > 0) {
          g.fillStyle = elT.color;
          g.fillRect(ex, elTop + 26, Math.max(8, Math.round((segW - 22) * elT.pct / 100)), 8);
        }
      }

      g.textAlign = 'center';
      g.fillStyle = inkSub;
      g.font = '400 18px "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", system-ui, sans-serif';
      g.fillText(H('ora.disclaimer', '仅供创作灵感与文化赏析 · 非现实决策依据'), W / 2, Hh - 114);
      g.fillStyle = gold;
      g.font = '500 20px "Cormorant Garamond", "Noto Serif JP", "Noto Serif KR", Georgia, serif';
      var brandFootT = isJa
        ? 'INFINITE CANVAS  ·  無限キャンバス'
        : (isKo ? 'INFINITE CANVAS  ·  인피니트 캔버스' : (zh ? 'INFINITE CANVAS  ·  无限画布' : 'INFINITE CANVAS'));
      g.fillText(brandFootT, W / 2, Hh - 78);
      return c;
    }

    var cy = 408;

    // 动态对齐核心展示数据，彻底杜绝过时字段或跨语种中文残留
    var dispTitle = entry.title || '—';
    var dispSub = entry.sub || '';
    var dispOrient = entry.orientation || '';
    var dispKw = entry.keywords || '';
    var dispVerse = entry.verse || '';
    var dispOmen = entry.omen || '';

    if (isOmikuji && entry.omikuji && entry.omikuji.slip) {
      var oSl = entry.omikuji.slip, oRk = entry.omikuji.rokuyo, oNs = entry.omikuji.nineStar;
      var oTier = isJa ? oSl.tier.ja : (isKo ? oSl.tier.ko : (zh ? oSl.tier.zh : oSl.tier.ja));
      var oRkLbl = isJa ? oRk.ja : (isKo ? oRk.ko : (zh ? oRk.zh : oRk.en));
      var oNsLbl = isJa ? oNs.day.ja : (isKo ? oNs.day.ko : (zh ? oNs.day.zh : oNs.day.en));
      var oRkHr = isJa ? oRk.hoursJa : (isKo ? oRk.hoursKo : (zh ? oRk.hoursZh : oRk.hoursEn));
      dispTitle = oSl.numKanji + ' · ' + oTier;
      dispSub = oRkLbl + ' · ' + oNsLbl;
      dispOrient = isJa ? '' : oSl.tier.en;
      dispKw = oRkHr;
      dispVerse = isJa ? oSl.poemJa : (zh ? oSl.poemZh : oSl.poemJa);
      dispOmen = isJa ? oSl.noteJa : (zh ? oSl.noteZh : oSl.noteEn);
      // 和纸朱红方形神签印 + 两侧神社细金饰线（低饱和古印泥朱）
      g.save();
      g.strokeStyle = 'rgba(140, 111, 56, 0.34)';
      g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(W / 2 - 178, cy); g.lineTo(W / 2 - 122, cy); g.stroke();
      g.beginPath(); g.moveTo(W / 2 + 122, cy); g.lineTo(W / 2 + 178, cy); g.stroke();
      g.strokeStyle = '#a84838';
      g.lineWidth = 3.6;
      g.strokeRect(W / 2 - 102, cy - 102, 204, 204);
      g.lineWidth = 1.4;
      g.strokeRect(W / 2 - 90, cy - 90, 180, 180);
      g.fillStyle = '#a84838';
      g.font = '700 82px "Songti SC", "Noto Serif JP", "Noto Serif SC", serif';
      g.fillText(oTier, W / 2, cy + 30);
      g.restore();
    } else if (isSaju && entry.saju && entry.saju.pillarOrder) {
      var sjC = entry.saju;
      var sp = sjC.pillars;
      dispTitle = [sp.year.gz, sp.month.gz, sp.day.gz, sp.hour.unknown ? '??' : sp.hour.gz].join(' · ');
      dispSub = isKo ? sjC.dayMaster.archKo : (zh ? sjC.dayMaster.archZh : sjC.dayMaster.archEn);
      dispOrient = isKo ? sjC.strength.ko : (zh ? sjC.strength.zh : sjC.strength.en);
      dispKw = sjC.elements.map(function (e) { return (isKo ? e.ko : (zh ? e.zh : e.en)) + ' ' + e.pct + '%'; }).join(' · ');
      dispVerse = isKo ? sjC.dayMaster.descKo : (zh ? sjC.dayMaster.descZh : sjC.dayMaster.descEn);
      dispOmen = isKo ? sjC.strength.descKo : (zh ? sjC.strength.descZh : sjC.strength.descEn);
      // 四柱八字 4 列色标牌阵（彻底移除塔罗同心圆环，改以对称鎏金上下细饰线托衬）
      g.save();
      g.strokeStyle = goldDim;
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(W / 2 - 338, cy - 154); g.lineTo(W / 2 - 14, cy - 154); g.stroke();
      g.beginPath(); g.moveTo(W / 2 + 14, cy - 154); g.lineTo(W / 2 + 338, cy - 154); g.stroke();
      g.beginPath(); g.moveTo(W / 2 - 338, cy + 154); g.lineTo(W / 2 - 14, cy + 154); g.stroke();
      g.beginPath(); g.moveTo(W / 2 + 14, cy + 154); g.lineTo(W / 2 + 338, cy + 154); g.stroke();
      [cy - 154, cy + 154].forEach(function (dy) {
        g.save();
        g.translate(W / 2, dy);
        g.rotate(Math.PI / 4);
        g.fillStyle = gold;
        g.fillRect(-3.5, -3.5, 7, 7);
        g.restore();
      });
      g.restore();

      var po = sjC.pillarOrder;
      var colHd = isKo ? ['시주', '일주', '월주', '년주'] : (zh ? ['时柱', '日柱', '月柱', '年柱'] : ['HOUR', 'DAY', 'MONTH', 'YEAR']);
      var elColors = { '木': '#8bc4aa', '火': '#dea094', '土': '#dfc38d', '金': '#dce3ee', '水': '#96b7d8' };
      var startX = W / 2 - 270;
      for (var pi = 0; pi < po.length; pi++) {
        var px = startX + pi * 180;
        var pl = po[pi];
        g.strokeStyle = pl.key === 'day' ? gold : goldDim;
        g.lineWidth = pl.key === 'day' ? 2.4 : 1.5;
        g.strokeRect(px - 68, cy - 126, 136, 252);
        g.fillStyle = gold;
        g.font = '500 18px "Noto Sans KR", "Noto Sans SC", sans-serif';
        g.fillText(colHd[pi], px, cy - 96);
        if (!pl.unknown && pl.stem && pl.branch) {
          g.fillStyle = elColors[pl.stem.el] || gold;
          g.font = '700 62px "Songti SC", "Noto Serif KR", "Noto Serif SC", serif';
          g.fillText(pl.stem.hanja, px, cy - 22);
          g.fillStyle = elColors[pl.branch.el] || gold;
          g.fillText(pl.branch.hanja, px, cy + 62);
          g.fillStyle = inkSub;
          g.font = '400 20px "Noto Sans KR", "Noto Sans SC", sans-serif';
          var subP = isKo ? pl.ko : (zh ? ((pl.stem.yinYang === '+' ? '阳' : '阴') + pl.stem.el + ' · ' + pl.branch.el) : (pl.stem.elEn + '/' + pl.branch.elEn));
          g.fillText(subP, px, cy + 104);
        } else {
          g.fillStyle = inkSub;
          g.font = '500 44px "Noto Serif SC", serif';
          g.fillText('—', px, cy + 16);
        }
      }
    } else if (Array.isArray(entry.bits) && entry.bits.length === 6) {
      g.strokeStyle = goldDim;
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(W / 2, cy, 164, 0, Math.PI * 2); g.stroke();
      g.setLineDash([6, 8]);
      g.beginPath(); g.arc(W / 2, cy, 138, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      var mvList = Array.isArray(entry.movingIndices) ? entry.movingIndices : [];
      for (var bi = 0; bi < 6; bi++) {
        var by = (cy + 85) - bi * 34;
        var isMv = mvList.indexOf(bi) >= 0;
        g.fillStyle = isMv ? (isInner ? '#ffe4a3' : '#a84432') : gold;
        if (entry.bits[bi]) {
          g.fillRect(W / 2 - 92, by - 7, 184, 14);
        } else {
          g.fillRect(W / 2 - 92, by - 7, 76, 14);
          g.fillRect(W / 2 + 16, by - 7, 76, 14);
        }
        if (isMv) {
          g.font = '700 22px "Noto Serif SC", serif';
          g.fillText(entry.bits[bi] ? '○' : '✕', W / 2 + 114, by + 7);
        }
      }
      if (entry.isDaily) {
        g.save();
        g.strokeStyle = isInner ? '#df7d63' : '#b84b36';
        g.lineWidth = 2.5;
        g.strokeRect(W - 196, 108, 112, 42);
        g.fillStyle = isInner ? '#df7d63' : '#b84b36';
        g.font = '600 20px "Noto Serif SC", serif';
        g.fillText(zh ? '今日日签' : 'DAILY', W - 140, 136);
        g.restore();
      }
    } else {
      g.strokeStyle = goldDim;
      g.lineWidth = 1.6;
      g.beginPath(); g.arc(W / 2, cy, 164, 0, Math.PI * 2); g.stroke();
      g.setLineDash([6, 8]);
      g.beginPath(); g.arc(W / 2, cy, 138, 0, Math.PI * 2); g.stroke();
      g.setLineDash([]);
      g.fillStyle = gold;
      g.font = '300 94px "Cormorant Garamond", Georgia, serif';
      g.fillText(entry.numeral || '✦', W / 2, cy + 32);
    }

    g.fillStyle = ink;
    g.font = '600 50px "Songti SC", "Noto Serif JP", "Noto Serif KR", "Noto Serif SC", Georgia, serif';
    g.fillText(dispTitle, W / 2, 652);

    if (dispSub) {
      g.fillStyle = gold;
      g.font = '500 25px "Cormorant Garamond", "Noto Serif JP", "Noto Serif KR", "Noto Serif SC", serif';
      g.fillText(dispSub, W / 2, 698);
    }

    var metaTag = [dispOrient, dispKw].filter(Boolean).join('  ·  ');
    if (metaTag) {
      g.fillStyle = inkSub;
      g.font = '400 22px "Noto Serif JP", "Noto Serif KR", "Noto Serif SC", Georgia, serif';
      g.fillText(metaTag.slice(0, 52), W / 2, 740);
    }

    g.strokeStyle = goldDim;
    g.lineWidth = 1.2;
    g.beginPath(); g.moveTo(200, 774); g.lineTo(W - 200, 774); g.stroke();

    var y = 824;
    if (entry.question) {
      g.fillStyle = gold;
      g.font = '500 23px "Noto Serif JP", "Noto Serif KR", "Noto Serif SC", Georgia, serif';
      var qLines = wrapLines(g, '「' + entry.question + '」', W - 210, 2);
      qLines.forEach(function (ln) {
        g.fillText(ln, W / 2, y);
        y += 36;
      });
      y += 10;
    }

    var bodyTxt = entry.aiReading || [dispVerse, dispOmen].filter(Boolean).join('\n');
    g.fillStyle = ink;
    g.font = '400 25px "Noto Serif JP", "Noto Serif KR", "Noto Serif SC", Georgia, serif';
    var maxBodyLines = (isOmikuji || isSaju) ? 4 : 9;
    var bLines = wrapLines(g, bodyTxt, W - 168, maxBodyLines);
    bLines.forEach(function (ln) {
      g.fillText(ln, W / 2, y);
      y += 40;
    });

    // Stage C 下半区典藏信息排布（彻底消除留白空洞）
    if (isOmikuji && entry.omikuji && entry.omikuji.slip) {
      var slF = entry.omikuji.slip, rkF = entry.omikuji.rokuyo, nsF = entry.omikuji.nineStar;
      var boxTop = Math.max(y + 18, 1020);
      g.strokeStyle = 'rgba(186, 68, 44, 0.34)';
      g.lineWidth = 1.4;
      g.strokeRect(110, boxTop, W - 220, 250);
      var fKeys = [
        { k: 'wish',   l: H('ora.jpWish', isJa ? '願望' : (zh ? '愿望' : 'Wish')) },
        { k: 'love',   l: H('ora.jpLove', isJa ? '恋愛' : (zh ? '恋爱' : 'Love')) },
        { k: 'work',   l: H('ora.jpWork', isJa ? '仕事' : (zh ? '事业' : 'Work')) },
        { k: 'wealth', l: H('ora.jpWealth', isJa ? '金運' : (zh ? '财运' : 'Wealth')) },
        { k: 'health', l: H('ora.jpHealth', isJa ? '健康' : (zh ? '健康' : 'Health')) }
      ];
      g.textAlign = 'left';
      for (var fi = 0; fi < fKeys.length; fi++) {
        var fy = boxTop + 42 + fi * 44;
        var fObj = slF.fortunes[fKeys[fi].k];
        var fVal = isJa ? fObj.ja : (zh ? fObj.zh : fObj.en);
        g.strokeStyle = 'rgba(200, 75, 49, 0.55)';
        g.lineWidth = 1.2;
        g.strokeRect(138, fy - 22, 86, 30);
        g.fillStyle = '#b43e26';
        g.font = '700 20px "Noto Serif JP", "Noto Serif SC", serif';
        g.textAlign = 'center';
        g.fillText(fKeys[fi].l, 181, fy);
        g.fillStyle = '#262018';
        g.font = '400 22px "Noto Serif JP", "Noto Serif SC", serif';
        g.textAlign = 'left';
        g.fillText(fVal, 246, fy);
      }
      g.textAlign = 'center';
      var dirTxt = isJa ? (nsF.day.ja + ' · ' + nsF.day.dirJa) : (zh ? (nsF.day.zh + ' · ' + nsF.day.dirZh) : (nsF.day.en + ' · ' + nsF.day.dirEn));
      var rkSum = (isJa ? rkF.ja : (zh ? rkF.zh : rkF.en)) + ' (' + (isJa ? rkF.hoursJa : (zh ? rkF.hoursZh : rkF.hoursEn)) + ')';
      g.fillStyle = '#7c5c2e';
      g.font = '500 20px "Noto Serif JP", "Noto Serif SC", serif';
      g.fillText('JST ' + rkF.jstDateStr + '  ·  ' + rkSum + '  ·  ' + dirTxt, W / 2, boxTop + 292);
    } else if (isSaju && entry.saju) {
      var sjB = entry.saju;
      var boxTopS = Math.max(y + 20, 1028);
      g.strokeStyle = goldDim;
      g.lineWidth = 1.3;
      g.strokeRect(110, boxTopS, W - 220, 274);
      var barW = W - 400;
      for (var ei = 0; ei < sjB.elements.length; ei++) {
        var el = sjB.elements[ei];
        var ey = boxTopS + 42 + ei * 38;
        g.textAlign = 'left';
        g.fillStyle = el.color;
        g.font = '600 20px "Noto Sans KR", "Noto Sans SC", sans-serif';
        var elNm = isKo ? (el.ko + '(' + el.zh + ')') : (zh ? el.zh : el.en);
        g.fillText(elNm, 140, ey);
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(250, ey - 14, barW, 14);
        g.fillStyle = el.color;
        g.fillRect(250, ey - 14, Math.max(12, Math.round(barW * el.pct / 100)), 14);
        g.textAlign = 'right';
        g.fillStyle = inkSub;
        g.font = '500 20px ui-monospace, Consolas, monospace';
        g.fillText(el.pct + '%', W - 138, ey);
      }
      g.textAlign = 'center';
      var curDy = (sjB.selectedDaeunIdx >= 0 && sjB.daeun[sjB.selectedDaeunIdx])
        ? sjB.daeun[sjB.selectedDaeunIdx]
        : (sjB.daeun.filter(function (d) { return d.isCurrent; })[0] || sjB.daeun[0]);
      var dyLine = curDy
        ? (isKo
          ? ('대운 ' + curDy.startAge + '세 ' + curDy.gz + '(' + curDy.ko + ') ' + curDy.startYear + '–' + curDy.endYear + '  ·  세운 ' + sjB.seun.year + ' ' + sjB.seun.gz + '(' + sjB.seun.ko + ')')
          : (zh
            ? ('当前大运 ' + curDy.startAge + '岁 ' + curDy.gz + '（' + curDy.startYear + '–' + curDy.endYear + '）  ·  流年 ' + sjB.seun.year + ' ' + sjB.seun.gz)
            : ('Cycle ' + curDy.startAge + 'y ' + curDy.gz + ' (' + curDy.startYear + '–' + curDy.endYear + ')  ·  Year ' + sjB.seun.year + ' ' + sjB.seun.gz)))
        : '';
      if (dyLine) {
        g.fillStyle = gold;
        g.font = '500 21px "Noto Sans KR", "Noto Serif SC", serif';
        g.fillText(dyLine, W / 2, boxTopS + 252);
      }
    }

    g.textAlign = 'center';
    g.fillStyle = inkSub;
    g.font = '400 18px "Noto Sans JP", "Noto Sans KR", "Noto Sans SC", system-ui, sans-serif';
    g.fillText(H('ora.disclaimer', '仅供创作灵感与文化赏析 · 非现实决策依据'), W / 2, Hh - 114);

    g.fillStyle = gold;
    g.font = '500 20px "Cormorant Garamond", "Noto Serif JP", "Noto Serif KR", Georgia, serif';
    var brandFoot = isJa
      ? 'INFINITE CANVAS  ·  無限キャンバス'
      : (isKo ? 'INFINITE CANVAS  ·  인피니트 캔버스' : (zh ? 'INFINITE CANVAS  ·  无限画布' : 'INFINITE CANVAS'));
    g.fillText(brandFoot, W / 2, Hh - 78);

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
      oracleType: curCtx.oracleType || (curCtx.realm === 'inner' ? 'liuyao' : 'tarot'),
      chartSummary: curCtx.chartSummary || '',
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
      '<button type="button" class="snc-ora-btn" id="sncOraChartBtn" hidden>' +
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18M3 12h18"/></svg>' +
        '<span id="sncOraChartLbl"></span>' +
      '</button>' +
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
      '<div class="snc-ora-panel-foil" id="sncOraPanelFoil" aria-hidden="true"></div>' +
      '<div class="snc-ora-hd">' +
        '<div class="snc-ora-tabs" role="tablist">' +
          '<button type="button" class="snc-ora-tab" id="sncOraTabChart" data-ora-tab="chart" hidden></button>' +
          '<button type="button" class="snc-ora-tab" id="sncOraTabArchive" data-ora-tab="archive" hidden></button>' +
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

    var loupe = document.createElement('div');
    loupe.id = 'sncOraLoupe';
    loupe.className = 'snc-ora-loupe';
    loupe.setAttribute('aria-hidden', 'true');
    document.body.appendChild(loupe);

    var soloScrim = document.createElement('div');
    soloScrim.id = 'sncOraSoloScrim';
    soloScrim.className = 'snc-ora-solo-scrim';

    var soloStage = document.createElement('div');
    soloStage.id = 'sncOraSoloStage';
    soloStage.className = 'snc-ora-solo-stage';
    soloStage.innerHTML =
      '<div class="snc-ora-solo-card" id="sncOraSoloCard"></div>' +
      '<button type="button" class="snc-ora-solo-close" id="sncOraSoloClose" aria-label="Close">×</button>';

    document.body.appendChild(soloScrim);
    document.body.appendChild(soloStage);
    document.body.appendChild(dock);
    document.body.appendChild(panel);

    dom = {
      soloScrim: soloScrim,
      soloStage: soloStage,
      soloCard: document.getElementById('sncOraSoloCard'),
      soloClose: document.getElementById('sncOraSoloClose'),
      dock: dock,
      panel: panel,
      panelFoil: document.getElementById('sncOraPanelFoil'),
      loupe: loupe,
      chartBtn: document.getElementById('sncOraChartBtn'),
      chartLbl: document.getElementById('sncOraChartLbl'),
      aiBtn: document.getElementById('sncOraAiBtn'),
      aiLbl: document.getElementById('sncOraAiLbl'),
      shareBtn: document.getElementById('sncOraShareBtn'),
      shareLbl: document.getElementById('sncOraShareLbl'),
      histBtn: document.getElementById('sncOraHistBtn'),
      histLbl: document.getElementById('sncOraHistLbl'),
      histCnt: document.getElementById('sncOraHistCnt'),
      tabChart: document.getElementById('sncOraTabChart'),
      tabArchive: document.getElementById('sncOraTabArchive'),
      tabAi: document.getElementById('sncOraTabAi'),
      tabHist: document.getElementById('sncOraTabHist'),
      eyebrow: document.getElementById('sncOraEyebrow'),
      pTitle: document.getElementById('sncOraPanelTitle'),
      pBody: document.getElementById('sncOraPanelBody'),
      pDisc: document.getElementById('sncOraDisc'),
      clearBtn: document.getElementById('sncOraClearBtn'),
      closeBtn: document.getElementById('sncOraCloseBtn')
    };

    dom.chartBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (panelMode === 'chart' && dom.panel.classList.contains('open')) closePanel();
      else openPanel('chart');
    });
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
    dom.tabChart.addEventListener('click', function (e) {
      e.stopPropagation();
      openPanel('chart');
    });
    dom.tabArchive.addEventListener('click', function (e) {
      e.stopPropagation();
      openPanel('archive');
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

    dom.soloScrim.addEventListener('click', function () { closeStandalone(); });
    dom.soloClose.addEventListener('click', function (e) { e.stopPropagation(); closeStandalone(); });
    dom.soloCard.addEventListener('click', function (e) {
      var curBtn = e.target && e.target.closest ? e.target.closest('[data-tarot-curator]') : null;
      if (curBtn && curCtx && curCtx.tarotSpread) {
        e.stopPropagation();
        openPanel('archive');
        return;
      }
      var stp = e.target && e.target.closest ? e.target.closest('[data-tarot-step]') : null;
      if (stp && curCtx && curCtx.tarotSpread) {
        e.stopPropagation();
        var delta = parseInt(stp.getAttribute('data-tarot-step'), 10) || 0;
        var n = curCtx.tarotSpread.picks.length || 1;
        curCtx.tarotFocusIdx = ((curCtx.tarotFocusIdx || 0) + delta + n) % n;
        dom.soloCard.innerHTML = renderTarotSpreadLeftCardHtml(curCtx.tarotSpread, curCtx.tarotFocusIdx, curCtx.scheme);
        if (panelMode === 'chart' || panelMode === 'archive') renderPanel();
      }
    });
    dom.pBody.addEventListener('click', function (e) {
      var curOpen = e.target && e.target.closest ? e.target.closest('[data-cur-open-archive]') : null;
      if (curOpen) {
        e.stopPropagation();
        if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.openArchiveModal === 'function') {
          global.SNC_TAROT_CELESTIAL.openArchiveModal({
            edition: curOpen.getAttribute('data-cur-ed') || 'rws1909',
            cardId: curOpen.getAttribute('data-cur-card') || 'm00'
          });
        }
        return;
      }
      var curEdBtn = e.target && e.target.closest ? e.target.closest('[data-cur-ed]') : null;
      if (curEdBtn && curCtx) {
        e.stopPropagation();
        curCtx._curatorEd = curEdBtn.getAttribute('data-cur-ed') || 'rws1909';
        renderPanel();
        return;
      }
      var curJump = e.target && e.target.closest ? e.target.closest('[data-tarot-open-curator]') : null;
      if (curJump && curCtx) {
        e.stopPropagation();
        openPanel('archive');
        return;
      }
      var tSlot = e.target && e.target.closest ? e.target.closest('[data-tarot-focus]') : null;
      if (tSlot && curCtx && curCtx.tarotSpread) {
        e.stopPropagation();
        var fIdx = parseInt(tSlot.getAttribute('data-tarot-focus'), 10);
        if (isFinite(fIdx) && fIdx >= 0 && fIdx < curCtx.tarotSpread.picks.length) {
          curCtx.tarotFocusIdx = fIdx;
          dom.soloCard.innerHTML = renderTarotSpreadLeftCardHtml(curCtx.tarotSpread, fIdx, curCtx.scheme);
          renderPanel();
        }
        return;
      }
      var dyBtn = e.target && e.target.closest ? e.target.closest('[data-saju-daeun]') : null;
      if (dyBtn && curCtx && curCtx.saju) {
        e.stopPropagation();
        var idx = parseInt(dyBtn.getAttribute('data-saju-daeun'), 10);
        if (isFinite(idx)) {
          curCtx.saju.selectedDaeunIdx = curCtx.saju.selectedDaeunIdx === idx ? -1 : idx;
          if (global.SNC_SAJU_ENGINE && typeof global.SNC_SAJU_ENGINE.buildSajuPromptSummary === 'function') {
            curCtx.chartSummary = global.SNC_SAJU_ENGINE.buildSajuPromptSummary(curCtx.saju, curCtx.saju.selectedDaeunIdx);
          }
          curCtx.aiReading = ''; // 切换关注大运后允许按该十年大运重新 AI 解读
          renderPanel();
        }
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('[data-ora-act]') : null;
      if (!btn) return;
      e.stopPropagation();
      var act = btn.getAttribute('data-ora-act');
      if (act === 'retry-ai') {
        if (curCtx) { curCtx.aiReading = ''; curCtx._aiErr = ''; }
        requestAiReading();
        return;
      }
      var id = btn.getAttribute('data-ora-id');
      var list = loadHistory();
      var hit = list.filter(function (x) { return x.id === id; })[0];
      if (act === 'del') {
        saveHistory(list.filter(function (x) { return x.id !== id; }));
        renderPanel();
      } else if (act === 'reopen' && hit) {
        if (hit.oracleType === 'omikuji' && global.SNC_JP_ALMANAC && typeof global.SNC_JP_ALMANAC.drawOmikuji === 'function') {
          var omRe = global.SNC_JP_ALMANAC.drawOmikuji({ slipNum: hit.omikujiSlipNum || 1, date: new Date(hit.ts || Date.now()) });
          openStandalone({ oracleType: 'omikuji', omikuji: omRe, question: hit.question || '', world: hit.world || 'astral', skipRecord: true });
          if (hit.aiReading) { curCtx.aiReading = hit.aiReading; curCtx.aiMeta = hit.aiMeta || ''; openPanel('ai'); }
          return;
        }
        if (hit.oracleType === 'saju' && hit.sajuInput && global.SNC_SAJU_ENGINE && typeof global.SNC_SAJU_ENGINE.calculateSaju === 'function') {
          var sjRe = global.SNC_SAJU_ENGINE.calculateSaju(hit.sajuInput);
          openStandalone({ oracleType: 'saju', saju: sjRe, question: hit.question || '', world: hit.world || 'astral', skipRecord: true });
          if (hit.aiReading) { curCtx.aiReading = hit.aiReading; curCtx.aiMeta = hit.aiMeta || ''; openPanel('ai'); }
          return;
        }
        if (hit.oracleType === 'tarot_spread' && hit.tarotSpreadInput) {
          var openTsRe = function () {
            if (!global.SNC_TAROT78 || typeof global.SNC_TAROT78.analyzeSpread !== 'function') return;
            var tsRe = global.SNC_TAROT78.analyzeSpread(hit.tarotSpreadInput.spreadCount, hit.tarotSpreadInput.picks, getLang());
            openStandalone({ oracleType: 'tarot_spread', tarotSpread: tsRe, scheme: hit.tarotSpreadInput.scheme || 'c1', question: hit.question || '', world: hit.world || 'astral', skipRecord: true });
            if (hit.aiReading) { curCtx.aiReading = hit.aiReading; curCtx.aiMeta = hit.aiMeta || ''; openPanel('ai'); }
          };
          if (global.SNC_TAROT78) {
            openTsRe();
          } else {
            var sEl = document.createElement('script');
            sEl.src = 'shared/oracle-tarot78-data.js?v=20261227d';
            sEl.onload = openTsRe;
            document.head.appendChild(sEl);
          }
          return;
        }
        curCtx = Object.assign({}, hit);
        if (hit.aiReading) {
          openPanel('ai');
        } else if (global.AstralCardSlots && typeof global.AstralCardSlots.openModal === 'function') {
          global.AstralCardSlots.openModal(hit.cardId || hit.title, { realm: hit.realm, question: hit.question });
        }
      }
    });

    dom.pBody.addEventListener('pointerover', function (e) {
      var mini = e.target && e.target.closest ? e.target.closest('.snc-ts-mini[data-tarot-focus]') : null;
      if (!mini || !curCtx || !curCtx.tarotSpread || !dom.loupe) return;
      var fIdx = Number(mini.getAttribute('data-tarot-focus'));
      var pk = curCtx.tarotSpread.picks && curCtx.tarotSpread.picks[fIdx];
      if (!pk || !pk.card) return;
      var isZhL = /^zh/i.test(getLang());
      var oriT = pk.reversed ? H('ora.tarotRev', isZhL ? '逆位' : 'Reversed') : H('ora.tarotUp', isZhL ? '正位' : 'Upright');
      dom.loupe.classList.toggle('is-rev', Boolean(pk.reversed));
      if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml === 'function') {
        var isLightLp = dom.panel && dom.panel.dataset.realm === 'surface';
        dom.loupe.classList.toggle('is-light', isLightLp);
        dom.loupe.innerHTML =
          '<div class="snc-ora-loupe-card">' +
            global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml(pk.card, { reversed: pk.reversed, isLight: isLightLp, scheme: resolveActiveCardScheme() }) +
          '</div>' +
          '<b>' + esc(pk.slotLabel + ' · ' + pk.card.name) + '</b>' +
          '<span>' + esc(oriT + ' · ' + pk.card.keywords) + '</span>';
      } else {
        dom.loupe.innerHTML =
          '<img src="' + esc(pk.card.imgUrl) + '" alt="' + esc(pk.card.nameEn) + '"/>' +
          '<b>' + esc(pk.slotLabel + ' · ' + pk.card.name) + '</b>' +
          '<span>' + esc(oriT + ' · ' + pk.card.keywords) + '</span>';
      }
      var rect = mini.getBoundingClientRect();
      var lx = rect.left - 190;
      if (lx < 14) lx = Math.min(window.innerWidth - 190, rect.right + 14);
      var ly = Math.max(16, Math.min(window.innerHeight - 332, rect.top - 96));
      dom.loupe.style.left = Math.round(lx) + 'px';
      dom.loupe.style.top = Math.round(ly) + 'px';
      dom.loupe.classList.add('show');
    });
    dom.pBody.addEventListener('pointerout', function (e) {
      var mini = e.target && e.target.closest ? e.target.closest('.snc-ts-mini[data-tarot-focus]') : null;
      if (mini && dom.loupe) dom.loupe.classList.remove('show');
    });

    return dom;
  }

  function resolveActiveCardScheme() {
    var sc = (curCtx && curCtx.scheme) || '';
    if (!sc) {
      try {
        if (global.AstralCardSlots && typeof global.AstralCardSlots.getCardFrame === 'function') {
          sc = global.AstralCardSlots.getCardFrame();
        }
      } catch (_) {}
    }
    if (!sc) {
      try {
        sc = localStorage.getItem('snc.card.frame.scheme') || localStorage.getItem('snc_card_frame_scheme') || 'c3';
      } catch (_) { sc = 'c3'; }
    }
    return (sc === 'c1' || sc === 'c2' || sc === 'c3') ? sc : 'c3';
  }

  /* Phase 7A (#15): 与左卡 100% 同源的 11 套色盘箔色与底纸词典，使右页 AI 解读与底部操作条实时联动 */
  var ORA_PALETTE_TOKENS = {
    obsidian: {
      foilSurf: ['#854114', '#b85a1c', '#df7d3e', '#f5c39c'],
      foilInner: ['#8f4d20', '#d6783a', '#f4bd92', '#fff0e2'],
      bgSurf: 'linear-gradient(165deg, #f8f9fc 0%, #eff2f7 100%)',
      bgInner: 'linear-gradient(165deg, #11151d 0%, #090b10 100%)',
      accentSurf: '#934112', accentInner: '#f0b689'
    },
    bronze: {
      foilSurf: ['#195b54', '#7a5a24', '#bd954c', '#ebd39e'],
      foilInner: ['#2c7d73', '#b88f46', '#e6c883', '#fff5d8'],
      bgSurf: 'linear-gradient(165deg, #faf8f2 0%, #efece2 100%)',
      bgInner: 'linear-gradient(165deg, #0d1b1b 0%, #071010 100%)',
      accentSurf: '#195c55', accentInner: '#e4c47d'
    },
    cobalt: {
      foilSurf: ['#1b4299', '#2b5cc9', '#6692ea', '#bdd5ff'],
      foilInner: ['#2b54b8', '#5685ec', '#a6c4ff', '#eef4ff'],
      bgSurf: 'linear-gradient(165deg, #f5f8fd 0%, #eaf0fb 100%)',
      bgInner: 'linear-gradient(165deg, #0b142b 0%, #050914 100%)',
      accentSurf: '#1d46a8', accentInner: '#9dc0ff'
    },
    basalt: {
      foilSurf: ['#8e2416', '#b83524', '#de6a58', '#f5b3a8'],
      foilInner: ['#8c2b1f', '#cf503e', '#f29e90', '#ffe6e2'],
      bgSurf: 'linear-gradient(165deg, #faf9f7 0%, #efedeb 100%)',
      bgInner: 'linear-gradient(165deg, #161418 0%, #09090b 100%)',
      accentSurf: '#932617', accentInner: '#f09c8e'
    },
    inkslate: {
      foilSurf: ['#1f5042', '#2f6d5a', '#63a38f', '#b5dfd1'],
      foilInner: ['#265c4c', '#4b8f7a', '#95cfc0', '#e2f7f0'],
      bgSurf: 'linear-gradient(165deg, #f6f8f7 0%, #ecf1ef 100%)',
      bgInner: 'linear-gradient(165deg, #0d1614 0%, #060a09 100%)',
      accentSurf: '#1e5243', accentInner: '#9ad3c1'
    },
    original: {
      foilSurf: ['#5e2791', '#8940bd', '#c783ee', '#efd6ff'],
      foilInner: ['#7038a8', '#b868e8', '#e2b2ff', '#faf0ff'],
      bgSurf: 'linear-gradient(165deg, #faf8fe 0%, #f1ecf9 100%)',
      bgInner: 'linear-gradient(165deg, #18102b 0%, #0b0716 100%)',
      accentSurf: '#652699', accentInner: '#dfb0ff'
    },
    celadon: {
      foilSurf: ['#6e5628', '#8f7238', '#bfa367', '#ecdfb9'],
      foilInner: ['#2e6678', '#a68b52', '#dec58c', '#faf1d8'],
      bgSurf: 'linear-gradient(165deg, #f8f7f1 0%, #edf1f0 100%)',
      bgInner: 'linear-gradient(165deg, #0e2029 0%, #071117 100%)',
      accentSurf: '#205161', accentInner: '#dec68f'
    },
    parchment: {
      foilSurf: ['#6b4c1f', '#936a2e', '#c69b5c', '#f0d8ab'],
      foilInner: ['#7c5826', '#bd8e48', '#e9ca8f', '#fff4dc'],
      bgSurf: 'linear-gradient(165deg, #fcf8f0 0%, #f3ead9 100%)',
      bgInner: 'linear-gradient(165deg, #1b140e 0%, #0c0906 100%)',
      accentSurf: '#744f1c', accentInner: '#e7c688'
    },
    dunhuang: {
      foilSurf: ['#8f3327', '#b5493b', '#d97a6c', '#f5c2b9'],
      foilInner: ['#2f579e', '#c95e4e', '#f0a697', '#fde9e5'],
      bgSurf: 'linear-gradient(165deg, #f9f7f2 0%, #edf0f7 100%)',
      bgInner: 'linear-gradient(165deg, #0f1b38 0%, #060b1a 100%)',
      accentSurf: '#963226', accentInner: '#f0a294'
    },
    jade: {
      foilSurf: ['#1c5c4e', '#2c7e6c', '#5eb39f', '#b8eadc'],
      foilInner: ['#256e5d', '#49a38d', '#93dec9', '#e3faf3'],
      bgSurf: 'linear-gradient(165deg, #f5faf8 0%, #e9f3f0 100%)',
      bgInner: 'linear-gradient(165deg, #0b1d19 0%, #050d0b 100%)',
      accentSurf: '#195a4c', accentInner: '#8cdbc5'
    },
    frost: {
      foilSurf: ['#245282', '#326ca8', '#7aa4cf', '#dceaf3'],
      foilInner: ['#35507a', '#7cc4fa', '#b8dcff', '#f7fefe'],
      bgSurf: 'linear-gradient(165deg, #f4f7fb 0%, #e9eef5 52%, #cfd9e6 100%)',
      bgInner: 'linear-gradient(165deg, #0b2146 0%, #06183d 52%, #030b26 100%)',
      accentSurf: '#326ca8', accentInner: '#7cc4fa'
    }
  };

  function resolveActivePaletteId(explicitId) {
    if (explicitId && ORA_PALETTE_TOKENS[explicitId]) return explicitId;
    if (curCtx && curCtx.paletteId && ORA_PALETTE_TOKENS[curCtx.paletteId]) return curCtx.paletteId;
    try {
      var dp = document.documentElement.getAttribute('data-palette');
      if (dp && ORA_PALETTE_TOKENS[dp]) return dp;
    } catch (_) {}
    try {
      var saved = localStorage.getItem('snc.palette.v1');
      if (saved && ORA_PALETTE_TOKENS[saved]) return saved;
    } catch (_) {}
    return 'obsidian';
  }

  function syncPanelPalette(explicitId, explicitIsInner) {
    if (!dom || !dom.panel) return;
    if (curCtx && curCtx.omikuji) return; // 御神签保留传统越前和纸底色
    var pid = resolveActivePaletteId(explicitId);
    var t = ORA_PALETTE_TOKENS[pid] || ORA_PALETTE_TOKENS.obsidian;
    var isInner = (typeof explicitIsInner === 'boolean')
      ? explicitIsInner
      : (dom.panel.dataset.realm !== 'surface');
    var foil = isInner ? t.foilInner : t.foilSurf;
    var accent = isInner ? t.accentInner : t.accentSurf;
    var cardBg = isInner ? t.bgInner : t.bgSurf;
    var targets = [dom.panel, dom.dock];
    for (var i = 0; i < targets.length; i++) {
      var el = targets[i];
      if (!el) continue;
      var st = el.style;
      st.setProperty('--foil-a', foil[0]);
      st.setProperty('--foil-b', foil[1]);
      st.setProperty('--foil-c', foil[2]);
      st.setProperty('--foil-d', foil[3]);
      st.setProperty('--ora-card-bg', cardBg);
      st.setProperty('--ora-ink-accent', accent);
      st.setProperty('--ora-btn-bg', isInner ? foil[2] : '#192130');
      st.setProperty('--ora-btn-fg', isInner ? '#0b0e15' : '#ffffff');
    }
    dom.panel.dataset.palette = pid;
    if (dom.dock) dom.dock.dataset.palette = pid;
  }

  function syncPanelFoil() {
    if (!dom || !dom.panel || !dom.panelFoil) return;
    if (curCtx && curCtx.omikuji) {
      dom.panelFoil.innerHTML = '';
      dom.panel.classList.remove('has-foil-frame');
      return;
    }
    syncPanelPalette();
    var frames = global.SNC_CARD_FRAMES;
    if (!frames) return;
    var scheme = resolveActiveCardScheme();
    var realm = dom.panel.dataset.realm === 'surface' ? 'surface' : 'inner';
    var fn = typeof frames.renderFolioBorderSvg === 'function' ? frames.renderFolioBorderSvg : frames.renderFrameSvg;
    if (typeof fn === 'function') {
      dom.panelFoil.innerHTML = fn(scheme, realm, 'ora-r-' + scheme + '-' + realm);
      dom.panel.classList.add('has-foil-frame');
      dom.panel.dataset.scheme = scheme;
    }
  }

  function hasChartContext(ctx) {
    return Boolean(ctx && (ctx.liuyao || ctx.meihua || ctx.omikuji || ctx.saju || ctx.tarotSpread));
  }

  function isTarotContext(ctx) {
    if (!ctx) return false;
    if (ctx.tarotSpread || ctx.oracleType === 'tarot') return true;
    if (ctx.omikuji || ctx.saju || ctx.liuyao || ctx.meihua) return false;
    if (Array.isArray(ctx.bits) && ctx.bits.length === 6) return false;
    return ctx.realm === 'surface';
  }

  function syncLabels() {
    if (!dom) return;
    var hasChart = hasChartContext(curCtx);
    var lang = getLang();
    var isJa = /^ja/i.test(lang);
    var isKo = /^ko/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var isTw = /hant|zh[-_](tw|hk|mo)/i.test(lang);
    var chartLbl = H('ora.chartTab', '排盘详析');
    var chartDockLbl = chartLbl;
    var aiDockLbl = H('ora.aiRead', 'AI 深度解签');
    var aiTabLbl = H('ora.aiDone', 'AI 解读');
    var shareDockLbl = H('ora.shareCard', '导出签卡');
    var histDockLbl = H('ora.history', '历史签录');
    var histTabLbl = H('ora.history', '历史签录');
    var isFr = /^fr/i.test(lang);
    var isDe = /^de/i.test(lang);
    var isEs = /^es/i.test(lang);

    if (isJa && curCtx) {
      if (curCtx.omikuji) { chartLbl = 'おみくじ詳細'; chartDockLbl = 'おみくじ'; }
      else if (curCtx.saju) { chartLbl = '命式詳細'; chartDockLbl = '命式詳細'; }
      else if (curCtx.tarotSpread) { chartLbl = 'スプレッド'; chartDockLbl = '展開図'; }
      if (hasChart) {
        shareDockLbl = '保存';
        histDockLbl = '占録';
      }
    } else if (isKo && curCtx) {
      if (curCtx.omikuji) { chartLbl = '점괘 상세'; chartDockLbl = '점괘 상세'; }
      else if (curCtx.saju) { chartLbl = '명식 상세'; chartDockLbl = '명식 상세'; }
      else if (curCtx.tarotSpread) { chartLbl = '배열 상세'; chartDockLbl = '배열 상세'; }
    } else if (isZh && hasChart) {
      if (curCtx && curCtx.omikuji) {
        chartLbl = isTw ? '籤文詳析' : '签文详析';
        chartDockLbl = isTw ? '籤文詳析' : '签文详析';
      } else if (curCtx && curCtx.tarotSpread) {
        chartLbl = isTw ? '牌陣詳析' : '牌阵详析';
        chartDockLbl = isTw ? '牌陣詳析' : '牌阵详析';
      }
      aiDockLbl = isTw ? 'AI 解讀' : 'AI 解读';
      aiTabLbl = aiDockLbl;
      shareDockLbl = isTw ? '存籤卡' : '存签卡';
      histDockLbl = isTw ? '籤錄' : '签录';
      histTabLbl = isTw ? '歷史籤錄' : '历史签录';
    } else if (!isZh && !isJa && !isKo && hasChart) {
      if (isFr) {
        chartDockLbl = (curCtx && curCtx.tarotSpread) ? 'Tirage' : 'Carte';
        chartLbl = chartDockLbl;
        aiDockLbl = 'IA';
        aiTabLbl = 'IA';
        shareDockLbl = 'Export';
        histDockLbl = 'Arch.';
        histTabLbl = 'Archives';
      } else if (isDe) {
        chartDockLbl = (curCtx && curCtx.tarotSpread) ? 'Legung' : 'Tafel';
        chartLbl = chartDockLbl;
        aiDockLbl = 'KI';
        aiTabLbl = 'KI-Deutung';
        shareDockLbl = 'Export';
        histDockLbl = 'Archiv';
        histTabLbl = 'Archiv';
      } else if (isEs) {
        chartDockLbl = (curCtx && curCtx.tarotSpread) ? 'Tirada' : 'Carta';
        chartLbl = chartDockLbl;
        aiDockLbl = 'IA';
        aiTabLbl = 'Lectura IA';
        shareDockLbl = 'Exportar';
        histDockLbl = 'Arch.';
        histTabLbl = 'Archivo';
      } else {
        chartDockLbl = (curCtx && curCtx.tarotSpread) ? 'Spread' : 'Chart';
        chartLbl = chartDockLbl;
        aiDockLbl = 'AI Read';
        aiTabLbl = 'AI Read';
        shareDockLbl = 'Export';
        histDockLbl = 'Archive';
        histTabLbl = 'Archive';
      }
    }
    var hasTarot = isTarotContext(curCtx);
    dom.chartBtn.hidden = !hasChart;
    dom.tabChart.hidden = !hasChart;
    if (dom.tabArchive) {
      dom.tabArchive.hidden = !hasTarot;
      dom.tabArchive.textContent = isZh ? (isTw ? '古版考據' : '古版考据') : (isJa ? '古版原画' : (isKo ? '고판 원화' : 'Plates'));
    }
    dom.dock.classList.toggle('has-chart', hasChart);
    dom.chartLbl.textContent = chartDockLbl;
    dom.tabChart.textContent = chartLbl;
    dom.aiLbl.textContent = aiDockLbl;
    dom.shareLbl.textContent = shareDockLbl;
    dom.histLbl.textContent = histDockLbl;
    dom.tabAi.textContent = aiTabLbl;
    dom.tabHist.textContent = histTabLbl;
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
    syncPanelFoil();
    dom.chartBtn.classList.toggle('is-on', mode === 'chart');
    dom.aiBtn.classList.toggle('is-on', mode === 'ai');
    dom.histBtn.classList.toggle('is-on', mode === 'history');
    dom.tabChart.classList.toggle('is-on', mode === 'chart');
    if (dom.tabArchive) dom.tabArchive.classList.toggle('is-on', mode === 'archive');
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
    dom.chartBtn.classList.remove('is-on');
    dom.aiBtn.classList.remove('is-on');
    dom.histBtn.classList.remove('is-on');
  }

  /* ── Stage B：右页 380×610 专业排盘渲染（六爻京房纳甲 / 梅花体用盘） ── */
  function miniBarsHtml(bits, mvSet) {
    if (!Array.isArray(bits) || bits.length !== 6) return '';
    var out = [];
    for (var i = 5; i >= 0; i--) {
      var mv = mvSet && mvSet[i];
      out.push('<span class="snc-ch-mbar' + (mv ? ' is-mv' : '') + '">' + (bits[i] ? '<i></i>' : '<i></i><i></i>') + '</span>');
    }
    return '<span class="snc-ch-mglyph">' + out.join('') + '</span>';
  }

  function renderLiuyaoChartHtml(ly, ctx) {
    var zh = /^zh/i.test(getLang());
    var t = ly.time || {};
    var pal = ly.palace || {};
    var five = ly.five || {};
    var dailyPill = ctx.isDaily
      ? '<span class="snc-ch-daily">✦ ' + esc(H('ora.dailyBadge', '每日一签')) + (ctx.streak ? (' · ' + ctx.streak + (zh ? '天' : 'd')) : '') + '</span>'
      : '';

    var metaChips = [
      t.monthGZ ? (t.monthGZ + '月') : '',
      t.dayGZ ? (t.dayGZ + '日') : '',
      t.xunKong ? ('空:' + t.xunKong) : '',
      pal.palaceName ? (pal.palaceName + pal.palaceElement + '·' + pal.genLabel) : ''
    ].filter(Boolean);

    var rows = [];
    for (var i = 5; i >= 0; i--) {
      var ln = ly.lines[i];
      if (!ln) continue;
      var barHtml = ln.bit
        ? '<span class="snc-ch-bar is-yang' + (ln.moving ? ' is-mv' : '') + '"><i></i></span>'
        : '<span class="snc-ch-bar is-yin' + (ln.moving ? ' is-mv' : '') + '"><i></i><i></i></span>';
      var seTag = ln.isShi
        ? '<span class="snc-ch-se is-shi">' + esc(H('ora.shiYao', '世')) + '</span>'
        : (ln.isYing ? '<span class="snc-ch-se is-ying">' + esc(H('ora.yingYao', '应')) + '</span>' : '<span class="snc-ch-se"></span>');
      var fuHtml = ln.fuShen
        ? '<em class="snc-ch-fu" title="' + esc(ln.fuShen.relation + ln.fuShen.branch + ln.fuShen.element) + '">' + esc(H('ora.fuShen', '伏') + ln.fuShen.relationShort + ln.fuShen.branch) + '</em>'
        : '';
      var voidHtml = ln.isVoid ? '<em class="snc-ch-void">' + esc(H('ora.voidTag', '空')) + '</em>' : '';
      var chgHtml = ln.changed
        ? '<span class="snc-ch-chg"><em>' + esc(ln.mark) + '</em>' + esc(ln.changed.relationShort + ln.changed.branch + ln.changed.element) +
          (ln.changed.changeNote ? '<b>' + esc(ln.changed.changeNote) + '</b>' : '') + '</span>'
        : '<span class="snc-ch-chg is-dim">—</span>';

      rows.push(
        '<div class="snc-ch-row' + (ln.moving ? ' is-mv' : '') + (ln.isShi ? ' is-shi-row' : '') + '">' +
          '<span class="snc-ch-sp">' + esc(zh ? ln.spirit : ln.spiritEn.split(' ')[0]) + '</span>' +
          '<span class="snc-ch-main">' + esc(ln.relationShort + ln.branch + ln.element) + voidHtml + fuHtml + '</span>' +
          barHtml +
          seTag +
          chgHtml +
        '</div>'
      );
    }

    var mvMap = {};
    (five.movingIndices || []).forEach(function (idx) { mvMap[idx] = true; });
    var fiveList = [
      { role: H('ora.benHex', '本卦'), hex: five.ben, bits: five.benBits, mv: mvMap, active: true },
      five.zhi ? { role: H('ora.zhiHex', '之卦'), hex: five.zhi, bits: five.zhiBits, mv: null, active: true } : null,
      { role: H('ora.huHex', '互卦'), hex: five.hu, bits: five.huBits, mv: null },
      { role: H('ora.cuoHex', '错卦'), hex: five.cuo, bits: five.cuoBits, mv: null },
      { role: H('ora.zongHex', '综卦'), hex: five.zong, bits: five.zongBits, mv: null }
    ].filter(Boolean);

    var fiveHtml =
      '<div class="snc-ch-sec-hd">' + esc(H('ora.fiveHex', '五卦联动')) + '</div>' +
      '<div class="snc-ch-five">' +
        fiveList.map(function (it) {
          return '<div class="snc-ch-fchip' + (it.active ? ' is-hot' : '') + '">' +
            '<span>' + esc(it.role) + '</span>' +
            miniBarsHtml(it.bits, it.mv) +
            '<b>' + esc(it.hex ? it.hex.name : '—') + '</b>' +
          '</div>';
        }).join('') +
      '</div>';

    var zx = ly.zhuxi || {};
    var zxHtml =
      '<div class="snc-ch-box">' +
        '<div class="snc-ch-box-hd">✦ ' + esc(H('ora.zhuxiTitle', '朱熹用爻参考')) + '</div>' +
        '<div class="snc-ch-box-rule">' + esc(zh ? zx.ruleZh : zx.ruleEn) + '</div>' +
        (zx.focusTexts && zx.focusTexts.length
          ? '<div class="snc-ch-box-verse">' + zx.focusTexts.map(function (tx) { return '<div>' + esc(tx) + '</div>'; }).join('') + '</div>'
          : '') +
      '</div>';

    return '<div class="snc-ch-wrap">' +
      '<div class="snc-ch-meta">' + metaChips.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + dailyPill + '</div>' +
      '<div class="snc-ch-table">' + rows.join('') + '</div>' +
      fiveHtml +
      zxHtml +
    '</div>';
  }

  function renderMeihuaChartHtml(mh) {
    var zh = /^zh/i.test(getLang());
    var five = mh.five || {};
    var mvMap = {};
    mvMap[mh.movingIdx] = true;
    var tri = [
      { role: H('ora.benHex', '本卦'), hex: five.ben, bits: five.benBits, mv: mvMap, hot: true },
      { role: H('ora.huHex', '互卦'), hex: five.hu, bits: five.huBits, mv: null },
      { role: H('ora.zhiHex', '之卦'), hex: five.zhi, bits: five.zhiBits, mv: mvMap, hot: true }
    ];

    return '<div class="snc-ch-wrap">' +
      '<div class="snc-ch-meta"><span>' + esc(mh.seedLabel) + '</span><span>' + esc(mh.time.monthBranch + '月·' + mh.monthElement) + '</span></div>' +
      '<div class="snc-ch-tri">' +
        tri.map(function (it) {
          return '<div class="snc-ch-tcard' + (it.hot ? ' is-hot' : '') + '">' +
            '<span>' + esc(it.role) + '</span>' +
            miniBarsHtml(it.bits, it.mv) +
            '<b>' + esc(it.hex ? it.hex.fullName : '—') + '</b>' +
          '</div>';
        }).join('') +
      '</div>' +
      '<div class="snc-ch-tiyong is-' + esc(mh.verdict.level) + '">' +
        '<div class="snc-ch-ty-pair">' +
          '<div><small>' + esc(H('ora.tiHex', '体卦')) + ' (' + esc(zh ? mh.ti.posZh : mh.ti.posEn) + ')</small><b>' + esc(mh.ti.symbol + ' ' + mh.ti.trigram + mh.ti.element) + '</b></div>' +
          '<i>⇄</i>' +
          '<div><small>' + esc(H('ora.yongHex', '用卦')) + ' (' + esc(zh ? mh.yong.posZh : mh.yong.posEn) + ')</small><b>' + esc(mh.yong.symbol + ' ' + mh.yong.trigram + mh.yong.element) + '</b></div>' +
        '</div>' +
        '<div class="snc-ch-ty-verd">' + esc(zh ? mh.verdict.zh : mh.verdict.en) + '</div>' +
        '<div class="snc-ch-ty-desc">' + esc(zh ? mh.verdict.descZh : mh.verdict.descEn) + '</div>' +
      '</div>' +
      '<div class="snc-ch-kv2">' +
        '<div><span>' + esc(H('ora.seasonQi', '月令气势')) + '</span><b>' + esc(zh ? (mh.season.zh + '·' + mh.season.descZh) : mh.season.en) + '</b></div>' +
        '<div><span>' + esc(H('ora.endTrend', '变卦结局')) + '</span><b>' + esc(zh ? (mh.zhiYong.trigram + mh.zhiYong.element + '·' + mh.endVerdict.zh) : mh.endVerdict.en) + '</b></div>' +
      '</div>' +
      (mh.movingYaoText ? (
        '<div class="snc-ch-box">' +
          '<div class="snc-ch-box-hd">✦ ' + esc(zh ? ('第' + mh.movingLine + '爻动辞') : ('Moving Line ' + mh.movingLine)) + '</div>' +
          '<div class="snc-ch-box-verse"><div>' + esc(mh.movingYaoText) + '</div></div>' +
        '</div>'
      ) : '') +
      (five.hu ? (
        '<div class="snc-ch-box snc-ch-box-sub">' +
          '<div class="snc-ch-box-hd">✦ ' + esc(zh ? ('互卦演进 · ' + five.hu.fullName) : ('Mutual Process · ' + five.hu.fullName)) + '</div>' +
          '<div class="snc-ch-box-rule">' + esc(five.hu.tuanSummary || five.hu.innerOracle || five.hu.judgmentCn || '') + '</div>' +
        '</div>'
      ) : '') +
    '</div>';
  }

  function formatVerticalPoemHtml(poemStr, isZh) {
    var s = String(poemStr || '').trim();
    if (!s) return '';
    if (isZh) {
      var partsZh = s.split('。').filter(Boolean);
      if (partsZh.length >= 2) {
        return partsZh.map(function (ln) {
          return '<span class="snc-washi-pcol">' + esc(ln + '。') + '</span>';
        }).join('');
      }
    } else {
      // 和歌 5-7-5 上の句 / 7-7 下の句 严格分列，杜绝「鏡/の海を」断词
      var w = s.split(/\s+/).filter(Boolean);
      if (w.length >= 5) {
        return '<span class="snc-washi-pcol">' + esc(w.slice(0, 3).join('　')) + '</span>' +
          '<span class="snc-washi-pcol">' + esc(w.slice(3).join('　')) + '</span>';
      }
    }
    return '<span class="snc-washi-pcol">' + esc(s) + '</span>';
  }

  /* ── Stage C：和纸朱印御神签 & 韩国四柱万世历 · 380×610 左卡 + 右详盘 ── */
  function renderOmikujiLeftCardHtml(om) {
    var lang = getLang();
    var isJa = /^ja/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var isKo = /^ko/i.test(lang);
    var slip = om.slip, rk = om.rokuyo, ns = om.nineStar;
    var tierTxt = isJa ? slip.tier.ja : (isKo ? slip.tier.ko : (isZh ? slip.tier.zh : slip.tier.ja));
    var tierSub = (!isJa && !isZh) ? slip.tier.en : '';
    var poemMain = isJa ? slip.poemJa : (isZh ? slip.poemZh : slip.poemJa);
    var poemSub = (!isJa && !isZh) ? slip.poemEn : (isZh ? slip.poemJa : '');
    var rkLbl = isJa ? rk.ja : (isKo ? rk.ko : (isZh ? rk.zh : rk.en));
    var nsLbl = isJa ? ns.day.ja : (isKo ? ns.day.ko : (isZh ? ns.day.zh : ns.day.en));

    return '<div class="snc-washi-card">' +
      '<div class="snc-washi-top">' +
        '<span class="snc-washi-num">' + esc(slip.numKanji) + '</span>' +
        '<span class="snc-washi-stamp" aria-label="Shrine Seal">無限<br/>神籤</span>' +
      '</div>' +
      '<div class="snc-washi-mid">' +
        '<div class="snc-washi-tier" style="color:' + esc(slip.tier.color) + '">' + esc(tierTxt) + '</div>' +
        (tierSub ? '<div class="snc-washi-tieren">' + esc(tierSub) + '</div>' : '') +
        '<div class="snc-washi-poem">' + formatVerticalPoemHtml(poemMain, isZh) + '</div>' +
      '</div>' +
      (poemSub ? '<div class="snc-washi-sub">' + esc(poemSub) + '</div>' : '') +
      '<div class="snc-washi-foot">' +
        '<span>JST ' + esc(rk.jstDateStr) + '</span>' +
        '<span>' + esc(rkLbl) + ' · ' + esc(nsLbl) + '</span>' +
      '</div>' +
    '</div>';
  }

  function renderOmikujiRightHtml(om) {
    var lang = getLang();
    var isJa = /^ja/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var isKo = /^ko/i.test(lang);
    var slip = om.slip, rk = om.rokuyo, ns = om.nineStar;
    var cats = [
      { k: 'wish',   lbl: H('ora.jpWish', isJa ? '願望' : (isZh ? '愿望' : 'Wish')) },
      { k: 'love',   lbl: H('ora.jpLove', isJa ? '恋愛' : (isZh ? '恋爱' : 'Love')) },
      { k: 'work',   lbl: H('ora.jpWork', isJa ? '仕事' : (isZh ? '事业' : 'Work')) },
      { k: 'wealth', lbl: H('ora.jpWealth', isJa ? '金運' : (isZh ? '财运' : 'Wealth')) },
      { k: 'health', lbl: H('ora.jpHealth', isJa ? '健康' : (isZh ? '健康' : 'Health')) }
    ];
    var pickT = function (obj) { return isJa ? obj.ja : (isZh ? obj.zh : obj.en); };
    var noteTxt = isJa ? slip.noteJa : (isZh ? slip.noteZh : slip.noteEn);
    var rkLbl = isJa ? rk.ja : (isKo ? rk.ko : (isZh ? rk.zh : rk.en));
    var rkHours = isJa ? rk.hoursJa : (isKo ? rk.hoursKo : (isZh ? rk.hoursZh : rk.hoursEn));
    var rkNote = isJa ? rk.noteJa : (isZh ? rk.noteZh : rk.noteEn);
    var nsLbl = isJa ? ns.day.ja : (isKo ? ns.day.ko : (isZh ? ns.day.zh : ns.day.en));
    var nsDir = isJa ? ns.day.dirJa : (isZh ? ns.day.dirZh : ns.day.dirEn);
    var nsTip = isJa ? ns.day.tipJa : (isZh ? ns.day.tipZh : ns.day.tipEn);

    return '<div class="snc-ch-wrap snc-om-right">' +
      '<div class="snc-om-note">' + esc(noteTxt) + '</div>' +
      '<div class="snc-om-list">' +
        cats.map(function (c) {
          return '<div class="snc-om-item"><span>' + esc(c.lbl) + '</span><b>' + esc(pickT(slip.fortunes[c.k])) + '</b></div>';
        }).join('') +
      '</div>' +
      '<div class="snc-ch-kv2 snc-om-alm">' +
        '<div><span>' + esc(H('ora.jpRokuyo', '日本六曜')) + ' (JST)</span><b>' + esc(rkLbl + ' · ' + rkHours) + '</b><small>' + esc(rkNote) + '</small></div>' +
        '<div><span>' + esc(H('ora.jpNineStar', '九星气学')) + '</span><b>' + esc(nsLbl + ' · ' + nsDir) + '</b><small>' + esc(nsTip) + '</small></div>' +
      '</div>' +
    '</div>';
  }

  function renderSajuLeftCardHtml(sj) {
    var lang = getLang();
    var isKo = /^ko/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var colLbls = [
      H('ora.sajuHourPillar', isKo ? '시주' : (isZh ? '时柱' : 'Hour')),
      H('ora.sajuDayPillar',  isKo ? '일주' : (isZh ? '日柱' : 'Day')),
      H('ora.sajuMonthPillar',isKo ? '월주' : (isZh ? '月柱' : 'Month')),
      H('ora.sajuYearPillar', isKo ? '년주' : (isZh ? '年柱' : 'Year'))
    ];
    var pickGod = function (g) { return !g ? '—' : (isKo ? g.ko : (isZh ? g.zh : g.en)); };
    var pickDS  = function (d) { return !d ? '—' : (isKo ? d.ko : (isZh ? d.zh : d.en)); };
    var tc = sj.timeCorrection;
    var genderLbl = sj.input.gender === 'male' ? H('ora.sajuMale', '乾造 · 男') : H('ora.sajuFemale', '坤造 · 女');
    var eraNote = isKo ? tc.hist.eraNoteKo : (isZh ? tc.hist.eraNoteZh : tc.hist.eraNoteEn);
    var cityLbl = isKo ? sj.input.city.ko : (isZh ? sj.input.city.zh : sj.input.city.en);
    var corrPill = tc.applied
      ? (cityLbl + ' ' + (tc.minutes >= 0 ? '+' : '') + tc.minutes + (isKo ? '분' : (isZh ? '分' : 'm')))
      : (isKo ? '표준시' : (isZh ? '标准时' : 'Std Time'));
    var yjPill = sj.input.yajasi
      ? (isKo ? '야자시 분리' : (isZh ? '夜子时分离' : 'Yajasi'))
      : (isKo ? '조자시 통합' : (isZh ? '早子时合并' : 'Jojasi'));

    var colsHtml = sj.pillarOrder.map(function (pl, i) {
      if (pl.unknown) {
        return '<div class="snc-sj-col is-unk">' +
          '<div class="snc-sj-chd">' + esc(colLbls[i]) + '</div>' +
          '<div class="snc-sj-god">—</div>' +
          '<div class="snc-sj-tile is-empty">?</div>' +
          '<div class="snc-sj-tile is-empty">?</div>' +
          '<div class="snc-sj-hid">—</div>' +
          '<div class="snc-sj-ds">—</div>' +
        '</div>';
      }
      var hidStr = (pl.hidden || []).map(function (h) { return h.hanja; }).join(' ');
      var zGod = (pl.hidden && pl.hidden[0]) ? pickGod(pl.hidden[0].god) : '';
      var stemSub = isKo
        ? (pl.stem.ko + ' ' + pl.stem.yinYang + pl.stem.elKo)
        : (isZh ? ((pl.stem.yinYang === '+' ? '阳' : '阴') + pl.stem.el) : (pl.stem.yinYang + pl.stem.elEn));
      var branchSub = isKo
        ? (pl.branch.ko + ' ' + pl.branch.yinYang + pl.branch.elKo)
        : (isZh ? ((pl.branch.yinYang === '+' ? '阳' : '阴') + pl.branch.el) : (pl.branch.yinYang + pl.branch.elEn));
      return '<div class="snc-sj-col' + (pl.key === 'day' ? ' is-day' : '') + '">' +
        '<div class="snc-sj-chd">' + esc(colLbls[i]) + '</div>' +
        '<div class="snc-sj-god">' + esc(pickGod(pl.stemGod)) + '</div>' +
        '<div class="snc-sj-tile ' + esc(pl.stem.cls) + '">' +
          '<b>' + esc(pl.stem.hanja) + '</b>' +
          '<em>' + esc(stemSub) + '</em>' +
        '</div>' +
        '<div class="snc-sj-tile ' + esc(pl.branch.cls) + '">' +
          '<b>' + esc(pl.branch.hanja) + '</b>' +
          '<em>' + esc(branchSub) + '</em>' +
          (pl.isVoid ? '<i class="snc-sj-void">' + esc(H('ora.voidTag', '空')) + '</i>' : '') +
        '</div>' +
        '<div class="snc-sj-zgod">' + esc(zGod) + '</div>' +
        '<div class="snc-sj-hid">' + esc(hidStr || '—') + '</div>' +
        '<div class="snc-sj-ds">' + esc(pickDS(pl.lifeStage)) + '</div>' +
      '</div>';
    }).join('');

    var archTitle = isKo ? sj.dayMaster.archKo : (isZh ? sj.dayMaster.archZh : sj.dayMaster.archEn);
    var archDesc  = isKo ? sj.dayMaster.descKo : (isZh ? sj.dayMaster.descZh : sj.dayMaster.descEn);
    var topBrand = isZh ? 'BAZI' : 'MANSEORYEOK';
    var sjFoil = '';
    var sjHasFoil = false;
    try {
      var fr = global.SNC_CARD_FRAMES;
      var fnS = fr && (typeof fr.renderFolioBorderSvg === 'function' ? fr.renderFolioBorderSvg : fr.renderFrameSvg);
      if (typeof fnS === 'function') {
        sjFoil = '<div class="snc-ts-foil" aria-hidden="true">' + fnS(resolveActiveCardScheme(), 'inner', 'sj-l-foil') + '</div>';
        sjHasFoil = true;
      }
    } catch (_) {}

    return '<div class="snc-saju-card' + (sjHasFoil ? ' has-foil-frame' : '') + '">' +
      sjFoil +
      '<div class="snc-sj-top">' +
        '<div class="snc-sj-eyebrow">' + topBrand + ' · ' + esc(genderLbl) + '</div>' +
        '<div class="snc-sj-dt">' + esc(tc.rawText) + (tc.applied && tc.minutes !== 0 ? (' → ' + esc(tc.adjustedText.slice(5))) : '') + '</div>' +
        '<div class="snc-sj-tags"><span>' + esc(corrPill) + '</span><span>' + esc(yjPill) + '</span><span>' + esc(eraNote) + '</span></div>' +
      '</div>' +
      '<div class="snc-sj-grid">' + colsHtml + '</div>' +
      '<div class="snc-sj-arch">' +
        '<div class="snc-sj-arch-hd"><b>' + esc(archTitle) + '</b><span>' + esc((isKo ? '공망 ' : '空亡 ') + sj.dayVoid) + '</span></div>' +
        '<p>' + esc(archDesc) + '</p>' +
      '</div>' +
    '</div>';
  }

  function renderSajuRightHtml(sj) {
    var lang = getLang();
    var isKo = /^ko/i.test(lang);
    var isZh = /^zh/i.test(lang);
    var pickGod = function (g) { return !g ? '' : (isKo ? g.ko : (isZh ? g.zh : g.en)); };

    var barsHtml = sj.elements.map(function (el) {
      var lbl = isKo ? (el.ko + '(' + el.zh + ')') : (isZh ? el.zh : el.en);
      return '<div class="snc-sj-ebar">' +
        '<span class="snc-sj-elbl ' + esc(el.cls) + '">' + esc(lbl) + '</span>' +
        '<div class="snc-sj-etrack"><i style="width:' + Math.max(4, el.pct) + '%;background:' + esc(el.color) + '"></i></div>' +
        '<em class="snc-sj-epct">' + el.pct + '%</em>' +
      '</div>';
    }).join('');

    var stTitle = isKo ? sj.strength.ko : (isZh ? sj.strength.zh : sj.strength.en);
    var stDesc  = isKo ? sj.strength.descKo : (isZh ? sj.strength.descZh : sj.strength.descEn);

    var daeunHtml = (sj.daeun || []).map(function (dy, idx) {
      var isFocus = sj.selectedDaeunIdx === idx || (sj.selectedDaeunIdx < 0 && dy.isCurrent);
      return '<button type="button" class="snc-sj-dy' + (isFocus ? ' is-on' : '') + (dy.isCurrent ? ' is-now' : '') + '" data-saju-daeun="' + idx + '">' +
        '<small>' + dy.startAge + (isKo ? '세' : (isZh ? '岁' : 'y')) + '</small>' +
        '<b>' + esc(dy.gz) + '</b>' +
        '<em>' + esc(isKo ? dy.ko : pickGod(dy.god)) + '</em>' +
        '<i>' + dy.startYear + '</i>' +
      '</button>';
    }).join('');

    var focusDy = (sj.selectedDaeunIdx >= 0 && sj.daeun[sj.selectedDaeunIdx])
      ? sj.daeun[sj.selectedDaeunIdx]
      : (sj.daeun.filter(function (d) { return d.isCurrent; })[0] || sj.daeun[0] || null);
    var dyFocusHtml = focusDy
      ? ('<div class="snc-sj-dy-focus">' +
          '<b>✦ ' + focusDy.startAge + (isKo ? '세 대운 · ' : (isZh ? '岁大运 · ' : 'y Cycle · ')) +
            esc(focusDy.gz + (isKo ? ('(' + focusDy.ko + ')') : '')) + ' · ' + esc(pickGod(focusDy.god)) + '</b>' +
          '<span>' + focusDy.startYear + '–' + focusDy.endYear + ' · ' +
            esc(isKo ? 'AI 해석 시 이 대운을 중심으로 풀이합니다' : (isZh ? '点击 AI 解签将重点剖析此十年运势' : 'AI reading focuses on this 10-year cycle')) +
          '</span>' +
        '</div>')
      : '';

    return '<div class="snc-ch-wrap snc-sj-right">' +
      '<div class="snc-ch-sec-hd">' + esc(H('ora.sajuElements', '五行分布')) + '</div>' +
      '<div class="snc-sj-ebars">' + barsHtml + '</div>' +
      '<div class="snc-ch-box">' +
        '<div class="snc-ch-box-hd">✦ ' + esc(H('ora.sajuStrength', '日主强弱')) + ' · ' + esc(stTitle) + ' (' + sj.strength.ratioPct + '%)</div>' +
        '<div class="snc-ch-box-rule">' + esc(stDesc) + '</div>' +
      '</div>' +
      '<div class="snc-ch-sec-hd">' + esc(H('ora.sajuDaeun', '十年大运')) + ' · ' + esc(H('ora.sajuSeun', '今年流年')) + ' ' + sj.seun.year + ' ' + esc(sj.seun.gz + (isKo ? (' ' + sj.seun.ko) : '')) + '</div>' +
      '<div class="snc-sj-dylist">' + daeunHtml + '</div>' +
      dyFocusHtml +
    '</div>';
  }

  /* ── Phase 7B (#10)：全牌阵统一主页典藏极简星龛左卡 + 右交互微缩星龛阵图 ── */
  function renderTarotSpreadLeftCardHtml(ts, focusIdx, scheme) {
    var picks = ts.picks || [];
    var idx = Math.max(0, Math.min(picks.length - 1, focusIdx || 0));
    var pk = picks[idx];
    if (!pk || !pk.card) return '<div class="snc-ts-card"></div>';
    var c = pk.card;
    var lang = getLang();
    var isZh = /^zh/i.test(lang);
    var isLight = curCtx ? (curCtx.realm === 'surface') : (document.body && document.body.classList.contains('light-hud'));
    var navHtml = picks.length > 1
      ? ('<div class="snc-ts-nav is-overlay">' +
          '<button type="button" data-tarot-step="-1">‹ ' + esc(H('ora.tarotPrev', isZh ? '上一位' : 'Prev')) + '</button>' +
          '<span>' + (idx + 1) + ' / ' + picks.length + '</span>' +
          '<button type="button" data-tarot-step="1">' + esc(H('ora.tarotNext', isZh ? '下一位' : 'Next')) + ' ›</button>' +
        '</div>')
      : '';
    var curatorBtn = '<button type="button" class="snc-ts-cur-btn" data-tarot-curator="1">🏛 ' + esc(isZh ? '古版原画' : 'Plates') + '</button>';

    if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml === 'function') {
      return '<div class="snc-ts-card is-celestial' + (isLight ? ' is-light' : ' is-dark') + '" data-scheme="' + esc(scheme || resolveActiveCardScheme()) + '">' +
        global.SNC_TAROT_CELESTIAL.renderFullCollectorCardHtml(c, {
          reversed: pk.reversed,
          isLight: isLight,
          scheme: scheme || resolveActiveCardScheme(),
          uid: 'ts-l-' + idx,
          topTag: pk.slotLabel
        }) +
        '<div class="snc-ts-over-top">' + curatorBtn + '</div>' +
        navHtml +
      '</div>';
    }

    var oriTxt = pk.reversed ? H('ora.tarotRev', isZh ? '逆位' : 'Reversed') : H('ora.tarotUp', isZh ? '正位' : 'Upright');
    return '<div class="snc-ts-card" data-scheme="' + esc(scheme || resolveActiveCardScheme()) + '">' +
      '<div class="snc-ts-top">' +
        '<span class="snc-ts-pos">' + esc(pk.slotLabel) + '</span>' +
        '<span class="snc-ts-ori' + (pk.reversed ? ' is-rev' : '') + '">' + esc(oriTxt) + '</span>' +
      '</div>' +
      '<div class="snc-ts-artframe">' +
        '<img class="snc-ts-img' + (pk.reversed ? ' is-rev' : '') + '" src="' + esc(c.imgUrl) + '" alt="' + esc(c.nameEn) + '" loading="eager"/>' +
      '</div>' +
      '<div class="snc-ts-meta">' +
        '<div class="snc-ts-title">' + esc(c.name) + '</div>' +
      '</div>' +
      navHtml +
    '</div>';
  }

  function renderTarotSpreadRightHtml(ts, focusIdx) {
    var picks = ts.picks || [];
    var idx = Math.max(0, Math.min(picks.length - 1, focusIdx || 0));
    var cur = picks[idx] || picks[0];
    var lang = getLang();
    var isZh = /^zh/i.test(lang);
    var isLight = curCtx ? (curCtx.realm === 'surface') : (document.body && document.body.classList.contains('light-hud'));

    function miniBtn(i, extraCls) {
      var pk = picks[i];
      if (!pk || !pk.card) return '';
      var isCross = String(extraCls || '').indexOf('is-cross') !== -1;
      var innerHtml;
      if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml === 'function') {
        var scMini = resolveActiveCardScheme();
        if (isCross) {
          innerHtml = '<div class="snc-cc-mini-cross-host">' +
            global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml(pk.card, { reversed: pk.reversed, isLight: isLight, scheme: scMini, microMap: true, showIndex: false, isCross: true }) +
          '</div>';
        } else {
          innerHtml = global.SNC_TAROT_CELESTIAL.renderMiniCollectorCardHtml(pk.card, { reversed: pk.reversed, isLight: isLight, scheme: scMini, microMap: true, showIndex: false });
        }
      } else {
        innerHtml = '<img src="' + esc(pk.card.imgUrl) + '" alt="' + esc(pk.card.nameEn) + '"/><i>' + (i + 1) + '</i>';
      }
      return '<button type="button" class="snc-ts-mini is-celestial' + (extraCls ? (' ' + extraCls) : '') + (i === idx ? ' is-on' : '') + (pk.reversed ? ' is-rev' : '') + '" data-tarot-focus="' + i + '" title="' + esc(pk.slotLabel + ' · ' + pk.card.name) + '">' +
        innerHtml +
      '</button>';
    }

    var mapHtml = '';
    if (picks.length >= 10) {
      mapHtml =
        '<div class="snc-ts-ccmap">' +
          '<div class="snc-ts-cc-cross">' +
            '<div class="snc-ts-cc-p top">' + miniBtn(4, '') + '</div>' +
            '<div class="snc-ts-cc-p left">' + miniBtn(3, '') + '</div>' +
            '<div class="snc-ts-cc-p center">' + miniBtn(0, 'is-core') + miniBtn(1, 'is-cross') + '</div>' +
            '<div class="snc-ts-cc-p right">' + miniBtn(5, '') + '</div>' +
            '<div class="snc-ts-cc-p bottom">' + miniBtn(2, '') + '</div>' +
          '</div>' +
          '<div class="snc-ts-cc-staff">' +
            miniBtn(9, '') + miniBtn(8, '') + miniBtn(7, '') + miniBtn(6, '') +
          '</div>' +
        '</div>';
    } else if (picks.length === 5) {
      mapHtml =
        '<div class="snc-ts-5map">' +
          '<div class="snc-ts-5p top">' + miniBtn(3, '') + '</div>' +
          '<div class="snc-ts-5p left">' + miniBtn(1, '') + '</div>' +
          '<div class="snc-ts-5p center">' + miniBtn(0, '') + '</div>' +
          '<div class="snc-ts-5p right">' + miniBtn(2, '') + '</div>' +
          '<div class="snc-ts-5p bottom">' + miniBtn(4, '') + '</div>' +
        '</div>';
    } else {
      mapHtml = '<div class="snc-ts-rowmap">' + picks.map(function (_, i) { return miniBtn(i, ''); }).join('') + '</div>';
    }

    var elBars = (ts.elements || []).map(function (el) {
      var barW = el.count > 0 ? Math.max(8, el.pct) : 0;
      return '<div class="snc-ts-elchip">' +
        '<span class="' + esc(el.cls || '') + '" style="color:' + esc(el.color) + '">' + esc(el.label) + '</span>' +
        '<b>' + el.count + '</b>' +
        '<div class="snc-ts-eltr"><i class="' + esc(el.cls || '') + '" style="width:' + barW + '%;background:' + esc(el.color) + (barW ? '' : ';opacity:0') + '"></i></div>' +
      '</div>';
    }).join('');

    var focusRead = cur && cur.card
      ? ('<div class="snc-ch-box snc-ts-read">' +
          '<div class="snc-ch-box-hd">✦ ' + esc(cur.slotLabel + ' · ' + cur.card.name) + '</div>' +
          '<div class="snc-ts-read-kw">' + esc((cur.reversed ? H('ora.tarotRev', isZh ? '逆位' : 'Reversed') : H('ora.tarotUp', isZh ? '正位' : 'Upright')) + ' · ' + cur.card.keywords) + '</div>' +
          '<div class="snc-ch-box-rule">' + esc(cur.card.meaning) + '</div>' +
        '</div>')
      : '';

    var curCta = cur && cur.card
      ? ('<button type="button" class="snc-cur-open-all" data-tarot-open-curator="1">🏛 ' +
          esc(isZh ? ('考据「' + cur.card.name + '」古版原画 (1701/1909) →') : ('Inspect 1701 / 1909 Historical Plates →')) +
        '</button>')
      : '';

    return '<div class="snc-ch-wrap snc-ts-right">' +
      mapHtml +
      '<div class="snc-ts-elgrid">' + elBars + '</div>' +
      focusRead +
      curCta +
    '</div>';
  }

  function renderPanel() {
    if (!dom || !panelMode) return;
    syncLabels();
    if (panelMode === 'archive') {
      dom.clearBtn.hidden = true;
      var activeCard = null;
      var isRevA = false;
      var preferMars = false;
      if (curCtx && curCtx.tarotSpread && curCtx.tarotSpread.picks) {
        var pkA = curCtx.tarotSpread.picks[curCtx.tarotFocusIdx || 0] || curCtx.tarotSpread.picks[0];
        activeCard = pkA && pkA.card ? pkA.card : 'm00';
        isRevA = Boolean(pkA && pkA.reversed);
      } else if (curCtx) {
        activeCard = curCtx.cardId || curCtx.numeral || '0';
        isRevA = /逆位|reversed/i.test(String(curCtx.orientation || ''));
        preferMars = true;
      }
      var zhA = /^zh/i.test(getLang());
      dom.eyebrow.textContent = 'CURATORIUM · 1701 BNF × 1909 RWS';
      dom.pTitle.textContent = zhA ? '古版原画考据' : 'Historical Plates';
      if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.renderCuratorPanelHtml === 'function') {
        dom.pBody.innerHTML = global.SNC_TAROT_CELESTIAL.renderCuratorPanelHtml(activeCard, {
          edition: curCtx && curCtx._curatorEd ? curCtx._curatorEd : (preferMars ? 'marseille1701' : 'rws1909'),
          preferMarseille: preferMars,
          reversed: isRevA
        });
      } else {
        dom.pBody.innerHTML = '<div class="snc-ora-empty">—</div>';
      }
      return;
    }
    if (panelMode === 'chart') {
      dom.clearBtn.hidden = true;
      if (curCtx && curCtx.tarotSpread) {
        dom.eyebrow.textContent = 'CELESTIAL TAROT · ' + (curCtx.tarotSpread.spreadCount || 1) + '-CARD SPREAD';
        dom.pTitle.textContent = curCtx.tarotSpread.spreadTitle || H('ora.tarotSpreadTitle', '星穹塔罗牌阵');
        dom.pBody.innerHTML = renderTarotSpreadRightHtml(curCtx.tarotSpread, curCtx.tarotFocusIdx || 0);
      } else if (curCtx && curCtx.omikuji) {
        dom.eyebrow.textContent = 'OMIKUJI · ROKUYO · NINE STAR';
        dom.pTitle.textContent = H('ora.omikujiTitle', '和纸朱印 · 御神签');
        dom.pBody.innerHTML = renderOmikujiRightHtml(curCtx.omikuji);
      } else if (curCtx && curCtx.saju) {
        dom.eyebrow.textContent = 'SAJU · FIVE ELEMENTS · DAEUN';
        dom.pTitle.textContent = H('ora.sajuTitle', '四柱八字 · 万世历');
        dom.pBody.innerHTML = renderSajuRightHtml(curCtx.saju);
      } else if (curCtx && curCtx.meihua) {
        dom.eyebrow.textContent = 'MEIHUA · TI-YONG CHART';
        dom.pTitle.textContent = H('ora.meihuaTitle', '梅花易数体用盘');
        dom.pBody.innerHTML = renderMeihuaChartHtml(curCtx.meihua);
      } else if (curCtx && curCtx.liuyao) {
        dom.eyebrow.textContent = 'LIUYAO · JINGFANG NAJIA';
        dom.pTitle.textContent = H('ora.liuyaoTitle', '六爻京房纳甲盘');
        dom.pBody.innerHTML = renderLiuyaoChartHtml(curCtx.liuyao, curCtx);
      } else {
        dom.eyebrow.textContent = 'CODEX · CHART';
        dom.pTitle.textContent = H('ora.chartTab', '排盘详析');
        dom.pBody.innerHTML = '<div class="snc-ora-empty">—</div>';
      }
      return;
    }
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
        var isZhErr = /^zh/i.test(getLang());
        var errTxt = (curCtx && curCtx._aiErr) || H('ora.aiNoKey', '尚未配置文本模型密钥');
        var retryLbl = isZhErr ? '↻ 重试 AI 解读' : '↻ Retry AI Reading';
        dom.pBody.innerHTML =
          '<div class="snc-ora-reading">' + esc(errTxt) + '</div>' +
          '<div style="margin-top:12px;display:flex;justify-content:flex-start">' +
            '<button type="button" class="snc-ora-mini" data-ora-act="retry-ai">' + esc(retryLbl) + '</button>' +
          '</div>';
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

  function setPendingMeta(meta) {
    pendingMeta = meta && typeof meta === 'object' ? Object.assign({}, meta) : null;
  }

  function attach(ctx) {
    ensureDom();
    var meta = pendingMeta;
    pendingMeta = null;
    var enriched = Object.assign({}, ctx || {});
    if (meta) {
      if (meta.oracleType) enriched.oracleType = meta.oracleType;
      if (Array.isArray(meta.movingIndices)) enriched.movingIndices = meta.movingIndices;
      if (meta.rawLines) enriched.rawLines = meta.rawLines;
      if (meta.meihua) enriched.meihua = meta.meihua;
      if (meta.liuyao) enriched.liuyao = meta.liuyao;
      if (meta.isDaily) enriched.isDaily = true;
      if (meta.streak) enriched.streak = meta.streak;
    }

    if (!Array.isArray(enriched.bits) || enriched.bits.length !== 6) {
      var rawKey = String(enriched.cardId || '').trim();
      if (/^[01]{6}$/.test(rawKey)) {
        enriched.bits = rawKey.split('').map(function (ch) { return ch === '1' ? 1 : 0; });
      }
    }

    // 凡 6 爻卦象均自动补算专业京房纳甲排盘（若为梅花则保留梅花体用盘）
    var eng = global.SNC_YIJING_ENGINE;
    if (eng && Array.isArray(enriched.bits) && enriched.bits.length === 6) {
      if (enriched.meihua) {
        enriched.oracleType = 'meihua';
        enriched.chartSummary = enriched.meihua.chartSummary || '';
        enriched.orientation = enriched.orientation || (enriched.meihua.verdict ? enriched.meihua.verdict.zh : '');
      } else {
        enriched.oracleType = 'liuyao';
        if (!enriched.liuyao) {
          enriched.liuyao = eng.analyzeLiuyao({
            bits: enriched.bits,
            movingIndices: enriched.movingIndices || [],
            rawLines: enriched.rawLines || null,
            date: new Date(),
            lang: getLang()
          });
        }
        enriched.chartSummary = enriched.liuyao.chartSummary || '';
        if (!enriched.orientation && enriched.liuyao.five && enriched.liuyao.five.zhi) {
          enriched.orientation = '→ ' + enriched.liuyao.five.zhi.fullName;
        }
      }
    }

    var saved = recordDraw(enriched);
    curCtx = Object.assign({}, enriched, saved || {});
    curCtx.liuyao = enriched.liuyao || null;
    curCtx.meihua = enriched.meihua || null;
    curCtx.chartSummary = enriched.chartSummary || (saved && saved.chartSummary) || '';
    curCtx._aiErr = '';
    dom.dock.dataset.realm = curCtx.realm === 'surface' ? 'surface' : 'inner';
    dom.dock.dataset.kind = '';
    dom.panel.dataset.realm = dom.dock.dataset.realm;
    dom.panel.dataset.kind = '';
    syncPanelPalette();
    syncLabels();
    dom.dock.classList.add('open');

    if (meta && meta.autoOpenChart && hasChartContext(curCtx)) {
      openPanel('chart');
    } else if (panelMode) {
      if (panelMode === 'chart' && !hasChartContext(curCtx)) closePanel();
      else renderPanel();
    }
  }

  function openStandalone(opts) {
    opts = opts || {};
    ensureDom();
    var isOmikuji = opts.oracleType === 'omikuji' && opts.omikuji;
    var isSaju = opts.oracleType === 'saju' && opts.saju;
    var isTarotSpread = opts.oracleType === 'tarot_spread' && opts.tarotSpread;
    if (!isOmikuji && !isSaju && !isTarotSpread) return;

    var ctx;
    var locLang = getLang();
    var locJa = /^ja/i.test(locLang), locKo = /^ko/i.test(locLang), locZh = /^zh/i.test(locLang);
    if (isTarotSpread) {
      var ts = opts.tarotSpread;
      var fIdx0 = typeof opts.focusIndex === 'number' ? opts.focusIndex : 0;
      var primaryPk = (ts.picks && ts.picks[fIdx0]) || (ts.picks && ts.picks[0]) || null;
      // 预加载当前牌阵所有统一星龛 SVG 与历史原画资源，供 1080×1520 离线海报同步绘制
      ts._imgMap = ts._imgMap || {};
      (ts.picks || []).forEach(function (pk) {
        if (pk && pk.card) {
          if (global.SNC_TAROT_CELESTIAL && typeof global.SNC_TAROT_CELESTIAL.preloadCardSvgImage === 'function') {
            global.SNC_TAROT_CELESTIAL.preloadCardSvgImage(pk.card);
          }
          if (pk.card.imgUrl && !ts._imgMap[pk.card.id]) {
            var im = new Image();
            im.src = pk.card.imgUrl;
            ts._imgMap[pk.card.id] = im;
          }
        }
      });
      var hostIsLight = Boolean(document.body && document.body.classList && document.body.classList.contains('light-hud'));
      ctx = {
        world: opts.world || 'astral',
        realm: hostIsLight ? 'surface' : 'inner',
        deck: 'rws78',
        scheme: opts.scheme || resolveActiveCardScheme(),
        oracleType: 'tarot_spread',
        cardId: primaryPk && primaryPk.card ? primaryPk.card.id : 'm00',
        numeral: primaryPk && primaryPk.card ? primaryPk.card.roman : '✦',
        title: ts.spreadTitle + (primaryPk && primaryPk.card ? (' · ' + primaryPk.card.name) : ''),
        sub: (locZh ? '星穹全牌 78 · ' : 'Celestial Tarot 78 · ') + (ts.picks ? ts.picks.length : 1) + (locZh ? '牌阵' : ' Cards'),
        orientation: primaryPk ? (primaryPk.reversed ? (locZh ? '逆位' : 'Reversed') : (locZh ? '正位' : 'Upright')) : '',
        keywords: primaryPk && primaryPk.card ? primaryPk.card.keywords : '',
        verse: primaryPk && primaryPk.card ? primaryPk.card.verse : '',
        omen: primaryPk && primaryPk.card ? primaryPk.card.meaning : '',
        question: opts.question || '',
        tarotSpread: ts,
        tarotFocusIdx: fIdx0,
        chartSummary: ts.chartSummary || ''
      };
      curCtx = ctx;
      dom.soloCard.dataset.kind = 'tarot_spread';
      dom.soloCard.innerHTML = renderTarotSpreadLeftCardHtml(ts, fIdx0, ctx.scheme);
    } else if (isOmikuji) {
      var om = opts.omikuji;
      var sl = om.slip;
      ctx = {
        world: opts.world || 'astral',
        realm: 'surface',
        deck: 'omikuji',
        oracleType: 'omikuji',
        cardId: 'omikuji-' + sl.num,
        numeral: locJa ? sl.tier.ja : (locKo ? sl.tier.ko : (locZh ? sl.tier.zh : sl.tier.ja)),
        title: sl.numKanji + ' · ' + (locJa ? sl.tier.ja : (locKo ? sl.tier.ko : (locZh ? sl.tier.zh : sl.tier.ja))),
        sub: (locJa ? om.rokuyo.ja : (locKo ? om.rokuyo.ko : (locZh ? om.rokuyo.zh : om.rokuyo.en))) + ' · ' + (locJa ? om.nineStar.day.ja : (locKo ? om.nineStar.day.ko : (locZh ? om.nineStar.day.zh : om.nineStar.day.en))),
        orientation: locJa ? '' : sl.tier.en,
        keywords: locJa ? om.rokuyo.hoursJa : (locKo ? om.rokuyo.hoursKo : (locZh ? om.rokuyo.hoursZh : om.rokuyo.hoursEn)),
        verse: locJa ? sl.poemJa : (locZh ? sl.poemZh : sl.poemJa),
        omen: locJa ? sl.noteJa : (locZh ? sl.noteZh : sl.noteEn),
        question: opts.question || '',
        omikuji: om,
        chartSummary: om.chartSummary || ''
      };
      dom.soloCard.dataset.kind = 'omikuji';
      dom.soloCard.innerHTML = renderOmikujiLeftCardHtml(om);
    } else {
      var sj = opts.saju;
      var p = sj.pillars;
      ctx = {
        world: opts.world || 'astral',
        realm: 'inner',
        deck: 'saju',
        oracleType: 'saju',
        cardId: 'saju-' + sj.timeCorrection.rawText,
        numeral: sj.dayMaster.hanja,
        title: [p.year.gz, p.month.gz, p.day.gz, p.hour.unknown ? '??' : p.hour.gz].join(' · '),
        sub: locKo ? sj.dayMaster.archKo : (locZh ? sj.dayMaster.archZh : sj.dayMaster.archEn),
        orientation: locKo ? sj.strength.ko : (locZh ? sj.strength.zh : sj.strength.en),
        keywords: sj.elements.map(function (e) { return (locKo ? e.ko : (locZh ? e.zh : e.en)) + e.pct + '%'; }).join(' '),
        verse: locKo ? sj.dayMaster.descKo : (locZh ? sj.dayMaster.descZh : sj.dayMaster.descEn),
        omen: locKo ? sj.strength.descKo : (locZh ? sj.strength.descZh : sj.strength.descEn),
        question: opts.question || '',
        saju: sj,
        chartSummary: sj.chartSummary || ''
      };
      dom.soloCard.dataset.kind = 'saju';
      dom.soloCard.innerHTML = renderSajuLeftCardHtml(sj);
    }

    var saved = opts.skipRecord ? null : recordDraw(ctx);
    curCtx = Object.assign({}, ctx, saved || {});
    curCtx.omikuji = ctx.omikuji || null;
    curCtx.saju = ctx.saju || null;
    curCtx.tarotSpread = ctx.tarotSpread || null;
    curCtx.tarotFocusIdx = ctx.tarotFocusIdx || 0;
    curCtx.scheme = ctx.scheme || resolveActiveCardScheme();
    curCtx.chartSummary = ctx.chartSummary || '';
    curCtx._aiErr = '';

    soloOpen = true;
    dom.soloScrim.classList.add('open');
    dom.soloStage.classList.add('open');
    dom.dock.dataset.realm = curCtx.realm === 'surface' ? 'surface' : 'inner';
    dom.dock.dataset.kind = isOmikuji ? 'omikuji' : (isTarotSpread ? 'tarot_spread' : 'saju');
    dom.panel.dataset.kind = isOmikuji ? 'omikuji' : (isTarotSpread ? 'tarot_spread' : 'saju');
    syncPanelFoil();
    syncLabels();
    dom.dock.classList.add('open');
    openPanel('chart');
  }

  global.addEventListener('storage', function (ev) {
    if (!ev || !curCtx) return;
    if (ev.key === 'snc.card.frame.scheme' || ev.key === 'snc_card_frame_scheme') {
      curCtx.scheme = resolveActiveCardScheme();
      syncPanelFoil();
    } else if (ev.key === 'snc.palette.v1') {
      syncPanelPalette(ev.newValue);
    }
  });

  function closeStandalone() {
    if (!dom || !soloOpen) return;
    soloOpen = false;
    dom.soloScrim.classList.remove('open');
    dom.soloStage.classList.remove('open');
    detach();
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && soloOpen) {
      e.preventDefault();
      closeStandalone();
    }
  });

  function detach() {
    if (!dom) return;
    if (dom.loupe) dom.loupe.classList.remove('show');
    closePanel();
    dom.dock.classList.remove('open');
    if (soloOpen) {
      soloOpen = false;
      dom.soloScrim.classList.remove('open');
      dom.soloStage.classList.remove('open');
    }
    curCtx = null;
  }

  global.SNC_ORACLE_CLOSURE = {
    attach: attach,
    detach: detach,
    openStandalone: openStandalone,
    closeStandalone: closeStandalone,
    setPendingMeta: setPendingMeta,
    syncScheme: function (sc) {
      if (curCtx && (sc === 'c1' || sc === 'c2' || sc === 'c3')) curCtx.scheme = sc;
      syncPanelFoil();
    },
    syncPalette: syncPanelPalette,
    getHistory: loadHistory,
    clearHistory: function () { saveHistory([]); renderPanel(); },
    exportShareCard: exportShareCard,
    requestAiReading: requestAiReading,
    openChart: function () { if (hasChartContext(curCtx)) openPanel('chart'); },
    openHistory: function () { openPanel('history'); },
    renderShareCardCanvas: renderShareCardCanvas
  };
})(window);
