"""Камʼяна фортеця: силует і деталь муру. Поле стіни лишається матеріалом. Довжини в метрах."""
import math

from kit import arc
from masonry import THROUGH, bend_arc, hew, lay_course, rect, use_stone

ROW = 0.30


def make_quoin(long):
    """Мур тягнеться до −X від початку координат, торець дивиться на +X; ряд 0,30 м."""
    def make(kit):
        use_stone(kit)
        hew(kit, rect(-long, 0.003, 0.03, ROW - 0.003), chamfer=0.011, pitch=0.013, chips=3)
        return {"floor": False}
    return make


def make_jamb(wide):
    """Одвірок: камінь праворуч від отвору, укіс дивиться на −X і має широку фаску."""
    def make(kit):
        use_stone(kit)
        hew(kit, rect(0, 0.003, wide, 0.417), chamfer=0.014, pitch=0.012, chips=1, splay=0.075, splayed=3)
        return {"floor": False}
    return make


def find_arch():
    """Лук прольотом 1 зі стрілою 0,17: замок торкається y = 0, пʼяти на y = −0,17."""
    half, rise = 0.5, 0.17
    radius = (half * half + rise * rise) / (2 * rise)
    return -radius, radius, math.asin(half / radius)


def lay_voussoir(kit, start, end, thick, **options):
    center, radius, _ = find_arch()
    outline = [bend_arc(center, reach, turn) for turn, reach in ((start, radius), (end, radius), (end, radius + thick), (start, radius + thick))]
    use_stone(kit)
    hew(kit, outline, **{"chamfer": 0.016, "pitch": 0.014, "chips": 1, "splay": 0.06, "splayed": 0} | options)


KEY = 0.118


def make_arch(kit):
    _, _, limit = find_arch()
    for side in (-1, 1):
        for index in range(3):
            start, end = (KEY + 0.004 + (limit - KEY) * (index + step) / 3 - (0.005 if step else 0) for step in (0, 1))
            lay_voussoir(kit, *((start, end) if side > 0 else (-end, -start)), 0.31 + (0.035 if index % 2 else 0) + kit.between(-0.012, 0.012))
    return {"floor": False}


def make_keystone(kit):
    lay_voussoir(kit, -KEY, KEY, 0.42, front=-THROUGH - 0.05, rear=THROUGH + 0.05, chamfer=0.022, pitch=0.02, chips=2)
    return {"floor": False}


def make_sill(kit):
    """Підвіконня: верх на y = 0, спадає назовні, під низом виїмка від дощу не видна."""
    use_stone(kit, 0.96)
    hew(kit, rect(-0.5, -0.13, 0.5, 0), -0.66, 0.56, chamfer=0.02, pitch=0.006, chips=2,
        slope=lambda x, y, z: y - max(0, -0.42 - z) * 0.22 * (y + 0.13) / 0.13)
    return {"floor": False}


def make_plinth(kit):
    """Цоколь ставлять на лице муру (z = 0): виступ 0,11, верх скошений, спина на 5 см у мурі."""
    def slope(x, y, z):
        return y - max(0, -z - 0.02) * 0.75 if y > 0.36 else y

    lay_course(kit, -0.5, 0.5, -0.12, 0.46, [kit.between(0.9, 1.3), kit.between(0.7, 1.1)], -0.11, 0.05, chamfer=0.013, pitch=0.013, chips=2, hidden=(0,), slope=slope)
    return {"floor": False}


def make_coping(kit):
    """Накривні камені на верх муру: двосхилий верх, звис 0,09 по обидва боки за товщини 1."""
    for left, right in ((-0.5, kit.between(-0.08, 0.1)), (None, 0.5)):
        left = edge if left is None else left
        edge = right
        use_stone(kit)
        hew(kit, rect(left + 0.004, -0.02, right - 0.004, 0.17), -0.6, 0.6, chamfer=0.015, pitch=0.012, chips=2,
            slope=lambda x, y, z: y + (0.6 - abs(z)) * 0.16 if y > 0.06 else y)
    return {"floor": False}


def make_merlon(kit):
    """Зубець шириною 0,90 на верху муру; крок 1,50."""
    rows = [(0.0, 0.31, (1.2, 1)), (0.31, 0.58, (0.8, 1, 0.7)), (0.58, 0.84, (1, 1.35))]
    for bottom, top, lengths in rows:
        lay_course(kit, -0.45, 0.45, bottom, top, lengths, -0.47, 0.47, chamfer=0.01, pitch=0.013, chips=1)
    use_stone(kit)
    hew(kit, rect(-0.51, 0.835, 0.51, 0.97), -0.55, 0.55, chamfer=0.016, pitch=0.01, chips=3,
        slope=lambda x, y, z: y + (0.55 - abs(z)) * 0.2 if y > 0.9 else y)
    # тіло розчину: крізь шви й відколи видно його, а не порожнечу
    kit.use("hewn", (1, 1, 1), wear=0, dyed=True)
    kit.box((0, 0.42, 0), (0.884, 0.838, 0.924), bevel=0, cuts=0, rough=0)
    return {"floor": False}


