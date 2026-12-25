"""Дерев'яне село: каркас, край даху, столярка, ґанок і димар. Довжини в метрах, лице на −Z.
Барву дерева дає стіна поруч, тож у вершинах лише затемнення; спини заходять у стіну на 3–5 см."""
import math

from mathutils import Vector, noise

from kit import arc
from masonry import hew, rect, use_stone


def use_wood(kit, tone=1.0, layer="darkwood", wear=0.35):
    by = tone * kit.between(0.8, 1)
    kit.dye = (1, 1, 1)
    kit.use(layer, (by, by * 0.985, by * 0.96), wear=wear, dyed=True)


def use_straw(kit, tone=1.0):
    by = tone * kit.between(0.86, 1)
    kit.dye = (1, 1, 1)
    kit.use("thatch", (by, by, by), dyed=True)


def use_iron(kit):
    kit.use("iron", (0.5, 0.5, 0.53), wear=0.55)


def drive_peg(kit, spot, way=(0, 0, -1), long=0.022):
    """Дерев'яний кілок у з'єднанні: стирчить на пів пальця."""
    use_wood(kit, 0.8)
    spot, way = Vector(spot), Vector(way)
    with kit.upto(0):
        kit.tube([spot + way * -0.01, spot + way * long], 0.015, 7)


def make_post(kit):
    """Стовп 2,7 м від y = 0: тесаний, злегка прогнутий, товщий унизу."""
    use_wood(kit)
    kit.box((0, 1.35, 0), (0.2, 2.7, 0.2), bevel=0.018, cuts=7, rough=0.009, taper=(0.9, 0.9), bow=0.012, grain=1)
    for y in (0.2, 2.52):
        drive_peg(kit, (kit.between(-0.03, 0.03), y, -0.1))
    return {"floor": True}


def make_rail(kit):
    """Ригель 1,6 м уздовж X, вісь на y = 0."""
    use_wood(kit)
    kit.box((0, 0, 0), (1.6, 0.16, 0.17), bevel=0.016, cuts=4, rough=0.008, bow=-0.014, grain=0)
    for x in (-0.7, 0.7):
        drive_peg(kit, (x, 0.01, -0.085))
    return {"floor": False}


def make_brace(kit):
    """Розкіс від стовпа (0, 0) до ригеля (0,95; 0,95): вигнутий, як росло дерево."""
    use_wood(kit)
    path = [(share * 0.95 + 0.1 * math.sin(share * math.pi), share * 0.95 - 0.1 * math.sin(share * math.pi)) for share in (index / 6 for index in range(7))]
    outer, inner = [], []
    for index, (x, y) in enumerate(path):
        before, after = path[max(0, index - 1)], path[min(6, index + 1)]
        way = Vector((after[0] - before[0], after[1] - before[1])).normalized()
        outer.append((x + way.y * 0.07, y - way.x * 0.07))
        inner.append((x - way.y * 0.07, y + way.x * 0.07))
    kit.plate(outer + inner[::-1], 0.12, bevel=0.014, grain=0, rough=0.007)
    for x, y in (path[0], path[6]):
        drive_peg(kit, (x + (0.05 if x < 0.4 else -0.05), y + (0.05 if x < 0.4 else -0.05), -0.06))
    return {"floor": False}


def make_joist(kit):
    """Сволок із торцем: верх на y = 0, виліт 0,34 від лиця стіни z = 0, кінець зрізаний хвилею."""
    use_wood(kit)
    outline = [(0.05, -0.24), (-0.14, -0.24), *((-0.14 - 0.2 * math.sin(turn), -0.13 - 0.11 * math.cos(turn)) for turn in (0.4, 0.8, 1.2, 1.5)), (-0.34, 0), (0.05, 0)]
    with kit.at(yaw=-math.pi / 2):
        kit.plate(outline[::-1], 0.2, bevel=0.014, grain=0, rough=0.006)
    return {"floor": False}


