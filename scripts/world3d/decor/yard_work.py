"""Робочий бік подвірʼя: козли для дров, коновʼязь, вулики."""
import math

from kit import curve
from parts import bind_iron

BUTT = (1.5, 1.28, 0.98)
STRAW = (1.0, 0.84, 0.56)
CORD = (0.36, 0.27, 0.16)


def draw_bark_log(kit, start, end, radius, sides):
    """Колода в корі зі світлими торцями."""
    tone = kit.between(0.85, 1.1)
    kit.use("bark", (0.8 * tone, 0.7 * tone, 0.58 * tone), wear=0)
    kit.tube([start, [(a + b) / 2 for a, b in zip(start, end)], end], [radius, radius * 0.97, radius * 0.93], sides, caps=False)
    kit.use("timber", tuple(part * tone * 0.85 for part in BUTT), wear=0)
    yaw = math.atan2(end[0] - start[0], end[2] - start[2])
    for spot, turn, reach in ((start, yaw + math.pi, 1), (end, yaw, 0.93)):
        with kit.at(*spot, yaw=turn, pitch=math.pi / 2):
            kit.lathe([(radius * reach, -0.002), (radius * reach * 0.45, 0.004), (0, 0.004)], sides)


def draw_frame_saw(kit):
    """Лучкова пилка: полотно в пропилі, тятива скручена цуркою. Площина пилки — YZ."""
    bind_iron(kit, 0.5)
    teeth = kit.pick(26, 1, 1)
    lower = [(-0.4 + 0.8 * index / (teeth * 2), 0.0 if index % 2 else -0.012) for index in range(teeth * 2 + 1)]
    with kit.at(yaw=math.pi / 2):
        kit.plate([*lower, (0.4, 0.045), (-0.4, 0.045)], kit.pick(0.003, 0.004, 0.006), 0)
    for side in (-1, 1):
        kit.wood("timber", 1.25)
        kit.beam((0, -0.02, side * 0.41), (0, 0.36, side * 0.385), 0.026, 0.04, bevel=kit.pick(0.006, 0))
    kit.wood("timber", 1.1)
    kit.beam((0, 0.17, -0.39), (0, 0.17, 0.39), 0.022, 0.034, bevel=kit.pick(0.005, 0))
    kit.use("cloth", CORD, wear=0)
    kit.tube([(0, 0.34, -0.39), (0, 0.325, 0), (0, 0.34, 0.39)], kit.pick(0.007, 0.009, 0.012), kit.pick(6, 4, 3), caps=False)
    with kit.upto(1):
        kit.wood("timber", 1.3)
        kit.beam((0.004, 0.33, 0.02), (0.01, 0.18, 0.05), 0.012, 0.018, bevel=0)


def draw_sawdust(kit, x, z):
    """Розсип стружки, густий під пилкою: суцільна купка здалеку читалася б листом фанери."""
    count = kit.pick(110, 48, 0)
    for index in range(count):
        turn, far, tone = kit.between(0, math.tau), 0.31 * (index / count) ** 0.75, kit.between(0.75, 1.2)
        long, wide = kit.between(0.02, 0.05) * kit.pick(1, 1.5), kit.between(0.012, 0.022) * kit.pick(1, 1.5)
        lift, lean, curl = 0.012 + kit.between(0, 0.012), kit.between(-0.006, 0.006), kit.pick(0.009, 0)
        kit.use("timber", (1.15 * tone, 0.95 * tone, 0.66 * tone), wear=0)
        with kit.at(x + math.sin(turn) * far, lift, z + math.cos(turn) * far * 0.9, yaw=turn * 3 + index):
            kit.sheet(kit.pick(2, 1), 1, lambda u, v: ((u - 0.5) * long, abs(u - 0.5) * 2 * curl + lean * (u - 0.5) * 2, (v - 0.5) * wide))


