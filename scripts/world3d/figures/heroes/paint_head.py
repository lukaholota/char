"""Розпис голови: кольорові зони, шорсткість, губи, щетина, дрібний рельєф."""
import sys
from lab_write import *
from sculpt import ease
from noise import find_clouds, find_dots, find_noise
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
SIDE=int(sys.argv[1]); GRID="grid" in sys.argv
def blob(p,c,r): return np.exp(-(((p-np.array(c))/np.array(r))**2).sum(-1))

LIP_X=np.array([0,2.2,4.8,8,12,16,20,24,27])/1000
LIP_TOP=np.array([700.3,701.1,702.2,701.8,700.6,699.1,697.4,695.9,695.0])/1000
LIP_LOW=np.array([683.6,683.5,683.7,684.3,685.8,687.9,690.6,693.6,695.0])/1000

def crease(p,marks,wide,ends=.004):
    """Складка вздовж ламаної (x, y) на передній половині обличчя: 1 на дні, 0 осторонь."""
    m=np.array(marks,float); q=np.stack([np.abs(p[:,0]),p[:,1]],1); far=np.full(len(p),9.); at=np.zeros(len(p)); walk=np.r_[0,np.linalg.norm(np.diff(m,axis=0),axis=1).cumsum()]
    for a,b,start in zip(m[:-1],m[1:],walk): w=b-a; t=np.clip(((q-a)@w)/(w@w),0,1); d=np.linalg.norm(q-a-t[:,None]*w,axis=1); near=d<far; far=np.where(near,d,far); at=np.where(near,start+t*np.linalg.norm(w),at)
    return np.exp(-(far/wide)**2)*ease(0,ends,at)*ease(walk[-1],walk[-1]-ends,at)
def age(p,ear):
    """Зморшки старості: глибина в метрах. Молодим шар не додається зовсім."""
    x,y,z=p.T; ax=np.abs(x); front=ease(.05,.09,z)*(1-ear); wob=(find_clouds(p,.018,2,91)-.5)*.007+(find_clouds(p,.006,2,92)-.5)*.0016; deep=np.zeros(len(p))
    for k,(h,far_,by) in enumerate(((.7985,.030,.7),(.8065,.043,1.),(.8155,.046,.9),(.8255,.040,.7))): deep+=np.exp(-((y-h-wob-.10*ax*(.5-k*.2))/.00085)**2)*ease(far_,far_-.016,ax)*by*.00042*ease(.36,.56,find_clouds(p,.022,2,95+k)+.12)
    q=p+np.stack([0*x,wob*.35,0*x],1); fold=lambda marks,wide,by: crease(q,marks,wide)*by
    deep+=fold([(.0062,.7765),(.0072,.7850),(.0060,.7950)],.0010,.00062)
    deep+=fold([(.0165,.7300),(.0215,.7230),(.0260,.7130),(.0290,.7020),(.0300,.6930)],.0013,.00100)+fold([(.0275,.6880),(.0290,.6790),(.0280,.6690),(.0245,.6610)],.0011,.00070)
    for r,by in ((.0140,.00060),(.0185,.00042),(.0230,.00026)): deep+=fold([(.0323+r*np.sin(a)*1.35,.7685-r*np.cos(a)) for a in np.linspace(-1.05,1.0,8)],.0008,by)
    for a,long,by in ((.55,.015,.8),(.25,.019,1.),(-.03,.020,1.),(-.32,.019,.9),(-.62,.016,.7)): deep+=fold([(.0500+t*np.cos(a),.7665+t*np.sin(a)-t*t*6) for t in np.linspace(0,long,5)],.00065,.00050*by)
    for k in range(6): deep+=fold([(.0012+k*.0034,.7030),(.0016+k*.0038,.7085)],.00050,.00026)
    deep+=fold([(.044,.722),(.049,.708),(.050,.694),(.047,.682)],.0011,.00034)+fold([(.038,.727),(.043,.712),(.044,.698)],.0009,.00026); deep*=front
    for h in (.617,.603,.588): deep+=np.exp(-((y-h-wob*.8-.06*ax)/.0013)**2)*ease(.02,.05,z)*.0007
    paper=np.abs(find_clouds(p*[1,2.2,1.4],.0034,2,97)-.5)*2; return deep+ease(.16,0,paper)*.00013*front
