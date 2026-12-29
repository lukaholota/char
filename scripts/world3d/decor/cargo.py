"""Вантаж і човен для сцен із 2D-мап. Окремий пакет: сцена без них нічого не довантажує."""
import math

import bmesh
from mathutils import Matrix

from kit import curve
from parts import bind_iron

SACKING = (0.058, 0.053, 0.05)
FRUIT = (0.35, 0.42, 0.05)
GRAIN = (0.46, 0.32, 0.13)
COAL = (0.034, 0.033, 0.036)
BLACK_ENAMEL = (0.039, 0.039, 0.038)
MOUTH, SACK_HIGH, SACK_LONG = 0.25, 0.47, 1.2
# Бік знизу вгору: [радіус, висота, сила складок]; основа ширша за середину, бо вміст осів.
SIDE = ((0.2, 0.0, 0.2), (0.285, 0.01, 0.5), (0.31, 0.055, 0.8), (0.296, 0.13, 1), (0.262, 0.215, 1), (0.238, 0.31, 1), (0.24, 0.4, 0.7))
# Підгин: [назовні, вгору] від лінії краю; перша точка ховається під ним, остання йде всередину.
HEM = ((0.004, -0.045), (0.034, -0.05), (0.046, -0.018), (0.034, 0.018), (0.006, 0.03), (-0.024, 0.014), (-0.03, -0.05))
DIPS = ((0.95, 0.034, 0.42), (2.55, 0.05, 0.36), (4.6, 0.04, 0.5))
# Великі складки: [кут угорі, кут унизу, пів ширини, висота гребеня, де найсильніша: 1 — під вушком, 0 — при дні].
FOLDS = ((0.12, 0.62, 0.24, 0.05, 1), (3.0, 2.5, 0.26, 0.052, 1), (1.75, 1.35, 0.27, 0.042, 0), (4.4, 4.95, 0.29, 0.046, 0))


def find_turn_gap(turn, other):
    return (turn - other + math.pi) % math.tau - math.pi


def find_fold(turn, high):
    """Гребінь із западиною поруч: на скільки метрів тканина відходить від рівного боку."""
    total = 0
    for top, low, wide, rise, home in FOLDS:
        off = find_turn_gap(turn, low + (top - low) * high) / (wide * (1.35 - 0.5 * high if home else 1.0 - 0.3 * high))
        total += rise * (0.35 + 0.65 * (high if home else 1 - high)) * (math.exp(-off * off) - 0.75 * math.exp(-((abs(off) - 1.7) / 0.8) ** 2))
    return total


def find_rim(turn):
    """Лінія краю: [радіус, висота]; у западинах вона нижча й вивернута назовні."""
    dip = sum(deep * math.exp(-(find_turn_gap(turn, at) / wide) ** 2) for at, deep, wide in DIPS)
    return MOUTH + dip * 0.35 + 0.008 * math.sin(turn * 2 + 0.7), SACK_HIGH + 0.012 - dip + 0.012 * math.cos(turn) ** 4


def find_sacking(turn, ring):
    rim, top = find_rim(turn)
    if ring < len(SIDE):
        radius, y, folded = SIDE[ring]
        share = y / SIDE[-1][1]
        return radius + (rim - MOUTH) * share + find_fold(turn, share) * folded + 0.012 * math.sin(turn + 0.8) * math.sin(share * math.pi), y * (1 + (top / SACK_HIGH - 1) * share)
    out, up = HEM[ring - len(SIDE)]
    thick = 1 + 0.2 * math.sin(turn * 3 + 0.4) + 0.1 * math.sin(turn * 5)
    return rim + out * thick + find_fold(turn, 1) * 0.4, top + up * thick


def find_sacking_tone(spot):
    """Гребені вибілені, западини брудні: на темній тканині самої тіні складкам замало."""
    if spot.y > SACK_HIGH - 0.075:
        return tuple(part * 1.3 for part in SACKING)
    fold = find_fold(math.atan2(spot.x, spot.z / SACK_LONG), max(0, spot.y / SIDE[-1][1]))
    return tuple(part * max(0.5, min(1.75, 1 + fold * 17)) for part in SACKING)


