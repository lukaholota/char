"""Кузня: міхи, залізні штаби, бочка зі стрілами."""
import math

from kit import curve
from parts import bind_iron, clip_outline, drive_peg, mirror
from storage import draw_tub
from tools import FORGED, draw_shaft

# залізо на продаж світліше за почорніле в роботі
SOLD = tuple(part * 1.8 for part in FORGED)

SHAPE = mirror([(0.075, 0), (0.12, 0.12), (0.2, 0.34), (0.29, 0.6), (0.335, 0.8), (0.335, 0.95), (0.29, 1.08), (0.19, 1.16), (0.07, 1.19)])


def follow(outline, share):
    at = share * len(outline)
    (ax, ay), (bx, by) = outline[int(at) % len(outline)], outline[(int(at) + 1) % len(outline)]
    return ax + (bx - ax) * (at % 1), ay + (by - ay) * (at % 1)


def bellows(kit):
    base, front, open_by = 0.56, -0.5, 0.3
    for x in (-0.3, 0.3):
        for z in (-0.2, 0.5):
            kit.wood("timber", 0.82)
            kit.box((x, base / 2 - 0.02, z), (0.085, base - 0.04, 0.085), 0.012, rough=0.003)
        kit.wood("timber", 0.86)
        kit.box((x, 0.16, 0.15), (0.055, 0.08, 0.68), 0.01, rough=0.002)
        for z in (-0.2, 0.5):
            drive_peg(kit, (x * 1.0 + math.copysign(0.0425, x), 0.16, z), (math.copysign(1, x), 0, 0), 0.011)
    for z in (-0.2, 0.5):
        kit.wood("timber", 0.88)
        kit.box((0, base - 0.05, z), (0.76, 0.075, 0.09), 0.012, rough=0.003)

    def lower(x, along):
        return x, base + 0.02, front + along

    def upper(x, along):
        return x, base + 0.055 + math.sin(open_by) * along, front + math.cos(open_by) * along

    for spot, pitch in ((lower, math.pi / 2), (upper, math.pi / 2 - open_by)):
        with kit.at(0, spot(0, 0)[1], front, pitch=pitch):
            for left, right in ((-0.4, -0.11), (-0.11, 0.115), (0.115, 0.4)):
                kit.wood("timber", 0.92)
                kit.plate(clip_outline(SHAPE, left + 0.001, right - 0.001), 0.034, 0.007, grain=1, rough=0.0015)

    def skin(u, v):
        x, along = follow(SHAPE, u)
        low, up = lower(x, along), upper(x, along)
        tuck = 1 - 0.085 * abs(math.sin(v * math.pi * 3)) * min(1, along * 1.6)
        middle = 0.62
        return x * tuck, low[1] + (up[1] - low[1]) * v, front + middle + ((low[2] + (up[2] - low[2]) * v) - front - middle) * tuck

    kit.use("leather", (0.2, 0.105, 0.06), wear=0.7)
    kit.sheet(len(SHAPE) * 2, 12, skin)
    kit.use("iron", (0.3, 0.27, 0.2), wear=0.4)
    for index in range(26):
        x, along = follow(SHAPE, (index + 0.5) / 26)
        if along < 0.1:
            continue
        for spot in (lower, upper):
            px, py, pz = spot(x * 1.005, 0.6 + (along - 0.6) * 1.005)
            kit.stud((px, py, pz), (x, 0, along - 0.6), 0.0085)
    bind_iron(kit)
    kit.box((0, base + 0.04, front - 0.02), (0.17, 0.1, 0.1), 0.012)
    with kit.at(0, base + 0.04, front - 0.05, pitch=-math.pi / 2):
        kit.lathe([(0.05, 0), (0.052, 0.015), (0.036, 0.05), (0.024, 0.24), (0.027, 0.245), (0.027, 0.27), (0.016, 0.27), (0.014, 0.2), (0, 0.19)], 14)
    draw_grip(kit, upper, open_by)


