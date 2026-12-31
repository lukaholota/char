"""Ведмідь. Одиниця — трохи нижче горба на плечах; ніс дивиться на +Z. Стопохідний: ланка hock→hindpaw — це підошва."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, TOOTH, bend_cone, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import blend_table, fade, mix, wander

PLANS = {1: {"top": 13400, "cards": 1950, "wider": 1.62}}
HEAD_AT, HEAD_TILT, JAW_AT, JAW_OPEN = np.array([0, 0.775, 0.665]), 20, np.array([0, -0.052, 0.035]), 16
EYE_AT, EYE_SIZE = np.array([0.0660, 0.0300, 0.1140]), 0.0135
EAR_AT, EAR_WAY = np.array([0.096, 0.092, -0.022]), turn(HEAD_TILT - 14, 24, -30)
PAWS = ((0.170, 0.352, "forepaw.L", 1.0, 0.052), (0.170, -0.375, "hindpaw.L", 0.95, 0.026))
TOES = ((-0.060, 0.052), (-0.031, 0.077), (0.0, 0.087), (0.031, 0.077), (0.060, 0.052))


def in_head(point):
    return turn(HEAD_TILT) @ np.asarray(point, float) + HEAD_AT


def unshape_head(points):
    return (points - HEAD_AT) @ turn(HEAD_TILT)


def in_jaw(point):
    return turn(HEAD_TILT + JAW_OPEN) @ np.asarray(point, float) + in_head(JAW_AT)


def head_lump(center, radii, frame=None):
    way = turn(HEAD_TILT)
    return Lump(in_head(center), radii, "head", way if frame is None else way @ frame)


def head_loft(stations, **looks):
    return Loft(stations, frame=turn(HEAD_TILT), origin=HEAD_AT, **looks)


def jaw_loft(stations, **looks):
    return Loft(stations, frame=turn(HEAD_TILT + JAW_OPEN), origin=in_head(JAW_AT), **looks)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.730, -0.665, 0.105, 0.110, 0.140, "hips"), (0, 0.700, -0.520, 0.225, 0.215, 0.225, "hips"), (0, 0.692, -0.300, 0.218, 0.216, 0.235, "loin"),
        (0, 0.668, -0.050, 0.245, 0.246, 0.268, "spine"), (0, 0.665, 0.160, 0.260, 0.295, 0.290, "chest"), (0, 0.680, 0.320, 0.235, 0.290, 0.255, "chest"), (0, 0.690, 0.450, 0.165, 0.200, 0.185, "chest"),
    ], caps=(0.75, 0.7), power=2.2))
    s.add(Lump((0, 0.872, 0.170), (0.168, 0.148, 0.270), "chest", turn(9)), 0.12)
    s.add(Lump((0.095, 0.740, -0.500), (0.140, 0.180, 0.185), "hips"), 0.08)
    s.add(Lump((0, 0.520, -0.030), (0.190, 0.135, 0.300), "spine"), 0.12)
    s.add(Loft([
        (0, 0.710, 0.330, 0.190, 0.225, 0.230, "chest"), (0, 0.755, 0.470, 0.162, 0.175, 0.195, "neck1"), (0, 0.775, 0.570, 0.138, 0.128, 0.155, "neck2"), (0, 0.772, 0.660, 0.115, 0.090, 0.115, "head"),
    ], power=2.3), 0.08)


def sculpt_foreleg(s: Sculpt):
    s.add(Lump((0.130, 0.780, 0.250), (0.100, 0.200, 0.135), "scapula.L", turn(25)), 0.08)
    s.add(Loft([(0.140, 0.700, 0.340, 0.095, 0.110, 0.120, "scapula.L"), (0.168, 0.580, 0.295, 0.105, 0.118, 0.125, "upperarm.L"), (0.175, 0.475, 0.240, 0.095, 0.100, 0.098, "forearm.L")]), 0.07)
    s.add(Loft([
        (0.175, 0.500, 0.235, 0.092, 0.095, 0.095, "forearm.L"), (0.173, 0.360, 0.250, 0.087, 0.088, 0.084, "forearm.L"), (0.170, 0.225, 0.275, 0.073, 0.072, 0.070, "forearm.L"),
        (0.170, 0.135, 0.292, 0.069, 0.066, 0.068, "pastern.L"), (0.170, 0.070, 0.335, 0.077, 0.058, 0.060, "forepaw.L"),
    ]), 0.035)
    s.add(Lump((0.170, 0.455, 0.190), (0.050, 0.075, 0.055), "forearm.L"), 0.05)
    sculpt_paw(s, *PAWS[0][:4])


def sculpt_hindleg(s: Sculpt):
    s.add(Loft([(0.105, 0.710, -0.500, 0.115, 0.170, 0.180, "hips"), (0.142, 0.590, -0.425, 0.122, 0.150, 0.155, "thigh.L"), (0.172, 0.455, -0.350, 0.095, 0.108, 0.112, "thigh.L")]), 0.06)
    s.add(Loft([
        (0.172, 0.460, -0.348, 0.092, 0.092, 0.102, "shank.L"), (0.173, 0.310, -0.425, 0.077, 0.074, 0.086, "shank.L"), (0.170, 0.175, -0.502, 0.064, 0.058, 0.064, "shank.L"), (0.170, 0.105, -0.522, 0.066, 0.060, 0.060, "hock.L"),
    ]), 0.05)
    s.add(Loft([
        (0.170, 0.072, -0.545, 0.064, 0.058, 0.058, "hock.L"), (0.170, 0.062, -0.470, 0.074, 0.055, 0.054, "hock.L"), (0.170, 0.050, -0.395, 0.084, 0.048, 0.048, "hindpaw.L"), (0.170, 0.042, -0.350, 0.078, 0.040, 0.040, "hindpaw.L"),
    ], caps=(0.9, 0.7)), 0.035)
    sculpt_paw(s, *PAWS[1][:4])


def sculpt_paw(s: Sculpt, x, z, bone, size):
    s.add(Lump((x, 0.048 * size, z), (0.088 * size, 0.052 * size, 0.082 * size), bone), 0.03)
    for side, ahead in TOES:
        s.add(Lump((x + side * size, 0.031 * size, z + ahead * size), (0.0205 * size, 0.030 * size, 0.034 * size), bone, turn(12, side * 300)), 0.007)


def sculpt_tail(s: Sculpt):
    s.add(Loft([(0, 0.790, -0.620, 0.070, 0.065, 0.070, "hips"), (0, 0.755, -0.718, 0.052, 0.048, 0.055, "tail1"), (0, 0.695, -0.752, 0.028, 0.028, 0.032, "tail2")]), 0.05)


def sculpt_head(s: Sculpt):
    s.add(head_loft([
        (0, 0.000, -0.080, 0.108, 0.098, 0.105, "head"), (0, 0.012, -0.018, 0.138, 0.114, 0.108, "head"), (0, 0.020, 0.045, 0.130, 0.108, 0.098, "head"), (0, 0.002, 0.098, 0.096, 0.082, 0.078, "head"),
        (0, -0.015, 0.138, 0.080, 0.075, 0.074, "head"), (0, -0.021, 0.182, 0.069, 0.065, 0.066, "head"), (0, -0.022, 0.226, 0.064, 0.058, 0.060, "head"), (0, -0.022, 0.252, 0.055, 0.051, 0.052, "head"),
    ], caps=(0.85, 0.5), power=2.2), 0.045)
    s.add(head_lump((0.084, -0.038, 0.000), (0.062, 0.078, 0.078)), 0.045)
    s.add(head_lump((0.046, 0.058, 0.090), (0.038, 0.025, 0.042), turn(24, 12, -18)), 0.030)
    s.cut(head_lump(EYE_AT + [0.005, 0, 0.004], (0.0170, 0.0105, 0.0165), turn(0, 34, 16)), 0.008)
    s.add(head_lump(EYE_AT + [-0.001, 0.0125, 0.000], (0.0200, 0.0065, 0.0170), turn(12, 34, 18)), 0.007)
    s.add(head_lump(EYE_AT + [0.001, -0.0115, -0.001], (0.0170, 0.0045, 0.0150), turn(-8, 34, 16)), 0.005)
    sculpt_nose(s)
    sculpt_mouth(s)
    sculpt_ear(s)


def sculpt_nose(s: Sculpt):
    s.add(head_lump((0, -0.002, 0.266), (0.044, 0.033, 0.029)), 0.010)
    s.add(head_lump((0.024, -0.009, 0.267), (0.024, 0.023, 0.022)), 0.006)
    s.cut(head_lump((0.0260, -0.0075, 0.2905), (0.0092, 0.0102, 0.0100), turn(0, 28, 20)), 0.004)
    s.cut(head_lump((0, -0.0250, 0.2930), (0.0022, 0.0180, 0.0070)), 0.003)


def sculpt_mouth(s: Sculpt):
    s.cut(head_loft([(0, -0.090, 0.09, 0.050, 0.008, 0.022, "head"), (0, -0.096, 0.16, 0.056, 0.018, 0.040, "head"), (0, -0.098, 0.23, 0.056, 0.020, 0.050, "head"), (0, -0.098, 0.33, 0.044, 0.016, 0.060, "head")], power=3), 0.012)
    s.add(jaw_loft([(0, -0.032, -0.02, 0.080, 0.036, 0.064, "jaw"), (0, -0.038, 0.05, 0.068, 0.030, 0.060, "jaw"), (0, -0.038, 0.11, 0.054, 0.024, 0.052, "jaw"), (0, -0.036, 0.155, 0.046, 0.022, 0.046, "jaw"), (0, -0.033, 0.188, 0.035, 0.019, 0.034, "jaw")], power=2.4), 0.022)
    s.cut(jaw_loft([(0, -0.012, 0.07, 0.030, 0.012, 0.016, "jaw"), (0, -0.012, 0.128, 0.028, 0.012, 0.016, "jaw"), (0, -0.011, 0.180, 0.019, 0.010, 0.013, "jaw")]), 0.008)


def sculpt_ear(s: Sculpt):
    middle = in_head(EAR_AT) + EAR_WAY @ [0, 0.030, 0]
    s.add(Lump(middle, (0.050, 0.055, 0.024), "ear.L", EAR_WAY), 0.022)
    s.cut(Lump(middle + EAR_WAY @ [0, 0.007, 0.024], (0.029, 0.033, 0.017), "ear.L", EAR_WAY), 0.008)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_hindleg, sculpt_foreleg, sculpt_tail, sculpt_head):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.74, -0.46)), ("loin", "hips", (0, 0.75, -0.27)), ("spine", "loin", (0, 0.76, -0.05)), ("chest", "spine", (0, 0.76, 0.17)),
    ("neck1", "chest", (0, 0.76, 0.40)), ("neck2", "neck1", (0, 0.775, 0.54)), ("head", "neck2", (0, 0.78, 0.65)), ("jaw", "head", in_head(JAW_AT)), ("ear.L", "head", in_head(EAR_AT)),
    ("tail1", "hips", (0, 0.80, -0.66)), ("tail2", "tail1", (0, 0.74, -0.73)),
    ("scapula.L", "chest", (0.110, 0.90, 0.21)), ("upperarm.L", "scapula.L", (0.160, 0.660, 0.360)), ("forearm.L", "upperarm.L", (0.175, 0.455, 0.215)), ("pastern.L", "forearm.L", (0.170, 0.138, 0.285)), ("forepaw.L", "pastern.L", (0.170, 0.060, 0.345)),
    ("thigh.L", "hips", (0.125, 0.70, -0.47)), ("shank.L", "thigh.L", (0.175, 0.440, -0.330)), ("hock.L", "shank.L", (0.170, 0.118, -0.520)), ("hindpaw.L", "hock.L", (0.170, 0.058, -0.385)),
]
COMB = {
    "hips": (0, -0.5, -1), "loin": (0, -0.3, -1), "spine": (0, -0.3, -1), "chest": (0, -0.45, -1), "neck1": (0, -0.55, -1), "neck2": (0, -0.55, -1), "head": (0, 0.2, -1), "jaw": (0, -0.12, -1), "ear.L": EAR_WAY @ [0, 1, 0],
    "tail1": (0, -0.8, -0.6), "tail2": (0, -1, -0.2),
    "scapula.L": (0, -0.85, -0.6), "upperarm.L": (0, -0.9, -0.5), "forearm.L": (0, -1, -0.35), "pastern.L": (0, -1, 0.1), "forepaw.L": (0, -0.35, 1),
    "thigh.L": (0, -0.85, -0.6), "shank.L": (0, -0.95, -0.4), "hock.L": (0, -0.4, 1), "hindpaw.L": (0, -0.35, 1),
}
LONG = {
    "hips": 0.074, "loin": 0.068, "spine": 0.068, "chest": 0.078, "neck1": 0.084, "neck2": 0.068, "head": 0.043, "jaw": 0.020, "ear.L": 0.030, "tail1": 0.070, "tail2": 0.060,
    "scapula.L": 0.074, "upperarm.L": 0.064, "forearm.L": 0.052, "pastern.L": 0.030, "forepaw.L": 0.018, "thigh.L": 0.072, "shank.L": 0.052, "hock.L": 0.026, "hindpaw.L": 0.018,
}


def dress(points, normals, shares, bones) -> Coat:
    """Світла морда, темні ноги, вицвілі кінчики на горбі; що з цього помітно, вирішують барвники."""
    side, up = np.abs(points[:, 0]), points[:, 1]
    local = unshape_head(points)
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    head, jaw, ear = has("head"), has("jaw"), has("ear")
    legs, trunk = has("forearm", "pastern", "forepaw", "shank", "hock", "hindpaw"), has("hips", "loin", "spine", "chest", "neck1", "neck2", "scapula", "upperarm", "thigh")
    speck, patch = wander(points, 23, 3), wander(points, 7, 5)
    facing = normals[:, 1]
    muzzle = fade(local[:, 2] + speck * 0.006, 0.095, 0.150) * np.clip(head + jaw, 0, 1)
    nose = fade(local[:, 2], 0.244, 0.254) * fade(local[:, 1], -0.040, -0.030) * head
    face = np.stack([side, local[:, 1], local[:, 2]], 1)
    rims = np.exp(-(((face - EYE_AT) / 0.020) ** 2).sum(1) ** 2) * head
    inside_ear = ear * fade((np.stack([normals[:, 0] * np.sign(points[:, 0]), normals[:, 1], normals[:, 2]], 1) @ EAR_WAY)[:, 2], 0.2, 0.7)
    lip = fade(-local[:, 1], 0.076, 0.082) * fade(local[:, 2], 0.12, 0.18) * head * 0.8
    mouth = fade(-(normals * (points - in_head((0, -0.078, 0.16)))).sum(1), 0.0, 0.012) * fade(local[:, 2], 0.07, 0.11) * fade(0.046 - side, 0, 0.006) * np.clip(head + jaw, 0, 1)
    pads = fade(-facing, 0.75, 0.95) * fade(0.024 - up, 0, 0.012)
    hump = fade(facing + patch * 0.3, 0.15, 0.85) * has("chest", "neck1", "neck2", "scapula")
    pale = np.clip(hump * (0.16 + 0.14 * speck) + fade(facing + patch * 0.4, 0.3, 0.9) * trunk * 0.12, 0, 1) * (1 - muzzle)
    dark = np.clip((legs * 0.55 + fade(-facing + patch * 0.25, 0.1, 0.8) * trunk * 0.35 + ear * 0.25 + patch * 0.10) * (1 - muzzle) + rims * 0.9 + inside_ear * 0.55, 0, 1)
    warm = np.clip(muzzle * 0.72 + trunk * fade(wander(points, 11, 8), -0.1, 0.8) * 0.05 + inside_ear * 0.2, 0, 1)
    value = np.clip(0.5 + speck * 0.06 + patch * 0.06 - muzzle * fade(-local[:, 1], 0.05, 0.08) * 0.06, 0, 1)
    bare = np.clip(nose + lip + mouth * 0.6 + pads + rims * 0.8, 0, 1)
    long = blend_table(LONG, shares, bones)
    ruff = has("neck1", "neck2") * fade(side, 0.04, 0.12)
    breeches = has("thigh", "hips", "forearm") * fade(-normals[:, 2], 0.3, 0.9)
    long = long * (1 + hump * 0.10 + ruff * 0.3 + breeches * 0.3)
    short = np.clip(head * fade(local[:, 2], 0.02, 0.09) + jaw * fade(local[:, 2], 0.08, 0.12), 0, 1)
    long = mix(long, 0.012, short)
    lift = 0.17 + hump * 0.05 + ruff * 0.08
    comb = blend_table(COMB, shares, bones)
    comb[:, 0] = np.sign(points[:, 0]) * (0.18 * head + ruff * 0.2 + ear * 0.05)
    strand = np.where(long < 0.055, 2, np.where(speck > 0.35, 1, 0))
    return Coat(np.stack([pale, dark, warm, value], 1), bare, comb, long, 0.012 + long * 0.60, lift, strand)


def build_claws():
    claws = []
    for x, z, bone, size, long in PAWS:
        for side, ahead in TOES:
            root = np.array([x + side * size, 0.040 * size, z + (ahead + 0.022) * size])
            tip = root + np.array([side * 0.10, -0.036, long * 0.95]) * size
            claws.append(bend_cone(root, tip, 0.0095 * size, bone, HORN, bow=(0, 0.014 * size, 0), sides=6, rings=4))
    return claws


def build_pieces():
    way = lambda *point: in_head(point)
    low = lambda *point: in_jaw(point)
    paired = [
        round_eye(in_head(EYE_AT), EYE_SIZE, "head"),
        bend_cone(way(0.031, -0.068, 0.230), way(0.032, -0.097, 0.228), 0.0095, "head", TOOTH, bow=(0.002, 0, 0.006), sides=7, rings=4),
        bend_cone(low(0.023, -0.026, 0.172), low(0.025, 0.006, 0.179), 0.0080, "jaw", TOOTH, bow=(0.001, 0, 0.005), sides=7, rings=4),
    ]
    paired += [bend_cone(way(x, -0.069, z), way(x, -0.081, z - 0.002), 0.0040, "head", TOOTH, sides=5, rings=2, flat=0.8) for x, z in ((0.0050, 0.248), (0.0145, 0.246), (0.0235, 0.241))]
    paired += [bend_cone(low(x, -0.024, z), low(x, -0.013, z + 0.002), 0.0036, "jaw", TOOTH, sides=5, rings=2) for x, z in ((0.0050, 0.190), (0.0135, 0.187))]
    paired += [bend_cone(way(x, -0.068, z), way(x, -0.078, z - 0.002), 0.0055, "head", TOOTH, sides=5, rings=2, flat=0.5) for x, z in ((0.0400, 0.186), (0.0420, 0.162), (0.0430, 0.138))]
    paired += [bend_cone(low(x, -0.026, z), low(x, -0.016, z), 0.0052, "jaw", TOOTH, sides=5, rings=2, flat=0.5) for x, z in ((0.0305, 0.142), (0.0325, 0.118), (0.0340, 0.094))]
    paired += build_claws()
    tongue = Sculpt().add(jaw_loft([(0, -0.030, 0.02, 0.026, 0.009, 0.013, "jaw"), (0, -0.020, 0.08, 0.024, 0.0075, 0.009, "jaw"), (0, -0.019, 0.130, 0.022, 0.0065, 0.008, "jaw"), (0, -0.021, 0.178, 0.016, 0.0048, 0.006, "jaw")]))
    return [*paired, *(mirror(piece) for piece in paired), carve_piece(tongue, 0.004, 260, "jaw", GUM)]


SCALE, HAS_CARDS = 1.25, True
LOOSE = ("hips", "loin", "spine", "chest", "scapula.L", "scapula.R", "thigh.L", "thigh.R")
FOCUSES = [((0, 0.73, 0.86), 0.25, 2.8), ((0.170, 0.04, 0.42), 0.10, 1.5), ((-0.170, 0.04, 0.42), 0.10, 1.5)]
FACTS = {
    "family": "quadruped", "jawOpen": JAW_OPEN,
    "legs": [
        {"joints": ["upperarm.L", "forearm.L", "pastern.L", "forepaw.L"], "girdle": "scapula.L", "bend": -1}, {"joints": ["upperarm.R", "forearm.R", "pastern.R", "forepaw.R"], "girdle": "scapula.R", "bend": -1},
        {"joints": ["thigh.L", "shank.L", "hock.L", "hindpaw.L"], "bend": 1}, {"joints": ["thigh.R", "shank.R", "hock.R", "hindpaw.R"], "bend": 1},
    ],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck1", "neck2", "head"], "tail": ["tail1", "tail2"], "ears": ["ear.L", "ear.R"],
}
