"""Риси й види: кожна форма — різниця між ліпленням з новою рисою та зразковою головою.

    python head_morphs.py public/world3d/figures/head
"""
import json
import sys
from pathlib import Path

import numpy as np

from lab_write import CUT, LAB, load
from binary_pack import Steps, write_pack
from sculpt import EYE, Clay, ease, find_ears, find_eyes, sculpt

STEP = 4e-5
MID = (1,)


def ears_long(c):
    v = c.v; ear = find_ears(v); side = np.sign(v[:, 0])
    t = np.clip((v[:, 1] - 0.744) / 0.050, 0, 1.2) ** 1.5 * ear
    v[:, 1] += 0.030 * t; v[:, 2] -= 0.024 * t; v[:, 0] += side * 0.011 * t
    v[:, 2] += (0.010 - v[:, 2]) * 0.22 * t


def ears_big(c):
    v = c.v; ear = find_ears(v)[:, None]; side = np.sign(v[:, 0])[:, None]
    root = np.concatenate([side * 0.066, np.full_like(side, 0.742), np.full_like(side, 0.040)], 1)
    c.v = v + (v - root) * 0.38 * ear + np.concatenate([side * 0.006, side * 0, side * 0], 1) * ear


def female(c):
    c.pull((0.052, 0.672, 0.055), (0.036, 0.044, 0.062), (-0.0068, 0.0030, 0.0))
    c.pull((0.040, 0.655, 0.100), (0.034, 0.028, 0.055), (-0.0040, 0.0018, -0.0004))
    c.pull((0.017, 0.648, 0.143), (0.022, 0.020, 0.030), (-0.0036, 0.0014, -0.0020))
    c.pull((0.028, 0.7875, 0.137), (0.030, 0.014, 0.030), (0, 0.0020, -0.0042))
    c.pull((0, 0.784, 0.150), (0.016, 0.016, 0.028), (0, 0, -0.0026), MID)
    c.pull((0, 0.815, 0.140), (0.055, 0.035, 0.04), (0, 0, 0.0016), MID)
    c.swell((0, 0.735, 0.158), (0.022, 0.034, 0.030), (0.86, 1.0, 0.95), MID, pivot=(0, 0.740, 0.142))
    c.pull((0, 0.728, 0.168), (0.012, 0.012, 0.016), (0, 0.0014, -0.0006), MID)
    c.swell((0, 0.6900, 0.150), (0.034, 0.017, 0.030), (0.95, 1.26, 1.05), MID)
    c.pull((0, 0.6890, 0.153), (0.018, 0.0095, 0.018), (0, 0, 0.0018), MID)
    c.swell(EYE, (0.030, 0.022, 0.04), (1.06, 1.10, 1.03))
    c.pull((0.046, 0.7215, 0.110), (0.032, 0.030, 0.050), (0.0014, 0.0008, 0.0026))
    c.pull((0, 0.605, 0.078), (0.018, 0.024, 0.034), (0, 0, -0.0076), MID)
    neck = ease(0.665, 0.615, c.v[:, 1]) * ease(0.535, 0.575, c.v[:, 1])
    c.v[:, 0] *= 1 - 0.13 * neck
    c.v[:, 2] += (0.012 - c.v[:, 2]) * 0.09 * neck


