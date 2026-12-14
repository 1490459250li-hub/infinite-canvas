import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v6.html").replace("\\", "/")
errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(1500)

    print("首页:", pg.evaluate("() => document.querySelector('#viewStart').dataset.style"))
    print("背景图:", pg.locator("#homeBg img").count(),
          "| 已加载:", pg.evaluate("() => [...document.querySelectorAll('#homeBg img')].filter(i=>i.complete&&i.naturalWidth>0).length"))
    print("已删：最近画布", pg.locator("#startRecent .rec").count(),
          "| 快捷按钮", pg.locator(".start-quick").count(),
          "| 徽标", pg.locator("#bananaBtn").count(),
          "| 对话任务", pg.locator(".start-chipset").count())
    pg.screenshot(path=str(ROOT / "mock" / "v6-home-gallery.png"))

    for st in ("cinema", "bento"):
        pg.locator('.style-pick button[data-style="%s"]' % st).click()
        pg.wait_for_timeout(600)
        pg.screenshot(path=str(ROOT / "mock" / ("v6-home-%s.png" % st)))
    print("版式切换:", pg.evaluate("() => document.querySelector('#viewStart').dataset.style"))

    # 香蕉
    pg.locator("#homeTitle").click(); pg.wait_for_timeout(400)
    print("香蕉:", pg.locator(".banana").count())

    pg.locator("#startInput").fill("做一张夜景鸟瞰")
    pg.locator("#startSend").click(); pg.wait_for_timeout(500)
    print("主程序:", pg.locator("#viewMain").is_visible(), "| 助手框:", pg.locator("#agInput").input_value())

    # 工具栏：全图标 + tooltip
    print("工具栏按钮数:", pg.locator("#bar button").count(),
          "| 文案按钮:", pg.evaluate("() => [...document.querySelectorAll('#bar button')].filter(b=>b.textContent.trim()).length"))
    print("tooltip:", pg.evaluate("() => document.querySelector('#bar button').getAttribute('data-tip')"))
    pg.screenshot(path=str(ROOT / "mock" / "v6-main.png"))

    # 分辨率锁档
    pg.locator("#modelBtn").click(); pg.wait_for_timeout(300)
    pg.locator('#mlist .mrow[data-m="nb3"]').hover(); pg.wait_for_timeout(200)
    pg.locator("#modelBtn").click(); pg.wait_for_timeout(200)
    pg.locator("#resBtn").click(); pg.wait_for_timeout(300)
    print("NB3 档位:", pg.locator(".plist .it[data-o]").all_text_contents())
    pg.locator("#resBtn").click(); pg.wait_for_timeout(200)
    # 换成 Seedream
    pg.locator("#modelBtn").click(); pg.wait_for_timeout(250)
    pg.evaluate("""() => {
      var r = document.querySelector('#mlist .mrow');
      document.querySelector('#modelBtn').innerHTML = 'Seedream 5.5 <span class="ar">▾</span>';
    }""")
    pg.locator("#resBtn").click(); pg.wait_for_timeout(300)
    print("Seedream 档位:", pg.locator(".plist .it").all_text_contents())
    pg.screenshot(path=str(ROOT / "mock" / "v6-res-lock.png"))

    # 视频锁
    pg.locator('button[data-act="video"]').click(); pg.wait_for_timeout(400)
    pg.locator("#vpModelBtn").click(); pg.wait_for_timeout(300)
    print("视频模型:", pg.locator("#vpModelList .vrow b").all_text_contents())
    print("可见行（只显示已接入）:", pg.evaluate("() => [...document.querySelectorAll('#vpModelList .vrow')].filter(r=>r.style.display!=='none').length"))
    pg.locator("#onlyReady").click(); pg.wait_for_timeout(300)
    print("关掉过滤后可见:", pg.evaluate("() => [...document.querySelectorAll('#vpModelList .vrow')].filter(r=>r.style.display!=='none').length"))
    pg.screenshot(path=str(ROOT / "mock" / "v6-video-lock.png"))
    pg.locator("#vpClose").click(); pg.wait_for_timeout(200)

    # 预设列表
    pg.locator(".side-item.is-lab").click(); pg.wait_for_timeout(400)
    pg.locator('.prebtn[data-preset^="极简白"]').click(); pg.wait_for_timeout(300)
    print("预设列表:", pg.locator(".plist .it").all_text_contents())
    pg.locator('.plist .it[data-o="工业灰"]').click(); pg.wait_for_timeout(250)
    print("选中后:", pg.locator('.prebtn[data-preset^="极简白"] .cur').text_content())
    pg.screenshot(path=str(ROOT / "mock" / "v6-lab.png"))
    print("errors:", errs)
    b.close()
