"""Карикатурні крайності повзунків тіла: їх немає в MakeHuman, тож ліпимо з середньої фігури.

Форма — товщина кінцівок навколо кісток і тулуба навколо хребта; постава — поворот кісток у позі спокою,
тож суглоби йдуть за нею й горб лишається в кожному русі без жодної роботи під час гри.
"""
import numpy as np

from makehuman import BODY_VERTICES

TORSO = ("pelvis", "spine_01", "spine_02", "spine_03")


class Figure:
    """Середня фігура однієї статі з мірками, взятими з її власних суглобів."""

    def __init__(self, spots, bones, weights):
        self.spots, self.bones = spots, bones
        total = weights.sum(1, keepdims=True)
        self.weights = weights / np.maximum(total, 1e-9)
        self.names = [bone.name for bone in bones]
        self.heads = np.array([spots[bone.head].mean(0) for bone in bones])
        self.tails = np.array([spots[bone.tail].mean(0) for bone in bones])
        self.x, self.y, self.z = spots.T
        self.hip = self.head_of("thigh_l")[1]
        self.waist = self.head_of("spine_02")[1]
        self.chest = self.head_of("spine_03")[1] + 0.05
        self.shoulder = self.head_of("upperarm_l")[1]
        self.neck = self.head_of("neck_01")[1]
        spine = [self.head_of(name) for name in (*TORSO, "neck_01")]
        self.axis = np.interp(self.y, [at[1] for at in spine], [at[2] for at in spine])

    def head_of(self, name):
        return self.heads[self.names.index(name)]

    def share_of(self, *names):
        return self.weights[:, [at for at, name in enumerate(self.names) if name in names]].sum(1)


def ease(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def bell(value, middle, width):
    return np.exp(-(((value - middle) / width) ** 2))


class Shape:
    def __init__(self, figure):
        self.figure = figure
        self.moves = np.zeros_like(figure.spots)

    def swell_limb(self, bone, stops, thick):
        """Товщина кінцівки: thick — у скільки разів ширше в кожній з точок stops уздовж кістки."""
        f = self.figure
        for at in [at for at, name in enumerate(f.names) if name in (bone, f"{bone}_l", f"{bone}_r")]:
            head, way = f.heads[at], f.tails[at] - f.heads[at]
            along = (f.spots - head) @ way / (way @ way)
            out = f.spots - head - np.clip(along, 0, 1)[:, None] * way
            self.moves += out * (np.interp(along, stops, thick) - 1)[:, None] * f.weights[:, at][:, None]

    def swell_torso(self, heights, wide, front, back):
        """Ширина, живіт і спина тулуба на кожній висоті."""
        f = self.figure
        share = np.clip(f.share_of(*TORSO, "clavicle_l", "clavicle_r") + f.share_of("thigh_l", "thigh_r") * ease(f.hip - 0.12, f.hip + 0.04, f.y), 0, 1)
        depth = f.z - f.axis
        ahead = ease(-0.04, 0.04, depth)
        self.moves[:, 0] += f.x * (np.interp(f.y, heights, wide) - 1) * share
        self.moves[:, 2] += depth * (np.interp(f.y, heights, front) * ahead + np.interp(f.y, heights, back) * (1 - ahead) - 1) * share

    def pull(self, center, size, move, bones=None, front_only=False):
        """Горб або ямка з обох боків тіла."""
        f = self.figure
        sides = (1,) if center[0] == 0 else (1, -1)
        for side in sides:
            far = (((f.spots - np.array(center) * [side, 1, 1]) / size) ** 2).sum(1)
            near = np.clip(1 - far, 0, 1) ** 2
            if bones:
                near *= np.clip(f.share_of(*bones) * 1.6, 0, 1)
            if front_only:
                near *= ease(-0.03, 0.06, f.z - f.axis)
            self.moves += near[:, None] * np.array(move) * [side, 1, 1]

    def fill_back(self):
        """Спина важкого тіла йде рівною дугою: западину між сідницями й лопатками заповнюємо, щоб тулуб не складався літерою S."""
        f = self.figure
        spots = f.spots + self.moves
        share = np.clip(f.share_of(*TORSO, "clavicle_l", "clavicle_r", "thigh_l", "thigh_r"), 0, 1)
        behind = f.axis - spots[:, 2]
        middle = (np.arange(len(spots)) < BODY_VERTICES) & (np.abs(spots[:, 0]) < 0.035) & (f.spots[:, 2] < f.axis) & (share > 0.5)
        bands = [(height, behind[middle & (np.abs(spots[:, 1] - height) < 0.015)]) for height in np.arange(f.hip - 0.05, f.shoulder, 0.015)]
        heights, out = np.array([(height, band.max()) for height, band in bands if band.size]).T
        lack = stretch_over(heights, out) - out
        self.moves[:, 2] -= np.interp(spots[:, 1], heights, lack, 0, 0) * ease(0, 0.05, behind) * bell(f.x, 0, 0.16) * share


def stretch_over(heights, values):
    """Натягнута поверх значень нитка: жодної западини між краями."""
    hull = []
    for at in zip(heights, values):
        while len(hull) > 1 and (hull[-1][0] - hull[-2][0]) * (at[1] - hull[-2][1]) >= (hull[-1][1] - hull[-2][1]) * (at[0] - hull[-2][0]):
            hull.pop()
        hull.append(at)
    return np.interp(heights, *zip(*hull))


def turn_x(angle):
    c, s = np.cos(np.radians(angle)), np.sin(np.radians(angle))
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])


