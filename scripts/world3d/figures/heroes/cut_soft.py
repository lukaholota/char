"""М'які речі барда: сорочка, дублет, поли, штани."""
from tailor import *
WAIST=1.035
def tube(axis,radii,cols,start=np.array([0,0,1.])):
    """Кільця вздовж осі без скручування."""
    way=unit(np.gradient(axis,axis=0)); u=start; out=[]
    for a,w,r in zip(axis,way,radii):
        u=unit(u-w*(u@w)); b=np.cross(w,u); t=np.linspace(0,2*np.pi,cols,endpoint=False); out.append(a+(np.cos(t)[:,None]*u+np.sin(t)[:,None]*b)*np.reshape(r,(-1,1)))
    return np.array(out),way
def walk(marks,step):
    marks=np.array(marks,float); fine=np.linspace(0,1,400)
    for _ in range(1):
        d=np.concatenate([[0],np.linalg.norm(np.diff(marks,axis=0),axis=1).cumsum()]); p=np.stack([np.interp(fine*d[-1],d,marks[:,k]) for k in range(3)],1)
    p=np.stack([gaussian_filter(p[:,k],22,mode="nearest") for k in range(3)],1); d=np.concatenate([[0],np.linalg.norm(np.diff(p,axis=0),axis=1).cumsum()]); n=int(d[-1]/step)+1; t=np.linspace(0,d[-1],n); return np.stack([np.interp(t,d,p[:,k]) for k in range(3)],1),t
def sleeve(b,e,cols=116,rows=104):
    m=np.array([1 if e=="l" else -1,1,1]); A,E,W=[b.joint(n+"_l") for n in ("upperarm","lowerarm","hand")]; top=A+(E-A)*-.20+[-.010,.004,0]; end=E+(W-E)*.52
    axis,far=walk([top,E+[.004,-.004,-.004],end],.004); axis=np.stack([np.interp(np.linspace(0,far[-1],rows),far,axis[:,k]) for k in range(3)],1); t=np.linspace(0,1,rows); span=far[-1]
    ring,way=tube(axis,np.ones(rows),cols); ray=b.limb("l" and b.arm["l"],.3); o=np.repeat(axis,cols,0); d=(ring-axis[:,None]).reshape(-1,3); r=cast(ray,o,d).reshape(rows,cols); r=np.where(np.isnan(r)|(r>.11),.062,r); r=gaussian_filter(r,2,mode=("nearest","wrap"))
    puff=.030*ease(0,.16,t)*ease(1,.86,t)+.006; ring=axis[:,None]+(ring-axis[:,None])*(r+puff[:,None])[...,None]
    wide=np.interp(t,[0,.2,.6,.85,1],[.088,.100,.108,.108,.092]); long=span*1.17; a=np.linspace(0,2*np.pi,cols,endpoint=False); rest=np.stack([np.cos(a)[None]*wide[:,None],np.broadcast_to(-t[:,None]*long,(rows,cols)),np.sin(a)[None]*wide[:,None]],-1)
    uv=np.stack(np.broadcast_arrays(a[None]*.1,t[:,None]*long),-1); pin=np.broadcast_to(((t<.012)|(t>.988))[:,None]*1.,(rows,cols)).reshape(-1)
    rng=np.random.default_rng(3 if e=="l" else 8); ring=ring+np.stack([gaussian_filter(rng.normal(0,.03,(rows,cols)),(5,5),mode=('nearest','wrap')) for _ in range(3)],-1)*(1-pin.reshape(rows,cols,1)); c=grid(ring*m,uv,True,rest=rest*m,flip=e=="l"); c.pin=pin; g=.016-((.200-np.abs(c.v[:,0]))*.97+(c.v[:,1]-1.50)*.23); c.pin=np.maximum(c.pin,ease(.010,.002,g)); c=trim(c,g); return c
def armhole(p):
    ax=np.abs(p[:,0]); y=p[:,1]; plane=(.200-ax)*.97+(y-1.50)*.23; low=1.350-y; k=.012; return np.logaddexp(plane/k,low/k)*k
