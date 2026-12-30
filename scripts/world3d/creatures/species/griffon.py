"""Грифон. Орлині голова, груди, передні лапи й крила; левові круп, задні лапи й хвіст. Одиниця — висота в холці."""
import numpy as np

from fur import Coat
from pieces import COAT, GUM, HORN, SHANK, bend_cone, carve_piece, mirror, round_eye
from plumage import Plume, Wing, mirror_plume, point_out, walk_arm
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import blend_table, fade, mix, wander

HEAD_SIZE = 1.36
HEAD_AT, HEAD_TILT, JAW_AT, JAW_OPEN = np.array([0, 1.268, 0.590]), 6, np.array([0, -0.030, 0.040]), 16
EYE_AT, EYE_SIZE, EYE_WAY = np.array([0.0640, 0.0200, 0.0620]), 0.0190, (0.80, 0.02, 0.60)
TALON_AT, PAW_AT = np.array([0.138, 0, 0.328]), (0.128, -0.555, "hindpaw.L", 1.22)
EAR_AT, EAR_WAY = np.array([0.050, 0.070, -0.030]), turn(HEAD_TILT - 52, 14, -14)
TOES = ((0, 0.150), (34, 0.128), (-34, 0.128), (180, 0.080))
# Складене крило стоїть сторч уздовж боку: лікоть біля хребта позаду, зап'ясток випинається біля грудей, кисть і махові йдуть до крижів.
WING = Wing([np.array([0.105, 0.935, 0.200]), np.array([0.565, 0.970, 0.070]), np.array([1.120, 0.985, 0.230]), np.array([1.440, 0.975, 0.160])], folded=(14, 160, 3), layers=(0.20, -0.09, -0.07))


def in_head(point):
    return turn(HEAD_TILT) @ np.asarray(point, float) * HEAD_SIZE + HEAD_AT


def head_loft(stations, tilt=0, origin=(0, 0, 0), **looks):
    """Обриси голови задано в її власному розмірі, щоб міняти його одним числом."""
    grown = [(*(np.array(row[:6]) * HEAD_SIZE), row[6]) for row in stations]
    return Loft(grown, frame=turn(HEAD_TILT + tilt), origin=in_head(origin), **looks)


def head_lump(center, radii, frame=None):
    way = turn(HEAD_TILT)
    return Lump(in_head(center), np.array(radii) * HEAD_SIZE, "head", way if frame is None else way @ frame)


def sculpt_trunk(s: Sculpt):
    s.add(Loft([
        (0, 0.860, -0.655, 0.075, 0.080, 0.105, "hips"), (0, 0.840, -0.52, 0.130, 0.150, 0.155, "hips"), (0, 0.815, -0.30, 0.122, 0.150, 0.160, "loin"),
        (0, 0.765, -0.05, 0.166, 0.190, 0.235, "spine"), (0, 0.765, 0.16, 0.200, 0.215, 0.300, "chest"), (0, 0.775, 0.33, 0.192, 0.205, 0.275, "chest"), (0, 0.775, 0.45, 0.135, 0.150, 0.175, "chest"),
    ], caps=(0.7, 0.7), power=2.15))
    s.add(Lump((0, 0.560, 0.24), (0.095, 0.090, 0.24), "chest"), 0.12)
    s.add(Lump((0, 0.925, 0.10), (0.095, 0.075, 0.27), "chest"), 0.10)
    # Шия — S: з холки вгору, під дзьобом западина, нижче неї груди випинаються кілем.
    s.add(Loft([
        (0, 0.830, 0.27, 0.168, 0.178, 0.205, "chest"), (0, 0.945, 0.390, 0.146, 0.158, 0.165, "neck1"), (0, 1.050, 0.446, 0.122, 0.134, 0.130, "neck2"), (0, 1.140, 0.476, 0.112, 0.122, 0.104, "neck2"), (0, 1.225, 0.525, 0.110, 0.112, 0.092, "head"),
    ], power=2.1), 0.09)
    s.add(Lump((0, 0.725, 0.440), (0.140, 0.180, 0.125), "chest", turn(-12)), 0.11)


