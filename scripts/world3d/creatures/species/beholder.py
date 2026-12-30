"""Бехолдер: куля з великим оком під бровою, пащею на всю нижню половину й десятьма очима на стеблах. Одиниця — метр."""
import numpy as np

from fur import Coat
from pieces import EYE, GUM, SKIN, TOOTH, bend_cone, carve_piece, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander

CENTER = np.array([0.0, 0.86, 0.0])
RADII = np.array([0.52, 0.53, 0.49])
EYE_AT, EYE_SIZE = CENTER + [0, 0.11, 0.37], 0.168
MOUTH_HALF = 0.36
JAW_AT = (0.0, 0.70, -0.10)

# Азимут (0 — вперед), підйом над горизонтом, довжина й поворот кінчика вниз: пари навмисно не близнюки.
STALKS = ((17, 74, 0.56, 62), (-20, 70, 0.50, 55), (52, 50, 0.54, 40), (-56, 55, 0.60, 48), (94, 30, 0.52, 20),
          (-98, 36, 0.48, 30), (137, 52, 0.54, 45), (-142, 46, 0.50, 36), (4, 93, 0.46, 75), (182, 30, 0.44, 22))
# Азимут і відстань від осі дрібних вусиків під черевом.
TENDRILS = ((28, 0.24), (-34, 0.22), (86, 0.30), (-92, 0.27), (150, 0.22), (-158, 0.25), (190, 0.08))


def aim(elevation):
    """Напрям у вертикальній площині стебла: (вгору, назовні)."""
    return np.array([np.sin(np.radians(elevation)), np.cos(np.radians(elevation))])


def trace_stalk(at):
    """Точки стебла у його площині: корінь у кулі, вихід, коліно, загин і кулька ока."""
    _, lift, long, bend = STALKS[at]
    start = aim(lift) * 0.40
    out = aim(lift) * 0.60
    knee = out + aim(lift - bend * 0.15) * long * 0.45
    hook = knee + aim(lift - bend * 0.7) * long * 0.33
    tip = hook + aim(lift - bend * 1.25) * long * 0.24
    return [start, out, knee, hook, tip]


def place_in_plane(azimuth, spot):
    return CENTER + turn(0, azimuth) @ np.array([0, spot[0], spot[1]])


def find_tip(at):
    return place_in_plane(STALKS[at][0], trace_stalk(at)[-1])


def find_gaze(tip):
    """Очі на стеблах дивляться назовні й уперед, тож гравець бачить зіниці, а не білки потилиць."""
    out = tip - CENTER
    out = np.array([out[0], 0, out[2]])
    way = out / max(np.linalg.norm(out), 1e-6) + [0, 0.05, 1.1]
    return way / np.linalg.norm(way)


def find_front(x, y):
    """Передня поверхня кулі в точці (x, y)."""
    left = 1 - (x / RADII[0]) ** 2 - ((y - CENTER[1]) / RADII[1]) ** 2
    return RADII[2] * np.sqrt(max(left, 0.04))


def find_mouth(x):
    """Середина й піввисота пащі: кутики опущені, оскал злий, а не усміхнений."""
    far = abs(x) / MOUTH_HALF
    return 0.628 - 0.062 * far**2.4, 0.030 + 0.098 * max(0.0, 1 - far**2) ** 0.6


def list_mouth_hollows():
    rows = []
    for x in np.linspace(-MOUTH_HALF, MOUTH_HALF, 17):
        middle, half = find_mouth(x)
        rows.append(((x, middle, find_front(x, middle) - 0.02), (0.050, half, 0.17)))
    return rows


def add_body(s: Sculpt):
    s.add(Lump(CENTER + [0, 0.05, -0.01], (0.52, 0.47, 0.49), "core"), 0.1)
    s.add(Lump(CENTER + [0, -0.13, -0.12], (0.45, 0.39, 0.38), "core"), 0.1)
    s.add(Lump((0, 0.535, 0.13), (0.42, 0.205, 0.345), "jaw"), 0.06)
    # Щоки тримають кутики пащі, щоб щелепа не читалась окремою кулькою.
    s.add(Lump((0.33, 0.66, 0.20), (0.15, 0.16, 0.17), "core"), 0.07)
    s.add(Lump((-0.33, 0.66, 0.20), (0.15, 0.16, 0.17), "core"), 0.07)


PLATES = []


def find_skin(s: Sculpt, way):
    """Де промінь із середини кулі виходить зі шкіри."""
    reach = np.linspace(0.30, 0.80, 200)
    spots = CENTER + way * reach[:, None]
    return spots[np.argmax(s.measure(spots) > 0)]


