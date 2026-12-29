"""Розпис голови: кольорові зони, шорсткість, губи, щетина, дрібний рельєф."""
import sys
from lab_write import *
from sculpt import ease
from noise import find_clouds, find_dots, find_noise
from scipy.interpolate import CubicSpline
from PIL import Image
from concurrent.futures import ProcessPoolExecutor
SIDE=int(sys.argv[1]); TAKEN=.35; PORES=.014; FOLDS=.012; GRID="grid" in sys.argv
def blob(p,c,r): return np.exp(-(((p-np.array(c))/np.array(r))**2).sum(-1))

# Усі мітки стоять на середньому обличчі ICT: розгортка спільна, тож вони лягають на будь-які риси.
LIP_X=np.array([0,2.6,5.2,8,12.8,17.8,21.5,24.5,26.4])/1000
LIP_TOP=np.array([703.2,703.9,704.6,704.2,702.6,700.4,697.9,695.2,693.3])/1000
LIP_LOW=np.array([681.6,681.7,682.0,682.4,683.7,685.9,688.6,691.4,693.1])/1000

MUSTACHE_X=np.array([0,6,12,18,24,30,36])/1000
MUSTACHE_TOP=np.array([711.5,713.5,713,709.5,703.5,696.5,689])/1000

def crease(p,marks,wide,ends=.004):
    """Складка вздовж ламаної (x, y) на передній половині обличчя: 1 на дні, 0 осторонь."""
    m=np.array(marks,float); long=np.r_[0,np.linalg.norm(np.diff(m,axis=0),axis=1).cumsum()]; m=CubicSpline(long,m)(np.linspace(0,long[-1],len(m)*3)); q=np.stack([np.abs(p[:,0]),p[:,1]],1); far=np.full(len(p),9.); at=np.zeros(len(p)); walk=np.r_[0,np.linalg.norm(np.diff(m,axis=0),axis=1).cumsum()]
    for a,b,start in zip(m[:-1],m[1:],walk): w=b-a; t=np.clip(((q-a)@w)/(w@w),0,1); d=np.linalg.norm(q-a-t[:,None]*w,axis=1); near=d<far; far=np.where(near,d,far); at=np.where(near,start+t*np.linalg.norm(w),at)
    # вузьке дно й пологі береги: сама лише вузька риска читається як слід олівця
    broken=.55+.9*np.clip(find_clouds(p,.007,2,131)-.2,0,.6); return (.55*np.exp(-(far/wide)**2)+.45*np.exp(-(far/(wide*3.6))**2))*broken*ease(0,ends*1.6,at)*ease(walk[-1],walk[-1]-ends*1.6,at)
def age(p,ear):
    """Зморшки старості: глибина в метрах. Молодим шар не додається зовсім."""
    x,y,z=p.T; ax=np.abs(x); front=ease(.05,.09,z)*(1-ear); wob=(find_clouds(p,.018,2,91)-.5)*.007+(find_clouds(p,.006,2,92)-.5)*.0016; deep=np.zeros(len(p))
    for k,(h,far_,by) in enumerate(((.8035,.030,.7),(.8110,.043,1.),(.8195,.046,.9),(.8290,.040,.7))): d=y-h-wob-.10*ax*(.5-k*.2)-(find_clouds(p,.03,1,110+k)-.5)*.007; deep+=(.6*np.exp(-(d/.0010)**2)+.4*np.exp(-(d/.0034)**2))*ease(far_,far_-.016,ax)*by*.00036*ease(.36,.56,find_clouds(p,.022,2,95+k)+.12)
    q=p+np.stack([0*x,wob*.35,0*x],1); fold=lambda marks,wide,by: crease(q,marks,wide)*by
    deep+=fold([(.0062,.7815),(.0072,.7905),(.0060,.8005)],.0010,.00062)
    deep+=fold([(.0185,.7270),(.0222,.7195),(.0260,.7110),(.0295,.7020),(.0318,.6940)],.0024,.00070)+fold([(.0275,.6880),(.0290,.6790),(.0280,.6690),(.0245,.6610)],.0020,.00042)
    for r,by in ((.0140,.00030),(.0185,.00024),(.0230,.00016)): deep+=fold([(.0348+r*np.sin(a)*1.35,.7665-r*np.cos(a)) for a in np.linspace(-1.05,1.0,8)],.0011,by)
    for a,long,by in ((.55,.015,.8),(.25,.019,1.),(-.03,.020,1.),(-.32,.019,.9),(-.62,.016,.7)): deep+=fold([(.0520+t*np.cos(a),.7650+t*np.sin(a)-t*t*6) for t in np.linspace(0,long,5)],.00065,.00050*by)
    for k in range(6): deep+=fold([(.0012+k*.0034,.7030),(.0016+k*.0038,.7085)],.00050,.00026)
    deep+=fold([(.044,.722),(.049,.708),(.050,.694),(.047,.682)],.0018,.00026)+fold([(.038,.727),(.043,.712),(.044,.698)],.0016,.00020); deep*=front
    for k,h in enumerate((.622,.600)): deep+=np.exp(-((y-h-wob*1.5-.06*ax)/.0055)**2)*ease(.02,.05,z)*.00035*ease(.42,.62,find_clouds(p,.016,2,120+k))
    paper=np.abs(find_clouds(p*[1,2.2,1.4],.0034,2,97)-.5)*2; return deep+ease(.16,0,paper)*.00009*front
