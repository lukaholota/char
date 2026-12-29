"""Ступні звірів замість чобіт: щиколотка росте з людської гомілки, лапи, пальці й копита ліпляться довкола тих самих суглобів.

Ліва ступня в просторі автора, права — віддзеркалення. Маска та сама, що в beasts.py. Пасма є лише на L0–L1.
"""
from beasts import *
TOP=.410; BARE=.405
HELD=["only","calf_l","foot_l","ball_l"]
ANKLE=np.array([.199,.085,.012])

def measure_shin(b):
    """Відстань до шкіри гомілки; рахується за правою ногою, бо measure_far бере x<0."""
    return measure_far(*(lambda c:(c.v,c.f))(compact(Cloth(b.v,b.v[:,:2],b.f),(b.leg["r"][b.f].min(1)>.5)&(b.v[b.f][:,:,1].max(1)<.60))))
def mesh_field(shape,low,high,kind,step=None):
    step=step or STEP; low,high=np.array(low,float),np.array(high,float); axes=[np.arange(l,h,step) for l,h in zip(low,high)]; p=np.stack(np.meshgrid(*axes,indexing="ij"),-1).astype(np.float32); v,f=surface_nets(shape(p),low,step); c=Cloth(v,v[:,:2],f,kind); part=trimesh.graph.connected_component_labels(trimesh.Trimesh(v,f,process=False).edges,node_count=len(v)); c=compact(c,(part==np.bincount(part).argmax())[f].all(1)); c=outward(c,c.v.mean(0)); relax(c,2,.5); return c
def clear_greaves(y):
    """Поножі сидять за 5–10 мм від ноги й кінчаються на y .095: вище них ступня тонка, нижче вільна."""
    return .0045+.050*ease(.104,.058,y)
def grow_ankle(b,low,high,shape):
    """Шкіра гомілки, з якої shape(p,d) ліпить ступню; верхній край пірнає під неї там, де вже сидить штанина (край на y .384).

    least той самий, що в lay_on_skin: інакше пасма лишають на рідкій оболонці чорні плями.
    """
    far=measure_shin(b)
    def field(p): y=p[...,1]; skin=fill_near(far,np.array(low),p.shape[:3]); return cut_soft(shape(p,skin-.0018-.0014*ease(.240,.212,y)+.0075*ease(.366,.388,y)),skin-clear_greaves(y),.004)
    c=mesh_field(field,low,(high[0],TOP+.02,high[2]),PELT); c=trim(c,TOP-c.v[:,1]); c.least=.72; return c
def tuck_under_greaves(made,b):
    fur=made[0]; i=cKDTree(b.v).query(fur.v)[1]; high=((fur.v-b.v[i])*b.n[i]).sum(1); fur.v=fur.v-b.n[i]*(high-.0010-clear_greaves(fur.v[:,1])).clip(0)[:,None]; return made
def mirror_lit(c):
    """mirror лишає позаду нормалі, позичені в шкіри, і межі затінення."""
    twin=mirror(c); way=c.normals()*[-1,1,1]; twin.normals=lambda:way
    for name in ("least","most","near"):
        if hasattr(c,name): setattr(twin,name,getattr(c,name))
    return twin
def finish_feet(b,pieces,budget):
    _,_,leg,_=skin_parts(b); twins=[(mirror_lit(c),m) for c,m in pieces]; held=[(c,HELD) for c,_ in pieces]+[(c,flip_hold(HELD)) for c,_ in twins]; return Part("feet",held,(leg>.5)&(b.v[:,1]<BARE),budget,paint=paint_nearest([*pieces,*twins]))
def grow_near(*args,**more): made=grow(*args,**more); made[0].near=True; return made

# ---------------------------------------------------------------- ааракокра
# Кожен палець: суглоби від плесни до кінчика кігтя; останній відтинок — кіготь.
EAGLE_TOES=[([(.200,.046,.036),(.202,.044,.082),(.203,.026,.126),(.204,.0150,.172)],[(.204,.0240,.196),(.204,.0180,.222),(.204,.0015,.238)],.0165),
    ([(.194,.044,.032),(.177,.038,.074),(.161,.022,.108),(.148,.0140,.137)],[(.141,.0225,.155),(.134,.0165,.177),(.129,.0015,.190)],.0150),
    ([(.206,.044,.030),(.226,.038,.066),(.246,.022,.095),(.262,.0135,.120)],[(.271,.0215,.136),(.281,.0160,.155),(.287,.0015,.167)],.0145),
    ([(.198,.044,.004),(.194,.034,-.030),(.190,.0165,-.060)],[(.189,.0270,-.078),(.188,.0215,-.102),(.187,.0015,-.118)],.0150)]
