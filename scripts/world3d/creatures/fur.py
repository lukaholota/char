"""Пасма: вигнуті картки, що лягають уздовж напрямку росту шерсті чи пір'я."""
from dataclasses import dataclass

import numpy as np
from scipy.spatial import cKDTree


@dataclass
class Coat:
    """Те, що істота каже про кожну точку шкіри. Довжини — в одиницях моделі."""
    dye: np.ndarray      # світле, темне, тепле, яскравість (0,5 — без змін)
    bare: np.ndarray     # 1 — гола шкіра
    comb: np.ndarray     # куди лягає волос
    long: np.ndarray
    wide: np.ndarray
    lift: np.ndarray     # 0 лежить, 1 сторчма
    strand: np.ndarray   # стовпець атласу


def unit(rows):
    return rows / np.maximum(np.linalg.norm(rows, axis=1, keepdims=True), 1e-9)


def flatten_to(rows, normals):
    return unit(rows - normals * (rows * normals).sum(1, keepdims=True))


def scatter_roots(mesh, wanted, density, seed):
    """Рівномірний розсип: кожен корінь тримає відстань до сусідів, менша там, де шерсть коротка."""
    rng = np.random.default_rng(seed)
    corners = mesh.triangles
    weight = mesh.area_faces * density
    low, high, best = 0.0, 1.0, None
    faces = rng.choice(len(corners), wanted * 9, p=weight / weight.sum())
    a, b = np.sqrt(rng.random(len(faces))), rng.random(len(faces))
    share = np.stack([1 - a, a * (1 - b), a * b], 1)
    spots = (corners[faces] * share[:, :, None]).sum(1)
    gaps = 1 / np.sqrt(np.maximum(density[faces], 1e-6))
    tree = cKDTree(spots)
    scale = np.sqrt(weight.sum() / wanted)
    for _ in range(9):
        middle = (low + high) / 2 * 1.6
        picked = pick_apart(tree, spots, gaps * scale * middle)
        if len(picked) >= wanted:
            low, best = (low + high) / 2, picked
        else:
            high = (low + high) / 2
    best = best if best is not None else picked
    return spots[best[:wanted]], faces[best[:wanted]], share[best[:wanted]]


def pick_apart(tree, spots, gaps):
    is_free = np.ones(len(spots), bool)
    picked = []
    near = tree.query_ball_point(spots, gaps)
    for at in range(len(spots)):
        if is_free[at]:
            picked.append(at)
            is_free[near[at]] = False
    return np.array(picked)


def grow_strands(sculpt, roots, normals, coat: Coat, parts: int, seed: int, wider=1.0):
    """Картка росте від кореня, стелиться над поверхнею й не занурюється в тіло."""
    rng = np.random.default_rng(seed)
    count = len(roots)
    comb = flatten_to(coat.comb + rng.normal(0, 0.16, (count, 3)) * np.linalg.norm(coat.comb, axis=1, keepdims=True), normals)
    long = coat.long * rng.uniform(0.8, 1.22, count)
    wide = coat.wide * rng.uniform(0.85, 1.2, count) * wider
    lift = np.clip(coat.lift * rng.uniform(0.6, 1.5, count), 0.02, 1)
    roll = rng.normal(0, 0.24, count)
    spine, skins = [roots - normals * (long * 0.04)[:, None]], [normals]
    way = unit(comb * np.cos(lift * 1.3)[:, None] + normals * np.sin(lift * 1.3)[:, None])
    layer = rng.uniform(0.05, 0.16, count) * long
    for part in range(1, parts + 1):
        t = part / parts
        spot = spine[-1] + way * (long / parts)[:, None]
        away = sculpt.measure(spot)
        slope = sculpt.normals(spot)
        floor = layer * (0.35 + t) + lift * long * 0.45 * np.sin(t * 2.2)
        spot = spot + slope * np.where(away < floor, floor - away, np.maximum(floor - away, -long * 0.22 * t))[:, None]
        way = unit(flatten_to(spot - spine[-1], slope) * 0.8 + unit(spot - spine[-1]) * 0.35)
        spine.append(spot)
        skins.append(unit(slope + normals * 0.4))
    spots, faces, normal_rows, uvs = [], [], [], []
    mirror = rng.random(count) < 0.5
    # Здалеку прозорість між волосинами зникає, тож гострим має бути й сам кінчик картки: щетина — шип, перо лишається широким.
    sharp, taper = np.array([0.8, 0.95, 0.8, 0.0])[coat.strand], np.where(coat.strand == 1, 2, 4)
    for part, (spot, skin) in enumerate(zip(spine, skins)):
        t = part / parts
        ahead = unit(spine[min(part + 1, parts)] - spine[max(part - 1, 0)])
        side = unit(np.cross(ahead, skin))
        side = side * np.cos(roll)[:, None] + skin * np.sin(roll)[:, None]
        for edge in (-0.5, 0.5):
            spots.append(spot + side * (wide * edge * (0.8 + 0.35 * np.sin(t * np.pi) - 0.12 * t) * (1 - sharp * t**taper))[:, None])
            normal_rows.append(unit(skin + side * edge * 0.22))
            uvs.append(np.stack([np.where(mirror, 0.5 - edge, 0.5 + edge), np.full(count, t)], 1))
    rows = len(spots)
    base = np.arange(count)[:, None] * rows
    for part in range(parts):
        a, b, c, d = (base + part * 2 + n for n in range(4))
        faces.append(np.concatenate([a, b, d, a, d, c], 1).reshape(count, 2, 3))
    order = lambda rows_: np.stack(rows_, 1).reshape(count * rows, -1)
    quads = np.concatenate(faces, 1).reshape(-1, 3)
    return order(spots), quads, order(normal_rows), order(uvs), np.repeat(np.arange(count), rows)
