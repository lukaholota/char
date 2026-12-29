"""python mend_plate.py <public/world3d/figures/wear> <річ…> — лати лицаря й паладина на кожному рівні.

Кольчужна підкладка кінчається всередині сталевого коміра, а не ріже горло над ним; кольчуга в проймі не чорніє.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, read_pack, write_pack

MAIL = 16
LINING_TOP, ARMHOLE_LIGHT = 1.515, 140


def find_pieces(spots, faces):
    """Номер зв'язного клаптя для кожної вершини; шви складаємо за місцем."""
    _, place = np.unique(np.round(spots * 2e4).astype(int), axis=0, return_inverse=True)
    place = place.reshape(-1)
    piece = np.arange(place.max() + 1)
    while True:
        lowest, following = piece[place[faces]].min(1), piece.copy()
        for corner in range(3):
            np.minimum.at(following, place[faces[:, corner]], lowest)
        following = following[following]
        if (following == piece).all():
            return piece[place]
        piece = following


def find_lining(spots, faces, kinds):
    """Кольчужні клапті навколо шиї, чий верх стирчить над стійкою горжета."""
    piece = find_pieces(spots, faces)
    near = (kinds == MAIL) & (np.hypot(spots[:, 0], spots[:, 2] - 0.01) < 0.1) & (spots[:, 1] > 1.46)
    tall = [one for one in np.unique(piece[near]) if 1.545 < spots[near & (piece == one), 1].max() < 1.56 and np.ptp(spots[near & (piece == one), 0]) > 0.08]
    return near & np.isin(piece, tall)


def light_armhole(shades, spots, kinds):
    side = np.abs(spots[:, 0])
    dim = (kinds == MAIL) & (side > 0.1) & (side < 0.215) & (spots[:, 1] > 1.2) & (spots[:, 1] < 1.47)
    shades = shades.copy()
    shades[dim, 0] = np.maximum(shades[dim, 0], ARMHOLE_LIGHT)
    return shades


def mend(pack):
    facts, read = pack
    spots, kinds = read("rests").reshape(-1, 3) * facts["offsetStep"], read("kinds").reshape(-1)
    faces = read("index").reshape(-1, 3).astype(int)
    lining = find_lining(spots, faces, kinds)
    inside_collar = lining[faces].all(1) & (spots[faces, 1].max(1) > LINING_TOP)
    print("прибрано граней підкладки", int(inside_collar.sum()))
    widths = {"rests": 3, "uvs": 2, "hides": 1}
    arrays = {name: Steps(read(name), widths[name]) if name in widths else read(name) for name in facts["arrays"]}
    arrays["index"] = faces[~inside_collar].reshape(-1).astype(read("index").dtype)
    arrays["shades"] = light_armhole(read("shades").reshape(-1, 2), spots, kinds).reshape(-1)
    return {name: value for name, value in facts.items() if name != "arrays"}, arrays


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    for suit in sys.argv[2:]:
        for path in sorted(wear.glob(f"{suit}-[0-3].bin")):
            print(path.stem, write_pack(path, *mend(read_pack(path)))["bytes"], "байтів")
