"""Зачіски й бороди з окремих волосин: напрямні ростуть за полем зачіски, волосини сходяться в пасма.

    python hair.py public/world3d/figures/strands [зачіска…]
"""
import sys, zlib; from pathlib import Path
import strands as base
from strands import *
from strand_pack import write_strands

CROWN=np.array([.008,.868,-.030]); FINE=64
line=lambda a,b,n=FINE: np.linspace(a,b,n)
side_of=lambda p: np.where(p[...,0]>=0,1.,-1.)

# --- поля напрямів -------------------------------------------------------
def fall(p):
    """Від маківки врізнобіч: так лежить коротке й кучеряве волосся."""
    return unit((p-CROWN)*[1,1,1]+[0,-.012,0])
def forward(p):
    x,y,z=np.moveaxis(p,-1,0); top=ease(.80,.85,y); return unit(fall(p)+np.stack([0*x,0*x,.9*top],-1))
def parted(at):
    def way(p):
        x,y,z=np.moveaxis(p,-1,0); side=np.tanh((x-at*ease(-.06,.02,z))/.006); top=ease(.79,.85,y); back=ease(.0,-.05,z)
        return unit(np.stack([side*(.95*top+.10)*(1-.6*back),-.45-.7*(1-top),-.25*top*(1-back)-.75*back*top-.10],-1))
    return way
def swept(p):
    x,y,z=np.moveaxis(p,-1,0); top=ease(.80,.85,y); back=ease(.01,-.05,z)
    return unit(np.stack([.10*np.tanh(x/.03)*(1-top),.10*ease(.10,.13,z)*top-.38*(1-top)-1.1*back*(1-top*.4),-(1-.75*back)],-1))
def upward(p):
    x,y,z=np.moveaxis(p,-1,0); top=ease(.80,.84,y); return unit(np.stack([-.4*x/.05*top,.65*top-.8*(1-top),-.75-.1*top],-1))

# --- довжини й маски -----------------------------------------------------
def by_height(low,high,a=.79,b=.85): return lambda p: low+(high-low)*ease(a,b,p[:,1])
def strip(half): return lambda p: ease(half,half*.72,np.abs(p[...,0]+.0*p[...,1]))*ease(.735,.75,p[...,1])
def ring(p): return ease(.812,.800,p[...,1]-.03*ease(.0,-.06,p[...,2]))

STYLES={
 "mane":  dict(way=swept,length=by_height(.17,.26),hold=(.09,.17),lift=(.006,.024),clumps=520,size=.0075,tight=.82,wave=(.0085,.085),body=.034),
 "crop":  dict(way=forward,length=by_height(.013,.034),hold=(9,10),lift=(.004,.012),rise=.9,clumps=950,size=.0040,tight=.72,ragged=.35),
 "quiff": dict(way=upward,length=lambda p:.012+.052*ease(.812,.848,p[:,1])*ease(-.09,.06,p[:,2])+.018*ease(.812,.848,p[:,1]),hold=(9,10),lift=(.003,.030),rise=1.0,clumps=620,size=.0052,tight=.78,ragged=.2),
 "curls": dict(way=fall,length=lambda p:by_height(.055,.085)(p)*(1-.50*ease(.085,.120,p[:,2])),hold=(9,10),lift=(.012,.032),rise=1.3,clumps=620,size=.0052,tight=.86,coil=(.0062,.026),ragged=.25),
 "ringlets":dict(clear=1,way=parted(.012),length=by_height(.20,.27),hold=(.05,.11),lift=(.010,.026),rise=.9,clumps=420,size=.0068,tight=.88,coil=(.0088,.046),body=.036,ragged=.2),
 "bob":   dict(clear=1,way=parted(.022),length=lambda p:np.clip((p[:,1]-.672)*1.12+.022*ease(.80,.86,p[:,1]),.02,.22),hold=(.07,.13),lift=(.008,.021),clumps=430,size=.0085,tight=.66,wave=(.0030,.12),tuck=.018,ragged=.08),
 "long":  dict(clear=1,way=parted(0.),length=by_height(.27,.37),hold=(.07,.14),lift=(.006,.017),clumps=460,size=.0082,tight=.74,wave=(.0045,.14),body=.036,ragged=.18),
 "tail":  dict(tie=(0,.838,-.078),lift=(.004,.007),clumps=420,size=.0060,tight=.5,bundle="tail"),
 "knot":  dict(tie=(0,.872,-.045),lift=(.003,.006),clumps=420,size=.0055,tight=.5,bundle="knot"),
 "braid": dict(tie=(0,.735,-.082),lift=(.005,.010),clumps=420,size=.0065,tight=.45,bundle="braid"),
 "crest": dict(way=upward,mask=strip(.030),length=lambda p:.045+.045*ease(.79,.85,p[:,1]),hold=(9,10),lift=(.020,.050),rise=2.4,clumps=300,size=.0060,tight=.86,ragged=.25,total=11000),
 "ring":  dict(way=fall,mask=ring,length=lambda p:.028+0*p[:,1],hold=(9,10),lift=(.004,.009),rise=.6,clumps=520,size=.0045,tight=.70,ragged=.35,total=11000),
}

