"""Крила: шість променів уздовж руки, кожне перо жорстке й тримається за два сусідні, тож крило складається віялом, а не гнеться."""
import numpy as np
from beasts import BARE, paint_nearest
from scipy.spatial.transform import Rotation
from tailor import Cloth, ease, grid, unit
from wear import Part

PELT = 21
UP, OUT, BACK = np.array([0, 1.0, 0]), unit(np.array([0.96, 0, -0.28])), unit(np.array([-0.28, 0, -0.96]))


class Wing:
    """Ліве крило. Промінь: точка на руці, куди від неї дивляться пера і де зовнішній бік; opened — поза скелета, folded — складена."""

    def __init__(self, opened, folded):
        self.opened, self.folded = [tuple(np.asarray(row, float) for row in pose) for pose in (opened, folded)]

    def walk(self, along):
        """along 0…5 — від плеча до кінчика; частки сусідніх променів дають і точку, і напрям."""
        shares = self.share(along)
        return [shares @ row for row in self.opened]

    def share(self, along):
        along = np.clip(np.atleast_1d(along), 0, len(self.opened[0]) - 1)
        return np.maximum(1 - np.abs(along[:, None] - np.arange(len(self.opened[0]))), 0)

    def list_rays(self):
        """На промінь: корінь розкритого, корінь складеного, кватерніон між ними."""
        turns = [find_frame(way, skin).T @ find_frame(was, old) for (was, old), (way, skin) in zip(zip(*self.opened[1:]), zip(*self.folded[1:]))]
        return np.hstack([self.opened[0], self.folded[0], Rotation.from_matrix(turns).as_quat()])

    def fold(self, spots, along):
        """Де точки складеного крила: те саме змішування кісток, що й у грі."""
        made = np.zeros_like(spots)
        for at, share in enumerate(self.share(along).T):
            before, after = (find_frame(way[at], skin[at]) for _, way, skin in (self.opened, self.folded))
            made += share[:, None] * (self.folded[0][at] + (spots - self.opened[0][at]) @ before.T @ after)
        return made


def find_frame(way, skin):
    way = unit(way)
    skin = unit(skin - way * (way @ skin))
    return np.stack([way, skin, np.cross(way, skin)])


def spread_rays(root, joints, angles, twist):
    joints, turn = np.array(joints), np.radians(angles)[:, None]
    skin = unit(BACK + np.outer(twist, OUT))
    return root + joints[:, :1] * OUT + joints[:, 1:2] * UP + joints[:, 2:] * BACK, np.sin(turn) * OUT - np.cos(turn) * UP, skin


