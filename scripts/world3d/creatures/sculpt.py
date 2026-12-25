"""Ліплення: список форм з плавними переходами → поле відстаней → сітка."""
import numpy as np

from shapes import carve, join


class Sculpt:
    """Форми з парною кісткою (`…​.L`) дзеркаляться на бік −X самі; side 1 чи −1 лишає форму лише лівій або правій половині."""

    def __init__(self, is_mirrored=True):
        self.steps, self.is_mirrored = [], is_mirrored

    def add(self, shape, soft=0.03, side=0):
        self.steps.append((shape, soft, False, side))
        return self

    def cut(self, shape, soft=0.01):
        self.steps.append((shape, soft, True, 0))
        return self

    def bounds(self):
        boxes = [shape.bounds() for shape, _, is_cut, _ in self.steps if not is_cut]
        low, high = np.min([b[0] for b in boxes], axis=0), np.max([b[1] for b in boxes], axis=0)
        side = max(high[0], -low[0])
        return np.array([-side, low[1], low[2]]), np.array([side, high[1], high[2]])

    def measure(self, points):
        x, y, z = points.T
        run = lambda half: self._run(np.full(len(points), 1.0), np.abs(x) if self.is_mirrored else x, y, z, None, half)
        return np.where(x < 0, run(-1), run(1)) if self.is_lopsided else run(1)

    @property
    def is_lopsided(self):
        return any(side for *_, side in self.steps)

    def _run(self, field, x, y, z, windows, half):
        for at, (shape, soft, is_cut, side) in enumerate(self.steps):
            window = (slice(None),) * field.ndim if windows is None else windows[at]
            if window is None or side == -half:
                continue
            place = (x, y, z) if windows is None else (x[window[0]], y[:, window[1]], z[:, :, window[2]])
            found = shape.distance(*place)
            low = shape.bounds()[0]
            if low[0] < soft + 0.01 and self._is_paired(shape):
                found = join(found, shape.distance(-place[0], place[1], place[2]), soft)
            field[window] = carve(field[window], found, soft) if is_cut else join(field[window], found, soft)
        return field

    @staticmethod
    def _is_paired(shape):
        names = getattr(shape, "names", None) or [getattr(shape, "bone", "")]
        return any(name.endswith(".L") for name in names)

    def fill(self, cell):
        """Поле симетричної істоти рахується для половини тіла й дзеркалиться."""
        low, high = self.bounds()
        low, high = low - 3 * cell, high + 3 * cell
        half = int(np.ceil(high[0] / cell)) + 1
        counts = np.ceil((high[1:] - low[1:]) / cell).astype(int) + 1
        x = (np.arange(0 if self.is_mirrored else 1 - half, half) * cell)[:, None, None]
        y = (low[1] + np.arange(counts[0]) * cell)[None, :, None]
        z = (low[2] + np.arange(counts[1]) * cell)[None, None, :]
        axes = (x.ravel(), y.ravel(), z.ravel())
        windows = []
        for shape, soft, *_ in self.steps:
            box = shape.bounds()
            spans = [np.searchsorted(axis, [box[0][k] - soft - 3 * cell, box[1][k] + soft + 3 * cell]) for k, axis in enumerate(axes)]
            windows.append(tuple(slice(a, b) for a, b in spans) if all(b > a for a, b in spans) else None)
        run = lambda half: self._run(np.full((len(x), *counts), 1.0, np.float64), x, y, z, windows, half)
        field = run(1)
        return np.concatenate([(run(-1) if self.is_lopsided else field)[:0:-1], field]) if self.is_mirrored else field, np.array([-(half - 1) * cell, low[1], low[2]])

    def mesh(self, cell):
        field, origin = self.fill(cell)
        spots, faces = net_surface(field)
        spots = spots * cell + origin
        spots = self.settle(spots, cell)
        return keep_main_body(spots, faces)

    def slope(self, points, step=0.0015):
        axes = np.eye(3) * step
        return np.stack([self.measure(points + axis) - self.measure(points - axis) for axis in axes], axis=1) / (2 * step)

    def settle(self, points, limit, rounds=2):
        """Вершини сідають точно на поверхню."""
        for _ in range(rounds):
            slope = self.slope(points)
            steep = np.maximum((slope**2).sum(1), 0.05)
            move = -(self.measure(points) / steep)[:, None] * slope
            long = np.linalg.norm(move, axis=1, keepdims=True)
            points = points + move * np.minimum(1, limit * 0.6 / np.maximum(long, 1e-9))
        return points

    def normals(self, points):
        slope = self.slope(points)
        return slope / np.maximum(np.linalg.norm(slope, axis=1, keepdims=True), 1e-9)

    def share_bones(self, points, bones, soft=0.02):
        """Вершина слухає кістки тих форм, на поверхні яких лежить."""
        total = np.zeros((len(points), len(bones)))
        mirrored = points * [-1, 1, 1]
        is_right = (points[:, 0] < 0) & self.is_mirrored
        swap = [bones.index(name[:-1] + "R") if name.endswith(".L") else at for at, name in enumerate(bones)]
        folded = np.where(is_right[:, None], mirrored, points)
        near, shares = [], []
        for shape, _, is_cut, side in self.steps:
            if is_cut:
                continue
            near.append(np.where(side == np.where(is_right, 1, -1), np.inf, shape.distance(*folded.T)))
            shares.append(shape.share_bones(folded, bones))
        near = np.array(near)
        pull = np.exp(-np.maximum(near - near.min(0), 0) / soft) + 1e-9
        for weight, share in zip(pull, shares):
            total += weight[:, None] * share
        total[is_right] = self._swap_sides(total[is_right], swap)
        return total / total.sum(1, keepdims=True)

    @staticmethod
    def _swap_sides(shares, swap):
        turned = np.zeros_like(shares)
        for at, target in enumerate(swap):
            turned[:, target] += shares[:, at]
        return turned


