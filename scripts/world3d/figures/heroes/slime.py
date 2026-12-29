"""Голова плазмоїда: обличчя зі слизу, а замість волосся — струмені, що стікають від чола назад і закручуються вгору."""
from dragon import *
from beasts import Eye, paint_nearest

SLIME = 24
GLOW = Eye((.0330, .7720, .0745), .0150, (.30, .02, 1.0), (-.20, 1, 0), .92, .46, .40)
# Струмінь — точки з товщиною від чола до кінчика; бічні віддзеркалюються.
STREAMS = [
    [((0, .800, -.010), .078), ((0, .822, -.062), .062), ((0, .836, -.112), .044), ((0, .840, -.150), .028), ((0, .846, -.182), .014), ((0, .862, -.198), .005)],
    [((.040, .776, -.050), .034), ((.052, .738, -.092), .024), ((.062, .722, -.130), .014), ((.068, .740, -.158), .005)],
]

def wrap_neck(b, p):
    near = p[..., 1] < .735; q = p[near]; far, i = cKDTree(b.raw).query(q, workers=-1); d = np.full(p.shape[:-1], 1., np.float32); y, z = p[..., 1], p[..., 2]
    d[near] = np.where(((q - b.raw[i]) * b.hn[i]).sum(1) < 0, -far, far) - .0030 + .013 * ease(.055, .075, np.abs(q[:, 0])) * ease(.640, .615, q[:, 1]) + .008 * ease(.592, .572, q[:, 1])
    return d + ease(.608, .665, y) * .09 + np.maximum(z - .075, 0) * 2 * ease(.62, .66, y)

def shape_drop(b):
    low, high = np.array([-.125, .560, -.215]), np.array([.125, .955, .130]); axes = [np.arange(l, h, STEP) for l, h in zip(low, high)]; p = np.stack(np.meshgrid(*axes, indexing="ij"), -1).astype(np.float32); m = p.copy(); m[..., 0] = np.abs(m[..., 0]); x, y, z = np.moveaxis(m, -1, 0)
    d = blend(ball(m, (0, .808, -.012), (.0800, .0800, .0920)), ball(m, (0, .752, .030), (.0560, .0560, .0580)), .034); d = blend(d, ball(m, (0, .704, .056), (.0260, .0190, .0260)), .034); d = blend(d, ball(m, (.0440, .7520, .0480), (.0170, .0130, .0200)), .024)
    d = blend(d, cone(m, (0, .740, -.020), (0, .600, -.012), .0440, .0480), .030)
    for stream in STREAMS:
        for (a, r), (e, s) in zip(stream, stream[1:]): d = blend(d, cone(m, a, e, r, s), .030)
    d = blend(d, cone(m, (.010, .7980, .0760), (.050, .8020, .0540), .0100, .0080), .026); d = blend(d, cone(m, (0, .786, .0790), (0, .746, .0960), .0060, .0095), .014)
    d = -blend(-d, ball(m, (.0340, .7700, .0960), (.0200, .0120, .0200)), .008)
    d = -blend(-d, np.maximum(np.abs(y - .7230 + 3 * x ** 2) - .0008, np.maximum(x - .021, .055 - z)), .0060)
    d = blend(d, wrap_neck(b, p), .034)
    return GLOW.cut(p, d), low

def plasmoid_head(b):
    value, low = shape_drop(b); v, f = surface_nets(value, low, STEP); c = Cloth(v, v[:, :2], f, SLIME); part = trimesh.graph.connected_component_labels(trimesh.Trimesh(v, f, process=False).edges, node_count=len(v)); c = compact(c, (part == np.bincount(part).argmax())[f].all(1)); c = outward(c, np.array([0, .74, .0])); relax(c, 10, .5); c = split(c)
    c = trim(c, np.minimum(c.v[:, 1] - .5665, .104 - np.abs(c.v[:, 0]) + ease(.60, .66, c.v[:, 1]) * .1)); c.uv = np.stack([np.arctan2(c.v[:, 0], c.v[:, 2] + .02) * .06, c.v[:, 1]], 1); c.least = .45
    return Part("head", [(c, ["bone", "head"])], BARE(b), [70000, 9000, 2800, 800], space="head", more={"eyes": GLOW.list_eyes()}, paint=paint_nearest([(c, np.full(len(c.v), .5))]))

PARTS = {"plasmoid-head": plasmoid_head}