def shape_feathers(wing, along, turns, longs, wides, lifts, rng, starts=0.0, rises=0.0, rows=9, sides=2, bend=0.05, tilt=0.12, finger=0.0, outer=0.42, under=True, blunt=2.6, mask=None):
    """Низка пер. outer — частка ширини зовнішнього опахала; finger — наскільки кінець звужений; mask(частка довжини, частка ширини −1…1, номер) → маска."""
    count = len(along)
    roots, ways, skins = wing.walk(along)
    ways, skins = unit(ways), unit(skins)
    roots = roots + ways * np.broadcast_to(starts, count)[:, None]
    turn, side = np.radians(turns)[:, None], np.cross(ways, skins)
    side *= np.sign((side @ OUT) + (side @ UP))[:, None]
    ways, side = ways * np.cos(turn) + side * np.sin(turn), side * np.cos(turn) - ways * np.sin(turn)
    skins, side = skins * np.cos(tilt) - side * np.sin(tilt), side * np.cos(tilt) + skins * np.sin(tilt)
    rise = np.broadcast_to(rises, count)[:, None]
    ways, skins = unit(ways + skins * rise), unit(skins - ways * rise)
    t = 1 - (1 - np.linspace(0, 1, rows + 1)) ** 1.35
    cross = np.concatenate([-np.linspace(1, 0, sides + 1)[:-1], [-0.0, 0, 0.0], np.linspace(0, 1, sides + 1)[1:]])
    ridge = np.zeros(len(cross)); ridge[sides] = -1; ridge[sides + 1] = 0; ridge[sides + 2] = 1
    broad = ease(-0.06, 0.16, t) * (1 - t**blunt * 0.999) ** 0.62
    spots, shades, uvs, faces, owners = [], [], [], [], []
    quad = np.arange((rows + 1) * len(cross)).reshape(rows + 1, len(cross))
    tiles = np.stack([quad[:-1, :-1], quad[:-1, 1:], quad[1:, 1:], quad[1:, :-1]], -1).reshape(-1, 4)
    tiles = np.concatenate([tiles[:, [0, 1, 2]], tiles[:, [0, 2, 3]]])
    for at in range(count):
        long, wide, slim = longs[at], wides[at], np.ravel(finger)[at if np.size(finger) > 1 else 0]
        narrow = 1 - slim * ease(0.42, 0.62, t)
        left, right = wide * (1 - outer) * broad * narrow, wide * outer * broad * (1 - 0.35 * slim * ease(0.35, 0.55, t))
        # Опахало подекуди розходиться: край вузький зазор має ближче до кінця.
        torn = 1 - (rng.random((rows + 1, 2)) < 0.22) * rng.uniform(0.12, 0.34, (rows + 1, 2)) * ease(0.25, 0.5, t)[:, None] * 0.8
        reach = np.where(cross[None] < 0, left[:, None] * torn[:, :1], right[:, None] * torn[:, 1:]) * cross[None]
        stem = np.maximum(0.0026 * (long / 0.6) ** 0.5 * (1 - t) ** 0.7, 0.0004)
        reach = reach + ridge[None] * stem[:, None]
        # Борідки ростуть під кутом до кінця, тож край випереджає стрижень.
        ahead = np.abs(reach) * 0.55 * (1 - t[:, None] ** 3)
        length = t[:, None] * long + ahead
        sag = -bend * long * t[:, None] ** 2 - 0.9 * reach**2 / wide * 0.55 + (np.abs(ridge)[None] < 1) * (cross[None] == 0) * stem[:, None] * 0.8
        swerve = rng.normal(0, 0.012) * long * t[:, None] ** 2 + 0.035 * long * t[:, None] ** 2 * (outer < 0.45)
        spot = roots[at] + length[..., None] * ways[at] + (reach - swerve)[..., None] * side[at] + (sag + lifts[at])[..., None] * skins[at]
        tone = mask(t[:, None], cross[None], at) * np.ones_like(reach) + rng.normal(0, 0.045)
        for face in range(2 if under else 1):
            base = sum(map(len, spots))
            spots.append((spot - skins[at] * 0.0012 * face).reshape(-1, 3)); shades.append(tone.reshape(-1))
            uvs.append(np.stack([length - np.abs(reach) * 0.9 + at * 0.37, 4 + np.abs(reach) * 1.35], -1).reshape(-1, 2))
            facing = np.cross(side[at], ways[at]) @ skins[at] > 0
            faces.append(base + (tiles if facing ^ bool(face) else tiles[:, ::-1])); owners.append(np.full(spot[..., 0].size, along[at]))
    return Cloth(np.concatenate(spots), np.concatenate(uvs), np.concatenate(faces), PELT), np.concatenate(shades), np.concatenate(owners)