def turn_z(angle):
    c, s = np.cos(np.radians(angle)), np.sin(np.radians(angle))
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])


def pose(figure, spots, bend=None, spread=None, long=None, shift=None):
    """Нова поза спокою. bend — нахил уперед у градусах, spread — відведення вбік, long — довжина кістки,
    shift — зсув її початку вбік; назви без _l і _r міняють обидва боки."""
    bend, spread, long, shift = bend or {}, spread or {}, long or {}, shift or {}
    turns, starts, moves = [], [], []
    for at, bone in enumerate(figure.bones):
        kind = bone.name[:-2] if bone.name[-2:] in ("_l", "_r") else bone.name
        side = -1 if bone.name.endswith("_r") else 1
        parent = figure.names.index(bone.parent) if bone.parent else -1
        turn = turn_x(bend.get(kind, 0)) @ turn_z(spread.get(kind, 0) * side)
        head, way = figure.heads[at], figure.tails[at] - figure.heads[at]
        way = way / (np.linalg.norm(way) or 1)
        stretch = np.eye(3) + (long.get(kind, 1) - 1) * np.outer(way, way)
        start = head if parent < 0 else starts[parent] + moves[parent] @ (head - figure.heads[parent])
        starts.append(start + np.array([shift.get(kind, 0) * side, 0, 0]))
        turns.append(turn if parent < 0 else turns[parent] @ turn)
        moves.append(turns[at] @ stretch)
    placed = sum(figure.weights[:, at][:, None] * (starts[at] + (spots - figure.heads[at]) @ moves[at].T) for at in range(len(figure.bones)))
    out = np.where(figure.weights.sum(1)[:, None] > 0, placed, spots)
    for at, bone in enumerate(figure.bones):
        for ids, end in ((bone.head, figure.heads[at]), (bone.tail, figure.tails[at])):
            out[ids] = figure.spots[ids] + starts[at] + moves[at] @ (end - figure.heads[at]) - end
    return out


def sculpt_bulk(f):
    """Манга-качок: плечі ширші за двері, оса-талія, руки товщі за голову."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .25, .5, .8, 1], [2.1, 3.0, 3.3, 2.2, 1.6])
    s.swell_limb("lowerarm", [0, .25, .55, 1], [1.8, 3.0, 2.3, 1.3])
    s.swell_limb("hand", [0, 1], [1.55, 1.6])
    s.swell_limb("thigh", [0, .3, .6, 1], [1.35, 2.1, 1.95, 1.15])
    s.swell_limb("calf", [0, .25, .55, 1], [1.25, 2.3, 1.55, 1.0])
    s.swell_limb("neck", [0, 1], [2.4, 1.9])
    s.swell_torso([f.hip - .05, f.waist - .03, f.waist + .08, f.chest, f.shoulder], [1.0, .95, 1.35, 1.95, 1.62], [1.0, .92, 1.12, 1.65, 1.4], [1.1, 1.0, 1.4, 1.95, 1.7])
    s.pull((.095, f.chest + .03, f.head_of("spine_03")[2] + .15), (.15, .12, .17), (.012, .005, .085), TORSO)
    s.pull((f.head_of("upperarm_l")[0] + .03, f.shoulder, f.head_of("upperarm_l")[2]), (.18, .16, .18), (.09, .055, 0))
    s.pull((.085, f.neck - .03, -.03), (.15, .13, .14), (0, .115, -.02))
    s.pull((.065, f.hip - .03, -.09), (.12, .13, .13), (.01, 0, -.05))
    s.fill_back()
    return pose(f, f.spots + s.moves, spread={"upperarm": 24, "thigh": 5, "calf": -2}, long={"clavicle": 1.55}, shift={"thigh": .045, "upperarm": .03})


def sculpt_stick(f):
    """Сірникові руки й ноги: гострі лікті й коліна, плечей немає."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .3, .7, 1], [.5, .34, .34, .65])
    s.swell_limb("lowerarm", [0, .2, .6, 1], [.68, .4, .34, .6])
    s.swell_limb("thigh", [0, .3, .75, 1], [.6, .36, .34, .7])
    s.swell_limb("calf", [0, .3, .7, 1], [.7, .34, .34, .65])
    s.swell_limb("neck", [0, 1], [.5, .55])
    s.swell_torso([f.hip, f.waist, f.chest, f.shoulder], [.72, .66, .66, .7], [.76, .66, .62, .7], [.76, .72, .64, .7])
    return pose(f, f.spots + s.moves, spread={"clavicle": -13, "upperarm": 7}, long={"clavicle": .66}, bend={"spine_02": 4, "spine_03": 5, "neck_01": 8, "head": -14})


