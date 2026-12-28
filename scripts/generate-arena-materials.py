"""Generate deterministic, original tileable material maps and prebaked CSS overlays.

No external images, fonts, packages or runtime shader required. The 2D UI uses the
baked light texture, while source albedo/normal/roughness/AO/height maps are kept
for a future authorised 3D renderer. All maps are generated from numerical noise.
"""
from pathlib import Path
import argparse
import base64
import math
import random
import struct
import zlib

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "design-system/arena-polish/materials"
PUBLIC = ROOT / "public/materials/arena-polish"
SIZE = 128
PNG_OUTPUT = None

def clip(x, low=0, high=1):
    return min(high, max(low,x))

def png(path, data, channels):
    def chunk(kind, payload):
        return struct.pack(">I",len(payload))+kind+payload+struct.pack(">I",zlib.crc32(kind+payload)&0xffffffff)
    ctype={1:0,3:2,4:6}[channels]
    raw=b"".join(b"\0"+data[y*SIZE*channels:(y+1)*SIZE*channels] for y in range(SIZE))
    raster=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",SIZE,SIZE,8,ctype,0,0,0))+chunk(b"IDAT",zlib.compress(raw,9))+chunk(b"IEND",b"")
    # Lossless textual wrapper: a real PNG is embedded, not a traced vector.
    # This keeps the Git transport text-compatible and supports CSS usage.
    payload=base64.b64encode(raster).decode("ascii")
    path.with_suffix(".svg").write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{SIZE}" height="{SIZE}" viewBox="0 0 {SIZE} {SIZE}">\n'
        f'  <image width="{SIZE}" height="{SIZE}" href="data:image/png;base64,{payload}"/>\n</svg>\n',encoding="utf-8")
    if PNG_OUTPUT is not None:
        PNG_OUTPUT.mkdir(parents=True,exist_ok=True)
        (PNG_OUTPUT/path.name).write_bytes(raster)

def vec(v):
    n=math.sqrt(sum(i*i for i in v))
    return tuple(i/n for i in v)

def generate(name, seed, coarse, roughness, grain_strength):
    rng=random.Random(seed)
    noise=[[rng.random() for _ in range(SIZE)] for _ in range(SIZE)]
    def at(x,y):return noise[y%SIZE][x%SIZE]
    h=[]
    for y in range(SIZE):
        row=[]
        for x in range(SIZE):
            local=(at(x,y)*.48+at(x+1,y)*.13+at(x-1,y)*.13+at(x,y+1)*.13+at(x,y-1)*.13)
            # Periodic waves ensure an invisible tile seam.
            fiber=math.sin(math.tau*x/(4 if coarse else 8))*math.sin(math.tau*y/(4 if coarse else 16))
            row.append(clip(.5+(local-.5)*(.78 if coarse else .46)+fiber*(.08 if coarse else .025)))
        h.append(row)
    def sample(x,y):return h[y%SIZE][x%SIZE]
    albedo=bytearray();normal=bytearray();rough=bytearray();ao=bytearray();height=bytearray();baked=bytearray()
    key=vec((-.48,-.63,1.0)); half=vec((key[0],key[1],key[2]+1))
    for y in range(SIZE):
        for x in range(SIZE):
            v=sample(x,y)
            n=vec(((sample(x-1,y)-sample(x+1,y))*grain_strength,(sample(x,y-1)-sample(x,y+1))*grain_strength,1))
            r=clip(roughness+(v-.5)*.30)
            occlusion=clip(1-max(0,.51-v)*(.42 if coarse else .24))
            a=clip(.72+(v-.5)*(.44 if coarse else .20))
            lambert=max(0,sum(i*j for i,j in zip(n,key)))
            spec=(max(0,sum(i*j for i,j in zip(n,half)))**(4+36*(1-r)))*(1-r)*.13
            # Tone and contrast are intentionally low: symbols and card colors stay unchanged.
            illumination=(a*(.42+.58*lambert)*occlusion+spec)-(.72*(.42+.58*key[2])+((half[2]**(4+36*(1-roughness)))*(1-roughness)*.13))
            alpha=round(clip(abs(illumination)*(1.65 if coarse else 1.15),0,.13 if coarse else .09)*255)
            value=255 if illumination>=0 else 0
            baked.extend((value,value,value,alpha))
            albedo.extend([round(a*255)]*3)
            normal.extend(round(clip((i+1)/2)*255) for i in n)
            rough.append(round(r*255));ao.append(round(occlusion*255));height.append(round(v*255))
    for suffix,data,channels in (("albedo",albedo,3),("normal",normal,3),("roughness",rough,1),("ao",ao,1),("height",height,1)):
        png(SOURCE/f"{name}-{suffix}.png",data,channels)
    png(PUBLIC/f"{name}-lighting.png",baked,4)

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--png-output",type=Path,help="Optional directory for the exact decoded PNG maps")
    PNG_OUTPUT=parser.parse_args().png_output
    SOURCE.mkdir(parents=True, exist_ok=True);PUBLIC.mkdir(parents=True,exist_ok=True)
    generate("card-stock",8327,False,.62,1.5)
    generate("arena-felt",7183,True,.91,2.7)
    total=sum(p.stat().st_size for p in PUBLIC.glob("*.svg"))
    assert total <= 64*1024, f"Runtime textures over budget: {total} bytes"
    print(f"Generated 10 source maps + 2 prebaked lighting textures ({total:,} runtime SVG bytes)")