EARS=cKDTree(V[EAR>.3])
def in_ear(s):
    """Коротке волосся не лізе у вушну раковину."""
    x,y,z=np.moveaxis(s,-1,0); return ((np.abs(x)>.066)&(y>.718)&(y<.776)&(z>.006)&(z<.044)).any(1)
def near_wall(p,body):
    d,n=wall(p); low=ease(.60,.54,p[...,1]); return d-low*(body-.026),n

def grow(g,gn,s):
    n=len(g); long=s["length"](g)*(.88+.24*rng.random(n)); step=long/(FINE-1); high=ease(.775,.865,g[:,1]); layer=s["lift"][0]+(s["lift"][1]-s["lift"][0])*high; layer=layer*(.65+.7*rng.random(n))
    way=unit(s["way"](g)+gn*s.get("rise",.7)); p=g+gn*.0004; out=[p]; body=s.get("body",.03)
    for k in range(1,FINE):
        far=k*step; hold=1-ease(*s["hold"],far); sd,wn=near_wall(p,body); x,y,z=p.T; rest=ease(.735,.665,y)*s.get("clear",0); turn_=np.arctan2(np.abs(x),z+.012); goal=np.where(turn_<1.15,.42,np.maximum(turn_,2.2)); slide=np.clip((goal-turn_)*2.2,-1.1,1.1)*rest; face=ease(.075,.050,np.abs(x))*ease(.045,.075,z)*ease(.835,.815,y)*s.get("clear",0); want=s["way"](p)*hold[:,None]+np.array([0,-1,0])*(1-hold)[:,None]
        want=want+np.stack([side_of(p)*(2.2*face+slide*np.cos(turn_)-ease(.735,.68,y)*s.get("tuck",0)*22),0*far,-slide*np.sin(turn_)-.5*face],1)
        lift=layer*ease(0,.030,far)*(1-.55*ease(.78,.70,p[:,1])); want=unit(want-wn*(want*wn).sum(1,keepdims=True)*.85+wn*np.clip((lift-sd)/.012,-.45,.9)[:,None])
        turn=np.clip(step/.0055,.02,.38)[:,None]; way=unit(way*(1-turn)+want*turn); p=p+way*step[:,None]; sd,wn=near_wall(p,body); p=p+wn*np.maximum(.0016-sd,0)[:,None]; out.append(p)
    path=smooth(np.stack(out,1),6); return clip_shoulders(path) if s.get("clear") else path
def clip_shoulders(path):
    """Пасма, що впираються в плече збоку, підстрижені над ним, а не стирчать убік."""
    aside=(np.abs(path[...,0])>.080)&(path[...,1]<.690); at=np.where(aside.any(1),aside.argmax(1),FINE-1); k=line(0,1)[None]*at[:,None]; low=np.minimum(k.astype(int),FINE-2); f=(k-low)[...,None]; rows=np.arange(len(path))[:,None]
    return path[rows,low]*(1-f)+path[rows,low+1]*f

