"""Механічні раси: голова й кисті воєнокованого, шестерні автогнома. Кисті спільні."""
from dragon import *
from beasts import Eye, paint_nearest
from kin_parts import on_skin

PLATE, BRASS = 23, 9
OPTIC = Eye((.0330, .7700, .0790), .0150, (.28, .02, 1.0), (-.16, 1, 0), .92, .40, .36)

def round_box(p, c, half, r): q = np.abs(p - np.asarray(c)) - (np.asarray(half) - r); return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r

def mask_volume(b):
    low, high = np.array([-.110, .560, -.110]), np.array([.110, .915, .150]); axes = [np.arange(l, h, STEP) for l, h in zip(low, high)]; p = np.stack(np.meshgrid(*axes, indexing="ij"), -1).astype(np.float32); m = p.copy(); m[..., 0] = np.abs(m[..., 0]); x, y, z = np.moveaxis(m, -1, 0)
    skull = ball(m, (0, .804, -.002), (.0740, .0760, .0940)); crest = np.maximum(ball(m, (0, .804, -.002), (.0770, .0795, .0975)), np.maximum(x - .0130 - .05 * np.maximum(-z, 0), .800 - y)); d = blend(skull, crest, .0025)
    d = blend(d, ball(m, (0, .748, .034), (.0610, .0740, .0720)), .010); d = blend(d, cone(m, (.0560, .718, .018), (.0200, .6680, .0800), .0170, .0150), .008)
    d = blend(d, cone(m, (.052, .762, .052), (.036, .714, .080), .0190, .0140), .006)
    d = blend(d, round_box(m, (0, .692, .062), (.0365, .0300, .0440), .0120), .006)
    d = -blend(-d, ball(m, (.0350, .7690, .1030), (.0250, .0110, .0290)), .003)
    visor = np.minimum(cone(m, (.004, .7860, .1010), (.046, .7930, .0800), .0080, .0090, (1, .85, 1)), cone(m, (.046, .7930, .0800), (.074, .800, .020), .0090, .0060, (1, 1.1, 1))); d = blend(d, visor, .003)
    d = blend(d, cone(m, (0, .796, .0930), (0, .7240, .1020), .0075, .0105, (.75, 1, 1)), .005)
    for at in (0, .0095, .0190, .0275): d = -blend(-d, np.maximum(np.maximum(np.abs(x - at) - .0019, np.abs(y - .6900) - (.0140 - .16 * at)), .068 - z), .0012)
    hub = np.maximum(np.hypot(y - .742, z - .002) - .0215, np.abs(x - .070) - .0120); d = blend(d, hub, .002); d = np.maximum(d, -np.maximum(np.abs(np.hypot(y - .742, z - .002) - .0135) - .0016, .0790 - x))
    near = y < .735; q = p[near]; far, i = cKDTree(b.raw).query(q, workers=-1); dn = np.full(d.shape, 1., np.float32); dn[near] = np.where(((q - b.raw[i]) * b.hn[i]).sum(1) < 0, -far, far) - .0030 + .013 * ease(.055, .075, np.abs(q[:, 0])) * ease(.640, .615, q[:, 1]) + .008 * ease(.592, .572, q[:, 1]); dn = dn + ease(.66, .72, y) * .06 + np.maximum(z - .075, 0) * 2 * ease(.62, .66, y)
    d = blend(d, dn + .0016 * np.cos((y + .30 * z) / .0125 * TAU) * ease(.690, .670, y) * ease(.585, .600, y), .004)
    return OPTIC.cut(p, d), low

def warforged_head(b):
    value, low = mask_volume(b); v, f = surface_nets(value, low, STEP); c = Cloth(v, v[:, :2], f, PLATE); part = trimesh.graph.connected_component_labels(trimesh.Trimesh(v, f, process=False).edges, node_count=len(v)); c = compact(c, (part == np.bincount(part).argmax())[f].all(1)); c = outward(c, np.array([0, .74, .0])); relax(c, 4, .5); c = split(c)
    c.v[:, 2] += fill_nape(c.v); c = trim(c, np.minimum(c.v[:, 1] - .5665, .104 - np.abs(c.v[:, 0]) + ease(.60, .66, c.v[:, 1]) * .1))
    x, y, z = np.abs(c.v[:, 0]), c.v[:, 1], c.v[:, 2]; line = lambda away, wide=.0010: ease(wide + .0011, wide, np.abs(away)); back = ease(.06, .03, z)
    seams = [line(y - .8050 - .10 * np.minimum(z, 0)) * ease(.070, .060, z) * ease(.016, .020, x), line(z - .010 - .5 * (y - .80)) * ease(.806, .812, y) * ease(.016, .020, x), line(x - .0145 - .05 * np.maximum(-z, 0)) * ease(.795, .800, y), line(y - .7200 - .35 * (x - .036)) * ease(.050, .060, z) * ease(.034, .037, x), line(y - .7560) * back * ease(.045, .055, x), line(z + .040 + .3 * (y - .76)) * ease(.700, .706, y) * ease(.806, .800, y), line(x) * ease(.800, .790, y) * ease(.02, .0, z)]
    seam = np.max(seams, 0) * ease(.690, .700, y); at = np.stack([x, y, z], 1); studs = at[cKDTree(at).query(np.array([(.060, .816, .060), (.074, .816, .030), (.076, .816, -.010), (.066, .738, .040), (.048, .716, .070), (.026, .8600, .062), (.026, .885, .010)]))[1]]; rivet = cKDTree(studs).query(at)[0]
    n = c.normals(); c.v = c.v + n * (.0011 * ease(.0034, .0018, rivet) - .0014 * seam * (rivet > .004))[:, None]
    dark = np.max([seam, .8 * ease(.0016, .0004, np.abs(rivet - .0040)), ease(.0105, .0085, np.hypot((x - .034) * .55, y - .7690)) * ease(.080, .086, z) * .9, ease(.672, .684, y) * ease(.708, .700, y) * ease(.0310, .0290, x) * ease(.103, .099, z) * ease(.060, .066, z)], 0); mask = np.clip(.5 + .48 * dark, .5, .98)
    c.uv = np.stack([np.arctan2(c.v[:, 0], z + .02) * .06, y], 1); c.least = .30
    return Part("head", [(q, ["bone", "head"]) for q in [c]], BARE(b), [110000, 14000, 4200, 1100], space="head", more={"eyes": OPTIC.list_eyes()}, paint=paint_nearest([(c, mask)]))

