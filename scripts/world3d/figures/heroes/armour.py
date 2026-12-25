"""Оболонки по тілу: пластини, стьобані рукави, поли, хутро. З них складаються комплекти outfit_*.py."""
from cut_gear import *
from scipy.ndimage import maximum_filter
from cut_soft import tube,walk,armhole
from wear import Part
MAIL,FUR,HORN,HIDE=16,17,18,19
TAU=2*np.pi
turn_gap=lambda a,b=0.: (a-b+np.pi)%TAU-np.pi
bump=lambda x,w: np.exp(-(x/w)**2)

class Shell:
    """Сітка рядки × стовпці: t — частка вздовж, a — кут довкола; relief(t,a) у метрах додає рельєф."""
    def __init__(s,C,o,R,t,ang,far,wide=.04): s.C,s.o,s.R,s.t,s.ang,s.far,s.wide=C,o,R,t,ang,far,wide; s.T,s.A=np.broadcast_arrays(t[:,None],ang[None])
    def make(s,room,k,relief=None,field=None,fine=1,closed=True):
        e=room(s.T,s.A) if callable(room) else room; h=relief(s.T,s.A) if relief else 0; p=s.C[:,None]+s.o*(s.R+e+h)[...,None]
        uv=np.stack(np.broadcast_arrays(s.ang[None]*s.wide,s.far[:,None]),-1); c=grid(p,uv,closed,k=k)
        if (c.normals()*s.o.reshape(-1,3)).sum()<0: c.f=c.f[:,::-1]
        if field is not None: c=trim(c,np.asarray(field(s.T,s.A),float).reshape(-1))
        return split(c,fine) if fine else c

def fill(R,smooth_=(2.,2.5),closed=True):
    bad=np.isnan(R); 
    for row,b_ in zip(R,bad):
        if b_.any() and not b_.all(): x=np.arange(len(row)); row[b_]=np.interp(x[b_],x[~b_],row[~b_],period=len(row))
    full=np.isnan(R).any(1)
    if full.any(): ok=np.flatnonzero(~full); R=np.stack([np.interp(np.arange(len(R)),ok,R[ok,j]) for j in range(R.shape[1])],1)
    return gaussian_filter(R,smooth_,mode=("nearest","wrap"))
def limb_shell(b,start,end,t0,t1,over=(),step=.004,cols=128,front=np.array([0,0,1.]),far_=.10,share=.3,kind="arm",smooth_=(2.,2.5)):
    """Довкола кістки: кут 0 — вперед (для руки — вгору), далі назовні тіла."""
    A,B=(b.joint(x) if isinstance(x,str) else np.array(x,float) for x in (start,end)); way=unit(B-A); u=unit(front-way*(front@way)); v=np.cross(u,way); v*=np.sign(v[0]) or 1
    n=max(6,int(abs(t1-t0)*np.linalg.norm(B-A)/step)); t=np.linspace(t0,t1,n); ang=np.linspace(0,TAU,cols,endpoint=False); C=lerp(A[None],B[None],t[:,None]); o=np.cos(ang)[:,None]*u+np.sin(ang)[:,None]*v; o=np.broadcast_to(o,(n,cols,3))
    skin=compact(Cloth(b.v,b.v[:,:2],b.f),getattr(b,kind)["l"][b.f].min(1)>share); s=Surface(skin,*over); d=cast(s.ray,(C[:,None]+o*far_*1.6).reshape(-1,3),-o.reshape(-1,3)).reshape(n,cols); R=far_*1.6-d; R=np.where(R>far_*1.45,np.nan,R); R=np.where(R<.008,np.nan,R)
    return Shell(C,o,fill(R,smooth_),(t-t0)/(t1-t0),ang,t*np.linalg.norm(B-A),float(np.nanmean(R)))
