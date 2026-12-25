"""Кисть героя: форма й рельєф зі скульптури Human Base Meshes (CC0), покладені на кістки й точки hm08.

Обидві кисті ділять одне вікно розгортки: права — дзеркало лівої.
Джерела лежать у пакеті hand: hand-raw.npz — кисть із GEO-body_male_realistic, fit.npz — її точки на hm08, marks.npz — суглоби й нігті."""
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.transform import Rotation

import morphs
from atlas import Window, find_slopes, find_vertex_normals, spread_on_atlas
from makehuman import BODY_VERTICES, Mesh, read_obj
from noise import find_clouds, find_noise

HAND_WINDOW = Window(0.5675, 0.003, 0.7675, 0.203, 2048, 2048)
AUTHOR_HEIGHT = 1.8


def put_on_hands(base: Mesh, data: Path, packs: Path) -> Mesh:
    """Права половина розгортки стає вікном кистей, тіло займає ліву."""
    fit = np.load(packs / "hand/fit.npz")
    moves = np.zeros_like(base.spots)
    moves[fit["u"]] = find_rest_moves(fit) / find_author_scale(base, data)
    left = np.flatnonzero(np.abs(moves).max(1) > 1e-6)
    far, right = cKDTree(base.spots[:BODY_VERTICES]).query(base.spots[left] * [-1, 1, 1])
    assert far.max() < 1e-4, far.max()
    moves[right] = moves[left] * [-1, 1, 1]
    uvs = base.uvs * [0.5, 1]
    islands = find_hand_islands(base, fit["u"])
    for mirrored, island in enumerate(islands):
        u, v = base.uvs[island].T
        u = find_mirror(base, islands) - u if mirrored else u
        uvs[island] = np.stack([0.5 + 0.5 * (u - HAND_WINDOW.left) / (HAND_WINDOW.right - HAND_WINDOW.left), (v - HAND_WINDOW.bottom) / (HAND_WINDOW.top - HAND_WINDOW.bottom)], 1)
    return Mesh(base.spots + moves, uvs, base.faces, base.groups)


def find_author_scale(base: Mesh, data: Path) -> float:
    body = (base.spots + find_adult(data, len(base.spots)))[:BODY_VERTICES, 1]
    return AUTHOR_HEIGHT / float(np.ptp(body))


def find_adult(data: Path, count: int) -> np.ndarray:
    return sum(morphs.read_macro(data / "targets", f"macrodetails/{name}", count) for name in ("universal-male-young-averagemuscle-averageweight", "caucasian-male-young"))


def find_rest_moves(fit) -> np.ndarray:
    """Скульптура зігнута інакше, ніж наш спокій: розгинаємо пальці назад і лишаємо саму різницю форми."""
    p, w, heads, tails, wrist = (fit[name] for name in ("p", "w", "heads", "tails", "wrist"))
    turns, moves = [], []
    for k in range(15):
        turn = Rotation.from_rotvec(p[7 + 4 * k:10 + 4 * k]).as_matrix()
        way = (tails[k] - heads[k]) / np.linalg.norm(tails[k] - heads[k])
        turn = turn @ (np.eye(3) + (np.exp(p[10 + 4 * k]) - 1) * np.outer(way, way))
        move = heads[k] - turn @ heads[k]
        if k % 3:
            turn, move = turns[-1] @ turn, turns[-1] @ move + moves[-1]
        turns.append(turn)
        moves.append(move)
    still = 1 - w.sum(1)
    blend = np.einsum("nk,kij->nij", w, np.array(turns)) + still[:, None, None] * np.eye(3)
    shift = w @ np.array(moves)
    placed = (fit["X"] - p[3:6]) @ Rotation.from_rotvec(p[:3]).as_matrix() / np.exp(p[6]) + wrist
    rest = np.linalg.solve(blend, (placed - shift)[..., None])[..., 0]
    return (rest - fit["H"]) * fit["hold"][:, None]


