"""Господарство: сіть, вʼялена риба, зілля, цебро, линва."""
import math

from kit import curve
from parts import bind_iron, draw_pool
from storage import draw_tub
from tools import wall_peg

CORD = (0.62, 0.47, 0.28)


def draw_tie(kit, y, radius, turns=3, thick=0.0035):
    kit.use("cloth", CORD, wear=0)
    with kit.upto(1):
        for turn in range(turns):
            kit.lathe([(radius - 0.001, y - thick), (radius + thick, y), (radius - 0.001, y + thick)], 8)
            y -= thick * 1.9


def fishing_net(kit):
    wall, top, half = 0.1, 1.42, 0.82
    for x in (-0.6, 0.62):
        wall_peg(kit, x, top - 0.02, wall, 0.07)
    kit.wood("timber", 0.9)
    kit.tube(curve([(-0.93, top + 0.012, 0.015), (-0.3, top + 0.02, 0.012), (0.35, top + 0.008, 0.016), (0.93, top + 0.02, 0.012)], 8), [0.017, 0.0175, 0.018, 0.018, 0.0175, 0.017, 0.016, 0.0155, 0.015], 9)

    def hang(u, v):
        gather = 1 - 0.34 * v ** 1.4
        drop = 0.86 + 0.3 * math.sin(u * 4.4 + 0.5)
        fold = math.sin(u * 34 + v * 1.5) * (0.35 + 0.65 * v)
        return (u - 0.5) * 2 * half * gather + 0.05 * math.sin(v * 4) * v, top - 0.004 - drop * v, 0.02 + 0.03 * fold * min(1, v * 6) - 0.012 * math.sin(v * math.pi)

    columns, rows = kit.pick((22, 13), (15, 9), (9, 5))
    kit.use("cloth", (0.4, 0.33, 0.22), wear=0)
    for start in range(-rows, columns):
        for way in (1, -1):
            cord = [((start + step) / columns, step / rows) for step in range(rows + 1) if 0 <= start + step <= columns]
            if len(cord) > 1:
                kit.tube([hang(u if way > 0 else 1 - u, v) for u, v in cord], kit.pick(0.003, 0.0042, 0.007), 4, caps=False)
    kit.use("cloth", CORD, wear=0)
    kit.tube([hang(index / 26, 1) for index in range(27)], 0.0065, 6)
    kit.tube([hang(index / 26, 0) for index in range(27)], 0.006, 5)
    for index in range(9):
        x, y, z = hang((index + 0.5) / 9, 1)
        kit.use("bark", (1.0, 0.72, 0.45), wear=0.2)
        with kit.at(x, y, z - 0.004, roll=math.pi / 2 + 0.5 * math.cos((index + 0.5) / 9 * 4.4 + 0.5), pitch=kit.between(-0.3, 0.3)):
            kit.lathe([(0.008, -0.03), (0.026, -0.027), (0.031, 0), (0.026, 0.027), (0.008, 0.03)], 10, wobble=0.06)
    return {"backing": wall, "floor": False}


def draw_tail(kit, long, tint):
    kit.use("bone", tint, wear=0.3)
    kit.plate([(-long * 0.02, -long * 0.17), (long * 0.02, -long * 0.17), (long * 0.075, -long * 0.06), (long * 0.15, 0.018), (long * 0.06, -long * 0.02), (0, -long * 0.055), (-long * 0.06, -long * 0.02), (-long * 0.14, 0.012), (-long * 0.07, -long * 0.06)], 0.005, 0)


