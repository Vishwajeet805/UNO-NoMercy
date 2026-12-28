"""Generate a standalone HTML visual review from actual built CSS and SSR fixtures.
This is a static reviewer, not a deployed page, API mock or playable game.
Run after npm run build: python tests/arena/export-preview.py /tmp/prism-arena-preview.html
"""
import base64, json, mimetypes, re, subprocess, sys
from pathlib import Path

ROOT=Path(__file__).resolve().parents[2]
if len(sys.argv)!=2: raise SystemExit("Usage: python tests/arena/export-preview.py OUTPUT.html")
styles=[]
for p in sorted((ROOT/".next/static/chunks").glob("*.css")):
    s=p.read_text()
    if "game-arena-prism" in s: styles.append(s)
if not styles: raise SystemExit("Run production build first")
css="\n".join(styles)
def inline_asset(m):
    path=m.group(1)
    p=ROOT/"public"/path.lstrip("/")
    if not p.is_file():return m.group(0)
    mime=mimetypes.guess_type(p.name)[0] or "application/octet-stream"
    return "url(data:"+mime+";base64,"+base64.b64encode(p.read_bytes()).decode()+")"
css=re.sub(r'url\(["\']?(/(?:arena|materials)/[^)"\']+)["\']?\)',inline_asset,css)
assert "/arena/prism-rift.webp" not in css and "/arena/prism-portraits.webp" not in css
fixtures=json.loads(subprocess.check_output(["node","--import","tsx",str(ROOT/"tests/arena/visual-fixture.tsx"),"--markup"],cwd=ROOT,text=True))
assert len(fixtures)==11
payload=json.dumps({"css":css,"fixtures":fixtures},ensure_ascii=False).replace("</","<\\/")
template="""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Prism Rift — Arena visual review</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#100a1d;color:#eee9ff;font:14px system-ui,sans-serif}header{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:10px 14px;background:#211933;border-bottom:1px solid #514267}header b{font-size:15px}label{display:inline-flex;align-items:center;gap:8px}select{font:inherit;min-height:36px;padding:5px;color:white;background:#33254b;border:1px solid #a98cd0;border-radius:6px}small{color:#d0bcf4;line-height:1.4}main{display:flex;align-items:flex-start;justify-content:center;min-height:calc(100vh - 60px);overflow:auto}iframe{border:none;display:block;width:100%;height:calc(100vh - 60px);min-height:400px;box-shadow:0 10px 42px #0009}iframe[title*="Mobile"]{width:min(390px,100%);height:844px;min-height:844px}
</style></head><body>
<header><b>Prism Rift · Visual review</b><label>Scene <select id="scene">
<option value="four">4-player arena</option><option value="duel">2 players — your turn</option><option value="waiting">2 players — waiting</option><option value="trio">3 players</option><option value="five">5 players</option><option value="table">6 players</option><option value="penalty">Stacked penalty</option><option value="dense">26-card hand</option><option value="roulette">Color roulette</option><option value="spectating">Spectating</option><option value="result">Round result</option>
</select></label><label>Viewport <select id="size"><option>Desktop</option><option>Mobile</option></select></label><small>Actual app markup and built CSS. Static review only; no live room or gameplay.</small></header>
<main><iframe id="preview" title="Arena Desktop" sandbox="allow-scripts"></iframe></main>
<script id="payload" type="application/json">__PAYLOAD__</script>
<script>
const data=JSON.parse(document.getElementById('payload').textContent), scene=document.getElementById('scene'), size=document.getElementById('size'), frame=document.getElementById('preview');
function show(){frame.title='Arena '+size.value;frame.srcdoc='<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+data.css+'<\\/style><\\/head><body>'+data.fixtures[scene.value]+'<script>const d=document.querySelector("dialog");if(d)d.showModal();<\\/script><\\/body><\\/html>';}
scene.addEventListener('change',show);size.addEventListener('change',show);show();
</script></body></html>"""
out=Path(sys.argv[1]).resolve()
out.write_text(template.replace("__PAYLOAD__",payload),encoding="utf-8")
print(f"Wrote {out} ({out.stat().st_size:,} bytes), 11 real SSR fixture scenes and embedded production CSS/assets.")
