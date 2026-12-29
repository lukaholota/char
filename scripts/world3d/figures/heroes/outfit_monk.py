"""Монах: сорочка навхрест із темною облямівкою, кушак із вільними кінцями, полотняні обмотки на руках і гомілках."""
from armour import *
from bake_suit import cut_hidden
from cut_gear import boot
from outfit_wizard import SOFT
from layers import arm_points,knot_sash,press_folds,shirt_folds,sleeve_folds,tuck_sleeve,wrap_points

LAP=1.42
def lap_edge(y): return np.interp(y,[1.02,1.06,1.30,1.44,1.50,1.56],[-.128,-.112,-.020,.044,.072,.086])
def crossed(b):
    """Одне полотнище обходить тулуб і заходить саме на себе: ліва пола лягає поверх правої."""
    t=torso_of(b); a=np.searchsorted(t.ys,WAIST-.03); n=t.cols; over=int(LAP/TAU*n); turn=np.arange(-over,n+over+1); at=turn%n; U=turn/n*TAU
    rng=np.random.default_rng(41); y=t.o[:,at,1]+t.d[:,at,1]*t.r[:,at]
    room=.0095+.0065*ease(1.75,.9,U)[None]+.014*ease(1.05,1.12,y)*ease(1.32,1.16,y)+.004*ease(1.12,1.04,y)
    p=t.o[:,at]+t.d[:,at]*(t.r[:,at]+room)[...,None]; uv=np.stack(np.broadcast_arrays(U[None]*.152,t.len[:,None]),-1)
    turned=np.broadcast_to(U[None],y.shape)[a:].reshape(-1); c=grid(p[a:],uv[a:],False,flip=True,k=LINEN); face(b,c); least=.0075+.0070*ease(1.75,.9,turned); c.v=raise_off(b,c.v,least); relax(c,16,.5,ease(1.49,1.45,c.v[:,1])); c.v=raise_off(b,c.v,least); press_folds(c,shirt_folds(wrap_points(c),rng,1.088)); x,y,z=c.v.T
    lap=np.where(turned<np.pi,x-lap_edge(y),-x-lap_edge(y)); lap=np.where((turned>LAP)&(turned<TAU-LAP),.05,lap); back=np.interp(np.abs(x),[.075,.105,.140],[1.532,1.560,1.62])-y
    top=-.007*np.logaddexp.reduce([-lap/.007,-back/.007,-off_neck(b,c.v)/.007]); c=split(trim(c,np.minimum(top,armhole(c.v)+.030))); return c
def tuck_under_sash(c):
    """Під кушаком полотна нема: сорочка й поли заходять під нього на два пальці й там прилягають до тіла, інакше в русі пробивають край."""
    y=c.v[:,1]; way=unit((c.v-[0,0,.032])*[1,0,1]); thin=.006*ease(1.120,1.096,y)*(y>1.058)+.005*ease(.990,1.016,y)*(y<=1.058)
    return compact(Cloth(c.v-way*thin[:,None],c.uv,c.f,c.k),~((y>1.034)&(y<1.082))[c.f].all(1)&~((y<1.058)[c.f].all(1)&(c.v[:,1].max()>1.3)))
def reach_own_lapel(lapel,c):
    """Відстань до борту свого полотнища: внизу вони лежать одне на одному, і спідній борт фарбував би верхнє."""
    nape=int(lapel[:,2].argmin()); halves=sorted((lapel[:nape+1],lapel[nape:]),key=lambda p:p[:,1].min()); over,under=(cKDTree(p).query(c.v)[0] for p in halves); return np.where(c.v[:,2]<0,np.minimum(over,under),np.where(c.uv[:,0]<np.pi*.152,over,under))
def jacket(b):
    c=crossed(b); s=Surface(c); e=max(list_edges(c),key=lambda e:np.ptp(e[:,1])); top=(e[:,1]>1.075)&~((e[:,1]<1.245)&(e[:,0]>0)); first=np.flatnonzero(top&~np.roll(top,1))[0]; lapel=np.roll(e,-first,0)[:top.sum()]; lapel=soften(spread(lapel,.003)[0],4)
    inner=cut_hidden(chest(b,.0052,WOOL,opening([1.418,1.440,1.488,1.540,1.56],1.50),fine=0),s,reach=.030,margin=.018); out=[inner]+hem_band(line_cloth(tuck_under_sash(c),LINEN,.0034,LINEN),[lapel],.032,VELVET,.0026,only=lambda c:np.minimum(np.maximum(np.pi*.152-c.uv[:,0],c.v[:,1]-1.250),.032-reach_own_lapel(lapel,c)))
    return c,out