def old(c):
    c.pull((0.056, 0.700, 0.088), (0.036, 0.034, 0.055), (-0.0040, 0, -0.0034))
    c.pull((0.068, 0.786, 0.080), (0.030, 0.034, 0.045), (-0.0036, 0, -0.0008))
    c.pull((0.041, 0.660, 0.108), (0.020, 0.018, 0.030), (0.0026, -0.0040, 0.0016))
    c.pull((0.031, 0.7125, 0.137), (0.0085, 0.022, 0.018), (0.0004, 0, 0.0020))
    c.pull((0.0235, 0.7110, 0.142), (0.0060, 0.020, 0.016), (0, 0, -0.0022))
    c.pull((0.033, 0.7490, 0.135), (0.017, 0.0060, 0.014), (0, -0.0008, 0.0018))
    c.pull((0.034, 0.7425, 0.133), (0.018, 0.0050, 0.014), (0, 0, -0.0016))
    c.pull((0.040, 0.7800, 0.133), (0.017, 0.0075, 0.018), (0, -0.0022, 0.0008))
    c.pull((0, 0.7255, 0.167), (0.013, 0.013, 0.018), (0, -0.0024, 0.0012), MID)
    c.swell((0, 0.6895, 0.150), (0.034, 0.014, 0.030), (1.0, 0.80, 0.97), MID)
    c.pull((0.0265, 0.6890, 0.139), (0.012, 0.012, 0.020), (0, -0.0020, -0.0008))
    ear = find_ears(c.v); c.v[:, 1] -= 0.004 * ear * ease(0.745, 0.715, c.v[:, 1])


def jaw_wide(c, by=0.105):
    """Щелепа ширшає вся разом, а не окремими горбами: край лишається чистою лінією."""
    v = c.v
    low = ease(0.722, 0.668, v[:, 1]) * ease(0.600, 0.645, v[:, 1]) * ease(-0.030, 0.030, v[:, 2])
    v[:, 0] *= 1 + by * low * (1 - 0.45 * ease(0.120, 0.150, v[:, 2]))
    c.pull((0.052, 0.660, 0.060), (0.040, 0.034, 0.066), (0.0016, -0.0034, 0.0010))


def jaw_narrow(c):
    v = c.v
    low = ease(0.728, 0.660, v[:, 1]) * ease(0.600, 0.645, v[:, 1]) * ease(-0.030, 0.030, v[:, 2])
    v[:, 0] *= 1 - 0.120 * low
    c.pull((0.050, 0.655, 0.050), (0.036, 0.030, 0.060), (-0.0010, 0.0050, 0.0010))


def chin_long(c):
    low = ease(0.690, 0.645, c.v[:, 1]) * ease(0.030, 0.090, c.v[:, 2]) * ease(0.605, 0.640, c.v[:, 1])
    c.v[:, 1] -= 0.0090 * low; c.v[:, 2] += 0.0028 * low


def cheeks_full(c):
    c.pull((0.050, 0.705, 0.100), (0.040, 0.044, 0.066), (0.0066, -0.0008, 0.0050))
    c.pull((0.044, 0.664, 0.098), (0.036, 0.030, 0.052), (0.0040, -0.0022, 0.0018))
    c.pull((0, 0.640, 0.110), (0.040, 0.018, 0.046), (0, -0.0040, 0.0014), MID)


def cheekbones(c):
    c.pull((0.060, 0.741, 0.088), (0.044, 0.026, 0.066), (0.0036, 0.0012, 0.0036))
    c.pull((0.055, 0.700, 0.090), (0.040, 0.032, 0.060), (-0.0030, 0, -0.0020))


def brow_heavy(c):
    c.pull((0.026, 0.7875, 0.140), (0.032, 0.0135, 0.028), (0.0006, -0.0022, 0.0066))
    c.pull((0, 0.785, 0.150), (0.018, 0.014, 0.026), (0, 0.0006, 0.0030), MID)
    c.pull((0, 0.768, 0.150), (0.017, 0.015, 0.026), (0, 0, 0.0040), MID)
    c.pull((0, 0.812, 0.140), (0.060, 0.024, 0.040), (0, 0, -0.0024), MID)


def nose_long(c):
    c.swell((0, 0.733, 0.160), (0.024, 0.034, 0.034), (1.0, 1.10, 1.34), MID, pivot=(0, 0.752, 0.144))
    c.pull((0, 0.727, 0.168), (0.013, 0.012, 0.018), (0, -0.0016, 0.0016), MID)


def nose_wide(c):
    c.swell((0, 0.728, 0.155), (0.027, 0.020, 0.030), (1.42, 1.02, 1.04), MID, pivot=(0, 0.728, 0.146))
    c.pull((0, 0.729, 0.168), (0.014, 0.010, 0.016), (0, 0, 0.0014), MID)


