"""Підземелля: саркофаг, клітка, колодки, труна, урна, пожертви."""
import math

from kit import curve
from parts import bind_iron, clip_outline, draw_candle, drive_peg, lay_boards, mirror

STONE = (0.92, 0.9, 0.87)


def sarcophagus(kit):
    kit.use("hewn", STONE, wear=0.35)
    kit.box((0, 0.06, 0), (1.06, 0.12, 2.24), 0.02, rough=0.004)
    kit.box((0, 0.15, 0), (0.96, 0.06, 2.12), 0.022)
    kit.use("hewn", tuple(part * 0.95 for part in STONE), wear=0.3)
    kit.box((0, 0.45, 0), (0.86, 0.56, 2.02), 0.01, rough=0.002)
    kit.use("hewn", STONE, wear=0.35)
    for z in (-1, 1):
        for x in (-1, 1):
            kit.box((x * 0.42, 0.45, z * 1.0), (0.12, 0.56, 0.12), 0.014)
    for x in (-1, 1):
        with kit.at(x * 0.43, 0.215, 0, yaw=-x * math.pi / 2):
            for index in range(5):
                with kit.at(-0.748 + index * 0.374, 0, -0.013):
                    draw_arch(kit, 0.27, 0.43, 0.034)
    for z in (-1, 1):
        with kit.at(0, 0.215, z * 1.01, yaw=0 if z < 0 else math.pi):
            for side in (-0.165, 0.165):
                with kit.at(side, 0, -0.013):
                    draw_arch(kit, 0.25, 0.43, 0.034)
    kit.use("hewn", STONE, wear=0.4)
    kit.box((0, 0.755, 0), (1.0, 0.05, 2.16), 0.016)
    with kit.moving("lid", (0, 0.78, 0), "y", 0.35):
        kit.use("hewn", tuple(part * 1.03 for part in STONE), wear=0.45)
        kit.box((0, 0.815, 0), (1.06, 0.07, 2.22), 0.014, rough=0.003)
        kit.plate(mirror([(0.47, 0.835), (0.47, 0.874), (0.17, 0.926)]), 2.06, 0.01, rough=0.002)
        draw_effigy_cross(kit)


def draw_arch(kit, wide, high, depth):
    """Сліпа аркада: два стовпчики й півколо з клинців."""
    half, spring = wide / 2, high - wide / 2 - 0.012
    for side in (-1, 1):
        kit.box((side * half, spring / 2, 0), (0.042, spring, depth), kit.pick(0.006, 0, 0))
        kit.box((side * half, spring, -0.004), (0.06, 0.032, depth + 0.008), kit.pick(0.006, 0, 0))
    parts = kit.pick(7, 5, 3)
    for index in range(7):
        if index >= parts:
            break
        start, end = index / parts * math.pi, (index + 1) / parts * math.pi
        inner, outer = half - 0.021, half + 0.021
        kit.plate([(math.cos(start) * inner, spring + math.sin(start) * inner), (math.cos(start) * outer, spring + math.sin(start) * outer), (math.cos(end) * outer, spring + math.sin(end) * outer), (math.cos(end) * inner, spring + math.sin(end) * inner)], depth, kit.pick(0.004, 0, 0))


def draw_effigy_cross(kit):
    """Меч лежить рельєфом на гладкому полі кришки: клинок із ребром, гарда, руківʼя — знак воїна без жодного письма."""
    kit.use("hewn", STONE, wear=0.35)
    with kit.at(0, 0.926, 0, pitch=-math.pi / 2):
        kit.plate(mirror([(0, -0.82), (0.036, -0.7), (0.052, 0.33)]), 0.036, 0.012)
        kit.plate(mirror([(0, -0.74), (0.012, -0.66), (0.018, 0.33)]), 0.052, 0.01)
        kit.plate([(-0.12, 0.32), (0.12, 0.32), (0.12, 0.385), (-0.12, 0.385)], 0.056, 0.012)
        kit.plate([(-0.024, 0.36), (0.024, 0.36), (0.024, 0.62), (-0.024, 0.62)], 0.044, 0.012)
        kit.plate([(math.cos(turn / 14 * math.tau) * 0.054, 0.65 + math.sin(turn / 14 * math.tau) * 0.054) for turn in range(14)], 0.056, 0.014)


