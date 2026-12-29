"""Суцільні перетинки на одній петлі: метеликові крила феї та шкірясті крила тифлінга."""
from features import *
from wings import Arm, UP, Wing
from beasts import BARE, paint_nearest
from wear import Part

KERATIN = 22
HIDE = 19
ANGLES = np.array([15, 45, 75, 98, 122, 148.0])
HINGE = np.array([0.026, 1.0, -0.112])
#        кут від низу, довжина
FORE = np.array([(82, 0.10), (86, 0.33), (96, 0.50), (108, 0.60), (120, 0.69), (131, 0.75), (141, 0.71), (150, 0.53), (157, 0.29), (162, 0.10)])
HIND = np.array([(7, 0.10), (14, 0.32), (24, 0.46), (36, 0.52), (50, 0.49), (64, 0.45), (78, 0.38), (90, 0.23), (97, 0.10)])


DEMON_EDGE = np.array([(12, 0.10), (18, 0.40), (40, 0.56), (66, 0.66), (92, 0.76), (116, 0.86), (139, 0.96), (142, 0.60), (147, 0.10)])
DEMON_BONES = [18, 40, 66, 92, 116, 139]


def spread(side, angles=ANGLES):
    side = unit(np.asarray(side, float)); turn = np.radians(angles)[:, None]
    roots = HINGE * [1, 0, 1] + UP * np.interp(ANGLES, [15, 148], [1.32, 1.40])[:, None]
    skin = np.cross(side, UP); skin *= np.sign(-skin[2])
    return roots, np.sin(turn) * side - np.cos(turn) * UP, np.repeat(skin[None], 6, 0)


DEMON = Wing(spread((0.97, 0, -0.24)), spread((0.80, 0, -0.60), np.linspace(22, 140, 6)))
FAIRY = Wing(spread((0.97, 0, -0.24)), spread((0.80, 0, -0.60)))


def shape_sheet(outline, veins, rows, columns, lift, rng):
    """Перетинка полярною сіткою від петлі: (тканини, маски, місце між променями)."""
    angle = np.linspace(outline[0, 0], outline[-1, 0], columns); share = np.linspace(0.015, 1, rows) ** 0.86
    reach = curve_through([(a, r, 0) for a, r in outline], 400); reach = np.interp(angle, reach[:, 0], reach[:, 1])
    between = np.abs(((np.interp(angle, veins, np.arange(len(veins))) + 0.5) % 1) - 0.5) * 2
    reach = reach * (1 - 0.045 * between**2)
    turn, side, skin = np.radians(angle)[None, :, None], FAIRY.opened[1][0], FAIRY.opened[2][0]
    side = unit(side * [1, 0, 1]); far = share[:, None] * reach[None]
    roots = HINGE * [1, 0, 1] + UP * np.interp(angle, [15, 148], [1.32, 1.40])[None, :, None]
    bulge = 0.10 * far**1.5 + lift - 0.006 * np.cos(between * np.pi)[None] * share[:, None]
    spots = roots + far[..., None] * (np.sin(turn) * side - np.cos(turn) * UP) + bulge[..., None] * skin
    near_vein = np.min(np.abs(angle[:, None] - np.asarray(veins)[None]), 1)[None] * np.pi / 180 * far
    band = share[:, None] + 0.05 * np.sin(angle * 0.9)[None] + 0.03 * rng.normal(0, 1, columns)[None] * 0.4
    mask = 0.62 - 0.12 * ease(0.05, 0.30, band)
    mask = lerp(mask, 0.02, ease(0.40, 0.50, band) * ease(0.72, 0.62, band) * (1 - 0.55 * between[None] ** 3))
    mask = lerp(mask, 0.97, ease(0.76, 0.86, band))
    dot = np.hypot((share[:, None] - 0.925) * reach[None] / 0.017, (1 - between[None]) * 0.0 + (between[None] - 1) * 2.4)
    mask = lerp(mask, 0.03, ease(1.0, 0.6, dot))
    mask = lerp(mask, 0.95, ease(0.0065, 0.0025, near_vein) * ease(0.02, 0.08, share[:, None]))
    uv = np.stack([far, np.broadcast_to(angle * 0.006, far.shape)], -1); made = []
    where = np.broadcast_to(np.interp(angle, ANGLES, np.arange(6.0))[None], far.shape)
    for face in (1, -1):
        sheet = grid(spots + skin * 0.0010 * face, uv, False, KERATIN)
        if (sheet.normals().mean(0) @ skin) * face < 0: sheet.f = sheet.f[:, ::-1]
        made.append((sheet, mask.ravel(), where.ravel()))
    return made


