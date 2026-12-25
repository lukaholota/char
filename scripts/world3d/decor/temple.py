"""Храм: вівтар, чаша з водою, лава."""
import math

from parts import draw_candle, draw_pool, drive_peg, mirror

BRASS = (0.8, 0.68, 0.5)
OCHRE = (0.36, 0.235, 0.1)
STONE = (1.05, 1.0, 0.92)


def draw_pointed_panel(kit, wide, high, depth):
    """Заглиблена стрілчаста ніша: рамка з каменю навколо темнішого дзеркала."""
    half = wide / 2
    right = [(half, 0), (half, high * 0.52), *((half * (1 - share ** 1.6), high * (0.52 + 0.48 * math.sin(share * math.pi / 2))) for share in (0.25, 0.5, 0.75)), (0, high)]
    inner = mirror(right)
    outer = [(x * 1.0 + math.copysign(0.026, x) * (abs(x) > 1e-6), y + 0.032 * (y > 0.01) - 0.026 * (y < 0.01)) for x, y in inner]
    for (a, b), (c, d) in zip(zip(inner, [*inner[1:], inner[0]]), zip(outer, [*outer[1:], outer[0]])):
        kit.plate([a, c, d, b], depth, kit.pick(0.004, 0, 0))


def altar(kit):
    kit.use("hewn", STONE, wear=0.3)
    kit.box((0, 0.045, 0), (1.72, 0.09, 0.84), 0.014, rough=0.002)
    kit.box((0, 0.118, 0), (1.62, 0.056, 0.76), 0.018)
    kit.use("hewn", tuple(part * 0.96 for part in STONE), wear=0.25)
    kit.box((0, 0.51, 0), (1.48, 0.74, 0.62), 0.008)
    kit.use("hewn", STONE, wear=0.35)
    kit.box((0, 0.885, 0), (1.6, 0.05, 0.72), 0.02)
    kit.box((0, 0.945, 0), (1.78, 0.085, 0.86), 0.014, rough=0.002)
    for x in (-0.72, 0.72):
        for z in (-0.29, 0.29):
            with kit.at(x, 0.146, z):
                kit.lathe([(0, 0), (0.062, 0), (0.064, 0.03), (0.05, 0.05), (0.042, 0.075), (0.042, 0.57), (0.054, 0.6), (0.05, 0.62), (0.068, 0.68), (0.068, 0.714), (0, 0.714)], 14)
    for face in (0, 1):
        with kit.at(yaw=face * math.pi):
            for x in (-0.52, 0.52) if face == 0 else (-0.45, 0, 0.45):
                with kit.at(x, 0.24, -0.32):
                    kit.use("hewn", tuple(part * 1.06 for part in STONE), wear=0.35)
                    draw_pointed_panel(kit, 0.25, 0.5, 0.036)
    draw_altar_cloth(kit)
    for x, high in ((-0.62, 0.17), (-0.73, 0.1), (0.62, 0.14), (0.74, 0.19)):
        kit.use("gold", BRASS, wear=0.5)
        z = 0.1 if abs(x) < 0.7 else -0.06
        with kit.at(x, 0.988, z):
            kit.lathe([(0, 0), (0.045, 0), (0.05, 0.006), (0.032, 0.014), (0.015, 0.022), (0.013, 0.05), (0.021, 0.058), (0.032, 0.066), (0.034, 0.072), (0.016, 0.07), (0, 0.068)], 18)
        draw_candle(kit, x, 1.056, z, 0.0145, high)
    draw_chalice(kit, 0, 0.996, 0.12)


def draw_altar_cloth(kit):
    """Доріжка через вівтар: лежить на плиті, мʼяко огинає її край і звисає складками, що глибшають донизу."""
    half, top, edge, bend, rows = 0.33, 0.9905, -0.417, 0.017, 30

    def spot(u, v, lift=0.0):
        x, out = (0.5 - u) * 2, bend + lift
        if v < 0.3:
            return x * half, top + lift + 0.0012 * math.sin(v * 41 + x * 2), 0.4 + (edge - 0.4) * v / 0.3
        turn = min(1, (v - 0.3) / 0.14) * math.pi / 2
        fall = max(0, (v - 0.44) / 0.56)
        folds = (0.011 * (1 + math.sin(x * 10 + 0.6)) + 0.004 * (1 + math.sin(x * 23 + fall * 2))) * fall ** 0.6
        return x * half * (1 - 0.035 * fall), top - bend + math.cos(turn) * out - fall * 0.6 - 0.05 * fall ** 6 * (1 - abs(x)), edge - math.sin(turn) * out - folds

    kit.use("wool", (0.24, 0.05, 0.055), wear=0, dyed=True)
    kit.sheet(22, rows, spot, edge=0.006)
    kit.use("wool", OCHRE, wear=0, dyed=True)
    for low, high in ((0.03, 0.07), (0.93, 0.97)):
        kit.sheet(3, rows, lambda u, v: spot(low + (high - low) * u, v, 0.0022), edge=0.002)
    kit.sheet(22, 1, lambda u, v: spot(0.03 + 0.94 * u, 0.9 + 0.035 * v, 0.0026), edge=0.002)
    with kit.upto(1):
        for index in range(23):
            x, y, z = spot(0.02 + index / 22 * 0.96, 1)
            kit.tube([(x, y + 0.004, z), (x + kit.between(-0.003, 0.003), y - 0.045, z - 0.002)], [0.0035, 0.006], 5)


