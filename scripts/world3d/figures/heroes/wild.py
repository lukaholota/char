"""Голови гіфа, локсодона, ящеролюда, гранга й хадозі з моделей звірів (take_head.py); хобот, бивні, гребінь, бакенбарди й шерсть свої. Кобольд — коротка морда драконородженого з власними ріжками."""
from beasts import *
import dragon

def fill_neck(m,d,back=-.055,low=.655,wide=.080):
    """Зрізає тулуб звіра й ставить на його місце потилицю та шию."""
    d=cut_soft(np.maximum(d,back-m[...,2]),low-m[...,1],.030); d=blend(d,ball(m,(0,.775,-.012),(wide,.086,.086)),.030); return blend(d,ball(m,(0,.685,.004),(.066,.088,.062)),.035)
def turn_up(v,angle): c,s=np.cos(angle),np.sin(angle); return np.stack([v[:,0],v[:,1]*c+v[:,2]*s,v[:,2]*c-v[:,1]*s],1)
def draw_coat(made,p,near,share): drawn=made.read_mask(p,near); return .5+(drawn-np.median(drawn))*share

GIFF_NOSE=(0,.705,.165)
GIFF_EYE=Eye((.0550,.8200,.0740),.0145,(.75,.05,1),(-.10,1,0),.80,.46,.42)
def place_giff(v): q=(v-[0,2.1,3.35])*[.098,.098,.108]+[0,.820,.084]; q[:,0]*=1+.30*ease(.780,.715,q[:,1]); return q
def soften_lips(m,d):
    """Дрібні ямки губ спрощення рве на клапті: засипаємо все, що вужче 16 мм, і загладжуємо."""
    from scipy.ndimage import gaussian_filter, grey_opening
    front=ease(.085,.105,m[...,2]); middle=ease(.024,.014,np.abs(m[...,0])); share=front*np.maximum(ease(.742,.732,m[...,1]),middle*ease(.785,.765,m[...,1]))*ease(.655,.665,m[...,1])
    return lerp(d,gaussian_filter(grey_opening(d,9),.0040/STEP),share)
def shape_giff(m,d):
    d=soften_lips(m,d); return blend(fill_neck(m,cut_soft(d,m[...,1]-.900,.030),-.045,.640,.088),ball(m,(.045,.690,.050),(.055,.050,.060)),.040)
def paint_giff(c,made):
    q=fold(c.v); mask=draw_coat(made,c.v,12,.7)-.22*ease(.735,.690,q[:,1])*ease(.09,.14,q[:,2]); hole=near_spot(q,(.030,.745,.158),(.010,.008,.012)); return np.maximum(mask,np.maximum(line_eyes(GIFF_EYE,q)*.9,hole*.9)).clip(0,1)
def make_giff(b):
    rng=np.random.default_rng(21); made=Sculpture("giff",place_giff); c=comb(carve(b,made,GIFF_EYE,((-.150,.560,-.110),(.150,.940,.215)),shape_giff),GIFF_NOSE); s=Surface(c)
    beard=grow(s,c,rng,1500,lambda p:near_spot(fold(p),(.082,.700,.040),(.030,.040,.040)),lambda q:np.stack([np.sign(q[:,0])*.35,-1+0*q[:,0],.10+0*q[:,0]],1),.060,.0030,(1,.80),fall=.40,locks=130,lift=.10,rows=5,curl=.12)
    return [(c,paint_giff(c,made)),beard]

LOX_NOSE=(0,.720,.120)
LOX_EYE=Eye((.0640,.7950,.0660),.0125,(1,-.02,.60),(-.10,1,0),.84,.42,.42)
def place_loxodon(v): q=(v-[0,0,1.4])*.042+[0,.795,.075]; q[:,1]=np.where(q[:,1]>.795,.795+(q[:,1]-.795)*.86,q[:,1]); return q
def shape_loxodon(m,d):
    d=np.maximum(d,-np.maximum(np.maximum(m[...,1]-.722,.02-m[...,2]),m[...,0]-.090)); d=blend(d,cone(m,(0,.750,.078),(0,.672,.122),.050,.037),.024); d=blend(d,ball(m,(.044,.712,.085),(.026,.028,.034)),.020)
    return blend(blend(d,ball(m,(0,.700,.030),(.066,.060,.055)),.030),ball(m,(0,.685,.004),(.070,.090,.066)),.035)
def paint_loxodon(c,made): q=fold(c.v); return np.maximum(draw_coat(made,c.v,8,.8),line_eyes(LOX_EYE,q)*.9).clip(0,1)
def grow_trunk():
    path=curve_through([(0,.735,.085),(0,.672,.128),(0,.590,.168),(0,.500,.196),(0,.415,.222),(.004,.355,.262),(.010,.360,.310),(.014,.395,.330)],240); t=np.linspace(0,1,240); ring=np.sin(t*TAU*46)
    return sweep(path,(.0400*(1-t)**.75+.0135)*(1+.030*ring*(1-.5*t)),sides=30,k=PELT),t,ring,path
