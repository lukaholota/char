"""Меблі кабінету: книжкова шафа, гардероб, письмовий стіл, крісло."""
import math

from kit import curve
from furniture import lay_scrubbed
from parts import LEATHERS, PAGES, bind_iron, draw_book, lay_boards, turn_post

BRASS = (0.8, 0.68, 0.5)


def draw_carcass(kit, wide, high, deep, shelves):
    """Спільний короб шафи: боки, задня стінка, полиці, цоколь і карниз."""
    for side in (-1, 1):
        kit.wood("darkwood", 1.25)
        kit.box((side * (wide / 2 - 0.045), high / 2 - 0.02, 0.01), (0.042, high - 0.1, deep - 0.05), 0.007, rough=0.002)
    lay_boards(kit, (0, high / 2, deep / 2 - 0.025), (wide - 0.13, high - 0.12, 0.02), 6, 0, "darkwood", 1.05, bevel=0.003)
    kit.wood("darkwood", 0.6)
    kit.box((0, high / 2, deep / 2 - 0.011), (wide - 0.1, high - 0.12, 0.008), 0, cuts=0)
    for y in shelves:
        kit.wood("darkwood", 1.5)
        kit.box((0, y - 0.015, 0), (wide - 0.13, 0.03, deep - 0.07), 0.005, rough=0.002)
    for step, (y, tall, out) in enumerate(((high - 0.095, 0.05, 0.0), (high - 0.05, 0.04, 0.016), (high - 0.016, 0.032, 0.034))):
        kit.wood("darkwood", 1.3 - step * 0.05)
        kit.box((0, y, -out / 2), (wide - 0.068 + out * 2, tall, deep - 0.04 + out), 0.009)
    kit.wood("darkwood", 1.15)
    front = -deep / 2 + 0.03
    with kit.at(0, 0, front):
        kit.plate([(-wide / 2 + 0.01, 0), (-wide / 2 + 0.13, 0), (-wide / 2 + 0.19, 0.045), (wide / 2 - 0.19, 0.045), (wide / 2 - 0.13, 0), (wide / 2 - 0.01, 0), (wide / 2 - 0.01, 0.105), (-wide / 2 + 0.01, 0.105)], 0.032, 0.008)
    for side in (-1, 1):
        kit.wood("darkwood", 1.15)
        kit.box((side * (wide / 2 - 0.022), 0.052, 0.015), (0.026, 0.104, deep - 0.06), 0.007)


def bookcase(kit):
    wide, high, deep = 1.26, 2.1, 0.4
    shelves = [0.13 + row * 0.374 for row in range(5)]
    draw_carcass(kit, wide, high, deep, shelves)
    for side in (-1, 1):
        kit.wood("darkwood", 1.4)
        kit.box((side * (wide / 2 - 0.04), high / 2 - 0.01, -deep / 2 + 0.032), (0.062, high - 0.24, 0.026), 0.007)
    for row, y in enumerate(shelves):
        draw_shelf_row(kit, row, y, wide / 2 - 0.08, -deep / 2 + 0.06)


def draw_shelf_row(kit, row, y, half, front):
    gap_at = kit.between(-half * 0.55, half * 0.4)
    x, gap_wide = -half, (0.2, 0.26, 0.17, 0.3, 0.22)[row]
    is_filled = False
    while x < half - 0.03:
        if not is_filled and x > gap_at:
            draw_keepsake(kit, row, x + gap_wide / 2 + 0.035, y, front + 0.12)
            x, is_filled = x + gap_wide + 0.05, True
            continue
        count, tall, deep = kit.dice.randint(2, 5), kit.between(0.2, 0.31), kit.between(0.15, 0.21)
        tint, start = LEATHERS[kit.dice.randrange(len(LEATHERS))], x
        for _ in range(count):
            thick = kit.between(0.03, 0.068)
            own = tall + kit.between(-0.012, 0.012)
            tone = kit.between(0.82, 1.18)
            if x + thick > half:
                break
            leans = not is_filled and x + thick > gap_at
            with kit.upto(1), kit.at(x + thick / 2, y, front + deep / 2 + kit.between(0, 0.014), roll=-0.16 if leans else 0):
                draw_book(kit, thick - 0.0015, own, deep, tuple(part * tone for part in tint))
            x += thick + (own * 0.15 if leans else 0)
        with kit.since(2):
            kit.use("leather", tint, wear=0)
            kit.box(((start + x) / 2, y + tall / 2, front + deep / 2 + 0.007), (max(0.02, x - start - 0.002), tall, deep), 0, cuts=0)


