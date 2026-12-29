"""Скрині, бочки, кошики й мішки."""
import math

from kit import curve
from furniture import lay_scrubbed, scrub
from parts import bind_iron, draw_ring_pull, lay_boards

BURLAP = (0.5, 0.36, 0.2)


def chest(kit):
    wide, deep, high, thick = 0.82, 0.5, 0.4, 0.028
    for part in range(2):
        for side in (-1, 1):
            kit.wood("timber", 0.86)
            kit.box((0, 0.045, side * (deep / 2 + 0.002)) if part else (side * (wide / 2 + 0.002), 0.045, 0), (wide + 0.052, 0.09, 0.03) if part else (0.03, 0.088, deep - 0.026), 0.007)
    for side in (-1, 1):
        y = 0.052
        for tall in (0.118, 0.106, 0.122):
            kit.wood("timber", 1.0)
            kit.box((0, y + tall / 2, side * (deep - thick) / 2), (wide, tall - 0.003, thick), 0.005, rough=0.0022)
            y += tall
        x = -(deep - thick * 2) / 2
        for across in (0.142, 0.158, 0.144):
            kit.wood("timber", 0.94)
            kit.box((side * (wide - thick) / 2, 0.052 + 0.173, x + across / 2), (thick, 0.346, across - 0.003), 0.005, rough=0.0022)
            x += across
    kit.wood("timber", 0.7)
    kit.box((0, 0.07, 0), (wide - thick * 2, 0.02, deep - thick * 2), 0)

    bind_iron(kit)
    for x in (-0.27, 0.27):
        kit.strap([(x, 0.092, -deep / 2), (x, 0.24, -deep / 2 - 0.0015), (x, high - 0.004, -deep / 2)], (-1, 0, 0), 0.046, 0.005)
        kit.strap([(x, high - 0.004, deep / 2), (x, 0.24, deep / 2 + 0.0015), (x, 0.092, deep / 2)], (-1, 0, 0), 0.046, 0.005)
        for y in (0.12, 0.215, 0.31, 0.375):
            for side in (-1, 1):
                kit.stud((x, y, side * (deep / 2 + 0.005)), (0, 0, side), 0.0085)
    for x in (-1, 1):
        for z in (-1, 1):
            corner = [(x * (wide / 2 - 0.05), z * (deep / 2)), (x * wide / 2, z * (deep / 2)), (x * wide / 2, z * (deep / 2 - 0.05))]
            for y, tall in ((0.12, 0.05), (0.36, 0.06)):
                path = [(corner[0][0], y, corner[0][1]), (corner[1][0], y, corner[1][1]), (corner[2][0], y, corner[2][1])]
                kit.strap(path if x * z < 0 else path[::-1], (0, 1, 0), tall, 0.005)
                kit.stud((x * (wide / 2 - 0.032), y, z * (deep / 2 + 0.005)), (0, 0, z), 0.007)
                kit.stud((x * (wide / 2 + 0.005), y, z * (deep / 2 - 0.032)), (x, 0, 0), 0.007)
    plate = [(-0.052, -0.06), (0, -0.082), (0.052, -0.06), (0.06, 0.0), (0.05, 0.058), (-0.05, 0.058), (-0.06, 0.0)]
    with kit.at(0, 0.318, -deep / 2 - 0.004):
        kit.plate(plate, 0.008, 0.0025)
        for x, y in ((-0.043, 0.045), (0.043, 0.045), (0, -0.066), (-0.047, -0.044), (0.047, -0.044)):
            kit.stud((x, y, -0.004), (0, 0, -1), 0.006)
        kit.use("iron", (0.12, 0.11, 0.1), wear=0)
        with kit.upto(1):
            kit.box((0, -0.03, -0.004), (0.007, 0.022, 0.0025), 0)
    for side in (-1, 1):
        draw_ring_pull(kit, side * wide / 2, 0.265, side)
    draw_chest_lid(kit, wide, deep, high)


