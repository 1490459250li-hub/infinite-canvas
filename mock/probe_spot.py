# -*- coding: utf-8 -*-
"""v3.8.25 自检：助手生成的图必须落在空位，不能压住画布上已有的图。

造一张被选中的锚点图，在它右侧/下方铺满占位卡，再走一遍
「发话 → 确认卡 → 执行 → 出图」，最后检查新卡与所有旧卡无矩形相交。
"""
import base64
import functools
import http.server
import json
import pathlib
import socketserver
import struct
import threading
import zlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
PORT = 8793
PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))


def png_b64(w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    blob = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) +
            chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    return base64.b64encode(blob).decode()


IMG = "data:image/png;base64," + png_b64(200, 150, (60, 78, 100))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(PROTO))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    serve()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))

        def api(route):
            url = route.request.url
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/agent/plan" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "model": "mock", "action": {
                                  "tool": "generate", "say": "",
                                  "args": {"prompt": "雨夜街道", "ratio": "16:9", "res": 2048}}},
                                  ensure_ascii=False))
            elif "/api/generate" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "b64": IMG, "format": "png",
                                               "size": "1280x720", "model": "mock",
                                               "latencyMs": 100, "usage": {}}, ensure_ascii=False))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(700)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=1500)
            except Exception:
                pass
        pg.wait_for_timeout(300)

        anchor = pg.evaluate("""(T) => {
          const a = SNC_TEST_API.addImage({dataUrl: T, label: "锚点", w: 260, h: 200,
            x: 300, y: 200, paint: false});
          // 把锚点右侧与下方全部堵死，逼 findSpot 往外找
          const spots = [[594,200],[594,240],[594,480],[300,440],[300,680],
                         [860,200],[860,440],[120,200],[120,440]];
          spots.forEach((s, i) => SNC_TEST_API.addImage({
            dataUrl: T, label: "占位" + (i+1), w: 260, h: 200,
            x: s[0], y: s[1], paint: false}));
          SNC_TEST_API.render();
          return a;
        }""", IMG)
        pg.evaluate("id => SNC_TEST_API.select(id)", anchor)
        pg.wait_for_timeout(200)

        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncAgentBtn").click()
            pg.wait_for_timeout(400)

        pg.locator("#sncAgInput").fill("画一张雨夜街道")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(600)
        pg.locator(".snc-ag-op [data-op-go]").click()
        pg.wait_for_timeout(1800)

        res = pg.evaluate("""() => {
          const ns = SNC_TEST_API.nodes();
          const n = ns[ns.length - 1];
          const ov = [];
          for (let i = 0; i < ns.length - 1; i++) {
            const a = ns[i];
            const ix = Math.min(a.x+a.w, n.x+n.w) - Math.max(a.x, n.x);
            const iy = Math.min(a.y+a.h, n.y+n.h) - Math.max(a.y, n.y);
            if (ix > 0 && iy > 0) ov.push({with: a.label, ix, iy});
          }
          return {new: {label: n.label, x: n.x, y: n.y, w: n.w, h: n.h,
                        status: n.status},
                  count: ns.length, overlaps: ov};
        }""")
        print(json.dumps(res, ensure_ascii=False, indent=2))
        print("ERRORS:", errs[:5] if errs else "none")
        b.close()


if __name__ == "__main__":
    main()