def hem_flap(c):
    """Виворіт кайми теж фарбований: у русі він визирає з-за краю, і світлі зубці рвали б смугу."""
    edge=max(list_edges(c),key=len); out=hem_band(line_cloth(c,LINEN,.0030,LINEN),[edge],.024,VELVET,.0020); inner=out[1]; near=cKDTree(spread(edge,.003,True)[0]).query(inner.v[inner.f].mean(1))[0]; inner.k=np.where(near<.024,VELVET,inner.k); return out
def skirt_flaps(b,walls):
    """Поли сорочки: задня з боками й права під нею, ліва передня згори."""
    rng=np.random.default_rng(43); sh=skirt_shell(b,walls,WAIST+.004,.64,cols=360,flare=.21); fold=pleats(rng,17,.0100,.14,.05); out=[]; faces=[]
    low=sh.make(.0075,LINEN,fold,lambda T,A:np.minimum((np.abs(turn_gap(A,-.95))-.10*T**.7)*.8,.98-T),fine=0); low=trim(low,low.v[:,1]-sh.C[int(.90*(len(sh.C)-1)),1])
    top=sh.make(.0170,LINEN,lambda T,A:fold(T,A)*.95+.006*T,lambda T,A:np.minimum((1.02+.10*T-np.abs(turn_gap(A,.42)))*.6,.975+.02*np.cos(A*2)-T),fine=0)
    for c in (low,top): faces.append(c); out+=hem_flap(tuck_under_sash(c))
    return faces,out
def girdle(b,near):
    """Широкий кушак у три витки, збоку вузол і два довгі кінці."""
    u=Surface(*near); loop=around(u,np.array([0,1.058,.032]),[1,0,0],[0,0,1],260,.35,5); w=ribbon(u,loop,.104,.0070,VELVET,closed=True,cols=49,shape=.3); span_hollows(w,49,[0,1.058,.032]); x=w.uv[:,1]; a=np.arctan2(w.v[:,0],w.v[:,2]-.03)
    lay=(x*3+.16*np.sin(a+.6))%1; w.v=w.v+w.normals()*(.0050*np.sin(np.pi*lay)**.6+.0012*np.sin(x*70+3*np.sin(a*2)))[:,None]; w.uv=np.stack([w.uv[:,0],x*.104],1); band_=split(w); s=Surface(w,*near)
    at=s.drop(np.array([[.062,1.052,.4]]*2),[0,0,-1.])[0]; knot,ends=knot_sash(s,[w,*near],at,.056,((.018,.46,.060),(-.020,.36,.054)),VELVET); return [band_,knot],ends
def sleeve(b):
    """Широкий рукав трохи нижче ліктя: знизу провисає, край підкочено."""
    rng=np.random.default_rng(47); sag=lambda o:np.clip(-o[...,1],0,1)
    room=lambda T,A,o:.0095+tuck_sleeve(T)+.003*ease(.05,.4,T)+.017*sag(o)**1.2*ease(.25,.95,T)+.0070*sag(o)**.7*(.5+.5*np.sin(T*58+1.6*np.sin(A*2)))**1.5*bump(T-.24,.10)
    c,sh=arm_cloth(b,room,LINEN,None,upto=.58,start=.095,root=-.34); relax(c,90,.5,ease(.065,.105,np.linalg.norm(c.v-b.joint("lowerarm_l"),axis=1))); press_folds(c,sleeve_folds(arm_points(sh),rng,.70)); relax(c,60,.5,ease(.020,.045,np.linalg.norm(c.v-arm_points(sh)([(.70,0)]),axis=1))); hem=max(list_edges(c),key=lambda e:e[:,0].mean()); return c,hem_band(line_cloth(c,LINEN,.0036,LINEN),[hem],.030,VELVET,.0024)
def make_gi(b):
    legs=legs_cloth(WOOL); c,top=jacket(b); faces,skirt=skirt_flaps(b,[trunk(b)]+legs); belt,ends=girdle(b,[c,*faces]); tube,arms=sleeve(b); y,arm,leg,hand=skin_parts(b)
    hides=((y>.93)&(leg<.7)&(arm<.25)&(hand<.1))|(covered(b,tube,mirror(tube),reach=.050)&(arm>.1))|((arm>.1)&(np.abs(b.v[:,0])<b.joint("lowerarm_l")[0]-.01))
    return Part("torso",hold(top,SOFT)+hold(skirt+ends,"skirt")+hold(belt,"belt")+both(hold(arms,SOFT)),hides,[143500,13400,5000,1715],more={"tuck":.70,"waist":.13})

def strips(turns,deep,seed):
    """Витки полотняної смуги: рельєф краю поверх попереднього й вузька борозна між витками. Нахил трохи гуляє."""
    a,b_=np.random.default_rng(seed).random(2)*TAU; lay=lambda T,A:(T*turns+A/TAU+.22*np.sin(A+a)+.10*np.sin(A*2+b_+T*9))%1
    return lambda T,A:deep*lay(T,A)**.5*(1-ease(.94,1,lay(T,A)))+deep*.18*np.sin(A*5+T*31+a),lambda T,A:np.minimum(lay(T,A),1-lay(T,A))-.055
