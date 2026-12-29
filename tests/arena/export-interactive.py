"""Standalone offline feature review, actual arena and real engine snapshots.
Usage: python tests/arena/export-interactive.py OUTPUT.html [finale|actions|navigator|cinematic] (after npm run build)
"""
import base64, json, mimetypes, re, subprocess, sys, tempfile
from pathlib import Path
repo=Path(__file__).resolve().parents[2]
out=Path(sys.argv[1]).resolve()
feature=sys.argv[2] if len(sys.argv)>2 else 'finale'
assert feature in ('finale','actions','navigator','cinematic'),feature
css="\n".join(p.read_text() for p in sorted((repo/'.next/static/chunks').glob('*.css')) if 'game-arena-prism' in p.read_text())
assert css, 'Build the project before exporting'
def embed(m):
    asset=repo/'public'/m.group(1).lstrip('/')
    assert asset.is_file(), str(asset)
    mime=mimetypes.guess_type(asset.name)[0] or 'application/octet-stream'
    return 'url(data:'+mime+';base64,'+base64.b64encode(asset.read_bytes()).decode()+')'
css=re.sub(r'url\(["\']?(/(?:arena|materials)/[^)"\']+)["\']?\)',embed,css)
assert '/arena/prism-rift.webp' not in css and '/arena/prism-rift-mobile.webp' not in css
def fixture(arg):
    return json.loads(subprocess.check_output(['node','--import','tsx','tests/arena/visual-fixture.tsx',arg],cwd=repo,text=True))
if feature=='actions':
    actions=fixture('--actions-json')
    hands=fixture('--hands-json')
    scenes={}
    details={
     'swap-duel':('7 • Hand swap (2 players)','Two face-down bundles cross between the active player and their opponent.'),
     'swap-table':('7 • Hand swap (6 players)','The selected opponent and the player exchange hands; the other four seats remain unchanged.'),
     'rotate-clockwise':('0 • Clockwise hand rotation','Each active hand moves to the next clockwise seat.'),
     'rotate-counterclockwise':('0 • Counter-clockwise rotation','Each active hand moves counter-clockwise, skipping the eliminated seat.'),
     'stack':('Stack • +2 → +6','A +4 card adds to the existing +2 penalty; the increment and true total stay separate.'),
     'penalty-draw':('Penalty • Draw 6 cards','A staggered stream of face-down cards flies to the receiving player; their actual count updates to 13.'),
    }
    for key,(label,description) in details.items():
        scenes[key]={'group':'Action animations','label':label,'description':description,**actions[key]}
    for a,b in [(7,18),(18,19),(19,34),(34,18),(36,39)]:
        key=f'hand-{a}-{b}'
        scenes[key]={'group':'Layered hand','label':f'Fan • {a} → {b} cards','description':f'Watch the responsive fan reflow from {a} to {b} cards. Each fan holds up to 18 cards; extra cards occupy a raised layer.','before':hands[str(a)],'after':hands[str(b)]}
    title='Action motion preview'
    initial_scene='swap-table'
elif feature=='cinematic':
    fixtures=fixture('--cinematics-json')
    descriptions={
      'draw2':('Draw +2','One compact floor shockwave.'),
      'draw4':('Draw +4','A stronger impact with warm energy streaks.'),
      'reverse4':('Wild Reverse +4','Four colour sectors, selected colour seal and existing direction reversal.'),
      'wild6':('Wild +6','Two expanding waves plus the selected colour seal.'),
      'wild10':('Wild +10','Three layered waves, 14 streaks and the wild colour transition.'),
      'direct-draw':('Immediate +4','Stacking disabled: confirmed play and penalty draw in one action.'),
      'roulette-open':('Roulette opens','Four colour sectors spin into view on confirmed roulette play.'),
      'roulette-resolve':('Roulette resolves','The confirmed chosen colour locks in.'),
      'mercy-warning':('Opponent danger','Penalty draw puts an opponent four cards from knockout.'),
      'mercy-critical':('Your danger','Penalty draw puts your hand two cards from knockout.'),
    }
    scenes={key:{'group':'Mercy danger' if key.startswith('mercy') else 'Cinematic effects','label':label,
        'description':description,**fixtures[key]} for key,(label,description) in descriptions.items()}
    title='Cinematic effects'
    initial_scene='wild10'
