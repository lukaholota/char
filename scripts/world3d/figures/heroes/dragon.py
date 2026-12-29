"""Голова драконородженого: об'єми як поле відстаней, далі сітка, повіки, луска й шипи."""
from scipy import ndimage
from scipy.interpolate import NearestNDInterpolator,RegularGridInterpolator
from features import *
EYES=[{"center":[.0465,.7760,.1225],"radius":.0158},{"center":[-.0465,.7760,.1225],"radius":.0158}]
STEP=.0017

def blend(a,b,k): h=np.clip(.5+.5*(b-a)/k,0,1); return b+(a-b)*h-k*h*(1-h)
def cone(p,a,b,ra,rb,squash=(1,1,1)):
    q=np.asarray(squash,np.float32); p=p/q; a,b=np.asarray(a)/q,np.asarray(b)/q; w=b-a; t=np.clip(((p-a)@w)/(w@w),0,1); return (np.linalg.norm(p-a-t[...,None]*w,axis=-1)-(ra+(rb-ra)*t))*q.min()
def ball(p,c,r): r=np.asarray(r); q=(p-np.asarray(c))/r; l=np.linalg.norm(q,axis=-1); return (l-1)*r.min()*np.where(l<1,1,.9)

def surface_nets(value,low,step):
    """Одна точка на клітинку, через яку проходить поверхня; чотирикутник на кожне ребро зі зміною знака."""
    inside=value<0; n=np.array(value.shape); corner=np.array(np.meshgrid([0,1],[0,1],[0,1],indexing="ij")).reshape(3,-1).T
    cell=lambda c: tuple(slice(o,n[k]-1+o) for k,o in enumerate(c)); count=sum(inside[cell(c)].astype(np.int8) for c in corner); active=(count>0)&(count<8); ids=np.full(active.shape,-1,np.int64); at=np.argwhere(active); ids[active]=np.arange(len(at)); total=np.zeros((len(at),3)); hits=np.zeros(len(at))
    for i,a in enumerate(corner):
        for b in corner[i+1:]:
            if np.abs(a-b).sum()!=1: continue
            va,vb=value[tuple((at+a).T)],value[tuple((at+b).T)]; cross=(va<0)!=(vb<0); t=va/np.where(cross,va-vb,1); total[cross]+=(a+(b-a)*t[:,None])[cross]; hits+=cross
    v=low+(at+total/hits[:,None])*step; faces=[]
    for axis in range(3):
        o1,o2=[k for k in range(3) if k!=axis]; a=[slice(None)]*3; b=[slice(None)]*3; a[axis]=slice(0,-1); b[axis]=slice(1,None); e=np.argwhere(inside[tuple(a)]!=inside[tuple(b)]); e=e[(e[:,o1]>0)&(e[:,o2]>0)&(e[:,o1]<n[o1]-1)&(e[:,o2]<n[o2]-1)]; flip=inside[tuple(e.T)]^(axis==1)
        def pick(d1,d2): q=e.copy(); q[:,o1]-=d1; q[:,o2]-=d2; return ids[tuple(q.T)]
        q=np.stack([pick(1,1),pick(0,1),pick(0,0),pick(1,0)],1); q=np.where(flip[:,None],q,q[:,::-1]); faces+=[q[:,[0,1,2]],q[:,[0,2,3]]]
    return v,np.concatenate(faces)

