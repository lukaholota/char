"""Сітка тіла: деталізація за відстанню й затінення складок."""
import fast_simplification
import numpy as np
import trimesh
from scipy.spatial import cKDTree


class Focus:
    """Навколо голови й лап простір розтягується, спрощення лишає там більше трикутників."""

    def __init__(self, center, radius, gain):
        self.center, self.radius, self.gain = np.asarray(center, float), radius, gain
        self.near = np.linspace(0, 12, 4000)
        speed = 1 + (gain - 1) * 0.5 * (1 - np.tanh((self.near / radius - 1.25) * 3))
        self.far = np.concatenate([[0], np.cumsum((speed[1:] + speed[:-1]) / 2 * np.diff(self.near))])

    def spread(self, points):
        return self._move(points, self.near, self.far)

    def gather(self, points):
        return self._move(points, self.far, self.near)

    def _move(self, points, here, there):
        way = points - self.center
        long = np.maximum(np.linalg.norm(way, axis=1), 1e-9)
        return self.center + way * (np.interp(long, here, there) / long)[:, None]


def thin_out(spots, faces, target, focuses):
    if len(faces) <= target:
        return spots, faces
    for focus in focuses:
        spots = focus.spread(spots)
    spots, faces = fast_simplification.simplify(spots.astype(np.float32), faces.astype(np.int32), target_count=target, agg=4)
    spots = spots.astype(float)
    for focus in reversed(focuses):
        spots = focus.gather(spots)
    return spots, faces


def find_shade(mesh: trimesh.Trimesh, points, normals, reach=0.4, rays=96):
    """Частка відкритого неба навколо точки, 0…1."""
    from trimesh.ray.ray_pyembree import RayMeshIntersector
    caster = RayMeshIntersector(mesh)
    at = np.arange(rays) + 0.5
    up = np.sqrt(1 - at / rays)
    turn = at * np.pi * (1 + 5**0.5)
    ways = np.stack([np.cos(turn) * np.sqrt(1 - up**2), np.sin(turn) * np.sqrt(1 - up**2), up], 1)
    side = np.cross(normals, np.where(np.abs(normals[:, 1:2]) < 0.9, [[0, 1, 0]], [[1, 0, 0]]))
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    other = np.cross(normals, side)
    open_sky = np.zeros(len(points))
    for way in ways:
        look = side * way[0] + other * way[1] + normals * way[2]
        far = caster.intersects_first(points + normals * 0.003, look)
        is_hit = far >= 0
        away = np.full(len(points), np.inf)
        if is_hit.any():
            away[is_hit] = np.linalg.norm(mesh.triangles_center[far[is_hit]] - points[is_hit], axis=1)
        open_sky += np.minimum(away / reach, 1)
    return open_sky / rays


def drop_unused(spots, faces, *rows):
    used = np.unique(faces)
    numbers = np.zeros(len(spots), int)
    numbers[used] = np.arange(len(used))
    return spots[used], numbers[faces], *[row[used] for row in rows]


def borrow(source_points, values, points, near=4):
    away, at = cKDTree(source_points).query(points, near)
    pull = 1 / np.maximum(away, 1e-6)
    pull /= pull.sum(1, keepdims=True)
    return (values[at] * pull.reshape(*pull.shape, *[1] * (values.ndim - 1))).sum(1)
