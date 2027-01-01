"""Чародій: відкрите пальто з порваними полами, шкіряний жилет на шнурівці, плечі в гострих клаптях."""
from layers import *
from outfit_wizard import SOFT

OPEN=lambda y:np.interp(y,[1.03,1.12,1.26,1.40,1.47,1.53],[.070,.052,.056,.076,.082,.080])
def vest(b):
    c=chest(b,.0072,LEATHER,opening([1.392,1.412,1.470,1.535,1.56],1.50),fine=1,relief=lambda th,y:-.0016*bump(np.abs(turn_gap(th))-.52,.03)); s=Surface(c); out=line_cloth(c,DARK,.0024,LEATHER); out.append(rim(s,neck_loop(c),.012,.0018,BRAID))
    ys=np.linspace(1.105,1.370,10); at=lambda x,y:s.drop(np.array([[x,y,.4]]*2),[0,0,-1.])[0]
    for lo,hi in zip(ys[:-1],ys[1:]):
        for sg in (1,-1): out.append(sweep(curve(np.array([at(-sg*.017,lo)+[0,0,.003],at(0,(lo+hi)/2)+[0,0,.0055+.001*sg],at(sg*.017,hi)+[0,0,.003]]),.002,.004),.0019,7,k=BRAID))
    for y in ys:
        for sg in (1,-1): out.append(stud(s,at(sg*.018,y),.0040,.0022,BRASS))
    return c,out
def coat(b):
    rng=np.random.default_rng(61); g=gather(rng,18,.0026,1.05,1.30); base=chest(b,lambda th,y:.0150+.004*ease(1.12,1.04,y),VELVET,opening([1.6]*5,1.528),gap=.018,relief=lambda th,y:g(th,y),fine=0); x,y,z=base.v.T; c=split(trim(base,np.where(z>.02,np.abs(x)-OPEN(y),1.))); s=Surface(c); e=max(list_edges(c),key=len); out=hem_band(line_cloth(c,JACQUARD,.0036,VELVET),[e],.022); return c,out+[cord(s,soften(spread(e,.003,True)[0][:-1],1.2,True),.0021,closed=True,twisted=True)]
def tails(b,walls):
    """Три шари порваних пол; спереду розходяться й відкривають ноги."""
    rng=np.random.default_rng(67); sh=skirt_shell(b,walls,WAIST+.006,.10,cols=420,step=.0066,flare=.235); out=[]; faces=[]; front=lambda T,wide:.30+wide*ease(0,1,T)**.8
    for i,(room,k,count,short,long,wide) in enumerate(((.0080,JACQUARD,13,.62,.86,.62),(.0165,VELVET,11,.74,1.0,.86),(.0260,VELVET,9,.42,.66,1.20))):
        fold=pleats(rng,20-3*i,.0100+.003*i,.12); rag=torn(rng,count,short,long,.22+.06*i); c=sh.make(lambda T,A:room+.055*T**2.2*np.sin(A*(3+i)+i)**2,k,lambda T,A:fold(T,A)*ease(.01,.12,T),lambda T,A:np.minimum(rag(T,A),(np.abs(turn_gap(A))-front(T,wide))*.5),fine=0); out+=line_cloth(c,JACQUARD if k==VELVET else VELVET,.0032,k); faces.append(c)
    return faces,out
def belts_low(b,near):
    u=Surface(*near); out=[]
    for tilt,y,wide,lift in ((.05,1.060,.046,.0052),(-.20,1.022,.026,.0046)):
        s=Surface(*near,*[c for c in merge_list(out) if c.k[0]==LEATHER]); loop=around(s,np.array([0,y,.032]),unit([1,tilt,0]),[0,0,1],260,.36,5); w=ribbon(s,loop,wide,lift,LEATHER,closed=True,cols=15); u=Surface(w); out+=[w]+[stitches(u,loop+[0,g*wide*.42,0],.0074,.0048,.0007,closed=True) for g in (1,-1)]; p,n=u.land(loop[:1]); out+=buckle(p[0],loop[1]-loop[-1],n[0],wide*1.25,wide*1.15,.0024,BRASS)
    return out
