"""Соляна копальня: вагонетка, кайла, мішки солі."""
import math

from kit import curve
from parts import bind_iron, clip_outline, lay_boards
from storage import BURLAP, draw_sack
from tools import FORGED, STEEL, draw_shaft

SALT = (0.8, 0.76, 0.73)


def draw_wheel(kit, side):
    kit.use("iron", FORGED, wear=0.7)
    with kit.at(roll=-side * math.pi / 2):
        kit.lathe([(0.045, -0.03), (0.182, -0.03), (0.186, -0.024), (0.184, -0.016), (0.162, -0.012), (0.158, 0.026), (0.14, 0.028), (0.128, 0.01), (0.06, 0.006), (0.052, 0.036), (0.03, 0.046), (0, 0.047)], 28)
        with kit.upto(1):
            for spoke in range(5):
                with kit.at(yaw=spoke / 5 * math.tau):
                    kit.box((0, 0.012, 0.094), (0.026, 0.018, 0.08), 0.004)


def mine_cart(kit):
    low, high, lean, long = 0.36, 0.92, 0.24, 1.22
    for z in (-0.36, 0.36):
        for side in (-1, 1):
            with kit.at(side * 0.33, 0.186, z):
                draw_wheel(kit, side)
        bind_iron(kit)
        kit.tube([(-0.33, 0.186, z), (0.33, 0.186, z)], 0.019, 9)
    for x in (-0.22, 0.22):
        kit.wood("darkwood", 1.25)
        kit.box((x, 0.285, 0), (0.09, 0.12, 1.4), 0.012, rough=0.003)
        for z in (-0.36, 0.36):
            bind_iron(kit)
            kit.box((x, 0.2, z), (0.075, 0.09, 0.1), 0.008)
    for z in (-0.6, 0.0, 0.6):
        kit.wood("darkwood", 1.2)
        kit.box((0, 0.335, z), (0.62, 0.05, 0.09), 0.009)
    tall = (high - low) / math.cos(lean)
    for side in (-1, 1):
        with kit.at(side * 0.29, low, 0, roll=-side * lean):
            lay_boards(kit, (0, tall / 2, 0), (0.034, tall, long), 3, 1, "timber", 0.85, gap=0.004, bevel=0.007, rough=0.003)
            for z in (-0.42, 0.42):
                bind_iron(kit)
                kit.box((side * 0.02, tall / 2, z), (0.008, tall + 0.01, 0.055), 0.002)
                for y in (0.07, 0.28, 0.5):
                    kit.stud((side * 0.024, y, z), (side, 0, 0), 0.011)
    top = 0.29 + (high - low) * math.tan(lean)
    for end in (-1, 1):
        with kit.at(0, 0, end * (long / 2 + 0.018)):
            shape = [(-0.3, low - 0.01), (0.3, low - 0.01), (top + 0.012, high + 0.005), (-top - 0.012, high + 0.005)]
            for left, right in ((-0.6, -0.2), (-0.2, 0.015), (0.015, 0.21), (0.21, 0.6)):
                kit.wood("timber", 0.8)
                kit.plate(clip_outline(shape, left + 0.002, right - 0.002), 0.036, 0.007, grain=1, rough=0.002)
            bind_iron(kit)
            for y in (low + 0.08, high - 0.07):
                reach = 0.29 + (y - low) * math.tan(lean)
                kit.box((0, y, end * 0.021), (reach * 2 + 0.03, 0.05, 0.008), 0.002)
                for x in (-0.24, -0.08, 0.08, 0.24):
                    kit.stud((x, y, end * 0.025), (0, 0, end), 0.01)
    bind_iron(kit, 0.3)
    for side in (-1, 1):
        kit.box((side * top, high + 0.014, 0), (0.062, 0.02, long + 0.09), 0.004)
        kit.box((0, high + 0.014, side * (long / 2 + 0.018)), (top * 2 + 0.05, 0.019, 0.058), 0.004)
    kit.tube(curve([(-0.24, 0.62, 0.65), (-0.24, 0.86, 0.71), (-0.22, 0.97, 0.77), (0, 0.985, 0.78), (0.22, 0.97, 0.77), (0.24, 0.86, 0.71), (0.24, 0.62, 0.65)], 24), 0.0145, 8)
    kit.tube(curve([(0, 0.3, -0.68), (0, 0.3, -0.77), (0, 0.345, -0.8), (0, 0.37, -0.765)], 8), 0.0145, 8)
    draw_salt_heap(kit, top - 0.04, long / 2 - 0.02, high - 0.05)


def draw_salt_heap(kit, half, deep, y):
    kit.use("salt", SALT, wear=0.2)
    kit.blob((0, y - 0.05, 0), (half * 2.02, 0.3, deep * 2.04), 3, power=3.2, rough=0.16, frequency=3.2)
    for index in range(17):
        turn, out = index * 2.4, math.sqrt(index / 17)
        size, tone = kit.between(0.13, 0.27) * (1.15 - out * 0.4), kit.between(0.82, 1.1)
        kit.use("salt", tuple(part * tone for part in SALT), wear=0.5)
        with kit.at(math.sin(turn) * out * (half - 0.1), y + 0.1 - out * 0.05 + kit.between(-0.02, 0.03), math.cos(turn) * out * (deep - 0.12), yaw=kit.between(0, 3), pitch=kit.between(-0.6, 0.6), roll=kit.between(-0.5, 0.5)):
            kit.box((0, 0, 0), (size, size * kit.between(0.55, 0.8), size * kit.between(0.65, 0.95)), size * 0.17, cuts=1, rough=size * 0.09, taper=(0.72, 0.8))


