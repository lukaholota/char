"""Складає атласи ґрунтів і рослин для public/world3d/environment.
python -I build_atlases.py <тека ґрунтів> <тека моделей> <тека пучків> <куди> [ultra]
Порядок клітинок має збігатися з GROUND_PHOTOS і CARD_LAYERS у surface-photos.ts."""
import math
import random
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

GROUND, MODELS, CLUMPS, OUT = (Path(value) for value in sys.argv[1:5])
IS_ULTRA = sys.argv[5:] == ["ultra"]
CELL = 1024 if IS_ULTRA else 512
FINE = CELL // 512
# шар: (джерело, середній колір sRGB, скільки лишити великих плям, насиченість)
SURFACES = {
    "grass": (None, (96, 106, 58), 1, 1), "meadow": (None, (124, 120, 74), 1, 1), "earth": ("forest_ground_04", (108, 91, 72), 0.4, 0.9),
    "mud": ("brown_mud_03", (72, 60, 49), 0.4, 0.9), "gravel": ("river_small_rocks", (124, 117, 108), 0.4, 0.7), "sand": ("coast_sand_01", (170, 150, 116), 0.3, 0.8),
    "rock": ("rock_face_03", (122, 118, 111), 0.45, 0.3), "moss": ("sparse_grass", (74, 88, 40), 0.3, 0.8), "autumn": ("leaves_forest_ground", (112, 82, 50), 0.5, 0.85),
    "cobble": ("cobblestone_floor_08", (122, 118, 112), 0.5, 0.75), "bark": ("pine_bark", (106, 94, 82), 0.5, 0.35), "fieldstone": ("castle_wall_slates", (118, 113, 104), 0.5, 0.75),
    "ashlar": ("rustic_stone_wall", (128, 121, 110), 0.5, 0.6), "brick": ("castle_brick_02_red", (120, 91, 76), 0.5, 0.55), "plaster": ("medieval_wall_01", (178, 163, 138), 0.7, 0.6), "slate": ("monastery_stone_floor", (98, 95, 91), 0.5, 0.45),
    "planks": ("brown_planks_03", (122, 98, 74), 0.5, 1), "shingle": ("roof_slates_02", (108, 94, 78), 0.5, 1), "thatch": ("thatch_roof_angled", (138, 114, 76), 0.5, 1), "salt": ("marble_rock_01", (196, 186, 178), 0.5, 0.5),
    "timber": ("wood_planks_grey", (134, 104, 74), 0.4, 1), "darkwood": ("wood_planks_grey", (84, 66, 51), 0.4, 1), "hewn": ("medieval_wall_01", (132, 126, 116), 0.4, 0.35),
}
# Згори трава — той самий пучок, що й у картках: (пучків уздовж плитки, довжина травини в плитках, частка сухих).
CARPETS = {"grass": (30, 0.062, 0.1), "meadow": (25, 0.088, 0.38)}
# Мармурові прожилки замість солі різали б око: контраст стишено.
CALM = {"salt": 0.45}
# Волокна в атласі лежать упоперек аркуша, а для окремих брусів потрібне дерево без щілин між дошками.
LYING = ("planks", "timber", "darkwood")
BOARDS = {"timber": ((0.03, 0.18), (0.225, 0.375), (0.62, 0.775)), "darkwood": ((0.42, 0.575), (0.825, 0.975), (0.225, 0.375))}


def blur(image, sigma):
    return ndimage.gaussian_filter(image, (sigma, sigma, 0)[: image.ndim], mode="wrap")


def read_surface(name, kind):
    return np.asarray(Image.open(GROUND / f"{name}.{kind}.jpg").convert("RGB" if kind == "Diffuse" else "L").resize((CELL, CELL), Image.LANCZOS), dtype=np.float32) / 255