def draw_grip(kit, upper, open_by):
    """Руківʼя на верхній дошці й камінь, що сам притискає її донизу."""
    x, y, z = upper(0, 1.19)
    with kit.at(x, y, z, pitch=-open_by):
        kit.wood("timber", 0.9)
        kit.box((0, 0.012, 0.03), (0.085, 0.045, 0.22), 0.012)
        bind_iron(kit)
        kit.box((0, 0.012, -0.05), (0.1, 0.052, 0.024), 0.003)
        kit.wood("timber", 1.05)
        with kit.at(0, 0.012, 0.13, roll=math.pi / 2):
            kit.lathe([(0, -0.21), (0.016, -0.208), (0.02, -0.19), (0.0165, -0.12), (0.018, 0), (0.0165, 0.12), (0.02, 0.19), (0.016, 0.208), (0, 0.21)], 10)
    x, y, z = upper(-0.02, 0.76)
    with kit.at(x, y + 0.06, z, pitch=-open_by, yaw=0.4):
        kit.use("rock", (0.75, 0.73, 0.7), wear=0.3)
        kit.blob((0, 0, 0), (0.27, 0.11, 0.2), 3, power=3, rough=0.18, frequency=1.6)
        kit.use("cloth", (0.5, 0.36, 0.2), wear=0)
        kit.tube([(0.0 + math.cos(step / 14 * math.tau) * 0.058, math.sin(step / 14 * math.tau) * 0.06, 0.004 * math.sin(step)) for step in range(14)], 0.0075, 6, is_loop=True)


STONE_COURSE = 0.19
COAL_AT = (0.0, 0.8, -0.12)


def lay_stone(kit, low, high, dye=None):
    """Камінь між двома протилежними кутами; сусідні не зливаються ні тоном, ні краєм."""
    tone = kit.between(0.82, 1.16)
    base = (tone, tone * kit.between(0.95, 1.0), tone * kit.between(0.9, 0.97))
    center = [(a + b) / 2 for a, b in zip(low, high)]
    center[2] += kit.between(-0.006, 0.006)
    kit.use("hewn", (lambda spot: [part * dye([at + own for at, own in zip(center, spot)]) for part in base]) if dye else base, wear=0.35)
    kit.box(center, [b - a - 0.008 for a, b in zip(low, high)], 0.018, rough=0.005)


def lay_course(kit, y, cuts, front, back, high=STONE_COURSE, dye=None):
    for left, right in zip(cuts, cuts[1:]):
        lay_stone(kit, (left, y, front), (right, y + high, back), dye)


def grime(spot):
    """Кіптява на мурі: найгустіша довкола жару, угорі сторони й під ногами; чистого каменю біля горна немає."""
    x, y, z = spot
    heat = min(1, math.hypot(x * 0.8, y - 0.8, (z - COAL_AT[2]) * 0.8) / 0.85)
    return (0.4 + 0.28 * heat ** 1.5) * min(1, 0.72 + y)


def forge(kit):
    """Відкрите горно: жар видно спереду й згори, ковпак накриває лише задню половину."""
    half, front, back, top = 0.8, -0.55, 0.55, STONE_COURSE * 4
    for row in range(4):
        y, slip = row * STONE_COURSE, 0.08 if row % 2 else -0.06
        lay_course(kit, y, (-half, -0.4 + slip, slip, 0.42 + slip, half), 0, back, dye=grime)
        if row < 2:
            lay_course(kit, y, (-half, -0.52 + slip * 0.5, -0.27), front, 0, dye=grime)
            lay_course(kit, y, (0.27, 0.52 + slip * 0.5, half), front, 0, dye=grime)
        else:
            lay_course(kit, y, (-half, -0.4, 0.4, half) if row == 2 else (-half, -0.28, 0.24, half), front, 0, dye=grime)
    kit.use("rock", (0.1, 0.095, 0.09), wear=0)
    kit.blob((0, 0.02, -0.2), (0.5, 0.036, 0.5), 2, power=2, rough=0.12, frequency=4)
    draw_rim(kit, top, half, front)
    draw_coals(kit)
    draw_chimney(kit, half, back, top + 0.1)
    # дуття з міхів: сопло входить у бік горна
    for side in (-1, 1):
        bind_iron(kit, 0.34)
        with kit.at(side * half, 0.6, 0, roll=-side * math.pi / 2):
            kit.lathe([(0.1, -0.01), (0.1, 0.012), (0.062, 0.02), (0.056, 0.09), (0.04, 0.09), (0.036, 0.0)], 16)
    # штаба, лишена в жарі: кінець уже розпечений
    bind_iron(kit, 0.4)
    kit.beam((0.36, 0.93, -0.66), (0.2, 0.92, -0.34), 0.026, 0.026, bevel=0.004)
    kit.use("iron", (2.8, 0.8, 0.12), wear=0, glow=0.9)
    kit.beam((0.2, 0.92, -0.34), (0.12, 0.915, -0.17), 0.026, 0.026, bevel=0.004)


def draw_rim(kit, y, half, front):
    for left, right in ((-half - 0.03, -0.1), (-0.1, half + 0.03)):
        kit.use("ashlar", tuple(part * kit.between(0.95, 1.1) for part in (0.74, 0.7, 0.65)), wear=0.4)
        kit.box(((left + right) / 2, y + 0.05, front + 0.05), (right - left - 0.006, 0.1, 0.17), 0.018, rough=0.004)
    for side in (-1, 1):
        kit.use("ashlar", tuple(part * kit.between(0.95, 1.1) for part in (0.74, 0.7, 0.65)), wear=0.4)
        kit.box((side * 0.665, y + 0.05, -0.215), (0.33, 0.1, 0.354), 0.018, rough=0.004)


