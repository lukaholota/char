"""Рівень голови звіра для телефону: пасма й роги складено тут, шкіру добирає own_level.ts.

Ланцюжок L0 → L1 → L2 з'їдав короткі пасма чуба, а роги лишав із 37 точок; телефон показує цей рівень зблизька.
"""
import numpy as np
from scipy.spatial import cKDTree

HELD, BUILT = 1, 2


def spread_picks(spots, count, dense=None):
    """Рівномірна вибірка; dense — у скільки разів густіше брати поблизу точки."""
    dense, far, picks = np.ones(len(spots)) if dense is None else dense, np.full(len(spots), np.inf), [0]
    for _ in range(min(count, len(spots)) - 1):
        far = np.minimum(far, np.linalg.norm(spots - spots[picks[-1]], axis=1) * dense)
        picks.append(int(far.argmax()))
    return np.array(picks)


def face_out(triangles, spots, normals):
    a, b, c = (spots[triangles[:, k]] for k in range(3))
    turned = (np.cross(b - a, c - a) * normals[triangles].sum(1)).sum(1) < 0
    return np.where(turned[:, None], triangles[:, ::-1], triangles)


def build_tufts(ids, rows, count, spots, normals, skin, dense):
    """Пасмо — ромб із чотирьох точок: корінь, найширше місце, останній рядок над шкірою. Далі пасмо пірнає під неї, і пряма до справжнього кінчика ховала б його все."""
    grid = ids.reshape(-1, rows, 3)
    middle = grid[:, :, 1]
    near = skin[cKDTree(spots[skin]).query(spots[middle])[1]]
    risen = ((spots[middle] - spots[near]) * normals[near]).sum(2) > 0
    last = np.where(risen.any(1), rows - 1 - risen[:, ::-1].argmax(1), 0)
    grid, last = grid[last > 1], last[last > 1]
    picks = spread_picks(spots[grid[:, rows // 2, 1]], count, dense(spots[grid[:, rows // 2, 1]]))
    grid, last = grid[picks], last[picks]
    each, wide = np.arange(len(grid)), (last + 1) // 2
    root, left, right, tip = grid[:, 0, 1], grid[each, wide, 0], grid[each, wide, 2], grid[each, last, 1]
    return np.concatenate([np.stack([root, right, left], 1), np.stack([left, right, tip], 1)])


def build_horn(ids, sides, picks, spots):
    """Кільця рогу одне за одним; після вершин сітки йдуть двійники шва з власною розгорткою."""
    rings = len(ids) // sides if len(ids) % sides == 0 else (len(ids) - 1) // (sides + 1)
    grid, seam = ids[: rings * sides].reshape(rings, sides), ids[rings * sides :]
    twins = [seam[np.linalg.norm(spots[seam] - spots[first], axis=1).argmin()] if len(seam) else first for first in grid[:, 0]]
    grid = np.column_stack([grid[:, np.linspace(0, sides, picks, endpoint=False).astype(int)], twins])[np.linspace(0, rings - 1, 12).round().astype(int)]
    a, b, c, d = grid[:-1, :-1].ravel(), grid[:-1, 1:].ravel(), grid[1:, :-1].ravel(), grid[1:, 1:].ravel()
    return np.concatenate([np.stack([a, b, c], 1), np.stack([b, d, c], 1)])


def compose_level(spots, normals, parts, held, tufts, horns, fixed, crown):
    """tufts — (номер речі, рядків, скільки пасом); held — біти точок обличчя; fixed — скільки з них тримати; crown — у скільки разів густіші пасма спереду над чолом."""
    dense = lambda p: np.where((p[:, 1] > 0.765) & (p[:, 2] > 0), crown, 1)
    marks = np.where(parts > 0, BUILT, 0).astype("u1")
    skin = np.flatnonzero(parts == 0)
    axis = skin[(np.abs(spots[skin, 0]) < 3e-4) & (spots[skin, 1] > 0.6) & (spots[skin, 2] > -0.02)]
    face = skin[(held[skin] & 4) > 0]
    marks[axis[spread_picks(spots[axis], 40)]] = HELD
    marks[face[spread_picks(spots[face], fixed)]] = HELD
    built = [build_tufts(np.flatnonzero(parts == part), rows, count, spots, normals, skin, dense) for part, rows, count in tufts]
    built += [build_horn(np.flatnonzero(parts == part), 28, 10, spots) for part in horns]
    return marks, face_out(np.concatenate(built), spots, normals)


if __name__ == "__main__":
    side = np.linspace(-0.1, 0.1, 41)
    x, z = (axis.ravel() for axis in np.meshgrid(side, side))
    skin, up = np.stack([x, 0 * x, z], 1), np.tile([0.0, 1, 0], (len(x), 1))
    along = np.linspace(0, 0.06, 7)
    diving = np.stack([np.stack([along * 0 + shift, 0.003 - along * 0.1, along], 1) for shift in (-0.005, 0, 0.005)], 1).reshape(-1, 3)
    spots, normals = np.concatenate([skin, diving, diving - [0, 0.05, 0]]), np.concatenate([up, np.tile([0.0, 1, 0], (42, 1))])
    ids = np.arange(len(skin), len(spots))
    faces = face_out(build_tufts(ids, 7, 9, spots, normals, np.arange(len(skin)), lambda p: np.ones(len(p))), spots, normals)
    assert len(faces) == 2 and spots[faces, 1].min() >= 0, "пасмо під шкірою не береться, а видиме кінчається над нею"
    assert (np.cross(spots[faces[:, 1]] - spots[faces[:, 0]], spots[faces[:, 2]] - spots[faces[:, 0]])[:, 1] > 0).all(), "гра малює пасмо лише з лиця"
