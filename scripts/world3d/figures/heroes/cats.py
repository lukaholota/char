"""Домашні коти для табаксі: чотири морди на одному черепі, тож кожні вуха, комір і вуса сідають на будь-яку.

Маска та сама, що в beasts.py; візерунок накладає pelt.ts.
"""
from beasts import *

SKULL,GROWTH=((0,.772,.004),(.090,.060,.080)),.20
class Face:
    """nose — кінчик мочки; muzzle — (півширина, піввисота) подушечок; cheeks — (центр, радіуси); eye — розріз повік; neck — піврадіус шиї під черепом."""
    def __init__(s,nose,muzzle,cheeks,brow,eye,neck): s.nose,s.muzzle,s.cheeks,s.brow,s.eye,s.neck=np.array(nose),muzzle,cheeks,brow,eye,neck
class WideEye(Eye):
    """Щілина котячого ока довга: якби спрощення берегло весь її край, на решту голови не стало б трикутників."""
    def hold_lids(s,p): dice=np.sin(p.round(4)@[1271.,3117.,747.])*43758.5453%1; near=super().hold_lids(p)>0; return (near&(dice<.20))*0b010|(near&(dice<.055))*0b100
def open_eye(center,radius,tilt,high,low,out=.20): return WideEye(center,radius,(out,.02,1),(tilt,1,0),.92,high,low)
FACES={
    "usual":Face((0,.7390,.1370),(.0215,.0175),((.054,.744,.046),(.044,.038,.044)),.008,open_eye((.0395,.7690,.0760),.0205,-.16,.76,.58),.064),
    "round":Face((0,.7410,.1220),(.0270,.0200),((.068,.732,.044),(.058,.050,.052)),.012,open_eye((.0430,.7690,.0720),.0212,.02,.82,.68),.079),
    "flat":Face((0,.7650,.1000),(.0280,.0180),((.066,.734,.046),(.054,.048,.050)),.020,open_eye((.0445,.7690,.0700),.0216,.05,.82,.70),.077),
    "long":Face((0,.7340,.1540),(.0170,.0150),((.044,.742,.046),(.038,.034,.042)),.003,open_eye((.0385,.7690,.0760),.0200,-.30,.68,.50,.24),.054),
}
def shape_face(face):
    x,y,z=face.nose; wide,tall=face.muzzle
    def shape(m,_):
        d=ball(m,*SKULL); d=blend(d,ball(m,(0,.772,.050),(.062,.050,.044)),.030); d=blend(d,ball(m,*face.cheeks),.030); d=blend(d,ball(m,(wide*1.05,y-.010,z-.050),(wide*1.75,tall*1.75,.034)),.026)
        d=blend(d,cone(m,(0,.792,.058),(0,y+.004,z-.013),.0135+face.brow*.5,.0105),.030)
        d=blend(d,ball(m,(wide*.80,y-.0165,z-.021),(wide,tall,.0225)),.010); d=blend(d,ball(m,(0,y-.034,z-.030),(.0150,.0115,.0180)),.010)
        d=blend(d,cone(m,(0,.595,.008),(0,.715,.010),.062,face.neck),.034); d=blend(d,ball(m,(0,y+.0020,z-.0045),(.0110,.0075,.0066)),.004)
        d=np.maximum(d,-ball(m,(.0062,y-.0008,z+.0012),(.0030,.0019,.0050)))
        lip=np.abs(m[...,1]-(y-.0228-.0042*np.sin(np.pi*m[...,0]/(wide*1.45))))-.0004; groove=np.maximum(np.abs(m[...,0])-.0006,np.maximum(m[...,1]-(y-.006),(y-.0232)-m[...,1])); front=np.maximum(np.minimum(np.maximum(lip,m[...,0]-wide*1.35),groove),(z-.036)-m[...,2]); return cut_soft(d,-(front-.0004),.0016)
    return shape
def paint_face(face,c):
    q=fold(c.v); x,y,z=face.nose; wide,tall=face.muzzle; near=np.maximum(near_spot(q,(wide*.7,y-.018,z-.012),(wide*1.15,tall*1.25,.026)),near_spot(q,(0,y-.036,z-.030),(.024,.018,.030))); mask=.5-.34*near
    rim=near_spot(q,face.eye.c+[0,0,.012],(.030,.024,.030)); mask=mask-.16*rim*(1-near); lip=y-.0228-.0042*np.sin(np.pi*q[:,0]/(wide*1.45)); mouth=np.maximum(ease(.0016,.0005,np.abs(q[:,1]-lip))*ease(wide*1.35,wide*1.1,q[:,0]),ease(.0014,.0005,q[:,0])*ease(y-.024,y-.021,q[:,1])*ease(y-.006,y-.009,q[:,1]))*ease(z-.036,z-.030,q[:,2])
    nose=ease(.0128,.0108,np.hypot(q[:,0],(q[:,1]-y-.0015)*1.35*(1+.5*(q[:,1]<y))+.35*q[:,0]*(q[:,1]<y)))*ease(z-.022,z-.015,q[:,2]); return np.maximum.reduce([mask,.80*mouth,.92*nose,line_eyes(face.eye,q,1.3)*.8*ease(.99,.90,np.abs(face.eye.look(q)[0]))]).clip(0,1)
