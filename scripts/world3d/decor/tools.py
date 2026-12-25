"""Знаряддя: ковадло, стійка з реманентом, верстат, точило, стійка зі зброєю."""
import math

from kit import curve
from furniture import lay_scrubbed
from parts import bind_iron, drive_peg, lay_boards, mirror

FORGED = (0.21, 0.205, 0.195)
STEEL = (0.2, 0.2, 0.2)


def draw_shaft(kit, long, radius, by=1.0):
    """Держак: овальний переріз і легкий вигин, від 0 вгору."""
    kit.wood("timber", by)
    drift = kit.between(-0.006, 0.006)
    kit.tube([(0, 0, 0), (drift, long * 0.35, 0), (-drift * 0.6, long * 0.7, 0), (0, long, 0)], [radius * 1.12, radius, radius * 0.96, radius * 0.92], 8, flat=0.84)


def draw_hammer(kit, long, head, wide):
    draw_shaft(kit, long, wide * 0.32, 0.9)
    kit.use("iron", FORGED, wear=0.6)
    with kit.at(0, long - wide * 0.35, 0):
        kit.box((0, 0, 0), (head * 0.4, wide, wide), wide * 0.16)
        kit.box((head * 0.34, 0, 0), (head * 0.32, wide * 1.12, wide * 1.12), wide * 0.2)
        kit.plate([(-head * 0.2, -wide * 0.42), (-head * 0.2, wide * 0.42), (-head * 0.52, wide * 0.1), (-head * 0.52, -wide * 0.12)], wide * 0.86, wide * 0.08)


# робоче ковадло відшліфоване молотом, тож світліше за решту кованого
WROUGHT = (0.7, 0.69, 0.67)


def anvil(kit):
    kit.wood("timber", 0.62)
    kit.lathe([(0, 0), (0.285, 0), (0.29, 0.02), (0.262, 0.14), (0.25, 0.3), (0.252, 0.45), (0.244, 0.462), (0, 0.464)], 24, wobble=0.05)
    kit.use("bark", (0.8, 0.72, 0.62), wear=0)
    with kit.upto(1):
        kit.lathe([(0.289, 0.015), (0.275, 0.08), (0.266, 0.14), (0.256, 0.3), (0.257, 0.4)], 24, wobble=0.05)
    bind_iron(kit)
    for y in (0.13, 0.39):
        kit.lathe([(0.24, y - 0.022), (0.274, y - 0.02), (0.272, y + 0.02), (0.24, y + 0.022)], 24, wobble=0.02)
    kit.use("iron", WROUGHT, wear=0.7)
    with kit.at(0, 0.462, 0):
        kit.plate(mirror([(0.17, 0), (0.17, 0.035), (0.13, 0.06), (0.088, 0.1), (0.08, 0.14), (0.1, 0.19), (0.155, 0.225)]), 0.135, 0.012)
        kit.box((0, 0.024, 0), (0.33, 0.048, 0.24), 0.013)
        kit.plate([(-0.2, 0.235), (-0.15, 0.2), (0.15, 0.2), (0.285, 0.262), (0.285, 0.33), (-0.2, 0.33)], 0.125, 0.008)
        kit.use("iron", (0.85, 0.84, 0.82), wear=0.5)
        kit.box((0.045, 0.338, 0), (0.48, 0.018, 0.13), 0.005)
        kit.use("iron", WROUGHT, wear=0.7)
        kit.box((-0.215, 0.297, 0), (0.05, 0.06, 0.112), 0.008)
        path = curve([(-0.235, 0.292, 0), (-0.31, 0.297, 0), (-0.38, 0.308, 0), (-0.432, 0.325, 0)], 8)
        kit.tube(path, [0.052, 0.051, 0.048, 0.044, 0.038, 0.031, 0.023, 0.014, 0.004], 14)
        kit.use("iron", (0.1, 0.1, 0.1), wear=0)
        with kit.upto(1):
            kit.box((0.235, 0.348, 0.02), (0.024, 0.0012, 0.024), 0, cuts=0)
            kit.stud((0.195, 0.3472, -0.03), (0, 1, 0), 0.007, 0.0012)
        for x in (-0.13, 0.13):
            for z in (-0.095, 0.095):
                bind_iron(kit)
                kit.tube(curve([(x * 1.3, -0.02, z * 1.18), (x * 1.3, 0.04, z * 1.16), (x * 1.15, 0.055, z), (x, 0.05, z * 0.86)], 7), 0.0085, 6)
        with kit.at(0.12, 0.384, 0.02, yaw=0.5, pitch=math.pi / 2, roll=0.0), kit.at(0, -0.24, 0):
            draw_hammer(kit, 0.33, 0.135, 0.044)


