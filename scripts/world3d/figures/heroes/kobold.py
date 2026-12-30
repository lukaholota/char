"""Кобольд за книгою монстрів: вузька довга паща, піднятий темний ніс, важке надбрів'я, два роги назад і рваний комір із луски.

Маска та сама, що в beasts.py: 0 світле, .5 барва гравця, 1 темне.
"""
from beast_feet import *
import dragon

EYES=[{"center":[.0400,.7915,.0945],"radius":.0150},{"center":[-.0400,.7915,.0945],"radius":.0150}]
BOUNDS=((-.105,.520,-.100),(.105,.880,.268))
def find_mouth(z): return np.interp(z,[.060,.074,.105,.160,.215,.260],[.7520,.7440,.7320,.7330,.7385,.7400])

def measure_neck(b,p,near):
    """Відстань до людської шиї, розтягнутої від осі: кобольдова товща, а на комірі вона знову сходиться з тілом."""
    q=p[near]; thin=lerp(1,1.08,ease(.600,.665,q[:,1])); axis=np.array([0,0,.012],np.float32); s=(q-axis)/np.stack([thin,0*thin+1,thin],1)+axis; far,i=cKDTree(b.raw).query(s,workers=-1); sign=((s-b.raw[i])*b.hn[i]).sum(1)
    out=np.full(p.shape[:3],1.,np.float32); out[near]=np.where(sign<0,-far,far)*thin-.0030; return out

def shape_skull(m):
    d=ball(m,(0,.792,.020),(.056,.050,.070)); d=blend(d,ball(m,(.030,.748,.046),(.028,.040,.050)),.026); d=blend(d,ball(m,(.028,.792,.080),(.023,.025,.036)),.020)
    upper=blend(cone(m,(0,.774,.074),(0,.7605,.205),.0420,.0240,(.86,1,1)),cone(m,(0,.761,.205),(0,.753,.228),.0215,.0135),.012)
    upper=blend(upper,cone(m,(0,.799,.092),(0,.772,.158),.0150,.0070),.016); upper=blend(upper,ball(m,(0,.7805,.215),(.0140,.0125,.0180)),.008); upper=blend(upper,ball(m,(.0095,.7800,.225),(.0095,.0100,.0115)),.006)
    lower=blend(cone(m,(0,.714,.058),(0,.7225,.206),.0365,.0158,(.84,1,1)),ball(m,(.030,.722,.058),(.025,.040,.052)),.022); lower=blend(lower,ball(m,(0,.7195,.212),(.0125,.0145,.0180)),.010)
    d=blend(d,cone(m,(0,.655,.012),(0,.722,.070),.0385,.0295,(1.05,1,1)),.014)
    return blend(blend(d,upper,.022),lower,.008)

def carve_face(m,d):
    c,r=np.array(EYES[0]["center"]),EYES[0]["radius"]; w=m-c; l=np.linalg.norm(w,axis=-1); front=unit(np.array([.82,.04,.57])); up=unit(np.array([0,1.,0])-front*front[1]); side=np.cross(up,front); a,h=w@side/np.maximum(l,1e-6),w@up/np.maximum(l,1e-6)
    d=np.maximum(d,-(l-r*1.30)); gap=.62*np.sqrt(np.maximum(1-(a/.88)**2,0)); open_=np.maximum(np.maximum(h-(gap*.55-.10*a),-h-gap*.85),-(w@front))*r
    d=blend(d,l-r*1.24,.005); d=np.maximum(d,-np.maximum(open_,-(l-r*.70))); d=np.maximum(d,-(l-r*1.02))
    brow=blend(cone(m,(.019,.8035,.128),(.049,.8140,.098),.0095,.0140),cone(m,(.049,.8140,.098),(.054,.832,.034),.0140,.0075),.008); d=blend(d,brow,.007)
    d=blend(d,cone(m,(.031,.766,.120),(.046,.756,.052),.0070,.0105),.012)
    d=np.maximum(d,-ball(m,(.0122,.7825,.2355),(.0044,.0036,.0080)))
    mouth=np.abs(m[...,1]-find_mouth(m[...,2]))-.0010; return -blend(-d,np.maximum(mouth,.070-m[...,2]),.0022)

