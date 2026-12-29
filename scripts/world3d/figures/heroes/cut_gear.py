"""Шкіра, метал і тасьма: чоботи, наручі, паски, застібки, брошки."""
from cut_shells import *
from scipy.spatial import ConvexHull
M=np.array([-1,1,1])
def mirror(c): return [mirror(x) for x in c] if isinstance(c,list) else Cloth(c.v*M,c.uv,c.f[:,::-1],c.k,**c.facts)
def around(surface,center,u,v,n=160,reach=.35,sigma=2):
    """Замкнена лінія, де площина (u,v) навколо центру торкається поверхні."""
    a=np.linspace(0,2*np.pi,n,endpoint=False); o=np.cos(a)[:,None]*unit(np.asarray(u,float))+np.sin(a)[:,None]*unit(np.asarray(v,float)); d=cast(surface.ray,center+o*reach,-o); r=reach-d; ok=~np.isnan(r)&(r>0); r=np.interp(a,a[ok],r[ok],period=2*np.pi); r=np.maximum(gaussian_filter(r,sigma,mode="wrap"),r-.004); return center+o*r[:,None]
def convex(pts,c,u,v,ang):
    q=np.stack([(pts-c)@u,(pts-c)@v],1); h=q[ConvexHull(q).vertices]; e=np.roll(h,-1,0)-h; out=[]
    for a in ang:
        d=np.array([np.cos(a),np.sin(a)]); den=d[0]*e[:,1]-d[1]*e[:,0]; t=(h[:,0]*e[:,1]-h[:,1]*e[:,0])/np.where(np.abs(den)<1e-12,1e-12,den); w=(h[:,0]*d[1]-h[:,1]*d[0])/np.where(np.abs(den)<1e-12,1e-12,den); ok=(t>0)&(w>=-1e-6)&(w<=1+1e-6); out.append(t[ok].max() if ok.any() else np.linalg.norm(h,axis=1).mean())
    return np.array(out)
def span_hollows(w,cols,center):
    """Натягнутий пояс іде навпростець над ямкою хребта й розрізом полотна, а не повторює їх заломом."""
    rows=w.v.reshape(-1,cols,3)
    for j in range(cols):
        p=rows[:-1,j]; d=(p-center)[:,[0,2]]; far=np.hypot(*d.T); tight=convex(p,np.asarray(center),np.array([1.,0,0]),np.array([0,0,1.]),np.arctan2(d[:,1],d[:,0])); rows[:-1,j]=p+np.insert(d,1,0,1)*(gaussian_filter(np.maximum(far,tight),6,mode="wrap")/far-1)[:,None]; rows[:-1,j,1]=gaussian_filter(rows[:-1,j,1],20,mode="wrap"); rows[-1,j]=rows[0,j]
    w.v=rows.reshape(-1,3); return w
def buckle(p,way,n,wide,high,r=.0021,k=BRASS,prong=True):
    way,n=unit(way),unit(n); b=np.cross(n,way); a=np.linspace(0,2*np.pi,44,endpoint=False); f=lambda x:np.sign(x)*np.abs(x)**.45; loop=p+n*r*1.1+(way*(f(np.cos(a))*high/2)[:,None])+(b*(f(np.sin(a))*wide/2)[:,None]); out=[sweep(loop,r,10,closed=True,k=k),sweep(np.stack([p+n*r*1.1-b*wide/2,p+n*r*1.5,p+n*r*1.1+b*wide/2]),r*.72,8,k=k)]
    if prong: out.append(sweep(curve([p+n*r*1.6,p+n*r*3.0+way*high*.25,p+n*r*2.5+way*high*.54],.001,.002),r*.62,8,k=k))
    return out
