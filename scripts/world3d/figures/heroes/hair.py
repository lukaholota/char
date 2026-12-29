"""Зачіски й бороди з окремих волосин: напрямні ростуть за полем зачіски, волосини сходяться в пасма.

    python hair.py public/world3d/figures/strands [зачіска…]
"""
import sys, zlib; from pathlib import Path
import strands as base
from strands import *
from scipy.interpolate import PchipInterpolator
from strand_pack import find_lonely, write_strands
# Обриси губ ті самі, що в paint_head.py: той файл — скрипт, його не імпортувати.
LIP_X=np.array([0,2.6,5.2,8,12.8,17.8,21.5,24.5,26.4])/1000
LIP_TOP=np.array([703.2,703.9,704.6,704.2,702.6,700.4,697.9,695.2,693.3])/1000
LIP_LOW=np.array([681.6,681.7,682.0,682.4,683.7,685.9,688.6,691.4,693.1])/1000

CROWN=np.array([.008,.868,-.030]); FINE=64
line=lambda a,b,n=FINE: np.linspace(a,b,n)
side_of=lambda p: np.where(p[...,0]>=0,1.,-1.)

# --- поля напрямів -------------------------------------------------------
def fall(p):
    """Від маківки врізнобіч: так лежить коротке й кучеряве волосся."""
    return unit((p-CROWN)*[1,1,1]+[0,-.012,0])
def forward(p):
    x,y,z=np.moveaxis(p,-1,0); top=ease(.80,.85,y); return unit(fall(p)+np.stack([0*x,0*x,.9*top],-1))
def parted(at,soft=.006):
    def way(p):
        x,y,z=np.moveaxis(p,-1,0); side=np.tanh((x-at*ease(-.06,.02,z))/soft); top=ease(.79,.85,y); back=ease(.0,-.05,z)
        return unit(np.stack([side*(.95*top+.10)*(1-.6*back),-.45-.7*(1-top),-.25*top*(1-back)-.75*back*top-.10],-1))
    return way
def swept(p):
    x,y,z=np.moveaxis(p,-1,0); top=ease(.80,.85,y); back=ease(-.015,-.075,z)
    return unit(np.stack([.10*np.tanh(x/.03)*(1-top),.16*ease(.10,.13,z)*top-.38*(1-top)-1.1*back*(1-top*.4),-(1-.75*back)],-1))
def tousled(at,soft=.016,aside=.80,over=0.):
    """Рукою відкинуте назад і вбік: проділ лише вгадується, скроні йдуть за вуха; over — наскільки рівно вони минають вухо згори."""
    def way(p):
        x,y,z=np.moveaxis(p,-1,0); side=np.tanh((x-at*ease(-.06,.02,z))/soft); top=ease(.785,.845,y); back=ease(-.02,-.07,z); neck=ease(.752,.722,y); level=over*ease(.050,.060,np.abs(x))*ease(-.020,.0,z)*ease(.772,.780,y)
        return unit(np.stack([side*(aside*top+.06)*(1-.7*back)*(1-neck),.10*ease(.09,.12,z)*top-(.42-level)*(1-top)-1.1*back*(1-top*.4)-1.2*neck,-(.62+.38*(1-top))*(1-.75*back)*(1-.92*neck)],-1))
    return way
def brushed(p):
    """Коротке волосся, зачесане рукою вбік і назад: лоб відкритий."""
    x,y,z=np.moveaxis(p,-1,0); top=ease(.782,.850,y); front=ease(.03,.10,z); return unit(np.stack([.62*top-.10*(1-top)*np.tanh(x/.03),.30*top*front-.75*(1-top),-.62*top-.45*(1-top)],-1))
def upward(p):
    x,y,z=np.moveaxis(p,-1,0); top=ease(.782,.850,y); up=top*ease(-.075,-.005,z); return unit(np.stack([-.4*x/.05*top,.65*up-.8*(1-up),-.75-.1*top],-1))

# --- довжини й маски -----------------------------------------------------
def by_height(low,high,a=.79,b=.85): return lambda p: low+(high-low)*ease(a,b,p[:,1])
def strip(half): return lambda p: ease(1,.62,np.abs(p[...,0])/(half*(.45+.55*ease(.118,.070,p[...,2]))))*ease(.735,.75,p[...,1])
def ring(p): return ease(.816,.788,p[...,1]-.03*ease(.0,-.06,p[...,2])+(find_clouds(p.reshape(-1,3),.010,2,61).reshape(p.shape[:-1])-.5)*.014)

STYLES={
 "mane":  dict(first=150,rimmed=2.4,reach=.015,locks=((120,.42,.06),),masses=(26,.38,.20,.0040,.014),settle=.30,way=tousled(.030,.055,.30,.40),length=lambda p:by_height(.050,.165,.735,.83)(p)*(.34+.66*ease(.688,.738,p[:,1])),hold=(.11,.19),lift=(.0035,.0095),flat=.8,rooted=.8,rise=.22,clumps=680,size=.0090,tight=.42,wave=(.0028,.120),body=.030,ragged=.22),
 "crop":  dict(first=3200,rimmed=1.6,locks=((420,.30),),way=brushed,length=by_height(.011,.040,.765,.850),hold=(9,10),lift=(.0025,.013),rise=.8,clumps=1300,size=.0046,tight=.50,ragged=.45),
 "quiff": dict(locks=((160,.40),(44,.36,.14)),settle=.35,way=upward,length=lambda p:.012+.052*ease(.800,.856,p[:,1])*ease(-.09,.06,p[:,2])+.018*ease(.775,.850,p[:,1]),hold=(9,10),lift=(.003,.030),rise=1.0,clumps=900,size=.0060,tight=.58,ragged=.35),
 "curls": dict(way=fall,length=lambda p:by_height(.040,.090,.735,.85)(p)*(1-.30*ease(.085,.120,p[:,2]))*(1-.38*ease(.040,.060,np.abs(p[:,0]))*ease(.02,.06,p[:,2])),hold=(9,10),lift=(.006,.026),rise=1.1,clumps=460,size=.0066,tight=.74,coil=(.0056,.046),ragged=.34),
 "ringlets":dict(first=150,rimmed=1.2,reach=.013,masses=(44,.62,.16,.006,.010),clear=1,way=parted(.014,.012),length=by_height(.20,.28),hold=(.05,.11),lift=(.009,.017),rise=.4,clumps=520,size=.0066,tight=.62,twirl=(.0085,.078),body=.036,ragged=.12),
 "bob":   dict(first=150,rimmed=1.2,reach=.013,locks=((120,.34),),masses=(20,.34,.07,.0050,.018),rise=.35,clear=1,way=parted(.024,.016),length=lambda p:np.clip((p[:,1]-.672)*1.12+.022*ease(.80,.86,p[:,1]),.02,.22),hold=(.07,.13),lift=(.008,.015),clumps=640,size=.0090,tight=.52,wave=(.0030,.12),tuck=.018,ragged=.10),
 "long":  dict(first=150,rimmed=1.2,reach=.013,locks=((120,.40,.05),),masses=(19,.46,.16,.0030,.018),clear=1,behind=1.5,near_ear=.0015,way=parted(.016,.016),length=by_height(.28,.37),hold=(.07,.14),rise=.28,lift=(.0065,.0065),clumps=680,size=.0090,tight=.62,wave=(.0060,.13),body=.036,ragged=.13),
 "temples":dict(locks=((150,.38,.06),(46,.34,.12)),way=tousled(.010,.018,.30),length=by_height(.13,.27,.74,.83),hold=(.12,.19),lift=(.003,.011),flat=.4,rooted=.8,clumps=760,size=.0078,tight=.50,wave=(.0040,.12),body=.034,ragged=.18,temples=1),
 "tail":  dict(tie=(0,.838,-.078),lift=(.004,.007),clumps=420,size=.0060,tight=.5,bundle="tail"),
 "knot":  dict(tie=(0,.872,-.045),lift=(.003,.006),clumps=420,size=.0055,tight=.5,bundle="knot"),
 "braid": dict(tie=(0,.735,-.082),lift=(.005,.010),clumps=420,size=.0065,tight=.45,bundle="braid"),
 "crest": dict(locks=((60,.40),(17,.42,.22)),way=upward,mask=strip(.030),length=lambda p:(.045+.045*ease(.79,.85,p[:,1]))*(.22+.78*ease(.112,.060,p[:,2])),hold=(9,10),lift=(.020,.050),rise=2.4,clumps=300,size=.0060,tight=.86,ragged=.25,total=11000),
 "ring":  dict(locks=((170,.36),),way=fall,mask=ring,length=lambda p:.028+0*p[:,1],hold=(9,10),lift=(.004,.009),rise=.6,clumps=520,size=.0045,tight=.70,ragged=.35,total=11000),
}