def paint_zones(p,s,ear,front):
    """Великі зони портретного живопису: чоло золотаве, щоки, ніс і вуха тримають кров, щелепа прохолодна."""
    x,y,z=p.T; tint=np.ones((len(p),3)); mul=lambda m,c: tint.__imul__(1+(np.array(c)-1)*np.clip(m,0,1)[:,None]); sway=(find_clouds(p,.018,2,3)-.5)*.010+(find_clouds(p,.055,1,157)-.5)*.035; q=s+np.stack([sway,(find_clouds(p,.055,1,163)-.5)*.035,0*sway],1); flush=.65+.7*find_clouds(p,.07,1,167)  # ліва й права щоки не близнюки
    mul(ease(.752,.832,y+sway)*np.maximum(front,ease(.80,.85,y)),(.965,.935,.868)); mul(blob(q-np.stack([0*x,(s[:,0]-.045)*.35,0*x],1),[.046,.731,.11],[.040,.032,.06])*flush,(.975,.90,.885)); mul(blob(p,[0,.731,.168],[.021,.021,.028]),(.985,.885,.875))
    mul(blob(s,[.0160,.7215,.150],[.006,.008,.012]),(.98,.86,.84)); mul(ease(.705,.655,y+sway)*ease(.60,.635,y)*front,(1.005,.967,.972)); mul(blob(p,[0,.652,.147],[.022,.018,.026]),(1.0,.93,.91))
    mul(ear,(1.015,.85,.815)); mul(ear*ease(.775,.80,y),(1.0,.94,.92)); mul(blob(p,[0,.747,.166],[.0055,.02,.02]),(1.05,1.05,1.02)); mul(blob(s,[.055,.744,.10],[.016,.009,.03]),(1.04,1.03,1.0)); mul(ease(.625,.60,y),(.985,.96,.93)); return tint
def paint_pigment(p,s):
    """Ластовиння там, куди лягає сонце: перенісся, вилиці, трохи чоло."""
    tint=np.ones((len(p),3)); where=np.clip(blob(s,[.032,.744,.13],[.030,.017,.045])+blob(p,[0,.744,.16],[.018,.014,.03])+blob(p,[0,.80,.145],[.045,.018,.05])*.3,0,1)
    for size,seed,by in ((.0030,61,.34),(.0052,67,.30)): far,kind=find_dots(p,size,seed); tint*=1+(np.array([.74,.58,.47])-1)*(ease(.46,.12,far)*ease(.35,.95,kind)*where*by)[:,None]
    far,kind=find_dots(p,.0105,73); far=far+(find_clouds(p,.003,2,79)-.5)*.5; sun=np.clip(blob(s,[.052,.752,.10],[.034,.030,.05])+blob(p,[0,.805,.14],[.055,.022,.05])*.7,0,1); tint*=1+(np.array([.80,.68,.60])-1)*(ease(.34,.10,far)*ease(.60,.85,kind)*sun*.6)[:,None]  # поодинокі нерівні плями від сонця
    return tint