def stud(surface,p,r=.0042,h=.003,k=BRASS,n=14): q,m=surface.land(np.atleast_2d(p)); return lathe(dome(r,h),q[0],m[0],n,k)
def boot(b,cols=150):
    """Кільця йдуть по халяві, віялом крізь п'яту й далі вздовж стопи; пальці сховані в опуклий носок."""
    leg=kept("leg_l"); skin=compact(Cloth(b.v,b.v[:,:2],b.f),b.leg["l"][b.f].min(1)>.3); s=Surface(skin,leg); foot=Surface(skin); H,A=b.joint("calf_l"),b.joint("foot_l"); Q=np.array([.197,.150,.125]); ang=np.linspace(0,2*np.pi,cols,endpoint=False); X=np.array([1.,0,0]); rows=[]; marks=[]
    for y in np.arange(.505,.150,-.005): t=(H[1]-y)/(H[1]-A[1]); rows.append((lerp(H,A,t)+[0,0,-.004],X,np.array([0,0,1.]),s)); marks.append(y)
    for f in np.linspace(0,90,24)[1:]: r=np.radians(f); w=np.array([0,-np.sin(r),-np.cos(r)]); rows.append((Q+w*.108+[.0*f/90,0,0],X,-w,foot)); marks.append(.15-f/900)
    for z in np.arange(.131,.192,.006): rows.append((np.array([.198,.043,z]),X,np.array([0,1.,0]),foot)); marks.append(.05-z/10)
    R=[]
    for c,u,v,surf in rows:
        o=np.cos(ang)[:,None]*u+np.sin(ang)[:,None]*v; d=cast(surf.ray,c+o*.17,-o); r=.17-d; ok=~np.isnan(r)&(r>.004); pts=c+o[ok]*r[ok][:,None]; R.append(convex(pts,c,u,v,ang))
    R=np.array(R); R=gaussian_filter(R,(2.2,1.5),mode=("nearest","wrap")); n0=len(R); C=np.array([x[0] for x in rows]); U=np.array([x[1] for x in rows]); W=np.array([x[2] for x in rows]); Y=np.array(marks); add=np.interp(Y,[.03,.05,.14,.30,.505],[.0045,.005,.006,.007,.012]); R=R+add[:,None]
    P=C[:,None]+R[...,None]*(np.cos(ang)[None,:,None]*U[:,None]+np.sin(ang)[None,:,None]*W[:,None]); last,lc=P[-1],C[-1]; tip=[]
    roof=np.interp(C[:,2],[.115,.130,.150,.170,.195],[.0655,.0625,.0560,.0490,.0415]); tall=P[...,1].max(1); low_=np.where((np.arange(len(P))>len(P)-12),(roof-.004)/(tall-.004),1); P[...,1]=.004+(P[...,1]-.004)*low_[:,None]; last=P[-1]
    for x in np.linspace(0,1,25)[1:]: high,wide=max(1-x**2.6,0)**.55*(1-.22*x),max(1-x**1.75,0)**.66; q=last.copy(); base=.004; q[:,1]=base+(q[:,1]-base)*max(high,.02); q[:,0]=lc[0]-.013*x+(q[:,0]-lc[0])*max(wide,.02); q[:,2]=lc[2]+x*.086; tip.append(q)
    P=np.concatenate([P,np.array(tip)]); P[...,1]=np.maximum(P[...,1],.004); far=np.concatenate([[0],np.linalg.norm(np.diff(P,axis=0),axis=2).mean(1).cumsum()]); c=grid(P,np.stack(np.broadcast_arrays(ang[None]*.05,far[:,None]),-1),True,k=DARK,flip=False); c=split(c)
    if (c.normals()*(c.v-np.array([.19,.2,.0])))[c.v[:,1]>.3].sum()<0: c.f=c.f[:,::-1]
    n=c.normals(); x,y,z=c.v.T; a=np.arctan2(x-.196,z-.01); h=np.zeros(len(c.v))
    for y0,am,w,tilt,a0,span in ((.118,.0042,.0065,.010,2.6,1.7),(.140,.0050,.0070,-.012,-1.2,1.9),(.163,.0050,.0075,.014,1.0,1.8),(.188,.0046,.0080,-.010,3.0,1.8),(.214,.0040,.0085,.013,-.6,1.7),(.246,.0032,.010,-.013,1.9,1.6),(.285,.0026,.011,.012,-2.2,1.5),(.330,.0020,.012,-.011,.6,1.4)):
        q=(y-y0-tilt*np.cos(a-a0))/w; win=np.exp(-(np.abs((a-a0+np.pi)%(2*np.pi)-np.pi)/span)**4); h+=am*win*(np.exp(-q*q)-.45*np.exp(-((q-1.5)/.8)**2))
    for z0,am in ((.118,.0022),(.135,.0020),(.150,.0014)): h+=am*np.exp(-((z-z0+.25*np.abs(x-.197))/.0045)**2)*ease(.045,.065,y)*(y<.12)
    c.v=c.v+n*h[:,None]; S_=Surface(c); out=[c]
    rim=P[0]; rim=rim+[0,1,0]*(.012*np.cos(np.arctan2(rim[:,0]-.17,rim[:,2]-.03)))[:,None]
    def cuff():
        rad=unit((rim-rim.mean(0))*[1,0,1]); aa=np.arctan2(rad[:,0],rad[:,2]); drop=.088+.026*np.exp(-(aa/.55)**2)-.010*np.exp(-((np.abs(aa)-1.9)/.5)**2); w=np.linspace(0,1,34); top=[rim-rad*.003-np.array([0,.03,0])*(1-t)-np.array([0,.0,0]) for t in (0,.5)]; roll=[rim+rad*(.005-.008*np.cos(t))+np.array([0,1,0])*.007*np.sin(t) for t in np.linspace(0,np.pi,9)]; fall=[rim+rad*(.013+.012*t+.004*t*np.sin(5*aa+1.))[:,None]-np.array([0,1,0])*(drop*t)[:,None] for t in w[1:]]; p=np.array(top+roll+fall); L=np.concatenate([[0],np.linalg.norm(np.diff(p,axis=0),axis=2).mean(1).cumsum()]); q=grid(p,np.stack(np.broadcast_arrays(ang[None]*.07,L[:,None]),-1),True,k=LEATHER,flip=False); q=split(q); 
        face_out=(q.normals()*unit(q.v-rim.mean(0)))[q.v[:,1]<.45].sum(); 
        if face_out<0: q.f=q.f[:,::-1]
        return q
    cu=cuff(); T=Surface(cu); low=min(borders(cu.f),key=lambda l:cu.v[l][:,1].mean()); edge=cu.v[low[:-1]]; out+=line_cloth(cu,SATIN,.0032,LEATHER)[0:1]+line_cloth(cu,DARK,.0032)[2:]; out+=[ribbon(T,edge+[0,.0085,0],.011,.0016,closed=True),cord(T,edge+[0,.0165,0],.0011,closed=True)]
    for j in range(0,150,1): pass
    def strap(center,u,v,w,surf,at,k=LEATHER):
        loop=around(surf,np.array(center),u,v,150,.17,2.5); r=ribbon(surf,loop,w,.0034,k,closed=True,cols=11); up=Surface(r); i=int(at/(2*np.pi)*150)%150; p,n=up.land(loop[i:i+1]); way=loop[(i+1)%150]-loop[i-1]; b_=np.cross(n[0],unit(way)); st=[stitches(up,loop+unit(np.cross(up.near(loop)[0],unit(np.roll(loop,-1,0)-np.roll(loop,1,0))))*(sg*(w/2-.0028)),closed=True) for sg in (1,-1)]; 
        return [r]+st+buckle(p[0],way,n[0],w*1.35,w*1.15)+[lathe(dome(.0026,.0018),up.land((loop[(i+j)%150])[None])[0][0],up.near(loop[(i+j)%150][None])[0][0],12) for j in (9,14,19)]
    S2=Surface(c); out+=strap([.198,.105,.030],[1,0,0],[0,.52,-.85],.020,S2,1.0 if False else .25)+strap([.190,.255,.012],[1,0,0],[0,.10,-1],.022,S2,.35)+strap([.180,.372,.022],[1,0,0],[0,-.08,-1],.022,S2,.35)
    # підошва: обрис стопи, рант і каблук
    lowv=c.v[(c.v[:,1]<.045)]; q=lowv[:,[0,2]]; hull_=q[ConvexHull(q).vertices]; mid=np.array([.197,.10]); ol=[]
    aa=np.linspace(0,2*np.pi,160,endpoint=False); zc=np.linspace(q[:,1].min(),q[:,1].max(),90); L=np.array([q[np.abs(q[:,1]-z)<.006][:,0].min() for z in zc]); Rr=np.array([q[np.abs(q[:,1]-z)<.006][:,0].max() for z in zc]); L,Rr=gaussian_filter(L,2,mode="nearest"),gaussian_filter(Rr,2,mode="nearest"); ring=np.concatenate([np.stack([L,zc],1),np.stack([Rr,zc],1)[::-1]]); ring=soften(spread(ring,.004,True)[0][:-1],2.2,True)
    def slab(ring,levels,k): 
        nrm=unit(np.stack([np.roll(ring,-1,0)[:,1]-np.roll(ring,1,0)[:,1],-(np.roll(ring,-1,0)[:,0]-np.roll(ring,1,0)[:,0])],1)); nrm*=np.sign((nrm*(ring-ring.mean(0))).sum()); rows_=[np.stack([ring[:,0]+nrm[:,0]*o,0*ring[:,0]+h,ring[:,1]+nrm[:,1]*o],1) if o>-.5 else np.stack([lerp(ring[:,0],ring[:,0].mean(),.999),0*ring[:,0]+h,lerp(ring[:,1],ring[:,1].mean(),.999)],1) for h,o in levels]; g=grid(np.array(rows_),np.zeros((len(rows_),len(ring),2)),True,k=k); g.uv=g.v[:,[0,2]]
        if ((g.v-g.v.mean(0))*g.normals()).sum()<0: g.f=g.f[:,::-1]
        return g
    out+=[slab(ring,[(.0075,-.004),(.0072,.0015),(.005,.0035),(-.001,.0036),(-.003,.0028),(-.0072,.0030),(-.0088,.002),(-.009,-.9)],SOLE)]; heel=ring[ring[:,1]<.030]; hz=np.concatenate([ring[ring[:,1]<.035]]); order=np.argsort(np.arctan2(hz[:,0]-hz[:,0].mean(),hz[:,1]-.01)); hz=soften(spread(hz[order],.003,True)[0][:-1],1.5,True); out+=[slab(hz,[(-.006,-.001),(-.0095,.0008),(-.020,-.0006),(-.0218,-.002),(-.022,-.9)],SOLE)]; bl=ring[ring[:,1]>.105]; order=np.argsort(np.arctan2(bl[:,0]-bl[:,0].mean(),bl[:,1]-.17)); bl=soften(spread(bl[order],.003,True)[0][:-1],1.5,True); out+=[slab(bl,[(-.006,-.002),(-.010,.0002),(-.0205,-.0004),(-.022,-.002),(-.022,-.9)],SOLE)]
    welt=np.stack([ring[:,0],0*ring[:,0]+.0082,ring[:,1]],1); nr=unit(welt-welt.mean(0)); out+=[stitches(Surface(slab(ring,[(.0072,-.012),(.0072,.0032),(.004,.0032)],SOLE)),welt+nr*.0012,.0062,.0038,.0006,closed=True)]
    return merge_list(out)
