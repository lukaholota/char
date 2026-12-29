"""Спільне для чародія, чорнокнижника й друїда: оплічя, шари листя чи пір'я, порвані поли, ікла й черепи."""
from armour import *

def creases(rng,count,deep,wide,lean=.6):
    """Складки за натягом: вузький гребінь, похила долина, кожна своєї довжини й нахилу. T — уздовж складки 0..1, A — довкола."""
    at=(np.arange(count)+rng.normal(0,.28,count))/count*TAU; sets=list(zip(at,rng.normal(0,lean,count),deep*rng.uniform(.45,1,count),wide*rng.uniform(.7,1.4,count),rng.uniform(-.1,.35,count),rng.uniform(.70,1.1,count)))
    def height(T,A):
        h=0
        for mid,slope,tall,half,start,end in sets: d=np.abs(turn_gap(A,mid+slope*(T-.5)))/(half*(.7+.7*np.clip(T,0,1))); h=h+tall*(np.exp(-d**1.4)-.25*np.exp(-(d/2.4)**2))*ease(start-.15,start+.15,T)*ease(end+.15,end-.15,T)
        return h
    return height
def arm_folds(rng,deep,elbow):
    """Рукав: довгі складки від плеча до ліктя, дрібні поперечні в самому згині, вільні нижче."""
    high,low=creases(rng,6,deep,.20,.9),creases(rng,5,deep*.8,.22,.5); a,b_=rng.random(2)*TAU
    return lambda T,A:high((T-.12)/(elbow-.12),A)+low((T-elbow)/(1-elbow),A)+deep*.75*(.5+.5*np.sin((T-elbow)*62+2.5*np.sin(A+a)))**1.5*np.exp(-((T-elbow)/.085)**2)*(.6+.4*np.cos(A+b_))
def press_folds(c,folds,sag=.0030):
    """Складки вздовж ліній (точки, глибина, ширина): крутий бік, похилий бік і неглибока долина поруч. Лінія починається різко й гасне."""
    n=c.normals(); face_=Surface(c); up,down=np.zeros(len(c.v)),np.zeros(len(c.v))
    for line,deep,wide in folds:
        p=soften(face_.near(spread(curve(line,.004,.02),.003)[0])[1],3); way=unit(np.gradient(p,axis=0)); far,i=cKDTree(p).query(c.v,distance_upper_bound=wide*4); hit=np.flatnonzero(np.isfinite(far)); i=i[hit]; off=c.v[hit]-p[i]; off-=n[hit]*(off*n[hit]).sum(1)[:,None]; far=np.linalg.norm(off,axis=1); x=np.einsum("ij,ij->i",np.cross(way[i],off),n[hit]); t=i/(len(p)-1); s=np.sign(x)*far/(wide*(.75+.5*t)); tall=deep*ease(-.04,.14,t)*ease(1.04,.45,t)
        up[hit]=np.maximum(up[hit],tall*np.exp(-np.abs(s)**1.5*np.where(s>0,2.2,.85))); down[hit]=np.minimum(down[hit],-.55*tall*np.exp(-((s-1.5)/.7)**2))
    lift=Cloth(np.repeat(np.maximum(up+down*(1-np.clip(up/.003,0,1)),-sag)[:,None],3,1),c.uv,c.f); relax(lift,2,.5); c.v=c.v+n*lift.v; return c
def wrap_points(c,center=(0,.03)):
    """Точка полотна за кутом довкола тулуба й висотою."""
    s=Surface(c)
    def at(pairs): a,y=np.asarray(pairs,float).T; o=np.stack([np.sin(a),0*a,np.cos(a)],1); q=np.stack([0*a+center[0],y,0*a+center[1]],1); return (lambda p:p[np.isfinite(p[:,0])])(q+o*(.4-cast(s.ray,q+o*.4,-o))[:,None])
    return at
def arm_points(sh):
    """Точка рукава за часткою довжини й напрямом: 0 — перед (згин ліктя), чверть оберту — верх."""
    def at(pairs):
        out=[]
        for t,a in pairs: i=int(np.clip(t,0,1)*(len(sh.C)-1)); j=(sh.o[i]@np.array([0,np.sin(a),np.cos(a)])).argmax(); out.append(sh.C[i]+sh.o[i,j]*sh.R[i,j])
        return np.array(out)
    return at
