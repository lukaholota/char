"""Атлас шрамів і узорів: python paint_marks.py <public/world3d/figures> [тека перегляду].

Чотири шари 1024×1024 один під одним, сірі. Шар 0: угорі рельєф чотирьох шрамів, під ним їхня рубцева шкіра, нижче потилиця узорів.
Шари 1–3: передня половина обличчя кожного узору. Поруч mark-samples.webp — зразки для майстерні. Узор — відстань до краю (0,5 на краю, ±4 мм), тож він гострий і на малій карті.
"""
import sys
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.ndimage import binary_fill_holes, distance_transform_edt, gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree
from PIL import Image
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import read_pack

LAYER, TILE, PAD, REACH, MIDDLE, BACK = 1024, 512, 6, .004, .335, .8342
SCAR, SCAR_SIZES = 256, {"cut": (15, 66), "ragged": (28, 66), "burn": (84, 92), "bite": (36, 36)}
# Де в розгортці починається півтайла узору: спереду й на потилиці.
PATTERNS = {"thorns": (.17, None), "signs": (.12, None), "claws": (.2, None), "mask": (.08, None), "chin": (.49, None), "rays": (.0, .0), "spirals": (.0, .0), "braid": (.5, .45)}
FRONT_WIDE, BACK_WIDE = .335, .17


def open_head(root):
    facts, read = read_pack(root / "head/human-0.bin")
    spots = read("rests").reshape(-1, 3) * facts["restStep"]
    return spots[read("corners").astype(int)], read("uvs").reshape(-1, 2) / 65535, read("index").reshape(-1, 3).astype(int)


def raster_spots(corners, uvs, faces, side=LAYER):
    """Точка голови під кожним текселем розгортки; порожнє — nan."""
    found = np.full((side, side, 3), np.nan)
    at = np.c_[uvs[:, 0], 1 - uvs[:, 1]] * side
    for face in faces:
        a, b, c = at[face]
        low, high = np.floor(np.min([a, b, c], 0)).astype(int), np.ceil(np.max([a, b, c], 0)).astype(int) + 1
        x, y = np.meshgrid(np.arange(low[0], min(high[0], side)) + .5, np.arange(low[1], min(high[1], side)) + .5)
        area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(area) < 1e-9:
            continue
        u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / area
        v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / area
        inside = (u >= -.02) & (v >= -.02) & (u + v <= 1.02)
        found[(y[inside] - .5).astype(int), (x[inside] - .5).astype(int)] = (corners[face][:, None] * np.stack([u[inside], v[inside], 1 - u[inside] - v[inside]])[:, :, None]).sum(0)
    return found


def fill_gaps(spots):
    near = distance_transform_edt(np.isnan(spots[..., 0]), return_distances=False, return_indices=True)
    return spots[tuple(near)]


