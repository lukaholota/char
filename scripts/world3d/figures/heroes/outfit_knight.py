"""Воїн у латах: стьобаний підлатник і кольчуга, кіраса з ребром, набірний поділ, наплічники, рукавиці, поножі, шолом."""
from copy import copy
from armour import *
from bake_suit import cut_hidden

def steel_of(cloths): return Surface(*[c for c in merge_list(cloths) if c.k[0]==STEEL and len(c.f)>400])

def mirror_uv(u,round_=TAU):
    """Викрійка дзеркальна від середини переду: шов, де стрибали великі плями металу, ділив нагрудник навпіл."""
    return np.minimum(u,round_-u)
def hide_seam(sh): sh.along=mirror_uv(sh.ang); return sh
def wrap_torso(t,room,a):
    p,uv=t.shell(room,a); return p,np.stack([mirror_uv(uv[...,0],TAU*.152),uv[...,1]],-1)
def stiffen(sh,by=(5,6)):
    """Сталь не повторює складок тканини під собою: рівна копія оболонки, ніде не глибша за справжню."""
    out=copy(sh); soft=lambda R:gaussian_filter(R,by,mode=("nearest","wrap")); out.R=soft(np.maximum(sh.R,soft(sh.R))); return out
def cuirass(b):
    t=torso_of(b); a=np.searchsorted(t.ys,WAIST-.030)
    keel=lambda th,y: .020*bump(turn_gap(th),.16)*ease(1.03,1.20,y)*ease(1.47,1.33,y)
    room=lambda th,y: .0155+.004*ease(1.12,1.04,y)+.010*ease(1.10,1.24,y)*ease(1.46,1.34,y)*np.cos(th/2)**2+keel(th,y)
    def neck(v): far,A=pitch(v); return (far-(list_ring(A)[1]-.12))*.15
    def arms(v): return armhole(v)-.022
    p,uv=wrap_torso(t,room,a); c=grid(p,uv,True,flip=True); face(b,c); c.v=raise_off(b,c.v,.0135); relax(c,24,.5,ease(1.44,1.50,c.v[:,1])); c=trim(c,np.minimum(neck(c.v),arms(c.v))); c=split(c,2); n=c.normals(); x,y,z=c.v.T; th=np.arctan2(x,z-.03)
    # жолобки віялом від пояса до плечей
    h=0
    for a0 in (.36,.62,.88): line=a0*(.55+.45*ease(1.04,1.40,y)); h=h+(-.0030*bump(np.abs(turn_gap(th))-line,.040)+.0016*bump(np.abs(turn_gap(th))-line-.075,.036))*ease(1.17,1.23,y)*ease(1.43,1.38,y)
    c.v=c.v+n*(h*(z>.02)-.0030*bump(np.abs(th)-np.pi/2,.035))[:,None]; out=plate(c,roll=.0036); s=Surface(c)
    # нагрудник нижній: гострий зубець поверх верхнього
    p,uv=wrap_torso(t,lambda th,y: room(th,y)+.0042,a); low=grid(p,uv,True,flip=True); face(b,low); relax(low,24,.5); x,y,z=low.v.T; th=np.abs(turn_gap(np.arctan2(x,z-.03))); top=1.115+.105*np.exp(-(th/.20)**1.2)+.030*bump(th-.92,.26); low=trim(low,np.minimum(top-y,np.pi/2-.10-th)); low=split(low,2); n=low.normals(); x,y,z=low.v.T; th=np.abs(turn_gap(np.arctan2(x,z-.03)))
    h=sum(-.0026*bump(th-a0*(.75+.25*ease(1.04,1.2,y)),.034)+.0014*bump(th-a0*(.75+.25*ease(1.04,1.2,y))-.066,.032) for a0 in (.26,.54,.82)); low.v=low.v+n*h[:,None]; out+=plate(low,roll=.0024,trim_=BRASS,rivets=(.010,.034,.0026))
    # ремені на боках і плечах
    for sg in (1,-1):
        for y0 in (1.10,1.19):
            line=s.land(np.array([[sg*np.sin(q)*.16,y0,.03+np.cos(q)*.16] for q in np.linspace(1.15,2.0,14)]),reach=.12)[0]; r=ribbon(s,line,.019,.0030,LEATHER,cols=9,gap=.0024); u=Surface(r); q,m=u.land(line[5:6]); out+=[r]+buckle(q[0],line[6]-line[4],m[0],.026,.022,.0019)+[stud(s,line[1]+[0,0,0],.004,.0026),stud(s,line[-2],.004,.0026)]
    return out
