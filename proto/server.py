#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""无限画布 · 本地桥接服务（多供应商）。

为什么要这个进程
----------------
canvas.html 是纯静态页面，不能直接调 token.sensenova.cn，也不该持有 key。
本进程做两件事：

  1. 用 http://127.0.0.1:<port> 提供页面（canvas.html）
  2. 暴露 /api/* ，把生成请求转发给 SenseNova，把 base64 结果回抛给页面

key 只存在于本机 .env 与服务内存中：不进页面、不进 URL、不写日志。

用法
----
    python server.py                     # 8000 端口 + 内嵌窗口
    python server.py --port 8080 --open  # 换端口，用默认浏览器
    python server.py --window app        # 无边框 Edge 窗口
    python server.py --self-test         # 起窗即关，验证链路

接口
----
    GET  /api/health     -> {"ok":true,"keyPresent":bool,"key":"sk-xxx...abcd", models:...}
    GET  /api/models     -> 账号可用模型（图片 / 文本分列）
    POST /api/config     -> 写入 .env          {"apiKey","model"}
    POST /api/config/clear
    POST /api/verify     -> 用 /v1/models 鉴权，不消耗出图额度
    POST /api/polish     -> 文本模型润色提示词，不消耗出图额度
    POST /api/generate   -> {"ok":true,"b64":...,"size":...,"latencyMs":...}
    GET  /api/update/check -> 读 exe 同目录 update.json 版本清单
    GET  /api/logs/open   -> 打开日志文件夹（排障入口）
    GET  /api/logs/tail   -> 最近 180 行日志
"""

from __future__ import annotations

import argparse
import base64
import errno
import hashlib
import hmac
import io
import json
import math
import mimetypes
import os
import re
import secrets
import shlex
import shutil
import socket
import stat
import struct
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote as _url_quote, unquote, urlparse

try:
    import platform_os
except ImportError:  # pragma: no cover
    from . import platform_os  # type: ignore[no-redef]

# v3.7.4：requests 是启动链上最重的一块（本机实测 import 一次 612 ms，
# 占 Python 侧启动时间的四分之一），而它只在真要发 HTTP 时才用得上。
# 做法是放一个惰性代理在模块全局名上：第一次 `requests.xxx` 才真的 import，
# 并把真模块写回全局名，之后所有调用点零开销 —— 下面 36 处一行都不用改。
#
# 别用模块级 __getattr__（PEP 562）：它只接 `server.requests` 这种属性访问，
# 函数体里的裸名 `requests` 走的是 LOAD_GLOBAL，根本不会触发它。
import importlib

_REQ = {"mod": None}


def ensure_requests():
    """按需导入 requests；成功后把真模块顶替掉代理，后续找名字就是直接命中。"""
    if _REQ["mod"] is not None:
        return _REQ["mod"]
    try:
        mod = importlib.import_module("requests")
    except ImportError:
        sys.stderr.write("missing dependency: pip install requests\n")
        raise SystemExit(1)
    _REQ["mod"] = mod
    globals()["requests"] = mod
    return mod


class _LazyRequests(object):
    """requests 的占位代理：任何读写都先确保模块已加载，再转发过去。

    读要转发（`requests.post(...)`），写也要转发 —— 测试常靠
    `server.requests.post = fake` 打桩，代理要跟真模块一样能被改。
    """

    __slots__ = ()

    def __getattr__(self, name):
        return getattr(ensure_requests(), name)

    def __setattr__(self, name, value):
        setattr(ensure_requests(), name, value)

    def __repr__(self):
        return "<requests 未加载>" if _REQ["mod"] is None else "<requests>"


requests = _LazyRequests()


APP_NAME = "无限画布"
BASE = "https://token.sensenova.cn/v1"

# 图片模型：用真实 key 逐个打过 /images/generations 验证过的一共只有这两个
#   sensenova-u1.5-fast -> 200
#   sensenova-u1.5-lite -> 200
# 其余 6 个（deepseek / glm / kimi / sensenova-6.8）是文本模型，图片接口一律
# 404 model is not found。它们不是没用：提示词润色走的就是它们的
# /v1/chat/completions，所以界面上必须把它们列出来，但要标清能力。
IMAGE_MODELS = {
    "fast": {
        "id": "sensenova-u1.5-fast",
        "label": "U1.5 Fast",
        "note": "速度优先，适合快速迭代",
        "badge": "快",
    },
    "lite": {
        "id": "sensenova-u1.5-lite",
        "label": "U1.5 Lite",
        "note": "质量优先，复杂指令与参考图编辑更稳",
        "badge": "稳",
    },
}
MODELS = {k: v["id"] for k, v in IMAGE_MODELS.items()}
MODEL_NOTE = {k: v["note"] for k, v in IMAGE_MODELS.items()}

# /v1/models 在极少数情况下会超时或 401；兜底清单来自本机真实探测结果，
# 保证界面不会因为一次网络抖动就变成空列表。
FALLBACK_TEXT_MODELS = [
    "sensenova-6.8-flash",
    "sensenova-6.8-flash-lite",
    "deepseek-v4-flash",
    "deepseek-flash",
    "glm-5.3",
    "glm-5.2",
    "kimi-k3",
]

# SenseNova 静态兜底视觉能力：仅明确支持看图的 6.8 Flash 系列默认标 True，
# 其余纯文本模型（DeepSeek / GLM / Kimi 商汤托管档）默认 False，若 /v1/models
# 动态返回 input_modalities 含 image 则以实测为准。
SENSENOVA_VISION_MODELS = {
    "sensenova-6.8-flash",
    "sensenova-6.8-flash-lite",
}

# 文本模型排序：先小快模型，润色提示词不需要最强推理
TEXT_ORDER = [
    "sensenova-6.8-flash",
    "sensenova-6.8-flash-lite",
    "deepseek-v4-flash",
    "deepseek-flash",
    "glm-5.3",
    "glm-5.2",
    "kimi-k3",
]

VENDOR = (
    ("sensenova", "SenseNova"),
    ("deepseek", "DeepSeek"),
    ("glm", "智谱 GLM"),
    ("kimi", "Kimi"),
)
# v3.7.8：补 1536（Seedream 5.0 官方 1.5K 档）。不在白名单里的 res 会被
# pixel_size() 静默改成 2048，前端即使加了 1.5K 选项也只会拿到 2K 图。
LONG_SIDES = (1024, 1536, 2048, 4096)
OUTPUT_FORMATS = ("png", "jpeg", "webp")

# --------------------------------------------------------------------------
# v3.7.5 · 火山方舟 Agent Plan（套餐）语言模型
# --------------------------------------------------------------------------
# 套餐 Key 与方舟按量 Key 不是同一把，端点也不同：
#   OpenAI 兼容   https://ark.cn-beijing.volces.com/api/plan/v3
#   Anthropic 兼容 https://ark.cn-beijing.volces.com/api/plan
# 这里走 OpenAI 兼容的 /chat/completions，Model Name 用官方给的全小写短名。
# vision 一列来自官方 OpenClaw 配置示例里的 input 能力（text / image）；
# 标 False 的几家（glm-5.3、deepseek-v4-flash / pro）只收文字，润色时会自动
# 去掉图片改走纯文本，不会因为多塞一张图就 400。
# 官方依据：
#   https://www.volcengine.com/docs/ark/agent-plan-personal-other-tools
#   https://www.volcengine.com/docs/ark/agent-plan-personal-openclaw
ARK_PLAN_BASE = "https://ark.cn-beijing.volces.com/api/plan/v3"
ARK_PLAN_TEXT = [
    {"id": "ark-code-latest", "label": "AP · Auto（控制台选模型）", "vision": True,
     "plan": True, "note": "控制台切换目标模型，支持 Auto"},
    {"id": "doubao-seed-evolving", "label": "AP · Doubao Seed Evolving", "vision": True,
     "plan": True, "note": "快速迭代 · 深度思考"},
    {"id": "doubao-seed-2.1-pro", "label": "AP · Doubao Seed 2.1 Pro", "vision": True,
     "plan": True, "note": "进阶 · 1024K 上下文"},
    {"id": "doubao-seed-2.1-lite", "label": "AP · Doubao Seed 2.1 Lite", "vision": True,
     "plan": True, "note": "标准 · 高并发"},
    {"id": "doubao-seed-2.0-mini", "label": "AP · Doubao Seed 2.0 Mini", "vision": True,
     "plan": True, "note": "极速 · 256K 上下文"},
    {"id": "glm-5.3-flash", "label": "AP · GLM-5.3 Flash", "vision": True,
     "plan": True, "note": "原生多模态，支持图片输入"},
    {"id": "glm-5.3", "label": "AP · GLM-5.3", "vision": False,
     "plan": True, "note": "默认开启思考 · 仅文字"},
    {"id": "glm-latest", "label": "AP · GLM Latest", "vision": False,
     "plan": True, "note": "GLM-5.3 别名 · 仅文字"},
    {"id": "deepseek-v4.1-flash", "label": "AP · DeepSeek V4.1 Flash", "vision": True,
     "plan": True, "note": "支持图片输入"},
    {"id": "deepseek-v4.1-flash-economy", "label": "AP · DeepSeek V4.1 Flash Economy",
     "vision": True, "plan": True, "note": "经济档 · 支持图片输入"},
    {"id": "deepseek-v4-flash", "label": "AP · DeepSeek V4 Flash", "vision": False,
     "plan": True, "note": "仅文字"},
    {"id": "deepseek-v4-pro", "label": "AP · DeepSeek V4 Pro", "vision": False,
     "plan": True, "note": "仅文字 · Agent 能力强"},
    {"id": "kimi-k3", "label": "AP · Kimi K3", "vision": True,
     "plan": True, "note": "支持图片输入"},
    {"id": "kimi-k3.1-pro", "label": "AP · Kimi K3.1 Pro", "vision": True,
     "plan": True, "note": "进阶 · 支持图片输入"},
    {"id": "kimi-k2.8-preview", "label": "AP · Kimi K2.8 Preview", "vision": True,
     "plan": True, "note": "预览版 · 支持图片输入"},
]

# --------------------------------------------------------------------------
# v3.0 · 多供应商注册表
# --------------------------------------------------------------------------
# 「谁能出图」不再写死在 /api/generate 里：每家一条记录，包含地址、模型、
# 能力与上限。以后加一家只要往这张表里塞一条 + 写一个 render 函数，
# 前端设置页会自动多出一张卡片（卡片是按这张表渲染的）。
#
# max_side 决定前端分辨率档位：4096 → 原图 / 2K / 4K；1536 → 原图 / 1K / 1.5K。
# mask=True 的供应商走「整图 + 蒙版」真重绘，False 的沿用裁剪回贴。
PROVIDER_ORDER = ("sensenova", "openai", "google", "seedream", "qwen", "minimax", "kling")

PROVIDER_SPECS = {
    "sensenova": {
        "label": "SenseNova",
        "tag": "U1.5",
        "hint": "商汤日日新 · 国内直连，无需代理（U1.6 目前只开源了权重，图像 API 仍只有 U1.5）",
        "base": "https://token.sensenova.cn/v1",
        "key_prefix": "sk-",
        "image": [
            {"key": "fast", "id": "sensenova-u1.5-fast", "label": "U1.5 Fast", "badge": "快",
             "note": "速度优先，适合快速迭代", "max_side": 4096, "mask": False, "max_refs": 5,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
            {"key": "lite", "id": "sensenova-u1.5-lite", "label": "U1.5 Lite", "badge": "稳",
             "note": "质量优先，复杂指令与参考图编辑更稳", "max_side": 4096, "mask": False,
             "max_refs": 5,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
        ],
        "text": [{"id": m, "label": m, "vision": (m in SENSENOVA_VISION_MODELS)}
                 for m in FALLBACK_TEXT_MODELS],
        "text_dynamic": True,
        "caps": {"sizeAuto": True, "promptExtend": True},
    },
    "openai": {
        "label": "OpenAI",
        "tag": "GPT Image 2.6",
        "hint": "ChatGPT 生图 · GPT Image 2.6（2026-11 GA），支持真蒙版重绘",
        "base": "https://api.openai.com/v1",
        "key_prefix": "sk-",
        "image": [
            # 2026-11-04 GA 的 2.6 双档（Sunburst / Flare），编辑保真比 1 代强很多；
            # 尺寸仍按 Image API 的老三档走（1024/1536），别写 2048 —— 会 400。
            {"key": "gpt-image-2.6-sunburst", "id": "gpt-image-2.6-sunburst",
             "label": "GPT Image 2.6 Sunburst", "badge": "新",
             "note": "2026-11 最新 · 跨次编辑保真最好（换背景不掉衣服细节）· 原生支持 mask",
             "max_side": 1536, "mask": True, "max_refs": 5,
             "ratios": ["auto", "1:1", "3:2", "2:3", "16:9", "9:16"]},
            {"key": "gpt-image-2.6-flare", "id": "gpt-image-2.6-flare",
             "label": "GPT Image 2.6 Flare", "badge": "快",
             "note": "同代更快一档 · 适合连续试稿 · 原生支持 mask",
             "max_side": 1536, "mask": True, "max_refs": 5,
             "ratios": ["auto", "1:1", "3:2", "2:3", "16:9", "9:16"]},
            {"key": "gpt-image-2", "id": "gpt-image-2", "label": "GPT Image 2", "badge": "稳",
             "note": "4 月那代 SOTA，价格更低 · 原生支持 mask",
             "max_side": 1536, "mask": True, "max_refs": 5,
             "ratios": ["auto", "1:1", "3:2", "2:3", "16:9", "9:16"]},
        ],
        # 2026-11-17 换代：6.2 分 Astra（旗舰）/ Sol（日常）两档；
        # 4.1-mini 已于 2026-10-14 进入弃用期（2027-01-14 停服），4o-mini 落后两代，
        # 两者都删掉，避免用户在设置里选到「明年就死 / 又贵又旧」的模型。
        "text": [
            {"id": "gpt-6.2-sol", "label": "GPT-6.2 Sol", "vision": True},
            {"id": "gpt-6.2-astra", "label": "GPT-6.2 Astra", "vision": True},
            {"id": "gpt-6.1-terra", "label": "GPT-6.1 Terra", "vision": True},
            {"id": "gpt-6-luna", "label": "GPT-6 Luna", "vision": True},
        ],
        "voice": [
            {"id": "gpt-4o-mini-transcribe", "label": "GPT-4o Mini Transcribe", "badge": "快",
             "note": "OpenAI 新一代低延迟高精度语音转文字，多语种支持好"},
            {"id": "gpt-4o-transcribe", "label": "GPT-4o Transcribe", "badge": "精",
             "note": "高精度档，复杂口音与噪声场景更稳"},
            {"id": "whisper-1", "label": "Whisper-1", "badge": "稳",
             "note": "经典通用转写模型，广泛兼容 OpenAI 及各类兼容接口"},
        ],
        "text_dynamic": False,
        "caps": {"sizeAuto": True, "promptExtend": False},
    },
    "google": {
        "label": "Google",
        "tag": "Gemini 4",
        "hint": "Gemini 4 文本 + Nano Banana 出图 · 最多 14 张参考图；Nano Banana 3 支持 8K / 蒙版 / 透明底 / 分层 SVG / 直接超分",
        "base": "https://generativelanguage.googleapis.com/v1beta",
        "key_prefix": "",
        # v3.10 · 视频：Veo 3.1 的 preview 版已随官方 2026-10-22 关停，
        # 现在走 Gemini Omni（Interactions API，同步返回 base64 MP4）。
        # 实测：POST /v1beta/interactions，3s 360p 约 26s、6.4k tokens。
        "video": [
            {"key": "omni-1-2", "id": "gemini-omni-1.2-flash", "label": "Gemini Omni 1.2",
             "badge": "3–10s", "durations": [3, 4, 5, 6, 8, 10],
             "resolutions": ["360p", "720p", "1080p", "4k"],
             "ratios": ["16:9", "9:16"], "audio": True, "max_images": 3,
             "note": "新一代视频模型 · 同步出片 · 可带参考图"},
            {"key": "omni-1-1", "id": "gemini-omni-1.1-flash", "label": "Gemini Omni 1.1",
             "badge": "3–10s", "durations": [3, 4, 5, 6, 8, 10],
             "resolutions": ["360p", "720p", "1080p", "4k"],
             "ratios": ["16:9", "9:16"], "audio": True, "max_images": 3,
             "note": "上一代 · 同步出片"}
        ],
        "image": [
            # 2026 换代：gemini-2.5-flash-image 已于 2026-10-02 关停（调了必 404）。
            # v3.13.1：将 2026-12-08 发布的 Nano Banana 3（Gemini 3.6 Flash 底座）提至第一位做默认，
            # 完整支持 8K / 蒙版隔离编辑 / 光栅拆层 / 透明底 / 可编辑分层 SVG（image/svg+xml）/ 直接超分。
            {"key": "nano-banana-3", "id": "gemini-nano-banana-3", "label": "Nano Banana 3",
             "badge": "8K", "note": "2026-12 新代 · 蒙版隔离编辑 / 光栅拆层 / 透明底 / 可编辑分层 SVG · 1K/2K 原生，4K/8K 为放大档",
             "max_side": 4096, "res8k": True, "mask": True, "max_refs": 14, "think": True,
             # 能力位全部按官方《Gemini Nano Banana 3》文档写：
             #   svg  = image_config.task="svg_layering"（仅单轮，2K 上限，thinking_level 必须 medium/high）
             #   alpha= background="transparent"（必须 png）
             #   up   = image_config.task="upscale"（1–14 张直接超分 2K/4K/8K，不重画）
             #   layers= 提示词驱动的光栅图层分解（官方无 task 参数）
             "svg": True, "alpha": True, "layers": True, "layers_max": 6, "up": True,
             # 官方支持的 14 种比例 + auto（省略 aspectRatio 时由模型从提示词选，缺省 16:9）
             "ratios": ["auto", "1:1", "3:2", "2:3", "3:4", "4:3", "4:5", "5:4",
                        "9:16", "16:9", "21:9", "1:4", "4:1", "1:8", "8:1"],
             # 官方 thinkingLevel 只有这三档（大写枚举）
             "think_levels": ["MINIMAL", "MEDIUM", "HIGH"]},
            # 2026-10-06 GA 的 2.1：支持蒙版 / 笔迹编辑，1K 约 $0.034/张，作为轻量经济档保留第二位。
            {"key": "nano-banana-2.1", "id": "gemini-nano-banana-2.1",
             "label": "Nano Banana 2.1", "badge": "蒙版",
             "note": "2026-10 新代 · 支持蒙版 / 笔迹编辑，只重绘涂抹区 · 1K 约 $0.034/张，比 NB2 便宜一半",
             "max_side": 4096, "mask": True, "max_refs": 14, "think": True,
             "ratios": ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"]},
            {"key": "nano-banana-pro", "id": "gemini-3-pro-image", "label": "Nano Banana Pro",
             "badge": "4K", "note": "指令跟随与文字渲染最强 · 支持 1K/2K/4K · 最多 14 张参考图",
             "max_side": 4096, "mask": False, "max_refs": 14, "think": True,
             "ratios": ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"]},
            {"key": "nano-banana-2", "id": "gemini-3.1-flash-image", "label": "Nano Banana 2",
             "badge": "快", "note": "高并发出图 · 支持 1K/2K/4K · 最多 14 张参考图",
             "max_side": 4096, "mask": False, "max_refs": 14, "think": True,
             "ratios": ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"]},
            {"key": "nano-banana-2-lite", "id": "gemini-3.1-flash-lite-image",
             "label": "Nano Banana 2 Lite", "badge": "1K",
             "note": "最便宜最快（约 4 秒）· 只出 1K，不支持多参考与多轮编辑",
             "max_side": 1024, "mask": False, "max_refs": 1,
             "ratios": ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"]},
        ],
        # 2026-11-30 核对：gemini-2.5-flash / 2.5-flash-lite 已于 2026-10-20 停服，
        # 12-01 起请求还会被路由到 3.x —— 留着只会让用户以为在用 2.5。
        # 现在换成 Gemini 4 四档（9/30 Argon、11/12 Hydrogen、11/18 Neon、Carbon）：
        #   hydrogen 日常写作最快 / neon 分析 · 多步任务 / argon 深度工程 / carbon 最难长任务
        # 注意 3.x 起 temperature / topK / topP 被忽略（传了不报错但无效），
        # 润色那侧按模型前缀判断，Gemini 4 不再发 temperature，免得用户以为能调。
        "text": [
            {"id": "gemini-4-hydrogen", "label": "Gemini 4 Hydrogen", "vision": True},
            {"id": "gemini-4-neon", "label": "Gemini 4 Neon", "vision": True},
            {"id": "gemini-4-argon", "label": "Gemini 4 Argon", "vision": True},
            {"id": "gemini-4-carbon", "label": "Gemini 4 Carbon", "vision": True},
        ],
        "voice": [
            {"id": "gemini-4-hydrogen", "label": "Gemini 4 Hydrogen", "badge": "多模态",
             "note": "Google Gemini 原生音频理解与转写"},
        ],
        "text_dynamic": False,
        "caps": {"sizeAuto": True, "promptExtend": False},
    },
    "seedream": {
        "label": "Seedream",
        "tag": "火山方舟",
        "hint": "字节跳动 Seedream 5.5 / 5.0 / 4.0 · 1K–2K 直出，支持原生 RGBA，Agent Plan 套餐可用",
        # v3.10 · 重要：用户用的是「Agent Plan」套餐，它的专属网关是 /api/plan/v3，
        # 专属 API Key 在标准网关 /api/v3 上会直接被判 401
        #（官方：Agent Plan 专属 API Key 与平台 API Key 不同，请勿混用）。
        # 实测：同一把 key，/api/v3 全部 401，/api/plan/v3 正常出图/出视频。
        "base": "https://ark.cn-beijing.volces.com/api/plan/v3",
        # 标准方舟 key 的地址，401 时自动回退到这里（见 _ark_retry_alt）
        "base_alt": "https://ark.cn-beijing.volces.com/api/v3",
        "key_prefix": "",
        # v3.10 · 视频：同一个火山 Key（Agent Plan 套餐也覆盖），
        # 异步两步：POST /contents/generations/tasks 拿 id → 轮询直到 succeeded。
        "video": [
            # v3.10 · Agent Plan 套餐的视频模型名不带日期（带日期的 404 UnsupportedModel）。
            # 官方套餐页：seedance-2.0 / 2.0-fast / 2.0-mini / 2.5 / 2.5-flash，
            # 且只有 Large（500 元/月）和 Max（1000 元/月）档包含视频生成。
            {"key": "seedance-2-5", "id": "doubao-seedance-2.5", "label": "Seedance 2.5",
             "badge": "30图/10视频", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "adaptive"],
             "audio": True, "max_images": 30,
             "note": "全模态参考（图/视频/音频）· 原生音频 · 需 Large 及以上套餐"},
            {"key": "seedance-2-5-flash", "id": "doubao-seedance-2.5-flash", "label": "Seedance 2.5 Flash",
             "badge": "快", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "adaptive"],
             "audio": True, "max_images": 30,
             "note": "速度快、额度省"},
            {"key": "seedance-2-0", "id": "doubao-seedance-2.0", "label": "Seedance 2.0",
             "badge": "9图/3视频", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "adaptive"],
             "audio": True, "max_images": 9,
             "note": "上一代 · 异步出片"},
            {"key": "seedance-2-0-fast", "id": "doubao-seedance-2.0-fast", "label": "Seedance 2.0 Fast",
             "badge": "快", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "adaptive"],
             "audio": True, "max_images": 9,
             "note": "速度快、价格低"},
            {"key": "seedance-2-0-mini", "id": "doubao-seedance-2.0-mini", "label": "Seedance 2.0 Mini",
             "badge": "最省", "durations": [5, 10],
             "resolutions": ["480p", "720p"],
             "ratios": ["16:9", "9:16", "1:1", "adaptive"],
             "audio": False, "max_images": 9,
             "note": "最省额度的一档"}
        ],
        "image": [
            # v3.4：对照官方「图片生成 API」逐字段核过一遍，这里记下几个容易踩的点：
            # ① size 限制的是「总像素区间 + 宽高比 [1/16,16]」，不是单边 1024–4096；
            # ② output_format 只有 5.0 系列支持，且默认 jpeg —— 不传就永远是 jpeg；
            # ③ Agent Plan 入口同样接受带日期的 Model ID，所以套餐通道先试官方 ID；
            # ④ 3.0 已于 2026-05-11 下线（调用直接 model not found），已移除；
            # ⑤ 4.0 的 250828 快照 2026-11-24 下线，换成主线快照 20260415。
            # 5.5（2026-10-28 上线）：交互编辑 / 10 张参考图 / 1K-1.5K-2K 与 5.0 一致，
            # 新增原生 RGBA（文生图也支持透明底）、图层拆分 1 底图 + 最多 99 层、
            # 文字图层富文本 OCR；提示词优化只有标准模式（无 fast）。
            # Agent Plan 抵扣：输出 43.3 AFP/张（≤2.61M 像素），输入图 16.6 AFP/张。
            {"key": "seedream-5-5", "id": "doubao-seedream-5-5-261028",
             "label": "Seedream 5.5", "badge": "RGBA · 99 层",
             "note": "最新 · 透明底直出 · 图层拆分最多 99 层 · 文字图层 OCR",
             "max_side": 2048, "mask": False, "max_refs": 10,
             "pixel_min": 921600, "pixel_max": 4624220,
             "size_tiers": ("1K", "1.5K", "2K"), "out_fmt": True,
             "rgba": True, "layers_max": 99, "layer_ocr": True,
             "plan_base": "https://ark.cn-beijing.volces.com/api/plan/v3",
             "plan_id": "doubao-seedream-5.5",
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
            {"key": "seedream-5-pro", "id": "doubao-seedream-5-0-pro-260628",
             "label": "Seedream 5.0 Pro", "badge": "交互编辑",
             "note": "画质优先 · 1K/1.5K/2K · Agent Plan 套餐含此模型",
             "max_side": 2048, "mask": False, "max_refs": 10,
             "pixel_min": 921600, "pixel_max": 4624220,
             "size_tiers": ("1K", "1.5K", "2K"), "out_fmt": True,
             "plan_base": "https://ark.cn-beijing.volces.com/api/plan/v3",
             "plan_id": "doubao-seedream-5-0-pro",
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
            {"key": "seedream-5-flash", "id": "doubao-seedream-5-0-flash-260915",
             "label": "Seedream 5.0 Flash", "badge": "快",
             "note": "更快更便宜 · 1K/1.5K/2K · Agent Plan 套餐含此模型",
             "max_side": 2048, "mask": False, "max_refs": 10,
             "pixel_min": 921600, "pixel_max": 4624220,
             "size_tiers": ("1K", "1.5K", "2K"), "out_fmt": True,
             "plan_base": "https://ark.cn-beijing.volces.com/api/plan/v3",
             "plan_id": "doubao-seedream-5.0-flash",
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
            {"key": "seedream-4", "id": "doubao-seedream-4-0-20260415", "label": "Seedream 4.0",
             "badge": "4K", "note": "文生图 + 多图参考编辑，尺寸可精确到像素，支持 4K",
             "max_side": 4096, "mask": False, "max_refs": 10,
             "pixel_min": 921600, "pixel_max": 16777216,
             "size_tiers": ("1K", "2K", "4K"), "out_fmt": False,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
        ],
        "text": [
            # 原来的 doubao-seed-1-6-250615 已在 2026-09-21 下线，
            # 换成 LTS 版 2.0 Lite（至少一年生命周期，不会几个月就又没了）。
            # 这一条走按量通道 /api/v3；下面整组走 Agent Plan 套餐 /api/plan/v3。
            {"id": "doubao-seed-2-0-lite-260428", "label": "Doubao Seed 2.0 Lite", "vision": True},
        ] + ARK_PLAN_TEXT,
        "plan_base": ARK_PLAN_BASE,
        "text_dynamic": False,
        "caps": {"sizeAuto": True, "promptExtend": False},
    },
    "qwen": {
        "label": "Qwen-Image",
        "tag": "3.0",
        "hint": "阿里云百炼 · qwen-image 3.0 文生图与编辑合并成一个模型 · 最多 3 张参考图、2048×2048",
        "base": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "base_native": "https://dashscope.aliyuncs.com/api/v1",
        "key_prefix": "sk-",
        # 2026-11-30 核对百炼「千问-图像生成与编辑」文档：
        # v1 的 qwen-image / qwen-image-edit 已在 2026-10-10 那批下线里消失，
        # 3.0（8-05 上线）把文生图与编辑合并成同一个模型，可用参考图 1–3 张、
        # 单次最多 6 张、总像素 512²–2048²。所以这里只留 3.0 两档，
        # 渲染侧也不再区分「文生图 / 编辑」两条分支。
        "image": [
            {"key": "qwen-image-3.0-pro", "id": "qwen-image-3.0-pro",
             "label": "Qwen-Image 3.0 Pro", "badge": "旗舰",
             "note": "复杂版面 / 小字渲染最强 · 文生图与编辑同一个模型 · 最多 3 张参考图",
             "max_side": 2048, "mask": False, "max_refs": 3,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"]},
            {"key": "qwen-image-3.0", "id": "qwen-image-3.0",
             "label": "Qwen-Image 3.0", "badge": "快",
             "note": "同代标准档，速度更快 · 文生图与编辑同一个模型 · 最多 3 张参考图",
             "max_side": 2048, "mask": False, "max_refs": 3,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3"]},
        ],
        # 2026-12 · 视频通道（2026-12-14 按官方文档核对）
        # happywan：阿里云百炼「全能参考视频」，文生/首尾帧/全模态参考/编辑/延长，
        #   480P-1080P、最长 45 秒、带对白与音效。
        # kling 4.0：百炼托管的可灵，关键帧生视频，最长 30 秒、支持 4K 与 21:9。
        # 两家共用百炼异步协议（创建任务 → 轮询 /api/v1/tasks/{id}），
        # 且**只认业务空间专属域名**，所以第 2 把密钥要填「业务空间 ID」。
        "video": [
            {"key": "happywan", "id": "happywan", "label": "HappyWan", "badge": "全能",
             "note": "文生 / 首尾帧 / 全模态参考 / 编辑 / 延长 · 最长 45 秒 · 带音",
             "durations": [5, 10, 15, 20, 30, 45],
             "resolutions": ["480P", "720P", "1080P"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4"],
             "audio": True, "protocol": "dashscope", "need_workspace": True},
            {"key": "happywan-prime", "id": "happywan-prime", "label": "HappyWan Prime", "badge": "更快",
             "note": "同能力、出片更快",
             "durations": [5, 10, 15, 20, 30, 45],
             "resolutions": ["480P", "720P", "1080P"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4"],
             "audio": True, "protocol": "dashscope", "need_workspace": True},
            # 可灵走官方直连那一家（provider=kling），这里不再重复挂百炼托管的副本，
            # 否则模型列表里会出现两个「可灵 4.0」，选哪个都对但排障时容易搞混。
        ],
        # qwen-plus 官方已公告 2027-01-19 下线、推荐迁到 qwen3.8-flash，这里直接换掉。
        "text": [
            {"id": "qwen3.8-flash", "label": "Qwen3.8 Flash", "vision": True},
            {"id": "qwen3.8-max", "label": "Qwen3.8 Max", "vision": True},
        ],
        "text_dynamic": False,
        "caps": {"sizeAuto": True, "promptExtend": False},
    },
    # v3.7.2 · MiniMax H3-Image：2026-11-10 才发布的开源图像模型，这里先接上。
    # 和老的 image-01 不是一套接口，别混：
    #   文生图 POST /v1/images/generations，编辑 POST /v1/images/edits（1–16 张参考图）
    #   模型 ID：MiniMax-H3-Image / MiniMax-H3-Image-Highspeed
    #   size 接受 "宽x高"（65.5 万–2000 万像素，宽高比 1:3–3:1）或 auto；
    #   用 auto 时才配 aspect_ratio + area，两种形式混着传会 400。
    #   4K（4096×4096）标准模式约 10 秒，是它最大的卖点。
    "minimax": {
        "label": "MiniMax",
        "tag": "H3",
        "hint": "MiniMax H3-Image · 10 秒出 4K · 单次最多 16 张参考图；国内 api.minimaxi.com，海外 api.minimax.io",
        "base": "https://api.minimaxi.com/v1",
        "key_prefix": "sk-",
        "image": [
            {"key": "h3-image", "id": "MiniMax-H3-Image", "label": "H3-Image", "badge": "4K",
             "note": "文生图 / 多图参考 / 指令编辑 · 4K 约 10 秒 · 不支持蒙版与透明底",
             "max_side": 4096, "mask": False, "max_refs": 16,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
            {"key": "h3-image-fast", "id": "MiniMax-H3-Image-Highspeed",
             "label": "H3-Image Highspeed", "badge": "快",
             "note": "同画质更快，单价更高 · 适合批量迭代",
             "max_side": 4096, "mask": False, "max_refs": 16,
             "ratios": ["auto", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "21:9"]},
        ],
        # 2026-12 · 视频：MiniMax-H3 系列（2026-07 发布，替代 Hailuo 2.3/02）
        # 统一多模态输入：文本 / 图片 / 视频 / 音频；768P 或 2K；4–15 秒；原生立体声。
        # 协议：POST /v2/video_generation 拿 task_id → GET /v2/query/video_generation/{id} 轮询。
        "video": [
            {"key": "MiniMax-H3", "id": "MiniMax-H3", "label": "MiniMax H3", "badge": "2K",
             "note": "文生 / 首尾帧 / 全模态参考 · 4–15 秒 · 原生立体声",
             "durations": [4, 5, 6, 8, 10, 12, 15],
             "resolutions": ["768P", "2K"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"],
             "audio": True, "protocol": "minimax"},
            {"key": "MiniMax-H3-Highspeed", "id": "MiniMax-H3-Highspeed",
             "label": "H3 Highspeed", "badge": "快",
             "note": "质量与速度兼顾 · 480P / 768P（无 2K）· 4–15 秒",
             "durations": [4, 5, 6, 8, 10, 12, 15],
             "resolutions": ["480P", "768P"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"],
             "audio": True, "protocol": "minimax"},
            {"key": "MiniMax-H3-Lite", "id": "MiniMax-H3-Lite", "label": "H3 Lite", "badge": "轻",
             "note": "轻量档 · 480P / 768P · 参考生视频需显式指定比例",
             "durations": [4, 5, 6, 8, 10, 12, 15],
             "resolutions": ["480P", "768P"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"],
             "audio": True, "protocol": "minimax"},
            {"key": "MiniMax-H3-Max", "id": "MiniMax-H3-Max", "label": "H3 Max", "badge": "极速",
             "note": "极速档 · 480P / 768P · 5–15 秒（不支持 4 秒）",
             "durations": [5, 6, 8, 10, 12, 15],
             "resolutions": ["480P", "768P"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "adaptive"],
             "audio": True, "protocol": "minimax"},
        ],
        "text": [
            {"id": "MiniMax-M3", "label": "MiniMax-M3", "vision": True},
            {"id": "MiniMax-M3.1-Flash", "label": "MiniMax-M3.1-Flash", "vision": True},
        ],
        "text_dynamic": False,
        "caps": {"sizeAuto": True, "promptExtend": True},
    },
    # 2026-12-14 · 可灵官方直连（用户提供的 key 是 api-key-kling- 前缀，
    # 不是百炼的 sk-，所以单独一家，不走百炼托管那条）。
    # 端点实测已确认：POST /text-to-video/{model} 只吃 POST（GET 回 1202），
    # 任务查询走 GET /v1/videos/text2video/{id}（假 id 回 1201「Task not found」，说明路径存在）。
    "kling": {
        "label": "可灵 Kling",
        "tag": "4.0",
        "hint": "快手可灵官方 API · api-beijing.klingai.com · 4.0 支持 720P/1080P/4K、21:9、最长 30 秒；"
                "鉴权就是控制台那把 api-key-kling- 开头的 Key",
        "base": "https://api-beijing.klingai.com",
        "key_prefix": "api-key-kling-",
        # 可灵图片（kling-image）暂不接：现在只需要视频，别在设置页塞用不上的选项
        "image": [],
        "text": [],
        "video": [
            {"key": "kling-v4", "id": "kling-4.0", "label": "可灵 4.0", "badge": "4K",
             "note": "文生 / 关键帧生视频（首帧·中间帧·尾帧）· 720P / 1080P / 4K · 3–30 秒 · 21:9",
             # 2026-12-14 实测：4.0 只认 720p / 1080p / 4k，传 480p 会回 1201「resolution invalid」；
             # 传 std/pro（百炼那套写法）会回「allowed values: 480p, 720p, 1080p, 4k」。
             "durations": [3, 5, 8, 10, 15, 20, 30],
             "resolutions": ["720p", "1080p", "4k"],
             "ratios": ["21:9", "16:9", "9:16", "1:1"],
             "audio": False, "protocol": "kling"},
        ],
        "text_dynamic": False,
        "caps": {"sizeAuto": False, "promptExtend": False},
    },
}

# 一把供应商最多挂几把钥匙（密钥列表上限，超出后 UI 不给加）
KEY_SLOTS = 5

DEFAULT_ROUTES = {
    "text2img": "sensenova:fast",
    "inpaint": "sensenova:fast",
    "polish": "sensenova:sensenova-6.8-flash",
    "voice": "auto",
}

_STATE_LOCK = threading.RLock()  # v3.8.6：保护多线程共享缓存（_ENV_CACHE/_KEY_RR/_CATALOG/_SEEDREAM_CHANNEL）
_KEY_RR = {}          # provider -> 下一次先用第几把钥匙


CUSTOM_PROTOCOLS = ("openai_compat", "openai_responses", "gemini_native", "messages_v1")
CUSTOM_IMAGE_MODES = ("images_api", "chat_image", "gemini_native")
_CP_FORBIDDEN_HEADERS = frozenset((
    "host", "content-length", "transfer-encoding", "connection",
    "keep-alive", "proxy-authorization", "te", "trailer", "upgrade",
    "authorization", "x-api-key", "x-goog-api-key", "api-key", "cookie",
))


def _custom_providers_path() -> str:
    return os.path.join(data_dir(), "custom_providers.json")


def _cp_env_slot(pid: str) -> str:
    return "SNC_CP_%s_KEY_ENC" % re.sub(r"[^A-Z0-9_]", "_", str(pid or "").upper())


def _is_loopback_host(host: str) -> bool:
    h = str(host or "").strip().lower().strip("[]").rstrip(".")
    if h == "localhost":
        return True
    try:
        import ipaddress
        ip = ipaddress.ip_address(h)
        if getattr(ip, "ipv4_mapped", None) is not None:
            return bool(ip.ipv4_mapped.is_loopback)
        return bool(ip.is_loopback)
    except ValueError:
        return False


def _normalize_cp_base(raw_url: str, protocol: str = "openai_compat"):
    """按 Cherry Studio `#` 规则规范化自定义 Base URL。

    返回 (normalized_base, raw_exact, error_msg)：
      - 末尾带 `#`：剥掉 `#` 与末尾 `/` 后严格原样使用，绝不自动补 `/v1`；
      - 不带 `#`：若路径未以 `/v<N>` 或明确端点结尾，OpenAI/Responses/Messages 自动补 `/v1`，
        Gemini Native 自动补 `/v1beta`。
    """
    raw = str(raw_url or "").strip()
    if not raw:
        return "", False, "API 地址不能为空"
    if len(raw) > 512 or any(ch.isspace() or ord(ch) < 32 for ch in raw):
        return "", False, "API 地址包含空格或非法控制字符"
    raw_exact = raw.endswith("#")
    cand = raw[:-1].strip() if raw_exact else raw
    try:
        parsed = urlparse(cand)
        _ = parsed.port
    except ValueError:
        return "", False, "API 地址格式或端口不合法"
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return "", False, "API 地址必须以 http:// 或 https:// 开头并包含合法主机名"
    if parsed.query or parsed.fragment:
        return "", False, "API 基础地址请勿包含 ? 查询参数或多余 # 片段"
    cand = cand.rstrip("/")
    if raw_exact:
        return cand, True, ""
    path = (parsed.path or "").rstrip("/")
    if protocol == "gemini_native":
        if not re.search(r"/v\d+(?:alpha\d*|beta\d*)?$", path, re.I):
            cand = cand + "/v1beta"
    else:
        if not re.search(
            r"(/v\d+(?:alpha\d*|beta\d*)?|/chat/completions|/responses|/messages|"
            r"/images/generations|/images/edits|/audio/transcriptions)$",
            path, re.I,
        ):
            cand = cand + "/v1"
    return cand, False, ""


def _cp_endpoint(cp: dict, suffix: str) -> str:
    base = str(cp.get("base") or "").rstrip("/")
    suf = "/" + str(suffix or "").lstrip("/")
    if base.lower().endswith(suf.lower()):
        return base
    return base + suf


def _sanitize_cp_headers(raw_headers):
    if raw_headers is None or raw_headers == "":
        return {}, ""
    obj = raw_headers
    if isinstance(raw_headers, str):
        txt = raw_headers.strip()
        if not txt:
            return {}, ""
        try:
            obj = json.loads(txt)
        except ValueError:
            return {}, "自定义请求头必须是合法 JSON 对象"
    if not isinstance(obj, dict):
        return {}, "自定义请求头必须是 JSON 对象（键值映射）"
    if len(obj) > 16:
        return {}, "自定义请求头最多 16 项"
    clean = {}
    for k, v in obj.items():
        ks = str(k or "").strip()
        if not re.match(r"^[A-Za-z0-9\-_]{1,64}$", ks):
            return {}, "请求头名称不合法：%s" % ks[:32]
        if ks.lower() in _CP_FORBIDDEN_HEADERS:
            return {}, "不允许覆盖受保护请求头：%s" % ks
        vs = str("" if v is None else v).strip()
        if len(vs) > 512 or any(c in vs for c in ("\r", "\n", "\x00")):
            return {}, "请求头 %s 的值包含非法字符或过长" % ks
        clean[ks] = vs
    return clean, ""


def _parse_cp_models(raw) -> list:
    items = []
    if isinstance(raw, list):
        for x in raw:
            if isinstance(x, dict):
                mid = str(x.get("id") or x.get("key") or "").strip()
            else:
                mid = str(x or "").strip()
            if mid:
                items.append(mid)
    elif isinstance(raw, str):
        for tok in re.split(r"[\r\n,;]+", raw):
            mid = tok.strip()
            if mid:
                items.append(mid)
    out, seen = [], set()
    for mid in items:
        if len(mid) > 120:
            continue
        low = mid.lower()
        if low in seen:
            continue
        seen.add(low)
        out.append(mid)
        if len(out) >= 80:
            break
    return out


def _cp_make_id(raw_id: str, label: str, existing_ids: set) -> str:
    rid = str(raw_id or "").strip().lower()
    if rid and re.match(r"^cp_[a-z0-9_]{2,40}$", rid) and rid not in PROVIDER_SPECS:
        return rid
    slug = re.sub(r"[^a-z0-9]+", "_", str(label or "").lower()).strip("_")[:18] or "custom"
    for _ in range(16):
        cand = "cp_%s_%s" % (slug, secrets.token_hex(2))
        if cand not in existing_ids and cand not in PROVIDER_SPECS:
            return cand
    return "cp_%s" % secrets.token_hex(6)


def load_custom_providers() -> list:
    path = _custom_providers_path()
    if not os.path.exists(path):
        return []
    try:
        with _STATE_LOCK:
            with open(path, encoding="utf-8") as fh:
                raw = json.load(fh)
        if not isinstance(raw, list):
            return []
        out = []
        for item in raw:
            if not isinstance(item, dict):
                continue
            pid = str(item.get("id") or "").strip().lower()
            if not pid.startswith("cp_") or pid in PROVIDER_SPECS:
                continue
            item = dict(item)
            item["id"] = pid
            out.append(item)
        return out
    except Exception:
        return []


def save_custom_providers(items: list) -> None:
    target = _custom_providers_path()
    folder = os.path.dirname(target)
    if folder:
        os.makedirs(folder, exist_ok=True)
    sanitized = []
    _drop_keys = ("apiKey", "api_key", "key", "secret", "token", "password")
    for it in (items or []):
        if not isinstance(it, dict):
            continue
        row = {k: v for k, v in it.items() if k not in _drop_keys}
        if "id" in row:
            row["id"] = str(row["id"] or "").strip().lower()
        sanitized.append(row)
    tmp = "%s.%d.%d.%s.tmp" % (target, os.getpid(), threading.get_ident(), secrets.token_hex(4))
    with _STATE_LOCK:
        try:
            with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
                json.dump(sanitized, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, target)
            try:
                os.chmod(target, stat.S_IRUSR | stat.S_IWUSR)
            except OSError:
                pass
        finally:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass


def _strip_jsonc(raw: str) -> str:
    """移除字符串字面量外的 // 与 /* */ 注释以及尾逗号（安全保留 https://）。"""
    out = []
    i, n = 0, len(raw)
    in_str = False
    esc = False
    while i < n:
        ch = raw[i]
        if in_str:
            out.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            i += 1
            continue
        if ch == '"':
            in_str = True
            out.append(ch)
            i += 1
            continue
        if ch == "/" and i + 1 < n and raw[i + 1] == "/":
            i += 2
            while i < n and raw[i] not in ("\r", "\n"):
                i += 1
            continue
        if ch == "/" and i + 1 < n and raw[i + 1] == "*":
            i += 2
            while i + 1 < n and not (raw[i] == "*" and raw[i + 1] == "/"):
                i += 1
            i += 2
            continue
        out.append(ch)
        i += 1
    text = "".join(out)
    cleaned = []
    in_str = False
    esc = False
    j, m = 0, len(text)
    while j < m:
        ch = text[j]
        if in_str:
            cleaned.append(ch)
            if esc:
                esc = False
            elif ch == "\\":
                esc = True
            elif ch == '"':
                in_str = False
            j += 1
            continue
        if ch == '"':
            in_str = True
            cleaned.append(ch)
            j += 1
            continue
        if ch == ",":
            k = j + 1
            while k < m and text[k] in (" ", "\t", "\r", "\n"):
                k += 1
            if k < m and text[k] in ("}", "]"):
                j += 1
                continue
        cleaned.append(ch)
        j += 1
    return "".join(cleaned)


def _parse_opencode_snippet(raw_text: str) -> dict:
    """解析 opencode.json / opencode.jsonc 的 provider 配置片段。"""
    txt = str(raw_text or "").strip()
    if not txt:
        return {"ok": False, "error": "请先粘贴 opencode.json 配置内容"}
    if len(txt) > 262144:
        return {"ok": False, "error": "粘贴内容超过 256KB 上限，请仅粘贴 provider 配置片段"}
    m_fence = re.match(r"^```[a-zA-Z0-9_-]*\s*([\s\S]*?)\s*```$", txt)
    if m_fence:
        txt = m_fence.group(1).strip()
    try:
        data = json.loads(_strip_jsonc(txt))
    except ValueError as exc:
        return {"ok": False, "error": "JSON 解析失败：%s" % exc}
    if not isinstance(data, dict):
        return {"ok": False, "error": "配置顶层必须是 JSON 对象"}

    prov_map = {}
    if isinstance(data.get("provider"), dict):
        prov_map = data["provider"]
    elif isinstance(data.get("providers"), dict):
        prov_map = data["providers"]
    elif any(k in data for k in ("options", "baseURL", "baseUrl", "api", "models", "npm")):
        prov_map = {str(data.get("id") or data.get("name") or "opencode"): data}
    else:
        for k, v in data.items():
            if isinstance(v, dict) and any(f in v for f in ("options", "baseURL", "baseUrl", "models", "npm", "api")):
                prov_map[k] = v

    if not prov_map:
        return {"ok": False, "error": "未找到 provider 节点（需包含 options.baseURL 或 models）"}

    parsed_list = []
    for pkey, cfg in prov_map.items():
        if not isinstance(cfg, dict):
            continue
        opts = cfg.get("options") if isinstance(cfg.get("options"), dict) else {}
        base_raw = str(
            opts.get("baseURL") or opts.get("baseUrl") or opts.get("base_url")
            or cfg.get("baseURL") or cfg.get("baseUrl") or cfg.get("api") or ""
        ).strip()
        if not base_raw:
            continue
        npm = str(cfg.get("npm") or cfg.get("sdk") or cfg.get("protocol") or "").lower()
        low_base = base_raw.lower()
        if "google" in npm or "gemini" in npm or "generativelanguage" in low_base:
            proto = "gemini_native"
        elif "messages" in npm or "/messages" in low_base or "anthropic" in npm:
            proto = "messages_v1"
        elif "responses" in npm or "/responses" in low_base:
            proto = "openai_responses"
        else:
            proto = "openai_compat"

        raw_key = str(opts.get("apiKey") or opts.get("api_key") or cfg.get("apiKey") or "").strip()
        env_ph = ""
        m_env = re.match(r"^\{(?:env|file):([^}]+)\}$", raw_key)
        if m_env:
            env_ph = raw_key
            raw_key = ""
        elif raw_key.startswith("$"):
            env_ph = raw_key
            raw_key = ""

        headers_obj = opts.get("headers") if isinstance(opts.get("headers"), dict) else (
            cfg.get("headers") if isinstance(cfg.get("headers"), dict) else {}
        )
        headers_clean, _ = _sanitize_cp_headers(headers_obj)

        models_raw = cfg.get("models")
        models = []
        has_img = False
        has_voice = False
        if isinstance(models_raw, dict):
            for mid, meta in models_raw.items():
                ms = str(mid or "").strip()
                if not ms:
                    continue
                models.append(ms)
                mlow = ms.lower()
                if isinstance(meta, dict):
                    mods = meta.get("modalities") or {}
                    outs = mods.get("output") if isinstance(mods, dict) else []
                    if isinstance(outs, list) and "image" in [str(x).lower() for x in outs]:
                        has_img = True
                if any(tok in mlow for tok in ("image", "flux", "banana", "dall-e", "seedream", "imagen", "kolors")):
                    has_img = True
                if any(tok in mlow for tok in ("whisper", "transcribe")):
                    has_voice = True
        elif isinstance(models_raw, list):
            models = _parse_cp_models(models_raw)
            for ms in models:
                mlow = ms.lower()
                if any(tok in mlow for tok in ("image", "flux", "banana", "dall-e", "seedream", "imagen")):
                    has_img = True
                if any(tok in mlow for tok in ("whisper", "transcribe")):
                    has_voice = True

        img_mode = "gemini_native" if proto == "gemini_native" else (
            "chat_image" if ("openrouter" in low_base or any("gemini" in m.lower() and "image" in m.lower() for m in models)) else "images_api"
        )
        label = str(cfg.get("name") or pkey or "OpenCode").strip()[:48]
        parsed_list.append({
            "key": str(pkey),
            "label": label,
            "protocol": proto,
            "baseRaw": base_raw,
            "apiKey": raw_key,
            "envPlaceholder": env_ph,
            "headers": headers_clean,
            "models": models[:80],
            "caps": {"text": True, "image": has_img, "voice": has_voice},
            "imageMode": img_mode,
        })

    if not parsed_list:
        return {"ok": False, "error": "provider 中没有找到有效的 baseURL"}
    return {"ok": True, "count": len(parsed_list), "first": parsed_list[0], "providers": parsed_list}


def _custom_provider_spec(pid: str) -> dict:
    want = (pid or "").strip().lower()
    if not want.startswith("cp_"):
        return {}
    hit = None
    for cp in load_custom_providers():
        if cp.get("id") == want:
            hit = cp
            break
    if not hit:
        return {}
    proto = hit.get("protocol") if hit.get("protocol") in CUSTOM_PROTOCOLS else "openai_compat"
    img_mode = hit.get("imageMode") if hit.get("imageMode") in CUSTOM_IMAGE_MODES else (
        "gemini_native" if proto == "gemini_native" else "images_api"
    )
    caps_in = hit.get("caps") if isinstance(hit.get("caps"), dict) else {}
    cap_text = bool(caps_in.get("text", True))
    cap_img = bool(caps_in.get("image", False))
    cap_voice = bool(caps_in.get("voice", False))
    if not (cap_text or cap_img or cap_voice):
        cap_text = True
    models = _parse_cp_models(hit.get("models") or [])
    base_ratios = ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"]

    img_entries = []
    if cap_img:
        for mid in models:
            img_entries.append({
                "key": mid, "id": mid, "label": mid,
                "badge": "自定义", "custom": True,
                "note": "自定义通道图像模型（%s）" % img_mode,
                "max_side": 2048, "mask": img_mode == "images_api",
                "max_refs": 4, "ratios": base_ratios,
            })
    txt_entries = []
    if cap_text:
        for mid in models:
            txt_entries.append({
                "id": mid, "label": mid, "vision": True,
                "custom": True, "badge": "自定义",
            })
    voice_entries = []
    if cap_voice:
        for mid in models:
            voice_entries.append({
                "id": mid, "label": mid, "note": "自定义通道语音转写",
                "custom": True,
            })

    proto_tag = {
        "openai_compat": "OpenAI 兼容",
        "openai_responses": "Responses API",
        "gemini_native": "Gemini 原生",
        "messages_v1": "Messages 兼容",
    }.get(proto, "自定义")
    return {
        "label": str(hit.get("label") or want),
        "tag": proto_tag,
        "hint": "%s · %s" % (proto_tag, hit.get("baseRaw") or hit.get("base") or ""),
        "base": str(hit.get("base") or "").rstrip("/"),
        "baseRaw": str(hit.get("baseRaw") or hit.get("base") or ""),
        "rawExact": bool(hit.get("rawExact")),
        "protocol": proto,
        "imageMode": img_mode,
        "headers": dict(hit.get("headers") or {}),
        "keyOptional": bool(hit.get("keyOptional")),
        "preset": str(hit.get("preset") or ""),
        "rawModels": models,
        "customProvider": True,
        "key_prefix": "",
        "image": img_entries,
        "text": txt_entries,
        "voice": voice_entries,
        "video": [],
        "caps": {"text": cap_text, "image": cap_img, "voice": cap_voice},
    }


def all_provider_ids(env=None) -> list:
    out = list(PROVIDER_ORDER)
    for cp in load_custom_providers():
        cid = cp.get("id")
        if cid and cid not in out:
            out.append(cid)
    return out


def save_custom_provider(payload: dict) -> dict:
    if not isinstance(payload, dict):
        return {"ok": False, "error": "请求参数格式错误"}
    label = str(payload.get("label") or "").strip()[:48]
    if not label:
        return {"ok": False, "error": "请填写供应商显示名称"}
    proto = str(payload.get("protocol") or "openai_compat").strip().lower()
    if proto not in CUSTOM_PROTOCOLS:
        return {"ok": False, "error": "不支持的接口协议：%s" % proto}
    base_raw = str(payload.get("baseRaw") or payload.get("base") or "").strip()
    norm_base, raw_exact, err = _normalize_cp_base(base_raw, proto)
    if err:
        return {"ok": False, "error": err}
    img_mode = str(payload.get("imageMode") or (
        "gemini_native" if proto == "gemini_native" else "images_api"
    )).strip().lower()
    if img_mode not in CUSTOM_IMAGE_MODES:
        img_mode = "gemini_native" if proto == "gemini_native" else "images_api"
    headers_clean, herr = _sanitize_cp_headers(payload.get("headers"))
    if herr:
        return {"ok": False, "error": herr}
    models = _parse_cp_models(payload.get("models"))
    caps_in = payload.get("caps") if isinstance(payload.get("caps"), dict) else {}
    caps = {
        "text": bool(caps_in.get("text", True)),
        "image": bool(caps_in.get("image", False)),
        "voice": bool(caps_in.get("voice", False)),
    }
    if not (caps["text"] or caps["image"] or caps["voice"]):
        caps["text"] = True
    preset = str(payload.get("preset") or "").strip()[:32]
    host = urlparse(norm_base).hostname or ""
    key_optional = bool(payload.get("keyOptional")) or _is_loopback_host(host) or preset == "ollama"

    items = load_custom_providers()
    existing_ids = set(x.get("id") for x in items if isinstance(x, dict))
    pid = _cp_make_id(payload.get("id") or "", label, existing_ids)

    raw_key = str(payload.get("apiKey") or "").strip()
    clear_key = bool(payload.get("clearKey"))
    if raw_key and not (any(ch in raw_key for ch in "•…") or "..." in raw_key):
        if any(ch.isspace() for ch in raw_key):
            return {"ok": False, "error": "API Key 中包含空格或换行，请重新复制"}
        if len(raw_key) < 4:
            return {"ok": False, "error": "API Key 过短，请检查"}
        env = env_map()
        env[_cp_env_slot(pid)] = _encrypt_secret(raw_key)
        env_write(env)
    elif clear_key:
        env = env_map()
        env.pop(_cp_env_slot(pid), None)
        for n in range(1, KEY_SLOTS + 1):
            for suf in ("ENC", "NAME", ""):
                env.pop(_slot(pid, n, suf), None)
        env_write(env)

    record = {
        "id": pid,
        "label": label,
        "protocol": proto,
        "baseRaw": base_raw,
        "base": norm_base,
        "rawExact": raw_exact,
        "imageMode": img_mode,
        "headers": headers_clean,
        "caps": caps,
        "models": models,
        "keyOptional": key_optional,
        "preset": preset,
    }
    updated = [x for x in items if x.get("id") != pid]
    updated.append(record)
    save_custom_providers(updated)
    log("custom provider saved: %s (%s, %s, models=%d)" % (pid, label, proto, len(models)))
    res = {"ok": True, "id": pid, "provider": provider_state(pid)}
    res.update(providers_payload())
    return res


def delete_custom_provider(pid: str) -> dict:
    want = str(pid or "").strip().lower()
    if not want.startswith("cp_"):
        return {"ok": False, "error": "只能删除自定义供应商"}
    items = load_custom_providers()
    kept = [x for x in items if x.get("id") != want]
    if len(kept) == len(items):
        return {"ok": False, "error": "未找到该自定义供应商"}
    save_custom_providers(kept)

    env = env_map()
    env.pop(_cp_env_slot(want), None)
    env.pop("SNC_MODEL_%s" % want.upper(), None)
    for n in range(1, KEY_SLOTS + 1):
        for suf in ("ENC", "NAME", ""):
            env.pop(_slot(want, n, suf), None)
    raw_routes = env.get("SNC_ROUTE_JSON") or ""
    if raw_routes:
        try:
            rdata = json.loads(raw_routes)
            if isinstance(rdata, dict):
                changed = False
                for task, val in list(rdata.items()):
                    if isinstance(val, str) and val.lower().startswith(want + ":"):
                        rdata[task] = DEFAULT_ROUTES.get(task, "")
                        changed = True
                if changed:
                    env["SNC_ROUTE_JSON"] = json.dumps(rdata, ensure_ascii=False, separators=(",", ":"))
        except ValueError:
            pass
    env_write(env)

    cm = load_custom_models()
    if want in cm:
        cm.pop(want, None)
        save_custom_models(cm)
    log("custom provider deleted: %s" % want)
    res = {"ok": True, "id": want}
    res.update(providers_payload())
    return res


def provider_spec(pid: str) -> dict:
    want = (pid or "").strip().lower()
    if want in PROVIDER_SPECS:
        return PROVIDER_SPECS[want]
    if want.startswith("cp_"):
        return _custom_provider_spec(want)
    return {}


def _custom_models_path() -> str:
    return os.path.join(data_dir(), "custom_models.json")


def load_custom_models() -> dict:
    """读取用户自定义 / 云端同步追加的模型列表（独立落盘，不改动 .env）。"""
    path = _custom_models_path()
    if not os.path.exists(path):
        return {}
    try:
        with open(path, encoding="utf-8") as fh:
            raw = json.load(fh)
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def save_custom_models(data: dict) -> None:
    target = _custom_models_path()
    folder = os.path.dirname(target)
    if folder:
        os.makedirs(folder, exist_ok=True)
    tmp = "%s.%d.%d.tmp" % (target, os.getpid(), threading.get_ident())
    with _STATE_LOCK:
        try:
            with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
                json.dump(data or {}, fh, ensure_ascii=False, indent=2)
            os.replace(tmp, target)
        finally:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass


def _infer_custom_entry(pid: str, kind: str, model_id: str, label: str = "", badge: str = "") -> dict:
    mid = str(model_id or "").strip()
    lbl = str(label or "").strip() or mid
    bdg = str(badge or "").strip() or "自定义"
    low = mid.lower()
    if kind == "text":
        return {"id": mid, "label": lbl, "vision": True, "custom": True, "badge": bdg}
    if kind == "video":
        return {
            "key": mid, "id": mid, "label": lbl, "badge": bdg, "custom": True,
            "durations": [4, 5, 8, 10], "resolutions": ["720p", "1080p"],
            "ratios": ["16:9", "9:16", "1:1"], "audio": True, "max_images": 3,
            "note": "自定义 / 云端同步视频模型",
        }
    # image
    base_ratios = ["auto", "1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9"]
    row = {
        "key": mid, "id": mid, "label": lbl, "badge": bdg, "custom": True,
        "note": "自定义 / 云端同步图片模型",
        "max_side": 4096 if pid in ("google", "seedream") else 2048,
        "mask": pid in ("google", "openai") or ("edit" in low or "banana" in low),
        "max_refs": 14 if pid == "google" else (10 if pid == "seedream" else 5),
        "ratios": base_ratios,
    }
    if pid == "google":
        row["think"] = True
        row["think_levels"] = ["MINIMAL", "MEDIUM", "HIGH"]
        if any(tok in low for tok in ("banana-3", "banana-4", "banana-pro", "image-3", "image-4")):
            row["alpha"] = True
            row["svg"] = True
            row["layers"] = True
            row["layers_max"] = 6
            row["up"] = True
            row["res8k"] = True
    elif pid == "seedream":
        row["rgba"] = True
    return row


def _merged_provider_list(pid: str, kind: str) -> list:
    spec = provider_spec(pid)
    base_items = list(spec.get(kind) or [])
    if pid == "sensenova" and kind == "text":
        with _STATE_LOCK:
            cat_at = _CATALOG.get("at") or 0.0
            cat_err = _CATALOG.get("error") or ""
            cat_text = list(_CATALOG.get("text") or [])
        if cat_at > 0 and not cat_err and cat_text:
            base_items = [
                {"id": it["id"], "label": it.get("id") or it.get("label"),
                 "vision": bool(it.get("vision"))}
                for it in cat_text if isinstance(it, dict) and it.get("id")
            ]
    custom = (load_custom_models().get(pid) or {}).get(kind) or []
    seen = set()
    out = []
    for it in base_items:
        ident = str(it.get("id") or it.get("key") or "").strip().lower()
        if ident:
            seen.add(ident)
        out.append(it)
    for it in custom:
        if not isinstance(it, dict):
            continue
        mid = str(it.get("id") or it.get("key") or "").strip()
        if not mid or mid.lower() in seen:
            continue
        seen.add(mid.lower())
        entry = _infer_custom_entry(pid, kind, mid, it.get("label") or mid, it.get("badge") or "新增")
        for k, v in it.items():
            if k not in ("custom",) and v is not None and v != "":
                entry[k] = v
        entry["custom"] = True
        out.append(entry)
    return out


def add_custom_model(pid: str, kind: str, model_id: str, label: str = "", badge: str = "") -> dict:
    if kind not in ("image", "text", "video"):
        return {"ok": False, "error": "模型类型必须是 image / text / video"}
    mid = str(model_id or "").strip()
    if not mid or len(mid) > 120:
        return {"ok": False, "error": "模型 ID 不能为空且不超过 120 字符"}
    data = load_custom_models()
    pbox = data.setdefault(pid, {})
    arr = pbox.setdefault(kind, [])
    entry = _infer_custom_entry(pid, kind, mid, label or mid, badge or "新增")
    arr = [x for x in arr if str(x.get("id") or "").strip().lower() != mid.lower()]
    arr.append(entry)
    pbox[kind] = arr
    save_custom_models(data)
    return {"ok": True, "entry": entry}


def del_custom_model(pid: str, kind: str, model_id: str) -> dict:
    mid = str(model_id or "").strip().lower()
    data = load_custom_models()
    pbox = data.get(pid)
    if not isinstance(pbox, dict):
        return {"ok": True}
    if kind in ("image", "text", "video") and isinstance(pbox.get(kind), list):
        pbox[kind] = [x for x in pbox[kind] if str(x.get("id") or x.get("key") or "").strip().lower() != mid]
    else:
        for k in ("image", "text", "video"):
            if isinstance(pbox.get(k), list):
                pbox[k] = [x for x in pbox[k] if str(x.get("id") or x.get("key") or "").strip().lower() != mid]
    save_custom_models(data)
    return {"ok": True}


def _classify_discovered_model(pid: str, mid: str, display_name: str = "") -> str:
    low = (mid + " " + display_name).lower()
    if any(tok in low for tok in ("embedding", "embed-", "aqa", "whisper", "tts", "audio-only", "transcribe", "moderation", "rerank")):
        return ""
    if any(tok in low for tok in ("veo", "sora", "seedance", "kling", "hailuo", "video", "omni-1", "omni-2", "wanx-v", "wan2")):
        return "video"
    if any(tok in low for tok in ("image", "imagen", "banana", "dall-e", "seedream", "flux", "ideogram", "kolors", "jimeng", "qwen-image")):
        return "image"
    return "text"


def discover_provider_models(pid: str) -> dict:
    """用当前供应商已配置的 Key 实时拉取云端最新模型列表，找出未内置的新模型。"""
    spec = provider_spec(pid)
    if not spec:
        return {"ok": False, "error": "未知供应商"}
    keys = load_keys(pid)
    if not keys:
        return {"ok": False, "error": "请先为 %s 配置 API Key" % spec["label"]}
    key = keys[0]["key"]
    base = str(spec.get("base") or "").rstrip("/")
    raw_list = []
    if spec.get("customProvider"):
        res_f = _fetch_custom_models(
            spec["base"], key, spec.get("protocol") or "openai_compat",
            spec.get("headers") or {}, raw_exact=bool(spec.get("rawExact")),
        )
        if not res_f.get("ok"):
            return {"ok": False, "error": res_f.get("error") or "拉取模型失败", "manualOnly": True}
        for mid in res_f.get("models") or []:
            raw_list.append({"id": mid, "label": mid})
    else:
        try:
            if pid == "google":
                r = requests.get(base + "/models?pageSize=200", headers={"x-goog-api-key": key}, timeout=(8, 20))
                if r.status_code >= 400:
                    return {"ok": False, "error": "Google 拉取模型失败（HTTP %d）" % r.status_code}
                for m in (r.json() or {}).get("models") or []:
                    mid = str(m.get("name") or "").replace("models/", "").strip()
                    if mid:
                        raw_list.append({"id": mid, "label": str(m.get("displayName") or mid).strip()})
            else:
                urls = [base + "/models"]
                if spec.get("base_alt"):
                    urls.append(str(spec["base_alt"]).rstrip("/") + "/models")
                r = None
                for u in urls:
                    r = requests.get(u, headers={"Authorization": "Bearer " + key}, timeout=(8, 20))
                    if r.status_code < 400:
                        break
                if r is None or r.status_code >= 400:
                    code = r.status_code if r is not None else 0
                    return {"ok": False, "error": "%s 暂不支持自动枚举 /models（HTTP %d），请使用下方「手动添加模型 ID」" % (spec["label"], code)}
                payload = r.json() or {}
                items = payload.get("data") or payload.get("models") or []
                for m in items:
                    if isinstance(m, dict):
                        mid = str(m.get("id") or m.get("model") or "").strip()
                        if mid:
                            raw_list.append({"id": mid, "label": str(m.get("name") or m.get("display_name") or mid).strip()})
                    elif isinstance(m, str) and m.strip():
                        raw_list.append({"id": m.strip(), "label": m.strip()})
        except requests.RequestException as exc:
            return {"ok": False, "error": "网络拉取模型列表失败：%s" % exc}
        except ValueError:
            return {"ok": False, "error": "接口返回的模型列表不是合法 JSON"}

    existing = set()
    for k in ("image", "text", "video"):
        for it in _merged_provider_list(pid, k):
            existing.add(str(it.get("id") or "").strip().lower())
            existing.add(str(it.get("key") or "").strip().lower())

    discovered = []
    seen = set()
    for item in raw_list:
        mid = item["id"]
        low = mid.lower()
        if low in seen:
            continue
        seen.add(low)
        kind = _classify_discovered_model(pid, mid, item.get("label") or "")
        if not kind:
            continue
        discovered.append({
            "id": mid,
            "label": item.get("label") or mid,
            "kind": kind,
            "exists": low in existing,
        })
    discovered.sort(key=lambda x: (x["exists"], 0 if x["kind"] == "image" else (1 if x["kind"] == "video" else 2), x["id"]))
    new_only = [x for x in discovered if not x["exists"]]
    return {"ok": True, "provider": pid, "total": len(discovered), "newCount": len(new_only), "models": discovered[:120]}


def model_entry(pid: str, want: str) -> dict:
    """按 key / 完整 id / 别名找一个图片模型条目（含自定义/同步模型），找不到返回 {}。"""
    items = _merged_provider_list(pid, "image")
    name = str(want or "").strip()
    for item in items:
        if name and name in (item.get("key"), item.get("id")):
            return item
    if name:
        alias = {
            "flash": "fast", "sensenova-u1-fast": "fast",
            "gpt-image-1": "gpt-image-2.6-sunburst",
            "nano-banana": "nano-banana-2",
            "qwen-image": "qwen-image-3.0-pro",
            "qwen-image-edit": "qwen-image-3.0-pro",
            "qwen-image-2.1-pro": "qwen-image-3.0-pro",
            "qwen-image-2.1-turbo": "qwen-image-3.0",
            "gemini-2.5-flash-image": "nano-banana-2",
        }
        if name in alias:
            for item in items:
                if item.get("key") == alias[name]:
                    return item
    return items[0] if items else {}


def text_entry(pid: str, want: str) -> dict:
    items = _merged_provider_list(pid, "text")
    name = str(want or "").strip()
    for item in items:
        if name and name in (item.get("id"), item.get("label")):
            return item
    return items[0] if items else {}


def voice_entry(pid: str, want: str) -> dict:
    items = _merged_provider_list(pid, "voice")
    name = str(want or "").strip()
    for item in items:
        if name and name in (item.get("id"), item.get("label")):
            return item
    return items[0] if items else {}


# ---- .env 读写（多密钥：SNC_KEY_<PROVIDER>_<n>_ENC / _NAME）----
# 单次请求里 env_map() 会被调用 6 次以上（分流、密钥、模型、标签各读一遍），
# 全都落到磁盘。按 (mtime, size) 缓存，文件一改签名就变，不需要手动失效。
_ENV_CACHE = {"sig": None, "data": {}}


def _env_sig(path: str):
    try:
        st = os.stat(path)
    except OSError:
        return None
    return (path, st.st_mtime_ns, st.st_size)


def env_map() -> dict:
    path = env_path()
    sig = _env_sig(path)
    with _STATE_LOCK:
        if sig is not None and _ENV_CACHE["sig"] == sig:
            return dict(_ENV_CACHE["data"])
    data = {}
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8-sig") as fh:
                for line in fh:
                    stripped = line.strip()
                    if not stripped or stripped.startswith("#") or "=" not in stripped:
                        continue
                    name, value = stripped.split("=", 1)
                    data[name.strip()] = value.strip().strip('"').strip("'")
        except OSError as exc:
            log("read .env failed: %s" % exc)
    if sig is not None:
        with _STATE_LOCK:
            _ENV_CACHE["sig"] = sig
            _ENV_CACHE["data"] = data
    return dict(data)


def env_write(data: dict) -> None:
    target = env_path()
    folder = os.path.dirname(target)
    if folder:
        os.makedirs(folder, exist_ok=True)
    tmp = "%s.%d.%d.tmp" % (target, os.getpid(), threading.get_ident())
    with _STATE_LOCK:
        try:
            with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
                fh.write("\n".join("%s=%s" % (k, v) for k, v in data.items()) + "\n")
            if os.name != "nt":
                try:
                    os.chmod(tmp, stat.S_IRUSR | stat.S_IWUSR)
                except OSError:
                    pass
            os.replace(tmp, target)
        finally:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass
        # 签名可能因同一时间片内的写入而不变，写完全局失效一次更稳
        _ENV_CACHE["sig"] = None
        _ENV_CACHE["data"] = {}
    try:
        os.chmod(target, stat.S_IRUSR | stat.S_IWUSR)
    except OSError:
        pass


def _slot(pid: str, n: int, suffix: str) -> str:
    return "SNC_KEY_%s_%d_%s" % (pid.upper(), n, suffix)


def load_keys(pid: str, env=None) -> list:
    """读出某家配置的所有密钥（明文，仅服务端内存）。"""
    env = env_map() if env is None else env
    keys = []
    seen_vals = set()
    if str(pid or "").startswith("cp_"):
        cp_enc = env.get(_cp_env_slot(pid))
        cp_val = (_decrypt_secret(cp_enc) or "") if cp_enc else ""
        if cp_val:
            seen_vals.add(cp_val)
            keys.append({
                "id": "%s-cp" % pid,
                "slot": 0,
                "label": "主密钥",
                "key": cp_val,
            })
    for n in range(1, KEY_SLOTS + 1):
        enc = env.get(_slot(pid, n, "ENC"))
        plain = env.get(_slot(pid, n, ""))
        value = ""
        if enc:
            value = _decrypt_secret(enc) or ""
        if not value and plain:
            value = plain
        if not value or value in seen_vals:
            continue
        seen_vals.add(value)
        keys.append({
            "id": "%s-%d" % (pid, n),
            "slot": n,
            "label": env.get(_slot(pid, n, "NAME")) or ("密钥 %d" % n),
            "key": value,
        })
    if not keys and pid == "sensenova":
        legacy = env.get("SENSENOVA_API_KEY_ENC")
        value = (_decrypt_secret(legacy) or "") if legacy else ""
        if not value:
            value = env.get("SENSENOVA_API_KEY") or ""
        if value:
            keys.append({"id": "sensenova-1", "slot": 1, "label": "主账号", "key": value})
    if not keys and str(pid or "").startswith("cp_"):
        spec = _custom_provider_spec(pid)
        if spec.get("keyOptional"):
            return [{"id": "%s-local" % pid, "slot": 0, "label": "本地免密",
                     "key": "", "mask": "local", "keyless": True}]
    for item in keys:
        item["mask"] = mask(item["key"])
    return keys


def add_key(pid: str, key: str, label: str = "") -> dict:
    """追加一把钥匙；已在表里（同一把明文）就更新标签。返回 (action, entry)。"""
    env = env_map()
    keys = load_keys(pid, env)
    key = (key or "").strip()
    for item in keys:
        if item["key"] == key:
            env[_slot(pid, item["slot"], "NAME")] = (label or item["label"]).strip()
            env_write(env)
            return "updated", item
    if len(keys) >= KEY_SLOTS:
        return "full", {}
    used = set(item["slot"] for item in keys)
    slot = next((n for n in range(1, KEY_SLOTS + 1) if n not in used), 1)
    env[_slot(pid, slot, "ENC")] = _encrypt_secret(key)
    env[_slot(pid, slot, "NAME")] = (label or ("密钥 %d" % slot)).strip()
    env.pop(_slot(pid, slot, ""), None)
    env_write(env)
    return "added", {"id": "%s-%d" % (pid, slot), "slot": slot,
                     "label": env[_slot(pid, slot, "NAME")], "key": key, "mask": mask(key)}


def drop_key(pid: str, key_id: str = "", slot: int = 0) -> bool:
    env = env_map()
    keys = load_keys(pid, env)
    target = 0
    for item in keys:
        if (key_id and item["id"] == key_id) or (slot and item["slot"] == slot):
            target = item["slot"]
            break
    if not target:
        return False
    for suffix in ("ENC", "NAME", ""):
        env.pop(_slot(pid, target, suffix), None)
    if pid == "sensenova" and not [n for n in range(1, KEY_SLOTS + 1)
                                   if env.get(_slot(pid, n, "ENC"))]:
        env.pop("SENSENOVA_API_KEY_ENC", None)
        env.pop("SENSENOVA_API_KEY", None)
    env_write(env)
    return True


def provider_model(pid: str, env=None) -> str:
    env = env_map() if env is None else env
    name = env.get("SNC_MODEL_%s" % pid.upper()) or ""
    return model_entry(pid, name).get("key", "")


def _route_model(pid: str, name: str, task: str) -> str:
    """分流里的模型名要按任务分别解析：润色指文本模型，语音指语音模型，出图指图片模型。"""
    if task == "voice":
        return voice_entry(pid, name).get("id", "")
    entry = text_entry(pid, name) if task == "polish" else model_entry(pid, name)
    return entry.get("id") if task == "polish" else entry.get("key", "")


def load_routes(env=None) -> dict:
    env = env_map() if env is None else env
    raw = env.get("SNC_ROUTE_JSON") or ""
    routes = dict(DEFAULT_ROUTES)
    if raw:
        try:
            data = json.loads(raw)
            if isinstance(data, dict):
                for task, target in data.items():
                    if task not in routes or not isinstance(target, str):
                        continue
                    t = target.strip()
                    if task == "voice" and t.lower() == "auto":
                        routes["voice"] = "auto"
                        continue
                    if ":" in t:
                        pid, mkey = t.split(":", 1)
                        if provider_spec(pid):
                            got = _route_model(pid, mkey, task)
                            if got:
                                routes[task] = "%s:%s" % (pid, got)
        except ValueError:
            log("SNC_ROUTE_JSON 解析失败，用默认分流")
    return routes


def save_routes(routes: dict) -> dict:
    clean = dict(DEFAULT_ROUTES)
    for task in clean:
        target = str((routes or {}).get(task) or "").strip()
        if task == "voice" and target.lower() == "auto":
            clean["voice"] = "auto"
            continue
        if ":" not in target:
            continue
        pid, mkey = target.split(":", 1)
        if not provider_spec(pid):
            continue
        got = _route_model(pid, mkey, task)
        if got:
            clean[task] = "%s:%s" % (pid, got)
    env = env_map()
    env["SNC_ROUTE_JSON"] = json.dumps(clean, ensure_ascii=False, separators=(",", ":"))
    env_write(env)
    return clean


def provider_state(pid: str, env=None) -> dict:
    """给前端用的供应商快照：不含明文，只给打码与能力。"""
    spec = provider_spec(pid)
    if not spec:
        return {}
    env = env_map() if env is None else env
    keys = load_keys(pid, env)
    images = []
    for item in _merged_provider_list(pid, "image"):
        row = dict(item)
        row["provider"] = pid
        row["value"] = "%s:%s" % (pid, item["key"])
        row["ready"] = bool(keys)
        row["price"] = GOOGLE_IMAGE_PRICE.get(item["id"]) or {}
        images.append(row)
    videos = []
    for item in _merged_provider_list(pid, "video"):
        row = dict(item)
        row["provider"] = pid
        row["value"] = "%s:%s" % (pid, item["key"])
        row["ready"] = bool(keys)
        videos.append(row)
    text = [dict(item, provider=pid, value="%s:%s" % (pid, item["id"]))
            for item in _merged_provider_list(pid, "text")]
    voice = [dict(item, provider=pid, value="%s:%s" % (pid, item["id"]), ready=bool(keys))
             for item in _merged_provider_list(pid, "voice")]
    out = {
        "id": pid,
        "label": spec["label"],
        "tag": spec.get("tag", ""),
        "hint": spec.get("hint", ""),
        "base": spec["base"],
        "keyPrefix": spec.get("key_prefix", ""),
        "configured": bool(keys),
        "keys": [{"id": k["id"], "slot": k["slot"], "label": k["label"], "mask": k["mask"]}
                 for k in keys],
        "image": images,
        "video": videos,
        "text": text,
        "voice": voice,
        "defaultImage": model_entry(pid, provider_model(pid, env)).get("key", ""),
        "defaultText": (text[0]["value"] if text else ""),
        "caps": dict(spec.get("caps") or {}),
    }
    if spec.get("customProvider"):
        out["customProvider"] = True
        out["protocol"] = spec.get("protocol", "openai_compat")
        out["baseRaw"] = spec.get("baseRaw", spec["base"])
        out["rawExact"] = bool(spec.get("rawExact"))
        out["imageMode"] = spec.get("imageMode", "images_api")
        out["headers"] = dict(spec.get("headers") or {})
        out["keyOptional"] = bool(spec.get("keyOptional"))
        out["preset"] = spec.get("preset", "")
        out["rawModels"] = list(spec.get("rawModels") or [])
    return out


def providers_payload(env=None) -> dict:
    env = env_map() if env is None else env
    order = all_provider_ids(env)
    return {
        "ok": True,
        "order": order,
        "providers": [provider_state(pid, env) for pid in order],
        "routes": load_routes(env),
        "anyConfigured": any(load_keys(pid, env) for pid in order),
    }


def pick_target(body: dict, env=None):
    """决定这次请求打到哪家、用哪个模型。

    优先级：请求里显式带 provider > 任务分流（task=text2img/inpaint）> 默认分流。
    返回 (provider, entry, error)，error 是 (code, message, http_status) 或 None。
    """
    env = env_map() if env is None else env
    routes = load_routes(env)
    task = str(body.get("task") or "").strip().lower()
    if task not in ("text2img", "inpaint"):
        task = "text2img"
    want_pid = str(body.get("provider") or "").strip().lower()
    want_model = str(body.get("model") or "").strip()

    target = routes.get(task) or DEFAULT_ROUTES["text2img"]
    t_pid, t_model = (target.split(":", 1) + [""])[:2]

    if want_pid:
        # 显式点名了供应商就必须是它：以前查不到会静默回落到默认分流并真出图，
        # 用户以为在测别家、额度却花在默认那家上。
        if not provider_spec(want_pid):
            return "", {}, ("provider", "未知的供应商：%s；可选：%s"
                            % (want_pid, " / ".join(all_provider_ids(env))), 400)
        pid = want_pid
        if not want_model:
            # 没指定模型时用这家自己设置里存的，而不是别家分流里的模型名
            want_model = provider_model(pid, env)
    else:
        pid = t_pid
        if not want_model:
            want_model = t_model

    spec = provider_spec(pid)
    if not spec:
        return "", {}, ("provider", "供应商 %s 不可用" % (pid or "?"), 400)

    items = _merged_provider_list(pid, "image")
    chosen = {}
    for item in items:
        if want_model and want_model in (item["key"], item["id"]):
            chosen = item
            break
    if not chosen and not want_model:
        chosen = items[0] if items else {}
    if not chosen:
        names = " / ".join(i["key"] for i in items)
        return "", {}, ("model", "%s 没有图片模型 %s；可用：%s"
                        % (spec["label"], want_model, names), 200)
    return pid, chosen, None


def sensenova_key(env=None) -> str:
    """只取 SenseNova 自身配置的密钥；绝不回落到其他第三方供应商 Key。"""
    env = env_map() if env is None else env
    ks = load_keys("sensenova", env)
    if ks and ks[0].get("key"):
        return ks[0]["key"]
    legacy, _ = load_env()
    return legacy or ""


def primary_key() -> str:
    """兼容别名（v3.18.0 安全收敛）：仅返回 SenseNova 密钥，绝不跨供应商回落。"""
    return sensenova_key()


def migrate_legacy_keys() -> None:
    """老版本只有一把 SENSENOVA_API_KEY[_ENC]，首次启动搬到多密钥槽位 1。"""
    env = env_map()
    if env.get(_slot("sensenova", 1, "ENC")) or env.get(_slot("sensenova", 1, "")):
        return
    legacy_enc = env.get("SENSENOVA_API_KEY_ENC")
    legacy_plain = env.get("SENSENOVA_API_KEY")
    if not legacy_enc and not legacy_plain:
        return
    value = (_decrypt_secret(legacy_enc) or "") if legacy_enc else ""
    if not value:
        value = legacy_plain or ""
    if not value:
        return
    env[_slot("sensenova", 1, "ENC")] = _encrypt_secret(value)
    env[_slot("sensenova", 1, "NAME")] = "主账号"
    if env.get("SENSENOVA_MODEL"):
        env.setdefault("SNC_MODEL_SENSENOVA", env["SENSENOVA_MODEL"])
    env.pop("SENSENOVA_API_KEY_ENC", None)
    env.pop("SENSENOVA_API_KEY", None)
    env_write(env)
    log("migrated legacy key to SNC_KEY_SENSENOVA_1_ENC")


LAST_PAGE_PING = 0.0


# --------------------------------------------------------------------------
# 路径与日志
# --------------------------------------------------------------------------
def _is_packaged_runtime() -> bool:
    """判断当前是否运行在冻结/Nuitka 编译产物中（非源码 python 直跑）。"""
    return bool(getattr(sys, "frozen", False) or ("__compiled__" in globals()))


def app_dir() -> str:
    """打包后是可执行文件真实所在目录（解开 .deb 软链），否则是源码目录。"""
    if _is_packaged_runtime():
        return os.path.dirname(os.path.realpath(sys.executable))
    return os.path.dirname(os.path.realpath(__file__))


def asset_dir() -> str:
    """canvas.html 的位置：onefile 时在 PyInstaller 的临时解包目录。"""
    if _is_packaged_runtime():
        return getattr(sys, "_MEIPASS", app_dir())
    return os.path.dirname(os.path.realpath(__file__))


DATA_DIR_NAME = "InfiniteCanvas"
_LEGACY_DATA_DIR_NAME = "SenseNovaCanvas"


def data_dir() -> str:
    """per-user 可写目录：画布数据库、加密密钥、日志与浏览器 profile 都在这里。"""
    return platform_os.resolve_data_dir(DATA_DIR_NAME, (_LEGACY_DATA_DIR_NAME,))


LOG_PATH = os.path.join(data_dir(), "app.log")

# v2.6 · B2 自动更新通道：版本清单放在 exe 同目录的 update.json，
# 结构 {"latest":"2.6.0","notes":"...","url":"https://..."}。没有清单也不报错，
# 前端「检查更新」会明确提示"未配置版本清单"。
APP_VERSION = "3.19.0"

# 本次进程实际拿到 / 想要的端口。端口是 IndexedDB 的 origin 的一部分，
# 换了端口就等于换了"站点"，旧画布看不到。这两个数字只用于在页面上说清楚。
PORT_INFO = {"want": 0, "got": 0}
UPDATE_MANIFEST = os.path.join(app_dir(), "update.json")
UPDATE_REPO = "1490459250li-hub/infinite-canvas"
UPDATE_REMOTE_MANIFEST_URL = (
    "https://github.com/%s/releases/latest/download/update.json" % UPDATE_REPO
)
UPDATE_REMOTE_API_URL = (
    "https://api.github.com/repos/%s/releases/latest" % UPDATE_REPO
)
_UPDATE_ALLOWED_HOSTS = (
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "raw.githubusercontent.com",
)
_REMOTE_UPDATE_CACHE = {"at": 0.0, "data": None}
_REMOTE_UPDATE_TTL = 300.0


def _ver_key(text) -> tuple:
    """把 "3.5.1" / "v3.6" 这类版本号变成可比较的元组。解析不出来的按 0 算。"""
    out = []
    for piece in str(text or "").strip().lstrip("vV").split("."):
        digits = ""
        for ch in piece:
            if not ch.isdigit():
                break
            digits += ch
        out.append(int(digits) if digits else 0)
    while len(out) < 3:
        out.append(0)
    return tuple(out[:3])


_UPDATE_ALLOWED_EXTS = (".exe", ".zip", ".dmg", ".appimage", ".deb")


def _infer_update_kind(url: str, explicit_kind: str = "") -> str:
    k = str(explicit_kind or "").strip().lower()
    if k in ("setup", "zip", "dmg", "appimage", "deb"):
        return k
    path_low = str(url or "").strip().lower().split("?", 1)[0]
    if path_low.endswith(".exe"):
        return "setup"
    if path_low.endswith(".dmg"):
        return "dmg"
    if path_low.endswith(".appimage"):
        return "appimage"
    if path_low.endswith(".deb"):
        return "deb"
    return "zip"


def _validate_remote_update_url(url: str) -> tuple:
    """校验远端升级包地址：必须为受信任 HTTPS 域名且指向受支持的安装包资产（禁止网页 HTML）。"""
    u = str(url or "").strip()
    if not u:
        return False, "版本清单缺少升级包地址"
    try:
        parsed = urlparse(u)
    except ValueError:
        return False, "升级包地址格式无效"
    scheme = (parsed.scheme or "").lower()
    host = (parsed.hostname or "").lower()
    path_low = (parsed.path or "").lower()
    test_override = bool(os.environ.get("SNC_UPDATE_URL"))
    if test_override and scheme in ("http", "https") and host in ("127.0.0.1", "localhost"):
        pass
    elif scheme != "https" or host not in _UPDATE_ALLOWED_HOSTS:
        return False, "远端升级包地址不在受信任的 GitHub HTTPS 白名单内：%s" % (host or u)
    if not path_low.endswith(_UPDATE_ALLOWED_EXTS):
        return False, "远端升级地址必须直接指向安装包资产（.exe/.zip/.dmg/.AppImage/.deb），不能是网页：%s" % u
    return True, ""


def _select_update_asset(manifest: dict, asset_key: str | None = None) -> dict:
    """从多平台或旧版 update.json 中按当前平台选择资产（兼容无 assets 字段的旧清单）。"""
    if not isinstance(manifest, dict):
        return {"url": "", "sha256": "", "size": 0, "kind": "zip"}
    key = (asset_key or platform_os.update_asset_key()).strip().lower()
    assets = manifest.get("assets")
    chosen = None
    if isinstance(assets, dict) and assets:
        cand = assets.get(key)
        if not (isinstance(cand, dict) and str(cand.get("url") or "").strip()):
            if key == "linux-x64-deb":
                cand = assets.get("linux-x64")
        if isinstance(cand, dict) and str(cand.get("url") or "").strip():
            chosen = cand
        elif key == "win-x64" and str(manifest.get("url") or "").strip():
            chosen = manifest
    elif str(manifest.get("url") or "").strip():
        # 旧版仅含顶层 url/sha256 的清单：全平台兼容回退
        chosen = manifest

    if not isinstance(chosen, dict):
        return {"url": "", "sha256": "", "size": 0, "kind": "zip"}
    url = str(chosen.get("url") or "").strip()
    sha = str(chosen.get("sha256") or "").strip().lower()
    try:
        size = int(chosen.get("size") or 0)
    except (TypeError, ValueError):
        size = 0
    kind = _infer_update_kind(url, str(chosen.get("kind") or ""))
    return {"url": url, "sha256": sha, "size": size, "kind": kind}


def _classify_release_asset(name: str) -> tuple[str, str] | None:
    nm = str(name or "").strip().lower()
    if nm.endswith(".exe") and "setup" in nm:
        return "win-x64", "setup"
    if nm.endswith(".dmg"):
        if "arm64" in nm or "aarch64" in nm:
            return "darwin-arm64", "dmg"
        if "x64" in nm or "x86_64" in nm or "intel" in nm:
            return "darwin-x64", "dmg"
    if nm.endswith(".appimage"):
        return "linux-x64", "appimage"
    if nm.endswith(".deb"):
        return "linux-x64-deb", "deb"
    return None


def _extract_asset_sha(asset: dict) -> str:
    digest = str((asset or {}).get("digest") or "").strip().lower()
    if digest.startswith("sha256:"):
        cand = digest.split(":", 1)[1].strip()
        if re.fullmatch(r"[0-9a-f]{64}", cand):
            return cand
    return ""


def _parse_github_release(rel: dict, asset_key: str | None = None) -> dict:
    """从 GitHub Releases API JSON 提取最新版本号、多平台资产映射、当前平台安装包直链与 SHA-256。"""
    if not isinstance(rel, dict):
        return {}
    latest = str(rel.get("tag_name") or "").strip().lstrip("vV")
    assets = rel.get("assets") or []
    body = str(rel.get("body") or "").strip()
    body_sha = ""
    if body:
        m = re.search(r"SHA-?256[^\da-fA-F]{1,12}([0-9a-fA-F]{64})", body, re.I)
        if m:
            body_sha = m.group(1).lower()

    assets_map: dict[str, dict] = {}
    legacy_fallback = None
    for a in assets:
        if not isinstance(a, dict):
            continue
        nm = str(a.get("name") or "")
        url = str(a.get("browser_download_url") or "").strip()
        if not url:
            continue
        size = int(a.get("size") or 0)
        sha = _extract_asset_sha(a)
        classified = _classify_release_asset(nm)
        if classified:
            akey, akind = classified
            if akey not in assets_map:
                assets_map[akey] = {
                    "url": url,
                    "sha256": sha,
                    "size": size,
                    "kind": akind,
                }
        if legacy_fallback is None and nm.lower().endswith((".exe", ".zip")):
            legacy_fallback = {
                "url": url,
                "sha256": sha,
                "size": size,
                "kind": _infer_update_kind(url),
            }

    want_key = (asset_key or platform_os.update_asset_key()).strip().lower()
    chosen = assets_map.get(want_key)
    if not chosen and want_key == "linux-x64-deb":
        chosen = assets_map.get("linux-x64")
    if not chosen:
        # 旧版仅含 Windows 安装包的 Release：回退到 win-x64 或首个 .exe/.zip
        chosen = assets_map.get("win-x64") or legacy_fallback or {}

    chosen_sha = str(chosen.get("sha256") or "")
    if not chosen_sha and body_sha:
        chosen_sha = body_sha
        if want_key in assets_map and not assets_map[want_key].get("sha256"):
            assets_map[want_key]["sha256"] = body_sha

    return {
        "latest": latest,
        "url": str(chosen.get("url") or "").strip(),
        "sha256": chosen_sha,
        "size": int(chosen.get("size") or 0),
        "kind": str(chosen.get("kind") or _infer_update_kind(str(chosen.get("url") or ""))),
        "notes": body[:1600],
        "notesByLocale": {},
        "assets": assets_map,
    }


def _fetch_remote_manifest() -> tuple:
    """按需拉取 GitHub Releases 最新清单（优先 CDN update.json，失败回退 Releases API）。"""
    manifest_url = (os.environ.get("SNC_UPDATE_URL") or UPDATE_REMOTE_MANIFEST_URL).strip()
    api_url = (os.environ.get("SNC_UPDATE_API_URL") or UPDATE_REMOTE_API_URL).strip()
    hdrs = {
        "User-Agent": "Infinite-Canvas/%s" % APP_VERSION,
        "Accept": "application/json",
    }
    err1 = ""
    try:
        req = urllib.request.Request(manifest_url, headers=hdrs)
        with urllib.request.urlopen(req, timeout=10) as resp:
            raw = resp.read(2 * 1024 * 1024).decode("utf-8", "replace")
        data = json.loads(raw)
        if isinstance(data, dict) and data.get("latest"):
            return data, ""
        err1 = "远端清单缺少 latest 字段"
    except Exception as exc:
        err1 = str(exc)

    # 若显式指定了 SNC_UPDATE_URL 且未单独指定 SNC_UPDATE_API_URL，则不再去连公网 GitHub API
    if os.environ.get("SNC_UPDATE_URL") and not os.environ.get("SNC_UPDATE_API_URL"):
        return None, err1

    try:
        req = urllib.request.Request(api_url, headers=hdrs)
        with urllib.request.urlopen(req, timeout=10) as resp:
            rel = json.loads(resp.read(2 * 1024 * 1024).decode("utf-8", "replace"))
        parsed = _parse_github_release(rel)
        if parsed.get("latest"):
            return parsed, ""
        return None, err1 or "GitHub Releases 未返回有效版本"
    except Exception as exc2:
        return None, err1 or str(exc2)


def update_info(check_remote: bool = False, force: bool = False) -> dict:
    asset_key = platform_os.update_asset_key()
    info = {
        "ok": True,
        "current": APP_VERSION,
        "latest": APP_VERSION,
        "hasUpdate": False,
        "manifestMissing": False,
        "notes": "",
        "notesByLocale": {},
        "url": "",
        "sha256": "",
        "size": 0,
        "kind": "",
        "assetKey": asset_key,
        "source": "local",
        "manifest": UPDATE_MANIFEST,
    }
    try:
        with open(UPDATE_MANIFEST, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        latest = str(data.get("latest") or APP_VERSION).strip()
        info["latest"] = latest
        info["notes"] = str(data.get("notes") or "").strip()
        nbl = data.get("notesByLocale")
        if isinstance(nbl, dict):
            info["notesByLocale"] = {
                str(k): str(v).strip() for k, v in nbl.items() if isinstance(k, str) and v
            }
        picked = _select_update_asset(data, asset_key=asset_key)
        info["url"] = picked["url"]
        info["sha256"] = picked["sha256"]
        info["size"] = picked["size"]
        info["kind"] = picked["kind"]
        info["hasUpdate"] = _ver_key(latest) > _ver_key(APP_VERSION)
    except FileNotFoundError:
        info["manifestMissing"] = True
        info["notes"] = "未配置版本清单（把 update.json 放在程序目录即可启用）"
    except Exception as exc:  # 清单写坏了也不该让「检查更新」崩
        info["code"] = "manifest_error"
        info["notes"] = "版本清单读取失败：%s" % exc

    # 本地清单已指向更新版本（例如 tools/stage_update.py 局域网/离线投放）时直接采纳，不联网
    if info["hasUpdate"] or not check_remote:
        return info

    now = time.time()
    use_cache = (not force) and (not os.environ.get("SNC_UPDATE_URL"))
    remote = None
    remote_err = ""
    if use_cache:
        with _STATE_LOCK:
            if _REMOTE_UPDATE_CACHE["data"] and (now - _REMOTE_UPDATE_CACHE["at"]) < _REMOTE_UPDATE_TTL:
                remote = dict(_REMOTE_UPDATE_CACHE["data"])
    if remote is None:
        remote, remote_err = _fetch_remote_manifest()
        if remote is not None and not os.environ.get("SNC_UPDATE_URL"):
            with _STATE_LOCK:
                _REMOTE_UPDATE_CACHE["at"] = now
                _REMOTE_UPDATE_CACHE["data"] = dict(remote)

    if remote is None:
        info["remoteError"] = remote_err or "无法连接 GitHub 检查更新"
        return info

    r_latest = str(remote.get("latest") or APP_VERSION).strip().lstrip("vV")
    info["source"] = "remote"
    info["manifestMissing"] = False
    info["latest"] = r_latest
    picked = _select_update_asset(remote, asset_key=asset_key)
    info["url"] = picked["url"]
    info["sha256"] = picked["sha256"]
    info["size"] = picked["size"]
    info["kind"] = picked["kind"]
    info["notes"] = str(remote.get("notes") or "").strip()
    r_nbl = remote.get("notesByLocale")
    info["notesByLocale"] = (
        {str(k): str(v).strip() for k, v in r_nbl.items() if isinstance(k, str) and v}
        if isinstance(r_nbl, dict) and r_nbl
        else {}
    )
    info["hasUpdate"] = _ver_key(r_latest) > _ver_key(APP_VERSION)
    return info


def log_tail(limit: int = 180) -> str:
    try:
        with open(LOG_PATH, "r", encoding="utf-8", errors="replace") as fh:
            lines = fh.readlines()
        return "".join(lines[-limit:])
    except FileNotFoundError:
        return "（尚无日志文件）"
    except OSError as exc:
        return "（日志读取失败：%s）" % exc


def open_logs_dir() -> dict:
    target = data_dir()
    try:
        platform_os.open_path(target)
        return {"ok": True, "path": target, "file": LOG_PATH}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "path": target, "file": LOG_PATH}


_STREAMS_REDIRECTED = False


# v2.7 · 导出落盘：点「导出」要弹系统的另存为窗口，让用户自己挑位置，
# 而不是静默丢进浏览器的下载目录（打包版里根本看不到下到哪了）。
# 默认关闭，只有真正起窗的 main() 会把它打开；tests/serve.py 直接挂 Handler，
# 因此测试里不会弹窗，前端会自动回退成浏览器下载。
NATIVE_DIALOG = False
_SAVE_DIALOG_ENV = os.environ.get("SNC_SAVE_DIALOG", "").strip().lower()
if _SAVE_DIALOG_ENV in ("0", "false", "off"):
    _SAVE_DIALOG_DISABLED = True
else:
    _SAVE_DIALOG_DISABLED = False


def _save_dialog(default_name: str, ext: str, label: str = "文件"):
    """弹系统另存为对话框（Windows 走 Win32 GetSaveFileNameW；POSIX 委托 platform_os）。

    返回：用户选好的完整路径；空串表示用户取消；None 表示当前环境不支持。
    """
    if os.name != "nt":
        res = platform_os.save_file_dialog(_WIN.get("frame"), default_name, ext, label)
        if res is platform_os.DIALOG_UNAVAILABLE:
            return None
        return res
    try:
        import ctypes
        from ctypes import wintypes
    except Exception:
        return None

    class OPENFILENAMEW(ctypes.Structure):
        _fields_ = [
            ("lStructSize", wintypes.DWORD),
            ("hwndOwner", wintypes.HWND),
            ("hInstance", wintypes.HINSTANCE),
            ("lpstrFilter", wintypes.LPCWSTR),
            ("lpstrCustomFilter", wintypes.LPWSTR),
            ("nMaxCustFilter", wintypes.DWORD),
            ("nFilterIndex", wintypes.DWORD),
            ("lpstrFile", wintypes.LPWSTR),
            ("nMaxFile", wintypes.DWORD),
            ("lpstrFileTitle", wintypes.LPWSTR),
            ("nMaxFileTitle", wintypes.DWORD),
            ("lpstrInitialDir", wintypes.LPCWSTR),
            ("lpstrTitle", wintypes.LPCWSTR),
            ("Flags", wintypes.DWORD),
            ("nFileOffset", wintypes.WORD),
            ("nFileExtension", wintypes.WORD),
            ("lpstrDefExt", wintypes.LPCWSTR),
            ("lCustData", wintypes.LPARAM),
            ("lpfnHook", wintypes.LPVOID),
            ("lpTemplateName", wintypes.LPCWSTR),
            ("pvReserved", wintypes.LPVOID),
            ("dwReserved", wintypes.DWORD),
            ("FlagsEx", wintypes.DWORD),
        ]

    OFN_OVERWRITEPROMPT = 0x00000002
    OFN_NOCHANGEDIR = 0x00000008
    OFN_PATHMUSTEXIST = 0x00001000
    OFN_EXPLORER = 0x00080000

    ext = (ext or "png").lstrip(".").lower()
    buf = ctypes.create_unicode_buffer(default_name or ("导出." + ext), 1024)
    # 过滤器必须用 unicode buffer：Python str 里的 \0 会被 ctypes 截断
    flt = ctypes.create_unicode_buffer(
        "%s (*.%s)\0*.%s\0所有文件 (*.*)\0*.*\0" % (label or "文件", ext, ext)
    )
    ofn = OPENFILENAMEW()
    ofn.lStructSize = ctypes.sizeof(OPENFILENAMEW)
    try:
        ofn.hwndOwner = ctypes.windll.user32.GetForegroundWindow()
    except Exception:
        ofn.hwndOwner = None
    ofn.lpstrFilter = ctypes.cast(flt, wintypes.LPCWSTR)
    ofn.nFilterIndex = 1
    ofn.lpstrFile = ctypes.cast(buf, wintypes.LPWSTR)
    ofn.nMaxFile = 1024
    ofn.lpstrDefExt = ext
    ofn.lpstrTitle = "选择保存位置"
    ofn.Flags = OFN_OVERWRITEPROMPT | OFN_NOCHANGEDIR | OFN_PATHMUSTEXIST | OFN_EXPLORER
    try:
        ok = ctypes.windll.comdlg32.GetSaveFileNameW(ctypes.byref(ofn))
    except Exception:
        return None
    return buf.value if ok else ""


def save_export(payload: dict) -> dict:
    """把前端送来的 base64 存到用户选的位置。"""
    name = str(payload.get("name") or "导出").strip()
    ext = str(payload.get("ext") or "png").strip().lstrip(".").lower() or "png"
    data = payload.get("b64") or ""
    if not isinstance(data, str) or not data:
        return {"ok": False, "error": "没有收到文件内容"}
    if not NATIVE_DIALOG:
        return {"ok": False, "fallback": True, "error": "当前运行方式不支持系统另存为窗口"}
    # 先弹「另存为」再解码写盘：避免大图在弹窗前阻塞数秒，且用户取消时零解码开销
    target = _save_dialog(name, ext, payload.get("label") or "文件")
    if target is None:
        return {"ok": False, "fallback": True, "error": "系统对话框不可用"}
    if target == "":
        return {"ok": True, "canceled": True}
    try:
        raw = base64.b64decode(data, validate=False)
    except Exception as exc:
        return {"ok": False, "error": "数据解码失败：%s" % exc}
    if not raw:
        return {"ok": False, "error": "文件内容是空的"}
    try:
        parent = os.path.dirname(target)
        if parent and not os.path.isdir(parent):
            os.makedirs(parent, exist_ok=True)
        with open(target, "wb") as fh:
            fh.write(raw)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    log("导出 %s (%d bytes)" % (target, len(raw)))
    return {"ok": True, "path": target, "bytes": len(raw)}


def save_zip(payload: dict) -> dict:
    """v3.7.7：分层素材包。把多个 base64 文件打成一个 ZIP，只弹一次「另存为」。"""
    name = str(payload.get("name") or "图层拆分.zip").strip()
    if not name.lower().endswith(".zip"):
        name += ".zip"
    files = payload.get("files") or []
    if not isinstance(files, list) or not files:
        return {"ok": False, "error": "没有收到文件内容"}
    buf = io.BytesIO()
    try:
        with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
            seen = set()
            for f in files:
                if not isinstance(f, dict):
                    continue
                fn = str(f.get("name") or "").strip().replace("\\", "/").lstrip("/")
                if not fn or fn in seen:
                    continue
                seen.add(fn)
                zf.writestr(fn, base64.b64decode(str(f.get("b64") or ""), validate=False))
        raw = buf.getvalue()
    except Exception as exc:
        return {"ok": False, "error": "打包失败：%s" % exc}
    if not raw:
        return {"ok": False, "error": "文件内容是空的"}
    if not NATIVE_DIALOG:
        return {"ok": False, "fallback": True, "error": "当前运行方式不支持系统另存为窗口"}
    target = _save_dialog(name, "zip", "分层素材包")
    if target is None:
        return {"ok": False, "fallback": True, "error": "系统对话框不可用"}
    if target == "":
        return {"ok": True, "canceled": True}
    try:
        parent = os.path.dirname(target)
        if parent and not os.path.isdir(parent):
            os.makedirs(parent, exist_ok=True)
        with open(target, "wb") as fh:
            fh.write(raw)
    except OSError as exc:
        return {"ok": False, "error": str(exc)}
    log("导出 ZIP %s (%d bytes)" % (target, len(raw)))
    return {"ok": True, "path": target, "bytes": len(raw)}


# ---------------- v3.8.0 · 存档备份 / 恢复（换电脑继承记录） ----------------
# 画布 / 技能 / MCP 连接全在 IndexedDB 里，跟着 WebView2 profile 走。
# 换一台电脑只装新包是拿不到旧记录的，所以这里让前端把整个库导成一个
# `.sncbak`（gzip 过的 JSON，图片按 data URL 内联）流式落盘。
# 恢复不需要后端读文件：前端用 <input type=file> 自己读、自己写回 IndexedDB，
# 既省一个「任意路径读取」的口子，也不用新开一个下载接口。
BACKUP_EXT = "sncbak"
BACKUP_LIMIT = 3 * 1024 * 1024 * 1024      # 单个备份上限 3 GB


def backup_dialog(name: str):
    """弹系统「另存为」，返回 (ok, target_or_error)。

    注意先弹窗再收请求体：用户可能要想一会儿，而请求体还在 TCP 缓冲里等着，
    本地回环没有那么点容量焦虑。
    """
    raw = str(name or "").strip() or "无限画布存档"
    if not raw.lower().endswith("." + BACKUP_EXT):
        raw += "." + BACKUP_EXT
    if not NATIVE_DIALOG:
        return False, "当前运行方式不支持系统另存为窗口"
    target = _save_dialog(raw, BACKUP_EXT, "无限画布存档")
    if target is None:
        return False, "系统对话框不可用"
    return True, target


def backup_auto_target() -> str:
    """恢复存档前自动留一份底：%LOCALAPPDATA%\\SenseNovaCanvas\\backups\\auto-<时间>.sncbak。

    不弹窗、不问人，只保留最近 5 份，防止「导错文件把当前画布覆盖掉」这种事故。
    """
    root = os.path.join(data_dir(), "backups")
    try:
        os.makedirs(root, exist_ok=True)
    except OSError:
        return ""
    name = "auto-%s.%s" % (time.strftime("%Y%m%d-%H%M%S"), BACKUP_EXT)
    target = os.path.join(root, name)
    try:
        olds = sorted(
            (os.path.join(root, fn) for fn in os.listdir(root)
             if fn.startswith("auto-") and fn.endswith("." + BACKUP_EXT)),
            key=os.path.getmtime, reverse=True,
        )
        for stale in olds[4:]:
            os.remove(stale)
    except OSError:
        pass
    return target


# ---------------- v3.8.0 · 一键更新 ----------------
UPDATE_DIR = os.path.join(data_dir(), "update")
UPDATE_ZIP_LIMIT = 2 * 1024 * 1024 * 1024   # 升级包上限 2 GB


def _ps_quote(text: str) -> str:
    """PowerShell 单引号字符串：单引号自身写两遍。"""
    return "'" + str(text).replace("'", "''") + "'"


def _update_source(url: str):
    """把清单里的 url 解析成 ('file', path) 或 ('http', url)。

    支持三种写法，方便没有服务器的场景：
      https://…/无限画布-v3.8.0-win64.zip   —— 线上分发
      local:releases/无限画布-v3.8.0.zip     —— exe 同目录下的相对路径（局域网共享盘也行）
      直接写相对路径                         —— 同上，省略 local: 前缀
    """
    u = str(url or "").strip()
    if not u:
        return None, "版本清单里没有填 url（升级包地址）"
    low = u.lower()
    if low.startswith("local:"):
        rel = u.split(":", 1)[1].strip().lstrip("/\\")
        target = os.path.abspath(os.path.join(app_dir(), rel))
        if os.path.isfile(target):
            return ("file", target), ""
        return None, "找不到升级包：%s" % target
    if low.startswith(("http://", "https://")):
        return ("http", u), ""
    target = os.path.abspath(os.path.join(app_dir(), u))
    if os.path.isfile(target):
        return ("file", target), ""
    return None, "不认识的升级包地址：%s" % u


def _find_packaged_exe(root: str):
    """在解压出来的目录里找主程序，返回 exe 的绝对路径（找不到返回 ""）。

    发布包里是 `无限画布-vX.Y.Z-win64/无限画布/无限画布.exe`，但版本号目录名
    会随版本变，所以不写死路径：优先同名 exe，其次任意 *无限画布*.exe。
    """
    want = os.path.basename(sys.executable if getattr(sys, "frozen", False) else "无限画布.exe")
    hits = []
    for base, _dirs, files in os.walk(root):
        for fn in files:
            if fn.lower().endswith(".exe"):
                hits.append(os.path.join(base, fn))
    if not hits:
        return ""
    for path in hits:
        if os.path.basename(path) == want:
            return path
    for path in hits:
        if "无限画布" in os.path.basename(path):
            return path
    return hits[0]


def _clean_update_dir(keep: str) -> None:
    """清掉上一版的升级包（一个十几 MB，攒着没意义）。"""
    try:
        for fn in os.listdir(UPDATE_DIR):
            full = os.path.join(UPDATE_DIR, fn)
            if os.path.abspath(full) == os.path.abspath(keep):
                continue
            if fn.lower().endswith((".zip", ".exe")) and os.path.isfile(full):
                try:
                    os.remove(full)
                except OSError:
                    pass
    except OSError:
        pass


def _fetch_to(src, dest: str) -> tuple:
    """把升级包取到本地，返回 (字节数, 错误)。失败时立即清理半截文件。"""
    try:
        if src[0] == "file":
            shutil.copyfile(src[1], dest)
        else:
            req = urllib.request.Request(
                src[1], headers={"User-Agent": "Infinite-Canvas/%s" % APP_VERSION}
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                ctype = (resp.headers.get("Content-Type") or "").lower()
                if "text/html" in ctype:
                    return 0, "远端地址返回的是网页（HTML）而非安装包，已中止下载"
                total = int(resp.headers.get("Content-Length") or 0)
                if total > UPDATE_ZIP_LIMIT:
                    return 0, "升级包超过 2 GB，请手动下载"
                got = 0
                with open(dest, "wb") as fh:
                    while True:
                        block = resp.read(1 << 20)
                        if not block:
                            break
                        got += len(block)
                        if got > UPDATE_ZIP_LIMIT:
                            raise OSError("升级包超过 2 GB")
                        fh.write(block)
    except Exception as exc:
        try:
            if os.path.exists(dest):
                os.remove(dest)
        except OSError:
            pass
        return 0, "下载升级包失败：%s" % exc
    try:
        return os.path.getsize(dest), ""
    except OSError:
        return 0, "升级包没落到盘上"


def _verify_sha(path: str, want: str, required: bool = False) -> str:
    """校验升级包 sha256；远端下载强制要求清单提供合法 64 位 sha256，返回错误文本（空串=通过）。"""
    want = str(want or "").strip().lower()
    if not want or (required and not re.fullmatch(r"[0-9a-f]{64}", want)):
        if required:
            try:
                if os.path.exists(path):
                    os.remove(path)
            except OSError:
                pass
            return "远端升级清单缺少有效 sha256 校验值，已拒绝安装"
        return ""
    h = hashlib.sha256()
    try:
        with open(path, "rb") as fh:
            for block in iter(lambda: fh.read(1 << 20), b""):
                h.update(block)
    except OSError as exc:
        return "校验升级包失败：%s" % exc
    if h.hexdigest() != want:
        try:
            os.remove(path)
        except OSError:
            pass
        return "升级包校验不通过（sha256 不匹配），已删除，请重新下载"
    return ""


def _safe_extract_zip(zf: zipfile.ZipFile, stage: str) -> None:
    """防 Zip Slip 路径穿越与符号链接攻击的安全解压。"""
    stage_real = os.path.realpath(stage)
    for info in zf.infolist():
        name = info.filename or ""
        if not name or name.startswith(("/", "\\")) or ":" in name.split("/", 1)[0]:
            raise ValueError("升级包包含非法路径：%s" % name)
        if ((info.external_attr >> 16) & 0o170000) == 0o120000:
            raise ValueError("升级包不允许包含符号链接：%s" % name)
        target = os.path.realpath(os.path.join(stage_real, name))
        if os.path.commonpath([stage_real, target]) != stage_real:
            raise ValueError("升级包路径越界：%s" % name)
    zf.extractall(stage_real)


def _staged_meta_path() -> str:
    return os.path.join(UPDATE_DIR, "staged.json")


def _write_staged_update(payload: dict) -> None:
    os.makedirs(UPDATE_DIR, exist_ok=True)
    path = _staged_meta_path()
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(payload, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


_SINGLE_FILE_UPDATE_KINDS = ("setup", "dmg", "appimage", "deb")


def _resolve_staged_update():
    """读取最近一次校验落盘的升级包元信息（断网时 apply 仍可离线定位正确版本）。"""
    path = _staged_meta_path()
    if not os.path.isfile(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as fh:
            data = json.load(fh)
        if not isinstance(data, dict):
            return None
        ver = str(data.get("version") or "").strip()
        if _ver_key(ver) <= _ver_key(APP_VERSION):
            return None
        upd_root = os.path.realpath(UPDATE_DIR)
        kind = str(data.get("kind") or "").strip().lower()
        if kind in _SINGLE_FILE_UPDATE_KINDS:
            target = str(data.get("path") or data.get("setup") or "")
            if not os.path.isfile(target):
                return None
            if os.path.commonpath([upd_root, os.path.realpath(target)]) != upd_root:
                return None
            sha = str(data.get("sha256") or "").strip().lower()
            if sha and _verify_sha(target, sha, required=False):
                return None
            if not data.get("path"):
                data["path"] = target
            return data
        if kind == "zip":
            exe = str(data.get("exe") or "")
            sdir = str(data.get("dir") or "")
            if not (os.path.isfile(exe) and os.path.isdir(sdir)):
                return None
            if os.path.commonpath([upd_root, os.path.realpath(sdir)]) != upd_root:
                return None
            if os.path.commonpath([upd_root, os.path.realpath(exe)]) != upd_root:
                return None
            return data
    except Exception:
        return None
    return None


def update_download() -> dict:
    """下载升级包。

    全平台分发物统一先落 `.part` 并校验 SHA-256，通过后再原子替换为正式文件：
      · Windows: `*.exe`（setup）/ `*.zip`（绿色包）
      · macOS: `*.dmg`（dmg）
      · Linux: `*.AppImage`（appimage）/ `*.deb`（deb）
    """
    info = update_info(check_remote=True, force=True)
    if not info.get("hasUpdate"):
        if info.get("remoteError"):
            return {"ok": False, "code": "network",
                    "error": "无法连接更新源：%s" % info["remoteError"]}
        return {"ok": False, "code": "latest",
                "error": "已是最新版本 %s（清单里的 latest 不大于当前版本）" % APP_VERSION}
    url = str(info.get("url") or "").strip()
    src, err = _update_source(url)
    if not src:
        return {"ok": False, "code": "url", "error": err}
    require_sha = src[0] != "file"
    if require_sha:
        ok_url, url_err = _validate_remote_update_url(url)
        if not ok_url:
            return {"ok": False, "code": "url", "error": url_err}
        want_sha = str(info.get("sha256") or "").strip().lower()
        if not re.fullmatch(r"[0-9a-f]{64}", want_sha):
            return {"ok": False, "code": "sha", "error": "远端升级清单缺少有效 sha256 校验值，已拒绝下载"}
    ver = str(info.get("latest") or "").strip() or "next"
    kind = _infer_update_kind(url, str(info.get("kind") or ""))
    stage = os.path.join(UPDATE_DIR, "v" + ver)
    try:
        os.makedirs(UPDATE_DIR, exist_ok=True)
        if os.path.isdir(stage):
            shutil.rmtree(stage, ignore_errors=True)
        if kind == "zip":
            os.makedirs(stage, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": "创建升级目录失败：%s" % exc}

    if kind in _SINGLE_FILE_UPDATE_KINDS:
        fname_map = {
            "setup": "v%s-setup.exe" % ver,
            "dmg": "v%s.dmg" % ver,
            "appimage": "v%s.AppImage" % ver,
            "deb": "infinite-canvas_%s_amd64.deb" % ver,
        }
        dest = os.path.join(UPDATE_DIR, fname_map[kind])
        part = dest + ".part"
        _clean_update_dir(dest)
        size, err = _fetch_to(src, part)
        if err:
            return {"ok": False, "error": err}
        bad = _verify_sha(part, info.get("sha256"), required=require_sha)
        if bad:
            return {"ok": False, "code": "sha", "error": bad}
        try:
            os.replace(part, dest)
            if kind == "appimage" and os.name != "nt":
                try:
                    os.chmod(dest, 0o755)
                except OSError:
                    pass
            meta = {
                "kind": kind,
                "version": ver,
                "path": dest,
                "sha256": info.get("sha256") or "",
                "at": time.time(),
            }
            if kind == "setup":
                meta["setup"] = dest
            _write_staged_update(meta)
        except OSError as exc:
            return {"ok": False, "error": "保存升级包失败：%s" % exc}
        log("update staged: v%s %s -> %s (%d bytes)" % (ver, kind, dest, size))
        out = {"ok": True, "kind": kind, "version": ver, "dir": dest,
               "path": dest, "bytes": size}
        if kind == "setup":
            out["setup"] = dest
        return out

    zip_path = os.path.join(UPDATE_DIR, "v%s.zip" % ver)
    part = zip_path + ".part"
    _clean_update_dir(zip_path)
    size, err = _fetch_to(src, part)
    if err:
        return {"ok": False, "error": err}
    bad = _verify_sha(part, info.get("sha256"), required=require_sha)
    if bad:
        return {"ok": False, "code": "sha", "error": bad}
    try:
        os.replace(part, zip_path)
    except OSError as exc:
        return {"ok": False, "error": "保存升级包失败：%s" % exc}
    try:
        with zipfile.ZipFile(zip_path) as zf:
            _safe_extract_zip(zf, stage)
    except Exception as exc:
        shutil.rmtree(stage, ignore_errors=True)
        return {"ok": False, "error": "解压升级包失败：%s" % exc}
    exe = _find_packaged_exe(stage)
    if not exe:
        return {"ok": False, "error": "升级包里没有找到主程序，可能不是发布包"}
    try:
        _write_staged_update({
            "kind": "zip", "version": ver, "dir": stage, "exe": exe,
            "sha256": info.get("sha256") or "", "at": time.time(),
        })
    except OSError:
        pass
    log("update staged: v%s zip -> %s (%d bytes)" % (ver, stage, size))
    return {"ok": True, "kind": "zip", "version": ver, "dir": stage,
            "exe": exe, "bytes": size}


def _update_script(pid: int, stage: str, src_root: str, dst_root: str, exe_dst: str) -> str:
    """生成替换脚本正文。

    抽成独立函数是为了能单独验证：脚本本身没问题、只是被环境挡掉的那种情况，
    总得能把这两件事分开看（tests/verify_update_e2e.py 直接拿它去跑）。
    """
    return "\r\n".join([
        "$ErrorActionPreference = 'SilentlyContinue'",
        "$pid0 = %d" % pid,
        "$stage = %s" % _ps_quote(stage),
        "$src = %s" % _ps_quote(src_root),
        "$dst = %s" % _ps_quote(dst_root),
        "$exe = %s" % _ps_quote(exe_dst),
        "$log = Join-Path $env:LOCALAPPDATA 'InfiniteCanvas\\update.log'",
        "$logDir = Split-Path -Parent $log; if ($logDir) { New-Item -ItemType Directory -Force -Path $logDir | Out-Null }",
        "function Note($m){ Add-Content -LiteralPath $log -Value ((Get-Date).ToString('s') + ' ' + $m) -Encoding UTF8 }",
        "Note ('wait pid ' + $pid0)",
        # 等旧进程退出：最多 120 秒，避免异常情况下无限挂着
        "$n = 0",
        "while ((Get-Process -Id $pid0 -ErrorAction SilentlyContinue) -and $n -lt 240) { Start-Sleep -Milliseconds 500; $n++ }",
        "Start-Sleep -Milliseconds 400",
        "Note 'swap start'",
        # /XF .env：把密钥留在原地，升级不该动它
        "& robocopy $src $dst /E /R:2 /W:1 /NFL /NDL /NJH /NJS /XF .env | Out-Null",
        "Note ('robocopy exit ' + $LASTEXITCODE)",
        "if (Test-Path -LiteralPath $exe) { Start-Process -FilePath $exe -WorkingDirectory $dst; Note 'new exe started' } else { Note 'exe missing after copy' }",
        "Start-Sleep -Milliseconds 800",
        "Remove-Item -LiteralPath $stage -Recurse -Force",
        "Remove-Item -LiteralPath (Join-Path (Split-Path $PSCommandPath -Parent) 'staged.json') -Force",
        # 脚本自己收尾（powershell 读完之后就不再占用这个文件了）
        "Remove-Item -LiteralPath $PSCommandPath -Force",
        "",
    ])


def _setup_script(pid: int, setup: str, exe_dst: str) -> str:
    """安装包路线的替换脚本（抽出来方便单测）。

    必须显式带 `/D=<当前程序目录>`：安装器的默认目录是
    `%LOCALAPPDATA%\\Programs\\无限画布`，绿色版用户一键更新时不带这个参数，
    新版会装到另一个目录去 —— 桌面上两份程序，还都以"最新版"自居。
    """
    dst_root = os.path.dirname(exe_dst)
    return "\r\n".join([
        "$ErrorActionPreference = 'SilentlyContinue'",
        "$pid0 = %d" % pid,
        "$setup = %s" % _ps_quote(setup),
        "$dst = %s" % _ps_quote(dst_root),
        "$exe = %s" % _ps_quote(exe_dst),
        "$log = Join-Path $env:LOCALAPPDATA 'InfiniteCanvas\\update.log'",
        "$logDir = Split-Path -Parent $log; if ($logDir) { New-Item -ItemType Directory -Force -Path $logDir | Out-Null }",
        "function Note($m){ Add-Content -LiteralPath $log -Value ((Get-Date).ToString('s') + ' ' + $m) -Encoding UTF8 }",
        "Note ('wait pid ' + $pid0)",
        "$n = 0",
        "while ((Get-Process -Id $pid0 -ErrorAction SilentlyContinue) -and $n -lt 240) { Start-Sleep -Milliseconds 500; $n++ }",
        "Start-Sleep -Milliseconds 500",
        "Note ('run setup -> ' + $dst)",
        # 必须 Start-Process -Wait：安装器是 GUI 子系统程序，用 & 调用会立刻返回，
        # 后面的删除 / 重启会在安装还没写完时就执行（实测就是这么翻的车：
        # 脚本报 setup exit 空值、exe 一个字节没变、setup 文件还占着删不掉）。
        '$p = Start-Process -FilePath $setup -ArgumentList @("/S", ("/D=" + $dst)) -Wait -PassThru',
        "Note ('setup exit ' + $p.ExitCode)",
        "if (Test-Path -LiteralPath $exe) { Start-Process -FilePath $exe -WorkingDirectory $dst; Note 'restarted' } else { Note 'exe missing after setup' }",
        "Start-Sleep -Milliseconds 800",
        "Remove-Item -LiteralPath $setup -Force",
        "Remove-Item -LiteralPath (Join-Path (Split-Path $PSCommandPath -Parent) 'staged.json') -Force",
        "Remove-Item -LiteralPath $PSCommandPath -Force",
        "",
    ])


def _appimage_update_script(pid: int, staged_path: str, target_appimage: str) -> str:
    """生成 Linux AppImage 跨文件系统原子替换并重启脚本（纯 POSIX /bin/sh）。"""
    q_staged = shlex.quote(staged_path)
    q_target = shlex.quote(target_appimage)
    q_meta = shlex.quote(_staged_meta_path())
    return "\n".join([
        "#!/bin/sh",
        "PID0=%d" % int(pid),
        "STAGED=%s" % q_staged,
        "TARGET=%s" % q_target,
        "META=%s" % q_meta,
        "N=0",
        'while kill -0 "$PID0" 2>/dev/null && [ "$N" -lt 240 ]; do',
        "  sleep 0.5",
        "  N=$((N + 1))",
        "done",
        "sleep 0.4",
        'TMP_DST="${TARGET}.new.$$"',
        'if cp -f "$STAGED" "$TMP_DST" && chmod +x "$TMP_DST" && mv -f "$TMP_DST" "$TARGET"; then',
        '  rm -f "$STAGED" "$META" "$0"',
        '  nohup "$TARGET" >/dev/null 2>&1 &',
        "else",
        '  rm -f "$TMP_DST" "$0"',
        "fi",
        "",
    ])


def _apply_setup(setup: str, ver: str) -> dict:
    """安装包路线：等本进程退出 → 静默跑 Setup.exe（/S）→ 重新启动。

    比 robocopy 干净的地方在于"只有一种升级逻辑"：用户双击安装包和程序内点
    「下载并升级」走的是同一段代码，出错面小。
    """
    exe_dst = os.path.join(app_dir(), os.path.basename(
        sys.executable if getattr(sys, "frozen", False) else "无限画布.exe"))
    pid = os.getpid()
    script = _setup_script(pid, setup, exe_dst)
    script_path = os.path.join(UPDATE_DIR, "apply.ps1")
    try:
        with open(script_path, "w", encoding="utf-8-sig") as fh:
            fh.write(script)
    except OSError as exc:
        return {"ok": False, "error": "写升级脚本失败：%s" % exc}
    ps = os.path.join(os.environ.get("SystemRoot") or r"C:\Windows",
                      "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    if not os.path.isfile(ps):
        ps = "powershell.exe"
    flags = 0x00000008 | 0x00000200
    try:
        subprocess.Popen(
            [ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
             "-File", script_path],
            close_fds=True, creationflags=flags,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    except Exception as exc:
        return {"ok": False, "error": "拉起升级进程失败：%s" % exc}
    log("update apply (setup) launched: v%s pid=%d %s" % (ver, pid, setup))
    return {"ok": True, "kind": "setup", "version": ver, "pid": pid,
            "setup": setup, "to": app_dir(), "should_quit": True}


def update_apply() -> dict:
    """按平台执行已校验落盘的升级包：

      · Windows: 独立 PowerShell 进程等退出后运行 Setup.exe /S 或 robocopy 覆盖并重启（should_quit=True）；
      · macOS (.dmg): 通过 Finder 挂载并打开 DMG 供拖拽替换，随后退出释放占用（should_quit=True）；
      · Linux (.AppImage): 若 $APPIMAGE 可写则拉起 /bin/sh 原子替换并重启（should_quit=True），
        只读或非 AppImage 运行则打开下载目录提示手动替换（should_quit=False）；
      · Linux (.deb): 打开下载目录并提示 sudo apt install 命令，不强退窗口（should_quit=False）。
    """
    plat = platform_os.platform_id()
    staged = _resolve_staged_update()

    if plat == "darwin":
        if not staged or staged.get("kind") != "dmg":
            return {"ok": False, "code": "stage", "error": "还没下载 macOS 升级包（.dmg），请先点「下载更新」"}
        ver = str(staged.get("version") or "").strip() or "next"
        dmg_path = str(staged.get("path") or "")
        try:
            platform_os.open_path(dmg_path)
        except Exception as exc:
            return {"ok": False, "error": "打开 DMG 安装包失败：%s" % exc}
        try:
            if os.path.exists(_staged_meta_path()):
                os.remove(_staged_meta_path())
        except OSError:
            pass
        log("update apply (darwin dmg) opened: v%s %s" % (ver, dmg_path))
        return {
            "ok": True,
            "kind": "dmg",
            "version": ver,
            "path": dmg_path,
            "should_quit": True,
            "message": "已打开新版安装包，请将「无限画布」拖入「应用程序」文件夹替换完成升级。",
        }

    if plat == "linux":
        if not staged or staged.get("kind") not in ("appimage", "deb"):
            return {"ok": False, "code": "stage", "error": "还没下载 Linux 升级包，请先点「下载更新」"}
        ver = str(staged.get("version") or "").strip() or "next"
        kind = str(staged.get("kind"))
        pkg_path = str(staged.get("path") or "")
        pkg_dir = os.path.dirname(pkg_path) or UPDATE_DIR

        if kind == "deb":
            try:
                platform_os.open_path(pkg_dir)
            except Exception:
                pass
            cmd_hint = "sudo apt install %s" % shlex.quote(pkg_path)
            log("update apply (linux deb) manual hint: v%s %s" % (ver, pkg_path))
            return {
                "ok": True,
                "kind": "deb",
                "version": ver,
                "path": pkg_path,
                "should_quit": False,
                "manual": True,
                "message": "新版 .deb 安装包已校验就绪，请在终端运行：\n%s" % cmd_hint,
            }

        # kind == "appimage"
        target_appimg = str(os.environ.get("APPIMAGE") or "").strip()
        target_dir = os.path.dirname(target_appimg) if target_appimg else ""
        can_self_replace = (
            _is_packaged_runtime()
            and bool(target_appimg)
            and os.path.isfile(target_appimg)
            and os.access(target_appimg, os.W_OK)
            and bool(target_dir)
            and os.access(target_dir, os.W_OK)
        )
        if not can_self_replace:
            try:
                platform_os.open_path(pkg_dir)
            except Exception:
                pass
            log("update apply (linux appimage) manual fallback: v%s %s" % (ver, pkg_path))
            return {
                "ok": True,
                "kind": "appimage",
                "version": ver,
                "path": pkg_path,
                "should_quit": False,
                "manual": True,
                "message": "新版 AppImage 已下载并校验完成（当前目标路径不可写或非 AppImage 运行），已打开所在文件夹：\n%s" % pkg_path,
            }

        pid = os.getpid()
        script = _appimage_update_script(pid, pkg_path, target_appimg)
        script_path = os.path.join(UPDATE_DIR, "apply.sh")
        try:
            with open(script_path, "w", encoding="utf-8", newline="\n") as fh:
                fh.write(script)
            os.chmod(script_path, 0o700)
        except OSError as exc:
            return {"ok": False, "error": "写 AppImage 升级脚本失败：%s" % exc}
        try:
            subprocess.Popen(
                ["/bin/sh", script_path],
                close_fds=True,
                start_new_session=True,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        except Exception as exc:
            return {"ok": False, "error": "拉起 AppImage 升级进程失败：%s" % exc}
        log("update apply (linux appimage) launched: v%s pid=%d -> %s" % (ver, pid, target_appimg))
        t = threading.Timer(1.2, _SHUTDOWN_EVENT.set)
        t.daemon = True
        t.start()
        return {
            "ok": True,
            "kind": "appimage",
            "version": ver,
            "pid": pid,
            "path": pkg_path,
            "to": target_appimg,
            "should_quit": True,
        }

    # Windows 路线（保持原有逻辑不变）
    if not getattr(sys, "frozen", False):
        return {"ok": False, "code": "dev",
                "error": "当前是 python 直跑的开发模式，不做自替换"}
    if os.name != "nt":
        return {"ok": False, "code": "os", "error": "当前平台不支持 Windows 替换脚本"}
    if staged:
        ver = str(staged.get("version") or "").strip() or "next"
        if staged.get("kind") == "setup":
            return _apply_setup(staged.get("setup") or staged.get("path"), ver)
        stage = staged["dir"]
        exe_new = staged["exe"]
    else:
        info = update_info()
        ver = str(info.get("latest") or "").strip() or "next"
        setup = os.path.join(UPDATE_DIR, "v%s-setup.exe" % ver)
        if os.path.isfile(setup):
            return _apply_setup(setup, ver)
        stage = os.path.join(UPDATE_DIR, "v" + ver)
        exe_new = _find_packaged_exe(stage)
    if not exe_new:
        return {"ok": False, "code": "stage", "error": "还没下载升级包，请先点「下载更新」"}
    src_root = os.path.dirname(exe_new)
    dst_root = app_dir()
    # 目标目录必须可写，否则替换会静默失败（装到 Program Files 就是这种情况）
    probe = os.path.join(dst_root, ".snc_write_test")
    try:
        with open(probe, "w", encoding="utf-8") as fh:
            fh.write("ok")
        os.remove(probe)
    except OSError as exc:
        return {"ok": False, "code": "perm",
                "error": "程序目录不可写（%s）。请把程序放到用户目录下，或以管理员身份运行。" % exc}
    try:
        os.makedirs(UPDATE_DIR, exist_ok=True)
    except OSError as exc:
        return {"ok": False, "error": "升级目录不可用：%s" % exc}
    pid = os.getpid()
    exe_dst = os.path.join(dst_root, os.path.basename(exe_new))
    script = _update_script(pid, stage, src_root, dst_root, exe_dst)
    # 落地成 .ps1 再 -File 执行。
    # 早先试过 -EncodedCommand（整段 base64，纯 ASCII），但部分安全策略会直接拦
    # 「隐藏实际代码」的调用；-File 更透明，路径作为命令行参数走 Windows 的
    # Unicode 通道，中文目录也不会乱码 —— 前提是文件本身带 BOM，否则
    # PowerShell 5.1 会按 ANSI 解码，中文路径当场变乱码。
    script_path = os.path.join(UPDATE_DIR, "apply.ps1")
    try:
        with open(script_path, "w", encoding="utf-8-sig") as fh:
            fh.write(script)
    except OSError as exc:
        return {"ok": False, "error": "写升级脚本失败：%s" % exc}
    ps = os.path.join(os.environ.get("SystemRoot") or r"C:\Windows",
                      "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
    if not os.path.isfile(ps):
        ps = "powershell.exe"
    flags = 0x00000008 | 0x00000200      # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
    try:
        subprocess.Popen(
            [ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
             "-File", script_path],
            close_fds=True, creationflags=flags,
            stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    except Exception as exc:
        return {"ok": False, "error": "拉起升级进程失败：%s" % exc}
    log("update apply launched: v%s pid=%d src=%s dst=%s" % (ver, pid, src_root, dst_root))
    return {"ok": True, "version": ver, "pid": pid,
            "from": src_root, "to": dst_root, "exe": exe_dst, "should_quit": True}


def _raw_write(text: str) -> None:
    if not text:
        return
    try:
        with open(LOG_PATH, "a", encoding="utf-8") as fh:
            fh.write(text if text.endswith("\n") else text + "\n")
    except OSError:
        pass


def log(message: str) -> None:
    """写日志。

    窗口版里 stdout 被改道到日志文件，如果这里再 print() 一次，
    同一行会被写两遍（改道前甚至能递归出几十万字符）。所以改道后只写文件。
    """
    line = "%s  %s" % (time.strftime("%Y-%m-%d %H:%M:%S"), message)
    _raw_write(line)
    if _STREAMS_REDIRECTED:
        return
    try:
        print(line, flush=True)
    except Exception:
        # windowed 构建里 stdout 可能是 None
        pass


def redirect_streams() -> None:
    """窗口版没有控制台，任何 print() 都会抛异常，统一改道到日志文件。"""
    global _STREAMS_REDIRECTED

    class _Sink:
        def write(self, text):
            if text and text.strip():
                _raw_write(text.rstrip())

        def flush(self):
            pass

    sys.stdout = _Sink()
    sys.stderr = _Sink()
    _STREAMS_REDIRECTED = True


def _writable(folder: str) -> bool:
    """os.access 在 Windows ACL 下会说谎，这里真的写一次。"""
    try:
        os.makedirs(folder, exist_ok=True)
        probe = os.path.join(folder, ".snc-write-probe")
        with open(probe, "w", encoding="utf-8") as fh:
            fh.write("1")
        os.remove(probe)
        return True
    except OSError:
        return False


# ---------------------------------------------------------------------------
# 本机密钥保护：API Key 不再明文落盘，用机器码派生密钥加密保存。
#
# 目的：key 被拷到别的机器 / 被直接从 .env 抠出来都没用——解密依赖本机机器码。
# 实现用纯标准库（不引入 cryptography/pycryptodome，避免打包体积与依赖坑）：
#   - 机器码 = 注册表 MachineGuid + 用户名 + 机器名 的混合，sha256 派生密钥
#   - 密文 = salt(16) || iv(16) || HMAC(16) || 流式加密(key)
#   - 流加密用密钥驱动的伪随机字节流（CTR 思路的简化版）
# 强度定位：挡"好奇型/普通拷贝"，不是防国家级别攻击（那需要真 AES + 硬件安全）。
# ---------------------------------------------------------------------------

_MACHINE_ID = None
_DERIVE_CACHE = {}
_DERIVE_LOCK = threading.Lock()


def _machine_id() -> str:
    """尽量稳定的机器指纹。多来源拼一起，任何一源失效都不至于整体崩。

    读注册表要开键，单次约 1ms；但 /api/health 会为每把钥匙各取一次，累计起来也值当缓存。
    """
    global _MACHINE_ID
    if _MACHINE_ID:
        return _MACHINE_ID
    parts = []
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                            r"SOFTWARE\Microsoft\Cryptography") as k:
            parts.append(winreg.QueryValueEx(k, "MachineGuid")[0])
    except Exception:
        pass
    for name in ("COMPUTERNAME", "USERNAME", "PROCESSOR_IDENTIFIER"):
        v = os.environ.get(name, "")
        if v:
            parts.append(v)
    if not parts:
        # 兜底：拿不到任何稳定标识时用盘符 + 固定盐，至少保证"换机器难猜"
        parts.append(os.environ.get("SYSTEMDRIVE", "C:"))
    _MACHINE_ID = "|".join(parts)
    return _MACHINE_ID


def _derive_key(salt: bytes) -> bytes:
    """由机器码 + 应用固定盐，用 PBKDF2 派生出 32 字节密钥。

    PBKDF2 20 万轮单次要 60ms 左右。原先没有任何缓存，/api/health 与 /api/providers
    会把五家（每家最多 5 把）的钥匙全部解一遍，接口就被拖到 300ms+（P4）。
    salt 是加密时随机生成后写进密文的，同一把钥匙永远同一个 salt，
    所以按 salt 缓存派生结果不会串味；进程重启后重算一次即可。
    """
    hit = _DERIVE_CACHE.get(salt)
    if hit is not None:
        return hit
    secret = ("snc-canvas::" + _machine_id()).encode("utf-8")
    key = hashlib.pbkdf2_hmac("sha256", secret, salt, 200_000, dklen=32)
    with _DERIVE_LOCK:
        if len(_DERIVE_CACHE) > 256:      # 5 家 × 5 槽远远到不了，纯防御
            _DERIVE_CACHE.clear()
        _DERIVE_CACHE[salt] = key
    return key


def _stream_mask(key: bytes, nonce: bytes, length: int) -> bytes:
    """由 key + nonce 生成 length 字节的伪随机掩码流（HMAC 计数器模式）。"""
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(key, nonce + counter.to_bytes(4, "big"), hashlib.sha256).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


DPAPI_PREFIX = "dpapi:v1:"
_DPAPI_ENTROPY = b"infinite-canvas::dpapi::v1"
_CRYPTPROTECT_UI_FORBIDDEN = 0x01
_DPAPI_BIND = {"ready": False, "blob": None, "protect": None, "unprotect": None, "local_free": None}


def _ensure_dpapi():
    """线程安全、一次性绑定 Windows crypt32/kernel32 DPAPI 函数签名与 DATA_BLOB 类型。"""
    if _DPAPI_BIND["ready"]:
        return _DPAPI_BIND
    with _STATE_LOCK:
        if _DPAPI_BIND["ready"]:
            return _DPAPI_BIND
        import ctypes
        from ctypes import wintypes

        class _DPAPI_DATA_BLOB(ctypes.Structure):
            _fields_ = [
                ("cbData", wintypes.DWORD),
                ("pbData", ctypes.POINTER(ctypes.c_ubyte)),
            ]

        crypt32 = ctypes.WinDLL("crypt32", use_last_error=True)
        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        crypt32.CryptProtectData.argtypes = [
            ctypes.POINTER(_DPAPI_DATA_BLOB), wintypes.LPCWSTR,
            ctypes.POINTER(_DPAPI_DATA_BLOB), ctypes.c_void_p,
            ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_DPAPI_DATA_BLOB),
        ]
        crypt32.CryptProtectData.restype = wintypes.BOOL
        crypt32.CryptUnprotectData.argtypes = [
            ctypes.POINTER(_DPAPI_DATA_BLOB), ctypes.c_void_p,
            ctypes.POINTER(_DPAPI_DATA_BLOB), ctypes.c_void_p,
            ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(_DPAPI_DATA_BLOB),
        ]
        crypt32.CryptUnprotectData.restype = wintypes.BOOL
        kernel32.LocalFree.argtypes = [ctypes.c_void_p]
        kernel32.LocalFree.restype = ctypes.c_void_p

        _DPAPI_BIND["blob"] = _DPAPI_DATA_BLOB
        _DPAPI_BIND["protect"] = crypt32.CryptProtectData
        _DPAPI_BIND["unprotect"] = crypt32.CryptUnprotectData
        _DPAPI_BIND["local_free"] = kernel32.LocalFree
        _DPAPI_BIND["ready"] = True
        return _DPAPI_BIND


def _dpapi_protect(raw: bytes) -> bytes:
    """Windows 用户级 DPAPI 加密（CryptProtectData，按当前用户 SID 绑定）。"""
    import ctypes
    b = _ensure_dpapi()
    DATA_BLOB = b["blob"]
    in_buf = (ctypes.c_ubyte * max(1, len(raw))).from_buffer_copy(raw or b"\x00")
    ent_buf = (ctypes.c_ubyte * len(_DPAPI_ENTROPY)).from_buffer_copy(_DPAPI_ENTROPY)
    in_blob = DATA_BLOB(len(raw), in_buf)
    ent_blob = DATA_BLOB(len(_DPAPI_ENTROPY), ent_buf)
    out_blob = DATA_BLOB()
    if not b["protect"](
        ctypes.byref(in_blob), "InfiniteCanvasSecret",
        ctypes.byref(ent_blob), None, None,
        _CRYPTPROTECT_UI_FORBIDDEN, ctypes.byref(out_blob),
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(out_blob.pbData, out_blob.cbData)
    finally:
        if out_blob.pbData:
            b["local_free"](out_blob.pbData)


def _dpapi_unprotect(raw: bytes) -> bytes:
    """Windows 用户级 DPAPI 解密（CryptUnprotectData）。"""
    import ctypes
    if not raw:
        raise ValueError("empty dpapi payload")
    b = _ensure_dpapi()
    DATA_BLOB = b["blob"]
    in_buf = (ctypes.c_ubyte * len(raw)).from_buffer_copy(raw)
    ent_buf = (ctypes.c_ubyte * len(_DPAPI_ENTROPY)).from_buffer_copy(_DPAPI_ENTROPY)
    in_blob = DATA_BLOB(len(raw), in_buf)
    ent_blob = DATA_BLOB(len(_DPAPI_ENTROPY), ent_buf)
    out_blob = DATA_BLOB()
    if not b["unprotect"](
        ctypes.byref(in_blob), None,
        ctypes.byref(ent_blob), None, None,
        _CRYPTPROTECT_UI_FORBIDDEN, ctypes.byref(out_blob),
    ):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(out_blob.pbData, out_blob.cbData)
    finally:
        if out_blob.pbData:
            b["local_free"](out_blob.pbData)


def _encrypt_legacy_machine_secret(plaintext: str) -> str:
    salt = secrets.token_bytes(16)
    nonce = secrets.token_bytes(16)
    key = _derive_key(salt)
    data = plaintext.encode("utf-8")
    mask = _stream_mask(key, nonce, len(data))
    body = bytes(a ^ b for a, b in zip(data, mask))
    tag = hmac.new(key, nonce + body, hashlib.sha256).digest()[:16]
    return base64.urlsafe_b64encode(salt + nonce + tag + body).decode("ascii")


def _decrypt_legacy_machine_secret(payload: str):
    """解密旧版（v3.17 及以前）机器码 PBKDF2 流密文；失败返回 None。"""
    try:
        raw = base64.urlsafe_b64decode(payload.encode("ascii"))
    except Exception:
        return None
    if len(raw) < 16 + 16 + 16:
        return None
    salt, nonce, tag, body = raw[:16], raw[16:32], raw[32:48], raw[48:]
    key = _derive_key(salt)
    if not hmac.compare_digest(hmac.new(key, nonce + body, hashlib.sha256).digest()[:16], tag):
        return None
    mask = _stream_mask(key, nonce, len(body))
    return bytes(a ^ b for a, b in zip(body, mask)).decode("utf-8", "replace")


OSKEY_PREFIX = platform_os.OSKEY_PREFIX


def _encrypt_secret(plaintext: str) -> str:
    """优先使用平台原生密钥保护：Windows 走 DPAPI（dpapi:v1:），POSIX 走 oskey:v1:。"""
    if os.name == "nt":
        blob = _dpapi_protect(plaintext.encode("utf-8"))
        return DPAPI_PREFIX + base64.urlsafe_b64encode(blob).decode("ascii")
    return platform_os.encrypt_oskey_secret(plaintext, data_dir())


def _decrypt_secret(payload: str):
    """返回解密后的明文；支持 dpapi:v1:、oskey:v1: 与旧版机器码密文；失败返回 None。"""
    s = str(payload or "").strip()
    if not s:
        return None
    if s.startswith(DPAPI_PREFIX):
        if os.name != "nt":
            return None
        try:
            raw = base64.urlsafe_b64decode(s[len(DPAPI_PREFIX):].encode("ascii"))
            return _dpapi_unprotect(raw).decode("utf-8")
        except Exception:
            return None
    if s.startswith(OSKEY_PREFIX):
        if os.name == "nt":
            return None
        try:
            return platform_os.decrypt_oskey_secret(s, data_dir())
        except Exception:
            return None
    return _decrypt_legacy_machine_secret(s)


def migrate_secrets_to_native() -> int:
    """启动自动把旧版机器码加密的 *_ENC 槽位无感升级为平台原生密文（dpapi:v1: / oskey:v1:）。"""
    target_prefix = DPAPI_PREFIX if os.name == "nt" else OSKEY_PREFIX
    env = env_map()
    if not env:
        return 0
    changed = 0
    for k, val in list(env.items()):
        if not k.endswith("_ENC") or not val:
            continue
        if val.startswith(target_prefix):
            continue
        if val.startswith(DPAPI_PREFIX) or val.startswith(OSKEY_PREFIX):
            continue
        plain = _decrypt_legacy_machine_secret(val)
        if not plain:
            continue
        try:
            env[k] = _encrypt_secret(plain)
            changed += 1
        except Exception as exc:
            log("native secret migrate skipped %s: %s" % (k, exc))
    if changed:
        env_write(env)
        label = "Windows DPAPI" if os.name == "nt" else "POSIX oskey:v1"
        log("migrated %d secret slot(s) to %s" % (changed, label))
    return changed


def migrate_secrets_to_dpapi() -> int:
    """兼容旧接口：Windows 上委托 migrate_secrets_to_native()，非 Windows 返回 0。"""
    if os.name != "nt":
        return 0
    return migrate_secrets_to_native()


_ENV_PATH = None


def env_path() -> str:
    """配置位置：统一放到 `%LOCALAPPDATA%\\SenseNovaCanvas\\.env`。

    v3.8.1 起不再优先用 exe 旁边那份。原因很实际：升级最省事的做法就是把新包
    解压覆盖到程序目录，或者跑一遍安装包 —— 这两种都会换掉程序目录里的所有
    文件，`.env` 放在那里，用户每升一次级就得重新填一次密钥。

    画布 / 技能 / MCP 本来就在 `%LOCALAPPDATA%`，把密钥也挪过去之后，程序目录
    就彻底无状态了：覆盖、重装、换盘符、换目录，都不影响"我是谁、我的东西在哪"。

    老用户第一次启动时，exe 旁边那份会被复制过来（原件保留，回滚旧版仍能用）。
    """
    global _ENV_PATH
    if _ENV_PATH:
        return _ENV_PATH
    legacy = os.path.join(app_dir(), ".env")
    home = os.path.join(data_dir(), ".env")
    if os.path.exists(home):
        _ENV_PATH = home
        return home
    if os.path.exists(legacy):
        try:
            shutil.copy2(legacy, home)
            log("config migrated: %s -> %s" % (legacy, home))
            _ENV_PATH = home
            return home
        except OSError as exc:
            # 迁移失败也不至于不能启动：退回老位置继续用
            log("config migrate failed (%s), keep using %s" % (exc, legacy))
            _ENV_PATH = legacy
            return legacy
    _ENV_PATH = home
    return home


def load_env():
    """每次调用都重新读盘：页面里保存密钥后要立刻生效。

    Key 优先读加密项 SENSENOVA_API_KEY_ENC（机器码解密）；
    旧版明文 SENSENOVA_API_KEY 作为兜底，读到后会被上层迁移成加密存储。
    """
    key = os.environ.get("SENSENOVA_API_KEY", "")
    model = os.environ.get("SENSENOVA_MODEL", "")
    path = env_path()
    if os.path.exists(path):
        try:
            with open(path, encoding="utf-8-sig") as fh:
                for line in fh:
                    line = line.strip()
                    if not line or line.startswith("#") or "=" not in line:
                        continue
                    name, value = line.split("=", 1)
                    name = name.strip()
                    value = value.strip().strip('"').strip("'")
                    if name == "SENSENOVA_API_KEY_ENC" and not key and value:
                        dec = _decrypt_secret(value)
                        if dec:
                            key = dec
                    elif name == "SENSENOVA_API_KEY" and not key:
                        key = value
                    elif name == "SENSENOVA_MODEL" and not model:
                        model = value
        except OSError as exc:
            log("read .env failed: %s" % exc)
    return key.strip(), (model.strip() or "fast")


def mask(key: str) -> str:
    key = (key or "").strip()
    if not key:
        return ""
    if len(key) <= 12:
        return key[:2] + "***"
    return key[:7] + "…" + key[-4:]


def _probe_instance(port: int, host: str = "127.0.0.1", timeout: float = 0.8) -> str:
    """端口上跑的是不是本程序？是则返回它的版本号，否则返回 ""。

    为什么要先问这个：端口是 IndexedDB 的 origin 的一部分。同时开两个实例、
    或者一次"被占用就换端口"，都等于换了一个浏览器站点 —— 画布、技能、MCP
    全都看着不见了。所以启动第一个问题不是"端口空不空"，而是"是不是自己"。
    """
    try:
        with urllib.request.urlopen(
                "http://%s:%d/api/health" % (host, port), timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8", "replace"))
    except Exception:
        return ""
    if not isinstance(data, dict) or not data.get("ok"):
        return ""
    if data.get("app") == "sensenova-canvas" or data.get("backend") == "multi":
        return str(data.get("version") or "?")
    return ""


def free_port(preferred: int) -> int:
    """端口被占就让系统挑一个，避免双击第二次直接失败。

    Windows 上不要设 SO_REUSEADDR：它允许两个 socket 同时绑同一个端口，
    双击两次 exe 就会出现两个服务共享 8000，请求随机落到旧进程上——
    表现就是"明明换了新版，页面还是老的"。这里必须让第二个实例拿到新端口。
    """
    for candidate in (preferred, 0):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            if os.name != "nt":
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
            sock.bind(("127.0.0.1", candidate))
            return sock.getsockname()[1]
        except OSError:
            continue
        finally:
            sock.close()
    raise RuntimeError("no free port")


class BridgeServer(ThreadingHTTPServer):
    """同上：Windows 上禁止端口复用，保证一个实例一个端口。"""

    daemon_threads = True
    allow_reuse_address = os.name != "nt"


# --------------------------------------------------------------------------
# SenseNova 参数与错误
# --------------------------------------------------------------------------
def pixel_size(ratio, long_side):
    """"16:9" + 2048 -> 合法 WxH（32 的倍数，512–4096，比例 ≤3:1）。

    长边严格等于 res：以前竖图那一支写的是 long_side * 2，
    选 2K 的 9:16 实际会得到 2304x4096（4K，像素是 2K 的 4 倍），
    等于悄悄多烧积分。
    """
    try:
        rw_s, rh_s = str(ratio).split(":")[:2]
        rw, rh = float(rw_s), float(rh_s)
    except (TypeError, ValueError):
        rw, rh = 16.0, 9.0
    if rw <= 0 or rh <= 0:
        rw, rh = 16.0, 9.0
    if rw / rh > 3:
        rw, rh = 3.0, 1.0
    if rh / rw > 3:
        rw, rh = 1.0, 3.0

    try:
        long_side = int(long_side)
    except (TypeError, ValueError):
        long_side = 2048
    if long_side not in LONG_SIDES:
        long_side = 2048

    if rw >= rh:
        w = float(long_side)
        h = w * rh / rw
    else:
        h = float(long_side)
        w = h * rw / rh

    def snap(value: float) -> int:
        return max(512, min(4096, int(round(value / 32.0) * 32)))

    return snap(w), snap(h)


def image_dimensions(blob: bytes):
    """从返回的二进制里读出真实宽高。

    上游的 data[0] 只有 b64_json，没有 size 字段。以前直接拿请求里的 size
    当作结果尺寸，所以参考图编辑、局部重绘这些改了比例的路径，卡片上标的
    尺寸根本不对。这里读文件头，PNG / JPEG / WebP 都覆盖。
    """
    try:
        if blob[:8] == b"\x89PNG\r\n\x1a\n" and len(blob) >= 24:
            w, h = struct.unpack(">II", blob[16:24])
            return int(w), int(h)

        if blob[:2] == b"\xff\xd8":
            i = 2
            end = len(blob) - 9
            while i < end:
                if blob[i] != 0xFF:
                    i += 1
                    continue
                marker = blob[i + 1]
                # SOF0-SOF15，跳过 DHT(C4)/JPG(C8)/DAC(CC)
                if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
                    h, w = struct.unpack(">HH", blob[i + 5:i + 9])
                    return int(w), int(h)
                if marker in (0xD8, 0x01) or 0xD0 <= marker <= 0xD7:
                    i += 2
                    continue
                seg = struct.unpack(">H", blob[i + 2:i + 4])[0]
                i += 2 + seg

        if blob[:4] == b"RIFF" and blob[8:12] == b"WEBP":
            kind = blob[12:16]
            if kind == b"VP8X":
                w = int.from_bytes(blob[24:27], "little") + 1
                h = int.from_bytes(blob[27:30], "little") + 1
                return w, h
            if kind == b"VP8 ":
                w = int.from_bytes(blob[26:28], "little") & 0x3FFF
                h = int.from_bytes(blob[28:30], "little") & 0x3FFF
                return w, h
            if kind == b"VP8L":
                bits = int.from_bytes(blob[21:25], "little")
                return (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
    except (IndexError, struct.error):
        pass
    return None


# 上游对 /images/edits 输入图的硬约束。前端已做规范化，服务端再兜一层：
# 直接把不合规的图发过去只会换回一个 400，用户看到的是「改图失败」而不是原因。
REF_IMAGE_MAX_BYTES = 10 * 1024 * 1024
REF_TOTAL_MAX_BYTES = 20 * 1024 * 1024
REF_MIN_SIDE = 256
REF_MAX_SIDE = 4096
REF_MAX_RATIO = 3.0


def validate_ref_images(images):
    """逐张 + 合计校验参考图，返回一句可读的错误说明；全合规返回 None。"""
    total = 0
    for idx, url in enumerate(images, 1):
        head, sep, payload = url.partition(",")
        if not sep or not payload:
            return "第 %d 张参考图数据不完整，请重新添加" % idx
        mime = head[11:].split(";")[0].lower() if head.startswith("data:image/") else ""
        if mime not in ("png", "jpeg", "jpg", "webp"):
            return "第 %d 张参考图格式不支持：只接受 PNG / JPEG / WebP" % idx
        size = len(payload) * 3 // 4      # base64 长度换回字节，不整段解码省内存
        total += size
        if size > REF_IMAGE_MAX_BYTES:
            return "第 %d 张参考图约 %.1fMB，超过单张 10MB 上限" % (idx, size / 1048576.0)
        # PNG / JPEG / WebP 的宽高都在文件头几 KB 内，只解头部即可；
        # 解析不出来就跳过尺寸校验，不误伤合法图。
        prefix = payload[:32768]
        try:
            blob = base64.b64decode(prefix + "=" * (-len(prefix) % 4))
        except Exception:
            blob = b""
        dim = image_dimensions(blob)
        if dim:
            w, h = dim
            if not (REF_MIN_SIDE <= w <= REF_MAX_SIDE and
                    REF_MIN_SIDE <= h <= REF_MAX_SIDE):
                return "第 %d 张参考图 %dx%d，单边需在 256–4096 之间" % (idx, w, h)
            ratio = max(w, h) / max(1, min(w, h))
            if ratio > REF_MAX_RATIO + 0.01:
                return "第 %d 张参考图比例 %.1f:1，超过 3:1 上限" % (idx, ratio)
    if total > REF_TOTAL_MAX_BYTES:
        return "参考图合计约 %.1fMB，超过 %dMB 请求体上限，请减少张数或换小图" % (
            total / 1048576.0, REF_TOTAL_MAX_BYTES // 1048576)
    return None


def _extract_err_detail(body: str) -> str:
    text = (body or "").strip()
    detail = ""
    if text.startswith("{"):
        try:
            data = json.loads(text)
            err = data.get("error")
            if isinstance(err, dict):
                detail = str(err.get("message") or err.get("code") or "")
            elif isinstance(err, str):
                detail = err
            if not detail:
                detail = str(data.get("message") or "")
        except ValueError:
            detail = ""
    return detail.strip()[:220]


def classify(status: int, body: str, pid: str = ""):
    """把上游状态码翻成人能看懂的一句话（同时返回结构化错误码，供前端 8 语种映射）。"""
    text = (body or "").strip()
    low = text.lower()
    detail = _extract_err_detail(text)

    if status == 401:
        return "auth", "密钥没被这家接受（401）：先确认整把都复制进来了、没有多余空格；确实是这一家的 Key，再去控制台重新签发"
    if status == 403:
        if "model" in low or "model" in detail.lower():
            return "model", "该模型未对当前账号开通，请在控制台开通后重试"
        return "forbidden", "没有权限调用该接口（403）"
    if status == 429:
        combo = low + " " + detail.lower()
        # 月度消费上限（spending cap）返回独立错误码 quota_cap；仅在明确为 Google 通道时才附带 Google 控制台链接
        if ("spending cap" in combo or "spend cap" in combo
                or ("billing" in combo and "quota" in combo)):
            is_google = (pid == "google") or ("aistudio" in combo) or ("generativelanguage" in combo) or ("google" in combo)
            if is_google:
                return "quota_cap", ("Google AI Studio 项目已达本月消费上限（spending cap）："
                                     "请到 https://aistudio.google.com/spend 调高或关闭上限，"
                                     "或换用其他模型通道再试")
            return "quota_cap", "当前供应商账号已达月度消费上限（spending cap），请到对应控制台调高上限或切换其他模型通道再试"
        return "quota", "积分窗口已满或并发超限，请稍后重试或降低并发"
    if status in (400, 404, 422):
        # Google 的密钥错误走 400（API_KEY_INVALID），不是 401。
        # 不单独认出来，用户看到的就是「请求被拒绝：API key not valid」——
        # 知道是 key 的问题，但不知道下一步该干什么。
        if "api_key_invalid" in low or "api key" in low or "apikey" in low:
            return "auth", ("密钥无效或已过期（上游明确返回 API key 错误）："
                            "到控制台重新签发一把，整把复制进来，注意别带首尾空格")
        # 参考图不合规时上游会在 message 里点名 images[0].image_url，
        # 这条比"尺寸不合法"精确得多，必须优先识别。
        if "image_url" in low or "images[" in low:
            return "image", "参考图不合规：" + (detail or "单边 256–4096、比例 ≤3:1、PNG/JPEG/WebP、≤10MB")
        # 「模型不存在」必须先于「含 image 字样」判断：
        # 百炼下线模型时回的是「model qwen-image not found」，
        # 里面带 image，落到下面那条就成了「参考图不可用」——用户拿着图去查格式，
        # 实际问题却是模型没了。这条在模型换代期间最容易骗人。
        # 商汤资源池未绑定（ResourcePoolNoMatchingBinding）：不是参数写错，是这把 key
        # 所属账号没给这个模型开资源池。必须说清「换一个模型」这个动作，否则用户
        # 只看到一句英文被拒绝，还以为软件坏了。
        if "resourcepoolnomatchingbinding" in low or "resource pool" in low:
            return "unbound", ("该模型没有绑定到你账号的资源池（未开通或已下线）：换一个模型，或切到「自动」再试"
                               + ("　｜　上游原文：" + detail[:220] if detail else ""))
        if "model" in low and any(k in low for k in (
                "not found", "not_found", "does not exist", "not exist",
                "invalid model", "unknown model", "no such model")):
            return "model", "模型名不被接受（可能已下线）：" + (detail or "请换一个模型再试")
        if any(k in low for k in ("size", "width", "height", "resolution", "dimension")):
            # v3.9.8 · 必须带上游原文：各家对「尺寸」的定义完全不同（模型尺寸 / 参考图尺寸 /
            # 输出档位 / 比例），只回一句通用提示，等于把唯一能定位的信息丢掉。
            # 卡片上的「复制原因」拷的就是这句，带上原文才能一次查清。
            return "size", ("尺寸不合法：换 1:1 / 16:9，或降低分辨率再试"
                            + ("　｜　上游原文：" + detail[:220] if detail else ""))
        if "image" in low:
            return "image", "参考图不可用：最多 5 张，格式用 PNG / JPEG / WebP"
        if "model" in low:
            return "model", "模型名不被接受：" + (detail or "请换一个模型再试")
        return "bad_request", "请求被拒绝：" + (detail or text[:180] or "参数不合法")
    if status >= 500:
        return "server", "上游服务异常（%d），稍后重试" % status
    return "unknown", "请求失败（HTTP %d）%s" % (status, ("：" + (detail or text[:160])) if (detail or text) else "")


def resolve_model(value):
    """把页面上的别名（fast/lite）或完整 model_id 变成真实 model_id。

    不认识的名字直接拒掉并列出可用项——以前是原样转发，上游回 404
    model is not found，用户只看到一句"请求被拒绝"，根本不知道是模型选错了。
    """
    name = str(value or "").strip()
    if not name:
        return MODELS["fast"], ""
    if name in MODELS:
        return MODELS[name], ""
    for real in MODELS.values():
        if name == real:
            return real, ""
    return "", ("模型 %s 不是图片模型。图片生成/编辑只能用 %s（快）或 %s（稳）；"
                "账号里的 deepseek / glm / kimi / sensenova-6.8 是文本模型，已用于「AI 润色提示词」。"
                % (name, MODELS["fast"], MODELS["lite"]))


def net_error_text(pid: str, exc) -> str:
    """连不上时给一句能照着做的话，而不是把 urllib3 的栈甩给用户。

    v3.8.20：程序不再读系统代理、不设任何 proxies，也不改环境变量，
    走 requests 的默认行为（用户自己在命令行里设过 HTTP(S)_PROXY 才生效）。
    """
    label = (provider_spec(pid) or {}).get("label", pid)
    if not isinstance(exc, (requests.ConnectTimeout, requests.ConnectionError)):
        return "请求 %s 失败：%s" % (label, exc)
    if pid in ("google", "openai"):
        return ("连不上 %s：连接超时。%s 需要能访问境外网络，"
                "请确认本机网络对桌面程序生效后重试。" % (label, label))
    return "连不上 %s：连接超时。检查网络或公司防火墙。" % label


def verify_key(key: str):
    """GET /v1/models 校验凭据：不消耗出图积分，错 key 直接 401。"""
    if not key:
        return {"ok": False, "code": "missing", "message": "尚未配置密钥"}
    try:
        resp = requests.get(
            BASE + "/models",
            headers={"Authorization": "Bearer " + key},
            timeout=10,
        )
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "message": "无法连接 SenseNova：%s" % exc}

    if resp.status_code == 200:
        models = []
        try:
            data = resp.json()
        except ValueError:
            data = {}
        for item in (data.get("data") or []):
            if isinstance(item, dict) and item.get("id"):
                models.append(item["id"])
        return {"ok": True, "models": models}

    code, message = classify(resp.status_code, resp.text)
    return {"ok": False, "code": code, "message": message}


# --------------------------------------------------------------------------
# 模型清单：账号能调什么，就如实列什么
# --------------------------------------------------------------------------
_CATALOG = {"at": 0.0, "image": [], "text": [], "raw": [], "error": ""}
CATALOG_TTL = 300.0          # 正常缓存 5 分钟
CATALOG_TTL_ERR = 45.0       # 拉取失败时更快重试


def _vendor_of(model_id: str) -> str:
    low = (model_id or "").lower()
    for prefix, name in VENDOR:
        if low.startswith(prefix):
            return name
    return "其他"


def _text_label(model_id: str) -> str:
    """把 id 变成人能读的短标签，保留原始 id 便于排错。"""
    return "%s · %s" % (_vendor_of(model_id), model_id)


def _build_catalog_snapshot(raw: list, vision: set, error: str = "", at: float = 0.0) -> dict:
    raw_list = list(raw) if raw else list(FALLBACK_TEXT_MODELS)
    image_ids = set(MODELS.values())
    text = [m for m in raw_list if m not in image_ids]
    image = [
        {
            "key": k,
            "id": v["id"],
            "label": v["label"],
            "note": v["note"],
            "badge": v["badge"],
        }
        for k, v in IMAGE_MODELS.items()
    ]

    def text_key(m):
        return TEXT_ORDER.index(m) if m in TEXT_ORDER else 99

    text.sort(key=lambda m: (text_key(m), m))
    return {
        "at": at,
        "image": image,
        "text": [{"id": m, "label": _text_label(m), "vendor": _vendor_of(m),
                  "vision": m in vision} for m in text],
        "raw": raw_list,
        "error": error,
    }


def cached_catalog() -> dict:
    """纯本地模型清单快照（零出站网络请求），供 /api/health 启动探测使用。"""
    with _STATE_LOCK:
        if _CATALOG.get("at") and _CATALOG.get("image"):
            return dict(_CATALOG)
    return _build_catalog_snapshot(list(FALLBACK_TEXT_MODELS), set(), error="", at=0.0)


def fetch_catalog(key: str, force: bool = False) -> dict:
    """仅限 SenseNova：拉 /v1/models 并按能力分类。无 SenseNova Key 时不发起任何网络请求。"""
    now = time.time()
    with _STATE_LOCK:
        ttl = CATALOG_TTL_ERR if _CATALOG["error"] else CATALOG_TTL
        if not force and _CATALOG["at"] and (now - _CATALOG["at"]) < ttl:
            return dict(_CATALOG)

    raw, error, vision = [], "", set()
    if key:
        try:
            resp = requests.get(BASE + "/models",
                                headers={"Authorization": "Bearer " + key},
                                timeout=8)
            if resp.status_code == 200:
                data = resp.json()
                items = [item for item in (data.get("data") or []) if isinstance(item, dict)]
                raw = [str(item.get("id")) for item in items if item.get("id")]
                # 能读图的模型单独标出来：6.8 Flash 这类只能看图写文字，出不了图
                vision = set(str(item.get("id")) for item in items
                             if "image" in (item.get("input_modalities") or []))
            else:
                error = "HTTP %d" % resp.status_code
        except (requests.RequestException, ValueError) as exc:
            error = str(exc)

    snap = _build_catalog_snapshot(raw, vision, error=error, at=now)
    with _STATE_LOCK:
        _CATALOG.update(snap)
        return dict(_CATALOG)


def default_text_model(catalog: dict) -> str:
    for item in catalog.get("text") or []:
        if item["id"] in TEXT_ORDER:
            return item["id"]
    for item in catalog.get("text") or []:
        return item["id"]
    return ""


POLISH_SYSTEM = (
    "你是资深 AI 图像提示词工程师，服务对象是建筑、景观与室内的效果图创作。"
    "任务：把用户的一句话扩写成可直接投喂图像模型的提示词。"
    "硬性要求："
    "1) 只输出润色后的提示词本身，中文，一段话，不分点、不解释、不加引号、不写“提示词：”；"
    "2) 完整保留用户原意、专有名词、地名和具体数值，不得替换或删掉；"
    "3) 可以补充镜头焦段与视角、光线方向与色温、材质与表面细节、色彩关系、氛围与时间，"
    "但不得新增用户没有提到的物体、人物、品牌或文字；"
    "4) 若用户在做局部修改，明确写出“只改某处、其余保持不变”；"
    "5) 长度控制在 600 字以内，画面感优先，避免空泛形容词堆砌。"
)

# v3.7.5：润色改成图文一起读之后，才追加的看图规则。纯文本润色时不带这几条，
# 免得模型对着空气「参考画面」。
POLISH_VISION_RULE = (
    "\n6) 已附参考图，按张序阅读：第 1 张通常是待修改的原图，其余是风格 / 构图 / 材质参考；"
    "\n7) 以画面为准：保留已有的视角、构图、光线方向与主要材质，补写的描述不得与画面冲突；"
    "\n8) 用户没提到、画面里也没有的物体、人物、文字或品牌一律不要新增。"
)

POLISH_MAX_IMAGES = 4                 # 一次最多带 4 张，够覆盖原图 + 3 张参考
POLISH_MAX_IMAGE_CHARS = 1600000     # 单张 data URL 字符上限（约 1.2MB 原图）
POLISH_MAX_TOTAL_CHARS = 4000000     # 整个请求里图片的总预算


def polish_system(with_images: bool) -> str:
    return POLISH_SYSTEM + (POLISH_VISION_RULE if with_images else "")


def clean_polish_images(body: dict) -> list:
    """前端压缩之外的一道闸：只收 data:image，按张数和总体积截断。"""
    out, total = [], 0
    for u in (body.get("images") or []):
        if not isinstance(u, str) or not u.startswith("data:image/"):
            continue
        if len(u) > POLISH_MAX_IMAGE_CHARS or total + len(u) > POLISH_MAX_TOTAL_CHARS:
            continue
        if "," not in u:
            continue
        out.append(u)
        total += len(u)
        if len(out) >= POLISH_MAX_IMAGES:
            break
    return out


def polish_user_content(user: str, images: list):
    """OpenAI 兼容 content：纯文本模型收字符串，多模态模型收数组。"""
    if not images:
        return user
    content = [{"type": "text", "text": user},
               {"type": "text", "text": "以下是本次要参考的画面，按张序理解："}]
    for i, u in enumerate(images, 1):
        content.append({"type": "text", "text": "参考图 %d" % i})
        content.append({"type": "image_url", "image_url": {"url": u}})
    return content


def _message_text(content) -> str:
    """多模态模型偶尔把 content 回成 [{type:text,text:...}] 数组。"""
    if isinstance(content, list):
        return "".join(str(p.get("text") or "") for p in content
                       if isinstance(p, dict)).strip()
    return str(content or "").strip()


def polish_google_parts(system: str, user: str, images: list) -> list:
    parts = [{"text": system + "\n\n" + user}]
    for i, u in enumerate(images, 1):
        parts.append({"text": "参考图 %d" % i})
        parts.append({"inline_data": {"mime_type": _mime_of(u), "data": _b64_of(u)}})
    return parts


def polish_image_rejected(resp) -> bool:
    """有些模型只收文字，塞 image_url 会 400。识别出来就自动去掉图片重发一次。"""
    if resp is None or resp.status_code not in (400, 403, 404, 415, 422):
        return False
    low = (resp.text or "").lower()
    keys = (
        "image_url", "inline_data", "multimodal", "vision", "image input",
        "image content", "unsupported content", "only text", "text only", "图片",
        "failed_precondition", "unavailable for this request",
        "does not support image", "cannot process image", "cannot read image",
        "not a vision", "unsupported media",
    )
    return any(k in low for k in keys)


def polish_prompt(key: str, text: str, model: str, context: str,
                  images=None) -> dict:
    """用文本模型润色提示词。不消耗出图额度；v3.7.5 起可带参考图一起读。"""
    images = list(images or [])
    catalog = fetch_catalog(key)
    model = (model or default_text_model(catalog)).strip()
    if not model:
        return {"ok": False, "code": "model", "message": "没有可用的文本模型"}

    user = text
    if context:
        user = "画面背景：%s\n需要润色的内容：%s" % (context, text)

    def call(temp, max_tokens=1800, suffix="", ims=None):
        use = images if ims is None else ims
        payload = {
            "model": model,
            "messages": [
                {"role": "system", "content": polish_system(bool(use))},
                {"role": "user", "content": polish_user_content(user + suffix, use)},
            ],
            "max_tokens": max_tokens,
            "stream": False,
        }
        if temp is not None:
            payload["temperature"] = temp
        resp = requests.post(BASE + "/chat/completions",
                             headers={"Authorization": "Bearer " + key,
                                      "Content-Type": "application/json"},
                             data=json.dumps(payload), timeout=90)
        # kimi-k3 这类模型只接受 temperature=1
        if resp.status_code == 400 and "temperature" in resp.text.lower():
            payload.pop("temperature", None)
            payload["temperature"] = 1
            resp = requests.post(BASE + "/chat/completions",
                                 headers={"Authorization": "Bearer " + key,
                                          "Content-Type": "application/json"},
                                 data=json.dumps(payload), timeout=90)
            if resp.status_code == 400 and "temperature" in resp.text.lower():
                payload.pop("temperature", None)
                resp = requests.post(BASE + "/chat/completions",
                                     headers={"Authorization": "Bearer " + key,
                                              "Content-Type": "application/json"},
                                     data=json.dumps(payload), timeout=90)
        return resp

    started = time.time()
    try:
        resp = call(0.7)
        # 只收文字的老模型看到 image_url 会 400：自动去掉图片重发一次，
        # 别因为多附了一张图就让整次润色失败。
        if images and polish_image_rejected(resp):
            log("polish: %s rejected image input, retry text-only" % model)
            resp = call(0.7, ims=[])
            images = []
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "message": "润色请求失败：%s" % exc}

    latency = int((time.time() - started) * 1000)
    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        if code == "quota":
            message = "该文本模型触发限流（tpm/rpm），等几秒再试或换个模型"
        return {"ok": False, "code": code, "message": message, "status": resp.status_code}

    def pick(resp_obj):
        try:
            data = resp_obj.json()
        except ValueError:
            return "", None
        choice = (data.get("choices") or [{}])[0]
        msg = choice.get("message") or {}
        text_out = _message_text(msg.get("content"))
        text_out = text_out.strip('"').strip("“”").strip()
        return text_out, data

    out, data = pick(resp)
    if not out:
        # 推理型模型可能把预算全花在思考上，content 为空。
        # 加预算并明确要求直接给结果，绝不把 reasoning 当答案返回。
        try:
            resp2 = call(0.7, 2600,
                         "\n\n直接输出润色后的提示词正文，不要任何分析、思考过程或解释。")
            latency = int((time.time() - started) * 1000)
            if resp2.status_code < 400:
                out, data = pick(resp2)
        except requests.RequestException:
            pass
    if not out:
        return {"ok": False, "code": "empty",
                "message": "模型没有返回正文（多半是思考过程吃满了输出预算），换个文本模型再试"}

    return {
        "ok": True,
        "text": out,
        "model": (data or {}).get("model") or model,
        "latencyMs": latency,
        "usage": (data or {}).get("usage") or {},
        "imagesUsed": len(images),
    }


# --------------------------------------------------------------------------
# v3.0 · 三家渲染适配器
# --------------------------------------------------------------------------
# 上层只给一套统一参数（prompt / images / ratio / res / format / mask），
# 每家在这里翻译成自己的协议，再把结果折回统一格式：
#   {"ok": True,  "b64":..., "format":..., "model":..., "usage":..., "sizeAsked":...}
#   {"ok": False, "code":..., "error":..., "status":...}
def _mime_of(data_url: str) -> str:
    if isinstance(data_url, str) and data_url.startswith("data:"):
        head = data_url.split(",", 1)[0]
        return head[5:].split(";", 1)[0] or "image/png"
    return "image/png"


def _b64_of(data_url: str) -> str:
    if not isinstance(data_url, str):
        return ""
    return data_url.split(",", 1)[1] if "," in data_url else data_url


def _bytes_of(data_url: str):
    b64 = _b64_of(data_url)
    b64 += "=" * (-len(b64) % 4)
    try:
        return base64.b64decode(b64), _mime_of(data_url)
    except Exception:
        return b"", _mime_of(data_url)


def _ext_of(mime: str) -> str:
    low = (mime or "").lower()
    if "jpeg" in low or "jpg" in low:
        return "jpg"
    if "webp" in low:
        return "webp"
    return "png"


def render_sensenova(key, entry, req):
    """SenseNova：/images/generations 与 /images/edits（JSON，参考图走 image_url）。"""
    images = req["images"]
    fmt = req["fmt"]
    if images:
        url = BASE + "/images/edits"
        if req["size_mode"] == "auto" or req["ratio"] == "auto":
            size = "auto"
        else:
            width, height = pixel_size(req["ratio"], req["res"])
            size = "%dx%d" % (width, height)
        payload = {
            "model": entry["id"], "prompt": req["prompt"],
            "images": [{"image_url": u} for u in images],
            "size": size, "n": 1, "response_format": "b64_json",
            "output_format": fmt, "watermark": False,
            "prompt_extend": bool(req.get("extend", True)),
        }
    else:
        url = BASE + "/images/generations"
        width, height = pixel_size(req["ratio"], req["res"])
        size = "%dx%d" % (width, height)
        payload = {
            "model": entry["id"], "prompt": req["prompt"], "size": size, "n": 1,
            "response_format": "b64_json", "output_format": fmt, "watermark": False,
            "prompt_extend": bool(req.get("extend", True)),
        }
    resp = requests.post(url, headers={"Authorization": "Bearer " + key,
                                       "Content-Type": "application/json"},
                         data=json.dumps(payload), timeout=300)
    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        return {"ok": False, "code": code, "error": message, "status": resp.status_code,
                "raw": resp.text[:4000]}

    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}

    item = (data.get("data") or [{}])
    item = item[0] if item else {}
    b64 = ""
    if isinstance(item, dict):
        b64 = item.get("b64_json") or ""
        if not b64 and item.get("url"):
            try:
                blob = requests.get(item["url"], timeout=120)
                if blob.status_code == 200:
                    b64 = base64.b64encode(blob.content).decode("ascii")
            except requests.RequestException as exc:
                log("fetch url failed: %s" % exc)
    if b64.startswith("data:") and "," in b64:
        b64 = b64.split(",", 1)[1]
    if not b64:
        err = data.get("error")
        msg = err.get("message") if isinstance(err, dict) else ""
        return {"ok": False, "code": "server", "error": str(msg or "接口没有返回图片数据")}
    return {"ok": True, "b64": b64, "format": fmt, "model": entry["id"],
            "usage": data.get("usage") or {}, "sizeAsked": size}


# gpt-image-1 只认固定的三档尺寸；比例不在表里就按最接近的给
OPENAI_SIZES = {
    "1:1": "1024x1024",
    "3:2": "1536x1024", "16:9": "1536x1024", "4:3": "1536x1024", "21:9": "1536x1024",
    "2:3": "1024x1536", "9:16": "1024x1536", "3:4": "1024x1536",
}


def render_openai(key, entry, req):
    """OpenAI：无参考图走 /images/generations，有图（或蒙版）走 /images/edits（multipart）。"""
    base = provider_spec("openai")["base"]
    headers = {"Authorization": "Bearer " + key}
    ratio = req["ratio"]
    auto = req["size_mode"] == "auto" or ratio == "auto"
    size = "auto" if auto else OPENAI_SIZES.get(ratio, "1024x1024")
    images = req["images"]
    mask = req.get("mask") or ""
    extra = {}
    if req["fmt"] in OUTPUT_FORMATS:
        extra["output_format"] = req["fmt"]

    if images or mask:
        files = []
        for i, u in enumerate(images):
            blob, mime = _bytes_of(u)
            if not blob:
                continue
            files.append(("image[]", ("image%d.%s" % (i, _ext_of(mime)), blob, mime)))
        data = {"model": entry["id"], "prompt": req["prompt"], "size": size, "n": "1"}
        data.update(extra)
        if mask:
            mblob, _mm = _bytes_of(mask)
            if mblob:
                files.append(("mask", ("mask.png", mblob, "image/png")))
        # requests 的 multipart 不接受空 files（没图只有蒙版是不可能的，兜一下）
        if not files:
            return {"ok": False, "code": "bad_request", "error": "没有可用的参考图数据"}
        resp = requests.post(base + "/images/edits", headers=headers,
                             data=data, files=files, timeout=(10, 300))
    else:
        payload = {"model": entry["id"], "prompt": req["prompt"], "size": size, "n": 1}
        payload.update(extra)
        resp = requests.post(base + "/images/generations", headers=headers,
                             json=payload, timeout=(10, 300))

    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        if code == "unknown" or code == "bad_request":
            message = "OpenAI 拒绝请求：" + message
        return {"ok": False, "code": code, "error": message, "status": resp.status_code,
                "raw": resp.text[:4000]}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}
    item = (data.get("data") or [{}])
    item = item[0] if item else {}
    b64 = (item or {}).get("b64_json") or ""
    if b64.startswith("data:") and "," in b64:
        b64 = b64.split(",", 1)[1]
    if not b64:
        err = data.get("error")
        msg = err.get("message") if isinstance(err, dict) else ""
        return {"ok": False, "code": "server", "error": str(msg or "接口没有返回图片数据")}
    return {"ok": True, "b64": b64, "format": req["fmt"], "model": entry["id"],
            "usage": data.get("usage") or {}, "sizeAsked": size}


def _google_images(resp_json):
    """把返回里所有图片类 part 按顺序取出来（含 inlineData 和 fileData）。

    v3.9.0 起 Nano Banana 3 会一次返回多份：分层模式是「SVG + 扁平 PNG 预览」，
    图层拆分是「底图 + N 个透明层」。老的 _google_parts 只取第一张，会把后面的丢掉。"""
    out = []
    for cand in resp_json.get("candidates") or []:
        for part in ((cand.get("content") or {}).get("parts") or []):
            # 官方要求：thought=True 的 part 是思考过程，不能当图片存
            if part.get("thought") or part.get("thoughtSignature") == "thought":
                continue
            inline = part.get("inline_data") or part.get("inlineData") or {}
            if inline.get("data"):
                out.append({"data": inline["data"],
                            "mime": inline.get("mime_type") or inline.get("mimeType") or "image/png",
                            "uri": ""})
                continue
            fdata = part.get("file_data") or part.get("fileData") or {}
            if fdata.get("fileUri") or fdata.get("file_uri"):
                out.append({"data": "",
                            "mime": fdata.get("mimeType") or fdata.get("mime_type") or "image/png",
                            "uri": fdata.get("fileUri") or fdata.get("file_uri") or ""})
    return out


def _google_parts(resp_json):
    """从 generateContent 的返回里挖出第一张图和它的说明文字。"""
    for cand in resp_json.get("candidates") or []:
        parts = ((cand.get("content") or {}).get("parts") or [])
        text, image = "", None
        for part in parts:
            if part.get("text"):
                text += str(part["text"])
            inline = part.get("inline_data") or part.get("inlineData") or {}
            if inline.get("data") and image is None:
                image = inline
        if image:
            return image, text
    return None, ""


def _nearest_ratio(w, h, ratios):
    """在一组官方比例里找最接近 w:h 的那一档（"auto" 跳过）。返回 None 表示不比。"""
    if not w or not h:
        return None
    want = float(w) / float(h)
    best, best_d = None, None
    for r in ratios or []:
        if not r or r == "auto" or ":" not in r:
            continue
        try:
            a, b = r.split(":")
            v = float(a) / float(b)
        except (ValueError, ZeroDivisionError):
            continue
        d = abs(math.log(v / want)) if v > 0 and want > 0 else 9
        if best_d is None or d < best_d:
            best, best_d = r, d
    return best


# ---------------------------------------------------------------------------
# 视频通道（v3.10）
#   统一返回：{ok, b64(mp4), format:"mp4", model, usage, note, elapsed}
#   两家差异都在下面两个函数里，上层只认这个返回结构。
# ---------------------------------------------------------------------------

ARK_VIDEO_POLL_TIMEOUT = 600      # 秒；Seedance 1080p 长片会跑好几分钟
ARK_VIDEO_POLL_STEP = 4


def _ark_alt_base(pid, base):
    """火山有两套网关：Agent Plan 用 /api/plan/v3，标准平台用 /api/v3。
    同一个 Key 在另一套上会被判 401，所以 401 时往另一边再试一次，
    两种套餐的 Key 都不用改代码就能用。"""
    spec = provider_spec(pid) or {}
    alt = spec.get("base_alt") or ""
    if not alt or alt == base:
        return ""
    return alt


def _ark_post(pid, key, base, path, body, timeout=(10, 90)):
    """POST 到火山；401 就换另一个网关重试一次，并返回实际用的 base。"""
    url = base.rstrip("/") + path
    r = requests.post(url, headers={"Authorization": "Bearer " + key,
                                    "Content-Type": "application/json"},
                      data=json.dumps(body), timeout=timeout)
    if r.status_code == 401:
        alt = _ark_alt_base(pid, base)
        if alt:
            r2 = requests.post(alt.rstrip("/") + path,
                               headers={"Authorization": "Bearer " + key,
                                        "Content-Type": "application/json"},
                               data=json.dumps(body), timeout=timeout)
            if r2.status_code != 401:
                return r2, alt
    return r, base


def _ark_video_task(key, base, entry, req):
    """创建火山视频任务 → 轮询 → 下载 mp4。"""
    model = entry["id"]
    content = []
    prompt = str(req.get("prompt") or "").strip()
    if prompt:
        content.append({"type": "text", "text": prompt})
    for u in (req.get("images") or [])[: int(entry.get("max_images") or 9)]:
        data = _b64_of(u)
        if data:
            # 火山接受 base64 data url；_b64_of 已经剥掉了前缀，这里补回去
            content.append({"type": "image_url",
                            "image_url": {"url": "data:%s;base64,%s" % (_mime_of(u), data)}})
    if not content:
        return {"ok": False, "code": "bad_request", "error": "视频生成需要提示词或参考图"}

    body = {"model": model, "content": content,
            "duration": int(req.get("duration") or 5),
            "watermark": False}
    ratio = str(req.get("ratio") or "").strip()
    if ratio and ratio != "auto":
        body["ratio"] = ratio
    res = str(req.get("resolution") or "").strip()
    if res:
        # 火山用 480p/720p/1080p 这样的档位，放在 content 里作为 text 指令更稳；
        # 官方也支持 --resolution 写法，这里用 JSON 字段，认不出会忽略而不会报错。
        body["resolution"] = res
    if req.get("audio") is False:
        body["generate_audio"] = False
    else:
        body["generate_audio"] = True

    try:
        r, base = _ark_post("seedream", key, base, "/contents/generations/tasks", body)
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": "创建视频任务失败：%s" % exc}
    if r.status_code >= 400:
        code, msg = classify(r.status_code, r.text)
        return {"ok": False, "code": code,
                "error": "火山拒绝创建视频任务：%s" % msg, "raw": r.text[:4000]}
    try:
        tid = (r.json() or {}).get("id", "")
    except ValueError:
        return {"ok": False, "code": "server", "error": "创建任务的返回不是 JSON",
                "raw": r.text[:4000]}
    if not tid:
        return {"ok": False, "code": "server", "error": "创建任务没拿到 id"}

    # 轮询
    deadline = time.time() + ARK_VIDEO_POLL_TIMEOUT
    last = ""
    while time.time() < deadline:
        time.sleep(ARK_VIDEO_POLL_STEP)
        try:
            q = requests.get(base.rstrip("/") + "/contents/generations/tasks/" + tid,
                             headers={"Authorization": "Bearer " + key}, timeout=(10, 40))
        except requests.RequestException:
            continue
        if q.status_code >= 400:
            continue
        try:
            d = q.json() or {}
        except ValueError:
            continue
        st = str(d.get("status") or "")
        last = st
        if st == "succeeded":
            vurl = ((d.get("content") or {}).get("video_url")
                    or ((d.get("data") or {}).get("video_url")) or "")
            if not vurl:
                return {"ok": False, "code": "server",
                        "error": "任务成功但没返回视频地址", "raw": json.dumps(d)[:4000]}
            try:
                v = requests.get(vurl, timeout=(10, 180))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "error": "下载视频失败：%s" % exc}
            if v.status_code >= 400:
                return {"ok": False, "code": "server",
                        "error": "下载视频返回 %d" % v.status_code}
            return {"ok": True, "b64": base64.b64encode(v.content).decode(),
                    "format": "mp4", "model": model,
                    "usage": d.get("usage") or {},
                    "note": "火山 Seedance · 异步任务 %s" % tid,
                    "elapsed": int(ARK_VIDEO_POLL_TIMEOUT - (deadline - time.time()))}
        if st in ("failed", "cancelled"):
            err = d.get("error") or {}
            return {"ok": False, "code": "server",
                    "error": "任务%s：%s" % (st, (err.get("message") or json.dumps(err))[:200])}
        # running / queued：继续等
    return {"ok": False, "code": "timeout",
            "error": "视频任务超时（状态停在 %s）。可以稍后在火山控制台看结果。" % (last or "未知")}


def _google_video_interaction(key, base, entry, req):
    """Gemini Omni：Interactions API，同步返回 base64 MP4。"""
    model = entry["id"]
    inputs = []
    prompt = str(req.get("prompt") or "").strip()
    if prompt:
        inputs.append({"type": "text", "text": prompt})
    for u in (req.get("images") or [])[: int(entry.get("max_images") or 3)]:
        data = _b64_of(u)
        if data:
            inputs.append({"type": "image",
                           "image": {"mime_type": _mime_of(u), "data": data}})
    if not inputs:
        return {"ok": False, "code": "bad_request", "error": "视频生成需要提示词或参考图"}

    fmt = {"type": "video"}
    res = str(req.get("resolution") or "").strip()
    if res in (entry.get("resolutions") or []):
        fmt["resolution"] = res
    try:
        sec = int(req.get("duration") or 0)
    except (TypeError, ValueError):
        sec = 0
    if sec:
        fmt["duration"] = "%ds" % max(3, min(10, sec))
    ratio = str(req.get("ratio") or "").strip()
    if ratio in (entry.get("ratios") or []):
        fmt["aspect_ratio"] = ratio

    body = {"model": model, "input": inputs, "response_format": [fmt]}
    url = base.rstrip("/") + "/interactions"
    try:
        r = requests.post(url, headers={"x-goog-api-key": key,
                                        "Content-Type": "application/json"},
                          data=json.dumps(body), timeout=(10, 300))
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": "请求发不出去：%s" % exc}
    if r.status_code >= 400:
        code, msg = classify(r.status_code, r.text)
        return {"ok": False, "code": code, "error": "Google 拒绝视频生成：%s" % msg,
                "status": r.status_code, "raw": r.text[:4000]}
    try:
        d = r.json() or {}
    except ValueError:
        return {"ok": False, "code": "server", "error": "返回不是 JSON",
                "raw": r.text[:4000]}

    # 视频在 steps[type=model_output].content[type=video].data
    b64, mime = "", ""
    for step in d.get("steps") or []:
        if step.get("type") != "model_output":
            continue
        for c in step.get("content") or []:
            if c.get("type") == "video" and c.get("data"):
                b64 = c["data"]
                mime = c.get("mime_type") or "video/mp4"
                break
        if b64:
            break
    if not b64:
        return {"ok": False, "code": "server",
                "error": "没有拿到视频数据（状态 %s）" % (d.get("status") or "未知"),
                "raw": json.dumps({k: v for k, v in d.items() if k != "steps"})[:4000]}
    return {"ok": True, "b64": b64, "format": "mp4" if "mp4" in mime else "mp4",
            "model": model, "usage": d.get("usage") or {},
            "note": "Gemini Omni · interaction %s" % (d.get("id") or ""),
            "elapsed": 0}


def _dashscope_video_task(key, entry, req, ws=""):
    """百炼异步视频（happywan / 可灵 4.0）：创建任务 → 轮询 → 下载 mp4。

    ⚠️ 2026-12-14 按官方文档实现，**尚未用真实 key 跑通过**，
    第一次接真实账号时请盯一下 parameters 的字段名（各家文档叫法略有出入）。
    """
    ws = str(ws or "").strip()
    if not ws:
        return {"ok": False, "code": "workspace",
                "error": "「%s」需要先填业务空间 ID（第二把密钥），在百炼控制台的业务空间页可查"
                         % (entry.get("label") or entry.get("id") or "这家")}
    base = "https://%s.cn-beijing.maas.aliyuncs.com/api/v1" % ws
    create_url = base + "/services/aigc/video-generation/video-synthesis"

    params = {}
    res = str(req.get("resolution") or "").strip()
    if res:
        params["resolution"] = res
    dur = int(req.get("duration") or 5)
    params["duration"] = dur
    ratio = str(req.get("ratio") or "").strip()
    if ratio and ratio != "adaptive":
        params["ratio"] = ratio
    if req.get("audio") is not None:
        params["audio"] = bool(req.get("audio"))

    body = {"model": entry["id"], "input": {"prompt": str(req.get("prompt") or "")}, "parameters": params}
    urls = [u for u in (req.get("images") or []) if isinstance(u, str) and u.startswith("data:image")]
    if urls:
        body["input"]["media"] = [{"type": "first_frame", "url": urls[0]}]

    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json",
               "X-DashScope-Async": "enable"}
    try:
        r = requests.post(create_url, json=body, headers=headers, timeout=60)
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "code": "network", "error": "创建视频任务失败：%s" % str(exc)[:160]}
    if r.status_code >= 400:
        return {"ok": False, "code": "provider",
                "error": "创建任务被拒（HTTP %s）：%s" % (r.status_code, (r.text or "")[:180])}
    try:
        j = r.json()
    except Exception:  # noqa: BLE001
        return {"ok": False, "code": "server", "error": "创建任务的返回不是 JSON",
                "raw": r.text[:4000]}
    tid = ((j.get("output") or {}).get("task_id")) or ""
    if not tid:
        return {"ok": False, "code": "server", "error": "创建任务没拿到 task_id"}

    q_url = base + "/tasks/" + tid
    deadline = time.time() + 300
    while time.time() < deadline:
        time.sleep(5)
        try:
            qr = requests.get(q_url, headers={"Authorization": "Bearer " + key}, timeout=30)
            jj = qr.json()
        except Exception:  # noqa: BLE001
            continue
        out = jj.get("output") or {}
        st = str(out.get("task_status") or "").upper()
        if st in ("SUCCEEDED", "SUCCESS"):
            url = out.get("video_url") or out.get("url") or ""
            if not url:
                return {"ok": False, "code": "server", "error": "任务成功但没返回视频地址"}
            try:
                v = requests.get(url, timeout=180)
                if v.status_code >= 400:
                    return {"ok": False, "code": "network", "error": "下载视频失败：HTTP %s" % v.status_code}
                return {"ok": True, "b64": base64.b64encode(v.content).decode(),
                        "bytes": len(v.content)}
            except Exception as exc:  # noqa: BLE001
                return {"ok": False, "code": "network", "error": "下载视频失败：%s" % str(exc)[:120]}
        if st in ("FAILED", "CANCELED", "UNKNOWN"):
            msg = out.get("message") or (jj.get("message")) or ""
            return {"ok": False, "code": "provider", "error": "视频任务失败：%s" % str(msg)[:160]}
    return {"ok": False, "code": "timeout", "error": "视频生成超时（等了 5 分钟）"}


def _minimax_video_task(key, base, entry, req):
    """MiniMax H3 视频：POST /v2/video_generation → GET /v2/query/video_generation/{id}。

    ⚠️ 同样按官方文档实现、尚未用真实 key 验证。
    """
    root = "https://api.minimax.cn"
    content = [{"type": "text", "text": str(req.get("prompt") or "")}]
    for u in (req.get("images") or []):
        if isinstance(u, str) and u.startswith("data:image"):
            content.append({"type": "image_url", "image_url": u, "role": "first_frame"})
            break     # H3 首帧只收 1 张
    body = {
        "model": entry["id"],
        "content": content,
        "resolution": str(req.get("resolution") or "768P"),
        "duration": int(req.get("duration") or 6),
        "generate_audio": bool(req.get("audio")) if req.get("audio") is not None else True,
    }
    ratio = str(req.get("ratio") or "").strip()
    if ratio:
        body["ratio"] = ratio
    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
    try:
        r = requests.post(root + "/v2/video_generation", json=body, headers=headers, timeout=60)
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "code": "network", "error": "创建视频任务失败：%s" % str(exc)[:160]}
    if r.status_code >= 400:
        return {"ok": False, "code": "provider",
                "error": "创建任务被拒（HTTP %s）：%s" % (r.status_code, (r.text or "")[:180])}
    try:
        j = r.json()
    except Exception:  # noqa: BLE001
        return {"ok": False, "code": "server", "error": "创建任务的返回不是 JSON",
                "raw": r.text[:4000]}
    task = j.get("task") or {}
    tid = task.get("id") or task.get("task_id") or j.get("task_id") or ""
    if not tid:
        return {"ok": False, "code": "server",
                "error": "创建任务没拿到 task_id：%s" % str(j)[:160]}

    q_url = root + "/v2/query/video_generation/" + str(tid)
    deadline = time.time() + 300
    while time.time() < deadline:
        time.sleep(5)
        try:
            qr = requests.get(q_url, headers={"Authorization": "Bearer " + key}, timeout=30)
            jj = qr.json()
        except Exception:  # noqa: BLE001
            continue
        t = jj.get("task") or jj
        st = str(t.get("status") or "").lower()
        if st in ("succeeded", "success"):
            url = (t.get("content") or {}).get("url") or ""
            if not url:
                return {"ok": False, "code": "server", "error": "任务成功但没返回视频地址"}
            try:
                v = requests.get(url, timeout=180)
                if v.status_code >= 400:
                    return {"ok": False, "code": "network", "error": "下载视频失败：HTTP %s" % v.status_code}
                return {"ok": True, "b64": base64.b64encode(v.content).decode(),
                        "bytes": len(v.content)}
            except Exception as exc:  # noqa: BLE001
                return {"ok": False, "code": "network", "error": "下载视频失败：%s" % str(exc)[:120]}
        if st in ("failed", "cancelled"):
            return {"ok": False, "code": "provider", "error": "视频任务失败：%s" % str(t)[:160]}
    return {"ok": False, "code": "timeout", "error": "视频生成超时（等了 5 分钟）"}


KLING_ERR = {
    1000: "鉴权失败：Key 无效",
    1001: "鉴权失败：Key 已停用或额度受限",
    1002: "鉴权失败：这把 Key 不是可灵 API Key（要控制台里 api-key-kling- 开头的那把）",
    1102: "账户余额不足",
    1202: "接口方法不对：创建任务必须用 POST",
    # 1201 在可灵里一个码两种意思：创建时=参数被拒、查询时=任务不存在，
    # 所以不硬映射，直接把官方 message 透出来（下面 fallback 就是干这个的）。
}


def _kling_video_task(key, base, entry, req):
    """可灵官方直连：POST /text-to-video/{model} → GET /v1/videos/text2video/{id}。

    2026-12-14 用真实 Key 实测过鉴权与路径：
    无效 Key 回 1002、有效但没余额回 1102，都是鉴权阶段之后才报的；
    所以端点、Header 形式（Bearer）已经确认。剩下 `settings` 的字段名按官方文档写，
    等账户充上值后第一次跑请留意是否要微调。
    """
    model = entry.get("id") or "kling-4.0"
    settings = {}
    res = str(req.get("resolution") or "").strip()
    if res:
        settings["resolution"] = res
    settings["duration"] = int(req.get("duration") or 5)
    ratio = str(req.get("ratio") or "").strip()
    if ratio:
        settings["aspect_ratio"] = ratio
    if req.get("audio") is not None:
        settings["audio"] = "on" if req.get("audio") else "off"

    body = {"prompt": str(req.get("prompt") or ""), "settings": settings}
    urls = [u for u in (req.get("images") or []) if isinstance(u, str) and u.startswith("data:image")]
    if urls:
        body["image"] = urls[0]      # 图生视频-基于首帧

    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
    try:
        r = requests.post(base + "/text-to-video/" + model, json=body, headers=headers, timeout=60)
    except Exception as exc:  # noqa: BLE001
        return {"ok": False, "code": "network", "error": "创建视频任务失败：%s" % str(exc)[:160]}
    try:
        j = r.json()
    except Exception:  # noqa: BLE001
        return {"ok": False, "code": "server", "error": "创建任务的返回不是 JSON（HTTP %s）" % r.status_code,
                "raw": r.text[:4000]}
    code = j.get("code")
    if code not in (0, "0", None):
        return {"ok": False, "code": "provider",
                "error": KLING_ERR.get(int(code) if str(code).isdigit() else 0,
                                       "可灵返回错误 %s：%s" % (code, j.get("message") or ""))}
    data = j.get("data") or {}
    tid = data.get("id") or data.get("task_id") or ""
    if not tid:
        return {"ok": False, "code": "server", "error": "创建任务没拿到任务 id：%s" % str(j)[:160]}

    q_url = base + "/v1/videos/text2video/" + str(tid)
    deadline = time.time() + 300
    while time.time() < deadline:
        time.sleep(5)
        try:
            qr = requests.get(q_url, headers={"Authorization": "Bearer " + key}, timeout=30)
            jj = qr.json()
        except Exception:  # noqa: BLE001
            continue
        c2 = jj.get("code")
        if c2 not in (0, "0", None):
            return {"ok": False, "code": "provider",
                    "error": KLING_ERR.get(int(c2) if str(c2).isdigit() else 0,
                                           "查询任务失败 %s：%s" % (c2, jj.get("message") or ""))}
        d = jj.get("data") or {}
        st = str(d.get("task_status") or "").lower()
        if st in ("succeed", "succeeded", "success"):
            vids = ((d.get("task_result") or {}).get("videos")) or []
            url = (vids[0].get("url") if vids else "") or ""
            if not url:
                return {"ok": False, "code": "server", "error": "任务成功但没返回视频地址"}
            try:
                v = requests.get(url, timeout=180)
                if v.status_code >= 400:
                    return {"ok": False, "code": "network", "error": "下载视频失败：HTTP %s" % v.status_code}
                return {"ok": True, "b64": base64.b64encode(v.content).decode(), "bytes": len(v.content)}
            except Exception as exc:  # noqa: BLE001
                return {"ok": False, "code": "network", "error": "下载视频失败：%s" % str(exc)[:120]}
        if st in ("failed", "fail"):
            msg = d.get("task_status_msg") or ""
            return {"ok": False, "code": "provider", "error": "视频任务失败：%s" % str(msg)[:160]}
    return {"ok": False, "code": "timeout", "error": "视频生成超时（等了 5 分钟）"}


def render_video(pid, key, entry, req):
    base = (provider_spec(pid) or {}).get("base", "")
    if pid == "seedream":
        return _ark_video_task(key, base, entry, req)
    if pid == "google":
        return _google_video_interaction(key, base, entry, req)
    if entry.get("protocol") == "dashscope":
        ws = _video_workspace(pid)
        return _dashscope_video_task(key, entry, req, ws)
    if entry.get("protocol") == "minimax":
        return _minimax_video_task(key, base, entry, req)
    if entry.get("protocol") == "kling":
        return _kling_video_task(key, base, entry, req)
    return {"ok": False, "code": "provider",
            "error": "这家还没有视频通道：%s" % pid}


def _video_workspace(pid):
    """业务空间 ID：优先环境变量 <PID>_WORKSPACE，
    其次找备注里带「空间 / workspace」的那把，最后退回第 2 把密钥。"""
    env = env_map()
    hit = (env.get("%s_WORKSPACE" % pid.upper()) or "").strip()
    if hit:
        return hit
    keys = load_keys(pid, env)
    for k in keys[1:]:
        label = str(k.get("label") or "").lower()
        if ("空间" in label) or ("workspace" in label) or label.strip() in ("ws", "id"):
            return str(k.get("key") or "").strip()
    if len(keys) >= 2:
        return str(keys[1].get("key") or "").strip()
    return ""


def pick_video_target(body, env=None):
    """视频用哪家：显式 provider > 带视频能力的默认分流 > 第一个配了 Key 的。"""
    env = env_map() if env is None else env
    want_pid = str(body.get("provider") or "").strip().lower()
    want_model = str(body.get("model") or "").strip()
    order = [want_pid] if want_pid else list(PROVIDER_ORDER)
    for pid in order:
        spec = provider_spec(pid)
        entries = _merged_provider_list(pid, "video")
        if not spec or not entries:
            continue
        keys = load_keys(pid, env)
        if not keys:
            continue
        hit = None
        for e in entries:
            if want_model and (e["key"] == want_model or e["id"] == want_model):
                hit = e
                break
        if not hit:
            hit = entries[0]
        return pid, keys[0]["key"], hit, None
    return "", "", {}, ("provider", "没有可用于视频的通道（需要 Google 或火山方舟的 Key）", 400)


def _google_image_size(res) -> str:
    """前端的分辨率数字 → Gemini 的 imageSize 档位（只认 1K/2K/4K 这种大写写法）。"""
    try:
        n = int(res or 0)
    except (TypeError, ValueError):
        n = 0
    if n >= 7000:
        return "8K"          # v3.9.0 · 目前只有 Nano Banana 3 走这一档
    if n >= 4000:
        return "4K"
    if n >= 1800:
        return "2K"
    return "1K"


def _extract_svg_markup(text: str) -> str:
    """从纯文本 / Markdown 代码块中稳健提取完整 <svg ...>...</svg> 源码。"""
    s = str(text or "").strip()
    if not s:
        return ""
    m = re.search(r"<svg\b[\s\S]*?</svg>", s, re.I)
    return m.group(0).strip() if m else ""


def _maybe_decode_svg_b64(data_str: str) -> str:
    """探测一段字符串/base64 是否实际是 SVG 源码（兼容带 charset 或上游错标为 image/png 的情况）。"""
    s = str(data_str or "").strip()
    if not s:
        return ""
    if "<svg" in s[:400].lower():
        return _extract_svg_markup(s) or s
    # base64 解码前段快速嗅探（<svg / <?xml / <!--）
    try:
        raw = base64.b64decode(s)
        head = raw[:512].lstrip()
        if head.startswith(b"<svg") or head.startswith(b"<?xml") or (b"<svg" in head.lower()):
            txt = raw.decode("utf-8", "ignore")
            return _extract_svg_markup(txt) or txt
    except Exception:
        pass
    return ""


def _fetch_google_uri_asset(uri: str, key: str):
    """当 Google 返回 fileUri 而不是 inlineData 时，服务端带密钥拉取回字节。"""
    if not uri or not str(uri).startswith("http"):
        return b"", ""
    try:
        r = requests.get(uri, headers={"x-goog-api-key": key}, timeout=(10, 60))
        if r.status_code < 400 and r.content:
            return r.content, str(r.headers.get("Content-Type") or "").split(";")[0].strip().lower()
    except Exception as exc:
        log("fetch google fileUri failed: %s" % exc)
    return b"", ""


def _render_google_interaction(base, key, entry, req, imgs, want_svg, want_mask,
                               want_up, want_alpha, ratio, img_cfg, tl):
    """Official v1beta /interactions fallback for Nano Banana 3 special tasks."""
    inputs = []
    if want_mask:
        inputs.append({
            "type": "image",
            "mime_type": _mime_of(imgs[0]),
            "data": _b64_of(imgs[0]),
            "annotations": [{"type": "image_metadata", "reference_type": "base_image"}],
        })
        inputs.append({
            "type": "image",
            "mime_type": "image/png",
            "data": _b64_of(req["mask"]),
            "annotations": [{"type": "image_metadata", "reference_type": "mask"}],
        })
        for u in imgs[1:]:
            inputs.append({"type": "image", "mime_type": _mime_of(u), "data": _b64_of(u)})
        inputs.append({"type": "text", "text": req.get("prompt") or "按蒙版区域重绘，区域外像素保持不变。"})
    elif want_up:
        for u in imgs[:14]:
            inputs.append({"type": "image", "mime_type": _mime_of(u), "data": _b64_of(u)})
    else:
        for u in (imgs[:1] if want_svg else imgs):
            inputs.append({"type": "image", "mime_type": _mime_of(u), "data": _b64_of(u)})
        prompt_txt = req.get("prompt") or ""
        if prompt_txt:
            inputs.append({"type": "text", "text": prompt_txt})

    body = {
        "model": entry["id"],
        "input": inputs,
        "response_modalities": ["image"] if want_up else ["text", "image"],
    }
    gen_cfg = {}
    if want_svg:
        gen_cfg["thinking_level"] = "high" if tl == "high" else "medium"
        gen_cfg["image_config"] = {"task": "svg_layering"}
    elif want_up:
        gen_cfg["image_config"] = {"task": "upscale"}
    elif entry.get("think") and tl in ("minimal", "low", "medium", "high"):
        gen_cfg["thinking_level"] = "minimal" if tl == "low" else tl
    if gen_cfg:
        body["generation_config"] = gen_cfg

    rf = {"type": "image"}
    if want_alpha:
        rf["background"] = "transparent"
        rf["mime_type"] = "image/png"
    elif want_mask or want_up or want_svg:
        rf["mime_type"] = "image/png"
    if img_cfg.get("imageSize"):
        rf["image_size"] = img_cfg["imageSize"]
    if (not want_up) and (not want_mask) and img_cfg.get("aspectRatio"):
        rf["aspect_ratio"] = img_cfg["aspectRatio"]
    body["response_format"] = rf

    url = base.rstrip("/") + "/interactions"
    try:
        r = requests.post(url, headers={"x-goog-api-key": key,
                                        "Content-Type": "application/json"},
                          data=json.dumps(body), timeout=(10, 400))
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": "Google Interactions 请求失败：%s" % exc}
    if r.status_code >= 400:
        code, message = classify(r.status_code, r.text)
        return {"ok": False, "code": code, "error": "Google Interactions 拒绝请求：" + message,
                "status": r.status_code, "raw": r.text[:4000]}
    try:
        data = r.json() or {}
    except ValueError:
        return {"ok": False, "code": "server", "error": "Google Interactions 返回的不是 JSON",
                "raw": r.text[:4000]}

    svg_text, preview, collected_layers, notes = "", None, [], []
    for step in data.get("steps") or []:
        if step.get("type") != "model_output":
            continue
        for c in step.get("content") or []:
            ctype = str(c.get("type") or "").lower()
            cmime = str(c.get("mime_type") or c.get("mimeType") or "").lower()
            cdata = c.get("data") or ""
            if ctype == "text" and c.get("text"):
                txt = str(c["text"])
                extracted = _extract_svg_markup(txt)
                if not svg_text and extracted:
                    svg_text = extracted
                else:
                    notes.append(txt)
                continue
            if ("svg" in cmime) or ctype == "svg":
                if not svg_text and cdata:
                    svg_text = _maybe_decode_svg_b64(cdata)
                continue
            if (ctype == "image" or cmime.startswith("image/")) and cdata:
                as_svg = _maybe_decode_svg_b64(cdata)
                if as_svg:
                    if not svg_text:
                        svg_text = as_svg
                    continue
                item = {"data": cdata, "mime": cmime or "image/png", "uri": ""}
                collected_layers.append(item)
                if preview is None:
                    preview = item
    if svg_text and not preview:
        preview = {"data": "", "mime": "image/svg+xml", "uri": ""}
    if not preview and not svg_text:
        return {"ok": False, "code": "server", "error": "Google Interactions 没有返回图片或 SVG"}

    b64_out = (preview.get("data") or "") if preview else ""
    mime = (preview.get("mime") or "image/png") if preview else "image/svg+xml"
    fmt = sniff_image_b64(b64_out, "png") if b64_out else "png"
    out = {
        "ok": True,
        "b64": b64_out,
        "format": fmt,
        "model": entry["id"],
        "usage": data.get("usage") or {},
        "sizeAsked": img_cfg.get("imageSize") or ratio,
        "note": " · ".join(notes)[:300],
        "alpha": want_alpha and entry.get("alpha") is True,
    }
    if svg_text:
        out["svg"] = svg_text
    if len(collected_layers) > 1:
        out["layers"] = collected_layers
    return out


def render_google(key, entry, req):
    """Google：generateContent + responseModalities=[TEXT, IMAGE]，参考图走 inline_data。"""
    if req.get("layers"):
        return split_google_layers(key, entry, req)
    base = provider_spec("google")["base"]

    # 三种特殊模式都按 entry 的能力位开关，且互相排斥（官方明确 SVG 不能与
    # 蒙版 / UPSCALE 混用）。优先级：蒙版 > SVG > 超分。
    want_svg  = bool(req.get("svg")) and bool(entry.get("svg"))
    want_mask = bool(req.get("mask")) and bool(entry.get("mask")) and not want_svg
    want_up   = bool(req.get("upscale")) and bool(entry.get("up")) and not want_svg and not want_mask
    want_alpha = str(req.get("background") or "").lower() in ("transparent",) and bool(entry.get("alpha"))

    imgs = [u for u in (req.get("images") or []) if _b64_of(u)]
    parts = []
    if want_mask:
        # 官方《使用二元蒙版编辑图片》的传法：底图标 referenceType=BASE_IMAGE、
        # 蒙图标 referenceType=MASK，蒙版必须与底图同尺寸、且是**无损 PNG**
        # （白 >127 可编辑、黑 ≤127 像素级保持）。
        # 以前我们是「多塞一张图 + 一句文字说明」，官方不认，等于蒙版根本没生效。
        if not imgs:
            return {"ok": False, "code": "image", "error": "蒙版编辑需要一张底图"}
        # 官方硬要求：蒙版宽高必须与（EXIF 校正后的）底图完全一致，否则会 400 或错位。
        # 这里先自己判一次，报错写清两边尺寸，比让上游回一句 INVALID_ARGUMENT 有用。
        try:
            bd = image_dimensions(base64.b64decode(_b64_of(imgs[0])))
            md = image_dimensions(base64.b64decode(_b64_of(req["mask"])))
            if bd and md and (bd[0] != md[0] or bd[1] != md[1]):
                return {"ok": False, "code": "image",
                        "error": "蒙版尺寸要和底图完全一致：底图 %d×%d，蒙版 %d×%d"
                                 % (bd[0], bd[1], md[0], md[1])}
        except Exception:
            pass
        parts.append({"inlineData": {"mimeType": _mime_of(imgs[0]), "data": _b64_of(imgs[0])},
                      "imageMetadata": {"referenceType": "BASE_IMAGE"}})
        parts.append({"inlineData": {"mimeType": "image/png", "data": _b64_of(req["mask"])},
                      "imageMetadata": {"referenceType": "MASK"}})
        for u in imgs[1:]:
            parts.append({"inlineData": {"mimeType": _mime_of(u), "data": _b64_of(u)}})
        parts.append({"text": req.get("prompt") or "按蒙版区域重绘，区域外像素保持不变。"})
    elif want_up:
        # 官方直接超分：task=UPSCALE，1–14 张，**只放大不重画**，不需要提示词
        if not imgs:
            return {"ok": False, "code": "image", "error": "直接超分需要至少一张图"}
        for u in imgs[:14]:
            parts.append({"inlineData": {"mimeType": _mime_of(u), "data": _b64_of(u)}})
    else:
        parts.append({"text": req.get("prompt") or ""})
        # 官方 SVG_LAYERING 是「一张位图 → 一份分层矢量」（I2SVG），
        # 多张参考图不在这个任务的支持范围内，只取第一张。
        for u in (imgs[:1] if want_svg else imgs):
            parts.append({"inline_data": {"mime_type": _mime_of(u), "data": _b64_of(u)}})

    payload = {"contents": [{"role": "user", "parts": parts}]}
    gc = {"responseModalities": ["TEXT", "IMAGE"]}
    ratio = req.get("ratio") or "auto"
    img_cfg = {}
    # 官方最佳实践：小幅就地编辑（蒙版）**不要**设 aspectRatio / imageSize，
    # 让它跟着底图原尺寸走；直接超分同理（比例由输入图决定）。
    if (not want_mask) and (not want_up) and ratio and ratio != "auto" \
            and ratio in (entry.get("ratios") or []):
        img_cfg["aspectRatio"] = ratio
    # 3.x 才认 imageSize，而且只认大写 K（"2K" 行，"2k" 直接被拒）；
    # 只能出 1K 的 Lite 不传，让服务端用默认值，免得白报一次参数错。
    try:
        _res_in = int(req.get("res") or 0)
    except (TypeError, ValueError):
        _res_in = 0
    # res<=0 语义是「原图 / 不指定档位」：不发 imageSize，让模型按输入图尺寸走。
    if int(entry.get("max_side") or 0) > 1024 and not want_mask \
            and _res_in > 0 and not req.get("res_auto"):
        size = _google_image_size(_res_in)
        # 官方硬限制：分层 SVG 只接受 1K/2K（要 4K/8K 只会把扁平预览图放大，
        # 图层本身还是 2K）；直接超分最低 2K（没有 1K 这一档）。
        if want_svg and size not in ("1K", "2K"):
            size = "2K"
        if want_up and size == "1K":
            size = "2K"
        img_cfg["imageSize"] = size
    # 只给 imageSize、不给 aspectRatio 是非法组合（上游会回 400「尺寸不合法」）。
    # 用户选「自动」且有底图时，按底图真实比例取最接近的官方档位；
    # 纯文生图没有底图可依，交给模型自己从提示词判断（保持原行为）。
    if "imageSize" in img_cfg and "aspectRatio" not in img_cfg and imgs:
        try:
            bd = image_dimensions(base64.b64decode(_b64_of(imgs[0])))
        except Exception:
            bd = None
        if bd:
            got = _nearest_ratio(bd[0], bd[1], entry.get("ratios") or [])
            if got:
                img_cfg["aspectRatio"] = got
    if want_alpha:
        # 官方：background=TRANSPARENT 必须配 png，配 image/jpeg 直接 400
        img_cfg["background"] = "TRANSPARENT"
        img_cfg["imageOutputOptions"] = {"mimeType": "image/png"}
    if want_svg:
        # task 必须在 imageConfig 里；官方 REST 枚举是大写 SVG_LAYERING，
        # 仅单轮 generateContent、客户端超时 ≥300s（我们 read 超时 400s）
        img_cfg["task"] = "SVG_LAYERING"
    elif want_up:
        img_cfg["task"] = "UPSCALE"
    if img_cfg:
        gc["imageConfig"] = img_cfg

    # 「细节推理」开关。官方 thinkingLevel 是枚举（MINIMAL / MEDIUM / HIGH），
    # 官方硬要求：SVG_LAYERING 必须使用 MEDIUM 或 HIGH 思考档位，MINIMAL/省略会被 400 拒绝。
    tl = str(req.get("think") or "").lower()
    if want_svg and entry.get("think"):
        pick = "HIGH" if tl == "high" else "MEDIUM"
        gc["thinkingConfig"] = {"thinkingLevel": pick}
    elif entry.get("think") and tl in ("high", "minimal", "low", "medium"):
        levels = entry.get("think_levels") or []
        if levels:
            if tl in ("minimal", "low"):
                pick = "MINIMAL" if "MINIMAL" in levels else levels[0]
            elif tl == "high":
                pick = "HIGH" if "HIGH" in levels else levels[-1]
            else:
                pick = "MEDIUM" if "MEDIUM" in levels else levels[0]
            gc["thinkingConfig"] = {"thinkingLevel": pick}
        else:
            gc["thinkingConfig"] = {"thinkingLevel": "high" if tl == "high" else "minimal"}

    payload["generationConfig"] = gc

    url = "%s/models/%s:generateContent" % (base, entry["id"])
    # connect 10s / read 300s：网络不通时十秒就能报错，不用挂五分钟
    def _post(p):
        return requests.post(url, headers={"x-goog-api-key": key,
                                           "Content-Type": "application/json"},
                             data=json.dumps(p), timeout=(10, 400))

    resp = _post(payload)
    # Nano Banana 3 的 5 项新字段（SVG_LAYERING / UPSCALE / TRANSPARENT / MASK / 8K）
    # 在官方 v1beta 上走 /v1beta/interactions；若 generateContent 返回 400/404，自动回退一次。
    is_nb3_v1beta = (entry.get("id") == "gemini-nano-banana-3") and (
        want_svg or want_up or want_alpha or want_mask or img_cfg.get("imageSize") == "8K"
    )
    if resp.status_code in (400, 404) and is_nb3_v1beta:
        ia_out = _render_google_interaction(
            base, key, entry, req, imgs, want_svg, want_mask,
            want_up, want_alpha, ratio, img_cfg, tl
        )
        if ia_out.get("ok"):
            return ia_out
    note8k = ""
    # 8K 是「放大档」，有的账号/渠道还没开；被拒就退 4K 重试一次，
    # 而不是把一次参数错直接甩给用户（图还是能出的，只是小一档）。
    if resp.status_code >= 400 and img_cfg.get("imageSize") == "8K":
        payload2 = json.loads(json.dumps(payload))
        payload2["generationConfig"]["imageConfig"]["imageSize"] = "4K"
        retry = _post(payload2)
        if retry.status_code < 400:
            resp = retry
            note8k = "该模型这次不接受 8K，已按 4K 出图"
    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        if code in ("unknown", "bad_request"):
            message = "Google 拒绝请求：" + message
        return {"ok": False, "code": code, "error": message, "status": resp.status_code,
                "raw": resp.text[:4000]}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}

    imgs = _google_images(data)
    svg_text, preview = "", None
    for it in imgs:
        it_mime = str(it.get("mime") or "").lower()
        it_data = it.get("data") or ""
        if not it_data and it.get("uri"):
            raw_uri, uri_mime = _fetch_google_uri_asset(it["uri"], key)
            if raw_uri:
                it_data = base64.b64encode(raw_uri).decode("ascii")
                it["data"] = it_data
                if uri_mime:
                    it_mime = uri_mime
                    it["mime"] = uri_mime
        # 兼容 image/svg+xml、带 charset、或上游错标为 image/png 实际是 SVG 字节的所有变体
        if ("svg" in it_mime) or (it_data and _maybe_decode_svg_b64(it_data)):
            decoded_svg = _maybe_decode_svg_b64(it_data)
            if decoded_svg and not svg_text:
                svg_text = decoded_svg
            continue
        if it_data and preview is None:
            preview = it
    _, note = _google_parts(data)
    # 若上游把分层 SVG 写在文本 part / markdown 代码块里，也要提取出来
    if not svg_text and note:
        extracted_note_svg = _extract_svg_markup(note)
        if extracted_note_svg:
            svg_text = extracted_note_svg
            note = re.sub(r"```(?:svg|xml)?[\s\S]*?```", "", note, flags=re.I).strip()
            note = re.sub(r"<svg\b[\s\S]*?</svg>", "", note, flags=re.I).strip()
    inline = preview
    if svg_text and not inline:
        # 只要拿到真 SVG 源码也算成功：b64 留空，前端自动用 rasterizeSvg 渲染清晰预览
        inline = {"data": "", "mime_type": "image/svg+xml"}
    if not inline and not svg_text:
        block = ""
        for cand in data.get("candidates") or []:
            block = str(cand.get("finishReason") or "")
        msg = "模型没有返回图片或 SVG"
        if block in ("SAFETY", "PROHIBITED_CONTENT"):
            msg = "被安全策略拦截（%s），换个说法或换张参考图再试" % block
        return {"ok": False, "code": "server", "error": msg}
    # 官方最佳实践：先确认 finishReason == STOP 再落盘；
    # 不是 STOP 一般是被截断或触发策略，仍然把图给用户，但在 note 里说明。
    fr = ""
    for cand in data.get("candidates") or []:
        fr = str(cand.get("finishReason") or fr)
    if fr and fr != "STOP" and fr not in ("", "None"):
        note = (note + " · " if note else "") + "上游结束原因 " + fr + "（不是正常结束，画面可能不完整）"

    b64 = inline.get("data") or ""
    # 最终二次校验：绝不把 SVG 字节或非法空头放进位图 b64
    if b64:
        misplaced_svg = _maybe_decode_svg_b64(b64)
        if misplaced_svg:
            if not svg_text:
                svg_text = misplaced_svg
            b64 = ""
    if not b64 and not svg_text:
        return {"ok": False, "code": "server", "error": "上游未返回有效图片或 SVG 内容"}
    mime = inline.get("mime_type") or inline.get("mimeType") or "image/png"
    fmt = sniff_image_b64(b64, "png") if b64 else "png"
    usage = data.get("usageMetadata") or {}
    out = {"ok": True, "b64": b64, "format": fmt, "model": entry["id"],
           # sizeAsked 之前塞的是 ratio（"16:9"），下游当尺寸字段用会误会；
           # 改成真实档位（1K/2K/4K/8K），没有就退回比例。
           "usage": usage, "sizeAsked": img_cfg.get("imageSize") or ratio, "note": note,
           "alpha": want_alpha and entry.get("alpha") is True}
    if svg_text:
        out["svg"] = svg_text                 # 分层 SVG 原文，前端另存一份
    # 只有普通多图响应才附带 layers；SVG 分层模式下的额外内联图是预览/拆层，
    # 不能伪装成「图层拆分结果」（否则上层会丢掉 svg 与 b64）。
    if len(imgs) > 1 and not want_svg:
        out["layers"] = [{"data": it["data"], "mime": it["mime"], "uri": it["uri"]}
                         for it in imgs if it["mime"] != "image/svg+xml"]
    if note8k:
        out["note"] = (note + " · " + note8k) if note else note8k
        out["sizeAsked"] = "4K"
    return out


def sniff_image_b64(b64: str, fallback: str = "png") -> str:
    """从 base64 头判断真实图片格式。

    方舟的 output_format 只对 5.0 系列生效、而且默认 jpeg；4.0 固定 jpeg。
    以前直接把前端选的 fmt 当成结果格式回抛，用户选 png 却拿到 jpeg 数据，
    存盘的扩展名就是错的。以数据本身为准最稳。
    """
    head = (b64 or "")[:12]
    if head.startswith("iVBORw0KG"):
        return "png"
    if head.startswith("/9j/"):
        return "jpeg"
    if head.startswith("UklGR"):
        return "webp"
    if head.startswith("R0lGOD"):
        return "gif"
    return fallback


def _seedream_tier(entry, res) -> str:
    """把前端的像素档位折成官方认的分辨率档位。

    官方档位不通用：5.0 只有 1K/1.5K/2K，4.0 只有 1K/2K/4K，
    传一个模型不支持的档位是直接 400 的，所以这里按 entry 的 size_tiers 挑最近的。
    """
    tiers = tuple(entry.get("size_tiers") or ("1K", "2K", "4K"))
    try:
        want = int(res or 0)
    except (TypeError, ValueError):
        want = 0
    if want <= 0:
        return "2K" if "2K" in tiers else tiers[0]
    best, gap = tiers[0], None
    for name in tiers:
        try:
            px = float(str(name).rstrip("K")) * 1024.0
        except ValueError:
            continue
        d = abs(px - want)
        if gap is None or d < gap:
            gap, best = d, name
    return best


def _seedream_size(entry, ratio, res) -> str:
    """按官方图片生成 API 的 size 规则算出尺寸字符串。

    官方卡的是「总像素区间 + 宽高比 [1/16,16]」，不是单边 1024–4096。
    以前按单边判断，21:9 在 2K 档算出 2048x878 会被误判成非法、退回档位 token，
    比例就丢了（模型会自己出 1:1，用户选 21:9 却拿到方图）。
    现在改成等比缩放到合法像素区间，比例始终保住。
    """
    lo = int(entry.get("pixel_min") or 921600)
    hi = int(entry.get("pixel_max") or 16777216)
    if not ratio or ratio == "auto":
        return _seedream_tier(entry, res)

    try:
        # res=0 是「原图」档：拿不到原图尺寸，统一按 2K 出，
        # 不能拿 max_side 当默认——4.0 的 max_side 是 4096，会把「原图」
        # 悄悄变成 4K，出图成本翻四倍。
        width, height = pixel_size(ratio, res or 2048)
    except (TypeError, ValueError):
        return _seedream_tier(entry, res)
    if width <= 0 or height <= 0:
        return _seedream_tier(entry, res)

    px = float(width) * float(height)
    if px < lo:
        k = math.sqrt(lo / px) * 1.005          # 多给 0.5%，8 对齐时不会掉回下限以下
        width = int(math.ceil(width * k / 8.0)) * 8
        height = int(math.ceil(height * k / 8.0)) * 8
    elif px > hi:
        k = math.sqrt(hi / px)
        width = int(math.floor(width * k / 8.0)) * 8
        height = int(math.floor(height * k / 8.0)) * 8

    if width <= 0 or height <= 0:
        return _seedream_tier(entry, res)
    if width / float(height) > 16.0 or height / float(width) > 16.0:
        return _seedream_tier(entry, res)
    if not (lo <= width * height <= hi):
        return _seedream_tier(entry, res)
    return "%dx%d" % (width, height)


_SEEDREAM_CHANNEL = {}      # (模型 key, 密钥尾号) -> 上次成功的 (base, model)，省掉反复试探


def _seedream_tag(entry, key: str = ""):
    """缓存要带上这把 key 的指纹。

    方舟两条入口互不通用：套餐 key 只能走 /api/plan/v3，按量 key 只能走 /api/v3。
    只按模型名缓存的话，用户换一把 key 后会先命中上一条 key 的通道 → 401 →
    白打一次请求才换到正确的通道。
    """
    return (entry.get("key") or entry["id"], (key or "")[-8:])


def _seedream_attempts(entry, key: str = ""):
    """返回要依次尝试的 (base, model) 列表。

    方舟的两个入口是互斥的：Agent Plan 用 /api/plan/v3，按量付费用 /api/v3，
    拿错 key 调另一条会直接 401（官方文档写明了这一点）。所以两边都得试，
    成功的组合缓存下来，后续请求直接命中，不再多打一次。

    套餐入口的模型名有三个版本（控制台 doubao-seedream-5-0-pro、
    套餐页 doubao-seedream-5.0-flash、官方 Model ID 带日期），官方文档确认
    「套餐入口同样接受带日期的 Model ID」，所以套餐通道先试官方 ID 最稳，
    再退回控制台写法。
    """
    spec = provider_spec("seedream")
    tag = _seedream_tag(entry, key)
    plan_base = (entry.get("plan_base") or "").rstrip("/")
    plan_id = entry.get("plan_id") or ""
    seq = []
    with _STATE_LOCK:
        cached = _SEEDREAM_CHANNEL.get(tag)
    if cached:
        seq.append(cached)
    if plan_base:
        seq.append((plan_base, entry["id"]))          # 套餐通道 + 官方 Model ID
        if plan_id and plan_id != entry["id"]:
            seq.append((plan_base, plan_id))          # 套餐通道 + 控制台写法
    seq.append(((entry.get("base") or spec["base"]).rstrip("/"), entry["id"]))
    # v3.10 · 另一套网关也排上：套餐 key 走 /api/plan/v3，标准 key 走 /api/v3，
    # 两条都试一次，成功的组合会被缓存，后续不再多打。
    alt = spec.get("base_alt")
    if alt:
        seq.append((alt.rstrip("/"), entry["id"]))

    seen, out = set(), []
    for base, model in seq:
        if (base, model) in seen:
            continue
        seen.add((base, model))
        out.append((base, model))
    return out


def _seedream_retryable(status: int, body: str) -> bool:
    """这个失败要不要换通道再试？

    401 必须重试：plan 入口和按量入口的 key 互不通用，官方写明用错入口就是 401。
    以前没把 401 算进来，用普通按量 key 的用户选 5.0 会先撞 plan 入口的 401，
    然后直接失败——等于 5.0 对按量用户完全不可用。
    其余只认「模型/接口不存在、没权限」这一类，别把真正的参数错误也重试掉。
    """
    if status == 401:
        return True
    if status not in (400, 403, 404):
        return False
    low = (body or "").lower()
    keys = ("model", "invalidendpoint", "not found", "notfound", "invalid endpoint",
            "does not exist", "unsupported", "no permission", "permission")
    return any(k in low for k in keys)


# v3.9.6 · 查实结论（官方 python-genai v3.8.0 types + Cloud 文档）：
# ImageConfig.task 只有两个合法值 —— "UPSCALE" 和 "SVG_LAYERING"。
# **图层拆分没有 task 参数**，它是「用提示词点名 3–6 个图层」触发的，
# 返回 3–6 张全画布 RGBA 图（第 1 张是补全过遮挡的背景，其余是透明前景）。
# 所以这里不再编造任何 task 值；之前那个占位常量已删。
GOOGLE_LAYER_PROMPT = (
    "将本图拆为 {n} 个全画布独立图层：第 1 层是完整背景，移除全部前景物体并补全被遮挡的区域；"
    "其余每层只保留一个主要物体或一组文字，带透明通道；"
    "所有图层的画布尺寸与坐标与原图完全一致，按顺序叠加可以还原原图。"
)


def split_google_layers(key, entry, req):
    """Nano Banana 3 · 图层拆分骨架（1 张底图 + N 张透明 PNG）。

    返回结构与 `split_seedream_layers()` **完全对齐**（b64 / z_index / name /
    description / bounding_box / width / height / text_recognition），
    所以前端「导出 → 当前图 · 拆分图层 ZIP」那条链路一个字都不用改。

    触发方式是**提示词**（官方没有对应 task 值），不是参数。想让这个入口下线，
    把 entry 里的 "layers" 标记去掉即可，前端会自然回落到「只有 Seedream 能用」。
    """
    if not entry.get("layers"):
        return {"ok": False, "code": "model", "error": "当前模型不支持图层拆分"}
    images = req.get("images") or []
    if len(images) != 1:
        return {"ok": False, "code": "image", "error": "图层拆分只接收 1 张原图"}

    try:
        want_n = int(req.get("layer_max") or 0)
    except (TypeError, ValueError):
        want_n = 0
    # 官方能力是 3–6 层；前端传 30 是 Seedream 的口径，这里按 6 收口
    want_n = max(3, min(6, want_n or 6))
    base_prompt = str(req.get("prompt") or "").strip()
    parts = [{"text": (base_prompt + "\n\n" if base_prompt else "") +
                      GOOGLE_LAYER_PROMPT.format(n=want_n)}]
    data0 = _b64_of(images[0])
    if not data0:
        return {"ok": False, "code": "image", "error": "原图读取失败"}
    parts.append({"inline_data": {"mime_type": _mime_of(images[0]), "data": data0}})

    # 注意：这里**不能**塞 task —— 图层拆分靠提示词，塞 task 会被判非法参数
    img_cfg = {}
    ratio = str(req.get("ratio") or "auto")
    if ratio and ratio != "auto" and ratio in (entry.get("ratios") or []):
        img_cfg["aspectRatio"] = ratio
    # 官方《生成透明图片和图层》：光栅图层分解用 2K + HIGH 思考，图层对齐最稳；
    # 且**不能**把 background 设成 TRANSPARENT，否则第 0 张底图也会变透明。
    img_cfg["imageSize"] = "2K"
    img_cfg["imageOutputOptions"] = {"mimeType": "image/png"}

    payload = {"contents": [{"role": "user", "parts": parts}],
               "generationConfig": {"responseModalities": ["IMAGE"],
                                    "thinkingConfig": {"thinkingLevel": "HIGH"},
                                    "imageConfig": img_cfg}}
    url = "%s/models/%s:generateContent" % (provider_spec("google")["base"], entry["id"])
    try:
        resp = requests.post(url, headers={"x-goog-api-key": key,
                                           "Content-Type": "application/json"},
                             data=json.dumps(payload), timeout=(10, 400))
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": "请求发不出去：%s" % exc}
    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        return {"ok": False, "code": code,
                "error": "Google 拒绝图层拆分：%s" % message,
                "status": resp.status_code, "raw": resp.text[:4000]}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}

    imgs = [it for it in _google_images(data) if it["mime"] != "image/svg+xml"]
    if len(imgs) < 2:
        return {"ok": False, "code": "server",
                "error": "只回了 %d 张图（分层至少要 2 张）。"
                         "提示词里要明确说「拆为 N 个图层、每层内容、坐标一致」；"
                         "若仍是一张，说明该账号/该地区还没开放分层。" % len(imgs)}
    layers = []
    for i, it in enumerate(imgs):
        # Google 不返回 z_index / 名称 / 包围盒：第 0 张按底图，其余按顺序编号。
        # 前端已经支持 name 为空时自己兜底，这里给一个可读的默认值。
        layers.append({
            "b64": it["data"], "z_index": i,
            "name": "底图" if i == 0 else "图层 %d" % i,
            "description": "", "bounding_box": {},
            "width": None, "height": None, "text_recognition": None,
        })
    return {"ok": True, "layers": layers, "model": entry["id"],
            "usage": data.get("usageMetadata") or {},
            # 计费提醒：图层分解按「拆出的张数」计费，拆 6 层 = 6 张图的钱
            "note": "Google 版不含包围盒；按拆出张数计费（%d 层 = %d 张）" % (len(layers), len(layers))}


def split_seedream_layers(key, entry, req):
    """v3.7.9 · 官方图层拆分：1 张底图 + 最多 99 张带 alpha 的透明 PNG 图层。

    layer_decomposition=true 时 image 必须恰好 1 张，size 只认 1K/1.5K/2K/auto。
    响应 data[] 中 z_index=0 是底图，其余每层带 name / description / bounding_box
    （absolute 与 normalized 两套坐标），前端按 z_index 叠放即可还原画面。
    Seedream 5.5 额外支持 layer_decomposition_options.max_images（2–100，默认 30）
    与 text_recognition（文字图层的富文本 OCR）。
    """
    mid = str(entry.get("id") or "")
    is55 = "seedream-5-5" in mid
    is50 = "seedream-5-0-" in mid and ("pro" in mid or "flash" in mid)
    if not (is50 or is55):
        return {"ok": False, "code": "model",
                "error": "图层拆分只支持 Seedream 5.5 / 5.0 pro / flash（当前 %s）" % (mid or "未知模型")}
    images = req.get("images") or []
    if len(images) != 1:
        return {"ok": False, "code": "image", "error": "图层拆分只接收 1 张原图"}
    # 图层拆分场景 size 只认档位 token（1K/1.5K/2K/auto），不接受宽x高
    try:
        want_res = int(req.get("res") or 0)
    except (TypeError, ValueError):
        want_res = 0
    payload = {
        "model": mid,
        "image": images[0],
        # 官方说 prompt 可选，但 OpenAI SDK 形态要求有；不写会 400
        "prompt": str(req.get("prompt") or "拆分画面里的主要视觉元素"),
        "size": _seedream_tier(entry, want_res) if want_res > 0 else "auto",
        "layer_decomposition": True,
        "output_format": "png",       # 只影响底图，图层一律透明 PNG
        "response_format": "b64_json",
        "watermark": False,
    }
    if is55:
        opts = {}
        try:
            cap = int(req.get("layer_max") or 0)
        except (TypeError, ValueError):
            cap = 0
        if cap:
            opts["max_images"] = max(2, min(100, cap))
        if req.get("layer_ocr"):
            opts["text_recognition"] = True
        if opts:
            payload["layer_decomposition_options"] = opts
    last = None
    for base, model in _seedream_attempts(entry, key):
        payload["model"] = model
        try:
            resp = requests.post(base + "/images/generations",
                                 headers={"Authorization": "Bearer " + key,
                                          "Content-Type": "application/json"},
                                 data=json.dumps(payload), timeout=(10, 600))
        except requests.RequestException as exc:
            last = {"ok": False, "code": "network", "error": "连不上 Seedream：%s" % exc}
            continue
        if resp.status_code >= 400:
            code, message = classify(resp.status_code, resp.text)
            last = {"ok": False, "code": code, "error": message,
                    "status": resp.status_code, "raw": resp.text[:4000]}
            if resp.status_code == 401 or _seedream_retryable(resp.status_code, resp.text):
                log("layer split channel %s / %s not accepted (%s), trying next"
                    % (base, model, resp.status_code))
                continue
            return last
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}
        layers = []
        for i, it in enumerate(data.get("data") or []):
            if not isinstance(it, dict):
                continue
            b64 = str(it.get("b64_json") or "")
            if not b64 and it.get("url"):
                try:
                    blob = requests.get(it["url"], timeout=180)
                    if blob.status_code == 200:
                        b64 = base64.b64encode(blob.content).decode("ascii")
                except requests.RequestException as exc:
                    log("layer split fetch url failed: %s" % exc)
            if b64.startswith("data:") and "," in b64:
                b64 = b64.split(",", 1)[1]
            if not b64:
                continue
            try:
                z = int(it.get("z_index") if it.get("z_index") is not None else i)
            except (TypeError, ValueError):
                z = i
            layers.append({
                "b64": b64, "z_index": z,
                "name": str(it.get("name") or ("底图" if z == 0 else "图层 %d" % z)),
                "description": str(it.get("description") or ""),
                "bounding_box": it.get("bounding_box") or {},
                "width": it.get("width"), "height": it.get("height"),
                # v3.7.9 · 5.5 文字图层的富文本 OCR（文字、逐行坐标、近似样式）
                "text_recognition": it.get("text_recognition") or None,
            })
        if not layers:
            err = data.get("error")
            msg = err.get("message") if isinstance(err, dict) else ""
            return {"ok": False, "code": "server",
                    "error": str(msg or "图层拆分没有返回图片数据")}
        layers.sort(key=lambda L: L["z_index"])
        with _STATE_LOCK:
            _SEEDREAM_CHANNEL[_seedream_tag(entry, key)] = (base, model)
        return {"ok": True, "layers": layers, "model": entry["id"],
                "usage": data.get("usage") or {},
                "channel": ("plan" if "/plan/" in base else "pay")}
    return last or {"ok": False, "code": "server", "error": "图层拆分请求未发出"}


def render_seedream(key, entry, req):
    """Seedream / 火山方舟：OpenAI 风格的 /images/generations，
    参考图放在 image 字段（单张传字符串，多张传数组，data URL 直接可用）。"""
    if req.get("layers"):
        return split_seedream_layers(key, entry, req)
    want_fmt = req.get("fmt") or "png"
    payload = {
        "model": entry["id"],           # 进循环后按通道改写
        "prompt": req["prompt"],
        "size": _seedream_size(entry, req["ratio"], req["res"]),
        "response_format": "b64_json",
        "watermark": False,
    }
    # output_format 只有 5.0 / 5.5 系列认，而且是「png / jpeg」二选一、默认 jpeg。
    # 不显式下发的话，用户选 png 也会拿到 jpeg。4.0 不认这个字段，传了反而可能 400。
    if entry.get("out_fmt"):
        payload["output_format"] = "png" if want_fmt == "png" else "jpeg"
    # v3.7.9 · Seedream 5.5 原生 RGBA：background=transparent 必须配 png，
    # 5.0 pro / flash 只支持「1 张带透明通道的 PNG 图生图」，认这个字段会 400，
    # 所以只给显式标了 rgba 的模型下发。
    bg = str(req.get("background") or "").strip().lower()
    if bg in ("transparent", "opaque") and entry.get("rgba"):
        payload["background"] = bg
        if bg == "transparent":
            payload["output_format"] = "png"
            if want_fmt != "png":
                log("seedream transparent background forces png output")
    images = req["images"]
    if images:
        if int(entry.get("max_refs") or 0) <= 0:
            return {"ok": False, "code": "model",
                    "error": "%s 只支持文生图，换 Seedream 4.0 / 5.0 才能吃参考图" % entry["label"]}
        payload["image"] = images[0] if len(images) == 1 else images

    attempts = _seedream_attempts(entry, key)
    last = None
    dead_base = None            # 已经确认这把 key 进不去的入口，整条跳过
    for idx, (base, model) in enumerate(attempts):
        if base == dead_base:
            continue
        payload["model"] = model
        try:
            resp = requests.post(base + "/images/generations",
                                 headers={"Authorization": "Bearer " + key,
                                          "Content-Type": "application/json"},
                                 data=json.dumps(payload), timeout=(10, 300))
        except requests.RequestException as exc:
            last = {"ok": False, "code": "network", "error": "连不上 Seedream：%s" % exc}
            if idx + 1 < len(attempts):
                log("seedream %s failed (%s), trying next channel", base, exc.__class__.__name__)
                continue
            return last

        if resp.status_code >= 400:
            code, message = classify(resp.status_code, resp.text)
            if code in ("unknown", "bad_request"):
                message = "Seedream 拒绝请求：" + message
            last = {"ok": False, "code": code, "error": message,
                    "status": resp.status_code, "raw": resp.text[:4000]}
            if resp.status_code == 401 and idx + 1 < len(attempts):
                # 401 是「这条入口不认这把 key」，同一入口换个模型名也没用，
                # 整条跳过，直接去另一条入口，省掉一次白跑。
                dead_base = base
                log("seedream channel %s rejected the key (401), skipping it" % base)
                continue
            if idx + 1 < len(attempts) and _seedream_retryable(resp.status_code, resp.text):
                log("seedream channel %s / %s not accepted (%s), trying next"
                    % (base, model, resp.status_code))
                continue
            return last

        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}

        item = (data.get("data") or [{}])
        item = item[0] if item else {}
        b64 = (item or {}).get("b64_json") or ""
        if not b64 and (item or {}).get("url"):
            try:
                blob = requests.get(item["url"], timeout=120)
                if blob.status_code == 200:
                    b64 = base64.b64encode(blob.content).decode("ascii")
            except requests.RequestException as exc:
                log("seedream fetch url failed: %s" % exc)
        if b64.startswith("data:") and "," in b64:
            b64 = b64.split(",", 1)[1]
        if not b64:
            err = data.get("error")
            msg = err.get("message") if isinstance(err, dict) else ""
            return {"ok": False, "code": "server", "error": str(msg or "接口没有返回图片数据")}
        with _STATE_LOCK:
            _SEEDREAM_CHANNEL[_seedream_tag(entry, key)] = (base, model)
        # 方舟会在 data[0].size 里回真实像素（模型可能对对齐做了微调），比请求值准
        got = str((item or {}).get("size") or "")
        return {"ok": True, "b64": b64,
                "format": sniff_image_b64(b64, payload.get("output_format") or "jpeg"),
                "model": entry["id"], "usage": data.get("usage") or {},
                "sizeAsked": got if "x" in got else payload["size"],
                "channel": ("plan" if "/plan/" in base else "pay")}
    return last or {"ok": False, "code": "server", "error": "Seedream 请求未发出"}


def _qwen_size(ratio: str, res) -> str:
    """DashScope 的尺寸写法是「宽*高」（星号）。

    3.0 的总像素上限是 2048×2048（v1 是 1440），单边也跟着放宽到 2048。
    比例选「自动」时返回空串，交给上游按提示词自己推荐 —— 3.0 文档明确支持，
    硬塞一个 1328×1328 反而会把竖图裁成方图。
    """
    if not ratio or ratio == "auto":
        return ""
    width, height = pixel_size(ratio, res or 1024)
    k = min(1.0, 2048.0 / max(width, height))
    width = max(512, int(width * k)) // 2 * 2
    height = max(512, int(height * k)) // 2 * 2
    return "%d*%d" % (width, height)


def render_qwen(key, entry, req):
    """Qwen-Image：文生图走 OpenAI 兼容模式，指令编辑走原生 multimodal-generation。"""
    spec = provider_spec("qwen")
    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
    images = req["images"]
    if images:
        if int(entry.get("max_refs") or 0) <= 0:
            return {"ok": False, "code": "model",
                    "error": "%s 只支持文生图，不接受参考图；换 Qwen-Image 3.0 系列" % entry["label"]}
        url = spec["base_native"] + "/services/aigc/multimodal-generation/generation"
        content = [{"image": u} for u in images]
        content.append({"text": req["prompt"]})
        payload = {
            "model": entry["id"],
            "input": {"messages": [{"role": "user", "content": content}]},
            "parameters": {"negative_prompt": "", "watermark": False, "prompt_extend": False},
        }
        size_asked = "auto"
    else:
        url = spec["base"] + "/images/generations"
        size_asked = _qwen_size(req["ratio"], req["res"])
        payload = {"model": entry["id"], "prompt": req["prompt"], "n": 1,
                   "response_format": "b64_json"}
        # 3.0 支持「不指定 size 由模型推荐」，空串不能原样发出去
        if size_asked:
            payload["size"] = size_asked
        else:
            size_asked = "auto"
    resp = requests.post(url, headers=headers, data=json.dumps(payload), timeout=300)
    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        if code in ("unknown", "bad_request"):
            message = "Qwen 拒绝请求：" + message
        return {"ok": False, "code": code, "error": message, "status": resp.status_code,
                "raw": resp.text[:4000]}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}

    b64, remote = "", ""
    item = (data.get("data") or [{}])
    item = item[0] if item else {}
    b64 = (item or {}).get("b64_json") or ""
    if not b64:
        remote = (item or {}).get("url") or ""
    if not b64 and not remote:
        output = data.get("output") or {}
        for choice in output.get("choices") or []:
            for part in ((choice.get("message") or {}).get("content") or []):
                if part.get("image"):
                    remote = part["image"]
                    break
            if remote:
                break
        if not remote:
            for row in output.get("results") or []:
                if row.get("url"):
                    remote = row["url"]
                    break
    if not b64 and remote:
        try:
            blob = requests.get(remote, timeout=120)
            if blob.status_code == 200:
                b64 = base64.b64encode(blob.content).decode("ascii")
        except requests.RequestException as exc:
            log("qwen fetch url failed: %s" % exc)
    if not b64:
        err = data.get("error") or data.get("message")
        msg = err.get("message") if isinstance(err, dict) else (err or "")
        return {"ok": False, "code": "server", "error": str(msg or "接口没有返回图片数据")}
    if b64.startswith("data:") and "," in b64:
        b64 = b64.split(",", 1)[1]
    return {"ok": True, "b64": b64, "format": req["fmt"], "model": entry["id"],
            "usage": data.get("usage") or {}, "sizeAsked": size_asked}


# --------------------------------------------------------------------------
# MiniMax H3-Image（v3.7.2）
# --------------------------------------------------------------------------
# 两套接口要分开打：没有参考图 → images/generations；有参考图 → images/edits。
# size 用 "宽x高" 明确像素（65.5 万–2000 万，宽高比 1:3–3:1），
# 不传 aspect_ratio / area —— 官方说两种形式混着传直接 400。
MINIMAX_PIXEL_MIN = 655360
MINIMAX_PIXEL_MAX = 20000000


def _minimax_size(ratio, res) -> str:
    """给 H3-Image 算一个合法的 "宽x高"；auto 按 res 出正方形。"""
    r = str(ratio or "").strip()
    try:
        long_side = int(res or 0)
    except (TypeError, ValueError):
        long_side = 0
    if not long_side:
        long_side = 2048
    if not r or r == "auto":
        side = max(1024, min(4096, long_side))
        return "%dx%d" % (side, side)
    w, h = pixel_size(r, long_side)
    # pixel_size 已保证单边 512–4096、比例 ≤3:1，这里只补「总像素」这一条，
    # 少了它会吃 400（上下限都是官方写死的）。
    total = float(w) * float(h)
    if total < MINIMAX_PIXEL_MIN:
        k = (MINIMAX_PIXEL_MIN / total) ** 0.5
        w = min(4096, int(w * k + 0.5) // 8 * 8)
        h = min(4096, int(h * k + 0.5) // 8 * 8)
        # 取整到 8 的倍数会掉回下限以下，往上补到过线为止（比例几乎不变）
        while w * h < MINIMAX_PIXEL_MIN and (w < 4096 or h < 4096):
            w = min(4096, w + 8)
            h = min(4096, h + 8)
    elif total > MINIMAX_PIXEL_MAX:
        k = (MINIMAX_PIXEL_MAX / total) ** 0.5
        w = max(512, int(w * k) // 8 * 8)
        h = max(512, int(h * k) // 8 * 8)
    return "%dx%d" % (w, h)


def render_minimax(key, entry, req):
    """MiniMax H3-Image：文生图 / 多图参考 / 指令编辑。

    三个容易踩的点写死在这儿：
    ① 有参考图必须换 images/edits 端点，不能拿 generations 硬塞；
    ② size 与 aspect_ratio 不能同时传（400），这里一律给像素；
    ③ HTTP 200 不代表全成功 —— 部分图会被内容安全拦掉，得逐条看 data[].error。
    """
    spec = provider_spec("minimax")
    images = [u for u in (req.get("images") or []) if u]
    editing = bool(images)
    url = spec["base"] + ("/images/edits" if editing else "/images/generations")
    payload = {
        "model": entry["id"],
        "prompt": str(req.get("prompt") or ""),
        "size": _minimax_size(req.get("ratio"), req.get("res")),
        "n": 1,
        "response_format": "b64_json",
        "output_format": "png",
    }
    if editing:
        cap = int(entry.get("max_refs") or 0)
        if cap <= 0:
            return {"ok": False, "code": "model",
                    "error": "%s 只支持文生图，不接受参考图" % entry["label"]}
        payload["images"] = [{"image_url": u} for u in images[:cap]]
    try:
        resp = requests.post(url,
                             headers={"Authorization": "Bearer " + key,
                                      "Content-Type": "application/json"},
                             data=json.dumps(payload), timeout=300)
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": "请求 MiniMax 失败：%s" % exc}
    if resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text)
        return {"ok": False, "code": code, "error": "MiniMax 拒绝请求：" + message,
                "status": resp.status_code, "raw": resp.text[:4000]}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON",
                "raw": resp.text[:4000]}

    b64, remote, first_err = "", "", ""
    for item in (data.get("data") or []):
        if not isinstance(item, dict):
            continue
        if item.get("b64_json") and not b64:
            b64 = item["b64_json"]
        if item.get("url") and not remote:
            remote = item["url"]
        err = item.get("error")
        if err and not first_err:
            first_err = (err.get("message") if isinstance(err, dict) else str(err)) or "出图失败"
    if not b64 and remote:
        try:
            blob = requests.get(remote, timeout=120)
            if blob.status_code == 200:
                b64 = base64.b64encode(blob.content).decode("ascii")
        except requests.RequestException as exc:
            log("minimax fetch url failed: %s" % exc)
    if not b64:
        msg = first_err or "接口没有返回图片数据"
        return {"ok": False, "code": ("content" if first_err else "server"),
                "error": "MiniMax：" + msg, "raw": resp.text[:4000]}
    if b64.startswith("data:") and "," in b64:
        b64 = b64.split(",", 1)[1]
    return {"ok": True, "b64": b64, "format": sniff_image_b64(b64, "png"),
            "model": entry["id"], "usage": data.get("usage") or {},
            "sizeAsked": payload["size"],
            "channel": ("edit" if editing else "gen")}


# --------------------------------------------------------------------------
# 用量与成本（v3.8.15）
# --------------------------------------------------------------------------
# 目的不是做财务系统，而是让用户点开「记录」能看到「这一张大概花了多少 / 用了多少 token」。
# 上游返回的用量字段各家都不一样，这里统一归一；拿不到就老实标 None，
# 前端显示「—」，绝不用 0 冒充「免费」。
#
# 图像按「张 × 档位」计价（Gemini 官方定价页），文本按 token 计价。
# 价格是 2026-11-30 的牌价，只做到「数量级正确」，界面上一律带「估算」二字。
GOOGLE_IMAGE_PRICE = {
    "gemini-nano-banana-2.1": {"1K": 0.0336, "2K": 0.0672, "4K": 0.1134},
    "gemini-3.1-flash-image": {"1K": 0.067, "2K": 0.101, "4K": 0.151},
    # 官方 AI Studio 价目页（2026-12）：图像输出 $30/百万 token
    #   1K 1120 tok=$0.0336 · 2K 1680=$0.0504 · 4K 3780=$0.113 · 8K 11340=$0.3402
    "gemini-nano-banana-3": {"1K": 0.0336, "2K": 0.0504, "4K": 0.113, "8K": 0.3402},
    "gemini-3-pro-image": {"1K": 0.134, "2K": 0.134, "4K": 0.24},
    "gemini-3.1-flash-lite-image": {"1K": 0.02},
}
TEXT_TOKEN_PRICE = {          # (输入, 输出) 美元 / 百万 token
    "gemini-4-hydrogen": (1.5, 7.5),
    "gemini-4-neon": (3.0, 15.0),
    "gemini-4-argon": (2.0, 10.0),
    "gemini-4-carbon": (2.0, 10.0),
    "gemini-3.8-flash": (0.3, 1.2),
    "gpt-6.2-sol": (2.0, 10.0),
    "gpt-6.2-astra": (8.0, 40.0),
    "gpt-6.1-terra": (1.0, 5.0),
    "gpt-6-luna": (0.1, 0.5),
}


def _tier_of_side(side) -> str:
    try:
        n = int(side or 0)
    except (TypeError, ValueError):
        n = 0
    if n >= 3000:
        return "4K"
    if n >= 1500:
        return "2K"
    return "1K"


def usage_summary(pid: str, entry: dict, usage: dict, kind: str = "image",
                  res=None, images_asked: int = 1) -> dict:
    """把各家 usage 归一成前端能直接显示的一行。

    返回 {promptTokens, outputTokens, totalTokens, images, costUsd, basis}
    basis 是人类可读的计价依据，比如 "1K × 1 张" / "1.2K in + 0.3K out"。
    """
    usage = usage if isinstance(usage, dict) else {}
    model = str((entry or {}).get("id") or "")
    prompt_t = int(usage.get("promptTokenCount") or usage.get("input_tokens") or 0)
    out_t = int(usage.get("candidatesTokenCount") or usage.get("output_tokens") or 0)
    total_t = int(usage.get("totalTokenCount") or usage.get("total_tokens") or 0)
    images = int(usage.get("generated_images") or usage.get("image_count") or 0)
    if not images:
        # 大多数图像接口不回张数：一次请求就是一张，按 1 算
        images = max(1, int(images_asked or 1))
    if not total_t and (prompt_t or out_t):
        total_t = prompt_t + out_t

    cost, basis = None, ""
    if pid == "google" and kind == "image":
        table = GOOGLE_IMAGE_PRICE.get(model) or {}
        tier = _tier_of_side(res)
        unit = table.get(tier)
        if unit:
            cost = round(unit * images, 4)
            basis = "%s × %d 张" % (tier, images)
    elif kind == "text":
        price = TEXT_TOKEN_PRICE.get(model)
        if price and (prompt_t or out_t):
            cost = round(prompt_t / 1e6 * price[0] + out_t / 1e6 * price[1], 6)
            basis = "%.1fK in + %.1fK out" % (prompt_t / 1000.0, out_t / 1000.0)
    return {
        "promptTokens": prompt_t, "outputTokens": out_t, "totalTokens": total_t,
        "images": images, "costUsd": cost, "basis": basis,
    }


def _cp_req_headers(spec: dict, key: str, auth_mode: str = "bearer", json_body: bool = True) -> dict:
    hdrs = {}
    for k, v in (spec.get("headers") or {}).items():
        hdrs[str(k)] = str(v)
    if json_body:
        hdrs.setdefault("Content-Type", "application/json")
    if key:
        if auth_mode == "google":
            hdrs["x-goog-api-key"] = key
        elif auth_mode == "messages":
            hdrs["x-api-key"] = key
            hdrs.setdefault("Authorization", "Bearer " + key)
            hdrs.setdefault("anthropic-version", "2023-06-01")
        else:
            hdrs["Authorization"] = "Bearer " + key
    elif auth_mode == "messages":
        hdrs.setdefault("anthropic-version", "2023-06-01")
    return hdrs


def _cp_fetch_url_b64(url: str):
    """安全下载远程出图 URL 并转 base64（仅允许 http/https，上限 32MB）。"""
    u = str(url or "").strip()
    parsed = urlparse(u)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return "", "远程图片地址不合法"
    try:
        r = requests.get(u, timeout=(10, 45), stream=True)
        if r.status_code >= 400:
            return "", "拉取生成图片失败（HTTP %d）" % r.status_code
        chunks = []
        total = 0
        limit = 32 * 1024 * 1024
        for part in r.iter_content(chunk_size=65536):
            if not part:
                continue
            total += len(part)
            if total > limit:
                return "", "远程图片超过 32MB 上限"
            chunks.append(part)
        blob = b"".join(chunks)
        if not blob:
            return "", "远程图片内容为空"
        return base64.b64encode(blob).decode("ascii"), ""
    except requests.RequestException as exc:
        return "", "下载生成图片网络失败：%s" % str(exc)[:160]


def _cp_extract_chat_image(data: dict):
    """从 /chat/completions 响应中提取 OpenRouter / NewAPI 等中转站返回的图像。"""
    def _from_url(u: str):
        u = str(u or "").strip()
        if not u:
            return "", ""
        if u.startswith("data:image") and "," in u:
            return u.split(",", 1)[1].strip(), ""
        if u.startswith("http://") or u.startswith("https://"):
            return _cp_fetch_url_b64(u)
        return "", ""

    for choice in (data.get("choices") or []):
        msg = choice.get("message") if isinstance(choice, dict) else {}
        if not isinstance(msg, dict):
            continue
        for im in (msg.get("images") or []):
            if not isinstance(im, dict):
                continue
            if im.get("b64_json"):
                raw = str(im["b64_json"]).strip()
                if raw.startswith("data:") and "," in raw:
                    raw = raw.split(",", 1)[1]
                return raw, ""
            iu = im.get("image_url")
            cand = (iu.get("url") if isinstance(iu, dict) else iu) or im.get("url") or ""
            b64, err = _from_url(cand)
            if b64 or err:
                return b64, err
        content = msg.get("content")
        if isinstance(content, list):
            for part in content:
                if not isinstance(part, dict):
                    continue
                if part.get("b64_json"):
                    return str(part["b64_json"]).strip(), ""
                inline = part.get("inline_data") or part.get("inlineData") or {}
                if isinstance(inline, dict) and inline.get("data"):
                    return str(inline["data"]).strip(), ""
                iu = part.get("image_url")
                cand = (iu.get("url") if isinstance(iu, dict) else iu) or part.get("url") or ""
                b64, err = _from_url(cand)
                if b64 or err:
                    return b64, err
        if isinstance(content, str) and content.strip():
            m_data = re.search(r"data:image/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=\r\n]+)", content)
            if m_data:
                return re.sub(r"\s+", "", m_data.group(1)), ""
            m_md = re.search(r"!\[[^\]]*\]\((https?://[^)\s]+)\)", content)
            if m_md:
                b64, err = _from_url(m_md.group(1))
                if b64 or err:
                    return b64, err
    return "", ""


def _render_custom_image(spec: dict, key: str, entry: dict, req: dict) -> dict:
    """自定义供应商出图适配器：支持 images_api / chat_image / gemini_native 三种模式。"""
    proto = spec.get("protocol") or "openai_compat"
    img_mode = spec.get("imageMode") or ("gemini_native" if proto == "gemini_native" else "images_api")
    base = str(spec.get("base") or "").rstrip("/")
    model_id = str(entry.get("id") or entry.get("key") or "").strip()
    ratio = req.get("ratio") or "auto"
    auto = req.get("size_mode") == "auto" or ratio == "auto"
    size = "auto" if auto else OPENAI_SIZES.get(ratio, "1024x1024")
    images = list(req.get("images") or [])
    mask = req.get("mask") or ""

    if img_mode == "gemini_native" or proto == "gemini_native":
        parts = [{"text": req.get("prompt") or ""}]
        for u in images:
            b64_in = _b64_of(u)
            if b64_in:
                parts.append({"inline_data": {"mime_type": _mime_of(u), "data": b64_in}})
        payload = {
            "contents": [{"role": "user", "parts": parts}],
            "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]},
        }
        url = "%s/models/%s:generateContent" % (base, model_id)
        resp = requests.post(url, headers=_cp_req_headers(spec, key, "google"),
                             json=payload, timeout=(10, 300))
        if resp.status_code >= 400:
            code, msg = classify(resp.status_code, resp.text)
            return {"ok": False, "code": code, "error": msg,
                    "status": resp.status_code, "raw": resp.text[:4000]}
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "error": "接口返回的不是 JSON", "raw": resp.text[:4000]}
        found = _google_images(data)
        if not found or not found[0].get("data"):
            return {"ok": False, "code": "server", "error": "自定义 Gemini 通道未返回图像数据",
                    "raw": resp.text[:2000]}
        return {"ok": True, "b64": found[0]["data"], "format": req.get("fmt") or "png",
                "model": model_id, "usage": data.get("usageMetadata") or {}, "sizeAsked": size}

    if img_mode == "chat_image":
        url = _cp_endpoint(spec, "/chat/completions")
        ucontent = polish_user_content(req.get("prompt") or "", images) if images else (req.get("prompt") or "")
        hdrs = _cp_req_headers(spec, key, "bearer")
        payload = {
            "model": model_id,
            "messages": [{"role": "user", "content": ucontent}],
            "modalities": ["image", "text"],
            "stream": False,
        }
        resp = requests.post(url, headers=hdrs, json=payload, timeout=(10, 300))
        if resp.status_code in (400, 422) and "modalit" in (resp.text or "").lower():
            payload.pop("modalities", None)
            resp = requests.post(url, headers=hdrs, json=payload, timeout=(10, 300))
        if resp.status_code >= 400:
            code, msg = classify(resp.status_code, resp.text)
            return {"ok": False, "code": code, "error": msg,
                    "status": resp.status_code, "raw": resp.text[:4000]}
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "error": "接口返回的不是 JSON", "raw": resp.text[:4000]}
        b64, err = _cp_extract_chat_image(data)
        if not b64:
            return {"ok": False, "code": "server",
                    "error": err or "对话流返回中未找到图像数据（请确认该模型支持出图）",
                    "raw": resp.text[:2000]}
        return {"ok": True, "b64": b64, "format": req.get("fmt") or "png",
                "model": data.get("model") or model_id, "usage": data.get("usage") or {},
                "sizeAsked": size}

    resp = None
    if images or mask:
        files = []
        for i, u in enumerate(images):
            blob, mime = _bytes_of(u)
            if blob:
                files.append(("image[]", ("image%d.%s" % (i, _ext_of(mime)), blob, mime)))
        if mask:
            mblob, _ = _bytes_of(mask)
            if mblob:
                files.append(("mask", ("mask.png", mblob, "image/png")))
        if files:
            hdrs_mp = _cp_req_headers(spec, key, "bearer", json_body=False)
            form = {"model": model_id, "prompt": req.get("prompt") or "", "size": size, "n": "1"}
            resp = requests.post(_cp_endpoint(spec, "/images/edits"),
                                 headers=hdrs_mp, data=form, files=files, timeout=(10, 300))
            if resp.status_code in (404, 405, 501):
                resp = None
    if resp is None:
        hdrs = _cp_req_headers(spec, key, "bearer")
        payload = {"model": model_id, "prompt": req.get("prompt") or "", "size": size, "n": 1}
        if req.get("fmt") in OUTPUT_FORMATS:
            payload["response_format"] = "b64_json"
        resp = requests.post(_cp_endpoint(spec, "/images/generations"),
                             headers=hdrs, json=payload, timeout=(10, 300))
        if resp.status_code in (400, 422) and "response_format" in (resp.text or "").lower():
            payload.pop("response_format", None)
            resp = requests.post(_cp_endpoint(spec, "/images/generations"),
                                 headers=hdrs, json=payload, timeout=(10, 300))
    if resp.status_code >= 400:
        code, msg = classify(resp.status_code, resp.text)
        return {"ok": False, "code": code, "error": msg,
                "status": resp.status_code, "raw": resp.text[:4000]}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "error": "接口返回的不是 JSON", "raw": resp.text[:4000]}
    items = data.get("data") or []
    item = items[0] if items and isinstance(items[0], dict) else {}
    b64 = str(item.get("b64_json") or "").strip()
    if b64.startswith("data:") and "," in b64:
        b64 = b64.split(",", 1)[1]
    if not b64 and item.get("url"):
        b64, uerr = _cp_fetch_url_b64(item["url"])
        if not b64:
            return {"ok": False, "code": "server", "error": uerr or "下载生成图失败"}
    if not b64:
        err_obj = data.get("error")
        msg = err_obj.get("message") if isinstance(err_obj, dict) else ""
        return {"ok": False, "code": "server", "error": str(msg or "接口没有返回图片数据")}
    return {"ok": True, "b64": b64, "format": req.get("fmt") or "png",
            "model": model_id, "usage": data.get("usage") or {}, "sizeAsked": size}


def _cp_text_call(spec: dict, key: str, model: str, system: str, user: str,
                  images=None, max_tokens: int = 1800, temperature: float = 0.7,
                  messages=None) -> dict:
    """自定义供应商文本/规划统一适配器（4 种协议全覆盖）。"""
    started = time.time()
    proto = spec.get("protocol") or "openai_compat"
    imgs = list(images or [])
    raw_models = spec.get("rawModels") or []
    model = str(model or (raw_models[0] if raw_models else "")).strip()
    if not model:
        return {"ok": False, "code": "model", "message": "请先在自定义供应商中填写至少一个模型 ID"}

    def _fail(r):
        code, msg = classify(r.status_code, r.text)
        return {"ok": False, "code": code, "message": msg,
                "status": r.status_code, "raw": (r.text or "")[:600], "imagesUsed": 0}

    if proto == "gemini_native":
        base = str(spec.get("base") or "").rstrip("/")
        hdrs = _cp_req_headers(spec, key, "google")
        used = list(imgs)
        resp = None
        for _ in range(2):
            parts = polish_google_parts(system, user, used) if used else [{"text": system + "\n\n" + user}]
            payload = {
                "contents": [{"role": "user", "parts": parts}],
                "generationConfig": {"maxOutputTokens": max_tokens},
            }
            try:
                resp = requests.post("%s/models/%s:generateContent" % (base, model),
                                     headers=hdrs, json=payload, timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "message": "请求失败：%s" % exc}
            if resp.status_code >= 400 and used and polish_image_rejected(resp):
                used = []
                continue
            break
        if resp is None or resp.status_code >= 400:
            return _fail(resp)
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "message": "接口返回的不是 JSON"}
        out = ""
        for cand in data.get("candidates") or []:
            for part in ((cand.get("content") or {}).get("parts") or []):
                if part.get("text"):
                    out += str(part["text"])
        out = out.strip().strip('"').strip("“”").strip()
        if not out:
            return {"ok": False, "code": "empty", "message": "模型没有返回正文"}
        return {"ok": True, "text": out, "model": model,
                "latencyMs": int((time.time() - started) * 1000),
                "usage": data.get("usageMetadata") or {}, "imagesUsed": len(used)}

    if proto == "openai_responses":
        url = _cp_endpoint(spec, "/responses")
        hdrs = _cp_req_headers(spec, key, "bearer")
        used = list(imgs)
        resp = None
        for _ in range(2):
            if used:
                content_blocks = [{"type": "input_text", "text": user}]
                for u in used:
                    content_blocks.append({"type": "input_image", "image_url": u})
                inp = [{"role": "user", "content": content_blocks}]
            else:
                inp = user
            payload = {
                "model": model,
                "instructions": system,
                "input": inp,
                "max_output_tokens": max_tokens,
            }
            try:
                resp = requests.post(url, headers=hdrs, json=payload, timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "message": "请求失败：%s" % exc}
            if resp.status_code >= 400 and used and polish_image_rejected(resp):
                used = []
                continue
            break
        if resp is None or resp.status_code >= 400:
            return _fail(resp)
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "message": "接口返回的不是 JSON"}
        out = str(data.get("output_text") or "").strip()
        if not out:
            pieces = []
            for item in (data.get("output") or []):
                if not isinstance(item, dict):
                    continue
                for c in (item.get("content") or []):
                    if isinstance(c, dict) and c.get("text"):
                        pieces.append(str(c["text"]))
            out = "".join(pieces).strip()
        out = out.strip('"').strip("“”").strip()
        if not out:
            return {"ok": False, "code": "empty", "message": "模型没有返回正文"}
        return {"ok": True, "text": out, "model": data.get("model") or model,
                "latencyMs": int((time.time() - started) * 1000),
                "usage": data.get("usage") or {}, "imagesUsed": len(used)}

    if proto == "messages_v1":
        url = _cp_endpoint(spec, "/messages")
        hdrs = _cp_req_headers(spec, key, "messages")
        used = list(imgs)
        resp = None
        for _ in range(2):
            if used:
                blocks = []
                for u in used:
                    b64_in = _b64_of(u)
                    if b64_in:
                        blocks.append({
                            "type": "image",
                            "source": {"type": "base64", "media_type": _mime_of(u), "data": b64_in},
                        })
                blocks.append({"type": "text", "text": user})
                ucontent = blocks
            else:
                ucontent = user
            payload = {
                "model": model,
                "max_tokens": max_tokens,
                "system": system,
                "messages": [{"role": "user", "content": ucontent}],
            }
            try:
                resp = requests.post(url, headers=hdrs, json=payload, timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "message": "请求失败：%s" % exc}
            if resp.status_code >= 400 and used and polish_image_rejected(resp):
                used = []
                continue
            break
        if resp is None or resp.status_code >= 400:
            return _fail(resp)
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "message": "接口返回的不是 JSON"}
        pieces = []
        for blk in (data.get("content") or []):
            if isinstance(blk, dict) and blk.get("type") == "text" and blk.get("text"):
                pieces.append(str(blk["text"]))
        out = "".join(pieces).strip().strip('"').strip("“”").strip()
        if not out:
            return {"ok": False, "code": "empty", "message": "模型没有返回正文"}
        return {"ok": True, "text": out, "model": data.get("model") or model,
                "latencyMs": int((time.time() - started) * 1000),
                "usage": data.get("usage") or {}, "imagesUsed": len(used)}

    url = _cp_endpoint(spec, "/chat/completions")
    hdrs = _cp_req_headers(spec, key, "bearer")
    used = list(imgs)
    resp = None
    cur_max = max(int(max_tokens or 1800), 1800)
    temp_mode = "default"  # default -> one -> omit (kimi-k3 / reasoning compat)
    out = ""
    data = {}
    for attempt in range(3):
        msg_list = _build_openai_messages(system, user, used, messages=messages)
        payload = {
            "model": model,
            "messages": msg_list,
            "max_tokens": cur_max,
            "stream": False,
        }
        if temp_mode == "default" and temperature is not None:
            payload["temperature"] = temperature
        elif temp_mode == "one":
            payload["temperature"] = 1
        resp, exc = _agent_http_post(url, hdrs, payload, timeout=(10, 90), as_json=True)
        if exc is not None:
            return {"ok": False, "code": "network", "message": _agent_net_message(spec.get("id") or "custom", exc),
                    "raw": str(exc)[:300]}
        if resp.status_code == 400 and "temperature" in (resp.text or "").lower() and temp_mode != "omit":
            temp_mode = "one" if temp_mode == "default" else "omit"
            continue
        if resp.status_code >= 400 and used and polish_image_rejected(resp):
            used = []
            continue
        if resp.status_code >= 400:
            return _fail(resp)
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "message": "接口返回的不是 JSON"}
        choices = data.get("choices") or ((data.get("data") or {}).get("choices") if isinstance(data.get("data"), dict) else None) or [{}]
        choice = choices[0] if choices else {}
        msg = choice.get("message") or {}
        out = _clean_llm_text(_message_text(msg.get("content"))).strip()
        if out:
            break
        if attempt < 2 and (choice.get("finish_reason") == "length" or msg.get("reasoning_content")):
            cur_max = max(cur_max * 2, 4096)
            log("cp_text_call: empty content on %s (finish=%s), retrying with max_tokens=%d" % (model, choice.get("finish_reason"), cur_max))
            continue
        break
    if not out:
        return {"ok": False, "code": "empty", "message": "模型未返回正文（思考额度可能已耗尽，请重试或更换非思考模型）"}
    return {"ok": True, "text": out, "model": data.get("model") or model,
            "latencyMs": int((time.time() - started) * 1000),
            "usage": data.get("usage") or {}, "imagesUsed": len(used)}


def _fetch_custom_models(base: str, key: str, protocol: str, headers: dict, raw_exact: bool = False) -> dict:
    spec_tmp = {"base": base, "protocol": protocol, "headers": headers or {}, "rawExact": raw_exact}
    auth_mode = "google" if protocol == "gemini_native" else ("messages" if protocol == "messages_v1" else "bearer")
    hdrs = _cp_req_headers(spec_tmp, key, auth_mode, json_body=False)
    url = ("%s/models?pageSize=200" % base.rstrip("/")) if protocol == "gemini_native" else _cp_endpoint(spec_tmp, "/models")
    try:
        r = requests.get(url, headers=hdrs, timeout=(8, 15))
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "status": 0, "error": "网络连接失败：%s" % str(exc)[:180]}
    if r.status_code >= 400:
        code, msg = classify(r.status_code, r.text)
        return {"ok": False, "code": code, "status": r.status_code,
                "error": "拉取 /models 失败（HTTP %d）：%s" % (r.status_code, msg)}
    try:
        data = r.json() or {}
    except ValueError:
        return {"ok": False, "code": "server", "status": r.status_code, "error": "返回的模型列表不是合法 JSON"}
    items = data.get("data") or data.get("models") or []
    out, seen = [], set()
    for m in items:
        mid = ""
        if isinstance(m, dict):
            mid = str(m.get("id") or m.get("name") or m.get("model") or "").strip()
            if mid.startswith("models/"):
                mid = mid[7:]
        elif isinstance(m, str):
            mid = m.strip()
        if mid and mid.lower() not in seen:
            seen.add(mid.lower())
            out.append(mid)
    return {"ok": True, "models": out[:200], "total": len(out)}


def _probe_custom_provider(spec: dict, key: str) -> dict:
    """套餐友好型探针：先测 /models；若 404/405/501（常见于 Coding Plan），改发极轻量 1-token 对话探针。"""
    proto = spec.get("protocol") or "openai_compat"
    base = str(spec.get("base") or "").rstrip("/")
    headers = spec.get("headers") or {}
    raw_exact = bool(spec.get("rawExact"))
    if not key and not spec.get("keyOptional"):
        return {"ok": False, "code": "missing", "message": "尚未配置 %s 的密钥" % spec.get("label", "自定义通道")}

    fetched = _fetch_custom_models(base, key, proto, headers, raw_exact=raw_exact)
    if fetched.get("ok"):
        return {
            "ok": True, "models": fetched.get("models") or [],
            "label": spec.get("label", ""), "channel": "standard",
            "message": "连接成功 · 发现 %d 个模型" % len(fetched.get("models") or []),
        }
    st = int(fetched.get("status") or 0)
    if st in (401, 403):
        return {"ok": False, "code": "auth", "message": fetched.get("error") or "鉴权失败"}
    if st == 0:
        return {"ok": False, "code": "network", "message": fetched.get("error") or "无法连接到目标地址"}

    raw_models = spec.get("rawModels") or []
    probe_model = raw_models[0] if raw_models else "__snc_probe__"
    auth_mode = "google" if proto == "gemini_native" else ("messages" if proto == "messages_v1" else "bearer")
    hdrs = _cp_req_headers(spec, key, auth_mode)
    try:
        if proto == "gemini_native":
            r = requests.post(
                "%s/models/%s:generateContent" % (base, probe_model),
                headers=hdrs,
                json={"contents": [{"role": "user", "parts": [{"text": "hi"}]}],
                      "generationConfig": {"maxOutputTokens": 1}},
                timeout=(8, 15),
            )
        elif proto == "openai_responses":
            r = requests.post(
                _cp_endpoint(spec, "/responses"),
                headers=hdrs,
                json={"model": probe_model, "input": "hi", "max_output_tokens": 16},
                timeout=(8, 15),
            )
        elif proto == "messages_v1":
            r = requests.post(
                _cp_endpoint(spec, "/messages"),
                headers=hdrs,
                json={"model": probe_model, "max_tokens": 1,
                      "messages": [{"role": "user", "content": "hi"}]},
                timeout=(8, 15),
            )
        else:
            r = requests.post(
                _cp_endpoint(spec, "/chat/completions"),
                headers=hdrs,
                json={"model": probe_model, "max_tokens": 1, "stream": False,
                      "messages": [{"role": "user", "content": "hi"}]},
                timeout=(8, 15),
            )
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "message": "轻量探针连接失败：%s" % str(exc)[:180]}

    if r.status_code < 400:
        return {
            "ok": True, "models": list(raw_models), "label": spec.get("label", ""),
            "channel": "plan", "message": "套餐 / 对话通道已验证（该接口不暴露 /models）",
        }
    if r.status_code in (401, 403):
        code, msg = classify(r.status_code, r.text)
        return {"ok": False, "code": code, "message": msg}
    if probe_model == "__snc_probe__" and r.status_code in (400, 404):
        low = (r.text or "").lower()
        if any(k in low for k in ("model", "not found", "does not exist", "unsupported", "invalid")):
            return {
                "ok": True, "models": list(raw_models), "label": spec.get("label", ""),
                "channel": "plan", "message": "鉴权通过（未填模型名且无 /models，已通过探针确认）",
            }
    code, msg = classify(r.status_code, r.text)
    return {"ok": False, "code": code, "message": msg}


def render_image(pid: str, key: str, entry: dict, req: dict):
    try:
        spec = provider_spec(pid)
        if spec.get("customProvider"):
            return _render_custom_image(spec, key, entry, req)
        if pid == "sensenova":
            return render_sensenova(key, entry, req)
        if pid == "openai":
            return render_openai(key, entry, req)
        if pid == "google":
            return render_google(key, entry, req)
        if pid == "seedream":
            return render_seedream(key, entry, req)
        if pid == "qwen":
            return render_qwen(key, entry, req)
        if pid == "minimax":
            return render_minimax(key, entry, req)
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": net_error_text(pid, exc)}
    return {"ok": False, "code": "provider", "error": "未知供应商：%s" % pid}


def _probe_seedream_plan(key: str) -> bool:
    """Agent Plan 套餐 Key 只能用套餐通道验证。

    套餐入口没有 /models（GET 回来 404），拿按量通道的 /models 验又必然 401 ——
    这就是「明明能用，测试按钮却说密钥无效」的原因。
    这里改用一个**不会真出图**的探针：拿一个根本不存在的模型名发一单，
    套餐 Key 会回 404 UnsupportedModel（鉴权已通过、只是模型不认），
    无效 Key 才会回 401/403。既验证了鉴权，又不消耗出图额度。
    """
    base = "https://ark.cn-beijing.volces.com/api/plan/v3"
    try:
        resp = requests.post(base + "/images/generations",
                             headers={"Authorization": "Bearer " + key,
                                      "Content-Type": "application/json"},
                             json={"model": "__snc_probe__", "prompt": "ping", "size": "1K"},
                             timeout=15)
    except requests.RequestException:
        return False
    if resp.status_code in (401, 403):
        return False
    if resp.status_code in (400, 404):
        low = (resp.text or "").lower()
        # 模型不支持 / 参数不对都说明鉴权过了；只认这一种，别把限流之类算成成功
        keys = ("unsupportedmodel", "not support", "does not exist", "invalidparameter",
                "model")
        return any(k in low for k in keys)
    return False


def probe_provider(pid: str, key: str) -> dict:
    """列模型校验凭据，不消耗出图额度。"""
    spec = provider_spec(pid)
    if not spec:
        return {"ok": False, "code": "provider", "message": "未知供应商"}
    if spec.get("customProvider"):
        res = _probe_custom_provider(spec, key)
        res["provider"] = pid
        return res
    if not key:
        return {"ok": False, "code": "missing", "message": "尚未配置 %s 的密钥" % spec["label"]}
    try:
        if pid == "google":
            resp = requests.get(spec["base"] + "/models",
                                headers={"x-goog-api-key": key}, timeout=(10, 12))
        elif pid == "openai":
            resp = requests.get(spec["base"] + "/models",
                                headers={"Authorization": "Bearer " + key},
                                timeout=(10, 12))
        else:
            resp = requests.get(spec["base"] + "/models",
                                headers={"Authorization": "Bearer " + key}, timeout=12)
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "message": net_error_text(pid, exc)}
    if resp.status_code != 200:
        # 火山方舟的 Agent Plan 套餐 Key 只认 /api/plan/v3，按量通道的 /models 一定 401。
        # 这种情况改用套餐通道探一次，成功了就别再报「密钥无效」误导用户。
        if pid == "seedream" and resp.status_code in (401, 403, 404):
            if _probe_seedream_plan(key):
                known = [m.get("plan_id") or m["id"]
                         for m in spec["image"] if m.get("plan_base")]
                plan_text = [t["id"] for t in (spec.get("text") or [])
                             if t.get("plan")]
                known += plan_text
                return {"ok": True, "models": known, "provider": pid,
                        "label": spec["label"], "channel": "plan",
                        "message": "Agent Plan 套餐通道已验证（按量通道不认这把 Key）"
                                   " · 含 %d 个套餐语言模型" % len(plan_text)}
        code, message = classify(resp.status_code, resp.text)
        # 只对 401/403 做「是不是贴错家」的排查：Google 的无效 Key 走 400，
        # 挨家试一遍要几十秒，最后也证明不了是别家的钥匙，白等。
        if code == "auth" and resp.status_code in (401, 403):
            owner = _probe_owner(key, exclude=pid)
            if owner:
                ospec = provider_spec(owner)
                return {"ok": False, "code": "wrong_provider",
                        "message": "这把 Key 是 %s 的，不是 %s 的 —— 贴错家了。"
                                   "到「%s」那张卡片重新粘贴一次，这边这把可以删掉。"
                                   % (ospec["label"], spec["label"], ospec["label"]),
                        "suggest": {"provider": owner, "label": ospec["label"]}}
        return {"ok": False, "code": code, "message": message}
    try:
        data = resp.json()
    except ValueError:
        return {"ok": True, "models": []}
    models = []
    if pid == "google":
        for item in data.get("models") or []:
            name = str(item.get("name") or "")
            if name:
                models.append(name.split("/")[-1])
    else:
        for item in data.get("data") or []:
            if isinstance(item, dict) and item.get("id"):
                models.append(str(item["id"]))
    return {"ok": True, "models": models, "provider": pid, "label": spec["label"]}


def _probe_owner(key: str, exclude: str = "", timeout: float = 6.0) -> str:
    """这把钥匙到底是哪一家的。

    只在上游回 401/403 时才调：把 A 家的 Key 贴进 B 家卡片，是最常见的一种配置错误，
    而原来的文案是「key 无效或已注销」——用户照着去控制台重签一把新的，
    回来还是贴在同一张卡片里，照样失败。这里拿同一把 Key 挨家列一次模型，
    谁回 200 就是谁的。成功路径一次都不多花，失败路径最多多几次 /models。
    """
    for pid in PROVIDER_ORDER:
        if pid == exclude:
            continue
        spec = provider_spec(pid)
        if not spec:
            continue
        try:
            if pid == "google":
                resp = requests.get(spec["base"] + "/models",
                                    headers={"x-goog-api-key": key}, timeout=timeout)
            else:
                resp = requests.get(spec["base"] + "/models",
                                    headers={"Authorization": "Bearer " + key},
                                    timeout=timeout)
        except requests.RequestException:
            continue
        if resp.status_code == 200:
            return pid
    # Agent Plan 套餐 Key 对任何 /models 都回 401，但对套餐通道能验出来。
    # 不补这一句，把套餐 Key 贴错卡片时会误报「密钥无效」。
    try:
        if _probe_seedream_plan(key):
            return "seedream"
    except Exception:
        pass
    return ""


def check_provider_models(pid: str) -> dict:
    """用用户自己的 Key 列一遍账号里真实可用的模型，再和软件内置清单对账。

    只读 /models，不出图、不消耗额度。返回三组结果：
      image / text : 我们登记的模型在这把 Key 下是否能调（available=True/False/None）
      extra        : 账号里有、我们还没登记的名字（多半是上游新上的型号）
    这就是「模型检测」按钮的数据源 —— 与其等发版，不如让用户当场知道自己缺了哪代。
    """
    spec = provider_spec(pid)
    if not spec:
        return {"provider": pid, "ok": False, "message": "未知供应商", "image": [], "text": []}
    keys = load_keys(pid)
    if not keys:
        return {"provider": pid, "label": spec["label"], "configured": False, "ok": False,
                "message": "还没有配置密钥", "image": [], "text": [], "extra": []}

    probe = probe_provider(pid, keys[0]["key"])
    listed = set(str(x) for x in (probe.get("models") or []))
    ok = bool(probe.get("ok"))

    def mark(item):
        alts = [item.get("id"), item.get("plan_id")]
        hit = any(a and a in listed for a in alts)
        return {"id": item.get("id"), "label": item.get("label") or item.get("id"),
                "available": (hit if ok else None)}

    image = [mark(i) for i in (spec.get("image") or [])]
    text = [mark(t) for t in (spec.get("text") or [])]
    known = set()
    for item in (spec.get("image") or []) + (spec.get("text") or []):
        known.add(item.get("id"))
        if item.get("plan_id"):
            known.add(item.get("plan_id"))

    noise = ("embed", "tts", "whisper", "rerank", "moderation", "guard", "aqa", "learnlm")
    extra = sorted(x for x in (listed - known)
                   if not any(n in x.lower() for n in noise)) if ok else []

    return {
        "provider": pid,
        "label": spec["label"],
        "configured": True,
        "ok": ok,
        "channel": probe.get("channel") or "standard",
        "message": "" if ok else (probe.get("message") or "无法读取模型清单"),
        "listed": len(listed),
        "image": image,
        "text": text,
        "extra": extra[:16],
        "extraTotal": len(extra),
    }


def check_all_models() -> dict:
    rows, stamp = [], time.strftime("%Y-%m-%d %H:%M")
    for pid in all_provider_ids():
        try:
            rows.append(check_provider_models(pid))
        except Exception as exc:      # 一家挂了不能拖垮整个检测面板
            log("check_models(%s) failed: %s" % (pid, exc))
            rows.append({"provider": pid, "label": provider_spec(pid).get("label", pid),
                         "configured": False, "ok": False, "message": str(exc),
                         "image": [], "text": [], "extra": []})
    return {"ok": True, "at": stamp, "rows": rows}


def polish_with(pid: str, key: str, model: str, text: str, context: str,
                images=None, plan=False) -> dict:
    """按供应商润色：Google 走 generateContent，其余走 OpenAI 兼容 chat/completions。

    v3.7.5 两处变化：
      ① 带参考图时改成多模态 content / inline_data，模型能真的看到画面；
      ② Seedream 这把 Key 可能是 Agent Plan 套餐 Key（只认 /api/plan/v3），
         也可能是按量 Key（只认 /api/v3）——按选中的模型决定先试哪条通道，
         401/404 就换另一条，别让用户手动判断自己买的是哪种套餐。
    """
    images = list(images or [])
    user = text if not context else "画面背景：%s\n需要润色的内容：%s" % (context, text)
    started = time.time()

    spec_cp = provider_spec(pid)
    if spec_cp.get("customProvider"):
        return _cp_text_call(spec_cp, key, model, polish_system(bool(images)), user,
                             images=images, max_tokens=1800, temperature=0.7)

    def fail(resp):
        code, message = classify(resp.status_code, resp.text)
        return {"ok": False, "code": code, "message": message,
                "status": resp.status_code, "imagesUsed": 0}

    if pid == "google":
        base = provider_spec("google")["base"]
        model = model or "gemini-4-hydrogen"
        variants = [images, []] if images else [[]]
        resp, used = None, []
        for ims in variants:
            gen_cfg = {"maxOutputTokens": 1800}
            # Gemini 3.x 起 temperature / topK / topP 被官方忽略，4.x 更是干脆不认。
            # 还传只会让用户以为「拉低温度能稳一点」——这代没有这个旋钮。
            if not (model.startswith("gemini-4") or model.startswith("gemini-3")):
                gen_cfg["temperature"] = 0.7
            payload = {
                "contents": [{"role": "user",
                              "parts": polish_google_parts(polish_system(bool(ims)),
                                                           user, ims)}],
                "generationConfig": gen_cfg,
            }
            try:
                resp = requests.post("%s/models/%s:generateContent" % (base, model),
                                     headers={"x-goog-api-key": key,
                                              "Content-Type": "application/json"},
                                     data=json.dumps(payload), timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network",
                        "message": "润色请求失败：%s" % exc}
            if resp.status_code < 400:
                used = ims
                break
            if not (ims and polish_image_rejected(resp)):
                return fail(resp)
            log("polish: %s rejected image input, retry text-only" % model)
        if resp is None or resp.status_code >= 400:
            return fail(resp)
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "message": "接口返回的不是 JSON"}
        out = ""
        for cand in data.get("candidates") or []:
            for part in ((cand.get("content") or {}).get("parts") or []):
                if part.get("text"):
                    out += str(part["text"])
        out = out.strip().strip('"').strip("“”").strip()
        if not out:
            return {"ok": False, "code": "empty", "message": "模型没有返回正文，换个模型再试"}
        return {"ok": True, "text": out, "model": model,
                "latencyMs": int((time.time() - started) * 1000),
                "usage": data.get("usageMetadata") or {},
                "usageSummary": usage_summary(pid, {"id": model},
                                              data.get("usageMetadata") or {}, "text"),
                "imagesUsed": len(used)}

    spec = provider_spec(pid)
    default_model = ("doubao-seed-2.1-lite" if pid == "seedream" else "gpt-6.2-sol")
    model = model or default_model
    if pid == "seedream":
        # plan=True 的是套餐模型：先走套餐通道；按量模型反过来。
        first = spec.get("plan_base") if plan else spec["base"]
        second = spec["base"] if plan else spec.get("plan_base")
        bases = [b for b in (first, second) if b]
    else:
        bases = [spec["base"]]
    variants = [images, []] if images else [[]]

    resp, used, hit = None, [], ""
    for base in bases:
        for ims in variants:
            payload = {
                "model": model,
                "messages": [
                    {"role": "system", "content": polish_system(bool(ims))},
                    {"role": "user", "content": polish_user_content(user, ims)},
                ],
                "max_tokens": 1800,
                "temperature": 0.7,
                "stream": False,
            }
            try:
                resp = requests.post(base + "/chat/completions",
                                     headers={"Authorization": "Bearer " + key,
                                              "Content-Type": "application/json"},
                                     data=json.dumps(payload),
                                     timeout=(10, 90) if pid in ("google", "openai") else 90)
            except requests.RequestException as exc:
                return {"ok": False, "code": "network",
                        "message": "润色请求失败：%s" % exc}
            if resp.status_code < 400:
                used, hit = ims, base
                break
            if resp.status_code in (401, 403, 404):
                # 这条通道不认这把钥匙 / 这个模型，换下一条通道重来
                log("polish: channel %s rejected (%s), trying next" % (base, resp.status_code))
                break
            if ims and polish_image_rejected(resp):
                log("polish: %s rejected image input, retry text-only" % model)
                continue
            return fail(resp)
        if hit:
            break
    if not hit:
        return fail(resp)
    try:
        data = resp.json()
    except ValueError:
        return {"ok": False, "code": "server", "message": "接口返回的不是 JSON"}
    choice = (data.get("choices") or [{}])[0]
    out = _message_text((choice.get("message") or {}).get("content"))
    out = out.strip('"').strip("“”").strip()
    if not out:
        return {"ok": False, "code": "empty", "message": "模型没有返回正文，换个模型再试"}
    return {"ok": True, "text": out, "model": data.get("model") or model,
            "latencyMs": int((time.time() - started) * 1000),
            "usage": data.get("usage") or {},
            "usageSummary": usage_summary(pid, {"id": model},
                                          data.get("usage") or {}, "text"),
            "imagesUsed": len(used),
            "channel": "plan" if hit == spec.get("plan_base") else "standard"}


ORACLE_LANG_NAMES = {
    "zh-CN": "简体中文",
    "zh-TW": "繁體中文",
    "en-US": "English",
    "ja-JP": "日本語",
    "ko-KR": "한국어",
    "fr-FR": "Français",
    "de-DE": "Deutsch",
    "es-ES": "Español",
}


def _clean_llm_text(raw: str) -> str:
    """剥离 DeepSeek / Qwen / 推理模型的 <think>...</think> 思考段，返回纯净正文。"""
    s = str(raw or "").strip()
    if not s:
        return ""
    s = re.sub(r"<think>[\s\S]*?</think>", "", s, flags=re.I).strip()
    if "<think>" in s.lower():
        s = re.split(r"<think>", s, maxsplit=1, flags=re.I)[0].strip()
    return s


def oracle_read_with(pid: str, key: str, model: str, system_prompt: str,
                     user_prompt: str, plan: bool = False) -> dict:
    """Phase 4/6 占卜 AI 深度解签：兼容推理思考模型（SenseNova DeepSeek / Gemini 3-4 / Doubao Seed / 自定义供应商）。"""
    started = time.time()
    spec_cp = provider_spec(pid)
    if spec_cp.get("customProvider"):
        res = _cp_text_call(spec_cp, key, model, system_prompt, user_prompt,
                            images=[], max_tokens=2400, temperature=0.75)
        if res.get("ok"):
            res["reading"] = _clean_llm_text(res.get("text") or "")
            if not res["reading"]:
                return {"ok": False, "code": "empty", "error": "模型未返回正文，请重试或切换文本模型"}
        elif not res.get("error") and res.get("message"):
            res["error"] = res["message"]
        return res

    def fail(resp):
        code, message = classify(resp.status_code, resp.text, pid)
        return {"ok": False, "code": code, "error": message, "status": resp.status_code}

    if pid == "google":
        base = provider_spec("google")["base"]
        model = model or "gemini-4-hydrogen"
        out = ""
        for max_out in (2400, 4096):
            gen_cfg = {"maxOutputTokens": max_out}
            if not (model.startswith("gemini-4") or model.startswith("gemini-3")):
                gen_cfg["temperature"] = 0.75
            payload = {
                "contents": [{"role": "user", "parts": [{"text": system_prompt + "\n\n" + user_prompt}]}],
                "generationConfig": gen_cfg,
            }
            try:
                resp = requests.post("%s/models/%s:generateContent" % (base, model),
                                     headers={"x-goog-api-key": key, "Content-Type": "application/json"},
                                     data=json.dumps(payload), timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "error": str(exc)}
            if resp.status_code >= 400:
                return fail(resp)
            try:
                data = resp.json()
            except ValueError:
                return {"ok": False, "code": "server", "error": "Invalid JSON response"}
            parts_txt = []
            for cand in data.get("candidates") or []:
                for part in ((cand.get("content") or {}).get("parts") or []):
                    if part.get("thought") is True:
                        continue
                    if part.get("text"):
                        parts_txt.append(str(part["text"]))
            out = _clean_llm_text("".join(parts_txt))
            if out:
                break
            log("oracle_read(google/%s): empty text at maxOutputTokens=%d, retrying" % (model, max_out))
        if not out:
            return {"ok": False, "code": "empty", "error": "模型未返回正文（思考额度可能已耗尽，请重试或切换文本模型）"}
        return {"ok": True, "reading": out, "model": model,
                "latencyMs": int((time.time() - started) * 1000)}

    spec = provider_spec(pid)
    if not spec:
        return {"ok": False, "code": "missing", "error": "Unknown provider"}
    default_model = "doubao-seed-2.1-lite" if pid == "seedream" else "gpt-6.2-sol"
    model = model or default_model
    if pid == "seedream":
        first = spec.get("plan_base") if plan else spec["base"]
        second = spec["base"] if plan else spec.get("plan_base")
        bases = [b for b in (first, second) if b]
    else:
        bases = [spec["base"]]

    resp, hit, data, out = None, "", {}, ""
    for max_tok in (2400, 4096):
        resp, hit = None, ""
        for base in bases:
            payload = {
                "model": model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_prompt},
                ],
                "max_tokens": max_tok,
                "temperature": 0.75,
                "stream": False,
            }
            headers = {"Content-Type": "application/json"}
            if key:
                headers["Authorization"] = "Bearer " + key
            try:
                resp = requests.post(base + "/chat/completions", headers=headers,
                                     data=json.dumps(payload), timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "error": str(exc)}
            if resp.status_code < 400:
                hit = base
                break
            if resp.status_code in (401, 403, 404):
                continue
            return fail(resp)
        if not hit:
            return fail(resp)
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "error": "Invalid JSON response"}
        choices = data.get("choices") or ((data.get("data") or {}).get("choices") if isinstance(data.get("data"), dict) else None) or [{}]
        choice = choices[0] if choices else {}
        msg = choice.get("message") or {}
        out = _clean_llm_text(_message_text(msg.get("content")))
        if out:
            break
        fr = choice.get("finish_reason") or ""
        log("oracle_read(%s/%s): empty content at max_tokens=%d finish=%s hasReasoning=%s"
            % (pid, model, max_tok, fr, bool(msg.get("reasoning_content"))))
        if fr != "length" and not msg.get("reasoning_content"):
            break
    if not out:
        return {"ok": False, "code": "empty", "error": "模型未返回正文（思考额度可能已耗尽，请重试或换用其他文本模型）"}
    return {"ok": True, "reading": out, "model": data.get("model") or model,
            "latencyMs": int((time.time() - started) * 1000)}


# --------------------------------------------------------------------------
# Agent 规划（v3.8.23）
# --------------------------------------------------------------------------
# P0 只做「一轮一件事」：模型在 generate / edit / reply 里选一个，
# 写操作一律由前端先摆成确认卡，用户点执行才真正跑图。
# 这里不做多步规划、不存会话、不碰画布状态 —— 上下文由前端每次带上来。

AGENT_SYSTEM = """你是「无限画布」的绘图助手。用户用自然语言让你改图、生成新图、本地超分，或回答关于画面与参数的问题。若附带了参考图或当前选中图的缩略图，请先仔细看图再规划。

只输出一个 JSON 对象，不要 Markdown、不要代码块、不要任何多余解释。

格式：
{"tool":"generate|edit|esrgan|reply","say":"给用户看的一句话","args":{...}}

四个工具：
1. generate —— 画新图（默认 1 张，用户明确要多张方案时可给 count: 2..4）
   args: {"prompt":"完整的中文画面描述","ratio":"auto|1:1|4:3|3:4|16:9|9:16","res":1024|1536|2048|4096,"background":"auto|transparent|opaque","count":1}
2. edit —— 改用户选中的那张图，或改上一轮产物
   args: {"nodeId":"上下文里给出的 id","instruction":"要改什么、要保留什么","ratio":"auto","res":2048,"background":"auto|transparent|opaque"}
3. esrgan —— 对上下文中的图执行本地无损超分（Real-ESRGAN，免费不耗 AI 额度，不改构图只放大像素）
   args: {"nodeId":"上下文里给出的 id","scale":2|4}
4. reply —— 只回答，不动画布
   args: {"text":"回答内容"}

判断规则：
- 出现「本地超分 / 无损放大 / 免费放大 / Real-ESRGAN / 超分 2倍 / 超分 4倍」且上下文有图 → esrgan（未指明倍数默认 scale=4）
- 出现「这张 / 它 / 这个 / 再暖一点 / 亮一些 / 换掉背景 / 重绘放大」且上下文有图 → edit
- 明确要求画新图（如「画一张 / 生成 / 来一张 / 做几个方案」）→ generate（用户明确要 N 张时 count=min(4,N)，否则 1）
- 在问日常问题、知识科普、黄历民俗、文案、风格、参数、建议、原因、区别、画面点评 → 一律 reply（即使上下文没有图也不要强行 generate）
- 一轮只返回一个工具 JSON。
- nodeId 只能用上下文里出现过的 id；拿不到就改用 generate。
- 【本次设置】里的比例 / 分辨率是用户已经在下拉里选好的，除非用户这句话明确要别的比例或分辨率，否则 generate / edit 的 args 必须原样返回这两个值。
- 背景不设控件，只看用户这句话：说「透明底 / 去背景 / 抠图 / 不要背景」→ background="transparent"；说「白底 / 不透明 / 实色背景」→ background="opaque"；没说就不带或返回 "auto"。背景要求同时写进 prompt，别只放在参数里。只有【本次设置】里「模型支持透明底」为「是」时才用 transparent / opaque，否则一律 "auto"。
- say 用一句自然中文，不复述 JSON，不承诺尚未执行的结果。
- prompt / instruction 要写得具体可执行：主体、构图、光线、材质、氛围；用户没说的细节结合附图合理补全，但不要擅自改变主体。
"""

# 纯文本对话模式系统提示：当用户显式选择了非生图（文本）模型时使用。
# 绝不强迫模型输出绘图工具 JSON，保证日常聊天、问答、创意探讨自然流畅。
AGENT_CHAT_SYSTEM = """你是「无限画布」内置的智能对话助手。当前用户选择的是文本对话模型，只进行自然语言交流、知识问答、创意构思、文案写作或画面点评，不执行画布出图操作。

要求：
1. 直接用自然、清晰、有帮助的语言回答问题（跟随用户提问语种），不要输出 JSON，不要套用任何工具调用格式。
2. 如果用户询问日常问题（如知识科普、黄历民俗、文案、规划建议、代码、创意等），请直接认真回答，不要以「我只是绘图助手」为由拒答。
3. 若本次附带了参考图或画布缩略图，请结合画面内容作答；若用户明确希望现在直接生成或修改图片，可先给出构图与提示词建议，并温和提示用户将底部模型切回生图模型或「自动」即可直接出图。
"""

# v3.11 · 反推提示词：只看图，写一段能复现它的提示词。
# 刻意要求和生图 prompt 同构（主体→构图→光线→材质→镜头→色调→画幅），
# 这样反推出来的句子可以直接回填编辑框再出图，不需要人再翻译一遍。
REVERSE_SYSTEM = """你是「无限画布」的提示词反推器。用户给你一张图，你要写出一段**能复现这张图**的提示词。

要求：
1. 只输出提示词本身，一段话，中文，不要分点、不要解释、不要"这张图显示…"这类开头。
2. 按这个顺序覆盖信息：主体是什么 → 构图与视角 → 光线与时间 → 材质与细节 → 镜头与景深 → 色调与风格 → 画幅比例。
3. 看得见的具体物件要写出来（材质、颜色、数量、位置关系）；看不见的不要编。
4. 有摄影感就写清焦段与光圈倾向（如 35mm、浅景深），有设计感就写清风格词（如包豪斯、极简、杂志封面）。
5. 长度 80~220 字，具体到可以直接拿去出图。
6. 不要写"高清""8K""杰作"这类空泛堆词，用描述代替形容词。
"""

REVERSE_USER = "请反推这张图：写出能复现它的提示词。"

_AGENT_RATIOS = {"auto", "1:1", "4:3", "3:4", "16:9", "9:16"}
_AGENT_RES = {1024, 1536, 2048, 4096}
_AGENT_BG = {"auto", "transparent", "opaque"}


def agent_context_text(ctx) -> str:
    """把前端传来的画布摘要压成几行纯文本，够模型指代就行。"""
    ctx = ctx if isinstance(ctx, dict) else {}
    lines = []
    canvas = ctx.get("canvas") or {}
    if canvas:
        bits = []
        if canvas.get("count") is not None:
            bits.append("画布上共 %s 张图" % canvas.get("count"))
        models = [str(x) for x in (canvas.get("models") or []) if x][:6]
        if models:
            bits.append("可用出图模型：" + " / ".join(models))
        if bits:
            lines.append("【画布】" + "；".join(bits))

    def one(tag, item):
        if not isinstance(item, dict) or not item.get("id"):
            return
        bits = ["id=" + str(item.get("id"))]
        if item.get("label"):
            bits.append("标签=" + str(item.get("label"))[:60])
        if item.get("size"):
            bits.append("尺寸=" + str(item.get("size"))[:24])
        if item.get("model"):
            bits.append("模型=" + str(item.get("model"))[:40])
        if item.get("marked"):
            bits.append("已标记")
        if item.get("prompt"):
            bits.append("原提示词=" + str(item.get("prompt"))[:300])
        lines.append("【%s】%s" % (tag, "；".join(bits)))

    one("当前选中", ctx.get("selected"))
    one("上一轮产物", ctx.get("last"))
    if not ctx.get("selected") and not ctx.get("last"):
        lines.append("【上下文】没有选中的图，也没有上一轮产物")

    settings = ctx.get("settings") or {}
    if isinstance(settings, dict) and settings:
        bits = []
        if settings.get("model"):
            bits.append("模型=" + str(settings.get("model"))[:40])
        if settings.get("ratio"):
            bits.append("比例=" + str(settings.get("ratio")))
        if settings.get("res"):
            bits.append("分辨率=" + str(settings.get("res")))
        if settings.get("refs"):
            bits.append("另挂参考图=%s 张" % settings.get("refs"))
        bg = str(settings.get("background") or "auto").strip().lower()
        if bg in ("transparent", "opaque"):
            bits.append("用户这句话要的背景=" + bg)
        bits.append("模型支持透明底=" + ("是" if settings.get("bgCap") else "否"))
        if bits:
            lines.append("【本次设置】" + "；".join(bits) +
                         "（用户没有明确说别的就照这个来）")
    return "\n".join(lines)


def agent_history_text(messages) -> str:
    """只带最近几轮，避免把整段会话塞进每次请求。"""
    rows = []
    for m in (messages or [])[-8:]:
        if not isinstance(m, dict):
            continue
        role = "用户" if m.get("role") == "user" else "助手"
        text = str(m.get("content") or "").strip()
        if text:
            rows.append("%s：%s" % (role, text[:1200]))
    return "\n".join(rows)


def parse_agent_action(text):
    """从模型输出里抠出 action。容忍 ```json 围栏和前后废话。"""
    s = str(text or "").strip()
    if not s:
        return None
    if s.startswith("```"):
        s = re.sub(r"^```[a-zA-Z]*\s*", "", s)
        s = re.sub(r"\s*```$", "", s).strip()
    i, j = s.find("{"), s.rfind("}")
    if i >= 0 and j > i:
        s = s[i:j + 1]
    try:
        obj = json.loads(s)
    except ValueError:
        return None
    if not isinstance(obj, dict):
        return None

    tool = str(obj.get("tool") or "").strip().lower()
    if tool not in ("generate", "edit", "esrgan", "reply"):
        return None
    args = obj.get("args") if isinstance(obj.get("args"), dict) else {}
    say = str(obj.get("say") or "").strip()[:240]

    if tool == "generate":
        prompt = str(args.get("prompt") or "").strip()
        if not prompt:
            return None
        ratio = str(args.get("ratio") or "auto").strip()
        if ratio not in _AGENT_RATIOS:
            ratio = "auto"
        try:
            res = int(args.get("res") or 2048)
        except (TypeError, ValueError):
            res = 2048
        if res not in _AGENT_RES:
            res = 2048
        bg = str(args.get("background") or "auto").strip().lower()
        if bg not in _AGENT_BG:
            bg = "auto"
        try:
            cnt = int(args.get("count") or 1)
        except (TypeError, ValueError):
            cnt = 1
        cnt = max(1, min(4, cnt))
        return {"tool": tool, "say": say,
                "args": {"prompt": prompt[:2000], "ratio": ratio, "res": res,
                         "background": bg, "count": cnt}}

    if tool == "esrgan":
        node_id = str(args.get("nodeId") or "").strip()
        if not node_id:
            return None
        try:
            scale = int(args.get("scale") or 4)
        except (TypeError, ValueError):
            scale = 4
        if scale not in (2, 4):
            scale = 4
        return {"tool": tool, "say": say,
                "args": {"nodeId": node_id[:64], "scale": scale}}

    if tool == "edit":
        node_id = str(args.get("nodeId") or "").strip()
        instruction = str(args.get("instruction") or "").strip()
        if not node_id or not instruction:
            return None
        ratio = str(args.get("ratio") or "auto").strip()
        if ratio not in _AGENT_RATIOS:
            ratio = "auto"
        try:
            res = int(args.get("res") or 0)
        except (TypeError, ValueError):
            res = 0
        if res not in _AGENT_RES:
            res = 0
        bg = str(args.get("background") or "auto").strip().lower()
        if bg not in _AGENT_BG:
            bg = "auto"
        return {"tool": tool, "say": say,
                "args": {"nodeId": node_id[:64], "instruction": instruction[:2000],
                         "ratio": ratio, "res": res, "background": bg}}

    body = str(args.get("text") or "").strip()
    if not body:
        return None
    return {"tool": "reply", "say": "", "args": {"text": body[:2400]}}


def _clean_chat_messages(messages, limit: int = 12) -> list:
    """规范化多轮对话消息列表（仅保留 user / assistant 文本），供文本聊天模式直接发送。"""
    out = []
    for m in (messages or [])[-limit:]:
        if not isinstance(m, dict):
            continue
        role = "assistant" if m.get("role") == "assistant" else "user"
        txt = str(m.get("content") or "").strip()
        if not txt:
            continue
        out.append({"role": role, "content": txt[:2400]})
    return out


def _build_openai_messages(system: str, user: str, images: list, messages=None) -> list:
    """构造 OpenAI 兼容 messages 数组：支持多轮 chat messages 或单轮 planner user 文本。"""
    out = [{"role": "system", "content": system}]
    hist = _clean_chat_messages(messages) if messages else []
    if hist:
        for i, m in enumerate(hist):
            if i == len(hist) - 1 and m["role"] == "user":
                content = polish_user_content(m["content"], images) if images else m["content"]
                out.append({"role": "user", "content": content})
            else:
                out.append({"role": m["role"], "content": m["content"]})
        if hist[-1]["role"] != "user" and user:
            content = polish_user_content(user, images) if images else user
            out.append({"role": "user", "content": content})
        return out
    ucontent = polish_user_content(user, images) if images else user
    out.append({"role": "user", "content": ucontent})
    return out


def _is_transient_conn_err(exc) -> bool:
    low = str(exc or "").lower()
    if isinstance(exc, (ConnectionResetError, BrokenPipeError)):
        return True
    keys = (
        "connection aborted", "connectionreseterror", "10054",
        "remotedisconnected", "remote end closed", "eof occurred",
        "broken pipe", "reset by peer", "connection reset",
    )
    return any(k in low for k in keys)


def _agent_net_message(pid: str, exc) -> str:
    label = (provider_spec(pid) or {}).get("label", pid)
    if _is_transient_conn_err(exc):
        return "与 %s 的连接被远端断开（已自动重试仍未恢复），请稍后再试或切换其他模型" % label
    return net_error_text(pid, exc)


def _agent_http_post(url: str, headers: dict, payload: dict, timeout, as_json: bool = False):
    """带瞬断（10054 / Connection aborted）与 429 短退避重试的 POST。返回 (resp, exc)。"""
    last_exc = None
    resp = None
    retried_429 = False
    for net_try in range(3):
        hdrs = dict(headers)
        if net_try > 0:
            # 强制新建连接，避免复用被远端半关闭的失效 keep-alive socket（Windows 10054 常见根因）
            hdrs["Connection"] = "close"
        try:
            if as_json:
                resp = requests.post(url, headers=hdrs, json=payload, timeout=timeout)
            else:
                resp = requests.post(url, headers=hdrs, data=json.dumps(payload), timeout=timeout)
            last_exc = None
        except requests.RequestException as exc:
            last_exc = exc
            if net_try < 2 and _is_transient_conn_err(exc):
                log("agent_http_post: transient connection error (%s), retry #%d" % (str(exc)[:100], net_try + 1))
                time.sleep(0.35 * (net_try + 1))
                continue
            return None, exc

        if resp is not None and resp.status_code == 429 and not retried_429:
            retried_429 = True
            wait_s = 1.0
            try:
                ra = (getattr(resp, "headers", None) or {}).get("Retry-After")
                if ra is not None:
                    wait_s = max(0.3, min(2.0, float(ra)))
            except (TypeError, ValueError):
                wait_s = 1.0
            log("agent_http_post: HTTP 429 rate-limited, brief retry after %.1fs" % wait_s)
            time.sleep(wait_s)
            continue
        return resp, None
    return resp, last_exc


def agent_chat(pid: str, key: str, model: str, system: str, user: str,
               plan=False, effort="std", images=None, messages=None,
               chat_mode: bool = False) -> dict:
    """规划/纯文本对话统一多模态文本调用。支持随对话附带缩略图、断连/429 重试、
    上游不支持识图时自动降级纯文本，以及推理思考模型预算自动升档与 <think> 清洗。"""
    started = time.time()
    spec = provider_spec(pid)
    imgs = list(images or [])[:2]
    if chat_mode:
        budget = {"fast": 1200, "std": 2048, "deep": 4096}.get(effort, 2048)
    else:
        budget = {"fast": 800, "std": 1400, "deep": 2400}.get(effort, 1400)
        if effort == "fast":
            system = system + "\n【思考强度·快速】只做最直接的判断，prompt 精简，不展开解释。"
        elif effort == "deep":
            system = system + ("\n【思考强度·深度】先在内部把主体、构图、光线、材质、氛围和必须保留的细节过一遍，"
                               "再写 prompt；prompt 要具体到可以直接出图。")

    if spec.get("customProvider"):
        return _cp_text_call(spec, key, model, system, user,
                             images=imgs, max_tokens=budget,
                             temperature=0.7 if chat_mode else 0.4,
                             messages=messages if chat_mode else None)

    if pid == "google":
        base = provider_spec("google")["base"]
        model = model or "gemini-4-hydrogen"
        used_imgs = list(imgs)
        cur_budget = budget
        resp, data, out = None, {}, ""
        hist = _clean_chat_messages(messages) if (chat_mode and messages) else []
        for attempt in range(3):
            if hist:
                contents = []
                for idx, m in enumerate(hist):
                    g_role = "model" if m["role"] == "assistant" else "user"
                    if idx == len(hist) - 1 and m["role"] == "user" and used_imgs:
                        parts = polish_google_parts("", m["content"], used_imgs)
                    else:
                        parts = [{"text": m["content"]}]
                    contents.append({"role": g_role, "parts": parts})
                payload = {
                    "systemInstruction": {"parts": [{"text": system}]},
                    "contents": contents,
                    "generationConfig": {"maxOutputTokens": cur_budget},
                }
            else:
                parts = polish_google_parts(system, user, used_imgs) if used_imgs else [{"text": system + "\n\n" + user}]
                payload = {
                    "contents": [{"role": "user", "parts": parts}],
                    "generationConfig": {"maxOutputTokens": cur_budget},
                }
            resp, exc = _agent_http_post(
                "%s/models/%s:generateContent" % (base, model),
                {"x-goog-api-key": key, "Content-Type": "application/json"},
                payload,
                timeout=(10, 90),
            )
            if exc is not None:
                if used_imgs and _is_transient_conn_err(exc):
                    used_imgs = []
                    continue
                return {"ok": False, "code": "network", "message": _agent_net_message(pid, exc),
                        "raw": str(exc)[:300]}
            if resp.status_code >= 400 and used_imgs and polish_image_rejected(resp):
                log("agent(google): model rejected images, retrying text-only")
                used_imgs = []
                continue
            if resp.status_code >= 400:
                break
            try:
                data = resp.json()
            except ValueError:
                return {"ok": False, "code": "server", "message": "接口返回的不是 JSON",
                        "raw": (resp.text or "")[:300]}
            parts_txt = []
            hit_max = False
            for cand in data.get("candidates") or []:
                if str(cand.get("finishReason") or "").upper() == "MAX_TOKENS":
                    hit_max = True
                for part in ((cand.get("content") or {}).get("parts") or []):
                    if part.get("thought") is True:
                        continue
                    if part.get("text"):
                        parts_txt.append(str(part["text"]))
            out = _clean_llm_text("".join(parts_txt))
            if out:
                break
            if attempt < 2 and (hit_max or cur_budget < 4096):
                cur_budget = min(4096, max(cur_budget * 2, 2400))
                log("agent(google/%s): empty text, retrying maxOutputTokens=%d" % (model, cur_budget))
                continue
            break
        if resp is None or resp.status_code >= 400:
            code, message = classify(resp.status_code, resp.text, pid) if resp is not None \
                else ("network", "没有可用的文本通道")
            return {"ok": False, "code": code, "message": message,
                    "status": getattr(resp, "status_code", 0),
                    "raw": ((resp.text or "")[:600] if resp is not None else "")}
        if not out:
            return {"ok": False, "code": "empty", "message": "模型没有返回正文（思考额度可能已耗尽，请重试或换个文本模型）",
                    "raw": (resp.text or "")[:300]}
        return {"ok": True, "text": out, "model": model,
                "imagesUsed": len(used_imgs),
                "latencyMs": int((time.time() - started) * 1000),
                "usage": data.get("usageMetadata") or {}}

    default_model = ("doubao-seed-2.1-lite" if pid == "seedream" else "gpt-6.2-sol")
    model = model or default_model
    if pid == "seedream":
        first = spec.get("plan_base") if plan else spec["base"]
        second = spec["base"] if plan else spec.get("plan_base")
        bases = [b for b in (first, second) if b]
    else:
        bases = [spec["base"]]

    used_imgs = list(imgs)
    resp, hit, data, out = None, "", {}, ""
    for base in bases:
        cur_budget = budget
        for attempt in range(3):
            msg_list = _build_openai_messages(system, user, used_imgs, messages=messages if chat_mode else None)
            payload = {
                "model": model,
                "messages": msg_list,
                "max_tokens": cur_budget,
                "stream": False,
            }
            resp, exc = _agent_http_post(
                base + "/chat/completions",
                {"Authorization": "Bearer " + key, "Content-Type": "application/json"},
                payload,
                timeout=(10, 90) if pid in ("google", "openai") else (12, 90),
            )
            if exc is not None:
                if used_imgs and _is_transient_conn_err(exc):
                    log("agent(%s): connection reset with images, retrying text-only" % pid)
                    used_imgs = []
                    continue
                return {"ok": False, "code": "network", "message": _agent_net_message(pid, exc),
                        "raw": str(exc)[:300]}
            if resp.status_code >= 400:
                if used_imgs and polish_image_rejected(resp):
                    log("agent(%s): model rejected images (%s), retrying text-only" % (pid, resp.status_code))
                    used_imgs = []
                    continue
                break
            try:
                data = resp.json()
            except ValueError:
                return {"ok": False, "code": "server", "message": "接口返回的不是 JSON",
                        "raw": (resp.text or "")[:300]}
            choices = data.get("choices") or (
                (data.get("data") or {}).get("choices") if isinstance(data.get("data"), dict) else None
            ) or [{}]
            choice = choices[0] if choices else {}
            msg = choice.get("message") or {}
            out = _clean_llm_text(_message_text(msg.get("content"))).strip()
            if out:
                hit = base
                break
            fr = choice.get("finish_reason") or ""
            if attempt < 2 and (fr == "length" or msg.get("reasoning_content")):
                cur_budget = min(4096, max(cur_budget * 2, 2400))
                log("agent(%s/%s): empty content (finish=%s), retrying max_tokens=%d" % (pid, model, fr, cur_budget))
                continue
            hit = base
            break
        if hit:
            break
        if resp is not None and resp.status_code in (401, 403, 404):
            log("agent: channel %s rejected (%s), trying next" % (base, resp.status_code))
            continue
        break
    if not hit or resp is None or resp.status_code >= 400:
        code, message = classify(resp.status_code, resp.text, pid) if resp is not None \
            else ("network", "没有可用的文本通道")
        return {"ok": False, "code": code, "message": message,
                "status": getattr(resp, "status_code", 0),
                "raw": ((resp.text or "")[:600] if resp is not None else "")}

    if not out:
        return {"ok": False, "code": "empty", "message": "模型没有返回正文（思考额度可能已耗尽，请重试或换个文本模型）",
                "raw": (resp.text or "")[:300]}
    return {"ok": True, "text": out, "model": data.get("model") or model,
            "imagesUsed": len(used_imgs),
            "latencyMs": int((time.time() - started) * 1000),
            "usage": data.get("usage") or {},
            "channel": "plan" if hit == spec.get("plan_base") else "standard"}


# --------------------------------------------------------------------------
# HTTP
# --------------------------------------------------------------------------
# 静态资源白名单：路径 -> 包内文件名。只放行前端页面和图标，其余一律 404。
STATIC_FILES = {
    "/canvas.html": "canvas.html",
    "/app.ico": "app.ico",
    "/favicon.ico": "app.ico",
    # v3.8.2：标题栏 / 左栏 / 顶栏三处标识用的是这张裁出来的彩色 ∞
    "/mark.png": "mark.png",
    # v3.9.5 · 实验区（节点工作流）：独立子页。必须和主页面同端口同源，
    # 否则 iframe 读不到同一份 localStorage（主题、画布 id 都要共用）。
    "/lab/": "lab/index.html",
    "/lab/index.html": "lab/index.html",
    "/lab/style.css": "lab/style.css",
    "/lab/app.js": "lab/app.js",
    "/lab/i18n.js": "lab/i18n.js",
    "/tokens.css": "tokens.css",
    "/audio.js": "audio.js",
}

# v3.7.4：技能预览图从内联 base64 改成 /art/ 外链。
# 页面体积 2.0MB -> 0.6MB，图片还能吃浏览器缓存；
# URL 带 ?v=<版本> 查询串，换版本自然失效，所以可以放心长缓存。
ART_DIR = "art"
ART_EXT = {".jpg", ".jpeg", ".png", ".webp"}
ART_CACHE = "public, max-age=604800"

# v3.11 · 离线双旗舰首页（同源 iframe /home/：表里世界 3D + Gemini风格，100% 离线零外链）
HOME_DIR = "home"
HOME_EXT = {".html", ".css", ".js", ".glb", ".sncry", ".woff2", ".jpg", ".jpeg", ".png", ".webp", ".svg"}
HOME_MIME = {
    ".html": "text/html",
    ".css": "text/css",
    ".js": "application/javascript",
    ".glb": "model/gltf-binary",
    ".sncry": "application/octet-stream",
    ".woff2": "font/woff2",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
}
HOME_CACHE = "public, max-age=86400"

# 单次请求体上限。20MB 参考图转 base64 约 27MB，再留一倍余量给蒙版和 JSON 结构。
MAX_BODY_BYTES = 64 * 1024 * 1024
# 本地超分输入上限（支持对已放大图二次超分）与流式原始文件导出上限（10K+ 无损 PNG 可超 100MB）
ESRGAN_BODY_LIMIT = 256 * 1024 * 1024
EXPORT_RAW_LIMIT = 1 * 1024 * 1024 * 1024


def _json_body_limit(req_path: str) -> int:
    if req_path in (
        "/api/esrgan", "/api/vectorize", "/api/save-zip",
        "/api/store/migrate/board", "/api/store/backup/apply-json",
    ) or req_path.startswith("/api/store/boards/"):
        return ESRGAN_BODY_LIMIT
    return MAX_BODY_BYTES


_CANVAS_STORE = {"path": "", "inst": None}


def _storage_mode() -> str:
    return (os.environ.get("SNC_STORAGE_MODE") or "sqlite").strip().lower()


def _reset_canvas_store() -> None:
    with _STATE_LOCK:
        inst = _CANVAS_STORE.get("inst")
        _CANVAS_STORE["inst"] = None
        _CANVAS_STORE["path"] = ""
    if inst is not None:
        try:
            inst.close()
        except Exception:
            pass


def _has_legacy_8000_idb() -> bool:
    wv = os.path.join(data_dir(), "webview", "EBWebView", "Default", "IndexedDB")
    for name in ("http_127.0.0.1_8000.indexeddb.leveldb", "http_localhost_8000.indexeddb.leveldb"):
        if os.path.isdir(os.path.join(wv, name)):
            return True
    return False


def canvas_store():
    """延迟初始化本地 SQLite WAL 存储；SNC_STORAGE_MODE=idb 时返回 None 走旧 IDB 回退。"""
    if _storage_mode() == "idb":
        return None
    db_path = os.path.join(data_dir(), "storage", "canvas.db")
    with _STATE_LOCK:
        if _CANVAS_STORE["inst"] is not None and _CANVAS_STORE["path"] == db_path:
            return _CANVAS_STORE["inst"]
        old = _CANVAS_STORE.get("inst")
        _CANVAS_STORE["inst"] = None
        _CANVAS_STORE["path"] = ""
    if old is not None:
        try:
            old.close()
        except Exception:
            pass
    try:
        import storage as _storage_mod
        inst = _storage_mod.CanvasStore(db_path)
    except Exception as exc:
        log("sqlite canvas_store init failed (%s), fallback to idb" % exc)
        return None
    with _STATE_LOCK:
        _CANVAS_STORE["inst"] = inst
        _CANVAS_STORE["path"] = db_path
    return inst


def _build_kv_boot_js(kv_map: dict, kv_migrated: bool, idb_migrated: bool = True) -> str:
    """生成 <head> 同步执行的 localStorage 水合 + 写回镜像脚本（<1ms 回环响应）。"""
    snap = json.dumps(kv_map or {}, ensure_ascii=False).replace("</", "<\\/")
    snap = snap.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    mig_flag = "true" if kv_migrated else "false"
    idb_flag = "true" if idb_migrated else "false"
    return (
        "(function(){\n"
        "  if(window.__SNC_KV_BOOTED) return; window.__SNC_KV_BOOTED = true;\n"
        "  var SNAP = " + snap + ";\n"
        "  var KV_MIG = " + mig_flag + ";\n"
        "  var IDB_MIG = " + idb_flag + ";\n"
        "  var origSet = Storage.prototype.setItem;\n"
        "  var origDel = Storage.prototype.removeItem;\n"
        "  var ls = null; try{ ls = window.localStorage; }catch(e){ return; }\n"
        "  if(!ls) return;\n"
        "  var keys = Object.keys(SNAP);\n"
        "  if(IDB_MIG && KV_MIG){\n"
        "    for(var i = 0; i < keys.length; i++){\n"
        "      try{ origSet.call(ls, keys[i], SNAP[keys[i]]); }catch(e){}\n"
        "    }\n"
        "    var stale = [];\n"
        "    try{\n"
        "      for(var s = 0; s < ls.length; s++){\n"
        "        var sk = ls.key(s);\n"
        "        if(sk && /^snc\\.[A-Za-z0-9._-]{1,120}$/.test(sk) && !Object.prototype.hasOwnProperty.call(SNAP, sk)) stale.push(sk);\n"
        "      }\n"
        "      for(var r = 0; r < stale.length; r++){ origDel.call(ls, stale[r]); }\n"
        "    }catch(e){}\n"
        "  } else if(keys.length){\n"
        "    for(var k = 0; k < keys.length; k++){\n"
        "      try{\n"
        "        if(IDB_MIG || ls.getItem(keys[k]) === null) origSet.call(ls, keys[k], SNAP[keys[k]]);\n"
        "      }catch(e){}\n"
        "    }\n"
        "  } else if(!KV_MIG){\n"
        "    var seed = {}, hasSeed = false;\n"
        "    try{\n"
        "      for(var j = 0; j < ls.length; j++){\n"
        "        var lk = ls.key(j);\n"
        "        if(lk && /^snc\\.[A-Za-z0-9._-]{1,120}$/.test(lk)){\n"
        "          var lv = ls.getItem(lk);\n"
        "          if(typeof lv === 'string'){ seed[lk] = lv; hasSeed = true; }\n"
        "        }\n"
        "      }\n"
        "    }catch(e){}\n"
        "    if(hasSeed){\n"
        "      try{\n"
        "        fetch('/api/store/kv', {method:'POST',headers:{'Content-Type':'application/json'},"
        "body:JSON.stringify({set:seed,del:[],markMigrated:true}),keepalive:true}).catch(function(){});\n"
        "      }catch(e){}\n"
        "    }\n"
        "  }\n"
        "  var pendSet = {}, pendDel = {}, timer = 0, paused = false;\n"
        "  function flush(syncKeep){\n"
        "    if(paused) return Promise.resolve(false);\n"
        "    if(timer){ clearTimeout(timer); timer = 0; }\n"
        "    var sKeys = Object.keys(pendSet), dKeys = Object.keys(pendDel);\n"
        "    if(!sKeys.length && !dKeys.length) return Promise.resolve(true);\n"
        "    var payload = {set: pendSet, del: dKeys};\n"
        "    pendSet = {}; pendDel = {};\n"
        "    return fetch('/api/store/kv', {\n"
        "      method: 'POST',\n"
        "      headers: {'Content-Type': 'application/json'},\n"
        "      body: JSON.stringify(payload),\n"
        "      keepalive: !!syncKeep\n"
        "    }).then(function(){ return true; }, function(){ return false; });\n"
        "  }\n"
        "  function sched(){\n"
        "    if(paused) return;\n"
        "    if(timer) clearTimeout(timer);\n"
        "    timer = setTimeout(function(){ flush(false); }, 250);\n"
        "  }\n"
        "  Storage.prototype.setItem = function(k, v){\n"
        "    origSet.apply(this, arguments);\n"
        "    if(!paused && this === ls && typeof k === 'string' && /^snc\\.[A-Za-z0-9._-]{1,120}$/.test(k)){\n"
        "      delete pendDel[k]; pendSet[k] = String(v); sched();\n"
        "    }\n"
        "  };\n"
        "  Storage.prototype.removeItem = function(k){\n"
        "    origDel.apply(this, arguments);\n"
        "    if(!paused && this === ls && typeof k === 'string' && /^snc\\.[A-Za-z0-9._-]{1,120}$/.test(k)){\n"
        "      delete pendSet[k]; pendDel[k] = 1; sched();\n"
        "    }\n"
        "  };\n"
        "  window.addEventListener('pagehide', function(){ flush(true); });\n"
        "  document.addEventListener('visibilitychange', function(){ if(document.hidden) flush(true); });\n"
        "  window.SNC_KV_FLUSH = function(){ return flush(true); };\n"
        "  window.SNC_KV_CANCEL = function(){ paused = true; if(timer){ clearTimeout(timer); timer = 0; } pendSet = {}; pendDel = {}; };\n"
        "})();\n"
    )


_ASTRO_SUN_CACHE: dict = {}
_ASTRO_CACHE_TTL = 86400.0
_ASTRO_CACHE_MAX = 256


def _astro_cache_put(key, ts: float, val: dict) -> None:
    with _STATE_LOCK:
        _ASTRO_SUN_CACHE[key] = (ts, val)
        if len(_ASTRO_SUN_CACHE) > _ASTRO_CACHE_MAX:
            oldest = sorted(_ASTRO_SUN_CACHE.items(), key=lambda kv: kv[1][0])[:len(_ASTRO_SUN_CACHE) - _ASTRO_CACHE_MAX]
            for old_k, _ in oldest:
                _ASTRO_SUN_CACHE.pop(old_k, None)


def _http_get_json(url: str, timeout: float = 6.0) -> dict:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": "InfiniteCanvas/3.16 (+offline-astro)",
            "Accept": "application/json",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", "replace")
    data = json.loads(raw)
    return data if isinstance(data, dict) else {}


def _iso_hhmm(s: str) -> str:
    if not s or "T" not in s:
        return ""
    part = s.split("T", 1)[1]
    return part[:5] if len(part) >= 5 else ""


def _astro_fetch_sun(lat_s: str, lon_s: str, date_s: str, tz_s: str = "auto") -> dict:
    """手动触发的公开天文源校准（主源 Open-Meteo，备源 Sunrise-Sunset.org，24h 内存缓存）。"""
    try:
        lat = float(lat_s)
        lon = float(lon_s)
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            raise ValueError("coord out of range")
    except Exception:
        return {"ok": False, "error": "坐标格式无效"}

    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_s or ""):
        date_s = time.strftime("%Y-%m-%d")

    ck = (round(lat, 2), round(lon, 2), date_s, tz_s)
    now = time.time()
    with _STATE_LOCK:
        hit = _ASTRO_SUN_CACHE.get(ck)
    if hit and (now - hit[0]) < _ASTRO_CACHE_TTL:
        out = dict(hit[1])
        out["cached"] = True
        return out

    # 主源：Open-Meteo（免费开源无 Key，含精确日出/日落/昼长 + 晚间云量）
    try:
        tz_q = _url_quote(tz_s or "auto", safe="")
        url1 = (
            "https://api.open-meteo.com/v1/forecast"
            "?latitude=%.4f&longitude=%.4f"
            "&daily=sunrise,sunset,daylight_duration"
            "&hourly=cloud_cover&timezone=%s"
            "&start_date=%s&end_date=%s"
        ) % (lat, lon, tz_q, date_s, date_s)
        d1 = _http_get_json(url1, timeout=6.0)
        daily = d1.get("daily") or {}
        sr = _iso_hhmm(((daily.get("sunrise") or [""])[0]) or "")
        ss = _iso_hhmm(((daily.get("sunset") or [""])[0]) or "")
        dl_sec = ((daily.get("daylight_duration") or [None])[0])
        cloud = None
        hourly = d1.get("hourly") or {}
        cc_list = hourly.get("cloud_cover") or []
        if len(cc_list) >= 21:
            eve = [c for c in cc_list[19:23] if isinstance(c, (int, float))]
            if eve:
                cloud = int(round(sum(eve) / len(eve)))
        if sr and ss:
            res = {
                "ok": True,
                "source": "Open-Meteo",
                "date": date_s,
                "sunrise": sr,
                "sunset": ss,
                "daylightMin": int(round(dl_sec / 60.0)) if isinstance(dl_sec, (int, float)) else None,
                "cloudCover": cloud,
                "cached": False,
            }
            _astro_cache_put(ck, now, res)
            return res
    except Exception:
        pass

    # 备源：Sunrise-Sunset.org（免费无 Key，返回 UTC ISO，附带民用晨昏蒙影）
    try:
        url2 = "https://api.sunrise-sunset.org/json?lat=%.4f&lng=%.4f&date=%s&formatted=0" % (lat, lon, date_s)
        d2 = _http_get_json(url2, timeout=6.0)
        r2 = d2.get("results") or {}
        if d2.get("status") == "OK" and r2.get("sunrise") and r2.get("sunset"):
            res = {
                "ok": True,
                "source": "Sunrise-Sunset",
                "date": date_s,
                "sunriseUtc": r2.get("sunrise"),
                "sunsetUtc": r2.get("sunset"),
                "civilDawnUtc": r2.get("civil_twilight_begin"),
                "civilDuskUtc": r2.get("civil_twilight_end"),
                "daylightMin": int(round((r2.get("day_length") or 0) / 60.0)) or None,
                "cloudCover": None,
                "cached": False,
            }
            _astro_cache_put(ck, now, res)
            return res
    except Exception:
        pass

    return {"ok": False, "error": "公开天文源暂不可达，已保留离线精确算核"}


def _astro_locate_ip() -> dict:
    """手动点击触发的免费 IP 城市级定位（ipwho.is 主源 + ipapi.co 备源）。"""
    for src, url in (("ipwho.is", "https://ipwho.is/"), ("ipapi.co", "https://ipapi.co/json/")):
        try:
            d = _http_get_json(url, timeout=6.0)
            if src == "ipwho.is" and d.get("success") is False:
                continue
            lat = d.get("latitude")
            lon = d.get("longitude")
            if not isinstance(lat, (int, float)) or not isinstance(lon, (int, float)):
                continue
            tz_obj = d.get("timezone")
            tz_id = tz_obj.get("id") if isinstance(tz_obj, dict) else (tz_obj if isinstance(tz_obj, str) else "")
            return {
                "ok": True,
                "source": src,
                "city": str(d.get("city") or d.get("region") or "").strip(),
                "region": str(d.get("region") or "").strip(),
                "country": str(d.get("country") or d.get("country_name") or "").strip(),
                "lat": round(float(lat), 4),
                "lon": round(float(lon), 4),
                "tz": tz_id,
            }
        except Exception:
            continue
    return {"ok": False, "error": "IP 定位源暂不可达，可直接在下方城市库中选择"}


class Handler(BaseHTTPRequestHandler):
    server_version = "snc-bridge/1.0"
    protocol_version = "HTTP/1.1"

    # ---- 基础输出 ----
    def log_message(self, fmt, *args):
        log("%s - %s" % (self.address_string(), fmt % args))

    def handle_one_request(self):
        """客户端中途断开（关窗、切画布 abort fetch）不该在日志里刷一屏 traceback。"""
        try:
            BaseHTTPRequestHandler.handle_one_request(self)
        except (ConnectionResetError, ConnectionAbortedError, BrokenPipeError):
            self.close_connection = True

    def _json(self, payload, status=200):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        if getattr(self, "close_connection", False):
            self.send_header("Connection", "close")
        self.end_headers()
        try:
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _file(self, path, cache="no-store"):
        try:
            with open(path, "rb") as fh:
                raw = fh.read()
        except OSError:
            self._json({"ok": False, "error": "not found"}, 404)
            return
        ext = os.path.splitext(path)[1].lower()
        ctype = HOME_MIME.get(ext) or mimetypes.guess_type(path)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        try:
            self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _read_json(self, limit=MAX_BODY_BYTES):
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0
        if length <= 0:
            return {}
        if length > limit:
            # 不读就走，连接会被关掉；do_POST 已经先回过 413 了
            return {}
        try:
            return json.loads(self.rfile.read(length).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}

    def _handle_save_raw(self):
        """POST /api/save-raw?name=...&ext=png&label=...：原始二进制流式导出，不经过 JSON/Base64。

        专治 4× 本地超分（如 10368×6976，PNG 体积 60–150MB）走 /api/save-file 时
        突破 64MB 请求上限报 413 以及主线程 JSON/Base64 拷贝卡顿的问题。
        先弹系统「另存为」再 1MB 分块落盘，内存峰值仅 1MB。
        """
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0
        if length <= 0:
            self._json({"ok": False, "error": "没有收到文件内容"})
            return
        qs = parse_qs(urlparse(self.path).query)
        name = ((qs.get("name") or ["导出.png"])[0] or "导出.png").strip()
        ext = ((qs.get("ext") or ["png"])[0] or "png").strip().lstrip(".").lower() or "png"
        label = ((qs.get("label") or ["PNG 图片"])[0] or "文件").strip()
        if not NATIVE_DIALOG:
            self._drain(length)
            self._json({"ok": False, "fallback": True, "error": "当前运行方式不支持系统另存为窗口"})
            return
        target = _save_dialog(name, ext, label)
        if target is None:
            self._drain(length)
            self._json({"ok": False, "fallback": True, "error": "系统对话框不可用"})
            return
        if target == "":
            self._drain(length)
            self._json({"ok": True, "canceled": True})
            return
        written = 0
        try:
            parent = os.path.dirname(target)
            if parent and not os.path.isdir(parent):
                os.makedirs(parent, exist_ok=True)
            with open(target, "wb") as fh:
                left = length
                while left > 0:
                    block = self.rfile.read(min(1 << 20, left))
                    if not block:
                        break
                    fh.write(block)
                    left -= len(block)
                    written += len(block)
        except OSError as exc:
            self.close_connection = True
            self._json({"ok": False, "error": "导出写盘失败：%s" % exc})
            return
        log("流式导出 %s (%d bytes)" % (target, written))
        self._json({"ok": True, "path": target, "bytes": written})

    # ---- v3.8.0 存档导出：原始字节流写盘 ----
    def _drain(self, length: int):
        """把没消费的请求体读掉，让客户端能正常收到响应而不是被 reset。"""
        left = max(0, int(length or 0))
        try:
            while left > 0:
                block = self.rfile.read(min(1 << 20, left))
                if not block:
                    break
                left -= len(block)
        except (OSError, ValueError):
            pass

    def _handle_backup_save(self):
        """POST /api/backup/save?name=<文件名>，请求体是 gzip 过的 .sncbak。

        先弹系统「另存为」再收流：用户取消就快速排空请求体并回 canceled，
        否则客户端会卡在「请求发完了却等不到响应」。
        """
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0
        if length <= 0:
            self._json({"ok": False, "error": "没有收到备份内容"})
            return
        qs = parse_qs(urlparse(self.path).query)
        name = (qs.get("name") or [""])[0]
        auto = (qs.get("auto") or [""])[0] == "1"
        if auto:
            target = backup_auto_target()
            if not target:
                self._drain(length)
                self._json({"ok": False, "error": "无法创建自动备份目录"})
                return
        else:
            ok, target = backup_dialog(name)
            if not ok:
                self._drain(length)
                self._json({"ok": False, "fallback": True, "error": target})
                return
            if target == "":
                self._drain(length)
                self._json({"ok": True, "canceled": True})
                return
        written = 0
        try:
            parent = os.path.dirname(target)
            if parent and not os.path.isdir(parent):
                os.makedirs(parent, exist_ok=True)
            with open(target, "wb") as fh:
                left = length
                while left > 0:
                    block = self.rfile.read(min(1 << 20, left))
                    if not block:
                        break
                    fh.write(block)
                    left -= len(block)
                    written += len(block)
        except OSError as exc:
            self.close_connection = True
            self._json({"ok": False, "error": "写备份失败：%s" % exc})
            return
        log("backup saved: %s (%d bytes)" % (target, written))
        self._json({"ok": True, "path": target, "bytes": written})

    def _is_same_local_url(self, raw_url: str, allow_path: bool = False) -> bool:
        try:
            parsed = urlparse(raw_url)
            scheme = (parsed.scheme or "").strip().lower()
            host = (parsed.hostname or "").strip().lower()
            port = parsed.port or (443 if scheme == "https" else 80)
        except ValueError:
            return False
        if parsed.username or parsed.password:
            return False
        if not allow_path and (parsed.path or parsed.query or parsed.fragment):
            return False
        want_port = getattr(self.server, "server_port", 0)
        return (
            scheme in ("http", "https")
            and host in ("127.0.0.1", "localhost", "::1")
            and (not want_port or port == want_port)
        )

    def _check_host_header(self) -> bool:
        """防御 DNS Rebinding：Host 头必须指向本机回环且端口匹配当前监听端口（禁 userinfo/路径）。"""
        raw_host = (self.headers.get("Host") or "").strip()
        if not raw_host:
            if (getattr(self, "request_version", "") or "").startswith("HTTP/1.1"):
                log("blocked missing Host header on HTTP/1.1 %s" % self.path)
                self.close_connection = True
                self._json({"ok": False, "code": "forbidden",
                            "error": "缺少 Host 请求头"}, 403)
                return False
            return True
        if "@" in raw_host or "/" in raw_host or "?" in raw_host or "#" in raw_host:
            ok = False
        else:
            ok = self._is_same_local_url("http://" + raw_host, allow_path=False)
        if not ok:
            log("blocked invalid Host header %r on %s" % (raw_host, self.path))
            self.close_connection = True
            self._json({"ok": False, "code": "forbidden",
                        "error": "拒绝非法 Host 请求"}, 403)
            return False
        return True

    def _check_origin_header(self) -> bool:
        """校验 Origin（若存在）必须是本机同端口 http/https，无 userinfo/路径。"""
        origin = (self.headers.get("Origin") or "").strip()
        if not origin:
            return True
        if not self._is_same_local_url(origin, allow_path=False):
            log("blocked cross-origin %s %s from %s" % (self.command, self.path, origin))
            self.close_connection = True
            self._json({"ok": False, "code": "forbidden",
                        "error": "拒绝跨站或跨端口请求"}, 403)
            return False
        return True

    # ---- v3.5.1 + v3.18.0 本地接口防护 ----
    def _api_guard(self) -> bool:
        """挡住跨站、跨端口与 DNS Rebinding 写请求。

        三道闸：Host 必须是本机+当前端口；Origin（若存在）必须是 http/https 本机+当前端口；
        带 body 的请求必须声明允许的 Content-Type 且不超上限。
        """
        if not self._check_host_header():
            return False
        if not self._check_origin_header():
            return False
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0
        req_path = urlparse(self.path).path
        # v3.8.0 · 存档导出是二进制流（gzip），不能套用 JSON 那条 64MB / application/json 的规则。
        # 单独给一套上限与类型白名单，跨站防护（Origin 必须本机）仍然生效。
        if req_path in ("/api/backup/save", "/api/store/backup/inspect", "/api/store/backup/import-raw"):
            if length > BACKUP_LIMIT:
                self.close_connection = True
                self._json({"ok": False, "code": "too_large",
                            "error": "备份超过 %dGB，请先精简画布再导出"
                                     % (BACKUP_LIMIT // (1024 ** 3))}, 413)
                return False
            btype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if length > 0 and btype not in ("application/gzip", "application/octet-stream", "application/json"):
                self.close_connection = True
                self._json({"ok": False, "code": "unsupported",
                            "error": "存档接口只接受 gzip 或二进制流"}, 415)
                return False
            return True
        if req_path == "/api/save-raw":
            if length > EXPORT_RAW_LIMIT:
                self.close_connection = True
                self._json({"ok": False, "code": "too_large",
                            "error": "导出文件超过 %dGB" % (EXPORT_RAW_LIMIT // (1024 ** 3))}, 413)
                return False
            rtype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            if length > 0 and rtype not in ("application/octet-stream", "image/png", "image/jpeg", "image/webp"):
                self.close_connection = True
                self._json({"ok": False, "code": "unsupported",
                            "error": "流式导出只接受二进制图像流"}, 415)
                return False
            return True
        body_limit = _json_body_limit(req_path)
        if length > body_limit:
            self.close_connection = True
            self._json({"ok": False, "code": "too_large",
                        "error": "请求体超过 %dMB，请减少参考图张数或图层数量"
                                 % (body_limit // 1048576)}, 413)
            return False
        ctype = (self.headers.get("Content-Type") or "").split(";")[0].strip().lower()
        if length > 0 and ctype != "application/json":
            self.close_connection = True
            self._json({"ok": False, "code": "unsupported",
                        "error": "Content-Type 必须是 application/json"}, 415)
            return False
        return True

    # ---- GET ----
    def do_GET(self):
        global LAST_PAGE_PING
        if not self._check_host_header():
            return
        path = urlparse(self.path).path
        if path.startswith("/api/") and not self._check_origin_header():
            return

        if path == "/api/health":
            env = env_map()
            _, model = load_env()
            resolved, _ = resolve_model(model)
            catalog = cached_catalog()
            states = [provider_state(pid, env) for pid in all_provider_ids(env)]
            ready = [s for s in states if s["configured"]]
            routes = load_routes(env)
            self._json({
                "ok": True,
                # v3.8.1：给「端口上跑的是不是本程序」一个明确标识。
                # 以前只能靠 backend=multi 猜，万一别的服务也回这个字段就误判。
                "app": "sensenova-canvas",
                "backend": "multi",
                "version": APP_VERSION,
                "port": PORT_INFO.get("got") or 0,
                "portWant": PORT_INFO.get("want") or 0,
                "portDrift": (bool(PORT_INFO.get("got"))
                              and PORT_INFO.get("got") != PORT_INFO.get("want")),
                "keyPresent": bool(ready),
                "key": (ready[0]["keys"][0]["mask"] if ready else ""),
                "defaultModel": model,
                "model": resolved or MODELS["fast"],
                "models": catalog["image"],
                "imageModels": catalog["image"],
                "textModels": catalog["text"],
                "defaultTextModel": default_text_model(catalog),
                "modelCount": len(catalog["raw"]),
                "catalogError": catalog["error"],
                "providers": states,
                "providersReady": [s["id"] for s in ready],
                "vtracer": _vtracer_available(),
                "platform": platform_os.platform_id(),
                "nativeDialog": bool(NATIVE_DIALOG),
                "routes": routes,
                "capabilities": {
                    "textToImage": True,
                    "referenceEdit": True,
                    "maxReferenceImages": 10,
                    "mask": any((s["image"][0].get("mask") if s["image"] else False)
                                for s in states),
                    "multiN": False,
                    "sizeAuto": True,
                    "promptPolish": True,
                    "outputFormats": list(OUTPUT_FORMATS),
                },
            })
            return

        if path == "/api/prompt-pack":
            # v3.8.30：提示词资产走服务端下发；静态 canvas.html 里不再含提示词正文。
            _send_pack(self, prompt_pack_json())
            return

        if path == "/api/prompt-pack-tw":
            # v3.12.12 · 繁体整包：结构同简体版，值转繁体（构建期生成，见 tools/gen_pack_i18n.py）
            _send_pack(self, prompt_pack_tw_json())
            return

        if path == "/api/prompt-pack-i18n":
            # v3.12.12 · 技能名 / 说明的 8 语言词条（指令正文不在里面，各语言都保持中文原文）
            _send_pack(self, prompt_pack_i18n_json())
            return

        if path == "/api/providers":
            self._json(providers_payload())
            return

        if path == "/api/models":
            want = ""
            query = self.path or ""
            if "?" in query:
                for pair in query.split("?", 1)[1].split("&"):
                    if pair.startswith("provider="):
                        want = pair.split("=", 1)[1].strip().lower()
            force = "refresh=1" in query
            if want and provider_spec(want):
                env = env_map()
                keys = load_keys(want, env)
                spec = provider_spec(want)
                probe = probe_provider(want, keys[0]["key"]) if keys else {"ok": False}
                self._json({
                    "ok": True,
                    "provider": want,
                    "image": [dict(i, provider=want, value="%s:%s" % (want, i["key"]))
                              for i in _merged_provider_list(want, "image")],
                    "text": [dict(i, provider=want, value="%s:%s" % (want, i["id"]))
                             for i in _merged_provider_list(want, "text")],
                    "total": len(probe.get("models") or []),
                    "error": "" if probe.get("ok") else (probe.get("message") or ""),
                })
                return
            catalog = fetch_catalog(sensenova_key(), force=force)
            self._json({
                "ok": True,
                "image": catalog["image"],
                "text": catalog["text"],
                "total": len(catalog["raw"]),
                "error": catalog["error"],
            })
            return

        if path == "/api/astro/sun":
            qs = parse_qs(urlparse(self.path).query or "")
            lat_s = (qs.get("lat") or [""])[0]
            lon_s = (qs.get("lon") or [""])[0]
            date_s = (qs.get("date") or [""])[0].strip()
            tz_s = (qs.get("tz") or ["auto"])[0].strip() or "auto"
            self._json(_astro_fetch_sun(lat_s, lon_s, date_s, tz_s))
            return

        if path == "/api/astro/locate":
            self._json(_astro_locate_ip())
            return

        # v2.6 · B2 / B3：更新通道与排障入口（仅用户点击时主动联网检查 GitHub Releases）
        if path == "/api/update/check":
            force_upd = "refresh=1" in (self.path or "")
            self._json(update_info(check_remote=True, force=force_upd))
            return
        if path == "/api/logs/open":
            # v3.8.6 安全修复：打开本地目录属于带副作用操作，禁止 GET（防止跨站 <img> 静默触发），请改用 POST
            self._json({"ok": False, "code": "method_not_allowed",
                        "error": "请使用 POST /api/logs/open"}, 405)
            return
        if path == "/api/logs/tail":
            self._json({"ok": True, "path": LOG_PATH, "text": log_tail()})
            return

        # ---- v3.18.0 · 本地 SQLite 权威存储（GET） ----
        if path == "/api/store/status":
            st = canvas_store()
            if st is None:
                self._json({"ok": True, "ready": False, "mode": "idb",
                            "idbMigrated": False, "kvMigrated": False,
                            "boardCount": 0, "hasLegacy8000Idb": False})
                return
            info = st.status(has_legacy_8000=_has_legacy_8000_idb())
            info["wantPort"] = PORT_INFO.get("want") or int(os.environ.get("SNC_WANT_PORT") or 8000)
            info["gotPort"] = PORT_INFO.get("got") or getattr(self.server, "server_port", 0)
            self._json(info)
            return
        if path == "/api/store/kv-boot.js":
            sfs = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
            ref = (self.headers.get("Referer") or "").strip()
            if (sfs and sfs not in ("same-origin", "none")) or (ref and not self._is_same_local_url(ref, allow_path=True)):
                log("blocked cross-origin XSSI on /api/store/kv-boot.js (sfs=%r ref=%r)" % (sfs, ref))
                self.close_connection = True
                self._json({"ok": False, "code": "forbidden", "error": "拒绝跨站或跨端口读取 kv-boot.js"}, 403)
                return
            st = canvas_store()
            if st is None:
                js = "/* snc storage mode: idb */\n"
            else:
                info = st.status()
                js = _build_kv_boot_js(
                    st.get_kv_all(),
                    info.get("kvMigrated", False),
                    idb_migrated=info.get("idbMigrated", False),
                )
            raw = js.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("Cross-Origin-Resource-Policy", "same-origin")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            try:
                self.wfile.write(raw)
            except (BrokenPipeError, ConnectionResetError):
                pass
            return
        if path == "/api/store/boards":
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            self._json({"ok": True, "boards": st.list_boards()})
            return
        if path.startswith("/api/store/boards/") and path.endswith("/chunks"):
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            bid = unquote(path[len("/api/store/boards/"):-len("/chunks")]).strip("/")
            self._json({"ok": True, "id": bid, "chunks": st.get_board_chunks(bid)})
            return
        if path in ("/api/store/items/skills", "/api/store/items/mcps"):
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            kind = path.rsplit("/", 1)[-1]
            self._json({"ok": True, "kind": kind, "items": st.list_items(kind)})
            return

        if path in ("/", "/index.html"):
            path = "/canvas.html"
        if path == "/canvas.html":
            LAST_PAGE_PING = time.time()

        # v3.5.1 · 只发前端真正会加载的文件。
        # 以前是把整个程序目录裸发出去：GET /.env 能拿到密钥密文和模型配置，
        # GET /server.py 能下到全部后端源码；配合 --host 0.0.0.0 等于局域网可读。
        # 页面里已经不再内联图片（v3.7.4 起预览图走 /art/），
        # 所以白名单就是「页面 + 图标 + art 目录」三样，别的一律 404。
        # 预览图：只认 art/ 下一层的图片，白名单扩展名 + realpath 前缀双重校验，
        # 挡住 /art/../../server.py 这类穿越。
        if path.startswith("/art/"):
            self._send_art(path[len("/art/"):])
            return
        if path == "/home" or path == "/home/":
            self._send_home("index.html")
            return
        if path.startswith("/home/"):
            self._send_home(path[len("/home/"):])
            return

        name = STATIC_FILES.get(path)
        if not name:
            self._json({"ok": False, "error": "not found"}, 404)
            return
        self._file(os.path.join(asset_dir(), name))

    def _send_art(self, name: str):
        """发 art 目录下的图片。

        v3.10 · 支持一层或多层子目录（首页图片在 art/home/ 下）。
        安全靠两重校验：① 名字里不许有 .. 或反斜杠；② realpath 必须仍在 art 目录内，
        所以 /art/../../server.py 这类穿越取不到文件。
        """
        bad = (not name) or ("\\" in name) or (".." in name) or name.startswith("/")
        if not bad:
            ext = os.path.splitext(name)[1].lower()
            base = os.path.realpath(os.path.join(asset_dir(), ART_DIR))
            target = os.path.realpath(os.path.join(base, name.replace("/", os.sep)))
            if ext in ART_EXT and target.startswith(base + os.sep):
                self._file(target, cache=ART_CACHE)
                return
        self._json({"ok": False, "error": "not found"}, 404)

    def _send_home(self, name: str):
        """发 home 目录下的离线双旗舰首页静态资产（双层目录穿越防护 + 扩展名白名单）。"""
        bad = (not name) or ("\\" in name) or (".." in name) or name.startswith("/")
        if not bad:
            ext = os.path.splitext(name)[1].lower()
            base = os.path.realpath(os.path.join(asset_dir(), HOME_DIR))
            target = os.path.realpath(os.path.join(base, name.replace("/", os.sep)))
            if ext in HOME_EXT and target.startswith(base + os.sep):
                cache = "no-store" if ext in (".html", ".css", ".js") else HOME_CACHE
                self._file(target, cache=cache)
                return
        self._json({"ok": False, "error": "not found"}, 404)

    # ---- POST ----
    def do_POST(self):
        path = urlparse(self.path).path
        if not self._api_guard():
            return
        # v3.8.0 · 存档导出走原始字节流（gzip），不能先按 JSON 解析。
        # 放在 _read_json 之前，否则几十 MB 的备份会被 json.loads 拒掉。
        if path == "/api/backup/save":
            self._handle_backup_save()
            return
        if path == "/api/store/backup/inspect":
            self._handle_store_backup_raw(import_mode=False)
            return
        if path == "/api/store/backup/import-raw":
            self._handle_store_backup_raw(import_mode=True)
            return
        # 原始图像二进制流式导出（支持 4× 本地超分 100MB+ 大图，零 JSON/Base64 拷贝）
        if path == "/api/save-raw":
            self._handle_save_raw()
            return
        body = self._read_json(_json_body_limit(path))

        # ---- v3.18.0 · 本地 SQLite 权威存储（POST） ----
        if path == "/api/store/kv":
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            b = body if isinstance(body, dict) else {}
            cnt = st.set_kv_batch(b.get("set") or {}, b.get("del") or [])
            if b.get("markMigrated"):
                st.mark_migrated("kv")
            self._json({"ok": True, "updated": cnt})
            return
        if path == "/api/store/migrate/board":
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            b = body if isinstance(body, dict) else {}
            wrote = st.migrate_board(b.get("meta") or {}, b.get("chunks") or [])
            self._json({"ok": True, "migrated": bool(wrote)})
            return
        if path == "/api/store/migrate/complete":
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            b = body if isinstance(body, dict) else {}
            st.mark_migrated(str(b.get("kind") or "all"))
            self._json({"ok": True})
            return
        if path == "/api/store/backup/export":
            self._handle_store_backup_export()
            return
        if path == "/api/store/backup/apply-json":
            st = canvas_store()
            if st is None:
                self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
                return
            res = st.import_backup_atomic(body if isinstance(body, dict) else {})
            self._json(res, 200 if res.get("ok") else 400)
            return

        # v2.7：导出走系统「另存为」，前端拿不到窗口就自动回退浏览器下载
        if path == "/api/save-file":
            self._json(save_export(body if isinstance(body, dict) else {}))
            return
        # v3.7.7：分层素材包一次另存为（ZIP）
        if path == "/api/save-zip":
            self._json(save_zip(body if isinstance(body, dict) else {}))
            return
        # v3.8.0 · 一键更新：下载解压 → 生成替换脚本（真正的替换在进程退出后由 .cmd 做）
        if path == "/api/update/download":
            self._json(update_download())
            return
        if path == "/api/update/apply":
            self._json(update_apply())
            return
        # v3.8.6 安全修复：打开日志目录走 POST + _api_guard 跨站防护
        if path == "/api/logs/open":
            self._json(open_logs_dir())
            return

        if path == "/api/config":
            self._handle_config(body)
            return
        if path == "/api/config/clear":
            self._handle_clear()
            return
        # v3.0 · 供应商卡片：加/删钥匙、改模型、改分流、测试连接
        if path == "/api/providers/key":
            self._handle_provider_key(body)
            return
        if path == "/api/providers/key/delete":
            self._handle_provider_key_delete(body)
            return
        if path == "/api/providers/model":
            self._handle_provider_model(body)
            return
        if path == "/api/providers/route":
            self._handle_provider_route(body)
            return
        if path == "/api/providers/test":
            self._handle_provider_test(body)
            return
        # Phase 1 · 自定义供应商 / 第三方套餐 / OpenCode
        if path == "/api/custom-providers/save":
            res = save_custom_provider(body if isinstance(body, dict) else {})
            self._json(res, 200 if res.get("ok") else 400)
            return
        if path == "/api/custom-providers/delete":
            res = delete_custom_provider(str((body or {}).get("id") or "").strip())
            self._json(res, 200 if res.get("ok") else 400)
            return
        if path == "/api/custom-providers/fetch-models":
            self._handle_cp_fetch_models(body if isinstance(body, dict) else {})
            return
        if path == "/api/custom-providers/test":
            self._handle_cp_test(body if isinstance(body, dict) else {})
            return
        if path == "/api/custom-providers/parse-opencode":
            res = _parse_opencode_snippet(str((body or {}).get("text") or ""))
            self._json(res, 200 if res.get("ok") else 400)
            return
        if path == "/api/verify":
            want = str(body.get("provider") or "").strip().lower()
            if provider_spec(want):
                keys = load_keys(want)
                if not keys:
                    self._json({"ok": False, "code": "missing",
                                "message": "尚未配置 %s 的密钥"
                                           % provider_spec(want)["label"]}, 200)
                    return
                res = probe_provider(want, keys[0]["key"])
                res["provider"] = want
                self._json(res)
                return
            # 老接口只认 SenseNova：绝不回落到第三方供应商 Key（防止把其他供应商 Key 发给 SenseNova）
            key = sensenova_key()
            if not key:
                self._json({"ok": False, "code": "missing",
                            "message": "尚未配置 SenseNova 的密钥"}, 200)
                return
            self._json(verify_key(key))
            return
        if path == "/api/models/check":
            self._json(check_all_models())
            return
        if path == "/api/models/discover":
            pid = self._provider_of(body)
            if pid:
                self._json(discover_provider_models(pid))
            return
        if path == "/api/models/custom/add":
            pid = self._provider_of(body)
            if pid:
                res = add_custom_model(
                    pid,
                    str(body.get("kind") or "image").strip().lower(),
                    str(body.get("id") or "").strip(),
                    str(body.get("label") or "").strip(),
                    str(body.get("badge") or "").strip(),
                )
                if res.get("ok"):
                    res.update(providers_payload())
                self._json(res)
            return
        if path == "/api/models/custom/del":
            pid = self._provider_of(body)
            if pid:
                res = del_custom_model(
                    pid,
                    str(body.get("kind") or "").strip().lower(),
                    str(body.get("id") or "").strip(),
                )
                if res.get("ok"):
                    res.update(providers_payload())
                self._json(res)
            return
        if path == "/api/generate":
            self._handle_generate(body)
            return
        if path == "/api/video":
            # v3.10 · 视频单独一条：同步等结果（Gemini 约 30s，火山要轮询几分钟），
            # 不跟图片共用 /api/generate，免得两边的超时与体积上限互相牵制。
            self._handle_video(body)
            return
        if path == "/api/polish":
            self._handle_polish(body)
            return
        if path == "/api/oracle/read":
            self._handle_oracle_read(body)
            return
        if path == "/api/agent/plan":
            self._handle_agent_plan(body)
            return
        # v3.15 · 助手语音输入：录音（WAV base64）→ 文字
        if path == "/api/voice/transcribe":
            self._handle_voice_transcribe(body)
            return
        # v3.11 · 反推提示词：一张图 → 一段可复现它的提示词
        if path == "/api/reverse":
            self._handle_reverse(body)
            return
        # v3.8.32 · 本地无损超分（Real-ESRGAN）
        if path == "/api/esrgan":
            self._handle_esrgan(body)
            return
        # Phase 4 · 离线免费位图转矢量 SVG（VTracer Rust 引擎）
        if path == "/api/vectorize":
            self._handle_vectorize(body)
            return

        self._json({"ok": False, "error": "not found"}, 404)

    # ---- PUT / DELETE（v3.18.0 SQLite 存储） ----
    def do_PUT(self):
        path = urlparse(self.path).path
        if not self._api_guard():
            return
        st = canvas_store()
        if st is None:
            self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
            return
        body = self._read_json(_json_body_limit(path))
        if path.startswith("/api/store/boards/"):
            bid = unquote(path[len("/api/store/boards/"):]).strip("/")
            b = body if isinstance(body, dict) else {}
            try:
                res = st.put_board(
                    bid,
                    b.get("meta") if isinstance(b.get("meta"), dict) else {},
                    b.get("chunks") if isinstance(b.get("chunks"), list) else [],
                    set(b.get("keep") or []),
                )
                self._json(res)
            except Exception as exc:
                self._json({"ok": False, "error": str(exc)}, 400)
            return
        if path in ("/api/store/items/skills", "/api/store/items/mcps"):
            kind = path.rsplit("/", 1)[-1]
            ok = st.save_item(kind, body if isinstance(body, dict) else {})
            self._json({"ok": ok}, 200 if ok else 400)
            return
        self._json({"ok": False, "error": "not found"}, 404)

    def do_DELETE(self):
        path = urlparse(self.path).path
        if not self._api_guard():
            return
        st = canvas_store()
        if st is None:
            self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
            return
        if path.startswith("/api/store/boards/"):
            bid = unquote(path[len("/api/store/boards/"):]).strip("/")
            self._json({"ok": True, "deleted": st.delete_board(bid)})
            return
        for kind in ("skills", "mcps"):
            prefix = "/api/store/items/%s/" % kind
            if path.startswith(prefix):
                iid = unquote(path[len(prefix):]).strip("/")
                self._json({"ok": True, "deleted": st.delete_item(kind, iid)})
                return
        self._json({"ok": False, "error": "not found"}, 404)

    def _handle_store_backup_export(self):
        st = canvas_store()
        if st is None:
            self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
            return
        qs = parse_qs(urlparse(self.path).query or "")
        auto = (qs.get("auto") or ["0"])[0] in ("1", "true", "yes")
        name = (qs.get("name") or ["无限画布存档.sncbak"])[0]
        if auto:
            target = backup_auto_target()
            if not target:
                self._json({"ok": False, "error": "无法创建自动备份目录"}, 500)
                return
        else:
            ok, target = backup_dialog(name)
            if not ok:
                self._json({"ok": False, "fallback": True, "error": target}, 200)
                return
            if not target:
                self._json({"ok": True, "canceled": True}, 200)
                return
        try:
            res = st.export_backup_stream(target, APP_VERSION)
            log("sqlite backup exported: %s (%d bytes, %d boards)"
                % (res.get("path"), res.get("bytes", 0), res.get("boards", 0)))
            self._json(res, 200)
        except Exception as exc:
            self._json({"ok": False, "error": "流式导出失败：%s" % exc}, 500)

    def _handle_store_backup_raw(self, import_mode: bool):
        st = canvas_store()
        if st is None:
            self._json({"ok": False, "error": "sqlite storage disabled"}, 503)
            return
        try:
            length = int(self.headers.get("Content-Length") or 0)
        except (TypeError, ValueError):
            length = 0
        if length <= 0 or length > BACKUP_LIMIT:
            self._json({"ok": False, "error": "无效的存档体积"}, 400)
            return
        root = os.path.join(data_dir(), "backups")
        os.makedirs(root, exist_ok=True)
        tmp = os.path.join(root, ".import-%d-%d.tmp" % (os.getpid(), threading.get_ident()))
        try:
            left = length
            with open(tmp, "wb") as fh:
                while left > 0:
                    chunk = self.rfile.read(min(1 << 20, left))
                    if not chunk:
                        break
                    fh.write(chunk)
                    left -= len(chunk)
            if left > 0:
                self._json({"ok": False, "error": "存档上传不完整"}, 400)
                return
            res = st.import_backup_file(tmp) if import_mode else st.inspect_backup_file(tmp)
            self._json(res, 200 if res.get("ok") else 400)
        except Exception as exc:
            self._json({"ok": False, "error": "处理存档失败：%s" % exc}, 500)
        finally:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass

    # ---- 供应商与密钥（v3.0）----
    def _provider_of(self, body):
        pid = str((body or {}).get("provider") or "").strip().lower()
        spec = provider_spec(pid)
        if not spec:
            self._json({"ok": False, "error": "未知供应商：%s" % (pid or "空")}, 400)
            return ""
        return pid

    def _handle_provider_key(self, body):
        pid = self._provider_of(body)
        if not pid:
            return
        spec = provider_spec(pid)
        key = str(body.get("key") or "").strip()
        label = str(body.get("label") or "").strip()[:24]
        if not key:
            self._json({"ok": False, "error": "API Key 不能为空"}, 400)
            return
        if any(ch.isspace() for ch in key):
            self._json({"ok": False, "error": "API Key 中包含空格或换行，请重新复制"}, 400)
            return
        # v3.7.6：输入框里显示的是「前 4 + 掩码 + 后 4」的预览，绝不能被当成真 Key 写进 .env
        if any(ch in key for ch in "•…") or "..." in key:
            self._json({"ok": False, "error": "这是脱敏预览，不是完整密钥，请重新粘贴"}, 400)
            return
        if len(key) < 16:
            self._json({"ok": False, "error": "API Key 长度不足，可能被截断了"}, 400)
            return
        warn = ""
        if spec.get("key_prefix") and not key.startswith(spec["key_prefix"]):
            warn = "%s 的密钥通常以 %s 开头，请确认没复制错" % (spec["label"],
                                                              spec["key_prefix"])
        try:
            action, item = add_key(pid, key, label)
        except OSError as exc:
            self._json({"ok": False, "error": "写入配置失败：%s" % exc}, 500)
            return
        if action == "full":
            self._json({"ok": False, "error": "每家最多 %d 把钥匙，先删一把再加" % KEY_SLOTS}, 400)
            return
        log("provider key %s (%s, %s)" % (pid, mask(key), action))
        self._json({"ok": True, "action": action, "provider": pid, "warn": warn,
                    "key": {"id": item["id"], "label": item["label"], "mask": mask(key)},
                    "state": provider_state(pid)})

    def _handle_provider_key_delete(self, body):
        pid = self._provider_of(body)
        if not pid:
            return
        key_id = str(body.get("keyId") or "").strip()
        try:
            slot = int(body.get("slot") or 0)
        except (TypeError, ValueError):
            slot = 0
        if not drop_key(pid, key_id, slot):
            self._json({"ok": False, "error": "没找到这把钥匙"}, 404)
            return
        log("provider key removed: %s %s" % (pid, key_id or slot))
        self._json({"ok": True, "provider": pid, "state": provider_state(pid)})

    def _handle_provider_model(self, body):
        pid = self._provider_of(body)
        if not pid:
            return
        want = str(body.get("model") or "").strip()
        entry = model_entry(pid, want)
        if not entry or (want and want not in (entry.get("key"), entry.get("id"))):
            self._json({"ok": False, "error": "没有这个图片模型：%s" % want}, 400)
            return
        env = env_map()
        env["SNC_MODEL_%s" % pid.upper()] = entry["key"]
        try:
            env_write(env)
        except OSError as exc:
            self._json({"ok": False, "error": "写入配置失败：%s" % exc}, 500)
            return
        self._json({"ok": True, "provider": pid, "defaultImage": entry["key"],
                    "state": provider_state(pid)})

    def _handle_provider_route(self, body):
        try:
            routes = save_routes(body.get("routes") or {})
        except OSError as exc:
            self._json({"ok": False, "error": "写入配置失败：%s" % exc}, 500)
            return
        self._json({"ok": True, "routes": routes})

    def _handle_provider_test(self, body):
        pid = self._provider_of(body)
        if not pid:
            return
        env = env_map()
        keys = load_keys(pid, env)
        if not keys:
            self._json({"ok": False, "code": "missing",
                        "error": "还没配置 %s 的密钥" % provider_spec(pid)["label"]}, 200)
            return
        rows = []
        first_models = None
        channel = ""
        note = ""
        for item in keys:
            res = probe_provider(pid, item["key"])
            if first_models is None and res.get("ok"):
                first_models = res.get("models") or []
                channel = res.get("channel") or ""
                note = res.get("message") or ""
            rows.append({"id": item["id"], "mask": item["mask"],
                         "ok": bool(res.get("ok")),
                         "code": res.get("code") or "",
                         "message": res.get("message") or "",
                         "suggest": res.get("suggest"),
                         "models": len(res.get("models") or [])})
        good = [r for r in rows if r["ok"]]
        if good:
            # 模型列表复用刚探到的结果，别再打一次接口（原来这里重复探测，按钮要多等一倍时间）
            self._json({"ok": True, "provider": pid,
                        "label": provider_spec(pid)["label"],
                        "models": first_models or [],
                        "channel": channel,          # "plan" = Agent Plan 套餐通道
                        "message": note,
                        "keys": rows})
            return
        first = rows[0]
        payload = {"ok": False, "code": first.get("code") or "auth", "provider": pid,
                   "error": first["message"] or "鉴权失败", "keys": rows}
        if first.get("suggest"):
            payload["suggest"] = first["suggest"]
        self._json(payload)

    # ---- 配置（老接口：等价于给 SenseNova 写入第一把钥匙）----
    def _handle_config(self, body):
        key = str(body.get("apiKey") or "").strip()
        model = str(body.get("model") or "fast").strip()

        if not key:
            self._json({"ok": False, "error": "API Key 不能为空"}, 400)
            return
        if any(ch.isspace() for ch in key):
            self._json({"ok": False, "error": "API Key 中包含空格或换行，请重新复制"}, 400)
            return
        if len(key) < 24:
            self._json({"ok": False, "error": "API Key 长度不足，可能被截断了"}, 400)
            return

        # 旧版本存过 "flash"（对应 sensenova-6.8-flash，图片接口 404），这里顺手纠正
        _, model_error = resolve_model(model)
        if model_error:
            log("config model %r not usable, falling back to fast" % model)
            model = "fast"

        env = env_map()
        env[_slot("sensenova", 1, "ENC")] = _encrypt_secret(key)
        env[_slot("sensenova", 1, "NAME")] = env.get(_slot("sensenova", 1, "NAME")) or "主账号"
        env["SNC_MODEL_SENSENOVA"] = model
        try:
            env_write(env)
        except OSError as exc:
            self._json({"ok": False, "error": "写入配置失败：%s" % exc}, 500)
            return

        log("config saved (sensenova key %s, model %s)" % (mask(key), model))
        self._json({"ok": True, "provider": "sensenova", "key": mask(key), "model": model,
                    "state": provider_state("sensenova")})

    def _cp_resolve_draft(self, body: dict):
        proto = str(body.get("protocol") or "openai_compat").strip().lower()
        if proto not in CUSTOM_PROTOCOLS:
            return None, "", "不支持的接口协议"
        base_raw = str(body.get("baseRaw") or body.get("base") or "").strip()
        norm_base, raw_exact, err = _normalize_cp_base(base_raw, proto)
        if err:
            return None, "", err
        headers_clean, herr = _sanitize_cp_headers(body.get("headers"))
        if herr:
            return None, "", herr
        raw_key = str(body.get("apiKey") or "").strip()
        key = ""
        if raw_key and not (any(ch in raw_key for ch in "•…") or "..." in raw_key):
            key = raw_key
        elif body.get("id"):
            saved_keys = load_keys(str(body.get("id") or "").strip().lower())
            if saved_keys:
                key = saved_keys[0].get("key") or ""
        host = urlparse(norm_base).hostname or ""
        key_opt = bool(body.get("keyOptional")) or _is_loopback_host(host) or str(body.get("preset") or "") == "ollama"
        spec = {
            "label": str(body.get("label") or "自定义通道").strip() or "自定义通道",
            "protocol": proto,
            "base": norm_base,
            "baseRaw": base_raw,
            "rawExact": raw_exact,
            "headers": headers_clean,
            "rawModels": _parse_cp_models(body.get("models")),
            "keyOptional": key_opt,
            "customProvider": True,
        }
        return spec, key, ""

    def _handle_cp_fetch_models(self, body: dict):
        spec, key, err = self._cp_resolve_draft(body)
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        res = _fetch_custom_models(spec["base"], key, spec["protocol"],
                                   spec["headers"], raw_exact=spec["rawExact"])
        self._json(res, 200)

    def _handle_cp_test(self, body: dict):
        spec, key, err = self._cp_resolve_draft(body)
        if err:
            self._json({"ok": False, "error": err}, 400)
            return
        res = _probe_custom_provider(spec, key)
        self._json(res, 200)

    def _handle_clear(self):
        """清除所有供应商的密钥（分流与模型选择保留）。"""
        env = env_map()
        removed = 0
        for name in list(env.keys()):
            if name.startswith("SNC_KEY_") or name.startswith("SNC_CP_") or name in (
                "SENSENOVA_API_KEY", "SENSENOVA_API_KEY_ENC",
            ):
                env.pop(name, None)
                removed += 1
        try:
            env_write(env)
        except OSError as exc:
            self._json({"ok": False, "error": "清除失败：%s" % exc}, 500)
            return
        log("config cleared (%d entries)" % removed)
        self._json({"ok": True, "removed": removed, "providers": providers_payload(env)})

    # ---- Phase 4 · 占卜 AI 深度解签 ----
    def _handle_oracle_read(self, body):
        card_title = str((body or {}).get("cardTitle") or "").strip()[:160]
        if not card_title:
            self._json({"ok": False, "code": "bad_request", "error": "Missing cardTitle"}, 400)
            return
        card_sub = str(body.get("cardSub") or "").strip()[:160]
        realm = "inner" if str(body.get("realm") or "") == "inner" else "surface"
        oracle_type = str(body.get("oracleType") or ("liuyao" if realm == "inner" else "tarot")).strip().lower()[:24]
        chart_summary = str(body.get("chartSummary") or "").strip()[:2400]
        orientation = str(body.get("orientation") or "").strip()[:80]
        keywords = str(body.get("keywords") or "").strip()[:200]
        omen = str(body.get("omen") or "").strip()[:600]
        question = str(body.get("question") or "").strip()[:300]
        lang = str(body.get("lang") or "zh-CN").strip()
        lang_name = ORACLE_LANG_NAMES.get(lang, "English")

        env = env_map()
        routes = load_routes(env)
        target = routes.get("polish") or DEFAULT_ROUTES["polish"]
        pid, t_model = (target.split(":", 1) + [""])[:2]
        if not provider_spec(pid):
            pid, t_model = "", ""

        def _usable_key(p_id):
            sp = provider_spec(p_id)
            if not sp:
                return None
            ks = load_keys(p_id, env)
            if ks:
                return ks[0]["key"]
            if sp.get("customProvider") and _is_loopback_host(sp.get("base") or ""):
                return ""
            return None

        chosen_key = _usable_key(pid) if pid and _merged_provider_list(pid, "text") else None
        if chosen_key is None:
            for cand in all_provider_ids(env):
                if not _merged_provider_list(cand, "text"):
                    continue
                k = _usable_key(cand)
                if k is not None:
                    pid = cand
                    t_model = (_merged_provider_list(pid, "text") or [{}])[0].get("id", "")
                    chosen_key = k
                    break
        if chosen_key is None:
            self._json({"ok": False, "code": "no_text_key",
                        "error": "No text provider key configured"}, 400)
            return

        entry = text_entry(pid, t_model)
        model_id = entry.get("id") or t_model
        plan = bool(entry.get("plan"))

        if oracle_type == "liuyao":
            system_prompt = (
                "You are a classical I Ching & Jing Fang Six-Line (六爻纳甲) literary curator for Infinite Canvas. "
                "Interpret the primary/changed/mutual hexagrams, World/Response (世应), moving lines, Six Relations & Six Spirits, "
                "and Zhu Xi's line-use focus as refined cultural contemplation. Respond strictly in %s. "
                "Keep it concise (180-280 CJK characters or 160-240 words) in 3 short paragraphs: "
                "1) Hexagram Structure & Moving-Line Shift; 2) Nuanced Reflection on the Question; "
                "3) Grounded Creative & Mindful Action. Never make fatalistic medical, legal, or financial predictions."
                % lang_name
            )
        elif oracle_type == "meihua":
            system_prompt = (
                "You are a classical Meihua Yishu (梅花易数) literary curator for Infinite Canvas. "
                "Interpret the Primary → Mutual → Changed progression, Body vs. Use (体用五行生克), and monthly seasonal Qi "
                "as poetic cultural contemplation. Respond strictly in %s in 3 concise paragraphs (180-280 CJK chars / 160-240 words). "
                "Never make fatalistic medical, legal, or financial predictions."
                % lang_name
            )
        elif oracle_type == "omikuji":
            system_prompt = (
                "You are a refined Japanese cultural curator interpreting traditional Omikuji, Rokuyō, and Nine Star Ki "
                "as poetic contemplation. Respond strictly in %s in 3 concise paragraphs (160-240 words / 180-260 CJK chars). "
                "Never make fatalistic medical, legal, or financial predictions."
                % lang_name
            )
        elif oracle_type == "saju":
            system_prompt = (
                "You are a refined East Asian Four-Pillars (사주 만세력 / 四柱) cultural curator reflecting on elemental balance, "
                "Day Master temperament, Ten Gods, and cyclical rhythms as creative self-reflection. Respond strictly in %s "
                "in 3 concise paragraphs (180-260 words / 200-280 CJK chars). "
                "Never make fatalistic medical, legal, or financial predictions."
                % lang_name
            )
        elif oracle_type == "tarot_spread":
            system_prompt = (
                "You are a master Rider-Waite-Smith Tarot curator for Infinite Canvas interpreting a multi-card spread "
                "(3-Card, 5-Card Cross, or 10-Card Celtic Cross) as cohesive cultural contemplation. "
                "Synthesize the interplay between positions (especially Present vs. Crossing, Foundation vs. Crown, "
                "elemental dignity across Fire/Water/Air/Earth, and Major vs. Minor Arcana cadence) rather than listing cards mechanically. "
                "Respond strictly in %s in 3-4 concise paragraphs (220-320 words / 240-340 CJK chars): "
                "1) Core Tension & Elemental Rhythm; 2) Narrative Arc from Root to Near Future; "
                "3) Synthesis & Mindful Creative Direction. "
                "Never make fatalistic medical, legal, or financial predictions."
                % lang_name
            )
        else:
            system_prompt = (
                "You are a refined literary curator for Infinite Canvas, interpreting Tarot arcana and I Ching hexagrams "
                "as poetic cultural contemplation and creative reflection. Respond strictly in %s. Keep the reading concise "
                "(160-240 words or 180-280 CJK characters), structured into 3 short paragraphs: "
                "1) Core Symbol & Mood; 2) Reflection on the User's Question or Inner Rhythm; "
                "3) Mindful Aesthetic & Creative Takeaway. "
                "Maintain an elegant, grounded, museum-curator tone. Never make fatalistic medical, legal, or financial predictions."
                % lang_name
            )
        user_lines = [
            "System: %s | Realm: %s" % (oracle_type, "I Ching / Nocturnal" if realm == "inner" else "Tarot / Diurnal"),
            "Card: %s%s" % (card_title, (" (%s)" % card_sub) if card_sub else ""),
        ]
        if orientation:
            user_lines.append("Orientation / Shift: %s" % orientation)
        if keywords:
            user_lines.append("Keywords: %s" % keywords)
        if chart_summary:
            user_lines.append("Chart / Spread Structure:\n%s" % chart_summary)
        if omen:
            user_lines.append("Traditional Text: %s" % omen)
        if question:
            user_lines.append("User Question: %s" % question)
        else:
            user_lines.append("User Question: General creative inspiration for today.")
        user_prompt = "\n".join(user_lines)

        result = oracle_read_with(pid, chosen_key, model_id, system_prompt, user_prompt, plan=plan)
        if result.get("ok"):
            result["provider"] = pid
            log("oracle read ok: %s/%s %dms" % (pid, result.get("model"), result.get("latencyMs", 0)))
            self._json(result, 200)
        else:
            self._json(result, 502)

    # ---- 提示词润色 ----
    def _handle_polish(self, body):
        text = str(body.get("text") or "").strip()
        if not text:
            self._json({"ok": False, "code": "bad_request", "error": "先写一句要润色的内容"}, 400)
            return
        if len(text) > 2000:
            text = text[:2000]

        context = str(body.get("context") or "").strip()[:200]
        env = env_map()
        routes = load_routes(env)
        target = routes.get("polish") or DEFAULT_ROUTES["polish"]
        pid, t_model = (target.split(":", 1) + [""])[:2]

        want = str(body.get("provider") or "").strip().lower()
        if provider_spec(want):
            pid = want
        elif not provider_spec(pid):
            pid = "sensenova"
            t_model = ""

        keys = load_keys(pid, env)
        if not keys:
            # 润色分流指向的那家没配钥匙时，退到任何一家已配置且有文本模型的，别让用户卡在润色上
            for fallback in all_provider_ids(env):
                if fallback == pid:
                    continue
                if not _merged_provider_list(fallback, "text"):
                    continue
                keys = load_keys(fallback, env)
                if keys:
                    pid = fallback
                    t_model = (_merged_provider_list(pid, "text") or [{}])[0].get("id", "")
                    break
        if not keys:
            self._json({"ok": False, "code": "missing",
                        "error": "尚未配置任何密钥：设置 → 大模型调用 里填一把"}, 400)
            return

        model = str(body.get("model") or "").strip() or t_model
        entry = text_entry(pid, model)
        model_id = entry.get("id") or model

        # v3.7.5：润色由图 + 文一起进模型。清单里明确标了 vision=False 的
        # （GLM-5.3、DeepSeek V4 Flash/Pro 等）直接走纯文本，别浪费一次 400；
        # 没标的一律先带图发，上游不认图再由 polish_* 自动降级重发。
        images = clean_polish_images(body)
        if entry.get("vision") is False:
            images = []
        plan = bool(entry.get("plan"))

        if pid == "sensenova":
            result = polish_prompt(keys[0]["key"], text, model_id, context, images)
        else:
            result = polish_with(pid, keys[0]["key"], model_id, text, context,
                                 images, plan)

        if result.get("ok"):
            result["provider"] = pid
            result["imagesUsed"] = int(result.get("imagesUsed") or 0)
            result["vision"] = result["imagesUsed"] > 0
            log("polish ok: %s/%s %dms %d chars %d images" %
                (pid, result.get("model"), result.get("latencyMs", 0),
                 len(result.get("text", "")), result["imagesUsed"]))
            self._json(result)
            return

        log("polish failed: %s %s %s" % (pid, result.get("code"), result.get("message")))
        self._json({"ok": False, "code": result.get("code", "unknown"),
                    "provider": pid,
                    "error": result.get("message") or "润色失败"}, 200)

    # ---- Agent 规划 ----
    def _handle_reverse(self, body):
        """一张图 → 一段能复现它的提示词。
        走的是「设置 → 大模型调用」里的文本通道（polish 路由），不占生图额度。"""
        env = env_map()
        routes = load_routes(env)
        target = routes.get("polish") or DEFAULT_ROUTES["polish"]
        pid, t_model = (str(target).split(":", 1) + [""])[:2]

        want = str(body.get("model") or "").strip()
        if ":" in want:
            wp, wm = want.split(":", 1)
            if provider_spec(wp):
                pid, t_model = wp, wm
        elif want:
            t_model = want

        keys = load_keys(pid, env)
        if not keys:
            for fallback in all_provider_ids(env):
                if fallback == pid:
                    continue
                if not _merged_provider_list(fallback, "text"):
                    continue
                keys = load_keys(fallback, env)
                if keys:
                    pid = fallback
                    t_model = (_merged_provider_list(pid, "text") or [{}])[0].get("id", "")
                    break
        if not keys:
            self._json({"ok": False, "code": "missing",
                        "error": "尚未配置任何密钥：设置 → 大模型调用 里填一把"}, 400)
            return

        images = clean_polish_images(body)[:1]
        if not images:
            self._json({"ok": False, "code": "bad_request", "error": "没有收到图片"}, 400)
            return

        entry = text_entry(pid, t_model)
        model_id = entry.get("id") or t_model
        if entry.get("vision") is False:
            # 老实说清楚，不要让用户以为是"反推失败"
            self._json({"ok": False, "code": "no_vision", "provider": pid,
                        "error": "当前文本通道「%s」不支持看图，换一个支持图片输入的模型"
                                 "（设置 → 大模型调用）" % (entry.get("label") or model_id)}, 200)
            return

        result = agent_chat(pid, keys[0]["key"], model_id, REVERSE_SYSTEM, REVERSE_USER,
                            bool(entry.get("plan")), "deep", images)
        if not result.get("ok"):
            log("reverse failed: %s %s %s" % (pid, result.get("code"), result.get("message")))
            self._json({"ok": False, "code": result.get("code", "unknown"),
                        "provider": pid,
                        "error": result.get("message") or "反推失败"}, 200)
            return

        text = (result.get("text") or "").strip()
        if not text:
            self._json({"ok": False, "code": "empty", "provider": pid,
                        "error": "模型没有返回内容，再试一次"}, 200)
            return

        self._json({"ok": True, "text": text, "provider": pid, "model": model_id,
                    "latencyMs": result.get("latencyMs") or 0})

    def _handle_agent_plan(self, body):
        env = env_map()
        routes = load_routes(env)
        target = routes.get("polish") or DEFAULT_ROUTES["polish"]
        pid, t_model = (str(target).split(":", 1) + [""])[:2]

        # 前端可以指定规划/聊天模型（"provider:model"），也可以只给 model id
        want = str(body.get("model") or "").strip()
        if ":" in want:
            wp, wm = want.split(":", 1)
            if provider_spec(wp):
                pid, t_model = wp, wm
        elif want:
            t_model = want

        def _usable_key(p_id):
            sp = provider_spec(p_id)
            if not sp:
                return None
            ks = load_keys(p_id, env)
            if ks:
                return ks[0]["key"]
            if sp.get("customProvider") and _is_loopback_host(sp.get("base") or ""):
                return ""
            return None

        chosen_key = _usable_key(pid)
        if chosen_key is None:
            for fallback in all_provider_ids(env):
                if fallback == pid:
                    continue
                if not _merged_provider_list(fallback, "text"):
                    continue
                k = _usable_key(fallback)
                if k is not None:
                    pid = fallback
                    t_model = (_merged_provider_list(pid, "text") or [{}])[0].get("id", "")
                    chosen_key = k
                    break
        if chosen_key is None:
            self._json({"ok": False, "code": "missing",
                        "error": "尚未配置任何密钥：设置 → 模型与密钥 里填一把"}, 400)
            return

        entry = text_entry(pid, t_model)
        model_id = entry.get("id") or t_model
        plan = bool(entry.get("plan"))
        effort = str(body.get("effort") or "std").strip().lower()
        if effort not in ("fast", "std", "deep"):
            effort = "std"
        mode = str(body.get("mode") or "plan").strip().lower()
        is_chat = (mode == "chat")

        raw_msgs = body.get("messages") if isinstance(body.get("messages"), list) else []
        images = clean_polish_images(body)[:2]
        if entry.get("vision") is False:
            images = []

        if is_chat:
            chat_msgs = _clean_chat_messages(raw_msgs, limit=14)
            if not chat_msgs:
                self._json({"ok": False, "code": "bad_request", "error": "先写一句话"}, 400)
                return
            user_last = chat_msgs[-1]["content"]
            result = agent_chat(
                pid, chosen_key, model_id, AGENT_CHAT_SYSTEM, user_last,
                plan=plan, effort=effort, images=images, messages=chat_msgs, chat_mode=True,
            )
            if not result.get("ok"):
                log("agent chat failed: %s/%s %s %s" %
                    (pid, model_id, result.get("code"), result.get("message")))
                self._json({"ok": False, "code": result.get("code", "unknown"),
                            "provider": pid, "model": model_id,
                            "error": result.get("message") or "回复失败",
                            "raw": result.get("raw") or ""}, 200)
                return
            reply_txt = _clean_llm_text(result.get("text") or "").strip()
            if not reply_txt:
                self._json({"ok": False, "code": "empty", "provider": pid, "model": model_id,
                            "error": "模型没有返回正文，请重试或换个文本模型",
                            "raw": ""}, 200)
                return
            action = {"tool": "reply", "say": "", "args": {"text": reply_txt[:6000]}}
        else:
            user = agent_context_text(body.get("context"))
            history = agent_history_text(raw_msgs)
            if history:
                user = user + "\n\n【对话】\n" + history if user else "【对话】\n" + history
            if not user.strip():
                self._json({"ok": False, "code": "bad_request", "error": "先写一句话"}, 400)
                return
            result = agent_chat(
                pid, chosen_key, model_id, AGENT_SYSTEM, user,
                plan=plan, effort=effort, images=images, chat_mode=False,
            )
            if not result.get("ok"):
                log("agent plan failed: %s %s %s" %
                    (pid, result.get("code"), result.get("message")))
                self._json({"ok": False, "code": result.get("code", "unknown"),
                            "provider": pid, "model": model_id,
                            "error": result.get("message") or "规划失败",
                            "raw": result.get("raw") or ""}, 200)
                return

            action = parse_agent_action(result.get("text"))
            if not action:
                plain = _clean_llm_text(result.get("text") or "").strip()
                # 若模型直接给出了自然语言回答而非工具 JSON，容错按 reply 返回，不再丢弃正常回复
                if plain and not re.match(r'^\{?\s*"tool"\s*:', plain):
                    action = {"tool": "reply", "say": "", "args": {"text": plain[:4000]}}
                else:
                    log("agent plan unparsable: %s" % str(result.get("text"))[:160])
                    self._json({"ok": False, "code": "parse", "provider": pid, "model": model_id,
                                "error": "没能理解这句话，按原话直接生成",
                                "raw": str(result.get("text"))[:400]}, 200)
                    return

        log("agent %s ok: %s/%s %dms tool=%s imgs=%d" %
            ("chat" if is_chat else "plan", pid, result.get("model"),
             result.get("latencyMs", 0), action.get("tool"), int(result.get("imagesUsed") or 0)))
        self._json({
            "ok": True, "action": action, "provider": pid,
            "model": result.get("model"),
            "imagesUsed": int(result.get("imagesUsed") or 0),
            "latencyMs": result.get("latencyMs", 0),
            "usageSummary": usage_summary(pid, {"id": result.get("model")},
                                          result.get("usage") or {}, "text"),
        })

    # ---- 语音输入：录音 → 文字（v3.15 / 双通道：OpenAI + Google Gemini）----
    @staticmethod
    def _audio_ext(mime: str) -> str:
        low = (mime or "").lower().split(";")[0].strip()
        return {
            "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav",
            "audio/webm": "webm", "audio/ogg": "ogg", "audio/mpeg": "mp3",
            "audio/mp3": "mp3", "audio/mp4": "m4a", "audio/m4a": "m4a",
            "audio/flac": "flac",
        }.get(low, "wav")

    @staticmethod
    def _transcribe_openai(key: str, model: str, audio_bytes: bytes, mime: str,
                           env=None, language: str = "") -> dict:
        env = env or {}
        base = (env.get("OPENAI_BASE_URL") or os.environ.get("OPENAI_BASE_URL")
                or provider_spec("openai")["base"]).rstrip("/")
        ext = Handler._audio_ext(mime)
        data_fields = {"model": model, "response_format": "json"}
        if language:
            data_fields["language"] = language
        try:
            resp = requests.post(
                "%s/audio/transcriptions" % base,
                headers={"Authorization": "Bearer " + key},
                data=data_fields,
                files={"file": ("voice." + ext, audio_bytes, mime or "audio/wav")},
                timeout=(10, 90),
            )
        except requests.RequestException as exc:
            return {"ok": False, "code": "network", "status": 502,
                    "provider": "openai", "model": model,
                    "error": "OpenAI 语音转写网络失败：%s" % str(exc)[:160]}
        if resp.status_code >= 400:
            code, message = classify(resp.status_code, resp.text)
            if code == "quota":
                message = ("OpenAI 语音转写额度已满或并发受限："
                           "请检查账号余额/限流，或在 设置 → 大模型调用 → 任务分流 切到 Google Gemini")
            elif code == "model":
                message = ("OpenAI 接口不支持语音模型 %s（可在 任务分流 切到 Whisper-1）" % model)
            return {"ok": False, "code": code, "status": resp.status_code,
                    "provider": "openai", "model": model, "error": message}
        try:
            data = resp.json()
            out = str(data.get("text") or "") if isinstance(data, dict) else ""
        except ValueError:
            out = str(resp.text or "")
        out = " ".join(out.split()).strip().strip('"“”').strip()
        if not out:
            return {"ok": False, "code": "empty", "status": 200,
                    "provider": "openai", "model": model,
                    "error": "没听清内容，请再说一次"}
        return {"ok": True, "text": out, "provider": "openai", "model": model}

    @staticmethod
    def _transcribe_google(key: str, model: str, audio_b64: str, mime: str) -> dict:
        base = provider_spec("google")["base"]
        payload = {
            "contents": [{"role": "user", "parts": [
                {"inline_data": {"mime_type": mime, "data": audio_b64}},
                {"text": "请把这段录音转写成文字：只输出听到的内容，不要解释、不要加引号或前缀。"
                         "如果听不清或没有语音，输出空字符串。"},
            ]}],
            "generationConfig": {"temperature": 0.0, "maxOutputTokens": 1024},
        }
        try:
            resp = requests.post("%s/models/%s:generateContent" % (base, model),
                                 headers={"x-goog-api-key": key,
                                          "Content-Type": "application/json"},
                                 data=json.dumps(payload), timeout=(10, 90))
        except requests.RequestException as exc:
            return {"ok": False, "code": "network", "status": 502,
                    "provider": "google", "model": model,
                    "error": "Google 语音转写网络失败：%s" % str(exc)[:160]}
        if resp.status_code >= 400:
            code, message = classify(resp.status_code, resp.text)
            if code == "quota":
                message = ("Google Gemini 语音转写额度已用尽："
                           "可在 设置 → 大模型调用 里添加 OpenAI 密钥，或调整 Google 额度上限后重试")
            return {"ok": False, "code": code, "status": resp.status_code,
                    "provider": "google", "model": model, "error": message}
        try:
            data = resp.json()
        except ValueError:
            return {"ok": False, "code": "server", "status": 502,
                    "provider": "google", "model": model,
                    "error": "语音转写返回的不是 JSON"}
        out = ""
        for cand in data.get("candidates") or []:
            for part in ((cand.get("content") or {}).get("parts") or []):
                if part.get("text"):
                    out += str(part["text"])
        out = " ".join(out.split()).strip().strip('"“”').strip()
        if not out:
            return {"ok": False, "code": "empty", "status": 200,
                    "provider": "google", "model": model,
                    "error": "没听清内容，请再说一次"}
        return {"ok": True, "text": out, "provider": "google", "model": model}

    @staticmethod
    def _transcribe_custom(spec: dict, pid: str, key: str, model: str, audio_b64: str,
                           audio_bytes: bytes, mime: str, language: str = "") -> dict:
        proto = spec.get("protocol") or "openai_compat"
        if proto == "gemini_native":
            base = str(spec.get("base") or "").rstrip("/")
            payload = {
                "contents": [{"role": "user", "parts": [
                    {"inline_data": {"mime_type": mime, "data": audio_b64}},
                    {"text": "请把这段录音转写成文字：只输出听到的内容，不要解释、不要加引号或前缀。"
                             "如果听不清或没有语音，输出空字符串。"},
                ]}],
                "generationConfig": {"temperature": 0.0, "maxOutputTokens": 1024},
            }
            try:
                resp = requests.post("%s/models/%s:generateContent" % (base, model),
                                     headers=_cp_req_headers(spec, key, "google"),
                                     json=payload, timeout=(10, 90))
            except requests.RequestException as exc:
                return {"ok": False, "code": "network", "status": 502,
                        "provider": pid, "model": model,
                        "error": "%s 语音转写网络失败：%s" % (spec.get("label", pid), str(exc)[:160])}
            if resp.status_code >= 400:
                code, message = classify(resp.status_code, resp.text)
                return {"ok": False, "code": code, "status": resp.status_code,
                        "provider": pid, "model": model, "error": message}
            try:
                data = resp.json()
            except ValueError:
                return {"ok": False, "code": "server", "status": 502,
                        "provider": pid, "model": model, "error": "语音转写返回的不是 JSON"}
            out = ""
            for cand in data.get("candidates") or []:
                for part in ((cand.get("content") or {}).get("parts") or []):
                    if part.get("text"):
                        out += str(part["text"])
            out = " ".join(out.split()).strip().strip('"“”').strip()
            if not out:
                return {"ok": False, "code": "empty", "status": 200,
                        "provider": pid, "model": model, "error": "没听清内容，请再说一次"}
            return {"ok": True, "text": out, "provider": pid, "model": model}

        ext = Handler._audio_ext(mime)
        data_fields = {"model": model, "response_format": "json"}
        if language:
            data_fields["language"] = language
        hdrs = _cp_req_headers(spec, key, "bearer", json_body=False)
        try:
            resp = requests.post(
                _cp_endpoint(spec, "/audio/transcriptions"),
                headers=hdrs,
                data=data_fields,
                files={"file": ("voice." + ext, audio_bytes, mime or "audio/wav")},
                timeout=(10, 90),
            )
        except requests.RequestException as exc:
            return {"ok": False, "code": "network", "status": 502,
                    "provider": pid, "model": model,
                    "error": "%s 语音转写网络失败：%s" % (spec.get("label", pid), str(exc)[:160])}
        if resp.status_code >= 400:
            code, message = classify(resp.status_code, resp.text)
            return {"ok": False, "code": code, "status": resp.status_code,
                    "provider": pid, "model": model, "error": message}
        try:
            data = resp.json()
            out = str(data.get("text") or "") if isinstance(data, dict) else ""
        except ValueError:
            out = str(resp.text or "")
        out = " ".join(out.split()).strip().strip('"“”').strip()
        if not out:
            return {"ok": False, "code": "empty", "status": 200,
                    "provider": pid, "model": model, "error": "没听清内容，请再说一次"}
        return {"ok": True, "text": out, "provider": pid, "model": model}

    @staticmethod
    def _run_voice_provider(pid: str, model: str, audio_b64: str, audio_bytes: bytes,
                            mime: str, env: dict, language: str = "",
                            allow_model_fallback: bool = False) -> dict:
        spec = provider_spec(pid) or {}
        keys = load_keys(pid, env)
        if not keys:
            label = spec.get("label") or pid
            return {"ok": False, "code": "missing", "status": 400,
                    "provider": pid, "model": model,
                    "error": "尚未配置 %s 密钥：请在 设置 → 模型与密钥 里添加，或在 语音与音效 切换通道" % label}
        with _STATE_LOCK:
            start = _KEY_RR.get("voice:" + pid, 0) % len(keys)
            _KEY_RR["voice:" + pid] = start + 1
        ordered = keys[start:] + keys[:start]
        last = {}
        for item in ordered:
            if spec.get("customProvider"):
                res = Handler._transcribe_custom(spec, pid, item["key"], model,
                                                 audio_b64, audio_bytes, mime, language)
            elif pid == "openai":
                res = Handler._transcribe_openai(item["key"], model, audio_bytes, mime, env, language)
                if (not res.get("ok") and allow_model_fallback
                        and res.get("code") == "model" and model != "whisper-1"):
                    log("voice openai model %s unavailable, retry whisper-1" % model)
                    res = Handler._transcribe_openai(item["key"], "whisper-1", audio_bytes, mime, env, language)
            else:
                res = Handler._transcribe_google(item["key"], model, audio_b64, mime)
            last = res
            if res.get("ok") or res.get("code") == "empty":
                return res
            log("voice(%s/%s) key#%d failed: %s %s" % (
                pid, res.get("model") or model, item["slot"], res.get("code"),
                str(res.get("error") or "")[:160]))
            if res.get("code") not in ("auth", "quota", "quota_cap", "forbidden"):
                break
        return last

    def _handle_voice_transcribe(self, body):
        """助手语音输入：WAV（base64）→ 文字。

        支持 OpenAI（/v1/audio/transcriptions：gpt-4o-mini-transcribe / gpt-4o-transcribe / whisper-1）
        与 Google Gemini 双通道：
        - 分流设为 auto（默认）：优先已配置的 OpenAI → 失败自动回退 Google Gemini；
        - 分流显式指定某家模型：严格按用户指定供应商与模型执行（同家多把钥匙自动轮换）。
        """
        audio = str((body or {}).get("audio") or "").strip()
        if not audio:
            self._json({"ok": False, "code": "bad_request", "error": "没有收到录音数据"}, 400)
            return
        mime = str((body or {}).get("mime") or "audio/wav").strip().lower()
        if audio.startswith("data:"):
            head, _, rest = audio.partition(",")
            if head.startswith("data:") and "base64" in head:
                mime = (head[5:].split(";")[0] or mime).strip().lower()
            audio = rest
        if len(audio) > 16 * 1024 * 1024:
            self._json({"ok": False, "code": "too_large",
                        "error": "录音太长了（超过 60 秒），请分段说"}, 413)
            return
        try:
            audio_bytes = base64.b64decode(audio, validate=False)
        except Exception:
            self._json({"ok": False, "code": "bad_request", "error": "录音数据格式无效"}, 400)
            return
        if not audio_bytes:
            self._json({"ok": False, "code": "bad_request", "error": "没有收到有效录音内容"}, 400)
            return

        env = env_map()
        routes = load_routes(env)
        language = str((body or {}).get("language") or "").strip()
        want_route = str((body or {}).get("route") or routes.get("voice") or "auto").strip()

        # 1) 用户显式指定了供应商与模型（不跨家静默切换）
        if want_route.lower() != "auto" and ":" in want_route:
            pid, mkey = want_route.split(":", 1)
            pid = pid.strip().lower()
            vspec = provider_spec(pid)
            if pid not in ("openai", "google") and not (vspec.get("customProvider") and _merged_provider_list(pid, "voice")):
                self._json({"ok": False, "code": "bad_request",
                            "error": "不支持的语音转写通道：%s" % pid}, 400)
                return
            entry = voice_entry(pid, mkey)
            model = entry.get("id") or mkey.strip()
            res = self._run_voice_provider(pid, model, audio, audio_bytes, mime, env,
                                           language=language, allow_model_fallback=False)
            if res.get("ok"):
                log("voice transcribe ok [%s/%s]: %d chars" % (pid, res.get("model"), len(res["text"])))
                self._json({"ok": True, "text": res["text"], "provider": pid, "model": res.get("model")})
                return
            status = res.get("status") or 400
            http_status = 200 if res.get("code") == "empty" else (502 if status >= 500 else 400)
            self._json({"ok": False, "code": res.get("code") or "server",
                        "error": res.get("error") or "语音转文字失败",
                        "provider": pid, "model": res.get("model") or model}, http_status)
            return

        # 2) auto 自动模式：OpenAI 优先 → Google Gemini → 已配置的自定义语音通道
        candidates = []
        if load_keys("openai", env):
            candidates.append(("openai", voice_entry("openai", "").get("id") or "gpt-4o-mini-transcribe"))
        if load_keys("google", env):
            candidates.append(("google", voice_entry("google", "").get("id") or "gemini-4-hydrogen"))
        for cp in load_custom_providers():
            cpid = cp.get("id") or ""
            vlist = _merged_provider_list(cpid, "voice")
            if vlist and load_keys(cpid, env):
                candidates.append((cpid, vlist[0].get("id") or ""))
        if not candidates:
            self._json({"ok": False, "code": "missing",
                        "error": "语音转文字需要 OpenAI、Google 或自定义语音通道密钥：设置 → 模型与密钥 里任添一把后再试"}, 400)
            return

        errors = []
        first_pid = candidates[0][0]
        for idx, (pid, model) in enumerate(candidates):
            res = self._run_voice_provider(pid, model, audio, audio_bytes, mime, env,
                                           language=language, allow_model_fallback=(pid == "openai"))
            if res.get("ok"):
                payload = {"ok": True, "text": res["text"],
                           "provider": pid, "model": res.get("model")}
                if idx > 0:
                    payload["fallback"] = True
                    payload["fallbackFrom"] = first_pid
                log("voice transcribe ok [%s/%s%s]: %d chars" % (
                    pid, res.get("model"), " fallback" if idx > 0 else "", len(res["text"])))
                self._json(payload)
                return
            if res.get("code") == "empty":
                self._json({"ok": False, "code": "empty", "error": res.get("error") or "没听清内容，请再说一次",
                            "provider": pid, "model": res.get("model") or model}, 200)
                return
            errors.append(res)

        last = errors[-1]
        if len(errors) > 1:
            combined = "；".join(
                "%s：%s" % ((provider_spec(e["provider"]) or {}).get("label") or e["provider"],
                            e.get("error") or "失败")
                for e in errors
            )
            self._json({"ok": False, "code": last.get("code") or "server",
                        "error": combined, "provider": last.get("provider"),
                        "model": last.get("model")},
                       502 if (last.get("status") or 0) >= 500 else 400)
            return
        status = last.get("status") or 400
        self._json({"ok": False, "code": last.get("code") or "server",
                    "error": last.get("error") or "语音转文字失败",
                    "provider": last.get("provider"), "model": last.get("model")},
                   502 if status >= 500 else 400)

    # ---- 本地超分（v3.8.32 · Real-ESRGAN）----
    def _handle_esrgan(self, body):
        image = str((body or {}).get("image") or "").strip()
        if not image:
            self._json({"ok": False, "error": "没有收到图片"}, 400)
            return
        try:
            scale = int((body or {}).get("scale") or 4)
        except (TypeError, ValueError):
            scale = 4
        res = run_esrgan(image, scale)
        self._json(res, 200 if res.get("ok") else 400)

    # ---- 离线免费位图转矢量 SVG（Phase 4 · VTracer）----
    def _handle_vectorize(self, body):
        image = str((body or {}).get("image") or "").strip()
        if not image:
            self._json({"ok": False, "error": "没有收到图片"}, 400)
            return
        mode = str((body or {}).get("mode") or "color").strip().lower()
        if mode not in ("color", "binary"):
            mode = "color"
        # v3.15 · P4 · 档位：默认「原版精细」(original)；也允许调用方显式指定 fine/balanced/lite。
        tier = str((body or {}).get("tier") or "original").strip().lower()
        if tier not in ("original", "fine", "balanced", "lite"):
            tier = "original"
        res = run_vtracer(image, mode, tier)
        self._json(res, 200 if res.get("ok") else 400)

    # ---- 生成 ----
    def _handle_video(self, body):
        """视频生成：同步返回 mp4 的 base64（前端拿 data:video/mp4;base64, 直接播）。"""
        try:
            if not isinstance(body, dict):
                raise ValueError("body")
            pid, key, entry, err = pick_video_target(body)
            if err:
                code, msg, status = err
                self._json({"ok": False, "code": code, "error": msg}, status)
                return
            req = {
                "prompt": str(body.get("prompt") or "").strip(),
                "images": body.get("images") or [],
                "duration": body.get("duration") or 5,
                "resolution": str(body.get("resolution") or "").strip(),
                "ratio": str(body.get("ratio") or "").strip(),
                "audio": body.get("audio"),
            }
            t0 = time.time()
            result = render_video(pid, key, entry, req)
            result["provider"] = pid
            result["elapsed"] = result.get("elapsed") or int(time.time() - t0)
            if result.get("ok"):
                # 基线体积：一段 5s 720p 大约 1–4 MB，base64 再涨 1/3
                if len(result.get("b64") or "") > 40 * 1024 * 1024:
                    self._json({"ok": False, "code": "too_large",
                                "error": "视频太大（超过 40MB），请降低分辨率或时长"}, 413)
                    return
                self._json(result)
            else:
                status = 400 if result.get("code") in ("bad_request", "provider", "image") else 502
                self._json(result, status)
        except Exception as exc:  # noqa: BLE001
            self._json({"ok": False, "code": "server",
                        "error": "视频处理出错：%s" % str(exc)[:200]}, 500)

    def _handle_generate(self, body):
        prompt = str(body.get("prompt") or "").strip()
        # 官方 task=UPSCALE 是「只放大不重画」，本来就不吃提示词；
        # 其余模式仍然必须有提示词。
        if not prompt and not body.get("upscale"):
            self._json({"ok": False, "code": "bad_request", "error": "prompt 不能为空"}, 400)
            return

        # v3.7.7 · 图层拆分（导出「拆分图层 ZIP」）：
        # Seedream 5.5 / 5.0 pro / flash 支持，且 image 必须恰好 1 张。
        # 点名 seedream-5-5（5.5 支持 1 底图 + 99 层、可指定 max_images、带 OCR），
        # 再走原来的 pick_target / 多把钥匙轮换 / 套餐与按量双通道兜底，
        # 不另起一套鉴权逻辑；结果由 render_seedream 以 layers 返回。
        want_layers = bool(body.get("layerDecomposition"))
        if want_layers:
            one = [u for u in (body.get("images") or [])
                   if isinstance(u, str) and u.startswith("data:image")][:1]
            if not one:
                self._json({"ok": False, "error": "图层拆分需要一张原图"}, 400)
                return
            body = dict(body)
            body["images"] = one
            # v3.9.7 · 图层拆分不再只有 Seedream 能做：Nano Banana 3 用提示词
            # 也能拆 3–6 层（官方没有对应 task 参数）。前端会把当前模型一起发上来，
            # 这里按它走，别再无条件改写成 seedream-5-5 —— 否则 NB3 的图永远拆不了。
            cur_pid = str(body.get("provider") or "")
            cur_model = str(body.get("model") or "")
            if cur_pid == "google" or cur_model.startswith("nano-banana-3"):
                body["provider"] = "google"
                body["model"] = cur_model or "nano-banana-3"
            else:
                body["provider"] = "seedream"
                body["model"] = "seedream-5-5"
            body["task"] = "text2img"

        env = env_map()
        pid, entry, err = pick_target(body, env)
        if err:
            self._json({"ok": False, "code": err[0], "error": err[1]}, err[2])
            return

        fmt = str(body.get("format") or "png").strip().lower()
        if fmt not in OUTPUT_FORMATS:
            fmt = "png"

        # sizeMode="auto"（或 ratio="auto"）交给上游按输入图比例自己定尺寸。
        # 官方对 edits 的 size 默认值就是 auto，参考图编辑用它能完整保住原图比例。
        ratio = str(body.get("ratio") or "16:9").strip()
        want_auto = str(body.get("sizeMode") or "").lower() == "auto" or ratio.lower() == "auto"
        if want_auto:
            ratio = "auto"

        max_refs = int(entry.get("max_refs") or 5)
        images = [u for u in (body.get("images") or [])
                  if isinstance(u, str) and u.startswith("data:image")]
        images = images[:max_refs]

        # 前端规范化之外的最后一道兜底：本地先判一遍，别把不合规图丢给上游等 400。
        # 以前只对 SenseNova 生效，另外四家全靠前端压缩兜底——前端被绕过、
        # 或用户拖进一张 8K 截图时，就是一次白跑的上游请求。
        # 图层拆分官方允许的比例是 1/16–16、总像素 512²–6000²，比普通参考图宽，
        # 不能套 /images/edits 的 3:1 校验，交给上游判。
        if images and not want_layers and not body.get("upscale"):
            ref_error = validate_ref_images(images)
            if ref_error:
                log("generate(edit) rejected locally: %s" % ref_error)
                self._json({"ok": False, "code": "image", "error": ref_error}, 200)
                return

        # 蒙版只在支持蒙版的模型上透传；不支持的直接丢掉，别让上游 400
        mask = body.get("mask")
        if not (isinstance(mask, str) and mask.startswith("data:image")) or not entry.get("mask"):
            mask = ""

        extend = body.get("promptExtend")
        extend = True if extend is None else bool(extend)
        req = {
            "prompt": prompt,
            "images": images,
            "ratio": ratio,
            # v3.9.8 · 「原图」在界面里是 0。以前这里 `or 2048` 直接吞成 2048，
            # 于是「原图」实际发的是 imageSize=2K，跟用户选的不一样。
            # 现在单独留一个 res_auto 标记，render_google 看到它就不发 imageSize。
            "res_auto": (str(body.get("res") or "").strip() in ("0", "")),
            "res": body.get("res") or 2048,
            "fmt": fmt,
            "mask": mask,
            "extend": extend,
            "size_mode": "auto" if want_auto else "",
            # v3.8.15 · 「细节推理」：只有 Google 图像模型认，其它家 render 里直接忽略
            "think": str(body.get("think") or "").strip().lower(),
            "layers": want_layers,
            # v3.7.9：5.5 图层拆分的两项扩展 + 原生 RGBA 背景类型
            "layer_max": body.get("layerMax"),
            "layer_ocr": bool(body.get("layerOcr")),
            "background": str(body.get("background") or "").strip().lower(),
            # v3.9.7 · 官方另外两种 work：分层 SVG（task=SVG_LAYERING）与
            # 直接超分（task=UPSCALE）。都只有 Nano Banana 3 支持，
            # 别的模型即使传了也会被能力的 entry 判断挡掉。
            "svg": bool(body.get("svg")),
            "upscale": bool(body.get("upscale")),
        }

        keys = load_keys(pid, env)
        if not keys:
            self._json({"ok": False, "code": "missing",
                        "error": "尚未配置 %s 的密钥：设置 → 大模型调用 里填一把"
                                 % provider_spec(pid)["label"]}, 400)
            return

        # 同家多把钥匙时轮流先用，遇到 401 自动换下一把——
        # 一个账号欠费 / 被限流不该让整张画布卡死。
        with _STATE_LOCK:
            start = _KEY_RR.get(pid, 0) % len(keys)
            _KEY_RR[pid] = start + 1
        ordered = keys[start:] + keys[:start]

        started = time.time()
        result, used = {}, {}
        for item in ordered:
            result = render_image(pid, item["key"], entry, req)
            used = item
            if result.get("ok"):
                break
            log("generate(%s/%s) key#%d failed: %s %s" % (
                pid, entry["id"], item["slot"], result.get("code"),
                str(result.get("error") or "")[:200]))
            if result.get("code") not in ("auth", "quota", "quota_cap", "forbidden"):
                break
        latency = int((time.time() - started) * 1000)

        if not result.get("ok"):
            status = result.get("status")
            # v3.14 · 失败必须把上游原始返回原样带给前端（「复制原因」要复制真原文），
            # 以前这里只留 error/status/code，raw 在 render_* 里拿了又被丢掉。
            raw_text = str(result.get("raw") or "")
            if len(raw_text) > 4000:
                raw_text = raw_text[:4000] + "…[truncated %d]" % (len(raw_text) - 4000)
            self._json({"ok": False, "code": result.get("code") or "server",
                        "error": result.get("error") or "生成失败",
                        "detail": _extract_err_detail(raw_text),
                        "raw": raw_text,
                        "provider": pid, "status": status,
                        "model": entry["id"], "at": int(time.time() * 1000)},
                       200 if status else 502)
            return

        # 图层拆分响应没有单张 b64，直接把整组图层回给前端打包 ZIP。
        # v3.13.1 · 必须同时满足 want_layers：SVG_LAYERING 的分层结果里也可能带
        # layers（扁平 PNG 预览 / 多份内联图），以前这里只判断 isinstance(layers, list)，
        # 结果把 SVG 请求的 b64 与 svg 全部丢掉，前端就报「模型未返回有效图像或 SVG 数据」。
        if want_layers and isinstance(result.get("layers"), list):
            self._json({
                "ok": True,
                "layers": result["layers"],
                "model": result.get("model") or entry["id"],
                "provider": pid,
                "latencyMs": latency,
                "usage": result.get("usage") or {},
            })
            return

        b64 = result.get("b64") or ""
        out_fmt = result.get("format") or fmt
        size = result.get("sizeAsked") or ""

        # 尺寸以上游实际产出的像素为准，不用请求参数冒充。
        # 只解 base64 头部就够了：PNG/JPEG 的宽高都在前几百字节里。
        head_b64 = b64[:4096]
        head_b64 += "=" * (-len(head_b64) % 4)
        try:
            real = image_dimensions(base64.b64decode(head_b64))
        except Exception:
            real = None
        if real:
            real_size = "%dx%d" % real
            out_w, out_h = real
        else:
            real_size, out_w, out_h = size, 0, 0

        log("generate(%s/%s) ok: %s %s %dms %s key#%s" % (
            pid, entry["id"], real_size, req["ratio"], latency, out_fmt, used.get("slot")))
        summary = usage_summary(pid, entry, result.get("usage") or {}, "image",
                                max(out_w, out_h) or req.get("res"), 1)
        _resp = {
            "ok": True,
            "b64": b64,
            # v3.9.7 · 分层 SVG 的源文件必须带出去：前端拿它做「可改字的卡」，
            # 只回 b64 等于把这张卡最值钱的部分扔了。
            "svg": result.get("svg") or "",
            "alpha": bool(result.get("alpha")),
            "size": real_size,
            "width": out_w,
            "height": out_h,
            "format": out_fmt,
            "sizeAsked": size,
            "model": result.get("model") or entry["id"],
            "modelKey": entry["key"],
            "provider": pid,
            "providerLabel": provider_spec(pid)["label"],
            "masked": bool(mask),
            "mode": "edit" if (images or mask) else "gen",
            "promptExtend": extend,
            "keyMask": used.get("mask", ""),
            "latencyMs": latency,
            "usage": result.get("usage") or {},
            "usageSummary": summary,
            # v3.14 · 上游说明（如 8K 退 4K）和「没拿到图时的原始返回」一起带出去，
            # 前端失败复制/提示才有原文可看。
            "note": result.get("note") or "",
        }
        if not b64:
            _raw = str(result.get("raw") or "")
            if _raw:
                _resp["raw"] = _raw[:4000]
        self._json(_resp)

# --------------------------------------------------------------------------
# 窗口
# --------------------------------------------------------------------------
# 无边框外壳（方案 B：顶部 32px 细标题栏 + 页面自绘 10px 圆角）
#
# 为什么不用系统边框：这台机器是 Win10 19045，没有 Win11 的 DWM 圆角，
# 系统画的标题栏也不可能跟这套暗色界面同色。所以窗口走 frameless + transparent，
# 圆角由页面自己画（抗锯齿），圆角外是真的透明，能透出桌面。
#
# 代价是无边框后既拖不动也拉不动。
#
# v3.5：拖动改成「轮询光标、自己算位移」。v3.3 走的 ReleaseCapture +
# WM_NCLBUTTONDOWN(HTCAPTION) 在 WebView2 上不可靠：捕获属于 Chromium 的
# 子窗口/另一线程，js_api 又在第三个线程里调，系统移动循环收不到 mousemove，
# 表现就是「按住标题栏完全不动」。现在按下后起一个 60fps 的线程读
# GetCursorPos，把窗口左上角设成「按下时的位置 + 光标位移」，按键松开就退出 ——
# 全程不依赖鼠标捕获，也不依赖消息循环，跨进程/跨线程都成立。
_WIN = {"frame": None, "hwnd": 0, "frameless": False, "work_max": False, "restore_rect": None}

_WM_NCLBUTTONDOWN = 0x00A1
_HTCAPTION = 2
_HIT_CODES = {"left": 10, "right": 11, "top": 12, "topleft": 13, "topright": 14,
              "bottom": 15, "bottomleft": 16, "bottomright": 17}

_VK_LBUTTON = 0x01
_SWP_NOSIZE = 0x0001
_SWP_NOMOVE = 0x0002
_SWP_NOZORDER = 0x0004
_SWP_NOACTIVATE = 0x0010
_DRAG = {"token": 0, "alive": False}


def _decl_drag(user32):
    """拖动要用到的几个函数。64 位下不声明签名，HWND 会被截成 32 位。"""
    import ctypes
    from ctypes import wintypes as wt

    user32.GetCursorPos.argtypes = [ctypes.POINTER(wt.POINT)]
    user32.GetCursorPos.restype = wt.BOOL
    user32.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
    user32.GetWindowRect.restype = wt.BOOL
    user32.SetWindowPos.argtypes = [wt.HWND, wt.HWND, ctypes.c_int, ctypes.c_int,
                                    ctypes.c_int, ctypes.c_int, wt.UINT]
    user32.SetWindowPos.restype = wt.BOOL
    user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
    user32.GetAsyncKeyState.restype = ctypes.c_short
    user32.ShowWindow.argtypes = [wt.HWND, ctypes.c_int]
    user32.ShowWindow.restype = wt.BOOL
    user32.IsZoomed.argtypes = [wt.HWND]
    user32.IsZoomed.restype = wt.BOOL


def _drag_thread(hwnd: int, zone: str, token: int, min_w: int, min_h: int):
    import ctypes
    from ctypes import wintypes as wt

    user32 = ctypes.windll.user32
    _decl_drag(user32)

    def cursor():
        pt = wt.POINT()
        user32.GetCursorPos(ctypes.byref(pt))
        return pt.x, pt.y

    def rect():
        r = wt.RECT()
        if not user32.GetWindowRect(int(hwnd), ctypes.byref(r)):
            return None
        return r.left, r.top, r.right - r.left, r.bottom - r.top

    try:
        # 最大化状态下拖标题栏 = 先还原到鼠标光标正下方，再接着拖（跟系统一致，且支持工作区最大化）
        if zone == "move" and _is_zoomed(int(hwnd)):
            cx0, cy0 = cursor()
            _work_restore(int(hwnd), anchor_cursor=(cx0, cy0))
            time.sleep(0.03)

        base = rect()
        if not base:
            return
        ox, oy = cursor()
        while _DRAG["token"] == token:
            if not (user32.GetAsyncKeyState(_VK_LBUTTON) & 0x8000):
                break
            cx, cy = cursor()
            dx, dy = cx - ox, cy - oy
            x, y, w, h = base
            if zone == "move":
                x += dx
                y += dy
                flags = _SWP_NOSIZE | _SWP_NOZORDER | _SWP_NOACTIVATE
            else:
                if "left" in zone:
                    x += dx
                    w -= dx
                if "right" in zone:
                    w += dx
                if "top" in zone:
                    y += dy
                    h -= dy
                if "bottom" in zone:
                    h += dy
                if w < min_w:                        # 别拉得比最小尺寸还小
                    if "left" in zone:
                        x = base[0] + base[2] - min_w
                    w = min_w
                if h < min_h:
                    if "top" in zone:
                        y = base[1] + base[3] - min_h
                    h = min_h
                flags = _SWP_NOZORDER | _SWP_NOACTIVATE
            user32.SetWindowPos(int(hwnd), None, int(x), int(y), int(w), int(h), flags)
            time.sleep(0.012)                        # ≈80fps，够跟手又不吃 CPU
    except Exception as exc:
        log("drag thread failed: %s" % exc)
    finally:
        if _DRAG["token"] == token:
            _DRAG["alive"] = False


def _is_win11() -> bool:
    try:
        return sys.platform.startswith("win") and sys.getwindowsversion().build >= 22000
    except Exception:
        return False


def _apply_dwm_frame(hwnd: int, zoomed: bool = False) -> bool:
    """v3.8.6 · Win11 优先走原生 DWM 硬件抗锯齿圆角 + 原生窗口阴影。"""
    if not hwnd or not _is_win11():
        return False
    try:
        import ctypes
        from ctypes import wintypes as wt

        dwmapi = ctypes.windll.dwmapi
        dwmapi.DwmSetWindowAttribute.argtypes = [
            wt.HWND, wt.DWORD, ctypes.c_void_p, wt.DWORD
        ]
        dwmapi.DwmSetWindowAttribute.restype = ctypes.c_long
        # DWMWA_WINDOW_CORNER_PREFERENCE = 33; DWMWCP_DONOTROUND = 1, DWMWCP_ROUND = 2
        pref = ctypes.c_int(1 if zoomed else 2)
        hr = dwmapi.DwmSetWindowAttribute(int(hwnd), 33, ctypes.byref(pref), ctypes.sizeof(pref))
        if hr != 0:
            return False

        # 扩展 1px 客户端边框以唤醒 DWM 原生投影（无边框窗体默认无系统阴影）
        class _MARGINS(ctypes.Structure):
            _fields_ = [("cxLeftWidth", ctypes.c_int), ("cxRightWidth", ctypes.c_int),
                        ("cyTopHeight", ctypes.c_int), ("cyBottomHeight", ctypes.c_int)]
        m = _MARGINS(0, 0, 0, 0) if zoomed else _MARGINS(1, 1, 1, 1)
        dwmapi.DwmExtendFrameIntoClientArea.argtypes = [wt.HWND, ctypes.POINTER(_MARGINS)]
        dwmapi.DwmExtendFrameIntoClientArea.restype = ctypes.c_long
        dwmapi.DwmExtendFrameIntoClientArea(int(hwnd), ctypes.byref(m))
        return True
    except Exception as exc:
        log("dwm frame failed: %s" % exc)
        return False


def _apply_window_region(hwnd: int, radius_css: float = 12.0) -> bool:
    """把窗口裁成圆角矩形：Win11 优先原生 DWM 抗锯齿圆角+阴影，Win10 兜底 SetWindowRgn。"""
    if not hwnd:
        return False
    try:
        import ctypes
        from ctypes import wintypes as wt

        user32 = ctypes.windll.user32
        gdi32 = ctypes.windll.gdi32
        user32.GetWindowRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT)]
        user32.SetWindowRgn.argtypes = [wt.HWND, wt.HRGN, wt.BOOL]
        user32.SetWindowRgn.restype = ctypes.c_int
        user32.IsZoomed.argtypes = [wt.HWND]
        user32.IsZoomed.restype = wt.BOOL
        gdi32.CreateRoundRectRgn.argtypes = [ctypes.c_int] * 6
        gdi32.CreateRoundRectRgn.restype = wt.HRGN

        zoomed = _is_zoomed(int(hwnd))
        if _apply_dwm_frame(hwnd, zoomed=zoomed):
            # 确保没有残留的 GDI 硬裁剪区干扰 DWM 抗锯齿
            user32.SetWindowRgn(int(hwnd), None, True)
            return True

        rect = wt.RECT()
        if not user32.GetWindowRect(int(hwnd), ctypes.byref(rect)):
            return False
        w, h = rect.right - rect.left, rect.bottom - rect.top
        if w <= 0 or h <= 0:
            return False
        if zoomed:
            user32.SetWindowRgn(int(hwnd), None, True)
            return True

        dpi = 96
        try:
            dpi = int(user32.GetDpiForWindow(int(hwnd)) or 96)
        except Exception:
            pass
        rad = max(2, int(round(radius_css * dpi / 96.0)))
        rgn = gdi32.CreateRoundRectRgn(0, 0, w + 1, h + 1, rad * 2, rad * 2)
        if not rgn:
            return False
        return bool(user32.SetWindowRgn(int(hwnd), rgn, True))
    except Exception as exc:
        log("window region failed: %s" % exc)
        return False


def _region_watcher(hwnd: int):
    """窗口尺寸变了就重新裁一次圆角（最大化 / 手动拉伸都会变）。"""
    import ctypes
    from ctypes import wintypes as wt

    last = None
    while True:
        try:
            if not ctypes.windll.user32.IsWindow(int(hwnd)):
                return
            # 无边框窗口若被 Win+↑ 等系统快捷键触发原生 IsZoomed（会遮挡任务栏），自动纠正为工作区最大化
            if _WIN.get("frameless") and bool(ctypes.windll.user32.IsZoomed(int(hwnd))):
                _work_maximize(int(hwnd))
            r = wt.RECT()
            ctypes.windll.user32.GetWindowRect(int(hwnd), ctypes.byref(r))
            # 只看尺寸和最大化状态：纯移动时窗口大小没变，重新裁一次会闪一下
            key = (r.right - r.left, r.bottom - r.top, _is_zoomed(int(hwnd)))
            if key != last:
                _apply_window_region(hwnd)
                last = key
        except Exception:
            return
        time.sleep(0.35)


def _start_region_watcher(hwnd: int):
    if not hwnd:
        return
    _apply_window_region(hwnd)
    try:
        t = threading.Thread(target=_region_watcher, args=(int(hwnd),),
                             name="snc-rgn", daemon=True)
        t.start()
    except Exception as exc:
        log("region watcher failed: %s" % exc)


def _track_window_drag(hwnd: int, zone: str = "move",
                       min_w: int = 1024, min_h: int = 680) -> bool:
    """按下时调用一次：起线程跟着鼠标走，返回 True 表示已接管。"""
    if not hwnd:
        return False
    _DRAG["token"] += 1
    _DRAG["alive"] = True
    try:
        t = threading.Thread(target=_drag_thread, name="snc-drag",
                             args=(int(hwnd), zone, _DRAG["token"], min_w, min_h))
        t.daemon = True
        t.start()
        return True
    except Exception as exc:
        _DRAG["alive"] = False
        log("drag start failed: %s" % exc)
        return False


def _native_hwnd(window) -> int:
    """pywebview 的 WinForms Form 才是真正的窗口，Handle 就是 HWND。"""
    try:
        handle = getattr(getattr(window, "native", None), "Handle", None)
        return int(str(handle)) if handle is not None else 0
    except Exception:
        return 0


def _begin_system_move(hwnd: int, zone: str = "move") -> bool:
    """把这次鼠标按下交给系统处理：移动或按方向拉伸。

    v3.3 修：以前只调 ReleaseCapture()，拖动完全没反应。原因是鼠标在
    WebView2 的页面上按下时，捕获属于 Chromium 的**子窗口**（另一个线程），
    而 ReleaseCapture 只释放「调用线程」的捕获 —— 对 Chromium 无效。
    捕获没交出来，系统的移动循环收不到 mousemove，窗口就拖不动。

    现在先用 SetCapture(hwnd) 把捕获从 Chromium 抢到我们的 Form 上，
    紧接着 ReleaseCapture()。Chromium 收到 WM_CAPTURECHANGED 会自己收尾，
    移动循环随后能正常接管鼠标。
    """
    try:
        import ctypes
        from ctypes import wintypes as wt

        _decl_user32()
        user32 = ctypes.windll.user32
        # 这几个之前没声明：64 位下 ctypes 默认按 32 位 int 传 HWND，
        # 句柄一旦超过 2^31 就会截断成无效值。
        user32.SendMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
        user32.SendMessageW.restype = ctypes.c_ssize_t
        user32.SetCapture.argtypes = [wt.HWND]
        user32.SetCapture.restype = wt.HWND
        user32.ReleaseCapture.argtypes = []
        user32.ReleaseCapture.restype = wt.BOOL
        user32.GetCapture.argtypes = []
        user32.GetCapture.restype = wt.HWND

        code = _HTCAPTION if zone == "move" else _HIT_CODES.get(zone, _HTCAPTION)
        user32.SetCapture(int(hwnd))
        user32.ReleaseCapture()
        user32.SendMessageW(int(hwnd), _WM_NCLBUTTONDOWN, code, 0)
        return True
    except Exception as exc:
        log("system move failed: %s" % exc)
        return False


def _get_monitor_work_rect(hwnd: int):
    """获取窗口所在显示器的工作区（rcWork，自动扣除 Windows 任务栏占用的区域）。"""
    import ctypes
    from ctypes import wintypes as wt

    class _MONITORINFO(ctypes.Structure):
        _fields_ = [
            ("cbSize", wt.DWORD),
            ("rcMonitor", wt.RECT),
            ("rcWork", wt.RECT),
            ("dwFlags", wt.DWORD),
        ]

    user32 = ctypes.windll.user32
    user32.MonitorFromWindow.argtypes = [wt.HWND, wt.DWORD]
    user32.MonitorFromWindow.restype = wt.HANDLE
    user32.GetMonitorInfoW.argtypes = [wt.HANDLE, ctypes.POINTER(_MONITORINFO)]
    user32.GetMonitorInfoW.restype = wt.BOOL

    hmon = user32.MonitorFromWindow(int(hwnd), 2)  # MONITOR_DEFAULTTONEAREST
    if not hmon:
        return None
    mi = _MONITORINFO()
    mi.cbSize = ctypes.sizeof(_MONITORINFO)
    if not user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
        return None
    rc = mi.rcWork
    return (int(rc.left), int(rc.top), int(rc.right - rc.left), int(rc.bottom - rc.top))


def _work_maximize(hwnd: int) -> bool:
    """无边框窗口工作区最大化：严格贴合显示器 rcWork，绝不遮挡底部/侧边任务栏。"""
    if not hwnd:
        return False
    try:
        import ctypes
        from ctypes import wintypes as wt

        user32 = ctypes.windll.user32
        _decl_drag(user32)
        if not _WIN.get("work_max"):
            # 若之前被系统快捷键原生最大化，先还原拿到正常矩形
            if user32.IsZoomed(int(hwnd)):
                user32.ShowWindow(int(hwnd), 9)  # SW_RESTORE
                time.sleep(0.03)
            r = wt.RECT()
            if user32.GetWindowRect(int(hwnd), ctypes.byref(r)):
                rw, rh = r.right - r.left, r.bottom - r.top
                if rw >= 600 and rh >= 400:
                    _WIN["restore_rect"] = (int(r.left), int(r.top), int(rw), int(rh))
        elif user32.IsZoomed(int(hwnd)):
            user32.ShowWindow(int(hwnd), 9)

        work = _get_monitor_work_rect(hwnd)
        if not work:
            return False
        wx, wy, ww, wh = work
        _WIN["work_max"] = True
        SWP_FRAMECHANGED = 0x0020
        user32.SetWindowPos(int(hwnd), None, wx, wy, ww, wh,
                            _SWP_NOZORDER | _SWP_NOACTIVATE | SWP_FRAMECHANGED)
        _apply_window_region(hwnd)
        return True
    except Exception as exc:
        log("work maximize failed: %s" % exc)
        return False


def _work_restore(hwnd: int, anchor_cursor=None) -> bool:
    """从工作区最大化还原窗口；若传入 anchor_cursor，则将窗口顶部居中贴合光标以便无缝拖动。"""
    if not hwnd:
        return False
    try:
        import ctypes

        user32 = ctypes.windll.user32
        _decl_drag(user32)
        if user32.IsZoomed(int(hwnd)):
            user32.ShowWindow(int(hwnd), 9)  # SW_RESTORE
        _WIN["work_max"] = False
        rect = _WIN.get("restore_rect")
        work = _get_monitor_work_rect(hwnd)
        if rect and len(rect) == 4:
            rx, ry, rw, rh = rect
        elif work:
            wx, wy, ww, wh = work
            rw = min(1440, max(1024, ww - 80))
            rh = min(920, max(680, wh - 80))
            rx = wx + (ww - rw) // 2
            ry = wy + (wh - rh) // 2
        else:
            rx, ry, rw, rh = 120, 80, 1440, 920

        if anchor_cursor and len(anchor_cursor) == 2:
            cx, cy = anchor_cursor
            rx = int(cx - rw * 0.5)
            ry = int(max(0, cy - 18))

        SWP_FRAMECHANGED = 0x0020
        user32.SetWindowPos(int(hwnd), None, int(rx), int(ry), int(rw), int(rh),
                            _SWP_NOZORDER | _SWP_NOACTIVATE | SWP_FRAMECHANGED)
        _apply_window_region(hwnd)
        return True
    except Exception as exc:
        log("work restore failed: %s" % exc)
        return False


def _is_zoomed(hwnd: int) -> bool:
    """是否最大化（兼容无边框工作区最大化与系统原生最大化）。"""
    if _WIN.get("work_max"):
        return True
    try:
        import ctypes
        return bool(ctypes.windll.user32.IsZoomed(hwnd or 0))
    except Exception:
        return False


def _bring_to_front(hwnd: int):
    """从托盘唤回来时顶到最前，否则窗口可能出现在其它窗口后面。"""
    if not hwnd:
        return
    try:
        import ctypes
        _decl_user32()
        user32 = ctypes.windll.user32
        user32.ShowWindow(hwnd, 9)               # SW_RESTORE
        user32.SetForegroundWindow(hwnd)
        user32.BringWindowToTop(hwnd)
    except Exception:
        pass


def _asset_roots() -> list:
    """静态资源可能落在的几个地方：打包临时目录、源码目录、exe 真实目录（解开 .deb 软链）。"""
    roots = []
    meipass = getattr(sys, "_MEIPASS", None)
    if meipass:
        roots.append(meipass)
    for cand in (
        os.path.dirname(os.path.realpath(__file__)),
        os.path.dirname(os.path.abspath(__file__)),
    ):
        if cand and cand not in roots:
            roots.append(cand)
    try:
        for cand in (
            os.path.dirname(os.path.realpath(sys.executable)),
            os.path.dirname(os.path.abspath(sys.executable)),
        ):
            if cand and cand not in roots:
                roots.append(cand)
    except Exception:
        pass
    return roots


def _asset_path(name: str) -> str:
    for root in _asset_roots():
        candidate = os.path.join(root, name)
        if os.path.exists(candidate):
            return candidate
    return ""


def _icon_path() -> str:
    """应用图标路径：Windows 用 app.ico，macOS 用 app.icns（回退 mark.png），Linux 用 mark.png。

    找不到就返回空串，调用方退回系统默认图标（总比不显示强）。
    """
    plat = platform_os.platform_id()
    if plat == "win":
        return _asset_path("app.ico")
    if plat == "darwin":
        return _asset_path("app.icns") or _asset_path("mark.png")
    return _asset_path("mark.png")


# --------------------------------------------------------------------------
# v3.8.32 · 本地无损超分（Real-ESRGAN / realesrgan-ncnn-vulkan）
# --------------------------------------------------------------------------
_ESRGAN_LOCK = threading.Lock()
_VTRACER_LOCK = threading.Lock()


def _vtracer_available() -> bool:
    try:
        import vtracer  # noqa: F401
        return True
    except Exception:
        return False


def run_vtracer(data_url: str, mode: str = "color", tier: str = "original"):
    """离线免费位图转矢量 SVG（VTracer Rust 引擎）。

    v3.13.1 · 画质与性能兼得：
      · 不再要求前端把原图缩到 768px；按原图（长边上限由前端控到 2048）直接矢量化；
      · filter_speckle / length_threshold 随分辨率自适应，先过滤 1–2px 压缩噪点再拟合曲线；
      · 三道质量阶梯（fine → balanced → lite），路径数 / 体积超预算自动降档，
        保证产出的 SVG 在画布与编辑器里始终轻量，不牺牲运行流畅度。
    v3.15 · P4 · 在档位链最前新增「原版精细」(original)：贴近 vtracer 上游默认参数
      （filter_speckle=4、layer_difference=16、不压色数 max_colors=None、默认曲线与精度）。
      作为默认档先跑；超出原版预算（3000 路径 / 2MB，与编辑器极速预览阈值一致）时
      自动降档到 fine → balanced → lite，并在返回里标明 requestedQuality / quality / downgraded。
      v3.15.1 · 显式传入 simplify / optimize / max_iterations（取 vtracer 1.0.0 上游默认
      None / 1 / 10，避免库升级后默认漂移）；已实测 binary 模式的 Python clustering="binary"
      与 CLI 的 "bw" 等价，输出完全一致，保留 Python 官方枚举名。
      v3.15.1 · 降档台阶放平：fine / balanced 改为只升 filter_speckle（8×scale / 16×scale）
      不再压色数，全部档位预算统一 3000 路径 / 2MB，避免「原版超一点就掉成大色块」。
      v3.15.2 · 档位由用户决定：只执行前端所选档位（original/fine/balanced/lite），
      不再自动降档；结果超阈值时只在返回里标 overBudget，由界面提示。
    """
    t0 = time.time()
    raw, mime = _bytes_of(data_url)
    if not raw:
        return {"ok": False, "error": "图片数据为空"}
    try:
        import vtracer
    except Exception as exc:
        return {"ok": False, "error": "离线矢量化组件未安装（vtracer）：%s" % exc}

    if mode not in ("color", "binary"):
        mode = "color"

    # 按输入分辨率自适应：以 1024px 为基准，噪点过滤阈值按面积比例放大
    try:
        dims = image_dimensions(raw)
    except Exception:
        dims = None
    long_side = max(dims) if dims else 1024
    scale = max(1.0, min(2.4, long_side / 1024.0))
    speckle = int(round(14 * scale))          # 1024px: 14 / 1536px: 21 / 2048px: 28

    # v3.15.1 · 画质修复：原来的降档台阶太陡 —— original 超 3000 路径后直接掉到
    # max_colors=32/24/14 的粗档（且细档预算只有 550 路径 / 420KB），一张细节丰富的插画
    # 会被压成几十条路径的大色块（实测火球插画 original 4586 路径 1.9MB → 一路掉到
    # balanced 只剩 87 路径）。
    # 现在改成「只去噪、不压色」的渐进阶梯：
    #   original → fine（filter_speckle 提到 8×scale，色阶/层差保持上游默认）
    #   → balanced（16×scale，layer_difference 24，仍不压色数）→ lite（旧兜底）
    # 每档预算（3000 路径 / 2MB，编辑器极速预览阈值）只用于标记 overBudget，
    # v3.15.2 起不再触发自动降档 —— 用户选哪档就跑哪档。
    if mode == "binary":
        tiers = [
            # original：上游默认（clustering="binary" 与 CLI "bw" 等价）
            ("original", dict(clustering="binary", hierarchical="stacked", mode="spline",
                              filter_speckle=4, corner_threshold=60, length_threshold=4.0,
                              splice_threshold=45, path_precision=2,
                              simplify=None, optimize=1, max_iterations=10), 3000, 2000000),
            ("fine", dict(clustering="binary", hierarchical="stacked", mode="spline",
                          filter_speckle=max(8, int(speckle * 0.75)), corner_threshold=60,
                          length_threshold=4.5, splice_threshold=45, path_precision=2), 3000, 2000000),
            ("balanced", dict(clustering="binary", hierarchical="stacked", mode="spline",
                              filter_speckle=max(16, speckle * 2), corner_threshold=65,
                              length_threshold=7.0, splice_threshold=45, path_precision=2), 3000, 2000000),
            ("lite", dict(clustering="binary", hierarchical="stacked", mode="spline",
                          filter_speckle=max(24, speckle * 3), corner_threshold=70,
                          length_threshold=9.5, splice_threshold=45, path_precision=1), 3000, 2000000),
        ]
    else:
        tiers = [
            # original：原版精细 —— 贴近 vtracer 上游默认（filter_speckle=4、layer_difference=16、
            # color_precision=6、不设 max_colors、simplify=None / optimize=1 / max_iterations=10）
            ("original", dict(clustering="color-cluster", hierarchical="stacked", mode="spline",
                              filter_speckle=4, color_precision=6, layer_difference=16,
                              corner_threshold=60, length_threshold=4.0, splice_threshold=45,
                              path_precision=2, max_colors=None,
                              simplify=None, optimize=1, max_iterations=10), 3000, 2000000),
            # fine：只把 filter_speckle 提到 8×scale（1024→8 / 2048→16）去掉细碎噪点，
            # 色阶、层差、不压色数全部保持原版 —— 画质几乎无损（实测 1651 路径 / 1.3MB）
            ("fine", dict(clustering="color-cluster", hierarchical="stacked", mode="spline",
                          filter_speckle=max(8, int(round(8 * scale))), color_precision=6,
                          layer_difference=16, corner_threshold=60, length_threshold=4.0,
                          splice_threshold=45, path_precision=2, max_colors=None,
                          simplify=None, optimize=1, max_iterations=10), 3000, 2000000),
            # balanced：去噪再强一档（16×scale）、层差 24，仍不压色数（实测 433 路径 / 751KB）
            ("balanced", dict(clustering="color-cluster", hierarchical="stacked", mode="spline",
                              filter_speckle=max(16, int(round(16 * scale))), color_precision=6,
                              layer_difference=24, corner_threshold=60, length_threshold=4.5,
                              splice_threshold=45, path_precision=2, max_colors=None,
                              simplify=None, optimize=1, max_iterations=10), 3000, 2000000),
            # lite：最后的兜底（极端复杂照片），优先保证轻量
            ("lite", dict(clustering="color-cluster", hierarchical="stacked", mode="spline",
                          filter_speckle=max(28, speckle * 2), color_precision=4,
                          layer_difference=56, corner_threshold=65, length_threshold=7.5,
                          splice_threshold=45, path_precision=1, max_colors=14), 3000, 2000000),
        ]

    req_tier = str(tier or "original").strip().lower()
    names = [t[0] for t in tiers]
    if req_tier not in names:
        req_tier = "original"
    _, cfg, budget_paths, budget_bytes = [t for t in tiers if t[0] == req_tier][0]
    try:
        with _VTRACER_LOCK:
            svg_text = vtracer.convert_bytes(raw, config=vtracer.Config(**cfg))
            path_count = svg_text.count("<path")
            nbytes = len(svg_text.encode("utf-8"))
        if not svg_text or "<svg" not in svg_text:
            return {"ok": False, "error": "离线转 SVG 未生成有效矢量内容"}
        elapsed_ms = int((time.time() - t0) * 1000)
        return {
            "ok": True,
            "svg": svg_text,
            "mode": mode,
            "requestedQuality": req_tier,
            "quality": req_tier,
            "downgraded": False,
            "overBudget": bool(path_count > budget_paths or nbytes > budget_bytes),
            "budgetPaths": budget_paths,
            "budgetBytes": budget_bytes,
            "pathCount": path_count,
            "bytes": nbytes,
            "width": dims[0] if dims else 0,
            "height": dims[1] if dims else 0,
            "elapsedMs": elapsed_ms,
        }
    except Exception as exc:
        log("vtracer failed: %s" % exc)
        return {"ok": False, "error": "离线转 SVG 失败：%s" % exc}


def _esrgan_exe() -> str:
    """realesrgan-ncnn-vulkan 的位置：打包后在程序目录 esrgan/ 下，开发在源码 esrgan/ 下。"""
    exe, _models_dir = platform_os.find_esrgan_binary(_asset_path)
    return exe


def run_esrgan(data_url: str, scale: int):
    """本地超分：写临时图 → 调 realesrgan-ncnn-vulkan → 读回 base64。

    返回 {"ok": True, "b64":..., "format":"png", "w":..., "h":...}
      或 {"ok": False, "error":...}。exe 找不到 / 跑挂 / 超时都落在 error 里。
    """
    exe, models_dir = platform_os.find_esrgan_binary(_asset_path)
    if not exe:
        return {"ok": False, "error": "本地超分组件未安装（缺 esrgan）"}
    if scale not in (2, 4):
        scale = 4
    raw, mime = _bytes_of(data_url)
    if not raw:
        return {"ok": False, "error": "图片数据为空"}
    ext = _ext_of(mime) or "png"
    tmp = os.path.join(data_dir(), "esrgan_tmp")
    try:
        os.makedirs(tmp, exist_ok=True)
    except OSError:
        tmp = data_dir()
    stamp = "%d-%s" % (int(time.time() * 1000), secrets.token_hex(4))
    in_path = os.path.join(tmp, "in-%s.%s" % (stamp, ext))
    out_path = os.path.join(tmp, "out-%s.png" % stamp)
    try:
        with open(in_path, "wb") as fh:
            fh.write(raw)
        cmd = [exe, "-i", in_path, "-o", out_path,
               "-n", "realesrgan-x4plus", "-s", str(scale), "-f", "png"]
        if models_dir and os.path.isdir(models_dir):
            cmd.extend(["-m", models_dir])
        cflags = getattr(subprocess, "CREATE_NO_WINDOW", 0) if os.name == "nt" else 0
        with _ESRGAN_LOCK:      # GPU 上串行，别让两张图同时抢显存
            proc = subprocess.run(
                cmd, cwd=os.path.dirname(exe),
                stdout=subprocess.DEVNULL, stderr=subprocess.PIPE,
                creationflags=cflags, timeout=300)
        if proc.returncode != 0 or not os.path.exists(out_path):
            err_tail = (proc.stderr or b"").decode("utf-8", "replace").strip().splitlines()
            detail = err_tail[-1][:180] if err_tail else ""
            if detail:
                log("esrgan failed (rc=%s): %s" % (proc.returncode, detail))
            msg = "本地超分执行失败（返回码 %s）" % proc.returncode
            if detail and ("vk" in detail.lower() or "vulkan" in detail.lower() or "gpu" in detail.lower() or "metal" in detail.lower()):
                msg += " · 显卡 Vulkan/Metal 初始化异常：" + detail
            return {"ok": False, "error": msg}
        with open(out_path, "rb") as fh:
            out_raw = fh.read()
        if not out_raw:
            return {"ok": False, "error": "本地超分没有产出"}
        b64 = base64.b64encode(out_raw).decode("ascii")
        w = h = 0
        try:
            w, h = image_dimensions(out_raw)
        except Exception:
            pass
        return {"ok": True, "b64": b64, "format": "png", "w": w, "h": h}
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "本地超分超时，换小一点的图或降为 2× 再试"}
    except OSError as exc:
        if exc.errno in (errno.ENOEXEC, 86):
            return {"ok": False, "error": "本地超分组件与当前 CPU 架构不兼容（Errno %s），请重新安装对应架构版本" % exc.errno}
        return {"ok": False, "error": "本地超分启动失败：" + str(exc)}
    except Exception as exc:
        return {"ok": False, "error": "本地超分失败：" + str(exc)}
    finally:
        for p in (in_path, out_path):
            try:
                if p and os.path.exists(p):
                    os.remove(p)
            except OSError:
                pass


_U32_READY = False


# ======================================================================
# 启动画面（纯 Win32 GDI，不依赖任何 GUI 库）
# ======================================================================
# 为什么不走常规两条路：
#   · tkinter —— 本机 Python 是精简安装，压根没有 tcl/tk（打包出来也不会有）
#   · 再开一个 WebView2 窗口当 splash —— WebView2 自己初始化就要 1s，
#     等于拿慢的部分去掩盖慢，用户还是先看到一片黑
# user32/gdi32 是系统自带的，画这块 420×236 的框只要几十毫秒，也不增加打包体积。
# v3.7.3 冷启 8.7 秒，这块框负责把前面那段「双击了没反应」填上。
_SPLASH = {"hwnd": 0, "msg": ""}
# v3.8.2：启动画面不再手画图案，直接播放 动画.mp4 的帧。
# 片源 2560×1440 / 30fps / 103 帧，构建期压成 640×360 的 zlib 帧序列（splash.dat），
# 运行期解一帧贴一帧 —— 屏幕上就是这段视频本身，不是重绘的近似。
_SPLASH_W, _SPLASH_H = 640, 360
_SPLASH_FPS = 30
_SPLASH_FRAMES = {}                      # 只读一次，多个线程共用
# COLORREF 是 0x00BBGGRR，跟 CSS 的 #RRGGBB 是反的
_SP_BG, _SP_GOLD, _SP_INK = 0x141110, 0x6AA8C9, 0xEFEDEC
_SP_DIM, _SP_MUTED, _SP_TRACK, _SP_CHIP = 0x80756F, 0x5C554F, 0x211D1B, 0x131719


def _splash_load_frames() -> dict:
    """读 splash.dat：magic(8) + count/w/h/fps(10) + N×(len(4) + zlib 帧)。

    这里只把整包读进内存、把每帧的偏移记下来，解压留到播放时一帧一帧做 ——
    103 帧一起解就是 95MB 常驻，不值得。
    """
    if _SPLASH_FRAMES:
        return _SPLASH_FRAMES
    path = _asset_path("splash.dat")
    if not path:
        return {}
    try:
        import struct
        with open(path, "rb") as fh:
            raw = fh.read()
        if raw[:8] != b"SNCSF001":
            log("splash: splash.dat magic mismatch, fallback to drawn")
            return {}
        count, w, h, fps = struct.unpack_from("<IHHH", raw, 8)
        offs, pos = [], 18            # 8 字节 magic + 4+2+2+2 头
        for _ in range(count):
            ln = struct.unpack_from("<I", raw, pos)[0]
            offs.append((pos + 4, ln))
            pos += 4 + ln
        _SPLASH_FRAMES.update(raw=raw, count=count, w=w, h=h,
                              fps=fps or _SPLASH_FPS, offs=offs)
        log("splash: %d frames %dx%d @%dfps, %.1f MB" %
            (count, w, h, _SPLASH_FRAMES["fps"], len(raw) / 1048576.0))
        return _SPLASH_FRAMES
    except Exception as exc:
        log("splash: load frames failed: %s" % exc)
        return {}


def _splash_frame_bytes(i: int) -> bytes:
    """解出一帧，转成 32 位 DIB 需要的 BGRX 顺序（BI_RGB 直接贴，不用再做转换）。"""
    import zlib
    fr = _SPLASH_FRAMES
    if not fr:
        return b""
    o, ln = fr["offs"][i]
    rgb = zlib.decompress(fr["raw"][o:o + ln])
    n = fr["w"] * fr["h"]
    buf = bytearray(n * 4)
    # 步长切片在 C 层跑，230k 像素约 1.5ms，比 Python 循环快两个数量级
    buf[0::4] = rgb[2::3]
    buf[1::4] = rgb[1::3]
    buf[2::4] = rgb[0::3]
    buf[3::4] = b"\xff" * n
    return bytes(buf)

_GDI = {}


def _gdi():
    """一次声明好要用的 Win32 签名。

    64 位下不声明 restype，句柄会被截成 32 位 —— 画刷/字体全变成野指针。
    """
    if _GDI:
        return _GDI
    import ctypes
    from ctypes import wintypes as wt

    u = ctypes.WinDLL("user32", use_last_error=True)
    g = ctypes.WinDLL("gdi32", use_last_error=True)
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    LRESULT = ctypes.c_ssize_t
    WNDPROC = ctypes.WINFUNCTYPE(LRESULT, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)

    class WNDCLASSW(ctypes.Structure):
        _fields_ = [("style", wt.UINT), ("lpfnWndProc", WNDPROC),
                    ("cbClsExtra", ctypes.c_int), ("cbWndExtra", ctypes.c_int),
                    ("hInstance", wt.HINSTANCE), ("hIcon", wt.HANDLE),
                    ("hCursor", wt.HANDLE), ("hbrBackground", wt.HANDLE),
                    ("lpszMenuName", wt.LPCWSTR), ("lpszClassName", wt.LPCWSTR)]

    class PAINTSTRUCT(ctypes.Structure):
        _fields_ = [("hdc", wt.HDC), ("fErase", wt.BOOL), ("rcPaint", wt.RECT),
                    ("fRestore", wt.BOOL), ("fIncUpdate", wt.BOOL),
                    ("rgbReserved", ctypes.c_byte * 32)]

    u.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
    u.DefWindowProcW.restype = LRESULT
    u.RegisterClassW.argtypes = [ctypes.POINTER(WNDCLASSW)]
    u.RegisterClassW.restype = wt.ATOM
    u.CreateWindowExW.argtypes = [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD,
                                  ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
                                  wt.HWND, wt.HANDLE, wt.HINSTANCE, wt.LPVOID]
    u.CreateWindowExW.restype = wt.HWND
    u.DestroyWindow.argtypes = [wt.HWND]
    u.DestroyWindow.restype = wt.BOOL
    u.ShowWindow.argtypes = [wt.HWND, ctypes.c_int]
    u.UpdateWindow.argtypes = [wt.HWND]
    u.BeginPaint.argtypes = [wt.HWND, ctypes.POINTER(PAINTSTRUCT)]
    u.BeginPaint.restype = wt.HDC
    u.EndPaint.argtypes = [wt.HWND, ctypes.POINTER(PAINTSTRUCT)]
    u.FillRect.argtypes = [wt.HDC, ctypes.POINTER(wt.RECT), wt.HANDLE]
    u.FrameRect.argtypes = [wt.HDC, ctypes.POINTER(wt.RECT), wt.HANDLE]
    u.SetTimer.argtypes = [wt.HWND, ctypes.c_size_t, wt.UINT, wt.HANDLE]
    u.SetTimer.restype = ctypes.c_size_t
    u.KillTimer.argtypes = [wt.HWND, ctypes.c_size_t]
    u.InvalidateRect.argtypes = [wt.HWND, ctypes.POINTER(wt.RECT), wt.BOOL]
    u.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
    u.PostQuitMessage.argtypes = [ctypes.c_int]
    u.GetMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT]
    u.GetMessageW.restype = ctypes.c_int
    u.TranslateMessage.argtypes = [ctypes.POINTER(wt.MSG)]
    u.DispatchMessageW.argtypes = [ctypes.POINTER(wt.MSG)]
    u.DispatchMessageW.restype = LRESULT
    k.GetModuleHandleW.argtypes = [wt.LPCWSTR]
    k.GetModuleHandleW.restype = wt.HINSTANCE
    u.SetWindowRgn.argtypes = [wt.HWND, wt.HANDLE, wt.BOOL]
    u.GetSystemMetrics.argtypes = [ctypes.c_int]
    u.GetSystemMetrics.restype = ctypes.c_int

    g.CreateSolidBrush.argtypes = [wt.DWORD]
    g.CreateSolidBrush.restype = wt.HANDLE
    g.CreatePen.argtypes = [ctypes.c_int, ctypes.c_int, wt.DWORD]
    g.CreatePen.restype = wt.HANDLE
    g.CreateFontW.argtypes = ([ctypes.c_int] * 5 + [wt.DWORD] * 8 + [wt.LPCWSTR])
    g.CreateFontW.restype = wt.HANDLE
    g.CreateRoundRectRgn.argtypes = [ctypes.c_int] * 6
    g.CreateRoundRectRgn.restype = wt.HANDLE
    g.SelectObject.argtypes = [wt.HDC, wt.HANDLE]
    g.SelectObject.restype = wt.HANDLE
    g.DeleteObject.argtypes = [wt.HANDLE]
    g.DeleteObject.restype = wt.BOOL
    g.GetStockObject.argtypes = [ctypes.c_int]
    g.GetStockObject.restype = wt.HANDLE
    g.SetTextColor.argtypes = [wt.HDC, wt.DWORD]
    g.SetBkMode.argtypes = [wt.HDC, ctypes.c_int]
    g.TextOutW.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int, wt.LPCWSTR, ctypes.c_int]
    g.Ellipse.argtypes = [wt.HDC] + [ctypes.c_int] * 4
    g.SaveDC.argtypes = [wt.HDC]
    g.SaveDC.restype = ctypes.c_int
    g.RestoreDC.argtypes = [wt.HDC, ctypes.c_int]

    # v3.8.2：启动画面逐帧贴图要用到的一小撮 GDI
    class BITMAPINFOHEADER(ctypes.Structure):
        _fields_ = [("biSize", wt.DWORD), ("biWidth", wt.LONG), ("biHeight", wt.LONG),
                    ("biPlanes", wt.WORD), ("biBitCount", wt.WORD),
                    ("biCompression", wt.DWORD), ("biSizeImage", wt.DWORD),
                    ("biXPelsPerMeter", wt.LONG), ("biYPelsPerMeter", wt.LONG),
                    ("biClrUsed", wt.DWORD), ("biClrImportant", wt.DWORD)]

    g.CreateDIBSection.argtypes = [wt.HDC, ctypes.POINTER(BITMAPINFOHEADER), wt.UINT,
                                   ctypes.POINTER(ctypes.c_void_p), wt.HANDLE, wt.DWORD]
    g.CreateDIBSection.restype = wt.HANDLE
    g.CreateCompatibleDC.argtypes = [wt.HDC]
    g.CreateCompatibleDC.restype = wt.HDC
    g.DeleteDC.argtypes = [wt.HDC]
    g.StretchBlt.argtypes = ([wt.HDC] + [ctypes.c_int] * 4 + [wt.HDC] +
                             [ctypes.c_int] * 4 + [wt.DWORD])
    g.SetStretchBltMode.argtypes = [wt.HDC, ctypes.c_int]
    u.GetDC.argtypes = [wt.HWND]
    u.GetDC.restype = wt.HDC
    u.ReleaseDC.argtypes = [wt.HWND, wt.HDC]
    g.GetDeviceCaps.argtypes = [wt.HDC, ctypes.c_int]
    g.GetDeviceCaps.restype = ctypes.c_int

    _GDI.update(u=u, g=g, k=k, WNDPROC=WNDPROC, WNDCLASSW=WNDCLASSW,
                PAINTSTRUCT=PAINTSTRUCT, BMI=BITMAPINFOHEADER)
    return _GDI


def _splash_thread(ver: str, ready) -> None:
    import ctypes
    from ctypes import wintypes as wt

    api = _gdi()
    u, g, k = api["u"], api["g"], api["k"]
    WNDPROC, WNDCLASSW, PAINTSTRUCT, BMI = (api["WNDPROC"], api["WNDCLASSW"],
                                            api["PAINTSTRUCT"], api["BMI"])
    st = {"msg": "正在准备画布…", "i": -1, "t0": 0.0, "playing": True}

    frames = _splash_load_frames()
    use_video = bool(frames)
    fw = frames.get("w", _SPLASH_W) if use_video else _SPLASH_W
    fh = frames.get("h", _SPLASH_H) if use_video else _SPLASH_H
    total = frames.get("count", 0) if use_video else 0

    def fill(hdc, x, y, w, h, color, edge=None):
        r = wt.RECT(int(x), int(y), int(x + w), int(y + h))
        b = g.CreateSolidBrush(color)
        u.FillRect(hdc, ctypes.byref(r), b)
        g.DeleteObject(b)
        if edge is not None:
            e = g.CreateSolidBrush(edge)
            u.FrameRect(hdc, ctypes.byref(r), e)
            g.DeleteObject(e)

    def draw_text(hdc, x, y, s, font, color):
        old = g.SelectObject(hdc, font)
        g.SetTextColor(hdc, color)
        g.SetBkMode(hdc, 1)                    # TRANSPARENT
        g.TextOutW(hdc, int(x), int(y), s, len(s))   # TextOutW 只认字符数，-1 会画 0 个
        g.SelectObject(hdc, old)

    fonts = {
        "title": g.CreateFontW(-21, 0, 0, 0, 700, 0, 0, 0, 1, 0, 0, 5, 0,
                               "Microsoft YaHei UI"),
        "sub": g.CreateFontW(-13, 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0,
                             "Microsoft YaHei UI"),
        "tip": g.CreateFontW(-12, 0, 0, 0, 400, 0, 0, 0, 1, 0, 0, 5, 0,
                             "Microsoft YaHei UI"),
    }
    pen_gold = g.CreatePen(0, 1, _SP_GOLD)
    hollow = g.GetStockObject(5)               # NULL_BRUSH / HOLLOW_BRUSH

    # 图标：拿不到 splash 帧时用 app.ico 兜底
    hicon = None
    uico = None
    try:
        ico = _icon_path()
        if ico:
            uico = ctypes.WinDLL("user32", use_last_error=True)
            uico.LoadImageW.argtypes = [wt.HINSTANCE, wt.LPCWSTR, wt.UINT,
                                       ctypes.c_int, ctypes.c_int, wt.UINT]
            uico.LoadImageW.restype = wt.HANDLE
            uico.DrawIconEx.argtypes = [wt.HDC, ctypes.c_int, ctypes.c_int,
                                        wt.HANDLE, ctypes.c_int, ctypes.c_int,
                                        wt.UINT, wt.HANDLE, wt.UINT]
            uico.DrawIconEx.restype = wt.BOOL
            uico.DestroyIcon.argtypes = [wt.HANDLE]
            uico.DestroyIcon.restype = wt.BOOL
            hicon = uico.LoadImageW(None, ico, 1, 48, 48, 0x0010)
    except Exception as exc:
        log("splash icon load failed: %s" % exc)
        hicon = None

    # ---- DPI：640×360 是设计尺寸，按系统缩放放大，贴图用 HALFTONE 拉伸 ----
    dpi = 96
    try:
        sdc = u.GetDC(None)
        if sdc:
            d = g.GetDeviceCaps(sdc, 88)       # LOGPIXELSX
            u.ReleaseDC(None, sdc)
            if d:
                dpi = d
    except Exception:
        pass
    scale = max(1.0, dpi / 96.0)
    win_w = int(round(_SPLASH_W * scale))
    win_h = int(round(_SPLASH_H * scale))

    # ---- 32 位 DIB：一帧一块，解完 memmove 进去直接贴 ----
    hbmp = hdc_mem = None
    bits = ctypes.c_void_p()
    if use_video:
        try:
            bmi = BMI()
            bmi.biSize = ctypes.sizeof(BMI)
            bmi.biWidth = fw
            bmi.biHeight = -fh                 # 负数 = 自上而下，行序跟 zlib 帧一致
            bmi.biPlanes = 1
            bmi.biBitCount = 32
            bmi.biCompression = 0              # BI_RGB
            hbmp = g.CreateDIBSection(None, ctypes.byref(bmi), 0,
                                      ctypes.byref(bits), None, 0)
            if hbmp:
                hdc_mem = g.CreateCompatibleDC(None)
                g.SelectObject(hdc_mem, hbmp)
            else:
                log("splash: CreateDIBSection failed, fallback to drawn")
                use_video = False
        except Exception as exc:
            log("splash: DIB init failed: %s" % exc)
            use_video = False

    def push_frame(idx):
        data = _splash_frame_bytes(idx)
        if data and bits:
            ctypes.memmove(bits, data, len(data))
            st["i"] = idx
            return True
        return False

    if use_video:
        push_frame(0)

    def advance():
        """按媒体时钟走帧：落后就跳帧，绝不排队补播。"""
        if not use_video or not total:
            return False
        el = time.perf_counter() - st["t0"]
        idx = int(el * frames["fps"])
        if idx > total - 1:
            idx = total - 1
        if idx != st["i"]:
            push_frame(idx)
        return idx < total - 1

    def paint(hdc):
        saved = g.SaveDC(hdc)
        try:
            if use_video and st["i"] >= 0:
                g.SetStretchBltMode(hdc, 4)    # HALFTONE
                g.StretchBlt(hdc, 0, 0, win_w, win_h, hdc_mem,
                             0, 0, fw, fh, 0x00CC0020)   # SRCCOPY
                # v3.8.14：片源自带底部进度条与标题版式，再往上压状态文字和版本号
                # 就是两套排版打架 —— 视频态只贴帧，文字只留给没有片源时的兜底界面。
                return
            # ---- 兜底：没有 splash.dat 时，退回最朴素的一块牌子 ----
            fill(hdc, 0, 0, _SPLASH_W, _SPLASH_H, _SP_BG)
            if hicon and uico:
                uico.DrawIconEx(hdc, 28, 26, hicon, 46, 46, 0, None, 0x0003)
            else:
                fill(hdc, 28, 26, 46, 46, _SP_CHIP, _SP_GOLD)
                oldp = g.SelectObject(hdc, pen_gold)
                oldb = g.SelectObject(hdc, hollow)
                g.Ellipse(hdc, 33, 44, 55, 56)
                g.Ellipse(hdc, 46, 44, 68, 56)
                g.SelectObject(hdc, oldb)
                g.SelectObject(hdc, oldp)
            draw_text(hdc, 92, 27, APP_NAME, fonts["title"], _SP_INK)
            draw_text(hdc, 93, 61, "本地画布 · v" + ver, fonts["sub"], _SP_DIM)
            draw_text(hdc, 28, _SPLASH_H - 62, st["msg"], fonts["sub"], _SP_MUTED)
            fill(hdc, 0, _SPLASH_H - 3, _SPLASH_W, 3, _SP_TRACK)
            bar = int(_SPLASH_W * 0.28)
            fill(hdc, (_SPLASH_W - bar) // 2, _SPLASH_H - 3, bar, 3, _SP_GOLD)
        finally:
            g.RestoreDC(hdc, saved)

    def on_timer(hwnd):
        if _SPLASH.get("msg"):
            st["msg"] = _SPLASH["msg"]
        if use_video:
            if st["playing"] and not advance():
                st["playing"] = False
                u.KillTimer(hwnd, 1)           # 播完停在最后一帧，不再空转
        u.InvalidateRect(hwnd, None, False)

    def wndproc(hwnd, msg, wp, lp):
        if msg == 0x000F:                      # WM_PAINT
            ps = PAINTSTRUCT()
            hdc = u.BeginPaint(hwnd, ctypes.byref(ps))
            try:
                paint(hdc)
            finally:
                u.EndPaint(hwnd, ctypes.byref(ps))
            return 0
        if msg == 0x0113:                      # WM_TIMER
            on_timer(hwnd)
            return 0
        if msg == 0x0014:                      # WM_ERASEBKGND：自己填过底了，别闪
            return 1
        if msg == 0x0010:                      # WM_CLOSE
            u.DestroyWindow(hwnd)
            return 0
        if msg == 0x0002:                      # WM_DESTROY
            u.KillTimer(hwnd, 1)
            u.PostQuitMessage(0)
            return 0
        return u.DefWindowProcW(hwnd, msg, wp, lp)

    proc = WNDPROC(wndproc)
    api["proc"] = proc                         # 保住引用，否则回调被 GC 掉会直接崩

    try:
        hinst = k.GetModuleHandleW(None)
        wc = WNDCLASSW()
        wc.style = 3                           # CS_HREDRAW | CS_VREDRAW
        wc.lpfnWndProc = proc
        wc.hInstance = hinst
        wc.lpszClassName = "SncSplashWnd"
        u.RegisterClassW(ctypes.byref(wc))

        sw, sh = u.GetSystemMetrics(0), u.GetSystemMetrics(1)
        hwnd = u.CreateWindowExW(0x00000008 | 0x00000080,   # TOPMOST | TOOLWINDOW
                                 "SncSplashWnd", APP_NAME + " · 启动中", 0x80000000,  # WS_POPUP
                                 int((sw - win_w) / 2),
                                 int((sh - win_h) / 2) - 20,
                                 win_w, win_h, None, None, hinst, None)
        if not hwnd:
            ready.set()
            return
        _SPLASH["hwnd"] = hwnd
        try:
            r = int(12 * scale)
            rgn = g.CreateRoundRectRgn(0, 0, win_w + 1, win_h + 1, r * 2, r * 2)
            if rgn:
                u.SetWindowRgn(hwnd, rgn, True)   # 成功后 region 归系统管，不要删
        except Exception:
            pass
        st["t0"] = time.perf_counter()
        u.ShowWindow(hwnd, 4)                   # SW_SHOWNOACTIVATE，不抢焦点
        u.UpdateWindow(hwnd)
        if use_video:
            u.SetTimer(hwnd, 1, 16, None)       # 16ms 一跳，靠媒体时钟决定贴第几帧
        else:
            u.SetTimer(hwnd, 1, 40, None)
        ready.set()

        def watchdog():
            """45 秒还没关就自己走 —— 万一 WebView 卡死，别留一块框挡住整个屏幕。"""
            for _ in range(45):
                time.sleep(1.0)
                if not _SPLASH.get("hwnd"):
                    return
            h = _SPLASH.get("hwnd")
            if h:
                u.PostMessageW(h, 0x0010, 0, 0)

        threading.Thread(target=watchdog, daemon=True, name="splash-wd").start()

        msg = wt.MSG()
        while u.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            u.TranslateMessage(ctypes.byref(msg))
            u.DispatchMessageW(ctypes.byref(msg))
    except Exception as exc:
        log("splash crashed: %s" % exc)
        ready.set()
    finally:
        _SPLASH["hwnd"] = 0
        try:
            if hdc_mem:
                g.DeleteDC(hdc_mem)
            if hbmp:
                g.DeleteObject(hbmp)
        except Exception:
            pass
        if hicon and uico:
            try:
                uico.DestroyIcon(hicon)
            except Exception:
                pass
        for f in fonts.values():
            try:
                g.DeleteObject(f)
            except Exception:
                pass
        try:
            g.DeleteObject(pen_gold)
        except Exception:
            pass


def splash_show(version: str = "") -> bool:
    """开启动画面，返回是否真的画出来了。失败不影响主流程。"""
    if _SPLASH.get("hwnd"):
        return True
    if os.name != "nt":
        return False
    ver = version or APP_VERSION
    ready = threading.Event()
    threading.Thread(target=_splash_thread, args=(ver, ready), daemon=True,
                     name="splash").start()
    ready.wait(1.2)                            # 等第一帧真的贴到屏幕上再往下走
    return bool(_SPLASH.get("hwnd"))


def splash_text(msg: str) -> None:
    """换一行状态文字（下一帧生效，不跨线程碰窗口）。"""
    _SPLASH["msg"] = msg
    hwnd = _SPLASH.get("hwnd")
    if hwnd:
        try:
            _GDI["u"].InvalidateRect(hwnd, None, False)
        except Exception:
            pass


def splash_close() -> None:
    """关掉启动画面。可以重复调用。"""
    hwnd = _SPLASH.get("hwnd") or 0
    _SPLASH["hwnd"] = 0
    _SPLASH["msg"] = ""
    if not hwnd:
        return
    try:
        _GDI["u"].PostMessageW(hwnd, 0x0010, 0, 0)     # WM_CLOSE
    except Exception:
        pass




def _notice(text: str, title: str = "") -> None:
    """一个朴素的信息框。只在"第二次双击"这种场景用，别处不要弹。"""
    if os.environ.get("SNC_NO_MSG"):
        return
    if os.name != "nt":
        try:
            platform_os.notify_dialog(title or APP_NAME, text)
        except Exception:
            pass
        return
    try:
        import ctypes
        ctypes.windll.user32.MessageBoxW(0, text, title or APP_NAME, 0x40)
    except Exception:
        pass


def _focus_existing_window() -> bool:
    """把已经在跑的那个窗口提到最前面（找不到返回 False）。

    这里**不能**用 webbrowser.open 兜底：系统浏览器和 WebView2 用的是两套
    profile，同一个地址进去看到的是另一份 IndexedDB —— 用户会以为画布没了。
    找不到窗口就老实说"请从任务栏/托盘打开"。
    """
    if os.name != "nt":
        try:
            return bool(platform_os.focus_existing_instance(APP_NAME))
        except Exception:
            return False
    try:
        import ctypes
        u = ctypes.windll.user32
        hwnd = u.FindWindowW(None, APP_NAME)
        if not hwnd:
            found = []

            @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
            def _enum(h, _l):
                buf = ctypes.create_unicode_buffer(256)
                u.GetWindowTextW(h, buf, 256)
                if buf.value and APP_NAME in buf.value:
                    found.append(h)
                    return False
                return True

            u.EnumWindows(_enum, 0)
            hwnd = found[0] if found else 0
        if not hwnd:
            return False
        if u.IsIconic(hwnd):
            u.ShowWindow(hwnd, 9)          # SW_RESTORE
        u.SetForegroundWindow(hwnd)
        return True
    except Exception:
        return False


def _decl_user32(user32=None, shell32=None, kernel32=None):
    """给用到的 Win32 函数声明签名。

    ctypes 不声明 argtypes 时一律按 32 位 int 传参：hInstance 这种 64 位值会直接
    "OverflowError: int too long to convert"；不声明 restype 则句柄被截成 32 位，
    托盘窗口/图标句柄都是坏的。设置一次即可，进程内所有调用方共享。
    """
    global _U32_READY
    if _U32_READY:
        return
    import ctypes
    from ctypes import wintypes as wt

    user32 = user32 or ctypes.windll.user32
    shell32 = shell32 or ctypes.windll.shell32
    kernel32 = kernel32 or ctypes.windll.kernel32

    user32.CreateWindowExW.argtypes = [
        wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD,
        ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
        wt.HWND, wt.HMENU, wt.HINSTANCE, wt.LPVOID]
    user32.CreateWindowExW.restype = wt.HWND
    user32.RegisterClassExW.argtypes = [ctypes.c_void_p]
    user32.RegisterClassExW.restype = wt.WORD
    user32.GetClassInfoExW.argtypes = [wt.HINSTANCE, wt.LPCWSTR, ctypes.c_void_p]
    user32.LoadImageW.argtypes = [wt.HINSTANCE, wt.LPCWSTR, wt.UINT,
                                  ctypes.c_int, ctypes.c_int, wt.UINT]
    user32.LoadImageW.restype = wt.HANDLE
    user32.LoadIconW.argtypes = [wt.HINSTANCE, ctypes.c_void_p]
    user32.LoadIconW.restype = wt.HANDLE
    user32.CreatePopupMenu.argtypes = []
    user32.CreatePopupMenu.restype = wt.HMENU
    user32.AppendMenuW.argtypes = [wt.HMENU, wt.UINT, ctypes.c_size_t, wt.LPCWSTR]
    user32.AppendMenuW.restype = wt.BOOL
    user32.TrackPopupMenu.argtypes = [wt.HMENU, wt.UINT, ctypes.c_int, ctypes.c_int,
                                      ctypes.c_int, wt.HWND, ctypes.c_void_p]
    user32.TrackPopupMenu.restype = ctypes.c_int
    user32.DestroyMenu.argtypes = [wt.HMENU]
    user32.SetForegroundWindow.argtypes = [wt.HWND]
    user32.SetForegroundWindow.restype = wt.BOOL
    user32.GetForegroundWindow.argtypes = []
    user32.GetForegroundWindow.restype = wt.HWND
    user32.GetWindowThreadProcessId.argtypes = [wt.HWND, ctypes.POINTER(wt.DWORD)]
    user32.GetWindowThreadProcessId.restype = wt.DWORD
    user32.AttachThreadInput.argtypes = [wt.DWORD, wt.DWORD, wt.BOOL]
    user32.AttachThreadInput.restype = wt.BOOL
    kernel32.GetCurrentThreadId.argtypes = []
    kernel32.GetCurrentThreadId.restype = wt.DWORD
    user32.BringWindowToTop.argtypes = [wt.HWND]
    user32.ShowWindow.argtypes = [wt.HWND, ctypes.c_int]
    user32.GetCursorPos.argtypes = [ctypes.POINTER(wt.POINT)]
    user32.PostMessageW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
    user32.PostQuitMessage.argtypes = [ctypes.c_int]
    user32.DefWindowProcW.argtypes = [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]
    user32.DefWindowProcW.restype = ctypes.c_ssize_t
    user32.GetMessageW.argtypes = [ctypes.POINTER(wt.MSG), wt.HWND, wt.UINT, wt.UINT]
    user32.GetMessageW.restype = ctypes.c_int
    user32.TranslateMessage.argtypes = [ctypes.POINTER(wt.MSG)]
    user32.DispatchMessageW.argtypes = [ctypes.POINTER(wt.MSG)]
    user32.IsZoomed.argtypes = [wt.HWND]
    user32.IsZoomed.restype = wt.BOOL

    shell32.Shell_NotifyIconW.argtypes = [wt.DWORD, ctypes.c_void_p]
    shell32.Shell_NotifyIconW.restype = wt.BOOL

    kernel32.GetModuleHandleW.argtypes = [wt.LPCWSTR]
    kernel32.GetModuleHandleW.restype = wt.HINSTANCE
    _U32_READY = True


class TrayIcon:
    """系统托盘图标：点 × 收进托盘，右键托盘图标才能真正退出。
    pywebview 没有托盘能力，这里直接用 Shell_NotifyIconW 搭一个。
    单独开线程 + 独立 message-only 窗口，是因为主窗口的消息循环在 WinForms 手里，
    插不进自己的 WndProc；独立窗口类 + 自己的 GetMessage 循环互不干扰。
    """

    WM_TRAY = 0x8000 + 1          # WM_APP + 1，托盘回调都用它
    ID_SHOW = 1001
    ID_SAVE = 1002
    ID_SAVE_EXIT = 1003
    ID_EXIT = 1004

    def __init__(self, tooltip: str, on_show, on_exit,
                 on_save=None, on_save_exit=None):
        self._tooltip = tooltip
        self._on_show = on_show
        self._on_exit = on_exit
        self._on_save = on_save
        self._on_save_exit = on_save_exit
        self._hwnd = 0
        self._hicon = 0
        self._ok = False
        self._wndproc_ref = None      # 回调必须留引用，否则被 GC 后消息循环会崩
        self._nid = None
        self._nid_cls = None
        self._user32 = None
        self._shell32 = None

    # ------------------------------------------------ 对外
    def start(self, timeout: float = 4.0) -> bool:
        """把托盘建起来并等它出结果；失败返回 False，调用方就别隐藏窗口了。"""
        ready = threading.Event()
        threading.Thread(target=self._run, args=(ready,), daemon=True).start()
        ready.wait(timeout)
        return self._ok

    def alive(self) -> bool:
        return bool(self._ok and self._hwnd)

    def balloon(self, title: str, text: str):
        """弹一次气泡。藏在托盘之后不吭一声，用户会以为程序被关了。"""
        if not self._nid or not self._shell32 or not self._nid_cls:
            return
        try:
            import ctypes
            nid = self._nid_cls()
            nid.cbSize = ctypes.sizeof(self._nid_cls)
            nid.hWnd = self._hwnd
            nid.uID = 1
            nid.uFlags = 0x10                      # NIF_INFO
            nid.szInfo = text[:250]
            nid.szInfoTitle = title[:60]
            nid.dwInfoFlags = 0x1                  # NIIF_INFO
            self._shell32.Shell_NotifyIconW(1, ctypes.byref(nid))   # NIM_MODIFY
        except Exception as exc:
            log("tray balloon failed: %r" % exc)

    # ------------------------------------------------ 内部
    def _run(self, ready):
        try:
            self._ok = self._setup()
        except Exception as exc:
            log("tray setup failed: %r" % exc)
            self._ok = False
        ready.set()
        if not self._ok:
            return
        try:
            self._pump()
        except Exception as exc:
            log("tray loop exited: %r" % exc)
        finally:
            self._remove_icon()

    def _setup(self) -> bool:
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        shell32 = ctypes.windll.shell32
        kernel32 = ctypes.windll.kernel32
        _decl_user32(user32, shell32, kernel32)
        self._user32, self._shell32 = user32, shell32

        WNDPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT,
                                     wintypes.WPARAM, wintypes.LPARAM)

        class WNDCLASSEXW(ctypes.Structure):
            _fields_ = [("cbSize", wintypes.UINT), ("style", wintypes.UINT),
                        ("lpfnWndProc", WNDPROC), ("cbClsExtra", ctypes.c_int),
                        ("cbWndExtra", ctypes.c_int), ("hInstance", wintypes.HINSTANCE),
                        ("hIcon", wintypes.HICON), ("hCursor", wintypes.HANDLE),
                        ("hbrBackground", wintypes.HBRUSH),
                        ("lpszMenuName", wintypes.LPCWSTR),
                        ("lpszClassName", wintypes.LPCWSTR), ("hIconSm", wintypes.HICON)]

        class GUID(ctypes.Structure):
            _fields_ = [("Data1", wintypes.DWORD), ("Data2", wintypes.WORD),
                        ("Data3", wintypes.WORD), ("Data4", ctypes.c_byte * 8)]

        class NOTIFYICONDATAW(ctypes.Structure):
            _fields_ = [("cbSize", wintypes.DWORD), ("hWnd", wintypes.HWND),
                        ("uID", wintypes.UINT), ("uFlags", wintypes.UINT),
                        ("uCallbackMessage", wintypes.UINT), ("hIcon", wintypes.HICON),
                        ("szTip", wintypes.WCHAR * 128), ("dwState", wintypes.DWORD),
                        ("dwStateMask", wintypes.DWORD), ("szInfo", wintypes.WCHAR * 256),
                        ("uVersion", wintypes.UINT), ("szInfoTitle", wintypes.WCHAR * 64),
                        ("dwInfoFlags", wintypes.DWORD), ("guidItem", GUID),
                        ("hBalloonIcon", wintypes.HICON)]

        self._header_cls = (WNDCLASSEXW, NOTIFYICONDATAW, GUID)
        self._nid_cls = NOTIFYICONDATAW

        def wndproc(hwnd, msg, wparam, lparam):
            try:
                if msg == self.WM_TRAY:
                    ev = lparam & 0xFFFF
                    if ev in (0x0202, 0x0203):         # WM_LBUTTONUP / DBLCLK
                        self._fire(self._on_show)
                    elif ev == 0x0205:                 # WM_RBUTTONUP
                        self._popup_menu()
                    return 0
                if msg == 0x0002:                      # WM_DESTROY
                    user32.PostQuitMessage(0)
                    return 0
            except Exception as exc:
                log("tray wndproc error: %r" % exc)
            return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

        self._wndproc_ref = WNDPROC(wndproc)
        hinst = kernel32.GetModuleHandleW(None)
        cls_name = "SncTrayWnd"
        wc = WNDCLASSEXW()
        wc.cbSize = ctypes.sizeof(WNDCLASSEXW)
        wc.lpfnWndProc = self._wndproc_ref
        wc.hInstance = hinst
        wc.lpszClassName = cls_name
        if not user32.RegisterClassExW(ctypes.byref(wc)):
            # 类已注册（重复启动）也算可用
            if not user32.GetClassInfoExW(hinst, cls_name, ctypes.byref(wc)):
                log("RegisterClassEx failed: %s" % ctypes.get_last_error())
                return False

        # 必须是普通顶层窗口（WS_POPUP + 挪到屏幕外且不 ShowWindow），
        # 不能用 HWND_MESSAGE：message-only 窗口当不了前台窗口，
        # TrackPopupMenu 弹出来的菜单会立刻被系统收掉。
        self._hwnd = user32.CreateWindowExW(
            0x00000080,                       # WS_EX_TOOLWINDOW：不出现在任务栏/Alt+Tab
            cls_name, self._tooltip,
            0x80000000,                       # WS_POPUP
            -32000, -32000, 0, 0,
            None, None, hinst, None)
        if not self._hwnd:
            log("CreateWindowEx for tray failed")
            return False

        icon = 0
        ico_file = _icon_path()
        if ico_file:
            # IMAGE_ICON | LR_LOADFROMFILE | LR_DEFAULTSIZE：直接吃 app.ico，
            # 不依赖 exe 资源。开发时跑 python server.py 才会是应用图标而不是蟒蛇。
            icon = user32.LoadImageW(None, ico_file, 1, 0, 0, 0x0010 | 0x0040)
            if not icon:
                log("LoadImage(app.ico) failed, falling back to exe icon")
        if not icon:
            icon = user32.LoadIconW(hinst, 1)          # exe 的第一个图标资源
        if not icon:
            icon = user32.LoadIconW(None, 32512)       # IDI_APPLICATION 兜底
        self._hicon = icon

        nid = NOTIFYICONDATAW()
        nid.cbSize = ctypes.sizeof(NOTIFYICONDATAW)
        nid.hWnd = self._hwnd
        nid.uID = 1
        nid.uFlags = 0x01 | 0x02 | 0x04                # MESSAGE | ICON | TIP
        nid.uCallbackMessage = self.WM_TRAY
        nid.hIcon = self._hicon
        nid.szTip = self._tooltip[:120]
        if not shell32.Shell_NotifyIconW(0, ctypes.byref(nid)):   # NIM_ADD
            log("Shell_NotifyIcon(NIM_ADD) failed")
            return False
        self._nid = nid
        log("tray icon ready (hwnd=%s)" % hex(self._hwnd))
        return True

    def _build_menu(self):
        """托盘右键菜单：显示主窗口 / 保存 / 退出▸（保存并退出、直接退出）。

        「退出」挂成子菜单而不是点一下就退：托盘图标太小，误点一次就丢窗口太狠，
        二级菜单把那句话讲明白。没有保存回调时（老调用方）退回只有「退出」的样子。
        """
        user32 = self._user32
        hmenu = user32.CreatePopupMenu()
        if not hmenu:
            log("tray menu: CreatePopupMenu failed")
            return 0
        user32.AppendMenuW(hmenu, 0x0000, self.ID_SHOW, "显示主窗口")
        user32.AppendMenuW(hmenu, 0x0800, 0, None)               # MF_SEPARATOR
        if self._on_save:
            user32.AppendMenuW(hmenu, 0x0000, self.ID_SAVE, "保存")
        hsub = user32.CreatePopupMenu()
        if hsub:
            if self._on_save_exit:
                user32.AppendMenuW(hsub, 0x0000, self.ID_SAVE_EXIT, "保存并退出")
            user32.AppendMenuW(hsub, 0x0000, self.ID_EXIT, "直接退出")
            user32.AppendMenuW(hmenu, 0x00000010, hsub, "退出")   # MF_POPUP
        else:
            user32.AppendMenuW(hmenu, 0x0000, self.ID_EXIT, "退出")
        return hmenu

    def _popup_menu(self):
        import ctypes
        from ctypes import wintypes
        user32 = self._user32
        kernel32 = ctypes.windll.kernel32
        hmenu = self._build_menu()
        if not hmenu:
            return
        pt = wintypes.POINT()
        user32.GetCursorPos(ctypes.byref(pt))

        # 菜单能不能留住取决于 owner 是不是"前台"。
        # 托盘窗口平时是隐藏的，SetForegroundWindow 会被系统拒绝，
        # 于是先 AttachThreadInput 借前台线程的输入状态再抢，抢完立刻解绑。
        fg = user32.GetForegroundWindow()
        tid_fg = user32.GetWindowThreadProcessId(fg, None)
        tid_me = kernel32.GetCurrentThreadId()
        attached = False
        try:
            if tid_fg and tid_fg != tid_me:
                attached = bool(user32.AttachThreadInput(tid_me, tid_fg, True))
            user32.SetForegroundWindow(self._hwnd)
        finally:
            if attached:
                user32.AttachThreadInput(tid_me, tid_fg, False)

        cmd = user32.TrackPopupMenu(hmenu, 0x0100 | 0x0002, pt.x, pt.y, 0, self._hwnd, None)
        user32.PostMessageW(self._hwnd, 0, 0, 0)
        user32.DestroyMenu(hmenu)
        log("tray menu returned %s at %s,%s" % (cmd, pt.x, pt.y))
        self._handle(cmd)

    def _handle(self, cmd):
        """菜单命令分发。单拎出来是为了能脱开弹窗直接测。"""
        if cmd == self.ID_SHOW:
            self._fire(self._on_show)
        elif cmd == self.ID_SAVE and self._on_save:
            self._fire(self._on_save)
        elif cmd == self.ID_SAVE_EXIT and self._on_save_exit:
            # v3.14 · 图标留到窗口真正关闭后由 stop() 统一收掉：先删图标再回调，
            # 一旦取消/失败，用户就既看不到窗口也没了托盘入口。
            self._fire(self._on_save_exit)
        elif cmd == self.ID_EXIT:
            self._fire(self._on_exit)

    def _fire(self, fn):
        try:
            fn()
        except Exception as exc:
            log("tray callback failed: %r" % exc)

    def _pump(self):
        import ctypes
        from ctypes import wintypes
        user32 = self._user32
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))

    def _remove_icon(self):
        if not self._nid or not self._shell32:
            return
        try:
            self._shell32.Shell_NotifyIconW(2, ctypes.byref(self._nid))   # NIM_DELETE
        except Exception:
            pass
        self._nid = None

    def stop(self):
        """从外部收掉托盘（正常退出时调用）。"""
        try:
            if self._hwnd:
                self._user32.PostMessageW(self._hwnd, 0x0002, 0, 0)       # WM_DESTROY
        except Exception:
            pass


class WindowApi:
    """页面调用 window.pywebview.api.xxx()。浏览器模式下这个对象不存在，前端自动降级。

    注意：pywebview 会把 js_api 对象的**所有公开属性**递归遍历一遍暴露给 JS
    （util.get_functions）。所以窗口引用必须挂在下划线属性上——写成 self.window
    会把整个 WinForms 对象树拖进遍历，出现
    "window.native.AccessibilityObject.Bounds.Empty.Empty.Empty…: maximum recursion depth exceeded"
    这种刷屏报错，启动也会被拖慢。
    """

    def __init__(self):
        self._window = None
        self._tray = None

    # ---- 内部 ----
    def _hwnd(self) -> int:
        return _WIN.get("hwnd") or _native_hwnd(self._window)

    # ---- 给前端 ----
    def win_state(self):
        hwnd = self._hwnd()
        is_win = (os.name == "nt")
        return {"ok": bool(hwnd) if is_win else True,
                "frameless": bool(_WIN["frameless"]),
                "platform": platform_os.platform_id(),
                "maximized": _is_zoomed(hwnd) if is_win else False,
                "hwnd": hwnd,
                "tray": bool(self._tray and self._tray.alive())}

    def win_min(self):
        try:
            self._window.minimize()
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def win_max(self):
        """切换最大化 / 还原，返回切换后的状态。无边框模式走工作区最大化，绝不挡任务栏。"""
        try:
            hwnd = self._hwnd()
            if _WIN.get("frameless") and hwnd and sys.platform.startswith("win"):
                if _is_zoomed(hwnd):
                    _work_restore(hwnd)
                else:
                    _work_maximize(hwnd)
                return {"ok": True, "maximized": _is_zoomed(hwnd)}
            if _is_zoomed(hwnd):
                self._window.restore()
            else:
                self._window.maximize()
            return {"ok": True, "maximized": _is_zoomed(hwnd)}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def win_hide(self):
        """点 × 只是收进托盘，服务继续在后台跑。

        没有托盘图标就绝不隐藏——否则窗口一没，用户既看不见也关不掉。
        这种情况下退回「关掉窗口」，跟以前一样。
        """
        if not (self._tray and self._tray.alive()):
            log("hide requested but tray unavailable; closing window instead")
            return self.win_quit()
        try:
            self._window.hide()
            log("window hidden to tray")
            self._tray.balloon(APP_NAME, "已收进托盘，右键托盘图标可以退出程序")
            return {"ok": True, "hidden": True}
        except Exception as exc:
            log("hide failed: %s" % exc)
            return {"ok": False, "error": str(exc)}

    def win_show(self):
        try:
            self._window.show()
            self._window.restore()
            _bring_to_front(self._hwnd())
            return {"ok": True}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def win_quit(self):
        """真正退出：关窗口，main 里 webview.start() 返回后收掉服务与托盘。"""
        try:
            self._window.destroy()
        except Exception as exc:
            log("win_quit destroy failed: %r" % exc)
            try:
                import ctypes
                hwnd = self._hwnd()
                if hwnd and sys.platform.startswith("win"):
                    # 跨线程 destroy 偶发卡住：退回给窗口线程投 WM_CLOSE，走系统正常关闭
                    ctypes.windll.user32.PostMessageW(hwnd, 0x0010, 0, 0)
                else:
                    return {"ok": False, "error": str(exc)}
            except Exception:
                return {"ok": False, "error": str(exc)}
        # v3.14 · 兜底「点了退出没反应」：destroy 若真的卡死，2.5s 后强制收尾。
        # 走到这里时保存已完成（或用户选了直接退出），强杀不会丢已保存的数据。
        t = threading.Timer(2.5, lambda: os._exit(0))
        t.daemon = True
        t.start()
        return {"ok": True}

    def tray_saved(self, ok=True):
        """页面写盘完成后回报一句，窗口藏在托盘里时用它弹系统气泡。

        页面 toast 在隐藏窗口里看不见，所以真正有信息量的是这个气泡。
        """
        tray = self._tray
        if tray and tray.alive():
            tray.balloon(APP_NAME,
                         "画布已保存到本机" if ok
                         else "保存失败：本机存储不可用，建议先导出画布")
        return {"ok": True}

    def app_quit(self):
        """前端确认保存完成后才调用的退出入口。

        托盘退出不再直接 destroy 窗口：先让页面弹「保存并退出 / 直接退出 / 取消」，
        等 IndexedDB 写盘 Promise 落地，前端再调这个方法来真正关窗。
        """
        log("app_quit after save confirmation")
        return self.win_quit()

    # 老名字留着，前端/测试里可能还引用
    def win_close(self):
        return self.win_quit()

    def win_drag(self, zone="move"):
        hwnd = self._hwnd()
        if not hwnd:
            return {"ok": False, "error": "no hwnd"}
        if zone != "move" and _is_zoomed(hwnd):
            return {"ok": False, "error": "maximized"}          # 最大化时不允许拉伸
        # 主路径：轮询光标自己挪窗口（不依赖捕获/消息循环，WebView2 上也稳）
        ok = _track_window_drag(hwnd, zone)
        if not ok:
            ok = _begin_system_move(hwnd, zone)                 # 兜底：交回系统
        return {"ok": bool(ok), "zone": zone}


_SNC_MIC_HOOK = {"handler": None, "patched": False}


def _patch_webview_mic_permission():
    """WebView2 麦克风放行（语音输入用，仅 Windows 生效）。

    pywebview 不处理 CoreWebView2.PermissionRequested，默认每次都会弹「是否允许
    使用麦克风」。这里包一层 EdgeChrome.on_webview_ready：它本来就是 WebView2 初始化
    完成事件（UI 线程）—— 之前试过在 loaded 事件 / 后台线程里碰 CoreWebView2，
    会跨线程卡死整个进程，所以必须挂在这个事件里。只放行 Microphone，其余权限不动。
    """
    if os.name != "nt":
        return
    if _SNC_MIC_HOOK["patched"]:
        return
    try:
        from webview.platforms import edgechromium as _ec
        orig = _ec.EdgeChrome.on_webview_ready

        def _patched_ready(self, sender, args):
            orig(self, sender, args)
            try:
                core = getattr(sender, "CoreWebView2", None)
                if core is None or _SNC_MIC_HOOK["handler"] is not None:
                    return
                from Microsoft.Web.WebView2.Core import (CoreWebView2PermissionKind,
                                                         CoreWebView2PermissionState)

                def _on_perm(s, e):
                    try:
                        if e.PermissionKind == CoreWebView2PermissionKind.Microphone:
                            e.State = CoreWebView2PermissionState.Allow
                            e.Handled = True
                    except Exception:
                        pass

                core.PermissionRequested += _on_perm
                _SNC_MIC_HOOK["handler"] = _on_perm   # 持有委托引用，防 GC
                log("webview2 mic permission hook attached")
            except Exception as exc:
                log("webview2 mic permission hook failed: %s" % exc)

        _ec.EdgeChrome.on_webview_ready = _patched_ready
        _SNC_MIC_HOOK["patched"] = True
        log("webview2 mic permission patch installed")
    except Exception as exc:
        log("webview2 mic hook patch import failed: %s" % exc)


def _install_macos_edit_menu() -> bool:
    """macOS Cocoa 主菜单补齐标准 Edit 菜单，确保 WKWebView 内 Cmd+C/V/X/A/Z 正常工作。"""
    if sys.platform != "darwin":
        return False
    try:
        import AppKit  # type: ignore[import-not-found]
        app = AppKit.NSApplication.sharedApplication()
        main_menu = app.mainMenu()
        if main_menu is None:
            main_menu = AppKit.NSMenu.alloc().initWithTitle_("")
            app.setMainMenu_(main_menu)
        for item in list(main_menu.itemArray() or []):
            title = str(item.title() or "").strip().lower()
            sub = item.submenu()
            sub_title = str(sub.title() or "").strip().lower() if sub else ""
            if title in ("edit", "编辑") or sub_title in ("edit", "编辑"):
                return True

        edit_item = AppKit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_("Edit", None, "")
        edit_menu = AppKit.NSMenu.alloc().initWithTitle_("Edit")
        specs = (
            ("Undo", "undo:", "z", AppKit.NSEventModifierFlagCommand),
            ("Redo", "redo:", "Z", AppKit.NSEventModifierFlagCommand | AppKit.NSEventModifierFlagShift),
            None,
            ("Cut", "cut:", "x", AppKit.NSEventModifierFlagCommand),
            ("Copy", "copy:", "c", AppKit.NSEventModifierFlagCommand),
            ("Paste", "paste:", "v", AppKit.NSEventModifierFlagCommand),
            ("Select All", "selectAll:", "a", AppKit.NSEventModifierFlagCommand),
        )
        for entry in specs:
            if entry is None:
                edit_menu.addItem_(AppKit.NSMenuItem.separatorItem())
                continue
            label, action, key_eq, mask = entry
            mi = AppKit.NSMenuItem.alloc().initWithTitle_action_keyEquivalent_(label, action, key_eq)
            mi.setKeyEquivalentModifierMask_(mask)
            edit_menu.addItem_(mi)
        edit_item.setSubmenu_(edit_menu)
        main_menu.addItem_(edit_item)
        log("macos cocoa Edit menu installed")
        return True
    except Exception as exc:
        log("macos cocoa Edit menu skipped: %s" % exc)
        return False


def run_native(url: str, auto_close: bool = False, wait_page: float = 25.0,
               frameless: bool = True) -> bool:
    """内嵌原生 WebView 窗口（Windows WebView2 / macOS WKWebView / Linux 源码 WebKitGTK）。"""
    try:
        import webview
    except Exception as exc:
        log("pywebview unavailable: %s" % exc)
        return False

    plat = platform_os.platform_id()
    if plat != "win":
        frameless = False

    # v3.15 · 语音输入：给 Windows EdgeChrome 打麦克风放行补丁（须在 create_window 前）
    _patch_webview_mic_permission()

    if plat == "linux":
        os.environ.setdefault("WEBKIT_DISABLE_COMPOSITING_MODE", "0")

    store = os.path.join(data_dir(), "webview")
    try:
        os.makedirs(store, exist_ok=True)
    except OSError as exc:
        log("webview profile unavailable: %s" % exc)
        store = None

    api = WindowApi()
    base = dict(width=1440, height=920, min_size=(1024, 680),
                background_color="#0A0B10", text_select=True)
    if frameless:
        # 带上 shell=1，页面首帧就按无边框布局画，不会先跳一下再下移 32px
        url = url + ("&shell=1" if "?" in url else "?shell=1")
    try:
        if frameless:
            window = webview.create_window(
                APP_NAME, url, js_api=api,
                frameless=True, transparent=True, easy_drag=False, shadow=True, **base)
        else:
            window = webview.create_window(APP_NAME, url, js_api=api, **base)
    except Exception as exc:
        # 老版本 pywebview 不认这些参数，或透明窗口创建失败 → 老老实实用系统边框
        log("frameless window unavailable (%s), falling back to native frame" % exc)
        url = url.replace("?shell=1", "").replace("&shell=1", "")
        try:
            window = webview.create_window(APP_NAME, url, js_api=api, **base)
            frameless = False
        except Exception as exc2:
            log("create_window failed: %s" % exc2)
            return False

    api._window = window
    _WIN["frame"] = window
    _WIN["frameless"] = bool(frameless)

    global NATIVE_DIALOG
    NATIVE_DIALOG = (not _SAVE_DIALOG_DISABLED) and platform_os.native_dialog_available(window)

    def on_tray_show():
        log("show window from tray")
        try:
            window.show()
            window.restore()
        except Exception as exc:
            log("show from tray failed: %s" % exc)
        _bring_to_front(_WIN["hwnd"])

    def _present_window():
        """托盘菜单点退出前先把窗口恢复出来 —— 确认框在隐藏窗口里用户根本看不见。"""
        try:
            window.show()
            window.restore()
            _bring_to_front(_WIN["hwnd"])
        except Exception as exc:
            log("present window failed: %s" % exc)

    def on_tray_exit():
        log("quit requested from tray")
        _present_window()
        # 先交给前端：有未落盘的改动就弹保存确认，保存完成再调 api.app_quit()。
        # 页面还没加载好（钩子不存在）或桥断了才直接 destroy，避免点了没反应。
        try:
            ready = window.evaluate_js("!!window.__sncRequestQuit")
            if ready:
                window.evaluate_js("window.__sncRequestQuit()")
                return
            log("quit hook not ready, closing directly")
        except Exception as exc:
            log("quit hook failed: %r" % exc)
        try:
            window.destroy()
        except Exception:
            pass

    def on_tray_save():
        """托盘「保存」：交给页面写 IndexedDB，写完页面会回 api.tray_saved 弹气泡。"""
        log("save requested from tray")
        try:
            if window.evaluate_js("!!window.__sncTraySave"):
                window.evaluate_js("window.__sncTraySave()")
                return
            log("tray save: page hook not ready")
        except Exception as exc:
            log("tray save failed: %r" % exc)

    def on_tray_save_exit():
        """托盘「保存并退出」：先写盘，成功才关窗；失败就留在原地并提示。

        保存是异步的，所以这里只负责把请求交给页面，真正 destroy 由页面
        await 完 IndexedDB 之后调 api.app_quit()。
        """
        log("save-and-quit requested from tray")
        _present_window()
        try:
            if window.evaluate_js("!!window.__sncTraySaveQuit"):
                window.evaluate_js("window.__sncTraySaveQuit()")
                return
            log("tray save-quit: page hook not ready, closing directly")
        except Exception as exc:
            log("tray save-quit failed: %r" % exc)
        try:
            window.destroy()
        except Exception:
            pass

    def on_closing():
        """macOS / Linux 点原生关闭按钮或 Cmd+Q 时尽力触发一次保存落盘，避免丢失未保存修改。"""
        if plat == "win":
            return True
        try:
            window.evaluate_js("window.__sncFlushSave && window.__sncFlushSave()")
        except Exception:
            pass
        return True

    def on_loaded():
        # 页面第一帧到了，启动画面的使命结束 —— 立刻让位给真窗口
        splash_close()
        _WIN["hwnd"] = _native_hwnd(window)
        log("window loaded: platform=%s frameless=%s hwnd=%s" % (
            plat, _WIN["frameless"], hex(_WIN["hwnd"]) if _WIN["hwnd"] else "?"))
        # 无边框窗口的圆角只能自己裁（Win10 没有 DWM 圆角偏好）
        if _WIN["frameless"] and _WIN["hwnd"] and plat == "win":
            _start_region_watcher(_WIN["hwnd"])
        if plat == "darwin":
            try:
                from PyObjCTools import AppHelper  # type: ignore[import-not-found]
                AppHelper.callAfter(_install_macos_edit_menu)
            except Exception:
                _install_macos_edit_menu()
        try:
            if not _WIN["frameless"]:
                # 退回系统边框时把 URL 里带来的 shell 样式摘掉，否则会出现两条标题栏
                window.evaluate_js("document.documentElement.classList.remove('snc-shell')")
            window.evaluate_js("window.SNC_WIN_READY && window.SNC_WIN_READY()")
        except Exception:
            pass

        # 托盘（仅 Windows）：点 × 收起来之后得有地方把它叫回来。self-test 不建，免得测试留图标。
        if os.name == "nt" and not auto_close:
            def setup_tray():
                try:
                    tray = TrayIcon(APP_NAME, on_tray_show, on_tray_exit,
                                    on_save=on_tray_save,
                                    on_save_exit=on_tray_save_exit)
                    if tray.start(4.0):
                        api._tray = tray
                        _WIN["tray"] = tray
                        try:
                            window.evaluate_js(
                                "window.SNC_TRAY_READY && window.SNC_TRAY_READY()")
                        except Exception:
                            pass
                except Exception as exc:
                    log("tray unavailable: %s" % exc)
            threading.Thread(target=setup_tray, daemon=True).start()

        # 排查用：SNC_DEBUG_JS="document.querySelector('[data-win=max]').click()"
        # 等桥注入完再执行，避免 window.pywebview 还不存在
        dbg = (os.environ.get("SNC_DEBUG_JS") or "").strip()
        if dbg:
            def run_debug_js():
                time.sleep(1.5)
                try:
                    log("debug js => %r" % (window.evaluate_js(dbg),))
                except Exception as exc:
                    log("debug js failed: %s" % exc)
            threading.Thread(target=run_debug_js, daemon=True).start()

    try:
        window.events.loaded += on_loaded
    except Exception:
        pass
    if plat != "win":
        try:
            window.events.closing += on_closing
        except Exception:
            pass

    def watchdog():
        deadline = time.time() + wait_page
        while time.time() < deadline:
            if LAST_PAGE_PING:
                return
            time.sleep(0.4)
        log("native window never requested the page; closing it")
        try:
            window.destroy()
        except Exception:
            pass

    threading.Thread(target=watchdog, daemon=True).start()

    if auto_close:
        def closer():
            deadline = time.time() + wait_page
            while time.time() < deadline and not LAST_PAGE_PING:
                time.sleep(0.2)
            time.sleep(1.0)
            try:
                window.destroy()
            except Exception:
                pass

        threading.Thread(target=closer, daemon=True).start()

    gui = "edgechromium" if plat == "win" else ("cocoa" if plat == "darwin" else "gtk")
    ico = _icon_path() or None
    start_kw = {"gui": gui}
    if store:
        start_kw["storage_path"] = store
        start_kw["private_mode"] = False
    if ico and gui != "cocoa":
        start_kw["icon"] = ico
    try:
        webview.start(**start_kw)
    except TypeError:
        start_kw.pop("icon", None)
        try:
            webview.start(**start_kw)
        except Exception as exc:
            log("webview.start failed (%s): %s" % (gui, exc))
            return False
    except Exception as exc:
        log("webview.start failed (%s): %s" % (gui, exc))
        return False
    finally:
        # 窗口已经没了还挂着 loaded 回调，pywebview 的 events 线程会在销毁后
        # 再调一次 evaluate_js，抛出 InvalidAsynchronousStateException（偶发，退出码异常）。
        try:
            window.events.loaded -= on_loaded
        except Exception:
            pass
        if plat != "win":
            try:
                window.events.closing -= on_closing
            except Exception:
                pass
        _WIN["frame"] = None

    tray = _WIN.get("tray")
    if tray:
        tray.stop()
    return bool(LAST_PAGE_PING)


def _edge_exe():
    roots = (
        os.environ.get("PROGRAMFILES(X86)"),
        os.environ.get("PROGRAMFILES"),
        os.environ.get("LOCALAPPDATA"),
    )
    for root in roots:
        if not root:
            continue
        candidate = os.path.join(root, "Microsoft", "Edge", "Application", "msedge.exe")
        if os.path.exists(candidate):
            return candidate
    return None


def _edge_window_visible(needle: str) -> bool:
    """Edge 关窗后常驻后台进程，等 proc.wait() 会永远卡住，所以要盯窗口本身。"""
    try:
        import ctypes
        from ctypes import wintypes

        found = []
        user32 = ctypes.windll.user32
        enum_proc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

        def cb(hwnd, lparam):
            try:
                if not user32.IsWindowVisible(hwnd):
                    return True
                length = user32.GetWindowTextLengthW(hwnd)
                if length <= 0:
                    return True
                buf = ctypes.create_unicode_buffer(length + 1)
                user32.GetWindowTextW(hwnd, buf, length + 1)
                if needle in buf.value:
                    found.append(hwnd)
                    return False
            except Exception:
                pass
            return True

        user32.EnumWindows(enum_proc(cb), 0)
        return bool(found)
    except Exception as exc:
        log("edge window probe failed: %s" % exc)
        return True


def run_edge_app(url: str) -> bool:
    """无标签栏、无地址栏的 Edge 应用窗口。内嵌窗口不可用时的第一退路。"""
    exe = _edge_exe()
    if not exe:
        log("edge not found; cannot use app mode")
        return False

    profile = os.path.join(data_dir(), "edge-profile")
    try:
        os.makedirs(profile, exist_ok=True)
    except OSError:
        profile = data_dir()

    args = [
        exe,
        "--app=" + url,
        "--window-size=1440,920",
        "--user-data-dir=" + profile,
        "--no-first-run",
        "--no-default-browser-check",
    ]
    try:
        proc = subprocess.Popen(args)
    except OSError as exc:
        log("edge app failed: %s" % exc)
        return False

    log("edge app window opened (pid %d)" % proc.pid)

    deadline = time.time() + 20
    while time.time() < deadline and not LAST_PAGE_PING:
        time.sleep(0.3)
    if not LAST_PAGE_PING:
        log("edge app window never appeared")
        try:
            proc.terminate()
        except Exception:
            pass
        return False

    # 页面起来了，就盯窗口可见性等用户关窗
    while _edge_window_visible("无限画布") or _edge_window_visible("SenseNova"):
        time.sleep(0.8)

    log("edge app window closed")
    try:
        proc.terminate()
    except Exception:
        pass
    return True


def _default_frameless(classic_window: bool = False, plat: str | None = None) -> bool:
    """Windows 默认无边框（除非 --classic-window），macOS / Linux 始终使用原生系统窗口栏。"""
    p = (plat or platform_os.platform_id()).strip().lower()
    return p.startswith("win") and (not classic_window)


def _linux_gtk_webview_available() -> bool:
    """探测源码运行的 Linux 宿主机是否具备图形会话与 PyGObject + WebKit2。"""
    if not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")):
        return False
    try:
        import webview  # noqa: F401
        import gi  # type: ignore[import-not-found]
        for ver in ("4.1", "4.0"):
            try:
                gi.require_version("WebKit2", ver)
                from gi.repository import WebKit2  # type: ignore[import-not-found] # noqa: F401
                return True
            except Exception:
                continue
        return False
    except Exception:
        return False


def _resolve_linux_backend(
    env_val: str | None = None,
    packaged: bool | None = None,
    gtk_ok: bool | None = None,
) -> list[str]:
    """解析 Linux 窗口后端优先级列表：支持 SNC_LINUX_BACKEND=auto|chromium|gtk|browser。"""
    raw = os.environ.get("SNC_LINUX_BACKEND", "auto") if env_val is None else env_val
    mode = str(raw or "auto").strip().lower() or "auto"
    is_pkg = _is_packaged_runtime() if packaged is None else bool(packaged)

    if mode == "browser":
        return ["browser"]
    if mode == "chromium":
        return ["chromium", "browser"]
    if mode == "gtk":
        return ["gtk", "chromium", "browser"]
    if is_pkg:
        return ["chromium", "browser"]
    has_gtk = _linux_gtk_webview_available() if gtk_ok is None else bool(gtk_ok)
    if has_gtk:
        return ["gtk", "chromium", "browser"]
    return ["chromium", "browser"]


def _build_chromium_app_cmd(
    exe: str,
    url: str,
    is_snap: bool,
    data_dir_path: str,
    home: str | None = None,
) -> tuple[list[str], bool]:
    """构造 Chromium/Chrome/Edge/Brave --app= 独立窗口命令行，规避 Ubuntu Snap 隐藏目录沙箱。"""
    cmd = [
        exe,
        "--app=" + url,
        "--window-size=1440,920",
        "--class=infinite-canvas",
        "--no-first-run",
        "--no-default-browser-check",
    ]
    if not is_snap:
        profile = os.path.join(data_dir_path, "chromium_app")
        try:
            os.makedirs(profile, exist_ok=True)
            cmd.append("--user-data-dir=" + profile)
            return cmd, True
        except OSError:
            return cmd, False

    home_dir = home if home is not None else os.path.expanduser("~")
    snap_common = os.path.join(home_dir, "snap", "chromium", "common")
    if os.path.isdir(snap_common) and os.access(snap_common, os.W_OK):
        profile = os.path.join(snap_common, "infinite-canvas")
        try:
            os.makedirs(profile, exist_ok=True)
            cmd.append("--user-data-dir=" + profile)
            return cmd, True
        except OSError:
            pass
    return cmd, False


_SHUTDOWN_EVENT = threading.Event()


def _wait_until_shutdown() -> None:
    """保持本地 HTTP 服务存活直到收到中断信号或主动退出事件（用于浏览器托管/无头模式）。"""
    try:
        while not _SHUTDOWN_EVENT.wait(0.5):
            pass
    except KeyboardInterrupt:
        pass


def run_chromium_app(url: str, wait_page: float = 20.0) -> bool:
    """使用系统 Chrome/Chromium/Edge/Brave 的 --app 独立窗口运行（macOS / Linux 主/备用壳）。"""
    exe, is_snap = platform_os.find_chromium_binary()
    if not exe:
        log("chromium-family browser not found; cannot use app mode")
        return False

    cmd, isolated = _build_chromium_app_cmd(exe, url, is_snap, data_dir())
    started = time.monotonic()
    try:
        proc = subprocess.Popen(cmd)
    except OSError as exc:
        log("chromium app failed: %s" % exc)
        return False

    log("chromium app window opened (pid %d, snap=%s, isolated=%s)" % (proc.pid, is_snap, isolated))

    deadline = time.time() + wait_page
    while time.time() < deadline and not LAST_PAGE_PING:
        rc = proc.poll()
        if rc is not None and rc != 0:
            log("chromium app exited early with rc=%s before page loaded" % rc)
            return False
        time.sleep(0.25)

    if not LAST_PAGE_PING:
        log("chromium app window never appeared")
        try:
            proc.terminate()
        except Exception:
            pass
        return False

    splash_close()
    rc = proc.poll()
    if rc is None:
        try:
            rc = proc.wait()
        except KeyboardInterrupt:
            try:
                proc.terminate()
            except Exception:
                pass
            return True

    elapsed = time.monotonic() - started
    # 若启动器在 < 3 秒内以 0 退出，说明窗口被既有浏览器进程接管（常见于 Snap/共享 profile）：
    # 绝不能立刻关掉本地服务，改为常驻托管直到用户中断退出。
    if rc == 0 and elapsed < 3.0:
        log("chromium app delegated to existing browser instance (%.2fs); keeping server alive" % elapsed)
        _wait_until_shutdown()
    else:
        log("chromium app window closed (rc=%s)" % rc)
    return True


def _run_browser_fallback(url: str, no_open: bool = False) -> None:
    if not no_open:
        webbrowser.open(url)
    splash_close()
    _wait_until_shutdown()


# --------------------------------------------------------------------------
# main
# --------------------------------------------------------------------------
def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=APP_NAME)
    parser.add_argument("--port", type=int, default=8000, help="首选端口，被占用时自动换")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--window", choices=["native", "app", "browser"], default="native",
                        help="native = 原生/推荐窗口 / app = 独立 Chromium/Edge 应用窗 / browser = 默认浏览器")
    parser.add_argument("--open", action="store_true", help="用默认浏览器打开")
    parser.add_argument("--no-open", action="store_true", help="不自动打开窗口")
    parser.add_argument("--classic-window", action="store_true",
                        help="用系统原生边框开窗（Windows 无边框在远程桌面/老显卡下闪黑时的退路）")
    parser.add_argument("--self-test", action="store_true", help="起窗即关，验证链路")
    args = parser.parse_args(argv)

    # 最先做的一件事：让屏幕上有反应。后面读配置、起服务、等 WebView 都在这块框后面进行。
    splash_show()

    global NATIVE_DIALOG
    NATIVE_DIALOG = (not _SAVE_DIALOG_DISABLED) and platform_os.native_dialog_available()

    # v3.0：老版本的单把密钥搬到多密钥槽位，别让老用户升级后变成"未配置"
    try:
        migrate_legacy_keys()
    except Exception as exc:      # 迁移失败不影响启动，页面里还能重新填
        log("migrate legacy keys failed: %s" % exc)
    # v3.18.0 / v3.19.0：旧版机器码密文无感升级为平台原生保护（Windows DPAPI / POSIX oskey:v1）
    try:
        migrate_secrets_to_native()
    except Exception as exc:
        log("migrate secrets to native failed: %s" % exc)

    env = env_map()
    key, model = load_env()
    ready = [pid for pid in all_provider_ids(env) if load_keys(pid, env)]
    # v3.8.1：端口就是存档的 origin（WebView2 的 IndexedDB 按 origin 隔离）。
    # 同一个端口上已经是本程序 → 上次那个窗口还开着，这次再起一个必然换端口，
    # 换完就是一份空白画布，用户当场以为"我的画布全没了"。这里直接复用它。
    if not args.self_test:
        running = _probe_instance(args.port, args.host)
        if running:
            log("instance already running on port %d (v%s), reuse it" % (args.port, running))
            splash_close()
            if _focus_existing_window():
                _notice("无限画布已经在运行（v%s），已切回那个窗口。\n\n"
                        "为避免多实例同时写入本地画布库或重复占用本地超分显存，"
                        "软件仅保持单一实例运行。" % running)
            else:
                _notice("无限画布已经在运行（v%s）。\n\n"
                        "请从任务栏或系统托盘/Dock 把它调出来。" % running)
            return 0

    port = free_port(args.port)
    PORT_INFO["want"] = args.port
    PORT_INFO["got"] = port
    if port != args.port:
        # 只有 8000 被别的程序占着才会走到这里。存档按 origin 隔离，换端口
        # 用户就会看到一份空画布，所以这件事必须留痕（页面也会提示）。
        log("#port drifted: wanted %d, got %d (old boards stay on %d)"
            % (args.port, port, args.port))
    server = BridgeServer((args.host, port), Handler)
    url = "http://127.0.0.1:%d/canvas.html" % port

    plat = platform_os.platform_id()
    default_frameless = _default_frameless(args.classic_window, plat=plat)

    log("=" * 54)
    log("%s   port=%d  window=%s  platform=%s" % (
        APP_NAME, port, "self-test" if args.self_test else args.window, plat))
    log("配置 %s（%s）" % (env_path(),
                          ("已配置：" + " / ".join(ready)) if ready else "尚未填写密钥"))
    log("服务 %s" % url)
    log("=" * 54)

    threading.Thread(target=server.serve_forever, daemon=True).start()
    splash_text("正在启动渲染内核…")

    if args.self_test:
        ok = run_native(url, auto_close=True, frameless=default_frameless)
        splash_close()
        log("self-test native window: %s" % ("OK" if ok else "FAILED"))
        server.shutdown()
        return 0 if ok else 1

    if args.window == "browser" or args.open:
        log("window mode: browser (no_open=%s)" % args.no_open)
        _run_browser_fallback(url, no_open=args.no_open)
    elif args.window == "app":
        opened = run_edge_app(url) if plat == "win" else run_chromium_app(url)
        if opened:
            splash_close()
            log("window mode: app")
        else:
            log("#falling back to the default browser")
            _run_browser_fallback(url, no_open=args.no_open)
    else:
        log("window mode: native")
        if plat == "win":
            if not run_native(url, frameless=default_frameless):
                if not run_edge_app(url):
                    log("#falling back to the default browser")
                    _run_browser_fallback(url, no_open=args.no_open)
        elif plat == "darwin":
            if not run_native(url, frameless=False):
                if not run_chromium_app(url):
                    log("#falling back to the default browser")
                    _run_browser_fallback(url, no_open=args.no_open)
        else:
            opened = False
            for backend in _resolve_linux_backend():
                if backend == "gtk":
                    if run_native(url, frameless=False):
                        opened = True
                        break
                elif backend == "chromium":
                    if run_chromium_app(url):
                        opened = True
                        break
                elif backend == "browser":
                    log("#falling back to the default browser")
                    _run_browser_fallback(url, no_open=args.no_open)
                    opened = True
                    break
            if not opened:
                _run_browser_fallback(url, no_open=args.no_open)
        splash_close()

    server.shutdown()
    log("window closed, service stopped")
    return 0


# ============================================================================
# v3.8.30 · 提示词资产（只存在于服务端）
# ----------------------------------------------------------------------------
# 以前这份 15 组控件字典 / 21 条内置技能 / 增强与放大指令是直接写在 canvas.src.html
# 里的，打包后谁都能在 canvas.html 里搜到全文。现在整块搬到 Python：
#   · 页面启动时通过 /api/prompt-pack.js 取一次，不进静态文件；
#   · 打包后这份数据在 server.py 里，配合 PyArmor 做字节码加密；
#   · 改提示词只改这里，前端不要重复维护第二份。
# 内容是纯数据，不做任何解释执行；PROMPT_PACK_JSON 由 tools 生成。
# ============================================================================
PROMPT_PACK_JSON = r"""{"arco":{"VERSION":"2.4-s123","SOURCE":"D5 Arco 结构化提示词/控件字典体系（仅借鉴 schema 与写法，提示词正文自撰）","RULES":{"supreme":"执行图中命令：严格保持原图比例、原视角、原机位与 1:1 的空间对齐，在此前提下生成顶尖的可视化效果。","aerialAlign":"空间对齐：建筑、地形和视角原位不变。道路及水体逐段原位保留，锁定两侧边界、宽度、转折、交叉口、桥涵和出画位置；不得平移、拓宽、拉直、改弯或新增支路。道路只改善原范围内的材质、标线与车辆，植物与配景服从现有边界，不遮盖线位。不明确的线条保留，不猜测补路。","interiorSupreme":"保持原图宽高比、视点、相机角度与 1:1 空间对齐，把给定设计渲染为真实可信的室内摄影。","interiorStructure":"原图定义了既定室内设计：保留房间尺寸、墙顶地、门窗洞口、固定柜体、家具轮廓、位置、比例与动线；保持原有画幅、透视、视场与空间关系。不新增房间、洞口、隔墙或家具，不移动物体、不改变层高。所选风格只能在上述边界内调整饰面、材质与现有软装；相机参数只描述摄影质感，不得重新取景或改变透视。","publicInteriorStructure":"在室内结构保留条款基础上：仅商业照明补完时，可在既有吊顶、柜体或展示面的合理位置补入小型射灯与隐藏灯带，保留原有灯具；不得新增吊顶造型、灯槽、墙体凹槽、展示构件或结构洞口。","storyboard":"所有分格表现同一主体、同一环境：保持身份、数量、衣着、物件设计、建筑、材质与空间关系；机位、景别与景深可变化，但不得为凑镜头而移动物体或重构场景。时段、天气、光线方向与色调保持一致，反射、透视与遮挡随机位自洽。不臆造未见房间或立面，不添加标题、字幕或水印。","timeLighting":"先辨认原图的天空与天气、既有光源、日照投影与亮斑、材质反射、窗洞与遮挡，再决定移除、保留与替换哪些光。夜间必须去掉全部日间直射日光、亮斑与太阳投影（含射入室内的阳光），不是简单压暗或调色；室内窗不再作为强日光发射面，需重建该区域材质本貌后再布光。白天目标需去掉月亮、星空与过量灯光，并按新的太阳方向重算投影方向、长度与软硬。天空亮度、光源方向、表面高光、投影、玻璃与水面反射、室内窗光必须构成同一套相干解；不透明墙体与屋顶必须挡光。保留接触阴影与环境遮蔽，保留原有材质与物体颜色，不做全局染色。","annotationRemoval":"最终成片中去除图上用于标注辅助编辑的红色矩形框、箭头、编号气泡等标记，不要保留任何编辑标注。","styleRules":[{"id":"modern-natural","confidence":"medium","re":"(现代自然|现代风格|现代风|自然现代|modern\\s*natural|modern\\s*style)"},{"id":"retro","confidence":"high","re":"(复古艺术|复古|retro|vintage)"},{"id":"minimal","confidence":"high","re":"(极简主义|极简|简约风|minimalism|minimal)"},{"id":"mediterranean","confidence":"high","re":"(地中海|mediterranean)"},{"id":"new-chinese","confidence":"high","re":"(新中式|中式庭院|new\\s*chinese)"},{"id":"country","confidence":"high","re":"(田园乡村|田园风|乡村风|rustic|country\\s*style|farmhouse)"},{"id":"japandi","confidence":"high","re":"(侘寂日式|侘寂|日式|japandi|wabi[\\s-]*sabi)"},{"id":"eclectic","confidence":"high","re":"(混搭风|混搭|eclectic|mixed\\s*style)"}],"system":"把附图、所选目标与用户要求合起来，写出针对这张图的编辑指令。只描述图像支持且有明确要求的改动；看不清或未见的特征保持原样，不臆造。这是一次定向图像编辑，不是重新做设计，也不是把图换成建筑摄影。用户手写要求优先于选项，选项优先于推断偏好；不套用固定天气、调色、植被、相机参数或电影特效，不主动补配景。","optimizer":{"t2i":"把用户的文生图需求整理成可直接使用的自然语言提示词：保留原始意图与硬约束，补全主体、环境、构图、光线、色彩、材质、氛围与可见细节；逐字保留变量占位符、比例、尺寸、数量、位置、文字与禁止项；不输出解释、JSON 包装或代码块。","i2i":"把用户的图生图需求整理成自然语言编辑指令：直接写出修改对象、部位与目标状态；原图主体、构图、透视、比例与设计布局作为内部判断依据；未指定时段时默认清晨或白天自然光，未指定机位时保持与原图一致的观察视角与构图；逐字保留变量、比例、尺寸、文字与明确禁止项。","multi":"把多图输入整理成自然语言指令：第一张是主体依据，后续图片只作为风格、材质、光影、氛围、构图或细节参考；不混淆主图主体与参考图主体，不把参考图里的无关对象加进最终画面；尽量自然描述参考关系，不机械堆叠「图1/图2」；保持与第一张主图一致的视角与构图。"},"photo":{"镜头参数":"标准镜头","相机型号":"尼康 Z9 (Nikon Z9)","光圈":"f/8","快门":"1/60s","拍摄技术":"高动态范围 (HDR) 拍摄，包围曝光，确保细节与阴影层次同时完美呈现。"},"render":{"分辨率":"超清","画面表现":"摄影，质感通透，细节丰富，植物叶片与材质纹理纤毫毕现。电影级后期调色。"}},"STRUCT":{"night":{"任务":"将图像风格转换为夜景","指令":"将输入图像的光照与氛围转换到目标时刻，同时保留所有原有物体、建筑和构图。","光照调整":{"时段":"夜间 23:00，月光与场景实际灯光。","光源":"低强度天空环境光，加上场景中已有的人工光源。","色温":"以冷色为主（4500K–8000K），辅以暖色灯光点缀。","强度":"控制低照度曝光，保留高光平滑过渡与暗部细节可读性。"},"调色逻辑":{"高光":"按目标状态塑造高光色调与曝光，保持自然的照片级真实感。","中间调":"由主导配色控制气候感知与材质响应，明暗关系连续。","阴影":"阴影色彩与目标环境一致，同时保持原图几何关系。","饱和度":"按目标状态自适应调整，平衡鲜明色彩与真实感。"},"氛围效果":{"天气提示":"在不改变几何的前提下，可包含与目标状态一致的气象迹象。","环境":"空气通透度与能见度按目标状态调整，保持空间纵深。","情绪":"与目标状态匹配的、克制而有电影感的氛围。"},"保留规则":{"保持":"原始构图、建筑几何、行人位置和物体摆放。","避免":"不得改变主体形态、布局或相机透视。"},"摄影参数":{"镜头参数":"标准镜头","相机型号":"尼康 Z9 (Nikon Z9)","光圈":"f/8","快门":"1/60s","拍摄技术":"高动态范围 (HDR) 拍摄，包围曝光，确保细节与阴影层次同时完美呈现。"},"渲染精度":{"分辨率":"超清","画面表现":"摄影，质感通透，细节丰富，植物叶片与材质纹理纤毫毕现。电影级后期调色。"}},"winter":{"任务":"将图像风格转换为冬季","指令":"将场景转换为冬季状态，降低植被活跃度，营造寒冷季节氛围，同时保留所有原有物体、建筑和构图。","季节调整":{"目标季节":"冬季休眠期，枝叶稀疏，环境呈现寒冷状态。","光照调整":"冷色日光，暖色克制，具有低湿度空气的干净对比。","配色变化":"冷蓝灰中性色、低饱和度大地色，以及少量暖色点缀。","植被变化":"落叶或稀疏树冠、休眠地被，以及符合季节的植物状态。"},"调色逻辑":{"高光":"按目标状态塑造高光色调与曝光，保持自然的照片级真实感。","中间调":"由主导配色控制气候感知与材质响应，明暗关系连续。","阴影":"阴影色彩与目标环境一致，同时保持原图几何关系。","饱和度":"按目标状态自适应调整，平衡鲜明色彩与真实感。"},"氛围效果":{"天气提示":"在不改变几何的前提下，可包含与目标状态一致的气象迹象。","环境":"空气通透度与能见度按目标状态调整，保持空间纵深。","情绪":"与目标状态匹配的、克制而有电影感的氛围。"},"保留规则":{"保持":"原始构图、建筑几何、行人位置和物体摆放。","避免":"不得改变主体形态、布局或相机透视。"},"摄影参数":{"镜头参数":"标准镜头","相机型号":"尼康 Z9 (Nikon Z9)","光圈":"f/8","快门":"1/60s","拍摄技术":"高动态范围 (HDR) 拍摄，包围曝光，确保细节与阴影层次同时完美呈现。"},"渲染精度":{"分辨率":"超清","画面表现":"摄影，质感通透，细节丰富，植物叶片与材质纹理纤毫毕现。电影级后期调色。"}},"autumn":{"任务":"将图像风格转换为秋季","指令":"将场景转换为秋季状态，调整季节性叶色并营造平静氛围，同时保留所有原有物体、建筑和构图。","季节调整":{"目标季节":"秋季过渡期，叶色转暖，植被密度降低。","光照调整":"较低太阳角度的暖色定向日光，季节性对比更加柔和。","配色变化":"琥珀色、赭石色、锈色、柔和绿色和大地中性色。","植被变化":"局部叶片变色与落叶迹象，同时遵循真实树种的生长规律。"},"调色逻辑":{"高光":"按目标状态塑造高光色调与曝光，保持自然的照片级真实感。","中间调":"由主导配色控制气候感知与材质响应，明暗关系连续。","阴影":"阴影色彩与目标环境一致，同时保持原图几何关系。","饱和度":"按目标状态自适应调整，平衡鲜明色彩与真实感。"},"氛围效果":{"天气提示":"在不改变几何的前提下，可包含与目标状态一致的气象迹象。","环境":"空气通透度与能见度按目标状态调整，保持空间纵深。","情绪":"与目标状态匹配的、克制而有电影感的氛围。"},"保留规则":{"保持":"原始构图、建筑几何、行人位置和物体摆放。","避免":"不得改变主体形态、布局或相机透视。"},"摄影参数":{"镜头参数":"标准镜头","相机型号":"尼康 Z9 (Nikon Z9)","光圈":"f/8","快门":"1/60s","拍摄技术":"高动态范围 (HDR) 拍摄，包围曝光，确保细节与阴影层次同时完美呈现。"},"渲染精度":{"分辨率":"超清","画面表现":"摄影，质感通透，细节丰富，植物叶片与材质纹理纤毫毕现。电影级后期调色。"}},"spring":{"任务":"将图像风格转换为春季","指令":"将场景转换为春季状态，恢复植被活跃度并营造和煦氛围，同时保留所有原有物体、建筑和构图。","季节调整":{"目标季节":"春季萌发期，新叶嫩绿，花境初开。","光照调整":"柔和明亮的春日天光，暖调克制，对比通透。","配色变化":"嫩绿、浅粉、米白与低饱和大地中性色。","植被变化":"新叶与少量花境，地被返青，避免盛夏般的浓荫。"},"调色逻辑":{"高光":"按目标状态塑造高光色调与曝光，保持自然的照片级真实感。","中间调":"由主导配色控制气候感知与材质响应，明暗关系连续。","阴影":"阴影色彩与目标环境一致，同时保持原图几何关系。","饱和度":"按目标状态自适应调整，平衡鲜明色彩与真实感。"},"氛围效果":{"天气提示":"在不改变几何的前提下，可包含与目标状态一致的气象迹象。","环境":"空气通透度与能见度按目标状态调整，保持空间纵深。","情绪":"与目标状态匹配的、克制而有电影感的氛围。"},"保留规则":{"保持":"原始构图、建筑几何、行人位置和物体摆放。","避免":"不得改变主体形态、布局或相机透视。"},"摄影参数":{"镜头参数":"标准镜头","相机型号":"尼康 Z9 (Nikon Z9)","光圈":"f/8","快门":"1/60s","拍摄技术":"高动态范围 (HDR) 拍摄，包围曝光，确保细节与阴影层次同时完美呈现。"},"渲染精度":{"分辨率":"超清","画面表现":"摄影，质感通透，细节丰富，植物叶片与材质纹理纤毫毕现。电影级后期调色。"}},"summer":{"任务":"将图像风格转换为夏季","指令":"将场景转换为夏季状态，强化植被浓荫与明亮通透感，同时保留所有原有物体、建筑和构图。","季节调整":{"目标季节":"夏季盛长期，树冠饱满，地被浓密。","光照调整":"高位明亮日光，投影清晰，天空通透。","配色变化":"饱和绿、深绿与明亮的暖灰中性色。","植被变化":"完整树冠、浓密地被，避免秋季色叶与落叶迹象。"},"调色逻辑":{"高光":"按目标状态塑造高光色调与曝光，保持自然的照片级真实感。","中间调":"由主导配色控制气候感知与材质响应，明暗关系连续。","阴影":"阴影色彩与目标环境一致，同时保持原图几何关系。","饱和度":"按目标状态自适应调整，平衡鲜明色彩与真实感。"},"氛围效果":{"天气提示":"在不改变几何的前提下，可包含与目标状态一致的气象迹象。","环境":"空气通透度与能见度按目标状态调整，保持空间纵深。","情绪":"与目标状态匹配的、克制而有电影感的氛围。"},"保留规则":{"保持":"原始构图、建筑几何、行人位置和物体摆放。","避免":"不得改变主体形态、布局或相机透视。"},"摄影参数":{"镜头参数":"标准镜头","相机型号":"尼康 Z9 (Nikon Z9)","光圈":"f/8","快门":"1/60s","拍摄技术":"高动态范围 (HDR) 拍摄，包围曝光，确保细节与阴影层次同时完美呈现。"},"渲染精度":{"分辨率":"超清","画面表现":"摄影，质感通透，细节丰富，植物叶片与材质纹理纤毫毕现。电影级后期调色。"}}},"STYLE_MAP":{"ink_pen":{"task":"Image_Style_Transfer_to_Ink_Pen_Drawing","style_name":"Ink Pen Drawing","instruction":"Transform the input image into a pen-and-ink drawing style while preserving all original objects, architecture, and composition.","line_language":"High-precision pen strokes with varied line weight, hatching, and contour hierarchy","texture_logic":"Cross-hatching and stippling-driven tonal construction with minimal smooth shading","color_logic":"Primarily monochrome or limited accent tones with strong black-white contrast control","atmosphere":"Graphic illustration depth through line density and negative-space rhythm","mood":"Analytical, handcrafted, and editorial"},"watercolor":{"task":"Image_Style_Transfer_to_Watercolor","style_name":"Watercolor Painting","instruction":"Transform the input image into a watercolor painting style while preserving all original objects, architecture, and composition.","line_language":"Soft or partially dissolved contour boundaries with painterly edge variation","texture_logic":"Layered translucent washes, pigment bleed, and paper-grain interaction","color_logic":"Gentle hue transitions, diluted tonal overlays, and atmospheric blending","atmosphere":"Breathable painterly space with soft ambient transitions","mood":"Poetic, light, and tranquil"}},"ART_STYLE":{"ink_pen":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素，不新增人物、植物、建筑、文字或标注。目标画风：钢笔建筑速写。以高精度钢笔线条、粗细变化、排线与轮廓层级塑造体积，保留门窗、构件与材料分缝；黑白对比强，辅以极少量点缀色。避免粗黑涂抹、脏污和结构模糊。","watercolor":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素，不新增景物或文字。目标画风：水彩建筑表现。轮廓边界柔和或局部溶解，以分层透明罩染、颜料渗色与纸纹颗粒建立层次；色相过渡柔和、饱和度克制，留白形成呼吸感。避免写实 CG 质感与浓重描边。","pencil_sketch":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素，不新增人物、植物、建筑、文字或标注。目标画风：石墨铅笔建筑素描。用清晰的主次轮廓、细密排线和轻微擦抹表达体积，保留门窗、构件和材料分缝；以纸白和石墨灰建立层次，背景轻描、主体线条明确。避免粗黑涂抹、脏污和模糊结构。","marker_rendering":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：建筑马克笔手绘表现。保留利落的细线骨架，以透明叠色、可辨笔触和局部留白表达材质、阴影与空间；采用克制的暖灰、冷灰和低饱和辅助色。避免卡通轮廓、荧光色和写实 CG 质感。","technical_linework":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：精确的黑白建筑技术线稿。白底黑线，以轮廓、遮挡边界和构件细节的线宽差异组织层级，少量细排线区分现有表面；移除照片纹理及连续明暗渐变。仅描绘原图可见结构，不生成尺寸、标注、剖切线或隐藏构造。","white_model":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：实体建筑白模摄影质感。将现有建筑和环境表面转译为哑光白色模型材料，玻璃与开口保留通透性、位置及深度；通过统一柔光、接触阴影和灰阶区分体块。不新增模型底座或摄影棚背景，不封堵门窗或抹平细部。","ink_wash":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：水墨淡彩建筑表现。建筑以细而清晰的墨线保留构造，原有景观和背景以淡墨晕染、干湿变化及克制的灰绿赭石色处理；纸白形成呼吸感。不添加山水、书法、印章或原图不存在的景物。","postdigital":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：后数字建筑插画。以精密细线叠加低饱和扁平色块、扫描纹理和微弱纸张颗粒；原有建筑使用暖白与灰色，原有植被采用冷灰绿，少量深红点缀形成视觉重点。避免写实 CG、浓重光晕和新增装饰元素。","vintage_collage":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：复古建筑竞赛拼贴。以原图已有元素作为剪贴内容，组合褪色照片纹理、米白纸底、低饱和暖灰及局部砖红，边缘带细微剪切痕迹和印刷颗粒。不拼入陌生建筑、人物、文字、边框或新场景。","risograph":"保持原有主体、建筑几何、空间布局、比例、视角、画幅及元素位置，只转换表现语言；仅处理原图已有元素。目标画风：双色或三色孔版印刷建筑插画。转为清晰线条、有限平涂色块及半调网点，以靛蓝、陶土红和纸白形成层次，使用轻微油墨颗粒。套印偏差仅作为表面质感，不移动建筑轮廓；避免写实渐变与新增海报文字。","fresh_collage":"保持原有主体、建筑几何、空间布局与透视，只转换表现语言。目标画风：现代建筑图解风微质感矢量插画。弱化粗重轮廓，用极细干净线条勾勒窗框、栏杆、墙面分缝与地面铺装；低饱和柔和配色，植物用浅绿与雾绿，建筑主体用米白与奶杏色。保留硬边缘矢量阴影塑造体量，大面积纯色中加入极微妙颗粒。拒绝 3D 物理渲染、模糊手绘感与高饱和色彩。","pop_art":"保持原有空间布局，只转换表现语言。目标画风：波普拼贴建筑插画，极端 2D 扁平。以黑白灰为主调、砖红色为唯一强调色，用清晰密集的黑色 CAD 硬线勾勒所有结构与细部；移除物理材质与写实光影，局部暗面用半调网点或规则排线。砖红色自由分布在部分建筑体块、地台或雨棚，与大面积留白交织形成平面张力。拒绝立体空间感与除砖红外的任何彩色。"},"CONTROLS":{"time":[{"v":"predawn","l":"凌晨","p":"凌晨时段光照"},{"v":"early_morning","l":"清晨","p":"清晨时段光照"},{"v":"morning","l":"上午","p":"上午时段光照"},{"v":"noon","l":"正午","p":"正午时段光照"},{"v":"afternoon","l":"下午","p":"下午时段光照"},{"v":"evening","l":"傍晚","p":"傍晚时段光照"},{"v":"nightfall","l":"入夜","p":"入夜时段光照"},{"v":"deep_night","l":"深夜","p":"深夜时段光照"}],"renderTime":[{"v":"","l":"自动","p":"自动"},{"v":"early_morning","l":"清晨","p":"清晨"},{"v":"morning","l":"上午","p":"上午"},{"v":"noon","l":"正午","p":"正午"},{"v":"afternoon","l":"午后","p":"午后"},{"v":"sunset","l":"日落","p":"日落"},{"v":"twilight","l":"暮光","p":"暮光，日落后的微光阶段，天空仍有亮度"},{"v":"night","l":"夜间","p":"夜间"}],"weather":[{"v":"","l":"自动","p":"自动天气氛围"},{"v":"clear","l":"晴朗","p":"晴朗天气氛围"},{"v":"mostly_clear","l":"少云","p":"少云天气氛围"},{"v":"partly_cloudy","l":"多云","p":"多云天气氛围"},{"v":"overcast","l":"阴天","p":"阴天天气氛围"},{"v":"mist","l":"薄雾","p":"薄雾天气氛围"},{"v":"drizzle","l":"细雨","p":"细雨天气氛围"},{"v":"snow","l":"降雪","p":"降雪天气氛围"}],"season":[{"v":"spring","l":"春季","p":"春季季相"},{"v":"summer","l":"夏季","p":"夏季季相"},{"v":"autumn","l":"秋季","p":"秋季季相"},{"v":"winter","l":"冬季","p":"冬季季相"}],"style":[{"v":"ink_pen","l":"钢笔画","p":"ink pen drawing"},{"v":"watercolor","l":"水彩画","p":"watercolor painting"},{"v":"fresh_collage","l":"小清新拼贴","p":"fresh minimal textured vector architectural illustration"},{"v":"pop_art","l":"波普风艺术","p":"pop art collage architectural line drawing illustration"},{"v":"pencil_sketch","l":"铅笔素描","p":"Pencil Sketch"},{"v":"marker_rendering","l":"马克笔手绘","p":"Marker Rendering"},{"v":"technical_linework","l":"建筑技术线稿","p":"Architectural Linework"},{"v":"white_model","l":"白模表现","p":"White Model"},{"v":"postdigital","l":"后数字建筑插画","p":"Post-digital Illustration"},{"v":"vintage_collage","l":"复古建筑拼贴","p":"Vintage Architectural Collage"},{"v":"ink_wash","l":"水墨淡彩","p":"Ink Wash"},{"v":"risograph","l":"孔版印刷","p":"Risograph"}],"layout":[{"v":"grid_4","l":"四宫格","p":"把这张图变成四宫格的分镜图"},{"v":"grid_9","l":"九宫格","p":"把这张图变成九宫格的分镜图"},{"v":"grid_16","l":"十六宫格","p":"把这张图变成十六宫格的分镜图"},{"v":"grid_25","l":"二十五宫格","p":"把这张图变成二十五宫格的分镜图"}],"building":[{"v":"office","l":"办公建筑","p":"办公建筑","children":[{"v":"high_rise_office","l":"高层办公","p":"高层办公"},{"v":"mid_rise_office","l":"多层办公","p":"多层办公"},{"v":"office_park","l":"办公园区","p":"办公园区"},{"v":"corporate_headquarters","l":"企业总部","p":"企业总部"},{"v":"general_office","l":"通用办公建筑","p":"通用办公建筑"},{"v":"office_aerial","l":"办公楼鸟瞰","p":"办公楼鸟瞰"},{"v":"office_park_aerial","l":"产业园鸟瞰","p":"产业园鸟瞰"}]},{"v":"commercial","l":"商业建筑","p":"商业建筑","children":[{"v":"flagship_store","l":"品牌旗舰店","p":"品牌旗舰店"},{"v":"commercial_street","l":"商业街","p":"商业街"},{"v":"shopping_mall","l":"购物中心","p":"购物中心"},{"v":"sales_center","l":"营销中心","p":"营销中心"},{"v":"general_commercial","l":"通用商业建筑","p":"通用商业建筑"},{"v":"commercial_aerial","l":"商业综合体鸟瞰","p":"商业综合体鸟瞰"}]},{"v":"residential","l":"住宅建筑","p":"住宅建筑","children":[{"v":"villa","l":"别墅","p":"别墅"},{"v":"mid_rise_residence","l":"多层住宅","p":"多层住宅"},{"v":"high_rise_residence","l":"高层住宅","p":"高层住宅"},{"v":"apartment","l":"公寓","p":"公寓"},{"v":"general_residential","l":"通用住宅建筑","p":"通用住宅建筑"},{"v":"residential_aerial","l":"住宅区鸟瞰","p":"住宅区鸟瞰"}]},{"v":"hospitality","l":"酒店建筑","p":"酒店建筑","children":[{"v":"urban_hotel","l":"城市酒店","p":"城市酒店"},{"v":"resort_hotel","l":"度假酒店","p":"度假酒店"},{"v":"boutique_inn","l":"民宿","p":"民宿"},{"v":"general_hotel","l":"通用酒店建筑","p":"通用酒店建筑"},{"v":"resort_aerial","l":"度假村鸟瞰","p":"度假村鸟瞰"}]},{"v":"education","l":"教育建筑","p":"教育建筑","children":[{"v":"kindergarten","l":"幼儿园","p":"幼儿园"},{"v":"school_campus","l":"校园建筑","p":"校园建筑"},{"v":"student_housing","l":"学生宿舍","p":"学生宿舍"},{"v":"research_center","l":"科研中心","p":"科研中心"},{"v":"general_education","l":"通用学校建筑","p":"通用学校建筑"},{"v":"campus_aerial","l":"校园鸟瞰","p":"校园鸟瞰"}]},{"v":"culture","l":"公共文化","p":"公共文化","children":[{"v":"museum_gallery","l":"博物馆与美术馆","p":"博物馆与美术馆"},{"v":"theater_concert","l":"剧院与音乐厅","p":"剧院与音乐厅"},{"v":"library","l":"图书馆","p":"图书馆"},{"v":"convention_center","l":"会展中心","p":"会展中心"},{"v":"stadium","l":"体育场馆","p":"体育场馆"},{"v":"religious","l":"宗教建筑","p":"宗教建筑"},{"v":"community_center","l":"社区中心","p":"社区中心"},{"v":"general_culture","l":"通用公共文化建筑","p":"通用公共文化建筑"},{"v":"culture_aerial","l":"文化建筑鸟瞰","p":"文化建筑鸟瞰"},{"v":"sports_aerial","l":"体育建筑鸟瞰","p":"体育建筑鸟瞰"}]},{"v":"healthcare","l":"医疗康养","p":"医疗康养","children":[{"v":"hospital","l":"医院","p":"医院"},{"v":"wellness_center","l":"康养中心","p":"康养中心"},{"v":"general_healthcare","l":"通用医疗建筑","p":"通用医疗建筑"}]},{"v":"countryside","l":"乡村农业","p":"乡村农业","children":[{"v":"rural_house","l":"乡村民居","p":"乡村民居"},{"v":"agricultural","l":"农业建筑","p":"农业建筑"},{"v":"rural_public","l":"乡村公共服务设施","p":"乡村公共服务设施"},{"v":"general_agricultural","l":"通用农业建筑","p":"通用农业建筑"},{"v":"agricultural_aerial","l":"农业鸟瞰","p":"农业鸟瞰"}]},{"v":"industrial","l":"工业建筑","p":"工业建筑","children":[{"v":"factory","l":"工厂","p":"工厂"},{"v":"warehouse","l":"仓储物流","p":"仓储物流"},{"v":"data_center","l":"数据中心","p":"数据中心"},{"v":"industrial_renovation","l":"改造类工业建筑","p":"改造类工业建筑"},{"v":"general_industrial","l":"通用工业建筑","p":"通用工业建筑"},{"v":"industrial_aerial","l":"工业建筑鸟瞰","p":"工业建筑鸟瞰"}]},{"v":"transport","l":"交通建筑","p":"交通建筑","children":[{"v":"bus_station","l":"汽车客运站","p":"汽车客运站"},{"v":"railway_metro","l":"铁路与地铁车站","p":"铁路与地铁车站"},{"v":"airport","l":"机场","p":"机场"},{"v":"bridge","l":"桥梁","p":"桥梁"},{"v":"pedestrian_bridge","l":"人行天桥","p":"人行天桥"},{"v":"parking_structure","l":"停车楼","p":"停车楼"},{"v":"port_terminal","l":"港口与码头","p":"港口与码头"},{"v":"general_transport","l":"通用交通建筑","p":"通用交通建筑"},{"v":"station_aerial","l":"车站鸟瞰","p":"车站鸟瞰"}]},{"v":"urban_planning","l":"城市规划","p":"城市规划","children":[{"v":"cbd","l":"中央商务区","p":"中央商务区"},{"v":"master_plan","l":"城市总体规划","p":"城市总体规划"},{"v":"residential_planning","l":"住宅区规划","p":"住宅区规划"},{"v":"tod","l":"TOD 片区","p":"TOD 片区"}]},{"v":"general_architecture","l":"通用建筑","p":"通用建筑","children":[{"v":"general_building","l":"通用建筑设计","p":"通用建筑设计"},{"v":"mixed_use","l":"城市综合体","p":"城市综合体"}]}],"landscape":[{"v":"public_realm","l":"城市开放空间","p":"城市开放空间","children":[{"v":"pocket_park","l":"口袋公园","p":"口袋公园"},{"v":"urban_park","l":"城市公园","p":"城市公园"},{"v":"public_square","l":"城市广场","p":"城市广场"},{"v":"greenway","l":"绿道","p":"绿道"},{"v":"playground","l":"健身及儿童游乐","p":"健身及儿童游乐"},{"v":"general_urban_park","l":"通用城市公园","p":"通用城市公园"},{"v":"park_aerial","l":"公园鸟瞰","p":"公园鸟瞰"}]},{"v":"nature_parks","l":"城郊公园","p":"城郊公园","children":[{"v":"wetland","l":"生态湿地","p":"生态湿地"},{"v":"country_park","l":"郊野公园","p":"郊野公园"},{"v":"national_park","l":"原生态国家公园","p":"原生态国家公园"},{"v":"camping_site","l":"露营公园","p":"露营公园"},{"v":"general_nature_park","l":"通用城郊公园","p":"通用城郊公园"}]},{"v":"commercial_office","l":"商业办公","p":"商业办公","children":[{"v":"pedestrian_street","l":"商业步行街","p":"商业步行街"},{"v":"forecourt","l":"商业办公前广场","p":"商业办公前广场"},{"v":"outdoor_dining","l":"商业外摆","p":"商业外摆"},{"v":"office_campus","l":"办公园区景观","p":"办公园区景观"},{"v":"general_commercial_office","l":"通用商业办公景观","p":"通用商业办公景观"}]},{"v":"residential_courtyard","l":"住宅花园","p":"住宅花园","children":[{"v":"private_garden","l":"私家花园","p":"私家花园"},{"v":"community_space","l":"住宅公共景观","p":"住宅公共景观"},{"v":"sales_center_display","l":"售楼处展示区","p":"售楼处展示区"},{"v":"rooftop_garden","l":"屋顶花园","p":"屋顶花园"},{"v":"entrance_court","l":"入口空间","p":"入口空间"},{"v":"general_courtyard","l":"通用庭院景观","p":"通用庭院景观"},{"v":"courtyard_aerial","l":"庭院鸟瞰","p":"庭院鸟瞰"}]},{"v":"hospitality_landscape","l":"酒店度假景观","p":"酒店度假景观","children":[{"v":"hotel_grounds","l":"酒店场地景观","p":"酒店场地景观"},{"v":"resort_landscape","l":"度假村景观","p":"度假村景观"},{"v":"pool_deck","l":"酒店泳池","p":"酒店泳池"},{"v":"boutique_inn_landscape","l":"民宿景观","p":"民宿景观"},{"v":"general_hospitality","l":"通用酒店景观","p":"通用酒店景观"}]},{"v":"cultural_landscape","l":"公共文化景观","p":"公共文化景观","children":[{"v":"campus_landscape","l":"校园景观","p":"校园景观"},{"v":"cultural_plaza","l":"文化设施景观","p":"文化设施景观"},{"v":"heritage_site","l":"文化遗址","p":"文化遗址"},{"v":"stadium_landscape","l":"体育场馆景观","p":"体育场馆景观"},{"v":"medical_campus","l":"医疗康养景观","p":"医疗康养景观"},{"v":"religious_landscape","l":"宗教景观","p":"宗教景观"},{"v":"general_cultural","l":"通用文化景观","p":"通用文化景观"}]},{"v":"rural_agricultural","l":"乡村农业景观","p":"乡村农业景观","children":[{"v":"agritourism","l":"农业观光园","p":"农业观光园"},{"v":"terraced_landscape","l":"梯田景观","p":"梯田景观"},{"v":"rural_complex","l":"田园综合体","p":"田园综合体"},{"v":"village_landscape","l":"美丽乡村","p":"美丽乡村"},{"v":"themed_town","l":"特色小镇","p":"特色小镇"},{"v":"cultural_tourism","l":"文旅度假","p":"文旅度假"},{"v":"general_rural","l":"通用农业农村景观","p":"通用农业农村景观"}]},{"v":"transport_landscape","l":"道路交通","p":"道路交通","children":[{"v":"boulevard","l":"景观大道","p":"景观大道"},{"v":"overpass_greening","l":"桥梁与高架绿化","p":"桥梁与高架绿化"},{"v":"station_forecourt","l":"站前空间","p":"站前空间"},{"v":"general_transport_landscape","l":"通用交通景观","p":"通用交通景观"}]},{"v":"landscape_styles","l":"造园风格","p":"造园风格","children":[{"v":"chinese_garden","l":"中式园林","p":"中式园林"},{"v":"zen_courtyard","l":"禅意庭院","p":"禅意庭院"},{"v":"tropical_garden","l":"热带风情","p":"热带风情"},{"v":"desert_oasis","l":"沙漠绿洲","p":"沙漠绿洲"},{"v":"european_formal","l":"欧洲皇家园林","p":"欧洲皇家园林"},{"v":"mediterranean_garden","l":"地中海景观","p":"地中海景观"}]},{"v":"structures_features","l":"构筑与小品","p":"构筑与小品","children":[{"v":"landscape_lighting","l":"景观灯具","p":"景观灯具"},{"v":"outdoor_seating","l":"户外座椅","p":"户外座椅"},{"v":"sculpture_installation","l":"艺术装置","p":"艺术装置"},{"v":"landscape_features","l":"景观小品","p":"景观小品"},{"v":"landscape_structures","l":"构筑物","p":"构筑物"},{"v":"landscape_bridge","l":"景观桥","p":"景观桥"},{"v":"general_features","l":"通用景观装置","p":"通用景观装置"}]},{"v":"waterscape","l":"水景设计","p":"水景设计","children":[{"v":"waterscape_garden","l":"水景庭院","p":"水景庭院"},{"v":"fountain_plaza","l":"喷泉广场","p":"喷泉广场"},{"v":"urban_waterfront","l":"滨水界面","p":"滨水界面"},{"v":"natural_waterfront","l":"自然水景","p":"自然水景"},{"v":"general_waterscape","l":"通用水景","p":"通用水景"}]},{"v":"general_landscape","l":"通用景观","p":"通用景观","children":[{"v":"general_landscape_design","l":"通用景观设计","p":"通用景观设计"}]}],"interiorStyle":[{"v":"","l":"沿用原图","p":"沿用原图"},{"v":"modern","l":"现代简约","p":"modern minimalist"},{"v":"nordic","l":"北欧风","p":"Scandinavian style"},{"v":"mid_century","l":"中古风","p":"mid-century modern"},{"v":"wabi_sabi","l":"侘寂风","p":"wabi-sabi style"},{"v":"french","l":"法式","p":"French classical"},{"v":"light_luxury","l":"轻奢风","p":"light luxury style"},{"v":"new_chinese","l":"新中式","p":"new Chinese style"},{"v":"japanese","l":"日式","p":"Japanese style"},{"v":"american","l":"美式","p":"American style"},{"v":"bauhaus","l":"包豪斯","p":"Bauhaus style"},{"v":"southeast_asian","l":"东南亚","p":"Southeast Asian style"},{"v":"natural_wood","l":"自然原木","p":"natural wood interiors with tactile timber grain and warm neutral textiles"},{"v":"cream","l":"奶油风","p":"soft cream tones, matte finishes and tactile upholstery"},{"v":"japandi","l":"日式北欧","p":"Japandi, restrained natural materials and calm tonal contrast"},{"v":"italian_minimalist","l":"意式极简","p":"Italian minimalism with refined stone, timber and understated finish contrasts"},{"v":"modern_french","l":"现代法式","p":"modern French, soft neutrals and restrained elegance in existing finishes and furnishings"},{"v":"american_country","l":"美式乡村","p":"American country, warm timber, natural woven fabrics and a relaxed domestic palette"},{"v":"industrial","l":"工业风","p":"industrial-inspired concrete, metal and timber finishes, without adding exposed pipes or structures"},{"v":"mediterranean","l":"地中海","p":"Mediterranean, limewash textures, natural fabrics and warm earth tones with restrained blue accents"},{"v":"eclectic","l":"混搭风","p":"a coherent eclectic mix of existing material and textile expressions with a unified palette"}],"publicInteriorStyle":[{"v":"","l":"沿用原图","p":"沿用原图"},{"v":"modern_minimalist","l":"现代简约","p":"modern minimalist interior with restrained palette, clean geometry, precise detailing, and balanced negative space"},{"v":"industrial","l":"工业风","p":"industrial finishes using concrete, metal and timber textures within existing surface divisions, without adding exposed structures or services"},{"v":"luxury","l":"轻奢风","p":"light-luxury interior with refined material layering, subtle metallic accents, and controlled premium ambience"},{"v":"tech_futuristic","l":"科技未来风","p":"tech-futuristic finish expression through refined metal, glass and a cool restrained palette within existing geometry, without adding parametric forms or screens"},{"v":"wabi_sabi","l":"侘寂风","p":"wabi-sabi interior with natural imperfections, muted earthy textures, soft light gradients, and tranquil contemplative mood"},{"v":"new_chinese","l":"新中式","p":"new-Chinese interior blending contemporary spatial order with oriental material temperament and elegant cultural details"},{"v":"commercial_general","l":"通用商业风","p":"high-quality commercial interior style with strong function clarity, robust material durability, and coherent brand atmosphere"},{"v":"natural_wood","l":"自然原木","p":"natural timber finishes, tactile grain and warm neutral fabrics within the original commercial interior design"},{"v":"nordic","l":"北欧风","p":"Scandinavian finish palette with light timber, muted textiles and understated material contrasts"},{"v":"mid_century","l":"中古风","p":"mid-century modern color and material expression through warm timber, rich textiles and subtle metal accents on existing furnishings"},{"v":"modern_french","l":"现代法式","p":"modern French finish expression with soft neutrals, refined stone and restrained metallic accents, without adding moldings or arches"},{"v":"art_deco","l":"装饰艺术","p":"Art Deco material and color expression with refined brass, deep tones and polished stone on existing surfaces, without changing the original geometry or furnishings"}],"camera":[{"v":"Canon EOS R5","l":"Canon EOS R5 · Canon RF 24 f/8.0","p":"Canon EOS R5 机身，Canon RF 24mm 镜头，光圈 f/8.0"},{"v":"Sony A7R V","l":"Sony A7R V · Sony GM 16 f/5.6","p":"Sony A7R V 机身，Sony GM 16mm 镜头，光圈 f/5.6"},{"v":"Nikon Z8","l":"Nikon Z8 · Nikon Nikkor Z 135 f/4.0","p":"Nikon Z8 机身，Nikon Nikkor Z 135mm 镜头，光圈 f/4.0"},{"v":"Fujifilm GFX 100S","l":"Fujifilm GFX 100S · Zeiss Otus 100 f/2.8","p":"Fujifilm GFX 100S 机身，Zeiss Otus 100mm 镜头，光圈 f/2.8"},{"v":"Sony A7 IV","l":"Sony A7 IV · Sony GM 85 f/1.4","p":"Sony A7 IV 机身，Sony GM 85mm 镜头，光圈 f/1.4"},{"v":"Leica M11","l":"Leica M11 · Leica Noctilux 50 f/1.2","p":"Leica M11 机身，Leica Noctilux 50mm 镜头，光圈 f/1.2"},{"v":"Hasselblad X2D","l":"Hasselblad X2D · Zeiss Batis 20 f/5.6","p":"Hasselblad X2D 机身，Zeiss Batis 20mm 镜头，光圈 f/5.6"},{"v":"ARRI ALEXA 35","l":"ARRI ALEXA 35 · Cooke Anamorphic 40 f/2.0","p":"ARRI ALEXA 35 机身，Cooke Anamorphic 40mm 镜头，光圈 f/2.0"}],"crop":[{"v":"free","l":"自由","p":"跟随原图"},{"v":"1:1","l":"1:1","p":"1:1"},{"v":"4:3","l":"4:3","p":"4:3"},{"v":"3:2","l":"3:2","p":"3:2"},{"v":"16:9","l":"16:9","p":"16:9"},{"v":"3:4","l":"3:4","p":"3:4"},{"v":"2:3","l":"2:3","p":"2:3"},{"v":"9:16","l":"9:16","p":"9:16"}],"count":[{"v":"1","l":"1 张","p":"输出 1 张"},{"v":"2","l":"2 张","p":"输出 2 张"},{"v":"3","l":"3 张","p":"输出 3 张"},{"v":"4","l":"4 张","p":"输出 4 张"}],"upscale":[{"v":"4k","l":"4K","p":"4K 放大"}],"motion":[{"v":"dolly-in","l":"平滑推进，相机向前移动","p":"平滑推进，相机向前移动（smooth dolly in, camera moves forward）"},{"v":"dolly-out","l":"平滑拉远，相机向后移动","p":"平滑拉远，相机向后移动（smooth dolly out, camera moves backward）"},{"v":"zoom-in","l":"变焦推进效果，焦距增大","p":"变焦推进效果，焦距增大（zoom in effect, focal length increases）"},{"v":"zoom-out","l":"变焦拉远效果，焦距减小","p":"变焦拉远效果，焦距减小（zoom out effect, focal length decreases）"},{"v":"pan-left","l":"相机平滑向左摇摄","p":"相机平滑向左摇摄（smooth camera pan to the left）"},{"v":"pan-right","l":"相机平滑向右摇摄","p":"相机平滑向右摇摄（smooth camera pan to the right）"},{"v":"tilt-up","l":"相机向上仰拍","p":"相机向上仰拍（camera tilts upward）"},{"v":"tilt-down","l":"相机向下俯拍","p":"相机向下俯拍（camera tilts downward）"},{"v":"truck-left","l":"相机向左平移，保持平行运动","p":"相机向左平移，保持平行运动（camera trucks left, parallel movement）"},{"v":"truck-right","l":"相机向右平移，保持平行运动","p":"相机向右平移，保持平行运动（camera trucks right, parallel movement）"},{"v":"orbit-cw","l":"相机顺时针环绕主体","p":"相机顺时针环绕主体（camera orbits clockwise around the subject）"},{"v":"orbit-ccw","l":"相机逆时针环绕主体","p":"相机逆时针环绕主体（camera orbits counter-clockwise around the subject）"},{"v":"orbit-360","l":"相机围绕主体进行 360 度环绕","p":"相机围绕主体进行 360 度环绕（full 360 degree orbit around the subject）"},{"v":"follow-subject","l":"相机平滑跟随主要主体","p":"相机平滑跟随主要主体（camera follows the main subject smoothly）"},{"v":"tracking-shot","l":"跟随运动的追踪镜头","p":"跟随运动的追踪镜头（tracking shot following movement）"},{"v":"aerial-rise","l":"航拍无人机镜头向上升起，鸟瞰视角","p":"航拍无人机镜头向上升起，鸟瞰视角（aerial drone shot rising upward, bird eye view）"},{"v":"aerial-descend","l":"航拍无人机镜头下降","p":"航拍无人机镜头下降（aerial drone shot descending）"},{"v":"aerial-flyover","l":"航拍无人机飞越镜头","p":"航拍无人机飞越镜头（aerial drone flyover shot）"},{"v":"aerial-reveal","l":"航拍揭示镜头，上升展示完整场景","p":"航拍揭示镜头，上升展示完整场景（aerial reveal shot, ascending to show full scene）"},{"v":"static-fixed","l":"静态相机，固定机位","p":"静态相机，固定机位（static camera, fixed position）"},{"v":"slight-shake","l":"轻微手持相机运动，自然感","p":"轻微手持相机运动，自然感（slight handheld camera movement, natural feel）"}]},"SKILL_KIND":{"bi-time":"time","bi-season":"season","bi-style":"style","bi-story":"story"},"CONTROL_META":[{"k":"time","t":"时段","hint":"8 时段 · 时间迁移"},{"k":"renderTime","t":"渲染时间","hint":"8 档 · 含暮光覆盖"},{"k":"weather","t":"天气","hint":"8 种天气氛围"},{"k":"season","t":"季节","hint":"4 季相"},{"k":"style","t":"目标画风","hint":"12 种画风"},{"k":"layout","t":"分镜布局","hint":"4 / 9 / 16 / 25 宫格"},{"k":"building","t":"建筑类型","hint":"两级分类","two":true},{"k":"landscape","t":"景观类型","hint":"两级分类","two":true},{"k":"interiorStyle","t":"室内风格","hint":"21 项"},{"k":"publicInteriorStyle","t":"公装风格","hint":"13 项"},{"k":"camera","t":"相机机位","hint":"8 套机身镜头"},{"k":"crop","t":"裁剪比例","hint":"8 种画幅"},{"k":"count","t":"输出张数","hint":"1–4 张"},{"k":"upscale","t":"放大档位","hint":"最高 4K"},{"k":"motion","t":"运镜描述","hint":"21 条中文短句"}]},"skills":[{"id":"bi-night","name":"夜景转换","ic":"moon","desc":"日景改夜景，保留结构与机位，暖光点亮","prompt":"把整体画面转换为夜景效果，空间结构、建筑体量与构图完全保持不变。天空呈深蓝到靛青的渐变，点缀微弱星光与月光清辉；建筑与景观轮廓在夜幕中清晰可辨。人工光源成为主要照明：暖黄色灯光从窗内透出，路灯、庭院灯与地埋灯散发柔和光晕，明暗对比增强。玻璃与水面反射夜色光泽，材质细节在低光下呈现细腻质感。整体氛围宁静而富有层次，色温偏冷、局部暖光点缀。"},{"id":"bi-blue","name":"蓝调时刻","ic":"sun","desc":"日落后 20 分钟，冷天光配暖灯光","prompt":"把时间改为日落后约 20 分钟的蓝调时刻：天空保留深蓝天色与最后一抹暖霞，环境光冷而通透。建筑与景观的室内外灯光刚好亮起，暖色光源与冷色天光形成对比。阴影柔和，地面略带湿润反射，整体克制、干净、有高级感。构图、机位与所有物体位置保持不变。"},{"id":"bi-time","name":"时间迁移","ic":"clock","desc":"换时段，光色与投影跟着走","chips":[{"k":"time","t":"时段","ph":"time","say":"把画面时间改为：{{l}}"}],"body":"只改变时段与由此带来的光色：太阳高度角与入射方向随之调整，天空颜色、环境光、投影长度与方向、材质受光与反射同步改变。建筑体量、物体位置、铺装分格、构图与机位完全不变，不新增也不删除任何物体。"},{"id":"bi-season","name":"季节迁移","ic":"leaf","desc":"春夏秋冬互换，植被与光色同步","chips":[{"k":"season","t":"季节","say":"把画面季节改为{{l}}"}],"body":"调整植被季相、地被状态与光照色温，同步改变植物叶色、地面植被与天气氛围。建筑体量、铺装分格、小品位置、构图与机位完全不变，不新增也不删除任何物体。"},{"id":"bi-style","name":"画风迁移","ic":"palette","desc":"照片转手绘插画，结构与构图不动","chips":[{"k":"style","t":"画风","say":"只把表现语言换成{{l}}","opts":[{"v":"hand","l":"手绘插画","p":"手绘建筑插画（线条干净、色块清透分层）"},{"v":"watercolor","l":"水彩","p":"水彩渲染（晕染、留白、纸纹质感）"},{"v":"ink_pen","l":"钢笔线稿","p":"钢笔线稿（白底黑线、细节清晰）"},{"v":"marker","l":"马克笔","p":"马克笔表现（笔触、色块叠加）"},{"v":"ink","l":"水墨","p":"水墨意境（晕染、留白、东方韵味）"},{"v":"flat","l":"扁平矢量","p":"扁平矢量插画（纯色块、无纹理）"},{"v":"white","l":"白模","p":"纯白模型（素模、无材质色彩）"}]}],"body":"保留原有建筑轮廓、铺装分格、树木位置、透视关系与构图；去掉照片纹理与写实光影，整体像一张风格统一的建筑表现图。不添加任何文字、标注、图框或纸张背景，物体位置与数量完全不变。"},{"id":"bi-story","name":"场景分镜","ic":"film","desc":"一张图拆成宫格分镜，多景别多角度","chips":[{"k":"layout","t":"宫格","usep":true}],"body":"每个画面表现同一场景的不同景别与角度，覆盖远景全景、中景入口、近景材质与植物细节、另一侧人视角度等不同观看距离与方向。各格保持相同的设计语言、时间段与色调，格与格之间留细白缝，画面内不出现任何文字、编号、箭头或标注。"},{"id":"bi-mat","group":"pro","name":"材质替换","ic":"cube","desc":"只换指定区域铺装，保留透视与接缝","prompt":"保持构图、视角、光照方向与所有物体位置不变，只替换指定区域的地面材质：改为浅灰花岗岩铺装（可按需改成深色木平台、透水混凝土或水洗石）。新材质需符合原透视与尺度，保留接缝线走向、细微纹理与自然磨损，反射与粗糙度与原场景光照匹配，不要新增或删除任何物体。"},{"id":"bi-view","group":"pro","name":"视角切换","ic":"eye","desc":"改鸟瞰 / 人视 / 轴测，要素位置不变","prompt":"在保持场地布局、建筑体量、植物位置与设计要素完全一致的前提下，把视角改为 35° 俯视鸟瞰（也可指定人视 1.6m 高或正轴测）。透视关系与消失点正确，不新增也不删除任何物体，画面比例与原图一致。"},{"id":"bi-hand","group":"pro","name":"手绘转效果图","ic":"pen","desc":"线稿、草图转照片级渲染","prompt":"把这张线稿 / 草图转换成照片级的建筑景观效果图：按原有线条与比例上色建模，材质写实（石材、木材、玻璃、金属、植被），加真实天光与阴影，人物与植物点缀自然。不要改变原有的空间结构、物体位置与构图。"},{"id":"bi-plan","group":"pro","name":"平面转彩图","ic":"grid","desc":"平面图转彩色分析图，可直接进汇报","prompt":"把这张平面图转换成彩色分析图：保留原有线稿与标注层级，按功能分区上色（铺装、绿化、水体、建筑、道路各用一个色系），加轻微阴影与图例色块。整体干净、克制、色调统一，可直接放进汇报 PPT。"},{"id":"bi-plant","group":"pro","name":"植物增补","ic":"tree","desc":"补乔木灌木地被层次，不遮挡主体","prompt":"在保持建筑、铺装与构图不变的前提下，补足植被层次：高层乔木形成天际线，中层灌木与观赏草柔化边界，地被与花境填充近景；注意季相与色叶搭配。植物尺度符合透视，不要遮挡主要设计要素。"},{"id":"bi-light","name":"光影增强","ic":"star","desc":"只强化明暗与质感，不增删物体","prompt":"保持构图、机位与内容完全不变，只强化明暗层次与材质质感：对比更通透，暗部保留细节，高光不过曝，石材与木材纹理更清晰，整体锐利干净。不要改变任何物体、位置与色彩关系。"},{"id":"bi-people","name":"人物氛围","ic":"people","desc":"加入自然活动人群，比例正确","prompt":"在保持场景与构图不变的前提下，自然加入人物活动：散步、交谈、儿童玩耍、推婴儿车等。人物比例与透视正确，光线方向与原场景一致，不遮挡主要设计要素；人数适度、有生活气息但不喧闹。"},{"id":"bi-sky","name":"天空替换","ic":"cloud","desc":"只换天空，光色随之协调","prompt":"只替换天空：改为多云晴空（也可指定黄昏火烧云或阴天柔光）。云层透视与光源方向与原场景一致，边缘过渡自然，建筑与树木轮廓保留，地面反射与阴影色温随之协调，其余内容完全不变。"},{"id":"bi-persp","name":"透视校正","ic":"frame","desc":"拉直竖线与水平线，修镜头畸变","prompt":"校正这张图的透视与水平线：竖线垂直、水平线水平，镜头畸变拉直，建筑比例恢复正常。同时保持原有内容、材质与光照不变，不新增或删除任何物体，画面四边不出现拉伸变形。"},{"id":"bi-water","group":"pro","name":"水景氛围","ic":"water","desc":"水面反射、涟漪与薄雾","prompt":"强化水景表现：水面加入真实反射与轻微涟漪，倒影随距离扩散，薄雾沿水面缓慢升起；夜景时添加灯光在水面的拉长倒影。其余空间结构、材质与构图保持不变。"},{"id":"bi-channel","group":"pro","name":"AI 通道图","ic":"layers","desc":"纯色分区，给后期做选区与蒙版","prompt":"把这张图转换成材质通道图：每一类材质用一种纯色平涂填充，完全去掉光影、阴影、纹理细节与明暗渐变。分类配色为——地面铺装=纯红，草地与种植区=纯绿，乔木与灌木=深绿，建筑墙体=纯蓝，玻璃门窗=纯青，座椅与景墙等小品=纯黄，天空=纯白。色块边界严格贴合原物体边缘，区域内部完全平涂，不添加描边、网格、文字、图例或边框。成图用于后期软件里做选区与蒙版。"},{"id":"r-bldg","group":"render","name":"建筑渲染","ic":"building","desc":"选建筑类型 + 时间 + 天气，出一版照片级建筑表现","head":"把这张图渲染成一张照片级的建筑表现图","chips":[{"k":"building","t":"建筑类型","cont":true,"say":"场景类型为「{{l}}」"},{"k":"time","t":"时间","ph":"time","grp":"tw","pre":"时间与天气："},{"k":"weather","t":"天气","ph":"weather","grp":"tw","pre":"时间与天气："}],"body":"严格保持原图的画面比例、视角、机位与 1:1 空间对齐：建筑体量、层数、开窗、材质分缝、铺装分格、植物与小品的数量与位置全部不变，只提升渲染质量与光色，不改方案、不增删物体。材质写实，接缝与分缝清楚，接触阴影与环境遮蔽到位，玻璃反射与室内透光可信，人物与车辆只作尺度参照，点到为止。不添加文字、标注、水印或图框。","prompt":"把这张图渲染成一张照片级的建筑表现图。严格保持原图的画面比例、视角、机位与 1:1 空间对齐：建筑体量、层数、开窗、材质分缝、铺装分格、植物与小品的数量与位置全部不变，只提升渲染质量与光色，不改方案、不增删物体。材质写实，接缝与分缝清楚，接触阴影与环境遮蔽到位，玻璃反射与室内透光可信，人物与车辆只作尺度参照，点到为止。不添加文字、标注、水印或图框。"},{"id":"r-aerial","group":"render","name":"鸟瞰渲染","ic":"aerial","desc":"固定鸟瞰俯视，道路水体逐段原位保留","head":"把这张图渲染成一张照片级的鸟瞰表现图，视角改为 45° 左右的俯视，视野覆盖完整场地","chips":[{"k":"building","t":"建筑类型","cont":true,"say":"场景类型为「{{l}}」"},{"k":"time","t":"时间","ph":"time","grp":"tw","pre":"时间与天气："},{"k":"weather","t":"天气","ph":"weather","grp":"tw","pre":"时间与天气："}],"body":"场地边界、建筑体量、道路与水体走向、植物与小品的数量位置全部保持不变，只把机位抬高、俯视展开；道路及水体逐段原位保留，锁定两侧边界、宽度、转折、交叉口、桥涵与出画位置，不平移、不拓宽、不拉直、不改弯、不新增支路，植物与配景服从现有边界、不遮盖线位。地面铺装、屋顶与场地高差按原图还原，材质写实，投影方向与太阳高度角自洽。不添加文字、标注、指北针或图框。","prompt":"把这张图渲染成一张照片级的鸟瞰表现图，视角固定为 45° 左右的俯视，视野覆盖完整场地。建筑、地形与视角原位不变；道路及水体逐段原位保留，不平移、不拓宽、不拉直、不改弯、不新增支路，植物与配景不遮盖线位。地面铺装、屋顶与场地高差按原图还原，材质写实，投影方向与太阳高度角自洽。不添加文字、标注、指北针或图框。"},{"id":"r-land","group":"render","name":"景观渲染","ic":"tree","desc":"选景观类型 + 时间 + 天气，植物与铺装层次到位","head":"把这张图渲染成一张照片级的景观表现图","chips":[{"k":"landscape","t":"景观类型","cont":true,"say":"场景类型为「{{l}}」"},{"k":"time","t":"时间","ph":"time","grp":"tw","pre":"时间与天气："},{"k":"weather","t":"天气","ph":"weather","grp":"tw","pre":"时间与天气："}],"body":"严格保持原图的场地边界、园路走向、水景轮廓、铺装分格、植物点位与所有小品的数量、位置和比例，只提升渲染质量与光色，不新增也不删除任何要素。植物按成年尺度还原冠形与疏密，乔木、灌木、地被、花境形成清楚的层次与季相；铺装接缝、材质肌理与湿润反射可信；水面反射与岸线收边自然；人物、座椅与灯具只作尺度与氛围参照。不添加文字、标注、水印或图框。","prompt":"把这张图渲染成一张照片级的景观表现图。严格保持原图的场地边界、园路走向、水景轮廓、铺装分格、植物点位与所有小品的数量、位置和比例，只提升渲染质量与光色，不新增也不删除任何要素。植物按成年尺度还原冠形与疏密，乔木、灌木、地被与花境形成清楚的层次与季相；铺装接缝、材质肌理与湿润反射可信；水面反射与岸线收边自然；人物、座椅与灯具只作尺度与氛围参照。不添加文字、标注、水印或图框。"},{"id":"r-hand","group":"render","name":"手绘渲染","ic":"pen","desc":"12 种手绘 / 插画表现语言，结构与构图不动","defaults":[{"k":"style","v":"ink_pen"}],"chips":[{"k":"style","t":"画风","art":true}]}],"enhance":"保持构图、机位、内容与色彩关系完全不变，只强化细节与材质质感：对比更通透，暗部保留细节，高光不过曝，石材与木材纹理更清晰，边缘干净锐利。不要改变任何物体。","upscale":"保持构图、内容与色彩完全不变，以更高分辨率重绘这张图：补全纹理与细节，线条与边缘清晰，不要增删任何元素，不要改变物体位置。"}"""


def prompt_pack_json() -> str:
    """页面启动时同步拉取的提示词包（JSON）。no-store，避免旧包盖住新版本。"""
    return PROMPT_PACK_JSON


# --------------------------------------------------------------------------
# v3.12.12 · 多语言提示词包（P4）
# --------------------------------------------------------------------------
# 繁体整包与技能名/说明词条由 tools/gen_pack_i18n.py 在构建期生成，
# 运行时只读文件 —— 打包环境里没有 opencc，不能在服务端现场转。
# 两个文件都走 _asset_path 找：打包后在 exe 同目录，开发时在 server.py 旁边。
# 找不到就返回空串，前端按「查不到就显示原文」回退简体，界面照常可用。
_PACK_TW_CACHE = None
_PACK_I18N_CACHE = None


def prompt_pack_tw_json() -> str:
    """繁体（zh-TW）整包：结构与简体版完全一致，只是值转成了繁体。"""
    global _PACK_TW_CACHE
    if _PACK_TW_CACHE is None:
        path = _asset_path("pack-zh-TW.json")
        text = ""
        if path:
            try:
                with open(path, "r", encoding="utf-8") as fh:
                    text = fh.read()
            except OSError:
                text = ""
        _PACK_TW_CACHE = text
    return _PACK_TW_CACHE


def prompt_pack_i18n_json() -> str:
    """技能名 / 说明的 8 语言词条（只含 name 与 desc，不含指令正文）。"""
    global _PACK_I18N_CACHE
    if _PACK_I18N_CACHE is None:
        path = _asset_path("pack-i18n.json")
        text = ""
        if path:
            try:
                with open(path, "r", encoding="utf-8") as fh:
                    text = fh.read()
            except OSError:
                text = ""
        _PACK_I18N_CACHE = text
    return _PACK_I18N_CACHE


def _send_pack(self, raw: str):
    """提示词包统一发送：拿不到就发空对象，前端回退简体，不让页面开天窗。"""
    body = (raw or "{}").encode("utf-8")
    self.send_response(200)
    self.send_header("Content-Type", "application/json; charset=utf-8")
    self.send_header("Content-Length", str(len(body)))
    self.send_header("Cache-Control", "no-store")
    self.end_headers()
    try:
        self.wfile.write(body)
    except (BrokenPipeError, ConnectionResetError):
        pass


if __name__ == "__main__":
    if getattr(sys, "frozen", False):
        redirect_streams()
    try:
        sys.exit(main())
    except SystemExit:
        raise
    except Exception as exc:  # noqa: BLE001
        log("fatal: %r" % exc)
        try:
            if os.name == "nt":
                import ctypes
                ctypes.windll.user32.MessageBoxW(0, str(exc), APP_NAME, 0x10)
            else:
                platform_os.notify_dialog(APP_NAME, str(exc))
        except Exception:
            pass
        raise