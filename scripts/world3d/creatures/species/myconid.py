"""Міконід: товста грибна ніжка з обличчям під широкою шапкою, короткі ноги-корені, трипалі руки. Зріст близько 1,6 одиниці."""
import numpy as np

from fur import Coat
from pieces import EYE, SKIN, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, place_box, turn
from species.painting import fade, mix, wander

CAP_AT, CAP_TILT = np.array([0, 1.385, -0.015]), turn(-9)
EYE_AT, EYE_SIZE, EYE_WAY = np.array([0.054, 1.262, 0.140]), 0.0120, (0.30, 0.02, 0.95)
# Пори-соти замість рота: ряд (висота, відступи від середини).
HOLES = [(np.array([x, y, z]), size) for y, z, size, across in ((1.214, 0.170, 0.0125, (0.0, 0.036)), (1.186, 0.176, 0.0150, (0.019, 0.055)), (1.156, 0.174, 0.0145, (0.0, 0.037)), (1.128, 0.163, 0.0110, (0.018,))) for x in across]
FINGERS = ((0.446, 0.052, 0.030), (0.464, 0.006, 0.033), (0.450, -0.038, 0.029))
TOES = (-44, -8, 26, 62)
# Надрізи краю (кут, глибина, ширина) й ямки зверху (кут, відступ, розмір) для правої й лівої половин.
NOTCHES = {1: ((24, 0.150, 5), (78, 0.075, 4), (116, 0.165, 6), (163, 0.085, 4)), -1: ((50, 0.170, 6), (96, 0.085, 4), (146, 0.140, 5))}
PITS = {1: ((20, 0.14, 0.042), (58, 0.28, 0.036), (112, 0.17, 0.034), (150, 0.30, 0.046), (92, 0.36, 0.024), (36, 0.36, 0.028)),
        -1: ((48, 0.19, 0.040), (100, 0.30, 0.038), (162, 0.14, 0.032), (130, 0.22, 0.026), (14, 0.31, 0.030), (76, 0.07, 0.030))}
BUDS = (((0.150, 1.082, -0.092), 40, 1.0), ((0.105, 1.040, -0.165), 14, 0.75), ((0.215, 1.068, -0.035), 55, 0.60))


class Bowl:
    """Шапка-чаша: край задертий, хвилястий і надірваний, зверху ямки, знизу пластинки. Боки різні."""

    bone = "head"

    def __init__(self, side):
        self.side = side

    def distance(self, x, y, z):
        f, y, z = CAP_TILT, y - CAP_AT[1], z - CAP_AT[2]
        x, y, z = (f[0, axis] * x + f[1, axis] * y + f[2, axis] * z for axis in range(3))
        x = np.abs(x)
        far, way = np.sqrt(x**2 + z**2), np.arctan2(x, z)
        edge = 0.452 + 0.010 * np.cos(13 * way)
        for angle, deep, wide in NOTCHES[self.side]:
            edge = edge - deep * np.exp(-((way - np.radians(angle)) / np.radians(wide)) ** 2)
        lift = 0.082 + 0.032 * np.cos(3 * way) + 0.018 * np.cos(7 * way) + 0.042 * np.sin(way) * np.sin(4 * way + 2.0 * self.side)
        rise = np.clip((far - 0.22) / (edge - 0.22), 0, 1.15)
        top = np.interp(far, (0, 0.05, 0.135, 0.24, 0.345, 0.42, 0.47), (0.232, 0.228, 0.205, 0.150, 0.088, 0.055, 0.050)) + lift * rise**2
        for angle, reach, size in PITS[self.side]:
            spot = np.radians(angle)
            top = top - size * 0.45 * np.exp(-(((x - reach * np.sin(spot)) ** 2 + (z - reach * np.cos(spot)) ** 2) / size**2) ** 2)
        gills = np.clip(np.cos(36 * way), 0, 1) * np.clip((far - 0.15) / 0.05, 0, 1) * np.clip((edge - 0.015 - far) / 0.04, 0, 1)
        bottom = np.interp(far, (0, 0.15, 0.30, 0.40, 0.47), (0.030, 0.024, -0.002, 0.004, 0.022)) + lift * rise**2 - 0.017 * gills
        thick = np.maximum(y - top, bottom - y) / np.sqrt(1 + (2 * lift * rise / (edge - 0.22)) ** 2)
        a, b, round_ = thick, far - edge, 0.013
        return np.minimum(np.maximum(a, b) + round_, 0) + np.hypot(np.maximum(a + round_, 0), np.maximum(b + round_, 0)) - round_

    def share_bones(self, points, bones):
        shares = np.zeros((len(points), len(bones)))
        shares[:, bones.index(self.bone)] = 1
        return shares

    def bounds(self):
        return place_box(np.array([-0.48, -0.04, -0.48]), np.array([0.48, 0.30, 0.48]), CAP_TILT, CAP_AT)


def sculpt_cap(s: Sculpt):
    for side in (1, -1):
        s.add(Bowl(side), 0.012, side=side)


