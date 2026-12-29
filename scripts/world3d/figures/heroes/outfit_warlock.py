"""Чорнокнижник: темна мантія з порваним подолом, хутро й пір'я на плечах, кістяні ікла, черепи на поясі й намисті."""
from layers import *
from outfit_wizard import SOFT,tuck_waist,under_sleeve

def gown(b,walls):
    """Спідня сукня бордова й суцільна, верх темний і звисає смугами."""
    rng=np.random.default_rng(83); sh=skirt_shell(b,walls,WAIST+.006,.055,cols=420,step=.0068,flare=.155); fold=pleats(rng,22,.0095,.10); inner=sh.make(.0085,JACQUARD,fold,lambda T,A:.90+.03*np.sin(A*7)+.02*np.sin(A*17+1)-T,fine=0); inner=tuck_waist(inner); out=line_cloth(inner,DARK,.0026,JACQUARD); faces=[inner]
    for i,(room,count,short,long,wide) in enumerate(((.0190,10,.80,1.0,.30),(.0290,8,.40,.62,.62))):
        rag=torn(rng,count,short,long,.40-.12*i); lay=pleats(rng,18-3*i,.0120,.12); c=sh.make(lambda T,A:room+.012*T,VELVET,lambda T,A:lay(T,A)*ease(.01,.14,T),lambda T,A:np.minimum(rag(T,A),(np.abs(turn_gap(A))-.10-wide*T**.8)*.5),fine=0); c=tuck_waist(c); out+=line_cloth(c,WOOL,.0032,VELVET); faces.append(c)
    return faces,out
def bodice(b):
    rng=np.random.default_rng(87); inner=chest(b,.0072,JACQUARD,opening([1.440,1.456,1.492,1.540,1.56],1.52)); g=gather(rng,24,.0030,1.05,1.34); base=chest(b,lambda th,y:.0155+.004*ease(1.12,1.04,y),VELVET,opening([1.6]*5,1.532),gap=.018,relief=lambda th,y:g(th,y)*ease(.08,.4,np.abs(turn_gap(th))),fine=0); x,y,z=base.v.T; outer=split(trim(base,np.where(z>.03,np.abs(x)-np.interp(y,[1.03,1.20,1.40,1.47,1.53],[.030,.040,.058,.068,.070]),1.))); inner,outer=tuck_waist(inner),tuck_waist(outer)
    s=Surface(outer); e=max(list_edges(outer),key=len); out=line_cloth(inner,DARK,.0022,JACQUARD)+[rim(Surface(inner),neck_loop(inner),.012,.0018,BRAID)]+hem_band(line_cloth(outer,WOOL,.0034,VELVET),[e],.024); return inner,outer,out
def sleeve(b):
    """Рукав розходиться від ліктя й закінчується клаптями; під ним вузький бордовий."""
    rng=np.random.default_rng(89); drop=lambda o:np.clip(-o[...,1],0,1); c,_=arm_cloth(b,lambda T,A,o:.0125+tuck_sleeve(T)+(.016+.085*drop(o)**1.3)*ease(.40,1,T)**1.3,VELVET,arm_folds(rng,.0085,.60),upto=.94,start=.095,root=-.34,keep=lambda T,A:(.76+.16*np.abs(((A/TAU*8+.3*np.sin(A))%1)*2-1)-T)*.35)
    tight,_=arm_cloth(b,.0062,JACQUARD,lambda T,A:.0022*np.sin(T*85+3*np.sin(A+.6))*ease(.55,.75,T),upto=.97,start=.13); cuff=max(list_edges(tight),key=lambda e:e[:,0].mean()); return c,line_cloth(c,WOOL,.0030,VELVET)+line_cloth(tight,DARK,.0018,JACQUARD)+[rim(Surface(tight),cuff,.026,.0022,LEATHER,cols=11)]
def bone_belt(b,near):
    """Широкий пояс; спереду череп, обабіч ікла на шнурах."""
    u=Surface(*near); loop=around(u,np.array([0,1.050,.032]),[1,0,0],[0,0,1],260,.37,5); w=ribbon(u,loop,.060,.0056,LEATHER,closed=True,cols=17,gap=.0085); s=Surface(w); out=[w]+[r for g in (.025,-.025) for r in (stitches(s,loop+[0,g,0],.0078,.0050,.0007,closed=True),)]
    q=s.drop(np.array([[0,1.050,.6]]*2),[0,0,-1.])[0]; front=np.array([0,-.05,1.]); out+=[lathe([[.034,-.003],[.035,.003],[.030,.006],[1e-6,.006]],q,front,36,BRASS),skull(q+[0,-.006,.016],front,[0,1.,0],.036)]; wall=Surface(*near); hung=[]
    for i,(share,long) in enumerate(((.055,.070),(.095,.090),(.140,.062),(.945,.074),(.22,.066))):
        p,n=s.land(loop[int(share*260)][None]); n=unit(n[0]*[1,0,1]); side=np.cross([0,1.,0],n); top=p[0]+n*.003+[0,-.022,0]; low=wall.drop(np.array([top+n*.25-[0,.045+.012*(i%3),0]]*2),-n)[0]+n*.010; out+=[stud(s,p[0]-[0,.010,0],.0062,.0045,BRASS)]; hung+=[sweep(curve(np.array([top,(top+low)/2+n*.004,low]),.003,.01),.0019,7,k=LEATHER)]+tusk(low,[0,-1.,0]+side*.10*(-1)**i,n+side*.6*(-1)**i,long,.0082,.30)
    p,n=s.land(loop[int(.875*260)][None]); hung+=tome(p[0]-[0,.018,0],unit(n[0]*[1,0,1])); return out,hung,s
