"""Спільне для волосся: поверхня голови й плечей, лінія росту, корені, затінення; брови та вії."""
from lab_write import *
from sculpt import ease, find_eyes
from noise import find_clouds
from scipy.spatial import cKDTree
rng=np.random.default_rng(7); unit=lambda a: a/np.maximum(np.linalg.norm(a,axis=-1,keepdims=True),1e-9)
h=np.load(LAB/"head.npz"); V,N,EAR=h["v"],h["n"],h["ear"]; REF,Q,_=load("head2"); T=tris(Q)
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
HAIRLINE=np.array([[0,.833],[16,.835],[27,.838],[34,.832],[40,.818],[45,.803],[50,.788],[55,.772],[60,.755],[65,.741],[74,.740],[78,.757],[84,.780],[100,.782],[107,.772],[113,.750],[119,.722],[127,.701],[140,.691],[160,.687],[180,.689]])
def scalp(p,soft=.004):
    turn=np.degrees(np.arctan2(np.abs(p[...,0]),p[...,2]-.035)); wob=(find_clouds(p.reshape(-1,3),.012,2,19).reshape(p.shape[:-1])-.5)*.007+(find_clouds(p.reshape(-1,3),.004,2,23).reshape(p.shape[:-1])-.5)*.004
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
    d,i=cKDTree(REF[:,:2][FRONT]).query(np.stack([x,y],-1),k=4); w=1/(d+1e-5); w/=w.sum(-1,keepdims=True); j=np.flatnonzero(FRONT)[i]; mean=lambda a:(a[j]*w[...,None]).sum(-2); p=mean(V); p[...,:2]=np.stack([x,y],-1)+mean(V-REF)[...,:2]; return p,unit(mean(N))
FRONT=(V[:,2]>.06)&(N[:,2]>.05)&(EAR<.2)
BROW_AT=[0,.28,.58,.80,1]; BROW_X=[.0125,.0246,.0389,.0509,.0600]
def shade_brows(p):
    """Мʼяка тінь волосся на шкірі під бровою: без неї кожна волосина читається окремою рискою."""
    x=np.abs(p[:,0]); t=np.interp(x,BROW_X,BROW_AT); mid=np.interp(t,BROW_AT,[.7893,.7913,.7920,.7885,.7805]); half=np.interp(t,[0,.12,.45,.75,1],[.0034,.0046,.0044,.0032,.0016])
    return np.exp(-((p[:,1]-mid)/half)**2*1.3)*ease(.0095,.0190,x)*ease(.0620,.0500,x)*(p[:,2]>.06)
# count — волосин на брову; tall — висота смуги; long — довжина; wild — скільки волосин стирчать; jut — наскільки брова нависає над оком.
BROWS={"":dict(count=1620,tall=.85,long=1.,wild=.10,jut=0.),"-fine":dict(count=1310,tall=.66,long=.86,wild=.04,jut=0.),"-bushy":dict(count=1870,tall=1.3,long=1.45,wild=.18,jut=.0042),"-sparse":dict(count=540,tall=1.05,long=.66,wild=.20,jut=0.)}
def brows(kind="",points=5):
    """Нижня третина густа, догори рідшає; до скроні брова вужчає й кінчається кількома волосинами різної довжини. Коротші світліші волосини (under) закривають шкіру між довгими й розмивають край."""
    out,thick,tint=[],[],[]; c=BROWS[kind]; count=c["count"]; low=.0022 if c["tall"]>.8 else .0014; even=kind=="-fine"
    fatness,height,width=([.0014,.0042,.0050,.0044,.0024],[.0030,.0047,.0049,.0041,.0024],[.30,.90,1.,.80]) if even else ([.0010,.0052,.0048,.0028,.0010],[.0036,.0050,.0048,.0034,.0019],[.4,1,.85,.5])  # тонка брова рівна: згустки й хвиля читались як розрив
    for side in (1,-1):
        grid=np.linspace(0,1,400); fat=np.cumsum(np.interp(grid,[0,.16,.45,.75,1],fatness)); t=np.interp((np.arange(count)+rng.random(count))/count if even else rng.random(count),fat/fat[-1],grid); under=rng.random(count)<.42; mx=np.interp(t,BROW_AT,BROW_X); my=np.interp(t,[0,.28,.58,.80,1],[.7880,.7905,.7925,.7904 if even else .7902,.7842 if even else .7828])-low
        half=np.interp(t,[0,.12,.45,.75,1],height)*1.06*c["tall"]; v=-1.05+2.2*rng.beta(1.35,2.5,count)+rng.normal(0,.13+.13*under,count)+(0 if even else .22)*np.sin(t*41+side)*np.sin(t*17+2*side); up=np.clip((v+1)/2,0,1); stray=rng.random(count)<c["wild"]
        lean=np.interp(t,[0,.12,.35,.7,1],[50,32,14,-2,-20])-v*np.interp(t,[0,.3,1],[6,17,8])+rng.normal(0,np.where(stray,15,5)); L=np.interp(t,[0,.2,.7,1],[.0066,.0098,.0100,.0072])*c["long"]*(.62+rng.random(count)*.62+.30*stray-.25*ease(.80,1,t)*rng.random(count))*(1-.30*up)*np.where(under,.56,1.); r=np.radians(lean); s=np.linspace(0,1,points)[None]
        bend=np.radians(-22-16*(c["jut"]>0))*s; x=mx[:,None]+np.cos(r[:,None]+bend)*L[:,None]*s; y=(my+v*half)[:,None]+np.sin(r[:,None]+bend)*L[:,None]*s; p,n=onface(x*side,y)
        lift=(.0004+(.0011+.0008*stray[:,None])*np.sin(s*2.2)*(.4+rng.random((count,1))*.8)+c["jut"]*s*(1.6-.6*s)*(.35+rng.random((count,1))*.75))[...,None]; q=p+n*lift; q[:,0]-=n[:,0]*.0004; out.append(q)
        thick.append(np.interp(up,[0,.35,1],[.85,1.,.35])*np.interp(t,[0,.2,.8,1],width)*rng.uniform(.6,1.,count)*np.where(under,.8,1.)); tint.append(np.where(under,rng.uniform(.55,1.,count),rng.uniform(.1,.85,count)))
    return np.concatenate(out),np.concatenate(thick),np.concatenate(tint)
