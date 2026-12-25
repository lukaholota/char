"""Слиз: оплив'яста маса з язиками, що тримаються землі, й хвилею-відростком для удару. Одиниця — метр."""
import numpy as np

from fur import Coat
from pieces import HORN, JELLY, TOOTH, Piece, bend_cone, carve_piece
from sculpt import Sculpt
from shapes import Loft, Lump, turn
from species.painting import fade, wander

# Кут, відстань і розмір кожного язика: навмисно нерівні, щоб обрис не читався колом.
LOBES = ((8, 0.60, 0.25), (47, 0.70, 0.20), (84, 0.62, 0.27), (121, 0.74, 0.19), (156, 0.62, 0.25), (195, 0.76, 0.21), (232, 0.60, 0.26), (268, 0.72, 0.20), (304, 0.64, 0.26), (337, 0.72, 0.18))
ARM = ((0.02, 0.40, 0.20), (0.03, 0.55, 0.38), (0.02, 0.62, 0.56), (0.00, 0.58, 0.73), (-0.02, 0.44, 0.87))


def lobe_spot(at, high=0.07):
    angle, far, _ = LOBES[at]
    return turn(0, angle) @ np.array([0, high, far])


def sculpt_body() -> Sculpt:
    s = Sculpt(is_mirrored=False)
    s.add(Lump((0, 0.16, 0), (0.62, 0.30, 0.60), "core"), 0.1)
    s.add(Lump((-0.06, 0.38, -0.10), (0.43, 0.25, 0.40), "top"), 0.16)
    s.add(Lump((0.20, 0.44, -0.20), (0.22, 0.19, 0.21), "top"), 0.12)
    s.add(Lump((-0.27, 0.36, 0.10), (0.20, 0.17, 0.19), "top"), 0.10)
    for at, (angle, far, size) in enumerate(LOBES):
        frame, name = turn(0, angle), f"lobe{at}"
        # Язик тече з гори й розпливається краплею біля землі.
        s.add(Loft([(0, 0.26, 0.24, size * 0.62, 0.15, 0.20, "core"), (0, 0.15, far * 0.72, size * 0.72, 0.10, 0.14, name), (0, 0.055, far, size * 0.80, 0.055, 0.065, name), (0, 0.022, far + size * 0.70, size * 0.42, 0.024, 0.030, name)], frame=frame), 0.09)
        lean = turn(0, angle + 17)
        s.add(Lump(lean @ np.array([0, 0.030, far + size * 0.50]), (size * 0.40, 0.026, size * 0.55), name, lean), 0.07)
    for angle, high, size in ((25, 0.40, 0.055), (66, 0.34, 0.07), (110, 0.42, 0.05), (140, 0.33, 0.065), (178, 0.43, 0.06), (214, 0.35, 0.05), (250, 0.42, 0.065), (285, 0.33, 0.055), (320, 0.40, 0.06)):
        # Патьоки на схилі.
        s.add(Loft([(0, high + 0.08, 0.26, size * 0.55, 0.05, 0.05, "top"), (0, high - 0.06, 0.45, size * 0.75, 0.055, 0.055, "core"), (0, high - 0.17, 0.545, size, 0.062, 0.060, "core")], frame=turn(0, angle)), 0.05)
    # Калюжа під масою: тонкий нерівний край замість кола крапель.
    s.add(Lump((0.04, 0.012, -0.03), (0.80, 0.040, 0.72), "core", turn(0, 24)), 0.05)
    # Відросток — хвиля, що навалюється вперед: широка біля тіла й гостра на кінці, щоб не читалась шиєю.
    s.add(Loft([(0.00, 0.26, 0.05, 0.36, 0.22, 0.22, "core"), (*ARM[0], 0.31, 0.19, 0.20, "arm1"), (*ARM[1], 0.225, 0.135, 0.17, "arm2"), (*ARM[2], 0.150, 0.095, 0.135, "arm3"), (*ARM[3], 0.090, 0.065, 0.090, "arm4"), (*ARM[4], 0.046, 0.040, 0.046, "arm5"), (-0.02, 0.30, 0.94, 0.018, 0.018, 0.018, "arm5")], caps=(1, 0.9)), 0.14)
    # Навислі краї хвилі тягнуться патьоками.
    for x, y, z, size, name in ((0.150, 0.50, 0.45, 0.050, "arm2"), (-0.135, 0.47, 0.50, 0.044, "arm2"), (0.085, 0.47, 0.63, 0.036, "arm3")):
        s.add(Loft([(x, y, z, size, size, size, name), (x * 1.04, y - 0.12, z + 0.02, size * 0.62, size * 0.62, size * 0.62, name), (x * 1.05, y - 0.21, z + 0.025, size * 0.50, size * 0.6, size * 0.5, name)]), 0.05)
    # Два щупальця збоку й ззаду.
    s.add(Loft([(0, 0.36, 0.22, 0.13, 0.12, 0.12, "top"), (0, 0.53, 0.34, 0.072, 0.066, 0.070, "top"), (0, 0.62, 0.47, 0.044, 0.040, 0.046, "top"), (0, 0.60, 0.59, 0.024, 0.022, 0.026, "top")], frame=turn(0, 118)), 0.10)
    s.add(Loft([(0, 0.34, 0.24, 0.10, 0.10, 0.10, "top"), (0, 0.47, 0.37, 0.054, 0.050, 0.052, "top"), (0, 0.50, 0.49, 0.026, 0.024, 0.028, "top")], frame=turn(0, 247)), 0.09)
    return s