def read_strands(name):
    from binary_pack import read_pack
    facts,unpack=read_pack(Path(__file__).resolve().parents[4]/f"public/world3d/figures/strands/{name}.bin"); root=unpack("roots").reshape(-1,3)*facts["spotStep"]; return root,unpack("steps").reshape(facts["count"],-1,3)*facts["spotStep"]
def smear_noise(P,ok,way,reach=.0036,steps=9):
    """Шум, розтягнутий уздовж росту волосся: рівномірне 0–1, штрих завширшки один тексель."""
    from scipy.ndimage import gaussian_filter, map_coordinates
    from scipy.stats import norm
    across,down=(np.where(ok[...,None],(np.roll(P,-1,a)-np.roll(P,1,a))/2,0) for a in (1,0)); dot=lambda a,b:(a*b).sum(-1); aa,ad,dd=dot(across,across),dot(across,down),dot(down,down); wa,wd=dot(way,across),dot(way,down); det=np.maximum(aa*dd-ad*ad,1e-16)
    flow=np.stack([(wd*aa-wa*ad)/det,(wa*dd-wd*ad)/det])*reach/steps; flow*=np.minimum(1,2/np.maximum(np.linalg.norm(flow,axis=0),1e-9)); noise=gaussian_filter(np.random.default_rng(211).normal(size=ok.shape),.45); total=noise.copy()
    for side in (1,-1):
        spot=np.stack(np.mgrid[:SIDE,:SIDE]).astype(float)
        for _ in range(steps): spot+=side*np.stack([map_coordinates(f,spot,order=0,mode="nearest") for f in flow]); total+=map_coordinates(noise,spot,order=1,mode="nearest")
    return norm.cdf(total/total[ok].std())
def find_seat(P,ok,name,near,limit,closing):
    """Де росте волосся: тексели, поверхня, відстань до коренів, суцільна пляма і напрям росту.

    P — поверхня справжньої голови, на якій росло волосся: від середнього обличчя вона відходить на 4–6 мм."""
    from scipy.ndimage import binary_closing, binary_fill_holes
    from scipy.spatial import cKDTree
    root,steps=read_strands(name); run=steps[:,:3].sum(1); k=np.flatnonzero(ok&near); p=P.reshape(-1,3)[k]; far,who=cKDTree(root).query(p,k=10,workers=2); far=far.mean(1); way=np.zeros(P.shape); mean=run[who].mean(1); way.reshape(-1,3)[k]=mean/np.maximum(np.linalg.norm(mean,axis=1,keepdims=True),1e-9)
    seat=np.zeros(ok.shape,bool); seat.reshape(-1)[k]=far<=limit; seat=binary_fill_holes(binary_closing(np.pad(seat,24),iterations=closing))[24:-24,24:-24].reshape(-1)[k]; return k,p,far,seat,way
def find_brow(p,name,reach=(.0026,.0011),tail=(.052,.041),start=(-1,0)):
    """Наскільки точка шкіри лежить під бровою: суцільна мʼяка пляма, на якій волосини лише дають рваний край."""
    from scipy.spatial import cKDTree
    root,steps=read_strands(name); hairs=np.concatenate([root[:,None],root[:,None]+np.cumsum(steps,1)],1).reshape(-1,3); out=np.zeros(len(p)); near=np.flatnonzero((p[:,1]>.768)&(p[:,1]<.80)&(p[:,2]>.10))
    out[near]=ease(*start,np.abs(p[near,0]))*ease(*tail,np.abs(p[near,0]))*ease(*reach,cKDTree(hairs).query(p[near],k=14)[0].mean(1)); return out
