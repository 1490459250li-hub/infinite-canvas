import pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(r"E:/无限画布")
url = "file:///" + str(ROOT / "mock" / "预览-v6.html").replace("\\", "/")
with sync_playwright() as pw:
    b = pw.chromium.launch(channel="msedge")
    pg = b.new_page(viewport={"width": 1440, "height": 900})
    pg.goto(url, wait_until="load"); pg.wait_for_timeout(1300)
    # 左右边缘是否对称
    box = pg.evaluate("""() => {
      var a = document.querySelectorAll('#homeBg img');
      function r(el){ var b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.right)]; }
      return {l1:r(a[0]), l2:r(a[1]), l3:r(a[2]), r1:r(a[3]), r2:r(a[4]), r3:r(a[5])};
    }""")
    print("左列 left:", box["l1"][0], box["l2"][0], box["l3"][0])
    print("右列 right:", box["r1"][1], box["r2"][1], box["r3"][1])
    print("窗口宽 1440 → 左边距", box["l1"][0], "右边距", 1440 - box["r1"][1])
    # hover 放大
    first = pg.locator("#homeBg img").first
    before = first.evaluate("el => getComputedStyle(el).getPropertyValue('--sc').trim()")
    first.hover(); pg.wait_for_timeout(450)
    after = first.evaluate("el => getComputedStyle(el).getPropertyValue('--sc').trim()")
    print("hover 前 --sc:", repr(before), "→ 后:", repr(after))
    # 命中区
    hit = pg.evaluate("""() => {
      var b = document.querySelector('.start-plus'); var r = b.getBoundingClientRect();
      var h = document.elementFromPoint(r.left - 3, r.top + r.height/2);
      return {w: Math.round(r.width), h: Math.round(r.height), hitOk: !!(h && h.classList.contains('start-plus'))};
    }""")
    print("加号按钮:", hit)
    pg.screenshot(path=str(ROOT / "mock" / "v6-home-final.png"))
    b.close()
