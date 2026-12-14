import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(r"E:/无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v4.html").replace("\\", "/")
errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append("PAGEERROR: " + str(e)))
    pg.on("console", lambda m: errs.append("CONSOLE " + m.type + ": " + m.text) if m.type == "error" else None)
    pg.goto(url, wait_until="load"); pg.wait_for_timeout(800)
    print("\n".join(errs) if errs else "no errors")
    b.close()
