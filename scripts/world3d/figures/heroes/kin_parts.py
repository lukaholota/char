"""Ознаки рас з людською головою: ікла шифтера, зуби гобліна, камінь генасі й голіафа, плавці тритона, вінець хексблада."""
from features import *

def spike(at, way, long, thick, bend=(0, 0, 0), sides=12):
    at, way = np.asarray(at, float), unit(np.asarray(way, float)); t = np.linspace(0, 1, 14)
    line = curve_through([at - way * thick, at + way * long * .5, at + way * long + np.asarray(bend, float)], 14)
    return sweep(line, thick * (1 - t) ** .62 + .0003, sides, k=HORN)

def shifter_fangs(b): return left_right(spike((.0170, .6990, .1458), (.05, -1, .12), .0145, .0030, (0, 0, -.0016)))

def goblin_teeth(b):
    lower = [(.0085, .0060, .0019), (.0160, .0110, .0026), (.0215, .0055, .0018)]
    return [spike((side * x, .6905, .1478 - x * x * 12), (side * .12, 1, .22), long, thick, (0, 0, -.0010)) for side in (1, -1) for x, long, thick in lower]

def goblin_ears(b, rows=30, across=13):
    """Листок убік і трохи назад, чашею вперед: власні вуха голови вгору не розвернути."""
    line = curve_through([(.064, .740, .004), (.116, .750, -.012), (.163, .760, -.032), (.212, .792, -.056)], rows); t = np.linspace(0, 1, rows); u = np.linspace(-1, 1, across)
    wide = np.interp(t, [0, .2, .45, .75, 1], [.024, .036, .028, .013, .0006]); face = line[:, None] + np.stack([0 * u, u, .42 * (u * u - .6)], 1)[None] * wide[:, None, None]
    uv = np.stack(np.broadcast_arrays((u * .025)[None], (t * .14)[:, None]), -1); pieces = []
    for turn in (1, -1):
        sheet = grid(face + [0, 0, turn * .0014], uv, False, HIDE); pieces.append(sheet if sheet.normals()[:, 2].mean() * turn > 0 else Cloth(sheet.v, sheet.uv, sheet.f[:, ::-1], sheet.k))
    for edge in (0, -1): pieces.append(sweep(face[:, edge], .0032 * (1 - t) ** .5 + .0006, 8, k=HIDE))
    return [left_right(c) for c in pieces]

def crystal(root, way, long, wide, turn, sides=6):
    """Грані не ділять вершин, інакше камінь виходить обмиленим."""
    way = unit(np.asarray(way, float)); side = unit(np.cross(way, [.31, .2, .93])); up = np.cross(side, way); a = turn + np.linspace(0, TAU, sides + 1)
    ring = lambda far, size: root + way * far + (side * np.cos(a)[:, None] + up * np.sin(a)[:, None]) * size
    low, mid, tip = ring(-wide * .8, wide * .82), ring(long * .62, wide), root + way * long + side * wide * .25
    v, f = [], []
    for j in range(sides):
        for face in ([low[j], low[j + 1], mid[j + 1], mid[j]], [mid[j], mid[j + 1], tip]):
            at = len(v); v += face; f += [[at, at + 1, at + 2]] + ([[at, at + 2, at + 3]] if len(face) == 4 else [])
    v = np.array(v); return outward(Cloth(v, v[:, :2], np.array(f), HORN), root + way * long * .4)

def genasi_stones(b):
    rng = np.random.default_rng(11); s = Surface(head_cloth(b, False)); out = []
    beds = [((.030, .806, .125), .020, 9, .020), ((.066, .800, .072), .024, 11, .025), ((.024, .868, .075), .032, 13, .030), ((.040, .884, .010), .036, 14, .034), ((.058, .846, -.050), .034, 12, .028), ((.066, .722, .092), .012, 6, .011), ((.054, .682, .080), .012, 6, .012)]
    for center, spread_, count, high in beds:
        for i in range(count):
            near = rng.normal(0, 1, 3) * spread_ * .5; q, n = s.land((np.array(center) + near)[None]); near_ = np.exp(-(near @ near) / spread_ ** 2 * 1.4)
            long = high * near_ * rng.uniform(.65, 1.15) + .003; way = unit(n[0] + [0, .35, -.25] + rng.normal(0, .16, 3)); out += left_right(crystal(q[0], way, long, long * rng.uniform(.22, .32) + .0012, rng.uniform(0, 6)))
    return out

def goliath_stones(b):
    s = Surface(head_cloth(b, False)); out = []
    spots = [(.018, .794, .0070), (.034, .797, .0076), (.050, .792, .0070), (.063, .780, .0058), (.026, .820, .0052), (.044, .822, .0056), (.014, .846, .0050), (.032, .850, .0058)]
    for x, y, size in spots:
        size *= 1.3
        q, n = s.drop(np.array([[x, y, .3]]), [0, 0, -1]), None; n = s.near(q)[0][0]; side = unit(np.cross(n, [0, 1, 0])); up = np.cross(side, n); a = np.linspace(0, TAU, 18, endpoint=False); t = np.linspace(.02, 1, 9)
        disc = q[0] + n * (.0078 * (1 - t ** 2.4) - .0014)[:, None, None] * size / .007 + (side * np.cos(a)[:, None] + up * np.sin(a)[:, None] * .78)[None] * (t * size)[:, None, None]
        out += left_right(outward(grid(disc, np.stack(np.broadcast_arrays(a[None] * size, (t * size)[:, None]), -1), True, k=HIDE), q[0] - n * .01))
    return out

