"""Спільне для волосся: поверхня голови й плечей, лінія росту, корені, затінення; брови та вії."""
from lab_write import *
from sculpt import ease, find_eyes
from noise import find_clouds
from scipy.spatial import cKDTree
rng=np.random.default_rng(7); unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
h=np.load(LAB/"head.npz"); V,N,EAR=h["v"],h["n"],h["ear"]; _,Q,_=load("head2"); T=tris(Q)
SHIFT=np.array([0,.928,.004]); body=np.fromfile(LAB/"body-spots.bin",np.float32).reshape(-1,3)[:13380]-SHIFT; bodyN=np.fromfile(LAB/"body-normals.bin",np.float32).reshape(-1,3)[:13380]
near=(body[:,1]>.36)&(body[:,1]<.56)&(np.abs(body[:,0])<.30)
def list_clothes():
    """Плечі одягнені: волосся лягає на комір і каптур, а не під них."""
    import pickle; from parts import merge
    c=merge(*[pickle.load(open(LAB/f"cut/made_{n}.pkl","rb")) for n in ("cowl","collar","cloak")]); v,n=c.v-SHIFT,c.normals(); ok=(v[:,1]>.33)&((n*(v-[0,.40,0])).sum(1)>0); return v[ok][::3],n[ok][::3]
CLOTH,CLOTHN=list_clothes(); near&=cKDTree(CLOTH).query(body)[0]>.05
skull=EAR<.2
WALL=np.concatenate([V[skull],body[near],CLOTH]); WALLN=np.concatenate([N[skull],bodyN[near],CLOTHN]); MARGIN=np.concatenate([np.where(V[skull][:,1]<.60,.012,.0),np.full(near.sum(),.026),np.full(len(CLOTH),.004)]); TREE=cKDTree(WALL)
def list_reach():
    """Наскільки далеко від осі шиї виступає вбрання: рядки за висотою, стовпці за напрямом."""
    from scipy.ndimage import gaussian_filter1d
    p=np.concatenate([CLOTH,body[near]]); ys=np.linspace(.36,.60,25); turn=np.degrees(np.arctan2(p[:,0],p[:,2]+.012))%360; far=np.hypot(p[:,0],p[:,2]+.012); out=np.full((25,36),.055)
    for i,y in enumerate(ys):
        for j in range(36):
            m=(np.abs(p[:,1]-y)<.011)&(np.abs((turn-j*10+180)%360-180)<8)
            if m.any(): out[i,j]=np.percentile(far[m],96)
    out=np.maximum.accumulate(out[::-1],0)[::-1]; back=ease(80,120,np.abs((np.arange(36)*10+180)%360-180)); return ys,gaussian_filter1d(gaussian_filter1d(out,1.2,axis=1,mode="wrap"),1.2,axis=0)+.006+.018*back
REACH_Y,REACH=list_reach()
def reach(p):
    """Нижче шиї волосся відходить від осі лише вбік: одяг його не підкидає."""
    q=p.reshape(-1,3); far=np.hypot(q[:,0],q[:,2]+.012); turn=np.degrees(np.arctan2(q[:,0],q[:,2]+.012))%360/10; i=np.clip((q[:,1]-.36)/.01,0,23.999); j=turn.astype(int)%36; a=i.astype(int); f,g=i-a,turn-turn.astype(int)
    r=(REACH[a,j]*(1-g)+REACH[a,(j+1)%36]*g)*(1-f)+(REACH[a+1,j]*(1-g)+REACH[a+1,(j+1)%36]*g)*f-np.maximum(q[:,1]-.600,0)*.9; n=np.stack([q[:,0],0*far,q[:,2]+.012],1)/np.maximum(far,1e-5)[:,None]; return far-r,n
SKIN=len(V[skull])+int(near.sum()); TREE=cKDTree(WALL[:SKIN])
def wall(p):
    q=p.reshape(-1,3); d,i=TREE.query(q,k=6,workers=-1); w=1/(d+1e-4); w/=w.sum(1,keepdims=True)
    n=unit((WALLN[i]*w[...,None]).sum(1)); at=(WALL[i]*w[...,None]).sum(1); m=(MARGIN[i]*w).sum(1); sd=((q-at)*n).sum(1)-m
    low=q[:,1]<np.where(q[:,2]<.02,.660,.600); sr,nr=reach(q); use=low&(sr<sd); return np.where(use,sr,sd).reshape(p.shape[:-1]), np.where(use[:,None],nr,n).reshape(p.shape)