def wall_plank(kit, wide, y, wall, high=0.1):
    kit.wood("darkwood", 1.35)
    kit.box((0, y, wall - 0.016), (wide, high, 0.032), 0.009, rough=0.002)
    for x in (-wide / 2 + 0.05, wide / 2 - 0.05):
        bind_iron(kit)
        kit.stud((x, y, wall - 0.032), (0, 0, -1), 0.011)


def wall_peg(kit, x, y, wall, out=0.1):
    kit.wood("timber", 0.95)
    kit.tube([(x, y, wall - 0.03), (x, y + 0.012, wall - 0.03 - out), (x, y + 0.016, wall - 0.04 - out)], [0.0095, 0.008, 0.005], 8)


def tool_rack(kit):
    wall = 0.075
    wall_plank(kit, 1.2, 1.0, wall)
    wall_plank(kit, 1.2, 0.36, wall, 0.075)
    for x in (-0.56, 0.56):
        kit.wood("darkwood", 1.25)
        kit.box((x, 0.68, wall - 0.009), (0.06, 0.74, 0.018), 0.005)
    for x in (-0.44, -0.36, -0.2, -0.13, 0.04, 0.12, 0.31, 0.47):
        wall_peg(kit, x, 1.0, wall, 0.06)
    front = wall - 0.07
    with kit.at(-0.4, 0.56, front):
        draw_hammer(kit, 0.4, 0.17, 0.05)
    with kit.at(-0.165, 0.52, front):
        draw_shaft(kit, 0.5, 0.0145, 0.95)
        kit.use("iron", FORGED, wear=0.7)
        kit.box((0.0, 0.465, 0), (0.048, 0.075, 0.034), 0.006)
        kit.use("steel", STEEL, wear=0.5)
        kit.plate([(0.02, 0.43), (0.075, 0.405), (0.125, 0.36), (0.138, 0.43), (0.135, 0.52), (0.075, 0.5), (0.02, 0.503)], 0.014, 0.0055)
    draw_saw(kit, 0.08, 0.62, front)
    draw_tongs(kit, 0.31, 0.46, front)
    with kit.at(0.47, 0.53, front):
        draw_shaft(kit, 0.2, 0.014, 0.85)
        kit.use("steel", STEEL, wear=0.5)
        with kit.at(0, 0.2, 0):
            kit.lathe([(0.0145, -0.012), (0.0165, -0.01), (0.0165, 0.014), (0.012, 0.02), (0.008, 0.028)], 10)
            kit.plate([(-0.008, 0.02), (0.008, 0.02), (0.02, 0.06), (0.02, 0.25), (-0.02, 0.262), (-0.02, 0.06)], 0.007, 0.002)
    kit.wood("darkwood", 1.4)
    kit.box((-0.02, 0.4, wall - 0.075), (0.9, 0.022, 0.11), 0.005)
    for x, tall in ((-0.38, 0.17), (-0.31, 0.2), (-0.25, 0.155)):
        with kit.at(x, 0.36, wall - 0.075):
            kit.use("steel", STEEL, wear=0.5)
            kit.box((0, 0.0, 0), (0.014, 0.11, 0.006), 0.0015)
            kit.wood("timber", 0.95)
            kit.lathe([(0.0095, 0.052), (0.013, 0.06), (0.0125, 0.09), (0.0155, tall - 0.045), (0.0145, tall - 0.02), (0, tall - 0.012)], 10)
    kit.use("cloth", (0.8, 0.7, 0.5), wear=0)
    for loop in range(4):
        kit.tube([(0.24 + math.sin(turn / 16 * math.tau) * (0.055 - loop * 0.002), 0.423 + loop * 0.013, wall - 0.075 + math.cos(turn / 16 * math.tau) * (0.05 - loop * 0.002)) for turn in range(16)], 0.0075, 6, is_loop=True)
    return {"backing": wall, "floor": False}


