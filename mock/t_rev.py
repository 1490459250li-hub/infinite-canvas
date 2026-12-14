import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(r"E:/无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v4.html").replace("\\", "/")
errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="load"); pg.wait_for_timeout(700)
    pg.locator('.pv-tab[data-view="main"]').click(); pg.wait_for_timeout(400)
    pg.locator("#cardA").dblclick(); pg.wait_for_timeout(500)
    print("预览浮层:", pg.locator("#viewer").is_visible())
    pg.locator("#revBtn").click(); pg.wait_for_timeout(1500)
    print("反推面板:", pg.locator("#revPanel").is_visible())
    print("结果长度:", len(pg.locator("#revText").input_value()))
    pg.screenshot(path=str(ROOT / "mock" / "v4-reverse.png"))
    print("errors:", errs)
    b.close()
