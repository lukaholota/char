"""Інкуб і сукуб: чокер із кільцем, ремені на голому торсі, корсет зі шнурівкою й спідниця з розрізом, манжети з кільцями, батіг на поясі."""
from pathlib import Path
from layers import *
from cut_gear import around,buckle,stud
from outfit_barbarian import harness
from outfit_warlock import chain
from mend_rims import read_rows
from binary_pack import read_pack
from scipy.interpolate import PchipInterpolator

WEAR=Path(__file__).resolve().parents[4]/"public/world3d/figures/wear"
HIPS=np.array([0,1.050,.032])

def list_circle(center,u,v,r,n=48):
    a=np.linspace(0,TAU,n,endpoint=False); return center+(np.cos(a)[:,None]*u+np.sin(a)[:,None]*v)*r
def hang_ring(at,wide=.017,thick=.0028):
    return [sweep(list_circle(at,np.array([1.,0,0]),np.array([0,1.,0]),wide),thick,10,closed=True,k=STEEL)]
def choker(b):
    """Шкіряна смуга з заклепками; спереду кільце."""
    a=np.linspace(0,TAU,90,endpoint=False); r=neck_size(b,a); s=Surface(bare_neck(b)); loop=np.stack([np.sin(a)*r,0*a+1.532,np.cos(a)*r+.005],1)
    band_=ribbon(s,loop,.026,.0032,LEATHER,closed=True,cols=11); u=Surface(band_); studs=[stud(u,q,.0040,.0034,STEEL) for q in loop[8:83:9]]
    front=u.drop(np.array([[0,1.528,.4]]*2),[0,0,-1.])[0]
    return [band_]+studs+hang_ring(front+[0,-.019,.006]),front+[0,-.036,.006]
def read_trousers():
    """Уже піднятий верх штанів: пояс лягає поверх нього, інакше штани проколюють пояс ззаду."""
    rows=[read_rows(read_pack(WEAR/f"{name}-0.bin")) for name in ("bard-trousers","knight-greaves")]
    return [Cloth(spots,spots[:,:2],faces) for _,spots,faces in rows]
def hip_belt(b,under):
    u=Surface(*under); loop=around(u,HIPS,[1,0,0],[0,0,1],260,.36,5); w=ribbon(u,loop,.052,.0060,LEATHER,closed=True,cols=17,gap=.004); s=Surface(w)
    front=s.drop(np.array([[0,1.050,.6]]*2),[0,0,-1.])[0]; out=[w]+[stitches(s,loop+[0,g,0],.0090,.0055,.0007,closed=True) for g in (.019,-.019)]
    out+=buckle(front,[1,0,0],[0,-.05,1.],.050,.062,.0036,BRASS)+[stud(s,loop[int(share*260)],.0055,.0042,STEEL) for share in (.08,.14,.86,.92)]
    return out,w
def whip(over):
    """Батіг, скручений у бухту на стегні."""
    s=Surface(*over); seat=s.drop(np.array([[-.6,.975,.045]]*2),[1.,0,0])[0]+[-.012,0,0]
    turns=np.linspace(0,3.2*TAU,320); r=.060-.0022*turns/TAU
    coil=seat+np.stack([-.0030*turns/TAU,np.cos(turns)*r-.072,np.sin(turns)*r*.82],1)
    tail=curve(np.array([coil[-1],seat+[-.020,-.150,-.020],seat+[-.014,-.215,-.008]]),.004,.02)
    grip=curve(np.array([seat+[-.016,.048,.010],seat+[-.022,-.070,.022]]),.004,.002)
    loop=curve(np.array([seat+[.010,.078,0],seat+[-.016,.010,0],seat+[.008,-.020,0]]),.003,.012)
    return [sweep(coil,.0052,9,k=LEATHER),sweep(tail,.0030,7,k=DARK),sweep(grip,.0100,12,k=DARK),sweep(loop,.0046,8,k=DARK),
        lathe(dome(.0130,.010),grip[0],grip[0]-grip[-1],20,BRASS),lathe(dome(.0118,.006),grip[-1],grip[-1]-grip[0],20,BRASS)]

def make_harness(b):
    skin=trunk(b); legs=legs_cloth(LEATHER); straps=harness(b,skin); neck,hook=choker(b)
    s=Surface(skin); chest_ring=s.drop(np.array([[0,1.300,.4]]*2),[0,0,-1.])[0]+[0,.028,.010]
    lead=chain(np.array([hook,(hook+chest_ring)/2+[0,0,.016],chest_ring]),.0052); belt,w=hip_belt(b,[skin]+legs+read_trousers())
    return Part("torso",hold(straps+lead,["only","spine_01","spine_02","spine_03","clavicle_l","clavicle_r"])+hold(neck,["only","neck_01","spine_03"])+hold(belt+whip([w,skin]+legs),"belt"),np.zeros(len(b.v),bool),[90000,11000,4200,1400])

TOP_X,TOP_Y=(0,.028,.048,.070,.094,.116,.160),(1.332,1.372,1.388,1.393,1.387,1.370,1.342)
TOP=PchipInterpolator(TOP_X,TOP_Y)  # округлі чашки замість ламаної, ті самі опорні точки
def cut_line(v):
    """Верх корсета: серцем спереду, рівно ззаду."""
    return np.where(v[:,2]>.012,TOP(np.minimum(np.abs(v[:,0]),TOP_X[-1])),1.335)