def paint_beard(P,ok,name,near):
    """Під бородою суцільні штрихи; на останніх 16 мм вони рідшають у цятки щетини, а не в градієнт. Межа блукає на 2–6 мм, над нею лишаються поодинокі цятки."""
    from scipy.ndimage import gaussian_filter
    from scipy.spatial import cKDTree
    k,p,_,seat,way=find_seat(P,ok,name,near,.0019,16); away=cKDTree(p[seat]).query(p,workers=2)[0]-cKDTree(p[~seat]).query(p,workers=2)[0]
    field,held=np.zeros(ok.shape),np.zeros(ok.shape); field.reshape(-1)[k]=away; held.reshape(-1)[k]=1; calm=(gaussian_filter(field,8)/np.maximum(gaussian_filter(held,8),1e-6)).reshape(-1)[k]; away=away+(calm-away)*ease(.030,.044,np.abs(p[:,0]))
    away=away+(find_clouds(p,.012,2,219)-.5)*.010; left=np.clip((.008-away)/.016,0,1); few=np.maximum(left,.17*ease(.020,.006,away)); far,kind=find_dots(p*[1,.6,.8],.0011,217); dots=ease(.68,.34,far)*ease(-.05,.12,few-kind)*(.45+.4*left)
    out=np.zeros(ok.shape); out.reshape(-1)[k]=np.maximum(ease(.35,1,left)*(.72+.28*smear_noise(P,ok,way).reshape(-1)[k]),dots); return out