def dome_shell(surface,center,pole,front,top,rows=56,cols=120,far_=.2,smooth_=(3,4),reach=1.6):
    """Полюсна чаша: t=0 на полюсі, t=1 — кут top; a — довкола полюса від front."""
    center,pole=np.array(center,float),unit(np.array(pole,float)); u=unit(np.array(front,float)-pole*(np.array(front,float)@pole)); v=np.cross(pole,u); ph=np.linspace(.02,1,rows)*top; ang=np.linspace(0,TAU,cols,endpoint=False)
    o=np.cos(ph)[:,None,None]*pole+np.sin(ph)[:,None,None]*(np.cos(ang)[:,None]*u+np.sin(ang)[:,None]*v)[None]; C=np.broadcast_to(center,(rows,3)); d=cast(surface.ray,(center+o*far_).reshape(-1,3),-o.reshape(-1,3)).reshape(rows,cols); R=np.where(np.isnan(d)|(far_-d<.01),np.nan,far_-d); R=fill(R,smooth_); return Shell(C,o,R,np.linspace(.02,1,rows),ang,ph*float(R.mean()),float(R.mean())*.7)

def skirt_shell(b,walls,top,low,cols=300,step=.006,flare=.16,center=.03,extra=None):
    """Поли від пояса: ніде не вужчі за те, що під ними."""
    ys=np.arange(top,low,-step); ths=np.linspace(0,TAU,cols,endpoint=False); r=hull(b,walls,ys,ths,center); r=np.maximum.accumulate(r,0); r=np.maximum(r,r[0]+flare*(ys[0]-ys)[:,None]); r=gaussian_filter(r,(4,7),mode=("nearest","wrap")); r=np.maximum.accumulate(r,0)
    o=np.stack([np.sin(ths),0*ths,np.cos(ths)],1); C=np.stack([0*ys,ys,0*ys+center],1); return Shell(C,np.broadcast_to(o,(len(ys),cols,3)),r,np.linspace(0,1,len(ys)),ths,top-ys,.17)

def list_edges(c,least=.03): return [q for q in (c.v[l[:-1] if l[0]==l[-1] else l] for l in borders(c.f)) if len(q)>8 and np.linalg.norm(np.ptp(q,0))>least]
def plate(c,k=STEEL,roll=.0026,gap=.0024,trim_=None,rivets=None,inner=DARK):
    """Пластина: виворіт, товщина, завальцьований край, облямівка й заклепки вздовж краю."""
    c.k[:]=k; s=Surface(c); out=line_cloth(c,inner,gap,k)
    for e in list_edges(c):
        e=soften(spread(e,.003,True)[0][:-1],1.2,True)
        if roll: out.append(cord(s,e,roll,k if trim_ is None else trim_,closed=True,smooth=.8,sides=8))
        if rivets:
            w,far,size=rivets; p,n=s.land(e); way=unit(np.roll(p,-2,0)-np.roll(p,2,0)); b_=unit(np.cross(n,way)); off=lambda q: np.linalg.norm(s.near(q)[1]-q,axis=1); b_=np.where((off(p+b_*w)<off(p-b_*w))[:,None],b_,-b_); q=spread(p+b_*w,far,True)[0][:-1]; d=np.linalg.norm(s.near(q)[1]-q,axis=1); out+=[stud(s,x,size,size*.7) for x in q[d<.004]]
    return out
def band(s,line,width,k=BRASS,lift=.0016,closed=True,edge=.0011):
    """Пласка облямівка з двома дротами."""
    r=ribbon(s,line,width,lift,k,closed=closed); return [r]
def quilt(wide,tall,deep=.0026):
    """Стьобання ромбом: a·R і довжина в метрах."""
    def height(u,v): x,y=u/wide+v/tall,u/wide-v/tall; f=lambda q:1-np.abs(((q%1)*2-1))**3.2; return deep*(np.minimum(f(x),f(y))-.55)
    return height
def outward(c,inside):
    if (c.normals()*(c.v-inside)).sum()<0: c.f=c.f[:,::-1]
    return c