def cage(kit):
    half, high = 0.44, 1.86
    kit.use("iron", (0.21, 0.20, 0.19), wear=0.5)
    lay_boards(kit, (0, 0.075, 0), (0.86, 0.035, 0.86), 5, 0, "timber", 0.7, bevel=0.005, rough=0.003)
    for y in (0.045, 0.96, high):
        for face in range(4):
            with kit.at(yaw=face * math.pi / 2):
                bind_iron(kit, 0.29)
                kit.box((0, y, -half), (half * 2 + 0.05, 0.055, 0.016), 0.003)
    for face in range(4):
        with kit.at(yaw=face * math.pi / 2):
            bind_iron(kit, 0.26)
            kit.box((half, high / 2, -half), (0.042, high, 0.042), 0.007)
            for index in range(5):
                if face == 0 and index in (1, 2, 3):
                    continue
                x = -half + (index + 1) * half / 3
                kit.tube([(x, 0.04, -half), (x, high, -half)], 0.0125, 7, caps=False)
                for y in (0.045, 0.96, high):
                    kit.stud((x, y, -half - 0.008), (0, 0, -1), 0.012)
    for side in range(4):
        with kit.at(yaw=side * math.pi / 2 + math.pi / 4):
            bind_iron(kit, 0.26)
            kit.tube(curve([(0, high - 0.02, -half * 1.4), (0, high + 0.08, -half * 1.2), (0, high + 0.14, -half * 0.6), (0, high + 0.165, 0)], 9), 0.0125, 7)
    kit.lathe([(0, high + 0.14), (0.04, high + 0.145), (0.045, high + 0.17), (0.02, high + 0.185), (0, high + 0.19)], 12)
    kit.tube([(math.sin(turn / 12 * math.tau) * 0.045, high + 0.23 + math.cos(turn / 12 * math.tau) * 0.045, 0) for turn in range(12)], 0.011, 7, is_loop=True)
    draw_cage_door(kit, half)
    kit.use("thatch", (0.9, 0.75, 0.5), wear=0)
    with kit.upto(1):
        for _ in range(26):
            x, z, turn = kit.between(-0.34, 0.34), kit.between(-0.3, 0.34), kit.between(0, math.pi)
            long = kit.between(0.08, 0.17)
            kit.tube([(x - math.cos(turn) * long, 0.098, z - math.sin(turn) * long), (x, 0.108, z), (x + math.cos(turn) * long, 0.097, z + math.sin(turn) * long)], 0.0038, 4)


def draw_cage_door(kit, half):
    wide, low, high = half * 4 / 3 - 0.03, 0.09, 1.8
    left = -wide / 2
    with kit.moving("door", (left, 0, -half - 0.006), "y", 1.9):
        bind_iron(kit, 0.31)
        for x in (left + 0.014, -left - 0.014):
            kit.box((x, (low + high) / 2, -half - 0.006), (0.03, high - low, 0.02), 0.004)
        for y in (low + 0.016, 0.9, 1.04, high - 0.016):
            kit.box((0, y, -half - 0.006), (wide, 0.034, 0.018), 0.004)
        for index in range(3):
            x = left + wide * (index + 1) / 4
            kit.tube([(x, low + 0.01, -half - 0.006), (x, high - 0.01, -half - 0.006)], 0.0115, 7)
        for y in (0.3, 1.6):
            kit.tube([(left - 0.006, y - 0.05, -half - 0.02), (left - 0.006, y + 0.05, -half - 0.02)], 0.0135, 8)
            kit.strap([(left - 0.004, y, -half - 0.017), (left + 0.14, y, -half - 0.017)], (0, 1, 0), 0.036, 0.005)
        bind_iron(kit, 0.39)
        kit.box((-left - 0.05, 0.97, -half - 0.022), (0.11, 0.15, 0.034), 0.006)
        kit.use("iron", (0.08, 0.08, 0.08), wear=0)
        with kit.upto(1):
            kit.box((-left - 0.05, 0.955, -half - 0.0392), (0.009, 0.034, 0.001), 0, cuts=0)
            kit.stud((-left - 0.05, 0.977, -half - 0.039), (0, 0, -1), 0.009, 0.001)


