# -*- coding: utf-8 -*-
"""接入视频通道：火山方舟 Seedance（异步任务）+ Gemini Omni（Interactions 同步）。
两家的接口都实测过：
  · 火山：POST /contents/generations/tasks → GET /contents/generations/tasks/{id} → content.video_url
  · Gemini：POST /v1beta/interactions，response_format=[{type:video}]，返回
            steps[type=model_output].content[0] = {type:video, mime_type:video/mp4, data:base64}
"""
import pathlib

p = pathlib.Path(r"E:\无限画布\proto\server.py")
s = p.read_text(encoding="utf-8")
orig = s


def rep(old, new, cnt=1):
    global s
    assert old in s, "NOT FOUND: " + old[:80]
    s = s.replace(old, new, cnt)


# ---------------- 1) Google：加 video 段 ----------------
rep('''        "base": "https://generativelanguage.googleapis.com/v1beta",
        "key_prefix": "",
        "image": [''',
    '''        "base": "https://generativelanguage.googleapis.com/v1beta",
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
        "image": [''')

# ---------------- 2) Seedream→火山：加 video 段 ----------------
rep('''        "base": "https://ark.cn-beijing.volces.com/api/v3",
        "key_prefix": "",
        "image": [''',
    '''        "base": "https://ark.cn-beijing.volces.com/api/v3",
        "key_prefix": "",
        # v3.10 · 视频：同一个火山 Key（Agent Plan 套餐也覆盖），
        # 异步两步：POST /contents/generations/tasks 拿 id → 轮询直到 succeeded。
        "video": [
            {"key": "seedance-2-5", "id": "doubao-seedance-2-5-260628", "label": "Seedance 2.5",
             "badge": "30图/10视频", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "adaptive"],
             "audio": True, "max_images": 30,
             "note": "全模态参考（图/视频/音频）· 原生音频 · 异步出片"},
            {"key": "seedance-2-0", "id": "doubao-seedance-2-0-260128", "label": "Seedance 2.0",
             "badge": "9图/3视频", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "4:3", "3:4", "adaptive"],
             "audio": True, "max_images": 9,
             "note": "上一代 · 异步出片"},
            {"key": "seedance-2-0-fast", "id": "doubao-seedance-2-0-fast-260128", "label": "Seedance 2.0 Fast",
             "badge": "快", "durations": [5, 10, 12],
             "resolutions": ["480p", "720p", "1080p"],
             "ratios": ["16:9", "9:16", "1:1", "adaptive"],
             "audio": True, "max_images": 9,
             "note": "速度快、价格低"}
        ],
        "image": [''')

# ---------------- 3) provider_state 下发 video ----------------
rep('''    text = [dict(item, provider=pid, value="%s:%s" % (pid, item["id"]))
            for item in (spec.get("text") or [])]''',
    '''    videos = []
    for item in spec.get("video") or []:
        row = dict(item)
        row["provider"] = pid
        row["value"] = "%s:%s" % (pid, item["key"])
        row["ready"] = bool(keys)
        videos.append(row)
    text = [dict(item, provider=pid, value="%s:%s" % (pid, item["id"]))
            for item in (spec.get("text") or [])]''')

rep('''        "image": images,
        "text": text,''',
    '''        "image": images,
        "video": videos,
        "text": text,''')

# ---------------- 4) 视频渲染：两家各写一个 ----------------
rep('''def _google_image_size(res) -> str:''',
    '''# ---------------------------------------------------------------------------
# 视频通道（v3.10）
#   统一返回：{ok, b64(mp4), format:"mp4", model, usage, note, elapsed}
#   两家差异都在下面两个函数里，上层只认这个返回结构。
# ---------------------------------------------------------------------------

ARK_VIDEO_POLL_TIMEOUT = 600      # 秒；Seedance 1080p 长片会跑好几分钟
ARK_VIDEO_POLL_STEP = 4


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

    url = base.rstrip("/") + "/contents/generations/tasks"
    try:
        r = requests.post(url, headers={"Authorization": "Bearer " + key,
                                        "Content-Type": "application/json"},
                          data=json.dumps(body), timeout=(10, 90))
    except requests.RequestException as exc:
        return {"ok": False, "code": "network", "error": "创建视频任务失败：%s" % exc}
    if r.status_code >= 400:
        code, msg = classify(r.status_code, r.text)
        return {"ok": False, "code": code,
                "error": "火山拒绝创建视频任务：%s" % msg, "raw": r.text[:400]}
    try:
        tid = (r.json() or {}).get("id", "")
    except ValueError:
        return {"ok": False, "code": "server", "error": "创建任务的返回不是 JSON"}
    if not tid:
        return {"ok": False, "code": "server", "error": "创建任务没拿到 id"}

    # 轮询
    deadline = time.time() + ARK_VIDEO_POLL_TIMEOUT
    last = ""
    while time.time() < deadline:
        time.sleep(ARK_VIDEO_POLL_STEP)
        try:
            q = requests.get(url + "/" + tid,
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
                        "error": "任务成功但没返回视频地址", "raw": json.dumps(d)[:300]}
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
                "status": r.status_code, "raw": r.text[:400]}
    try:
        d = r.json() or {}
    except ValueError:
        return {"ok": False, "code": "server", "error": "返回不是 JSON"}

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
                "raw": json.dumps({k: v for k, v in d.items() if k != "steps"})[:300]}
    return {"ok": True, "b64": b64, "format": "mp4" if "mp4" in mime else "mp4",
            "model": model, "usage": d.get("usage") or {},
            "note": "Gemini Omni · interaction %s" % (d.get("id") or ""),
            "elapsed": 0}


def render_video(pid, key, entry, req):
    base = (provider_spec(pid) or {}).get("base", "")
    if pid == "seedream":
        return _ark_video_task(key, base, entry, req)
    if pid == "google":
        return _google_video_interaction(key, base, entry, req)
    return {"ok": False, "code": "provider",
            "error": "这家还没有视频通道：%s" % pid}


def pick_video_target(body, env=None):
    """视频用哪家：显式 provider > 带视频能力的默认分流 > 第一个配了 Key 的。"""
    env = env_map() if env is None else env
    want_pid = str(body.get("provider") or "").strip().lower()
    want_model = str(body.get("model") or "").strip()
    order = [want_pid] if want_pid else list(PROVIDER_ORDER)
    for pid in order:
        spec = provider_spec(pid)
        if not spec or not spec.get("video"):
            continue
        keys = load_keys(pid, env)
        if not keys:
            continue
        entries = spec["video"]
        hit = None
        for e in entries:
            if want_model and (e["key"] == want_model or e["id"] == want_model):
                hit = e
                break
        if not hit:
            hit = entries[0]
        return pid, keys[0]["key"], hit, None
    return "", "", {}, ("provider", "没有可用于视频的通道（需要 Google 或火山方舟的 Key）", 400)


def _google_image_size(res) -> str:''')

p.write_text(s, encoding="utf-8")
print("server.py 视频通道已写入，%d -> %d 字符" % (len(orig), len(s)))