def sculpt_stalk(s: Sculpt):
    s.add(Loft([
        (0, 0.450, 0.000, 0.130, 0.115, 0.115, "hips"), (0, 0.560, 0.005, 0.196, 0.170, 0.170, "hips"), (0, 0.700, 0.012, 0.208, 0.183, 0.172, "loin"),
        (0, 0.860, 0.005, 0.192, 0.164, 0.160, "spine"), (0, 1.010, 0.000, 0.208, 0.162, 0.168, "chest"), (0, 1.110, 0.000, 0.168, 0.135, 0.135, "chest"),
        (0, 1.190, 0.012, 0.140, 0.132, 0.125, "neck"), (0, 1.270, 0.022, 0.150, 0.142, 0.135, "head"), (0, 1.360, 0.018, 0.132, 0.125, 0.125, "head"),
    ], power=2.1), 0.04)
    s.add(Lump((0.170, 1.025, -0.010), (0.095, 0.082, 0.092), "chest"), 0.08)
    # Волокнисті жили вздовж ніжки.
    rows = ((0.520, 0.000, 0.170, "hips"), (0.700, 0.012, 0.198, "loin"), (0.860, 0.005, 0.182, "spine"), (1.000, 0.000, 0.190, "chest"))
    for angle, sway in ((12, 9), (48, -11), (86, 8), (128, -9), (166, 7)):
        path = []
        for at, (y, z, reach, bone) in enumerate(rows):
            way = np.radians(angle + sway * (-1) ** at)
            path.append((np.sin(way) * reach * 1.04, y, z + np.cos(way) * reach * 0.88, 0.021, 0.021, 0.021, bone))
        s.add(Loft(path), 0.016)
    # Трутовики полицями на плечах і спині.
    for spot, size, bone in (((0.215, 1.130, -0.050), 0.112, "chest"), ((0.255, 1.070, 0.012), 0.082, "chest"), ((0.090, 0.960, -0.160), 0.096, "chest"), ((0.130, 0.855, -0.162), 0.074, "spine")):
        s.add(Lump(spot, (size, size * 0.24, size * 0.85), bone, turn(-14, 0, -16)), 0.010)


def sculpt_veil(s: Sculpt):
    """Рваний комір на плечах, під бородою з пор."""
    s.add(Loft([(0, 1.130, 0.000, 0.146, 0.130, 0.132, "chest"), (0, 1.080, -0.004, 0.232, 0.186, 0.204, "chest"), (0, 1.030, -0.006, 0.282, 0.224, 0.254, "chest")], caps=(0.05, 0.02)), 0.016)
    for angle in range(0, 360, 24):
        way = turn(0, angle + 11 * np.sin(angle)) @ np.array([0, 0, 1.0])
        spot = way * [0.285, 0, 0.245] + [0, 1.020 + 0.012 * np.sin(angle * 2.3), 0]
        s.cut(Lump(spot, (0.038, 0.052 + 0.028 * np.sin(angle * 1.7), 0.038), "chest"), 0.008)


def sculpt_face(s: Sculpt):
    """Насуплені напливи над важкими повіками, нижче — вип'ячена морда в порах із мотуззям грибниці."""
    s.add(Lump((0, 1.186, 0.105), (0.092, 0.092, 0.066), "head"), 0.045)
    s.cut(Lump(EYE_AT + [0.002, 0.000, 0.012], (0.0260, 0.0160, 0.0270), "head", turn(0, 18, -14)), 0.016)
    s.add(Lump((0.058, 1.297, 0.122), (0.058, 0.019, 0.040), "head", turn(10, 16, 20)), 0.022)
    s.add(Lump(EYE_AT + [0.000, 0.0125, 0.001], (0.0240, 0.0085, 0.0160), "head", turn(0, 16, 12)), 0.006)
    s.add(Loft([(0, 1.335, 0.135, 0.016, 0.022, 0.022, "head"), (0, 1.270, 0.163, 0.013, 0.014, 0.014, "head"), (0, 1.238, 0.160, 0.018, 0.012, 0.012, "head")]), 0.018)
    for spot, size in HOLES:
        s.cut(Lump(spot, (size, size * 1.15, 0.030), "head"), 0.004)
    for x, z, end, thick in ((0.022, 0.150, 1.000, 0.017), (0.064, 0.130, 1.035, 0.015), (0.095, 0.100, 1.075, 0.013)):
        s.add(Loft([(x, 1.150, z, thick, thick, thick, "head"), (x * 1.12, (1.150 + end) / 2, z + 0.045, thick * 0.75, thick * 0.75, thick * 0.75, "head"), (x * 1.05, end - 0.03, z + 0.050, 0.004, 0.004, 0.004, "head")]), 0.010)


