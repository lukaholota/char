"""Книжки, сувої й письмо. Сторінки поки чисті: написи — окрема черга."""
import math

from kit import curve
from parts import LEATHERS, PAGES, bind_iron, draw_book, draw_candle, drive_peg, lay_boards

BRASS = (0.8, 0.68, 0.5)


def lay_book(kit, x, y, z, yaw, wide, tall, deep, tint, bands=4):
    """Книжка лежить на боці; повертає верх для наступної."""
    with kit.at(x, y + wide / 2, z, yaw=yaw), kit.at(tall / 2, 0, 0, roll=math.pi / 2):
        draw_book(kit, wide, tall, deep, tint, bands)
    return y + wide


def book_stack(kit):
    top = 0.001
    for index, (wide, tall, deep) in enumerate(((0.075, 0.36, 0.26), (0.055, 0.32, 0.235), (0.082, 0.3, 0.22), (0.042, 0.27, 0.2), (0.06, 0.24, 0.17))):
        top = lay_book(kit, kit.between(-0.018, 0.018), top, kit.between(-0.012, 0.012), kit.between(-0.22, 0.22), wide, tall, deep, LEATHERS[(0, 2, 3, 1, 4)[index]])
    lay_book(kit, 0.03, top, 0.01, 0.5, 0.034, 0.2, 0.145, LEATHERS[5], 3)
    with kit.at(-0.215, 0.012, -0.015, yaw=-math.pi / 2 + 0.12, pitch=-0.28):
        draw_book(kit, 0.05, 0.27, 0.2, LEATHERS[6], 4)
    kit.use("wool", (0.45, 0.08, 0.07), wear=0)
    with kit.upto(1):
        kit.strap(curve([(0.09, 0.093, -0.1), (0.1, 0.09, -0.15), (0.1, 0.06, -0.166), (0.108, 0.02, -0.17)], 8), (1, 0, 0.1), 0.013, 0.0015)


def draw_open_book(kit, tint, half=0.165, tall=0.3):
    """Розгорнута книга: дві дуги сторінок, видимі шари блока, закладка."""
    with kit.at(pitch=-math.pi / 2):
        kit.use("leather", tint, wear=0.6)
        kit.plate([(-half - 0.009, -tall / 2 - 0.008), (half + 0.009, -tall / 2 - 0.008), (half + 0.009, tall / 2 + 0.008), (-half - 0.009, tall / 2 + 0.008)], 0.006, 0.0015)
        kit.use("gold", BRASS, wear=0.5)
        for x in (-1, 1):
            for y in (-1, 1):
                with kit.at(x * half, y * tall / 2, 0):
                    kit.plate([(-0.014, -0.014), (0.0135, -0.014), (0.0135, 0.0125), (-0.014, 0.0125)], 0.0095, 0.002)
    for side, thick in ((-1, 0.03), (1, 0.021)):
        crest = [(0.0, 0.006), (0.006, 0.6 * thick), (0.02, 0.98 * thick), (0.045, 1.14 * thick), (0.08, 1.08 * thick), (0.12, 0.88 * thick), (half - 0.004, 0.66 * thick)]
        for leaf in range(3):
            tone = (0.8, 0.9, 1.0)[leaf]
            kit.use("cloth", tuple(part * tone for part in PAGES), wear=0)
            low, high = leaf / 3, (leaf + 1) / 3 - 0.03
            reach = half - 0.004 - leaf * 0.0025
            upper = [(min(x, reach), 0.004 + y * high) for x, y in crest]
            lower = [(min(x, reach), 0.004 + y * low) for x, y in crest]
            outline = [(x * side, y) for x, y in lower + upper[::-1]]
            with kit.upto(2 if leaf == 2 else 0):
                kit.plate(outline if side > 0 else outline[::-1], tall - 0.004 * leaf, 0)
        with kit.since(1):
            kit.use("cloth", tuple(part * 0.88 for part in PAGES), wear=0)
            kit.box((side * half * 0.5, 0.003 + thick * 0.3, 0), (half - 0.006, thick * 0.6, tall - 0.004), 0, cuts=0)
    kit.use("wool", (0.45, 0.08, 0.07), wear=0)
    with kit.upto(1):
        kit.strap(curve([(0.03, 0.0275, 0.13), (0.026, 0.0285, 0.0), (0.034, 0.0285, -0.12), (0.036, 0.024, -0.151), (0.036, 0.006, -0.162), (0.041, 0.003, -0.2)], 14)[::-1], (-1, 0, 0), 0.011, 0.0012)