def nose_hook(c):
    c.pull((0, 0.752, 0.166), (0.012, 0.017, 0.022), (0, 0, 0.0060), MID)
    c.pull((0, 0.7265, 0.168), (0.012, 0.011, 0.016), (0, -0.0034, -0.0004), MID)


def nose_up(c):
    c.pull((0, 0.750, 0.164), (0.013, 0.018, 0.022), (0, 0, -0.0040), MID)
    c.pull((0, 0.7270, 0.168), (0.014, 0.013, 0.018), (0, 0.0046, 0.0004), MID)


def eyes_big(c):
    c.swell(EYE, (0.034, 0.027, 0.05), (1.17, 1.24, 1.10))


def eyes_tilt(c):
    c.turn(EYE, (0.030, 0.024, 0.05), 0.20)
    c.pull((0.043, 0.788, 0.128), (0.022, 0.014, 0.028), (0.0006, 0.0036, 0))


def lips_full(c):
    c.swell((0, 0.6900, 0.150), (0.036, 0.018, 0.030), (1.02, 1.36, 1.06), MID)
    c.pull((0, 0.6885, 0.153), (0.021, 0.011, 0.018), (0, 0, 0.0024), MID)


def mouth_wide(c):
    c.swell((0, 0.6940, 0.146), (0.046, 0.020, 0.036), (1.17, 1.0, 1.0), MID)


def smile(c):
    c.pull((0.0265, 0.6900, 0.139), (0.017, 0.013, 0.024), (0.0022, 0.0034, -0.0012))
    c.pull((0.040, 0.7110, 0.128), (0.024, 0.020, 0.032), (0.0010, 0.0022, 0.0028))
    c.pull((0.033, 0.7520, 0.135), (0.018, 0.0050, 0.014), (0, 0.0012, 0.0006))


def dwarf(c):
    v = c.v; face = ease(0.0, 0.06, v[:, 2])
    v[:, 0] *= 1 + 0.095 * ease(0.60, 0.68, v[:, 1]) * ease(0.86, 0.78, v[:, 1])
    v[:, 1] += (0.735 - v[:, 1]) * 0.045 * face * ease(0.61, 0.65, v[:, 1])
    brow_heavy(c); nose_wide(c); jaw_wide(c)
    c.swell((0, 0.729, 0.160), (0.024, 0.021, 0.032), (1.14, 1.08, 1.26), MID, pivot=(0, 0.733, 0.143))
    c.pull((0, 0.754, 0.162), (0.013, 0.014, 0.022), (0, 0, 0.0036), MID)
    c.pull((0.044, 0.732, 0.115), (0.030, 0.022, 0.045), (0.0026, 0.0006, 0.0052))
    c.swell(EYE, (0.030, 0.022, 0.04), (0.94, 0.92, 0.98))
    neck = ease(0.665, 0.62, v[:, 1]) * ease(0.535, 0.575, v[:, 1]); c.v[:, 0] *= 1 + 0.12 * neck


def gnome(c):
    v = c.v
    v[:, 0] *= 1 + 0.060 * ease(0.74, 0.80, v[:, 1])
    v[:, 0] *= 1 - 0.085 * ease(0.70, 0.645, v[:, 1]) * ease(-0.01, 0.06, v[:, 2])
    c.pull((0, 0.818, 0.135), (0.075, 0.045, 0.060), (0, 0.0026, 0.0060), MID)
    c.swell((0, 0.731, 0.160), (0.024, 0.032, 0.036), (1.34, 1.14, 1.72), MID, pivot=(0, 0.748, 0.146))
    c.pull((0, 0.726, 0.178), (0.018, 0.016, 0.024), (0, -0.0006, 0.0036), MID)
    c.swell((0, 0.7265, 0.172), (0.022, 0.016, 0.026), (1.22, 1.12, 1.05), MID)
    c.pull((0.045, 0.731, 0.116), (0.030, 0.023, 0.046), (0.0026, 0.0020, 0.0060))
    c.pull((0.050, 0.700, 0.095), (0.026, 0.024, 0.045), (-0.0030, 0, -0.0030))
    eyes_big(c); ears_big(c)
    c.pull((0.040, 0.7905, 0.133), (0.024, 0.014, 0.028), (0.0006, 0.0034, 0.0006))
    c.pull((0, 0.650, 0.143), (0.020, 0.020, 0.030), (0, 0.0014, 0.0048), MID)


