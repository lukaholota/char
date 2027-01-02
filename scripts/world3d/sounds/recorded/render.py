#!/usr/bin/env python3
"""python3 -I render.py  (after timing.ts; numpy, scipy, ffmpeg)
Renders every prototype spell as current / recorded / hybrid / epic into .shots/sound-proto/mixes, equally loud."""
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, fftconvolve, lfilter, sosfilt

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
PROTO = ROOT / ".shots/sound-proto"
RATE = 48000
LOUDNESS = -18.0
CEILING = 0.89


def decode(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(path), "-f", "f32le", "-ac", "2", "-ar", str(RATE), "-"], check=True, capture_output=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def count(seconds):
    return int(round(seconds * RATE))


def db(value):
    return 10 ** (value / 20)


def fade(sound, fade_in, fade_out):
    rise, fall = min(count(fade_in), len(sound)), min(count(fade_out), len(sound))
    sound = sound.copy()
    sound[:rise] *= np.linspace(0, 1, rise)[:, None]
    sound[len(sound) - fall:] *= np.linspace(1, 0, fall)[:, None]
    return sound


def repitch(sound, semitones):
    if not semitones:
        return sound
    at = np.arange(0, len(sound) - 1, 2 ** (semitones / 12))
    return np.stack([np.interp(at, np.arange(len(sound)), sound[:, side]) for side in (0, 1)], axis=1)


def filter_band(sound, kind, hertz):
    return sosfilt(butter(2, hertz, kind, fs=RATE, output="sos"), sound, axis=0) if hertz else sound


def find_onset(sound):
    level = np.abs(sound).max(axis=1)
    return max(0, int(np.argmax(level > level.max() * 0.06)) - count(0.004))


def find_peak(sound):
    energy = np.convolve((sound ** 2).sum(axis=1), np.ones(count(0.05)) / count(0.05), mode="same")
    return int(energy.argmax())


def cut_source(sound, layer):
    length = count(layer["len"] * 2 ** (layer.get("pitch", 0) / 12))
    if layer.get("tailOf") == "peak":
        end = min(len(sound), find_peak(sound) + count(0.05))
        return sound[max(0, end - length):end]
    if "skip" in layer:
        start = count(layer["skip"])
    else:
        start = max(0, find_peak(sound) - count(0.08)) if layer.get("startAt") == "peak" else find_onset(sound)
    return sound[start:start + length]


def play_source(layer):
    component, sound_id = layer["source"].split("/")
    sound = repitch(cut_source(decode(PROTO / "sources" / component / f"{sound_id}.ogg"), layer), layer.get("pitch", 0))
    sound = filter_band(filter_band(sound, "highpass", layer.get("hp")), "lowpass", layer.get("lp"))
    sound = sound / max(np.abs(sound).max(), 1e-9)
    if layer.get("reverse"):
        sound = sound[::-1]
    return fade(sound, layer.get("fadeIn", 0.003), layer.get("fadeOut", 0.02))


def play_sub(layer):
    time = np.arange(count(layer["len"])) / RATE
    first, last = layer["hz"]
    pitch = last + (first - last) * np.exp(-time * 6 / layer["len"])
    wave = np.tanh(1.6 * np.sin(2 * np.pi * np.cumsum(pitch) / RATE)) * np.exp(-time * 3.5 / layer["len"])
    return fade(np.repeat(wave[:, None], 2, axis=1), 0.004, 0.05)


def play_shimmer(layer):
    time = np.arange(count(layer["len"])) / RATE
    sides = []
    for spread in (1.0, 1.004):
        tones = sum(np.sin(2 * np.pi * hertz * spread * time + index) * (1 + 0.5 * np.sin(2 * np.pi * (3.1 + index) * time * spread)) for index, hertz in enumerate(layer["hz"]))
        sides.append(tones / (1.5 * len(layer["hz"])))
    wave = np.stack(sides, axis=1) * np.exp(-time * 3 / layer["len"])[:, None]
    return fade(wave, layer.get("attack", 0.02), layer["len"] * 0.4)


def shake(length, per_second, seed):
    points = np.random.default_rng(seed).random(int(length / RATE * per_second) + 2)
    return np.interp(np.arange(length) / RATE * per_second, np.arange(len(points)), points)


def transpose_hertz(layer):
    return [hertz * 2 ** (layer.get("pitch", 0) / 12) for hertz in layer["hz"]]


def play_rumble(layer):
    noise = np.random.default_rng(layer.get("seed", 11)).standard_normal(count(layer["len"]))
    wave = sosfilt(butter(4, transpose_hertz(layer), "bandpass", fs=RATE, output="sos"), noise)
    wave *= 0.35 + 0.65 * shake(len(wave), layer["grain"], 3) ** 2
    wave = np.tanh(2.2 * wave / np.abs(wave).max())  # the saturation adds overtones that small speakers can play
    return fade(np.repeat(wave[:, None], 2, axis=1), layer.get("fadeIn", 0.02), layer.get("fadeOut", 0.1))


def play_warble(layer):
    length = count(layer["len"])
    drift = (shake(length, layer["wobble"], 5) - 0.5) * 2 * layer["depth"] / 12
    phase = 2 * np.pi * np.cumsum(np.geomspace(*transpose_hertz(layer), length) * 2 ** drift) / RATE
    # slow noise on the carrier turns a clean tone into a rough band around it
    grains = sosfilt(butter(2, 90, "lowpass", fs=RATE, output="sos"), np.random.default_rng(9).standard_normal((length, 2, 2)), axis=0)
    wave = grains[:, 0] * np.sin(phase)[:, None] + grains[:, 1] * np.cos(phase)[:, None]
    return fade(wave / np.abs(wave).max(), layer.get("fadeIn", 0.05), layer.get("fadeOut", 0.2))


