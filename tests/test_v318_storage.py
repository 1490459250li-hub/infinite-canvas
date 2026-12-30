# -*- coding: utf-8 -*-
"""v3.18.0 Phase 2：SQLite WAL 权威存储（proto/storage.py）与 /api/store/* 单测。"""

from __future__ import annotations

import gzip
import http.client
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROTO = os.path.join(ROOT, "proto")
if PROTO not in sys.path:
    sys.path.insert(0, PROTO)

import server  # noqa: E402
import storage  # noqa: E402


class TestCanvasStore(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="snc-v318-store-")
        self.db_path = os.path.join(self._tmp, "storage", "canvas.db")
        self.store = storage.CanvasStore(self.db_path)

    def tearDown(self):
        self.store.close()
        shutil.rmtree(self._tmp, ignore_errors=True)

    def test_board_and_chunk_crud_and_orphan_gc(self):
        meta = {
            "id": "b-1",
            "name": "测试画布",
            "updatedAt": 1000,
            "__chunked": 1,
            "nodes": [
                {"id": "n-1", "__imgChunk": "b-1::n-1"},
                {"id": "n-2", "__imgChunk": "b-1::n-2"},
            ],
        }
        img1 = "data:image/png;base64," + "A" * 100
        img2 = "data:image/png;base64," + "B" * 100
        self.store.put_board(
            "b-1", meta,
            chunks=[{"id": "b-1::n-1", "data": img1}, {"id": "b-1::n-2", "data": img2}],
            keep_ids={"b-1::n-1", "b-1::n-2"},
        )
        boards = self.store.list_boards()
        self.assertEqual(len(boards), 1)
        self.assertEqual(boards[0]["name"], "测试画布")
        chunks = {c["id"]: c["data"] for c in self.store.get_board_chunks("b-1")}
        self.assertEqual(chunks, {"b-1::n-1": img1, "b-1::n-2": img2})

        # 增量保存：只保留 n-1（不重传 img1），删除 n-2 应自动 GC 孤儿分片
        meta2 = dict(meta, name="重命名", updatedAt=2000, nodes=[{"id": "n-1", "__imgChunk": "b-1::n-1"}])
        self.store.put_board("b-1", meta2, chunks=[], keep_ids={"b-1::n-1"})
        chunks2 = {c["id"]: c["data"] for c in self.store.get_board_chunks("b-1")}
        self.assertEqual(chunks2, {"b-1::n-1": img1})

        self.assertTrue(self.store.delete_board("b-1"))
        self.assertEqual(self.store.list_boards(), [])
        self.assertEqual(self.store.get_board_chunks("b-1"), [])

    def test_items_and_kv_crud(self):
        self.store.save_item("skills", {"id": "sk-1", "name": "精绘"})
        self.store.save_item("mcps", {"id": "m-1", "name": "本地工具"})
        self.assertEqual(self.store.list_items("skills")[0]["name"], "精绘")
        self.assertEqual(self.store.list_items("mcps")[0]["name"], "本地工具")
        self.store.delete_item("skills", "sk-1")
        self.assertEqual(self.store.list_items("skills"), [])

        self.store.set_kv_batch({"snc.skin.v1": "editorial", "snc.lang": "zh-CN"}, [])
        self.assertEqual(self.store.get_kv_all(), {"snc.skin.v1": "editorial", "snc.lang": "zh-CN"})
        self.store.set_kv_batch({}, ["snc.lang"])
        self.assertEqual(self.store.get_kv_all(), {"snc.skin.v1": "editorial"})

    def test_migrate_board_is_idempotent_and_keeps_newer_edit(self):
        old_meta = {"id": "b-mig", "name": "老画布", "updatedAt": 100, "__chunked": 1,
                    "nodes": [{"id": "n-1", "__imgChunk": "b-mig::n-1"}]}
        old_chunk = [{"id": "b-mig::n-1", "data": "data:image/png;base64,OLD1"}]
        self.assertTrue(self.store.migrate_board(old_meta, old_chunk))
        # 重复迁移同一版本应幂等跳过
        self.assertFalse(self.store.migrate_board(old_meta, old_chunk))

        # 用户已更新到 updatedAt=200 后，再跑老迁移绝不覆盖新作
        new_meta = {"id": "b-mig", "name": "新编辑", "updatedAt": 200, "__chunked": 1,
                    "nodes": [{"id": "n-1", "__imgChunk": "b-mig::n-1"}]}
        new_chunk = [{"id": "b-mig::n-1", "data": "data:image/png;base64,NEW2"}]
        self.store.put_board("b-mig", new_meta, new_chunk, keep_ids={"b-mig::n-1"})
        self.assertFalse(self.store.migrate_board(old_meta, old_chunk))
        self.assertEqual(self.store.list_boards()[0]["name"], "新编辑")
        self.assertEqual(self.store.get_board_chunks("b-mig")[0]["data"], "data:image/png;base64,NEW2")

        st = self.store.status(has_legacy_8000=True)
        self.assertFalse(st["idbMigrated"])
        self.store.mark_migrated("idb")
        st2 = self.store.status(has_legacy_8000=True)
        self.assertTrue(st2["idbMigrated"])

    def test_streaming_backup_export_inspect_and_atomic_import(self):
        big_img = "data:image/png;base64," + "QUFB" * 8000  # >20KB chunk
        meta = {
            "id": "b-exp", "name": "导出画布", "updatedAt": 500, "__chunked": 1,
            "nodes": [{"id": "n-1", "status": "running", "progress": 42, "__imgChunk": "b-exp::n-1"}],
        }
        self.store.put_board("b-exp", meta, [{"id": "b-exp::n-1", "data": big_img}], keep_ids={"b-exp::n-1"})
        self.store.save_item("skills", {"id": "s-1", "name": "技能1"})
        self.store.save_item("mcps", {"id": "m-1", "name": "MCP1"})
        self.store.set_kv_batch({
            "snc.agent.hist.v1.b-exp": '[{"role":"user","content":"hi"}]',
            "snc.skin.v1": "liquid",
            "snc.eula.v1": "1",
        }, [])

        bak_path = os.path.join(self._tmp, "out.sncbak")
        res = self.store.export_backup_stream(bak_path, "3.18.0")
        self.assertTrue(res["ok"])
        self.assertEqual(res["boards"], 1)
        self.assertEqual(res["skills"], 1)
        self.assertEqual(res["mcps"], 1)
        with open(bak_path, "rb") as fh:
            raw = fh.read()
        self.assertEqual(raw[:2], b"\x1f\x8b")
        parsed = json.loads(gzip.decompress(raw).decode("utf-8"))
        self.assertEqual(parsed["format"], "snc-backup")
        self.assertEqual(parsed["ver"], 1)
        self.assertEqual(parsed["boards"][0]["nodes"][0]["dataUrl"], big_img)
        self.assertEqual(parsed["boards"][0]["nodes"][0]["status"], "done")
        self.assertIn("b-exp", parsed["agentHist"])
        self.assertEqual(parsed["kv"]["snc.skin.v1"], "liquid")

        insp = self.store.inspect_backup_file(bak_path)
        self.assertTrue(insp["ok"])
        self.assertEqual(insp["boards"], 1)
        self.assertEqual(insp["skills"], 1)
        self.assertEqual(insp["mcps"], 1)
        self.assertTrue(insp["hasKv"])

        # 清空并改写，再从流式文件原子恢复
        self.store.delete_board("b-exp")
        self.store.set_kv_batch({"snc.skin.v1": "codex"}, [])
        imp = self.store.import_backup_file(bak_path)
        self.assertTrue(imp["ok"])
        self.assertEqual(self.store.list_boards()[0]["id"], "b-exp")
        self.assertEqual(self.store.get_board_chunks("b-exp")[0]["data"], big_img)
        self.assertEqual(self.store.get_kv_all()["snc.skin.v1"], "liquid")

    def test_legacy_v1_backup_without_kv_preserves_eula_theme_lab_tarot(self):
        self.store.set_kv_batch({
            "snc.eula.v1": "1",
            "snc.lang": "ja-JP",
            "snc.skin.v1": "editorial",
            "snc.lab.projs": '[{"id":"p1"}]',
            "snc.oracle.hist": '[{"id":"o1"}]',
            "snc.agent.hist.v1.old": '[{"role":"user","content":"old"}]',
        }, [])
        legacy_v1 = {
            "format": "snc-backup",
            "ver": 1,
            "boards": [{"id": "b-leg", "name": "旧备份画布", "updatedAt": 300, "nodes": []}],
            "skills": [],
            "mcps": [],
            "agentHist": {"b-leg": '[{"role":"user","content":"from-v1"}]'},
        }
        res = self.store.import_backup_atomic(legacy_v1)
        self.assertTrue(res["ok"])
        kv = self.store.get_kv_all()
        self.assertEqual(kv.get("snc.eula.v1"), "1")
        self.assertEqual(kv.get("snc.lang"), "ja-JP")
        self.assertEqual(kv.get("snc.skin.v1"), "editorial")
        self.assertEqual(kv.get("snc.lab.projs"), '[{"id":"p1"}]')
        self.assertEqual(kv.get("snc.oracle.hist"), '[{"id":"o1"}]')
        self.assertNotIn("snc.agent.hist.v1.old", kv)
        self.assertEqual(kv.get("snc.agent.hist.v1.b-leg"), '[{"role":"user","content":"from-v1"}]')

    def test_malicious_backup_sanitizes_xss_and_rolls_back_on_invalid_input(self):
        self.store.put_board("b-keep", {"id": "b-keep", "name": "保留", "updatedAt": 1, "nodes": []}, [], set())
        # 非法空备份应报错且回滚不破坏已有画布
        bad = self.store.import_backup_atomic({"format": "snc-backup", "ver": 1, "boards": []})
        self.assertFalse(bad["ok"])
        self.assertEqual(self.store.list_boards()[0]["id"], "b-keep")

        # 含 XSS thumb 的备份导入后应自动清洗
        evil = {
            "format": "snc-backup", "ver": 1,
            "boards": [{
                "id": "b-xss", "name": "X", "updatedAt": 2,
                "nodes": [{"id": "n-1", "thumb": 'x" onerror="alert(1)', "dataUrl": "javascript:alert(2)"}],
            }],
            "skills": [], "mcps": [],
            "agentHist": {"../bad": "nope", "b-xss": "ok"},
        }
        ok = self.store.import_backup_atomic(evil)
        self.assertTrue(ok["ok"])
        node = self.store.list_boards()[0]["nodes"][0]
        self.assertEqual(node["thumb"], "")
        self.assertEqual(node["dataUrl"], "")
        kv = self.store.get_kv_all()
        self.assertNotIn("snc.agent.hist.v1.../bad", kv)
        self.assertEqual(kv.get("snc.agent.hist.v1.b-xss"), "ok")