def gorget(b,below):
    """Стійка довкола шиї; під нею два пояси лежать поверх кіраси й кольчуги."""
    sh=hide_seam(ring_shell(b,below,1.25)); far=lambda T:T*1.25; out=[]
    mid=lambda A:lerp(*list_ring(A),.52)
    low=plate(sh.make(.0045,STEEL,None,lambda T,A:np.minimum(far(T)-mid(A)+.08,list_ring(A)[1]-far(T)),fine=0),roll=.0024,trim_=BRASS,rivets=(.009,.030,.0022))
    # облямівка схованого краю пробивала верхню пластину
    def is_seen(c): at,A=pitch(c.v); return (at-mid(A)).mean()>0
    out+=[c for c in low if is_seen(c)]
    out+=plate(sh.make(.0095,STEEL,None,lambda T,A:np.minimum(far(T)-list_ring(A)[0],mid(A)-far(T)),fine=0),roll=.0022)
    ys=np.arange(1.455,1.564,.0035); ang=np.linspace(0,TAU,150,endpoint=False); C=np.stack([0*ys,ys,np.interp(ys,[1.44,1.57],[.018,.002])],1); o=np.broadcast_to(np.stack([np.sin(ang),0*ang,np.cos(ang)],1),(len(ys),150,3)); r=neck_size(b,ang); Y=ys[:,None]; R=r[None]+.0085+.020*ease(1.512,1.462,Y)+.005*ease(1.535,1.562,Y); front=(1+np.cos(ang))/2
    c=hide_seam(Shell(C,o,R,np.linspace(0,1,len(ys)),ang,ys-1.44,.08)).make(0,STEEL,lambda T,A:.0016*np.exp(-((T-.55)/.05)**2),lambda T,A:np.minimum((T*(ys[-1]-ys[0])+ys[0])-1.464,(1.558-.018*((1+np.cos(A))/2)**2)-(T*(ys[-1]-ys[0])+ys[0]))); top=max(list_edges(c),key=lambda e:e[:,1].mean()); collar=line_cloth(c,DARK,.0024,STEEL)+[cord(Surface(c),soften(spread(top,.003,True)[0][:-1],1.2,True),.0027,BRASS,closed=True,smooth=.8,sides=8)]
    return out,collar
