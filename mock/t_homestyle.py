import pathlib, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布"); sys.path.insert(0, str(ROOT / "proto"))
import server as backend

PORT = 8891
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)
errs = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1900)
    if pg.locator("#sncEulaAgree").count():
        try: pg.locator("#sncEulaAgree").click(timeout=1200)
        except Exception: pass
    pg.wait_for_timeout(400)

    pg.locator(".snc-gear[data-set=\"1\"]").first.click()
    pg.wait_for_timeout(500)
    print("设置打开:", pg.locator("#sncSettings").is_visible())
    print("首页风格网格:", pg.locator("#sncHomeStyleGrid").count())
    print("选项:", pg.locator("#sncHomeStyleGrid .snc-theme-name").all_text_contents())
    print("当前:", pg.locator("#sncHomeStyleNow").text_content())
    print("说明:", pg.locator("#sncHomeReadyNote").text_content())
    print("初始 aria-pressed:", pg.evaluate(
        "() => [...document.querySelectorAll('#sncHomeStyleGrid [data-home-style]')].map(b => b.dataset.homeStyle + '=' + b.getAttribute('aria-pressed'))"))
    print("API:", pg.evaluate("() => [typeof window.SNC_HOME_STYLE, window.SNC_HOME_STYLE(), window.SNC_HOME_READY()]"))

    pg.locator('#sncHomeStyleGrid [data-home-style="cinema"]').click()
    pg.wait_for_timeout(400)
    print("点电影感后 当前:", pg.locator("#sncHomeStyleNow").text_content())
    print("  存储:", pg.evaluate("() => localStorage.getItem('snc.home.style')"))
    print("  API:", pg.evaluate("() => window.SNC_HOME_STYLE()"))
    print("  提示:", pg.evaluate("() => { var e = document.querySelector('.snc-toast'); return e ? e.textContent : '(无)'; }"))

    pg.locator('#sncHomeStyleGrid [data-home-style="bento"]').click()
    pg.wait_for_timeout(300)
    print("点便当格后:", pg.evaluate("() => window.SNC_HOME_STYLE()"))

    pg.screenshot(path=str(ROOT / "mock" / "set-home-style.png"))
    # 只截设置面板
    pg.locator("#sncSettings .snc-dlg-h").screenshot(path=str(ROOT / "mock" / "set-head.png"))
    print("errors:", errs)
    b.close()
srv.shutdown()