def lashes(points=7):
    """Корені під краєм повіки, прогин донизу й завиток; кінчики сходяться в нерівні пучки, до зовнішнього кутка довші."""
    out,thick=[],[]
    for e in find_eyes():
        c,r=np.array(e["center"]),e["radius"]; side=np.sign(c[0]); d=np.linalg.norm(V-c,axis=1); m=(d<r*1.22)&(V[:,2]>c[2]); p=V[m]-c; a=np.arctan2(p[:,1],p[:,0]*side); flat=np.hypot(p[:,0],p[:,1]); bins=np.linspace(-np.pi,np.pi,73); rim=[]
        for lo,hi in zip(bins[:-1],bins[1:]):
            k=np.flatnonzero((a>=lo-.05)&(a<hi+.05)); 
            if len(k): j=k[flat[k].argmin()]; rim.append(((lo+hi)/2,p[j,0]*side,p[j,1],p[j,2]))
        rim=np.array(rim); ra,rp=rim[:,0],rim[:,1:]; 
        rp=np.median(np.stack([np.roll(rp,k,0) for k in range(-1,2)]),0)
        for _ in range(3): rp=(np.roll(rp,1,0)+2*rp+np.roll(rp,-1,0))/4
        for upper,count,length,rows,clumps in ((1,150,.0086,.0007,46),(0,58,.0040,.0004,30)):
            u=(np.arange(count)+rng.random(count))/count; turn=np.radians(np.linspace(*((158,7) if upper else (-140,-14)),200)); walk=np.r_[0,np.hypot(*(np.diff(np.interp(turn,ra,rp[:,k])) for k in (0,1))).cumsum()]; ang=np.interp(u*walk[-1],walk,turn); base=np.stack([np.interp(ang,ra,rp[:,k]) for k in range(3)],1)
            base[:,1]+=(1 if upper else -1)*rng.random(count)*rows; base[:,2]+=.0001
            seats=np.sort(rng.random(clumps)); mine=np.abs(u[:,None]-seats[None]).argmin(1); pull=(seats[mine]-u)*walk[-1]*rng.uniform(.35,.85,count)
            fan=np.interp(u,[0,.5,1],[-.30,.10,.85])+rng.normal(0,.05,count); L=length*np.interp(u,[0,.25,.6,.85,1],[.50,.74,.95,1.08,.86])*rng.uniform(.80,1.08,count); s=np.linspace(0,1,points)[None,:]
            dip,curl=(-.42,.95) if upper else (-.35,-.30); way0=unit(np.stack([fan*.7,np.full(count,dip),np.full(count,1.)],1)); way1=unit(np.stack([fan,curl+rng.normal(0,.10,count),np.full(count,.62)],1))
            q=base[:,None]+way0[:,None]*(L[:,None]*(s-s*s*.62))[...,None]+way1[:,None]*(L[:,None]*s*s*.70)[...,None]; q[:,:,0]+=pull[:,None]*s**1.5
            out.append(q*[side,1,1]+c); thick.append((.62 if upper else .16)*np.interp(u,[0,.2,.7,1],[.45,.8,1.1,1.])*rng.uniform(.75,1.15,count))
    return np.concatenate(out),np.concatenate(thick)

if __name__=="__main__":
    corners=np.fromfile(LAB/"lab-corners.bin",np.uint32); np.maximum(scalp(V-[0,.004,0],.012)*(EAR<.2),.52*shade_brows(REF)).astype(np.float32)[corners].tofile(LAB/"lab-scalp.bin")