def sculpt_foreleg(s: Sculpt):
    s.add(Lump((0.146, 0.825, 0.300), (0.082, 0.175, 0.118), "scapula.L", turn(30)), 0.09)
    s.add(Loft([(0.134, 0.700, 0.390, 0.062, 0.068, 0.072, "scapula.L"), (0.142, 0.635, 0.32, 0.070, 0.080, 0.090, "upperarm.L"), (0.142, 0.570, 0.240, 0.060, 0.072, 0.068, "forearm.L")]), 0.08)
    s.add(Lump((0.142, 0.670, 0.235), (0.062, 0.115, 0.090), "upperarm.L", turn(-18)), 0.07)
    s.add(Loft([
        (0.140, 0.605, 0.236, 0.058, 0.070, 0.064, "forearm.L"), (0.139, 0.510, 0.266, 0.056, 0.066, 0.064, "forearm.L"), (0.138, 0.420, 0.300, 0.042, 0.046, 0.048, "forearm.L"), (0.138, 0.350, 0.326, 0.032, 0.034, 0.034, "forearm.L"),
        (0.138, 0.290, 0.342, 0.039, 0.040, 0.040, "pastern.L"), (0.138, 0.225, 0.337, 0.029, 0.030, 0.031, "pastern.L"), (0.138, 0.150, 0.326, 0.027, 0.028, 0.030, "pastern.L"), (0.138, 0.080, 0.322, 0.037, 0.036, 0.040, "forepaw.L"),
    ]), 0.03)
    # Пʼяткова кістка й сухожилок позаду зап'ястка.
    s.add(Lump((0.138, 0.298, 0.300), (0.019, 0.034, 0.024), "pastern.L", turn(14)), 0.03)
    s.add(Lump(TALON_AT + [0, 0.050, 0], (0.042, 0.034, 0.044), "forepaw.L"), 0.03)
    for angle, long in TOES:
        frame, half = turn(0, angle), long / 2
        s.add(Loft([(0, 0.052, 0.0, 0.026, 0.026, 0.028, "forepaw.L"), (0, 0.044, half * 0.8, 0.022, 0.024, 0.022, "forepaw.L"), (0, 0.025, half * 1.35, 0.019, 0.018, 0.018, "forepaw.L"), (0, 0.030, long, 0.017, 0.018, 0.017, "forepaw.L")], frame=frame, origin=TALON_AT), 0.012)
        for share in (0.42, 0.90):
            s.add(Lump(TALON_AT + frame @ np.array([0, 0.017, long * share]), (0.020, 0.013, 0.021), "forepaw.L", frame), 0.014)


def sculpt_hindleg(s: Sculpt):
    s.add(Loft([(0.090, 0.830, -0.505, 0.075, 0.128, 0.128, "hips"), (0.118, 0.690, -0.460, 0.085, 0.142, 0.145, "thigh.L"), (0.137, 0.535, -0.405, 0.069, 0.082, 0.098, "thigh.L")]), 0.06)
    s.add(Loft([
        (0.138, 0.550, -0.400, 0.059, 0.057, 0.075, "shank.L"), (0.138, 0.440, -0.475, 0.050, 0.055, 0.067, "shank.L"), (0.131, 0.325, -0.570, 0.0385, 0.042, 0.046, "shank.L"), (0.128, 0.265, -0.605, 0.040, 0.042, 0.039, "hock.L"),
        (0.127, 0.165, -0.590, 0.037, 0.037, 0.038, "hock.L"), (0.127, 0.085, -0.575, 0.044, 0.039, 0.044, "hindpaw.L"),
    ]), 0.06)
    # Сідничний, двоголовий і чотириголовий стегна з борозною між ними, далі складка паху від клуба до коліна.
    s.add(Lump((0.088, 0.880, -0.505), (0.070, 0.072, 0.135), "hips", turn(-8)), 0.05)
    s.add(Lump((0.158, 0.690, -0.548), (0.046, 0.165, 0.066), "thigh.L", turn(14)), 0.045)
    s.add(Lump((0.160, 0.665, -0.402), (0.046, 0.150, 0.062), "thigh.L", turn(-12)), 0.045)
    s.add(Loft([(0.098, 0.885, -0.330, 0.030, 0.034, 0.034, "loin"), (0.128, 0.760, -0.320, 0.028, 0.036, 0.034, "hips"), (0.146, 0.620, -0.340, 0.024, 0.026, 0.026, "thigh.L")]), 0.05)
    s.add(Lump((0.139, 0.570, -0.355), (0.043, 0.062, 0.043), "shank.L"), 0.05)
    s.add(Lump((0.136, 0.465, -0.505), (0.044, 0.125, 0.052), "shank.L", turn(-24)), 0.06)
    s.add(Lump((0.129, 0.290, -0.638), (0.022, 0.040, 0.026), "hock.L", turn(-16)), 0.03)
    s.cut(Lump((0.170, 0.345, -0.578), (0.018, 0.062, 0.012), "hock.L", turn(-32)), 0.02)
    sculpt_paw(s, *PAW_AT)


