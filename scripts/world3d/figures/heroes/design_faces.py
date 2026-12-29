"""Обличчя за мірками: для кожного задано, куди зсунути риси (мм від середнього), а вагу 100 рис ICT добирає найменша похибка."""
import sys
from pathlib import Path

from lab_write import *

FACE_KIT = np.load(LAB / "head-faces.npz")
NAMES = [str(name) for name in FACE_KIT["names"]]

# Точка на середньому обличчі, мм: x вправо від середини, y угору, z уперед.
MARKS = dict(
    chin=(0, 654, 136), chinSide=(18, 657, 128), jaw=(58, 690, 65), jawMid=(44, 672, 100), hollow=(48, 705, 115), cheek=(36, 728, 135), cheekbone=(58, 744, 105),
    temple=(66, 790, 85), forehead=(0, 822, 145), browIn=(14, 787, 150), browMid=(35, 790, 143), browOut=(54, 786, 126),
    bridge=(0, 766.7, 149.3), noseMid=(0, 750, 160), tip=(0, 731.8, 171), wing=(17, 723, 150), noseBase=(0, 716.4, 155),
    eyeOut=(49, 764.7, 130.4), eyeIn=(20.1, 762.6, 136), lidUp=(35, 770, 140.5), lidLow=(35, 759.5, 138.5),
    mouth=(26.2, 693.2, 140.8), lipTop=(7.7, 704.2, 157.5), lipMid=(0, 694, 158), lipLow=(8, 682.4, 152.5),
)
# Без eyeWide верхня повіка лежить на зіниці, і кожне обличчя сонне.
CALM = dict(eyeWide=.36, eyeSquint=.25, mouthSmile=.06)
WANTED = dict(
    base=(dict(mouth=(1, 0, 0), jaw=(1, -1, 0), jawMid=(0, -1, 0), hollow=(-2, 0, -2), chin=(0, -3, 4), chinSide=(1, -2, 3), cheekbone=(1, 1, 1), bridge=(0, 0, 4), noseMid=(0, 0, 5), tip=(0, 0, 3), wing=(-2, 0, 0), browIn=(0, -3, 3), browMid=(0, -3, 3), browOut=(1, -2, 2), eyeOut=(0, .5, 0), lipTop=(0, -.6, 0), lipLow=(0, .6, 0)), CALM),
    bard=(dict(jaw=(-3, 0, 0), jawMid=(-3, 0, 0), hollow=(-3, 0, -2), chin=(0, -4, 5), chinSide=(-2, -3, 3), cheekbone=(2, 2, 2), bridge=(0, 0, 5), noseMid=(0, 0, 5), tip=(0, 0, 3), wing=(-3, 0, 0), browIn=(0, -4, 3), browMid=(0, -3, 3), browOut=(1, -1, 2), eyeOut=(1, 1.5, 0), mouth=(2, 1, 0), lipTop=(0, 0, .5), lipLow=(0, -.4, .5)), dict(CALM, mouthSmile=.14)),
    warrior=(dict(jaw=(5, -3, 0), jawMid=(5, -3, 2), hollow=(1, 0, -3), chin=(0, -5, 5), chinSide=(5, -4, 4), cheekbone=(4, 0, 2), bridge=(0, 0, 3), noseMid=(0, 0, 6), tip=(0, -2, 3), wing=(1, 0, 0), browIn=(0, -5, 5), browMid=(0, -4, 5), browOut=(2, -4, 4), eyeOut=(1, -1, 0), lidUp=(0, .6, 0), mouth=(3, -1, 0), lipTop=(0, -1.6, -1), lipLow=(0, 1.2, -.5)), dict(CALM, browDown=.15, eyeSquint=.30)),
    dwarf=(dict(jaw=(8, 2, 0), jawMid=(7, 2, 0), hollow=(5, 0, 2), chin=(0, 5, 4), chinSide=(5, 4, 3), cheek=(3, 1, 4), cheekbone=(7, 0, 3), temple=(4, 0, 0), bridge=(0, 0, 3), noseMid=(2, 0, 7), tip=(0, -3, 9), wing=(6, -1, 2), browIn=(0, -4, 6), browMid=(0, -4, 6), browOut=(3, -4, 4), eyeOut=(2, -1, -1), lidUp=(0, .6, 0), mouth=(2, 0, 0), lipTop=(0, -1.5, -1), lipLow=(0, 1, 0)), dict(CALM, eyeSquint=.28, browDown=.12, cheekSquint=.2)),
    orc=(dict(jaw=(11, -3, 2), jawMid=(11, -3, 4), hollow=(5, 0, 2), chin=(0, -4, 8), chinSide=(8, -4, 8), cheekbone=(7, 1, 3), temple=(2, 0, 0), bridge=(0, 0, -3), noseMid=(3, 0, -3), tip=(0, 3, -3), wing=(6, 2, 0), browIn=(0, -5, 7), browMid=(0, -5, 7), browOut=(3, -5, 5), eyeOut=(0, 1, 0), lidUp=(0, 0, 0), mouth=(6, -3, 2), lipLow=(0, 1, 5), lipMid=(0, 0, 3)), dict(CALM, eyeSquint=.30, browDown=.2, noseSneer=.12)),
    elf=(dict(jaw=(-5, 1, 0), jawMid=(-4.5, 1, 0), hollow=(-2.5, 0, 0), chin=(0, -3, 4), chinSide=(-3, -2, 2), cheekbone=(2, 4, 2), temple=(-3, 0, 0), forehead=(0, 0, 1), bridge=(0, 0, 5), noseMid=(-1, 0, 5), tip=(0, 0, 3), wing=(-5, 1, 0), browIn=(0, -3, 3), browMid=(0, -2, 2.5), browOut=(1, .5, 1.5), eyeOut=(.5, 2, 0), mouth=(-.5, .5, 0), lipTop=(0, -.6, 0), lipLow=(0, .6, 0)), CALM),
    lean=(dict(jaw=(-3, -2, 0), jawMid=(-3, -3, 0), hollow=(-4, 0, -3), cheek=(0, 0, -3), chin=(0, -8, 4), chinSide=(-3, -7, 2), cheekbone=(1, 1, 1), bridge=(0, 0, 6), noseMid=(0, 0, 9), tip=(0, -5, 6), wing=(-3, 0, 0), browIn=(0, -2, 4), browMid=(0, -2, 4), browOut=(0, -2, 2), eyeOut=(0, -1, 0), lipTop=(0, -1.5, 0), lipLow=(0, 1, 0)), dict(CALM, browDown=.15)),
    lady=(dict(jaw=(-5, 1, 0), jawMid=(-4.5, 0, 0), hollow=(-2.5, 0, 0), chin=(0, -1.5, 3), chinSide=(-4, -1, 1), cheek=(0, 0, 1), cheekbone=(1, 3, 1.5), temple=(-2, 0, 0), forehead=(0, 0, 1.5), bridge=(0, 0, 4), noseMid=(-1.5, 0, 4), tip=(0, 0, 1), wing=(-5.5, 1, 0), browIn=(0, -3, 2.5), browMid=(0, -2, 2), browOut=(0, .5, 1), eyeOut=(.8, 1.8, 0), mouth=(-.5, .3, 0), lipTop=(0, -.2, .2), lipLow=(0, .3, .2)), dict(CALM, mouthSmile=.04)),
    maiden=(dict(jaw=(-3.5, .5, 0), jawMid=(-3, .5, 0), hollow=(2.5, 0, 2), chin=(0, .5, 1.5), chinSide=(-3, .5, 0), cheek=(2.5, 0, 3), cheekbone=(2, 0, 2), forehead=(0, 0, 1.5), bridge=(0, 0, 1), noseMid=(-.5, 0, .5), tip=(0, 2, 0), wing=(-2.5, 1, 0), browIn=(0, -2, 2), browMid=(0, -1.5, 2), browOut=(.5, -1, 1), eyeOut=(.8, .2, 0), mouth=(1, .3, 0), lipTop=(0, .2, .5), lipLow=(0, -.3, .5)), dict(CALM, mouthSmile=.12)),
    matron=(dict(jaw=(2, -1.5, 0), jawMid=(1.5, -1.5, 0), hollow=(-1, 0, -1), chin=(0, -2.5, 3.5), chinSide=(1, -2, 2), cheek=(0, -1, 0), cheekbone=(3, 1, 2), bridge=(0, 0, 5), noseMid=(.3, 0, 5.5), tip=(0, -1.5, 2), wing=(-2.5, 0, 0), browIn=(0, -3.5, 4), browMid=(0, -3, 3.5), browOut=(1, -2.5, 2.5), eyeOut=(1, -.8, 0), lidUp=(0, -.4, 0), mouth=(1.5, -.3, 0), lipTop=(0, -.8, -.3), lipLow=(0, .5, 0)), dict(CALM, mouthSmile=.03, eyeSquint=.30)),
)

