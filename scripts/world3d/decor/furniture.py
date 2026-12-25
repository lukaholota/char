"""Прості меблі: столи, лави, стільці, ліжка."""
import math

from parts import clip_outline, drive_peg, lay_boards, mirror


def scrub(kit, by=1.0):
    """Вишкрябана піском деревина: світліша й менш руда за підлогу, тож стільницю видно згори."""
    tone = by * kit.between(0.9, 1.1)
    kit.use("timber", (1.2 * tone, 1.48 * tone, 1.66 * tone), wear=0.6)


def lay_scrubbed(kit, center, size, count, by=1.0, gap=0.003, bevel=None, **options):
    """Стільниця з вишкрябаних дощок різної ширини, покладених уздовж x."""
    shares = [kit.between(0.88, 1.12) for _ in range(count)]
    at = center[2] - size[2] / 2
    for share in shares:
        wide = size[2] * share / sum(shares)
        scrub(kit, by)
        kit.box((center[0], center[1], at + wide / 2), (size[0], size[1], wide - gap), bevel, **options)
        at += wide


def table(kit):
    top, half = 0.78, 0.66
    lay_scrubbed(kit, (0, top - 0.024, 0), (1.62, 0.046, 0.89), 5, bevel=0.009, rough=0.0025)
    for side in (-1, 1):
        scrub(kit, 0.92)
        kit.box((side * 0.853, top - 0.024, 0), (0.086, 0.048, 0.9), 0.01, rough=0.002)
        for z in (-0.3, 0, 0.3):
            drive_peg(kit, (side * 0.845, top, z), (0, 1, 0), 0.009)
        for z in (-0.36, -0.18, 0.0, 0.18, 0.36):
            drive_peg(kit, (side * half, top - 0.001, z + 0.02), (0, 1, 0), 0.008)
        with kit.at(side * half, 0, 0, yaw=math.pi / 2):
            kit.wood("timber", 0.8)
            kit.plate([(-0.37, 0), (-0.2, 0), (-0.17, 0.022), (0.17, 0.022), (0.2, 0), (0.37, 0), (0.375, 0.045), (0.32, 0.08), (0.2, 0.105), (-0.2, 0.105), (-0.32, 0.08), (-0.375, 0.045)], 0.105, 0.012, rough=0.002)
            kit.wood("timber", 0.86)
            kit.plate(mirror([(0.14, 0.1), (0.125, 0.16), (0.085, 0.24), (0.078, 0.36), (0.1, 0.5), (0.155, 0.6), (0.165, 0.645)]), 0.07, 0.01, grain=1, rough=0.002)
            kit.wood("timber", 0.82)
            kit.plate([(-0.34, 0.645), (0.34, 0.645), (0.39, 0.69), (0.39, 0.733), (-0.39, 0.733), (-0.39, 0.69)], 0.1, 0.01, rough=0.002)
        kit.wood("timber", 0.9)
        kit.box((side * (half + 0.085), 0.36, 0), (0.026, 0.15, 0.034), 0.005, taper=(0.7, 0.8))
    kit.wood("timber", 0.92)
    kit.box((0, 0.34, 0), (half * 2 + 0.28, 0.12, 0.042), 0.01, rough=0.003)


def lay_round_top(kit, radius, y, thick, edges, sides=40):
    """Дошки, випиляні по колу: щілини між ними й фаска тримають форму на рівній підлозі."""
    outline = [(math.cos(step / sides * math.tau) * radius, math.sin(step / sides * math.tau) * radius) for step in range(sides)]
    with kit.at(0, y - thick / 2, 0, pitch=-math.pi / 2):
        for left, right in zip(edges, edges[1:]):
            scrub(kit)
            kit.plate(clip_outline(outline, left * radius + 0.0015, right * radius - 0.0015), thick, 0.007, grain=1, rough=0.0015)


