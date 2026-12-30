# -*- coding: utf-8 -*-
"""校验 .github/workflows/main.yml 的 YAML 语法，及引用的脚本是否存在。"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
p = ROOT / ".github" / "workflows" / "main.yml"
s = p.read_text(encoding="utf-8")

try:
    import yaml
except ImportError:
    raise SystemExit("需要 PyYAML：python -m pip install pyyaml")

d = yaml.safe_load(s)
jobs = d.get("jobs") or {}
total_steps = sum(len((j or {}).get("steps") or []) for j in jobs.values())
print("YAML OK，%d 个 job，共 %d 个 step" % (len(jobs), total_steps))

trig = d.get("on") or d.get(True) or {}
print("触发:", list(trig.keys()) if isinstance(trig, dict) else trig)

# workflow 里直接调用的项目脚本必须存在（拼错路径是 CI 最常见的低级失败）
import re
missing = []
for m in re.finditer(r"(?:python|node)\s+([\w/\\.-]+\.(?:py|mjs))", s):
    rel = m.group(1).replace("\\", "/")
    if not (ROOT / rel).is_file():
        missing.append(rel)
if missing:
    raise SystemExit("workflow 引用了不存在的脚本: " + ", ".join(sorted(set(missing))))
print("引用的脚本都存在")
