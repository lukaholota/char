"""Удари зброєю: клац у перші мілісекунди, хрускіт матеріалу за ним, глухе тіло знизу."""
import numpy as np
from voices import RATE, Dice, count, glide, mix, ring, shape, strike

PITCH = (1.0, 1.09, 0.92)
WOOD_KNOCK = ((190, 1, 0.045), (410, 0.7, 0.03), (770, 0.45, 0.018), (1320, 0.2, 0.01))
BLADE_RING = ((2150, 1, 0.07), (3310, 0.8, 0.09), (4870, 0.5, 0.06), (6420, 0.3, 0.04))
SHIELD_RING = ((620, 0.8, 0.11), (1170, 1, 0.16), (1930, 0.7, 0.13), (2870, 0.5, 0.1), (4210, 0.3, 0.06))


def tune(modes, pitch):
    return [(hz * pitch, level, decay) for hz, level, decay in modes]


def burst(dice, low, high, attack, decay):
    seconds = attack + decay * 6
    n = count(seconds)
    hz = np.fft.rfftfreq(n, 1 / RATE) + 1e-3
    keep = 1 / np.sqrt((1 + (low / hz) ** 8) * (1 + (hz / high) ** 8))
    noise = np.fft.irfft(np.fft.rfft(dice.randn(n)) * keep, n)
    return noise / np.abs(noise).max() * strike(seconds, attack, decay)


def crunch(dice, seconds, amount, low, high):
    """Дрібні нерівні тріски, густіші на початку: так ламається й рветься матеріал."""
    out = np.zeros(count(seconds + 0.03))
    for share in dice.uniform(0, 1, amount) ** 2:
        center = dice.uniform(low, high)
        grain = burst(dice, center * 0.7, center * 1.4, 0.0002, dice.uniform(0.0015, 0.004))
        start = int(share * count(seconds))
        out[start:start + len(grain)] += grain * (1 - 0.7 * share) * dice.uniform(0.4, 1)
    return out


def thump(seconds, start_hz, end_hz, decay):
    """Насичений низ: гармоніки чути й на динаміках телефона."""
    body = glide(seconds, (0, start_hz), (0.25, end_hz), (1, end_hz * 0.8)) * strike(seconds, 0.002, decay)
    return np.tanh(body * 2.5) / np.tanh(2.5)


def sweep_air(dice, seconds, path, width):
    n, size, hop = count(seconds), 1024, 256
    window = np.hanning(size)
    noise = dice.randn(n + 2 * size)
    out = np.zeros_like(noise)
    hz = np.maximum(np.fft.rfftfreq(size, 1 / RATE), 20)
    for at in range(0, len(noise) - size, hop):
        center = np.interp((at - size / 2) / n, *zip(*path))
        keep = np.exp(-0.5 * (np.log2(hz / center) / width) ** 2)
        out[at:at + size] += np.fft.irfft(np.fft.rfft(noise[at:at + size] * window) * keep) * window
    out = out[size:size + n]
    return out / np.abs(out).max()


def blade_hit(take):
    dice, pitch = Dice(f"blade-hit-{take}"), PITCH[take]
    return mix(
        (burst(dice, 2500, 9000, 0.0002, 0.006), 1.6),
        (burst(dice, 1400 * pitch, 5500 * pitch, 0.004, 0.032), 1.5, 0.002),
        (crunch(dice, 0.07, 22, 500, 2600), 1.6, 0.006),
        (thump(0.2, 180 * pitch, 85, 0.03), 0.28, 0.006),
        (ring(dice, 0.3, tune(BLADE_RING, pitch), 0.02), 0.14),
    )


def pierce_hit(take):
    dice, pitch = Dice(f"pierce-hit-{take}"), PITCH[take]
    return mix(
        (burst(dice, 1800, 7000, 0.0002, 0.005), 1.6),
        (burst(dice, 600 * pitch, 2800 * pitch, 0.002, 0.022), 1.5, 0.002),
        (crunch(dice, 0.09, 18, 300, 1600), 1.5, 0.008),
        (thump(0.16, 170 * pitch, 95, 0.022), 0.28, 0.004),
    )


def blunt_hit(take):
    dice, pitch = Dice(f"blunt-hit-{take}"), PITCH[take]
    return mix(
        (burst(dice, 700, 3800, 0.0002, 0.008), 2.6),
        (crunch(dice, 0.04, 14, 1100, 3500), 2.2, 0.008),
        (ring(dice, 0.16, tune(WOOD_KNOCK, pitch), 0.1), 0.35),
        (burst(dice, 160, 900 * pitch, 0.002, 0.045), 1.9, 0.003),
        (thump(0.3, 140 * pitch, 70, 0.05), 0.45, 0.004),
    )


def shield_block(take):
    dice, pitch = Dice(f"shield-block-{take}"), PITCH[take]
    return mix(
        (burst(dice, 2000, 8000, 0.0002, 0.006), 1.8),
        (crunch(dice, 0.05, 12, 1500, 5000), 1.2, 0.004),
        (ring(dice, 0.55, tune(SHIELD_RING, pitch), 0.02), 0.32),
        (ring(dice, 0.2, WOOD_KNOCK, 0.1), 0.35),
        (thump(0.2, 140, 80, 0.03), 0.3, 0.003),
    )


def blade_swing(take):
    dice = Dice(f"blade-swing-{take}")
    peak = (1800, 2300, 1500)[take]
    air = sweep_air(dice, 0.3, ((0, 250), (0.65, 650), (1, 300)), 0.8) * shape(0.3, (0, 0), (0.4, 0.4), (0.65, 1), (1, 0))
    edge = sweep_air(dice, 0.3, ((0, peak * 0.4), (0.65, peak), (1, peak * 0.5)), 0.3) * shape(0.3, (0, 0), (0.35, 0.15), (0.65, 1), (0.78, 0.2), (1, 0))
    hiss = sweep_air(dice, 0.3, ((0, 3500), (0.65, 7000), (1, 3000)), 0.4) * shape(0.3, (0, 0), (0.3, 0.1), (0.66, 1), (1, 0))
    return mix((air, 0.5), (edge, 1), (hiss, 0.08))
