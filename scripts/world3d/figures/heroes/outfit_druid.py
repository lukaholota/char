"""Друїд: оплічя з осіннього листя, шкіряний нагрудник із витисненими гілками, лляна ряса до щиколоток і вовняні клапті поверх."""
from layers import *
from outfit_wizard import SOFT

def shirt(b): c=chest(b,.0070,WOOL,opening([1.462,1.476,1.505,1.545,1.56],1.535),relief=gather(np.random.default_rng(101),24,.0024,1.05,1.36)); return c,line_cloth(c,DARK,.0024,WOOL)+[rim(Surface(c),neck_loop(c),.013,.0020,LEATHER)]
def breastplate(b,under):
    """Нагрудник із тиснутої шкіри: гілки розходяться від середини, краї прошито."""
    c=chest(b,lambda th,y:.0170+.004*ease(1.12,1.04,y),LEATHER,opening([1.405,1.415,1.445,1.500,1.56],1.480),gap=.055,relief=lambda th,y:.0030*bump(turn_gap(th),.05)*ease(1.06,1.12,y),fine=1); out=plate(c,LEATHER,roll=.0024,gap=.0040,trim_=BRAID); s=Surface(c)
    wob=np.random.default_rng(109); at=lambda pts,side:s.drop(np.array([[x,y,side*.4] for x,y in pts],float),[0,0,-side])
    def vine(pts,r,side): q=curve(np.array([[x,y,0] for x,y in pts],float),.004,.018)[:,:2]; q=q+gaussian_filter(wob.normal(0,.016,q.shape),(5,0))*np.linspace(0,1,len(q))[:,None]; return cord(s,at(q,side),r,BRAID,twisted=True,sink=.45)
    buds=[]
    for side in (1,-1):
        out.append(vine([[0,1.095],[.004,1.18],[-.003,1.28],[0,1.375]],.0026,side))
        for sg in (1,-1):
            for y0,x1,y1,x2,y2 in ((1.12,.040,1.175,.098,1.190),(1.19,.036,1.250,.096,1.275),(1.26,.030,1.315,.082,1.360)):
                out.append(vine([[0,y0],[sg*x1,y1],[sg*x2,y2]],.0021,side)); out.append(vine([[sg*x1*.9,y1-.004],[sg*(x1+.022),y1+.034],[sg*(x1+.022),y1+.058]],.0017,side)); buds+=[((sg*x2,y2),side),((sg*(x1+.022),y1+.058),side)]
    rng=np.random.default_rng(103); p=np.concatenate([at([q]*2,side)[:1] for q,side in buds]); way=np.array([[q[0]*3,.35,0] for q,_ in buds]); out.append(leaves(s,p,way,.030,.0085,BRAID,rng,np.array([.1,.6,1.,.85,.45,.0]),lift=.12,curl=.05,rib=.2)); return c,out
def ryasa(b,walls):
    rng=np.random.default_rng(107); sh=skirt_shell(b,walls,WAIST+.006,.075,cols=420,step=.0068,flare=.165); fold=pleats(rng,24,.0105,.10); inner=sh.make(.0085,WOOL,fold,lambda T,A:.93+.018*np.sin(A*7+1)+.012*np.sin(A*19)-T,fine=0); out=line_cloth(inner,DARK,.0028,WOOL); faces=[inner]
    for i,(room,count,short,long,wide) in enumerate(((.0195,9,.62,.86,.42),(.0290,8,.34,.55,.70))): rag=torn(rng,count,short,long,.30-.08*i); lay=pleats(rng,18-2*i,.0115,.12); c=sh.make(lambda T,A:room+.010*T,VELVET,lambda T,A:lay(T,A)*ease(.01,.14,T),lambda T,A:np.minimum(rag(T,A),(np.abs(turn_gap(A))-.16-wide*T**.8)*.5),fine=0); out+=line_cloth(c,WOOL,.0034,VELVET); faces.append(c)
    return faces,out
def sleeve(b):
    rng=np.random.default_rng(109); c,_=arm_cloth(b,lambda T,A,o:.0120+tuck_sleeve(T)+(.014+.045*np.clip(-o[...,1],0,1)**1.2)*ease(.35,1,T),VELVET,arm_folds(rng,.0080,.65),upto=.76,start=.095,root=-.34,keep=lambda T,A:(.82+.14*np.abs(((A/TAU*8+.3*np.sin(A))%1)*2-1)-T)*.35); return c,line_cloth(c,WOOL,.0032,VELVET)
