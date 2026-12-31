"""Білий ведмідь: ведмежі лапи й голова на довгій шиї, спина без горба з вищим крижем, горбоносий профіль, малі вуха, кошлата голова."""
import importlib.util

import numpy as np

from shapes import Loft, Lump, turn
from species.painting import fade, wander

found = importlib.util.find_spec("species.bear")
bear = importlib.util.module_from_spec(found)
found.loader.exec_module(bear)

bear.HEAD_AT, bear.JAW_OPEN = np.array([0, 0.768, 0.815]), 6
bear.EAR_AT = np.array([0.094, 0.090, -0.046])
shape_bear_nose, paint_bear = bear.sculpt_nose, bear.dress


def sculpt_trunk(s):
    s.add(Loft([
        (0, 0.750, -0.665, 0.110, 0.115, 0.145, "hips"), (0, 0.730, -0.520, 0.232, 0.230, 0.235, "hips"), (0, 0.705, -0.300, 0.212, 0.215, 0.235, "loin"),
        (0, 0.668, -0.050, 0.232, 0.232, 0.262, "spine"), (0, 0.660, 0.160, 0.245, 0.260, 0.282, "chest"), (0, 0.668, 0.320, 0.222, 0.245, 0.245, "chest"), (0, 0.685, 0.450, 0.158, 0.172, 0.178, "chest"),
    ], caps=(0.75, 0.7), power=2.2))
    s.add(Lump((0, 0.800, 0.190), (0.140, 0.105, 0.230), "chest", turn(6)), 0.12)
    s.add(Lump((0.095, 0.785, -0.480), (0.145, 0.170, 0.195), "hips"), 0.09)
    s.add(Lump((0, 0.520, -0.030), (0.185, 0.130, 0.300), "spine"), 0.12)
    s.add(Loft([
        (0, 0.690, 0.330, 0.178, 0.190, 0.215, "chest"), (0, 0.718, 0.500, 0.132, 0.135, 0.162, "neck1"), (0, 0.745, 0.660, 0.108, 0.100, 0.122, "neck2"), (0, 0.762, 0.805, 0.100, 0.085, 0.102, "head"),
    ], power=2.3), 0.07)


def sculpt_nose(s):
    shape_bear_nose(s)
    s.add(bear.head_lump((0, 0.020, 0.160), (0.046, 0.042, 0.095)), 0.040)


def sculpt_ear(s):
    middle = bear.in_head(bear.EAR_AT) + bear.EAR_WAY @ [0, 0.020, 0]
    s.add(Lump(middle, (0.044, 0.047, 0.025), "ear.L", bear.EAR_WAY), 0.022)
    s.cut(Lump(middle + bear.EAR_WAY @ [0, 0.005, 0.022], (0.025, 0.028, 0.016), "ear.L", bear.EAR_WAY), 0.008)


def dress(points, normals, shares, bones):
    """Біла шерсть без тіней зливається в пляму: черево, боки й низ ніг темніші, спина світліша."""
    coat = paint_bear(points, normals, shares, bones)
    under, low, top = fade(0.3 - normals[:, 1], 0.0, 1.0), fade(0.45 - points[:, 1], 0.0, 0.4), fade(normals[:, 1], 0.45, 0.95)
    coat.dye[:, 0] = np.clip(coat.dye[:, 0] + top * 0.35, 0, 1)
    coat.dye[:, 1] = np.clip(coat.dye[:, 1] + under * 0.22 + low * 0.16, 0, 1)
    coat.dye[:, 3] = np.clip(coat.dye[:, 3] - under * 0.09 + wander(points, 13, 11) * 0.09, 0, 1)
    return coat


bear.dress, bear.sculpt_trunk, bear.sculpt_nose, bear.sculpt_ear = dress, sculpt_trunk, sculpt_nose, sculpt_ear

MOVED = {
    "neck1": (0, 0.745, 0.42), "neck2": (0, 0.755, 0.62), "head": (0, 0.768, 0.800),
    "jaw": bear.in_head(bear.JAW_AT), "ear.L": bear.in_head(bear.EAR_AT),
}
bear.BONES = [(name, parent, MOVED.get(name, at)) for name, parent, at in bear.BONES]
bear.LONG = {**bear.LONG, "neck1": 0.064, "neck2": 0.056, "head": 0.052, "jaw": 0.028, "ear.L": 0.022, "chest": 0.064}
bear.FOCUSES = [((0, 0.73, 1.01), 0.25, 2.8), *bear.FOCUSES[1:]]
bear.FACTS = {**bear.FACTS, "jawOpen": bear.JAW_OPEN}

globals().update({name: value for name, value in vars(bear).items() if not name.startswith("_")})