def paint(job):
    p,n,ear,ao,cave,taken=job; skin,pores,folds,sure=taken; s=p*[1,1,1]; s=np.stack([np.abs(p[:,0]),p[:,1],p[:,2]],1); x,y,z=p.T; ax=s[:,0]; up=n[:,1]
    tint=np.ones((len(p),3)); mul=lambda m,c: tint.__imul__(1+(np.array(c)-1)*np.clip(m,0,1)[:,None])
    front=ease(.02,.075,z); 
    tint*=paint_zones(p,s,ear,front)*paint_pigment(p,s)
    part=sure*TAKEN*(.6+.8*find_clouds(p,.05,2,151)); skin=skin/skin.mean(1,keepdims=True)**.6; tint=tint**(1-part[:,None])*skin**part[:,None]
    seam=np.interp(z,[.0,.07],[.642,.612]); neck=ease(seam+.045,seam,y); tint+=(1-tint)*neck[:,None]  # низ шиї — рівний тон, з якого починається тіло
    fleck=find_clouds(p,.0045,3,11)-.5
    mul(blob(s-np.stack([0*x,(ax-.034)*.12,0*x],1),[.034,.7765,.14],[.026,.0085,.03])*(.75+.5*find_clouds(p,.012,2,181)),(.945,.93,.915))  # під бровою шкіра не світліша за чоло
    mul(blob(s,[.0348,.7650,.137],[.021,.0115,.02]),(1.0,.93,.92)); mul(blob(s,[.0195,.7622,.136],[.006,.005,.012]),(.86,.70,.68)); mul(blob(s,[.0315,.7515,.135],[.021,.0085,.02])*(.7+.6*find_clouds(p,.009,2,191)),(.70,.66,.76)); mul(blob(s,[.0348,.7690,.137],[.022,.0070,.02]),(.80,.72,.71)); mul(blob(s,[.0125,.752,.14],[.006,.012,.02]),(.82,.76,.78))
    live=(1-ear*.5)*(1-neck); away,deep=find_dots(p,.0024,221); pit=ease(.42,.12,away)*ease(.15,.9,deep)*np.clip(.25+blob(s,[.046,.722,.11],[.030,.030,.05])+blob(p,[0,.733,.168],[.020,.020,.03])*.7,0,1)*(1-blob(s,[.0348,.7650,.137],[.022,.014,.02])*.9); tint*=(1+((find_clouds(p,.013,2,171)-.5)*.22+(find_clouds(p,.0065,2,173)-.5)*.24+(find_clouds(p,.0026,2,177)-.5)*.24-pit*.10)*live)[:,None]*np.ones(3)
    blood=np.clip((find_clouds(p,.016,3,193)-.52)*3.2,0,1)*np.clip(.35+blob(s,[.046,.731,.11],[.040,.034,.06])+blob(p,[0,.735,.168],[.02,.02,.03])*.8+blob(p,[0,.655,.147],[.03,.02,.03])*.6,0,1)*live; mul(blood*.8,(1.0,.83,.80))
    sallow=np.clip((find_clouds(p,.024,2,197)-.5)*2.6,0,1)*live; mul(sallow*.55,(.93,.90,.81))
    far,kind=find_dots(p,.0062,199); far=far+(find_clouds(p,.0018,2,201)-.5)*.5; mul(ease(.30,.08,far)*ease(.72,.9,kind)*live*.40,(.84,.74,.70))
    for h,wide in ((.8035,.028),(.8110,.040),(.8195,.043)): mul(np.exp(-((y-h-(find_clouds(p,.018,2,91)-.5)*.007)/.0011)**2)*ease(wide,wide-.016,ax)*front*.22,(.76,.64,.60))
    mul(crease(p,[(.0185,.7270),(.0222,.7195),(.0260,.7110),(.0295,.7020),(.0318,.6940)],.0022)*front*.6,(.70,.56,.53))
    for spot,wide,dark in (([-.0455,.7085],.00085,.55),([.0265,.6690],.00065,.45),([.0490,.7815],.00075,.40)): d=np.hypot(x-spot[0],y-spot[1]); mul(np.exp(-(d/wide)**4)*(z>.04)*dark,(.55,.40,.34))
    top=np.interp(ax,LIP_X,LIP_TOP); low=np.interp(ax,LIP_X,LIP_LOW); wob=(find_clouds(p,.004,2,71)-.5)*.0010
    lips=ease(.0019,-.0024,y-top+wob*2)*ease(-.0024,.0030,y-low+wob*2)*ease(.0278,.0215,ax)*ease(.115,.125,z)
    ring=np.exp(-((y-top-.0008)/.0009)**2)*ease(.02,.012,ax)*ease(.12,.13,z); mul(ring*.3,(1.10,1.12,1.12))
    line=np.exp(-((y-.6941)/.0006)**2)*ease(.0285,.0255,ax)*ease(.115,.125,z); mul(np.maximum(line*.6*ease(.0275,.0225,ax),ease(.30,.14,ao)*ease(.03,.026,ax)*ease(.688,.691,y)*ease(.699,.6965,y)*ease(.1,.12,z)),(.50,.30,.30))
    mul(lips*ease(.693,.698,y),(.96,.86,.88)); mul(lips*blob(p,[0,.6880,.15],[.013,.003,.05]),(1.04,1.04,1.04)); mul(lips*np.exp(-((y-.6938)/.0046)**2),(.70,.55,.55))  # до лінії рота губа темнішає
    hole=ease(.66,.46,ao)*blob(s,[.0076,.7185,.152],[.0075,.006,.012])*1.7*ease(.02,.35,cave); mul(hole,(.48,.32,.29))
    mul(ease(.30,.85,cave),(.28,.17,.15))
    mul(ease(.45,.25,ao)*blob(s,[.0348,.7647,.135],[.018,.009,.02])*1.3,(1.0,.72,.68))
    
    if GRID:
        for c,k,e in ((x,.005,.00018),(y,.005,.00018)):
            d=np.abs((c/k+.5)%1-.5)*k; m=(d<e)&(z>.05); tint[m]*=.35
        m=(np.abs(y-.69)<.0003)&(z>.05); tint[m]=[1.8,.2,.2]; m=(np.abs(ax-.02)<.0003)&(z>.05); tint[m]=[.2,.4,1.8]
    nose=blob(p,[0,.730,.168],[.014,.013,.02])*.3+blob(p,[0,.7265,.178],[.006,.0055,.012])*.4; oil=np.clip(blob(p,[0,.80,.145],[.034,.018,.04])*.6+nose+blob(p,[0,.748,.163],[.007,.02,.02])*.35+blob(s,[.052,.742,.108],[.015,.008,.03])*.7+blob(p,[0,.652,.147],[.012,.01,.02])*.4+blob(s,[.0355,.7765,.138],[.014,.003,.01])*.6,0,1)
    lid=blob(s,[.0348,.7650,.137],[.020,.011,.02]); far,kind=find_dots(p,.00125,31); pore=ease(.46,.10,far)*(.35+.65*kind)*np.clip(.38+oil*.70+blob(s,[.034,.722,.13],[.022,.022,.04])*.60,0,1)*(1-lid*.8)
    matte=(blob(s,[.052,.715,.10],[.024,.030,.05])+blob(s,[.0125,.738,.15],[.006,.014,.025])+blob(s,[.029,.7515,.135],[.024,.010,.03])+ease(.668,.650,y))*(1-oil); rough=(.63-oil*.32+np.clip(matte,0,1)*.07-lid*.03+pore*.16+fleck*.12-np.clip(pores/.008,-1,1)*.06+ear*.03+cave*.4)*(1-lips)+lips*(.42-.08*blob(p,[0,.689,.15],[.014,.005,.05])+.45*np.maximum(line,ease(.6,.3,ao)))
    rough+=(.56-rough)*neck
    beard=(1-ear)*(1-ease(.0024,-.0012,y-top+wob)*ease(-.0014,.0016,y-low+wob)*ease(.0285,.0255,ax)*ease(.115,.125,z))*(1-ease(.709,.719,y)*ease(.044,.022,ax)*ease(.10,.12,z))
    cracks=np.abs(find_clouds(np.stack([p[:,0]*1.0+(y-.692)*p[:,0]*8,y*.18,z*.18],1),.0011,2,83)-.5)*2; tint*=1-(pore*.30)[:,None]*np.array([.92,1,1]); tint*=1+(fleck*np.clip((tint[:,0]/tint[:,1]-1)*5,0,1)*(1-lips))[:,None]*np.array([.02,-.08,-.07]); height=((find_clouds(p,.005,3,5)-.5)*.00034+(find_clouds(p*[1.5,1,1.2],.0020,2,7)-.5)*.00008*(1-lid*.7)-pore*.00030*(1-sure*.35)-pit*.00017+pores*PORES)*(1-lips)+lips*(np.clip(cracks,0,.5)*.00034)
    lines=age(p,ear); height-=lines*.32*np.clip(blob(s,[.050,.760,.11],[.030,.018,.05])+blob(s,[.024,.722,.14],[.012,.014,.03])*.6,0,1)  # дрібні зморшки біля очей і носа має й молодий
    aged=lines+folds*FOLDS*ease(.05,.09,z)*(1-ear); return dict(age=-aged,tint=tint*.5,finish=np.stack([rough,beard,lips],1),height=height,pore=pore)

