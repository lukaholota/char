"""Риси й види: кожна форма — різниця між ліпленням з новою рисою та зразковою головою.

    python head_morphs.py public/world3d/figures/head
"""
import json
import sys
from pathlib import Path

import numpy as np

from lab_write import CUT, LAB, load
from binary_pack import Steps, write_pack
from sculpt import EYE, FACES, SLIDERS, Clay, draw_tip, ease, find_ears, find_eyes, move_eyes, move_face, sculpt

STEP = 4e-5
MID = (1,)


def ears_long(c):
    draw_tip(c, (0.7805, 0.0200), (0.0040, 0.0215, -0.0185), 0.048)


def ears_big(c):
    v = c.v; ear = find_ears(v)[:, None]; side = np.sign(v[:, 0])[:, None]
    root = np.concatenate([side * 0.066, np.full_like(side, 0.742), np.full_like(side, 0.040)], 1)
    c.v = v + (v - root) * 0.38 * ear + np.concatenate([side * 0.006, side * 0, side * 0], 1) * ear


def female(c):
    """Жіночність голови — шия без кадика; риси обличчя обирає сама людина."""
    c.pull((0, 0.6054, 0.078), (0.018, 0.024, 0.034), (0, 0, -0.0040), MID)
    neck = ease(0.672, 0.620, c.v[:, 1]) * ease(0.535, 0.575, c.v[:, 1])
    c.v[:, 0] *= 1 - 0.19 * neck
    c.v[:, 2] += (0.012 - c.v[:, 2]) * 0.06 * neck


def old(c):
    c.pull((0.056, 0.7020, 0.088), (0.036, 0.034, 0.055), (-0.0040, 0, -0.0034))
    c.pull((0.068, 0.7925, 0.08), (0.030, 0.034, 0.045), (-0.0036, 0, -0.0008))
    c.pull((0.041, 0.6640, 0.108), (0.020, 0.018, 0.030), (0.0026, -0.0040, 0.0016))
    c.pull((0.031, 0.7124, 0.137), (0.0085, 0.022, 0.018), (0.0004, 0, 0.0020))
    c.pull((0.0235, 0.7112, 0.142), (0.0060, 0.020, 0.016), (0, 0, -0.0022))
    c.pull((0.033, 0.7531, 0.135), (0.017, 0.0060, 0.014), (0, -0.0008, 0.0018))
    c.pull((0.034, 0.7469, 0.133), (0.018, 0.0050, 0.014), (0, 0, -0.0016))
    c.pull((0.04, 0.7841, 0.133), (0.017, 0.0075, 0.018), (0, -0.0022, 0.0008))
    c.pull((0, 0.7298, 0.17), (0.013, 0.013, 0.018), (0, -0.0024, 0.0012), MID)
    c.swell((0, 0.6935, 0.15), (0.034, 0.014, 0.030), (1.0, 0.80, 0.97), MID)
    c.pull((0.0265, 0.6930, 0.139), (0.012, 0.012, 0.020), (0, -0.0020, -0.0008))
    ear = find_ears(c.v); c.v[:, 1] -= 0.004 * ear * ease(0.745, 0.715, c.v[:, 1])


def crease(c, points, deep, wide=0.0052, sides=(1, -1)):
    """Суцільна борозна вздовж ламаної: глибина однакова по всій лінії."""
    for side in sides:
        line = np.array(points) * [side, 1, 1]; near = np.zeros(len(c.v))
        for start, end in zip(line, line[1:]):
            way = end - start
            along = np.clip((c.v[:, :2] - start[:2]) @ way[:2] / (way[:2] @ way[:2]), 0, 1)
            off = c.v - (start + along[:, None] * way)
            near = np.maximum(near, np.clip(1 - (off[:, 0] ** 2 + off[:, 1] ** 2) / wide ** 2, 0, 1) ** 2 * np.clip(1 - (off[:, 2] / 0.035) ** 2, 0, 1))
        c.v[:, 2] -= deep * near


