"""Гігантський щур. Одиниця — трохи більше за пів довжини тулуба; ніс дивиться на +Z."""
import numpy as np

from fur import Coat
from pieces import HORN, bend_cone, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import blend_table, fade, mix, wander

PLANS = {0: {"top": 26000, "body": 12500, "cards": 3400}, 1: {"top": 9000, "body": 4000, "cards": 1000, "wider": 1.7}, 2: {"top": 3000, "body": 1900, "cards": 420}}
HEAD_AT, HEAD_TILT, JAW_AT, JAW_OPEN = np.array([0, 0.440, 0.52]), 17, np.array([0, -0.050, 0.085]), 9
EYE_AT, EYE_SIZE = np.array([0.0660, 0.0330, 0.1650]), 0.0170
EAR_AT, EAR_WAY = np.array([0.072, 0.066, 0.020]), turn(HEAD_TILT - 46, 30, -34)
# Великі круглі вуха й тупий ніс читалися мультяшним мишеням, а не гігантським щуром.
EAR_SIZE = 0.76
FOREPAW, HINDPAW = (0.130, 0.300), (0.172, -0.270)
FINGERS = ((-0.026, 0.040), (-0.009, 0.056), (0.010, 0.054), (0.027, 0.036))


def snout(z):
    """Усе перед очима трохи стиснуте вздовж."""
    return z if z <= 0.14 else 0.14 + (z - 0.14) * 0.72


def in_head(point):
    return turn(HEAD_TILT) @ np.asarray(point, float) + HEAD_AT


def head_lump(center, radii, frame=None):
    way = turn(HEAD_TILT)
    return Lump(in_head(center), radii, "head", way if frame is None else way @ frame)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.300, -0.640, 0.085, 0.085, 0.090, "hips"), (0, 0.345, -0.520, 0.190, 0.205, 0.190, "hips"), (0, 0.392, -0.320, 0.238, 0.300, 0.238, "loin"),
        (0, 0.390, -0.080, 0.218, 0.272, 0.228, "spine"), (0, 0.370, 0.130, 0.190, 0.208, 0.205, "chest"), (0, 0.375, 0.290, 0.158, 0.172, 0.172, "chest"), (0, 0.392, 0.400, 0.124, 0.138, 0.136, "chest"),
    ], caps=(0.7, 0.7), power=2.15))
    s.add(Loft([(0, 0.395, 0.24, 0.150, 0.168, 0.160, "chest"), (0, 0.412, 0.36, 0.128, 0.146, 0.138, "neck1"), (0, 0.430, 0.45, 0.112, 0.122, 0.118, "neck2"), (0, 0.440, 0.53, 0.092, 0.088, 0.092, "head")], power=2.2), 0.06)


def sculpt_foreleg(s: Sculpt):
    x, z = FOREPAW
    s.add(Lump((0.108, 0.385, 0.235), (0.056, 0.115, 0.080), "scapula.L", turn(24)), 0.07)
    s.add(Loft([(0.115, 0.345, 0.285, 0.044, 0.050, 0.052, "scapula.L"), (0.128, 0.290, 0.230, 0.044, 0.050, 0.055, "upperarm.L"), (0.134, 0.232, 0.188, 0.036, 0.040, 0.040, "forearm.L")]), 0.06)
    s.add(Loft([
        (0.134, 0.240, 0.190, 0.036, 0.038, 0.036, "forearm.L"), (0.134, 0.165, 0.222, 0.029, 0.030, 0.030, "forearm.L"), (0.132, 0.085, 0.262, 0.019, 0.020, 0.019, "pastern.L"), (x, 0.034, z - 0.012, 0.021, 0.016, 0.018, "forepaw.L"),
    ]), 0.03)
    sculpt_paw(s, FOREPAW, "forepaw.L", 0.88)


