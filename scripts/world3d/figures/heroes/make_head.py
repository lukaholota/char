"""Складає голову героя з ICT-FaceKit (MIT): обличчя з потилицею, шия продовжена по тілу, розгортка в один аркуш.

    python make_head.py <тека FaceXModel>   → head2.npz, head-eyes.json, head-faces.npz

`head-base.npz` — середня голова ICT, симетрична й уже підігнана до черепа, шиї та комірів героя: вершини клітки,
поворот із масштабом для зсувів і очні яблука.
"""
import sys

from lab_write import *
from scipy.sparse import coo_matrix, vstack

RINGS = 6


def read_spots(path):
    with open(path) as file:
        return np.array([line.split()[1:4] for line in file if line.startswith("v ")], np.float32)


def read_kit(folder):
    neutral = folder / "generic_neutral_mesh.obj"
    middle, uv, names, mat, corners = read_spots(neutral), [], [], [], []
    for line in open(neutral):
        kind, *words = line.split() or [""]
        if kind == "vt":
            uv.append([float(word) for word in words[:2]])
        elif kind == "usemtl":
            names += [words[0]] * (words[0] not in names)
            current = names.index(words[0])
        elif kind == "f":
            pairs = [[int(number) - 1 for number in word.split("/")[:2]] for word in words]
            corners.append(pairs + [[-1, -1]] * (4 - len(pairs)))
            mat.append(current)
    corners = np.array(corners)
    people = sorted(folder.glob("identity*.obj"))
    moods = sorted(path for path in folder.glob("*.obj") if path not in people and path != neutral)
    return dict(uv=np.array(uv, np.float32), f=corners[:, :, 0], fuv=corners[:, :, 1], mat=np.array(mat), matnames=names,
                ident=np.stack([read_spots(path) - middle for path in people]), expr=np.stack([read_spots(path) - middle for path in moods]), exprnames=[path.stem for path in moods])


def pick_skin(kit):
    names = kit["matnames"]
    wanted = np.isin(kit["mat"], [names.index("M_Face"), names.index("M_BackHead")])
    used, quads = np.unique(kit["f"][wanted], return_inverse=True)
    return used, quads.reshape(-1, 4), kit["uv"][kit["fuv"][wanted]], kit["mat"][wanted] == names.index("M_BackHead")


def list_rim(q):
    """Край сітки за порядком обходу її граней."""
    sides = np.concatenate([q[:, [a, (a + 1) % 4]] for a in range(4)])
    known = {(a, b) for a, b in sides.tolist()}
    after = {a: b for a, b in known if (b, a) not in known}
    rim = [min(after)]
    while after[rim[-1]] != rim[0]:
        rim.append(after[rim[-1]])
    return np.array(rim)


def grow_rings(q, count):
    """Смуга шиї: кільця чотирикутників від краю обличчя вниз."""
    ring = list_rim(q)
    size, strip = len(ring), []
    for step in range(RINGS):
        below = count + step * size + np.arange(size)
        strip.append(np.stack([np.roll(ring, -1), ring, below, np.roll(below, -1)], 1))
        ring = below
    return np.concatenate(strip)


def pack_sheet(uvs, isBack, rows):
    """Обличчя — ліворуч, потилиця — праворуч, смуга шиї — внизу."""
    out = uvs.copy()
    face = ~isBack
    out[face] = uvs[face] * [0.665, 0.935] + [0.002, 0.063]
    out[isBack] = (uvs[isBack] - [1, 0]) * [0.325, 0.935] + [0.672, 0.063]
    count = len(rows) // RINGS
    along, down = np.meshgrid(np.arange(count), np.arange(RINGS))
    left, right = along / count * 0.99 + 0.005, (along + 1) / count * 0.99 + 0.005
    top, low = 0.055 - down / RINGS * 0.05, 0.055 - (down + 1) / RINGS * 0.05
    return np.concatenate([out, np.stack([np.stack([right, top], -1), np.stack([left, top], -1), np.stack([left, low], -1), np.stack([right, low], -1)], 2).reshape(-1, 4, 2)])