def make_face(name,whiskers=True):
    face=FACES[name]
    def make(b):
        rng=np.random.default_rng(11); c=comb(carve(b,None,face.eye,((-.135,.560,-.105),(.135,.880,.176)),shape_face(face),.016),face.nose); return [(c,paint_face(face,c))]
    return make
def build_face(name):
    face=FACES[name]; return build(make_face(name),face.eye,[90000,12000,4000,1100],tuple(face.nose-[0,.014,.022]),(.050,.045,.050),1,shrink=-GROWTH,room=(-.010,0,.005))

def on_skull(pieces,budget):
    def cut(b):
        made=pieces(b)
        for c in {id(c):c for c,_ in made}.values(): c.v=PIVOT+(c.v-PIVOT)*(1+GROWTH*ease(.590,.680,c.v[:,1]))[:,None]
        return Part("feature",[(c,["bone","head"]) for c,_ in made],BARE(b),budget,space="head",more={"eyes":[]},paint=paint_nearest(made))
    return cut
def fold_ear(at,up,face,tall,wide,sharp,cup,edge=.0038,rows=44,cols=33):
    """Вухо — чашечка з двох полотен із спільним краєм: sharp > 1 — гострий кінчик, менше — круглий; корінь ховається в черепі."""
    at,up=np.array(at,float),unit(np.array(up,float)); face=np.array(face,float); face=unit(face-up*(face@up)); side=np.cross(up,face); t=np.linspace(-.22,1,rows)[:,None]; s=np.linspace(-1,1,cols)[None]
    rise=t.clip(0); half=wide*np.maximum(1-rise**(1.25/sharp if sharp<1 else 1.35),0)**(.55 if sharp<1 else .84/sharp)*(1-1.6*(-t).clip(0))*(1-.42*ease(.34,-.04,t)); lean=1-.10*s*rise; deep=2.3*cup*(1-s**2)*(1-.55*rise); outer=s.clip(0)*ease(.42,-.10,t)**1.5
    path=at+up*(t*tall)[...,None]+side*(half*(s*lean-.95*outer))[...,None]+face*(.35*half*outer)[...,None]; back=path-face*deep[...,None]; front=back+face*(edge*(1-s**8)*(1-rise**6))[...,None]; out=[]
    for sheet,inside in ((back,0),(front,1)):
        i=np.arange(rows*cols).reshape(rows,cols); q=np.stack([i[:-1,:-1],i[:-1,1:],i[1:,1:],i[1:,:-1]],-1).reshape(-1,4); f=np.concatenate([q[:,[0,1,2]],q[:,[0,2,3]]]); v=sheet.reshape(-1,3); area=np.linalg.norm(np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]),axis=1); f=f[area>1e-12]
        c=Cloth(v,np.stack([(half*s).ravel(),(t*tall*np.ones_like(s)).ravel()+6.05],1),f,PELT); c.facts["kept"]=True
        if (c.normals()@face).mean()*(1 if inside else -1)<0: c.f=c.f[:,::-1]
        shade=(np.abs(s)*np.ones_like(t)).ravel(); mask=np.full(len(v),.5) if not inside else .5-.42*ease(.98,.70,shade)*ease(1.,.78,np.repeat(rise,cols)); out.append((c,mask))
    return out
EARS={ # корінь, куди росте, куди відкрите, висота, півширина, гострота, глибина
    "usual":((.0450,.8080,.004),(.34,1,-.05),(.36,0,1),.080,.0520,1.06,.024),
    "small":((.0520,.8050,.006),(.52,1,.02),(.30,-.06,1),.062,.0450,.96,.020),
    "large":((.0540,.8010,.004),(.66,1,-.04),(.42,0,1),.122,.0630,1.08,.032),
    "tufted":((.0430,.8090,.002),(.22,1,-.05),(.33,0,1),.100,.0550,1.08,.025),
}
def make_ears(name):
    def make(b):
        rng=np.random.default_rng(23); at,up,face,tall,wide,sharp,cup=EARS[name]; pair=[]; back,front=fold_ear(at,up,face,tall,wide,sharp,cup)
        for c,mask in (back,front): pair+=[(c,mask),(mirror(c),mask)]
        if name=="large": return pair
        way=unit(np.array(up,float)); out=unit(np.array(face,float)); root=np.array(at,float); lean=np.cross(way,out); long={"usual":.017,"small":.012,"tufted":.029}[name]
        inner=grow(Surface(front[0]),front[0],rng,22 if name!="tufted" else 52,lambda p:ease(.60,.25,((p-root)@way)/tall)*ease(.10,.22,((p-root)@way)/tall)*(((p-root)@lean)*np.sign(-lean[0])>0)*ease(.95,.75,np.abs((p-root)@lean)/wide)*2,lambda q:np.tile(way*.62+out*.22+lean*np.sign(lean[0])*.95,(len(q),1)),long,.0016,(.10,.02),lift=.30,rows=5,curl=.20); inner[0].uv[:,1]+=8; pair+=[inner,(mirror(inner[0]),inner[1])]
        if name=="tufted":
            tip=root+way*tall; end=grow(Surface(back[0]),back[0],rng,90,lambda p:ease(.016,.004,np.linalg.norm(p-tip+way*.006,axis=1)),lambda q:np.tile(way+.12*lean,(len(q),1)),.034,.0016,(.72,.95),lift=.01,rows=5,curl=.05,locks=5); end[0].uv[:,1]=end[0].uv[:,1]%1*.2+6.3; pair+=[end,(mirror(end[0]),end[1])]
        return pair
    return make
