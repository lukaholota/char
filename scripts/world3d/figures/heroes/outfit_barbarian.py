"""Варвар: груба безрукавка з прошитим вирізом, ремені з кільцем, широкий бойовий пояс, хутряне наплічне, спідниця зі шкір, обмотки й хутряні чоботи."""
from armour import *

def tunic(b):
    rng=np.random.default_rng(41); g=gather(rng,20,.0030,1.08,1.36); room=lambda th,y:.0095+.004*ease(1.12,1.04,y); c=chest(b,room,WOOL,opening([1.335,1.385,1.462,1.525,1.60],1.520),gap=.016,relief=g); s=Surface(c); out=line_cloth(c,DARK,.0028,WOOL)
    for e in list_edges(c):
        if e[:,1].max()<1.2: continue
        e=soften(spread(e,.003,True)[0][:-1],2,True); out+=[rim(s,e,.016,.0022,LEATHER)]; near=s.land(e)[0]; out+=[stitches(s,near,.0110,.0085,.0009,closed=True)]
    return c,out
def harness(b,c):
    """Два ремені навхрест, залізне кільце на грудях, на спині — навхрест без кільця."""
    s=Surface(c); out=[]; ring=s.drop(np.array([[0,1.300,.4]]*2),[0,0,-1.])[0]; n=np.array([0,-.05,1.])
    def belt(line,studs): w=ribbon(s,line,.034,.0046,LEATHER,cols=13); u=Surface(w); mid,m=u.land(line); way=unit(np.cross(m,unit(np.gradient(line,axis=0)))); return [w]+[stitches(u,mid+way*g,.0078,.0048,.0007) for g in (.0115,-.0115)]+[stud(u,mid[int(j*(len(line)-1))],.0046,.0034,STEEL) for j in studs]
    along=lambda a,b_,side,n=30:s.drop(np.linspace([*a,side*.4],[*b_,side*.4],n),[0,0,-side])
    for sg in (1,-1):
        rise,fall=along([sg*.018,1.318],[sg*.132,1.462],1),along([sg*.134,1.452],[0,1.300],-1); mid=(rise[-1]+fall[0])/2-[0,.035,0]; turn=np.linspace(0,1,22)[1:-1,None]; way=unit(lerp(unit(rise[-1]-mid),unit(fall[0]-mid),turn)); over=s.drop(mid+way*.25,-way)
        line=soften(spread(np.concatenate([rise,over,fall]),.008)[0],2); out+=belt(line,(.07,.16,.25,.34,.66,.75,.84,.93))
        for front,to in ((1,[sg*.018,1.282]),(-1,[0,1.300])): out+=belt(along([sg*.150,1.150],to,front),(.2,.5,.8))
    a=np.linspace(0,TAU,60,endpoint=False); out+=[sweep(ring+n*.006+np.stack([np.cos(a),np.sin(a),0*a],1)*.030,.0052,12,closed=True,k=STEEL)]
    return out
def war_belt(b,near):
    u=Surface(*near); loop=around(u,np.array([0,1.070,.032]),[1,0,0],[0,0,1],260,.36,6); w=ribbon(u,loop,.105,.0070,LEATHER,closed=True,cols=31,shape=.22,smooth=4); s=Surface(w); out=[w]+[r for g in (.044,-.044) for r in (cord(s,loop+[0,g,0],.0026,DARK,True),stitches(s,loop+[0,g*.84,0],.0100,.0065,.0008,closed=True))]
    u=Cloth(u.v,u.v[:,:2],u.f); low=around(Surface(w,u),np.array([0,1.020,.032]),[1,0,0],[0,0,1],260,.36,5); o=ribbon(Surface(w,u),low,.032,.0050,DARK,closed=True,cols=13,gap=.002); t=Surface(o); out+=[o]
    p,n=s.land(loop[:1]); n=unit(n[0]*[0,0,1]); head=np.array([[.050,-.004],[.052,.002],[.047,.007],[.041,.005],[.037,.0045],[.033,.011],[.018,.016],[1e-6,.017]]); out+=[lathe(head,p[0],n,56,BRASS)]+[lathe(dome(.0040,.0035),p[0]+n*.004+np.array([np.cos(a),np.sin(a),0])*.0445,n,12,STEEL) for a in np.linspace(0,TAU,12,endpoint=False)]
    for i in range(3): a=i/3*TAU+.52; r=np.linspace(0,1,24); q=p[0]+n*.0155+np.stack([np.cos(a+r*3.6)*.030*r,np.sin(a+r*3.6)*.030*r,-.0050*r**2],1); out.append(sweep(q,.0024*(1-.4*r),8,k=STEEL))
    for share in (.10,.155,.21,.79,.845,.90): q,m=s.land(loop[int(share*260)][None]); m=unit(m[0]); out+=[lathe([[.019,-.002],[.0195,.002],[.0165,.005],[.012,.0040],[.009,.0085],[1e-6,.0100]],q[0],m,26,STEEL)]
    return out,o
