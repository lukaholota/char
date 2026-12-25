"""Молодий дракон. Чотири лапи, перетинчасті крила, рогата голова на вигнутій шиї. Одиниця — метр."""
import numpy as np

from fur import Coat
from pieces import GUM, HORN, MEMBRANE, SCALE as SCALY, TOOTH, bend_cone, carve_piece, mirror, round_eye
from plumage import Wing, point_out
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander
from web import reach_along, span_arm, span_fingers

HEAD_AT, HEAD_TILT, JAW_AT, JAW_OPEN = np.array([0, 1.225, 0.850]), 16, np.array([0, -0.026, -0.010]), 20
EYE_AT, EYE_SIZE, EYE_WAY, EYE_SLIT = np.array([0.0610, 0.0260, 0.0700]), 0.0175, (0.84, 0.16, 0.52), True
HORN_AT = np.array([0.043, 0.038, -0.036])
FORE_AT, HIND_AT = np.array([0.190, 0, 0.345]), np.array([0.185, 0, -0.535])
TOES = ((-30, 0.105), (-4, 0.128), (22, 0.122), (52, 0.092))
JOINTS = [np.array([0.125, 0.805, 0.160]), np.array([0.410, 0.865, 0.010]), np.array([0.745, 0.880, 0.215]), np.array([0.800, 0.880, 0.245])]
FLANK = (0.118, 0.745, -0.330)
# Палець: кут у розкритому крилі, кут у складеному, довжина, вигин угору.
FINGERS = [("finger1.L", 104, 13, 1.06, 0.060), ("finger2.L", 74, 10, 1.04, 0.055), ("finger3.L", 45, 7, 0.92, 0.045), ("finger4.L", 18, 4, 0.74, 0.030)]
# Корінь перетинки лежить уздовж боку й у складеному крилі, тож має власну кістку.
WING = Wing(JOINTS, rays=[("flap.L", 0, JOINTS[0], 0, 2), *[(name, 2, JOINTS[2], opened, folded) for name, opened, folded, _, _ in FINGERS]])
# Середина тіла від кінчика морди до кінчика хвоста: за нею лягають черевні щитки, гребінь і барва спини.
CORE = np.array([(1.155, 1.112), (1.225, 0.850), (1.160, 0.735), (1.040, 0.688), (0.900, 0.635), (0.770, 0.520), (0.660, 0.290), (0.625, 0.000), (0.645, -0.260), (0.675, -0.480), (0.670, -0.680), (0.595, -0.870), (0.480, -1.060), (0.360, -1.250), (0.270, -1.460), (0.230, -1.690), (0.265, -1.930)])
CORE_AT = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(CORE, axis=0), axis=1))])
TRAIL_AT = np.linspace(0, CORE_AT[-1], 140)
TRAIL = np.stack([np.interp(TRAIL_AT, CORE_AT, CORE[:, axis]) for axis in (0, 1)], 1)


def find_core(points):
    """Де вздовж тіла лежить точка (метри від морди) і яка там висота осі. На внутрішньому боці вигину шиї найближче місце стрибає, тож відповідь зважена за сусідами."""
    far = ((points[:, None, 1:] - TRAIL) ** 2).sum(2)
    share = np.exp((far.min(1, keepdims=True) - far) / 0.055 ** 2)
    share /= share.sum(1, keepdims=True)
    return share @ TRAIL_AT, share @ TRAIL[:, 0]


def in_head(point):
    return turn(HEAD_TILT) @ np.asarray(point, float) + HEAD_AT


def head_loft(stations, tilt=0, origin=(0, 0, 0), **looks):
    return Loft(stations, frame=turn(HEAD_TILT + tilt), origin=in_head(origin), **looks)