def shirt_folds(at,rng,belt,count=14,deep=.0125):
    """Сорочка під поясом: віяло від пояса вгору, натяг від пахов, провис між лопатками."""
    jitter=lambda line:np.asarray(line)+rng.normal(0,1,(len(line),2))*[.035,.006]; folds=[]
    for i in range(count): a=(i+rng.normal(0,.22))/count*TAU; long=rng.uniform(.08,.27); lean=rng.normal(0,.16); folds.append((at([(a,belt),(a+lean*.4,belt+long*.45),(a+lean,belt+long)]),deep*rng.uniform(.8,1.4),rng.uniform(.013,.021)))
    for g in (1,-1):
        for line,share in (([(1.22,1.385),(.85,1.350),(.45,1.335)],.9),([(1.30,1.345),(1.02,1.270),(.72,1.190)],1),([(1.50,1.330),(1.42,1.240),(1.30,1.150)],.8),([(1.95,1.395),(2.35,1.365),(2.78,1.350)],.9),([(1.90,1.350),(2.20,1.270),(2.55,1.180)],1)): folds.append((at(jitter(line)*[g,1]),deep*share,.018))
    for line,share in (([(2.62,1.435),(3.10,1.392),(3.66,1.430)],.7),([(2.72,1.385),(3.22,1.335),(3.60,1.372)],.8),([(3.02,1.350),(3.00,1.270),(2.92,1.190)],.8),([(3.34,1.330),(3.40,1.250),(3.44,1.170)],.9)): folds.append((at(jitter(line)),deep*share,.018))
    return folds
def fill_hollows(c,times,hold):
    """Згладжує полотно лише назовні: увігнуте місце заповнюється, а опукле не сідає на те, що під ним."""
    was,n=c.v.copy(),c.normals(); relax(c,times,.5,hold); c.v=c.v+n*np.clip(((was-c.v)*n).sum(1),0,None)[:,None]; return c
def find_pinches(c,least=.5):
    """Вершини, де сусідні трикутники зламані гостріше за 60°."""
    n=np.cross(c.v[c.f[:,1]]-c.v[c.f[:,0]],c.v[c.f[:,2]]-c.v[c.f[:,0]]); n=unit(n); e=np.sort(np.concatenate([c.f[:,[0,1]],c.f[:,[1,2]],c.f[:,[2,0]]]),1); own=np.tile(np.arange(len(c.f)),3); o=np.lexsort((e[:,1],e[:,0])); e,own=e[o],own[o]; same=np.flatnonzero((e[1:]==e[:-1]).all(1)); bad=same[(n[own[same]]*n[own[same+1]]).sum(1)<least]; return np.unique(e[bad])
def smooth_pinches(c,times=60):
    """Розправляє лише місця, де складка зімкнулася в щілину."""
    for _ in range(3):
        bad=find_pinches(c)
        if not len(bad): break
        relax(c,times,.5,ease(.014,.034,cKDTree(c.v[bad]).query(c.v)[0]))
    return c
def sleeve_folds(at,rng,elbow,deep=.0115):
    """Рукав: у згині ліктя складки сходяться спереду й розбігаються навколо, від плеча тягнуться дві довгі."""
    q=np.pi/2; lines=[([(elbow-.02,.1),(elbow-.09,q),(elbow-.17,2*q)],1),([(elbow+.01,.2),(elbow+.02,q),(elbow-.03,1.9*q)],.8),([(elbow+.03,.1),(elbow+.12,q),(elbow+.20,1.8*q)],.9),([(elbow-.03,-.1),(elbow-.11,-q),(elbow-.18,-1.9*q)],1),([(elbow+.02,-.1),(elbow+.09,-q),(elbow+.15,-1.8*q)],.9),([(.30,1.1*q),(.42,.6*q),(.58,.25*q)],.8),([(.30,1.5*q),(.45,1.8*q),(.62,2.2*q)],.8),([(.30,-.5*q),(.42,-.8*q),(.56,-1.2*q)],.7)]
    return [(at(np.asarray(l)+rng.normal(0,1,(3,2))*[.010,.12]),deep*s,.0145) for l,s in lines]
