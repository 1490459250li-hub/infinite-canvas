import pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(r"E:\无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v5.html").replace("\\", "/")
errs = []
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url, wait_until="load")
    pg.wait_for_timeout(800)

    print("默认视图:", pg.evaluate("() => document.querySelector('.pv-tab.on').dataset.view"))
    print("背景碎片:", pg.locator("#startBg .shard").count(), "| 最近:", pg.locator("#startRecent .rec").count())
    pg.locator("#bananaBtn").click(); pg.wait_for_timeout(420)
    print("香蕉:", pg.locator(".banana").count())
    pg.screenshot(path=str(ROOT / "mock" / "v5-start.png"))

    # 首页输入框 → 助手
    pg.locator("#startInput").fill("帮我做一张景观夜景总平")
    pg.locator("#startSend").click(); pg.wait_for_timeout(500)
    print("进入主程序:", pg.locator("#viewMain").is_visible(),
          "| 助手输入框:", pg.locator("#agInput").input_value())

    # 裁图
    pg.locator('#bar button[data-act="crop"]').click(); pg.wait_for_timeout(400)
    print("裁图浮层:", pg.locator("#cropOverlay").is_visible())
    pg.locator('#cropRatios button[data-r="16:9"]').click(); pg.wait_for_timeout(250)
    print("16:9 框:", pg.evaluate("() => { var b=document.querySelector('#cropBox'); return [Math.round(b.offsetWidth), Math.round(b.offsetHeight)] }"))

    # 拖右下角到图外 → 必须留在图内且保持比例
    bb = pg.locator("#cropBox").bounding_box()
    pg.mouse.move(bb["x"] + bb["width"] - 2, bb["y"] + bb["height"] - 2)
    pg.mouse.down()
    pg.mouse.move(bb["x"] + 900, bb["y"] + 700, steps=10)
    pg.mouse.up(); pg.wait_for_timeout(250)
    geo = pg.evaluate("""() => {
      var b = document.querySelector('#cropBox'), st = document.querySelector('#cropStage');
      var r = b.getBoundingClientRect(), s = st.getBoundingClientRect();
      return {w: Math.round(r.width), h: Math.round(r.height),
              ratio: +(r.width / r.height).toFixed(2),
              inside: r.left >= s.left - 1 && r.top >= s.top - 1 &&
                      r.right <= s.right + 1 && r.bottom <= s.bottom + 1};
    }""")
    print("拖出图外后:", geo)
    pg.screenshot(path=str(ROOT / "mock" / "v5-crop.png"))

    # 分割
    pg.locator('.crop-foot [data-mode="split"]').click(); pg.wait_for_timeout(350)
    print("分割面板:", pg.locator("#splitTools").is_visible(),
          "| 格子:", pg.locator("#sgrid .scell").count(),
          "| 线:", pg.locator("#sgrid .sline").count())
    pg.locator("#splitLayout").select_option("3x3"); pg.wait_for_timeout(300)
    print("3×3 格子:", pg.locator("#sgrid .scell").count())
    pg.locator("#sgrid .scell").first.click(); pg.wait_for_timeout(200)
    print("全选按钮:", pg.locator("#selAll").text_content())
    pg.screenshot(path=str(ROOT / "mock" / "v5-split.png"))
    pg.locator('.crop-foot [data-act="go"]').click(); pg.wait_for_timeout(300)

    # 反推
    pg.locator("#cardA").dblclick(); pg.wait_for_timeout(400)
    pg.locator("#revBtn").click(); pg.wait_for_timeout(1400)
    print("反推广告板:", pg.locator("#revPanel").is_visible(),
          "| 字数:", len(pg.locator("#revText").input_value()))
    pg.screenshot(path=str(ROOT / "mock" / "v5-reverse.png"))

    # 助手模型卡
    pg.locator("#vClose").click(); pg.wait_for_timeout(300)
    pg.locator("#modelBtn").click(); pg.wait_for_timeout(350)
    pg.locator('#mlist .mrow[data-m="nb3"]').hover(); pg.wait_for_timeout(250)
    print("模型详情:", pg.locator("#mdetail").is_visible(),
          "| 有繁忙程度:", pg.locator("#mdetail").get_by_text("繁忙").count())
    pg.locator('#outSeg button[data-o="65536"]').click(force=True); pg.wait_for_timeout(200)
    pg.screenshot(path=str(ROOT / "mock" / "v5-model.png"))

    # 视频面板
    pg.locator('#bar button[data-act="video"]').click(); pg.wait_for_timeout(400)
    print("视频面板:", pg.locator("#vPanel").is_visible(),
          "| 场景卡:", pg.locator(".scn-c").count())
    pg.locator('.vp-tab[data-vt="cam"]').click(); pg.wait_for_timeout(300)
    print("机位列:", pg.locator("#vpCam .col").count(), "| 选项:", pg.locator("#vpCam button").count())
    pg.screenshot(path=str(ROOT / "mock" / "v5-video-cam.png"))
    pg.locator('.vp-tab[data-vt="mv"]').click(); pg.wait_for_timeout(300)
    print("运镜 chips:", pg.locator("#vpMv .chip").count())
    pg.screenshot(path=str(ROOT / "mock" / "v5-video-mv.png"))
    pg.locator("#vpClose").click(); pg.wait_for_timeout(200)

    # 实验区
    pg.locator(".side-item.is-lab").click(); pg.wait_for_timeout(400)
    print("实验区:", pg.locator("#viewLab").is_visible())
    pg.locator('.proj[data-p="1"] .dots').click(); pg.wait_for_timeout(250)
    print("项目菜单:", pg.locator("#pm button").all_text_contents())
    pg.locator('.pmenu button[data-pa="rename"]').click(); pg.wait_for_timeout(200)
    pg.screenshot(path=str(ROOT / "mock" / "v5-lab.png"))
    print("errors:", errs)
    b.close()
