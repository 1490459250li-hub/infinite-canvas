import pathlib, sys, threading, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(r"E:/无限画布"); sys.path.insert(0, str(ROOT / "proto"))
import server as backend
PORT = 8894
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.6)
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1600, "height": 1000})
    pg.goto("http://127.0.0.1:%d/lab/index.html" % PORT, wait_until="load")
    pg.wait_for_timeout(1500)
    # 清掉存档，从空画布开始
    pg.evaluate("() => { try{ localStorage.clear(); }catch(e){} }")
    pg.reload(wait_until="load"); pg.wait_for_timeout(1500)

    names = pg.evaluate("() => [...document.querySelectorAll('[data-add]')].map(e => e.dataset.add)")
    rows = []
    for nm in names:
        pg.locator('[data-add="%s"]' % nm).click(); pg.wait_for_timeout(45)
        info = pg.evaluate("""() => {
          var ns = document.querySelectorAll('.node');
          var n = ns[ns.length - 1];
          if(!n) return null;
          var sel = n.querySelector('select[data-k="model"]');
          var fields = [...n.querySelectorAll('.f-lb')].map(e => e.textContent.trim());
          return {has: !!sel, fields: fields, opts: sel ? [...sel.options].map(o => o.textContent) : []};
        }""")
        rows.append((nm, info))
    print("%-16s %-6s %s" % ("节点", "模型", "参数字段"))
    print("-" * 100)
    for nm, i in rows:
        if not i: continue
        print("%-16s %-6s %s" % (nm, "有" if i["has"] else "无", " / ".join(i["fields"])[:70]))
    no_model = [nm for nm, i in rows if i and not i["has"]]
    print("\n无模型下拉的节点（%d）:" % len(no_model), no_model)
    # 模型选项一致性
    sample = next((i["opts"] for nm, i in rows if i and i["has"]), [])
    print("\n模型下拉选项:", sample)
    b.close()
srv.shutdown()
