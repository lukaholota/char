"""Властивості поверхні голови на вершинах: нормаль, затінення, кривина, просвічування."""
from lab_write import *
from sculpt import sculpt, find_eyes, find_ears, ease

def normals(v,t):
    n=np.zeros_like(v); f=np.cross(v[t[:,1]]-v[t[:,0]],v[t[:,2]]-v[t[:,0]])
    for a in range(3):
        for k in range(3): n[:,k]+=np.bincount(t[:,a],f[:,k],len(v))
    return n/np.maximum(np.linalg.norm(n,axis=1,keepdims=True),1e-12)
def edges(q): 
    e=np.concatenate([q[:,[0,1]],q[:,[1,2]],q[:,[2,3]],q[:,[3,0]]]); e=np.concatenate([e,e[:,::-1]]); return np.unique(e,axis=0)
def blur(values,e,times):
    n=len(values); deg=np.bincount(e[:,0],minlength=n)
    for _ in range(times):
        values=.5*values+.5*(np.stack([np.bincount(e[:,0],values[e[:,1],k],n) for k in range(values.shape[1])],1)/deg[:,None] if values.ndim==2 else np.bincount(e[:,0],values[e[:,1]],n)/deg)
    return values
def dirs(count):
    i=np.arange(count)+.5; y=1-2*i/count; a=np.pi*(1+5**.5)*i; r=np.sqrt(1-y*y); return np.stack([r*np.cos(a),y,r*np.sin(a)],1)
def shade(v,n,cloud,count=420,cell=.0011,bias=.0022,reach=.09):
    """Частка неба, яку бачить точка: з кожного боку будуємо карту глибин. Далекі перешкоди затіняють слабше."""
    total=np.zeros(len(v)); weight=np.zeros(len(v))
    for d in dirs(count):
        up=np.array([0,1,0]) if abs(d[1])<.9 else np.array([1,0,0]); a=np.cross(up,d); a/=np.linalg.norm(a); b=np.cross(d,a)
        w=np.clip(n@d,0,None); lo=np.array([(cloud@a).min(),(cloud@b).min()]); 
        g=((np.stack([cloud@a,cloud@b],1)-lo)/cell).astype(int); size=g.max(0)+2; depth=np.full(size[0]*size[1],-9.); np.maximum.at(depth,g[:,0]*size[1]+g[:,1],cloud@d)
        at=((np.stack([v@a,v@b],1)-lo)/cell).astype(int); over=depth[np.clip(at[:,0],0,size[0]-1)*size[1]+np.clip(at[:,1],0,size[1]-1)]-(v@d)
        hidden=(over>bias)*np.exp(-np.maximum(over,0)/reach); total+=w*(1-hidden); weight+=w
    return total/np.maximum(weight,1e-9)
def measure(v, q, eyes, ear):
    """Усе, що paint_head.py знає про форму голови."""
    t=tris(q); n=normals(v,t); e=edges(q)
    r=np.load(LAB/"raster-1024.npz"); ok=r["who"]>=0; s=r["share"][ok]; ring=t[r["who"][ok]]; cloud=v[ring[:,0]]*(1-s.sum(1))[:,None]+v[ring[:,1]]*s[:,:1]+v[ring[:,2]]*s[:,1:]
    balls=np.concatenate([np.array(x["center"])+dirs(6000)*x["radius"] for x in eyes])
    ao=blur(shade(v,n,np.concatenate([cloud,balls])),e,2)
    d=v[e[:,1]]-v[e[:,0]]; bend=((n[e[:,1]]-n[e[:,0]])*d).sum(1)/np.maximum((d*d).sum(1),1e-12); curv=np.bincount(e[:,0],bend,len(v))/np.bincount(e[:,0],minlength=len(v))
    return dict(v=v,n=n,ao=ao,curv=blur(np.clip(curv,-300,300),e,14),ear=ear,broad=blur(n,e,24))
if __name__=="__main__":
    v0,q,uv=load("head2"); v=sculpt(v0); made=measure(v,q,find_eyes(),find_ears(v))
    np.savez(LAB/"head.npz",**made); print("ao",np.percentile(made["ao"],[1,10,50,90]),"curv",np.percentile(made["curv"],[1,10,50,90,99]))
    write(v,q,find_eyes())
