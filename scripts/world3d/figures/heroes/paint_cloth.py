"""Шари тканин, шкіри й металу: яскравість навколо 1 і нахил поверхні. Стрічка 15 квадратів згори вниз."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from lab_write import LAB
OUT=Path(sys.argv[1]); SRC=LAB/"polyhaven"; SIDE=1024
wrap=lambda x,s: gaussian_filter(x,s,mode="wrap")
ease=lambda a,b,x: (lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
def scan(name,flat=.12,bump=1.):
    """Знята тканина: великі плями прибрані, лишається переплетення."""
    read=lambda kind:np.asarray(Image.open(SRC/f"{name}-{kind}.jpg").convert("RGB").resize((SIDE,SIDE),Image.LANCZOS),float)/255
    light=(read("diff")**2.2)@[.2126,.7152,.0722]; light=light/np.maximum(wrap(light,SIDE*flat),1e-3); n=read("nor")*2-1; return light[::-1],n[::-1,:,0]*bump,n[::-1,:,1]*bump
def carve(height,light,deep):
    """height — у частках плитки."""
    dx=(np.roll(height,-1,1)-np.roll(height,1,1))*SIDE/2*deep; dy=(np.roll(height,-1,0)-np.roll(height,1,0))*SIDE/2*deep; l=np.sqrt(1+dx*dx+dy*dy); return light,-dx/l,-dy/l
Y,X=np.mgrid[0:SIDE,0:SIDE]/SIDE+.5/SIDE; rng=np.random.default_rng(4)
near=lambda a:(a+.5)%1-.5
def brocade():
    """Огівальна сітка з квіткою-лірою: ворс поверх гладкого тла."""
    lat=np.cos(2*np.pi*X)+np.cos(2*np.pi*Y); a=np.abs(lat+.10*np.cos(2*np.pi*(X+Y)*4)*np.cos(2*np.pi*(X-Y)*4)); mask=np.maximum(ease(.075,.045,np.abs(a-.17)),ease(.03,.012,a)*.9)
    for cx,cy in ((0,0),(.5,.5)):
        x,y=near(X-cx),near(Y-cy)
        r=np.hypot(x,y); turn=np.arctan2(x,y)
        def ring(count,start,end,wide,shift=0.,round_=1.7):
            """Вінець однакових пелюсток, ширших до кінчика."""
            step=2*np.pi/count; a=(turn-shift+step/2)%step-step/2; u,v=r*np.cos(a),r*np.sin(a); t=np.clip((u-start)/(end-start),0,1); return ease(0,.006,wide*np.sqrt(np.maximum(1-(2*t**round_-1)**2,0))*ease(0,.25,t)-np.abs(v)),v,t
        big,v,t=ring(8,.075,.225,.040); big*=1-ease(.006,.003,np.abs(v))*ease(.82,.6,t)*.9; small,_,_=ring(8,.150,.262,.016,np.pi/8); core,_,_=ring(8,.018,.066,.013); dots=ease(.0125,.008,np.hypot(r*np.cos((turn+np.pi/8)%(np.pi/4)-np.pi/8)-.288,r*np.sin((turn+np.pi/8)%(np.pi/4)-np.pi/8))); mask=np.maximum.reduce([np.where(r<.30,0,mask),big,small,core,dots,ease(.013,.009,r)])
    for cx,cy in ((.5,0),(0,.5)):
        r=np.hypot(near(X-cx),near(Y-cy)); mask=np.maximum(mask,ease(.034,.028,r)-ease(.022,.017,r)+ease(.011,.007,r))
    mask=np.maximum(mask,0); mask=wrap(mask,SIDE/900); twill=.5+.5*np.sin(2*np.pi*(X*150+Y*150)); pile=wrap(rng.normal(0,1,X.shape),1.1); pile/=pile.std(); high=mask*.0055+(1-mask)*twill*.00035+mask*pile*.0004; return carve(wrap(high,.7),.62+.62*mask+pile*.05*mask+(twill-.5)*.10*(1-mask),1.)
def braid():
    """Золота тасьма: дві переплетені жили між крученими краями. Два повтори вздовж."""
    u=X*2; high=np.zeros_like(X); tone=np.full_like(X,.45)
    def lay(h,m,t):
        nonlocal high,tone
        up=m&(h>high); high=np.where(up,h,high); tone=np.where(up,t,tone)
    for sg in (1,-1):
        at=.5+sg*.205*np.sin(2*np.pi*u); slope=sg*.205*2*np.pi*np.cos(2*np.pi*u)*.8; d=(Y-at)/np.sqrt(1+slope**2); lift=.5+.5*sg*np.cos(2*np.pi*u); w=.085; m=np.abs(d)<w; body=np.sqrt(np.maximum(1-(d/w)**2,0)); thread=.5+.5*np.cos(2*np.pi*(d/w*2.0+0)); lay(.030*body+.020*lift*body+.007*thread*body,m,.78+.34*thread*body+.10*np.sin(2*np.pi*u*26+d*60))
    for c in (.0,.5): r=np.hypot(near(u-c-.25),(Y-.5)*1.25); m=r<.07; lay(.05*np.sqrt(np.maximum(1-(r/.07)**2,0)),m,np.full_like(X,1.18))
    for c in (.075,.925): d=(Y-c)/.07; m=np.abs(d)<1; tw=.5+.5*np.cos(2*np.pi*(u*9+d*.45*np.sign(.5-c))); body=np.sqrt(np.maximum(1-d*d,0)); lay((.030+.018*tw)*body,m,.72+.42*tw)
    base=.5+.5*np.sin(2*np.pi*u*30); high=np.where(high<=0,.004*base,high); tone=np.where(tone==.45,.42+.12*base,tone); return carve(wrap(high,SIDE/500),tone,.62)
def metal():
    dents=sum(wrap(rng.normal(0,1,X.shape),SIDE*s)*s*w for s,w in ((.016,1.),(.034,1.1))); dents/=dents.std(); fine=wrap(rng.normal(0,1,X.shape),.8); fine/=fine.std(); lines=np.zeros_like(X)
    for _ in range(170):
        a=rng.uniform(0,np.pi); x0,y0=rng.random(2); long=rng.uniform(.03,.16); t=np.linspace(0,long,int(long*SIDE*1.5)); i=((y0+np.sin(a)*t)*SIDE).astype(int)%SIDE; j=((x0+np.cos(a)*t)*SIDE).astype(int)%SIDE; lines[i,j]=rng.uniform(.3,1)
    lines=wrap(lines,.7); return carve(dents*.0011-lines*.0003,1+dents*.06+fine*.02+lines*.12,1.)
def mail():
    """Кільчаста сітка: ряди кілець 4-в-1, кожен другий нахилений у другий бік."""
    n=12; high=np.zeros_like(X)-1; tone=np.full_like(X,.10)
    for row in range(n*2):
        cy=(row+.5)/(n*2); lean=1 if row%2 else -1; x=near((X*n-(.5 if row%2 else 0)))/n; y=near(Y-cy); u,v=x*n/.62,y*n/.62; r=np.hypot(u,v*1.05); body=np.sqrt(np.maximum(1-((r-.78)/.20)**2,0)); h=body*.16+lean*u*.22; m=(body>0)&(h>high); high=np.where(m,h,high); tone=np.where(m,.62+.55*body,tone)
    return carve(wrap(np.maximum(high,-.35),SIDE/700)/n*.62,wrap(tone,SIDE/1400),.75)
def fur():
    """Шерсть уздовж v: дрібні волосини, зібрані в пасма."""
    streak=lambda a,b: (lambda q:q/q.std())(gaussian_filter(rng.normal(0,1,X.shape),(SIDE*b,SIDE*a),mode="wrap")); fine=streak(.0011,.030); lock=streak(.007,.045); return carve(fine*.0007+lock*.0016,.95+fine*.16+lock*.20,1.)
def scales():
    """Луска внапуск, вістрям донизу."""
    n=9; high=np.zeros_like(X); tone=np.full_like(X,.4); top=np.full_like(X,-9.)
    for row in range(n*2):
        for shift in (-1,0,1):
            v=((row+.5)/(n*2)+shift-Y)*n; x=near(X*n-(.5 if row%2 else 0)); q=np.clip((v-.30)/.72,0,1); w=.53*(1-q**2.2)**.8; m=(v>0)&(v<1.02)&(np.abs(x)<w); d=np.clip(np.minimum((w-np.abs(x))/.15,(1.02-v)/.2),0,1); h=.09*np.sqrt(1-(1-d)**2)+.16*v+.05*np.exp(-(x/.06)**2); use=m&(v>top); top=np.where(use,v,top); high=np.where(use,h,high); tone=np.where(use,.55+.45*d+.12*np.exp(-(x/.07)**2),tone)
    grain=wrap(rng.normal(0,1,X.shape),SIDE/500); grain/=grain.std(); return carve(wrap(high,SIDE/700)/n*.6+grain*.00010,wrap(tone,SIDE/1000)+grain*.025,.8)
layers=[scan("velour_velvet"),brocade(),braid(),scan("rough_linen"),scan("poly_wool_herringbone"),scan("scuba_suede"),scan("crepe_satin"),scan("brown_leather"),scan("leather_white"),metal(),scan("plywood",.4),scan("wood_table_001",.4),mail(),fur(),scales()]
strip=np.concatenate([np.stack([l*.5,x*.5+.5,y*.5+.5],-1) for l,x,y in layers]); whole=Image.fromarray((np.clip(strip,0,1)*255+.5).astype(np.uint8))
for side,name in ((SIDE,"cloth-layers"),(SIDE//2,"cloth-layers-512")):
    small=Image.new("RGB",(side,side*len(layers)))
    for k in range(len(layers)): small.paste(whole.crop((0,k*SIDE,SIDE,(k+1)*SIDE)).resize((side,side),Image.LANCZOS),(0,k*side))
    small.save(OUT/f"{name}.webp",quality=82 if side==SIDE else 74,method=4 if side==SIDE else 6)