def sculpt_paw(s: Sculpt, x, z, bone, size):
    s.add(Lump((x, 0.040 * size, z - 0.004), (0.041 * size, 0.034 * size, 0.046 * size), bone), 0.03)
    for side, ahead, wide in ((-0.031, 0.026, 0.0165), (-0.0115, 0.047, 0.0175), (0.0115, 0.047, 0.0175), (0.031, 0.026, 0.0165)):
        s.add(Lump((x + side * size, 0.027 * size, z + ahead * size), (wide * size, 0.0245 * size, 0.029 * size), bone, turn(14, side * 420)), 0.007)
        s.add(Lump((x + side * size * 0.95, 0.041 * size, z + (ahead - 0.017) * size), (wide * 0.85 * size, 0.018 * size, 0.022 * size), bone), 0.012)


def sculpt_tail(s: Sculpt):
    s.add(Loft([
        (0, 0.890, -0.600, 0.064, 0.066, 0.070, "hips"), (0, 0.815, -0.745, 0.047, 0.046, 0.049, "tail1"), (0, 0.640, -0.850, 0.037, 0.037, 0.038, "tail2"), (0, 0.460, -0.935, 0.031, 0.031, 0.032, "tail3"),
        (0, 0.350, -1.060, 0.028, 0.028, 0.029, "tail4"), (0, 0.350, -1.190, 0.032, 0.032, 0.034, "tail5"), (0, 0.395, -1.290, 0.016, 0.016, 0.018, "tail5"),
    ]), 0.07)


def sculpt_head(s: Sculpt):
    s.add(head_loft([
        (0, 0.002, -0.070, 0.074, 0.070, 0.080, "head"), (0, 0.012, -0.020, 0.088, 0.082, 0.082, "head"), (0, 0.010, 0.045, 0.084, 0.072, 0.066, "head"), (0, -0.002, 0.095, 0.053, 0.047, 0.043, "head"), (0, -0.008, 0.122, 0.034, 0.036, 0.032, "head"),
    ], caps=(0.5, 1), power=2.25), 0.09)
    s.add(head_lump((0.056, -0.030, 0.020), (0.034, 0.042, 0.055)), 0.04)
    s.cut(head_lump(EYE_AT + [0.008, 0.000, 0.006], (0.0190, 0.0125, 0.0205), turn(0, 40, 6)), 0.010)
    # Навислий надбрівний гребінь робить погляд хижим.
    s.add(head_lump((0.058, 0.0410, 0.070), (0.0235, 0.0130, 0.0560), turn(17, -24, -20)), 0.010)
    s.add(head_lump(EYE_AT + [0.000, -0.0175, 0.002], (0.0180, 0.0055, 0.0200), turn(-6, 36, 10)), 0.009)
    s.cut(head_loft([(0, -0.040, 0.050, 0.046, 0.006, 0.012, "head"), (0, -0.044, 0.140, 0.052, 0.008, 0.030, "head")], power=3), 0.008)
    s.add(head_loft([(0, -0.022, -0.030, 0.052, 0.020, 0.036, "jaw"), (0, -0.026, 0.030, 0.042, 0.015, 0.026, "jaw"), (0, -0.026, 0.075, 0.032, 0.011, 0.017, "jaw")], JAW_OPEN, JAW_AT), 0.016)
    s.add(Loft([(0, -0.02, 0, 0.021, 0.015, 0.015, "ear.L"), (0, 0.045, 0, 0.017, 0.010, 0.010, "ear.L"), (0, 0.078, -0.010, 0.010, 0.006, 0.006, "ear.L"), (0, 0.112, -0.028, 0.003, 0.003, 0.003, "ear.L")], frame=EAR_WAY, origin=in_head(EAR_AT)), 0.02)


