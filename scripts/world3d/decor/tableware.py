"""Посуд і їжа."""
import math

from mathutils import Vector, noise

from kit import curve
from parts import bind_iron, lay_boards

PEWTER = (0.17, 0.168, 0.16)
EARTHENWARE = (0.42, 0.22, 0.11)
CRUST, FLOUR, CRUMB = (0.66, 0.31, 0.11), (1.0, 0.8, 0.56), (0.95, 0.72, 0.42)


def plates(kit):
    for index in range(4):
        with kit.at(kit.between(-0.006, 0.006) - 0.05, index * 0.0125, kit.between(-0.006, 0.006), yaw=index):
            clay = [part * kit.between(0.85, 1.1) for part in EARTHENWARE]
            # полива темніша на вінці, де вона стекла
            kit.use("bone", lambda spot, clay=clay: [part * (0.5 if math.hypot(spot.x, spot.z) > 0.12 else 1) for part in clay], wear=0)
            kit.lathe([(0, 0.0015), (0.064, 0.0015), (0.066, 0), (0.071, 0), (0.076, 0.003), (0.094, 0.0115), (0.118, 0.0165), (0.128, 0.0195), (0.1295, 0.0207), (0.1275, 0.0212), (0.118, 0.0187), (0.1165, 0.0184), (0.094, 0.0138), (0.076, 0.0058), (0, 0.0045)], 34, wobble=0.008)
    kit.wood("timber", 0.8)
    with kit.at(-0.05, 0.047, 0):
        kit.lathe([(0, 0.002), (0.034, 0), (0.04, 0.005), (0.062, 0.02), (0.079, 0.046), (0.0835, 0.066), (0.081, 0.07), (0.077, 0.066), (0.066, 0.038), (0.04, 0.016), (0, 0.012)], 24, wobble=0.012)
    kit.wood("timber", 0.95)
    with kit.at(0.125, 0.011, 0.02, yaw=0.35):
        kit.tube(curve([(0, 0, 0.12), (0, 0.004, 0.05), (0, 0.003, -0.03)], 8), [0.0062, 0.0058, 0.0055, 0.005, 0.005, 0.005, 0.0055, 0.006, 0.0065], 7, flat=0.8)
        kit.blob((0, -0.001, -0.055), (0.042, 0.016, 0.062), 2)
    kit.use("steel", (0.21, 0.21, 0.20), wear=0.2)
    with kit.at(0.17, 0.004, 0.0, yaw=0.22, pitch=math.pi / 2):
        kit.plate([(-0.0085, -0.11), (0.002, -0.11), (0.0095, -0.09), (0.0095, 0.02), (0.004, 0.024), (-0.0085, 0.024)], 0.0022, 0.0006)
    kit.wood("darkwood", 1.4)
    with kit.at(0.17, 0.006, 0.0, yaw=0.22):
        kit.box((0, 0, 0.066), (0.016, 0.012, 0.088), 0.004)


def draw_tankard(kit, high, radius, ale):
    staves = 12
    for index in range(staves):
        kit.wood("timber", 0.62, 0.2)
        middle, half = index / staves * math.tau, math.pi / staves - 0.012
        with kit.upto(0):
            kit.sheet(2, 3, lambda u, v: (math.sin(middle - (u - 0.5) * 2 * half) * (radius - 0.006 * v), v * high, math.cos(middle - (u - 0.5) * 2 * half) * (radius - 0.006 * v)), edge=0.007)
    kit.use("timber", (0.35, 0.33, 0.3), wear=0)
    with kit.upto(0):
        kit.lathe([(radius - 0.004, 0.001), (radius - 0.01, high * 0.97)], staves)
        kit.lathe([(radius - 0.011, high), (radius - 0.008, 0.02), (0, 0.02)], staves)
    with kit.since(1):
        kit.wood("timber", 0.62)
        kit.lathe([(radius, 0), (radius - 0.006, high), (radius - 0.011, high), (radius - 0.008, 0.02), (0, 0.02)], 20)
    if ale:
        kit.use("plaster", (1.15, 1.05, 0.85), wear=0, fine=9)
        kit.lathe([(radius - 0.009, high - 0.012), (radius - 0.012, high + 0.004), (radius * 0.6, high + 0.013), (0, high + 0.011)], 20, wobble=0.16)
    bind_iron(kit)
    for y in (0.16, 0.8):
        out = radius - 0.006 * y
        kit.lathe([(out - 0.002, high * y - 0.009), (out + 0.0028, high * y - 0.008), (out + 0.0028, high * y + 0.008), (out - 0.002, high * y + 0.009)], 20)
    kit.wood("timber", 0.7)
    kit.tube(curve([(radius - 0.004, high * 0.82, 0), (radius + 0.036, high * 0.85, 0), (radius + 0.05, high * 0.58, 0), (radius + 0.04, high * 0.26, 0), (radius - 0.002, high * 0.17, 0)], 14), 0.0085, 8)


