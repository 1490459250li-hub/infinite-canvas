import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v4.html").replace("\\", "/")
errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(900)

    print("工具栏按钮:", [t.strip() for t in pg.locator("#bar button").all_text_contents()])
    pg.screenshot(path=str(ROOT / "mock" / "v4-main.png"))

    # 裁图
    pg.locator('#bar button[data-act="crop"]').click()
    pg.wait_for_timeout(400)
    print("裁图浮层:", pg.locator("#cropOverlay").is_visible())
    pg.locator('#cropRatios button[data-r="16:9"]').click()
    pg.wait_for_timeout(300)
    print("16:9 框尺寸:", pg.evaluate("""() => {
      var b = document.querySelector('#cropBox');
      return [Math.round(b.offsetWidth), Math.round(b.offsetHeight)];
    }"""))
    pg.screenshot(path=str(ROOT / "mock" / "v4-crop.png"))
    pg.locator('.crop-foot [data-act="crop-go"]').click()
    pg.wait_for_timeout(300)
    print("裁图后关闭:", pg.locator("#cropOverlay").is_hidden())

    # 视频
    pg.locator('#bar button[data-act="video"]').click()
    pg.wait_for_timeout(400)
    print("视频菜单:", pg.locator("#vMenu").is_visible(),
          "| 选项:", pg.locator("#vMenu .vrow b").all_text_contents())
    pg.screenshot(path=str(ROOT / "mock" / "v4-video.png"))

    # 助手模型卡
    pg.locator("#modelBtn").click()
    pg.wait_for_timeout(400)
    print("模型列表:", pg.locator("#mlist").is_visible(), "| 详情:", pg.locator("#mdetail").is_visible())
    pg.locator('#mlist .mrow[data-m="nb2"]').hover()
    pg.wait_for_timeout(300)
    print("悬停后详情标题:", pg.locator("#mdetail .md-hd b").text_content())
    pg.screenshot(path=str(ROOT / "mock" / "v4-model.png"))
    pg.locator('#thinkSeg button[data-t="HIGH"]').click()
    pg.wait_for_timeout(200)
    print("思考强度选中:", pg.locator("#thinkSeg button.on").text_content())

    # 实验区
    pg.locator('.pv-tab[data-view="lab"]').click()
    pg.wait_for_timeout(500)
    print("实验区:", pg.locator("#viewLab").is_visible())
    pg.locator('.proj[data-p="1"] .dots').click()
    pg.wait_for_timeout(300)
    print("项目菜单:", pg.locator("#pm").is_visible(), pg.locator("#pm button").all_text_contents())
    pg.screenshot(path=str(ROOT / "mock" / "v4-lab-proj.png"))
    pg.locator('.pmenu button[data-pa="rename"]').click()
    pg.wait_for_timeout(200)
    # 预设增删
    n0 = pg.locator('[data-chips="style"] .chip').count()
    pg.locator('[data-chips="style"] .chip .x').first.click()
    pg.wait_for_timeout(200)
    n1 = pg.locator('[data-chips="style"] .chip').count()
    print("预设 chips:", n0, "->", n1)
    # 模型锁定
    pg.locator('select[data-model="layer"]').select_option(label="Nano Banana 2.1 · 不支持")
    pg.wait_for_timeout(300)
    print("拆图层锁提示可见:", pg.locator(".node.locked .cap-note").is_visible())
    pg.screenshot(path=str(ROOT / "mock" / "v4-lab.png"))
    print("errors:", errs)
    b.close()
