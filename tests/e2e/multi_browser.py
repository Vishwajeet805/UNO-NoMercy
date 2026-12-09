"""Drives 3 real browser sessions (host + 2 friends) through the full flow against a running server."""
import os, re, sys, time
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:3100")
SHOTS = os.environ.get("SHOTS", "/tmp/shots")
errors = []

def watch(page, who):
    page.on("pageerror", lambda e: errors.append(f"{who} pageerror: {e}"))
    page.on("console", lambda m: errors.append(f"{who} console.error: {m.text}") if m.type == "error" and "favicon" not in m.text else None)

def banner(page):
    try:
        return page.locator("[aria-live=polite]").first.inner_text(timeout=2000)
    except Exception:
        return ""

def take_turn(page, who):
    """Play one card (handling pickers) or draw. Returns what was done."""
    # roulette picker
    if page.get_by_text("Color Roulette!").count() and page.locator("[role=dialog] button:has-text('red')").count():
        page.locator("[role=dialog] button:has-text('red')").first.click(); return "roulette"
    playable = page.locator("section[aria-label='Your hand'] .ucard.playable")
    if playable.count():
        playable.first.click(position={"x": 8, "y": 30})  # visible left edge, like a real tap on overlapped cards
        page.wait_for_timeout(150)
        dlg = page.locator("[role=dialog]")
        if dlg.count():
            if dlg.get_by_text("Choose a colour").count():
                dlg.locator("button:has-text('blue')").first.click()
            elif dlg.get_by_text("Swap hands with").count():
                dlg.locator("button:has-text('cards')").first.click()
        return "play"
    draw = page.locator("button[aria-label^='Draw pile']")
    draw.click()
    return "draw"