def arc(a,b,center=np.array([0,.745,0])):
    """Дуга довкола черепа, а не навпростець крізь нього."""
    a,b=a-center,b-center; ra,rb=[np.linalg.norm(x,axis=1,keepdims=True) for x in (a,b)]; a,b=a/ra,b/rb; angle=np.arccos(np.clip((a*b).sum(1),-1,1))[:,None,None]; t=line(0,1)[None,:,None]
    return center+(a[:,None]*np.sin((1-t)*angle)+b[:,None]*np.sin(t*angle))/np.sin(angle)*(ra[:,None]*(1-t)+rb[:,None]*t)
def gather(g,gn,s):
    """Волосся, зібране у вузол: лежить по черепу найкоротшим шляхом до зав'язки."""
    n=len(g); tie=np.array(s["tie"])+rng.normal(0,.0030,(n,3)); path=arc(g,tie); layer=(s["lift"][0]+(s["lift"][1]-s["lift"][0])*rng.random(n))[:,None]*np.sin(np.pi*np.clip(line(.04,1.),0,1))[None]
    for _ in range(26):
        sd,wn=wall(path[:,1:]); path[:,1:]+=wn*np.maximum(layer[:,1:]+.0014-sd,0)[...,None]; path[:,1:-1]=path[:,1:-1]*.4+(path[:,:-2]+path[:,2:])*.3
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

def plait(c,wide,lam,strands_per=6.,copies=5):
    """Коса на три пасма: кожне йде вісімкою довкола спільної осі."""
    fine=len(c); far=np.r_[0,np.linalg.norm(np.diff(c,axis=0),axis=1).cumsum()]; way,nor,bi=frame(c[None]); nor,bi=nor[0],bi[0]; shape=np.interp(far/far[-1],[0,.06,.55,.90,.93,1],[.55,1,.92,.62,.45,.85])[:,None]; paths=[]; 
    for leg in range(3):
        a=far/lam*6.283+leg*2.0944; core=c+bi*np.sin(a)[:,None]*wide*shape+nor*np.sin(2*a)[:,None]*wide*.46*shape
        for i in range(copies): r=rng.normal(0,wide*.20,3); paths.append(core+(bi*r[0]+nor*r[1])*shape)
    return np.stack(paths),wide*.50*np.ones(len(paths)),230

def wave(path,amp,lam):
    n=len(path); far=np.concatenate([np.zeros((n,1)),np.linalg.norm(np.diff(path,axis=1),axis=-1).cumsum(1)],1); way,nor,bi=frame(path); head=path[:,0]; a=(find_clouds(head,.05,2,31)-.5)*9+rng.normal(0,.5,n); long=lam*(1+.24*(find_clouds(head,.05,2,5)-.5))
    turn=a[:,None]+far/long[:,None]*6.283; big=amp*(.6+.8*rng.random((n,1)))*ease(.015,.09,far); out=path+bi*(big*np.cos(turn))[...,None]+nor*(big*.55*np.sin(turn))[...,None]; sd,wn=wall(out); return out+wn*np.maximum(.002-sd,0)[...,None]
def coil(path,radius,lam):
    n=len(path); far=np.concatenate([np.zeros((n,1)),np.linalg.norm(np.diff(path,axis=1),axis=-1).cumsum(1)],1); way,nor,bi=frame(path); a=rng.random(n)*6.283; turn=a[:,None]+rng.choice([1,-1],n)[:,None]*far/(lam*(.8+.45*rng.random(n)))[:,None]*6.283; big=radius*(.65+.7*rng.random((n,1)))*ease(.0,.022,far)
    out=path+(bi*np.cos(turn)[...,None]+nor*np.sin(turn)[...,None])*big[...,None]; sd,wn=wall(out); return out+wn*np.maximum(.0016-sd,0)[...,None]

def wrap_tie(center,way,radius,count,turns=3.):
    """Шнурок, яким зав'язано волосся: темні волосини колом."""
    way=unit(np.array(way,float)); a=unit(np.cross(way,[.3,1,.1])); b=np.cross(way,a); t=line(0,1); turn=rng.random(count)[:,None]*6.283+t[None]*6.283*turns; r=radius*(1+rng.random((count,1))*.10); up=(rng.random((count,1))-.5)*.0065
    return np.array(center)+(a*np.cos(turn)[...,None]+b*np.sin(turn)[...,None])*r[...,None]+way*up[...,None]