def burn(p):
    """Смужка перед вухом: тут волосся завжди коротке й росте вниз, хоч би якою була зачіска."""
    return ease(.792,.776,p[...,1])*ease(.040,.050,p[...,2])
BURNS=dict(way=lambda p:unit(np.broadcast_to([0.,-1.,-.25],p.shape)+0),length=lambda p:.008+.008*ease(.745,.785,p[:,1]),hold=(9,10),lift=(.0012,.0030),rise=.5,clumps=520,size=.0022,tight=.12,ragged=.30)

EARS=cKDTree(V[EAR>.3])
EAR_SIDE=cKDTree(V[EAR>.2][:,1:])
def crosses_ear(s):
    """Зачесане назад волосся обходить вухо, а не лежить поперек нього."""
    return ((np.abs(s[...,0])>.058)&(EAR_SIDE.query(s[...,1:])[0]<.0035)).any(1)
def stop_at_ear(s):
    """Волосся від скроні закінчується перед вухом, а не зникає разом із коренем."""
    hit=(np.abs(s[...,0])>.058)&(EAR_SIDE.query(s[...,1:])[0]<.0035); at=np.where(hit.any(1),hit.argmax(1)-1,s.shape[1]-1)
    return shorten(s,np.maximum(at,1)),at>s.shape[1]*.08
def is_stray(s):
    """Стрічка, що йде сама осторонь маси: на тлі неба видно кожну таку."""
    at=s[:,6:44:3]; far,_=cKDTree(s[:,::2].reshape(-1,3)).query(at.reshape(-1,3),k=[40]); far=far.reshape(at.shape[:2]).max(1); return far>np.quantile(far,.97)
def stands_off(s):
    """Пасмо за вухом, яке відійшло від шиї й стирчить убік."""
    x=np.abs(s[...,0]); return ((s[...,1]<.785)&((x>.060)&(wall(s)[0]>.020)|(x>.088)|(x>.078)&(s[...,1]<.750))).any(1)
def taper_nape(p):
    """До потилиці волосся коротшає й лягає на шию клинцем, а не стоїть щіткою."""
    back=ease(.015,-.03,p[...,2]); low=ease(.765,.700,p[...,1]-.012*ease(.0,.05,np.abs(p[...,0])))*back; return low
def soften_edge(p):
    """Біля лінії росту волосини коротші: так вона тане, а не обривається."""
    return .72+.28*ease(.30,1.,scalp(p,.013))
def find_rim(p):
    """1 — на самій лінії росту над чолом і скронями, 0 — за три сантиметри від неї."""
    return (1-scalp(p,.020))*ease(-.010,.020,p[...,2])
def in_ear(s):
    """Коротке волосся не лізе у вушну раковину."""
    x,y,z=np.moveaxis(s,-1,0); return ((np.abs(x)>.066)&(y>.718)&(y<.776)&(z>.006)&(z<.044)).any(1)
def near_wall(p,body):
    d,n=wall(p); low=ease(.60,.54,p[...,1]); return d-low*(body-.026),n

def vary(p,size,seed,low,high):
    """Плавна випадковість: сусідні пасма схожі, тож поверхня зачіски йде хвилями, а не щіткою."""
    return low+(high-low)*np.clip((find_clouds(p,size,2,seed)-.5)*2.4+.5,0,1)