def skirt(b):
    legs=legs_cloth(WOOL); body=once("trunk",lambda:compact(Cloth(b.v,b.v[:,:2],b.f),np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.2)); sh=skirt_shell(b,[body]+legs,WAIST+.004,.70,flare=.20); q=quilt(.050,.060,.0030); wave=lambda T,A:.006*np.sin(A*9+.6)*ease(.35,1,T)+.004*np.sin(A*17)*ease(.5,1,T)
    long=lambda A: 1-.05*np.cos(A*2)
    cloth=sh.make(.008,VELVET,lambda T,A:q(A*.17,T*.335)+wave(T,A),lambda T,A:long(A)*.97-T,fine=0); mail=sh.make(.0145,MAIL,wave,lambda T,A:.70+.035*np.abs(((A*12/TAU)%1)*2-1)-T,fine=0); edge=min(list_edges(cloth),key=lambda e:e[:,1].mean())
    steel=[]; sh=hide_seam(stiffen(sh))
    for i in range(4):
        lo,hi=.0+i*.085,.125+i*.095; arch=lambda A:.045*bump(turn_gap(A),.35)*(i/3)+.03*bump(turn_gap(A,np.pi),.4)*(i/3); steel+=plate(sh.make(.030-.0035*i+.003,STEEL,lambda T,A:.004*bump(T-hi+.012,.012)+.003*bump(turn_gap(A),.12),lambda T,A:np.minimum(T-lo,hi-arch(A)-T)),roll=.0022,trim_=BRASS if i==3 else None)
    lames=list(steel)
    for sg in (1,-1):
        for j,(mid,half) in enumerate(((.62,.44),(1.52,.34))):
            def field(T,A): x=turn_gap(A,sg*mid)/half; return np.minimum(np.minimum(1-np.abs(x),(.80-.10*j-.10*np.abs(x)**2.4-T)*3),(T-.33)*3)
            pl=sh.make(.034+.003*j,STEEL,lambda T,A:.006*bump(turn_gap(A,sg*mid),.10)*ease(.80,.6,T)+.003*(1-(turn_gap(A,sg*mid)/half)**2).clip(0),field); steel+=plate(pl,roll=.0026,trim_=BRASS,rivets=(.011,.036,.0026)); over=Surface(pl,*lames)
            for dx in (-.5,.5): a=sg*mid+dx*half; line=np.array([[np.sin(a)*r_,y_,.03+np.cos(a)*r_] for y_,r_ in ((.945,.24),(.925,.24),(.905,.24))]); d=over.drop(line,-np.array([np.sin(a),0,np.cos(a)])); strap=ribbon(over,d,.014,.003,LEATHER,cols=7); strap.facts["kept"]=True; steel+=[strap]+buckle(d[1]+np.array([np.sin(a),0,np.cos(a)])*.002,[0,-1,0],[np.sin(a),0,np.cos(a)],.020,.016,.0016)
    loop=sh.C[1]+sh.o[1]*(sh.R[1]+.036)[:,None]+[0,.004,0]; bs=Surface(steel[0]); belt=ribbon(bs,loop,.036,.0045,LEATHER,closed=True,cols=13); u=Surface(belt); q_,m=u.land(loop[4:5]); steel+=[belt]+buckle(q_[0],loop[6]-loop[2],m[0],.050,.044,.0030)+[stitches(u,loop+[0,g,0],.007,.0044,.0006,closed=True) for g in (.0135,-.0135)]+[stud(u,loop[i],.0042,.003) for i in range(16,290,14)]
    cloth=cut_hidden(cloth,Surface(mail),reach=.03)
    out=hem_band(line_cloth(cloth,SATIN,.003,SATIN),[edge],.016,BRAID,.0018)+line_border(cut_hidden(mail,steel_of(steel),reach=.05),DARK,.0022,MAIL)
    return out,steel
def under(sh,cloths,room,gap=.0045):
    """Скільки місця лишають пластини: полотно лягає під них, а не крізь них."""
    from scipy.ndimage import minimum_filter
    o=sh.o.reshape(-1,3); C=np.repeat(sh.C,sh.o.shape[1],0); hit=cast(Surface(*merge_list(cloths)).ray,C,o).reshape(sh.R.shape)-sh.R-gap; hit=np.where(np.isnan(hit),room,np.minimum(hit,room)); soft=gaussian_filter(minimum_filter(hit,(5,7),mode=("nearest","wrap")),(1.6,2.2),mode=("nearest","wrap")); room_=np.maximum(np.minimum(hit,soft),.0022); return lambda T,A:room_