def point_way(azimuth, latitude):
    side, up = np.radians(azimuth), np.radians(latitude)
    return np.array([np.sin(side) * np.cos(up), np.sin(up), np.cos(side) * np.cos(up)])


def add_plates(s: Sculpt):
    """Ряди широких нахлистих щитків по тімʼю й потилиці, поміж ними дрібні гострі нарости."""
    rng = np.random.default_rng(7)
    for row, (latitude, first, last, wide) in enumerate(((66, -180, 180, 0.085), (50, -180, 180, 0.098), (33, 68, 292, 0.104), (15, 100, 260, 0.096), (-3, 128, 232, 0.080))):
        step = np.degrees(wide * 1.7 / (0.5 * np.cos(np.radians(latitude))))
        for azimuth in np.arange(first + step * 0.5 * (row % 2), last, step):
            tip = latitude + rng.uniform(-4, 4)
            way = point_way(azimuth + rng.uniform(-4, 4), tip)
            size = wide * rng.uniform(0.82, 1.15)
            spot = find_skin(s, way) - way * 0.004
            # Нижній край щитка відстає від шкіри й дає тінь, як нахлиста луска.
            s.add(Lump(spot, (size, size * 0.56, size * 0.27), "core", turn(-tip - 15, azimuth)), 0.004)
            PLATES.append((spot, size))
    for _ in range(18):
        way = point_way(rng.uniform(55, 305), rng.uniform(-25, 30))
        size = rng.uniform(0.016, 0.028)
        s.add(Lump(find_skin(s, way), (size * 0.7, size * 0.7, size * 1.6), "core", turn(-np.degrees(np.arcsin(way[1])), np.degrees(np.arctan2(way[0], way[2])))), 0.012)


def add_creases(s: Sculpt):
    """Глибокі зморшки збігають від тімʼя по боках і потилиці."""
    rng = np.random.default_rng(11)
    for start in (62, 96, 128, 164, 196, 232, 264, 298):
        side, drift = np.radians(start), rng.uniform(-0.012, 0.012)
        for step, height in enumerate(np.linspace(0.60, -0.10, 17)):
            side += drift + 0.02 * np.sin(step * 0.9 + start)
            flat = np.sqrt(1 - height**2)
            way = np.array([np.sin(side) * flat, height, np.cos(side) * flat])
            frame = turn(-np.degrees(np.arcsin(height)), np.degrees(side))
            s.cut(Lump(find_skin(s, way) + way * 0.022, (0.010, 0.036, 0.032), "core", frame), 0.016)


def add_eye_rim(s: Sculpt):
    s.cut(Lump(EYE_AT, (0.188, 0.172, 0.185), "core"), 0.012)
    s.add(Lump(EYE_AT + [0, 0, -0.055], (0.17, 0.165, 0.13), "core"), 0.008)
    # Важка брова-пластина нависає над оком і дає злий погляд: до перенісся нижча.
    for angle in np.linspace(12, 168, 17):
        way = np.radians(angle)
        sag = 0.030 * np.sin(way) ** 6
        s.add(Lump(EYE_AT + [np.cos(way) * 0.200, np.sin(way) * 0.170 - sag, 0.090 + 0.042 * np.sin(way)], (0.055, 0.048, 0.060), "core"), 0.026)
    for angle in np.linspace(192, 348, 15):
        way = np.radians(angle)
        s.add(Lump(EYE_AT + [np.cos(way) * 0.188, np.sin(way) * 0.150, 0.110], (0.034, 0.030, 0.040), "core"), 0.022)
    # Верхня повіка зрізає райдужку: кругле відкрите око читається мультяшним.
    for x in np.linspace(-0.155, 0.155, 13):
        rise = 0.052 + 0.26 * abs(x)
        deep = np.sqrt(max(0.0, EYE_SIZE**2 - x**2 - rise**2))
        s.add(Lump(EYE_AT + [x, rise + 0.022, deep - 0.012], (0.034, 0.030, 0.034), "core"), 0.014)
    # Зморшки під оком.
    for drop, deep in ((0.195, 0.085), (0.235, 0.070)):
        for angle in np.linspace(225, 315, 7):
            way = np.radians(angle)
            x, y = np.cos(way) * drop * 1.15, EYE_AT[1] + np.sin(way) * drop * 0.86
            s.add(Lump((x, y, find_front(x, y) - 0.004), (0.036, 0.015, 0.022), "core"), 0.018)


