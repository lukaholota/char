"""Лютня й рапіра з піхвами. Лютня: +Y уздовж грифа, +Z дека. Рапіра: початок у хваті, +Y уздовж клинка, +Z лезо."""
from parts import *
import pickle
def outward(c,center=None,way=None):
    n=c.normals(); d=way if way is not None else c.v-(c.v.mean(0) if center is None else center)
    if (n*d).sum()<0: c.f=c.f[:,::-1]
    return c
def box(path,wide,tall,k,round_=.25,up=(0,0,1.)):
    """Брусок уздовж лінії: ширина й висота змінні, ребра зняті."""
    t=np.linspace(0,2*np.pi,28,endpoint=False); e=lambda x:np.sign(x)*np.abs(x)**round_; path=np.asarray(path,float); way,u,b=frames(path,np.asarray(up)); wide,tall=[np.broadcast_to(np.asarray(x,float),(len(path),)) for x in (wide,tall)]; p=path[:,None]+b[:,None]*(e(np.cos(t))[None]*wide[:,None]/2)[...,None]+u[:,None]*(e(np.sin(t))[None]*tall[:,None]/2)[...,None]; cap=lambda i:np.repeat(path[i][None,None],28,1)+(p[i:i+1] if i>=0 else p[-1:]*1)*0; a=np.concatenate([path[0]+(p[:1]-path[0])*.02,path[0]+(p[:1]-path[0])*.9-way[0]*0,p,path[-1]+(p[-1:]-path[-1])*.02]); d=np.concatenate([[0],np.linalg.norm(np.diff(a,axis=0),axis=2).mean(1).cumsum()]); return outward(grid(a,np.stack(np.broadcast_arrays(d[:,None],np.linspace(0,1,28)[None]*(wide.mean()*2+tall.mean()*2)),-1),True,k))
def half(y):
    u=np.clip((y+.06)/.28,0,1); return np.where(y<-.06,.148*np.sqrt(np.maximum(1-((y+.06)/.140)**2,0)),.025+.123*np.maximum(np.cos(np.pi/2*u),0)**1.12)
