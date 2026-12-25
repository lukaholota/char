"""Чарівник: спідня сукня, розпашна мантія у складках із вишитою каймою, рукави-дзвони, кушак, високий комір, зілля на поясі."""
from armour import *

LOW=.050
SOFT=["loose","spine_01","spine_02","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r","lowerarm_l","lowerarm_r","hand_l","hand_r"]
def necklace(s,line,k=BRASS,r=.0016): return cord(s,line,r,k,closed=True,twisted=True)
def gowns(b,walls):
    """Спідня сукня замкнена; мантія розходиться спереду й ззаду лягає глибшими складками."""
    rng=np.random.default_rng(21); sh=skirt_shell(b,walls,WAIST+.006,LOW,cols=420,step=.0068,flare=.150); inner_fold=pleats(rng,26,.0085,.10); outer_fold=pleats(rng,20,.0150,.16); 
    open_=lambda T:.13+.42*ease(0,1,T)**.8; soft=lambda T,A:outer_fold(T,A)*ease(.0,.30,np.abs(turn_gap(A))-open_(T))+.010*ease(.35,0,np.abs(turn_gap(A))-open_(T))*ease(.1,.6,T)
    inner=sh.make(.010,JACQUARD,inner_fold,lambda T,A:np.minimum(open_(T)+.60-np.abs(turn_gap(A)),1.-T+1e-6),fine=0)
    outer=sh.make(lambda T,A:.021+.012*ease(0,.5,T),VELVET,soft,lambda T,A:np.minimum((np.abs(turn_gap(A))-open_(T))*.6,.985+.012*np.sin(A*3)-T),fine=0)
    out=hem_band(line_cloth(inner,LINEN,.0025,JACQUARD),[max(list_edges(inner),key=len)],.028)
    o=Surface(outer); e=max(list_edges(outer),key=len); out+=hem_band(line_cloth(outer,SATIN,.0032,VELVET),[e],.036); e=soften(spread(e,.004,True)[0][:-1],1.2,True); out+=[cord(o,e,.0024,closed=True,twisted=True)]; return sh,out
WIDE=lambda y:np.interp(y,[1.03,1.20,1.40,1.47,1.52],[.020,.034,.052,.066,.074])
def bodice(b):
    rng=np.random.default_rng(8); room=lambda th,y:.0155+.005*ease(1.12,1.04,y); g=gather(rng,30,.0032,1.05,1.36); inner=chest(b,.0070,JACQUARD,opening([1.455,1.470,1.500,1.545,1.56],1.54))
    base=chest(b,room,VELVET,opening([1.6]*5,1.535),gap=.020,relief=lambda th,y:g(th,y)*ease(.10,.45,np.abs(turn_gap(th))),fine=0); x,y,z=base.v.T; far,A=pitch(base.v); outer=split(trim(base,np.minimum(np.where(z>.03,np.abs(x)-WIDE(y),1.),(far-list_ring(A)[0]-.10)*.15)))
    s=Surface(outer); out=[inner]; i=Surface(inner); out+=[rim(i,neck_loop(inner),.012,.0018)]
    e=max((e for e in list_edges(outer) if np.abs(e[:,0]).min()<.03),key=len); out+=hem_band(line_cloth(outer,SATIN,.003,VELVET),[e],.032); e=soften(spread(e,.003,True)[0][:-1],1.2,True); out+=[cord(s,e,.0024,closed=True,twisted=True)]; return inner,outer,out
def mantle(b,below,wide):
    """Оплічя: одне полотно від шиї за плечовий суглоб, тож шов рукава не розходиться в русі."""
    rng=np.random.default_rng(5); top=1.74; sh=ring_shell(b,below,top,(1,1)); sh.R=np.minimum(sh.R,.42); a,b_=rng.random(2)*TAU; far=lambda T:T*top; hem=lambda A:1.28+.44*np.sin(A)**4-.10*(1-np.cos(A))/2
    c=hang(sh,lambda T,A:.0085+.006*ease(.45,.95,T),VELVET,lambda T,A:(.0068+.0022*np.sin(A*3+a))*ridge(A*10+.9*np.sin(A*2+b_)+.5*T*np.sin(A*5+a),.85)*ease(.34,.95,T)*ease(.2,.5,np.abs(turn_gap(A))),merge_list(below)); f=np.minimum(far(sh.T)-list_ring(sh.A)[0]+.07,hem(sh.A)-far(sh.T)).reshape(-1); x,y,z=c.v.T; c=split(trim(c,np.minimum.reduce([f*.3,np.where(z>.03,np.abs(x)-wide(y)-.010,1.),.335-np.linalg.norm(c.v-RING,axis=1)]))); u=Surface(c); e=max(list_edges(c),key=len); out=hem_band(line_cloth(c,SATIN,.0028,VELVET),[e],.022); e=soften(spread(e,.003,True)[0][:-1],1.2,True); return out+[cord(u,e,.0020,closed=True,twisted=True)]