elif feature=='navigator':
    hands=fixture('--hands-json')
    scenes={}
    for a,b in [(18,19),(19,34),(34,39),(39,18)]:
        key=f'nav-{a}-{b}'
        scenes[key]={'group':'Playable card navigator','label':f'{a} → {b} cards',
            'description':'Press Find playable in the arena to cycle through legal cards. Arrow keys, Home and End navigate; only Enter, Space or tapping a card attempts a move. Replay demonstrates a hand-size change.',
            'before':hands[str(a)],'after':hands[str(b)]}
    title='Playable card navigator'
    initial_scene='nav-19-34'
else:
    fixtures=fixture('--finales-json')
    details={
        'host-win':('Round finale','Host victory','Replay the final confirmed move to show the winner, real earned points and host controls.'),
        'guest-win':('Round finale','Guest victory','A guest wins. The trophy and points are shown, with the host waiting state.'),
        'host-loss':('Round finale','Host defeated','A host sees another player win and can start a rematch or return to the lobby.'),
        'knockout':('Round finale','Guest knocked out','A knocked-out guest sees the winner, actual standings and waiting state.'),
        'match-win':('Round finale','Match victory · target reached','The winning total crosses the target. Score meter saturates, exact score remains visible.'),
        'next-round':('Round finale','Score match · next round','The score target has not been reached, so the host can start the next round.'),
        'turn-mine':('Turn feedback','Your turn begins','The confirmed seat and turn indicator pulse once when your turn begins.'),
        'turn-other':('Turn feedback','Opponent turn begins','The confirmed opponent portrait and turn indicator acknowledge the hand-off.'),
    }
    scenes={key:{'group':group,'label':label,'description':description,**fixtures[key]} for key,(group,label,description) in details.items()}
    title='Round finale & turn feedback'
    initial_scene='host-win'
with tempfile.TemporaryDirectory() as tmp:
    bundle=Path(tmp)/'review.js'
    subprocess.run(['node','-e',"""require('esbuild').buildSync({entryPoints:['tests/arena/motion-fixture.tsx'],bundle:true,format:'iife',platform:'browser',outfile:process.argv[1],jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},minify:true})""",str(bundle)],cwd=repo,check=True)
    js=bundle.read_text()