def sculpt_obese(f):
    """Ожиріння: живіт висить над поясом, стегна труться, руки не прилягають до боків."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .3, .65, 1], [1.7, 2.1, 1.85, 1.35])
    s.swell_limb("lowerarm", [0, .3, .7, 1], [1.45, 1.65, 1.35, 1.05])
    s.swell_limb("hand", [0, 1], [1.25, 1.2])
    s.swell_limb("thigh", [0, .35, .7, 1], [1.45, 1.75, 1.55, 1.35])
    s.swell_limb("calf", [0, .25, .65, 1], [1.4, 1.65, 1.35, 1.1])
    s.swell_limb("foot", [0, 1], [1.2, 1.2])
    s.swell_limb("neck", [0, 1], [1.8, 1.55])
    s.swell_torso([f.hip - .1, f.hip + .03, f.waist, f.waist + .08, f.chest, f.shoulder], [1.3, 1.75, 2.0, 1.9, 1.4, 1.18], [1.15, 1.7, 2.1, 1.85, 1.35, 1.2], [1.3, 1.4, 1.6, 1.55, 1.4, 1.2])
    belly = f.head_of("spine_01")[2] + .14
    s.pull((0, f.waist - .09, belly), (.34, .27, .28), (0, -.11, .15), TORSO + ("thigh_l", "thigh_r"), front_only=True)
    s.pull((.09, f.chest - .01, f.head_of("spine_03")[2] + .14), (.14, .13, .17), (.012, -.04, .06), TORSO)
    s.pull((.09, f.hip, -.12), (.16, .17, .16), (.02, -.02, -.035))
    s.fill_back()
    return pose(f, f.spots + s.moves, spread={"upperarm": 18, "thigh": 3, "calf": -1.5}, shift={"thigh": .055, "upperarm": .045})


def sculpt_gaunt(f):
    """Виснаження: запалий живіт, ребра й таз під сорочкою, щоки всередину."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .3, .7, 1], [.8, .58, .58, .78])
    s.swell_limb("lowerarm", [0, .3, .7, 1], [.8, .66, .55, .66])
    s.swell_limb("thigh", [0, .35, .75, 1], [.75, .62, .55, .78])
    s.swell_limb("calf", [0, .3, .7, 1], [.8, .62, .52, .72])
    s.swell_limb("neck", [0, 1], [.68, .72])
    s.swell_torso([f.hip - .05, f.hip + .03, f.waist, f.waist + .08, f.chest, f.shoulder], [.82, .86, .6, .7, .85, .9], [.8, .8, .48, .72, .86, .88], [.78, .85, .7, .78, .85, .88])
    return pose(f, f.spots + s.moves, spread={"clavicle": -4}, long={"clavicle": .9}, shift={"thigh": -.012})