# Повзунок на повну: людина з двох метрів помітно інша, але лишається людиною.
SLIDES = dict(
    jaw_wide=dict(jaw=(8, -3, 0), jawMid=(7, -3, 1), chinSide=(4, -1, 1), hollow=(3, 0, 0)), jaw_narrow=dict(jaw=(-7, 2, 0), jawMid=(-7, 1, 0), chinSide=(-4, 0, 0), hollow=(-3, 0, 0)),
    chin_long=dict(chin=(0, -8, 3), chinSide=(0, -7, 2), jawMid=(0, -3, 0)), cheeks_full=dict(hollow=(6, 0, 5), cheek=(3, 0, 4), jawMid=(5, -1, 3), jaw=(3, 0, 0)),
    cheekbones=dict(cheekbone=(5, 2, 4), hollow=(-5, 0, -4), cheek=(1, 1, 1)), brow_heavy=dict(browIn=(0, -4, 6), browMid=(0, -4, 6), browOut=(1, -3, 4), bridge=(0, 0, -1), forehead=(0, 0, -3)),
    nose_long=dict(noseMid=(0, 0, 4), tip=(0, -4, 7), noseBase=(0, -3, 2), wing=(0, -2, 1)), nose_wide=dict(wing=(6, 0, 0), noseMid=(0, 0, -1), tip=(0, 0, 0)),
    nose_hook=dict(bridge=(0, 0, 4), noseMid=(0, 1, 8), tip=(0, -5, 1)), nose_up=dict(bridge=(0, 0, -2), noseMid=(0, 0, -4), tip=(0, 5, 0), noseBase=(0, 2, 0)),
    eyes_big=dict(eyeOut=(2, 0, 0), eyeIn=(-1, 0, 0), lidUp=(0, 2.2, 0), lidLow=(0, -1.4, 0)), eyes_tilt=dict(eyeOut=(0, 4, 0), eyeIn=(0, -1.5, 0), browOut=(0, 4, 0)),
    lips_full=dict(lipTop=(0, 2.6, 3), lipLow=(0, -3, 3)), mouth_wide=dict(mouth=(6, 0, -1)),
)


