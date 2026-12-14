import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(r"E:/无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v4.html").replace("\\", "/")
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(url, wait_until="load"); pg.wait_for_timeout(700)
    print("viewer exists:", pg.locator("#viewer").count())
    pg.locator('.pv-tab[data-view="main"]').click(); pg.wait_for_timeout(400)
    print("main visible:", pg.locator("#viewMain").is_visible())
    print("cardA visible:", pg.locator("#cardA").is_visible())
    pg.locator("#cardA").dblclick(force=True); pg.wait_for_timeout(500)
    print("viewer visible:", pg.locator("#viewer").is_visible())
    print("revBtn visible:", pg.locator("#revBtn").is_visible())
    b.close()
