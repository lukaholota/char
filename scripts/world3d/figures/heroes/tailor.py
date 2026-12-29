"""Крій: сітки-викрійки з рівним кроком, обрізані точно по лінії, і манекен, на якому вони сидять."""
import json, os, subprocess, sys, time
from pathlib import Path
import numpy as np, trimesh
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter
from trimesh.ray.ray_pyembree import RayMeshIntersector
from lab_write import CUT, LAB
SHIFT=np.array([0,.928,.004]); HEAD_SIZE=1.05; HEAD_MOVE=np.array([0,1.503-.575*HEAD_SIZE,.004-.03*(HEAD_SIZE-1)])
unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-12)
def ease(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def lerp(a,b,t): return a+(b-a)*t

class Cloth:
    """v — точки, uv — метри на викрійці, f — трикутники, k — матеріал трикутника, rest — форма без натягу, pin — що тримається."""
    def __init__(s,v,uv,f,k=0,rest=None,pin=None,**facts):
        s.v=np.asarray(v,float); s.uv=np.asarray(uv,float); s.f=np.asarray(f,np.int64); s.k=np.full(len(s.f),k) if np.isscalar(k) else np.asarray(k); s.rest=s.v.copy() if rest is None else np.asarray(rest,float); s.pin=np.zeros(len(s.v)) if pin is None else np.asarray(pin,float); s.facts=facts
    def copy(s): return Cloth(s.v.copy(),s.uv.copy(),s.f.copy(),s.k.copy(),s.rest.copy(),s.pin.copy(),**s.facts)
    def normals(s): return find_normals(s.v,s.f)

def find_normals(v,f):
    n=np.zeros_like(v); c=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    for k in range(3): np.add.at(n,f[:,k],c)
    return unit(n)

def grid(points,uv,closed=False,k=0,rest=None,flip=False,**facts):
    """points: рядки × стовпці × 3. Закрита сітка має дубль першого стовпця лише в uv."""
    r,c=points.shape[:2]; a=np.arange(r*c).reshape(r,c); n=np.roll(a,-1,1) if closed else None
    if closed: q=np.stack([a[:-1],n[:-1],n[1:],a[1:]],-1).reshape(-1,4)
    else: q=np.stack([a[:-1,:-1],a[:-1,1:],a[1:,1:],a[1:,:-1]],-1).reshape(-1,4)
    odd=(np.add.outer(np.arange(r-1),np.arange(c if closed else c-1))%2).reshape(-1)[:,None]
    f=np.where(odd,np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]],1),np.concatenate([q[:,[0,1,3]],q[:,[1,2,3]]],1)).reshape(-1,3)
    if flip: f=f[:,::-1]
    return Cloth(points.reshape(-1,3),uv.reshape(-1,2),f,k,None if rest is None else rest.reshape(-1,3),**facts)

def step_uv(c,a,b):
    """Різниця викрійки від a до b. Через шов кільця — нуль: середина такого кроку втиснула б увесь візерунок в одну смугу."""
    d=c.uv[b]-c.uv[a]; return np.where((np.abs(d)>.5*np.ptp(c.uv,axis=0))&(np.abs(d)>6*np.linalg.norm(c.v[b]-c.v[a],axis=1)[:,None]),0,d)

def settle_line(c,field):
    """Зсуває найближчі точки сітки рівно на лінію field = 0; повертає тканину й поправлене поле."""
    f=np.asarray(field,float).copy(); c=c.copy(); e=np.unique(np.sort(np.concatenate([c.f[:,[0,1]],c.f[:,[1,2]],c.f[:,[2,0]]]),1),axis=0)
    a,b=e.T; cross=f[a]*f[b]<0; a,b=a[cross],b[cross]; t=f[a]/(f[a]-f[b]); who=np.where(t<.5,a,b); other=np.where(t<.5,b,a); part=np.minimum(t,1-t); order=np.argsort(part); way=step_uv(c,who,other); done=set(); V,U,R=c.v.copy(),c.uv.copy(),c.rest.copy()
    for j in order:
        w,o=who[j],other[j]
        if w in done or o in done: continue
        p=part[j]; V[w]=lerp(c.v[w],c.v[o],p); U[w]=c.uv[w]+way[j]*p; R[w]=lerp(c.rest[w],c.rest[o],p); f[w]=0; done.add(w)
    c.v,c.uv,c.rest=V,U,R; return c,f

