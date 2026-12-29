"""Локата: сомяча голова з широким ротом, вусами й плавцями. Плавці симічного гібрида — ті самі промені, дрібніші."""
from dragon import *
from beasts import Eye, paint_nearest
from kin_parts import fan, on_skin, spike

PELT = 21
FISH_EYE = Eye((.0760, .7880, .0900), .0170, (1.0, .22, .85), (-.10, 1, 0), .95, .80, .74)
def find_mouth(x, z): return .7130 - .0100 * ease(.10, .02, z) - .55 * np.maximum(np.abs(x) - .02, 0) ** 1.6

def fish_volume(b):
    low, high = np.array([-.128, .560, -.110]), np.array([.128, .880, .215]); axes = [np.arange(l, h, STEP) for l, h in zip(low, high)]; p = np.stack(np.meshgrid(*axes, indexing="ij"), -1).astype(np.float32); m = p.copy(); m[..., 0] = np.sqrt(m[..., 0] ** 2 + .011 ** 2) - .003; x, y, z = np.moveaxis(m, -1, 0)
    d = ball(m, (0, .776, .010), (.082, .070, .100)); d = blend(d, ball(m, (.034, .764, .072), (.054, .050, .072)), .030)
    d = blend(d, cone(m, (.022, .742, .070), (.030, .727, .136), .046, .032, (1.35, .80, 1)), .030); d = blend(d, cone(m, (.020, .694, .040), (.028, .698, .128), .040, .024, (1.4, .85, 1)), .014)
    d = blend(d, ball(m, (.060, .712, .020), (.034, .046, .052)), .024); d = blend(d, ball(m, FISH_EYE.c - np.array([.006, 0, .003]), (.0250, .0245, .0250)), .014)
    near = y < .735; q = p[near]; far, i = cKDTree(b.raw).query(q, workers=-1); dn = np.full(d.shape, 1., np.float32); dn[near] = np.where(((q - b.raw[i]) * b.hn[i]).sum(1) < 0, -far, far) - .0030; d = blend(d, dn + ease(.66, .72, y) * .06 + np.maximum(z - .075, 0) * 2 * ease(.62, .66, y), .022)
    line = find_mouth(x, z); front = ease(.030, .060, z)
    d = d - .0050 * np.exp(-((np.abs(y - line) - .0062) / .0050) ** 2) * front
    d = -blend(-d, np.maximum(np.abs(y - line) - .0013, .036 - z), .0040)
    d = -blend(-d, ball(m, (.026, .7520, .1660), (.0042, .0030, .0090)), .003)
    for at in range(3): d = d + .0042 * np.exp(-((z + .012 + .017 * at + .9 * np.maximum(np.abs(y - .690) - .012, 0) * .6) / .0026) ** 2) * ease(.050, .062, x) * ease(.640, .655, y) * ease(.738, .722, y)
    return FISH_EYE.cut(p, d), low