def bracer(b,cols=130):
    arm=compact(Cloth(b.v,b.v[:,:2],b.f),b.arm["l"][b.f].min(1)>.3); s=Surface(arm,kept("sleeve_l")); bare=Surface(arm); E,W=b.joint("lowerarm_l"),b.joint("hand_l"); way=unit(W-E); back=unit(np.cross(way,[0,0,1.])); u=unit(np.array([0,1.,0])-way*way[1]); v=np.cross(way,u); ang=np.linspace(0,2*np.pi,cols,endpoint=False); o=np.cos(ang)[:,None]*u+np.sin(ang)[:,None]*v; T=np.linspace(.50,.985,64); R=[]
    for t in T: c=lerp(E,W,t); d=cast(bare.ray,np.tile(c,(cols,1)),o); R.append(np.where(np.isnan(d)|(d>.08),np.nan,d))
    R=np.array(R); R=np.where(np.isnan(R),np.nanmean(R,1,keepdims=True),R); R=gaussian_filter(R,(2.5,3),mode=("nearest","wrap")); t=(T-T[0])/(T[-1]-T[0]); R=R+(.0055+.0085*ease(.22,0,t)+.0035*ease(.86,1,t))[:,None]; C=lerp(E[None],W[None],T[:,None]); P=C[:,None]+o[None]*R[...,None]; dip=(.016*np.cos(ang)**2)[None]*(1-t)[:,None]**3; P=P-way*dip[...,None]; L=(T*np.linalg.norm(W-E))[:,None]; c=grid(P,np.stack(np.broadcast_arrays(ang[None]*.034,L),-1),True,k=LEATHER); 
    if (c.normals()*(c.v-np.repeat(C,cols,0))).sum()<0: c.f=c.f[:,::-1]
    c=split(c); S_=Surface(c); out=line_cloth(c,DARK,.003); loop=lambda t0,k=0: np.array([S_.land(np.array([np.interp(t0,t,P[:,j,i]) for i in range(3)])[None])[0][0] for j in range(cols)])
    top,low=loop(.015),loop(.985); out+=[cord(S_,top,.0034,LEATHER,True),cord(S_,low,.0030,LEATHER,True),ribbon(S_,loop(.10),.014,.0012,closed=True),cord(S_,loop(.10)+way*.0082,.0010,closed=True),cord(S_,loop(.10)-way*.0082,.0010,closed=True),ribbon(S_,loop(.93),.010,.0011,closed=True),cord(S_,loop(.93)-way*.006,.0010,closed=True)]
    for q in (.36,.66):
        l=loop(q); r=ribbon(S_,l,.017,.0032,DARK,closed=True,cols=11); up=Surface(r); i=int(cols*.11); p,n=up.land(l[i:i+1]); d=l[i+1]-l[i-1]; out+=[r]+buckle(p[0],d,n[0],.024,.020,.0018)+[stitches(up,l+way*g,.006,.0036,.0005,closed=True) for g in (.0058,-.0058)]+[lathe(dome(.0024,.0016),up.land(l[(i+j)%cols][None])[0][0],up.near(l[(i+j)%cols][None])[0][0],12) for j in (8,13,18)]
    # манжета сорочки
    a=np.linspace(0,2*np.pi,260,endpoint=False); rr=np.interp(a,ang,R[-1],period=2*np.pi); oo=np.cos(a)[:,None]*u+np.sin(a)[:,None]*v; rows=[]
    for x in np.linspace(0,1,14): ruff=np.sin(a*13+.8*np.sin(a*3))*.0052*x**1.1+np.sin(a*5+1)*.0018*x; rows.append(C[-1]-way*.006+way*(.026*x+.0025*x*np.cos(a*13+.8*np.sin(a*3)))[:,None]+oo*(rr-.006+.010*x**1.4+ruff)[:,None])
    f=grid(np.array(rows),np.stack(np.broadcast_arrays(a[None]*.05,np.linspace(0,.028,14)[:,None]),-1),True,k=LINEN); 
    if (f.normals()*np.tile(oo,(14,1))).sum()<0: f.f=f.f[:,::-1]
    return merge_list(out+line_cloth(split(f),LINEN,.0012))
