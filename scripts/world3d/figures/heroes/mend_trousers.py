"""python mend_trousers.py <public/world3d/figures/wear> <річ…> — штани заходять під пояс і зшиті посередині.

Верх закінчувався нижче пояса, а між штанинами лишалася щілина: крізь них було видно одяг зсередини.
"""
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from binary_pack import Steps, quantize, read_pack, write_pack
from mend_armhole import read_body
from mend_rims import WIDTHS, read_rows

TOP, BAND, DEEP = 1.058, 0.975, 0.02
BINS = 36
# Піднятий край лягає впритул до шкіри: далі від неї він проколює пояс, ближче — шкіра проколює його.
SNUG, CLOSE = 0.003, 0.002
SKIN_LOW, SKIN_HIGH, SKIN_STEP, ARMS = 0.9, 1.1, 0.008, 0.22
# Внутрішні боки штанин розходяться на кілька міліметрів вище паху: заводимо один за другий.
CROTCH, SLIT_LOW, SLIT_HIGH, OVERLAP = 0.935, 0.0019, 0.0046, 0.0008


def turn_by(spots):
    return np.arctan2(spots[:, 0], spots[:, 2] - DEEP)


def reach_out(spots):
    return np.hypot(spots[:, 0], spots[:, 2] - DEEP)


def read_girth(figures):
    """Радіус тулуба манекена за напрямом і висотою."""
    skin, faces = read_body(figures)[:2]
    corners = skin[faces]
    corners = corners[(np.abs(corners[:, :, 0]) < ARMS).all(1) & (corners[:, :, 1].max(1) > SKIN_LOW) & (corners[:, :, 1].min(1) < SKIN_HIGH)]
    points = np.einsum("tsk,tkd->tsd", np.random.default_rng(0).dirichlet([1, 1, 1], (len(corners), 24)), corners).reshape(-1, 3)
    rows = ((points[:, 1] - SKIN_LOW) / SKIN_STEP).astype(int)
    known = (points[:, 1] >= SKIN_LOW) & (points[:, 1] < SKIN_HIGH)
    girth = np.zeros((BINS, int((SKIN_HIGH - SKIN_LOW) / SKIN_STEP) + 1))
    ways = ((turn_by(points) + np.pi) / (2 * np.pi) * BINS).astype(int) % BINS
    np.maximum.at(girth, (ways[known], rows[known]), reach_out(points[known]))
    return girth


def find_girth(girth, turns, heights):
    way = (turns + np.pi) / (2 * np.pi) * BINS - 0.5
    row = np.clip((heights - SKIN_LOW) / SKIN_STEP - 0.5, 0, girth.shape[1] - 1.001)
    i, j = np.floor(way).astype(int), row.astype(int)
    u, v = way - i, row - j
    return sum(girth[(i + a) % BINS, j + b] * (u if a else 1 - u) * (v if b else 1 - v) for a in (0, 1) for b in (0, 1))


def read_waist(spots, faces):
    """Висота верхнього краю за напрямом довкола талії."""
    _, weld = np.unique(np.round(spots / 2e-4).astype(int), axis=0, return_inverse=True)
    corners = weld.reshape(-1)[faces]
    sides = np.sort(np.concatenate([corners[:, [0, 1]], corners[:, [1, 2]], corners[:, [2, 0]]]), 1)
    sides, uses = np.unique(sides, axis=0, return_counts=True)
    edge = np.isin(weld.reshape(-1), sides[uses == 1]) & (spots[:, 1] > BAND + 0.02)
    ways = ((turn_by(spots[edge]) + np.pi) / (2 * np.pi) * BINS).astype(int) % BINS
    known = np.unique(ways)
    lowest = np.array([spots[edge, 1][ways == way].min() for way in known])
    return (known + 0.5) / BINS * 2 * np.pi - np.pi, lowest


def raise_waist(spots, waist, girth):
    x, y, z = spots.T
    turns = turn_by(spots)
    top = np.interp(turns, *waist, period=2 * np.pi)
    height = np.where(y > BAND, np.maximum(np.minimum(BAND + (y - BAND) * (TOP - BAND) / (top - BAND), TOP), y), y)
    away = reach_out(spots)
    clear = away - find_girth(girth, turns, y)
    raised = np.clip((height - y) / 0.012, 0, 1)
    snug = find_girth(girth, turns, height) + np.clip(clear, CLOSE, SNUG)
    scale = 1 + raised * (snug - away) / np.maximum(away, 0.05)
    return np.stack([x * scale, height, DEEP + (z - DEEP) * scale], 1)


def close_slit(spots):
    x = spots[:, 0]
    inner = (spots[:, 1] > CROTCH) & (np.abs(x) >= SLIT_LOW) & (np.abs(x) < SLIT_HIGH)
    closed = spots.copy()
    closed[inner, 0] = -np.sign(x[inner]) * OVERLAP
    return closed


def mend(pack, waist, girth):
    facts, read = pack
    rows, spots, _ = read_rows(pack)
    rests = quantize(close_slit(raise_waist(spots, waist, girth)), facts["offsetStep"]).reshape(-1)
    arrays = {name: Steps(rests if name == "rests" else read(name), WIDTHS.get(name, 1)) for name, layout in facts["arrays"].items() if layout["type"] == "steps"}
    return {name: value for name, value in facts.items() if name != "arrays"}, {name: arrays[name] if name in arrays else read(name) for name in facts["arrays"]}


if __name__ == "__main__":
    wear = Path(sys.argv[1])
    girth = read_girth(wear.parent)
    for part in sys.argv[2:]:
        _, spots, faces = read_rows(read_pack(wear / f"{part}-0.bin"))
        waist = read_waist(spots, faces)
        for level in range(4):
            path = wear / f"{part}-{level}.bin"
            print(path.name, write_pack(path, *mend(read_pack(path), waist, girth))["bytes"], "байтів")