def ancient(c):
    """Глибока старість понад old: складки чола, навислі повіки, мішки, запалий рот, брилі й зоб."""
    for y, deep in ((0.8120, 0.0050), (0.8290, 0.0055), (0.8460, 0.0045)):
        crease(c, ((0, y + 0.002, 0.146), (0.026, y - 0.001, 0.142), (0.052, y + 0.001, 0.120)), deep * 0.8, 0.0058)
        c.pull((0, y - 0.0085, 0.145), (0.062, 0.0075, 0.060), (0, -0.0010, 0.0026), MID)
    crease(c, ((0.0075, 0.7840, 0.150), (0.0095, 0.8060, 0.148)), 0.0042, 0.0040)
    c.pull((0.040, 0.7940, 0.135), (0.030, 0.014, 0.030), (0, -0.0040, 0.0040))
    c.pull((0.046, 0.7755, 0.133), (0.024, 0.012, 0.024), (0.0004, -0.0070, 0.0026))
    c.pull((0.032, 0.7500, 0.136), (0.022, 0.0095, 0.022), (0, -0.0034, 0.0056))
    crease(c, ((0.016, 0.7470, 0.140), (0.032, 0.7385, 0.138), (0.052, 0.7455, 0.120)), 0.0045)
    for start, end in (((0.056, 0.7680, 0.115), (0.070, 0.7780, 0.094)), ((0.057, 0.7610, 0.115), (0.073, 0.7610, 0.092)), ((0.056, 0.7540, 0.115), (0.069, 0.7430, 0.094))):
        crease(c, (start, end), 0.0036, 0.0036)
    crease(c, ((0.0175, 0.7290, 0.150), (0.0300, 0.7090, 0.142), (0.0385, 0.6920, 0.130)), 0.0062, 0.0080)
    c.pull((0.045, 0.7160, 0.125), (0.018, 0.026, 0.040), (0.0030, -0.0040, 0.0040))
    c.pull((0.060, 0.7080, 0.095), (0.026, 0.026, 0.050), (-0.0060, -0.0020, -0.0040))
    c.pull((0.042, 0.6640, 0.100), (0.036, 0.032, 0.054), (0.0040, -0.0085, 0.0030))
    crease(c, ((0.022, 0.6860, 0.140), (0.0245, 0.6680, 0.136)), 0.0042, 0.0062)
    c.pull((0, 0.6950, 0.150), (0.030, 0.016, 0.028), (0, 0, -0.0085), MID)
    for x in (0.0055, 0.0145):
        crease(c, ((x, 0.7130, 0.152), (x * 1.15, 0.7020, 0.150)), 0.0030, 0.0028)
        crease(c, ((x, 0.6850, 0.148), (x * 1.15, 0.6750, 0.140)), 0.0030, 0.0028)
    c.pull((0, 0.6540, 0.135), (0.032, 0.026, 0.040), (0, 0.0015, 0.0020), MID)
    c.swell((0, 0.7310, 0.160), (0.030, 0.024, 0.034), (1.26, 1.10, 1.08), MID)
    c.pull((0, 0.7290, 0.171), (0.016, 0.016, 0.022), (0, -0.0075, 0.0010), MID)
    c.pull((0, 0.6300, 0.092), (0.028, 0.040, 0.052), (0, -0.0100, 0.0180), MID)
    c.pull((0.019, 0.6150, 0.072), (0.0085, 0.045, 0.036), (0.0010, 0, 0.0050))
    ear = find_ears(c.v); c.v[:, 1] -= 0.014 * ear * ease(0.752, 0.712, c.v[:, 1])


def fat(c):
    """Ожиріння: кругле друге підборіддя під першим, брилі, щоки й товста шия."""
    c.pull((0, 0.6320, 0.092), (0.066, 0.034, 0.072), (0, -0.0060, 0.0250), MID)
    crease(c, ((0, 0.6500, 0.135), (0.022, 0.6530, 0.126), (0.040, 0.6620, 0.104)), 0.0050, 0.0095)
    c.pull((0.046, 0.6700, 0.085), (0.038, 0.040, 0.062), (0.0075, -0.0035, 0.0045))
    c.pull((0.052, 0.7080, 0.100), (0.040, 0.040, 0.056), (0.0075, -0.0020, 0.0065))
    c.pull((0.033, 0.7500, 0.135), (0.022, 0.012, 0.020), (0, 0.0012, 0.0028))
    neck = ease(0.690, 0.645, c.v[:, 1]) * ease(0.545, 0.590, c.v[:, 1])
    c.v[:, 0] *= 1 + 0.30 * neck
    c.v[:, 2] += (c.v[:, 2] - 0.012) * 0.14 * neck


