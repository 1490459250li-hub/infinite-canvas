"""v3.8.21 自检：图片标记 / 取消标记 / 光效 / 记录筛选 / 导出菜单。"""
import functools
import http.server
import json
import pathlib
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
SHOTS = ROOT / "mock" / "shots21"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8765

PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))
import base64
_SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384">'
        '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
        '<stop offset="0" stop-color="#2a3a4d"/><stop offset="1" stop-color="#0c1015"/>'
        '</linearGradient></defs><rect width="512" height="384" fill="url(#g)"/>'
        '<circle cx="256" cy="180" r="92" fill="#c9a86a" opacity=".5"/>'
        '<rect x="40" y="300" width="432" height="10" rx="5" fill="#8fa3b8" opacity=".35"/></svg>')
TINY = "data:image/svg+xml;base64," + base64.b64encode(_SVG.encode()).decode()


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
                              body=json.dumps({"ok": True, "version": "3.8.21", "keyPresent": True,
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

        ids = pg.evaluate("""() => {
          const T = %s;
          const a = SNC_TEST_API.addImage({dataUrl: T, label: "标记测试A", prompt: "A",
            realSize: "1024x1024", w: 260, h: 200, x: 120, y: 140, paint: false});
          const b = SNC_TEST_API.addImage({dataUrl: T, label: "标记测试B", prompt: "B",
            realSize: "1024x1024", w: 260, h: 200, x: 460, y: 140, paint: false});
          SNC_TEST_API.render();
          return {a, b};
        }""" % json.dumps(TINY))

        # 单选标记
        pg.evaluate("id => SNC_TEST_API.select(id)", ids["a"])
        pg.wait_for_timeout(200)
        bar = pg.evaluate("""() => {
          const b = document.querySelector('#sncImgBar [data-act="mark"]');
          return {exists: !!b, w: b ? Math.round(b.getBoundingClientRect().width) : 0};
        }""")
        print("mark button:", bar)
        pg.locator('#sncImgBar [data-act="mark"]').click()
        pg.wait_for_timeout(300)
        st = pg.evaluate("""() => {
          const n = SNC_TEST_API.nodes().find(x => x.label === "标记测试A");
          const el = document.querySelector('[data-id="' + n.id + '"]');
          const cs = el ? getComputedStyle(el) : null;
          return {marked: !!n.marked, cls: el ? el.className : "",
                  shadow: cs ? cs.boxShadow.slice(0, 90) : "",
                  anim: cs ? cs.animationName : ""};
        }""")
        print("after mark:", st)
        # 取消选中再看一次：未选中时应该只有金光，没有橙框
        pg.evaluate("""() => { const n = SNC_TEST_API.nodes().find(x => x.label === "标记测试A");
          SNC_TEST_API.select(""); }""")
        pg.wait_for_timeout(400)
        pg.screenshot(path=str(SHOTS / "marked-unsel.png"))
        pg.evaluate("""() => { const n = SNC_TEST_API.nodes().find(x => x.label === "标记测试A");
          SNC_TEST_API.select(n.id); }""")
        pg.wait_for_timeout(300)
        pg.screenshot(path=str(SHOTS / "marked.png"))

        # 记录筛选（标记状态下应筛出 1 张）
        pg.evaluate("""() => document.querySelector('[data-wb="records"]').click()""")
        pg.wait_for_timeout(500)
        pg.evaluate("""() => document.querySelector('[data-rk="marked"]').click()""")
        pg.wait_for_timeout(400)
        rec = pg.evaluate("""() => ({
          cards: document.querySelectorAll('.snc-rec').length,
          stars: document.querySelectorAll('.snc-rec-mark').length,
          empty: (document.querySelector('.snc-wb-empty') || {}).textContent || ""
        })""")
        print("records marked filter (1 expected):", rec)
        pg.screenshot(path=str(SHOTS / "records-marked.png"))
        pg.evaluate("""() => { const c = document.getElementById('sncWbClose'); if(c) c.click(); }""")
        pg.wait_for_timeout(350)

        # M 键切换（再按一次应取消）
        pg.evaluate("""() => {
          const a = SNC_TEST_API.nodes().find(x => x.label === "标记测试A");
          SNC_TEST_API.select(a.id);
        }""")
        pg.wait_for_timeout(200)
        pg.locator("#sncStage").click(position={"x": 900, "y": 700})
        pg.wait_for_timeout(150)
        pg.evaluate("""() => {
          const a = SNC_TEST_API.nodes().find(x => x.label === "标记测试A");
          SNC_TEST_API.select(a.id);
        }""")
        pg.wait_for_timeout(150)
        pg.keyboard.press("m")
        pg.wait_for_timeout(200)
        st2 = pg.evaluate("""() => {
          const n = SNC_TEST_API.nodes().find(x => x.label === "标记测试A");
          return {marked: !!n.marked};
        }""")
        print("after M toggle:", st2)

        # 右键菜单
        pg.evaluate("""() => {
          const n = SNC_TEST_API.nodes().find(x => x.label === "标记测试B");
          SNC_TEST_API.select(n.id);
          const el = document.querySelector('[data-id="' + n.id + '"]');
          const r = el.getBoundingClientRect();
          el.dispatchEvent(new MouseEvent("contextmenu", {bubbles: true, clientX: r.left + 40,
            clientY: r.top + 40}));
        }""")
        pg.wait_for_timeout(300)
        menu = pg.evaluate("""() => ({
          open: !document.getElementById('sncIMenu').hidden,
          text: document.querySelector('#sncIMenu [data-im="mark"]').textContent,
          items: Array.from(document.querySelectorAll('#sncIMenu [data-im]')).map(b => b.textContent)
        })""")
        print("context menu:", menu)
        pg.screenshot(path=str(SHOTS / "ctx-menu.png"))
        pg.evaluate("""() => document.querySelector('#sncIMenu [data-im="mark"]').click()""")
        pg.wait_for_timeout(300)
        print("B marked by menu:", pg.evaluate("""() => {
          const n = SNC_TEST_API.nodes().find(x => x.label === "标记测试B");
          return {marked: !!n.marked, menuClosed: document.getElementById('sncIMenu').hidden};
        }"""))

        # 导出菜单（先确认工作台已关）
        pg.wait_for_timeout(200)
        pg.locator("#sncExportOpen").click()
        pg.wait_for_timeout(200)
        exp = pg.evaluate("""() => Array.from(document.querySelectorAll('#sncExportMenu [data-exp]'))
          .map(b => b.textContent.trim())""")
        print("export items:", exp)

        print("ERRORS:", errs[:5] if errs else "none")
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
