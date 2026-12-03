# -*- coding: utf-8 -*-
"""v3.8.25 方案预览截图：A/B 两种输入区形态。"""
import json
import pathlib

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "mock" / "shots25"
OUT.mkdir(parents=True, exist_ok=True)
URL = (ROOT / "mock" / "agent-input-plan.html").as_uri()


def main():
    errs = []
    with sync_playwright() as p:
        pg = p.chromium.launch(channel="msedge")
        page = pg.new_page(viewport={"width": 1180, "height": 800}, device_scale_factor=2)
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.goto(URL)
        page.wait_for_timeout(400)

        page.screenshot(path=str(OUT / "a-default.png"))

        page.evaluate("document.getElementById('plusA').click()")
        page.wait_for_timeout(320)
        page.screenshot(path=str(OUT / "a-menu.png"))

        # 选「制作图片」→ chip + 长宽比行
        page.evaluate("""() => {
          const mi = [...document.querySelectorAll('#menuA .mi')].find(x => x.textContent.includes('制作图片'));
          mi.click();
        }""")
        page.wait_for_timeout(360)
        page.screenshot(path=str(OUT / "a-imgtool.png"))

        # 长宽比上拉
        page.evaluate("document.getElementById('ratioBtn').click()")
        page.wait_for_timeout(320)
        page.screenshot(path=str(OUT / "a-ratio.png"))

        # 选 16:9 并挂图
        page.evaluate("""() => {
          const rr = [...document.querySelectorAll('#ratioPop .rrow')].find(x => x.dataset.r === '16:9');
          rr.click();
        }""")
        page.wait_for_timeout(200)
        page.evaluate("""() => {
          const mi = [...document.querySelectorAll('#menuA .mi')].find(x => x.textContent.includes('上传参考图'));
          document.getElementById('plusA').click();
          setTimeout(() => mi.click(), 120);
        }""")
        page.wait_for_timeout(520)
        page.screenshot(path=str(OUT / "a-att.png"))

        page.evaluate("document.getElementById('midA').click()")
        page.wait_for_timeout(320)
        page.screenshot(path=str(OUT / "a-model.png"))

        dims = page.evaluate("""() => {
          const pill = document.querySelector('#varA .pill').getBoundingClientRect();
          const dock = document.querySelector('.dock').getBoundingClientRect();
          const mp = document.getElementById('modelA').getBoundingClientRect();
          return {pill: Math.round(pill.height), dock: Math.round(dock.height),
                  modelTop: Math.round(mp.top), modelH: Math.round(mp.height)};
        }""")
        print("A dims:", json.dumps(dims))

        page.evaluate("""() => {
          const r = [...document.querySelectorAll('#modelA .mrow')].find(x => x.textContent.includes('Qwen3-Max'));
          r.click();
        }""")
        page.wait_for_timeout(320)
        page.screenshot(path=str(OUT / "a-textmode.png"))
        vis = page.evaluate("""() => [...document.querySelectorAll('#menuA .mi')].map(m => [m.textContent.trim().slice(0,4), m.style.display])""")
        print("text mode menu:", json.dumps(vis, ensure_ascii=False))

        page.evaluate("""() => document.querySelector('#tabs button[data-m="b"]').click()""")
        page.wait_for_timeout(350)
        page.screenshot(path=str(OUT / "b-default.png"))

        page.evaluate("document.getElementById('sumB').click()")
        page.wait_for_timeout(320)
        page.screenshot(path=str(OUT / "b-params.png"))

        print("ERRORS:", errs if errs else "none")
        pg.close()


if __name__ == "__main__":
    main()