with sync_playwright() as p:
    browser = p.chromium.launch()
    host_ctx = browser.new_context(viewport={"width": 1280, "height": 800})
    host = host_ctx.new_page(); watch(host, "host")

    # 1. homepage + create
    host.goto(BASE); host.wait_for_load_state("networkidle")
    host.screenshot(path=f"{SHOTS}/01_home.png")
    host.fill("#nick", "Vishwajeet"); host.get_by_role("button", name="Create Room").click()
    host.wait_for_url(re.compile(r"/room/[A-Z2-9]{6}$"))
    code = host.url.rsplit("/", 1)[1]
    print("room created:", code, "→", host.url)
    host.wait_for_selector("text=Room code")
    host.screenshot(path=f"{SHOTS}/02_lobby_host.png")

    # 2. friends open the invite link in separate contexts (like separate phones)
    friends = []
    for i, name in enumerate(["Rahul", "Priya"]):
        ctx = browser.new_context(viewport={"width": 390, "height": 780}, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = ctx.new_page(); watch(pg, name)
        pg.goto(f"{BASE}/room/{code}"); pg.wait_for_selector("text=invited you")
        if i == 0: pg.screenshot(path=f"{SHOTS}/03_join_gate_mobile.png")
        pg.fill("#jn", name); pg.get_by_role("button", name="Join Game").click()
        pg.wait_for_selector("text=Room code")
        friends.append((name, ctx, pg))
    print("friends joined via invite link")

    # 3. live lobby sync on host
    host.wait_for_function("document.body.innerText.includes('Rahul') && document.body.innerText.includes('Priya')", timeout=8000)
    for _, _, pg in friends:
        pg.wait_for_function("document.body.innerText.includes('Vishwajeet') && document.body.innerText.includes('Rahul') && document.body.innerText.includes('Priya')", timeout=8000)
    print("lobby synced on all 3 browsers")

    # duplicate nickname rejected
    dctx = browser.new_context(); dpg = dctx.new_page()
    dpg.goto(f"{BASE}/room/{code}"); dpg.wait_for_selector("#jn"); dpg.fill("#jn", "rahul"); dpg.get_by_role("button", name="Join Game").click()
    dpg.wait_for_selector("text=already taken"); print("duplicate nickname rejected in UI"); dctx.close()

    # ready + start
    for _, _, pg in friends:
        pg.get_by_role("button", name="I'm ready!").click()
    host.wait_for_function("document.body.innerText.includes('3/3 ready')", timeout=8000)
    friends[0][2].screenshot(path=f"{SHOTS}/04_lobby_mobile.png")
    host.get_by_role("button", name="Start Game").click()
    for name, _, pg in friends:
        pg.wait_for_selector("section[aria-label='Your hand']", timeout=8000)
    host.wait_for_selector("section[aria-label='Your hand']", timeout=8000)
    print("game started on all browsers")

    pages = [("host", host)] + [(n, pg) for n, _, pg in friends]
    for n, pg in pages:
        cnt = pg.locator("section[aria-label='Your hand'] .ucard").count()
        assert cnt == 7, f"{n} sees {cnt} cards in hand"
    host.wait_for_timeout(600)
    host.screenshot(path=f"{SHOTS}/05_game_desktop.png")
    friends[0][2].screenshot(path=f"{SHOTS}/06_game_mobile.png")

    # privacy in the DOM: each page shows exactly 2 opponents with card counts, never faces
    for n, pg in pages:
        assert pg.locator("section[aria-label='Opponents'] > div").count() == 2, n

    # 4. play real turns across browsers
    done = {"play": 0, "draw": 0, "roulette": 0}
    t0 = time.time(); moves = 0
    while moves < 36 and time.time() - t0 < 120:
        acted = False
        for n, pg in pages:
            b = banner(pg)
            if "Your turn" in b or "Stack a" in b or "Pick a colour" in b or pg.get_by_text("Color Roulette!").count():
                try:
                    r = take_turn(pg, n); done[r] += 1; moves += 1; acted = True
                    pg.wait_for_timeout(350)
                except Exception as e:
                    print("  turn glitch", n, str(e)[:80])
                break
        if not acted: host.wait_for_timeout(300)
        # game over?
        if host.get_by_text("wins!").count() or host.get_by_text("YOU WIN!").count(): break
    print("moves:", done)
    host.wait_for_timeout(1500)

    # all browsers must agree on the shared table state
    def table(pg):
        return pg.evaluate("""() => {
          const cnts = [...document.querySelectorAll("section[aria-label='Opponents'] .rounded-full.text-center")].map(e=>e.innerText).sort();
          return {pile: document.body.innerText.match(/(\\d+) left/)?.[1] };
        }""")
    states = [table(pg) for _, pg in pages]
    print("draw-pile counts per browser:", [s["pile"] for s in states])
    assert len({s["pile"] for s in states}) == 1, "browsers disagree on draw pile size"
    host.screenshot(path=f"{SHOTS}/07_game_midway.png")
    friends[1][2].screenshot(path=f"{SHOTS}/08_game_mobile2.png")

    # 5. reconnection: close friend's page, reopen same context (same localStorage) → same seat & hand
    name, ctx, pg = friends[0]
    before = pg.locator("section[aria-label='Your hand'] .ucard").count()
    pg.close(); pg = ctx.new_page(); watch(pg, name + "-reopened")
    pg.goto(f"{BASE}/room/{code}"); pg.locator("section[aria-label='Your hand']").or_(pg.get_by_text("wins!")).first.wait_for(timeout=10000)
    after = pg.locator("section[aria-label='Your hand'] .ucard").count()
    print(f"reconnect: hand before={before} after={after}")
    assert before == after
    friends[0] = (name, ctx, pg)

    # 6. host: finish the game by having others leave → win screen → play again
    for n, ctx, pg in friends:
        pg.locator("button[aria-label=Menu]").click(); pg.get_by_role("button", name="Leave game").click()
        pg.get_by_role("button", name="Leave", exact=True).click()
        pg.wait_for_url(re.compile(r"/$"), timeout=8000)
    host.wait_for_selector("text=YOU WIN!", timeout=10000)
    host.screenshot(path=f"{SHOTS}/09_win.png")
    print("last player standing → win screen shown")
    host.get_by_role("button", name="Back to lobby").click()
    host.wait_for_selector("text=Room code", timeout=8000)
    host.wait_for_function("document.body.innerText.includes('1 win')", timeout=8000)
    print("back in lobby; stats show the win")
    host.screenshot(path=f"{SHOTS}/10_lobby_stats.png")
    browser.close()

print("JS errors:", errors if errors else "none")
sys.exit(1 if errors else 0)
