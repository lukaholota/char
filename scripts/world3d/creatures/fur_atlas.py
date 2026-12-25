"""Атлас пасом: чотири стовпці, намальовані волосинами. R — тон, G — глибина, B — номер волосини, A — покриття."""
import numpy as np
from PIL import Image

WIDE, TALL, COLUMNS = 256, 512, 4


def draw_hairs(rng, hairs, tips, thick, short, spread, waves):
    """Волосини сходяться в кілька гострих кінчиків; ближчі малюються пізніше."""
    tone, depth, mark, cover = (np.zeros((TALL, WIDE)) for _ in range(4))
    columns = np.arange(WIDE) + 0.5
    tip_at = np.sort(rng.uniform(0.16, 0.84, tips))
    tip_long = rng.uniform(short, 1.0, tips)
    tip_long[rng.integers(tips)] = 0.985
    for number in range(hairs):
        near = number / hairs
        clump = rng.integers(tips)
        root = np.clip(rng.normal(tip_at[clump], spread), 0.05, 0.95)
        end = tip_at[clump] + rng.normal(0, 0.035)
        long = tip_long[clump] * rng.uniform(0.72, 1.0) * (0.985 if near > 0.2 else 0.9)
        sway, phase = rng.normal(0, waves), rng.uniform(0, 6.28)
        rows = np.arange(int(long * TALL))
        t = rows / (long * TALL)
        middle = (root + (end - root) * t**1.35 + sway * np.sin(t * 3 + phase) * t * (1 - t * 0.6)) * WIDE
        half = thick * WIDE * rng.uniform(0.7, 1.3) * np.minimum(1, (1 - t) * 3.2) ** 0.8 * (0.75 + 0.25 * np.minimum(t * 6, 1))
        paint = np.clip(half[:, None] - np.abs(columns[None] - middle[:, None]) + 0.5, 0, 1) * np.minimum(1, half * 2 + 0.25)[:, None]
        shine = 0.5 + 0.5 * np.clip(1 - np.abs(columns[None] - middle[:, None]) / np.maximum(half[:, None], 0.4), 0, 1)
        hue = np.clip(rng.normal(0.5, 0.17), 0.05, 0.95)
        for layer, value in ((tone, hue * (0.72 + 0.28 * shine)), (depth, (0.3 + 0.7 * near) * (0.6 + 0.4 * shine) * np.minimum(1, 0.42 + t * 1.1)[:, None]), (mark, np.full((len(rows), 1), rng.random()))):
            layer[rows] = layer[rows] * (1 - paint) + value * paint
        cover[rows] = np.maximum(cover[rows], paint)
    return np.stack([tone, depth, mark, cover], 2)


def draw_feather(rng, ragged):
    """Перо: стрижень, скошені борідки, розриви по краю."""
    v, u = np.meshgrid((np.arange(TALL) + 0.5) / TALL, (np.arange(WIDE) + 0.5) / WIDE - 0.5, indexing="ij")
    outline = 0.46 * np.minimum(1, (v + 0.02) * 6) ** 0.6 * np.sqrt(np.clip(1 - np.clip((v - 0.62) / 0.375, 0, 1) ** 2.2, 0, 1))
    side = np.abs(u)
    along = v - side * 0.75
    comb = np.sin(along * 210 + np.sin(v * 9) * 1.5) * 0.5 + 0.5
    tears = np.zeros(TALL)
    for _ in range(ragged):
        at = rng.uniform(0.2, 0.95)
        tears += np.exp(-((np.arange(TALL) / TALL - at) / 0.012) ** 2) * rng.uniform(0.15, 0.6)
    cut = np.interp(np.clip(along, 0, 1).ravel(), np.arange(TALL) / TALL, tears).reshape(v.shape)
    edge = outline * (1 - cut * np.clip(side / 0.3, 0, 1)) * (0.97 + 0.03 * comb)
    cover = np.clip((edge - side) * WIDE * 0.8 + 0.5, 0, 1)
    shaft = np.clip(1 - side / (0.022 * (1.15 - v)), 0, 1)
    tone = 0.42 + 0.16 * comb + 0.12 * np.sin(along * 34 + 1) + shaft * 0.3
    depth = np.clip(0.55 + 0.45 * np.minimum(1, side * 9 + 0.15) - (side / 0.5) ** 2 * 0.2, 0, 1) * np.minimum(1, 0.5 + v) + shaft * 0.2
    return np.stack([np.clip(tone, 0, 1), np.clip(depth, 0, 1), np.clip(comb * 0.5 + 0.25, 0, 1), cover], 2)


def spread_colors(image, rounds=24):
    """Колір витікає за край покриття, щоб дрібні рівні текстури не темніли."""
    color, known = image[..., :3].copy(), image[..., 3] > 0.2
    color[~known] = 0
    weight = known.astype(float)
    for _ in range(rounds):
        total = sum(np.roll(color * weight[..., None], step, axis) for step in (-1, 1) for axis in (0, 1))
        near = sum(np.roll(weight, step, axis) for step in (-1, 1) for axis in (0, 1))
        fresh = (weight == 0) & (near > 0)
        color[fresh] = (total / np.maximum(near, 1e-6)[..., None])[fresh]
        weight[fresh] = 1
    color[weight == 0] = 0.5
    return np.dstack([color, image[..., 3]])


def paint_atlas(path):
    rng = np.random.default_rng(11)
    columns = [
        draw_hairs(rng, 210, 7, 0.0075, 0.72, 0.085, 0.03),
        draw_hairs(rng, 120, 9, 0.0062, 0.5, 0.075, 0.05),
        draw_hairs(rng, 300, 14, 0.0072, 0.82, 0.05, 0.015),
        draw_feather(rng, 7),
    ]
    image = np.concatenate([spread_colors(column) for column in columns], 1)
    path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((np.clip(image, 0, 1) * 255 + 0.5).astype(np.uint8), "RGBA").save(path, lossless=True, quality=100, method=6, exact=True)
