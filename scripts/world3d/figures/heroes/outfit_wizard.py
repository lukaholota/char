"""Чарівник: спідня сукня, розпашна мантія у складках із вишитою каймою, рукави-дзвони, кушак, високий комір."""
from armour import *
from layers import arm_points,fill_hollows,knot_sash,press_folds,shirt_folds,sleeve_folds,smooth_pinches,wrap_points

LOW=.050
UNDER_SASH=1.002
SOFT=["loose","spine_01","spine_02","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r","lowerarm_l","lowerarm_r","hand_l","hand_r"]
def necklace(s,line,k=BRASS,r=.0016): return cord(s,line,r,k,closed=True,twisted=True)
def gowns(b,walls):
    """Спідня сукня замкнена; мантія розходиться спереду й ззаду лягає глибшими складками."""
    rng=np.random.default_rng(21); sh=skirt_shell(b,walls,WAIST+.006,LOW,cols=420,step=.0068,flare=.175); inner_fold=pleats(rng,26,.0085,.10); outer_fold=pleats(rng,24,.0140,.16,.05);
    open_=lambda T:.13+.42*ease(0,1,T)**.8; soft=lambda T,A:outer_fold(T,A)*ease(.0,.30,np.abs(turn_gap(A))-open_(T))+.010*ease(.35,0,np.abs(turn_gap(A))-open_(T))*ease(.1,.6,T)
    inner=sh.make(.010,JACQUARD,inner_fold,lambda T,A:np.minimum(open_(T)+.60-np.abs(turn_gap(A)),1.-T+1e-6),fine=0)
    outer=sh.make(lambda T,A:.026+.014*ease(0,.5,T),VELVET,soft,lambda T,A:np.minimum((np.abs(turn_gap(A))-open_(T))*.6,.985+.012*np.sin(A*3)-T),fine=0); inner,outer=tuck_waist(inner),tuck_waist(outer)
    out=hem_band(line_cloth(inner,JACQUARD,.0025,JACQUARD),[max(list_edges(inner),key=len)],.028)
    o=Surface(outer); e=max(list_edges(outer),key=len); out+=hem_band(line_cloth(outer,VELVET,.0032,VELVET),[e],.036,only=lambda c:UNDER_SASH-c.v[:,1]); e=soften(spread(e,.004,True)[0][:-1],1.2,True); low=e[:,1]<UNDER_SASH; e=np.roll(e,-np.flatnonzero(low&~np.roll(low,1))[0],0)[:low.sum()]; out+=[cord(o,e,.0024,twisted=True)]; return sh,out
WIDE=lambda y:np.interp(y,[1.03,1.20,1.40,1.47,1.52],[.020,.034,.052,.066,.074])
def bodice(b):
    rng=np.random.default_rng(8); room=lambda th,y:.0155+.005*ease(1.12,1.04,y); inner=chest(b,.0070,JACQUARD,opening([1.455,1.470,1.500,1.545,1.56],1.54))
    base=chest(b,room,VELVET,opening([1.6]*5,1.535),gap=.020,fine=0); press_folds(base,shirt_folds(wrap_points(base),rng,1.088)); x,y,z=base.v.T; far,A=pitch(base.v); outer=split(trim(base,np.minimum(np.where(z>.03,np.abs(x)-WIDE(y),1.),(far-list_ring(A)[0]-.10)*.15))); inner,outer=tuck_waist(inner),tuck_waist(outer)
    s=Surface(outer); out=[inner]; i=Surface(inner); out+=[rim(i,neck_loop(inner),.012,.0018)]
    e=max((e for e in list_edges(outer) if np.abs(e[:,0]).min()<.03),key=len); out+=hem_band(line_cloth(outer,SATIN,.003,VELVET),[e],.032); e=soften(spread(e,.003,True)[0][:-1],1.2,True); out+=[cord(s,e,.0024,closed=True,twisted=True)]; return inner,outer,out
