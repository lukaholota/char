"""Лемур: оплилий людський торс, що росте з калюжі власної плоті; руки тягнуться, паща розтягнута в крику. Одиниця — метр."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, SKIN, TOOTH, bend_cone, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander

# Кут, відстань і ширина кожного натіку біля землі.
LOBES = ((6, 0.52, 0.17), (44, 0.44, 0.13), (82, 0.56, 0.15), (128, 0.46, 0.18), (170, 0.60, 0.14), (212, 0.44, 0.16), (250, 0.55, 0.13), (296, 0.47, 0.17), (334, 0.58, 0.12))
# Плече, лікоть, запʼястя: права піднята, ліва тягнеться вперед.
ARMS = {
    "L": ((0.22, 0.90, 0.00), (0.47, 0.98, 0.02), (0.46, 1.34, 0.14)),
    "R": ((-0.22, 0.89, 0.01), (-0.43, 0.70, 0.12), (-0.40, 0.86, 0.40)),
}
MOUTH = np.array([0.0, 1.095, 0.200])
EYE_X, EYE_Y = 0.048, 1.194


def find_skin(s: Sculpt, height, azimuth, start=0.0):
    """Де промінь від осі тіла виходить зі шкіри."""
    way = np.array([np.sin(np.radians(azimuth)), 0, np.cos(np.radians(azimuth))])
    reach = np.linspace(start, 0.75, 240)
    spots = np.array([0, height, 0]) + way * reach[:, None]
    return spots[np.argmax(s.measure(spots) > 0)], way


def add_pool(s: Sculpt):
    """Плоть осіла полотнищем: широкий поділ із рваними гострими кутами."""
    s.add(Loft([(0, 0.000, 0, 0.455, 0.435, 0.435, "core"), (0, 0.055, 0, 0.385, 0.360, 0.360, "core"), (0, 0.160, 0, 0.285, 0.260, 0.265, "core"),
                (0, 0.300, -0.005, 0.230, 0.190, 0.195, "core"), (0, 0.460, 0, 0.200, 0.155, 0.165, "core")], power=2.0), 0.05)
    for at, (angle, far, wide) in enumerate(LOBES):
        name = f"lobe{at}"
        s.add(Loft([(0, 0.26, 0.14, wide * 0.50, 0.040, 0.040, "core"), (0, 0.085, far * 0.66, wide * 0.80, 0.026, 0.028, name), (0, 0.022, far * 0.94, wide * 0.55, 0.013, 0.013, name),
                    (0, 0.008, far + wide * 0.6, 0.014, 0.006, 0.006, name)], power=1.7, frame=turn(0, angle)), 0.085)
    rng = np.random.default_rng(8)
    for azimuth in np.arange(0, 360, 36):
        rows = []
        for at, height in enumerate(np.linspace(0.48, 0.07, 6)):
            spot, way = find_skin(s, height, azimuth + 9 * np.sin(at * 1.3 + azimuth))
            thick = rng.uniform(0.016, 0.024) * (0.6 + 0.4 * at / 5)
            rows.append((*(spot - way * thick * 0.4), thick, thick, thick, "core"))
        s.add(Loft(rows[::-1]), 0.022)


def add_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.10, 0.000, 0.285, 0.250, 0.250, "core"), (0, 0.30, -0.010, 0.225, 0.185, 0.190, "core"), (0, 0.50, 0.000, 0.195, 0.150, 0.160, "core"),
        (0, 0.68, 0.015, 0.210, 0.150, 0.160, "top"), (0, 0.86, 0.015, 0.250, 0.160, 0.150, "top"), (0, 0.98, 0.005, 0.160, 0.110, 0.105, "top"),
    ], power=2.1), 0.05)
    s.add(Lump((0.175, 0.905, -0.005), (0.115, 0.095, 0.105), "top"), 0.06)
    s.add(Lump((-0.175, 0.895, -0.005), (0.115, 0.095, 0.105), "top"), 0.06)
    s.add(Lump((0.02, 0.60, 0.085), (0.135, 0.095, 0.095), "core"), 0.06)
    s.add(Lump((0, 0.82, -0.085), (0.190, 0.150, 0.100), "top"), 0.07)


def add_head(s: Sculpt):
    s.add(Loft([(0, 0.95, 0.015, 0.105, 0.095, 0.090, "top"), (0, 1.07, 0.055, 0.092, 0.085, 0.080, "head")]), 0.05)
    s.add(Lump((0, 1.180, 0.060), (0.128, 0.142, 0.135), "head"), 0.04)
    s.add(Lump((0, 1.075, 0.120), (0.095, 0.085, 0.085), "head"), 0.03)
    for side in (1, -1):
        s.add(Lump((side * 0.085, 1.135, 0.130), (0.052, 0.048, 0.050), "head"), 0.028)
        s.add(Lump((side * 0.048, 1.228, 0.166), (0.060, 0.026, 0.038), "head", turn(0, 0, side * 16)), 0.016)
    s.add(Lump((0, 1.170, 0.186), (0.022, 0.030, 0.022), "head"), 0.016)
    for spot, size in (((0.055, 1.272, 0.078), (0.052, 0.036, 0.055)), ((-0.032, 1.288, 0.040), (0.066, 0.030, 0.066)), ((-0.100, 1.215, 0.035), (0.038, 0.052, 0.050)), ((0.092, 1.175, -0.015), (0.045, 0.060, 0.048)), ((-0.030, 1.135, -0.048), (0.075, 0.042, 0.045))):
        s.add(Lump(spot, size, "head"), 0.032)
    for height, wide in ((1.255, 0.052), (1.282, 0.040)):
        spot, way = find_skin(s, height, 0)
        s.cut(Lump(spot + way * 0.008, (wide, 0.006, 0.018), "head"), 0.008)
    # Обвисле підборіддя їздить за щелепою.
    s.add(Lump((0, 1.012, 0.140), (0.070, 0.050, 0.060), "jaw"), 0.035)
    for side in (1, -1):
        s.cut(Lump((side * EYE_X, EYE_Y, 0.190), (0.028, 0.016, 0.042), "head", turn(0, 0, side * 14)), 0.008)
        # Набрякла повіка ховає верх ока.
        s.add(Lump((side * EYE_X, EYE_Y + 0.014, 0.170), (0.030, 0.010, 0.022), "head", turn(0, 0, side * 14)), 0.008)
        s.add(Lump((side * EYE_X, EYE_Y - 0.026, 0.162), (0.028, 0.008, 0.022), "head", turn(0, 0, -side * 8)), 0.012)
        s.cut(Lump((side * 0.014, 1.152, 0.207), (0.008, 0.012, 0.016), "head", turn(0, 0, side * 25)), 0.005)
    s.cut(Lump(MOUTH, (0.052, 0.072, 0.085), "head"), 0.012)
    for angle in np.linspace(0, 360, 22, endpoint=False):
        way = np.radians(angle)
        spot = MOUTH + [np.cos(way) * 0.062, np.sin(way) * 0.082, -0.006 - 0.020 * abs(np.cos(way))]
        s.add(Lump(spot, (0.017, 0.017, 0.022), "head" if np.sin(way) > -0.35 else "jaw"), 0.014)


def add_arm(s: Sculpt, side):
    sign = 1 if side == "L" else -1
    shoulder, elbow, wrist = (np.array(spot) for spot in ARMS[side])
    upper, fore, hand = f"upperarm.{side}", f"forearm.{side}", f"hand.{side}"
    s.add(Loft([(*(shoulder * [0.6, 0.95, 1]), 0.115, 0.115, 0.115, "top"), (*shoulder, 0.100, 0.100, 0.100, upper), (*((shoulder + elbow) / 2), 0.074, 0.074, 0.074, upper), (*elbow, 0.060, 0.060, 0.060, fore)]), 0.045)
    s.add(Loft([(*elbow, 0.060, 0.060, 0.060, fore), (*(elbow + (wrist - elbow) * 0.35), 0.066, 0.066, 0.066, fore), (*wrist, 0.035, 0.035, 0.035, hand)]), 0.022)
    way = (wrist - elbow) / np.linalg.norm(wrist - elbow)
    palm = wrist + way * 0.055
    s.add(Lump(palm, (0.055, 0.060, 0.034), hand), 0.026)
    for at, (spread, long) in enumerate(((-1.0, 0.12), (-0.35, 0.15), (0.3, 0.14), (1.0, 0.10))):
        root = palm + [spread * 0.036 * sign, 0.022, 0]
        middle = root + way * long * 0.6 + [spread * 0.038 * sign, 0, 0.012]
        tip = middle + way * long * 0.22 + [spread * 0.012 * sign, -0.012, 0.055]
        s.add(Loft([(*root, 0.021, 0.021, 0.021, hand), (*middle, 0.015, 0.015, 0.015, hand), (*tip, 0.005, 0.005, 0.005, hand)]), 0.014)
    # Плоть сповзає з руки напливами.
    for share, drop, name, start, end in ((0.35, 0.11, upper, shoulder, elbow), (0.90, 0.10, upper, shoulder, elbow), (0.28, 0.08, fore, elbow, wrist)):
        root = start + (end - start) * share - [0, 0.035, 0]
        s.add(Loft([(*root, 0.040, 0.040, 0.040, name), (*(root - [0, drop * 0.55, 0]), 0.020, 0.020, 0.020, name), (*(root - [0, drop, 0]), 0.010, 0.010, 0.010, name)]), 0.045)


def add_drips(s: Sculpt):
    """Патьоки збігають по торсу й спині: гладке тіло читається воском."""
    rng = np.random.default_rng(5)
    for azimuth in np.arange(0, 360, 23):
        top, long = rng.uniform(0.55, 0.92), rng.uniform(0.18, 0.42)
        if abs((azimuth + 180) % 360 - 180) < 40:
            top = min(top, 0.78)
        size = rng.uniform(0.018, 0.032)
        rows = []
        for at, height in enumerate(np.linspace(top, max(top - long, 0.16), 6)):
            angle = azimuth + 7 * np.sin(at * 1.7 + azimuth)
            spot, way = find_skin(s, height, angle)
            thick = size * (0.35 + 0.65 * at / 5)
            bone = "top" if height > 0.62 else "core"
            rows.append((*(spot - way * thick * 0.35), thick, thick, thick, bone))
        s.add(Loft(rows[::-1]), 0.012)


def sculpt_body() -> Sculpt:
    s = Sculpt(is_mirrored=False)
    add_pool(s)
    add_trunk(s)
    add_drips(s)
    add_head(s)
    add_arm(s, "L")
    add_arm(s, "R")
    s.cut(Lump((0, -2.0, 0), (3.0, 2.0, 3.0), "core"), 0.006)
    return s


def lobe_spot(at):
    angle, far, _ = LOBES[at]
    return turn(0, angle) @ np.array([0, 0.05, far * 0.85])


BONES = [
    ("core", None, (0, 0.20, 0)), ("top", "core", (0, 0.60, 0)), ("head", "top", (0, 1.04, 0.05)), ("jaw", "head", (0, 1.09, 0.05)),
    *((f"{name}.{side}", "top" if at == 0 else f"{('upperarm', 'forearm')[at - 1]}.{side}", ARMS[side][at]) for side in ARMS for at, name in enumerate(("upperarm", "forearm", "hand"))),
    *((f"lobe{at}", "core", lobe_spot(at)) for at in range(len(LOBES))),
]


def measure_mouth(points):
    return np.linalg.norm((points - MOUTH) / [0.052, 0.072, 0.085], axis=1)


def find_matter(points):
    matters = np.full(len(points), SKIN)
    matters[measure_mouth(points) < 1.07] = GUM
    return matters


def dress(points, normals, shares, bones) -> Coat:
    """Бліда плоть, багряний пояс і підошва калюжі, темні очні западини й кінчики пальців."""
    speck, patch, stain = wander(points, 28, 3), wander(points, 10, 5), wander(points, 5, 9)
    height = points[:, 1]
    waist = fade(-np.abs(height - 0.52 - 0.10 * patch), -0.30, -0.04)
    floor = fade(-height, -0.16, -0.01)
    hands = sum(shares[:, at] for at, name in enumerate(bones) if name.startswith("hand"))
    sockets = sum(fade(-np.linalg.norm(points - [side * EYE_X, EYE_Y, 0.17], axis=1), -0.060, -0.015) for side in (1, -1))
    lips = fade(-measure_mouth(points), -1.9, -1.2)
    dark = np.clip(waist * 0.75 + floor * 0.45 + hands * 0.55 + sockets * 0.9 + lips * 0.6 + fade(stain, 0.08, 0.45) * 0.55, 0, 1)
    pale = np.clip(0.35 * fade(height, 0.75, 1.15) + 0.25 * speck + fade(-stain, 0.1, 0.5) * 0.4, 0, 1)
    warm = np.clip(0.25 + patch * 0.6 + waist * 0.3, 0, 1)
    dye = np.stack([pale, dark, warm, np.clip(0.50 + 0.10 * speck, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero + 0.4, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def grow_eyes():
    eyes = []
    for side in (1, -1):
        eye = round_eye(np.array([side * EYE_X, EYE_Y - 0.001, 0.160]), 0.012, "head")
        eye.dye = np.tile([0.5, 0.5, 1.0, 0.0], (len(eye.spots), 1))
        eyes.append(eye)
    return eyes


def grow_teeth():
    rng = np.random.default_rng(2)
    teeth = []
    for angle in np.concatenate([np.linspace(35, 145, 8), np.linspace(215, 325, 7)]):
        way = np.radians(angle + rng.uniform(-4, 4))
        root = MOUTH + [np.cos(way) * 0.050, np.sin(way) * 0.070, -0.004]
        tip = root + [-np.cos(way) * 0.012, -np.sin(way) * rng.uniform(0.018, 0.034), 0.014]
        teeth.append(bend_cone(root, tip, 0.0085, "head" if angle < 180 else "jaw", TOOTH if angle % 3 else HORN, sides=5, rings=3))
    return teeth


def build_pieces():
    return [*grow_eyes(), *grow_teeth()]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 1.0, False, SKIN, 5
PLANS = {0: {"body": 24000}}
FOCUSES = [((0, 1.13, 0.18), 0.20, 2.2), ((0.48, 1.40, 0.18), 0.16, 1.6), ((-0.42, 0.90, 0.46), 0.16, 1.6)]
VIEWS = [(90, 0, (0, .7, 0), 2.6), (40, 12, (0, .7, 0), 2.6), (0, 2, (0, .7, 0), 2.6), (180, 20, (0, .7, 0), 2.6)]
HEAD_VIEWS = [(0, 0, (0, 1.14, .15), .7), (50, 10, (0, 1.14, .12), .75)]
FACTS = {
    "family": "ooze", "jawOpen": 0, "legs": [], "spine": ["core", "top"], "neck": ["head"], "tail": [], "ears": [],
    "arms": [[f"{name}.{side}" for name in ("upperarm", "forearm", "hand")] for side in ARMS], "lobes": [f"lobe{at}" for at in range(len(LOBES))],
}