def head_lump(center, radii, frame=None):
    way = turn(HEAD_TILT)
    return Lump(in_head(center), radii, "head", way if frame is None else way @ frame)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.685, -0.640, 0.085, 0.085, 0.100, "hips"), (0, 0.675, -0.500, 0.142, 0.142, 0.150, "hips"), (0, 0.640, -0.270, 0.135, 0.158, 0.160, "loin"),
        (0, 0.620, -0.020, 0.172, 0.182, 0.200, "spine"), (0, 0.630, 0.180, 0.206, 0.206, 0.238, "chest"), (0, 0.655, 0.340, 0.186, 0.188, 0.225, "chest"), (0, 0.690, 0.460, 0.125, 0.130, 0.160, "chest"),
    ], caps=(0.7, 0.7), power=2.2))
    s.add(Lump((0, 0.445, 0.260), (0.085, 0.070, 0.180), "chest"), 0.08)
    s.add(Loft([
        (0, 0.690, 0.290, 0.148, 0.155, 0.200, "chest"), (0, 0.772, 0.500, 0.122, 0.122, 0.152, "neck1"), (0, 0.900, 0.630, 0.099, 0.098, 0.120, "neck2"), (0, 1.032, 0.690, 0.084, 0.082, 0.097, "neck3"), (0, 1.150, 0.738, 0.076, 0.072, 0.083, "neck4"), (0, 1.217, 0.805, 0.067, 0.058, 0.068, "head"),
    ], power=2.1), 0.07)
    s.add(Loft([
        (0, 0.690, -0.560, 0.115, 0.102, 0.120, "hips"), (0, 0.670, -0.690, 0.096, 0.088, 0.096, "tail1"), (0, 0.595, -0.870, 0.076, 0.071, 0.075, "tail2"), (0, 0.480, -1.060, 0.060, 0.057, 0.059, "tail3"), (0, 0.360, -1.250, 0.046, 0.045, 0.046, "tail4"),
        (0, 0.270, -1.460, 0.034, 0.034, 0.035, "tail5"), (0, 0.230, -1.690, 0.023, 0.023, 0.024, "tail6"), (0, 0.265, -1.930, 0.007, 0.008, 0.008, "tail6"),
    ]), 0.06)


def sculpt_foot(s: Sculpt, at, bone, size):
    s.add(Lump(at + [0, 0.050 * size, 0], (0.044 * size, 0.036 * size, 0.050 * size), bone), 0.03)
    for angle, long in TOES:
        frame, long = turn(0, angle), long * size
        s.add(Loft([(0, 0.050 * size, 0, 0.024 * size, 0.024 * size, 0.026 * size, bone), (0, 0.040 * size, long * 0.45, 0.0205 * size, 0.021 * size, 0.022 * size, bone), (0, 0.024 * size, long * 0.72, 0.0175 * size, 0.018 * size, 0.017 * size, bone), (0, 0.024 * size, long, 0.0170 * size, 0.018 * size, 0.017 * size, bone)], frame=frame, origin=at), 0.010)
        s.add(Lump(at + frame @ np.array([0, 0.036 * size, long * 0.55]), (0.0185 * size, 0.016 * size, 0.020 * size), bone, frame), 0.010)


def sculpt_foreleg(s: Sculpt):
    """Лікоть відведений назад і вбік: рептилія стоїть низько, а не на прямих стовпах."""
    s.add(Lump((0.155, 0.655, 0.285), (0.080, 0.155, 0.115), "scapula.L", turn(28, 0, 4)), 0.07)
    s.add(Loft([(0.172, 0.600, 0.380, 0.066, 0.072, 0.078, "scapula.L"), (0.196, 0.510, 0.300, 0.077, 0.086, 0.094, "upperarm.L"), (0.206, 0.425, 0.225, 0.061, 0.070, 0.068, "forearm.L")]), 0.06)
    s.add(Lump((0.200, 0.520, 0.232), (0.058, 0.100, 0.085), "upperarm.L", turn(-20)), 0.05)
    s.add(Loft([
        (0.206, 0.440, 0.218, 0.060, 0.068, 0.066, "forearm.L"), (0.204, 0.365, 0.235, 0.066, 0.072, 0.068, "forearm.L"), (0.198, 0.270, 0.275, 0.049, 0.051, 0.051, "forearm.L"), (0.195, 0.200, 0.310, 0.046, 0.047, 0.048, "pastern.L"),
        (0.192, 0.130, 0.325, 0.042, 0.042, 0.043, "pastern.L"), (0.190, 0.075, 0.340, 0.048, 0.043, 0.049, "forepaw.L"),
    ]), 0.03)
    s.add(Lump((0.209, 0.432, 0.168), (0.027, 0.036, 0.036), "forearm.L", turn(20)), 0.03)
    sculpt_foot(s, FORE_AT, "forepaw.L", 1.15)