def draw_whole_fish(kit, long, tone):
    """Вʼялена риба висить хвостом угору: темна спина ліворуч, світле черево праворуч."""
    def dye(spot):
        across, down = (spot.x + spot.z) / long / math.sqrt(2), -spot.y / long
        shade = 0.6 if down > 0.84 else 1.4 if across > 0.05 else 0.36 if across < -0.015 else 1.0
        return [part * tone * shade for part in (0.4, 0.34, 0.25)]

    draw_tail(kit, long, [part * tone for part in (0.22, 0.17, 0.115)])
    kit.use("bone", dye, wear=0.4)
    belly = ((0.13, 0.022), (0.2, 0.03), (0.34, 0.075), (0.5, 0.115), (0.64, 0.132), (0.77, 0.122), (0.835, 0.108), (0.85, 0.094), (0.92, 0.066), (1.0, 0.022))
    # прямовисна труба широка навскіс до осей, тож довертаємо її боком до глядача
    with kit.at(yaw=math.pi / 4):
        kit.tube([(0, -long * down, 0) for down, _ in belly], [long * wide for _, wide in belly], 10, flat=0.27)
    with kit.upto(1):
        kit.use("bone", [part * tone for part in (0.2, 0.155, 0.105)], wear=0.2)
        kit.plate([(-long * 0.1, -long * 0.68), (-long * 0.08, -long * 0.36), (-long * 0.155, -long * 0.4), (-long * 0.18, -long * 0.56)], 0.004, 0)
        kit.plate([(long * 0.075, -long * 0.42), (long * 0.15, -long * 0.38), (long * 0.06, -long * 0.29)], 0.004, 0)
        kit.use("iron", (0.05, 0.05, 0.05), wear=0)
        for side in (-1, 1):
            kit.stud((-long * 0.012, -long * 0.915, side * long * 0.0165), (0, -0.2, side), long * 0.017)


def fish_rack(kit):
    high = 1.42
    for x in (-0.76, 0.76):
        for side in (-1, 1):
            kit.wood("timber", 0.82)
            kit.tube([(x, 0, side * 0.37), (x + 0.01, 0.75, side * 0.165), (x, high + 0.12, -side * 0.045)], [0.036, 0.032, 0.024], 9)
        kit.wood("timber", 0.88)
        kit.tube([(x + 0.035, 1.02, -0.27), (x + 0.035, 1.02, 0.27)], 0.02, 8)
        kit.tube([(x + 0.035, 0.34, -0.3), (x + 0.035, 0.34, 0.3)], 0.021, 8)
        kit.use("cloth", CORD, wear=0)
        with kit.upto(1):
            for turn in range(4):
                with kit.at(x + 0.004, high - 0.005 + turn * 0.009, 0, pitch=0.3 if turn % 2 else -0.3):
                    kit.tube([(math.sin(step / 10 * math.tau) * 0.045, 0, math.cos(step / 10 * math.tau) * 0.04) for step in range(10)], 0.0055, 5, is_loop=True)
    for y, z in ((high + 0.045, 0), (1.056, -0.2), (1.056, 0.2)):
        kit.wood("timber", 0.95)
        kit.tube(curve([(-0.88, y, z), (-0.3, y - 0.01, z + 0.006), (0.3, y - 0.012, z), (0.88, y + 0.004, z)], 7), 0.0175, 8)
    for y, z, count in ((high + 0.045, 0, 8), (1.056, -0.2, 7), (1.056, 0.2, 7)):
        for index in range(count):
            x = -0.62 + 1.24 * (index + kit.between(0.4, 0.6)) / count
            # одне порожнє місце: рибу вже зняли
            if (count, index, z < 0) == (7, 4, True):
                continue
            with kit.at(x, y - 0.045, z, yaw=kit.between(-0.5, 0.5), pitch=kit.between(-0.09, 0.09), roll=kit.between(-0.13, 0.13)):
                draw_whole_fish(kit, 0.34 * kit.between(0.97, 1.03), kit.between(0.95, 1.05))
            kit.use("cloth", CORD, wear=0)
            with kit.at(x, y - 0.012, z, yaw=math.pi / 2):
                kit.tube([(math.sin(step / 8 * math.tau) * 0.0225, math.cos(step / 8 * math.tau) * 0.036, 0) for step in range(8)], 0.0032, 4, is_loop=True)


