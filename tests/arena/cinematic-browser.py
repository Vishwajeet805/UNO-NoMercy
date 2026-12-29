"""Actual built arena, real engine snapshots, sandboxed offline HTML."""
import os,sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
path=Path(sys.argv[1]).resolve()
shots=Path(os.environ.get('SHOTS','/tmp/uno-cinematic-shots'));shots.mkdir(parents=True,exist_ok=True)
scenes={'draw2':('penalty',2,'red',1),'draw4':('penalty',4,'red',1),'reverse4':('wild-penalty',4,'blue',1),'wild6':('wild-penalty',6,'blue',2),'wild10':('wild-penalty',10,'blue',3),'direct-draw':('penalty',4,'red',1),'roulette-open':('roulette-open',0,'red',0),'roulette-resolve':('roulette-resolve',0,'green',0)}
views=[(360,780),(390,844),(768,1024),(1024,768),(1440,900),(1920,1080),(844,390)]
errors=[];requests=[]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage'])
    for w,h in views:
        ctx=browser.new_context(viewport={'width':w,'height':h})
        page=ctx.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url) if r.url.startswith(('http://','https://')) else None)
        page.goto(path.as_uri())
        expect(page.locator('#replay')).to_be_enabled()
        frame=page.frame_locator('#arena')
        actual=next(f for f in page.frames if f!=page.main_frame)
        effect=frame.locator('.prism-cinematic')
        expect(effect).to_have_count(0)
        actual.evaluate("""() => {
          window.cineLog=[];window.dangerLog=[];
          new MutationObserver(()=>{
            const e=document.querySelector('.prism-cinematic');
            if(e){const w=e.querySelector('.prism-cine-wave,.prism-cine-spectrum');
              if(w&&Number(getComputedStyle(w).opacity)>.025){const c=new DOMPoint(400,210),a=c.matrixTransform(w.getCTM()),b=c.matrixTransform(w.ownerSVGElement.getCTM());window.cineLog.push({kind:e.dataset.cinematicKind,color:e.dataset.cinematicColor,strength:Number(e.dataset.cinematicStrength),rings:e.querySelectorAll('.prism-cine-wave').length,pointer:getComputedStyle(e).pointerEvents,hidden:e.getAttribute('aria-hidden'),motion:!!(w.style.transform||w.getAttribute('transform')),centered:Math.hypot(a.x-b.x,a.y-b.y)<1});}}
            for(const a of document.querySelectorAll('.prism-mercy-aura'))if(Number(getComputedStyle(a).opacity)>.03)window.dangerLog.push(a.closest('[data-prism-player]').dataset.prismPlayer);
          }).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['style']});
        }""")
        for key in (list(scenes) if w==1440 else ['wild10']):
            kind,strength,color,rings=scenes[key]
            page.select_option('#scene',key)
            expect(effect).to_have_count(0)
            if key=='wild10' and w in (390,1440):page.screenshot(path=str(shots/f'{w}-before.png'))
            actual.evaluate("window.cineLog=[]")
            page.locator('#replay').click()
            actual.wait_for_function("()=>window.cineLog.some(e=>e.motion)",timeout=3500)
            entries=actual.evaluate("window.cineLog")
            assert any(e==dict(kind=kind,color=color,strength=strength,rings=rings,pointer='none',hidden='true',motion=True,centered=True) for e in entries),(key,entries[:4])
            assert actual.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,key)
            if key=='wild10' and w in (390,1440):page.screenshot(path=str(shots/f'{w}-impact.png'))
            expect(effect).to_have_count(0,timeout=3000)
            expect(page.locator('#playback-status')).to_contain_text('Complete',timeout=4000)
            after=page.evaluate("key=>JSON.parse(document.getElementById('review-payload').textContent).scenes[key].after",key)
            actual.evaluate("(v)=>{window.cineLog=[];window.arenaUpdate({...v,gameId:'review-'+generation})}",after)
            page.wait_for_timeout(150)
            assert actual.evaluate("window.cineLog.length===0")
            page.locator('#after').click()
            expect(effect).to_have_count(0)
        for key,player,risk in [('mercy-warning','p1','warning'),('mercy-critical','p1','critical')]:
            page.select_option('#scene',key)
            seat=frame.locator(f'[data-prism-player="{player}"]')
            actual.evaluate('window.dangerLog=[]')
            page.locator('#replay').click()
            expect(seat.locator(f'[data-mercy-risk="{risk}"]').or_(frame.locator(f'[data-prism-player="{player}"][data-mercy-risk="{risk}"]'))).to_have_count(1,timeout=3000)
            actual.wait_for_function("id=>window.dangerLog.includes(id)",arg=player,timeout=3000)
            expect(page.locator('#playback-status')).to_contain_text('Complete',timeout=4000)
            assert actual.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
            if w in (390,1440) and key=='mercy-critical':page.screenshot(path=str(shots/f'{w}-danger.png'))
        ctx.close()
        print('PASS cinematic replay, layout and danger',w,h,flush=True)
    ctx=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
    page=ctx.new_page();page.goto(path.as_uri());expect(page.locator('#replay')).to_be_enabled()
    frame=page.frame_locator('#arena')
    page.locator('#replay').click()
    expect(page.locator('#playback-status')).to_contain_text('Complete',timeout=4000)
    expect(frame.locator('.prism-cinematic')).to_have_count(0)
    page.select_option('#scene','mercy-critical');page.locator('#after').click()
    expect(frame.locator('[data-mercy-risk="critical"]')).to_have_count(1)
    expect(frame.locator('.prism-mercy-aura').first).to_be_hidden()
    ctx.close();browser.close()
assert not errors,errors
assert not requests,requests
print('PASS all 8 cinematic types, 7 responsive sizes, 2 danger levels, reduced motion, no network or JS errors',flush=True)