def sleeve(b):
    rng=np.random.default_rng(71); c,_=arm_cloth(b,lambda T,A,o:.0110+tuck_sleeve(T)+.010*ease(.55,1,T)+.014*np.clip(-o[...,1],0,1)*ease(.6,1,T),VELVET,arm_folds(rng,.0060,.59),upto=.96,start=.095,root=-.34,keep=lambda T,A:(.80+.16*np.abs(((A/TAU*7+.3*np.sin(A))%1)*2-1)-T)*.35); cover_back_of_shoulder(b,c); return c,line_cloth(c,JACQUARD,.0030,VELVET)
def cover_back_of_shoulder(b,c,least=.0075):
    """Ззаду на плечі пройма каптана вже скінчилась, а підібраний корінь рукава ще під шкірою."""
    n,q=Surface(Cloth(b.v,b.v[:,:2],b.f)).near(c.v,9); x,y,z=c.v.T; where=ease(.14,.17,x)*ease(1.32,1.35,y)*ease(0,-.02,z); c.v=c.v+n*(np.clip(least-((c.v-q)*n).sum(1),0,.045)*where)[:,None]
def make_coat(b):
    legs=legs_cloth(WOOL); inner,under=vest(b); outer,top=coat(b); faces,low=tails(b,[trunk(b)]+legs); belt=belts_low(b,[inner,outer,*faces]); tube,arms=sleeve(b); y,arm,leg,hand=skin_parts(b)
    hides=((y>.93)&(leg<.7)&(arm<.25)&(hand<.1)&(y<1.36))|covered(b,inner,outer,tube,mirror(tube),reach=.045)&(hand<.4)
    return Part("torso",hold(under+top,SOFT)+hold(low,"skirt")+hold(belt,"belt")+both(hold(arms,SOFT)),hides,[170000,17000,6000,1700],more={"tuck":.30})
def shoulder_shreds(b):
    """Оплічя з довгих гострих клаптів; комір стирчить угору."""
    rng=np.random.default_rng(73); sh,c,field=shoulder_yoke(b,VELVET,room=.028,low=1.375,gap=.070); u=Surface(c); out=line_cloth(c,JACQUARD,.0034,VELVET); layers=[]; tints,share=(FUR,),(1.,)
    for t,count,long,lift in ((.95,34,.125,.20),(.85,32,.120,.22),(.75,30,.112,.24),(.65,28,.104,.26),(.55,26,.098,.28),(.45,22,.090,.28),(.35,20,.080,.26)):
        p,_=place_rows(sh,field,((t,count),),.020,rng); layers+=mixed_leaves(u,p,fall(p),long*(1+.35*ease(.10,.22,np.abs(p[:,0]))),.0270,tints,share,PLUME,rng,lift=lift,curl=.26,rib=.22,rough=.11)
    e=spread(max(list_edges(c),key=len),.0075,True)[0]; high=e[(e[:,1]>1.485)]; layers+=mixed_leaves(u,high,unit(np.stack([high[:,0]*1.6,.10+0*high[:,1],high[:,2]*1.3-.02],1)),.066,.0240,tints,share,PLUME,rng,lift=.42,curl=.34,rib=.22); front=e[(e[:,1]<=1.485)&(e[:,2]>.03)]; layers+=mixed_leaves(u,front,fall(front),.085,.0240,tints,share,PLUME,rng,lift=.16,curl=.2,rib=.22)
    return Part("shoulders",hold(out+layers,["loose","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r"]),np.zeros(len(b.v),bool),[60000,9000,3600,1200])
PARTS={"sorcerer-coat":make_coat,"sorcerer-shreds":shoulder_shreds}