def sculpt_hindleg(s: Sculpt):
    s.add(Loft([(0.110, 0.685, -0.480, 0.092, 0.125, 0.125, "hips"), (0.162, 0.560, -0.420, 0.106, 0.146, 0.150, "thigh.L"), (0.195, 0.430, -0.345, 0.081, 0.084, 0.098, "thigh.L")]), 0.05)
    s.add(Loft([
        (0.197, 0.440, -0.335, 0.069, 0.066, 0.080, "shank.L"), (0.195, 0.355, -0.425, 0.063, 0.066, 0.074, "shank.L"), (0.189, 0.255, -0.535, 0.047, 0.049, 0.053, "shank.L"), (0.186, 0.200, -0.575, 0.047, 0.048, 0.046, "hock.L"),
        (0.185, 0.130, -0.560, 0.044, 0.043, 0.045, "hock.L"), (0.185, 0.078, -0.548, 0.051, 0.044, 0.050, "hindpaw.L"),
    ]), 0.05)
    s.add(Lump((0.198, 0.455, -0.290), (0.046, 0.060, 0.046), "shank.L"), 0.05)
    s.add(Lump((0.195, 0.370, -0.455), (0.050, 0.110, 0.062), "shank.L", turn(-32)), 0.07)
    s.add(Lump((0.186, 0.218, -0.612), (0.024, 0.038, 0.028), "hock.L", turn(-16)), 0.02)
    sculpt_foot(s, HIND_AT, "hindpaw.L", 1.22)


def sculpt_head(s: Sculpt):
    s.add(head_loft([
        (0, 0.000, -0.090, 0.060, 0.050, 0.054, "head"), (0, 0.006, -0.030, 0.079, 0.056, 0.056, "head"), (0, 0.006, 0.040, 0.076, 0.052, 0.046, "head"), (0, 0.000, 0.105, 0.054, 0.042, 0.034, "head"),
        (0, -0.006, 0.175, 0.044, 0.032, 0.026, "head"), (0, -0.008, 0.235, 0.043, 0.032, 0.024, "head"), (0, -0.014, 0.275, 0.032, 0.024, 0.020, "head"),
    ], caps=(0.5, 0.6), power=2.6), 0.05)
    s.add(head_lump((0.060, -0.022, -0.030), (0.032, 0.044, 0.058), turn(0, 10)), 0.030)
    s.cut(head_lump(EYE_AT + [0.010, 0, 0.004], (0.0185, 0.0125, 0.0210), turn(0, 30, 4)), 0.008)
    # Кістяний надбрівʼя-дах і вилиця під оком дають хижий погляд.
    s.add(head_lump((0.0580, 0.0500, 0.0620), (0.0175, 0.0095, 0.0540), turn(13, -13, 15)), 0.008)
    s.add(head_lump(EYE_AT + [0.001, -0.0200, 0.000], (0.0150, 0.0065, 0.0280), turn(-4, 22, 12)), 0.009)
    s.add(head_loft([(0, 0.036, 0.095, 0.014, 0.012, 0.012, "head"), (0, 0.026, 0.170, 0.012, 0.011, 0.010, "head"), (0, 0.022, 0.235, 0.010, 0.010, 0.010, "head")]), 0.014)
    s.add(head_lump((0.0250, 0.0150, 0.2420), (0.0150, 0.0130, 0.0210), turn(14, 20)), 0.010)
    s.cut(head_lump((0.0330, 0.0165, 0.2540), (0.0060, 0.0048, 0.0085), turn(20, 30)), 0.003)
    s.cut(head_loft([(0, -0.040, 0.020, 0.052, 0.004, 0.012, "head"), (0, -0.040, 0.120, 0.042, 0.012, 0.016, "head"), (0, -0.042, 0.240, 0.030, 0.014, 0.016, "head")], power=3), 0.006)
    s.add(head_loft([
        (0, -0.016, -0.050, 0.058, 0.018, 0.034, "jaw"), (0, -0.020, 0.020, 0.060, 0.012, 0.030, "jaw"), (0, -0.018, 0.100, 0.045, 0.010, 0.021, "jaw"), (0, -0.016, 0.190, 0.036, 0.009, 0.018, "jaw"), (0, -0.013, 0.255, 0.027, 0.008, 0.016, "jaw"),
    ], JAW_OPEN, JAW_AT, power=2.5), 0.012)


