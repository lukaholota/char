"""Зброя, посох і щит. Початок координат — хват, +Y — до вістря, +Z — лезо; розміри для героя 1,8 м.

python cut_weapons.py [назва…] → cut/<назва>-*.bin
"""
import sys
from cut_gear import *
TAU=2*np.pi
X_,Y_,Z_=np.eye(3)

def crisp(poly,e=.06):
    """Кожен кут — дві близькі точки: грань лишається пласкою, ребро блищить."""
    p=np.asarray(poly,float); a=p+(np.roll(p,1,0)-p)*e; b=p+(np.roll(p,-1,0)-p)*e; return np.stack([a,b],1).reshape(-1,2)
def round_section(n): t=np.linspace(0,TAU,n,endpoint=False); return np.stack([np.cos(t),np.sin(t)],1)
RHOMB=crisp([[1,0],[0,1],[-1,0],[0,-1]],.03); BOX=crisp([[1,-1],[1,1],[-1,1],[-1,-1]],.07); OCT=crisp(round_section(8),.12)
FULLER=np.concatenate([crisp([[.62,.36],[0,1],[-.62,.36]],.05),[[-.62,.34],[-.28,.12],[-.28,-.12],[-.62,-.34]],crisp([[-.62,-.36],[0,-1],[.62,-.36]],.05),[[.62,-.34],[.28,-.12],[.28,.12],[.62,.34]]])
def loft(at,wide,tall,section,k,a=X_,b=Z_,caps=True,tile=1.):
    """Переріз section уздовж точок at; wide/tall — піврозміри за осями a і b."""
    at=np.asarray(at,float); n=len(at); w,h=[np.broadcast_to(np.asarray(q,float),(n,)) for q in (wide,tall)]; a,b=[np.broadcast_to(np.asarray(q,float),(n,3)) for q in (a,b)]
    p=at[:,None]+a[:,None]*(section[None,:,:1]*w[:,None,None])+b[:,None]*(section[None,:,1:]*h[:,None,None])
    if caps: ends=[np.concatenate([(p[i].mean(0)+(p[i]-p[i].mean(0))*q)[None] for q in qs]) for i,qs in ((0,(1e-4,.94)),(-1,(.94,1e-4)))]; p=np.concatenate([ends[0],p,ends[1]])
    mid=p.mean(1); far=np.r_[0,np.linalg.norm(np.diff(mid,axis=0),axis=1).cumsum()]; ring=np.r_[0,np.linalg.norm(np.diff(p[len(p)//2],axis=0),axis=1).cumsum()]; uv=np.stack(np.broadcast_arrays(ring[None],far[:,None]),-1)*tile; c=grid(p,uv,True,k)
    if (c.normals()*(c.v-np.repeat(mid,p.shape[1],0))).sum()<0: c.f=c.f[:,::-1]
    return c
up=lambda y,x=0.,z=0.: np.stack(np.broadcast_arrays(x,y,z),-1)
def blade(y0,y1,wide,thick,section=FULLER,tip=.10,k=STEEL,rows=60):
    t=np.linspace(0,1,rows)**.8; y=lerp(y0,y1,t); end=np.clip((y1-y)/tip,0,1); return loft(up(y),thick*(1-.45*t)*end**.35+.0002,wide(t)*np.sqrt(1-(1-end)**1.9)+.0002,section,k)
def grip(y0,y1,r,k=DARK,turns=None,flat=.8,swell=.12):
    t=np.linspace(0,1,120); y=lerp(y0,y1,t); n=turns or int((y1-y0)/.0065); body=r*(1+swell*np.sin(np.pi*t))+.0007*np.abs(np.sin(np.pi*n*t)); out=[loft(up(y),body*flat,body,round_section(28),k)]
    for q in (.02,.98): out.append(lathe([[r*1.18,-.003],[r*1.24,0],[r*1.18,.003],[r*.9,.0035]],up(lerp(y0,y1,q)),Y_,28,BRASS))
    return out
def wheel(y,r=.026,k=STEEL): return [lathe([[1e-6,-.012],[r*.45,-.012],[r*.55,-.0085],[r*.93,-.0075],[r,-.004],[r,.004],[r*.93,.0075],[r*.55,.0085],[r*.45,.012],[1e-6,.012]],[0,y,0],X_,40,k),*[lathe(dome(r*.36,.002),[s*.0115,y,0],[s,0,0],24,BRASS) for s in (1,-1)]]
def guard(y,half,drop=.0,k=STEEL,thick=.0085,flare=1.7):
    z=np.linspace(-1,1,41); body=thick*(.8+(flare-.8)*np.abs(z)**3); return [loft(np.stack([0*z,y+drop*np.abs(z)**2,z*half],1),body*.75,body,OCT,k,a=X_,b=Y_),loft(up(np.linspace(y-.010,y+.013,8)),.0135,.026,BOX,k),*[lathe(dome(.0075,.004),[s*.0135,y+.001,0],[s,0,0],20,BRASS) for s in (1,-1)]]
def haft(y0,y1,r,k=RIB,sway=.0,rows=90,oval=1.25):
    t=np.linspace(0,1,rows); y=lerp(y0,y1,t); return loft(up(y,z=sway*np.sin(np.pi*t*1.4)),r*(1+.10*np.sin(t*7)),r*oval*(1+.10*np.sin(t*7)),round_section(20),k,tile=1.)
def wrap_cord(y0,y1,r,k=LEATHER,pitch=.011,oval=1.25,thick=.0024):
    n=int((y1-y0)/pitch); a=np.linspace(0,n*TAU,n*22); y=lerp(y0,y1,a/a[-1]); return sweep(np.stack([np.cos(a)*r,y,np.sin(a)*r*oval],1),thick,6,k=k)
def collar_ring(y,r,h=.012,k=STEEL,oval=1.25): return loft(up(np.linspace(y-h/2,y+h/2,6)),r*np.array([.96,1.04,1.04,1.04,1.04,.96]),r*oval*np.array([.96,1.04,1.04,1.04,1.04,.96]),round_section(24),k)

def sword(): return [blade(.062,.86,lambda t:.0265-.0085*t,.0042),*guard(.055,.098,.012),*grip(-.052,.046,.0138),*wheel(-.073)]
def sheath(length,wide,k=LEATHER,mouth=-.0):
    """Устя на рівні хрестовини; низ і пояс — латунь."""
    y=np.linspace(mouth,length,60); t=(y-mouth)/(length-mouth); w=wide*(1-.30*t); end=np.clip((length-y)/.05,0,1)**.4; body=loft(up(y),.0095*(.55+.45*end),w*(.35+.65*end),round_section(32),k); out=[body]
    for a,b in ((mouth-.004,mouth+.045),(length-.085,length+.003)): q=np.linspace(a,b,24); tq=(q-mouth)/(length-mouth); e=np.clip((length+.004-q)/.05,0,1)**.4; edge=1+.10*np.exp(-((q-a)/.004)**2)+.10*np.exp(-((q-b)/.004)**2)*(b<length); out.append(loft(up(q),.0108*(.55+.45*e)*edge,(wide*(1-.30*tq)+.0014)*(.35+.65*e)*edge,round_section(32),BRASS))
    for q in (.05,.17): y0=mouth+q; r=(wide*(1-.30*q/length)); out.append(loft(up(np.linspace(y0+.012,y0+.030,6)),.0115,r+.002,round_section(32),DARK)); out.append(sweep(np.stack([.0135+.009*np.sin(np.linspace(0,TAU,24,endpoint=False)),y0+.021+.009*np.cos(np.linspace(0,TAU,24,endpoint=False)),0*np.zeros(24)],1),.0016,8,closed=True,k=BRASS))
    s=Surface(body); out.append(cord(s,np.stack([0*np.linspace(0,1,30)-.012,np.linspace(mouth+.05,length-.09,30),0*np.linspace(0,1,30)],1),.0011,DARK)); return out
def dagger(): return [blade(.048,.30,lambda t:.0165-.004*t,.0036,RHOMB,.09,rows=36),*guard(.043,.044,-.006,thick=.006),*grip(-.045,.036,.0118),lathe([[1e-6,-.013],[.009,-.012],[.014,-.006],[.015,0],[.012,.006],[.008,.009]],up(-.056),Y_,28,BRASS,8,.10)]
def axe():
    z=np.linspace(-.030,.118,60); q=np.clip((z-.014)/.104,0,1); hi=.030+.050*q**1.7-.004*np.sin(np.pi*q); lo=-.030-.085*q**1.35+.010*np.sin(np.pi*q); y=.40; thick=np.interp(z,[-.030,-.016,.014,.03,.09,.108,.118],[.012,.0165,.0165,.0095,.0052,.0030,.0003]); bow=.010*np.abs(np.linspace(-1,1,9))**2
    head=loft(np.stack([0*z,y+(hi+lo)/2,z],1),thick,(hi-lo)/2,BOX_FINE,STEEL,a=X_,b=Y_); d=(head.v[:,1]-y+.02)/.09; edge=ease(.05,.118,head.v[:,2]); head.v[:,2]-=edge*.016*d**2; s=Surface(head); out=[head,haft(-.17,.455,.0125,sway=.004),wrap_cord(-.10,.09,.0135),loft(up(np.linspace(.44,.462,6)),.0145,.019,BOX,STEEL),lathe([[1e-6,-.010],[.012,-.009],[.0185,-.002],[.0175,.006],[.012,.010]],up(-.172),Y_,24,STEEL),collar_ring(.105,.0137,.010,BRASS),collar_ring(-.115,.0137,.010,BRASS)]
    for sg in (1,-1):
        for k_,r in ((0,.020),(1,.012)): a=np.linspace(0,TAU,40,endpoint=False); out.append(cord(s,np.stack([sg*.03+0*a,y-.010+r*np.sin(a)*(1.15),.052+r*np.cos(a)],1),.0011,BRASS,closed=True))
        out.append(cord(s,np.stack([0*z[14:52]+sg*.03,(y+hi-.009)[14:52],z[14:52]],1),.0011,BRASS)); out.append(cord(s,np.stack([0*z[14:52]+sg*.03,(y+lo+.009)[14:52],z[14:52]],1),.0011,BRASS))
    return out
def fine_box(n=9): e=np.linspace(-1,1,n)[1:-1]; return np.concatenate([[[1,-.985]],np.stack([0*e+1,e],1),[[1,.985],[.93,1],[-.93,1],[-1,.985]],np.stack([0*e-1,e[::-1]],1),[[-1,-.985],[-.93,-1],[.93,-1]]])
BOX_FINE=fine_box()
def hammer():
    y=.42; face=np.linspace(.0,.072,20); w=np.interp(face,[0,.022,.030,.044,.050,.066,.072],[.018,.018,.0135,.0135,.024,.025,.0215]); back=np.linspace(0,-.105,24); q=-back/.105
    return [loft(np.stack([0*face,0*face+y,face+.012],1),w,w,OCT,STEEL,a=X_,b=Y_),loft(np.stack([0*back,y-.030*q**2,back-.012],1),.0165*(1-q)**.8+.0006,.0185*(1-q)**.8+.0006,BOX,STEEL,a=X_,b=Y_),loft(up(np.linspace(y-.028,y+.030,10)),.0195,.0215,OCT,STEEL),loft(up(np.linspace(y+.028,y+.115,16)),.0095*np.linspace(1,0,16)**.8+.0004,.0095*np.linspace(1,0,16)**.8+.0004,RHOMB,STEEL),haft(-.19,y,.0125,k=RIB,oval=1.1),
        *[loft(np.stack([0*np.linspace(0,1,10)+sg*.0145,lerp(y-.030,y-.17,np.linspace(0,1,10)),0*np.linspace(0,1,10)],1),.0020,.0075*(1-.3*np.linspace(0,1,10)),BOX,STEEL) for sg in (1,-1)],*[lathe(dome(.004,.0025),[sg*.0163,y-d,0],[sg,0,0],14,BRASS) for sg in (1,-1) for d in (.06,.10,.14)],wrap_cord(-.12,.08,.0136,oval=1.1),collar_ring(.092,.0138,.010,BRASS,1.1),collar_ring(-.132,.0138,.010,BRASS,1.1),lathe([[1e-6,-.012],[.012,-.011],[.019,-.003],[.018,.006],[.012,.010]],up(-.192),Y_,24,STEEL)]
def mace():
    y=.40; out=[haft(-.17,y-.04,.0118,k=STEEL,oval=1.),lathe([[.0135,-.052],[.018,-.048],[.018,-.040],[.015,-.036],[.017,.036],[.021,.044],[.015,.052],[.011,.060],[.013,.066],[.007,.080],[1e-6,.092]],up(y),Y_,32,STEEL),wrap_cord(-.10,.09,.0128,oval=1.),collar_ring(.102,.0130,.012,BRASS,1.),collar_ring(-.112,.0130,.012,BRASS,1.),lathe([[1e-6,-.014],[.012,-.012],[.019,-.003],[.018,.006],[.012,.010]],up(-.172),Y_,24,BRASS,10,.12)]
    for i in range(8):
        a=i*TAU/8; o=np.array([np.sin(a),0,np.cos(a)]); t=np.linspace(-1,1,33); reach_=.020+.036*(1-np.abs(t)**1.7)*(1-.25*np.exp(-((t+.45)/.18)**2)); half=np.stack([0*t],1); out.append(loft(up(y+t*.050)+o*(.010+reach_/2)[:,None],.0036*(1-.3*np.abs(t)),reach_/2,crisp([[.25,1],[-.25,1],[-1,.35],[-1,-1],[1,-1],[1,.35]],.05),STEEL,a=np.cross(Y_,o),b=o))
    return out
def greatsword():
    hooks=[]
    for sg in (1,-1): t=np.linspace(0,1,18); hooks.append(loft(np.stack([0*t,.185+.030*t**1.6,sg*(.016+.044*t)],1),.0045*(1-t)**.6+.0003,.014*(1-t)**.7+.0004,RHOMB,STEEL,a=X_,b=Y_))
    return [blade(.075,1.16,lambda t:.0325-.0085*t,.0052,tip=.14,rows=80),loft(up(np.linspace(.07,.18,12)),.0068,.0245,BOX,DARK),*hooks,*guard(.062,.152,.018,thick=.0105,flare=1.8),*grip(-.265,.050,.0155,LEATHER),collar_ring(-.10,.0150,.012,BRASS,1.15),*wheel(-.292,.031)]
def spear():
    t=np.linspace(0,1,50); y=lerp(.86,1.16,t); leaf=np.interp(t,[0,.06,.22,.38,.70,1],[.010,.012,.030,.0335,.019,.0004]); return [haft(-1.0,.80,.0135,k=RIB,rows=140,oval=1.),loft(up(y),np.interp(t,[0,.2,1],[.0095,.0062,.0004]),leaf,RHOMB,STEEL),lathe([[.0145,-.13],[.0165,-.125],[.0155,-.118],[.0135,.0],[.0165,.010],[.0165,.020],[.011,.028]],up(.84),Y_,28,STEEL),
        *[lathe(dome(.004,.0025),[sg*.0150,.75,0],[sg,0,0],14,BRASS) for sg in (1,-1)],wrap_cord(-.11,.11,.0142,oval=1.),wrap_cord(.60,.69,.0142,k=CLOAK,oval=1.,thick=.0032),collar_ring(-.12,.0142,.010,BRASS,1.),collar_ring(.12,.0142,.010,BRASS,1.),lathe([[1e-6,-.10],[.006,-.085],[.0145,-.02],[.0150,.045],[.0140,.05]],up(-.92),Y_,24,STEEL)]
def staff():
    rng=np.random.default_rng(8); y=np.linspace(-1.11,.62,240); t=(y+1.11)/1.73; bend=.010*np.stack([np.sin(t*8.3)+.5*np.sin(t*19),0*t,np.cos(t*7.1)+.4*np.sin(t*23+1)],1)*ease(0,.1,t)[:,None]*(1-.85*np.exp(-(y/.16)**2))[:,None]; knots=sum(np.exp(-((y-k)/.018)**2)*h for k,h in ((-.72,.35),(-.31,.28),(.27,.4),(.49,.3))); r=(.0135+.0035*t)*(1+knots); a=round_section(26); twist=1+.07*np.cos(np.arange(26)/26*TAU*4)
    out=[loft(up(y)+bend,r,r,a*twist[:,None],RIB)]; top=up(.62)+bend[-1:]*1.
    for i in range(4):
        q=np.linspace(0,1,44); turn=i*TAU/4+q*1.5+.3; rad=np.interp(q,[0,.12,.45,.80,1],[.008,.024,.055,.050,.022]); rad=gaussian_filter(rad,3,mode="nearest"); h=.235*q**.95; out.append(sweep(top+np.stack([np.sin(turn)*rad,h-.02,np.cos(turn)*rad],1),.0125*(1-.62*q)*(1+.10*np.sin(q*21+i)),12,k=RIB))
    c=top[0]+[0,.112,0]; g=np.array([[0,-.054],[.024,-.020],[.0285,.012],[.0165,.040],[0,.062]]); hexa=np.stack([np.cos(np.arange(6)*TAU/6),np.sin(np.arange(6)*TAU/6)],1); out.append(loft(c+np.outer(g[:,1],Y_),g[:,0]+1e-4,g[:,0]+1e-4,crisp(hexa,.05),GEM,caps=False))
    s=Surface(out[0]); out+=[wrap_cord(-.12,.12,.0168,k=LEATHER,oval=1.,pitch=.012),collar_ring(-.13,.0170,.014,BRASS,1.),collar_ring(.13,.0170,.014,BRASS,1.),lathe([[.0185,-.020],[.0225,-.014],[.021,0],[.0225,.014],[.0185,.020]],top[0]+[0,-.015,0],Y_,28,BRASS,8,.08),lathe([[1e-6,-.03],[.010,-.028],[.0145,-.01],[.0150,.05],[.0140,.055]],up(-1.095)+bend[0],Y_,22,STEEL)]; return out
def bow():
    q=np.linspace(-1,1,161); a=np.abs(q); y=.71*q*(1-.10*a**3); z=.012-.150*ease(.10,.86,a)*a+.085*ease(.80,1.,a); path=np.stack([0*q,y,z],1); path=np.stack([gaussian_filter(path[:,k],2.5,mode="nearest") for k in range(3)],1); way=unit(np.gradient(path,axis=0)); nor=np.cross(way,X_); wide=np.interp(a,[0,.09,.15,.45,.92,1],[.0125,.0125,.0185,.0165,.0075,.0055]); deep=np.interp(a,[0,.09,.15,.9,1],[.0165,.0165,.0095,.0062,.0055])
    out=[loft(path,wide,deep,OCT,RIB,a=X_,b=nor),wrap_cord(-.052,.052,.0136,k=LEATHER,oval=1.35,pitch=.0095)]; [out.append(lathe([[.0,-.018],[.0080,-.014],[.0072,0],[.0045,.012],[1e-6,.020]],path[i],way[i]*s,16,HORN)) for i,s in ((3,-1),(-4,1))]
    for s in (1,-1):
        for d in (.30,.62): i=int(np.argmin(np.abs(q-s*d))); out.append(loft(path[i-3:i+4],wide[i]*1.10,deep[i]*1.16,OCT,DARK,a=X_,b=nor[i-3:i+4]))
    ends=[path[5]+[0,0,-.006],path[-6]+[0,0,-.006]]; out.append(sweep(np.linspace(ends[0],ends[1],40),.0013,6,k=GUT)); out.append(wrap_cord(-.05,.05,.0014,k=DARK,oval=1.,pitch=.0022,thick=.0007).__class__(*[None]*4) if False else sweep(lerp(ends[0][None],ends[1][None],np.linspace(.46,.54,12)[:,None]),.0022,8,k=DARK)); return out
def crossbow():
    y=np.linspace(-.27,.36,70); t=(y+.27)/.63; tall=np.interp(t,[0,.06,.22,.36,.55,1],[.030,.033,.020,.018,.021,.017]); drop=np.interp(t,[0,.25,.45,1],[-.026,-.012,.016,.020]); drop=gaussian_filter(drop,4,mode="nearest"); wide=np.interp(t,[0,.2,.4,1],[.016,.0145,.018,.0165]); stock=loft(np.stack([0*y,y,.030+drop],1),wide,tall,BOX_FINE,RIB,a=X_,b=Z_); out=[stock]
    q=np.linspace(-1,1,81); a=np.abs(q); prod=np.stack([.345*q,.335-.120*a**1.8,.056+0*q],1); way=unit(np.gradient(prod,axis=0)); out.append(loft(prod,.0062*(1-.35*a),.0165*(1-.55*a),BOX,STEEL,a=np.cross(way,Z_),b=Z_)); tips=[prod[1],prod[-2]]; nut=np.array([0,.085,.070]); out.append(sweep(curve([tips[0],nut+[-.012,.002,0],nut+[.012,.002,0],tips[1]],.006,.006),.0018,8,k=GUT)); [out.append(lathe([[.0,-.012],[.0085,-.009],[.0085,.009],[0,.012]],p,Z_,14,STEEL)) for p in tips]
    out.append(lathe([[1e-6,-.013],[.0135,-.012],[.0135,.012],[1e-6,.013]],nut-[0,.004,.006],X_,26,HORN)); s=np.linspace(0,1,30); out.append(sweep(np.stack([0*s,.02+.030*np.sin(s*np.pi)-.075*s,.018-.040*np.sin(s*np.pi*.8)-.012*s],1),.0030,8,k=STEEL)); lash=np.linspace(0,TAU*5,160); out.append(sweep(np.stack([.0215*np.cos(lash)*1.1,.318+.018*np.sin(lash*.2),.050+.030*np.sin(lash)],1),.0028,6,k=GUT)); a_=np.linspace(0,np.pi,30); out.append(sweep(np.stack([.030*np.cos(a_),.36+.055*np.sin(a_),.045+0*a_],1),.0042,10,k=STEEL)); out+=[loft(np.stack([0*s,.11+.25*s,.0695+0*s],1),.0032,.0022,BOX,HORN,a=X_,b=Z_),loft(np.stack([0*s,.09+.24*s,.0755+0*s],1),.0036,.0036,round_section(12),SPRUCE),loft(np.stack([0*s[:12],.33+.045*s[:12]/s[11],.0755+0*s[:12]],1),np.linspace(.0062,.0003,12),np.linspace(.0062,.0003,12),RHOMB,STEEL,a=X_,b=Z_)]
    body=Surface(stock); 
    for sg in (1,-1): out.append(loft(np.stack([0*s+sg*.0180,-.02+.19*s,.050+.004*s],1),.0018,.0075,BOX,BRASS,a=X_,b=Z_)); out+=[lathe(dome(.0036,.0022),[sg*.0198,-.01+d,.0505],[sg,0,0],14,STEEL) for d in (0,.06,.12,.165)]
    out.append(loft(np.stack([0*s[:8],np.linspace(-.279,-.262,8),0*s[:8]+.004],1),.0180,.035,BOX_FINE,BRASS,a=X_,b=Z_)); return out
def shield():
    u=np.linspace(-1,1,97); v=np.linspace(0,1,121); half=.290*np.interp(v,[0,.30,.55,.75,.90,1],[1,1.02,.90,.66,.34,.012]); half=gaussian_filter(half,3,mode="nearest"); y=.36-.80*v; X=u[None]*half[:,None]; Y=np.broadcast_to(y[:,None],X.shape)+.022*(1-np.abs(u)[None]**2)*(1-v[:,None])**4; Z=.018-.62*X**2-.10*(Y+.02)**2; edge=np.minimum((1-np.abs(u))[None]*half[:,None],np.minimum((v*.8)[:,None],9)); p=np.stack([X,Y,Z],-1); c=grid(p,np.stack([X,Y],-1),k=VELVET); c=outward_to(c,Z_); c=split(c); snap=lambda q,line: np.where(np.abs(q-line)<.0017,line,q); c.v[:,0]=snap(snap(c.v[:,0],.036),-.036); c.v[:,1]=snap(snap(c.v[:,1],.111),.039); x,yy,_=c.v.T
    cross=np.maximum(.036-np.abs(x),.036-np.abs(yy-.075)); c.v[:,2]+=.0032*ease(-.0015,.0015,cross); mid=c.v[c.f].mean(1); c.k=np.where(np.maximum(.036-np.abs(mid[:,0]),.036-np.abs(mid[:,1]-.075))>0,BRAID_FLAT,VELVET); back=Cloth(c.v-[0,0,.010],c.uv.copy(),c.f[:,::-1].copy(),RIB); s=Surface(c); rim=np.concatenate([p[0],p[1:,-1],p[-1,::-1][1:],p[1:-1,0][::-1]]); rim=soften(spread(rim,.006,True)[0][:-1],1.,True)-[0,0,.005]
    out=[c,back,sweep(rim,.0105,14,closed=True,k=STEEL)]; inner=rim*[.90,.90,1]+[0,.008,0]; out+=[stud(s,q,.0062,.0045) for q in spread(rim*[.945,.955,1]+[0,.004,0],.062,True)[0][:-1]]; boss=s.land(np.array([[0,.075,.05]]))[0][0]; out[0]=[compact(c,c.k==VELVET),compact(c,c.k==BRAID_FLAT),lathe([[.092,-.004],[.092,.002],[.084,.0045],[.071,.0045],[.066,.011],[.058,.028],[.040,.043],[.018,.050],[.012,.0515],[.009,.060],[1e-6,.064]],boss,Z_,64,STEEL)]; out.append(lathe([[.094,-.002],[.096,.002],[.094,.005],[.090,.0055]],boss,Z_,64,BRASS)); out+=[stud(s,boss+[.080*np.cos(a),.080*np.sin(a),0.03],.0048,.0085) for a in np.arange(8)*TAU/8]
    a=np.linspace(0,np.pi,32); out.append(loft(np.stack([0*a+.06,.070*np.cos(a),-.012-.128*np.sin(a)],1),.0020,.021,BOX,LEATHER,a=unit(np.stack([0*a,np.cos(a),-np.sin(a)],1)),b=X_))
    fist,along=np.array([-.19,.017,-.097]),unit(np.array([0,.9,-.4])); top,low=fist+along*.056,fist-along*.056; out.append(sweep(curve([[-.19,top[1]+.016,-.012],top+[0,.012,.022],top,low,low-[0,.012,-.014],[-.19,low[1]-.016,-.012]],round_=.006),.0068,12,k=STEEL)); out.append(sweep(curve([top-along*.007,fist,low+along*.007]),.0145,18,k=LEATHER))
    return out
BRAID_FLAT=SATIN
def outward_to(c,way):
    if (c.normals()@way).sum()<0: c.f=c.f[:,::-1]
    return c
def quiver():
    y=np.linspace(-.26,.24,50); t=(y+.26)/.5; r=.040+.014*t; body=loft(up(y),r*.78,r,round_section(40),LEATHER); s=Surface(body); out=[body]
    for q in (-.24,-.02,.225): out.append(loft(up(np.linspace(q-.012,q+.012,8)),(np.interp(q,y,r)+.0022)*.78,np.interp(q,y,r)+.0022,round_section(40),DARK if q<.2 else BRAID))
    rng=np.random.default_rng(2)
    for i in range(9):
        a,d=rng.random()*TAU,.030*np.sqrt(rng.random()); base=np.array([np.cos(a)*d*.75,0,np.sin(a)*d]); top=.355+.03*rng.random(); lean=base*.4; pt=lambda yy: base+lean*(yy-.2)/.2+[0,yy,0]; q=np.linspace(.10,top,14); out.append(sweep(np.stack([pt(z) for z in q]),.0034,8,k=SPRUCE))
        for j in range(3):
            b=j*TAU/3+a; o=np.array([np.cos(b),0,np.sin(b)]); z=np.linspace(top-.085,top-.012,12); h=.014*np.sin(np.pi*np.linspace(.08,.92,12))**.6*np.linspace(1,.75,12); out.append(loft(np.stack([pt(w) for w in z])+o*(h/2+.003)[:,None],.0006,h/2,BOX,CLOAK if i%2 else LINEN,a=np.cross(Y_,o),b=o))
    return out
HORN=18
MAKERS=dict(sword=(sword,[9000,2600,800,260]),dagger=(dagger,[6000,1600,500,160]),axe=(axe,[14000,3400,1000,300]),hammer=(hammer,[12000,3200,900,280]),mace=(mace,[14000,3600,1000,300]),greatsword=(greatsword,[13000,3400,1000,320]),spear=(spear,[14000,3200,900,280]),staff=(staff,[18000,4600,1300,380]),bow=(bow,[12000,3000,900,300]),crossbow=(crossbow,[16000,4400,1300,400]),shield=(shield,[26000,5600,1500,420]),quiver=(quiver,[16000,4200,1200,320]))
MAKERS["sword-sheath"]=(lambda:sheath(.86,.0325),[7000,2000,600,200]); MAKERS["greatsword-sheath"]=(lambda:sheath(.95,.0365),[7000,2000,600,200]); MAKERS["dagger-sheath"]=(lambda:sheath(.31,.0225,DARK),[6000,1600,500,160])
if __name__=="__main__":
    if sys.argv[1:]==["--list"]: print(*MAKERS); sys.exit()
    import json
    from bake_suit import fix_uv,join,shade,wear,write
    for name in sys.argv[1:] or MAKERS:
        make,budget=MAKERS[name]; groups=[merge_list(piece) for piece in make()]; pieces=sum(groups,[]); V,N,U,F,K=join(pieces); np.repeat([i for i,group in enumerate(groups) for _ in group],[len(fix_uv(c)[0]) for c in pieces]).astype("<u2").tofile(CUT/f"{name}-parts.bin"); write(name,V,N,U,F,K,shade(V,N,V,F,reach=.12),wear(V,N,F)); (CUT/f"{name}.json").write_text(json.dumps(dict(budget=budget))); print(name,len(F),V.min(0).round(3),V.max(0).round(3))
