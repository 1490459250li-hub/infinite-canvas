# -*- coding: utf-8 -*-
"""v3.8.25 压测：随机 30 张卡 / 随机父子关系，整理 3 轮都必须无重叠。

检查两件事：
1. 任意两张卡的矩形不相交；
2. 每个非根节点的中心与父节点中心的水平距离不超过「父宽/2 + 子宽/2」
   （只是防明显歪树，不要求单链以外完全对齐）。
"""
import base64
import functools
import http.server
import json
import pathlib
import random
import socketserver
import struct
import threading
import zlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
PORT = 8794


def png_b64(w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    blob = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) +
            chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    return base64.b64encode(blob).decode()


IMG = "data:image/png;base64," + png_b64(48, 36, (60, 78, 100))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(PROTO))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def make_nodes(seed, n=30):
    rnd = random.Random(seed)
    out = []
    for i in range(n):
        w = rnd.choice([180, 200, 260, 320, 420])
        h = rnd.choice([150, 200, 236, 300])
        out.append({"label": "N%02d" % i, "w": w, "h": h, "parent": None})
    for i in range(6, n):
        out[i]["parent"] = rnd.randrange(0, i)
    return out


def main():
    serve()
    all_ok = True
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.route("**/api/**", lambda r: r.fulfill(
            status=200, content_type="application/json", body='{"ok":true}'))
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(700)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=1500)
            except Exception:
                pass
        pg.wait_for_timeout(300)

        for round_no in range(3):
            nodes = make_nodes(round_no + 7)
            pg.evaluate("""(arg) => {
              SNC_TEST_API.nodes().length = 0;
              const ids = [];
              arg.nodes.forEach(n => {
                const id = SNC_TEST_API.addImage({dataUrl: arg.img, label: n.label,
                  w: n.w, h: n.h, x: 0, y: 0, paint: false});
                ids.push(id);
              });
              arg.nodes.forEach((n, i) => {
                if (n.parent == null) return;
                const node = SNC_TEST_API.nodes().find(x => x.id === ids[i]);
                node.derivedFrom = ids[n.parent];
              });
              SNC_TEST_API.render();
            }""", {"nodes": nodes, "img": IMG})

            pg.locator("#sncTidyBtn").click()
            pg.wait_for_timeout(400)

            res = pg.evaluate("""() => {
              const ns = SNC_TEST_API.nodes();
              const ov = [];
              for (let i = 0; i < ns.length; i++) {
                for (let j = i + 1; j < ns.length; j++) {
                  const a = ns[i], b = ns[j];
                  const ix = Math.min(a.x+a.w, b.x+b.w) - Math.max(a.x, b.x);
                  const iy = Math.min(a.y+a.h, b.y+b.h) - Math.max(a.y, b.y);
                  if (ix > 0 && iy > 0) ov.push({a: a.label, b: b.label, ix, iy});
                }
              }
              let maxSkew = 0, worst = "";
              ns.forEach(n => {
                if (!n.derivedFrom) return;
                const p = ns.find(x => x.id === n.derivedFrom);
                if (!p) return;
                const dc = Math.abs((n.x + n.w/2) - (p.x + p.w/2));
                const limit = p.w/2 + n.w/2;
                if (dc > limit && dc > maxSkew) { maxSkew = dc; worst = n.label; }
              });
              return {n: ns.length, overlaps: ov, maxSkew, worst};
            }""")
            ok = len(res["overlaps"]) == 0
            all_ok = all_ok and ok
            print("round", round_no, "nodes", res["n"], "overlaps", len(res["overlaps"]),
                  "maxSkew", res["maxSkew"], res["worst"], "OK" if ok else "FAIL")
            for o in res["overlaps"][:5]:
                print("   ", o)

        print("ERRORS:", errs[:4] if errs else "none")
        print("RESULT", "OK" if all_ok else "FAIL")
        b.close()


if __name__ == "__main__":
    main()
