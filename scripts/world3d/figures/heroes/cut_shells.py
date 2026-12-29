"""Ліплені складки: плащ, поли, відкладний комір."""
from parts import *
from cut_soft import WAIST,face,armhole
import pickle
kept=lambda n:pickle.load(open(CUT/f"{n}.pkl","rb"))
def cloak(b,cols=300,rows=300):
    """Стовпці йдуть від лівої застібки поза шиєю до правої; кожен лягає на плече й падає вниз."""
    s=np.linspace(0,1,cols); rng=np.random.default_rng(12); at=lambda xs,ys,k=9: gaussian_filter(np.interp(s,xs,ys),k,mode="nearest")
    A=[0,.07,.18,.33,.5,.67,.82,.93,1]
    top=np.stack([at(A,[.118,.108,.094,.064,0,-.064,-.094,-.108,-.118]),at(A,[1.462,1.494,1.523,1.540,1.545,1.540,1.523,1.494,1.462]),at(A,[.112,.078,.028,-.030,-.055,-.030,.028,.078,.112])],1)
    bow=np.stack([at(A,[.140,.146,.150,.120,0,-.120,-.150,-.146,-.140]),at(A,[1.480,1.500,1.500,1.486,1.470,1.486,1.500,1.500,1.480]),at(A,[.075,.030,-.040,-.095,-.118,-.095,-.040,.030,.075])],1)
    mid=np.stack([at(A,[.150,.160,.160,.110,0,-.110,-.160,-.160,-.150]),at(A,[1.33,1.33,1.31,1.30,1.29,1.30,1.31,1.33,1.33]),at(A,[-.070,-.092,-.122,-.142,-.150,-.142,-.122,-.092,-.070])],1)
    hemy=np.interp(s,[0,.2,.5,.8,1],[.40,.37,.40,.47,.52]); hem=np.stack([at(A,[.265,.310,.270,.155,0,-.145,-.255,-.290,-.245]),hemy,at(A,[-.055,-.120,-.225,-.285,-.300,-.280,-.215,-.110,-.050])],1)
    r=np.linspace(0,1,rows); knots=np.array([0,.09,.26,1.]); P=np.stack([np.stack([np.interp(r,knots,[top[j,k],bow[j,k],mid[j,k],hem[j,k]]) for k in range(3)],1) for j in range(cols)],1)
    for k in range(3):
        ext=np.concatenate([2*P[:1,:,k]-P[1:60,:,k][::-1],P[...,k],2*P[-1:,:,k]-P[-60:-1,:,k][::-1]]); P[...,k]=gaussian_filter(ext,(9,0))[59:59+rows]
    way=np.gradient(P,axis=1); down=np.gradient(P,axis=0); out=unit(np.cross(way,down)); out*=np.sign((out*[0,0,-1.]).sum(-1).mean()); side=unit(way)
    down_=np.linalg.norm(down,axis=2).cumsum(0); D=down_/1.1
    h=np.zeros((rows,cols)); lean=np.zeros((rows,cols)); R=r[:,None]
    ridges=[(.03,.030,.00,1.0,.010),(.115,.036,.02,1.15,-.012),(.205,.032,.10,.85,.012),(.285,.038,.03,1.2,-.010),(.375,.034,.16,.95,.013),(.455,.040,.05,1.25,-.012),(.545,.034,.12,.9,.012),(.625,.040,.02,1.2,-.013),(.715,.033,.14,.9,.010),(.795,.038,.04,1.15,-.012),(.885,.033,.08,1.0,.012),(.97,.030,.00,1.0,-.008)]
    for i,(c,w,start,a,l) in enumerate(ridges):
        c_=c+.010*np.sin(R*4.1+i*1.7)*R+(c-.5)*(-.10)*ease(.35,.0,R); w_=w*(.62+.50*R); x=(s[None]-c_)/w_; g=np.exp(-np.abs(x)**2.3); amp=a*(.004+.040*ease(.08,1.05,R)**1.15)*ease(start-.02,start+.22,R); h+=amp*g; lean+=l*g*ease(.25,1,R)*np.sign(1)
    for q0,a,w in ((.125,.0085,.017),(.185,.0095,.020),(.255,.0075,.024)):
        q=R-q0+.42*(s[None]-.5)**2*1.; h+=a*np.exp(-(q/w)**2)*np.exp(-((s[None]-.5)/.25)**4)
    for c0,sg in ((.13,1),(.87,-1)):
        for a0,am in ((.35,.006),(.75,.0065),(1.2,.005)): x=(s[None]-(c0-sg*.10))*sg; h+=am*np.exp(-((R*2.1-x*a0*2.6-.03)/.035)**2)*ease(0,.05,x)*ease(.36,.12,x)*ease(.40,.12,R)
    h+=bend_noise(rng,(rows,cols),(26,9))*.0022*ease(.05,.5,R)+bend_noise(rng,(rows,cols),(12,5))*.0007
    h-=h.mean(1,keepdims=True)*.5; P=P+out*h[...,None]+side*lean[...,None]
    for e,sg in ((0,1),(1,-1)):
        u=(s if e==0 else 1-s)[None]*1.05; turn=ease(.07,.0,u)*ease(.24,.52,R)*(.85 if e==0 else .75); P=P+out*(turn*.030)[...,None]+side*sg*(turn*.052*(1+.15*np.sin(R*9)))[...,None]
    P[...,1]-=.012*np.maximum(h,0)/.03*ease(.7,1,R); uv=np.stack([(s[None]-.5)*(.32+1.0*R),np.broadcast_to(down_,(rows,cols))],-1); return grid(P,uv,k=CLOAK)