def pelts(b,walls):
    """Спідниця: вовна, поверх хутряні клапті спереду, ззаду й на стегнах, шкіряні смуги між ними."""
    rng=np.random.default_rng(9); sh=skirt_shell(b,walls,WAIST+.010,.60,flare=.19); fold=pleats(rng,18,.0070); wool=sh.make(.007,WOOL,fold,lambda T,A:.80+.03*np.sin(A*5)+.02*np.sin(A*11)-T,fine=0); out=line_cloth(wool,DARK,.0024,WOOL); furs=[]
    for i,(mid,half,long) in enumerate(((0,.34,.92),(np.pi,.62,.88),(1.45,.42,.70),(-1.45,.42,.70))):
        edge=lambda T,A:np.minimum((half*(1-.10*T)-np.abs(turn_gap(A,mid)))*.5,long-.10*(turn_gap(A,mid)/half)**2+.025*np.sin(A*31+i)-T); wave=lambda T,A:.008*np.sin(A*7+i)*ease(.2,1,T); base=sh.make(.0165+.002*(i%2),FUR,wave,edge); out+=line_cloth(base,DARK,.0032,FUR); u=Surface(base); m=int(5200*half*long); pts=scatter(base,m,rng); furs+=[tufts(u,pts,[0,-1.,0],.034,.0060,rng=rng,lift=.42,curl=.40)]; e=spread(max(list_edges(base),key=len),.004,True)[0]; e=e[e[:,1]<e[:,1].max()-.05]; furs+=[tufts(u,np.repeat(e,3,0)+rng.normal(0,.002,(len(e)*3,3)),[0,-1.,0],.040,.0065,rng=rng,lift=.12,curl=.10)]
    for sg in (1,-1):
        for mid,long in ((.62,.60),(.92,.66),(2.20,.62)):
            pl=sh.make(.0185,LEATHER,lambda T,A:.004*bump(turn_gap(A,sg*mid),.05),lambda T,A:np.minimum((.115-np.abs(turn_gap(A,sg*mid)))*.6,long-.9*np.abs(turn_gap(A,sg*mid))-T)); out+=line_cloth(pl,DARK,.0024,LEATHER); u=Surface(pl); e=soften(spread(max(list_edges(pl),key=len),.003,True)[0][:-1],1.2,True); out+=[cord(u,e,.0014,DARK,closed=True)]; a=sg*mid; d=np.array([np.sin(a),0,np.cos(a)]); out+=[stud(u,q,.0060,.0045,STEEL) for q in u.drop(np.array([[0,y_,.03]+d*.5 for y_ in (.985,.945,.905)]),-d)]
    return out,furs
def make_harness(b):
    legs=legs_cloth(WOOL); c,shirt=tunic(b); out,furs=pelts(b,[trunk(b)]+legs); belt,_=war_belt(b,[c,*[x for x in merge_list(out) if x.k[0] in (WOOL,LEATHER)]]); y,arm,leg,hand=skin_parts(b); hides=((y>.93)&(y<1.15)&(arm+hand<.1)&(leg<.7))|(covered(b,c)&(y>1.0)&(hand<.5))
    return Part("torso",hold(shirt,"body")+hold(harness(b,c),["only","spine_01","spine_02","spine_03","clavicle_l","clavicle_r"])+hold(out+furs,"skirt")+hold(belt,"belt"),hides,[190000,14000,5200,1500],more={"tuck":0.67})

