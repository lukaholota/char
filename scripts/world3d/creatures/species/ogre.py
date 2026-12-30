"""Огр: важкий тулуб на коротких ногах, довгі руки, мала голова з навислим чолом. Зріст близько 1,6 одиниці."""
import numpy as np

from fur import Coat
from hide import thin_out
from pieces import COAT, GUM, HORN, LEATHER, SKIN, TOOTH, UNDERLYING, Piece, bend_cone, carve_piece, mirror, round_eye
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, mix, wander

HEAD_AT, JAW_AT, JAW_OPEN = np.array([0, 1.462, 0.220]), np.array([0, -0.030, 0.020]), 27
# У спокої паща лишається прочиненою: зімкнений рот робив з огра сонного товстуна.
REST_GAPE = 11
# Бородавки: місце й розмір на лівій половині, права дзеркалить.
WARTS = (((0.170, 1.420, -0.105), 0.022), ((0.085, 1.385, -0.165), 0.016), ((0.245, 1.445, -0.010), 0.018), ((0.405, 1.335, -0.050), 0.019), ((0.425, 1.240, -0.075), 0.013), ((0.150, 1.235, -0.195), 0.020), ((0.060, 1.130, -0.215), 0.014), ((0.230, 1.080, -0.165), 0.017))
EYE_AT, EYE_SIZE, EYE_WAY = np.array([0.0430, 0.0180, 0.1020]), 0.0140, (0.30, -0.02, 0.95)
EAR_AT, EAR_WAY = np.array([0.090, 0.012, 0.005]), turn(-16, 34, -66)
GRIP = np.array([0.500, 0.572, 0.085])
OPEN_FINGERS = ((0.056, 0.0205, 0.022), (0.018, 0.0215, 0.034), (-0.019, 0.0205, 0.044), (-0.053, 0.0180, 0.052))
THUMB = ((0.488, 0.655, 0.130, 0.032), (0.474, 0.612, 0.168, 0.028), (0.464, 0.574, 0.186, 0.023), (0.456, 0.546, 0.192, 0.018))
TOES = ((-0.050, 0.075, 0.027, 0.034), (-0.012, 0.083, 0.020, 0.030), (0.020, 0.074, 0.019, 0.027), (0.047, 0.060, 0.017, 0.024))
FOOT_AT, FOOT_WAY = np.array([0.196, 0, 0.115]), turn(0, 11)


def in_head(point):
    return HEAD_AT + np.asarray(point, float)


def head_lump(center, radii, frame=None):
    return Lump(in_head(center), radii, "head", frame)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.740, -0.020, 0.190, 0.140, 0.140, "hips"), (0, 0.860, -0.005, 0.245, 0.165, 0.190, "hips"), (0, 1.000, 0.015, 0.275, 0.170, 0.245, "loin"),
        (0, 1.140, 0.010, 0.285, 0.180, 0.225, "spine"), (0, 1.270, 0.000, 0.285, 0.185, 0.185, "chest"), (0, 1.370, 0.015, 0.200, 0.140, 0.130, "chest"),
    ], power=2.2), 0.03)
    s.add(Lump((0, 0.985, 0.150), (0.225, 0.165, 0.165), "loin"), 0.09)
    s.add(Lump((0.115, 1.225, 0.140), (0.122, 0.080, 0.080), "chest", turn(16, 12, -8)), 0.045)
    s.add(Lump((0.225, 1.160, -0.075), (0.090, 0.180, 0.095), "chest", turn(0, 0, -10)), 0.08)
    s.add(Lump((0.130, 1.385, -0.030), (0.160, 0.070, 0.095), "chest", turn(0, 0, -16)), 0.09)
    s.add(Lump((0, 1.330, -0.110), (0.200, 0.120, 0.090), "chest"), 0.09)
    s.add(Loft([(0, 1.340, 0.030, 0.150, 0.120, 0.110, "chest"), (0, 1.400, 0.120, 0.124, 0.104, 0.094, "neck"), (0, 1.452, 0.200, 0.100, 0.092, 0.062, "head")], power=2.2), 0.07)
    s.add(Lump((0, 1.370, -0.095), (0.185, 0.130, 0.120), "chest", turn(14)), 0.09)
    for spot, size in WARTS:
        s.add(Lump((spot[0], spot[1], find_back(s, spot[0], spot[1]) + size * 0.25), (size,) * 3, "chest" if spot[0] < 0.3 else "upperarm.L"), 0.008)
    for x, y, z in trace_folds(s):
        s.cut(Lump((x, y, z + 0.019), (0.030, 0.013, 0.022), "loin"), 0.048)
    s.cut(Lump((0, 0.968, find_front(s, np.zeros(1), np.full(1, 0.968))[0] + 0.004), (0.017, 0.012, 0.026), "loin"), 0.014)


