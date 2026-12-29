"""python tint_sabatons.py <тека wear> — після bind: рант і шви як підошва, щілини темною сталлю замість чорного.

У крої лишаються DARK і LEATHER: за ними export_lods.ts вирішує, що прибирати на рівнях.
"""
import sys
from pathlib import Path

import numpy as np
from binary_pack import Steps, read_pack, write_pack
from armour import MAIL
from parts import DARK, GUT, LEATHER, SOLE, STEEL

SLIT_LIGHT = (150, 150, 180, 195)
SLIT_SPREAD = 12


def tint(kinds, shades, level):
    kinds, shades = kinds.copy(), shades.reshape(-1, 2).copy()
    low, slit = SLIT_LIGHT[level], kinds == DARK
    shades[slit, 0] = shades[slit, 0].clip(low, low + SLIT_SPREAD)
    shades[slit, 1] = np.minimum(shades[slit, 1], 128)
    metal = np.isin(kinds, (STEEL, MAIL))
    shades[metal, 0] = np.maximum(shades[metal, 0], low)
    kinds[slit] = STEEL
    kinds[np.isin(kinds, (LEATHER, GUT))] = SOLE
    return kinds, shades.reshape(-1)


for level in range(4):
    path = Path(sys.argv[1]) / f"knight-sabatons-{level}.bin"
    facts, read = read_pack(path)
    before = {name: read(name) for name in facts["arrays"]}
    after = {**before, **dict(zip(("kinds", "shades"), tint(before["kinds"], before["shades"], level)))}
    write_pack(path, {key: value for key, value in facts.items() if key != "arrays"}, {name: Steps(value, facts["arrays"][name]["width"]) if facts["arrays"][name]["type"] == "steps" else value for name, value in after.items()})
    again = read_pack(path)[1]
    assert all(np.array_equal(again(name), value) for name, value in after.items())
    print(path.name, path.stat().st_size, np.unique(after["kinds"]))
