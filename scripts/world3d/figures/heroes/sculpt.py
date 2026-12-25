"""Ліпить голову напівельфа-барда з базової голови Blender Studio (CC0)."""
from lab_write import *

def ease(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)

class Clay:
    def __init__(self, spots): self.v = spots.astype(np.float64).copy()
    def near(self, center, size, side=1):
        c = np.array(center) * [side, 1, 1]
        d = (((self.v - c) / np.array(size)) ** 2).sum(1)
        return np.clip(1 - d, 0, 1) ** 2
    def pull(self, center, size, move, sides=(1, -1)):
        shift = np.zeros_like(self.v)
        for s in sides: shift += self.near(center, size, s)[:, None] * np.array(move) * [s, 1, 1]
        self.v += shift
    def swell(self, center, size, scale, sides=(1, -1), pivot=None):
        shift = np.zeros_like(self.v)
        for s in sides:
            c = np.array(pivot or center) * [s, 1, 1]
            shift += self.near(center, size, s)[:, None] * (self.v - c) * (np.array(scale) - 1)
        self.v += shift
    def turn(self, center, size, angle, sides=(1, -1)):
        shift = np.zeros_like(self.v)
        for s in sides:
            c = np.array(center) * [s, 1, 1]; w = self.near(center, size, s) * angle * s
            d = self.v - c
            shift[:, 0] += d[:, 0] * (np.cos(w) - 1) - d[:, 1] * np.sin(w)
            shift[:, 1] += d[:, 0] * np.sin(w) + d[:, 1] * (np.cos(w) - 1)
        self.v += shift

EYE = (0.03229, 0.76669, 0.12584)
RADIUS = 0.01201

def shape_skull(c):
    v = c.v
    face = ease(-0.02, 0.05, v[:, 2]) * ease(0.628, 0.652, v[:, 1])
    taper = 0.085 * ease(0.735, 0.655, v[:, 1]) * face
    v[:, 0] *= 1 - taper
    v[:, 0] *= 1 - 0.035 * ease(0.77, 0.80, v[:, 1])
    neck = ease(0.66, 0.60, v[:, 1]) * ease(0.535, 0.575, v[:, 1])
    v[:, 0] *= 1 - 0.07 * neck
    v[:, 1] += 0.004 * ease(0.70, 0.64, v[:, 1]) * face * -1

def shape_planes(c):
    c.pull((0.060, 0.739, 0.088), (0.034, 0.025, 0.055), (0.0022, 0.0004, 0.0030))   # вилиця
    c.pull((0.056, 0.697, 0.085), (0.040, 0.040, 0.060), (-0.0032, 0, -0.0018))       # западина щоки
    c.pull((0.050, 0.655, 0.050), (0.034, 0.026, 0.055), (0.0034, -0.0014, 0.002))    # кут щелепи
    c.pull((0, 0.650, 0.139), (0.030, 0.022, 0.030), (0, -0.0018, 0.0040), (1,))      # підборіддя
    c.pull((0.0125, 0.651, 0.134), (0.017, 0.015, 0.022), (0.0018, -0.0008, 0.0014))
    c.pull((0.034, 0.7875, 0.139), (0.028, 0.012, 0.025), (0.0008, 0.0010, 0.0024))   # надбрівна дуга
    c.pull((0.059, 0.779, 0.112), (0.020, 0.020, 0.035), (0.0008, 0.0010, 0.0010))
    c.pull((0.068, 0.786, 0.080), (0.026, 0.032, 0.040), (-0.0020, 0, 0))             # скроня

def shape_nose(c):
    v = c.v
    w = ease(0.714, 0.722, v[:, 1]) * ease(0.775, 0.755, v[:, 1]) * ease(0.030, 0.019, np.abs(v[:, 0])) * ease(0.128, 0.142, v[:, 2])
    v[:, 0] *= 1 - 0.13 * w
    c.pull((0, 0.764, 0.150), (0.012, 0.020, 0.02), (0, 0, 0.0036), (1,))
    c.pull((0, 0.746, 0.163), (0.010, 0.013, 0.02), (0, 0, -0.0004), (1,))
    c.pull((0, 0.728, 0.168), (0.012, 0.0105, 0.014), (0, 0.0014, 0.0030), (1,))
    c.pull((0.0055, 0.748, 0.156), (0.0045, 0.02, 0.012), (-0.0006, 0, 0.0012))
    c.pull((0.0155, 0.7235, 0.149), (0.008, 0.008, 0.012), (-0.0012, 0.0012, -0.0004))

