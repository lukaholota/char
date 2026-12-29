"""python mend_ruffle.py <public/world3d/figures/wear> — полотняна манжета наручів цілою стрічкою на кожному рівні.

Спрощення рве дрібні хвилі манжети на окремі клапті. Форма — та сама, що в cut_gear.bracer; кістки й затінення беремо з рівня 0.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack

LINEN, ELBOW, WRIST = 3, np.array([0.38542, 1.25004, 0.02187]), np.array([0.52063, 1.12074, 0.21384])
ALONG, THICK = (WRIST - ELBOW) / np.linalg.norm(WRIST - ELBOW), 0.0006
UP = np.array([0, 1, 0]) - ALONG * ALONG[1]
UP /= np.linalg.norm(UP)
SIDE, START = np.cross(ALONG, UP), ELBOW + (WRIST - ELBOW) * 0.985
# Стовпчиків довкола й смуг уздовж за рівнями; з менше ніж PLEATED хвилі стали б зубцями, тож край рівний.
SHAPES = [(104, 4), (52, 1), (16, 1), (13, 1)]
WAVES, PLEATED = 7, 26


def find_phase(turn):
    return turn * 13 + 0.8 * np.sin(turn * 3)


def find_flare(turn, reach):
    return -0.006 + 0.010 * reach**1.4 + np.sin(find_phase(turn)) * 0.0052 * reach**1.1 + np.sin(turn * 5 + 1) * 0.0018 * reach


def list_ring_waves(turn):
    return np.stack([np.ones(len(turn)), *(wave(turn * times) for times in range(1, WAVES + 1) for wave in (np.sin, np.cos))], 1)


def locate(spots):
    """Кут довкола зап'ястя, частка довжини манжети й відстань від осі."""
    away = spots - START
    turn = np.arctan2(away @ SIDE, away @ UP) % (2 * np.pi)
    reach = np.clip((away @ ALONG + 0.006) / (0.026 + 0.0025 * np.cos(find_phase(turn))), 0, 1)
    return turn, reach, np.hypot(away @ UP, away @ SIDE)


def place_columns(count):
    fine = np.linspace(-1, 2 * np.pi + 1, 9000)
    start = np.interp(np.pi / 2, find_phase(fine), fine)
    return np.interp(np.pi / 2 + np.linspace(0, 26 * np.pi, count + 1), find_phase(fine), fine) if count > PLEATED else start + np.linspace(0, 2 * np.pi, count + 1)


def build_band(shape, ring):
    columns, strips = shape
    turn, reach = (grid.reshape(-1) for grid in np.meshgrid(place_columns(columns), np.linspace(0, 1, strips + 1)))
    outward = np.cos(turn)[:, None] * UP + np.sin(turn)[:, None] * SIDE
    middle = START + ALONG * (-0.006 + 0.026 * reach + (columns > PLEATED) * 0.0025 * reach * np.cos(find_phase(turn)))[:, None]
    away = list_ring_waves(turn) @ ring + (find_flare(turn, reach) if columns > PLEATED else -0.006 + 0.010 * reach**1.4)
    corner = (np.arange(strips)[:, None] * (columns + 1) + np.arange(columns)).reshape(-1)
    faces = np.concatenate([np.stack([corner, corner + 1, corner + columns + 1], 1), np.stack([corner + 1, corner + columns + 2, corner + columns + 1], 1)])
    spots = middle + outward * away[:, None]
    normals = find_normals(spots, faces, columns)
    if (normals * outward).sum() < 0:
        faces, normals = faces[:, ::-1], -normals
    count, half = len(spots), normals * THICK * (reach < 1)[:, None]
    return {"spots": np.concatenate([spots + half, spots - half]), "normals": np.concatenate([normals, -normals]), "uvs": np.tile(np.stack([(turn % (2 * np.pi + 1e-9)) * 0.05, reach * 0.028], 1), (2, 1)), "faces": np.concatenate([faces, faces[:, ::-1] + count])}