class Skin:
    def __init__(self, root):
        corners, uvs, faces = open_head(root)
        raw = raster_spots(corners, uvs, faces)
        self.spots = fill_gaps(raw)
        shown = ~np.isnan(raw[..., 0])
        columns = (np.arange(LAYER) + .5) / LAYER
        rows = columns[:, None]
        isFront = shown & (columns < .66) & (rows < .93)
        isBack = shown & (np.abs(columns - BACK) < BACK_WIDE) & (rows < .925) & ~((columns < .75) & (rows < .28)) & ~((columns > .9) & (rows < .16))
        isEar = (np.abs(columns - MIDDLE) > .28) & (rows > .27) & (rows < .56)
        self.shell = raw[(isFront & ~isEar) | isBack]
        dome = self.shell[self.shell[:, 1] > .735]
        self.dome, self.ways = dome, cKDTree((dome - self.heart) / np.linalg.norm(dome - self.heart, axis=1)[:, None])
        neck = self.shell[(self.shell[:, 1] < .672) & (self.shell[:, 1] > .545) & (np.hypot(self.shell[:, 0], self.shell[:, 2] - .022) < .085)]
        self.neck, self.turns = neck, cKDTree(np.c_[np.arctan2(neck[:, 0], neck[:, 2] - .022) * .055, neck[:, 1]])

    heart = np.array([0, .785, .045])

    def lift(self, across, down):
        """Обличчя: відстань від середини й висота в розгортці."""
        x, y = (MIDDLE + np.asarray(across)) * LAYER - .5, np.asarray(down) * LAYER - .5
        a, b = np.floor(x).astype(int).clip(0, LAYER - 2), np.floor(y).astype(int).clip(0, LAYER - 2)
        u, v = (x - a)[:, None], (y - b)[:, None]
        s = self.spots
        return (s[b, a] * (1 - u) + s[b, a + 1] * u) * (1 - v) + (s[b + 1, a] * (1 - u) + s[b + 1, a + 1] * u) * v

    def lift_dome(self, turn, rise):
        """Череп: turn — кут від чола до потилиці через скроню, rise — від обрію до маківки, радіани."""
        way = np.stack([np.sin(turn) * np.cos(rise), np.sin(rise), np.cos(turn) * np.cos(rise)], -1)
        gap, near = self.ways.query(way, 6)
        share = 1 / (gap + 1e-4)
        return (self.dome[near] * share[..., None]).sum(1) / share.sum(1)[:, None]

    def lift_neck(self, turn, height):
        gap, near = self.turns.query(np.c_[turn * .055, height], 6)
        share = 1 / (gap + 1e-4)
        return (self.neck[near] * share[..., None]).sum(1) / share.sum(1)[:, None]


def stroke(lift, marks, wide, steps=260):
    """Мазок через точки (a, b); wide — товщина в міліметрах на початку, посередині й у кінці."""
    marks = np.array(marks, float)
    long = np.r_[0, np.linalg.norm(np.diff(marks, axis=0), axis=1).cumsum()]
    at = np.linspace(0, 1, steps)
    line = CubicSpline(long / long[-1], marks)(at) if len(marks) > 2 else marks[0] + (marks[1] - marks[0]) * at[:, None]
    radius = np.interp(at, np.linspace(0, 1, len(wide)), wide) / 2000
    # Біля шва розгортки точки збігаються до країв: згладжування заповнює розрив.
    return np.c_[gaussian_filter1d(lift(line[:, 0], line[:, 1]), steps / 45, axis=0, mode="nearest"), radius]


dot = lambda lift, a, b, wide: np.c_[lift(np.array([a]), np.array([b])), [[wide / 2000]]]


def draw_thorns(skin):
    f = skin.lift
    return [
        stroke(f, [(.262, .20), (.215, .262), (.170, .318), (.118, .345), (.070, .335)], [.3, 5.2, 4.6, 2.2, .2]),
        stroke(f, [(.268, .275), (.232, .345), (.185, .402), (.130, .436), (.082, .430)], [.3, 5.6, 5.4, 2.6, .2]),
        stroke(f, [(.262, .37), (.236, .440), (.195, .505), (.150, .552), (.118, .600)], [.3, 5.4, 5.0, 2.4, .2]),
        stroke(f, [(.215, .262), (.196, .240), (.170, .228), (.140, .226)], [3.6, 2.8, 1.6, .2]),
        stroke(f, [(.186, .402), (.172, .380), (.152, .372)], [3.2, 2.0, .2]),
        stroke(f, [(.206, .492), (.186, .474), (.160, .470)], [3.2, 2.0, .2]),
        stroke(f, [(.236, .440), (.250, .476), (.246, .520)], [3.2, 2.2, .2]),
    ]


