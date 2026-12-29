"""Те саме, що take_beast.py, але для моделей із кількох частин і голів, повернутих убік.

python -I take_head.py <model.glb> <вихід.npz> <частини через кому> <поворот у градусах> x0 x1 y0 y1 z0 z1   (межі після повороту)
Дзеркальну площину голови скрипт знаходить сам і ставить її в x = 0.
"""
import io
import sys

import numpy as np
import trimesh
from PIL import Image
from scipy.optimize import minimize
from scipy.spatial import cKDTree


def read_parts(path, picked):
    parts = trimesh.load(path, process=False).dump()
    v, f, uv, start = [], [], [], 0
    for part in (parts[int(at)] for at in picked.split(",")):
        v.append(np.asarray(part.vertices)); f.append(np.asarray(part.faces) + start); uv.append(np.asarray(part.visual.uv) * [1, -1] + [0, 1]); start += len(v[-1])
    material = part.visual.material
    image = getattr(material, "baseColorTexture", None) or getattr(material, "image", None)
    return np.concatenate(v), np.concatenate(f), np.concatenate(uv), image.convert("RGB")


def turn(v, yaw, roll=0.0):
    c, s = np.cos(yaw), np.sin(yaw)
    v = v @ np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
    c, s = np.cos(roll), np.sin(roll)
    return v @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])


def straighten(v, f):
    """Доворот і зсув, за яких голова найближча до свого відбитка."""
    spots, _ = trimesh.sample.sample_surface(trimesh.Trimesh(v, f, process=False), 6000, seed=3)
    middle = spots.mean(0); size = np.ptp(spots, axis=0).max()

    def measure(way):
        p = turn(spots - middle, way[0], way[1]) - [way[2] * size, 0, 0]
        return np.minimum(cKDTree(p).query(p * [-1, 1, 1])[0], size * 0.08).mean()

    best = min((minimize(measure, [yaw, 0, 0], method="Nelder-Mead", options={"initial_simplex": np.array([[yaw, 0, 0], [yaw + 0.1, 0, 0], [yaw, 0.08, 0], [yaw, 0, 0.05]])}) for yaw in (-0.4, -0.15, 0, 0.15, 0.4)), key=lambda found: found.fun)
    print("доворот", np.degrees(best.x[:2]).round(1), "зсув", (best.x[2] * size).round(4), "похибка", best.fun / size)
    return turn(v - middle, best.x[0], best.x[1]) - [best.x[2] * size, 0, 0] + [0, *middle[1:]]


if __name__ == "__main__":
    model, out, picked, yaw, *box = sys.argv[1:]
    v, f, uv, image = read_parts(model, picked)
    v = turn(v, np.radians(float(yaw)))
    low, high = np.array(box, float).reshape(3, 2).T
    ids, faces = np.unique(f[((v[f] > low) & (v[f] < high)).all((1, 2))], return_inverse=True)
    faces = faces.reshape(-1, 3)
    v = straighten(v[ids], faces)
    packed = io.BytesIO()
    image.resize((1024, 1024), Image.LANCZOS).save(packed, "WEBP", quality=82)
    np.savez_compressed(out, v=v.astype(np.float32), f=faces.astype(np.uint16), uv=uv[ids].astype(np.float32), image=np.frombuffer(packed.getvalue(), np.uint8))
    print(out, len(ids), "вершин", len(faces), "трикутників", v.min(0).round(3), v.max(0).round(3))
