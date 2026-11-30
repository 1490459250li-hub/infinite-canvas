"""生成中卡片排版自检：不同尺寸下徽标 / 胶囊 / 元信息 / 取消按钮是否重叠。"""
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
PORT = 8778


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
        pg = b.new_page(viewport={"width": 1200, "height": 900}, device_scale_factor=2)
        pg.on("pageerror", lambda e: errs.append(str(e)))

        def api(route):
            url = route.request.url
            if "/api/providers" in url and "key" not in url and "model" not in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.16", "keyPresent": True,
                                               "key": "sk-demo",
                                               "providers": [{"id": "google", "label": "Google"}],
                                               "providersReady": ["google"]}))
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

        sizes = [(300, 200), (240, 150), (200, 130), (180, 120), (600, 380)]
        for i, (w, h) in enumerate(sizes):
            pg.evaluate("""(o) => {
              var n = {id:'bz-'+o.w, type:'gen', x:80, y:80+o.i*300, w:o.w, h:o.h,
                       status:'waiting', label:'生成中', prompt:'把夜景改成黄昏，保留机位', ratio:'16:9',
                       res:2048, modelOpt:'google:nano-banana-2.1', progress:0.42,
                       createdAt:Date.now(), versions:[]};
              window.SNC_TEST_API.nodes().push(n);
              window.SNC_TEST_API.render();
            }""", {"w": w, "h": h, "i": i})
            pg.wait_for_timeout(500)
            card = pg.locator('[data-id="bz-%d"] .snc-node-body' % w)
            card.screenshot(path=str(SHOTS / ("busy-%dx%d.png" % (w, h))))

            geo = pg.evaluate("""(id) => {
              var host = document.querySelector('[data-id="'+id+'"]');
              var pick = function(sel){
                var el = host.querySelector(sel);
                if(!el) return null;
                var r = el.getBoundingClientRect();
                return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height)};
              };
              var hb = host.getBoundingClientRect();
              return {host:{w:Math.round(hb.width),h:Math.round(hb.height)},
                      badge:pick('.snc-prog-pct'), pill:pick('.snc-gen-stagepill'),
                      q:pick('.snc-gen-q'), row:pick('.snc-gen-subrow'),
                      meta:pick('.snc-gen-meta'), cancel:pick('.snc-gen-cancel'),
                      cancelText: (host.querySelector('.snc-gen-cancel')||{}).innerText||''};
            }""", "bz-%d" % w)
            print(w, "x", h, "->", json.dumps(geo, ensure_ascii=False))

        print("errors=", errs[:5])
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
