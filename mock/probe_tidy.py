# -*- coding: utf-8 -*-
"""v3.8.25 诊断：整理画布后是否重叠 / 父子是否对齐。

只测布局，不请求模型：造 14 张带 derivedFrom 的卡，点「整理画布」，
直接读 state.nodes 的矩形做两两相交检查，并打印每棵树的缩进。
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
PORT = 8791


def png_b64(w, h, rgb):
    raw = b"".join(b"\x00" + bytes(rgb) * w for _ in range(h))

    def chunk(tag, data):
        return (struct.pack(">I", len(data)) + tag + data +
                struct.pack(">I", zlib.crc32(tag + data) & 0xffffffff))

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)
    blob = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) +
            chunk(b"IDAT", zlib.compress(raw, 9)) + chunk(b"IEND", b""))
    return base64.b64encode(blob).decode()


IMG = "data:image/png;base64," + png_b64(64, 48, (66, 84, 108))


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def serve():
    handler = functools.partial(Quiet, directory=str(PROTO))
    socketserver.TCPServer.allow_reuse_address = True
    srv = socketserver.TCPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


# 根 → 子 的树（label, w, h, children）
TREES = [
    ("A", 260, 200, [
        ("A1", 260, 200, [("A1a", 200, 260), ("A1b", 260, 200)]),
        ("A2", 320, 180, [("A2a", 260, 200)]),
        ("A3", 200, 300, []),
    ]),
    ("B", 420, 236, [
        ("B1", 260, 200, [("B1a", 260, 200), ("B1b", 260, 200), ("B1c", 260, 200)]),
    ]),
    ("C", 200, 260, [
        ("C1", 260, 200, []),
        ("C2", 260, 200, []),
    ]),
    ("D", 260, 200, []),
    ("E", 260, 200, [
        ("E1", 260, 200, [("E1a", 260, 200)]),
        ("E2", 260, 200, [("E2a", 260, 200)]),
    ]),
]


def main():
    serve()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900})
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))

        pg.route("**/api/**", lambda r: r.fulfill(
            status=200, content_type="application/json", body='{"ok":true}'))
        pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
        pg.wait_for_timeout(700)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=1500)
            except Exception:
                pass
        pg.wait_for_timeout(400)

        made = pg.evaluate("""(T) => {
          const out = {};
          function add(label, w, h) {
            out[label] = SNC_TEST_API.addImage({dataUrl: T, label: label, prompt: label,
              w: w, h: h, x: 0, y: 0, paint: false});
            return out[label];
          }
          const trees = """ + json.dumps(TREES) + """;
          function walk(node, parentId) {
            const id = add(node[0], node[1], node[2]);
            if (parentId) {
              const n = SNC_TEST_API.nodes().find(x => x.id === id);
              n.derivedFrom = parentId;
              n.from = [parentId];
            }
            (node[3] || []).forEach(c => walk(c, id));
          }
          trees.forEach(t => walk(t, null));
          SNC_TEST_API.render();
          return out;
        }""", IMG)

        pg.locator("#sncTidyBtn").click()
        pg.wait_for_timeout(600)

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
          const kids = {};
          ns.forEach(n => { if (n.derivedFrom) (kids[n.derivedFrom] = kids[n.derivedFrom] || []).push(n); });
          const rows = ns.map(n => ({
            id: n.id, label: n.label, x: n.x, y: n.y, w: n.w, h: n.h,
            parent: (ns.find(p => p.id === n.derivedFrom) || {}).label || "",
            dxCenter: n.derivedFrom ? (() => {
              const p = ns.find(q => q.id === n.derivedFrom);
              return Math.round((n.x + n.w/2) - (p.x + p.w/2));
            })() : null
          }));
          return {count: ns.length, overlaps: ov, rows: rows};
        }""")

        print("节点数:", res["count"])
        print("重叠对数:", len(res["overlaps"]))
        for o in res["overlaps"][:20]:
            print("  OVERLAP", o)
        print("\n树:")
        for r in sorted(res["rows"], key=lambda z: (z["y"], z["x"])):
            print("  %-4s %-4s x=%-6d y=%-6d w=%-4d h=%-4d dc=%s" %
                  (r["label"], r["parent"], r["x"], r["y"], r["w"], r["h"], r["dxCenter"]))
        if errs:
            print("\n页面错误:")
            for e in errs[:10]:
                print(" ", e)
        pg.screenshot(path=str(ROOT / "mock" / "shots25" / "tidy-probe.png"))
        b.close()


if __name__ == "__main__":
    main()