def make_buttress(kit):
    """Контрфорс біля лиця муру (z = 0): дві сходини, спина в мурі. Висота 3."""
    steps = [(0.0, 1.62, 0.8, 0.90), (1.62, 2.76, 0.48, 0.78)]
    for start, end, deep, wide in steps:
        count = round((end - start) / 0.36)
        for row in range(count):
            bottom, top = (start + (end - start) * (row + step) / count for step in (0, 1))
            lengths = [(1.5, 1), (1, 1.4), (1,)][(row + round(start)) % 3]
            lay_course(kit, -wide / 2, wide / 2, bottom - (0.1 if bottom == 0 else 0), top, lengths, -deep, 0.05, chamfer=0.022, pitch=0.018, chips=1,
                       # шов між рядами: інакше опуклий верх нижнього каменя перекриває площину зрізу
                       slope=lambda x, y, z, low=bottom, high=top: min(max(y, low + 0.002), high - 0.014))
    for bottom, deep, inner, wide in ((1.62, 0.84, 0.44, 0.94), (2.76, 0.52, -0.05, 0.82)):
        use_stone(kit)
        rise = 0.26
        hew(kit, rect(-wide / 2, bottom - 0.02, wide / 2, bottom + 0.1), -deep, -inner, chamfer=0.022, pitch=0.01, chips=2,
            slope=lambda x, y, z: y + (deep + z) / (deep - inner) * rise if y > bottom + 0.04 else y)
    return {"floor": True}


def make_corbel(kit):
    """Консоль під галерею: верх на y = 0, виліт 0,46 від лиця муру z = 0."""
    for bottom, top, deep, swing in ((-0.24, 0.0, 0.46, 0.17), (-0.46, -0.24, 0.27, 0.15)):
        use_stone(kit)
        hew(kit, rect(-0.14, bottom, 0.14, top), -deep, 0.05, chamfer=0.016, pitch=0.006, chips=1,
            slope=lambda x, y, z: y + swing * max(0, (-z - deep * 0.45) / (deep * 0.55)) ** 1.6 * (top - y) / (top - bottom))
    return {"floor": False}


def make_leaf(kit):
    """Двері з окуттям 1,0 × 2,1: завіси на x = 0, полотно до +X, лице на −Z."""
    left = 0.0
    for index in range(5):
        wide = 0.2 + (0.012 if index % 2 else -0.008)
        right = 1.0 if index == 4 else left + wide
        kit.wood("darkwood", 1.15)
        kit.box(((left + right) / 2, 1.05, 0), (right - left - 0.005, 2.1 - kit.between(0, 0.008), 0.055), bevel=0.007, rough=0.002, grain=1)
        left = right
    for y in (0.32, 1.04, 1.76):
        kit.wood("darkwood", 0.95)
        kit.box((0.5, y, 0.045), (0.92, 0.15, 0.04), bevel=0.008, grain=0)
    for y in (0.32, 1.76):
        kit.use("iron", (0.55, 0.55, 0.58), wear=0.5)
        for side, reach in ((-1, 0.86), (1, 0.5)):
            kit.strap([(-0.02, y, side * 0.028), (reach * 0.5, y, side * 0.028), (reach, y, side * 0.028)], (0, -side, 0), 0.07, 0.008)
        kit.strap([(0.8, y - 0.075, -0.028), (0.9, y, -0.028), (0.8, y + 0.075, -0.028)], (1, 0, 0), 0.05, 0.008)
        kit.tube([(-0.02, y - 0.07, -0.01), (-0.02, y + 0.07, -0.01)], 0.022, 10)
        for x in (0.09, 0.29, 0.49, 0.69):
            kit.stud((x, y, -0.036), (0, 0, -1), 0.015)
    kit.use("iron", (0.55, 0.55, 0.58), wear=0.6)
    kit.box((0.87, 1.04, -0.031), (0.11, 0.24, 0.008), bevel=0.002, cuts=0, rough=0)
    kit.tube(arc((0.87, 0.99, -0.055), 0.058, 0, math.tau, 14, "xy")[:-1], 0.009, 7, is_loop=True)
    kit.stud((0.87, 1.05, -0.034), (0, 0, -1), 0.022)
    for y in (0.62, 0.78, 1.34, 1.5):
        for x in (0.1, 0.3, 0.5, 0.7, 0.9):
            with kit.upto(0):
                kit.stud((x, y, -0.027), (0, 0, -1), 0.012)
    return {"floor": False}


def make_grate(kit):
    """Ґратка 1,2 × 2,2: низ у вістрях на y = 0, товщина 0,08; опускна брама рухається вгору цілою."""
    for index in range(6):
        x = -0.54 + index * 0.216
        kit.use("iron", (0.5, 0.5, 0.53), wear=0.5)
        kit.box((x, 1.17, 0), (0.042, 2.06, 0.03), bevel=0.006, cuts=2, rough=0.003)
        kit.tube([(x, 0.15, 0), (x, 0.0, 0)], [0.026, 0.002], 6, caps=False)
    for index in range(6):
        y = 0.3 + index * 0.36
        kit.use("iron", (0.44, 0.44, 0.47), wear=0.5)
        kit.box((0, y, -0.028), (1.2, 0.05, 0.022), bevel=0.005, cuts=3, rough=0.003)
        for column in range(6):
            with kit.upto(1):
                kit.stud((-0.54 + column * 0.216, y, -0.039), (0, 0, -1), 0.014)
    return {"floor": False}


MODELS = {
    **{f"fortress-quoin-long-{index}": make_quoin(0.52 + index * 0.03) for index in (1, 2, 3)},
    **{f"fortress-quoin-short-{index}": make_quoin(0.29 + index * 0.02) for index in (1, 2, 3)},
    "fortress-jamb-long": make_jamb(0.36),
    "fortress-jamb-short": make_jamb(0.22),
    "fortress-arch": make_arch,
    "fortress-keystone": make_keystone,
    "fortress-sill": make_sill,
    **{f"fortress-plinth-{index}": make_plinth for index in (1, 2)},
    **{f"fortress-coping-{index}": make_coping for index in (1, 2)},
    **{f"fortress-merlon-{index}": make_merlon for index in (1, 2)},
    "fortress-buttress": make_buttress,
    "fortress-corbel": make_corbel,
    "fortress-leaf": make_leaf,
    "fortress-grate": make_grate,
}
