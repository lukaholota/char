"""Пасма для сайту: зачіска, брови, вії чи борода окремими файлами, три набори за відстанню."""
from pathlib import Path

import numpy as np

import lab_write  # відкриває шлях до binary_pack
from binary_pack import Steps, write_pack

SPOT_STEP = 5e-5
# Скільки пасом і точок лишається у файлі: для портрета, зблизька у грі та здалеку. Частки показу — у strand-detail.ts.
SIZES = ("", "-light", "-far")
KEPT = {"hair": ((16000, 14), (7000, 9), (2500, 9)), "beard": ((16000, 8), (6000, 5), (1600, 4)), "brows": ((1600, 6), (800, 4), (480, 3)), "lashes": ((420, 7), (260, 5))}


def thin(values: np.ndarray, kept: int) -> np.ndarray:
    points = values.shape[1]
    at = np.linspace(0, points - 1, min(kept, points))
    low = np.floor(at).astype(int).clip(0, points - 2)
    return values[:, low] * (1 - at + low)[None, :, None] + values[:, low + 1] * (at - low)[None, :, None]


def write_strands(out: Path, name: str, strands: np.ndarray, seeds: np.ndarray) -> list[dict]:
    """strands — пасма × точки × (x, y, z, відкритість); порядок довільний, щоб перша частка вкривала все."""
    made = []
    for suffix, (count, points) in zip(SIZES, KEPT[name.split("-")[0]]):
        values = thin(strands[:count].astype(float), points)
        steps = np.round(values[..., :3] / SPOT_STEP).astype(np.int64)
        facts = {"spotStep": SPOT_STEP, "count": len(values), "points": values.shape[1], "whole": len(strands)}
        made.append(write_pack(out / f"{name}{suffix}.bin", facts, {
            "roots": Steps(steps[:, 0], 3), "steps": Steps(np.diff(steps, axis=1).reshape(-1, 3), 3),
            "open": np.round(np.clip(values[..., 3], 0, 1) * 255).astype(np.uint8).ravel(),
            "seeds": np.round(seeds[:count] * 255).clip(0, 255).astype(np.uint8).ravel(),
        }))
    return made
