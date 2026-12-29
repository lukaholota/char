"""Паладин: лати лицаря під довгою білою накидкою ордену з каймою й знаком сонця на грудях."""
from armour import *
from bake_suit import cut_hidden
from layers import creases
from outfit_knight import make_torso as wear_plate, steel_of

def list_plates(part): return [c for c,_ in part.pieces]
def bridge_hollows(t,a,r):
    """Натягнуте полотно висить з опуклості на опуклість: по кожному стовпчику лишається опукла обвідна, вище грудей — до середини плеча."""
    lean=np.r_[0*t.ys[a:],t.up]; low=lean<.8; rise,cos=np.sin(lean[low]),np.cos(lean[low]); base=t.o[a:,0,1][low]; out=r.copy()
    for j in range(r.shape[1]):
        R=r[low,j]; high=np.maximum.accumulate(base+R*rise); far=R*cos; top=[]
        for i in range(len(high)):
            while len(top)>1 and (far[top[-1]]-far[top[-2]])*(high[i]-high[top[-1]])<=(far[i]-far[top[-1]])*(high[top[-1]]-high[top[-2]]): top.pop()
            top.append(i)
        for _ in range(4): R=np.interp(base+R*rise,high[top],far[top])/cos
        out[low,j]=R
    return out
def chest_cloth(b,walls):
    """Полотно на грудях і спині лягає на кірасу, над плечима сходиться в широкі лямки."""
    t=torso_of(b); a=np.searchsorted(t.ys,1.040); wall=Surface(*walls); o,d=t.o[a:],t.d[a:]; hit=.55-cast(wall.ray,(o+d*.55).reshape(-1,3),-d.reshape(-1,3)).reshape(d.shape[:2]); r=np.where(np.isfinite(hit)&(hit<.33),hit,t.r[a:]+.02); r=np.maximum(r,t.r[a:]+.012)
    r=np.maximum(gaussian_filter(maximum_filter(r,(7,7),mode=("nearest","wrap")),(3.0,3.4),mode=("nearest","wrap")),gaussian_filter(maximum_filter(r,(5,3),mode=("nearest","wrap")),(1.5,.8),mode=("nearest","wrap"))); hung=gaussian_filter(bridge_hollows(t,a,r),(4,2),mode=("nearest","wrap")); r=r+(np.maximum(hung,r-.0015)-r)*ease(.0,-.45,np.cos(t.th)); fold=creases(np.random.default_rng(67),22,.0085,.100,.16)((1.38-o[...,1])/.34,t.th[None])
    c=grid(o+d*(r+.0070+fold)[...,None],np.stack(np.broadcast_arrays(t.th[None]*.152,t.len[a:,None]),-1),True,flip=True,k=LINEN); face(b,c); x,y,z=c.v.T; ax=np.abs(x)
    neck=np.where(z>.0,np.interp(ax,[0,.05,.085,.115],[1.418,1.436,1.478,1.545]),np.interp(ax,[0,.06,.09,.115],[1.462,1.470,1.500,1.545]))-y; side=np.interp(y,[1.03,1.12,1.28,1.40,1.47,1.54],[.112,.112,.122,.132,.142,.140])-ax
    c=trim(c,np.minimum(neck,side)); return split(c)
def panels(b,walls):
    """Полотнища від пояса до середини гомілки, внизу розкльошені, з рівним низом."""
    rng=np.random.default_rng(61); sh=skirt_shell(b,walls,WAIST+.012,.235,cols=360,flare=.205); soft=pleats(rng,11,.0125,.22,.10); out=[]
    for mid,long in ((0,.94),(np.pi,.985)):
        half=lambda T:.60-.06*T
        out.append(sh.make(.0095,LINEN,lambda T,A:soft(T,A)*ease(0,.22,half(T)-np.abs(turn_gap(A,mid)))+.004*T,lambda T,A:np.minimum((half(T)-np.abs(turn_gap(A,mid)))*.6,long-T),fine=0))
    return out
def sign(cloth,center,size):
    """Знак ордену: золоте сонце з шістнадцятьма променями, на ньому меч вістрям донизу. Суцільна пляма читається й здалеку."""
    place=lambda c:((c.v-center)/size)[:,:2].T; x,y=place(cloth); near=split(compact(cloth,(np.hypot(x,y)<1.5)[cloth.f].all(1)&(cloth.v[cloth.f][:,:,2]>.03).all(1)),2); x,y=place(near); r,a=np.hypot(x,y),np.arctan2(x,y)
    box=lambda cy,w,h:np.minimum(w-np.abs(x),h-np.abs(y-cy)); beam=np.abs(((a/TAU*16+.5)%1)*2-1); long=np.where(np.round(a/TAU*16)%2==0,1.,.72); sun=(.62+.38*long*(1-beam)-r)*.6
    blade=np.minimum.reduce([.100-np.abs(x),.36-y,(y+1.12)*.5-np.abs(x)]); sword=np.maximum.reduce([blade,box(.375,.36,.070),box(.56,.060,.17),.115-np.hypot(x,y-.78)])
    def sew(field,lift,k): c=trim(near,field*size); return Cloth(c.v+c.normals()*lift,c.uv,c.f,np.full(len(c.f),k),kept=True,flat=True)
    return [sew(sun,.0038,BRASS),sew(sword,.0064,VELVET)]
def edge_cloth(c,width):
    loops=list_edges(c); loops=[e for e in loops if len(e)>len(max(loops,key=len))/3]; s=Surface(c)
    return hem_band(line_cloth(c,LINEN,.0030,LINEN),loops,width,BRAID,.0022)+[cord(s,soften(spread(e,.004,True)[0][:-1],1.2,True),.0024,closed=True,twisted=True) for e in loops]
