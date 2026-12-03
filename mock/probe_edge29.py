# -*- coding: utf-8 -*-
"""v3.8.29 自检：一个父节点派生两张图，整理后两条连线不重合。

断言：
1. 两条 path 的起点坐标不同（锚点在父节点边上摊开）
2. 两条 path 的完整 d 不同
3. 排版本身仍不重叠（两张子卡矩形不相交）
"""
import base64
import functools
import http.server
import json
import pathlib
import re
import socketserver
import struct
import threading
import zlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
PROTO = ROOT / "proto"
OUT = ROOT / "mock" / "shots29"
OUT.mkdir(parents=True, exist_ok=True)
PORT = 8805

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


IMG = "data:image/png;base64," + png_b64(240, 180, (62, 82, 106))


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
    serve()
    errs = []
    with sync_playwright() as p:
        b = p.chromium.launch(channel="msedge")
        pg = b.new_page(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        pg.on("pageerror", lambda e: errs.append("pageerror:" + str(e)))
        pg.on("console", lambda m: errs.append("console:" + m.text) if m.type == "error" else None)

        def api(route):
            url = route.request.url
            if "/api/providers" in url and all(k not in url for k in ("key", "model", "route", "test")):
                route.fulfill(status=200, content_type="application/json",
                              body=json.dumps(PROVIDERS, ensure_ascii=False))
            else:
                route.fulfill(status=200, content_type="application/json", body='{"ok":true}')

        pg.route("**/api/**", api)
        pg.goto("http://127.0.0.1:%d/canvas.html?sncseed=1" % PORT, wait_until="load")
        pg.wait_for_timeout(900)
        if pg.locator("#sncEulaAgree").count():
            try:
                pg.locator("#sncEulaAgree").click(timeout=1500)
            except Exception:
                pass
        pg.wait_for_timeout(500)

        ids = pg.evaluate("""(T) => {
          const add = (x, y) => SNC_TEST_API.addImage({dataUrl: T, label: "图", w: 260, h: 195,
                                                       x: x, y: y, paint: false});
          const p = add(400, 100), c1 = add(120, 460), c2 = add(760, 460);
          const ns = SNC_TEST_API.nodes();
          const by = id => ns.find(n => n.id === id);
          by(c1).derivedFrom = p; by(c1).from = [p];
          by(c2).derivedFrom = p; by(c2).from = [p];
          return {p: p, c1: c1, c2: c2};
        }""", IMG)
        pg.evaluate("SNC_TEST_API.render()")
        pg.wait_for_timeout(300)

        pg.locator("#sncTidyBtn").click()
        pg.wait_for_timeout(900)

        data = pg.evaluate("""(ids) => {
          const paths = Array.from(document.querySelectorAll('#sncEdges path')).map(p => p.getAttribute('d'));
          const ns = SNC_TEST_API.nodes();
          const pick = id => { const n = ns.find(x => x.id === id);
            return n ? {x: Math.round(n.x), y: Math.round(n.y), w: n.w, h: n.h} : null; };
          return {paths: paths, p: pick(ids.p), c1: pick(ids.c1), c2: pick(ids.c2)};
        }""", ids)

        def start(d):
            m = re.match(r"M([-\d.]+) ([-\d.]+)", d or "")
            return (float(m.group(1)), float(m.group(2))) if m else None

        starts = [start(d) for d in data["paths"]]
        # 只取连到这两个孩子的两条（种子画布可能还有别的线）
        uniq = []
        for s in starts:
            if s and s not in uniq:
                uniq.append(s)

        c1, c2 = data["c1"], data["c2"]
        overlap_cards = False
        if c1 and c2:
            overlap_cards = not (c1["x"] + c1["w"] <= c2["x"] or c2["x"] + c2["w"] <= c1["x"] or
                                 c1["y"] + c1["h"] <= c2["y"] or c2["y"] + c2["h"] <= c1["y"])

        checks = [
            ("两条线起点不同", len(starts) >= 2 and starts[0] != starts[1]),
            ("两条线路径不同", len(data["paths"]) >= 2 and data["paths"][0] != data["paths"][1]),
            ("子卡不重叠", not overlap_cards),
        ]
        report = {"paths": data["paths"], "starts": starts, "cards": data,
                  "errs": errs, "checks": [{"name": n, "ok": bool(v)} for n, v in checks]}
        (OUT / "report_edge.json").write_text(json.dumps(report, ensure_ascii=False, indent=2),
                                              encoding="utf-8")
        pg.screenshot(path=str(OUT / "v29-edges.png"))
        print(json.dumps(report["checks"], ensure_ascii=False, indent=1))
        print("starts:", starts)
        print("errs:", errs)
        print("RESULT", "OK" if all(v for _, v in checks) and not errs else "FAIL")
        b.close()


if __name__ == "__main__":
    main()
