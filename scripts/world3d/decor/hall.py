"""Обжита зала: шкура на підлозі, накритий стіл, полиця на стіні, солома під ногами."""
import math
from contextlib import contextmanager

import bmesh
from mathutils import Matrix, noise

from inn import draw_cloth_cap, draw_jar
from kit import curve
from parts import LEATHERS, bind_iron, draw_book, lay_boards
from tableware import EARTHENWARE, PEWTER, draw_bottle, draw_loaf, draw_tankard

FUR_HIGH = 0.03
# напрям лапи, довжина за край тулуба, півширина в радіанах
PAWS = ((0.58, 0.36, 0.17), (2.4, 0.27, 0.2), (3.86, 0.38, 0.15), (5.52, 0.29, 0.19), (math.pi / 2 + 0.07, 0.25, 0.27), (3 * math.pi / 2 - 0.05, 0.15, 0.08))
SPINE, FLANK, BELLY = (0.13, 0.085, 0.055), (0.47, 0.29, 0.16), (0.98, 0.8, 0.56)
FAR_CLAY, FAR_WOOD = ("bone", (0.4, 0.21, 0.11)), ("timber", (0.6, 0.58, 0.55))
STRAW = (2.0, 1.9, 1.3)


@contextmanager
def far_sooner(kit):
    """Посуд завбільшки з долоню спрощується на рівень раніше, ніж стіл чи полиця під ним: пак їде й на телефон."""
    before = kit.level
    kit.level += before > 0
    yield kit
    kit.level = before


def stand_vessel(kit, look, high, wide, neck, draw):
    """Здалеку від посудини лишається обрис: тулуб, шийка, барва."""
    with kit.upto(2):
        draw()
    with kit.since(3):
        kit.use(*look, wear=0)
        kit.lathe([(wide * 0.8, 0), (wide, high * 0.4), (neck, high * 0.85), (neck, high), (0, high * 0.96)], 16)


def find_paw(turn, at, half):
    return math.exp(-(abs(math.remainder(turn - at, math.tau) / half) ** 5))


def find_hide_edge(turn):
    """Обрис знятої шкури: тулуб, чотири лапи, шия і хвіст."""
    body = 1 / math.hypot(math.cos(turn) / 0.54, math.sin(turn) / 0.74)
    around = math.cos(turn), math.sin(turn)
    return (body + sum(reach * find_paw(turn, at, half) for at, reach, half in PAWS)) * (1 + 0.13 * noise.noise((around[0] * 2.1, around[1] * 2.1, 4)) + 0.05 * noise.noise((around[0] * 7, around[1] * 7, 9)))


def find_hide_top(x, z):
    """Шкура осіла хвилями, а край притиснутий до підлоги."""
    share = math.hypot(x, z) / find_hide_edge(math.atan2(-z, x))
    fold = 0.03 * math.exp(-(((x * 0.8 + z * 0.55 - 0.2) / 0.09) ** 2)) * max(0, 1 - abs(z - 0.1) * 1.7)
    wave = 0.02 * noise.noise((x * 3.4, z * 3.4, 1)) + 0.008 * noise.noise((x * 11, z * 11, 2))
    return 0.002 + max(0, FUR_HIGH + fold + wave) * max(0, 1 - share ** 3)


def find_fur_way(x, z):
    """Хутро лежить від хребта набік і до хвоста, а на лапах — уздовж лапи."""
    reach = max(1e-3, math.hypot(x, z))
    rim = min(1, reach / find_hide_edge(math.atan2(-z, x))) ** 3
    side, back = math.tanh(x * 7) * 0.75, 0.65
    way = side * (1 - rim) + x / reach * rim, back * (1 - rim) + z / reach * rim
    long = max(1e-3, math.hypot(*way))
    return way[0] / long, way[1] / long


def find_fur_tint(x, z, tone):
    share = min(1, math.hypot(x, z) / find_hide_edge(math.atan2(-z, x)))
    dark = math.exp(-((x + 0.02 * noise.noise((z * 6, 0, 3))) / 0.085) ** 2) * max(0, 1 - share ** 4)
    pale = max(0, min(1, (share + 0.18 * noise.noise((x * 6, z * 6, 5)) - 0.55) * 2.6))
    tone *= 1 + 0.4 * noise.noise((x * 8, z * 8, 7))
    return tuple(((flank * (1 - pale) + belly * pale) * (1 - dark) + spine * dark) * tone for spine, flank, belly in zip(SPINE, FLANK, BELLY))


