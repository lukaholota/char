import json
"""Костюм для браузера: вершини, розбиті шви, матеріал кожного трикутника, затінення складок і потертість."""
import pickle
from parts import *
from cut_shells import above_yoke_line
from armour import raise_off
from embreex import rtcore_scene as rs
from embreex.mesh_construction import TriangleMesh
import time
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
def fix_uv(c):
    """Полотно з каймою (hem_band) — дві окремі викрійки в одній сітці, кожна виправляється сама."""
    if not c.facts.get("hemmed"): return fix_piece_uv(c)
    n=len(c.v); mine=connected_components(coo_matrix((np.ones(2*len(c.f)),(c.f[:,:2].reshape(-1),c.f[:,1:].reshape(-1))),(n,n)),False)[1][c.f[:,0]]; V,N,U,F=[],[],[],np.empty_like(c.f); at=0
    for one in np.unique(mine): v,m,uv,f,_=fix_piece_uv(compact(c,mine==one)); V.append(v); N.append(m); U.append(uv); F[mine==one]=f+at; at+=len(v)
    return np.concatenate(V),np.concatenate(N),np.concatenate(U),F,int(c.k[0])
def fix_piece_uv(c):
    """Стрічки з часткою впоперек стають метрами (крім тасьми); шов кільця розрізається."""
    uv=c.uv.astype(float).copy(); v,f,n=c.v,c.f,c.normals(); e,e2=v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]]; d,d2=uv[f[:,1]]-uv[f[:,0]],uv[f[:,2]]-uv[f[:,0]]; det=d[:,0]*d2[:,1]-d[:,1]*d2[:,0]; ok=np.abs(det)>1e-12
    across=np.median(np.linalg.norm((e2*d[:,:1]-e*d2[:,:1])[ok]/det[ok][:,None],axis=1)) if ok.any() else 1
    braid=c.k[0]==BRAID
    if across<.15 and not braid: uv[:,1]*=across
    for ax in range(2):
        if braid and ax==1: continue
        u=uv[:,ax][f]; long=np.linalg.norm(v[f]-v[f][:,[1,2,0]],axis=2).max(1); far=u.max(1)-u.min(1); full=uv[:,ax].max()-uv[:,ax].min(); bad=(far>.5*full)&(far>6*long)
        if not bad.any(): continue
        step=np.median(np.diff(np.unique(np.round(uv[:,ax],6)))); low=u<u.mean(1,keepdims=True); ids=np.unique(f[bad][low[bad]]); new=np.full(len(v),-1); new[ids]=len(v)+np.arange(len(ids)); add=uv[ids].copy(); add[:,ax]+=full+step
        g=f.copy(); m=bad[:,None]&low; g[m]=new[f[m]]; f=g; v,n,uv=np.concatenate([v,v[ids]]),np.concatenate([n,n[ids]]),np.concatenate([uv,add])
    return v,n,uv,f,int(c.k[0])
def join(parts):
    V,N,U,F,K=[],[],[],[],[]; at=0
    for c in parts: v,n,u,f,k=fix_uv(c); V.append(v);N.append(n);U.append(u);F.append(f+at);K.append(np.full(len(v),k)); at+=len(v)
    return [np.concatenate(x) for x in (V,N,U,F,K)]
def shade(P,N,V,F,count=40,reach=.22):
    """Частка відкритого неба навколо точки; ближчі перепони темніші."""
    scene=rs.EmbreeScene(); TriangleMesh(scene,V.astype(np.float32),F.astype(np.int32)); i=np.arange(count)+.5; z=np.sqrt(1-i/count); a=np.pi*(1+5**.5)*i; r=np.sqrt(1-z*z); t=np.where(np.abs(N[:,1:2])<.9,[[0,1.,0]],[[1.,0,0]]); x=unit(np.cross(t,N)); y=np.cross(N,x); out=np.zeros(len(P)); o=(P+N*.0007).astype(np.float32)
    for k in range(count): d=(x*r[k]*np.cos(a[k])+y*r[k]*np.sin(a[k])+N*z[k]); hit=scene.run(o,d.astype(np.float32),dists=np.full(len(P),reach,np.float32),query="DISTANCE"); out+=np.clip(hit/reach,0,1)**.55
    return out/count
def loosen(A,V,part,names):
    """Поли плаща рухаються окремо від ніг, тож тінь від них у позі спокою не запікається."""
    free=np.isin(part,[names.index(f"hems:{i}") for i in (66,67,68)]); low=ease(1.35,1.0,V[:,1]); return np.where(free,lerp(A,np.maximum(.62+.38*A,A),low),A)
def wear(V,N,F):
    """Опуклі краї світліші: скільки вершина виступає над сусідами."""
    s=np.zeros_like(V); w=np.zeros(len(V))
    for a,b in ((0,1),(1,2),(2,0)):
        for i,j in ((a,b),(b,a)): np.add.at(s,F[:,i],V[F[:,j]]); np.add.at(w,F[:,i],1)
    mean=s/np.maximum(w,1)[:,None]; e=np.zeros(len(V)); [np.add.at(e,F[:,i],np.linalg.norm(V[F[:,j]]-V[F[:,i]],axis=1)) for i,j in ((0,1),(1,2),(2,0))]; long=e/np.maximum(w/2,1); x=((V-mean)*N).sum(1)/np.maximum(long,1e-6)
    for _ in range(3): q=np.zeros(len(V)); [np.add.at(q,F[:,i],x[F[:,j]]) for i,j in ((0,1),(1,2),(2,0),(1,0),(2,1),(0,2))]; x=.4*x+.6*q/np.maximum(w,1)
    return np.clip(x*3.2,-1,1)
