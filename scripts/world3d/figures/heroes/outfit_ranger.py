"""Слідопит і шахрай: шкіряна безрукавка на шнурівці поверх сорочки, шкіряні плечі, поли клаптями, пояси з сумкою."""
from armour import *
from bake_suit import cut_hidden

def jerkin(b):
    seam=lambda th,y:-.0022*sum(bump(np.abs(turn_gap(th))-q*(.75+.25*ease(1.04,1.35,y)),.018) for q in (.52,1.62))
    rng=np.random.default_rng(11); crease=lambda th,y:.0016*np.sin((y-.3*np.abs(np.sin(th)))*190+3*np.sin(th*3))*np.exp(-((y-1.09)/.04)**2)
    room=lambda th,y:.0125+.004*ease(1.12,1.04,y)+.003*ease(1.2,1.3,y)*np.cos(th/2)**2
    # розріз спереду вузький унизу, розходиться до ключиць
    gapw=lambda y:np.interp(y,[1.16,1.20,1.36,1.44],[-.002,.006,.016,.050]); neck=lambda v:lerp(np.interp(np.abs(v[:,0]),[.04,.075,.105,.14],[1.452,1.488,1.530,1.60]),np.interp(np.abs(v[:,0]),[.075,.105,.14],[1.505,1.532,1.60]),ease(.045,-.035,v[:,2])); c=chest(b,room,LEATHER,neck,relief=lambda th,y:seam(th,y)+crease(th,y),fine=0); x,y,z=c.v.T; c=split(trim(c,np.where(z>.02,np.maximum(np.minimum(np.abs(x)-gapw(y),np.interp(np.abs(x),[.04,.075,.105,.14],[1.452,1.495,1.535,1.58])-y),-.05),1)))
    out=line_cloth(c,DARK,.0030,LEATHER); s=Surface(c); e=soften(spread(max(list_edges(c),key=lambda e:e[:,1].max()-9*(np.abs(e[:,0]).min()>.05)),.003,True)[0][:-1],2,True); out+=[rim(s,e,.015,.0018,DARK),stitches(s,e,.0075,.0045,.0006,closed=True)] 
    for sg in (1,-1):
        for q in (.52,1.62):
            line=np.array([[sg*np.sin(a)*.3,y,.03+np.cos(a)*.3] for y in np.linspace(1.045,1.40 if q<1 else 1.30,50) for a in [q*(.75+.25*ease(1.04,1.35,y))]]); d=-unit(line-np.c_[0*line[:,0],line[:,1],0*line[:,0]+.03]); p=s.drop(line,d); w=unit(np.cross(-d,[0,1.,0])); out+=[stitches(s,p+w*g,.0075,.0044,.0006) for g in (.0055,-.0055)]
    # шнурівка: дірочки в мідних кільцях і хрест шкіряного шнура
    hs=np.linspace(1.20,1.40,7); L=[]
    for y0 in hs: L.append([s.drop(np.array([[sg*(gapw(y0)+.013),y0,.4]]*2),[0,0,-1.])[0] for sg in (1,-1)])
    for l,r in L: out+=[lathe([[.0050,-.001],[.0050,.0010],[.0040,.0018],[.0026,.0012],[.0022,-.001]],p,s.near(p[None])[0][0],16,BRASS) for p in (l,r)]
    up=np.array([0,0,.0042])
    for (l,r),(l2,r2) in zip(L[:-1],L[1:]): out+=[sweep(curve([l+up*.4,(l+r2)/2+up*1.6,r2+up*.4],.002,.004),.0019,8,k=DARK),sweep(curve([r+up*.4,(r+l2)/2+up*1.1,l2+up*.4],.002,.004),.0019,8,k=DARK)]
    l,r=L[-1]
    for p,sg in ((l,1),(r,-1)): tail=s.drop(np.array([[p[0]-sg*.012,p[1]-.004,.4],[p[0]+sg*.006,p[1]-.040,.4],[p[0]+sg*.001,p[1]-.085,.4]]),[0,0,-1.]); tail[:,2]+=.004; out+=[sweep(curve(np.concatenate([[p+up*.5],tail]),.002,.01),.0019,8,k=DARK),lathe([[1e-6,0],[.0028,.002],[.0030,.012],[1e-6,.016]],tail[-1]-[0,.014,0],[0,1.,0],12,BRASS)]
    # накладне плече
    for sg in (1,-1):
        cap=trim(Cloth(c.v+c.normals()*.0030,c.uv,c.f,np.full(len(c.f),DARK)),np.minimum.reduce([sg*c.v[:,0]-.085,c.v[:,1]-(1.415+.03*np.cos((np.abs(c.v[:,0])-.14)*20))])); 
        if len(cap.f)>50: out+=line_cloth(cap,LEATHER,.0018,DARK); q=max(list_edges(cap),key=len); out+=[stitches(Surface(cap),soften(q,1.5,True)*[.985,1,1]+[sg*.002,0,0],.0075,.0045,.0006,closed=True)]
    return c,out