def draw_saw(kit, x, y, z):
    with kit.at(x, y, z, roll=-math.pi / 2 + 0.03):
        kit.use("steel", STEEL, wear=0.5)
        teeth = [(-0.33 + index * 0.011, -0.062 + 0.012 * index / 30 - (0.006 if index % 2 else 0)) for index in range(31)]
        with kit.at(-0.05, 0.0, 0):
            kit.plate([*teeth, (0.04, 0.05), (-0.33, -0.012)], 0.0032, 0)
        kit.wood("timber", 0.9)
        with kit.at(0.01, 0, 0):
            kit.plate([(-0.03, -0.045), (0.05, -0.062), (0.085, -0.05), (0.075, -0.028), (0.052, -0.024), (0.05, 0.02), (0.075, 0.026), (0.086, 0.05), (0.04, 0.062), (-0.02, 0.05)], 0.021, 0.006)


def draw_tongs(kit, x, y, z):
    kit.use("iron", FORGED, wear=0.6)
    with kit.at(x, y, z):
        for side in (-1, 1):
            kit.tube(curve([(side * 0.045, 0, 0), (side * 0.034, 0.2, 0), (side * 0.012, 0.36, side * 0.005), (-side * 0.012, 0.415, side * 0.005), (-side * 0.04, 0.46, 0), (-side * 0.03, 0.51, 0), (-side * 0.006, 0.545, 0)], 14), [0.0055] * 8 + [0.007] * 3 + [0.0085, 0.008, 0.007, 0.006], 7)
        kit.stud((0, 0.39, -0.011), (0, 0, -1), 0.013)


def workbench(kit):
    half, deep, high = 0.8, 0.33, 0.86
    lay_scrubbed(kit, (0, high - 0.04, 0), (half * 2, 0.08, deep * 2), 3, 0.9, gap=0.004, bevel=0.012, rough=0.004)
    for x in (-0.62, 0.62):
        for z in (-0.25, 0.25):
            kit.wood("timber", 0.85)
            kit.box((x, 0.39, z), (0.105, 0.78, 0.105), 0.013, rough=0.003)
        kit.wood("timber", 0.9)
        kit.box((x, 0.7, 0), (0.07, 0.13, 0.46), 0.01)
        kit.box((x, 0.17, 0), (0.07, 0.1, 0.46), 0.01)
        for z in (-0.25, 0.25):
            for y in (0.7, 0.17):
                drive_peg(kit, (x * 1.0 + (0.0525 if x > 0 else -0.0525), y, z), (1 if x > 0 else -1, 0, 0), 0.011)
    for z in (-0.25, 0.25):
        kit.wood("timber", 0.88)
        kit.box((0, 0.17, z), (1.2, 0.1, 0.05), 0.01, rough=0.003)
    lay_boards(kit, (0, 0.232, 0), (1.12, 0.024, 0.46), 4, 2, "timber", 0.92, bevel=0.005)
    draw_vise(kit, -0.52, high, -deep)
    draw_plane(kit, 0.1, high, 0.06)
    kit.wood("timber", 1.2)
    kit.box((0.36, high + 0.016, -0.08), (0.62, 0.032, 0.13), 0.004, turn=(0, 0.12, 0))
    kit.use("timber", (1.75, 1.65, 1.5), wear=0)
    with kit.upto(0):
        for index in range(9):
            with kit.at(kit.between(-0.35, 0.25), high + 0.0125, kit.between(-0.26, 0.16), yaw=kit.between(0, 6)):
                ribbon = [(math.sin(step / 9 * 5.4) * 0.0135 * (1 - step * 0.045), math.cos(step / 9 * 5.4) * 0.0125 * (1 - step * 0.045)) for step in range(10)]
                kit.sheet(9, 1, lambda u, v: (ribbon[round(u * 9)][0], ribbon[round(u * 9)][1], (v - 0.5) * 0.026 + u * 0.012))
                kit.sheet(9, 1, lambda u, v: (ribbon[round(9 - u * 9)][0] * 0.97, ribbon[round(9 - u * 9)][1] * 0.97, (v - 0.5) * 0.026 + (1 - u) * 0.012))
    with kit.at(0.42, 0.252, 0.02, yaw=0.12):
        draw_toolbox(kit)
    with kit.at(-0.17, high + 0.024, 0.2, yaw=1.9, pitch=math.pi / 2):
        draw_hammer(kit, 0.3, 0.12, 0.034)


