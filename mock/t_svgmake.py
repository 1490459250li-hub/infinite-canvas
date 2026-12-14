import base64, json, pathlib, struct, sys, threading, time, zlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
sys.path.insert(0, str(ROOT / "proto"))
import server as backend


def png_bytes(w, h, rgb=(200, 60, 30)):
    def chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6))
            + chunk(b"IEND", b""))


PNG = "data:image/png;base64," + base64.b64encode(png_bytes(64, 48)).decode()
SVG_TXT = ('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'
           '<g id="bg"><rect width="400" height="300" fill="#223344"/></g>'
           '<g id="title"><text x="200" y="160" font-size="30" fill="#fff">秋日上新</text></g></svg>')

PORT = 8876
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)

captured, errs = [], []
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))

    def on_gen(route):
        captured.append(json.loads(route.request.post_data or "{}"))
        route.fulfill(status=200, content_type="application/json", body=json.dumps({
            "ok": True, "b64": base64.b64encode(png_bytes(400, 300)).decode(),
            "svg": SVG_TXT, "alpha": False,
            "size": "400x300", "width": 400, "height": 300, "format": "png",
            "sizeAsked": "2K", "model": "gemini-nano-banana-3", "provider": "google",
            "providerLabel": "Google", "usage": {}, "latencyMs": 20, "mode": "edit",
        }))

    pg.route("**/api/generate", on_gen)
    pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1900)
    if pg.locator("#sncEulaAgree").count():
        try:
            pg.locator("#sncEulaAgree").click(timeout=1200)
        except Exception:
            pass
    pg.evaluate("""(png) => {
      SNC_TEST_API.addImage({label:'原图', model:'google:nano-banana-3', res:2048,
                             dataUrl: png, realSize:'800x600'});
      SNC_TEST_API.render();
    }""", PNG)
    pg.wait_for_timeout(500)
    pg.locator(".snc-node .snc-photo").first.click(button="right")
    pg.wait_for_timeout(400)
    print("菜单可见:", pg.locator("#sncIMenu").is_visible())
    print("做成 SVG 项可见:", pg.locator('[data-im="svg"]').is_visible(),
          "| 打开编辑器项:", pg.locator('[data-im="svged"]').is_visible())
    pg.locator('[data-im="svg"]').click()
    pg.wait_for_timeout(2200)
    print("请求数:", len(captured))
    if captured:
        body = captured[0]
        print("svg:", body.get("svg"), "| res:", body.get("res"), "| model:", body.get("model"),
              "| images:", len(body.get("images") or []))
    print("新卡数:", pg.locator(".snc-node").count())
    print("新卡有 svg:", pg.evaluate("() => { var ns=SNC_TEST_API.nodes(); var n=ns[ns.length-1]; return !!n.svg; }"))
    print("SVG 角标:", pg.locator(".snc-svgbadge:visible").count())
    print("errors:", errs)
    b.close()

srv.shutdown()
