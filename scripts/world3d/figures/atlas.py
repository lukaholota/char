"""Перенесення форми тіла на розкладку: для кожного пікселя — де він на тілі й куди дивиться."""
from dataclasses import dataclass

import numpy as np

from makehuman import Mesh


@dataclass
class Window:
    """Частина розкладки (u, v від нижнього лівого кута) і розмір картинки для неї."""
    left: float
    bottom: float
    right: float
    top: float
    width: int
    height: int


@dataclass
class Atlas:
    spots: np.ndarray
    normals: np.ndarray
    values: np.ndarray
    inside: np.ndarray


def find_vertex_normals(spots: np.ndarray, triangles: np.ndarray) -> np.ndarray:
    a, b, c = (spots[triangles[:, at]] for at in range(3))
    faces = np.cross(b - a, c - a)
    normals = np.zeros_like(spots)
    for at in range(3):
        np.add.at(normals, triangles[:, at], faces)
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


def split_triangles(mesh: Mesh, group: str) -> tuple:
    corners = [(face[0], face[at], face[at + 1]) for face, name in zip(mesh.faces, mesh.groups) if name == group for at in range(1, len(face) - 1)]
    return np.array([[corner[0] for corner in ring] for ring in corners]), np.array([[corner[1] for corner in ring] for ring in corners])


def spread_on_atlas(spots: np.ndarray, values: np.ndarray, triangles: np.ndarray, uvs: np.ndarray, uv_index: np.ndarray, window: Window) -> Atlas:
    """values — довільні числа на вершинах (належність до шкіри голови, вага кісток тощо)."""
    normals = find_vertex_normals(spots, triangles)
    packed = np.concatenate([spots, normals, values], axis=1)
    out = np.zeros((window.height, window.width, packed.shape[1]))
    inside = np.zeros((window.height, window.width), bool)
    places = np.stack([(uvs[:, 0] - window.left) / (window.right - window.left) * window.width, (window.top - uvs[:, 1]) / (window.top - window.bottom) * window.height], axis=1)
    for corners, uv_corners in zip(triangles, uv_index):
        ring = places[uv_corners]
        low = np.maximum(np.floor(ring.min(0) - 1.5), 0).astype(int)
        high = np.minimum(np.ceil(ring.max(0) + 1.5), [window.width, window.height]).astype(int)
        if (high <= low).any():
            continue
        x, y = np.meshgrid(np.arange(low[0], high[0]) + 0.5, np.arange(low[1], high[1]) + 0.5)
        (ax, ay), (bx, by), (cx, cy) = ring
        area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(area) < 1e-9:
            continue
        second = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area
        third = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
        shares = np.stack([1 - second - third, second, third], axis=-1)
        edge = 1.2 / max(np.sqrt(abs(area)), 1.2)
        covers = shares.min(-1) >= -edge
        exact = shares.min(-1) >= -1e-6
        part = (slice(low[1], high[1]), slice(low[0], high[0]))
        take = covers & (exact | ~inside[part])
        out[part][take] = (shares @ packed[corners])[take]
        inside[part] |= take
    normal = out[..., 3:6]
    normal /= np.maximum(np.linalg.norm(normal, axis=-1, keepdims=True), 1e-9)
    return Atlas(out[..., :3], normal, out[..., 6:], inside)


def fill_gaps(image: np.ndarray, inside: np.ndarray, rounds: int = 24) -> np.ndarray:
    """Колір трохи витікає за край острівця, щоб на швах не було світлих ниток."""
    image, known = image * inside[..., None], inside.astype(float)
    for _ in range(rounds):
        total, count = np.zeros_like(image), np.zeros_like(known)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            total += np.roll(image, step, axis)
            count += np.roll(known, step, axis)
        empty = (known == 0) & (count > 0)
        image[empty] = total[empty] / count[empty][:, None]
        known[empty] = 1
    average = image[inside].mean(0)
    image[known == 0] = average
    return image


def find_slopes(height: np.ndarray, atlas: Atlas) -> np.ndarray:
    """Нахил поверхні вздовж осей картинки; height у метрах."""
    slopes = []
    for axis in (1, 0):
        rise = (np.roll(height, -1, axis) - np.roll(height, 1, axis)) / 2
        step = np.linalg.norm(np.roll(atlas.spots, -1, axis) - np.roll(atlas.spots, 1, axis), axis=-1) / 2
        is_safe = atlas.inside & np.roll(atlas.inside, 1, axis) & np.roll(atlas.inside, -1, axis) & (step > 1e-5) & (step < 0.006)
        slopes.append(np.where(is_safe, rise / np.maximum(step, 1e-5), 0))
    return np.stack([slopes[0], -slopes[1]], axis=-1)
