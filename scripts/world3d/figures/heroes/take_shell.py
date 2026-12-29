"""Знімає панцир черепахи променями згори: висоту й світлі шви між щитками → tortle-shell.npz."""
import sys,numpy as np,trimesh
from scipy import ndimage
from scipy.interpolate import griddata
sys.path.insert(0,sys.argv[1]); import take_beast as t
v,f,uv,im=t.read_model(sys.argv[2]); im=np.asarray(im.convert("L"),float)/255
p,i=trimesh.sample.sample_surface(trimesh.Trimesh(v,f,process=False),4000000,seed=1); w=trimesh.triangles.points_to_barycentric(v[f[i]],p); q=(uv[f[i]]*w[...,None]).sum(1)%1
tone=im[(q[:,1]*(len(im)-1)).astype(int),(q[:,0]*(len(im)-1)).astype(int)]
N=.005; W,L=211,321; a=np.rint((p[:,0]+.525)/N).astype(int); b=np.rint((p[:,2]+1.03)/N).astype(int); ok=(a>=0)&(a<W)&(b>=0)&(b<L); p,tone,a,b=p[ok],tone[ok],a[ok],b[ok]
top=np.full((L,W),-9.); np.maximum.at(top,(b,a),p[:,1]); high=ndimage.maximum_filter(top,3); near=p[:,1]>high[b,a]-.03
s=np.zeros((L,W)); n=np.zeros((L,W)); np.add.at(s,(b[near],a[near]),tone[near]); np.add.at(n,(b[near],a[near]),1)
tone=ndimage.gaussian_filter(s,.7)/np.maximum(ndimage.gaussian_filter(n,.7),1e-6)
np.savez_compressed(sys.argv[3],high=ndimage.median_filter(high,3).astype(np.float32),tone=tone.astype(np.float32)); print(tone.max(),np.isnan(tone).sum())