def draw_vise(kit, x, top, front):
    kit.wood("timber", 0.8)
    kit.box((x, top - 0.17, front - 0.075), (0.34, 0.2, 0.055), 0.012, rough=0.003)
    for side in (-0.12, 0.12):
        kit.wood("timber", 0.85)
        with kit.at(x + side, top - 0.17, front, pitch=-math.pi / 2):
            kit.lathe([(0.017, -0.12), (0.017, 0.105), (0.034, 0.107), (0.036, 0.125), (0.034, 0.15), (0, 0.153)], 12)
        kit.tube([(x + side - 0.075, top - 0.17 + 0.02, front - 0.13), (x + side + 0.075, top - 0.17 - 0.02, front - 0.13)], 0.0085, 7)


def draw_plane(kit, x, y, z):
    """Рубанок."""
    with kit.at(x, y, z, yaw=-0.3):
        kit.wood("timber", 0.85)
        kit.box((0, 0.028, 0), (0.24, 0.056, 0.06), 0.006)
        kit.plate([(0.045, 0.054), (0.1, 0.054), (0.108, 0.085), (0.095, 0.115), (0.075, 0.112), (0.072, 0.08)], 0.02, 0.005)
        kit.use("steel", STEEL, wear=0.4)
        kit.box((0.012, 0.075, 0), (0.006, 0.085, 0.042), 0.001, turn=(0, 0, -0.7))
        kit.wood("darkwood", 1.4)
        kit.box((-0.004, 0.066, 0), (0.016, 0.055, 0.042), 0.003, turn=(0, 0, -0.55))


def draw_toolbox(kit):
    for z in (-0.11, 0.11):
        kit.wood("timber", 0.8)
        kit.box((0, 0.065, z), (0.42, 0.13, 0.016), 0.004)
    kit.wood("timber", 0.75)
    kit.box((0, 0.01, 0), (0.4, 0.016, 0.21), 0.003)
    for x in (-0.205, 0.205):
        kit.wood("timber", 0.82)
        with kit.at(x, 0, 0, yaw=math.pi / 2):
            kit.plate([(-0.118, 0), (0.118, 0), (0.118, 0.135), (0.035, 0.23), (-0.035, 0.23), (-0.118, 0.135)], 0.016, 0.004)
    kit.wood("timber", 0.95)
    kit.tube([(-0.215, 0.2, 0), (0.215, 0.2, 0)], 0.013, 9)
    kit.use("iron", FORGED, wear=0.5)
    for z, tilt in ((-0.04, 0.3), (0.03, -0.2), (0.065, 0.12)):
        kit.tube([(-0.14, 0.05, z), (0.12, 0.13, z + tilt * 0.1)], 0.009, 7)