def find_front(s: Sculpt, x, y):
    """Де поверхня тулуба спереду."""
    near, far = np.zeros(len(x)), np.full(len(x), 0.6)
    for _ in range(24):
        middle = (near + far) / 2
        is_inside = s.measure(np.stack([x, y, middle], 1)) < 0
        near, far = np.where(is_inside, middle, near), np.where(is_inside, far, middle)
    return near


def find_back(s: Sculpt, x, y):
    """Де поверхня тулуба ззаду."""
    near, far = 0.0, -0.6
    for _ in range(24):
        middle = (near + far) / 2
        near, far = (middle, far) if s.measure(np.array([[x, y, middle]]))[0] < 0 else (near, middle)
    return near


def trace_folds(s: Sculpt):
    """Складка під грудьми: точки лівої половини."""
    share = np.linspace(0, 1, 22)
    x, y = 0.022 + 0.190 * share, 1.158 - 0.016 * np.sin(np.pi * share) + 0.030 * share**3
    return np.stack([x, y, find_front(s, x, y)], 1)


def sculpt_arm(s: Sculpt):
    s.add(Lump((0.325, 1.325, 0.000), (0.108, 0.118, 0.112), "upperarm.L", turn(0, 0, 18)), 0.09)
    s.add(Loft([
        (0.340, 1.300, 0.000, 0.088, 0.092, 0.090, "upperarm.L"), (0.392, 1.160, -0.008, 0.080, 0.084, 0.080, "upperarm.L"), (0.432, 1.030, -0.020, 0.064, 0.066, 0.064, "forearm.L"),
        (0.458, 0.920, 0.005, 0.079, 0.076, 0.080, "forearm.L"), (0.485, 0.790, 0.042, 0.060, 0.058, 0.062, "forearm.L"), (0.496, 0.700, 0.068, 0.045, 0.050, 0.050, "hand.L"),
    ]), 0.06)
    s.add(Lump((0.385, 1.170, 0.045), (0.056, 0.110, 0.052), "upperarm.L", turn(0, 0, 17)), 0.05)
    s.add(Lump((0.400, 1.150, -0.060), (0.052, 0.120, 0.046), "upperarm.L", turn(6, 0, 17)), 0.05)
    s.add(Lump((0.488, 0.935, 0.030), (0.046, 0.110, 0.056), "forearm.L", turn(-16, 0, 10)), 0.05)
    s.add(Lump((0.440, 1.015, -0.070), (0.030, 0.036, 0.024), "forearm.L"), 0.04)
    s.add(Lump((0.508, 0.638, 0.080), (0.045, 0.056, 0.074), "hand.L"), 0.04)
    sculpt_fist(s)
    sculpt_open_hand(s)


def find_finger(at):
    """Від кісточок до пучки розслабленої руки: x убік від долоні, y донизу, z уздовж погляду; далі товщина."""
    ahead, size, curl = OPEN_FINGERS[at]
    return [(x - curl * share**2, y, ahead * (1 + 0.32 * share), size * thick) for share, x, y, thick in ((0, 0.008, 0.026, 1.16), (0.3, 0.014, -0.024, 1.12), (0.65, 0.008, -0.066, 1.02), (1, -0.004, -0.100 - size, 0.86))]


def sculpt_open_hand(s: Sculpt):
    around = turn(0, 90)
    for at in range(len(OPEN_FINGERS)):
        s.add(Loft([(-z, y, x, r, r, r, "hand.L") for x, y, z, r in find_finger(at)], frame=around, origin=GRIP), 0.007, side=1)
        x, y, z, r = find_finger(at)[0]
        s.add(Lump(GRIP + [x + 0.012, y + 0.006, z], (r * 0.8, r * 1.1, r * 0.9), "hand.L"), 0.014, side=1)
    s.add(Loft([(*spot, r, r, r, "hand.L") for *spot, r in THUMB]), 0.014, side=1)


