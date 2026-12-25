"""Який трикутник і з якими частками накриває кожен піксель розкладки. Рахується один раз: ліплення розкладку не змінює."""
from lab_write import *
def raster(tri_uv, side):
    who=np.full((side,side),-1,np.int32); share=np.zeros((side,side,2),np.float32); solid=np.zeros((side,side),bool)
    P=np.stack([tri_uv[...,0]*side,(1-tri_uv[...,1])*side],-1)
    lows=np.maximum(np.floor(P.min(1)-1.5),0).astype(int); highs=np.minimum(np.ceil(P.max(1)+1.5),side).astype(int)
    for t in range(len(P)):
        (ax,ay),(bx,by),(cx,cy)=P[t].tolist(); area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay)
        if abs(area)<1e-9: continue
        x0,y0=lows[t]; x1,y1=highs[t]; x=np.arange(x0,x1)+.5; y=(np.arange(y0,y1)+.5)[:,None]
        b=((x-ax)*(cy-ay)-(cx-ax)*(y-ay))/area; c=((bx-ax)*(y-ay)-(x-ax)*(by-ay))/area; least=np.minimum(np.minimum(b,c),1-b-c)
        part=(slice(y0,y1),slice(x0,x1)); exact=least>=-1e-6; take=(least>=-1.2/max(abs(area)**.5,1.2))&(exact|(who[part]<0))&~(solid[part]&~exact)
        who[part][take]=t; share[part][take]=np.stack([b,c],-1)[take]; solid[part]|=exact
    return who,share
if __name__=="__main__":
    v,q,uv=load("head2"); side=int(sys.argv[1]); T=np.concatenate([uv[:,[0,1,2]],uv[:,[0,2,3]]]); who,share=raster(T,side); np.savez(LAB/f"raster-{side}.npz",who=who,share=share); print(side,(who>=0).mean())