def draw_chest_lid(kit, wide, deep, high):
    rise, half = 0.185, deep / 2 + 0.006
    radius = (half ** 2 + rise ** 2) / (2 * rise)
    edge, middle = math.asin(half / radius), high + 0.012 + rise - radius
    staves, thick = 7, 0.024

    def spot(turn, out=0.0):
        return middle + math.cos(turn) * (radius + out), math.sin(turn) * (radius + out)

    with kit.moving("lid", (0, high, deep / 2), "x", 1.9):
        for index in range(staves):
            turn = -edge + (index + 0.5) / staves * edge * 2
            y, z = spot(turn, -thick / 2)
            kit.wood("timber", 1.04)
            kit.box((0, y, z), (wide + 0.03, thick, 2 * radius * math.sin(edge / staves) - 0.002), 0.005, rough=0.002, turn=(turn, 0, 0))
        for side in (-1, 1):
            kit.wood("timber", 0.9)
            ends = [spot(-edge + index / 12 * edge * 2, -thick - 0.001) for index in range(13)]
            with kit.at(side * (wide / 2 - 0.012), 0, 0, yaw=-math.pi / 2):
                kit.plate([(z, y) for y, z in ends[::-1]] , 0.026, 0.004)
        for side in (-1, 1):
            kit.wood("timber", 0.88)
            kit.box((0, high + 0.021, side * (deep / 2 - 0.006)), (wide + 0.034, 0.04, 0.03), 0.006)
        bind_iron(kit)
        for x in (-0.27, 0.27):
            around = [(x, *spot(-edge * 0.97 + index / 14 * edge * 1.94)) for index in range(15)]
            front, back = (x, high + 0.004, -deep / 2 - 0.009), (x, high + 0.004, deep / 2 + 0.009)
            kit.strap([front, *around, back], (-1, 0, 0), 0.046, 0.005)
            for turn in (-0.86, -0.52, -0.17, 0.17, 0.52, 0.86):
                y, z = spot(turn * edge, 0.005)
                kit.stud((x, y, z), (0, math.cos(turn * edge), math.sin(turn * edge)), 0.0085)
        for side in (-1, 1):
            rim = [(side * (wide / 2 - 0.012), *spot(-edge * 0.97 + index / 14 * edge * 1.94)) for index in range(15)]
            kit.strap(rim, (-1, 0, 0), 0.052, 0.005)
            for turn in (-0.7, -0.23, 0.23, 0.7):
                y, z = spot(turn * edge, 0.005)
                kit.stud((side * (wide / 2 - 0.012), y, z), (0, math.cos(turn * edge), math.sin(turn * edge)), 0.007)
        kit.use("iron", (0.42, 0.41, 0.37), wear=0.5)
        y, z = spot(-edge * 0.72, 0.004)
        kit.strap([(0, y, z), (0, high + 0.05, -deep / 2 - 0.016), (0, high + 0.01, -deep / 2 - 0.018), (0, high - 0.055, -deep / 2 - 0.014)], (1, 0, 0), 0.04, 0.007)
        kit.stud((0, high + 0.032, -deep / 2 - 0.022), (0, 0, -1), 0.009)
        with kit.upto(1):
            kit.tube([(math.cos(turn / 10 * math.tau) * 0.014, high - 0.05 + math.sin(turn / 10 * math.tau) * 0.014, -deep / 2 - 0.022) for turn in range(10)], 0.0045, 6, is_loop=True)