def doublet(b,t):
    def room(th,y): return .009+.004*ease(1.25,1.33,y)*np.cos(th)**2+.003*ease(1.10,1.02,y)
    a=np.searchsorted(t.ys,WAIST-.004); p,uv=t.shell(room,a); q,_=t.shell(lambda th,y:room(th,y)+.0015,a); q=q.copy(); q[...,1]=(q[...,1]-WAIST)*1.05+WAIST; c=grid(p,uv,True,rest=q,flip=True); x,y,z=c.v.T; ax=np.abs(x)
    vee=np.where(z>.0,np.interp(ax,[0,.010,.050,.088,.12],[1.285,1.300,1.44,1.545,1.62]),1.550)-y; c=trim(c,np.minimum(vee,armhole(c.v))); x,y,z=c.v.T; c.pin=np.maximum(ease(WAIST+.006,WAIST,y),ease(1.43,1.475,y)); return c
def shirt(b,t):
    a=np.searchsorted(t.ys,1.20); p,uv=t.shell(.0045,a); pi=np.pi; keep=np.r_[np.arange(t.cols-30,t.cols),np.arange(0,31)]; p,uv=p[:,keep],uv[:,keep].copy(); uv[:,:30,0]-=2*pi*.152; q=p.copy(); q[...,0]*=1.22; c=grid(p,uv,rest=q,flip=True); x,y,z=c.v.T; ax=np.abs(x)
    c=trim(c,np.interp(ax,[0,.006,.055,.085,.12],[1.418,1.426,1.503,1.545,1.60])-y); x,y,z=c.v.T; edge=np.interp(y,[1.2,1.30,1.44,1.545],[.02,.03,.072,.11]); c.pin=ease(-.008,.008,np.abs(x)-edge); c.pin=np.maximum(c.pin,ease(1.26,1.24,y)); return c
def collar(b,t,walls,cols=190,rows=44):
    """Відкладний комір: стійка вздовж шиї, м'який перегин і гострі крила поверх дублета."""
    s=np.linspace(0,1,80); left=np.stack([np.interp(s,[0,.33,.66,1],[.012,.040,.066,.083]),np.interp(s,[0,.33,.66,1],[1.352,1.430,1.497,1.532]),0*s],1)
    front=cast(b.trunk,left+[0,0,.35],np.tile([0,0,-1.],(len(left),1))); left[:,2]=.35-front+.007
    a=np.linspace(0,np.pi,60); N=np.array([0,1.545,-.004]); w=np.stack([np.sin(a),0*a,np.cos(a)],1); back=(N+w*(cast(b.trunk,np.tile(N,(60,1)),w)+.008)[:,None])[a>1.2]; line=np.concatenate([left,back]); line=np.concatenate([line,(line*[-1,1,1])[::-1][1:]])
    seg=np.concatenate([[0],np.linalg.norm(np.diff(line,axis=0),axis=1).cumsum()]); u=np.linspace(0,seg[-1],cols); line=np.stack([gaussian_filter(np.interp(u,seg,line[:,k]),5,mode="nearest") for k in range(3)],1)
    side=1-2*u/seg[-1]; mid=np.abs(side); way=unit(np.gradient(line,axis=0)); _,n=b.far(line); n=np.stack([gaussian_filter(n[:,k],6,mode="nearest") for k in range(3)],1); out=unit(n-way*(n*way).sum(1,keepdims=True)); up=np.cross(way,out); up*=np.sign(np.where(mid>.6,-up[:,0]*np.sign(line[:,0]),up[:,1]))[:,None]
    stand=lerp(.024,.006,ease(.45,.95,mid)); width=.052+.030*ease(.45,.92,mid); bow=.0055; P=[]
    for w in np.linspace(0,1,rows):
        s_=w*(width+stand+np.pi*bow); arc=np.clip((s_-stand)/bow,0,np.pi*.93); far=np.maximum(s_-stand-np.pi*.93*bow,0); rise=np.minimum(s_,stand)+np.sin(arc)*bow+far*np.cos(np.pi*.93)*1; P.append(line+up*rise[:,None]+out*((1-np.cos(arc))*bow+far*np.sin(np.pi*.93)*1.6)[:,None]+(-way*side[:,None]/np.maximum(mid,.2)[:,None])*(ease(.72,1,mid)*far*.45)[:,None]*-1)
    p=np.array(P); uv=np.stack(np.broadcast_arrays(u[None],np.linspace(0,.09,rows)[:,None]),-1); c=grid(p,uv); hold=np.repeat(np.linspace(0,1,rows),cols)
    rng=np.random.default_rng(4); bumps=gaussian_filter(rng.normal(0,1,(rows,cols)),(7,8)); bumps=(bumps/bumps.std()).reshape(-1); c.v=c.v+np.repeat(out[None],rows,0).reshape(-1,3)*(bumps*.0016*ease(.3,.8,hold))[:,None]
    tree=cKDTree(np.concatenate([w.v for w in walls])); N_=np.concatenate([w.normals()*w.side for w in walls]); V_=np.concatenate([w.v for w in walls])
    for _ in range(6):
        d,i=tree.query(c.v,k=6); w=1/(d+1e-4)**2; w/=w.sum(1,keepdims=True); nn=unit((N_[i]*w[...,None]).sum(1)); h=((c.v-(V_[i]*w[...,None]).sum(1))*nn).sum(1); over=(hold>.45)&(d[:,0]<.03); c.v=c.v+nn*(np.maximum(.0035-h,0)*over)[:,None]; c=relax(c,2,.4,1-ease(.35,.5,hold)*ease(1,.97,hold))
    return c