def sculpt_frail(f):
    """Ледь ходить: горб вище голови, голова втоплена в плечі, коліна зігнуті й розведені, плечі зведені."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .3, .7, 1], [.8, .72, .72, .9])
    s.swell_limb("lowerarm", [0, .3, .7, 1], [.9, .76, .7, .82])
    s.swell_limb("thigh", [0, .35, .75, 1], [.86, .76, .72, .92])
    s.swell_limb("calf", [0, .3, .7, 1], [.92, .72, .68, .84])
    s.swell_limb("neck", [0, 1], [.75, .8])
    s.swell_torso([f.hip, f.waist, f.chest, f.shoulder], [.9, .8, .76, .72], [.92, .76, .66, .72], [.9, .95, 1.15, 1.05])
    s.pull((0, f.shoulder - .04, -.10), (.22, .2, .16), (0, .085, -.11), TORSO + ("clavicle_l", "clavicle_r"))
    return pose(f, f.spots + s.moves,
                bend={"spine_01": 18, "spine_02": 31, "spine_03": 34, "neck_01": 18, "head": -66, "upperarm": -58, "lowerarm": -44, "thigh": -30, "calf": 54, "foot": -24},
                spread={"clavicle": -24, "upperarm": 11, "thigh": 6, "calf": -7, "foot": 3}, long={"clavicle": .72, "neck_01": .45, "spine_02": .85, "spine_03": .85})


def sculpt_glam(f):
    """Ляльковий манекен: ноги від вух, лебедина шия, талія в кулак."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .5, 1], [.85, .78, .8])
    s.swell_limb("lowerarm", [0, .3, 1], [.82, .82, .68])
    s.swell_limb("thigh", [0, .4, 1], [1.02, .8, .58])
    s.swell_limb("calf", [0, .25, 1], [.75, .92, .58])
    s.swell_limb("neck", [0, 1], [.8, .84])
    s.swell_torso([f.hip - .1, f.hip, f.waist, f.waist + .07, f.chest, f.shoulder], [1.1, 1.18, .46, .62, 1.06, 1.14], [1.0, .95, .54, .74, 1.14, 1.0], [1.0, 1.05, .9, .92, 1.0, 1.0])
    return pose(f, f.spots + s.moves, long={"thigh": 1.55, "calf": 1.62, "neck_01": 1.75, "upperarm": 1.24, "lowerarm": 1.24, "clavicle": 1.18, "spine_01": .9, "spine_02": .9},
                bend={"spine_03": -4, "neck_01": -3, "head": 7})


def sculpt_ancient(f):
    """Давнина: сутулість, обвисле черевце й груди, тонкі кінцівки з вузлуватими суглобами."""
    s = Shape(f)
    s.swell_limb("upperarm", [0, .3, .7, 1], [.85, .66, .66, .95])
    s.swell_limb("lowerarm", [0, .3, .7, 1], [.95, .72, .62, .85])
    s.swell_limb("hand", [0, 1], [1.1, 1.1])
    s.swell_limb("thigh", [0, .35, .75, 1], [.9, .7, .66, 1.0])
    s.swell_limb("calf", [0, .3, .7, 1], [.98, .68, .6, .85])
    s.swell_limb("neck", [0, 1], [.82, .78])
    s.swell_torso([f.hip, f.waist, f.chest, f.shoulder], [1.02, 1.08, .84, .84], [1.0, 1.12, .78, .8], [.82, .9, 1.02, .95])
    s.pull((0, f.waist - .07, f.head_of("spine_01")[2] + .11), (.2, .17, .2), (0, -.07, .045), TORSO)
    s.pull((.09, f.chest, f.head_of("spine_03")[2] + .14), (.11, .12, .14), (0, -.06, -.005), TORSO)
    return pose(f, f.spots + s.moves,
                bend={"spine_01": 7, "spine_02": 13, "spine_03": 16, "neck_01": 14, "head": -34, "upperarm": -28, "lowerarm": -10, "thigh": -14, "calf": 27, "foot": -13},
                spread={"clavicle": -12, "upperarm": 7, "thigh": 4, "calf": -6, "foot": 2}, long={"clavicle": .86, "spine_02": .94})


def sculpt_butt(f):
    """Сідниці як у Паджа: дві величезні кулі позаду, стегна й верх ніг під ними ширші."""
    s = Shape(f)
    s.swell_limb("thigh", [0, .25, .55, 1], [1.8, 1.6, 1.22, 1.0])
    rise = f.y - (f.hip - .13)
    slope = np.interp(rise, [0, .04, .07, .10, .13, .16, .19, .22, .25, .28, .31, .34, .38], [1, .94, .78, .66, .55, .49, .45, .42, .37, .27, .17, .07, 0])
    dome = np.where(rise > 0, slope, np.sqrt(np.clip(1 - (rise / .19) ** 2, 0, 1)))
    behind = ease(-.1, .07, f.axis - f.z)
    share = np.clip(f.share_of("pelvis", "spine_01", "spine_02", "thigh_l", "thigh_r"), 0, 1)
    cheeks = bell(np.abs(f.x), .11, .15)
    s.moves[:, 2] -= .35 * dome * behind * cheeks * share
    s.moves[:, 0] += np.sign(f.x) * .13 * dome * ease(0, .1, np.abs(f.x)) * bell(f.x, 0, .25) * share
    s.moves[:, 1] -= .05 * dome * behind * cheeks * share
    return pose(f, f.spots + s.moves, spread={"thigh": 2.5}, shift={"thigh": .045})