def open_book(kit):
    draw_open_book(kit, LEATHERS[0], 0.17, 0.31)


def draw_scroll(kit, long, radius, rod, ribbon):
    """Згорнутий сувій: спіраль видно з торця, край аркуша відходить."""
    tone = kit.between(0.82, 1.05)
    kit.use("cloth", tuple(part * tone for part in PAGES), wear=0)
    turns = [(math.sin(turn) * out, math.cos(turn) * out) for turn, out in ((step / 14 * math.tau, radius * (1 - 0.1 * step / 14)) for step in range(15))]
    spiral = [(math.sin(step / 14 * math.tau), math.cos(step / 14 * math.tau)) for step in range(14)]
    kit.sheet(14, 2, lambda u, v: (turns[round(u * 14)][0], turns[round(u * 14)][1], (v - 0.5) * long), edge=0.002)
    with kit.upto(0):
        for end in (-1, 1):
            kit.sheet(14, 3, lambda u, v: (spiral[round(u * 14 * end) % 14][0] * radius * (0.94 - 0.7 * v), spiral[round(u * 14 * end) % 14][1] * radius * (0.94 - 0.7 * v), end * (long / 2 - 0.003 + 0.004 * math.sin(v * 19))))
    with kit.since(1):
        kit.tube([(0, 0, -long / 2 + 0.002), (0, 0, long / 2 - 0.002)], radius * 0.97, 16)
    if rod:
        kit.wood("darkwood", 1.5)
        with kit.at(0, 0, 0, pitch=math.pi / 2):
            for end in (-1, 1):
                with kit.at(0, end * long / 2, 0, pitch=0 if end > 0 else math.pi):
                    kit.lathe([(radius * 0.34, -0.01), (radius * 0.34, 0.012), (radius * 0.62, 0.018), (radius * 0.66, 0.027), (radius * 0.4, 0.036), (radius * 0.46, 0.046), (0, 0.054)], 10)
    if ribbon:
        kit.use("wool", ribbon, wear=0)
        with kit.at(pitch=math.pi / 2):
            kit.lathe([(radius + 0.0006, -0.008), (radius + 0.0022, -0.007), (radius + 0.0022, 0.007), (radius + 0.0006, 0.008)], 14)
        kit.use("wax", (0.55, 0.06, 0.05), wear=0)
        with kit.upto(1), kit.at(0, radius + 0.001, 0):
            kit.lathe([(0.014, 0), (0.0145, 0.003), (0.011, 0.0055), (0.0095, 0.004), (0, 0.004)], 12, wobble=0.16)


def scrolls(kit):
    piles = ((-0.085, 0.028, 0.02, 0.05, 0.34, 0.028, False, None), (-0.024, 0.0315, 0.0, -0.06, 0.38, 0.0315, True, None), (0.042, 0.029, 0.015, 0.03, 0.32, 0.029, False, (0.42, 0.08, 0.07)), (-0.054, 0.0765, 0.0, 0.1, 0.33, 0.027, False, (0.12, 0.17, 0.3)), (0.008, 0.079, 0.012, -0.14, 0.31, 0.026, True, None))
    for x, y, z, yaw, long, radius, rod, ribbon in piles:
        with kit.at(x, y, z, yaw=yaw, roll=kit.between(-1, 1)):
            draw_scroll(kit, long, radius, rod, ribbon)
    kit.use("cloth", PAGES, wear=0)
    path = curve([(0.095, 0.006, 0), (0.15, 0.002, 0), (0.24, 0.003, 0), (0.275, 0.006, 0), (0.29, 0.02, 0), (0.28, 0.034, 0), (0.262, 0.03, 0), (0.262, 0.017, 0)], 24)
    for face in (1, -1):
        kit.sheet(24, 3, lambda u, v: (path[round((u if face > 0 else 1 - u) * 24)][0] + 0.03 * (v - 0.5), path[round((u if face > 0 else 1 - u) * 24)][1] + 0.0012, (v - 0.5) * 0.24 - 0.01))


