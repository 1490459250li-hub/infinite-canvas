"""编辑面板底部工具条布局自检：量各胶囊宽度，看是否溢出 / 重叠。

静态服务指向 proto/，/api/* 全打桩。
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
SHOTS = ROOT / "mock" / "shots16"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8777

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


PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))


def main():
    srv = serve()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1080, "height": 760}, device_scale_factor=1.6)
        pg.on("pageerror", lambda e: errs.append(str(e)))

        def api(route):
            url = route.request.url
            if "/api/providers" in url and "key" not in url and "model" not in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/polish" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "text": "黄昏时分，城市夜景被暖橙色的天光染亮；"
                                               "保留原有相机机位与构图，玻璃幕墙反射出动人的反光，"
                                               "前景街道有轻微湿痕与车灯拖影。", "model": "gemini-4-neon",
                                               "latencyMs": 1800, "imagesUsed": 0}, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.16", "keyPresent": True,
                                               "key": "sk-demo",
                                               "providers": [{"id": "google", "label": "Google"},
                                                             {"id": "openai", "label": "OpenAI"}],
                                               "providersReady": ["google", "openai"]}))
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

        pg.evaluate("""(img) => {
          var n = {id:'cp-1', type:'gen', x:120, y:120, w:260, h:200, status:'done',
                   dataUrl:img, label:'布局测试', prompt:'把夜景改成黄昏', ratio:'16:9',
                   res:2048, modelOpt:'google:nano-banana-2.1', createdAt:Date.now(), versions:[]};
          window.SNC_TEST_API.nodes().push(n);
          window.SNC_TEST_API.render();
        }""", TINY)
        pg.wait_for_timeout(400)
        pg.evaluate("window.SNC_TEST_API.select('cp-1')")
        pg.wait_for_timeout(300)
        pg.evaluate("""() => {
          var bar = document.getElementById('sncImgBar');
          if(bar) bar.hidden = false;
          var btn = bar && bar.querySelector('[data-act="edit"]');
          if(btn) btn.click();
        }""")
        pg.wait_for_timeout(500)
        print("compose hidden =", pg.evaluate("document.getElementById('sncCompose').hidden"))
        # mock 清单里没有 2.1 / Seedream，直接强制露出两个新增胶囊，测最坏情况
        pg.evaluate("""() => { document.getElementById('sncThinkWrap').hidden = false; }""")
        pg.wait_for_timeout(200)

        geo = pg.evaluate("""() => {
          var box = document.getElementById('sncCompose').getBoundingClientRect();
          var foot = document.querySelector('#sncCompose .snc-compose-foot').getBoundingClientRect();
          var opts = document.querySelector('#sncCompose .snc-compose-opts').getBoundingClientRect();
          var rows = [];
          document.querySelectorAll('#sncCompose .snc-compose-opts > *').forEach(function(el){
            if(el.offsetParent === null) return;
            var r = el.getBoundingClientRect();
            rows.push({cls: el.className, txt: (el.textContent||'').trim().slice(0,10),
                       x: Math.round(r.x), r: Math.round(r.right), w: Math.round(r.width)});
          });
          return {panel: Math.round(box.width), foot: Math.round(foot.width),
                  opts: Math.round(opts.width), optsScroll: document.querySelector('#sncCompose .snc-compose-opts').scrollWidth,
                  rows: rows};
        }""")
        print(json.dumps(geo, ensure_ascii=False, indent=1))

        pg.locator("#sncCompose").screenshot(path=str(SHOTS / "compose-before.png"))

        # 润色按钮挪出参数行后仍要能点、能灌字、面板不越界
        pg.locator("#sncPolish").click()
        pg.wait_for_timeout(900)
        after = pg.evaluate("""() => {
          var c = document.getElementById('sncCompose');
          var t = document.getElementById('sncComposeInput');
          var r = c.getBoundingClientRect();
          return {chars: t.value.length, h: Math.round(r.height), top: Math.round(r.top),
                  bottom: Math.round(r.bottom), vh: window.innerHeight,
                  undo: !document.getElementById('sncPolishUndo').hidden};
        }""")
        print("after-polish", json.dumps(after, ensure_ascii=False))
        pg.locator("#sncCompose").screenshot(path=str(SHOTS / "compose-after-polish.png"))
        pg.screenshot(path=str(SHOTS / "compose-full-before.png"))
        print("errors=", errs[:5])
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