def lay_out(image, layer):
    if layer not in LYING:
        return image
    if layer in BOARDS:
        wide = [CELL // 3, CELL // 3, CELL - CELL // 3 * 2]
        strips = [image[:, int(left * CELL):int(right * CELL)] for left, right in BOARDS[layer]]
        image = np.concatenate([ndimage.zoom(strip, (1, side / strip.shape[1], 1)[: image.ndim], order=1) for strip, side in zip(strips, wide)], axis=1)
    return np.swapaxes(image, 0, 1)


def drop_lichen(color):
    """Світлі цятки лишайника на дошках читалися як бруд на кожній балці."""
    calm = ndimage.median_filter(color, (24 * FINE + 1, 24 * FINE + 1, 1), mode="wrap")
    over = ndimage.gaussian_filter((color - calm).mean(2).clip(0), 1.2 * FINE)
    share = np.clip((over - 0.045) / 0.04, 0, 1)
    share = ndimage.gaussian_filter(ndimage.grey_dilation(share, (4 * FINE + 1, 4 * FINE + 1)), FINE)[..., None]
    return color * (1 - share) + calm * share


def level_surface(layer, name, mean, broad, saturation):
    """Великі плями роблять повтор плитки помітним, тому їх приглушено, а середній колір зведено до палітри світу."""
    color = lay_out(read_surface(name, "Diffuse"), layer)
    if layer in BOARDS:
        color = drop_lichen(color)
    low = blur(color, CELL / 12)
    color = color - low + low.mean((0, 1)) + (low - low.mean((0, 1))) * broad
    # Один світлий камінь на плитку око бачить як повтор по всій стіні.
    patches = blur(color.mean(2), CELL / 45)
    color = color - np.maximum(0, patches - np.percentile(patches, 88))[..., None]
    gray = color.mean(2, keepdims=True)
    color = gray + (color - gray) * saturation
    color = color.mean() + (color - color.mean()) * CALM.get(layer, 1)
    return np.clip(color * (np.array(mean) / 255 / color.mean((0, 1))), 0, 1)


def level_height(layer, name):
    height = lay_out(read_surface(name, "Displacement"), layer)
    height = height - blur(height, CELL / 10) * 0.7
    low, high = np.percentile(height, (1, 99))
    return np.clip((height - low) / (high - low), 0, 1)


def grow_carpet(seed, tufts, long, dry):
    """Лука згори: пучки травин, що розходяться від кореня й хиляться; низ темний, кінчики світлі. Плитка замкнена сама на себе."""
    dice = random.Random(seed)
    big = CELL * 3
    color, height = Image.new("RGB", (big, big), (52, 50, 30)), Image.new("L", (big, big), 20)
    pens = ImageDraw.Draw(color), ImageDraw.Draw(height)
    greens, straws = ((104, 122, 52), (126, 138, 62), (88, 108, 50), (142, 146, 76)), ((176, 160, 98), (150, 134, 80), (194, 182, 124))

    def stroke(points, tone, level, width):
        for shift_x in (-big, 0, big):
            for shift_y in (-big, 0, big):
                moved = [(x + shift_x, y + shift_y) for x, y in points]
                if any(-9 * FINE < x < big + 9 * FINE and -9 * FINE < y < big + 9 * FINE for x, y in moved):
                    pens[0].line(moved, fill=tone, width=width)
                    pens[1].line(moved, fill=level, width=width)

    blades = []
    for index in range(tufts * tufts):
        x, y = ((cell + dice.uniform(-0.2, 1.2)) * big / tufts for cell in divmod(index, tufts))
        size, lean, light = dice.uniform(0.6, 1.35), dice.uniform(0, math.tau), dice.uniform(0.82, 1.14)
        for blade in range(round(30 * size)):
            turn = dice.uniform(0, math.tau)
            reach = big * long * size * dice.uniform(0.45, 1.1) * (1 + 0.45 * math.cos(turn - lean))
            tone = dice.choice(straws if dice.random() < dry else greens)
            blades.append((dice.uniform(0, 1) + (1 - reach / (big * long * 2)) * 0.6, x + dice.gauss(0, 7) * FINE, y + dice.gauss(0, 7) * FINE, turn, dice.uniform(-0.9, 0.9), reach, [value * light * dice.uniform(0.9, 1.1) for value in tone]))
    for order, x, y, turn, bend, reach, tone in sorted(blades):
        points = []
        for step in range(6):
            points.append((x, y))
            x, y, turn = x + math.sin(turn) * reach / 5, y + math.cos(turn) * reach / 5, turn + bend / 5
        for step in range(5):
            along = (step + 0.5) / 5
            shade = (0.42 + 0.66 * along) * (0.72 + 0.22 * order)
            level = round(255 * min(1, (0.2 + 0.62 * math.sin(along * 2.2)) * (0.6 + 0.3 * order)))
            stroke(points[step:step + 2], tuple(min(255, round(value * shade)) for value in tone), level, (4 if step < 3 else 3 if step < 4 else 2) * FINE)
    shrink = lambda image: np.asarray(image.resize((CELL, CELL), Image.BOX), dtype=np.float32) / 255
    return shrink(color), shrink(height)


def cut_background(image):
    data = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
    solid = np.clip((data[..., :3].max(2) - 0.05) / 0.06, 0, 1) * data[..., 3]
    return np.dstack([data[..., :3], solid])


def bleed_edges(card):
    """Колір під прозорим краєм тягнеться з найближчого листка, інакше в мініатюрах зʼявляється темна облямівка."""
    where = ndimage.distance_transform_edt(card[..., 3] < 0.6, return_distances=False, return_indices=True)
    card[..., :3] = card[where[0], where[1], :3]
    return card


def fit_card(image, side_x, side_y):
    card = cut_background(image)
    solid = card[..., 3] > 0.3
    rows, columns = np.where(solid.any(1))[0], np.where(solid.any(0))[0]
    crop = Image.fromarray((card[rows[0]:rows[-1] + 1, columns[0]:columns[-1] + 1] * 255).astype(np.uint8), "RGBA")
    scale = min((side_x - 6) / crop.width, (side_y - 6) / crop.height)
    crop = crop.resize((max(1, round(crop.width * scale)), max(1, round(crop.height * scale))), Image.LANCZOS)
    cell = Image.new("RGBA", (side_x, side_y))
    cell.paste(crop, ((side_x - crop.width) // 2, side_y - crop.height - 1))
    return cell


def cut_pieces(texture, box, least=1500):
    """Окремі листки з розгортки: звʼязні плями на чорному тлі."""
    image = Image.open(texture).convert("RGB")
    width, height = image.size
    image = image.crop((int(box[0] * width), int(box[1] * height), int(box[2] * width), int(box[3] * height)))
    card = cut_background(image)
    marks, count = ndimage.label(card[..., 3] > 0.5)
    pieces = []
    for index, where in enumerate(ndimage.find_objects(marks), start=1):
        if (marks[where] != index).all() or (marks[where] == index).sum() < least:
            continue
        mark = marks[where] == index
        if mark.mean() > 0.8 or card[where][mark][:, 1].mean() < card[where][mark][:, 0].mean() * 1.02 or min(mark.shape) * 4 < max(mark.shape):
            continue
        piece = card[where].copy()
        piece[..., 3] *= ndimage.binary_dilation(marks[where] == index)
        pieces.append(Image.fromarray((piece * 255).astype(np.uint8), "RGBA"))
    return pieces


def carve_lobes(leaf):
    """Дубовий край: хвиля ширини вздовж листка."""
    data = np.asarray(leaf).copy()
    height, width = data.shape[:2]
    rows = np.linspace(0, 1, height)[:, None]
    across = np.abs(np.linspace(-1, 1, width))[None, :]
    reach = np.sin(np.pi * np.clip(rows * 1.05, 0, 1)) ** 0.7 * (0.74 + 0.26 * np.sin(rows * 24 + 0.6))
    data[..., 3] = data[..., 3] * np.clip((reach + 0.1 - across) * 14, 0, 1)
    return Image.fromarray(data, "RGBA")


def neutralise(card, mean=0.62, keep=0.3):
    """Листя фарбує відтінок дерева: у картці лишаються світлотінь і легка різниця між листками."""
    data = np.asarray(card, dtype=np.float32) / 255
    gray = data[..., :3].mean(2, keepdims=True)
    solid = data[..., 3] > 0.5
    data[..., :3] = np.clip((gray + (data[..., :3] - gray) * keep) * mean / gray[solid].mean(), 0, 1)
    return Image.fromarray((data * 255).astype(np.uint8), "RGBA")


def grow_twig(leaves, side, seed, size, spread, shoots=8, crowd=9, droop=0.0):
    """Гілочка: вигнуте стебло, бічні пагони й листки на них; між пагонами лишаються просвіти."""
    dice = random.Random(seed)
    big = side * 2
    stems, leafage = Image.new("RGBA", (big, big)), []
    pen = ImageDraw.Draw(stems)
    bend = dice.uniform(-0.09, 0.09)
    axis = lambda along: (0.5 + bend * math.sin(along * 3), 0.99 - along * 0.8)
    pen.line([tuple(value * big for value in axis(step / 12)) for step in range(13)], fill=(44, 38, 32, 255), width=round(big / 62), joint="curve")
    lines = [(axis(0.86), (0.0, -0.1), 5)]
    for index in range(shoots):
        along = 0.14 + 0.72 * (index + dice.uniform(0, 0.5)) / shoots
        long = spread * 0.52 * math.sin(math.pi * (along * 0.8 + 0.2)) ** 0.6 * dice.uniform(0.62, 1.12)
        turn = (1 if index % 2 else -1) * dice.uniform(0.75, 1.25)
        lines.append((axis(along), (math.sin(turn) * long, -math.cos(turn) * long + droop), crowd))
    for (from_x, from_y), (way_x, way_y), count in lines:
        pen.line([(from_x * big, from_y * big), ((from_x + way_x) * big, (from_y + way_y) * big)], fill=(44, 38, 32, 255), width=round(big / 110))
        for leaf in range(count):
            share = 0.22 + 0.78 * (leaf + 0.6) / count
            heading = math.degrees(math.atan2(-way_x, -way_y))
            lean = 0 if leaf == count - 1 else (1 if leaf % 2 else -1) * dice.uniform(32, 74)
            leafage.append((from_x + way_x * share, from_y + way_y * share, heading + lean, dice.uniform(0.7, 1.15) * (1.1 - share * 0.25)))
    dice.shuffle(leafage)
    twig = stems
    for order, (x, y, angle, scale) in enumerate(leafage):
        leaf = dice.choice(leaves)
        long = big * size * scale
        leaf = leaf.resize((max(2, round(leaf.width * long / leaf.height * dice.uniform(0.55, 1))), round(long)), Image.LANCZOS)
        # Листок обертається навколо черешка: полотно подвоєне донизу, щоб корінь лишився в центрі.
        hinge = Image.new("RGBA", (leaf.width, leaf.height * 2))
        hinge.paste(leaf, (0, 0))
        hinge = hinge.rotate(angle, expand=True, resample=Image.BICUBIC)
        shade = 0.62 + 0.45 * order / len(leafage) + dice.uniform(-0.1, 0.1)
        data = np.asarray(hinge, dtype=np.float32).copy()
        data[..., :3] = np.clip(data[..., :3] * shade, 0, 255)
        hinge = Image.fromarray(data.astype(np.uint8), "RGBA")
        spot = Image.new("RGBA", (big, big))
        spot.paste(hinge, (round(x * big - hinge.width / 2), round(y * big - hinge.height / 2)))
        twig.alpha_composite(spot)
    return twig.resize((side, side), Image.LANCZOS)


def grow_fir_branch(width, height, seed):
    """Лапа ялини: вісь угору, бічні гілочки з просвітами між ними, до кінця коротші; хвоя — окремими рисками."""
    dice, big = random.Random(seed), 4
    branch = Image.new("RGBA", (width * big, height * big))
    pen = ImageDraw.Draw(branch)
    def shoot(x, y, angle, long, light):
        steps = max(4, round(long / 6 / FINE))
        for step in range(steps):
            share = step / steps
            at = (x + math.sin(angle) * long * share, y - math.cos(angle) * long * share)
            needle = 27 * FINE * (1 - share ** 3 * 0.6)
            for side in (-1, 1):
                way = angle + side * dice.uniform(0.55, 1.05)
                tone = light * dice.uniform(0.72, 1.2) * (0.8 + share * 0.35)
                pen.line([at, (at[0] + math.sin(way) * needle, at[1] - math.cos(way) * needle)], fill=(round(69 * tone), round(88 * tone), round(46 * tone), 255), width=5 * FINE)
        pen.line([(x, y), (x + math.sin(angle) * long, y - math.cos(angle) * long)], fill=(88, 70, 52, 255), width=6 * FINE)
    middle, low, tall = width * big / 2, height * big * 0.995, height * big * 0.95
    for pair in range(17):
        along = 0.07 + pair * 0.053
        for side in (-1, 1):
            long = width * big * 0.62 * min(1, 0.55 + along * 2.2) * (1 - along) ** 0.62 * dice.uniform(0.82, 1.08)
            y = low - tall * (along + dice.uniform(-0.012, 0.012) + (0.03 if side > 0 else 0))
            angle = side * dice.uniform(0.72, 0.92)
            shoot(middle, y, angle, long, dice.uniform(0.82, 1.05))
            for part in (0.3, 0.5, 0.7):
                shoot(middle + math.sin(angle) * long * part, y - math.cos(angle) * long * part, angle - side * 0.62, long * 0.26 * (1.3 - part), 0.95)
    shoot(middle, low, 0, tall - 40 * FINE, 1)
    return branch.resize((width, height), Image.LANCZOS)


def grow_far_fir(boughs, width, height, seed):
    """Ялина на обрії однією карткою: яруси гілок із просвітами, щоб силует не мав рівного краю."""
    dice = random.Random(seed)
    tree = Image.new("RGBA", (width * 2, height * 2))
    pen = ImageDraw.Draw(tree)
    pen.line([(width, height * 2), (width, height * 0.24)], fill=(38, 33, 28, 255), width=round(width / 30))
    count = 96
    for index in range(count):
        along = (index + dice.random()) / count
        long = width * (0.2 + 0.84 * (1 - along) ** 0.85) * dice.uniform(0.62, 1.1)
        x, y, angle = width, height * 2 * (0.9 - along * 0.84), dice.uniform(-118, 118) * (1 - along ** 3 * 0.8)
        light = 0.62 + along * 0.4
        bough = dice.choice(boughs)
        bough = bough.resize((max(2, round(bough.width * long / bough.height)), max(2, round(long))), Image.LANCZOS)
        hinge = Image.new("RGBA", (bough.width, bough.height * 2))
        hinge.paste(bough, (0, 0))
        data = np.asarray(hinge.rotate(angle, expand=True, resample=Image.BICUBIC), dtype=np.float32).copy()
        data[..., :3] = np.clip(data[..., :3] * light * dice.uniform(0.82, 1.12), 0, 255)
        spot = Image.new("RGBA", tree.size)
        spot.paste(Image.fromarray(data.astype(np.uint8), "RGBA"), (round(x - data.shape[1] / 2), round(y - data.shape[0] / 2)))
        tree.alpha_composite(spot)
    return tree.resize((width, height), Image.LANCZOS)


# Купи листя: (де середина, де середина від верху, півширина, піввисота) у частках картки. Різні, з просвітами між ними: рівний овал на паличці читався льодяником.
OAK_CLUMPS = ((0.45, 0.12, 0.16, 0.1), (0.65, 0.2, 0.17, 0.11), (0.3, 0.27, 0.17, 0.11), (0.52, 0.36, 0.2, 0.13), (0.78, 0.4, 0.15, 0.1), (0.2, 0.47, 0.13, 0.1), (0.38, 0.56, 0.17, 0.11), (0.66, 0.56, 0.19, 0.12), (0.25, 0.7, 0.13, 0.08), (0.52, 0.74, 0.16, 0.08), (0.83, 0.67, 0.1, 0.07))


def grow_far_oak(boughs, width, height, seed):
    """Листяне дерево: гілля розходиться від короткого стовбура, на кожній гілці своя купа, світла згори й темна знизу."""
    dice, side = random.Random(seed), (width * 2, height * 2)
    tree = Image.new("RGBA", side)
    pen = ImageDraw.Draw(tree)
    fork = (side[0] * 0.5, side[1] * 0.8)
    pen.polygon([(side[0] * 0.455, side[1]), (side[0] * 0.545, side[1]), (side[0] * 0.525, fork[1]), (side[0] * 0.475, fork[1])], fill=(38, 33, 28, 255))
    for x, y, *_ in OAK_CLUMPS:
        knee = (side[0] * (0.5 + (x - 0.5) * 0.35), side[1] * (0.8 + (y - 0.8) * 0.55))
        pen.line([fork, knee, (side[0] * (0.5 + (x - 0.5) * 0.8), side[1] * (y + 0.05))], fill=(38, 33, 28, 255), width=round(side[0] / 45), joint="curve")
    for x, y, wide, high in sorted(OAK_CLUMPS, key=lambda clump: -clump[1]):
        for _ in range(round(wide * high * 2400)):
            turn, far = dice.uniform(0, math.tau), dice.random() ** 0.7 * 1.5
            across, down = math.cos(turn) * far, math.sin(turn) * far
            light = (0.85 - down * 0.38 - y * 0.1) * dice.uniform(0.84, 1.1)
            put_bough(tree, dice.choice(boughs), (side[0] * (0.05 + 0.9 * (x + across * wide * 0.85)), side[1] * (0.1 + 0.89 * (y + down * high * 0.85))), side[0] * dice.uniform(0.07, 0.17), math.degrees(math.atan2(-across, -down)) + dice.uniform(-75, 75), light)
    return tree.resize((width, height), Image.LANCZOS)


def put_bough(tree, bough, at, long, angle, light):
    bough = bough.resize((max(2, round(bough.width * long / bough.height)), max(2, round(long))), Image.LANCZOS)
    data = np.asarray(bough.rotate(angle, expand=True, resample=Image.BICUBIC), dtype=np.float32).copy()
    data[..., :3] = np.clip(data[..., :3] * light, 0, 255)
    spot = Image.new("RGBA", tree.size)
    spot.paste(Image.fromarray(data.astype(np.uint8), "RGBA"), (round(at[0] - data.shape[1] / 2), round(at[1] - data.shape[0] / 2)))
    tree.alpha_composite(spot)


def grow_far_trees(sprigs, twigs, side):
    pair = Image.new("RGBA", (side, side))
    for column, (grow, boughs) in enumerate(((grow_far_fir, sprigs), (grow_far_oak, twigs))):
        pair.paste(grow(boughs, side // 2, side, 7 + column), (column * side // 2, 0))
    return pair


def paint_head(petals, long, wide, color, heart, heart_size, side):
    """Квітка згори: пелюстки колом і серединка. Верхня чверть клітинки з квітами вільна саме для неї."""
    big = side * 6
    head = Image.new("RGBA", (big, big))
    for index in range(petals):
        petal = Image.new("RGBA", (big, big))
        shade = 0.88 + 0.12 * ((index * 5) % 3) / 2
        ImageDraw.Draw(petal).ellipse([big * (0.5 - wide / 2), big * (0.5 - long), big * (0.5 + wide / 2), big * 0.5], fill=(*(round(value * shade) for value in color), 255))
        head.alpha_composite(petal.rotate(index * 360 / petals, resample=Image.BICUBIC))
    ImageDraw.Draw(head).ellipse([big * (0.5 - heart_size)] * 2 + [big * (0.5 + heart_size)] * 2, fill=(*heart, 255))
    return head.resize((side, side), Image.LANCZOS)


def crown_with_head(image, side, *head):
    cell = Image.new("RGBA", (side, side))
    low = round(side * 0.74)
    cell.paste(fit_card(image, side, low), (0, side - low))
    cell.paste(paint_head(*head, side // 4), (0, 0))
    return cell


def find_texture(model, mark):
    return next(path for path in (MODELS / model).rglob("*.jpg") if mark in path.name)


def build_plants():
    half = CELL // 2
    read = lambda name: Image.open(CLUMPS / f"{name}.png")
    broad = [carve_lobes(leaf.rotate(180)) for leaf in cut_pieces(find_texture("island_tree_01", "leaves"), (0, 0, 0.85, 1), 4000)]
    toothed = cut_pieces(find_texture("nettle_plant", "diff"), (0, 0, 0.42, 1), 3500) + cut_pieces(find_texture("nettle_plant", "diff"), (0.34, 0.6, 0.62, 0.95), 3500)
    small = cut_pieces(find_texture("tree_small_02", "leaves"), (0, 0, 0.44, 1), 900)
    ferns = sorted(cut_pieces(find_texture("jacaranda_tree", "leaves"), (0, 0, 1, 1), 20000), key=lambda leaf: leaf.width)
    fir = find_texture("fir_sapling_medium", "twigs")
    sprigs = cut_pieces(fir, (0.18, 0.03, 0.98, 0.84), 5000)
    twigs = [neutralise(grow_twig(*look)) for look in ((broad, half, 1, 0.16, 0.86, 10, 12), (toothed, half, 2, 0.105, 0.8, 10, 9, 0.06), (broad, half, 3, 0.18, 0.84, 9, 10), (small, half, 4, 0.13, 0.85, 9, 9))]
    cards = [
        [(fit_card(read("lush"), half, half), 0, 0), (grow_far_trees(sprigs, twigs, half), 1, 0), (fit_card(read("dry"), half, half), 0, 1), (fit_card(read("clover"), half, half), 1, 1)],
        [(fit_card(read("nettle"), half, half), 0, 0), (crown_with_head(read("dandelion"), half, 22, 0.47, 0.11, (246, 200, 34), (226, 160, 20), 0.13), 1, 0), (crown_with_head(read("daisies"), half, 13, 0.47, 0.13, (244, 242, 232), (232, 178, 40), 0.13), 0, 1), (crown_with_head(read("violets"), half, 5, 0.46, 0.3, (168, 92, 208), (240, 214, 110), 0.07), 1, 1)],
        [(fit_card(ferns[-1].rotate(90, expand=True), half, half), 0, 0), (fit_card(ferns[-2].rotate(-90, expand=True), half, half), 1, 0), (fit_card(read("marigold"), half, half), 0, 1), (grow_twig(toothed, half, 5, 0.16, 0.9, 13, 13), 1, 1)],
        [(twig, index % 2, index // 2) for index, twig in enumerate(twigs)],
        [(grow_fir_branch(half, CELL, 1), 0, 0), (grow_fir_branch(half, CELL, 2), 1, 0)],
    ]
    sheet = Image.new("RGBA", (CELL * len(cards), CELL))
    for index, cells in enumerate(cards):
        layer = Image.new("RGBA", (CELL, CELL))
        for cell, column, row in cells:
            layer.paste(cell, (column * half, row * half))
        data = bleed_edges(np.asarray(layer, dtype=np.float32) / 255)
        sheet.paste(Image.fromarray((data * 255).astype(np.uint8), "RGBA"), (index * CELL, 0))
    return sheet


def build_ground():
    columns, rows = 4, math.ceil(len(SURFACES) / 4)
    colors, heights = Image.new("RGB", (columns * CELL, rows * CELL)), Image.new("L", (columns * CELL, rows * CELL))
    for index, (layer, (source, mean, broad, saturation)) in enumerate(SURFACES.items()):
        spot = (index % columns * CELL, index // columns * CELL)
        if layer in CARPETS:
            color, height = grow_carpet(index + 1, *CARPETS[layer])
            color = np.clip(color * (np.array(mean) / 255 / color.mean((0, 1))), 0, 1)
        else:
            color, height = level_surface(layer, source, mean, broad, saturation), level_height(layer, source)
        colors.paste(Image.fromarray((color * 255).astype(np.uint8)), spot)
        heights.paste(Image.fromarray((height * 255).astype(np.uint8)), spot)
    return colors, heights


colors, heights = build_ground()
plants = build_plants()
for profile, scale, height_scale, quality in ((("ultra", 1, 1, 76),) if IS_ULTRA else (("high", 1, 1, 76), ("light", 2, 4, 74))):
    folder = OUT / profile
    folder.mkdir(parents=True, exist_ok=True)
    for name, image, extra in (("ground", colors, {}), ("height", heights, {}), ("plants", plants, {"exact": True, "alpha_quality": 68 if profile == "light" else 70})):
        shrink = height_scale if name == "height" else scale
        image.resize((image.width // shrink, image.height // shrink), Image.LANCZOS if name != "plants" else Image.BOX).save(folder / f"{name}.webp", quality=quality - 14 * (name == "height"), method=6, **extra)
        print(profile, name, (folder / f"{name}.webp").stat().st_size // 1024, "KiB")