def cord_belt(b,near):
    """Плетений пояс, жмути трав, торбинка й дерев'яна застібка."""
    u=Surface(*near); loop=around(u,np.array([0,1.046,.032]),[1,0,0],[0,0,1],260,.37,5); w=ribbon(u,loop,.050,.0060,LEATHER,closed=True,cols=17); s=Surface(w); out=[w]+[cord(s,loop+[0,g,0],.0034,BRAID,True,twisted=True) for g in (.014,-.014)]; rng=np.random.default_rng(113)
    q=s.drop(np.array([[0,1.046,.6]]*2),[0,0,-1.])[0]; a=np.linspace(0,TAU,44,endpoint=False); out+=[sweep(q+[0,0,.006]+np.stack([np.cos(a)*.031,np.sin(a)*.031,0*a],1),.0056,10,closed=True,k=BRAID),lathe([[1e-6,-.044],[.0042,-.043],[.0066,-.02],[.0072,0],[.0066,.02],[.0042,.043],[1e-6,.044]],q+[0,0,.011],[.35,1.,0],14,GUT)]
    for share in (.10,.86):
        p,n=s.land(loop[int(share*260)][None]); n=unit(n[0]*[1,0,1]); top=p[0]+n*.012-[0,.018,0]; stems=np.repeat(top[None],22,0)+rng.normal(0,.0045,(22,3)); out+=[lathe([[.010,-.010],[.0125,-.004],[.0125,.004],[.010,.010]],top-[0,.004,0],[0,1.,0],16,BRAID)]; out.append(leaves(s,stems,[0,-1.,0],.095,.0085,SPRUCE,rng,np.array([.12,.12,.5,1.,.8,.4,.0]),lift=.10,curl=.02,rib=.3,rough=.20))
    p,n=s.land(loop[int(.22*260)][None]); n=unit(n[0]*[1,0,1]); out+=[lathe([[1e-6,-.052],[.020,-.050],[.034,-.034],[.036,-.014],[.026,.006],[.014,.013],[.020,.022],[1e-6,.018]],p[0]+n*.036-[0,.030,0],[0,1.,0],30,LEATHER,9,.10),lathe([[.0150,-.004],[.0185,0],[.0150,.004]],p[0]+n*.036-[0,.017,0],[0,1.,0],24,BRAID)]
    return out
def make_robe(b):
    legs=legs_cloth(WOOL); under,cloth=shirt(b); front,armor=breastplate(b,under); faces,low=ryasa(b,[trunk(b)]+legs); belt=cord_belt(b,[front,*faces]); tube,arms=sleeve(b); y,arm,leg,hand=skin_parts(b)
    return Part("torso",hold(cloth,SOFT)+hold(armor,"body")+hold(low,"skirt")+hold(belt,"belt")+both(hold(arms,SOFT)),((y>.14)&(arm<.25)&(hand<.1)&(y<1.40))|covered(b,under,tube,mirror(tube),reach=.050)&(hand<.4),[185000,17000,5850,1570])
def leaf_mantle(b):
    """Оплічя з дубового листя трьох кольорів; комір із листя стоїть довкола шиї."""
    rng=np.random.default_rng(127); sh,c,field=shoulder_yoke(b,LEATHER,room=.024,low=1.300,gap=.030,back=1.550); u=Surface(c); out=line_cloth(c,DARK,.0040,LEATHER); pile=[]
    def lay(p,to,long,lift,curl):
        pile.extend(mixed_leaves(u,p,to,long,.0235,(FUR,VELVET,LEATHER),(.46,.32,.22),OAK,rng,lift=lift,curl=curl,rib=.34,rough=.20))
    for t,count,lift in ((.97,60,.10),(.88,60,.12),(.79,58,.14),(.70,54,.15),(.61,50,.16),(.52,46,.17),(.43,42,.17),(.34,36,.16),(.25,30,.14)): p,_=place_rows(sh,field,((t,count),),.024,rng); lay(p,fall(p),.092,lift,.12)
    e=spread(max(list_edges(c),key=len),.013,True)[0]; high=e[e[:,1]>1.480]; q=np.repeat(high,2,0)+rng.normal(0,.004,(len(high)*2,3)); lay(q,unit(np.stack([q[:,0]*1.3,.30+0*q[:,1],q[:,2]],1)),.044,.20,.12); lay(q,fall(q),.062,.14,.12); front=e[(e[:,1]<=1.480)&(e[:,2]>.03)]; lay(front,fall(front)+[0,-.3,0],.076,.12,.12)
    p=u.drop(np.array([[.056,1.430,.4],[-.056,1.430,.4]]),[0,0,-1.])+[0,0,.016]; mid=(p[0]+p[1])/2+[0,-.012,.010]; clasp=[sweep(curve(np.array([p[0],mid,p[1]]),.002,.02),.0050,10,k=BRAID)]+tusk(p[0]+[.016,0,.002],[-1.,.15,0],[0,0,1.],.060,.0070,.18)+[lathe([[.0165,-.003],[.0170,.002],[.0130,.006],[1e-6,.0090]],q_,[0,.1,1.],24,SPRUCE) for q_ in p]
    return Part("shoulders",hold(out+pile,["loose","spine_03","clavicle_l","clavicle_r","upperarm_l","upperarm_r"])+hold(clasp,["only","spine_03"]),np.zeros(len(b.v),bool),[95000,9800,3900,1200])
PARTS={"druid-robe":make_robe,"druid-leaves":leaf_mantle}