def sculpt_arm(s: Sculpt):
    s.add(Loft([
        (0.190, 1.050, -0.005, 0.080, 0.080, 0.080, "upperarm.L"), (0.285, 0.945, -0.012, 0.060, 0.062, 0.062, "upperarm.L"), (0.340, 0.815, -0.014, 0.052, 0.054, 0.054, "forearm.L"),
        (0.385, 0.700, 0.014, 0.070, 0.066, 0.068, "forearm.L"), (0.418, 0.590, 0.044, 0.056, 0.052, 0.054, "forearm.L"), (0.436, 0.535, 0.055, 0.048, 0.046, 0.046, "hand.L"),
    ]), 0.05)
    s.add(Lump((0.452, 0.500, 0.064), (0.052, 0.062, 0.072), "hand.L"), 0.03)
    for x, ahead, size in FINGERS:
        path = [(x, 0.480, 0.062 + ahead * 0.7, size), (x + 0.012, 0.392, 0.066 + ahead * 1.35, size * 0.74), (x - 0.006, 0.318, 0.078 + ahead * 1.55, size * 0.50), (x - 0.034, 0.268, 0.092 + ahead * 1.55, 0.006)]
        s.add(Loft([(px, py, pz, r, r, r, "hand.L") for px, py, pz, r in path]), 0.014)
    s.add(Loft([(0.425, 0.515, 0.098, 0.030, 0.030, 0.030, "hand.L"), (0.398, 0.478, 0.130, 0.027, 0.027, 0.027, "hand.L"), (0.382, 0.420, 0.150, 0.016, 0.016, 0.016, "hand.L"), (0.394, 0.370, 0.162, 0.005, 0.005, 0.005, "hand.L")]), 0.014)


def sculpt_leg(s: Sculpt):
    s.add(Loft([
        (0.098, 0.570, 0.000, 0.096, 0.100, 0.100, "thigh.L"), (0.136, 0.420, 0.008, 0.090, 0.092, 0.092, "thigh.L"), (0.156, 0.300, 0.014, 0.084, 0.086, 0.086, "shin.L"),
        (0.166, 0.170, -0.004, 0.096, 0.096, 0.092, "shin.L"), (0.170, 0.070, 0.000, 0.112, 0.110, 0.106, "foot.L"),
    ]), 0.07)
    for angle in TOES:
        way = turn(0, angle + 8) @ np.array([0, 0, 1.0])
        root = np.array([0.170, 0, 0.004])
        s.add(Loft([(*(root + way * far + [0, high, 0]), r, r * 0.8, r * 0.8, bone) for far, high, r, bone in ((0.040, 0.060, 0.054, "foot.L"), (0.130, 0.032, 0.034, "toes.L"), (0.222, 0.010, 0.008, "toes.L"))]), 0.03)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_cap, sculpt_stalk, sculpt_veil, sculpt_leg, sculpt_arm, sculpt_face):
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
    groove = fade(np.cos(around * 36), 0.1, 0.9)
    pits = np.zeros(len(up))
    for side, spots in PITS.items():
        for angle, reach, size in spots:
            spot = np.radians(angle)
            away = np.hypot(local[:, 0] - side * reach * np.sin(spot), local[:, 2] - reach * np.cos(spot))
            pits = np.maximum(pits, fade(-away, -size, -size * 0.45))
    socket = np.exp(-(((np.abs(points[:, 0:1]) - EYE_AT[0]) ** 2 + (points[:, 1:2] - EYE_AT[1]) ** 2 + (points[:, 2:3] - EYE_AT[2]) ** 2) / 0.034 ** 2))[:, 0]
    streak = wander(np.stack([around * 9, far * 1.5, high * 3], 1), 1.6, 21)
    edge = fade(far, 0.340, 0.430) * fade(high, -0.02, 0.02)
    pores = np.zeros(len(up))
    for spot, size in HOLES:
        pores = np.maximum(pores, fade(-np.linalg.norm((np.abs(points[:, 0:1]) * [1, 0, 0] + points * [0, 1, 1] - spot) * [1, 0.87, 0.45], axis=1), -size * 1.35, -size * 0.85))
    face = np.exp(-((points[:, 0] / 0.10) ** 2 + ((up - 1.200) / 0.10) ** 2 + ((points[:, 2] - 0.160) / 0.08) ** 2))
    body_angle = np.arctan2(points[:, 0], points[:, 2])
    grain = fade(np.cos(body_angle * 22 + patch * 5), 0.55, 0.95) * fade(1.10 - up, 0.0, 0.05)
    soil = fade(-up + patch * 0.07, -0.30, -0.04)
    pale = np.clip(0.14 + fibre * 0.40 + fade(points[:, 2], 0.05, 0.22) * 0.20 + face * 0.55, 0, 1) * (1 - pores)
    dark = np.clip(soil * 0.75 + fade(blot, 0.35, 0.65) * 0.35 + fade(-fibre, 0.25, 0.7) * 0.25 + grain * 0.45 + socket * 0.8 + pores, 0, 1)
    warm = np.clip(fade(blot + patch * 0.4, 0.15, 0.6) * 0.30 + face * 0.45, 0, 1) * (1 - pores)
    pale = np.where(top, np.clip(edge * 0.75 + fade(streak, 0.25, 0.7) * 0.30, 0, 1), np.where(under, 0.75 - 0.5 * groove, pale))
    dark = np.where(top, np.clip(fade(-streak, 0.1, 0.6) * 0.45 + fade(blot, 0.3, 0.7) * 0.30 + pits * 0.85, 0, 1), np.where(under, groove * 0.60, dark))
    warm = np.where(top, 1 - edge * 0.55, np.where(under, 0.20, warm))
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
