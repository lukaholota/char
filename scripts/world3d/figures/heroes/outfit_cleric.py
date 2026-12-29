"""Жрець: кольчуга, довгий табард із сонцем, коротка мантія з золотою каймою, пояс із книгою; окремо — рукавиці й поножі зі шкіри."""
from armour import *
from bake_suit import cut_hidden

def rays(s,center,n,up,k=BRASS,size=.060,count=16):
    """Сонце: опукле коло й промені, що чергують прямі та хвилясті."""
    n=unit(n); u=unit(up-n*(up@n)); v=np.cross(n,u); out=[lathe(np.array([[.40,-.02],[.40,.02],[.36,.055],[.30,.04],[.27,.06],[.15,.10],[1e-6,.115]])*size,center,n,40,k),lathe(np.array([[.50,-.01],[.52,.02],[.47,.03],[.46,-.01]])*size,center,n,48,k)]
    for i in range(count):
        a=i/count*TAU; d=u*np.cos(a)+v*np.sin(a); w=np.cross(n,d); long=1.0 if i%2==0 else .80; t=np.linspace(.50,long,14); wave=0*t if i%2==0 else .035*np.sin((t-.5)*22); half=np.interp(t,[.5,long],[.085,.004]); p=s.land(center+(d*t[:,None]+w*wave[:,None])*size)[0]; q=np.stack([p-w*(half*size)[:,None]+n*.0004,p+n*.0030,p+w*(half*size)[:,None]+n*.0004],1); c=grid(q,np.stack(np.broadcast_arrays(t[:,None]*size,np.array([[-.1,0,.1]])*size),-1),k=k); out.append(c if (c.normals()@n).mean()>0 else Cloth(c.v,c.uv,c.f[:,::-1],c.k))
    return out
def hauberk(b,walls):
    rng=np.random.default_rng(31); sh=skirt_shell(b,walls,WAIST+.004,.40,cols=360,flare=.175); wave=pleats(rng,18,.0075); mail=sh.make(.0125,MAIL,lambda T,A:wave(T,A)*.6,lambda T,A:.70+.02*np.sin(A*3)-T,fine=0); gown=sh.make(.0070,VELVET,wave,lambda T,A:np.minimum(.985-T,T-.61),fine=0); gown=cut_hidden(gown,Surface(mail),reach=.03,margin=.022,tuck=.007); hem=min(list_edges(gown),key=lambda e:e[:,1].mean())
    out=hem_band(line_cloth(gown,SATIN,.0028,VELVET),[hem],.022); body=chest(b,.0085,MAIL,opening([1.492,1.498,1.518,1.542,1.56],1.548),gap=.014)
    return sh,mail,out,body
def tabard(b,sh,body,under):
    """Полотнища спереду й ззаду одним кроєм: груди, перехват під поясом, рівні поли до колін."""
    rng=np.random.default_rng(6); half=lambda y:np.interp(y,[1.0,1.10,1.25,1.40,1.47],[.80,.72,.66,.56,.50]); w=lambda th:np.minimum(np.abs(turn_gap(th)),np.abs(turn_gap(th,np.pi))); fold=lambda th,y:.0022*np.sin(th*9+2*np.sin(th*2)+(y-1.1)*8)*ease(1.36,1.08,y); t=torso_of(b); a=np.searchsorted(t.ys,WAIST-.01); p,uv=t.shell(lambda th,y:.0150+.004*ease(1.12,1.04,y)+fold(th,y),a); c=grid(p,uv,True,flip=True,k=LINEN); face(b,c); x,y,z=c.v.T; ax=np.abs(x); neck=np.where(z>.012,np.interp(ax,[0,.045,.08,.11],[1.440,1.462,1.505,1.56]),1.520)
    side=np.interp(y,[1.0,1.12,1.30,1.42,1.52,1.56],[.108,.112,.122,.130,.128,.120])-ax; c=split(trim(c,np.minimum(neck-y,side)))
    open_=lambda T:.60-.02*T; soft=pleats(rng,13,.0110,.20,.10); parts=[]
    for mid in (0,np.pi): parts.append(sh.make(lambda T,A:.0225+.006*T,LINEN,lambda T,A:soft(T,A)*ease(0,.2,open_(T)-np.abs(turn_gap(A,mid))),lambda T,A:np.minimum((open_(T)-np.abs(turn_gap(A,mid)))*.6,(.80 if mid==0 else .84)+.012*np.cos(A*4)-T),fine=0))
    s=Surface(c); loop=[e for e in list_edges(c) if len(e)>60]; top=hem_band(line_cloth(c,SATIN,.0028,LINEN),loop,.019)+[cord(s,soften(spread(e,.003,True)[0][:-1],1.2,True),.0018,closed=True) for e in loop]; low=[]
    for q in parts: u=Surface(q); e=max(list_edges(q),key=len); low+=hem_band(line_cloth(q,SATIN,.0028,LINEN),[e],.024); e=soften(spread(e,.004,True)[0][:-1],1.2,True); low+=[cord(u,e,.0018,closed=True)]
    q=s.drop(np.array([[0,1.305,.4]]*2),[0,0,-1.])[0]; n=s.near(q[None])[0][0]; top+=rays(s,q+n*.002,n,np.array([0,1.,0]),size=.074)
    u=Surface(parts[0]); q=u.drop(np.array([[0,.66,.6]]*2),[0,0,-1.])[0]; n=unit(u.near(q[None],60)[0][0]*[0,0,1]); 
    return c,parts,top,low
