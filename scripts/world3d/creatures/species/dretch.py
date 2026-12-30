"""Дретч: жабоподібний дрібний демон — обвисле черево, перетинчасті вуха, паща на всю морду. Зріст близько 1,05 м."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, SKIN, TOOTH, bend_cone, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander

HEAD_AT, JAW_AT, JAW_OPEN, REST_GAPE = np.array([0, 0.865, 0.155]), np.array([0, -0.020, -0.010]), 40, 30
EYE_AT, EYE_SIZE = np.array([0.062, 0.048, 0.104]), 0.011
EAR_AT, EAR_WAY = np.array([0.128, 0.045, -0.010]), turn(-14, 30, -62)
# Бородавки й виразки: місце на тілі (ліва половина), розмір.
WARTS = (((0.12, 0.79, -0.13), 0.030), ((0.05, 0.71, -0.19), 0.022), ((0.17, 0.69, -0.14), 0.026), ((0.09, 0.60, -0.19), 0.018), ((0.02, 0.81, -0.14), 0.018), ((0.15, 0.55, -0.16), 0.015))
SORES = ((0.130, 0.760, -0.158), (0.065, 0.625, -0.198), (0.170, 0.560, -0.150))
# Спереду лише плями, по один бік: симетричні горбики на грудях читаються як соски.
BLOTCHES = ((0.095, 0.680, 0.175), (0.140, 0.640, 0.170), (0.060, 0.735, 0.160), (-0.150, 0.530, 0.180))
HAND_AT = np.array([0.405, 0.300, 0.075])
FINGERS = ((-0.034, 0.105), (0.000, 0.125), (0.034, 0.100))
TOES = ((-0.042, 0.070), (0.000, 0.090), (0.042, 0.068))


def head_lump(center, radii, frame=None):
    return Lump(HEAD_AT + np.asarray(center, float), radii, "head", frame)


def jaw_spot(*point):
    return HEAD_AT + JAW_AT + turn(JAW_OPEN) @ np.array(point, float)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.360, -0.030, 0.140, 0.110, 0.120, "hips"), (0, 0.450, -0.010, 0.195, 0.145, 0.200, "hips"), (0, 0.550, 0.005, 0.225, 0.155, 0.235, "loin"),
        (0, 0.650, -0.010, 0.225, 0.165, 0.180, "spine"), (0, 0.750, -0.015, 0.235, 0.160, 0.145, "chest"), (0, 0.820, 0.010, 0.150, 0.110, 0.100, "chest"),
    ], power=2.2), 0.03)
    s.add(Lump((0, 0.510, 0.095), (0.190, 0.140, 0.165), "loin"), 0.07)
    s.add(Lump((0.095, 0.690, 0.105), (0.100, 0.062, 0.066), "chest", turn(24, 16, -10)), 0.035)
    s.add(Lump((0.115, 0.775, -0.085), (0.130, 0.085, 0.085), "chest", turn(8, 0, -14)), 0.07)
    s.add(Loft([(0, 0.790, -0.010, 0.140, 0.115, 0.100, "chest"), (0, 0.835, 0.055, 0.135, 0.100, 0.090, "neck"), (0, 0.868, 0.120, 0.120, 0.090, 0.075, "head")], power=2.2), 0.06)
    for spot, size in WARTS:
        s.add(Lump(spot, (size,) * 3, "chest" if spot[1] > 0.66 else "spine"), 0.012)
    # Гнійники: горбик із провалом посередині.
    for spot in SORES:
        spot = np.array(spot)
        s.add(Lump(spot, (0.020, 0.020, 0.020), "chest" if spot[1] > 0.66 else "spine"), 0.014)
        s.cut(Lump(spot + [0, 0, 0.022 if spot[2] > 0 else -0.022], (0.007, 0.007, 0.012), "chest" if spot[1] > 0.66 else "spine"), 0.006)
    s.cut(Lump((0, 0.475, 0.262), (0.014, 0.010, 0.022), "loin"), 0.012)


def sculpt_leg(s: Sculpt):
    s.add(Loft([(0.095, 0.430, -0.020, 0.095, 0.095, 0.095, "thigh.L"), (0.165, 0.340, 0.050, 0.078, 0.078, 0.078, "thigh.L"), (0.200, 0.255, 0.090, 0.050, 0.050, 0.050, "shin.L"),
                (0.190, 0.160, 0.020, 0.047, 0.047, 0.047, "shin.L"), (0.185, 0.078, -0.025, 0.034, 0.034, 0.034, "foot.L")]), 0.04)
    s.add(Loft([(0.185, 0.055, -0.050, 0.038, 0.032, 0.032, "foot.L"), (0.190, 0.038, 0.030, 0.052, 0.028, 0.028, "foot.L"), (0.194, 0.028, 0.080, 0.058, 0.020, 0.020, "toes.L")]), 0.025)
    for side, long in TOES:
        s.add(Loft([(0.194 + side * 0.6, 0.028, 0.070, 0.022, 0.020, 0.020, "toes.L"), (0.198 + side * 1.35, 0.018, 0.070 + long, 0.014, 0.012, 0.012, "toes.L")]), 0.012)


def find_finger(at):
    side, long = FINGERS[at]
    root = HAND_AT + [side, -0.045, 0.012]
    middle = root + [side * 0.5, -long * 0.55, 0.022]
    return root, middle, middle + [side * 0.2, -long * 0.42, 0.010]


def sculpt_arm(s: Sculpt):
    s.add(Lump((0.225, 0.755, -0.010), (0.078, 0.080, 0.076), "upperarm.L"), 0.06)
    s.add(Loft([(0.220, 0.755, -0.010, 0.062, 0.062, 0.062, "upperarm.L"), (0.300, 0.640, -0.028, 0.048, 0.048, 0.048, "upperarm.L"), (0.360, 0.525, -0.030, 0.036, 0.036, 0.036, "forearm.L"),
                (0.386, 0.430, 0.012, 0.052, 0.052, 0.052, "forearm.L"), (0.402, 0.320, 0.068, 0.028, 0.028, 0.028, "hand.L")]), 0.035)
    s.add(Lump(HAND_AT + [0, -0.020, 0.004], (0.052, 0.050, 0.028), "hand.L"), 0.02)
    for at in range(len(FINGERS)):
        root, middle, tip = find_finger(at)
        s.add(Loft([(*root, 0.018, 0.018, 0.018, "hand.L"), (*middle, 0.016, 0.016, 0.016, "hand.L"), (*tip, 0.009, 0.009, 0.009, "hand.L")]), 0.01)
    s.add(Loft([(0.372, 0.280, 0.092, 0.020, 0.020, 0.020, "hand.L"), (0.345, 0.230, 0.130, 0.015, 0.015, 0.015, "hand.L"), (0.338, 0.192, 0.145, 0.008, 0.008, 0.008, "hand.L")]), 0.012)


def sculpt_ear(s: Sculpt):
    """Вухо — тонка перетинка на хрящі, з гострими зубцями по краю."""
    ear = HEAD_AT + EAR_AT
    s.add(Loft([(0, -0.010, 0, 0.040, 0.020, 0.020, "ear.L"), (0, 0.080, 0, 0.092, 0.009, 0.009, "ear.L"), (0, 0.180, -0.008, 0.074, 0.008, 0.008, "ear.L"), (0, 0.290, -0.022, 0.007, 0.007, 0.007, "ear.L")], frame=EAR_WAY, origin=ear, power=2.0), 0.012)
    s.add(Loft([(0, 0.000, 0.008, 0.015, 0.015, 0.015, "ear.L"), (-0.026, 0.145, 0.004, 0.012, 0.012, 0.012, "ear.L"), (-0.004, 0.296, -0.022, 0.006, 0.006, 0.006, "ear.L")], frame=EAR_WAY, origin=ear), 0.008)
    for up, side, deep in ((0.055, 0.108, 0.030), (0.122, 0.102, 0.036), (0.195, 0.076, 0.028), (0.090, -0.092, 0.024), (0.165, -0.080, 0.026)):
        s.cut(Lump(ear + EAR_WAY @ np.array([side, up, -0.004]), (deep, 0.024, 0.040), "ear.L", EAR_WAY @ turn(0, 0, 20)), 0.004)


def sculpt_head(s: Sculpt):
    s.add(head_lump((0, 0.022, -0.012), (0.142, 0.094, 0.120)), 0.045)
    s.add(head_lump((0, 0.014, 0.075), (0.118, 0.060, 0.098)), 0.035)
    s.add(head_lump((0, 0.000, 0.142), (0.066, 0.042, 0.052), turn(8)), 0.028)
    for side in (-1, 1):
        s.add(head_lump((side * 0.064, 0.076, 0.100), (0.054, 0.020, 0.036), turn(10, side * 18, side * 14)), 0.016)
        s.add(head_lump((side * 0.098, -0.004, 0.060), (0.048, 0.040, 0.060), turn(0, side * 22)), 0.03)
    s.add(head_lump((0, 0.044, 0.160), (0.020, 0.028, 0.026), turn(-28)), 0.014)
    s.add(head_lump((0, 0.082, 0.040), (0.018, 0.030, 0.070)), 0.022)
    for side in (-1, 1):
        s.cut(head_lump((side * EYE_AT[0], EYE_AT[1], EYE_AT[2] + 0.014), (0.020, 0.009, 0.028), turn(0, side * 24, side * 14)), 0.008)
        s.add(head_lump((side * EYE_AT[0], EYE_AT[1] + 0.017, EYE_AT[2] + 0.004), (0.034, 0.013, 0.026), turn(20, side * 24, side * 24)), 0.007)
        s.cut(head_lump((side * 0.020, 0.020, 0.188), (0.010, 0.014, 0.014), turn(0, side * 30, side * 30)), 0.005)
    for spot, size in (((0.030, 0.104, 0.055), 0.017), ((-0.070, 0.096, 0.020), 0.020), ((0.098, 0.066, 0.030), 0.016), ((-0.125, 0.020, 0.040), 0.018), ((0.130, -0.012, 0.015), 0.022), ((-0.030, 0.052, 0.168), 0.010), ((0.046, 0.030, 0.158), 0.012)):
        s.add(head_lump(spot, (size,) * 3), 0.009)
    # Паща: широка щілина над окремою щелепою.
    s.cut(Loft([(0, -0.052, -0.010, 0.085, 0.012, 0.030, "head"), (0, -0.050, 0.075, 0.108, 0.012, 0.034, "head"), (0, -0.048, 0.200, 0.085, 0.012, 0.042, "head")], origin=HEAD_AT, power=2.6), 0.008)
    way, where = turn(JAW_OPEN), HEAD_AT + JAW_AT
    s.add(Loft([(0, -0.040, -0.020, 0.108, 0.030, 0.048, "jaw"), (0, -0.052, 0.050, 0.118, 0.022, 0.052, "jaw"), (0, -0.054, 0.120, 0.098, 0.020, 0.044, "jaw"), (0, -0.048, 0.168, 0.052, 0.018, 0.028, "jaw")], frame=way, origin=where, power=2.4), 0.018)
    s.cut(Loft([(0, -0.028, 0.010, 0.070, 0.014, 0.018, "jaw"), (0, -0.030, 0.100, 0.078, 0.014, 0.018, "jaw"), (0, -0.028, 0.150, 0.045, 0.010, 0.014, "jaw")], frame=way, origin=where), 0.007)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_leg, sculpt_arm, sculpt_head, sculpt_ear):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.420, -0.020)), ("loin", "hips", (0, 0.510, -0.030)), ("spine", "loin", (0, 0.610, -0.040)), ("chest", "spine", (0, 0.700, -0.040)),
    ("neck", "chest", (0, 0.810, 0.040)), ("head", "neck", (0, 0.855, 0.100)), ("jaw", "head", tuple(HEAD_AT + JAW_AT)), ("ear.L", "head", tuple(HEAD_AT + EAR_AT)),
    ("upperarm.L", "chest", (0.225, 0.760, -0.010)), ("forearm.L", "upperarm.L", (0.360, 0.525, -0.030)), ("hand.L", "forearm.L", (0.402, 0.315, 0.070)),
    ("thigh.L", "hips", (0.100, 0.420, -0.015)), ("shin.L", "thigh.L", (0.200, 0.255, 0.092)), ("foot.L", "shin.L", (0.185, 0.082, -0.024)), ("toes.L", "foot.L", (0.194, 0.030, 0.075)),
]


def find_matter(points):
    return np.full(len(points), SKIN)


def dress(points, normals, shares, bones) -> Coat:
    """Хвороблива жовто-зелена шкіра: світле черево, темна спина, бузкові виразки й перетинки вух."""
    folded = np.stack([np.abs(points[:, 0]), points[:, 1], points[:, 2]], 1)
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    speck, patch, blot = wander(points, 34, 3), wander(points, 9, 5), wander(points, 17, 8)
    belly = np.exp(-(((points - [0, 0.54, 0.24]) / [0.17, 0.17, 0.13]) ** 2).sum(1)) + fade(normals[:, 2], 0.2, 0.9) * has("jaw", "neck") * 0.6
    back = fade(-normals[:, 2] + normals[:, 1] * 0.5 + patch * 0.4, 0.2, 1.1)
    sores = sum(np.exp(-(((points - spot) / 0.036) ** 2).sum(1)) for spot in np.array(SORES + BLOTCHES))
    warts = sum(np.exp(-(((folded - spot) / (size * 1.1)) ** 2).sum(1)) for spot, size in WARTS)
    heads = sum(np.exp(-(((points - spot) / 0.017) ** 2).sum(1)) for spot in np.array(SORES))
    web = has("ear") * fade(np.abs(folded[:, 0] - HEAD_AT[0] - EAR_AT[0]), 0.02, 0.06)
    lips = fade(-np.abs(points[:, 1] - (HEAD_AT[1] - 0.045) + (points[:, 2] - HEAD_AT[2]) * 0.25), -0.040, -0.012) * fade(points[:, 2], HEAD_AT[2] + 0.04, HEAD_AT[2] + 0.09) * has("head", "jaw")
    socket = np.exp(-(((folded - HEAD_AT - EYE_AT) / 0.032) ** 2).sum(1) ** 2)
    ends = fade(has("hand", "toes"), 0.4, 1.0)
    pale = np.clip(belly * 0.7 + warts * 0.3 + heads + 0.12 * speck, 0, 1)
    dark = np.clip(back * 0.45 + fade(blot, 0.30, 0.6) * 0.40 + socket * 0.6 + ends * 0.35 + fade(-points[:, 1], -0.30, -0.02) * 0.4, 0, 1)
    warm = np.clip(sores * 0.95 * (1 - heads) + web * 0.8 + lips * 0.75 + fade(patch + blot * 0.5, 0.20, 0.6) * 0.45, 0, 1)
    dye = np.stack([pale, dark, warm, np.clip(0.50 + 0.10 * speck + 0.05 * patch, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero + 0.4, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def build_pieces():
    eye = round_eye(HEAD_AT + EYE_AT, EYE_SIZE, "head")
    paired = [eye]
    rng = np.random.default_rng(4)
    for x, z in ((0.012, 0.188), (0.034, 0.180), (0.056, 0.164), (0.074, 0.138), (0.090, 0.108), (0.098, 0.074)):
        long = rng.uniform(0.018, 0.034)
        paired.append(bend_cone(HEAD_AT + [x, -0.042, z], HEAD_AT + [x * 1.04, -0.042 - long, z + 0.006], 0.0070, "head", TOOTH, sides=5, rings=3))
    for x, z, long in ((0.010, 0.160, 0.022), (0.032, 0.152, 0.040), (0.056, 0.138, 0.024), (0.076, 0.112, 0.046), (0.090, 0.080, 0.022)):
        paired.append(bend_cone(jaw_spot(x, -0.034, z), jaw_spot(x * 1.06, -0.034 + long, z + 0.006), 0.0080, "jaw", TOOTH, sides=5, rings=3))
    for at in range(len(FINGERS)):
        _, middle, tip = find_finger(at)
        way = (tip - middle) / np.linalg.norm(tip - middle)
        paired.append(bend_cone(tip - way * 0.008, tip + way * 0.040 + [0, 0, 0.026], 0.0100, "hand.L", HORN, bow=(0, 0, 0.008), sides=6, rings=3))
    paired.append(bend_cone((0.339, 0.198, 0.143), (0.330, 0.160, 0.175), 0.0090, "hand.L", HORN, sides=6, rings=3))
    for side, long in TOES:
        root = np.array((0.198 + side * 1.35, 0.022, 0.070 + long))
        paired.append(bend_cone(root, root + [side * 0.3, -0.018, 0.038], 0.0110, "toes.L", HORN, bow=(0, 0.006, 0), sides=6, rings=3))
    way = turn(JAW_OPEN)
    palate = Sculpt().add(Loft([(0, -0.040, 0.000, 0.070, 0.006, 0.006, "head"), (0, -0.040, 0.150, 0.052, 0.006, 0.006, "head")], origin=HEAD_AT))
    tongue = Sculpt().add(Loft([(0, -0.032, 0.000, 0.052, 0.012, 0.012, "jaw"), (0, -0.026, 0.090, 0.050, 0.014, 0.012, "jaw"), (0, -0.022, 0.150, 0.038, 0.009, 0.009, "jaw"), (0, -0.052, 0.190, 0.024, 0.007, 0.007, "jaw")], frame=way, origin=HEAD_AT + JAW_AT))
    return [*paired, *(mirror(piece) for piece in paired), carve_piece(palate, 0.006, 240, "head", GUM), carve_piece(tongue, 0.005, 300, "jaw", GUM)]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 1.0, False, SKIN, 6
PLANS = {0: {"body": 24000}}
FOCUSES = [((0, 0.87, 0.26), 0.22, 2.4), ((0.41, 0.24, 0.10), 0.13, 1.5), ((-0.41, 0.24, 0.10), 0.13, 1.5)]
VIEWS = [(90, 0, (0, .55, .0), 1.8), (40, 8, (0, .55, 0), 1.8), (0, 2, (0, .55, 0), 1.8), (160, 15, (0, .55, 0), 1.8)]
HEAD_VIEWS = [(0, 0, (0, .88, .15), .7), (50, 8, (0, .88, .12), .75)]
FACTS = {
    "family": "biped", "jawOpen": JAW_OPEN - REST_GAPE, "legs": [{"joints": [f"{name}.{side}" for name in ("thigh", "shin", "foot", "toes")]} for side in "LR"], "arms": [[f"{name}.{side}" for name in ("upperarm", "forearm", "hand")] for side in "LR"],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck", "head"], "tail": [], "ears": ["ear.L", "ear.R"],
}