def sleeve_tube(b,room,k,relief=None,upto=.92,cols=112,rows=150,start=.0,rounded=True):
    """Рукав одним полотном крізь лікоть: t від плеча до зап'ястя."""
    A,E,W=[b.joint(n+"_l") for n in ("upperarm","lowerarm","hand")]; axis,far=walk([A+(E-A)*-.10,E+[.004,-.004,-.004],E+(W-E)*upto],.004); f=np.linspace(0,far[-1],rows); axis=np.stack([np.interp(f,far,axis[:,k_]) for k_ in range(3)],1); ring,_=tube(axis,np.ones(rows),cols); o=ring-axis[:,None]; r=cast(b.limb(b.arm["l"],.2),np.repeat(axis,cols,0),o.reshape(-1,3)).reshape(rows,cols); r=np.where(r>.095,np.nan,r); cap=np.interp(f/far[-1],[0,.2,1],[.074,.062,.05]); r=np.minimum(fill(np.where(np.isnan(r),cap[:,None],r)),cap[:,None])
    s=Shell(axis,o,r,f/far[-1],np.linspace(0,TAU,cols,endpoint=False),f,.045); c=s.make(room,k,relief,fine=0); out=armhole(c.v); c=trim(c,(c.v[:,0]-.165)*1.); return split(c),s

def glove(b,k=LEATHER,gap=.0026,low=.34):
    """Рукавичка — віддута шкіра кисті."""
    share=b.w[:,[i for i,n in enumerate(b.names) if n.endswith("_l") and n.startswith(("hand","thumb","index","middle","ring","pinky"))]].sum(1); c=compact(Cloth(b.v,b.v[:,:2]*1.,b.f),share[b.f].min(1)>low); relax(c,2,.35); c.v=c.v+c.normals()*gap
    e=unit(b.joint("middle_01_l")-b.joint("hand_l")); n=np.array([0,0,1.]); side=np.cross(e,n); c.uv=np.stack([c.v@side,c.v@e],1); c.k=np.full(len(c.f),k); return split(outward(c,c.v.mean(0)))
def tufts(surface,points,way,long,wide,k=FUR,rng=None,lift=.5,rows=4,curl=.35):
    """Хутро: плоскі загострені жмутки, що лежать за напрямком way."""
    rng=rng or np.random.default_rng(3); p,n=surface.land(points); w=np.broadcast_to(np.asarray(way,float),p.shape); w=unit(w-n*(w*n).sum(1,keepdims=True)+rng.normal(0,.22,p.shape)); b_=np.cross(n,w); m=len(p); L=long*(.65+.7*rng.random(m)) if np.isscalar(long) else long*(.65+.7*rng.random(m)); Wd=wide*(.7+.6*rng.random(m)); t=np.linspace(0,1,rows)
    path=p[:,None]+w[:,None]*(L[:,None]*t)[...,None]+n[:,None]*(L[:,None]*(lift*t-curl*t**2)+.0006)[...,None]; half=(Wd[:,None]*np.array([.62,1.,.70,.0])[None] if rows==4 else Wd[:,None]*np.sin(np.pi*np.clip(t*.8+.2,0,1))[None]); X=np.array([-1,0,1.]); q=path[:,:,None]+b_[:,None,None]*(half[...,None]*X)[...,None]-n[:,None,None]*(half[...,None]*np.abs(X)*.35)[...,None]
    q=q.reshape(m,rows*3,3); a=np.arange(rows*3).reshape(rows,3); f=np.concatenate([np.stack([a[:-1,:-1],a[:-1,1:],a[1:,1:]],-1).reshape(-1,3),np.stack([a[:-1,:-1],a[1:,1:],a[1:,:-1]],-1).reshape(-1,3)]); f=f[[len(set(map(tuple,np.round(q[0][x],7))))==3 for x in f]]; F=(f[None]+(np.arange(m)*rows*3)[:,None,None]).reshape(-1,3); shift=rng.random((m,2)); uv=np.stack([np.broadcast_to(np.tile(X*.5,rows)[None]*Wd[:,None],(m,rows*3)),np.repeat(t,3)[None]*L[:,None]],-1)+shift[:,None]; c=Cloth(q.reshape(-1,3),uv.reshape(-1,2),F,k)
    if (c.normals()*np.repeat(n,rows*3,0)).sum()<0: c.f=c.f[:,::-1]
    return c
