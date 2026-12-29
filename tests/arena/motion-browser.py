"""Offline Chromium regression for real React arena, production CSS and engine views.
No DB/production requests. Run after npm run build; CHROMIUM_PATH optional.
"""
import copy, json, mimetypes, os, subprocess, tempfile
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[2]
OUT=Path(os.environ.get('SHOTS','/tmp/uno-motion-shots'));OUT.mkdir(parents=True,exist_ok=True)
VIEWS=[(360,780),(390,844),(768,1024),(1024,768),(1364,674),(1440,900),(1920,1080),(844,390)]
fixtures=json.loads(subprocess.check_output(['node','--import','tsx','tests/arena/visual-fixture.tsx','--json'],cwd=ROOT,text=True))
css='\n'.join(p.read_text() for p in (ROOT/'.next/static/chunks').glob('*.css') if 'game-arena-prism' in p.read_text())
assert css, 'Run npm run build before browser QA'
with tempfile.TemporaryDirectory() as work:
    bundle=Path(work)/'fixture.js'
    subprocess.run(['node','-e',"""require('esbuild').buildSync({entryPoints:['tests/arena/motion-fixture.tsx'],bundle:true,format:'iife',platform:'browser',outfile:process.argv[1],jsx:'automatic',define:{'process.env.NODE_ENV':'\"production\"'},minify:true})""",str(bundle)],cwd=ROOT,check=True)
    js=bundle.read_text()
    with sync_playwright() as p:
        browser=p.chromium.launch(args=['--no-sandbox','--disable-gpu','--disable-dev-shm-usage','--no-zygote'],**({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}))
        errors=[]
        def open_scene(view,w,h,reduced='reduce'):
            context=browser.new_context(viewport={'width':w,'height':h},reduced_motion=reduced,device_scale_factor=1)
            page=context.new_page()
            page.on('pageerror',lambda e:errors.append(str(e)))
            def route(r):
                path=urlparse(r.request.url).path
                if path=='/':
                    seed=json.dumps(view).replace('</','<\\/')
                    html=f'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body class="min-h-[100dvh] antialiased"><div id="root"></div><script>window.arenaFixture={seed}</script><script src="/fixture.js"></script></body></html>'
                    r.fulfill(body=html,content_type='text/html')
                elif path=='/style.css':r.fulfill(body=css,content_type='text/css')
                elif path=='/fixture.js':r.fulfill(body=js,content_type='text/javascript')
                elif path.startswith(('/arena/','/materials/')) and (ROOT/'public'/path[1:]).is_file():
                    r.fulfill(path=str(ROOT/'public'/path[1:]),content_type=mimetypes.guess_type(path)[0] or 'application/octet-stream')
                else:r.abort()
            page.route('**/*',route)
            page.goto('http://arena.test/')
            expect(page.locator('.game-arena-prism')).to_be_visible()
            return context,page
        cases=[(w,h,name) for w,h in VIEWS for name in ('table','dense')]
        cases.extend((1440,900,name) for name in fixtures if name not in ('table','dense'))
        if os.environ.get('MOTION_ONLY') == '1': cases=[]
        for w,h,name in cases:
            view=fixtures[name]
            ctx,page=open_scene(view,w,h)
            expect(page.locator('.opponent-seat')).to_have_count(len(view['players'])-1)
            expect(page.locator('.arena-hand .ucard')).to_have_count(len(view['game']['me']['hand']))
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), (w,h,name,'horizontal overflow')
            assert page.locator('.opponents-ring .ucard:not(.back)').count()==0
            assert page.evaluate("async()=>{const el=document.querySelector('.prism-environment'),src=getComputedStyle(el).backgroundImage.match(/url\\([\"']?(.*?)[\"']?\\)/)?.[1]; const i=new Image();i.src=src;await i.decode();return i.naturalWidth>0}"), 'artwork failed to load'
            if name=='dense':
                expect(page.get_by_role('button',name='Scroll hand right')).to_be_enabled()
                page.get_by_role('button',name='Scroll hand right').click()
                assert page.locator('.arena-hand-scroll').evaluate('e=>e.scrollLeft>0')
            if name in ('roulette','result'):expect(page.get_by_role('dialog')).to_be_visible()
            else:
                page.get_by_role('button',name='Menu',exact=True).click()
                expect(page.get_by_role('dialog',name='Menu')).to_be_visible()
                page.keyboard.press('Escape')
                expect(page.get_by_role('dialog',name='Menu')).to_have_count(0)
            page.screenshot(path=str(OUT/f'{w}x{h}-{name}.png'),full_page=True,animations='disabled')
            ctx.close()
            print('PASS',w,h,name,flush=True)
        # Confirm real GSAP transform travel and no animation during reduced motion.
        target=copy.deepcopy(fixtures['duel'])
        assert any(e['type']=='play' for e in target['game']['events'])
        before=copy.deepcopy(target)
        before['game']['events']=before['game']['events'][:1]
        before['game']['turn']=0
        target['gameId']=before['gameId']='round-a'
        def observe_flights(page):
            # Observe in the browser before the update so a short GSAP timeline
            # cannot disappear between successive Playwright locator calls.
            page.evaluate("""() => {
                const selector = '.prism-card-flight';
                const seen = new WeakSet();
                const stats = window.flightStats = {starts:0, transforms:[], cssAnimated:false};
                const inspect = el => {
                    if (!(el instanceof HTMLElement) || !el.matches(selector)) return;
                    if (!seen.has(el)) { seen.add(el); stats.starts++; }
                    if (el.isConnected && getComputedStyle(el).animationName !== 'none')
                        stats.cssAnimated = true;
                    const value = el.style.transform;
                    if (value.includes('translate') && !stats.transforms.includes(value))
                        stats.transforms.push(value);
                };
                new MutationObserver(records => {
                    for (const record of records) {
                        if (record.type === 'attributes') inspect(record.target);
                        for (const node of record.addedNodes) {
                            inspect(node);
                            if (node instanceof HTMLElement) node.querySelectorAll(selector).forEach(inspect);
                        }
                    }
                }).observe(document.body, {subtree:true,childList:true,attributes:true,attributeFilter:['style']});
            }""")
        ctx,page=open_scene(before,1440,900,'no-preference')
        observe_flights(page)
        page.evaluate('(v)=>window.arenaUpdate(v)',target)
        flight=page.locator('.prism-card-flight')
        page.wait_for_function("window.flightStats.starts===1 && window.flightStats.transforms.length>=2")
        assert not page.evaluate("window.flightStats.cssAnimated")
        expect(flight).to_have_count(0,timeout=3500)
        # Duplicate snapshots must not restart animations, even if a new flight
        # were to complete before a subsequent inspection.
        page.evaluate('(v)=>window.arenaUpdate(v)',target)
        page.wait_for_timeout(150)
        assert page.evaluate("window.flightStats.starts") == 1
        expect(flight).to_have_count(0)
        # A same-number rematch has a new public game ID.
        before['gameId']=target['gameId']='round-b'
        page.evaluate('(v)=>window.arenaUpdate(v)',before)
        page.wait_for_timeout(100)
        page.evaluate('(v)=>window.arenaUpdate(v)',target)
        page.wait_for_function("window.flightStats.starts===2")
        expect(flight).to_have_count(0,timeout=3500)
        assert not page.evaluate("window.flightStats.cssAnimated")
        ctx.close()
        ctx,page=open_scene(before,390,844,'reduce')
        observe_flights(page)
        page.evaluate('(v)=>window.arenaUpdate(v)',target)
        page.wait_for_timeout(150)
        assert page.evaluate("window.flightStats.starts") == 0
        expect(page.locator('.prism-card-flight')).to_have_count(0)
        ctx.close()
        assert not errors,errors
        browser.close()
        print(f'PASS {len(cases)} responsive cases + GSAP flight, duplicate, rematch and reduced motion',flush=True)