def barrel(kit, draw_top=None):
    """draw_top — що замість кришки: дістає радіус шийки й висоту вінець."""
    high, belly, neck, staves = 0.95, 0.338, 0.272, 20

    def reach(share):
        return neck + (belly - neck) * (1 - abs(share * 2 - 1) ** 2.1)

    kit.use("timber", (0.16, 0.15, 0.14), wear=0)
    kit.lathe([(reach(share) - 0.012, share * high) for share in (0.03, 0.2, 0.35, 0.5, 0.65, 0.8, 0.9)], staves)
    for index in range(staves):
        kit.wood("timber", 0.92, 0.2)
        middle, half = index / staves * math.tau, math.pi / staves - 0.0055
        with kit.upto(1):
            kit.sheet(2, 9, lambda u, v: stave_spot(middle - (u - 0.5) * 2 * half, reach(v), v * high), edge=0.024)
    with kit.since(2):
        kit.wood("timber", 0.92)
        kit.lathe([(reach(share), share * high) for share in (0, 0.2, 0.5, 0.8, 1)], 26)
    kit.wood("timber", 0.8)
    kit.lathe([(neck - 0.002, high - 0.001), (neck - 0.026, high - 0.001), (neck - 0.028, high - 0.045)], 26)
    if draw_top:
        draw_top(kit, neck, high)
    else:
        draw_barrel_head(kit, neck - 0.022, high - 0.04)
    for share, wide in ((0.035, 0.042), (0.15, 0.036), (0.3, 0.034), (0.7, 0.034), (0.85, 0.036), (0.965, 0.042)):
        bind_iron(kit)
        low, up = share - wide / high / 2, share + wide / high / 2
        kit.lathe([(reach(max(0, low)) - 0.002, low * high), (reach(max(0, low)) + 0.0045, low * high + 0.001), (reach(min(1, up)) + 0.0045, up * high - 0.001), (reach(min(1, up)) - 0.002, up * high)], 26)
        turn = share * 9
        for drift in (-0.035, 0.035):
            kit.stud((math.sin(turn + drift) * (reach(share) + 0.0045), share * high, math.cos(turn + drift) * (reach(share) + 0.0045)), (math.sin(turn), 0, math.cos(turn)), 0.007)
    kit.wood("timber", 0.85)
    with kit.at(0, high * 0.5, -belly + 0.004, pitch=-math.pi / 2):
        kit.lathe([(0.03, -0.004), (0.026, 0.016), (0.023, 0.018), (0, 0.018)], 12)


def draw_tub(kit, low, top, high, staves, hoops, by=0.88, thick=0.016, floor=0.03):
    """Відкрита посудина з клепок: цебро, діжка."""
    def reach(share):
        return low + (top - low) * share

    kit.use("timber", (0.16, 0.15, 0.14), wear=0)
    kit.lathe([(reach(0) - 0.008, 0.004), (reach(0.97) - 0.008, high * 0.97)], staves)
    for index in range(staves):
        kit.wood("timber", by, 0.2)
        middle, half, drop = index / staves * math.tau, math.pi / staves - 0.004 / top, kit.between(0, 0.006)
        with kit.upto(1):
            kit.sheet(2, 3, lambda u, v: stave_spot(middle - (u - 0.5) * 2 * half, reach(v), v * (high - drop)), edge=thick)
    with kit.since(2):
        kit.wood("timber", by)
        kit.lathe([(low, 0), (top, high), (top - thick, high)], staves)
    kit.wood("timber", by * 0.75)
    kit.lathe([(top - thick + 0.002, high - 0.007), (low - thick, floor), (0, floor)], staves)
    for share, wide in hoops:
        bind_iron(kit)
        below, above = share - wide / high / 2, share + wide / high / 2
        kit.lathe([(reach(below) - 0.002, below * high), (reach(below) + 0.0035, below * high + 0.001), (reach(above) + 0.0035, above * high - 0.001), (reach(above) - 0.002, above * high)], 26)


def stave_spot(turn, radius, y):
    return math.sin(turn) * radius, y, math.cos(turn) * radius


