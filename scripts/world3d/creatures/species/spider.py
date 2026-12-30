"""Велетенський павук-мисливець. Одиниця — метр; голова дивиться на +Z, ноги розставлені вбік."""
import numpy as np

from fur import Coat
from pieces import HORN, bend_cone, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import blend_table, fade, mix, wander

# Корінь ноги, кут від погляду, довжина: перша й остання пари довші, як у мисливців.
LEGS = (((0.105, 0.395, 0.235), 30, 1.06), ((0.150, 0.400, 0.135), 66, 0.94), ((0.155, 0.400, 0.020), 104, 0.88), ((0.125, 0.395, -0.085), 146, 1.16))
# Коліно, стопа й кінчик: відстань від тіла й висота.
BENDS = ((0.0, 0.395), (0.385, 0.735), (0.715, 0.335), (0.985, 0.012))
JAW_AT, JAW_OPEN = np.array([0, 0.405, 0.330]), 34
PALP_AT, PALP_WAY = np.array([0.075, 0.375, 0.330]), 13
EYES = (((0.036, 0.505, 0.392), 0.0245), ((0.082, 0.520, 0.335), 0.0205), ((0.088, 0.488, 0.362), 0.0125), ((0.020, 0.462, 0.415), 0.0120))
EYE_WAY = (0.35, 0.10, 0.93)
# У павука око суцільне: райдужка з зіницею читалася мультяшною.
EYE_BEAD = True


def leg_name(at, link):
    return f"leg{at + 1}{'abcd'[link]}.L"


def leg_spot(at, link):
    root, angle, long = LEGS[at]
    far, high = BENDS[link]
    return np.array(root) * [1, 0, 1] + turn(0, angle) @ np.array([0, 0, far * long]) + [0, high, 0]


def sculpt_leg(s: Sculpt, at):
    root, angle, long = LEGS[at]
    frame, origin = turn(0, angle), np.array(root) * [1, 0, 1]
    a, b, c, d = (leg_name(at, link) for link in range(4))
    row = lambda far, high, wide, name, tall=1.0: (0, high, far * long, wide, wide * tall, wide * tall, name)
    # Стегно товсте й здуте, далі нога тоншає до кігтя; суглоби трохи ширші за членики.
    s.add(Loft([row(-0.02, 0.388, 0.040, a), row(0.055, 0.425, 0.043, a), row(0.16, 0.555, 0.056, a, 1.12), row(0.29, 0.680, 0.050, a, 1.1), row(0.365, 0.733, 0.036, a)], frame=frame, origin=origin), 0.035)
    s.add(Loft([row(0.355, 0.735, 0.037, b), row(0.415, 0.725, 0.043, b), row(0.455, 0.675, 0.036, b), row(0.545, 0.545, 0.041, b, 1.1), row(0.655, 0.410, 0.033, b), row(0.712, 0.338, 0.026, b)], frame=frame, origin=origin), 0.014)
    s.add(Loft([row(0.708, 0.345, 0.027, c), row(0.775, 0.250, 0.028, c), row(0.880, 0.112, 0.021, c), row(0.915, 0.070, 0.018, d), row(0.945, 0.044, 0.021, d), row(0.980, 0.020, 0.012, d)], frame=frame, origin=origin), 0.012)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    s.add(Loft([(0, 0.415, -0.175, 0.060, 0.050, 0.045, "chest"), (0, 0.430, -0.09, 0.148, 0.088, 0.070, "chest"), (0, 0.445, 0.05, 0.186, 0.104, 0.075, "chest"), (0, 0.452, 0.19, 0.155, 0.104, 0.070, "chest"), (0, 0.460, 0.30, 0.108, 0.095, 0.066, "head"), (0, 0.462, 0.37, 0.084, 0.076, 0.056, "head")], caps=(0.6, 0.55), power=2.15), 0.02)
    # Борозни головогрудей сходяться до ямки посередині.
    s.cut(Lump((0, 0.560, 0.030), (0.012, 0.022, 0.050), "chest"), 0.05)
    for z, angle in ((0.205, 40), (0.100, 72), (-0.010, 106), (-0.085, 140)):
        s.cut(Loft([(0, 0.565, 0.03, 0.010, 0.016, 0.016, "chest"), (0, 0.500, 0.185, 0.009, 0.014, 0.014, "chest")], frame=turn(0, angle), origin=(0, 0, 0.02)), 0.035)
    s.add(Loft([(0, 0.420, -0.160, 0.034, 0.032, 0.032, "abdomen"), (0, 0.435, -0.225, 0.040, 0.038, 0.038, "abdomen")]), 0.02)
    s.add(Loft([(0, 0.450, -0.240, 0.115, 0.105, 0.095, "abdomen"), (0, 0.500, -0.36, 0.215, 0.185, 0.160, "abdomen"), (0, 0.520, -0.52, 0.262, 0.222, 0.195, "abdomen"), (0, 0.495, -0.70, 0.232, 0.200, 0.180, "abdomen"), (0, 0.435, -0.86, 0.125, 0.115, 0.110, "abdomen"), (0, 0.395, -0.93, 0.050, 0.046, 0.045, "abdomen")], caps=(0.8, 0.8)), 0.03)
    for x, z, long in ((0.020, -0.945, 0.055), (0.032, -0.925, 0.075)):
        s.add(Loft([(x, 0.385, z + 0.03, 0.019, 0.019, 0.019, "abdomen"), (x * 1.5, 0.372, z - long, 0.007, 0.007, 0.007, "abdomen")]), 0.012)
        s.add(Loft([(-x, 0.385, z + 0.03, 0.019, 0.019, 0.019, "abdomen"), (-x * 1.5, 0.372, z - long, 0.007, 0.007, 0.007, "abdomen")]), 0.012)
    for at in range(4):
        sculpt_leg(s, at)
    # Хеліцери: масивні, з іклами на кінцях.
    s.add(Loft([(0.050, 0.030, 0.020, 0.048, 0.052, 0.046, "fang.L"), (0.056, -0.005, 0.090, 0.058, 0.068, 0.058, "fang.L"), (0.053, -0.090, 0.112, 0.048, 0.052, 0.048, "fang.L"), (0.043, -0.142, 0.094, 0.028, 0.028, 0.028, "fang.L")], origin=JAW_AT), 0.012)
    s.add(Loft([(0, 0.000, -0.02, 0.031, 0.033, 0.031, "palp.L"), (0, 0.045, 0.085, 0.034, 0.037, 0.034, "palp.L"), (0, 0.030, 0.150, 0.027, 0.029, 0.027, "palptip.L"), (0, -0.090, 0.215, 0.031, 0.032, 0.031, "palptip.L"), (0, -0.200, 0.232, 0.022, 0.022, 0.022, "palptip.L")], frame=turn(0, PALP_WAY), origin=PALP_AT), 0.012)
    return s


