"""Складники синтезу: шум зі змінною смугою, затухаючі тони, зерна, відлуння. Усе детерміноване."""
import zlib
import numpy as np
from scipy import signal

RATE = 44100


class Dice(np.random.RandomState):
    def __init__(self, name):
        super().__init__(zlib.crc32(name.encode()) & 0xFFFFFFFF)


def count(seconds):
    return int(round(seconds * RATE))


def clock(seconds):
    return np.arange(count(seconds)) / RATE


def shape(seconds, *points):
    """Огинаюча за парами (частка часу, рівень), між точками плавно."""
    at, level = zip(*points)
    return np.interp(np.linspace(0, 1, count(seconds)), at, level)


def strike(seconds, attack, decay):
    t = clock(seconds)
    return np.minimum(1, t / max(attack, 1e-4)) * np.exp(-np.maximum(0, t - attack) / decay)


def sweep_noise(dice, seconds, center, width):
    """center — Гц, width — октави; числа або пари (частка, значення)."""
    n = count(seconds)
    pad = 1024
    f, t, bins = signal.stft(dice.randn(n + 2 * pad), RATE, nperseg=1024, noverlap=768)
    share = np.clip((t * RATE - pad) / n, 0, 1)
    follow = lambda value: np.interp(share, *zip(*value)) if isinstance(value, (list, tuple)) else np.full_like(share, value)
    middle, spread = follow(center), follow(width)
    octaves = np.log2(np.maximum(f, 20)[:, None] / middle[None, :])
    _, out = signal.istft(bins * np.exp(-0.5 * (octaves / spread[None, :]) ** 2), RATE, nperseg=1024, noverlap=768)
    out = out[pad:pad + n]
    return out / (np.abs(out).max() + 1e-9)


def glide(seconds, *points, phase=0.0):
    """Синус, чия висота йде за точками (частка, Гц)."""
    pitch = np.exp(shape(seconds, *[(at, np.log(hz)) for at, hz in points]))
    return np.sin(2 * np.pi * np.cumsum(pitch) / RATE + phase)


def ring(dice, seconds, modes, spread=0.0):
    """Удар по тілу: сума затухаючих тонів (Гц, рівень, секунди затухання)."""
    t = clock(seconds)
    out = np.zeros_like(t)
    for hz, level, decay in modes:
        out += level * np.exp(-t / decay) * np.sin(2 * np.pi * hz * (1 + dice.uniform(-spread, spread)) * t + dice.uniform(0, 6.28))
    return out


def scatter(dice, seconds, amount, build, density=None, is_loop=False):
    """Зерна в часі; density(частка) — скільки їх у цю мить."""
    n = count(seconds)
    out = np.zeros(n)
    placed = 0
    while placed < amount:
        share = dice.uniform()
        if density is not None and dice.uniform() > density(share):
            continue
        placed += 1
        grain = build(dice)
        at = int(share * n)
        if is_loop:
            np.add.at(out, (at + np.arange(len(grain))) % n, grain)
        else:
            end = min(n, at + len(grain))
            out[at:end] += grain[:end - at]
    return out


def tone_down(sound, hz, kind="lowpass", order=2):
    return signal.sosfilt(signal.butter(order, hz, kind, fs=RATE, output="sos"), sound)


def echo(dice, sound, seconds, decay, share, bright=4000):
    """Коротке приміщення довкола звуку: шум, що згасає, замість запису кімнати."""
    tail = dice.randn(count(seconds)) * np.exp(-clock(seconds) / decay)
    tail = tone_down(tail, bright)
    tail /= np.sqrt((tail ** 2).sum())
    wet = signal.fftconvolve(np.concatenate([sound, np.zeros(count(seconds))]), tail)[:len(sound) + count(seconds)]
    return np.concatenate([sound, np.zeros(count(seconds))]) * (1 - share * 0.4) + wet * share


def mix(*layers):
    """Шари (звук, рівень[, зсув у секундах]) в один."""
    placed = [(sound, level, count(shift[0]) if shift else 0) for sound, level, *shift in layers]
    out = np.zeros(max(at + len(sound) for sound, _, at in placed))
    for sound, level, at in placed:
        out[at:at + len(sound)] += sound * level
    return out


def loop_noise(dice, seconds, center, width):
    """Шум без шва: смуга вирізана по колу."""
    n = count(seconds)
    bins = np.fft.rfft(dice.randn(n))
    f = np.maximum(np.fft.rfftfreq(n, 1 / RATE), 1)
    out = np.fft.irfft(bins * np.exp(-0.5 * (np.log2(f / center) / width) ** 2), n)
    return out / (out.std() * 3.2)


def sway(dice, seconds, low, high, waves):
    """Повільне коливання рівня, що теж замикається в коло."""
    t = np.linspace(0, 1, count(seconds), endpoint=False)
    out = sum(np.sin(2 * np.pi * (wave * t + dice.uniform())) for wave in waves) / len(waves)
    return low + (high - low) * (out * 0.5 + 0.5)


def level_out(sound, loud):
    """Однакова відчутна гучність: найгучніші 60 мс на loud дБ, піки м'яко зрізані."""
    sound = sound - sound.mean()
    power = np.convolve(sound ** 2, np.ones(count(0.06)) / count(0.06), "same")
    sound = sound * 10 ** (loud / 20) / np.sqrt(power.max() + 1e-12)
    return np.tanh(sound * 1.1) / 1.1 * 0.94


def trim(sound, floor=0.0012, fade=0.012):
    heard = np.nonzero(np.abs(sound) > floor)[0]
    sound = sound[max(0, heard[0] - 20):heard[-1] + 1].copy()
    n = min(count(fade), len(sound))
    sound[-n:] *= np.linspace(1, 0, n)
    return sound