def volume(b):
    low,high=np.array([-.118,.560,-.105]),np.array([.118,.885,.318]); axes=[np.arange(l,h,STEP) for l,h in zip(low,high)]; p=np.stack(np.meshgrid(*axes,indexing="ij"),-1).astype(np.float32); m=p.copy(); m[...,0]=np.abs(m[...,0])
    d=ball(m,(0,.788,.030),(.078,.064,.098)); d=blend(d,ball(m,(.046,.716,.048),(.038,.052,.058)),.030)
    d=blend(d,cone(m,(0,.762,.095),(0,.728,.262),.050,.0305,(1.06,1,1)),.030); d=blend(d,cone(m,(.012,.690,.050),(.006,.686,.238),.036,.0185,(1.2,1,1)),.012)
    d=blend(d,ball(m,(.017,.742,.268),(.017,.013,.018)),.010); d=blend(d,cone(m,(0,.795,.135),(0,.760,.235),.016,.009),.020)
    d=blend(d,ball(m,(.052,.738,.105),(.026,.022,.046)),.018); d=blend(d,ball(m,(0,.668,.225),(.018,.012,.018)),.012)
    # шия — людська, ледь товща, щоб коміри сиділи так само
    near=m[...,1]<.735; q=p[near]; neck=cKDTree(b.raw); far,i=neck.query(q,workers=-1); sign=((q-b.raw[i])*b.hn[i]).sum(1); dn=np.full(d.shape,1.,np.float32); dn[near]=np.where(sign<0,-far,far)-.0030; ahead=ease(.66,.72,m[...,1])*.06+np.maximum(m[...,2]-.075,0)*2*ease(.62,.66,m[...,1]); d=blend(d,dn+ahead,.020)
    # очниця, повіки, надбрів'я
    c,r=np.array(EYES[0]["center"]),EYES[0]["radius"]; w=m-c; l=np.linalg.norm(w,axis=-1); front=unit(np.array([.42,.10,1.])); up=unit(np.array([-.10,1.,0])-front*(np.array([-.10,1.,0])@front)); side=np.cross(up,front); a,h=w@side/np.maximum(l,1e-6),w@up/np.maximum(l,1e-6)
    d=np.maximum(d,-(l-r*1.30)); lids=l-r*1.23; gap=.46*np.sqrt(np.maximum(1-(a/.86)**2,0)); open_=np.maximum(np.maximum(h-(gap*.78+.16*a),-h-gap*.80),-(w@front))*r; d=blend(d,lids,.006); d=np.maximum(d,-np.maximum(open_,-(l-r*.70))); d=np.maximum(d,-(l-r*1.02))
    brow=blend(cone(m,(.026,.792,.150),(.056,.8075,.120),.0085,.0120),cone(m,(.056,.8075,.120),(.078,.812,.040),.0120,.0080),.008); d=blend(d,brow,.010)
    d=blend(d,cone(m,(.044,.735,.160),(.070,.742,.060),.0090,.0125),.014)
    # ніздрі, лінія рота
    d=blend(d,cone(m,(.0205,.752,.262),(.0250,.742,.284),.0062,.0055),.006); d=-blend(-d,cone(m,(.0225,.7440,.272),(.0275,.7400,.292),.0035,.0048),.004)
    mouth=.7020-.0055*np.cos(np.clip((m[...,2]-.10)/.17,0,1)*np.pi)-.010*ease(.110,.070,m[...,2])+.0040*bump(m[...,2]-.262,.018); cut=np.abs(m[...,1]-mouth)-.0011; d=-blend(-d,np.maximum(cut,.078-m[...,2]),.0045); return d,low
def fill_nape(v):
    """Зсув назад для западини між потилицею й шиєю: кожен рядок натягнуто між краями щелеп, тож за силует він не виходить."""
    x,y,z=v.T; back=(z<.05)&(np.abs(x)<.085)&(y>.62)&(y<.80); across,up=np.linspace(-.075,.075,61),np.linspace(.63,.79,65)
    cell=(np.rint((y[back]-.63)/.0025).astype(int).clip(0,64),np.rint((x[back]+.075)/.0025).astype(int).clip(0,60))
    rear=np.full((65,61),np.nan); np.fmin.at(rear,cell,z[back]); known=np.isfinite(rear); grid=np.stack(np.meshgrid(up,across,indexing="ij"),-1)
    rear=ndimage.gaussian_filter(NearestNDInterpolator(grid[known],rear[known])(grid),1); taut=rear.copy()
    for a in range(60):
        for b in range(a+2,61): taut[:,a:b+1]=np.minimum(taut[:,a:b+1],lerp(rear[:,[a]],rear[:,[b]],np.linspace(0,1,b-a+1)))
    taut=ndimage.gaussian_filter(taut,1); hollow=np.maximum(z-RegularGridInterpolator((up,across),taut,bounds_error=False,fill_value=9.)(v[:,[1,0]]),0)
    return -hollow**2/(hollow+.002)*ease(.05,.04,z)*ease(.058,.046,np.abs(x))*ease(.664,.682,y)*ease(.785,.77,y)

def scales(c,rng):
    """Луска різного кроку: щитки на морді й чолі, дрібна на щоках, широкі пластини на горлі."""
    n=c.normals(); x,y,z=c.v.T; size=.0088-.0030*bump(np.hypot(np.abs(x)-.0465,np.hypot(y-.776,z-.1225)),.032)+.0052*bump(x,.022)*ease(.0,.4,n[:,1])+.0020*ease(.68,.60,y); want=size/size.min(); pick=scatter(c,16000,rng); tree=cKDTree(c.v); local=size[tree.query(pick)[1]]; order=np.arange(len(pick)); kept=[]; near=cKDTree(pick); alive=np.ones(len(pick),bool)
    for i in order:
        if alive[i]: kept.append(i); alive[near.query_ball_point(pick[i],local[i]*.86)]=False
    seeds=pick[kept]; dist,_=cKDTree(seeds).query(c.v,k=2,workers=-1); gap=(dist[:,1]-dist[:,0])/size; tile=ease(0,.42,gap); eye=np.minimum(*[np.linalg.norm(c.v-e["center"],axis=1)/e["radius"] for e in EYES]); calm=ease(1.18,1.65,eye)*np.minimum(1,.25+ease(.0,.010,np.abs(y-(.7020-.0055*np.cos(np.clip((z-.10)/.17,0,1)*np.pi)))))
    throat=ease(.25,.62,-n[:,1]*.55+n[:,2]*.75*ease(.690,.670,y))*ease(.040,.026,np.abs(x))*ease(.700,.685,y); run=np.hypot(0,0)+(y-z*.75)/.0165; band_=ease(0,.22,run%1)*ease(1,.80,run%1); lift=(tile-.45)*size*.150*calm; return lerp(lift,(band_-.5)*.0032,throat)
