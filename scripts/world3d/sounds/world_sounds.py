"""Зброя, кроки, двері й фон місця."""
import numpy as np
from scipy import signal
from spell_sounds import buzz, chime, crackle
from voices import RATE, Dice, clock, count, echo, glide, loop_noise, mix, ring, scatter, shape, strike, sway, sweep_noise, tone_down

METAL = ((1130, 1, 0.09), (1870, 0.8, 0.12), (2730, 0.7, 0.08), (3910, 0.6, 0.06), (5480, 0.4, 0.04), (7220, 0.25, 0.03))
WOOD = ((190, 1, 0.045), (410, 0.7, 0.03), (770, 0.45, 0.018), (1320, 0.2, 0.01))


def flesh(dice, weight=1.0):
    return mix((glide(0.22, (0, 170 / weight), (0.3, 80 / weight), (1, 52 / weight)) * strike(0.22, 0.002, 0.05), 1.1), (sweep_noise(dice, 0.16, [(0, 900), (1, 280)], 1) * strike(0.16, 0.001, 0.03), 0.8))


def blade_hit(take):
    dice = Dice(f"blade-hit-{take}")
    cut = sweep_noise(dice, 0.16, [(0, 5200), (0.4, 3000), (1, 1300)], 0.7) * shape(0.16, (0, 0), (0.12, 1), (0.5, 0.4), (1, 0))
    return mix((cut, 0.8), (flesh(dice), 0.8, 0.012), (ring(dice, 0.3, METAL, 0.05), 0.09))


def pierce_hit(take):
    dice = Dice(f"pierce-hit-{take}")
    return mix((flesh(dice, 0.75), 0.9), (sweep_noise(dice, 0.07, 3600, 0.8) * strike(0.07, 0.0006, 0.014), 0.8), (ring(dice, 0.1, WOOD, 0.08), 0.25))


def blunt_hit(take):
    dice = Dice(f"blunt-hit-{take}")
    return mix((flesh(dice, 1.45), 1.3), (ring(dice, 0.16, WOOD, 0.1), 0.5), (sweep_noise(dice, 0.2, [(0, 500), (1, 160)], 0.9) * strike(0.2, 0.002, 0.045), 0.7))


def blade_swing(take):
    dice = Dice(f"blade-swing-{take}")
    peak = (1500, 1900, 1250)[take]
    return sweep_noise(dice, 0.34, [(0, peak * 0.4), (0.55, peak), (1, peak * 0.45)], 0.42) * shape(0.34, (0, 0), (0.55, 1), (0.75, 0.3), (1, 0))


def shield_block(take):
    dice = Dice(f"shield-block-{take}")
    return echo(dice, mix((ring(dice, 0.5, METAL, 0.09), 0.5), (ring(dice, 0.2, WOOD, 0.1), 0.6), (sweep_noise(dice, 0.05, 2600, 1.1) * strike(0.05, 0.0004, 0.01), 0.7)), 0.3, 0.09, 0.2, 5000)


def arrow_loose(take):
    dice = Dice(f"arrow-loose-{take}")
    string = ring(dice, 0.25, ((146, 1, 0.05), (293, 0.6, 0.035), (587, 0.3, 0.02)), 0.06)
    return mix((string, 0.7), (sweep_noise(dice, 0.4, [(0, 2600), (0.3, 3400), (1, 1500)], 0.35) * shape(0.4, (0, 0), (0.08, 1), (1, 0)), 0.55, 0.01))


def fire_hit():
    dice = Dice("fire-hit")
    puff = sweep_noise(dice, 0.7, [(0, 1100), (0.2, 480), (1, 200)], 1) * shape(0.7, (0, 0), (0.03, 1), (0.3, 0.4), (1, 0))
    return mix((puff, 1), (glide(0.3, (0, 120), (1, 48)) * strike(0.3, 0.004, 0.07), 0.8), (crackle("fire-hit", 0.8, 38, lambda at: 1 - at), 0.6))


