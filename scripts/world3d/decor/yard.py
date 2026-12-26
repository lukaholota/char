"""Сільське подвірʼя: грядка, дровітня, гній, сіно під стіною, жердяна огорожа та хвіртка."""
import math

from mathutils import noise

from kit import curve
from parts import bind_iron
from yard_work import MODELS as YARD_WORK

STRAW = (1.12, 0.98, 0.72)
SOIL = (0.62, 0.5, 0.4)
LEAF = (0.2, 0.31, 0.12)
BUTT = (1.5, 1.28, 0.98)
POST_X, POST_FOOT = 0.99, -0.3


def smooth(share):
    share = max(0.0, min(1.0, share))
    return share * share * (3 - 2 * share)


def lay_straw(kit, count, find_spot, long, tone=STRAW):
    """Пасмо лежить на поверхні find_spot(вздовж, униз) і сповзає нею; здалеку їх менше, але вони ширші."""
    kept, wide = kit.pick(count, count // 5, count // 9), kit.pick(1, 2.3, 3.2)
    for index in range(count):
        along, down, drift = (index * 0.618) % 1, kit.between(0.04, 0.9), kit.between(-0.05, 0.05)
        reach, thick, shade, lift = kit.between(0.5, 1) * long, kit.between(0.006, 0.02) * wide, kit.between(0.55, 1.2), kit.between(0.006, 0.03)
        kit.use("thatch", tuple(part * shade for part in tone), wear=0)
        if index >= kept:
            continue
        start, end = find_spot(along, down), find_spot(along + drift, min(1, down + reach))
        middle = [(a + b) / 2 for a, b in zip(find_spot(along + drift / 2, min(1, down + reach / 2)), [(a + b) / 2 for a, b in zip(start, end)])]
        line = [start, middle, end]
        kit.sheet(1, 2, lambda u, v: (line[round(v * 2)][0] + (u - 0.5) * thick, line[round(v * 2)][1] + lift * (1 if v == 0.5 else 0.7), line[round(v * 2)][2] - lift * (1 if v == 0.5 else 0.6)))


def draw_log_end(kit, x, y, z, radius, long, sides=9):
    """Поліно вздовж Z: кора навколо, спереду світлий торець."""
    lean = kit.between(-0.012, 0.012)
    tone = kit.between(0.7, 1.15)
    kit.use("bark", (0.72 * tone, 0.62 * tone, 0.52 * tone), wear=0)
    kit.tube([(x, y, z), (x + lean, y, z + long)], radius, sides, caps=False)
    tone = kit.between(0.72, 1.05)
    kit.use("timber", lambda spot: [part * tone * (0.62 if math.hypot(spot[0], spot[2]) > radius * 0.5 else 1) for part in BUTT], wear=0)
    with kit.at(x, y, z, pitch=-math.pi / 2):
        kit.lathe([(radius, -0.001), (0, 0.004)], sides)


def draw_split_log(kit, x, y, z, radius, long):
    """Колоте поліно: клин світлого дерева з корою лише зовні."""
    tone, turn = kit.between(0.75, 1.1), kit.between(0, math.tau)
    kit.use("timber", tuple(part * tone for part in BUTT), wear=0)
    outline = [(math.cos(turn + step) * radius * reach, math.sin(turn + step) * radius * reach) for step, reach in ((0, 1.08), (1.5, 0.98), (2.9, 1.1), (4.5, 0.72))]
    with kit.at(x, y, z + long / 2):
        kit.plate(outline, long, 0, grain=2)


def woodshed(kit):
    """Чотири стовпи, глуха спина до стіни, похилий ґонтовий дашок; дрова складено нерівно, з одного боку вже беруть."""
    half, back, front = 1.13, 0.48, -0.44
    kit.wood("darkwood", 1.2)
    for side in (-1, 1):
        for z, high in ((front, 1.78), (back - 0.03, 1.52)):
            kit.beam((side * half, 0, z), (side * (half - 0.01), high, z), 0.105, bevel=kit.pick(0.012, 0))
        kit.beam((side * (half - 0.02), 1.72, front - 0.08), (side * (half - 0.02), 1.48, back + 0.02), 0.08, 0.09, bevel=kit.pick(None, 0))
    kit.beam((-half - 0.06, 1.75, front), (half + 0.06, 1.73, front), 0.09, 0.11, bevel=kit.pick(None, 0))
    boards = kit.pick(9, 9, 3)
    for index in range(boards):
        kit.wood("planks", 0.72, 0.2)
        kit.box((-1.125 + (index + 0.5) * 2.25 / boards, 0.77, back + index % 2 * 0.02), (2.25 / boards + 0.025, 1.5 + kit.between(-0.06, 0.02), 0.025), kit.pick(0.003, 0))
    for side in (-1, 1):
        for y in (0.42, 0.86, 1.3):
            kit.wood("planks", 0.85, 0.2)
            kit.box((side * (half + 0.045), y + kit.between(-0.03, 0.03), 0.0), (0.024, 0.17, 0.95), kit.pick(0.003, 0), turn=(kit.between(-0.03, 0.03), 0, 0))
    draw_shed_roof(kit)
    kit.wood("darkwood", 1.0)
    kit.beam((-1.05, 0.05, front + 0.2), (1.05, 0.05, front + 0.2), 0.08, 0.08, bevel=kit.pick(None, 0))
    stack_logs(kit, front + 0.03)
    return {"backing": 0.5}


def draw_shed_roof(kit):
    pitch, rows = 0.26, 4
    for row in range(rows):
        at = -1.2
        while at < 1.17:
            wide = min(kit.between(0.16, 0.34) * kit.pick(1, 2.1, 3.6), 1.2 - at)
            z = 0.42 - row * 0.29
            kit.wood("shingle", 1.0, 0.24)
            slip = kit.between(-0.03, 0.03)
            kit.box((at + wide / 2, 1.565 + (0.42 - z) * math.tan(pitch) + kit.between(0, 0.012), z + slip), (wide - 0.012, 0.028, 0.34), kit.pick(0.004, 0), cuts=0, turn=(pitch - 0.07, kit.between(-0.015, 0.015), 0))
            at += wide
    kit.wood("planks", 0.55)
    kit.box((0, 1.655, -0.02), (2.36, 0.02, 1.06), 0, cuts=0, turn=(pitch, 0, 0))


def stack_logs(kit, front):
    """Ряди врозбіг; верх складеного ламаний: ліворуч дров більше, праворуч уже взяли."""
    big = kit.pick(1, 1.7, 2.5)
    # темна серцевина нижча за верхній ряд: між полінами не світиться, а згори її не видно
    kit.use("bark", (0.3, 0.26, 0.22), wear=0)
    for left, right, top in ((-1.04, -0.36, 1.1), (-0.36, 0.0, 0.86), (0.0, 1.04, 0.52)):
        kit.box(((left + right) / 2, 0.06 + top / 2, front + 0.33), (right - left, top - 0.06, 0.55), 0, cuts=0, rough=0)
    y, row = 0.17, 0
    while y < 1.36:
        x = -1.03 + (row % 2) * 0.07
        while x < 1.04:
            radius = kit.between(0.055, 0.092) * big
            x += radius
            limit = 1.34 if x < -0.35 else 1.34 - smooth((x + 0.35) / 0.8) * 0.62 + 0.08 * math.sin(x * 9)
            if y < limit and x < 1.06:
                draw = draw_split_log if kit.between(0, 1) < 0.42 else draw_log_end
                draw(kit, x, y + kit.between(-0.012, 0.012), front + kit.between(-0.05, 0.05), radius * 1.06, kit.pick(0.62, 0.55, 0.5))
            x += radius
        y += 0.142 * big
        row += 1


def heap_spot(kit, wide, deep, high, flat_back, seed):
    """Купа під стіною: гребінь ззаду нерівний, низ розповзається. along — уздовж краю від лівого кута до правого, down — від гребеня до землі."""
    def find(along, down):
        along = max(0.0, min(1.0, along))
        turn = math.pi * along
        out = down ** 0.72
        lumps = 1 + 0.11 * noise.noise((along * 4.2 + seed, down * 2.1, seed)) + 0.05 * noise.noise((along * 13, down * 7, seed))
        x = -math.cos(turn) * (0.28 + 0.72 * out) * wide * (0.96 + 0.06 * (lumps - 1) * 5)
        z = flat_back - math.sin(turn) ** 0.75 * out * deep * lumps
        crest = high * (1 - 0.13 * (0.5 + 0.5 * math.sin(along * 5.1 + seed)) - 0.3 * abs(2 * along - 1) ** 3)
        y = crest * max(0.0, 1 - down ** 2.1) * (0.95 + 0.4 * (lumps - 1))
        return min(wide, max(-wide, x)), y, max(flat_back - deep, z)
    return find


def draw_heap(kit, find, columns, rows, layer, tint, back):
    kit.use(layer, tint, wear=0)
    kit.sheet(columns, rows, lambda u, v: find(1 - u, v))
    # спина: глуха, щоб купа не світилася наскрізь, коли стоїть без стіни
    kit.sheet(columns, 1, lambda u, v: (find(u, 0)[0] if v == 0 else find(u, 0)[0] * 1.02, find(u, 0)[1] * (1 - v), back))
    for side in (0, 1):
        with kit.upto(1):
            kit.sheet(1, rows, lambda u, v: (find(side, v)[0], find(side, v)[1] * (u if side else 1 - u), back))


def hay_lean(kit):
    find = heap_spot(kit, 0.99, 0.98, 1.5, 0.49, 3.7)
    draw_heap(kit, find, 30, 14, "thatch", lambda spot: [part * (0.62 + 0.42 * min(1, spot[1] / 0.5) + 0.35 * noise.noise(spot * 4.1)) for part in STRAW], 0.49)
    lay_straw(kit, 190, find, 0.3, (1.45, 1.27, 0.93))
    # вила встромлено в сіно: держак видно здалеку
    kit.wood("timber", 1.1)
    kit.tube([(0.3, 0.62, 0.0), (0.42, 0.98, -0.24), (0.55, 1.34, -0.47)], [0.017, 0.016, 0.015], 7)
    return {"backing": 0.5}


def mound_spot(along, down):
    """Купа стоїть серед двору, тож схил обходить її довкола; верх збито набік вилами."""
    turn, out = 2 * math.pi * along, min(1.0, max(0.0, down)) ** 0.8
    x, z = math.cos(turn), math.sin(turn)
    lumps = noise.noise((x * 1.7 * out + 8.2, z * 1.7 * out, down)) + 0.45 * noise.noise((x * 5 * out, z * 5 * out + 3, down * 4))
    foot = 0.86 + 0.13 * noise.noise((x * 1.4, z * 1.4, 8.2)) + 0.05 * noise.noise((x * 4, z * 4, 1.1))
    lean = 0.1 * (1 - out)
    return x * out * foot * 1.06 + lean, max(0.0, 0.66 * (1 - out ** 1.9) * (1 + 0.32 * lumps)) - 0.02 * down, (z * out * foot * 0.74 - lean)


def dung_heap(kit):
    kit.use("earth", lambda spot: [part * (0.75 + 0.6 * noise.noise(spot * 5.3) + 0.25 * noise.noise(spot * 17)) for part in (0.5, 0.4, 0.29)], wear=0)
    kit.sheet(28, 9, lambda u, v: mound_spot(1 - u, v))
    lay_straw(kit, 110, mound_spot, 0.2, (0.78, 0.62, 0.38))
    for index in range(16):
        spot, tone = mound_spot(index * 0.618 % 1, kit.between(0.25, 0.97)), kit.between(0.55, 1.0)
        kit.use("earth", (0.5 * tone, 0.39 * tone, 0.27 * tone), wear=0)
        size = kit.between(0.06, 0.15)
        with kit.upto(1 if size > 0.13 else 0):
            kit.blob((spot[0] * 0.96, spot[1] + size * 0.08, spot[2] * 0.96), (size * 1.3, size * 0.7, size), 1, 2.2, 0.3)


def draw_cabbage(kit, x, y, z, size):
    tone = kit.between(0.8, 1.2)
    kit.use("cloth", (0.4 * tone, 0.45 * tone, 0.15 * tone), wear=0)
    kit.blob((x, y + size * 0.42, z), (size * 0.86, size * 0.8, size * 0.86), 1, 2.2, 0.12)
    for leaf in range(kit.pick(8, 4)):
        turn, wide = leaf / kit.pick(8, 4) * math.tau + size * 40, size * kit.pick(0.44, 0.72)
        shade = kit.between(0.7, 1.15)
        kit.use("cloth", (0.21 * shade, 0.31 * shade, 0.09 * shade), wear=0)
        with kit.at(x, y, z, yaw=turn):
            for side in kit.pick((0, 1), (0, 1), (1,)):
                kit.sheet(kit.pick(2, 2, 1), 3, lambda u, v: ((u - 0.5) * (1 if side else -1) * wide * 2 * math.sin(0.35 + v * 2.2), 0.015 + size * (0.95 * v - 0.35 * v * v) + abs(u - 0.5) * size * 0.35 - side * 0.002, size * (0.26 + 0.52 * math.sin(v * 1.9))))


def draw_leek(kit, x, y, z, high):
    for blade in range(kit.pick(6, 2, 2)):
        turn, tone, lean = blade * 2.4 + x * 9, kit.between(0.75, 1.25), kit.between(0.25, 0.8)
        kit.use("cloth", tuple(part * tone for part in LEAF), wear=0)
        reach = high * lean
        path = [(0, 0, 0), (math.sin(turn) * reach * 0.3, high * 0.62, math.cos(turn) * reach * 0.3), (math.sin(turn) * reach, high * (0.95 - lean * 0.3), math.cos(turn) * reach)]
        with kit.at(x, y, z), kit.upto(0):
            kit.tube(path, [0.011, 0.013, 0.002], 4, caps=False, flat=0.3)
        side = kit.pick(0, 0.022, 0.034)
        with kit.at(x, y, z), kit.since(1):
            for way in (-1, 1):
                kit.sheet(1, 1, lambda u, v: (path[2 if v else 0][0] + (u - 0.5) * way * side * (1.6 - v) * math.cos(turn), path[2 if v else 0][1], path[2 if v else 0][2] - (u - 0.5) * way * side * (1.6 - v) * math.sin(turn)))


def garden_bed(kit):
    """Дві гряди в обкладі з лежнів: капуста й цибуля, де-не-де порожнє місце."""
    ridge = lambda x, z: 0.045 + 0.11 * abs(math.sin((z + 0.44) / 0.88 * math.tau)) ** 0.8 * smooth((1 - abs(x)) / 0.09) + 0.022 * noise.noise((x * 7, z * 9, 2.2))
    kit.use("earth", lambda spot: [part * (0.72 + 2.4 * max(0, spot[1] - 0.04)) * (1 + 0.35 * noise.noise(spot * 13)) for part in SOIL], wear=0)
    kit.sheet(kit.pick(30, 14, 14), kit.pick(16, 13, 18), lambda u, v: (u * 1.94 - 0.97, ridge(u * 1.94 - 0.97, v * 0.88 - 0.44), v * 0.88 - 0.44))
    for side in (-1, 1):
        kit.wood("bark", 0.85)
        bend = kit.between(-0.012, 0.012)
        kit.tube([(-1.0, 0.045, side * 0.455), (0, 0.05, side * 0.455 + bend), (1.0, 0.045, side * 0.455)], [0.062, 0.057, 0.052], 8)
        kit.tube([(side * 0.965, 0.04, -0.4), (side * 0.965, 0.04, 0.4)], 0.045, 7, caps=False)
        for x in (-0.62, 0.58):
            kit.wood("darkwood", 1.2)
            kit.beam((x, -0.05, side * 0.52), (x + 0.01, 0.17, side * 0.525), 0.04, 0.035)
    for index in range(5):
        x = -0.76 + index * 0.37 + kit.between(-0.03, 0.03)
        size = kit.between(0.2, 0.27)
        if index != 3:
            draw_cabbage(kit, x, 0.14, 0.22 + kit.between(-0.02, 0.02), size)
    for index in range(15):
        x, high = -0.86 + index * 0.123 + kit.between(-0.02, 0.02), kit.between(0.17, 0.24)
        if index not in (6, 7) and (kit.level < 2 or index % 2):
            draw_leek(kit, x, 0.14, -0.22 + kit.between(-0.03, 0.03), high)


def stand_post(kit, x, high, radius, lean=0.0):
    kit.wood("bark", 0.8)
    kit.tube([(x, POST_FOOT, 0), (x + lean, high - 0.03, 0)], [radius, radius * 0.88], 9)
    tone = kit.between(0.8, 1)
    kit.use("timber", tuple(part * tone * 0.75 for part in BUTT), wear=0)
    with kit.at(x + lean, high - 0.032, 0, roll=0.12):
        kit.lathe([(radius * 0.9, 0), (radius * 0.72, 0.022), (0, 0.032)], 9)


def tie_rail(kit, x, y, z):
    kit.use("cloth", (0.3, 0.22, 0.13), wear=0)
    with kit.upto(0):
        for turn in range(2):
            with kit.at(x, y + turn * 0.018 - 0.01, z, roll=0.35 - turn * 0.6):
                kit.tube([(math.sin(step / 8 * math.tau) * 0.066, 0, math.cos(step / 8 * math.tau) * 0.085) for step in range(8)], 0.007, 4, is_loop=True)
    if kit.level == 1:
        kit.box((x, y, z), (0.126, 0.03, 0.16), 0, cuts=0, rough=0, turn=(0, 0, 0.2))


def lay_rail(kit, start, end, radius, bend):
    tone = kit.between(0.75, 1.1)
    kit.use("bark", (0.92 * tone, 0.84 * tone, 0.72 * tone), wear=0)
    middle = [(a + b) / 2 + way for a, b, way in zip(start, end, (0, bend, bend * 0.6))]
    parts = kit.pick(6, 3, 2)
    kit.tube(curve([start, middle, end], parts), [radius * (1 - 0.3 * index / parts) for index in range(parts + 1)], 7, caps=kit.level < 2)


def pole_fence(kit):
    """Ліва стійка товща за праву: у сусідніх секцій вони стають в одну."""
    stand_post(kit, -POST_X, 1.0, 0.058)
    stand_post(kit, POST_X, 0.985, 0.05)
    stand_post(kit, 0.04, 0.93, 0.042, 0.03)
    for index, (left, right, bend) in enumerate(((0.3, 0.26, -0.02), (0.56, 0.61, 0.025), (0.85, 0.82, -0.03))):
        z = -0.055 if index % 2 else 0.05
        lay_rail(kit, (-1.025, left, z), (1.025, right, z * 0.9), 0.036, bend)
        tie_rail(kit, -POST_X, left, z * 0.4)
        tie_rail(kit, POST_X, right, z * 0.4)
    # підпірка навскіс: рівні жердини без неї читаються драбиною
    lay_rail(kit, (-0.62, 0.02, -0.075), (0.5, 0.95, -0.075), 0.026, 0.01)


def wicket_gate(kit):
    """Хвіртка відчинена всередину двору, до +Z: між стійками вільно пройти."""
    stand_post(kit, -POST_X, 1.0, 0.058)
    stand_post(kit, POST_X, 0.985, 0.05)
    for side in (-1, 1):
        stand_post(kit, side * 0.66, 1.15, 0.062, side * 0.01)
        for y in (0.32, 0.6, 0.86):
            lay_rail(kit, (side * 1.03, y, 0.03), (side * 0.6, y + kit.between(-0.03, 0.03), 0.03), 0.032, 0.0)
    with kit.at(-0.6, 0, 0.05, yaw=-1.36):
        for index in range(7):
            kit.wood("planks", 0.95, 0.2)
            top = 0.92 + 0.07 * math.sin((index + 0.5) / 7 * math.pi) + kit.between(-0.02, 0.02)
            kit.box((0.1 + index * 0.148, (0.09 + top) / 2, 0), (0.1, top - 0.09, 0.022), kit.pick(0.004, 0))
        kit.wood("darkwood", 1.2)
        for y in (0.27, 0.76):
            kit.box((0.54, y, 0.026), (1.06, 0.075, 0.03), kit.pick(0.005, 0))
        kit.beam((0.08, 0.29, 0.024), (1.0, 0.74, 0.024), 0.028, 0.07)
        with kit.upto(1):
            bind_iron(kit)
            for y in (0.27, 0.76):
                kit.box((0.12, y, 0.044), (0.26, 0.034, 0.007), kit.pick(0.002, 0))


# yard.bin стоїть на межі 80 КБ: наступна модель двору йде в інший пак.
MODELS = {"gardenBed": garden_bed, "woodshed": woodshed, "dungHeap": dung_heap, "hayLean": hay_lean, "poleFence": pole_fence, "wicketGate": wicket_gate, **YARD_WORK}
