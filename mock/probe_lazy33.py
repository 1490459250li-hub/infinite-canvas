# -*- coding: utf-8 -*-
"""v3.8.33 自检：IndexedDB 懒加载。

覆盖：
1. 冷启动只读元信息：旧画布 __lazy=1、节点只有 __imgChunk 没有 dataUrl
2. 打开画布才补原图：该画布 __lazy=0、每张卡都拿到 dataUrl
3. 未加载的画布上做「只动元数据」的写入（改名），它的分片不能被当孤儿删掉
4. 改名后再打开，原图字节数与改名前一致（真的没丢数据）
5. 连续点两块画布：以最后一次为准（openSeq 竞态守卫）
6. 反复开关同一块画布不会把分片写重复
7. 全程 pageerror 0

注意：冷启动会新建一张空白画布（也叫「未命名画布」），所以断言一律按 id 匹配，
不能按名字 —— 按名字会串到那张空画布上。
"""
import json
import pathlib
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
PORT = 8833

sys.path.insert(0, str(PROTO))
import server as backend  # noqa: E402

PROVIDERS = json.loads((ROOT / "mock" / "providers_mock.json").read_text(encoding="utf-8"))

checks = []


def ok(name, cond, detail=""):
    checks.append({"name": name, "ok": bool(cond), "detail": detail})
    print(("PASS " if cond else "FAIL ") + name + (("  " + str(detail)) if detail else ""))


BIG_IMG_JS = """
() => {
  var c = document.createElement("canvas");
  c.width = 240; c.height = 240;
  var x = c.getContext("2d");
  var im = x.createImageData(240, 240);
  for(var i = 0; i < im.data.length; i += 4){
    im.data[i] = (Math.random() * 256) | 0;
    im.data[i+1] = (Math.random() * 256) | 0;
    im.data[i+2] = (Math.random() * 256) | 0;
    im.data[i+3] = 255;
  }
  x.putImageData(im, 0, 0);
  return c.toDataURL("image/png");
}
"""

CHUNK_KEYS_JS = """
() => new Promise(function(res){
  var req = indexedDB.open("sensenova-canvas", 3);
  req.onsuccess = function(){
    var db = req.result;
    var t = db.transaction(["chunks"], "readonly");
    var k = t.objectStore("chunks").getAllKeys();
    k.onsuccess = function(){ res(k.result || []); };
    k.onerror = function(){ res(null); };
  };
  req.onerror = function(){ res(null); };
})
"""


