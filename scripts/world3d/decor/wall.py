"""Прикраси на стінах житла: щит, мисливський трофей, гак під ліхтар."""
import math

from mathutils import noise

from kit import curve
from parts import bind_iron, clip_outline, mirror

SHIELD_HALF = [(0, 0.02), (0.09, 0.075), (0.19, 0.18), (0.27, 0.33), (0.31, 0.5), (0.315, 0.75), (0.15, 0.765), (0, 0.78)]
SHIELD = mirror(SHIELD_HALF)
FIELD, PALE = (0.36, 0.07, 0.05), (0.72, 0.6, 0.4)
BOSS = (0.52, 0.51, 0.48)


def find_bulge(x):
    """Дошки щита вигнуті: середина виступає до глядача."""
    return -0.035 + 0.55 * x * x


def wall_shield(kit):
    wall = 0.05
    for index, (left, right) in enumerate(((-0.32, -0.19), (-0.19, -0.065), (-0.065, 0.06), (0.06, 0.19), (0.19, 0.32))):
        middle, tone = (left + right) / 2, kit.between(0.82, 1.15)
        kit.use("timber", tuple(part * tone for part in (FIELD if index % 2 == 0 else PALE)), wear=1.4)
        with kit.at(middle, 0, find_bulge(middle), yaw=-math.atan(1.1 * middle)):
            kit.plate([(x - middle, y) for x, y in clip_outline(SHIELD, left - 0.002, right + 0.002)], 0.02, 0.0025, grain=1, rough=0.001)
    scar_paint(kit)
    bind_iron(kit)
    for side in (1, -1):
        kit.tube([(side * x, y, find_bulge(x) - 0.004) for x, y in SHIELD_HALF], 0.0135, 6)
    with kit.at(0, 0.47, find_bulge(0) - 0.008, pitch=-math.pi / 2):
        kit.use("steel", BOSS, wear=0.6)
        kit.lathe([(0.112, 0), (0.108, 0.009), (0.082, 0.012), (0.08, 0.034), (0.062, 0.066), (0.03, 0.088), (0, 0.094)], 20, wobble=0.012)
        bind_iron(kit)
        for step in range(6):
            turn = step / 6 * math.tau
            kit.stud((math.sin(turn) * 0.094, 0.008, math.cos(turn) * 0.094), (0, 1, 0), 0.009)
    for y in (0.2, 0.66):
        kit.box((0, y, find_bulge(0) + 0.02), (0.3, 0.03, 0.02), 0.004)
    kit.box((0, 0.66, wall - 0.012), (0.03, 0.05, 0.03), 0.004)
    return {"backing": wall, "floor": False}


def scar_paint(kit):
    """Щит був у ділі: фарба злущилася до дерева, лишилися два рубці."""
    chips = [(kit.between(-0.27, 0.27), kit.between(0.1, 0.73), kit.between(0.008, 0.026), kit.between(0.03, 0.11), kit.between(-0.12, 0.12), (0.62, 0.45, 0.28)) for _ in range(16)]
    gashes = [(-0.14, 0.6, 0.007, 0.2, 0.75, (0.16, 0.1, 0.06)), (0.17, 0.31, 0.006, 0.15, -0.55, (0.16, 0.1, 0.06))]
    for x, y, half, long, tilt, tint in chips + gashes:
        is_clear = math.hypot(x, y - 0.47) > 0.14 + long / 2 and abs(x) < 0.02 + 0.36 * min(1, y / 0.45) ** 0.7 - half - 0.05
        edge = [(math.cos(step / 8 * math.tau) * half * kit.between(0.6, 1.25), math.sin(step / 8 * math.tau) * long / 2 * kit.between(0.7, 1.1)) for step in range(8)]
        kit.use("timber", tuple(part * kit.between(0.8, 1.1) for part in tint), wear=0)
        if is_clear:
            with kit.at(x, y, find_bulge(x) - 0.0112, yaw=-math.atan(1.1 * x), roll=tilt), kit.upto(1):
                kit.plate(edge, 0.0022, 0, grain=1)


def draw_antler(kit, side):
    """Стрижень і відростки: не дзеркальні, бо в живого оленя роги різні."""
    grow = kit.between(0.94, 1.05)
    trunk = [(0.035, 0.34, 0.11), (0.09, 0.39, 0.13), (0.2, 0.44, 0.1), (0.3, 0.53, 0.02), (0.335, 0.65, -0.06), (0.29, 0.76, -0.1)]
    place = lambda x, y, z: (side * x * grow, 0.34 + (y - 0.34) * grow, z)
    tint = lambda spot: [part * (1 + 0.5 * noise.noise(spot * 26)) * (0.62 + 0.75 * max(0, spot.y - 0.34) / 0.42) for part in (0.4, 0.29, 0.18)]
    kit.use("bone", tint, wear=0)
    path = curve([place(*spot) for spot in trunk], 16)
    kit.tube(path, [0.021 * (1 - 0.72 * index / (len(path) - 1)) for index in range(len(path))], 8)
    for start, middle, end in (((0.06, 0.365, 0.12), (0.09, 0.37, 0.0), (0.075, 0.45, -0.1)), ((0.18, 0.435, 0.105), (0.2, 0.46, -0.01), (0.17, 0.55, -0.08)), ((0.31, 0.55, 0.0), (0.27, 0.62, -0.09), (0.21, 0.69, -0.16)), ((0.33, 0.63, -0.045), (0.375, 0.71, -0.07), (0.37, 0.8, -0.13))):
        kit.tube(curve([place(*start), place(*middle), place(*end)], 7), [0.0145 - 0.0125 * (index / 7) ** 1.5 for index in range(8)], 6)