def draw_keepsake(kit, row, x, y, z):
    """Дрібниця в проміжку між книжками."""
    with kit.at(x, y, z), kit.upto(1):
        if row in (0, 3):
            for index, (dx, dy, tilt) in enumerate(((-0.05, 0.03, 0.1), (0.02, 0.03, -0.2), (-0.015, 0.082, 0.05))):
                kit.use("cloth", tuple(part * (1 - index * 0.07) for part in PAGES), wear=0)
                with kit.at(dx, dy, 0, yaw=tilt):
                    kit.tube([(0, 0, -0.12), (0, 0, 0.12)], 0.028, 12)
        elif row == 1:
            kit.use("gold", BRASS, wear=0.5)
            kit.lathe([(0, 0), (0.055, 0), (0.058, 0.006), (0.03, 0.016), (0.012, 0.03), (0.012, 0.05), (0.02, 0.058), (0.01, 0.066), (0, 0.068)], 16)
            kit.use("copper", (0.7, 0.75, 0.62), wear=0.4)
            kit.blob((0, 0.13, 0), (0.12, 0.12, 0.12), 2)
            kit.use("gold", BRASS, wear=0.5)
            kit.tube([(math.sin(turn / 14 * math.tau) * 0.071, 0.13 + math.cos(turn / 14 * math.tau) * 0.071, math.sin(turn / 14 * math.tau) * 0.02) for turn in range(14)], 0.0035, 5, is_loop=True)
        elif row == 2:
            kit.use("wax", (0.5, 0.27, 0.16), wear=0)
            kit.lathe([(0, 0), (0.04, 0), (0.06, 0.03), (0.064, 0.08), (0.05, 0.125), (0.036, 0.14), (0.042, 0.152), (0.036, 0.152), (0.03, 0.13), (0, 0.12)], 16)
        else:
            for index, (tall, tint) in enumerate(((0.045, LEATHERS[0]), (0.034, LEATHERS[2]), (0.05, LEATHERS[3]))):
                low = (0, 0.046, 0.081)[index]
                with kit.at(0.09, low + tall / 2, 0, yaw=(0.06, -0.1, 0.17)[index], roll=math.pi / 2):
                    draw_book(kit, tall, 0.19 - index * 0.012, 0.14 - index * 0.01, tint, 3)


def draw_door(kit, x, y, wide, high, z, hinge):
    """Стулка на фільонці: рама з чотирьох брусків і скошене дзеркало."""
    rail = 0.075
    for side in (-1, 1):
        kit.wood("darkwood", 1.45)
        kit.box((x + side * (wide - rail) / 2, y, z), (rail, high, 0.03), 0.006)
    for side in (-1, 0, 1):
        kit.wood("darkwood", 1.4)
        kit.box((x, y + side * (high - rail) / 2 + (0.12 if side == 0 else 0), z + 0.001), (wide - rail * 2 + 0.004, rail, 0.027), 0.005)
    for low, tall in ((y - high / 2 + rail, high / 2 + 0.12 - rail * 1.5), (y + 0.12 + rail / 2, high / 2 - 0.12 - rail * 1.5)):
        kit.wood("darkwood", 1.55)
        kit.box((x, low + tall / 2, z + 0.008), (wide - rail * 2 + 0.01, tall + 0.01, 0.014), 0)
        kit.wood("darkwood", 1.6)
        kit.box((x, low + tall / 2, z - 0.002), (wide - rail * 2 - 0.035, tall - 0.035, 0.018), 0.012)
    bind_iron(kit)
    edge = x + hinge * wide / 2
    for share in (-0.36, 0.38):
        level = y + share * high
        with kit.at(edge, level, z - 0.017):
            tip = -hinge * wide * 0.62
            outline = [(0, -0.019), (tip * 0.72, -0.012), (tip * 0.8, -0.022), (tip, 0), (tip * 0.8, 0.022), (tip * 0.72, 0.012), (0, 0.019)]
            kit.plate(outline if tip > 0 else outline[::-1], 0.006, 0.002)
            for share_ in (0.12, 0.4, 0.66):
                kit.stud((tip * share_, 0, -0.003), (0, 0, -1), 0.007)
            kit.tube([(hinge * 0.006, -0.03, -0.004), (hinge * 0.006, 0.03, -0.004)], 0.009, 8)
    ring_x = x - hinge * (wide / 2 - rail / 2)
    kit.stud((ring_x, y + 0.02, z - 0.014), (0, 0, -1), 0.02, 0.01)
    with kit.upto(1):
        kit.tube([(ring_x + math.sin(turn / 12 * math.tau) * 0.026, y - 0.008 + math.cos(turn / 12 * math.tau) * 0.026, z - 0.026) for turn in range(12)], 0.0048, 6, is_loop=True)