def is_inside(c,f): g=f[c.f]; return (g.min(1)>=-1e-9)&(g.max(1)>1e-9)
def trim(c,field,keep_uv=True):
    """Лишити частину, де field ≥ 0; крайні точки стають рівно на лінію."""
    c,f=settle_line(c,field); return compact(c,is_inside(c,f))

def compact(c,keep):
    f=c.f[keep]; ids,back=np.unique(f,return_inverse=True); made=Cloth(c.v[ids],c.uv[ids],back.reshape(-1,3),c.k[keep],c.rest[ids],c.pin[ids],**c.facts); made.ids=ids; return made

def borders(f):
    """Замкнені або відкриті ланцюжки крайніх точок."""
    e=np.concatenate([f[:,[0,1]],f[:,[1,2]],f[:,[2,0]]]); key=np.sort(e,1); u,inv,n=np.unique(key,axis=0,return_inverse=True,return_counts=True); edge=e[n[inv.reshape(-1)]==1]; nxt={}
    for a,b in edge: nxt.setdefault(int(a),[]).append(int(b))
    loops=[]
    while nxt:
        start=next(iter(nxt)); line=[start]; at=start
        while at in nxt:
            to=nxt[at].pop();  
            if not nxt[at]: del nxt[at]
            line.append(to); at=to
            if to==start: break
        loops.append(np.array(line))
    return sorted(loops,key=len,reverse=True)

def relax(c,times=1,amount=.5,hold=None):
    e=np.unique(np.sort(np.concatenate([c.f[:,[0,1]],c.f[:,[1,2]],c.f[:,[2,0]]]),1),axis=0); n=len(c.v); deg=np.bincount(e.reshape(-1),minlength=n)
    for _ in range(times):
        s=np.zeros_like(c.v); np.add.at(s,e[:,0],c.v[e[:,1]]); np.add.at(s,e[:,1],c.v[e[:,0]]); step=(s/np.maximum(deg,1)[:,None]-c.v)*amount
        if hold is not None: step*=(1-hold)[:,None]
        c.v=c.v+step
    return c

def split(c,times=1):
    """Дрібніша гладка сітка: Loop без зміни країв."""
    for _ in range(times):
        n=len(c.v); e=np.sort(np.concatenate([c.f[:,[0,1]],c.f[:,[1,2]],c.f[:,[2,0]]]),1); u,inv,cnt=np.unique(e,axis=0,return_inverse=True,return_counts=True); inv=inv.reshape(-1); m=len(c.f); opp=np.concatenate([c.f[:,2],c.f[:,0],c.f[:,1]])
        def spread(x,smooth):
            mid=(x[u[:,0]]+x[u[:,1]])/2
            if smooth:
                far=np.zeros((len(u),x.shape[1])); np.add.at(far,inv,x[opp]); inner=cnt==2; mid[inner]=mid[inner]*.75+far[inner]*.125
                deg=np.bincount(u.reshape(-1),minlength=n); s=np.zeros_like(x); np.add.at(s,u[:,0],x[u[:,1]]); np.add.at(s,u[:,1],x[u[:,0]]); edge=cnt==1; on=np.zeros(n,bool); on[u[edge].reshape(-1)]=True
                b=np.zeros_like(x); np.add.at(b,u[edge,0],x[u[edge,1]]); np.add.at(b,u[edge,1],x[u[edge,0]]); bd=np.bincount(u[edge].reshape(-1),minlength=n)
                beta=np.where(deg==3,3/16,3/(8*np.maximum(deg,1)))[:,None]; new=x*(1-beta*deg[:,None])+s*beta; new[on]=np.where((bd[on]==2)[:,None],x[on]*.75+b[on]*.125,x[on]); x=new
            return np.concatenate([x,mid])
        a,b,d=(inv[k*m:(k+1)*m]+n for k in range(3)); f=np.concatenate([np.stack(t,1) for t in ((c.f[:,0],a,d),(a,c.f[:,1],b),(d,b,c.f[:,2]),(a,b,d))])
        c=Cloth(spread(c.v,True),np.concatenate([c.uv,c.uv[u[:,0]]+step_uv(c,*u.T)/2]),f,np.tile(c.k,4),spread(c.rest,False),spread(c.pin[:,None],False)[:,0],**c.facts)
    return c

