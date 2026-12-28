"""Browser regression harness for the actual room route, no production API calls.
Start the previous/current builds with different ports:
 BEFORE=http://localhost:3100 AFTER=http://localhost:3101 python tests/arena/capture.py
Optional CHROMIUM_PATH points to an already installed compatible Chromium executable.
"""
import json, os, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OUT=Path(os.environ.get("SHOTS","/tmp/uno-arena-3d"))
OUT.mkdir(parents=True,exist_ok=True)
VIEWS=[(360,780),(390,844),(768,1024),(1024,768),(1440,900),(1920,1080),(844,390)]
FIXTURES=json.loads(subprocess.check_output(["node","--import","tsx",str(HERE/"visual-fixture.tsx"),"--json"],cwd=ROOT,text=True))
URLS={k.lower():os.environ[k] for k in ("BEFORE","AFTER") if os.environ.get(k)} or {"after":"http://localhost:3101"}
SELECTORS=[".game-arena > header",".felt.arena-table",".game-center",".opponents-ring",".game-status",".player-hand"]

def geometry(page):
    return page.evaluate("""sels=>Object.fromEntries(sels.map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,[r.x,r.y,r.width,r.height].map(x=>Math.round(x*10)/10)]}))""",SELECTORS)

def verify_3d(page,view):
    expect(page.locator(".table-camera")).to_have_count(1)
    expect(page.locator(".table-plane [data-layer]")).to_have_count(5)
    assert page.locator(".table-plane").evaluate("e=>getComputedStyle(e).transformStyle==='preserve-3d' && getComputedStyle(e).transform!=='none'")
    assert page.locator(".table-camera").evaluate("e=>getComputedStyle(e).perspective!=='none'")
    assert page.locator(".arena-pile-tilt").first.evaluate("e=>getComputedStyle(e).transform!=='none'")
    expect(page.locator(".static-direction-arrow")).to_be_visible()
    assert page.locator(".felt.arena-table").evaluate("e=>getComputedStyle(e).backgroundImage.includes('arena-felt-lighting.svg')")
    assert page.evaluate("""async()=>{let i=new Image();i.src='/materials/arena-polish/arena-felt-lighting.svg';await i.decode();return i.naturalWidth===128}""")
    assert page.evaluate("""()=>[...document.querySelectorAll('.arena-hud button, .arena-draw-stack, .arena-hand .ucard.playable')].every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44})"""),"Interactive hit target too small"
    assert page.evaluate("""()=>{const stage=document.querySelector('.arena-stage3d').getBoundingClientRect(), center=document.querySelector('.game-center').getBoundingClientRect();return center.left>=stage.left-1&&center.right<=stage.right+1&&center.top>=stage.top-1&&center.bottom<=stage.bottom+1}"""),"Piles clipped"
    assert page.evaluate("""()=>{const center=document.querySelector('.arena-pile-row').getBoundingClientRect();return [...document.querySelectorAll('.opponent-seat')].every(e=>{const r=e.getBoundingClientRect();return r.right<=center.left||r.left>=center.right||r.bottom<=center.top||r.top>=center.bottom})}"""),"Opponent plate overlaps piles"
    assert page.evaluate("()=>[...document.querySelectorAll('.arena-hand .ucard.playable')].every(e=>e.tabIndex===0&&e.getAttribute('aria-disabled')==='false')")
    if view["game"]["pending"]:
        expect(page.get_by_label("Penalty "+str(view["game"]["pending"]))).to_be_visible()

def verify_controls(page,view,posts):
    phase=view["game"]["phase"]
    if phase in ("roulette","over","matchOver"):
        expect(page.get_by_role("dialog")).to_be_visible()
        return
    page.get_by_role("button",name="Game log").click()
    expect(page.get_by_role("complementary",name="Game events")).to_be_visible()
    page.get_by_role("button",name="Close game log").click()
    expect(page.get_by_role("complementary",name="Game events")).to_have_count(0)
    page.get_by_role("button",name="Menu").click()
    expect(page.get_by_role("dialog",name="Menu")).to_be_visible()
    page.keyboard.press("Tab")
    assert page.evaluate("document.querySelector('dialog[open]').contains(document.activeElement)"),"Modal lacks keyboard focus"
    page.keyboard.press("Escape")
    expect(page.get_by_role("dialog")).to_have_count(0)
    active=page.locator(".arena-hand .ucard.playable")
    if active.count():
        active.first.focus()
        label=active.first.get_attribute("aria-label")
        game=view["game"]
        picker=(label.startswith("wild ") and label!="wild ?") or (label.endswith(" 7") and game["settings"]["sevenZero"] and len(game["me"]["hand"])>1)
        with page.expect_response("**/action"):
            page.keyboard.press("Enter")
            if picker:
                dialog=page.get_by_role("dialog")
                expect(dialog).to_be_visible()
                dialog.get_by_role("button").last.click()
        assert posts and posts[-1]["type"]=="play",posts
    elif view["game"]["me"]["canDraw"]:
        with page.expect_response("**/action"):
            page.get_by_role("button",name="Draw pile,",exact=False).click()
        assert posts and posts[-1]["type"]=="draw",posts

results={}
with sync_playwright() as p:
    browser=p.chromium.launch(**({"executable_path":os.environ["CHROMIUM_PATH"]} if os.environ.get("CHROMIUM_PATH") else {}))
    for variant,url in URLS.items():
        for w,h in VIEWS:
            for name,view in FIXTURES.items():
                context=browser.new_context(viewport={"width":w,"height":h},reduced_motion="reduce",device_scale_factor=1)
                page=context.new_page()
                errors=[];posts=[]
                page.on("pageerror",lambda e:errors.append(str(e)))
                token={"token":"visual-fixture-only","playerId":view["me"]["id"],"nickname":view["game"]["players"][0]["name"]}
                page.add_init_script("localStorage.setItem("+json.dumps("uno:session:"+view["code"])+","+json.dumps(json.dumps(token))+")")
                def api(route):
                    if route.request.method=="POST":
                        posts.append(route.request.post_data_json)
                    route.fulfill(json={"view":view})
                page.route("**/api/rooms/**",api)
                page.goto(url+"/room/"+view["code"])
                expect(page.locator(".game-arena")).to_be_visible()
                expect(page.locator(".opponent-seat")).to_have_count(len(view["players"])-1)
                expect(page.locator(".player-hand .ucard")).to_have_count(len(view["game"]["me"]["hand"]))
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth+1"),"Page overflow"
                dismiss=page.get_by_role("button",name="Continue without fullscreen")
                if dismiss.is_visible():dismiss.click()
                if variant=="after": verify_3d(page,view)
                key=f"{w}x{h}/{name}"
                results.setdefault(key,{})[variant]=geometry(page)
                page.screenshot(path=str(OUT/f"{variant}-{w}x{h}-{name}.png"),animations="disabled",full_page=True)
                if variant=="after": verify_controls(page,view,posts)
                assert not errors,errors
                context.close()
                print(f"PASS {variant} {key}: geometry, fixture, screenshot")
    browser.close()

# Geometry changes are intentional. Store both versions for manual comparison instead of matching coordinates.
(OUT/"geometry.json").write_text(json.dumps(results,indent=2))
print("Inspect captured images for depth, clipping, contrast, and material consistency before visual sign-off.")
