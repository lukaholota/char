"""Вовк. Одиниця — висота в холці; ніс дивиться на +Z."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, TOOTH, bend_cone, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import blend_table, fade, mix, wander

PLANS = {1: {"top": 13400, "cards": 1950, "wider": 1.62}}
HEAD_AT, HEAD_TILT, JAW_AT, JAW_OPEN = np.array([0, 1.040, 0.60]), 13, np.array([0, -0.035, 0.060]), 20
EYE_AT, EYE_SIZE = np.array([0.0515, 0.0215, 0.1455]), 0.0163
# Голова більша за ліплені числа, а морда за очима — коротша: інакше вовк виглядає трубкомордим.
HEAD_SIZE, MUZZLE_FROM, MUZZLE_LENGTH, EAR_SIZE = 1.14, 0.14, 0.77, np.array([1.3, 1.24, 1.3])
PAWS = ((0.107, 0.322, "forepaw.L", 1.08), (0.111, -0.470, "hindpaw.L", 0.98))
EAR_AT, EAR_WAY = np.array([0.066, 0.054, -0.006]), turn(HEAD_TILT - 18, 28, -21)


def squash_muzzle(z, length=MUZZLE_LENGTH):
    return np.minimum(z, MUZZLE_FROM) + np.maximum(z - MUZZLE_FROM, 0) * length


def shape_head(point):
    x, y, z = point
    return np.array([x, y, squash_muzzle(z)]) * HEAD_SIZE


def in_head(point):
    return turn(HEAD_TILT) @ shape_head(point) + HEAD_AT


def unshape_head(points):
    local = (points - HEAD_AT) @ turn(HEAD_TILT) / HEAD_SIZE
    local[:, 2] = squash_muzzle(local[:, 2], 1 / MUZZLE_LENGTH)
    return local


def in_jaw(point):
    sized = np.asarray(point, float) * HEAD_SIZE * [1, 1, MUZZLE_LENGTH + 0.04]
    return turn(HEAD_TILT + JAW_OPEN) @ sized + in_head(JAW_AT)


def head_lump(center, radii, frame=None):
    way = turn(HEAD_TILT)
    return Lump(in_head(center), np.asarray(radii) * HEAD_SIZE, "head", way if frame is None else way @ frame)


def head_loft(stations, **looks):
    shaped = [(*shape_head(row[:3]), *(np.array(row[3:6]) * HEAD_SIZE), row[6]) for row in stations]
    return Loft(shaped, frame=turn(HEAD_TILT), origin=HEAD_AT, **looks)


def jaw_loft(stations, **looks):
    sized = [(*(np.array(row[:3]) * HEAD_SIZE * [1, 1, MUZZLE_LENGTH + 0.04]), *(np.array(row[3:6]) * HEAD_SIZE), row[6]) for row in stations]
    return Loft(sized, frame=turn(HEAD_TILT + JAW_OPEN), origin=in_head(JAW_AT), **looks)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.845, -0.555, 0.065, 0.078, 0.095, "hips"), (0, 0.825, -0.44, 0.120, 0.142, 0.140, "hips"), (0, 0.800, -0.26, 0.104, 0.165, 0.150, "loin"),
        (0, 0.760, -0.04, 0.134, 0.190, 0.190, "spine"), (0, 0.755, 0.15, 0.146, 0.218, 0.232, "chest"), (0, 0.755, 0.30, 0.130, 0.215, 0.215, "chest"), (0, 0.765, 0.42, 0.110, 0.150, 0.170, "chest"),
    ], caps=(0.7, 0.7), power=2.15))
    s.add(Lump((0, 0.560, 0.24), (0.050, 0.050, 0.16), "chest"), 0.08)
    s.add(Lump((0, 0.925, 0.10), (0.070, 0.066, 0.27), "chest"), 0.10)
    s.add(Lump((0, 0.665, 0.385), (0.078, 0.120, 0.085), "chest", turn(-18)), 0.12)
    s.add(Loft([(0, 0.820, 0.24, 0.116, 0.175, 0.200, "chest"), (0, 0.892, 0.38, 0.126, 0.176, 0.212, "neck1"), (0, 0.965, 0.49, 0.118, 0.142, 0.176, "neck2"), (0, 1.030, 0.60, 0.108, 0.088, 0.128, "head")], power=2.4), 0.08)


def sculpt_foreleg(s: Sculpt):
    s.add(Lump((0.098, 0.80, 0.275), (0.066, 0.185, 0.100), "scapula.L", turn(33)), 0.09)
    s.add(Loft([(0.106, 0.700, 0.370, 0.050, 0.060, 0.065, "scapula.L"), (0.113, 0.63, 0.31, 0.054, 0.066, 0.075, "upperarm.L"), (0.114, 0.565, 0.245, 0.048, 0.058, 0.055, "forearm.L")]), 0.08)
    s.add(Lump((0.110, 0.655, 0.232), (0.050, 0.110, 0.078), "upperarm.L", turn(-18)), 0.07)
    s.add(Loft([
        (0.112, 0.580, 0.240, 0.046, 0.055, 0.050, "forearm.L"), (0.111, 0.490, 0.248, 0.0455, 0.053, 0.052, "forearm.L"), (0.108, 0.370, 0.262, 0.036, 0.039, 0.041, "forearm.L"),
        (0.106, 0.262, 0.274, 0.036, 0.037, 0.034, "pastern.L"), (0.106, 0.165, 0.278, 0.0320, 0.031, 0.032, "pastern.L"), (0.106, 0.085, 0.292, 0.038, 0.034, 0.037, "forepaw.L"),
    ]), 0.04)
    s.add(Lump((0.110, 0.572, 0.202), (0.023, 0.036, 0.024), "forearm.L"), 0.04)
    s.add(Lump((0.107, 0.235, 0.242), (0.012, 0.016, 0.012), "pastern.L"), 0.015)
    sculpt_paw(s, *PAWS[0])


def sculpt_hindleg(s: Sculpt):
    s.add(Loft([
        (0.078, 0.820, -0.425, 0.064, 0.120, 0.120, "hips"), (0.100, 0.690, -0.385, 0.070, 0.125, 0.130, "thigh.L"), (0.119, 0.545, -0.335, 0.060, 0.070, 0.085, "thigh.L"),
    ]), 0.06)
    s.add(Loft([
        (0.120, 0.560, -0.330, 0.052, 0.050, 0.066, "shank.L"), (0.120, 0.450, -0.405, 0.045, 0.050, 0.060, "shank.L"), (0.114, 0.335, -0.498, 0.0325, 0.036, 0.040, "shank.L"), (0.111, 0.275, -0.532, 0.034, 0.036, 0.034, "hock.L"),
        (0.110, 0.170, -0.515, 0.0305, 0.031, 0.032, "hock.L"), (0.110, 0.082, -0.500, 0.036, 0.033, 0.036, "hindpaw.L"),
    ]), 0.06)
    s.add(Lump((0.121, 0.580, -0.290), (0.036, 0.055, 0.036), "shank.L"), 0.07)
    s.add(Lump((0.114, 0.485, -0.425), (0.036, 0.125, 0.050), "shank.L", turn(-24)), 0.09)
    s.add(Lump((0.112, 0.300, -0.562), (0.019, 0.038, 0.022), "hock.L", turn(-16)), 0.03)
    sculpt_paw(s, *PAWS[1])


def sculpt_paw(s: Sculpt, x, z, bone, size):
    s.add(Lump((x, 0.040 * size, z - 0.004), (0.040 * size, 0.034 * size, 0.046 * size), bone), 0.03)
    for side, ahead, wide in ((-0.031, 0.026, 0.0155), (-0.0115, 0.047, 0.0165), (0.0115, 0.047, 0.0165), (0.031, 0.026, 0.0155)):
        s.add(Lump((x + side * size, 0.026 * size, z + ahead * size), (wide * size, 0.0235 * size, 0.031 * size), bone, turn(14, side * 420)), 0.007)
        s.add(Lump((x + side * size * 0.95, 0.040 * size, z + (ahead - 0.017) * size), (wide * 0.8 * size, 0.017 * size, 0.022 * size), bone), 0.012)


def sculpt_tail(s: Sculpt):
    s.add(Loft([
        (0, 0.880, -0.500, 0.045, 0.045, 0.050, "hips"), (0, 0.832, -0.618, 0.045, 0.042, 0.046, "tail1"), (0, 0.715, -0.695, 0.050, 0.048, 0.052, "tail2"),
        (0, 0.595, -0.735, 0.053, 0.052, 0.054, "tail3"), (0, 0.475, -0.755, 0.044, 0.042, 0.046, "tail4"), (0, 0.370, -0.765, 0.014, 0.014, 0.016, "tail5"),
    ]), 0.07)


def sculpt_head(s: Sculpt):
    s.add(head_loft([
        (0, -0.004, -0.05, 0.088, 0.076, 0.095, "head"), (0, 0.008, 0.03, 0.104, 0.090, 0.085, "head"), (0, 0.012, 0.085, 0.100, 0.092, 0.071, "head"), (0, 0.004, 0.130, 0.074, 0.074, 0.062, "head"),
        (0, -0.010, 0.166, 0.0560, 0.0470, 0.060, "head"), (0, -0.014, 0.200, 0.0520, 0.0460, 0.057, "head"), (0, -0.017, 0.249, 0.0500, 0.0470, 0.054, "head"), (0, -0.019, 0.297, 0.0440, 0.0440, 0.050, "head"), (0, -0.021, 0.330, 0.0350, 0.0390, 0.040, "head"),
    ], caps=(0.8, 0.7), power=2.2), 0.05)
    s.add(head_lump((0.074, -0.010, 0.086), (0.040, 0.034, 0.060), turn(4, -20)), 0.032)
    s.add(head_lump((0.068, -0.048, 0.035), (0.046, 0.064, 0.062)), 0.045)
    s.add(head_lump((0.037, 0.051, 0.119), (0.031, 0.021, 0.038), turn(26, 14, -22)), 0.020)
    s.cut(head_lump(EYE_AT + [0.004, 0, 0.003], (0.0215, 0.0112, 0.019), turn(0, 30, 26)), 0.010)
    s.add(head_lump(EYE_AT + [-0.002, 0.0145, 0.000], (0.0245, 0.0066, 0.0190), turn(14, 30, 28)), 0.007)
    s.add(head_lump(EYE_AT + [0.001, -0.0140, -0.001], (0.0215, 0.0050, 0.0180), turn(-10, 30, 24)), 0.006)
    sculpt_nose(s)
    sculpt_mouth(s)
    s.add(head_loft([(0.0500, -0.073, 0.100, 0.012, 0.016, 0.012, "head"), (0.0470, -0.064, 0.150, 0.0090, 0.022, 0.028, "head"), (0.0440, -0.052, 0.210, 0.0080, 0.020, 0.032, "head"), (0.0390, -0.054, 0.265, 0.0080, 0.020, 0.032, "head"), (0.0310, -0.052, 0.310, 0.0080, 0.018, 0.022, "head"), (0.0165, -0.047, 0.336, 0.0085, 0.014, 0.012, "head")]), 0.010)
    sculpt_ear(s)


def sculpt_nose(s: Sculpt):
    s.add(head_lump((0, 0.0005, 0.3430), (0.0300, 0.0235, 0.0200)), 0.009)
    s.add(head_lump((0.0190, -0.0050, 0.3440), (0.0150, 0.0160, 0.0160)), 0.005)
    s.cut(head_lump((0.0180, -0.0030, 0.3600), (0.0065, 0.0080, 0.0100), turn(0, 25, 20)), 0.004)
    s.cut(head_lump((0.0310, -0.0100, 0.3500), (0.0050, 0.0026, 0.0090), turn(0, 40)), 0.003)
    s.cut(head_lump((0, -0.0150, 0.3610), (0.0015, 0.0130, 0.0060)), 0.003)


def sculpt_mouth(s: Sculpt):
    s.cut(head_loft([(0, -0.074, 0.11, 0.040, 0.010, 0.020, "head"), (0, -0.077, 0.18, 0.044, 0.020, 0.030, "head"), (0, -0.080, 0.266, 0.046, 0.020, 0.05, "head"), (0, -0.081, 0.38, 0.033, 0.014, 0.06, "head")], power=3), 0.012)
    s.add(jaw_loft([(0, -0.030, -0.01, 0.062, 0.030, 0.058, "jaw"), (0, -0.034, 0.06, 0.054, 0.024, 0.054, "jaw"), (0, -0.036, 0.12, 0.045, 0.020, 0.048, "jaw"), (0, -0.036, 0.179, 0.038, 0.018, 0.042, "jaw"), (0, -0.035, 0.230, 0.029, 0.016, 0.033, "jaw")], power=2.4), 0.02)
    s.cut(jaw_loft([(0, -0.014, 0.09, 0.026, 0.012, 0.014, "jaw"), (0, -0.014, 0.170, 0.025, 0.012, 0.014, "jaw"), (0, -0.013, 0.221, 0.018, 0.010, 0.012, "jaw")]), 0.008)


def size_ear(stations):
    wide, tall, deep = EAR_SIZE * HEAD_SIZE
    return [(x * wide, y * tall, z * deep, across * wide, back * deep, front * deep, bone) for x, y, z, across, back, front, bone in stations]


def sculpt_ear(s: Sculpt):
    where = in_head(EAR_AT)
    s.add(Loft(size_ear([(0, -0.030, -0.006, 0.050, 0.036, 0.036, "ear.L"), (0, 0.016, -0.002, 0.050, 0.028, 0.026, "ear.L"), (0, 0.048, -0.002, 0.044, 0.0180, 0.0170, "ear.L"), (0, 0.076, -0.001, 0.0310, 0.0110, 0.0105, "ear.L"), (0, 0.098, 0.001, 0.0165, 0.0075, 0.0075, "ear.L"), (0, 0.112, 0.002, 0.0055, 0.0055, 0.0055, "ear.L")]), frame=EAR_WAY, origin=where), 0.034)
    s.cut(Loft(size_ear([(0, 0.012, 0.027, 0.024, 0.015, 0.015, "ear.L"), (0, 0.040, 0.020, 0.032, 0.0125, 0.0125, "ear.L"), (0, 0.062, 0.0135, 0.027, 0.0085, 0.0085, "ear.L"), (0, 0.079, 0.010, 0.016, 0.0050, 0.0050, "ear.L")]), frame=EAR_WAY, origin=where), 0.006)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_hindleg, sculpt_foreleg, sculpt_tail, sculpt_head):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.83, -0.42)), ("loin", "hips", (0, 0.84, -0.28)), ("spine", "loin", (0, 0.85, -0.08)), ("chest", "spine", (0, 0.85, 0.12)),
    ("neck1", "chest", (0, 0.86, 0.32)), ("neck2", "neck1", (0, 0.95, 0.46)), ("head", "neck2", (0, 1.045, 0.585)), ("jaw", "head", in_head(JAW_AT)), ("ear.L", "head", in_head(EAR_AT)),
    ("tail1", "hips", (0, 0.875, -0.56)), ("tail2", "tail1", (0, 0.805, -0.640)), ("tail3", "tail2", (0, 0.69, -0.700)), ("tail4", "tail3", (0, 0.57, -0.737)), ("tail5", "tail4", (0, 0.46, -0.757)),
    ("scapula.L", "chest", (0.090, 0.93, 0.20)), ("upperarm.L", "scapula.L", (0.110, 0.690, 0.385)), ("forearm.L", "upperarm.L", (0.112, 0.560, 0.232)), ("pastern.L", "forearm.L", (0.106, 0.262, 0.272)), ("forepaw.L", "pastern.L", (0.106, 0.075, 0.293)),
    ("thigh.L", "hips", (0.085, 0.79, -0.43)), ("shank.L", "thigh.L", (0.121, 0.565, -0.300)), ("hock.L", "shank.L", (0.112, 0.285, -0.540)), ("hindpaw.L", "hock.L", (0.110, 0.070, -0.500)),
]
COMB = {
    "hips": (0, -0.35, -1), "loin": (0, -0.22, -1), "spine": (0, -0.22, -1), "chest": (0, -0.35, -1), "neck1": (0, -0.62, -1), "neck2": (0, -0.70, -1), "head": (0, 0.24, -1), "jaw": (0, -0.12, -1), "ear.L": EAR_WAY @ [0, 1, 0],
    "tail1": (0, -0.6, -0.8), "tail2": (0, -0.9, -0.5), "tail3": (0, -1, -0.25), "tail4": (0, -1, -0.12), "tail5": (0, -1, -0.05),
    "scapula.L": (0, -0.75, -0.7), "upperarm.L": (0, -0.8, -0.65), "forearm.L": (0, -1, -0.22), "pastern.L": (0, -1, 0.02), "forepaw.L": (0, -0.35, 1),
    "thigh.L": (0, -0.8, -0.65), "shank.L": (0, -0.85, -0.6), "hock.L": (0, -1, 0.05), "hindpaw.L": (0, -0.35, 1),
}
LONG = {
    "hips": 0.080, "loin": 0.082, "spine": 0.088, "chest": 0.100, "neck1": 0.125, "neck2": 0.115, "head": 0.040, "jaw": 0.022, "ear.L": 0.024, "tail1": 0.10, "tail2": 0.14, "tail3": 0.15, "tail4": 0.14, "tail5": 0.13,
    "scapula.L": 0.090, "upperarm.L": 0.072, "forearm.L": 0.040, "pastern.L": 0.024, "forepaw.L": 0.017, "thigh.L": 0.085, "shank.L": 0.055, "hock.L": 0.026, "hindpaw.L": 0.017,
}


def dress(points, normals, shares, bones) -> Coat:
    """Зонарне забарвлення вовка: темний чепрак, світлі черево, щоки й ноги."""
    side, up, ahead = np.abs(points[:, 0]), points[:, 1], points[:, 2]
    local = unshape_head(points)
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    head, jaw, ear, tail = has("head"), has("jaw"), has("ear"), has("tail1", "tail2", "tail3", "tail4", "tail5")
    legs, trunk = has("forearm", "pastern", "forepaw", "shank", "hock", "hindpaw"), has("hips", "loin", "spine", "chest", "neck1", "neck2", "scapula", "upperarm", "thigh")
    speck, patch = wander(points, 23, 3), wander(points, 7, 5)
    facing = normals[:, 1]
    saddle = fade(facing + patch * 0.35 + speck * 0.15, 0.05, 0.75) * trunk
    under = fade(-facing + patch * 0.25, 0.05, 0.65) * trunk
    throat = fade(-normals[:, 1] * 0.6 + normals[:, 2] * 0.7 + patch * 0.2, 0.35, 0.8) * has("neck1", "neck2", "chest")
    muzzle, nose = fade(local[:, 2], 0.15, 0.20) * (head + jaw), fade(local[:, 2], 0.326, 0.333) * fade(local[:, 1], -0.029, -0.022) * head
    top = np.interp(local[:, 2], [0.085, 0.13, 0.166, 0.200, 0.249, 0.297, 0.330], [0.104, 0.078, 0.042, 0.034, 0.030, 0.025, 0.018])
    bridge = fade(local[:, 1] - top + speck * 0.003, -0.022, -0.005) * fade(local[:, 2], 0.14, 0.19) * head
    cheek = fade(-local[:, 1] + patch * 0.01 + speck * 0.004, 0.004, 0.048) * (head * fade(local[:, 2], -0.03, 0.05) + jaw)
    mask = fade(local[:, 1] + speck * 0.01, 0.045, 0.095) * head * (1 - muzzle * 0.45)
    spots_brow = np.exp(-(((local - [0, 0.052, 0.165]) * [0, 1, 1] + np.stack([side - 0.036, side * 0, side * 0], 1)) ** 2).sum(1) / 0.015**2) * head
    rims = np.exp(-(((np.stack([side, local[:, 1], local[:, 2]], 1) - EYE_AT) / 0.0235) ** 2).sum(1) ** 2) * head
    corner = np.exp(-(((np.stack([side, local[:, 1], local[:, 2]], 1) - [0.069, 0.030, 0.118]) / [0.013, 0.0085, 0.020]) ** 2).sum(1)) * head + np.exp(-(((np.stack([side, local[:, 1], local[:, 2]], 1) - [0.034, 0.010, 0.166]) / [0.010, 0.0075, 0.014]) ** 2).sum(1)) * head
    inside_ear = ear * fade((np.stack([normals[:, 0] * np.sign(points[:, 0]), normals[:, 1], normals[:, 2]], 1) @ EAR_WAY)[:, 2], 0.1, 0.6)
    in_shell = (np.stack([side, local[:, 1], local[:, 2]], 1) - EAR_AT) @ (turn(HEAD_TILT).T @ EAR_WAY) / EAR_SIZE
    hollow = inside_ear * np.exp(-(((in_shell[:, :2] - [0, 0.036]) / [0.017, 0.030]) ** 2).sum(1))
    tip = has("tail5") + has("tail4") * 0.35
    lip = fade(-local[:, 1], 0.068, 0.072) * fade(local[:, 2], 0.14, 0.19) * head * 0.7
    mouth = fade(-(normals * (points - in_head((0, -0.062, 0.2)))).sum(1), 0.0, 0.012) * fade(local[:, 2], 0.09, 0.13) * fade(0.040 - side, 0, 0.006) * np.clip(head + jaw, 0, 1)
    pads = fade(-facing, 0.75, 0.95) * fade(0.022 - up, 0, 0.012)
    inner = fade(-normals[:, 0] * np.sign(points[:, 0]) + patch * 0.3, -0.2, 0.6)
    stripe = has("forearm", "pastern") * fade(normals[:, 2] + speck * 0.3, 0.35, 0.95) * (1 - inner)
    pale = np.clip(under * 0.85 + throat * 0.6 + cheek * 0.85 + legs * (0.12 + 0.24 * inner) + spots_brow * 0.14 + inside_ear * 0.45 * (1 - hollow) + muzzle * (0.16 + 0.62 * fade(-local[:, 1] + speck * 0.006, 0.018, 0.052)) * (1 - bridge), 0, 1)
    dark = np.clip(saddle * 0.82 + mask * 0.52 * (1 - spots_brow * 0.2) + bridge * 0.62 + corner * 0.55 + tip * 0.9 + tail * fade(facing, 0.2, 0.9) * 0.6 + rims * 0.95 + ear * 0.68 * (1 - inside_ear) + stripe * 0.42 + legs * 0.10, 0, 1) * (1 - inside_ear * 0.6) + hollow * 0.7
    warm = np.clip(ear * 0.28 + legs * 0.20 * (1 - inner) + bridge * 0.20 + muzzle * 0.18 * fade(local[:, 1], -0.050, -0.015) + has("scapula", "neck1", "thigh") * 0.16 * (1 - saddle) + patch * 0.15, 0, 1)
    value = np.clip(0.5 + speck * 0.07 + patch * 0.05, 0, 1)
    bare = np.clip(nose + lip + mouth * 0.6 + pads + rims * 0.7, 0, 1)
    long = blend_table(LONG, shares, bones)
    ruff = has("neck1", "neck2") * fade(side, 0.02, 0.09) + has("chest") * fade(normals[:, 2], 0.2, 0.7)
    breeches = has("thigh", "hips") * fade(-normals[:, 2], 0.3, 0.9)
    belly = has("spine", "loin") * fade(-facing, 0.5, 0.9)
    cheeks = np.clip(head + has("neck2") * 0.7, 0, 1) * np.exp(-(((side - 0.092) / 0.055) ** 2 + ((local[:, 1] + 0.045) / 0.075) ** 2 + ((local[:, 2] + 0.005) / 0.055) ** 2))
    long = long * (1 + ruff * 0.55 + breeches * 0.35 + belly * 0.15 - has("chest") * fade(-facing, 0.4, 0.9) * 0.45) + cheeks * 0.085
    face = head * fade(local[:, 2] + np.maximum(0, side - 0.05) * -1.2, 0.01, 0.06)
    feather = has("forearm", "upperarm") * fade(-normals[:, 2], 0.2, 0.8)
    long = mix(long, 0.0135, np.clip(face, 0, 1)) + feather * 0.022
    lift = 0.16 + ruff * 0.10 + cheeks * 0.12 + tail * 0.13 + inside_ear * 0.1
    comb = blend_table(COMB, shares, bones)
    comb[:, 0] = np.sign(points[:, 0]) * (0.18 * head + cheeks * 0.7 + ruff * 0.12 + ear * 0.05)
    strand = np.where(long < 0.055, 2, np.where(speck > 0.35, 1, 0))
    wide = 0.011 + long * 0.55
    return Coat(np.stack([pale, dark, warm, value], 1), bare, comb, long, wide, lift, strand)


def build_pieces():
    way = lambda *point: in_head(point)
    low = lambda *point: in_jaw(point)
    paired = [
        round_eye(in_head(EYE_AT), EYE_SIZE * 1.1, "head"),
        bend_cone(way(0.0265, -0.050, 0.306), way(0.0275, -0.0830, 0.302), 0.0072, "head", TOOTH, bow=(0.002, 0, 0.005), sides=7, rings=4),
        bend_cone(low(0.0195, -0.026, 0.219), low(0.0205, 0.0040, 0.226), 0.0062, "jaw", TOOTH, bow=(0.001, 0, 0.004), sides=7, rings=4),
    ]
    paired += [bend_cone(way(x, -0.050, z), way(x, -0.050 - tall, z - 0.002), 0.0036, "head", TOOTH, sides=5, rings=2, flat=0.8) for x, z, tall in ((0.0042, 0.329, 0.011), (0.0122, 0.326, 0.012), (0.0205, 0.319, 0.014))]
    paired += [bend_cone(low(x, -0.024, z), low(x, -0.013, z + 0.002), 0.0032, "jaw", TOOTH, sides=5, rings=2) for x, z in ((0.0040, 0.238), (0.0110, 0.236), (0.0170, 0.230))]
    paired += [bend_cone(way(x, -0.050, z), way(x, -0.050 - tall, z - 0.003), tall * 0.55, "head", TOOTH, sides=5, rings=2, flat=0.45) for x, z, tall in ((0.0300, 0.279, 0.012), (0.0320, 0.252, 0.014), (0.0335, 0.226, 0.017), (0.0345, 0.196, 0.020), (0.0350, 0.166, 0.015))]
    paired += [bend_cone(low(x, -0.026, z), low(x, -0.026 + tall, z), tall * 0.55, "jaw", TOOTH, sides=5, rings=2, flat=0.45) for x, z, tall in ((0.0240, 0.195, 0.011), (0.0255, 0.171, 0.012), (0.0270, 0.146, 0.014), (0.0285, 0.118, 0.015), (0.0295, 0.090, 0.010))]
    for x, z, bone, size in PAWS:
        for side, ahead in ((-0.033, 0.052), (-0.0118, 0.074), (0.0118, 0.074), (0.033, 0.052)):
            root = np.array([x + side * size, 0.026 * size, z + ahead * size])
            paired.append(bend_cone(root, root + np.array([side * 0.10, -0.0175, 0.019]) * size, 0.0062 * size, bone, HORN, bow=(0, 0.004, 0), sides=6, rings=3))
    tongue = Sculpt().add(jaw_loft([(0, -0.030, 0.03, 0.022, 0.008, 0.012, "jaw"), (0, -0.022, 0.10, 0.020, 0.0065, 0.008, "jaw"), (0, -0.021, 0.155, 0.0195, 0.0055, 0.007, "jaw"), (0, -0.023, 0.202, 0.015, 0.0040, 0.005, "jaw")]))
    return [*paired, *(mirror(piece) for piece in paired), carve_piece(tongue, 0.004, 260, "jaw", GUM)]


SCALE, HAS_CARDS = 1.25, True
LOOSE = ("hips", "loin", "spine", "chest", "scapula.L", "scapula.R", "thigh.L", "thigh.R")
SOCKETS = {"wings": {"at": [0, 1.130, 0.190], "girth": 0.130}}
FOCUSES = [((0, 1.03, 0.75), 0.25, 2.8), ((0.107, 0.03, 0.34), 0.07, 1.5), ((-0.107, 0.03, 0.34), 0.07, 1.5)]
FACTS = {
    "family": "quadruped", "jawOpen": JAW_OPEN,
    "legs": [
        {"joints": ["upperarm.L", "forearm.L", "pastern.L", "forepaw.L"], "girdle": "scapula.L", "bend": -1}, {"joints": ["upperarm.R", "forearm.R", "pastern.R", "forepaw.R"], "girdle": "scapula.R", "bend": -1},
        {"joints": ["thigh.L", "shank.L", "hock.L", "hindpaw.L"], "bend": 1}, {"joints": ["thigh.R", "shank.R", "hock.R", "hindpaw.R"], "bend": 1},
    ],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck1", "neck2", "head"], "tail": ["tail1", "tail2", "tail3", "tail4", "tail5"], "ears": ["ear.L", "ear.R"],
}