def volume(b):
    low,high=np.array(BOUNDS[0]),np.array(BOUNDS[1]); axes=[np.arange(l,h,dragon.STEP) for l,h in zip(low,high)]; p=np.stack(np.meshgrid(*axes,indexing="ij"),-1).astype(np.float32); m=p.copy(); m[...,0]=np.abs(m[...,0])
    y,z=m[...,1],m[...,2]; neck=measure_neck(b,p,y<.760); ahead=ease(.690,.750,y)*.07+np.maximum(z-.060,0)*2*ease(.630,.690,y)
    return carve_face(m,blend(shape_skull(m),neck+ahead,.017)),low

def cut_skin(b):
    value,low=volume(b); v,f=surface_nets(value,low,dragon.STEP); c=Cloth(v,v[:,:2],f,PELT); part=trimesh.graph.connected_component_labels(trimesh.Trimesh(v,f,process=False).edges,node_count=len(v)); c=compact(c,(part==np.bincount(part).argmax())[f].all(1))
    c=outward(c,np.array([0,.74,.03])); relax(c,3,.5); c=split(c); low=.5665-.038*ease(0,-.03,c.v[:,2])
    # Позаду комір нижчий: під горбом крадькома інакше видно дірки в тілі.
    return trim(c,np.minimum(c.v[:,1]-low,.104-np.abs(c.v[:,0])))

def tile_scales(c,rng):
    """Клітинки Вороного: дрібні біля ока й на морді, великі на лобі та шиї. Повертає частку шва й власне число щитка."""
    x,y,z=c.v.T; size=.0082-.0026*bump(np.hypot(np.abs(x)-.042,np.hypot(y-.792,z-.095)),.030)+.0022*ease(.800,.835,y)+.0018*ease(.690,.640,y); pick=scatter(c,16000,rng); tree=cKDTree(c.v); local=size[tree.query(pick)[1]]; near=cKDTree(pick); alive=np.ones(len(pick),bool); kept=[]
    for i in range(len(pick)):
        if alive[i]: kept.append(i); alive[near.query_ball_point(pick[i],local[i]*.86)]=False
    dist,own=cKDTree(pick[kept]).query(c.v,k=2,workers=-1); return 1-ease(0,.36,(dist[:,1]-dist[:,0])/size),rng.random(len(kept))[own[:,0]],size

def paint_face(c,seam,roll):
    """Світлі нижня щелепа, горло й груди; темні щитки зверху, ніс, паща та обвідка ока."""
    n=c.normals(); x,y,z=c.v.T; side=np.abs(x); mouth=find_mouth(z)
    jaw=ease(.0015,-.0045,y-mouth)*ease(.030,.075,z); throat=ease(.705,.690,y)*ease(.05,.65,n[:,2]-n[:,1]*.6)*ease(.050,.030,side); pale=np.maximum(jaw,throat)
    mask=np.full(len(c.v),.50)+.09*seam*(1-.6*pale); top=ease(.0,.55,n[:,1])*ease(.755,.785,y)+ease(.70,.66,y)*ease(.012,-.02,z); mask+=.18*(roll>.72)*np.minimum(top,1)*(1-seam)
    mask=lerp(mask,.18+.14*seam+.08*(roll>.82),pale)
    nose=ease(1.40,.95,np.sqrt((side/.023)**2+((y-.783)/.014)**2+((z-.228)/.021)**2)); eye=np.linalg.norm(np.stack([side,y,z],1)-EYES[0]["center"],axis=1)/EYES[0]["radius"]
    mask=lerp(mask,.84,nose); mask=np.maximum(mask,.86*ease(1.55,1.20,eye)); mouth_=ease(.0045,.0022,np.abs(y-mouth))*ease(.072,.080,z)*ease(.030,.010,side-.030)
    return np.maximum(mask,.95*mouth_).clip(0,1)