HAIRLINE=np.array([[0,.827],[14,.829],[28,.835],[40,.832],[50,.814],[57,.798],[64,.788],[69,.778],[73,.782],[78,.803],[88,.808],[100,.806],[106,.795],[112,.765],[122,.735],[140,.700],[180,.682]])
def scalp(p,soft=.004):
    turn=np.degrees(np.arctan2(np.abs(p[...,0]),p[...,2]-.035)); wob=(find_clouds(p.reshape(-1,3),.012,2,19).reshape(p.shape[:-1])-.5)*.008
    return ease(-soft,soft*1.6,p[...,1]-np.interp(turn,HAIRLINE[:,0],HAIRLINE[:,1])+wob)

def pick_roots(count,mask):
    tri=V[T]; m=mask(tri.mean(1))*(EAR[T].mean(1)<.3); area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)*m
    k=rng.choice(len(T),count,p=area/area.sum()); r=rng.random((count,2)); f=r.sum(1)>1; r[f]=1-r[f]; t=T[k]
    mix=lambda a:a[t[:,0]]*(1-r.sum(1))[:,None]+a[t[:,1]]*r[:,:1]+a[t[:,2]]*r[:,1:]; return mix(V),unit(mix(N))
def spread(p,count):
    keep=[rng.integers(len(p))]; d=np.linalg.norm(p-p[keep[0]],axis=1)
    while len(keep)<count: k=int(d.argmax()); keep.append(k); d=np.minimum(d,np.linalg.norm(p-p[k],axis=1))
    return np.array(keep)

def smooth(path,times):
    for _ in range(times): path[:,1:-1]=path[:,1:-1]*.5+(path[:,:-2]+path[:,2:])*.25
    return path

def frame(path):
    way=unit(np.gradient(path,axis=1)); _,wn=wall(path); nor=unit(wn-way*(wn*way).sum(-1,keepdims=True)); nor=unit(smooth(nor,6)); nor=unit(nor-way*(nor*way).sum(-1,keepdims=True)); return way,nor,np.cross(way,nor)
def occlude(s,cell=.004):
    p=s.reshape(-1,3); lo=p.min(0)-.05; size=((p.max(0)+.05-lo)/cell).astype(int)+1; k=((p-lo)/cell).astype(int); g=np.zeros(size); np.add.at(g,tuple(k.T),1)
    for ax in range(3): g=(g*2+np.roll(g,1,ax)+np.roll(g,-1,ax))/4
    g/=np.percentile(g[g>0],80); _,wn=wall(s); wn=wn.reshape(-1,3); total=np.zeros(len(p)); weight=np.zeros(len(p)); i=np.arange(26)+.5; f=np.arccos(1-2*i/26); a=np.pi*(1+5**.5)*i; dirs=np.stack([np.cos(a)*np.sin(f),np.cos(f),np.sin(a)*np.sin(f)],1)
    for d in dirs:
        w=np.clip((wn@d)+.15,0,1)*(1+.7*d[1]); deep=np.zeros(len(p))
        for far in (1.2,2.4,3.8,5.4,7.5,10): 
            q=np.clip(((p+d*far*cell-lo)/cell).astype(int),0,np.array(size)-1); deep+=g[tuple(q.T)]*(1.4 if far<4 else 2)
        total+=w*np.exp(-deep*.26); weight+=w
    return (total/np.maximum(weight,1e-3)).reshape(s.shape[:2])

def onface(x,y):
    d,i=cKDTree(V[:,:2][FRONT]).query(np.stack([x,y],-1),k=4); w=1/(d+1e-5); w/=w.sum(-1,keepdims=True); j=np.flatnonzero(FRONT)[i]; return (V[j]*w[...,None]).sum(-2),unit((N[j]*w[...,None]).sum(-2))
