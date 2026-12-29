"""Exercise the standalone actual React navigator, no live room or backend.
Run after build/export: python tests/arena/navigator-browser.py <preview.html>
"""
import json, os, subprocess, sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

root=Path(__file__).resolve().parents[2]
file=Path(sys.argv[1]).resolve()
views=[(360,780),(390,844),(768,1024),(1024,768),(1364,674),(1440,900),(1920,1080),(844,390)]
errors=[];requests=[]
waiting=json.loads(subprocess.check_output(['node','--import','tsx','tests/arena/visual-fixture.tsx','--json'],cwd=root,text=True))['waiting']
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
    for w,h in views:
        ctx=browser.new_context(viewport={'width':w,'height':h},reduced_motion='reduce' if w==360 else 'no-preference')
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http://','https://')) else None)
        page.goto(file.as_uri())
        expect(page.locator('#replay')).to_be_enabled()
        frame=page.frame_locator('#arena')
        actual=next(f for f in page.frames if f!=page.main_frame)
        page.select_option('#scene','nav-34-39')
        page.locator('#after').click()
        expect(frame.locator('.arena-hand-cards')).to_have_attribute('data-layers','3')
        expect(frame.locator('.prism-hand-slot')).to_have_count(39)
        button=frame.get_by_role('button',name='Find playable card')
        expect(button).to_be_enabled()
        ids=actual.evaluate("Array.from(document.querySelectorAll('.prism-hand-slot:has(.ucard.playable)')).map(s=>Number(s.dataset.cardId))")
        assert len(ids)>1
        focused=lambda:actual.evaluate("Number(document.activeElement.closest('[data-card-id]')?.dataset.cardId)")
        for expected in ids[:3]:
            button.click()
            assert focused()==expected,(w,h,expected,focused())
        page.keyboard.press('End')
        assert focused()==ids[-1]
        page.keyboard.press('ArrowRight')
        assert focused()==ids[0]
        page.keyboard.press('ArrowLeft')
        assert focused()==ids[-1]
        assert actual.evaluate("window.arenaActions.length") == 0,'locator submitted an action'
        # Actual focused card, including rear layers, fits the hand's visible
        # horizontal viewport and is elevated over its neighboring slots.
        assert actual.evaluate("""() => {const e=document.activeElement, s=e.closest('.prism-hand-slot'), r=s.getBoundingClientRect(), c=document.querySelector('.arena-hand-scroll').getBoundingClientRect();return r.left>=c.left-2&&r.right<=c.right+2&&Number(getComputedStyle(s).zIndex)>=1000;}"""),(w,h)
        assert actual.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),(w,h,'overflow')
        if w==390 or w==1440:
            page.screenshot(path=f'/tmp/uno-navigator-{w}.png',full_page=True)
        if w==390:
            payload=page.evaluate("JSON.parse(document.getElementById('review-payload').textContent).scenes")
            v=payload['nav-34-39']['after']
            # Navigate to a legal non-wild card and explicitly press Enter.
            target=next(c['id'] for c in v['game']['me']['hand'] if c['id'] in ids and c['color'])
            page.keyboard.press('Home')
            for _ in range(ids.index(target)): page.keyboard.press('ArrowRight')
            assert focused()==target
            page.keyboard.press('Enter')
            actual.wait_for_function('id=>window.arenaActions.some(a=>a.type==="play"&&a.cardId===id)',arg=target)
            expect(page.locator('#playback-status')).to_have_text('Test request: play')
            actual.evaluate('(v)=>window.arenaUpdate(v,"play")',v)
            expect(button).to_be_disabled()
            actual.evaluate('(v)=>window.arenaUpdate(v)',waiting)
            expect(button).to_have_count(0)
            expect(frame.locator('.arena-hand .ucard.playable')).to_have_count(0)
            # Replay all available engine fixtures with exact after-card counts.
            for key,scene in payload.items():
                page.select_option('#scene',key)
                page.locator('#replay').click()
                expect(page.locator('#playback-status')).to_contain_text('Complete',timeout=6000)
                expect(frame.locator('.prism-hand-slot')).to_have_count(len(scene['after']['game']['me']['hand']))
        ctx.close()
        print('PASS navigator order, wrap, focus, no accidental play',w,h,flush=True)
    assert not errors,errors
    assert not requests,requests
    browser.close()
print('PASS 8 responsive navigator cases, explicit play only, pending/waiting, four offline replays; no network or JS errors')
