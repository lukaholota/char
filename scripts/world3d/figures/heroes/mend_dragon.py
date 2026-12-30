"""python mend_dragon.py <public/world3d/figures> [kobold-head] — низ шиї драконородженого чи кобольда на кожному рівні.

Луска вигладжується донизу й розчиняється у шкірі грудей, а сам край заходить під неї, тож межі не видно.
"""
import sys
from pathlib import Path

import numpy as np
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_rims import WIDTHS, read_rows

HIDE = 19
# Голова кобольда тієї ж побудови, але зі шкірою хутрового виду.
KINDS = {"dragon-head": HIDE, "kobold-head": 21}
# Людські груди видно до висоти .585 (CHEST_TOP у tailored-parts.ts): луска має зануритися нижче за неї.
EDGE = ([0.562, 0.572, 0.6, 0.62], [-0.0015, 0.0002, 0.0004, 0.002])
RELIEF, NEARBY = (0.58, 0.63), 8
# На грубих рівнях груди власні й до 2 мм інші, тож край сідає на них крутіше: інакше він зринає й тоне вздовж усієї межі.
COARSE_EDGE, COARSE = ([0.564, 0.572, 0.576, 0.6], [-0.004, -0.0015, 0.001, 0.001]), (0.6, 0.585)
# Друга складова shades біля нуля прибирає візерунок луски в costume-material.ts.
PATTERN = (0.584, 0.645)
# Кобольд крадеться: шия нижче цієї смуги гнеться разом із тілом, вище — тримається голови.
TURN, BONES = (0.63, 0.70), 64