FRONT=(V[:,2]>.06)&(N[:,2]>.05)&(EAR<.2)
def brows(count=800,points=6,fine=False):
    out=[]
    for side,raise_ in ((1,.0),(-1,0)):
        grid=np.linspace(0,1,400); fat=np.cumsum(np.interp(grid,[0,.12,.45,.75,1],[.0030,.0050,.0044,.0024,.0008])); t=np.interp(rng.random(count),fat/fat[-1],grid); mx=np.interp(t,[0,.35,.68,1],[.0165,.030,.0440,.0560]); my=np.interp(t,[0,.35,.68,1],[.7815,.7850,.7878,.7838])+raise_*np.sin(np.minimum(t*1.4,1)*3.14/2); half=np.interp(t,[0,.12,.45,.75,1],[.0034,.0050,.0046,.0030,.0009])*(.55 if fine else 1); v=np.clip(rng.normal(0,.5,count),-1,1)
        lean=np.interp(t,[0,.12,.35,.7,1],[76,48,22,2,-18])-v*np.interp(t,[0,.3,1],[8,24,10])+rng.normal(0,7,count); L=np.interp(t,[0,.2,.7,1],[.0065,.0090,.0088,.0058])*(.75+rng.random(count)*.4); r=np.radians(lean); s=np.linspace(0,1,points)[None]
        bend=np.radians(-22)*s; x=mx[:,None]+np.cos(r[:,None]+bend)*L[:,None]*s; y=(my+v*half)[:,None]+np.sin(r[:,None]+bend)*L[:,None]*s; p,n=onface(x,y); p=p.copy(); n=n.copy()
        lift=(.0002+.0011*np.sin(s*2.2)*(.4+rng.random((count,1))*.8))[...,None]; q=np.stack([x,y,p[...,2]],-1)+n*lift; q[:,0]-=n[:,0]*.0004
        q[...,0]*=side; out.append(q)
    return np.concatenate(out)
def lashes(points=7):
    out=[]
    for e in find_eyes():
        c,r=np.array(e["center"]),e["radius"]; side=np.sign(c[0]); d=np.linalg.norm(V-c,axis=1); m=(d<r*1.22)&(V[:,2]>c[2]); p=V[m]-c; a=np.arctan2(p[:,1],p[:,0]*side); flat=np.hypot(p[:,0],p[:,1]); bins=np.linspace(-np.pi,np.pi,73); rim=[]
        for lo,hi in zip(bins[:-1],bins[1:]):
            k=np.flatnonzero((a>=lo-.05)&(a<hi+.05)); 
            if len(k): j=k[flat[k].argmin()]; rim.append(((lo+hi)/2,p[j,0]*side,p[j,1],p[j,2]))
        rim=np.array(rim); ra,rp=rim[:,0],rim[:,1:]; 
        rp=np.median(np.stack([np.roll(rp,k,0) for k in range(-3,4)]),0)
        for _ in range(3): rp=(np.roll(rp,1,0)+2*rp+np.roll(rp,-1,0))/4
        for upper,count,length,rows in ((1,120,.0056,.0008),(0,40,.0024,.0005)):
            u=rng.random(count); clump=np.round(u*(26 if upper else 18))/(26 if upper else 18); ang=np.radians(np.interp(u,[0,1],[172,8] if upper else [-150,-14])); base=np.stack([np.interp(ang,ra,rp[:,k]) for k in range(3)],1); base[:,1]+=(1 if upper else -1)*rng.random(count)*rows; base[:,2]+=.0004
            fan=np.interp(u,[0,.5,1],[-.38,.08,.95])+(clump-u)*7; L=length*np.interp(u,[0,.25,.75,1],[.45,.85,1.08,.9])*(.75+rng.random(count)*.35); s=np.linspace(0,1,points)[None,:]
            way0=unit(np.stack([fan*.8,np.full(count,-.22 if upper else -.35),np.full(count,1.)],1)); way1=unit(np.stack([fan,np.full(count,1.15 if upper else -.55),np.full(count,.55)],1)); q=base[:,None]+way0[:,None]*(L[:,None]*(s-s*s*.55))[...,None]+way1[:,None]*(L[:,None]*s*s*.62)[...,None]
            q=q*[side,1,1]+c; out.append(q)
    return np.concatenate(out)

if __name__=="__main__":
    corners=np.fromfile(LAB/"lab-corners.bin",np.uint32); (scalp(V,.011)*(EAR<.2)).astype(np.float32)[corners].tofile(LAB/"lab-scalp.bin")
