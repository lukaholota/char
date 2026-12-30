"""Голова драконородженого: об'єми як поле відстаней, далі сітка, повіки, луска й шипи."""
from scipy import ndimage
from scipy.interpolate import NearestNDInterpolator,RegularGridInterpolator
from features import *
EYES=[{"center":[.0440,.7780,.1260],"radius":.0148},{"center":[-.0440,.7780,.1260],"radius":.0148}]
STEP=.0017
KERATIN=22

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

def find_mouth(z): return np.interp(z,[.070,.090,.130,.175,.205,.232],[.704,.713,.718,.716,.716,.723])

def volume(b):
    low,high=np.array([-.118,.560,-.105]),np.array([.118,.885,.318]); axes=[np.arange(l,h,STEP) for l,h in zip(low,high)]; p=np.stack(np.meshgrid(*axes,indexing="ij"),-1).astype(np.float32); m=p.copy(); m[...,0]=np.abs(m[...,0])
    d=ball(m,(0,.790,.030),(.070,.056,.090)); d=blend(d,ball(m,(.036,.726,.048),(.038,.050,.058)),.025)
    d=blend(d,cone(m,(0,.764,.100),(0,.741,.197),.047,.032,(1.15,1,1)),.022); d=blend(d,ball(m,(0,.741,.200),(.033,.028,.022)),.010); d=blend(d,cone(m,(0,.804,.125),(0,.768,.202),.015,.010),.016)
    d=blend(d,cone(m,(.020,.702,.055),(.009,.701,.176),.027,.016,(1.08,1,1)),.010); d=blend(d,ball(m,(0,.696,.172),(.017,.015,.015)),.010)
    d=blend(d,blend(cone(m,(.054,.716,.030),(.042,.688,.105),.010,.009),cone(m,(.042,.688,.105),(.014,.683,.180),.009,.008),.006),.007)
    d=blend(d,cone(m,(.040,.750,.165),(.072,.758,.065),.0085,.012),.012)
    # площини морди й тімені: череп читається клином, а не кулею
    for plane in ((m[...,0]-.062)*.973+(m[...,2]-.09)*.232,(m[...,1]-.836)*.873+(m[...,2]-.10)*.489,(m[...,1]-.828)*.707-(m[...,2]+.022)*.707): d=-blend(-d,-plane,.012)
    # шия — людська, ледь товща, щоб коміри сиділи так само
    near=m[...,1]<.735; q=p[near]; neck=cKDTree(b.raw); far,i=neck.query(q,workers=-1); sign=((q-b.raw[i])*b.hn[i]).sum(1); dn=np.full(d.shape,1.,np.float32); dn[near]=np.where(sign<0,-far,far)-.0030; ahead=ease(.66,.72,m[...,1])*.06+np.maximum(m[...,2]-.075,0)*2*ease(.62,.66,m[...,1]); d=blend(d,dn+ahead,.020)
    d=blend(d,cone(m,(0,.668,.014),(0,.765,.000),.028,.042),.014)
    # очниця, повіки, навислі надбрів'я
    c,r=np.array(EYES[0]["center"]),EYES[0]["radius"]; w=m-c; l=np.linalg.norm(w,axis=-1); front=unit(np.array([.50,.08,1.])); up=unit(np.array([-.10,1.,0])-front*(np.array([-.10,1.,0])@front)); side=np.cross(up,front); a,h=w@side/np.maximum(l,1e-6),w@up/np.maximum(l,1e-6)
    d=np.maximum(d,-(l-r*1.30)); lids=l-r*1.23; gap=.54*np.sqrt(np.maximum(1-(a/.90)**2,0)); open_=np.maximum(np.maximum(h-(gap*.72+.20*a),-h-gap*.82),-(w@front))*r; d=blend(d,lids,.006); d=np.maximum(d,-np.maximum(open_,-(l-r*.70))); d=np.maximum(d,-(l-r*1.02))
    brow=blend(cone(m,(.016,.794,.160),(.050,.8085,.139),.0095,.0128),cone(m,(.050,.8085,.139),(.080,.815,.062),.0128,.0075),.008); d=blend(d,brow,.006)
    # губа, ніздрі, лінія рота
    d=blend(d,blend(cone(m,(.038,.724,.105),(.029,.723,.168),.0062,.0064),cone(m,(.029,.723,.168),(.004,.727,.216),.0064,.0060),.004),.006)
    d=blend(d,ball(m,(.017,.755,.208),(.010,.009,.011)),.006); d=-blend(-d,cone(m,(.018,.758,.213),(.025,.761,.238),.0032,.0046),.003)
    cut=np.abs(m[...,1]-find_mouth(m[...,2]))-.0012; d=-blend(-d,np.maximum(cut,.078-m[...,2]),.0040); return d,low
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
    """Дрібна луска з великими щитками на чолі, переніссі, вилицях і щелепі. Повертає підйом і маску світлих країв."""
    n=c.normals(); x,y,z=c.v.T; spots=np.stack([np.abs(x),y,z],1); near=lambda at,reach: ease(reach,reach*.45,np.linalg.norm(spots-at,axis=1))
    big=np.maximum.reduce([ease(.55,.90,n[:,1])*ease(.765,.800,y),near((.050,.810,.115),.050),near((.062,.748,.055),.042),near((.035,.696,.110),.050)])
    size=.0084+.0076*big-.0030*near(EYES[0]["center"],.034); pick=scatter(c,14000,rng); local=size[cKDTree(c.v).query(pick)[1]]; crowd=cKDTree(pick); alive=np.ones(len(pick),bool); kept=[]
    for i in range(len(pick)):
        if alive[i]: kept.append(i); alive[crowd.query_ball_point(pick[i],local[i]*.86)]=False
    seeds=pick[kept]; dist,own=cKDTree(seeds).query(c.v,k=2,workers=-1); tile=ease(0,.34,(dist[:,1]-dist[:,0])/size)
    way=lerp(np.array([0,.15,-1.]),np.array([0,-1.,-.25]),ease(.05,-.02,z)[:,None]); back=way-n*(n*way).sum(1)[:,None]; back/=np.linalg.norm(back,axis=1,keepdims=True)+1e-6; saw=np.clip(((c.v-seeds[own[:,0]])*back).sum(1)/size+.5,0,1)
    eye=np.linalg.norm(spots-EYES[0]["center"],axis=1)/EYES[0]["radius"]; lips=ease(.0,.010,np.abs(y-find_mouth(z)))+ease(.085,.065,z); calm=ease(1.20,1.75,eye)*np.minimum(1,.20+lips)
    throat=ease(.25,.62,-n[:,1]*.55+n[:,2]*.75*ease(.690,.670,y))*ease(.040,.026,np.abs(x))*ease(.700,.685,y); run=(y-z*.75)/.0165%1; band=ease(0,.22,run)*ease(1,.80,run)
    lift=lerp(calm*size*(tile*(.08+.09*saw)-.09)*(1-.45*big),(band-.5)*.0032,throat)
    edge=tile*ease(.50,.95,saw)*calm; mask=.11+edge*(.14+.46*ease(.0095,.015,size)); mask=lerp(mask,.20+.55*band,throat); return lift,mask*ease(.6,1.3,lips+ease(.004,.012,np.abs(y-find_mouth(z))))

