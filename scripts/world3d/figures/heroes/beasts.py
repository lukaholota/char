"""Голови звірів: форма з готових моделей (take_beast.py), повіки, шия, роги, грива й маска хутра свої.

Маска: 0 — світле хутро, .5 — колір, який обрав гравець, 1 — темне.
"""
import io
from PIL import Image
from scipy.interpolate import RegularGridInterpolator
from features import *
from dragon import ball,blend,cone,surface_nets
from dragon import hands as cut_talons
STEP=.0018; COARSE=3; LID=.0034
GRID=6*.07/TAU
PELT,KERATIN=21,22

class Eye:
    """Око й щілина повік: front — куди дивиться отвір, up — нахил щілини, wide/high/low — її межі в частках радіуса."""
    def __init__(s,center,radius,front,up,wide,high,low,reach=np.inf):
        s.reach=reach; s.c,s.r=np.array(center),radius; s.front=unit(np.array(front,float)); u=np.array(up,float); s.up=unit(u-s.front*(u@s.front)); s.side=np.cross(s.up,s.front); s.wide,s.high,s.low=wide,high,low
    def list_eyes(s): return [{"center":[k*s.c[0],s.c[1],s.c[2]],"radius":s.r} for k in (1,-1)]
    def look(s,p):
        w=np.stack([np.abs(p[...,0]),p[...,1],p[...,2]],-1)-s.c; l=np.linalg.norm(w,axis=-1); n=np.maximum(l,1e-6); return w@s.side/n,w@s.up/n,l,w@s.front
    def measure_gap(s,p):
        """Менше нуля — всередині щілини."""
        a,h,l,before=s.look(p); arch=np.sqrt(np.maximum(1-(a/s.wide)**2,0)); return np.maximum(np.maximum(np.maximum(h-arch*s.high,-h-arch*s.low),np.abs(a)-s.wide),-before)*s.r
    def cut(s,p,d):
        _,_,l,_=s.look(p); shell=l-s.r-LID; d=np.maximum(d,-(shell-.0008)); d=blend(d,shell,.005); d=np.maximum(d,-np.maximum(np.maximum(s.measure_gap(p),-(l-s.r*.70)),l-s.r*s.reach)); return np.maximum(d,-(l-s.r*1.02))
    def hold_lids(s,p): _,_,l,_=s.look(p); return (np.abs(s.measure_gap(p))<.0009)*(l>s.r*.95)*(l<s.r*1.35)*0b110

class Sculpture:
    def __init__(s,name,place):
        made=np.load(Path(__file__).with_name(f"{name}-head.npz")); v=made["v"].astype(float); image=Image.open(io.BytesIO(made["image"].tobytes())); s.image=np.asarray(image.convert("L"),float)/255; r,_,blue=np.moveaxis(np.asarray(image.convert("RGB"),float),-1,0); s.yellow=(r-blue)/np.maximum(r,12)
        _,first,same=np.unique(v.round(5),axis=0,return_index=True,return_inverse=True); same=same.reshape(-1); f=made["f"].astype(int); whole=same[f]; ok=(whole[:,0]!=whole[:,1])&(whole[:,1]!=whole[:,2])&(whole[:,0]!=whole[:,2])
        s.uv=made["uv"]; s.f=f[ok]; s.v=place(v); c=split(Cloth(s.v[first],s.v[first][:,:2],whole[ok]),2); s.smooth=(c.v,c.f)
    def read_map(s,image,p,near):
        """Середнє з карти моделі біля кожної точки та медіана всієї голови."""
        mesh=trimesh.Trimesh(s.v,s.f,process=False); spots,face=trimesh.sample.sample_surface(mesh,700000,seed=2); share=trimesh.triangles.points_to_barycentric(s.v[s.f[face]],spots); uv=(s.uv[s.f[face]]*share[...,None]).sum(1); at=(uv%1*(len(image)-1)).astype(int); tone=image[at[:,1],at[:,0]]; _,i=cKDTree(spots).query(fold(p)*[-1,1,1],k=near); return tone[i].mean(1),np.median(tone)
    def read_mask(s,p,near=5):
        """Малюнок шерсті: .5 — основна барва, 0 — найсвітліше, 1 — чорне."""
        tone,coat=s.read_map(s.image**2.2,p,near); return np.where(tone<coat,.5+.5*(1-tone/coat)/.88,.5-.5*(tone-coat)/max(.72-coat,.15)).clip(0,1)

def measure_far(v,f):
    """Відстань до лівої половини зразка: права — її віддзеркалення, тож морда рівна."""
    n=find_normals(v,f); mesh=trimesh.Trimesh(v,f,process=False); spots,face=trimesh.sample.sample_surface(mesh,260000,seed=4); share=trimesh.triangles.points_to_barycentric(v[f[face]],spots); ways=unit((n[f[face]]*share[...,None]).sum(1)); spots,ways=np.concatenate([v,spots]),np.concatenate([n,ways]); tree=cKDTree(spots)
    def far(q): q=fold(q)*[-1,1,1]; d,i=tree.query(q,workers=-1); return np.where(((q-spots[i])*ways[i]).sum(1)<0,-d,d)
    return far
