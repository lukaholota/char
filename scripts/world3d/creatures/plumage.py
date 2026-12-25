"""Крила: рука з трьох ланок і промені (пера чи пальці), кожен на власній кістці, тож крило складається віялом."""
from dataclasses import dataclass, field

import numpy as np


@dataclass
class Plume:
    """Одне перо: корінь, напрям і площина в розкритому крилі."""
    root: np.ndarray
    way: np.ndarray
    skin: np.ndarray
    long: float
    wide: float
    bone: str
    dye: tuple
    row: int = 0          # 0 махові, 1 великі криючі, 2 малі: малі зникають на дальніх деталізаціях
    bend: float = 0.06


@dataclass
class Wing:
    """Усе в площині XZ розкритого крила; кут 0 — назад, 90 — від тіла, 180 — вперед. Складене крило падає на бік тіла."""
    joints: list                      # чотири точки: плече, лікоть, зап'ясток, кінчик
    folded: tuple = (50, 205, 6)      # куди дивляться ланки складеного крила
    layers: tuple = (0, 0, 0)         # товщина складеного крила: ланки лягають одна під одну; частки довжини плеча
    rays: list = field(default_factory=list)   # (імʼя, ланка 0…2, корінь, кут розкритий, кут складений)

    def arms(self):
        return [f"wing{at + 1}.L" for at in range(3)]

    def bones(self):
        rows = [(name, "chest" if at == 0 else f"wing{at}.L", self.joints[at]) for at, name in enumerate(self.arms())]
        return rows + [(name, f"wing{link + 1}.L", root) for name, link, root, _, _ in self.rays]

    def facts(self, roll, yaw, splay=0):
        """Градуси повороту кожної кістки в площині крила, коли воно складене; splay відводить кінчик назовні, повз стегно."""
        turns = {}
        for at, name in enumerate(self.arms()):
            way = np.subtract(self.joints[at + 1], self.joints[at])
            turns[name] = turn_shortest(np.degrees(np.arctan2(way[0], -way[2])) - self.folded[at])
        turns.update({name: opened - folded for name, _, _, opened, folded in self.rays})
        lifts = dict(zip(self.arms(), self.layers))
        row = lambda side: {"roll": roll, "yaw": yaw, "splay": splay, "bones": [{"name": name[:-1] + side, "fold": round(float(angle), 1), **({"lift": lifts[name]} if lifts.get(name) else {})} for name, angle in turns.items()]}
        return [row("L"), row("R")]


def turn_shortest(angle):
    return (angle + 180) % 360 - 180


def point_out(angle, lift=0.0):
    turn = np.radians(angle)
    way = np.array([np.sin(turn), lift, -np.cos(turn)])
    return way / np.linalg.norm(way)


def walk_arm(joints, share, link):
    a, b = np.asarray(joints[link], float), np.asarray(joints[link + 1], float)
    return a + (b - a) * share


def shape_plumes(plumes, parts, wider, seed):
    """Рядки карток: точки, нормалі, uv, номер пера й грані — той самий лад, що й у пасом шерсті."""
    rng = np.random.default_rng(seed)
    spots, skins, uvs, owner, faces = [], [], [], [], []
    for at, plume in enumerate(plumes):
        way, skin = plume.way / np.linalg.norm(plume.way), plume.skin / np.linalg.norm(plume.skin)
        side = np.cross(way, skin)
        for part in range(parts + 1):
            t = part / parts
            middle = plume.root + way * plume.long * (t - 0.03) - skin * plume.bend * plume.long * t * t
            # Стрижень виходить зі шкіри вузьким: інакше відкритий корінь видно рівним прямокутником.
            broad = plume.wide * wider * (1 if part else 0.4)
            for edge in (-0.5, 0.5):
                # Перо жолобчасте: край нижчий за стрижень, тож світло бачить кожне перо окремо.
                spots.append(middle + side * broad * edge)
                skins.append(skin + side * edge * 0.55 + way * plume.bend * t)
                uvs.append((0.5 + edge, t))
                owner.append(at)
            if part:
                a = len(spots) - 4
                faces += [[a, a + 1, a + 3], [a, a + 3, a + 2]]
    skins = np.array(skins)
    return np.array(spots), skins / np.linalg.norm(skins, axis=1, keepdims=True), np.array(uvs), np.array(owner), np.array(faces), rng.random(len(plumes))


def mirror_plume(plume: Plume) -> Plume:
    flip = np.array([-1, 1, 1])
    return Plume(plume.root * flip, plume.way * flip, plume.skin * flip, plume.long, plume.wide, plume.bone.replace(".L", ".R"), plume.dye, plume.row, plume.bend)
