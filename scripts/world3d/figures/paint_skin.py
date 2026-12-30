"""Шкіра героя як маски, а не готові кольори: тон, румʼянець, ластовиння й щетину гравець обирає сам."""
import hashlib
import os
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image

import hands
import morphs
from atlas import Atlas, Window, fill_gaps, find_slopes, split_triangles, spread_on_atlas
from makehuman import BODY_VERTICES, Mesh, read_joint_sources, read_obj
from noise import find_clouds, find_dots, find_noise

BODY_WINDOW = Window(0.0, 0.0, 1.0, 1.0, 2048, 2048)
FINGERS = range(1, 6)


def paint_skin(packs: Path, out: Path) -> list:
    data = packs / "mpfb/data"
    base = read_obj(data / "3dobjs/base.obj")
    count = len(base.spots)
    adult = sum(morphs.read_macro(data / "targets", f"macrodetails/{name}", count) for name in ("universal-male-young-averagemuscle-averageweight", "caucasian-male-young"))
    spots = base.spots + adult
    marks = find_marks(spots, base, data)
    triangles, uv_index = split_triangles(base, "body")
    with ProcessPoolExecutor(min(6, os.cpu_count() or 1)) as pool:
        body = paint_body(pool, packs, out, spread_on_atlas(spots, np.zeros((len(spots), 1)), triangles, base.uvs, uv_index, BODY_WINDOW), marks)
        return [*paint_grain(out), *body, *paint_hands(pool, packs, out, marks)]


def paint_hands(pool: ProcessPoolExecutor, packs: Path, out: Path, marks: dict) -> list:
    fields = hands.bake_hand(packs)
    atlas = Atlas(fields["rest"], fields["way"], None, fields["inside"])
    empty = {mask: np.zeros(atlas.inside.shape) for mask in ("lips", "ears", "eyelids", "fingernails", "toenails", "inside-mouth")}
    layers = hands.paint_hand(fields, paint_in_strips(pool, atlas, empty, marks), marks["joints"])
    normal = hands.find_hand_normal(fields, layers)
    return [file for name, image in (("tone", layers["tone"]), ("finish", layers["finish"]), ("normal", normal)) for file in save_sizes(out, f"skin-hand-{name}", image, fields["atlas"])]


def paint_body(pool: ProcessPoolExecutor, packs: Path, out: Path, atlas: Atlas, marks: dict) -> list:
    data = packs / "mpfb/data"
    masks = {mask: read_mask(data / f"textures/mpfb_{mask}.jpg", BODY_WINDOW) for mask in ("lips", "ears", "eyelids", "fingernails", "toenails", "inside-mouth")}
    return save_layers(out, atlas, paint_in_strips(pool, atlas, masks, marks), read_relief(packs, BODY_WINDOW))


def find_marks(spots: np.ndarray, base: Mesh, data: Path) -> dict:
    joints = {name: spots[ids].mean(0) for name, ids in read_joint_sources(base).items()}
    body = spots[:BODY_VERTICES]
    middle = body[np.abs(body[:, 0]) < 0.004]
    eye = joints["joint-l-eye"]
    face = middle[(middle[:, 1] < eye[1]) & (middle[:, 1] > eye[1] - 0.07)]
    nose = face[face[:, 2].argmax()]
    mouth = body[find_lips(base, data)].mean(0) * [0, 1, 1]
    below = middle[(middle[:, 1] < mouth[1] - 0.018) & (middle[:, 1] > mouth[1] - 0.035)]
    chin = below[below[:, 2].argmax()]
    return {"joints": joints, "eye": eye, "nose": nose, "chin": chin, "mouth": mouth}


def find_lips(base: Mesh, data: Path) -> list:
    """Суглоб рота в базі лежить усередині черепа, тож місце губ беремо з їхньої маски."""
    mask = np.asarray(Image.open(data / "textures/mpfb_lips.jpg").convert("L"))
    side = len(mask)
    corners = [corner for face, name in zip(base.faces, base.groups) if name == "body" for corner in face]
    return sorted({corner[0] for corner in corners if mask[min(int((1 - base.uvs[corner[1]][1]) * side), side - 1), min(int(base.uvs[corner[1]][0] * side), side - 1)] > 127})


