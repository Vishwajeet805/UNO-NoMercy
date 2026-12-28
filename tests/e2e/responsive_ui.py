"""Responsive UI smoke tests with isolated, test-only intercepted API responses.

Run production/dev server separately, then:
  BASE=http://localhost:3100 SHOTS=/tmp/uno-ui python tests/e2e/responsive_ui.py
For real server/database journeys, use multi_browser.py and service.test.ts.
"""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE", "http://localhost:3100")
SHOTS = Path(os.environ.get("SHOTS", "/tmp/uno-ui"))
SHOTS.mkdir(parents=True, exist_ok=True)
SIZES = [(360, 780), (390, 844), (768, 1024), (1024, 768), (1440, 900), (1920, 1080)]
CODE = "ARENA2"
SETTINGS = dict(sevenZero=True, stacking=True, mercyLimit=35, handSize=7, unoPenalty=2, scoreTarget=500)
NAMES = ["Vishwajeet Singh", "Rahul", "Priya", "Anaya", "Kabir", "Riya"]
PLAYERS = [dict(id=f"p{i}", nickname=name, ready=True, isHost=i == 0, connected=True, seat=i, games=4, wins=i, points=50*i, knockouts=1) for i, name in enumerate(NAMES)]
INFO = dict(code=CODE, status="lobby", playerCount=6, maxPlayers=6, hostName=NAMES[0])

def room(game=None):
    return dict(code=CODE, status="playing" if game else "lobby", hostId="p0", settings=SETTINGS, rev=1, players=PLAYERS, me=dict(id="p0", isHost=True), game=game, history=[dict(round=1,winner="Priya",points=50,at="2026-01-01T00:00:00Z")], idleMs=0,currentConnected=True)

def game():
    hand = [dict(id=i+1,kind="number",color=["red","yellow","green","blue"][i%4],value=i%10) for i in range(30)]
    hand += [dict(id=31,kind="wild10",color=None,value=None)]
    return dict(me=dict(id="p0",hand=hand,playable=[31,1,5,9],canDraw=False,mustChooseRouletteColor=False,eliminated=False),
        players=[dict(id=f"p{i}",name=name,count=len(hand) if i==0 else i+3,eliminated=False,unoCalled=False,score=i*50,isCurrent=i==0) for i,name in enumerate(NAMES)],
        top=dict(id=99,kind="draw2",color="red",value=None),color="red",dir=1,pending=2,pendingMin=2,drawCount=62,phase="play",rouletteTarget=None,winner=None,unoVuln=None,round=2,turn=4,settings=SETTINGS,events=[dict(n=1,type="play",text="Priya played Draw 2")],roundPoints=0)

def verify_width(page, label):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), f"{label}: horizontal page overflow"
    assert page.evaluate("document.querySelector('main').getBoundingClientRect().width <= innerWidth + 1"), f"{label}: main too wide"

with sync_playwright() as p:
    browser = p.chromium.launch()
    for width, height in SIZES:
        ctx=browser.new_context(viewport=dict(width=width,height=height),reduced_motion="reduce")
        page=ctx.new_page()
        errors=[]
        page.on("pageerror",lambda e:errors.append(str(e)))
        state={"view":room()}
        def handler(route):
            url=route.request.url
            route.fulfill(json=dict(view=state["view"]) if "/state?" in url else INFO)
        page.route("**/api/rooms/**",handler)
        page.goto(BASE)
        expect(page.get_by_role("heading",name="Play harder. Show no mercy.")).to_be_visible()
        page.get_by_role("button",name="Create Room").click()
        expect(page.get_by_role("alert")).to_contain_text("nickname")
        page.locator("#nick").fill("Vishwajeet")
        page.locator("#code").fill("ARENA2")
        expect(page.locator("#room-lookup")).to_contain_text("6/6")
        verify_width(page,f"home-{width}")
        page.screenshot(path=str(SHOTS/f"home-{width}.png"),full_page=True)
        page.goto(f"{BASE}/room/{CODE}")
        expect(page.get_by_text("invited you",exact=False)).to_be_visible()
        verify_width(page,f"join-{width}")
        page.screenshot(path=str(SHOTS/f"join-{width}.png"),full_page=True)
        page.evaluate("(code)=>localStorage.setItem('uno:session:'+code,JSON.stringify({token:'test-only',playerId:'p0',nickname:'Vishwajeet'}))", CODE)
        page.reload()
        expect(page.get_by_role("heading",name="Gather your crew.")).to_be_visible()
        verify_width(page,f"lobby-{width}")
        page.get_by_role("button",name="Close room").click()
        expect(page.get_by_role("dialog")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.screenshot(path=str(SHOTS/f"lobby-{width}.png"),full_page=True)
        state["view"]=room(game())
        page.reload()
        expect(page.get_by_role("region",name="Your hand")).to_be_visible()
        verify_width(page,f"game-{width}")
        assert page.locator(".hand-scroll").evaluate("(e)=>e.scrollWidth>e.clientWidth"), "31-card hand must scroll internally"
        assert page.locator(".opponent-seat").count()==5
        page.screenshot(path=str(SHOTS/f"game-{width}.png"),full_page=True)
        page.get_by_role("button",name="wild +10").click()
        expect(page.get_by_role("dialog",name="Choose a colour")).to_be_visible()
        page.screenshot(path=str(SHOTS/f"picker-{width}.png"))
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.get_by_role("button",name="Game log").click()
        expect(page.get_by_role("complementary",name="Game events")).to_be_visible()
        page.get_by_role("button",name="Close game log").click()
        page.get_by_role("button",name="Menu").click()
        expect(page.get_by_role("dialog",name="Menu")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.get_by_role("dialog")).to_have_count(0)
        assert not errors,errors
        ctx.close()
        print(f"PASS {width}x{height}: home, join, lobby, game, dialogs, hand overflow, log, menu")
    browser.close()