def jaw_wide(c, by=0.105):
    """Щелепа ширшає вся разом, а не окремими горбами: край лишається чистою лінією."""
    v = c.v
    low = ease(0.722, 0.668, v[:, 1]) * ease(0.600, 0.645, v[:, 1]) * ease(-0.030, 0.030, v[:, 2])
    v[:, 0] *= 1 + by * low * (1 - 0.45 * ease(0.120, 0.150, v[:, 2]))
    c.pull((0.052, 0.6640, 0.06), (0.040, 0.034, 0.066), (0.0016, -0.0034, 0.0010))


def cheeks_full(c):
    c.pull((0.05, 0.7061, 0.1), (0.040, 0.044, 0.066), (0.0066, -0.0008, 0.0050))
    c.pull((0.044, 0.6680, 0.098), (0.036, 0.030, 0.052), (0.0040, -0.0022, 0.0018))
    c.pull((0, 0.6433, 0.11), (0.040, 0.018, 0.046), (0, -0.0040, 0.0014), MID)


def cheekbones(c):
    c.pull((0.06, 0.7454, 0.088), (0.044, 0.026, 0.066), (0.0036, 0.0012, 0.0036))
    c.pull((0.055, 0.7020, 0.09), (0.040, 0.032, 0.060), (-0.0030, 0, -0.0020))


def brow_heavy(c):
    c.pull((0.026, 0.7939, 0.14), (0.032, 0.0135, 0.028), (0.0006, -0.0022, 0.0066))
    c.pull((0, 0.7913, 0.15), (0.018, 0.014, 0.026), (0, 0.0006, 0.0030), MID)
    c.pull((0, 0.7669, 0.15), (0.017, 0.015, 0.026), (0, 0, 0.0040), MID)
    c.pull((0, 0.8176, 0.14), (0.060, 0.024, 0.040), (0, 0, -0.0024), MID)


def nose_wide(c):
    c.swell((0, 0.7329, 0.158), (0.027, 0.020, 0.030), (1.42, 1.02, 1.04), MID, pivot=(0, 0.7329, 0.149))
    c.pull((0, 0.7339, 0.171), (0.014, 0.010, 0.016), (0, 0, 0.0014), MID)


def nose_up(c):
    c.pull((0, 0.7541, 0.164), (0.013, 0.018, 0.022), (0, 0, -0.0040), MID)
    c.pull((0, 0.7320, 0.171), (0.014, 0.013, 0.018), (0, 0.0046, 0.0004), MID)


def eyes_big(c):
    c.swell(EYE, (0.034, 0.027, 0.05), (1.17, 1.24, 1.10))


def eyes_tilt(c):
    c.turn(EYE, (0.030, 0.024, 0.05), 0.20)
    c.pull((0.043, 0.7944, 0.128), (0.022, 0.014, 0.028), (0.0006, 0.0036, 0))


def smile(c):
    c.pull((0.0265, 0.6940, 0.139), (0.017, 0.013, 0.024), (0.0022, 0.0034, -0.0012))
    c.pull((0.04, 0.7112, 0.128), (0.024, 0.020, 0.032), (0.0010, 0.0022, 0.0028))
    c.pull((0.033, 0.7560, 0.135), (0.018, 0.0050, 0.014), (0, 0.0012, 0.0006))


def dwarf(c):
    v = c.v; face = ease(0.0, 0.06, v[:, 2])
    v[:, 0] *= 1 + 0.095 * ease(0.60, 0.68, v[:, 1]) * ease(0.86, 0.78, v[:, 1])
    v[:, 1] += (0.735 - v[:, 1]) * 0.045 * face * ease(0.61, 0.65, v[:, 1])
    brow_heavy(c); nose_wide(c); jaw_wide(c)
    c.swell((0, 0.7339, 0.163), (0.024, 0.021, 0.032), (1.14, 1.08, 1.26), MID, pivot=(0, 0.7377, 0.146))
    c.pull((0, 0.7572, 0.162), (0.013, 0.014, 0.022), (0, 0, 0.0036), MID)
    c.pull((0.044, 0.7368, 0.115), (0.030, 0.022, 0.045), (0.0026, 0.0006, 0.0052))
    c.swell(EYE, (0.030, 0.022, 0.04), (0.94, 0.92, 0.98))
    neck = ease(0.665, 0.62, v[:, 1]) * ease(0.535, 0.575, v[:, 1]); c.v[:, 0] *= 1 + 0.12 * neck