def sculpt_arm(s: Sculpt):
    """Рука крила росте з-над лопатки; пальці — окремі шматки разом із перетинкою."""
    rows = [(0.045, 0.080, 0.052, 0.060, "chest"), (0.150, 0.062, 0.044, 0.046, "wing1.L"), (0.280, 0.047, 0.034, 0.034, "wing1.L"), (0.400, 0.040, 0.031, 0.030, "wing2.L"), (0.530, 0.036, 0.026, 0.026, "wing2.L"), (0.660, 0.027, 0.020, 0.020, "wing2.L"), (0.735, 0.030, 0.023, 0.022, "wing3.L"), (0.785, 0.018, 0.014, 0.014, "wing3.L")]
    ends = np.array(JOINTS)
    line = lambda x: [np.interp(x, ends[:, 0], ends[:, axis]) for axis in (1, 2)]
    s.add(Loft([(-line(x)[1], line(x)[0], x, wide, up, down, bone) for x, wide, up, down, bone in rows], frame=turn(0, 90)), 0.045)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_hindleg, sculpt_foreleg, sculpt_head, sculpt_arm):
        shape_part(s)
    return s


BONES = [
    ("hips", None, (0, 0.680, -0.480)), ("loin", "hips", (0, 0.680, -0.300)), ("spine", "loin", (0, 0.685, -0.080)), ("chest", "spine", (0, 0.695, 0.130)),
    ("neck1", "chest", (0, 0.725, 0.400)), ("neck2", "neck1", (0, 0.845, 0.590)), ("neck3", "neck2", (0, 0.975, 0.668)), ("neck4", "neck3", (0, 1.100, 0.715)), ("head", "neck4", (0, 1.200, 0.785)), ("jaw", "head", in_head(JAW_AT)),
    *((f"tail{at + 1}", f"tail{at}" if at else "hips", (0, *CORE[at + 10] + [0.0, 0.04])) for at in range(6)),
    ("scapula.L", "chest", (0.135, 0.765, 0.215)), ("upperarm.L", "scapula.L", (0.175, 0.590, 0.388)), ("forearm.L", "upperarm.L", (0.206, 0.425, 0.205)), ("pastern.L", "forearm.L", (0.195, 0.205, 0.308)), ("forepaw.L", "pastern.L", (0.190, 0.072, 0.342)),
    ("thigh.L", "hips", (0.115, 0.650, -0.470)), ("shank.L", "thigh.L", (0.198, 0.440, -0.300)), ("hock.L", "shank.L", (0.186, 0.210, -0.583)), ("hindpaw.L", "hock.L", (0.185, 0.072, -0.546)),
    *WING.bones(),
]


