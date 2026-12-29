"""Голова героя: середнє обличчя ICT-FaceKit, вага його рис із faces.json і трохи ручного ліплення."""
from pathlib import Path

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

KIT = np.load(LAB / "head-faces.npz")
NAMES = [str(name).replace("_L", "").replace("_R", "") for name in KIT["names"]]
DESIGN = json.loads((Path(__file__).parent / "faces.json").read_text())
FACES = {name: (np.array(face["mix"]), np.array([face["calm"].get(part, 0) for part in NAMES])) for name, face in DESIGN["faces"].items()}
SLIDERS = {name: np.array(mix) for name, mix in DESIGN["sliders"].items()}
BALLS = json.loads((LAB / "head-eyes.json").read_text())


def find_hold(v):
    """Череп і шия майже однакові в усіх: на них сидять зачіски, шоломи й коміри."""
    skull = np.maximum(ease(0.045, 0.0, v[:, 2]) * ease(0.775, 0.800, v[:, 1]), ease(0.805, 0.845, v[:, 1]))
    return ease(0.600, 0.655, v[:, 1] + 0.35 * np.clip(0.03 - v[:, 2], 0, 0.1)) * (1 - 0.75 * skull)


NARROW, CLOSER = 0.055, 0.0012


def settle(p, eyes):
    """Середнє обличчя ICT ширше за людські мірки: звужуємо передню частину, а око з повіками рухаємо цілим."""
    side = np.sign(p[:, 0]); wide = -NARROW * np.abs(p[:, 0]) * ease(0.025, 0.095, p[:, 2]) * find_hold(p)
    for eye in eyes:
        near = ease(0.040, 0.019, np.linalg.norm((p - eye) * [1, 1.25, 0.8], axis=1)) * (side == np.sign(eye[0]))
        wide += (-NARROW * abs(eye[0]) - CLOSER - wide) * near
    out = p.copy(); out[:, 0] += side * wide
    return out


def list_mix(name, slider=None):
    mix, calm = FACES[name]
    return (mix if slider is None else mix + SLIDERS[slider]), calm


def place_eyes(mix):
    eyes = np.array([ball["center"] for ball in BALLS]) + np.einsum("k,skx->sx", mix, KIT["eyeIdent"])
    return eyes, settle(eyes, eyes)


def move_eyes(name, slider=None):
    return place_eyes(list_mix(name, slider)[0])[1] - np.array([ball["center"] for ball in BALLS])


def move_face(v, name, slider=None):
    """Риси разом зі спокійним виразом; повіки після цього обходять око, а не ріжуть його."""
    mix, calm = list_mix(name, slider)
    raw, eyes = place_eyes(mix)
    moved = settle(v + np.tensordot(mix, KIT["ident"], 1) * find_hold(v)[:, None] + np.tensordot(calm, KIT["expr"], 1), raw)
    for ball, eye in zip(BALLS, eyes):
        away = v - ball["center"]; far = np.linalg.norm(away, axis=1); near = far < ball["radius"] + 0.004
        spread = moved[near] - eye; reach = np.linalg.norm(spread, axis=1)
        need = np.minimum(far[near], ball["radius"] + 0.0009)
        moved[near] += spread * (np.maximum(need / reach, 1) - 1)[:, None]
    return moved - v


def find_eyes(face="base"):
    return [dict(center=(np.array(ball["center"]) + move).tolist(), radius=ball["radius"]) for ball, move in zip(BALLS, move_eyes(face))]


EYE = tuple(np.mean([np.array(eye["center"]) * [side, 1, 1] for eye, side in zip(find_eyes(), (1, -1))], 0))


def find_ears(v):
    side = np.abs(v[:, 0]); y = (v[:, 1] - 0.745) / 0.05; z = (v[:, 2] - 0.025) / 0.05
    terms = np.stack([y ** i * z ** j for i in range(4) for j in range(4 - i)], 1)
    around = (side > 0.045) & (np.abs(y) < 1.5) & (np.abs(z) < 1.5) & ((np.abs(z) > 0.72) | (y > 0.85) | (y < -0.8))
    skull = terms @ np.linalg.lstsq(terms[around], side[around], rcond=None)[0]
    return ease(0.0025, 0.0085, side - skull) * ease(0.012, 0.019, v[:, 2]) * (np.abs(y) < 1.2) * (np.abs(z) < 1.1)

def draw_tip(c, apex, move, reach, sharp=1.85, blunt=0.0016):
    """Край завитка тягнеться до кінчика, а глибина мушлі лишається природною."""
    v = c.v; ear = find_ears(v); side = np.sign(v[:, 0]); way = np.array(move)
    along = way[1:] / np.linalg.norm(way[1:]); off = v[:, 1:] - np.array(apex)
    far = off @ along; aside = off @ np.array([-along[1], along[0]])
    d = np.sqrt((far * np.where(far < 0, 0.80, 1)) ** 2 + (aside * 1.12) ** 2 + blunt ** 2) - blunt
    w = np.clip(1 - d / reach, 0, 1) ** sharp * ear
    v += np.stack([side * way[0] * w, way[1] * w, way[2] * w], 1)

def shape_ears(c):
    draw_tip(c, (0.7690, 0.0280), (0.0015, 0.0130, -0.0090), 0.034)

def fill_sockets(c):
    """Над внутрішнім кутом ока складка ICT провалюється на 23 мм: заповнюємо її до поверхні між бровою та повікою."""
    x, y, z = np.abs(c.v[:, 0]), c.v[:, 1], c.v[:, 2]
    brow = np.interp(x, [.012, .017, .021, .028, .036, .046, .056], [.152, .1520, .1510, .1490, .1455, .1395, .131])
    lid = np.interp(x, [.012, .017, .021, .028, .036, .046, .056], [.143, .1405, .1405, .1415, .1405, .1345, .124])
    skin = lid + (brow - lid) * np.clip((y - .7735) / .0085, 0, 1)
    where = ease(.012, .018, x) * ease(.056, .046, x) * ease(.7725, .7755, y) * ease(.7850, .7825, y) * ease(.118, .126, z)
    c.v[:, 2] += where * .72 * np.maximum(skin - z, 0)


def sculpt(v, ears=shape_ears):
    c = Clay(v + move_face(v, "base"))
    fill_sockets(c)
    ears(c)
    return c.v


if __name__ == "__main__":
    v, q, _ = load("head2"); write(sculpt(v), q, find_eyes())