def wind(sh,room,k,turns,deep,seed,gap=.0018,grooved=True):
    """Намотана смуга — одна ціла поверхня, темні борозни між витками лежать на ній тонкими стрічками: здалеку вони зникають цілими, а не рвуть полотно."""
    relief,slit=strips(turns,deep,seed); whole=sh.make(room,k,relief,None,fine=0); far=-slit(sh.T,sh.A).reshape(-1); T=sh.T.reshape(-1)*4; grooves=[trim(whole,np.minimum(far,.5-np.abs(T-i-.5))) for i in range(4) if grooved]
    for g in grooves: g.v=g.v+g.normals()*.0026; g.k[:]=DARK
    return whole,[whole]+grooves+line_cloth(whole,DARK,gap,k)[2:]
def hand_wraps(b):
    up=np.array([0,1.,0]); H,M=b.joint("hand_l"),b.joint("middle_01_l"); arm=limb_shell(b,"lowerarm_l","hand_l",.10,1.04,front=up,step=.0022,cols=120); palm=limb_shell(b,H,M,-.10,.80,front=np.array([0,0,1.]),far_=.06,step=.002,cols=100,share=.3)
    wound,out=wind(arm,lambda T,A:.0034+.0020*ease(.12,0,T),WOOL,8,.0040,3); fist,palm_=wind(palm,.0042,WOOL,3,.0028,5,.0014); s=Surface(wound); out+=palm_
    i=int(.10*len(arm.t)); loop=arm.C[i]+arm.o[i]*(arm.R[i]+.012)[:,None]; tie=ribbon(s,loop,.012,.0034,VELVET,closed=True,cols=9); out.append(tie); at=Surface(tie); p,n=at.land(loop[30:31]); way=unit(H-b.joint("lowerarm_l"))
    for g,long in ((.006,.062),(-.007,.046)): q=p[0]+n[0]*.003; line=np.array([q,q+way*long*.35+n[0]*.004+[0,-.003,g],q+way*long+[0,-.010,g*2.2]]); r=ribbon(s,s.land(curve(line,.003,.01))[0],.010,.0032,VELVET,cols=7); out+=line_cloth(r,VELVET,.0014)
    y,arm_,leg,hand=skin_parts(b); low=b.w[:,[i for i,n in enumerate(b.names) if n.startswith("lowerarm")]].sum(1); hides=covered(b,wound,fist,mirror(wound),mirror(fist),keep=1,reach=.014)&(low+hand>.4)
    return Part("arms",both(hold(out,"body")),hides,[64000,6400,2100,560])
def shin_wraps(b):
    """М'яке взуття з підошвою; від кісточки до коліна обмотки, перехоплені навхрест шнуром."""
    leg=legs_cloth(WOOL)[0]; base=boot(b); shoe=base[0]; relax(shoe,40,.5,ease(.012,.004,shoe.v[:,1])); shoe=trim(shoe,.142-shoe.v[:,1]+.016*bump(shoe.v[:,2]-.09,.05)); shoe.k[:]=LEATHER; soles=[c for c in base[1:] if c.k[0]==SOLE]
    sh=limb_shell(b,"calf_l","foot_l",.16,1.0,over=[leg,shoe],kind="leg",far_=.12,step=.0030,cols=130); wound,out=wind(sh,lambda T,A:.0050+.0030*ease(.10,0,T),LINEN,9,.0062,11,.0024,grooved=False); s=Surface(wound)
    T=np.linspace(.05,.93,240); lifted=Surface(Cloth(wound.v+wound.normals()*.008,wound.uv,wound.f,wound.k)); i=np.round(T*(len(sh.t)-1)).astype(int); u0,v0=sh.o[0,0],sh.o[0,len(sh.ang)//4]
    for sg in (1,-1): a=sg*T*TAU*1.6+np.pi; r=sh.R[i,np.round((a%TAU)/TAU*len(sh.ang)).astype(int)%len(sh.ang)]; out.append(ribbon(lifted,sh.C[i]+(np.cos(a)[:,None]*u0+np.sin(a)[:,None]*v0)*(r+.018)[:,None],.013,.0034,VELVET,cols=9,smooth=3))
    edge=soften(spread(max(list_edges(shoe),key=lambda e:e[:,1].mean()),.003,True)[0][:-1],2,True); out+=line_cloth(shoe,DARK,.0024,LEATHER)+[cord(Surface(shoe),edge,.0024,DARK,closed=True)]+soles
    y,arm,leg_,hand=skin_parts(b); return Part("feet",both(hold(out,"body")),y<.40,[90000,6200,2600,850])
PARTS={"monk-gi":make_gi,"monk-wraps":hand_wraps,"monk-shins":shin_wraps}