def dress(points, normals, shares, bones) -> Coat:
    """Темний хребет зі смугами на боки, світлі черевні щитки від горла до хвоста."""
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    far, level = find_core(points)
    side, height = np.abs(points[:, 0]), points[:, 1] - level
    speck, patch = wander(points, 26, 3), wander(points, 7, 5)
    limbs = np.clip(has("upperarm", "forearm", "pastern", "forepaw", "thigh", "shank", "hock", "hindpaw", "wing1", "wing2", "wing3") + has("scapula") * 0.6, 0, 1)
    local = (points - HEAD_AT) @ turn(HEAD_TILT)
    head = np.clip(has("head", "jaw"), 0, 1)
    down = fade(-normals[:, 1] - np.maximum(0, height) * 8 + (far > 0.25) * (far < 1.25) * fade(normals[:, 2], 0.0, 0.8) * 0.9, 0.42, 0.62)
    chin = has("jaw") * fade(-normals[:, 1], 0.25, 0.55)
    plate = np.clip((down * (1 - head) + chin) * (1 - limbs), 0, 1) * fade(-far, -3.3, -2.9)
    band = 0.5 + 0.5 * np.sin(far * 30 + patch * 2.2)
    back = fade(normals[:, 1] + patch * 0.25 + band * 0.35, 0.45, 1.15)
    socket = np.exp(-(((np.stack([side, local[:, 1], local[:, 2]], 1) - EYE_AT) / 0.028) ** 2).sum(1) ** 2) * head
    paws = has("forepaw", "hindpaw", "pastern", "hock")
    dark = np.clip(back * 0.70 * (1 - limbs * 0.5) + paws * 0.45 + socket * 0.75 + fade(far, 2.5, 3.3) * 0.5 + has("wing2", "wing3") * 0.3, 0, 1) * (1 - plate)
    pale = np.clip(plate * 0.85 + fade(-normals[:, 1], 0.2, 0.9) * limbs * 0.35 + head * fade(-local[:, 1], -0.004, 0.030) * 0.25, 0, 1)
    warm = np.clip(0.30 + patch * 0.35 + head * 0.15, 0, 1) * (1 - plate)
    dye = np.stack([pale, dark, warm, np.clip(0.52 + speck * 0.05 + patch * 0.03, 0, 1)], 1)
    still = np.tile([0.0, 0, -1], (len(points), 1))
    return Coat(dye, plate, still, 0 * far + 0.01, 0 * far + 0.01, 0 * far, np.zeros(len(points), int))


def find_station(points):
    return find_core(points)[0] / CORE_AT[-1]


def grow_horns():
    root = in_head(HORN_AT)
    way = lambda point: turn(HEAD_TILT) @ np.asarray(point, float)
    pieces = [bend_cone(root, root + way((0.050, 0.085, -0.275)), 0.0225, "head", HORN, bow=way((0.026, 0.030, 0)), sides=9, rings=8, detail=1)]
    for spot, tip, thick in (((0.080, 0.012, -0.055), (0.050, 0.018, -0.095), 0.0125), ((0.082, -0.022, -0.050), (0.040, -0.012, -0.080), 0.0110), ((0.074, -0.052, -0.040), (0.026, -0.034, -0.058), 0.0090), ((0.058, 0.058, 0.020), (0.012, 0.024, -0.034), 0.0080)):
        sunk = np.asarray(spot) - np.asarray(tip) / np.linalg.norm(tip) * thick * 1.4
        pieces.append(bend_cone(in_head(sunk), in_head(spot) + way(tip), thick, "head", HORN, bow=way((0.006, 0.005, 0)), sides=6, rings=4))
    chin = in_head(JAW_AT) + turn(HEAD_TILT + JAW_OPEN) @ np.array([0.014, -0.028, 0.215])
    pieces.append(bend_cone(chin, chin + turn(HEAD_TILT + JAW_OPEN) @ np.array([0.004, -0.032, -0.022]), 0.0075, "jaw", HORN, sides=5, rings=3))
    return pieces