def sculpt_hindleg(s: Sculpt):
    x, z = HINDPAW
    s.add(Lump((0.160, 0.290, -0.365), (0.102, 0.205, 0.190), "thigh.L", turn(-20)), 0.08)
    s.add(Loft([(0.150, 0.300, -0.320, 0.060, 0.090, 0.090, "thigh.L"), (0.178, 0.215, -0.250, 0.046, 0.056, 0.056, "shank.L")]), 0.05)
    s.add(Loft([(0.178, 0.215, -0.258, 0.044, 0.046, 0.050, "shank.L"), (0.176, 0.140, -0.360, 0.033, 0.036, 0.038, "shank.L"), (0.171, 0.068, -0.452, 0.021, 0.024, 0.022, "hock.L")]), 0.04)
    s.add(Loft([(0.171, 0.050, -0.466, 0.020, 0.024, 0.024, "hock.L"), (0.171, 0.036, -0.390, 0.020, 0.019, 0.020, "hock.L"), (x, 0.028, z - 0.010, 0.027, 0.017, 0.018, "hindpaw.L")]), 0.02)
    sculpt_paw(s, HINDPAW, "hindpaw.L", 1.08)


def sculpt_paw(s: Sculpt, spot, bone, size):
    x, z = spot
    s.add(Lump((x, 0.024 * size, z + 0.004), (0.031 * size, 0.017 * size, 0.030 * size), bone), 0.018)
    for side, ahead in FINGERS:
        root, tip = np.array([x + side * 0.72 * size, 0.022 * size, z + 0.010]), np.array([x + side * 1.28 * size, 0.012 * size, z + ahead * 1.35 * size])
        s.add(Loft([(*root, 0.0105 * size, 0.0110 * size, 0.0110 * size, bone), (*((root + tip) / 2 + [0, 0.005 * size, 0]), 0.0095 * size, 0.0100 * size, 0.0095 * size, bone), (*tip, 0.0085 * size, 0.0090 * size, 0.0085 * size, bone)]), 0.006)


def sculpt_tail(s: Sculpt):
    s.add(Loft([
        (0, 0.345, -0.560, 0.078, 0.078, 0.078, "hips"), (0, 0.275, -0.680, 0.060, 0.060, 0.060, "tail1"), (0, 0.165, -0.820, 0.050, 0.050, 0.050, "tail2"), (0, 0.075, -0.990, 0.042, 0.042, 0.042, "tail3"),
        (0, 0.040, -1.190, 0.034, 0.034, 0.034, "tail4"), (0, 0.045, -1.390, 0.027, 0.027, 0.027, "tail5"), (0, 0.075, -1.570, 0.019, 0.019, 0.019, "tail6"), (0, 0.105, -1.700, 0.0090, 0.0090, 0.0090, "tail6"),
    ]), 0.05)


def sculpt_head(s: Sculpt):
    way = {"frame": turn(HEAD_TILT), "origin": HEAD_AT}
    s.add(Loft([
        (0, 0.000, -0.06, 0.088, 0.086, 0.090, "head"), (0, 0.006, 0.02, 0.102, 0.090, 0.092, "head"), (0, 0.004, 0.10, 0.098, 0.082, 0.080, "head"), (0, -0.004, snout(0.17), 0.080, 0.068, 0.062, "head"),
        (0, -0.012, snout(0.235), 0.066, 0.058, 0.050, "head"), (0, -0.018, snout(0.300), 0.052, 0.047, 0.040, "head"), (0, -0.021, snout(0.352), 0.032, 0.030, 0.027, "head"),
    ], caps=(0.8, 0.8), power=2.15, **way), 0.05)
    s.add(head_lump((0.064, -0.036, 0.075), (0.042, 0.048, 0.062)), 0.035)
    s.add(head_lump((0.028, -0.030, snout(0.318)), (0.024, 0.022, 0.028), turn(0, -14)), 0.014)
    s.cut(head_lump(EYE_AT + [0.004, 0, 0.002], (0.0230, 0.0165, 0.0210), turn(0, 50, 18)), 0.008)
    s.add(head_lump(EYE_AT + [-0.004, 0.0190, -0.001], (0.0240, 0.0062, 0.0230), turn(20, 40, 30)), 0.006)
    s.add(head_lump((0, -0.012, snout(0.372)), (0.0165, 0.0135, 0.0130)), 0.007)
    s.cut(head_lump((0.0120, -0.0130, snout(0.3840)), (0.0045, 0.0042, 0.0070), turn(0, 30)), 0.003)
    s.cut(head_lump((0, -0.030, snout(0.372)), (0.0020, 0.0150, 0.0160)), 0.004)
    s.cut(Loft([(0, -0.062, snout(0.20), 0.030, 0.005, 0.008, "head"), (0, -0.057, snout(0.27), 0.036, 0.007, 0.014, "head"), (0, -0.052, snout(0.37), 0.036, 0.008, 0.030, "head")], power=3, **way), 0.008)
    s.add(Loft([(0, -0.026, 0.00, 0.052, 0.034, 0.036, "jaw"), (0, -0.026, 0.08, 0.040, 0.026, 0.030, "jaw"), (0, -0.024, snout(0.15), 0.033, 0.019, 0.025, "jaw"), (0, -0.019, snout(0.215), 0.023, 0.014, 0.018, "jaw")], frame=turn(HEAD_TILT + JAW_OPEN), origin=in_head(JAW_AT), power=2.3), 0.014)
    sculpt_ear(s)


