import base64, json, pathlib, struct, sys, threading, time, zlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
sys.path.insert(0, str(ROOT / "proto"))
import server as backend

def png_bytes(w, h, rgb=(180, 90, 60)):
    def chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


PNG = "data:image/png;base64," + base64.b64encode(png_bytes(48, 36)).decode()
PORT = 8881
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)

# 只有 viewBox、没有 width/height —— 这正是 Chrome 载入后会 onerror 的那种
SVG_ONLY = ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 400'>"
            "<g id='bg'><rect width='600' height='400' fill='#12212e'/></g>"
            "<g id='t'><text x='300' y='210' font-size='40' fill='#fff'>CHILL PARK</text></g></svg>")
# 引用外部资源（会被白名单剥掉/或被栅格化拒绝）
SVG_BROKEN = ("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 300'>"
              "<image href='https://example.com/a.png' width='400' height='300'/></svg>")

state = {"mode": "only"}
errs = []
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))

    def on_gen(route):
        svg = SVG_ONLY if state["mode"] == "only" else SVG_BROKEN
        route.fulfill(status=200, content_type="application/json", body=json.dumps({
            "ok": True, "b64": "", "svg": svg, "alpha": False,
            "size": "2K", "width": 0, "height": 0, "format": "png",
            "sizeAsked": "2K", "model": "gemini-nano-banana-3", "provider": "google",
            "providerLabel": "Google", "usage": {}, "latencyMs": 90, "mode": "gen",
        }))

    pg.route("**/api/generate", on_gen)
    pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1900)
    if pg.locator("#sncEulaAgree").count():
        try:
            pg.locator("#sncEulaAgree").click(timeout=1200)
        except Exception:
            pass

    def make_and_wait():
        pg.evaluate("""(png) => {
          var id = SNC_TEST_API.addImage({label:'SVG 源', model:'google:nano-banana-3',
                                         res:2048, dataUrl: png, paint:false});
          var ns = SNC_TEST_API.nodes(); var n = null;
          for (var i=0;i<ns.length;i++) if (ns[i].id === id) n = ns[i];
          SNC_TEST_API.render();
          return id;
        }""", PNG)
        pg.wait_for_timeout(300)
        # 右键 → 做成可编辑 SVG
        pg.locator(".snc-node").last.click(button="right")
        pg.wait_for_timeout(300)
        pg.locator('[data-im="svg"]').click()
        pg.wait_for_timeout(2600)

    make_and_wait()
    info = pg.evaluate("""() => { var ns=SNC_TEST_API.nodes(); var n=ns[ns.length-1];
        return {svg: !!n.svg, dataUrl: (n.dataUrl||'').slice(0,32), len: (n.dataUrl||'').length,
                broken: !n.dataUrl}; }""")
    print("[只有 viewBox 的 SVG] ->", info)
    imgs = pg.evaluate("() => [...document.querySelectorAll('.snc-node img.snc-photo')].map(i => i.naturalWidth)")
    print("卡片图片 naturalWidth:", imgs)

    state["mode"] = "broken"
    make_and_wait()
    info2 = pg.evaluate("""() => { var ns=SNC_TEST_API.nodes(); var n=ns[ns.length-1];
        return {svg: !!n.svg, len: (n.dataUrl||'').length}; }""")
    print("[引用了外部资源的 SVG] ->", info2)
    print("errors:", errs)
    pg.screenshot(path=str(ROOT / "mock" / "t_svgbug.png"))
    b.close()

srv.shutdown()
