"""Кути пальців правої руки навколо руківʼя: шкіра лягає на циліндр, а не проходить крізь нього.

python solve_grip.py <core.bin> [hilt_grip.json]
Після цього motion.bin треба зібрати наново.
"""
import json
import sys
from itertools import product
from pathlib import Path

import numpy as np
from scipy.optimize import minimize
from scipy.spatial import cKDTree

from binary_pack import read_pack
from pose_doll import TOWARDS_WRIST, turn_about, unit

HILT = 0.0155
# Середина руківʼя: від кісточки середнього пальця трохи до запʼястка й углиб долоні. Ті самі числа — у tailored-carry.ts.
PALM_DEPTH = 0.026
"""Яка частка відстані між кісточками лишається між кінчиками."""
CLOSED = 0.62
"""Скільки градусів палець має обійти руківʼя."""
WRAP = {"index": 154, "middle": 175, "ring": 175, "pinky": 161}
THUMB_WRAP = 115
MOST_BENT, THUMB_MOST_BENT = (92, 108, 75), (60, 75)
FINGER_STARTS = ([40, 50, 30, 0], [70, 70, 40, 0], [55, 90, 50, 0])


def solve_grip(core: Path) -> dict:
    hand = Hand(core)
    turns, skins = {}, []
    for finger in WRAP:
        chain, skin = close_finger(hand, finger)
        turns |= chain
        skins.append(skin)
    return turns | close_thumb(hand, skins)


class Hand:
    def __init__(self, core: Path):
        facts, read = read_pack(core)
        self.names = [bone["name"] for bone in facts["bones"]]
        self.spots = read("spots").reshape(-1, 3) * facts["spotStep"]
        self.heads = {bone["name"]: self.spots[bone["head"]].mean(0) for bone in facts["bones"]}
        self.shares = np.zeros((len(self.spots), len(self.names)))
        for ids, shares in zip(read("boneIds").reshape(-1, 4).T, read("boneShares").reshape(-1, 4).T / 255):
            np.add.at(self.shares, (np.arange(len(self.spots)), ids), shares)
        self.normals = find_normals(self.spots, read("corners")[read("index").reshape(-1, 3)])
        wrist, index, pinky = (self.head(name) for name in ("hand", "index_01", "pinky_01"))
        self.middle = self.head("middle_01")
        self.along = unit(index - pinky)
        fingers = self.middle - wrist
        self.fingers = unit(fingers - self.along * (fingers @ self.along))
        self.palm = np.cross(self.along, self.fingers)
        self.center = self.middle * (1 - TOWARDS_WRIST) + wrist * TOWARDS_WRIST + self.palm * PALM_DEPTH

    def head(self, name: str) -> np.ndarray:
        return self.heads[f"{name}_r"]

    def find_gaps(self, spots: np.ndarray) -> np.ndarray:
        """Відстань шкіри від поверхні руківʼя, мм; мінус — усередині."""
        from_center = spots - self.center
        across = from_center - np.outer(from_center @ self.along, self.along)
        return (np.linalg.norm(across, axis=1) - HILT) * 1000

    def pick_skin(self, finger: str, least: float) -> tuple:
        shares = self.shares[:, [self.names.index(f"{finger}_0{number}_r") for number in (1, 2, 3)]]
        points = np.flatnonzero(shares.sum(1) > least)
        return points, shares[points].argmax(1)

    def link(self, finger: str, bends: list) -> list:
        """Згини відносно попереднього суглоба стають поворотами відносно кисті."""
        links, turn, spot, before = [], np.eye(3), self.head("hand"), "hand"
        for number, bend in enumerate(bends, 1):
            name = f"{finger}_0{number}"
            spot = spot + turn @ (self.head(name) - self.head(before))
            turn, before = turn @ bend, name
            links.append((name, turn, spot))
        return links

    def bend_skin(self, points: np.ndarray, links: list) -> np.ndarray:
        shares = [self.shares[points, self.names.index(f"{name}_r")][:, None] for name, _, _ in links]
        skin = self.spots[points] * (1 - sum(shares))
        for share, (name, turn, spot) in zip(shares, links):
            skin += ((self.spots[points] - self.head(name)) @ turn.T + spot) * share
        return skin