def paint(job):
    p,n,ear,ao=job; s=p*[1,1,1]; s=np.stack([np.abs(p[:,0]),p[:,1],p[:,2]],1); x,y,z=p.T; ax=s[:,0]; up=n[:,1]
    tint=np.ones((len(p),3)); mul=lambda m,c: tint.__imul__(1+(np.array(c)-1)*np.clip(m,0,1)[:,None])
    front=ease(.02,.075,z); 
    # великі зони портретного живопису: чоло золотаве, середина тепла, низ прохолодний
    mul(ease(.775,.81,y)*front,(1.035,1.02,.95)); mul(blob(s,[.046,.728,.115],[.026,.020,.05]),(1.0,.82,.83)); mul(blob(p,[0,.731,.168],[.016,.016,.022]),(1.02,.81,.82))
    mul(blob(s,[.017,.7235,.15],[.007,.008,.012]),(.98,.76,.72)); mul(ease(.695,.665,y)*ease(.60,.635,y)*front,(.95,.965,.985)); mul(blob(p,[0,.652,.147],[.017,.013,.02]),(1.03,.90,.87))
    mul(blob(s,[.0325,.7670,.135],[.021,.0115,.02]),(.93,.80,.79)); mul(blob(s,[.020,.7660,.13],[.007,.006,.012]),(.95,.74,.72)); mul(blob(s,[.033,.7805,.135],[.018,.005,.018]),(.90,.80,.78))
    mul(blob(s,[.030,.7525,.13],[.016,.0055,.018]),(.93,.86,.90)); mul(ear*ease(.02,.0,np.abs(z-.03)*0),(1.02,.84,.80)); mul(ear*ease(.775,.80,y),(1.05,.80,.74))
    mul(blob(p,[0,.747,.166],[.0055,.02,.02]),(1.05,1.05,1.05)); mul(blob(s,[.055,.744,.10],[.016,.009,.03]),(1.05,1.05,1.04)); mul(ease(.625,.60,y),(.985,.97,.95))
    cloud=find_clouds(p,.03,3,3)-.5; fleck=find_clouds(p,.0045,3,11)-.5; tint*=1+cloud[:,None]*np.array([.05,.10,.11])+fleck[:,None]*np.array([.045,.07,.075])
    far,kind=find_dots(p,.0042,61); where=np.clip(blob(s,[.030,.742,.13],[.026,.013,.04])+blob(p,[0,.742,.16],[.016,.012,.03]),0,1); dots=ease(.34,.13,far)*ease(.60,.9,kind)*where; mul(dots*.62,(.72,.55,.44))
    top=np.interp(ax,LIP_X,LIP_TOP); low=np.interp(ax,LIP_X,LIP_LOW); wob=(find_clouds(p,.004,2,71)-.5)*.0010
    lips=ease(.0008,-.0009,y-top+wob)*ease(-.0012,.0012,y-low+wob)*ease(.0275,.0235,ax)*ease(.115,.125,z)
    ring=np.exp(-((y-top-.0008)/.0009)**2)*ease(.02,.012,ax)*ease(.12,.13,z); mul(ring*.8,(1.10,1.12,1.12))
    line=np.exp(-((y-.6952)/.0011)**2)*ease(.03,.026,ax)*ease(.115,.125,z); mul(np.maximum(line*.9,ease(.45,.25,ao)*ease(.03,.026,ax)*ease(.68,.69,y)*ease(.705,.70,y)*ease(.1,.12,z)),(.42,.26,.26))
    mul(lips*ease(.695,.700,y),(.86,.80,.80)); mul(lips*blob(p,[0,.6895,.15],[.013,.003,.05]),(1.10,1.10,1.10)); mul(lips*blob(p,[0,.6938,.15],[.02,.0016,.05]),(.84,.72,.72))
    hole=ease(.66,.46,ao)*blob(s,[.0085,.7255,.150],[.009,.008,.018])*1.7; deep=ease(.0065,.0045,np.abs(ax-.0085))*ease(.7215,.7235,y)*ease(.7325,.7285,y)*ease(.160,.156,z)*ease(.12,.13,z); mul(np.maximum(hole,deep),(.12,.06,.05))
    mul(ease(.45,.25,ao)*blob(s,[.0323,.7667,.13],[.017,.009,.02])*1.3,(1.0,.72,.68))
    
    if GRID:
        for c,k,e in ((x,.005,.00018),(y,.005,.00018)):
            d=np.abs((c/k+.5)%1-.5)*k; m=(d<e)&(z>.05); tint[m]*=.35
        m=(np.abs(y-.69)<.0003)&(z>.05); tint[m]=[1.8,.2,.2]; m=(np.abs(ax-.02)<.0003)&(z>.05); tint[m]=[.2,.4,1.8]
    nose=blob(p,[0,.730,.168],[.014,.013,.02]); oil=np.clip(blob(p,[0,.80,.145],[.034,.018,.04])*.6+nose+blob(p,[0,.748,.163],[.007,.02,.02])*.8+blob(s,[.052,.742,.108],[.015,.008,.03])*.7+blob(p,[0,.652,.147],[.012,.01,.02])*.4+blob(s,[.033,.777,.135],[.014,.003,.01])*.6,0,1)
    rough=(.54-oil*.16+fleck*.10)*(1-lips)+lips*(.40-.06*blob(p,[0,.689,.15],[.012,.004,.05]))
    waves=(find_clouds(p,.012,3,41)-.5)*.012; rise=np.interp(z,[.0,.03,.075,.13],[.745,.725,.705,.700]); beard=np.maximum(ease(.010,-.014,y-rise+waves)*ease(.012,.03,z)*ease(.622,.650,y+waves), ease(.033,.026,ax)*ease(.716,.711,y)*ease(.64,.66,y)*ease(.12,.135,z))*(1-ear)
    far,kind=find_dots(p,.00125,31); pore=ease(.46,.10,far)*(.35+.65*kind)*(.35+oil*.65)
    crease=np.abs(find_clouds(np.stack([p[:,0]*1.0+(y-.692)*p[:,0]*8,y*.18,z*.18],1),.0011,2,83)-.5)*2; height=((find_clouds(p,.005,3,5)-.5)*.00010-pore*.00005)*(1-lips)+lips*(np.clip(crease,0,.5)*.00022)
    aged=age(p,ear); return dict(age=-aged,tint=tint*.5,finish=np.stack([rough,lips,beard],1),height=height,pore=pore)