def wardrobe(kit):
    wide, high, deep = 1.26, 2.05, 0.58
    draw_carcass(kit, wide, high, deep, [0.13, high - 0.12])
    front = -deep / 2 + 0.034
    for x in (-(wide / 2 - 0.05), 0, wide / 2 - 0.05):
        kit.wood("darkwood", 1.2)
        kit.box((x, high / 2, front + (0.012 if x == 0 else 0)), (0.075 if x else 0.05, high - 0.22, 0.03), 0.008)
    for hinge in (-1, 1):
        draw_door(kit, hinge * 0.279, high / 2 - 0.002, 0.548, high - 0.235, front - 0.012, hinge)


def desk(kit):
    top, wide, deep = 0.77, 1.4, 0.7
    lay_scrubbed(kit, (0, top - 0.018, 0), (wide, 0.036, deep), 4, 0.94, bevel=0.009, rough=0.002)
    for x in (-0.6, 0.6):
        for z in (-0.27, 0.27):
            kit.wood("timber", 0.72)
            kit.box((x, 0.65, z), (0.075, 0.168, 0.075), 0.007)
            kit.wood("timber", 0.72)
            with kit.at(x, 0.115, z):
                kit.lathe(turn_post(0.455, 0.036), 14)
            kit.wood("timber", 0.72)
            kit.box((x, 0.085, z), (0.07, 0.07, 0.07), 0.007)
            kit.wood("timber", 0.65)
            with kit.at(x, 0, z):
                kit.lathe([(0, 0), (0.024, 0), (0.036, 0.012), (0.037, 0.026), (0.024, 0.045), (0.024, 0.055)], 12)
        kit.wood("timber", 0.76)
        kit.box((x, 0.655, 0), (0.026, 0.14, 0.48), 0.004)
        kit.wood("timber", 0.76)
        kit.box((x, 0.085, 0), (0.045, 0.036, 0.48), 0.007)
    kit.wood("timber", 0.78)
    kit.box((0, 0.085, 0.0), (1.17, 0.036, 0.055), 0.008)
    kit.wood("timber", 0.76)
    kit.box((0, 0.655, 0.27), (1.14, 0.14, 0.024), 0.004)
    for y in (0.592, 0.725):
        kit.wood("timber", 0.74)
        kit.box((0, y, -0.27), (1.14, 0.02, 0.05), 0.004)
    for x in (-0.38, 0.0, 0.38):
        kit.wood("timber", 0.86)
        kit.box((x, 0.658, -0.283), (0.362, 0.108, 0.024), 0.004)
        kit.wood("timber", 0.92)
        kit.box((x, 0.658, -0.291), (0.31, 0.066, 0.018), 0.008)
        kit.use("gold", BRASS, wear=0.6)
        with kit.at(x, 0.658, -0.3, pitch=-math.pi / 2), kit.upto(1):
            kit.lathe([(0, -0.004), (0.017, -0.004), (0.017, 0.002), (0.007, 0.006), (0.007, 0.014), (0.0135, 0.021), (0.012, 0.028), (0, 0.032)], 12)
    draw_writing_set(kit, top)


def draw_writing_set(kit, top):
    with kit.at(-0.08, top, -0.08, yaw=0.12):
        kit.use("cloth", PAGES, wear=0)
        kit.sheet(6, 8, lambda u, v: ((u - 0.5) * 0.3, 0.003 + 0.02 * max(0, v - 0.75) ** 2 * 16 * 0.6 + 0.006 * math.sin(u * math.pi) * (1 - v), (v - 0.5) * 0.42), edge=0.0012)
    with kit.at(0.46, top, 0.1, yaw=0.35):
        for index, (tall, tint) in enumerate(((0.052, LEATHERS[1]), (0.04, LEATHERS[0]))):
            with kit.at(0.12, (0, 0.053)[index] + tall / 2, 0, yaw=index * -0.24, roll=math.pi / 2):
                draw_book(kit, tall, 0.27 - index * 0.03, 0.19 - index * 0.02, tint, 4)
    with kit.at(0.21, top, 0.02):
        kit.use("copper", (0.62, 0.6, 0.56), wear=0.6)
        kit.lathe([(0, 0), (0.036, 0), (0.039, 0.006), (0.034, 0.018), (0.036, 0.034), (0.026, 0.046), (0.015, 0.05), (0.017, 0.056), (0.013, 0.056), (0.012, 0.045), (0, 0.044)], 14)
        kit.use("cloth", (1.35, 1.3, 1.2), wear=0, sway=0.0)
        spine = curve([(0.004, 0.03, 0), (0.02, 0.11, 0.006), (0.05, 0.19, 0.016), (0.095, 0.255, 0.03)], 10)
        with kit.upto(1):
            kit.tube(spine, 0.0016, 5)
            for side in (-1, 1):
                for back in (0, 1):
                    kit.sheet(1, 10, lambda u, v: quill_spot(spine, (1 - u if back else u) - (side < 0), v))


