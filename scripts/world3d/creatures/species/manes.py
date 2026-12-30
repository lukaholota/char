"""Мана: роздута сіра подоба людини з лисим черепом, роззявленим ротом і чорними кігтями. Кістяк і кінцівки дретча."""
import numpy as np

from fur import Coat
from pieces import HORN, SKIN, TOOTH, bend_cone, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander
from species.dretch import *  # noqa: F401,F403
from species.dretch import FACTS as DRETCH_FACTS

REST_GAPE = 33
EYE_AT, EYE_SIZE = np.array([0.048, 0.038, 0.098]), 0.014
MOUTH_AT = HEAD_AT + [0, -0.055, 0.115]
# Темні струпи по сірій шкірі: місце, розмір.
BLOTCHES = (
    ((0.030, 0.985, 0.190), 0.022), ((-0.062, 0.965, 0.170), 0.016), ((0.165, 0.775, 0.085), 0.034), ((0.205, 0.740, 0.060), 0.022),
    ((-0.085, 0.640, 0.175), 0.030), ((-0.120, 0.600, 0.165), 0.018), ((0.060, 0.500, 0.230), 0.026), ((-0.230, 0.760, 0.020), 0.036),
    ((0.320, 0.620, -0.010), 0.026), ((-0.385, 0.440, 0.050), 0.028), ((0.080, 0.780, -0.175), 0.040), ((-0.110, 0.620, -0.190), 0.034),
    ((0.200, 0.270, 0.130), 0.028),
)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.360, -0.030, 0.140, 0.110, 0.115, "hips"), (0, 0.450, -0.010, 0.190, 0.140, 0.180, "hips"), (0, 0.550, 0.000, 0.215, 0.160, 0.215, "loin"),
        (0, 0.660, -0.020, 0.235, 0.180, 0.180, "spine"), (0, 0.760, -0.030, 0.255, 0.180, 0.155, "chest"), (0, 0.835, 0.000, 0.170, 0.130, 0.105, "chest"),
    ], power=2.1), 0.03)
    # Горб за шиєю й обвислі складки: вона не мʼязиста, а набрякла.
    s.add(Lump((0.050, 0.815, -0.095), (0.150, 0.095, 0.105), "chest", turn(20, 0, -12)), 0.08)
    s.add(Lump((0.100, 0.685, 0.095), (0.115, 0.070, 0.070), "chest", turn(30, 14, -16)), 0.03)
    for height, deep, wide in ((0.585, 0.185, 0.150), (0.505, 0.180, 0.135)):
        s.add(Lump((0, height, deep - 0.030), (wide, 0.040, 0.055), "loin", turn(12)), 0.035)
    s.add(Loft([(0, 0.800, -0.010, 0.145, 0.120, 0.105, "chest"), (0, 0.845, 0.055, 0.100, 0.090, 0.085, "neck"), (0, 0.880, 0.115, 0.085, 0.075, 0.070, "head")], power=2.1), 0.05)


def sculpt_head(s: Sculpt):
    s.add(head_lump((0, 0.066, 0.008), (0.100, 0.110, 0.112), turn(-8)), 0.035)
    s.add(head_lump((0, 0.020, 0.062), (0.092, 0.070, 0.078)), 0.03)
    for side in (-1, 1):
        s.add(head_lump((side * 0.046, 0.066, 0.092), (0.048, 0.017, 0.030), turn(6, side * 20, side * 20)), 0.014)
        s.add(head_lump((side * 0.068, 0.004, 0.072), (0.030, 0.026, 0.034)), 0.018)
        s.add(head_lump((side * 0.108, 0.028, 0.000), (0.012, 0.034, 0.024), turn(-10, side * 16)), 0.008)
        s.cut(head_lump((side * EYE_AT[0], EYE_AT[1], EYE_AT[2] + 0.020), (0.026, 0.022, 0.026)), 0.012)
        s.cut(head_lump((side * 0.012, 0.004, 0.138), (0.007, 0.012, 0.016), turn(0, 0, side * 22)), 0.004)
    way, where = turn(JAW_OPEN), HEAD_AT + JAW_AT
    s.add(Loft([(0, -0.040, -0.020, 0.084, 0.030, 0.045, "jaw"), (0, -0.056, 0.055, 0.078, 0.020, 0.040, "jaw"), (0, -0.052, 0.118, 0.042, 0.020, 0.028, "jaw")], frame=way, origin=where, power=2.2), 0.028)
    # Рот: високий провал, а не щілина.
    s.cut(Lump(MOUTH_AT, (0.046, 0.066, 0.080), "head", turn(14)), 0.012)
    s.cut(Loft([(0, -0.030, 0.020, 0.040, 0.012, 0.014, "jaw"), (0, -0.034, 0.100, 0.030, 0.010, 0.012, "jaw")], frame=way, origin=where), 0.008)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_leg, sculpt_arm, sculpt_head):
        shape_part(s)
    return s


