"""Вивіска й дошка оголошень. Малюнка й письма на них поки немає навмисно."""
import math

from kit import curve
from parts import bind_iron, clip_outline, draw_chain, drive_peg, lay_boards, mirror


def curl(center, radius, start, turns, count, shrink=0.72):
    """Завиток у площині YZ, що звужується до середини."""
    spots = []
    for index in range(count + 1):
        share = index / count
        turn, reach = start + turns * math.tau * share, radius * (1 - shrink * share)
        spots.append((0, center[0] + math.sin(turn) * reach, center[1] + math.cos(turn) * reach))
    return spots


WALL, TOP = 0.45, 0.72


def draw_sign_bracket(kit):
    """Кований кронштейн від стіни z = WALL; повертає місце по Z, де висить вивіска."""
    wall, reach, top = WALL, 0.86, TOP
    bind_iron(kit)
    with kit.at(0, 0, wall - 0.006):
        kit.plate([(-0.032, 0.36), (0, 0.325), (0.032, 0.36), (0.032, 0.8), (0, 0.84), (-0.032, 0.8)], 0.012, 0.003)
        for y in (0.39, 0.77):
            kit.stud((0, y, -0.006), (0, 0, -1), 0.013)
    kit.box((0, top, wall - reach / 2), (0.022, 0.026, reach), 0.005)
    kit.tube(curve([(0, 0.4, wall - 0.012), (0, 0.44, wall - 0.12), (0, 0.55, wall - 0.27), (0, 0.67, wall - 0.36), (0, top - 0.012, wall - 0.5)], 14), 0.0085, 7)
    with kit.upto(1):
        kit.tube(curl((0.62, wall - 0.13), 0.082, 0.4, 1.4, 22), [0.0078 - 0.003 * index / 22 for index in range(23)], 6)
        kit.tube(curl((0.655, wall - 0.5), 0.05, 1.7, -1.25, 18), [0.0068 - 0.0025 * index / 18 for index in range(19)], 6)
        kit.tube(curl((top + 0.052, wall - reach + 0.035), 0.052, math.pi, 1.2, 18), [0.0085 - 0.0035 * index / 18 for index in range(19)], 6)
    return wall - 0.5


def hang_sign(kit, middle, high):
    for z in (-0.17, 0.17):
        bind_iron(kit)
        kit.tube([(0, high - 0.004, middle + z), (0, high + 0.02, middle + z)], 0.007, 6)
        draw_chain(kit, (0, high + 0.012, middle + z), (0, TOP - 0.01, middle + z), 0.046, 0.005)
        kit.box((0, TOP, middle + z), (0.032, 0.038, 0.016), 0.004)


def hanging_sign(kit):
    middle = draw_sign_bracket(kit)
    half, high, low = 0.235, 0.56, 0.02
    outline = mirror([(0.0, low), (0.09, low + 0.055), (0.17, low + 0.15), (0.215, low + 0.27), (half, low + 0.42), (half, high - 0.03), (half - 0.022, high), (0.12, high - 0.012), (0.045, high - 0.002), (0, high + 0.016)])
    with kit.at(0, 0, middle, yaw=math.pi / 2):
        for left, right in ((-0.3, -0.082), (-0.082, 0.078), (0.078, 0.3)):
            kit.wood("darkwood", 1.4)
            kit.plate(clip_outline(outline, left + 0.0015, right - 0.0015), 0.034, 0.005, grain=1, rough=0.0015)
        kit.use("timber", (0.42, 0.72, 0.5), wear=0.5, dyed=True)
        field = [(x * 0.8, 0.29 + (y - 0.29) * 0.82) for x, y in outline]
        for side in (-1, 1):
            with kit.at(0, 0, side * 0.0175):
                for left, right in ((-0.3, -0.082), (-0.082, 0.078), (0.078, 0.3)):
                    kit.plate(clip_outline(field, left + 0.0015, right - 0.0015), 0.006, 0.002, grain=1)
        bind_iron(kit)
        kit.strap([(*spot, 0) for spot in (*outline, outline[0])], (0, 0, -1), 0.036, 0.004)
        for side in (-1, 1):
            for x, y in outline[::2]:
                kit.stud((x * 0.9, 0.29 + (y - 0.29) * 0.91, side * 0.017), (0, 0, side), 0.0085)
    hang_sign(kit, middle, high)
    return {"backing": WALL, "floor": False}