def lectern(kit):
    for side in (0, 1):
        with kit.at(yaw=side * math.pi / 2):
            kit.wood("darkwood", 1.3)
            half = 0.265 if side else 0.285
            kit.plate([(-half, 0), (-half + 0.11, 0), (-half + 0.13, 0.018), (half - 0.13, 0.018), (half - 0.11, 0), (half, 0), (half, 0.03), (half - 0.03, 0.055), (0.09, 0.1 + side * 0.004), (-0.09, 0.1 + side * 0.004), (-half + 0.03, 0.055), (-half, 0.03)], 0.085, 0.009, rough=0.002)
    kit.wood("darkwood", 1.25)
    kit.lathe([(0, 0.1), (0.062, 0.1), (0.066, 0.108), (0.066, 0.13), (0.048, 0.142), (0.042, 0.16), (0.055, 0.18), (0.061, 0.23), (0.054, 0.31), (0.036, 0.48), (0.031, 0.6), (0.034, 0.66), (0.05, 0.68), (0.05, 0.7), (0.034, 0.72), (0.034, 0.76), (0.056, 0.8), (0.068, 0.83), (0.068, 0.87), (0, 0.87)], 20)
    for side in range(4):
        with kit.at(yaw=side * math.pi / 2 + math.pi / 4):
            kit.wood("darkwood", 1.35)
            with kit.at(yaw=math.pi / 2):
                kit.plate([(0.05, 0.09), (0.16, 0.05), (0.165, 0.062), (0.11, 0.11), (0.075, 0.18), (0.052, 0.24)], 0.026, 0.005)
    slope = 0.42
    with kit.at(0, 1.0, 0.0, pitch=slope):
        lay_boards(kit, (0, 0, 0), (0.58, 0.024, 0.46), 3, 2, "darkwood", 1.4, bevel=0.006)
        for x in (-0.2, 0.2):
            kit.wood("darkwood", 1.2)
            kit.box((x, -0.024, 0), (0.05, 0.026, 0.4), 0.006)
        kit.wood("darkwood", 1.2)
        kit.box((0, 0.022, -0.222), (0.58, 0.046, 0.024), 0.008)
        for x in (-0.22, 0, 0.22):
            drive_peg(kit, (x, 0.022, -0.234), (0, 0, -1), 0.006)
        with kit.at(0, 0.0165, 0.015):
            draw_open_book(kit, LEATHERS[1], 0.19, 0.34)
    kit.wood("darkwood", 1.2)
    with kit.at(yaw=math.pi / 2):
        kit.plate([(-0.068, 0.84), (0.068, 0.84), (0.15, 0.915), (-0.15, 1.04)], 0.11, 0.01)
    bind_iron(kit)
    for x in (-0.29, 0.29):
        kit.tube(curve([(x, 1.0, 0.03), (x * 1.03, 1.03, -0.02), (x * 1.05, 1.09, -0.03), (x * 1.05, 1.13, -0.03)], 8), 0.006, 6)
        with kit.at(x * 1.05, 1.13, -0.03):
            kit.lathe([(0, -0.004), (0.026, 0), (0.03, 0.007), (0.027, 0.008), (0.014, 0.004), (0, 0.004)], 14)
    for x in (-0.29, 0.29):
        draw_candle(kit, x * 1.05, 1.134, -0.03, 0.0125, 0.1 if x > 0 else 0.072)


MODELS = {"bookStack": book_stack, "openBook": open_book, "scrolls": scrolls, "lectern": lectern}
