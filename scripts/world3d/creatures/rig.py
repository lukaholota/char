"""Кістки й вага вершин."""
import numpy as np
from scipy.sparse import coo_matrix, diags


def mirror_bones(bones):
    """Рядок: імʼя, предок, точка обертання. Кістка `.L` дає пару `.R`; предок завжди стоїть раніше."""
    rows = []
    for name, parent, spot in bones:
        rows.append((name, parent, np.asarray(spot, float)))
        if name.endswith(".L"):
            twin = parent[:-1] + "R" if parent and parent.endswith(".L") else parent
            rows.append((name[:-1] + "R", twin, np.asarray(spot, float) * [-1, 1, 1]))
    return rows


def keep_kin(shares, rig, most=2):
    """Рука висить біля стегна, але не йде за ним: вершина слухає лише кістки за кілька суглобів від своєї головної."""
    names = [name for name, _, _ in rig]
    steps = np.full((len(names), len(names)), 99)
    np.fill_diagonal(steps, 0)
    for at, (_, parent, _) in enumerate(rig):
        if parent:
            up = names.index(parent)
            steps[at, :at] = steps[:at, at] = steps[up, :at] + 1
    kept = shares * (steps[shares.argmax(1)] <= most)
    return kept / kept.sum(1, keepdims=True)


def smooth_over(faces, count, values, rounds, keep=0.5):
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    edges = np.concatenate([edges, edges[:, ::-1]])
    near = coo_matrix((np.ones(len(edges)), edges.T), (count, count)).tocsr()
    near = diags(1 / np.maximum(np.asarray(near.sum(1)).ravel(), 1)) @ near
    for _ in range(rounds):
        values = values * keep + (near @ values) * (1 - keep)
    return values


def keep_strongest(shares, most=4):
    order = np.argsort(-shares, axis=1)[:, :most]
    picked = np.take_along_axis(shares, order, 1)
    picked[picked < 0.02] = 0
    whole = np.round(picked / picked.sum(1, keepdims=True) * 255).astype(int)
    whole[:, 0] += 255 - whole.sum(1)
    return np.where(whole > 0, order, 0).astype(np.uint8), whole.astype(np.uint8)