def mantle(b):
    """Шкура на плечах: праворуч важча, комір стоїть, спереду стягнута ременем із кістяною застібкою."""
    rng=np.random.default_rng(77); s=Surface(Cloth(np.concatenate([b.v,b.hv]),np.zeros((len(b.v)+len(b.hv),2)),np.concatenate([b.f,b.hf+len(b.v)])),ready_tunic(b)); sh=dome_shell(s,[0,1.34,.005],[0,1,0],[0,0,1.],1.78,rows=110,cols=300,far_=.52,smooth_=(4,6)); lump=gaussian_filter(rng.normal(0,1,sh.R.shape),(7,9),mode=("nearest","wrap")); lump/=lump.std()
    room=lambda T,A:.024+.005*lump+.016*bump(T-.50,.16); c=sh.make(room,FUR,None,None,fine=0); x,y,z=c.v.T; ang=np.arctan2(x,z); ax=np.abs(x); neck=np.where(z>.0,np.interp(ax,[0,.05,.085,.115],[1.440,1.462,1.505,1.555]),1.540); front=np.where(z>.03,ax-(.022+.55*(1.455-y).clip(0)),1); low=y-(1.335-.085*np.cos(ang).clip(-1,0)**2+.020*np.sin(ang*9)*.6+.012*np.sin(ang*17)); c=split(trim(c,np.minimum.reduce([neck-y,front,low]))); u=Surface(c); out=line_cloth(c,LEATHER,.0040,FUR)
    way=lambda p:unit(np.stack([p[:,0]*1.0,-.55-0*p[:,1]-2.2*(1.46-p[:,1]).clip(0),(p[:,2]-.0)*1.0],1)); pts=scatter(c,21000,rng); furs=[tufts(u,pts,way(pts),.046,.0072,rng=rng,lift=.55,curl=.42)]; e=spread(max(list_edges(c),key=len),.004,True)[0]; q=np.repeat(e,5,0)+rng.normal(0,.003,(len(e)*5,3)); furs+=[tufts(u,q,way(q),.050,.0078,rng=rng,lift=.30,curl=.25)]
    top=e[(e[:,1]>1.50)]; q=np.repeat(top,7,0)+rng.normal(0,.005,(len(top)*7,3)); furs+=[tufts(u,q,unit(np.stack([q[:,0],.25+0*q[:,1],q[:,2]],1)),.050,.0080,rng=rng,lift=.75,curl=.55)]
    p=u.drop(np.array([[.052,1.425,.4],[-.052,1.425,.4]]),[0,0,-1.])+[0,0,.012]; mid=(p[0]+p[1])/2+[0,-.008,.010]; tie=[sweep(curve(np.array([p[0],mid,p[1]]),.002,.02),.0052,10,k=LEATHER)]; toggle=lathe([[1e-6,-.030],[.0040,-.029],[.0072,-.014],[.0080,0],[.0072,.014],[.0040,.029],[1e-6,.030]],mid+[0,0,.006],[.15,1.,0],18,LINEN); disks=[lathe([[.017,-.003],[.0175,.002],[.014,.005],[.008,.006],[1e-6,.0075]],q,[0,.1,1.],26,BRASS) for q in p]
    return Part("shoulders",hold(out+furs,["loose","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r"])+hold(tie+[toggle]+disks,["only","spine_03"]),np.zeros(len(b.v),bool),[120000,9600,3900,1300])
def ready_tunic(b): return once("tunic",lambda:tunic(b)[0])