def dress(points, normals, shares, bones) -> Coat:
    """Мертвотно-сіра шкіра з темними струпами, запалими очницями й чорним нутром рота."""
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    speck, patch, blot = wander(points, 34, 3), wander(points, 9, 5), wander(points, 17, 8)
    ragged = points + np.stack([speck, patch, blot], 1) * 0.022
    scabs = np.clip(sum(np.exp(-(((ragged - spot) / size) ** 2).sum(1) ** 2) for spot, size in BLOTCHES), 0, 1)
    mouth = np.sqrt((((points - MOUTH_AT) / [0.052, 0.076, 0.090]) ** 2).sum(1))
    gullet = fade(-mouth, -1.15, -0.85) * has("head", "jaw", "neck")
    lips = fade(-mouth, -1.55, -1.20) * has("head", "jaw") * (1 - gullet)
    folded = np.stack([np.abs(points[:, 0]), points[:, 1], points[:, 2]], 1)
    socket = np.exp(-(((folded - HEAD_AT - EYE_AT) / 0.034) ** 2).sum(1) ** 2)
    ends = fade(has("hand", "toes"), 0.4, 1.0)
    pale = np.clip(fade(normals[:, 2] + patch * 0.6, 0.0, 0.9) * 0.55 + 0.15 * speck, 0, 1) * (1 - gullet)
    dark = np.clip(scabs * 0.55 + gullet + socket * 0.7 + ends * 0.30 + fade(blot, 0.25, 0.6) * 0.30 + fade(-normals[:, 1], 0.2, 0.9) * 0.25, 0, 1)
    warm = np.clip(scabs * 0.85 + lips * 0.9 + fade(patch + blot * 0.5, 0.35, 0.7) * 0.25, 0, 1) * (1 - gullet)
    dye = np.stack([pale, dark, warm, np.clip(0.50 + 0.10 * speck + 0.06 * patch - gullet * 0.35, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero + 0.4, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def build_pieces():
    paired = [round_eye(HEAD_AT + EYE_AT, EYE_SIZE, "head")]
    rng = np.random.default_rng(7)
    for x, y, z in ((0.009, -0.004, 0.142), (0.024, -0.010, 0.134), (0.037, -0.026, 0.120), (0.043, -0.048, 0.106)):
        long = rng.uniform(0.014, 0.030)
        paired.append(bend_cone(HEAD_AT + [x, y, z], HEAD_AT + [x * 0.9, y - long, z + 0.004], 0.0060, "head", TOOTH, sides=5, rings=3))
    for x, z, long in ((0.009, 0.112, 0.028), (0.024, 0.098, 0.016), (0.038, 0.072, 0.022)):
        paired.append(bend_cone(jaw_spot(x, -0.040, z), jaw_spot(x, -0.040 + long, z + 0.004), 0.0062, "jaw", TOOTH, sides=5, rings=3))
    for at in range(len(FINGERS)):
        _, middle, tip = find_finger(at)
        way = (tip - middle) / np.linalg.norm(tip - middle)
        paired.append(bend_cone(tip - way * 0.012, tip + way * 0.072 + [0, 0, 0.052], 0.0140, "hand.L", HORN, bow=(0, 0, 0.022), sides=7, rings=4))
    paired.append(bend_cone((0.340, 0.200, 0.143), (0.322, 0.138, 0.190), 0.0120, "hand.L", HORN, bow=(0, 0, 0.010), sides=7, rings=3))
    for side, long in TOES:
        root = np.array((0.198 + side * 1.35, 0.022, 0.070 + long))
        paired.append(bend_cone(root, root + [side * 0.3, -0.018, 0.040], 0.0110, "toes.L", HORN, bow=(0, 0.006, 0), sides=6, rings=3))
    return [*paired, *(mirror(piece) for piece in paired)]


FOCUSES = [((0, 0.87, 0.24), 0.20, 2.4), ((0.41, 0.24, 0.10), 0.13, 1.5), ((-0.41, 0.24, 0.10), 0.13, 1.5)]
FACTS = {**DRETCH_FACTS, "jawOpen": JAW_OPEN - REST_GAPE, "ears": []}
