"""Дракон D&D: чотири лапи й окремі перетинчасті крила, глибокі груди, товста шия, важка рогата голова. Одиниця — метр."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, MEMBRANE, SCALE as SCALY, TOOTH, bend_cone, carve_piece, mirror, round_eye
from plumage import Wing, point_out
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander
from web import reach_along, span_arm, span_fingers, span_spines

HEAD_AT, HEAD_TILT, HEAD_SIZE, JAW_AT, JAW_OPEN = np.array([0, 1.175, 0.885]), 18, 1.92, np.array([0, -0.026, -0.010]), 15
HEAD_LONG = 1.16
HEAD_STRETCH = HEAD_SIZE * np.array([1, 1, HEAD_LONG])
EYE_AT, EYE_SIZE, EYE_WAY, EYE_SLIT = np.array([0.0640, 0.0250, 0.0700]), 0.0175, (0.86, 0.06, 0.50), True
HORN_AT = np.array([0.048, 0.046, -0.028])
# Фрил на щоці: корінь і кінчик кожного шипа в мірках голови, зверху вниз.
FRILL = (((0.074, 0.036, -0.030), (0.150, 0.100, -0.170)), ((0.082, 0.010, -0.036), (0.200, 0.044, -0.180)), ((0.084, -0.020, -0.034), (0.206, -0.030, -0.168)), ((0.080, -0.048, -0.022), (0.172, -0.098, -0.130)), ((0.066, -0.062, 0.000), (0.112, -0.140, -0.072)))
# Вісь і нижній радіус горла: по них лягають щитки.
THROAT = ((0.690, 0.290, 0.250), (0.780, 0.490, 0.212), (0.905, 0.585, 0.172), (1.030, 0.638, 0.148), (1.135, 0.718, 0.134), (1.178, 0.845, 0.122))
SPAN = 1.3
# Крила з рваним краєм самі з'їдають далекий бюджет, і тулуба не лишається.
PLANS = {2: {"top": 7000}}
FORE_AT, HIND_AT, FORE_SIZE, HIND_SIZE = np.array([0.245, 0, 0.345]), np.array([0.225, 0, -0.535]), 1.5, 1.6
TOES = ((-30, 0.105), (-4, 0.128), (22, 0.122), (52, 0.092))
JOINTS = [np.array([0.150, 0.855, 0.140]) + SPAN * np.array(way) for way in ((0, 0, 0), (0.430, 0.075, -0.220), (1.010, 0.105, 0.160), (1.090, 0.105, 0.205))]
FLANK = (0.175, 0.735, -0.470)
# Палець: кут у розкритому крилі, кут у складеному, довжина, вигин угору.
FINGERS = [("finger1.L", 104, 32, 1.56, 0.090), ("finger2.L", 74, 22, 1.52, 0.080), ("finger3.L", 45, 13, 1.34, 0.065), ("finger4.L", 18, 5, 1.06, 0.045)]
# Корінь перетинки лежить уздовж боку й у складеному крилі, тож має власну кістку. Складене крило стоїть над спиною вітрилом.
FINGERS = [(name, opened, folded, long * SPAN, arch * SPAN) for name, opened, folded, long, arch in FINGERS]
WING = Wing(JOINTS, folded=(62, 158, 22), rays=[("flap.L", 0, JOINTS[0], 0, 2), *[(name, 2, JOINTS[2], opened, folded) for name, opened, folded, _, _ in FINGERS]])
# Середина тіла від кінчика морди до кінчика хвоста: за нею лягають черевні щитки, гребінь і барва спини.
CORE = np.array([(1.085, 1.300), (1.175, 0.885), (1.140, 0.735), (1.035, 0.640), (0.910, 0.585), (0.785, 0.490), (0.670, 0.290), (0.645, 0.000), (0.655, -0.260), (0.685, -0.480), (0.675, -0.700), (0.590, -0.890), (0.470, -1.090), (0.340, -1.300), (0.245, -1.530), (0.235, -1.780), (0.400, -2.010)])
CORE_AT = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(CORE, axis=0), axis=1))])
TRAIL_AT = np.linspace(0, CORE_AT[-1], 160)
TRAIL = np.stack([np.interp(TRAIL_AT, CORE_AT, CORE[:, axis]) for axis in (0, 1)], 1)


def find_core(points):
    """Де вздовж тіла лежить точка (метри від морди) і яка там висота осі. На внутрішньому боці вигину шиї найближче місце стрибає, тож відповідь зважена за сусідами."""
    far = ((points[:, None, 1:] - TRAIL) ** 2).sum(2)
    share = np.exp((far.min(1, keepdims=True) - far) / 0.055 ** 2)
    share /= share.sum(1, keepdims=True)
    return share @ TRAIL_AT, share @ TRAIL[:, 0]


def in_head(point):
    return turn(HEAD_TILT) @ (np.asarray(point, float) * HEAD_STRETCH) + HEAD_AT


def along_head(way, tilt=0):
    """Зсув у мірках голови, повернутий разом із нею."""
    return turn(HEAD_TILT + tilt) @ (np.asarray(way, float) * HEAD_STRETCH)


def head_loft(stations, tilt=0, origin=(0, 0, 0), **looks):
    sized = [(*(value * (HEAD_STRETCH[2] if at == 2 else HEAD_SIZE) for at, value in enumerate(row[:6])), row[6]) for row in stations]
    return Loft(sized, frame=turn(HEAD_TILT + tilt), origin=in_head(origin), **looks)


def head_lump(center, radii, frame=None):
    way = turn(HEAD_TILT)
    return Lump(in_head(center), np.asarray(radii) * HEAD_SIZE, "head", way if frame is None else way @ frame)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.685, -0.660, 0.100, 0.100, 0.110, "hips"), (0, 0.680, -0.500, 0.172, 0.165, 0.172, "hips"), (0, 0.650, -0.270, 0.146, 0.162, 0.165, "loin"),
        (0, 0.642, -0.020, 0.192, 0.198, 0.228, "spine"), (0, 0.655, 0.180, 0.256, 0.236, 0.300, "chest"), (0, 0.680, 0.340, 0.236, 0.216, 0.282, "chest"), (0, 0.715, 0.480, 0.155, 0.150, 0.185, "chest"),
    ], caps=(0.7, 0.7), power=2.2))
    s.add(Lump((0, 0.505, 0.330), (0.135, 0.130, 0.185), "chest"), 0.09)
    s.add(Loft([
        (0, 0.690, 0.290, 0.195, 0.190, 0.250, "chest"), (0, 0.780, 0.490, 0.190, 0.180, 0.212, "neck1"), (0, 0.905, 0.585, 0.156, 0.152, 0.172, "neck2"), (0, 1.030, 0.638, 0.134, 0.130, 0.148, "neck3"), (0, 1.135, 0.718, 0.124, 0.116, 0.134, "neck4"), (0, 1.178, 0.845, 0.116, 0.096, 0.122, "head"),
    ], power=2.1), 0.07)
    s.add(Loft([
        (0, 0.690, -0.560, 0.150, 0.135, 0.155, "hips"), (0, 0.668, -0.700, 0.126, 0.115, 0.126, "tail1"), (0, 0.585, -0.890, 0.100, 0.095, 0.098, "tail2"), (0, 0.468, -1.090, 0.080, 0.077, 0.078, "tail3"), (0, 0.340, -1.300, 0.062, 0.061, 0.062, "tail4"),
        (0, 0.245, -1.530, 0.045, 0.045, 0.045, "tail5"), (0, 0.235, -1.780, 0.030, 0.030, 0.031, "tail6"), (0, 0.400, -2.010, 0.010, 0.011, 0.011, "tail6"),
    ]), 0.06)


def sculpt_throat(s: Sculpt):
    """Щитки об'ємом від грудей до підборіддя."""
    rows = np.array(THROAT)
    at = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows[:, :2], axis=0), axis=1))])
    names = ("chest", "neck1", "neck2", "neck3", "neck4", "head")
    for far in np.arange(0.02, at[-1] - 0.04, 0.062):
        height, ahead, radius = (np.interp(far, at, rows[:, axis]) for axis in range(3))
        slope = np.array([0, *(np.interp(far + 0.04, at, rows[:, axis]) - np.interp(far - 0.04, at, rows[:, axis]) for axis in (0, 1))])
        slope /= np.linalg.norm(slope)
        out = np.array([0, -slope[2], slope[1]])
        s.add(Lump(np.array([0, height, ahead]) + out * (radius - 0.008), (radius * 0.50, 0.019, 0.017), names[np.searchsorted(at, far)], np.stack([np.array([1.0, 0, 0]), slope, out], 1)), 0.004)