def draw_coals(kit):
    """Розжарена середина, що темніє до країв."""
    x, y, z = COAL_AT
    kit.use("rock", (0.07, 0.065, 0.065), wear=0)
    kit.blob((x, y - 0.03, z), (1.0, 0.17, 0.72), 3, power=3, rough=0.1, frequency=5)
    count = kit.pick(84, 50, 24)
    for index in range(count):
        out = math.sqrt((index + 0.5) / count)
        turn, heat = index * 2.4, out + kit.between(-0.12, 0.12)
        size = kit.between(0.045, 0.08) * kit.pick(1, 1.3, 1.8)
        look = ((0.1, 0.092, 0.088), 0.0) if heat > 0.62 or index % 3 == 1 else ((2.6, 0.62, 0.08), 0.75) if heat < 0.3 else ((1.5, 0.2, 0.03), 0.5)
        kit.use("rock", look[0], wear=0, glow=look[1])
        spot = (x + math.sin(turn) * out * 0.46, y + 0.075 * (1 - out * out) + kit.between(-0.004, 0.016), z + math.cos(turn) * out * 0.31)
        kit.box(spot, (size, size * 0.8, size * 0.9), size * 0.2, cuts=0, turn=(index * 0.7, index * 1.3, index * 0.4))


def draw_chimney(kit, half, back, y):
    def soot(spot):
        near = 0.1 + 0.32 * min(1, math.dist((spot[0], spot[1] * 0.6, spot[2]), (0, y * 0.6 + 0.12, 0.2)) / 0.75) ** 2
        return near * (1 - 0.75 * min(1, max(0, (spot[1] - y) / 0.6)))

    for row in range(4):
        low, slip = y - 0.1 + row * 0.2 if row else y - 0.1, 0.07 if row % 2 else -0.07
        lay_course(kit, low, (-0.6, -0.2 + slip, 0.2 + slip, 0.6), 0.34, back, 0.2, soot)
        for left, right in ((-half, -0.6), (0.6, half)):
            lay_course(kit, low, (left, right), 0.0 + abs(slip) * (row % 2), back, 0.2, soot)
    # розчин у боковинах: крізь порожні шви жар світив смугою на стіну
    kit.use("rock", (0.2, 0.185, 0.17), wear=0)
    for side in (-1, 1):
        kit.box((side * 0.7, y + 0.29, 0.31), (0.16, 0.78, 0.44), 0, cuts=0)
    brow, throat = y + 0.68, y + 1.32
    wide, near, slim, far = half + 0.04, -0.12, 0.25, 0.14
    low = ((-wide, near), (wide, near), (wide, back + 0.02), (-wide, back + 0.02))
    high = ((-slim, far), (slim, far), (slim, back), (-slim, back))
    for side in range(4):
        a, b, c, d = low[side], low[(side + 1) % 4], high[side], high[(side + 1) % 4]

        def spot(u, v, inset=0.0):
            share = v ** 0.82
            left, right = (a[0] + (c[0] - a[0]) * share, a[1] + (c[1] - a[1]) * share), (b[0] + (d[0] - b[0]) * share, b[1] + (d[1] - b[1]) * share)
            x, z = left[0] + (right[0] - left[0]) * u, left[1] + (right[1] - left[1]) * u
            return x * (1 - inset), brow + (throat - brow) * v, z + (back / 2 - z) * inset

        kit.use("iron", lambda at: [part * (0.3 + 0.7 * min(1, max(0, (at[1] - brow) / 0.4))) for part in (0.42, 0.39, 0.36)], wear=0.5)
        kit.sheet(4, 6, spot, edge=0.004)
        kit.use("iron", (0.05, 0.048, 0.045), wear=0)
        kit.sheet(4, 6, lambda u, v: spot(1 - u, v, 0.03))
        bind_iron(kit, 0.2)
        kit.beam(spot(0, 0), spot(1, 0), 0.05, 0.02, bevel=0.004)
        kit.beam(spot(0, 0), spot(0, 1), 0.03, 0.03, bevel=0.004)
        with kit.upto(1):
            for index in range(7):
                x, height, z = spot((index + 0.5) / 7, 0)
                kit.stud((x, height, z), ((b[1] - a[1]), 0, -(b[0] - a[0])), 0.011, 0.016)
    for row in range(2):
        lay_course(kit, throat - 0.02 + row * 0.18, (-0.27, 0.03 - row * 0.06, 0.27), 0.12, back, 0.18, grime)
    kit.use("rock", (0.05, 0.05, 0.05), wear=0)
    kit.box((0, throat + 0.336, 0.335), (0.3, 0.012, 0.2), 0, cuts=0)


