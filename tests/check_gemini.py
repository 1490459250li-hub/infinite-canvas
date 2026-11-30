# -*- coding: utf-8 -*-
"""Gemini 调用链路自检（离线，不消耗任何额度）。

把 requests.post / requests.get 替换成桩，逐项验证：
  1. 四个图像模型的 URL、请求体、imageConfig、thinkingConfig
  2. Lite 模型不传 imageSize（避免参数错）
  3. 蒙版是否作为额外输入图 + 说明一起发
  4. 返回解析（inlineData / inline_data 两种写法、安全拦截、无图）
  5. 密钥无效（Gemini 回 400 API_KEY_INVALID）的文案
  6. 文本润色：Gemini 4 不再发 temperature
  7. /v1beta/models 的 "models/xxx" 前缀是否被剥掉（检测面板依赖它）
"""
import base64
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "proto"))
import server  # noqa: E402

PNG = base64.b64encode(
    b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
).decode()
DATA_URL = "data:image/png;base64," + PNG

failures = []
checks = 0


def ok(cond, label, detail=""):
    global checks
    checks += 1
    if cond:
        print("  PASS  " + label)
    else:
        print("  FAIL  " + label + ("  <- " + str(detail) if detail else ""))
        failures.append(label)


class Resp:
    def __init__(self, status=200, payload=None, text=None):
        self.status_code = status
        self._payload = payload
        self.text = text if text is not None else json.dumps(payload or {}, ensure_ascii=False)

    def json(self):
        if self._payload is None:
            raise ValueError("not json")
        return self._payload


captured = {}


def install_post(handler):
    def fake(url, **kw):
        captured["url"] = url
        captured["headers"] = kw.get("headers") or {}
        body = kw.get("data")
        captured["body"] = json.loads(body) if body else None
        return handler(url, captured["body"], kw)
    server.requests.post = fake


def image_ok():
    return Resp(200, {
        "candidates": [{"content": {"parts": [
            {"text": "这里是一张图"},
            {"inlineData": {"mimeType": "image/png", "data": PNG}},
        ]}, "finishReason": "STOP"}],
        "usageMetadata": {"promptTokenCount": 12, "candidatesTokenCount": 1290,
                          "totalTokenCount": 1302},
    })


def base_req(**kw):
    req = {"prompt": "把台阶换成花岗岩", "images": [], "ratio": "16:9", "res": 2048,
           "fmt": "png", "mask": "", "extend": True, "size_mode": "", "think": ""}
    req.update(kw)
    return req


print("=== 1. 四个图像模型的请求构造 ===")
for entry in server.PROVIDER_SPECS["google"]["image"]:
    install_post(lambda u, b, kw: image_ok())
    r = server.render_google("KEY", entry, base_req())
    body = captured["body"] or {}
    gc = body.get("generationConfig") or {}
    url = captured["url"]
    ok(r.get("ok") is True, "%s 调用成功" % entry["id"], r)
    ok(url.endswith("/models/%s:generateContent" % entry["id"]),
       "%s URL 正确" % entry["id"], url)
    ok(url.startswith("https://generativelanguage.googleapis.com/v1beta/"),
       "%s 走 Developer API 端点" % entry["id"], url)
    ok(captured["headers"].get("x-goog-api-key") == "KEY",
       "%s 用 x-goog-api-key 头" % entry["id"], captured["headers"])
    ok(gc.get("responseModalities") == ["TEXT", "IMAGE"],
       "%s 声明返回文本+图片" % entry["id"], gc)
    ok((gc.get("imageConfig") or {}).get("aspectRatio") == "16:9",
       "%s 透传比例" % entry["id"], gc.get("imageConfig"))
    if int(entry.get("max_side") or 0) > 1024:
        ok((gc.get("imageConfig") or {}).get("imageSize") == "2K",
           "%s 传 imageSize=2K" % entry["id"], gc.get("imageConfig"))
    else:
        ok("imageSize" not in (gc.get("imageConfig") or {}),
           "%s 不传 imageSize（只出 1K）" % entry["id"], gc.get("imageConfig"))
    ok("thinkingConfig" not in gc,
       "%s 默认不发 thinkingConfig" % entry["id"], gc)

print("=== 2. 细节推理开关 ===")
entry = server.PROVIDER_SPECS["google"]["image"][0]
for val, want in (("high", "high"), ("minimal", "minimal"), ("bogus", None), ("", None)):
    install_post(lambda u, b, kw: image_ok())
    server.render_google("KEY", entry, base_req(think=val))
    tc = ((captured["body"] or {}).get("generationConfig") or {}).get("thinkingConfig")
    ok((tc or {}).get("thinkingLevel") == want,
       "think=%r -> %r" % (val, want), tc)
lite = [e for e in server.PROVIDER_SPECS["google"]["image"] if not e.get("think")][0]
install_post(lambda u, b, kw: image_ok())
server.render_google("KEY", lite, base_req(think="high"))
tc = ((captured["body"] or {}).get("generationConfig") or {}).get("thinkingConfig")
ok(tc is None, "不支持思考的模型即便前端传 high 也不发", tc)