def scatter(c,count,rng,weight=None):
    tri=c.v[c.f]; a=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1); a=a if weight is None else a*weight(tri.mean(1)); i=rng.choice(len(tri),count,p=a/a.sum()); r=rng.random((count,2)); f=r.sum(1)>1; r[f]=1-r[f]; t=tri[i]; return t[:,0]+(t[:,1]-t[:,0])*r[:,:1]+(t[:,2]-t[:,0])*r[:,1:]

_kept={}
def once(key,make):
    if key not in _kept: _kept[key]=make()
    return _kept[key]
def torso_of(b,cols=180): return once(("torso",cols),lambda:Torso(b,cols=cols))
def legs_cloth(k):
    out=[]
    for e in "lr": c=crease_leg(split(kept("leg_"+e))); c.k[:]=k; out.append(c)
    return out
def skin_parts(b):
    y=b.v[:,1]; arm=np.maximum(b.arm["l"],b.arm["r"]); leg=np.maximum(b.leg["l"],b.leg["r"]); hand=b.w[:,[i for i,n in enumerate(b.names) if n.startswith(("hand","thumb","index","middle","ring","pinky"))]].sum(1); return y,arm,leg,hand
def both(x): return [(c,h) for c,h in x]+[(mirror(c),flip_hold(h)) for c,h in x]
def flip_hold(h): return h if isinstance(h,str) else [h[0]]+[n[:-2]+"_r" if n.endswith("_l") else n for n in h[1:]]
def hold(cloths,how): return [(c,how) for c in merge_list(cloths)]

def chest(b,room,k,neck,low=WAIST-.03,gap=.004,fine=1,relief=None):
    """Полотно по тулубу від пояса до шиї; neck(v) — до якої висоти сягає."""
    t=torso_of(b); a=np.searchsorted(t.ys,low); p,uv=t.shell(lambda th,y:(room(th,y) if callable(room) else room)+(relief(th,y) if relief else 0),a); c=grid(p,uv,True,flip=True,k=k); face(b,c); c.v=raise_off(b,c.v,.8*float(np.min(room(t.th,1.45+0*t.th)) if callable(room) else room)); c=trim(c,np.minimum.reduce([neck(c.v)-c.v[:,1],armhole(c.v)+gap,off_neck(b,c.v)])); return split(c,fine) if fine else c
def raise_off(b,v,least):
    """На схилі плеча горизонтальний запас замалий: дотягує полотно до least по нормалі шкіри."""
    s=once("skin",lambda:Surface(Cloth(b.v,b.v[:,:2],b.f)))
    for _ in range(2): n,q=s.near(v,9); d=((v-q)*n).sum(1); v=v+n*(np.clip(least-d,0,.03)*ease(1.36,1.42,v[:,1])*ease(-.03,-.01,d))[:,None]
    return v
def off_neck(b,v,gap=.0035):
    """Відстань до шкіри шиї: полотно закінчується довкола неї, а не всередині."""
    n,q=once("bust",lambda:Surface(Cloth(b.hv,b.hv[:,:2],b.hf))).near(v); return np.where(v[:,1]>1.43,((v-q)*n).sum(1)-gap,.05)
