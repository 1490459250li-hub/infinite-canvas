import {
  CHANNELS,
  SHICHEN_LIGHTING,
  MASTERPIECE_GALLERY,
  CRYSTAL_MATERIAL_PROFILES,
  computeLiveAstronomy,
  TiangongEngine
} from './tiangong-engine.js';
import { ORACLE_DECKS } from './oracle-decks.js';

const DEG2RAD = Math.PI / 180;
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

    const $ = (id) => document.getElementById(id);
    const els = {
      stage: $('tiangong-stage'),
      loader: $('loader'),
      loaderFill: $('loader-fill'),
      loaderStatus: $('loader-status'),
      btnRealm: $('btn-realm-toggle'),
      lblSurf: $('lbl-surf'),
      lblInner: $('lbl-inner'),
      chNumCur: $('ch-num-cur'),
      chFill: $('ch-meter-fill'),
      chTitle: $('ch-title'),
      chLatin: $('ch-latin'),
      heroBox: $('hud-left-hero'),
      chDesc: $('ch-desc'),
      detailMeta: $('detail-meta'),
      trsLeft: $('trs-left'),
      trsRight: $('trs-right'),
      actLabel: $('act-label'),
      actSub: $('act-sub'),
      seedInput: $('oracle-seed'),
      btnAction: $('btn-channel-action'),
      oracleResult: $('oracle-result'),
      orTitle: $('or-title'),
      orSub: $('or-sub'),
      orOmen: $('or-omen'),
      orPrompt: $('or-prompt'),
      btnCopy: $('btn-copy-prompt'),
      btnGoCanvasPrompt: $('btn-go-canvas-with-prompt'),
      rightRail: $('right-rail'),
      ephArc: $('ephemeris-arc'),
      hintScroll: $('hint-scroll'),
      btnAudio: $('btn-audio'),
      btnPerf: $('btn-perf'),
      knobHint: $('knob-hint'),
      btnPrimaryNav: $('btn-primary-nav'),
      navZh: $('nav-zh'),
      navEn: $('nav-en'),
      portalOverlay: $('portal-overlay'),
      portalPromptBox: $('portal-prompt-box'),
      btnReturnHome: $('btn-return-home'),
    };

    let activePrompt = '';

    // === 右侧弧形表盘刻度索引几何与动效控制器（1:1 复刻意向图 1） ===
    const RAIL_CFG = {
      cx: -340,
      cy: 300,
      rMain: 604,
      rInner: 593,
      rOuter: 616,
      rText: 627,
      angles: [-13.0, -7.8, -2.6, 2.6, 7.8, 13.0],
    };

    function railPt(r, deg) {
      const rad = deg * DEG2RAD;
      return { x: RAIL_CFG.cx + r * Math.cos(rad), y: RAIL_CFG.cy + r * Math.sin(rad) };
    }
    function railArcPath(r, degStart, degEnd) {
      const p0 = railPt(r, degStart);
      const p1 = railPt(r, degEnd);
      const sweep = degEnd >= degStart ? 1 : 0;
      return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${r} ${r} 0 0 ${sweep} ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
    }

    function updateRailActiveVisual(idx) {
      const safeIdx = clamp(idx, 0, CHANNELS.length - 1);
      const deg = RAIL_CFG.angles[safeIdx];
      const pt = railPt(RAIL_CFG.rMain, deg);

      // 1. 活跃四芒星移位至当前频道弧点
      const star = $('rail-star-active');
      if (star) star.setAttribute('transform', `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`);

      // 2. 活跃弧段微光高亮（±3.1°）
      const actArc = $('rail-active-arc');
      if (actArc) actArc.setAttribute('d', railArcPath(RAIL_CFG.rMain, deg - 3.1, deg + 3.1));

      // 3. 精密刻度盘随频道切换轻柔阻尼旋转（与 3D 浑天仪机械共振）
      const ticksGrp = $('rail-dial-ticks');
      if (ticksGrp) {
        const rotDeg = -(safeIdx - 2.5) * 1.65;
        ticksGrp.setAttribute('transform', `rotate(${rotDeg.toFixed(2)} ${RAIL_CFG.cx} ${RAIL_CFG.cy})`);
      }

      // 4. 隐藏当前点位的静态小星点，防止与四芒星重叠
      const dotNodes = $('rail-star-dots')?.children || [];
      for (let i = 0; i < dotNodes.length; i++) {
        dotNodes[i].style.opacity = i === safeIdx ? '0' : '1';
      }

      // 5. 45°折线引出线：紧贴当前活跃文字底缘向右延伸，再以 45° 斜角连至弧轨四芒星
      const elbow = $('rail-active-elbow');
      const activeBtn = $('rail-items-layer')?.querySelectorAll('.rail-item')[safeIdx];
      if (elbow && activeBtn) {
        const w = Math.max(88, activeBtn.offsetWidth || 110);
        const yLine = pt.y + 13.5;
        const xRightText = pt.x - 24;
        const xStart = Math.max(8, xRightText - w - 6);
        const xBend = pt.x - 14.5;
        elbow.setAttribute(
          'd',
          `M ${xStart.toFixed(1)} ${yLine.toFixed(1)} L ${xBend.toFixed(1)} ${yLine.toFixed(1)} L ${(pt.x - 1.5).toFixed(1)} ${(pt.y + 1.5).toFixed(1)}`
        );
      }
    }

    function buildRail() {
      const itemsLayer = $('rail-items-layer');
      const ticksGrp = $('rail-dial-ticks');
      const dotsGrp = $('rail-star-dots');
      const ns = 'http://www.w3.org/2000/svg';

      // 构建同心表盘弧线与上下表裏铭文弧径
      $('rail-arc-inner').setAttribute('d', railArcPath(RAIL_CFG.rInner, -28.5, 28.5));
      $('rail-arc-main').setAttribute('d',  railArcPath(RAIL_CFG.rMain,  -29.0, 29.0));
      $('rail-arc-outer').setAttribute('d', railArcPath(RAIL_CFG.rOuter, -28.0, 28.0));
      $('rail-path-surf').setAttribute('d',  railArcPath(RAIL_CFG.rText, -30.5, -13.5));
      $('rail-path-inner').setAttribute('d', railArcPath(RAIL_CFG.rText,  13.5,  30.5));

      // 生成 129 道瑞士游标精密刻度短齿
      ticksGrp.innerHTML = '';
      for (let k = -64; k <= 64; k++) {
        const deg = k * 0.5;
        const isMaj = k % 15 === 0;
        const isMid = k % 5 === 0;
        const r0 = isMaj ? RAIL_CFG.rMain - 2.5 : (isMid ? RAIL_CFG.rMain + 0.8 : RAIL_CFG.rMain + 1.6);
        const r1 = isMaj ? RAIL_CFG.rMain + 12.0 : (isMid ? RAIL_CFG.rMain + 8.2 : RAIL_CFG.rMain + 5.2);
        const p0 = railPt(r0, deg);
        const p1 = railPt(r1, deg);
        const fade = clamp(1 - Math.pow(Math.abs(deg) / 31.5, 2.2), 0.04, 1);
        const ln = document.createElementNS(ns, 'line');
        ln.setAttribute('x1', p0.x.toFixed(2));
        ln.setAttribute('y1', p0.y.toFixed(2));
        ln.setAttribute('x2', p1.x.toFixed(2));
        ln.setAttribute('y2', p1.y.toFixed(2));
        ln.setAttribute('stroke', isMaj ? 'var(--rail-accent)' : 'var(--rail-tick-col)');
        ln.setAttribute('stroke-width', isMaj ? '1.15' : (isMid ? '0.85' : '0.6'));
        ln.setAttribute('stroke-opacity', ((isMaj ? 0.76 : isMid ? 0.48 : 0.28) * fade).toFixed(3));
        ticksGrp.appendChild(ln);
      }

      // 构建 6 枚沿弧缩进的频道项与弧轨静态微星点
      itemsLayer.innerHTML = '';
      dotsGrp.innerHTML = '';
      CHANNELS.forEach((ch, idx) => {
        const deg = RAIL_CFG.angles[idx];
        const pt = railPt(RAIL_CFG.rMain, deg);

        const dot = document.createElementNS(ns, 'path');
        dot.setAttribute('class', 'rail-star-dot');
        dot.setAttribute('d', `M ${pt.x.toFixed(1)} ${(pt.y - 2.6).toFixed(1)} L ${(pt.x + 2.6).toFixed(1)} ${pt.y.toFixed(1)} L ${pt.x.toFixed(1)} ${(pt.y + 2.6).toFixed(1)} L ${(pt.x - 2.6).toFixed(1)} ${pt.y.toFixed(1)} Z`);
        dotsGrp.appendChild(dot);

        const b = document.createElement('button');
        b.className = 'hud-btn rail-item' + (ch.id === '01' ? ' active' : '');
        b.dataset.id = ch.id;
        b.style.top = `${pt.y.toFixed(1)}px`;
        b.style.right = `${(320 - pt.x + 24).toFixed(1)}px`;
        b.innerHTML = `<span>${ch.title}</span><span class="num">${ch.id}</span>`;
        b.addEventListener('click', () => engine.selectChannel(ch.id));
        itemsLayer.appendChild(b);
      });

      requestAnimationFrame(() => updateRailActiveVisual(0));
      if (document.fonts && document.fonts.ready) {
        document.fonts.ready.then(() => {
          const curIdx = CHANNELS.findIndex((c) => c.id === (document.body.dataset.channel || '01'));
          updateRailActiveVisual(curIdx >= 0 ? curIdx : 0);
        }).catch(() => {});
      }
    }

    function syncChannelUI(chId) {
      const idx = CHANNELS.findIndex((c) => c.id === chId);
      const ch = CHANNELS[idx] || CHANNELS[0];
      document.body.dataset.channel = ch.id;
      $('vault-mood-bar')?.classList.toggle('visible', ch.id === '03');

      els.chNumCur.textContent = ch.id;
      els.chFill.style.width = `${((idx + 1) / CHANNELS.length) * 100}%`;

      els.heroBox.classList.add('switching');
      setTimeout(() => {
        els.chTitle.textContent = ch.title;
        els.chLatin.textContent = ch.latin;
        els.chDesc.textContent = ch.desc;
        els.actLabel.textContent = ch.actionLabel;
        els.actSub.textContent = ch.actionSub;
        els.heroBox.classList.remove('switching');
        window.SNC_HOME_I18N?.apply?.();
      }, 145);
      syncStatusReadouts(ch.id, null);

      $('rail-items-layer').querySelectorAll('.rail-item').forEach((el) => {
        el.classList.toggle('active', el.dataset.id === ch.id);
      });
      requestAnimationFrame(() => updateRailActiveVisual(idx >= 0 ? idx : 0));
      els.oracleResult.classList.remove('visible');
    }

    function syncViewModeUI(mode) {
      document.body.dataset.view = mode;
      if (mode === 'detail') {
        els.navZh.textContent = '回厅';
        els.navEn.textContent = 'Retour · Esc';
        els.hintScroll.innerHTML = '<span>Esc 回厅 · 点击牌面检视</span>';
      } else {
        els.navZh.textContent = '进入';
        els.navEn.textContent = 'Enter →';
        els.hintScroll.innerHTML = '<svg class="scroll-arrow-svg" viewBox="0 0 24 9" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M23 4.5H1.5M5 1L1.5 4.5L5 8" stroke="currentColor" stroke-width="0.9"/></svg><span>滚动 · 翻页</span><svg class="scroll-arrow-svg" viewBox="0 0 24 9" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 4.5H22.5M19 1L22.5 4.5L19 8" stroke="currentColor" stroke-width="0.9"/></svg>';
      }
      if (window.__tgBackdrop) window.__tgBackdrop.refresh();
      window.SNC_HOME_I18N?.apply?.();
    }

    function syncStatusReadouts(chId, cardPayload) {
      const id = chId || engine.channelId || '01';
      const isInner = engine.realm === 'inner';
      const realmName = isInner ? '宵仪' : '昼仪';
      const activeKind = engine.crystalPairing === 'crimson'
        ? 'crimson'
        : (engine.crystalPairing === 'fluorite' ? 'fluorite' : (isInner ? 'crimson' : 'fluorite'));
      const crystalName = engine.crystalToneKey === 'obsidian'
        ? '暗黑曜石'
        : (engine.crystalToneKey === 'crystal' ? '透明水晶' : (activeKind === 'crimson' ? '深红熔曜' : '阶梯紫萤'));
      const iorVal = $('sl-ior') ? Number($('sl-ior').value).toFixed(2) : '1.43';
      const fracVal = $('val-frac') ? $('val-frac').textContent : '0%';

      if (id === '01') {
        els.trsLeft.textContent = `${realmName} · ${crystalName}`;
        els.trsRight.textContent = `IOR ${iorVal}`;
        els.detailMeta.textContent = `双晶光学 · ${crystalName} · IOR ${iorVal} · 弹坑 ${fracVal}`;
      } else if (id === '02') {
        const idxTxt = cardPayload && cardPayload.raw ? String((cardPayload.raw.index ?? 0) + 1).padStart(2, '0') : '01';
        els.trsLeft.textContent = `${realmName} · 辟卦气韵`;
        els.trsRight.textContent = `${idxTxt} / 12`;
        els.detailMeta.textContent = cardPayload && cardPayload.raw
          ? `气韵已定 · ${cardPayload.raw.title} · ${cardPayload.raw.subtitle}`
          : `十二辟卦 · 定画面氛围与季节气韵`;
      } else if (id === '03') {
        const moodMap = { still: '静息', tide: '潮汐', meteor: '星雨' };
        const moodEn = { still: 'STILL', tide: 'TIDE', meteor: 'METEOR' };
        const mKey = engine.vaultMood || 'tide';
        els.trsLeft.textContent = `${realmName} · 水晶解压方阵`;
        els.trsRight.textContent = moodEn[mKey] || 'TIDE';
        els.detailMeta.textContent = `黄金切分水晶 · ${moodMap[mKey] || '潮汐'} · 悬停波纹按压 · 双击散裂重组`;
      } else if (id === '04') {
        const gIdx = engine.activeHero?.qimenGateIndex ?? 4;
        const card = ORACLE_DECKS.deck_qimen.cards[gIdx];
        const trueDeg = ((card?.meta?.azimuthDeg ?? 0) + 180) % 360; // 标准罗经真方位：子北0° / 午南180°
        els.trsLeft.textContent = `${realmName} · 奇门罗盘`;
        els.trsRight.textContent = `周天 ${trueDeg}°`;
        els.detailMeta.textContent = `司南定局 · ${card?.title || '景门'}（${card?.meta?.palace || '离九'}）· ${card?.compositionTag || '构图法则'}`;
      } else if (id === '05') {
        const activeEphBtn = els.ephArc?.querySelector('.eph-node.active');
        if (activeEphBtn && !engine.activeHero.ephemerisIsLive) {
          const termTxt = activeEphBtn.querySelector('span:last-child')?.textContent || '冬至 · 子正';
          const degTxt = activeEphBtn.querySelector('.deg')?.textContent || '270°';
          els.trsLeft.textContent = `${realmName} · 三轴浑天`;
          els.trsRight.textContent = `黄经 ${degTxt}`;
          els.detailMeta.textContent = `23.44° 黄道定焦 · ${termTxt}`;
        } else {
          const live = computeLiveAstronomy(new Date());
          els.trsLeft.textContent = `${realmName} · 实时星历`;
          els.trsRight.textContent = `黄经 ${live.sunLonDeg.toFixed(1)}°`;
          els.detailMeta.textContent = `实时同步 · 当令 ${live.termName} · 23.44° 黄赤交角`;
        }
      } else {
        const pi = engine.portalInteraction;
        const art = MASTERPIECE_GALLERY[pi?.artIndex || 0] || MASTERPIECE_GALLERY[0];
        if (engine.portalMode === 'torch') {
          els.trsLeft.textContent = `${realmName} · ${art.title}`;
          els.trsRight.textContent = `0${art.index + 1} / 03`;
          els.detailMeta.textContent = `按住画作拖动切画 · ${art.artist} · ${art.year}`;
        } else {
          els.trsLeft.textContent = `${realmName} · 02 异界橱窗`;
          els.trsRight.textContent = `PORTAL 3D`;
          els.detailMeta.textContent = `高定雕刻画框 · 实时同步 03 时辰天光`;
        }
      }
    }

    function syncRealmUI(realm) {
      document.body.dataset.realm = realm;
      els.lblSurf?.classList.toggle('cur', realm === 'surface');
      els.lblInner?.classList.toggle('cur', realm === 'inner');
      $('rail-insc-surf')?.classList.toggle('cur', realm === 'surface');
      $('rail-insc-inner')?.classList.toggle('cur', realm === 'inner');
      $('btn-tg-surface')?.classList.toggle('active', realm === 'surface');
      $('btn-tg-inner')?.classList.toggle('active', realm === 'inner');
      if (window.__tgBackdrop) window.__tgBackdrop.setRealm(realm);
      window.SNC_HOME_I18N?.apply?.();
      syncStatusReadouts(engine.channelId, null);
    }

    const composerState = { aura: null, light: null, layout: null };

    function renderCardResult(payload) {
      if (!payload || !payload.raw) {
        els.oracleResult.classList.remove('visible');
        return;
      }
      const c = payload.raw;
      if (payload.stageRole === 'aura' || payload.deckId === 'deck_bigua') {
        composerState.aura = { title: c.title, text: c.promptZh || '' };
      } else if (payload.stageRole === 'light' || payload.deckId === 'deck_xingguan') {
        const kTxt = payload.lightPreset?.kelvin || '';
        composerState.light = { title: `${c.meta?.branch || ''}时`, text: `${c.lightingTag || ''}（${kTxt}）` };
      } else if (payload.stageRole === 'layout' || payload.deckId === 'deck_qimen') {
        composerState.layout = { title: c.title, text: `${c.compositionTag || ''}` };
      }

      const ccAura = $('cc-aura'), ccLight = $('cc-light'), ccLayout = $('cc-layout');
      if (ccAura) {
        ccAura.textContent = composerState.aura ? `① 气韵 · ${composerState.aura.title}✓` : '① 气韵(02) · 待定';
        ccAura.classList.toggle('filled', Boolean(composerState.aura));
      }
      if (ccLight) {
        ccLight.textContent = composerState.light ? `② 天光 · ${composerState.light.title}✓` : '② 天光(03) · 待定';
        ccLight.classList.toggle('filled', Boolean(composerState.light));
      }
      if (ccLayout) {
        ccLayout.textContent = composerState.layout ? `③ 格局 · ${composerState.layout.title}✓` : '③ 格局(04) · 待定';
        ccLayout.classList.toggle('filled', Boolean(composerState.layout));
      }

      els.orTitle.textContent = `${c.title || '示象'} ${c.symbolCode || ''}`;
      els.orSub.textContent = payload.lightPreset
        ? `${payload.lightPreset.kelvin}`
        : `${c.subtitle || ''} · ${payload.realm === 'inner' ? '宵' : '昼'}`;
      els.orOmen.textContent = [c.omen, c.lightingTag, c.compositionTag].filter(Boolean).join(' · ');

      // 若已跨频道合参（气韵 + 天光 + 格局），自动合成完整建筑/景观提示词！
      const parts = [];
      if (composerState.aura)   parts.push(composerState.aura.text);
      else if (c.promptZh)      parts.push(c.promptZh);
      if (composerState.light)  parts.push(`光影时段：${composerState.light.text}`);
      if (composerState.layout) parts.push(`空间构图：${composerState.layout.text}`);
      activePrompt = parts.join('；');
      els.orPrompt.textContent = activePrompt;
      els.oracleResult.classList.add('visible');
      syncStatusReadouts(engine.channelId, payload);
    }

    const backdropCtrl = {
      _paused: false,
      setRealm() {},
      setPerf() {},
      refresh() {},
      pause() { this._paused = true; },
      resume() { this._paused = false; },
      isPaused() { return this._paused; }
    };
    window.__tgBackdrop = backdropCtrl;
    let almanacCtrl = null;
    buildRail();

    const initPaletteParam = (() => {
      try {
        const q = new URLSearchParams(window.location.search).get('palette');
        if (q) return q;
        return localStorage.getItem('snc.palette.v1') || 'obsidian';
      } catch (_) { return 'obsidian'; }
    })();
    const initRealmParam = (() => {
      try {
        const q = new URLSearchParams(window.location.search).get('realm');
        if (q === 'inner' || q === 'surface') return q;
        const ls = localStorage.getItem('snc.realm.v1');
        return ls === 'inner' ? 'inner' : 'surface';
      } catch (_) { return 'surface'; }
    })();
    let initCardFrame = 'c3';
    try {
      const f0 = localStorage.getItem('snc.card.frame.scheme') || localStorage.getItem('snc_card_frame_scheme');
      if (f0 === 'c1' || f0 === 'c2' || f0 === 'c3') initCardFrame = f0;
    } catch (_) {}
    document.documentElement.dataset.palette = initPaletteParam;

    const engine = new TiangongEngine(els.stage, {
      assetBase: './',
      initialRealm: initRealmParam,
      initialPalette: initPaletteParam,
      initialChannel: '01',
      onCrystalToneChange: (key) => { syncPresetSliders(key); },
      audioEnabled: true,
      onProgress: (r, txt) => {
        const pct = Math.round(r * 100);
        els.loaderFill.style.width = `${pct}%`;
        const bn = $('boot-num');
        if (bn) bn.textContent = String(pct).padStart(3, '0');
        els.loaderStatus.textContent = txt;
      },
      onReady: (st) => {
        if (els.knobHint) els.knobHint.textContent = `Tiangong · 机枢匣×考据罗盘×神光活画`;
        engine.setRealm(engine.realm, true);
        engine.setPalette?.(initPaletteParam, true);
        window.SNC_TIANGONG_CARD_MODAL?.setPalette?.(initPaletteParam);
        window.SNC_TIANGONG_CARD_MODAL?.setScheme?.(initCardFrame);
        document.querySelectorAll('.tg-pal-chip').forEach((b) => b.classList.toggle('active', b.dataset.palette === initPaletteParam));
        document.querySelectorAll('[data-card-frame]').forEach((b) => b.classList.toggle('active', b.dataset.cardFrame === initCardFrame));
        syncPresetSliders(engine.crystalToneKey);
        syncRealmUI(engine.realm);
        syncStatusReadouts('01', null);
        // 若嵌入宿主 iframe（双旗舰首页模式），宿主穿膜动画已完成入场，直接锁定全景大厅机位并展开 HUD！
        if (window.parent && window.parent !== window) {
          engine._finishZeroCutOpeningImmediate?.(true);
        }
        // 3D 首帧即刻无缝揭开薄暗房缓冲，交由 3D 暗房逆光微距一镜到底接管！
        requestAnimationFrame(() => els.loader.classList.add('hidden'));
      },
      onFlipStart: () => {
        const sf = $('sl-frac'), vf = $('val-frac');
        if (sf) sf.value = '0';
        if (vf) vf.textContent = '0%';
      },
      onRealmChange: (realm) => {
        try { localStorage.setItem('snc.realm.v1', realm); } catch (_) {}
        syncRealmUI(realm);
        syncPresetSliders(engine.crystalToneKey);
        if (window.parent && window.parent !== window) {
          try {
            if (typeof window.parent.SNC_SYNC_REALM === 'function') {
              window.parent.SNC_SYNC_REALM(realm);
            } else {
              window.parent.postMessage({ type: 'tiangong:realmChange', realm }, '*');
            }
          } catch (_) {}
        }
      },
      onChannelChange: (id) => syncChannelUI(id),
      onVaultMoodChange: (mode) => {
        document.querySelectorAll('#vault-mood-bar [data-vmood]').forEach((b) => {
          b.classList.toggle('active', b.dataset.vmood === mode);
        });
        syncStatusReadouts('03', null);
      },
      onViewModeChange: (mode) => syncViewModeUI(mode),
      onCardSelect: (payload) => {
        renderCardResult(payload);
        if (payload && payload.source === 'click' && payload.deckId === 'deck_bigua' && window.SNC_TIANGONG_CARD_MODAL) {
          window.SNC_TIANGONG_CARD_MODAL.open({
            deckType: 'bigua12',
            cards: ORACLE_DECKS.deck_bigua.cards,
            index: payload.slotIndex ?? 0,
            realm: payload.realm || engine.realm,
            paletteId: engine.paletteId || 'obsidian',
          });
        }
      },
      onPortalModeState: (st) => syncPortalModeSubBtn(st),
      onEphemerisSync: () => {
        els.ephArc?.querySelectorAll('.eph-node').forEach((x) => x.classList.remove('active'));
        syncStatusReadouts('05', null);
      },
      onPortalComplete: () => {
        engine.pause();
        backdropCtrl?.pause?.();
        almanacCtrl?.pause?.();
        const bc = window.SNC_BRIDGE_CORE;
        if (bc && bc.getHostBridgeParent && bc.getHostBridgeParent()) {
          if (activePrompt && activePrompt.trim()) {
            bc.submitToHostCanvas(activePrompt.trim(), []);
          } else {
            bc.enterHostCanvas();
          }
          return;
        }
        els.portalPromptBox.textContent = activePrompt
          ? `当前携带化象入词：${activePrompt}`
          : '当前携带化象入词：（自由起笔）';
        els.portalOverlay.classList.add('active');
      },
    });

    engine.init().catch((err) => {
      console.error(err);
      els.loaderStatus.textContent = `启动异常：${err.message}（请用 python -m http.server 8080 打开）`;
    });

    // 接通 G3 奢华雕花详情窗 + SNC_DRAW_RITUAL（昼仪 22 塔罗盲扇 / 宵仪 64 卦金钱课）
    function openTiangongDrawRitual() {
      if (!window.SNC_DRAW_RITUAL || typeof window.SNC_DRAW_RITUAL.open !== 'function') {
        engine.triggerChannelAction(els.seedInput.value.trim());
        return;
      }
      const q = els.seedInput.value.trim();
      const scheme = (() => {
        try { return localStorage.getItem('snc.card.frame.scheme') || 'c1'; } catch (_) { return 'c1'; }
      })();
      window.SNC_DRAW_RITUAL.open({
        realm: engine.realm,
        question: q,
        allowReversed: true,
        frameScheme: scheme,
        spread: 1,
        onPick: (res) => {
          if (!res) return;
          const isInner = (res.realm || engine.realm) === 'inner';
          const item = res.hexagram || res.card || res.raw || {};
          const title = item.fullName || item.name || item.title || '示象';
          const sub = item.palace || item.en || (isInner ? '宵仪演卦' : '昼仪星占');
          const omen = item.innerOracle || item.tuanSummary || item.judgmentCn || item.uprightOracle || (q ? `所问：${q}` : '星仪启象，以静观动。');
          const promptTxt = isInner
            ? `${title}（${sub}）· 宵仪周易气韵 · ${omen}`
            : `${title}（${sub}）${res.reversed ? '· 逆位' : '· 正位'} · 昼仪星占灵感 · ${omen}`;
          composerState.aura = { title, text: promptTxt };
          const ccAura = $('cc-aura');
          if (ccAura) {
            ccAura.textContent = `① 气韵 · ${title}✓`;
            ccAura.classList.add('filled');
          }
          els.orTitle.textContent = title;
          els.orSub.textContent = `${sub} · ${isInner ? '宵仪' : '昼仪'}`;
          els.orOmen.textContent = omen;
          const parts = [promptTxt];
          if (composerState.light) parts.push(`光影时段：${composerState.light.text}`);
          if (composerState.layout) parts.push(`空间构图：${composerState.layout.text}`);
          activePrompt = parts.join('；');
          els.orPrompt.textContent = activePrompt;
          els.oracleResult.classList.add('visible');
        }
      });
    }
    if (window.SNC_TIANGONG_CARD_MODAL) {
      window.SNC_TIANGONG_CARD_MODAL.setRitualLauncher?.(openTiangongDrawRitual);
      window.SNC_TIANGONG_CARD_MODAL.setPalette?.(initPaletteParam);
    }

    // HUD 事件绑定
    els.btnRealm.addEventListener('click', () => engine.toggleRealm());
    els.btnPrimaryNav.addEventListener('click', () => {
      if (engine.viewMode === 'lobby') engine.enterDetail();
      else engine.exitDetail();
    });
    els.btnAction.addEventListener('click', () => {
      if (engine.channelId === '02' && window.SNC_DRAW_RITUAL) {
        openTiangongDrawRitual();
      } else {
        engine.triggerChannelAction(els.seedInput.value.trim());
      }
    });
    // 点击卦签标题也可重开雕花详签窗
    els.orTitle?.addEventListener('click', () => {
      if (!window.SNC_TIANGONG_CARD_MODAL) return;
      if (engine.channelId === '02') {
        window.SNC_TIANGONG_CARD_MODAL.open({
          deckType: engine.realm === 'inner' ? 'yijing64' : 'tarot22',
          index: 0,
          realm: engine.realm,
          paletteId: engine.paletteId || 'obsidian',
        });
      }
    });
    els.btnCopy.addEventListener('click', async () => {
      if (!activePrompt) return;
      try {
        await navigator.clipboard.writeText(activePrompt);
        els.btnCopy.textContent = '已复制';
        setTimeout(() => { els.btnCopy.textContent = '复制提示词'; }, 1400);
      } catch (_) {}
    });
    els.btnGoCanvasPrompt.addEventListener('click', () => engine.enterPortal());
    els.btnReturnHome.addEventListener('click', () => {
      els.portalOverlay.classList.remove('active');
      engine.exitPortal();
    });

    els.ephArc.querySelectorAll('.eph-node').forEach((btn) => {
      btn.addEventListener('click', () => {
        els.ephArc.querySelectorAll('.eph-node').forEach((x) => x.classList.remove('active'));
        btn.classList.add('active');
        engine.focusSolarTerm(Number(btn.dataset.deg), Number(btn.dataset.ecl));
        syncStatusReadouts('05', null);
      });
    });

    function syncHostAudioBtn() {
      const on = window.SNC_AUDIO ? window.SNC_AUDIO.isEnabled() : engine.audioEnabled;
      engine.audioEnabled = on;
      els.btnAudio.classList.toggle('on', on);
      els.btnAudio.textContent = on ? '金石音效 ON' : '金石音效 OFF';
    }
    syncHostAudioBtn();
    window.SNC_AUDIO?.onChange?.(syncHostAudioBtn);
    els.btnAudio.addEventListener('click', () => {
      const on = !els.btnAudio.classList.contains('on');
      engine.setAudioEnabled(on);
      syncHostAudioBtn();
    });
    els.btnPerf.addEventListener('click', () => {
      const on = !els.btnPerf.classList.contains('on');
      els.btnPerf.classList.toggle('on', on);
      els.btnPerf.textContent = on ? '节能模式 ON' : '节能模式 OFF';
      engine.setPerformanceMode(on);
      if (window.__tgBackdrop) window.__tgBackdrop.setPerf(on);
    });

    if (window.SncAudio && typeof window.SncAudio.attachAutoDelegates === 'function') {
      window.SncAudio.attachAutoDelegates(document.querySelector('.hud'));
    }

    window.addEventListener('message', (ev) => {
      const m = ev && ev.data;
      if (!m || typeof m !== 'object') return;
      if (m.type === 'tiangong:returnHome') {
        els.portalOverlay.classList.remove('active');
        if (m.realm && m.realm !== engine.realm) engine.setRealm(m.realm);
        engine.exitPortal();
      } else if (m.type === 'tiangong:pause') window.SNC_HOME_BRIDGE?.setActive(false);
      else if (m.type === 'tiangong:resume') window.SNC_HOME_BRIDGE?.setActive(true);
    });

    window.__tiangongEngine = engine;
    window.addEventListener('beforeunload', () => engine.dispose());
  

    // === 全收纳精密调校台（支持点击右上 ◇ 调校 或 键盘 T 键一键开关） ===
    const drawer = $('studio-drawer');
    const btnOpenStudio = $('btn-open-studio');
    if (drawer) drawer.inert = true;
    if (btnOpenStudio) btnOpenStudio.setAttribute('aria-expanded', 'false');
    function toggleStudioDrawer(forceState) {
      const isClosed = drawer.classList.contains('collapsed');
      const open = typeof forceState === 'boolean' ? forceState : isClosed;
      drawer.classList.toggle('collapsed', !open);
      drawer.inert = !open;
      btnOpenStudio.classList.toggle('open', open);
      btnOpenStudio.setAttribute('aria-expanded', open ? 'true' : 'false');
      document.body.classList.toggle('drawer-open', open);
    }
    btnOpenStudio.addEventListener('click', () => toggleStudioDrawer());
    window.addEventListener('keydown', (ev) => {
      if (ev.target && (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA')) return;
      if (!ev.ctrlKey && !ev.metaKey && !ev.altKey && (ev.key === 't' || ev.key === 'T')) {
        ev.preventDefault();
        toggleStudioDrawer();
      } else if (ev.key === 'Escape' && !drawer.classList.contains('collapsed')) {
        toggleStudioDrawer(false);
      }
    });



    // === v19 频道 06 高定博物馆画框 × 3 幅神光活画联动控制 ===
    const PORTAL_MODE_META = {
      torch:   { hint: '按住画作左右拖动切换名画 · 移动光标体验 2.5D 深度视差与动态神光 · 单击切换手稿显影 · 双击入画布', act: '模式：神光活画' },
      stencil: { hint: '移动光标侧窥真 3D 宋式水阁与提灯行者 · 实时同步 03 时辰天光 · 双击进入画布', act: '月晕呼吸' },
    };
    const TORCH_STAGE_NAMES = ['提灯：手稿显影', '提灯：淡彩显影', '提灯：神光活画'];
    const TORCH_STAGE_NAMES_EN = ['Lantern: Sketch', 'Lantern: Wash', 'Lantern: Living'];
    const ART_SRC_BADGES = { procedural: '策展', wikimedia: 'HD真迹', local: 'HD离线' };

    function syncPortalModeSubBtn(st) {
      const btn = $('btn-pm-action');
      const m = (st && st.mode) || engine.portalMode;
      const pi = engine.portalInteraction;
      const nav = $('pm-gallery-nav');
      if (nav) nav.style.display = (m === 'torch') ? 'inline-flex' : 'none';
      const isZh = (window.SNC_HOME_I18N?.getLang?.() || 'zh-CN').toLowerCase().startsWith('zh');

      if (m === 'torch') {
        const sIdx = (st && typeof st.torchStage === 'number') ? st.torchStage : pi.torchStage;
        const stageLabels = isZh ? TORCH_STAGE_NAMES : TORCH_STAGE_NAMES_EN;
        if (btn) {
          btn.textContent = stageLabels[sIdx % 3];
          btn.classList.toggle('is-lantern', (sIdx % 3) < 2);
        }
        const aIdx = (st && typeof st.artIndex === 'number') ? st.artIndex : pi.artIndex;
        const art = MASTERPIECE_GALLERY[aIdx] || MASTERPIECE_GALLERY[0];
        const src = (st && st.artSource) || pi.artSources[aIdx] || 'procedural';
        const numEl = $('pm-art-num'); if (numEl) numEl.textContent = `0${aIdx + 1}/03`;
        const ttlEl = $('pm-art-title'); if (ttlEl) ttlEl.textContent = art.shortLabel;
        const srcEl = $('pm-art-src'); if (srcEl) srcEl.textContent = ART_SRC_BADGES[src] || '策展';
        const fIdx = (st && typeof st.formationIndex === 'number') ? st.formationIndex : (pi.formationIndex || 0);
        document.querySelectorAll('#pm-form-group [data-pform]').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.pform) === fIdx);
        });
        const cycBtn = $('btn-pm-cycle');
        if (cycBtn) {
          const isHovPaused = Boolean(st?.pausedByHover ?? pi.pausedByHover);
          const isManPaused = Boolean(st?.manualPaused ?? pi.manualPaused);
          const hIdx = st?.hoveredFrameIndex ?? pi.hoveredFrameIndex;
          const names = ['蒙娜丽莎', art.title, '星月夜'];
          cycBtn.classList.toggle('paused', isHovPaused || isManPaused);
          if (isHovPaused) {
            cycBtn.textContent = '⏸ 悬停';
            cycBtn.title = `已悬停暂停 · ${names[hIdx >= 0 ? hIdx : 1]}`;
          } else if (isManPaused) {
            cycBtn.textContent = '⏸ 已锁定';
            cycBtn.title = '点击恢复编排轮巡';
          } else {
            cycBtn.textContent = '▶ 轮巡';
            cycBtn.title = '手动锁定/恢复编排轮巡';
          }
        }
        if (engine.channelId === '06') syncStatusReadouts('06', null);
      } else {
        if (btn) btn.textContent = PORTAL_MODE_META[m]?.act || '互动';
      }
    }

    function applyPortalModeUI(mode) {
      if (!PORTAL_MODE_META[mode]) return;
      engine.setPortalMode(mode);
      document.querySelectorAll('.pm-btn, .pm-drawer-btn').forEach((b) => {
        b.classList.toggle('active', b.dataset.pmode === mode);
      });
      const hintEl = $('portal-mode-hint');
      if (hintEl) hintEl.textContent = PORTAL_MODE_META[mode].hint;
      syncPortalModeSubBtn({ mode });
      syncStatusReadouts(engine.channelId, null);
    }

    document.querySelectorAll('.pm-btn, .pm-drawer-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.pmode;
        applyPortalModeUI(mode);
        if (engine.channelId !== '06') {
          engine.selectChannel('06');
          toggleStudioDrawer(false);
        }
      });
    });
    $('btn-art-prev')?.addEventListener('click', () => engine.stepPortalArtwork(-1));
    $('btn-art-next')?.addEventListener('click', () => engine.stepPortalArtwork(1));
    document.querySelectorAll('#pm-form-group [data-pform]').forEach((b) => {
      b.addEventListener('click', () => engine.setPortalFormation(Number(b.dataset.pform), false));
    });
    $('btn-pm-cycle')?.addEventListener('click', () => engine.togglePortalAutoCycle());
    $('btn-pm-action')?.addEventListener('click', () => {
      const res = engine.triggerPortalModeAction();
      syncPortalModeSubBtn(res);
    });
    $('btn-pm-upload')?.addEventListener('click', () => $('pm-file-input')?.click());
    $('pm-file-input')?.addEventListener('change', (ev) => {
      const file = ev.target?.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        engine.loadCustomPortalArtwork(img);
        applyPortalModeUI('torch');
        URL.revokeObjectURL(url);
      };
      img.src = url;
      ev.target.value = '';
    });

    // === 调校台：绑定双界光学转场 (方案 B 蓝宝石折射波 / 方案 C 45°光学裂隙) 与暗房拉镜重播 ===
    (function initOpticalFxDrawerControls() {
      const LABELS = { wave: 'B 蓝宝石折射波', slit: 'C 45°光学裂隙' };
      let savedMode = 'wave';
      try {
        const m0 = localStorage.getItem('tg.realmfx.mode');
        if (m0 && LABELS[m0]) savedMode = m0;
      } catch (_) {}

      function applyRealmFx(mode) {
        if (!LABELS[mode]) return;
        engine.setRealmFxMode(mode);
        try { localStorage.setItem('tg.realmfx.mode', mode); } catch (_) {}
        document.querySelectorAll('.realm-fx-btn').forEach((b) => b.classList.toggle('active', b.dataset.realmfx === mode));
        const lbl = $('val-realm-fx');
        if (lbl) lbl.textContent = LABELS[mode];
      }
      applyRealmFx(savedMode);

      document.querySelectorAll('.realm-fx-btn').forEach((btn) => {
        btn.addEventListener('click', () => applyRealmFx(btn.dataset.realmfx));
      });

      $('btn-replay-opening')?.addEventListener('click', () => {
        toggleStudioDrawer(false);
        engine.replayOpening();
      });

      $('btn-test-realm-fx')?.addEventListener('click', () => {
        toggleStudioDrawer(false);
        engine.toggleRealm();
      });
    })();

    // === 精简抽屉：首页世界主题 / 昼宵双仪 / 十套色盘 / 卡牌雕花 / 跳转画布设置 ===
    document.querySelectorAll('[data-home-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.homeTheme === 'astral' ? 'astral' : 'tiangong';
        try { localStorage.setItem('snc.home.theme', next); } catch (_) {}
        document.querySelectorAll('[data-home-theme]').forEach((b) => b.classList.toggle('active', b.dataset.homeTheme === next));
        if (window.parent && window.parent !== window && typeof window.parent.SNC_SYNC_HOME_THEME === 'function') {
          window.parent.SNC_SYNC_HOME_THEME(next);
        } else if (next === 'astral') {
          const pal = encodeURIComponent(engine.paletteId || 'obsidian');
          const rm = encodeURIComponent(engine.realm === 'inner' ? 'inner' : 'surface');
          const lg = encodeURIComponent((window.SNC_HOME_I18N && window.SNC_HOME_I18N.getLang()) || 'en-US');
          window.location.href = '../index.html?palette=' + pal + '&realm=' + rm + '&lang=' + lg;
        }
      });
    });

    // Phase 3A: Top-left unified world switch button (Tiangong ⇄ Astral)
    $('btn-tg-world-switch')?.addEventListener('click', () => {
      try { localStorage.setItem('snc.home.theme', 'astral'); } catch (_) {}
      document.querySelectorAll('[data-home-theme]').forEach((b) => b.classList.toggle('active', b.dataset.homeTheme === 'astral'));
      if (window.parent && window.parent !== window && typeof window.parent.SNC_SYNC_HOME_THEME === 'function') {
        window.parent.SNC_SYNC_HOME_THEME('astral');
      } else {
        const pal = encodeURIComponent(engine.paletteId || 'obsidian');
        const rm = encodeURIComponent(engine.realm === 'inner' ? 'inner' : 'surface');
        const lg = encodeURIComponent((window.SNC_HOME_I18N && window.SNC_HOME_I18N.getLang()) || 'en-US');
        window.location.href = '../index.html?palette=' + pal + '&realm=' + rm + '&lang=' + lg;
      }
    });

    // Phase 3A: Ch03 decoupled decompression mood bar
    document.querySelectorAll('#vault-mood-bar [data-vmood]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.vmood || 'tide';
        engine.setVaultMood(mode);
        document.querySelectorAll('#vault-mood-bar [data-vmood]').forEach((b) => b.classList.toggle('active', b.dataset.vmood === mode));
        syncStatusReadouts('03', null);
      });
    });
    $('btn-vault-burst')?.addEventListener('click', () => engine.triggerVaultBurst());

    $('btn-tg-surface')?.addEventListener('click', () => {
      try { localStorage.setItem('snc.realm.v1', 'surface'); } catch (_) {}
      try { window.parent?.SNC_SYNC_REALM?.('surface'); } catch (_) {}
      if (engine.realm !== 'surface') engine.setRealm('surface', false);
    });
    $('btn-tg-inner')?.addEventListener('click', () => {
      try { localStorage.setItem('snc.realm.v1', 'inner'); } catch (_) {}
      try { window.parent?.SNC_SYNC_REALM?.('inner'); } catch (_) {}
      if (engine.realm !== 'inner') engine.setRealm('inner', false);
    });

    document.querySelectorAll('.tg-pal-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pal = btn.dataset.palette || 'obsidian';
        try { localStorage.setItem('snc.palette.v1', pal); } catch (_) {}
        document.documentElement.dataset.palette = pal;
        document.querySelectorAll('.tg-pal-chip').forEach((b) => b.classList.toggle('active', b.dataset.palette === pal));
        engine.setPalette?.(pal, false);
        window.SNC_TIANGONG_CARD_MODAL?.setPalette?.(pal);
        try { window.parent?.SNC_SYNC_PALETTE?.(pal); } catch (_) {}
      });
    });

    document.querySelectorAll('[data-card-frame]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sc = btn.dataset.cardFrame;
        if (sc !== 'c1' && sc !== 'c2' && sc !== 'c3') return;
        try {
          localStorage.setItem('snc.card.frame.scheme', sc);
          localStorage.setItem('snc_card_frame_scheme', sc);
        } catch (_) {}
        document.querySelectorAll('[data-card-frame]').forEach((b) => b.classList.toggle('active', b.dataset.cardFrame === sc));
        window.SNC_TIANGONG_CARD_MODAL?.setScheme?.(sc);
        try { window.parent?.SNC_SYNC_CARD_FRAME?.(sc); } catch (_) {}
      });
    });

    const btnOpenHostSet = $('btn-open-host-settings');
    if (btnOpenHostSet) {
      if (window.parent === window) {
        btnOpenHostSet.style.display = 'none';
      } else {
        btnOpenHostSet.addEventListener('click', () => {
          try { window.parent.SNC_OPEN_SETTINGS?.('theme'); } catch (_) {}
        });
      }
    }

    const alphaBar = $('crystal-alpha-bar');

    function syncAlphaUI(val) {
      const pct = `${Math.round(val * 100)}%`;
      const sl = $('sl-alpha'), vl = $('val-alpha');
      if (sl) sl.value = val.toFixed(2);
      if (vl) vl.textContent = pct;
      document.querySelectorAll('.alpha-chip').forEach((c) => {
        c.classList.toggle('active', Math.abs(Number(c.dataset.alpha) - val) < 0.02);
      });
    }

    function syncPresetSliders(key) {
      const activeKind = engine.crystalPairing === 'crimson'
        ? 'crimson'
        : (engine.crystalPairing === 'fluorite' ? 'fluorite' : (engine.realm === 'inner' ? 'crimson' : 'fluorite'));
      const profKey = key === 'native' ? (activeKind === 'crimson' ? 'crimson_native' : 'fluorite_native') : key;
      const p = CRYSTAL_MATERIAL_PROFILES[profKey] || CRYSTAL_MATERIAL_PROFILES.fluorite_native;
      if ($('sl-ior')) { $('sl-ior').value = p.ior; if ($('val-ior')) $('val-ior').textContent = p.ior.toFixed(2); }
      if ($('sl-env')) { $('sl-env').value = p.envMapIntensity; if ($('val-env')) $('val-env').textContent = p.envMapIntensity.toFixed(2); }
      if ($('sl-disp')) { $('sl-disp').value = p.dispersion; if ($('val-disp')) $('val-disp').textContent = p.dispersion.toFixed(2); }
      const showA = (key === 'crystal');
      alphaBar?.classList.toggle('show', showA);
      syncStatusReadouts(engine.channelId, null);
    }

    document.querySelectorAll('.shape-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pair = btn.dataset.pair;
        document.querySelectorAll('.shape-pill').forEach(b => b.classList.toggle('active', b.dataset.pair === pair));
        engine.setCrystalPairing(pair);
        syncPresetSliders(engine.crystalToneKey);
      });
    });

    document.querySelectorAll('.mat-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.mat;
        document.querySelectorAll('.mat-pill').forEach(b => b.classList.toggle('active', b.dataset.mat === key));
        engine.setCrystalTone(key);
        syncPresetSliders(key);
      });
    });

    document.querySelectorAll('.alpha-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const a = Number(btn.dataset.alpha);
        syncAlphaUI(a);
        engine.setStudioParam('crystalTransparency', a);
      });
    });

    const bindRange = (id, vid, fmt, fn) => {
      const el = $(id), v = $(vid);
      if (!el || !v) return;
      el.addEventListener('input', () => {
        const n = Number(el.value);
        v.textContent = typeof fmt === 'function' ? fmt(n) : n.toFixed(fmt);
        fn(n);
      });
    };
    bindRange('sl-frac',   'val-frac',   n => `${Math.round(n * 100)}%`, n => { engine.setStudioParam('manualFracture', n); syncStatusReadouts(engine.channelId, null); });
    bindRange('sl-alpha',  'val-alpha',  n => `${Math.round(n * 100)}%`, n => { syncAlphaUI(n); engine.setStudioParam('crystalTransparency', n); });
    bindRange('sl-drift',  'val-drift',  n => `${n.toFixed(1)}x`, n => engine.setStudioParam('driftMul', n));
    bindRange('sl-ior',    'val-ior',    2, n => { engine.setStudioParam('ior', n); syncStatusReadouts(engine.channelId, null); });
    bindRange('sl-env',    'val-env',    2, n => engine.setStudioParam('envIntensity', n));
    bindRange('sl-disp',   'val-disp',   2, n => engine.setStudioParam('dispersion', n));
    bindRange('sl-cscale', 'val-cscale', 2, n => engine.setStudioParam('crystalScale', n));
    bindRange('sl-rrad',    'val-rrad',    2, n => engine.setStudioParam('ringRadius', n));
    bindRange('sl-rspd',    'val-rspd',    2, n => engine.setStudioParam('ringSpeed', n));
    bindRange('sl-fov',     'val-fov',     0, n => engine.setStudioParam('fov', n));
    bindRange('sl-camz',    'val-camz',    2, n => engine.setStudioParam('camDistOffset', n));
    bindRange('sl-camy',    'val-camy',    2, n => engine.setStudioParam('camYOffset', n));
    bindRange('sl-tilt',    'val-tilt',    2, n => engine.setStudioParam('tiltZOffset', n));
    bindRange('sl-svgop',   'val-svgop',   2, n => {
      document.documentElement.style.setProperty('--svg-op-mul', String(n));
    });

    const bindSdToggle = (id, init, fn) => {
      const el = $(id);
      if (!el) return;
      let on = init;
      el.addEventListener('click', () => {
        on = !on;
        el.classList.toggle('on', on);
        fn(on, el);
      });
    };
    bindSdToggle('tg-hrings', true,  on => engine.setStudioParam('showHeroRings', on));
    bindSdToggle('tg-dhalos', true,  on => engine.setStudioParam('showDialHalos', on));
    bindSdToggle('tg-orbit',  false, (on, el) => {
      el.textContent = on ? '自由环视 ON' : '自由环视 OFF';
      engine.setStudioParam('freeOrbit', on);
    });
    $('btn-flip-now')?.addEventListener('click', () => engine.toggleRealm());

    document.querySelectorAll('[data-bg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.bg;
        document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('on', b.dataset.bg === mode));
        if (mode === 'split') delete document.body.dataset.bgmode;
        else document.body.dataset.bgmode = mode;
        if (window.__tgBackdrop) window.__tgBackdrop.refresh();
      });
    });

    $('sd-reset')?.addEventListener('click', () => {
      engine.setCrystalTone('native');
      document.querySelectorAll('.mat-pill').forEach(b => b.classList.toggle('active', b.dataset.mat === 'native'));
      syncPresetSliders('native');
      syncAlphaUI(0.78);
      engine.setStudioParam('crystalTransparency', 0.78);
      if ($('sl-drift')) { $('sl-drift').value = '1.00'; if ($('val-drift')) $('val-drift').textContent = '1.0x'; }
      engine.setStudioParam('driftMul', 1.0);
      if ($('sl-frac')) { $('sl-frac').value = '0'; if ($('val-frac')) $('val-frac').textContent = '0%'; }
      engine.setStudioParam('manualFracture', 0);
      const defs = [
        ['sl-cscale','val-cscale',1.00,2,'crystalScale'],
        ['sl-rrad','val-rrad',1.00,2,'ringRadius'],
        ['sl-rspd','val-rspd',1.00,2,'ringSpeed'],
        ['sl-fov','val-fov',34,0,'fov'],
        ['sl-camz','val-camz',0.0,2,'camDistOffset'],
        ['sl-camy','val-camy',0.0,2,'camYOffset'],
        ['sl-tilt','val-tilt',0.0,2,'tiltZOffset'],
      ];
      for (const [sid, vid, val, dec, p] of defs) {
        if ($(sid)) $(sid).value = val;
        if ($(vid)) $(vid).textContent = val.toFixed(dec);
        engine.setStudioParam(p, val);
      }
      if ($('sl-svgop')) { $('sl-svgop').value = 1; if ($('val-svgop')) $('val-svgop').textContent = '1.00'; }
      document.documentElement.style.setProperty('--svg-op-mul', '1');
      delete document.body.dataset.bgmode;
      document.querySelectorAll('[data-bg]').forEach(b => b.classList.toggle('on', b.dataset.bg === 'split'));
      if (window.__tgBackdrop) window.__tgBackdrop.refresh();
      syncStatusReadouts(engine.channelId, null);
    });


    // ========================================================================
    // 实时时间 · 十二时辰 · 农历干支节气 · 建筑/设计创作岁次黄历推演引擎（零外部 API）
    // ========================================================================
    almanacCtrl = (function initTiangongAlmanac() {
      const STEMS = ['甲','乙','丙','丁','戊','己','庚','辛','壬','癸'];
      const BRANCHES = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'];
      const SHICHEN_NAMES = ['子时','丑时','寅时','卯时','辰时','巳时','午时','未时','申时','酉时','戌时','亥时'];
      const SOLAR_TERMS = [
        '春分','清明','谷雨','立夏','小满','芒种',
        '夏至','小暑','大暑','立秋','处暑','白露',
        '秋分','寒露','霜降','立冬','小雪','大雪',
        '冬至','小寒','大寒','立春','雨水','惊蛰',
      ];
      const LUNAR_DAYS = [
        '', '初一','初二','初三','初四','初五','初六','初七','初八','初九','初十',
        '十一','十二','十三','十四','十五','十六','十七','十八','十九','二十',
        '廿一','廿二','廿三','廿四','廿五','廿六','廿七','廿八','廿九','三十',
      ];
      const MONTH_MAP = {
        '一月':'正月', '正月':'正月', '二月':'二月', '三月':'三月', '四月':'四月',
        '五月':'五月', '六月':'六月', '七月':'七月', '八月':'八月', '九月':'九月',
        '十月':'十月', '十一月':'冬月', '冬月':'冬月', '十二月':'腊月', '腊月':'腊月',
      };
      // 建除十二神 × 建筑与设计创作专属宜忌
      const JIANCHU_CREATIVE = [
        { name: '建日', yi: '立意 · 定纲 · 启案', ji: '轻拆' },
        { name: '除日', yi: '去芜 · 减法 · 留白', ji: '堆砌' },
        { name: '满日', yi: '深化 · 赋彩 · 丰构', ji: '浅尝' },
        { name: '平日', yi: '推敲 · 校尺 · 匀衡', ji: '偏执' },
        { name: '定日', yi: '落图 · 定稿 · 封版', ji: '反复' },
        { name: '执日', yi: '细部 · 执笔 · 制模', ji: '散漫' },
        { name: '破日', yi: '破格 · 重构 · 试新', ji: '守旧' },
        { name: '危日', yi: '审险 · 校光 · 复盘', ji: '躁进' },
        { name: '成日', yi: '营造 · 渲染 · 成象', ji: '犹疑' },
        { name: '收日', yi: '归档 · 采风 · 敛气', ji: '铺张' },
        { name: '开日', yi: '开卷 · 构图 · 问象', ji: '闭门' },
        { name: '闭日', yi: '静思 · 读图 · 藏锋', ji: '急售' },
      ];

      function computeSolarLongitude(date) {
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
        return ((L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) % 360 + 360) % 360;
      }

      function computeLunarParts(date) {
        const fallbackYearGZ = STEMS[((date.getFullYear() - 4) % 10 + 10) % 10] + BRANCHES[((date.getFullYear() - 4) % 12 + 12) % 12];
        try {
          if (typeof window !== 'undefined' && window.Solar && typeof window.Solar.fromDate === 'function') {
            const lunar = window.Solar.fromDate(date).getLunar();
            const mZh = lunar.getMonthInChinese();
            return {
              yearGZ: lunar.getYearInGanZhi(),
              monthStr: mZh.endsWith('月') ? mZh : (mZh + '月'),
              dayStr: lunar.getDayInChinese(),
              jieQi: (typeof lunar.getPrevJieQi === 'function' && lunar.getPrevJieQi(true))
                ? lunar.getPrevJieQi(true).getName()
                : ''
            };
          }
          const fmt = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', { year: 'numeric', month: 'long', day: 'numeric' });
          const parts = fmt.formatToParts(date);
          let yearName = '', monthRaw = '', dayRaw = '';
          for (const p of parts) {
            if (p.type === 'yearName') yearName = p.value;
            else if (p.type === 'month') monthRaw = p.value;
            else if (p.type === 'day') dayRaw = p.value;
          }
          // 兼容部分浏览器将干支放在 yearName 或 year 中
          const gzMatch = (yearName || parts.map(p => p.value).join('')).match(/[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]/);
          const yGZ = gzMatch ? gzMatch[0] : fallbackYearGZ;

          const isLeap = monthRaw.includes('闰');
          const cleanM = monthRaw.replace('闰', '').trim();
          const mLabel = (isLeap ? '闰' : '') + (MONTH_MAP[cleanM] || cleanM || '冬月');

          const dNum = parseInt(dayRaw, 10);
          const dLabel = (dNum >= 1 && dNum <= 30) ? LUNAR_DAYS[dNum] : (dayRaw || '初一');
          return { yearGZ: yGZ, monthStr: mLabel, dayStr: dLabel };
        } catch (_) {
          return { yearGZ: fallbackYearGZ, monthStr: '时月', dayStr: '' };
        }
      }

      function computeDayInfo(date) {
        const lam = computeSolarLongitude(date);
        const termIdx = Math.floor(lam / 15) % 24;
        const termName = SOLAR_TERMS[termIdx];
        // 节令月建：大雪(255°)起子月(0)
        const monthZhi = Math.floor((((lam - 255) % 360) + 360) % 360 / 30) % 12;
        // 日干支：基准 2000-01-01 = 戊午(54)
        const utcToday = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
        const utcBase = Date.UTC(2000, 0, 1);
        const daysDiff = Math.round((utcToday - utcBase) / 86400000);
        const dayGZIdx = ((54 + daysDiff) % 60 + 60) % 60;
        const dayZhi = dayGZIdx % 12;
        const jcIdx = (dayZhi - monthZhi + 12) % 12;
        const jc = JIANCHU_CREATIVE[jcIdx];
        return { termName, jc };
      }

      const elHH = $('alm-hh');
      const elMM = $('alm-mm');
      const elShichen = $('alm-shichen');
      const elGreg = $('alm-greg');
      const elGanzhi = $('alm-ganzhi');
      const elYi = $('alm-yi-txt');
      const elJi = $('alm-ji-txt');
      const elCTime = $('alm-c-time');
      const elCMeta = $('alm-c-meta');
      let lastDateKey = '';

      function tickAlmanac() {
        const now = new Date();
        const isZh = !window.SNC_HOME_I18N || window.SNC_HOME_I18N.isZh();
        const hh = String(now.getHours()).padStart(2, '0');
        const mm = String(now.getMinutes()).padStart(2, '0');
        const shichenIdx = Math.floor(((now.getHours() + 1) % 24) / 2);
        const shichen = SHICHEN_NAMES[shichenIdx];

        if (elHH) elHH.textContent = hh;
        if (elMM) elMM.textContent = mm;
        if (elShichen) elShichen.textContent = isZh ? shichen : 'LOCAL';
        if (elCTime) elCTime.textContent = `${hh}:${mm}`;

        const dKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${shichenIdx}-${isZh ? 'z' : 'e'}`;
        if (dKey !== lastDateKey) {
          lastDateKey = dKey;
          const greg = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`;
          const tagYi = document.querySelector('#alm-yiji .alm-tag.yi');
          const tagJi = document.querySelector('#alm-yiji .alm-tag.ji');
          if (elGreg) elGreg.textContent = greg;
          if (isZh) {
            const lunar = computeLunarParts(now);
            const info = computeDayInfo(now);
            if (tagYi) tagYi.textContent = '宜';
            if (tagJi) tagJi.textContent = '忌';
            if (elGanzhi) elGanzhi.textContent = `${lunar.yearGZ}年 ${lunar.monthStr}${lunar.dayStr} · ${info.termName}`;
            if (elYi) elYi.textContent = info.jc.yi;
            if (elJi) elJi.textContent = info.jc.ji;
            if (elCMeta) elCMeta.textContent = `${shichen} · ${lunar.yearGZ}${lunar.monthStr}${lunar.dayStr} · ${info.termName} · ${info.jc.name}`;
          } else {
            const wks = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
            if (tagYi) tagYi.textContent = 'DO';
            if (tagJi) tagJi.textContent = 'AVOID';
            if (elGanzhi) elGanzhi.textContent = `${wks[now.getDay()]} · SOLAR DIAL`;
            if (elYi) elYi.textContent = 'Focus · Refine · Craft';
            if (elJi) elJi.textContent = 'Drift';
            if (elCMeta) elCMeta.textContent = 'LOCAL · SOLAR ALMANAC';
          }
        }
      }

      let almPaused = false;
      let almTimer = setInterval(() => { if (!almPaused && !document.hidden) tickAlmanac(); }, 1000);
      tickAlmanac();
      const ctrl = {
        pause() { almPaused = true; if (almTimer) { clearInterval(almTimer); almTimer = null; } },
        resume() {
          if (!almPaused) return;
          almPaused = false;
          tickAlmanac();
          if (!almTimer) almTimer = setInterval(() => { if (!almPaused && !document.hidden) tickAlmanac(); }, 1000);
        },
        refresh() {
          lastDateKey = '';
          tickAlmanac();
        },
        isPaused() { return almPaused; }
      };
      window.__tgAlmanac = ctrl;
      return ctrl;
    })();

    // ===== Phase 1 Unified SNC_HOME_BRIDGE & Full-Window Image Drop Zone =====
    window.SNC_HOME_BRIDGE = {
      setStyle() {
        document.body.dataset.style = 'tiangong';
      },
      setActive(on) {
        const active = Boolean(on);
        if (active) {
          els.portalOverlay?.classList.remove('active');
          if (window.parent && window.parent !== window) {
            engine._finishZeroCutOpeningImmediate?.(true);
          }
          engine.resume();
          backdropCtrl?.resume?.();
          almanacCtrl?.resume?.();
        } else {
          engine.pause();
          backdropCtrl?.pause?.();
          almanacCtrl?.pause?.();
        }
      },
      setHostTheme(theme) {
        document.documentElement.dataset.hostTheme = theme || 'astral';
      },
      setRealm(realm, immediate = false) {
        const r = realm === 'inner' ? 'inner' : 'surface';
        if (engine.realm !== r || engine.flipState.active || immediate) {
          engine.setRealm(r, Boolean(immediate));
        }
      },
      setPalette(paletteId, instant = false) {
        const pal = paletteId || 'obsidian';
        document.documentElement.dataset.palette = pal;
        document.querySelectorAll('.tg-pal-chip').forEach((b) => b.classList.toggle('active', b.dataset.palette === pal));
        engine.setPalette?.(pal, Boolean(instant));
        window.SNC_TIANGONG_CARD_MODAL?.setPalette?.(pal);
      },
      setCardFrame(scheme) {
        if (scheme) {
          document.querySelectorAll('[data-card-frame]').forEach((b) => b.classList.toggle('active', b.dataset.cardFrame === scheme));
          window.SNC_TIANGONG_CARD_MODAL?.setScheme?.(scheme);
        }
      },
      setLang(code) {
        window.SNC_HOME_I18N?.apply?.(code);
        almanacCtrl?.refresh?.();
      }
    };

    if (window.SNC_BRIDGE_CORE && typeof window.SNC_BRIDGE_CORE.bindImageDropZone === 'function') {
      window.SNC_BRIDGE_CORE.bindImageDropZone({
        dropVeil: $('homeDropVeil'),
        getPromptText: () => activePrompt || els.seedInput?.value?.trim() || ''
      });
    }