class Arm:
    """М'ясиста рука зі шкірною складкою спереду: на кожному промені півтовщина, виступ уперед і назад."""

    def __init__(self, thick, front, rear):
        self.facts = [np.asarray(row, float) for row in (thick, front, rear)]

    def measure(self, along):
        return [np.interp(along, range(6), row) for row in self.facts]

    def climb(self, along, share):
        """Точка на шкірі: share −1 — передній край, 1 — задній; повертає відступ уздовж пера, висоту й крутість шкіри."""
        thick, front, rear = self.measure(along)
        reach = rear if share > 0 else front
        height = thick * np.sqrt(1 - share**2)
        return share * reach, height, -share * thick / reach / np.sqrt(1 - share**2 + 0.05)

    def shape(self, wing):
        along, turn = np.linspace(-0.35, 5, 60), np.linspace(0, 2 * np.pi, 17)[:-1]
        roots, ways, skins = wing.walk(along)
        thick, front, rear = self.measure(along)
        roots = roots + np.minimum(along, 0)[:, None] * (0.08 * OUT + 0.25 * BACK)
        cos, sin = np.cos(turn), np.sin(turn)
        reach = np.where(cos > 0, rear[:, None], front[:, None]) * cos
        spots = roots[:, None] + reach[..., None] * unit(ways)[:, None] + (thick[:, None] * sin)[..., None] * unit(skins)[:, None]
        cloth = grid(spots, np.stack(np.broadcast_arrays(np.linspace(0, 0.8, 60)[:, None], 4 + turn[None] * 0.02), -1), closed=True, k=PELT)
        if (cloth.normals().reshape(spots.shape) * (spots - roots[:, None])).sum() < 0:
            cloth.f = cloth.f[:, ::-1]
        return cloth, np.full(len(cloth.v), 0.72), np.repeat(along, 16)


def edge_with(dark, pale, tip=0.0):
    """Темна середина, золотий край опахала; tip — наскільки темніший кінець."""
    return lambda t, x, at: dark - (dark - pale) * ease(0.45, 1.0, np.abs(x)) * ease(0.1, 0.4, t) * ease(1.0, 0.75, t) + tip * ease(0.60, 0.95, t)


def make_feathered(wing, arm, back, seed=7):
    """Рука, махові, криючі з обох боків і пера лопатки: (тканина, маска, місце вздовж руки)."""
    rng, made = np.random.default_rng(seed), [arm.shape(wing)]
    shaky = lambda count, size: 1 + rng.normal(0, size, count)

    def add(along, longs, wides, lifts, mask, on=wing, **facts):
        made.append(shape_feathers(on, along, rng.normal(0, 1.2, len(along)), longs * shaky(len(along), 0.03), wides * shaky(len(along), 0.05), lifts, rng, mask=mask, **facts))

    first = np.linspace(3.12, 5, 10)
    add(first, np.array([0.54, 0.59, 0.64, 0.70, 0.75, 0.79, 0.81, 0.80, 0.76, 0.66]), np.linspace(0.108, 0.082, 10), -0.0022 * np.arange(10.0) - 0.008, lambda t, x, at: 0.40 - 0.16 * np.abs(x) * ease(0.7, 0.4, t) + 0.60 * ease(0.42, 0.80, t), finger=np.clip((np.arange(10) - 2) / 5, 0, 1) * 0.50, outer=0.34, rows=12, bend=0.075)
    second = np.linspace(0.75, 3.0, 13)
    add(second, np.interp(second, [0.7, 1.4, 3], [0.46, 0.49, 0.52]), np.full(13, 0.112), 0.0022 * np.arange(13.0)[::-1] - 0.006, edge_with(0.52, 0.26, 0.44), outer=0.42, rows=9, bend=0.07)
    third = np.linspace(-0.2, 0.62, 7)
    add(third, np.linspace(0.34, 0.45, 7), np.full(7, 0.115), 0.026 + 0.003 * np.arange(7.0)[::-1], edge_with(0.54, 0.28, 0.34), outer=0.46, rows=7, bend=0.08)
    for face in (1, -1):
        pale = 0 if face > 0 else 0.14
        #        скільки, місце на руці, довжина, ширина, темна середина, рядів, піднесення над шкірою
        for count, share, long, wide, tone, rows, above in ((26, 0.80, 0.290, 0.084, 0.48, 6, 0.000), (30, 0.55, 0.200, 0.070, 0.44, 5, 0.005), (32, 0.22, 0.140, 0.058, 0.42, 4, 0.006), (34, -0.15, 0.108, 0.050, 0.46, 4, 0.004), (36, -0.50, 0.088, 0.044, 0.52, 3, 0.002), (36, -0.80, 0.070, 0.038, 0.56, 3, 0.000)):
            along = np.linspace(-0.3, 4.95, count) + rng.normal(0, 0.03, count)
            slim = np.interp(along, [0, 3, 5], [1, 0.95, 0.60])
            start, height, steep = arm.climb(along, share)
            add(along, long * slim, wide * slim, face * (height + above), edge_with(tone - pale, tone - pale - 0.24, 0.10), starts=start, rises=face * np.maximum(steep, -0.7 * height / long), rows=rows, sides=2 if rows > 5 else 1, bend=0.05, outer=0.5, under=False, blunt=3)
            if face < 0:
                made[-1][0].f = made[-1][0].f[:, ::-1]
    # Лопатка: верхні ряди накривають нижні; пера тримаються за спину, бо перший промінь у складеному крилі не рухається.
    for row, long in enumerate((0.170, 0.150, 0.125, 0.100)):
        along = np.linspace(0, 5, 9 - row % 2) + rng.normal(0, 0.05, 9 - row % 2)
        add(along, np.full(len(along), long), np.full(len(along), 0.058), np.full(len(along), 0.006 * row), edge_with(0.50, 0.28, 0.16), on=back, starts=0.165 - 0.055 * row, rows=4, sides=1, bend=0.10, outer=0.5, blunt=3)
        made[-1] = (*made[-1][:2], np.zeros(len(made[-1][2])))
    return made