def draw_chalice(kit, x, y, z):
    kit.use("gold", BRASS, wear=0.5)
    with kit.at(x, y, z):
        kit.lathe([(0, 0.002), (0.058, 0), (0.063, 0.006), (0.052, 0.014), (0.024, 0.024), (0.012, 0.038), (0.011, 0.068), (0.02, 0.078), (0.021, 0.088), (0.011, 0.098), (0.014, 0.112), (0.042, 0.13), (0.058, 0.162), (0.062, 0.205), (0.065, 0.21), (0.061, 0.211), (0.054, 0.17), (0.036, 0.138), (0, 0.13)], 24)
        kit.use("wax", (0.16, 0.02, 0.03), wear=0)
        kit.lathe([(0.0565, 0.186), (0, 0.186)], 16)


def font(kit):
    kit.use("hewn", STONE, wear=0.35)
    for y, radius, high in ((0.04, 0.42, 0.08), (0.11, 0.34, 0.06)):
        with kit.at(yaw=math.pi / 8):
            kit.lathe([(0, y - high / 2), (radius, y - high / 2), (radius, y + high / 2 - 0.012), (radius - 0.013, y + high / 2), (0, y + high / 2)], 8, prism=True)
    with kit.at(yaw=math.pi / 8):
        kit.lathe([(0.24, 0.14), (0.24, 0.165), (0.2, 0.19), (0.165, 0.235), (0.155, 0.26), (0.155, 0.56), (0.17, 0.59), (0.215, 0.625)], 8, prism=True)
        kit.lathe([(0.2, 0.6), (0.27, 0.64), (0.345, 0.71), (0.37, 0.76), (0.37, 0.8), (0.4, 0.82), (0.4, 0.885), (0.388, 0.898), (0.328, 0.898), (0.315, 0.885), (0.3, 0.84), (0.2, 0.75), (0, 0.73)], 8, prism=True)
    for side in range(8):
        with kit.at(yaw=side / 8 * math.tau):
            kit.use("hewn", tuple(part * 1.05 for part in STONE), wear=0.35)
            with kit.at(0, 0.285, -0.146):
                draw_pointed_panel(kit, 0.056, 0.23, 0.022)
            with kit.upto(1), kit.at(math.sin(math.pi / 8) * 0.158, 0, -math.cos(math.pi / 8) * 0.158):
                kit.lathe([(0.017, 0.24), (0.017, 0.58)], 7)
            with kit.at(0, 0.855, -0.3705):
                kit.plate([(-0.03, 0), (0, -0.022), (0.03, 0), (0, 0.022)], 0.016, kit.pick(0.004, 0, 0))
    with kit.at(yaw=math.pi / 8):
        draw_pool(kit, 0.312, 0.862, 8)


def pew(kit):
    # дошки витерті й посвітлілі, рама темна: на темній підлозі храму лаву видно згори
    half = 0.88
    plank = lambda by: kit.use("timber", tuple(part * by * kit.between(0.93, 1.07) for part in (1.2, 1.48, 1.66)), wear=0.5)
    for x in (-half, half):
        kit.wood("darkwood", 1.3)
        with kit.at(x, 0, 0, yaw=math.pi / 2):
            kit.plate([(-0.27, 0), (0.26, 0), (0.26, 0.05), (0.235, 0.09), (0.235, 0.36), (0.262, 0.44), (0.262, 0.56), (0.24, 0.6), (0.2, 0.61), (0.15, 0.55), (0.05, 0.53), (-0.1, 0.6), (-0.185, 0.76), (-0.205, 0.9), (-0.235, 0.955), (-0.28, 0.965), (-0.315, 0.93), (-0.31, 0.88), (-0.285, 0.86), (-0.24, 0.42), (-0.24, 0.09), (-0.27, 0.05)], 0.055, 0.011, rough=0.002)
        with kit.at(x + math.copysign(0.029, x), 0.27, 0.0, yaw=math.pi / 2):
            kit.wood("darkwood", 1.45)
            draw_pointed_panel(kit, 0.17, 0.2, 0.014)
        for y, z in ((0.415, -0.12), (0.415, 0.1), (0.86, 0.255)):
            drive_peg(kit, (x + math.copysign(0.0275, x), y, z), (math.copysign(1, x), 0, 0), 0.009)
    plank(1.5)
    kit.box((0, 0.43, -0.02), (half * 2 - 0.05, 0.036, 0.43), 0.012, rough=0.002, turn=(0.03, 0, 0))
    kit.wood("darkwood", 1.25)
    kit.box((0, 0.36, -0.17), (half * 2 - 0.05, 0.1, 0.026), 0.007)
    kit.box((0, 0.13, 0.12), (half * 2 - 0.05, 0.08, 0.035), 0.008)
    tilt = 0.09
    with kit.at(0, 0.45, 0.205, pitch=tilt):
        for index in range(5):
            plank(1.7)
            kit.box((-0.688 + index * 0.344, 0.2, 0), (0.335, 0.36, 0.018), 0.004)
        for y in (0.03, 0.385):
            kit.wood("darkwood", 1.3)
            kit.box((0, y, 0), (half * 2 - 0.05, 0.075, 0.034), 0.009)
        for index in range(4):
            kit.wood("darkwood", 1.3)
            kit.box((-0.516 + index * 0.344, 0.21, 0), (0.05, 0.3, 0.03), 0.007)
        plank(1.5)
        kit.box((0, 0.44, 0), (half * 2 - 0.05, 0.045, 0.06), 0.015)


MODELS = {"altar": altar, "font": font, "pew": pew}