def find_spots(v):
    return {name: [int(np.argmin(((v * 1000 - np.array(at) * [side, 1, 1]) ** 2).sum(1))) for side in (1, -1)] for name, at in MARKS.items()}


def match_marks(spots, wanted, calm, still=0.35):
    """Спокійний вираз уже рухає риси, тож його внесок віднімаємо від мірок."""
    rows, goals = [], []
    for name, pair in spots.items():
        move = np.array(wanted.get(name, (0, 0, 0)), float); trust = 1.0 if name in wanted else still
        for side, spot in zip((1, -1), pair):
            calmed = calm @ FACE_KIT["expr"][:, spot] * 1000
            rows.append(FACE_KIT["ident"][:, spot].T * 1000 * trust); goals.append((move * [side, 1, 1] - calmed * .5) * trust)
    rows, goals = np.concatenate(rows), np.concatenate(goals)
    mix = np.linalg.solve(rows.T @ rows + np.eye(rows.shape[1]) * STRICT, rows.T @ goals)
    return np.clip(mix, -2.4, 2.4), np.abs(rows @ mix - goals).mean()


def find_calm(shares):
    return np.array([shares.get(name.replace("_L", "").replace("_R", ""), 0) for name in NAMES])


STRICT = 1.5
# Мірки людей посилено: різниця в три міліметри на екрані ще читається як те саме обличчя.
BOLD = dict(base=1, elf=1.1, lady=1.15, maiden=1.25, matron=1.2)
if __name__ == "__main__":
    v, _, _ = load("head2"); spots = find_spots(v); faces = {}
    for name, (wanted, shares) in WANTED.items():
        calm = find_calm(shares); bold = BOLD.get(name, 1.45); mix, miss = match_marks(spots, {spot: np.multiply(move, bold) for spot, move in wanted.items()}, calm)
        faces[name] = dict(mix=np.round(mix, 3).tolist(), calm=shares); print(name, "сила", round(float(np.linalg.norm(mix)), 1), "похибка, мм", round(float(miss), 2))
    sliders = {}
    for name, wanted in SLIDES.items():
        mix, miss = match_marks(spots, wanted, np.zeros(len(NAMES)), 0.7)
        sliders[name] = np.round(mix, 3).tolist(); print(name, "сила", round(float(np.linalg.norm(mix)), 1), "похибка, мм", round(float(miss), 2))
    Path(sys.argv[1]).write_text(json.dumps(dict(faces=faces, sliders=sliders)))