def shape_leather(rows=70, columns=131):
    """Шкіра між кістяними пальцями: край провисає між їхніми кінцями, самі пальці опуклі з обох боків."""
    angle = np.linspace(DEMON_EDGE[0, 0], DEMON_EDGE[-1, 0], columns); share = np.linspace(0.015, 1, rows) ** 0.9
    reach = np.interp(angle, *DEMON_EDGE.T)
    between = np.abs(((np.interp(angle, DEMON_BONES, np.arange(6.0)) + 0.5) % 1) - 0.5) * 2
    reach = reach * (1 - 0.24 * (1 - (1 - between) ** 1.7))
    turn, side, skin = np.radians(angle)[None, :, None], DEMON.opened[1][0], DEMON.opened[2][0]
    side = unit(side * [1, 0, 1]); far = share[:, None] * reach[None]
    bone = np.min(np.abs(angle[:, None] - np.asarray(DEMON_BONES)[None]), 1)[None] * np.pi / 180 * far
    thick = 0.0010 + (0.011 - 0.007 * share[:, None]) * np.sqrt(np.clip(1 - (bone / (0.013 - 0.007 * share[:, None])) ** 2, 0, 1))
    roots = HINGE * [1, 0, 1] + UP * np.interp(angle, [15, 148], [1.32, 1.40])[None, :, None]
    sag = 0.12 * far**1.5 + 0.035 * between[None] ** 2 * share[:, None]
    spots = roots + far[..., None] * (np.sin(turn) * side - np.cos(turn) * UP) + sag[..., None] * skin
    mask = lerp(0.10 + 0.06 * (1 - between[None]), 0.5, ease(0.012, 0.004, bone))  # нижче .25 луски немає
    uv = np.stack([far, np.broadcast_to(angle * 0.006, far.shape)], -1); made = []
    where = np.broadcast_to(np.interp(angle, ANGLES, np.arange(6.0))[None], far.shape)
    for face in (1, -1):
        sheet = grid(spots + skin * (thick * face)[..., None], uv, False, HIDE)
        if (sheet.normals().mean(0) @ skin) * face < 0: sheet.f = sheet.f[:, ::-1]
        made.append((sheet, np.clip(mask, 0, 1).ravel(), where.ravel()))
    return made


def make_butterfly():
    rng = np.random.default_rng(5)
    return shape_sheet(FORE, [82, 92, 102, 112, 122, 132, 142, 152, 162], 62, 97, 0.004, rng) + shape_sheet(HIND, [7, 20, 34, 48, 62, 78, 97], 52, 73, -0.004, rng)


def hang_pair(body, left, wing, budget):
    right = [(Cloth(c.v * [-1, 1, 1], c.uv, c.f[:, ::-1], c.k), mask, along) for c, mask, along in left]
    places = np.concatenate([np.column_stack([c.v, np.clip(along, 0, 5) + side * 6]) for side, half in enumerate((left, right)) for c, _, along in half])
    both = left + right
    for c, *_ in both: c.least = 0.75
    return Part("wings", [(c, "wings") for c, *_ in both], BARE(body), budget, wings=(wing.list_rays(), places), paint=paint_nearest([(c, mask) for c, mask, _ in both]))


PARTS = {"fairy-wings": lambda body: hang_pair(body, make_butterfly(), FAIRY, [60000, 16000, 4200, 900]), "demon-wings": lambda body: hang_pair(body, shape_leather(), DEMON, [30000, 11000, 3400, 900])}
