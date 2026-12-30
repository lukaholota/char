"""Лютий вовк: той самий кістяк, але з горбом плечей, товщими лапами й кудлатою темною гривою."""
import numpy as np

from shapes import Lump, turn
from species import wolf
from species.painting import fade, wander
from species.wolf import *  # noqa: F401,F403

MANE_BONES = ("neck1", "neck2", "chest", "scapula", "spine")


def sculpt_body():
    s = wolf.sculpt_body()
    s.add(Lump((0, 0.915, 0.19), (0.150, 0.150, 0.250), "chest", turn(8)), 0.14)
    s.add(Lump((0, 0.935, 0.40), (0.135, 0.150, 0.170), "neck1", turn(-30)), 0.12)
    s.add(Lump((0, 0.710, 0.270), (0.150, 0.170, 0.170), "chest"), 0.12)
    s.add(Lump((0.112, 0.740, 0.270), (0.080, 0.140, 0.105), "scapula.L", turn(24)), 0.08)
    s.add(Lump((0.114, 0.630, 0.260), (0.068, 0.120, 0.082), "upperarm.L", turn(-12)), 0.06)
    s.add(Lump((0.111, 0.465, 0.250), (0.056, 0.130, 0.062), "forearm.L"), 0.05)
    s.add(Lump((0.104, 0.660, -0.385), (0.074, 0.135, 0.135), "thigh.L"), 0.07)
    return s


def dress(points, normals, shares, bones):
    coat = wolf.dress(points, normals, shares, bones)
    owned = sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in MANE_BONES)
    mane = owned * fade(points[:, 1] + wander(points, 17, 9) * 0.05, 0.72, 1.02)
    streak = wander(points, 41, 4)
    coat.long = coat.long * (1 + mane * 0.7)
    coat.wide = 0.011 + coat.long * 0.55
    coat.lift = coat.lift + mane * 0.04
    pale, dark, warm, value = coat.dye.T
    coat.dye = np.stack([pale * (1 - mane * 0.3), np.clip(dark + mane * (0.16 + 0.1 * streak), 0, 1), warm, np.clip(value + mane * streak * 0.09, 0, 1)], 1)
    coat.strand = np.where(coat.long < 0.055, 2, coat.strand)
    return coat