def tankards(kit):
    """Недопитий ель, порожній кухоль і мокрий слід на стільниці."""
    kit.use("wax", (0.1, 0.055, 0.025), wear=0)
    for x, z, wide in ((-0.05, 0.105, 0.052), (0.02, 0.125, 0.026), (-0.115, 0.12, 0.014)):
        with kit.at(x, 0, z):
            kit.lathe([(wide, 0.0006), (wide * 0.93, 0.0022), (0, 0.0026)], 20, wobble=0.3)
    with kit.at(-0.075, 0, 0.03, yaw=2.4):
        draw_tankard(kit, 0.155, 0.052, True)
    with kit.at(0.07, 0, 0.055, yaw=-0.5):
        draw_tankard(kit, 0.14, 0.05, False)
    kit.use("steel", PEWTER, wear=0.4)
    with kit.at(0.015, 0, -0.075, yaw=-1.1):
        kit.lathe([(0, 0.003), (0.043, 0), (0.0465, 0.006), (0.041, 0.016), (0.04, 0.03), (0.047, 0.058), (0.047, 0.082), (0.038, 0.112), (0.037, 0.126), (0.041, 0.134)], 24)
        kit.lathe([(0.0425, 0.133), (0.0435, 0.138), (0.034, 0.146), (0.016, 0.153), (0.006, 0.157), (0.009, 0.164), (0.006, 0.171), (0, 0.173)], 20)
        kit.tube(curve([(0.038, 0.128, 0), (0.07, 0.124, 0), (0.079, 0.088, 0), (0.066, 0.05, 0), (0.044, 0.047, 0)], 12), 0.0052, 7, flat=1.5)
        kit.box((0.049, 0.14, 0), (0.026, 0.009, 0.013), 0.003)


def draw_bottle(kit, tint, profile, cork):
    kit.use("wax", tint, wear=0)
    radius, high = profile[-1]
    kit.lathe([*profile, (radius * 0.6, high - 0.003)], 20)
    kit.wood("timber", 0.9 if cork else 1.1)
    kit.lathe([(radius * 0.72, high - 0.004), (radius * 0.8, high + 0.014), (0, high + 0.016)], 10)
    if cork:
        kit.use("wax", (0.5, 0.06, 0.05), wear=0)
        kit.lathe([(radius * 1.12, high - 0.022), (radius * 1.2, high - 0.006), (radius * 0.98, high + 0.017), (0, high + 0.021)], 10, wobble=0.12)


def bottles(kit):
    green, brown, blue = (0.07, 0.13, 0.06), (0.2, 0.09, 0.035), (0.08, 0.13, 0.17)
    with kit.at(-0.085, 0, 0.025):
        draw_bottle(kit, green, [(0, 0.006), (0.036, 0), (0.0405, 0.006), (0.0415, 0.05), (0.041, 0.15), (0.034, 0.185), (0.018, 0.212), (0.014, 0.235), (0.0135, 0.27), (0.017, 0.274), (0.017, 0.284), (0.014, 0.287)], True)
    with kit.at(0.035, 0, 0.055):
        draw_bottle(kit, brown, [(0, 0.005), (0.043, 0), (0.054, 0.012), (0.062, 0.045), (0.058, 0.08), (0.038, 0.115), (0.019, 0.135), (0.016, 0.175), (0.0205, 0.18), (0.0205, 0.19), (0.016, 0.193)], False)
        kit.use("cloth", (0.75, 0.6, 0.38), wear=0)
        for y in (0.142, 0.149):
            kit.lathe([(0.016, y - 0.004), (0.0205, y), (0.016, y + 0.004)], 12)
    with kit.at(0.02, 0, -0.06):
        draw_bottle(kit, blue, [(0, 0.004), (0.027, 0), (0.031, 0.005), (0.032, 0.07), (0.029, 0.086), (0.013, 0.1), (0.011, 0.118), (0.0145, 0.121), (0.0145, 0.127), (0.011, 0.129)], False)
    with kit.at(0.135, 0.04, -0.02, yaw=0.5, pitch=math.pi / 2):
        draw_bottle(kit, green, [(0, 0.006 - 0.12), (0.035, -0.12), (0.0395, -0.114), (0.04, -0.06), (0.0395, 0.03), (0.033, 0.062), (0.0175, 0.09), (0.0135, 0.112), (0.013, 0.145), (0.0165, 0.149), (0.0165, 0.159), (0.0135, 0.162)], False)