def fill_near(far,low,shape):
    axes=[low[k]+np.arange(-(-n//COARSE)+1)*STEP*COARSE for k,n in enumerate(shape)]; rough=far(np.stack(np.meshgrid(*axes,indexing="ij"),-1).reshape(-1,3)).reshape([len(a) for a in axes]); at=[np.arange(n)/COARSE for n in shape]
    d=RegularGridInterpolator([np.arange(len(a)) for a in axes],rough)(np.stack(np.meshgrid(*at,indexing="ij"),-1).reshape(-1,3)).reshape(shape).astype(np.float32); near=np.abs(d)<STEP*COARSE*1.2; d[near]=far(low+np.argwhere(near)*STEP); return d

def carve(b,sculpture,eye,box,shape,thin=0):
    """Скульптура + людська шия + повіки → сітка голови. shape(m,d) додає свої об'єми, thin — наскільки шия тонша за людську."""
    low,high=map(np.array,box); low[0]=-(int((high[0]-low[0])/STEP)-1)/2*STEP; axes=[np.arange(l,h,STEP) for l,h in zip(low,high)]; p=np.stack(np.meshgrid(*axes,indexing="ij"),-1).astype(np.float32); m=p.copy(); m[...,0]=np.abs(m[...,0])
    half=sculpture and fill_near(measure_far(*sculpture.smooth),low,p.shape[:3]); d=shape(m,half)
    near=(p[...,1]<.735)&(p[...,2]<.13); q=p[near]; dn=np.full(d.shape,1.,np.float32); far,i=cKDTree(b.raw).query(q,workers=-1); dn[near]=np.where(((q-b.raw[i])*b.hn[i]).sum(1)<0,-far,far)-.0030+.013*ease(.055,.075,np.abs(q[:,0]))*ease(.640,.615,q[:,1])+.008*ease(.592,.572,q[:,1])+thin*ease(.595,.650,q[:,1]); d=blend(d,dn+ease(.66,.72,p[...,1])*.06+np.maximum(p[...,2]-.075,0)*2*ease(.62,.66,p[...,1]),.026)
    d=eye.cut(p,d); v,f=surface_nets(d,low,STEP); c=Cloth(v,v[:,:2],f,PELT); part=trimesh.graph.connected_component_labels(trimesh.Trimesh(v,f,process=False).edges,node_count=len(v)); c=compact(c,(part==np.bincount(part).argmax())[f].all(1)); c=outward(c,np.array([0,.76,.03])); relax(c,2,.5); c=split(c); return trim(c,np.minimum(c.v[:,1]-.5665,.104-np.abs(c.v[:,0])+ease(.62,.66,c.v[:,1])))

def cut_soft(d,side,k): return -blend(-d,-side,k)
def comb(c,nose,wide=1):
    """Розгортка за ростом шерсті: від носа назад і вниз; wide < 1 — широка мочка носа."""
    q=c.v-np.array(nose); c.uv=np.stack([np.arctan2(np.abs(q[:,0]),q[:,1]+.02)*GRID,np.linalg.norm(q*[wide,1,1],axis=1)],1); return c

def hold_muzzle(p,center,reach):
    """Рідка сітка незрушних точок на морді: ніс, рот і їхня барва переживають спрощення."""
    q=fold(p); near=np.linalg.norm((q-center)/reach,axis=1); dice=np.sin(q.round(4)@[1271.,3117.,747.])*43758.5453%1; share=.45*ease(1,.6,near); return (dice<share)*0b001|(dice<share*.2)*0b010|(dice<share*.1)*0b100
def hold_comb(skin,p,mid=0,far=0):
    """Рідкі незрушні точки шкіри: на великих трикутниках волоски розгортки ламалися б прямокутниками. mid і far — частки для далеких рівнів: без них шия під пір'ям западає; решті голів вони лише з'їли б запас пасом."""
    dice=np.sin(p.round(4)@[311.,1871.,997.])*43758.5453%1; return (skin.query(p)[0]<1e-6)*((dice<.01)*0b001|(dice<mid)*0b010|(dice<far)*0b100)
def near_spot(q,c,r): return np.exp(-(((q-np.array(c))/np.array(r))**2).sum(-1))
def fold(v): q=v.copy(); q[:,0]=np.abs(q[:,0]); return q
def paint_nose(q,top,tall,half,front):
    """Мочка носа: трикутник вершиною вниз."""
    down=(top-q[:,1])/tall; edge=half*(1-.85*down.clip(0,1))-np.abs(q[:,0]); return ease(-.001,.0012,edge)*ease(-.06,.06,down)*ease(1.06,.94,down)*ease(front-.006,front,q[:,2])
def line_eyes(eye,q,reach=1.5):
    """Темна обводка повік: 1 на краю щілини."""
    _,_,l,_=eye.look(q); return ease(.0036,.0012,np.abs(eye.measure_gap(q)))*(l<eye.r*reach)*(l>eye.r*.95)
def grow(surface,c,rng,count,weight,way,long,wide,mask,fall=0,locks=0,wave=0,**more):
    """Пасма на вибраних місцях; way й long — від точки, mask — корінь і кінчик, fall — наскільки кінчик тягне вниз, locks — у скільки пучків сходяться кінчики."""
    spots=scatter(c,count,rng,lambda p:np.maximum(weight(p)-.25,0)); q=fold(spots); w=np.array(way(q),float); w[:,0]*=np.sign(spots[:,0]); size=(long(q) if callable(long) else np.full(count,long))*(.75+.35*rng.random(count)); rows=more.get("rows",4); made=tufts(surface,spots,w,size,wide,PELT,rng,**more)
    bend=np.repeat(np.linspace(0,1,rows)**2,3)[None,:,None]*size[:,None,None]*(rng.normal(0,.10,(count,1,3))-np.array([0,fall,0])); made.v=made.v+bend.reshape(-1,3)
    if wave: t=np.linspace(0,1,rows); turn=rng.random((count,1))*TAU; side=np.cross(unit(w),[0,0,1.]); made.v=made.v+(np.repeat(np.sin(t*TAU*1.15+turn)*t**.6,3,axis=1)[...,None]*(side*size[:,None]*wave)[:,None]).reshape(-1,3)
    if locks: pull=spots[cKDTree(spots[:locks]).query(spots)[1]]-spots; made.v=made.v+(np.repeat(np.linspace(0,1,rows)**1.4,3)[None,:,None]*pull[:,None]*.8).reshape(-1,3)
    return made,np.tile(np.repeat(np.linspace(*mask,rows),3),len(spots))
def lay_on_skin(made,c):
    """Коротке хутро й пір'я освітлює нормаль шкіри під ним, тож вивернуті й притиснуті пасма не чорніють."""
    fur=made[0]; way=c.normals()[cKDTree(c.v).query(fur.v)[1]]; fur.normals=lambda:way; fur.least=.72; tri=fur.v[fur.f]; back=(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])*way[fur.f].sum(1)).sum(1)<0; fur.f[back]=fur.f[back][:,::-1]; return made
def grow_whiskers(c,rng,spot):
    return grow(Surface(c),c,rng,26,lambda p:near_spot(fold(p),spot,(.008,.009,.012)),lambda q:np.stack([1+0*q[:,0],8*(q[:,1]-spot[1]),-.45+0*q[:,0]],1),.058,.00045,(.10,.0),fall=.20,lift=.75,rows=6,curl=.25)
def curl_horn(points,radius,rings,tip):
    n=120; t=np.linspace(0,1,n); path=curve_through(points,n); saw=(1-(t*rings%1))**1.5*(t<.72); made=sweep(path,radius*(1-t)**.62*(1+.07*saw)+.0012,sides=28,k=KERATIN); mask=.40+.25*ease(.08,.0,t)+.10*saw+.56*ease(tip,.85,t); far,i=cKDTree(path).query(made.v); return [(q,mask[i]) for q in left_right(made)]

# ---------------------------------------------------------------- табаксі
CAT_NOSE=(0,.744,.157)
CAT_EYE=Eye((.0385,.7755,.0905),.0170,(.10,.04,1),(-.07,1,0),.80,.46,.38)
def place_cat(v):
    x,y,z=v.T; y=np.where(y>.61,.61+(y-.61)*.72,y); q=np.stack([x*.43,(y-.475)*.43+.776,(z-.70)*.43+.035],1); q[:,0]*=1+.10*ease(.085,.120,q[:,2]); side=np.abs(q[:,0]); q[:,0]*=(1+.09*near_spot(q[:,1:],(.738,.040),(.026,.050))*ease(.045,.065,side))*(1-.12*ease(.790,.815,q[:,1])+.20*ease(.825,.850,q[:,1]))*(1-.30*ease(.722,.682,q[:,1])*ease(.115,.085,q[:,2])); q[:,2]+=.30*(q[:,2]-.088).clip(0)*ease(.772,.752,q[:,1]); return q
def shape_cat(m,d):
    d=np.maximum(d,-ball(m,(.0075,.7400,.1595),(.0036,.0024,.0070))); d=cut_soft(d,-.010-m[...,2],.004+.028*ease(.835,.800,m[...,1])); d=cut_soft(d,m[...,1]-.853-.09*ease(.026,.050,m[...,0]),.012); d=np.maximum(d,.668-m[...,1]); d=blend(d,ball(m,(0,.784,.012),(.071,.058,.062)),.034); d=blend(d,ball(m,(.062,.738,.046),(.026,.030,.034)),.020); return blend(d,ball(m,(0,.672,.014),(.050,.076,.050)),.030)
def paint_cat(c,made):
    q=fold(c.v); face=ease(-.030,.030,q[:,2]+.010*np.sin(q[:,1]*75)); drawn=made.read_mask(c.v)-.5; mask=.5+np.where(drawn>0,.40,.95)*drawn*face; return np.maximum.reduce([mask,line_eyes(CAT_EYE,q),paint_nose(q,.7495,.0190,.0165,.139)*.92]).clip(0,1)
def make_cat(b):
    rng=np.random.default_rng(11); made=Sculpture("tabaxi",place_cat); c=comb(carve(b,made,CAT_EYE,((-.125,.560,-.105),(.125,.900,.178)),shape_cat),CAT_NOSE)
    jaw=curve_through([(.080,.788,.030),(.086,.748,.040),(.074,.722,.052),(.060,.708,.066)],40); far=lambda p:cKDTree(jaw).query(fold(p))[0]
    ruff=grow(Surface(c),c,rng,900,lambda p:ease(.024,.004,far(p))*1.5,lambda q:np.stack([.45*ease(.02,.06,q[:,0]),-1+0*q[:,0],-.55+0*q[:,0]],1),lambda q:.012+.020*ease(.70,.76,q[:,1])*ease(.815,.775,q[:,1]),.0030,(.50,.22),fall=.25,locks=150,lift=.16,rows=5,curl=.20)
    return [(c,paint_cat(c,made)),lay_on_skin(ruff,c),grow_whiskers(c,rng,(.020,.728,.146))]

# ---------------------------------------------------------------- мінотавр
BULL_NOSE=(0,.705,.176)
BULL_EYE=Eye((.0590,.7850,.1010),.0165,(.26,.02,1),(-.20,1,0),.76,.32,.30)
def place_bull(v): return (v-[0,.607,.275])*[.73,.62,.62]+[0,.785,.115]
def shape_bull(m,d):
    horn=np.maximum(.074-m[...,0],.812-m[...,1]); d=cut_soft(d,-horn,.034); d=cut_soft(d,-.020-m[...,2],.024); d=np.maximum(d,.672-m[...,1]); d=cut_soft(d,m[...,1]-.902,.050); d=blend(d,ball(m,(0,.852,.032),(.080,.060,.072)),.040); d=blend(d,ball(m,(0,.800,.000),(.090,.078,.088)),.022)
    d=blend(d,ball(m,(.056,.816,.098),(.030,.012,.022)),.012); d=blend(d,ball(m,(.052,.712,.070),(.030,.034,.055)),.024); d=np.maximum(d,-ball(m,(.039,.730,.180),(.012,.0085,.015)))
    x,y,z=np.moveaxis(m-np.array([.128,.806,.030],np.float32),-1,0); ear=np.stack([x,y+.30*x,z],-1); ear=np.maximum(ball(ear,(0,0,0),(.050,.021,.011)),-ball(ear,(.006,0,.012),(.036,.013,.010))); d=blend(d,ear,.006)
    return blend(d,ball(m,(0,.680,.004),(.098,.100,.086)),.034)
def paint_bull(c,made):
    q=fold(c.v); x,y,z=q.T; drawn=made.read_mask(c.v,16); mask=.5+(drawn-np.median(drawn[z>.03]))*.8*ease(-.01,.03,z); pale=near_spot(q,(.0,.715,.150),(.056,.040,.024))*.12; mask=np.maximum(mask*(1-pale),.62*ease(.725,.695,y)*ease(.110,.080,z)); wet=ease(.150,.182,z)*ease(.684,.710,y)*ease(.764,.730,y); hole=near_spot(q,(.040,.730,.172),(.010,.0075,.014)); mouth=ease(.0032,.0010,np.abs(y-.690))*ease(.050,.040,x)*ease(.130,.142,z); return np.maximum.reduce([mask,line_eyes(BULL_EYE,q),wet*.84,hole,mouth*.95]).clip(0,1)
def make_bull(b):
    rng=np.random.default_rng(12); made=Sculpture("minotaur",place_bull); c=comb(carve(b,made,BULL_EYE,((-.185,.560,-.120),(.185,.935,.200)),shape_bull),BULL_NOSE,.55); s=Surface(c)
    crown=lambda q:ease(.80,.85,q[:,1])*ease(-.01,.03,q[:,2])
    mane=grow(s,c,rng,3000,lambda p:np.maximum(ease(.035,-.005,p[:,2])*ease(.60,.64,p[:,1]),near_spot(fold(p),(0,.880,.060),(.066,.045,.055))*2.2)*ease(.088,.076,np.abs(p[:,0])),lambda q:np.stack([.35*ease(0,.05,q[:,0]),-1+.9*crown(q),crown(q)*1.4-.35],1),lambda q:.090-.052*crown(q),.0036,(1,.72),fall=.50,locks=300,lift=.07,rows=5,curl=.14)
    beard=grow(s,c,rng,320,lambda p:near_spot(fold(p),(0,.668,.105),(.030,.014,.035)),lambda q:np.stack([.1+0*q[:,0],-.6+0*q[:,0],-.6+0*q[:,0]],1),.036,.0024,(1,.8),fall=.45,locks=40,lift=.10,rows=5,curl=.10)
    return [(c,paint_bull(c,made)),mane,beard,*curl_horn([(.052,.846,.046),(.110,.864,.052),(.182,.858,.078),(.248,.872,.126),(.292,.922,.170)],.0290,17,.30)]

# ---------------------------------------------------------------- леонін
LION_EAR=(.102,.846,.034)
LION_NOSE=(0,.724,.127)
LION_EYE=Eye((.0365,.7700,.0790),.0165,(.10,.02,1),(-.34,1,0),.82,.38,.34)
def place_lion(v): return (v-[0,.535,.880])*.45+[0,.776,.100]
def shape_lion(m,d):
    d=np.maximum(d,-.045-m[...,2]); d=np.maximum(d,.600-m[...,1]); d=blend(d,ball(m,(0,.790,.000),(.090,.082,.095)),.03); d=blend(d,ball(m,(.038,.792,.078),(.024,.009,.016)),.012); d=blend(d,ball(m,(.040,.694,.056),(.032,.036,.042)),.022); d=blend(d,ball(m,(0,.681,.094),(.032,.015,.0245)),.006); ear=np.maximum(ball(m,(.102,.846,.030),(.031,.033,.014)),-ball(m,(.101,.848,.045),(.021,.023,.015))); d=blend(d,ear,.008); return blend(d,ball(m,(0,.690,.010),(.080,.080,.072)),.035)
def line_mane(q): return np.hypot(q[:,0]/.062,(q[:,1]-.755)/np.where(q[:,1]>.755,.078,.115))
def paint_lion(c,made):
    q=fold(c.v); x,y,z=q.T; mane=np.maximum(ease(.88,1.0,line_mane(q)),ease(.050,.030,z))*(near_spot(q,LION_EAR,(.034,.036,.030))<.4); drawn=made.read_mask(c.v)-.5; muzzle=near_spot(q,(0,.690,.115),(.045,.035,.040)); mask=.55+np.where(drawn>0,1.25,.20+.35*muzzle)*drawn*(1-mane)*ease(.0,.04,z)-.06*ease(.62,.86,line_mane(q))*(1-mane)*ease(.0,.03,z); lips=near_spot(q,(0,.681,.118),(.024,.012,.024)); mask=mask*(1-lips)+.22*lips; tear=ease(.0050,.0015,np.abs(x-np.interp(y,[.722,.745,.765],[.024,.019,.023])))*ease(.716,.724,y)*ease(.773,.766,y)*ease(.080,.088,z); ear=near_spot(q,LION_EAR,(.034,.036,.030))>.4; mask=np.where(ear,.74-.30*near_spot(q,(.101,.848,.045),(.017,.019,.014)),mask); mouth=np.maximum(ease(.0040,.0015,np.abs(y-.6835+.12*x))*ease(.030,.020,x),ease(.0024,.0008,x)*ease(.681,.684,y)*ease(.699,.696,y))*ease(.092,.104,z); return np.maximum.reduce([mask,mane*.88,tear*.80,mouth*.90,line_eyes(LION_EYE,q,1.32),paint_nose(q,.7205,.0250,.0260,.104)*.95]).clip(0,1)
def make_lion(b):
    rng=np.random.default_rng(13); made=Sculpture("leonin",place_lion); c=comb(carve(b,made,LION_EYE,((-.150,.560,-.115),(.150,.930,.160)),shape_lion),LION_NOSE); s=Surface(c)
    around=lambda p:np.maximum(ease(.90,1.0,line_mane(p)),ease(.060,.040,p[:,2]))*(1+1.4*ease(.80,.86,p[:,1])+.9*ease(.045,.060,np.abs(p[:,0]))*ease(.64,.67,p[:,1])*ease(.80,.77,p[:,1]))*(near_spot(fold(p),LION_EAR,(.034,.036,.034))<.4)*ease(.590,.625,p[:,1]); low=lambda p:near_spot(p,(0,.625,.075),(.05,.030,.05))
    brow=lambda q:ease(.785,.825,q[:,1]); out=lambda q:np.stack([.12+.9*q[:,0]+2.5*q[:,0]*brow(q),-1+(1.35-1.0*ease(.03,-.02,q[:,2]))*brow(q),-.35-1.6*brow(q)],1); long=lambda q:(.054+.040*ease(.78,.66,q[:,1]))*(.30+.70*ease(.95,1.40,line_mane(q)))
    sink=lambda made,mask:(made,(mask+.30*ease(.78,.63,made.v[:,1])).clip(0,1)); deep=grow(s,c,rng,1500,lambda p:around(p)+low(p),out,long,.0068,(1,.70),fall=.40,locks=145,wave=.07,lift=.07,rows=7,curl=.16); top=grow(s,c,rng,1700,lambda p:around(p)+low(p),out,long,.0056,(.86,.40),fall=.45,locks=220,wave=.10,lift=.06,rows=7,curl=.14)
    return [(c,paint_lion(c,made)),sink(*deep),sink(*top)]

# ---------------------------------------------------------------- ааракокра
EAGLE_NOSE=(0,.735,.222)
EAGLE_EYE=Eye((.0545,.7862,.1060),.0125,(1.10,.02,1),(-.30,1,.10),.82,.40,.56)
def place_eagle(v): q=(v-[0,.80,.60])*.55+[0,.797,.030]; q[:,0]*=1-.30*ease(.715,.650,q[:,1]); return q
def shape_eagle(m,d):
    d=np.maximum(d,-.050-m[...,2]); d=cut_soft(d,.640-m[...,1],.030); d=blend(d,cone(m,(.0490,.7945,.1190),(.0740,.8055,.0990),.0030,.0040),.008); return blend(d,ball(m,(0,.790,-.010),(.078,.066,.072)),.025)
def find_beak_colour(p,made): q=fold(p); return ease(.30,.45,made.read_map(made.yellow,p,9)[0])*ease(1.6,1.9,np.linalg.norm(q-EAGLE_EYE.c,axis=1)/EAGLE_EYE.r)*ease(.090,.100,q[:,2])
def find_beak(c,made):
    """Дзьоб на вершинах: однаковий з обох боків, без зубців карти, острівців і дірок."""
    g=find_beak_colour(c.v,made); e=np.unique(np.sort(np.concatenate([c.f[:,[0,1]],c.f[:,[1,2]],c.f[:,[2,0]]]),1),axis=0); a,b=e.T; many=np.bincount(e.ravel(),minlength=len(g)); g=(g+g[cKDTree(c.v).query(c.v*[-1,1,1])[1]])/2
    for _ in range(40): g=.5*g+.5*(np.bincount(a,g[b],len(g))+np.bincount(b,g[a],len(g)))/np.maximum(many,1)
    for inside,value in ((True,.49),(False,.51)):
        here=(g>.5)==inside; part=trimesh.graph.connected_component_labels(e[here[a]&here[b]],node_count=len(g)); g=np.where(here&(part!=np.bincount(part[here]).argmax()),value,g)
    return g
def paint_eagle(c,made,beak):
    q=fold(c.v); x,y,z=q.T; drawn=(made.read_mask(c.v)-.5).clip(0,.5)*1.4*ease(1.5,2.1,np.linalg.norm(q-EAGLE_EYE.c,axis=1)/EAGLE_EYE.r); return np.maximum(.04+drawn*ease(.35,.05,beak),line_eyes(EAGLE_EYE,q)*.8).clip(0,1),(.42+np.minimum(drawn,.30)).clip(0,1)
CROWN,LANE,ROW=np.array([.760,.060]),.1*np.pi/26,.017
def comb_hackles(p):
    """Доріжка впоперек і шлях від маківки назад і вниз, метри; та сама розгортка, що в layHackles у pelt.ts."""
    x,y,z=p.T; low=CROWN[0]-y; back=CROWN[1]-.038*ease(.03,.09,low)-z; up=np.maximum(-low,0); return np.stack([np.arctan2(x,np.where(low>0,back,np.hypot(up,back)))*.1,np.where(low>0,low,(np.arctan2(back,np.maximum(up,1e-6))-np.pi/2)*.1)],1)
def lay_hackles(c,rng,last=6):
    """Довгі гострі пір'їни рядами на маківці, потилиці й довкола шиї; кінці останнього ряду відходять і лягають на комір."""
    p,i=trimesh.sample.sample_surface(trimesh.Trimesh(c.v,c.f,process=False),400000,seed=5); n=c.normals()[c.f[i]].mean(1); ok=(p[:,1]>.585)&(p[:,2]<.052+.06*ease(.690,.665,p[:,1])); p,n=p[ok],n[ok]; tree=cKDTree(comb_hackles(p))
    row,lane=[a.ravel() for a in np.meshgrid(np.arange(-9,last+1),np.arange(-26,26),indexing="ij")]; m=len(row); root=np.stack([(lane+.5*(row%2)+rng.normal(0,.10,m))*LANE,(row+rng.normal(0,.10,m))*ROW],1); far,spot=tree.query(root); q=p[spot]; here=(far<.003)&(q[:,2]<.052+.06*ease(.690,.665,q[:,1])-rng.uniform(0,.024,m)); row,root=row[here],root[here]; m=len(row); low=ease(0,last,row)
    t=np.array([0,.30,.55,.78,1]); side=np.array([-1,0,1.]); long=lerp(.032,.044,low)*rng.uniform(.82,1.15,m); half=LANE*lerp(.68,.80,low)*rng.uniform(.85,1.1,m); lift=(lerp(.0035,.0060,low)+.014*(row==last)+.008*(row==last-1))*rng.uniform(.75,1.2,m); across=half[:,None,None]*np.array([.75,1,.95,.62,0])[None,:,None]*side
    along=np.broadcast_to((long[:,None]*t)[...,None],across.shape); at=np.stack([root[:,0,None,None]+across+(rng.normal(0,.0025,m)[:,None]*t**2)[...,None],root[:,1,None,None]+along],-1).reshape(-1,2); far,near=tree.query(at,k=10); w=1/(far+.001)[...,None]; foot,way=(p[near]*w).sum(1)/w.sum(1),unit((n[near]*w).sum(1)); high=(.0012+lift[:,None]*t**np.where(row==last,1,1.5)[:,None])[...,None]-.0012*np.abs(side)
    a=np.arange(15).reshape(5,3); a[4]=13; f=np.concatenate([np.stack([a[:-1,:-1],a[1:,:-1],a[1:,1:]],-1).reshape(-1,3),np.stack([a[:-1,:-1],a[1:,1:],a[:-1,1:]],-1).reshape(-1,3)]); f=f[f[:,1]!=f[:,2]]; made=Cloth(foot+way*high.reshape(-1,1),np.stack([across,2+along],-1).reshape(-1,2),(f+15*np.arange(m)[:,None,None]).reshape(-1,3),PELT)
    if (np.cross(made.v[made.f[:,1]]-made.v[made.f[:,0]],made.v[made.f[:,2]]-made.v[made.f[:,0]])*way[made.f[:,0]]).sum()<0: made.f=made.f[:,::-1]
    own=made.normals(); made.normals=lambda:unit(own*.6+way*.4); made.least=.72; bone=np.zeros((5,3),int); bone[0,1]=bone[1,0]=bone[1,2]=bone[4,1]=1; made.kept=(bone[None]*((row==last)*0b110|(row==last-1)*0b010)[:,None,None]).ravel(); dark=np.array([[.17,.20,.17],[.17,.20,.17],[.10,.17,.10],[.04,.12,.04],[.02,.05,.02]]); return made,(dark[None]*rng.uniform(.6,1.25,(m,1,1))).ravel()
def make_eagle(b):
    rng=np.random.default_rng(14); made=Sculpture("aarakocra",place_eagle); c=comb(carve(b,made,EAGLE_EYE,((-.130,.560,-.115),(.130,.900,.240)),shape_eagle),EAGLE_NOSE); share=find_beak(c,made); plain,horny=paint_eagle(c,made,share); face,beak=trim(c,.5-share),trim(c,share-.5); beak.k=np.full(len(beak.f),KERATIN); near=lambda part,mask:mask[cKDTree(c.v).query(part.v)[1]]
    return [(face,near(face,plain)),(beak,near(beak,horny)),lay_hackles(c,rng)]
def make_talons(b):
    """Лускаті кисті драконородженого в барву дзьоба, з кільцями щитків і темними кігтями."""
    part=cut_talons(b); pieces=[(c,np.where(c.k[0]==HORN,1.,.58+.22*((c.uv[:,1]/.0065)%1)**2)) for c,_ in part.pieces]
    for c,_ in pieces: c.k=np.full(len(c.f),KERATIN)
    part.paint=paint_nearest(pieces); return part

# ---------------------------------------------------------------- гаренгон
HARE_NOSE=(0,.722,.184)
HARE_EYE=Eye((.0465,.7825,.0700),.0175,(1.10,.06,1),(-.12,1,0),.84,.40,.46)
def place_hare(v): q=(v-[0,.36,.70])*.47+[0,.788,.050]; x,y,z=q.T; return np.stack([x*(1-.24*ease(.80,.73,y))*(1-.40*ease(.722,.684,y)*ease(.115,.085,z)),np.where(y>.90,.90+(y-.90)*1.4,y),z+.016*ease(.06,.15,z)],1)
def shape_hare(m,d):
    d=cut_soft(d,-.045-m[...,2],.004+.030*ease(.860,.820,m[...,1])); d=cut_soft(d,.662-m[...,1],.034); d=blend(d,ball(m,(0,.785,-.004),(.074,.066,.069)),.034); d=blend(d,cone(m,(0,.755,-.024),(0,.585,-.036),.044,.036),.030); d=blend(d,cone(m,(0,.700,.080),(0,.605,.030),.026,.040),.034); return blend(d,ball(m,(0,.678,.016),(.042,.080,.050)),.028)
def paint_hare(c,made):
    q=fold(c.v); x,y,z=q.T; mask=.5+(made.read_mask(c.v,40)-.5)*.9*(1-ease(.03,-.02,z)*ease(.77,.71,y)); ring=ease(.036,.026,np.linalg.norm(q-HARE_EYE.c,axis=1)); pale=np.maximum.reduce([ring*.6,ease(.720,.660,y)*ease(-.03,.07,z),near_spot(q,(.012,.712,.170),(.022,.018,.022)),ease(.3,.8,c.normals()[:,2])*ease(.885,.905,y)*.75]); mask=mask*(1-pale*.8); return np.maximum.reduce([mask,line_eyes(HARE_EYE,q,1.30)*.85,paint_nose(q,.7315,.0150,.0115,.173)*.92,ease(.0022,.0006,x)*ease(.698,.702,y)*ease(.719,.716,y)*ease(.160,.167,z)*.80,ease(1.040,1.072,y)*.95]).clip(0,1)
def make_hare(b):
    rng=np.random.default_rng(15); made=Sculpture("harengon",place_hare); c=comb(carve(b,made,HARE_EYE,((-.145,.560,-.115),(.145,1.112,.206)),shape_hare,.010),HARE_NOSE); mask=meet_body(c,paint_hare(c,made),1,.5); c.least=lambda v:.6*ease(.01,-.03,v[:,2])
    fur,shade=grow(Surface(c),c,rng,2400,lambda p:ease(.875,.850,p[:,1])*ease(.580,.660,p[:,1])*ease(.075,.030,p[:,2]-.050*ease(.73,.69,p[:,1]))*1.4,lambda q:np.stack([.25*q[:,0]/.06,-1+0*q[:,0],-1.1*ease(.69,.77,q[:,1])],1),lambda q:.012+.008*ease(.75,.68,q[:,1]),.0024,(.02,-.07),fall=.15,locks=600,lift=.16,rows=4,curl=.20)
    return [(c,mask),lay_on_skin((fur,(mask[cKDTree(c.v).query(fur.v)[1]]+shade*ease(.585,.665,fur.v[:,1])).clip(0,1)),c),grow_whiskers(c,rng,(.016,.712,.168))]

# ---------------------------------------------------------------- вовкулака
def load_wolf():
    """Голова вовка-звіра: той самий скульпт, що й у бестіарії, тож модуль sculpt звідти підміняється лише на час імпорту."""
    import importlib, sys
    ours=sys.modules.pop("sculpt",None); creatures=str(Path(__file__).parents[2]/"creatures"); sys.path.insert(0,creatures)
    wolf=importlib.import_module("species.wolf"); whole=importlib.import_module("sculpt")
    sys.path.remove(creatures); sys.modules.pop("sculpt")
    if ours: sys.modules["sculpt"]=ours
    wolf.JAW_OPEN=8; s=whole.Sculpt(); wolf.sculpt_head(s); return wolf,s
WOLF_SIZE,WOLF_AT,WOLF_STOP,WOLF_SHORT,WOLF_NAPE=.85,np.array([0,.757,-.047]),.150,.70,.68
def to_wolf(v):
    """Місце на голові героя → місце в голові вовка: морда коротша, ніж у звіра."""
    q=(v-WOLF_AT)/WOLF_SIZE; q[...,2]=np.where(q[...,2]<WOLF_STOP,q[...,2],WOLF_STOP+(q[...,2]-WOLF_STOP)/WOLF_SHORT); q[...,2]=np.where(q[...,2]>0,q[...,2],q[...,2]/WOLF_NAPE); return q
def from_wolf(q):
    q=np.array(q,float); q[...,2]=np.where(q[...,2]<WOLF_STOP,q[...,2],WOLF_STOP+(q[...,2]-WOLF_STOP)*WOLF_SHORT); q[...,2]=np.where(q[...,2]>0,q[...,2],q[...,2]*WOLF_NAPE); return q*WOLF_SIZE+WOLF_AT
WOLF_NOSE=tuple(from_wolf((0,-.001,.352)))
WOLF_EYE=Eye(tuple(from_wolf((.0475,.0215,.146))),.0139,(.55,.05,1),(-.30,1,0),.82,.36,.34,reach=2.0)
def shape_wolf(sculpted):
    wolf,s=sculpted
    def shape(m,_):
        q=to_wolf(m.reshape(-1,3).astype(float)); world=q@wolf.turn(wolf.HEAD_TILT).T+wolf.HEAD_AT
        d=(np.concatenate([s.measure(part) for part in np.array_split(world,24)])*WOLF_SIZE).reshape(m.shape[:3]).astype(np.float32)
        d=blend(d,cone(m,(0,.752,-.026),(0,.600,-.040),.064,.044),.030); d=blend(d,cone(m,(0,.705,.035),(0,.625,-.012),.026,.028),.030); return np.maximum(d,.575-m[...,1])
    return shape
def paint_wolf(c,wolf):
    v=fold(c.v); q=to_wolf(v); x,y,z=q.T; ny=c.normals()[:,1]
    speck=np.sin(v@[410.,530.,370.])*np.sin(v@[290.,-350.,610.])
    muzzle=ease(.15,.20,z); top=np.interp(z,[.13,.166,.200,.249,.297,.330],[.054,.032,.025,.021,.017,.011])
    bridge=ease(-.022,-.005,y-top+speck*.003)*ease(.12,.17,z); crown=ease(.028,.060,y+speck*.008)*(1-muzzle*.45); nape=ease(.40,.90,ny)*ease(.02,-.04,z)
    cheek=ease(.004,.048,-y+speck*.006)*ease(-.03,.05,z); throat=ease(.690,.640,v[:,1])*ease(-.03,.03,v[:,2])
    brow=near_spot(q,(.034,.052,.150),(.014,.012,.020)); ear=ease(.060,.085,y)*ease(.06,.02,z); hollow=ear*ease(.001,.016,z-.004)*near_spot(q,(.076,.095,.004),(.022,.040,.030))
    mask=.50+.30*np.maximum.reduce([bridge*.8,crown*.9,nape,ear*.85])-.34*np.maximum.reduce([cheek,throat,muzzle*ease(.052,.018,y)*(1-bridge),brow])+speck*.035
    mask=mask*(1-hollow)+.90*hollow
    nose=ease(.318,.330,z)*ease(-.032,-.024,y); lip=ease(-.064,-.070,y)*ease(.09,.12,z); inside=ease(.004,.010,-(y+.058))*ease(.094,.072,-y)*ease(.040,.030,x)*ease(.10,.14,z)
    return np.maximum.reduce([mask,line_eyes(WOLF_EYE,v),nose*.97,lip*.93,inside*.99]).clip(0,1)
def grow_fang(root,tip,radius):
    mid=(np.array(root)+tip)/2+[0,0,.0022]; t=np.linspace(0,1,12); made=sweep(curve_through([root,mid,tip],12),radius*(1-t)**.75+.0003,sides=8,k=KERATIN); return made
def grow_fangs(wolf):
    low=lambda p:(wolf.turn(wolf.HEAD_TILT+wolf.JAW_OPEN)@np.array(p,float)+wolf.in_head(wolf.JAW_AT)-wolf.HEAD_AT)@wolf.turn(wolf.HEAD_TILT)
    pairs=[((.0255,-.052,.306),(.0272,-.092,.303),.0062),((.0145,-.056,.326),(.0150,-.074,.327),.0030),((.0335,-.060,.250),(.0350,-.076,.249),.0032),(low((.0195,-.026,.214)),low((.0215,.010,.222)),.0052)]
    return [fang for root,tip,radius in pairs for fang in left_right(grow_fang(from_wolf(root),from_wolf(tip),radius))]
def make_wolf(b):
    rng=np.random.default_rng(16); sculpted=load_wolf(); c=comb(carve(b,None,WOLF_EYE,((-.165,.560,-.140),(.165,.925,.232)),shape_wolf(sculpted)),WOLF_NOSE); mask=meet_body(c,paint_wolf(c,sculpted[0]),1,.5); s=Surface(c)
    bare=lambda p:(near_spot(fold(p),WOLF_EYE.c,(.026,.022,.030))<.5)&(to_wolf(fold(p))[:,2]<.300)
    short,shade=grow(s,c,rng,2600,lambda p:bare(p)*ease(.575,.640,p[:,1])*(1.4-.5*ease(.10,.16,p[:,2])),lambda q:np.stack([.30*q[:,0]/.06,-.55-.45*ease(.02,-.02,q[:,2]),-1+0*q[:,0]],1),lambda q:.008+.010*ease(.11,.03,q[:,2]),.0023,(.02,-.08),fall=.15,locks=700,lift=.18,rows=4,curl=.18)
    jaw=curve_through([(.082,.792,-.004),(.084,.735,.010),(.064,.702,.030),(.040,.686,.050)],40); far=cKDTree(jaw)
    ruff,tips=grow(s,c,rng,1100,lambda p:np.maximum(ease(.030,.006,far.query(fold(p))[0])*1.6,np.maximum(ease(.02,-.03,p[:,2])*ease(.610,.650,p[:,1]),ease(.668,.625,p[:,1]))*1.3),lambda q:np.stack([.55*ease(.02,.07,q[:,0]),-.75-.25*ease(.0,-.05,q[:,2]),-.85+0*q[:,0]],1),lambda q:.030+.022*ease(.775,.700,q[:,1]),.0042,(.06,-.12),fall=.30,locks=180,lift=.20,rows=5,curl=.20)
    near=lambda fur:mask[cKDTree(c.v).query(fur.v)[1]]
    fangs=grow_fangs(sculpted[0])
    return [(c,mask),lay_on_skin((short,(near(short)+shade).clip(0,1)),c),lay_on_skin((ruff,(near(ruff)+tips).clip(0,1)),c),*[(fang,np.full(len(fang.v),.45)) for fang in fangs]]

def grow_claws(b):
    """Чорні гачки з кінчиків пальців: самі кисті лишаються шкірою."""
    out=[]; long=np.linspace(0,1,14)
    for f in ("index","middle","ring","pinky","thumb"):
        a,end=b.joint(f"{f}_03_l"),b.joint(f"{f}_03_l","tail"); way=unit(end-a); down=unit(np.cross(np.cross(way,unit(a-b.joint(f"{f}_02_l"))+1e-3),way))
        claw=sweep(curve_through([end-way*.014,end+way*.012+down*.002,end+way*.030+down*.014],14),.0068*(1-long)**.7+.0004,sides=8,k=HORN); out.append((claw,["bone",f"{f}_03_l"]))
    return Part("hands",both(out),BARE(b),[3000,900,320,120])

def paint_nearest(pieces):
    """Маска кожного шматка переходить на спрощену сітку від найближчої вершини."""
    trees=[(cKDTree(c.v),mask) for c,mask in pieces]
    def paint(v,of):
        out=np.zeros(len(v))
        for i,(tree,mask) in enumerate(trees): out[of==i]=mask[tree.query(v[of==i])[1]]
        return out
    return paint
def meet_body(c,mask,belly,coat):
    """Низ шиї бере ту саму маску, що й груди (findCoat у pelt.ts), інакше на комірі видно межу."""
    front=belly*ease(.25,.85,c.normals()[:,2])*ease(.13,.05,np.abs(c.v[:,0])); share=ease(.655,.590,c.v[:,1]); return mask*(1-share)+(coat-.38*front)*share
PIVOT=np.array([0,.62,0])
def tuck_edge(b,v):
    """Нижній край шиї заходить під шкіру грудей, а не висить перед нею пластиною."""
    i=cKDTree(b.raw).query(v)[1]; way=b.hn[i]; return v-way*((((v-b.raw[i])*way).sum(1)+.002).clip(0)*ease(.590,.569,v[:,1]))[:,None]
def hold_seam(one,two):
    """Точки спільного краю двох шматків: зблизька лишаються всі, далі — третина, бо інакше пір'ю не стає трикутників."""
    seam=cKDTree(one[cKDTree(two).query(one)[0]<1e-7])
    def hold(p): dice=np.sin(p.round(4)@[1271.,3117.,747.])*43758.5453%1; return (seam.query(p)[0]<1e-6)*(0b001|(dice<.35)*0b110)
    return hold
def tuck_nape(b,skin,v,room=(.005,.005,.005)):
    """Ззаду шия сідає в комір: шкіра від людської не далі, ніж room на висотах .585, .605 і .635, пасма їдуть разом із корінням, а довгі кінці лягають на комір, не доходячи до спинки лат."""
    i=cKDTree(b.raw).query(skin)[1]; way=b.hn[i]; push=way*((((skin-b.raw[i])*way).sum(1)-np.interp(skin[:,1],[.585,.605,.635],room)).clip(0)*ease(.690,.635,skin[:,1])*ease(.005,-.030,skin[:,2]))[:,None]
    far,near=cKDTree(skin).query(v); own=ease(.016,.005,far); v=v-push[near]*own[:,None]; v[:,1]+=(.575-v[:,1]).clip(0)*.8*(1-own)*ease(0,-.04,v[:,2]); return v

def build(make,eye,budget,center,reach,belly=0,coat=.5,shrink=0,parted=False,room=(.005,.005,.005),own=None):
    """shrink — наскільки зменшити голову (шия лишається), parted — другий шматок має спільний край із першим (дзьоб)."""
    def cut(b):
        (c,mask),*rest=make(b); pieces=[(c,meet_body(c,mask,belly,coat)),*rest]
        for part,_ in pieces: part.v=PIVOT+(part.v-PIVOT)*(1-shrink*ease(.590,.680,part.v[:,1]))[:,None]
        skin=pieces[0][0].v.copy()
        for part in [part for part,_ in pieces if not hasattr(part,"hangs")]: part.v=tuck_edge(b,tuck_nape(b,skin,part.v,room))
        skin=cKDTree(pieces[0][0].v); seam=hold_seam(pieces[0][0].v,pieces[1][0].v) if parted else lambda p:0; eyes=[{"center":(PIVOT+(np.array(e["center"])-PIVOT)*(1-shrink)).tolist(),"radius":e["radius"]*(1-shrink)} for e in eye.list_eyes()]
        kept=[(cKDTree(c.v),c.kept) for c,_ in pieces if hasattr(c,"kept")]
        def keep(p): return sum(np.where((near:=tree.query(p))[0]<1e-6,bits[near[1]],0) for tree,bits in kept)
        def hold(p): q=PIVOT+(p-PIVOT)/(1-shrink); return eye.hold_lids(q)|hold_muzzle(q,center,reach)|hold_comb(skin,p,*(.004,.0008)*parted)|seam(p)|keep(p)
        return Part("head",[(c,["bone","head"]) for c,_ in pieces],BARE(b),budget,space="head",more={"eyes":eyes},held=hold,paint=paint_nearest(pieces),own=own)
    return cut
def grow_tail(nodes,radius,dark,tuft=0,belly=0,coat=.5,tone=(.85,1),count=420,wide=.0024,far_locks=0):
    """Хвіст у барву шерсті: темніє від частки dark, tuft — довжина китиці на кінці, tone — її маска; far_locks — скільки широких пасом лишити від китиці на L2–L3, інакше вона забирає всі трикутники у стрижня; розгортка з 2.2 — знак для плям у costume-material.ts."""
    def make(b):
        t=np.linspace(0,1,300); path=curve_through(nodes,300); body=sweep(path,radius(t)*(1+.30*ease(.12,.0,t)),sides=24,k=PELT); body.uv=body.uv[:,::-1]+[0,2.2]; near=cKDTree(path).query(body.v)[1]; way=unit(np.gradient(path,axis=0)); under=unit(np.array([0,-.5,1.])-way*(way@[0,-.5,1.])[:,None]); under_tone=coat-.34*belly*ease(.15,.85,(unit(body.v-path[near])*under[near]).sum(1)); pieces=[(body,under_tone+(1-under_tone)*(ease(dark,min(dark+.12,1.),t)[near] if dark else 0))]
        if tuft:
            way=unit(path[-1]-path[-20]); lock=lambda seed,count,wide,rows,lift:lay_on_skin(grow(Surface(body),body,np.random.default_rng(seed),count,lambda p:ease(.10,.03,np.linalg.norm(p-path[-1],axis=1)),lambda q:np.tile(way,(len(q),1)),tuft,wide,tone,fall=.2,lift=lift,rows=rows,curl=.16),body)
            pieces.append(lock(5,count,wide,6,.28))
            if far_locks: pieces[-1][0].near=True; pieces.append(lock(30,far_locks,wide*7.5,3,.2))
        return Part("tail",[(c,"tail") for c,_ in pieces],BARE(b),[16000,2600,900,260],tail=curve_through(nodes,10),paint=paint_nearest(pieces))
    return make
def grow_brush(nodes,radius,coat=.56):
    """Вовчий хвіст: пасма по всій довжині, темні на кінці; на L2–L3 лишаються широкі й рідкі."""
    def make(b):
        t=np.linspace(0,1,300); path=curve_through(nodes,300); body=sweep(path,radius(t),sides=24,k=PELT); body.uv=body.uv[:,::-1]+[0,2.2]
        on=cKDTree(path); way=unit(np.gradient(path,axis=0)); tone=lambda v:coat+(1-coat)*ease(.74,.90,t)[on.query(v)[1]]; pieces=[(body,tone(body.v))]
        for seed,count,long,wide,rows,locks in ((5,1700,.052,.0046,5,260),(30,130,.070,.017,3,0)):
            fur,shade=grow(Surface(body),body,np.random.default_rng(seed),count,lambda p:np.ones(len(p)),lambda q:way[on.query(q)[1]],long,wide,(.0,.10),fall=.12,locks=locks,lift=.24,rows=rows,curl=.14)
            pieces.append(lay_on_skin((fur,(tone(fur.v)+shade).clip(0,1)),body))
        pieces[1][0].near=True
        return Part("tail",[(c,"tail") for c,_ in pieces],BARE(b),[16000,2600,900,260],tail=curve_through(nodes,10),paint=paint_nearest(pieces))
    return make
ROOT=[(0,1.000,-.030),(.002,.955,-.105),(.008,.885,-.175)]
LONG_TAIL=[*ROOT,(.024,.765,-.215),(.050,.630,-.235),*TAIL[4:]]
BOB_TAIL=[(0,1.000,-.030),(0,.985,-.105),(0,.985,-.160),(0,1.000,-.200),(0,1.022,-.232)]
LOW_TAIL=[*ROOT,(.014,.800,-.200),(.032,.680,-.180),(.056,.560,-.196),(.084,.450,-.222),(.112,.365,-.262)]
PARTS={"wolf-claws":grow_claws,"tabaxi-tail":grow_tail(LONG_TAIL,lambda t:.0230-.0050*t,.86,belly=1),"leonin-tail":grow_tail(LONG_TAIL,lambda t:.0215*(1-t)**.6+.0085,.86,.085,1),"minotaur-tail":grow_tail(LOW_TAIL,lambda t:.0230*(1-t)**.7+.0080,.80,.100,coat=.76,far_locks=36),"harengon-tail":grow_tail(BOB_TAIL,lambda t:.018+.030*np.sin(np.pi*ease(.25,1.1,t)),0,.034,coat=.10,tone=(.10,.02),count=1400,wide=.0040),"aarakocra-hands":make_talons,
    "tabaxi-head":build(make_cat,CAT_EYE,[110000,14000,4400,1200],(0,.730,.135),(.050,.045,.050),1,room=(-.010,0,.005)),"minotaur-head":build(make_bull,BULL_EYE,[110000,14000,3800,1000],(0,.715,.165),(.062,.045,.050),coat=.76,own=(2650,[(1,5,610),(2,5,70)],[3,4],500,2.7)),
    "leonin-head":build(make_lion,LION_EYE,[130000,18000,4200,1100],(0,.708,.115),(.050,.045,.045),1,room=(-.013,-.005,.003),own=(3000,[(1,7,270),(2,7,675)],[],600,4.6)),"aarakocra-head":build(make_eagle,EAGLE_EYE,[110000,16000,4200,1200],(0,.745,.170),(.050,.045,.070),coat=.06,shrink=.09,parted=True),"wolf-head":build(make_wolf,WOLF_EYE,[130000,18000,4200,1200],(0,.732,.190),(.045,.042,.048),1,room=(-.010,0,.005)),"wolf-tail":grow_brush(LOW_TAIL,lambda t:.022+.036*np.sin(np.pi*ease(-.12,1.10,t))),"harengon-head":build(make_hare,HARE_EYE,[110000,13000,4200,1200],(0,.715,.165),(.040,.036,.040),1,room=(-.010,0,.005))}
