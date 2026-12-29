"""Лялька для власних поз: стислий опис (куди дивиться таз, груди, плече, стопа) стає поворотами кісток.

Осі: +X — ліворуч від героя, +Y — вгору, +Z — уперед; кути — у градусах, відстані — у довжинах ноги.
Нахили (turn, tilt, lean): поворот ліворуч, нахил уперед, нахил до лівого боку. Напрямки рук (out, forth): від тіла й уперед від «опущена вниз».
"""
from dataclasses import dataclass, field, replace

import numpy as np

UP, FORWARD = np.array([0.0, 1, 0]), np.array([0.0, 0, 1])
SPINE = {"spine_01": 0.3, "spine_02": 0.62, "spine_03": 1.0}
FINGERS = ("index", "middle", "ring", "pinky", "thumb")
GRIP_SHARES = {"index": 0.8, "thumb": 0.8, "ring": 1.12, "pinky": 1.24}
# Напівзігнутий палець гнеться найбільше посередині, найменше біля нігтя.
JOINT_SLOWNESS = {1: 1.8, 2: 1.1, 3: 1.9}
STRAIGHT = 0.988
"""Від кісточок до середини руківʼя, у довжинах ноги."""
PALM_DEPTH = 0.028
"""Частка шляху від кісточки середнього пальця до запʼястка. Те саме число — у tailored-carry.ts."""
TOWARDS_WRIST = 0.22


@dataclass(frozen=True)
class Arm:
    upper: tuple = (7, -3)
    lower: tuple = (3, 14)
    """Куди дивиться долоня: до тіла, вгору, вперед."""
    palm: tuple = (1, 0, -0.35)
    """Згин кисті до долоні та вбік до великого пальця."""
    wrist: tuple = (4, 0)
    """1 — кулак, 2 — кулак із піднятим великим пальцем."""
    grip: float = 0.4
    """Плече: вгору, вперед."""
    shoulder: tuple = (0, 0)


@dataclass(frozen=True)
class Hold:
    """Кулак на речі: at — від суглоба грудей, along — від мізинця до вказівного, knuckles — куди дивляться кісточки."""
    at: tuple
    along: tuple = (0, 1, 0)
    knuckles: tuple = (0, 0, 1)
    """Куди відходить лікоть (вбік від тіла, вгору, вперед)."""
    elbow: tuple = (0.5, -1, -0.25)
    grip: float = 1
    shoulder: tuple = (0, 0)
    """Річ прив'язана до передпліччя: зап'ясток не згинається, інакше кісточки пройдуть крізь щит."""
    strapped: bool = False


@dataclass(frozen=True)
class Foot:
    at: tuple = (0.12, 0)
    yaw: float = 12
    lift: float = 0
    """Мінус — пʼята вгору, плюс — носок угору."""
    pitch: float = 0


@dataclass(frozen=True)
class Key:
    pelvis: tuple = (0, 0, 0)
    """Зсув таза; None у висоті — рівно настільки низько, щоб дістали обидві ноги."""
    move: tuple = (0, None, 0)
    chest: tuple = (0, 0, 0)
    head: tuple = (0, 0, 0)
    """Рука — або Arm, або Hold на речі."""
    arm_l: "Arm | Hold" = field(default_factory=Arm)
    arm_r: "Arm | Hold" = field(default_factory=Arm)
    foot_l: Foot = field(default_factory=Foot)
    foot_r: Foot = field(default_factory=Foot)
    """Яку частку своєї довжини рука може витягти до речі: ближче ніж 1 — лікоть лишається зігнутим."""
    stretch: float = 0.999
    """Обидві руки на одній речі: задалеку її підтягують до тіла разом."""
    joined: bool = False

    def but(self, **changes) -> "Key":
        """Зміни можуть бути словником: arm_l={"grip": 1} міняє лише хват."""
        return replace(self, **{name: replace(getattr(self, name), **value) if isinstance(value, dict) else value for name, value in changes.items()})


def turn_about(axis: np.ndarray, degrees: float) -> np.ndarray:
    axis = np.asarray(axis, float) / np.linalg.norm(axis)
    angle = np.radians(degrees)
    cross = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(angle) * cross + (1 - np.cos(angle)) * cross @ cross