def blur(a,t,times):
    """Край ніздрі інакше йде зубцями по трикутниках."""
    for _ in range(times):
        total,count=a*2,np.full(len(a),2.)
        for i in range(3): np.add.at(total,t[:,i],a[t[:,i-1]]+a[t[:,i-2]]); np.add.at(count,t[:,i],2)
        a=total/count
    return a
def find_nostrils(v,n,plain,t):
    """Точка всередині ніздрі, якщо стінка носа є з обох боків і згори."""
    import trimesh
    near=np.flatnonzero((np.abs(plain[:,0])<.024)&(plain[:,1]>.718)&(plain[:,1]<.752-.014*(np.abs(plain[:,0])>.015))&(plain[:,2]>.095)); ray=trimesh.ray.ray_pyembree.RayMeshIntersector(trimesh.Trimesh(v,t,process=False)); inside=np.ones(len(near))
    for way,reach in (((1,0,0),.016),((-1,0,0),.016),((0,1,.25),.024)):
        way=np.array(way,float); way/=np.linalg.norm(way); at=v[near]+n[near]*.0003; far=np.full(len(near),9.); spot,who,_=ray.intersects_location(at,np.repeat(way[None],len(near),0),multiple_hits=False); far[who]=np.linalg.norm(spot-at[who],axis=1); inside*=far<reach
    out=np.zeros(len(v)); out[near]=inside; print("ніздрі, вершин",int(inside.sum())); return blur(out,t,3)