def lift_off_skin(b,c,least=.007):
    """Корсет шиється на чоловічому тілі, і згладжений крій топить груди в шкірі: повертаємо його над нею."""
    s=Surface(compact(Cloth(b.v,b.v[:,:2],b.f),np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.9))  # trunk() не має шкіри під пахвою й біля кореня руки
    for _ in range(3): n,q=s.near(c.v,9); c.v=c.v+n*np.clip(least-((c.v-q)*n).sum(1),0,.04)[:,None]
    return c
def laced_corset(b):
    shell=lift_off_skin(b,chest(b,.0075,LEATHER,cut_line)); s=Surface(shell); out=line_cloth(shell,SATIN,.0030,LEATHER)
    for e in list_edges(shell):
        if e[:,1].mean()>1.2: out.append(rim(s,soften(spread(e,.003,True)[0][:-1],2,True),.013,.0022,BRAID))
    def seam(x,z,y0,y1,way): ys=np.linspace(y0,y1,30); return s.drop(np.stack([0*ys+x,ys,0*ys+z],1),way)
    for x in (.062,.098):
        for sg in (1,-1): out.append(cord(s,seam(sg*x,.5,1.015,1.356 if x<.08 else 1.345,[0,0,-1.]),.0022,DARK))
    sides=[seam(sg*.022,.5,1.040,1.348,[0,0,-1.]) for sg in (1,-1)]; steps=np.arange(0,30,4)
    for i,j in zip(steps[:-1],steps[1:]):
        for one,other in ((0,1),(1,0)): out.append(cord(s,np.linspace(sides[one][i],sides[other][j],14)+[0,0,.004],.0019,GUT))
    out+=[stud(s,side[i],.0046,.0034,BRASS) for side in sides for i in steps]
    return shell,out
def halter(b,shell,hook):
    """Два вузькі ремінці від корсета до чокера."""
    s=Surface(shell,bare_neck(b),trunk(b)); out=[]
    for sg in (1,-1):
        ys=np.linspace(1.376,1.515,26); line=s.drop(np.stack([sg*np.linspace(.072,.028,26),ys,0*ys+.5],1),[0,0,-1.])+[0,0,.002]
        out+=[ribbon(s,line,.011,.0024,LEATHER,cols=7),stud(s,line[0],.0060,.0042,BRASS)]
    return out
def slit_skirt(b,legs):
    """Довга спідниця, спереду відкрита; під нею шкіряні штани й чоботи."""
    sh=skirt_shell(b,[trunk(b)]+legs,WAIST+.008,.16,flare=.17); fold=pleats(np.random.default_rng(31),20,.0100,.10)
    c=sh.make(.0095,VELVET,fold,lambda T,A:np.minimum((np.abs(turn_gap(A))-.34-.62*T)*.5,.93+.04*np.abs(np.sin(A*6))-T),fine=0)
    c=split(c); out=line_cloth(c,SATIN,.0030,VELVET)
    return out+hem_band(out,[max(list_edges(c),key=len)],.016)
def make_corset(b):
    legs=legs_cloth(LEATHER); neck,hook=choker(b); shell,laced=laced_corset(b); skirt=slit_skirt(b,legs); belt,w=hip_belt(b,[shell]+legs+skirt[:1])
    y,arm,leg,hand=skin_parts(b)
    return Part("torso",hold(laced,"body")+hold(halter(b,shell,hook),["only","spine_02","spine_03","neck_01"])+hold(neck,["only","neck_01","spine_03"])+hold(skirt,"skirt")+hold(belt+whip([w,shell]+legs+skirt[:1]),"belt"),covered(b,shell)&(y>1.0)&(hand<.5),[170000,15000,5200,1600])

def make_band(b):
    """Смуга на груди жінки під збрую: носиться поверх ременів, кільце переходить на неї."""
    shell=lift_off_skin(b,chest(b,.0085,LEATHER,cut_line,low=1.215),.008); s=Surface(shell); out=line_cloth(shell,SATIN,.0030,LEATHER)
    out+=[rim(s,soften(spread(e,.003,True)[0][:-1],2,True),.012,.0022,DARK) for e in list_edges(shell)]
    front=s.drop(np.array([[0,1.300,.4]]*2),[0,0,-1.])[0]
    return Part("torso",hold(out+hang_ring(front+[0,.012,.008],.028,.0050),"body"),covered(b,shell)&(skin_parts(b)[3]<.5),[30000,4200,1500,480])

def make_cuffs(b):
    """Широкі манжети на зап'ястях і вузький ремінь над ліктем, усюди по кільцю."""
    skin=Surface(Cloth(b.v,b.v[:,:2],b.f)); out=[]
    for start,end,t0,t1,wide in (("lowerarm_l","hand_l",.72,.97,.0075),("upperarm_l","lowerarm_l",.50,.62,.0060)):
        sh=limb_shell(b,start,end,t0,t1,step=.0022,cols=96); c=sh.make(wide,LEATHER,None,None,fine=0); out+=plate(c,LEATHER,roll=.0016,trim_=DARK,rivets=(.009,.022,.0028),inner=DARK)
        mid=len(sh.t)//2; side=len(sh.ang)//4; at=sh.C[mid]+sh.o[mid,side]*(sh.R[mid,side]+wide+.012)
        out+=hang_ring(at,.012,.0024)+[lathe(dome(.0075,.006),at-sh.o[mid,side]*.011,sh.o[mid,side],16,STEEL)]
    return Part("arms",both(hold(out,"body")),np.zeros(len(b.v),bool),[30000,4200,1500,420])

PARTS={"fiend-harness":make_harness,"fiend-band":make_band,"fiend-corset":make_corset,"fiend-cuffs":make_cuffs}