def grindstone(kit):
    axis = 0.72
    for side in (-1, 1):
        for end in (-1, 1):
            kit.wood("timber", 0.9)
            with kit.at(side * 0.19, 0, 0, yaw=math.pi / 2):
                kit.plate([(end * 0.36, 0), (end * 0.44, 0), (end * 0.09, axis + 0.03), (end * 0.012, axis + 0.03)][::end], 0.062, 0.01, rough=0.002)
        kit.wood("timber", 0.85)
        kit.box((side * 0.19, axis + 0.045, 0), (0.078, 0.075, 0.24), 0.012)
        kit.box((side * 0.19, 0.3, 0), (0.052, 0.07, 0.62), 0.009)
        drive_peg(kit, (side * 0.229, axis + 0.045, 0.085), (side, 0, 0), 0.01)
        drive_peg(kit, (side * 0.229, axis + 0.045, -0.085), (side, 0, 0), 0.01)
    for z in (-0.27, 0.27):
        kit.wood("timber", 0.88)
        kit.box((0, 0.3, z), (0.46, 0.06, 0.05), 0.009)
    kit.wood("timber", 0.7)
    with kit.at(yaw=math.pi / 2):
        for x in (-0.108, 0.108):
            with kit.at(0, 0, x):
                kit.plate([(-0.26, 0.33), (0.26, 0.33), (0.31, 0.5), (-0.31, 0.5)], 0.02, 0.004)
    kit.wood("timber", 0.6)
    kit.box((0, 0.338, 0), (0.2, 0.02, 0.52), 0.004)
    for end in (-1, 1):
        kit.wood("timber", 0.7)
        kit.box((0, 0.418, end * 0.282), (0.2, 0.17, 0.02), 0.004, turn=(end * 0.27, 0, 0))
    kit.use("wax", (0.03, 0.046, 0.06), wear=0)
    kit.box((0, 0.452, 0), (0.196, 0.004, 0.57), 0, cuts=0)
    with kit.moving("wheel", (0, axis, 0), "x", 0):
        with kit.at(0, axis, 0, roll=math.pi / 2):
            kit.use("hewn", (1.1, 1.04, 0.92), wear=0.2)
            kit.lathe([(0.035, -0.052), (0.3, -0.055), (0.318, -0.045), (0.322, 0), (0.317, 0.045), (0.3, 0.055), (0.035, 0.052)], 34, wobble=0.008)
            bind_iron(kit)
            for side in (-1, 1):
                with kit.at(0, 0, 0, pitch=0 if side > 0 else math.pi):
                    kit.lathe([(0.075, 0.048), (0.075, 0.062), (0.05, 0.068), (0.018, 0.07)], 16)
            kit.tube([(0, -0.31, 0), (0, 0.27, 0)], 0.0165, 10)
        kit.tube(curve([(-0.27, axis, 0), (-0.305, axis - 0.01, 0), (-0.31, axis - 0.07, 0), (-0.31, axis - 0.18, 0)], 8), 0.0125, 8)
        kit.wood("timber", 0.9)
        with kit.at(-0.31, axis - 0.18, 0, roll=math.pi / 2):
            kit.lathe([(0, -0.012), (0.017, -0.01), (0.015, 0.01), (0.02, 0.06), (0.0185, 0.1), (0.014, 0.115), (0, 0.118)], 12)


def weapon_rack(kit):
    for x in (-0.64, 0.64):
        kit.wood("darkwood", 1.3)
        kit.box((x, 0.045, 0), (0.085, 0.09, 0.44), 0.014, rough=0.002)
        with kit.at(x, 0, 0):
            kit.box((0, 0.55, 0.06), (0.07, 0.96, 0.07), 0.011, rough=0.002)
        with kit.at(x, 1.03, 0.06):
            kit.lathe([(0.03, -0.002), (0.037, 0.006), (0.022, 0.018), (0.034, 0.04), (0.026, 0.065), (0, 0.076)], 12)
        with kit.at(x, 0, 0, yaw=math.pi / 2):
            kit.plate([(0.0, 0.08), (0.19, 0.08), (0.17, 0.12), (0.03, 0.34), (0.0, 0.34)], 0.045, 0.008)
    spots = (-0.5, -0.31, -0.13, 0.08, 0.29, 0.49)
    for y, z, deep in ((0.9, 0.0, 0.1), (0.155, -0.05, 0.2)):
        kit.wood("darkwood", 1.35)
        if y > 0.5:
            outline = [(-0.64, 0.06), (0.64, 0.06)] + [(0.64, -0.045)] + [spot for x in reversed(spots) for spot in ((x + 0.03, -0.045), (x + 0.021, 0.0), (x - 0.021, 0.0), (x - 0.03, -0.045))] + [(-0.64, -0.045)]
            with kit.at(0, y, 0.0, pitch=-math.pi / 2):
                kit.plate([(x, -z_) for x, z_ in outline], 0.04, 0.006, grain=0)
        else:
            kit.box((0, y, z), (1.24, 0.03, deep), 0.008)
            kit.box((0, y + 0.03, z - deep / 2 + 0.014), (1.24, 0.05, 0.028), 0.008)
    lean = 0.045
    with kit.at(-0.5, 0.172, -0.055, pitch=lean):
        draw_spear(kit, 1.72)
    with kit.at(-0.31, 0.172, -0.055, pitch=lean):
        draw_axe(kit, 1.02)
    with kit.at(-0.13, 1.16, -0.02, pitch=lean, roll=math.pi):
        draw_sword(kit, 0.86, 0.024)
    with kit.at(0.08, 1.12, -0.02, pitch=lean, roll=math.pi):
        draw_sword(kit, 0.74, 0.028)
    with kit.at(0.29, 0.172, -0.055, pitch=lean):
        draw_mace(kit, 0.92)
    with kit.at(0.49, 0.172, -0.055, pitch=lean):
        draw_spear(kit, 1.6)


