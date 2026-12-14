import pathlib, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
sys.path.insert(0, str(ROOT / "proto"))
import server as backend

PORT = 8873
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)

PNG = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4"
       "2mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">'
    '<g id="bg"><rect width="800" height="600" fill="#12212e"/></g>'
    '<g id="object"><circle cx="400" cy="300" r="120" fill="#e0603a"/></g>'
    '<g id="text"><text x="400" y="520" font-size="48" fill="#fff" text-anchor="middle">秋日上新</text></g>'
    "<script>window.__XSS=1</script></svg>"
)

errs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1900)
    if pg.locator("#sncEulaAgree").count():
        try:
            pg.locator("#sncEulaAgree").click(timeout=1200)
        except Exception:
            pass
    pg.evaluate(
        """(arg) => {
      var id = SNC_TEST_API.addImage({label:'SVG 卡', model:'google:nano-banana-3', res:2048,
                                     dataUrl: arg.png, paint:false});
      var ns = SNC_TEST_API.nodes();
      for (var i = 0; i < ns.length; i++) if (ns[i].id === id) {
        ns[i].svg = arg.svg; ns[i].svgAt = Date.now();
      }
      SNC_TEST_API.render();
    }""",
        {"png": PNG, "svg": SVG},
    )
    pg.wait_for_timeout(700)
    print("角标:", pg.locator(".snc-svgbadge").count(), "可见:", pg.locator(".snc-svgbadge").first.is_visible())
    print("卡片 DOM 里有 photo:", pg.locator(".snc-node .snc-photo").count())
    pg.locator(".snc-node .snc-photo").first.dblclick()
    pg.wait_for_timeout(700)
    print("编辑器可见:", pg.locator("#sncSvgEd").is_visible())
    print("图层数:", pg.locator("#sncSvgEdLayers .snc-svged-row").count())
    print("文字段数:", pg.locator("#sncSvgEdTexts input").count())
    print("XSS 未执行:", pg.evaluate("() => window.__XSS === undefined"),
          "| 残留 script:", pg.locator("#sncSvgEdStage script").count())
    pg.locator("#sncSvgEdTexts input").first.fill("冬季清仓 · 全场五折")
    pg.wait_for_timeout(300)
    print("图上文字:", pg.locator("#sncSvgEdStage text").first.text_content())
    pg.locator("#sncSvgEdLayers .snc-svged-row").nth(0).locator("input").uncheck()
    pg.wait_for_timeout(200)
    print("背景层 style:", pg.locator("#sncSvgEdStage g").first.get_attribute("style"))
    with pg.expect_download(timeout=9000) as dl:
        pg.locator("#sncSvgEdSave").click()
    d = dl.value
    txt = open(d.path(), encoding="utf-8").read()
    print("下载:", d.suggested_filename, "| 含新文字:", "冬季清仓" in txt, "| 含 script:", "<script" in txt)
    print("errors:", errs)
    pg.screenshot(path=str(ROOT / "mock" / "preview-svged.png"))
    b.close()

srv.shutdown()
