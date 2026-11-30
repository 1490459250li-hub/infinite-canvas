"""Gemini 前端自检：供应商卡片、图像模型下拉、细节推理开关、润色模型下拉。

用 server.providers_payload() 生成真实负载（把 Google 标成已配置），
/api/* 全部打桩，不发真实请求。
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
SHOTS = ROOT / "mock" / "shots16"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8773

sys.path.insert(0, str(PROTO))
import server  # noqa: E402

PAYLOAD = server.providers_payload()
for p in PAYLOAD["providers"]:
    if p["id"] == "google":
        p["configured"] = True
        p["keys"] = [{"id": "google-1", "slot": 1, "label": "演示", "mask": "AIza…demo"}]
PAYLOAD["anyConfigured"] = True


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
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            if "/api/providers" in url and "key" not in url and "model" not in url and "route" not in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PAYLOAD, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.15", "keyPresent": True,
                                               "providers": [{"id": "google", "label": "Google"}],
                                               "providersReady": ["google"]}))
            elif "/api/" in url:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')
            else:
                route.continue_()

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="networkidle")
        pg.wait_for_timeout(900)

        ev = pg.locator("#sncEulaAgree")
        if ev.count():
            ev.first.click()
            pg.wait_for_timeout(500)

        # 1) 打开设置 → 大模型调用，滚到 Google 卡片
        pg.locator("#sncMode").click()
        pg.wait_for_timeout(400)
        pg.locator('#sncSetTabs button[data-pane="model"], button[data-pane="model"]').first.click()
        pg.wait_for_timeout(800)

        card = pg.locator('#sncSettings .snc-prov[data-pid="google"]')
        print("google cards:", card.count())
        info = pg.evaluate("""() => {
          var g = document.querySelector('#sncSettings .snc-prov[data-pid="google"]');
          if(!g) return null;
          var sel = g.querySelector('select');
          return {
            title: g.querySelector('.snc-prov-name') ? g.querySelector('.snc-prov-name').textContent : '',
            tag: g.querySelector('.snc-prov-tag') ? g.querySelector('.snc-prov-tag').textContent : '',
            status: g.querySelector('.snc-prov-state') ? g.querySelector('.snc-prov-state').textContent : '',
            hint: g.querySelector('.snc-prov-hint') ? g.querySelector('.snc-prov-hint').textContent : '',
            caps: g.querySelector('.snc-prov-caps') ? g.querySelector('.snc-prov-caps').textContent.trim() : '',
            options: sel ? [...sel.options].map(o => o.textContent.trim()) : []
          };
        }""")
        print("google card:", json.dumps(info, ensure_ascii=False))
        if card.count():
            pg.evaluate("""() => {
              var g = document.querySelector('#sncSettings .snc-prov[data-pid="google"]');
              if(g) g.scrollIntoView({block:'center'});
            }""")
            pg.wait_for_timeout(400)
            pg.screenshot(path=str(SHOTS / "google-card.png"))

        # 2) 图像模型下拉
        opts = pg.evaluate("""() => {
          var s = document.getElementById('sncGModel');
          return s ? [...s.options].map(o => ({v: o.value, t: o.textContent.trim()})) : null;
        }""")
        print("image select:", json.dumps(opts, ensure_ascii=False))

        # 3) 细节推理开关随模型显隐
        for val in ("google:nano-banana-2.1", "google:nano-banana-2-lite",
                    "google:nano-banana-pro", "google:nano-banana-2", "google:nano-banana-2-lite"):
            got = pg.evaluate("""(v) => {
              var s = document.getElementById('sncGModel');
              if(!s) return 'no-select';
              var has = [...s.options].some(o => o.value === v);
              if(has){
                s.value = v;
                s.dispatchEvent(new Event('change', {bubbles:true}));
              }
              var w = document.getElementById('sncGThinkWrap');
              return {has: has, hidden: w ? w.hidden : 'none'};
            }""", val)
            print("think", val, "->", json.dumps(got, ensure_ascii=False))

        pg.evaluate("""() => {
          var s = document.getElementById('sncGModel');
          if(s){ s.value = 'google:nano-banana-2.1';
                 s.dispatchEvent(new Event('change', {bubbles:true})); }
        }""")
        pg.wait_for_timeout(300)
        try:
            pg.locator("#sncGThinkWrap").locator("xpath=../..").screenshot(path=str(SHOTS / "bottom-bar.png"))
        except Exception as exc:
            errs.append("bottom-bar: %s" % exc)

        # 4) 润色模型下拉里有没有 Gemini 4
        polish = pg.evaluate("""() => {
          var out = [];
          document.querySelectorAll('#sncSettings select').forEach(function(s){
            var t = [...s.options].map(o => o.textContent.trim());
            if(t.some(x => x.indexOf('Gemini') >= 0)) out.push({id: s.id, options: t.filter(x => x.indexOf('Gemini') >= 0)});
          });
          return out;
        }""")
        print("polish gemini:", json.dumps(polish, ensure_ascii=False))

        pg.evaluate("""() => {
          var s = document.getElementById('sncRoutePolish');
          if(s){
            var hit = [...s.options].find(o => o.textContent.indexOf('Gemini 4 Carbon') >= 0);
            if(hit) s.value = hit.value;
          }
        }""")
        pg.wait_for_timeout(200)
        pg.screenshot(path=str(SHOTS / "settings.png"))
        b.close()
    srv.shutdown()
    print("pageerrors:", errs)
    if errs:
        sys.exit(1)


if __name__ == "__main__":
    main()