def high_collar(b):
    """Стійка мантії: ззаду висока, до ключиць сходить нанівець; низ захований під опліччям."""
    n=46; cols=170; t=np.linspace(0,1,n); half=np.radians(130); a=np.linspace(-half,half,cols); back=np.cos(a/half*np.pi/2); r=neck_size(b,a+np.pi); T=t[:,None]; low=1.492-.034*(1-back); tall=.030+.070*np.abs(back)**.8; y=low[None]+tall[None]*T; R=r[None]+.016+.034*T**1.6*(.45+.55*back)[None]-.004*np.sin(np.pi*T); q=np.stack([-np.sin(a)*R,y,.005-np.cos(a)*R],-1); C=np.array([0,1.52,.005])
    c=split(grid(q,np.stack(np.broadcast_arrays(a[None]*.09,T*.09),-1),k=VELVET)); n_=c.normals()
    if (n_*(c.v-C)*[1,0,1]).sum()<0: c=Cloth(c.v,c.uv,c.f[:,::-1],c.k)
    u=Surface(c); e=soften(spread(max(list_edges(c),key=len),.003,True)[0][:-1],1.5,True); return line_cloth(c,JACQUARD,.0032,VELVET)+[rim(u,e,.012,.0018),cord(u,e,.0022,closed=True,twisted=True)]
def bell(b):
    """Рукав-дзвін: до ліктя м'який, далі розходиться й звисає; під ним вузький рукав із манжетом."""
    rng=np.random.default_rng(17); n1,n2=rng.random(2)*TAU; hang=lambda o:np.clip(-o[...,1],0,1)
    room=lambda T,A,o:.0125+.0020*ease(.45,.12,T)+(.022+.115*hang(o)**1.3)*ease(.42,1,T)**1.25
    fold=lambda T,A:.0042*ridge(A*3.5+T*5+n1,.8)*ease(.03,.2,T)*ease(.55,.35,T)+.0075*ridge(A*4+.8*np.sin(A*2+n2),.75)*ease(.45,1,T)+.0030*np.sin(T*62+3*np.sin(A))*np.exp(-((T-.47)/.09)**2)
    c,s=arm_cloth(b,room,VELVET,fold,upto=.86,start=.145); u=Surface(c); hem=max(list_edges(c),key=lambda e:e[:,0].mean()); out=hem_band(line_cloth(c,SATIN,.0030,VELVET),[hem],.024); hem=soften(spread(hem,.003,True)[0][:-1],1.2,True); out+=[cord(u,hem,.0022,closed=True,twisted=True)]
    tight,_=arm_cloth(b,.0062,JACQUARD,lambda T,A:.0022*np.sin(T*85+3*np.sin(A+.6))*ease(.55,.75,T),upto=.97); v=Surface(tight); cuff=max(list_edges(tight),key=lambda e:e[:,0].mean()); return c,out+line_cloth(tight,LINEN,.0018,JACQUARD)+[rim(v,cuff,.030,.0022,cols=11)]
def sash(b,near):
    u=Surface(*near); rng=np.random.default_rng(2); loop=around(u,np.array([0,1.052,.032]),[1,0,0],[0,0,1],260,.35,5); w=ribbon(u,loop,.074,.0060,SATIN,closed=True,cols=41,shape=.3); n=w.normals(); x=w.uv[:,1]; a=np.arctan2(w.v[:,0],w.v[:,2]-.03); w.v=w.v+n*(.0030*ridge(x*13+.9*np.sin(a*2+1)+.4*np.sin(a*5),.8)*np.sin(np.pi*x))[:,None]; w.uv=np.stack([w.uv[:,0],x*.074],1); out=[split(w)]; s=Surface(w,*near)
    k=s.drop(np.array([[.060,1.050,.4]]*2),[0,0,-1.])[0]; ball=lathe([[1e-6,-.014],[.018,-.010],[.023,0],[.018,.011],[1e-6,.015]],k+[0,0,.010],[.5,.1,1],36,SATIN,5,.16); out+=[ball]
    for dx,long,wide in ((.012,.40,.050),(-.020,.31,.044)):
        line=s.drop(curve(np.array([[k[0]+dx*.3,k[1]-.004,.4],[k[0]+dx,k[1]-.06,.4],[k[0]+dx*1.8,k[1]-long*.6,.4],[k[0]+dx*2.0,k[1]-long,.4]]),.004,.02),[0,0,-1.]); line[:,2]=np.maximum.accumulate(line[:,2])+.004; r=ribbon(s,line,[wide*.5,wide,wide*1.08],.0036,SATIN,cols=25,gap=.004,shape=.3,smooth=3); m=r.normals(); r.v=r.v+m*(.0026*ridge(r.uv[:,1]*8+.3,.8)*np.sin(np.pi*r.uv[:,1]))[:,None]; r.uv=np.stack([r.uv[:,0],r.uv[:,1]*wide],1); out+=line_cloth(r,SATIN,.0014)
        end=line[-1]
        for q in np.linspace(-.45,.45,9): p=end+[q*wide,.002,.002]; out.append(sweep(np.array([p,p+[q*.004,-.018,.001],p+[q*.006,-.036,0]]),[.0022,.0026,.0012],7,k=BRAID if 0 else BRASS))
    return out,s