def fish_head(b):
    value, low = fish_volume(b); v, f = surface_nets(value, low, STEP); c = Cloth(v, v[:, :2], f, PELT); part = trimesh.graph.connected_component_labels(trimesh.Trimesh(v, f, process=False).edges, node_count=len(v)); c = compact(c, (part == np.bincount(part).argmax())[f].all(1)); c = outward(c, np.array([0, .74, .02])); relax(c, 3, .5); neck = c.v[:, 1] < .672; relax(c, 24, .5, ~neck); c = split(c); c = trim(c, np.minimum(c.v[:, 1] - .5665 - .035 * ease(.0, -.075, c.v[:, 2]), .104 - np.abs(c.v[:, 0]) + ease(.60, .66, c.v[:, 1]) * .1)); c.v[:, 2] += fill_nape(c.v)
    rng = np.random.default_rng(8); x, y, z = c.v.T; n = c.normals()
    wart = scatter(c, 900, rng); size = rng.uniform(.0025, .0085, len(wart)); far, at = cKDTree(wart).query(c.v, k=3); blot = np.max(ease(1.0, .5, far / size[at]), 1)
    pale = ease(.735, .690, y - .10 * np.maximum(z - .06, 0)) * ease(.60, .64, y) * np.clip(.35 + .9 * n[:, 2] - .5 * n[:, 1], 0, 1); lips = np.exp(-((y - find_mouth(x, z)) / .010) ** 2) * ease(.04, .07, z)
    mask = np.clip(.52 + .30 * blot * (1 - pale) + .14 * ease(.77, .83, y) - .46 * pale - .16 * lips, .02, .97); mask = lerp(.5, mask, ease(.585, .635, y))
    c.v = c.v + n * (blot * .0011 * (1 - pale))[:, None]; c.uv = np.stack([np.arctan2(x, z + .02) * .016, (y - .56) * .045], 1); c.least = .35
    line = lambda points, r: sweep(curve_through(points, 60), r * (1 - np.linspace(0, 1, 60)) ** .55 + .0008, sides=10, k=HIDE); out = []
    for points, r in (([(.062, .714, .128), (.092, .716, .150), (.122, .690, .150), (.138, .640, .128), (.134, .590, .118)], .0048), ([(.040, .748, .158), (.056, .768, .182), (.084, .772, .196), (.106, .750, .200)], .0032), ([(.026, .676, .140), (.034, .652, .158), (.040, .616, .160), (.036, .580, .172)], .0036)): out += left_right(line(points, r))
    ribs = [((0, 0, 0), (.010, np.sin(np.radians(a)) * long * .5, -np.cos(np.radians(a)) * long * .5), (.018, np.sin(np.radians(a)) * long, -np.cos(np.radians(a)) * long)) for a, long in ((66, .060), (42, .080), (18, .088), (-6, .080), (-30, .060))]; out += [q for piece in fan((.076, .730, -.028), ribs, [1, 0, .3]) for q in left_right(piece)]
    top = [((0, 0, 0), (0, h * .55, -.010 - .3 * h), (0, h, -.022 - .5 * h)) for h in (.030,)]; crest = []
    for at, h in ((.070, .018), (.040, .036), (.006, .050), (-.030, .052), (-.058, .042), (-.080, .026)): foot = Surface(c).drop(np.array([[0, 1.0, at]]), [0, -1, 0])[0]; crest.append(curve_through([foot - [0, .006, 0], foot + [0, h * .55, -.008], foot + [0, h, -.022]], 26))
    for bone in crest: out.append(sweep(bone, .0026 * (1 - np.linspace(0, 1, 26)) ** .6 + .0005, 10, k=HIDE))
    w, t = np.linspace(0, 1, 9), np.linspace(0, 1, 26)
    for a, e in zip(crest, crest[1:]):
        cut = 1 - .26 * np.sin(np.pi * w); web = np.stack([lerp(np.stack([np.interp(t * s, t, a[:, k]) for k in range(3)], 1), np.stack([np.interp(t * s, t, e[:, k]) for k in range(3)], 1), u) for u, s in zip(w, cut)], 1)
        for turn in (1, -1): sheet = grid(web + np.array([.0006 * turn, 0, 0]), np.stack(np.broadcast_arrays(w[None] * .02, t[:, None] * .08), -1), False, HORN); out.append(sheet if sheet.normals().mean(0)[0] * turn > 0 else Cloth(sheet.v, sheet.uv, sheet.f[:, ::-1], sheet.k))
    return c, mask, out

def locathah_head(b):
    c, mask, extra = fish_head(b); eyes = FISH_EYE.list_eyes()
    return Part("head", [(q, ["bone", "head"]) for q in [c, *extra]], BARE(b), [110000, 14000, 4200, 1100], space="head", more={"eyes": eyes}, paint=paint_nearest([(c, mask)]))

def simic_fins(b):
    ribs = []
    for angle, long in ((70, .046), (44, .066), (18, .070), (-8, .058), (-34, .040)): a = np.radians(angle); ribs.append(((0, np.sin(a) * .008, -np.cos(a) * .006), (.018, np.sin(a) * long * .5, -np.cos(a) * long * .5), (.030, np.sin(a) * long, -np.cos(a) * long * .92)))
    return [left_right(c) for c in fan((.078, .742, -.004), ribs, [1, 0, .3])]

PARTS = {"locathah-head": locathah_head, "simic-fins": on_skin(simic_fins, [9000, 2400, 800, 260])}