def frost_hit():
    dice = Dice("frost-hit")
    shards = scatter(dice, 0.4, 26, lambda d: chime(d, d.uniform(1700, 5200), 0.14, 0.03) * d.uniform(0.2, 1), lambda at: (1 - at) ** 2)
    return mix((sweep_noise(dice, 0.3, [(0, 4600), (1, 1500)], 0.8) * strike(0.3, 0.001, 0.05), 1), (shards, 0.45), (flesh(dice, 0.9), 0.4))


def spark_hit():
    dice = Dice("spark-hit")
    return mix((buzz("spark-hit", 0.45, 110, 6000) * shape(0.45, (0, 1), (1, 0)), 1), (sweep_noise(dice, 0.08, 3200, 1.1) * strike(0.08, 0.0004, 0.016), 1.2))


def thunder_hit():
    dice = Dice("thunder-hit")
    return mix((glide(0.7, (0, 105), (0.3, 48), (1, 30)) * strike(0.7, 0.002, 0.16), 1.4), (sweep_noise(dice, 0.9, [(0, 700), (0.2, 240), (1, 90)], 1.1) * shape(0.9, (0, 0), (0.008, 1), (0.25, 0.4), (1, 0)), 1))


def acid_hit():
    dice = Dice("acid-hit")
    bubbles = scatter(dice, 0.7, 26, lambda d: (lambda hz: glide(0.05, (0, hz), (1, hz * 1.9)) * strike(0.05, 0.003, 0.012))(d.uniform(260, 900)) * d.uniform(0.3, 1), lambda at: 1 - at * 0.6)
    return mix((sweep_noise(dice, 0.2, [(0, 1500), (1, 500)], 0.8) * strike(0.2, 0.002, 0.04), 0.9), (sweep_noise(dice, 0.9, 5200, 0.6) * shape(0.9, (0, 0), (0.1, 0.5), (1, 0)), 0.6), (bubbles, 0.6))


def necrotic_hit():
    dice = Dice("necrotic-hit")
    groan = glide(0.9, (0, 92), (1, 58)) * (1 + 0.6 * glide(0.9, (0, 23), (1, 14))) * shape(0.9, (0, 0), (0.15, 0.8), (1, 0))
    inhale = sweep_noise(dice, 0.5, [(0, 300), (1, 1400)], 0.5) * shape(0.5, (0, 0), (0.9, 0.9), (1, 0))
    return mix((inhale, 0.6), (groan, 0.8, 0.05))


def radiant_hit():
    dice = Dice("radiant-hit")
    bells = sum(chime(dice, hz, 1.1, 0.34) for hz in (659, 988, 1319))
    return echo(dice, mix((bells, 0.3), (sweep_noise(dice, 0.4, [(0, 2400), (1, 5000)], 0.5) * shape(0.4, (0, 0), (0.1, 0.8), (1, 0)), 0.6)), 0.7, 0.25, 0.3, 7000)


def force_hit():
    dice = Dice("force-hit")
    return mix((glide(0.4, (0, 260), (0.3, 110), (1, 70)) * strike(0.4, 0.002, 0.09), 1), (chime(dice, 622, 0.5, 0.12, ((1, 1), (1.5, 0.6), (2.4, 0.3))), 0.35), (sweep_noise(dice, 0.2, 1500, 1) * strike(0.2, 0.001, 0.035), 0.7))


def psychic_hit():
    dice = Dice("psychic-hit")
    beat = sum(glide(0.9, (0, hz), (1, hz * 0.93)) for hz in (740, 751, 1109, 1123)) * shape(0.9, (0, 0), (0.05, 1), (1, 0))
    return mix((beat, 0.22), (sweep_noise(dice, 0.5, [(0, 600), (1, 3000)], 0.25) * shape(0.5, (0, 0), (0.8, 0.7), (1, 0)), 0.5))


