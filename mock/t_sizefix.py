import base64, json, struct, sys, zlib
sys.path.insert(0, r"E:\无限画布\proto")
import server

captured = {}


def png_bytes(w, h):
    def chunk(t, d):
        c = t + d
        return struct.pack(">I", len(d)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)
    raw = b"".join(b"\x00" + b"\xc8\x5a\x3c" * w for _ in range(h))
    return (b"\x89PNG\r\n\x1a\n"
            + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(raw, 6)) + chunk(b"IEND", b""))


PNG = "data:image/png;base64," + base64.b64encode(png_bytes(4096, 2304)).decode()


class R:
    status_code = 200
    text = ""

    def json(self):
        return {"candidates": [{"content": {"parts": [
            {"inlineData": {"mimeType": "image/png", "data": "QUJD"}}]}, "finishReason": "STOP"}]}


def fake_post(url, headers=None, data=None, timeout=None):
    captured["body"] = json.loads(data)
    return R()


server.requests.post = fake_post
E = [x for x in server.provider_spec("google")["image"] if x["key"] == "nano-banana-3"][0]


def run(label, **kw):
    base = {"prompt": "测试", "images": [], "ratio": "auto", "res": 2048, "fmt": "png",
            "mask": "", "extend": True, "size_mode": "", "think": "", "layers": False,
            "layer_max": None, "layer_ocr": False, "background": "", "svg": False,
            "upscale": False, "res_auto": False}
    base.update(kw)
    captured.clear()
    out = server.render_google("k", E, base)
    gc = (captured.get("body") or {}).get("generationConfig") or {}
    print("==", label, "| ok:", out.get("ok"))
    print("   imageConfig:", json.dumps(gc.get("imageConfig") or {}, ensure_ascii=False))


run("原图(0)+自动+8K底图", images=[PNG], res=0, res_auto=True)
run("2K+自动+8K底图", images=[PNG], res=2048)
run("4K+自动+8K底图", images=[PNG], res=4096)
run("2K+自动+纯文生图", images=[], res=2048)
run("原图+自动+纯文生图", images=[], res=0, res_auto=True)