def clear(c,surface,shape,gap,sigma=(4,4),times=3,front=None,cap=None):
    """Відсунути сітку від того, що під нею: поле зсуву розгладжене, тож без вм'ятин."""
    from scipy.ndimage import maximum_filter
    n=c.normals(); n*=np.sign((n*surface.near(c.v)[0]).sum(1).mean()); n=np.stack([gaussian_filter(n[:,k].reshape(shape),6,mode="nearest").reshape(-1) for k in range(3)],1); n=unit(n)
    for _ in range(times):
        d=cast(surface.ray,c.v+n*.12,-n); need=np.where(np.isnan(d)|(d>.20),-1,.12-d+gap); need=np.maximum(need,0); need=np.where(need>.05,0,need).reshape(shape); need=need if cap is None else np.minimum(need,cap); need=gaussian_filter(maximum_filter(need,tuple(int(x*1.5) for x in sigma)),sigma,mode="nearest"); c.v=c.v+n*need.reshape(-1)[:,None]
        if need.max()<.0008: break
    return c
def hull(b,walls,ys,ths,center=.03,ks=3):
    s=Surface(*walls); o=np.stack([np.sin(ths),0*ths,np.cos(ths)],1); R=[]
    for y in ys: q=np.tile([0,y,center],(len(ths),1)); d=cast(s.ray,q+o*.6,-o); R.append(np.where(np.isnan(d),0,.6-d))
    return np.array(R)
def tassets(b,walls,rows=84):
    """Вісім пелюсток із круглим низом, що налягають одна на одну."""
    ths=np.linspace(0,2*np.pi,360,endpoint=False); ys=np.linspace(WAIST+.012,.80,rows); r=hull(b,walls,ys,ths); r=np.maximum.accumulate(r,0); r=np.maximum(r,r[0]+.30*(ys[0]-ys)[:,None]); r=gaussian_filter(r,(4,7),mode=("nearest","wrap")); r=np.maximum.accumulate(r,0); out=[]; rng=np.random.default_rng(5)
    marks=[(.02,.86,.205,0),(.66,1.50,.192,1),(1.28,2.16,.198,0),(1.96,2.84,.192,1),(2.62,3.66,.188,0)]; full=marks+[(-hi,-lo,l,z) for lo,hi,l,z in marks[:4]]
    for i,(lo,hi,long,over) in enumerate(full):
        n=74; th=np.linspace(lo,hi,n); v=np.linspace(0,1,rows)[:,None]*long; y=ys[0]-v; look=lambda a,Y: np.stack([np.interp(a%(2*np.pi),np.append(ths,2*np.pi),np.append(row,row[0])) for row in np.array([np.array([np.interp(q,ys[::-1],r[::-1,j]) for j in range(360)]) for q in Y])])
        R=look(th,y[:,0]); x=np.linspace(-1,1,n)[None]; w=v/long; wide=.165*(hi-lo); R=R+.007+.0055*over+.004*(1-x**2)*ease(0,.4,w)+.010*ease(.45,1,w)**2+.0025*np.sin(x*3.4+i)*w+bend_noise(rng,(rows,n),(9,7))*.0008*w
        o=np.stack([np.sin(th),0*th,np.cos(th)],1); p=np.stack([o[:,0]*R,np.broadcast_to(y,R.shape),.03+o[:,2]*R],-1); uv=np.stack(np.broadcast_arrays(x*wide/2,v),-1); c=grid(p,uv,k=VELVET,flip=True)
        X,Y=np.abs(c.uv[:,0])/(wide/2),c.uv[:,1]; rad=.052; inx=np.abs(c.uv[:,0])-(wide/2-.003-.006*(1-Y/long)-rad); iny=Y-(long-.002-rad); d=rad-np.where((inx>0)&(iny>0),np.hypot(inx,iny),np.maximum(inx,iny)); c=trim(c,d); face(b,c); c.facts=dict(over=over); out.append(c)
    return out