def wall_trophy(kit):
    wall = 0.22
    board = mirror([(0, 0.0), (0.08, 0.035), (0.15, 0.13), (0.165, 0.27), (0.15, 0.42), (0.1, 0.455), (0.055, 0.44), (0, 0.475)])
    kit.wood("darkwood", 1.5)
    with kit.at(0, 0, wall - 0.016):
        kit.plate(board, 0.032, 0.009, grain=1, rough=0.0015)
    draw_skull(kit)
    for side in (-1, 1):
        draw_antler(kit, side)
    return {"backing": wall, "floor": False}


def draw_skull(kit):
    aged = lambda spot: [part * (0.95 + 0.45 * noise.noise(spot * 21)) for part in (0.82, 0.7, 0.5)]
    kit.use("bone", aged, wear=0)
    with kit.at(0, 0.325, 0.135, pitch=-0.95):
        profile = ((0.05, 0.022, 0.03), (0.02, 0.02, 0.058), (-0.03, 0.016, 0.066), (-0.075, 0.008, 0.06), (-0.12, -0.002, 0.043), (-0.19, -0.01, 0.036), (-0.26, -0.018, 0.03), (-0.31, -0.028, 0.026), (-0.33, -0.034, 0.014))
        kit.tube([(0, y, z) for z, y, _ in profile], [radius for *_, radius in profile], 14, flat=0.82)
        for side in (-1, 1):
            kit.use("bone", aged, wear=0)
            kit.blob((side * 0.05, 0.012, -0.06), (0.036, 0.062, 0.078), 2, 2.1, 0.05, 4)
            kit.use("bone", (0.05, 0.035, 0.025), wear=0)
            kit.blob((side * 0.062, 0.014, -0.062), (0.026, 0.038, 0.046), 1)
            kit.blob((side * 0.011, 0.004, -0.275), (0.013, 0.03, 0.085), 1)
    kit.use("bone", aged, wear=0)
    for side in (-1, 1):
        with kit.at(side * 0.036, 0.335, 0.115, roll=-side * 0.7):
            kit.lathe([(0.026, -0.03), (0.024, 0.0), (0.033, 0.006), (0.031, 0.016), (0.02, 0.02)], 12, wobble=0.16)


def lantern_hook(kit):
    """Точка кільця ліхтаря — початок координат; усе решта вище за неї."""
    wall, high = 0.35, 0.25
    bind_iron(kit)
    with kit.at(0, 0, wall - 0.006):
        kit.plate(mirror([(0, 0.03), (0.024, 0.06), (0.03, 0.13), (0.03, 0.27), (0.024, 0.31), (0, 0.33)]), 0.012, 0.003)
        for y in (0.075, 0.285):
            kit.stud((0, y, -0.006), (0, 0, -1), 0.011)
    arm = curve([(0, high, wall - 0.01), (0, high + 0.012, 0.2), (0, high + 0.01, 0.06), (0, high - 0.03, -0.012), (0, 0.13, -0.008), (0, 0.07, 0.0)], 18)
    kit.tube(arm, 0.0095, 7)
    # гачок: кільце ліхтаря лежить у його прогині
    hook = curve([(0, 0.075, 0.0), (0, 0.035, 0.012), (0, 0.004, 0.006), (0, 0.003, -0.012), (0, 0.03, -0.022), (0, 0.045, -0.018)], 14)
    kit.tube(hook, [0.0085 - 0.0045 * max(0, index / 14 - 0.7) / 0.3 for index in range(15)], 7)
    kit.tube(curve([(0, 0.085, wall - 0.012), (0, 0.1, 0.27), (0, 0.17, 0.16), (0, high + 0.002, 0.11)], 12), 0.0075, 6)
    with kit.upto(1):
        spots = [(0, 0.178 + math.cos(turn) * reach, 0.265 + math.sin(turn) * reach) for turn, reach in ((step / 16 * 1.45 * math.tau, 0.05 * (1 - 0.72 * step / 16)) for step in range(17))]
        kit.tube(spots, [0.0065 - 0.0025 * step / 16 for step in range(17)], 6)
    return {"backing": wall, "floor": False}


MODELS = {"wallShield": wall_shield, "wallTrophy": wall_trophy, "lanternHook": lantern_hook}