def arcane_hit():
    dice = Dice("arcane-hit")
    return mix((chime(dice, 880, 0.7, 0.16), 0.4), (sweep_noise(dice, 0.25, [(0, 2600), (1, 900)], 0.8) * strike(0.25, 0.001, 0.05), 0.7), (glide(0.25, (0, 180), (1, 80)) * strike(0.25, 0.002, 0.06), 0.6))


def pebbles(dice, seconds, amount, low, high):
    return scatter(dice, seconds, amount, lambda d: (lambda hz: ring(d, 0.03, [(hz, 1, 0.004), (hz * 1.7, 0.5, 0.003)]))(d.uniform(low, high)) * d.uniform(0.15, 1) ** 1.6, lambda at: np.exp(-((at - 0.25) / 0.3) ** 2))


def step(material, take):
    """П'ята, потім носок: два дотики з різною вагою."""
    dice = Dice(f"step-{material}-{take}")
    gap = dice.uniform(0.07, 0.1)
    heel = lambda weight=1.0: glide(0.09, (0, 130 * weight), (1, 58)) * strike(0.09, 0.002, 0.02)
    scuff = lambda hz, seconds=0.09, width=0.9: sweep_noise(dice, seconds, hz * dice.uniform(0.88, 1.14), width) * strike(seconds, 0.004, seconds * 0.24)
    if material == "wood":
        knock = lambda: ring(dice, 0.14, WOOD, 0.09)
        return mix((knock(), 0.9), (heel(), 0.8), (scuff(1500), 0.25), (knock(), 0.45, gap), (scuff(2100), 0.2, gap))
    if material == "stone":
        return mix((heel(1.2), 0.6), (scuff(2300, 0.05), 0.9), (ring(dice, 0.05, ((1650, 1, 0.006), (2900, 0.6, 0.004)), 0.12), 0.4), (scuff(3000, 0.08), 0.5, gap))
    if material == "gravel":
        return mix((heel(), 0.5), (pebbles(dice, 0.24, 46, 1500, 4800), 0.9), (scuff(1900, 0.2, 1.1), 0.5), (pebbles(dice, 0.12, 14, 1800, 5200), 0.5, gap))
    if material == "grass":
        return mix((heel(0.9), 0.8), (scuff(3400, 0.17, 0.8), 0.45), (scuff(700, 0.12), 0.5), (scuff(4200, 0.14, 0.7), 0.28, gap))
    if material == "puddle":
        drops = scatter(dice, 0.3, 9, lambda d: (lambda hz: glide(0.045, (0, hz), (1, hz * 1.8)) * strike(0.045, 0.002, 0.01))(d.uniform(600, 1700)) * d.uniform(0.2, 1))
        return mix((heel(), 0.6), (sweep_noise(dice, 0.26, [(0, 900), (0.3, 2600), (1, 1500)], 0.9) * shape(0.26, (0, 0), (0.1, 1), (0.4, 0.4), (1, 0)), 0.9), (drops, 0.35, 0.04))
    return mix((ring(dice, 0.3, METAL[:4], 0.1), 0.35), (heel(1.1), 0.7), (scuff(2600, 0.05), 0.5), (ring(dice, 0.2, METAL[:3], 0.12), 0.18, gap))


def creak(name, seconds, low, high):
    """Сухе дерево: рідкі тертя-імпульси крізь резонанси дошки."""
    dice = Dice(name)
    pace = shape(seconds, (0, low), (0.35, high), (0.6, low * 1.3), (1, high * 0.8)) * (1 + 0.12 * np.interp(clock(seconds), np.linspace(0, seconds, 30), dice.randn(30)))
    phase = np.cumsum(pace) / RATE
    pulses = np.diff(np.floor(phase), prepend=0) * dice.uniform(0.5, 1, len(phase))
    body = ring(dice, 0.06, ((430, 1, 0.012), (980, 0.9, 0.009), (1720, 0.6, 0.006), (2650, 0.3, 0.004)))
    return signal.fftconvolve(pulses, body)[:len(pulses)] * shape(seconds, (0, 0), (0.12, 1), (0.8, 0.7), (1, 0))


