"""Пензлі для забарвлення: переходи, плями, таблиці за кістками."""
import numpy as np


def fade(values, low, high):
    t = np.clip((values - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, share):
    return a * (1 - share) + b * share


def wander(points, rate, seed):
    """Плавні плями −1…1 без повтору."""
    rng = np.random.default_rng(seed)
    total = np.zeros(len(points))
    for octave, weight in ((1, 0.55), (2.1, 0.3), (4.3, 0.15)):
        ways = rng.normal(size=(7, 3))
        ways *= rate * octave / np.linalg.norm(ways, axis=1, keepdims=True)
        total += weight * np.sin(points @ ways.T + rng.uniform(0, 6.28, 7)).sum(1) / 2.6
    return np.clip(total, -1, 1)


def blend_table(table, shares, bones):
    """Значення для правої кістки — дзеркало лівої."""
    rows = []
    for name in bones:
        value = np.array(table[name[:-1] + "L" if name.endswith(".R") else name], float)
        rows.append(value * [-1, 1, 1] if name.endswith(".R") and value.ndim else value)
    return shares @ np.array(rows)
