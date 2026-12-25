"""Форми, з яких ліпиться істота: перерізи вздовж кривої та еліпсоїди. Відстані наближені, поверхня точна."""
import numpy as np


def turn(pitch: float = 0, yaw: float = 0, roll: float = 0) -> np.ndarray:
    """Градуси; pitch додатний — ніс донизу, yaw додатний — до +X, roll — навколо осі погляду."""
    p, y, r = np.radians([pitch, yaw, roll])
    around_x = np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]])
    around_y = np.array([[np.cos(y), 0, np.sin(y)], [0, 1, 0], [-np.sin(y), 0, np.cos(y)]])
    around_z = np.array([[np.cos(r), -np.sin(r), 0], [np.sin(r), np.cos(r), 0], [0, 0, 1]])
    return around_y @ around_x @ around_z


def ease_curve(rows: np.ndarray, steps: int) -> np.ndarray:
    """Плавна крива крізь усі станції (Кетмулл—Ром, відцентрований за довжиною)."""
    if len(rows) == 2:
        return rows[0] + (rows[1] - rows[0]) * np.linspace(0, 1, steps + 1)[:, None]
    gaps = np.sqrt(np.maximum(np.linalg.norm(np.diff(rows[:, :3], axis=0), axis=1), 1e-5))
    knots = np.concatenate([[0], np.cumsum(gaps)])
    slopes = np.empty_like(rows)
    chords = np.diff(rows, axis=0) / gaps[:, None]
    slopes[1:-1] = (chords[:-1] * gaps[1:, None] + chords[1:] * gaps[:-1, None]) / (gaps[1:] + gaps[:-1])[:, None]
    slopes[0], slopes[-1] = chords[0], chords[-1]
    curve = []
    for at in range(len(rows) - 1):
        t = np.linspace(0, 1, steps, endpoint=False)[:, None]
        h = knots[at + 1] - knots[at]
        curve.append(rows[at] * (2 * t**3 - 3 * t**2 + 1) + slopes[at] * h * (t**3 - 2 * t**2 + t) + rows[at + 1] * (3 * t**2 - 2 * t**3) + slopes[at + 1] * h * (t**3 - t**2))
    return np.concatenate([*curve, rows[-1:]])


