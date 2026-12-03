"""v3.8.22 自检：标记改为 B「静态金框」——无动画、1px 内金线 + 极淡外晕 + 小金书签。
   验证：伪元素样式、无 animation、选中与标记共存、远景观感。"""
import base64
import functools
import http.server
import json
import pathlib
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
SHOTS = ROOT / "mock" / "shots22"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8766

PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))


def svg(c1, c2):
    s = ('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384">'
         '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
         '<stop offset="0" stop-color="%s"/><stop offset="1" stop-color="%s"/>'
         '</linearGradient></defs><rect width="512" height="384" fill="url(#g)"/>'
         '<circle cx="256" cy="180" r="92" fill="#c9a86a" opacity=".45"/>'
         '<rect x="40" y="300" width="432" height="10" rx="5" fill="#8fa3b8" opacity=".3"/></svg>'
         % (c1, c2))
    return "data:image/svg+xml;base64," + base64.b64encode(s.encode()).decode()


A = svg("#2a3a4d", "#0c1015")
B = svg("#3a2a2d", "#12100c")
C = svg("#22333a", "#0a1214")
D = svg("#33302a", "#100e0c")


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
    srv = serve()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.4)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.22", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["sensenova"]}))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(800)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=2000)
            except Exception:
                pass
        pg.wait_for_timeout(500)

        ids = pg.evaluate("""(T) => {
          const mk = (o) => SNC_TEST_API.addImage(o);
          const a = mk({dataUrl: T[0], label: "金框A", prompt: "A", realSize: "1024x1024",
                        w: 250, h: 188, x: 120, y: 170, paint: false});
          const bb = mk({dataUrl: T[1], label: "金框B", prompt: "B", realSize: "1024x1024",
                        w: 250, h: 188, x: 410, y: 170, paint: false});
          const c = mk({dataUrl: T[2], label: "金框C", prompt: "C", realSize: "1024x1024",
                        w: 250, h: 188, x: 700, y: 170, paint: false});
          const d = mk({dataUrl: T[3], label: "金框D", prompt: "D", realSize: "1024x1024",
                        w: 250, h: 188, x: 990, y: 170, paint: false});
          SNC_TEST_API.render();
          return [a, bb, c, d];
        }""", [A, B, C, D])
        pg.wait_for_timeout(400)

        # 标记 A、C（交错，便于比较）
        for i in (0, 2):
            pg.evaluate("id => SNC_TEST_API.select(id)", ids[i])
            pg.wait_for_timeout(120)
            pg.locator('#sncImgBar [data-act="mark"]').click()
            pg.wait_for_timeout(200)
        pg.evaluate("""() => SNC_TEST_API.select("")""")
        pg.wait_for_timeout(400)

        st = pg.evaluate("""() => {
          const n = SNC_TEST_API.nodes().find(x => x.label === "金框A");
          const el = document.querySelector('[data-id="' + n.id + '"]');
          const a = getComputedStyle(el, "::after");
          const b = getComputedStyle(el, "::before");
          return {marked: !!n.marked,
                  afterShadow: a.boxShadow, afterAnim: a.animationName,
                  afterContent: a.content, afterDisplay: a.display,
                  beforeBg: b.backgroundImage, beforeW: b.width,
                  nodeAnim: getComputedStyle(el).animationName};
        }""")
        print("B style:", json.dumps(st, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "b-unsel.png"))

        # 选中 A：橙环 + 金线应共存
        pg.evaluate("id => SNC_TEST_API.select(id)", ids[0])
        pg.wait_for_timeout(350)
        sel = pg.evaluate("""() => {
          const n = SNC_TEST_API.nodes().find(x => x.label === "金框A");
          const el = document.querySelector('[data-id="' + n.id + '"]');
          const cs = getComputedStyle(el);
          const a = getComputedStyle(el, "::after");
          return {selShadow: cs.boxShadow, gold: a.boxShadow};
        }""")
        print("sel+mark:", json.dumps(sel, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "b-sel.png"))

        # 远景：缩到约 45% 看是否既看得见又不刺眼
        pg.evaluate("""() => SNC_TEST_API.select("")""")
        pg.wait_for_timeout(200)
        for _ in range(5):
            pg.locator("#sncZoomOut").click()
            pg.wait_for_timeout(90)
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "b-far.png"))

        print("ERRORS:", errs[:5] if errs else "none")
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