def draw_spear(kit, long):
    draw_shaft(kit, long - 0.27, 0.0145, 0.9)
    kit.use("steel", STEEL, wear=0.4)
    with kit.at(0, long - 0.3, 0):
        kit.lathe([(0, 0), (0.0155, 0), (0.0185, 0.004), (0.0165, 0.05), (0.011, 0.085)], 10)
        draw_blade(kit, [(0, 0.066), (0.009, 0.07), (0.034, 0.12), (0.03, 0.18), (0.016, 0.26), (0, 0.31)], 0.011)


def draw_blade(kit, half, thick):
    """Клинок із гранню посередині: чотири площини до лез."""
    for face in (1, -1):
        for side in (1, -1):
            kit.sheet(1, len(half) - 1, lambda u, v: (half[round(v * (len(half) - 1))][0] * side * (u if side * face < 0 else 1 - u), half[round(v * (len(half) - 1))][1], face * thick / 2 * (1 - (u if side * face < 0 else 1 - u))))


def draw_sword(kit, long, wide):
    """Руківʼя вгорі від 0 вниз не йде: клинок росте вздовж +Y від хрестовини."""
    kit.use("steel", (0.25, 0.25, 0.25), wear=0.2)
    draw_blade(kit, [(0, -0.004), (wide, 0.0), (wide * 0.95, long * 0.3), (wide * 0.85, long * 0.62), (wide * 0.7, long * 0.88), (0, long)], 0.009)
    bind_iron(kit, 0.4)
    kit.tube(curve([(-wide * 4, 0.012, 0), (-wide * 2, -0.004, 0), (0, -0.007, 0), (wide * 2, -0.004, 0), (wide * 4, 0.012, 0)], 8), [0.0085, 0.0075, 0.007, 0.008, 0.0105, 0.008, 0.007, 0.0075, 0.0085], 7)
    kit.use("leather", (0.16, 0.09, 0.06), wear=0.4)
    kit.tube([(0, -0.012, 0), (0, -0.05, 0), (0, -0.095, 0), (0, -0.12, 0)], [0.0115, 0.0135, 0.012, 0.0105], 9, flat=0.8)
    with kit.upto(0):
        for turn in range(6):
            kit.lathe([(0.009, -0.032 - turn * 0.0165), (0.0148, -0.029 - turn * 0.0165), (0.009, -0.026 - turn * 0.0165)], 9)
    bind_iron(kit, 0.4)
    with kit.at(0, -0.14, 0, pitch=math.pi / 2):
        kit.lathe([(0, -0.0115), (0.014, -0.0105), (0.0245, -0.004), (0.0245, 0.004), (0.014, 0.0105), (0, 0.0115)], 14)


def draw_axe(kit, long):
    draw_shaft(kit, long, 0.0155, 0.8)
    kit.use("iron", FORGED, wear=0.6)
    kit.box((0, long - 0.085, 0), (0.05, 0.1, 0.038), 0.007)
    kit.use("steel", STEEL, wear=0.5)
    kit.plate([(0.02, long - 0.125), (0.08, long - 0.15), (0.15, long - 0.25), (0.178, long - 0.15), (0.178, long - 0.04), (0.155, long + 0.04), (0.085, long - 0.02), (0.02, long - 0.045)], 0.013, 0.005)
    kit.plate([(-0.02, long - 0.065), (-0.075, long - 0.078), (-0.02, long - 0.105)], 0.02, 0.005)


def draw_mace(kit, long):
    draw_shaft(kit, long - 0.14, 0.015, 0.75)
    kit.use("iron", (0.31, 0.31, 0.30), wear=0.6)
    with kit.at(0, long - 0.17, 0):
        kit.lathe([(0.016, 0), (0.021, 0.004), (0.02, 0.022), (0.026, 0.035), (0.026, 0.135), (0.018, 0.15), (0.008, 0.166), (0, 0.17)], 12)
        for flange in range(6):
            with kit.at(yaw=flange / 6 * math.tau):
                kit.plate([(0.02, 0.03), (0.05, 0.05), (0.064, 0.085), (0.05, 0.12), (0.02, 0.138)], 0.009, 0.003)


MODELS = {"anvil": anvil, "toolRack": tool_rack, "workbench": workbench, "grindstone": grindstone, "weaponRack": weapon_rack}