def main():
    srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    time.sleep(0.6)

    errs = []

    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))

        def api(route):
            url = route.request.url
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            elif "/api/health" in url:
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps({"ok": True, "version": "3.8.33", "keyPresent": True,
                                               "key": "sk-demo",
                                               "providersReady": ["seedream", "google"]}))
            else:
                route.continue_()

        pg.route("**/api/**", api)

        def boot_page():
            pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
            pg.wait_for_timeout(1300)
            if pg.locator("#sncEulaAgree").count():
                try:
                    pg.locator("#sncEulaAgree").click(timeout=1500)
                except Exception:
                    pass
            pg.wait_for_timeout(400)

        def add_big(label):
            url = pg.evaluate(BIG_IMG_JS)
            pg.evaluate(
                "(o) => { SNC_TEST_API.addImage({dataUrl:o.u, label:o.l, paint:false});"
                " SNC_TEST_API.render(); }", {"u": url, "l": label})
            return len(url)

        def state():
            return pg.evaluate("() => SNC_TEST_API.boardState()")

        def by_id(st, bid):
            hit = [x for x in st if x["id"] == bid]
            return hit[0] if hit else None

        def rename(bid, newname):
            st = state()
            idx = next(i for i, x in enumerate(st) if x["id"] == bid)
            pg.locator("#sncDocList .snc-doc-item").nth(idx).locator(".snc-doc-act.ren").click()
            pg.wait_for_timeout(300)
            pg.locator("#sncDocList .snc-doc-rename").fill(newname)
            pg.keyboard.press("Enter")
            pg.wait_for_timeout(900)

        def save():
            pg.evaluate("() => window.SNC_SAVE_NOW && window.SNC_SAVE_NOW()")
            pg.wait_for_timeout(900)

        boot_page()

        # ---- 造两块画布，各两张 big 图 ----
        len_a1 = add_big("A1")
        len_a2 = add_big("A2")
        pg.evaluate("() => { SNC_TEST_API.boards()[0].name = '画布A'; }")
        save()
        id_a = state()[0]["id"]

        pg.locator("#sncDocNew").click()
        pg.wait_for_timeout(900)
        len_b1 = add_big("B1")
        len_b2 = add_big("B2")
        pg.evaluate("() => { SNC_TEST_API.boards()[0].name = '画布B'; }")
        save()
        st = state()
        id_b = next(x["id"] for x in st if x["name"] == "画布B")

        keys = pg.evaluate(CHUNK_KEYS_JS) or []
        ok("两块画布各 2 个节点、4 张图都外置成了分片",
           by_id(st, id_a)["nodes"] == 2 and by_id(st, id_b)["nodes"] == 2 and len(keys) == 4,
           "chunks=%d %s" % (len(keys), keys))
        ok("两块画布的分片各 2 个",
           len([k for k in keys if k.startswith(id_a + "::")]) == 2
           and len([k for k in keys if k.startswith(id_b + "::")]) == 2,
           str(keys))
        if len(keys) != 4:
            print("分片没写全，后续断言无意义")
            b.close()
            srv.shutdown()
            return 1

        # ---- 冷启动：只读元信息 ----
        pg.reload(wait_until="load")
        pg.wait_for_timeout(1600)
        st = state()
        a0, b0 = by_id(st, id_a), by_id(st, id_b)
        ok("冷启动后两块旧画布仍是懒加载", bool(a0 and a0["lazy"]) and bool(b0 and b0["lazy"]),
           str(st))
        ok("懒加载画布的原图没进内存（withImg=0）",
           a0 and b0 and a0["withImg"] == 0 and b0["withImg"] == 0,
           "A=%s B=%s" % (a0 and a0["withImg"], b0 and b0["withImg"]))
        ok("懒加载画布仍保留节点与分片索引",
           a0 and b0 and a0["nodes"] == 2 and a0["refs"] == 2 and b0["refs"] == 2,
           "A.nodes=%s A.refs=%s B.refs=%s" % (a0 and a0["nodes"], a0 and a0["refs"],
                                               b0 and b0["refs"]))

        # ---- 未加载画布上做只动元数据的写入：改名 ----
        rename(id_a, "改名后的A")
        keys2 = pg.evaluate(CHUNK_KEYS_JS) or []
        ok("改名后懒加载画布的分片一个都没少", sorted(keys2) == sorted(keys),
           "before=%d after=%d" % (len(keys), len(keys2)))
        a0 = by_id(state(), id_a)
        ok("改名后这块画布仍是懒加载（改名不该为它读原图）", bool(a0 and a0["lazy"]), str(a0))

        # ---- 打开它：这时才补原图 ----
        pg.evaluate("(id) => SNC_TEST_API.openBoard(id)", id_a)
        pg.wait_for_timeout(1200)
        a1 = by_id(state(), id_a)
        ok("打开后 __lazy 清零、每张卡都拿到 dataUrl",
           a1 and not a1["lazy"] and a1["withImg"] == 2 and a1["refs"] == 0, str(a1))
        imgs = pg.evaluate("() => SNC_TEST_API.nodes().map(function(n){"
                           " return n.dataUrl ? n.dataUrl.length : 0; })")
        ok("原图字节数与改名前一致（数据没丢）", sorted(imgs) == sorted([len_a1, len_a2]),
           "now=%s want=%s" % (imgs, [len_a1, len_a2]))

        # ---- 竞态：连点两块画布，以最后一次为准 ----
        pg.evaluate("(o) => { SNC_TEST_API.openBoard(o.a); SNC_TEST_API.openBoard(o.b); }",
                    {"a": id_a, "b": id_b})
        pg.wait_for_timeout(1500)
        act = [x for x in state() if x["active"]]
        ok("连点两块画布后停在最后一次点的画布 B",
           len(act) == 1 and act[0]["id"] == id_b, str(act))
        ok("画布 B 也补好了原图", bool(act) and act[0]["withImg"] == 2, str(act))

        # ---- 反复开关不写重复分片 ----
        for _ in range(3):
            pg.evaluate("(id) => SNC_TEST_API.openBoard(id)", id_a)
            pg.wait_for_timeout(300)
            pg.evaluate("(id) => SNC_TEST_API.openBoard(id)", id_b)
            pg.wait_for_timeout(300)
        save()
        keys3 = pg.evaluate(CHUNK_KEYS_JS) or []
        ok("反复开关不产生重复分片", len(keys3) == 4, "chunks=%d" % len(keys3))

        ok("全程无 pageerror", not errs, str(errs[:3]))

        pg.screenshot(path=str(ROOT / "mock" / "shots33.png"), full_page=False)
        b.close()

    srv.shutdown()
    bad = [c for c in checks if not c["ok"]]
    print("\n%d/%d 通过" % (len(checks) - len(bad), len(checks)))
    (ROOT / "mock" / "shots33.json").write_text(
        json.dumps(checks, ensure_ascii=False, indent=2), encoding="utf-8")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
