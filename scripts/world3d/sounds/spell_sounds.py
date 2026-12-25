"""Чари й дотики. Кожна функція повертає один звук."""
import numpy as np
from voices import Dice, clock, count, echo, glide, mix, ring, scatter, shape, strike, sweep_noise, tone_down


def crackle(name, seconds, amount, density=None, bright=2600):
    def snap(dice):
        size = dice.uniform(0.002, 0.009)
        return strike(size * 5, 0.0004, size) * dice.randn(count(size * 5)) * dice.uniform(0.15, 1) ** 2
    dice = Dice(name)
    return tone_down(scatter(dice, seconds, amount, snap, density), [500, bright * 2], "bandpass", 1)


def chime(dice, hz, seconds, decay=0.3, partials=((1, 1), (2.76, 0.35), (5.4, 0.16), (8.9, 0.06))):
    return ring(dice, seconds, [(hz * at, level, decay / at ** 0.6) for at, level in partials]) * np.minimum(1, clock(seconds) / 0.002)


def vowel(name, seconds, pitch, formants, rough=0.02):
    """Голос без слів: імпульси зв'язок крізь дві-три форманти, що рухаються."""
    dice = Dice(name)
    wobble = 1 + rough * np.interp(clock(seconds), np.linspace(0, seconds, 40), dice.randn(40))
    base = np.exp(shape(seconds, *[(at, np.log(hz)) for at, hz in pitch])) * wobble
    phase = 2 * np.pi * np.cumsum(base) / 44100
    out = np.zeros(count(seconds))
    for part in range(1, 34):
        hz = base * part
        gain = sum(level * np.exp(-0.5 * ((hz - np.interp(clock(seconds) / seconds, *zip(*path))) / width) ** 2) for path, level, width in formants)
        out += np.sin(phase * part) * (gain + 0.02) / part ** 0.35
    return out


def fire_gather():
    dice = Dice("fire-gather")
    air = sweep_noise(dice, 0.42, [(0, 260), (1, 900)], 0.9) * shape(0.42, (0, 0), (0.75, 1), (1, 0.15))
    return mix((air, 1), (crackle("fire-gather", 0.42, 26, lambda at: at), 1.1), (glide(0.42, (0, 70), (1, 150)) * shape(0.42, (0, 0), (0.8, 0.5), (1, 0)), 1))


def fire_launch():
    dice = Dice("fire-launch")
    rush = sweep_noise(dice, 0.55, [(0, 1500), (0.25, 900), (1, 260)], 0.8) * shape(0.55, (0, 0), (0.06, 1), (0.4, 0.45), (1, 0))
    return mix((rush, 1), (glide(0.3, (0, 190), (1, 60)) * strike(0.3, 0.008, 0.08), 0.8), (crackle("fire-launch", 0.55, 20), 0.5))


def fire_burst():
    dice = Dice("fire-burst")
    thump = glide(1.5, (0, 86), (0.12, 46), (1, 27)) * strike(1.5, 0.012, 0.34)
    body = sweep_noise(dice, 2.1, [(0, 900), (0.08, 520), (0.35, 210), (1, 90)], 1.3) * shape(2.1, (0, 0), (0.012, 1), (0.1, 0.72), (0.35, 0.3), (1, 0))
    slap = sweep_noise(dice, 0.09, 1900, 1.2) * strike(0.09, 0.001, 0.02)
    roar = sweep_noise(dice, 1.4, [(0, 300), (0.4, 420), (1, 160)], 0.8) * shape(1.4, (0, 0), (0.25, 0.7), (1, 0))
    return echo(dice, mix((thump, 1.5), (body, 1), (slap, 0.35), (roar, 0.55, 0.06), (crackle("burst-tail", 2.0, 90, lambda at: 1 - at), 0.35, 0.12)), 0.9, 0.3, 0.25, 1400)


def fire_embers():
    dice = Dice("fire-embers")
    hiss = sweep_noise(dice, 2.4, [(0, 700), (1, 2400)], 0.9) * shape(2.4, (0, 0), (0.1, 0.35), (1, 0))
    return mix((crackle("embers", 2.4, 130, lambda at: (1 - at) ** 1.5), 1), (hiss, 0.4))