def halfling(c):
    v = c.v
    v[:, 1] += (0.735 - v[:, 1]) * 0.040 * ease(0.0, 0.06, v[:, 2]) * ease(0.61, 0.65, v[:, 1])
    cheeks_full(c)
    c.pull((0.043, 0.727, 0.120), (0.026, 0.020, 0.040), (0.0010, 0.0010, 0.0036))
    nose_up(c); c.swell((0, 0.729, 0.160), (0.020, 0.018, 0.028), (1.16, 1.0, 0.98), MID, pivot=(0, 0.735, 0.146))
    c.swell(EYE, (0.031, 0.024, 0.045), (1.08, 1.11, 1.04))
    c.pull((0.028, 0.7875, 0.138), (0.030, 0.014, 0.030), (0, 0.0012, -0.0028))
    c.pull((0.054, 0.668, 0.056), (0.036, 0.040, 0.060), (-0.0030, 0.0020, 0))


def orc(c):
    v = c.v
    v[:, 2] -= 0.0110 * ease(0.795, 0.865, v[:, 1]) * ease(0.04, 0.12, v[:, 2])
    brow_heavy(c); jaw_wide(c, 0.21)
    c.pull((0, 0.787, 0.148), (0.050, 0.014, 0.034), (0, 0, 0.0018), MID)
    c.pull((0, 0.747, 0.163), (0.015, 0.018, 0.026), (0, 0, -0.0050), MID)
    c.swell((0, 0.7265, 0.155), (0.034, 0.021, 0.034), (1.62, 1.04, 0.82), MID, pivot=(0, 0.7265, 0.144))
    c.pull((0, 0.7275, 0.166), (0.020, 0.012, 0.020), (0, 0.0036, -0.0016), MID)
    forward = ease(0.712, 0.672, v[:, 1]) * ease(0.590, 0.650, v[:, 1]) * ease(0.02, 0.12, v[:, 2])
    v[:, 2] += 0.0088 * forward; v[:, 1] -= 0.0042 * forward
    c.swell((0, 0.6930, 0.150), (0.050, 0.022, 0.040), (1.24, 1.18, 1.0), MID)
    c.pull((0, 0.6840, 0.158), (0.030, 0.011, 0.022), (0, 0.0012, 0.0030), MID)
    c.swell(EYE, (0.030, 0.022, 0.04), (0.95, 0.90, 0.98))
    c.pull((0.060, 0.739, 0.090), (0.046, 0.032, 0.066), (0.0030, 0, 0.0030))
    neck = ease(0.67, 0.63, v[:, 1]) * ease(0.535, 0.575, v[:, 1]); v[:, 0] *= 1 + 0.17 * neck


def tiefling(c):
    cheekbones(c)
    c.v[:, 0] *= 1 - 0.060 * ease(0.700, 0.645, c.v[:, 1]) * ease(0.0, 0.06, c.v[:, 2])
    c.pull((0, 0.649, 0.143), (0.015, 0.018, 0.026), (0, -0.0040, 0.0040), MID)
    c.pull((0.015, 0.7865, 0.146), (0.016, 0.009, 0.022), (0, -0.0016, 0.0044))
    c.pull((0.046, 0.7930, 0.126), (0.022, 0.012, 0.030), (0.0012, 0.0052, 0.0040))
    eyes_tilt(c)
    c.pull((0, 0.752, 0.166), (0.010, 0.018, 0.020), (0, 0, 0.0026), MID)
    c.pull((0.042, 0.835, 0.095), (0.026, 0.030, 0.045), (0.0010, 0.0024, 0.0040))