def coat_trims(b,coat):
    """Тасьма вирізу, рельєфні шви, застібки-петлі, валики пройм із зубцями."""
    s=Surface(coat); out=[]; ed=[coat.v[l[:-1]] for l in borders(coat.f)]; holes=[e for e in ed if np.abs(e[:,0]).min()>.10]; neck=max((e for e in ed if e[:,1].min()>1.2 and np.abs(e[:,0]).min()<.02),key=len)
    for e in (neck,): e=soften(spread(e,.003,True)[0][:-1],3,True); inside=ribbon(s,e,.017,.0020,side=1,closed=True); other=ribbon(s,e,.017,.0020,side=-1,closed=True); pick=lambda r:np.isfinite(cast(s.ray,r.v+s.near(r.v)[0]*.01,-s.near(r.v)[0])).mean(); out+=[max((inside,other),key=pick),cord(s,e,.0024,closed=True,twisted=True)]
    half=[[.0865,1.428],*PRINCESS[1:]]
    for sg in (1,-1): p=curve(np.c_[half,np.zeros(6)+.4]*[sg,1,1],.003,.03); p=s.drop(p,[0,0,-1.]); out+=[ribbon(s,p,.0095,.0017),cord(s,p+[sg*.0062,0,0],.0011),cord(s,p-[sg*.0062,0,0],.0011)]
    mid=s.drop(np.c_[np.zeros(80),np.linspace(1.284,1.045,80),np.zeros(80)+.4],[0,0,-1.]); out+=[ribbon(s,mid,.015,.0022),cord(s,mid+[.0085,0,0],.0013),cord(s,mid-[.0085,0,0],.0013)]; U=Surface(coat,out[-3])
    for y in np.linspace(1.262,1.085,6):
        wide=np.interp(y,[1.085,1.262],[.78,1.0])
        for sg in (1,-1):
            ring=lambda cx,cy,r:[(cx+r*np.cos(a),cy+r*np.sin(a)) for a in np.linspace(0,2*np.pi,18,endpoint=False)]
            for pts,cl in (([(.004,.0024),(.028*wide,.0024)],0),([(.004,-.0024),(.028*wide,-.0024)],0),(ring(.0315*wide,.0065,.0048),1),(ring(.0315*wide,-.0065,.0048),1),(ring(.0405*wide,0,.0052),1)): q=np.array(pts)*[sg,1]+[0,y]; q=U.drop(np.c_[spread(q,.002,bool(cl))[0],np.zeros(len(spread(q,.002,bool(cl))[0]))+.4],[0,0,-1.]); out.append(sweep(q[:-1] if cl else q,.00135,8,closed=bool(cl)))
        p=U.drop([[0,y,.4]],[0,0,-1.])[0]; out+=[lathe([[.0074,-.001],[.0074,.0012],[.0064,.0026],[.0058,.0022],[.0044,.0050],[.0024,.0064],[1e-6,.0068]],p,[0,.05,1],20)]
    out=[compact(c,~((c.v[c.f][:,:,1].max(1)>1.432)&(np.abs(c.v[c.f][:,:,0]).max(1)<.13))) for c in out]
    for e in holes: e=soften(spread(e,.004,True)[0][:-1],4,True); arm=np.array([np.sign(e[:,0].mean())*.72,-.62,0.]); rad=e-e.mean(0); rad=unit(rad-arm*(rad@arm)[:,None]); roll=e+rad*.003-arm*.002; R_=sweep(roll,.0072,16,closed=True,k=VELVET); out+=[R_,cord(Surface(R_),roll-arm*.0062+rad*.0035,.0017,closed=True,twisted=True)]
    return merge_list(out)