def gnome(c):
    v = c.v
    v[:, 0] *= 1 + 0.060 * ease(0.74, 0.80, v[:, 1])
    v[:, 0] *= 1 - 0.085 * ease(0.70, 0.645, v[:, 1]) * ease(-0.01, 0.06, v[:, 2])
    c.pull((0, 0.8234, 0.135), (0.075, 0.045, 0.060), (0, 0.0026, 0.0060), MID)
    c.swell((0, 0.7358, 0.163), (0.024, 0.032, 0.036), (1.34, 1.14, 1.72), MID, pivot=(0, 0.7522, 0.146))
    c.pull((0, 0.7306, 0.181), (0.018, 0.016, 0.024), (0, -0.0006, 0.0036), MID)
    c.swell((0, 0.7315, 0.175), (0.022, 0.016, 0.026), (1.22, 1.12, 1.05), MID)
    c.pull((0.045, 0.7358, 0.116), (0.030, 0.023, 0.046), (0.0026, 0.0020, 0.0060))
    c.pull((0.05, 0.7020, 0.095), (0.026, 0.024, 0.045), (-0.0030, 0, -0.0030))
    eyes_big(c); ears_big(c)
    c.pull((0.04, 0.7968, 0.133), (0.024, 0.014, 0.028), (0.0006, 0.0034, 0.0006))
    c.pull((0, 0.6540, 0.143), (0.020, 0.020, 0.030), (0, 0.0014, 0.0048), MID)


def halfling(c):
    v = c.v
    v[:, 1] += (0.735 - v[:, 1]) * 0.040 * ease(0.0, 0.06, v[:, 2]) * ease(0.61, 0.65, v[:, 1])
    cheeks_full(c)
    c.pull((0.043, 0.7320, 0.12), (0.026, 0.020, 0.040), (0.0010, 0.0010, 0.0036))
    nose_up(c); c.swell((0, 0.7339, 0.163), (0.020, 0.018, 0.028), (1.16, 1.0, 0.98), MID, pivot=(0, 0.7397, 0.149))
    c.swell(EYE, (0.031, 0.024, 0.045), (1.08, 1.11, 1.04))
    c.pull((0.028, 0.7939, 0.138), (0.030, 0.014, 0.030), (0, 0.0012, -0.0028))
    c.pull((0.054, 0.6720, 0.056), (0.036, 0.040, 0.060), (-0.0030, 0.0020, 0))


def orc(c):
    v = c.v
    v[:, 2] -= 0.0110 * ease(0.795, 0.865, v[:, 1]) * ease(0.04, 0.12, v[:, 2])
    brow_heavy(c); jaw_wide(c, 0.21)
    c.pull((0, 0.7934, 0.148), (0.050, 0.014, 0.034), (0, 0, 0.0018), MID)
    c.pull((0, 0.7512, 0.163), (0.015, 0.018, 0.026), (0, 0, -0.0050), MID)
    c.swell((0, 0.7315, 0.158), (0.034, 0.021, 0.034), (1.62, 1.04, 0.82), MID, pivot=(0, 0.7315, 0.147))
    c.pull((0, 0.7325, 0.169), (0.020, 0.012, 0.020), (0, 0.0036, -0.0016), MID)
    forward = ease(0.712, 0.672, v[:, 1]) * ease(0.590, 0.650, v[:, 1]) * ease(0.02, 0.12, v[:, 2])
    v[:, 2] += 0.0088 * forward; v[:, 1] -= 0.0042 * forward
    c.swell((0, 0.6964, 0.15), (0.050, 0.022, 0.040), (1.24, 1.18, 1.0), MID)
    c.pull((0, 0.6880, 0.158), (0.030, 0.011, 0.022), (0, 0.0012, 0.0030), MID)
    c.swell(EYE, (0.030, 0.022, 0.04), (0.95, 0.90, 0.98))
    c.pull((0.06, 0.7435, 0.09), (0.046, 0.032, 0.066), (0.0030, 0, 0.0030))
    neck = ease(0.67, 0.63, v[:, 1]) * ease(0.535, 0.575, v[:, 1]); v[:, 0] *= 1 + 0.17 * neck


