import pathlib, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
sys.path.insert(0, str(ROOT / "proto"))
import server as backend

PORT = 8874
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)

PNG = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4"
       "2mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'
    '<g id="bg"><rect width="400" height="300" fill="#12212e"/></g>'
    '<g id="text"><text x="200" y="170" font-size="28" fill="#fff" text-anchor="middle">A</text></g></svg>'
)
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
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
      for (var i = 0; i < ns.length; i++) if (ns[i].id === id) { ns[i].svg = arg.svg; }
      SNC_TEST_API.render();
    }""",
        {"png": PNG, "svg": SVG},
    )
    pg.wait_for_timeout(600)
    before = pg.locator(".snc-node").count()
    pg.locator(".snc-node .snc-photo").first.dblclick()
    pg.wait_for_timeout(500)
    pg.locator("#sncSvgEdTexts input").first.fill("B")
    pg.wait_for_timeout(200)
    pg.locator("#sncSvgEdCard").click()
    pg.wait_for_timeout(1500)
    after = pg.locator(".snc-node").count()
    print("卡片数:", before, "->", after)
    print("新卡有 svg:", pg.evaluate("() => { var ns = SNC_TEST_API.nodes(); var n = ns[ns.length-1]; return !!(n.svg && n.status==='done' && n.versions && n.versions.length); }"))
    print("编辑器已关:", pg.locator("#sncSvgEd").is_hidden())
    print("新卡标签:", pg.evaluate("() => { var ns = SNC_TEST_API.nodes(); return ns[ns.length-1].label; }"))
    print("errors:", errs)
    pg.screenshot(path=str(ROOT / "mock" / "preview-svgcard.png"))
    b.close()

srv.shutdown()