def mantle(b,over):
    """Коротка мантія на плечах: м'які складки, широка золота кайма, застібка спереду."""
    rng=np.random.default_rng(12); s=Surface(Cloth(np.concatenate([b.v,b.hv]),np.zeros((len(b.v)+len(b.hv),2)),np.concatenate([b.f,b.hf+len(b.v)])),*over); sh=dome_shell(s,[0,1.33,.010],[0,1,0],[0,0,1.],1.72,rows=130,cols=400,far_=.52,smooth_=(1,1)); phase=rng.random(2)*TAU
    fold=lambda T,A:(.0080+.0025*np.sin(A*3+phase[1]))*ridge(A*9+.9*np.sin(A*2+phase[0])+T*.8*np.sin(A*5+phase[1]),.85)*ease(.34,.95,T); c=hang(sh,lambda T,A:.0095+.0065*ease(.45,.95,T),VELVET,fold,over); x,y,z=c.v.T; ang=np.arctan2(x,z-.01); neck=np.where(z>.0,np.interp(np.abs(x),[0,.045,.075,.10],[1.450,1.478,1.530,1.572]),1.568); front=np.abs(x)-(.004+.16*(1.47-y).clip(0)); low=np.minimum(y-(1.285-.022*np.cos(ang*2)-.012*np.cos(ang)),.345-np.linalg.norm(c.v-[0,1.36,.012],axis=1)); c=split(trim(c,-.010*np.logaddexp.reduce([-(neck-y)/.010,-np.where(z>.03,front,1)/.010,-low/.010])))
    u=Surface(c); e=max(list_edges(c),key=len); out=hem_band(line_cloth(c,SATIN,.0032,VELVET),[e],.027); e=soften(spread(e,.003,True)[0][:-1],1.2,True); out+=[cord(u,e,.0024,closed=True,twisted=True)]
    p=u.drop(np.array([[.026,1.446,.4],[-.026,1.446,.4]]),[0,0,-1.])+[0,0,.004]; out+=[lathe([[.0170,-.003],[.0175,.002],[.0145,.004],[.0120,.0030],[.0100,.0060],[1e-6,.0080]],q,[0,.2,1.],30,BRASS) for q in p]+[lathe([[.0072,.004],[.0066,.008],[1e-6,.0105]],q,[0,.2,1.],20,GEM) for q in p]+[sweep(curve([p[0],(p[0]+p[1])/2+[0,-g,.004],p[1]],.002,.012),.0018,8,k=BRASS) for g in (.010,.022)]
    return out
def tuck_under(cape,pieces,margin=.045):
    """Табард під мантією: рука тягне мантію вперед, і кайма табарда пробивала б її, тож сховане глибше за край прибираємо."""
    s=Surface(cape); rim_=cKDTree(np.concatenate([spread(e,.004,True)[0] for e in list_edges(cape)])); out=[]; hid=[]
    for c in pieces:
        if len(hid)!=len(c.v): hid=(cast(s.ray,c.v,unit(c.v-[0,1.33,.010]))<.09)&(rim_.query(c.v)[0]>margin)
        out.append(compact(c,~hid[c.f].all(1)))
    return [c for c in out if len(c.f)]