def tiefling(c):
    cheekbones(c)
    c.v[:, 0] *= 1 - 0.060 * ease(0.700, 0.645, c.v[:, 1]) * ease(0.0, 0.06, c.v[:, 2])
    c.pull((0, 0.6530, 0.143), (0.015, 0.018, 0.026), (0, -0.0040, 0.0040), MID)
    # Брови широкими мʼякими горбами: вузькі стискали лоб у складку від скроні до скроні.
    c.pull((0.015, 0.7930, 0.146), (0.022, 0.022, 0.030), (0, -0.0012, 0.0024))
    c.pull((0.046, 0.7992, 0.126), (0.028, 0.030, 0.038), (0.0012, 0.0036, 0.0016))
    eyes_tilt(c)
    c.pull((0, 0.7560, 0.166), (0.010, 0.018, 0.020), (0, 0, 0.0026), MID)
    c.pull((0.042, 0.8350, 0.095), (0.026, 0.030, 0.045), (0.0010, 0.0024, 0.0040))


SHAPES = dict(ears_long=ears_long, ears_big=ears_big, female=female, old=old, ancient=ancient, fat=fat, smile=smile, dwarf=dwarf, gnome=gnome, halfling=halfling, orc=orc, tiefling=tiefling)
# повзунок на повну має змінювати людину так, щоб це було видно з двох метрів; сильніше old рве шкіру під оком і край щелепи
STRONGER = dict(dwarf=1.45, gnome=1.35, old=1.02)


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
    for key, face, slider in [*((f"face-{name}", name, None) for name in FACES if name != "base"), *((name, "base", name) for name in SLIDERS)]:
        made[key] = (move_face(raw, face, slider) - move_face(raw, "base"), [[*(round(float(x), 6) for x in move), 0] for move in move_eyes(face, slider) - move_eyes("base")])
    return plain, made


def knit(c):
    """Мʼяз між бровами: внутрішні кінці сходяться й нависають, між ними лягають дві складки. Однієї browDown замало — вона опускає брову рівно, як наклейку."""
    c.pull((0.0165, 0.7900, 0.146), (0.0170, 0.0130, 0.026), (-0.0030, -0.0042, 0.0022))
    c.pull((0.0068, 0.7830, 0.150), (0.0042, 0.0110, 0.020), (0, 0, -0.0012))
    c.pull((0.0480, 0.7960, 0.128), (0.0180, 0.0130, 0.030), (0, 0.0032, 0))


def flare(c):
    """Крила носа розходяться: у гніві й зусиллі людина дихає носом. ICT їх лише підтягує вгору."""
    c.pull((0.0168, 0.7185, 0.133), (0.0065, 0.0085, 0.016), (0.0024, 0.0006, 0))


def snarl(c):
    """Оскал: верхня губа підіймається над іклами, а посередині лишається нижче, — інакше рот розкривається рівною скринькою."""
    c.pull((0.0185, 0.7010, 0.127), (0.0075, 0.0080, 0.022), (0.0008, 0.0052, 0.0006))
    c.pull((0.0185, 0.6840, 0.126), (0.0080, 0.0070, 0.022), (0.0004, -0.0026, 0.0004))


OWN = dict(knit=knit, flare=flare, snarl=snarl)
# Частка 1 — повний вираз; порядок і назви ті самі, що у face-motion.ts. Назва без боку міняє обидва боки, з _L чи _R — один: живе обличчя ніколи не рівне.
EXPRESSIONS = dict(
    blink=dict(eyeBlink=1.02, eyeWide=-.36),
    smile=dict(mouthSmile_L=.83, mouthSmile_R=.77, mouthDimple_L=.30, mouthDimple_R=.24, cheekSquint_L=.92, cheekSquint_R=.84, cheekRaiser=.55, eyeSquint=.55, browOuterUp=.12),
    raise_=dict(browInnerUp=.95, browOuterUp_L=.80, browOuterUp_R=1.05),
    frown=dict(browDown_L=1.55, browDown_R=1.4, knit=1.7, browOuterUp=.2, eyeWide=.3, eyeSquint=.75, mouthPress=1.0, mouthShrugLower=.55, mouthFrown=.3, jawForward=.3),
    strain=dict(flare=1.0, noseSneer_L=.80, noseSneer_R=1.0, eyeSquint=.6, cheekSquint=.3, browDown=.2, mouthStretch=.35),
    pain=dict(browInnerUp=.95, browDown=.7, knit=.7, eyeSquint=1.0, cheekSquint=.9, cheekRaiser=.5, noseSneer_L=.8, noseSneer_R=.6, mouthStretch_L=.45, mouthStretch_R=.35, mouthPress=.45, mouthFrown_L=.85, mouthFrown_R=.7),
    uneven=dict(browOuterUp_L=.22, browDown_R=.16, eyeBlink_L=.07, eyeSquint_R=.14, jawLeft=.08),
)

