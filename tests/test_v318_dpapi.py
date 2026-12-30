# -*- coding: utf-8 -*-
"""v3.18.0 Windows DPAPI（ctypes）与旧 .env 自动迁移单测（P1-3）。"""

from __future__ import annotations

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


class TestWindowsDPAPI(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.mkdtemp(prefix="snc-v318-dpapi-")
        self._old_localapp = os.environ.get("LOCALAPPDATA")
        os.environ["LOCALAPPDATA"] = self._tmp
        self._old_env_path = server._ENV_PATH
        server._ENV_PATH = None
        server._ENV_CACHE["sig"] = None
        server._ENV_CACHE["data"] = {}

    def tearDown(self):
        server._ENV_PATH = self._old_env_path
        server._ENV_CACHE["sig"] = None
        server._ENV_CACHE["data"] = {}
        if self._old_localapp is None:
            os.environ.pop("LOCALAPPDATA", None)
        else:
            os.environ["LOCALAPPDATA"] = self._old_localapp
        shutil.rmtree(self._tmp, ignore_errors=True)

    @unittest.skipUnless(os.name == "nt", "Windows DPAPI only")
    def test_encrypt_uses_dpapi_v1_prefix_and_roundtrips(self):
        plain = "sk-test-dpapi-secret-中文-1234567890"
        enc = server._encrypt_secret(plain)
        self.assertTrue(enc.startswith(server.DPAPI_PREFIX), enc)
        self.assertEqual(server._decrypt_secret(enc), plain)
        # DPAPI 每次加密带随机熵，同一明文两次密文不同
        self.assertNotEqual(enc, server._encrypt_secret(plain))

    def test_decrypt_still_reads_legacy_machine_ciphertext(self):
        plain = "sk-legacy-machine-999999999999"
        legacy = server._encrypt_legacy_machine_secret(plain)
        self.assertFalse(legacy.startswith(server.DPAPI_PREFIX))
        self.assertEqual(server._decrypt_secret(legacy), plain)

    def test_decrypt_returns_none_on_corrupted_dpapi_or_legacy(self):
        self.assertIsNone(server._decrypt_secret("dpapi:v1:not-valid-base64!!!"))
        self.assertIsNone(server._decrypt_secret("dpapi:v1:AAAA"))
        self.assertIsNone(server._decrypt_secret("!!!broken-legacy!!!"))

    @unittest.skipUnless(os.name == "nt", "Windows DPAPI only")
    def test_migrate_secrets_to_dpapi_upgrades_all_slots_and_skips_corrupted(self):
        legacy_openai = server._encrypt_legacy_machine_secret("sk-openai-valid-1234567890")
        legacy_custom = server._encrypt_legacy_machine_secret("sk-custom-valid-abcdef1234")
        already_dpapi = server._encrypt_secret("sk-already-dpapi-1234567890")
        corrupted = "!!!corrupted-not-base64!!!"

        server.env_write({
            "SNC_KEY_OPENAI_1_ENC": legacy_openai,
            "SNC_KEY_OPENAI_1_NAME": "OpenAI",
            "SNC_CP_CUSTOM1_ENC": legacy_custom,
            "SNC_KEY_SENSENOVA_1_ENC": already_dpapi,
            "SNC_KEY_GOOGLE_1_ENC": corrupted,
            "SNC_ROUTE_TEXT2IMG": "openai:gpt-image-2",
        })

        migrated = server.migrate_secrets_to_dpapi()
        self.assertEqual(migrated, 2)

        env = server.env_map()
        self.assertTrue(env["SNC_KEY_OPENAI_1_ENC"].startswith(server.DPAPI_PREFIX))
        self.assertTrue(env["SNC_CP_CUSTOM1_ENC"].startswith(server.DPAPI_PREFIX))
        self.assertEqual(env["SNC_KEY_SENSENOVA_1_ENC"], already_dpapi)
        self.assertEqual(env["SNC_KEY_GOOGLE_1_ENC"], corrupted)
        self.assertEqual(server._decrypt_secret(env["SNC_KEY_OPENAI_1_ENC"]), "sk-openai-valid-1234567890")
        self.assertEqual(server._decrypt_secret(env["SNC_CP_CUSTOM1_ENC"]), "sk-custom-valid-abcdef1234")
        # 幂等性：二次运行应迁移 0 条
        self.assertEqual(server.migrate_secrets_to_dpapi(), 0)

    @unittest.skipUnless(os.name == "nt", "Windows DPAPI only")
    def test_dpapi_multithreaded_concurrent_protect_and_unprotect(self):
        errors = []

        def worker(tid):
            try:
                for i in range(25):
                    plain = "sk-concurrent-%d-%d-secret" % (tid, i)
                    enc = server._encrypt_secret(plain)
                    dec = server._decrypt_secret(enc)
                    if dec != plain:
                        errors.append("mismatch t%d/%d: %r != %r" % (tid, i, dec, plain))
            except Exception as exc:
                errors.append("exc t%d: %r" % (tid, exc))

        threads = [threading.Thread(target=worker, args=(t,)) for t in range(8)]
        for th in threads:
            th.start()
        for th in threads:
            th.join()
        self.assertEqual(errors, [])
        # 确保 DPAPI 绑定只做一次且 DATA_BLOB 类型固定（不再每次调用重建）
        b1 = server._ensure_dpapi()
        b2 = server._ensure_dpapi()
        self.assertIs(b1["blob"], b2["blob"])


if __name__ == "__main__":
    unittest.main()