def run_toe(joints): return curve_through(joints,60)
def shape_eagle_foot(p):
    d=cone(p,(.199,.215,.006),(.199,.105,.004),.0265,.0205,(1,1,1.12)); d=blend(d,cone(p,(.199,.105,.004),(.200,.050,.020),.0205,.0230),.016)
    for joints,_,thick in EAGLE_TOES:
        toe=run_toe(joints); toe_d=None
        for i,(a,z) in enumerate(zip(toe[:-6:6],toe[6::6])):
            s0,s1=i/9.,(i+1)/9.; r=lambda s:thick*(1-.30*s)*(1+.10*np.cos(s*TAU*(len(joints)-1))); part=cone(p,a,z,r(s0),r(min(s1,1)),(1,.92,1)); toe_d=part if toe_d is None else np.minimum(toe_d,part)
        d=blend(d,toe_d,.012)
    return np.maximum(d,.0008-p[...,1])
def cut_claw(joints,tip,thick,kind=KERATIN):
    base=np.array(joints[-1]); n=22; t=np.linspace(0,1,n); return sweep(curve_through([base+(np.array(joints[-2])-base)*.18,*tip],n),thick*.66*(1-t)**.62+.0005,sides=14,k=kind)
def ring_scutes(c,step=.0115):
    """Рівні поперечні щитки на плесні й пальцях; де пальці сходяться, шкіра гладка."""
    lines=[run_toe(j) for j,_,_ in EAGLE_TOES]; far=np.stack([cKDTree(l).query(c.v)[0] for l in lines],1); own=far.argmin(1); along=c.v[:,1].copy(); toe=c.v[:,1]<.052
    for i,l in enumerate(lines): mine=(own==i)&toe; along[mine]=((c.v[mine]-l[0])@unit(l[-1]-l[0]))
    n=c.normals(); front=ease(.10,.55,np.where(toe,n[:,1],n[:,2]))*ease(.030,.050,np.linalg.norm(c.v-[.200,.046,.026],axis=1)); wave=along/step%1; seam=1-ease(0,.13,wave)*ease(1,.87,wave); c.v=c.v-n*(seam*.0011*front)[:,None]; c.v[:,1]=np.maximum(c.v[:,1],.0006); return .52+.33*seam*front
def make_eagle_feet(b):
    rng=np.random.default_rng(21); shin=grow_ankle(b,(.080,.128,-.105),(.290,0,.125),lambda p,d:cut_soft(d+.024*ease(.176,.140,p[...,1]),.140-p[...,1],.012)); q=shin.v-[.199,0,.004]; shin.uv=np.stack([np.arctan2(q[:,0],q[:,2])/TAU*22/110,(40-46*shin.v[:,1])/110],1)
    foot=split(mesh_field(shape_eagle_foot,(.100,-.004,-.090),(.300,.225,.200),KERATIN,.0016)); q=foot.v-ANKLE; foot.uv=np.stack([q[:,0],q[:,1]+q[:,2]],1); shade=ring_scutes(foot); foot.most=.68
    fall=lambda q:np.stack([0*q[:,0],-1+0*q[:,0],-.10+0*q[:,0]],1); cuff=grow_near(Surface(shin),shin,rng,260,lambda p:ease(.205,.185,p[:,1])*ease(.146,.152,p[:,1])*1.6,fall,.040,.0066,(.50,.54),lift=.10,rows=5,curl=.20)
    claws=[(c,np.ones(len(c.v))) for c in (cut_claw(*toe) for toe in EAGLE_TOES)]
    for c,_ in claws: c.most=.55
    return finish_feet(b,[(shin,np.full(len(shin.v),.5)),(foot,shade),*claws,lay_on_skin(tuck_under_greaves(cuff,b),shin)],[24000,3600,1200,380])