def fan(root, ribs, out_way, sag=.16, rows=26, between=9):
    """Плавець: промені з одного кореня, між ними тонка перетинка з увігнутим краєм."""
    root = np.asarray(root, float); t = np.linspace(0, 1, rows); lines = [curve_through([root + np.asarray(start), root + np.asarray(mid), root + np.asarray(end)], rows) for start, mid, end in ribs]; pieces = []
    for i, line in enumerate(lines): pieces.append(sweep(line, .0030 * (1 - t) ** .6 + .0005, 10, k=HIDE))
    for a, c in zip(lines, lines[1:]):
        w = np.linspace(0, 1, between); cut = 1 - sag * np.sin(np.pi * w)
        rail = lambda line, share: np.stack([np.interp(share, t, line[:, k]) for k in range(3)], 1)
        web = np.stack([lerp(rail(a, t * share), rail(c, t * share), u) for u, share in zip(w, cut)], 1); n = np.cross(np.gradient(web, axis=0), np.gradient(web, axis=1)); n = unit(n); n *= np.sign((n.mean((0, 1)) @ out_way) or 1)
        uv = np.stack(np.broadcast_arrays(w[None] * .02, t[:, None] * .08), -1)
        for turn in (1, -1): sheet = grid(web + n * .0006 * turn, uv, False, HORN); pieces.append(sheet if (sheet.normals().mean(0) @ n.mean((0, 1))) * turn > 0 else Cloth(sheet.v, sheet.uv, sheet.f[:, ::-1], sheet.k))
    return pieces

def triton_fins(b):
    ribs = []
    for i, (angle, long) in enumerate(((78, .080), (54, .104), (30, .112), (6, .104), (-18, .086), (-42, .062))):
        a = np.radians(angle); lift, back = np.sin(a), -np.cos(a); ribs.append(((.000, lift * .010, back * .008), (.022, lift * long * .52, back * long * .50), (.040 + .006 * np.sin(i), lift * long, back * long * .94)))
    return [left_right(c) for c in fan((.079, .742, -.004), ribs, [1, 0, .3])]

def hexblood_crown(b):
    rng = np.random.default_rng(23); s = Surface(head_cloth(b, False)); n = 260; a = np.linspace(0, TAU, n, endpoint=False); way = np.stack([np.sin(a), 0 * a, np.cos(a)], 1); base = np.stack([0 * a, .812 - .010 * np.cos(a), .012 + 0 * a], 1)
    ring = s.drop(base + way * .4, -way); far = gaussian_filter(np.linalg.norm(ring - base, axis=1), 10, mode="wrap") + .017; out = []
    for strand, (turns, wide, thick) in enumerate(((7, .0062, .0042), (5, .0070, .0034), (9, .0058, .0028))):
        q = a * turns + strand * 2.1 + .5 * np.sin(a * 3 + strand); line = base + way * (far + wide * np.cos(q))[:, None] + np.array([0, 1., 0]) * (wide * 1.25 * np.sin(q))[:, None]; out.append(sweep(line, thick * (1 + .16 * np.sin(a * 23 + strand)), 9, True, HORN))
        for at in rng.choice(n, 11, replace=False): out.append(spike(line[at], way[at] * rng.uniform(.6, 1) + [0, rng.uniform(-.5, .9), 0] + np.roll(way[at], 1) * .3, rng.uniform(.009, .016), .0019, sides=7))
    for angle, high in ((.30, .058), (.72, .082), (1.12, .070), (1.62, .046), (-.22, .044), (-.62, .088), (-1.05, .064), (-1.55, .050)):
        w = np.array([np.sin(angle), 0, np.cos(angle)]); root = base[0] * [0, 1, 1] + w * np.interp(angle % TAU, a, far); tip = root + w * high * .30 + [0, high, -.010]; bend = rng.normal(0, .006, 3); line = curve_through([root - [0, .008, 0], lerp(root, tip, .36) + bend, lerp(root, tip, .7) - bend * .7, tip], 26); t = np.linspace(0, 1, 26); out.append(sweep(line, .0038 * (1 - t) ** .7 + .0006, 8, k=HORN))
        for share, side in ((.40, 1), (.64, -1)): out.append(spike(line[int(share * 25)], unit(tip - root) + np.cross(w, [0, 1, 0]) * side * .9 + w * .3, high * .34, .0020, sides=7))
    return out

def on_skin(pieces, budget):
    """Одним полотном: однакові за будовою камінці експорт вважає копіями першого й викидає."""
    return on_head(lambda b: merge(*merge_list(pieces(b))), budget)

PARTS = {"shifter-fangs": on_skin(shifter_fangs, [900, 300, 120, 40]), "goblin-teeth": on_skin(goblin_teeth, [2200, 600, 220, 72]), "goblin-ears": on_skin(goblin_ears, [1800, 800, 320, 120]), "genasi-stones": on_skin(genasi_stones, [4000, 2400, 1000, 320]), "goliath-stones": on_skin(goliath_stones, [5000, 1400, 480, 160]), "triton-fins": on_skin(triton_fins, [14000, 3000, 1000, 320]), "hexblood-crown": on_skin(hexblood_crown, [26000, 5200, 1700, 460])}
