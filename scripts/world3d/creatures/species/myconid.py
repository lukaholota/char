"""Міконід: товста грибна ніжка з обличчям під широкою шапкою, короткі ноги-корені, трипалі руки. Зріст близько 1,6 одиниці."""
import numpy as np

from fur import Coat
from pieces import EYE, SKIN, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, mix, wander

CAP_AT, CAP_TILT = np.array([0, 1.385, -0.015]), turn(-9)
EYE_AT, EYE_SIZE, EYE_WAY = np.array([0.052, 1.250, 0.141]), 0.0130, (0.30, 0.02, 0.95)
FINGERS = ((0.446, 0.052, 0.030), (0.464, 0.006, 0.033), (0.450, -0.038, 0.029))
TOES = (-44, -8, 26, 62)
BUDS = (((0.185, 1.098, -0.100), 40, 1.0), ((0.105, 1.040, -0.165), 14, 0.75), ((0.230, 1.072, -0.035), 55, 0.60))


def sculpt_stalk(s: Sculpt):
    s.add(Loft([
        (0, 0.450, 0.000, 0.130, 0.115, 0.115, "hips"), (0, 0.560, 0.005, 0.196, 0.170, 0.170, "hips"), (0, 0.700, 0.012, 0.208, 0.183, 0.172, "loin"),
        (0, 0.860, 0.005, 0.192, 0.164, 0.160, "spine"), (0, 1.010, 0.000, 0.208, 0.162, 0.168, "chest"), (0, 1.110, 0.000, 0.168, 0.135, 0.135, "chest"),
        (0, 1.190, 0.012, 0.140, 0.132, 0.125, "neck"), (0, 1.270, 0.022, 0.150, 0.142, 0.135, "head"), (0, 1.360, 0.018, 0.132, 0.125, 0.125, "head"),
    ], power=2.1), 0.04)
    s.add(Lump((0.170, 1.025, -0.010), (0.095, 0.082, 0.092), "chest"), 0.08)


def sculpt_veil(s: Sculpt):
    """Рване кільце на ніжці під підборіддям, як у мухомора."""
    s.add(Loft([(0, 1.188, 0.004, 0.142, 0.134, 0.130, "neck"), (0, 1.152, 0.002, 0.196, 0.180, 0.184, "neck"), (0, 1.118, 0.000, 0.246, 0.214, 0.232, "chest")], caps=(0.05, 0.02)), 0.014)
    for angle in range(0, 360, 30):
        way = turn(0, angle + 9 * np.sin(angle)) @ np.array([0, 0, 1.0])
        spot = way * [0.250, 0, 0.220] + [0, 1.108 - 0.010 * np.sin(angle * 2.3), 0]
        s.cut(Lump(spot, (0.040, 0.034 + 0.014 * np.sin(angle * 1.7), 0.040), "chest"), 0.008)


def sculpt_face(s: Sculpt):
    """Обличчя майже гладке: дві глибокі очниці під м’яким напливом."""
    s.add(Lump((0, 1.306, 0.098), (0.105, 0.036, 0.058), "head", turn(12)), 0.060)
    s.cut(Lump(EYE_AT + [0.002, 0.002, 0.012], (0.0250, 0.0230, 0.0280), "head", turn(0, 18, -10)), 0.024)


def sculpt_cap(s: Sculpt):
    at = lambda y, z=0.0: CAP_AT + CAP_TILT @ np.array([0, y, z])
    s.add(Loft([
        (*at(-0.012), 0.400, 0.385, 0.385, "head"), (*at(0.018), 0.455, 0.440, 0.440, "head"), (*at(0.075), 0.405, 0.390, 0.390, "head"),
        (*at(0.140), 0.285, 0.275, 0.275, "head"), (*at(0.190), 0.140, 0.135, 0.135, "head"), (*at(0.212), 0.040, 0.040, 0.040, "head"),
    ], caps=(0.05, 0.4)), 0.01)
    for angle, far, high, size in ((35, 0.22, 0.160, 0.068), (138, 0.31, 0.112, 0.062), (232, 0.18, 0.176, 0.078), (298, 0.33, 0.095, 0.050), (72, 0.36, 0.088, 0.044)):
        spot = CAP_AT + CAP_TILT @ (turn(0, angle) @ np.array([0, high, far]))
        s.add(Lump((abs(spot[0]), spot[1], spot[2]), (size, size * 0.5, size), "head", CAP_TILT), 0.04, side=int(np.sign(spot[0])))
    s.cut(Lump(at(-0.078), (0.385, 0.100, 0.372), "head", CAP_TILT), 0.012)


