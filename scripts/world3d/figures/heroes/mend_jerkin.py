"""python mend_jerkin.py <public/world3d/figures/wear> — прибирає чорні плями на плечах жилета на рівнях 2 і 3.

Шкіра під накладкою плеча запечена чорною. На рівні 3 спрощення викидає накладку, на рівні 2 шкіра її проколює.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_rims import WIDTHS, read_rows

LEATHER, PAD, PAD_LOW = 7, 8, 1.36
OPEN, REACH, SUNK = 200, 0.02, 0.006


def read_pad(fine):
    rows, spots, _ = read_rows(fine)
    outer = (rows["kinds"][:, 0] == PAD) & (spots[:, 1] > PAD_LOW) & (rows["shades"][:, 0] > OPEN)
    return spots[outer], rows["shades"][outer], rows["normals"][outer]


def find_nearest(spots, among):
    away = np.linalg.norm(spots[:, None] - among[None], axis=2)
    return away.argmin(1), away.min(1)


def sink_leather(rows, spots, under, step):
    rows["rests"][under] = quantize(spots[under] - rows["normals"][under] / 127 * SUNK, step)


def restore_pad(rows, faces, under):
    covered = under[faces].sum(1) >= 2
    corners, links = np.unique(faces[covered], return_inverse=True)
    start = len(under)
    for name in rows:
        rows[name] = np.concatenate([rows[name], rows[name][corners]])
    rows["kinds"][start:] = PAD
    faces[covered] = links.reshape(-1, 3) + start
    print("накладка: граней", int(covered.sum()), "вершин", len(corners))


def mend(pack, pad, level):
    facts, read = pack
    rows, spots, faces = read_rows(pack)
    pad_spots, pad_shades, pad_normals = pad
    near, away = find_nearest(spots, pad_spots)
    faces_out = (rows["normals"].astype(int) * pad_normals[near]).sum(1) > 0
    under = (rows["kinds"][:, 0] == LEATHER) & (rows["shades"][:, 0] < OPEN) & (away < REACH) & faces_out
    rows = {name: values.copy() for name, values in rows.items()}
    rows["shades"][under] = pad_shades[near[under]]
    if level == 3:
        restore_pad(rows, faces, under)
    else:
        sink_leather(rows, spots, under, facts["offsetStep"])
    arrays = {name: Steps(values, WIDTHS[name]) if name in ("rests", "uvs") else values.reshape(-1) for name, values in rows.items()}
    arrays = {**arrays, "index": faces.reshape(-1).astype(read("index").dtype), "hides": Steps(read("hides"))}
    return {name: value for name, value in facts.items() if name != "arrays"}, {name: arrays[name] if name in arrays else read(name) for name in facts["arrays"]}


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    pad = read_pad(read_pack(wear / "ranger-jerkin-0.bin"))
    for level in (2, 3):
        path = wear / f"ranger-jerkin-{level}.bin"
        print(level, write_pack(path, *mend(read_pack(path), pad, level))["bytes"], "байтів")