def sculpt_wing(s: Sculpt):
    """Мʼясиста рука крила; криє її дрібне пір'я, тож досить чистої маси."""
    out = turn(0, 90)
    rows = [(0.055, 0.082, 0.056, 0.062, "chest"), (0.20, 0.078, 0.050, 0.054, "wing1.L"), (0.40, 0.062, 0.040, 0.041, "wing1.L"), (0.565, 0.056, 0.036, 0.036, "wing2.L"), (0.76, 0.054, 0.032, 0.032, "wing2.L"), (0.96, 0.042, 0.025, 0.025, "wing2.L"), (1.12, 0.040, 0.025, 0.024, "wing3.L"), (1.28, 0.029, 0.016, 0.016, "wing3.L"), (1.43, 0.013, 0.008, 0.008, "wing3.L")]
    ends = np.array(WING.joints)
    line = lambda x: [np.interp(x, ends[:, 0], ends[:, axis]) for axis in (1, 2)]
    stations = [(-line(x)[1], line(x)[0], x, wide, up, down, bone) for x, wide, up, down, bone in rows]
    s.add(Loft(stations, frame=out), 0.05)


def sculpt_body() -> Sculpt:
    s = Sculpt()
    for shape_part in (sculpt_trunk, sculpt_hindleg, sculpt_foreleg, sculpt_tail, sculpt_head, sculpt_wing):
        shape_part(s)
    return s


def list_feathers():
    """Махові пера: кожне має свою кістку й свій кут у складеному крилі; від'ємний кут складеного піднімає кінчик до крижів."""
    rows = []
    for at in range(3):
        rows.append((f"quill{at}.L", 0, walk_arm(WING.joints, 0.50 + at * 0.19, 0), 8 + at * 3, -2, 0.44 + at * 0.02, 0.165))
    for at in range(10):
        share = at / 9
        rows.append((f"quill{at + 3}.L", 1, walk_arm(WING.joints, 0.04 + share * 0.92, 1), 15 + share * 8, -2 - share * 5, 0.50 + 0.22 * share, 0.165))
    for at in range(10):
        share = at / 9
        rows.append((f"quill{at + 13}.L", 2, walk_arm(WING.joints, 0.05 + share * 0.90, 2), 26 + share**1.15 * 56, -5 - share * 6, 0.84 + 0.46 * np.sin((0.04 + share * 0.60) * np.pi), 0.140 - share * 0.034))
    return rows


WING.rays = [(name, link, root, opened, folded) for name, link, root, opened, folded, _, _ in list_feathers()]


def build_plumes():
    plumes, feathers = [], list_feathers()
    up = np.array([0, 1.0, 0])
    for at, (name, link, root, opened, _, long, wide) in enumerate(feathers):
        tip = 0.35 if link == 2 else 0.12
        drop = np.array([0, -0.020 - 0.0016 * at, 0])
        way = point_out(opened, -0.03)
        side = np.cross(way, up)
        plumes.append(Plume(root + drop, way, up + side * 0.10, long, wide, name, (0.05, min(1, 0.78 + tip * 0.6), 0.10, 0.50 - 0.09 * (at % 2)), 0, 0.05))
        plumes.append(Plume(root + [0, 0.014, 0.012], point_out(opened - 3, 0.015), up + side * 0.12, long * (0.52 if link == 2 else 0.60), wide * 0.98, name, (0.30, 0.12, 0.30, 0.56) if at % 2 else (0.06, 0.72, 0.30, 0.46), 0, 0.07))
        for shift, share, tone in ((-0.25, 0.36, (0.20, 0.26, 0.54, 0.55)), (0.25, 0.37, (0.15, 0.32, 0.56, 0.50))):
            near = feathers[min(at + 1, len(feathers) - 1)][2] if shift > 0 else feathers[max(at - 1, 0)][2]
            plumes.append(Plume(root + (near - root) * 0.5 + [0, 0.026, 0.020], point_out(opened - 6, 0.03), up + side * 0.12, long * share, wide * 0.86, name, tone, 1, 0.09))
            plumes.append(Plume(root + (near - root) * 0.5 + [0, -0.030, 0.012], point_out(opened - 6, -0.06), -up, long * share * 1.05, wide * 0.9, name, (0.40, 0.18, 0.25, 0.52), 2, 0.04))
    plumes += drape_shoulder() + cover_arm(feathers)
    return plumes + [mirror_plume(plume) for plume in plumes]


