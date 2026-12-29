"""Риси виду й головні убори: ікла, роги, хвости, шолом, капелюх, каптур. Усе, крім хвостів, скроєно на голову."""
from armour import *
from scipy.ndimage import maximum_filter
BARE=lambda b: np.zeros(len(b.v),bool)
def head_cloth(b,ears=True):
    c=Cloth(b.raw,b.hv[:,:2],b.hf); return c if ears else compact(c,np.load(LAB/"head.npz")["ear"][b.hf].max(1)<.3)
def curve_through(marks,count):
    """Гладка лінія крізь мітки (сплайн Катмулла)."""
    from scipy.interpolate import CubicSpline
    m=np.asarray(marks,float); d=np.concatenate([[0],np.linalg.norm(np.diff(m,axis=0),axis=1).cumsum()]); return CubicSpline(d,m)(np.linspace(0,d[-1],count))
def on_head(pieces,budget,slot="feature"): return lambda b: Part(slot,[(c,["bone","head"]) for c in merge_list(pieces(b))],BARE(b),budget,space="head")
def left_right(c): return [c,mirror(c)]

def tusks(b):
    """Форма знята з голови орка й повернута на середню: у грі шкіра рота несе ікла за собою."""
    made=np.load(Path(__file__).with_name("orc-tusks.npz")); out=[]
    for v,f in zip(made["v"],made["f"]): rings=v.reshape(26,16,3); far=np.concatenate([[0],np.linalg.norm(np.diff(rings.mean(1),axis=0),axis=1).cumsum()]); out.append(Cloth(v,np.stack(np.broadcast_arrays(far[:,None],np.arange(16)*.0028),-1).reshape(-1,2),f,HORN))
    return out
def horns(b):
    n=240; p=curve_through([(.034,.806,.092),(.046,.838,.112),(.066,.876,.100),(.088,.901,.054),(.101,.896,-.002),(.106,.862,-.040),(.112,.826,-.045),(.126,.806,-.022)],n); t=np.linspace(0,1,n)
    saw=lambda q:(1-(q%1))**1.6; r=.0150*(1-t)**.72+.0012; r=r*(1+.115*saw(t*17)*(1-t)**.35)
    a=np.linspace(0,TAU,28,endpoint=False); s=1-.10*np.abs(np.cos(a*1.5)); return left_right(sweep(p,r,k=HORN,section=np.stack([np.cos(a)*s,np.sin(a)*s*.88],1),up=[0,0,1.]))
# Мітки лівого рогу, товщина, річні кільця (кількість, висота), де ламається. Порядок — як у HORN_SHAPES гри.
HORN_SHAPES={"curled":([(.034,.806,.092),(.046,.838,.112),(.066,.876,.100),(.088,.901,.054),(.101,.896,-.002),(.106,.862,-.040),(.112,.826,-.045),(.126,.806,-.022)],.0150,17,.115,.46),
    "ram":([(.036,.808,.080),(.054,.842,.074),(.082,.860,.038),(.104,.842,-.012),(.114,.798,-.036),(.120,.752,-.022),(.127,.728,.016),(.136,.742,.050),(.142,.772,.054)],.0185,22,.150,.44),
    "spear":([(.034,.806,.090),(.041,.838,.102),(.050,.884,.094),(.059,.938,.070),(.064,.990,.036)],.0140,12,.080,.45),
    "bull":([(.042,.808,.072),(.066,.832,.070),(.102,.842,.064),(.134,.862,.068),(.148,.902,.078),(.144,.944,.086)],.0165,9,.060,.52),
    "short":([(.031,.800,.092),(.038,.830,.113),(.046,.862,.116),(.053,.890,.100)],.0145,8,.090,.58)}