def sculpt_scutes(s: Sculpt, path, x, upper, lower, turns_at):
    """Поперечні щитки спереду гомілки; `path` — (висота, передня поверхня, півширина) зверху вниз."""
    height, front, half = np.array(path).T[:, ::-1]
    for level in np.arange(height[0] + 0.02, height[-1], 0.040):
        wide = np.interp(level, height, half)
        s.add(Lump((x, level, np.interp(level, height, front) - 0.012), (wide * 0.62, 0.013, 0.018), upper if level > turns_at else lower), 0.003)


def sculpt_foot(s: Sculpt, at, bone, size):
    s.add(Lump(at + [0, 0.050 * size, 0], (0.044 * size, 0.036 * size, 0.050 * size), bone), 0.03)
    for angle, long in TOES:
        frame, long = turn(0, angle), long * size
        s.add(Loft([(0, 0.050 * size, 0, 0.024 * size, 0.024 * size, 0.026 * size, bone), (0, 0.040 * size, long * 0.45, 0.0205 * size, 0.021 * size, 0.022 * size, bone), (0, 0.024 * size, long * 0.72, 0.0175 * size, 0.018 * size, 0.017 * size, bone), (0, 0.024 * size, long, 0.0170 * size, 0.018 * size, 0.017 * size, bone)], frame=frame, origin=at), 0.010)
        s.add(Lump(at + frame @ np.array([0, 0.036 * size, long * 0.55]), (0.0185 * size, 0.016 * size, 0.020 * size), bone, frame), 0.010)