class TestStoreHttpApi(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="snc-v318-store-http-")
        self._old_localapp = os.environ.get("LOCALAPPDATA")
        self._old_mode = os.environ.pop("SNC_STORAGE_MODE", None)
        os.environ["LOCALAPPDATA"] = self._tmp
        if hasattr(server, "_reset_canvas_store"):
            server._reset_canvas_store()
        self._httpd = server.BridgeServer(("127.0.0.1", 0), server.Handler)
        self.port = self._httpd.server_port
        self._th = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._th.start()

    def tearDown(self):
        self._httpd.shutdown()
        self._httpd.server_close()
        if hasattr(server, "_reset_canvas_store"):
            server._reset_canvas_store()
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        if self._old_mode is not None:
            os.environ["SNC_STORAGE_MODE"] = self._old_mode
        shutil.rmtree(self._tmp, ignore_errors=True)

    def _call(self, method, path, body=None, headers=None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        try:
            hdrs = dict(headers or {})
            raw_body = b""
            if isinstance(body, (dict, list)):
                raw_body = json.dumps(body).encode("utf-8")
                hdrs.setdefault("Content-Type", "application/json")
            elif isinstance(body, (bytes, bytearray)):
                raw_body = bytes(body)
                hdrs.setdefault("Content-Type", "application/octet-stream")
            conn.request(method, path, body=raw_body if raw_body else None, headers=hdrs)
            resp = conn.getresponse()
            raw = resp.read()
            ctype = resp.getheader("Content-Type") or ""
            if "json" in ctype:
                return resp.status, json.loads(raw.decode("utf-8"))
            return resp.status, raw.decode("utf-8", "replace")
        finally:
            conn.close()

    def test_store_status_boards_items_kv_and_kv_boot_js(self):
        c, st = self._call("GET", "/api/store/status")
        self.assertEqual(c, 200)
        self.assertTrue(st["ready"])
        self.assertFalse(st["idbMigrated"])

        c, put_r = self._call("PUT", "/api/store/boards/b-http-1", body={
            "meta": {"id": "b-http-1", "name": "HTTP画布", "updatedAt": 123,
                     "nodes": [{"id": "n1", "__imgChunk": "b-http-1::n1"}]},
            "chunks": [{"id": "b-http-1::n1", "data": "data:image/png;base64,AAAA"}],
            "keep": ["b-http-1::n1"],
        })
        self.assertEqual(c, 200)
        self.assertTrue(put_r["ok"])

        c, b_list = self._call("GET", "/api/store/boards")
        self.assertEqual(c, 200)
        self.assertEqual(len(b_list["boards"]), 1)
        c, c_list = self._call("GET", "/api/store/boards/b-http-1/chunks")
        self.assertEqual(c, 200)
        self.assertEqual(c_list["chunks"][0]["data"], "data:image/png;base64,AAAA")

        c, _ = self._call("PUT", "/api/store/items/skills", body={"id": "sk1", "name": "S1"})
        self.assertEqual(c, 200)
        c, sks = self._call("GET", "/api/store/items/skills")
        self.assertEqual(sks["items"][0]["id"], "sk1")
        c, _ = self._call("DELETE", "/api/store/items/skills/sk1")
        self.assertEqual(c, 200)

        c, _ = self._call("POST", "/api/store/kv", body={"set": {"snc.skin.v1": "vision"}, "del": []})
        self.assertEqual(c, 200)
        c, js = self._call("GET", "/api/store/kv-boot.js")
        self.assertEqual(c, 200)
        self.assertIn("snc.skin.v1", js)
        self.assertIn("vision", js)

    def test_put_and_delete_enforce_api_guard_cross_port_origin(self):
        other = self.port + 1 if self.port < 65000 else self.port - 1
        c_put, _ = self._call("PUT", "/api/store/boards/b1",
                              body={"meta": {"id": "b1", "nodes": []}, "chunks": [], "keep": []},
                              headers={"Origin": "http://127.0.0.1:%d" % other})
        self.assertEqual(c_put, 403)
        c_del, _ = self._call("DELETE", "/api/store/boards/b1",
                              headers={"Origin": "http://127.0.0.1:%d" % other})
        self.assertEqual(c_del, 403)

    def test_streaming_backup_export_inspect_and_import_raw_endpoints(self):
        self._call("PUT", "/api/store/boards/b-bak", body={
            "meta": {"id": "b-bak", "name": "备份画布", "updatedAt": 10, "nodes": []},
            "chunks": [], "keep": [],
        })
        c, exp = self._call("POST", "/api/store/backup/export?auto=1", body={})
        self.assertEqual(c, 200)
        self.assertTrue(exp["ok"], exp)
        self.assertTrue(os.path.isfile(exp["path"]))
        with open(exp["path"], "rb") as fh:
            bak_bytes = fh.read()

        c, insp = self._call("POST", "/api/store/backup/inspect", body=bak_bytes,
                             headers={"Content-Type": "application/gzip"})
        self.assertEqual(c, 200)
        self.assertTrue(insp["ok"])
        self.assertEqual(insp["boards"], 1)

        self._call("DELETE", "/api/store/boards/b-bak")
        c, imp = self._call("POST", "/api/store/backup/import-raw", body=bak_bytes,
                            headers={"Content-Type": "application/gzip"})
        self.assertEqual(c, 200)
        self.assertTrue(imp["ok"])
        c, b_list = self._call("GET", "/api/store/boards")
        self.assertEqual(b_list["boards"][0]["id"], "b-bak")

    def test_idb_escape_hatch_env_disables_sqlite_store(self):
        os.environ["SNC_STORAGE_MODE"] = "idb"
        c, st = self._call("GET", "/api/store/status")
        self.assertEqual(c, 200)
        self.assertFalse(st["ready"])
        self.assertEqual(st["mode"], "idb")

    def test_import_backup_marks_kv_migrated_and_kv_boot_prunes_and_cancels(self):
        # 导入恢复后 kvMigrated 必须为 True，防止旧 localStorage 反写覆盖
        st = server.canvas_store()
        res = st.import_backup_atomic({
            "format": "snc-backup", "ver": 1,
            "boards": [{"id": "b-kv1", "name": "B", "updatedAt": 1, "nodes": []}],
            "skills": [], "mcps": [], "agentHist": {}, "kv": {"snc.skin.v1": "frost"},
        })
        self.assertTrue(res["ok"])
        self.assertTrue(st.status()["kvMigrated"])

        js_mig = server._build_kv_boot_js({"snc.skin.v1": "frost"}, kv_migrated=True, idb_migrated=True)
        self.assertIn("SNC_KV_CANCEL", js_mig)
        self.assertIn("origDel.call(ls", js_mig)

        js_pre = server._build_kv_boot_js({"snc.skin.v1": "frost"}, kv_migrated=False, idb_migrated=False)
        self.assertIn("IDB_MIG = false", js_pre)


if __name__ == "__main__":
    unittest.main()
