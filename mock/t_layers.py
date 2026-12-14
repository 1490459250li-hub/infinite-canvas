import base64, json, sys
sys.path.insert(0, r"E:\无限画布\proto")
import server

captured = {}


class R:
    status_code = 200
    text = ""

    def json(self):
        parts = [{"inlineData": {"mimeType": "image/png", "data": base64.b64encode(b"L%d" % i).decode()}}
                 for i in range(4)]
        return {"candidates": [{"content": {"parts": parts}, "finishReason": "STOP"}],
                "usageMetadata": {"totalTokenCount": 4000}}


def fake_post(url, headers=None, data=None, timeout=None):
    captured["body"] = json.loads(data)
    return R()


server.requests.post = fake_post
PNG = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4"
       "2mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
E = [x for x in server.provider_spec("google")["image"] if x["key"] == "nano-banana-3"][0]
req = {"prompt": "拆分画面里的主要视觉元素；文字图层尽量独立，方便二次编辑",
       "images": [PNG], "ratio": "auto", "res": 2048, "fmt": "png", "mask": "",
       "extend": False, "size_mode": "auto", "think": "", "layers": True,
       "layer_max": 6, "layer_ocr": True, "background": "", "svg": False, "upscale": False}
out = server.render_google("k", E, req)
gc = captured["body"]["generationConfig"]
print("ok:", out.get("ok"), "| layers:", len(out.get("layers") or []))
print("imageConfig:", json.dumps(gc.get("imageConfig"), ensure_ascii=False))
print("thinking:", gc.get("thinkingConfig"))
text = captured["body"]["contents"][0]["parts"][0]["text"]
print("提示词含层数:", "4 个" in text or "6 个" in text)
print("分层返回的 name:", [L["name"] for L in (out.get("layers") or [])][:4])