def cut_horn(shape):
    """Цілий ріг двома шматками зі спільним рваним кільцем: пеньок із закритим зламом і кінчик. Кінчик заходить у пеньок, щоб далекі рівні не показували щілини; не одягли його — ріг зламаний."""
    marks,thick,rings,high,at=HORN_SHAPES[shape]; n=170; t=np.linspace(0,1,n); a=np.linspace(0,TAU,24,endpoint=False); saw=lambda q:(1-(q%1))**1.6; r=(thick*(1-t)**.72+.0010)*(1+high*saw(t*rings)*(1-t)**.35); s=1-.10*np.abs(np.cos(a*1.5))
    whole=sweep(curve_through(marks,n),r,k=HORN,section=np.stack([np.cos(a)*s,np.sin(a)*s*.88],1),up=[0,0,1.]); v,uv=whole.v.reshape(-1,24,3),whole.uv.reshape(-1,24,2); rows=np.arange(len(v)); rng=np.random.default_rng(len(shape)); edge=(at+.022*np.sin(a+1)+.010*np.sin(a*3+rng.uniform(0,6))+rng.uniform(-.006,.006,24))*len(v)
    def take(start,end,count):
        where=start+(end-start)*np.linspace(0,1,count)[:,None]; pick=lambda x:np.stack([np.stack([np.interp(where[:,j],rows,x[:,j,i]) for i in range(x.shape[2])],1) for j in range(24)],1); return grid(pick(v),pick(uv),True,HORN,flip=True)
    root,tip=take(0*edge,edge,int(at*n)),take(edge-.05*len(v),0*edge+len(v)-1,int((1.05-at)*n)); sleeve=int(.05*n); rows3=tip.v[:24*sleeve].reshape(-1,24,3); tip.v[:24*sleeve]=(rows3.mean(1,keepdims=True)+(rows3-rows3.mean(1,keepdims=True))*.9).reshape(-1,3); rim=root.v[-24:]; core=rim.mean(0); wide=np.linspace(0,1,7)[1:-1]; back=root.v[-24*6:-24*5].mean(0)-core
    face=np.concatenate([rim[None],[core+(rim-core)*(1-w)+back*(.5*np.sin(w*np.pi/2)+rng.uniform(-.16,.16,(24,1))*(1-w)) for w in wide],np.repeat((core+back*.5)[None,None],24,1)]); return root,outward(grid(face,np.stack(np.broadcast_arrays(a[None]*.004,np.arange(7)[:,None]*.002),-1),True,HORN),core+back*4),tip
def list_horn_parts():
    """Під кожну форму три речі: обидва пеньки й кінчик кожного боку."""
    made={}
    for shape in HORN_SHAPES:
        roots=lambda b,shape=shape: left_right(list(cut_horn(shape)[:2])); made[f"horns-{shape}"]=on_head(roots,[8600,1500,460,130])
        for side in ("left","right"): made[f"horns-{shape}-{side}"]=on_head(lambda b,shape=shape,side=side: [cut_horn(shape)[2]] if side=="left" else [mirror(cut_horn(shape)[2])],[4600,700,210,60])
    return made
TAIL=[(0,.985,-.075),(.006,.900,-.150),(.022,.775,-.185),(.050,.630,-.205),(.090,.485,-.240),(.145,.365,-.305),(.215,.300,-.385),(.290,.300,-.455),(.340,.365,-.480),(.345,.445,-.455)]
def tail_of(nodes,radius,extra,budget):
    def make(b):
        n=300; p=curve_through(nodes,n); t=np.linspace(0,1,n); pieces=extra(p,t,radius(t)); return Part("tail",[(c,"tail") for c in merge_list(pieces)],BARE(b),budget,tail=curve_through(nodes,10))
    return make
def spade(p,t,r):
    body=sweep(p,r,sides=20,k=HIDE); way=unit(p[-1]-p[-6]); side=unit(np.cross(way,[.2,.3,1.])); up=np.cross(side,way); u=np.linspace(0,1,40); w=.034*np.sin(np.pi*np.clip(u,0,1)**.62)**.8*(1-u)**.35+.0035*(1-u); path=p[-4]+way*(u*.105)[:,None]; a=np.linspace(0,TAU,24,endpoint=False)
    q=path[:,None]+side*(np.cos(a)*w[:,None])[...,None]+up*(np.sin(a)*np.minimum(w*.5,.0052)[:,None]*(1-.55*np.abs(np.cos(a)))-.006*(np.cos(a)**2)*np.sin(np.pi*u)[:,None])[...,None]; leaf=outward(grid(q,np.stack(np.broadcast_arrays(a[None]*.012,(u*.105)[:,None]),-1),True,k=HIDE),path.mean(0)); return [body,leaf]
def ridge_tail(p,t,r):
    way=unit(np.gradient(p,axis=0)); a=np.linspace(0,TAU,44,endpoint=False); body=sweep(p,r,k=HIDE,section=np.stack([np.cos(a)*.92,np.sin(a)],1),up=[0,0,-1.]); s=Surface(body); spikes=[]
    for x in np.linspace(.06,.95,24):
        i=int(x*(len(p)-1)); back=np.array([0,.45,-1.]); back=unit(back-way[i]*(back@way[i])); q=s.drop((p[i]+back*.2)[None],-back)[0]; h=.030*(1-x)**.5+.006; spikes.append(sweep(np.stack([q-back*.004,q+back*h*.55+way[i]*h*.18,q+back*h+way[i]*h*.62]),[h*.42,h*.26,.0006],sides=12,k=HORN,section=np.stack([np.cos(a[::4])*.42,np.sin(a[::4])],1),up=way[i]))
    return [body]+spikes