def size_ear(stations):
    return [(x, y * EAR_SIZE, z, wide * EAR_SIZE, up, down, bone) for x, y, z, wide, up, down, bone in stations]


def sculpt_ear(s: Sculpt):
    where = in_head(EAR_AT)
    s.add(Loft(size_ear([(0, -0.020, -0.004, 0.026, 0.024, 0.024, "ear.L"), (0, 0.018, 0.000, 0.043, 0.016, 0.014, "ear.L"), (0, 0.052, 0.000, 0.057, 0.010, 0.010, "ear.L"), (0, 0.086, -0.002, 0.046, 0.0085, 0.0085, "ear.L"), (0, 0.118, -0.005, 0.016, 0.0075, 0.0075, "ear.L")]), frame=EAR_WAY, origin=where), 0.022)
    s.cut(Loft(size_ear([(0, 0.010, 0.020, 0.018, 0.012, 0.012, "ear.L"), (0, 0.048, 0.017, 0.043, 0.013, 0.013, "ear.L"), (0, 0.082, 0.013, 0.032, 0.011, 0.011, "ear.L"), (0, 0.102, 0.009, 0.010, 0.007, 0.007, "ear.L")]), frame=EAR_WAY, origin=where), 0.007)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_hindleg, sculpt_foreleg, sculpt_tail, sculpt_head):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.39, -0.43)), ("loin", "hips", (0, 0.43, -0.27)), ("spine", "loin", (0, 0.44, -0.07)), ("chest", "spine", (0, 0.43, 0.12)),
    ("neck1", "chest", (0, 0.41, 0.30)), ("neck2", "neck1", (0, 0.43, 0.41)), ("head", "neck2", (0, 0.44, 0.50)), ("jaw", "head", in_head(JAW_AT)), ("ear.L", "head", in_head(EAR_AT)),
    ("tail1", "hips", (0, 0.330, -0.60)), ("tail2", "tail1", (0, 0.220, -0.75)), ("tail3", "tail2", (0, 0.115, -0.90)), ("tail4", "tail3", (0, 0.052, -1.09)), ("tail5", "tail4", (0, 0.040, -1.29)), ("tail6", "tail5", (0, 0.058, -1.48)),
    ("scapula.L", "chest", (0.085, 0.47, 0.19)), ("upperarm.L", "scapula.L", (0.115, 0.340, 0.290)), ("forearm.L", "upperarm.L", (0.134, 0.232, 0.188)), ("pastern.L", "forearm.L", (0.132, 0.085, 0.262)), ("forepaw.L", "pastern.L", (0.130, 0.030, 0.292)),
    ("thigh.L", "hips", (0.105, 0.39, -0.42)), ("shank.L", "thigh.L", (0.178, 0.215, -0.250)), ("hock.L", "shank.L", (0.171, 0.060, -0.458)), ("hindpaw.L", "hock.L", (0.172, 0.028, -0.285)),
]
COMB = {
    "hips": (0, -0.35, -1), "loin": (0, -0.25, -1), "spine": (0, -0.25, -1), "chest": (0, -0.35, -1), "neck1": (0, -0.4, -1), "neck2": (0, -0.35, -1), "head": (0, 0.25, -1), "jaw": (0, -0.10, -1), "ear.L": EAR_WAY @ [0, 1, 0],
    **{f"tail{at}": (0, -0.3, -1) for at in range(1, 7)},
    "scapula.L": (0, -0.75, -0.7), "upperarm.L": (0, -0.8, -0.65), "forearm.L": (0, -1, 0.1), "pastern.L": (0, -1, 0.3), "forepaw.L": (0, -0.3, 1),
    "thigh.L": (0, -0.8, -0.65), "shank.L": (0, -0.85, -0.6), "hock.L": (0, -0.3, 1), "hindpaw.L": (0, -0.3, 1),
}
LONG = {
    "hips": 0.105, "loin": 0.110, "spine": 0.106, "chest": 0.098, "neck1": 0.090, "neck2": 0.074, "head": 0.034, "jaw": 0.022, "ear.L": 0.008, "tail1": 0.018, "tail2": 0.010, "tail3": 0.008, "tail4": 0.008, "tail5": 0.008, "tail6": 0.008,
    "scapula.L": 0.090, "upperarm.L": 0.066, "forearm.L": 0.024, "pastern.L": 0.010, "forepaw.L": 0.006, "thigh.L": 0.098, "shank.L": 0.048, "hock.L": 0.008, "hindpaw.L": 0.006,
}