def flaps(b,walls):
    """Шість шкіряних пол, що налягають, під ними вовняний поділ сорочки."""
    sh=skirt_shell(b,walls,WAIST+.004,.70,flare=.17); rng=np.random.default_rng(4); fold=pleats(rng,22,.006); under=sh.make(.007,LINEN,fold,lambda T,A:.86+.03*np.sin(A*3+1)-T,fine=0); out=[]; hides=[]
    for i,(mid,half,long) in enumerate(((.60,.56,.74),(1.62,.56,.70),(2.62,.52,.76))):
        for sg in (1,-1):
            w=lambda T:half*(1+.05*T); shape=lambda T,A:np.minimum(1-np.abs(turn_gap(A,sg*mid))/w(T),(long-.16*np.abs(turn_gap(A,sg*mid)/w(T))**3-T)*2.2); wave=lambda T,A:.007*ease(.2,1,T)*np.sin(A*5+i+sg)+.006*ease(.4,.8,T)-.0016*bump(np.abs(turn_gap(A,sg*mid))/w(T)-.86,.03); pl=sh.make(.0145+.0042*(i%2)+.0010*(sg>0),LEATHER,wave,shape); hides.append(pl); out+=line_cloth(pl,DARK,.0026,LEATHER); u=Surface(pl); e=soften(spread(max(list_edges(pl),key=len),.003,True)[0][:-1],1.4,True); out+=[cord(u,e,.0014,DARK,closed=True)]; near=u.land(e+(e.mean(0)-e)*.10)[0]; out+=[stitches(u,near,.0078,.0046,.0006,closed=True)]
    return sh,line_cloth(cut_hidden(under,Surface(*hides),reach=.04,margin=.030),LINEN,.0022)+out
def make_jerkin(b):
    legs=legs_cloth(WOOL); c,out=jerkin(b); sh,skirt=flaps(b,[trunk(b)]+legs); coat=chest(b,.0165,LEATHER,opening([1.2]*5,1.2)); skirt=merge_list(skirt); near=[coat,*[x for x in skirt if x.k[0]==LEATHER]]
    shirt=chest(b,.0055,LINEN,opening([1.36,1.435,1.490,1.535,1.552],1.546),gap=.040); se=neck_loop(shirt); band_=[rim(Surface(shirt),se,.016,.0022,LINEN)]; bal=strap(b,c,shirt); shirt=cut_hidden(shirt,Surface(c),margin=.014); belt=belts(b,coat,near[1:]); arms=ready("sleeves",LINEN)
    x,y,z=b.v.T; neckline=(abs(x)<.025)&(y>1.37)&(y<1.435)&(z>.05); hides=skin_hidden(b)&~b.find_below_sleeve()&~neckline
    return Part("torso",hold([shirt]+band_+out,"body")+hold(skirt,"skirt")+hold(belt,"belt")+hold(bal,["loose","spine_01","spine_02","spine_03"])+hold(arms,"body"),hides,[150000,15000,4800,1150],more={"tuck":.74})
def make_pauldrons(b): return Part("shoulders",both(lame_shoulders(b,ready("sleeves",LINEN)[0])),np.zeros(len(b.v),bool),[40000,4600,1500,380])
def skin_hidden(b): y,arm,leg,hand=skin_parts(b); return (hand<.5)&(y>.93)&(leg<.7)
def lame_shoulders(b,arm):
    """Три шкіряні пластини на плечі зі стібками й заклепками."""
    s=Surface(arm,compact(Cloth(b.v,b.v[:,:2],b.f),b.arm["l"][b.f].min(1)>.05)); cap=dome_shell(s,[.186,1.410,.016],[.60,.80,.02],[0,0,1.],1.50,rows=60,cols=130,smooth_=(5,8)); out=[]
    top=cap.make(.012,LEATHER,lambda T,A:.0035*bump(T,.4)-.0014*bump(T-.70,.02),lambda T,A:(.74+.10*np.cos(A)**2)-T); out+=[(c,["only","upperarm_l","clavicle_l"]) for c in plate(top,LEATHER,roll=.0018,trim_=DARK,rivets=(.013,.030,.0026),inner=DARK)]
    sh=limb_shell(b,"upperarm_l","lowerarm_l",.10,.56,over=[arm],front=np.array([0,1.,0]),far_=.11)
    for i in range(3): lo,hi=.02+i*.26,.40+i*.26; pl=sh.make(.0125-.0022*i,LEATHER,lambda T,A:.004*bump(T-hi+.05,.06),lambda T,A:np.minimum(np.minimum(T-lo,hi+.06*np.cos(turn_gap(A,.6))-T),(1.75-.16*i-np.abs(turn_gap(A,.45)))*.4)); out+=[(c,["only","upperarm_l"]) for c in plate(pl,LEATHER,roll=.0016,trim_=DARK,inner=DARK)]+hold(stitches(Surface(pl),soften(spread(max(list_edges(pl),key=len),.003,True)[0][:-1],2,True)+unit(b.joint("upperarm_l")-b.joint("lowerarm_l"))*.006,.0078,.0046,.0006,closed=True),["only","upperarm_l"])
    return out
PARTS={"ranger-jerkin":make_jerkin,"ranger-pauldrons":make_pauldrons}