class Dummy:
    def __init__(s):
        s.v=np.fromfile(LAB/"body-spots.bin",np.float32).reshape(-1,3).astype(float)[:13380]; s.f=np.fromfile(LAB/"body-faces.bin",np.uint32).reshape(-1,3).astype(np.int64); s.facts=json.load(open(LAB/"body.json")); s.names=[b["name"] for b in s.facts["bones"]]
        ids=np.fromfile(LAB/"body-boneIds.bin",np.uint8).reshape(-1,4)[:13380].astype(int); sh=np.fromfile(LAB/"body-boneShares.bin",np.uint8).reshape(-1,4)[:13380]/255.; s.w=np.zeros((13380,len(s.names)))
        for k in range(4): np.add.at(s.w,(np.arange(13380),ids[:,k]),sh[:,k])
        s.w/=s.w.sum(1,keepdims=True); s.n=find_normals(s.v,s.f)
        side=lambda roots,e: s.w[:,[i for i,n in enumerate(s.names) if n.startswith(roots) and n.endswith(e)]].sum(1)
        A=("upperarm","lowerarm","hand","thumb","index","middle","ring","pinky"); L=("thigh","calf","foot","ball")
        s.arm={e:side(A,"_"+e) for e in "lr"}; s.leg={e:side(L,"_"+e) for e in "lr"}
        h=np.load(LAB/"head.npz"); from lab_write import load,tris; s.raw=h["v"]; s.hv=s.raw*HEAD_SIZE+HEAD_MOVE; s.hf=tris(load("head2")[1]); s.hn=h["n"]
        neck=s.v[:,1]>1.505; neck&=np.abs(s.v[:,0])<.16; low=~neck[s.f].any(1); s.wallv=np.concatenate([s.v,s.hv]); s.wallf=np.concatenate([s.f[low],s.hf+len(s.v)]); s.walln=np.concatenate([s.n,s.hn]); s.used=np.unique(s.wallf)
        s.tree=cKDTree(s.wallv[s.used]); s.trunk=s.ray(s.f[low],s.hf)
    def ray(s,f,hf=None):
        v=s.v if hf is None else np.concatenate([s.v,s.hv]); f=f if hf is None else np.concatenate([f,hf+len(s.v)]); return RayMeshIntersector(trimesh.Trimesh(v,f,process=False))
    def limb(s,share,low=.5): return s.ray(s.f[share[s.f].min(1)>low])
    def joint(s,name,end="head"): return np.array(s.facts["bones"][s.names.index(name)][end])
    def find_below_sleeve(s,share=.42):
        """Передпліччя нижче за рукав до ліктя: шкіру там ховають наручі, а не торс."""
        elbow,wrist=s.joint("lowerarm_l"),s.joint("hand_l"); along=wrist-elbow
        return (np.maximum(s.arm["l"],s.arm["r"])>.5)&((np.abs(s.v*[1,0,0])+s.v*[0,1,1]-elbow)@along>share*(along@along))
    def far(s,p,k=4):
        d,i=s.tree.query(p,k=k,workers=-1); i=s.used[i]; w=1/(d+1e-4)**2; w/=w.sum(1,keepdims=True); n=unit((s.walln[i]*w[...,None]).sum(1)); return (((p-(s.wallv[i]*w[...,None]).sum(1))*n).sum(1)),n
    def push(s,p,gap,times=3):
        for _ in range(times): d,n=s.far(p); p=p+n*np.maximum(gap-d,0)[:,None]
        return p
def cast(ray,o,d,default=np.nan):
    out=np.full(len(o),default); loc,ri,_=ray.intersects_location(o,d,multiple_hits=False); out[ri]=np.linalg.norm(loc-o[ri],axis=1); return out