def sculpt_fist(s: Sculpt):
    """Кулак навколо держака вздовж погляду: праворуч у ньому палиця."""
    s.add(Lump(GRIP + [0.004, 0.010, 0], (0.036, 0.036, 0.074), "hand.L"), 0.012, side=-1)
    around = turn(0, 90)
    for at, (ahead, size) in enumerate(((0.053, 0.0205), (0.018, 0.0215), (-0.018, 0.0205), (-0.051, 0.0180))):
        path = [(0, 0.056, 0.026, size * 1.18), (0, 0.020, 0.046, size * 1.28), (0, -0.021, 0.039, size * 1.18), (0, -0.041, 0.008, size * 1.14), (0, -0.026, -0.022, size)]
        s.add(Loft([(x, y, z, r, r, r, "hand.L") for x, y, z, r in path], frame=around, origin=GRIP + [0, 0, ahead]), 0.010, side=-1)
        s.add(Lump(GRIP + [0.034, 0.050, ahead], (size, size * 0.95, size * 1.0), "hand.L"), 0.012, side=-1)
    s.add(Loft([(0.480, 0.640, 0.125, 0.032, 0.032, 0.032, "hand.L"), (0.466, 0.606, 0.152, 0.028, 0.028, 0.028, "hand.L"), (0.474, 0.568, 0.158, 0.025, 0.025, 0.025, "hand.L"), (0.494, 0.542, 0.150, 0.020, 0.020, 0.020, "hand.L")]), 0.014, side=-1)


def sculpt_leg(s: Sculpt):
    s.add(Loft([
        (0.130, 0.800, -0.005, 0.130, 0.140, 0.140, "thigh.L"), (0.155, 0.620, 0.012, 0.128, 0.130, 0.136, "thigh.L"), (0.174, 0.440, 0.022, 0.100, 0.098, 0.102, "shin.L"),
        (0.184, 0.320, -0.004, 0.107, 0.112, 0.090, "shin.L"), (0.190, 0.180, -0.012, 0.079, 0.082, 0.076, "shin.L"), (0.191, 0.095, -0.004, 0.080, 0.078, 0.078, "foot.L"),
    ]), 0.05)
    s.add(Lump((0.174, 0.435, 0.075), (0.050, 0.052, 0.034), "shin.L"), 0.05)
    s.add(Lump((0.200, 0.320, -0.055), (0.062, 0.105, 0.064), "shin.L", turn(-4)), 0.05)
    s.add(Loft([(0, 0.052, -0.180, 0.066, 0.046, 0.050, "foot.L"), (0, 0.076, -0.085, 0.080, 0.056, 0.074, "foot.L"), (0, 0.050, 0.000, 0.084, 0.040, 0.046, "toes.L"), (0, 0.034, 0.055, 0.074, 0.028, 0.032, "toes.L")], frame=FOOT_WAY, origin=FOOT_AT, power=2.3), 0.04)
    for side, ahead, wide, long in TOES:
        s.add(Lump(FOOT_AT + FOOT_WAY @ np.array([side, 0.028, ahead]), (wide, 0.026, long), "toes.L", FOOT_WAY @ turn(10)), 0.012)