def make_loxodon(b):
    made=Sculpture("loxodon",place_loxodon); c=comb(carve(b,made,LOX_EYE,((-.245,.560,-.110),(.245,.950,.185)),shape_loxodon),LOX_NOSE); trunk,t,ring,path=grow_trunk(); trunk.hangs=True; near=cKDTree(path).query(trunk.v)[1]
    tusk=curve_through([(.040,.722,.095),(.066,.672,.138),(.088,.632,.205),(.090,.640,.275),(.074,.685,.320)],70); u=np.linspace(0,1,70); tusks=left_right(sweep(tusk,.0150*(1-u)**.55+.0010,sides=18,k=HORN))
    return [(c,paint_loxodon(c,made)),(trunk,(.52-.16*ring+.12*t).clip(0,1)[near]),*[(one,np.full(len(one.v),.12)) for one in tusks]]

LIZARD_NOSE=(0,.745,.215)
LIZARD_EYE=Eye((.0600,.8060,.0820),.0140,(1,.10,.60),(-.16,1,0),.84,.40,.44)
def place_lizard(v): q=turn_up((v-[0,.925,.33])*[.58,.56,.56],.14)+[0,.806,.088]; return q
def shape_lizard(m,d): return fill_neck(m,d,-.070,.640,.076)
def paint_lizard(c,made):
    from tortoise import lay_scales
    q=fold(c.v); rng=np.random.default_rng(5); fine,wide=(lay_scales(c.v,size,rng) for size in (.0105,.0190)); cell=lerp(wide,fine,ease(.03,.09,q[:,2])); mask=draw_coat(made,c.v,9,.7); calm=ease(1.1,1.9,np.linalg.norm(q-LIZARD_EYE.c,axis=1)/LIZARD_EYE.r)*ease(.600,.640,c.v[:,1]); c.v=c.v+c.normals()*((ease(0,.42,cell)-.75)*lerp(.0024,.0013,ease(.03,.09,q[:,2]))*calm)[:,None]; mask=lerp(mask,.95,ease(.26,.05,cell)*.85); return np.maximum(mask,line_eyes(LIZARD_EYE,q)*.9).clip(0,1)
def raise_crest(c):
    """Гребінь від чола до карка: пласкі шипи в три ряди, найвищі на тімені."""
    s=Surface(c); made=[]
    for side,count,share in ((0,13,1.),(.030,10,.62)):
        for angle in np.linspace(-.25,2.05,count)+(.09 if side else 0):
            way=unit(np.array([side*6,np.cos(angle),-np.sin(angle)])); at=s.drop((np.array([side,.755,-.005])+way*.4)[None],-way)[0]; long=share*(.032+.052*np.sin(np.pi*np.clip((angle+.35)/2.5,0,1))); path=curve_through([at-way*.006,at+way*long*.5+[0,0,-long*.12],at+way*long+[0,0,-long*.50]],14); a=np.linspace(0,TAU,12,endpoint=False)
            made+=[one for one in (left_right(x) if side else [x] for x in [sweep(path,long*.27*(1-np.linspace(0,1,14))**.7+.0004,sides=12,k=HORN,section=np.stack([np.cos(a)*.55,np.sin(a)],1),up=[0,.2,-1.])]) for one in one]
    return made
def make_lizard(b):
    made=Sculpture("lizardfolk",place_lizard); c=comb(carve(b,made,LIZARD_EYE,((-.130,.560,-.115),(.130,.925,.260)),shape_lizard),LIZARD_NOSE); return [(c,paint_lizard(c,made)),*[(one,np.full(len(one.v),.75)) for one in raise_crest(c)]]

FROG_NOSE=(0,.790,.150)
FROG_EYE=Eye((.0930,.8250,.0660),.0310,(1,.12,.80),(-.10,1,0),.95,.74,.70)
def place_frog(v): return (v-[0,.78,.53])*[.232,.262,.300]+[0,.825,.068]
def shape_frog(m,d): return fill_neck(m,d,-.060,.655,.078)
def paint_frog(c,made):
    q=fold(c.v); rng=np.random.default_rng(3); seeds=c.v[rng.choice(len(c.v),110,replace=False)]; size=rng.uniform(.006,.014,110); far,i=cKDTree(seeds).query(c.v); spots=ease(1.15,.85,far/size[i])*ease(.755,.785,q[:,1])*(1-ease(1.35,1.05,np.linalg.norm(q-FROG_EYE.c,axis=1)/FROG_EYE.r)); low=ease(.775,.745,q[:,1])*ease(-.02,.03,q[:,2]); mouth=near_spot(np.stack([q[:,0]*0,q[:,1]-(.7735-.10*np.abs(q[:,0]).clip(0,.1)),q[:,2]],1),(0,0,.110),(1,.0030,.060))
    return np.maximum.reduce([lerp(.5,.10,low),spots*.95,line_eyes(FROG_EYE,q,1.2)*.8,mouth*.6]).clip(0,1)