def paint_grain(out: Path) -> list:
    """Безшовна дрібна сітка шкіри: RG — нахил, B — цятки щетини."""
    side = 1024
    y, x = np.mgrid[0:side, 0:side] / side
    sway = [sum(np.sin(2 * np.pi * (x * a + y * b) + c) for a, b, c in waves) * 0.0016 for waves in (((3, 5, 0.4), (-7, 4, 2.1)), ((5, -3, 1.3), (4, 8, 4.0)))]
    x, y = (x + sway[0]) % 1, (y + sway[1]) % 1
    wide, thin = find_tile_furrows(x, y, 56, 5), find_tile_furrows(x, y, 118, 9)
    pores = smooth(0.42, 0.08, find_tile_cells(x, y, 30, 21))
    height = 1.0 * smooth(0, 0.42, wide) + 0.45 * smooth(0, 0.5, thin) - 1.5 * pores
    slope = [(np.roll(height, -1, axis) - np.roll(height, 1, axis)) * 0.62 for axis in (1, 0)]
    dots = smooth(0.34, 0.12, find_tile_cells(x, y, 52, 13))
    image = np.stack([0.5 - slope[0], 0.5 + slope[1], dots], -1)
    light = image.reshape(side // 4, 4, side // 4, 4, 3).mean((1, 3))
    return [write_image(out / "skin-grain.webp", image, 66), write_image(out / "skin-grain-256.webp", light, 66)]


def find_tile_cells(x: np.ndarray, y: np.ndarray, cells: int, salt: int) -> np.ndarray:
    return find_tile_pair(x, y, cells, salt)[0]


def find_tile_furrows(x: np.ndarray, y: np.ndarray, cells: int, salt: int) -> np.ndarray:
    """Нуль на межі між двома комірками: так ідуть борозни між острівцями шкіри."""
    nearest, second = find_tile_pair(x, y, cells, salt)
    return second - nearest


def find_tile_pair(x: np.ndarray, y: np.ndarray, cells: int, salt: int) -> tuple[np.ndarray, np.ndarray]:
    points = np.random.default_rng(salt).random((cells, cells, 2))
    nearest, second = np.full(x.shape, 9.0), np.full(x.shape, 9.0)
    for across, up in np.ndindex(3, 3):
        cx, cy = np.floor(x * cells) + across - 1, np.floor(y * cells) + up - 1
        point = points[cy.astype(int) % cells, cx.astype(int) % cells]
        far = np.hypot(x * cells - cx - point[..., 0], y * cells - cy - point[..., 1])
        nearest, second = np.minimum(nearest, far), np.minimum(second, np.maximum(nearest, far))
    return nearest, second


def read_mask(path: Path, window: Window) -> np.ndarray:
    image = Image.open(path).convert("L")
    side = image.width
    box = (window.left * side, (1 - window.top) * side, window.right * side, (1 - window.bottom) * side)
    return np.asarray(image.resize((window.width, window.height), Image.BICUBIC, box=box), np.float64) / 255


def read_relief(packs: Path, window: Window) -> np.ndarray:
    image = Image.open(packs / "skins02/skins/mindfront_aksel_skin/Aksel_Skin_NRM.png").convert("RGB").resize((window.width, window.height), Image.BICUBIC)
    turned = np.asarray(image, np.float64)[..., :2] / 127.5 - 1
    return turned - 0.004


def find_blob(spots: np.ndarray, center, radius) -> np.ndarray:
    return np.exp(-(((spots - center) / radius) ** 2).sum(-1))


def smooth(low: float, high: float, values: np.ndarray) -> np.ndarray:
    share = np.clip((values - low) / (high - low), 0, 1)
    return share * share * (3 - 2 * share)


def paint_in_strips(pool: ProcessPoolExecutor, atlas: Atlas, masks: dict, marks: dict) -> dict:
    """Кожен піксель рахується окремо, тож беремо лише зайняті й ділимо їх між ядрами."""
    strips = np.array_split(np.flatnonzero(atlas.inside), 24)
    take = lambda image, strip: image.reshape(-1, *image.shape[2:])[strip]  # noqa: E731
    parts = [pool.submit(paint_layers, Atlas(take(atlas.spots, strip), take(atlas.normals, strip), None, None), {name: take(mask, strip) for name, mask in masks.items()}, marks) for strip in strips]
    done = [part.result() for part in parts]
    layers = {}
    for name in done[0]:
        layers[name] = np.zeros((atlas.inside.size, *done[0][name].shape[1:]))
        for strip, part in zip(strips, done):
            layers[name][strip] = part[name]
        layers[name] = layers[name].reshape(*atlas.inside.shape, *done[0][name].shape[1:])
    return layers


def paint_layers(atlas: Atlas, masks: dict, marks: dict) -> dict:
    p = atlas.spots
    sides = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], axis=-1)
    zones = find_zones(p, sides, atlas, masks, marks)
    freckles = paint_freckles(p, sides, marks)
    arm = smooth(0.17, 0.24, sides[..., 0])
    find_even = lambda size, octaves, salt: find_clouds(p, size, octaves, salt) * (1 - arm) + find_clouds(sides, size, octaves, salt) * arm  # noqa: E731
    blotches, speckle = find_even(0.035, 4, 3), find_even(0.0035, 3, 11)
    vessels = np.clip(find_even(0.012, 3, 23) * 1.8 - 0.6, 0, 1)
    height = paint_relief(p, sides, marks)
    light = 1 + (blotches - 0.5) * 0.16 + (speckle - 0.5) * 0.13 - zones["socket"] * 0.13 + zones["brightness"] - zones["nostril"] * 0.55
    light = light * (1 - masks["inside-mouth"] * 0.25) + masks["fingernails"] * 0.10 + masks["toenails"] * 0.08
    blood = 0.30 + (blotches - 0.5) * 0.30 + zones["blood"] * (0.75 + 0.5 * vessels) + masks["lips"] * 0.4 + masks["inside-mouth"] * 0.8
    rough = 0.56 - zones["oil"] * 0.17 + (speckle - 0.5) * 0.10 - masks["lips"] * 0.14 - masks["fingernails"] * 0.24 - masks["inside-mouth"] * 0.4 - zones["lid"] * 0.08
    lips = np.maximum(masks["lips"], masks["fingernails"])
    finish = np.stack([rough, lips, np.zeros(p.shape[:-1]), paint_muscles(p, sides, atlas.normals, marks["joints"])], -1)
    return {"tone": np.stack([light * 0.5, blood, freckles], -1), "finish": finish, "height": height, "cavity": 1 - zones["nostril"]}