def sculpt_head(s: Sculpt):
    s.add(head_lump((0, 0.048, -0.004), (0.100, 0.098, 0.118)), 0.05)
    s.add(head_lump((0, -0.010, 0.045), (0.088, 0.075, 0.082)), 0.05)
    s.add(head_lump((0.044, 0.050, 0.100), (0.056, 0.024, 0.036), turn(8, 20, 15)), 0.028)
    s.add(head_lump((0, 0.040, 0.112), (0.030, 0.022, 0.026)), 0.020)
    s.add(head_lump((0.070, -0.008, 0.072), (0.036, 0.030, 0.044), turn(0, 24, -18)), 0.030)
    s.add(head_lump((0, -0.040, 0.092), (0.066, 0.032, 0.050)), 0.035)
    s.add(head_lump((0, 0.010, 0.122), (0.020, 0.032, 0.026), turn(-14)), 0.022)
    s.add(head_lump((0, -0.012, 0.146), (0.029, 0.021, 0.023)), 0.014)
    s.add(head_lump((0.027, -0.017, 0.132), (0.018, 0.0155, 0.020), turn(0, 18)), 0.010)
    s.cut(head_lump((0.0145, -0.0275, 0.147), (0.0080, 0.0070, 0.0110), turn(0, 12)), 0.005)
    s.cut(head_lump(EYE_AT + [0.003, 0, 0.008], (0.0190, 0.0088, 0.0190), turn(0, 20, -8)), 0.010)
    s.add(head_lump(EYE_AT + [0.001, 0.0130, 0.003], (0.0220, 0.0072, 0.0180), turn(12, 20, 12)), 0.007)
    s.add(head_lump(EYE_AT + [0.001, -0.0135, 0.001], (0.0200, 0.0062, 0.0150), turn(-12, 20, -4)), 0.008)
    s.add(head_lump((0.062, -0.030, 0.108), (0.013, 0.028, 0.016), turn(0, 20, 22)), 0.016)
    s.cut(Loft([(0, -0.070, 0.020, 0.030, 0.010, 0.022, "head"), (0, -0.072, 0.080, 0.054, 0.014, 0.030, "head"), (0, -0.071, 0.170, 0.056, 0.014, 0.040, "head")], origin=HEAD_AT, power=2.6), 0.010)
    way, where = turn(JAW_OPEN), in_head(JAW_AT)
    s.add(Loft([(0, -0.030, -0.030, 0.084, 0.034, 0.045, "jaw"), (0, -0.046, 0.030, 0.086, 0.026, 0.050, "jaw"), (0, -0.050, 0.085, 0.076, 0.024, 0.048, "jaw"), (0, -0.046, 0.122, 0.050, 0.024, 0.040, "jaw")], frame=way, origin=where, power=2.5), 0.025)
    s.add(Lump(where + way @ np.array([0, -0.066, 0.132]), (0.036, 0.026, 0.022), "jaw", way), 0.025)
    s.cut(Loft([(0, -0.018, 0.030, 0.040, 0.012, 0.016, "jaw"), (0, -0.020, 0.090, 0.044, 0.012, 0.016, "jaw"), (0, -0.018, 0.118, 0.032, 0.010, 0.014, "jaw")], frame=way, origin=where), 0.008)
    ear = in_head(EAR_AT)
    s.add(Loft([(0, -0.012, 0, 0.028, 0.018, 0.018, "ear.L"), (0, 0.030, 0, 0.034, 0.014, 0.013, "ear.L"), (0, 0.066, -0.004, 0.023, 0.0085, 0.0085, "ear.L"), (0, 0.098, -0.010, 0.0060, 0.0050, 0.0050, "ear.L")], frame=EAR_WAY, origin=ear), 0.016)
    s.cut(Loft([(0, 0.006, 0.018, 0.016, 0.012, 0.012, "ear.L"), (0, 0.036, 0.014, 0.022, 0.010, 0.010, "ear.L"), (0, 0.066, 0.006, 0.012, 0.006, 0.006, "ear.L")], frame=EAR_WAY, origin=ear), 0.006)


def sculpt_mantle(s: Sculpt):
    """Шкура на плечах: товста, з нерівним краєм."""
    s.add(Lump((0.185, 1.392, -0.035), (0.195, 0.078, 0.150), "chest", turn(4, 0, -15)), 0.05)
    s.add(Lump((0, 1.330, -0.160), (0.220, 0.130, 0.075), "chest", turn(8)), 0.06)
    s.add(Lump((0.075, 1.190, -0.185), (0.085, 0.110, 0.038), "spine", turn(4, 0, 6)), 0.04)
    return s


def sculpt_kilt(s: Sculpt):
    s.add(Loft([(0, 0.850, 0.000, 0.262, 0.182, 0.215, "hips"), (0, 0.740, 0.005, 0.284, 0.190, 0.215, "thigh.L"), (0, 0.620, 0.010, 0.286, 0.182, 0.200, "thigh.L"), (0, 0.555, 0.012, 0.274, 0.168, 0.186, "thigh.L")], caps=(0.25, 0.22), power=2.2), 0.012)
    return s


def sculpt_belt(s: Sculpt):
    s.add(Loft([(0, 0.838, 0.003, 0.282, 0.198, 0.236, "hips"), (0, 0.884, 0.003, 0.280, 0.194, 0.240, "hips")], caps=(0.09, 0.09), power=2.3), 0.004)
    return s