def make_frog(b):
    made=Sculpture("grung",place_frog); c=comb(carve(b,made,FROG_EYE,((-.150,.560,-.110),(.150,.900,.185)),shape_frog),FROG_NOSE); return [(c,paint_frog(c,made))]

APE_NOSE=(0,.752,.130)
APE_EYE=Eye((.0255,.7860,.0800),.0128,(.10,.02,1),(-.08,1,0),.86,.46,.42)
def place_ape(v): return (v-[0,.263,.478])*[1.32,1.16,1.15]+[0,.786,.092]
def shape_ape(m,d): return fill_neck(m,np.maximum.reduce([d,.655-m[...,1],m[...,0]-(.078+.024*ease(.70,.74,m[...,1]))]),-.060,.665,.078)
def frame_face(q): return np.hypot(q[:,0]/.050,(q[:,1]-.745)/np.where(q[:,1]>.745,.066,.090))
def paint_ape(c,made):
    q=fold(c.v); bare=ease(1.10,.92,frame_face(q))*ease(.055,.080,q[:,2]); mask=lerp(draw_coat(made,c.v,7,.5),(.16+(made.read_mask(c.v,7)-.5)*.35),bare); hole=near_spot(q,(.0080,.737,.128),(.0050,.0040,.010)); mouth=near_spot(np.stack([q[:,0]*0,q[:,1]-.7065,q[:,2]],1),(0,0,.120),(1,.0022,.030))*ease(.034,.026,q[:,0]); return np.maximum.reduce([mask,line_eyes(APE_EYE,q)*.85,hole*.9,mouth*.8]).clip(0,1)
def make_ape(b):
    rng=np.random.default_rng(8); made=Sculpture("hadozee",place_ape); c=comb(carve(b,made,APE_EYE,((-.130,.560,-.110),(.130,.920,.170)),shape_ape),APE_NOSE); s=Surface(c)
    back=lambda q:np.stack([np.sign(q[:,0])*.35*ease(.0,.03,np.abs(q[:,0])),-.35+1.1*ease(.80,.85,q[:,1]),-.9+0*q[:,0]],1); mane=grow(s,c,rng,5000,lambda p:np.maximum(ease(1.02,1.22,frame_face(fold(p))),ease(.01,-.03,p[:,2]))*ease(.62,.67,p[:,1])*ease(.092,.082,np.abs(p[:,0])),back,.034,.0032,(.85,.56),fall=.45,locks=260,lift=.09,rows=5,curl=.12)
    return [(c,paint_ape(c,made)),mane]

def shorten_snout(v): v=v.copy(); far=.012*np.log1p(np.exp((v[:,2]-.158)/.012)); v[:,2]-=.52*far; v[:,1]+=.10*far; return v
def make_kobold(b):
    """Драконячий череп без великих рогів: коротша морда, малі ріжки над бровами й на вилицях."""
    skin,*spikes=dragon.head(b); kept=[skin,*spikes[4:]]
    for c in kept: c.v=shorten_snout(c.v)
    s=Surface(skin)
    for at,way,long,r in (((.030,.850,.052),(.25,1,-.35),.044,.0088),((.050,.835,.020),(.55,.9,-.55),.052,.0092),((.066,.800,-.012),(.95,.45,-.8),.040,.0080)):
        q=s.land(np.array([at]),reach=.06)[0][0]; w=unit(np.array(way,float)); t=np.linspace(0,1,24); kept+=left_right(sweep(curve_through([q-w*.008,q+w*long*.55+[0,0,-.003],q+w*long+[0,.010,-.004]],24),r*(1-t)**.7*(1+.08*((1-t*6%1)))+.0004,sides=14,k=HORN))
    return kept
def kobold_head(b): return Part("head",[(c,["bone","head"]) for c in make_kobold(b)],BARE(b),[110000,13000,4200,1100],space="head",more={"eyes":dragon.EYES})

BUDGET=[110000,14000,4200,1200]
def loosen(make):
    """Великі повіки й паща забирали весь запас трикутників L2, і решта голови зникала: там незрушною лишається кожна шоста точка, а на пащі, де такі точки рвуть складку губ, — жодної."""
    def cut(b):
        part=make(b); hold=part.held; part.held=lambda p:hold(p)&np.where(np.sin(p.round(4)@[911.,2713.,613.])*43758.5453%1<.17,0b111,0b011)&np.where(p[:,2]>.115,0b001,0b111); return part
    return cut
PARTS={"giff-head":loosen(build(make_giff,GIFF_EYE,BUDGET,(0,.720,.150),(.070,.050,.060))),"loxodon-head":build(make_loxodon,LOX_EYE,[110000,16000,4800,1400],(0,.720,.110),(.060,.050,.060)),"lizardfolk-head":build(make_lizard,LIZARD_EYE,[120000,24000,5200,1400],(0,.735,.170),(.060,.045,.080)),
    "grung-head":loosen(build(make_frog,FROG_EYE,BUDGET,(0,.780,.120),(.090,.030,.060))),"hadozee-head":build(make_ape,APE_EYE,BUDGET,(0,.735,.110),(.045,.055,.050)),"kobold-head":kobold_head}