EAGLE_ROOT = np.array([0.070, 1.42, -0.110])
OPENED = spread_rays(EAGLE_ROOT, [(0, 0, 0), (0.26, 0.06, 0.05), (0.42, 0.165, 0.045), (0.58, 0.27, 0.03), (0.69, 0.305, 0.015), (0.80, 0.315, 0)], [0, 5, 13, 30, 58, 85], [0, 0.05, 0.05, 0, -0.05, -0.12])
# Складене: згин підноситься над плечем і видний спереду, внутрішні пера заходять за хребет, махові сходяться біля стегон.
FOLDED = (
    [OPENED[0][0], (0.020, 1.405, -0.172), (0.105, 1.500, -0.205), (0.220, 1.575, -0.195), (0.290, 1.550, -0.172), (0.318, 1.495, -0.155)],
    [OPENED[1][0], (-0.04, -1, -0.05), (-0.14, -1, -0.05), (-0.23, -1, -0.04), (-0.25, -1, -0.05), (-0.21, -1, -0.06)],
    [OPENED[2][0], (-0.22, 0, -1), (-0.05, 0, -1), (0.20, 0, -1), (0.40, 0, -1), (0.45, 0, -1)],
)
EAGLE = Wing(OPENED, FOLDED)
EAGLE_ARM = Arm([0.062, 0.056, 0.044, 0.034, 0.024, 0.010], [0.050, 0.125, 0.095, 0.045, 0.028, 0.014], [0.070, 0.070, 0.055, 0.046, 0.034, 0.018])
_line = np.linspace(0, 1, 6)[:, None]
EAGLE_BACK = Wing((np.array([0.012, 1.515, -0.112]) + _line * [0.150, -0.030, 0.004], np.array([0.02, -1, -0.16]) + _line * [0.06, 0, 0], np.array([0.05, 0, -1.0]) + _line * [0.25, 0, 0]), OPENED)


def grow_wings(wing, arm, back, budget):
    def build(body):
        left = make_feathered(wing, arm, back)
        right = [(Cloth(cloth.v * [-1, 1, 1], cloth.uv, cloth.f[:, ::-1], PELT), mask, along) for cloth, mask, along in left]
        last = len(wing.opened[0]) - 1
        places = np.concatenate([np.column_stack([cloth.v, np.clip(along, 0, last) + side * (last + 1)]) for side, half in enumerate((left, right)) for cloth, _, along in half])
        both = left + right
        for cloth, *_ in both:
            # Тінь печеться з розкритого крила, а складене показує інші смуги пера.
            cloth.least = 0.5
        return Part("wings", [(cloth, "wings") for cloth, *_ in both], BARE(body), budget, wings=(wing.list_rays(), places), paint=paint_nearest([(cloth, mask) for cloth, mask, _ in both]))
    return build


PARTS = {"aarakocra-wings": grow_wings(EAGLE, EAGLE_ARM, EAGLE_BACK, [32000, 11000, 3200, 600])}