def find_hand_islands(base: Mesh, left: np.ndarray) -> list:
    """Острівці розгортки, де лежать пальці: [лівий, правий]."""
    faces = [face for face, group in zip(base.faces, base.groups) if group == "body" and len({corner[1] for corner in face}) > 2]
    root = np.arange(len(base.uvs))

    def find(at: int) -> int:
        while root[at] != at:
            root[at] = root[root[at]]
            at = root[at]
        return at

    for face in faces:
        for corner in face[1:]:
            root[find(corner[1])] = find(face[0][1])
    tip = left[np.argmax(np.abs(base.spots[left, 0]))]
    other = np.argmin(np.linalg.norm(base.spots[:BODY_VERTICES] - base.spots[tip] * [-1, 1, 1], axis=1))
    homes = np.array([find(at) for at in range(len(root))])
    return [np.flatnonzero(homes == find(next(corner[1] for face in faces for corner in face if corner[0] == spot))) for spot in (tip, other)]


def find_mirror(base: Mesh, islands: list) -> float:
    return float(base.uvs[islands[0], 0].max() + base.uvs[islands[1], 0].min())


def spread_hand(packs: Path) -> tuple:
    """Для кожної точки вікна: де вона на розслабленій скульптурній кисті й де на тілі у спокої."""
    data = packs / "mpfb/data"
    base = read_obj(data / "3dobjs/base.obj")
    fit = np.load(packs / "hand/fit.npz")
    island = set(find_hand_islands(base, fit["u"])[0].tolist())
    place = np.full(len(base.spots), -1)
    place[fit["u"]] = np.arange(len(fit["u"]))
    faces = [face for face, group in zip(base.faces, base.groups) if group == "body" and all(corner[1] in island for corner in face)]
    corners = [ring for face in faces for ring in ((face[0], face[at], face[at + 1]) for at in range(1, len(face) - 1))]
    spots, index = np.array([[c[0] for c in ring] for ring in corners]), np.array([[c[1] for c in ring] for ring in corners])
    known = (place[spots] >= 0).all(1)
    print("за межею підгонки", int((~known).sum()), "із", len(known))
    spots, index = place[spots[known]], index[known]
    rest = (base.spots + find_adult(data, len(base.spots)))[fit["u"]]
    whole = find_vertex_normals(fit["X"], fit["t"])
    values = np.concatenate([rest, fit["hold"][:, None], whole], 1)
    return spread_on_atlas(fit["X"], values, spots, base.uvs, index, HAND_WINDOW), fit


def bake_hand(packs: Path) -> dict:
    """Рельєф і ознаки скульптури в точках вікна. Нахил записано в тому самому базисі, який рахує findFrame."""
    import trimesh

    atlas, fit = spread_hand(packs)
    raw, marks = np.load(packs / "hand/hand-raw.npz"), np.load(packs / "hand/marks.npz")
    sculpt, quads = raw["v"].astype(float), raw["f"]
    mesh = trimesh.Trimesh(sculpt, np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]), process=False)
    inside = atlas.inside
    spots, hold = atlas.spots[inside], atlas.values[..., 3][inside]
    normals = atlas.values[..., 4:7][inside]
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    best, face, at = np.full(len(spots), 9.0), np.full(len(spots), -1), spots.copy()
    for side in (1, -1):
        start = spots - normals * side * 0.0002
        hit = mesh.ray.intersects_first(start, normals * side)
        ok = hit >= 0
        flat = mesh.face_normals[hit[ok]]
        way = normals[ok] * side
        far = ((mesh.triangles[hit[ok]][:, 0] - start[ok]) * flat).sum(1) / np.where(np.abs((way * flat).sum(1)) < 1e-6, 1e-6, (way * flat).sum(1))
        good = ((flat * normals[ok]).sum(1) > 0.15) & (far < 0.006) & (far < best[ok])
        ids = np.flatnonzero(ok)[good]
        best[ids], face[ids], at[ids] = far[good], hit[ids], start[ids] + way[good] * far[good, None]
    lost = face < 0
    print("промінь не влучив", round(float(lost.mean()), 4))
    corners = mesh.faces[np.where(lost, 0, face)]
    shares = trimesh.triangles.points_to_barycentric(sculpt[corners], at).clip(0, 1)
    shares /= shares.sum(1, keepdims=True)
    near = cKDTree(sculpt).query(spots[lost], workers=2)[1]

    def read(values: np.ndarray) -> np.ndarray:
        values = values.astype(float).reshape(len(sculpt), -1)
        found = np.einsum("nk,nkc->nc", shares, values[corners])
        found[lost] = values[near]
        return found

    seen = read(marks["N"])
    seen = seen * hold[:, None] + normals * (1 - hold[:, None])
    seen /= np.linalg.norm(seen, axis=1, keepdims=True)
    slope = np.zeros((*inside.shape, 2))
    slope[inside] = find_frame_slopes(atlas, normals, seen)
    fields = {"slope": slope, "rest": atlas.values[..., :3], "inside": inside, "atlas": atlas, "way": atlas.values[..., 4:7]}
    for name, values in {**{name: marks[name] for name in ("ao", "crease", "broad", "along", "across")}, "nail": marks["nail"] >= 0, "rim": find_rim(sculpt, marks["nail"] >= 0)}.items():
        fields[name] = np.zeros(inside.shape)
        fields[name][inside] = read(np.asarray(values))[:, 0]
    fields["hold"] = atlas.values[..., 3]
    fields["palm"] = find_palm(fit, atlas)
    return fields


