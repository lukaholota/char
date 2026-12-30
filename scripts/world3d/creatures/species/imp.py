"""Біс: дрібний рогатий диявол із величезними вухами, перетинчастими крилами й хвостом із жалом. Ліпиться вдвічі більшим, зріст близько 0,65 м."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, MEMBRANE, SKIN, TOOTH, bend_cone, carve_piece, mirror, round_eye
from plumage import Wing, point_out
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander
from web import reach_along, span_arm, span_fingers

HEAD_AT, JAW_AT, JAW_OPEN, REST_GAPE = np.array([0, 0.968, 0.172]), np.array([0, -0.030, -0.010]), 32, 20
EYE_AT, EYE_SIZE, EYE_WAY, EYE_SLIT = np.array([0.052, 0.012, 0.098]), 0.022, (0.38, 0.02, 0.92), True
EAR_AT, EAR_WAY = np.array([0.108, 0.020, -0.020]), turn(-24, 6, -66)
HAND_AT = np.array([0.322, 0.468, 0.098])
FINGERS = ((-0.042, 0.146), (0.000, 0.170), (0.042, 0.138))
TOES = ((-0.034, 0.060), (0.000, 0.078), (0.034, 0.058))
# Суглоби хвоста: назад і по-скорпіонячому вгору — спереду він ховається за тазом, а не звисає між ногами.
TAIL = ((0, 0.515, -0.085), (0, 0.500, -0.200), (0, 0.462, -0.312), (0, 0.420, -0.420), (0, 0.405, -0.535), (0, 0.445, -0.632), (0, 0.540, -0.668), (0, 0.655, -0.636))
TAIL_GIRTH = (0.040, 0.034, 0.030, 0.027, 0.024, 0.022, 0.020, 0.017)

SHOULDER = np.array([0.060, 0.845, -0.085])
TILT = turn(0, 0, 28) @ turn(-50)
# Крило викладене плиском навколо плеча, тоді нахилене: кінчики вгору й назад, перетинку видно спереду.
JOINTS = [SHOULDER + way for way in ((0, 0, 0), (0.230, 0.070, -0.100), (0.450, 0.130, 0.050), (0.490, 0.135, 0.080))]
FLANK = SHOULDER + TILT.T @ (np.array([0.070, 0.640, -0.095]) - SHOULDER)
# Палець: кут у розкритому крилі, кут у складеному, довжина, вигин угору.
FINGER_RAYS = [("finger1.L", 108, 32, 0.62, 0.035), ("finger2.L", 76, 22, 0.66, 0.032), ("finger3.L", 44, 13, 0.56, 0.026), ("finger4.L", 12, 5, 0.46, 0.018)]
WING = Wing(JOINTS, folded=(62, 158, 22), rays=[("flap.L", 0, JOINTS[0], 0, 2), *[(name, 2, JOINTS[2], opened, folded) for name, opened, folded, _, _ in FINGER_RAYS]])


def tilt_wing(point):
    return TILT @ (np.asarray(point, float) - SHOULDER) + SHOULDER


def tilt_piece(piece):
    piece.spots, piece.normals = (piece.spots - SHOULDER) @ TILT.T + SHOULDER, piece.normals @ TILT.T
    return piece


def stretch_between(start, end, start_girth, end_girth, bone, end_bone=None, swell=1.0):
    """Кінцівка між двома суглобами в будь-якому напрямку: переріз росте вздовж власної осі."""
    start, end = np.asarray(start, float), np.asarray(end, float)
    way = end - start
    long = np.linalg.norm(way)
    way /= long
    side = np.cross([0, 1, 0] if abs(way[1]) < 0.9 else [0, 0, 1], way)
    side /= np.linalg.norm(side)
    frame = np.stack([side, np.cross(way, side), way], 1)
    middle = (start_girth + end_girth) / 2 * swell
    rows = [(0, 0, 0, *(start_girth,) * 3, bone), (0, 0, long * 0.42, *(middle,) * 3, bone), (0, 0, long, *(end_girth,) * 3, end_bone or bone)]
    return Loft(rows, frame=frame, origin=start)


def head_lump(center, radii, frame=None):
    return Lump(HEAD_AT + np.asarray(center, float), radii, "head", frame)


def jaw_spot(*point):
    return HEAD_AT + JAW_AT + turn(JAW_OPEN) @ np.array(point, float)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.480, -0.060, 0.062, 0.055, 0.058, "hips"), (0, 0.545, -0.052, 0.086, 0.068, 0.072, "hips"), (0, 0.625, -0.040, 0.058, 0.050, 0.046, "loin"),
        (0, 0.715, -0.028, 0.102, 0.088, 0.092, "spine"), (0, 0.800, -0.012, 0.128, 0.105, 0.100, "chest"), (0, 0.872, 0.005, 0.104, 0.078, 0.062, "chest"),
    ], power=2.2), 0.02)
    # Горбата спина над лопатками.
    s.add(Lump((0.052, 0.825, -0.082), (0.070, 0.072, 0.058), "chest", turn(20, 0, -20)), 0.04)
    s.add(Lump((0.058, 0.800, 0.068), (0.062, 0.040, 0.034), "chest", turn(16, 28, -16)), 0.022)
    for y, x, z in ((0.688, 0.064, 0.048), (0.722, 0.074, 0.056), (0.756, 0.082, 0.062)):
        s.add(Lump((x, y, z), (0.050, 0.0085, 0.020), "spine" if y < 0.73 else "chest", turn(0, 40, -20)), 0.013)
    for y, z, bone in ((0.570, -0.122, "hips"), (0.640, -0.090, "loin"), (0.705, -0.114, "spine"), (0.765, -0.122, "chest"), (0.825, -0.140, "chest"), (0.882, -0.096, "chest")):
        s.add(Lump((0, y, z), (0.015, 0.022, 0.020), bone), 0.016)
    s.cut(Lump((0, 0.645, 0.052), (0.040, 0.050, 0.030), "loin"), 0.03)
    s.cut(Lump((0, 0.765, 0.103), (0.006, 0.060, 0.014), "chest"), 0.012)
    s.add(stretch_between((0, 0.850, 0.000), HEAD_AT - [0, 0.040, 0.048], 0.056, 0.048, "neck", "head"), 0.03)


def sculpt_leg(s: Sculpt, hip=(0.062, 0.505, -0.050)):
    knee, hock, ball = (0.135, 0.352, 0.082), (0.122, 0.178, -0.078), (0.134, 0.048, 0.010)
    s.add(stretch_between(hip, knee, 0.054, 0.030, "thigh.L", swell=1.08), 0.022)
    s.add(stretch_between(knee, hock, 0.028, 0.018, "shin.L", swell=1.1), 0.012)
    s.add(stretch_between(hock, ball, 0.019, 0.017, "foot.L"), 0.01)
    s.add(Lump(knee, (0.031, 0.031, 0.031), "shin.L"), 0.012)
    for side, long in TOES:
        s.add(stretch_between((ball[0] + side * 0.3, 0.040, 0.012), (ball[0] + side * 1.5, 0.018, 0.012 + long), 0.018, 0.011, "toes.L"), 0.012)


def find_finger(at):
    side, long = FINGERS[at]
    root = HAND_AT + [side, -0.030, 0.012]
    middle = root + [side * 0.7, -long * 0.52, 0.042]
    return root, middle, middle + [side * 0.2, -long * 0.46, 0.002]


def sculpt_arm(s: Sculpt):
    shoulder, elbow, wrist = (0.135, 0.828, -0.008), (0.262, 0.668, -0.058), (0.316, 0.505, 0.080)
    s.add(Lump((0.122, 0.825, -0.012), (0.055, 0.056, 0.052), "upperarm.L"), 0.035)
    s.add(stretch_between(shoulder, elbow, 0.043, 0.026, "upperarm.L", swell=1.12), 0.02)
    s.add(stretch_between(elbow, wrist, 0.030, 0.024, "forearm.L", swell=1.45), 0.014)
    s.add(Lump(elbow, (0.027, 0.027, 0.027), "forearm.L"), 0.01)
    s.add(Lump(HAND_AT + [0, -0.012, 0.000], (0.058, 0.058, 0.030), "hand.L"), 0.018)
    for at in range(len(FINGERS)):
        root, middle, tip = find_finger(at)
        s.add(stretch_between(root, middle, 0.022, 0.018, "hand.L"), 0.008)
        s.add(stretch_between(middle, tip, 0.018, 0.010, "hand.L"), 0.004)
        s.add(Lump(middle, (0.0215,) * 3, "hand.L"), 0.004)
    s.add(stretch_between(HAND_AT + [-0.030, 0.002, 0.010], HAND_AT + [-0.075, -0.040, 0.060], 0.023, 0.017, "hand.L"), 0.01)
    s.add(stretch_between(HAND_AT + [-0.075, -0.040, 0.060], HAND_AT + [-0.078, -0.085, 0.078], 0.017, 0.010, "hand.L"), 0.005)


def sculpt_wing_arm(s: Sculpt):
    shoulder, elbow, wrist, tip = (tilt_wing(joint) for joint in JOINTS)
    s.add(stretch_between((0.040, 0.815, -0.070), shoulder + (elbow - shoulder) * 0.3, 0.044, 0.026, "chest", "wing1.L"), 0.025)
    s.add(stretch_between(shoulder, elbow, 0.028, 0.018, "wing1.L"), 0.012)
    s.add(stretch_between(elbow, wrist, 0.019, 0.015, "wing2.L"), 0.008)
    s.add(stretch_between(wrist, tip, 0.017, 0.011, "wing3.L"), 0.006)


def sculpt_ear(s: Sculpt, ear=HEAD_AT + EAR_AT, way=EAR_WAY):
    """Вухо — довга тонка перетинка на хрящі, з порваним краєм."""
    s.add(Loft([(0, -0.012, 0, 0.040, 0.020, 0.020, "ear.L"), (0, 0.085, 0, 0.070, 0.0095, 0.0095, "ear.L"), (0, 0.190, -0.012, 0.048, 0.0085, 0.0085, "ear.L"), (0, 0.330, -0.042, 0.006, 0.006, 0.006, "ear.L")], frame=way, origin=ear), 0.01)
    s.add(Loft([(0, 0.000, 0.009, 0.015, 0.015, 0.015, "ear.L"), (-0.022, 0.165, 0.000, 0.011, 0.011, 0.011, "ear.L"), (-0.002, 0.332, -0.042, 0.006, 0.006, 0.006, "ear.L")], frame=way, origin=ear), 0.008)
    for up, side, deep in ((0.062, -0.070, 0.026), (0.140, -0.056, 0.022), (0.105, 0.074, 0.022)):
        s.cut(Lump(ear + way @ np.array([side, up, -0.006]), (deep, 0.015, 0.040), "ear.L", way @ turn(0, 0, 28 * np.sign(side))), 0.003)


def sculpt_head(s: Sculpt):
    s.add(head_lump((0, 0.034, -0.018), (0.118, 0.100, 0.120)), 0.03)
    s.add(head_lump((0, -0.026, 0.070), (0.072, 0.040, 0.064)), 0.028)
    # Вилиця, запала очниця, навислий кутий брів, запала щока.
    s.add(head_lump((0.078, -0.012, 0.062), (0.036, 0.022, 0.044), turn(0, 26, 16)), 0.016)
    s.cut(head_lump(EYE_AT + [0, 0, 0.016], (0.035, 0.021, 0.034), turn(0, 20, 18)), 0.008)
    s.add(head_lump((0.056, 0.048, 0.092), (0.058, 0.019, 0.032), turn(16, 20, 26)), 0.008)
    s.cut(head_lump((0.096, -0.052, 0.072), (0.028, 0.026, 0.036)), 0.02)
    s.add(head_lump((0, 0.040, 0.104), (0.018, 0.026, 0.024)), 0.014)
    s.add(head_lump((0, -0.004, 0.130), (0.020, 0.026, 0.024), turn(-32)), 0.012)
    s.cut(head_lump((0.012, -0.016, 0.150), (0.006, 0.009, 0.012), turn(0, 26, 24)), 0.004)
    # Паща: щілина від вуха до вуха з задертими кутиками.
    s.cut(Loft([(0, -0.053, -0.012, 0.088, 0.010, 0.022, "head"), (0, -0.058, 0.060, 0.078, 0.010, 0.028, "head"), (0, -0.062, 0.170, 0.056, 0.010, 0.030, "head")], origin=HEAD_AT, power=2.6), 0.006)
    s.cut(head_lump((0.078, -0.040, 0.052), (0.020, 0.012, 0.038), turn(0, 26, 32)), 0.006)
    way, where = turn(JAW_OPEN), HEAD_AT + JAW_AT
    s.add(Loft([(0, -0.030, -0.014, 0.084, 0.022, 0.034, "jaw"), (0, -0.044, 0.040, 0.074, 0.016, 0.036, "jaw"), (0, -0.046, 0.095, 0.052, 0.014, 0.030, "jaw"), (0, -0.040, 0.140, 0.024, 0.012, 0.022, "jaw")], frame=way, origin=where, power=2.3), 0.012)
    s.cut(Loft([(0, -0.024, 0.006, 0.054, 0.012, 0.014, "jaw"), (0, -0.028, 0.080, 0.048, 0.012, 0.014, "jaw"), (0, -0.026, 0.122, 0.024, 0.008, 0.010, "jaw")], frame=way, origin=where), 0.006)


def sculpt_tail(s: Sculpt, joints=TAIL, girths=TAIL_GIRTH):
    """Хвіст із члеників: кожен потовщений посередині й перетиснутий на стику."""
    for at, (start, end) in enumerate(zip(joints, joints[1:])):
        s.add(stretch_between(start, end, girths[at] * 0.78, girths[at + 1] * 0.74, f"tail{at + 1}", swell=1.55), 0.005)


def sculpt_knobs(s: Sculpt):
    """Нарости на плечах, передпліччях, спині й лобі: шкура біса не гладка."""
    for spot, size, bone in (
        ((0.156, 0.866, -0.028), 0.019, "upperarm.L"), ((0.214, 0.752, -0.058), 0.014, "upperarm.L"), ((0.280, 0.628, -0.034), 0.016, "forearm.L"),
        ((0.294, 0.590, -0.006), 0.012, "forearm.L"), ((0.062, 0.872, -0.098), 0.020, "chest"), ((0.102, 0.822, -0.108), 0.016, "chest"),
        ((0.046, 0.752, -0.114), 0.014, "spine"), ((0.130, 0.415, 0.052), 0.015, "thigh.L"),
    ):
        s.add(Lump(spot, (size,) * 3, bone), 0.006)
    for spot, size in (((0.030, 0.108, 0.056), 0.012), ((0.072, 0.092, 0.038), 0.010)):
        s.add(head_lump(spot, (size,) * 3), 0.006)


def sculpt_stinger(s: Sculpt):
    end = np.array(TAIL[-1])
    s.add(Lump(end + [0, 0.030, 0.006], (0.032, 0.048, 0.034), "tail7", turn(12)), 0.008)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_leg, sculpt_arm, sculpt_wing_arm, sculpt_head, sculpt_ear, sculpt_tail, sculpt_stinger, sculpt_knobs):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.520, -0.052)), ("loin", "hips", (0, 0.605, -0.045)), ("spine", "loin", (0, 0.690, -0.042)), ("chest", "spine", (0, 0.770, -0.035)),
    ("neck", "chest", (0, 0.868, 0.022)), ("head", "neck", tuple(HEAD_AT - [0, 0.040, 0.050])), ("jaw", "head", tuple(HEAD_AT + JAW_AT)), ("ear.L", "head", tuple(HEAD_AT + EAR_AT)),
    ("upperarm.L", "chest", (0.132, 0.830, -0.008)), ("forearm.L", "upperarm.L", (0.262, 0.668, -0.058)), ("hand.L", "forearm.L", (0.318, 0.498, 0.084)),
    ("thigh.L", "hips", (0.064, 0.500, -0.048)), ("shin.L", "thigh.L", (0.135, 0.352, 0.082)), ("foot.L", "shin.L", (0.122, 0.178, -0.078)), ("toes.L", "foot.L", (0.134, 0.040, 0.014)),
    *((f"tail{at + 1}", f"tail{at}" if at else "hips", TAIL[at]) for at in range(len(TAIL) - 1)),
    *((name, parent, tuple(tilt_wing(spot))) for name, parent, spot in WING.bones()),
]


def find_matter(points):
    return np.full(len(points), SKIN)


def dress(points, normals, shares, bones) -> Coat:
    """Багряна шкіра: охристе черево, майже чорні хребет, кисті, ступні й кінець хвоста, жаринки всередині вух."""
    folded = np.stack([np.abs(points[:, 0]), points[:, 1], points[:, 2]], 1)
    has = lambda *names: sum((shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names), np.zeros(len(points)))
    speck, patch, blot = wander(points, 40, 13), wander(points, 11, 15), wander(points, 22, 18)
    belly = fade(normals[:, 2], 0.1, 0.9) * fade(points[:, 2], -0.02, 0.04) * has("hips", "loin", "spine", "chest", "neck", "jaw")
    back = fade(-normals[:, 2] + patch * 0.35, 0.25, 1.1) * has("hips", "loin", "spine", "chest", "neck", "head")
    ends = fade(has("hand", "toes"), 0.3, 1.0)
    sting = np.exp(-(((points - np.array(TAIL[-1]) - [0, 0.04, 0]) / 0.075) ** 2).sum(1))
    rings = sum(np.exp(-(((points - spot) / 0.028) ** 2).sum(1)) for spot in np.array(TAIL[1:-1]))
    socket = np.exp(-(((folded - HEAD_AT - EYE_AT) / 0.040) ** 2).sum(1) ** 2)
    lips = fade(-np.abs(points[:, 1] - (HEAD_AT[1] - 0.056)), -0.030, -0.010) * fade(points[:, 2], HEAD_AT[2] + 0.03, HEAD_AT[2] + 0.08) * has("head", "jaw")
    inner = has("ear") * fade(normals[:, 2], -0.1, 0.6)
    pale = np.clip(belly * 0.75 + inner * 0.85 + 0.14 * speck, 0, 1)
    dark = np.clip(back * 0.65 + ends * 0.75 + rings * 0.55 + socket * 0.8 + lips * 0.6 + fade(blot, 0.18, 0.5) * 0.55 + fade(-wander(points, 75, 21), 0.35, 0.7) * 0.3 + fade(-points[:, 1], -0.30, -0.08) * 0.45, 0, 1) * (1 - sting)
    warm = np.clip(sting * 1.0 + inner * 0.8 + fade(patch + blot * 0.5, 0.15, 0.6) * 0.6, 0, 1)
    dye = np.stack([pale, dark, warm, np.clip(0.50 + 0.10 * speck + 0.05 * patch, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero + 0.4, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def stain(piece, dark=0.0):
    piece.dye = np.stack([np.zeros(len(piece.spots)), np.full(len(piece.spots), dark), np.zeros(len(piece.spots)), 1.1 - piece.shade * 0.7], 1)
    return piece


def grow_horns():
    root = HEAD_AT + [0.052, 0.100, 0.022]
    horn = bend_cone(root, HEAD_AT + [0.110, 0.285, -0.150], 0.042, "head", HORN, bow=(0.028, 0.040, 0.052), sides=9, rings=14, ridges=0.10)
    spurs = [bend_cone(HEAD_AT + at, HEAD_AT + at + np.array(way), thick, "head", HORN, bow=(0, 0.008, 0), sides=6, rings=4) for at, way, thick in (
        ((0.100, 0.066, 0.040), (0.040, 0.046, -0.030), 0.015),
        ((0.098, -0.032, 0.040), (0.050, -0.012, -0.026), 0.011),
        ((0.090, -0.058, 0.010), (0.040, -0.030, -0.030), 0.010),
    )]
    return [horn, *spurs]


def grow_crest():
    """Ряд шипів від тімʼя до крижів."""
    spots = [(HEAD_AT + [0, y, z], long, "head") for y, z, long in ((0.124, 0.030, 0.060), (0.132, -0.040, 0.050), (0.102, -0.108, 0.042))]
    spots += [(np.array((0, y, z)), long, bone) for y, z, long, bone in ((0.885, -0.108, 0.050, "chest"), (0.826, -0.152, 0.058, "chest"), (0.765, -0.136, 0.048, "chest"), (0.704, -0.126, 0.040, "spine"), (0.570, -0.132, 0.030, "hips"))]
    return [bend_cone(root, root + np.array([0, 0.55, -0.85]) * long, long * 0.22, bone, HORN, bow=(0, long * 0.15, 0), sides=5, rings=3) for root, long, bone in spots]


def grow_teeth():
    pieces = []
    for x, z, long in ((0.010, 0.134, 0.030), (0.027, 0.128, 0.018), (0.042, 0.116, 0.036), (0.055, 0.098, 0.016), (0.064, 0.078, 0.022), (0.071, 0.056, 0.014)):
        pieces.append(bend_cone(HEAD_AT + [x, -0.047, z], HEAD_AT + [x * 1.03, -0.047 - long, z + 0.006], 0.0062, "head", TOOTH, sides=5, rings=3))
    for x, z, long in ((0.008, 0.130, 0.018), (0.022, 0.122, 0.034), (0.036, 0.104, 0.016), (0.048, 0.086, 0.028), (0.058, 0.062, 0.015)):
        pieces.append(bend_cone(jaw_spot(x, -0.028, z), jaw_spot(x * 1.04, -0.028 + long, z + 0.005), 0.0060, "jaw", TOOTH, sides=5, rings=3))
    return pieces


def grow_claws():
    pieces = []
    for at in range(len(FINGERS)):
        _, middle, tip = find_finger(at)
        way = (tip - middle) / np.linalg.norm(tip - middle)
        pieces.append(bend_cone(tip - way * 0.012, tip + way * 0.066 + [0, 0, 0.040], 0.0135, "hand.L", HORN, bow=(0, 0, 0.014), sides=6, rings=5))
    pieces.append(bend_cone(HAND_AT + [-0.078, -0.080, 0.076], HAND_AT + [-0.070, -0.134, 0.108], 0.0125, "hand.L", HORN, bow=(0, 0, 0.008), sides=6, rings=4))
    for side, long in TOES:
        root = np.array((0.134 + side * 1.5, 0.020, 0.010 + long))
        pieces.append(bend_cone(root, root + [side * 0.3, -0.016, 0.042], 0.0110, "toes.L", HORN, bow=(0, 0.010, 0), sides=6, rings=3))
    return [stain(piece, 1.0) for piece in pieces]


def grow_barbs():
    """Шпичаки: лікті, пʼяти й жало."""
    elbow, hock, end = np.array((0.268, 0.668, -0.066)), np.array((0.122, 0.180, -0.090)), np.array(TAIL[-1])
    return [
        stain(bend_cone(elbow, elbow + [0.030, 0.014, -0.075], 0.013, "forearm.L", HORN, bow=(0, 0.012, 0), sides=6, rings=4), 0.6),
        stain(bend_cone(hock, hock + [0.004, -0.030, -0.046], 0.010, "foot.L", HORN, sides=5, rings=3), 0.6),
    ], stain(bend_cone(end + [0, 0.062, 0.012], end + [0, 0.100, 0.120], 0.016, "tail7", HORN, bow=(0, 0.052, -0.014), sides=7, rings=8), 0.8)


def stretch_wing():
    fingers = [(name, JOINTS[2], opened, long, arch) for name, opened, _, long, arch in FINGER_RAYS]
    skin = [span_fingers(first, second, rows=8, cols=11) for first, second in zip(fingers, fingers[1:])]
    skin.append(span_arm(JOINTS[:3], fingers[-1], FLANK, ("wing1.L", "wing2.L", "flap.L"), rows=7, cols=11))
    bones = []
    for name, root, opened, long, arch in fingers:
        tip = reach_along(root, opened, long * 1.03, arch, 1.0)
        bone = bend_cone(root, tip, 0.014, name, MEMBRANE, bow=(0, arch, 0), sides=6, rings=8, detail=1)
        bone.dye = np.tile([0.0, 0.70, 0.30, 0.50], (len(bone.spots), 1))
        nail = bend_cone(tip - point_out(opened) * 0.040, tip + point_out(opened - 26) * 0.052, 0.008, name, HORN, sides=5, rings=3)
        bones += [bone, stain(nail, 0.6)]
    wrist = JOINTS[2]
    bones.append(stain(bend_cone(wrist, wrist + [0.030, 0.050, 0.095], 0.016, "wing3.L", HORN, bow=(0, 0.024, 0), sides=6, rings=5), 0.6))
    return [tilt_piece(piece) for piece in (*skin, *bones)]


def build_pieces():
    barbs, sting = grow_barbs()
    paired = [round_eye(HEAD_AT + EYE_AT, EYE_SIZE, "head"), *grow_horns(), *grow_teeth(), *grow_claws(), *barbs, *stretch_wing()]
    way = turn(JAW_OPEN)
    palate = Sculpt().add(Loft([(0, -0.050, 0.000, 0.054, 0.006, 0.006, "head"), (0, -0.050, 0.110, 0.036, 0.006, 0.006, "head")], origin=HEAD_AT))
    tongue = Sculpt().add(Loft([(0, -0.028, 0.000, 0.032, 0.010, 0.010, "jaw"), (0, -0.020, 0.080, 0.028, 0.011, 0.010, "jaw"), (0, -0.030, 0.140, 0.014, 0.006, 0.006, "jaw"), (0, -0.064, 0.170, 0.006, 0.004, 0.004, "jaw")], frame=way, origin=HEAD_AT + JAW_AT))
    return [*paired, *(mirror(piece) for piece in paired), *grow_crest(), sting, carve_piece(palate, 0.005, 200, "head", GUM), carve_piece(tongue, 0.0035, 300, "jaw", GUM)]


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 0.5, False, SKIN, 6
PLANS = {0: {"body": 24000}}
FOCUSES = [((0, 0.97, 0.27), 0.20, 2.4), ((0.32, 0.42, 0.13), 0.13, 1.6), ((-0.32, 0.42, 0.13), 0.13, 1.6)]
VIEWS = [(90, 0, (0, .7, -.1), 2.0), (40, 8, (0, .7, 0), 2.0), (0, 2, (0, .7, 0), 2.0), (160, 15, (0, .7, 0), 2.0)]
HEAD_VIEWS = [(0, 0, (0, 1.02, .15), .75), (50, 8, (0, 1.02, .12), .8)]
LEGS = [{"joints": [f"{name}.{side}" for name in ("thigh", "shin", "foot", "toes")]} for side in "LR"]
ARMS = [[f"{name}.{side}" for name in ("upperarm", "forearm", "hand")] for side in "LR"]
FACTS = {
    "family": "biped", "flies": True, "jawOpen": JAW_OPEN - REST_GAPE, "legs": LEGS, "arms": ARMS,
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck", "head"], "tail": [f"tail{at + 1}" for at in range(len(TAIL) - 1)], "ears": ["ear.L", "ear.R"],
    "wings": [{**wing, "drape": 80} for wing in WING.facts(36, 6)],
}