def saw_buck(kit):
    """Дві хрестовини, у них колода, надпиляна й кинута; під нею тирса і вже відпиляні цурки."""
    foot, horn, high, cross = 0.36, 0.3, 0.9, 0.49
    for index, x in enumerate((-0.42, 0.36)):
        for way in (-1, 1):
            kit.wood("darkwood", 1.35, 0.2)
            kit.beam((x + way * 0.034, 0, way * foot), (x + way * 0.034, high - index * 0.03, -way * horn), 0.066, 0.085, bevel=kit.pick(0.01, 0))
    kit.wood("darkwood", 1.15)
    kit.beam((-0.5, cross - 0.085, 0.0), (0.44, cross - 0.085, 0.0), 0.06, 0.06, bevel=kit.pick(0.008, 0))
    for side in (-1, 1):
        kit.wood("timber", 0.9)
        kit.beam((-0.52, 0.17, side * 0.29), (0.46, 0.18, side * 0.285), 0.035, 0.06, bevel=kit.pick(0.006, 0))
    draw_bark_log(kit, (-0.74, 0.735, 0.012), (0.74, 0.725, -0.012), 0.118, kit.pick(16, 10, 7))
    with kit.at(0.52, 0.765, 0.0, pitch=0.1, roll=-0.12):
        draw_frame_saw(kit)
    draw_sawdust(kit, 0.46, 0.02)
    for x, z, yaw, radius, long in ((0.3, -0.33, 0.5, 0.095, 0.3), (-0.06, -0.31, -0.35, 0.08, 0.28), (-0.52, 0.3, 1.3, 0.09, 0.26)):
        dx, dz = math.sin(yaw) * long / 2, math.cos(yaw) * long / 2
        draw_bark_log(kit, (x - dx, radius * 0.95, z - dz), (x + dx, radius * 0.95, z + dz), radius, kit.pick(12, 6, 5))


def hitch_rail(kit):
    """Жердина посередині витерта поводами; один повід і досі намотаний."""
    for x, high, lean in ((-0.94, 1.08, 0.012), (0.93, 1.05, -0.015)):
        kit.wood("darkwood", 1.25)
        kit.beam((x, -0.3, 0), (x + lean, high, 0), 0.13, 0.13, bevel=kit.pick(0.022, 0))
        for side in (-1, 1):
            kit.wood("darkwood", 1.05)
            kit.beam((x, 0.34, side * 0.05), (x, -0.02, side * 0.12), 0.06, 0.05, bevel=kit.pick(0.008, 0))
    kit.use("timber", lambda spot: [part * (1.32 - 0.5 * min(1, abs(spot[0]) / 0.75)) for part in (0.92, 0.82, 0.7)], wear=0)
    kit.tube(curve([(-1.09, 0.905, 0), (-0.3, 0.875, 0.008), (0.4, 0.87, -0.004), (1.09, 0.9, 0)], kit.pick(12, 5, 4)), kit.pick(0.052, 0.052, 0.054), kit.pick(12, 8, 6))
    kit.use("leather", (0.34, 0.2, 0.12), wear=0.4)
    with kit.since(1):
        kit.tube([(-0.335, 0.876, 0.005), (-0.245, 0.873, 0.005)], 0.066, kit.pick(8, 8, 6))
    with kit.upto(0):
        for turn in range(4):
            with kit.at(-0.32 + turn * 0.021, 0.876, 0.005, roll=math.pi / 2 + 0.08 - turn % 2 * 0.14):
                kit.tube([(math.sin(step / 10 * math.tau) * 0.058, 0, math.cos(step / 10 * math.tau) * 0.058) for step in range(10)], 0.0095, 6, is_loop=True)
    # петля звисає сама, перед жердиною: крізь дерево не йде
    hang = [(-0.29, 0.83, -0.05), (-0.31, 0.6, -0.065), (-0.25, 0.42, -0.06), (-0.17, 0.41, -0.055), (-0.13, 0.55, -0.06), (-0.2, 0.83, -0.05)]
    kit.tube(curve(hang, kit.pick(18, 8, 5)), kit.pick(0.0095, 0.011, 0.014), kit.pick(6, 4, 3), caps=False)
    kit.tube(curve([(-0.33, 0.83, -0.05), (-0.35, 0.68, -0.07), (-0.345, 0.5, -0.062), (-0.36, 0.33, -0.066)], kit.pick(8, 4, 2)), kit.pick(0.0095, 0.011, 0.014), kit.pick(6, 4, 3))
    with kit.upto(0):
        bind_iron(kit)
        for x in (0.42, 0.93):
            with kit.at(x, 0.79 if x < 0.9 else 0.62, -0.075):
                kit.tube([(math.sin(step / 12 * math.tau) * 0.042, math.cos(step / 12 * math.tau) * 0.042, -0.006) for step in range(12)], 0.0065, 6, is_loop=True)
                kit.box((0, 0.046, 0.01), (0.022, 0.026, 0.04), 0.003)


