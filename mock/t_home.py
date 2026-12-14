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

    print("首页可见:", pg.locator("#viewStart").is_visible())
    imgs = pg.locator("#homeBg img")
    print("图片元素:", imgs.count())
    loaded = pg.evaluate("""() => {
      var out = [];
      document.querySelectorAll('#homeBg img').forEach(function(im, i){
        var r = im.getBoundingClientRect();
        out.push({i:i+1, ok: im.complete && im.naturalWidth > 0,
                  w: Math.round(r.width), h: Math.round(r.height),
                  x: Math.round(r.x), y: Math.round(r.y),
                  cls: im.className, disp: getComputedStyle(im).display});
      });
      return out;
    }""")
    for x in loaded:
        print("  img%d %s %dx%d @%d,%d %s %s" % (x["i"], "OK" if x["ok"] else "FAIL",
              x["w"], x["h"], x["x"], x["y"], x["cls"], x["disp"]))

    for style in ["gallery", "cinema", "bento"]:
        pg.locator(".style-pick button[data-style=%s]" % style).click()
        pg.wait_for_timeout(1100)
        pg.screenshot(path=str(ROOT / "mock" / ("v6-home-%s.png" % style)))
        print("切到 %-8s 当前 data-style=%s" % (style, pg.locator("#viewStart").get_attribute("data-style")))

    # 视差（画廊）
    pg.locator(".style-pick button[data-style=gallery]").click()
    pg.wait_for_timeout(600)
    pg.mouse.move(1200, 300)
    pg.wait_for_timeout(300)
    tf = pg.evaluate("() => { var im = document.querySelector('#homeBg img'); return im.style.getPropertyValue('--px') + ',' + im.style.getPropertyValue('--py'); }")
    print("视差 transform:", tf[:52] or "(空)")

    # 粒子
    pg.locator("#homeTitle").click()
    pg.wait_for_timeout(500)
    print("香蕉数:", pg.locator(".banana").count())
    pg.screenshot(path=str(ROOT / "mock" / "v6-home-banana.png"))

    print("errors:", errs)
    b.close()
