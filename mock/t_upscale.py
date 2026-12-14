import base64, json, pathlib, struct, sys, threading, time, zlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
sys.path.insert(0, str(ROOT / "proto"))
import server as backend


def png_bytes(w, h, rgb=(200, 60, 30)):
    def chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    raw = b""
    for _ in range(h):
        raw += b"\x00" + bytes(rgb) * w
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6))
            + chunk(b"IEND", b""))


PNG = "data:image/png;base64," + base64.b64encode(png_bytes(64, 48)).decode()
PORT = 8875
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
            "ok": True, "b64": base64.b64encode(png_bytes(128, 96)).decode(),
            "size": "128x96", "width": 128, "height": 96, "format": "png",
            "sizeAsked": "4K", "model": "gemini-nano-banana-3", "provider": "google",
            "providerLabel": "Google", "usage": {}, "latencyMs": 12, "mode": "gen",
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
      SNC_TEST_API.addImage({label:'超分测试', model:'google:nano-banana-3', res:2048,
                             dataUrl: png, realSize:'800x600'});
      SNC_TEST_API.render();
    }""", PNG)
    pg.wait_for_timeout(500)
    pg.locator(".snc-node .snc-photo").first.click()
    pg.wait_for_timeout(300)
    pg.locator('button[data-act="upscale"]').click()
    pg.wait_for_timeout(500)
    print("菜单可见:", pg.locator("#sncUpMenu").is_visible())
    print("NB3 时直接超分组:", pg.locator("#sncUpSharpH").is_visible(),
          "| 8K 按钮:", pg.locator('button[data-sharp="8192"]').is_visible())
    pg.locator('button[data-sharp="4096"]').click()
    pg.wait_for_timeout(1800)
    print("请求数:", len(captured))
    if captured:
        body = captured[0]
        print("upscale:", body.get("upscale"), "| res:", body.get("res"),
              "| prompt:", repr(body.get("prompt")), "| images:", len(body.get("images") or []),
              "| model:", body.get("model"))
    print("errors:", errs)
    b.close()

srv.shutdown()