def measure_slash(spot):
    """Наскільки точка в надрізі (0–1) і чи на піднятому краї за ним."""
    if spot.y < 0.008:
        return 0, 0
    top = min(1, (spot.y - 0.008) / 0.02)
    along = [spot.x - (index - 1.5) * 0.047 + spot.z * 0.55 for index in range(4)]
    return top * max(math.exp(-((way / 0.0065) ** 2)) for way in along), top * max(math.exp(-(((way - 0.0125) / 0.0045) ** 2)) for way in along)


def draw_loaf(kit):
    def carve(spot):
        cut, lip = measure_slash(spot)
        return lip * 0.004 - cut * 0.0085 + noise.noise(spot * 60) * 0.0022 + noise.noise(spot * 150) * 0.0009

    def bake(spot):
        """Скоринка: темна зверху й на краях надрізів, борошно лежить плямами між ними."""
        cut, lip = measure_slash(spot)
        burnt = (1 - 0.35 * max(0, spot.y / 0.05)) * (1 + 0.45 * noise.noise(spot * 28)) * (1 - 0.5 * cut) * (1 - 0.4 * lip)
        flour = max(0, min(1, (noise.noise(spot * 34 + Vector((9, 2, 5))) + 0.1) * 2.6)) * max(0, min(1, spot.y / 0.022)) * (1 - cut) * (1 - lip) * 0.75
        return [crust * burnt * (1 - flour) + white * flour for crust, white in zip(CRUST, FLOUR)]

    with kit.at(0.06, 0.066, 0.045, yaw=0.16):
        kit.use("hewn", bake, wear=0, fine=5)
        kit.blob((0, 0, 0), (0.25, 0.1, 0.13), 4, 2.5, 0.05, 2.2, carve=carve)


def draw_slices(kit):
    loaf = [(math.cos(turn) * 0.042 + (0.006 if math.sin(turn) > 0 else 0), math.sin(turn) * 0.058) for turn in (step / 18 * math.tau for step in range(18))]
    for index in range(2):
        with kit.at(-0.105 - index * 0.034, 0.03 + index * 0.012, 0.052 - index * 0.008, yaw=-0.15 - index * 0.12, roll=math.pi / 2 - 0.42 - index * 0.1), kit.at(yaw=math.pi / 2):
            kit.use("hewn", CRUST, wear=0, fine=5)
            kit.plate(loaf, 0.014, 0.0025)
            kit.use("plaster", CRUMB, wear=0, fine=9)
            for side in (-1, 1):
                with kit.at(0, 0, side * 0.0062):
                    kit.plate([(x * 0.9, y * 0.91) for x, y in loaf], 0.0036, 0)


def bread_board(kit):
    outline = [(-0.21, -0.13), (0.21, -0.13), (0.225, -0.115), (0.225, 0.115), (0.21, 0.13), (-0.2, 0.13), (-0.222, 0.11), (-0.228, 0.045), (-0.26, 0.036), (-0.315, 0.034), (-0.335, 0.02), (-0.335, -0.02), (-0.315, -0.034), (-0.26, -0.036), (-0.228, -0.045), (-0.222, -0.11)]
    kit.wood("timber", 0.85)
    with kit.at(0, 0.012, 0, pitch=-math.pi / 2):
        kit.plate(outline, 0.024, 0.006, rough=0.001)
    draw_loaf(kit)
    draw_slices(kit)
    kit.use("wax", (0.78, 0.47, 0.13), wear=0)
    wedge = [(0, 0), *((math.cos(turn) * 0.13, math.sin(turn) * 0.13) for turn in (0.0, 0.15, 0.3, 0.45, 0.6, 0.75))]
    with kit.at(0.02, 0.052, -0.045, yaw=0.12, pitch=-math.pi / 2):
        kit.plate(wedge[:1] + [(x, y) for x, y in wedge[1:]], 0.056, 0.003)
        kit.use("wax", (0.42, 0.15, 0.05), wear=0)
        kit.strap([(math.cos(turn) * 0.13, math.sin(turn) * 0.13, 0) for turn in (0.0, 0.15, 0.3, 0.45, 0.6, 0.75)], (0, 0, -1), 0.056, 0.004)
        kit.use("wax", (0.5, 0.28, 0.07), wear=0)
        with kit.upto(0):
            for x, y, radius in ((0.07, 0.02, 0.009), (0.1, 0.045, 0.006), (0.09, 0.066, 0.0075), (0.05, 0.03, 0.005)):
                kit.stud((x, y, 0.027), (0, 0, 1), radius, 0.0022)
    kit.use("steel", (0.21, 0.21, 0.20), wear=0.2)
    with kit.at(-0.1, 0.0265, -0.075, yaw=1.75, pitch=math.pi / 2):
        kit.plate([(-0.014, -0.13), (-0.004, -0.137), (0.012, -0.1), (0.015, 0.0), (0.006, 0.004), (-0.014, 0.004)], 0.0026, 0.0007)
    kit.wood("darkwood", 1.4)
    with kit.at(-0.1, 0.031, -0.075, yaw=1.75):
        kit.box((0, 0, 0.055), (0.023, 0.017, 0.105), 0.005, taper=(1.12, 1.1))
        kit.use("gold", (0.7, 0.6, 0.45), wear=0)
        for z in (0.03, 0.075):
            kit.stud((0, 0.0085, z), (0, 1, 0), 0.0035)