payload=json.dumps({'css':css,'js':js,'scenes':scenes,'initial':initial_scene},ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
# Outer review chrome intentionally stays distinct from the arena itself.
template=r'''<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark">
<title>Prism Rift · __TITLE__</title>
<style>
:root{color-scheme:dark;--ink:#100b1d;--surface:#211731;--line:#4b3a60;--text:#f8f2ff;--muted:#c3b6d1;--accent:#ffe09a}
*{box-sizing:border-box}body{margin:0;background:var(--ink);color:var(--text);font:14px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
.review-head{background:#1a1228;border-bottom:1px solid var(--line);padding:12px clamp(12px,2.4vw,32px);position:relative;z-index:2}
.headline{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}
h1{font-size:19px;line-height:1.2;margin:0;font-weight:800;letter-spacing:-.02em}.offline{display:inline-flex;align-items:center;gap:6px;color:#b6efd2;font-size:12px;font-weight:650}.offline svg{width:15px;height:15px}
.controls{display:flex;align-items:end;gap:8px 12px;flex-wrap:wrap}label{display:grid;gap:3px;color:var(--muted);font-size:11px;font-weight:700;letter-spacing:.035em}
select,button{font:inherit;min-height:40px;border:1px solid #71608f;border-radius:7px;color:var(--text);background:#2d203f;padding:8px 11px;cursor:pointer}
select{min-width:190px;max-width:100%;font-size:13px}#viewport{min-width:130px}button{display:inline-flex;align-items:center;justify-content:center;gap:7px;font-weight:750;white-space:nowrap;font-size:13px}
button svg{width:17px;height:17px;flex:none}button.primary{border-color:#ffe4a0;background:var(--accent);color:#211527;box-shadow:0 2px 0 #8d6638}button:hover:not(:disabled),select:hover{border-color:#f8dfab}button:disabled{opacity:.48;cursor:default}
button:focus-visible,select:focus-visible{outline:3px solid #8edaff;outline-offset:2px}button[aria-pressed="true"]{border-color:#ffdfa0;color:#ffdfa0}
.actions{display:flex;gap:7px;flex-wrap:wrap}#playback-status{color:#e4d6f8;font-size:12px;font-weight:650;min-width:104px;align-self:center}
.meta{display:flex;align-items:baseline;justify-content:space-between;gap:6px 18px;flex-wrap:wrap;margin-top:9px}
#description{margin:0;font-size:13px;color:#e8def6}.note{color:#ae9dbe;font-size:12px;margin:0}
.stage{min-height:400px;padding:0;display:flex;align-items:start;justify-content:center;overflow:auto;background:#0d0918}
iframe{display:block;border:0;width:100%;height:calc(100dvh - var(--header-height,145px));min-height:470px;background:#150a2c;box-shadow:0 10px 40px #0009}
iframe[data-size="mobile"]{width:min(390px,100%);height:844px;min-height:844px}
iframe[data-size="tablet"]{width:min(768px,100%);height:1024px;min-height:1024px}
iframe[data-size="landscape"]{width:min(844px,100%);height:390px;min-height:390px}
@media(max-width:620px){.review-head{padding:10px}.headline{gap:5px;margin-bottom:8px}h1{font-size:17px}.controls{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:7px}select{min-width:0;width:100%}#viewport{min-width:0}.controls label:first-child{grid-column:1/-1}.actions{grid-column:1/-1;gap:6px}.actions button{flex:1;min-height:42px}#playback-status{grid-column:1/-1;min-height:18px}.meta{margin-top:5px;gap:4px}iframe{min-height:540px}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style></head>
<body>
<header class="review-head">
  <div class="headline"><h1>Prism Rift — __TITLE__</h1><span class="offline"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>Offline · actual arena</span></div>
  <div class="controls">
    <label for="scene">SCENARIO<select id="scene" aria-label="Scenario"></select></label>
    <label for="viewport">VIEWPORT<select id="viewport"><option value="desktop">Desktop · adaptive</option><option value="mobile">Phone · 390 × 844</option><option value="tablet">Tablet · 768 × 1024</option><option value="landscape">Landscape · 844 × 390</option></select></label>
    <div class="actions">
      <button id="replay" class="primary" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 1 2.6 6.4"/><path d="M3 5v7h7"/></svg>Play / replay</button>
      <button id="before" disabled aria-pressed="false">Before</button>
      <button id="after" disabled aria-pressed="false">After</button>
    </div>
    <span id="playback-status" role="status" aria-live="polite">Loading preview…</span>
  </div>
  <div class="meta"><p id="description"></p><p class="note">Fixture replay · Buttons capture test requests, not live moves.</p></div>
</header>
<main class="stage"><iframe id="arena" title="Interactive Prism Rift arena preview" sandbox="allow-scripts" data-size="desktop"></iframe></main>
<script id="review-payload" type="application/json">__PAYLOAD__</script>
<script>
const data=JSON.parse(document.getElementById('review-payload').textContent);
const scene=document.getElementById('scene'),viewport=document.getElementById('viewport'),frame=document.getElementById('arena'),status=document.getElementById('playback-status'),description=document.getElementById('description');
const controls=['replay','before','after'].map(id=>document.getElementById(id));
for(const group of new Set(Object.values(data.scenes).map(s=>s.group))){
 const section=document.createElement('optgroup');section.label=group;
 for(const [key,value] of Object.entries(data.scenes))if(value.group===group){const option=document.createElement('option');option.value=key;option.textContent=value.label;section.append(option);}
 scene.append(section);
}
scene.value=data.initial;
let ready=false,requestId=0;
function syncHeader(){document.documentElement.style.setProperty('--header-height',document.querySelector('.review-head').offsetHeight+'px');}
new ResizeObserver(syncHeader).observe(document.querySelector('.review-head'));
function send(mode){
 if(!ready)return;
 const current=data.scenes[scene.value];
 description.textContent=current.description;
 controls[1].setAttribute('aria-pressed',String(mode==='before'));
 controls[2].setAttribute('aria-pressed',String(mode==='after'));
 status.textContent=mode==='replay'?'Replaying…':mode==='before'?'Before action':'After action';
 frame.contentWindow.postMessage({type:'prism-review',id:++requestId,mode,pair:{before:current.before,after:current.after}},'*');
}
controls[0].onclick=()=>send('replay');controls[1].onclick=()=>send('before');controls[2].onclick=()=>send('after');
scene.onchange=()=>send('before');
viewport.onchange=()=>{frame.dataset.size=viewport.value;syncHeader();};
window.addEventListener('message',event=>{
 if(event.source!==frame.contentWindow||!event.data||event.data.type!=='prism-review-status')return;
 if(event.data.state==='action'){status.textContent='Test request: '+event.data.action;return;}
 if(event.data.state==='ready'){
   ready=true;controls.forEach(button=>button.disabled=false);send('before');
 } else if(event.data.id===requestId&&event.data.state==='done'){
   status.textContent='Complete · replay anytime';controls[2].setAttribute('aria-pressed','true');
 }
});
description.textContent=data.scenes[scene.value].description;
const initial=JSON.stringify(data.scenes[scene.value].before).replace(/</g,'\\u003c');
const controller=`
let generation=0,timers=[];
const capture=window.arenaActions.push.bind(window.arenaActions);
window.arenaActions.push=(...items)=>{for(const item of items)parent.postMessage({type:'prism-review-status',state:'action',action:String(item.type)},'*');return capture(...items);};
function clearReplay(){timers.forEach(clearTimeout);timers=[];}
function viewWithId(view,id){return {...view,gameId:id};}
function onReviewMessage(event){
 if(event.source!==parent||!event.data||event.data.type!=='prism-review')return;
 const {mode,id,pair}=event.data;clearReplay();
 const run=++generation,key='review-'+run;
 if(mode==='after'){window.arenaUpdate(viewWithId(pair.after,key));return;}
 window.arenaUpdate(viewWithId(pair.before,key));
 if(mode==='replay'){
   timers.push(setTimeout(()=>{
     if(generation!==run)return;
     window.arenaUpdate(viewWithId(pair.after,key));
     timers.push(setTimeout(()=>parent.postMessage({type:'prism-review-status',state:'done',id},'*'),1300));
   },320));
 }
}
window.addEventListener('message',onReviewMessage);
parent.postMessage({type:'prism-review-status',state:'ready'},'*');
`;
// The sandboxed iframe is completely local: neither the actual game server
// nor third-party analytics is reachable. All art, CSS and JS are inline.
const start='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; font-src data:; connect-src \'none\';"><style>'+data.css+'</style></head><body class="min-h-[100dvh] antialiased"><div id="root"></div>';
const close='<\/script>';
frame.srcdoc=start+'<script>window.arenaFixture='+initial+';'+close+'<script>'+data.js.replace(/<\/script/gi,'<\\/script')+close+'<script>'+controller+close+'</body></html>';
syncHeader();
</script>
</body></html>'''
out.parent.mkdir(parents=True,exist_ok=True)
out.write_text(template.replace('__TITLE__',title).replace('__PAYLOAD__',payload),encoding='utf-8')
print(f'{out} — {out.stat().st_size:,} bytes — {len(scenes)} scenarios')