def stocks(kit):
    for x in (-0.66, 0.66):
        kit.wood("timber", 0.78)
        kit.box((x, 0.76, 0), (0.13, 1.52, 0.13), 0.016, rough=0.004)
        kit.box((x, 0.05, 0), (0.15, 0.1, 0.78), 0.016, rough=0.003)
        for side in (-1, 1):
            kit.wood("timber", 0.82)
            with kit.at(x, 0, 0, yaw=math.pi / 2):
                kit.plate([(side * 0.06, 0.09), (side * 0.33, 0.09), (side * 0.33, 0.13), (side * 0.06, 0.47)][::side], 0.07, 0.01, rough=0.002)
        drive_peg(kit, (x, 1.12, -0.065), (0, 0, -1), 0.014)
    kit.wood("timber", 0.85)
    kit.box((0, 0.42, 0), (1.2, 0.12, 0.07), 0.012, rough=0.003)
    middle, neck, wrist = 1.18, 0.085, 0.045
    holes = ((-0.36, wrist), (0, neck), (0.36, wrist))
    kit.wood("timber", 0.95)
    kit.plate(notched(0.59, middle, middle - 0.2, holes, -1), 0.062, 0.009, rough=0.002)
    with kit.moving("yoke", (0.59, middle, 0), "z", -0.75):
        kit.wood("timber", 0.98)
        kit.plate(notched(0.59, middle + 0.003, middle + 0.19, holes, 1), 0.062, 0.009, rough=0.002)
        bind_iron(kit)
        for x in (-0.52, 0.53):
            kit.strap([(x, middle + 0.02, -0.031), (x, middle + 0.19, -0.031), (x, middle + 0.19, 0.031), (x, middle + 0.02, 0.031)], (-1, 0, 0), 0.045, 0.005)
            for y in (0.05, 0.15):
                kit.stud((x, middle + y, -0.035), (0, 0, -1), 0.0085)
    bind_iron(kit)
    for x in (-0.52, 0.53):
        kit.strap([(x, middle - 0.19, -0.031), (x, middle - 0.012, -0.031)], (-1, 0, 0), 0.045, 0.005)
        for y in (-0.05, -0.15):
            kit.stud((x, middle + y, -0.035), (0, 0, -1), 0.0085)
    kit.use("iron", (0.42, 0.41, 0.37), wear=0.5)
    kit.box((-0.52, middle - 0.045, -0.052), (0.062, 0.062, 0.026), 0.006)
    kit.tube(curve([(-0.542, middle - 0.02, -0.052), (-0.542, middle + 0.02, -0.052), (-0.52, middle + 0.038, -0.052), (-0.498, middle + 0.02, -0.052), (-0.498, middle - 0.02, -0.052)], 10), 0.0055, 7)


def notched(half, inner, outer, holes, side):
    """Половина колодки: півкруглі виїмки вздовж краю, де сходяться дошки."""
    edge = [(-half, inner)]
    for x, radius in holes:
        edge += [(x - math.cos(turn / 8 * math.pi) * radius, inner + side * math.sin(turn / 8 * math.pi) * radius) for turn in range(9)]
    outline = [*edge, (half, inner), (half, outer), (-half, outer)]
    return outline if side > 0 else outline[::-1]