def arcane_gather():
    dice = Dice("arcane-gather")
    grains = scatter(dice, 0.5, 16, lambda d: chime(d, d.choice([880, 1175, 1319, 1760, 2349]), 0.22, 0.06) * d.uniform(0.3, 1), lambda at: at)
    hum = glide(0.5, (0, 180), (1, 360)) * shape(0.5, (0, 0), (0.8, 0.6), (1, 0))
    return mix((grains, 0.4), (hum, 0.35), (sweep_noise(dice, 0.5, [(0, 900), (1, 3600)], 0.5) * shape(0.5, (0, 0), (0.85, 0.5), (1, 0)), 0.7))


MISSILE_NOTES = (1175, 1397, 1568, 1865, 2093)


def missile_note(hz):
    dice = Dice(f"missile-{hz}")
    zip_by = sweep_noise(dice, 0.3, [(0, hz * 0.8), (0.5, hz * 1.9), (1, hz * 1.1)], 0.35) * shape(0.3, (0, 0), (0.35, 0.8), (1, 0))
    return echo(dice, mix((zip_by, 0.7), (chime(dice, hz, 0.55, 0.16), 0.6, 0.02), (glide(0.12, (0, hz * 1.5), (1, hz)) * strike(0.12, 0.002, 0.03), 0.35)), 0.5, 0.16, 0.25, 7000)


def eldritch_launch():
    dice = Dice("eldritch-launch")
    growl = glide(0.5, (0, 118), (0.2, 78), (1, 44)) * (1 + 0.7 * glide(0.5, (0, 41), (1, 26))) * strike(0.5, 0.006, 0.16)
    tear = sweep_noise(dice, 0.42, [(0, 2600), (0.3, 700), (1, 240)], 0.7) * shape(0.42, (0, 0), (0.04, 1), (0.35, 0.4), (1, 0))
    return mix((growl, 1), (tear, 0.75))


def eldritch_hit():
    dice = Dice("eldritch-hit")
    punch = glide(0.4, (0, 150), (0.25, 62), (1, 40)) * strike(0.4, 0.002, 0.09)
    air = sweep_noise(dice, 0.35, [(0, 1300), (0.4, 420), (1, 200)], 1) * strike(0.35, 0.001, 0.07)
    return mix((punch, 1.2), (air, 0.9), (chime(dice, 233, 0.5, 0.14, ((1, 1), (1.41, 0.7), (2.83, 0.3))), 0.3))


def spell_pass():
    dice = Dice("spell-pass")
    return sweep_noise(dice, 0.45, [(0, 700), (0.45, 1700), (1, 420)], 0.45) * shape(0.45, (0, 0), (0.45, 1), (1, 0))


def buzz(name, seconds, pace, bright):
    dice = Dice(name)
    gate = np.interp(clock(seconds), np.linspace(0, seconds, int(seconds * pace)), dice.uniform(0, 1, int(seconds * pace)) ** 3)
    return tone_down(np.sign(np.sin(2 * np.pi * 96 * clock(seconds))) * 0.3 + dice.randn(count(seconds)) * 0.5, [bright * 0.35, bright], "bandpass", 1) * gate


def spark_gather():
    return mix((buzz("spark-gather", 0.4, 90, 6000) * shape(0.4, (0, 0), (0.85, 1), (1, 0.2)), 1), (glide(0.4, (0, 400), (1, 1900)) * shape(0.4, (0, 0), (0.9, 0.12), (1, 0)), 1))


def lightning_crack():
    dice = Dice("lightning-crack")
    crack = scatter(dice, 0.14, 26, lambda d: strike(0.02, 0.0002, 0.004) * d.randn(count(0.02)) * d.uniform(0.4, 1), lambda at: 1 - at)
    slap = sweep_noise(dice, 0.3, [(0, 3800), (0.2, 1500), (1, 420)], 1.2) * strike(0.3, 0.0008, 0.045)
    rumble = sweep_noise(dice, 1.7, [(0, 190), (1, 62)], 0.8) * shape(1.7, (0, 0), (0.05, 0.9), (0.2, 0.45), (0.33, 0.7), (0.6, 0.25), (1, 0))
    return mix((crack, 0.8), (slap, 1.2), (rumble, 0.6, 0.03), (buzz("after", 0.7, 45, 5000) * shape(0.7, (0, 0.5), (1, 0)), 0.35, 0.12))


def frost_gather():
    dice = Dice("frost-gather")
    ticks = scatter(dice, 0.5, 22, lambda d: chime(d, d.uniform(2600, 6200), 0.12, 0.03) * d.uniform(0.2, 1), lambda at: at)
    return mix((sweep_noise(dice, 0.5, [(0, 1200), (1, 4200)], 0.5) * shape(0.5, (0, 0), (0.85, 0.7), (1, 0.1)), 1), (ticks, 0.3))