def make_rafter(kit):
    """Звис крокви вздовж схилу: −Z униз по даху, верх на y = 0; кінець зрізаний навскіс."""
    use_wood(kit)
    with kit.at(yaw=-math.pi / 2):
        kit.plate([(0.25, 0), (-0.45, 0), (-0.45, -0.07), (-0.36, -0.13), (0.25, -0.15)], 0.12, bevel=0.012, grain=0, rough=0.006)
    return {"floor": False}


def make_ridge(kit):
    """Коник 1 м уздовж X на дах 45°: дві дошки внапуск і кілки, що їх тримають."""
    for side, wide in ((-1, 0.27), (1, 0.24)):
        for left, right in ((-0.53, 0.02), (-0.02, 0.53)):
            use_wood(kit, layer="timber")
            lift = 0.012 if left > -0.3 else 0
            with kit.at(y=0.03 + lift, pitch=side * math.pi / 4):
                kit.box(((left + right) / 2, 0.015, side * wide / 2 - (0.03 if side < 0 else 0)), (right - left, 0.03, wide + kit.between(-0.02, 0.02)), bevel=0.006, cuts=2, rough=0.005, grain=0)
    for x in (-0.3, 0.27):
        for side in (-1, 1):
            use_wood(kit, 0.85, "timber")
            with kit.at(x=x + side * 0.03, pitch=side * math.pi / 4):
                kit.box((0, 0.05, side * -0.02), (0.05, 0.045, 0.62), bevel=0.01, cuts=0, rough=0, grain=2)
    return {"floor": False}


def make_thatch_edge(kit):
    """Край стріхи 1 м: −Z униз по схилу, y = 0 — площина даху; товстий підрізаний зріз і пасма, що вибилися."""
    seed = kit.between(0, 40)
    profile = [(0.55, 0.12), (0.25, 0.25), (-0.02, 0.29), (-0.13, 0.25), (-0.11, 0.1), (-0.02, -0.07), (0.3, -0.06)]

    def find_spot(across, along):
        at = along * (len(profile) - 1)
        low = min(int(at), len(profile) - 2)
        z, y = (profile[low][axis] + (profile[low + 1][axis] - profile[low][axis]) * (at - low) for axis in (0, 1))
        x = across - 0.5
        lip = max(0, 1 - abs(at - 3) / 2)
        bundle = abs(math.sin((x * 3.5 + seed) * math.pi)) ** 0.5
        return Vector((x, y + 0.045 * (bundle - 0.6) * lip, z - (0.07 * (bundle - 0.6) + 0.06 * noise.noise((x * 7, seed, at * 0.4))) * lip))

    use_straw(kit)
    kit.sheet(24, 6, lambda across, along: find_spot(1 - across, along), uv=lambda across, along: (across * 1.0, along * 1.1))
    for end in (0, 1):
        use_straw(kit, 0.75)
        kit.sheet(6, 2, lambda across, along: find_spot(end, across if end else 1 - across).lerp(Vector((end - 0.5, 0.1, 0.22)), along))
    for index in range(26):
        x, y, long = kit.between(-0.48, 0.48), kit.between(0.0, 0.27), kit.between(0.08, 0.2)
        drop, swing = kit.between(0.01, 0.09), kit.between(-0.05, 0.05)
        use_straw(kit, 1.0 if index % 3 else 0.7)
        with kit.upto(0 if index % 2 else 1):
            kit.strap([(x, y, -0.05), (x + swing * 0.5, y - drop * 0.3, -0.12 - long * 0.4), (x + swing, y - drop, -0.12 - long)], (1, 0, 0), kit.between(0.018, 0.04), 0.006)
    return {"floor": False}


def make_shingle_edge(kit):
    """Гонт на краю даху 1 м: −Z униз по схилу, y = 0 — площина даху; два ряди колотих дощечок різної довжини."""
    for row, (back, lift) in enumerate(((0.42, 0.012), (0.36, 0.05))):
        at = -0.5
        shares = [kit.between(0.7, 1.3) for _ in range(5 + row)]
        for share in shares:
            wide = share / sum(shares)
            use_wood(kit, layer="timber", wear=0.5)
            front, tilt = -0.1 - row * 0.02 + kit.between(-0.045, 0.03), kit.between(-0.03, 0.03)
            with kit.at(x=at + wide / 2, y=lift + kit.between(0, 0.012), yaw=tilt, pitch=-0.05):
                kit.box((0, 0, (back + front) / 2), (wide - 0.008, kit.between(0.018, 0.028), back - front), bevel=0.006, cuts=1, rough=0.006, grain=2)
            at += wide
    return {"floor": False}