# Важка брова й товсті губи зʼїдають людський рух, а борода ховає рот: для цих голів частки свої, решта лишається людською.
STRONGER_MOODS = dict(
    orc=dict(
        smile=dict(mouthSmile_L=1.29, mouthSmile_R=1.21, mouthDimple_L=.15, mouthDimple_R=.1, cheekSquint_L=1.55, cheekSquint_R=1.35, cheekRaiser=.95, eyeSquint=.8, mouthUpperUp=.35, browOuterUp=.3),
        raise_=dict(browInnerUp=1.65, browOuterUp_L=1.3, browOuterUp_R=1.6),
        frown=dict(browDown_L=2.5, browDown_R=2.25, knit=2.9, mouthPress=0, mouthShrugLower=0, snarl=1.0, mouthFrown=.45, mouthStretch=.5, mouthLowerDown_L=.62, mouthLowerDown_R=.48, mouthUpperUp_L=.3, mouthUpperUp_R=.2, jawForward=.6),
        strain=dict(flare=2.6, noseSneer_L=1.5, noseSneer_R=1.8, cheekSquint=.6, mouthStretch=.6),
        pain=dict(browInnerUp=1.6, knit=1.2, cheekSquint=1.45, mouthStretch_L=.8, mouthStretch_R=.65, mouthFrown_L=1.2, mouthFrown_R=1.0, mouthLowerDown=.3),
    ),
    dwarf=dict(
        smile=dict(cheekSquint_L=1.6, cheekSquint_R=1.4, cheekRaiser=1.0, eyeSquint=.8, browOuterUp=.45),
        raise_=dict(browInnerUp=1.6, browOuterUp_L=1.25, browOuterUp_R=1.55),
        frown=dict(browDown_L=2.3, browDown_R=2.1, knit=2.6),
        strain=dict(flare=1.5, noseSneer_L=1.2, noseSneer_R=1.5, cheekSquint=.6),
        pain=dict(browInnerUp=1.6, knit=1.1, cheekSquint=1.4, cheekRaiser=.8),
    ),
)


def collect_expressions(head="human"):
    kit = np.load(LAB / "head-faces.npz"); names = [str(name) for name in kit["names"]]
    plain = sculpt(load("head2")[0]); own = {}
    for name, shape in OWN.items():
        c = Clay(plain.copy()); shape(c); own[name] = c.v - plain
    def blend(shares):
        ict = {name: share for name, share in shares.items() if name not in own}
        sides = {name: {shape for shape in names if shape in (name, f"{name}_L", f"{name}_R")} for name in ict}
        assert all(sides.values()), [name for name, found in sides.items() if not found]
        by = np.array([sum(share for name, share in ict.items() if shape in sides[name]) for shape in names])
        return np.einsum("e,evx->vx", by, kit["expr"]) + sum(own[name] * shares[name] for name in own if name in shares)
    return {name.strip("_"): (blend({**shares, **STRONGER_MOODS.get(head, {}).get(name, {})}), [[0, 0, 0, 0]] * 2) for name, shares in EXPRESSIONS.items()}


def save(path, shapes, used):
    ids, rows, facts, at = [], [], {}, 0
    for name, (moves, _) in shapes.items():
        steps = np.round(moves[used] / STEP).astype(int); moved = np.flatnonzero(np.abs(steps).max(1))
        ids.append(moved); rows.append(steps[moved]); facts[name] = [at, len(moved)]; at += len(moved)
    made = write_pack(path, {"step": STEP, "morphs": facts, "eyes": {name: eyes for name, (_, eyes) in shapes.items() if np.any(eyes)}}, {"ids": Steps(np.concatenate(ids)), "moves": Steps(np.concatenate(rows), 3)})
    print(made["file"], round(made["bytes"] / 1024), "KiB")


if __name__ == "__main__":
    out = Path(sys.argv[1])
    corners = np.fromfile(LAB / "lab-corners.bin", "<u4")
    plain, shapes = collect_shapes()
    for level in range(2):
        keep = np.fromfile(CUT / f"head-lod{level}-keep.bin", "<u4")
        used = np.unique(corners[keep])
        save(out / f"human-morphs-{level}.bin", {name: shape for name, shape in shapes.items() if not name.startswith("face-")}, used)
        for name, shape in shapes.items():
            if name.startswith("face-"): save(out / f"human-{name}-{level}.bin", {name: shape}, used)
        save(out / f"human-expressions-{level}.bin", collect_expressions(), used)