def sculpt_foreleg(s: Sculpt):
    """Лікоть відведений назад і вбік: рептилія стоїть низько, а не на прямих стовпах."""
    s.add(Lump((0.200, 0.668, 0.285), (0.112, 0.188, 0.142), "scapula.L", turn(28, 0, 4)), 0.07)
    s.add(Loft([(0.215, 0.605, 0.380, 0.096, 0.104, 0.114, "scapula.L"), (0.248, 0.510, 0.300, 0.106, 0.116, 0.128, "upperarm.L"), (0.260, 0.425, 0.225, 0.082, 0.094, 0.092, "forearm.L")]), 0.06)
    s.add(Lump((0.256, 0.520, 0.232), (0.080, 0.128, 0.112), "upperarm.L", turn(-20)), 0.05)
    s.add(Loft([
        (0.260, 0.440, 0.218, 0.080, 0.092, 0.088, "forearm.L"), (0.259, 0.365, 0.235, 0.089, 0.097, 0.091, "forearm.L"), (0.253, 0.270, 0.275, 0.076, 0.080, 0.080, "forearm.L"), (0.250, 0.200, 0.310, 0.069, 0.071, 0.073, "pastern.L"),
        (0.247, 0.130, 0.325, 0.064, 0.065, 0.068, "pastern.L"), (0.245, 0.075, 0.340, 0.065, 0.057, 0.065, "forepaw.L"),
    ]), 0.03)
    s.add(Lump((0.263, 0.432, 0.165), (0.034, 0.046, 0.048), "forearm.L", turn(20)), 0.03)
    sculpt_scutes(s, ((0.375, 0.235 + 0.091, 0.089), (0.270, 0.275 + 0.078, 0.076), (0.185, 0.310 + 0.072, 0.069), (0.085, 0.338 + 0.064, 0.064)), 0.256, "forearm.L", "pastern.L", 0.20)
    sculpt_foot(s, FORE_AT, "forepaw.L", FORE_SIZE)


def sculpt_hindleg(s: Sculpt):
    s.add(Loft([(0.135, 0.685, -0.480, 0.120, 0.165, 0.165, "hips"), (0.200, 0.560, -0.420, 0.138, 0.188, 0.195, "thigh.L"), (0.235, 0.430, -0.345, 0.104, 0.108, 0.126, "thigh.L")]), 0.05)
    s.add(Loft([
        (0.237, 0.440, -0.335, 0.090, 0.086, 0.104, "shank.L"), (0.235, 0.355, -0.425, 0.080, 0.084, 0.095, "shank.L"), (0.229, 0.255, -0.535, 0.072, 0.076, 0.084, "shank.L"), (0.226, 0.200, -0.575, 0.071, 0.073, 0.072, "hock.L"),
        (0.225, 0.130, -0.560, 0.066, 0.066, 0.068, "hock.L"), (0.225, 0.078, -0.548, 0.066, 0.057, 0.065, "hindpaw.L"),
    ]), 0.05)
    s.add(Lump((0.238, 0.458, -0.290), (0.060, 0.078, 0.060), "shank.L"), 0.05)
    s.add(Lump((0.235, 0.370, -0.455), (0.064, 0.130, 0.080), "shank.L", turn(-32)), 0.07)
    s.add(Lump((0.226, 0.218, -0.616), (0.030, 0.048, 0.035), "hock.L", turn(-16)), 0.02)
    sculpt_scutes(s, ((0.400, -0.385 + 0.096, 0.088), (0.300, -0.480 + 0.086, 0.078), (0.200, -0.575 + 0.072, 0.071), (0.090, -0.550 + 0.064, 0.064)), 0.230, "shank.L", "hock.L", 0.20)
    sculpt_foot(s, HIND_AT, "hindpaw.L", HIND_SIZE)