def draw_signs(skin):
    """Вигадані знаки лише з дуг, гачків, кілець і крапок: жодних рун, літер і прямих рисок із кутами."""
    f, marks = skin.lift, []
    round_ = lambda far, count: [(1 + far * np.cos(t), 1.5 + far * np.sin(t)) for t in np.linspace(0, 2 * np.pi, count)]
    curves = {
        "ring": ([[(x, y - .55) for x, y in round_(.85, 13)], [(-.1, 2.2), (1, 2.95), (2.1, 2.2)]], [(1, .95)]),
        "waves": ([[(-.1, .75), (.5, .2), (1.2, .35), (2.1, .1)], [(-.1, 1.75), (.5, 1.2), (1.2, 1.35), (2.1, 1.1)]], [(.45, 2.6), (1.55, 2.35)]),
        "bloom": ([], [(1, 1.5), *round_(1.15, 7)[:-1]]),
        "hooks": ([[(x, .2), (x + .5, 1.35), (x - .1, 2.6)] for x in (-.1, .9, 1.9)], []),
    }
    def put(name, a, b, size, wide, tilt=0.):
        turn = lambda x, y: (a + size * ((x - 1) * np.cos(tilt) - (y - 1.5) * np.sin(tilt)) * .76, b + size * ((x - 1) * np.sin(tilt) + (y - 1.5) * np.cos(tilt)))
        lines, dots = curves[name]
        marks.extend(stroke(f, [turn(x, y) for x, y in line], [wide * .55, wide, wide * .55], 120) for line in lines)
        marks.extend(dot(f, *turn(x, y), wide * 1.1) for x, y in dots)
    for name, a, b, tilt in (("hooks", .200, .290, .12), ("ring", .190, .368, .10), ("waves", .177, .446, .12), ("bloom", .160, .527, .18)):
        put(name, a, b, .0195, 2.5, tilt)
    marks.append(stroke(f, [(.240, .245), (.235, .330), (.226, .410), (.208, .500), (.176, .590)], [.3, 2.4, 2.4, 2.4, .3]))
    # Нічого не перетинає середину, тож узор на один бік не обрізає знак навпіл.
    for name, a in (("hooks", .038), ("bloom", .096)):
        put(name, a, .152 + a * .04, .0175, 2.4)
    marks.append(stroke(f, [(.014, .190), (.05, .192), (.095, .199), (.135, .211)], [.3, 2.4, 2.2, .2]))
    return marks


def draw_claws(skin):
    f = skin.lift
    return [stroke(f, [(a, b), (a - .028, b + .050), (a - .065, b + .092), (a - .108 - bend, b + .118)], [1.2, 6.2, 6.8, 5.0, .8]) for a, b, bend in ((.182, .315, .0), (.205, .372, -.004), (.218, .432, -.012))]


def draw_mask(skin):
    f = skin.lift
    band = [stroke(f, [(0, d), (.06, d - .002), (.12, d + .004), (.18, d + .006), (.24, d + .004), (.27, d)], [8, 8, 8, 8, 6, 2]) for d in np.arange(.222, .318, .012)]
    return band + [stroke(f, [(a, .31), (a + .002, .345), (a + .004, end)], [9, 6.5, .6]) for a, end in ((.075, .425), (.112, .470), (.150, .440), (.186, .395))] + [stroke(f, [(a, .225), (a, .195), (a + .003, top)], [7, 4.5, .6]) for a, top in ((.0, .125), (.055, .165), (.105, .170), (.160, .180))]


def draw_chin(skin):
    f = skin.lift
    return [
        stroke(f, [(0, .592), (0, .640), (0, .700)], [4.2, 4.0, .4]), stroke(f, [(.024, .592), (.023, .640), (.018, .700)], [2.4, 2.4, .3]), stroke(f, [(.046, .592), (.045, .636), (.038, .690)], [2.4, 2.4, .3]),
        stroke(f, [(.080, .568), (.112, .600), (.128, .650), (.118, .705)], [.3, 3.6, 3.4, .3]), stroke(f, [(.112, .600), (.142, .590), (.172, .560)], [3.0, 2.0, .2]),
        *[dot(f, a, b, 3.0) for a, b in ((.068, .610), (.082, .640), (.084, .674))], stroke(f, [(0, .735), (.012, .752), (0, .772)], [2.2, 2.2, 2.2]), dot(f, 0, .800, 3.0),
    ]