def trinkets(b,near):
    """Зілля на ремінці праворуч і сувій ліворуч."""
    u=Surface(*near); loop=around(u,np.array([0,1.010,.032]),[1,0,0],[0,0,1],260,.36,5); belt=ribbon(u,loop,.022,.0036,LEATHER,closed=True,cols=11,gap=.001); s=Surface(belt); out=[belt,stitches(s,loop+[0,.0076,0],.0072,.0044,.0006,closed=True),stitches(s,loop-[0,.0076,0],.0072,.0044,.0006,closed=True)]; flask=[[1e-6,-.034],[.012,-.033],[.0175,-.026],[.019,-.016],[.0165,-.005],[.008,.004],[.0062,.012],[.0078,.015],[.0062,.0165]]
    for share,k,size in ((.80,GEM,1.),(.845,GEM,.85),(.20,GEM,.9)):
        p,n=s.land(loop[int(share*260)][None]); n=unit(n[0]*[1,0,1]); c=p[0]+n*.021*size-np.array([0,.030,0]); out+=[lathe(np.array(flask)*size,c,[0,1,0],28,k),lathe(np.array([[.0056,.012],[.0060,.018],[.0052,.024],[1e-6,.0245]])*size,c,[0,1,0],16,SPRUCE),lathe(np.array([[.0084,.004],[.0092,.006],[.0084,.009]])*size,c,[0,1,0],20,LEATHER)]; side=np.cross([0,1.,0],n); out+=[sweep(np.array([p[0]+n*.004+side*g*size+[0,.006,0],c+side*g*size*.9+n*.004+[0,.006,0]]),.0020,7,k=LEATHER) for g in (-.007,.007)]
    p,n=s.land(loop[int(.30*260)][None]); n=unit(n[0]*[1,0,1]); side=np.cross([0,1.,0],n); c=p[0]+n*.020-np.array([0,.030,0]); ax=unit(side+np.array([0,.30,0])); out+=[lathe([[1e-6,-.072],[.004,-.072],[.0165,-.070],[.0165,.070],[.004,.072],[1e-6,.072]],c,ax,30,LINEN)]+[lathe([[.0170,q-.007],[.0180,q-.006],[.0180,q+.006],[.0170,q+.007]],c,ax,30,LEATHER) for q in (-.040,.040)]+[sweep(np.array([p[0]+n*.003+ax*q+[0,.004,0],c+ax*q+n*.012+[0,.012,0]]),.0024,7,k=LEATHER) for q in (-.040,.040)]
    return out
def make_robe(b):
    legs=legs_cloth(WOOL); sh,skirt=gowns(b,[trunk(b)]+legs); inner,outer,top=bodice(b); near=[inner,outer,*[c for c in skirt if c.k[0] in (VELVET,JACQUARD)]]; band_,s=sash(b,near); extra=trinkets(b,near+[band_[0]]); sleeve,arms=bell(b); over=mantle(b,[outer,sleeve,mirror(sleeve)],WIDE); y,arm,leg,hand=skin_parts(b)
    return Part("torso",hold(top,SOFT)+hold(high_collar(b),["loose","spine_03"])+hold(over,"loose")+hold(skirt+band_[2:],"skirt")+hold(band_[:2]+extra,["only","pelvis","spine_01"])+both(hold(arms,SOFT)),(hand<.5)&(y>.10),[180000,20000,6400,1600])
PARTS={"wizard-robe":make_robe}