def find_zones(p: np.ndarray, sides: np.ndarray, atlas: Atlas, masks: dict, marks: dict) -> dict:
    eye, nose, mouth, chin, joints = marks["eye"], marks["nose"], marks["mouth"], marks["chin"], marks["joints"]
    facing = atlas.normals[..., 2]
    front = smooth(eye[2] - 0.045, eye[2] - 0.01, p[..., 2]) * smooth(chin[1] - 0.02, chin[1], p[..., 1])
    cheek = find_blob(sides, [0.043, (eye[1] + mouth[1]) / 2 + 0.004, eye[2] + 0.005], [0.022, 0.018, 0.035])
    tip = find_blob(p, nose, [0.013, 0.012, 0.018])
    wing = find_blob(sides, [0.0155, nose[1] - 0.004, nose[2] - 0.016], [0.008, 0.009, 0.010])
    lid = find_blob(sides, eye + [0, 0.001, 0.012], [0.019, 0.011, 0.018])
    socket = find_blob(sides, eye + [-0.004, -0.013, 0.010], [0.017, 0.008, 0.02]) + find_blob(sides, eye + [-0.015, 0.004, 0.006], [0.007, 0.010, 0.012]) * 0.8
    knuckles = sum(find_blob(sides, joints[f"joint-l-finger-{finger}-{at}"], 0.011) for finger in FINGERS for at in (1, 2, 3))
    bends = sum(find_blob(sides, joints[f"joint-l-{name}"], 0.05) for name in ("elbow", "knee")) * 0.5
    ears = masks["ears"] * 0.2
    nostril = find_blob(sides, [0.0065, nose[1] - 0.0125, nose[2] - 0.013], [0.0045, 0.0045, 0.006]) * smooth(-0.1, -0.55, atlas.normals[..., 1])
    oil = np.clip(find_blob(p, [0, eye[1] + 0.055, eye[2] + 0.02], [0.038, 0.022, 0.04]) * 0.8 + tip * 1.0 + find_blob(p, [0, nose[1] + 0.02, nose[2] - 0.01], [0.009, 0.03, 0.02]) * 0.8 + cheek * 0.35 + find_blob(p, chin, 0.013) * 0.5, 0, 1)
    blood = cheek * 0.34 + tip * 0.34 + wing * 0.38 + lid * 0.16 + ears + knuckles * 0.22 + bends * 0.25 + find_blob(p, chin, [0.014, 0.012, 0.02]) * 0.12 + find_blob(sides, eye + [-0.016, -0.002, 0.01], 0.006) * 0.45
    return {"blood": blood, "socket": socket, "lid": np.clip(lid, 0, 1), "nostril": np.clip(nostril, 0, 1), "oil": oil, "knuckles": np.clip(knuckles, 0, 1), "front": front, "facing": facing,
            "brightness": find_blob(p, [0, nose[1] + 0.02, nose[2] - 0.01], [0.006, 0.022, 0.02]) * 0.035 + cheek * 0.02}