class Torso:
    """Капсула навколо тулуба: θ — кут від переду (ліве плече = +90°), s — висота, вище грудей — нахил до шиї."""
    TOP=1.36
    def __init__(s,body,step=.006,low=.72,cols=180):
        s.cols=cols; s.th=np.linspace(0,2*np.pi,cols,endpoint=False); s.ys=np.arange(low,s.TOP,step); s.up=np.radians(np.linspace(0,80,46)); o,d=[],[]
        zc=lambda y: np.interp(y,[.7,1.0,1.1,1.25,1.36],[.03,.035,.040,.030,.026])
        for y in s.ys: o.append(np.tile([0,y,zc(y)],(cols,1))); d.append(np.stack([np.sin(s.th),0*s.th,np.cos(s.th)],1))
        for a in s.up: o.append(np.tile([0,s.TOP,zc(s.TOP)],(cols,1))); d.append(np.stack([np.sin(s.th)*np.cos(a),0*s.th+np.sin(a),np.cos(s.th)*np.cos(a)],1))
        s.o,s.d=np.array(o),np.array(d); r=cast(body.trunk,s.o.reshape(-1,3),s.d.reshape(-1,3)).reshape(s.o.shape[:2]); side=np.abs(s.d[...,0]); cap=np.where(side>.3,.205/np.maximum(side,.3),9); r=np.where(np.isnan(r),.2,np.minimum(r,cap)); s.r=gaussian_filter(r,(1.2,1.5),mode=("nearest","wrap")); s.r=np.maximum(s.r,r-.002)
        p=s.o+s.d*s.r[...,None]; s.len=np.concatenate([[0],np.linalg.norm(np.diff(p,axis=0),axis=2).mean(1).cumsum()]); s.y0=s.ys[0]
    def shell(s,ease_=0.,a=0,b=None):
        e=ease_(s.th[None],s.o[...,1]+s.d[...,1]*s.r) if callable(ease_) else ease_
        p=s.o+s.d*(s.r+e)[...,None]; uv=np.stack(np.broadcast_arrays(s.th[None]*.152,s.len[:,None]),-1); return p[a:b],uv[a:b]

def store(path,**arrays):
    """Пише лише нове: незмінені деталі не перераховуються."""
    if path.exists():
        old=np.load(path)
        if set(old.files)==set(arrays) and all(old[k].shape==np.shape(a) and (old[k]==np.asarray(a)).all() for k,a in arrays.items()): return False
    np.savez(path,**arrays); return True

def run_drape(jobs,workers=3):
    """jobs: [(назва, Cloth, параметри)] → осаджені Cloth; Blender рахує лише рух тканини."""
    todo=[]
    for name,c,facts in jobs:
        changed=store(CUT/f"{name}-in.npz",v=c.v,rest=c.rest,pin=c.pin,f=c.f,facts=json.dumps(facts)); out=CUT/f"{name}-out.npz"; since=max((CUT/f"{x}.npz").stat().st_mtime for x in ["../head"]*0+[f"{name}-in"]+facts.get("walls",["wall"]))
        if changed or not out.exists() or out.stat().st_mtime<since: todo.append(name)
    live=[]; app=os.environ["HERO_BLENDER"]; env={**os.environ,"BLENDER_USER_RESOURCES":str(LAB/"blender-home")}; left=list(todo)
    while left or live:
        while left and len(live)<workers: n=left.pop(0); live.append((n,time.time(),subprocess.Popen([app,"-b","--disable-autoexec","-P",str(Path(__file__).with_name("drape.py")),"--",str(CUT/f"{n}-in.npz"),str(CUT/f"{n}-out.npz")],stdout=open(CUT/f"{n}.log","w"),stderr=subprocess.STDOUT,env=env)))
        for x in list(live):
            if x[2].poll() is not None: live.remove(x); print(x[0],round(time.time()-x[1],1),"с",flush=True)
        time.sleep(.2)
    out=[]
    for name,c,_ in jobs: c=c.copy(); c.v=np.load(CUT/f"{name}-out.npz")["v"]; assert np.isfinite(c.v).all(),name; out.append(c)
    return out