def net_surface(field):
    """Surface nets: одна вершина на клітинку, яку перетинає поверхня."""
    inside = field < 0
    shape = np.array(field.shape) - 1
    total, count = np.zeros((*shape, 3)), np.zeros(shape)
    for axis in range(3):
        a = np.moveaxis(field, axis, 0)
        first, second = a[:-1], a[1:]
        is_cross = (first < 0) != (second < 0)
        part = np.where(is_cross, first / np.where(is_cross, first - second, 1), 0)
        others = [k for k in range(3) if k != axis]
        for du in (0, 1):
            for dv in (0, 1):
                cut = (slice(None), slice(du, du + shape[others[0]]), slice(dv, dv + shape[others[1]]))
                cross, place = np.moveaxis(is_cross[cut], 0, axis), np.moveaxis(part[cut], 0, axis)
                count += cross
                total[..., axis] += place
                total[..., others[0]] += cross * du
                total[..., others[1]] += cross * dv
    used = count > 0
    numbers = np.full(shape, -1, np.int64)
    numbers[used] = np.arange(used.sum())
    cells = np.argwhere(used)
    spots = cells + total[used] / count[used][:, None]
    faces = []
    for axis in range(3):
        u, v = (axis + 1) % 3, (axis + 2) % 3
        a = np.moveaxis(inside, axis, 0)
        cross = np.argwhere(np.moveaxis(a[:-1] != a[1:], 0, axis))
        cross = cross[(cross[:, u] > 0) & (cross[:, v] > 0) & (cross[:, u] < shape[u]) & (cross[:, v] < shape[v])]
        corners = []
        for du, dv in ((1, 1), (0, 1), (0, 0), (1, 0)):
            cell = cross.copy()
            cell[:, u] -= du
            cell[:, v] -= dv
            corners.append(numbers[tuple(cell.T)])
        quad = np.stack(corners, 1)
        is_out = inside[tuple(cross.T)]
        quad = np.where(is_out[:, None], quad, quad[:, ::-1])
        quad = quad[(quad >= 0).all(1)]
        faces += [quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]]
    return spots, np.concatenate(faces)


def keep_main_body(spots, faces):
    """Крихти, відірвані від тіла, прибираються."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    edges = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]]])
    _, label = connected_components(coo_matrix((np.ones(len(edges)), edges.T), (len(spots),) * 2), directed=False)
    main = label == np.bincount(label).argmax()
    numbers = np.cumsum(main) - 1
    return spots[main], numbers[faces[main[faces[:, 0]]]]
