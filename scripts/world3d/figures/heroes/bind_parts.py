"""Садить голову на кістки й пише її та речі в пакунки для сайту.

python bind_parts.py <public/world3d/figures> [props|head|maps|author] [річ…]
"""
import json
import pickle
import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.sparse import csr_matrix, diags
from scipy.sparse.linalg import factorized
from scipy.spatial import cKDTree

from lab_write import CUT, LAB
from binary_pack import Steps, quantize, read_pack, write_pack

OFFSET_STEP = 5e-5
REST_STEP = 4e-5
AUTHOR_STEP = 5e-4
CHUNK = 8000
HEAD_SIZE = 1.05
HEAD_MOVE = np.array([0, 1.503 - 0.575 * HEAD_SIZE, 0.004 - 0.03 * (HEAD_SIZE - 1)])
CAPE_ROWS, CAPE_COLUMNS = (75, 120, 165, 210, 255, 299), (30, 90, 150, 210, 270)

read = lambda name, kind, width=1: np.fromfile(LAB / f"{name}.bin", kind).reshape(-1, width) if width > 1 else np.fromfile(LAB / f"{name}.bin", kind)
smooth = lambda low, high, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - low) / (high - low), 0, 1))


def mix_near(tree, values, spots, count, fade):
    """Середнє значень найближчих сусідів; шматками, бо розгорнуті сусіди важать десятки кілобайтів на точку."""
    mixed = np.empty((len(spots), values.shape[1]), np.float32)
    for start in range(0, len(spots), CHUNK):
        far, near = tree.query(spots[start : start + CHUNK], count)
        pull = fade(far)
        mixed[start : start + CHUNK] = np.einsum("ij,ijk->ik", pull / pull.sum(1, keepdims=True), values[near])
    return mixed


class Body:
    def __init__(self):
        facts = json.loads((LAB / "body.json").read_text())
        self.count, self.names = facts["body"], [bone["name"] for bone in facts["bones"]]
        self.heads = np.array([bone["head"] for bone in facts["bones"]])
        head = facts["bones"][self.names.index("head")]
        self.head_long = float(np.linalg.norm(np.subtract(head["tail"], head["head"])))
        self.spots = read("body-spots", "<f4", 3)[: self.count]
        ids, shares = read("body-boneIds", "u1", 4)[: self.count], read("body-boneShares", "u1", 4)[: self.count] / 255
        self.weights = np.zeros((self.count, len(self.names)))
        for slot in range(4):
            np.add.at(self.weights, (np.arange(self.count), ids[:, slot]), shares[:, slot])
        self.tree = cKDTree(self.spots)
        self.scales = [[int(self.spots[:, axis].argmin()), int(self.spots[:, axis].argmax()), float(np.ptp(self.spots[:, axis]))] for axis in range(3)]

    def bone(self, name):
        return self.names.index(name)

    def spread(self, spots, count=24, reach=0.03):
        """Ваги кісток згладжені: одяг не повторює кожну зміну ваг на шкірі."""
        return mix_near(self.tree, self.weights, spots, count, lambda far: np.exp(-(((far - far[:, :1]) / reach) ** 2)))

    def bind(self, spots):
        far, near = self.tree.query(spots, 3)
        pull = 1 / (far + 0.004)
        shares = np.round(pull / pull.sum(1, keepdims=True) * 255)
        shares[:, 0] += 255 - shares.sum(1)
        base = np.einsum("ij,ijk->ik", shares / 255, self.spots[near])
        return {"sources": Steps(near, 3), "shares": shares.astype(np.uint8).ravel(), "offsets": Steps(quantize(spots - base, OFFSET_STEP), 3)}


def pick_strongest(weights):
    ids = np.argsort(-weights, 1)[:, :4]
    shares = np.take_along_axis(weights, ids, 1)
    shares = np.round(shares / shares.sum(1, keepdims=True) * 255)
    shares[:, 0] += 255 - shares.sum(1)
    return {"boneIds": ids.astype(np.uint8).ravel(), "boneShares": shares.astype(np.uint8).ravel()}


def limit_bones(weights, body, *names):
    allowed = np.zeros(weights.shape[1], bool)
    allowed[[body.bone(name) for name in names]] = True
    kept = weights * allowed
    kept[kept.sum(1) < 1e-4, body.bone(names[0])] = 1
    return kept / kept.sum(1, keepdims=True)


def weigh_tassets(spots, body):
    """Поли йдуть за тазом, а нижче дедалі більше за стегном свого боку."""
    weights = np.zeros((len(spots), len(body.names)))
    follow, left = smooth(0.99, 0.80, spots[:, 1]) * 0.62, smooth(-0.07, 0.07, spots[:, 0])
    weights[:, body.bone("pelvis")] = 1 - follow
    weights[:, body.bone("thigh_l")], weights[:, body.bone("thigh_r")] = follow * left, follow * (1 - left)
    return weights