def draw_stems(kit, count, long, spread, tint):
    """Стебла віялом донизу; повертає їхні кінці."""
    ends = []
    kit.use("thatch", tint, wear=0)
    for index in range(count):
        turn, reach = index * 2.4, math.sqrt((index + 0.5) / count) * spread
        end = (math.sin(turn) * reach, -long * kit.between(0.82, 1.05), math.cos(turn) * reach * 0.5)
        kit.tube([(end[0] * -0.25, 0.05, end[2] * -0.25), (0, 0, 0), (end[0] * 0.55, end[1] * 0.5, end[2] * 0.55), end], [0.003, 0.0032, 0.0026, 0.0016], 4)
        ends.append(end)
    return ends


def draw_lavender(kit):
    for x, y, z in draw_stems(kit, 15, 0.27, 0.075, (0.42, 0.46, 0.22)):
        kit.use("wool", (0.34 * kit.between(0.8, 1.2), 0.2, 0.52), wear=0)
        kit.tube([(x * 0.82, y * 0.84, z * 0.82), (x * 0.92, y * 0.94, z * 0.92), (x * 1.03, y * 1.04, z), (x * 1.08, y * 1.14, z)], [0.004, 0.0095, 0.0085, 0.002], 6)
    draw_tie(kit, 0.008, 0.013)


def draw_sage(kit):
    for x, y, z in draw_stems(kit, 9, 0.25, 0.08, (0.4, 0.36, 0.2)):
        for leaf in range(7):
            down, turn, long = 0.3 + leaf * 0.12, leaf * 2.2, kit.between(0.045, 0.07)
            tone = kit.between(0.75, 1.2)
            kit.use("cloth", (0.21 * tone, 0.28 * tone, 0.12 * tone), wear=0.3)
            root = (x * down, y * down, z * down)
            with kit.upto(1):
                kit.tube([root, (root[0] + math.sin(turn) * long * 0.5, root[1] - long * 0.35, root[2] + math.cos(turn) * long * 0.35), (root[0] + math.sin(turn) * long * 0.75, root[1] - long, root[2] + math.cos(turn) * long * 0.5)], [0.002, 0.0125, 0.001], 6, flat=0.22)
        with kit.since(2):
            kit.use("cloth", (0.21, 0.28, 0.12), wear=0)
            kit.tube([(x * 0.3, y * 0.3, z * 0.3), (x * 0.7, y * 0.7, z * 0.7), (x, y * 1.15, z)], [0.004, 0.022, 0.002], 5, flat=0.5)
    draw_tie(kit, 0.008, 0.012)


def draw_garlic(kit):
    kit.use("thatch", (0.85, 0.72, 0.45), wear=0)
    for strand in range(3):
        kit.tube([(math.sin(step * 0.8 + strand * 2.1) * 0.011, 0.05 - step * 0.024, math.sin(step * 1.6 + strand * 4.2) * 0.006) for step in range(16)], 0.0075, 5)
    for index in range(11):
        side, y = (-1 if index % 2 else 1), -0.03 - index * 0.028
        tone = kit.between(0.8, 1.05)
        kit.use("wax", (0.88 * tone, 0.78 * tone, 0.64 * tone), wear=0)
        with kit.at(side * 0.027, y, -0.012, roll=side * 1.1, pitch=kit.between(-0.3, 0.3)):
            kit.lathe([(0, -0.048), (0.012, -0.046), (0.027, -0.034), (0.029, -0.02), (0.018, -0.006), (0.006, 0.006), (0.004, 0.02)], 9, wobble=0.12)
    draw_tie(kit, 0.02, 0.016)


def draw_peppers(kit):
    kit.use("cloth", CORD, wear=0)
    kit.tube([(0, 0.05, 0), (0.002, -0.14, 0), (0, -0.3, 0)], 0.003, 5)
    for index in range(17):
        turn, y, long = index * 2.4, 0.0 - index * 0.0175, kit.between(0.065, 0.095)
        tone = kit.between(0.7, 1.15)
        kit.use("wax", (0.5 * tone, 0.045 * tone, 0.02), wear=0)
        a, b = math.sin(turn), math.cos(turn) * 0.7
        kit.tube([(a * 0.004, y, b * 0.004), (a * 0.02, y - long * 0.2, b * 0.02), (a * 0.034, y - long * 0.6, b * 0.034), (a * 0.03, y - long, b * 0.03)], [0.004, 0.0115, 0.0085, 0.001], 7)


