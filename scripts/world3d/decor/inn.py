"""Шинок: шинквас, барильця на козлах, корчаги."""
import math

from kit import curve
from furniture import lay_scrubbed
from parts import bind_iron, drive_peg, lay_boards
from storage import barrel, draw_barrel_head
from tableware import draw_tankard


def counter(kit):
    half, high, front, back = 1.2, 1.06, -0.27, 0.27
    lay_scrubbed(kit, (0, high - 0.03, 0), (half * 2, 0.06, 0.66), 2, 1.7, gap=0.003, bevel=0.014, rough=0.004)
    for x in (-1.12, -0.38, 0.38, 1.12):
        kit.wood("darkwood", 1.3)
        kit.box((x, (high - 0.06) / 2, front), (0.1, high - 0.06, 0.1), 0.013, rough=0.003)
        for y in (0.2, 0.92):
            drive_peg(kit, (x, y, front - 0.05), (0, 0, -1), 0.011)
    for x in (-0.75, 0, 0.75):
        lay_boards(kit, (x, 0.55, front + 0.012), (0.64, 0.74, 0.024), 4, 0, "timber", 0.82, gap=0.004, bevel=0.005, rough=0.002)
        for y in (0.14, 0.95):
            kit.wood("darkwood", 1.25)
            kit.box((x, y, front), (0.645, 0.09, 0.066), 0.01, rough=0.002)
    for x in (-1.14, 1.14):
        lay_boards(kit, (x, 0.54, 0.02), (0.03, 0.9, 0.5), 3, 2, "timber", 0.86, gap=0.003, bevel=0.005, rough=0.002)
    for x in (-1.12, 0, 1.12):
        kit.wood("timber", 0.8)
        kit.box((x, (high - 0.06) / 2, back), (0.075, high - 0.06, 0.075), 0.01)
    for y in (0.12, 0.56):
        lay_boards(kit, (0, y, 0.02), (2.22, 0.026, 0.5), 3, 2, "timber", 0.9, bevel=0.005)
    # підніжка, об яку гріються чоботи
    for x in (-0.98, 0, 0.98):
        bind_iron(kit)
        kit.tube(curve([(x, 0.13, front - 0.04), (x, 0.1, front - 0.09), (x, 0.13, front - 0.115)], 5), 0.0095, 7)
    kit.wood("timber", 0.95)
    kit.tube([(-1.16, 0.152, front - 0.115), (1.16, 0.152, front - 0.115)], 0.021, 9)
    for x, z, yaw in ((-0.9, 0.05, 0.4), (-0.77, 0.12, 2.0), (-0.68, 0.0, 4.1), (-0.5, 0.1, 1.2)):
        with kit.at(x, 0.574, z, yaw=yaw):
            draw_tankard(kit, 0.14, 0.05, False)
    with kit.at(0.92, high + 0.001, -0.12, yaw=-0.7):
        draw_tankard(kit, 0.15, 0.052, True)
    draw_rag(kit, 0.45, high, -0.18)


def draw_rag(kit, x, y, z):
    """Ганчірка, кинута через край шинкваса."""
    def spot(u, v):
        along = v * 0.42
        fold = 0.007 * math.sin(u * 15) + 0.004 * math.sin(u * 7 + v * 9)
        flat = min(along, 0.15)
        drop = max(0, along - 0.15)
        return (0.5 - u) * 0.27 * (1 - 0.22 * v), y + 0.011 + fold * (1 - v * 0.4) - drop, z - flat - (0.014 + fold if drop else 0)

    kit.use("cloth", (0.52, 0.42, 0.3), wear=0)
    with kit.at(x, 0, 0):
        kit.sheet(12, 9, spot, edge=0.005)


def keg_rack(kit):
    for z in (-0.2, 0.2):
        kit.wood("darkwood", 1.3)
        kit.box((0, 0.3, z), (1.5, 0.1, 0.085), 0.013, rough=0.003)
        for x in (-0.62, 0.62):
            kit.wood("timber", 0.82)
            kit.box((x, 0.125, z), (0.1, 0.25, 0.085), 0.012, rough=0.002)
        for x in (-0.68, -0.055, 0.055, 0.68):
            kit.wood("timber", 0.78)
            lean = 1 if x in (-0.68, 0.055) else -1
            with kit.at(x, 0.35, z):
                kit.plate([(-0.05 * lean, 0), (0.06 * lean, 0), (-0.05 * lean, 0.09)][::lean], 0.07, 0.006)
    for x in (-0.62, 0.62):
        kit.wood("timber", 0.85)
        kit.box((x, 0.12, 0), (0.07, 0.08, 0.42), 0.01)
    for x, y, tap in ((-0.365, 0.575, True), (0.365, 0.575, True), (0.0, 0.94, False)):
        with kit.at(x, y, 0, roll=kit.between(-0.12, 0.12)):
            with kit.at(0, 0, 0.32, pitch=-math.pi / 2), kit.at(yaw=math.pi, scale=0.67):
                barrel(kit)
                draw_barrel_head(kit, 0.262, 0.03)
            if tap:
                draw_tap(kit, -0.29)
    kit.wood("timber", 0.7)
    with kit.at(-0.365, 0, -0.41):
        kit.lathe([(0.105, 0), (0.12, 0.09), (0.108, 0.09), (0.098, 0.014), (0, 0.014)], 14)


