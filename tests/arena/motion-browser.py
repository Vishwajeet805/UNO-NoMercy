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
        if any(os.environ.get(flag)=='1' for flag in ('MOTION_ONLY','HAND_ONLY','ACTIONS_ONLY','FINALE_ONLY')): cases=[]
        for w,h,name in cases:
            view=fixtures[name]
            ctx,page=open_scene(view,w,h)
            expect(page.locator('.opponent-seat')).to_have_count(len(view['players'])-1)
            expect(page.locator('.arena-hand .ucard')).to_have_count(len(view['game']['me']['hand']))
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), (w,h,name,'horizontal overflow')
            assert page.locator('.opponents-ring .ucard:not(.back)').count()==0
            assert page.evaluate("async()=>{const el=document.querySelector('.prism-environment'),src=getComputedStyle(el).backgroundImage.match(/url\\([\"']?(.*?)[\"']?\\)/)?.[1]; const i=new Image();i.src=src;await i.decode();return i.naturalWidth>0}"), 'artwork failed to load'
            if name=='dense':
                expect(page.locator('.arena-hand-cards')).to_have_attribute('data-layers','2')
                scroll=page.locator('.arena-hand-scroll')
                if scroll.evaluate('e=>e.scrollWidth>e.clientWidth+3'):
                    expect(page.get_by_role('button',name='Scroll hand right')).to_be_enabled()
                    page.get_by_role('button',name='Scroll hand right').click()
                    assert scroll.evaluate('e=>e.scrollLeft>0')
            if name in ('roulette','result'):expect(page.get_by_role('dialog')).to_be_visible()
            else:
                page.get_by_role('button',name='Menu',exact=True).click()
                expect(page.get_by_role('dialog',name='Menu')).to_be_visible()
                page.keyboard.press('Escape')
                expect(page.get_by_role('dialog',name='Menu')).to_have_count(0)
            page.screenshot(path=str(OUT/f'{w}x{h}-{name}.png'),full_page=True,animations='disabled')
            ctx.close()
            print('PASS',w,h,name,flush=True)
        # Exact hand-count geometry, pointer access and dynamic row transitions.
        if all(os.environ.get(x)!='1' for x in ('MOTION_ONLY','ACTIONS_ONLY','FINALE_ONLY')):
            hands=json.loads(subprocess.check_output(['node','--import','tsx','tests/arena/visual-fixture.tsx','--hands-json'],cwd=ROOT,text=True))
            hand_cases=[(w,h,n) for w,h in VIEWS for n in (18,19,34)]
            hand_cases.extend((1440,900,n) for n in (1,7,10,17,24,36,37,39))
            for w,h,n in hand_cases:
                ctx,page=open_scene(hands[str(n)],w,h)
                track=page.locator('.arena-hand-cards')
                expect(track).to_have_attribute('data-layers',str((n+17)//18))
                expect(track.locator('.prism-hand-slot[data-layer="0"]')).to_have_count(min(18,n))
                expect(track.locator('.ucard')).to_have_count(n)
                for layer in range(1,(n+17)//18):
                    expect(track.locator(f'.prism-hand-slot[data-layer="{layer}"]')).to_have_count(min(18,n-layer*18))
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,n,'page overflow')
                if n==18 and w>=1364:
                    assert page.locator('.arena-hand-scroll').evaluate('e=>e.scrollWidth<=e.clientWidth+3'),(w,h,'18 cards should fit on a wide desktop')
                # Every card has a visible corner and can be hit when brought
                # into the scroll window, including the partly covered rear row.
                probes=page.evaluate("""() => {
                    const scroller=document.querySelector('.arena-hand-scroll');
                    const result=[];
                    for (const slot of document.querySelectorAll('.prism-hand-slot')) {
                        const card=slot.querySelector('.ucard'),corner=card.querySelector('.cn.tl');
                        slot.scrollIntoView({block:'nearest',inline:'center',behavior:'instant'});
                        const rect=card.getBoundingClientRect(), clip=scroller.getBoundingClientRect();
                        const c=corner.getBoundingClientRect();
                        const hit=(x,y)=>card.contains(document.elementFromPoint(x,y));
                        let visible=0;
                        for(let y=Math.max(rect.top+4,clip.top+2,1);y<Math.min(rect.bottom-4,clip.bottom-2,innerHeight-1);y+=6)
                            for(let x=Math.max(rect.left+4,clip.left+2,1);x<Math.min(rect.right-4,clip.right-2,innerWidth-1);x+=6)
                                if(hit(x,y))visible++;
                        result.push({id:slot.dataset.cardId,layer:slot.dataset.layer,
                            corner:hit((c.left+c.right)/2,(c.top+c.bottom)/2),visible});
                    }
                    scroller.scrollLeft=0;
                    window.scrollTo(0,0);
                    return result;
                }""")
                assert all(x['corner'] and x['visible']>=12 for x in probes),(w,h,n,[x for x in probes if not x['corner'] or x['visible']<12])
                if n in (18,19,34,39):
                    page.screenshot(path=str(OUT/f'{w}x{h}-hand-{n}.png'),full_page=True,animations='disabled')
                ctx.close()
                print('PASS layered hand',w,h,n,flush=True)

            for reduced in ('no-preference','reduce'):
                ctx,page=open_scene(hands['18'],1440,900,reduced)
                track=page.locator('.arena-hand-cards')
                page.evaluate("""() => {const slot=document.querySelector('.prism-hand-slot');window.keptSlot=slot;window.keptId=slot.dataset.cardId;window.handMoves=0;
                    new MutationObserver(records=>{for(const m of records)if(m.target.matches('.prism-hand-slot')&&m.target.style.transform.includes('translate'))window.handMoves++})
                      .observe(slot.parentNode,{subtree:true,attributes:true,attributeFilter:['style']});}""")
                for n in (19,34,18):
                    page.evaluate('(v)=>window.arenaUpdate(v)',hands[str(n)])
                    expect(track).to_have_attribute('data-layers',str((n+17)//18))
                    expect(track.locator('.ucard')).to_have_count(n)
                    assert page.evaluate("window.keptSlot===document.querySelector('[data-card-id='+JSON.stringify(window.keptId)+']')")
                    page.wait_for_timeout(350)
                moved=page.evaluate('window.handMoves')
                assert (moved>0 if reduced=='no-preference' else moved==0),(reduced,moved)
                ctx.close()
            # Keyboard and genuine pointer clicks on the two layers. The
            # fixture keeps the real engine's computed playable card IDs.
            ctx,page=open_scene(hands['34'],1440,900)
            for layer in (0,1):
                candidates=page.locator(f'.prism-hand-slot[data-layer="{layer}"] .ucard.playable')
                assert candidates.count()>0,('no playable in test layer',layer)
                card=candidates.first
                slot=card.locator('..')
                card_id=int(slot.get_attribute('data-card-id'))
                if layer==0:
                    card.focus()
                    page.keyboard.press('Enter')
                else:
                    # Click the exposed top-left corner rather than a hidden
                    # center under another card in the foreground.
                    card.locator('.cn.tl').click()
                if page.locator('dialog[open]').count():
                    page.locator('dialog[open] button').filter(has_text='blue').first.click()
                page.wait_for_function('(id)=>window.arenaActions.some(a=>a.type==="play"&&a.cardId===id)',arg=card_id)
            ctx.close()
            print(f'PASS {len(hand_cases)} exact hand layouts, GSAP reflow, reduced motion, keyboard and pointer actions',flush=True)
        # Special actions use genuine engine-generated state transitions, not
        # synthesized card identities. Observe intermediate DOM mutations so the
        # assertion still works on slow machines after a short timeline ends.
        if all(os.environ.get(x)!='1' for x in ('MOTION_ONLY','HAND_ONLY','FINALE_ONLY')):
            actions=json.loads(subprocess.check_output(['node','--import','tsx','tests/arena/visual-fixture.tsx','--actions-json'],cwd=ROOT,text=True))
            def observe_actions(page):
                page.evaluate("""() => {
                    const stats=window.actionStats={starts:0,kinds:[],bundles:0,faces:0,changed:0,clickThrough:true,stackOverlap:false};
                    const overlays=new WeakSet(),transforms=new WeakMap();
                    const inspect = el => {
                        if(!(el instanceof HTMLElement))return;
                        const overlay=el.closest('.prism-action-motion');
                        if(!overlay)return;
                        if(!overlays.has(overlay)){
                            overlays.add(overlay);stats.starts++;stats.kinds.push(overlay.dataset.motionKind);
                            stats.bundles=Math.max(stats.bundles,overlay.querySelectorAll('.prism-action-bundle').length);
                            stats.faces+=overlay.querySelectorAll('.ucard:not(.back)').length;
                            if(overlay.isConnected)stats.clickThrough&&=getComputedStyle(overlay).pointerEvents==='none'&&overlay.getAttribute('aria-hidden')==='true';
                        }
                        if(el.matches('.prism-action-bundle,.prism-stack-delta,.prism-stack-ring')){
                            const old=transforms.get(el),now=el.style.transform;
                            if(old!==undefined&&old!==now&&now.includes('translate'))stats.changed++;
                            transforms.set(el,now);
                            if(el.matches('.prism-stack-delta')&&el.isConnected&&Number(getComputedStyle(el).opacity)>.25){
                                const badge=document.querySelector('.arena-penalty');
                                if(badge){
                                    const a=el.getBoundingClientRect(),b=badge.getBoundingClientRect();
                                    if(a.right>b.left&&a.left<b.right&&a.bottom>b.top&&a.top<b.bottom)stats.stackOverlap=true;
                                }
                            }
                        }
                    };
                    new MutationObserver(records=>{
                        for(const m of records){
                            if(m.type==='attributes')inspect(m.target);
                            for(const node of m.addedNodes){
                                inspect(node);
                                if(node instanceof HTMLElement)node.querySelectorAll('.prism-action-motion,.prism-action-bundle,.prism-stack-delta,.prism-stack-ring').forEach(inspect);
                            }
                        }
                    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['style']});
                }""")
            action_cases=0
            for name,pair in actions.items():
                after=pair['after']
                motion=next(e['motion'] for e in reversed(after['game']['events']) if e.get('motion'))
                kind=motion['kind']
                expected=len(motion['transfers']) if 'transfers' in motion else min(5,motion['count']) if kind=='penalty-draw' else 0
                for w,h in ((1440,900),(390,844),(844,390)):
                    ctx,page=open_scene(pair['before'],w,h,'no-preference')
                    observe_actions(page)
                    page.evaluate('(v)=>window.arenaUpdate(v)',after)
                    page.wait_for_function('window.actionStats.starts===1 && window.actionStats.changed>0')
                    stats=page.evaluate('window.actionStats')
                    assert stats['kinds']==[kind] and stats['bundles']==expected,(name,w,h,stats)
                    assert stats['faces']==0 and stats['clickThrough'] and not stats['stackOverlap'],(name,w,h,stats)
                    expect(page.locator('.arena-hand .ucard')).to_have_count(len(after['game']['me']['hand']))
                    if kind=='stack':
                        expect(page.locator('.arena-penalty')).to_have_attribute('aria-label',f"Penalty {motion['total']}")
                    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
                    # The overlay is temporary and may finish before a screenshot
                    # on slow browsers; the observer records every actual frame.
                    if page.locator('.prism-action-motion').count():
                        page.screenshot(path=str(OUT/f'{w}x{h}-action-{name}.png'),full_page=True)
                    expect(page.locator('.prism-action-motion')).to_have_count(0,timeout=2500)
                    assert not page.evaluate('window.actionStats.stackOverlap'),(name,w,h,'increment overlapped authoritative total')
                    page.evaluate('(v)=>window.arenaUpdate(v)',after)
                    page.wait_for_timeout(100)
                    assert page.evaluate('window.actionStats.starts')==1
                    ctx.close()
                    action_cases+=1
                    print('PASS action',name,w,h,flush=True)
                ctx,page=open_scene(pair['before'],390,844,'reduce')
                observe_actions(page)
                page.evaluate('(v)=>window.arenaUpdate(v)',after)
                page.wait_for_timeout(150)
                assert page.evaluate('window.actionStats.starts')==0
                expect(page.locator('.arena-hand .ucard')).to_have_count(len(after['game']['me']['hand']))
                ctx.close()
            # Legacy saves and truncated event histories skip the added effects.
            pair=actions['swap-table']
            for mode in ('legacy','gap','initial'):
                after=copy.deepcopy(pair['after'])
                before=pair['before']
                if mode=='legacy':
                    for e in after['game']['events']:e.pop('motion',None)
                elif mode=='gap':
                    last=after['game']['events'][-1]
                    last['n']+=100
                    after['game']['events']=[last]
                ctx,page=open_scene(after if mode=='initial' else before,1440,900,'no-preference')
                observe_actions(page)
                if mode!='initial':page.evaluate('(v)=>window.arenaUpdate(v)',after)
                page.wait_for_timeout(180)
                assert page.evaluate('window.actionStats.starts')==0,mode
                expect(page.locator('.prism-action-motion')).to_have_count(0)
                ctx.close()
            print(f'PASS {action_cases} real action transitions + 6 reduced-motion, legacy, gap and initial-snapshot checks',flush=True)
        # Finale: every viewport, authoritative scores, host/guest actions,
        # focus containment, leave confirmation and no stale animation replay.
        if all(os.environ.get(x)!='1' for x in ('MOTION_ONLY','HAND_ONLY','ACTIONS_ONLY')):
            finales=json.loads(subprocess.check_output(['node','--import','tsx','tests/arena/visual-fixture.tsx','--finales-json'],cwd=ROOT,text=True))
            def observe_finale(page):
                page.evaluate("""() => {
                  const stats=window.finaleStats={emblem:0,turn:0};
                  new MutationObserver(records=>{
                    for(const m of records){
                      if(!(m.target instanceof HTMLElement)||!m.target.style.transform)continue;
                      if(m.target.matches('.prism-finale-emblem'))stats.emblem++;
                      if(m.target.matches('.prism-turn-dot'))stats.turn++;
                    }
                  }).observe(document.body,{subtree:true,attributes:true,attributeFilter:['style']});
                }""")
            for w,h in VIEWS:
                pair=finales['match-win']
                ctx,page=open_scene(pair['before'],w,h,'no-preference')
                observe_finale(page)
                page.evaluate('(v)=>window.arenaUpdate(v)',pair['after'])
                dialog=page.get_by_role('dialog',name='Match victory!')
                expect(dialog).to_be_visible()
                g=pair['after']['game']
                expect(dialog.locator('.prism-finale-points strong')).to_have_text('+'+str(g['roundPoints']))
                expect(dialog.locator('.prism-finale-row')).to_have_count(len(g['players']))
                expect(dialog.get_by_role('meter')).to_have_attribute('aria-valuenow',str(g['settings']['scoreTarget']))
                page.wait_for_function('window.finaleStats.emblem>0')
                page.wait_for_timeout(1000)
                assert dialog.evaluate('e=>e.scrollWidth<=e.clientWidth+1'),(w,h,'dialog overflow')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),(w,h,'page overflow')
                expect(dialog.get_by_role('button',name='Play again')).to_be_enabled()
                page.screenshot(path=str(OUT/f'{w}x{h}-match-finale.png'),full_page=True,animations='disabled')
                # An identical snapshot cannot trigger a second victory animation.
                count=page.evaluate('window.finaleStats.emblem')
                page.evaluate('(v)=>window.arenaUpdate(v)',pair['after'])
                page.wait_for_timeout(150)
                assert page.evaluate('window.finaleStats.emblem')==count
                # Every Tab stays inside the native modal, even on compact screens.
                for _ in range(6):
                    page.keyboard.press('Tab')
                    assert page.evaluate('document.activeElement.closest("dialog[open]")!==null')
                dialog.get_by_role('button',name='Leave room').click()
                leave=page.get_by_role('dialog',name='Leave the game?')
                expect(leave).to_be_visible()
                leave.get_by_role('button',name='Cancel').click()
                expect(dialog).to_be_visible()
                dialog.get_by_role('button',name='Play again').click()
                page.wait_for_function('window.arenaActions.some(a=>a.type==="rematch")')
                page.evaluate('(v)=>window.arenaUpdate(v,"rematch")',pair['after'])
                expect(dialog.get_by_role('button',name='Starting…')).to_be_disabled()
                ctx.close()
                print('PASS finale responsive + modal + host',w,h,flush=True)
            for name in ('host-win','guest-win','host-loss','knockout','next-round'):
                after=finales[name]['after']
                ctx,page=open_scene(after,390,844,'reduce')
                root=page.locator('.prism-finale')
                expect(root).to_be_visible()
                expect(root.locator('.prism-finale-row[data-winner=true]')).to_have_count(1)
                expect(root.locator('.prism-finale-row')).to_have_count(len(after['game']['players']))
                assert root.locator('.prism-finale-spark').count()==0
                if name in ('guest-win','knockout'):
                    expect(root.get_by_role('status')).to_contain_text('Waiting for the host')
                    expect(root.get_by_role('button',name='Play again')).to_have_count(0)
                if name=='knockout':
                    expect(root).to_have_attribute('data-outcome','knocked-out')
                if name=='next-round':
                    expect(root.get_by_role('button',name='Next round (2)')).to_be_enabled()
                    expect(root.get_by_role('meter')).to_be_visible()
                if after['me']['isHost']:
                    root.get_by_role('button',name='Back to lobby').click()
                    page.wait_for_function('window.arenaActions.some(a=>a.type==="backToLobby")')
                ctx.close()
                print('PASS finale role + scoring',name,flush=True)
            for mode in ('normal','reduce','initial','gap'):
                pair=copy.deepcopy(finales['host-win'])
                if mode=='gap':
                    last=pair['after']['game']['events'][-1]
                    last['n']+=100
                    pair['after']['game']['events']=[last]
                ctx,page=open_scene(pair['after'] if mode=='initial' else pair['before'],390,844,'reduce' if mode=='reduce' else 'no-preference')
                observe_finale(page)
                if mode!='initial':page.evaluate('(v)=>window.arenaUpdate(v)',pair['after'])
                expect(page.locator('.prism-finale')).to_be_visible()
                if mode=='normal':page.wait_for_function('window.finaleStats.emblem>0')
                else:
                    page.wait_for_timeout(250)
                    assert page.evaluate('window.finaleStats.emblem')==0,mode
                ctx.close()
            for mode in ('normal','reduce','gap'):
                pair=copy.deepcopy(finales['turn-mine'])
                if mode=='gap':
                    last=pair['after']['game']['events'][-1]
                    last['n']+=100
                    pair['after']['game']['events']=[last]
                ctx,page=open_scene(pair['before'],390,844,'reduce' if mode=='reduce' else 'no-preference')
                observe_finale(page)
                page.evaluate('(v)=>window.arenaUpdate(v)',pair['after'])
                expect(page.locator('.game-arena-prism')).to_have_attribute('data-turn','mine')
                if mode=='normal':page.wait_for_function('window.finaleStats.turn>0')
                else:
                    page.wait_for_timeout(250)
                    assert page.evaluate('window.finaleStats.turn')==0,mode
                ctx.close()
            # Round completion while a leave confirmation is already open.
            pair=finales['host-win']
            ctx,page=open_scene(pair['before'],390,844,'reduce')
            page.get_by_role('button',name='Menu',exact=True).click()
            page.get_by_role('button',name='Leave game').click()
            expect(page.get_by_role('dialog',name='Leave the game?')).to_be_visible()
            page.evaluate('(v)=>window.arenaUpdate(v)',pair['after'])
            leave=page.get_by_role('dialog',name='Leave the game?')
            expect(leave.get_by_text('You’ll leave this room and return to the home screen.')).to_be_visible()
            leave.get_by_role('button',name='Cancel').click()
            expect(page.get_by_role('dialog',name='You win!')).to_be_visible()
            ctx.close()
            print('PASS 21 finale/turn cases incl. reduced motion, gap, initial and duplicate',flush=True)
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
