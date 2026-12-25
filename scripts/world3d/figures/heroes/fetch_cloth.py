import sys,json,urllib.request,hashlib,concurrent.futures as cf
from pathlib import Path
out=Path(sys.argv[1]); ids="velour_velvet floral_jacquard quatrefoil_jacquard_fabric rough_linen poly_wool_herringbone brown_leather fabric_leather_02 scuba_suede leather_white crepe_satin wood_table_001 plywood".split()
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"asset-check/1.0"}),timeout=60).read()
def one(i):
    try: files=json.loads(get("https://api.polyhaven.com/files/"+i)); info=json.loads(get("https://api.polyhaven.com/info/"+i))
    except Exception as e: return i,str(e)
    rec=dict(id=i,authors=list(info.get("authors",{})),dimensions=info.get("dimensions"),url="https://polyhaven.com/a/"+i,licence="CC0",files={})
    for key,name in (("Diffuse","diff"),("nor_gl","nor"),("Rough","rough"),("Displacement","disp")):
        if key in files and "1k" in files[key]:
            f=files[key]["1k"].get("jpg") or files[key]["1k"].get("png"); b=get(f["url"]); (out/f"{i}-{name}.{f['url'].split('.')[-1]}").write_bytes(b); rec["files"][name]=dict(url=f["url"],bytes=len(b),sha256=hashlib.sha256(b).hexdigest())
    return i,rec
with cf.ThreadPoolExecutor(6) as p: all_=dict(p.map(one,ids))
json.dump(all_,open(out/"sources.json","w"),indent=1)
for i,r in all_.items(): print(i, r if isinstance(r,str) else (r["authors"],r["dimensions"],list(r["files"])))