def drape_shoulder():
    """Лопаткові пера: дрібна черепиця на спині й боці, що накриває корінь складеного крила і не стирчить під розкритим."""
    rows = []
    for row, (x, y) in enumerate(((0.208, 0.835), (0.200, 0.885), (0.176, 0.932), (0.138, 0.966), (0.088, 0.990))):
        for at in range(8):
            skin = np.array([0.95 - row * 0.20, 0.28 + row * 0.18, 0.05])
            way = np.array([0.03, -0.22, -1.0])
            rows.append(Plume(np.array([x, y - at * 0.003, 0.352 - at * 0.056 - (row % 2) * 0.028]), way, skin, 0.165, 0.080, "chest", (0.10 + 0.05 * (at % 2), 0.30, 0.66, 0.52), 1, 0.05))
    return rows


def cover_arm(feathers):
    """Дрібні криючі перед рукою крила. Вони сидять на кістках махових, тож у складеному крилі так само лежать назад, а не розвертаються за передпліччям."""
    plumes = []
    for at, (name, link, root, opened, *_) in enumerate(feathers[:13]):
        # Шкірна складка між плечем і зап'ястком: найглибша біля ліктя.
        near = (root[0] - WING.joints[0][0]) / (WING.joints[1][0] - WING.joints[0][0]) if link == 0 else 1 - (at - 3) / 9
        for row in range(3):
            ahead = 0.030 + 0.150 * near * (row + 0.5) / 2.5 - row * 0.012 * (1 - near)
            for shift in ((-0.055, 0.055) if link == 0 else (0,)):
                spot = root + [shift + 0.028 * (row % 2), 0.040 + row * 0.006, ahead]
                plumes.append(Plume(spot, point_out(opened - 8, -0.05 - row * 0.03), np.array([0.05, 1.0, 0.12]), 0.215 - row * 0.030, 0.112, name, (0.08 + 0.06 * ((at + row) % 2), 0.40 + 0.10 * row, 0.60, 0.50), 1, 0.10))
    # Корінь руки не має власних махових: його вкриває черепиця на самому плечі.
    for row in range(3):
        for at in range(4):
            spot = walk_arm(WING.joints, 0.02 + at * 0.13 + (row % 2) * 0.06, 0) + [0, 0.050 - row * 0.004, 0.040 - row * 0.045]
            plumes.append(Plume(spot, point_out(52, -0.08), np.array([0.05, 1.0, 0.10]), 0.165, 0.085, "wing1.L", (0.10 + 0.05 * (at % 2), 0.32, 0.64, 0.52), 1, 0.08))
    # Кисть укрита двома рядами до самого переднього краю: у складеному крилі він стає нижнім і його видно найкраще.
    for at, (name, _, root, opened, *_) in enumerate(feathers[13:]):
        for row in range(2):
            spot = root + [0.018 * row, 0.040 + row * 0.006, 0.018 + row * 0.030]
            plumes.append(Plume(spot, point_out(opened - 10, -0.05 - row * 0.03), np.array([0.05, 1.0, 0.12]), 0.26 - row * 0.05 - at * 0.008, 0.085, name, (0.10 + 0.06 * ((at + row) % 2), 0.42 + 0.08 * row, 0.52, 0.50), 1, 0.09))
    return plumes