def sculpt_maxcup(f):
    """Велика чашка: кругла крапля, що плавно росте від ключиць і мʼяко переходить у бік. Ціль MakeHuman тут сходиться в конус убік."""
    s = Shape(f)
    body = f.spots[:BODY_VERTICES]
    pulls = (
        (.084, f.chest + .026, (.094, .094, .12), (.006, -.009, .033)),
        (.080, f.chest + .004, (.078, .066, .12), (.002, -.004, .012)),
        (.068, f.chest + .082, (.096, .100, .12), (0, -.003, .022)),
        (.060, f.chest + .116, (.062, .082, .12), (0, 0, .015)),
        (.070, f.chest + .155, (.095, .072, .12), (0, 0, .006)),
        (.122, f.chest + .040, (.066, .105, .13), (.005, 0, .007)),
    )
    for x, y, size, move in pulls:
        front = body[(np.abs(body[:, 0] - x) < .02) & (np.abs(body[:, 1] - y) < .02), 2].max()
        s.pull((x, y, front), size, move, TORSO)
    middle = body[(np.abs(body[:, 0]) < .02) & (np.abs(body[:, 1] - f.chest - .05) < .02), 2].max()
    s.pull((0, f.chest + .05, middle + .01), (.028, .085, .09), (0, 0, -.006), TORSO)
    return s.moves


def sculpt_hugecup(f, maxcup):
    """Понад найбільшу чашку: круглі й зімкнуті, щоб тканина й кіраса не рвались на два мішки."""
    s = Shape(f)
    ahead = f.head_of("spine_03")[2] + .14
    s.pull((.078, f.chest - .012, ahead), (.15, .14, .18), (.014, -.014, .07), TORSO)
    s.pull((0, f.chest - .016, ahead), (.13, .12, .18), (0, -.008, .055), TORSO)
    return f.spots + maxcup * .8 + s.moves


def sculpt_vastcup(f, maxcup, hugecup):
    """Далеко понад найбільшу чашку: старі чашки сходяться гострим конусом, тож тут грудна стінка натягується на дві пружні кулі."""
    wall = f.spots + maxcup * .3
    middle = f.chest - .005
    side = np.where(f.x < 0, -1, 1)
    across, up = (wall[:, 0] * side - .095) / .115, (wall[:, 1] - middle) / .135
    rim = np.maximum(np.hypot(across, up), 1e-9)
    widest = np.radians(115 - 40 * np.clip(up / rim, 0, 1))
    angle = np.minimum(rim, 1) * widest
    reach = np.where(rim < 1, np.sin(angle) / (np.sin(widest) * rim), 1)
    ball = wall.copy()
    ball[:, 0] = side * np.maximum(.095 + .115 * across * reach, 0)
    ball[:, 1] = middle + .135 * up * reach
    ball[:, 2] += .21 * (np.cos(angle) - np.cos(widest)) / (1 - np.cos(widest))
    near = ease(0, .06, f.z - f.axis) * np.clip(f.share_of(*TORSO, "clavicle_l", "clavicle_r"), 0, 1)
    return wall + (ball - wall) * near[:, None] - f.spots - maxcup - hugecup


EXTREMES = dict(bulk=sculpt_bulk, stick=sculpt_stick, obese=sculpt_obese, gaunt=sculpt_gaunt, frail=sculpt_frail, glam=sculpt_glam, ancient=sculpt_ancient, butt=sculpt_butt)


def sculpt_extremes(spots, bones, weights, female=False):
    """Зсуви крайніх форм від середньої фігури, під іменами морфів пакета."""
    figure = Figure(spots, bones, weights)
    made = {name: shape(figure) - spots for name, shape in EXTREMES.items()}
    if female:
        made["maxcup"] = sculpt_maxcup(figure)
        made["hugecup"] = sculpt_hugecup(figure, made["maxcup"]) - spots
        made["vastcup"] = sculpt_vastcup(figure, made["maxcup"], made["hugecup"])
    return made
