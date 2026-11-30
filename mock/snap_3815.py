"""v3.8.15 自检：设置里的模型检测、细节推理开关、记录里的用量行。

启动一个静态服务指向 proto/，/api/* 用本地 JSON 打桩（不碰真实密钥、不出图）。
"""
import functools
import http.server
import json
import os
import pathlib
import socketserver
import threading

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
SHOTS = ROOT / "mock" / "shots15"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8763


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(PROTO))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))
CHECK = json.loads((ROOT / "mock" / "check_mock.json").read_text(encoding="utf-8"))

TINY = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4"
        "nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==")


def main():
    srv = serve()
    errs, seen = [], {}
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.4)
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            if "/api/" in url:
                print("REQ", route.request.method, url.split("/api/")[-1][:40])
            if "/api/providers" in url and "key" not in url and "model" not in url and "route" not in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/models/check" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(CHECK, ensure_ascii=False))
            elif "/api/generate" in url:
                try:
                    seen["body"] = json.loads(route.request.post_data or "{}")
                except Exception:
                    seen["body"] = {}
                route.fulfill(status=200, content_type="application/json",
                              body='{"ok":false,"error":"self-check skip"}')
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.15", "keyPresent": True,
                                               "key": "sk-demo",
                                               "providers": [{"id": "google", "label": "Google"},
                                                             {"id": "openai", "label": "OpenAI"},
                                                             {"id": "qwen", "label": "Qwen"}],
                                               "providersReady": ["google", "openai", "qwen"]}))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(700)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=2000)
            except Exception:
                pass
        pg.wait_for_timeout(500)

        # 1) 细节推理：切到 Google 2.1 应出现下拉
        pg.evaluate("""() => {
          var s = document.getElementById('sncGModel');
          s.value = 'google:nano-banana-2.1';
          s.dispatchEvent(new Event('change', {bubbles:true}));
        }""")
        pg.wait_for_timeout(250)
        think_hidden = pg.evaluate("document.getElementById('sncGThinkWrap').hidden")
        pg.locator("#sncGThinkWrap").screenshot(path=str(SHOTS / "think-switch.png"))
        pg.evaluate("document.getElementById('sncGThinkWrap').closest('.snc-p,.snc-panel,.snc-bar') && 0")
        pg.locator("#sncGThinkWrap").evaluate("el => el.parentElement.parentElement")
        try:
            pg.locator("#sncGThinkWrap").locator("xpath=../..").screenshot(path=str(SHOTS / "bottom-bar.png"))
        except Exception as exc:
            errs.append("bottom-bar shot: %s" % exc)

        # 2) 设置 → 大模型调用 → 模型检测
        pg.locator("#sncMode").click()
        pg.wait_for_timeout(400)
        pg.locator('#sncSetTabs button[data-pane="model"], button[data-pane="model"]').first.click()
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(SHOTS / "settings-model.png"))
        pg.locator("#sncCheckBtn").click()
        pg.wait_for_timeout(600)
        pg.locator("#sncCheckBox").screenshot(path=str(SHOTS / "model-check.png"))
        pg.locator("#sncCheckBox").scroll_into_view_if_needed()
        pg.wait_for_timeout(250)
        pg.screenshot(path=str(SHOTS / "settings-check-scrolled.png"))

        # 2.5) 细节推理是否真的进了请求体
        pg.evaluate("""() => {
          var s = document.getElementById('sncGModel');
          s.value = 'google:nano-banana-2.1';
          s.dispatchEvent(new Event('change', {bubbles:true}));
          var t = document.getElementById('sncGThink');
          t.value = 'high'; t.dispatchEvent(new Event('change', {bubbles:true}));
          document.getElementById('sncInput').value = '结构锁定测试';
        }""")
        dbg = pg.evaluate("""() => {
          var sc = document.getElementById('sncScrim');
          var d = document.getElementById('sncSettings');
          var t = document.getElementById('sncInput');
          return {scrim: sc ? sc.hidden : 'none', dlg: d ? d.hidden : 'none',
                  input: t ? t.value : 'none',
                  send: !!document.getElementById('sncSend')};
        }""")
        print("dbg", dbg)
        pg.evaluate("""() => {
          var sc = document.getElementById('sncScrim'); if(sc) sc.hidden = true;
          var d = document.getElementById('sncSettings'); if(d) d.hidden = true;
          document.getElementById('sncSend').click();
        }""")
        pg.wait_for_timeout(1500)
        print("toast", pg.evaluate("(document.getElementById('sncToast')||{}).textContent||''"))
        print("generate think=", (seen.get("body") or {}).get("think"),
              "model=", (seen.get("body") or {}).get("model"))

        # 3) 记录里的用量行：塞一个带 usageSummary 的版本，走真实 UI 打开记录面板
        pg.evaluate("""() => {
          var d = document.getElementById('sncSettings'); if(d) d.hidden = true;
          var s = document.getElementById('sncScrim'); if(s) s.hidden = true;
        }""")
        pg.wait_for_timeout(300)
        pg.evaluate("""(img) => {
          var n = {id:'ck-1', type:'gen', x:80, y:80, w:260, h:200, status:'done',
                   dataUrl:img, label:'用量演示', prompt:'把夜景改成黄昏', ratio:'16:9',
                   res:2048, modelOpt:'google:nano-banana-2.1', createdAt:Date.now(),
                   versions:[{dataUrl:img, size:'2048x1152', model:'gemini-nano-banana-2.1',
                              prompt:'把夜景改成黄昏', kind:'gen', ratio:'16:9',
                              latencyMs:5400, at:Date.now(),
                              usageSummary:{promptTokens:186, outputTokens:1290,
                                             totalTokens:1476, images:1,
                                             costUsd:0.0336, basis:'1K × 1 张'}}]};
          window.SNC_TEST_API.nodes().push(n);
          window.SNC_TEST_API.render();
        }""", TINY)
        pg.wait_for_timeout(500)
        card = pg.locator('[data-id="ck-1"]')
        if card.count():
            pg.evaluate("window.SNC_TEST_API.select('ck-1')")
            pg.wait_for_timeout(400)
            ok = pg.evaluate("""() => {
              window.SNC_TEST_API.select('ck-1');
              var bar = document.getElementById('sncImgBar');
              var btn = bar && bar.querySelector('[data-act="history"]');
              if(!btn) return 'no-button';
              bar.hidden = false;          // 自检里直接放行，绕开工具栏显隐时机
              btn.click();
              return 'clicked';
            }""")
            if ok != "clicked":
                errs.append("history button: " + str(ok))
            pg.wait_for_timeout(400)
            print("hist hidden=", pg.evaluate("document.getElementById('sncHist').hidden"))
            pg.screenshot(path=str(SHOTS / "hist-usage.png"))
        else:
            errs.append("test card not rendered")

        # 4) 记录页：单张成本 + 当前筛选合计
        pg.evaluate("""() => {
          var x = document.getElementById('sncHistX'); if(x) x.click();
          var nav = document.querySelector('#sncDocNav [data-wb="records"]');
          if(nav) nav.click();
        }""")
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(SHOTS / "records-cost.png"))

        print("think_hidden=", think_hidden)
        print("errors=", errs[:6])
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