def draw_tap(kit, front):
    kit.wood("darkwood", 1.5)
    with kit.at(0, -0.115, front, pitch=-math.pi / 2):
        kit.lathe([(0.02, 0), (0.026, 0.006), (0.019, 0.02), (0.016, 0.05), (0.024, 0.06), (0.024, 0.095), (0.014, 0.105), (0, 0.107)], 11)
    kit.wood("timber", 1.15)
    with kit.at(0, -0.115, front - 0.078):
        kit.lathe([(0.0085, -0.05), (0.0105, -0.048), (0.0105, 0.03), (0.018, 0.036), (0.02, 0.05), (0, 0.058)], 9)


CLAY = (0.5, 0.25, 0.13)


def draw_jar(kit, high, belly, tone, neck):
    kit.use("bone", tuple(part * tone for part in CLAY), wear=0)
    kit.lathe([(0, 0.004), (belly * 0.52, 0), (belly * 0.56, 0.012), (belly * 0.7, high * 0.14), (belly * 0.92, high * 0.36), (belly, high * 0.55), (belly * 0.97, high * 0.68), (belly * 0.82, high * 0.82), (neck * 1.06, high * 0.91), (neck, high * 0.935), (neck * 1.02, high * 0.96), (neck * 1.16, high * 0.975), (neck * 1.18, high * 0.992), (neck * 1.08, high), (neck * 0.92, high * 0.985), (neck * 0.86, high * 0.93), (0, high * 0.86)], 30, wobble=0.014)
    with kit.upto(1):
        kit.use("bone", tuple(part * tone * 0.6 for part in CLAY), wear=0)
        for up in (0.665, 0.69):
            radius = belly * (0.972 if up < 0.68 else 0.962)
            kit.lathe([(radius - 0.004, high * up - 0.007), (radius + 0.004, high * up), (radius - 0.004, high * up + 0.007)], 30)
    kit.use("bone", tuple(part * tone * 1.05 for part in CLAY), wear=0)
    for side in (-1, 1):
        kit.tube(curve([(side * neck * 1.0, high * 0.93, 0), (side * belly * 0.86, high * 0.94, 0), (side * belly * 1.03, high * 0.84, 0), (side * belly * 0.93, high * 0.71, 0)], 9), [0.017, 0.016, 0.015, 0.0145, 0.014, 0.0145, 0.015, 0.017, 0.02, 0.024], 8, flat=0.7)


def clay_jars(kit):
    with kit.at(-0.24, 0, 0.09, yaw=0.3):
        draw_jar(kit, 0.78, 0.25, 1.0, 0.135)
        kit.wood("timber", 0.9)
        with kit.at(0, 0.778, 0, roll=0.02):
            kit.lathe([(0.162, 0), (0.166, 0.004), (0.166, 0.022), (0.16, 0.027), (0, 0.027)], 20)
            kit.box((0, 0.038, 0), (0.15, 0.024, 0.034), 0.007)
    with kit.at(0.25, 0, 0.13, yaw=-0.7):
        draw_jar(kit, 0.64, 0.225, 0.8, 0.12)
        draw_cloth_cap(kit, 0.64, 0.142)
    with kit.at(0.05, 0, -0.24, yaw=1.4):
        draw_jar(kit, 0.46, 0.175, 1.2, 0.1)


def draw_cloth_cap(kit, high, radius):
    """Горловину завʼязали полотном."""
    kit.use("cloth", (0.62, 0.52, 0.38), wear=0)

    def spot(u, v):
        turn = -u * math.tau
        ruffle = math.sin(turn * 11) * 0.5 + math.sin(turn * 7 + 1) * 0.5
        reach = radius * (v * 2.2 if v < 0.45 else 1.0 + (0.02 if v < 0.75 else 0.02 + (v - 0.75) * (1.0 + 0.35 * ruffle)))
        return math.sin(turn) * reach, high + 0.012 - (0 if v < 0.45 else (v - 0.45) * 0.13) - 0.006 * (v < 0.3), math.cos(turn) * reach

    kit.sheet(44, 9, lambda u, v: spot(u, 1 - v), edge=0.003)
    draw = [(math.sin(step / 24 * math.tau) * radius * 1.045, high - 0.026, math.cos(step / 24 * math.tau) * radius * 1.045) for step in range(24)]
    kit.use("cloth", (0.4, 0.28, 0.15), wear=0)
    for lift in (0, 0.008):
        kit.tube([(x, y + lift, z) for x, y, z in draw], 0.0045, 5, is_loop=True)


MODELS = {"counter": counter, "kegRack": keg_rack, "clayJars": clay_jars}
