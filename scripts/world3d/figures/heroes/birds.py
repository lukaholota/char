"""Голови совина й кенку: сипуха й крук із готових моделей (take_beast.py), пір'я, повіки й шия ті самі, що в орла з beasts.py."""
from beasts import *

def far_from_eye(eye,q,near,far): return ease(near,far,np.linalg.norm(q-eye.c,axis=1)/eye.r)
def part_beak(c,share,plain,horny):
    """Дзьоб і морда — два шматки зі спільним краєм; share понад .5 — дзьоб."""
    face,beak=trim(c,.5-share),trim(c,share-.5); beak.k=np.full(len(beak.f),KERATIN); tree=cKDTree(c.v)
    return [(face,plain[tree.query(face.v)[1]]),(beak,horny[tree.query(beak.v)[1]])]
def round_nape(m,d,crown,size): d=cut_soft(np.maximum(d,-.050-m[...,2]),.640-m[...,1],.030); return blend(d,ball(m,crown,size),.025)

OWL_NOSE=(0,.735,.128)
OWL_EYE=Eye((.0550,.7850,.0860),.0205,(.42,-.04,1),(-.16,1,0),.86,.70,.66)
def place_owl(v): q=(v-[0,.65,.68])*[.40,.40,.42]+[0,.785,.100]; q[:,0]*=1-.34*ease(.725,.650,q[:,1]); return q
def shape_owl(m,d): return round_nape(m,d,(0,.795,-.004),(.108,.088,.074))
def find_owl_beak(q): x,y,z=q.T; return .5+((.0150-x)*ease(.688,.700,y)-ease(.738,.752,y)*.02-ease(.112,.106,z)*.02)/.02
def paint_owl(c,made):
    q=fold(c.v); clear=far_from_eye(OWL_EYE,q,1.5,2.3); drawn=.5+(made.read_mask(c.v,9)-.5)*1.5; drawn=np.where(drawn<.5,drawn*ease(.5,.30,drawn),drawn)
    return np.maximum(.04+(drawn-.04)*clear,line_eyes(OWL_EYE,q,2.2)*.75).clip(0,.92),np.full(len(q),.40)
def make_owl(b):
    made=Sculpture("owlin",place_owl); c=comb(carve(b,made,OWL_EYE,((-.150,.560,-.115),(.150,.930,.180)),shape_owl),OWL_NOSE); return [*part_beak(c,find_owl_beak(fold(c.v)).clip(0,1),*paint_owl(c,made)),lay_hackles(c,np.random.default_rng(31))]

RAVEN_NOSE=(0,.765,.250)
RAVEN_EYE=Eye((.0600,.7870,.0480),.0130,(1.30,.02,1),(-.20,1,.10),.84,.52,.56)
def place_raven(v): q=(v-[0,.69,.60])*[.50,.62,.60]+[0,.80,.050]; q[:,0]*=1-.30*ease(.715,.650,q[:,1]); return q
def shape_raven(m,d): return round_nape(m,d,(0,.785,-.010),(.078,.066,.072))
def find_raven_beak(q): x,y,z=q.T; return .5+(z-.076-.35*(.744-y).clip(0)-.10*(y-.800).clip(0))/.02
def paint_raven(c,made):
    q=fold(c.v); return np.maximum(.52,line_eyes(RAVEN_EYE,q)*.85),(.46+(made.read_mask(c.v,9)-.5).clip(-.1,.3)*.6).clip(0,1)
def make_raven(b):
    made=Sculpture("kenku",place_raven); c=comb(carve(b,made,RAVEN_EYE,((-.130,.560,-.115),(.130,.900,.285)),shape_raven),RAVEN_NOSE); return [*part_beak(c,find_raven_beak(fold(c.v)).clip(0,1),*paint_raven(c,made)),lay_hackles(c,np.random.default_rng(32))]

PARTS={"owlin-head":build(make_owl,OWL_EYE,[110000,16000,4200,1200],(0,.745,.115),(.090,.090,.050),coat=.06,shrink=.09,parted=True),
    "kenku-head":build(make_raven,RAVEN_EYE,[110000,16000,4200,1200],(0,.760,.170),(.045,.045,.100),coat=.5,shrink=.09,parted=True)}