def block(center,axes,half,k):
    """Брусок із гострими ребрами."""
    v,f=[],[]
    for i in range(3):
        for sg in (1,-1): j,l=(i+1)%3,(i+2)%3; n=len(v)*4; o=axes[i]*sg*half[i]; v.append([center+o+axes[j]*half[j]*p+axes[l]*half[l]*q for p,q in ((-1,-1),(1,-1),(1,1),(-1,1))]); f+=[[n,n+1,n+2],[n,n+2,n+3]] if sg>0 else [[n,n+2,n+1],[n,n+3,n+2]]
    v=np.array(v).reshape(-1,3); return Cloth(v,np.tile([[0,0],[.08,0],[.08,.1],[0,.1]],(6,1)),f,k)
def tome(top,n):
    """Книга угод на двох ланцюгах: шкіряна палітурка, обріз, латунні кути й око на обкладинці."""
    side=unit(np.cross([0,1.,0],n)); axes=np.stack([side,np.array([0,1.,0]),n]); half=np.array([.052,.070,.017]); mid=top+n*.030-[0,.120,0]; at=lambda x,y,z:mid+side*x*half[0]+np.array([0,y*half[1],0])+n*z*half[2]
    out=[block(at(.02,0,0),axes,half*[.93,.94,.80],LINEN)]+[block(at(0,0,sg*.92),axes,[half[0],half[1],.0030],GUT) for sg in (1,-1)]+[block(at(-1,0,0),axes,[.0030,half[1],half[2]],LEATHER)]+[block(at(-1.03,y,0),axes,[.0044,.0042,half[2]+.0024],BRASS) for y in (-.62,0,.62)]
    out+=[block(at(x,y,1.0),axes,[.011,.011,.0036],BRASS) for x in (-.84,.84) for y in (-.88,.88)]+[block(at(.80,y,0),axes,[.0125,.0050,half[2]+.0034],BRASS) for y in (-.42,.42)]+[lathe([[.022,-.002],[.023,.003],[.017,.006],[.015,.0035],[1e-6,.0035]],at(0,0,1.1),n,30,BRASS),lathe([[.0125,0],[.0100,.0065],[1e-6,.0095]],at(0,0,1.2),n,20,GEM)]
    for c in out: c.facts["flat"]=True
    return out+[c for x in (-.75,.75) for c in chain(np.array([top+side*x*.026+n*.004,top+side*x*.034+n*.020-[0,.026,0],at(x,1.02,0)]),.0050)]
def necklace(near):
    """Шнур із кістяними намистинами й малий череп на грудях."""
    s=Surface(*near); half=np.linspace(-1,1,60); line=s.drop(np.stack([.088*np.sin(half*1.35)/np.sin(1.35),1.300+.200*np.abs(half)**1.7,0*half+.5],1),[0,0,-1.]); line=soften(line,1.5)+[0,0,.006]; out=[sweep(line,.0020,8,k=LEATHER)]; bead=[[1e-6,-.0085],[.0042,-.007],[.0056,0],[.0042,.007],[1e-6,.0085]]
    for i in range(6,54,4):
        if 24<i<36: continue
        out.append(lathe(bead,line[i]+[0,0,.002],line[i+1]-line[i-1],14,GUT))
    q=line[30]; out.append(skull(q+[0,-.016,.012],[0,.05,1.],[0,1.,0],.022))
    for i in (20,24,36,40): out+=tusk(line[i]+[0,-.004,.004],[0,-1.,.12],[0,0,1.],.036,.0050,.25)
    return out
def make_robe(b):
    legs=legs_cloth(WOOL); stepped=[Cloth(c.v+[0,0,step],c.uv,c.f,c.k) for c in ready("boots") for step in (-.05,.05)]; faces,low=gown(b,[trunk(b),*(mirror(c) if left else c for c in stepped for left in (0,1))]+legs); inner,outer,top=bodice(b); belt,hung,s=bone_belt(b,[inner,outer,*faces]); tube,arms=sleeve(b); y,arm,leg,hand=skin_parts(b)
    return Part("torso",hold(top,SOFT)+hold(low+hung,"skirt")+hold(belt,"belt")+hold(necklace([inner,outer]),["only","spine_02","spine_03"])+both(hold(arms,SOFT)),(hand<.5)&under_sleeve(b)&(y>.12),[185000,17000,4800,1550])