def draw_barrel_head(kit, radius, y):
    """Дно з дощок, вписаних у коло."""
    edges = [-1, -0.62, -0.2, 0.22, 0.64, 1]
    for left, right in zip(edges, edges[1:]):
        steps = [left + 0.006 + (right - left - 0.012) * index / 5 for index in range(6)]
        upper = [(x * radius, math.sqrt(max(0, 1 - x * x)) * radius) for x in reversed(steps)]
        lower = [(x, -z) for x, z in reversed(upper)]
        outline = [spot for index, spot in enumerate(lower + upper) if index == 0 or math.dist(spot, (lower + upper)[index - 1]) > 1e-4]
        kit.wood("timber", 0.95)
        with kit.at(0, y - 0.009, 0, pitch=-math.pi / 2):
            kit.plate(outline if math.dist(outline[0], outline[-1]) > 1e-4 else outline[:-1], 0.018, 0.003, grain=1)
    kit.wood("timber", 0.82)
    kit.box((0, y + 0.007, 0), (radius * 1.86, 0.016, 0.07), 0.004)


def crate(kit):
    side, thick = 0.78, 0.022
    kit.use("timber", (0.2, 0.19, 0.18), wear=0)
    kit.box((0, 0.4, 0), (side - 0.08, 0.74, side - 0.08), 0, cuts=0)
    for x in (-1, 1):
        for z in (-1, 1):
            kit.wood("timber", 0.8)
            kit.box((x * (side / 2 - 0.035), 0.4, z * (side / 2 - 0.035)), (0.055, 0.78, 0.055), 0.005)
    for face in range(4):
        with kit.at(yaw=face * math.pi / 2):
            lay_boards(kit, (0, 0.4, -side / 2 + thick / 2 + 0.004), (side - 0.04 - thick * (face % 2) * 2, 0.77, thick), 5, 1, "timber", 1.05, gap=0.009, bevel=0.004, rough=0.003)
            for x in (-0.335, 0.335):
                kit.wood("timber", 0.86)
                kit.box((x, 0.4, -side / 2 - 0.006), (0.088, 0.786, 0.02), 0.005, rough=0.002)
            kit.wood("timber", 0.9)
            tilt = math.atan2(0.62, 0.56) * (1 if face % 2 else -1)
            kit.box((0, 0.4, -side / 2 - 0.005), (0.8, 0.078, 0.018), 0.005, rough=0.002, turn=(0, 0, tilt))
            kit.use("iron", (0.29, 0.27, 0.25), wear=0.2)
            for x in (-0.335, 0.335):
                for y in (0.08, 0.24, 0.4, 0.56, 0.72):
                    kit.stud((x + (0.018 if y in (0.24, 0.56) else -0.016), y, -side / 2 - 0.0155), (0, 0, -1), 0.0065)
    lay_scrubbed(kit, (0, 0.786, 0), (0.796, 0.022, 0.796), 5, 1.4, gap=0.008, bevel=0.005, rough=0.003)
    for x in (-0.3, 0.3):
        scrub(kit, 1.25)
        kit.box((x, 0.803, 0), (0.085, 0.018, 0.77), 0.005, rough=0.002)
        kit.use("iron", (0.29, 0.27, 0.25), wear=0.2)
        for z in (-0.32, -0.16, 0, 0.16, 0.32):
            kit.stud((x, 0.812, z), (0, 1, 0), 0.0065)


STRAW = (0.95, 0.72, 0.46)