class Cape:
    """П'ять ланцюжків кісток спадають по плащу; вище першого рядка плащ лежить на плечах."""

    def __init__(self, grid, body):
        self.body, self.tree = body, cKDTree(grid.reshape(-1, 3))
        nodes = np.array([[grid[max(0, row - 6) : row + 7, column - 14 : column + 15].reshape(-1, 3).mean(0) for row in CAPE_ROWS] for column in CAPE_COLUMNS])
        self.nodes, self.chains, self.links = nodes, len(CAPE_COLUMNS), len(CAPE_ROWS) - 1

    def list_bones(self):
        start = len(self.body.names)
        spine = self.body.bone("spine_03")
        return [{"name": f"cape_{chain}_{link}", "parent": spine if link == 0 else start + chain * self.links + link - 1, "head": self.nodes[chain, link].round(5).tolist(), "tail": self.nodes[chain, link + 1].round(5).tolist()} for chain in range(self.chains) for link in range(self.links)]

    def weigh(self, spots):
        near = self.tree.query(spots)[1]
        row, column = near // 300, near % 300
        across = np.clip(np.interp(column, CAPE_COLUMNS, range(self.chains)), 0, self.chains - 1)
        along = np.interp(row, [(CAPE_ROWS[at] + CAPE_ROWS[at + 1]) / 2 for at in range(self.links)], range(self.links))
        free = smooth(CAPE_ROWS[0] - 10, CAPE_ROWS[0] + 14, row)
        weights = np.zeros((len(spots), len(self.body.names) + self.chains * self.links))
        weights[:, : len(self.body.names)] = self.body.spread(spots) * (1 - free)[:, None]
        for side in (0, 1):
            for step in (0, 1):
                chain, link = np.minimum(np.floor(across).astype(int) + side, self.chains - 1), np.minimum(np.floor(along).astype(int) + step, self.links - 1)
                share = np.abs(1 - side - across % 1) * np.abs(1 - step - along % 1) * free
                np.add.at(weights, (np.arange(len(spots)), len(self.body.names) + chain * self.links + link), share)
        return weights


def even_out(weights, spots, reach=0.03, times=3):
    """Річ, що лежить далеко від тіла, бере ваги то з одного місця шкіри, то з іншого; без згладжування вона гнеться гранями."""
    if not len(spots):
        return weights
    cells, owner = np.unique(np.floor(spots / (reach / 3)).astype(int), axis=0, return_inverse=True)
    owner = owner.reshape(-1)
    count = np.bincount(owner)[:, None]
    middle, mean = np.zeros((len(cells), 3)), np.zeros((len(cells), weights.shape[1]))
    np.add.at(middle, owner, spots)
    np.add.at(mean, owner, weights)
    middle, mean = middle / count, mean / count
    tree = cKDTree(middle)
    for _ in range(times):
        mean = mix_near(tree, mean, middle, min(90, len(cells)), lambda far: np.exp(-((far / reach) ** 2)))
    return mix_near(tree, mean, spots, min(40, len(cells)), lambda far: np.exp(-((far / (reach / 2)) ** 2)))


def stiffen_small_parts(weights, spots, parts, count):
    """Заклепки, пряжки й стібки не гнуться: усі їхні вершини мають однакові ваги."""
    low, high = np.full((count, 3), np.inf), np.full((count, 3), -np.inf)
    np.minimum.at(low, parts, spots)
    np.maximum.at(high, parts, spots)
    size = np.linalg.norm(np.where(np.isfinite(high), high - low, 0), axis=1)
    total = np.zeros((count, weights.shape[1]))
    np.add.at(total, parts, weights)
    mean = total / np.maximum(np.bincount(parts, minlength=count), 1)[:, None]
    small = size[parts] < 0.055
    weights[small] = mean[parts[small]]


def read_level(name, level):
    return read(f"cut/{name}-lod{level}-keep", "<u4"), read(f"cut/{name}-lod{level}-index", "<u4")


def average_shades(full, level):
    """Спрощення лишає вершини переважно в темних щілинах. Тінь вершини одягу — середнє поверхні, яку вона тепер покриває, а сховане від очей важить у ньому найменше."""
    corners = full["spots"][full["index"].reshape(-1, 3)].astype(float)
    areas = np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    shares = np.bincount(full["index"].ravel(), np.repeat(areas, 3), len(full["spots"])) * ((full["shades"][:, 0] / 255) ** 2 + 1e-4)
    place = lambda look: np.c_[look["spots"], look["normals"] * 0.03, look["kinds"]]
    owner = cKDTree(place(level)).query(place(full))[1]
    total = np.bincount(owner, shares, len(level["spots"]))
    mean = np.stack([np.bincount(owner, shares * full["shades"][:, side], len(total)) for side in (0, 1)], 1) / np.maximum(total, 1e-12)[:, None]
    return np.where(total[:, None] > 0, mean, level["shades"]).round().astype(np.uint8)