def cut_blade(at,way,long,wide,flat=.30,droop=.0):
    """Плоска загострена луска коміра; товщина вздовж x."""
    way=unit(np.asarray(way,float)); at=np.asarray(at,float); n=18; t=np.linspace(0,1,n); path=curve_through([at-way*wide*.9,at+way*long*.45,at+way*long+[0,-droop,0]],n); a=np.linspace(0,TAU,14,endpoint=False)
    return sweep(path,wide*(1-t)**.80+.0004,k=PELT,section=np.stack([np.cos(a),np.sin(a)*flat],1),up=[1.,0,0]),np.repeat(.56+.36*ease(.35,1,np.linspace(0,1,n+6)),14)

FRILL=[((.040,.826,-.022),(.42,.45,-1),.074,.0130),((.050,.804,-.028),(.62,.20,-1),.090,.0145),((.054,.778,-.026),(.75,-.02,-1),.086,.0140),((.052,.752,-.018),(.82,-.24,-1),.078,.0130),
    ((.050,.730,-.002),(.90,-.45,-1),.064,.0118),((.045,.710,.020),(.90,-.72,-.9),.050,.0105),((.036,.698,.046),(.75,-1,-.75),.034,.0090),((.022,.832,-.042),(.22,.34,-1),.062,.0115),
    ((.052,.791,-.006),(1,.12,-1),.054,.0100),((.056,.765,.006),(1,-.14,-1),.050,.0098),((.054,.740,.020),(1,-.45,-.9),.040,.0088)]
def grow_frill(s):
    out=[]
    for at,way,long,wide in FRILL:
        root=s.land(np.array([at],float),reach=.05)[0][0]; blade,mask=cut_blade(root,way,long,wide,droop=.004); out+=[(blade,mask),(mirror(blade),mask)]
    for z,long in ((-.010,.046),(-.034,.044),(-.052,.036)):
        root=s.drop(np.array([[0,1.,z]]),[0,-1,0])[0]; out.append(cut_blade(root,(0,.55,-1),long,.0115))
    return out

def grow_horns():
    """Два головні роги назад і вгору з кільцями приросту та по малому ріжку під ними."""
    n=110; t=np.linspace(0,1,n); saw=lambda q:(1-(q%1))**1.6; big=curve_through([(.025,.822,.034),(.035,.858,.002),(.046,.884,-.044),(.054,.904,-.092),(.057,.934,-.126)],n); small=curve_through([(.044,.806,.012),(.060,.818,-.026),(.068,.826,-.066)],50); u=np.linspace(0,1,50)
    horns=[sweep(big,(.0170*(1-t)**.80+.0008)*(1+.11*saw(t*11)*(1-t)**.4),sides=22,k=HORN),sweep(small,.0078*(1-u)**.75+.0006,sides=14,k=HORN)]
    return [(c,np.full(len(c.v),.5)) for horn in horns for c in left_right(horn)]

def grow_teeth(s):
    out=[]
    for z,long,up in ((.214,.0125,-1),(.190,.0070,-1),(.165,.0095,-1),(.140,.0062,-1),(.116,.0072,-1),(.094,.0052,-1),(.200,.0080,1),(.128,.0055,1)):
        y=find_mouth(z)-up*.0040; root=s.drop(np.array([[.3,y,z]]),[-1,0,0])[0]+[-.0016,up*.0006,0]; tip=root+[.0030,up*long,-.0014]
        tooth=sweep(curve_through([root-[0,up*.002,0],(root+tip)/2+[.0012,0,0],tip],12),.0029*(1-np.linspace(0,1,12))**.75+.0003,sides=10,k=KERATIN); out+=[(c,np.full(len(c.v),.04)) for c in left_right(tooth)]
    return out

def head(b):
    rng=np.random.default_rng(7); c=cut_skin(b); seam,roll,size=tile_scales(c,rng); calm=ease(1.2,1.8,np.linalg.norm(np.stack([np.abs(c.v[:,0]),c.v[:,1],c.v[:,2]],1)-EYES[0]["center"],axis=1)/EYES[0]["radius"]); mask=paint_face(c,seam,roll); soft=c.copy()
    c.v=c.v-c.normals()*(seam*size*.12*calm)[:,None]; c.v[:,2]+=dragon.fill_nape(soft.v); x,y,z=c.v.T; c.uv=np.stack([np.arctan2(x,z-.01)*.075,0*y],1); s=Surface(soft)
    return [(c,mask),*grow_frill(s),*grow_horns(),*grow_teeth(s)]