BONES = [
    ("hips", None, (0, 0.84, -0.49)), ("loin", "hips", (0, 0.85, -0.32)), ("spine", "loin", (0, 0.86, -0.09)), ("chest", "spine", (0, 0.86, 0.12)),
    ("neck1", "chest", (0, 0.895, 0.345)), ("neck2", "neck1", (0, 1.040, 0.444)), ("head", "neck2", (0, 1.198, 0.522)), ("jaw", "head", in_head(JAW_AT)), ("ear.L", "head", in_head(EAR_AT)),
    ("tail1", "hips", (0, 0.875, -0.650)), ("tail2", "tail1", (0, 0.740, -0.800)), ("tail3", "tail2", (0, 0.550, -0.890)), ("tail4", "tail3", (0, 0.395, -0.990)), ("tail5", "tail4", (0, 0.345, -1.130)),
    ("scapula.L", "chest", (0.105, 0.93, 0.21)), ("upperarm.L", "scapula.L", (0.134, 0.690, 0.400)), ("forearm.L", "upperarm.L", (0.140, 0.575, 0.232)), ("pastern.L", "forearm.L", (0.138, 0.292, 0.336)), ("forepaw.L", "pastern.L", (0.138, 0.068, 0.322)),
    ("thigh.L", "hips", (0.095, 0.79, -0.500)), ("shank.L", "thigh.L", (0.139, 0.555, -0.365)), ("hock.L", "shank.L", (0.129, 0.275, -0.612)), ("hindpaw.L", "hock.L", (0.127, 0.072, -0.575)),
    *WING.bones(),
]
WING_COMB = {name: (0.15, 0, -1) for name, *_ in WING.bones()}
COMB = {
    "hips": (0, -0.35, -1), "loin": (0, -0.22, -1), "spine": (0, -0.22, -1), "chest": (0, -0.55, -1), "neck1": (0, -1, -0.62), "neck2": (0, -1, -0.62), "head": (0, 0.05, -1), "jaw": (0, -0.12, -1), "ear.L": EAR_WAY @ [0, 1, -0.2],
    "tail1": (0, -0.6, -0.8), "tail2": (0, -0.9, -0.5), "tail3": (0, -0.8, -0.55), "tail4": (0, -0.3, -1), "tail5": (0, 0.3, -1),
    "scapula.L": (0, -0.85, -0.6), "upperarm.L": (0, -0.9, -0.5), "forearm.L": (0, -1, -0.20), "pastern.L": (0, -1, 0.02), "forepaw.L": (0, -0.35, 1),
    "thigh.L": (0, -0.8, -0.65), "shank.L": (0, -0.85, -0.6), "hock.L": (0, -1, 0.05), "hindpaw.L": (0, -0.35, 1), **WING_COMB,
}
LONG = {
    "hips": 0.022, "loin": 0.026, "spine": 0.075, "chest": 0.110, "neck1": 0.125, "neck2": 0.110, "head": 0.075, "jaw": 0.040, "ear.L": 0.062, "tail1": 0.024, "tail2": 0.022, "tail3": 0.022, "tail4": 0.060, "tail5": 0.200,
    "scapula.L": 0.110, "upperarm.L": 0.110, "forearm.L": 0.105, "pastern.L": 0.0, "forepaw.L": 0.0, "thigh.L": 0.026, "shank.L": 0.024, "hock.L": 0.018, "hindpaw.L": 0.016, **{name: 0.085 for name in WING_COMB},
}