def find_hide_spot(turn, share):
    reach = find_hide_edge(turn) * share
    return math.cos(turn) * reach, -math.sin(turn) * reach


def hide(kit):
    turns = [step / 720 * math.tau for step in range(721)]

    def spot(u, v):
        x, z = find_hide_spot(turns[round(u * 720)], v * 0.97)
        return x, find_hide_top(x, z), z

    kit.use("fur", lambda at: find_fur_tint(at.x, at.z, kit.pick(0.72, 0.86, 0.95)), wear=0)
    kit.sheet(90, 6, spot, uv=lambda u, v: spot(u, v)[::-2])
    lay_fur(kit)


def lay_fur(kit):
    """Пасма лежать лускою від хребта за край: рваний обрис і напрям хутра дають вони, а не полотно."""
    rim, inner, wide = kit.pick(620, 220, 60), kit.pick(1900, 0, 0), kit.pick(1, 1.35, 2.6)
    lengths = [find_hide_edge(step / 720 * math.tau) for step in range(720)]
    total = sum(lengths)
    walked, at_rim = 0.0, []
    for step, length in enumerate(lengths):
        while len(at_rim) <= walked / total * rim:
            at_rim.append((step / 720 * math.tau, kit.between(kit.pick(0.84, 0.76, 0.84), 0.97), kit.between(0.045, 0.15)))
        walked += length
    middle = [(kit.between(0, math.tau), math.sqrt(kit.between(0.0, 0.8)), kit.between(0.09, 0.17)) for _ in range(inner)]
    mesh, uvs, tints = bmesh.new(), {}, {}
    for turn, share, long in middle + at_rim[:rim]:
        lay_lock(kit, mesh, uvs, tints, find_hide_spot(turn, share), long * wide ** 0.2, kit.between(0.008, 0.016) * wide)
    kit.use("fur", lambda at: tints[tuple(at)], wear=0)
    kit.emit(mesh, set(), lambda face: uvs[face], Matrix.Identity(4), smooth=70)


def lay_lock(kit, mesh, uvs, tints, root, long, half):
    way = find_fur_way(*root)
    swing, bend, tone, shift = kit.between(-0.4, 0.4), kit.between(-0.4, 0.4), kit.between(0.8, 1.2), (kit.between(0, 4), kit.between(0, 4))
    way = way[0] * math.cos(swing) - way[1] * math.sin(swing), way[0] * math.sin(swing) + way[1] * math.cos(swing)
    lean = kit.between(-0.3, 0.3) * half
    corners = []
    for along, side, lift, light in ((0, -0.8, 0.0, 0.6), (0, 0.8, 0.0, 0.6), (0.4, 1, 0.008, 0.95), (0.4, -1, 0.008, 0.95), (1, 0, 0.004, kit.pick(1.2, 1.02, 1))):
        across = side * half + bend * long * along ** 2
        x, z = root[0] + way[0] * long * along - way[1] * across, root[1] + way[1] * long * along + way[0] * across
        corner = mesh.verts.new((x, find_hide_top(x, z) + lift + lean * side * (0 < along < 1), z))
        tints[tuple(corner.co)] = find_fur_tint(x, z, tone * light)
        corners.append((corner, (across + shift[0], long * along + shift[1])))
    for order in ((0, 3, 2, 1), (3, 4, 2)):
        face = mesh.faces.new([corners[index][0] for index in order][::-1])
        uvs[face] = [corners[index][1] for index in order][::-1]


def draw_trencher(kit, radius):
    kit.wood("timber", 0.9)
    kit.lathe([(0, 0.001), (radius * 0.82, 0), (radius, 0.012), (radius * 0.98, 0.016), (radius * 0.8, 0.0075), (0, 0.007)], 22, wobble=0.01)


def draw_bowl(kit, radius, inside):
    kit.use("bone", EARTHENWARE, wear=0)
    kit.lathe([(0, 0.004), (radius * 0.5, 0), (radius * 0.56, 0.007), (radius * 0.9, 0.034), (radius, 0.062), (radius * 0.95, 0.065), (radius * 0.88, 0.05)], 22, wobble=0.012)
    kit.use("wax", inside, wear=0)
    kit.lathe([(radius * 0.9, 0.05), (radius * 0.5, 0.053), (0, 0.056)], 16, wobble=0.06)


def draw_knife(kit):
    kit.use("steel", (0.21, 0.21, 0.2), wear=0.2)
    with kit.at(0, 0.004, 0, pitch=math.pi / 2):
        kit.plate([(-0.0085, -0.12), (0.002, -0.12), (0.01, -0.09), (0.01, 0.02), (-0.0085, 0.02)], 0.0024, 0.0006)
    kit.wood("darkwood", 1.4)
    kit.box((0, 0.007, 0.065), (0.017, 0.013, 0.09), 0.004)