BONES = [
    ("core", None, (0, 0.18, 0)), ("top", "core", (-0.02, 0.34, -0.08)),
    *((f"arm{at + 1}", f"arm{at}" if at else "core", spot) for at, spot in enumerate(ARM)),
    *((f"lobe{at}", "core", lobe_spot(at)) for at in range(len(LOBES))),
]


def dress(points, normals, shares, bones) -> Coat:
    """Тонкі краї просвічують світлим, товща темніє, у глибині — каламутні жили."""
    far, up, ahead = np.hypot(points[:, 0], points[:, 2]), points[:, 1], points[:, 2]
    speck, patch = wander(points, 22, 3), wander(points, 6, 5)
    arm = sum(shares[:, at] for at, name in enumerate(bones) if name.startswith("arm"))
    thin = np.clip(fade(-up, -0.16, -0.02) * fade(far, 0.5, 0.95) + arm * fade(ahead, 0.50, 0.90) * 0.8, 0, 1)
    deep = np.clip(fade(-far, -0.62, -0.10) * (1 - arm), 0, 1)
    veins = fade(-np.abs(patch), -0.16, -0.02)
    dye = np.stack([np.clip(thin * 0.75 + 0.12 * speck, 0, 1), np.clip(deep * 0.55 + veins * 0.35 * (1 - thin), 0, 1), np.clip(0.3 + patch * 0.5, 0, 1), np.clip(0.5 + 0.07 * speck, 0, 1)], 1)
    zero = np.zeros(len(points))
    return Coat(dye, zero, np.tile([0.0, -1, 0], (len(points), 1)), zero + 0.01, zero + 0.01, zero, np.zeros(len(points), int))


def lay(piece: Piece, frame, spot, share=0.0) -> Piece:
    """Решта здобичі: 0 — кістка, 1 — іржавий метал."""
    way = np.asarray(frame)
    dye = np.tile([share, 0, 0, 0.5], (len(piece.spots), 1))
    return Piece(piece.spots @ way.T + spot, piece.faces, piece.normals @ way.T, piece.bone, piece.matter, piece.shade, piece.detail, dye)


SOCKET, NOSE = np.array([0.0300, 0.0060, 0.066]), np.array([0.0, -0.0270, 0.078])


def build_skull() -> Piece:
    """Людський череп без нижньої щелепи, у натуральну величину."""
    s = Sculpt()
    s.add(Lump((0, 0.052, -0.026), (0.071, 0.068, 0.088), "top"), 0.01)
    s.add(Lump((0, 0.044, 0.024), (0.055, 0.050, 0.050), "top"), 0.03)
    s.add(Lump((0, 0.000, 0.026), (0.050, 0.042, 0.046), "top"), 0.02)
    s.add(Lump((0, 0.004, -0.036), (0.061, 0.036, 0.056), "top"), 0.02)
    s.add(Loft([(0, -0.018, 0.040, 0.036, 0.034, 0.034, "top"), (0, -0.050, 0.044, 0.031, 0.030, 0.030, "top")]), 0.012)
    s.add(Lump((0.047, -0.014, 0.042), (0.014, 0.013, 0.018), "top.L"), 0.012)
    s.add(Loft([(0.053, -0.014, 0.040, 0.007, 0.008, 0.008, "top.L"), (0.0645, -0.010, 0.010, 0.0045, 0.006, 0.006, "top.L"), (0.0600, -0.004, -0.024, 0.007, 0.008, 0.008, "top.L")]), 0.006)
    s.add(Loft([(0.008, 0.028, 0.071, 0.008, 0.007, 0.007, "top.L"), (0.030, 0.032, 0.064, 0.010, 0.007, 0.007, "top.L"), (0.051, 0.018, 0.045, 0.007, 0.008, 0.008, "top.L")]), 0.016)
    s.add(Loft([(0, 0.014, 0.072, 0.009, 0.007, 0.007, "top"), (0, -0.006, 0.081, 0.006, 0.005, 0.005, "top")]), 0.006)
    for x in (0.0045, 0.0130, 0.0205, 0.0265):
        ahead = 0.073 - 19 * x * x
        s.add(Loft([(x, -0.052, ahead - 0.004, 0.0042, 0.006, 0.006, "top.L"), (x, -0.069, ahead, 0.0036, 0.0035, 0.0035, "top.L")]), 0.0015)
    s.cut(Lump(SOCKET, (0.0205, 0.0190, 0.034), "top.L", turn(0, 14, -8)), 0.004)
    s.cut(Lump(NOSE + [0, -0.004, 0], (0.0115, 0.0105, 0.022), "top"), 0.003)
    s.cut(Lump(NOSE + [0, 0.009, 0], (0.0060, 0.0110, 0.018), "top"), 0.003)
    # Скронева яма відокремлює вилицю від черепа.
    s.cut(Lump((0.059, 0.004, 0.018), (0.0085, 0.020, 0.018), "top.L"), 0.006)
    # Парні форми скульптора чекають кістки «.L», а череп увесь тримається однієї.
    skull = carve_piece(s, 0.0030, 2400, "top", TOOTH)
    side = np.abs(skull.spots) * [1, 0, 0] + skull.spots * [0, 1, 1]
    inside = np.minimum(np.linalg.norm((side - SOCKET) / [0.0215, 0.0195, 0.036], axis=1), np.linalg.norm((side - NOSE) / [0.012, 0.019, 0.022], axis=1))
    skull.shade[:] = np.clip(0.10 + 0.72 * np.clip((inside - 0.72) / 0.36, 0, 1), 0, 0.82)
    return skull