if __name__=="__main__":
    h=np.load(LAB/"head.npz"); raw,q,_=load("head2"); t=tris(q); r=np.load(LAB/f"raster-{SIDE}.npz"); ok=r["who"]>=0; ring=t[r["who"][ok]]; b=r["share"][ok]
    take=lambda a: (a[ring[:,0]].T*(1-b.sum(1))+a[ring[:,1]].T*b[:,0]+a[ring[:,2]].T*b[:,1]).T
    p,at,n,ao,curv,ear=take(raw),take(h["v"]),take(h["n"]),take(h["ao"]),take(h["curv"]),take(h["ear"])
    deep=take(find_nostrils(h["v"],h["n"],raw,t)); side=np.abs(p)*[1,1,1]; ao=ao+(1-ao)*np.clip(.6*blob(side,[.038,.771,.132],[.032,.019,.035])*1.4+.55*blob(side,[.0205,.7790,.136],[.0085,.0085,.02]),0,.85); ao=ao*(1-.72*ease(.25,.8,deep))
    skin_file=LAB/f"skin-taken-{SIDE}.npz"; z=np.load(skin_file) if skin_file.exists() else {}; print("перенесена шкіра:",bool(z)); none=np.zeros(len(p)); skin,pores,folds,sure=(z[k].astype(float) if k in z else d for k,d in (("skin",np.ones((len(p),3))),("pores",none),("folds",none),("sure",none)))
    jobs=[(p[k],n[k],ear[k],ao[k],deep[k],(skin[k],pores[k],folds[k],sure[k])) for k in np.array_split(np.arange(len(p)),24)]
    with ProcessPoolExecutor(int(os.environ.get("HERO_WORKERS",6))) as pool: parts=list(pool.map(paint,jobs))
    L={k:np.concatenate([a[k] for a in parts]) for k in parts[0]}
    def image(v): 
        a=np.zeros((SIDE,SIDE)+v.shape[1:]); a[ok]=v; return a
    P=image(at); finish=image(L["finish"]); high=image(p)[...,1]
    # G — борода й густі брови, B — губи й тонкі брови: зелений у WebP лишається різким, синій розмивається вдвічі
    finish[...,1]=finish[...,1]*paint_beard(P,ok,"beard-short",(high>.59)&(high<.79))+image(find_brow(p,"brows")); finish[...,2]+=image(find_brow(at,"brows-fine",(.0013,.0004),(.0625,.0520),(.010,.022)))  # волосини лежать на зведеній голові (at), а не на сирій: інакше пляма зсунута на 4 мм
    def tilt(height,shade):
        H=image(height); slope=[]
        for axis in (1,0):
            rise=(np.roll(H,-1,axis)-np.roll(H,1,axis))/2; step=np.linalg.norm(np.roll(P,-1,axis)-np.roll(P,1,axis),axis=-1)/2; safe=ok&np.roll(ok,1,axis)&np.roll(ok,-1,axis)&(step>1e-6)&(step<.004); slope.append(np.where(safe,rise/np.maximum(step,1e-6),0))
        return np.stack([.5-slope[0]*.5,.5+slope[1]*.5,shade],-1)
    normal=tilt(L["height"],1-image(L["pore"])*.5); relief=LAB/f"relief-{SIDE}.npz"
    if relief.exists(): extra=np.load(relief); turn=extra["slope"]*extra["known"][...,None]/1.7*.5; normal[...,0]-=turn[...,0]; normal[...,1]+=turn[...,1]  # зморшки зі скульптур, шейдер множить нахил на 1.7
    aged=tilt(L["age"],1-np.clip(image(-L["age"])/.0015,0,1))
    thin=np.clip(ear*.95*ease(.3,.6,ao)+blob(np.stack([np.abs(p[:,0]),p[:,1],p[:,2]],1),[.0160,.7215,.15],[.007,.008,.012])*.45*ease(.6,.8,ao),0,1)
    form=np.stack([np.clip(ao,0,1),np.clip(np.abs(curv)/1000/.3,0,1),thin],1)
    def save(name,a):
        a=a.copy(); known=ok.copy()
        for _ in range(8):
            total=np.zeros_like(a); count=np.zeros(ok.shape)
            for axis,st in ((0,1),(0,-1),(1,1),(1,-1)): total+=np.roll(a*known[...,None],st,axis); count+=np.roll(known,st,axis)
            new=~known&(count>0); a[new]=total[new]/count[new][:,None]; known|=new
        a[~known]=a[ok].mean(0); Image.fromarray(np.round(np.clip(a,0,1)*255).astype(np.uint8)).save(LAB/f"lab-{name}.webp",lossless=True,method=2)
    save("tint",image(L["tint"])); save("finish",finish); save("normal",normal); save("form",image(form)); save("age",aged)