def round_table(kit):
    top = 0.76
    lay_round_top(kit, 0.6, top, 0.046, (-1, -0.61, -0.18, 0.22, 0.6, 1))
    for x in (-0.3, 0.3):
        kit.wood("darkwood", 1.3)
        kit.box((0, top - 0.066, x), (0.92, 0.042, 0.075), 0.008, rough=0.002)
        for z in (-0.32, -0.1, 0.12, 0.33):
            drive_peg(kit, (z, top, x), (0, 1, 0), 0.008)
    kit.wood("darkwood", 1.3)
    kit.lathe([(0, 0.16), (0.075, 0.16), (0.1, 0.19), (0.105, 0.25), (0.07, 0.3), (0.062, 0.36), (0.085, 0.43), (0.088, 0.48), (0.055, 0.56), (0.06, 0.62), (0.11, 0.655), (0.13, 0.673), (0, 0.673)], 20)
    for foot in range(3):
        kit.wood("darkwood", 1.25)
        with kit.at(yaw=foot / 3 * math.tau):
            kit.plate([(0.04, 0.17), (0.18, 0.15), (0.33, 0.06), (0.36, 0.0), (0.47, 0.0), (0.475, 0.045), (0.4, 0.11), (0.25, 0.24), (0.12, 0.29), (0.04, 0.29)], 0.075, 0.01, grain=0, rough=0.0015)


def bench(kit):
    top, half = 0.46, 0.85
    for z in (-0.093, 0.093):
        # сидіння витерте й посвітліле до зовнішнього краю: у тіні лаву видно на такій самій підлозі
        tone = kit.between(0.93, 1.07)
        kit.use("timber", lambda spot, out=1 if z > 0 else -1: tuple(part * tone * (1.5 + 0.35 * out * spot[2] / 0.09) for part in (1.2, 1.48, 1.66)), wear=0.6)
        kit.box((0, top - 0.026, z), (half * 2 - kit.between(0, 0.02), 0.052, 0.183), 0.012, rough=0.003)
    for side in (-1, 1):
        with kit.at(side * 0.64, 0, 0, yaw=math.pi / 2):
            kit.wood("darkwood", 1.25)
            kit.plate([(-0.17, 0), (-0.07, 0), (-0.045, 0.07), (0, 0.1), (0.045, 0.07), (0.07, 0), (0.17, 0), (0.165, 0.06), (0.13, 0.2), (0.16, 0.408), (-0.16, 0.408), (-0.13, 0.2), (-0.165, 0.06)], 0.05, 0.008, grain=1, rough=0.002)
        for z in (-0.09, 0.09):
            drive_peg(kit, (side * 0.64, top, z), (0, 1, 0), 0.01)
        kit.wood("darkwood", 1.35)
        kit.box((side * 0.692, 0.235, 0), (0.02, 0.09, 0.026), 0.004, taper=(0.7, 0.8))
    kit.wood("darkwood", 1.3)
    kit.box((0, 0.235, 0), (1.46, 0.075, 0.034), 0.008, rough=0.002)


def stool(kit):
    top = 0.48
    lay_round_top(kit, 0.19, top, 0.04, (-1, 0.08, 1), 28)
    kit.wood("darkwood", 1.3)
    kit.lathe([(0, 0.415), (0.12, 0.415), (0.13, 0.422), (0.13, 0.439), (0, 0.439)], 16)
    feet = [(math.sin(leg / 3 * math.tau), math.cos(leg / 3 * math.tau)) for leg in range(3)]
    for x, z in feet:
        kit.wood("darkwood", 1.25)
        kit.tube([(x * 0.165, 0, z * 0.165), (x * 0.135, 0.17, z * 0.135), (x * 0.09, 0.43, z * 0.09)], [0.017, 0.022, 0.016], 9)
    for (ax, az), (bx, bz) in zip(feet, feet[1:] + feet[:1]):
        kit.wood("darkwood", 1.35)
        kit.tube([(ax * 0.135, 0.17, az * 0.135), (bx * 0.135, 0.17, bz * 0.135)], 0.0105, 7)


