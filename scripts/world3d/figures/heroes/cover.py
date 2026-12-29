"""Що лежить під річчю: у просторі зразкового тіла, комірками. Прикриті шкіра й нижній одяг не малюються, тож не проступають у русі."""
import numpy as np
from scipy.spatial import cKDTree
from trimesh import Trimesh
from trimesh.ray.ray_pyembree import RayMeshIntersector

STEP = 0.008
LOW, COUNTS = np.array([-0.264, 1.20, -0.20]), np.array([66, 54, 54])
NEAR, FAR = -0.015, 0.08
REACH = 0.10
LEAN = np.radians(50)
WAYS = 8
FREE = 0.35
MARGIN = 0.012


def find_normals(body_spots, faces):
    a, b, c = body_spots[faces].transpose(1, 0, 2)
    normals = np.zeros_like(body_spots)
    for corner in range(3):
        np.add.at(normals, faces[:, corner], np.cross(b - a, c - a))
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def list_shell(body_spots, normals):
    """Комірки біля поверхні тіла й напрям назовні в кожній."""
    cells = np.stack(np.meshgrid(*map(np.arange, COUNTS), indexing="ij"), -1).reshape(-1, 3)
    spots = LOW + (cells + 0.5) * STEP
    far, near = cKDTree(body_spots).query(spots, 10)
    pull = np.exp(-(((far - far[:, :1]) / 0.012) ** 2))[..., None]
    out = (normals[near] * pull).sum(1)
    out /= np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)
    height = np.einsum("ij,ij->i", spots - body_spots[near[:, 0]], out)
    held = (height > NEAR) & (height < FAR) & (far[:, 0] < FAR)
    return np.flatnonzero(held), spots[held], out[held]


def meet(cloth, places, ways):
    hits, rays, _ = cloth.intersects_location(places, ways, multiple_hits=False)
    met = np.zeros(len(places), bool)
    met[rays[np.linalg.norm(hits - places[rays], axis=1) < REACH]] = True
    return met


def find_cover(spots, index, sway, body_spots, normals):
    """sway — частка вершини, що теліпається: під вільною тканиною нічого не ховаємо."""
    still = index[sway[index].max(1) < FREE]
    if not len(still):
        return None
    over, around = (RayMeshIntersector(Trimesh(spots, cloth, process=False)) for cloth in (still, index))
    ids, places, out = list_shell(body_spots, normals)
    side = np.cross(out, [0.31, 0.17, 0.93])
    side /= np.linalg.norm(side, axis=1, keepdims=True)
    other = np.cross(out, side)
    hidden = np.ones(len(ids), bool)
    turns = np.arange(WAYS) * 2 * np.pi / WAYS
    aside = lambda left, turn: side[left] * np.cos(turn) + other[left] * np.sin(turn)
    for turn in turns:
        left = np.flatnonzero(hidden)
        hidden[left[~meet(over, places[left] + aside(left, turn) * MARGIN, out[left])]] = False
    for turn in turns:
        left = np.flatnonzero(hidden)
        hidden[left[~meet(around, places[left], out[left] * np.cos(LEAN) + aside(left, turn) * np.sin(LEAN))]] = False
    whole = np.zeros(int(np.prod(COUNTS)), bool)
    whole[ids[hidden]] = True
    return np.packbits(whole, bitorder="little") if whole.any() else None


FACTS = {"low": LOW.round(4).tolist(), "counts": COUNTS.tolist(), "step": STEP}