def sculpt_gills(s: Sculpt):
    for angle in range(0, 360, 12):
        way = CAP_TILT @ turn(0, angle)
        s.cut(Loft([(*(CAP_AT + way @ np.array([0, y, z])), wide, 0.026, 0.026, "head") for y, z, wide in ((0.014, 0.150, 0.007), (0.012, 0.280, 0.0095), (-0.012, 0.420, 0.0090))]), 0.004)


def sculpt_arm(s: Sculpt):
    s.add(Loft([
        (0.190, 1.050, -0.005, 0.080, 0.080, 0.080, "upperarm.L"), (0.285, 0.945, -0.012, 0.060, 0.062, 0.062, "upperarm.L"), (0.340, 0.815, -0.014, 0.052, 0.054, 0.054, "forearm.L"),
        (0.385, 0.700, 0.014, 0.070, 0.066, 0.068, "forearm.L"), (0.418, 0.590, 0.044, 0.056, 0.052, 0.054, "forearm.L"), (0.436, 0.535, 0.055, 0.048, 0.046, 0.046, "hand.L"),
    ]), 0.05)
    s.add(Lump((0.452, 0.500, 0.064), (0.052, 0.062, 0.072), "hand.L"), 0.03)
    for x, ahead, size in FINGERS:
        path = [(x, 0.480, 0.062 + ahead * 0.7, size), (x + 0.006, 0.420, 0.064 + ahead * 1.15, size * 0.86), (x - 0.008, 0.372, 0.066 + ahead * 1.3, size * 0.72)]
        s.add(Loft([(px, py, pz, r, r, r, "hand.L") for px, py, pz, r in path]), 0.014)
    s.add(Loft([(0.425, 0.515, 0.098, 0.030, 0.030, 0.030, "hand.L"), (0.398, 0.478, 0.130, 0.027, 0.027, 0.027, "hand.L"), (0.386, 0.438, 0.138, 0.021, 0.021, 0.021, "hand.L")]), 0.014)


def sculpt_leg(s: Sculpt):
    s.add(Loft([
        (0.098, 0.570, 0.000, 0.096, 0.100, 0.100, "thigh.L"), (0.136, 0.420, 0.008, 0.090, 0.092, 0.092, "thigh.L"), (0.156, 0.300, 0.014, 0.084, 0.086, 0.086, "shin.L"),
        (0.166, 0.170, -0.004, 0.096, 0.096, 0.092, "shin.L"), (0.170, 0.070, 0.000, 0.112, 0.110, 0.106, "foot.L"),
    ]), 0.07)
    for angle in TOES:
        way = turn(0, angle + 8) @ np.array([0, 0, 1.0])
        root = np.array([0.170, 0, 0.004])
        s.add(Loft([(*(root + way * far + [0, high, 0]), r, r * 0.8, r * 0.8, bone) for far, high, r, bone in ((0.040, 0.060, 0.056, "foot.L"), (0.115, 0.034, 0.038, "toes.L"), (0.172, 0.018, 0.020, "toes.L"))]), 0.03)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_cap, sculpt_gills, sculpt_stalk, sculpt_veil, sculpt_leg, sculpt_arm, sculpt_face):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.560, -0.010)), ("loin", "hips", (0, 0.690, -0.020)), ("spine", "loin", (0, 0.830, -0.025)), ("chest", "spine", (0, 0.970, -0.025)),
    ("neck", "chest", (0, 1.150, 0.000)), ("head", "neck", (0, 1.235, 0.020)),
    ("upperarm.L", "chest", (0.205, 1.045, -0.008)), ("forearm.L", "upperarm.L", (0.340, 0.815, -0.016)), ("hand.L", "forearm.L", (0.436, 0.536, 0.054)),
    ("thigh.L", "hips", (0.112, 0.540, 0.000)), ("shin.L", "thigh.L", (0.156, 0.300, 0.026)), ("foot.L", "shin.L", (0.168, 0.095, -0.004)), ("toes.L", "foot.L", (0.172, 0.032, 0.100)),
]


def find_matter(points):
    return np.full(len(points), SKIN)


def find_cap(points):
    """Місце відносно шапки: відстань від осі, висота над краєм і чи це сама шапка."""
    local = (points - CAP_AT) @ CAP_TILT
    far, high = np.hypot(local[:, 0], local[:, 2]), local[:, 1]
    is_cap = (high > -0.040) & ((far > 0.165) | (high > 0.030))
    return local, far, high, is_cap