def comb(name,s):
    total=s.get("total",16000); mask=s.get("mask",lambda p:1.); soft=.009 if "tie" in s else .004; allowed=lambda p:scalp(p,soft)*mask(p)*((EARS.query(p)[0]>.0045)|(p[:,2]<.008))
    ties=2600 if "tie" in s else 0; dense,densN=pick_roots(total*2,allowed); seat=spread(dense[:9000],s["clumps"]); g,gn=dense[seat],densN[seat]; path=gather(g,gn,s) if "tie" in s else grow(g,gn,s)
    if "wave" in s: path=wave(path,*s["wave"])
    if "coil" in s: path=coil(path,*s["coil"])
    roots,rn=dense[:total],densN[:total]; d,i=cKDTree(g).query(roots+rng.normal(0,.0012,(total,3)),k=2); share=np.clip(.5-(d[:,1]-d[:,0])/.004,0,.5)*(0 if "coil" in s else 1); tint=rng.random(s["clumps"]); c=len(g)
    out=[dress(path,i[:,0],roots,rn,s["size"]*(.75+rng.random(c)[i[:,0]]*.6),i[:,1],share,s["tight"],s.get("ragged",.0),"tie" in s)]; tints=[tint[i[:,0]]]
    if "tie" in s:
        paths,size,each=bundle_paths(s); mine=np.repeat(np.arange(len(paths)),each); r=paths[mine,0]+rng.normal(0,1,(len(mine),3))*size[mine][:,None]*.5; out.append(dress(paths,mine,r,unit(rng.normal(0,1,r.shape)),size[mine],None,None,.35 if s["bundle"]!="tail" else .7,.25 if s["bundle"]=="tail" else .02,True,False)); tints.append(rng.random(len(paths))[mine]*.6+.2)
    s_=np.concatenate(out); far,near_=EARS.query(s_.reshape(-1,3)); brow=(np.abs(s_[...,0])<.042)&(s_[...,2]>.108)&(s_[...,1]<.826)&(s_[...,1]>.66); inner=((far<.0030).reshape(s_.shape[:2]).sum(1)>2)|(brow.any(1)&("clear" in s))|((s_[:,0,2]>-.004)&(s_[:,0,2]<.036)&(s_[:,0,1]<.785)&(np.abs(s_[:,0,0])>.055)); inner|=in_ear(s_) if s.get("hold",(0,))[0]>=9 else False; print(name,"over ear",inner.sum(),len(s_)); return s_[~inner],np.concatenate(tints)[~inner]

def dress(path,mine,roots,rn,size,other=None,share=None,tight=.80,ragged=.34,whole=False,collide=True):
    total=len(mine); way,nor,bi=frame(path); t=line(0,1); off=roots-path[mine,0]; ob,on,ow=[(off*x[mine,2]).sum(1) for x in (bi,nor,way)]
    turn=rng.random(total)*6.283; rad=np.sqrt(rng.random(total)); keep=1-ease(0,.24,t); full=ease(.02,.26,t)*(1-tight*ease(.35,1,t)**1.15); loose=np.where(rng.random(total)<.035,1.6+rng.random(total)*1.2,1); twist=turn[:,None]+t*(1.0+rng.random((total,1))*1.4)
    cu=ob[:,None]*keep+(rad*size*loose)[:,None]*np.cos(twist)*full; cn=on[:,None]*keep+(rad*size*loose*.62)[:,None]*np.sin(twist)*full; s=path[mine]+bi[mine]*cu[...,None]+nor[mine]*cn[...,None]+way[mine]*(ow[:,None]*keep)[...,None]
    if other is not None: mix=share[:,None]*(1-ease(.25,.7,t)); s=s*(1-mix[...,None])+(path[other]+(s-path[mine]))*mix[...,None]
    fr=rng.normal(0,1,(total,9,3)); at=np.linspace(0,7.99,FINE); k=at.astype(int); f=at-k; f=(f*f*(3-2*f))[None,:,None]; long=np.linalg.norm(np.diff(path,axis=1),axis=-1).sum(1)[mine]; s+=(fr[:,k]*(1-f)+fr[:,k+1]*f)*(np.minimum(long*.008,.0006)[:,None]*loose[:,None]*ease(.05,.5,t))[...,None]
    cut=np.ones(total)*.995 if whole and ragged==0 else 1-ragged*rng.random(total)**1.6; at=np.linspace(0,1,FINE)[None]*cut[:,None]*(FINE-1); k=np.minimum(at.astype(int),FINE-2); f=(at-k)[...,None]; r=np.arange(total)[:,None]; s=s[r,k]*(1-f)+s[r,k+1]*f
    if collide: s[:,0]=roots-rn*.0008; sd,wn=wall(s[:,1:]); s[:,1:]+=wn*np.maximum(.0012-sd,0)[...,None]
    return s