def paint_freckles(p: np.ndarray, sides: np.ndarray, marks: dict) -> np.ndarray:
    eye, nose = marks["eye"], marks["nose"]
    where = find_blob(sides, [0.03, eye[1] - 0.026, eye[2] + 0.01], [0.03, 0.018, 0.04]) + find_blob(p, [0, nose[1] + 0.012, nose[2] - 0.01], [0.02, 0.018, 0.03]) + 0.18
    total = np.zeros(p.shape[:-1])
    for size, salt in ((0.0034, 61), (0.0058, 73)):
        far, kind = find_dots(p, size, salt)
        total += smooth(0.30, 0.12, far) * smooth(0.62, 0.85, kind) * (0.5 + 0.5 * kind)
    far, kind = find_dots(p, 0.055, 97)
    return np.clip(total * np.clip(where, 0, 1) + smooth(0.030, 0.018, far) * (kind > 0.45), 0, 1)


def paint_relief(p: np.ndarray, sides: np.ndarray, marks: dict) -> np.ndarray:
    """Висоти в метрах: дрібна сітка, складки на суглобах пальців і вени кистей."""
    height = (find_clouds(p, 0.006, 3, 5) - 0.5) * 0.00012
    joints = marks["joints"]
    for finger in FINGERS:
        for at in (1, 2, 3):
            joint, following = joints[f"joint-l-finger-{finger}-{at}"], joints[f"joint-l-finger-{finger}-{at + 1}"]
            way = (following - joint) / np.linalg.norm(following - joint)
            along = ((sides - joint) * way).sum(-1)
            near = np.exp(-(np.linalg.norm(sides - joint, axis=-1) / 0.013) ** 2)
            height -= near * np.exp(-((along / 0.0045) ** 2)) * (0.5 + 0.5 * np.sin(along / 0.0019 * 2 * np.pi + find_noise(p, 0.004, finger) * 3)) * 0.00022
    hands = smooth(0.10, 0.05, np.linalg.norm(sides - joints["joint-l-hand"], axis=-1))
    veins = smooth(0.80, 0.97, 1 - np.abs(find_clouds(p, 0.028, 2, 51) * 2 - 1))
    height += hands * veins * 0.00035
    return height


# Мʼязи лежать в альфі finish: 0,75 — рівна шкіра, темніше — борозна, світліше — черевце. Силу задає сам герой.
MUSCLE_FLAT, MUSCLE_SPAN = 0.75, 0.012
GROOVE_SOFTNESS = 1.3