def draw_rays(skin):
    dome, face = skin.lift_dome, skin.lift
    ways = [(0., .30, 3.05), (.32, .34, 2.95), (.62, .44, 2.80), (.90, .52, 2.62)]
    marks = [stroke(face, [(0, .222), (0, .190), (0, .150)], [.3, 5, 3.4])]
    for at, (turn, low, high) in enumerate(ways):
        # Промінь перетинає маківку й сходить на потилицю дзеркальним кутом.
        rise = np.linspace(low, high, 9)
        points = [(turn if r <= np.pi / 2 else np.pi - turn, r if r <= np.pi / 2 else np.pi - r) for r in rise]
        lift = lambda a, b, points=points: dome(*np.array([(turn if r <= np.pi / 2 else np.pi - turn, r if r <= np.pi / 2 else np.pi - r) for r in np.asarray(b)]).T)
        marks.append(stroke(lift, np.c_[rise * 0, rise], [.3, 4.4, 3.6, 3.6, 3.6, 4.4, .3] if at % 2 == 0 else [.3, 2.4, 2.2, 2.2, 2.2, 2.4, .3], 700))
    marks += [dot(dome, .47, r, 4.0) for r in (.62, .82, 1.02)] + [dot(dome, np.pi - .47, r, 4.0) for r in (.70, .90, 1.08)]
    marks.append(stroke(dome, [(0, .98), (.5, 1.0), (1.1, 1.0), (1.7, 1.0), (2.4, 1.0), (np.pi, .98)], [2.0, 2.0, 2.0], 500))
    return marks


def draw_spirals(skin):
    dome = skin.lift_dome
    def curl(turn, rise, size, start, loops, way, wide):
        t = np.linspace(0, 1, 40)
        far, angle = size * (1 - .88 * t), start + way * loops * 2 * np.pi * t
        return stroke(dome, np.c_[turn + far * np.cos(angle) / np.cos(rise), rise + far * np.sin(angle)], wide, 420)
    return [
        curl(1.30, .72, .34, -2.0, 1.6, 1, [.4, 5.4, 4.2, 2.6]), curl(2.25, .66, .30, 2.6, 1.5, -1, [.4, 5.0, 4.0, 2.4]), curl(.52, .92, .22, -2.6, 1.3, 1, [.4, 4.2, 3.4, 2.2]),
        stroke(dome, [(.22, .52), (.55, .62), (.92, .50), (1.02, .30)], [.3, 4.0, 3.6, .3]),
        stroke(dome, [(1.72, .40), (1.80, .62), (1.80, .95), (1.55, 1.2)], [.3, 4.4, 4.0, .3]),
        stroke(dome, [(2.72, .30), (2.80, .60), (2.85, .95), (3.02, 1.25)], [.3, 4.4, 4.0, .3]),
    ]


def draw_braid(skin):
    neck, turn = skin.lift_neck, np.linspace(0, np.pi, 120)
    ground = lambda a: .604 + .010 * np.cos(a) * -1
    waves = [stroke(neck, np.c_[turn, ground(turn) + .0085 * np.cos(turn * 9 + phase)], [2.8, 2.8], 1100) for phase in (0, np.pi)]
    borders = [stroke(neck, np.c_[turn, ground(turn) + side], [2.0, 2.0], 700) for side in (.0165, -.0165)]
    teeth = [stroke(neck, [(a, ground(a) + .0165), (a, ground(a) + .0165 + tall)], [3.6, .3], 60) for a, tall in zip(np.arange(0, 3.2, .3491), [.014, .010] * 5)]
    return waves + borders + teeth + [dot(neck, a, ground(a), 2.2) for a in np.arange(.1745, 3.1, .3491)]


def measure_edges(skin, marks, across, down, isBack):
    """Знакова відстань до краю узору в метрах для кожного текселя тайла."""
    ink = np.concatenate(marks)
    ink = np.concatenate([ink, ink * [-1, 1, 1, 1]])
    middle = BACK if isBack else MIDDLE
    a, b = np.meshgrid(across, down)
    spots = skin.lift(a.ravel() + middle - MIDDLE, b.ravel().clip(.012, .925))
    far, near = cKDTree(ink[:, :3]).query(spots, 60, distance_upper_bound=.012)
    return (far - np.r_[ink[:, 3], 0][near]).min(1).reshape(a.shape)


encode = lambda far: np.clip(.5 - np.nan_to_num(far, posinf=1) / (2 * REACH), 0, 1)


