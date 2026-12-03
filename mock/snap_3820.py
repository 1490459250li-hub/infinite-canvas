"""v3.8.20 自检：记录面板跟随选中、导入尺寸、局部重绘 / 放大的模型选择、预览复制按钮。

静态服务指向 proto/，/api/* 全部打桩，不碰真实密钥、不出图。
"""
import functools
import http.server
import json
import pathlib
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
SHOTS = ROOT / "mock" / "shots20"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8764

PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))

# 1×1 透明 PNG，够 paintGen 显示即可
TINY = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4"
        "nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==")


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
                              body=json.dumps({"ok": True, "version": "3.8.20", "keyPresent": True,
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
        pg.wait_for_timeout(600)

        # ---------- 造两张带版本历史的图 ----------
        ids = pg.evaluate("""() => {
          const T = %s;
          const a = SNC_TEST_API.addImage({dataUrl: T, label: "图A", prompt: "A 的提示词",
            realSize: "1024x1024", paint: false,
            versions: [{kind: "gen", at: Date.now() - 9000, size: "1024x1024", ratio: "1:1",
                        prompt: "A 的第一版", model: "sensenova-u1.5-fast"}]});
          const b = SNC_TEST_API.addImage({dataUrl: T, label: "图B", prompt: "B 的提示词",
            realSize: "2048x1536", paint: false,
            versions: [{kind: "gen", at: Date.now(), size: "2048x1536", ratio: "4:3",
                        prompt: "B 的第一版", model: "sensenova-u1.5-fast", latencyMs: 3200}]});
          const imp = SNC_TEST_API.addImage({dataUrl: T, label: "拖进来的图", prompt: "导入的参考图",
            realSize: "1600x1200", imported: true, paint: false});
          SNC_TEST_API.render();
          return {a, b, imp};
        }""" % json.dumps(TINY))
        print("nodes:", ids)

        # ---------- 5. 记录面板跟随选中 ----------
        pg.evaluate("id => SNC_TEST_API.select(id)", ids["a"])
        pg.wait_for_timeout(200)
        pg.locator('#sncImgBar [data-act="history"]').click()
        pg.wait_for_timeout(300)
        txt_a = pg.locator("#sncHistBd").inner_text()
        print("hist(A) 含 A 第一版:", "A 的第一版" in txt_a)

        pg.evaluate("id => SNC_TEST_API.select(id)", ids["b"])
        pg.wait_for_timeout(300)
        txt_b = pg.locator("#sncHistBd").inner_text()
        print("hist(B) 含 B 第一版:", "B 的第一版" in txt_b,
              "| 仍残留 A:", "A 的第一版" in txt_b)
        pg.locator("#sncHist").screenshot(path=str(SHOTS / "hist-follow.png"))

        # ---------- 6. 导入图记录里的尺寸 ----------
        pg.evaluate("id => SNC_TEST_API.select(id)", ids["imp"])
        pg.wait_for_timeout(300)
        txt_i = pg.locator("#sncHistBd").inner_text()
        print("hist(import) 含导入与尺寸:", "导入" in txt_i, "1600x1200" in txt_i)
        print("hist sub:", pg.locator("#sncHistSub").inner_text())
        pg.locator("#sncHist").screenshot(path=str(SHOTS / "hist-import.png"))
        pg.locator("#sncHistX").click()

        # ---------- 1. 局部重绘的模型下拉 ----------
        pg.evaluate("id => SNC_TEST_API.select(id)", ids["a"])
        pg.wait_for_timeout(200)
        pg.locator('#sncImgBar [data-act="inpaint"]').click()
        pg.wait_for_timeout(500)
        inp = pg.evaluate("""() => {
          const s = document.getElementById('sncInpModel');
          return {exists: !!s, n: s ? s.options.length : 0, value: s ? s.value : '',
                  open: !document.getElementById('sncInp').hidden};
        }""")
        print("inpaint model:", inp)
        pg.locator("#sncInp").screenshot(path=str(SHOTS / "inpaint-model.png"))
        pg.locator("#sncInpX").click()
        pg.wait_for_timeout(200)

        # ---------- 4. 放大的模型下拉 ----------
        pg.evaluate("id => SNC_TEST_API.select(id)", ids["a"])
        pg.wait_for_timeout(200)
        pg.locator('#sncImgBar [data-act="upscale"]').click()
        pg.wait_for_timeout(300)
        up = pg.evaluate("""() => {
          const s = document.getElementById('sncUpModel');
          return {exists: !!s, n: s ? s.options.length : 0, value: s ? s.value : '',
                  menu: !document.getElementById('sncUpMenu').hidden};
        }""")
        print("upscale model:", up)
        pg.screenshot(path=str(SHOTS / "upscale-menu.png"))
        pg.keyboard.press("Escape")

        # ---------- 7. 结构化预览的复制按钮 ----------
        pg.evaluate("id => SNC_TEST_API.select(id)", ids["a"])
        pg.wait_for_timeout(200)
        pg.locator('#sncImgBar [data-act="edit"]').click()
        pg.wait_for_timeout(400)
        pg.locator("#sncComposeInput").fill("黄昏的城市，玻璃幕墙反光")
        pg.locator("#sncStructBtn").click()
        pg.wait_for_timeout(300)
        pg.locator("#sncStructPreviewBtn").click()
        pg.wait_for_timeout(300)
        pv = pg.evaluate("""() => {
          const wrap = document.getElementById('sncStructPv');
          const btn = document.getElementById('sncStructCopy');
          const pre = document.getElementById('sncStructPreview');
          const br = btn ? btn.getBoundingClientRect() : null;
          return {wrapShown: !!(wrap && !wrap.hidden), btnShown: !!(br && br.width > 0 && br.height > 0),
                  chars: pre ? pre.textContent.length : 0};
        }""")
        print("struct preview:", pv)
        pg.locator("#sncStructPanel").screenshot(path=str(SHOTS / "struct-copy.png"))

        # ---------- 记录页的尺寸角标 ----------
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)
        pg.evaluate("""() => {
          const tab = document.querySelector('[data-wb="records"]');
          if(tab) tab.click();
        }""")
        pg.wait_for_timeout(500)
        sizes = pg.evaluate("""() => Array.from(document.querySelectorAll('.snc-rec-size'))
          .map(e => e.textContent)""")
        print("records size badges:", sizes)
        pg.screenshot(path=str(SHOTS / "records-size.png"))

        print("ERRORS:", errs[:6] if errs else "none")
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