def bare_skull(b):
    """Шкіра звичайної морди: комір і вуса ростуть із неї."""
    return once("cat-skull",lambda:make_face("usual")(b)[0][0])
RUFF=curve_through([(.074,.800,.026),(.086,.762,.034),(.078,.722,.044),(.058,.694,.052),(.030,.676,.056),(.0,.670,.058)],60)
def make_ruff(long,count):
    def make(b):
        c=bare_skull(b); s=Surface(c); rng=np.random.default_rng(31); tree=cKDTree(RUFF); far=lambda q:tree.query(q)[0]
        def where(p): q=fold(p); behind=ease(.050,.020,q[:,2]); return (np.maximum(ease(.030,.012,far(q)),behind*ease(.800,.770,q[:,1])*ease(.600,.630,q[:,1]))+ease(.665,.640,q[:,1])*ease(.592,.612,q[:,1]))*1.4
        out=lambda q:np.stack([1.05*ease(.02,.065,q[:,0])*ease(.66,.74,q[:,1])+.15*np.sign(q[:,0])*(q[:,0]>.01),-1+0*q[:,0],-.45*ease(.06,.02,q[:,2])+.25*ease(.70,.66,q[:,1])*ease(.02,.05,q[:,2])],1)
        size=lambda q:long*(.42+.58*ease(.80,.72,q[:,1]))*(1-.35*ease(.03,-.02,q[:,2]))
        layers=[grow(s,c,np.random.default_rng(31+k),count,where,out,size,wide,mask,fall=.14,locks=lock,wave=.03,lift=lift,rows=6,curl=.16) for k,(wide,mask,lock,lift) in enumerate(((.0036,(.58,.46),420,.25),(.0030,(.52,.38),620,.17)))]; return [lay_on_skin(layer,c) for layer in layers]
    return make
def make_whiskers(name):
    face=FACES[name]; x,y,z=face.nose; wide,_=face.muzzle
    return lambda b:[grow_whiskers(make_face(name)(b)[0][0],np.random.default_rng(11),(wide*1.35,y-.016,z-.016))]
def grow_plume(radius,long,count,far_locks):
    """Пухнастий хвіст: пасма вздовж усієї довжини, найдовші після середини."""
    def make(b):
        base=grow_tail(LONG_TAIL,lambda t:radius*(1-.30*t)+long*.27*ease(.02,.30,t)*ease(1.02,.80,t),0,belly=1)(b); body=base.pieces[0][0]; t=np.linspace(0,1,300); path=curve_through(LONG_TAIL,300); tree=cKDTree(path); way=unit(np.gradient(path,axis=0)); at=lambda q:tree.query(q)[1]
        size=lambda q:long*.80*(.28+.72*np.sin(np.pi*(.10+.80*t[at(q)]))**.8); s=Surface(body)
        def lay(seed,count,wide,rows,lift,mask):
            rng=np.random.default_rng(seed); p=scatter(body,count,rng,lambda p:ease(.0,.10,t[at(p)])); w=way[at(p)]; L=size(p)*(.75+.35*rng.random(count)); made=tufts(s,p,w,L,wide,PELT,rng,lift=lift,rows=rows,curl=.30); made.uv[:,1]=body.uv[cKDTree(body.v).query(made.v)[1],1]; return lay_on_skin((made,np.tile(np.repeat(np.linspace(*mask,rows),3),count)),body)
        pieces=[(body,np.full(len(body.v),.5)),lay(5,count,.0046,5,.85,(.60,.36)),lay(6,far_locks,.022,3,.80,(.58,.38))]; pieces[1][0].near=True
        return Part("tail",[(c,"tail") for c,_ in pieces],BARE(b),[26000,4400,2000,640],tail=curve_through(LONG_TAIL,10),paint=paint_nearest(pieces))
    return make
PARTS={**{f"cat-head-{name}":build_face(name) for name in FACES},**{f"cat-whiskers-{name}":on_skull(make_whiskers(name),[1500,700,120,20]) for name in FACES},
    **{f"cat-ears-{name}":on_skull(make_ears(name),[9000,2400,800,260]) for name in EARS},
    "cat-ruff-half":on_skull(make_ruff(.034,1900),[30000,7000,1500,420]),"cat-ruff-long":on_skull(make_ruff(.054,2700),[42000,9000,2000,560]),
    "cat-tail-slim":grow_tail(LONG_TAIL,lambda t:.0150-.0085*t,0),"cat-tail-half":grow_plume(.0200,.050,1500,110),"cat-tail-plume":grow_plume(.0215,.092,2200,150)}
