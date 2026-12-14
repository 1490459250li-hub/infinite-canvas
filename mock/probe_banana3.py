# -*- coding: utf-8 -*-
"""Nano Banana 3 模型 ID 探测（2026-12-11）。

为什么需要这个脚本：Google 12/08 发布了 Nano Banana 3，但官方文档只写"通过 Gemini API"，
第三方资料给的 id 是 `gemini-nano-banana-3`，而它底座是 Gemini 3.6 Flash，id 也可能是
`gemini-3.6-flash-image`。两个都试一遍最省事。

用法（在 E:\\无限画布 下，用带 playwright 的那个 python，或任意 python3）：

    <python> mock/probe_banana3.py                # 只列模型，不发生成请求（不花钱）
    <python> mock/probe_banana3.py --gen          # 列完之后真的各出一张 1K 图验证（花钱）

密钥从 `%LOCALAPPDATA%\\SenseNovaCanvas\\.env` 里读（和软件同一份，机器码解密），
脚本只打印掩码，不会把明文 key 打到屏幕上。
"""
import base64
import json
import os
import pathlib
import sys
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "proto"))
import server  # noqa: E402

CANDIDATES = [
    "gemini-nano-banana-3",
    "gemini-3.6-flash-image",
    "gemini-nano-banana-3-preview",
]

BASE = "https://generativelanguage.googleapis.com/v1beta"


def call(url, payload=None, timeout=180):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request(
        url, data=data,
        headers={"Content-Type": "application/json", "Accept": "application/json"},
        method="POST" if data else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    gen = "--gen" in sys.argv
    keys = server.load_keys("google")
    if not keys:
        print("没有 Google 密钥。请先在软件的「设置 → 模型通道」里填一把 Google key。")
        return 2
    key = keys[0]["key"]
    print("Google 密钥：%s（共 %d 把）" % (keys[0]["mask"], len(keys)))

    # 1) 列出所有图像类模型，拿到真实 id 清单
    try:
        d = call(BASE + "/models?pageSize=1000&key=" + urllib.parse.quote(key), timeout=40)
    except Exception as exc:  # noqa: BLE001
        print("列模型失败：%s: %s" % (type(exc).__name__, str(exc)[:200]))
        print("多半是网络/代理问题：确认能打开 generativelanguage.googleapis.com。")
        return 1

    names = [m.get("name", "").split("/")[-1] for m in d.get("models", [])]
    print("接口共返回 %d 个模型。" % len(names))
    hits = sorted(n for n in names if ("image" in n) or ("banana" in n))
    print("\n图像相关模型：")
    for n in hits:
        print("   ", n)
    if not hits:
        print("    （一个都没有——这把 key 可能没开通图像权限）")

    # 2) 判断候选 id 在不在清单里
    print("\n候选 ID 核对：")
    for c in CANDIDATES:
        here = c in names
        print("   %-32s %s" % (c, "在清单里 ✓" if here else "不在清单里"))

    ok = [c for c in CANDIDATES if c in names]
    if not ok:
        print("\n没找到已知候选。请把上面「图像相关模型」里最新的那个名字告诉我，我按它改配置。")
        if not gen:
            return 0
        ok = CANDIDATES[:1]

    # 3) 可选：真发一次 1K 请求，确认能出图
    if gen:
        prompt = "A single red apple on a white table, product photo, soft light"
        for model in ok:
            url = "%s/models/%s:generateContent?key=%s" % (BASE, model, urllib.parse.quote(key))
            payload = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseModalities": ["IMAGE"],
                    "imageConfig": {"aspectRatio": "1:1", "imageSize": "1K"},
                },
            }
            try:
                r = call(url, payload, timeout=180)
                blob = ""
                for cand in r.get("candidates", []):
                    for part in cand.get("content", {}).get("parts", []):
                        inline = part.get("inlineData") or part.get("inline_data")
                        if inline and inline.get("data"):
                            blob = inline["data"]
                if blob:
                    out = ROOT / "mock" / ("banana3_%s.png" % model.replace("/", "_"))
                    out.write_bytes(base64.b64decode(blob))
                    print("   %-32s 出图成功 → %s" % (model, out.name))
                else:
                    txt = json.dumps(r, ensure_ascii=False)[:200]
                    print("   %-32s 返回里没有图：%s" % (model, txt))
            except Exception as exc:  # noqa: BLE001
                body = ""
                try:
                    body = exc.read().decode("utf-8", "ignore")[:200]
                except Exception:  # noqa: BLE001
                    pass
                print("   %-32s 失败：%s %s" % (model, type(exc).__name__, body or str(exc)[:160]))
    else:
        print("\n（没加 --gen，所以没发生成请求，没花钱。确认 id 后加 --gen 可各出一张 1K 图验证。）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