def in_palp(point):
    return PALP_AT + turn(0, PALP_WAY) @ np.asarray(point, float)


BONES = [
    ("chest", None, (0, 0.420, 0.03)), ("head", "chest", (0, 0.450, 0.235)), ("fang.L", "head", JAW_AT + [0.040, 0.025, 0.02]), ("palp.L", "head", PALP_AT), ("palptip.L", "palp.L", in_palp((0, 0.040, 0.120))), ("abdomen", "chest", (0, 0.425, -0.195)),
    *[(leg_name(at, link), "chest" if link == 0 else leg_name(at, link - 1), leg_spot(at, link)) for at in range(4) for link in range(4)],
]
WAYS = {leg_name(at, link): leg_spot(at, min(link + 1, 3)) - leg_spot(at, min(link, 2)) for at in range(4) for link in range(4)}
COMB = {"chest": (0, 0.05, -1), "head": (0, 0.2, -1), "fang.L": (0.1, -1, 0.2), "palp.L": (0, 0.2, 1), "palptip.L": (0, -1, 0.3), "abdomen": (0, -0.1, -1), **{name: way / np.linalg.norm(way) for name, way in WAYS.items()}}
LONG = {"chest": 0.036, "head": 0.034, "fang.L": 0.036, "palp.L": 0.070, "palptip.L": 0.076, "abdomen": 0.066, **{leg_name(at, link): (0.052, 0.054, 0.046, 0.030)[link] for at in range(4) for link in range(4)}}