def mantle(b,below,wide):
    """Оплічя: одне полотно від шиї за плечовий суглоб, тож шов рукава не розходиться в русі."""
    rng=np.random.default_rng(5); top=1.74; sh=ring_shell(b,below,top,(1,1)); sh.R=np.minimum(sh.R,.42); a,b_=rng.random(2)*TAU; far=lambda T:T*top; hem=lambda A:1.28+.44*np.sin(A)**4-.10*(1-np.cos(A))/2
    c=hang(sh,lambda T,A:.0085+.006*ease(.45,.95,T),VELVET,lambda T,A:(.0068+.0022*np.sin(A*3+a))*ridge(A*10+.9*np.sin(A*2+b_)+.5*T*np.sin(A*5+a),.85)*ease(.34,.95,T)*ease(.2,.5,np.abs(turn_gap(A))),merge_list(below)); fill_hollows(c,40,np.where(c.v[:,2]<0,ease(.012,.035,np.abs(c.v[:,0])),1.)); f=np.minimum(far(sh.T)-list_ring(sh.A)[0]+.07,hem(sh.A)-far(sh.T)).reshape(-1); x,y,z=c.v.T; c=split(trim(c,np.minimum.reduce([f*.3,np.where(z>.03,np.abs(x)-wide(y)-.010,1.),.335-np.linalg.norm(c.v-RING,axis=1)]))); u=Surface(c); e=max(list_edges(c),key=len); out=hem_band(line_cloth(c,SATIN,.0028,VELVET),[e],.022); e=soften(spread(e,.003,True)[0][:-1],1.2,True); return out+[cord(u,e,.0020,closed=True,twisted=True)]
def high_collar(b):
    """Стійка мантії: ззаду висока, до ключиць сходить нанівець; низ захований під опліччям."""
    n=46; cols=170; t=np.linspace(0,1,n); half=np.radians(130); a=np.linspace(-half,half,cols); back=np.cos(a/half*np.pi/2); r=neck_size(b,a+np.pi); T=t[:,None]; low=1.492-.034*(1-back); tall=.030+.070*np.abs(back)**.8; y=low[None]+tall[None]*T; R=r[None]+.010+.006*ease(0,.35,T)+.034*T**1.6*(.45+.55*back)[None]-.004*np.sin(np.pi*T); q=np.stack([-np.sin(a)*R,y,.005-np.cos(a)*R],-1); C=np.array([0,1.52,.005])
    c=split(grid(q,np.stack(np.broadcast_arrays(a[None]*.09,T*.09),-1),k=VELVET)); n_=c.normals()
    if (n_*(c.v-C)*[1,0,1]).sum()<0: c=Cloth(c.v,c.uv,c.f[:,::-1],c.k)
    u=Surface(c); e=soften(spread(max(list_edges(c),key=len),.003,True)[0][:-1],1.5,True); return line_cloth(c,JACQUARD,.0032,VELVET)+[drop_low_edge(x,half) for x in (rim(u,e,.012,.0018),cord(u,e,.0022,closed=True,twisted=True))]
def drop_low_edge(c,half):
    """Оздоба лише по верху стійки за шиєю: низ і кінці сховані, а шнур на них проколював оплічя."""
    back=np.cos(np.clip(np.arctan2(-c.v[:,0],.005-c.v[:,2])/half,-1,1)*np.pi/2); return compact(c,np.minimum(c.v[:,1]-1.492+.034*(1-back)-.030,back-.45)[c.f].min(1)>0)
def reach(c,at): return np.linalg.norm(c.v-at,axis=1)
def bell(b):
    """Рукав-дзвін: до ліктя м'який, далі розходиться й звисає; під ним вузький рукав із манжетом."""
    rng=np.random.default_rng(17); n2=rng.random(2)[1]*TAU; hang=lambda o:np.clip(-o[...,1],0,1)
    room=lambda T,A,o:.0125+.0020*ease(.45,.12,T)+(.022+.115*hang(o)**1.3)*ease(.42,1,T)**1.25
    fold=lambda T,A:.0075*ridge(A*4+.8*np.sin(A*2+n2),.75)*ease(.45,1,T)
    c,s=arm_cloth(b,room,VELVET,fold,upto=.86,start=.145); fill_hollows(c,90,ease(.065,.105,reach(c,b.joint("lowerarm_l")))); press_folds(c,sleeve_folds(arm_points(s),rng,.47)); smooth_pinches(c); u=Surface(c); elbow,wrist=b.joint("lowerarm_l"),b.joint("hand_l"); way=wrist-elbow; hem=max(list_edges(c),key=lambda e:e[:,0].mean()); out=hem_band(line_cloth(c,SATIN,.0030,VELVET),[hem],.024); out[1]=compact(out[1],(((out[1].v-elbow)@way/(way@way))>.35)[out[1].f].all(1)); hem=soften(spread(hem,.003,True)[0][:-1],1.2,True); out+=[cord(u,hem,.0022,closed=True,twisted=True)]
    tight,_=arm_cloth(b,.0062,JACQUARD,lambda T,A:.0022*np.sin(T*85+3*np.sin(A+.6))*ease(.55,.75,T),upto=.97); v=Surface(tight); cuff=max(list_edges(tight),key=lambda e:e[:,0].mean()); return c,out+line_cloth(tight,LINEN,.0018,JACQUARD)+[rim(v,cuff,.030,.0022,cols=11)]
