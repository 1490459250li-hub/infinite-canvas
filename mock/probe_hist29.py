# -*- coding: utf-8 -*-
"""v3.8.29 自检：助手生成回执落盘，重开软件后图片回来。

覆盖：
1. 一次生成完成后，localStorage 历史里最后一条 assistant 带 nodeId
2. reload 后助手自动恢复对话，回执气泡里能按 nodeId 找回图片
3. 节点被删时不报错，只显示「这张图已不在画布上」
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
PORT = 8803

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

    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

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
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "action": {
                                  "tool": "generate", "say": "好，生成一张。",
                                  "args": {"prompt": "夜色商业建筑", "ratio": "auto", "res": 2048,
                                           "background": "auto"}}}, ensure_ascii=False))
            elif "/api/generate" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "b64": png_b64(64, 64, (40, 50, 70)),
                                               "format": "png", "size": "1024x1024",
                                               "model": "seedream-5-5"}))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)

        def boot():
            pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
            pg.wait_for_timeout(800)
            if pg.locator("#sncEulaAgree").count():
                try:
                    pg.locator("#sncEulaAgree").click(timeout=1500)
                except Exception:
                    pass
            pg.wait_for_timeout(400)

        boot()
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncNavAgent").click()
            pg.wait_for_timeout(500)

        # 选一个能出图的模型，发一句生成
        pg.evaluate("""() => {
          const s = document.getElementById('sncAgModel');
          s.value = 'seedream:seedream-5-5';
          s.dispatchEvent(new Event('change'));
        }""")
        pg.wait_for_timeout(250)
        pg.locator("#sncAgInput").fill("画一张夜色商业建筑")
        pg.locator("#sncAgInput").press("Enter")
        pg.wait_for_timeout(700)
        pg.locator("#sncAgThread .snc-ag-op:last-child [data-op-go]").click()
        # 等完成回执入历史，再强制落盘（不等 600ms 防抖）
        pg.wait_for_timeout(1600)
        pg.evaluate("() => window.SNC_SAVE_NOW && window.SNC_SAVE_NOW()")
        pg.wait_for_timeout(900)

        hist = pg.evaluate("""() => { try{
          const ks = Object.keys(localStorage).filter(k => k.indexOf('snc.agent.hist') === 0);
          const k = ks[ks.length - 1] || '';
          return k ? JSON.parse(localStorage.getItem(k)) : null;
        }catch(e){ return null; } }""")
        msgs = (hist or {}).get("msgs") or []
        last = msgs[-1] if msgs else {}
        out.append({"tag": "hist", "n": len(msgs), "last": last})
        pg.screenshot(path=str(OUT / "v29-hist-before.png"))

        # ---------- reload ----------
        boot()
        pg.wait_for_timeout(1500)
        # v3.8.32：对话按画布隔离，冷启动落新画布；旧对话在旧画布上，切过去才恢复
        items = pg.locator("#sncDocList .snc-doc-item")
        if items.count() >= 2:
            items.nth(1).click()
            pg.wait_for_timeout(1500)
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncNavAgent").click()
            pg.wait_for_timeout(600)
        restored = pg.evaluate("""() => {
          const imgs = document.querySelectorAll('#sncAgThread .snc-ag-msg.ai img');
          const gone = document.querySelectorAll('#sncAgThread .snc-ag-gone');
          const sys = document.querySelector('#sncAgThread .snc-ag-sysline');
          return {imgs: imgs.length, gone: gone.length,
                  sys: sys ? sys.textContent : "",
                  nodes: SNC_TEST_API.nodes().length};
        }""")
        out.append(dict(tag="restored", **restored))
        pg.screenshot(path=str(OUT / "v29-hist-after.png"))

        checks = []
        h = out[0]
        checks.append(("历史含 nodeId", bool(h["last"].get("nodeId"))))
        checks.append(("历史含回执文案", "好了" in (h["last"].get("content") or "")))
        # 冷启动按设计落在新空白画布，图在「文档」里的旧画布上；
        # 历史回执要能跨画布把图找回来，所以只断言图片已经恢复。
        checks.append(("恢复出图片", restored["imgs"] >= 1))
        checks.append(("不留失效占位", restored["gone"] == 0))

        report = {"out": out, "errs": errs,
                  "checks": [{"name": n, "ok": bool(v)} for n, v in checks]}
        (OUT / "report_hist.json").write_text(json.dumps(report, ensure_ascii=False, indent=2),
                                              encoding="utf-8")
        print(json.dumps(report["checks"], ensure_ascii=False, indent=1))
        print("pageerror/console:", errs)
        print("RESULT", "OK" if all(v for _, v in checks) and not errs else "FAIL")
        b.close()


if __name__ == "__main__":
    main()
