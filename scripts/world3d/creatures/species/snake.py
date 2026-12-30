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
# Голова й тулуб товщі за натуральні: тонка змія на столі губилась.
THICKNESS = np.array([(0.20, 1.1), (0.40, 1.1), (0.75, 1.28), (2.35, 1.28), (3.30, 1.0)])
GIRTH[:, 1:] *= np.interp(GIRTH[:, 0], THICKNESS[:, 0], THICKNESS[:, 1])[:, None]
NECK, BACK = [0.775, 0.665, 0.555, 0.445, 0.335], [0.885 + 0.115 * (at + 1) for at in range(20)]
NODES = [("head", 0.225), *((f"neck{5 - at}", spot) for at, spot in enumerate(reversed(NECK))), ("chest", 0.885), *((f"back{at + 1}", spot) for at, spot in enumerate(BACK))]
HEAD_AT, JAW_OPEN, REST_GAPE = np.array([0, 0.052, NOSE - 0.215]), 26, 9
HEAD_SIZE = 1.38
JAW_AT = np.array([0, -0.010, 0.025])
EYE_AT, EYE_SIZE, EYE_WAY, EYE_SLIT = np.array([0.0530, 0.0215, 0.1190]), 0.0135, (0.86, 0.22, 0.45), True


def find_girth(far):
    return np.interp(far, GIRTH[:, 0], GIRTH[:, 1]), np.interp(far, GIRTH[:, 0], GIRTH[:, 2])


def lie(far):
    """Середина тіла на такій висоті, щоб черево торкалося землі."""
    return np.array([0, find_girth(far)[1] * 0.94, NOSE - far])


def at_head(offset):
    return HEAD_AT + np.asarray(offset, float) * HEAD_SIZE


def head_loft(stations, tilt=0, origin=(0, 0, 0), **looks):
    grown = [(*(value * HEAD_SIZE for value in row[:6]), row[6]) for row in stations]
    return Loft(grown, frame=turn(tilt), origin=at_head(origin), **looks)


def head_lump(offset, radii, frame=None):
    return Lump(at_head(offset), np.asarray(radii) * HEAD_SIZE, "head", frame)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    rows = []
    for name, far in [*NODES[1:], ("back20", 3.25), ("back20", LONG)]:
        wide, tall = find_girth(far)
        rows.append((*lie(far), wide, tall * 1.04, tall * 0.94, name))
    s.add(Loft(rows[::-1], power=2.1, steps=6), 0.02)
    # Череп: широкі щелепні кути, вузька шия, пласка морда з гострим краєм над оком.
    s.add(head_loft([(0, -0.006, -0.120, 0.033, 0.029, 0.031, "neck5"), (0, 0.000, -0.060, 0.060, 0.035, 0.035, "head"), (0, 0.008, 0.000, 0.091, 0.041, 0.032, "head"), (0, 0.009, 0.070, 0.074, 0.036, 0.026, "head"), (0, 0.004, 0.135, 0.049, 0.030, 0.022, "head"), (0, 0.000, 0.185, 0.037, 0.024, 0.019, "head"), (0, -0.002, 0.212, 0.024, 0.016, 0.014, "head")], caps=(0.6, 0.45), power=2.5), 0.03)
    s.add(head_lump((0.060, 0.002, -0.012), (0.036, 0.030, 0.052), turn(0, 12)), 0.025)
    s.cut(head_lump(EYE_AT + [0.008, 0.0, 0.002], (0.011, 0.0095, 0.0145), turn(0, 18)), 0.006)
    s.add(head_lump((0.0445, 0.0330, 0.108), (0.0135, 0.0095, 0.040), turn(8, 14, -20)), 0.012)
    s.cut(head_lump((0.0225, 0.008, 0.196), (0.004, 0.0035, 0.005)), 0.003)
    s.cut(head_lump((0.041, 0.006, 0.160), (0.005, 0.0045, 0.0065)), 0.003)
    s.cut(head_lump((0, -0.030, 0.130), (0.040, 0.016, 0.095)), 0.008)
    s.add(head_loft([(0, 0.000, -0.045, 0.064, 0.012, 0.028, "jaw"), (0, -0.002, 0.005, 0.082, 0.018, 0.026, "jaw"), (0, -0.004, 0.075, 0.062, 0.015, 0.019, "jaw"), (0, -0.004, 0.130, 0.040, 0.010, 0.015, "jaw"), (0, -0.003, 0.180, 0.021, 0.006, 0.010, "jaw")], JAW_OPEN, JAW_AT, power=2.4), 0.012)
    return s


BONES = [
    ("chest", None, lie(0.885)), *((f"neck{at + 1}", f"neck{at}" if at else "chest", lie(far)) for at, far in enumerate(NECK)), ("head", "neck5", (0, 0.050, NOSE - 0.225)), ("jaw", "head", at_head(JAW_AT)), ("tongue", "head", at_head((0, -0.014, 0.10))), ("fang", "head", at_head((0, -0.017, 0.166))),
    *((f"back{at + 1}", f"back{at}" if at else "chest", lie(far)) for at, far in enumerate(BACK)),
]


