"""Пасма для сайту: зачіска, брови, вії чи борода окремими файлами, три набори за відстанню."""
from pathlib import Path

import numpy as np

import lab_write  # відкриває шлях до binary_pack
from binary_pack import Steps, write_pack

SPOT_STEP = 5e-5
# Найбільше пасом, точок у пасмі й частка показу зі strand-detail.ts: для портрета, зблизька у грі та здалеку. Зайвих понад частку не пишемо.
SIZES = ("", "-light", "-far")
KEPT = {"hair": ((16000, 14, 1), (4000, 13, .2), (2500, 9, .12)), "beard": ((16000, 8, 1), (6000, 5, .4), (1600, 4, .1)), "brows": ((3000, 6, 1), (900, 4, .5), (480, 3, .3)), "lashes": ((600, 7, 1), (260, 5, .6))}
# Коротке бере густотою, а не згинами; кучері навпаки — без зайвих точок виток стає скалкою.
KEPT_STYLES = {**dict.fromkeys(("hair-crop", "hair-quiff", "hair-crest", "hair-ring"), ((16000, 8, 1), (8500, 5, .5), (2500, 4, .12))), "beard-short": ((17500, 7, 1), (7700, 3, .3), (2500, 3, .1)), "hair-ringlets": ((16000, 24, 1), (2600, 22, .14), (2000, 14, .12))}

# Здалеку волосина брови тонша за піксель і губить тон: у менших наборах кожна заступає стільки волосин, шейдер на корінь із цього її потовщує.
BROW_WEIGHT = 2.6


def find_whole(name: str, suffix: str, count: int) -> int:
    return round(count * BROW_WEIGHT) if suffix and name.startswith("brows") else count


def thin(values: np.ndarray, kept: int) -> np.ndarray:
    points = values.shape[1]
    at = np.linspace(0, points - 1, min(kept, points))
    low = np.floor(at).astype(int).clip(0, points - 2)
    return values[:, low] * (1 - at + low)[None, :, None] + values[:, low + 1] * (at - low)[None, :, None]


def find_steps(spots: np.ndarray) -> np.ndarray:
    """Дві точки в одному місці лишили б шейдер без напряму (NaN): нульовий крок стає найменшим униз."""
    steps = np.diff(spots, axis=1)
    steps[~steps.any(-1)] = (0, -1, 0)
    return steps


def write_strands(out: Path, name: str, strands: np.ndarray, seeds: np.ndarray) -> list[dict]:
    """strands — пасма × точки × (x, y, z, відкритість); порядок довільний, щоб перша частка вкривала все."""
    made = []
    for suffix, (most, points, share) in zip(SIZES, KEPT_STYLES.get(name, KEPT[name.split("-")[0]])):
        count = min(most, round(len(strands) * share))
        values = thin(strands[:count].astype(float), points)
        steps = np.round(values[..., :3] / SPOT_STEP).astype(np.int64)
        facts = {"spotStep": SPOT_STEP, "count": len(values), "points": values.shape[1], "whole": find_whole(name, suffix, len(strands))}
        made.append(write_pack(out / f"{name}{suffix}.bin", facts, {
            "roots": Steps(steps[:, 0], 3), "steps": Steps(find_steps(steps).reshape(-1, 3), 3),
            "open": np.round(np.clip(values[..., 3], 0, 1) * 255).astype(np.uint8).ravel(),
            "seeds": np.round(seeds[:count] * 255).clip(0, 255).astype(np.uint8).ravel(),
        }))
    return made


def find_lonely(roots: np.ndarray, base: np.ndarray) -> np.ndarray:
    """Волосини на чолі, що ростуть окремо від лінії росту: на голій шкірі вони виглядають намальованими рисками. base — корені повного набору, метри."""
    from scipy.spatial import cKDTree

    tree = cKDTree(base)
    dense = base[[len(near) >= 10 for near in tree.query_ball_point(base, .006)]]
    front = (roots[:, 2] > .045) & (roots[:, 1] > .775)
    return front & (cKDTree(dense).query(roots)[0] > .002)