def dress(points, normals, shares, bones) -> Coat:
    """Пір'я спереду переходить у коротку левову шерсть за ребрами."""
    side, up, ahead = np.abs(points[:, 0]), points[:, 1], points[:, 2]
    local = (points - HEAD_AT) @ turn(HEAD_TILT) / HEAD_SIZE
    has = lambda *names: sum(shares[:, at] for at, name in enumerate(bones) if name.split(".")[0] in names)
    head, jaw, ear, wings = has("head"), has("jaw"), has("ear"), has("wing1", "wing2", "wing3")
    neck, tuft = has("neck1", "neck2"), has("tail5")
    speck, patch, facing = wander(points, 23, 3), wander(points, 6, 5), normals[:, 1]
    front = fade(ahead + patch * 0.10 + (up - 0.75) * 0.25, -0.16, 0.04) * (1 - np.clip(head + neck + jaw + ear + wings, 0, 1))
    # Білі пасма збігають на руді груди різної довжини; шум розтягнутий уздовж пера, тож межа рветься пір'їнами.
    locks = wander(points * [1, 0.20, 0.6], 44, 9)
    crown = np.clip(head + jaw + (1 - head - jaw) * fade(up + locks * 0.17 + patch * 0.04 + (ahead - 0.45) * -0.25, 0.93, 1.00) * fade(ahead, 0.18, 0.30), 0, 1) * (1 - ear - wings)
    scaly = np.clip(has("pastern", "forepaw") + has("forearm") * fade(-up, -0.40, -0.345), 0, 1)
    cere = fade(local[:, 2], 0.098, 0.103) * head
    gape = fade(-np.abs(local[:, 1] + 0.036), -0.010, -0.004) * fade(local[:, 2], 0.058, 0.070) * (head + jaw)
    socket = np.exp(-(((np.stack([side / HEAD_SIZE, local[:, 1], local[:, 2]], 1) - EYE_AT) / 0.026) ** 2).sum(1) ** 2) * head
    eye_line = fade(-np.abs(local[:, 1] - 0.016 - local[:, 2] * -0.12), -0.024, -0.010) * fade(-local[:, 2], -0.085, 0.045) * fade(side, 0.045, 0.075) * head
    under = fade(-facing + patch * 0.25, 0.1, 0.7) * (1 - crown)
    streaks = fade(wander(points * [1, 0.30, 0.35], 62, 13), 0.10, 0.55) * crown * fade(-local[:, 2], -0.070, 0.020)
    pale = np.clip(crown * 0.80 - streaks * 0.55 + under * 0.50 + front * 0.15 * (1 + speck), 0, 1)
    dark = np.clip(front * fade(facing + patch * 0.3, 0.1, 0.8) * 0.60 + wings * 0.35 + tuft * 0.85 + socket * 0.9 + eye_line * 0.80 + streaks * 0.45 + ear * 0.55 + fade(facing, 0.5, 1) * (1 - front) * (1 - crown) * 0.18, 0, 1)
    warm = np.clip(front * 0.45 + wings * 0.35 + neck * 0.35 * (1 - crown) + patch * 0.12, 0, 1)
    value = np.clip(0.5 + speck * 0.06 + patch * 0.04, 0, 1)
    pads = fade(-facing, 0.75, 0.95) * fade(0.022 - up, 0, 0.012)
    plate = fade(np.where(up > 0.085, normals[:, 2], facing), 0.10, 0.45)
    bare = np.clip(scaly * (0.36 + 0.64 * plate) + cere + gape + socket * 0.75 + pads, 0, 1)
    long = blend_table(LONG, shares, bones)
    face = np.clip((head + jaw) * fade(local[:, 2] * 1.0 - np.maximum(0, -local[:, 1] - 0.02) * 0.3, -0.045, 0.055), 0, 1)
    long = mix(long, 0.0125, face) * (1 - np.maximum(bare, scaly))
    comb = blend_table(COMB, shares, bones)
    comb[:, 0] += np.sign(points[:, 0]) * (0.20 * head + 0.10 * neck)
    is_plume = front + crown + neck + wings > 0.35
    strand = np.where(ear > 0.5, 1, np.where(is_plume, 3, np.where(long < 0.055, 2, 0)))
    wide = np.where(ear > 0.5, 0.020, np.where(is_plume, 0.010 + long * 0.50, 0.012 + long * 0.5))
    return Coat(np.stack([pale, dark, warm, value], 1), bare, comb, long, wide, 0.10 + neck * 0.08 + ear * 0.05 + tuft * 0.15, strand)


def find_matter(points):
    return np.where((points[:, 1] < 0.372) & (points[:, 2] > 0.1), SHANK, COAT)


def find_station(points):
    """Щитки йдуть уздовж лапи від зап'ястка до кігтя; щиток — 2,4 % зросту."""
    along = np.linalg.norm(points[:, [0, 2]] - np.stack([np.sign(points[:, 0]) * TALON_AT[0], np.full(len(points), TALON_AT[2])], 1), axis=1)
    return (np.maximum(0.372 - points[:, 1], 0) + along * fade(-points[:, 1], -0.11, -0.05)) * 42 / 48


def sculpt_beak():
    upper = Sculpt().add(head_loft([
        (0, -0.002, 0.074, 0.043, 0.045, 0.036, "head"), (0, 0.001, 0.108, 0.034, 0.045, 0.037, "head"), (0, -0.004, 0.143, 0.027, 0.043, 0.035, "head"), (0, -0.025, 0.173, 0.019, 0.032, 0.029, "head"), (0, -0.060, 0.188, 0.0105, 0.017, 0.018, "head"), (0, -0.100, 0.178, 0.0025, 0.004, 0.004, "head"),
    ], caps=(0.6, 0.6), power=1.9))
    upper.cut(head_lump((0.030, 0.012, 0.114), (0.009, 0.0050, 0.011), turn(12, 0)), 0.004)
    lower = Sculpt().add(head_loft([(0, -0.022, 0.030, 0.037, 0.010, 0.019, "jaw"), (0, -0.022, 0.066, 0.027, 0.010, 0.016, "jaw"), (0, -0.025, 0.098, 0.015, 0.008, 0.012, "jaw"), (0, -0.026, 0.116, 0.005, 0.004, 0.006, "jaw")], JAW_OPEN, JAW_AT))
    return upper, lower