def cloak(b,t,cols=112,rows=96,long=.88,turn=1.62,r0=.24):
    s=np.linspace(0,1,cols); g=np.array([[.158,1.512,.075],[.165,1.530,.02],[.120,1.548,-.035],[.05,1.560,-.062],[-.03,1.560,-.066],[-.10,1.545,-.045],[-.155,1.528,.0],[-.165,1.515,.03]]); ln=np.linspace(0,1,len(g)); top=np.stack([gaussian_filter(np.interp(np.linspace(0,1,400),ln,g[:,k]),14,mode="nearest") for k in range(3)],1); d=np.concatenate([[0],np.linalg.norm(np.diff(top,axis=0),axis=1).cumsum()]); top=np.stack([np.interp(s*d[-1],d,top[:,k]) for k in range(3)],1); top=b.push(top,.018)
    a=(s-.5)*turn; r=np.linspace(0,long,rows); rest=np.stack([(r0+r)[:,None]*np.sin(-a)[None],-(r0+r)[:,None]*np.cos(a)[None]+r0+1.5,np.zeros((rows,cols))-.3],-1); gather=d[-1]/(r0*turn); print("збірка коміра плаща",round(1/gather,2))
    away=unit(np.stack([top[:,0]*.55,0*s,-np.maximum(.10,.16-0*s)],1)); P=top[None]+np.array([0,-1,0])*(r*.93)[:,None,None]+away[None]*(.030+.26*r)[:,None,None]*np.minimum(1,r/.05)[:,None,None]
    wave=.02*np.sin(s*2*np.pi*8+.6)*np.minimum(1,r/.25)[:,None]; P=P+away[None]*wave[...,None]; uv=np.stack([(r0+r)[:,None]*a[None],np.broadcast_to(r[:,None],(rows,cols))],-1); c=grid(P,uv,rest=rest); c.pin=np.repeat(r<.004,cols)*1.; return c
def panel(t,lo,hi,rows=56,drop=.235,flare=.42,extra=.62,gap=.012,point=0.):
    n=max(8,int((hi-lo)*.17/.0062)); th=np.linspace(lo,hi,n); i=np.searchsorted(t.ys,WAIST); r=np.interp(th%(2*np.pi),np.append(t.th,2*np.pi),np.append(t.r[i],t.r[i,0]))+gap; s=np.linspace(0,1,rows)[:,None]; mid=np.abs(2*(th-lo)/(hi-lo)-1); fall=drop*(1+point*(1-mid)[None])*s
    d=np.stack([np.sin(th),0*th,np.cos(th)],1); o=t.o[i,0]; make=lambda f:o+d[None]*(r[None]+fall*f)[...,None]-np.array([0,1,0])*(fall*np.sqrt(max(1-f*f,.4)))[...,None]
    p=make(flare); q=make(extra); uv=np.stack(np.broadcast_arrays(th[None]*.165,fall),-1); c=grid(p,uv,rest=q,flip=True); c.pin=(np.broadcast_to(s,(rows,n))<.02).reshape(-1)*1.; return c