def build_bracer():
    """Окремий шматок: на спільній сітці край шкіри й ременя виходив рваним."""
    s = Sculpt(is_mirrored=False)
    s.add(Loft([(0.470, 0.868, 0.019, 0.089, 0.087, 0.091, "forearm.L"), (0.488, 0.768, 0.048, 0.066, 0.065, 0.069, "forearm.L")], caps=(0.10, 0.10)), 0.004)
    for x, y, z, wide in ((0.4715, 0.856, 0.022, 0.092), (0.4865, 0.776, 0.0455, 0.0715)):
        s.add(Loft([(x - 0.0008, y + 0.004, z - 0.001, wide, wide, wide + 0.003, "forearm.L"), (x + 0.0008, y - 0.004, z + 0.001, wide, wide, wide + 0.003, "forearm.L")], caps=(0.07, 0.07)), 0.003)
    return carve_piece(s, 0.005, 420, UNDERLYING, LEATHER, detail=1, shade=0.9)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_leg, sculpt_arm, sculpt_mantle, sculpt_kilt, sculpt_belt, sculpt_head):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.820, -0.010)), ("loin", "hips", (0, 0.930, -0.030)), ("spine", "loin", (0, 1.070, -0.040)), ("chest", "spine", (0, 1.200, -0.040)),
    ("neck", "chest", (0, 1.375, 0.075)), ("head", "neck", (0, 1.440, 0.175)), ("jaw", "head", in_head(JAW_AT)), ("ear.L", "head", in_head(EAR_AT)),
    ("upperarm.L", "chest", (0.325, 1.330, 0.000)), ("forearm.L", "upperarm.L", (0.434, 1.022, -0.022)), ("hand.L", "forearm.L", (0.497, 0.692, 0.070)),
    ("thigh.L", "hips", (0.138, 0.790, 0.000)), ("shin.L", "thigh.L", (0.174, 0.440, 0.036)), ("foot.L", "shin.L", (0.191, 0.110, -0.008)), ("toes.L", "foot.L", (0.196, 0.036, 0.115)),
]


def find_cover(points):
    """Що вдягнено в точці: 0 — шкіра, 1 — хутро, 2 — ремінь."""
    fur = np.minimum(sculpt_mantle(Sculpt()).measure(points), sculpt_kilt(Sculpt()).measure(points)) < 0.010
    belt = sculpt_belt(Sculpt()).measure(points) < 0.005
    return np.where(belt, 2, np.where(fur & (points[:, 1] < 1.47), 1, 0))


def find_matter(points):
    return np.array([SKIN, COAT, LEATHER])[find_cover(points)]


def dress(points, normals, shares, bones) -> Coat:
    side, up, ahead = np.abs(points[:, 0]), points[:, 1], points[:, 2]
    local = np.stack([side, up - HEAD_AT[1], ahead - HEAD_AT[2]], 1)
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    cover = find_cover(points)
    fur, head = (cover == 1).astype(float), has("head", "jaw")
    speck, patch, blot = wander(points, 30, 3), wander(points, 6, 5), wander(points, 13, 8)
    belly = np.exp(-(((points - [0, 0.99, 0.30]) / [0.22, 0.17, 0.16]) ** 2).sum(1)) + np.exp(-(((np.stack([side, up, ahead], 1) - [0.11, 1.22, 0.20]) / [0.10, 0.07, 0.10]) ** 2).sum(1)) * 0.6
    palm = has("hand") * fade(-normals[:, 0] * np.sign(points[:, 0]), 0, 0.6)
    back = fade(-normals[:, 2] + normals[:, 1] * 0.6 + patch * 0.3, 0.2, 1.1)
    socket = np.exp(-(((local - EYE_AT) / 0.026) ** 2).sum(1) ** 2)
    nose = np.exp(-(((local - [0.012, -0.014, 0.146]) / 0.034) ** 2).sum(1))
    lips = fade(-np.abs(local[:, 1] + 0.066), -0.016, -0.004) * fade(ahead, HEAD_AT[2] + 0.09, HEAD_AT[2] + 0.12) * head
    knuckle = np.exp(-(((np.stack([side, up, ahead], 1) - [0.174, 0.435, 0.10]) / 0.05) ** 2).sum(1)) + has("hand") * 0.35 + has("toes") * 0.4 + has("ear") * 0.5
    pale = np.clip(belly * 0.55 + palm * 0.4 + 0.10 * speck, 0, 1)
    dark = np.clip(back * 0.38 + fade(blot, 0.38, 0.6) * 0.30 + socket * 0.55 + lips * 0.45 + fade(-up + patch * 0.12, -0.42, -0.02) * 0.62, 0, 1)
    elbow = np.exp(-(((np.stack([side, up, ahead], 1) - [0.440, 1.015, -0.070]) / 0.06) ** 2).sum(1))
    flush = fade(blot + patch * 0.4, 0.05, 0.55) * (1 - head * 0.6)
    warm = np.clip(nose * 0.36 + (knuckle + elbow) * 0.32 + flush * 0.26, 0, 1)
    trunk = Sculpt()
    sculpt_trunk(trunk)
    body = np.stack([side, up, ahead], 1)
    folds = np.concatenate([trace_folds(trunk), [[0, 0.968, 0.300]]])
    fold = np.exp(-((np.sqrt(((body[:, None] - folds) ** 2).sum(2)).min(1) / 0.024) ** 2))
    fold = np.maximum(fold, fade(-up, -0.945, -0.900) * fade(up, 0.86, 0.88) * (1 - has("forearm", "hand", "upperarm")) * 0.8)
    pale, dark, warm = pale * (1 - fold * 0.7), np.clip(dark + fold * 0.12, 0, 1), np.clip(warm + fold * 0.26, 0, 1)
    hair = head * fade(local[:, 1] - np.maximum(0, local[:, 2] - 0.0) * 0.9, 0.085, 0.105) * fade(-side, -0.055, -0.030)
    pale, dark, warm = mix(pale, np.clip(speck * 0.25, 0, 1), fur), mix(dark, np.clip(0.28 + patch * 0.5 + fade(up, 1.35, 1.46) * 0.3, 0, 1), fur), mix(warm, 1.0, fur)
    pale, dark = mix(pale, 0, hair), mix(dark, 0.95, hair)
    long = fur * (0.085 + 0.025 * patch + 0.020 * fade(-up, -0.62, -0.56)) + hair * 0.115
    comb = np.where((hair > 0.3)[:, None], [0, 0.15, -1], np.stack([np.sign(points[:, 0]) * 0.25 * fade(up, 1.2, 1.35), np.full(len(up), -1.0), np.where(ahead < 0, -0.25, 0.10)], 1))
    dye = np.stack([pale, dark, warm, np.clip(0.5 + 0.06 * speck + 0.05 * patch, 0, 1)], 1)
    return Coat(dye, 1 - np.clip(fur + hair, 0, 1), comb, long, 0.012 + long * (0.50 - 0.32 * hair), 0.10 + fur * 0.05 + hair * 0.10, np.where(speck > 0.2, 1, 0))