def find_normals(spots, faces, columns):
    across = np.cross(spots[faces[:, 1]] - spots[faces[:, 0]], spots[faces[:, 2]] - spots[faces[:, 0]])
    normals = np.zeros_like(spots)
    for corner in range(3):
        np.add.at(normals, faces[:, corner], across)
    rows = normals.reshape(-1, columns + 1, 3)
    rows[:, 0] = rows[:, -1] = rows[:, 0] + rows[:, -1]
    return normals / np.linalg.norm(normals, axis=1, keepdims=True)


def read_linen(pack):
    facts, read = pack
    spots = read("rests").reshape(-1, 3) * facts["offsetStep"]
    used = np.unique(read("index"))
    ids = used[read("kinds")[used] == LINEN]
    return ids, spots[ids]


def mend(pack, near, shape):
    """Стару манжету прибирає, нову дописує в кінець."""
    facts, read = pack
    widths = {"rests": 3, "boneIds": 4, "boneShares": 4, "normals": 3, "uvs": 2, "kinds": 1, "shades": 2}
    old = {name: read(name).reshape(-1, width) for name, width in widths.items()}
    faces = read("index").reshape(-1, 3).astype(int)
    kept = old["kinds"][:, 0] != LINEN
    made, index, start = [{name: rows[kept] for name, rows in old.items()}], [(np.cumsum(kept) - 1)[faces[kept[faces[:, 0]]]]], int(kept.sum())
    (ids, spots), near_rows = read_linen(near), {name: near[1](name).reshape(-1, widths[name]) for name in ("boneIds", "boneShares", "shades", "normals")}
    for side in (1, -1):
        mine = np.sign(spots[:, 0]) == side
        flipped, own = spots[mine] * [side, 1, 1], ids[mine]
        turn, reach, away = locate(flipped)
        ring = np.linalg.lstsq(list_ring_waves(turn), away - find_flare(turn, reach), rcond=None)[0]
        band = build_band(shape, ring)
        # Лице й виворіт манжети за міліметр одне від одного, а затінені по-різному: нормаль їх розводить.
        facing = near_rows["normals"][own] / 127 * [side, 1, 1]
        nearest = np.linalg.norm((band["spots"] + band["normals"] * 0.004)[:, None] - (flipped + facing * 0.004)[None], axis=2).argsort(1)[:, :8]
        count = len(band["spots"])
        made.append({
            "rests": quantize(band["spots"] * [side, 1, 1], facts["offsetStep"]), "normals": np.round(band["normals"] * [side, 1, 1] * 127).astype(np.int8),
            "uvs": np.round((band["uvs"] - facts["uvLow"]) / facts["uvSpan"] * 32767).astype(int), "kinds": np.full((count, 1), LINEN, np.uint8),
            "boneIds": near_rows["boneIds"][own[nearest[:, 0]]], "boneShares": near_rows["boneShares"][own[nearest[:, 0]]],
            "shades": np.round(near_rows["shades"][own[nearest]].mean(1)).astype(np.uint8),
        })
        index.append(band["faces"][:, ::side] + start)
        start += count
    arrays = {name: np.concatenate([part[name] for part in made]) for name in widths}
    arrays = {name: Steps(rows, widths[name]) if name in ("rests", "uvs") else rows.reshape(-1) for name, rows in arrays.items()}
    return {name: value for name, value in facts.items() if name != "arrays"}, {**arrays, "index": np.concatenate(index).reshape(-1).astype(np.uint16), "hides": Steps(read("hides"))}


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    packs = [read_pack(wear / f"bard-bracers-{level}.bin") for level in range(4)]
    for level, pack in enumerate(packs):
        print(level, write_pack(wear / f"bard-bracers-{level}.bin", *mend(pack, packs[0], SHAPES[level]))["bytes"], "байтів")