def draw_pan(kit, radius, depth, metal, tint, handle):
    """Посудина дном до стіни, висить за ручку: вісь лягає вздовж Z, ручка вгору."""
    kit.use(metal, tint, wear=0.6)
    with kit.at(0, -handle - radius, 0, pitch=-math.pi / 2):
        kit.lathe([(0, 0), (radius * 0.8, 0), (radius * 0.86, 0.005), (radius, depth), (radius + 0.004, depth + 0.002), (radius - 0.003, depth + 0.003), (radius * 0.83, 0.008), (0, 0.006)], 28)
    kit.use("iron", (0.31, 0.30, 0.28), wear=0.5)
    grip = [(-0.011, 0), (0.011, 0), (0.0085, handle * 0.25), (0.0115, handle * 0.8), (0.015, handle * 0.95), (0.012, handle + 0.012), (0, handle + 0.018), (-0.012, handle + 0.012), (-0.015, handle * 0.95), (-0.0115, handle * 0.8), (-0.0085, handle * 0.25)]
    with kit.at(0, -handle - 0.004, -depth + 0.006, pitch=0.06):
        kit.plate(grip, 0.0055, 0.0015, grain=1)


def pans(kit):
    wall, rail = 0.09, 0.62
    lay_boards(kit, (0, rail, wall - 0.014), (0.95, 0.09, 0.028), 1, 1, "darkwood", 1.4, bevel=0.008)
    bind_iron(kit)
    kit.tube([(-0.44, rail - 0.01, wall - 0.075), (0.44, rail - 0.01, wall - 0.075)], 0.0072, 8)
    for x in (-0.4, 0, 0.4):
        kit.tube(curve([(x, rail + 0.02, wall - 0.028), (x, rail + 0.018, wall - 0.062), (x, rail - 0.01, wall - 0.075)], 6), 0.0065, 6)
        kit.box((x, rail + 0.01, wall - 0.03), (0.024, 0.06, 0.006), 0.002)
    for x, radius, depth, metal, tint, handle in ((-0.31, 0.125, 0.045, "iron", (0.2, 0.195, 0.185), 0.2), (-0.045, 0.09, 0.095, "gold", (0.75, 0.42, 0.36), 0.15), (0.165, 0.07, 0.075, "gold", (0.66, 0.35, 0.29), 0.13)):
        with kit.at(x, rail - 0.055, wall - 0.012, roll=kit.between(-0.05, 0.05)):
            draw_pan(kit, radius, depth, metal, tint, handle)
        draw_hook(kit, x, rail, wall)
    kit.use("iron", (0.32, 0.31, 0.29), wear=0.5)
    for x, kind in ((0.305, 0), (0.395, 1)):
        with kit.at(x, rail - 0.05, wall - 0.05, roll=kit.between(-0.04, 0.04)):
            kit.tube([(0, 0, 0), (0, -0.2, 0.0), (0, -0.33, 0.008)], [0.0055, 0.0045, 0.006], 7, flat=0.7)
            if kind:
                with kit.at(0, -0.375, 0.01, pitch=-math.pi / 2):
                    kit.lathe([(0, -0.002), (0.045, 0.0), (0.052, 0.006), (0.048, 0.008), (0, 0.004)], 18)
            else:
                with kit.at(0, -0.345, -0.012):
                    kit.lathe([(0, -0.036), (0.022, -0.03), (0.037, -0.012), (0.041, 0.008), (0.0385, 0.008), (0.034, -0.01), (0.02, -0.025), (0, -0.03)], 16)
        draw_hook(kit, x, rail, wall)
        kit.use("iron", (0.32, 0.31, 0.29), wear=0.5)
    return {"backing": wall, "floor": False}


def draw_hook(kit, x, rail, wall):
    bind_iron(kit)
    kit.tube(curve([(x, rail + 0.004, wall - 0.068), (x, rail + 0.002, wall - 0.083), (x, rail - 0.03, wall - 0.079), (x, rail - 0.054, wall - 0.062), (x, rail - 0.058, wall - 0.042), (x, rail - 0.045, wall - 0.036)], 10), 0.0032, 5)


MODELS = {"plates": plates, "tankards": tankards, "bottles": bottles, "breadBoard": bread_board, "pans": pans}