def draw_open_sack(kit):
    """Мішок, що осів, із підгорнутим нерівним краєм і двома вухами вздовж Z."""
    columns, count = kit.pick(52, 30, 12), len(SIDE) + len(HEM)
    rings = kit.pick(range(count), range(count), (0, 2, 4, 6, 8, 10, 13))
    mesh, uvs = bmesh.new(), {}
    spots = [[find_sacking(index / columns * math.tau, ring) for index in range(columns)] for ring in rings]
    grid = [[mesh.verts.new((math.sin(index / columns * math.tau) * radius, y, math.cos(index / columns * math.tau) * radius * SACK_LONG)) for index, (radius, y) in enumerate(row)] for row in spots]
    along = [0.0]
    for before, after in zip(spots, spots[1:]):
        along.append(along[-1] + math.dist(before[0], after[0]))
    for row in range(1, len(grid)):
        for index in range(columns):
            after = (index + 1) % columns
            left, right = (part / columns * math.tau * 0.3 for part in (index, index + 1))
            uvs[mesh.faces.new((grid[row - 1][index], grid[row - 1][after], grid[row][after], grid[row][index]))] = [(along[row - 1], left), (along[row - 1], right), (along[row], right), (along[row], left)]
    kit.use("cloth", find_sacking_tone, wear=0, fine=1.5)
    kit.emit(mesh, set(), lambda face: uvs[face], Matrix.Identity(4), smooth=78)
    for side, lean in ((-1, 0.04), (1, -0.055)):
        ear = [(lean * share * share, SACK_HIGH + 0.022 + 0.02 * share - 0.085 * share ** 3, side * (MOUTH * SACK_LONG - 0.01 + share * 0.115)) for share in (0, 0.3, 0.55, 0.8, 1)]
        kit.use("cloth", tuple(part * 1.3 for part in SACKING), wear=0, fine=1.5)
        kit.tube(ear, [0.012, 0.047, 0.036, 0.03, 0.012], 13, flat=0.72)


def draw_heap(kit, rise):
    kit.lathe([(MOUTH - 0.006, SACK_HIGH - 0.03), (MOUTH * 0.8, SACK_HIGH - 0.03 + rise * 0.45), (MOUTH * 0.45, SACK_HIGH - 0.03 + rise * 0.86), (MOUTH * 0.16, SACK_HIGH - 0.03 + rise), (0, SACK_HIGH - 0.03 + rise)], 24, wobble=0.05, squash=SACK_LONG, smooth=80)


def open_sack(kit):
    kit.dye = FRUIT
    draw_open_sack(kit)
    kit.use("wax", tuple(part * 0.22 for part in FRUIT), wear=0, dyed=True)
    draw_heap(kit, 0.02)
    for count, out, y in ((8, 0.183, 0.0), (5, 0.102, 0.045), (1, 0.0, 0.078)):
        for index in range(count):
            turn, tone, size = index / count * math.tau + out * 9 + kit.between(-0.09, 0.09), kit.between(0.78, 1.16), kit.between(1.3, 1.52)
            kit.use("wax", tuple(part * tone for part in FRUIT), wear=0, dyed=True)
            with kit.at(math.sin(turn) * out, SACK_HIGH + y + kit.between(-0.008, 0.008), math.cos(turn) * out * SACK_LONG, yaw=turn, pitch=kit.between(-0.7, 0.7), scale=size):
                # smooth: на середньому рівні 11 сторін, на далекому 5; без нього злам понад 42° дає плоскі грані
                kit.lathe([(0, -0.031), (0.018, -0.036), (0.034, -0.024), (0.0405, 0.0), (0.036, 0.022), (0.02, 0.034), (0, 0.026)], kit.pick(16, 18, 12), smooth=100)
                kit.use("bark", (0.5, 0.42, 0.34), wear=0)
                with kit.upto(0):
                    kit.tube([(0, 0.022, 0), (0.002, 0.034, 0.001), (0.006, 0.043, 0.002)], 0.0022, 4)


def grain_sack(kit):
    kit.dye = GRAIN
    draw_open_sack(kit)
    kit.use("wax", GRAIN, wear=0, dyed=True)
    draw_heap(kit, 0.085)


def coal_sack(kit):
    """Матові гранчасті грудки; здалеку лишається сама купа."""
    draw_open_sack(kit)
    kit.use("hewn", tuple(part * 0.4 for part in COAL), wear=0, fine=3)
    draw_heap(kit, 0.05)
    for count, out, y in ((12, 0.183, -0.012), (8, 0.128, 0.022), (4, 0.055, 0.04)):
        for index in range(count):
            turn, tone, size = (index + kit.between(-0.22, 0.22)) / count * math.tau + out * 9, kit.between(0.7, 1.35), kit.between(0.8, 1.35)
            kit.use("hewn", tuple(part * tone for part in COAL), wear=0, fine=3)
            with kit.at(math.sin(turn) * out, SACK_HIGH + y + kit.between(-0.01, 0.01), math.cos(turn) * out * SACK_LONG, yaw=kit.between(0, 6), pitch=kit.between(-0.6, 0.6), roll=kit.between(-0.5, 0.5), scale=size), kit.upto(1):
                # низ відкритий: він у купі
                kit.lathe([(0.032, -0.03), (0.046, -0.006), (0.036, 0.024), (0.017, 0.034), (0, 0.031)], kit.pick(6, 8), wobble=0.3, squash=kit.between(0.75, 1.3), smooth=20)


