import base64, pathlib, struct, sys, threading, time, zlib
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


PNG = "data:image/png;base64," + base64.b64encode(png_bytes(120, 90)).decode()
PORT = 8877
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1900)
    if pg.locator("#sncEulaAgree").count():
        try:
            pg.locator("#sncEulaAgree").click(timeout=1200)
        except Exception:
            pass
    pg.evaluate("""(png) => {
      SNC_TEST_API.addImage({label:'超分测试', model:'google:nano-banana-3', res:2048,
                             dataUrl: png, realSize:'1200x900'});
      SNC_TEST_API.render();
    }""", PNG)
    pg.wait_for_timeout(400)
    pg.locator(".snc-node .snc-photo").first.click()
    pg.wait_for_timeout(250)
    pg.locator('button[data-act="upscale"]').click()
    pg.wait_for_timeout(500)
    pg.screenshot(path=str(ROOT / "mock" / "preview-upmenu.png"))
    print("菜单项:", [t.strip().replace("\n", " ") for t in
                    pg.locator("#sncUpMenu button").all_text_contents() if t.strip()])
    b.close()
srv.shutdown()