def door_open():
    dice = Dice("door-open")
    latch = mix((ring(dice, 0.1, METAL[:4], 0.1), 0.35), (ring(dice, 0.1, WOOD, 0.1), 0.6))
    return echo(dice, mix((latch, 0.7), (creak("door-open", 0.95, 34, 88), 0.8, 0.1)), 0.35, 0.1, 0.25, 3000)


def door_close():
    dice = Dice("door-close")
    slam = mix((ring(dice, 0.35, ((96, 1.2, 0.09), (170, 1, 0.06), (390, 0.6, 0.035), (820, 0.3, 0.02)), 0.05), 1), (sweep_noise(dice, 0.12, 700, 1.1) * strike(0.12, 0.001, 0.025), 0.7))
    return echo(dice, mix((creak("door-close", 0.45, 70, 40), 0.35), (slam, 1.1, 0.42), (ring(dice, 0.12, METAL[:4], 0.1), 0.25, 0.5)), 0.45, 0.13, 0.3, 2600)


def body_fall():
    dice = Dice("body-fall")
    return mix((flesh(dice, 1.6), 1), (flesh(dice, 1.2), 0.7, 0.13), (sweep_noise(dice, 0.5, [(0, 900), (1, 420)], 0.9) * shape(0.5, (0, 0), (0.25, 0.4), (1, 0)), 0.5, 0.05), (ring(dice, 0.2, METAL[:3], 0.1), 0.08, 0.15))


def heavy_thump():
    """Низький глухий поштовх під звуком зброї чи чарів у важкому ударі."""
    dice = Dice("heavy-thump")
    boom = glide(0.28, (0, 110), (0.25, 62), (1, 44)) * strike(0.28, 0.003, 0.07)
    return mix((boom, 1), (flesh(dice, 1.7), 0.55), (sweep_noise(dice, 0.09, 230, 1) * strike(0.09, 0.001, 0.02), 0.6))


def wound_thud():
    """Тихий удар усередині: шкода, що дійшла після вже показаного замаху."""
    dice = Dice("wound-thud")
    return tone_down(mix((flesh(dice, 1.1), 1), (ring(dice, 0.09, ((130, 1, 0.025),), 0.05), 0.35)), 1800)


TAKES = range(3)
STEP_MATERIALS = ("wood", "stone", "gravel", "grass", "puddle", "metal")
WORLD_SOUNDS = {
    "blade-hit": [lambda take=take: blade_hit(take) for take in TAKES], "pierce-hit": [lambda take=take: pierce_hit(take) for take in TAKES],
    "blunt-hit": [lambda take=take: blunt_hit(take) for take in TAKES], "blade-swing": [lambda take=take: blade_swing(take) for take in TAKES],
    "shield-block": [lambda take=take: shield_block(take) for take in TAKES], "arrow-loose": [lambda take=take: arrow_loose(take) for take in TAKES],
    "fire-hit": [fire_hit], "frost-hit": [frost_hit], "spark-hit": [spark_hit], "thunder-hit": [thunder_hit], "acid-hit": [acid_hit],
    "necrotic-hit": [necrotic_hit], "radiant-hit": [radiant_hit], "force-hit": [force_hit], "psychic-hit": [psychic_hit], "arcane-hit": [arcane_hit],
    **{f"step-{material}": [lambda material=material, take=take: step(material, take) for take in range(5)] for material in STEP_MATERIALS},
    "door-open": [door_open], "door-close": [door_close], "body-fall": [body_fall],
    "heavy-thump": [heavy_thump], "wound-thud": [wound_thud],
}