def frost_blast():
    dice = Dice("frost-blast")
    wind = sweep_noise(dice, 1.5, [(0, 700), (0.12, 2600), (0.5, 1500), (1, 600)], 0.7) * shape(1.5, (0, 0), (0.06, 1), (0.4, 0.55), (1, 0))
    howl = sweep_noise(dice, 1.4, [(0, 420), (0.3, 760), (1, 380)], 0.12) * shape(1.4, (0, 0), (0.2, 0.7), (1, 0))
    growth = scatter(dice, 1.1, 60, lambda d: ring(d, 0.09, [(d.uniform(1800, 5200), 1, 0.014), (d.uniform(600, 1100), 0.7, 0.01)]) * d.uniform(0.2, 1), lambda at: 1 - at * 0.7)
    return mix((wind, 1), (howl, 0.35), (growth, 0.45, 0.08), (glide(0.4, (0, 95), (1, 45)) * strike(0.4, 0.004, 0.1), 0.6))


def ice_settle():
    dice = Dice("ice-settle")
    return echo(dice, scatter(dice, 1.7, 34, lambda d: chime(d, d.uniform(1900, 5200), 0.3, 0.06) * d.uniform(0.1, 1) ** 1.5, lambda at: 1 - at), 0.6, 0.2, 0.3, 8000)


def mist(is_out):
    dice = Dice("mist")
    air = sweep_noise(dice, 0.7, [(0, 380), (0.7, 2100), (1, 3000)], 0.5) * shape(0.7, (0, 0), (0.72, 1), (0.8, 0.2), (1, 0))
    bell = echo(dice, chime(dice, 1319, 0.6, 0.14) * 0.6 + chime(dice, 1976, 0.6, 0.1) * 0.35, 0.4, 0.14, 0.4, 7000)
    rising = mix((air, 1), (glide(0.6, (0, 140), (1, 420)) * shape(0.6, (0, 0), (0.85, 0.35), (1, 0)), 1))
    return mix((rising, 1), (bell, 0.25, 0.42)) if is_out else mix((rising[::-1], 1), (bell, 0.3))


def shield_glass():
    dice = Dice("shield-glass")
    body = ring(dice, 1.1, [(523, 1, 0.2), (784, 0.8, 0.26), (1245, 0.7, 0.2), (2217, 0.5, 0.13), (3520, 0.35, 0.08), (5274, 0.2, 0.05)])
    return echo(dice, mix((body, 0.5), (sweep_noise(dice, 0.05, 3400, 0.9) * strike(0.05, 0.0005, 0.01), 0.6), (glide(0.2, (0, 210), (1, 120)) * strike(0.2, 0.002, 0.05), 0.6)), 0.6, 0.2, 0.3, 7000)


def weave_hum():
    t = 0.9
    dice = Dice("weave-hum")
    voices = sum(glide(t, (0, hz * 0.94), (1, hz)) * level for hz, level in ((220, 1), (331, 0.7), (442, 0.6), (663, 0.35)))
    return mix((voices * shape(t, (0, 0), (0.3, 1), (0.9, 0.8), (1, 0)) * (1 + 0.35 * glide(t, (0, 9), (1, 15))), 0.4), (sweep_noise(dice, t, [(0, 1400), (1, 2600)], 0.3) * shape(t, (0, 0), (0.5, 0.4), (1, 0)), 0.6))


def weave_cut():
    """Обрив: гудіння з'їжджає вниз і зникає на півслові, лишається сухий тріск."""
    dice = Dice("weave-cut")
    snap = sweep_noise(dice, 0.06, 2800, 1) * strike(0.06, 0.0004, 0.012)
    fall = sum(glide(0.16, (0, hz), (1, hz * 0.4)) for hz in (220, 331, 442)) * shape(0.16, (0, 1), (0.7, 0.8), (0.75, 0), (1, 0))
    shards = scatter(dice, 0.45, 12, lambda d: chime(d, d.uniform(900, 2600), 0.16, 0.035) * d.uniform(0.2, 1), lambda at: 1 - at)
    return mix((snap, 1), (fall, 0.3), (shards, 0.35, 0.02))


def weave_hold():
    dice = Dice("weave-hold")
    return mix((chime(dice, 196, 0.7, 0.22, ((1, 1), (1.5, 0.5), (2.02, 0.4))), 0.7), (sweep_noise(dice, 0.12, 600, 0.8) * strike(0.12, 0.002, 0.03), 0.6))