def opening(front,back,width=(0,.03,.06,.09,.13),at=.012): return lambda v:np.where(v[:,2]>at,np.interp(np.abs(v[:,0]),width,front),np.interp(np.abs(v[:,0]),[.080,.105,.140],[back,back+.035,1.62]))
def neck_loop(c): e=max((e for e in list_edges(c) if e[:,1].max()>1.44 and np.abs(e[:,0]).min()<.02),key=lambda e:e[:,1].mean()); return soften(spread(e,.003,True)[0][:-1],3,True)
def rim(s,e,width,lift=.0016,k=BRAID,cols=9): return max((ribbon(s,e,width,lift,k,side=g,closed=True,cols=cols) for g in (1,-1)),key=lambda r:np.isfinite(cast(s.ray,r.v+s.near(r.v)[0]*.01,-s.near(r.v)[0])).mean())
def hem_band(cloths,edges,width,k=BRAID,lift=.0013):
    """Кайма — смуга самого полотна (перше в cloths), а не стрічка поверх нього: не ховається у складках на жодному рівні деталізації."""
    c,*rest=cloths; loops=[spread(e,.003,True) for e in edges]; pts=np.concatenate([p for p,_ in loops]); along=np.concatenate([t for _,t in loops]); whole=np.concatenate([np.full(len(t),t[-1]) for _,t in loops]); far,at=cKDTree(pts).query(c.v); band=trim(c,width-far); d,i=cKDTree(pts).query(band.v)
    x=np.clip(d/width,0,1); band.v=band.v+band.normals()*(lift*np.sin(np.pi*x)**.5)[:,None]; band.uv=np.stack([along[i],x],1); band.k[:]=k
    t=band.uv[band.f,0]; wrap=np.ptp(t,1)>whole[i][band.f[:,0]]*.6; low=(t<whole[i][band.f]*.5)&wrap[:,None]; old=band.f[low]
    if len(old): new=np.arange(len(old))+len(band.v); f=band.f.copy(); f[low]=new; band=Cloth(np.concatenate([band.v,band.v[old]]),np.concatenate([band.uv,band.uv[old]+np.stack([whole[i][old],0*old],1)]),f,band.k)
    return [trim(c,far-width),band,*rest]