def scatter_spots(corners, gap=0.006):
    """Точки по трикутниках сіткою: великий дістає більше, кожен — щонайменше три. Повертає трикутник і частки вершин."""
    sides = np.linalg.norm(corners - np.roll(corners, 1, 1), axis=2).max(1)
    steps = np.clip(np.ceil(sides / gap), 2, 40).astype(int)
    owners, parts = [], []
    for count in np.unique(steps):
        a, b = (side.ravel() for side in np.meshgrid(np.arange(count), np.arange(count)))
        grid = np.stack([a, b], 1)[a + b < count] + 1 / 3
        share = np.c_[grid / count, 1 - grid.sum(1) / count]
        faces = np.nonzero(steps == count)[0]
        owners.append(np.repeat(faces, len(share)))
        parts.append(np.tile(share, (len(faces), 1)))
    return np.concatenate(owners), np.concatenate(parts)


def fit_shades(full, level, near=6, calm=0.02):
    """Для речей із довгими трикутниками середнього замало: тінь вершин підібрано так, щоб трикутники збігалися з повною моделлю. Шаруватому одягу не годиться — точка бере тінь зі схованого шару."""
    find_corners = lambda look: look["spots"][look["index"].reshape(-1, 3)].astype(float)
    find_areas = lambda corners: np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    faces, corners = level["index"].reshape(-1, 3), find_corners(level)
    owners, parts = scatter_spots(corners)
    blend = lambda values: (values[faces[owners]] * parts[..., None]).sum(1)
    place = lambda spots, normals, kinds: np.c_[spots, normals * 0.03, kinds]
    far, found = cKDTree(place(full["spots"], full["normals"], full["kinds"])).query(place(blend(level["spots"]), blend(level["normals"]), level["kinds"][faces[owners, 0]]), near)
    seen = np.bincount(full["index"].ravel(), np.repeat(find_areas(find_corners(full)), 3), len(full["spots"])) * ((full["shades"][:, 0] / 255) ** 2 + 1e-4) + 1e-15
    pull = seen[found] / (far + 0.002) ** 2
    wanted = (full["shades"][found] * pull[..., None]).sum(1) / pull.sum(1)[:, None]
    weight = find_areas(corners)[owners] / np.bincount(owners)[owners] + 1e-12
    rows = np.arange(len(owners))
    spread = csr_matrix((parts.ravel(), (np.repeat(rows, 3), faces[owners].ravel())), (len(owners), len(level["spots"])))
    share = spread.T @ weight
    mean = (spread.T @ (wanted * weight[:, None])) / np.maximum(share, 1e-15)[:, None]
    system = (spread.T @ diags(weight) @ spread + diags(share * calm + 1e-15)).tocsc()
    solve = factorized(system)
    fitted = np.stack([solve(spread.T @ (wanted[:, side] * weight) + share * calm * mean[:, side] + 1e-15 * mean[:, side]) for side in (0, 1)], 1)
    return np.where(share[:, None] > 0, fitted, level["shades"]).clip(0, 255).round().astype(np.uint8)


def read_look(name):
    return {"spots": read(f"cut/{name}-spots", "<f4", 3), "normals": read(f"cut/{name}-normals", "<f4", 3), "kinds": read(f"cut/{name}-kinds", "u1"), "shades": read(f"cut/{name}-shades", "u1", 2)}


def pack_look(name, keep, index=None):
    """Те, що однакове для вбрання й речей: нормалі, розгортка в метрах, матеріал, затінення."""
    full = read_look(name)
    whole, level = {**full, "index": read(f"cut/{name}-index", "<u4")}, {key: values[keep] for key, values in full.items()}
    shades = average_shades(whole, level) if index is None else fit_shades(whole, {**level, "index": index})
    uvs = read(f"cut/{name}-uvs", "<f4", 2)[keep]
    low, span = uvs.min(0), np.ptp(uvs, 0)
    facts = {"uvLow": low.round(6).tolist(), "uvSpan": span.round(6).tolist()}
    return facts, {"normals": np.round(full["normals"][keep] * 127).astype(np.int8).ravel(), "uvs": Steps(np.round((uvs - low) / span * 32767), 2), "kinds": full["kinds"][keep], "shades": shades.ravel()}


PROPS = ("lute", "rapier", "scabbard", "sword", "sword-sheath", "dagger", "dagger-sheath", "axe", "hammer", "mace", "greatsword", "spear", "staff", "bow", "crossbow", "shield", "quiver")