def draw_roast(kit):
    """Печеня на великій дошці: половину вже зʼїли, поруч яблука."""
    kit.wood("timber", 0.72)
    with kit.at(0, 0.013, 0, pitch=-math.pi / 2):
        kit.plate([(math.cos(step / 20 * math.tau) * 0.25, math.sin(step / 20 * math.tau) * 0.155) for step in range(20)], 0.026, kit.pick(0.006, 0), rough=0.002)
    burn = lambda spot: [part * (1 + 0.7 * noise.noise(spot * 23)) * (1 - 5 * max(0, spot.y - 0.03)) for part in (0.4, 0.17, 0.06)]
    kit.use("wax", burn, wear=0)
    with kit.at(-0.05, 0.07, 0, yaw=0.25):
        kit.blob((0, 0, 0), (0.25, 0.115, 0.16), 3, 2.3, 0.09, 3)
        kit.use("bone", (0.85, 0.78, 0.62), wear=0)
        kit.tube([(0.1, -0.005, 0.02), (0.17, 0.0, 0.035), (0.19, 0.004, 0.04)], [0.011, 0.009, 0.015], 7)
    for x, z, size, tint in ((0.14, 0.07, 0.066, (0.55, 0.09, 0.05)), (0.17, 0.0, 0.06, (0.5, 0.36, 0.08)), (0.11, -0.085, 0.063, (0.42, 0.13, 0.05))):
        kit.use("wax", tint, wear=0)
        kit.blob((x, 0.026 + size * 0.46, z), (size, size * 0.93, size), 1, 2.1, 0.03, 2)


def feast(kit):
    def linen(u, v):
        x, z = (u - 0.5) * 1.52, (v - 0.5) * 0.4
        return x, 0.004 + 0.0045 * max(0, math.sin(x * 9 + z * 5)) ** 3 + 0.002 * noise.noise((x * 14, z * 14, 0)) + 0.002, z + 0.018 * math.sin(x * 4)

    kit.use("cloth", (0.86, 0.74, 0.55), wear=0)
    kit.sheet(kit.pick(34, 24, 18), kit.pick(8, 6, 5), linen, uv=lambda u, v: (u * 1.52, v * 0.4), edge=0.004)
    with kit.at(-0.08, 0.008, 0.0, yaw=0.16):
        draw_roast(kit)
    with far_sooner(kit):
        with kit.at(0.36, -0.01, 0.0, yaw=0.5):
            draw_loaf(kit)
        lay_places(kit)


def lay_places(kit):
    with kit.at(-0.5, 0.008, 0.03):
        stand_vessel(kit, FAR_CLAY, 0.23, 0.085, 0.045, lambda: draw_jar(kit, 0.23, 0.085, 0.85, 0.045))
    settings = ((-0.52, 0.27, 0.15, 0), (0.1, 0.29, -0.2, 1), (0.6, -0.24, 2.9, 0), (-0.2, -0.29, 3.3, 1))
    for x, z, yaw, is_bowl in settings:
        with kit.at(x, 0, z, yaw=yaw):
            if is_bowl:
                stand_vessel(kit, FAR_CLAY, 0.062, 0.082, 0.082, lambda: draw_bowl(kit, 0.082, (0.34, 0.17, 0.06)))
            else:
                draw_trencher(kit, 0.115)
                kit.use("hewn", (0.62, 0.36, 0.16), wear=0, fine=5)
                kit.blob((0.02, 0.03, 0.01), (0.09, 0.045, 0.07), 1, 2.4, 0.12, 4)
            with kit.upto(2), kit.at(0.15, 0, 0.0, yaw=0.2):
                draw_knife(kit)
    for x, z, yaw, full in ((-0.3, 0.3, 1.1, True), (0.36, 0.25, -0.5, False), (0.38, -0.27, 2.2, True)):
        with kit.at(x, 0, z, yaw=yaw):
            stand_vessel(kit, FAR_WOOD, 0.145, 0.05, 0.05, lambda: draw_tankard(kit, 0.145, 0.05, full))
    with kit.at(0.7, 0.008, 0.06):
        stand_vessel(kit, ("wax", (0.07, 0.13, 0.06)), 0.284, 0.0415, 0.017, lambda: draw_bottle(kit, (0.07, 0.13, 0.06), [(0, 0.006), (0.036, 0), (0.0405, 0.006), (0.0415, 0.05), (0.041, 0.15), (0.034, 0.185), (0.018, 0.212), (0.014, 0.235), (0.0135, 0.27), (0.017, 0.274), (0.017, 0.284)], False))
    kit.use("hewn", (0.8, 0.5, 0.24), wear=0, fine=5)
    for _ in range(14):
        x, z = kit.between(-0.68, 0.68), kit.between(-0.36, 0.36)
        with kit.upto(0):
            kit.box((x, 0.009, z), (kit.between(0.008, 0.02), 0.008, kit.between(0.008, 0.016)), 0.002)