# Човен: корма z = +HALF, ніс z = −HALF; частка s іде від корми до носа.
HALF, STRAKES = 1.8, 4
WIDTHS = curve([(0.5, 0, 0), (0.63, 0, 0), (0.7, 0, 0), (0.685, 0, 0), (0.56, 0, 0), (0.32, 0, 0), (0.035, 0, 0)], 48)


def find_width(s):
    at = min(47.999, s * 48)
    low = int(at)
    return WIDTHS[low].x + (WIDTHS[low + 1].x - WIDTHS[low].x) * (at - low)


def find_rail(s):
    return 0.47 + 0.05 * (1 - s) ** 3 + 0.17 * s ** 3


def find_keel(s):
    """Від корми рівно: на суходолі човен лягає на всю лінію кіля, підіймається лише ніс."""
    return 0.018 + 0.172 * max(0, (s - 0.72) / 0.28) ** 2


def hull_spot(s, t, side, out=0.0):
    """t — від кіля до борту по обводу; out — назовні від обшивки."""
    turn, wide, keel = t * math.pi / 2, find_width(s), find_keel(s)
    across = math.sin(turn) ** 0.72 if turn else 0
    rake = 0.1 * s ** 8 * t - 0.05 * (1 - s) ** 8 * t
    return side * (wide * across + out * math.sin(turn)), keel + (find_rail(s) - keel) * (1 - math.cos(turn)) ** 0.85 - out * math.cos(turn), HALF - 0.1 - s * (HALF * 2 - 0.2) - rake


def draw_strakes(kit, side):
    for strake in range(STRAKES):
        low, high = strake / STRAKES, (strake + 1) / STRAKES
        kit.wood("timber", 0.82, 0.14)
        kit.sheet(2, 16, lambda u, v: hull_spot(v, low + (high - low + 0.02) * (u if side > 0 else 1 - u), side, 0.016 * (1 - (u if side > 0 else 1 - u))))
        with kit.upto(0):
            # нижній торець дошки, що лягає внапуск
            kit.sheet(1, 16, lambda u, v: hull_spot(v, low, side, 0.016 * (u if side > 0 else 1 - u)))
    kit.wood("timber", 0.62, 0.05)
    kit.sheet(6, 14, lambda u, v: hull_spot(v, 1 - u if side > 0 else u, side, -0.014))


def draw_rail(kit, side):
    kit.wood("timber", 1.05, 0.06)
    corners = [(0.03, -0.03), (0.03, 0.014), (-0.038, 0.014), (-0.038, -0.03)]
    for start, end in zip(corners, corners[1:]):
        near, far = (start, end) if side > 0 else (end, start)
        kit.sheet(1, 18, lambda u, v: rail_spot(v, far if u else near, side))


def rail_spot(s, corner, side):
    x, y, z = hull_spot(s, 1, side)
    return x + side * corner[0], y + corner[1], z


def draw_bench(kit, z, deep, y=0.33):
    wide = min(find_width((HALF - 0.1 - end) / (HALF * 2 - 0.2)) for end in (z - deep / 2, z + deep / 2)) * 0.92
    for part in (-1, 1):
        kit.wood("timber", 1.12, 0.07)
        kit.box((0, y - 0.016, z + part * deep / 4), (wide * 2, 0.032, deep / 2 - 0.004), 0.005, rough=0.002)


def rowboat(kit):
    for side in (-1, 1):
        draw_strakes(kit, side)
        draw_rail(kit, side)
        with kit.upto(1):
            for s in (0.16, 0.34, 0.51, 0.68, 0.83):
                kit.wood("timber", 0.72, 0.08)
                kit.tube([hull_spot(s, t, side, -0.024) for t in (0.12, 0.3, 0.5, 0.7, 0.85, 0.98)], 0.018, 4, caps=False)
    kit.wood("timber", 0.9)
    stern = [hull_spot(0, index / 8, 1, 0.014)[:2] for index in range(9)]
    with kit.at(0, 0, HALF - 0.095, pitch=0.1):
        kit.plate([*stern, *((-x, y) for x, y in stern[:0:-1])], 0.04, 0.005)
    for index in range(5):
        kit.wood("timber", 0.92, 0.12)
        off = abs(index - 2)
        kit.box(((index - 2) * 0.12, 0.135, 0.32 + off * 0.12), (0.113, 0.018, 2.35 - off * 0.32), 0.004)
    draw_bilge(kit)
    draw_bench(kit, 1.5, 0.3)
    draw_bench(kit, 0.62, 0.32)
    draw_bench(kit, -0.52, 0.26)
    draw_stem(kit)
    for side in (-1, 1):
        draw_rowlock(kit, side)