def build_club() -> list:
    s = Sculpt(is_mirrored=False)
    grip = GRIP * [-1, 1, 1]
    s.add(Loft([(0, 0, -0.130, 0.034, 0.034, 0.034, "hand.R"), (0, 0, -0.090, 0.027, 0.027, 0.027, "hand.R"), (0, 0, 0.100, 0.029, 0.029, 0.029, "hand.R"), (0.006, 0.008, 0.330, 0.043, 0.043, 0.043, "hand.R"), (-0.004, 0.012, 0.560, 0.092, 0.088, 0.090, "hand.R"), (0.004, 0.004, 0.720, 0.104, 0.100, 0.098, "hand.R"), (0, 0, 0.800, 0.072, 0.070, 0.070, "hand.R")], origin=grip, caps=(0.6, 0.45)), 0)
    for x, y, z, size in ((0.052, 0.030, 0.52, 0.030), (-0.056, -0.022, 0.61, 0.034), (0.026, -0.058, 0.68, 0.032), (-0.030, 0.060, 0.45, 0.024), (0.030, 0.020, 0.27, 0.022)):
        s.add(Lump(grip + [x, y, z], (size, size, size * 1.3), "hand.R"), 0.03)
    for angle in range(0, 360, 45):
        around = turn(0, 0, angle + 11) @ np.array([0.115, 0, 0])
        s.cut(Loft([(0, 0, 0.30, 0.006, 0.006, 0.006, "hand.R"), (0, 0, 0.55, 0.010, 0.010, 0.010, "hand.R"), (0, 0, 0.74, 0.007, 0.007, 0.007, "hand.R")], origin=grip + around * 0.92), 0.014)
    wood = carve_piece(s, 0.008, 1500, "hand.R", HORN, detail=1)
    wood.dye = np.tile([1.0, 0, 0, 0.62], (len(wood.spots), 1))
    spikes = []
    for angle, z, long in ((20, 0.60, 0.065), (95, 0.66, 0.060), (165, 0.57, 0.070), (240, 0.68, 0.062), (310, 0.62, 0.066), (55, 0.72, 0.050), (200, 0.73, 0.050)):
        way = turn(0, 0, angle) @ np.array([1.0, 0, 0])
        root = grip + way * 0.084 + [0, 0, z]
        spikes.append(bend_cone(root, root + way * long * 1.35 + [0, 0, 0.016], 0.0175, "hand.R", TOOTH, bow=(0, 0, 0.004), sides=7, rings=3))
    return [wood, *spikes]