def hang(sh,room,k,fold,below,least=.0055):
    """Полотно по плечу: складки йдуть по нормалі, тож лягають і на схил плеча, а не лише назовні від шиї."""
    lie=np.sin(np.arccos(np.clip(sh.o[...,1],-1,1))); soft=lambda x,a,b_: gaussian_filter(x,(a,b_),mode=("nearest","wrap")); cols=sh.R.shape[1]; far=soft(maximum_filter(sh.R,(7,cols//50|1),mode=("nearest","wrap")),4,cols/80); far=np.maximum(far,soft(far,6,cols/40)); far=lerp(far,soft(far,4,cols/22),ease(.42,.28,sh.T)); sh.R=np.maximum.accumulate(far*lie,0)/lie; c=sh.make(room,k,None,None,fine=0); c.v=c.v+c.normals()*np.asarray(fold(sh.T,sh.A)).reshape(-1,1); wall=Surface(*below)
    for _ in range(2): n=c.normals(); top=cast(wall.ray,c.v+n*.05,-n); lack=np.where(np.isnan(top)|(top>.05+least),0,least+.05-top).reshape(sh.R.shape); lack=maximum_filter(lack,(3,3),mode=("nearest","wrap")); c.v=c.v+n*np.maximum(lack,soft(lack,2.5,3)).reshape(-1,1)
    return c
def arm_cloth(b,room,k,relief=None,upto=.92,fine=1,keep=None,start=.165):
    """Лівий рукав; room(T,A,o) бачить напрямок променя, тож рукав може звисати."""
    _,s=sleeve_tube(b,.01,k,upto=upto); c=s.make(lambda T,A:room(T,A,s.o) if callable(room) else room,k,relief,None,fine=0); f=c.v[:,0]-start
    if keep is not None: f=np.minimum(f,np.asarray(keep(s.T,s.A),float).reshape(-1))
    c=trim(c,f); return (split(c,fine) if fine else c),s
RING=np.array([0,1.36,.012])
def list_ring(A):
    """Кути від вертикалі, між якими лежить комірне кільце: спереду сходить на груди, з боків і ззаду тримається шиї."""
    front=(1+np.cos(A))/2; return .42+.24*front**2,.66+.10*np.sin(A)**2+.36*front**3+.05*bump(turn_gap(A),.25)
def pitch(v): q=v-RING; return np.arctan2(np.hypot(q[:,0],q[:,2]),q[:,1]),np.arctan2(q[:,0],q[:,2])
def bare_neck(b): return once("neck",lambda:compact(Cloth(b.hv,b.hv[:,:2],b.hf),b.hv[:,1][b.hf].max(1)<1.552))
def ring_shell(b,below,top,smooth_=(3,4)): return dome_shell(Surface(bare_neck(b),Cloth(b.v,b.v[:,:2],b.f),*merge_list(below)),RING,[0,1,0],[0,0,1.],top,rows=int(top*88),cols=200,far_=.45,smooth_=smooth_)
def neck_size(b,ang,z=.005):
    """Радіус самої шиї за кутом від переду — без схилу плечей."""
    ys=np.arange(1.520,1.548,.004); o=np.broadcast_to(np.stack([np.sin(ang),0*ang,np.cos(ang)],1),(len(ys),len(ang),3)); C=np.stack([0*ys,ys,0*ys+z],1)[:,None]; hit=.3-cast(Surface(bare_neck(b)).ray,(C+o*.3).reshape(-1,3),-o.reshape(-1,3)).reshape(len(ys),-1); return gaussian_filter(np.nanpercentile(hit,15,0),5,mode="wrap" if np.ptp(ang)>6 else "nearest")
def covered(b,*cloths,keep=2,reach=.06):
    """Шкіра, яку тканина справді закриває: із запасом у кілька граней від краю."""
    s=Surface(*merge_list(list(cloths))); hid=np.isfinite((lambda d:np.where(d<reach,d,np.nan))(cast(s.ray,b.v-b.n*.004,b.n)))
    for _ in range(keep): open_=~hid[b.f]; bad=np.unique(b.f[open_.any(1)]); hid=hid.copy(); hid[bad]=False
    return hid
def ridge(x,sharp=.62): return 2*np.abs(np.cos(x))**sharp-1
def pleats(rng,count,deep,start=.12,warp=.16):
    """Складки від пояса: угорі дрібні, нижче зливаються попарно й глибшають."""
    a,b_,c=rng.random(3)*TAU
    def height(T,A):
        B=A+warp*np.sin(2*A+a)+warp*.6*np.sin(3*A+b_)+.10*T*np.sin(5*A+c); fall=ease(start*.2,1,T); big=ridge(B*count/2+.25*np.sin(T*5+A*2)); small=ridge(B*count+.4*np.sin(A*3)); return deep*(small*.30*ease(0,start,T)*(1-.75*fall)+big*(.18+.82*fall)*ease(0,start*2,T))
    return height
def gather(rng,count,deep,y0,y1):
    """Збірка тулуба над поясом: складки розходяться вгору й гаснуть."""
    a,b_=rng.random(2)*TAU
    return lambda th,y: deep*ridge(th*count/2+.5*np.sin(th*2+a)+(y-y0)*9*np.sin(th+b_),.8)*ease(y1,y0,y)
def trunk(b): return once("trunk",lambda:compact(Cloth(b.v,b.v[:,:2],b.f),np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.2))
def ready(name,k=None):
    """Готова тканина костюма барда, за потреби з іншого матеріалу."""
    import pickle
    out=merge_list(pickle.load(open(CUT/f"made_{name}.pkl","rb"))); out=[Cloth(c.v.copy(),c.uv,c.f,c.k.copy()) for c in out]
    if k is not None:
        for c in out: c.k[:]=k
    return out