def paint_pattern(skin, draw, front, back):
    marks = draw(skin)
    row = lambda start, size: start + (np.arange(size) + .5) / size * .5
    column = lambda size, wide: (np.arange(size) + .5 - PAD) / (size - 2 * PAD) * wide
    face = encode(measure_edges(skin, marks, column(TILE, FRONT_WIDE), row(front, TILE), False))
    return face, None if back is None else encode(measure_edges(skin, marks, column(TILE // 2, BACK_WIDE), row(back, TILE), True))


def cloud(shape, grain, seed):
    raw = gaussian_filter(np.random.default_rng(seed).normal(size=shape), grain, mode="wrap")
    return raw / raw.std()


def ease(low, high, value):
    share = np.clip((value - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def cut_scar(name):
    """Рельєф у міліметрах (±1) і частка рубцевої шкіри; x — упоперек, y — уздовж шраму."""
    wide, tall = SCAR_SIZES[name]
    x, y = np.meshgrid(((np.arange(SCAR) + .5) / SCAR - .5) * wide, ((np.arange(SCAR) + .5) / SCAR - .5) * tall)
    noise = lambda size, seed: cloud((SCAR, SCAR), (size * SCAR / tall, size * SCAR / wide), seed)
    ends = ease(.5, .36, np.abs(y) / tall)
    if name == "cut":
        off = np.abs(x - .9 * np.sin(y * .075 + .6) - .22 * noise(4, 1))
        half = (.55 + .75 * ends) * (1 + .16 * noise(3, 2))
        groove, rim = np.exp(-(off / half) ** 2), np.exp(-((off - 1.9 * half) / (.75 * half)) ** 2)
        stitches = np.exp(-((np.mod(y + 3, 6.4) - 3.2) / .55) ** 2) * np.exp(-((off - 2.5) / .7) ** 2)
        return (-.42 * groove + .17 * rim - .12 * stitches) * ends, np.clip(ease(2.4, .5, off / half) + .5 * stitches, 0, 1) * ends
    if name == "ragged":
        path = lambda y, shift: 3.2 * np.sin(y * .11 + shift) + 1.5 * np.sin(y * .31 + 1 + shift)
        off = np.minimum(np.abs(x - path(y, 0) - .5 * noise(2.2, 3)), np.abs(x - path(y, 0) - .42 * np.maximum(y + 4, 0)) * 1.2 + np.maximum(y - 5, 0) * .16)
        half = (.8 + 1.5 * ends) * np.clip(1 + .34 * noise(3.4, 4), .45, 1.9)
        body = ease(1.35, .45, off / half)
        lumps = np.clip(.5 + .42 * noise(1.5, 5), 0, 1.3)
        return (body * (.62 * lumps - .16) - .22 * np.exp(-((off - 1.5 * half) / (.5 * half)) ** 2)) * ends, np.clip(body * (.72 + .3 * lumps) + .22 * ease(3.2, 1.2, off / half), 0, 1) * ends
    if name == "burn":
        far = np.hypot(x / (wide * .36), y / (tall * .36)) + .13 * noise(7, 6) + .07 * noise(2.6, 7) + .03 * noise(1, 13)
        body = ease(1.05, .93, far) * ease(.49, .44, np.maximum(np.abs(x) / wide, np.abs(y) / tall))
        # Стягнута шкіра: гладкі тяжі сходяться навскоси, між ними западини; край піднятий і рваний.
        lean = np.stack([(y * .82 - x * .57) / 2.6 + 1.3 * noise(11, 8), (x * .82 + y * .57) / 11 + 1.2 * noise(8, 9)]) * 4 + SCAR / 2
        bands = map_coordinates(cloud((SCAR, SCAR), 4, 10), lean, order=1, mode="wrap")
        ropes, pits = ease(.1, 1.9, bands), ease(-.1, -1.9, bands)
        rim = np.exp(-((far - .97) / .07) ** 2)
        return np.clip(body * (.52 * ropes - .46 * pits - .08 + .07 * noise(3, 14)) + .16 * rim * body, -1, 1), np.clip(body * (.90 + .10 * ropes), 0, 1)
    height, tissue = np.zeros_like(x), np.zeros_like(x)
    # Дві дуги зубів назустріч одна одній; ікла більші й глибші.
    arcs = [(side * 11.2 * np.sin(turn), row * (3.2 + 8.6 * np.cos(turn)), 2.0 if at == 2 else 1.25, .95 if at == 2 else .62) for row in (-1, 1) for side in (-1, 1) for at, turn in enumerate((.18, .52, .92, 1.32))]
    for at, (a, b, size, deep) in enumerate(arcs):
        off = np.hypot(x - a - .5 * np.sin(at * 2.4), (y - b - .5 * np.cos(at * 1.7)) * .82) * (1 + .12 * noise(1.6, 12))
        height += deep * (-np.exp(-(off / (.66 * size)) ** 2) + .50 * np.exp(-((off - 1.45 * size) / (.50 * size)) ** 2))
        tissue = np.maximum(tissue, ease(2.0, 1.0, off / size) * (.62 + .38 * deep))
    return np.clip(height, -1, 1), np.clip(tissue, 0, 1)


def draw_atlas(root):
    skin = Skin(root)
    layers = np.zeros((4, LAYER, LAYER))
    for at, name in enumerate(SCAR_SIZES):
        height, tissue = cut_scar(name)
        layers[0, :SCAR, at * SCAR:(at + 1) * SCAR] = np.clip(.5 + height / 2, 0, 1)
        layers[0, SCAR:2 * SCAR, at * SCAR:(at + 1) * SCAR] = tissue
    backs = 0
    for at, (name, (front, back)) in enumerate(PATTERNS.items()):
        face, nape = paint_pattern(skin, globals()[f"draw_{name}"], front, back)
        row, column = at % 4 // 2 * TILE, at % 2 * TILE
        layers[1 + at // 4, row:row + TILE, column:column + TILE] = face
        if nape is not None:
            layers[0, TILE:, backs * SCAR:(backs + 1) * SCAR] = nape
            backs += 1
    return np.round(layers * 255).astype(np.uint8)


SAMPLE, LIGHT = 144, np.array([.45, .55, .70])
SAMPLE_VIEWS = {"mask": 0., "chin": 0., "braid": .35, "rays": .75, "spirals": 1.05}


def shoot_samples(root, layers):
    """Зразки для майстерні: голова з кожним узором і клапоть шкіри з кожним шрамом, один ряд."""
    corners, uvs, faces = open_head(root)
    spots = raster_spots(corners, uvs, faces)
    solid = fill_gaps(spots)
    normals = np.cross(np.gradient(gaussian_filter(solid, (1.2, 1.2, 0)), axis=1), np.gradient(gaussian_filter(solid, (1.2, 1.2, 0)), axis=0))
    normals /= np.linalg.norm(normals, axis=2, keepdims=True) + 1e-12
    middle = np.nanmean(spots.reshape(-1, 3), 0) * [0, 1, 0] + [0, 0, .02]
    normals *= np.sign(((solid - middle) * normals).sum(2, keepdims=True))
    columns = (np.arange(LAYER) + .5) / LAYER
    a, b = np.meshgrid(columns, columns)
    isInner = ((a > .67) & (a < .76) & (b < .28)) | ((a > .9) & (b < .16)) | (b > .94) | np.isnan(spots[..., 0])
    images = []
    for at, name in enumerate(PATTERNS):
        front, back = PATTERNS[name]
        row, column = at % 4 // 2 * TILE, at % 2 * TILE
        read = lambda layer, x, y: layers[layer][np.clip(y, 0, LAYER - 1).astype(int), np.clip(x, 0, LAYER - 1).astype(int)] / 255
        ink = np.where((a < .66) & (b > front) & (b < front + .5), read(1 + at // 4, column + PAD + np.abs(a - MIDDLE) / FRONT_WIDE * (TILE - 2 * PAD), row + (b - front) * 2 * TILE), 0)
        if back is not None:
            nape = [n for n in PATTERNS if PATTERNS[n][1] is not None].index(name) * SCAR
            ink = np.where((np.abs(a - BACK) < BACK_WIDE) & (b > back) & (b < back + .5), read(0, nape + PAD + np.abs(a - BACK) / BACK_WIDE * (SCAR - 2 * PAD), TILE + (b - back) * 2 * TILE), ink)
        ink = ease(.42, .58, ink)[..., None]
        yaw = SAMPLE_VIEWS.get(name, .55)
        turn = np.array([[np.cos(yaw), 0, -np.sin(yaw)], [0, 1, 0], [np.sin(yaw), 0, np.cos(yaw)]])
        seen, way = solid @ turn.T, normals @ turn.T
        light = .30 + .75 * np.clip(way @ (LIGHT / np.linalg.norm(LIGHT)), 0, 1)
        color = light[..., None] * (np.array([.80, .60, .49]) * (1 - ink) + np.array([.10, .13, .20]) * ink)
        x, y = seen[..., 0] / .31 + .5, (.735 - seen[..., 1]) / .31 + .5
        keep = ~isInner & (way[..., 2] > 0) & (x > 0) & (x < 1) & (y > 0) & (y < 1)
        order = np.argsort(seen[..., 2][keep])
        big, total, count = SAMPLE * 2, np.zeros((SAMPLE * 2, SAMPLE * 2, 3)), np.zeros((SAMPLE * 2, SAMPLE * 2))
        px, py = (x[keep][order] * big).astype(int), (y[keep][order] * big).astype(int)
        depth = np.full((big, big), -9.)
        np.maximum.at(depth, (py, px), seen[..., 2][keep][order])
        near = seen[..., 2][keep][order] > depth[py, px] - .004
        np.add.at(total, (py[near], px[near]), color[keep][order][near]), np.add.at(count, (py[near], px[near]), 1)
        gap = count == 0
        filled = (total / np.maximum(count, 1)[..., None])
        isOut = ~binary_fill_holes(gaussian_filter((~gap).astype(float), 2) >= .35)
        filled = np.where(gap[..., None], filled[tuple(distance_transform_edt(gap, return_distances=False, return_indices=True))], filled)
        images.append(np.where(isOut[..., None], [.09, .10, .13], filled).reshape(SAMPLE, 2, SAMPLE, 2, 3).mean((1, 3)))
    # Клапоть шкіри 44 × 44 мм; поза зразком шраму вона ціла.
    y, x = (np.mgrid[:SAMPLE * 2, :SAMPLE * 2] + .5) / (SAMPLE * 2) - .5
    for name in SCAR_SIZES:
        wide, tall = SCAR_SIZES[name]
        where = np.stack([(y * 44 / tall + .5) * SCAR - .5, (x * 44 / wide + .5) * SCAR - .5])
        height, tissue = (map_coordinates(part, where, order=1) for part in cut_scar(name))
        height = height + cloud(x.shape, 2.2, 3) * .03 * (1 - tissue)
        step = 44 / (SAMPLE * 2)
        slope = np.stack([-np.gradient(height, step, axis=1), np.gradient(height, step, axis=0), np.ones_like(height)], -1)
        light = np.clip(slope / np.linalg.norm(slope, axis=2, keepdims=True) @ np.array([-.62, .35, .70]), 0, 1.2)[..., None]
        color = light * 1.25 * (np.array([.72, .52, .42]) * (1 - .8 * tissue[..., None]) + np.array([.84, .55, .50]) * .8 * tissue[..., None])
        images.append(color.reshape(SAMPLE, 2, SAMPLE, 2, 3).mean((1, 3)))
    return Image.fromarray((np.clip(np.concatenate(images, 1), 0, 1) * 255).astype(np.uint8))


if __name__ == "__main__":
    root = Path(sys.argv[1])
    layers = draw_atlas(root)
    atlas = Image.fromarray(layers.reshape(-1, LAYER))
    atlas.save(root / "head/marks.webp", quality=94, method=6)
    shoot_samples(root, layers).save(root / "head/mark-samples.webp", quality=84, method=6)
    print(*[(root / f"head/{name}.webp").stat().st_size for name in ("marks", "mark-samples")])
    if len(sys.argv) > 2:
        atlas.save(Path(sys.argv[2]) / "marks.png")
