"""Свічники, лампи й люстра."""
import math

from kit import curve
from parts import bind_iron, draw_candle, draw_chain


# висоти свічок люстри: ті самі, що в prop-lights.ts
CANDLES = (0.118, 0.092, 0.134, 0.081, 0.11, 0.139, 0.098, 0.126)


def candlestick(kit):
    kit.use("gold", (0.8, 0.68, 0.5), wear=0.5)
    kit.lathe([(0, 0.004), (0.058, 0.0), (0.064, 0.003), (0.066, 0.009), (0.061, 0.015), (0.05, 0.018), (0.043, 0.024), (0.034, 0.028), (0.021, 0.034), (0.0135, 0.043), (0.011, 0.052),
               (0.0135, 0.057), (0.019, 0.062), (0.0135, 0.067), (0.0098, 0.073), (0.0092, 0.09), (0.012, 0.104), (0.018, 0.113), (0.0205, 0.121), (0.018, 0.129), (0.0115, 0.136),
               (0.0092, 0.144), (0.013, 0.15), (0.03, 0.155), (0.041, 0.161), (0.043, 0.166), (0.039, 0.166), (0.027, 0.161), (0.016, 0.161), (0.0165, 0.17), (0.0185, 0.183), (0.0205, 0.186), (0.0195, 0.19), (0.0145, 0.19), (0, 0.176)], 26)
    draw_candle(kit, 0, 0.178, 0, 0.0135, 0.105)


def draw_holder(kit, x, y, z, high):
    """Тарілочка, шпичак і свічка на кованому ріжку."""
    bind_iron(kit)
    with kit.at(x, y, z):
        kit.lathe([(0, -0.01), (0.018, 0), (0.044, 0.007), (0.052, 0.017), (0.036, 0.011), (0.019, 0.009), (0.0205, 0.038), (0, 0.036)], 12)
    draw_candle(kit, x, y + 0.03, z, 0.0155, high, sides=9, drips=1)


def candelabra(kit):
    bind_iron(kit)
    for foot in range(3):
        with kit.at(yaw=foot / 3 * math.tau + math.pi):
            kit.tube(curve([(0, 0.27, 0.012), (0, 0.2, 0.07), (0, 0.13, 0.17), (0, 0.045, 0.235), (0, 0.012, 0.285), (0, 0.045, 0.315), (0, 0.072, 0.285), (0, 0.055, 0.262)], 22), [0.014] * 14 + [0.013, 0.012, 0.011, 0.01, 0.009, 0.008, 0.007, 0.006, 0.005], 7)
            with kit.upto(1):
                kit.tube(curve([(0, 0.16, 0.02), (0, 0.1, 0.06), (0, 0.085, 0.12), (0, 0.118, 0.148), (0, 0.13, 0.12)], 12), 0.0065, 5)
    kit.lathe([(0.012, 0.19), (0.026, 0.2), (0.03, 0.215), (0.03, 0.27), (0.024, 0.285), (0.014, 0.295)], 14)
    # кручений стрижень
    for strand in range(4):
        with kit.upto(0):
            kit.tube([(math.cos(strand * math.pi / 2 + share * 21) * 0.0085, 0.29 + share * 0.83, math.sin(strand * math.pi / 2 + share * 21) * 0.0085) for share in (index / 36 for index in range(37))], 0.0078, 4, caps=False)
    with kit.since(1):
        kit.tube([(0, 0.29, 0), (0, 1.12, 0)], 0.0155, 6)
    for y in (0.7, 1.12):
        kit.lathe([(0.012, y - 0.03), (0.022, y - 0.022), (0.03, y), (0.022, y + 0.022), (0.012, y + 0.03)], 14)
    kit.tube([(0, 1.14, 0), (0, 1.45, 0)], 0.012, 8, caps=False)
    draw_holder(kit, 0, 1.46, 0, 0.17)
    for arm in range(4):
        with kit.at(yaw=arm * math.pi / 2 + math.pi / 4):
            bind_iron(kit)
            kit.tube(curve([(0, 1.15, 0.01), (0, 1.1, 0.08), (0, 1.12, 0.18), (0, 1.22, 0.245), (0, 1.325, 0.25)], 14), 0.0105, 7)
            with kit.upto(1):
                kit.tube(curve([(0, 1.32, 0.01), (0, 1.27, 0.06), (0, 1.19, 0.09), (0, 1.17, 0.05), (0, 1.205, 0.035)], 12), 0.0065, 4)
            draw_holder(kit, 0, 1.335, 0.25, (0.13, 0.155, 0.11, 0.145)[arm])


