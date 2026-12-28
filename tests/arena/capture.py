"""Real application browser screenshots using deterministic engine-derived fixtures.

Start the original and polished apps on different local ports, then:
  BEFORE=http://localhost:3100 AFTER=http://localhost:3101 python tests/arena/capture.py
No external database or production account is touched. Without BEFORE, capture after only.
"""
import json
import os
from pathlib import Path
import subprocess
from playwright.sync_api import sync_playwright, expect

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OUT=Path(os.environ.get("SHOTS", "/tmp/uno-arena-polish"))
OUT.mkdir(parents=True,exist_ok=True)
VIEWS=[(360,780),(390,844),(768,1024),(1024,768),(1440,900),(1920,1080),(844,390)]
FIXTURES=json.loads(subprocess.check_output(["node","--import","tsx",str(HERE/"visual-fixture.tsx"),"--json"],cwd=ROOT,text=True))
URLS={k.lower():os.environ[k] for k in ("BEFORE","AFTER") if os.environ.get(k)}
if not URLS:URLS={"after":"http://localhost:3101"}
SELECTORS=[".game-arena > header",".felt.arena-table",".game-center > .relative.z-10",".opponents-ring",".game-status",".player-hand"]

def geometry(page):
    return page.evaluate("""sels=>Object.fromEntries(sels.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,[r.x,r.y,r.width,r.height].map(x=>Math.round(x*10)/10)]}))""",SELECTORS)

results={}
with sync_playwright() as p:
    browser=p.chromium.launch()
    for variant,url in URLS.items():
        for w,h in VIEWS:
            for name,view in FIXTURES.items():
                context=browser.new_context(viewport={"width":w,"height":h},reduced_motion="reduce",device_scale_factor=1)
                page=context.new_page()
                errors=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                token={"token":"visual-fixture-only","playerId":view["me"]["id"],"nickname":view["game"]["players"][0]["name"]}
                page.add_init_script("localStorage.setItem("+json.dumps("uno:session:"+view["code"])+","+json.dumps(json.dumps(token))+")")
                page.route("**/api/rooms/**",lambda route:route.fulfill(json={"view":view}))
                page.goto(url+"/room/"+view["code"])
                expect(page.locator(".game-arena")).to_be_visible()
                expect(page.locator(".opponent-seat")).to_have_count(len(view["players"])-1)
                expect(page.locator(".player-hand .ucard")).to_have_count(len(view["game"]["me"]["hand"]))
                assert not errors,errors
                dims=geometry(page)
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),"Page overflow"
                # Temporarily hide the existing fullscreen prompt only if present
                # (the engine fixture normally starts after turn zero).
                dismiss=page.get_by_role("button",name="Continue without fullscreen")
                if dismiss.is_visible():dismiss.click()
                if variant=="after":
                    assert page.locator(".arena-discard-stack").count()==1
                    expect(page.locator(".static-direction-arrow")).to_be_visible()
                    assert page.locator(".felt.arena-table").evaluate("(e)=>getComputedStyle(e).backgroundImage.includes('arena-felt-lighting.svg')")
                    assert page.evaluate("""async()=>{let img=new Image();img.src='/materials/arena-polish/arena-felt-lighting.svg';await img.decode();return img.naturalWidth===128}""")
                key=f"{w}x{h}/{name}"
                results.setdefault(key,{})[variant]=dims
                page.screenshot(path=str(OUT/f"{variant}-{w}x{h}-{name}.png"),animations="disabled")
                context.close()
                print(f"PASS {variant} {key} geometry, fixture, screenshot")
    browser.close()

# Compare corresponding geometry; no redesign is intended.
if "before" in URLS and "after" in URLS:
    for key,versions in results.items():
        for selector,bounds in versions["before"].items():
            after=versions["after"][selector]
            assert max(abs(a-b) for a,b in zip(bounds,after))<=2, f"{key}: {selector} geometry drift: {bounds} versus {after}"
(OUT/"geometry.json").write_text(json.dumps(results,indent=2))
print("Visual captures written; inspect lighting and readability manually before marking visual QA complete.")