def wraps(b):
    """Обмотки від зап'ястя до ліктя, поверх шкіряний наруч із ременями й хутряним краєм."""
    rng=np.random.default_rng(15); up=np.array([0,1.,0]); sh=limb_shell(b,"lowerarm_l","hand_l",.06,1.0,front=up,step=.0022,cols=120); turns=11; lay=lambda T,A:((T*turns+A/TAU)%1); wrap=sh.make(.0030,WOOL,lambda T,A:.0024*lay(T,A)**.5*(1-ease(.93,1,lay(T,A)))+.0005*np.sin(A*4+T*30),fine=0); out=line_cloth(wrap,DARK,.0014)
    guard=sh.make(lambda T,A:.0098+.003*ease(.3,.1,T),LEATHER,lambda T,A:.0030*bump(turn_gap(A),.12)-.0014*bump(np.abs(turn_gap(A))-.62,.04),lambda T,A:np.minimum.reduce([T-.14,.86+.05*np.cos(A)-T,(2.35-np.abs(turn_gap(A)))*.4])); out+=plate(guard,LEATHER,roll=.0018,trim_=DARK,rivets=(.011,.028,.0030),inner=DARK); g=Surface(guard,wrap)
    for q in (.30,.52,.74): i=int(q*len(sh.t)); loop=sh.C[i]+sh.o[i]*(sh.R[i]+.012)[:,None]; r=ribbon(g,loop,.015,.0030,DARK,closed=True,cols=9); m=Surface(r); a=int(120*.40); p,n=m.land(loop[a:a+1]); out+=[r]+buckle(p[0],loop[a+1]-loop[a-1],n[0],.021,.018,.0016,STEEL)
    e=sh.C[8]+sh.o[8]*(sh.R[8]+.004)[:,None]; cuff=np.repeat(e,9,0)+rng.normal(0,.004,(len(e)*9,3)); arm=unit(b.joint("hand_l")-b.joint("lowerarm_l")); furs=[tufts(Surface(wrap),cuff,arm,.034,.0060,rng=rng,lift=.55,curl=.30)]
    H,M_=b.joint("hand_l"),b.joint("middle_01_l"); palm=limb_shell(b,H,M_,-.05,.72,front=np.array([0,0,1.]),far_=.06,step=.002,cols=90,share=.3); band_=palm.make(.0022,LEATHER,lambda T,A:.0016*((T*4+A/TAU)%1)**.6,None,fine=0)
    y,arm_,leg,hand=skin_parts(b); w=b.w[:,[i for i,n in enumerate(b.names) if n.startswith("lowerarm")]].sum(1); hides=covered(b,wrap,mirror(wrap),keep=1,reach=.012)&(w>.4); return Part("arms",both(hold(out+furs,"body")),hides,[46000,5200,1700,420])
def fur_boots(b):
    """Чоботи з м'якої шкіри: халяви в хутрі, перехоплені навхрест ременем."""
    base=boot(b); rng=np.random.default_rng(23); out=[]; shin=base[0]; keep=shin.v[:,1].max(); s=Surface(shin); ys=np.linspace(.165,keep-.004,30); K,F=b.joint("calf_l"),b.joint("foot_l"); sh=limb_shell(b,"calf_l","foot_l",.12,.80,over=[shin],kind="leg",far_=.12); wave=gaussian_filter(rng.normal(0,1,sh.R.shape),(5,8),mode=("nearest","wrap")); wave/=wave.std(); c=sh.make(lambda T,A:.010+.0025*wave+.008*bump(T-.12,.12),FUR,None,None); out+=line_cloth(c,LEATHER,.0030,FUR); u=Surface(c); down=lambda p:unit(np.stack([(p[:,0]-K[0])*.8,-.9+0*p[:,1],(p[:,2]-K[2])*.8],1)); pts=scatter(c,6200,rng); furs=[tufts(u,pts,down(pts),.038,.0064,rng=rng,lift=.45,curl=.38)]
    for e in list_edges(c): e=spread(e,.004,True)[0]; q=np.repeat(e,6,0)+rng.normal(0,.003,(len(e)*6,3)); furs+=[tufts(u,q,down(q)*[1,1 if e[:,1].mean()<.3 else .35,1],.042,.0070,rng=rng,lift=.40,curl=.30)]
    T=np.linspace(.10,.92,220); outer=Surface(Cloth(c.v+c.normals()*.010,c.uv,c.f,c.k))
    for sg in (1,-1):
        a=sg*T*TAU*1.9+.0; i=np.clip(T*(len(sh.t)-1),0,len(sh.t)-1); r=np.array([np.interp(q%TAU,np.append(sh.ang,TAU),np.append(sh.R[int(j)],sh.R[int(j)][0])) for q,j in zip(a,i)]); C=np.array([sh.C[int(j)] for j in i]); u0,v0=sh.o[0,0],sh.o[0,len(sh.ang)//4]; line=C+(np.cos(a)[:,None]*u0+np.sin(a)[:,None]*v0)*(r+.020)[:,None]; out+=[ribbon(outer,line,.016,.0036,LEATHER,cols=9,smooth=3)]
    y,arm,leg,hand=skin_parts(b); return Part("feet",both(hold(base+out+furs,"body")),y<.40,[90000,6200,2700,900])
PARTS={"barbarian-harness":make_harness,"barbarian-fur":mantle,"barbarian-wraps":wraps,"barbarian-boots":fur_boots}