def belts(b,coat,tass):
    under=Surface(coat,*tass); out=[]; loop=around(under,np.array([0,1.036,.030]),[1,0,0],[0,0,1],240,.35,4); w=ribbon(under,loop,.046,.0050,LEATHER,closed=True,cols=15); out.append(w); U=Surface(w); c=240
    for g in (.0185,-.0185): out+=[stitches(U,loop+[0,g,0],.0072,.0046,.00065,closed=True)]
    out+=[cord(U,loop+[0,g,0],.0012,DARK,True) for g in (.0135,-.0135)]
    i=int(240*.225); p,n=U.land(loop[i:i+1]); d=loop[i+1]-loop[i-1]; out+=buckle(p[0]+n[0]*.001,d,n[0],.062,.050,.0034)
    for j in list(range(i-60,i-14,9))+list(range(i+12,i+64,9)): out.append(stud(U,loop[j%240],.0052,.0036))
    # хвіст паска
    s2=Surface(coat,w,*tass); x0=loop[(i+15)%240]; e=unit(loop[(i+15)%240]-loop[(i+5)%240]); tail=np.array([x0+[0,.004,.3],x0+[-.012,-.03,.3],x0+[-.018,-.09,.3],x0+[-.016,-.165,.3]]); tail=s2.drop(curve(tail,.003,.015),[0,0,-1.]); t=ribbon(s2,tail,.026,.0038,LEATHER,cols=11,gap=.002); out+=[t]; TT=Surface(t); out+=[stitches(TT,tail+[g,0,0],.0065,.004,.00055) for g in (.0098,-.0098)]; out+=[ribbon(TT,tail[-9:],.028,.0024,BRASS,cols=11),]+[stud(TT,tail[k],.0032,.002) for k in (12,20,28)]
    # портупея до піхов
    tilt=unit(np.array([1,-.34,.0])); hip=around(s2,np.array([-.004,.985,.032]),tilt,[0,0,1],240,.40,5); h=ribbon(s2,hip,.030,.0042,DARK,closed=True,cols=13,gap=.001); H=Surface(h); out+=[h]+[stitches(H,hip+[0,g,0],.0068,.0042,.0006,closed=True) for g in (.0115,-.0115)]; i=int(240*.31); p,n=H.land(hip[i:i+1]); out+=buckle(p[0],hip[i+1]-hip[i-1],n[0],.040,.034,.0027)+[stud(H,hip[(i+j)%240],.0036,.0024) for j in (-30,-22,-14,14,22,30)]
    # сумка
    P=hip[int(240*.485)]; nrm=unit(s2.near(P[None])[0][0]*[1,0,1]); side=np.cross([0,1,0],nrm); cen=P+nrm*.030-np.array([0,.048,0]); se=lambda t,e:np.sign(t)*np.abs(t)**e; la=np.linspace(-np.pi/2,np.pi/2,44); lo=np.linspace(0,2*np.pi,88,endpoint=False)
    def blob(sx,sy,sz,e1=.55,e2=.6,cut=None,k=LEATHER,lift=0): 
        X=se(np.cos(la),e1)[:,None]*se(np.cos(lo),e2)[None]*sx; Z=se(np.cos(la),e1)[:,None]*se(np.sin(lo),e2)[None]*sz; Yy=np.repeat((se(np.sin(la),e1)*sy)[:,None],88,1); X=X*(1+.10*(-Yy/sy)); Z=Z*(1+.22*(-Yy/sy)); q=cen+X[...,None]*side+Yy[...,None]*np.array([0,1.,0])+Z[...,None]*nrm; g=grid(q,np.stack(np.broadcast_arrays(lo[None]*.045,Yy),-1),True,k=k); 
        if (g.normals()*(g.v-cen)).sum()<0: g.f=g.f[:,::-1]
        return g,X,Yy,Z
    bag,_,_,_=blob(.050,.046,.026); out.append(bag); fl,X,Y_,Z=blob(.0525,.0485,.0290,k=DARK); keep=trim(fl,np.minimum((Y_+.018*np.cos(np.clip(X/.052,-1,1)*np.pi/2)-.002*0).reshape(-1)+.004,(Z.reshape(-1)+.020))); out+=line_cloth(keep,LEATHER,.0025); FS=Surface(keep); lp=max(borders(keep.f),key=len); out+=[cord(FS,keep.v[lp[:-1]],.0016,LEATHER,True)]; front=cen+nrm*.034-np.array([0,.020,0]); q=FS.drop(front[None]+nrm*.05,-nrm)[0]; out+=[lathe([[.0105,-.001],[.0105,.0016],[.0088,.0030],[.0066,.0022],[.0052,.0048],[1e-6,.0062]],q,nrm,22)]
    for dx,r,hh,tl in ((-.016,.0075,.060,.10),(.004,.0065,.075,-.12),(.021,.0055,.055,.2)): base=cen+side*dx+np.array([0,.028,0])-nrm*.006; ax=unit(np.array([0,1.,0])+side*tl); out+=[lathe([[r,0],[r,hh],[r*.82,hh+.0004],[r*.8,hh-.012],[1e-6,hh-.012]],base,ax,20,LINEN),lathe([[r+.0002,hh*.8],[r+.0012,hh*.8+.001],[r+.0012,hh*.8+.004],[r+.0002,hh*.8+.005]],base,ax,20,VELVET)]
    return merge_list(out)