def lay_boards(kit, wide, tall, count, thick, layer="timber"):
    """Дошки різної ширини від x = 0 до wide; низ і верх кожної трохи свої."""
    shares, at = [kit.between(0.8, 1.25) for _ in range(count)], 0.0
    for share in shares:
        broad = share / sum(shares) * wide
        use_wood(kit, layer=layer)
        low, high = kit.between(0, 0.012), tall - kit.between(0, 0.012)
        kit.box((at + broad / 2, (low + high) / 2, kit.between(-0.003, 0.003)), (broad - 0.007, high - low, thick), bevel=0.006, cuts=3, rough=0.004, grain=1)
        at += broad


def hang_strap(kit, y, reach, front):
    use_iron(kit)
    kit.strap([(-0.02, y, front), (reach * 0.5, y, front), (reach, y, front)], (0, 1, 0), 0.045, 0.006)
    kit.tube([(-0.015, y - 0.045, front + 0.012), (-0.015, y + 0.045, front + 0.012)], 0.014, 8)
    for share in (0.18, 0.52, 0.86):
        with kit.upto(1):
            kit.stud((reach * share, y, front - 0.006), (0, 0, -1), 0.01)


def make_shutter(kit):
    """Віконниця 0,5 × 1,1: завіси на x = 0, полотно до +X, низ на y = 0."""
    lay_boards(kit, 0.5, 1.1, 3, 0.026)
    for y in (0.2, 0.9):
        use_wood(kit, 0.9, "timber")
        kit.box((0.25, y, 0.024), (0.44, 0.09, 0.024), bevel=0.006, cuts=1, rough=0.003, grain=0)
        hang_strap(kit, y, 0.38, -0.017)
    use_iron(kit)
    with kit.upto(1):
        kit.tube(arc((0.44, 0.52, -0.022), 0.03, 0, math.tau, 10, "xy")[:-1], 0.005, 6, is_loop=True)
    return {"floor": False}


def make_window(kit):
    """Вікно 1,0 × 1,1 без скла: рама втоплена в отвір, низ отвору на y = 0; лиштва й полиця виступають на лице z = 0."""
    for x in (-0.55, 0.55):
        use_wood(kit)
        kit.box((x, 0.55, 0.02), (0.13, 1.12, 0.12), bevel=0.012, cuts=2, rough=0.005, grain=1)
    use_wood(kit)
    kit.box((0, 1.165, 0.0), (1.36, 0.14, 0.17), bevel=0.014, cuts=3, rough=0.006, bow=0.008, grain=0)
    use_wood(kit)
    kit.box((0, -0.045, -0.01), (1.3, 0.08, 0.22), bevel=0.014, cuts=3, rough=0.005, grain=0)
    for side in (-1, 1):
        for x, y, size in ((0.035, 0.55, (0.05, 1.06, 0.045)), (0.455, 0.55, (0.05, 1.06, 0.045))):
            use_wood(kit, 0.95, "timber")
            kit.box((side * x, y, 0.06), size, bevel=0.007, cuts=1, rough=0.002, grain=1)
        for y in (0.045, 0.56, 1.055):
            use_wood(kit, 0.95, "timber")
            kit.box((side * 0.245, y, 0.062), (0.38, 0.045 if y != 0.56 else 0.03, 0.04), bevel=0.007, cuts=0, rough=0, grain=0)
    return {"floor": False}


