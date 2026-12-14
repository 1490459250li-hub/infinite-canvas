"""实验区免 token 集成测试。
核心保护：拦截并统计所有外发请求，确保一次 API 都不发。
"""
import json, pathlib, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布"); sys.path.insert(0, str(ROOT / "proto"))
import server as backend

PORT = 8893
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)

errs, cons = [], []
blocked = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    ctx = b.new_context(viewport={"width": 1600, "height": 1000})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: cons.append(m.type + ": " + m.text) if m.type in ("error", "warning") else None)

    # 拦截一切外发请求（除本地页面本身），保证零消耗
    def guard(route):
        u = route.request.url
        if u.startswith("http://127.0.0.1:%d/" % PORT) or u.startswith("file://") or u.startswith("data:"):
            route.continue_()
        else:
            blocked.append(u)
            route.abort()
    pg.route("**/*", guard)

    pg.goto("http://127.0.0.1:%d/lab/index.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1600)

    print("== 初始状态 ==")
    print("节点:", pg.locator(".node").count(), "| 连线:", pg.locator("#links path").count())
    print("库分组:", pg.locator(".grp").count())
    print("库内可点条目:", pg.locator("[data-add]").count())

    # 取全部节点名
    names = pg.evaluate("() => [...document.querySelectorAll('[data-add]')].map(e => e.dataset.add)")
    print("节点类型数:", len(names))

    # 清空当前画布
    pg.evaluate("""() => {
      var el = document.querySelector('[data-clear]') || document.querySelector('#btn-clear');
      if (el) el.click();
    }""")
    # 没有清空入口就用撤销到底
    n0 = pg.locator(".node").count()
    if n0:
        for _ in range(n0 + 2):
            ub = pg.locator("#btn-undo")
            if ub.is_disabled():
                break
            ub.click()
            pg.wait_for_timeout(90)
    print("清空后节点:", pg.locator(".node").count())

    # 逐个添加
    t0 = time.time()
    added, failed = [], []
    for nm in names:
        before = pg.locator(".node").count()
        try:
            pg.locator('[data-add="%s"]' % nm).click(timeout=3000)
            pg.wait_for_timeout(60)
            after = pg.locator(".node").count()
            if after > before:
                added.append(nm)
            else:
                failed.append(nm + "(未新增)")
        except Exception as e:
            failed.append(nm + "(" + str(e).split("\n")[0][:40] + ")")
    cost = time.time() - t0

    print("\n== 批量添加 ==")
    print("成功 %d / 失败 %d，耗时 %.1fs" % (len(added), len(failed), cost))
    for f in failed[:8]:
        print("   FAIL", f)
    print("画布节点总数:", pg.locator(".node").count())
    print("页面元素总数:", pg.evaluate("() => document.querySelectorAll('#world *').length"))

    # 每个节点的参数控件数（找出没有参数的空节点）
    empty_nodes = pg.evaluate("""() => {
      var out = [];
      document.querySelectorAll('.node').forEach(function(n){
        var f = n.querySelectorAll('.f, .f-lb, select, input, textarea').length;
        var t = n.querySelector('.node-ti');
        if (f === 0) out.push(t ? t.textContent : '?');
      });
      return out;
    }""")
    print("无参数控件节点:", empty_nodes if empty_nodes else "无")

    # 有模型下拉的节点数
    models = pg.evaluate("""() => {
      var withModel = 0, total = 0;
      document.querySelectorAll('.node').forEach(function(n){
        total++;
        if (n.querySelector('select[data-k="model"]')) withModel++;
      });
      return [withModel, total];
    }""")
    print("带模型下拉的节点: %d / %d" % (models[0], models[1]))

    # 撤销
    u0 = pg.locator(".node").count()
    ub = pg.locator("#btn-undo")
    if ub.is_disabled():
        print("\n== 撤销 == 按钮禁用（无可撤销操作）")
    else:
        ub.click(); pg.wait_for_timeout(200)
        print("\n== 撤销 ==  %d → %d" % (u0, pg.locator(".node").count()))
        rb = pg.locator("#btn-redo")
        if not rb.is_disabled():
            rb.click(); pg.wait_for_timeout(200)
            print("== 重做 ==  回到 %d" % pg.locator(".node").count())
        else:
            print("== 重做 == 按钮禁用")

    pg.screenshot(path=str(ROOT / "mock" / "lab-all-nodes.png"), full_page=False)

    print("\n== 网络 ==")
    print("被拦截的外部请求:", len(blocked))
    for u in blocked[:5]:
        print("   ", u[:90])
    print("console 错误/警告:", len(cons))
    for c in cons[:8]:
        print("   ", c[:110])
    print("pageerror:", errs)

    b.close()
srv.shutdown()