def helm(b):
    head=head_cloth(b); s=Surface(head); sh=dome_shell(s,[0,.752,.020],[0,1,0],[0,0,1.],2.30,rows=130,cols=220,smooth_=(1,1)); R=gaussian_filter(maximum_filter(sh.R,(17,17),mode=("nearest","wrap")),(6,7),mode=("nearest","wrap")); R=lerp(R,R[:6].mean(),ease(.12,.02,sh.T)); sh.R=R
    comb=lambda T,A:.0085*bump(np.sin(A)*np.sin(T*2.3)*R,.0125)*ease(1.0,.80,T); room=.0105
    def shape(extra,field):
        c=close_pole(sh.make(room+extra,STEEL,comb,None,fine=0),len(sh.ang)); x,y,z=c.v.T
        flare=ease(.690,.655,y)*ease(.03,-.05,z); c.v=c.v+np.stack([0*x,0*x,-.022*flare],1)
        return split(trim(c,field(*c.v.T)))
    def bowl(x,y,z):
        w=np.interp(y,[.62,.665,.700,.735,.765,.80],[.044,.043,.040,.046,.066,.066]); hole=np.maximum(np.abs(x)-w,y-(.7965+.004*np.cos(x*30))); low=np.interp(z,[-.12,-.04,.03,.09,.15],[.652,.660,.655,.640,.632]); return np.minimum(np.where(z>.030,hole,1),y-low)
    c=shape(0,bowl); s2=Surface(c); out=plate(c,roll=.0026,trim_=BRASS,rivets=(.0085,.021,.0019))
    # налобник: друга пластина з гострим носиком
    brow=shape(.0030,lambda x,y,z: np.minimum(np.minimum(y-(.7965+.004*np.cos(x*30)),.8250+.020*bump(x,.020)-y),z-.045)); out+=plate(brow,roll=.0014,trim_=BRASS)
    nose=[]; u=np.linspace(0,1,40); path=np.stack([0*u,lerp(.812,.722,u),np.interp(u,[0,.25,.6,1],[.1745,.1755,.1800,.1845])],1); wide=np.interp(u,[0,.2,.55,.9,1],[.010,.0075,.0062,.0082,.0050]); a=np.linspace(-1,1,13); q=path[:,None]+np.stack([wide[:,None]*a[None],0*u[:,None]*a[None],-.0052*np.abs(a[None])**1.5*np.ones((40,1))],-1); guard=split(outward(grid(q,np.stack(np.broadcast_arrays(a[None]*.008,(u*.09)[:,None]),-1),k=STEEL),path.mean(0)-[0,0,.1])); guard.facts["kept"]=True; out+=plate(guard,roll=.0012,trim_=BRASS)
    pad=sh.make(room-.0040,LEATHER,None,None,fine=0); x,y,z=pad.v.T; out+=[trim(pad,np.minimum(bowl(x,y,z)+.004,.90-y))]
    return out
def helm_part(b): return Part("helm",[(c,["bone","head"]) for c in helm(b)],BARE(b),[90000,5400,2100,750],space="head")

def hat(b):
    rng=np.random.default_rng(5); cols=220; a=np.linspace(0,TAU,cols,endpoint=False); X,Z=np.sin(a),np.cos(a); base=np.array([0,.818,.049]); rx,rz=.0890,.1105
    n=130; t=np.linspace(0,1,n); axis=curve_through([base,base+[0,.06,-.006],base+[.003,.125,-.030],base+[.012,.170,-.075],base+[.030,.178,-.125],base+[.046,.150,-.160]],n); way=unit(np.gradient(axis,axis=0)); side=np.array([1.,0,0]); f=unit(np.cross(side,way)); side_=np.cross(way,f)
    k=(1-t)**.80*.97+.03; wrinkle=gaussian_filter(rng.normal(0,1,(n,cols)),(4,16),mode=("nearest","wrap")); wrinkle/=wrinkle.std(); fold=.0036*np.sin(t[:,None]*46+1.3*np.sin(a)[None]+wrinkle*.8)*ease(.18,.5,t)[:,None]*(.35+.65*k[:,None])+.0014*wrinkle*k[:,None]
    crown=axis[:,None]+(side_[:,None]*(X*rx)[None,:,None]+f[:,None]*(Z*rz)[None,:,None])*k[:,None,None]; crown=crown+unit(crown-axis[:,None])*fold[...,None]; cone=split(grid(crown,np.stack(np.broadcast_arrays(a[None]*.1,(t*.3)[:,None]),-1),True,k=VELVET))
    m=60; u=np.linspace(0,1,m); wide=.098+.016*np.cos(a*2+.5); wave=.012*np.sin(a*3+.8)+.008*np.sin(a*5+2.1); drop=-.030*np.cos(a)*0-.020-.018*np.cos(2*a)
    brim=np.stack([X*(rx+wide*u[:,None]),base[1]+.004*(1-u[:,None])+(drop+wave)*u[:,None]**1.6,base[2]+Z*(rz+wide*u[:,None])],-1); top=grid(brim,np.stack(np.broadcast_arrays(a[None]*.15,(u*.1)[:,None]),-1),True,k=VELVET); top=split(top if (top.normals()[:,1]).mean()>0 else Cloth(top.v,top.uv,top.f[:,::-1],top.k)); cone=outward(cone,base+[0,.05,0]); s=Surface(top); rim=max(list_edges(top),key=lambda e:np.ptp(e[:,0])); body=Surface(cone); belt=np.stack([X*rx,0*a+base[1]+.017,base[2]+Z*rz],1)
    out=line_cloth(top,SATIN,.0030,VELVET)+[cone,cord(s,rim,.0026,BRASS,closed=True,sides=8),ribbon(body,belt,.026,.0026,BRAID,closed=True,cols=11)]; q,m_=body.land(np.array([[.05,base[1]+.017,base[2]+.10]])); return out+buckle(q[0]+m_[0]*.003,[1,0,-.5],m_[0],.034,.032,.0022)