def paint_muscles(p: np.ndarray, sides: np.ndarray, normals: np.ndarray, joints: dict) -> np.ndarray:
    front, back = smooth(0.0, 0.45, normals[..., 2]), smooth(0.0, 0.45, -normals[..., 2])
    torso = smooth(0.185, 0.155, sides[..., 0]) * smooth(0.09, 0.13, p[..., 1]) * smooth(0.65, 0.62, p[..., 1])
    flat = sides[..., :2]
    height = (paint_chest_and_belly(flat) * front + paint_back(flat) * back) * torso + paint_upper_arm(sides, joints)
    return np.clip(MUSCLE_FLAT + height / MUSCLE_SPAN, 0, 1)


def paint_chest_and_belly(flat: np.ndarray) -> np.ndarray:
    grooves = [
        ([(0.008, 0.466), (0.05, 0.448), (0.095, 0.453), (0.13, 0.482), (0.155, 0.528)], 0.010, 0.0040),
        ([(0.0, 0.462), (0.0, 0.578)], 0.007, 0.0024),
        ([(0.012, 0.586), (0.07, 0.585), (0.125, 0.598)], 0.008, 0.0020),
        ([(0.135, 0.598), (0.147, 0.555), (0.168, 0.518)], 0.008, 0.0024),
        ([(0.0, 0.445), (0.0, 0.205)], 0.006, 0.0032),
        ([(0.070, 0.425), (0.076, 0.360), (0.070, 0.275), (0.055, 0.195), (0.034, 0.140)], 0.008, 0.0028),
        ([(0.006, 0.400), (0.035, 0.407), (0.066, 0.400)], 0.006, 0.0030),
        ([(0.006, 0.351), (0.035, 0.356), (0.068, 0.346)], 0.006, 0.0030),
        ([(0.006, 0.300), (0.035, 0.303), (0.066, 0.294)], 0.006, 0.0028),
        ([(0.104, 0.437), (0.140, 0.460)], 0.006, 0.0020),
        ([(0.098, 0.402), (0.134, 0.424)], 0.006, 0.0020),
        ([(0.092, 0.368), (0.126, 0.390)], 0.006, 0.0018),
        ([(0.118, 0.215), (0.075, 0.162), (0.034, 0.122)], 0.009, 0.0022),
    ]
    bellies = [
        ((0.070, 0.508), (0.062, 0.044), 0.0028), ((0.033, 0.428), (0.024, 0.019), 0.0022), ((0.035, 0.378), (0.025, 0.019), 0.0024),
        ((0.035, 0.326), (0.025, 0.019), 0.0022), ((0.030, 0.255), (0.026, 0.034), 0.0014), ((0.085, 0.612), (0.065, 0.008), 0.0017),
    ]
    return draw_grooves(flat, grooves) + raise_bellies(flat, bellies)


def paint_back(flat: np.ndarray) -> np.ndarray:
    grooves = [
        ([(0.0, 0.610), (0.0, 0.180)], 0.010, 0.0040),
        ([(0.036, 0.505), (0.090, 0.470), (0.138, 0.520)], 0.009, 0.0024),
        ([(0.006, 0.445), (0.062, 0.545), (0.125, 0.600)], 0.008, 0.0018),
        ([(0.152, 0.485), (0.095, 0.385), (0.038, 0.275)], 0.011, 0.0022),
    ]
    bellies = [((0.030, 0.270), (0.020, 0.085), 0.0024), ((0.085, 0.535), (0.050, 0.035), 0.0022), ((0.035, 0.590), (0.030, 0.040), 0.0016), ((0.095, 0.420), (0.045, 0.060), 0.0014)]
    return draw_grooves(flat, grooves) + raise_bellies(flat, bellies)


