"""Велетенська змія, у спокої випростана вздовж Z. Одиниця — метр; відлік іде від кінчика морди."""
import numpy as np

from fur import Coat
from pieces import GUM, KEEL, TOOTH, bend_cone, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, mix, wander

NOSE, LONG = 1.20, 3.30
# Відстань від носа → півширина й висота: вузька шия, товстий тулуб, довгий тонкий хвіст.
GIRTH = np.array([(0.20, 0.044, 0.042), (0.30, 0.036, 0.037), (0.42, 0.041, 0.042), (0.70, 0.058, 0.057), (1.10, 0.077, 0.073), (1.60, 0.085, 0.080), (2.00, 0.078, 0.074), (2.35, 0.062, 0.060), (2.65, 0.045, 0.044), (2.95, 0.028, 0.028), (3.18, 0.014, 0.014), (3.30, 0.005, 0.005)])
NECK, BACK = [0.775, 0.665, 0.555, 0.445, 0.335], [0.885 + 0.115 * (at + 1) for at in range(20)]
NODES = [("head", 0.225), *((f"neck{5 - at}", spot) for at, spot in enumerate(reversed(NECK))), ("chest", 0.885), *((f"back{at + 1}", spot) for at, spot in enumerate(BACK))]
HEAD_AT, JAW_OPEN = np.array([0, 0.052, NOSE - 0.215]), 26
JAW_AT = np.array([0, -0.010, 0.025])
EYE_AT, EYE_SIZE, EYE_WAY, EYE_SLIT = np.array([0.0530, 0.0215, 0.1190]), 0.0135, (0.86, 0.22, 0.45), True


def find_girth(far):
    return np.interp(far, GIRTH[:, 0], GIRTH[:, 1]), np.interp(far, GIRTH[:, 0], GIRTH[:, 2])


def lie(far):
    """Середина тіла на такій висоті, щоб черево торкалося землі."""
    return np.array([0, find_girth(far)[1] * 0.94, NOSE - far])


def head_loft(stations, tilt=0, origin=(0, 0, 0), **looks):
    return Loft(stations, frame=turn(tilt), origin=HEAD_AT + origin, **looks)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    rows = []
    for name, far in [*NODES[1:], ("back20", 3.25), ("back20", LONG)]:
        wide, tall = find_girth(far)
        rows.append((*lie(far), wide, tall * 1.04, tall * 0.94, name))
    s.add(Loft(rows[::-1], power=2.1, steps=6), 0.02)
    # Череп: широкі щелепні кути, вузька шия, пласка морда з гострим краєм над оком.
    s.add(head_loft([(0, 0.000, -0.120, 0.037, 0.038, 0.037, "neck5"), (0, 0.003, -0.060, 0.060, 0.038, 0.035, "head"), (0, 0.008, 0.000, 0.091, 0.041, 0.032, "head"), (0, 0.009, 0.070, 0.074, 0.036, 0.026, "head"), (0, 0.004, 0.135, 0.049, 0.030, 0.022, "head"), (0, 0.000, 0.185, 0.037, 0.024, 0.019, "head"), (0, -0.002, 0.212, 0.024, 0.016, 0.014, "head")], caps=(0.6, 0.45), power=2.5), 0.03)
    s.add(Lump(HEAD_AT + [0.060, 0.002, -0.012], (0.036, 0.030, 0.052), "head", turn(0, 12)), 0.025)
    s.cut(Lump(HEAD_AT + EYE_AT + [0.008, 0.0, 0.002], (0.012, 0.0105, 0.016), "head", turn(0, 18)), 0.006)
    s.add(Lump(HEAD_AT + [0.0445, 0.0325, 0.108], (0.0125, 0.0075, 0.038), "head", turn(8, 14, -20)), 0.013)
    s.cut(Lump(HEAD_AT + [0.0225, 0.008, 0.196], (0.004, 0.0035, 0.005), "head"), 0.003)
    s.cut(Lump(HEAD_AT + [0.041, 0.006, 0.160], (0.005, 0.0045, 0.0065), "head"), 0.003)
    s.cut(Lump(HEAD_AT + [0, -0.030, 0.130], (0.040, 0.016, 0.095), "head"), 0.008)
    s.add(head_loft([(0, 0.000, -0.045, 0.064, 0.012, 0.028, "jaw"), (0, -0.002, 0.005, 0.082, 0.018, 0.026, "jaw"), (0, -0.004, 0.075, 0.062, 0.015, 0.019, "jaw"), (0, -0.004, 0.130, 0.040, 0.010, 0.015, "jaw"), (0, -0.003, 0.180, 0.021, 0.006, 0.010, "jaw")], JAW_OPEN, JAW_AT, power=2.4), 0.012)
    return s


BONES = [
    ("chest", None, lie(0.885)), *((f"neck{at + 1}", f"neck{at}" if at else "chest", lie(far)) for at, far in enumerate(NECK)), ("head", "neck5", (0, 0.050, NOSE - 0.225)), ("jaw", "head", HEAD_AT + JAW_AT), ("tongue", "head", HEAD_AT + [0, -0.014, 0.10]), ("fang", "head", HEAD_AT + [0, -0.017, 0.166]),
    *((f"back{at + 1}", f"back{at}" if at else "chest", lie(far)) for at, far in enumerate(BACK)),
]