def dress(points, normals, shares, bones) -> Coat:
    """Бура спина з темним пасмом, сірувате черево; хвіст, вуха й лапи голі."""
    local = (points - HEAD_AT) @ turn(HEAD_TILT)
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    head, jaw, ear = has("head"), has("jaw"), has("ear")
    tail = has(*(f"tail{at}" for at in range(1, 7)))
    speck, patch = wander(points, 34, 3), wander(points, 9, 5)
    facing = normals[:, 1]
    trunk = np.clip(1 - head - jaw - ear - tail, 0, 1)
    saddle = fade(facing + patch * 0.35 + speck * 0.2, 0.1, 0.9) * trunk
    under = fade(-facing + patch * 0.2, 0.0, 0.7) * trunk
    folded = np.stack([np.abs(points[:, 0]), local[:, 1], local[:, 2]], 1)
    rims = np.exp(-(((folded - EYE_AT) / 0.027) ** 2).sum(1) ** 2) * head
    crown = fade(local[:, 1] + speck * 0.015, 0.02, 0.07) * head
    chin = fade(-local[:, 1] + speck * 0.008, 0.015, 0.055) * (head + jaw)
    nose = fade(local[:, 2], snout(0.357), snout(0.366)) * head
    mouth = fade(-(normals * (points - in_head((0, -0.056, snout(0.30))))).sum(1), 0.0, 0.010) * fade(local[:, 2], snout(0.20), snout(0.25)) * np.clip(head + jaw, 0, 1)
    feet = np.clip(has("forepaw", "hindpaw") + has("pastern", "hock") * 0.8, 0, 1)
    bare = np.clip(nose + mouth + fade(tail, 0.35, 0.95) + fade(ear, 0.35, 0.8) * 0.85 + fade(feet, 0.4, 0.9) + rims * 0.5, 0, 1)
    pale = np.clip(under * 0.75 + chin * 0.7 + has("forearm", "shank") * 0.15 + fade(speck, 0.35, 0.9) * trunk * 0.12, 0, 1)
    dark = np.clip(saddle * 0.62 + crown * 0.45 + rims * 0.8 + fade(-speck, 0.3, 0.9) * trunk * 0.22, 0, 1)
    warm = np.clip(has("scapula", "thigh", "loin") * 0.30 * (1 - saddle * 0.6) + patch * 0.15, 0, 1)
    value = np.clip(0.5 + speck * 0.12 + patch * 0.06, 0, 1)
    long = blend_table(LONG, shares, bones)
    face = head * fade(local[:, 2], 0.02, 0.09)
    long = mix(long, 0.012, np.clip(face, 0, 1)) * (1 - np.clip(tail - 0.2, 0, 1) * 0.7) * (1 - 0.35 * fade(-facing, 0.3, 0.9))
    ridge = fade(facing, 0.45, 0.95) * (1 - fade(np.abs(points[:, 0]), 0.02, 0.11)) * trunk * (0.6 + 0.4 * fade(wander(points, 22, 11), -0.3, 0.6))
    long = long * (1 + ridge * 0.9)
    comb = blend_table(COMB, shares, bones)
    comb[:, 0] = np.sign(points[:, 0]) * 0.15 * head
    comb[:, 1] += ridge * 0.8
    return Coat(np.stack([pale, dark, warm, value], 1), bare, comb, long, 0.009 + long * 0.34, 0.30 + saddle * 0.14 + ridge * 0.25, np.where(long < 0.045, 2, np.where(speck > 0.2, 1, 0)))


