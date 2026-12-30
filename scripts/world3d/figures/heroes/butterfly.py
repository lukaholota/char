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


# Кажаняче крило: плече, лікоть і зап'ясток (вбік, висота); далі на кожен промінь — суглоб, кут від низу й довжина.
DEMON_ARM = {"opened": ((0.00, 1.34), (0.24, 1.58), (0.38, 1.80)), "folded": ((0.00, 1.34), (0.21, 1.55), (0.29, 1.86))}
DEMON_JOINT = (0, 1, 2, 2, 2, 2)
DEMON_ANGLES = {"opened": (8, 22, 30, 62, 94, 126), "folded": (3, 6, 8, 20, 34, 52)}
DEMON_LONG = np.array([0.44, 0.68, 1.02, 1.02, 0.92, 0.78])


def spread(side, angles=ANGLES):
    side = unit(np.asarray(side, float)); turn = np.radians(angles)[:, None]
    roots = HINGE * [1, 0, 1] + UP * np.interp(ANGLES, [15, 148], [1.32, 1.40])[:, None]
    skin = np.cross(side, UP); skin *= np.sign(-skin[2])
    return roots, np.sin(turn) * side - np.cos(turn) * UP, np.repeat(skin[None], 6, 0)


def pose_bat(side, pose):
    side = unit(np.asarray(side, float)); turn = np.radians(DEMON_ANGLES[pose])[:, None]
    roots = np.array([HINGE * [1, 0, 1] + side * out + UP * high for out, high in np.array(DEMON_ARM[pose])[list(DEMON_JOINT)]])
    skin = np.cross(side, UP); skin *= np.sign(-skin[2])
    return roots, np.sin(turn) * side - np.cos(turn) * UP, np.repeat(skin[None], 6, 0)


DEMON = Wing(pose_bat((0.97, 0, -0.24), "opened"), pose_bat((0.72, 0, -0.70), "folded"))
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
    """Шкіра між кістками: край провисає між кінцями пальців, самі пальці опуклі з обох боків."""
    along = np.linspace(0, 5, columns); share = np.linspace(0.015, 1, rows) ** 0.9
    roots, ways, skins = DEMON.walk(along)
    skin = skins[0]
    between = np.abs(((along + 0.5) % 1) - 0.5) * 2
    reach = (DEMON.share(along) @ DEMON_LONG) * (1 - 0.30 * (1 - (1 - between) ** 1.7))
    far = share[:, None] * reach[None]
    angle = np.radians(DEMON.share(along) @ np.array(DEMON_ANGLES["opened"]))
    finger = np.where(np.round(along) >= 2, np.abs(along - np.round(along)) * np.radians(32), 9)[None] * far
    wide = 0.020 - 0.011 * share[:, None]
    thick = 0.0012 + (0.017 - 0.011 * share[:, None]) * np.sqrt(np.clip(1 - (finger / wide) ** 2, 0, 1))
    sag = 0.07 * far**1.5 + 0.030 * between[None] ** 2 * share[:, None]
    spots = roots[None] + far[..., None] * unit(ways)[None] + sag[..., None] * skin
    mask = lerp(0.10 + 0.06 * (1 - between[None]), 0.5, ease(0.016, 0.005, finger))  # нижче .25 луски немає
    uv = np.stack([far, np.broadcast_to(angle * 0.35, far.shape)], -1); made = []
    where = np.broadcast_to(along[None], far.shape)
    for face in (1, -1):
        sheet = grid(spots + skin * (thick * face)[..., None], uv, False, HIDE)
        if (sheet.normals().mean(0) @ skin) * face < 0: sheet.f = sheet.f[:, ::-1]
        made.append((sheet, np.clip(mask, 0, 1).ravel(), where.ravel()))
    shoulder, elbow, wrist = DEMON.opened[0][:3]
    thumb = wrist + np.array([0.035, 0.14, -0.01])
    return made + [shape_bone((shoulder, elbow, wrist), (0.040, 0.032, 0.026), (0, 1, 2), skin), shape_bone((wrist, thumb), (0.024, 0.002), (2, 2), skin)]


def shape_bone(joints, radii, along, skin, steps=10, sides=8):
    """Кістка руки крила: труба крізь суглоби, трохи пукатіша посередині кожної ланки."""
    part = np.linspace(0, len(joints) - 1, steps * (len(joints) - 1) + 1); at = np.arange(len(joints))
    path = np.stack([np.interp(part, at, np.array(joints)[:, axis]) for axis in range(3)], 1)
    radius = np.interp(part, at, radii) * (1 - 0.22 * np.sin(np.pi * (part % 1)) ** 2)
    ahead = unit(np.gradient(path, axis=0)); side = unit(np.cross(ahead, skin)); up = np.cross(ahead, side)
    turn = np.linspace(0, 2 * np.pi, sides, endpoint=False)[None, :, None]
    spots = path[:, None] + radius[:, None, None] * (side[:, None] * np.cos(turn) + up[:, None] * np.sin(turn))
    uv = np.stack(np.meshgrid(np.arange(sides) / sides * 0.2, part * 0.3), -1)
    tube = grid(spots, uv, True, HIDE)
    outward = tube.normals().reshape(len(part), sides, 3) * (spots - path[:, None])
    if outward.sum() < 0: tube.f = tube.f[:, ::-1]
    where = np.repeat(np.interp(part, at, along), sides)
    return tube, np.full(len(where), 0.5), where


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
