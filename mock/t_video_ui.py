import base64, json, pathlib, struct, sys, threading, time, zlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布"); sys.path.insert(0, str(ROOT / "proto"))
import server as backend

PORT = 8904
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)
errs, blocked = [], []

# 一个极小的“看起来像 mp4”的占位（ftyp 头），只验证 UI 流程，不真出片
FAKE_MP4 = b"\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom" + b"\x00" * 2048
FAKE_B64 = base64.b64encode(FAKE_MP4).decode()

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1600, "height": 1000})
    pg.on("pageerror", lambda e: errs.append(str(e)))

    def guard(route):
        u = route.request.url
        if "/api/video" in u:
            route.fulfill(status=200, content_type="application/json",
                          body=json.dumps({"ok": True, "b64": FAKE_B64, "format": "mp4",
                                           "model": "doubao-seedance-2.5", "elapsed": 12,
                                           "provider": "seedream", "note": "mock"}))
            return
        if u.startswith("http://127.0.0.1:%d/" % PORT) or u.startswith("file:") or u.startswith("data:"):
            route.continue_()
        else:
            blocked.append(u); route.abort()
    pg.route("**/*", guard)

    pg.goto("http://127.0.0.1:%d/lab/index.html" % PORT, wait_until="load")
    pg.wait_for_timeout(2200)
    pg.evaluate("() => { try{ localStorage.clear(); }catch(e){} }")
    pg.reload(wait_until="load"); pg.wait_for_timeout(2200)

    pg.locator('[data-add="视频生成"]').click(); pg.wait_for_timeout(300)
    info = pg.evaluate("""() => {
      var ns = document.querySelectorAll('.node'); var n = ns[ns.length-1];
      var sel = n.querySelector('select[data-k="model"]');
      var fields = [...n.querySelectorAll('.f-lb')].map(e => e.textContent.trim());
      var dur = n.querySelector('select[data-k="dur"]');
      var vres = n.querySelector('select[data-k="vres"]');
      var ratio = n.querySelector('select[data-k="vratio"]');
      return {models: sel ? [...sel.options].map(o => o.textContent) : null,
              fields: fields,
              durs: dur ? [...dur.options].map(o => o.textContent) : null,
              ress: vres ? [...vres.options].map(o => o.textContent) : null,
              ratios: ratio ? [...ratio.options].map(o => o.textContent) : null};
    }""")
    print("== 视频节点 ==")
    print("模型:", info["models"])
    print("字段:", info["fields"])
    print("时长:", info["durs"])
    print("分辨率:", info["ress"])
    print("比例:", info["ratios"])

    print("\n== 点生成（mock 返回）==")
    pg.locator(".node").last.locator(".gen").click()
    pg.wait_for_timeout(1500)
    after = pg.evaluate("""() => {
      var ns = document.querySelectorAll('.node'); var n = ns[ns.length-1];
      var v = n.querySelector('video.node-vid');
      var err = n.querySelector('.cap-hint');
      return {hasVideo: !!v,
              srcHead: v ? v.getAttribute('src').slice(0, 32) : '',
              err: err ? err.textContent.slice(0, 50) : ''};
    }""")
    print("节点里出现 video:", after["hasVideo"], "| src:", after["srcHead"])
    print("错误提示:", after["err"] or "(无)")

    tasks = pg.evaluate("() => [...document.querySelectorAll('.task')].map(t => t.textContent.replace(/\\s+/g,' ').slice(0,80))")
    print("任务卡:", tasks)

    print("\n外部请求被拦:", len(blocked), "| errors:", errs)
    pg.evaluate("() => fit()")
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(ROOT / "mock" / "lab-video.png"))
    b.close()
srv.shutdown()