def coffin(kit):
    shape = [(-0.19, -0.93), (0.19, -0.93), (0.33, 0.46), (0.22, 0.93), (-0.22, 0.93), (-0.33, 0.46)]
    for (ax, az), (bx, bz) in zip(shape, [*shape[1:], shape[0]]):
        long, turn = math.dist((ax, az), (bx, bz)), math.atan2(-(bz - az), bx - ax)
        with kit.at((ax + bx) / 2, 0, (az + bz) / 2, yaw=turn):
            kit.wood("timber", 0.68)
            kit.box((0, 0.21, 0.012), (long + 0.012, 0.36, 0.024), 0.005, rough=0.002)
            kit.wood("timber", 0.6)
            kit.box((0, 0.025, 0.002), (long + 0.03, 0.05, 0.04), 0.008)
    for side in (-1, 1):
        for z in (-0.5, 0.1):
            x = 0.19 + (z + 0.93) / 1.39 * 0.14
            bind_iron(kit)
            kit.box((side * (x + 0.002), 0.23, z), (0.008, 0.05, 0.15), 0.002)
            kit.tube(curve([(side * (x + 0.004), 0.235, z - 0.055), (side * (x + 0.026), 0.2, z - 0.05), (side * (x + 0.028), 0.19, z), (side * (x + 0.026), 0.2, z + 0.05), (side * (x + 0.004), 0.235, z + 0.055)], 10), 0.0062, 7)
    kit.use("timber", (0.2, 0.19, 0.18), wear=0)
    with kit.at(0, 0.05, 0, pitch=math.pi / 2):
        kit.plate([(x * 0.97, z * 0.97) for x, z in shape], 0.01, 0)
    with kit.moving("lid", (0, 0.39, 0), "y", 0.4):
        for step, (grow, y, thick) in enumerate(((1.06, 0.402, 0.024), (0.86, 0.424, 0.022))):
            cut = [(x * grow, z * (1.02 if step == 0 else 0.93)) for x, z in shape]
            for left, right in ((-0.4, -0.115), (-0.115, 0.105), (0.105, 0.4)):
                kit.wood("timber", 0.74 + step * 0.06)
                with kit.at(0, y, 0, pitch=math.pi / 2):
                    kit.plate(clip_outline(cut, left + 0.0015, right - 0.0015), thick, 0.005, grain=1, rough=0.0015)
        kit.use("iron", (0.31, 0.30, 0.27), wear=0.4)
        for x, z in shape:
            kit.stud((x * 0.97, 0.414, z * 0.985), (0, 1, 0), 0.0105)
        for x, z in ((0.262, -0.25), (-0.262, -0.25)):
            kit.stud((x, 0.414, z), (0, 1, 0), 0.0105)


def urn(kit):
    clay, band = (0.5, 0.36, 0.27), (0.16, 0.13, 0.12)
    kit.use("wax", clay, wear=0)
    kit.lathe([(0, 0.004), (0.078, 0), (0.088, 0.008), (0.086, 0.024), (0.064, 0.045), (0.062, 0.058), (0.09, 0.1), (0.14, 0.18), (0.166, 0.26), (0.168, 0.325)], 28, wobble=0.008)
    kit.use("wax", band, wear=0)
    kit.lathe([(0.168, 0.308), (0.1705, 0.312), (0.1695, 0.348), (0.166, 0.352)], 28, wobble=0.008)
    kit.use("wax", clay, wear=0)
    kit.lathe([(0.167, 0.335), (0.1665, 0.35), (0.15, 0.395), (0.12, 0.425), (0.092, 0.44), (0.086, 0.458), (0.09, 0.475), (0.108, 0.49), (0.108, 0.498), (0.09, 0.5), (0.08, 0.495)], 28, wobble=0.008)
    kit.use("wax", tuple(part * 0.8 for part in clay), wear=0)
    for y, radius in ((0.2, 0.1475), (0.215, 0.153), (0.4, 0.1475)):
        with kit.upto(1):
            kit.lathe([(radius - 0.003, y - 0.004), (radius + 0.0025, y), (radius - 0.004, y + 0.004)], 28)
    with kit.moving("lid", (0, 0.5, 0), "z", 0.0):
        kit.use("wax", clay, wear=0)
        kit.lathe([(0.094, 0.5), (0.1, 0.504), (0.097, 0.514), (0.076, 0.532), (0.045, 0.55), (0.022, 0.56), (0.016, 0.57), (0.024, 0.582), (0.028, 0.598), (0.02, 0.614), (0.008, 0.622), (0, 0.623)], 24, wobble=0.008)
    for side in (-1, 1):
        kit.use("wax", clay, wear=0)
        kit.tube(curve([(side * 0.148, 0.39, 0), (side * 0.19, 0.42, 0), (side * 0.215, 0.38, 0), (side * 0.2, 0.31, 0), (side * 0.164, 0.275, 0)], 14), 0.0115, 9)


BONE = (0.72, 0.62, 0.46)


