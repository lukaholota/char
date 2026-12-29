"""Три-крін: голова з моделі богомола (take_head.py), складені очі, вусики, кільця шиї й друга пара рук свої."""
from beasts import *
from features import merge_list
from wild import fill_neck, draw_coat, loosen
from tortoise import lay_scales

NOSE=(0,.735,.160)
EYE=Eye((.0830,.8180,.0480),.0330,(1,.10,.55),(-.10,1,0),.96,.88,.86)
def place_mantis(v): return (v-[0,.695,.355])*[.85,.92,.95]+[0,.815,.045]
def ring_neck(m): return .0035*np.cos((m[...,1]+.25*m[...,2])*TAU/.021)*ease(.700,.680,m[...,1])*ease(.575,.590,m[...,1])
def shape_mantis(m,d):
    d=cut_soft(np.maximum(np.maximum(d,m[...,1]-.855),-.020-m[...,2]),.712-m[...,1],.030); d=blend(d,ball(m,(0,.797,-.010),(.070,.062,.076)),.030)
    d=blend(d,cone(m,(0,.735,.062),(0,.690,.066),.034,.040),.035)
    return blend(d,cone(m,(0,.770,-.012),(0,.600,-.004),.046,.052),.045)+ring_neck(m)
def paint_mantis(c,made):
    q=fold(c.v); ring=np.cos((q[:,1]+.25*q[:,2])*TAU/.021)*ease(.700,.680,q[:,1]); speck=lay_scales(c.v,.0120,np.random.default_rng(4)); base=lerp(.55,draw_coat(made,c.v,12,.9),ease(.725,.765,q[:,1])*ease(-.04,0,q[:,2]))
    return np.maximum(base+.24*ring+.09*ease(.24,.06,speck)*ease(.70,.72,q[:,1]),line_eyes(EYE,q,1.25)*.95).clip(.08,1)
def grow_antenna():
    path=curve_through([(.030,.858,.066),(.038,.905,.086),(.056,.975,.088),(.082,1.035,.048),(.108,1.062,-.030),(.130,1.048,-.110)],90); t=np.linspace(0,1,90)
    made=sweep(path,(.0052*(1-t)**.8+.0011)*(1+.16*np.cos(t*TAU*26)),sides=9,k=PELT); made.hangs=True; made.facts["kept"]=True; return made
def make_mantis(b):
    made=Sculpture("mantis",place_mantis); c=comb(carve(b,made,EYE,((-.150,.560,-.110),(.150,.910,.200)),shape_mantis),NOSE); feeler=grow_antenna()
    return [(c,paint_mantis(c,made)),*[(one,np.full(len(one.v),.80)) for one in left_right(feeler)]]

SHOULDER,ELBOW,WRIST,PALM=np.array([[.110,1.160,.030],[.222,1.022,.140],[.150,1.110,.300],[.128,1.160,.350]])
def bulge(t,marks): return np.interp(t,*zip(*marks))
def cover(path,marks,rings,plate):
    """Хітинова ланка: вузька в суглобах, посередині кільця щитків."""
    t=np.linspace(0,1,len(path)); step=(t*rings)%1; made=sweep(path,bulge(t,marks)*(1+plate*(step-.5)),sides=22,k=PELT,up=[0,1,.2]); near=cKDTree(path).query(made.v)[1]; return made,(.42+.42*ease(.80,1,step)+.10*ease(.2,0,step))[near]
def claw(at,way,down,long,wide,k=HORN):
    s=np.linspace(0,1,14); path=curve_through([at,at+way*long*.5+down*long*.06,at+way*long+down*long*.34],14); return sweep(path,wide*(1-s)**.6+.0006,sides=10,k=k)
def make_limb():
    line=lambda a,b,sag,n: curve_through([a,(a+b)/2+np.array(sag),b],n); arm,fore=line(SHOULDER,ELBOW,(.006,-.004,-.004),60),line(ELBOW,WRIST,(.006,-.006,.004),70)
    out=[cover(arm,[(0,.034),(.35,.037),(.75,.028),(1,.024)],4,.12),cover(fore,[(0,.024),(.22,.036),(.60,.028),(1,.017)],6,.12)]
    way=unit(WRIST-ELBOW); palm=cover(line(WRIST,PALM,(.002,-.003,.002),24),[(0,.016),(.55,.024),(1,.018)],2,.10); out.append(palm); reach=unit(PALM-WRIST); aside=unit(np.cross(reach,[0,1,0])); front=unit(np.cross(aside,reach))
    for turn,side in ((-.55,-.013),(0,0),(.55,.013)):
        ahead=unit(reach+aside*turn*.7); root=PALM+aside*side-reach*.008; finger=line(root,root+ahead*.044,front*.006,20); out.append(cover(finger,[(0,.0098),(.5,.0088),(1,.0070)],3,.16)); tip=claw(finger[-1]-ahead*.003,ahead,front,.026,.0062); out.append((tip,np.full(len(tip.v),.9)))
    thumb=claw(WRIST+reach*.026-aside*.016,unit(reach*.6-aside*.7),front,.040,.0080); out.append((thumb,np.full(len(thumb.v),.9)))
    down=unit(np.cross(way,np.cross([0,-1,0],way)))
    for t in np.linspace(.16,.78,6): at=ELBOW+(WRIST-ELBOW)*t+down*.024*bulge(t,[(0,.8),(.25,1.1),(.8,.75)]); thorn=claw(at,unit(down+way*.35),way,.020+.008*np.sin(t*9),.0046); out.append((thorn,np.full(len(thorn.v),.85)))
    return out
def hang_limbs(b):
    pieces=[twin for c,mask in make_limb() for twin in ((c,mask),(mirror(c),mask))]
    return Part("limbs",[(c,"limbs") for c,_ in pieces],BARE(b),[16000,4200,1300,420],limbs=[SHOULDER,ELBOW,WRIST],paint=paint_nearest(pieces))

PARTS={"thri-kreen-head":loosen(build(make_mantis,EYE,[110000,14000,4200,1200],(0,.740,.130),(.060,.055,.060))),"thri-kreen-limbs":hang_limbs}