def make_leaf(kit):
    """Двері дощані 1,0 × 2,1: завіси на x = 0, полотно до +X, лице на −Z, ззаду дві поперечки й розкіс."""
    lay_boards(kit, 1.0, 2.1, 6, 0.038, "darkwood")
    for y in (0.3, 1.8):
        use_wood(kit, 0.9)
        kit.box((0.5, y, 0.036), (0.92, 0.14, 0.034), bevel=0.008, cuts=2, rough=0.003, grain=0)
        hang_strap(kit, y, 0.72, -0.024)
    use_wood(kit, 0.9)
    kit.beam((0.12, 0.38, 0.034), (0.86, 1.72, 0.034), 0.03, 0.13, bevel=0.008, cuts=2, rough=0.003)
    use_wood(kit, 0.7)
    kit.tube([(0.9, 0.92, -0.018), (0.9, 0.95, -0.07), (0.9, 1.13, -0.07), (0.9, 1.16, -0.018)], 0.014, 8)
    use_iron(kit)
    kit.box((0.86, 1.25, -0.024), (0.15, 0.035, 0.012), bevel=0.003, cuts=0, rough=0)
    return {"floor": False}


def make_porch(kit):
    """Ґанок 1,9 × 1,25 біля лиця стіни z = 0: два стовпи з розкосами, обв'язка й дощаний дашок, що спадає від стіни."""
    for side in (-1, 1):
        use_stone(kit)
        hew(kit, rect(side * 0.8 - 0.16, -0.1, side * 0.8 + 0.16, 0.12), -1.21, -0.89, chamfer=0.022, pitch=0.01, chips=2)
        use_wood(kit)
        kit.box((side * 0.8, 1.13, -1.05), (0.15, 2.04, 0.15), bevel=0.014, cuts=5, rough=0.007, bow=0.01, grain=1)
        use_wood(kit)
        kit.beam((side * 0.8, 1.72, -1.05), (side * 0.42, 2.14, -1.05), 0.08, 0.1, bevel=0.01, cuts=1, rough=0.004)
        use_wood(kit)
        kit.beam((side * 0.8, 2.3, -1.16), (side * 0.8, 2.3, 0.04), 0.12, 0.13, bevel=0.012, cuts=2, rough=0.006)
    use_wood(kit)
    kit.box((0, 2.2, -1.05), (1.86, 0.15, 0.14), bevel=0.014, cuts=4, rough=0.008, bow=-0.012, grain=0)
    for x in (-0.86, -0.29, 0.29, 0.86):
        use_wood(kit)
        kit.beam((x, 2.36, -1.32), (x, 2.8, 0.04), 0.08, 0.1, bevel=0.01, cuts=1, rough=0.004)
    pitch = math.atan2(0.44, 1.36)
    for row in range(5):
        along, at = row * 0.31, -0.98
        shares = [kit.between(0.75, 1.25) for _ in range(5)]
        use_wood(kit, layer="timber")
        with kit.since(1), kit.at(y=2.42, z=-1.4, pitch=-pitch):
            kit.box((0, 0.04, along + 0.18), (1.96, 0.026, 0.4), bevel=0, cuts=0, rough=0, turn=(0.09, 0, 0), grain=2)
        for share in shares:
            wide = share / sum(shares) * 1.96
            use_wood(kit, layer="timber", wear=0.5)
            with kit.upto(0), kit.at(y=2.42, z=-1.4, pitch=-pitch):
                kit.box((at + wide / 2, 0.035 + kit.between(0, 0.012), along + 0.18 + kit.between(-0.025, 0.015)), (wide - 0.01, 0.026, 0.4), bevel=0.005, cuts=0, rough=0, turn=(0.09, kit.between(-0.02, 0.02), 0), grain=2)
            at += wide
    return {"floor": True}


def make_step(kit):
    """Сходинка 1,1 × 0,17 × 0,42: камінь, стоптаний посередині; спина на z = 0,04."""
    use_stone(kit)
    hew(kit, rect(-0.55, -0.08, 0.55, 0.17), -0.42, 0.04, chamfer=0.024, pitch=0.008, chips=3,
        slope=lambda x, y, z: y - (0.024 * max(0, 1 - (x / 0.42) ** 2) if y > 0.1 else 0))
    return {"floor": True}