def collar(b,under,cols=260,rows=64):
    """Відкладний комір сорочки: стійка всередині, перегин і крила, що лежать на дублеті."""
    C=np.array([0,1.40,.0]); half=lambda m,step=.002,rd=.02: curve(m,step,rd)
    a=np.linspace(1.15,np.pi,50); N=np.array([0,1.556,-.004]); w=np.stack([np.sin(a),0*a,np.cos(a)],1); back=N+w*(gaussian_filter(cast(b.trunk,np.tile(N,(50,1)),w),3,mode="nearest")+.007)[:,None]
    f=under.drop(np.array([[.019,1.418,.4],[.036,1.452,.4],[.055,1.490,.4]]),[0,0,-1.]); f[:,2]+=.007; inner=half(np.concatenate([f,back])); d=np.linspace(0,1,len(inner)); u=np.linspace(0,1,cols//2+1); inner=np.stack([np.interp(u,d,inner[:,k]) for k in range(3)],1)
    outer=half(np.array([[.076,1.366,.16],[.092,1.412,.145],[.104,1.462,.11],[.108,1.515,.045],[.094,1.536,-.03],[.056,1.522,-.085],[0,1.514,-.10]]),.002,.018); outer=np.stack([np.interp(u,np.linspace(0,1,len(outer)),outer[:,k]) for k in range(3)],1)
    both=lambda L:np.concatenate([L,(L*[-1,1,1])[::-1][1:]]); inner,outer=both(inner),both(outer); n=len(inner); m=np.abs(np.linspace(-1,1,n)); t=np.linspace(0,1,rows)[:,None]; q=inner[None]*(1-t[...,None])+outer[None]*t[...,None]
    o=unit(q-C); r=cast(under.ray,(C+o*.5).reshape(-1,3),-o.reshape(-1,3)).reshape(rows,n); r=.5-r; r=np.where(np.isnan(r)|(r<.03),np.nan,r); 
    for j in range(n):
        ok=~np.isnan(r[:,j]); r[:,j]=np.interp(np.arange(rows),np.flatnonzero(ok),r[ok,j]) if ok.any() else np.linalg.norm(q[:,j]-C,axis=1)
    r=np.maximum(r,gaussian_filter(r,(3,4),mode="nearest")); r=gaussian_filter(r,(3,5),mode="nearest"); puff=lerp(.016,.013,m[None])*(1-t)**1.6+.0068+.003*np.sin(np.pi*np.clip(t*1.2,0,1)); top=np.linalg.norm(q-C,axis=2); r=np.maximum(r+puff,np.where(t<.25,top+.006*(1-t*4),0)); lay=C+o*r[...,None]
    rng=np.random.default_rng(4); lay=lay+o*(bend_noise(rng,(rows,n),(9,13))*.0012*ease(.2,.7,t))[...,None]; roll=lay[0]; deep=lerp(.030,.010,ease(.3,.95,m)); inn=-unit(o[0]*[1,.0,1]); stand=[roll+inn[:]*(.0075*(1-np.cos(x)))[...,None]/1.+np.array([0,1.,0])*(.0065*np.sin(x)) - np.array([0,1,0])*0 for x in np.linspace(np.pi*.9,0,9)[:-1]]
    low=[stand[0]-np.array([0,1.,0])*(deep*x)[:,None]+inn*(.001*x) for x in np.linspace(1,0,10)[:-1]]; p=np.concatenate([np.array(low),np.array(stand),lay]); g=np.linalg.norm(np.diff(p,axis=0),axis=2).mean(1); v=np.concatenate([[0],g.cumsum()]); L=np.concatenate([[0],np.linalg.norm(np.diff(inner,axis=0),axis=1).cumsum()]); c=grid(p,np.stack(np.broadcast_arrays(L[None],v[:,None]),-1),k=LINEN)
    if (c.normals()[-n*20:]*o[-20:].reshape(-1,3)).sum()<0: c.f=c.f[:,::-1]
    return c
PRINCESS=np.array([[.092,1.500],[.086,1.42],[.078,1.34],[.064,1.24],[.055,1.15],[.052,1.045]])
def princess(y): return np.interp(y,PRINCESS[::-1,1],PRINCESS[::-1,0])
def coat(b):
    """Дублет: боки стьобані вертикальними валиками, груди між рельєфними швами — парча."""
    c=split(kept("doublet")); face(b,c); n=c.normals(); x,y,z=c.v.T; a=np.arctan2(np.abs(x),z-.03); front=ease(.004,-.004,np.abs(x)-princess(y)-.006)*(z>.03); t=a*.150/.0205; q=np.abs((t%1)*2-1); rng=np.random.default_rng(3)
    puff=(1-q**2.6)*.0030-.0012*np.exp(-((1-q)/.10)**2); rim=np.min([np.abs(x)*0+1]+[cKDTree(c.v[l]).query(c.v)[0] for l in borders(c.f)],0); hold=ease(.004,.016,rim); h=puff*(1-front)*hold*(1-.75*ease(1.43,1.47,y))
    waist=np.exp(-((y-1.095)/.045)**2); h+=.0020*np.sin(y*330+4*np.sin(a*3)+1.7*np.sin(a*7))*waist*ease(.5,1.2,a)*hold*.8; h+=.0016*np.sin((y-.55*np.abs(x))*230+2*np.sin(x*31))*np.exp(-((y-1.36)/.05)**2)*np.exp(-((np.abs(x)-.155)/.03)**2)*(z>.0)*hold
    c.v=c.v+n*h[:,None]; m=c.v[c.f].mean(1); c.k[:]=np.where((np.abs(m[:,0])<princess(m[:,1]))&(m[:,2]>.03),JACQUARD,VELVET); return c
def wing(coat_,sleeve):
    """Крильце над проймою: цільна оболонка довкола осі руки, край викроєний пелюстками."""
    A=np.array([.215,1.450,.022]); a=unit(np.array([.170,-.200,0])); u=np.array([-a[1],a[0],0]); v=np.cross(a,u); hole=max((coat_.v[l[:-1]] for l in borders(coat_.f) if coat_.v[l][:,0].min()>.08),key=len); q=hole-A; th=np.arctan2(q@v,q@u); o=np.argsort(th); cols=360; T=np.linspace(-np.pi,np.pi,cols,endpoint=False); wrap=lambda y,s=5: gaussian_filter(np.interp(T,th[o],y[o],period=2*np.pi),s,mode="wrap"); s0=wrap(q@a); r0=wrap(np.hypot(q@u,q@v)); D=np.cos(T)[:,None]*u+np.sin(T)[:,None]*v
    ss=np.linspace(-.14,.14,100); s=Surface(sleeve); R=np.array([.17-cast(s.ray,A+a*x+D*.17,-D) for x in ss]); R=np.where(np.isnan(R)|(R<.02),0,R); from_=lambda M:M
    from scipy.ndimage import maximum_filter
    R=np.maximum(R,np.interp(ss,[-.14,.14],[.05,.05])[:,None]); E=gaussian_filter(maximum_filter(R,(5,9),mode=("nearest","wrap")),(4,8),mode=("nearest","wrap")); N=9; f=np.abs(((T/(2*np.pi)*N)%1)-.5)*2; L=(.020+.046*(.5+.5*np.cos(T))**.9)*(1-.30*f**5); w=np.linspace(0,1,44)[:,None]; S0=s0+w*L; env=np.stack([np.interp(S0[:,j],ss,E[:,j]) for j in range(cols)],1); r=lerp(r0+.004,env+.0055,ease(0,.40,w))+.0075*w**1.5+.0016*(1-f**2)*ease(0,.5,w); r=np.maximum(r,lerp(r0,env,.6)+.003); p=A+a*S0[...,None]+D[None]*r[...,None]; c=grid(p,np.stack(np.broadcast_arrays(T[None]*.07,w*.06),-1),True,k=VELVET)
    if (c.normals()*np.tile(D,(44,1))).sum()<0: c.f=c.f[:,::-1]
    return c
def cowl(cl,coll,wings,cols=360,rows=120):
    """Складений на плечах каптур: товстий м'який валик із косими складками, ззаду ширший."""
    from scipy.fft import dct,idct
    def even(a,keep):
        c=dct(a,axis=0,norm="ortho"); c*=np.exp(-(np.arange(len(a))/keep)**2)[:,None]; return idct(c,axis=0,norm="ortho")
    s=Surface(cl,coll); m=np.array([[.118,1.462,.120],[.128,1.494,.075],[.124,1.516,.015],[.098,1.524,-.045],[.050,1.518,-.090],[0,1.512,-.104]]); line=curve(np.concatenate([m,(m*[-1,1,1])[::-1][1:]]),.003,.025); line=np.stack([np.interp(np.linspace(0,1,cols),np.linspace(0,1,len(line)),line[:,k]) for k in range(3)],1); p,n=s.land(line,reach=.06)
    p=even(p,9); p=(p+p[::-1]*[-1,1,1])/2; n=unit(even(n,6)); n=unit(n+n[::-1]*[-1,1,1]); way=unit(np.gradient(p,axis=0)); b=unit(np.cross(n,way)); b*=np.sign((b*[0,-1,0]).sum(1).mean() or 1); b=unit(even(b,6)); x=np.linspace(-1,1,cols); m_=1-np.abs(x)**2.4; wide=.011+.037*m_; tall=.008+.016*m_**.8; p=p+n*(.003+.017*m_**.7)[:,None]; ph=np.linspace(0,2*np.pi,rows,endpoint=False)[:,None]; X=x[None]
    ridge=lambda t: 1-np.abs(np.sin(t))**.55*1.6
    f=.42*np.sin(ph*2+X*7+1.1*np.sin(X*4))+.30*np.sin(ph*4-X*5+.8*np.sin(X*7+1))+.28*ridge(ph*1.5+X*11+1.3*np.sin(X*5+.6)); f=gaussian_filter(f,(2.2,2.2),mode=("wrap","nearest")); big=1+.17*f*m_[None]**.5
    q=p[None]+b[None]*(np.cos(ph)*wide*big+.45*wide)[...,None]+n[None]*(np.sin(ph)*tall*big+.55*tall)[...,None]; q=q.transpose(1,0,2); c=grid(q,np.stack(np.broadcast_arrays(np.linspace(0,.6,cols)[:,None],ph.T*.03),-1),True,k=CLOAK)
    if (c.normals()*(c.v-np.repeat(q.mean(1),rows,0))).sum()<0: c.f=c.f[:,::-1]
    print("cowl top",c.v[:,1].max().round(3)); return c
def seat(coat_,sleeve):
    """Верх рукава пірнає під валик пройми; усе, що глибше, зрізано."""
    A=np.array([.215,1.450,.022]); a=unit(np.array([.170,-.200,0])); u=np.array([-a[1],a[0],0]); v=np.cross(a,u); hole=max((coat_.v[l[:-1]] for l in borders(coat_.f) if coat_.v[l][:,0].min()>.08),key=len); polar=lambda p:((p-A)@a,np.hypot((p-A)@u,(p-A)@v),np.arctan2((p-A)@v,(p-A)@u)); s,r,t=polar(hole); o=np.argsort(t); at=lambda y,x:np.interp(x,np.linspace(-np.pi,np.pi,180,endpoint=False),gaussian_filter(np.interp(np.linspace(-np.pi,np.pi,180,endpoint=False),t[o],y[o],period=2*np.pi),3,mode="wrap"),period=2*np.pi)
    S,R,T=polar(sleeve.v); d=S-at(s,T); near=np.abs(S)<.2; want=np.minimum(R,lerp(at(r,T)-.0005,np.maximum(R,.001),ease(.002,.040,d))); k=np.where(near,want/np.maximum(R,1e-4),1); q=sleeve.v-A; along=(q@a)[:,None]*a; c=Cloth(A+along+(q-along)*k[:,None],sleeve.uv,sleeve.f,sleeve.k); w=(ease(.075,.02,d)*near*(.25+.75*ease(.2,-.5,np.cos(T))))[:,None]
    from scipy.sparse import coo_matrix
    e=np.concatenate([c.f[:,[0,1]],c.f[:,[1,2]],c.f[:,[2,0]]]); e=np.concatenate([e,e[:,::-1]]); L=coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(len(c.v),)*2).tocsr(); L.data[:]=1; deg=np.maximum(np.asarray(L.sum(1)),1)
    for _ in range(60): c.v=c.v+(L@c.v/deg-c.v)*w*.6
    return compact(c,(d[c.f].min(1)>-.004)|(S[c.f].min(1)>.10))