def sculpt_head(s: Sculpt):
    s.add(head_loft([
        (0, 0.000, -0.090, 0.066, 0.056, 0.060, "head"), (0, 0.008, -0.030, 0.088, 0.062, 0.062, "head"), (0, 0.009, 0.040, 0.083, 0.055, 0.049, "head"), (0, 0.004, 0.105, 0.064, 0.052, 0.043, "head"),
        (0, 0.000, 0.175, 0.056, 0.047, 0.033, "head"), (0, -0.002, 0.232, 0.056, 0.047, 0.031, "head"), (0, -0.022, 0.280, 0.032, 0.030, 0.026, "head"),
    ], caps=(0.5, 0.6), power=2.8), 0.05)
    s.add(head_lump((0.064, -0.022, -0.030), (0.038, 0.050, 0.064), turn(0, 10)), 0.030)
    s.cut(head_lump(EYE_AT + [0.010, 0, 0.004], (0.0190, 0.0120, 0.0220), turn(0, 30, 4)), 0.010)
    # Важке надбрівʼя нависає над оком: без нього погляд круглий і наївний.
    s.add(head_lump((0.0600, 0.0465, 0.0620), (0.0240, 0.0150, 0.0660), turn(14, -14, 20)), 0.010)
    s.add(head_lump(EYE_AT + [0.002, -0.0210, 0.000], (0.0170, 0.0080, 0.0340), turn(-4, 22, 12)), 0.011)
    s.add(head_loft([(0, 0.042, 0.095, 0.016, 0.015, 0.014, "head"), (0, 0.034, 0.170, 0.014, 0.014, 0.012, "head"), (0, 0.030, 0.235, 0.012, 0.012, 0.012, "head")]), 0.018)
    s.add(head_lump((0.0280, 0.0200, 0.2450), (0.0180, 0.0160, 0.0240), turn(14, 20)), 0.012)
    s.cut(head_lump((0.0370, 0.0220, 0.2580), (0.0068, 0.0054, 0.0100), turn(20, 30)), 0.004)
    s.cut(head_loft([(0, -0.042, 0.020, 0.058, 0.004, 0.012, "head"), (0, -0.042, 0.120, 0.046, 0.012, 0.016, "head"), (0, -0.044, 0.240, 0.034, 0.014, 0.016, "head")], power=3), 0.008)
    s.add(head_loft([
        (0, -0.018, -0.050, 0.074, 0.022, 0.060, "jaw"), (0, -0.024, 0.020, 0.076, 0.015, 0.058, "jaw"), (0, -0.022, 0.100, 0.057, 0.012, 0.044, "jaw"), (0, -0.018, 0.190, 0.048, 0.011, 0.036, "jaw"), (0, -0.014, 0.258, 0.036, 0.010, 0.030, "jaw"),
    ], JAW_OPEN, JAW_AT, power=2.6), 0.016)


def sculpt_arm(s: Sculpt):
    """Рука крила росте з-над лопатки; пальці — окремі шматки разом із перетинкою."""
    rows = [(0.050, 0.120, 0.080, 0.092, "chest"), (0.180, 0.100, 0.070, 0.072, "wing1.L"), (0.370, 0.072, 0.052, 0.052, "wing1.L"), (0.580, 0.064, 0.048, 0.046, "wing2.L"), (0.820, 0.052, 0.038, 0.038, "wing2.L"), (1.040, 0.042, 0.031, 0.031, "wing2.L"), (1.160, 0.047, 0.036, 0.034, "wing3.L"), (1.225, 0.027, 0.021, 0.021, "wing3.L")]
    rows = [(0.150 + (x - 0.150) * SPAN if x > 0.150 else x, wide * 1.12, up * 1.15, down * 1.15, bone) for x, wide, up, down, bone in rows]
    ends = np.array(JOINTS)
    line = lambda x: [np.interp(x, ends[:, 0], ends[:, axis]) for axis in (1, 2)]
    s.add(Loft([(-line(x)[1], line(x)[0], x, wide, up, down, bone) for x, wide, up, down, bone in rows], frame=turn(0, 90)), 0.045)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_throat, sculpt_hindleg, sculpt_foreleg, sculpt_head, sculpt_arm):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.680, -0.480)), ("loin", "hips", (0, 0.680, -0.300)), ("spine", "loin", (0, 0.685, -0.080)), ("chest", "spine", (0, 0.695, 0.130)),
    ("neck1", "chest", (0, 0.745, 0.400)), ("neck2", "neck1", (0, 0.860, 0.550)), ("neck3", "neck2", (0, 0.975, 0.610)), ("neck4", "neck3", (0, 1.085, 0.675)), ("head", "neck4", (0, 1.165, 0.790)), ("jaw", "head", in_head(JAW_AT)),
    *((f"tail{at + 1}", f"tail{at}" if at else "hips", (0, *CORE[at + 10] + [0.0, 0.04])) for at in range(6)),
    ("scapula.L", "chest", (0.165, 0.770, 0.215)), ("upperarm.L", "scapula.L", (0.228, 0.590, 0.388)), ("forearm.L", "upperarm.L", (0.260, 0.425, 0.205)), ("pastern.L", "forearm.L", (0.250, 0.205, 0.308)), ("forepaw.L", "pastern.L", (0.245, 0.072, 0.342)),
    ("thigh.L", "hips", (0.150, 0.650, -0.470)), ("shank.L", "thigh.L", (0.238, 0.440, -0.300)), ("hock.L", "shank.L", (0.226, 0.210, -0.583)), ("hindpaw.L", "hock.L", (0.225, 0.072, -0.546)),
    *WING.bones(),
]