def basket(kit):
    rows, high, stakes = 9, 0.27, 22

    def reach(share):
        return 0.165 + 0.075 * share ** 0.8

    kit.use("thatch", tuple(part * 0.3 for part in STRAW), wear=0)
    kit.lathe([(0, 0.004), (reach(0), 0.004)], 22)
    kit.lathe([(reach(1), high), (reach(0.4) - 0.014, high * 0.4), (reach(0) - 0.014, 0.022), (0, 0.022)], 22)
    with kit.since(2):
        kit.use("thatch", STRAW, wear=0)
        kit.lathe([(0, 0), (reach(0), 0), (reach(0.4), high * 0.4), (reach(1), high), (reach(1) - 0.03, high + 0.01)], 22)
    for row in range(rows):
        tone = kit.between(0.78, 1.15)
        kit.use("thatch", tuple(part * tone for part in STRAW), wear=0)
        with kit.upto(1):
            kit.sheet(44, 2, lambda u, v: weave_spot(u, v, row, stakes, reach((row + v) / rows), high / rows))
    for index in range(stakes):
        tone = kit.between(0.7, 1.0)
        kit.use("thatch", tuple(part * tone * 0.8 for part in STRAW), wear=0)
        turn = (index + 0.5) / stakes * math.tau
        with kit.upto(0):
            kit.tube([(math.sin(turn) * reach(share), share * high, math.cos(turn) * reach(share)) for share in (0, 0.35, 0.7, 1.03)], 0.0065, 5, caps=False)
    kit.use("thatch", tuple(part * 1.05 for part in STRAW), wear=0)
    for strand in range(2):
        for y, radius, thick in ((high + 0.008, reach(1) + 0.002, 0.012), (0.01, reach(0) + 0.003, 0.009)):
            kit.tube([(math.sin(turn / 28 * math.tau) * (radius + 0.007 * math.cos(turn * 1.57 + strand * math.pi)), y + 0.007 * math.sin(turn * 1.57 + strand * math.pi), math.cos(turn / 28 * math.tau) * (radius + 0.007 * math.cos(turn * 1.57 + strand * math.pi))) for turn in range(28)], thick, 4, is_loop=True)
    for strand in range(3):
        bow = [(math.cos(share * math.pi) * 0.246 + 0.007 * math.cos(share * 26 + strand * 2.1), high - 0.03 + math.sin(share * math.pi) * 0.165, 0.007 * math.sin(share * 26 + strand * 2.1)) for share in (index / 18 for index in range(19))]
        kit.tube(bow, 0.0075, 4)
    for index in range(11):
        ripe, turn, out = kit.between(0, 1), index * 2.4, 0.052 * math.sqrt(index) + 0.004
        kit.use("wax", (0.95 - ripe * 0.35, 0.16 + ripe * 0.4, 0.09), wear=0)
        y = high - 0.028 - out * 0.12 + (0.045 if index < 4 else 0) + kit.between(-0.006, 0.006)
        with kit.at(math.sin(turn) * min(0.185, out), y, math.cos(turn) * min(0.185, out), yaw=turn, pitch=kit.between(-0.6, 0.6)):
            kit.lathe([(0, -0.03), (0.018, -0.036), (0.036, -0.02), (0.0405, 0.004), (0.034, 0.026), (0.016, 0.034), (0, 0.024)], 8)
            kit.use("bark", (0.7, 0.6, 0.5), wear=0)
            with kit.upto(0):
                kit.tube([(0, 0.022, 0), (0.002, 0.034, 0.001), (0.006, 0.045, 0.002)], 0.0018, 4)


def weave_spot(u, v, row, stakes, radius, tall):
    turn = -u * math.tau
    over = math.cos(turn * stakes / 2 + (math.pi if row % 2 else 0))
    out = radius + (0.0085 + 0.0065 * over) * math.sin(v * math.pi)  # краї рядів сходяться, щоб між ними не світилось
    return math.sin(turn) * out, (row + v) * tall, math.cos(turn) * out