def turn_body(turn: float, tilt: float, lean: float) -> np.ndarray:
    return turn_about(UP, turn) @ turn_about([1, 0, 0], tilt) @ turn_about([0, 0, -1], lean)


def square(matrix: np.ndarray) -> np.ndarray:
    u, _, v = np.linalg.svd(matrix)
    return u @ v


def blend_turns(low: np.ndarray, high: np.ndarray, share: float) -> np.ndarray:
    return square(low * (1 - share) + high * share)


def frame(along: np.ndarray, side: np.ndarray) -> np.ndarray:
    x = along / np.linalg.norm(along)
    z = side - x * (side @ x)
    z = z / np.linalg.norm(z)
    return np.stack([x, np.cross(z, x), z], 1)


def turn_onto(start: np.ndarray, end: np.ndarray) -> np.ndarray:
    axis = np.cross(start, end)
    return turn_about(axis, np.degrees(np.arctan2(np.linalg.norm(axis), start @ end))) if np.linalg.norm(axis) > 1e-9 else np.eye(3)


def unit(value: np.ndarray) -> np.ndarray:
    return value / np.linalg.norm(value)


def bend_limb(start: np.ndarray, goal: np.ndarray, pole: np.ndarray, first: float, second: float) -> tuple:
    """Середній суглоб і кінець: згин дивиться за pole."""
    far = np.clip(np.linalg.norm(goal - start), abs(first - second) * 1.05, (first + second) * 0.999)
    way = unit(goal - start)
    pole = unit(pole - way * (pole @ way))
    cos = (first**2 + far**2 - second**2) / (2 * first * far)
    return start + way * first * cos + pole * first * np.sqrt(max(0, 1 - cos**2)), start + way * far


def aim_limb(side: str, out: float, forth: float) -> np.ndarray:
    down = np.array([0, -np.cos(np.radians(forth)), np.sin(np.radians(forth))])
    return turn_about(FORWARD, out if side == "l" else -out) @ down