def build_pieces():
    low = lambda *point: in_head(turn(JAW_OPEN) @ np.array(point) + JAW_AT)
    paired = [
        round_eye(in_head(EYE_AT), EYE_SIZE, "head"),
        bend_cone(in_head((0.0065, -0.040, snout(0.352))), in_head((0.0055, -0.078, snout(0.340))), 0.0125, "head", HORN, bow=(0, 0, 0.004), sides=6, rings=3, flat=0.6),
        bend_cone(low(0.0050, -0.014, snout(0.200)), low(0.0045, 0.012, snout(0.218)), 0.0080, "jaw", HORN, bow=(0, 0, 0.003), sides=6, rings=3, flat=0.6),
    ]
    for row, (high, back) in enumerate(((0.000, 0.318), (-0.012, 0.330), (-0.024, 0.312), (-0.030, 0.334))):
        root = in_head((0.036 - 0.004 * (row % 2), -0.022 + high * 0.5, snout(back)))
        paired.append(bend_cone(root, root + np.array([0.150 - 0.018 * row, 0.045 - 0.030 * row, -0.050 + 0.025 * (row % 2)]), 0.0017, "head", HORN, bow=(0, 0.016, 0), sides=3, rings=3))
    for (x, z), bone, size in ((FOREPAW, "forepaw.L", 0.88), (HINDPAW, "hindpaw.L", 1.08)):
        for side, ahead in FINGERS:
            root = np.array([x + side * 1.28 * size, 0.013 * size, z + ahead * 1.35 * size + 0.004])
            paired.append(bend_cone(root, root + np.array([side * 0.15, -0.010, 0.026]) * size, 0.0058 * size, bone, HORN, bow=(0, 0.004, 0), sides=5, rings=3))
    return [*paired, *(mirror(piece) for piece in paired)]


SCALE, HAS_CARDS = 0.66, True
LOOSE = ("hips", "loin", "spine", "chest", "scapula.L", "scapula.R", "thigh.L", "thigh.R")
FOCUSES = [((0, 0.40, 0.70), 0.24, 2.8), ((0.130, 0.02, 0.33), 0.07, 2.2), ((-0.130, 0.02, 0.33), 0.07, 2.2), ((0.172, 0.02, -0.24), 0.08, 2.0), ((-0.172, 0.02, -0.24), 0.08, 2.0)]
FACTS = {
    "family": "quadruped", "jawOpen": JAW_OPEN,
    "legs": [
        {"joints": ["upperarm.L", "forearm.L", "pastern.L", "forepaw.L"], "girdle": "scapula.L", "bend": -1}, {"joints": ["upperarm.R", "forearm.R", "pastern.R", "forepaw.R"], "girdle": "scapula.R", "bend": -1},
        {"joints": ["thigh.L", "shank.L", "hock.L", "hindpaw.L"], "bend": 1}, {"joints": ["thigh.R", "shank.R", "hock.R", "hindpaw.R"], "bend": 1},
    ],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck1", "neck2", "head"], "tail": ["tail1", "tail2", "tail3", "tail4", "tail5", "tail6"], "ears": ["ear.L", "ear.R"],
}