def girdle(b,near):
    """Пояс із круглою пряжкою, книга на ланцюжках і знак святого на шнурі."""
    u=Surface(*near); loop=around(u,np.array([0,1.048,.032]),[1,0,0],[0,0,1],260,.36,5); w=ribbon(u,loop,.050,.0052,LEATHER,closed=True,cols=15); s=Surface(w); out=[w]+[r for g in (.0205,-.0205) for r in (stitches(s,loop+[0,g,0],.0072,.0046,.0006,closed=True),cord(s,loop+[0,g*.72,0],.0011,BRASS,True))]
    q=s.drop(np.array([[0,1.048,.5]]*2),[0,0,-1.])[0]; out+=[lathe(np.array([[.030,-.003],[.031,.002],[.027,.006],[.022,.004],[.018,.005],[1e-6,.006]]),q,[0,0,1.],44,BRASS)]+rays(Surface(w),q+np.array([0,0,.005]),np.array([0,0,1.]),np.array([0,1.,0]),size=.020,count=12)[:2]
    p,n=s.land(loop[int(.77*260)][None]); n=unit(n[0]*[1,0,1]); side=np.cross([0,1.,0],n); C=p[0]+n*.034-np.array([0,.092,0]); up=np.array([0,1.,0])
    def box(a,b_,c,r,k,at=C,rows=10):
        se=lambda t,e:np.sign(t)*np.abs(t)**e; la=np.linspace(-np.pi/2,np.pi/2,28); lo=np.linspace(0,TAU,64,endpoint=False); X=se(np.cos(la),r)[:,None]*se(np.cos(lo),r)[None]*a; Z=se(np.cos(la),r)[:,None]*se(np.sin(lo),r)[None]*c; Y=np.repeat((se(np.sin(la),r)*b_)[:,None],64,1); g=grid(at+X[...,None]*side+Y[...,None]*up+Z[...,None]*n,np.stack([X+Z,Y],-1),True,k=k); return outward(g,at)
    out+=[box(.044,.058,.014,.14,LINEN),box(.048,.062,.0042,.12,LEATHER,C+n*.0145),box(.048,.062,.0042,.12,LEATHER,C-n*.0145),box(.0062,.062,.0175,.3,LEATHER,C-side*.0465)]
    f=C+n*.0190; out+=[lathe([[.0135,-.001],[.0140,.0012],[.0100,.0026],[1e-6,.0032]],f,n,26,BRASS)]+[lathe(dome(.0062,.0034),f+side*x*.038+up*y_*.051,n,14,BRASS) for x in (-1,1) for y_ in (-1,1)]+[sweep(np.array([f+side*x*.043+up*y_*.057 for x,y_ in ((-1,-1),(1,-1),(1,1),(-1,1))])[[0,1,2,3]],.0012,6,closed=True,k=BRASS)]
    for g in (-.028,.028): out+=[rope(curve([p[0]+side*g*.7+n*.006,p[0]+side*g*.9+n*.022-up*.014,C+side*g+up*.060],.002,.01),.0030,BRASS)]
    out+=[sweep(np.array([C+side*.047+n*.013+up*.02,C+side*.0535+up*.02,C+side*.047-n*.013+up*.02]),.0045,8,k=BRASS)]
    return out
def make_vestment(b):
    legs=legs_cloth(WOOL); sh,mail_skirt,gown,body=hauberk(b,[trunk(b)]+legs); c,parts,top,low=tabard(b,sh,body,gown); skirt=gown+line_cloth(cut_hidden(mail_skirt,Surface(*parts),reach=.035,margin=.030),DARK,.0020,MAIL); belt=girdle(b,[c,body,*parts]); q=quilt(.046,.056,.0024)
    pad,_=arm_cloth(b,.0065,VELVET,lambda T,A:q(A*.045,T*.5),upto=.96); mail,_=arm_cloth(b,lambda T,A,o:.0125+.010*ease(.25,.62,T)*np.clip(-o[...,1],-.2,1),MAIL,lambda T,A:.0030*np.sin(T*60+2*np.sin(A)),upto=.60); m=Surface(mail); hem=max(list_edges(mail),key=lambda e:e[:,0].mean()); arms=[cut_hidden(pad,m,reach=.03,margin=.03,tuck=.004)]+line_cloth(mail,DARK,.0020,MAIL)+[rim(m,hem,.016,.0022,BRASS)]; cape=mantle(b,[mail,mirror(mail),pad,mirror(pad),c,body])
    return Part("torso",hold(cut_hidden(split(body,0),Surface(c),reach=.03,margin=.03),"body")+hold(tuck_under(cape[0],merge_list(top)),["loose","spine_01","spine_02","spine_03"])+hold(cape,["loose","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r"])+hold(skirt+low,"skirt")+hold(belt,"belt")+both(hold(arms,"body")),skin_hidden(b)&~b.find_below_sleeve(.88),[180000,20000,6400,1530],more={"tuck":0.42})
from outfit_ranger import skin_hidden
PARTS={"cleric-vestment":make_vestment}