def add_mouth(s: Sculpt):
    for spot, radii in list_mouth_hollows():
        s.cut(Lump(spot, radii, "core"), 0.012)
    for x in np.linspace(-MOUTH_HALF * 0.98, MOUTH_HALF * 0.98, 19):
        middle, half = find_mouth(x)
        for way, bone in ((1, "core"), (-1, "jaw")):
            y = middle + way * (half + 0.020)
            s.add(Lump((x, y, find_front(x, y) - 0.008), (0.036, 0.026, 0.034), bone), 0.020)


def add_stalk(s: Sculpt, at):
    azimuth = STALKS[at][0]
    frame = turn(0, azimuth)
    thick = (0.098, 0.064, 0.042, 0.033, 0.040)
    names = ("core", f"stalk{at}a", f"stalk{at}b", f"stalk{at}c", f"stalk{at}d")
    rows = [(0, spot[0], spot[1], size, size, size, name) for spot, size, name in zip(trace_stalk(at), thick, names)]
    s.add(Loft(rows, frame=frame, origin=CENTER), 0.045)
    tip, gaze = find_tip(at), find_gaze(find_tip(at))
    s.add(Lump(tip, (0.062, 0.060, 0.062), f"stalk{at}d"), 0.02)
    s.cut(Lump(tip + gaze * 0.052, (0.042, 0.042, 0.042), f"stalk{at}d"), 0.008)
    # Складки біля кореня стебла.
    for along, size in ((0.35, 0.082), (0.75, 0.066)):
        start, out = trace_stalk(at)[:2]
        spot = place_in_plane(azimuth, start + (out - start) * (1 + along * 0.55))
        s.add(Lump(spot, (size, size, size * 0.32), f"stalk{at}a", frame @ turn(-STALKS[at][1])), 0.02)


def list_tendril_spots(at):
    angle, far = TENDRILS[at]
    frame = turn(0, angle)
    ceiling = CENTER[1] - 0.13 - 0.39 * np.sqrt(max(1 - (far / 0.42) ** 2, 0.1))
    start = frame @ np.array([0, 0, far]) + [0, ceiling + 0.06, -0.08]
    middle = frame @ np.array([0, 0, far + 0.055]) + [0, ceiling - 0.11, -0.08]
    tip = frame @ np.array([0, 0, far + 0.020]) + [0, ceiling - 0.24 - 0.04 * (at % 3), -0.08]
    return start, middle, tip


def add_tendril(s: Sculpt, at):
    angle = TENDRILS[at][0]
    frame = turn(0, angle)
    spots = [frame.T @ spot for spot in list_tendril_spots(at)]
    names = ("core", f"tendril{at}a", f"tendril{at}b")
    s.add(Loft([(*spot, size, size, size, name) for spot, size, name in zip(spots, (0.046, 0.022, 0.008), names)], frame=frame), 0.03)


def sculpt_body() -> Sculpt:
    s = Sculpt(is_mirrored=False)
    add_body(s)
    add_plates(s)
    add_creases(s)
    add_eye_rim(s)
    add_mouth(s)
    for at in range(len(STALKS)):
        add_stalk(s, at)
    for at in range(len(TENDRILS)):
        add_tendril(s, at)
    return s


def place_stalk_bones(at):
    spots = [place_in_plane(STALKS[at][0], spot) for spot in trace_stalk(at)]
    rows, parent = [], "core"
    for part, (low, high) in zip("abcd", zip(spots, spots[1:])):
        rows.append((f"stalk{at}{part}", parent, tuple(low + (high - low) * (0.3 if part == "a" else 0.5))))
        parent = f"stalk{at}{part}"
    return rows


def place_tendril_bones(at):
    start, middle, tip = list_tendril_spots(at)
    return [(f"tendril{at}a", "core", tuple(start + (middle - start) * 0.3)), (f"tendril{at}b", f"tendril{at}a", tuple(middle)), (f"tendril{at}c", f"tendril{at}b", tuple(tip))]


BONES = [
    ("core", None, tuple(CENTER)), ("jaw", "core", JAW_AT), ("eye", "core", tuple(EYE_AT)),
    *(row for at in range(len(STALKS)) for row in place_stalk_bones(at)),
    *(row for at in range(len(TENDRILS)) for row in place_tendril_bones(at)),
]


def measure_mouth(points):
    """Наскільки точка всередині пащі: менше 1 — у порожнині."""
    return np.min([np.linalg.norm((points - spot) / radii, axis=1) for spot, radii in list_mouth_hollows()], axis=0)


def find_matter(points):
    return np.where(measure_mouth(points) < 1.16, GUM, SKIN)