def build_pieces():
    sword = Sculpt(is_mirrored=False)
    sword.add(Loft([(0, 0, 0, 0.021, 0.0045, 0.0045, "top"), (0, 0, 0.40, 0.017, 0.0035, 0.0035, "top"), (0, 0, 0.50, 0.002, 0.002, 0.002, "top")], power=1.3), 0)
    sword.add(Loft([(0, 0, -0.005, 0.085, 0.010, 0.010, "top"), (0, 0, 0.012, 0.085, 0.010, 0.010, "top")], power=3), 0.004)
    sword.add(Loft([(0, 0, -0.14, 0.012, 0.012, 0.012, "top"), (0, 0, 0, 0.012, 0.012, 0.012, "top")]), 0.004).add(Lump((0, 0, -0.155), (0.021, 0.016, 0.021), "top"), 0.004)
    femur = lambda: Sculpt(is_mirrored=False).add(Loft([(0, 0, -0.15, 0.015, 0.015, 0.015, "core"), (0, 0.008, 0, 0.012, 0.012, 0.012, "core"), (0, 0, 0.15, 0.016, 0.016, 0.016, "core")]), 0).add(Lump((0.014, 0, 0.165), (0.018, 0.017, 0.018), "core"), 0.008).add(Lump((-0.014, 0, 0.165), (0.018, 0.017, 0.018), "core"), 0.008).add(Lump((0.012, 0, -0.165), (0.018, 0.016, 0.017), "core"), 0.008).add(Lump((-0.013, 0.004, -0.160), (0.016, 0.016, 0.016), "core"), 0.008)
    pieces = [lay(build_skull(), turn(-24, 52, 16), (0.335, 0.545, -0.030)), lay(carve_piece(sword, 0.0042, 900, "top", HORN), turn(52, 38, 24), (-0.300, 0.735, -0.360), 1.0)]
    for frame, spot in ((turn(-20, 70, 0), (0.52, 0.255, 0.22)), (turn(18, 150, 0), (0.12, 0.30, -0.575))):
        pieces.append(lay(carve_piece(femur(), 0.005, 420, "core", TOOTH), frame, spot))
    for at in range(4):
        root = np.array([-0.46 + at * 0.012, 0.30 - at * 0.004, 0.02 + at * 0.055])
        pieces.append(lay(bend_cone(root, root + [-0.055, 0.115, 0.012], 0.0105, "core", TOOTH, bow=(-0.045, 0, 0), sides=6, rings=5, flat=0.6), np.eye(3), np.zeros(3)))
    return pieces


SCALE, HAS_CARDS, HIDE, SMOOTH_ROUNDS = 1.0, False, JELLY, 26
FOCUSES = [((0, 0.55, 0.6), 0.3, 1.6)]
VIEWS = [(90, 0, (0, .4, 0), 2.4), (40, 18, (0, .4, 0), 2.4), (0, 4, (0, .4, 0), 2.4), (160, 40, (0, .4, 0), 2.4)]
HEAD_VIEWS = [(60, 20, (.3, .5, 0), .7), (220, 30, (-.2, .5, -.2), .9)]
FACTS = {"family": "ooze", "jawOpen": 0, "legs": [], "spine": ["core", "top"], "neck": [f"arm{at + 1}" for at in range(5)], "tail": [], "ears": [], "lobes": [f"lobe{at}" for at in range(len(LOBES))]}