def chain(line,size=.0062):
    """Ланцюг: ланки по черзі плазом і руба."""
    line=curve(line,.002,.02); far=np.linalg.norm(np.diff(line,axis=0),axis=1).cumsum(); at=np.searchsorted(far,np.arange(size,far[-1],size*1.75)); a=np.linspace(0,TAU,14,endpoint=False); out=[]
    for i,j in enumerate(at):
        way=unit(line[min(j+3,len(line)-1)]-line[max(j-3,0)]); side=unit(np.cross(way,[0,0,1.])); side=side if i%2 else np.cross(way,side); out.append(sweep(line[j]+np.cos(a)[:,None]*way*size*1.25+np.sin(a)[:,None]*side*size*.72,size*.22,6,closed=True,k=STEEL))
    return out
def shoulders(b):
    """Важка пелерина з порваним краєм; на плечах черепи й віяла іклів, між черепами ланцюги, комір із короткого хутра."""
    rng=np.random.default_rng(97); sh,c,field=shoulder_yoke(b,VELVET,low=1.285,gap=.060,back=1.530,reach=2.25); fold=creases(rng,15,.0130,.15,.3); jag=lambda v:.055*np.abs((np.arctan2(v[:,0],v[:,2])/TAU*11+.25*np.sin(v[:,0]*31))%1*2-1)
    c=sh.make(lambda T,A:.022+.014*ease(.45,1,T),VELVET,lambda T,A:fold((T-.30)/.62,A),None,fine=0); c=split(trim(c,field(c.v)-jag(c.v)*ease(1.42,1.32,c.v[:,1]))); u=Surface(c); out=line_cloth(c,JACQUARD,.0036,VELVET); e=spread(max(list_edges(c),key=len),.0045,True)[0]; bones=[]
    def seat(cloths,root,d,count,wide):
        """Кістка їде за сукном під собою, а хутро довкола ховає її корінь."""
        turn=rng.random((count,1))*TAU; x=unit(np.cross(d,[0,0,1.])); way=np.cos(turn)*x+np.sin(turn)*np.cross(d,x); out.append(tufts(u,root+way*wide*(.55+.45*rng.random((count,1)))+d*.01,way+d*.9+[0,-.25,0],.044,.0080,FUR,rng,lift=.75,curl=.45)); bones.extend(hold(cloths,["seat",*root.round(4).tolist()]))
    high=e[(e[:,1]>1.470)|((e[:,1]>1.40)&(np.abs(e[:,0])<.10)&(e[:,2]>.03))]; q=np.repeat(high,9,0)+rng.normal(0,.007,(len(high)*9,3)); out.append(tufts(u,q,unit(np.stack([q[:,0]*1.6,-.25+0*q[:,1],q[:,2]*1.3],1)),.046,.0080,FUR,rng,lift=.60,curl=.50))
    for side,a,long,lift in ((1,.35,.105,.45),(1,.95,.135,.62),(1,1.57,.155,.72),(1,2.20,.135,.62),(1,2.80,.100,.42),(-1,.80,.060,.40),(-1,1.57,.075,.50),(-1,2.30,.060,.40)):
        d=unit(np.array([side*(.80+.35*np.sin(a)),.62*lift+.15,.62*np.cos(a)])); C=np.array([side*.150,1.445,.004]); p=u.drop(np.array([C+d*.35]*2),-d)[0]; seat(tusk(p-d*.008,d,[.10,1.,0],long,.0150,.34),p,d,30,.024)
    d=unit(np.array([.62,.42,.80])); head=u.drop(np.array([np.array([.135,1.425,.02])+d*.35]*2),-d)[0]; seat([skull(head+d*.010,unit(d*[1,.25,1.15]),[.18,1.,0],.044)],head,d,80,.050); hung=[]; body=Surface(Cloth(b.v,np.zeros((len(b.v),2)),b.f))
    for low,ends in ((1.330,(.120,1.392)),(1.372,(.092,1.420))):
        x=np.linspace(-1,1,41); far=np.stack([x*ends[0],low+(ends[1]-low)*x**2,0*x+.4],1); line=body.drop(far,[0,0,-1.])+[0,0,.044]; line[:,2]=np.maximum(line[:,2],np.where(np.abs(far[:,0])>.075,u.drop(far,[0,0,-1.])[:,2]+.012,-1)); hung+=chain(soften(line,3),.0074)
    return Part("shoulders",hold(out,["loose","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r"])+bones+hold(hung,["only","spine_03"]),np.zeros(len(b.v),bool),[95000,8000,2450,830])
PARTS={"warlock-robe":make_robe,"warlock-bones":shoulders}