def wall_shelf(kit):
    wall, deep = 0.09, 0.21
    for y in (0.3, 0.7):
        lay_boards(kit, (0, y, wall - deep / 2), (1.12, 0.03, deep), 2, 2, "timber", 0.72, bevel=kit.pick(0.005, 0), rough=0.002)
    for x in (-0.43, 0.45):
        kit.wood("darkwood", 1.3)
        kit.box((x, 0.47, wall - 0.018), (0.07, 0.86, 0.036), kit.pick(0.007, 0), rough=0.002)
        for y in (0.285, 0.685):
            kit.beam((x, y - 0.15, wall - 0.03), (x, y - 0.012, wall - deep + 0.035), 0.045, 0.035)
    with far_sooner(kit):
        stand_top_row(kit, 0.715, wall - deep / 2)
        stand_low_row(kit, 0.315, wall - deep / 2)
        hang_under(kit, 0.285, wall - deep / 2)
    return {"backing": wall, "floor": False}


def stand_top_row(kit, y, z):
    with kit.at(-0.44, y, z, yaw=0.4):
        stand_vessel(kit, FAR_CLAY, 0.2, 0.077, 0.042, lambda: draw_jar(kit, 0.2, 0.077, 0.95, 0.042))
    with kit.at(-0.27, y, z + 0.015):
        stand_vessel(kit, FAR_CLAY, 0.155, 0.066, 0.046, lambda: draw_jar(kit, 0.155, 0.066, 0.7, 0.046))
        with kit.upto(1):
            draw_cloth_cap(kit, 0.155, 0.055)
        with kit.since(2):
            kit.use("cloth", (0.62, 0.5, 0.34), wear=0)
            kit.lathe([(0.066, 0.126), (0.057, 0.157), (0, 0.164)], 12, wobble=0.06)
    with kit.at(0.02, y, z):
        stand_vessel(kit, ("wax", (0.2, 0.09, 0.035)), 0.19, 0.062, 0.0205, lambda: draw_bottle(kit, (0.2, 0.09, 0.035), [(0, 0.005), (0.043, 0), (0.054, 0.012), (0.062, 0.045), (0.058, 0.08), (0.038, 0.115), (0.019, 0.135), (0.016, 0.175), (0.0205, 0.18), (0.0205, 0.19)], True))
    with kit.at(0.14, y, z - 0.02):
        stand_vessel(kit, ("wax", (0.08, 0.13, 0.17)), 0.127, 0.032, 0.0145, lambda: draw_bottle(kit, (0.08, 0.13, 0.17), [(0, 0.004), (0.027, 0), (0.031, 0.005), (0.032, 0.07), (0.029, 0.086), (0.013, 0.1), (0.011, 0.118), (0.0145, 0.121), (0.0145, 0.127)], False))
    for index, tilt in enumerate((0.0, 0.02, 0.17)):
        with kit.at(0.33 + index * 0.047, y, z, yaw=math.pi, roll=-tilt):
            draw_book(kit, 0.04, 0.2 - index * 0.018, 0.13, LEATHERS[index * 2], 0)


def stand_low_row(kit, y, z):
    with kit.upto(2):
        for index in range(4):
            with kit.at(-0.3, y + index * 0.021, z, yaw=index * 1.3):
                draw_trencher(kit, 0.098 - index * 0.004)
    with kit.since(3), kit.at(-0.3, y, z):
        kit.wood("timber", 0.8)
        kit.lathe([(0.082, 0), (0.096, 0.076), (0, 0.07)], 14)
    with kit.at(-0.06, y, z + 0.01):
        stand_vessel(kit, FAR_CLAY, 0.062, 0.075, 0.075, lambda: draw_bowl(kit, 0.075, (0.06, 0.045, 0.03)))
    with kit.at(-0.065, y + 0.034, z + 0.012, yaw=1):
        stand_vessel(kit, FAR_CLAY, 0.062, 0.07, 0.07, lambda: draw_bowl(kit, 0.07, (0.06, 0.045, 0.03)))
    with kit.at(0.17, y, z + 0.01):
        stand_vessel(kit, FAR_CLAY, 0.24, 0.085, 0.05, lambda: draw_jar(kit, 0.24, 0.085, 1.05, 0.05))
    with kit.at(0.34, y, z - 0.02, yaw=0.9):
        stand_vessel(kit, FAR_WOOD, 0.14, 0.047, 0.047, lambda: draw_tankard(kit, 0.14, 0.047, False))


