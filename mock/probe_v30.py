# -*- coding: utf-8 -*-
"""v3.8.30 自检：提示词资产已搬到服务端。

覆盖：
1. /api/prompt-pack.js 正常下发，window.SNC_PACK 里有 15 组控件与 21 条内置技能
2. 左侧栏「技能」计数 = 21（说明 BUILTIN_SKILLS 来自服务端，而不是页面里的字面量）
3. 参数面板能渲染出控件分组（SNC_ARCO.CONTROLS 可用）
4. 技能弹窗能列出 21 条，点「夜景转换」能把完整提示词灌进工作台
5. 静态 canvas.html 中搜不到提示词正文（防回退）
6. 全程 pageerror 0
"""
import functools
import http.server
import json
import pathlib
import socketserver
import sys
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
OUT = ROOT / "mock" / "shots30"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8830

sys.path.insert(0, str(PROTO))
import server as backend  # noqa: E402

PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))
PACK_JSON = backend.prompt_pack_json().encode("utf-8")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path.split("?")[0] == "/api/prompt-pack":
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(PACK_JSON)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(PACK_JSON)
            return
        super().do_GET()


def serve():
    handler = functools.partial(Quiet, directory=str(PROTO))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def main():
    srv = serve()
    errs, checks = [], []

    def ok(name, cond, detail=""):
        checks.append({"name": name, "ok": bool(cond), "detail": detail})

    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            if "/api/prompt-pack" in url:
                route.fulfill(status=200, content_type="application/json; charset=utf-8",
                              body=PACK_JSON.decode("utf-8"))
            elif "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.30", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["seedream", "google"]}))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)

        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(900)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=1500)
            except Exception:
                pass
        pg.wait_for_timeout(500)

        pack = pg.evaluate("""() => ({
          has: !!window.SNC_ARCO,
          groups: Object.keys((window.SNC_ARCO&&window.SNC_ARCO.CONTROLS)||{}).length,
          navSkill: (document.getElementById('sncNavSkill')||{}).textContent,
          enhance: !!window.SNC_ENHANCE_PROMPT
        })""")
        ok("提示词包已生效", pack["has"])
        ok("15 组控件字典", pack["groups"] == 15, str(pack["groups"]))
        ok("侧栏技能计数=21", str(pack["navSkill"]).strip() == "21", str(pack["navSkill"]))

        # 先造一张卡并打开编辑面板（参数按钮在面板里）
        pg.evaluate("""() => {
          SNC_TEST_API.addImage({dataUrl:'data:image/png;base64,iVBORw0KGgo=', label:'探针', paint:false});
          SNC_TEST_API.render();
          const n = SNC_TEST_API.nodes()[0];
          SNC_TEST_API.select(n.id);
        }""")
        pg.wait_for_timeout(500)
        if pg.locator('[data-act="edit"]').count():
            pg.locator('[data-act="edit"]').click()
            pg.wait_for_timeout(500)
        else:
            ok("工具条有编辑按钮", False, "missing [data-act=edit]")

        # 参数面板
        pg.locator("#sncStructBtn").click()
        pg.wait_for_timeout(400)
        grid = pg.evaluate("""() => ({
          shown: !document.getElementById('sncStructPanel').hidden,
          heads: document.querySelectorAll('#sncStructGrid > *').length
        })""")
        ok("参数面板打开", grid["shown"])
        ok("控件分组已渲染", grid["heads"] >= 15, str(grid["heads"]))
        pg.locator("#sncStructX").click()
        pg.wait_for_timeout(150)
        if pg.locator("#sncComposeX").count():
            pg.locator("#sncComposeX").click()
            pg.wait_for_timeout(250)

        # 技能弹窗：同一张卡，选中后点工具条「技能」
        if pg.locator('[data-act="skill"]').count():
            pg.locator('[data-act="skill"]').click()
            pg.wait_for_timeout(500)
            general = pg.locator(".snc-skp-tile").count()
            pg.locator('#sncSkpTabs [data-g="pro"]').click()
            pg.wait_for_timeout(300)
            pro = pg.locator(".snc-skp-tile").count()
            ok("技能弹窗 14 + 7 = 21", general + pro == 21, "%d + %d" % (general, pro))
            pg.locator('#sncSkpTabs [data-g="general"]').click()
            pg.wait_for_timeout(300)
            if general:
                pg.locator(".snc-skp-tile").first.click()
                pg.wait_for_timeout(600)
                val = pg.evaluate("""() => {
                  const t = document.getElementById('sncSkWinText');
                  return t ? t.value : '';
                }""")
                ok("技能提示词灌入工作台", len(val) > 80, val[:36])
                pg.screenshot(path=str(OUT / "v30-skill.png"))
        else:
            ok("工具条有技能按钮", False, "missing [data-act=skill]")

        # 静态页不应再含提示词正文
        html = (PROTO / "canvas.html").read_text(encoding="utf-8")
        ok("静态页无夜景提示词", "把整体画面转换为夜景效果" not in html)
        ok("静态页无鸟瞰提示词", "35° 俯视鸟瞰" not in html)

        ok("无页面错误", not [e for e in errs if e.startswith("pageerror")],
           "; ".join(e for e in errs if e.startswith("pageerror"))[:200])
        b.close()

    srv.shutdown()
    passed = sum(1 for c in checks if c["ok"])
    report = {"passed": passed, "total": len(checks), "checks": checks, "errors": errs}
    (OUT / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1), encoding="utf-8")
    for c in checks:
        print(("PASS " if c["ok"] else "FAIL ") + c["name"] + ("  " + c["detail"] if c["detail"] else ""))
    print("RESULT", passed, "/", len(checks))
    return 0 if passed == len(checks) else 1


if __name__ == "__main__":
    raise SystemExit(main())