def trouser(b,e,cols=92):
    m=np.array([1 if e=="l" else -1,1,1]); H,K,A=b.joint("thigh_l"),b.joint("calf_l"),b.joint("foot_l"); axis,far=walk([[H[0]-.012,1.045,.030],[H[0]-.004,.95,.030],[H[0]+.004,.80,.022],K+[0,0,.0],lerp(K,A,.34)],.006); rows=len(axis); ring,way=tube(axis,np.ones(rows),cols); d=(ring-axis[:,None]); d[...,1]*=.0; d=unit(d)
    hip=b.ray(b.f[np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.3]); one=b.limb(b.leg["l"],.35); o=np.repeat(axis,cols,0); D=d.reshape(-1,3); r=np.where(o[:,1]>.86,cast(hip,o,D),cast(one,o,D)); wall=np.where(D[:,0]<-1e-3,(o[:,0]-.0025)/np.maximum(-D[:,0],1e-3),9); r=np.where(np.isnan(r),.09,r); r=np.minimum(r+.006,wall).reshape(rows,cols); r=gaussian_filter(r,(1.5,.8),mode=("nearest","wrap"))
    p=axis[:,None]+d*r[...,None]; y=axis[:,1:2]; loose=.006+.010*ease(.98,.80,y)*ease(.47,.56,y); q=axis[:,None]+d*(r+loose)[...,None]; q[...,1]=1.045+(q[...,1]-1.045)*1.085; uv=np.stack(np.broadcast_arrays(np.linspace(0,2*np.pi,cols,endpoint=False)[None]*.09,far[:,None]),-1); c=grid(p*m,uv,True,rest=q*m,flip=e=="l"); Y=np.repeat(axis[:,1],cols); c.pin=np.maximum(ease(1.02,1.035,Y),ease(.405,.385,Y)); c.pin=np.maximum(c.pin,ease(.012,.004,np.abs(c.v[:,0]))*(Y>.86)); return c
def face(b,c):
    """Обертає трикутники назовні від тіла."""
    _,n=b.far(c.v); c.side=1
    if (c.normals()*n).sum()<0: c.f=c.f[:,::-1]
    return c
if __name__=="__main__":
    import pickle
    b=Dummy(); t=Torso(b); pi=np.pi; only=sys.argv[1:]; want=lambda n:not only or any(n.startswith(o) for o in only); kept=lambda n:pickle.load(open(CUT/f"{n}.pkl","rb"))
    def run(jobs):
        jobs=[j for j in jobs if want(j[0])]
        for (n,_,_),c in zip(jobs,run_drape(jobs)): face(b,c); pickle.dump(c,open(CUT/f"{n}.pkl","wb")); print(n,len(c.v),c.v.min(0).round(3),c.v.max(0).round(3))
    def wall(name,*parts):
        V,F,n=[],[],0
        for c in parts: V.append(c.v); F.append(c.f+n); n+=len(c.v)
        store(CUT/f"{name}.npz",v=np.concatenate(V),f=np.concatenate(F))
    low=compact(Cloth(b.wallv,b.wallv[:,:2],b.wallf),(b.wallv[b.wallf][:,:,1].min(1)<1.60)&(b.wallv[b.wallf][:,:,1].max(1)>.33)); store(CUT/"wall.npz",v=low.v,f=low.f); coarse=trimesh.Trimesh(low.v,low.f,process=True).simplify_quadric_decimation(face_count=9000); store(CUT/"dummy.npz",v=np.asarray(coarse.vertices),f=np.asarray(coarse.faces))
    run([("sleeve_"+e,sleeve(b,e),dict(gap=.004,frames=60,bend=1.1,stiff=14,mass=.2,air=3,pressure=.5,own=False)) for e in "lr"]+[("doublet",doublet(b,t),dict(gap=.005,frames=40,bend=2.5,stiff=30,mass=.35,own=False))]+[("leg_"+e,trouser(b,e),dict(gap=.004,frames=50,bend=.7,stiff=25,mass=.3,own=False)) for e in "lr"]+[("shirt",shirt(b,t),dict(gap=.002,frames=40,bend=.1,stiff=14,mass=.16,own=False))])
    wall("legs",kept("leg_l"),kept("leg_r")); wall("coat",kept("doublet")); stage=[]
    for n,(lo,hi,gap,pt) in dict(front_l=(.03,pi/2+.10,.018,.10),back_l=(pi/2-.06,pi+.05,.014,0),front_r=(-pi/2-.10,-.03,.018,.10),back_r=(pi-.01,1.5*pi+.06,.017,0)).items(): stage.append(("skirt_"+n,panel(t,lo,hi,gap=gap,point=pt),dict(gap=.005,frames=45,bend=1.6,stiff=25,mass=.35,own=False,walls=["wall","legs"])))
    stage+=[("cloak",cloak(b,t),dict(gap=.007,frames=80,bend=2.2,stiff=18,mass=.4,air=2,quality=6,own_gap=.004,walls=["dummy"]))]; run(stage)
    if want("collar"): pickle.dump(collar(b,t,[face(b,kept("doublet")),face(b,kept("shirt"))]),open(CUT/"collar.pkl","wb"))
