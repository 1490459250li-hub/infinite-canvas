import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
f = ROOT / "mock" / "首页-独立.html"
url = "file:///" + str(f).replace("\\", "/")
errs = []

with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(1200)

    print("文件大小: %.0f KB" % (f.stat().st_size / 1024))
    print("首页可见:", pg.locator("#viewStart").is_visible())
    print("图片数:", pg.locator("#homeBg img").count())
    ok = pg.evaluate("() => [...document.querySelectorAll('#homeBg img')].filter(i => i.complete && i.naturalWidth > 0).length")
    print("图片加载成功:", ok, "/ 6")
    print("外部请求:", pg.evaluate("() => performance.getEntriesByType('resource').filter(r => r.name.startsWith('http')).length"))

    for s in ["gallery", "cinema", "bento"]:
        pg.locator(".style-pick button[data-style=%s]" % s).click()
        pg.wait_for_timeout(700)
        pg.screenshot(path=str(ROOT / "mock" / ("standalone-%s.png" % s)))
        print("  %-8s ok" % s)

    # 交互
    pg.locator(".style-pick button[data-style=gallery]").click(); pg.wait_for_timeout(400)
    pg.mouse.move(1250, 260); pg.wait_for_timeout(250)
    px = pg.evaluate("() => document.querySelector('#homeBg img').style.getPropertyValue('--px')")
    print("视差 --px:", px or "(空)")
    pg.locator("#homeTitle").click(); pg.wait_for_timeout(450)
    print("香蕉:", pg.locator(".banana").count())
    pg.locator("#startInput").fill("测试一句")
    pg.locator("#startSend").click(); pg.wait_for_timeout(300)
    print("发送提示:", pg.locator("#toast").text_content())
    print("errors:", errs)
    b.close()