def dress(points, normals, shares, bones) -> Coat:
    """Темні сідла вздовж хребта з блідою облямівкою, менші плями на боках, світле черево."""
    side, far = np.abs(points[:, 0]), NOSE - points[:, 2]
    wide, tall = find_girth(far)
    around = np.degrees(np.arctan2(side, points[:, 1] - tall * 0.94))
    speck, patch = wander(points, 34, 3), wander(points, 8, 5)
    face = fade(-far, -0.27, -0.20)
    beat = (far - 0.30) / 0.205 + patch * 0.10
    saddle = 58 * (0.55 + 0.45 * np.cos(beat * 2 * np.pi)) + speck * 4 - around
    spots = 20 - np.hypot((((beat + 0.5) % 1) - 0.5) * 70, around - 92) + speck * 3
    shape = np.maximum(saddle, spots)
    body = 1 - face
    dark = fade(shape, 0, 5) * body
    rim = fade(-np.abs(shape + 4), -6, -2) * body
    belly = fade(around, 118, 132)
    stripe = fade(-np.abs(points[:, 1] - HEAD_AT[1] - 0.012 + (far - 0.10) * 0.10), -0.013, -0.008) * fade(-far, -0.26, -0.21) * fade(far, 0.07, 0.10) * fade(side, 0.02, 0.04)
    crown = fade(-np.abs(side - 0.012 - (far - 0.05) * 0.16), -0.012, -0.004) * face * fade(normals[:, 1], 0.4, 0.8) * fade(far, 0.05, 0.08)
    dark = np.clip(dark * (1 - fade(shape, 14, 30) * 0.30) + stripe * 0.95 + crown * 0.6, 0, 1) * (1 - belly)
    pale = np.clip(rim * 0.75 + belly * 0.92 + face * fade(-normals[:, 1], -0.1, 0.5) * 0.7 * (1 - stripe), 0, 1)
    warm = np.clip(0.35 + patch * 0.3 + fade(shape, 12, 30) * 0.5, 0, 1) * (1 - belly)
    dye = np.stack([pale, dark, warm, np.clip(0.52 + 0.05 * speck, 0, 1)], 1)
    still = np.tile([0.0, 0, -1], (len(points), 1))
    return Coat(dye, belly * body, still, 0 * far + 0.01, 0 * far + 0.01, 0 * far, np.zeros(len(points), int))


def find_station(points):
    """Висота осі тіла: від неї шейдер відлічує ряди луски; один — це 20 см."""
    return find_girth(NOSE - points[:, 2])[1] * 0.94 / 0.2


def build_pieces():
    tilt = turn(JAW_OPEN)
    in_jaw = lambda point: HEAD_AT + JAW_AT + tilt @ np.asarray(point, float)
    palate = Sculpt().add(head_loft([(0, -0.018, 0.02, 0.043, 0.008, 0.006, "head"), (0, -0.018, 0.09, 0.037, 0.010, 0.006, "head"), (0, -0.016, 0.170, 0.017, 0.008, 0.005, "head")]))
    floor = Sculpt().add(head_loft([(0, 0.002, -0.01, 0.046, 0.006, 0.008, "jaw"), (0, 0.001, 0.08, 0.038, 0.005, 0.008, "jaw"), (0, 0.000, 0.160, 0.014, 0.004, 0.006, "jaw")], JAW_OPEN, JAW_AT))
    paired = [round_eye(HEAD_AT + EYE_AT, EYE_SIZE, "head")]
    fang = HEAD_AT + [0.0215, -0.017, 0.166]
    paired.append(bend_cone(fang, fang + [0.001, -0.052, -0.016], 0.0058, "fang", TOOTH, bow=(0, 0, 0.007), sides=6, rings=5))
    for far in (0.055, 0.085, 0.115):
        root = HEAD_AT + [0.040 - far * 0.08, -0.018, far]
        paired.append(bend_cone(root, root + [0, -0.014, -0.006], 0.0030, "head", TOOTH, sides=4, rings=2, detail=0))
    for far in (0.080, 0.110, 0.140):
        root = in_jaw((0.044 - far * 0.17, 0.005, far))
        paired.append(bend_cone(root, root + tilt @ np.array([0, 0.014, -0.005]), 0.0028, "jaw", TOOTH, sides=4, rings=2, detail=0))
    tongue = HEAD_AT + [0, -0.016, 0.060]
    split = tongue + [0, -0.002, 0.095]
    stem = bend_cone(tongue, split + [0, 0, 0.004], 0.0060, "tongue", GUM, sides=5, rings=2, flat=0.5)
    paired.append(bend_cone(split, split + [0.014, 0.004, 0.045], 0.0034, "tongue", GUM, bow=(0.002, 0, 0), sides=4, rings=3))
    return [*paired, *(mirror(piece) for piece in paired), stem, carve_piece(palate, 0.005, 260, "head", GUM), carve_piece(floor, 0.005, 260, "jaw", GUM)]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 1.0, False, KEEL, 22
FOCUSES = [((0, 0.06, NOSE - 0.12), 0.20, 2.6)]
VIEWS = [(90, 0, (0, .1, -.4), 3.4), (30, 40, (0, .1, 0.4), 1.8), (0, 4, (0, .1, 1), .5), (90, 90, (0, .1, 0.6), 1.4)]
HEAD_VIEWS = [(90, 0, (0, .06, 1.08), .34), (40, 18, (0, .06, 1.08), .34), (0, 0, (0, .06, 1.08), .34), (0, 88, (0, .06, 1.05), .4)]
FACTS = {
    "family": "serpent", "jawOpen": JAW_OPEN, "legs": [], "spine": ["chest"], "neck": ["neck1", "neck2", "neck3", "neck4", "neck5", "head"],
    "tail": [f"back{at + 1}" for at in range(20)], "ears": [], "fangs": ["tongue"],
}