def knot_sash(belt,under,at,half,ends,k):
    """Перехват поперек кушака й кінці з-під нього: під вузлом вони втоплені, тож сітки не лежать в одній площині."""
    line=belt.drop(np.array([[at[0]+.006*np.sin(t*3),at[1]+t*half,.4] for t in np.linspace(1,-1,40)]),[0,0,-1.]); tie=ribbon(belt,line,[.040,.047,.050,.047,.040],.0110,k,cols=33,gap=.002,shape=.5,smooth=3); tie.v=tie.v+tie.normals()*(.0030*ridge(tie.uv[:,1]*11+.6*np.sin(tie.uv[:,0]*40),.8)*np.sin(np.pi*tie.uv[:,1]))[:,None]; tie.uv=tie.uv*[1,.047]; out=[]; s=Surface(*under)
    for dx,long,wide in ends:
        line=s.drop(curve(np.array([[at[0]+dx*.3,at[1]-.004,.4],[at[0]+dx,at[1]-.06,.4],[at[0]+dx*1.8,at[1]-long*.6,.4],[at[0]+dx*2.4,at[1]-long,.4]]),.004,.02),[0,0,-1.]); line[:,2]=np.maximum.accumulate(line[:,2])+.005
        r=ribbon(s,line,[wide*.5,wide*.95,wide*1.12],.0080,k,cols=25,gap=.013,shape=.3,smooth=3); r.v=r.v+r.normals()*(.0034*ridge(r.uv[:,1]*8+.3,.8)*np.sin(np.pi*r.uv[:,1]))[:,None]; r.v[:,2]-=.022*ease(-half*.95,-half*.68,r.v[:,1]-at[1]); r.uv=np.stack([r.uv[:,0],r.uv[:,1]*wide],1); out+=line_cloth(r,k,.0018); s=Surface(r,*under)
    return split(tie),out
def tuck_sleeve(T): return -.0065*ease(.26,.12,T)-.017*ease(.12,-.03,T)
def mixed_leaves(u,p,to,long,wide,kinds,share,outline,rng,lift=.3,curl=.3,**more):
    """Листки кількох відтінків упереміш; на схилі плеча лежать нижче, щоб не стирчати вбік."""
    pick=rng.choice(len(kinds),len(p),p=share); size=rng.choice([.62,.95,1.28],len(p),p=[.34,.40,.26]); long,wide,lift=long*size,wide*size**.85,lift*(1-.65*ease(.12,.19,np.abs(p[:,0]))); return [leaves(u,p[pick==i],to[pick==i],long[pick==i],wide[pick==i],k,rng,outline,lift=lift[pick==i],curl=curl,**more) for i,k in enumerate(kinds) if (pick==i).any()]
def fall(p,out=1.4): x=np.abs(p[:,0]); return unit(np.stack([p[:,0]*out,-.50-1.9*(1.46-p[:,1]).clip(0)-.9*ease(.12,.20,x),p[:,2]*1.2],1))
def shoulder_yoke(b,k,over=None,room=.020,low=1.335,gap=.022,back=1.540,reach=1.78):
    """Коротка підкладка на плечах; field(v) — запас до її краю."""
    under=over or [chest(b,.0120,LEATHER,opening([1.5]*5,1.53),gap=.014,fine=0)]; s=Surface(Cloth(np.concatenate([b.v,b.hv]),np.zeros((len(b.v)+len(b.hv),2)),np.concatenate([b.f,b.hf+len(b.v)])),*under); sh=dome_shell(s,[0,1.34,.005],[0,1,0],[0,0,1.],reach,rows=110,cols=300,far_=.52,smooth_=(4,6))
    def field(v):
        x,y,z=v.T; ang=np.arctan2(x,z); ax=np.abs(x); neck=np.where(z>.0,np.interp(ax,[0,.05,.085,.115],[1.440,1.462,1.505,1.555]),back); front=np.where(z>.03,ax-(gap+.55*(1.455-y).clip(0)),1)
        return np.minimum.reduce([neck-y,front,y-(low-.085*np.cos(ang).clip(-1,0)**2),.330-np.linalg.norm(v-RING,axis=1)])
    c=sh.make(room,k,None,None,fine=0); return sh,split(trim(c,field(c.v))),field