class Doll:
    """fists — повороти пальців правої руки, що стисла руківʼя, відносно кисті."""

    def __init__(self, names: list, parents: list, rest: dict, fists: dict):
        self.names, self.parents, self.fists = names, parents, fists
        self.heads = {name: ends[0] for name, ends in rest.items()}
        self.leg = self.span("thigh_l", "calf_l") + self.span("calf_l", "foot_l")

    def span(self, name: str, after: str) -> float:
        return float(np.linalg.norm(self.heads[after] - self.heads[name]))

    def list_controls(self, key: Key) -> np.ndarray:
        """Опорні вектори пози: їх можна змішувати між ключами, і суглоби лишаються цілими."""
        chest = turn_body(*key.chest)
        heading = turn_about(UP, key.chest[0])
        pelvis = turn_body(*key.pelvis)
        height = self.find_height(key, pelvis) if key.move[1] is None else key.move[1]
        move = np.array([key.move[0], height, key.move[2]])
        rows = [move, *pelvis[:, :2].T, *chest[:, :2].T, *turn_body(*key.head)[:, :2].T]
        shifts = self.bring_within_reach(key, pelvis, chest, move)
        for side in "lr":
            arm = getattr(key, f"arm_{side}")
            if isinstance(arm, Hold):
                rows += self.reach_hold(side, arm, pelvis, chest, move, shifts[side])[0]
                continue
            mirror = np.array([-1 if side == "l" else 1, 1, 1])
            upper, lower = aim_limb(side, *arm.upper), aim_limb(side, *arm.lower)
            palm = np.array(arm.palm, float) * mirror
            palm = palm - lower * (palm @ lower)
            palm /= np.linalg.norm(palm)
            across = np.cross(lower, palm)
            hand = turn_about(across, arm.wrist[0]) @ turn_about(palm, arm.wrist[1] * -mirror[0]) @ np.stack([lower, palm], 1)
            rows += [heading @ upper, heading @ lower, *(heading @ hand).T, np.array([arm.grip, *np.radians(arm.shoulder)])]
        for side in "lr":
            foot = getattr(key, f"foot_{side}")
            rows += [np.array([foot.at[0] * (1 if side == "l" else -1), foot.lift, foot.at[1]]), np.radians([foot.yaw, foot.pitch, 0])]
        return np.concatenate(rows)

    def bring_within_reach(self, key: Key, pelvis: np.ndarray, chest: np.ndarray, move: np.ndarray) -> dict:
        """Зсув речі до плеча, щоб рука дістала її зі згином key.stretch."""
        shifts = {side: np.zeros(3) for side in "lr"}
        for _ in range(40):
            for side in "lr":
                hold = getattr(key, f"arm_{side}")
                if not isinstance(hold, Hold):
                    continue
                way = self.reach_hold(side, hold, pelvis, chest, move, shifts[side])[1]
                shift = way * max(0, 1 - key.stretch / np.linalg.norm(way)) * self.find_arm_length(side)
                for moved in "lr" if key.joined else side:
                    shifts[moved] = shifts[moved] + shift
        return shifts

    def find_arm_length(self, side: str) -> float:
        return self.span(f"upperarm_{side}", f"lowerarm_{side}") + self.span(f"lowerarm_{side}", f"hand_{side}")

    def reach_hold(self, side: str, hold: Hold, pelvis: np.ndarray, chest: np.ndarray, move: np.ndarray, shift: np.ndarray) -> tuple:
        """Згинає руку так, щоб кулак ліг на річ. Друге — шлях від кисті до плеча в довжинах руки."""
        turns = {"Root": np.eye(3), "pelvis": pelvis} | {name: blend_turns(pelvis, chest, share) for name, share in SPINE.items()}
        wrist, middle, (_, palm) = self.heads[f"hand_{side}"], self.heads[f"middle_01_{side}"], self.find_palm(side)
        along = self.heads[f"index_01_{side}"] - self.heads[f"pinky_01_{side}"]
        hand = frame(np.array(hold.along, float), np.array(hold.knuckles, float)) @ frame(along, middle - wrist).T
        fist = middle + (wrist - middle) * TOWARDS_WRIST + unit(palm) * PALM_DEPTH * self.leg
        goal = self.place(turns, move)["spine_03"] + np.array(hold.at) * self.leg - hand @ (fist - wrist) + shift
        first, second = self.span(f"upperarm_{side}", f"lowerarm_{side}"), self.span(f"lowerarm_{side}", f"hand_{side}")
        pole = np.array(hold.elbow, float) * [1 if side == "l" else -1, 1, 1]
        upper = np.array([0.0, -1, 0])
        for _ in range(12 if hold.strapped else 4):
            shoulder = self.place(turns | {f"clavicle_{side}": self.turn_clavicle(side, upper, *np.radians(hold.shoulder), chest)}, move)[f"upperarm_{side}"]
            elbow, end = bend_limb(shoulder, goal, pole, first, second)
            upper = unit(elbow - shoulder)
            if hold.strapped:
                lower = self.heads[f"hand_{side}"] - self.heads[f"lowerarm_{side}"]
                bent, straight = unit(hand @ lower), unit(end - elbow)
                goal += hand @ (fist - wrist)
                hand = turn_onto(bent, straight) @ hand
                goal -= hand @ (fist - wrist)
        rows = [upper, unit(end - elbow), unit(hand @ (middle - wrist)), unit(hand @ palm), np.array([hold.grip, *np.radians(hold.shoulder)])]
        return rows, (shoulder - goal) / (first + second)

    def turn_clavicle(self, side: str, upper: np.ndarray, up: float, forth: float, chest: np.ndarray) -> np.ndarray:
        out = 1 if side == "l" else -1
        rise = np.degrees(np.arccos(np.clip(-upper[1], -1, 1)))
        return turn_about(FORWARD, out * (np.degrees(up) + max(0, rise - 55) * 0.32)) @ turn_about(UP, -out * np.degrees(forth)) @ chest

    def find_height(self, key: Key, pelvis: np.ndarray) -> float:
        """Найвища посадка, за якої жодна нога не витягнута в струну."""
        heights = []
        for side in "lr":
            hip = pelvis @ (self.heads[f"thigh_{side}"] - self.heads["pelvis"]) + self.heads["pelvis"] + np.array([key.move[0], 0, key.move[2]]) * self.leg
            ankle = self.find_ankle(side, *self.read_foot(side, getattr(key, f"foot_{side}")))[0]
            flat = np.hypot(hip[0] - ankle[0], hip[2] - ankle[2])
            heights.append((ankle[1] + np.sqrt(max(0, (STRAIGHT * self.leg) ** 2 - flat**2)) - hip[1]) / self.leg)
        return min(heights)

    def read_foot(self, side: str, foot: Foot) -> tuple:
        return np.array([foot.at[0] * (1 if side == "l" else -1), foot.lift, foot.at[1]]), np.radians([foot.yaw, foot.pitch, 0])

    def find_ankle(self, side: str, at: np.ndarray, turns: np.ndarray) -> tuple:
        ankle, ball = self.heads[f"foot_{side}"], self.heads[f"ball_{side}"]
        yaw = turn_about(UP, np.degrees(turns[0]) * (1 if side == "l" else -1))
        pitch = np.degrees(turns[1])
        foot = yaw @ turn_about([1, 0, 0], -pitch)
        flat = np.array([at[0] * self.leg, ankle[1] + at[1] * self.leg, at[2] * self.leg])
        if pitch < 0:
            flat = flat + yaw @ (ball - ankle) - foot @ (ball - ankle)
        return flat, foot, yaw

    def pose(self, controls: np.ndarray) -> tuple:
        rows = controls.reshape(-1, 3)
        move = rows[0]
        pelvis, chest, head = (square(np.column_stack([rows[at], rows[at + 1], np.cross(rows[at], rows[at + 1])])) for at in (1, 3, 5))
        turns = {"Root": np.eye(3), "pelvis": pelvis, "head": head, "neck_01": blend_turns(chest, head, 0.5)}
        turns |= {name: blend_turns(pelvis, chest, share) for name, share in SPINE.items()}
        for at, side in ((7, "l"), (12, "r")):
            self.pose_arm(side, rows[at:at + 5], chest, turns)
        spots = self.place(turns, move)
        for at, side in ((17, "l"), (19, "r")):
            self.pose_leg(side, rows[at], rows[at + 1], spots, turns)
        return np.stack([turns[name] for name in self.names]), move

    def pose_arm(self, side: str, rows: np.ndarray, chest: np.ndarray, turns: dict):
        upper, lower = (row / np.linalg.norm(row) for row in rows[:2])
        fingers, palm, (grip, up, forth) = rows[2], rows[3], rows[4]
        turns[f"clavicle_{side}"] = self.turn_clavicle(side, upper, up, forth, chest)
        bend = np.cross(upper, lower) + 0.04 * np.cross(upper, chest @ FORWARD)
        rest_upper, rest_lower = self.heads[f"lowerarm_{side}"] - self.heads[f"upperarm_{side}"], self.heads[f"hand_{side}"] - self.heads[f"lowerarm_{side}"]
        rest_bend = np.cross(rest_upper, rest_lower)
        turns[f"upperarm_{side}"] = frame(upper, bend) @ frame(rest_upper, rest_bend).T
        forearm = frame(lower, bend) @ frame(rest_lower, rest_bend).T
        hand = frame(fingers, palm) @ frame(*self.find_palm(side)).T
        turns[f"lowerarm_{side}"] = self.twist(forearm, hand, lower, 0.5) @ forearm
        turns[f"hand_{side}"] = hand
        for finger in FINGERS:
            self.bend_finger(finger, side, hand, min(1, grip * GRIP_SHARES.get(finger, 1)) if grip < 0.9 else 1, turns)
        if grip > 1:
            self.raise_thumb(side, hand, min(1, grip - 1), turns)

    def raise_thumb(self, side: str, hand: np.ndarray, share: float, turns: dict):
        up = unit(self.heads[f"index_01_{side}"] - self.heads[f"pinky_01_{side}"])
        spots = [self.heads[f"thumb_0{number}_{side}"] for number in (1, 2, 3)]
        ways = [spots[1] - spots[0], spots[2] - spots[1], spots[2] - spots[1]]
        for number, (way, reach) in enumerate(zip(ways, (0.6, 1, 1)), 1):
            name = f"thumb_0{number}_{side}"
            turns[name] = blend_turns(turns[name], hand @ blend_turns(np.eye(3), turn_onto(unit(way), up), reach), share)

    def bend_finger(self, finger: str, side: str, hand: np.ndarray, grip: float, turns: dict):
        """Згинає суглоби по одному: у кулаці кінчик повернутий відносно кисті більш ніж на пів оберта, і навпростець він вигнувся б назад."""
        turn, last, open_joint = hand, np.eye(3), self.close_splay(finger, side)
        for number, slowness in JOINT_SLOWNESS.items():
            fist = self.read_fist(f"{finger}_0{number}", side)
            turn = turn @ blend_turns(open_joint, last.T @ fist, grip**slowness)
            turns[f"{finger}_0{number}_{side}"], last, open_joint = turn, fist, np.eye(3)

    def close_splay(self, finger: str, side: str) -> np.ndarray:
        """У позі спокою пальці розчепірені; в живій руці вони майже паралельні середньому."""
        palm = unit(self.find_palm(side)[1])
        middle, own = (self.heads[f"{name}_02_{side}"] - self.heads[f"{name}_01_{side}"] for name in ("middle", finger))
        middle, own = (way - palm * (way @ palm) for way in (middle, own))
        return turn_about(palm, np.degrees(np.arctan2(np.cross(own, middle) @ palm, own @ middle)) * (0.35 if finger == "thumb" else 0.85))

    def find_palm(self, side: str) -> tuple:
        """Куди в позі спокою дивляться пальці й долоня."""
        wrist, middle = self.heads[f"hand_{side}"], self.heads[f"middle_01_{side}"]
        along = self.heads[f"index_01_{side}"] - self.heads[f"pinky_01_{side}"]
        palm = np.cross(along, middle - wrist) * (1 if side == "r" else -1)
        curled = self.heads[f"middle_03_{side}"] - middle
        assert palm @ curled > 0, "долоня має бути з боку зігнутих пальців"
        return middle - wrist, palm

    def twist(self, start: np.ndarray, end: np.ndarray, axis: np.ndarray, share: float) -> np.ndarray:
        """Передпліччя бере на себе частину скруту кисті, щоб запʼясток не перекручувався."""
        side = np.cross(axis, start[:, 0] if abs(axis @ start[:, 0]) < 0.9 else start[:, 1])
        side /= np.linalg.norm(side)
        moved = end @ start.T @ side
        moved = moved - axis * (moved @ axis)
        angle = np.degrees(np.arctan2(moved @ np.cross(axis, side), moved @ side))
        # За 100° частка спадає до нуля: інакше на межі ±180° передпліччя за кадр перекидається.
        return turn_about(axis, angle * share * min(1, (180 - abs(angle)) / 80))

    def read_fist(self, name: str, side: str) -> np.ndarray:
        fist = self.fists[name]
        if side == "r":
            return fist
        flip = np.diag([-1.0, 1, 1])
        return flip @ fist @ flip

    def pose_leg(self, side: str, at: np.ndarray, yaws: np.ndarray, spots: dict, turns: dict):
        ankle, foot, yaw = self.find_ankle(side, at, yaws)
        hip = spots[f"thigh_{side}"]
        first, second = self.span(f"thigh_{side}", f"calf_{side}"), self.span(f"calf_{side}", f"foot_{side}")
        pole = blend_turns(turns["pelvis"], yaw, 0.6) @ FORWARD
        knee, ends = bend_limb(hip, ankle, pole, first, second)
        # Вісь коліна, а не pole: стегно, підняте вище за пояс, інакше перекидалося б на пів оберта.
        for name, after, start, stop in ((f"thigh_{side}", f"calf_{side}", hip, knee), (f"calf_{side}", f"foot_{side}", knee, ends)):
            turns[name] = frame(stop - start, np.cross(pole, ankle - hip)) @ frame(self.heads[after] - self.heads[name], np.cross(FORWARD, -UP)).T
        turns[f"foot_{side}"] = foot
        turns[f"ball_{side}"] = yaw if yaws[1] < 0 else foot

    def find_touch(self, controls: np.ndarray) -> int:
        """Біти: 1 — ліва стопа на землі, 2 — права."""
        rows = controls.reshape(-1, 3)
        return int(rows[17][1] < 0.012) + 2 * int(rows[19][1] < 0.012)

    def place(self, turns: dict, move: np.ndarray) -> dict:
        spots = {}
        for name, parent in zip(self.names, self.parents):
            if name == "pelvis":
                spots[name] = self.heads[name] + move * self.leg
            elif parent in spots and parent in turns:
                spots[name] = turns[parent] @ (self.heads[name] - self.heads[parent]) + spots[parent]
        return spots
