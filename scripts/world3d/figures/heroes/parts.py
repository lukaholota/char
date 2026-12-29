"""Оздоблення: стрічки по тканині, шнури, точені деталі, підкладка."""
from tailor import *
VELVET,JACQUARD,BRAID,LINEN,WOOL,CLOAK,SATIN,LEATHER,DARK,BRASS,STEEL,SPRUCE,RIB,GUT,GEM,SOLE=range(16)
def spread(line,step,closed=False):
    line=np.asarray(line,float)
    if closed and np.linalg.norm(line[0]-line[-1])>1e-7: line=np.concatenate([line,line[:1]])
    d=np.concatenate([[0],np.linalg.norm(np.diff(line,axis=0),axis=1).cumsum()]); n=max(3,int(round(d[-1]/step))+1); t=np.linspace(0,d[-1],n); return np.stack([np.interp(t,d,line[:,k]) for k in range(line.shape[1])],1),t
def soften(line,sigma,closed=False): return np.stack([gaussian_filter(line[:,k],sigma,mode="wrap" if closed else "nearest") for k in range(line.shape[1])],1)
def curve(marks,step=.004,round_=.02):
    """Плавна лінія через опорні точки; кінці на місці."""
    p,_=spread(marks,step/2); s=round_/(step/2); q=soften(np.concatenate([2*p[0]-p[1:][::-1],p,2*p[-1]-p[:-1][::-1]]),s); q=q[len(p)-1:2*len(p)-1]; return spread(q,step)[0]
def frames(path,up=None,closed=False):
    way=unit(np.roll(path,-1,0)-np.roll(path,1,0)) if closed else unit(np.gradient(path,axis=0))
    if up is not None: u=np.broadcast_to(up,path.shape); u=unit(u-way*(u*way).sum(1,keepdims=True)); return way,u,np.cross(way,u)
    u=np.eye(3)[np.argmin(np.abs(way[0]))]; out=[]
    for w in way: u=unit(u-w*(u@w)); out.append(u)
    out=np.array(out)
    if closed:
        a=out[0]-way[-1]*(out[0]@way[-1]); a=unit(a); b=out[-1]; turn=np.arctan2(np.cross(b,a)@way[-1],a@b); t=np.linspace(0,1,len(path))[:,None]*turn; out=out*np.cos(t)+np.cross(way,out)*np.sin(t)
    return way,out,np.cross(way,out)
def sweep(path,r,sides=10,closed=False,k=BRASS,up=None,section=None,twist=0,round_ends=True,scale=None):
    """Переріз уздовж лінії. section — точки (x убік, y угору) в одиницях r."""
    path=np.asarray(path,float); r=np.broadcast_to(np.asarray(r,float),(len(path),)).copy(); way,u,b=frames(path,up,closed)
    if round_ends and not closed:
        a=np.array([.0,.45,.8]); m=len(a); path=np.concatenate([path[0]-way[0]*r[0]*(1-a)[:,None],path,path[-1]+way[-1]*r[-1]*(1-a[::-1])[:,None]]); e=np.sqrt(np.maximum(1-(1-a)**2,1e-4)); r=np.concatenate([r[0]*e,r,r[-1]*e[::-1]]); u=np.concatenate([u[:1]]*m+[u]+[u[-1:]]*m); b=np.concatenate([b[:1]]*m+[b]+[b[-1:]]*m)
    if section is None: t=np.linspace(0,2*np.pi,sides,endpoint=False); section=np.stack([np.cos(t),np.sin(t)],1)
    section=np.asarray(section,float); d=np.concatenate([[0],np.linalg.norm(np.diff(path,axis=0),axis=1).cumsum()]); a=twist*d; X=section[:,0]*np.cos(a)[:,None]-section[:,1]*np.sin(a)[:,None]; Y=section[:,0]*np.sin(a)[:,None]+section[:,1]*np.cos(a)[:,None]
    p=path[:,None]+r[:,None,None]*(b[:,None]*X[...,None]+u[:,None]*Y[...,None]); g=np.linspace(0,1,len(section),endpoint=False)*np.linalg.norm(np.diff(np.concatenate([section,section[:1]]),axis=0),axis=1).sum()*float(np.median(r)); uv=np.stack(np.broadcast_arrays(d[:,None],g[None]),-1)
    if closed: p=np.concatenate([p,p[:1]]); uv=np.concatenate([uv,uv[-1:]+[np.linalg.norm(path[0]-path[-1]),0]])
    return grid(p,uv,True,k,flip=True)
def rope(path,r,k=GUT,closed=False,strands=3,pitch=5.,sides=18):
    t=np.linspace(0,2*np.pi,sides,endpoint=False); s=1-.24*(1-np.abs(np.cos(t*strands/2)))**1.0; return sweep(path,r,closed=closed,k=k,section=np.stack([np.cos(t)*s,np.sin(t)*s],1),twist=2*np.pi/(pitch*2*(np.mean(r))))