def dress(points, normals, shares, bones) -> Coat:
    """Темний хребет зі смугами на боки, світлі черевні щитки від горла до хвоста."""
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    far, level = find_core(points)
    side, height = np.abs(points[:, 0]), points[:, 1] - level
    speck, patch = wander(points, 26, 3), wander(points, 7, 5)
    limbs = np.clip(has("upperarm", "forearm", "pastern", "forepaw", "thigh", "shank", "hock", "hindpaw", "wing1", "wing2", "wing3") + has("scapula") * 0.6, 0, 1)
    local = (points - HEAD_AT) @ turn(HEAD_TILT) / HEAD_STRETCH
    head = np.clip(has("head", "jaw"), 0, 1)
    down = fade(-normals[:, 1] - np.maximum(0, height) * 8 + (far > 0.35) * (far < 1.30) * fade(normals[:, 2], 0.0, 0.8) * 0.75, 0.52, 0.72)
    chin = has("jaw") * fade(-normals[:, 1], 0.25, 0.55)
    plate = np.clip((down * (1 - head) + chin) * (1 - limbs), 0, 1) * fade(-far, -3.3, -2.9)
    band = 0.5 + 0.5 * np.sin(far * 30 + patch * 2.2)
    back = fade(normals[:, 1] + patch * 0.25 + band * 0.35, 0.45, 1.15)
    socket = np.exp(-(((np.stack([side, local[:, 1], local[:, 2]], 1) - EYE_AT) / 0.028) ** 2).sum(1) ** 2) * head
    paws = has("forepaw", "hindpaw", "pastern", "hock")
    dark = np.clip(back * 0.85 * (1 - limbs * 0.5) + paws * 0.45 + socket * 0.45 + fade(far, 2.5, 3.3) * 0.5 + has("wing2", "wing3") * 0.3, 0, 1) * (1 - plate) + plate * 0.24
    pale = np.clip(plate * 0.34 + fade(-normals[:, 1], 0.2, 0.9) * limbs * 0.35 + head * fade(-local[:, 1], -0.004, 0.030) * 0.25, 0, 1)
    warm = np.clip(0.30 + patch * 0.35 + head * 0.15, 0, 1) * (1 - plate)
    dye = np.stack([pale, dark, warm, np.clip(0.52 + speck * 0.05 + patch * 0.03, 0, 1)], 1)
    still = np.tile([0.0, 0, -1], (len(points), 1))
    return Coat(dye, plate, still, 0 * far + 0.01, 0 * far + 0.01, 0 * far, np.zeros(len(points), int))


def find_station(points):
    return find_core(points)[0] / CORE_AT[-1]


def grow_spike(root, way, thick, bone, matter=HORN, **looks):
    """Ріг чи шип у мірках голови; корінь утоплений, щоб не висів над шкірою."""
    sunk = np.asarray(root, float) - np.asarray(way) / np.linalg.norm(way) * thick * 1.4
    return bend_cone(in_head(sunk), in_head(root) + along_head(way), thick * HEAD_SIZE, bone, matter, **looks)


def stain_horn(piece):
    """Корінь рогу темний, кінчик світліший: колір бере з палітри, а не кістяний."""
    far = np.linalg.norm(piece.spots - piece.spots[0], axis=1)
    piece.matter = HORN
    piece.dye = np.stack([0 * far, 0 * far, 0 * far, 0.05 + 0.95 * (far / far.max()) ** 1.5], 1)
    return piece