def head(b):
    value,low=volume(b); v,f=surface_nets(value,low,STEP); c=Cloth(v,v[:,:2],f,HIDE); part=trimesh.graph.connected_component_labels(trimesh.Trimesh(v,f,process=False).edges,node_count=len(v)); big=np.bincount(part).argmax(); c=compact(c,(part==big)[f].all(1)); c=outward(c,np.array([0,.74,.05])); relax(c,3,.5); c=split(c); c=trim(c,np.minimum(c.v[:,1]-.5665,.104-np.abs(c.v[:,0]))); soft=c.copy()
    c.v=c.v+c.normals()*scales(c,np.random.default_rng(4))[:,None]; c.v[:,2]+=fill_nape(soft.v); x,y,z=c.v.T; ang=np.arctan2(x,y-.735); low_=ease(.68,.62,y); c.uv=np.stack([lerp(ang*.085,np.arctan2(x,z-.01)*.075,low_),z*(1-low_)+y*low_],1)
    s=Surface(soft); out=[c]; spike=lambda at,way,long,r,bend=(0,0,0),k=HORN,flat=.8: sweep(curve_through([np.asarray(at)-unit(np.asarray(way,float))*r*.7,np.asarray(at)+unit(np.asarray(way,float))*long*.5,np.asarray(at)+unit(np.asarray(way,float))*long+np.asarray(bend)],18),r*(1-np.linspace(0,1,18))**.75+.0005,sides=14,k=k,section=np.stack([np.cos(np.linspace(0,TAU,14,endpoint=False))*flat,np.sin(np.linspace(0,TAU,14,endpoint=False))],1))
    n=150; t=np.linspace(0,1,n); saw=lambda q:(1-(q%1))**1.6; path=curve_through([(.040,.822,.040),(.054,.852,.004),(.074,.876,-.062),(.090,.878,-.130),(.096,.900,-.186)],n); out+=left_right(sweep(path,(.0165*(1-t)**.70+.0010)*(1+.10*saw(t*13)*(1-t)**.4),sides=26,k=HORN)); path=curve_through([(.062,.792,.010),(.082,.800,-.026),(.100,.800,-.074),(.106,.812,-.108)],80); u=np.linspace(0,1,80); out+=left_right(sweep(path,(.0105*(1-u)**.72+.0008)*(1+.09*saw(u*8)*(1-u)**.4),sides=20,k=HORN))
    for at,way,long,r in (((.070,.735,.030),(.9,.05,-1),.040,.0085),((.066,.708,.030),(.85,-.25,-1),.034,.0078),((.058,.682,.045),(.7,-.55,-.8),.026,.0068),((.040,.672,.090),(.5,-1,-.35),.016,.0052),((.030,.669,.135),(.35,-1,-.2),.012,.0044)): q=s.land(np.array([at]),reach=.05)[0][0]; out+=left_right(spike(q,way,long,r,(0,.004,-.004)))
    for z0,h in ((.010,.017),(-.022,.021),(-.052,.023)): q=s.drop(np.array([[0,1.0,z0]]),[0,-1,0])[0]; out.append(spike(q,(0,1,-.9),h,.0070,(0,0,-.006),flat=.5))
    for y0,h in ((.765,.022),(.725,.021),(.685,.019),(.645,.017),(.608,.014)): q=s.drop(np.array([[0,y0,-.3]]),[0,0,1])[0]; out.append(spike(q,(0,.35,-1),h,.0070,(0,-.003,0),flat=.5))
    for z0,h in ((.248,.0105),(.222,.0070),(.196,.0085),(.170,.0060),(.146,.0070)): y0=.7020-.0055*np.cos(np.clip((z0-.10)/.17,0,1)*np.pi)+.0035; q=s.drop(np.array([[.3,y0,z0]]),[-1,0,0])[0]-[.0030,0,0]; out+=left_right(spike(q+[0,.001,0],(.10,-1,.05),h,.0026,(-.001,0,-.001),flat=1.))
    return out
def hands(b):
    """Лускаті кисті з кігтями поверх шкіри; під рукавицями їх не видно."""
    g=glove(b,HIDE,.0016,.30); g=split(g); out=[(g,"body")]
    for f in ("index","middle","ring","pinky","thumb"):
        a0,a1=b.joint(f"{f}_02_l"),b.joint(f"{f}_03_l"); tip=b.joint(f"{f}_03_l","tail"); w=unit(tip-a1); down=unit(np.cross(np.cross(w,unit(a1-a0)+1e-3),w)) ; r=.0050 if f!="pinky" else .0042; out.append((sweep(curve_through([tip-w*.012,tip+w*.004,tip+w*.017+down*.004],14),r*(1-np.linspace(0,1,14))**.7+.0004,sides=12,k=HORN),["bone",f"{f}_03_l"]))
    y,arm,leg,hand=skin_parts(b); return Part("hands",both(out),hand>.62,[26000,2600,800,220])

PARTS={"dragon-head":lambda b: Part("head",[(c,["bone","head"]) for c in head(b)],BARE(b),[110000,13000,4200,1100],space="head",more={"eyes":EYES}),"dragon-hands":hands}