def dress(points, normals, shares, bones) -> Coat:
    """Темні сідла вздовж хребта з блідою облямівкою, менші плями на боках, світле черево."""
    side, far = np.abs(points[:, 0]), NOSE - points[:, 2]
    wide, tall = find_girth(far)
    around = np.degrees(np.arctan2(side, points[:, 1] - tall * 0.94))
    speck, patch = wander(points, 34, 3), wander(points, 8, 5)
    local = HEAD_AT + (points - HEAD_AT) / HEAD_SIZE
    across, ahead = np.abs(local[:, 0]), NOSE - local[:, 2]
    face = fade(-ahead, -0.27, -0.20)
    beat = (far - 0.30) / 0.205 + patch * 0.10
    saddle = 58 * (0.55 + 0.45 * np.cos(beat * 2 * np.pi)) + speck * 4 - around
    spots = 20 - np.hypot((((beat + 0.5) % 1) - 0.5) * 70, around - 92) + speck * 3
    shape = np.maximum(saddle, spots)
    body = 1 - face
    dark = fade(shape, 0, 5) * body
    rim = fade(-np.abs(shape + 4), -6, -2) * body
    belly = fade(around, 118, 132)
    stripe = fade(-np.abs(local[:, 1] - HEAD_AT[1] - 0.012 + (ahead - 0.10) * 0.10), -0.013, -0.008) * fade(-ahead, -0.26, -0.21) * fade(ahead, 0.07, 0.10) * fade(across, 0.02, 0.04)
    crown = fade(-np.abs(across - 0.012 - (ahead - 0.05) * 0.16), -0.012, -0.004) * face * fade(normals[:, 1], 0.4, 0.8) * fade(ahead, 0.05, 0.08)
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
    in_jaw = lambda point: at_head(JAW_AT + tilt @ np.asarray(point, float))
    palate = Sculpt().add(head_loft([(0, -0.018, 0.02, 0.043, 0.008, 0.006, "head"), (0, -0.018, 0.09, 0.037, 0.010, 0.006, "head"), (0, -0.016, 0.170, 0.017, 0.008, 0.005, "head")]))
    floor = Sculpt().add(head_loft([(0, 0.002, -0.01, 0.046, 0.006, 0.008, "jaw"), (0, 0.001, 0.08, 0.038, 0.005, 0.008, "jaw"), (0, 0.000, 0.160, 0.014, 0.004, 0.006, "jaw")], JAW_OPEN, JAW_AT))
    paired = [round_eye(at_head(EYE_AT), EYE_SIZE * 1.0, "head")]
    fang = at_head((0.0215, -0.017, 0.166))
    paired.append(bend_cone(fang, fang + np.array([0.001, -0.052, -0.016]) * HEAD_SIZE, 0.0075, "fang", TOOTH, bow=(0, 0, 0.0095), sides=6, rings=5))
    for far in (0.055, 0.085, 0.115):
        root = at_head((0.040 - far * 0.08, -0.018, far))
        paired.append(bend_cone(root, root + np.array([0, -0.014, -0.006]) * HEAD_SIZE, 0.0040, "head", TOOTH, sides=4, rings=2, detail=0))
    for far in (0.080, 0.110, 0.140):
        root = in_jaw((0.044 - far * 0.17, 0.005, far))
        paired.append(bend_cone(root, root + tilt @ np.array([0, 0.014, -0.005]) * HEAD_SIZE, 0.0037, "jaw", TOOTH, sides=4, rings=2, detail=0))
    tongue = at_head((0, -0.016, 0.060))
    split = at_head((0, -0.018, 0.155))
    stem = bend_cone(tongue, split + [0, 0, 0.005], 0.0078, "tongue", GUM, sides=5, rings=2, flat=0.5)
    paired.append(bend_cone(split, split + np.array([0.014, 0.004, 0.045]) * HEAD_SIZE, 0.0045, "tongue", GUM, bow=(0.002, 0, 0), sides=4, rings=3))
    return [*paired, *(mirror(piece) for piece in paired), stem, carve_piece(palate, 0.006, 260, "head", GUM), carve_piece(floor, 0.006, 260, "jaw", GUM)]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 1.0, False, KEEL, 22
FOCUSES = [((0, 0.07, NOSE - 0.10), 0.27, 2.6)]
VIEWS = [(90, 0, (0, .1, -.4), 3.4), (30, 40, (0, .1, 0.4), 1.8), (0, 4, (0, .1, 1), .5), (90, 90, (0, .1, 0.6), 1.4)]
HEAD_VIEWS = [(90, 0, (0, .06, 1.08), .34), (40, 18, (0, .06, 1.08), .34), (0, 0, (0, .06, 1.08), .34), (0, 88, (0, .06, 1.05), .4)]
FACTS = {
    "family": "serpent", "jawOpen": JAW_OPEN - REST_GAPE, "legs": [], "spine": ["chest"], "neck": ["neck1", "neck2", "neck3", "neck4", "neck5", "head"],
    "tail": [f"back{at + 1}" for at in range(20)], "ears": [], "fangs": ["tongue"],
}