def draw_grooves(flat: np.ndarray, grooves: list) -> np.ndarray:
    deepest = np.zeros(flat.shape[:-1])
    for points, width, depth in grooves:
        far = np.full(flat.shape[:-1], 9.0)
        for start, end in zip(points, points[1:]):
            step = np.subtract(end, start)
            along = np.clip(((flat - start) * step).sum(-1) / (step**2).sum(), 0, 1)
            far = np.minimum(far, np.linalg.norm(flat - start - along[..., None] * step, axis=-1))
        deepest = np.maximum(deepest, np.exp(-((far / width / GROOVE_SOFTNESS) ** 2)) * depth)
    return -deepest


def raise_bellies(flat: np.ndarray, bellies: list) -> np.ndarray:
    return sum(find_blob(flat, center, radii) * height for center, radii, height in bellies)


def paint_upper_arm(sides: np.ndarray, joints: dict) -> np.ndarray:
    """t — частка шляху від плеча до ліктя, turn — кут навколо кістки: 0 зовні, 90° спереду."""
    shoulder, elbow = joints["joint-l-shoulder"], joints["joint-l-elbow"]
    length = np.linalg.norm(elbow - shoulder)
    way = (elbow - shoulder) / length
    outward = np.array([-way[1], way[0], 0]) / np.hypot(way[0], way[1])
    rel = sides - shoulder
    t = (rel * way).sum(-1) / length
    around = rel - t[..., None] * length * way
    turn = np.arctan2(around[..., 2], (around * outward).sum(-1))
    on_arm = smooth(0.095, 0.07, np.linalg.norm(around, axis=-1)) * smooth(0.155, 0.185, sides[..., 0]) * smooth(1.08, 0.96, t)
    tip = 0.44 - 0.19 * np.clip(np.abs(turn) / 1.6, 0, 1.3)
    deltoid = -0.0034 * np.exp(-(((t - tip) * length / 0.008) ** 2)) * smooth(2.3, 1.8, np.abs(turn))
    split = -0.0022 * (np.exp(-(((turn - 0.25) / 0.2) ** 2)) + np.exp(-(((np.abs(turn) - 2.85) / 0.22) ** 2))) * smooth(0.36, 0.48, t) * smooth(0.95, 0.8, t)
    swell = lambda at, angle, long, wide, high: high * np.exp(-(((t - at) / long) ** 2) - (np.angle(np.exp(1j * (turn - angle))) / wide) ** 2)  # noqa: E731
    bellies = swell(0.14, 0.2, 0.17, 1.3, 0.0026) + swell(0.64, 1.55, 0.18, 0.8, 0.0030) + swell(0.55, -1.55, 0.22, 0.9, 0.0024)
    return (deltoid + split + bellies) * on_arm


def save_layers(out: Path, atlas: Atlas, layers: dict, relief: np.ndarray) -> list:
    slopes = find_slopes(layers["height"], atlas)
    turned = -slopes / np.sqrt(1 + (slopes**2).sum(-1, keepdims=True))
    turned = turned + relief * 0.62
    normal = np.concatenate([np.clip(turned * 0.5 + 0.5, 0, 1), layers["cavity"][..., None]], -1)
    return [file for name, image in (("tone", layers["tone"]), ("finish", layers["finish"]), ("normal", normal)) for file in save_sizes(out, f"skin-body-{name}", image, atlas)]


def save_sizes(out: Path, name: str, layers: np.ndarray, atlas: Atlas) -> list:
    """Повний і легкий набір: під одягом видно лише кисті, тож 1024 точок вистачає."""
    whole = fill_gaps(np.clip(layers, 0, 1), atlas.inside)
    return [write_image(out / f"{name}{suffix}.webp", shrink(whole, side), 86) for suffix, side in (("", 1024), ("-512", 512))]


def shrink(image: np.ndarray, side: int) -> np.ndarray:
    step = len(image) // side
    return image.reshape(side, step, side, step, -1).mean((1, 3))


def write_image(path: Path, image: np.ndarray, quality: int, exact: bool = False) -> dict:
    Image.fromarray(np.round(np.clip(image, 0, 1) * 255).astype(np.uint8)).save(path, quality=quality, method=6, exact=exact)
    raw = path.read_bytes()
    return {"file": path.name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}