def dress(points, normals, shares, bones) -> Coat:
    """Темне тімʼя в плямах, світліше черево й губи, теплі кінці стебел."""
    speck, patch, stain = wander(points, 30, 3), wander(points, 9, 5), wander(points, 4, 11)
    low = fade(-normals[:, 1], -0.1, 0.8)
    crown = fade(points[:, 1], CENTER[1] + 0.20, CENTER[1] + 0.52) * (0.6 + 0.4 * patch)
    far = np.linalg.norm(points - CENTER, axis=1)
    reach = fade(far, 0.62, 0.95)
    lips = fade(-measure_mouth(points), -1.6, -1.15)
    plate = np.zeros(len(points))
    for spot, size in PLATES:
        plate = np.maximum(plate, fade(-np.linalg.norm(points - spot, axis=1) / size, -1.0, -0.35))
    freckle = fade(wander(points, 24, 17), 0.12, 0.42)
    pale = np.clip(low * 0.55 + lips * 0.35 + 0.10 * speck + plate * 0.30, 0, 1)
    dark = np.clip(crown * 0.55 + fade(stain, 0.05, 0.45) * 0.5 + reach * 0.3 + freckle * 0.45 - plate * 0.25, 0, 1)
    warm = np.clip(0.30 + patch * 0.6 + lips * 0.5, 0, 1)
    dye = np.stack([pale, dark, warm, np.clip(0.50 + 0.10 * speck, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero + 0.6, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def look(piece, way, is_slit=False):
    """Кому куди дивиться: напрям райдужки кладеться в барву шматка."""
    piece.dye = np.tile([*(np.asarray(way) * 0.5 + 0.5), 1.0 if is_slit else 0.5], (len(piece.spots), 1))
    return piece


def grow_eyes():
    forward = np.array([0.0, -0.06, 1.0])
    eyes = [look(round_eye(EYE_AT, EYE_SIZE, "eye"), forward / np.linalg.norm(forward), is_slit=True)]
    for at in range(len(STALKS)):
        tip = find_tip(at)
        gaze = find_gaze(tip)
        eyes.append(look(round_eye(tip + gaze * 0.028, 0.040, f"stalk{at}d"), gaze, is_slit=True))
    return eyes


def grow_teeth():
    """Два ряди голок різної довжини: верхні на лобі пащі, нижні їздять зі щелепою."""
    rng = np.random.default_rng(3)
    teeth = []
    for way, bone, count in ((1, "core", 17), (-1, "jaw", 15)):
        for at, x in enumerate(np.linspace(-MOUTH_HALF * 0.86, MOUTH_HALF * 0.86, count)):
            x += rng.uniform(-0.008, 0.008)
            middle, half = find_mouth(x)
            long = min(half * (1.05 if at % 3 == 0 else 0.68) * rng.uniform(0.85, 1.15), half * 1.3)
            root = np.array([x, middle + way * (half + 0.006), find_front(x, middle + way * half) - 0.022])
            tip = root + [x * 0.04 + rng.uniform(-0.008, 0.008), -way * long, rng.uniform(0.004, 0.022)]
            teeth.append(bend_cone(root, tip, 0.010 + long * 0.11, bone, TOOTH, bow=(0, 0, 0.012), sides=6, rings=4))
    return teeth


def grow_tongue():
    tongue = Sculpt(is_mirrored=False).add(Loft([(0, 0.54, 0.16, 0.10, 0.030, 0.030, "jaw"), (0, 0.545, 0.34, 0.085, 0.024, 0.024, "jaw"), (0.012, 0.530, 0.455, 0.040, 0.014, 0.014, "jaw")]), 0)
    return carve_piece(tongue, 0.007, 500, "jaw", GUM)


def build_pieces():
    return [*grow_eyes(), *grow_teeth(), grow_tongue()]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 1.0, False, SKIN, 3
PLANS = {0: {"body": 26000}}
FOCUSES = [((0, 0.97, 0.50), 0.22, 2.0), ((0, 0.60, 0.46), 0.34, 1.8)]
VIEWS = [(90, 0, (0, .85, 0), 2.6), (40, 12, (0, .85, 0), 2.6), (0, 2, (0, .85, 0), 2.6), (180, 20, (0, .85, 0), 2.6)]
HEAD_VIEWS = [(0, 0, (0, .80, .45), 1.1), (50, 10, (0, .80, .40), 1.2)]
FACTS = {
    "family": "floater", "jawOpen": 0, "legs": [], "spine": ["core"], "neck": ["core"], "tail": [], "ears": [],
    "stalks": [[f"stalk{at}{part}" for part in "abcd"] for at in range(len(STALKS))],
    "arms": [[f"tendril{at}{part}" for part in "abc"] for at in range(len(TENDRILS))],
}