def heal_breath():
    dice = Dice("heal-breath")
    breath = sweep_noise(dice, 1.4, [(0, 700), (0.35, 1300), (1, 600)], 0.45) * shape(1.4, (0, 0), (0.3, 0.8), (1, 0))
    chord = sum(glide(1.5, (0, hz), (1, hz)) * shape(1.5, (0, 0), (0.25 + at * 0.12, 1), (1, 0)) for at, hz in enumerate((392, 494, 587)))
    bells = mix(*[(chime(dice, hz, 0.8, 0.24), 0.4, at) for hz, at in ((784, 0.18), (988, 0.36), (1175, 0.56))])
    return echo(dice, mix((breath, 0.6), (chord, 0.22), (bells, 0.35)), 0.8, 0.3, 0.35, 5000)


def spirits_rise():
    dice = Dice("spirits-rise")
    voices = [vowel(f"spirit-{index}", 2.4, [(0, hz * 0.97), (0.5, hz), (1, hz * 0.98)], [([(0, 420), (0.5, 620), (1, 380)], 1, 90), ([(0, 900), (0.5, 1150), (1, 800)], 0.5, 120)], 0.008) for index, hz in enumerate((196, 294, 392))]
    choir = sum(voices) * shape(2.4, (0, 0), (0.3, 1), (0.65, 0.75), (1, 0))
    return echo(dice, mix((choir, 0.12), (sweep_noise(dice, 2.4, [(0, 500), (0.4, 1500), (1, 700)], 0.5) * shape(2.4, (0, 0), (0.3, 0.7), (1, 0)), 0.5)), 1, 0.4, 0.5, 3500)


def veil_fall():
    dice = Dice("veil-fall")
    cloth = sweep_noise(dice, 1.2, [(0, 3200), (0.5, 1500), (1, 500)], 0.5) * shape(1.2, (0, 0), (0.15, 0.9), (1, 0)) * (1 + 0.3 * glide(1.2, (0, 13), (1, 6)))
    return mix((cloth, 1), (sum(glide(1.2, (0, hz), (1, hz * 0.5)) for hz in (988, 1319)) * shape(1.2, (0, 0), (0.2, 0.18), (1, 0)), 1))


def mock_voice():
    says = [(230, 700, 1200), (300, 420, 2000), (190, 520, 900)]
    parts = []
    for index, (pitch, first, second) in enumerate(says):
        said = vowel(f"mock-{index}", 0.17, [(0, pitch * 1.15), (0.4, pitch * 1.3), (1, pitch * 0.8)], [([(0, first * 0.6), (0.3, first), (1, first * 0.9)], 1, 110), ([(0, second * 1.2), (1, second)], 0.7, 150)], 0.03)
        parts.append((said * shape(0.17, (0, 0), (0.12, 1), (0.6, 0.7), (1, 0)), 0.3, index * 0.15))
    return echo(Dice("mock"), mix(*parts), 0.3, 0.09, 0.3, 4500)


def mock_sting():
    dice = Dice("mock-sting")
    clash = sum(chime(dice, hz, 0.8, 0.2, ((1, 1), (2, 0.5), (3.01, 0.3), (4.2, 0.14))) for hz in (466, 494, 659, 698))
    slide = glide(0.4, (0, 700), (1, 330)) * shape(0.4, (0, 0), (0.1, 0.5), (1, 0))
    return echo(dice, mix((clash, 0.3), (slide, 0.35, 0.05)), 0.4, 0.14, 0.25, 5000)


SPELL_SOUNDS = {
    "fire-gather": [fire_gather], "fire-launch": [fire_launch], "fire-burst": [fire_burst], "fire-embers": [fire_embers],
    "arcane-gather": [arcane_gather], "missile-note": [lambda hz=hz: missile_note(hz) for hz in MISSILE_NOTES],
    "eldritch-launch": [eldritch_launch], "eldritch-hit": [eldritch_hit], "spell-pass": [spell_pass],
    "spark-gather": [spark_gather], "lightning-crack": [lightning_crack], "frost-gather": [frost_gather], "frost-blast": [frost_blast], "ice-settle": [ice_settle],
    "mist-out": [lambda: mist(True)], "mist-in": [lambda: mist(False)], "shield-glass": [shield_glass],
    "weave-hum": [weave_hum], "weave-cut": [weave_cut], "weave-hold": [weave_hold], "heal-breath": [heal_breath], "spirits-rise": [spirits_rise],
    "veil-fall": [veil_fall], "mock-voice": [mock_voice], "mock-sting": [mock_sting],
}