def subdivide(q, uv, count):
    """Кетмелл — Кларк як матриця: ту саму вагу дістають і форма, і вирази обличчя."""
    sides = np.sort(np.stack([q, np.roll(q, -1, 1)], -1).reshape(-1, 2), 1)
    edges, of, times = np.unique(sides, axis=0, return_inverse=True, return_counts=True)
    of = of.reshape(-1, 4)
    faces, owner = len(q), np.repeat(np.arange(len(q)), 4)
    F = coo_matrix((np.full(faces * 4, 0.25), (owner, q.ravel())), shape=(faces, count)).tocsr()
    pick = lambda rows, columns, values, shape: coo_matrix((values, (rows, columns)), shape=shape).tocsr()
    ends = pick(np.repeat(np.arange(len(edges)), 2), edges.ravel(), np.full(len(edges) * 2, 0.5), (len(edges), count))
    beside = pick(of.ravel(), owner, 1 / times[of.ravel()], (len(edges), faces)) @ F
    open_ = (times == 1).astype(float)
    E = ends.multiply((0.5 + 0.5 * open_)[:, None]) + beside.multiply((0.5 - 0.5 * open_)[:, None])
    valence = np.bincount(edges.ravel(), minlength=count).astype(float)
    link = pick(edges.ravel(), np.repeat(np.arange(len(edges)), 2), np.ones(len(edges) * 2), (count, len(edges)))
    around = pick(q.ravel(), owner, np.ones(faces * 4), (count, faces))
    around = around.multiply(1 / np.asarray(around.sum(1))) @ F
    middle = (link.multiply(1 / valence[:, None])) @ ends
    own = pick(np.arange(count), np.arange(count), np.ones(count), (count, count))
    V = around.multiply((1 / valence)[:, None]) + middle.multiply((2 / valence)[:, None]) + own.multiply(((valence - 3) / valence)[:, None])
    rim = np.unique(edges[times == 1])
    isRim = np.zeros(count); isRim[rim] = 1
    outer = pick(edges.ravel(), np.repeat(np.arange(len(edges)), 2), np.repeat(open_, 2) * 0.5, (count, len(edges))) @ ends
    V = V.multiply((1 - isRim)[:, None]) + (outer.multiply(0.5) + own.multiply(0.5)).multiply(isRim[:, None])
    face, edge = count + len(edges) + np.arange(faces), count + of
    quads = np.stack([np.stack([q[:, k], edge[:, k], face, edge[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4)
    center, half = uv.mean(1), (uv + np.roll(uv, -1, 1)) / 2
    uvs = np.stack([np.stack([uv[:, k], half[:, k], center, half[:, k - 1]], 1) for k in range(4)], 1).reshape(-1, 4, 2)
    return vstack([V, E, F]).tocsr(), quads, uvs


def main(kitFolder):
    kit, base = read_kit(Path(kitFolder)), np.load(Path(__file__).with_name("head-base.npz"))
    used, q, uv, isBack = pick_skin(kit)
    strip = grow_rings(q, len(used))
    matrix, quads, uvs = subdivide(np.concatenate([q, strip]), pack_sheet(uv, isBack, strip), len(base["spots"]))
    fine = matrix @ base["spots"].astype(float)
    np.savez(LAB / "head2.npz", v=np.stack([fine[:, 0] + 1.46263, -fine[:, 2], fine[:, 1]], 1), f=quads, uv=uvs)
    (LAB / "head-eyes.json").write_text(json.dumps([{"center": eye[:3].tolist(), "radius": eye[3]} for eye in base["eyes"]]))
    names, turn = kit["matnames"], base["turn"]
    grow = lambda moves: np.stack([matrix[:, : len(used)] @ (move[used] @ turn) for move in moves]).astype(np.float32)
    balls = [np.unique(kit["f"][kit["mat"] == names.index(f"M_Sclera{side}")]) for side in ("Left", "Right")]
    np.savez(LAB / "head-faces.npz", expr=grow(kit["expr"]), names=kit["exprnames"], ident=grow(kit["ident"]),
             eyeIdent=np.stack([(kit["ident"][:, ball[ball >= 0]] @ turn).mean(1) for ball in balls]))


if __name__ == "__main__":
    main(sys.argv[1])