def tankard_sign(kit):
    """Кухоль, випиляний із дощок: шинок впізнають здалеку й без напису."""
    middle = draw_sign_bracket(kit)
    high, low, foot, brim = 0.56, 0.03, 0.125, 0.145
    with kit.at(0, 0, middle, yaw=math.pi / 2):
        body = [(-foot, low), (foot, low), (brim, 0.43), (-brim, 0.43)]
        for left, right in ((-0.2, -0.052), (-0.052, 0.048), (0.048, 0.2)):
            tone = kit.between(0.86, 1.12)
            kit.use("timber", (0.62 * tone, 0.36 * tone, 0.17 * tone), wear=0.6, dyed=True)
            kit.plate(clip_outline(body, left + 0.002, right - 0.002), 0.05, 0.01, grain=1, rough=0.0015)
        kit.wood("darkwood", 1.5)
        kit.tube(curve([(brim - 0.02, 0.38, 0), (brim + 0.075, 0.375, 0), (brim + 0.1, 0.27, 0), (brim + 0.07, 0.15, 0), (foot + 0.0, 0.12, 0)], 16), 0.02, 9)
        kit.use("plaster", (0.95, 0.86, 0.68), wear=0.4, fine=5)
        foam = [(-0.165, 0.42), (-0.12, 0.392), (-0.085, 0.4), (-0.06, 0.345), (-0.03, 0.33), (-0.012, 0.36), (0.0, 0.4), (0.05, 0.41), (0.09, 0.385), (0.13, 0.4), (0.166, 0.43), (0.17, 0.475), (0.13, 0.515), (0.09, 0.51), (0.05, high - 0.01), (0, high), (-0.055, high - 0.012), (-0.095, 0.515), (-0.14, 0.505), (-0.172, 0.465)]
        kit.plate(foam, 0.074, 0.014)
        bind_iron(kit)
        for y, half in ((0.09, 0.131), (0.29, 0.1395)):
            kit.box((0, y, 0), (half * 2 + 0.006, 0.034, 0.06), 0.004)
            for side in (-1, 1):
                for x in (-0.09, 0, 0.09):
                    kit.stud((x, y, side * 0.03), (0, 0, side), 0.0075)
    hang_sign(kit, middle, high - 0.05)
    return {"backing": WALL, "floor": False}


def notice_board(kit):
    for x in (-0.62, 0.62):
        kit.wood("timber", 0.85)
        kit.box((x, 0.97, 0), (0.105, 1.94, 0.105), 0.014, rough=0.004)
        for side in (-1, 1):
            kit.wood("timber", 0.8)
            with kit.at(x, 0, 0, yaw=math.pi / 2):
                kit.plate([(0.05 * side, 0), (0.27 * side, 0), (0.27 * side, 0.06), (0.05 * side, 0.36)][::side], 0.06, 0.009, rough=0.002)
        for y in (0.76, 1.62):
            drive_peg(kit, (x, y, -0.0525), (0, 0, -1), 0.012)
    lay_boards(kit, (0, 1.19, 0.012), (1.14, 0.78, 0.028), 5, 1, "timber", 1.05, gap=0.006, bevel=0.006, rough=0.003)
    for y in (0.765, 1.615):
        kit.wood("timber", 0.88)
        kit.box((0, y, -0.004), (1.15, 0.085, 0.07), 0.011, rough=0.003)
    draw_roof(kit)
    for x, y, wide, high, tilt, tone in ((-0.36, 1.37, 0.22, 0.3, 0.05, 1.0), (-0.07, 1.3, 0.27, 0.36, -0.04, 0.9), (0.3, 1.38, 0.2, 0.27, 0.09, 1.05), (0.37, 1.05, 0.24, 0.3, -0.07, 0.86), (-0.33, 1.0, 0.27, 0.2, -0.1, 0.94), (-0.02, 0.97, 0.17, 0.21, 0.13, 1.06)):
        pin_sheet(kit, x, y, wide, high, tilt, tone)


def draw_roof(kit):
    for side in (-1, 1):
        for x in (-0.62, 0.62):
            kit.wood("timber", 0.8)
            with kit.at(x, 2.0, 0, yaw=0 if side < 0 else math.pi, pitch=0.62):
                kit.box((0, -0.02, -0.15), (0.07, 0.06, 0.4), 0.008)
        with kit.at(0, 2.09, 0, yaw=0 if side < 0 else math.pi, pitch=-0.62):
            for row in range(4):
                x = -0.78 - row % 2 * 0.05
                while x < 0.76:
                    wide = kit.between(0.105, 0.155)
                    left, right = max(-0.78, x), min(0.78, x + wide)
                    kit.wood("timber", kit.between(0.45, 0.62))
                    kit.box(((left + right) / 2, -0.012 - row * 0.004 + 0.016, -0.375 + row * 0.095), (right - left - 0.006, 0.016, 0.17), kit.pick(0.004, 0, 0), rough=0.002, turn=(0.1, kit.between(-0.03, 0.03), 0))
                    x += wide
    kit.wood("timber", 0.8)
    kit.box((0, 2.105, 0), (1.6, 0.045, 0.09), 0.012, rough=0.004)


def pin_sheet(kit, x, y, wide, high, tilt, tone):
    """Порожній аркуш: загнутий кут, хвиля, цвях угорі."""
    lift = kit.between(0.012, 0.03)
    kit.use("cloth", (0.98 * tone, 0.88 * tone, 0.68 * tone), wear=0)

    def spot(u, v):
        curl_up = max(0, u + v - 1.35) ** 2 * lift * 6
        return (0.5 - u) * wide, (0.5 - v) * high, -0.003 - curl_up - 0.003 * math.sin(v * 3) - 0.0016 * math.sin(u * 7 + v * 4)

    with kit.at(x, y, -0.004, roll=tilt):
        kit.sheet(5, 6, spot, edge=0.0015)
        kit.use("iron", (0.26, 0.25, 0.23), wear=0.4)
        kit.stud((0, high / 2 - 0.018, -0.004), (0, 0, -1), 0.007)


MODELS = {"hangingSign": hanging_sign, "tankardSign": tankard_sign, "noticeBoard": notice_board}