def dress(points, normals, shares, bones) -> Coat:
    """Шапка теплого тону з блідими крапками, пластинки світлі з темними борозенками, ніжка з поздовжніми волокнами."""
    up = points[:, 1]
    local, far, high, is_cap = find_cap(points)
    speck, patch, blot = wander(points, 24, 3), wander(points, 6, 5), wander(points, 13, 8)
    fibre = wander(points * [1, 0.12, 1], 46, 11)
    top = is_cap & (normals @ CAP_TILT[:, 1] > -0.15)
    under = is_cap & ~top
    around = np.arctan2(local[:, 0], local[:, 2])
    groove = fade(np.cos(around * 30), 0.1, 0.9)
    socket = np.exp(-(((np.abs(points[:, 0:1]) - EYE_AT[0]) ** 2 + (points[:, 1:2] - EYE_AT[1]) ** 2 + (points[:, 2:3] - EYE_AT[2]) ** 2) / 0.034 ** 2))[:, 0]
    spots = fade(wander(points, 34, 21), 0.34, 0.52) * fade(high, 0.02, 0.07)
    soil = fade(-up + patch * 0.07, -0.30, -0.04)
    pale = np.clip(0.18 + fibre * 0.35 + fade(points[:, 2], 0.05, 0.22) * 0.25, 0, 1)
    dark = np.clip(soil * 0.75 + fade(blot, 0.35, 0.65) * 0.30 + fade(-fibre, 0.25, 0.7) * 0.22 + socket * 0.7, 0, 1)
    warm = np.clip(fade(blot + patch * 0.4, 0.15, 0.6) * 0.30, 0, 1)
    pale = np.where(top, spots * 0.9, np.where(under, 0.75 - 0.5 * groove, pale))
    dark = np.where(top, fade(far, 0.30, 0.45) * 0.35 + fade(blot, 0.3, 0.7) * 0.18, np.where(under, groove * 0.55, dark))
    warm = np.where(top, 1 - spots * 0.75, np.where(under, 0.20, warm))
    zero = np.zeros(len(up))
    dye = np.stack([pale, dark, warm, np.clip(0.5 + 0.06 * speck + 0.05 * patch, 0, 1)], 1)
    return Coat(dye, zero, np.tile([0.0, -1, 0], (len(up), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(up), int))


def build_bud(at, lean, size):
    """Молодий грибок, що росте з плеча."""
    frame = turn(-18, lean, -lean * 0.8)
    place = lambda y: np.asarray(at) + frame @ np.array([0, y * size, 0])
    s = Sculpt(is_mirrored=False)
    s.add(Loft([(*place(y), r * size, r * size, r * size, "chest") for y, r in ((-0.048, 0.034), (0.050, 0.026), (0.095, 0.028))]), 0.004)
    s.add(Lump(place(0.108), (0.068 * size, 0.040 * size, 0.068 * size), "chest", frame), 0.008)
    s.cut(Lump(place(0.078), (0.060 * size, 0.026 * size, 0.060 * size), "chest", frame), 0.004)
    bud = carve_piece(s, 0.004, int(520 * size), "chest", SKIN, detail=1)
    is_cap = (bud.spots - place(0.090)) @ frame[:, 1] > 0
    bud.dye = np.where(is_cap[:, None], [0.0, 0.15, 1.0, 0.55], [0.45, 0.0, 0.1, 0.55])
    return bud


def build_pieces():
    eye = round_eye(EYE_AT, EYE_SIZE, "head")
    assert eye.matter == EYE
    buds = [build_bud(*bud) for bud in BUDS]
    return [eye, mirror(eye), *buds, mirror(buds[1])]


SCALE, HAS_CARDS, SMOOTH_ROUNDS, KEEPS_KIN = 1.12, False, 14, True
FOCUSES = [((0, 1.25, 0.18), 0.16, 2.5), ((0.45, 0.45, 0.10), 0.11, 1.5), ((-0.45, 0.45, 0.10), 0.11, 1.5)]
VIEWS = [(90, 0, (0, .82, 0), 2.0), (40, 8, (0, .82, 0), 2.0), (0, 2, (0, .82, 0), 2.0), (160, 15, (0, .82, 0), 2.0)]
HEAD_VIEWS = [(90, 0, (0, 1.3, .1), .6), (35, 6, (0, 1.3, .1), .6), (0, 0, (0, 1.3, .1), .6), (60, -15, (0, 1.3, .1), .6)]
FACTS = {
    "family": "biped", "jawOpen": 0, "legs": [{"joints": [f"{name}.{side}" for name in ("thigh", "shin", "foot", "toes")]} for side in "LR"], "arms": [[f"{name}.{side}" for name in ("upperarm", "forearm", "hand")] for side in "LR"],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck", "head"], "tail": [], "ears": [],
}