def place_rows(sh,field,rows,room,rng,inside=.004):
    """Точки кільцями, як черепиця: rows — [(частка від шиї донизу, скільки)]."""
    T=np.concatenate([np.full(n,t)+rng.normal(0,.010,n) for t,n in rows]); A=np.concatenate([(np.arange(n)+.5*(i%2)+rng.normal(0,.16,n))/n*TAU for i,(_,n) in enumerate(rows)])
    i=np.clip(np.searchsorted(sh.t,T),0,len(sh.t)-1); j=np.round((A%TAU)/TAU*len(sh.ang)).astype(int)%len(sh.ang); p=sh.C[i]+sh.o[i,j]*(sh.R[i,j]+room)[:,None]; keep=field(p)>inside; return p[keep],T[keep]
def leaves(surface,points,way,long,wide,k,rng,outline,lift=.30,curl=.35,rib=.30,rough=.16):
    """Листки, пір'я чи клапті: outline — пів ширини від черешка до кінчика; посередині згин."""
    p,n=surface.land(points); w=np.broadcast_to(np.asarray(way,float),p.shape); w=unit(w-n*(w*n).sum(1,keepdims=True)+rng.normal(0,rough,p.shape)); b_=np.cross(n,w); m=len(p); rows=len(outline); X=np.array([-1,-.5,0,.5,1.]); L=np.broadcast_to(np.asarray(long,float),(m,))*(.80+.40*rng.random(m)); W=np.broadcast_to(np.asarray(wide,float),(m,))*(.80+.40*rng.random(m)); t=np.linspace(0,1,rows)
    up,down,roll=lift*(.7+.6*rng.random(m)),curl*(.6+.8*rng.random(m)),rng.normal(0,.25,m); side=rng.normal(0,.10,m); path=p[:,None]+w[:,None]*(L[:,None]*t)[...,None]+b_[:,None]*(L[:,None]*side[:,None]*t**2)[...,None]+n[:,None]*(L[:,None]*(up[:,None]*t-down[:,None]*t**2)+.001)[...,None]
    half=W[:,None]*np.asarray(outline)[None]; lay=half[...,None]*X; q=path[:,:,None]+b_[:,None,None]*lay[...,None]+n[:,None,None]*(-half[...,None]*np.abs(X)**1.4*rib+lay*roll[:,None,None]*t[None,:,None])[...,None]
    a=np.arange(rows*5).reshape(rows,5); f=np.concatenate([np.stack([a[:-1,:-1],a[:-1,1:],a[1:,1:]],-1).reshape(-1,3),np.stack([a[:-1,:-1],a[1:,1:],a[1:,:-1]],-1).reshape(-1,3)]); q0=q[0].reshape(-1,3); f=f[[len(set(map(tuple,np.round(q0[x],7))))==3 for x in f]]
    uv=np.stack([lay,np.broadcast_to((L[:,None]*t)[...,None],lay.shape)],-1).reshape(m,-1,2)+rng.random((m,1,2)); c=Cloth(q.reshape(-1,3),uv.reshape(-1,2),(f[None]+(np.arange(m)*rows*5)[:,None,None]).reshape(-1,3),k)
    if (c.normals()*np.repeat(n,rows*5,0)).sum()<0: c.f=c.f[:,::-1]
    return c