def above_yoke_line(v):
    """Висота над швом кокетки: ззаду він підіймається до плеча, спереду минає середину грудей."""
    x,y,z=np.abs(v[:,0]),v[:,1],v[:,2]; back=1.444+.041*ease(.085,.150,x); front=1.408+.012*(x-.05)/.13; return y-lerp(back,front,ease(-.02,.02,z)),np.where(z>0,.045-x,-1)
def yoke(b):
    """Кокетка: плечі й шия дублета з тасьмою по горловині та сорочка під нею — видно, коли плаща немає."""
    from armour import chest,opening,neck_loop,rim
    top=chest(b,.0085,VELVET,opening([1.37,1.42,1.485,1.540,1.60],1.540),low=1.34,gap=.010); linen=chest(b,.0050,LINEN,opening([1.33,1.43,1.50,1.552,1.56],1.550,(0,.022,.05,.075,.1)),low=1.34)
    def show(c):
        over,middle=above_yoke_line(c.v); return trim(c,np.maximum(over,middle))
    top=show(top); m=top.v[top.f].mean(1); top.k[:]=np.where((m[:,2]>.0)&(np.abs(m[:,0])<.074),JACQUARD,VELVET); s=Surface(top); e=neck_loop(top); seam=[cord(s,s.drop(np.array([[g*x,1.424+.012*(x-.05)/.13,.4] for x in np.linspace(.050,.176,40)]),[0,0,-1.]),.0024,BRAID,twisted=True) for g in (1,-1)]
    outer,lining,*rims=line_cloth(top,VELVET,.0022,VELVET); far=cKDTree(np.concatenate([top.v[l] for l in borders(top.f)])).query(top.v)[0]; lining=compact(lining,far[lining.f].min(1)<.025)
    return [outer,lining,*rims]+seam+[linen,rim(s,e,.013,.0018),cord(s,e,.0021,closed=True,twisted=True)]