def shape_eyes(c):
    c.swell(EYE, (0.027, 0.021, 0.04), (1.15, 1.20, 1.10))
    c.turn(EYE, (0.027, 0.02, 0.05), 0.085)
    c.pull((0.0345, 0.7745, 0.139), (0.013, 0.0055, 0.014), (0, 0.0006, 0))
    c.pull((0.036, 0.7815, 0.134), (0.02, 0.006, 0.014), (0, 0, -0.0014))             # глибша складка повіки
    c.pull((0.033, 0.7520, 0.135), (0.017, 0.005, 0.014), (0, 0.0003, -0.0008))

def shape_mouth(c):
    c.swell((0, 0.6885, 0.150), (0.042, 0.022, 0.035), (0.96, 1.22, 1.0), (1,))
    c.pull((0, 0.6815, 0.153), (0.022, 0.0085, 0.018), (0, 0.0002, 0.0014), (1,))
    c.pull((0, 0.6720, 0.147), (0.026, 0.012, 0.022), (0, 0, 0.0006), (1,))
    c.pull((0.0060, 0.6955, 0.154), (0.0095, 0.0065, 0.014), (0, 0.0007, 0.0012))
    c.pull((0, 0.6985, 0.156), (0.0045, 0.005, 0.01), (0, -0.0006, -0.0002), (1,))
    c.pull((0.0270, 0.6885, 0.139), (0.017, 0.015, 0.024), (0.0004, 0.0019, -0.0006))

def find_ears(v):
    side = np.abs(v[:, 0]); y = (v[:, 1] - 0.745) / 0.05; z = (v[:, 2] - 0.025) / 0.05
    terms = np.stack([y ** i * z ** j for i in range(4) for j in range(4 - i)], 1)
    around = (side > 0.045) & (np.abs(y) < 1.5) & (np.abs(z) < 1.5) & ((np.abs(z) > 0.72) | (y > 0.85) | (y < -0.8))
    skull = terms @ np.linalg.lstsq(terms[around], side[around], rcond=None)[0]
    return ease(0.0025, 0.0085, side - skull) * (np.abs(y) < 1.2) * (np.abs(z) < 1.1)

def shape_ears(c):
    v = c.v; ear = find_ears(v); side = np.sign(v[:, 0])
    t = np.clip((v[:, 1] - 0.742) / 0.031, 0, 1.15); lift = t ** 2.0 * ear
    middle = 0.030 - 0.006 * t
    v[:, 2] += (middle - v[:, 2]) * 0.60 * t ** 2.3 * ear - 0.015 * lift
    v[:, 1] += 0.021 * lift
    v[:, 0] += side * 0.0085 * lift

def shape_neck(c):
    c.pull((0, 0.603, 0.075), (0.012, 0.018, 0.03), (0, 0, 0.0040), (1,))            # гортань
    for step in np.linspace(0, 1, 9):
        c.pull((0.058 - 0.046 * step, 0.655 - 0.098 * step, 0.020 + 0.045 * step), (0.013, 0.02, 0.025), (0.0009, 0, 0.0011))

def shape_man(c):
    c.pull((0.056, 0.676, 0.052), (0.030, 0.034, 0.045), (0.0050, -0.0015, 0.0012))   # кут щелепи
    c.pull((0.040, 0.655, 0.100), (0.030, 0.022, 0.045), (0.0026, -0.0010, 0.0008))   # край щелепи
    c.pull((0.017, 0.648, 0.143), (0.018, 0.016, 0.025), (0.0030, -0.0012, 0.0022))   # квадратніше підборіддя
    c.pull((0.026, 0.7855, 0.136), (0.026, 0.0095, 0.028), (0, -0.0010, 0.0032))      # надбрівна дуга
    c.pull((0.0, 0.784, 0.150), (0.014, 0.012, 0.025), (0, 0, 0.0016), (1,))
    c.pull((0.008, 0.755, 0.158), (0.010, 0.026, 0.022), (0.0013, 0, 0.0006))         # спинка носа
    c.pull((0.0, 0.752, 0.168), (0.012, 0.016, 0.022), (0, 0, 0.0014), (1,))          # легка горбинка
    c.pull((0.0, 0.605, 0.078), (0.016, 0.020, 0.030), (0, 0, 0.0042), (1,))          # кадик
    c.pull((0.050, 0.600, 0.020), (0.035, 0.055, 0.070), (0.0040, 0, 0))              # міцніша шия

def sculpt(v, ears=shape_ears):
    c = Clay(v)
    for step in (ears, shape_skull, shape_planes, shape_nose, shape_eyes, shape_mouth, shape_neck, shape_man): step(c)
    return c.v

def find_eyes():
    # Око росте разом із повіками: той самий масштаб у центрі ділянки.
    return [dict(center=[s * EYE[0], EYE[1], EYE[2] + 0.0002], radius=RADIUS * 1.125) for s in (1, -1)]

if __name__ == "__main__":
    v, q, _ = load("head2"); write(sculpt(v), q, find_eyes())
