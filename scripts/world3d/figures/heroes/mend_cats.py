"""python mend_cats.py <public/world3d/figures> — низ котячої шиї на кожному рівні.

Котяча шия товща за людську, і на краю грудей лишався шов; тут її низ лягає на людську шкіру й заходить під неї.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_dragon import read_chest, read_skin, seat_coarse_edge, smooth_edge
from mend_rims import WIDTHS, read_rows

PELT = 21
HEADS = ("usual", "round", "flat", "long")


def mend(pack, skin, chest=None):
    facts, read = pack
    rows, spots, _ = read_rows(pack)
    low, moved, turned, _ = smooth_edge(rows, spots, skin, PELT)
    rows["rests"], rows["normals"] = rows["rests"].copy(), rows["normals"].copy()
    spots[low], rows["normals"][low] = moved, turned
    if chest is not None:
        seat_coarse_edge(rows, spots, chest, PELT)
    low = (rows["kinds"][:, 0] == PELT) & (spots[:, 1] < 0.64)
    rows["rests"][low] = quantize(spots[low], facts["offsetStep"])
    arrays = {name: Steps(rows[name], WIDTHS[name]) if name in ("rests", "uvs") else rows[name].reshape(-1) for name in WIDTHS}
    arrays = {**arrays, "index": read("index"), "hides": Steps(read("hides"))}
    return {name: value for name, value in facts.items() if name != "arrays"}, {**arrays, **{name: read(name) for name in facts["arrays"] if name not in arrays}}


if __name__ == "__main__":
    figures = Path(sys.argv[1])
    skin = read_skin(figures / "head/human-0.bin")
    for head in HEADS:
        for level in range(4):
            path = figures / f"wear/cat-head-{head}-{level}.bin"
            chest = read_chest(figures / f"head/human-{level}.bin") if level else None
            print(head, level, write_pack(path, *mend(read_pack(path), skin, chest))["bytes"], "байтів")