flip_x=lambda c: Cloth(c.v*[-1,1,1],c.uv,c.f[:,::-1],c.k)
if __name__=="__main__":
    b=Dummy(); body=Cloth(b.v,b.v[:,:2],b.f); body=compact(body,(np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.2)); legs=[kept("leg_l"),kept("leg_r")]; save=lambda n,c:(pickle.dump(c,open(CUT/f"made_{n}.pkl","wb")),print(n,sum(len(x.f) for x in merge_list(c)))); want=lambda n:len(sys.argv)<3 or n in sys.argv[1:]
    if want("coat"): save("coat",coat(b))
    coat_=pickle.load(open(CUT/"made_coat.pkl","rb"))
    if want("sleeves"): L,R=split(kept("sleeve_l")),split(kept("sleeve_r")); x=[seat(coat_,L),flip_x(seat(flip_x(coat_),flip_x(R)))]; [c.k.__setitem__(slice(None),LINEN) for c in x]; save("sleeves",x)
    if want("yoke"): save("yoke",yoke(b))
    if want("wings"): save("wings",[wing(coat_,kept("sleeve_l")),flip_x(wing(flip_x(coat_),flip_x(kept("sleeve_r"))))])
    if want("tassets"): save("tassets",tassets(b,[body]+legs))
    T=pickle.load(open(CUT/"made_tassets.pkl","rb"))
    if want("collar"): save("collar",collar(b,Surface(coat_,kept("shirt"),body,Cloth(b.hv,b.hv[:,:2],b.hf),*pickle.load(open(CUT/"made_yoke.pkl","rb")))))
    if want("cloak"):
        c=cloak(b); arms=[kept("sleeve_l"),kept("sleeve_r")]; trunk=[compact(x,np.abs(x.v[x.f][:,:,0]).max(1)<.150) for x in arms]; W=pickle.load(open(CUT/"made_wings.pkl","rb")); near=Surface(body,coat_,T,pickle.load(open(CUT/"made_collar.pkl","rb"))); rows=np.arange(300)[:,None]; c=clear(c,near,(300,300),.0085,cap=.05-.047*ease(48,60,rows)*ease(100,86,rows)); save("cloak",c)

    if want("cowl"): save("cowl",cowl(pickle.load(open(CUT/"made_cloak.pkl","rb")),pickle.load(open(CUT/"made_collar.pkl","rb")),None))