def join_locks(path,count,pull,uneven=0.):
    """Сусідні пасма сходяться до кінця у великі пасма різної ширини й довжини."""
    near=lambda p:np.concatenate([p[:,0],p[:,FINE//2]*1.4],1); seat=rng.choice(len(path),count,replace=False); _,mine=cKDTree(near(path[seat])).query(near(path))
    share=(pull*rng.uniform(.55,1.15,count))[mine][:,None]*ease(.12,.95,line(0,1)); toward=path[seat][mine]-path; long=np.linalg.norm(np.diff(path,axis=1),axis=-1).sum(1)
    # Коротка волосина не дотягується до далекого пасма: інакше кінчики на потилиці закручуються гачками.
    path=path+toward*(share*np.minimum(1,.30*long/np.maximum(np.linalg.norm(toward[:,-1],axis=1),1e-6))[:,None])[...,None]
    if uneven: path=shorten(path,(FINE-1)*(1-uneven*rng.random(count)[mine]))
    sd,wn=wall(path[:,1:]); path[:,1:]+=wn*np.maximum(.0016-sd,0)[...,None]; return path,mine
def part_masses(path,count,pull,uneven,high,wide):
    """Великі пасма, які видно здалеку: серце кожного випнуте, краї сходяться в борозну. Борозна — 0 на межі, 1 посередині."""
    t=line(0,1); shape=np.concatenate([path[:,18],path[:,38]*1.3,path[:,58]],1); heart=shape[rng.choice(len(path),count,replace=False)]
    for _ in range(3): mine=cKDTree(heart).query(shape)[1]; heart=np.stack([shape[mine==k].mean(0) if (mine==k).any() else heart[k] for k in range(count)])
    path=shorten(path,(FINE-1)*(1-uneven*rng.random(count)[mine])); core=np.stack([path[mine==k].mean(0) if (mine==k).any() else path[0]+9 for k in range(count)])
    far=np.sort(np.linalg.norm(path[:,None]-core[None],axis=-1),axis=1); groove=ease(0,wide,far[:,1]-far[:,0]); along=ease(.01,.13,t)
    path=path+(core[mine]-path)*(pull*ease(.15,1,t))[None,:,None]; _,wn=wall(path); path=smooth(path+wn*(high*(groove-.35)*along)[...,None],2)
    sd,wn=wall(path[:,1:]); path[:,1:]+=wn*np.maximum(.0016-sd,0)[...,None]; return path,mine,1-(1-groove)*along
def press_loops(path):
    """Пасмо, що дугою піднялось над сусідами на маківці, лягає до їхньої висоти."""
    at=path.reshape(-1,3); sd,wn=wall(at); ray=unit(at-[0,.79,0]); _,near=cKDTree(ray).query(ray,k=90); over=np.maximum(sd-np.median(sd[near],1)-.0025,0)*ease(.785,.815,at[:,1])
    return smooth((at-wn*over[:,None]).reshape(path.shape),2)
def join_all(path,s):
    tint=rng.random(len(path))
    for lock in s.get("locks",()): path,mine=join_locks(path,*lock); tint=tint*.55+rng.random(lock[0])[mine]*.45
    return path,tint

def grow(g,gn,s):
    n=len(g); low=taper_nape(g) if "clear" not in s and "hang" not in s else np.zeros(n); long=s["length"](g)*(.88+.24*rng.random(n))*(1-low*(.62+.50*(find_clouds(g,.012,2,53)-.5))); step=long/(FINE-1); high=ease(.775,.865,g[:,1]); layer=s["lift"][0]+(s["lift"][1]-s["lift"][0])*high; layer=layer*vary(g,.028,71,.55,1.35)*(.9+.2*rng.random(n))*(1-s.get("flat",.62)*find_rim(g))*(1-.7*low)
    lean=rng.normal(0,1.1,(n,3))*ease(.050,.012,np.linalg.norm(g-CROWN,axis=1))[:,None] if "coil" in s else 0  # кучері на маківці лягають хто куди, а не променями
    way=unit(s["way"](g)+lean+gn*(s.get("rise",.7)*(1-.5*find_rim(g))*(1-.85*low))[:,None]); p=g+gn*.0004; out=[p]; body=s.get("body",.03)
    for k in range(1,FINE):
        far=k*step; hold=1-ease(*s["hold"],far); sd,wn=near_wall(p,body); x,y,z=p.T; rest=ease(.735,.665,y)*s.get("clear",0); turn_=np.arctan2(np.abs(x),z+.012); goal=np.where(turn_<1.15,.42,np.maximum(turn_,s.get("behind",1.95))); slide=np.clip((goal-turn_)*2.2,-1.1,1.1)*rest; face=ease(.075,.050,np.abs(x))*ease(.045,.075,z)*ease(.835,.815,y)*s.get("clear",0); want=(s["way"](p)+lean)*hold[:,None]+np.array([0,-1,0])*(1-hold)[:,None]
        want=want+np.stack([side_of(p)*(2.2*face+slide*np.cos(turn_)-ease(.735,.68,y)*s.get("tuck",0)*22),0*far,-slide*np.sin(turn_)-.5*face],1)
        lift=layer*ease(0,s.get("reach",.030),far)*(1-s.get("settle",0)*ease(.45,1,k/FINE))*(1-.55*ease(.78,.70,p[:,1])); into=(want*wn).sum(1,keepdims=True); hang=s.get("hang"); want=unit(want-wn*(np.minimum(into,0) if hang else into)*.85+wn*np.clip((lift-sd)/.012,0 if hang else -.45+.42*s.get("free",0)*ease(.760,.715,p[:,1])*ease(.0,-.04,p[:,2]),.9)[:,None])
        turn=np.clip(step/.0055,.02,.38)[:,None]; way=unit(way*(1-turn)+want*turn); p=p+way*step[:,None]; sd,wn=near_wall(p,body); p=p+wn*np.maximum(.0016-sd,0)[:,None]; out.append(p)
    path=smooth(np.stack(out,1),6); return clip_shoulders(path) if s.get("clear") else path
def shorten(path,at):
    count=path.shape[1]; k=line(0,1,count)[None]*at[:,None]; low=np.minimum(k.astype(int),count-2); f=(k-low)[...,None]; rows=np.arange(len(path))[:,None]
    return path[rows,low]*(1-f)+path[rows,low+1]*f
def clip_shoulders(path):
    """Пасма, що впираються в плече збоку, підстрижені над ним, а не стирчать убік."""
    x=np.abs(path[...,0]); aside=(x>.080)&(path[...,1]<.690)|(x>.098)&(path[...,1]<.750); return shorten(path,np.where(aside.any(1),aside.argmax(1),FINE-1))

def arc(a,b,center=np.array([0,.745,0])):
    """Дуга довкола черепа, а не навпростець крізь нього."""
    a,b=a-center,b-center; ra,rb=[np.linalg.norm(x,axis=1,keepdims=True) for x in (a,b)]; a,b=a/ra,b/rb; angle=np.arccos(np.clip((a*b).sum(1),-1,1))[:,None,None]; t=line(0,1)[None,:,None]
    return center+(a[:,None]*np.sin((1-t)*angle)+b[:,None]*np.sin(t*angle))/np.sin(angle)*(ra[:,None]*(1-t)+rb[:,None]*t)
def gather(g,gn,s):
    """Волосся, зібране у вузол: лежить по черепу найкоротшим шляхом до зав'язки."""
    n=len(g); tie=np.array(s["tie"])+rng.normal(0,.0030,(n,3)); path=arc(g,tie); layer=(s["lift"][0]+(s["lift"][1]-s["lift"][0])*rng.random(n))[:,None]*np.sin(np.pi*np.clip(line(.04,1.),0,1))[None]
    for _ in range(26):
        sd,wn=wall(path[:,1:]); gap=layer[:,1:]+.0014-sd; path[:,1:]+=wn*np.where(gap>0,gap,gap*.6*ease(.97,.80,line(0,1)[1:]))[...,None]; path[:,1:-1]=path[:,1:-1]*.4+(path[:,:-2]+path[:,2:])*.3
    path[:,0]=g+gn*.0004; return path

def curve_of(marks,count=FINE):
    marks=np.array(marks,float); far=np.r_[0,np.linalg.norm(np.diff(marks,axis=0),axis=1).cumsum()]; t=np.linspace(0,far[-1],count); c=np.stack([np.interp(t,far,marks[:,k]) for k in range(3)],1)[None]; return smooth(c,60 if count>60 else 10)
def bundle_paths(s):
    """Хвіст, вузол чи коса: напрямні вже зав'язаного волосся та їхня товщина."""
    tie=np.array(s["tie"]); kind=s["bundle"]
    if kind=="tail":
        c=curve_of([tie+[0,-.002,.012],tie+[0,.012,-.012],tie+[0,.004,-.036],tie+[0,-.040,-.052],tie+[0,-.110,-.050],tie+[0,-.180,-.040],tie+[0,-.235,-.034]]); k=34; off=rng.normal(0,1,(k,3))*[.0105,.0085,.0085]; grown=np.interp(line(0,1),[0,.08,.3,.7,1],[.45,.42,1.15,1.0,.35])
        p=c+off[:,None]*grown[None,:,None]; return wave(p,.0040,.10),.0060*np.ones(k),130
    if kind=="knot":
        k=22; a=rng.random(k)*6.283; t=line(0,1); out=[]
        for i in range(k):
            turn=a[i]+t*(6.8+rng.random()*2.5); tilt=rng.normal(0,.42); r=.0165+rng.normal(0,.0022); up=.013*np.sin(t*np.pi*rng.integers(1,4)+rng.random()*6)*.9
            out.append(np.stack([np.cos(turn)*r,.0135+up+np.sin(turn)*r*tilt*.45,np.sin(turn)*r],1)*(np.interp(t,[0,.08],[.5,1]))[:,None])
        tip=np.array([[1,0,0],[0,.93,-.36],[0,.36,.93]]); return tie+np.stack(out)@tip,.0052*np.ones(k),190
    t=line(0,1); c=curve_of([tie+[0,.004,.010],tie+[0,-.020,-.006],tie+[0,-.075,-.008],tie+[0,-.145,-.022],tie+[0,-.22,-.030],tie+[0,-.29,-.030]])[0]; return plait(c,.0098,.034,7.)

TEMPLE_BRAIDS=[[(.053,.806,.092),(.067,.803,.062),(.076,.800,.022),(.070,.794,-.030),(.046,.786,-.074),(.014,.770,-.094),(.009,.725,-.092),(.011,.675,-.084),(.012,.625,-.080)],[(.040,.833,.082),(.058,.831,.045),(.066,.826,.002),(.056,.818,-.046),(.032,.806,-.082),(.010,.782,-.096)]]
FACE_LOCKS=[([(.049,.822,.090),(.066,.808,.097),(.0745,.780,.094),(.0725,.745,.090),(.0665,.710,.087),(.0625,.675,.083)],.0068,330),([(.046,.829,.088),(.066,.818,.100),(.0765,.785,.101),(.0750,.755,.098),(.0705,.728,.094)],.0044,130)]
def frame_face():
    """Тонкі коси від скронь назад над вухами й вільні пасма перед вухами: обрамлюють обличчя."""
    paths,sizes,counts=[],[],[]
    for side in (1,-1):
        for marks in TEMPLE_BRAIDS:
            c=curve_of(np.array(marks)*[side,1,1])[0]
            for _ in range(10): sd,wn=near_wall(c,.034); c=c+wn*np.clip(np.interp(line(0,1,len(c)),[0,.12],[.003,.0150])-sd,-.004,.004)[:,None]
            braid,size,_=plait(smooth(c[None],8)[0],.0046,.0175); paths.append(braid); sizes.append(size); counts+=[70]*len(braid)
        for marks,wide,count in FACE_LOCKS: paths.append(wave(curve_of(np.array(marks)*[side,1,1]),.0030,.075)); sizes.append(np.array([wide])); counts.append(count)
    paths,sizes=np.concatenate(paths),np.concatenate(sizes); mine=np.repeat(np.arange(len(paths)),counts); seats=paths[mine,0]+rng.normal(0,1,(len(mine),3))*.0014
    is_lock=np.array(counts)[mine]>70; seats[is_lock]+=rng.normal(0,.0030,(is_lock.sum(),3))
    s=dress(paths,mine,seats,unit(rng.normal(0,1,seats.shape)),sizes[mine],None,None,np.where(is_lock,.55,.35)[:,None],np.where(is_lock,.45,.06),True,False); s[~is_lock]=cut_spans(s[~is_lock],.3); return s,rng.random(len(paths))[mine]*.5+.25

def plait(c,wide,lam,strands_per=6.,copies=5,front=None):
    """Коса на три пасма: кожне йде вісімкою довкола спільної осі."""
    fine=len(c); far=np.r_[0,np.linalg.norm(np.diff(c,axis=0),axis=1).cumsum()]; way,nor,bi=frame(c[None]); nor,bi=nor[0],bi[0]
    # Під підборіддям нормаль до тіла паралельна косі, і плетіння там сплющується.
    if front is not None: nor=unit(np.array(front)-way[0]*(way[0]@np.array(front))[:,None]); bi=np.cross(way[0],nor)
    shape=np.interp(far/far[-1],[0,.06,.55,.90,.93,1],[.55,1,.92,.62,.45,.85])[:,None]; paths=[]; 
    for leg in range(3):
        a=far/lam*6.283+leg*2.0944; core=c+bi*np.sin(a)[:,None]*wide*shape+nor*np.sin(2*a)[:,None]*wide*.46*shape
        for i in range(copies): r=rng.normal(0,wide*.20,3); paths.append(core+(bi*r[0]+nor*r[1])*shape)
    return np.stack(paths),wide*.50*np.ones(len(paths)),230

def cut_spans(s,share):
    """Волосина коси тримає лише частину її довжини: на цілу косу кільком вузлам пасма не вистачає згинів, і плетіння випрямляється у стрічку."""
    n,count=s.shape[:2]; start=np.clip(rng.uniform(-share*.5,1-share*.5,n),0,1-share); at=(start[:,None]+line(0,1,count)[None]*share)*(count-1); low=np.minimum(at.astype(int),count-2); f=(at-low)[...,None]; rows=np.arange(n)[:,None]
    return s[rows,low]*(1-f)+s[rows,low+1]*f

def wave(path,amp,lam):
    n=len(path); far=np.concatenate([np.zeros((n,1)),np.linalg.norm(np.diff(path,axis=1),axis=-1).cumsum(1)],1); way,nor,bi=frame(path); head=path[:,0]; a=(find_clouds(head,.05,2,31)-.5)*9+rng.normal(0,.5,n); long=lam*(1+.24*(find_clouds(head,.05,2,5)-.5))
    turn=a[:,None]+far/long[:,None]*6.283; big=amp*(.6+.8*rng.random((n,1)))*ease(.015,.09,far); out=path+bi*(big*np.cos(turn))[...,None]+nor*(big*.55*np.sin(turn))[...,None]; sd,wn=wall(out); return out+wn*np.maximum(.002-sd,0)[...,None]
def twirl(path,mine,radius,lam):
    """Довгий кучер крутиться цілим пасмом: волосини йдуть одна за одною, а не кожна у свій бік."""
    count=mine.max()+1; phase,hand,long,wide=rng.random(count)*6.283,rng.choice([1,-1],count),lam*rng.uniform(.8,1.25,count),radius*rng.uniform(.75,1.3,count)
    far=np.concatenate([np.zeros((len(path),1)),np.linalg.norm(np.diff(path,axis=1),axis=-1).cumsum(1)],1); way,nor,bi=frame(path); turn=phase[mine][:,None]+(hand/long)[mine][:,None]*far*6.283; big=wide[mine][:,None]*ease(.02,.09,far)
    out=path+(bi*np.cos(turn)[...,None]+nor*np.sin(turn)[...,None])*big[...,None]; sd,wn=wall(out); return out+wn*np.maximum(.0016-sd,0)[...,None]
def coil(path,radius,lam):
    n=len(path); far=np.concatenate([np.zeros((n,1)),np.linalg.norm(np.diff(path,axis=1),axis=-1).cumsum(1)],1); way,nor,bi=frame(path); a=rng.random(n)*6.283; turn=a[:,None]+rng.choice([1,-1],n)[:,None]*far/(lam*(.8+.45*rng.random(n)))[:,None]*6.283; big=radius*(.65+.7*rng.random((n,1)))*ease(.0,.022,far)
    out=path+(bi*np.cos(turn)[...,None]+nor*np.sin(turn)[...,None])*big[...,None]; sd,wn=wall(out); return out+wn*np.maximum(.0016-sd,0)[...,None]

def wrap_tie(center,way,radius,count,turns=3.):
    """Шнурок, яким зав'язано волосся: темні волосини колом."""
    way=unit(np.array(way,float)); a=unit(np.cross(way,[.3,1,.1])); b=np.cross(way,a); t=line(0,1); turn=rng.random(count)[:,None]*6.283+t[None]*6.283*turns; r=radius*(1+rng.random((count,1))*.10); up=(rng.random((count,1))-.5)*.0065
    return np.array(center)+(a*np.cos(turn)[...,None]+b*np.sin(turn)[...,None])*r[...,None]+way*up[...,None]

def lay_first_hairs(s,count):
    """Поодинокі короткі волосини перед лінією росту: край зачіски рваний, а не обрізаний."""
    before=lambda p:scalp(p+[0,.0035,0],.006)**1.5*(1-scalp(p-[0,.008,0],.005))*ease(-.02,.01,p[...,2])*(1-burn(p))*(EARS.query(p)[0]>.006)*(.6+.4*find_clouds(p.reshape(-1,3),.006,2,83).reshape(p.shape[:-1]))
    g,gn=pick_roots(count,before); stray=rng.normal(0,.16,(count,3)); close=scalp(g+[0,.003,0],.004); way=s.get("way") or (lambda p:unit(np.array(s["tie"])-p))
    return grow(g,gn,dict(way=lambda p:unit(way(p)+stray),length=lambda p:(.004+.016*close)*rng.uniform(.6,1.3,len(p)),hold=(9,10),lift=(.0006,.0030),rise=.30))
def comb(name,s):
    whole,tint,groove=comb_style(name,s); fill=lambda: np.concatenate([groove,np.ones((len(whole)-len(groove),FINE))])
    if name=="crest": return whole,tint,groove
    if name!="ring": first=lay_first_hairs(s,s.get("first",1200)); whole,tint=np.concatenate([whole,first]),np.concatenate([tint,rng.random(len(first))])
    roots,rn=pick_roots(1500,lambda p:scalp(p,.009)*burn(p)*ease(.735,.785,p[...,1])); seat=spread(roots,BURNS["clumps"]); path=grow(roots[seat],rn[seat],BURNS); _,mine=cKDTree(roots[seat]).query(roots)
    short=dress(path,mine,roots,rn,np.full(len(roots),BURNS["size"]),tight=BURNS["tight"],ragged=BURNS["ragged"]); short=short[~crosses_ear(short)]; whole=np.concatenate([whole,short]); return whole,np.concatenate([tint,rng.random(len(short))]),fill()
def comb_style(name,s):
    total=s.get("total",15000); mask=s.get("mask",lambda p:1.); soft=.011 if "tie" in s else .008; allowed=lambda p:scalp(p,soft)**(1+1.2*ease(.03,.08,p[:,2]))*mask(p)*(1+s.get("rimmed",0)*find_rim(p))*(1-burn(p))*((EARS.query(p)[0]>.0045)|(p[:,2]<.008))
    ties=2600 if "tie" in s else 0; dense,densN=pick_roots(total*2,allowed); seat=spread(dense[:9000],s["clumps"]); g,gn=dense[seat],densN[seat]; path=gather(g,gn,s) if "tie" in s else grow(g,gn,s)
    if "wave" in s: path=wave(path,*s["wave"])
    if "coil" in s: path=coil(path,*s["coil"])
    path,tint=join_all(path,s); grooved=None
    if "masses" in s: path,big,grooved=part_masses(path,*s["masses"]); tint=tint*.5+rng.random(s["masses"][0])[big]*.5
    if "twirl" in s: path=twirl(path,big,*s["twirl"])
    if "masses" in s: path=press_loops(path)
    roots,rn=dense[:total],densN[:total]; d,i=cKDTree(g).query(roots+rng.normal(0,.0012,(total,3)),k=2); share=np.clip(.5-(d[:,1]-d[:,0])/.004,0,.5)*(0 if "coil" in s else 1); c=len(g)
    out=[dress(path,i[:,0],roots,rn,s["size"]*(.75+rng.random(c)[i[:,0]]*.6),i[:,1],share,s["tight"],s.get("ragged",.0),"tie" in s,edge=None if "tie" in s else np.where(rng.random(len(roots))<s.get("rooted",0),1,soften_edge(roots))*(.35+.65*mask(roots)),apart=0. if "coil" in s or "tie" in s else np.maximum(ease(.040,.016,np.linalg.norm(np.diff(path,axis=1),axis=-1).sum(1))[i[:,0]],.85*ease(.25,.8,find_rim(roots))))]; tints=[tint[i[:,0]]]
    if "tie" in s:
        paths,size,each=bundle_paths(s); mine=np.repeat(np.arange(len(paths)),each); r=paths[mine,0]+rng.normal(0,1,(len(mine),3))*size[mine][:,None]*.5; tied=dress(paths,mine,r,unit(rng.normal(0,1,r.shape)),size[mine],None,None,.35 if s["bundle"]!="tail" else .7,.25 if s["bundle"]=="tail" else .02,True,False); out.append(cut_spans(tied,.4) if s["bundle"]=="braid" else tied); tints.append(rng.random(len(paths))[mine]*.6+.2)
    if "temples" in s: framing,shade=frame_face(); out.append(framing); tints.append(shade)
    s_=np.concatenate(out); swept_=s.get("hold",(9,))[0]<9 and "clear" not in s and "coil" not in s
    if swept_:
        s_,kept=stop_at_ear(s_); kept&=~stands_off(s_)
        if "temples" in s: s_[-len(framing):],kept[-len(framing):]=framing,True
    far,near_=EARS.query(s_.reshape(-1,3)); brow=(np.abs(s_[...,0])<.042)&(s_[...,2]>.108)&(s_[...,1]<.826)&(s_[...,1]>.66); inner=((far<s.get("near_ear",.0030)).reshape(s_.shape[:2]).sum(1)>2)|(brow.any(1)&("clear" in s))|((s_[:,0,2]>-.004)&(s_[:,0,2]<.036)&(s_[:,0,1]<.777)&(np.abs(s_[:,0,0])>.055)); inner|=is_stray(s_) if "masses" in s else False; inner|=in_ear(s_) if s.get("hold",(0,))[0]>=9 else ~kept if swept_ else False; print(name,"over ear",inner.sum(),len(s_)); s_=s_[~inner]; groove=np.ones(s_.shape[:2]) if grooved is None else grooved.ravel()[cKDTree(path.reshape(-1,3)).query(s_.reshape(-1,3))[1]].reshape(s_.shape[:2]); return s_,np.concatenate(tints)[~inner],groove

def dress(path,mine,roots,rn,size,other=None,share=None,tight=.80,ragged=.34,whole=False,collide=True,edge=None,apart=0.):
    """apart: 0 — волосина сходиться в пасмо, 1 — лежить сама біля свого кореня, як у короткій стрижці."""
    total=len(mine); way,nor,bi=frame(path); t=line(0,1); off=roots-path[mine,0]; ob,on,ow=[(off*x[mine,2]).sum(1) for x in (bi,nor,way)]
    turn=rng.random(total)*6.283; rad=np.sqrt(rng.random(total)); keep=1-(1-.85*np.reshape(apart,(-1,1)))*ease(0,.24,t); full=(1-.6*np.reshape(apart,(-1,1)))*ease(.02,.26,t)*(1-tight*ease(.35,1,t)**1.15); loose=np.where(rng.random(total)<.002,1.3+rng.random(total)*.5,1); twist=turn[:,None]+t*(1.0+rng.random((total,1))*1.4)
    cu=ob[:,None]*keep+(rad*size*loose)[:,None]*np.cos(twist)*full; cn=on[:,None]*keep+(rad*size*loose*.62)[:,None]*np.sin(twist)*full; s=path[mine]+bi[mine]*cu[...,None]+nor[mine]*cn[...,None]+way[mine]*(ow[:,None]*keep)[...,None]
    if other is not None: mix=share[:,None]*(1-ease(.25,.7,t)); s=s*(1-mix[...,None])+(path[other]+(s-path[mine]))*mix[...,None]
    fr=rng.normal(0,1,(total,9,3)); at=np.linspace(0,7.99,FINE); k=at.astype(int); f=at-k; f=(f*f*(3-2*f))[None,:,None]; long=np.linalg.norm(np.diff(path,axis=1),axis=-1).sum(1)[mine]; s+=(fr[:,k]*(1-f)+fr[:,k+1]*f)*(np.minimum(long*.008,.0006)[:,None]*loose[:,None]*ease(.05,.5,t))[...,None]
    cut=np.ones(total)*.995 if whole and np.all(ragged==0) else 1-ragged*rng.random(total)**1.3; cut=cut if edge is None else cut*edge; at=np.linspace(0,1,FINE)[None]*cut[:,None]*(FINE-1); k=np.minimum(at.astype(int),FINE-2); f=(at-k)[...,None]; r=np.arange(total)[:,None]; s=s[r,k]*(1-f)+s[r,k+1]*f
    if collide: s[:,0]=roots-rn*.0008; sd,wn=wall(s[:,1:]); s[:,1:]+=wn*np.maximum(.0012-sd,0)[...,None]
    return s

# --- бороди --------------------------------------------------------------
CHEEK_CURVE=PchipInterpolator([.0,.046,.058,.066,.080,.095,.110,.130],[.785,.785,.772,.755,.729,.713,.706,.702])
def cheek_line(z):
    """Верх бороди: дугою від бакенбарда вниз до кутика рота."""
    return CHEEK_CURVE(np.clip(z,0,.130))
def beard_floor(z): return np.interp(z,[.02,.045,.060,.090,.120],[.692,.666,.654,.644,.640])
def near_chin(p): return ease(.046,.032,np.abs(p[...,0]))
def cheek_zone(p):
    """Щока й щелепа без підборіддя: густо в тілі бороди, до шиї рідшає на 14 мм. Верх блукає на 2–6 мм, над ним — поодинокі волосини."""
    y,z=p[...,1],p[...,2]; wob=(find_clouds(p.reshape(-1,3),.008,3,41).reshape(y.shape)-.5)*.007; above=y-cheek_line(z)+(find_clouds(p.reshape(-1,3),.016,2,43).reshape(y.shape)-.5)*.018
    return np.sqrt(np.maximum(ease(.005,-.007,above),.07*ease(.017,.006,above))*ease(-.007,.007,y-beard_floor(z)+wob)*ease(.022,.034,z)*ease(.024,.036,np.abs(p[...,0])))*(y>.612)
def beard_zone(p,cheek=1.,lip=1.,chin=1.,high=0.,nose=0.):
    x,y,z=np.moveaxis(p,-1,0); ax=np.abs(x); wob=(find_clouds(p.reshape(-1,3),.008,3,41).reshape(x.shape)-.5)*.007; rise=cheek_line(z)+high*ease(.055,.075,z); floor=beard_floor(z)
    jaw=ease(.007,-.015,y-rise+wob*.2)*ease(.022,.034,z)*ease(-.002,.006,y-floor+wob*.5)*cheek; over=ease(.041,.024,ax+wob*.6)*ease(.7172+nose,.7100+1.4*nose,y+wob*.35-.002*ease(.004,.02,ax)+.10*np.maximum(ax-.022,0))*ease(.682+.008*ease(.028,.018,ax),.696,y)*ease(.12,.135,z)*lip; low=ease(.040,.024,ax+wob)*ease(-.0004,-.0045,y-np.interp(ax,LIP_X,LIP_LOW)+wob*.25)*ease(-.002,.006,y-floor)*ease(.10,.12,z)*chin
    mouth=(ax<LIP_X[-1])&(y<np.interp(ax,LIP_X,LIP_TOP)+.0003)&(y>np.interp(ax,LIP_X,LIP_LOW)-.0006)&(z>.115); return np.where(mouth,0,np.maximum(np.maximum(jaw,over),low))*(y>.612)
def beard_way(p):
    x,y,z=np.moveaxis(p,-1,0); ax=np.abs(x); lip=ease(.690,.698,y)*ease(.034,.028,ax)*ease(.12,.135,z); side=np.tanh(x/.007); cheek=ease(.035,.05,ax)
    return unit(np.stack([side*(.95*lip-.15*cheek*(1-lip)),-1+.45*lip,.10+.10*(1-cheek)*(1-lip)+.2*cheek],-1))
BEARDS={
 "short": dict(zone=(1,0,1),over=.0095,nose=.0040,lip=.012,lay=.8,ends=((.46,.16),),locks=((520,.28),),length=lambda p:.010+.005*ease(.67,.64,p[:,1]),lift=(.002,.007),clumps=1900,size=.0030,tight=.25,total=9000,chin=5000,cheeks=16700,ragged=.45),
 "full":  dict(zone=(1,0,1),lip=.034,locks=((150,.42,.10),(26,.36,.24)),length=lambda p:np.where(p[:,1]>.690,np.where(np.abs(p[:,0])<.034,.030,.030),.050)+.030*ease(.66,.635,p[:,1])*ease(.05,.02,np.abs(p[:,0])),lift=(.006,.018),clumps=1500,size=.0042,tight=.45,total=14000,ragged=.32,wave=(.0022,.030)),
 "long":  dict(zone=(1,0,1),lip=.052,locks=((64,.48,.14),(9,.62,.40)),length=lambda p:.070+.140*ease(.052,.006,np.abs(p[:,0])),lift=(.008,.024),clumps=620,size=.0056,tight=.66,total=10400,ragged=.30,wave=(.0058,.062),body=.040),
 "braids":dict(zone=(1,0,1,.009),top=(.009,.015),lip=.062,locks=((56,.48,.14),(11,.58,.36)),length=lambda p:.058+.050*ease(.052,.006,np.abs(p[:,0])),lift=(.012,.034),clumps=620,size=.0052,tight=.64,total=8500,ragged=.32,wave=(.0044,.050),body=.046,plaits=1),
 "goatee":dict(zone=(0,0,1),over=.0030,lip=.014,until=.0235,locks=((90,.40,.10),(9,.34,.20)),length=lambda p:np.where(p[:,1]>.690,.017,.018+.026*ease(.025,.0,np.abs(p[:,0]))),lift=(.003,.008),clumps=900,size=.0030,tight=.40,total=7000,ragged=.35),
 # Борода пів-орка: вуса між іклами вийшли б 3 см завширшки, тож їх нема.
 "chin":  dict(zone=(0,0,1),locks=((90,.40,.10),(9,.34,.20)),length=lambda p:np.where(p[:,1]>.690,.017,.018+.026*ease(.025,.0,np.abs(p[:,0]))),lift=(.003,.008),clumps=900,size=.0030,tight=.40,total=7000,ragged=.35),
 "whiskers":dict(zone=(1,0,1),lip=.058,locks=((90,.44,.10),(14,.42,.30)),length=lambda p:np.where((p[:,1]>.690)&(np.abs(p[:,0])<.034),.058,.030+.085*ease(.055,.010,np.abs(p[:,0]))),lift=(.006,.022),clumps=1400,size=.0044,tight=.42,total=14000,ragged=.38,wave=(.0032,.030),body=.040),
}
def seat_beard(total,parts):
    """Корені на сітці: місце й нормаль на голові, густота й місце на вихідній формі, за якою малюється зона."""
    return seat_roots(total,lambda p:beard_zone(p,*parts),1.1*parts[0])
def seat_roots(total,zone,crowd=0.):
    tri=V[T]; mid=tri.mean(1); w=zone(REF[T].mean(1))*(EAR[T].mean(1)<.05)*(EARS.query(mid)[0]>.005)*(1+crowd*ease(.036,.024,np.abs(REF[T].mean(1)[:,0]))*ease(.10,.12,mid[:,2]))*np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
    k=rng.choice(len(T),total*4,p=w/w.sum()); r=rng.random((total*4,2)); f=r.sum(1)>1; r[f]=1-r[f]; t=T[k]; mix=lambda a:a[t[:,0]]*(1-r.sum(1))[:,None]+a[t[:,1]]*r[:,:1]+a[t[:,2]]*r[:,1:]; p,n=mix(V),unit(mix(N)); rich=zone(mix(REF)); ok=rng.random(len(p))<rich*1.4; return [a[ok][:total] for a in (p,n,rich,mix(REF))]
def moustache_way(p,ends=(.80,.34),aside=0.):
    x,y,z=np.moveaxis(p,-1,0); ax=np.abs(x); below=ease(.699,.686,y); out=np.interp(ax,[0,.004,.012,.028,.036],[.12,.26,.52,*ends])*(1-.75*below)+aside*ease(.7020,.7080,y)*ease(.002,.009,ax); return unit(np.stack([np.sign(x)*out,-.62-.5*below,(0 if aside else .16)+0*x],-1))
def grow_moustache(s,total=3600):
    """Вуса від основи носа: посередині закривають верхню губу, до кутиків довшають і спадають у бороду."""
    p,n,rich,at=seat_beard(total,(0,1,0,0.,s.get("nose",0.))); seat=spread(p,430); ax=np.abs(at[seat,0]); drop=np.clip(at[seat,1]-np.interp(ax,LIP_X,LIP_TOP),.001,.02)+s.get("over",.0075); aside=ease(.010,.027,ax); lie=1-s.get("lay",0)*(1 if "nose" in s else ease(.002,.014,ax)); long=drop/.72*(1-aside)+s["lip"]*aside
    path=grow(p[seat],n[seat],dict(way=lambda q:moustache_way(q,*s.get("ends",()),.85 if "nose" in s else 0.),length=lambda g:long,lift=(.0030*lie,.0110*lie),rise=.46*lie,hold=(.018,.050),hang=True,body=s.get("body",.03))); path,tint=join_all(path,dict(locks=((70,.45),(12,.30,.16))))
    _,mine=cKDTree(p[seat]).query(p); return dress(path,mine,p,n,np.full(len(p),.0026),tight=.52,ragged=.30,edge=.45+.55*ease(.05,.7,rich),apart=.95*ease(.7030,.7085,at[:,1]) if "nose" in s else 0.),tint[mine]
def end_before_tusks(s,tint,limit):
    """Вуса кінчаються в кутику рота: далі в пів-орка стоїть ікло, і волосини його перетинали б."""
    inside=np.abs(s[...,0]).max(1)<limit+rng.normal(0,.0010,len(s)); return s[inside],tint[inside]
def grow_cheek_fringe(high,total=1700):
    """Рідкі коротші волосини над верхом бороди: край тане на щоці, а не обривається."""
    p,n,_,at=seat_beard(total*12,(1,0,0,high+.011)); above=at[:,1]-cheek_line(at[:,2])-high*ease(.055,.075,at[:,2]); kept=(above>-.004)&(at[:,2]>.045)&(rng.random(len(p))<ease(.012,-.004,above)); p,n,above=p[kept][:total],n[kept][:total],above[kept][:total]
    path=grow(p,n,dict(way=lambda q:unit(beard_way(q)+rng.normal(0,.12,q.shape)-[0,0,.5]),length=lambda q:(.0035+.0045*rng.random(len(q)))*(1-.45*ease(0,.012,above)),lift=(.0014,.0034),rise=.45,hold=(.012,.045),hang=True,body=.03)); return path,rng.random(len(p))
def grow_cheeks(total):
    """Щока короткої бороди: тонкі прямі волосини поодинці, усі вниз і трохи назад; угорі коротші."""
    p,n,_,at=seat_roots(total,cheek_zone); lean=rng.normal(0,.09,p.shape)+[0,-1,-.30]; top=near_cheek_line(at,.007,.016); low=ease(.690,.655,at[:,1])
    path=grow(p,n,dict(way=lambda q:unit(lean),length=lambda q:(.0042+.0030*rng.random(len(q))+.0030*low)*(1-.35*top),lift=(.0010,.0030),rise=.40,hold=(.012,.045),hang=True,body=.03)); return path,rng.uniform(.2,.7,len(p))
def grow_stubble(total=2900):
    """Коротка щетина між прядками від нижньої губи до підборіддя: без неї в коренях світить гола шкіра."""
    p,n,_,_=seat_beard(total,(0,0,1)); path=grow(p,n,dict(way=beard_way,length=lambda q:.0050+.0080*rng.random(len(q)),lift=(.0008,.0034),rise=.30,hold=(.012,.045),hang=True,body=.03))
    return path,rng.random(len(p))
def near_lower_lip(at):
    """1 — одразу під губою, де пасма ще не збились; 0 — від підборіддя вниз."""
    return ease(.040,.026,np.abs(at[:,0]))*ease(.655,.672,at[:,1])*(at[:,2]>.10)
def near_cheek_line(at,high=0.,deep=.024):
    """1 — на самому верху бороди, 0 — глибше ніж на 2,4 см: угорі волосся коротке, рідке й притиснуте."""
    return ease(.024,.034,np.abs(at[:,0]))*ease(deep,.25*deep,cheek_line(at[:,2])+high-at[:,1])
def grow_beard(name,s):
    p,n,rich,at=seat_beard(s["total"],s["zone"])
    if "cheeks" in s: front=np.flatnonzero(rng.random(len(p))<near_chin(at))[:s["chin"]]; p,n,rich,at=p[front],n[front],rich[front],at[front]
    seat=spread(p[:6000],s["clumps"]); g,gn=p[seat],n[seat]; top=s.get("top",()); edge=near_cheek_line(at[seat],*top); lie=1-.88*edge; back=edge*ease(.058,.078,at[seat,2])
    full=dict(way=lambda q:beard_way(q)-np.stack([0*back,0*back,.75*back],1),length=lambda q:np.minimum(s["length"](q),.0035+.0045*rng.random(len(q)))*edge+s["length"](q)*(1-edge),lift=[x*lie for x in s["lift"]],rise=.55*lie,hold=(.012,.045),hang=True,body=s.get("body",.03)); path=grow(g,gn,full)
    if "wave" in s: path=wave(path,*s["wave"])
    d,i=cKDTree(g).query(p,k=2); share=np.clip(.5-(d[:,1]-d[:,0])/.003,0,.5); c=len(g); path,tint=join_all(path,s); out=[dress(path,i[:,0],p,n,s["size"]*((.75+rng.random(c)*.6)*(.4+.6*lie))[i[:,0]],i[:,1],share,s["tight"],s["ragged"],edge=.16+.84*ease(.05,.95,rich),apart=np.maximum(near_cheek_line(at,*top),near_lower_lip(at)))]; tints=[tint[i[:,0]]]
    if "lip" in s: over,shade=grow_moustache(s); over,shade=end_before_tusks(over,shade,s["until"]) if "until" in s else (over,shade); out.append(over); tints.append(shade)
    if s["zone"][0]: over,shade=grow_stubble(2900 if s["lip"]>.02 else 2300); out.append(over); tints.append(shade)
    if s["zone"][0]: over,shade=grow_cheeks(s["cheeks"]) if "cheeks" in s else grow_cheek_fringe(top[0] if top else 0.); out.append(over); tints.append(shade); fine=len(over)
    thick=rng.random(sum(map(len,out))); thick[len(thick)-(fine if s["zone"][0] else 0):]*=.45
    if "nose" in s: at_lip=slice(len(out[0]),len(out[0])+len(out[1])); thick[at_lip]*=1-.80*ease(.7050,.7100,out[1][:,0,1])
    if "plaits" in s:
        for x,low in ((.0,.150),(.030,.110),(-.030,.110)):
            top=np.array([x,.632 if x==0 else .640,.158-abs(x)*1.0]); marks=[top+[0,.012,-.006],top,top+[x*.12,-.35*low,.010],top+[x*.2,-.7*low,.012],top+[x*.2,-low,.010]]; c_=curve_of(marks)[0]; sd,wn=near_wall(c_,.05); c_=c_+wn*np.maximum(.012-sd,0)[:,None]; paths,size,each=plait(c_,.0070,.030,front=[0.,0.,1.]); mine=np.repeat(np.arange(len(paths)),110); r=paths[mine,0]+rng.normal(0,1,(len(mine),3))*.002; out.append(cut_spans(dress(paths,mine,r,np.tile([0.,1.,0.],(len(mine),1)),size[mine],None,None,.3,.03,True,False),.38)); tints.append(rng.random(len(paths))[mine]*.5+.25)
    s_=np.concatenate(out); inner=(EARS.query(s_.reshape(-1,3))[0]<.0035).reshape(s_.shape[:2]).any(1)|((s_[:,0,2]<.034)&(s_[:,0,1]>.722))|((s_[...,2]<.042)&(s_[...,1]>.700)&(np.abs(s_[...,0])>.058)).any(1); inner|=in_ear(s_); print(name,inner.sum(),len(s_)); thick=np.concatenate([thick,rng.random(len(s_)-len(thick))]); return s_[~inner],np.concatenate(tints)[~inner],thick[~inner]

def save(out,name,s,tint,thick=None,groove=None):
    n=len(s); rim=find_rim(s[:,0]) if name.startswith("hair") else np.zeros(n); order=rng.permutation(n); order=order[~find_lonely(s[order,0],s[order[:16000],0])] if name.startswith("hair") else order; n=len(order); s,tint,rim=s[order],tint[order],rim[order]; ao=occlude(s) if n>4000 else np.full(s.shape[:2],.8); short=ease(.045,.018,np.linalg.norm(np.diff(s,axis=1),axis=-1).sum(1)); ao=ao+(np.maximum(ao,.66)-ao)*np.maximum(rim,short)[:,None]
    if groove is not None: ao=ao*(.14+.86*groove[order])
    pick=np.round(np.linspace(0,1,34)*(s.shape[1]-1)).astype(int) if s.shape[1]>34 else np.arange(s.shape[1])
    for made in write_strands(out,name,np.concatenate([s,ao[...,None]],-1)[:,pick],np.stack([rng.random(n)*(1-.8*rim) if thick is None else thick[order],tint],1)): print(made["file"],round(made["bytes"]/1024),"KiB")

if __name__=="__main__":
    out=Path(sys.argv[1]); wanted=sys.argv[2:] or [*(f"hair-{k}" for k in STYLES),*(f"beard-{k}" for k in BEARDS),*(f"brows{k}" for k in BROWS),"lashes"]
    for name in wanted:
        base.rng=globals()["rng"]=np.random.default_rng(zlib.crc32(name.encode()))
        kind,_,tail=name.partition("-")
        if kind=="hair": s,tint,groove=comb(tail,STYLES[tail]); save(out,name,s,tint,groove=groove)
        elif kind=="beard": save(out,name,*grow_beard(tail,BEARDS[tail]))
        elif kind=="lashes": s,thick=lashes(); save(out,name,s,rng.random(len(s)),thick)
        else: s,thick,tint=brows(name[5:]); save(out,name,s,tint,thick)
