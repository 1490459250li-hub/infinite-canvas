# -*- coding: utf-8 -*-
"""v3.8.26 自检：对话留存 / 停止 / 吸附参考线 / 面板拖宽 / 8K 下线。

覆盖：
1. 左侧栏「助手」按钮开面板，--agw 与 --side 一致（无黑边）
2. 左边缘拖宽到 460，落盘 localStorage，刷新后仍是 460
3. 拖动卡片到 6px 内吸附，命中时参考线可见，松手消失
4. 放大菜单只剩 2K / 4K
5. 规划中发送键变停止，点击中断并给出系统提示
6. 270 条历史恢复 + 上限提示 + 清空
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
OUT = ROOT / "mock" / "shots26"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8796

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
                              body=json.dumps({"ok": True, "version": "3.8.26", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["sensenova"]}))
            elif "/api/agent/plan" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "action": {
                                  "tool": "reply", "args": {"text": "收到"},
                                  "say": ""}}, ensure_ascii=False))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)

        def boot():
            pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
            pg.wait_for_timeout(700)
            if pg.locator("#sncEulaAgree").count():
                try:
                    pg.locator("#sncEulaAgree").click(timeout=1500)
                except Exception:
                    pass
            pg.wait_for_timeout(400)

        boot()

        ids = pg.evaluate("""(T) => [
          SNC_TEST_API.addImage({dataUrl: T, label: "图片 1", prompt: "夜景商业体",
            realSize: "1024x1024", w: 260, h: 195, x: 220, y: 200, paint: false}),
          SNC_TEST_API.addImage({dataUrl: T, label: "图片 2", prompt: "室内方案",
            realSize: "1024x1024", w: 260, h: 195, x: 520, y: 200, paint: false})
        ]""", IMG)
        pg.evaluate("SNC_TEST_API.render()")
        pg.wait_for_timeout(250)

        # ---------- 1. 侧栏「助手」入口 ----------
        # v3.8.24 起冷启动会自动展开助手，所以这里先点一下收起，再点一下用侧栏按钮打开
        before = pg.evaluate(
            "() => document.getElementById('sncAgent').classList.contains('is-on')")
        if not before:
            pg.locator("#sncNavAgent").click()
            pg.wait_for_timeout(500)
        out.append({"tag": "nav", "hasBtn": pg.locator("#sncNavAgent").count(),
                    "autoOpen": before,
                    "open": pg.evaluate(
                        "() => document.getElementById('sncAgent').classList.contains('is-on')")})
        pg.locator("#sncNavAgent").click()
        pg.wait_for_timeout(400)
        out.append({"tag": "navToggle", "closed": pg.evaluate(
            "() => !document.getElementById('sncAgent').classList.contains('is-on')")})
        pg.locator("#sncNavAgent").click()
        pg.wait_for_timeout(500)
        out.append({"tag": "opened", "panel": pg.evaluate(
            "() => document.getElementById('sncAgent').classList.contains('is-on')"),
            "navOn": pg.evaluate(
                "() => document.getElementById('sncNavAgent').classList.contains('is-on')"),
            "agw": pg.evaluate(
                "() => getComputedStyle(document.getElementById('snc')).getPropertyValue('--agw').trim()"),
            "side": pg.evaluate(
                "() => getComputedStyle(document.getElementById('snc')).getPropertyValue('--side').trim()"),
            "w": round(pg.locator("#sncAgent").bounding_box()["width"])})
        pg.screenshot(path=str(OUT / "v26-open.png"))

        # ---------- 2. 拖宽 ----------
        gb = pg.locator("#sncAgGrip").bounding_box()
        gx, gy = gb["x"] + gb["width"] / 2, gb["y"] + 300
        pg.mouse.move(gx, gy)
        pg.mouse.down()
        pg.mouse.move(gx - 40, gy, steps=4)
        pg.mouse.move(gx - 80, gy, steps=4)
        pg.wait_for_timeout(120)
        mid = pg.evaluate("""() => ({
          w: Math.round(document.getElementById('sncAgent').getBoundingClientRect().width),
          agw: getComputedStyle(document.getElementById('snc')).getPropertyValue('--agw').trim(),
          side: getComputedStyle(document.getElementById('snc')).getPropertyValue('--side').trim(),
          stageRight: Math.round(document.getElementById('sncStage').getBoundingClientRect().right),
          panelLeft: Math.round(document.getElementById('sncAgent').getBoundingClientRect().left)
        })""")
        pg.screenshot(path=str(OUT / "v26-width.png"))
        pg.mouse.up()
        pg.wait_for_timeout(150)
        mid["saved"] = pg.evaluate("() => localStorage.getItem('snc.agent.w')")
        out.append(dict(tag="resize", **mid))

        # ---------- 3. 吸附 + 参考线 ----------
        box = pg.locator('[data-id="%s"]' % ids[1]).bounding_box()
        cx, cy = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        k = box["width"] / 260.0          # 卡片 260 世界像素，屏幕宽 / 260 = 缩放
        pg.mouse.move(cx, cy)
        pg.mouse.down()
        pg.mouse.move(cx - 20 * k, cy, steps=3)
        pg.mouse.move(cx - 34 * k, cy, steps=3)   # 520-34=486，距 480 只差 6
        pg.wait_for_timeout(120)
        snap = pg.evaluate("""(id) => {
          const n = SNC_TEST_API.nodes().find(x => x.id === id);
          const g = document.getElementById('sncGuides');
          const v = g.querySelector('i.v');
          return {x: Math.round(n.x), guide: v.style.display, at: v.style.left};
        }""", ids[1])
        pg.screenshot(path=str(OUT / "v26-snap.png"))
        pg.mouse.up()
        pg.wait_for_timeout(150)
        snap["after"] = pg.evaluate(
            "() => document.querySelector('#sncGuides i.v').style.display")
        out.append(dict(tag="snap", **snap))

        # ---------- 4. 放大只剩 2K / 4K ----------
        pg.evaluate("(id) => SNC_TEST_API.select(id)", ids[0])
        pg.wait_for_timeout(300)
        pg.locator('#sncImgBar [data-act="upscale"]').click()
        pg.wait_for_timeout(250)
        out.append({"tag": "upscale", "opts": pg.evaluate(
            "() => Array.from(document.querySelectorAll('#sncUpMenu [data-up]')).map(b => b.dataset.up)")})
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(150)

        # ---------- 5. 停止 ----------
        pg.evaluate("""() => {
          window.__origFetch = window.fetch;
          window.fetch = function(url, opts){
            if(String(url).indexOf('/api/agent/plan') >= 0){
              return new Promise(function(res, rej){
                if(opts && opts.signal){
                  opts.signal.addEventListener('abort', function(){
                    const e = new Error('aborted'); e.name = 'AbortError'; rej(e);
                  });
                }
                window.__pend = {res: res, rej: rej};
              });
            }
            return window.__origFetch.apply(this, arguments);
          };
        }""")
        pg.fill("#sncAgInput", "把这张改成夜景")
        pg.locator("#sncAgSend").click()
        pg.wait_for_timeout(300)
        stop = pg.evaluate("""() => {
          const b = document.getElementById('sncAgSend');
          return {stop: b.classList.contains('is-stop'), label: b.getAttribute('aria-label'),
                  rects: b.querySelectorAll('rect').length};
        }""")
        pg.screenshot(path=str(OUT / "v26-stop.png"))
        pg.locator("#sncAgSend").click()
        pg.wait_for_timeout(350)
        stop["after"] = pg.evaluate("""() => {
          const b = document.getElementById('sncAgSend');
          const sys = Array.from(document.querySelectorAll('#sncAgThread .snc-ag-sysline'))
            .map(e => e.textContent.trim());
          return {stop: b.classList.contains('is-stop'), label: b.getAttribute('aria-label'),
                  sys: sys.slice(-2)};
        }""")
        out.append(dict(tag="stop", **stop))
        pg.evaluate("() => { window.fetch = window.__origFetch; }")

        # ---------- 6. 历史留存 / 上限提示 / 清空 ----------
        msgs = []
        for i in range(270):
            msgs.append({"role": "user" if i % 2 == 0 else "assistant", "content": "第 %d 条" % (i + 1)})
        pg.evaluate("(m) => localStorage.setItem('snc.agent.hist.v1', JSON.stringify({v:1, at:Date.now(), msgs:m}))", msgs)
        boot()
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncNavAgent").click()
        pg.wait_for_timeout(700)
        hist = pg.evaluate("""() => ({
          bubbles: document.querySelectorAll('#sncAgThread .snc-ag-msg').length,
          warn: !!document.querySelector('#sncAgThread .snc-ag-warn'),
          warnText: (document.querySelector('#sncAgThread .snc-ag-warn') || {}).textContent || '',
          width: Math.round(document.getElementById('sncAgent').getBoundingClientRect().width),
          sys: (document.querySelector('#sncAgThread .snc-ag-sysline') || {}).textContent || ''
        })""")
        pg.screenshot(path=str(OUT / "v26-history.png"))
        try:
            pg.locator('#sncAgThread button[data-ag="clearhist"]').click(timeout=4000)
        except Exception as ex:
            hist["clearClick"] = "fail: " + str(ex).split("\n")[0]
        pg.wait_for_timeout(300)
        hist["afterClear"] = pg.evaluate("""() => ({
          bubbles: document.querySelectorAll('#sncAgThread .snc-ag-msg').length,
          stored: JSON.parse(localStorage.getItem('snc.agent.hist.v1') || '{}').msgs.length
        })""")
        out.append(dict(tag="history", **hist))

        # ---------- 7. 300 条上限裁剪 ----------
        msgs300 = [{"role": "user" if i % 2 == 0 else "assistant",
                    "content": "第 %d 条" % (i + 1)} for i in range(300)]
        pg.evaluate("(m) => localStorage.setItem('snc.agent.hist.v1', JSON.stringify({v:1, at:Date.now(), msgs:m}))", msgs300)
        boot()
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncNavAgent").click()
        pg.wait_for_timeout(500)
        pg.fill("#sncAgInput", "再试一句")
        pg.locator("#sncAgSend").click()
        pg.wait_for_timeout(900)
        cap = pg.evaluate("""() => {
          const o = JSON.parse(localStorage.getItem('snc.agent.hist.v1') || '{}');
          const sys = Array.from(document.querySelectorAll('#sncAgThread .snc-ag-sysline'))
            .map(e => e.textContent.trim());
          return {n: (o.msgs || []).length, first: ((o.msgs || [])[0] || {}).content,
                  last: ((o.msgs || [])[o.msgs.length - 1] || {}).content,
                  trimNote: sys.filter(t => t.indexOf('上限') >= 0).slice(-1)};
        }""")
        out.append(dict(tag="cap", **cap))

        b.close()

    res = {"items": out, "errors": errs[:8]}
    (OUT / "report.json").write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