print("=== 3. 蒙版 ===")
install_post(lambda u, b, kw: image_ok())
server.render_google("KEY", entry, base_req(images=[DATA_URL], mask=DATA_URL))
parts = ((captured["body"] or {}).get("contents") or [{}])[0].get("parts") or []
inline = [p for p in parts if "inline_data" in p or "inlineData" in p]
ok(len(inline) == 2, "原图 + 蒙版两张一起发", len(inline))
ok(any("蒙版" in str(p.get("text", "")) for p in parts), "带蒙版使用说明")
ok(entry.get("mask") is True, "NB 2.1 标记支持蒙版")

print("=== 4. 返回解析 ===")
cases = [
    ("inlineData 驼峰", Resp(200, {"candidates": [{"content": {"parts": [
        {"inlineData": {"mimeType": "image/jpeg", "data": PNG}}]}}]}), True, "jpeg"),
    ("inline_data 下划线", Resp(200, {"candidates": [{"content": {"parts": [
        {"inline_data": {"mime_type": "image/webp", "data": PNG}}]}}]}), True, "webp"),
]
for label, resp, want_ok, want_fmt in cases:
    install_post(lambda u, b, kw, r=resp: r)
    r = server.render_google("KEY", entry, base_req())
    ok(r.get("ok") is want_ok, label + " 解析成功", r)
    ok(r.get("format") == want_fmt, label + " 格式=" + want_fmt, r.get("format"))

install_post(lambda u, b, kw: Resp(200, {"candidates": [{"content": {"parts": [
    {"text": "抱歉，我不能"}]}, "finishReason": "SAFETY"}]}))
r = server.render_google("KEY", entry, base_req())
ok(r.get("ok") is False and "安全策略" in r.get("error", ""), "安全拦截提示", r)

print("=== 5. 错误分类 ===")
err = Resp(400, {"error": {"code": 400, "status": "INVALID_ARGUMENT",
                           "message": "API key not valid. Please pass a valid API key.",
                           "details": [{"reason": "API_KEY_INVALID"}]}})
install_post(lambda u, b, kw: err)
r = server.render_google("KEY", entry, base_req())
print("      密钥无效 -> code=%s msg=%s" % (r.get("code"), r.get("error")))
ok(r.get("ok") is False, "无效 Key 被识别为失败")
ok("API key" in r.get("error", "") or "密钥" in r.get("error", ""),
   "无效 Key 文案提到密钥问题", r.get("error"))

for status, label in ((429, "限流"), (500, "服务异常"), (404, "模型不存在")):
    install_post(lambda u, b, kw, s=status: Resp(s, {"error": {"message": "x"}}))
    r = server.render_google("KEY", entry, base_req())
    ok(r.get("ok") is False, "%s 被识别为失败" % label, r.get("code"))

print("=== 6. 文本润色（Gemini 4 不发 temperature）===")
def text_ok(url, body, kw):
    return Resp(200, {"candidates": [{"content": {"parts": [{"text": "改好的提示词"}]}}],
                      "usageMetadata": {"promptTokenCount": 30, "candidatesTokenCount": 20,
                                        "totalTokenCount": 50}})
for model in ("gemini-4-hydrogen", "gemini-4-neon", "gemini-4-argon", "gemini-4-carbon"):
    install_post(text_ok)
    r = server.polish_with("google", "KEY", model, "一个房子", "参考图")
    gc = (captured["body"] or {}).get("generationConfig") or {}
    ok(r.get("ok") is True and r.get("text") == "改好的提示词", "%s 润色成功" % model, r)
    ok("temperature" not in gc, "%s 不发 temperature" % model, gc)
    ok(gc.get("maxOutputTokens") == 1800, "%s 限制输出长度" % model, gc)

print("=== 7. /v1beta/models 前缀剥离 ===")
def models_ok(url, **kw):
    return Resp(200, {"models": [
        {"name": "models/gemini-4-hydrogen"},
        {"name": "models/gemini-nano-banana-2.1"},
        {"name": "models/text-embedding-004"},
    ]})
server.requests.get = models_ok
probe = server.probe_provider("google", "KEY")
ok(probe.get("ok") is True, "模型清单读取成功", probe)
ok("gemini-4-hydrogen" in (probe.get("models") or []), "剥掉 models/ 前缀", probe.get("models"))
ok(all(not m.startswith("models/") for m in (probe.get("models") or [])),
   "清单里没有残留前缀")

print("=== 8. 计价表覆盖 ===")
for e in server.PROVIDER_SPECS["google"]["image"]:
    ok(e["id"] in server.GOOGLE_IMAGE_PRICE, "%s 有单价" % e["id"], list(server.GOOGLE_IMAGE_PRICE))
for t in server.PROVIDER_SPECS["google"]["text"]:
    ok(t["id"] in server.TEXT_TOKEN_PRICE, "%s 有单价" % t["id"], list(server.TEXT_TOKEN_PRICE))

print()
print("checks=%d failures=%d" % (checks, len(failures)))
if failures:
    print("FAILED:", failures)
    sys.exit(1)
print("ALL PASS")