def body_part(b):
    up=b.v[:,1]; hide=(up>1.455)&(np.abs(b.v[:,0])<.17); under=(np.maximum(b.arm['l'],b.arm['r'])<.5)&~((up>1.40)&(np.abs(b.v[:,0])<.08)&(b.v[:,2]>0)); return b.v-b.n*(under*.002)[:,None],b.f[~hide[b.f].any(1)]
def cut_hidden(c,cover,reach=.022,margin=.025,tuck=0):
    """Прибирає сорочку під камзолом: у позі прихований шар пробивав би верхній."""
    n=c.normals(); start=c.v+n*.0005; d=cast(cover.ray,start,n); inner=cast(cover.ray,start,-n); out=(inner<.010)&~(d<=reach); seen=~(d<=reach)&~out; deep=cKDTree(c.v[seen]).query(c.v)[0] if seen.any() else np.full(len(c.v),np.inf); near=deep<margin
    c.v=c.v-n*(np.where(out,inner+.0020,0)+tuck*np.where(seen,0,np.clip(deep/margin*2,0,1)))[:,None]
    return compact(c,near[c.f].any(1))
def tuck_under_yoke(b,c,lap=.010,deep=.011):
    over,middle=above_yoke_line(c.v); sunk=ease(-.016,.002,over)*(middle<0); low=c.v-c.normals()*(deep*sunk)[:,None]; side=(ease(.100,.135,np.abs(c.v[:,0]))*(sunk>0))[:,None]; c.v=low+(raise_off(b,low,.0066)-low)*side; return trim(c,np.maximum(lap-over,middle))
def write(name,V,N,U,F,K,A,W):
    for m,x,t in (("spots",V,"<f4"),("normals",N,"<f4"),("uvs",U,"<f4"),("kinds",K,"u1"),("shades",np.stack([A*255,W*127.5+127.5],1).round(),"u1"),("index",F,"<u4")): np.asarray(x).astype(t).tofile(CUT/f"{name}-{m}.bin")
    print(name,len(V),len(F))
if __name__=="__main__":
    b=Dummy(); out=[]; names=[]; t=time.time()
    for n,k in (("shirt",LINEN),("leg_l",WOOL),("leg_r",WOOL)): c=split(pickle.load(open(CUT/f"{n}.pkl","rb"))); c=crease_leg(c) if n[:3]=="leg" else c; c.k[:]=k; out.append(c); names.append(n)
    for p in sorted(CUT.glob("made_*.pkl")):
        if p.stem[5:] in ("tassets","wings","cloak"): continue
        x=merge_list(pickle.load(open(p,"rb")))
        if p.stem=="made_coat": x=[tuck_under_yoke(b,x[0])]
        out+=x; names+=[f"{p.stem[5:]}:{i}" for i in range(len(x))]
    shirt_front=max((n for i,n in enumerate(names) if n[:5]=="yoke:" and out[i].k[0]==LINEN),key=lambda n:len(out[names.index(n)].f)); coat=Surface(*[out[i] for i,n in enumerate(names) if n in ("coat:0","yoke:0")]); under=[i for i,n in enumerate(names) if n=="shirt" or n==shirt_front]
    for i in under: whole=len(out[i].f); out[i]=cut_hidden(out[i],coat); print(names[i],whole,"→",len(out[i].f))
    V,N,U,F,K=join(out); np.repeat(np.arange(len(out)),[len(fix_uv(c)[0]) for c in out]).astype('<u2').tofile(CUT/'suit-parts.bin'); (CUT/'suit-parts.json').write_text(json.dumps(names)); bv,bf=body_part(b); hv,hf=np.load(LAB/"head.npz")["v"],None
    from lab_write import load,tris
    _,Q,_=load("head2"); hf=tris(Q); hv=hv*1.05+[0,1.503-.575*1.05,.004-.03*.05]; allV=np.concatenate([V,bv,hv]); allF=np.concatenate([F,bf+len(V),hf+len(V)+len(bv)])
    part=np.repeat(np.arange(len(out)),[len(fix_uv(c)[0]) for c in out]); A=loosen(shade(V,N,allV,allF),V,part,names); print("ao",round(time.time()-t)); write("suit",V,N,U,F,K,A,wear(V,N,F)); np.savez(CUT/"skin-shade.npz",body=shade(bv,b.n,allV,allF))
    for p in ("lute","rapier","scabbard"): V,N,U,F,K=join(merge_list(pickle.load(open(CUT/f"prop_{p}.pkl","rb")))); write(p,V,N,U,F,K,shade(V,N,V,F,reach=.12),wear(V,N,F))
    print(round(time.time()-t))