def lute():
    out=[]; ys=np.concatenate([-.06-.14*np.cos(np.linspace(0,np.pi/2,34)),np.linspace(-.06,.22,60)[1:]]); W=half(ys); ribs=11; per=14; a=np.linspace(0,np.pi,ribs*per+1); f=(a/np.pi*ribs)%1; f[-1]=0; flat=np.cos(np.pi/2/ribs)/np.cos((f-.5)*np.pi/ribs); r=.55*flat+.45-.012*np.exp(-(np.minimum(f,1-f)/.05)**2); deep=W*.84
    p=np.stack([W[:,None]*np.cos(a)*r,np.broadcast_to(ys[:,None],(len(ys),len(a))),-deep[:,None]*np.sin(a)*r],-1); far=np.concatenate([[0],np.hypot(np.diff(ys),np.diff(W)).cumsum()]); c=grid(p,np.stack(np.broadcast_arrays(far[:,None],a[None]*.12),-1),k=RIB); out.append(outward(c,np.array([0,0,0]))); band=((np.arange(len(c.f))//2)%(ribs*per))//per; c.k=np.where(band%2,RIB,SPRUCE)
    for i in range(1,ribs): j=i*per; out.append(sweep(p[2:,j]+unit(p[2:,j]*[1,0,1])*.0001,.0009,6,k=SOLE,round_ends=False))
    ring=np.concatenate([np.stack([W,ys],1),np.stack([-W,ys],1)[::-1]]); ring,_=spread(ring,.003,True); ring=ring[:-1]; R0=np.array([0,.052]); rr=.040; an=np.arctan2(ring[:,1]-R0[1],ring[:,0]-R0[0]); hole=R0+rr*np.stack([np.cos(an),np.sin(an)],1); t=np.linspace(0,1,40)[:,None,None]; q=hole[None]*(1-t)+ring[None]*t; z=.0022*(1-((q[...,1]+.02)/.24)**2)*(1-t[...,0]**3); g=grid(np.concatenate([q,z[...,None]],-1),q,True,k=SPRUCE); out.append(outward(g,way=np.array([0,0,1.])))
    L=np.c_[ring,0*ring[:,0]]; flat_=Surface(g); out+=[sweep(L+[0,0,-.0005],.0030,10,closed=True,k=RIB),ribbon(flat_,ring_in(L,.0085),.0038,.0004,SOLE,closed=True,cols=5,under=.0004),ribbon(flat_,ring_in(L,.0125),.0016,.0005,GUT,closed=True,cols=5,under=.0004)]
    # розетка
    C=np.array([0,.052,.0]); circ=lambda c,r,n=48:np.stack([c[0]+r*np.cos(np.linspace(0,2*np.pi,n,endpoint=False)),c[1]+r*np.sin(np.linspace(0,2*np.pi,n,endpoint=False)),np.full(n,c[2])],1); lay=lambda l,r,z_,k=SPRUCE: sweep(l+[0,0,z_],r,8,closed=True,k=k); out+=[lay(circ(C,rr+.0035,80),.0021,.0018,RIB),lay(circ(C,rr+.0002,80),.0014,.0018,BRASS),lay(circ(C,rr*.60),.0011,-.0012),lay(circ(C,rr*.24),.0011,-.0010)]
    for i in range(12): b=i*np.pi/6; out+=[lay(circ(C+[rr*.62*np.cos(b),rr*.62*np.sin(b),0],rr*.36,30),.0010,-.0016-.0005*(i%2))]
    for i in range(6): b=i*np.pi/3+.26; out+=[lay(circ(C+[rr*.30*np.cos(b),rr*.30*np.sin(b),0],rr*.30,26),.0010,-.0006)]
    out.append(outward(lathe([[rr+.002,-.012],[1e-6,-.012]],C,[0,0,1.],40,SOLE),way=np.array([0,0,1.])))
    # підставка, гриф, лади
    x=np.linspace(-.062,.062,40); bend=.004*(np.abs(x)/.062)**6; path=np.stack([x,-.118+bend,np.full(40,.0062)],1); out.append(box(path,np.where(np.abs(x)>.050,.0075,.0125),np.where(np.abs(x)>.050,.0055,.0085),SOLE,.5)); 
    for sg in (1,-1): out.append(sweep(np.array([[sg*(.062+.012*np.cos(b)*(1-b/9)),-.114+.010*np.sin(b)*(1-b/9)+.004,.0045] for b in np.linspace(-1.5,4.2,40)])-[sg*.004,0,0],np.linspace(.0030,.0009,40),8,k=SOLE))
    N0,N1=.185,.485; y=np.linspace(N0,N1,44); w=np.interp(y,[N0,N1],[.054,.043]); d=np.interp(y,[N0,.235,N1],[.034,.025,.021]); th=np.linspace(0,np.pi,26); p=np.stack([w[:,None]/2*np.cos(th),np.broadcast_to(y[:,None],(44,26)),.002-d[:,None]*np.sin(th)**.85],-1); out.append(outward(grid(p,np.stack(np.broadcast_arrays(y[:,None],th[None]*.02),-1),k=RIB),np.array([0,.33,.004]))); out.append(box(np.stack([0*y,y,0*y+.0042],1),w,.0062,SOLE,.18))
    scale=.603
    for n in range(1,9): fy=N1-scale*(1-2**(-n/12)); ww=np.interp(fy,[N0,N1],[.054,.043])/2; dd=np.interp(fy,[N0,.235,N1],[.034,.025,.021]); arc=np.stack([ww*1.02*np.cos(th),0*th+fy,.002-dd*1.02*np.sin(th)**.85],1); top=np.stack([np.linspace(-ww,ww,8)[1:-1],np.zeros(6)+fy,np.zeros(6)+.0079],1); out.append(sweep(np.concatenate([arc,top]),.00075,6,closed=True,k=GUT))
    out.append(box(np.array([[-.0225,N1+.002,.0072],[0,N1+.002,.0072],[.0225,N1+.002,.0072]]),.0055,.0085,GUT,.4))
    # головка відкинута назад
    tilt=np.radians(74); way=np.array([0,np.cos(tilt),-np.sin(tilt)]); nor=np.array([0,np.sin(tilt),np.cos(tilt)]); H=np.array([0,N1+.004,-.003]); long=.150; s=np.linspace(0,long,24); wide=np.interp(s,[0,long],[.043,.031])
    for sg in (1,-1): out.append(box(H+way*s[:,None]+np.array([1.,0,0])*(sg*(wide/2-.003))[:,None],.0060,np.interp(s,[0,long],[.021,.017]),RIB,.35,nor))
    out.append(box(H+way*s[:,None]-nor*.0085,wide-.006,.0040,RIB,.3,nor)); end=H+way*long; out.append(box(np.array([end-way*.004,end+way*.004]),.0325,.020,RIB,.35,nor)); curl=[end+way*(.004+.016*np.sin(b)*(1-b/8.5)+.006)+nor*(-.012+.016*(1-np.cos(b)*(1-b/8.5))) for b in np.linspace(0,6.2,50)]; out.append(sweep(np.array(curl),np.linspace(.0085,.0030,50),12,k=RIB)); out.append(lathe(dome(.0052,.0038),curl[-1]+np.array([.0035,0,0]),[1,0,0],16)); out.append(lathe(dome(.0052,.0038),curl[-1]-np.array([.0035,0,0]),[-1,0,0],16))
    pegs=[]
    for i in range(11):
        sg=1 if i%2 else -1; q=H+way*(.016+i*.0118)+nor*.001; ww=np.interp(.016+i*.0118,[0,long],[.043,.031])/2; X=np.array([sg*1.,0,0]); out.append(lathe([[.0021,-2*ww-.002],[.0026,-ww],[.0030,ww*0+.0],[.0033,.007],[.0026,.010],[.0040,.0125],[1e-6,.0128]],q+X*ww,X,12,SOLE)); pegs.append(q-X*ww*.2)
        v=np.linspace(0,1,12)[:,None]; a_=np.linspace(0,2*np.pi,20,endpoint=False); prof=np.sin(np.pi*np.clip(v*.93+.05,0,1))**.6; pt=q+X*(ww+.0115)+X*(v*.021)[...,None]+way*(np.cos(a_)*.0078*prof*(1-.18*np.exp(-((v-.95)/.1)**2)))[...,None]+nor*(np.sin(a_)*.0026*prof)[...,None]; out.append(outward(grid(pt,np.stack(np.broadcast_arrays(a_[None]*.006,v*.02),-1),True,k=SOLE)))
    xs=np.linspace(-.0195,.0195,6); xb=np.linspace(-.044,.044,6); n=0
    for i in range(6):
        for dx in ((-.0011,.0011) if i<5 else (0,)):
            q=pegs[min(n,10)]; line=np.array([[xb[i]+dx*2.2,-.118,.0098],[xs[i]+dx,N1+.002,.0118],[lerp(xs[i],q[0],.8),*(q[1:]+nor[1:]*.0035)]]); out.append(sweep(np.concatenate([np.linspace(line[0],line[1],14),np.linspace(line[1],line[2],5)[1:]]),.00036+.00006*i,6,k=GUT)); n+=1
    return out
def ring_in(L,gap):
    t=np.roll(L,-1,0)-np.roll(L,1,0); n=unit(np.stack([-t[:,1],t[:,0],0*t[:,0]],1)); n*=np.sign((n*(np.array([0,0,0])-L)).sum()); return soften(L+n*gap,2,True)
BLADE=.93
def rapier():
    out=[]; s=np.linspace(0,1,70); y=.050+s*BLADE; w=np.interp(s,[0,.06,.10,.75,1],[.0115,.0115,.0125,.0085,.0048]); tip=np.sqrt(np.clip((1-s)/.035,0,1)); th=np.interp(s,[0,.1,1],[.0040,.0032,.0018]); a=np.array([0,.35,.65,1,1.35,1.65,2,2.35,2.65,3,3.35,3.65])*np.pi/2; X=np.sign(np.sin(a))*np.array([0,.55,.95,1,.95,.55]*2); Z=np.array([1,.55,.45,0,-.45,-.55,-1,-.55,-.45,0,.45,.55]); sec=np.array([[0,1],[.22,.80],[.34,.42],[1,0][::-1]]); 
    pts=np.array([[1,0],[.82,.20],[.36,.92],[.22,.62],[.08,.58],[-.08,.58],[-.22,.62],[-.36,.92],[-.82,.20],[-1,0],[-.82,-.20],[-.36,-.92],[-.22,-.62],[-.08,-.58],[.08,-.58],[.22,-.62],[.36,-.92],[.82,-.20]]); g=np.stack([pts[None,:,1]*(th*tip)[:,None],np.broadcast_to(y[:,None],(70,18)),pts[None,:,0]*(w*tip)[:,None]],-1); blade=grid(g,np.stack(np.broadcast_arrays(y[:,None],pts[None,:,0]*.012),-1),True,k=STEEL); blade=split_hard(outward(blade)); out.append(blade)
    out.append(box(np.array([[0,.030,0],[0,.052,0],[0,.074,0]]),.0165,.0078,STEEL,.4,(1.,0,0)))
    grip=lathe([[.0085,-.048],[.0112,-.040],[.0128,-.010],[.0120,.018],[.0100,.034]],[0,0,0],[0,1,0],24,DARK); out.append(grip); h=np.linspace(-.046,.032,600); turn=h/.0032*2*np.pi/2; R=np.interp(h,[-.048,-.040,-.010,.018,.034],[.0085,.0112,.0128,.0120,.0100]); out+=[sweep(np.stack([R*np.cos(turn+o),h,R*np.sin(turn+o)],1),.00075,6,k=k) for o,k in ((0,BRASS),(np.pi,STEEL))]
    for y0 in (-.048,.034): out.append(sweep(np.stack([.0110*np.cos(np.linspace(0,2*np.pi,24,endpoint=False)),np.full(24,y0),.0110*np.sin(np.linspace(0,2*np.pi,24,endpoint=False))],1),.0024,10,closed=True))
    out.append(lathe([[.0060,.0],[.0085,.004],[.0070,.008],[.0125,.014],[.0188,.024],[.0180,.036],[.0105,.044],[.0062,.047],[.0070,.050],[.0045,.054],[1e-6,.0555]],[0,-.050,0],[0,-1,0],32,BRASS,lobes=8,depth=.10))
    q=lambda m,r,k=BRASS,n=11: sweep(curve(np.array(m),.0025,.010),r if np.isscalar(r) else np.interp(np.linspace(0,1,len(curve(np.array(m),.0025,.010))),np.linspace(0,1,len(r)),r),n,k=k)
    out+=[q([[0,.040,.012],[.004,.042,.045],[.006,.052,.080],[.004,.070,.098]],[.0042,.0034,.0032,.0040]),q([[0,.040,-.012],[-.004,.036,-.045],[-.006,.022,-.075],[-.004,.010,-.088]],[.0042,.0034,.0032,.0040]),lathe(dome(.0072,.0062),[.004,.071,.098],[0,.8,.6],18),lathe(dome(.0072,.0062),[-.004,.009,-.088],[0,-.8,-.6],18)]
    out+=[q([[0,.040,.030],[.002,.028,.054],[.003,-.004,.060],[.002,-.036,.046],[0,-.060,.016]],[.0034,.0032,.0030,.0030,.0034])]
    for sg in (1,-1): out+=[q([[0,.041,.020],[sg*.022,.052,.026],[sg*.036,.062,.004],[sg*.024,.058,-.018],[0,.045,-.024]],.0028),q([[0,.044,.026],[sg*.018,.066,.030],[sg*.027,.086,.006],[sg*.016,.078,-.012],[0,.066,-.013]],.0025),q([[sg*.036,.062,.004],[sg*.032,.074,.005],[sg*.027,.086,.006]],.0022)]
    out+=[q([[.022,.052,.026],[.030,.020,.045],[.020,-.015,.056],[.004,-.028,.052]],.0024),lathe(dome(.0062,.0045),[.0365,.062,.004],[1,.1,0],18,GEM)]
    return out
def split_hard(c): return c
def scabbard():
    """Піхви: початок в усті, +Y до вістря."""
    out=[]; s=np.linspace(0,1,120); y=s*(BLADE-.012); w=np.interp(s,[0,.1,1],[.0190,.0180,.0105]); t=np.interp(s,[0,.1,1],[.0085,.0078,.0055]); a=np.linspace(0,2*np.pi,32,endpoint=False); e=lambda x,p:np.sign(x)*np.abs(x)**p; body=np.stack([e(np.sin(a),.8)[None]*t[:,None],np.broadcast_to(y[:,None],(120,32)),e(np.cos(a),.9)[None]*w[:,None]],-1); g=outward(grid(body,np.stack(np.broadcast_arrays(y[:,None],a[None]*.011),-1),True,k=DARK),way=None); out.append(g); S_=Surface(g)
    sleeve_=lambda y0,y1,gap,k=BRASS: outward(grid(np.stack([e(np.sin(a),.8)[None]*(np.interp(np.linspace(y0,y1,20),y,t)+gap*np.minimum(1,np.minimum(np.arange(20),19-np.arange(20))/1.5))[:,None],np.broadcast_to(np.linspace(y0,y1,20)[:,None],(20,32)),e(np.cos(a),.9)[None]*(np.interp(np.linspace(y0,y1,20),y,w)+gap*np.minimum(1,np.minimum(np.arange(20),19-np.arange(20))/1.5))[:,None]],-1),np.stack(np.broadcast_arrays(np.linspace(y0,y1,20)[:,None],a[None]*.011),-1),True,k=k)); L=lambda y0,r=.0016:sweep(np.stack([e(np.sin(a),.8)*(np.interp(y0,y,t)+.0016),0*a+y0,e(np.cos(a),.9)*(np.interp(y0,y,w)+.0016)],1),r,8,closed=True); end=y[-1]
    out+=[sleeve_(-.001,.062,.0016),L(.001,.0024),L(.060,.0020),L(.052,.0010),L(.010,.0012),sleeve_(end-.090,end,.0015),L(end-.090,.0018),L(end-.080,.0010),lathe([[.008,-.002],[.0095,.003],[.0070,.007],[.0052,.010],[.0070,.014],[.0048,.0185],[1e-6,.020]],[0,end,0],[0,1,0],20)]
    for y0 in (.125,.245): out+=[sleeve_(y0,y0+.020,.0026,LEATHER),L(y0+.002,.0011),L(y0+.018,.0011)]
    for sg in (1,-1): f=lambda y1:np.stack([0*y1+sg*.4,y1,0*y1],1); out.append(cord(S_,S_.drop(f(np.linspace(.28,end-.10,90)),[-sg,0,0.]),.0011,DARK)); out.append(lathe(dome(.0068,.0045),[sg*(.0098),.031,0],[sg*1.,0,0],20,GEM)); out.append(sweep(np.stack([np.full(24,sg*.0102),.031+.0080*np.cos(np.linspace(0,2*np.pi,24,endpoint=False)),.0080*np.sin(np.linspace(0,2*np.pi,24,endpoint=False))],1),.0011,8,closed=True))
    return out
if __name__=="__main__":
    for n,f in (("lute",lute),("rapier",rapier),("scabbard",scabbard)): c=merge_list(f()); assert all(np.isfinite(x.v).all() for x in c),n; pickle.dump(c,open(CUT/f"prop_{n}.pkl","wb")); print(n,sum(len(x.f) for x in c),np.min([x.v.min(0) for x in c],0).round(3),np.max([x.v.max(0) for x in c],0).round(3))