def loop_rain(is_roof):
    name, seconds = ("loop-roof", 9) if is_roof else ("loop-rain", 10)
    dice = Dice(name)
    if is_roof:
        drop = lambda d: ring(d, 0.05, [(d.uniform(320, 900), 1, 0.008), (d.uniform(1100, 1900), 0.35, 0.004)]) * d.uniform(0.1, 1) ** 2
        return mix((loop_noise(dice, seconds, 520, 1), 0.5), (scatter(dice, seconds, 1500, drop, is_loop=True), 0.32))
    drop = lambda d: ring(d, 0.02, [(d.uniform(2200, 7000), 1, 0.003)]) * d.uniform(0.05, 1) ** 2
    return mix((loop_noise(dice, seconds, 3300, 1.1) * sway(dice, seconds, 0.8, 1, (1, 3)), 0.55), (loop_noise(dice, seconds, 700, 1), 0.25), (scatter(dice, seconds, 2200, drop, is_loop=True), 0.3))


def loop_water():
    dice, seconds = Dice("loop-water"), 11
    bubble = lambda d: (lambda hz: glide(0.07, (0, hz), (1, hz * d.uniform(1.2, 1.9))) * strike(0.07, 0.006, 0.018))(d.uniform(240, 1100)) * d.uniform(0.1, 1) ** 1.6
    return mix((loop_noise(dice, seconds, 480, 0.9) * sway(dice, seconds, 0.6, 1, (2, 5, 9)), 0.7), (loop_noise(dice, seconds, 1900, 0.8) * sway(dice, seconds, 0.3, 1, (3, 7, 13)), 0.35), (scatter(dice, seconds, 420, bubble, is_loop=True), 0.35))


def loop_fire():
    dice, seconds = Dice("loop-fire"), 9
    snap = lambda d: (lambda size: strike(size * 5, 0.0004, size) * d.randn(count(size * 5)))(d.uniform(0.002, 0.008)) * d.uniform(0.05, 1) ** 2.4
    return mix((loop_noise(dice, seconds, 170, 0.9) * sway(dice, seconds, 0.45, 1, (4, 9, 17)), 0.75), (tone_down(scatter(dice, seconds, 210, snap, is_loop=True), 5200), 0.6), (loop_noise(dice, seconds, 1100, 0.8) * sway(dice, seconds, 0.1, 0.5, (6, 11)), 0.18))


def loop_wind():
    dice, seconds = Dice("loop-wind"), 14
    return mix((loop_noise(dice, seconds, 260, 0.6) * sway(dice, seconds, 0.3, 1, (1, 2, 5)), 0.9), (loop_noise(dice, seconds, 620, 0.22) * sway(dice, seconds, 0, 0.8, (2, 3, 7)), 0.4))


def loop_mill():
    """Колесо: лопаті б'ють воду рівно, вісь рипить раз на оберт."""
    dice, seconds, paddles = Dice("loop-mill"), 12, 8
    out = np.zeros(count(seconds))
    for index in range(paddles):
        slap = mix((sweep_noise(dice, 0.7, [(0, 900), (0.3, 480), (1, 320)], 0.9) * shape(0.7, (0, 0), (0.1, 1), (1, 0)), 0.55), (ring(dice, 0.3, WOOD, 0.1), 0.35))
        np.add.at(out, (count(index * seconds / paddles) + np.arange(len(slap))) % len(out), slap)
    for at, long in ((1.1, 1.3), (6.8, 1.6)):
        moan = creak(f"axle-{at}", long, 24, 52)
        np.add.at(out, (count(at) + np.arange(len(moan))) % len(out), moan * 0.6)
    return out + loop_noise(dice, seconds, 420, 0.9) * 0.22


LOOPS = {"loop-rain": lambda: loop_rain(False), "loop-roof": lambda: loop_rain(True), "loop-water": loop_water, "loop-fire": loop_fire, "loop-wind": loop_wind, "loop-mill": loop_mill}
