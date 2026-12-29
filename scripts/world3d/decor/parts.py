"""Частини, спільні для кількох наборів: кування, чопи, свічки, книжки."""
import math

from mathutils import Matrix, Vector

from kit import curve

WAX = (1.5, 1.35, 1.0)


def bind_iron(kit, tone=0.26):
    return kit.use("iron", (tone, tone * 0.97, tone * 0.92), wear=0.55)


def draw_ring_pull(kit, x, y, side):
    bind_iron(kit)
    for z in (-0.062, 0.062):
        kit.box((x + side * 0.003, y, z), (0.008, 0.05, 0.034), 0.002)
        with kit.upto(1):
            kit.box((x + side * 0.013, y + 0.004, z), (0.02, 0.02, 0.016), 0.004)
    kit.use("iron", (0.43, 0.42, 0.38), wear=0.5)
    droop = [(x + side * out, y + low, z) for out, low, z in ((0.014, 0.004, -0.062), (0.024, -0.03, -0.064), (0.029, -0.05, -0.045), (0.031, -0.055, 0), (0.029, -0.05, 0.045), (0.024, -0.03, 0.064), (0.014, 0.004, 0.062))]
    kit.tube(curve(droop, 18), 0.0075, 8)


POOL = ((1, (0.018, 0.027, 0.03)), (0.9, (0.045, 0.064, 0.07)), (0, (0.075, 0.102, 0.108)))


def draw_pool(kit, radius, level, sides, prism=False, dyed=False):
    """Стояча вода: посередині відсвічує небом, край під стінкою темний. Той самий ряд — POOL_TINTS у prop-parts.ts."""
    kit.use("wax", lambda spot: min(POOL, key=lambda ring: abs(math.hypot(spot[0], spot[2]) - ring[0] * radius))[1], wear=0, dyed=dyed)
    kit.lathe([(share * radius, level) for share, _ in POOL], sides, prism=prism)


def drive_peg(kit, spot, out, radius=0.008):
    """Дерев'яний чіп, що тримає з'єднання: торець трохи виступає."""
    with kit.upto(0):
        kit.wood("timber", 1.25)
        kit.stud(spot, out, radius, 0.004)


def draw_candle(kit, x, y, z, radius=0.013, high=0.12, sides=14, drips=3):
    """Свічка, що вже горіла: чаша розтопленого воску, патьоки, обвуглений ґніт. Полумʼя малює сцена: src/rules/world3d/prop-lights.ts."""
    kit.use("wax", WAX, wear=0)
    with kit.at(x, y, z):
        kit.lathe([(radius * 1.08, 0), (radius * 1.02, high * 0.2), (radius, high * 0.8), (radius * 1.05, high - 0.004), (radius * 0.92, high), (radius * 0.6, high - 0.005), (0, high - 0.007)], sides, wobble=0.1)
        with kit.upto(1):
            for _ in range(drips):
                turn, reach = kit.between(0, math.tau), kit.between(0.25, 0.75) * high
                a, b = math.sin(turn) * radius, math.cos(turn) * radius
                kit.tube([(a * 0.95, high - 0.002, b * 0.95), (a * 1.08, high - reach * 0.5, b * 1.08), (a * 1.1, high - reach, b * 1.1), (a * 1.02, high - reach - 0.005, b * 1.02)], [0.0022, 0.0024, 0.0036, 0.001], 5)
            kit.use("cloth", (0.08, 0.07, 0.06), wear=0)
            kit.tube([(0, high - 0.008, 0), (0.0006, high + 0.004, 0), (0.003, high + 0.009, 0.001)], 0.0012, 5)


def mirror(right):
    """Симетричний контур: права половина знизу вгору → повний обхід проти годинникової."""
    return [*right, *((-x, y) for x, y in reversed(right) if abs(x) > 1e-6)]


def lay_boards(kit, center, size, count, across, layer="timber", by=1.0, gap=0.003, bevel=None, uneven=0.12, **options):
    """Ряд дощок різної ширини; across — вісь (0, 1, 2), уздовж якої вони лежать одна біля одної."""
    shares = [kit.between(1 - uneven, 1 + uneven) for _ in range(count)]
    at = center[across] - size[across] / 2
    for share in shares:
        wide = size[across] * share / sum(shares)
        spot, body = list(center), list(size)
        spot[across], body[across] = at + wide / 2, wide - gap
        kit.wood(layer, by)
        kit.box(spot, body, bevel, **options)
        at += wide