def lathe(profile,origin,axis,n=24,k=BRASS,lobes=0,depth=0.):
    profile=np.asarray(profile,float); z=unit(np.asarray(axis,float)); x=unit(np.cross(z,np.eye(3)[np.argmin(np.abs(z))])); y=np.cross(z,x); a=np.linspace(0,2*np.pi,n,endpoint=False); w=1-depth*(.5-.5*np.cos(lobes*a)) if lobes else np.ones(n)
    p=np.asarray(origin,float)+profile[:,None,1:2]*z+profile[:,None,:1]*w[None,:,None]*(np.cos(a)[:,None]*x+np.sin(a)[:,None]*y)[None]; d=np.concatenate([[0],np.linalg.norm(np.diff(profile,axis=0),axis=1).cumsum()]); uv=np.stack(np.broadcast_arrays(a[None]*.008,d[:,None]),-1); return grid(p,uv,True,k,flip=False)
def dome(r,h,lip=.0): 
    a=np.linspace(0,np.pi/2,7); return np.concatenate([np.array([[r+lip,-.001],[r+lip,lip*.7]]) if lip else np.array([[r,-.0015]]),np.stack([r*np.cos(a),lip*.7+h*np.sin(a)],1)*[1,1]+[1e-6,0]])
def merge(*all_):
    flat=[]
    for c in all_: flat+=merge_list(c)
    V,U,F,K=[],[],[],[]; n=0
    for c in flat: V.append(c.v);U.append(c.uv);F.append(c.f+n);K.append(c.k);n+=len(c.v)
    return Cloth(np.concatenate(V),np.concatenate(U),np.concatenate(F),np.concatenate(K))
def merge_list(c): return [c] if isinstance(c,Cloth) else [x for y in c for x in merge_list(y)]
class Surface:
    def __init__(s,*clothes):
        c=merge(*clothes); s.v,s.f,s.n=c.v,c.f,find_normals(c.v,c.f); s.ray=RayMeshIntersector(trimesh.Trimesh(s.v,s.f,process=False)); s.tree=cKDTree(s.v)
    def near(s,p,k=5): d,i=s.tree.query(p,k=k); w=1/(d+1e-5)**2; w/=w.sum(-1,keepdims=True); return unit((s.n[i]*w[...,None]).sum(-2)),(s.v[i]*w[...,None]).sum(-2)
    def land(s,p,n=None,reach=.03):
        """Точка поверхні вздовж нормалі, інакше — площина сусідів."""
        p=np.asarray(p,float); m,q=s.near(p); n=m if n is None else np.broadcast_to(n,p.shape); d=cast(s.ray,p+n*reach,-n); far=np.isnan(d)|(d>2*reach); flat=((q-p)*n).sum(-1); return p+n*np.where(far,flat,reach-np.where(far,0,d))[:,None],m
    def drop(s,p,way):
        """Перша точка поверхні за напрямком здалеку."""
        p=np.asarray(p,float); way=np.broadcast_to(np.asarray(way,float),p.shape); d=cast(s.ray,p,way); ok=~np.isnan(d); d=np.interp(np.arange(len(p)),np.flatnonzero(ok),d[ok]); return p+way*d[:,None]
def ribbon(surface,line,width,lift=.0022,k=BRAID,side=0,closed=False,step=.003,cols=9,under=.0015,flip=1,smooth=1.2,shape=.45,gap=0.):
    """Стрічка вздовж лінії: side 0 — обабіч, 1/−1 — лише по один бік. uv: (метри вздовж, 0…1 впоперек)."""
    p,t=spread(line,step,closed)
    if closed: p,t=p[:-1],t[:-1]
    p=soften(p,smooth,closed) if smooth else p; p,n=surface.land(p); n=unit(soften(n,2,closed)); way=unit(np.roll(p,-1,0)-np.roll(p,1,0)) if closed else unit(np.gradient(p,axis=0)); b=unit(np.cross(n,way))*flip; x=np.linspace(-.5,.5,cols)+side*.5; w=np.broadcast_to(np.asarray(width,float),(len(p),)) if np.ndim(width)<1 else np.interp(np.linspace(0,1,len(p)),np.linspace(0,1,len(width)),width)
    q=p[None]+b[None]*(x[:,None]*w[None])[...,None]; s=q.shape; q,m=surface.land(q.reshape(-1,3),np.broadcast_to(n[None],s).reshape(-1,3)); q=q.reshape(s); h=((q-p[None])*n[None]).sum(-1); h=gaussian_filter(h,(.8,2),mode=("nearest","wrap" if closed else "nearest")); q=p[None]+b[None]*(x[:,None]*w[None])[...,None]+n[None]*h[...,None]
    e=np.abs(np.linspace(-1,1,cols)); rise=(1-e**(2/shape*1.3))*(lift+under)-under; rise=np.where(e>.999,-under,rise); q=q+n[None]*(rise[:,None]+gap)[...,None]; q=q.transpose(1,0,2); uv=np.stack(np.broadcast_arrays(t[:,None],np.linspace(0,1,cols)[None]),-1)
    if closed: q=np.concatenate([q,q[:1]]); L=t[-1]+np.linalg.norm(p[0]-p[-1]); uv=np.concatenate([uv,uv[:1]*[0,1]+[L,0]])
    c=grid(q,uv,k=k); 
    if (c.normals()*np.repeat(np.concatenate([n,n[:1]]) if closed else n,cols,0)).sum()<0: c.f=c.f[:,::-1]
    return c