def grow_horns():
    """Два ребристі роги, корона дрібних шипів, ряди по брові, щелепі й підборіддю."""
    horns = [
        grow_spike(HORN_AT, (0.090, 0.105, -0.350), 0.036, "head", TOOTH, bow=along_head((0.030, 0.055, 0)), sides=10, rings=26, ridges=0.20, detail=1),
        grow_spike((0.070, 0.020, -0.052), (0.100, 0.020, -0.245), 0.025, "head", TOOTH, bow=along_head((0.028, 0.020, 0)), sides=8, rings=20, ridges=0.20, detail=1),
    ]
    pieces = []
    for root, way, thick in (((0.060, 0.062, 0.020), (0.030, 0.048, -0.105), 0.0125), ((0.032, 0.064, -0.040), (0.012, 0.060, -0.135), 0.0120), ((0.016, 0.058, 0.030), (0.000, 0.040, -0.075), 0.0095)):
        pieces.append(grow_spike(root, way, thick, "head", bow=along_head((0.008, 0.008, 0)), sides=6, rings=4))
    for at, z in enumerate((-0.004, 0.024, 0.050, 0.076, 0.100)):
        pieces.append(grow_spike((0.072, 0.058 - at * 0.003, z), (0.018, 0.020 - at * 0.002, -0.040 + at * 0.004), 0.0075 - at * 0.0006, "head", TOOTH, sides=5, rings=3))
    for far, long, thick in ((0.020, 0.080, 0.0110), (0.062, 0.066, 0.0095), (0.108, 0.056, 0.0085), (0.160, 0.046, 0.0075), (0.212, 0.036, 0.0065), (0.245, 0.026, 0.0055)):
        root = in_head(JAW_AT) + along_head((np.interp(far, [0.02, 0.25], [0.052, 0.018]), -0.070 + far * 0.17, far), JAW_OPEN)
        pieces.append(bend_cone(root, root + along_head((0.010, -long * 0.62, -long * 0.75), JAW_OPEN), thick * HEAD_SIZE, "jaw", TOOTH, sides=5, rings=3))
    for root, way, thick in (((0.266, 0.448, 0.190), (0.024, 0.060, -0.112), 0.028), ((0.264, 0.378, 0.200), (0.020, 0.040, -0.088), 0.022)):
        pieces.append(bend_cone(np.array(root) + [0, 0, 0.035], np.array(root) + way, thick, "forearm.L", TOOTH, bow=(0, -0.012, 0), sides=6, rings=4))
    for z, long, thick in ((0.130, 0.040, 0.0085), (0.172, 0.032, 0.0070), (0.212, 0.026, 0.0060)):
        pieces.append(grow_spike((0.014, 0.050 - (z - 0.13) * 0.06, z), (0.012, long, -long * 0.9), thick, "head", TOOTH, sides=5, rings=3))
    pieces += horns
    for root, tip, thick in (((0.012, 0.300, -1.900), (0.150, 0.490, -2.080), 0.034), ((0.022, 0.240, -1.760), (0.120, 0.340, -1.930), 0.026)):
        pieces.append(bend_cone(root, tip, thick, "tail6", HORN, bow=(0.020, 0, 0), sides=6, rings=4, flat=0.42))
    return [stain_horn(piece) for piece in pieces]


def grow_nose_horn():
    horn = grow_spike((0, 0.044, 0.246), (0, 0.062, -0.040), 0.016, "head", TOOTH, bow=along_head((0, 0.008, 0.012)), sides=7, rings=5)
    return stain_horn(horn)


def grow_frill():
    spines = [(in_head(root), in_head(tip)) for root, tip in FRILL]
    ribs = [bend_cone(root, root + (tip - root) * 1.12, 0.0085 * HEAD_SIZE, "head", TOOTH, sides=5, rings=4) for root, tip in spines]
    for rib in ribs:
        stain_horn(rib)
    return ribs + [span_spines(first, second, ("head", "head"), (1, 0, 0)) for first, second in zip(spines, spines[1:])]


def grow_crest():
    """Гребінь від потилиці до кінця хвоста; над лопатками нижчий, щоб не чіпляв крил."""
    names = [(0.45, "neck4"), (0.64, "neck3"), (0.80, "neck2"), (0.98, "neck1"), (1.34, "chest"), (1.60, "spine"), (1.85, "loin"), (2.10, "hips"), *((2.10 + 0.235 * (at + 1), f"tail{at + 1}") for at in range(6))]
    rows, spines = [], []
    radius = lambda far: np.interp(far, [0.40, 0.55, 0.70, 0.85, 1.05, 1.30, 1.55, 1.80, 2.05, 2.30, 2.50, 2.70, 2.95, 3.20, 3.45, 3.70], [0.096, 0.122, 0.134, 0.160, 0.195, 0.232, 0.198, 0.162, 0.164, 0.128, 0.100, 0.080, 0.061, 0.045, 0.030, 0.012])
    for far in np.arange(0.44, 3.55, 0.112):
        spot = np.array([np.interp(far, CORE_AT, CORE[:, axis]) for axis in (0, 1)])
        ahead = np.array([np.interp(far - 0.05, CORE_AT, CORE[:, axis]) - np.interp(far + 0.05, CORE_AT, CORE[:, axis]) for axis in (0, 1)])
        ahead /= np.linalg.norm(ahead)
        up = np.array([ahead[1], -ahead[0]])
        tall = np.interp(far, [0.44, 0.75, 1.10, 1.40, 2.00, 2.60, 3.10, 3.55], [0.270, 0.340, 0.230, 0.070, 0.150, 0.130, 0.095, 0.052])
        root = spot + up * (radius(far) - 0.018)
        tip = root + up * tall - ahead * tall * 0.95
        bone = next(name for limit, name in [*names[1:], (9, names[-1][1])] if far < limit) if far >= names[1][0] else names[0][1]
        spine = bend_cone([0, *root], [0, *tip], 0.026 if far < 1.15 else tall * 0.40, bone, HORN, bow=(0, *(up * tall * 0.16)), sides=6, rings=4, flat=0.40)
        if far < 1.15:
            spine.dye = np.tile([1.0, 0.0, 0.0, 0.85], (len(spine.spots), 1))
        else:
            spine.dye = np.tile([0.65, 0.0, 0.0, 0.55], (len(spine.spots), 1))
        rows.append(spine)
        spines.append((far, np.array([0, *root]), np.array([0, *tip]), bone))
    sail = [span_spines((a_root, a_tip), (b_root, b_tip), (a_bone, b_bone), (1, 0, 0), rows=3, cols=4, sag=0.30, dye=(0.14, 0.0, 0.55, 0.52)) for (a_far, a_root, a_tip, a_bone), (_, b_root, b_tip, b_bone) in zip(spines, spines[1:]) if a_far < 1.15]
    return rows + sail