def cut_skin(b):
    value,low=volume(b); v,f=surface_nets(value,low,STEP); c=Cloth(v,v[:,:2],f,HIDE); part=trimesh.graph.connected_component_labels(trimesh.Trimesh(v,f,process=False).edges,node_count=len(v)); c=compact(c,(part==np.bincount(part).argmax())[f].all(1))
    c=outward(c,np.array([0,.74,.05])); relax(c,3,.5); c=split(c); return trim(c,np.minimum(c.v[:,1]-.5665,.104-np.abs(c.v[:,0])))
def shape_skin(b): return once("dragon-skin",lambda: cut_skin(b))

def grow_blade(root,way,long,wide,flat=.35,up=(0,1.,0),droop=0.,k=HIDE,shine=(.20,.80),sides=12):
    """Плоска загострена пластина: корінь утоплений, вістря світліше."""
    way=unit(np.asarray(way,float)); root=np.asarray(root,float); n=14; t=np.linspace(0,1,n); a=np.linspace(0,TAU,sides,endpoint=False)
    path=curve_through([root-way*wide*.8,root+way*long*.45,root+way*long-[0,droop,0]],n)
    blade=sweep(path,wide*(1-t)**.75+.0004,k=k,section=np.stack([np.cos(a),np.sin(a)*flat],1),up=up)
    return blade,np.repeat(lerp(*shine,ease(.15,1,np.linspace(0,1,len(blade.v)//sides))),sides)
def grow_horn(marks,thick,rings,high=.11,flat=.90,up=(0,0,1.),sides=20):
    n=130; t=np.linspace(0,1,n); a=np.linspace(0,TAU,sides,endpoint=False); saw=(1-(t*rings%1))**1.6
    horn=sweep(curve_through(marks,n),(thick*(1-t)**.75+.0008)*(1+high*saw*(1-t)**.4),k=HORN,section=np.stack([np.cos(a),np.sin(a)*flat],1),up=up)
    return horn,np.repeat(lerp(.46,.82,ease(.35,1,np.linspace(0,1,len(horn.v)//sides))),sides)
def mirror_pieces(pieces): return [*pieces,*[(mirror(c),mask) for c,mask in pieces]]
def grow_on(s,at,way,long,wide,**shape):
    root,normal=s.land(np.array([at],float),reach=.05); return grow_blade(root[0],way,long,wide,up=normal[0],**shape)

def grow_plates(s):
    """Гострі пластини, що є в кожної голови: переніссям, під бровою, по щелепі й хребту шиї."""
    mid=lambda z: s.drop(np.array([[0,1.0,z]]),[0,-1,0])[0]
    out=[grow_blade(mid(z),(0,.12,-1),long,wide,flat=.32,shine=(.20,.62)) for z,long,wide in ((.194,.030,.0100),(.170,.036,.0125),(.142,.042,.0145))]
    out+=[grow_blade(s.drop(np.array([[0,y,-.3]]),[0,0,1])[0],(0,.40,-1),long,.0070,flat=.30,shine=(.20,.70)) for y,long in ((.742,.024),(.705,.022),(.668,.019),(.632,.016))]
    sides=[grow_on(s,at,way,long,wide,flat=flat,shine=(.22,.85)) for at,way,long,wide,flat in (
        ((.034,.812,.142),(.55,.22,-1),.030,.0080,.40),((.056,.816,.118),(.55,.20,-1),.034,.0085,.40),((.070,.818,.090),(.50,.18,-1),.034,.0080,.40),
        ((.066,.752,.030),(.55,.02,-1),.044,.0125,.42),((.068,.728,.026),(.60,-.24,-1),.050,.0130,.42),((.062,.707,.040),(.55,-.48,-1),.040,.0110,.42),((.051,.693,.070),(.45,-.62,-1),.026,.0085,.45),
        ((.040,.686,.100),(.30,-.90,-.8),.014,.0050,.60),((.022,.678,.170),(.20,-1,-.45),.011,.0042,.60))]
    nape=[grow_on(s,(0,y,-.09),(0,-1,-.30),.044,.0175,flat=.18,shine=(.15,.75)) for y in (.824,.790,.756)]
    sides+=[grow_on(s,(.034,y,-.08),(.25,-1,-.30),.040,.0160,flat=.18,shine=(.15,.75)) for y in (.808,.773,.740)]
    return out+nape+mirror_pieces(sides)

def grow_teeth(s):
    out=[]
    for z,long,up in ((.196,.0070,-1),(.178,.0135,-1),(.150,.0062,-1),(.122,.0052,-1),(.188,.0085,1)):
        root=s.drop(np.array([[.3,find_mouth(z)-up*.0040,z]]),[-1,0,0])[0]+[-.0018,up*.0006,0]; tip=root+[.0032,up*long,-.0014]
        tooth=sweep(curve_through([root-[0,up*.002,0],(root+tip)/2+[.0012,0,0],tip],10),.0027*(1-np.linspace(0,1,10))**.75+.0003,sides=8,k=KERATIN); out.append((tooth,np.full(len(tooth.v),.04)))
    return mirror_pieces(out)

def head(b):
    soft=shape_skin(b); c=soft.copy(); lift,mask=scales(c,np.random.default_rng(4))
    c.v=c.v+c.normals()*lift[:,None]; c.v[:,2]+=fill_nape(soft.v); x,y,z=c.v.T; ang=np.arctan2(x,y-.66); low_=ease(.68,.62,y); run=z-np.maximum(.83-y,0)*ease(0,-.045,z); c.uv=np.stack([lerp(ang*.11,np.arctan2(x,z-.01)*.075,low_),run*(1-low_)+y*low_],1)
    filled=soft.copy(); filled.v[:,2]+=fill_nape(soft.v); s=Surface(filled); return [(c,mask),*grow_plates(s),*grow_teeth(s)]

def make_head(b):
    from beasts import paint_nearest
    pieces=head(b); return Part("head",[(c,["bone","head"]) for c,_ in pieces],BARE(b),[110000,13000,4200,1100],space="head",more={"eyes":EYES},paint=paint_nearest(pieces))

# ---------------------------------------------------------------- гребені: роги, віяла, гриви
def crest_swept(s):
    """Два довгі роги назад, під ними менші, по тімені шипи."""
    horns=[grow_horn([(.036,.822,.055),(.054,.858,.022),(.070,.880,-.038),(.080,.890,-.102),(.082,.908,-.162)],.0180,12),grow_horn([(.056,.792,.040),(.084,.798,.002),(.098,.800,-.044),(.102,.814,-.088)],.0110,8)]
    crown=[grow_blade(s.drop(np.array([[0,1.0,z]]),[0,-1,0])[0],(0,.75,-1),long,.0090,flat=.35,k=HORN,shine=(.5,.8)) for z,long in ((.072,.026),(.040,.034),(.006,.040),(-.028,.034))]
    return mirror_pieces(horns)+crown
def crest_ram(s):
    """Товсті баранячі роги кільцем довкола щоки."""
    return mirror_pieces([grow_horn([(.034,.822,.062),(.062,.866,.040),(.094,.872,-.004),(.116,.842,-.040),(.120,.796,-.050),(.114,.756,-.028),(.115,.734,.014),(.127,.740,.052),(.141,.766,.066)],.0240,24,.15,.82)])
def crest_blades(s):
    """Широкі роги-клинки: в сторони, назад і вперед-униз."""
    horns=[grow_horn([(.040,.815,.050),(.078,.840,.022),(.114,.850,-.014),(.140,.830,-.020),(.152,.794,.012),(.148,.758,.062),(.138,.740,.104)],.0290,7,.05,.34,(.6,.6,-.5))]
    spurs=[grow_horn([(.052,.832,-.010),(.072,.868,-.042),(.082,.890,-.086)],.0115,6),grow_horn([(.066,.782,.012),(.098,.776,-.030),(.110,.780,-.070)],.0090,5)]
    return mirror_pieces(horns+spurs)
def stretch_web(roots,tips):
    """Перетинка між сусідніми шипами з фестончастим краєм: тонка замкнена стрічка."""
    out=[]; m=14; u=np.linspace(0,1,12)
    for one in range(len(roots)-1):
        r0,r1,t0,t1=(np.asarray(v,float) for v in (roots[one],roots[one+1],tips[one],tips[one+1])); root=lerp(r0,r1,u[:,None]); tip=lerp(t0,t1,u[:,None]); across=unit(np.cross(t0-r0,t1-r0))
        reach=np.linspace(0,1,m)[None]*(.90-.26*np.sin(np.pi*u))[:,None]; sheet=root[:,None]+(tip-root)[:,None]*reach[...,None]; thick=across*(.0013*(1-.6*reach))[...,None]
        ring=np.concatenate([sheet+thick,(sheet-thick)[:,::-1]],1); web=outward(grid(ring,np.stack(np.broadcast_arrays(u[:,None]*.05,np.arange(2*m)[None]*.004),-1),True,k=HIDE),ring.mean((0,1)))
        out.append((web,(.12+.45*np.concatenate([reach,reach[:,::-1]],1)).reshape(-1)))
    return out
def grow_rays(roots,tips,thick):
    out=[]
    for root,tip in zip(roots,tips):
        root,tip=np.asarray(root,float),np.asarray(tip,float); n=30; t=np.linspace(0,1,n); path=curve_through([root,lerp(root,tip,.55)+[0,.006,0],tip],n)
        ray=sweep(path,thick*(1-t)**.70+.0006,sides=10,k=HIDE); out.append((ray,np.repeat(lerp(.25,.90,ease(.3,1,np.linspace(0,1,len(ray.v)//10))),10)))
    return out
def crest_frill(s):
    """Віяла з шипами за щоками й гребінь по маківці."""
    roots=[(.048,.826,.040),(.060,.806,.024),(.066,.782,.018),(.062,.756,.022),(.052,.732,.036)]; tips=[(.100,.922,-.050),(.146,.874,-.052),(.168,.806,-.048),(.154,.740,-.040),(.110,.690,-.014)]
    crown=[(0,.838,.092),(0,.842,.052),(0,.838,.012),(0,.822,-.030)]; peaks=[(0,.892,.070),(0,.916,.020),(0,.906,-.038),(0,.868,-.092)]
    return mirror_pieces(stretch_web(roots,tips)+grow_rays(roots,tips,.0068))+stretch_web(crown,peaks)+grow_rays(crown,peaks,.0060)
def crest_mane(s):
    """Густа грива з вузьких пер-лусок від чола до потилиці та бакенбарди."""
    rng=np.random.default_rng(21); out=[]
    for row,z in enumerate((.085,.052,.018,-.016,-.046)):
        for turn in np.linspace(-1.75,1.75,8 if row%2 else 9):
            turn+=rng.uniform(-.08,.08); out_=np.array([np.sin(turn),np.cos(turn),0]); at=np.array([0,.782,z+rng.uniform(-.008,.008)]); root=s.drop((at+out_*.3)[None],-out_)[0]
            way=out_*(.42 if abs(turn)<1.2 else .28)+[0,.04,-1]; long=(.040+.012*row)*rng.uniform(.8,1.25)*(1-.18*abs(turn))
            out.append(grow_blade(root,way,long,.0135,flat=.14,up=out_,droop=long*.12,shine=(.25,1.),sides=8))
    beard=[grow_on(s,at,way,long,.0115,flat=.16,shine=(.25,1.),sides=8) for at,way,long in (((.064,.752,.024),(.45,.0,-1),.055),((.068,.734,.022),(.50,-.20,-1),.064),((.063,.714,.030),(.50,-.42,-1),.056),((.055,.698,.052),(.45,-.62,-1),.044),((.046,.690,.082),(.35,-.80,-1),.030))]
    return out+mirror_pieces(beard)
def crest_plates(s):
    """Без рогів і шипів: широкі щитки, що лежать по надбрів'ях, скронях і маківці."""
    sides=[grow_on(s,at,way,long,wide,flat=.24,shine=(.25,.95)) for at,way,long,wide in (((.030,.816,.134),(.40,.10,-1),.038,.0190),((.056,.820,.100),(.20,.02,-1),.046,.0220),((.068,.808,.056),(.10,-.06,-1),.050,.0230),((.036,.840,.066),(.15,.04,-1),.044,.0210))]
    ridge=[grow_blade(s.drop(np.array([[0,1.0,z]]),[0,-1,0])[0],(0,.10,-1),long,wide,flat=.28,shine=(.30,.95)) for z,long,wide in ((.096,.036,.0200),(.062,.040,.0240),(.026,.044,.0260),(-.010,.042,.0240))]
    return mirror_pieces(sides)+ridge
def make_crest(shape):
    def make(b):
        from beasts import paint_nearest
        pieces=shape(Surface(shape_skin(b))); return Part("feature",[(c,["bone","head"]) for c,_ in pieces],BARE(b),[20000,3000,950,280],space="head",paint=paint_nearest(pieces))
    return make
def hands(b):
    """Лускаті кисті з кігтями поверх шкіри; під рукавицями їх не видно."""
    g=glove(b,HIDE,.0016,.30); g=split(g); out=[(g,"body")]
    for f in ("index","middle","ring","pinky","thumb"):
        a0,a1=b.joint(f"{f}_02_l"),b.joint(f"{f}_03_l"); tip=b.joint(f"{f}_03_l","tail"); w=unit(tip-a1); down=unit(np.cross(np.cross(w,unit(a1-a0)+1e-3),w)) ; r=.0050 if f!="pinky" else .0042; out.append((sweep(curve_through([tip-w*.012,tip+w*.004,tip+w*.017+down*.004],14),r*(1-np.linspace(0,1,14))**.7+.0004,sides=12,k=HORN),["bone",f"{f}_03_l"]))
    y,arm,leg,hand=skin_parts(b); return Part("hands",both(out),hand>.62,[26000,2600,800,220])

PARTS={"dragon-head":make_head,"dragon-hands":hands,**{f"dragon-crest-{shape.__name__[6:]}":make_crest(shape) for shape in (crest_swept,crest_ram,crest_blades,crest_frill,crest_mane,crest_plates)}}