def strap(b,*layers):
    """Перев'язь лютні: з-під крила коміра справа навскіс до лівого боку, далі ховається під плащем."""
    under=Surface(*layers); marks=np.array([[-.074,1.488,.09],[-.080,1.446,.15],[-.071,1.400,.20],[-.008,1.300,.22],[.070,1.195,.20],[.135,1.120,.13],[.165,1.085,.03],[.150,1.075,-.06]])
    line=curve(marks,.004,.04); p,n=under.land(line,reach=.09); p=soften(p,6); w=ribbon(under,p,.034,.0052,LEATHER,cols=13,smooth=3); w.v=w.v-w.normals()*(.003*ease(1.415,1.445,w.v[:,1]))[:,None]; U=Surface(w); out=[w]+[stitches(U,p+[g*.72,g*.70,0],.0072,.0044,.0006) for g in (.0132,-.0132)]
    i=int(len(p)*.36); q,m=U.land(p[i:i+1]); out+=buckle(q[0]+m[0]*.001,p[i+2]-p[i-2],m[0],.048,.040,.0028)
    return merge_list(out+[stud(U,p[j],.0040,.0028) for j in (i+9,i+15,i+21,i-9,i-15)])
def brooches(b,cl,coll,coat_,cw):
    out=[]; ends=[]; s=Surface(cl,coll); over=Surface(cl,coll,coat_,kept("shirt"),cw)
    for j,sg in ((0,1),(299,-1)):
        g=cl.v.reshape(300,300,3); p=g[6,min(max(j,8),291)]; q=s.drop([[p[0],p[1]-.004,.4]],[0,0,-1.])[0]; n=unit(np.array([sg*.30,.18,1.])); c=q+n*.002; ends.append((c,n)); out+=[lathe([[.0205,-.003],[.0205,.0012],[.0192,.0030],[.0172,.0030],[.0160,.0016],[.0118,.0022],[.0106,.0052],[.0092,.0060],[.0084,.0052]],c,n,40),lathe(dome(.0088,.0052),c+n*.0042,n,24,GEM)]; x=unit(np.cross(n,[0,1,0])); y=np.cross(x,n); out+=[lathe(dome(.0017,.0017),c+n*.0016+(x*np.cos(a)+y*np.sin(a))*.0140,n,10) for a in np.linspace(0,2*np.pi,18,endpoint=False)]
    from scipy.ndimage import maximum_filter1d
    A,B=ends[0][0]+[-.016,-.010,.004],ends[1][0]+[.016,-.010,.004]
    for sag in (.046,.080):
        t=np.linspace(-1,1,240)[:,None]; line=lerp(A,B,(t+1)/2)-np.array([0,1,0])*sag*(np.cosh(1.3)-np.cosh(1.3*t))/(np.cosh(1.3)-1); d=over.drop(np.c_[line[:,:2],line[:,2]*0+.4],[0,0,-1.])[:,2]+.0042; need=maximum_filter1d(d,25); need=np.maximum(gaussian_filter(need,9),d); line[:,2]=np.where(np.abs(t[:,0])>.96,np.maximum(line[:,2],d),need); line,L=spread(line,.0074)
        for i in range(len(line)-1):
            m=(line[i]+line[i+1])/2; w=unit(line[i+1]-line[i]); up=np.array([0,.5,.86]) if i%2 else np.array([0,.86,-.5]); up=unit(up-w*(up@w)); a=np.linspace(0,2*np.pi,16,endpoint=False); out.append(sweep(m+w*(np.cos(a)*.0056)[:,None]+up*(np.sin(a)*.0036)[:,None],.00125,7,closed=True))
    return merge_list(out)