# --- бороди --------------------------------------------------------------
def beard_zone(p,cheek=1.,lip=1.,chin=1.):
    x,y,z=np.moveaxis(p,-1,0); ax=np.abs(x); wob=(find_clouds(p.reshape(-1,3),.008,3,41).reshape(x.shape)-.5)*.007; rise=np.interp(z,[.0,.03,.055,.075,.13],[.775,.775,.742,.712,.700])
    jaw=ease(.004,-.007,y-rise+wob)*ease(.022,.034,z)*ease(.618,.640,y+wob)*cheek; over=ease(.033,.028,ax)*ease(.7150,.7115,y-.003*ease(.004,.02,ax))*ease(.690,.696,y)*ease(.12,.135,z)*lip; low=ease(.034,.026,ax)*ease(.6790,.6740,y)*ease(.622,.640,y+wob)*ease(.10,.12,z)*chin
    mouth=((ax/.0275)**2+((y-.6920)/np.where(y>.692,.0098,.0120))**2<1)&(z>.115); return np.where(mouth,0,np.maximum(np.maximum(jaw,over),low))*(y>.612)
def beard_way(p):
    x,y,z=np.moveaxis(p,-1,0); ax=np.abs(x); lip=ease(.690,.698,y)*ease(.034,.028,ax)*ease(.12,.135,z); side=np.sign(x); cheek=ease(.035,.05,ax)
    return unit(np.stack([side*(.95*lip-.15*cheek*(1-lip)),-1+.45*lip,.10+.35*(1-cheek)*(1-lip)+.2*cheek],-1))