def grow_crest():
    """Гребінь від потилиці до кінця хвоста; над лопатками нижчий, щоб не чіпляв крил."""
    names = [(0.42, "neck4"), (0.57, "neck3"), (0.71, "neck2"), (0.86, "neck1"), (1.16, "chest"), (1.42, "spine"), (1.66, "loin"), (1.88, "hips"), *((1.88 + 0.225 * (at + 1), f"tail{at + 1}") for at in range(6))]
    rows = []
    radius = lambda far: np.interp(far, [0.30, 0.55, 0.80, 1.00, 1.25, 1.55, 1.85, 2.05, 2.40, 2.80, 3.20, 3.45], [0.066, 0.078, 0.098, 0.135, 0.185, 0.170, 0.148, 0.092, 0.066, 0.046, 0.028, 0.010])
    for far in np.arange(0.40, 3.30, 0.092):
        spot = np.array([np.interp(far, CORE_AT, CORE[:, axis]) for axis in (0, 1)])
        ahead = np.array([np.interp(far - 0.05, CORE_AT, CORE[:, axis]) - np.interp(far + 0.05, CORE_AT, CORE[:, axis]) for axis in (0, 1)])
        ahead /= np.linalg.norm(ahead)
        up = np.array([ahead[1], -ahead[0]])
        tall = np.interp(far, [0.40, 0.65, 1.00, 1.30, 1.90, 2.60, 3.30], [0.050, 0.062, 0.040, 0.028, 0.046, 0.036, 0.016])
        root = spot + up * (radius(far) - 0.012)
        tip = root + up * tall - ahead * tall * 1.05
        bone = next(name for limit, name in [*names[1:], (9, names[-1][1])] if far < limit) if far >= names[1][0] else names[0][1]
        rows.append(bend_cone([0, *root], [0, *tip], tall * 0.42, bone, HORN, bow=(0, *(up * tall * 0.10)), sides=6, rings=3, flat=0.42))
    return rows


def grow_teeth():
    pieces, tilt = [], turn(HEAD_TILT + JAW_OPEN)
    for far, long in ((0.070, 0.013), (0.100, 0.015), (0.130, 0.020), (0.160, 0.015), (0.190, 0.014), (0.220, 0.026), (0.246, 0.016)):
        root = in_head((np.interp(far, [0.06, 0.15, 0.25], [0.054, 0.040, 0.027]), -0.026, far))
        pieces.append(bend_cone(root, root + turn(HEAD_TILT) @ np.array([0, -long - 0.004, -long * 0.25]), 0.0040 + long * 0.08, "head", TOOTH, sides=5, rings=3))
    for far, long in ((0.085, 0.011), (0.120, 0.013), (0.150, 0.012), (0.180, 0.014), (0.215, 0.022), (0.240, 0.012)):
        root = in_head(JAW_AT) + tilt @ np.array([np.interp(far, [0.06, 0.15, 0.25], [0.044, 0.033, 0.020]), -0.010, far])
        pieces.append(bend_cone(root, root + tilt @ np.array([0, long + 0.004, -long * 0.2]), 0.0038 + long * 0.07, "jaw", TOOTH, sides=5, rings=3))
    return pieces


def grow_claws():
    pieces = []
    for at, bone, size in ((FORE_AT, "forepaw.L", 1.15), (HIND_AT, "hindpaw.L", 1.22)):
        for angle, long in TOES:
            way = turn(0, angle)
            root = at + way @ np.array([0, 0.028, long + 0.004]) * size
            pieces.append(bend_cone(root, root + way @ np.array([0, -0.026, 0.052]) * size, 0.0125 * size, bone, HORN, bow=(0, 0.013, 0), sides=7, rings=4))
    wrist = JOINTS[3]
    pieces.append(bend_cone(wrist, wrist + [0.040, -0.030, 0.085], 0.0135, "wing3.L", HORN, bow=(0.012, 0.012, 0), sides=7, rings=5))
    return pieces


