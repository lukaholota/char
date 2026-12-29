"""python mend_doublet.py <public/world3d/figures/wear> — закриває діри на грудях і плечах дублета, які лишає спрощення на рівні 3.

Бракує кількох граней тканини; беремо ті самі місця з рівня 2.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import quantize, read_pack, write_pack
from mend_armhole import join, scale_uvs
from mend_rims import WIDTHS, read_rows

LOW, HIGH = np.array([-0.045, 1.275, 0.1]), np.array([0.075, 1.35, 0.3])
JACQUARD, LINEN = 1, 3
# Латка лежить трохи глибше, щоб ремінь лишався зверху.
DEEPER = np.array([0, 0, 0.006])
# Середини восьми граней жакарда на плечах і спині: більше не вміщає вага файла.
SHOULDERS = np.array([
    [-0.1513, 1.4772, 0.0824], [0.0937, 1.5056, 0.0643], [0.078, 1.3855, 0.1453], [0.1224, 1.5188, 0.0452],
    [-0.1185, 1.4165, -0.0919], [0.1817, 1.5188, 0.0236], [0.1146, 1.3968, -0.0934], [-0.1276, 1.5162, 0.0416],
])


def find_chest(kinds, middle):
    return np.flatnonzero(((middle > LOW) & (middle < HIGH)).all(1) & np.isin(kinds, [JACQUARD, LINEN]))


def find_shoulders(kinds, middle):
    jacquard = np.flatnonzero(kinds == JACQUARD)
    return jacquard[np.linalg.norm(middle[jacquard, None] - SHOULDERS, axis=2).argmin(0)]


def take_patch(fine, picked, deeper, facts):
    rows, spots, faces = fine
    used, links = np.unique(faces[picked], return_inverse=True)
    added = {name: rows[name][used] for name in WIDTHS}
    added["rests"] = quantize(spots[used] - deeper, facts["offsetStep"])
    added["uvs"] = scale_uvs(added["uvs"], facts)
    return added, links.reshape(-1, 3)


def mend(pack, fine):
    rows, _, faces = read_rows(pack)
    fine_rows, fine_spots, fine_faces = read_rows(fine)
    low, span = (np.array(fine[0][name]) for name in ("uvLow", "uvSpan"))
    fine_rows["uvs"] = fine_rows["uvs"] / 32767 * span + low
    kinds, middle = fine_rows["kinds"][fine_faces[:, 0], 0], fine_spots[fine_faces].mean(1)
    patches = [take_patch((fine_rows, fine_spots, fine_faces), picked, deeper, pack[0]) for picked, deeper in ((find_chest(kinds, middle), DEEPER), (find_shoulders(kinds, middle), 0))]
    print("додано граней", [len(links) for _, links in patches])
    return join(pack, rows, faces, patches)


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    path = wear / "bard-doublet-3.bin"
    print(write_pack(path, *mend(read_pack(path), read_pack(wear / "bard-doublet-2.bin")))["bytes"], "байтів")