def order_belt(b,near):
    """Пояс натягнуто рівним обручем поверх усього, що є на талії, тож край пластин його не рве."""
    mid=np.array([0,1.052,.032]); P=np.concatenate([c.v for c in near]); P=P[(np.abs(P[:,1]-1.050)<.022)&(np.abs(P[:,0])<.24)]; a=np.linspace(0,TAU,260,endpoint=False); o=np.stack([np.sin(a),0*a,np.cos(a)],1); r=gaussian_filter(convex(P,mid,np.array([0,0,1.]),np.array([1.,0,0]),a),5,mode="wrap")+.0060
    ys=np.linspace(-.05,.05,11); hoop=grid(mid+(o*r[:,None])[None]+np.array([0,1.,0])*ys[:,None,None],np.stack(np.broadcast_arrays(a[None]*.15,ys[:,None]),-1),True,flip=True,k=LEATHER); face(b,hoop); loop=mid+o*r[:,None]; w=ribbon(Surface(hoop),loop,.052,.0060,LEATHER,closed=True,cols=17); w.facts["kept"]=True; s=Surface(w); q,n=s.land(loop[:1]); out=[w]+[cord(s,loop+[0,g,0],.0019,BRASS,True) for g in (.0225,-.0225)]
    out+=[lathe([[.034,-.004],[.035,.002],[.031,.007],[.026,.0045],[.020,.0060],[.012,.0125],[1e-6,.0145]],q[0],[0,0,1.],40,BRASS)]
    for share in (.09,.16,.23,.77,.84,.91): p,m=s.land(loop[int(share*260)][None]); out.append(lathe([[.0105,-.002],[.0110,.002],[.0070,.0050],[1e-6,.0060]],p[0],unit(m[0]),16,BRASS))
    return out
def faces_in(c): return ((c.v-[0,0,.03])*[1,0,1]*c.normals()).sum()<0
def cut_under(c,cover,reach,margin):
    """Виворіт пластини дивиться досередини: без перевертання cut_hidden виштовхує його крізь полотно."""
    turn=lambda x:Cloth(x.v,x.uv,x.f[:,::-1],x.k) if inner else x; inner=faces_in(c); return turn(cut_hidden(turn(c),cover,reach=reach,margin=margin))
def hide_plate(c,cover):
    """Під накидкою пластини нема. Виворіт прибрано зовсім: за ним кольчуга, а спрощений окремо він пробивав лице плямами; лишається тільки в стійки коміра."""
    return compact(c,np.zeros(len(c.f),bool)) if faces_in(c) and c.v[:,1].min()<1.42 else cut_under(c,cover,.045,.030)
def hide_behind(c,flaps):
    """Поділ у складках дивиться вбік, і промінь за нормаллю минає полотнище; тут міряємо від осі тіла назовні."""
    way=unit((c.v-[0,0,.03])*[1,0,1]+1e-9); hidden=cast(flaps.ray,c.v-way*.03,way)<.13; seen=~hidden; deep=cKDTree(c.v[seen]).query(c.v)[0] if seen.any() else np.full(len(c.v),np.inf); return compact(c,(deep<.030)[c.f].any(1))
def widen_skirt(c):
    """Поділ лицаря стоїть над стегновими пластинами впритул, у вузьких місцях вони пробивали сукно."""
    x,y,z=c.v.T
    if y.min()>.90 or x.min()>-.12 or x.max()<.12: return c
    way=unit(np.stack([x,0*y,z-.03],1)); return Cloth(c.v+way*(.014*ease(.93,.80,y))[:,None],c.uv,c.f,c.k,**c.facts)
def make_cuirass(b):
    base=wear_plate(b); base.pieces=[(widen_skirt(c),h) for c,h in base.pieces]; steel=[(c,h) for c,h in base.pieces]; body=[c for c in list_plates(base) if c.v[:,1].min()>.95 and np.abs(c.v[:,0]).max()<.26]; low=[c for c in list_plates(base) if c.v[:,1].mean()<1.08]
    top=chest_cloth(b,body); hung=panels(b,merge_list(low)+[trunk(b)]); center=Surface(top).drop(np.array([[0,1.272,.5]]*2),[0,0,-1.])[0]; badge=sign(top,center,.098); belt=order_belt(b,[top,*hung,*list_plates(base)]); cover=Surface(top,*hung)
    waist=Surface(belt[0]); under_belt=lambda c:len(c.f)>200 and c.v[:,1].min()<1.05<c.v[:,1].max() and c.k[0]==STEEL
    kept_=[(hide_plate(c,cover) if len(c.f)>200 and c.v[:,1].min()>.95 else c,h) for c,h in steel]; kept_=[(cut_under(c,waist,.040,.012) if len(c.f) and under_belt(c) else c,h) for c,h in kept_]; flaps=Surface(*hung); kept_=[(hide_behind(c,flaps) if len(c.f) and c.v[:,1].max()<1.02 else cut_under(c,flaps,.060,.030) if len(c.f) and c.v[:,1].min()<.95 else c,h) for c,h in kept_]; kept_=[(c,h) for c,h in kept_ if len(c.f)]
    spine=["loose","spine_01","spine_02","spine_03"]
    return Part("torso",kept_+hold(edge_cloth(top,.024)+badge,spine)+hold([c for q in hung for c in edge_cloth(q,.034)],"skirt")+hold(belt,"belt"),base.hides,[219000,14000,5380,1480],more={"tuck":.71,"closed":.600})
PARTS={"paladin-cuirass":make_cuirass}
