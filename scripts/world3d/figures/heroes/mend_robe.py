"""python mend_robe.py <public/world3d/figures/wear> — спина й боки мантії чарівника на найдальшому рівні.

Після спрощення грані сукні під мантією вилазять крізь неї; закриті грані прибираємо, решту топимо під мантію.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, read_pack, write_pack

ROBE, GOWN = 0, 1
FLANK, TORSO, WAIST, REACH, BEHIND = 0.06, 0.24, 0.95, 0.06, -0.025
CLEAR, DEEPEST, ROUNDS = 0.006, 0.02, 6
SPREAD = np.array([(a, b, 6 - a - b) for a in range(7) for b in range(7 - a)]) / 6


def measure_clearance(spots, normal, robe):
    """Відстань від кожної точки грані назовні до мантії; мінус — точка вже вилізла, nan — мантії там нема."""
    first, second = robe[:, 1] - robe[:, 0], robe[:, 2] - robe[:, 0]
    side = np.cross(normal, second)
    scale = (first * side).sum(1)
    scale = np.where(np.abs(scale) < 1e-12, np.nan, scale)
    clearance = np.full(len(spots), np.nan)
    for at, spot in enumerate(spots):
        away = spot - robe[:, 0]
        u, turned = (away * side).sum(1) / scale, np.cross(away, first)
        v, far = turned @ normal / scale, (second * turned).sum(1) / scale
        met = far[(u >= 0) & (v >= 0) & (u + v <= 1) & (far > BEHIND) & (far < REACH)]
        if len(met):
            clearance[at] = met.min()
    return clearance


def find_flank_gown(corners, kind):
    """Грані сукні на спині й боках, повернуті назовні, та їхні нормалі."""
    normals = np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0])
    normals /= np.linalg.norm(normals, axis=1)[:, None] + 1e-12
    middle = corners.mean(1)
    outward = (normals[:, [0, 2]] * middle[:, [0, 2]]).sum(1) > 0
    near = (np.abs(corners[:, :, 0]).max(1) < TORSO) & (middle[:, 1] > WAIST) & (middle[:, 2] < FLANK)
    return np.flatnonzero((kind == GOWN) & outward & near), normals


def find_hidden(corners, flank, normals, robe):
    hidden = np.zeros(len(corners), bool)
    for face in flank:
        hidden[face] = not np.isnan(measure_clearance(SPREAD @ corners[face], normals[face], robe)).any()
    return hidden


def sink_gown(spots, faces, kinds, inward):
    """Топить вершини граней, що лишилися, доки сукня не ляже під мантію."""
    _, same = np.unique(np.round(spots, 6), axis=0, return_inverse=True)
    same = same.reshape(-1)
    shared = np.stack([np.bincount(same, inward[:, axis]) for axis in range(3)], 1)[same]
    shared /= np.linalg.norm(shared, axis=1)[:, None] + 1e-12
    depth, kind = np.zeros(same.max() + 1), kinds[faces[:, 0]]
    robe = spots[faces[kind == ROBE]]
    for _ in range(ROUNDS):
        corners = (spots + shared * depth[same][:, None])[faces]
        flank, normals = find_flank_gown(corners, kind)
        for face in flank:
            clearance = measure_clearance(SPREAD @ corners[face], normals[face], robe)
            lack = np.nan_to_num(CLEAR - clearance, nan=0).clip(0)
            np.maximum.at(depth, same[faces[face]], depth[same[faces[face]]] + (lack[:, None] * (SPREAD > 0.2)).max(0))
        depth = depth.clip(0, DEEPEST)
    return spots + shared * depth[same][:, None], depth


def mend(pack):
    facts, read = pack
    spots, faces = read("rests").reshape(-1, 3) * facts["offsetStep"], read("index").reshape(-1, 3).astype(int)
    kinds = read("kinds").reshape(-1)
    corners, kind = spots[faces], kinds[faces[:, 0]]
    flank, normals = find_flank_gown(corners, kind)
    hidden = find_hidden(corners, flank, normals, corners[kind == ROBE])
    sunk, depth = sink_gown(spots, faces[~hidden], kinds, -read("normals").reshape(-1, 3) / 127.0)
    print(f"прибрано закритих граней сукні {hidden.sum()}, утоплено вершин {(depth > 0).sum()} до {depth.max() * 1000:.0f} мм")
    widths = {"rests": 3, "uvs": 2, "hides": 1}
    arrays = {name: Steps(read(name), widths[name]) if name in widths else read(name) for name in facts["arrays"]}
    arrays["rests"] = Steps(np.round(sunk / facts["offsetStep"]).astype(read("rests").dtype).reshape(-1), 3)
    arrays["index"] = faces[~hidden].reshape(-1).astype(read("index").dtype)
    return {name: value for name, value in facts.items() if name != "arrays"}, arrays


if __name__ == "__main__":
    path = Path(sys.argv[1]) / "wizard-robe-3.bin"
    print(path.stem, write_pack(path, *mend(read_pack(path)))["bytes"], "байтів")