def cord(surface,line,r,k=None,closed=False,step=.003,sink=.25,twisted=False,smooth=1.,**more):
    p,_=spread(line,step,closed)
    if closed: p=p[:-1]
    if smooth: p=soften(p,smooth,closed)
    if k is None: k=BRAID if twisted else BRASS
    p,n=surface.land(p); p=p+n*r*(1-sink)*1.; return (rope if twisted else sweep)(p,r,closed=closed,k=k,**more)
def stitches(surface,line,step=.007,long=.0042,r=.00055,k=GUT,closed=False):
    p,t=spread(line,.0008,closed); p,n=surface.land(p); out=[]; m=max(3,int(long/.0008))
    for a in range(0,len(p)-m,int(step/.0008)): q=p[a:a+m:max(1,m//4)]; e=np.linspace(-1,1,len(q)); out.append(sweep(q+n[a:a+m:max(1,m//4)]*(r*.9*(1-e**2)+.0001)[:,None],r,5,k=k,round_ends=False))
    return out
def line_cloth(c,k,gap=.0028,edge=None):
    """Друга сторона тканини з товщиною й заокругленим краєм."""
    n=c.normals(); inner=Cloth(c.v-n*gap,c.uv,c.f[:,::-1],k); rims=[]
    for loop in borders(c.f):
        closed=loop[0]==loop[-1]; q=loop[:-1] if closed else loop; 
        if len(q)<4: continue
        p,m=c.v[q],n[q]; way=np.roll(p,-1,0)-np.roll(p,1,0) if closed else np.gradient(p,axis=0); o=unit(np.cross(unit(way),m)); a=np.linspace(0,np.pi,6); ring=p[None]-m[None]*(gap/2*(1-np.cos(a)))[:,None,None]+o[None]*(gap*.62*np.sin(a))[:,None,None]; L=np.concatenate([[0],np.linalg.norm(np.diff(p,axis=0),axis=1).cumsum()]); uv=np.stack(np.broadcast_arrays(L[None],a[:,None]*gap/2),-1); rims.append(grid(ring,uv,closed,c.k[0] if edge is None else edge,flip=False))
    return [c,inner]+rims
def line_border(c,k,gap=.0028,edge=None,wide=.030):
    """Підкладка лише смугою вздовж краю: глибше її не видно, а у тісній складці вона пробивала б лице."""
    far=cKDTree(np.concatenate([c.v[l] for l in borders(c.f)])).query(c.v)[0]; outer,lining,*rims=line_cloth(c,k,gap,edge); return [outer,compact(lining,far[lining.f].min(1)<wide)]+rims
def edge_of(c,at=0): loop=borders(c.f)[at]; return c.v[loop[:-1] if loop[0]==loop[-1] else loop]
def bend_noise(rng,shape,sigma): x=gaussian_filter(rng.normal(0,1,shape),sigma,mode="nearest"); return x/x.std()
LEG_FOLDS=((.865,.0040,.0100,.040,-.6,1.3),(.835,.0044,.0095,.050,-.7,1.3),(.800,.0036,.0095,.046,-.8,1.1),(.765,.0026,.0100,.034,-1.0,1.0),(.860,.0032,.0110,.018,3.0,1.2),(.822,.0030,.0110,-.016,2.8,1.3),
    (.700,.0018,.0120,-.030,.9,1.0),(.655,.0022,.0100,.016,3.0,1.3),(.628,.0030,.0085,-.014,-2.6,1.4),(.603,.0036,.0080,.013,2.6,1.6),(.578,.0040,.0075,-.012,.7,1.8),(.556,.0044,.0070,.012,-1.0,1.9),(.535,.0040,.0065,-.010,2.4,1.9))
def crease_leg(c):
    """Складки штанів: віялом від паху й гармошкою під коліном над халявою."""
    v=c.v; side=np.sign(v[:,0].mean()); x,y,z=v[:,0]*side,v[:,1],v[:,2]; low=y<.88; at=np.linspace(.45,.88,44); row=[low&(np.abs(y-q)<.012) for q in at]
    mid=lambda value:np.interp(y,at,gaussian_filter([(value[r].min()+value[r].max())/2 for r in row],2,mode="nearest")); a=np.arctan2(x-mid(x),z-mid(z)); h=np.zeros(len(v))
    for y0,high,wide,tilt,a0,span in LEG_FOLDS:
        q=(y-y0-tilt*np.sin(a-a0))/wide; h+=high*np.exp(-(np.abs((a-a0+np.pi)%(2*np.pi)-np.pi)/span)**4)*(np.exp(-q*q)-.45*np.exp(-((q-1.6)/.8)**2))
    h+=.0009*np.sin(a*5+y*31+2*np.sin(y*17))*ease(.60,.72,y); fade=ease(.955,.89,y)*ease(.46,.50,y); c.v=v+c.normals()*(h*fade)[:,None]; return c