def jointed_hands(b):
    """Пальці з ланок: між суглобами метал опуклий, у суглобі — темна канавка."""
    c = split(glove(b, PLATE, .0016, .30)); far = np.full(len(c.v), 9.); push = np.zeros(len(c.v)); dark = np.zeros(len(c.v))
    for finger in ("index", "middle", "ring", "pinky", "thumb"):
        joints = [b.joint(f"{finger}_0{at}_l") for at in (1, 2, 3)] + [b.joint(f"{finger}_03_l", "tail")]
        for at, (a, e) in enumerate(zip(joints, joints[1:])):
            way = e - a; t = (c.v - a) @ way / (way @ way); off = np.linalg.norm(c.v - a - np.clip(t, 0, 1)[:, None] * way, axis=1); own = off < far; far = np.where(own, off, far); long = np.linalg.norm(way); gap = np.minimum(np.abs(t), np.abs(1 - t) if at < 2 else 9.) * long; cut = ease(.0024, .0012, gap); push = np.where(own, .0016 * np.sin(np.pi * np.clip(t, 0, 1)) ** .5 - .0022 * cut, push); dark = np.where(own, cut, dark)
    wrist = b.joint("hand_l"); palm = unit(b.joint("middle_01_l") - wrist); along = (c.v - wrist) @ palm; fingers = ease(.0165, .0140, far)
    rings = np.max([ease(.0024, .0012, np.abs(along - at)) for at in (-.030, -.018, -.006, .008)], 0); push = push * fingers - .0018 * rings; dark = np.maximum(dark * fingers, rings); c.v = c.v + c.normals() * push[:, None]; mask = .5 + .46 * dark
    y, arm, leg, hand = skin_parts(b); pair = both([(c, "body")]); return Part("hands", pair, hand > .62, [26000, 2600, 800, 220], paint=paint_nearest([(q, mask) for q, _ in pair]))

def gear(at, out, r, teeth=14, thick=.0045):
    """Диск із зубцями, отворами між спицями не морочимось: їх роль грає кільцева канавка."""
    out = unit(np.asarray(out, float)); up = unit(np.array([0, 1., 0]) - out * out[1]); side = np.cross(up, out); a = np.linspace(0, TAU, teeth * 8, endpoint=False); tooth = ease(-.25, .25, np.cos(a * teeth))
    rows = [(0., 1.35), (.10, 1.40), (.20, 1.35), (.24, .95), (.42, .90), (.46, .35), (.66, .35), (.70, 1.0), (.84, 1.0), (.88, .85), (.93, .0), (.93, -.6)]
    points = np.stack([np.asarray(at) + out * thick * h + (up * np.cos(a)[:, None] + side * np.sin(a)[:, None]) * (r * s * np.where(s > .85, 1 + .13 * tooth, 1))[:, None] for s, h in rows]); far = np.array([s for s, _ in rows]) * r
    return grid(points, np.stack(np.broadcast_arrays(a[None] * r * .5, far[:, None]), -1), True, BRASS)

def face_way(c, out): return c if (c.normals() * out).sum() > 0 else Cloth(c.v, c.uv, c.f[:, ::-1], c.k)

def autognome_gears(b):
    head = Surface(head_cloth(b, False)); land = lambda p, way: head.drop(np.array([p]), way)[0]; pieces = []
    for y, z, r, teeth in ((.7560, -.0040, .0250, 16), (.7960, .0180, .0135, 11), (.7170, .0060, .0120, 10)):
        spot = land([.140, y, z], [-1, 0, 0]); pieces += left_right(face_way(gear(spot + [.0035, 0, 0], (1, .05, .08), r, teeth), np.array([1., 0, 0])))
    return pieces

PARTS = {"warforged-head": warforged_head, "warforged-hands": jointed_hands, "autognome-gears": on_skin(autognome_gears, [7000, 2200, 760, 260])}