def hat_part(b): return Part("helm",[(c,["bone","head"]) for c in merge_list(hat(b))],BARE(b),[60000,5000,1700,600],space="head",more={"press":{"center":[0,.800,.049],"radii":[.083,.082,.103],"above":.806}})

def hood(b):
    rng=np.random.default_rng(8); s=Surface(head_cloth(b)); cols=200; sh=dome_shell(s,[0,.735,.012],[0,1,-.10],[0,0,1.],2.72,rows=140,cols=cols,smooth_=(1,1)); R=gaussian_filter(maximum_filter(np.minimum(sh.R,.135),(23,23),mode=("nearest","wrap")),(9,9),mode=("nearest","wrap")); sh.R=R; noise=gaussian_filter(rng.normal(0,1,R.shape),(9,6),mode=("nearest","wrap")); noise/=noise.std()
    def relief(T,A):
        back=np.cos(A-np.pi).clip(0); peak=.034*bump(T-.36,.16)*back**2; drape=.0045*np.sin(A*7+T*5+noise*.7)*ease(.45,.85,T); return .020+peak+drape+.0022*noise+.006*bump(np.sin(A),.10)*ease(.55,.2,T)
    c=sh.make(0,CLOAK,relief,None,fine=0); x,y,z=c.v.T; spill=ease(.660,.555,y); c.v=c.v+np.stack([x*.20*spill,0*x,(z-.0)*.10*spill],1); x,y,z=c.v.T
    hole=np.interp(y,[.50,.58,.64,.70,.78,.82,.840],[.010,.022,.046,.063,.062,.040,.0]); field=np.where(z>.02,np.maximum(np.abs(x)-hole,y-.840),1); c=split(trim(c,np.minimum(field,y-(.520-.02*np.abs(np.sin(np.arctan2(x,z)*.5)))))); u=Surface(c); out=line_cloth(c,SATIN,.0030,CLOAK)
    e=max(list_edges(c),key=lambda e:len(e)); out+=[max((ribbon(u,soften(spread(e,.003,True)[0][:-1],2,True),.013,.0016,BRAID,side=sg,closed=True) for sg in (1,-1)),key=lambda r:np.isfinite(cast(u.ray,r.v+u.near(r.v)[0]*.01,-u.near(r.v)[0])).mean())]; return out
def hood_part(b): return Part("helm",[(c,["bone","head"]) for c in merge_list(hood(b))],BARE(b),[60000,5000,1700,600],space="head",more={"press":{"center":[0,.745,.050],"radii":[.092,.128,.100],"above":.672}})

def circlet(b):
    s=Surface(head_cloth(b)); a=np.linspace(0,TAU,160,endpoint=False); way=np.stack([np.sin(a),0*a,np.cos(a)],1); axis=np.stack([0*a,.8045+.0075*np.cos(a),.035+0*a],1)
    line=s.drop(axis+way*.4,-way); at,out=s.land(line[:1]); gem=lambda r,h,k,lift: lathe(dome(r,h),at[0]+out[0]*lift,out[0],18,k)
    return [cord(s,line,.0021,STEEL,closed=True),gem(.0098,.0028,STEEL,.001),gem(.0064,.0052,GEM,.003)]
PARTS={**list_horn_parts(),"orc-tusks":on_head(tusks,[6000,900,300,90]),"tiefling-horns":on_head(horns,[26000,2600,800,220]),
    "tiefling-tail":tail_of(TAIL,lambda t:.0290*(1-t)**.85+.0062,spade,[16000,2200,700,200]),"dragon-tail":tail_of([(x*1.05,y,z*1.16) for x,y,z in TAIL],lambda t:.066*(1-t)**.95+.0060,ridge_tail,[40000,4200,1300,360]),
    "circlet":on_head(circlet,[9000,1500,600,240],slot="helm"),"knight-helm":helm_part,"wizard-hat":hat_part,"ranger-hood":hood_part}