def dress(points, normals, shares, bones) -> Coat:
    """Кільця на ногах, «сонце» на головогрудях, шеврони на черевці."""
    side, up, ahead, facing = np.abs(points[:, 0]), points[:, 1], points[:, 2], normals[:, 1]
    has = lambda word: sum(shares[:, at] for at, name in enumerate(bones) if name.startswith(word))
    legs, belly, chest, face = has("leg"), has("abdomen"), has("chest"), has("head")
    speck, patch = wander(points, 30, 3), wander(points, 7, 5)
    roots = np.array([np.array(root) for root, _, _ in LEGS])
    long = np.array([size for _, _, size in LEGS])
    share_by_leg = np.stack([has(f"leg{at + 1}") for at in range(4)], 1)
    far = (np.hypot(side[:, None] - roots[:, 0], ahead[:, None] - roots[:, 2]) / long * share_by_leg).sum(1) / np.maximum(share_by_leg.sum(1), 1e-6)
    ring = lambda middle, wide: fade(-np.abs(far + speck * 0.008 - middle), -wide, -wide * 0.45)
    rings = np.clip(ring(0.215, 0.040) * 0.55 + ring(0.445, 0.050) + ring(0.610, 0.032) * 0.7 + ring(0.745, 0.040) + ring(0.890, 0.030) * 0.8, 0, 1) * legs
    top = fade(facing, 0.05, 0.6)
    rows = np.abs(((-ahead - side * 0.75 - 0.30) / 0.125) % 1 - 0.5)
    chevrons = fade(-rows, -0.20, -0.09) * fade(0.225 - side, 0, 0.03) * top * belly * fade(-ahead, 0.33, 0.40)
    heart = fade(0.040 - side - np.abs(-ahead - 0.38) * 0.12, 0, 0.015) * top * belly * fade(ahead, -0.62, -0.5)
    rays = fade(np.cos(np.arctan2(side, ahead - 0.02) * 9.0), 0.45, 0.9) * fade(np.hypot(side, ahead - 0.02), 0.05, 0.10) * top * chest
    middle = fade(0.030 - side, -0.012, 0.006) * top * (chest + face)
    pale = np.clip(rings * 0.75 + chevrons * 0.80 + rays * 0.35 + middle * 0.6 + fade(-facing, 0.2, 0.9) * 0.28 * (belly + chest) + has("palp") * fade(-np.abs(up - 0.385), -0.035, -0.012) * 0.7, 0, 1)
    dark = np.clip(heart * 0.9 + legs * (1 - rings) * (0.30 + 0.30 * fade(far, 0.60, 0.95)) + belly * top * (1 - chevrons) * 0.45 + has("fang") * 0.85 + has("palptip") * fade(0.34 - up, 0, 0.06) * 0.7 + 0.12 * speck, 0, 1)
    warm = np.clip(0.35 * belly * (1 - top) + 0.25 * legs * fade(-far, -0.35, -0.05) + patch * 0.15 + 0.3 * has("fang"), 0, 1)
    seams = np.clip(ring(0.365, 0.014) + ring(0.712, 0.012), 0, 1) * legs
    bare = np.clip(seams * 0.7 + fade(-np.abs(ahead + 0.195), -0.030, -0.012) * (belly + chest), 0, 1)
    comb = blend_table(COMB, shares, bones)
    comb[:, 0] += np.sign(points[:, 0]) * 0.35 * belly
    # Щетина росте врізнобій: між короткою стирчать поодинокі довгі волоски.
    length = blend_table(LONG, shares, bones) * (1 - bare) * np.clip(0.80 + 0.55 * wander(points, 75, 13), 0.35, 1.7)
    length = mix(length, 0.030, fade(ahead, 0.30, 0.36) * face)
    return Coat(np.stack([pale, dark, warm, np.clip(0.5 + 0.08 * speck + 0.05 * patch, 0, 1)], 1), bare, comb, length, 0.004 + length * 0.11, 0.30 + 0.22 * belly + 0.10 * legs, np.where(speck > -0.5, 1, 0))


def build_pieces():
    paired = [round_eye(np.array(at), size, "head", detail=0 if size > 0.02 else 1) for at, size in EYES]
    root = JAW_AT + [0.046, -0.142, 0.094]
    paired.append(bend_cone(root, root + [-0.020, -0.130, -0.048], 0.025, "fang.L", HORN, bow=(0, -0.014, 0.042), sides=8, rings=6))
    for at, (_, angle, _) in enumerate(LEGS):
        tip = leg_spot(at, 3)
        for lean in (-16, 16):
            way = turn(0, angle + lean)
            start = tip + way @ np.array([0, 0.012, -0.012])
            paired.append(bend_cone(start, start + way @ np.array([0, -0.018, 0.040]), 0.0075, leg_name(at, 3), HORN, bow=(0, 0.010, 0), sides=5, rings=3))
    return [*paired, *(mirror(piece) for piece in paired)]


SCALE, HAS_CARDS, SMOOTH_ROUNDS = 1.0, True, 5
FOCUSES = [((0, 0.47, 0.36), 0.16, 2.0)]
VIEWS = [(90, 0, (0, .35, -.15), 2.2), (40, 14, (0, .35, -.1), 2.4), (0, 4, (0, .35, 0), 2.4), (160, 35, (0, .35, -.1), 2.4)]
HEAD_VIEWS = [(90, 0, (0, .42, .35), .7), (30, 12, (0, .42, .35), .7), (0, 0, (0, .42, .35), .7), (45, 60, (0, .4, .1), 1.3)]
FACTS = {
    "family": "multileg", "jawOpen": 0, "legs": [{"joints": [leg_name(at, link)[:-1] + way for link in range(4)]} for at in range(4) for way in "LR"],
    "spine": ["chest"], "neck": ["head"], "tail": ["abdomen"], "ears": ["palp.L", "palp.R"], "fangs": ["fang.L", "fang.R"],
}