def chair(kit):
    seat, half, front, back = 0.45, 0.2, -0.2, 0.195
    for side in (-1, 1):
        kit.wood("timber", 0.95)
        kit.box((side * half, seat / 2 - 0.01, front), (0.05, seat - 0.02, 0.05), 0.008, taper=(1.12, 1.12))
        kit.wood("timber", 0.95)
        kit.beam((side * half, 0, back + 0.02), (side * half, seat + 0.03, back - 0.004), 0.048, 0.052, bevel=0.008)
        kit.beam((side * half, seat + 0.012, back - 0.004), (side * (half - 0.004), 0.915, back + 0.03), 0.046, 0.046, bevel=0.009, taper=(0.9, 0.84))
        kit.wood("timber", 0.88)
        kit.box((side * half, seat - 0.045, (front + back) / 2), (0.026, 0.062, back - front - 0.03), 0.005)
        kit.wood("timber", 0.9)
        kit.box((side * half, 0.15, (front + back) / 2 + 0.004), (0.026, 0.034, back - front), 0.007)
        for z in (front, back):
            drive_peg(kit, (side * (half + 0.0255), seat - 0.045, z), (side, 0, 0))
            drive_peg(kit, (side * (half + 0.0255), 0.15, z + (0.008 if z > 0 else 0)), (side, 0, 0))
    for z, y in ((front, seat - 0.045), (back, seat - 0.045)):
        kit.wood("timber", 0.9)
        kit.box((0, y, z), (half * 2 - 0.04, 0.062, 0.026), 0.005)
    kit.wood("timber", 0.92)
    kit.box((0, 0.2, front), (half * 2 - 0.03, 0.036, 0.026), 0.008)
    kit.wood("timber", 0.9)
    kit.box((0, 0.2, back + 0.011), (half * 2 - 0.03, 0.03, 0.024), 0.007)
    for side in (-1, 1):
        drive_peg(kit, (side * half, 0.2, front - 0.0265), (0, 0, -1))

    x, near, far, post = -0.228, 0.24, -0.21, -0.166
    for wide in (0.148, 0.162, 0.146):
        scrub(kit)
        left, right = x + 0.0015, x + wide - 0.0015
        # крайні дошки обходять задні стійки вирізом
        notch = {-1: [(right, far), (right, near), (left, near), (left, post), (left + 0.058, post), (left + 0.058, far)], 0: [(right, far), (right, near), (left, near), (left, far)], 1: [(right - 0.058, far), (right - 0.058, post), (right, post), (right, near), (left, near), (left, far)]}[round((x + wide / 2) / 0.15)]
        with kit.at(0, seat, 0, pitch=-math.pi / 2):
            kit.plate(notch, 0.026, 0.007, grain=1, rough=0.0015)
        with kit.upto(1):
            for z in (front, 0.17):
                kit.use("iron", (0.26, 0.25, 0.23), wear=0.0)
                kit.stud((x + wide / 2, seat + 0.0125, z), (0, 1, 0), 0.006, 0.002)
        x += wide

    def lean(y):
        return back - 0.004 + (y - seat - 0.012) / (0.915 - seat - 0.012) * 0.034

    crest = [(-0.214, 0), (0.214, 0), (0.222, 0.022), (0.216, 0.074)]
    crest += [(0.216 - 0.432 * share, 0.074 + 0.036 * math.sin(share * math.pi) ** 1.5) for share in (index / 14 for index in range(1, 14))]
    crest += [(-0.216, 0.074), (-0.222, 0.022)]
    kit.wood("timber", 1.06)
    with kit.at(0, 0.836, lean(0.87), pitch=0.072):
        kit.plate(crest, 0.032, 0.008, rough=0.0015)
        for side in (-1, 1):
            drive_peg(kit, (side * 0.193, 0.03, -0.016), (0, 0, -1))
            drive_peg(kit, (side * 0.193, 0.055, -0.016), (0, 0, -1))
    kit.wood("timber", 0.96)
    kit.box((0, 0.56, lean(0.56)), (half * 2 - 0.03, 0.046, 0.024), 0.007, turn=(0.072, 0, 0))
    for x in (-0.108, 0, 0.108):
        kit.wood("timber", 1.02)
        outline = [(-0.024, 0), (0.024, 0), (0.021, 0.07), (0.034, 0.135), (0.021, 0.2), (0.024, 0.272), (-0.024, 0.272), (-0.021, 0.2), (-0.034, 0.135), (-0.021, 0.07)]
        with kit.at(x, 0.574, lean(0.574), pitch=0.072):
            kit.plate(outline, 0.016, 0.004, grain=1)