def draw_skull(kit):
    """Череп лежить на зубах, обличчям до −Z."""
    kit.use("bone", BONE, wear=0.4)
    kit.blob((0, 0.092, 0.02), (0.142, 0.138, 0.178), 3, power=2.15, rough=0.04)
    kit.blob((0, 0.052, -0.052), (0.105, 0.088, 0.09), 2, power=2.6, rough=0.05)
    kit.box((0, 0.083, -0.079), (0.112, 0.017, 0.026), 0.006, bow=-0.008)
    for side in (-1, 1):
        kit.tube(curve([(side * 0.045, 0.053, -0.088), (side * 0.064, 0.054, -0.055), (side * 0.066, 0.063, -0.01)], 6), 0.0068, 6)
    kit.use("bone", (0.035, 0.028, 0.02), wear=0)
    for side in (-1, 1):
        kit.blob((side * 0.0265, 0.066, -0.0855), (0.037, 0.031, 0.03), 1, rough=0.1)
    with kit.upto(1), kit.at(0, 0.043, -0.0968):
        kit.plate([(-0.0085, -0.008), (0.0085, -0.008), (0.002, 0.014), (-0.002, 0.014)], 0.006, 0)
    kit.use("bone", tuple(part * 1.15 for part in BONE), wear=0.2)
    with kit.upto(0):
        for index in range(8):
            turn = (index - 3.5) * 0.24
            kit.box((math.sin(turn) * 0.05, 0.01, -0.043 - math.cos(turn) * 0.045), (0.0095, 0.022, 0.008), 0.0025, cuts=0, turn=(0, -turn, 0))


def draw_bowl(kit, radius, fill):
    clay = (0.3, 0.2, 0.13)
    kit.use("wax", clay, wear=0)
    kit.lathe([(0, 0.002), (radius * 0.42, 0), (radius * 0.46, 0.008), (radius * 0.78, radius * 0.28), (radius * 0.97, radius * 0.56), (radius, radius * 0.62), (radius * 0.96, radius * 0.64), (radius * 0.9, radius * 0.56), (radius * 0.7, radius * 0.3), (0, radius * 0.16)], 24, wobble=0.03)
    if fill == "grain":
        kit.use("thatch", (0.7, 0.48, 0.22), wear=0)
        kit.lathe([(radius * 0.86, radius * 0.5), (radius * 0.4, radius * 0.62), (0, radius * 0.68)], 20, wobble=0.1)
    else:
        for index in range(13):
            turn, out = index * 2.4, math.sqrt(index / 13) * radius * 0.62
            tone = kit.between(0.7, 1.2)
            kit.use(*(("gold", (0.5 * tone, 0.36 * tone, 0.14 * tone)) if index % 3 == 0 else ("copper", (0.34 * tone, 0.2 * tone, 0.12 * tone))), wear=0.4)
            with kit.at(math.sin(turn) * out, radius * 0.4 + 0.012 - out * 0.1, math.cos(turn) * out, pitch=kit.between(-0.5, 0.5), roll=kit.between(-0.5, 0.5)):
                kit.lathe([(0, -0.0016), (0.0125, -0.0016), (0.0135, 0), (0.0125, 0.0016), (0, 0.0016)], 10)


def offerings(kit):
    """Пожертви мертвим: черепи пращурів, миска зерна, миска монет і недогарки."""
    for x, z, yaw, size in ((-0.17, 0.09, 0.3, 1.0), (0.05, 0.13, -0.12, 1.08), (-0.035, -0.02, 0.85, 0.94)):
        with kit.at(x, 0, z, yaw=yaw, scale=size):
            draw_skull(kit)
    with kit.at(0.24, 0, 0.02):
        draw_bowl(kit, 0.092, "coins")
    with kit.at(-0.24, 0, -0.12, yaw=1):
        draw_bowl(kit, 0.082, "grain")
    for x, z, high in ((0.12, -0.13, 0.045), (0.16, -0.095, 0.075), (0.31, 0.15, 0.06), (-0.3, 0.12, 0.05)):
        kit.use("wax", (0.7, 0.62, 0.45), wear=0)
        with kit.at(x, 0, z):
            kit.lathe([(0.034, 0), (0.03, 0.004), (0.018, 0.007)], 14, wobble=0.35)
        draw_candle(kit, x, 0.002, z, 0.0125, high, 12, 4)


MODELS = {"offerings": offerings, "sarcophagus": sarcophagus, "cage": cage, "stocks": stocks, "coffin": coffin, "urn": urn}
