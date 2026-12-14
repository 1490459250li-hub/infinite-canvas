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
    pg.wait_for_timeout(800)
    pg.locator('.pv-tab[data-view="main"]').click()
    pg.wait_for_timeout(300)
    pg.locator('#bar button[data-act="video"]').click()
    pg.wait_for_timeout(500)

    print("场景卡:", pg.locator("#vpScnList .scn-c").count())
    print("第一张的机位小字:", pg.locator("#vpScnList .scn-c .cam").first.text_content())
    print("开场 camline:", pg.locator("#vpCamText").text_content()[:70])

    # 点第三个场景（景观远景 / 135mm）
    pg.locator("#vpScnList .scn-c").nth(2).click()
    pg.wait_for_timeout(300)
    print("切到景观远景:", pg.locator("#vpCamText").text_content()[:80])

    # 机位套装
    pg.locator('.vp-tab[data-vt="cam"]').click()
    pg.wait_for_timeout(400)
    print("维度页签:", pg.locator("#vpCamSeg button").all_text_contents())
    for i, nm in enumerate(["机身", "镜头", "焦距", "光圈"]):
        pg.locator("#vpCamSeg button").nth(i).click()
        pg.wait_for_timeout(250)
        print("  %s: 条目 %d, 分组 %d" % (nm,
              pg.locator("#vpCamList button").count(),
              pg.locator("#vpCamList .camg").count()))

    # 切到镜头维度，选第一个，camline 要跟着变
    pg.locator("#vpCamSeg button").nth(1).click()
    pg.wait_for_timeout(250)
    pg.locator("#vpCamList button").nth(12).click()
    pg.wait_for_timeout(300)
    print("换镜头后:", pg.locator("#vpCamText").text_content()[:80])
    print("场景高亮已撤:", pg.locator("#vpScnList .scn-c.on").count())

    pg.locator('.vp-tab[data-vt="scn"]').click()
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(ROOT / "mock" / "v6-scene-cam.png"))
    pg.locator('.vp-tab[data-vt="cam"]').click()
    pg.wait_for_timeout(300)
    pg.screenshot(path=str(ROOT / "mock" / "v6-camkit.png"))
    print("errors:", errs)
    b.close()