def grow_neck_spikes():
    """Два ряди кістяних шипів з боків шиї: гладка шия виглядає шлангом. Корінь шукаємо на шкірі виліпленого тіла."""
    body = sculpt_body()
    reaches = np.linspace(0.02, 0.45, 220)
    spikes = []
    for row, (lift, long) in enumerate(((0.55, 0.135), (0.05, 0.095))):
        for at, far in enumerate(np.arange(0.50 + row * 0.05, 1.12, 0.10)):
            spot = np.array([np.interp(far, CORE_AT, CORE[:, axis]) for axis in (0, 1)])
            ahead = np.array([np.interp(far - 0.05, CORE_AT, CORE[:, axis]) - np.interp(far + 0.05, CORE_AT, CORE[:, axis]) for axis in (0, 1)])
            ahead /= np.linalg.norm(ahead)
            up = np.array([ahead[1], -ahead[0]])
            out = np.array([np.sqrt(1 - lift ** 2), *(up * lift)])
            ray = np.array([0, *spot]) + out * reaches[:, None]
            root = ray[np.argmax(body.measure(ray) > 0)] - out * 0.014
            way = np.array([0.55, *(up * lift * 0.6 - ahead * 0.9)])
            bone = "neck4" if far < 0.62 else "neck3" if far < 0.80 else "neck2" if far < 0.98 else "neck1"
            spike = bend_cone(root, root + way / np.linalg.norm(way) * long * (1 - 0.15 * (at % 2)), long * 0.25, bone, TOOTH, bow=(0, *(up * long * 0.12)), sides=5, rings=3)
            spikes.append(stain_horn(spike))
    return spikes


def grow_lids():
    """Повіки лишають від ока вузький мигдаль: відкрита куля читається як мультяшна."""
    lids = []
    for root, tip, bow, thick in (((0.0040, 0.0085, -0.0130), (0.0030, -0.0015, 0.0140), (0.0075, 0.0050, 0.0), 0.0054),
                                  ((0.0040, 0.0005, -0.0120), (0.0030, -0.0040, 0.0125), (0.0070, -0.0045, 0.0), 0.0031)):
        lid = bend_cone(in_head(EYE_AT + root), in_head(EYE_AT + tip), thick * HEAD_SIZE, "head", SCALY, bow=along_head(bow), sides=7, rings=8)
        lid.dye = np.tile([0.0, 0.55, 0.25, 0.5], (len(lid.spots), 1))
        lids.append(lid)
    return lids


def grow_teeth():
    pieces = []
    for far, long in ((0.075, 0.012), (0.115, 0.030), (0.150, 0.012), (0.188, 0.018), (0.224, 0.056), (0.262, 0.060)):
        root = in_head((np.interp(far, [0.06, 0.15, 0.25], [0.058, 0.043, 0.030]), -0.027, far))
        pieces.append(bend_cone(root, root + along_head((0, -long - 0.004, -long * 0.30)), (0.0042 + long * 0.085) * HEAD_SIZE, "head", TOOTH, sides=5, rings=3))
    for far, long in ((0.095, 0.012), (0.138, 0.024), (0.170, 0.011), (0.206, 0.040), (0.246, 0.016)):
        root = in_head(JAW_AT) + along_head((np.interp(far, [0.06, 0.15, 0.25], [0.048, 0.036, 0.022]), -0.012, far), JAW_OPEN)
        pieces.append(bend_cone(root, root + along_head((0, long + 0.004, -long * 0.25), JAW_OPEN), (0.0040 + long * 0.075) * HEAD_SIZE, "jaw", TOOTH, sides=5, rings=3))
    return pieces