LEATHERS = ((0.27, 0.1, 0.075), (0.105, 0.15, 0.11), (0.1, 0.12, 0.19), (0.34, 0.23, 0.13), (0.15, 0.1, 0.08), (0.24, 0.165, 0.18), (0.4, 0.33, 0.23))
PAGES = (0.98, 0.9, 0.7)


def draw_book(kit, wide, tall, deep, tint, bands=0):
    """Книжка стоїть корінцем до −Z; без бандажів — проста, для щільної полиці."""
    w, d, t = wide / 2, deep / 2, 0.003
    cover = [(-w, -d), (-w + t, -d), (-w + t, d - 0.008), (w - t, d - 0.008), (w - t, -d), (w, -d), (w, d - 0.005), (w * 0.62, d + w * 0.14), (0, d + w * 0.22), (-w * 0.62, d + w * 0.14), (-w, d - 0.005)]
    if not bands:
        cover = [(-w, -d), (w, -d), (w, d - 0.005), (w * 0.6, d + w * 0.2), (-w * 0.6, d + w * 0.2), (-w, d - 0.005)]
    kit.use("leather", tint, wear=0.5)
    with kit.upto(0), kit.at(0, tall / 2, 0, pitch=-math.pi / 2):
        kit.plate(cover, tall, 0)
    with kit.since(1):
        kit.box((0, tall / 2, -w * 0.1), (wide, tall, deep + w * 0.2), 0, cuts=0)
    with kit.upto(0):
        for band in range(bands):
            y = tall * (0.18 + 0.64 * band / max(1, bands - 1))
            kit.strap([(-w, y, -d + 0.004), (-w * 0.62, y, -d - w * 0.14), (0, y, -d - w * 0.22), (w * 0.62, y, -d - w * 0.14), (w, y, -d + 0.004)], (0, 1, 0), 0.009, 0.0022)
        kit.use("cloth", PAGES, wear=0)
        if bands:
            kit.box((0, tall / 2, 0.003), (wide - t * 2 - 0.0005, tall - 0.01, deep - 0.012), 0, cuts=0, rough=0)
        else:
            kit.sheet(1, 1, lambda u, v: ((u - 0.5) * (wide - t * 2), tall + 0.0008, (v - 0.5) * (deep - 0.012) + 0.003), edge=0)


def turn_post(high, radius):
    """Точена ніжка: куля, шийки, веретено; профіль для lathe."""
    marks = ((0.7, 0), (0.92, 0.025), (0.92, 0.07), (0.55, 0.1), (0.5, 0.13), (0.86, 0.17), (1, 0.24), (0.92, 0.33), (0.62, 0.52), (0.52, 0.66), (0.5, 0.74), (0.8, 0.78), (0.86, 0.81), (0.55, 0.85), (0.55, 0.88), (0.95, 0.93), (0.95, 1))
    return [(0, 0)] + [(radius * out, high * up) for out, up in marks]


def draw_chain(kit, start, end, link=0.05, thick=0.0045):
    """Ланцюг із навхрест повернених ланок; здалеку — просто прут."""
    start, end = Vector(start), Vector(end)
    way = end - start
    count = max(2, round(way.length / (link * 0.74)))
    with kit.at():
        kit.place = kit.place @ Matrix.Translation(start) @ Vector((0, 1, 0)).rotation_difference(way.normalized()).to_matrix().to_4x4()
        step = way.length / count
        for index in range(count):
            with kit.upto(0), kit.at(0, step * (index + 0.5), 0, yaw=index % 2 * math.pi / 2):
                half, wide = link / 2 - thick, link * 0.28
                kit.tube([(math.sin(turn) * wide, math.cos(turn) * wide + (half - wide) * (1 if math.cos(turn) > 0 else -1), 0) for turn in ((side + 0.5) / 6 * math.tau for side in range(6))], thick, 4, is_loop=True)
        with kit.since(1):
            kit.tube([(0, 0, 0), (0, way.length, 0)], thick * 1.6, 5, caps=False)


def clip_outline(outline, left, right):
    """Відрізає від контуру смугу між двома вертикалями."""
    for edge, side in ((left, 1), (right, -1)):
        kept = []
        for (ax, ay), (bx, by) in zip(outline, [*outline[1:], outline[0]]):
            is_in, will_be = (ax - edge) * side >= 0, (bx - edge) * side >= 0
            if is_in:
                kept.append((ax, ay))
            if is_in != will_be:
                share = (edge - ax) / (bx - ax)
                kept.append((edge, ay + (by - ay) * share))
        outline = kept
    return outline