def write_props(out, names):
    for name in names or PROPS:
        for level in range(4):
            keep, index = read_level(name, level)
            facts, look = pack_look(name, keep, index if level else None)
            spots = read(f"cut/{name}-spots", "<f4", 3)
            step = max(OFFSET_STEP, float(np.ptp(spots, 0).max()) / 32000)
            yield write_pack(out / f"props/{name}-{level}.bin", {"spotStep": step, **facts}, {"spots": Steps(quantize(spots[keep], step), 3), **look, "index": index.astype(np.uint16 if len(keep) < 65536 else np.uint32)})


def write_head(out, body):
    """Обличчя рухається разом із кісткою голови цілим; шия й груди прилаштовуються до тіла."""
    corners, uvs, scalp = read("lab-corners", "<u4"), read("lab-uvs", "<f4", 2), read("lab-scalp", "<f4")
    normals = np.load(LAB / "head.npz")["n"]
    raw = read("lab-spots", "<f4", 3).astype(float)
    spots = raw * HEAD_SIZE + HEAD_MOVE
    neck = smooth(1.585, 1.50, spots[:, 1])
    weights = limit_bones(body.spread(spots, 40, 0.035), body, "spine_03", "neck_01", "head", "clavicle_l", "clavicle_r")
    solid = np.zeros_like(weights)
    solid[:, body.bone("head")] = 1
    held = smooth(1.60, 1.555, spots[:, 1])[:, None]
    weights = weights * held + solid * (1 - held)
    eyes = json.loads((LAB / "lab.json").read_text())["eyes"]
    hides = np.flatnonzero((body.spots[:, 1] > 1.44) & (np.abs(body.spots[:, 0]) < 0.16)).astype(np.uint16)
    for level in range(2):
        keep, index = read_level("head", level)
        used, spot_of = np.unique(corners[keep], return_inverse=True)
        yield write_pack(
            out / f"head/human-{level}.bin",
            {"scales": body.scales, "offsetStep": OFFSET_STEP, "restStep": REST_STEP, "size": HEAD_SIZE, "joint": body.heads[body.bone("head")].tolist(), "long": body.head_long, "move": HEAD_MOVE.tolist(), "eyes": eyes},
            {
                **body.bind(spots[used]), **pick_strongest(weights[used]), "rests": Steps(quantize(raw[used], REST_STEP), 3), "neck": np.round(neck[used] * 255).astype(np.uint8),
                "normals": np.round(normals[used] * 127).astype(np.int8).ravel(), "corners": Steps(spot_of), "uvs": np.round(uvs[keep] * 65535).astype(np.uint16).ravel(), "scalp": np.round(np.clip(scalp[keep], 0, 1) * 255).astype(np.uint8), "index": index, "hides": hides,
            },
        )


MAPS = {"tint": 88, "finish": 88, "normal": 90, "form": 88, "age": 88}
# Телефон чекає ці карти ще до першого кадру, тож вони стиснуті сильніше за повні.
LIGHT_LOSS = 10


def save_map(folder, name, painted, quality):
    """Два розміри: 1024 — повний, 512 — для телефона й слабкої відеокарти."""
    for side, tail, loss in ((1024, "", 0), (512, "-512", LIGHT_LOSS)):
        file = folder / f"{name}{tail}.webp"
        painted.resize((side, side), Image.LANCZOS).save(file, quality=quality - loss, method=6)
        yield {"file": file.name, "bytes": file.stat().st_size}


def write_maps(out):
    for name, quality in MAPS.items():
        yield from save_map(out / "head", f"human-{name}", Image.open(LAB / f"lab-{name}.webp").convert("RGB"), quality)


def write_author(out):
    """Манекен, на якому скроєно гардероб, готовим пакетом: сцені без чоловіків не треба тягти чоловіче тіло."""
    facts, unpack = read_pack(out / "core.bin")
    count, body = facts["body"], json.loads((LAB / "body.json").read_text())
    spots = read("body-spots", "<f4", 3)[:count]
    moves = np.round((spots - unpack("spots").reshape(-1, 3)[:count] * facts["spotStep"]) / AUTHOR_STEP).astype(int)
    yield write_pack(out / "author.bin", {"step": AUTHOR_STEP, "height": body["height"]}, {"moves": Steps(moves, 3)})


if __name__ == "__main__":
    out, task, *names = Path(sys.argv[1]), *sys.argv[2:]
    writers = {"props": lambda: write_props(out, names), "head": lambda: write_head(out, Body()), "maps": lambda: write_maps(out), "author": lambda: write_author(out)}
    for made in writers[task]():
        print(made["file"], round(made["bytes"] / 1024), "KiB")