def find_rim(sculpt: np.ndarray, nail: np.ndarray) -> np.ndarray:
    far = cKDTree(sculpt[nail]).query(sculpt)[0]
    return np.where(nail, 0, np.exp(-((far / 0.0012) ** 2)))


def find_palm(fit, atlas) -> np.ndarray:
    """Одиниця на долоні й подушечках, нуль на тильному боці: бік один на всю кисть."""
    X, H, w, p = fit["X"], fit["H"], fit["w"], fit["p"]
    middle = lambda k: X[w[:, k] > 0.5].mean(0)  # noqa: E731
    up = middle(6) - X[fit["hold"] > 0].mean(0)
    side = middle(3) - middle(12)
    back = np.cross(up, side)
    back /= np.linalg.norm(back)
    return -(atlas.values[..., 4:7] @ back)


def find_frame_slopes(atlas, normals: np.ndarray, seen: np.ndarray) -> np.ndarray:
    """t і b — нахили u та v уздовж поверхні зі спільною довжиною, як у шейдері."""
    inside = atlas.inside
    steps = []
    for axis in (1, 0):
        step = (np.roll(atlas.spots, -1, axis) - np.roll(atlas.spots, 1, axis)) / 2
        safe = inside & np.roll(inside, 1, axis) & np.roll(inside, -1, axis) & (np.linalg.norm(step, axis=-1) < 0.0012)
        steps.append((step * (1 if axis else -1), safe))
    safe = (steps[0][1] & steps[1][1])[inside]
    along, up = steps[0][0][inside], steps[1][0][inside]
    along, up = (way - normals * (way * normals).sum(1, keepdims=True) for way in (along, up))
    area = (np.cross(along, up) * normals).sum(1, keepdims=True)
    area = np.where(np.abs(area) < 1e-14, 1e-14, area)
    t, b = np.cross(up, normals) / area, np.cross(normals, along) / area
    size = np.sqrt(np.maximum((t * t).sum(1), (b * b).sum(1))).clip(1e-9)[:, None]
    t, b = t / size, b / size
    lean = seen / np.maximum((seen * normals).sum(1, keepdims=True), 0.25) - normals
    tt, tb, bb = (t * t).sum(1), (t * b).sum(1), (b * b).sum(1)
    lt, lb = (lean * t).sum(1), (lean * b).sum(1)
    whole = np.maximum(tt * bb - tb * tb, 1e-6)
    found = np.stack([(lt * bb - lb * tb) / whole, (lb * tt - lt * tb) / whole], 1)
    return np.where(safe[:, None], found, 0)


