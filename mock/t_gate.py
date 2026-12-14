import pathlib, sys, threading, time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布"); sys.path.insert(0, str(ROOT / "proto"))
import server as backend

PORT = 8903
srv = backend.BridgeServer(("127.0.0.1", PORT), backend.Handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()
time.sleep(0.7)
errs = []

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1500, "height": 950})
    pg.on("pageerror", lambda e: errs.append(str(e)))

    # ---------- 主程序：助手清晰度 ----------
    pg.goto("http://127.0.0.1:%d/canvas.html" % PORT, wait_until="load")
    pg.wait_for_timeout(2000)
    if pg.locator("#sncEulaAgree").count():
        try: pg.locator("#sncEulaAgree").click(timeout=1200)
        except Exception: pass
    pg.wait_for_timeout(500)

    print("== 助手清晰度 ==")
    tiers = pg.evaluate("""() => {
      var out = {};
      ['google:nano-banana-3','seedream:seedream-5-5','google:nano-banana-2.1','qwen:qwen-image-3.0']
        .forEach(function(v){
          try{ out[v] = (window.SNC_RES_TIERS ? 0 : 0) || null; }catch(e){}
        });
      return out;
    }""")
    # 直接读内部函数不方便，改用 UI 验证
    def set_ag_model(val):
        pg.evaluate("""(v) => {
          var s = document.getElementById('sncAgModel');
          if(!s) return false;
          s.value = v; s.dispatchEvent(new Event('change', {bubbles:true}));
          return true;
        }""", val)
        pg.wait_for_timeout(400)

    for mv in ["google:nano-banana-3", "seedream:seedream-5-5"]:
        ok = set_ag_model(mv)
        print("    模型值:", pg.evaluate("() => document.getElementById('sncAgModel').value"))
        pg.evaluate("() => { var b = document.getElementById('sncAgResBtn'); if(b) b.click(); }")
        pg.wait_for_timeout(500)
        items = pg.evaluate("() => [...document.querySelectorAll('#sncAgResPop [data-v]')].map(b => b.textContent.trim())")
        head = pg.evaluate("() => { var e = document.querySelector('#sncAgResPop .snc-ag-mhead'); return e ? e.parentNode.textContent.slice(0,18) : ''; }")
        print("  %-28s 档位: %s" % (mv, items if items else "(弹层未开)"))
        pg.keyboard.press("Escape")
        pg.wait_for_timeout(200)

    # ---------- 编辑面板：不含 4K ----------
    res_chips = pg.evaluate("""() => {
      var g = document.querySelector('.snc-inp-chips[data-group="res"]');
      return g ? [...g.querySelectorAll('button')].map(b => b.textContent.trim() + '=' + b.dataset.v) : null;
    }""")
    print("== 编辑面板分辨率 ==", res_chips)
    note = pg.evaluate("() => { var e = document.getElementById('sncInpResNote'); return e ? e.textContent : ''; }")
    print("   说明:", note[:60])

    # ---------- 实验区：空画布 ----------
    pg.goto("http://127.0.0.1:%d/lab/index.html" % PORT, wait_until="load")
    pg.wait_for_timeout(2000)
    pg.evaluate("() => { try{ localStorage.clear(); }catch(e){} }")
    pg.reload(wait_until="load")
    pg.wait_for_timeout(2000)
    print("\n== 实验区首次打开 ==")
    print("  节点数:", pg.locator(".node").count())
    print("  空态可见:", pg.locator("#empty").is_visible())
    print("  空态文案:", pg.locator("#empty").text_content().replace("\n", " ").strip()[:40])
    print("  撤销键禁用:", pg.locator("#btn-undo").is_disabled())

    # 侧栏是否还有假项目名
    proj = pg.evaluate("() => [...document.querySelectorAll('.proj .nm')].map(e => e.textContent)")
    print("  项目列表:", proj if proj else "（无，已清空示例）")

    print("\nerrors:", errs)
    pg.screenshot(path=str(ROOT / "mock" / "lab-empty.png"))
    b.close()
srv.shutdown()