if __name__=="__main__":
    h=np.load(LAB/"head.npz"); _,q,_=load("head2"); t=tris(q); r=np.load(LAB/f"raster-{SIDE}.npz"); ok=r["who"]>=0; ring=t[r["who"][ok]]; b=r["share"][ok]
    take=lambda a: (a[ring[:,0]].T*(1-b.sum(1))+a[ring[:,1]].T*b[:,0]+a[ring[:,2]].T*b[:,1]).T
    p,n,ao,curv,ear=take(h["v"]),take(h["n"]),take(h["ao"]),take(h["curv"]),take(h["ear"])
    jobs=[(p[k],n[k],ear[k],ao[k]) for k in np.array_split(np.arange(len(p)),24)]
    with ProcessPoolExecutor(6) as pool: parts=list(pool.map(paint,jobs))
    L={k:np.concatenate([a[k] for a in parts]) for k in parts[0]}
    def image(v): 
        a=np.zeros((SIDE,SIDE)+v.shape[1:]); a[ok]=v; return a
    P=image(p)
    def tilt(height,shade):
        H=image(height); slope=[]
        for axis in (1,0):
            rise=(np.roll(H,-1,axis)-np.roll(H,1,axis))/2; step=np.linalg.norm(np.roll(P,-1,axis)-np.roll(P,1,axis),axis=-1)/2; safe=ok&np.roll(ok,1,axis)&np.roll(ok,-1,axis)&(step>1e-6)&(step<.004); slope.append(np.where(safe,rise/np.maximum(step,1e-6),0))
        return np.stack([.5-slope[0]*.5,.5+slope[1]*.5,shade],-1)
    normal=tilt(L["height"],1-image(L["pore"])*.5); aged=tilt(L["age"],1-np.clip(image(-L["age"])/.0010,0,1))
    thin=np.clip(ear*.95*ease(.3,.6,ao)+blob(np.stack([np.abs(p[:,0]),p[:,1],p[:,2]],1),[.017,.7235,.15],[.007,.008,.012])*.45*ease(.6,.8,ao),0,1)
    form=np.stack([np.clip(ao,0,1),np.clip(np.abs(curv)/1000/.3,0,1),thin],1)
    def save(name,a,quality=92):
        a=a.copy(); known=ok.copy()
        for _ in range(8):
            total=np.zeros_like(a); count=np.zeros(ok.shape)
            for axis,st in ((0,1),(0,-1),(1,1),(1,-1)): total+=np.roll(a*known[...,None],st,axis); count+=np.roll(known,st,axis)
            new=~known&(count>0); a[new]=total[new]/count[new][:,None]; known|=new
        a[~known]=a[ok].mean(0); Image.fromarray(np.round(np.clip(a,0,1)*255).astype(np.uint8)).save(LAB/f"lab-{name}.webp",quality=quality,method=2)
    save("tint",image(L["tint"])); save("finish",image(L["finish"])); save("normal",normal,95); save("form",image(form)); save("age",aged,95)
