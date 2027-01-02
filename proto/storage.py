# -*- coding: utf-8 -*-
"""《无限画布》本地 SQLite WAL 单源权威存储（v3.18.0 · 方案 A）。

存放位置（由 platform_os.resolve_data_dir() 决定）：
  - Windows：%LOCALAPPDATA%\\InfiniteCanvas\\storage\\canvas.db
  - macOS：~/Library/Application Support/InfiniteCanvas/storage/canvas.db
  - Linux：${XDG_DATA_HOME:-~/.local/share}/InfiniteCanvas/storage/canvas.db
职责：
  1. 脱离浏览器 origin/端口 限制保存 boards / chunks / skills / mcps / kv；
  2. 支持从旧版 IndexedDB 幂等静默迁入（按 updatedAt 不覆盖新作）；
  3. 流式低内存导出 .sncbak 与单事务原子导入恢复（100% 兼容 v1 旧备份）。
"""

from __future__ import annotations

import gzip
import hashlib
import json
import os
import re
import sqlite3
import threading
import time

BACKUP_FMT = "snc-backup"
BACKUP_VER = 1
CHUNK_MIN = 20000

_SAFE_DATA_IMG_RE = re.compile(
    r"^data:image/(?:png|jpeg|jpg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/=]+$",
    re.IGNORECASE,
)
_SAFE_BLOB_RE = re.compile(
    r"^blob:https?://(?:127\.0\.0\.1|localhost)(?::\d+)?/[A-Za-z0-9-]+$",
    re.IGNORECASE,
)
_SAFE_ART_RE = re.compile(r"^/art/[A-Za-z0-9_./-]+(?:\?v=[A-Za-z0-9_.-]+)?$")
_SAFE_BID_RE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")
_SAFE_KV_RE = re.compile(r"^snc\.[A-Za-z0-9._-]{1,120}$")


def safe_img_src(val) -> str:
    """与前端 safeImgSrc 同口径的图像 URL 安全白名单，阻断 XSS 注入。"""
    if not isinstance(val, str):
        return ""
    s = val.strip()
    if not s or any(ch in s for ch in ('"', "'", "<", ">", "\\", "\r", "\n", "\x00")):
        return ""
    if _SAFE_DATA_IMG_RE.match(s) or _SAFE_BLOB_RE.match(s):
        return s
    if _SAFE_ART_RE.match(s) and ".." not in s:
        return s
    return ""


def _sha256_str(data: str) -> str:
    return hashlib.sha256(data.encode("utf-8", "surrogatepass")).hexdigest()


def _chunk_out_node(obj: dict, cid: str, out_chunks: list) -> dict:
    """清洗并按与前端 chunkOut 一致的规则外置大图与 SVG 分片。"""
    c = {}
    for k, v in obj.items():
        if not isinstance(k, str) or k.startswith("_"):
            continue
        c[k] = v
    if isinstance(c.get("thumb"), str):
        c["thumb"] = safe_img_src(c["thumb"])
    if isinstance(c.get("dataUrl"), str):
        cleaned = safe_img_src(c["dataUrl"])
        if len(cleaned) > CHUNK_MIN:
            out_chunks.append({"id": cid, "data": cleaned})
            c.pop("dataUrl", None)
            c["__imgChunk"] = cid
        else:
            c["dataUrl"] = cleaned
    elif obj.get("__imgChunk"):
        c["__imgChunk"] = str(obj["__imgChunk"])

    if isinstance(c.get("svg"), str) and len(c["svg"]) > CHUNK_MIN:
        out_chunks.append({"id": cid + ":svg", "data": c["svg"]})
        c.pop("svg", None)
        c["__svgChunk"] = cid + ":svg"
    elif obj.get("__svgChunk"):
        c["__svgChunk"] = str(obj["__svgChunk"])

    if isinstance(c.get("video"), str):
        c.pop("video", None)
        c["videoDropped"] = 1

    if isinstance(c.get("versions"), list):
        vers = []
        for idx, v in enumerate(c["versions"]):
            if isinstance(v, dict):
                vers.append(_chunk_out_node(v, "%s:v%d" % (cid, idx), out_chunks))
        c["versions"] = vers
    return c