def build_cord():
    """Шнурок намиста лежить на грудях; кінці ховає шкура."""
    half = np.array([(0, 1.284, 0.172), (0.028, 1.286, 0.180), (0.055, 1.294, 0.183), (0.080, 1.306, 0.172), (0.103, 1.318, 0.154), (0.125, 1.332, 0.138), (0.145, 1.352, 0.123), (0.155, 1.380, 0.122)])
    line = np.concatenate([half[:0:-1] * [-1, 1, 1], half])
    s = Sculpt(is_mirrored=False)
    for at, step in enumerate(np.linspace(0, len(line) - 1, 64)):
        s.add(Lump([np.interp(step, range(len(line)), line[:, axis]) for axis in range(3)] + np.array([0, 0.0022 * (-1) ** at, 0]), (0.0062,) * 3, "chest"), 0.003)
    return carve_piece(s, 0.0025, 700, "chest", LEATHER)


def build_skull(center, size, bone):
    """Трофейний череп на поясі."""
    at = lambda *point: np.array(center) + np.array(point) * size
    s = Sculpt(is_mirrored=False)
    s.add(Lump(at(0, 0.15, 0), (size, size * 0.95, size * 0.95), bone), 0)
    s.add(Lump(at(0, -0.72, 0.28), (size * 0.56, size * 0.46, size * 0.55), bone), size * 0.25)
    for side in (-0.38, 0.38):
        s.cut(Lump(at(side, 0.0, 0.88), (size * 0.29, size * 0.27, size * 0.45), bone), size * 0.08)
    s.cut(Lump(at(0, -0.40, 0.95), (size * 0.12, size * 0.19, size * 0.30), bone), size * 0.05)
    for side in (-0.24, 0, 0.24):
        s.cut(Lump(at(side, -0.88, 0.82), (size * 0.035, size * 0.24, size * 0.2), bone), size * 0.03)
    return carve_piece(s, size * 0.10, 340, bone, TOOTH, detail=1, shade=0.92)


def build_strap(shape: Sculpt, find_depth, half_width, target) -> Piece:
    """Накладка по поверхні тіла: find_depth каже, як далеко точка від середини смуги і куди її підсунути, щоб край був рівний."""
    spots, faces = shape.mesh(0.008)
    spots, faces = thin_out(spots, faces, target, [])
    off, toward = find_depth(spots)
    reach = np.abs(off)[faces]
    picked = faces[(reach < half_width).any(1) & (reach < 5).all(1)]
    used, renumbered = np.unique(picked, return_inverse=True)
    normals = shape.normals(spots[used])
    edged = spots[used] - toward * (off[used] - np.clip(off[used], -half_width, half_width))[:, None]
    return Piece(edged + normals * 0.007, renumbered.reshape(-1, 3), normals, UNDERLYING, LEATHER, np.full(len(used), 0.9), detail=1)


def build_sash():
    """Перевʼязь від лівого плеча до правого стегна."""
    trunk = Sculpt()
    sculpt_trunk(trunk)
    across = np.array([0.775, -0.632, 0])

    def measure_across(points):
        is_on_trunk = (points[:, 1] > 0.885) & (points[:, 1] < 1.370) & (np.abs(points[:, 0]) < 0.270)
        return np.where(is_on_trunk, (points - [0, 1.130, 0]) @ across, 9.0), across

    return build_strap(trunk, measure_across, 0.032, 11000)


def build_wraps():
    """Обмотки на гомілці: три смуги."""
    leg = Sculpt(is_mirrored=False)
    sculpt_leg(leg)
    bands = []
    for middle in (0.165, 0.235, 0.305):
        bands.append(build_strap(leg, lambda points, middle=middle: (points[:, 1] - middle, np.array([0, 1.0, 0])), 0.024, 3200))
    return [*bands, *(mirror(band) for band in bands)]