def dry_herbs(kit):
    wall, top = 0.09, 0.62
    for x in (-0.56, 0.0, 0.56):
        wall_peg(kit, x, top, wall, 0.055)

    def sag(x):
        return top - 0.004 - 0.05 * math.sin(abs(x) / 0.56 * math.pi)

    kit.use("cloth", CORD, wear=0)
    kit.tube([(x, sag(x), 0.02) for x in (-0.6 + index * 0.06 for index in range(21))], 0.0048, 6)
    for x, draw in ((-0.45, draw_garlic), (-0.29, draw_lavender), (-0.125, draw_sage), (0.115, draw_peppers), (0.27, draw_sage), (0.44, draw_lavender)):
        with kit.at(x, sag(x) - 0.045, 0.015, roll=kit.between(-0.06, 0.06)):
            draw(kit)
    return {"backing": wall, "floor": False}


def bucket(kit):
    high = 0.3
    draw_tub(kit, 0.128, 0.158, high, 14, ((0.16, 0.026), (0.74, 0.026)))
    draw_pool(kit, 0.139, 0.225, 20)
    for side in (-1, 1):
        kit.wood("timber", 0.9)
        with kit.at(side * 0.151, 0, 0, yaw=math.pi / 2):
            kit.plate([(-0.032, 0.2), (0.032, 0.2), (0.03, 0.35), (0.014, 0.372), (-0.014, 0.372), (-0.03, 0.35)], 0.02, 0.005)
        bind_iron(kit)
        kit.stud((side * 0.162, 0.338, 0), (side, 0, 0), 0.012)
    kit.tube([(0.172 * math.cos(turn), 0.336 - 0.024 * math.sin(turn), -0.172 * math.sin(turn)) for turn in (step / 16 * math.pi for step in range(17))], 0.0052, 7)


def rope_coil(kit):
    strands, thick = kit.pick(3, 3, 1), kit.pick(0.0098, 0.0098, 0.017)

    def lay(path, count):
        """Линва: три пасма навколо осі."""
        spots = curve(path, count)
        for strand in range(3):
            tone = kit.between(0.85, 1.1)
            kit.use("cloth", tuple(part * tone for part in CORD), wear=0.3)
            if strand >= strands:
                continue
            twist = [(index * 0.62 + strand / 3 * math.tau, spot) for index, spot in enumerate(spots)]
            out = 0.0092 if strands > 1 else 0
            kit.tube([(spot.x * (1 + math.cos(turn) * out / math.hypot(spot.x, spot.z)), spot.y + math.sin(turn) * out, spot.z * (1 + math.cos(turn) * out / math.hypot(spot.x, spot.z))) for turn, spot in twist], thick, 5)

    path = []
    for layer in range(4):
        for index in range(12):
            turn = (layer + index / 12) * math.tau
            radius = 0.205 + 0.012 * math.sin(layer * 2.6 + index) - layer * 0.006
            path.append((math.sin(turn) * radius, 0.0195 + (layer + index / 12) * 0.035, math.cos(turn) * radius))
    lay(path, 260)
    path = []
    for layer in range(3):
        for index in range(12):
            turn = -(layer + index / 12) * math.tau + 1.1
            radius = 0.16 + 0.008 * math.sin(layer * 3.1 + index) - layer * 0.004
            path.append((math.sin(turn) * radius, 0.0195 + (layer + index / 12) * 0.036, math.cos(turn) * radius))
    lay(path, 170)
    lay([(0.19, 0.15, 0.03), (0.225, 0.13, -0.06), (0.262, 0.05, -0.12), (0.275, 0.0195, -0.2), (0.21, 0.0195, -0.29), (0.1, 0.0195, -0.27)], 52)


MODELS = {"fishingNet": fishing_net, "fishRack": fish_rack, "dryHerbs": dry_herbs, "bucket": bucket, "ropeCoil": rope_coil}