def make_chimney(kit):
    """Димар 0,72 × 0,72, видно від y = 0 до 1,45; низ на 0,4 у даху. Ряди перев'язані, угорі плити й темний хід."""
    rows = [kit.between(0.22, 0.32) for _ in range(6)]
    scale, bottom = 1.65 / sum(rows), -0.4
    for index, high in enumerate(rows):
        top = bottom + high * scale
        joint = kit.between(-0.08, 0.12)
        for left, right in ((-0.36, joint), (joint, 0.36)):
            use_stone(kit)
            with kit.since(1), kit.at(yaw=((index + 1) % 2) * math.pi / 2):
                hew(kit, rect(left + 0.004, bottom + 0.004, right - 0.004, top - 0.004), -0.36, 0.36, chamfer=0.02, chips=1)
        for side in range(4):
            long = 0.36 if (side + index) % 2 else 0.12
            with kit.at(yaw=side * math.pi / 2):
                split = joint if side < 2 else -joint
                for left, right in ((-0.36, split), (split, long)) if long > 0.2 else ((-0.12, long),):
                    use_stone(kit)
                    with kit.upto(0):
                        hew(kit, rect(left + 0.004, bottom + 0.004, right - 0.004, top - 0.004), -0.36 - kit.between(-0.012, 0.018), -0.12, chamfer=0.02, pitch=0.016, chips=1, hidden=(0,))
        bottom = top
    for side in range(4):
        with kit.at(yaw=side * math.pi / 2):
            use_stone(kit)
            hew(kit, rect(-0.44, 1.25, 0.2, 1.36), -0.44, -0.2, chamfer=0.018, pitch=0.008, chips=1)
    for side in range(4):
        with kit.at(yaw=side * math.pi / 2):
            use_stone(kit, 0.9)
            hew(kit, rect(-0.31, 1.36, 0.12, 1.45), -0.31, -0.12, chamfer=0.016, pitch=0.006, chips=0)
    kit.use("hewn", (0.05, 0.045, 0.04))
    kit.box((0, 1.2, 0), (0.42, 0.04, 0.42), bevel=0, cuts=0, rough=0)
    return {"floor": False}


def make_railing(kit):
    """Поруччя 1,6 м: стовпчик на лівому краю (x = −0,8), решта — до наступного."""
    use_wood(kit)
    kit.box((-0.8, 0.5, 0), (0.12, 1.02, 0.12), bevel=0.014, cuts=2, rough=0.006, grain=1)
    use_wood(kit)
    kit.box((-0.8, 1.03, 0), (0.17, 0.05, 0.17), bevel=0.016, cuts=0, rough=0)
    use_wood(kit, wear=0.7)
    kit.box((0, 0.9, 0), (1.52, 0.075, 0.11), bevel=0.018, cuts=4, rough=0.006, bow=-0.012, grain=0)
    use_wood(kit)
    kit.box((0, 0.16, 0), (1.52, 0.08, 0.07), bevel=0.012, cuts=3, rough=0.005, grain=0)
    for index in range(8):
        use_wood(kit, layer="timber")
        with kit.at(x=-0.62 + index * 0.187 + kit.between(-0.012, 0.012), roll=kit.between(-0.02, 0.02)):
            kit.box((0, 0.53, 0), (kit.between(0.042, 0.055), 0.7, 0.036), bevel=0.008, cuts=1, rough=0.003, grain=1)
    return {"floor": True}


MODELS = {
    "village-post": make_post,
    "village-rail": make_rail,
    "village-brace": make_brace,
    "village-joist": make_joist,
    "village-rafter": make_rafter,
    "village-ridge": make_ridge,
    "village-thatch-edge": make_thatch_edge,
    "village-shingle-edge": make_shingle_edge,
    "village-shutter": make_shutter,
    "village-window": make_window,
    "village-leaf": make_leaf,
    "village-porch": make_porch,
    "village-step": make_step,
    "village-chimney": make_chimney,
    "village-railing": make_railing,
}