def draw_skep(kit, x, y, z, radius, high, coils):
    """Вулик зі скрученої соломи: валики один над одним, унизу лазок із прилітною дощечкою."""
    dome = lambda up: radius * (1 - max(0.0, up) ** 2.6) ** 0.5
    steps = kit.pick(3, 2, 1)
    rows = kit.pick(coils, coils - 4, 4)
    profile = []
    for index in range(rows * steps):
        up, part = index / (rows * steps), index % steps / steps
        profile.append((dome(up) * 0.97 + (math.sin(part * math.pi) * 0.017 if steps > 1 else 0.008), up * high))
    tone = kit.between(0.85, 1.12)
    kit.use("thatch", lambda spot: [part * tone * (0.72 + 0.42 * min(1, max(0, spot[1]) / high * 2)) for part in STRAW], wear=0)
    with kit.at(x, y, z, yaw=kit.between(0, 6), roll=kit.between(-0.03, 0.03)):
        kit.lathe([*profile, (0.03, high * 0.99), (0, high)], kit.pick(22, 16, 10), wobble=0.07, smooth=kit.pick(42, 85, 85))
    kit.use("cloth", (0.03, 0.025, 0.02), wear=0)
    arch = [(-0.045, 0), (0.045, 0), (0.045, 0.036), (0.024, 0.062), (-0.024, 0.062), (-0.045, 0.036)]
    with kit.at(x, y + 0.008, z - radius - 0.006, pitch=0.05):
        kit.plate(arch, 0.02, 0)
    with kit.upto(1):
        kit.wood("planks", 1.2)
        kit.box((x, y + 0.006, z - radius - 0.03), (0.13, 0.014, 0.09), 0, cuts=0, turn=(-0.12, 0, 0))


def draw_log_hive(kit, x, y, z):
    """Колода-дуплянка під солом'яним брилем."""
    kit.use("bark", (0.78, 0.68, 0.56), wear=0)
    kit.tube([(x, y, z), (x + 0.008, y + 0.3, z), (x, y + 0.6, z)], [0.168, 0.16, 0.156], kit.pick(16, 10, 7), caps=False)
    kit.wood("planks", 1.15)
    kit.box((x, y + 0.29, z - 0.152), (0.12, 0.4, 0.03), kit.pick(0.005, 0))
    kit.use("cloth", (0.03, 0.025, 0.02), wear=0)
    with kit.upto(1):
        for step in (0.18, 0.24, 0.3):
            kit.box((x, y + step, z - 0.168), (0.045, 0.014, 0.004), 0, cuts=0, rough=0)
    kit.use("thatch", lambda spot: [part * (0.62 + 0.5 * min(1, max(0, spot[1]) / 0.2)) for part in STRAW], wear=0)
    with kit.at(x, y + 0.53, z, roll=0.04):
        kit.lathe([(0.15, 0.03), (0.265, -0.02), (0.262, 0.012), (0.2, 0.1), (0.1, 0.23), (0.045, 0.285), (0.052, 0.31), (0.028, 0.35), (0, 0.352)], kit.pick(20, 16, 8), wobble=0.05, smooth=kit.pick(42, 75, 75))
    with kit.upto(0):
        kit.use("cloth", CORD, wear=0)
        with kit.at(x, y + 0.81, z):
            kit.tube([(math.sin(step / 8 * math.tau) * 0.05, 0, math.cos(step / 8 * math.tau) * 0.05) for step in range(8)], 0.009, 4, is_loop=True)


def bee_hives(kit):
    seat = 0.4
    for z in (-0.13, 0.13):
        kit.wood("planks", 0.95, 0.2)
        kit.box((0, seat - 0.022, z), (1.56 + z * 0.1, 0.044, 0.235), kit.pick(0.008, 0))
    for x in (-0.58, 0.58):
        kit.wood("darkwood", 1.15)
        kit.beam((x, seat - 0.07, -0.25), (x, seat - 0.07, 0.25), 0.075, 0.06, bevel=kit.pick(0.008, 0))
        for side in (-1, 1):
            kit.beam((x * 0.98, seat - 0.05, side * 0.17), (x * 1.06, -0.03, side * 0.26), 0.062, bevel=kit.pick(0.01, 0))
    draw_skep(kit, -0.49, seat, 0.02, 0.235, 0.44, 11)
    draw_skep(kit, 0.03, seat, 0.03, 0.215, 0.4, 10)
    draw_log_hive(kit, 0.54, seat, 0.02)


MODELS = {"sawBuck": saw_buck, "hitchRail": hitch_rail, "beeHives": bee_hives}
