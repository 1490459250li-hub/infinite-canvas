# -*- coding: utf-8 -*-
"""v3.8.28 自检：对外成品一律不超过 4K。

1. exportLimits() 返回 4096 / 4096²
2. 4 万高、3 万宽、2 万见方的极端画布，导出成品单边都不超 4096
3. 普通画布仍是 2 倍超采样，未被误降
"""
import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading

if hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
PORT = 8803

PASS = 0
FAIL = 0


def check(name, ok, detail=""):
    global PASS, FAIL
    if ok:
        PASS += 1
        print("  PASS  " + name)
    else:
        FAIL += 1
        print("  FAIL  " + name + "   -> " + repr(detail))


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
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="msedge")
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        ctx.add_init_script(
            "try{localStorage.setItem('snc.eula.v1','1');"
            "localStorage.setItem('snc.theme.v2','dark')}catch(e){}"
        )
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append(str(e)))

        def api(route):
            route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html?sncseed=1" % PORT, wait_until="load")
        pg.wait_for_selector(".snc-node", timeout=20000)
        pg.wait_for_timeout(700)

        lim = pg.evaluate("() => window.SNC_TEST_API.exportLimits()")
        check("上限常量 = 4096", lim.get("side") == 4096, lim)
        check("面积上限 = 4096²", abs(lim.get("area", 0) - 4096 * 4096) < 1, lim)

        tall = pg.evaluate("""async () => {
          const cv = await window.SNC_TEST_API.compose([
            {id:'t1', type:'gen', x:0, y:0, w:400, h:40000, dataUrl:''}
          ], {pad:56});
          return {w: cv.width, h: cv.height, scale: cv._scale, clamped: cv._clamped};
        }""")
        check("4 万高：单边 ≤4096", tall["h"] <= 4096 and tall["w"] <= 4096, tall)
        check("4 万高：主动降 scale", tall["clamped"] is True, tall)

        wide = pg.evaluate("""async () => {
          const cv = await window.SNC_TEST_API.compose([
            {id:'w1', type:'gen', x:0, y:0, w:300, h:300, dataUrl:''},
            {id:'w2', type:'gen', x:30000, y:0, w:300, h:300, dataUrl:''}
          ], {pad:56});
          return {w: cv.width, h: cv.height, scale: cv._scale};
        }""")
        check("3 万宽：单边 ≤4096", wide["w"] <= 4096, wide)
        check("3 万宽：贴着 4K 上限（>3800）", wide["w"] > 3800, wide["w"])

        huge = pg.evaluate("""async () => {
          const cv = await window.SNC_TEST_API.compose([
            {id:'h1', type:'gen', x:0, y:0, w:20000, h:20000, dataUrl:''}
          ], {pad:56});
          return {w: cv.width, h: cv.height, area: cv.width * cv.height};
        }""")
        check("2 万见方：单边 ≤4096", huge["w"] <= 4096 and huge["h"] <= 4096, huge)
        check("2 万见方：面积 ≤4096²×1.05", huge["area"] <= 4096 * 4096 * 1.05, huge["area"])

        normal = pg.evaluate("""async () => {
          const cv = await window.SNC_TEST_API.compose([
            {id:'n1', type:'gen', x:0, y:0, w:400, h:300, dataUrl:''},
            {id:'n2', type:'gen', x:520, y:0, w:400, h:300, dataUrl:''}
          ], {pad:56});
          return {w: cv.width, h: cv.height, scale: cv._scale, clamped: cv._clamped};
        }""")
        check("普通画布仍 2 倍超采样", abs(normal["scale"] - 2) < 1e-6, normal)
        check("普通画布输出 1952", normal["w"] == 1952, normal["w"])

        b.close()

    print()
    print("PASS=%d FAIL=%d" % (PASS, FAIL))
    if errs:
        print("页面错误 %d 条：%s" % (len(errs), errs[:4]))
    return 0 if FAIL == 0 and not errs else 1


if __name__ == "__main__":
    sys.exit(main())