def make_head(b):
    pieces=head(b); return Part("head",[(c,["bone","head"]) for c,_ in pieces],np.zeros(len(b.v),bool),[110000,13000,4200,1100],space="head",more={"eyes":EYES},paint=paint_nearest(pieces))

# ---------------------------------------------------------------- ноги
# Суглоби пальця від плесни, потім кінчик кігтя й товщина. Останній — задній палець.
TOES=[([(.200,.040,.052),(.201,.040,.100),(.202,.024,.138),(.203,.0155,.166)],(.204,.0015,.218),.0215),
    ([(.190,.038,.050),(.170,.034,.090),(.154,.022,.120),(.144,.0145,.142)],(.132,.0015,.188),.0190),
    ([(.212,.038,.050),(.234,.034,.086),(.254,.022,.114),(.266,.0145,.134)],(.281,.0015,.176),.0190),
    ([(.190,.060,.030),(.176,.056,.006),(.170,.040,-.006)],(.166,.012,-.026),.0120)]
def shape_leg(p,skin):
    """Під коліном гомілка відходить назад у п'яту-скакальний суглоб, а плесно спускається вперед до пальців."""
    y=p[...,1]; limb=cone(p,(.170,.420,-.004),(.180,.315,-.030),.0480,.0430); limb=blend(limb,cone(p,(.180,.315,-.030),(.193,.180,-.078),.0420,.0250),.020); limb=blend(limb,ball(p,(.193,.175,-.082),(.028,.032,.032)),.014)
    limb=blend(limb,cone(p,(.193,.175,-.074),(.200,.046,.050),.0250,.0285,(1.12,1,1)),.012); limb=blend(limb,ball(p,(.200,.040,.052),(.044,.027,.040)),.016)
    d=blend(limb,np.maximum(skin,.372-y),.030)
    for joints,_,thick in TOES:
        toe=curve_through(joints,40); toe_d=None
        for i,(a,z) in enumerate(zip(toe[:-4:4],toe[4::4])):
            r=lambda s:thick*(1-.30*s)*(1+.10*np.cos(s*TAU*(len(joints)-1))); part=cone(p,a,z,r(i/10),r(min((i+1)/10,1)),(1,.92,1)); toe_d=part if toe_d is None else np.minimum(toe_d,part)
        d=blend(d,toe_d,.012)
    return np.maximum(d,.0008-y)

def make_feet(b):
    far=measure_shin(b)
    def field(p): return shape_leg(p,fill_near(far,np.array((.070,-.004,-.135)),p.shape[:3])-.0014)
    leg=mesh_field(field,(.070,-.004,-.135),(.305,TOP+.02,.195),PELT,.0019); leg=split(trim(leg,TOP-leg.v[:,1])); x,y,z=leg.v.T; n=leg.normals()
    lines=[curve_through(j,40) for j,_,_ in TOES]; gaps=np.stack([cKDTree(l).query(leg.v)[0] for l in lines],1); own=gaps.argmin(1); along=y.copy(); toe=(y<.062)&(z>.040)
    for i,l in enumerate(lines): mine=(own==i)&toe; along[mine]=(leg.v[mine]-l[0])@unit(l[-1]-l[0])
    wave=along/.0125%1; seam=(1-ease(0,.16,wave)*ease(1,.84,wave))*ease(.10,.55,np.where(toe,n[:,1],n[:,2]))*ease(.30,.22,y); leg.v=leg.v-n*(seam*.0012)[:,None]; leg.v[:,1]=np.maximum(leg.v[:,1],.0006)
    spots=np.sin(x*190+np.sin(y*160)*2)*np.sin(y*170+np.sin(z*210)*2)*np.sin(z*180+x*90); patch=ease(.18,.30,spots)*ease(.20,.30,y)*ease(.2,-.3,n[:,0]*-1)
    mask=.5+.30*seam+.24*patch+.12*ease(.030,.012,y); leg.uv=np.stack([np.arctan2(x-.19,z)*.075,0*y],1); leg.least=.72
    claws=[(c,np.full(len(c.v),.90)) for c in (cut_claw(joints,[tuple((np.array(joints[-1])+tip)/2+[0,.006,0]),tip],thick*1.08) for joints,tip,thick in TOES)]
    return finish_feet(b,[(leg,mask),*claws],[24000,3600,1200,380])

