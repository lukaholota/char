"""Кінське тіло кентавра: тулуб, що виростає з людських стегон. Передні ноги коня тримаються за ноги героя, задні й хвіст — за власні кістки (steed-gait.ts)."""
from beast_feet import *

SIZE, FORELEG, GRAIN = .80, .27, .005
SOURCE_HEIGHTS, HEIGHTS = [0, .08, .33, .68], [0, .08, .44, .68]
TAIL = [(0, .930, -.775), (0, .720, -.875), (0, .450, -.900), (0, .150, -.910)]
HIND = [(.105, .800, -.620), (.112, .345, -.712), (.125, .085, -.668), (.128, .004, -.600)]
WAIST = 1.050

place_horse = lambda v: (v + [0, .886, -FORELEG]) * SIZE + [0, 0, .020]
fore = lambda z: ease(-.26, -.14, z)


def find_foreleg(y):
    """Скільки нога героя стоїть убік від кінської."""
    return np.interp(y, [.075, .521, .70], [.098, .048, 0])


def straighten_foreleg(p):
    """Точка героя → точка коня: нижче грудей передня нога ступає туди, де стоїть людська."""
    front, x, y = fore(p[..., 2]), p[..., 0], p[..., 1]
    return np.stack([(x - find_foreleg(y) * front).clip(-.02), y + (np.interp(y, HEIGHTS, SOURCE_HEIGHTS) - y) * front * (y < .68), p[..., 2]], -1)


def shape_waist(x, y, z):
    """Гладкий людський стан, що тоншає донизу й розчиняється в кінських грудях."""
    wide, deep = np.interp(y, [.90, 1.00, 1.05], [.170, .157, .147]), np.interp(y, [.90, 1.00, 1.05], [.106, .112, .108])
    return ((np.abs(x / wide) ** 2.3 + np.abs((z - np.interp(y, [.95, 1.05], [.018, .028])) / deep) ** 2.3 + 1e-9) ** (1 / 2.3) - 1) * deep + (1.0 - y).clip(0) ** 2 * 4


def shape_horse(horse):
    def field(p):
        m = p.copy(); m[..., 0] = np.abs(m[..., 0]); x, y, z = np.moveaxis(m, -1, 0)
        d = horse(straighten_foreleg(m).reshape(-1, 3)).reshape(y.shape)
        return blend(cut_soft(d, y - (.985 - .20 * (z + .05)), .090), shape_waist(x, y, z), .075)
    return field


def meet_waist(b, v):
    """Верхній край лягає на шкіру стану: під одягом він такий самий тонкий, а на голому тілі шерсть починається без сходинки."""
    trunk = np.flatnonzero((b.v[:, 1] > .9) & (b.v[:, 1] < 1.2) & (np.maximum(b.arm["l"], b.arm["r"]) < .3)); far, near = cKDTree(b.v[trunk]).query(v, k=6); share = 1 / (far + .004) ** 2; share /= share.sum(1, keepdims=True)
    way = unit((b.n[trunk][near] * share[..., None]).sum(1)); high = ((v - (b.v[trunk][near] * share[..., None]).sum(1)) * way).sum(1)
    return v - way * ((high - .0025) * ease(.985, 1.035, v[:, 1]) * ease(-.22, -.14, v[:, 2]))[:, None]


def paint_horse(c, made):
    source = straighten_foreleg(np.abs(c.v) * [1, 1, 0] + c.v * [0, 0, 1])
    mask = made.read_mask(source, 9); y, z = c.v[:, 1], c.v[:, 2]; plain = ease(.84, .92, y) * ease(-.40, -.25, z)
    return lerp(.5 + (mask - .5) * .9, .5, plain).clip(.05, .97)


def make_horse(b):
    made = Sculpture("horse", place_horse); c = mesh_field(shape_horse(measure_far(*made.smooth)), (-.340, -.010, -1.000), (.340, 1.100, .290), PELT, GRAIN)
    c = relax(c, 3, .5); c.v = meet_waist(b, c.v); c = relax(c, 6, .5, 1 - ease(.88, .93, c.v[:, 1]) * ease(1.045, 1.02, c.v[:, 1]) * ease(-.2, -.1, c.v[:, 2])); c = trim(c, WAIST - c.v[:, 1] + ease(-.16, -.22, c.v[:, 2])); mask = paint_horse(c, made); c.uv = np.stack([np.arctan2(c.v[:, 0], c.v[:, 1] - .70) * .16, -c.v[:, 2] + (1 - c.v[:, 1]) * ease(.62, .50, c.v[:, 1])], 1)
    hoof = ease(.052, .046, c.v[:, 1]); c.v[:, 1] = np.maximum(c.v[:, 1], .0008); c.least = .45
    return [(c, np.maximum(mask, .97 * hoof))]


def hang_horse(b):
    pieces = make_horse(b); v = b.v; legs = np.maximum(b.leg["l"], b.leg["r"]) > .5
    return Part("steed", [(c, "steed") for c, _ in pieces], (legs | (v[:, 1] < WAIST - .030)) & (np.maximum(b.arm["l"], b.arm["r"]) < .3), [30000, 9000, 2600, 720], steed=[*HIND, *TAIL], paint=paint_nearest(pieces))


PARTS = {"centaur-steed": hang_horse}