OAK=np.array([.10,.10,.46,.62,.50,.88,1.,.72,.92,.66,.36,.0]); PLUME=np.array([.35,.74,.92,1.,1.,.94,.80,.52,.0]); FEATHER=np.array([.30,.72,.95,1.,.92,.74,.44,.0]); SHRED=np.array([.80,1.,.86,.92,.66,.52,.24,.0])
def torn(rng,count,short,long,start=.18,skip=lambda a:False):
    """Поли порвано на смуги з гострими кінцями; угорі вони ще одне полотно."""
    mid=(np.arange(count)+rng.normal(0,.12,count))/count*TAU; ends=rng.uniform(short,long,count); bend,shift=rng.normal(0,.10,count),rng.random(count)*TAU
    def field(T,A):
        best=np.full(np.broadcast(T,A).shape,-1.)
        for m,l,w,s in zip(mid,ends,bend,shift):
            if skip(m): continue
            half=TAU/count*(1.05-.62*ease(start,l,T))*np.sqrt(np.clip((l-T)/.22,0,1))+.018*np.sin(T*46+s)*ease(start,start+.3,T); best=np.maximum(best,np.minimum(half-np.abs(turn_gap(A,m+w*T**2)),(l-T)*2))
        return best*.4
    return field
def tusk(root,way,up,long,thick,bend=.35,k=GUT):
    """Ікло: товсте біля основи, загинається до up."""
    way=unit(np.asarray(way,float)); up=np.asarray(up,float); t=np.linspace(0,1,16)[:,None]; line=root-way*thick*.6+way*long*t+unit(up-way*(up@way))*long*bend*t**2; return [sweep(line,thick*(1-t[:,0]**1.5)+.0004,12,k=k),lathe(np.array([[1.10,-.2],[1.28,.1],[1.22,.5],[1.02,.7]])*thick,root,way,16,BRASS)]
def skull(center,face_,up,size):
    """Череп радіальною поверхнею: купол, вилиці, щелепа, очниці, ніс і щілини зубів."""
    z=unit(np.asarray(face_,float)); y=unit(np.asarray(up,float)-z*(np.asarray(up,float)@z)); x=np.cross(y,z); la=np.linspace(-np.pi/2+.02,np.pi/2-.02,64); lo=np.linspace(0,TAU,96,endpoint=False); d=np.stack([np.cos(la)[:,None]*np.sin(lo),np.broadcast_to(np.sin(la)[:,None],(64,96)),np.cos(la)[:,None]*np.cos(lo)],-1); ball=lambda p,c,r:np.linalg.norm((p-c)/r,axis=-1)-1
    def solid(p): box=np.abs(p-[0,-.55,.22])-[.34,.34,.34]; jaw=np.linalg.norm(np.maximum(box,0),axis=-1)+np.minimum(box.max(-1),0)-.10; top=ball(p,[0,.18,-.10],[.74,.70,.88])*.75; cheek=ball(np.abs(p)*[1,0,1]+p*[0,1,0],[.44,-.20,.44],[.24,.15,.26])*.2; k=.10; return -k*np.logaddexp(np.logaddexp(-jaw/k,-top/k),-cheek/k)
    def holes(p): q=np.abs(p)*[1,0,1]+p*[0,1,0]; return np.minimum(ball(q,[.30,-.06,.72],[.205,.19,.40])*.2,ball(p,[0,-.36,.74],[.095+.05*0,.15,.22])*.12)
    reach=np.linspace(.12,1.25,140); p=d[:,:,None]*reach[:,None]; f=solid(p); r=reach[len(reach)-1-np.argmax((f<0)[...,::-1],-1)]; dark=holes(d*r[...,None])<0; g=holes(p); inside=(f<0)&(g>0); r2=reach[len(reach)-1-np.argmax(inside[...,::-1],-1)]; r=np.where(dark,np.maximum(r2,r*.62),r); r=gaussian_filter(r,(.7,.7),mode=("nearest","wrap")); q=d*r[...,None]; teeth=(np.abs(q[...,1]+.62)<.13)&(q[...,2]>.35); r=r-.030*teeth*(np.abs(np.sin(q[...,0]*24))<.35)-.035*teeth*(np.abs(q[...,1]+.62)<.022); q=d*r[...,None]*size
    c=grid(center+q[...,:1]*x+q[...,1:2]*y+q[...,2:]*z,np.stack([d[...,0]*r*size,q[...,1]],-1),True,k=GUT); c=outward(c,center); inner=dark.reshape(-1)[c.f].all(1); c.k[inner]=DARK; return c