# ---------------------------------------------------------------- мінотавр
HOOF=.092
def shape_hoof(p,side):
    """Половина роздвоєного копита: стінка нахилена вперед, носи сходяться, низ плаский."""
    x,y,z=np.moveaxis(p,-1,0); h=(y/HOOF).clip(0,1.2); swell=h*h; mid=.050-.036*swell; long=.112-.040*swell; t=((z-mid)/long).clip(-1,1); out=.0370-.0075*swell+.0015*bump(h-.35,.3); bend=.0050*ease(.2,1,t); cx=.200+side*(.0385-.0040*h-bend); wide=out*(1-.26*ease(.15,1,t)**1.4); q=np.sqrt(np.abs((x-cx)/wide)**2.2+np.abs((z-mid)/long)**2.2+1e-9); d=(q-1)*np.minimum(wide,long)*.9
    d=cut_soft(d,-(side*(x-.200)-.0042-.0050*ease(.10,.17,z)),.006); d=cut_soft(d,y-HOOF,.040); return cut_soft(d,.0008-y,.006)
def make_hooves(b):
    rng=np.random.default_rng(22)
    def pastern(p,d): d=blend(d,ball(p,(.199,.092,.010),(.044,.046,.052)),.024); d=blend(d,ball(p,(.200,.080,.016),(.073,.021,.082)),.016); return cut_soft(d,.062-p[...,1],.010)
    shin=grow_ankle(b,(.080,.050,-.105),(.310,0,.140),pastern); comb_paw(shin,[(.172,.45,.002),(.187,.30,.0),(.199,.05,.012)]); halves=[]
    for side in (1,-1):
        c=split(mesh_field(lambda p:shape_hoof(p,side),(.115,-.004,-.090),(.290,.116,.185),KERATIN,.0020)); wave=np.sin(c.v[:,1]/.0070*TAU*.5+c.v[:,2]*14)**2; wall=ease(.012,.022,c.v[:,1])*ease(HOOF,.080,c.v[:,1]); c.v=c.v+c.normals()*(.0009*(wave-.5)*wall)[:,None]; c.uv=np.stack([c.v[:,0]+c.v[:,2],c.v[:,1]],1); halves.append((c,.62+.10*(1-wave)*wall))
    dew=[]
    for x in (.176,.222): c=sweep(curve_through([(x,.112,-.038),(x,.092,-.058),(x,.070,-.062)],16),.0135*(1-np.linspace(0,1,16))**.45+.001,sides=16,k=KERATIN); dew.append((c,np.full(len(c.v),.72)))
    for c,_ in halves+dew: c.most=.74
    away=lambda q:np.stack([(q[:,0]-.199)*7,-1+0*q[:,0],(q[:,2]-.008)*7],1)
    feather=grow_near(Surface(shin),shin,rng,520,lambda p:ease(.098,.088,p[:,1])*ease(.062,.070,p[:,1])*1.6,away,lambda q:.040+.018*ease(.02,-.04,q[:,2]),.0048,(.76,.90),fall=.55,locks=110,lift=.12,rows=5,curl=.14)
    fur=feather[0]; fur.v[:,1]=np.where(fur.v[:,1]<.052,.036+.016*np.exp((fur.v[:,1]-.052)/.016),fur.v[:,1])
    return finish_feet(b,[(shin,np.full(len(shin.v),.76)),*halves,*dew,lay_on_skin(tuck_under_greaves(feather,b),shin)],[26000,3800,1200,380])

