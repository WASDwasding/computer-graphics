"""Inspect the local file entry in a separate Edge profile. No server required."""
import os, sys, json
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"review"
TEMP=ROOT/"tests/.browser-runtime"
TEMP.mkdir(exist_ok=True)
os.environ.update(TEMP=str(TEMP), TMP=str(TEMP), TMPDIR=str(TEMP))
sizes=[(1440,900),(1366,768),(1280,720),(1920,1080),(1024,768),(1536,864),(1280,640),(1707,920)]
with sync_playwright() as pw:
    edge=pw.chromium.launch(channel="msedge",headless=True)
    page=edge.new_page(viewport={"width":1440,"height":900},device_scale_factor=1.5)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('requestfailed',lambda r:errors.append(r.url))
    page.goto((ROOT/"index.html").as_uri())
    page.wait_for_function("window.Kinema && Kinema.inspect().draws > 0")
    page.evaluate("document.fonts.ready")
    results=[]
    def capture(label, image=True):
        page.wait_for_timeout(320)
        data=page.evaluate("""() => {
            const s = document.documentElement;
            const r = document.querySelector('#view').getBoundingClientRect();
            const boxes = [...document.querySelectorAll('button, select, .view-tools, h1, h2, .readout, .status-line, .ins-head, .timeline, .view-head, .slider, .progress, summary, .time-actions, .heading')];
            return {overflow:s.scrollWidth-s.clientWidth, height:s.scrollHeight,
                viewport:[innerWidth,innerHeight], stage:[r.width,r.height],
                clips:boxes.filter(e=> e.clientWidth && e.scrollWidth>e.clientWidth+2).map(e=>e.id||e.className||e.textContent.trim()),
                fonts:[...document.fonts].map(f=>[f.family,f.status]), mode: Kinema.inspect().mode};
        }""")
        if image:page.screenshot(path=str(OUT/f"{label}.png"),full_page=True,animations="disabled",scale="css")
        data["label"]=label
        print(label,data["height"],data["stage"],data['overflow'],data['clips'],flush=True)
        results.append(data)
    for w,h in sizes[:2] if "--quick" in sys.argv else sizes:
        page.set_viewport_size({"width":w,"height":h})
        capture(f"stage-{w}x{h}")
    if '--quick' not in sys.argv:
        for width,height in ((1390,880),(1366,768)):
            page.set_viewport_size({"width":width,"height":height})
            for mode in ['fk','ik','body','gait','transfer']:
                page.locator('[data-mode="'+mode+'"]').click()
                if mode=='transfer': page.locator("summary").click()
                if mode=='ik': page.locator("#far").click()
                capture(f"{mode}-{width}")
                if mode=='transfer':page.locator("summary").click()
        (OUT/"layout-results.json").write_text(json.dumps({'scale':1.5,'views':results,'errors':errors},ensure_ascii=False,indent=2),encoding='utf8')
        assert not errors and all(v["overflow"]<=0 and not v["clips"] for v in results)
    print('errors',errors)
    edge.close()
