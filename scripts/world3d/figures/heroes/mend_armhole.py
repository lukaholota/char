"""python mend_armhole.py <public/world3d/figures/wear> <річ…> — кольчуга в проймі на рівнях 1–3 та сталь під накидкою на рівні 2.

Спрощення рве їх, і крізь лати видно землю. Під пройму підкладаємо кольчугу за формою тіла; на рівнях 2 і 3 вона
заступає порвані клапті. Сталь беремо з рівня 1.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_plate import MAIL, find_pieces
from mend_rims import WIDTHS, read_rows

STEEL = 10
STEEL_CELL = 0.04
LINING_CELLS = {1: 0.03, 2: 0.034, 3: 0.05}
LINING_LOW, LINING_HIGH = (0.12, 1.26), (0.24, 1.56)
# Відступ від тіла: під латами кольчуга ховається вглиб, на плечі лежить поверх сталі.
LINING_LOWER, LINING_UPPER, LINING_OUTER = ([1.26, 1.31], [-0.014, 0]), ([1.38, 1.44], [0, 0.007]), ([0.135, 0.165], [0, 1])


def find_gussets(rows, spots, faces):
    """Кольчужні клапті навколо пройми, крім самого рукава."""
    mail = (rows["kinds"][faces, 0] == MAIL).all(1)
    piece = np.where(mail, find_pieces(spots, faces[mail])[faces[:, 0]], -1)
    middle, found = spots[faces].mean(1), np.zeros(len(faces), bool)
    for one in np.unique(piece[mail]):
        among = piece == one
        side = np.abs(spots[faces[among], 0])
        found[among] = side.min() > 0.105 and side.max() < 0.24 and middle[among, 1].min() > 1.3
    return found


def find_breastplate(rows, spots, faces):
    """Сталь у вирізі накидки паладина."""
    middle = spots[faces].mean(1)
    return (rows["kinds"][faces, 0] == STEEL).all(1) & (np.abs(middle[:, 0]) < 0.1) & (middle[:, 1] > 1.39) & (middle[:, 1] < 1.46) & (middle[:, 2] > 0.1)


def merge_near(spots, faces, cell):
    """Зливає вершини однієї комірки в найближчу до її середини; дір між гранями не лишається."""
    used = np.unique(faces)
    _, group = np.unique(np.floor(spots[used] / cell + 0.5).astype(int), axis=0, return_inverse=True)
    group = group.reshape(-1)
    middle = np.stack([np.bincount(group, spots[used, axis]) for axis in range(3)], 1) / np.bincount(group)[:, None]
    away = np.linalg.norm(spots[used] - middle[group], axis=1)
    order = np.lexsort((away, group))
    chosen = used[order[np.unique(group[order], return_index=True)[1]]]
    place = np.zeros(len(spots), int)
    place[used] = chosen[group]
    merged = place[faces]
    whole = (merged != np.roll(merged, 1, 1)).all(1)
    turned = np.take_along_axis(merged, (merged.argmin(1)[:, None] + np.arange(3)) % 3, 1)
    return np.unique(turned[whole], axis=0)


def read_body(figures):
    core, read = read_pack(figures / "core.bin")
    author, read_author = read_pack(figures / "author.bin")
    count = core["body"]
    spots = read("spots").reshape(-1, 3)[:count] * core["spotStep"] + read_author("moves").reshape(-1, 3) * author["step"]
    faces = read("corners")[read("index")].reshape(-1, 3).astype(int)
    return spots - [0, spots[:, 1].min(), 0], faces[(faces < count).all(1)], read("boneIds").reshape(-1, 4), read("boneShares").reshape(-1, 4)


def find_ways(spots, faces):
    across, ways = np.cross(spots[faces[:, 1]] - spots[faces[:, 0]], spots[faces[:, 2]] - spots[faces[:, 0]]), np.zeros_like(spots)
    for corner in range(3):
        np.add.at(ways, faces[:, corner], across)
    return ways / np.maximum(np.linalg.norm(ways, axis=1, keepdims=True), 1e-12)


def cut_lining(body, rows, spots, facts, cell):
    skin, faces, bones, shares = body
    middle = np.abs(skin[faces].mean(1))[:, :2]
    ways = find_ways(skin, faces)
    patch = merge_near(skin, faces[((middle > LINING_LOW) & (middle < LINING_HIGH)).all(1)], cell)
    used, links = np.unique(patch, return_inverse=True)
    side, height = np.abs(skin[used, 0]), skin[used, 1]
    lift = np.interp(height, *LINING_LOWER) + np.interp(height, *LINING_UPPER) * np.interp(side, *LINING_OUTER)
    at = skin[used] + ways[used] * lift[:, None]
    mail = np.flatnonzero(rows["kinds"][:, 0] == MAIL)
    beside = mail[np.linalg.norm(at[:, None] - spots[mail][None], axis=2).argmin(1)]
    uvs = np.stack([0.5 + at[:, 2] - np.abs(at[:, 0]), at[:, 1] - 1], 1)
    added = {"rests": quantize(at, facts["offsetStep"]), "boneIds": bones[used], "boneShares": shares[used], "normals": np.round(ways[used] * 127), "uvs": scale_uvs(uvs, facts), "kinds": np.full((len(used), 1), MAIL), "shades": rows["shades"][beside]}
    return added, links.reshape(-1, 3)


def scale_uvs(uvs, facts):
    return np.round((uvs - facts["uvLow"]) / facts["uvSpan"] * 32767).astype(int)


def take_breastplate(fine, facts):
    rows, spots, faces = read_rows(fine)
    used, links = np.unique(merge_near(spots, faces[find_breastplate(rows, spots, faces)], STEEL_CELL), return_inverse=True)
    added = {name: rows[name][used] for name in WIDTHS}
    added["rests"] = quantize(spots[used], facts["offsetStep"])
    low, span = (np.array(fine[0][name]) for name in ("uvLow", "uvSpan"))
    added["uvs"] = scale_uvs(added["uvs"] / 32767 * span + low, facts)
    return added, links.reshape(-1, 3)


def join(pack, rows, faces, patches):
    facts, read = pack
    held, links = np.unique(faces, return_inverse=True)
    joined, index, count = {name: [rows[name][held]] for name in WIDTHS}, [links.reshape(-1, 3)], len(held)
    for added, links in patches:
        index.append(links + count)
        count += len(added["kinds"])
        for name in WIDTHS:
            joined[name].append(added[name].astype(rows[name].dtype))
    joined = {name: np.concatenate(values) for name, values in joined.items()}
    arrays = {name: Steps(values, WIDTHS[name]) if name in ("rests", "uvs") else values.reshape(-1) for name, values in joined.items()}
    arrays = {**arrays, "index": np.concatenate(index).reshape(-1).astype(read("index").dtype), "hides": Steps(read("hides"))}
    return {name: value for name, value in facts.items() if name != "arrays"}, {name: arrays[name] if name in arrays else read(name) for name in facts["arrays"]}


def mend(pack, level, fine, body, is_covered):
    rows, spots, faces = read_rows(pack)
    patches = [cut_lining(body, rows, spots, pack[0], LINING_CELLS[level])]
    if level > 1:
        faces = faces[~find_gussets(rows, spots, faces)]
    if level == 2 and is_covered:
        patches.append(take_breastplate(fine, pack[0]))
    print("рівень", level, "латки, граней", [len(links) for _, links in patches])
    return join(pack, rows, faces, patches)


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    body = read_body(wear.parent)
    for suit in sys.argv[2:]:
        fine = read_pack(wear / f"{suit}-1.bin")
        for level in LINING_CELLS:
            path = wear / f"{suit}-{level}.bin"
            print(path.stem, write_pack(path, *mend(read_pack(path), level, fine, body, suit == "paladin-cuirass"))["bytes"], "байтів")