# ---------------------------------------------------------------- лапи
class Paw:
    """reach — кінчик середніх пальців, heel — п'ята; spread — крок між пальцями, thick — їхня товщина."""
    def __init__(s,reach,heel,spread,thick,height,claw,fur,count):
        s.reach,s.heel,s.spread,s.thick,s.height,s.claw,s.fur,s.count=reach,heel,spread,thick,height,claw,fur,count; s.root=reach-.034-thick*1.9; s.toes=[s.bend_toe(i) for i in (-1.5,-.5,.5,1.5)]; s.line=[(.172,.45,.002),(.187,.30,.0),(.199,.110,.004),(.201,height*.75,.055),(.203,height*.5,s.root),(.203,thick,reach)]
    def bend_toe(s,i):
        """Основа, кісточка й подушечка пальця; крайні коротші."""
        front=s.reach-(.017 if abs(i)>1 else 0); return np.array([(.203+i*s.spread*.80,s.thick*1.35+.006,front-s.thick*3.6),(.203+i*s.spread,s.thick*1.62+.004,front-s.thick*2.1),(.203+i*s.spread*1.05,s.thick*.98+.003,front-s.thick*.95)])
    def shape(s,p):
        half=s.spread*1.5+s.thick*.55; tall=s.height/half; back=(.199,s.height*.62,s.heel+.034); d=cone(p,(.199,.076,.004),(.202,s.height*.62,.045),.030,half*.92,(1,tall*.75,1)); d=blend(d,cone(p,back,(.203,s.height*.50,s.root),.031,half,(1,min(tall*.72,1),1)),.020); d=blend(d,ball(p,back,(.029,s.height*.62,.032)),.024); toes=None
        for base,knuckle,tip in s.toes: toe=blend(cone(p,base,knuckle,s.thick*.86,s.thick*1.08,(1,1.10,1)),cone(p,knuckle,tip,s.thick*1.08,s.thick*.90,(1,1.06,1)),.004); toes=toe if toes is None else np.minimum(toes,toe)
        d=cut_soft(blend(d,toes,.010),.0052-p[...,1],.004); pads=[ball(p,(tip[0],.0068,tip[2]-.002),(s.thick*.74,.0062,s.thick*.92)) for *_,tip in s.toes]+[ball(p,(.203,.0068,s.root+.002),(s.spread*1.25,.0062,.021))]; return np.maximum(blend(d,np.minimum.reduce(pads),.002),.0008-p[...,1])
def comb_paw(c,line):
    """Розгортка шерсті: згори гомілкою, далі плесном до пальців. Зсув 2.05 — плями того ж розміру, що на хвості."""
    path=curve_through(line,160); way=unit(np.gradient(path,axis=0)); i=cKDTree(path).query(c.v)[1]; q=c.v-path[i]; long=np.concatenate([[0],np.linalg.norm(np.diff(path,axis=0),axis=1).cumsum()]); up=np.cross(way[i],[1.,0,0]); c.uv=np.stack([np.arctan2(q[:,0],-(q*up).sum(1))*GRID,2.05+long[i]+(q*way[i]).sum(1)],1); return way[i]
def make_paws(paw,seed):
    def make(b):
        rng=np.random.default_rng(seed); foot=grow_ankle(b,(.090,-.004,min(paw.heel-.012,-.085)),(.300,0,paw.reach+.012),lambda p,d:blend(cut_soft(d,.074-p[...,1],.022),paw.shape(p),.030)); comb_paw(foot,paw.line); pad=ease(.0068,.0050,foot.v[:,1])*ease(-.10,-.45,foot.normals()[:,1]); claws=[]
        for _,knuckle,tip in paw.toes: end=tip+[0,paw.thick*.10,paw.thick*.62]; c=sweep(curve_through([end,end+[0,.0012,paw.claw*.45],[tip[0],max(.0016,end[1]-paw.claw*.62),end[2]+paw.claw]],14),paw.claw*.27*(1-np.linspace(0,1,14))**.6+.0004,sides=10,k=KERATIN); claws.append((c,np.full(len(c.v),.8)))
        near=cKDTree(curve_through(paw.line,160)); ways=unit(np.gradient(curve_through(paw.line,160),axis=0)); way=lambda q:ways[near.query(q)[1]]+[0,-.12,0]
        coat=grow_near(Surface(foot),foot,rng,paw.count,lambda p:.25+1.2*ease(.090,.078,p[:,1])*ease(.008,.016,p[:,1])*ease(paw.reach-paw.thick*.7,paw.reach-paw.thick*2.2,p[:,2]),way,paw.fur,paw.fur*.11,(.50,.40),lift=.09,rows=4,curl=.16); coat[0].v[:,1]=np.maximum(coat[0].v[:,1],.0015)
        return finish_feet(b,[(foot,.5+.5*pad),*claws,lay_on_skin(tuck_under_greaves(coat,b),foot)],[24000,3800,1200,380])
    return make
CAT=Paw(.182,-.044,.0245,.0165,.056,.0150,.014,420)
LION=Paw(.190,-.048,.0305,.0215,.066,.0190,.018,460)
HARE=Paw(.236,-.062,.0190,.0145,.050,.0110,.022,700)

PARTS={"aarakocra-feet":make_eagle_feet,"minotaur-feet":make_hooves,"tabaxi-feet":make_paws(CAT,23),"leonin-feet":make_paws(LION,24),"harengon-feet":make_paws(HARE,25)}
