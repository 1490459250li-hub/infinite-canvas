# -*- coding: utf-8 -*-
"""v3.8.32 自检：助手对话按画布隔离 + 本地无损超分（Real-ESRGAN）。

覆盖：
1. 后端 run_esrgan 真实跑 realesrgan-ncnn-vulkan，返回 ok + 尺寸
2. 画布 A 发消息后历史落盘（按 A 的 key）
3. 新建画布 B 后线程清空、历史 key 仍只有 A
4. 画布 B 发消息后 A/B 各一个 key
5. 切回 A 历史恢复
6. 删除 B 后 B 的 key 被清掉，只剩 A
7. 放大菜单出现「本地超分」两个按钮（data-esr）
8. 全程 pageerror 0
"""
import base64
import json
import pathlib
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
PORT = 8832

sys.path.insert(0, str(PROTO))
import server as backend  # noqa: E402

PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))

checks = []


def ok(name, cond, detail=""):
    checks.append({"name": name, "ok": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""))


def main():
    # 真实后端：/api/esrgan、/api/prompt-pack 等都要走它
    srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    time.sleep(0.6)

    # 后端本地超分：真实跑 Real-ESRGAN（官方示例图 input.jpg）
    demo = ROOT / "mock" / "esrgan_input.jpg"
    if not demo.is_file():
        demo = pathlib.Path("/tmp/esrgan_extract/input.jpg")
    try:
        b64 = base64.b64encode(demo.read_bytes()).decode("ascii")
        r = backend.run_esrgan("data:image/jpeg;base64," + b64, 4)
        ok("run_esrgan 返回 ok", r.get("ok") is True,
           r.get("error") or ("%sx%s" % (r.get("w"), r.get("h"))))
    except Exception as e:  # noqa: BLE001
        ok("run_esrgan 返回 ok", False, repr(e))

    errs = []

    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))

        def api(route):
            url = route.request.url
            if "/api/agent/plan" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "action": {"tool": "reply",
                                "args": {"text": "你好，我在。"}, "say": "你好，我在。"}},
                                ensure_ascii=False))
            elif "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.32", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["seedream", "google"]}))
            else:
                route.continue_()  # prompt-pack / esrgan 走真实后端

        pg.route("**/api/**", api)

        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(1400)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=1500)
            except Exception:
                pass
        pg.wait_for_timeout(500)

        def tcount():
            return pg.evaluate("() => document.querySelectorAll('#sncAgThread .snc-ag-msg').length")

        def histkeys():
            return pg.evaluate("() => Object.keys(localStorage)"
                               ".filter(k => k.indexOf('snc.agent.hist') === 0).sort()")

        # 画布 A 发消息
        pg.locator("#sncAgInput").fill("你好")
        pg.locator("#sncAgSend").click()
        pg.wait_for_timeout(1400)
        ok("画布 A 对话 2 条", tcount() >= 2, str(tcount()))
        ok("A 历史落盘（1 个 key）", len(histkeys()) == 1, str(histkeys()))

        # 新建画布 B
        pg.locator("#sncDocNew").click()
        pg.wait_for_timeout(900)
        ok("切到 B 线程空", tcount() == 0, str(tcount()))
        ok("此时仍只有 A 一个 key", len(histkeys()) == 1, str(histkeys()))

        # 画布 B 发消息
        pg.locator("#sncAgInput").fill("画布 B 的消息")
        pg.locator("#sncAgSend").click()
        pg.wait_for_timeout(1400)
        ok("画布 B 对话 2 条", tcount() >= 2, str(tcount()))
        ok("A/B 各一个 key", len(histkeys()) == 2, str(histkeys()))

        # 切回 A（B 在最前 index0，A 在 index1）
        pg.locator("#sncDocList .snc-doc-item").nth(1).click()
        pg.wait_for_timeout(900)
        ok("切回 A 历史恢复", tcount() >= 2, str(tcount()))

        # 删 B（index0）→ 清 B 记忆
        pg.locator("#sncDocList .snc-doc-item").first.locator(".snc-doc-act.del").click()
        pg.wait_for_timeout(400)
        pg.locator("#sncConfirmYes").click()
        pg.wait_for_timeout(900)
        ok("删 B 后只剩 A 一个 key", len(histkeys()) == 1, str(histkeys()))

        # 放大菜单出现本地超分按钮
        pg.evaluate("() => { SNC_TEST_API.addImage({dataUrl:'data:image/png;base64,"
                    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',"
                    " label:'探针', paint:false}); SNC_TEST_API.render();"
                    " var ns=SNC_TEST_API.nodes(); SNC_TEST_API.select(ns[ns.length-1].id); }")
        pg.wait_for_timeout(500)
        pg.locator('button[data-act="upscale"]').click()
        pg.wait_for_timeout(400)
        ok("放大菜单有 2 个本地超分按钮", pg.locator("#sncUpMenu button[data-esr]").count() == 2,
           str(pg.locator("#sncUpMenu button[data-esr]").count()))

        ok("无页面错误", not errs, "; ".join(errs[:3]))

        b.close()

    srv.shutdown()
    out = ROOT / "mock" / "shots32.json"
    out.write_text(json.dumps({"checks": checks}, ensure_ascii=False, indent=2), encoding="utf-8")
    fails = [c for c in checks if not c["ok"]]
    print("====")
    print("TOTAL %d  PASS %d  FAIL %d" % (len(checks), len(checks) - len(fails), len(fails)))
    if fails:
        for c in fails:
            print("FAIL:", c["name"], c["detail"])


if __name__ == "__main__":
    main()
