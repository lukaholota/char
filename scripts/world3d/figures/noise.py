"""Шум у просторі тіла: однаковий по обидва боки шва розкладки."""
import numpy as np


def find_turn(salt: int) -> np.ndarray:
    """Поворот ґратки: інакше її площини лягають уздовж плечей і скронь прямими смугами."""
    turn, _ = np.linalg.qr(np.random.default_rng(salt).normal(size=(3, 3)))
    return turn


def hash_cells(cells: np.ndarray, salt: int) -> np.ndarray:
    x, y, z = (cells[..., axis].astype(np.int64) for axis in range(3))
    mixed = (x * 374761393 + y * 668265263 + z * 1440662683 + salt * 1274126177) & 0xFFFFFFFF
    mixed = ((mixed ^ (mixed >> 13)) * 1274126177) & 0xFFFFFFFF
    mixed = ((mixed ^ (mixed >> 16)) * 2654435761) & 0xFFFFFFFF
    return ((mixed ^ (mixed >> 15)) & 0xFFFFFF) / 0xFFFFFF


def find_noise(spots: np.ndarray, size: float, salt: int = 0) -> np.ndarray:
    """Плавний шум 0…1 із плямами завбільшки size метрів."""
    at = spots @ find_turn(salt) / size
    cell = np.floor(at)
    share = at - cell
    share = share * share * share * (share * (share * 6 - 15) + 10)
    total = np.zeros(spots.shape[:-1])
    for corner in range(8):
        step = np.array([corner & 1, corner >> 1 & 1, corner >> 2 & 1])
        weight = np.prod(np.where(step, share, 1 - share), axis=-1)
        total += weight * hash_cells(cell + step, salt)
    return total


def find_clouds(spots: np.ndarray, size: float, octaves: int = 4, salt: int = 0) -> np.ndarray:
    total, amount, sum_amount = 0, 1.0, 0.0
    for octave in range(octaves):
        total = total + find_noise(spots, size / 2**octave, salt + octave * 17) * amount
        sum_amount += amount
        amount *= 0.55
    return total / sum_amount


def find_dots(spots: np.ndarray, size: float, salt: int = 0) -> tuple:
    """Відстань до найближчої випадкової точки (у частках size) та її власне випадкове число."""
    at = spots @ find_turn(salt) / size
    cell = np.floor(at)
    nearest = np.full(spots.shape[:-1], 9.0)
    kind = np.zeros(spots.shape[:-1])
    for step in np.ndindex(3, 3, 3):
        around = cell + np.array(step) - 1
        point = around + np.stack([hash_cells(around, salt + axis) for axis in range(3)], axis=-1)
        far = np.linalg.norm(at - point, axis=-1)
        closer = far < nearest
        nearest = np.where(closer, far, nearest)
        kind = np.where(closer, hash_cells(around, salt + 7), kind)
    return nearest, kind