def draw_pick(kit, long):
    draw_shaft(kit, long, 0.0185, 0.88)
    kit.use("iron", FORGED, wear=0.7)
    with kit.at(0, long - 0.045, 0):
        kit.box((0, 0, 0), (0.075, 0.07, 0.05), 0.01)
        kit.tube(curve([(-0.31, -0.085, 0), (-0.17, -0.018, 0), (0, 0.004, 0), (0.17, -0.014, 0), (0.29, -0.07, 0)], 12), [0.003, 0.0085, 0.012, 0.015, 0.018, 0.021, 0.024, 0.021, 0.0185, 0.018, 0.0175, 0.017, 0.016], 8, flat=0.8)


def draw_shovel(kit, long):
    draw_shaft(kit, long, 0.0175, 0.95)
    kit.wood("timber", 0.9)
    kit.box((0, -0.008, 0), (0.13, 0.03, 0.03), 0.009)
    kit.use("steel", STEEL, wear=0.7)

    def spot(u, v):
        x = (u - 0.5) * 2
        half = 0.118 * (1 - max(0, v - 0.45) ** 2 * 2.1)
        return x * half, long - 0.06 + v * 0.31, 0.028 * x * x + 0.05 * v * v - 0.02 * math.exp(-((x / 0.18) ** 2)) * (1 - v)

    kit.sheet(8, 7, spot, edge=0.0035)
    with kit.at(0, 0, 0.0035):
        kit.sheet(8, 7, lambda u, v: spot(1 - u, v))
    kit.use("iron", FORGED, wear=0.6)
    with kit.at(0, long - 0.15, 0):
        kit.lathe([(0.0195, 0), (0.0225, 0.003), (0.0225, 0.1), (0.015, 0.16)], 9)


def pickaxes(kit):
    """Стоять під стіною z = backing так, як їх кинула зміна."""
    wall = 0.17
    with kit.at(-0.22, 0.0, -0.13, pitch=0.24, roll=0.1):
        draw_pick(kit, 0.98)
    with kit.at(0.12, 0.0, -0.17, pitch=0.24, roll=-0.09):
        draw_pick(kit, 0.9)
    with kit.at(0.36, 0.02, -0.1, pitch=0.185, roll=-0.05):
        draw_shovel(kit, 0.95)
    # відколота брила під руків'ями
    for index in range(6):
        size, tone = kit.between(0.05, 0.13), kit.between(0.85, 1.1)
        kit.use("salt", tuple(part * tone for part in SALT), wear=0.4)
        kit.box((-0.38 + index * 0.13 + kit.between(-0.03, 0.03), size * 0.28, 0.06 + kit.between(-0.05, 0.03)), (size, size * 0.62, size * 0.8), size * 0.17, cuts=1, rough=size * 0.08, taper=(0.75, 0.8), turn=(kit.between(-0.15, 0.15), kit.between(0, 3), 0))
    return {"backing": wall}


def salt_sacks(kit):
    with kit.at(-0.36, 0, 0.12, yaw=0.3, roll=0.03):
        draw_sack(kit, 0.72, 0.25, 0.84)
    with kit.at(0.16, 0, 0.2, yaw=-0.5, roll=-0.04):
        draw_sack(kit, 0.68, 0.24, 0.86)
    with kit.at(0.52, 0.17, -0.02, yaw=0.12, pitch=-math.pi / 2, roll=0.3), kit.at(0, -0.3, 0):
        draw_sack(kit, 0.66, 0.225, 0.74)
    draw_open_sack(kit, -0.06, -0.27)


def draw_open_sack(kit, x, z):
    with kit.at(x, 0, z, yaw=0.8):
        kit.use("cloth", tuple(part * 1.08 for part in BURLAP), wear=0.2)
        kit.lathe([(0, 0.004), (0.17, 0), (0.205, 0.025), (0.222, 0.12), (0.215, 0.24), (0.2, 0.31), (0.212, 0.325), (0.238, 0.322), (0.246, 0.345), (0.236, 0.372), (0.212, 0.378), (0.194, 0.366), (0.186, 0.33), (0.18, 0.28)], 28, wobble=0.13, squash=0.9)
        kit.use("salt", tuple(part * 1.1 for part in SALT), wear=0)
        kit.lathe([(0.2, 0.318), (0.16, 0.336), (0.1, 0.372), (0.04, 0.396), (0, 0.4)], 22, wobble=0.12, squash=0.9)
        with kit.upto(1):
            for index in range(9):
                size = kit.between(0.02, 0.045)
                kit.box((math.sin(index * 2.4) * 0.028 * math.sqrt(index), 0.396 - index * 0.006, math.cos(index * 2.4) * 0.028 * math.sqrt(index)), (size, size * 0.8, size), size * 0.18, cuts=0, turn=(index * 0.7, index * 1.3, 0))
        with kit.at(0.06, 0.385, 0.03, yaw=2.2, pitch=-0.5):
            kit.wood("timber", 0.9)
            kit.lathe([(0.0, -0.036), (0.03, -0.03), (0.046, 0), (0.05, 0.03), (0.045, 0.03), (0.038, 0), (0, -0.022)], 14)
            kit.tube([(0, 0.0, -0.044), (0, 0.045, -0.12), (0, 0.075, -0.19)], [0.0095, 0.0085, 0.0105], 8)


MODELS = {"mineCart": mine_cart, "pickaxes": pickaxes, "saltSacks": salt_sacks}
