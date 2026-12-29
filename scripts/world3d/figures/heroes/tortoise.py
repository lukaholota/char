"""Черепаха: голова й панцир із моделі велетенської черепахи (take_beast.py, take_shell.py); рот, лускаті щитки й підкладка панцира свої."""
from beasts import *
from features import merge_list

TORTLE_NOSE=(0,.765,.185)
TORTLE_EYE=Eye((.0620,.8130,.1180),.0150,(1.2,.05,.85),(-.10,1,0),.86,.62,.62)
def place_tortle(v): return (v-[0,.33,.75])*[.80,.78,.76]+[0,.785,.040]
def shape_tortle(m,d):
    x,y,z=np.abs(m[...,0]),m[...,1],m[...,2]; d=cut_soft(np.maximum(d,-.055-z),.640-y,.030); d=blend(d,ball(m,(0,.775,-.010),(.080,.080,.066)),.030); d=blend(d,ball(m,(0,.690,.005),(.062,.085,.058)),.035)
    lip=.752+.30*(.150-z).clip(0,.06)-.006*np.cos(np.minimum(x/.030,np.pi)); groove=np.hypot((y-lip)/.0042,(.075-z).clip(0)/.010)-1
    return np.maximum(d,-np.maximum(groove*.0042,-(d+.011)))
def lay_scales(p,size,rng):
    """Відстань до межі лускатої клітини, частка її розміру."""
    cell=np.floor(p/size); _,first=np.unique(cell,axis=0,return_index=True); seeds=(cell[first]+.5+rng.uniform(-.38,.38,(len(first),3)))*size; seeds=p[cKDTree(p).query(seeds)[1]]
    near,_=cKDTree(seeds).query(p,k=3); return np.where(near[:,1]-near[:,0]<1e-9,near[:,2],near[:,1]-near[:,0])/size
def paint_tortle(c,made):
    q=fold(c.v); rng=np.random.default_rng(7); fine=lay_scales(c.v,.0085,rng); wide=lay_scales(c.v,.0200,rng); face=ease(.070,.110,q[:,2]); beak=ease(.150,.166,q[:,2])*ease(.80,.785,q[:,1])
    cell=lerp(wide,fine,face*(1-ease(.805,.835,q[:,1]))); seam=ease(.22,.04,cell)*(1-beak); tone=.5+(made.read_mask(c.v,9)-.5)*.55; low=ease(.735,.700,q[:,1])*ease(.02,.06,q[:,2])
    tone=lerp(tone,.22,low*.7); mouth=near_spot(np.stack([q[:,0]*0,q[:,1]-(.752+.30*(.150-q[:,2]).clip(0,.06)),q[:,2]],1),(0,0,.130),(1,.0045,.055))
    return np.maximum.reduce([lerp(tone,.80,seam),lerp(0,.74,beak*.6),mouth*.95,line_eyes(TORTLE_EYE,q)*.8]).clip(0,1)
def make_tortle(b):
    made=Sculpture("tortle",place_tortle); c=comb(carve(b,made,TORTLE_EYE,((-.150,.560,-.115),(.150,.930,.215)),shape_tortle),TORTLE_NOSE); return [(c,paint_tortle(c,made))]

HALF,LONG,DEEP=.300,.395,.250
MIDDLE=np.array([0,1.135,-.095])
def make_shell(b):
    """Панцир — карта висот згори: полярна сітка в межах овалу, край загнутий, знизу пласка підкладка."""
    made=np.load(Path(__file__).with_name("tortle-shell.npz")); high,tone=made["high"],made["tone"]; from scipy.ndimage import gaussian_filter,map_coordinates
    rows,columns=95,180; ring=np.linspace(0,1,rows)**.92; turn=np.linspace(0,TAU,columns,endpoint=False); s,c=np.sin(turn),np.cos(turn); round_=(np.abs(s)**2.5+np.abs(c)**2.5)**(-1/2.5)
    a,l=np.outer(ring,s*round_),np.outer(ring,c*round_)  # l=1 — до голови
    at=[((l*.715-.215)+1.03)/.005,((a*.455)+.525)/.005]; rough=map_coordinates(high,at,order=1,mode="nearest"); soft=map_coordinates(gaussian_filter(high,7),at,order=1,mode="nearest"); low=map_coordinates(tone,at,order=1,mode="nearest")
    arch=.56*(1-np.outer(ring,np.ones(columns))**2.6)**.62; detail=(rough-soft).clip(-.03,.03)*ease(1,.90,ring)[:,None]; rise=lerp(np.minimum(soft,arch+.03).clip(0),arch,.55+.45*ease(.75,.97,ring)[:,None])+detail*.9
    top=MIDDLE+np.stack([a*HALF,l*LONG,-rise/.56*DEEP],-1); top[...,2]-=.012*np.abs(l)**2
    lip=top[-1]; under=np.stack([lerp(lip,MIDDLE+(lip-MIDDLE)*[k,k,1]+[0,0,z],1) for k,z in ((1.018,.010),(1.010,.024),(.96,.030),(.80,.012),(.55,-.004),(.25,-.008),(.02,-.008))])
    uv=np.stack([a*HALF,l*LONG],-1); shell=grid(top,uv,True,KERATIN); belly=grid(np.concatenate([lip[None],under]),np.concatenate([uv[-1:],uv[-1:]*np.linspace(1.02,1.4,len(under))[:,None,None]]),True,KERATIN)
    for cloth,way in ((shell,-1),(belly,1)):
        if cloth.normals().mean(0)[2]*way<0: cloth.f=cloth.f[:,::-1]
    calm=gaussian_filter(low,(4,4)); seam=((low-calm)/.10); mask=(.62-.42*seam-.55*(low-np.median(low))).clip(.05,.95); mask=lerp(mask,.72,ease(.955,.985,ring)[:,None]); mask=np.minimum(mask,1-.75*ease(.955,.985,ring)[:,None]*ease(.10,.03,np.abs((turn/TAU*24)%1-.5))[None]); belly.least=.55
    return [(shell,mask.ravel()),(belly,np.full(len(belly.v),.70))]
def hang_shell(b):
    pieces=make_shell(b); return Part("feature",[(c,["bone","spine_03"]) for c,_ in pieces],BARE(b),[24000,6000,1800,560],paint=paint_nearest(pieces))

PARTS={"tortle-head":build(make_tortle,TORTLE_EYE,[110000,14000,4200,1200],(0,.752,.140),(.070,.022,.075),coat=.5),"tortle-shell":hang_shell}