def build_pieces():
    upper, lower = sculpt_beak()
    beak = [carve_piece(upper, 0.0035, 900, "head", HORN, shade=1), carve_piece(lower, 0.0035, 360, "jaw", HORN, shade=0.9)]
    for piece, long in zip(beak, (0.190, 0.150)):
        ahead = ((piece.spots - HEAD_AT) @ turn(HEAD_TILT))[:, 2] / HEAD_SIZE
        piece.dye = np.stack([fade(-ahead, -long * 0.92, -long * 0.60), ahead * 0, ahead * 0, ahead * 0 + 0.5], 1)
    paired = [round_eye(in_head(EYE_AT), EYE_SIZE, "head")]
    for angle, long in TOES:
        way = turn(0, angle)
        root = TALON_AT + way @ np.array([0, 0.036, long + 0.004])
        paired.append(bend_cone(root, root + way @ np.array([0, -0.034, 0.066]), 0.0155, "forepaw.L", HORN, bow=(0, 0.017, 0), sides=8, rings=5))
    x, z, bone, size = PAW_AT
    for side, ahead in ((-0.033, 0.052), (-0.0118, 0.074), (0.0118, 0.074), (0.033, 0.052)):
        root = np.array([x + side * size, 0.026 * size, z + ahead * size])
        paired.append(bend_cone(root, root + np.array([side * 0.10, -0.0165, 0.017]) * size, 0.0058 * size, bone, HORN, bow=(0, 0.004, 0), sides=6, rings=3))
    tongue = Sculpt().add(head_loft([(0, -0.020, 0.02, 0.018, 0.007, 0.008, "jaw"), (0, -0.013, 0.065, 0.014, 0.005, 0.006, "jaw"), (0, -0.012, 0.095, 0.006, 0.003, 0.004, "jaw")], JAW_OPEN, JAW_AT))
    return [*paired, *(mirror(piece) for piece in paired), *beak, carve_piece(tongue, 0.004, 160, "jaw", GUM)]


SCALE, HAS_CARDS = 1.45, True
LOOSE = ("hips", "loin", "spine", "chest", "scapula.L", "scapula.R", "thigh.L", "thigh.R")
SOCKETS = {"wings": {"at": [0, 1.350, 0.240], "girth": 0.150}}
FOCUSES = [((0, 1.278, 0.685), 0.25, 2.3), ((0.138, 0.03, 0.36), 0.13, 1.5), ((-0.138, 0.03, 0.36), 0.13, 1.5)]
VIEWS = [(90, 0, (0, .70, -.1), 2.4), (40, 8, (0, .70, 0), 2.8), (0, 2, (0, .70, .12), 2.8), (150, 25, (0, .70, 0), 2.8)]
HEAD_VIEWS = [(90, 0, (0, 1.22, .69), .62), (35, 8, (0, 1.22, .69), .62), (0, 0, (0, 1.22, .69), .62), (60, 20, (.14, .1, .36), .62)]
FACTS = {
    "family": "quadruped", "jawOpen": JAW_OPEN,
    "legs": [
        {"joints": ["upperarm.L", "forearm.L", "pastern.L", "forepaw.L"], "girdle": "scapula.L"}, {"joints": ["upperarm.R", "forearm.R", "pastern.R", "forepaw.R"], "girdle": "scapula.R"},
        {"joints": ["thigh.L", "shank.L", "hock.L", "hindpaw.L"]}, {"joints": ["thigh.R", "shank.R", "hock.R", "hindpaw.R"]},
    ],
    "spine": ["hips", "loin", "spine", "chest"], "neck": ["neck1", "neck2", "head"], "tail": ["tail1", "tail2", "tail3", "tail4", "tail5"], "ears": ["ear.L", "ear.R"], "wings": WING.facts(-66, 0, 7),
}