def build_pieces():
    way = turn(JAW_OPEN)
    in_jaw = lambda *point: in_head(JAW_AT) + way @ np.array(point, float)
    paired = [
        round_eye(in_head(EYE_AT), EYE_SIZE, "head"),
        bend_cone(in_jaw(0.0440, -0.030, 0.112), in_jaw(0.0560, 0.034, 0.128), 0.0115, "jaw", TOOTH, bow=(0.008, 0, 0.006), sides=8, rings=5),
    ]
    paired += [bend_cone(in_jaw(x, -0.032, z), in_jaw(x, -0.010, z + 0.002), 0.0070, "jaw", TOOTH, sides=6, rings=2, flat=0.8) for x, z in ((0.0070, 0.130), (0.0200, 0.127), (0.0320, 0.120))]
    paired += [bend_cone(in_head((x, -0.056, z)), in_head((x, -0.078, z)), 0.0065, "head", TOOTH, sides=6, rings=2, flat=0.8) for x, z in ((0.0080, 0.128), (0.0220, 0.124), (0.0360, 0.114), (0.0450, 0.098))]
    for side, ahead, wide, long in TOES:
        root = FOOT_AT + FOOT_WAY @ np.array([side, 0.036, ahead + long * 0.55])
        paired.append(bend_cone(root, root + FOOT_WAY @ np.array([0, -0.016, long * 0.75]), wide * 0.62, "toes.L", HORN, bow=(0, 0.005, 0), sides=7, rings=3))
    own = []
    for at, ahead in enumerate((0.053, 0.018, -0.018, -0.051)):
        root = GRIP + [-0.022, -0.050, ahead]
        own.append(mirror(bend_cone(root, root + [-0.026, 0.018, 0], 0.0110 - at * 0.0006, "hand.L", HORN, bow=(-0.004, -0.004, 0), sides=6, rings=3)))
    tips = [GRIP + find_finger(at)[-1][:3] for at in range(len(OPEN_FINGERS))] + [np.array(THUMB[-1][:3])]
    for root in tips:
        own.append(bend_cone(root + [0.006, -0.002, 0], root + [-0.014, -0.044, 0], 0.0115, "hand.L", HORN, bow=(0.005, 0, 0), sides=6, rings=3))
    paired.append(build_bracer())
    for x, y, z, tip in ((0.028, 1.288, 0.181, (0.027, 1.226, 0.228)), (0.078, 1.307, 0.174, (0.074, 1.256, 0.225)), (0.122, 1.332, 0.142, (0.115, 1.290, 0.200))):
        paired.append(bend_cone((x, y, z), tip, 0.0115, "chest", TOOTH, bow=(0, 0, 0.006), sides=7, rings=4))
    palate = Sculpt().add(Loft([(0, -0.052, 0.020, 0.044, 0.006, 0.006, "head"), (0, -0.054, 0.110, 0.042, 0.008, 0.006, "head")], origin=HEAD_AT))
    tongue = Sculpt().add(Loft([(0, -0.032, 0.010, 0.032, 0.010, 0.010, "jaw"), (0, -0.026, 0.070, 0.031, 0.010, 0.010, "jaw"), (0, -0.030, 0.110, 0.022, 0.007, 0.007, "jaw")], frame=way, origin=in_head(JAW_AT)))
    return [*paired, *(mirror(piece) for piece in paired), *own, carve_piece(palate, 0.006, 200, "head", GUM), carve_piece(tongue, 0.005, 240, "jaw", GUM), build_cord(), *build_club(), *(build_skull(at, size, "hips") for at, size in (((-0.165, 0.790, 0.215), 0.052), ((-0.070, 0.775, 0.245), 0.040), ((0.215, 0.800, 0.160), 0.044))), build_sash(), *build_wraps()]


SCALE, HAS_CARDS, SMOOTH_ROUNDS, KEEPS_KIN = 1.78, True, 18, True
FOCUSES = [((0, 1.50, 0.26), 0.20, 2.5), ((0.50, 0.55, 0.10), 0.14, 1.5), ((-0.50, 0.58, 0.09), 0.11, 1.5)]
VIEWS = [(90, 0, (0, .82, .0), 2.0), (40, 8, (0, .82, 0), 2.0), (0, 2, (0, .82, 0), 2.0), (160, 15, (0, .82, 0), 2.0)]
HEAD_VIEWS = [(90, 0, (0, 1.48, .2), .5), (35, 6, (0, 1.48, .2), .5), (0, 0, (0, 1.48, .2), .5), (60, 5, (.5, .62, .08), .5)]
FACTS = {
    "family": "biped", "jawOpen": JAW_OPEN - REST_GAPE, "legs": [{"joints": [f"{name}.{side}" for name in ("thigh", "shin", "foot", "toes")]} for side in "LR"], "arms": [[f"{name}.{side}" for name in ("upperarm", "forearm", "hand")] for side in "LR"],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck", "head"], "tail": [], "ears": ["ear.L", "ear.R"],
}