def smooth(low: float, high: float, values: np.ndarray) -> np.ndarray:
    share = np.clip((values - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def paint_hand(fields: dict, plain: dict, joints: dict) -> dict:
    """plain — як цю ж ділянку фарбує тіло: біля запʼястка лишається вона, далі додаються ознаки кисті."""
    p, hold = fields["rest"], fields["hold"]
    palm = smooth(-0.25, 0.45, fields["palm"]) * hold
    nail, rim = smooth(0.35, 0.65, fields["nail"]) * hold, fields["rim"] * hold
    fold, ridge = smooth(0.00004, 0.00026, fields["crease"]) * hold, smooth(0.00006, 0.00030, -fields["crease"]) * hold
    shut = (1 - fields["ao"]) * hold
    free, moon = nail * smooth(0.86, 0.93, fields["along"]), nail * smooth(0.27, 0.12, fields["along"] + 0.12 * fields["across"] ** 2)
    mottle, patches = find_clouds(p, 0.0065, 3, 131) - 0.5, find_clouds(p, 0.019, 3, 137) - 0.5
    veins = smooth(0.84, 0.97, 1 - np.abs(find_clouds(p, 0.026, 2, 51) * 2 - 1)) * (1 - palm) * hold * smooth(0.012, 0.03, find_reach(p, joints))
    knuckle = find_knuckles(p, joints) * (1 - palm) * hold
    skin = 1 - nail
    light, blood = plain["tone"][..., 0] * 2, plain["tone"][..., 1]
    light = light + skin * (0.045 * palm - 0.17 * fold + 0.05 * ridge * (1 - palm) + 0.10 * mottle * hold - 0.045 * veins - 0.03 * knuckle - 0.10 * rim) + 0.05 * nail + 0.10 * moon + 0.20 * free
    blood = blood + skin * (0.07 * palm + 0.18 * fold + 0.17 * knuckle + (0.16 * palm + 0.07) * mottle * hold + 0.12 * patches * hold - 0.12 * veins + 0.20 * rim) + 0.10 * nail - 0.30 * moon - 0.42 * free
    rough = plain["finish"][..., 0] + skin * (0.05 * palm + 0.10 * fold + 0.05 * rim - 0.03 * ridge) - 0.25 * nail + 0.10 * free
    height = find_wrinkles(p, joints) * (1 - palm) * skin * hold + veins * 0.00016 * (1 - 0.6 * knuckle) + (find_noise(p, 0.0021, 9) - 0.5) * 0.00005 * skin
    return {"tone": np.stack([light * 0.5, blood, plain["tone"][..., 2] * (1 - palm) * skin], -1), "finish": np.stack([rough, nail, palm * skin], -1), "height": height, "cavity": np.clip(1 - 1.3 * shut - 0.25 * rim, 0, 1)}


def find_reach(p: np.ndarray, joints: dict) -> np.ndarray:
    """Відстань до найближчого кінчика: на останній фаланзі вен не видно."""
    return np.min([np.linalg.norm(p - joints[f"joint-l-finger-{finger}-4"], axis=-1) for finger in range(1, 6)], axis=0)


def find_knuckles(p: np.ndarray, joints: dict) -> np.ndarray:
    sizes = {1: 0.0105, 2: 0.0085, 3: 0.0065}
    return np.clip(sum(np.exp(-((np.linalg.norm(p - joints[f"joint-l-finger-{finger}-{at}"], axis=-1) / (size * 1.25)) ** 2)) * 1.3 for finger in range(1, 6) for at, size in sizes.items()), 0, 1)


def find_wrinkles(p: np.ndarray, joints: dict) -> np.ndarray:
    """Поперечні складки над середнім і кінцевим суглобами пальця."""
    height = np.zeros(p.shape[:-1])
    for finger in range(1, 6):
        for at, depth in ((2, 1.0), (3, 0.6)):
            joint, following = joints[f"joint-l-finger-{finger}-{at}"], joints[f"joint-l-finger-{finger}-{at + 1}"]
            way = (following - joint) / np.linalg.norm(following - joint)
            along = ((p - joint) * way).sum(-1) + (find_noise(p, 0.004, finger * 3 + at) - 0.5) * 0.0016
            near = np.exp(-((np.linalg.norm(p - joint, axis=-1) / 0.0125) ** 2)) * np.exp(-((along / 0.0042) ** 2))
            height -= near * np.abs(np.cos(along / 0.0019 * np.pi)) ** 6 * 0.00024 * depth
    return height


def find_hand_normal(fields: dict, layers: dict) -> np.ndarray:
    slope = np.clip(fields["slope"] - find_slopes(layers["height"], fields["atlas"]), -1, 1)
    return np.concatenate([slope * 0.5 + 0.5, layers["cavity"][..., None]], -1)