def make_torso(b):
    t=torso_of(b); q=quilt(.046,.056,.0026); a=np.searchsorted(t.ys,WAIST-.02); p,uv=t.shell(.0045,a); lining=grid(p,uv,True,flip=True,k=MAIL); face(b,lining); x,y,z=lining.v.T; lining=trim(lining,np.minimum(1.531-y,armhole(lining.v)+.014)); soft,steel=skirt(b); tube_,_=sleeve_tube(b,lambda T,A:lerp(.0075,.0030,ease(.56,.66,T)),VELVET,lambda T,A:q(A*.045,T*.50)*lerp(1,.4,ease(.56,.66,T))); mail=split(sleeve_tube(b,.0125,MAIL,lambda T,A:.003*np.sin(T*70+2*np.sin(A)),upto=.02)[0],0); arms=[cut_hidden(tube_,Surface(mail),reach=.020,margin=.012),mail]
    # кольчужна пелерина закриває шию й плечі між коміром і наплічниками
    s=Surface(Cloth(np.concatenate([b.v,b.hv]),np.zeros((len(b.v)+len(b.hv),2)),np.concatenate([b.f,b.hf+len(b.v)]))); sh=dome_shell(s,[0,1.36,.012],[0,1,0],[0,0,1.],1.42,rows=90,cols=200,far_=.45,smooth_=(3,4)); plates=cuirass(b); cape=sh.make(under(sh,plates,.0080,.0030),MAIL,None,None,fine=0); x,y,z=cape.v.T; cape=trim(cape,np.minimum(1.532-y,.232-np.abs(x))); ring,collar_=gorget(b,plates+[cape]); lining,cape=[cut_hidden(c,steel_of(plates+ring+more),reach=.04,margin=.03,tuck=.005) for c,more in ((split(lining),collar_),(cape,[]))]
    y,arm,leg,hand=skin_parts(b); hides=(hand<.5)&(y>.93)&(leg<.7)&~b.find_below_sleeve(.84)
    return Part("torso",hold(lining,"body")+hold(line_cloth(cape,DARK,.002,MAIL),"body")+hold(plates+ring,["loose","spine_01","spine_02","spine_03"])+hold(collar_,["only","neck_01","spine_03"])+hold(soft+steel,"skirt")+both(hold(arms,"body")),hides,[218000,14500,5470,1610],more={"tuck":0.71,"closed":.565})

def pauldrons(b):
    arm=once("knight-sleeve",lambda:sleeve_tube(b,.012,VELVET)[0]); body=once("trunk",lambda:compact(Cloth(b.v,b.v[:,:2],b.f),np.maximum(b.arm["l"],b.arm["r"])[b.f].max(1)<.2)); s=Surface(arm,compact(Cloth(b.v,b.v[:,:2],b.f),b.arm["l"][b.f].min(1)>.05)); out=[]
    cap=dome_shell(s,[.190,1.415,.016],[.62,.78,.02],[0,0,1.],1.62,rows=70,cols=150,smooth_=(5,8)); down=lambda A:np.cos(turn_gap(A,1.5708 if cap.o[-1,37,0]>0 else -1.5708))
    ridge=lambda T,A:.0045*sum(np.maximum(0,1-np.abs(T-q)/.022) for q in (.40,.55))-.0035*ease(.0,.28,.28-T)
    top=cap.make(.0225,STEEL,lambda T,A:ridge(T,A)+.006*bump(T,.35),lambda T,A:(.62+.10*np.cos(A)**2-.02*down(A))-T); out+=[(c,["only","upperarm_l","clavicle_l"]) for c in plate(top,roll=.0032,trim_=BRASS,rivets=(.012,.032,.0028))]
    rose=Surface(top); p,n=rose.land(cap.C[:1]+cap.o[0,:1]*(cap.R[0,:1]+.02)[:,None]); out+=[(lathe([[.021,-.002],[.021,.002],[.019,.004],[.013,.0045],[.011,.008],[.006,.0105],[1e-6,.011]],p[0],n[0],32,BRASS,8,.12),["only","upperarm_l","clavicle_l"])]
    sh=limb_shell(b,"upperarm_l","lowerarm_l",.12,.66,over=[arm],front=np.array([0,1.,0]),far_=.11); 
    for i in range(4):
        lo,hi=.02+i*.22,.30+i*.22; lame=sh.make(.0132-.0012*i,STEEL,lambda T,A:.005*bump(T-hi+.05,.06),lambda T,A:np.minimum(np.minimum(T-lo,hi+.05*np.cos(turn_gap(A,.8))-T),(2.45-.10*i-np.abs(turn_gap(A,.15)))*.4)); out+=[(c,["only","upperarm_l"]) for c in plate(lame,roll=.0022,trim_=BRASS if i==3 else None)]
    return Part("shoulders",both(out),np.zeros(len(b.v),bool),[90000,5600,2100,700])

