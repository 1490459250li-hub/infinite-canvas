export function initTiangongBackdropCanvas() {
      let paused = false;
      const canvas = document.getElementById('backdrop-canvas');
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      let W = 0, H = 0, dpr = 1;
      let realm = document.body.dataset.realm || 'surface';
      let perf = false;
      let rafId = null;
      let lastDraw = 0;

      // 固定 45° 对角线几何：(0.39*W, 0) -> (0.88*W, H)
      function diagX(y) {
        return (0.39 + 0.49 * (y / Math.max(1, H))) * W;
      }

      const stars = [];
      const shards = [];
      const mists = [];

      function seedScene() {
        stars.length = 0;
        shards.length = 0;
        mists.length = 0;

        // 1. 疏密深空微星尘（暗域偏密靠近交界，越往右上越稀疏）
        const starCount = perf ? 90 : 185;
        for (let i = 0; i < starCount; i++) {
          const y = Math.random() * H;
          const cutX = diagX(y);
          // 靠近对角右缘更密集的指数采样
          const bias = Math.pow(Math.random(), 1.35);
          const x = cutX + 20 + bias * Math.max(120, W - cutX + 100);
          const isGlint = i < (perf ? 6 : 14);
          stars.push({
            x, y,
            r: isGlint ? (1.4 + Math.random() * 1.1) : (0.55 + Math.random() * 1.25),
            a: isGlint ? (0.48 + Math.random() * 0.42) : (0.14 + Math.random() * 0.56),
            twSpd: 0.6 + Math.random() * 1.8,
            twPh: Math.random() * Math.PI * 2,
            vx: -0.04 - Math.random() * 0.08,
            vy: -0.015 + Math.random() * 0.03,
            bronze: Math.random() < 0.24,
            glint: isGlint,
          });
        }

        // 2. 沿 45° 羽化交界飘散的三角微屑（明侧深墨青铜屑 / 暗侧冷银霜白微屑）
        const shardCount = perf ? 28 : 56;
        for (let i = 0; i < shardCount; i++) {
          const t = Math.random();
          const y = t * H;
          const cx = diagX(y);
          const offset = (Math.random() - 0.46) * 320; // ±160px 聚集在羽化雾带中
          const darkSide = offset > 0;
          const sz = 2.6 + Math.random() * (darkSide ? 8.5 : 6.2);
          shards.push({
            x: cx + offset,
            y,
            offset,
            t,
            sz,
            ratio: 0.45 + Math.random() * 0.9,
            rot: Math.random() * Math.PI * 2,
            vr: (Math.random() - 0.5) * 0.008,
            driftX: (darkSide ? 0.14 : -0.10) * (0.4 + Math.random() * 0.9),
            driftY: -0.06 - Math.random() * 0.16,
            a: darkSide ? (0.14 + Math.random() * 0.36) : (0.09 + Math.random() * 0.20),
            darkSide,
            bronze: Math.random() < 0.28,
            ph: Math.random() * Math.PI * 2,
          });
        }

        // 3. 沿交界带飘动的低饱和柔雾团
        const mistCount = perf ? 5 : 9;
        for (let i = 0; i < mistCount; i++) {
          const t = (i + 0.3) / mistCount;
          const y = t * H;
          mists.push({
            t, y,
            x: diagX(y) + (Math.random() - 0.5) * 90,
            r: 120 + Math.random() * 140,
            a: 0.035 + Math.random() * 0.045,
            ph: Math.random() * Math.PI * 2,
          });
        }
      }

      function resize() {
        dpr = perf ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = Math.max(1, Math.floor(W * dpr));
        canvas.height = Math.max(1, Math.floor(H * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        seedScene();
        render(performance.now());
      }

      function render(now) {
        const bgmode = document.body.dataset.bgmode || 'split';
        if (bgmode === 'light') {
          ctx.clearRect(0, 0, W, H);
          return;
        }
        const isDetail = document.body.dataset.view === 'detail';
        const isInner = realm === 'inner';
        const showSplitSeam = (bgmode === 'split') && !isDetail && !isInner;
        const sec = now * 0.001;

        ctx.clearRect(0, 0, W, H);

        // 1) 暗域深空微星尘（大厅全暗右域；进入态淡雅铺满暗房）
        for (let i = 0; i < stars.length; i++) {
          const s = stars[i];
          if (!prefersReduced) {
            s.x += s.vx;
            s.y += s.vy;
            if (s.x < 0) s.x = W + 20;
            if (s.y < -10) s.y = H + 10;
            if (s.y > H + 10) s.y = -10;
          }
          // 进入态允许星尘轻轻向全屏散开一点
          const sx = isDetail ? ((s.x - W * 0.16 + W) % W) : s.x;
          const tw = prefersReduced ? 1 : (0.62 + 0.38 * Math.sin(sec * s.twSpd + s.twPh));
          const alpha = s.a * tw * (isDetail ? 0.72 : 1.0);
          const col = s.bronze
            ? (isInner ? `rgba(182, 206, 238, ${alpha.toFixed(3)})` : `rgba(218, 186, 122, ${alpha.toFixed(3)})`)
            : `rgba(226, 234, 246, ${alpha.toFixed(3)})`;

          ctx.fillStyle = col;
          if (s.glint) {
            ctx.beginPath();
            const arm = s.r * 2.8;
            ctx.moveTo(sx - arm, s.y);
            ctx.lineTo(sx - 0.5, s.y - 0.5);
            ctx.lineTo(sx, s.y - arm);
            ctx.lineTo(sx + 0.5, s.y - 0.5);
            ctx.lineTo(sx + arm, s.y);
            ctx.lineTo(sx + 0.5, s.y + 0.5);
            ctx.lineTo(sx, s.y + arm);
            ctx.lineTo(sx - 0.5, s.y + 0.5);
            ctx.closePath();
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(sx, s.y, s.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 2) 羽化交界柔雾团（仅在表界大厅 45° 二分模式下浮现）
        if (showSplitSeam) {
          for (let i = 0; i < mists.length; i++) {
            const m = mists[i];
            const mx = m.x + (prefersReduced ? 0 : Math.sin(sec * 0.18 + m.ph) * 26);
            const my = m.y + (prefersReduced ? 0 : Math.cos(sec * 0.14 + m.ph) * 18);
            const g = ctx.createRadialGradient(mx, my, 0, mx, my, m.r);
            g.addColorStop(0, `rgba(216, 224, 238, ${m.a.toFixed(3)})`);
            g.addColorStop(0.55, `rgba(176, 188, 206, ${(m.a * 0.42).toFixed(3)})`);
            g.addColorStop(1, 'rgba(8, 10, 13, 0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(mx, my, m.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // 3) 交界处飘散的三角微屑（进入态与裏界平滑退为微弱漂浮星屑）
        for (let i = 0; i < shards.length; i++) {
          const sh = shards[i];
          if (!prefersReduced) {
            sh.y += sh.driftY;
            sh.offset += sh.driftX * 0.35;
            sh.rot += sh.vr;
            if (sh.y < -30) { sh.y = H + 26; sh.offset = (Math.random() - 0.46) * 320; }
            if (Math.abs(sh.offset) > 260) { sh.offset = (sh.darkSide ? 1 : -1) * (15 + Math.random() * 80); }
          }
          if (!showSplitSeam && !sh.darkSide) continue;
          const x = diagX(sh.y) + sh.offset;
          const alpha = sh.a * (showSplitSeam ? 1.0 : 0.36);

          ctx.save();
          ctx.translate(x, sh.y);
          ctx.rotate(sh.rot);
          ctx.beginPath();
          ctx.moveTo(0, -sh.sz);
          ctx.lineTo(sh.sz * sh.ratio, sh.sz * 0.72);
          ctx.lineTo(-sh.sz * 0.78, sh.sz * 0.48);
          ctx.closePath();

          if (sh.darkSide) {
            ctx.fillStyle = sh.bronze
              ? (isInner ? `rgba(176, 202, 236, ${alpha.toFixed(3)})` : `rgba(208, 174, 106, ${alpha.toFixed(3)})`)
              : `rgba(224, 232, 244, ${alpha.toFixed(3)})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(255, 255, 255, ${(alpha * 0.45).toFixed(3)})`;
            ctx.lineWidth = 0.6;
            ctx.stroke();
          } else {
            ctx.fillStyle = sh.bronze
              ? `rgba(140, 111, 56, ${alpha.toFixed(3)})`
              : `rgba(28, 34, 46, ${alpha.toFixed(3)})`;
            ctx.fill();
          }
          ctx.restore();
        }
      }

      function tick(now) {
        if (paused) { rafId = null; return; }
        rafId = requestAnimationFrame(tick);
        if (document.hidden) return;
        const interval = perf ? 80 : 34; // ~30fps 低开销，绝不抢占 Three.js 帧率
        if (now - lastDraw < interval) return;
        lastDraw = now;
        render(now);
      }

      window.addEventListener('resize', resize);
      resize();
      if (!prefersReduced) rafId = requestAnimationFrame(tick);

      const api = {
        setRealm(r) { realm = r; render(performance.now()); },
        setPerf(p) { perf = Boolean(p); resize(); },
        refresh() { if (!paused) render(performance.now()); },
        pause() {
          paused = true;
          if (rafId !== null) { cancelAnimationFrame(rafId); rafId = null; }
        },
        resume() {
          if (!paused) return;
          paused = false;
          render(performance.now());
          if (!prefersReduced && rafId === null) rafId = requestAnimationFrame(tick);
        },
        isPaused() { return paused; }
      };
      if (typeof window !== 'undefined') window.__tgBackdrop = api;
      return api;
    
}
