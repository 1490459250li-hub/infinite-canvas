# -*- coding: utf-8 -*-
"""v3.8.29 自检：助手面板移除背景控件，改由对话驱动。

覆盖：
1. 助手面板 / ＋ 菜单里不再有背景控件（#sncGBg / #sncAgBgWrap / #sncAgBgRow 全部为 0）
2. 对话说「透明底」→ 操作卡显示「透明底」→ 执行时 /api/generate 带 background=transparent
3. 对话说「白底」→ background=opaque
4. 当前模型不支持原生 RGBA（seedream-5-flash）→ 卡片回落「自动」，请求体不带 background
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
OUT = ROOT / "mock" / "shots29"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8799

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
    out = []
    seen_gen = []          # 每次 /api/generate 的请求体

    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.5)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        plan_bg = {"v": "transparent"}

        def api(route):
            url = route.request.url
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.29", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["seedream"]}))
            elif "/api/agent/plan" in url:
                body = {"ok": True, "action": {
                    "tool": "generate", "say": "好，按这个生成。",
                    "args": {"prompt": "夜色商业建筑，玻璃幕墙，冷蓝灯光",
                             "ratio": "auto", "res": 2048,
                             "background": plan_bg["v"]}}}
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(body, ensure_ascii=False))
            elif "/api/generate" in url:
                try:
                    seen_gen.append(route.request.post_data_json or {})
                except Exception:
                    seen_gen.append({})
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "b64": png_b64(64, 64, (30, 40, 60)),
                                               "format": "png", "size": "1024x1024",
                                               "model": "seedream-5-5"}))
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

        # 打开助手
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncNavAgent").click()
            pg.wait_for_timeout(500)

        # ---------- 1. 背景控件已移除 ----------
        cnt = pg.evaluate("""() => ({
          g: document.querySelectorAll('#sncGBg').length,
          wrap: document.querySelectorAll('#sncAgBgWrap').length,
          row: document.querySelectorAll('#sncAgBgRow').length,
          menuBg: Array.from(document.querySelectorAll('#sncAgPlusPop .snc-ag-row'))
                    .filter(x => x.textContent.indexOf('背景') >= 0).length
        })""")
        out.append(dict(tag="noControl", **cnt))

        def pick_model(val):
            pg.evaluate("""(v) => {
              const s = document.getElementById('sncAgModel');
              s.value = v;
              s.dispatchEvent(new Event('change'));
            }""", val)
            pg.wait_for_timeout(300)

        def send(text):
            pg.locator("#sncAgInput").fill(text)
            pg.locator("#sncAgInput").press("Enter")
            pg.wait_for_timeout(700)

        def last_card():
            return pg.evaluate("""() => {
              const c = document.querySelector('#sncAgThread .snc-ag-op:last-child');
              if(!c) return null;
              return {meta: c.querySelector('.snc-ag-op-meta').textContent,
                      hasGo: !!c.querySelector('[data-op-go]')};
            }""")

        # ---------- 2. 支持 RGBA 的模型：透明底 ----------
        pick_model("seedream:seedream-5-5")
        plan_bg["v"] = "transparent"
        seen_gen.clear()
        send("画一张透明底的商业建筑")
        card = last_card()
        out.append(dict(tag="transparentCard", card=card))
        pg.locator("#sncAgThread .snc-ag-op:last-child [data-op-go]").click()
        pg.wait_for_timeout(900)
        out.append(dict(tag="transparentReq", body=(seen_gen[-1] if seen_gen else None)))
        pg.screenshot(path=str(OUT / "v29-transparent.png"))

        # ---------- 3. 不透明 ----------
        plan_bg["v"] = "opaque"
        seen_gen.clear()
        send("再画一张白底的")
        card = last_card()
        out.append(dict(tag="opaqueCard", card=card))
        pg.locator("#sncAgThread .snc-ag-op:last-child [data-op-go]").click()
        pg.wait_for_timeout(900)
        out.append(dict(tag="opaqueReq", body=(seen_gen[-1] if seen_gen else None)))

        # ---------- 4. 不支持 RGBA 的模型：回落自动 ----------
        pick_model("seedream:seedream-5-flash")
        plan_bg["v"] = "transparent"
        seen_gen.clear()
        send("画一张透明底的建筑")
        card = last_card()
        pg.locator("#sncAgThread .snc-ag-op:last-child [data-op-go]").click()
        pg.wait_for_timeout(900)
        out.append(dict(tag="noRgba", card=card,
                        body=(seen_gen[-1] if seen_gen else None)))

        # ---------- 判定 ----------
        def find(tag):
            return next((x for x in out if x.get("tag") == tag), {})

        checks = []
        c0 = find("noControl")
        checks.append(("控件已移除", c0.get("g") == 0 and c0.get("wrap") == 0
                       and c0.get("row") == 0 and c0.get("menuBg") == 0))
        c1 = find("transparentCard")
        checks.append(("透明底卡片标注", bool(c1.get("card")) and "透明底" in (c1["card"].get("meta") or "")))
        c1r = find("transparentReq").get("body") or {}
        checks.append(("透明底请求体", c1r.get("background") == "transparent"))
        c2 = find("opaqueCard")
        checks.append(("不透明卡片标注", bool(c2.get("card")) and "不透明" in (c2["card"].get("meta") or "")))
        c2r = find("opaqueReq").get("body") or {}
        checks.append(("不透明请求体", c2r.get("background") == "opaque"))
        c3 = find("noRgba")
        c3r = c3.get("body") or {}
        checks.append(("不支持时卡片回落", "透明底" not in ((c3.get("card") or {}).get("meta") or "")))
        checks.append(("不支持时请求体无背景", "background" not in c3r))

        report = {"out": out, "errs": errs,
                  "checks": [{"name": n, "ok": bool(v)} for n, v in checks]}
        (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2),
                                         encoding="utf-8")
        print(json.dumps(report["checks"], ensure_ascii=False, indent=1))
        print("pageerror/console:", errs)
        print("RESULT", "OK" if all(v for _, v in checks) and not errs else "FAIL")
        b.close()


if __name__ == "__main__":
    main()
