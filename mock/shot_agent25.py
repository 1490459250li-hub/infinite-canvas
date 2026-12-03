# -*- coding: utf-8 -*-
"""v3.8.25 输入区自检：截图 + 结构断言。

覆盖：默认两行 / ＋ 菜单 / 模型面板 / 长宽比上拉 / 清晰度上拉 /
      点选画布图片出现引用 chip / 文本模型收起第二行。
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
OUT = ROOT / "mock" / "shots25"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8792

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


IMG = "data:image/png;base64," + png_b64(240, 180, (62, 82, 106))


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
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.5)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.25", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["sensenova"]}))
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
        pg.wait_for_timeout(400)

        ids = pg.evaluate("""(T) => [
          SNC_TEST_API.addImage({dataUrl: T, label: "图片 1", prompt: "夜景商业体",
            realSize: "1024x1024", w: 260, h: 195, x: 220, y: 200, paint: false}),
          SNC_TEST_API.addImage({dataUrl: T, label: "图片 2", prompt: "室内方案",
            realSize: "1024x1024", w: 260, h: 195, x: 520, y: 200, paint: false})
        ]""", IMG)
        pg.evaluate("SNC_TEST_API.render()")
        pg.wait_for_timeout(200)

        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncAgentBtn").click()
            pg.wait_for_timeout(450)

        def measure(tag):
            return pg.evaluate("""(tag) => {
              const dock = document.getElementById("sncAgDock");
              const pill = document.getElementById("sncAgPill");
              const row = document.getElementById("sncAgRatioRow");
              const btn = document.getElementById("sncAgModelBtn");
              const sendIdle = document.getElementById("sncAgSend").classList.contains("idle");
              return {tag, dockH: Math.round(dock.getBoundingClientRect().height),
                      pillH: Math.round(pill.getBoundingClientRect().height),
                      rowShown: !row.hidden, model: btn.textContent.trim(), sendIdle,
                      ratio: document.getElementById("sncAgRatioName").textContent,
                      res: document.getElementById("sncAgResName").textContent};
            }""", tag)

        info = [measure("default")]
        pg.screenshot(path=str(OUT / "v25-default.png"))

        pg.locator("#sncGPlus").click()
        pg.wait_for_timeout(260)
        pg.screenshot(path=str(OUT / "v25-plus.png"))
        info.append({"tag": "plus", "open": pg.evaluate(
            "() => !document.getElementById('sncAgPlusPop').hidden")})
        pg.locator('#sncAgPlusPop [data-ag="pick"]').click()
        pg.wait_for_timeout(200)

        pg.locator("#sncAgModelBtn").click()
        pg.wait_for_timeout(260)
        pg.screenshot(path=str(OUT / "v25-model.png"))
        info.append({"tag": "model", "rows": pg.evaluate(
            "() => document.querySelectorAll('#sncAgModelPop .snc-ag-model').length")})
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)
        pg.evaluate("() => { const p = document.getElementById('sncAgModelPop'); if (p) p.hidden = true; }")

        pg.locator("#sncAgRatioBtn").click()
        pg.wait_for_timeout(260)
        pg.screenshot(path=str(OUT / "v25-ratio.png"))
        pg.locator('#sncAgRatioPop [data-r="16:9"]').click()
        pg.wait_for_timeout(200)
        info.append(measure("ratio-16-9"))

        pg.locator("#sncAgResBtn").click()
        pg.wait_for_timeout(260)
        pg.screenshot(path=str(OUT / "v25-res.png"))
        info.append({"tag": "res", "rows": pg.evaluate(
            "() => document.querySelectorAll('#sncAgResPop [data-v]').length")})
        pg.evaluate("() => { const p = document.getElementById('sncAgResPop'); if (p) p.hidden = true; }")

        # 点选画布图片 → 引用 chip
        pg.locator('[data-id="%s"]' % ids[0]).click()
        pg.wait_for_timeout(300)
        info.append({"tag": "picked", "chips": pg.evaluate(
            "() => document.querySelectorAll('#sncGAtts .snc-p-att').length"),
            "pickChip": pg.evaluate(
                "() => document.querySelectorAll('#sncGAtts .snc-p-att.is-pick').length"),
            "badge": pg.evaluate("() => document.getElementById('sncGAttCount').textContent")})
        pg.screenshot(path=str(OUT / "v25-picked.png"))

        # 切文本模型 → 第二行收起
        pg.evaluate("""() => {
          const s = document.getElementById("sncAgModel");
          const g = [...s.querySelectorAll("optgroup")].find(x => /文本/.test(x.label));
          if (g && g.children.length) {
            s.value = g.children[0].value;
            s.dispatchEvent(new Event("change"));
          }
        }""")
        pg.wait_for_timeout(300)
        info.append(measure("text-model"))
        pg.screenshot(path=str(OUT / "v25-text.png"))

        print(json.dumps(info, ensure_ascii=False, indent=2))
        print("PAGE ERRORS:", len(errs))
        for e in errs[:12]:
            print(" ", e)
        b.close()


if __name__ == "__main__":
    main()