class Loft:
    """Переріз тягнеться вздовж кривої. Станція: центр x y z, півширина, піввисота «спини», піввисота «живота», кістка."""

    def __init__(self, stations, caps=(1.0, 1.0), power=2.0, frame=None, origin=(0, 0, 0), steps=20):
        self.names = [row[6] for row in stations]
        self.frame, self.origin = frame, np.asarray(origin, float)
        self.power = power
        self.curve = ease_curve(np.array([row[:6] for row in stations], float), steps)
        self.curve[:, 3:] = np.maximum(self.curve[:, 3:], 1e-4)
        self.steps = steps
        flat = self.curve[:, 1:3]
        self.ways = np.gradient(flat, axis=0)
        self.ways /= np.maximum(np.linalg.norm(self.ways, axis=1, keepdims=True), 1e-9)
        self.caps = caps

    def _to_local(self, x, y, z):
        if self.frame is None:
            return x - self.origin[0], y - self.origin[1], z - self.origin[2]
        x, y, z = x - self.origin[0], y - self.origin[1], z - self.origin[2]
        f = self.frame
        return f[0, 0] * x + f[1, 0] * y + f[2, 0] * z, f[0, 1] * x + f[1, 1] * y + f[2, 1] * z, f[0, 2] * x + f[1, 2] * y + f[2, 2] * z

    def _find_place(self, y, z):
        """Найближче місце на кривій: дробовий номер і вихід за край."""
        best, where = np.full(np.broadcast(y, z).shape, np.inf), np.zeros(np.broadcast(y, z).shape)
        for at in range(len(self.curve) - 1):
            a, b = self.curve[at, 1:3], self.curve[at + 1, 1:3]
            edge = b - a
            t = np.clip(((y - a[0]) * edge[0] + (z - a[1]) * edge[1]) / max(edge @ edge, 1e-12), 0, 1)
            away = (y - a[0] - edge[0] * t) ** 2 + (z - a[1] - edge[1] * t) ** 2
            is_near = away < best
            best, where = np.where(is_near, away, best), np.where(is_near, at + t, where)
        return where

    def _read(self, column, where):
        return np.interp(where, np.arange(len(self.curve)), column)

    def distance(self, x, y, z):
        x, y, z = self._to_local(x, y, z)
        where = self._find_place(y, z)
        center = [self._read(self.curve[:, at], where) for at in range(6)]
        way = [self._read(self.ways[:, at], where) for at in range(2)]
        dy, dz = y - center[1], z - center[2]
        lift = dy * way[1] - dz * way[0]
        ahead = dy * way[0] + dz * way[1]
        wide = center[3]
        tall = np.where(lift > 0, center[4], center[5])
        cap = np.where(where < 1, self.caps[0], self.caps[1]) * np.minimum(wide, np.minimum(center[4], center[5]))
        cap = np.maximum(cap, 1e-4)
        side = np.abs(x - center[0])
        e = self.power
        near = ((side / wide) ** e + (np.abs(lift) / tall) ** e + (np.abs(ahead) / cap) ** e) ** (1 / e)
        steep = np.sqrt((side / wide**2) ** 2 + (lift / tall**2) ** 2 + (ahead / cap**2) ** 2)
        reach = np.minimum(np.minimum(wide, tall), cap)
        return np.where(near < 0.05, -reach, near * (near - 1) / np.maximum(steep, 1e-6))

    def share_bones(self, points, bones):
        x, y, z = self._to_local(*points.T)
        where = self._find_place(y, z) / self.steps
        shares = np.zeros((len(points), len(bones)))
        for at, name in enumerate(self.names):
            shares[:, bones.index(name)] += np.clip(1 - np.abs(where - at), 0, 1)
        return shares

    def bounds(self):
        reach = self.curve[:, 3:].max(axis=1, keepdims=True) * max(1, *self.caps)
        low, high = (self.curve[:, :3] - reach).min(0), (self.curve[:, :3] + reach).max(0)
        return place_box(low, high, self.frame, self.origin)


class Lump:
    """Еліпсоїд: м'яз, кістка, подушечка."""

    def __init__(self, center, radii, bone, frame=None):
        self.center, self.radii, self.bone, self.frame = np.asarray(center, float), np.asarray(radii, float), bone, frame

    def distance(self, x, y, z):
        x, y, z = x - self.center[0], y - self.center[1], z - self.center[2]
        if self.frame is not None:
            f = self.frame
            x, y, z = f[0, 0] * x + f[1, 0] * y + f[2, 0] * z, f[0, 1] * x + f[1, 1] * y + f[2, 1] * z, f[0, 2] * x + f[1, 2] * y + f[2, 2] * z
        r = self.radii
        near = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
        steep = np.sqrt((x / r[0] ** 2) ** 2 + (y / r[1] ** 2) ** 2 + (z / r[2] ** 2) ** 2)
        return np.where(near < 0.05, -r.min(), near * (near - 1) / np.maximum(steep, 1e-6))

    def share_bones(self, points, bones):
        shares = np.zeros((len(points), len(bones)))
        shares[:, bones.index(self.bone)] = 1
        return shares

    def bounds(self):
        return place_box(-self.radii, self.radii, self.frame, self.center)


def place_box(low, high, frame, origin):
    if frame is None:
        return low + origin, high + origin
    corners = np.array([[x, y, z] for x in (low[0], high[0]) for y in (low[1], high[1]) for z in (low[2], high[2])]) @ frame.T + origin
    return corners.min(0), corners.max(0)


def join(a, b, soft):
    if soft <= 0:
        return np.minimum(a, b)
    h = np.maximum(soft - np.abs(a - b), 0) / soft
    return np.minimum(a, b) - h * h * h * soft / 6


def carve(a, b, soft):
    return -join(-a, b, soft)
