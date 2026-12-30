# -*- coding: utf-8 -*-
r"""v3.18.0 Playwright 全链路实测：旧版 IndexedDB 静默迁入 SQLite + 跨端口无感持久化。

测试四幕真实用户路径（全程隔离临时 LOCALAPPDATA 与独立 Edge Profile）：
  A. 端口 A（模拟 v3.17.0 IDB 模式）：写入大图分片画布、SVG 分片、技能、MCP、助手历史与皮肤/Lab偏好；
  B. 端口 A（升级 v3.18.0 SQLite 模式）：零弹窗静默迁移入 canvas.db，且旧 IDB 原样保留不删除；
  C. 端口 B（模拟 8000 被第三方占用导致端口漂移）：新 origin 上画布、大图、SVG、技能、MCP、皮肤、Lab 100% 在线可用，并在端口 B 上继续修改皮肤与新增画布；
  D. 回到端口 A：验证端口 B 的改动无缝同步回来（磁盘权威源压过端口 A 的陈旧 localStorage）。

跑法：
  & "C:\Users\Flish\.box-agent\box-agent-runtime\runtime\python\python.exe" tests/test_v318_migration_e2e.py
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request
import json

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

PASS = 0
FAIL = 0
FAILS = []


def check(name, ok, extra=""):
    global PASS, FAIL
    if ok:
        PASS += 1
        print("  PASS", name)
    else:
        FAIL += 1
        FAILS.append((name, extra))
        print("  FAIL", name, "->", extra)


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def start_srv(port, tmp_localapp, extra_env=None):
    env = dict(os.environ, SNC_PORT=str(port), LOCALAPPDATA=tmp_localapp)
    if extra_env:
        env.update(extra_env)
    proc = subprocess.Popen(
        [sys.executable, os.path.join(HERE, "serve.py")],
        env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    base = "http://127.0.0.1:%d" % port
    for _ in range(100):
        try:
            with urllib.request.urlopen(base + "/api/health", timeout=1) as r:
                if r.status == 200:
                    return proc, base
        except Exception:
            time.sleep(0.15)
    proc.kill()
    raise RuntimeError("server failed to start on port %d" % port)


def stop_srv(proc):
    if not proc:
        return
    proc.terminate()
    try:
        proc.wait(timeout=5)
    except Exception:
        proc.kill()


TMP_LOCAL = tempfile.mkdtemp(prefix="snc-v318-mig-local-")
TMP_PROF = tempfile.mkdtemp(prefix="snc-v318-mig-prof-")
PORT_A = free_port()
PORT_B = free_port()
while PORT_B == PORT_A:
    PORT_B = free_port()

BIG_IMG = "data:image/png;base64," + ("QUFB" * 7000)   # >28 KB -> 必进 chunks 表
BIG_SVG = '<svg xmlns="http://www.w3.org/2000/svg">' + ('<rect width="10" height="10"/>' * 900) + "</svg>"

errs = []
proc = None

try:
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            TMP_PROF, channel="msedge", viewport={"width": 1440, "height": 900}
        )
        page = ctx.pages[0] if ctx.pages else ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)))

        print("== A 模拟 v3.17.0（端口 A，纯 IndexedDB 模式写入老数据）==")
        proc, base_a = start_srv(PORT_A, TMP_LOCAL, {"SNC_STORAGE_MODE": "idb"})
        page.goto(base_a + "/canvas.html?sncseed=1", wait_until="domcontentloaded")
        page.wait_for_function("() => !!(window.SNC_BACKUP && window.SNC_BACKUP.apply)", timeout=30000)
        page.wait_for_timeout(800)

        legacy_payload = {
            "format": "snc-backup",
            "ver": 1,
            "boards": [{
                "id": "b-legacy-8000",
                "name": "老版本画布",
                "updatedAt": 1700000000000,
                "nodes": [
                    {"id": "n-img", "kind": "img", "status": "done", "dataUrl": BIG_IMG,
                     "x": 50, "y": 50, "w": 240, "h": 240},
                    {"id": "n-svg", "kind": "svg", "status": "done", "svg": BIG_SVG,
                     "x": 320, "y": 50, "w": 240, "h": 240},
                ],
                "view": {"x": 0, "y": 0, "k": 1},
            }],
            "skills": [{"id": "sk-legacy", "name": "老技能", "prompt": "p", "builtin": False}],
            "mcps": [{"id": "mcp-legacy", "name": "老MCP", "url": "http://127.0.0.1:9999"}],
            "agentHist": {"b-legacy-8000": '[{"role":"user","content":"旧对话记忆"}]'},
        }
        applied_a = page.evaluate("(obj) => window.SNC_BACKUP.apply(obj)", legacy_payload)
        check("阶段 A 老 IDB 写入成功", applied_a == 1, str(applied_a))
        page.evaluate("""() => {
            localStorage.setItem('snc.eula.v1', '1');
            localStorage.setItem('snc.skin.v1', 'editorial');
            localStorage.setItem('snc.lang', 'zh-CN');
            localStorage.setItem('snc.lab.projs', '[{"id":"lab-1","name":"旧实验工程"}]');
        }""")
        stop_srv(proc)
        proc = None

        print("\n== B 升级到 v3.18.0（端口 A，SQLite 静默迁入且保留旧 IDB）==")
        proc, base_a = start_srv(PORT_A, TMP_LOCAL, {"SNC_WANT_PORT": str(PORT_A)})
        page.goto(base_a + "/canvas.html?sncseed=1", wait_until="domcontentloaded")
        page.wait_for_function("() => !!(window.SNC_BACKUP && window.SNC_BACKUP.gather)", timeout=30000)
        page.wait_for_timeout(1500)

        db_file = os.path.join(TMP_LOCAL, "SenseNovaCanvas", "storage", "canvas.db")
        check("canvas.db 已在用户目录创建", os.path.isfile(db_file), db_file)

        with urllib.request.urlopen(base_a + "/api/store/status", timeout=3) as r:
            st_b = json.loads(r.read().decode("utf-8"))
        check("状态上报 idbMigrated=True", st_b.get("ready") and st_b.get("idbMigrated"), str(st_b))

        g_b = page.evaluate("() => window.SNC_BACKUP.gather()")
        b0 = next((b for b in (g_b.get("boards") or []) if b.get("id") == "b-legacy-8000"), None)
        check("阶段 B 静默迁移后读取到老画布", b0 is not None)
        n_img_b = next((n for n in (b0 or {}).get("nodes", []) if n.get("id") == "n-img"), {})
        n_svg_b = next((n for n in (b0 or {}).get("nodes", []) if n.get("id") == "n-svg"), {})
        check("阶段 B 大图分片完整还原", n_img_b.get("dataUrl") == BIG_IMG)
        check("阶段 B SVG 分片完整还原", n_svg_b.get("svg") == BIG_SVG)
        check("阶段 B 技能与 MCP 完整迁入",
              any(s.get("id") == "sk-legacy" for s in g_b.get("skills", []))
              and any(m.get("id") == "mcp-legacy" for m in g_b.get("mcps", [])))

        # 验证旧 IndexedDB 仍完好无损（只读迁移不删旧库）
        old_idb_cnt = page.evaluate("""() => new Promise(res => {
            const req = indexedDB.open('sensenova-canvas', 3);
            req.onsuccess = () => {
                const tx = req.result.transaction('boards', 'readonly');
                const g = tx.objectStore('boards').getAll();
                g.onsuccess = () => res((g.result || []).length);
                g.onerror = () => res(-1);
            };
            req.onerror = () => res(-1);
        })""")
        check("旧 IndexedDB 保留作只读保险（未被删）", old_idb_cnt >= 1, str(old_idb_cnt))
        stop_srv(proc)
        proc = None

        print("\n== C 模拟端口漂移（换到全新端口 B，验证 100% 无感继承）==")
        proc, base_b = start_srv(PORT_B, TMP_LOCAL, {"SNC_WANT_PORT": str(PORT_A)})
        page.goto(base_b + "/canvas.html?sncseed=1", wait_until="domcontentloaded")
        page.wait_for_function("() => !!(window.SNC_BACKUP && window.SNC_BACKUP.gather)", timeout=30000)
        page.wait_for_timeout(1200)

        kv_c = page.evaluate("""() => ({
            eula: localStorage.getItem('snc.eula.v1'),
            skin: localStorage.getItem('snc.skin.v1'),
            lang: localStorage.getItem('snc.lang'),
            lab: localStorage.getItem('snc.lab.projs'),
            hist: localStorage.getItem('snc.agent.hist.v1.b-legacy-8000')
        })""")
        check("端口 B 首帧水合 EULA/皮肤/语言/Lab/助手历史",
              kv_c["eula"] == "1" and kv_c["skin"] == "editorial" and kv_c["lang"] == "zh-CN"
              and "旧实验工程" in (kv_c["lab"] or "") and "旧对话记忆" in (kv_c["hist"] or ""),
              str(kv_c))

        g_c = page.evaluate("() => window.SNC_BACKUP.gather()")
        bc = next((b for b in (g_c.get("boards") or []) if b.get("id") == "b-legacy-8000"), None)
        check("端口 B 完整继承老画布与原图/SVG",
              bc is not None
              and any(n.get("dataUrl") == BIG_IMG for n in bc.get("nodes", []))
              and any(n.get("svg") == BIG_SVG for n in bc.get("nodes", [])))

        # 在端口 B 修改皮肤为合法皮肤 frost 并新增一块画布
        page.evaluate("""() => {
            localStorage.setItem('snc.skin.v1', 'frost');
            return window.SNC_KV_FLUSH ? window.SNC_KV_FLUSH() : true;
        }""")
        g_c["boards"].append({
            "id": "b-from-port-b", "name": "端口B新作", "updatedAt": 1700000005000,
            "nodes": [{"id": "nb1", "kind": "note", "text": "漂移端口上画的"}],
            "view": {"x": 0, "y": 0, "k": 1},
        })
        applied_c = page.evaluate("(obj) => window.SNC_BACKUP.apply(obj)", g_c)
        check("端口 B 新增画布落盘成功", applied_c >= 2, str(applied_c))
        page.wait_for_timeout(400)
        stop_srv(proc)
        proc = None

        print("\n== D 回到端口 A（验证端口 B 改动无缝同步、无脑裂）==")
        proc, base_a = start_srv(PORT_A, TMP_LOCAL, {"SNC_WANT_PORT": str(PORT_A)})
        page.goto(base_a + "/canvas.html?sncseed=1", wait_until="domcontentloaded")
        page.wait_for_function("() => !!(window.SNC_BACKUP && window.SNC_BACKUP.gather)", timeout=30000)
        page.wait_for_timeout(1000)

        skin_d = page.evaluate("() => localStorage.getItem('snc.skin.v1')")
        check("回到端口 A 后皮肤同步为端口 B 的最新值 frost", skin_d == "frost", str(skin_d))
        g_d = page.evaluate("() => window.SNC_BACKUP.gather()")
        ids_d = [b.get("id") for b in (g_d.get("boards") or [])]
        check("回到端口 A 后可见端口 B 新增画布且老画布仍在",
              "b-legacy-8000" in ids_d and "b-from-port-b" in ids_d, str(ids_d))

        check("全程零 JS 运行报错", not errs, " | ".join(errs[:3]))
        ctx.close()
finally:
    stop_srv(proc)
    shutil.rmtree(TMP_LOCAL, ignore_errors=True)
    shutil.rmtree(TMP_PROF, ignore_errors=True)

print("\n----------------------------------------------")
print("PASS %d  FAIL %d" % (PASS, FAIL))
for n, x in FAILS:
    print("  -", n, "->", x)
sys.exit(1 if FAIL else 0)
