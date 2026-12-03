"""v3.8.24 自检：助手输入整合（比例 / 分辨率 / 模型 / 思考 / 挂图）
   - 面板开关 / --side 让位
   - generate / edit / reply 三种工具
   - 操作卡：改参数、执行、完成回执
   - 规划失败降级成直接生成的卡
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
SHOTS = ROOT / "mock" / "shots23"
SHOTS.mkdir(parents=True, exist_ok=True)
PORT = 8771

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


OUT = png_b64(320, 240, (58, 74, 96))
SVG = ('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="384">'
       '<rect width="512" height="384" fill="#22303f"/>'
       '<circle cx="256" cy="180" r="90" fill="#c9a86a" opacity=".5"/>'
       '<rect x="40" y="300" width="432" height="10" rx="5" fill="#8fa3b8" opacity=".3"/></svg>')
TINY = "data:image/svg+xml;base64," + base64.b64encode(SVG.encode()).decode()

CTX = {"nodeId": ""}
PLANS = []
GEN_BODIES = []


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(PROTO))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def plan_for(text):
    if "失败测试" in text:
        return 500, {"ok": False, "error": "规划模型挂了"}
    if "风格" in text or "什么" in text:
        return 200, {"ok": True, "model": "mock-text", "latencyMs": 320,
                     "action": {"tool": "reply", "say": "",
                                "args": {"text": "偏商业夜景的主视觉：低角度仰拍、冷蓝环境光打底，"
                                                 "暖色灯带做引导，玻璃幕墙用反射交代体量。"}}}
    if "暖" in text or "改" in text or "换" in text:
        return 200, {"ok": True, "model": "mock-text", "latencyMs": 410,
                     "action": {"tool": "edit", "say": "好，把这张整体提暖一点，保留机位和构图。",
                                "args": {"nodeId": CTX["nodeId"], "instruction":
                                         "整体色温调暖，保留机位、构图与主体比例，暗部不要死黑",
                                         "ratio": "auto", "res": 0}}}
    return 200, {"ok": True, "model": "mock-text", "latencyMs": 380,
                 "action": {"tool": "generate", "say": "好，我按雨夜街道来：低机位、湿地反光、霓虹做前景。",
                            "args": {"prompt": "雨夜街道，湿润路面反射霓虹招牌，低机位，"
                                               "电影感，冷蓝环境光配暖色灯带",
                                     "ratio": "16:9", "res": 2048}}}


def main():
    srv = serve()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1.4)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            body = {}
            try:
                body = route.request.post_data_json or {}
            except Exception:
                pass
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.24", "keyPresent": True,
                                               "key": "sk-demo", "providersReady": ["sensenova"]}))
            elif "/api/agent/plan" in url:
                text = ""
                for m in reversed(body.get("messages") or []):
                    if m.get("role") == "user":
                        text = str(m.get("content") or "")
                        break
                PLANS.append({"text": text, "context": body.get("context"),
                              "effort": body.get("effort"), "model": body.get("model")})
                status, payload = plan_for(text)
                route.fulfill(status=status, content_type="application/json",
                              body=json.dumps(payload, ensure_ascii=False))
            elif "/api/generate" in url:
                GEN_BODIES.append(body)
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "b64": OUT, "format": "png",
                                               "size": "1280x960", "model": "mock-image",
                                               "latencyMs": 420, "usage": {}},
                                              ensure_ascii=False))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(800)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=2000)
            except Exception:
                pass
        pg.wait_for_timeout(500)

        ids = pg.evaluate("""(T) => {
          const a = SNC_TEST_API.addImage({dataUrl: T, label: "甲图", prompt: "夜景商业体",
                    realSize: "1024x1024", w: 250, h: 188, x: 300, y: 220, paint: false});
          const b = SNC_TEST_API.addImage({dataUrl: T, label: "乙图", prompt: "室内方案",
                    realSize: "1024x1024", w: 250, h: 188, x: 590, y: 220, paint: false});
          SNC_TEST_API.render();
          return [a, b];
        }""", TINY)
        CTX["nodeId"] = ids[0]
        pg.evaluate("id => SNC_TEST_API.select(id)", ids[0])
        pg.wait_for_timeout(250)

        # 1. 打开面板（v3.8.24 起冷启动默认打开，先看状态再决定点不点）
        if not pg.evaluate("() => document.getElementById('sncAgent').classList.contains('is-on')"):
            pg.locator("#sncAgentBtn").click()
            pg.wait_for_timeout(450)
        st = pg.evaluate("""() => {
          const p = document.getElementById("sncAgent");
          const cs = getComputedStyle(document.getElementById("snc"));
          return {on: p.classList.contains("is-on"), aria: p.getAttribute("aria-hidden"),
                  side: cs.getPropertyValue("--side").trim(),
                  width: Math.round(p.getBoundingClientRect().width),
                  ctx: document.getElementById("sncAgCtxText").textContent,
                  models: document.getElementById("sncAgModel").options.length,
                  chips: Array.from(document.querySelectorAll("#sncAgChips button")).map(b=>b.textContent)};
        }""")
        print("panel:", json.dumps(st, ensure_ascii=False))

        # 1.1 v3.8.24 输入框参数：生图模型 / 文本模型切换，分辨率与比例跟着显隐
        params = pg.evaluate("""() => {
          const sel = document.getElementById("sncAgModel");
          const groups = Array.from(sel.querySelectorAll("optgroup")).map(g => g.label);
          const textOpt = sel.querySelector('optgroup[label^="文本"] option');
          const imgOpt = sel.querySelector('optgroup[label^="生图"] option');
          const read = () => ({
            res: document.getElementById("sncAgResWrap").hidden,
            ratio: document.getElementById("sncGRatioPick").hidden,
            att: document.getElementById("sncGAttBtn").hidden,
            effort: !!document.getElementById("sncAgEffortWrap")
          });
          const auto = read();
          sel.value = textOpt ? textOpt.value : "";
          sel.dispatchEvent(new Event("change", {bubbles:true}));
          const text = read();
          sel.value = imgOpt ? imgOpt.value : "";
          sel.dispatchEvent(new Event("change", {bubbles:true}));
          const img = read();
          const p = document.getElementById("sncAgent");
          const overflow = p.scrollWidth - p.clientWidth;
          sel.value = "";
          sel.dispatchEvent(new Event("change", {bubbles:true}));
          return {groups, auto, text, img, overflow,
                  modelLabel: sel.options[sel.selectedIndex].text,
                  effortLabel: document.getElementById("sncAgEffort").selectedOptions[0].text};
        }""")
        print("params:", json.dumps(params, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "panel-clean.png"))

        # 1.2 v3.8.24 挂图：文件选择器 → 角标 → 发给模型
        ref = ROOT / "mock" / "shots23" / "ref.png"
        ref.write_bytes(base64.b64decode(OUT))
        pg.set_input_files("#sncGFile", str(ref))
        pg.wait_for_timeout(450)
        att = pg.evaluate("""() => {
          const b = document.getElementById("sncGAttCount");
          return {badge: b ? b.textContent : "", hidden: b ? b.hidden : true,
                  thumbs: document.querySelectorAll("#sncGAtts .snc-p-att").length};
        }""")
        print("att:", json.dumps(att, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "panel-open.png"))

        # 2. generate：发一句话 → 操作卡
        pg.locator("#sncAgInput").fill("画一张雨夜街道")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(700)
        op = pg.evaluate("""() => {
          const c = document.querySelector(".snc-ag-op");
          return c ? {tag: c.querySelector(".snc-ag-tag").textContent,
                      title: c.querySelector(".snc-ag-op-h b").textContent,
                      meta: c.querySelector(".snc-ag-op-meta").textContent,
                      prompt: c.querySelector(".snc-ag-op-p").textContent,
                      cost: c.querySelector(".snc-ag-cost").textContent,
                      buttons: Array.from(c.querySelectorAll("button")).map(x=>x.textContent)} : null;
        }""")
        print("generate card:", json.dumps(op, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "gen-card.png"))

        before = pg.evaluate("() => SNC_TEST_API.nodes().length")
        pg.locator(".snc-ag-op [data-op-go]").click()
        pg.wait_for_timeout(2500)
        after = pg.evaluate("""() => {
          const ns = SNC_TEST_API.nodes();
          const last = ns[ns.length-1];
          return {count: ns.length, status: last.status, size: last.realSize,
                  vers: (last.versions||[]).length,
                  done: !!document.querySelector(".snc-ag-op.is-done"),
                  bubbles: Array.from(document.querySelectorAll(".snc-ag-msg.ai .snc-ag-bub"))
                             .map(x=>x.textContent).filter(t=>t.indexOf("好了")>=0),
                  img: !!document.querySelector(".snc-ag-msg.ai .snc-ag-bub img")};
        }""")
        print("generate run:", before, "->", json.dumps(after, ensure_ascii=False))
        print("generate images:", len((GEN_BODIES[-1].get("images") or []) if GEN_BODIES else []),
              "· plan refs:", ((PLANS[0].get("context") or {}).get("settings") or {}).get("refs"))
        pg.screenshot(path=str(SHOTS / "gen-done.png"))

        # 3. edit：选回甲图，说「再暖一点」→ 改图卡 → 改参数 → 执行
        pg.evaluate("id => SNC_TEST_API.select(id)", ids[0])
        pg.wait_for_timeout(300)
        pg.locator("#sncAgInput").fill("再暖一点")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(700)
        op2 = pg.evaluate("""() => {
          const c = document.querySelectorAll(".snc-ag-op");
          const el = c[c.length-1];
          return {tag: el.querySelector(".snc-ag-tag").textContent,
                  title: el.querySelector(".snc-ag-op-h b").textContent,
                  meta: el.querySelector(".snc-ag-op-meta").textContent,
                  prompt: el.querySelector(".snc-ag-op-p").textContent};
        }""")
        print("edit card:", json.dumps(op2, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "edit-card.png"))

        pg.locator(".snc-ag-op").last.locator("[data-op-tweak]").click()
        pg.wait_for_timeout(200)
        tweak = pg.evaluate("""() => {
          const el = document.querySelectorAll(".snc-ag-op");
          const c = el[el.length-1];
          return {open: !c.querySelector(".snc-ag-edit").hidden,
                  hasText: !!c.querySelector("[data-op-prompt]").value,
                  ratios: c.querySelector("[data-op-ratio]").options.length,
                  ress: Array.from(c.querySelector("[data-op-res]").options).map(o=>o.textContent)};
        }""")
        print("tweak:", json.dumps(tweak, ensure_ascii=False))
        pg.locator(".snc-ag-op").last.locator("[data-op-prompt]").fill("整体提暖，保留机位与构图，暗部留细节")
        pg.locator(".snc-ag-op").last.locator("[data-op-go]").click()
        pg.wait_for_timeout(2500)
        edit_done = pg.evaluate("""(parentId) => {
          const ns = SNC_TEST_API.nodes();
          const child = ns.find(n => n.derivedFrom === parentId);
          return {ok: !!child, status: child && child.status,
                  from: child && child.from, vers: child && (child.versions||[]).length,
                  prompt: child && child.prompt};
        }""", ids[0])
        print("edit run:", json.dumps(edit_done, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "edit-done.png"))

        # 4. reply
        pg.locator("#sncAgInput").fill("这张是什么风格")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(600)
        reply = pg.evaluate("""() => {
          const bs = Array.from(document.querySelectorAll(".snc-ag-msg.ai .snc-ag-bub"));
          return bs[bs.length-1].textContent.slice(0, 40);
        }""")
        print("reply:", reply)
        ng = pg.evaluate("() => SNC_TEST_API.nodes().length")
        print("reply should not add nodes:", ng)

        # 5. 降级：规划失败仍能出卡
        pg.locator("#sncAgInput").fill("失败测试画一只猫")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(600)
        fb = pg.evaluate("""() => {
          const last = document.querySelectorAll(".snc-ag-msg.ai .snc-ag-bub");
          const c = document.querySelectorAll(".snc-ag-op");
          const el = c[c.length-1];
          return {note: last[last.length-1].textContent.slice(0, 40),
                  tag: el.querySelector(".snc-ag-tag").textContent,
                  prompt: el.querySelector(".snc-ag-op-p").textContent};
        }""")
        print("fallback:", json.dumps(fb, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "fallback.png"))

        # 6. 规划失败 + 原话没有动作词：只提示，不硬塞卡
        ops_before = pg.evaluate("() => document.querySelectorAll('.snc-ag-op').length")
        pg.locator("#sncAgInput").fill("失败测试这张好看吗")
        pg.keyboard.press("Enter")
        pg.wait_for_timeout(600)
        soft = pg.evaluate("""() => ({
          ops: document.querySelectorAll('.snc-ag-op').length,
          last: (() => { const b = document.querySelectorAll('.snc-ag-msg.ai .snc-ag-bub');
                         return b[b.length-1].textContent.slice(0, 50); })()
        })""")
        print("fallback soft:", ops_before, "->", json.dumps(soft, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "fallback-soft.png"))

        print("plan calls:", len(PLANS))
        print("plan meta:", json.dumps({"effort": PLANS[0].get("effort"),
                                        "settings": (PLANS[0].get("context") or {}).get("settings")},
                                       ensure_ascii=False))

        # 7. 关闭面板 → --side 归零；清空选中 → 上下文与 chips 切换
        pg.locator("#sncAgClose").click()
        pg.wait_for_timeout(450)
        closed = pg.evaluate("""() => ({
          on: document.getElementById("sncAgent").classList.contains("is-on"),
          side: getComputedStyle(document.getElementById("snc")).getPropertyValue("--side").trim(),
          pressed: document.getElementById("sncAgentBtn").getAttribute("aria-pressed")
        })""")
        print("closed:", json.dumps(closed, ensure_ascii=False))

        pg.evaluate("() => { SNC_TEST_API.select(''); }")
        pg.wait_for_timeout(250)
        pg.locator("#sncAgentBtn").click()
        pg.wait_for_timeout(400)
        empty = pg.evaluate("""() => ({
          ctx: document.getElementById("sncAgCtxText").textContent,
          chips: Array.from(document.querySelectorAll("#sncAgChips button")).map(b=>b.textContent)
        })""")
        print("empty ctx:", json.dumps(empty, ensure_ascii=False))
        pg.screenshot(path=str(SHOTS / "empty-ctx.png"))

        print("ERRORS:", errs[:6] if errs else "none")
        b.close()
    srv.shutdown()


if __name__ == "__main__":
    main()