def grow_claws():
    pieces = []
    for at, bone, size in ((FORE_AT, "forepaw.L", FORE_SIZE), (HIND_AT, "hindpaw.L", HIND_SIZE)):
        for angle, long in TOES:
            way = turn(0, angle)
            root = at + way @ np.array([0, 0.030, long + 0.002]) * size
            pieces.append(bend_cone(root, root + way @ np.array([0, -0.028, 0.062]) * size, 0.0150 * size, bone, TOOTH, bow=(0, 0.018, 0), sides=7, rings=4))
    wrist = JOINTS[3]
    pieces.append(bend_cone(wrist, wrist + [0.085, 0.000, 0.230], 0.040, "wing3.L", TOOTH, bow=(0.020, 0.022, 0), sides=7, rings=5))
    return [stain_horn(claw) for claw in pieces]


def stretch_wing():
    fingers = [(name, JOINTS[2], opened, long, arch) for name, opened, _, long, arch in FINGERS]
    skin = [span_fingers(first, second, rows=8, cols=11) for first, second in zip(fingers, fingers[1:])]
    skin.append(span_arm(JOINTS[:3], fingers[-1], FLANK, ("wing1.L", "wing2.L", "flap.L"), rows=7, cols=11))
    bones = []
    for name, root, opened, long, arch in fingers:
        tip = reach_along(root, opened, long * 1.03, arch, 1.0)
        bone = bend_cone(root, tip, 0.028, name, MEMBRANE, bow=(0, arch, 0), sides=7, rings=10, detail=1)
        bone.dye = np.tile([0.0, 0.55, 0.35, 0.50], (len(bone.spots), 1))
        nail = bend_cone(tip - point_out(opened) * 0.130, tip + point_out(opened - 24) * 0.110, 0.019, name, TOOTH, sides=5, rings=3)
        bones += [bone, stain_horn(nail)]
    return skin + bones


def build_pieces():
    paired = [round_eye(in_head(EYE_AT), EYE_SIZE * np.array([1, 0.68, 1.15]), "head"), *grow_lids(), *grow_horns(), *grow_teeth(), *grow_claws(), *grow_frill(), *grow_neck_spikes(), *stretch_wing()]
    tongue = Sculpt().add(head_loft([(0, -0.012, 0.010, 0.022, 0.007, 0.008, "jaw"), (0, -0.006, 0.110, 0.018, 0.005, 0.007, "jaw"), (0, -0.002, 0.200, 0.007, 0.003, 0.004, "jaw")], JAW_OPEN, JAW_AT))
    palate = Sculpt().add(head_loft([(0, -0.022, 0.010, 0.046, 0.008, 0.006, "head"), (0, -0.022, 0.110, 0.038, 0.008, 0.006, "head"), (0, -0.022, 0.225, 0.024, 0.006, 0.005, "head")]))
    return [*paired, *(mirror(piece) for piece in paired), grow_nose_horn(), *grow_crest(), carve_piece(tongue, 0.005, 200, "jaw", GUM), carve_piece(palate, 0.005, 200, "head", GUM)]


SCALE, HAS_CARDS, HIDE = 1.0, False, SCALY
LOOSE = ("hips", "loin", "spine", "chest", "scapula.L", "scapula.R", "thigh.L", "thigh.R")
SOCKETS = {"wings": {"at": [0, 0.855, 0.140], "girth": 0.17}}
FOCUSES = [((0, 1.15, 1.08), 0.36, 2.4), ((0.245, 0.03, 0.42), 0.18, 1.4), ((-0.245, 0.03, 0.42), 0.18, 1.4)]
VIEWS = [(90, 0, (0, .70, -.3), 3.4), (40, 8, (0, .75, 0), 3.2), (0, 2, (0, .75, .12), 3.2), (0, 85, (0, .70, -.2), 3.8)]
HEAD_VIEWS = [(90, 0, (0, 1.22, 1.05), .82), (35, 8, (0, 1.22, 1.07), .82), (0, 0, (0, 1.22, 1.07), .82), (60, 20, (.25, .1, .42), .72)]
FACTS = {
    "family": "quadruped", "jawOpen": JAW_OPEN,
    "legs": [
        {"joints": ["upperarm.L", "forearm.L", "pastern.L", "forepaw.L"], "girdle": "scapula.L"}, {"joints": ["upperarm.R", "forearm.R", "pastern.R", "forepaw.R"], "girdle": "scapula.R"},
        {"joints": ["thigh.L", "shank.L", "hock.L", "hindpaw.L"]}, {"joints": ["thigh.R", "shank.R", "hock.R", "hindpaw.R"]},
    ],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck1", "neck2", "neck3", "neck4", "head"], "tail": [f"tail{at + 1}" for at in range(6)], "ears": [], "wings": [{**wing, "drape": 125} for wing in WING.facts(36, 6)],
}