def play_hum(layer):
    time = np.arange(count(layer["len"])) / RATE
    wave = sum(np.sin(2 * np.pi * layer["hz"] * harmonic * time) / harmonic for harmonic in range(1, 30))
    wave = filter_band(wave, "lowpass", layer.get("lp")) * (0.8 + 0.2 * shake(len(time), 11, 6))
    return fade(np.repeat(wave[:, None] / np.abs(wave).max(), 2, axis=1), layer.get("fadeIn", 0.02), layer.get("fadeOut", 0.1))


def play_layer(layer):
    synths = {"sub": play_sub, "shimmer": play_shimmer, "rumble": play_rumble, "warble": play_warble, "hum": play_hum}
    sound = synths.get(layer.get("synth"), play_source)(layer)
    return sound * db(layer["gain"])


def find_moment(layer, events):
    impact = events["impacts"][layer["shot"]] if "shot" in layer else events["impact"]
    base = {"start": 0, "flight": events["flightAt"], "impact": impact}[layer["from"]] / 1000
    return base + layer.get("at", 0)


def place(pieces):
    earliest = min(0, min(at for at, _ in pieces))
    total = max(count(at - earliest) + len(sound) for at, sound in pieces)
    mix = np.zeros((total, 2))
    for at, sound in pieces:
        first = count(at - earliest)
        mix[first:first + len(sound)] += sound
    return mix[count(-earliest):]


def add_space(mix, space):
    noise = np.random.default_rng(7).standard_normal((count(space["seconds"]), 2))
    time = np.arange(len(noise))[:, None] / RATE
    tail = filter_band(filter_band(noise * np.exp(-time * 6.9 / space["seconds"]), "lowpass", 3500), "highpass", 200)
    tail[:count(0.012)] = 0
    wet = np.stack([fftconvolve(mix[:, side], tail[:, side]) for side in (0, 1)], axis=1)
    wet *= space["wet"] * np.abs(mix).max() / max(np.abs(wet).max(), 1e-9) * 2
    wet[:len(mix)] += mix
    return wet


def render_layers(recipe, events, with_synth):
    pieces = []
    for layer in recipe["layers"]:
        if "synth" in layer and not with_synth:
            continue
        sound = play_layer(layer)
        at = layer["endsAt"] - len(sound) / RATE if "endsAt" in layer else find_moment(layer, events)
        pieces.append((at, sound))
    return add_space(place(pieces), recipe["space"])


def render_current(events, sprite):
    return place([(sound["delayMs"] / 1000, sprite[count(sound["start"]):count(sound["start"] + sound["seconds"])] * sound["gain"]) for sound in events["current"]])


def measure_loudness(mix):
    weighted = lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], mix, axis=0)
    weighted = lfilter([1.0, -2.0, 1.0], [1, -1.99004745483398, 0.99007225036621], weighted, axis=0)
    window, step = count(0.4), count(0.1)
    padded = np.concatenate([weighted, np.zeros((window, 2))])
    loudest = max((padded[at:at + window] ** 2).mean(axis=0).sum() for at in range(0, len(weighted), step))
    return -0.691 + 10 * np.log10(max(loudest, 1e-12))


def limit(mix):
    knee = CEILING * 0.75
    over = np.maximum(np.abs(mix) - knee, 0)
    return np.sign(mix) * (np.minimum(np.abs(mix), knee) + (CEILING - knee) * np.tanh(over / (CEILING - knee)))


def match_loudness(mix, target):
    for _ in range(3):
        mix = limit(mix * db(target - measure_loudness(mix)))
    return mix


def finish(mix, target=LOUDNESS):
    mix = match_loudness(mix, target)
    audible = np.flatnonzero(np.abs(mix).max(axis=1) > db(-60))
    return fade(mix[:audible[-1] + 1], 0.002, 0.05)


def save(mix, path):
    with tempfile.TemporaryDirectory() as folder:
        wave = Path(folder) / "mix.wav"
        wavfile.write(wave, RATE, (np.clip(mix, -1, 1) * 32767).astype(np.int16))
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(wave), "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", "160k", str(path)], check=True)


def render_spell(key, recipe, events, sprite):
    variants = {"current": render_current(events, sprite), "recorded": render_layers(recipe, events, False), "hybrid": render_layers(recipe, events, True)}
    if "epic" in recipe:
        variants["epic"] = render_layers({**recipe, "layers": recipe["epic"]}, events, True)
    for variant, mix in variants.items():
        done = finish(mix)
        save(done, PROTO / "mixes" / f"{key}.{variant}.mp3")
        print(f"{key:17} {variant:9} {len(done) / RATE:5.2f} s  {measure_loudness(done):6.1f} LUFS-M  peak {np.abs(done).max():.2f}")


def main():
    timing = json.loads((PROTO / "timing.json").read_text())
    sprite = decode(ROOT / timing["sprite"])
    (PROTO / "mixes").mkdir(exist_ok=True)
    for key, recipe in json.loads((HERE / "recipes.json").read_text()).items():
        render_spell(key, recipe, timing["spells"][key], sprite)


if __name__ == "__main__":
    main()