DUMMY=None
def hems(tass,cl,wings,shirt_):
    """Підкладка й облямівка: поли, крильця, плащ, шнурівка сорочки."""
    out=[]
    for t in tass:
        t.k[:]=JACQUARD if t.facts["over"] else VELVET; s=Surface(t); top=t.v[:,1].max(); e=t.v[max(borders(t.f),key=len)[:-1]]; i=int(np.argmax(e[:,1]-.0*np.abs(e[:,0]))); e=np.roll(e,-i,0); e=e[e[:,1]<top-.012]; gap=np.linalg.norm(np.diff(e,axis=0),axis=1); cutat=int(gap.argmax()); e=np.roll(e,-(cutat+1),0) if gap.max()>.02 else e; out+=line_cloth(t,SATIN,.0030,VELVET); mid=t.v.mean(0); pick=lambda sd: ribbon(s,e,.0125,.0016,side=sd); A,B=pick(1),pick(-1); near=lambda r:np.linalg.norm(r.v-mid,axis=1).mean(); r=A if near(A)<near(B) else B; out+=[r,cord(s,e,.0016,sink=.1)]
        rows=9; inner=r.v.reshape(-1,rows,3); side_=0 if np.linalg.norm(inner[:,0]-mid,axis=1).mean()<np.linalg.norm(inner[:,-1]-mid,axis=1).mean() else -1; out.append(cord(s,inner[:,side_],.00105,smooth=0))
    for c in wings:
        s=Surface(c); L=min(borders(c.f),key=lambda l:-np.abs(c.v[l][:,0]).max()); e=c.v[L[:-1]]; mid=c.v.mean(0)+[np.sign(c.v[:,0].mean())*-.08,.09,0]; A,B=[ribbon(s,e,.0085,.0014,side=sd,closed=True,smooth=.6) for sd in (1,-1)]; near=lambda r:np.linalg.norm(r.v-mid,axis=1).mean(); out+=line_cloth(c,SATIN,.0030,VELVET)+[A if near(A)<near(B) else B,cord(s,e,.0015,closed=True,smooth=.6,sink=.1)]
    n=cl.normals(); 
    if (n[:,2]*(cl.v[:,2]<-.1)).sum()>0: cl=Cloth(cl.v,cl.uv,cl.f[:,::-1],cl.k); n=-n
    G,N_=cl.v.reshape(300,300,3),n.reshape(300,300,3); lined=line_cloth(cl,SATIN,.0034,CLOAK); lined[1].v=cl.v.copy(); out+=lined
    def strip(pts,nrm,wide=.024,cols=13):
        """Тасьма повторює сітку плаща, тож лягає в кожну складку й не чіпляється за загин."""
        far=np.concatenate([np.zeros((len(pts),1)),np.linalg.norm(np.diff(pts,axis=1),axis=2).cumsum(1)],1); t=np.linspace(.001,wide,cols); look=lambda a:np.array([[np.interp(t,f,x[:,k]) for k in range(3)] for f,x in zip(far,a)]).transpose(0,2,1); p,m=look(pts),unit(look(nrm)); x=np.linspace(-1,1,cols); rise=.0004+.0013*(1-np.abs(x)**6); L=np.concatenate([[0],np.linalg.norm(np.diff(p[:,cols//2],axis=0),axis=1).cumsum()]); r=grid(p+m*rise[None,:,None],np.stack(np.broadcast_arrays(L[:,None],(x[None]+1)/2),-1),k=BRAID)
        if (r.normals()*m.reshape(-1,3)).sum()<0: r.f=r.f[:,::-1]
        return [r]+[sweep(p[:,j]+m[:,j]*.0010,.0012,7) for j in (0,-1)]
    for way in (1,-1): q=G[14:,::way][:,:60]; out+=strip(q,N_[14:,::way][:,:60])
    out+=strip(G[::-1][:60].transpose(1,0,2),N_[::-1][:60].transpose(1,0,2))
    B_=Surface(Cloth(DUMMY.v,DUMMY.v[:,:2],DUMMY.f)); line=curve(np.array([[-.062,1.535,0],[-.050,1.500,0],[-.022,1.455,0],[0,1.438,0],[.022,1.455,0],[.050,1.500,0],[.062,1.535,0]]),.002,.02); d=B_.drop(np.c_[line[:,:2],line[:,2]*0+.4],[0,0,-1.]); d[:,2]+=.0016; d=soften(d,1.5); out.append(rope(d,.0011,SOLE)); m=d[len(d)//2]
    out+=[sweep(m+[0,-.0035,.0012]+np.stack([0*np.linspace(0,6.02,16),.0032*np.cos(np.linspace(0,6.02,16)),.0026*np.sin(np.linspace(0,6.02,16))],1),.0008,8,closed=True),lathe([[.0085,0],[.0095,.0008],[.0095,.0022],[.0080,.0030],[.0062,.0026],[1e-6,.0026]],m+[0,-.0155,.0008],[0,.05,1.],40),lathe(dome(.0048,.0026),m+[0,-.0155,.0032],[0,.05,1.],20,GEM)]
    return merge_list(out)
if __name__=="__main__":
    b=Dummy(); body=compact(Cloth(b.v,b.v[:,:2],b.f),(np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.2)); load=lambda n:pickle.load(open(CUT/f"made_{n}.pkl","rb")); coat=load("coat"); save=lambda n,c:(pickle.dump(c,open(CUT/f"made_{n}.pkl","wb")),print(n,sum(len(x.f) for x in merge_list(c)))); want=lambda n:len(sys.argv)<3 or n in sys.argv[1:]
    if want("boots"): x=boot(b); save("boots",x+mirror(x))
    if want("bracers"): x=bracer(b); save("bracers",x+mirror(x))
    if want("trims"): save("trims",coat_trims(b,coat))
    if want("belts"): save("belts",belts(b,coat,load("tassets")))
    if want("strap"): save("strap",strap(b,coat,kept("shirt"),*load("yoke")))
    if want("brooches"): save("brooches",brooches(b,load("cloak"),load("collar"),coat,load("cowl")))
    if want("hems"): DUMMY=b; save("hems",hems(load("tassets"),load("cloak"),load("wings"),split(kept("shirt"))))