def draw_bar(kit, center, long, wide, high, yaw=0.0):
    tone = kit.between(0.75, 1.3)
    rust = kit.between(0, 1)
    kit.use("iron", tuple(part * tone for part in (SOLD[0] * (1 + rust * 0.45), SOLD[1], SOLD[2] * (1 - rust * 0.3))), wear=0.6)
    kit.box(center, (long, high, wide), 0.004, rough=0.0015, turn=(0, yaw, 0))


def iron_stock(kit):
    for x in (-0.55, 0.5):
        kit.wood("timber", 0.78)
        with kit.at(x, 0.07, 0, pitch=math.pi / 2):
            kit.lathe([(0, -0.31), (0.066, -0.31), (0.072, -0.3), (0.07, 0), (0.073, 0.3), (0.066, 0.31), (0, 0.31)], 12, wobble=0.07)
    for index in range(7):
        z, long = -0.24 + index * 0.066 + kit.between(-0.006, 0.006), kit.between(1.25, 1.62)
        draw_bar(kit, (kit.between(-0.05, 0.05), 0.158, z), long, kit.between(0.032, 0.05), 0.03, kit.between(-0.025, 0.025))
    for index in range(4):
        draw_bar(kit, (kit.between(-0.08, 0.05), 0.189, -0.18 + index * 0.082), kit.between(1.05, 1.5), kit.between(0.03, 0.045), 0.03, kit.between(-0.06, 0.06))
    draw_bar(kit, (0.03, 0.221, -0.08), 1.3, 0.036, 0.03, 0.17)
    kit.use("iron", SOLD, wear=0.6)
    for x in (-0.33, 0.31):
        kit.tube([(x, 0.14 + 0.055 * math.sin(turn) + 0.035, -0.03 + 0.25 * math.cos(turn)) for turn in (step / 18 * math.tau for step in range(18))], 0.006, 5, is_loop=True)
    # зливки в кутку: частину вже забрали в роботу
    for layer, spots in enumerate(((-0.3, -0.15, 0.0, 0.15), (-0.22, -0.07, 0.08), (-0.14,))):
        for x in spots:
            tone = kit.between(0.8, 1.2)
            kit.use("iron", tuple(part * tone for part in SOLD), wear=0.7)
            with kit.at(x + 0.28, 0.03 + layer * 0.06, -0.44 + kit.between(-0.012, 0.012), yaw=kit.between(-0.06, 0.06)):
                kit.plate([(-0.066, -0.03), (0.066, -0.03), (0.05, 0.029), (-0.05, 0.029)], 0.26, 0.007)


def draw_arrow(kit, long, dye):
    kit.wood("timber", 1.2)
    kit.tube([(0, -long, 0), (0, 0, 0)], 0.0048, 5)
    kit.use("cloth", dye, wear=0.4)
    for side in range(3):
        with kit.at(yaw=side / 3 * math.tau):
            kit.plate([(0.003, -0.19), (0.022, -0.165), (0.024, -0.05), (0.003, -0.03)], 0.0016, 0)


def arrow_barrel(kit):
    high = 0.56
    draw_tub(kit, 0.2, 0.232, high, 16, ((0.1, 0.034), (0.5, 0.032), (0.9, 0.034)), by=0.8, thick=0.02)
    for index in range(25):
        turn, out = index * 2.4, math.sqrt((index + 0.4) / 25) * 0.17
        x, z, top = math.sin(turn) * out, math.cos(turn) * out, kit.between(0.72, 0.87)
        dye = ((0.6, 0.55, 0.46), (0.4, 0.06, 0.04), (0.2, 0.17, 0.14))[index * 7 % 5 % 3]
        with kit.at(x * 1.35, top, z * 1.35, roll=-x * 0.5, pitch=z * 0.5), kit.at(yaw=kit.between(0, 2)):
            draw_arrow(kit, top - 0.06, dye)
    with kit.at(-0.1, 0.06, 0.12, pitch=0.13, roll=0.08):
        draw_shaft(kit, 1.28, 0.016, 0.85)
    with kit.at(-0.02, 0.06, 0.14, pitch=0.1, roll=-0.13):
        draw_shaft(kit, 1.16, 0.0155, 1.0)


MODELS = {"forge": forge, "bellows": bellows, "ironStock": iron_stock, "arrowBarrel": arrow_barrel}