def chandelier(kit):
    """Коротко підвішена до бруса під стелею: на оглядах згори зникає разом із перекриттям."""
    radius, y = 0.46, 0.11
    for part in range(2):
        kit.wood("timber", 0.7)
        kit.box((0, y + part * 0.004, 0), (0.07 if part else radius * 2, 0.055, radius * 2 if part else 0.07), 0.009, rough=0.003)
    parts = 10
    for part in range(parts):
        start, end = part / parts * math.tau, (part + 1) / parts * math.tau
        kit.wood("timber", 0.82)
        rim = [(math.sin(start + (end - start) * share / 4) * out, math.cos(start + (end - start) * share / 4) * out) for out, shares in ((radius + 0.03, range(5)), (radius - 0.045, range(4, -1, -1))) for share in shares]
        with kit.at(0, y, 0, pitch=math.pi / 2):
            kit.plate(rim[::-1], 0.062, 0.006, rough=0.002)
    bind_iron(kit)
    for low in (y - 0.022, y + 0.022):
        kit.lathe([(radius + 0.02, low - 0.011), (radius + 0.035, low - 0.01), (radius + 0.035, low + 0.01), (radius + 0.02, low + 0.011)], 36)
    with kit.at(0, 0, 0):
        kit.lathe([(0, 0.0), (0.014, 0.008), (0.02, 0.022), (0.012, 0.036), (0.012, 0.044), (0.05, 0.062), (0.055, 0.08), (0.055, 0.146), (0.02, 0.158), (0, 0.16)], 16)
    for index in range(8):
        turn = (index + 0.5) / 8 * math.tau
        bind_iron(kit)
        kit.stud((math.sin(turn) * (radius + 0.035), y, math.cos(turn) * (radius + 0.035)), (math.sin(turn), 0, math.cos(turn)), 0.013)
        draw_holder(kit, math.sin(turn) * (radius - 0.008), y + 0.042, math.cos(turn) * (radius - 0.008), CANDLES[index])
    kit.use("iron", (0.36, 0.35, 0.33), wear=0.4)
    for index in range(4):
        turn = index * math.pi / 2
        reach = radius - 0.075
        draw_chain(kit, (math.sin(turn) * reach, y + 0.034, math.cos(turn) * reach), (math.sin(turn) * 0.03, 0.425, math.cos(turn) * 0.03), 0.09, 0.0068)
    kit.lathe([(0.0, 0.41), (0.03, 0.415), (0.042, 0.432), (0.03, 0.447), (0.012, 0.455), (0, 0.458)], 14)
    draw_chain(kit, (0, 0.45, 0), (0, 0.54, 0), 0.07, 0.008)
    kit.wood("timber", 0.62)
    kit.box((0, 0.595, 0), (0.62, 0.09, 0.13), 0.012, rough=0.003)
    bind_iron(kit)
    kit.box((0, 0.547, 0), (0.17, 0.008, 0.1), 0.002)
    for x in (-0.062, 0.062):
        kit.stud((x, 0.543, 0), (0, -1, 0), 0.012)


def oil_lamp(kit):
    brass = (0.78, 0.62, 0.42)
    kit.use("gold", brass, wear=0.6)
    kit.lathe([(0, 0.002), (0.038, 0), (0.042, 0.005), (0.036, 0.013), (0.022, 0.019), (0.018, 0.026), (0.034, 0.033), (0.053, 0.046), (0.059, 0.06), (0.056, 0.071), (0.042, 0.081), (0.028, 0.085), (0.027, 0.09), (0, 0.094)], 24)
    kit.lathe([(0.02, 0.087), (0.03, 0.088), (0.029, 0.093), (0.018, 0.1), (0.008, 0.106), (0.0055, 0.111), (0.0095, 0.119), (0.007, 0.127), (0, 0.13)], 16)
    kit.tube(curve([(0, 0.053, -0.035), (0, 0.054, -0.075), (0, 0.066, -0.112), (0, 0.086, -0.136)], 10), [0.027, 0.025, 0.022, 0.02, 0.0175, 0.0155, 0.014, 0.013, 0.0125, 0.0135, 0.0145], 12)
    kit.tube(curve([(0, 0.075, 0.045), (0, 0.098, 0.075), (0, 0.092, 0.115), (0, 0.055, 0.118), (0, 0.033, 0.085), (0, 0.04, 0.052)], 18), 0.0056, 7)
    kit.use("cloth", (0.1, 0.08, 0.07), wear=0)
    kit.tube([(0, 0.082, -0.133), (0, 0.093, -0.141), (0.001, 0.099, -0.143)], [0.006, 0.005, 0.0035], 6)


MODELS = {"candlestick": candlestick, "candelabra": candelabra, "chandelier": chandelier, "oilLamp": oil_lamp}
