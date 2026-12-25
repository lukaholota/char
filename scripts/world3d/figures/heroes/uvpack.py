from lab_write import *
v,q,uv=load("head2"); key=np.concatenate([q.reshape(-1,1),np.round(uv.reshape(-1,2)*65535).astype(int)],1); u,first,back=np.unique(key,axis=0,return_index=True,return_inverse=True); back=back.reshape(-1,4)
u[:,0].astype(np.uint32).tofile(LAB/"lab-corners.bin"); (u[:,1:]/65535).astype(np.float32).tofile(LAB/"lab-uvs.bin"); tris(back).astype(np.uint32).tofile(LAB/"lab-cindex.bin"); print(len(v),len(u))