def hand_plates(b):
    out=[(c,"body") for c in [glove(b,DARK)]]; g=out[0][0]; s=Surface(g); back=unit(np.cross(b.joint("index_01_l")-b.joint("hand_l"),b.joint("pinky_01_l")-b.joint("hand_l"))); p0=(b.joint("hand_l")+b.joint("middle_01_l"))/2; d=[np.isfinite(cast(s.ray,(p0+back*sg*.2)[None],-back[None]*sg))[0] for sg in (1,-1)]; thick=[.2-cast(s.ray,(p0+back*sg*.2)[None],-back[None]*sg)[0] for sg in (1,-1)]
    fold=b.joint("middle_03_l")-b.joint("middle_01_l"); wayh=unit(b.joint("middle_01_l")-b.joint("hand_l")); back=-unit(fold-wayh*(fold@wayh)) if np.linalg.norm(np.cross(unit(fold),wayh))>.05 else back
    # п'ясть: три пластини впоперек тильного боку
    H,M=b.joint("hand_l"),b.joint("middle_01_l"); side=unit(np.cross(back,wayh)); rows=np.linspace(-.10,1.06,64); cols=np.linspace(-1,1,56); L=np.linalg.norm(M-H); wide=np.interp(rows,[-.1,.3,1.06],[.030,.036,.044]); q=H+wayh*(rows*L)[:,None,None]+side*(wide[:,None]*cols[None])[...,None]+back*.12; dd=cast(s.ray,q.reshape(-1,3),np.tile(-back,(q.size//3,1))).reshape(q.shape[:2]); dd=np.where(dd>.135,np.nan,dd); dd=np.where(np.isnan(dd),np.nanmax(dd),dd); dd=gaussian_filter(dd,(3,3),mode="nearest"); saw=.0022*(1-((rows*3.4)%1)); q=q-back*(dd-.0042-saw[:,None]+.010*np.abs(cols[None])**5)[...,None]; c=grid(q,np.stack(np.broadcast_arrays(cols[None]*.04,(rows*L)[:,None]),-1),k=STEEL); c=outward(c,p0); out+=[(x,["bone","hand_l"]) for x in plate(split(c),roll=.0016)]
    for f in ("index","middle","ring","pinky","thumb"):
        for i in (1,2,3):
            a0=b.joint(f"{f}_0{i}_l"); a1=b.joint(f"{f}_0{i}_l","tail"); a1=b.joint(f"{f}_0{i+1}_l") if i<3 else a1
            if np.linalg.norm(a1-a0)<.008: continue
            if f=="thumb" and i==1: continue
            w=unit(a1-a0); top=back if f!="thumb" else unit(np.cross(w,side)+back*.4); sh=limb_shell(b,a0,a1,-.06,.90 if i<3 else .80,front=top,far_=.022,step=.0022,cols=28,smooth_=(1,1)); pl=sh.make(.0040,STEEL,lambda T,A:.0010*bump(T,.25),lambda T,A:(1.45-np.abs(turn_gap(A)))*1.,fine=0); out+=[(x,["bone",f"{f}_0{i}_l"]) for x in line_cloth(pl,DARK,.0012,STEEL)]
    return out
def make_arms(b):
    arm=once("knight-sleeve",lambda:sleeve_tube(b,.012,VELVET)[0]); up=np.array([0,1.,0]); out=[]
    sh=limb_shell(b,"upperarm_l","lowerarm_l",.52,.86,over=[arm],front=up); out+=[(c,["bone","upperarm_l"]) for c in plate(sh.make(.0095,STEEL,lambda T,A:.004*bump(T-.9,.1)+.003*bump(turn_gap(A,.9),.15)),roll=.0024)]
    sh=limb_shell(b,"lowerarm_l","hand_l",.20,.90,over=[],front=up); prof=lambda T:.0095+.009*ease(.25,0,T)+.003*ease(.8,1,T); out+=[(c,["only","lowerarm_l"]) for c in plate(sh.make(lambda T,A:prof(T),STEEL,lambda T,A:.0035*bump(turn_gap(A,.7),.12)-.0014*bump(np.abs(turn_gap(A,.7))-.35,.05),lambda T,A:T-.10*np.cos(turn_gap(A,3.6))**2*(np.cos(turn_gap(A,3.6))>0)),roll=.0026,trim_=BRASS,rivets=(.010,.030,.0022))]
    E=b.joint("lowerarm_l"); s=Surface(arm); A,W=b.joint("upperarm_l"),b.joint("hand_l"); out_=-unit(unit(A-E)+unit(W-E)); cup=dome_shell(s,E,out_+np.array([.25,.1,-.1]),[0,1.,0],1.75,rows=50,cols=110,far_=.16,smooth_=(3,5)); c=cup.make(.013,STEEL,lambda T,A:.008*bump(T,.3)+.003*np.maximum(0,1-np.abs(T-.5)/.05),lambda T,A:(.66+.20*np.cos(A*2)**2*(np.abs(np.sin(A))>.7))-T); out+=[(x,["only","lowerarm_l","upperarm_l"]) for x in plate(c,roll=.0026,trim_=BRASS)]
    cuff=limb_shell(b,"lowerarm_l","hand_l",.72,1.06,front=up); out+=[(c,["only","lowerarm_l","hand_l"]) for c in plate(cuff.make(lambda T,A:.012+.017*ease(.65,.0,T)**1.2,STEEL,lambda T,A:-.0016*(np.abs(np.sin(A*4))**8),lambda T,A:T-.10*(1-np.cos(turn_gap(A,.6)))*.5),roll=.0026,trim_=BRASS,rivets=(.009,.026,.0022))]
    glove_,*plates=hand_plates(b); glove_=(cut_hidden(glove_[0],steel_of([c for c,_ in plates]),reach=.012,margin=.005),"body"); y,arm_,leg,hand=skin_parts(b); return Part("arms",both(out+[glove_]+plates),hand>.45,[130000,7000,2400,800])

def make_legs(b):
    hose=legs_cloth(WOOL); L=hose[0]; out=[]; H,K,F=b.joint("thigh_l"),b.joint("calf_l"),b.joint("foot_l"); q=quilt(.040,.05,.002)
    sh=limb_shell(b,"thigh_l","calf_l",.26,.90,over=[L],kind="leg",far_=.14); sh=stiffen(sh); out+=[(c,["only","thigh_l"]) for c in plate(sh.make(lambda T,A:.009-.003*T,STEEL,lambda T,A:.006*bump(turn_gap(A,.15),.10)-.0024*bump(np.abs(turn_gap(A,.15))-.50,.085),lambda T,A:np.minimum((2.2-np.abs(turn_gap(A,.45)))*.4,T-.16*bump(turn_gap(A,-1.2),.8))),roll=.0028,trim_=BRASS,rivets=(.011,.034,.0026))]
    for q0 in (.35,.72): 
        i=int(q0*len(sh.t)); loop=sh.C[i]+sh.o[i]*(sh.R[i]+.001)[:,None]; s=Surface(L); r=ribbon(s,loop,.018,.0028,LEATHER,closed=True,cols=7); out.append((r,["only","thigh_l"]))
    sh=limb_shell(b,"calf_l","foot_l",.13,.94,over=[],kind="leg",far_=.11); sh=stiffen(sh); out+=[(c,["only","calf_l"]) for c in plate(sh.make(lambda T,A:.0125+.006*ease(.82,1,T)+.004*ease(.15,0,T),STEEL,lambda T,A:.006*bump(turn_gap(A),.13)*ease(1,.8,T)-.0025*bump(np.abs(turn_gap(A))-1.6,.03),lambda T,A:T-.10*bump(turn_gap(A,np.pi),.9)),roll=.0028,trim_=BRASS)]
    under=[L]+[c for c,_ in out if np.ptp(c.v[:,1])>.2]; way=unit(F-K); sh=limb_shell(b,K-way*.095,K+way*.095,0,1,over=under,step=.003,cols=170,kind="leg",far_=.12); sh.R=np.maximum(sh.R,gaussian_filter(maximum_filter(sh.R,(9,7),mode=("nearest","wrap")),(5,4),mode=("nearest","wrap")))
    def knee(T,A):
        """Наколінник і бічне крило — одна пластина: наперед чаша, назовні пелюстка."""
        h=(T-.49)*.19; a=turn_gap(A,0); side=turn_gap(A,1.45); return h,a,side,np.hypot(a/1.05,h/.076),np.hypot(side/.74,h/(.047+.004*np.cos(6*np.arctan2(h,side*.065))))
    def edge(T,A): _,_,_,cup,wing=knee(T,A); one,two=(1-cup)*.065,(1-wing)*.047; mix_=np.clip(.5+(one-two)/.024,0,1); return lerp(two,one,mix_)+.006*mix_*(1-mix_)*2
    def swell(T,A): h,a,side,cup,wing=knee(T,A); return .010*np.exp(-(h/.034)**2-(a/.52)**2)+.0032*bump(cup-.72,.07)*ease(1.1,.9,a)+.0025*bump(a,.10)*ease(.8,.5,cup)+.005*np.exp(-(wing/.45)**2)+.0012*np.cos(6*np.arctan2(h,side*.065))*ease(.25,.7,wing)*ease(.7,1.1,a)
    c=sh.make(.0068,STEEL,swell,edge); out+=[(x,["only","calf_l","thigh_l"]) for x in plate(c,roll=.0028,trim_=BRASS)]
    p,n=Surface(c).land((K+unit(np.array([1.,0,.12]))*.14)[None]); out.append((lathe([[.0085,-.002],[.0085,.002],[.006,.0045],[1e-6,.0058]],p[0],n[0],18,BRASS),["only","calf_l","thigh_l"]))
    plates=[c for c,_ in out]; hose=[cut_hidden(c,steel_of(x),reach=.05,tuck=.014) for c,x in zip(hose,(plates,[mirror(c) for c in plates]))]; y,arm,leg,hand=skin_parts(b); return Part("legs",[(c,"body") for c in hose]+both(out),(y<1.02)&(hand+arm<.1)&(y>.10),[130000,7600,2600,900])
def make_boots(b):
    base=boot(b); c=base[0]; relax(c,60,.5,ease(.012,.004,c.v[:,1])); c=trim(c,.150-c.v[:,1]+.02*bump(c.v[:,2]-.09,.05)); n=c.normals(); x,y,z=c.v.T; far=c.uv[:,1]; lame=lambda q:np.minimum((q%1)/.8,(1-(q%1))/.2); front=ease(.135,.105,y); h=front*(.0034*lame(far/.021)-.001)+.0035*front*bump(x-.197,.010)*ease(.02,.05,y); c.v=c.v+n*(.004+h)[:,None]; c.uv=c.uv*[.9,1]; out=[]; soles=base[1:]; soles=[x for x in soles if x.k[0]==SOLE]; sh=limb_shell(b,"calf_l","foot_l",.62,1.02,kind="leg",far_=.11); out+=plate(sh.make(lambda T,A:.0095+.007*ease(.6,1,T),STEEL),roll=.0022)
    y,arm,leg,hand=skin_parts(b); return Part("feet",both(hold(out+plate(c,roll=.0024)+soles,"body")),y<.16,[56000,2900,1000,380])

PARTS={"knight-cuirass":make_torso,"knight-pauldrons":pauldrons,"knight-gauntlets":make_arms,"knight-greaves":make_legs,"knight-sabatons":make_boots}