def draw_bilge(kit, y=0.125):
    """Суцільне дно під настилом: на плаву крізь щілини не видно води."""
    def spot(u, v):
        s = v * 0.92
        rise = max(0, (y + 0.014 - find_keel(s)) / (find_rail(s) - find_keel(s))) ** (1 / 0.85)
        x, _, z = hull_spot(s, math.acos(1 - rise) / (math.pi / 2), 1)
        return (1 - u * 2) * x, y, z
    kit.wood("timber", 0.5, 0.04)
    kit.sheet(1, 12, spot)


def draw_stem(kit):
    kit.wood("timber", 0.86, 0.05)
    stem = [hull_spot(s, 0, 1) for s in (0.0, 0.4, 0.72, 0.85, 0.96)]
    kit.tube([(0, y - 0.004, z) for _, y, z in stem], 0.03, 4)
    rail = find_rail(1)
    kit.beam((0, find_keel(0.95), -HALF + 0.19), (0, rail + 0.075, -HALF - 0.035), 0.062, 0.085, bevel=0.01)
    draw_bow_seat(kit)


def draw_bow_seat(kit):
    kit.wood("timber", 1.08, 0.06)
    ends = [hull_spot(s, 1, 1, -0.02) for s in (0.86, 0.9, 0.94, 0.975)]
    right = [(x, z) for x, _, z in ends]
    with kit.at(0, find_rail(0.86) - 0.05, 0, pitch=-math.pi / 2):
        # у площині креслення вгору йде −Z рушія, тож обхід проти годинникової: від правого борту до носа й назад лівим
        kit.plate([(x, -z) for x, z in right] + [(-x, -z) for x, z in right[::-1]], 0.026, 0.004)


def draw_rowlock(kit, side):
    x, y, z = hull_spot(0.47, 1, side)
    bind_iron(kit)
    kit.box((x, y + 0.017, z), (0.05, 0.008, 0.13), 0.002)
    with kit.upto(1):
        kit.tube([(x, y + 0.02 + high, z + along) for along, high in ((-0.042, 0.085), (-0.036, 0.045), (0, 0.022), (0.036, 0.045), (0.042, 0.085))], 0.008, 5)


def safe(kit):
    """Фарбований сейф (метал у кімнаті відбивав би саму темряву): ребро навколо дверцят ширше за корпус, як на картинках бібліотеки."""
    kit.use("leather", BLACK_ENAMEL, wear=0.3, dyed=True)
    kit.box((0, 0.515, 0.0625), (0.9, 0.93, 0.725), kit.pick(0.022, 0), cuts=0, rough=0)
    kit.box((0, 0.525, -0.3), (0.95, 0.95, 0.075), kit.pick(0.018, 0), cuts=0, rough=0)
    kit.box((0, 0.525, -0.345), (0.76, 0.76, 0.05), kit.pick(0.014, 0), cuts=0, rough=0)
    with kit.upto(1):
        for side in (-1, 1):
            kit.box((side * 0.36, 0.03, 0.06), (0.12, 0.06, 0.68), 0, cuts=0)
        bind_iron(kit, 0.42)
        for y in (0.29, 0.76):
            kit.tube([(0.385, y - 0.065, -0.352), (0.385, y + 0.065, -0.352)], 0.022, 5)
    with kit.at(-0.12, 0.525, -0.37, pitch=-math.pi / 2):
        kit.lathe([(0.052, 0), (0.04, 0.045), (0, 0.055)], kit.pick(8, 6, 5))
        for turn in range(kit.pick(3, 3, 1)):
            angle = math.pi * (turn / 3 + 1 / 6)
            x, z = math.cos(angle) * 0.14, math.sin(angle) * 0.14
            kit.tube([(-x, 0.03, -z), (x, 0.03, z)], 0.013, 4)


MODELS = {"openSack": open_sack, "grainSack": grain_sack, "coalSack": coal_sack, "rowboat": rowboat, "safe": safe}
