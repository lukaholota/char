"""Робоча тека (HERO_LAB) поза репозиторієм: завантаження, проміжні сітки й ліплення."""
import json, os, sys
from pathlib import Path
import numpy as np
LAB=Path(os.environ["HERO_LAB"]).resolve(); CUT=LAB/"cut"
sys.path.append(str(Path(__file__).resolve().parents[1]))  # binary_pack, noise
def load(tag):
    z=np.load(LAB/f"{tag}.npz"); v=z["v"]; return np.stack([v[:,0]-1.46263,v[:,2],-v[:,1]],1), z["f"].reshape(-1,4), z["uv"].reshape(-1,4,2) if "uv" in z else None
def tris(q): return np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]])
def write(v,q,eyes,note=""):
    v.astype(np.float32).tofile(LAB/"lab-spots.bin"); tris(q).astype(np.uint32).tofile(LAB/"lab-index.bin"); (LAB/"lab.json").write_text(json.dumps({"eyes":eyes,"note":note}))
def ball(tag):
    v,_,_=load(tag); lo,hi=v.min(0),v.max(0); r=(hi[0]-lo[0])/2; c=(lo+hi)/2; return c,r