def _hydrate_node(obj: dict, cmap: dict) -> dict:
    n = dict(obj)
    img_cid = n.pop("__imgChunk", None)
    if img_cid and img_cid in cmap:
        n["dataUrl"] = cmap[img_cid]
    svg_cid = n.pop("__svgChunk", None)
    if svg_cid and svg_cid in cmap:
        n["svg"] = cmap[svg_cid]
    if isinstance(n.get("versions"), list):
        n["versions"] = [
            _hydrate_node(v, cmap) if isinstance(v, dict) else v
            for v in n["versions"]
        ]
    if n.get("status") in ("running", "queued"):
        n["status"] = "done" if n.get("dataUrl") else "idle"
    if isinstance(n.get("progress"), (int, float)):
        n.pop("progress", None)
    return n


def _is_gzip_file(path: str) -> bool:
    with open(path, "rb") as fh:
        head = fh.read(2)
    return head == b"\x1f\x8b"


def _read_backup_json(path: str) -> dict:
    if _is_gzip_file(path):
        with gzip.open(path, "rt", encoding="utf-8") as fh:
            return json.load(fh)
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


class CanvasStore:
    """线程安全的本地 SQLite WAL 画布/偏好存储。"""

    def __init__(self, db_path: str):
        self.db_path = os.path.abspath(db_path)
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        self._lock = threading.RLock()
        self._conn = sqlite3.connect(
            self.db_path,
            timeout=10.0,
            check_same_thread=False,
        )
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA synchronous=NORMAL")
        self._conn.execute("PRAGMA foreign_keys=ON")
        self._conn.execute("PRAGMA busy_timeout=5000")
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock, self._conn:
            self._conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS meta (
                    k TEXT PRIMARY KEY,
                    v TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS boards (
                    id TEXT PRIMARY KEY,
                    updated_at INTEGER NOT NULL DEFAULT 0,
                    data_json TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS chunks (
                    id TEXT PRIMARY KEY,
                    board_id TEXT NOT NULL,
                    sha256 TEXT NOT NULL,
                    data TEXT NOT NULL,
                    updated_at INTEGER NOT NULL DEFAULT 0
                );
                CREATE INDEX IF NOT EXISTS idx_chunks_board ON chunks(board_id);
                CREATE TABLE IF NOT EXISTS skills (
                    id TEXT PRIMARY KEY,
                    data_json TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS mcps (
                    id TEXT PRIMARY KEY,
                    data_json TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS kv (
                    k TEXT PRIMARY KEY,
                    v TEXT NOT NULL,
                    updated_at INTEGER NOT NULL DEFAULT 0
                );
                INSERT OR IGNORE INTO meta(k, v) VALUES ('schema_version', '1');
                """
            )

    def close(self) -> None:
        with self._lock:
            try:
                self._conn.close()
            except Exception:
                pass

    def _get_meta(self, k: str, default: str = "") -> str:
        row = self._conn.execute("SELECT v FROM meta WHERE k = ?", (k,)).fetchone()
        return row[0] if row else default

    def _set_meta(self, k: str, v: str) -> None:
        self._conn.execute(
            "INSERT INTO meta(k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
            (k, str(v)),
        )

    def status(self, has_legacy_8000: bool = False) -> dict:
        with self._lock:
            idb_mig = self._get_meta("idb_migrated", "0") == "1"
            kv_mig = self._get_meta("kv_migrated", "0") == "1"
            cnt = self._conn.execute("SELECT COUNT(*) FROM boards").fetchone()[0]
            kv_cnt = self._conn.execute("SELECT COUNT(*) FROM kv").fetchone()[0]
            return {
                "ok": True,
                "ready": True,
                "mode": "sqlite",
                "idbMigrated": idb_mig,
                "kvMigrated": kv_mig,
                "boardCount": int(cnt),
                "kvCount": int(kv_cnt),
                "hasLegacy8000Idb": bool(has_legacy_8000),
            }

    def mark_migrated(self, kind: str = "idb") -> None:
        now = str(int(time.time() * 1000))
        with self._lock, self._conn:
            if kind in ("idb", "all"):
                self._set_meta("idb_migrated", "1")
                self._set_meta("idb_migrated_at", now)
            if kind in ("kv", "all"):
                self._set_meta("kv_migrated", "1")
                self._set_meta("kv_migrated_at", now)

    # ---- boards & chunks ----
    def list_boards(self) -> list:
        with self._lock:
            rows = self._conn.execute(
                "SELECT data_json FROM boards ORDER BY updated_at DESC"
            ).fetchall()
        out = []
        for (raw,) in rows:
            try:
                out.append(json.loads(raw))
            except ValueError:
                pass
        return out

    def get_board_chunks(self, board_id: str) -> list:
        with self._lock:
            rows = self._conn.execute(
                "SELECT id, data, sha256 FROM chunks WHERE board_id = ?",
                (str(board_id),),
            ).fetchall()
        return [{"id": r[0], "data": r[1], "sha256": r[2]} for r in rows]

    def put_board(self, board_id: str, meta: dict, chunks: list, keep_ids: set) -> dict:
        bid = str(board_id or (meta or {}).get("id") or "").strip()
        if not bid:
            raise ValueError("board_id required")
        meta_copy = dict(meta or {})
        meta_copy["id"] = bid
        meta_copy.pop("__lazy", None)
        meta_copy["__chunked"] = 1
        updated_at = int(meta_copy.get("updatedAt") or int(time.time() * 1000))
        meta_copy["updatedAt"] = updated_at
        keep = set(str(x) for x in (keep_ids or set()))
        now = int(time.time() * 1000)

        wrote = 0
        removed = 0
        with self._lock, self._conn:
            existing_rows = self._conn.execute(
                "SELECT id, sha256 FROM chunks WHERE board_id = ?", (bid,)
            ).fetchall()
            existing = {r[0]: r[1] for r in existing_rows}

            for c in (chunks or []):
                if not isinstance(c, dict):
                    continue
                cid = str(c.get("id") or "").strip()
                data = c.get("data")
                if not cid or not isinstance(data, str):
                    continue
                keep.add(cid)
                sha = _sha256_str(data)
                if existing.get(cid) != sha:
                    self._conn.execute(
                        "INSERT INTO chunks(id, board_id, sha256, data, updated_at) "
                        "VALUES (?, ?, ?, ?, ?) "
                        "ON CONFLICT(id) DO UPDATE SET board_id=excluded.board_id, "
                        "sha256=excluded.sha256, data=excluded.data, updated_at=excluded.updated_at",
                        (cid, bid, sha, data, now),
                    )
                    wrote += 1

            for old_id in existing:
                if old_id not in keep:
                    self._conn.execute("DELETE FROM chunks WHERE id = ?", (old_id,))
                    removed += 1

            self._conn.execute(
                "INSERT INTO boards(id, updated_at, data_json) VALUES (?, ?, ?) "
                "ON CONFLICT(id) DO UPDATE SET updated_at=excluded.updated_at, "
                "data_json=excluded.data_json",
                (bid, updated_at, json.dumps(meta_copy, ensure_ascii=False)),
            )
        return {"ok": True, "id": bid, "wroteChunks": wrote, "removedChunks": removed}

    def delete_board(self, board_id: str) -> bool:
        bid = str(board_id or "").strip()
        if not bid:
            return False
        with self._lock, self._conn:
            cur = self._conn.execute("DELETE FROM boards WHERE id = ?", (bid,))
            self._conn.execute("DELETE FROM chunks WHERE board_id = ?", (bid,))
            return cur.rowcount > 0

    def migrate_board(self, meta: dict, chunks: list) -> bool:
        """幂等迁入单块老画布：仅当库里不存在，或迁入版本 updatedAt 严格更新时写入。"""
        if not isinstance(meta, dict):
            return False
        bid = str(meta.get("id") or "").strip()
        if not bid:
            return False
        inc_ts = int(meta.get("updatedAt") or 0)
        with self._lock:
            row = self._conn.execute(
                "SELECT updated_at FROM boards WHERE id = ?", (bid,)
            ).fetchone()
            if row is not None and int(row[0] or 0) >= inc_ts:
                return False
            keep = set()
            for c in (chunks or []):
                if isinstance(c, dict) and c.get("id"):
                    keep.add(str(c["id"]))
            for n in (meta.get("nodes") or []):
                if not isinstance(n, dict):
                    continue
                if n.get("__imgChunk"):
                    keep.add(str(n["__imgChunk"]))
                if n.get("__svgChunk"):
                    keep.add(str(n["__svgChunk"]))
                for v in (n.get("versions") or []):
                    if isinstance(v, dict):
                        if v.get("__imgChunk"):
                            keep.add(str(v["__imgChunk"]))
                        if v.get("__svgChunk"):
                            keep.add(str(v["__svgChunk"]))
            self.put_board(bid, meta, chunks or [], keep)
            return True

    # ---- skills & mcps ----
    def _table_for(self, kind: str) -> str:
        if kind not in ("skills", "mcps"):
            raise ValueError("invalid item kind: %s" % kind)
        return kind

    def list_items(self, kind: str) -> list:
        tbl = self._table_for(kind)
        with self._lock:
            rows = self._conn.execute("SELECT data_json FROM %s" % tbl).fetchall()
        out = []
        for (raw,) in rows:
            try:
                out.append(json.loads(raw))
            except ValueError:
                pass
        return out

    def save_item(self, kind: str, obj: dict) -> bool:
        tbl = self._table_for(kind)
        if not isinstance(obj, dict):
            return False
        iid = str(obj.get("id") or "").strip()
        if not iid:
            return False
        with self._lock, self._conn:
            self._conn.execute(
                "INSERT INTO %s(id, data_json) VALUES (?, ?) "
                "ON CONFLICT(id) DO UPDATE SET data_json=excluded.data_json" % tbl,
                (iid, json.dumps(obj, ensure_ascii=False)),
            )
        return True

    def delete_item(self, kind: str, item_id: str) -> bool:
        tbl = self._table_for(kind)
        iid = str(item_id or "").strip()
        if not iid:
            return False
        with self._lock, self._conn:
            cur = self._conn.execute("DELETE FROM %s WHERE id = ?" % tbl, (iid,))
            return cur.rowcount > 0

    # ---- kv (localStorage mirror) ----
    def get_kv_all(self) -> dict:
        with self._lock:
            rows = self._conn.execute("SELECT k, v FROM kv").fetchall()
        return {k: v for k, v in rows}

    def set_kv_batch(self, updates: dict, deletes: list) -> int:
        now = int(time.time() * 1000)
        count = 0
        with self._lock, self._conn:
            for k, v in (updates or {}).items():
                ks = str(k or "").strip()
                if not _SAFE_KV_RE.match(ks) or not isinstance(v, str):
                    continue
                self._conn.execute(
                    "INSERT INTO kv(k, v, updated_at) VALUES (?, ?, ?) "
                    "ON CONFLICT(k) DO UPDATE SET v=excluded.v, updated_at=excluded.updated_at",
                    (ks, v, now),
                )
                count += 1
            for k in (deletes or []):
                ks = str(k or "").strip()
                if not _SAFE_KV_RE.match(ks):
                    continue
                self._conn.execute("DELETE FROM kv WHERE k = ?", (ks,))
                count += 1
        return count

    # ---- streaming backup export / inspect / atomic import ----
    def export_backup_stream(self, out_path: str, app_version: str = "") -> dict:
        """逐画布流式写出 gzip .sncbak，内存恒定，突破浏览器字符串上限。"""
        target = os.path.abspath(out_path)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        tmp = "%s.%d.tmp" % (target, os.getpid())
        created = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime())
        try:
            with self._lock:
                board_ids = [
                    r[0] for r in self._conn.execute(
                        "SELECT id FROM boards ORDER BY updated_at DESC"
                    ).fetchall()
                ]
                skills = self.list_items("skills")
                mcps = self.list_items("mcps")
                kv_all = self.get_kv_all()
                agent_hist = {
                    k[len("snc.agent.hist.v1."):]: v
                    for k, v in kv_all.items()
                    if k.startswith("snc.agent.hist.v1.")
                }

                with gzip.open(tmp, "wt", encoding="utf-8", compresslevel=6) as gz:
                    gz.write(
                        '{"format":%s,"ver":%d,"app":%s,"created":%s,"boards":['
                        % (
                            json.dumps(BACKUP_FMT),
                            BACKUP_VER,
                            json.dumps(str(app_version or "")),
                            json.dumps(created),
                        )
                    )
                    written_boards = 0
                    for idx, bid in enumerate(board_ids):
                        row = self._conn.execute(
                            "SELECT data_json FROM boards WHERE id = ?", (bid,)
                        ).fetchone()
                        if not row:
                            continue
                        b = json.loads(row[0])
                        crows = self._conn.execute(
                            "SELECT id, data FROM chunks WHERE board_id = ?", (bid,)
                        ).fetchall()
                        cmap = {r[0]: r[1] for r in crows}
                        b.pop("__lazy", None)
                        b["nodes"] = [
                            _hydrate_node(n, cmap) if isinstance(n, dict) else n
                            for n in (b.get("nodes") or [])
                        ]
                        if written_boards > 0:
                            gz.write(",")
                        gz.write(json.dumps(b, ensure_ascii=False))
                        written_boards += 1
                    gz.write('],"skills":')
                    gz.write(json.dumps(skills, ensure_ascii=False))
                    gz.write(',"mcps":')
                    gz.write(json.dumps(mcps, ensure_ascii=False))
                    gz.write(',"agentHist":')
                    gz.write(json.dumps(agent_hist, ensure_ascii=False))
                    gz.write(',"kv":')
                    gz.write(json.dumps(kv_all, ensure_ascii=False))
                    gz.write("}")

            os.replace(tmp, target)
            size = os.path.getsize(target)
            return {
                "ok": True,
                "path": target,
                "bytes": size,
                "boards": written_boards,
                "skills": len(skills),
                "mcps": len(mcps),
            }
        finally:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass

    def inspect_backup_file(self, path: str) -> dict:
        try:
            obj = _read_backup_json(path)
        except Exception as exc:
            return {"ok": False, "error": "存档文件解析失败：%s" % exc}
        if not isinstance(obj, dict) or obj.get("format") != BACKUP_FMT:
            return {"ok": False, "error": "不是有效的无限画布存档文件（.sncbak）"}
        boards = obj.get("boards") if isinstance(obj.get("boards"), list) else []
        skills = obj.get("skills") if isinstance(obj.get("skills"), list) else []
        mcps = obj.get("mcps") if isinstance(obj.get("mcps"), list) else []
        return {
            "ok": True,
            "format": obj.get("format"),
            "ver": obj.get("ver", 1),
            "created": str(obj.get("created") or ""),
            "boards": len(boards),
            "skills": len(skills),
            "mcps": len(mcps),
            "hasKv": isinstance(obj.get("kv"), dict),
        }

    def import_backup_file(self, path: str) -> dict:
        try:
            obj = _read_backup_json(path)
        except Exception as exc:
            return {"ok": False, "error": "存档文件解析失败：%s" % exc}
        return self.import_backup_atomic(obj)

    def import_backup_atomic(self, obj: dict) -> dict:
        """在单一 SQLite 事务内原子恢复，兼容旧版无 kv 存档（保留非 agentHist 偏好）。"""
        if not isinstance(obj, dict) or obj.get("format") != BACKUP_FMT:
            return {"ok": False, "error": "不是有效的无限画布存档文件"}
        raw_boards = obj.get("boards")
        if not isinstance(raw_boards, list) or not raw_boards:
            return {"ok": False, "error": "存档中没有任何画布，已取消恢复"}
        skills = obj.get("skills") if isinstance(obj.get("skills"), list) else []
        mcps = obj.get("mcps") if isinstance(obj.get("mcps"), list) else []
        agent_hist = obj.get("agentHist") if isinstance(obj.get("agentHist"), dict) else {}
        has_kv = isinstance(obj.get("kv"), dict)
        inc_kv = obj.get("kv") if has_kv else {}

        prepared_boards = []
        now = int(time.time() * 1000)
        for idx, b in enumerate(raw_boards):
            if not isinstance(b, dict):
                continue
            bid = str(b.get("id") or ("b-imp-%d" % idx)).strip()
            meta = dict(b)
            meta["id"] = bid
            meta.pop("__lazy", None)
            meta["__chunked"] = 1
            chunks = []
            clean_nodes = []
            for n_idx, n in enumerate(b.get("nodes") or []):
                if not isinstance(n, dict):
                    continue
                nid = str(n.get("id") or ("n-%d" % n_idx))
                clean_nodes.append(_chunk_out_node(n, "%s::%s" % (bid, nid), chunks))
            meta["nodes"] = clean_nodes
            updated_at = int(meta.get("updatedAt") or now)
            meta["updatedAt"] = updated_at
            prepared_boards.append((bid, updated_at, meta, chunks))

        if not prepared_boards:
            return {"ok": False, "error": "存档中无有效画布对象，已取消恢复"}

        with self._lock:
            try:
                with self._conn:
                    prev_eula = self._conn.execute(
                        "SELECT v FROM kv WHERE k = 'snc.eula.v1'"
                    ).fetchone()
                    self._conn.execute("DELETE FROM boards")
                    self._conn.execute("DELETE FROM chunks")
                    self._conn.execute("DELETE FROM skills")
                    self._conn.execute("DELETE FROM mcps")

                    for bid, updated_at, meta, chunks in prepared_boards:
                        self._conn.execute(
                            "INSERT INTO boards(id, updated_at, data_json) VALUES (?, ?, ?)",
                            (bid, updated_at, json.dumps(meta, ensure_ascii=False)),
                        )
                        for c in chunks:
                            self._conn.execute(
                                "INSERT OR REPLACE INTO chunks(id, board_id, sha256, data, updated_at) "
                                "VALUES (?, ?, ?, ?, ?)",
                                (c["id"], bid, _sha256_str(c["data"]), c["data"], now),
                            )

                    for s in skills:
                        if isinstance(s, dict) and s.get("id"):
                            self._conn.execute(
                                "INSERT OR REPLACE INTO skills(id, data_json) VALUES (?, ?)",
                                (str(s["id"]), json.dumps(s, ensure_ascii=False)),
                            )
                    for m in mcps:
                        if isinstance(m, dict) and m.get("id"):
                            self._conn.execute(
                                "INSERT OR REPLACE INTO mcps(id, data_json) VALUES (?, ?)",
                                (str(m["id"]), json.dumps(m, ensure_ascii=False)),
                            )

                    if has_kv:
                        self._conn.execute("DELETE FROM kv")
                        for k, v in inc_kv.items():
                            ks = str(k or "").strip()
                            if _SAFE_KV_RE.match(ks) and isinstance(v, str):
                                self._conn.execute(
                                    "INSERT OR REPLACE INTO kv(k, v, updated_at) VALUES (?, ?, ?)",
                                    (ks, v, now),
                                )
                    else:
                        # 旧版 v1 存档不含 kv：仅替换助手对话记忆，保留 EULA/语言/皮肤/Lab/占卜记录
                        self._conn.execute("DELETE FROM kv WHERE k LIKE 'snc.agent.hist.v1.%'")

                    for bid_k, hval in agent_hist.items():
                        bks = str(bid_k or "").strip()
                        if _SAFE_BID_RE.match(bks) and isinstance(hval, str):
                            self._conn.execute(
                                "INSERT OR REPLACE INTO kv(k, v, updated_at) VALUES (?, ?, ?)",
                                ("snc.agent.hist.v1." + bks, hval, now),
                            )

                    if prev_eula and prev_eula[0] == "1":
                        self._conn.execute(
                            "INSERT OR REPLACE INTO kv(k, v, updated_at) VALUES ('snc.eula.v1', '1', ?)",
                            (now,),
                        )
                    self._set_meta("idb_migrated", "1")
                    self._set_meta("kv_migrated", "1")
                return {
                    "ok": True,
                    "boards": len(prepared_boards),
                    "skills": len(skills),
                    "mcps": len(mcps),
                }
            except Exception as exc:
                return {"ok": False, "error": "原子恢复失败并已回滚：%s" % exc}