def close_finger(hand: Hand, finger: str) -> tuple:
    points, joints = hand.pick_skin(finger, 0.5)
    is_pad = hand.normals[points] @ hand.palm > 0.6
    joint = [hand.head(f"{finger}_0{number}") for number in (1, 2, 3)]
    splay, straight = find_splay(hand, finger)
    root, first, second = (unit(np.cross(unit(way), hand.palm)) for way in (straight, joint[2] - joint[1], joint[2] - joint[1]))
    place = (joint[0] - hand.middle) @ hand.along * 1000 * CLOSED

    def bend(angles) -> list:
        knuckle = turn_about(root, angles[0]) @ turn_about(hand.palm, splay * 0.85 + angles[3])
        return hand.link(finger, [knuckle, turn_about(first, angles[1]), turn_about(second, angles[2])])

    def measure(angles) -> float:
        skin = hand.bend_skin(points, bend(angles))
        gaps = hand.find_gaps(skin)
        tip = (skin[joints == 2].mean(0) - hand.middle) @ hand.along * 1000
        touch = sum(np.mean(np.clip(np.sort(pad)[:max(3, len(pad) // 3)], -20, 60) ** 2) for pad in (gaps[is_pad & (joints == k)] for k in range(3)))
        natural = 0.001 * (angles[1] - 1.15 * angles[0]) ** 2 + 0.005 * (angles[2] - 0.6 * angles[1]) ** 2 + 0.01 * angles[3] ** 2
        wrapped = 0.02 * max(0, WRAP[finger] - angles[:3].sum()) ** 2
        limits = sum(max(0, angle - most) ** 2 + min(0, angle - 5) ** 2 for angle, most in zip(angles, MOST_BENT))
        return touch + press(gaps, 0.8) * 1.5 + natural + wrapped + limits + 0.6 * (tip - place) ** 2

    links = bend(search(measure, FINGER_STARTS))
    return {name: turn for name, turn, _ in links}, hand.bend_skin(points, links)


def close_thumb(hand: Hand, skins: list) -> dict:
    points, joints = hand.pick_skin("thumb", 0.3)
    others = cKDTree(np.concatenate(skins))
    long, axis = find_thumb_axes(hand)
    reach = hand.spots[points] @ long
    is_tip = (joints == 2) & (reach > np.quantile(reach[joints == 2], 0.45))
    place = np.mean(np.concatenate(skins[:2]) @ hand.along)

    def bend(angles) -> list:
        knuckle = turn_about(hand.along, angles[0]) @ turn_about(hand.fingers, angles[1]) @ turn_about(hand.palm, angles[2])
        return hand.link("thumb", [knuckle, turn_about(axis, angles[3]), turn_about(axis, angles[4])])

    def measure(angles) -> float:
        links = bend(angles)
        skin = hand.bend_skin(points, links)
        gaps, far = hand.find_gaps(skin), others.query(skin)[0] * 1000
        tip = skin[is_tip].mean(0)
        touch = np.mean(np.sort(np.minimum(np.abs(gaps[is_tip]), far[is_tip]))[:12] ** 2)
        aside = (tip @ hand.along - place) * 1000
        slope = 600 * max(0, abs(links[2][1] @ long @ hand.along) - 0.3) ** 2
        limits = sum(max(0, angle - most) ** 2 + min(0, angle + 10) ** 2 for angle, most in zip(angles[3:], THUMB_MOST_BENT))
        return touch + press(gaps, 0.8) * 1.5 + press(far, -2.5) + 0.03 * aside ** 2 + 0.002 * (angles ** 2).sum() + rate_wrap(hand, tip) + slope + limits

    starts = sorted((np.array(start, float) for start in product((20, -20, 50, -50), (0, 30, -30), (0, 25, -25), (25,), (35,))), key=measure)
    return {name: turn for name, turn, _ in bend(search(measure, starts[:5]))}


def find_thumb_axes(hand: Hand) -> tuple:
    """Куди дивиться кінчик великого пальця та навколо чого він згинається: уздовж нігтя, поперек фаланги."""
    joint, end = hand.head("thumb_02"), hand.head("thumb_03")
    cloud = hand.spots[hand.shares[:, hand.names.index("thumb_03_r")] > 0.9]
    cloud = cloud - cloud.mean(0)
    long = unit(np.linalg.svd(cloud, full_matrices=False)[2][0])
    long *= np.sign(long @ (end - joint))
    axis = unit(np.linalg.svd(cloud - np.outer(cloud @ long, long), full_matrices=False)[2][0])
    axis = unit(axis - long * (axis @ long))
    return long, axis * (1 if np.cross(axis, long) @ (hand.center - joint) > 0 else -1)


def rate_wrap(hand: Hand, tip: np.ndarray) -> float:
    """Великий палець має лягти поверх зігнутих пальців з боку долоні, а не вздовж руківʼя."""
    out, forth = (tip - hand.center) @ hand.palm, (tip - hand.center) @ hand.fingers
    angle = np.degrees(np.arctan2(out, -forth))
    angle = angle if angle > -90 else 180
    return 0.03 * max(0, THUMB_WRAP - angle) ** 2 + 0.2 * max(0, angle - THUMB_WRAP - 25) ** 2 + 3 * max(0, 8 - out * 1000) ** 2


def press(gaps: np.ndarray, allowed: float) -> float:
    """Штраф за шкіру, що зайшла глибше, ніж мʼяка подушечка дозволяє."""
    return 0.1 * np.sum(np.minimum(gaps + allowed, 0) ** 2)


def search(measure, starts: tuple) -> np.ndarray:
    def descend(start):
        first = np.array(start, float)
        return minimize(measure, first, method="Nelder-Mead", options={"xatol": 0.05, "fatol": 1e-3, "maxiter": 2500, "initial_simplex": np.vstack([first, first + np.eye(len(first)) * 12])})

    return min((descend(start) for start in starts), key=lambda found: found.fun).x


def find_splay(hand: Hand, finger: str) -> tuple:
    """На скільки градусів палець відведений від середнього та куди дивиться середній."""
    middle, own = (hand.head(f"{name}_02") - hand.head(f"{name}_01") for name in ("middle", finger))
    middle, own = (way - hand.palm * (way @ hand.palm) for way in (middle, own))
    return np.degrees(np.arctan2(np.cross(own, middle) @ hand.palm, own @ middle)), middle


def find_normals(spots: np.ndarray, faces: np.ndarray) -> np.ndarray:
    normals = np.zeros_like(spots)
    a, b, c = (spots[faces[:, k]] for k in range(3))
    for k in range(3):
        np.add.at(normals, faces[:, k], np.cross(b - a, c - a))
    return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


if __name__ == "__main__":
    path = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent / "hilt_grip.json"
    solved = solve_grip(Path(sys.argv[1]))
    path.write_text(json.dumps({name: turn.round(5).tolist() for name, turn in solved.items()}))
