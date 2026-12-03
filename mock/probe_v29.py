# -*- coding: utf-8 -*-
"""v3.8.29 自检：布局修正 + 思考选项按能力灰显。

覆盖：
1. 顶栏在 1440 / 1200 / 1100 / 1000 / 900 / 820 / 760 下，左侧状态区不与右侧按钮区重叠
2. 打开助手，小地图与缩放条都退到助手左侧，不被覆盖
3. 助手「思考」：生图模型 / 自动 → 三档全部 disabled；文本模型 → 可点
4. 局部重绘「细节推理」：Google 图像模型显示，切到 Seedream 隐藏且回落标准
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
PORT = 8801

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
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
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
                                               "key": "sk-demo", "providersReady": ["seedream", "google"]}))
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

        # ---------- 1. 顶栏各宽度不重叠 ----------
        top_rows = []
        for w in (1440, 1200, 1100, 1000, 900, 820, 760):
            pg.set_viewport_size({"width": w, "height": 900})
            pg.wait_for_timeout(280)
            r = pg.evaluate("""() => {
              const b = document.querySelector('.snc-brand').getBoundingClientRect();
              const r = document.querySelector('.snc-top-r').getBoundingClientRect();
              const br = document.querySelector('.snc-brand');
              return {brandRight: Math.round(b.right), topRLeft: Math.round(r.left),
                      topRRight: Math.round(r.right), vw: innerWidth,
                      clipped: br.scrollWidth > br.clientWidth + 1};
            }""")
            r["w"] = w
            r["overlap"] = r["brandRight"] > r["topRLeft"] + 1
            top_rows.append(r)
            if w == 1000:
                pg.screenshot(path=str(OUT / "v29-top-1000.png"))
        out.append({"tag": "top", "rows": top_rows})

        # ---------- 2. 助手 + 小地图 ----------
        pg.set_viewport_size({"width": 1280, "height": 900})
        pg.wait_for_timeout(300)
        if pg.locator("#sncMini").is_hidden():
            pg.locator("#sncMiniBtn").click()
            pg.wait_for_timeout(300)
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncNavAgent").click()
            pg.wait_for_timeout(500)
        lay = pg.evaluate("""() => {
          const mini = document.getElementById('sncMini').getBoundingClientRect();
          const agent = document.getElementById('sncAgent').getBoundingClientRect();
          const zoom = document.querySelector('.snc-zoomer').getBoundingClientRect();
          return {miniRight: Math.round(mini.right), miniLeft: Math.round(mini.left),
                  agentLeft: Math.round(agent.left), agentRight: Math.round(agent.right),
                  zoomRight: Math.round(zoom.right),
                  miniHidden: document.getElementById('sncMini').hidden};
        }""")
        lay["miniClear"] = lay["miniHidden"] or lay["miniLeft"] <= lay["agentLeft"]
        lay["zoomClear"] = lay["zoomRight"] <= lay["agentLeft"]
        out.append(dict(tag="mini", **lay))
        pg.screenshot(path=str(OUT / "v29-mini-agent.png"))

        # ---------- 3. 助手思考灰显 ----------
        def eff_state():
            return pg.evaluate("""() => ({
              off: document.getElementById('sncAgEffSeg').classList.contains('is-off'),
              disabled: Array.from(document.querySelectorAll('#sncAgEffSeg button[data-v]'))
                          .map(b => b.disabled)
            })""")

        def pick_agent_model(v):
            pg.evaluate("""(v) => {
              const s = document.getElementById('sncAgModel');
              s.value = v; s.dispatchEvent(new Event('change'));
            }""", v)
            pg.wait_for_timeout(260)

        pick_agent_model("")
        auto_st = eff_state()
        pick_agent_model("seedream:seedream-5-5")
        img_st = eff_state()
        pick_agent_model("google:gemini-4-hydrogen")
        txt_st = eff_state()
        out.append({"tag": "eff", "auto": auto_st, "img": img_st, "txt": txt_st})

        # ---------- 4. 局部重绘细节推理 ----------
        ids = pg.evaluate("""(T) => [SNC_TEST_API.addImage({dataUrl: T, label: "图片 1",
            prompt: "夜景商业体", realSize: "1024x1024", w: 260, h: 195, x: 220, y: 200,
            paint: false})]""", IMG)
        pg.evaluate("SNC_TEST_API.render()")
        pg.wait_for_timeout(250)
        pg.evaluate("(id) => SNC_TEST_API.select(id)", ids[0])
        pg.wait_for_timeout(250)
        pg.locator('#sncImgBar [data-act="inpaint"]').click()
        pg.wait_for_timeout(600)

        def set_inp_model(v):
            pg.evaluate("""(v) => {
              const s = document.getElementById('sncInpModel');
              s.value = v; s.dispatchEvent(new Event('change'));
            }""", v)
            pg.wait_for_timeout(260)

        set_inp_model("google:nano-banana-2.1")
        g_state = pg.evaluate("""() => ({
          hidden: document.getElementById('sncInpSecThink').hidden,
          think: window.SNC_V26_INPAINT.think
        })""")
        pg.locator('#sncInpSecThink button[data-v="high"]').click()
        pg.wait_for_timeout(150)
        g_deep = pg.evaluate("() => window.SNC_V26_INPAINT.think")
        set_inp_model("seedream:seedream-5-5")
        s_state = pg.evaluate("""() => ({
          hidden: document.getElementById('sncInpSecThink').hidden,
          think: window.SNC_V26_INPAINT.think
        })""")
        out.append({"tag": "inp", "google": g_state, "deep": g_deep, "seedream": s_state})
        pg.screenshot(path=str(OUT / "v29-inpaint-think.png"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)

        # ---------- 判定 ----------
        def find(tag):
            return next((x for x in out if x.get("tag") == tag), {})

        top = find("top")
        checks = [("顶栏各宽度不重叠", all(not r["overlap"] for r in top.get("rows", [])))]
        mini = find("mini")
        checks.append(("小地图不压助手", bool(mini.get("miniClear"))))
        checks.append(("缩放条不压助手", bool(mini.get("zoomClear"))))
        eff = find("eff")
        checks.append(("生图模型思考灰掉", eff.get("img", {}).get("off") is True
                       and all(eff.get("img", {}).get("disabled") or [])))
        checks.append(("自动模式思考灰掉", eff.get("auto", {}).get("off") is True))
        checks.append(("文本模型思考可点", eff.get("txt", {}).get("off") is False
                       and not any(eff.get("txt", {}).get("disabled") or [True])))
        inp = find("inp")
        checks.append(("局部重绘 Google 显示思考", inp.get("google", {}).get("hidden") is False))
        checks.append(("局部重绘可选深度", inp.get("deep") == "high"))
        checks.append(("局部重绘 Seedream 收起", inp.get("seedream", {}).get("hidden") is True
                       and inp.get("seedream", {}).get("think") == "minimal"))

        report = {"out": out, "errs": errs,
                  "checks": [{"name": n, "ok": bool(v)} for n, v in checks]}
        (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2),
                                         encoding="utf-8")
        print(json.dumps(report["checks"], ensure_ascii=False, indent=1))
        print("top:", json.dumps(top.get("rows", []), ensure_ascii=False))
        print("mini:", json.dumps(mini, ensure_ascii=False))
        print("pageerror/console:", errs)
        print("RESULT", "OK" if all(v for _, v in checks) and not errs else "FAIL")
        b.close()


if __name__ == "__main__":
    main()