def ease(low, high, value):
    share = np.clip((value - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def read_skin(path):
    facts, read = read_pack(path)
    spots = read("rests").reshape(-1, 3) * facts["restStep"]
    faces = read("corners")[read("index")].reshape(-1, 3).astype(int)
    ways = np.zeros_like(spots)
    across = np.cross(spots[faces[:, 1]] - spots[faces[:, 0]], spots[faces[:, 2]] - spots[faces[:, 0]])
    for corner in range(3):
        np.add.at(ways, faces[:, corner], across)
    near = (spots[:, 1] > 0.53) & (spots[:, 1] < 0.67)
    return spots[near], ways[near] / np.linalg.norm(ways[near], axis=1, keepdims=True)


def smooth_edge(rows, spots, skin, kind=HIDE):
    low = np.flatnonzero((rows["kinds"][:, 0] == kind) & (spots[:, 1] < RELIEF[1]))
    away = np.linalg.norm(spots[low][:, None] - skin[0][None], axis=2)
    nearest = np.argsort(away, axis=1)[:, :NEARBY]
    share = 1 / (np.take_along_axis(away, nearest, 1) + 1e-4)
    share = (share / share.sum(1, keepdims=True))[..., None]
    base, way = (skin[0][nearest] * share).sum(1), (skin[1][nearest] * share).sum(1)
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    height = ((spots[low] - base) * way).sum(1)
    keep = ease(*RELIEF, spots[low, 1])
    wanted = np.interp(spots[low, 1], *EDGE) * (1 - keep) + height * keep
    turned = rows["normals"][low] / 127 * keep[:, None] + way * (1 - keep[:, None])
    turned /= np.linalg.norm(turned, axis=1, keepdims=True)
    return low, spots[low] + way * (wanted - height)[:, None], np.round(turned * 127).astype(np.int8), wanted - height


def read_chest(path):
    facts, read = read_pack(path)
    corners = (read("rests").reshape(-1, 3) * facts["restStep"])[read("corners")[read("index")].reshape(-1, 3).astype(int)]
    return corners[(corners[:, :, 1].min(1) < 0.64) & (corners[:, :, 1].max(1) > 0.5)]


def find_nearest(spot, corners):
    """Найближча до точки грань: точка на ній і напрямок грані."""
    one, two, three = corners.transpose(1, 0, 2)
    ways = np.cross(two - one, three - one)
    ways /= np.linalg.norm(ways, axis=1, keepdims=True) + 1e-12
    flat = spot - ways * ((spot - one) * ways).sum(1, keepdims=True)
    inside = np.all([(np.cross(to - at, flat - at) * ways).sum(1) >= 0 for at, to in ((one, two), (two, three), (three, one))], 0)
    tries = [np.where(inside[:, None], flat, np.inf)]
    for at, to in ((one, two), (two, three), (three, one)):
        along = to - at
        tries.append(at + along * (((spot - at) * along).sum(1) / ((along * along).sum(1) + 1e-18)).clip(0, 1)[:, None])
    away = np.linalg.norm(np.array(tries) - spot, axis=2)
    which, face = np.unravel_index(away.argmin(), away.shape)
    return tries[which][face], ways[face]


def seat_coarse_edge(rows, spots, chest, kind=HIDE):
    low = np.flatnonzero((rows["kinds"][:, 0] == kind) & (spots[:, 1] < COARSE[0]))
    share = np.interp(spots[low, 1], COARSE[::-1], [1, 0])
    for one, part in zip(low, share):
        base, way = find_nearest(spots[one], chest)
        spots[one] += way * (np.interp(spots[one, 1], *COARSE_EDGE) - (spots[one] - base) @ way) * part
    return low


def fade_scales(rows, spots):
    hide = rows["kinds"][:, 0] == HIDE
    shades = rows["shades"].copy()
    shades[hide, 1] = np.round(shades[hide, 1] * ease(*PATTERN, spots[hide, 1]))
    return shades


def read_weights(path):
    """Ваги людської шиї: власна гнеться так само, тож у нахиленого її край не відходить від грудей."""
    facts, read = read_pack(path)
    return read("rests").reshape(-1, 3) * facts["restStep"], read("boneIds").reshape(-1, 4).astype(int), read("boneShares").reshape(-1, 4) / 255


def bend_neck(rows, spots, donor, kind):
    low = np.flatnonzero((rows["kinds"][:, 0] == kind) & (spots[:, 1] < TURN[1]))
    near = cKDTree(donor[0]).query(spots[low])[1]
    turns = ease(*TURN, spots[low, 1])[:, None]
    weights = np.zeros((len(low), BONES))
    at = np.arange(len(low))[:, None]
    np.add.at(weights, (at, rows["boneIds"][low].astype(int)), rows["boneShares"][low] / 255 * turns)
    np.add.at(weights, (at, donor[1][near]), donor[2][near] * (1 - turns))
    ids = np.argsort(-weights, axis=1)[:, :4]
    shares = np.take_along_axis(weights, ids, 1)
    shares = np.round(shares / shares.sum(1, keepdims=True) * 255)
    shares[:, 0] += 255 - shares.sum(1)
    rows["boneIds"], rows["boneShares"] = rows["boneIds"].copy(), rows["boneShares"].copy()
    rows["boneIds"][low], rows["boneShares"][low] = ids, shares


def mend(pack, skin, chest=None, kind=HIDE, donor=None):
    facts, read = pack
    rows, spots, _ = read_rows(pack)
    rows["shades"] = fade_scales(rows, spots)
    low, moved, turned, shift = smooth_edge(rows, spots, skin, kind)
    rows["rests"], rows["normals"] = rows["rests"].copy(), rows["normals"].copy()
    spots[low], rows["normals"][low] = moved, turned
    if chest is not None:
        low = np.union1d(low, seat_coarse_edge(rows, spots, chest, kind))
    rows["rests"][low] = quantize(spots[low], facts["offsetStep"])
    if donor is not None:
        bend_neck(rows, spots, donor, kind)
    print("шия", len(low), "зсув, мм", (shift.min() * 1000).round(1), (shift.max() * 1000).round(1))
    arrays = {name: Steps(rows[name], WIDTHS[name]) if name in ("rests", "uvs") else rows[name].reshape(-1) for name in WIDTHS}
    arrays = {**arrays, "index": read("index"), "hides": Steps(read("hides"))}
    return {name: value for name, value in facts.items() if name != "arrays"}, {**arrays, **{name: read(name) for name in facts["arrays"] if name not in arrays}}


if __name__ == "__main__":
    figures, part = Path(sys.argv[1]), sys.argv[2] if len(sys.argv) > 2 else "dragon-head"
    skin = read_skin(figures / "head/human-0.bin")
    donor = read_weights(figures / "head/human-0.bin") if part == "kobold-head" else None
    for level in range(4):
        path = figures / f"wear/{part}-{level}.bin"
        chest = read_chest(figures / f"head/human-{level}.bin") if level else None
        print(level, write_pack(path, *mend(read_pack(path), skin, chest, KINDS[part], donor))["bytes"], "байтів")