BEARDS={
 "short": dict(zone=(1,1,1),length=lambda p:.010+.012*ease(.67,.64,p[:,1]),lift=(.002,.007),clumps=2400,size=.0030,tight=.25,total=16000,ragged=.45),
 "full":  dict(zone=(1,1,1),length=lambda p:np.where(p[:,1]>.690,np.where(np.abs(p[:,0])<.034,.030,.030),.050)+.030*ease(.66,.635,p[:,1])*ease(.05,.02,np.abs(p[:,0])),lift=(.006,.018),clumps=520,size=.0055,tight=.80,total=12000,ragged=.25,wave=(.0030,.034)),
 "long":  dict(zone=(1,1,1),length=lambda p:np.where((p[:,1]>.690)&(np.abs(p[:,0])<.034),.070,.085+.120*ease(.055,.012,np.abs(p[:,0]))),lift=(.008,.024),clumps=460,size=.0070,tight=.80,total=15000,ragged=.22,wave=(.0060,.050),body=.040),
 "braids":dict(zone=(1,1,1),length=lambda p:np.where((p[:,1]>.690)&(np.abs(p[:,0])<.034),.085,.045+.030*ease(.055,.012,np.abs(p[:,0]))),lift=(.008,.022),clumps=460,size=.0062,tight=.80,total=12000,ragged=.25,wave=(.0040,.040),body=.040,plaits=1),
 "goatee":dict(zone=(0,0,1),length=lambda p:.020+.030*ease(.025,.0,np.abs(p[:,0])),lift=(.003,.008),clumps=300,size=.0036,tight=.8,total=5000,ragged=.3),
 "whiskers":dict(zone=(1,1,1),length=lambda p:np.where((p[:,1]>.690)&(np.abs(p[:,0])<.034),.058,.030+.085*ease(.055,.010,np.abs(p[:,0]))),lift=(.006,.022),clumps=900,size=.0050,tight=.62,total=13000,ragged=.38,wave=(.0042,.030),body=.040),
}
def grow_beard(name,s):
    total=s["total"]; zone=lambda p:beard_zone(p,*s["zone"]); tri=V[T]; mid=tri.mean(1); w=zone(mid)*(EAR[T].mean(1)<.05)*(EARS.query(mid)[0]>.005)*np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
    k=rng.choice(len(T),total*2,p=w/w.sum()); r=rng.random((total*2,2)); f=r.sum(1)>1; r[f]=1-r[f]; t=T[k]; mix=lambda a:a[t[:,0]]*(1-r.sum(1))[:,None]+a[t[:,1]]*r[:,:1]+a[t[:,2]]*r[:,1:]; p,n=mix(V),unit(mix(N)); ok=rng.random(len(p))<zone(p)*1.4; p,n=p[ok][:total],n[ok][:total]
    seat=spread(p[:6000],s["clumps"]); g,gn=p[seat],n[seat]; full=dict(way=beard_way,rise=.55,hold=(.020,.07),**{k:v for k,v in s.items() if k in("length","lift","body")}); path=grow(g,gn,full)
    if "wave" in s: path=wave(path,*s["wave"])
    d,i=cKDTree(g).query(p,k=2); share=np.clip(.5-(d[:,1]-d[:,0])/.003,0,.5); c=len(g); tint=rng.random(c); out=[dress(path,i[:,0],p,n,s["size"]*(.75+rng.random(c)[i[:,0]]*.6),i[:,1],share,s["tight"],s["ragged"])]; tints=[tint[i[:,0]]]
    if "plaits" in s:
        for x,low in ((.0,.150),(.030,.110),(-.030,.110)):
            top=np.array([x,.632 if x==0 else .640,.158-abs(x)*1.0]); marks=[top+[0,.012,-.006],top,top+[x*.12,-.35*low,.010],top+[x*.2,-.7*low,.012],top+[x*.2,-low,.010]]; c_=curve_of(marks)[0]; sd,wn=near_wall(c_,.05); c_=c_+wn*np.maximum(.012-sd,0)[:,None]; paths,size,each=plait(c_,.0062,.024); mine=np.repeat(np.arange(len(paths)),90); r=paths[mine,0]+rng.normal(0,1,(len(mine),3))*.002; out.append(dress(paths,mine,r,n[:len(mine)]*0+[0,1,0],size[mine],None,None,.3,.03,True,False)); tints.append(rng.random(len(paths))[mine]*.5+.25)
    s_=np.concatenate(out); inner=(EARS.query(s_.reshape(-1,3))[0]<.0035).reshape(s_.shape[:2]).any(1)|((s_[:,0,2]<.034)&(s_[:,0,1]>.722))|((s_[...,2]<.042)&(s_[...,1]>.700)&(np.abs(s_[...,0])>.058)).any(1); inner|=in_ear(s_); print(name,inner.sum(),len(s_)); return s_[~inner],np.concatenate(tints)[~inner]

def save(out,name,s,tint):
    n=len(s); order=rng.permutation(n); s,tint=s[order],tint[order]; ao=occlude(s) if n>4000 else np.full(s.shape[:2],.8)
    pick=np.round(np.linspace(0,1,34)*(s.shape[1]-1)).astype(int) if s.shape[1]>34 else np.arange(s.shape[1])
    for made in write_strands(out,name,np.concatenate([s,ao[...,None]],-1)[:,pick],np.stack([rng.random(n),tint],1)): print(made["file"],round(made["bytes"]/1024),"KiB")

if __name__=="__main__":
    out=Path(sys.argv[1]); wanted=sys.argv[2:] or [*(f"hair-{k}" for k in STYLES),*(f"beard-{k}" for k in BEARDS),"brows","lashes"]
    for name in wanted:
        base.rng=globals()["rng"]=np.random.default_rng(zlib.crc32(name.encode()))
        kind,_,tail=name.partition("-")
        if kind=="hair": save(out,name,*comb(tail,STYLES[tail]))
        elif kind=="beard": save(out,name,*grow_beard(tail,BEARDS[tail]))
        else: s=(lashes if kind=="lashes" else lambda: brows(fine=tail=="fine"))(); save(out,name,s,rng.random(len(s)))