# ---------------------------------------------------------------- хвіст
TAIL_NODES=[(0,.985,-.075),(.010,.885,-.160),(.030,.755,-.230),(.070,.620,-.295),(.130,.500,-.370),(.205,.425,-.455),(.285,.405,-.535),(.350,.450,-.585),(.385,.545,-.590),(.392,.640,-.555)]
def make_tail(b):
    n=360; t=np.linspace(0,1,n); path=curve_through(TAIL_NODES,n); r=.060*(1-t)**.88+.0050; body=sweep(path,r,sides=32,k=PELT); near=cKDTree(path).query(body.v)[1]; way=unit(np.gradient(path,axis=0)); under=unit(np.array([0,-.55,1.])-way*(way@[0,-.55,1.])[:,None]); belly=ease(.35,.80,(unit(body.v-path[near])*under[near]).sum(1))
    along=t[near]; wave=(along*11.5+.10*np.sin(body.v[:,0]*260))%1; band=ease(0,.10,wave)*ease(.52,.42,wave)*ease(.14,.24,along); ring=(along*48)%1; plate=1-ease(0,.20,ring)*ease(1,.80,ring)
    mask=lerp(.50+.36*band,.16+.20*plate,belly); body.v=body.v-body.normals()*(.0012*plate*(.35+.65*belly))[:,None]; body.uv=np.stack([body.uv[:,0],0*along],1)
    return Part("tail",[(body,"tail")],np.zeros(len(b.v),bool),[16000,2600,900,260],tail=curve_through(TAIL_NODES,10),paint=paint_nearest([(body,mask)]))

# ---------------------------------------------------------------- пов'язка на стегнах
def rag(b):
    rng=np.random.default_rng(31); sh=skirt_shell(b,[trunk(b)]+legs_cloth(WOOL),1.040,.560,cols=360,flare=.06); fold=pleats(rng,19,.0085,.10,.10)
    def torn(T,A): return .030*np.sin(A*23+1.3)*np.sin(A*9)+.016*np.abs(np.sin(A*41))+.006*np.sin(A*97)
    def flap(mid,half,long): return lambda T,A:np.minimum((half*(1-.34*T)+.05*np.sin(T*23+mid)*T-np.abs(turn_gap(A,mid)))*.45,long+torn(T,A)*1.6-.16*(turn_gap(A,mid)/half)**2-T)
    wrap=lambda T,A:.20+.035*np.cos(2*A)+torn(T,A)-T
    edge=lambda T,A:np.maximum.reduce([wrap(T,A),flap(0,.55,.93)(T,A),flap(np.pi,.62,.72)(T,A)])
    cloth=sh.make(.0085,WOOL,fold,edge,fine=0); return cloth,line_cloth(cloth,WOOL,.0030,WOOL)
def make_rag(b):
    cloth,out=rag(b); u=Surface(cloth); loop=around(u,np.array([0,1.012,.030]),[1,0,0],[0,0,1],220,.36,5); cords=[cord(u,loop+[0,lift,0],.0062,LEATHER,True,twisted=True) for lift in (.006,-.012)]
    y,arm,leg,hand=skin_parts(b); return Part("legs",hold(out,"skirt")+hold(cords,"belt"),(y>.93)&(y<1.02)&(arm+hand<.1),[40000,3600,1400,500])

PARTS={"kobold-head":make_head,"kobold-feet":make_feet,"kobold-tail":make_tail,"rag-loincloth":make_rag}