def hang_under(kit, y, z):
    bind_iron(kit)
    for x in (-0.2, 0.0, 0.2):
        with kit.upto(2):
            kit.tube(curve([(x, y + 0.012, z), (x, y - 0.03, z), (x, y - 0.045, z + 0.012), (x, y - 0.03, z + 0.022)], 7), 0.004, 5)
    kit.use("bone", (0.88, 0.76, 0.6), wear=0)
    for index in range(kit.pick(7, 7, 5)):
        with kit.at(-0.2 + kit.between(-0.022, 0.022), y - 0.07 - index * kit.pick(0.027, 0.027, 0.038), z + kit.between(-0.022, 0.022)):
            kit.blob((0, 0, 0), (0.047, 0.043, 0.047), 1, 2.2, 0.06, 3)
    kit.use("steel", PEWTER, wear=0.4)
    with kit.upto(2), kit.at(0.0, y - 0.14, z + 0.012, roll=0.06):
        kit.lathe([(0, 0), (0.038, 0), (0.04, 0.005), (0.036, 0.1), (0.032, 0.1), (0.034, 0.008)], 16)
        kit.tube(curve([(0.036, 0.09, 0), (0.062, 0.085, 0), (0.06, 0.03, 0), (0.037, 0.02, 0)], 8), 0.005, 6)
    kit.use("grass", (0.62, 0.62, 0.36), wear=0)
    for _ in range(kit.pick(7, 7, 4)):
        lean, turn = kit.between(0.01, 0.055), kit.between(0, math.tau)
        kit.tube([(0.2, y - 0.045, z + 0.012), (0.2 + math.cos(turn) * lean * 0.5, y - 0.13, z + math.sin(turn) * lean * 0.5), (0.2 + math.cos(turn) * lean, y - kit.between(0.19, 0.25), z + math.sin(turn) * lean)], [0.004, 0.011, 0.002], 5)


def floor_straw(kit):
    """Солому змело гуртами до ніг і стін: густо, рідко, порожньо, а між стеблами й довкола — потерть."""
    heaps = [(kit.between(-0.75, 0.75), kit.between(-0.5, 0.5), kit.between(0.08, 0.3), kit.between(0, math.tau)) for _ in range(6)]
    kept, wide = kit.pick(300, 110, 40), kit.pick(1, 1.9, 3)

    def drop(share):
        x, z, spread, along = heaps[int(kit.between(0, 1) ** 1.7 * 6)]
        spread *= share
        return max(-0.95, min(0.95, x + kit.dice.gauss(0, spread * 1.3))), max(-0.65, min(0.65, z + kit.dice.gauss(0, spread * 0.8))), along + kit.dice.gauss(0, 0.8)

    for index in range(300):
        x, z, turn = drop(1)
        long, thick, lean, bend, tone = 0.03 + 0.3 * kit.between(0, 1) ** 2.2, kit.between(0.0035, 0.007) * wide, kit.between(0, 0.05), kit.between(-0.03, 0.03), kit.between(0.45, 1.05)
        kit.use("timber", tuple(part * tone for part in STRAW), wear=0)
        if index < kept:
            with kit.at(x, 0.003 + index % 5 * 0.0015, z, yaw=turn, pitch=-lean):
                kit.sheet(1, kit.pick(2, 1), lambda u, v: ((u - 0.5) * thick + bend * long * 4 * math.sin(v * math.pi), 0.004 * math.sin(v * math.pi), (v - 0.5) * long))
    for index in range(420):
        x, z, turn = drop(1.5)
        size, tone = kit.between(0.006, 0.02) * wide, kit.between(0.35, 0.95)
        kit.use("timber", tuple(part * tone for part in STRAW), wear=0)
        if index < kit.pick(420, 40, 0):
            with kit.at(x, 0.002, z, yaw=turn):
                kit.sheet(1, 1, lambda u, v: ((u - 0.5) * size * 0.6 * (1.4 - v), 0, (v - 0.5) * size * 1.6))


MODELS = {"hide": hide, "feast": feast, "wallShelf": wall_shelf, "floorStraw": floor_straw}