SHAPES = dict(ears_long=ears_long, ears_big=ears_big, female=female, old=old, jaw_wide=jaw_wide, jaw_narrow=jaw_narrow, chin_long=chin_long, cheeks_full=cheeks_full, cheekbones=cheekbones,
              brow_heavy=brow_heavy, nose_long=nose_long, nose_wide=nose_wide, nose_hook=nose_hook, nose_up=nose_up, eyes_big=eyes_big, eyes_tilt=eyes_tilt,
              lips_full=lips_full, mouth_wide=mouth_wide, smile=smile, dwarf=dwarf, gnome=gnome, halfling=halfling, orc=orc, tiefling=tiefling)
# повзунок на повну має змінювати людину так, щоб це було видно з двох метрів
STRONGER = dict(dwarf=1.45, gnome=1.35, female=1.35, old=1.7, jaw_wide=1.75, jaw_narrow=1.4, chin_long=1.75, cheeks_full=1.75, cheekbones=1.35, brow_heavy=1.5, nose_long=1.75, nose_wide=1.6, nose_hook=1.75, nose_up=1.65, eyes_big=1.25, lips_full=1.45, mouth_wide=1.4)


def spread_ball(center, radius, count=400):
    at = np.arange(count) + 0.5; y = 1 - 2 * at / count; turn = np.pi * (1 + 5 ** 0.5) * at; r = np.sqrt(1 - y * y)
    return np.array(center) + np.stack([r * np.cos(turn), y, r * np.sin(turn)], 1) * radius


def move_head(plain, shape):
    """Очі ліпляться разом зі шкірою як кулі точок, тож повіки лишаються на місці; решту відсуваємо від ока."""
    eyes = find_eyes(); balls = [spread_ball(e["center"], e["radius"]) for e in eyes]
    c = Clay(np.concatenate([plain, *balls])); shape(c)
    v = c.v[:len(plain)].copy(); moves = []
    for at, eye in enumerate(eyes):
        ball = c.v[len(plain) + at * 400:][:400]; center = ball.mean(0); radius = np.linalg.norm(ball - center, axis=1).mean()
        gap = np.linalg.norm(plain - eye["center"], axis=1) - eye["radius"]
        near = (gap < 0.006) & (gap > -0.001)
        way = v[near] - center; far = np.linalg.norm(way, axis=1); need = radius + np.minimum(gap[near], 0.0009)
        v[near] += way / far[:, None] * np.maximum(need - far, 0)[:, None]
        moves.append([round(float(x), 6) for x in (*(center - eye["center"]), radius - eye["radius"])])
    return v - plain, moves


def collect_shapes():
    raw = load("head2")[0]; plain = sculpt(raw)
    made = {"ears_round": (sculpt(raw, ears=lambda c: None) - plain, [[0, 0, 0, 0]] * 2)}
    for name, shape in SHAPES.items():
        by = STRONGER.get(name, 1); moves, eyes = move_head(plain, shape)
        made[name] = (moves * by, [[round(x * by, 6) for x in eye] for eye in eyes])
    return plain, made


if __name__ == "__main__":
    out = Path(sys.argv[1])
    corners = np.fromfile(LAB / "lab-corners.bin", "<u4")
    plain, shapes = collect_shapes()
    for level in range(4):
        keep = np.fromfile(CUT / f"head-lod{level}-keep.bin", "<u4")
        used = np.unique(corners[keep])
        ids, rows, facts, at = [], [], {}, 0
        for name, (moves, _) in shapes.items():
            steps = np.round(moves[used] / STEP).astype(int); moved = np.flatnonzero(np.abs(steps).max(1))
            ids.append(moved); rows.append(steps[moved]); facts[name] = [at, len(moved)]; at += len(moved)
        made = write_pack(out / f"human-morphs-{level}.bin", {"step": STEP, "morphs": facts, "eyes": {name: eyes for name, (_, eyes) in shapes.items() if np.any(eyes)}}, {"ids": Steps(np.concatenate(ids)), "moves": Steps(np.concatenate(rows), 3)})
        print(made["file"], round(made["bytes"] / 1024), "KiB")