def jug(kit):
    clay, glaze = (0.72, 0.38, 0.22), (0.2, 0.27, 0.19)
    kit.use("wax", clay, wear=0)
    kit.lathe([(0, 0.004), (0.07, 0), (0.078, 0.004), (0.077, 0.012), (0.09, 0.04), (0.118, 0.1), (0.1345, 0.17), (0.1355, 0.21), (0.131, 0.246)], 26, wobble=0.012)
    kit.use("wax", glaze, wear=0)
    kit.lathe([(0.1325, 0.238), (0.1335, 0.243), (0.13, 0.262), (0.115, 0.31), (0.094, 0.35), (0.073, 0.382), (0.062, 0.402), (0.0645, 0.408), (0.062, 0.414), (0.059, 0.43), (0.0625, 0.452), (0.071, 0.469), (0.0735, 0.4745), (0.071, 0.479), (0.066, 0.478), (0.056, 0.455), (0.052, 0.43), (0.054, 0.4), (0.06, 0.38), (0, 0.33)], 26, wobble=0.012)
    with kit.upto(1):
        kit.use("wax", tuple(part * 0.72 for part in clay), wear=0)
        for y, radius in ((0.196, 0.1355), (0.212, 0.1353)):
            kit.lathe([(radius - 0.003, y - 0.005), (radius + 0.0022, y), (radius - 0.003, y + 0.005)], 26)
    kit.use("wax", glaze, wear=0)
    path = curve([(0.056, 0.445, 0), (0.1, 0.452, 0), (0.141, 0.4, 0), (0.144, 0.33, 0), (0.121, 0.272, 0), (0.118, 0.255, 0)], 14)
    kit.tube(path, [0.013, 0.012, 0.0115, 0.011, 0.0105, 0.0105, 0.0105, 0.0105, 0.0105, 0.011, 0.0115, 0.012, 0.014, 0.017, 0.02], 10)
    lip = [(-0.05, 0.47, -0.034), (-0.082, 0.482, -0.018), (-0.092, 0.485, 0), (-0.082, 0.482, 0.018), (-0.05, 0.47, 0.034)]
    def spout(share, v, inset):
        near = lip[round(share * 4)]
        return near[0] * v - 0.056 * (1 - v) + inset, near[1] * v + 0.425 * (1 - v), near[2] * (v + 0.42 * (1 - v))

    with kit.upto(1):
        kit.sheet(4, 3, lambda u, v: spout(1 - u, v, 0), edge=0.004)
        kit.sheet(4, 3, lambda u, v: spout(u, v, 0.004))


def draw_sack(kit, high, belly, deep):
    """Повний мішок, завʼязаний угорі."""
    tone = kit.between(0.85, 1.15)
    kit.use("cloth", tuple(part * tone for part in BURLAP), wear=0.2)
    neck = high * 0.84
    kit.lathe([(0, 0.004), (belly * 0.78, 0), (belly * 0.93, 0.03), (belly, high * 0.17), (belly * 0.99, high * 0.36), (belly * 0.9, high * 0.55), (belly * 0.66, high * 0.72), (belly * 0.3, high * 0.8), (belly * 0.2, neck), (belly * 0.27, neck + 0.025), (belly * 0.44, high * 0.95), (belly * 0.5, high), (belly * 0.42, high * 0.985), (belly * 0.1, neck + 0.01), (0, neck)], 26, wobble=0.17, squash=deep)
    kit.use("cloth", (0.3, 0.21, 0.12), wear=0)
    for turn in range(3):
        with kit.at(0, neck - 0.008 + turn * 0.008, 0, roll=0.08 * (turn - 1)):
            kit.tube([(math.sin(step / 12 * math.tau) * belly * 0.235, 0, math.cos(step / 12 * math.tau) * belly * 0.235 * deep) for step in range(12)], 0.0052, 5, is_loop=True)


def sack(kit):
    draw_sack(kit, 0.7, 0.24, 0.85)


def sack_pile(kit):
    """Пʼять стоять, два кинуто зверху."""
    for x, z in ((-0.48, 0.2), (0.0, 0.25), (0.47, 0.19), (-0.24, -0.22), (0.26, -0.24)):
        with kit.at(x, 0, z, yaw=kit.between(0, 6), roll=kit.between(-0.07, 0.07)):
            draw_sack(kit, kit.between(0.62, 0.7), 0.235, 0.86)
    for x, z, yaw in ((-0.3, 0.02, 1.2), (0.24, 0.06, 1.75)):
        with kit.at(x, 0.7, z, yaw=yaw, pitch=-math.pi / 2), kit.at(0, -0.3, 0):
            draw_sack(kit, 0.62, 0.22, 0.72)


MODELS = {"chest": chest, "barrel": barrel, "crate": crate, "basket": basket, "jug": jug, "sack": sack, "sackPile": sack_pile}