def stretch_wing():
    fingers = [(name, JOINTS[2], opened, long, arch) for name, opened, _, long, arch in FINGERS]
    skin = [span_fingers(first, second) for first, second in zip(fingers, fingers[1:])]
    skin.append(span_arm(JOINTS[:3], fingers[-1], FLANK, ("wing1.L", "wing2.L", "flap.L")))
    bones = []
    for name, root, opened, long, arch in fingers:
        tip = reach_along(root, opened, long * 1.03, arch, 1.0)
        bone = bend_cone(root, tip, 0.0165, name, MEMBRANE, bow=(0, arch, 0), sides=7, rings=9, detail=1)
        bone.dye = np.tile([0.0, 0.55, 0.35, 0.50], (len(bone.spots), 1))
        nail = bend_cone(tip - point_out(opened) * 0.012, tip + point_out(opened - 14) * 0.050, 0.0065, name, HORN, sides=5, rings=3)
        bones += [bone, nail]
    return skin + bones


def build_pieces():
    paired = [round_eye(in_head(EYE_AT), EYE_SIZE, "head"), *grow_horns(), *grow_teeth(), *grow_claws(), *stretch_wing()]
    tongue = Sculpt().add(head_loft([(0, -0.012, 0.010, 0.022, 0.007, 0.008, "jaw"), (0, -0.006, 0.110, 0.018, 0.005, 0.007, "jaw"), (0, -0.002, 0.200, 0.007, 0.003, 0.004, "jaw")], JAW_OPEN, JAW_AT))
    palate = Sculpt().add(head_loft([(0, -0.022, 0.010, 0.046, 0.008, 0.006, "head"), (0, -0.022, 0.110, 0.038, 0.008, 0.006, "head"), (0, -0.022, 0.225, 0.024, 0.006, 0.005, "head")]))
    return [*paired, *(mirror(piece) for piece in paired), *grow_crest(), carve_piece(tongue, 0.005, 200, "jaw", GUM), carve_piece(palate, 0.005, 200, "head", GUM)]


SCALE, HAS_CARDS, HIDE = 1.0, False, SCALY
LOOSE = ("hips", "loin", "spine", "chest", "scapula.L", "scapula.R", "thigh.L", "thigh.R")
SOCKETS = {"wings": {"at": [0, 0.805, 0.160], "girth": 0.125}}
FOCUSES = [((0, 1.21, 0.95), 0.24, 2.4), ((0.19, 0.03, 0.38), 0.14, 1.4), ((-0.19, 0.03, 0.38), 0.14, 1.4)]
VIEWS = [(90, 0, (0, .65, -.3), 3.0), (40, 8, (0, .70, 0), 2.8), (0, 2, (0, .70, .12), 2.8), (0, 85, (0, .70, -.2), 3.4)]
HEAD_VIEWS = [(90, 0, (0, 1.21, .91), .62), (35, 8, (0, 1.21, .93), .62), (0, 0, (0, 1.21, .93), .62), (60, 20, (.19, .1, .38), .62)]
FACTS = {
    "family": "quadruped", "jawOpen": JAW_OPEN,
    "legs": [
        {"joints": ["upperarm.L", "forearm.L", "pastern.L", "forepaw.L"], "girdle": "scapula.L"}, {"joints": ["upperarm.R", "forearm.R", "pastern.R", "forepaw.R"], "girdle": "scapula.R"},
        {"joints": ["thigh.L", "shank.L", "hock.L", "hindpaw.L"]}, {"joints": ["thigh.R", "shank.R", "hock.R", "hindpaw.R"]},
    ],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck1", "neck2", "neck3", "neck4", "head"], "tail": [f"tail{at + 1}" for at in range(6)], "ears": [], "wings": WING.facts(-66, 5),
}
