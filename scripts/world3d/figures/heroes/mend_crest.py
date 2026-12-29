"""python mend_crest.py <public/world3d/figures/wear> — пряжка й меч паладина на рівні 2; іде перед mend_belt.

Спрощення зняло пряжку, а її запечена тінь лишилась плямою на шкірі; меч на високих грудях тонув у сонці.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import quantize, read_pack, write_pack
from mend_armhole import join, merge_near, scale_uvs
from mend_belt import BRASS, SUITS, find_belt
from mend_plate import find_pieces
from mend_rims import WIDTHS, read_rows

DYE = 0
BUCKLE_CELL, BUCKLE_WIDE, SWORD_LIFT = 0.022, 0.06, 0.0025


def find_buckle(rows, spots, faces):
    """Найвища латунна річ на поясі."""
    belt = find_belt(rows, spots, faces, SUITS["paladin-cuirass"])[1] & (rows["kinds"][faces[:, 0], 0] == BRASS)
    piece = find_pieces(spots, faces)[faces[:, 0]]
    return piece == max(np.unique(piece[belt]), key=lambda one: np.ptp(spots[faces[piece == one]][..., 1]))


def take_buckle(fine, facts):
    rows, spots, faces = read_rows(fine)
    used, links = np.unique(merge_near(spots, faces[find_buckle(rows, spots, faces)], BUCKLE_CELL), return_inverse=True)
    added = {name: rows[name][used] for name in WIDTHS}
    added["rests"] = quantize(spots[used], facts["offsetStep"])
    low, span = (np.array(fine[0][name]) for name in ("uvLow", "uvSpan"))
    added["uvs"] = scale_uvs(added["uvs"] / 32767 * span + low, facts)
    return added, links.reshape(-1, 3)


def clear_shadow(rows, spots, leather):
    """Тінь пряжки на рідкій сітці розтягнулася на півпояса."""
    front = leather[spots[leather, 2] > 0.1]
    shaded = front[np.abs(spots[front, 0]) < BUCKLE_WIDE]
    rows["shades"] = rows["shades"].copy()
    rows["shades"][shaded, 0] = np.maximum(rows["shades"][shaded, 0], np.median(rows["shades"][front, 0]))


def lift_sword(rows, spots, faces, facts):
    sword = np.unique(faces[rows["kinds"][faces[:, 0], 0] == DYE])
    sword = sword[(spots[sword, 1] > 1.15) & (spots[sword, 1] < 1.37) & (np.abs(spots[sword, 0]) < 0.04) & (spots[sword, 2] > 0.18)]
    spots[sword] += rows["normals"][sword] / 127 * SWORD_LIFT
    rows["rests"] = quantize(spots, facts["offsetStep"])
    return len(sword)


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    path = wear / "paladin-cuirass-2.bin"
    pack, fine = read_pack(path), read_pack(wear / "paladin-cuirass-1.bin")
    rows, spots, faces = read_rows(pack)
    clear_shadow(rows, spots, np.unique(faces[find_belt(rows, spots, faces, SUITS["paladin-cuirass"])[0]]))
    lifted = lift_sword(rows, spots, faces, pack[0])
    buckle = take_buckle(fine, pack[0])
    print("точок меча піднято", lifted, "| граней пряжки", len(buckle[1]), "|", write_pack(path, *join(pack, rows, faces, [buckle]))["bytes"], "байтів")
