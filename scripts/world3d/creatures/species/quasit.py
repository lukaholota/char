"""Квазіт: жабоподібний чортик із величезними чорними очима, довгими кільчастими рогами й товстим хвостом. Зріст близько 0,6 м."""
import numpy as np

from pieces import GUM, HORN, SKIN, TOOTH, bend_cone, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.imp import ARMS, LEGS, BONES as IMP_BONES, find_matter, grow_claws, sculpt_arm, sculpt_ear, sculpt_leg, sculpt_tail, stain, stretch_between
from species.painting import fade, wander
from fur import Coat

HEAD_AT, JAW_AT, JAW_OPEN, REST_GAPE = np.array([0, 0.950, 0.140]), np.array([0, -0.030, -0.020]), 24, 14
EYE_AT, EYE_SIZE, EYE_WAY, EYE_BEAD = np.array([0.074, 0.046, 0.074]), 0.037, (0.45, 0.08, 0.89), True
EAR_AT, EAR_WAY = np.array([0.130, 0.000, -0.030]), turn(-10, 18, -82)
TAIL = ((0, 0.515, -0.085), (0, 0.480, -0.200), (0, 0.425, -0.305), (0, 0.385, -0.415), (0, 0.385, -0.525), (0, 0.440, -0.605), (0, 0.535, -0.615), (0, 0.605, -0.560))
TAIL_GIRTH = (0.066, 0.058, 0.050, 0.043, 0.036, 0.030, 0.023, 0.012)
WARTS = (((0.092, 0.835, -0.098), 0.020), ((0.040, 0.730, -0.122), 0.015), ((0.120, 0.775, -0.070), 0.017), ((0.026, 0.875, -0.096), 0.012))


def head_lump(center, radii, frame=None):
    return Lump(HEAD_AT + np.asarray(center, float), radii, "head", frame)


def jaw_spot(*point):
    return HEAD_AT + JAW_AT + turn(JAW_OPEN) @ np.array(point, float)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.470, -0.060, 0.070, 0.062, 0.070, "hips"), (0, 0.545, -0.040, 0.112, 0.090, 0.110, "hips"), (0, 0.630, -0.020, 0.118, 0.092, 0.118, "loin"),
        (0, 0.720, -0.025, 0.112, 0.096, 0.095, "spine"), (0, 0.805, -0.015, 0.130, 0.110, 0.092, "chest"), (0, 0.875, 0.015, 0.098, 0.078, 0.062, "chest"),
    ], power=2.2), 0.025)
    s.add(Lump((0.052, 0.825, -0.078), (0.072, 0.070, 0.056), "chest", turn(20, 0, -20)), 0.045)
    for spot, size in WARTS:
        s.add(Lump(spot, (size,) * 3, "chest" if spot[1] > 0.76 else "spine"), 0.008)
    s.cut(Lump((0, 0.585, 0.090), (0.008, 0.007, 0.018), "loin"), 0.008)
    s.add(stretch_between((0, 0.850, 0.000), (0, 0.930, 0.085), 0.078, 0.068, "neck", "head"), 0.035)


def sculpt_head(s: Sculpt):
    s.add(head_lump((0, 0.020, -0.010), (0.132, 0.086, 0.108)), 0.03)
    s.add(head_lump((0, -0.012, 0.062), (0.108, 0.044, 0.072)), 0.028)
    s.add(head_lump((0.070, 0.048, 0.050), (0.052, 0.046, 0.046)), 0.016)
    s.cut(head_lump(EYE_AT + [0, 0, 0.006], (0.033, 0.033, 0.030), turn(0, 24)), 0.005)
    s.add(head_lump((0.078, 0.084, 0.076), (0.046, 0.014, 0.030), turn(18, 24, 18)), 0.007)
    s.cut(head_lump((0.014, 0.004, 0.136), (0.005, 0.008, 0.010), turn(0, 26, 24)), 0.004)
    for spot, size in (((0.020, 0.094, 0.040), 0.013), ((0.108, 0.010, 0.066), 0.012), ((0.046, 0.076, -0.046), 0.016), ((0.030, -0.006, 0.124), 0.008)):
        s.add(head_lump(spot, (size,) * 3), 0.007)
    s.cut(Loft([(0, -0.046, -0.010, 0.112, 0.009, 0.020, "head"), (0, -0.049, 0.070, 0.108, 0.009, 0.024, "head"), (0, -0.052, 0.160, 0.074, 0.009, 0.026, "head")], origin=HEAD_AT, power=2.6), 0.006)
    way, where = turn(JAW_OPEN), HEAD_AT + JAW_AT
    s.add(Loft([(0, -0.028, -0.010, 0.108, 0.020, 0.040, "jaw"), (0, -0.038, 0.050, 0.108, 0.016, 0.042, "jaw"), (0, -0.038, 0.110, 0.080, 0.014, 0.032, "jaw"), (0, -0.032, 0.146, 0.038, 0.012, 0.020, "jaw")], frame=way, origin=where, power=2.4), 0.014)
    s.cut(Loft([(0, -0.020, 0.010, 0.076, 0.012, 0.016, "jaw"), (0, -0.022, 0.090, 0.072, 0.012, 0.016, "jaw"), (0, -0.020, 0.128, 0.036, 0.008, 0.010, "jaw")], frame=way, origin=where), 0.006)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    sculpt_trunk(s)
    sculpt_leg(s)
    sculpt_arm(s)
    sculpt_head(s)
    sculpt_ear(s, HEAD_AT + EAR_AT, EAR_WAY)
    sculpt_tail(s, TAIL, TAIL_GIRTH)
    return s