def bed(kit):
    half, head, foot = 0.5, 0.955, -0.965
    for side in (-1, 1):
        for z, high in ((head, 0.8), (foot, 0.56)):
            kit.wood("darkwood", 1.25)
            kit.box((side * half, (high - 0.06) / 2, z), (0.082, high - 0.06, 0.082), 0.012, rough=0.002)
            kit.wood("darkwood", 1.35)
            with kit.at(side * half, high - 0.064, z):
                kit.lathe([(0.03, 0), (0.044, 0.008), (0.044, 0.016), (0.024, 0.026), (0.034, 0.04), (0.04, 0.056), (0.034, 0.074), (0.018, 0.086), (0, 0.09)], 14)
        kit.wood("darkwood", 1.15)
        kit.box((side * half, 0.3, -0.005), (0.044, 0.17, 1.86), 0.01, rough=0.003)
        for z in (head, foot):
            drive_peg(kit, (side * (half + 0.0405), 0.33, z), (side, 0, 0), 0.011)
            drive_peg(kit, (side * (half + 0.0405), 0.27, z), (side, 0, 0), 0.011)
    for z, low, high, rise in ((head, 0.3, 0.68, 0.085), (foot, 0.24, 0.42, 0.045)):
        kit.wood("darkwood", 1.2)
        arch = [(0.47 - 0.94 * share, high + rise * math.sin(share * math.pi) ** 1.3) for share in (index / 16 for index in range(17))]
        with kit.at(0, 0, z):
            kit.plate([(-0.47, high - 0.11), (0.47, high - 0.11), *arch], 0.05, 0.01, rough=0.002)
        lay_boards(kit, (0, (low + high - 0.1) / 2, z), (0.92, high - 0.1 - low, 0.026), 6, 0, "darkwood", 1.4, bevel=0.004)
        kit.wood("darkwood", 1.15)
        kit.box((0, low - 0.02, z), (0.94, 0.09, 0.045), 0.01)
    draw_bedding(kit)


def draw_bedding(kit):
    def wrinkle(x, z):
        return 0.0065 * math.sin(z * 9 + x * 3.1) + 0.005 * math.sin(z * 17 - x * 8 + 1.3) + 0.004 * math.sin(x * 21 + z * 4)

    kit.use("cloth", (1.05, 0.95, 0.76), wear=0)
    kit.blob((0, 0.4, 0), (0.965, 0.2, 1.86), 3, 7, 0.004, 2.5)
    kit.use("cloth", (1.25, 1.18, 1.02), wear=0)
    with kit.at(0.015, 0.54, 0.7, yaw=0.05, pitch=-0.1):
        kit.blob((0, 0, 0), (0.7, 0.17, 0.4), 3, 3.2, 0.09, 1.6)

    def drape(reach, top, hem):
        def spot(u, v, along):
            s = (u - 0.5) * 2
            flat, over = min(1, abs(s) / 0.72), max(0, (abs(s) - 0.72) / 0.28)
            z = along[0] + (along[1] - along[0]) * v
            crown = top - 0.022 * flat ** 4 + wrinkle(s * 0.5, z) * (1 - over)
            wave = 0.011 * math.sin(z * 13 + s * 2) + 0.006 * math.sin(z * 29)
            turn = min(1, over * 3)
            x = (0.46 * flat + (reach - 0.46) * math.sin(turn * math.pi / 2) + wave * over) * (1 if s > 0 else -1)
            return x, crown - over * (hem + 0.018 * math.sin(z * 5 + s)) * (0.35 + 0.65 * over), z
        return spot

    kit.use("wool", (0.42, 0.12, 0.1), wear=0, dyed=True)
    cover = drape(0.536, 0.535, 0.29)
    kit.sheet(18, 22, lambda u, v: cover(u, v, (-0.925, 0.4)), edge=0.012)
    kit.use("cloth", (1.25, 1.18, 1.02), wear=0)
    fold = drape(0.543, 0.548, 0.26)
    kit.sheet(18, 4, lambda u, v: fold(u, v, (0.29, 0.46 + 0.012 * math.sin(u * 17))), edge=0.014)
    kit.use("fur", (0.32, 0.21, 0.13), wear=0)
    pelt = drape(0.55, 0.557, 0.22)
    kit.sheet(18, 9, lambda u, v: pelt(u, v, (-0.93 + 0.012 * math.sin(u * 23), -0.42 + 0.03 * math.sin(u * 14) + 0.015 * math.sin(u * 37))), edge=0.02)


MODELS = {"table": table, "roundTable": round_table, "bench": bench, "stool": stool, "chair": chair, "bed": bed}