def tuck_waist(c):
    """Під кушаком полотно прилягає до тіла й не заходить далі середини, інакше його складки пробивають кушак."""
    y=c.v[:,1]; way=unit((c.v-[0,0,.032])*[1,0,1]); c=Cloth(c.v-way*(.005*ease(1.104,1.084,y)*ease(.992,1.016,y))[:,None],c.uv,c.f,c.k); return compact(c,~((y<1.048)[c.f].all(1)&(y.max()>1.2)))
def drape(s,at,long):
    """Рівне полотно від кушака донизу найопуклішими місцями: кінець на ньому не провалюється в розріз мантії."""
    y,x=np.meshgrid(np.arange(at[1]+.07,at[1]-long,-.005),at[0]+np.arange(-.11,.1101,.005),indexing="ij"); z=s.drop(np.stack([x,y,0*x+.6],-1).reshape(-1,3),[0,0,-1.])[:,2].reshape(x.shape); z=np.maximum.accumulate(gaussian_filter(maximum_filter(z,(9,15),mode="nearest"),(5,5),mode="nearest"),0); c=grid(np.stack([x,y,z],-1),np.stack([x,y],-1),k=SATIN)
    if c.normals()[:,2].mean()<0: c.f=c.f[:,::-1]
    return c
def sash(b,near):
    u=Surface(*near); rng=np.random.default_rng(2); loop=around(u,np.array([0,1.052,.032]),[1,0,0],[0,0,1],260,.35,5); w=ribbon(u,loop,.074,.0060,SATIN,closed=True,cols=41,shape=.3,gap=.0105); span_hollows(w,41,[0,1.052,.032]); n=w.normals(); x=w.uv[:,1]; a=np.arctan2(w.v[:,0],w.v[:,2]-.03); w.v=w.v+n*(.0030*ridge(x*13+.9*np.sin(a*2+1)+.4*np.sin(a*5),.8)*np.sin(np.pi*x))[:,None]; w.uv=np.stack([w.uv[:,0],x*.074],1); out=[split(w)]; s=Surface(w,*near)
    at=s.drop(np.array([[.060,1.050,.4]]*2),[0,0,-1.])[0]; knot,ends=knot_sash(s,[drape(s,at,.48)],at,.041,((.018,.40,.056),(-.022,.30,.050)),SATIN); return out+[knot],ends
def under_sleeve(b):
    """Шкіру руки сховано лише до трьох чвертей передпліччя: далі манжет у русі від'їжджає, і кисть висіла б окремо."""
    elbow,wrist=b.joint("lowerarm_l"),b.joint("hand_l"); way=wrist-elbow; return (np.column_stack([np.abs(b.v[:,0]),b.v[:,1:]])-elbow)@way/(way@way)<.75
def make_robe(b):
    legs=legs_cloth(WOOL); sh,skirt=gowns(b,[trunk(b)]+legs); inner,outer,top=bodice(b); near=[inner,outer,*[c for c in skirt if c.k[0] in (VELVET,JACQUARD)]]; belt,ends=sash(b,near); sleeve,arms=bell(b); over=mantle(b,[outer,sleeve,mirror(sleeve)],WIDE); y,arm,leg,hand=skin_parts(b)
    return Part("torso",hold(top,SOFT)+hold(high_collar(b),["loose","spine_03"])+hold(over,"loose")+hold(skirt+ends,"skirt")+hold(belt,"belt")+both(hold(arms,SOFT)),(hand<.5)&under_sleeve(b)&(y>.10),[139000,20000,6400,1560])
PARTS={"wizard-robe":make_robe}