KEPT = ("hips", "loin", "spine", "chest", "upperarm.L", "forearm.L", "hand.L", "thigh.L", "shin.L", "foot.L", "toes.L")
BONES = [
    *(row for row in IMP_BONES if row[0] in KEPT),
    ("neck", "chest", (0, 0.875, 0.015)), ("head", "neck", (0, 0.925, 0.085)), ("jaw", "head", tuple(HEAD_AT + JAW_AT)), ("ear.L", "head", tuple(HEAD_AT + EAR_AT)),
    *((f"tail{at + 1}", f"tail{at}" if at else "hips", TAIL[at]) for at in range(len(TAIL) - 1)),
]


def dress(points, normals, shares, bones) -> Coat:
    """Жовто-зелена шкіра: бліде черево, темні плями на спині й хвості, руді кисті та ступні."""
    folded = np.stack([np.abs(points[:, 0]), points[:, 1], points[:, 2]], 1)
    has = lambda *names: sum((shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names), np.zeros(len(points)))
    speck, patch, blot = wander(points, 40, 23), wander(points, 12, 25), wander(points, 24, 28)
    belly = fade(normals[:, 2] - normals[:, 1] * 0.3, 0.0, 0.8) * fade(points[:, 2], -0.02, 0.06) * has("hips", "loin", "spine", "chest", "neck", "jaw")
    back = fade(-normals[:, 2] + normals[:, 1] * 0.4 + patch * 0.3, 0.3, 1.2)
    spots = fade(blot, 0.28, 0.48) * np.clip(back + has(*(f"tail{at}" for at in range(1, 8))), 0, 1)
    socket = np.exp(-(((folded - HEAD_AT - EYE_AT) / 0.050) ** 2).sum(1) ** 2)
    lips = fade(-np.abs(points[:, 1] - (HEAD_AT[1] - 0.047)), -0.024, -0.008) * fade(points[:, 2], HEAD_AT[2] + 0.02, HEAD_AT[2] + 0.07) * has("head", "jaw")
    warm = np.clip(fade(has("hand", "toes", "foot"), 0.2, 0.9) + has("ear") * fade(normals[:, 2], -0.1, 0.6) + fade(patch + blot * 0.5, 0.3, 0.7) * 0.5, 0, 1)
    pale = np.clip(belly * 0.85 + 0.14 * speck, 0, 1)
    dark = np.clip(back * 0.40 + spots * 0.8 + socket * 0.5 + lips * 0.8, 0, 1)
    dye = np.stack([pale, dark, warm, np.clip(0.50 + 0.10 * speck + 0.05 * patch, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero + 0.4, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def grow_horns():
    root = HEAD_AT + [0.058, 0.084, -0.006]
    return [bend_cone(root, HEAD_AT + [0.215, 0.330, -0.090], 0.028, "head", HORN, bow=(0.078, -0.010, 0.030), sides=9, rings=24, ridges=0.16)]


def grow_teeth():
    pieces = []
    for x, z, long in ((0.012, 0.138, 0.022), (0.034, 0.132, 0.014), (0.056, 0.120, 0.028), (0.076, 0.100, 0.012), (0.090, 0.072, 0.018)):
        pieces.append(bend_cone(HEAD_AT + [x, -0.040, z], HEAD_AT + [x * 1.02, -0.040 - long, z + 0.004], 0.0062, "head", TOOTH, sides=5, rings=3))
    for x, z, long in ((0.022, 0.130, 0.020), (0.046, 0.118, 0.012), (0.068, 0.096, 0.022), (0.084, 0.064, 0.012)):
        pieces.append(bend_cone(jaw_spot(x, -0.022, z), jaw_spot(x * 1.03, -0.022 + long, z + 0.004), 0.0060, "jaw", TOOTH, sides=5, rings=3))
    return pieces


def build_pieces():
    paired = [round_eye(HEAD_AT + EYE_AT, EYE_SIZE, "head"), *grow_horns(), *grow_teeth(), *grow_claws()]
    way = turn(JAW_OPEN)
    palate = Sculpt().add(Loft([(0, -0.044, 0.000, 0.076, 0.006, 0.006, "head"), (0, -0.044, 0.112, 0.054, 0.006, 0.006, "head")], origin=HEAD_AT))
    tongue = Sculpt().add(Loft([(0, -0.022, 0.000, 0.046, 0.010, 0.010, "jaw"), (0, -0.018, 0.075, 0.044, 0.012, 0.010, "jaw"), (0, -0.022, 0.128, 0.024, 0.007, 0.007, "jaw")], frame=way, origin=HEAD_AT + JAW_AT))
    return [*paired, *(mirror(piece) for piece in paired), carve_piece(palate, 0.005, 200, "head", GUM), carve_piece(tongue, 0.004, 300, "jaw", GUM)]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 0.48, False, SKIN, 6
PLANS = {0: {"body": 24000}}
FOCUSES = [((0, 0.95, 0.24), 0.20, 2.4), ((0.32, 0.42, 0.13), 0.13, 1.6), ((-0.32, 0.42, 0.13), 0.13, 1.6)]
VIEWS = [(90, 0, (0, .6, -.1), 1.9), (40, 8, (0, .6, 0), 1.9), (0, 2, (0, .6, 0), 1.9), (160, 15, (0, .6, 0), 1.9)]
HEAD_VIEWS = [(0, 0, (0, .97, .15), .75), (50, 8, (0, .97, .12), .8)]
FACTS = {
    "family": "biped", "jawOpen": JAW_OPEN - REST_GAPE, "legs": LEGS, "arms": ARMS,
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck", "head"], "tail": [f"tail{at + 1}" for at in range(len(TAIL) - 1)], "ears": ["ear.L", "ear.R"],
}