def quill_spot(spine, across, along):
    at = 0.3 + 0.7 * along
    index = min(len(spine) - 2, int(at * (len(spine) - 1)))
    spot = spine[index].lerp(spine[index + 1], at * (len(spine) - 1) - index)
    way = (spine[index + 1] - spine[index]).normalized()
    reach = 0.021 * math.sin(min(1, along * 1.35 + 0.1) * math.pi * 0.62) * (1 - max(0, along - 0.8) * 3.6)
    return spot + way.cross((0, 0, 1)).normalized() * -across * reach + way * abs(across) * 0.012


def armchair(kit):
    half, seat, front, back = 0.3, 0.42, -0.27, 0.26
    for side in (-1, 1):
        kit.wood("darkwood", 1.2)
        kit.box((side * half, 0.07, front), (0.068, 0.14, 0.068), 0.009)
        kit.wood("darkwood", 1.2)
        with kit.at(side * half, 0.14, front):
            kit.lathe(turn_post(0.16, 0.03), 12)
        kit.wood("darkwood", 1.2)
        kit.box((side * half, 0.36, front), (0.068, 0.13, 0.068), 0.009)
        kit.wood("darkwood", 1.2)
        with kit.at(side * half, 0.425, front):
            kit.lathe(turn_post(0.22, 0.03), 12)
        kit.wood("darkwood", 1.15)
        kit.beam((side * half, 0, back + 0.03), (side * half, 0.46, back), 0.062, 0.062, bevel=0.009)
        kit.beam((side * half, 0.45, back), (side * half, 1.16, back + 0.065), 0.06, 0.056, bevel=0.009)
        kit.wood("darkwood", 1.35)
        with kit.at(side * half, 1.155, back + 0.065):
            kit.lathe([(0.026, 0), (0.036, 0.006), (0.036, 0.014), (0.016, 0.024), (0.03, 0.044), (0.034, 0.058), (0.026, 0.074), (0.008, 0.086), (0, 0.096)], 14)
        kit.wood("darkwood", 1.4)
        with kit.at(side * half, 0, 0, yaw=-math.pi / 2):
            arm = [(-0.35, 0.632), (-0.33, 0.608), (-0.29, 0.6), (-0.26, 0.64), (-0.1, 0.65), (0.1, 0.636), (0.275, 0.65), (0.275, 0.7), (0.1, 0.682), (-0.1, 0.7), (-0.25, 0.7), (-0.32, 0.69), (-0.352, 0.665)]
            kit.plate(arm, 0.07, 0.011)
        kit.wood("darkwood", 1.2)
        kit.box((side * half, 0.36, 0), (0.034, 0.09, 0.49), 0.007)
        kit.wood("darkwood", 1.15)
        kit.box((side * half, 0.1, 0.01), (0.036, 0.036, 0.51), 0.008)
    for z, y, tall in ((front, 0.36, 0.09), (back, 0.36, 0.09), (0.0, 0.1, 0.036)):
        kit.wood("darkwood", 1.2)
        kit.box((0, y, z), (half * 2 - 0.05, tall, 0.034), 0.007)
    crest = [(-0.275, 0), (0.275, 0), *((0.275 - 0.55 * share, 0.06 + 0.05 * math.sin(share * math.pi) ** 2 + 0.016 * math.sin(share * math.pi * 3) ** 2) for share in (index / 16 for index in range(17)))]
    kit.wood("darkwood", 1.35)
    with kit.at(0, 1.075, back + 0.057, pitch=0.092):
        kit.plate(crest, 0.042, 0.009)
    kit.wood("darkwood", 1.2)
    kit.box((0, 0.55, back + 0.01), (0.55, 0.06, 0.034), 0.008, turn=(0.092, 0, 0))
    cloth = (0.08, 0.115, 0.055)
    kit.use("wool", cloth, wear=0, dyed=True)
    kit.blob((0, 0.455, -0.012), (0.6, 0.15, 0.55), 3, 5, 0.012, 2)
    with kit.at(0, 0.825, back + 0.03, pitch=0.092):
        kit.blob((0, 0, 0), (0.535, 0.5, 0.1), 3, 6, 0.012, 2)
        kit.use("gold", BRASS, wear=0.5)
        with kit.upto(0):
            for index in range(9):
                for side in (-1, 1):
                    kit.stud((side * 0.256, -0.21 + index * 0.0525, -0.022), (side * 0.4, 0, -1), 0.0075)
            for index in range(9):
                kit.stud((-0.21 + index * 0.0525, 0.237, -0.022), (0, 0.4, -1), 0.0075)
    kit.use("gold", BRASS, wear=0.5)
    with kit.upto(0):
        for index in range(10):
            kit.stud((-0.234 + index * 0.052, 0.4, front - 0.0165), (0, 0, -1), 0.0075)


MODELS = {"bookcase": bookcase, "wardrobe": wardrobe, "desk": desk, "armchair": armchair}
