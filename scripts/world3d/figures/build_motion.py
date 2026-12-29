"""Рухи героя: кліпи Quaternius (CC0) перенесені на скелет героя, поряд — власні з author_motion.

Кадр — поворот кожної кістки у просторі моделі відносно пози спокою, тож він пасує до тіла будь-яких пропорцій.
"""
import json
import struct
from pathlib import Path

import numpy as np

from author_motion import LOOP_SPEEDS, author_clips
from binary_pack import Steps, write_pack
from makehuman import read_bones, read_joint_sources, read_obj
from pose_doll import FINGERS, Doll

RATE = 20
# Записана бойова стійка з клинком глибша за ігрову камеру: наполовину випрямлена, вона не читається як присід.
GUARD_RISE = 0.6
# Яку частку нахилу вперед забирає кожен кадр замаху: з повним голова заходила в щит цілі раніше за клинок.
SLASH_STRAIGHTENS = (0, 0.3, 0.6, 0.65, 0.55, 0.1, 0, 0, 0, 0)
# На скільки градусів у ті самі кадри нижча ліва рука.
SLASH_DROPS_LEFT = (0, 25, 35, 30, 15, 0, 0, 0, 0, 0)
TURN_STEP = 1 / 8192
SPOT_STEP = 0.0005
LIBRARIES = {"ual1": "ual1/Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb", "ual2": "ual2/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb"}
CLIPS = {
    "idle": "ual1/Idle_Loop", "talk": "ual1/Idle_Talking_Loop", "torch": "ual1/Idle_Torch_Loop", "guard": "ual1/Sword_Idle", "shieldGuard": "ual2/Idle_Shield_Loop", "lantern": "ual2/Idle_Lantern_Loop", "foldArms": "ual2/Idle_FoldArms_Loop",
    "walk": "ual1/Walk_Loop", "stroll": "ual1/Walk_Formal_Loop", "jog": "ual1/Jog_Fwd_Loop", "sprint": "ual1/Sprint_Loop", "sneak": "ual1/Crouch_Fwd_Loop", "crouch": "ual1/Crouch_Idle_Loop",
    "jumpUp": "ual1/Jump_Start", "jumpFly": "ual1/Jump_Loop", "jumpLand": "ual1/Jump_Land", "climbUp": "ual2/ClimbUp_1m_RM", "swim": "ual1/Swim_Fwd_Loop", "float": "ual1/Swim_Idle_Loop", "roll": "ual1/Roll",
    "slash": "ual2/Sword_Regular_A", "slashBack": "ual2/Sword_Regular_A_Rec", "cut": "ual2/Sword_Regular_B", "cutBack": "ual2/Sword_Regular_B_Rec", "finisher": "ual2/Sword_Regular_C", "chop": "ual1/Sword_Attack", "block": "ual2/Sword_Block", "bash": "ual2/Shield_OneShot", "shieldBreak": "ual2/Idle_Shield_Break",
    "throw": "ual2/OverhandThrow", "jab": "ual1/Punch_Jab", "cross": "ual1/Punch_Cross", "hook": "ual2/Melee_Hook", "hookBack": "ual2/Melee_Hook_Rec",
    "castStart": "ual1/Spell_Simple_Enter", "castHold": "ual1/Spell_Simple_Idle_Loop", "castThrow": "ual1/Spell_Simple_Shoot", "castEnd": "ual1/Spell_Simple_Exit",
    "hitChest": "ual1/Hit_Chest", "hitHead": "ual1/Hit_Head", "knockback": "ual2/Hit_Knockback", "death": "ual1/Death01", "standUp": "ual2/LayToIdle", "drink": "ual2/Consume", "interact": "ual1/Interact", "pickUp": "ual1/PickUp_Table", "kneel": "ual1/Fixing_Kneeling", "nod": "ual2/Yes", "cheer": "ual1/Dance_Loop",
}
# Без цих рухів герой не стоїть, не йде й не лежить; решту сайт бере другим файлом після першого кадру.
BASE = {
    "idle", "easy", "handOnHip", "post", "heavy", "study", "clasp", "nimble",
    "guard", "shieldGuard", "greatReady", "spearReady", "staffReady", "twinReady", "bowReady", "crossbowReady", "fistsReady",
    "walk", "jog", "sprint", "sneak", "crouch", "float", "swim", "glide", "climb", "jumpUp", "jumpFly", "jumpLand",
    "prone", "crawl", "onKnee", "drop", "getUp", "death", "slump", "standUp",
}
# Ніхто їх не грає. Щоб повернути рух, прибери його звідси й додай до ClipName.
UNUSED = {"talk", "torch", "lantern", "foldArms", "stroll", "climbUp", "finisher", "shieldBreak", "jab", "hook", "hookBack", "castHold", "knockback", "pickUp", "kneel"}
GAITS = ("walk", "stroll", "jog", "sprint", "sneak")
LOOPS = {name for name, path in CLIPS.items() if path.endswith("_Loop") or name in ("kneel", "guard")}
RENAMED = {"DEF-hips": "pelvis", "DEF-neck": "neck_01", "DEF-head": "head", "Head": "head"}
PARTS = {"shoulder": "clavicle", "upper_arm": "upperarm", "forearm": "lowerarm", "hand": "hand", "thigh": "thigh", "shin": "calf", "foot": "foot", "toe": "ball"}


def build_motion(packs: Path, out: Path) -> list:
    base = read_obj(packs / "mpfb/data/3dobjs/base.obj")
    bones = read_bones(packs / "mpfb/data/rigs/standard/rig.game_engine.json", read_joint_sources(base))
    names = [bone.name for bone in bones]
    rest = {bone.name: (base.spots[bone.head].mean(0), base.spots[bone.tail].mean(0)) for bone in bones}
    libraries = {key: Library(packs.parent / "motion" / path) for key, path in LIBRARIES.items()}
    aligns = {key: find_aligns(names, rest, library) for key, library in libraries.items()}
    layout, turns, moves, contacts, at = {}, [], [], [], 0
    for name, path in CLIPS.items():
        if name in UNUSED:
            continue
        key, clip = path.split("/")
        frames, pelvis, feet = sample_clip(libraries[key], clip, names, aligns[key])
        if name == "guard":
            frames = wrap_hilt(frames, names)
        touch = find_contacts(feet, name in LOOPS)
        speed = find_speed(feet, touch) if name in GAITS or name == "swim" else 0
        if name in GAITS:
            touch, speed = find_steps(feet, speed)
        layout[name] = {"at": at, "count": len(frames), "loops": name in LOOPS, "speed": round(speed, 4)}
        at += len(frames)
        turns.append(frames.reshape(len(frames), -1))
        moves.append(pelvis)
        contacts.append(touch)
    doll = Doll(names, [bone.parent for bone in bones], rest, find_fists(libraries["ual1"], names, aligns["ual1"]))
    for name, frames, pelvis, touch in author_clips(doll, RATE):
        layout[name] = {"at": at, "count": len(frames), "loops": name in LOOP_SPEEDS, "speed": LOOP_SPEEDS.get(name, 0)}
        at += len(frames)
        turns.append(to_turns(frames.reshape(-1, 3, 3))[:, :3].reshape(len(frames), -1))
        moves.append(pelvis)
        contacts.append(touch)
    parents = [names.index(bone.parent) if bone.parent in names else -1 for bone in bones]
    clip_at = list(layout).index
    raise_stance(turns, moves, clip_at("guard"), clip_at("post"), names, parents)
    turns[clip_at("slash")] = straighten_slash(turns[clip_at("slash")], names)
    facts = {"rate": RATE, "turnStep": TURN_STEP, "spotStep": SPOT_STEP, "bones": names, "parents": parents}
    assert BASE <= layout.keys(), BASE - layout.keys()

    def write(file: str, names_in: list, known: dict) -> dict:
        picked = [clip_at(name) for name in names_in]
        starts = np.cumsum([0] + [len(turns[at]) for at in picked])
        clips = {**known, **{name: {**layout[name], "at": int(at)} for name, at in zip(names_in, starts)}}
        gather = lambda rows: np.concatenate([rows[at] for at in picked])
        return write_pack(out / file, {**facts, "clips": clips}, {"turns": Steps(np.round(gather(turns) / TURN_STEP).astype(np.int64), len(names) * 3), "moves": Steps(np.round(gather(moves) / SPOT_STEP).astype(np.int64), 3), "contacts": gather(contacts).astype(np.uint8)})

    acts = [name for name in layout if name not in BASE]
    unseen = {name: {**layout[name], "at": -1} for name in acts}
    return [write("motion.bin", [name for name in layout if name in BASE], unseen), write("motion-acts.bin", acts, {})]


def raise_stance(turns: list, moves: list, low: int, high: int, names: list, parents: list):
    """Ноги й спина — ближче до прямої стійки, руки разом із клинком згинаються, як були."""
    straight = to_quaternions(turns[high][:1])
    was, done = to_quaternions(turns[low]), []
    for at, (name, parent) in enumerate(zip(names, parents)):
        share = 0 if name.startswith(("clavicle", "upperarm", "lowerarm", "hand", *FINGERS)) else GUARD_RISE
        if parent < 0:
            done.append(blend(was[:, at], straight[:, at], share))
            continue
        bend, other = multiply(flip(was[:, parent]), was[:, at]), multiply(flip(straight[:, parent]), straight[:, at])
        done.append(multiply(done[parent], blend(bend, other, share)))
    raised = np.stack(done, 1)
    turns[low] = pack_turns(raised)
    moves[low] = moves[low] * (1 - GUARD_RISE) + moves[high][:1] * GUARD_RISE


def straighten_slash(turns: np.ndarray, names: list) -> np.ndarray:
    """Спина й голова прямішають, рука з клинком тримає свій напрям і йде тим самим шляхом, ліва проходить під щитом."""
    spun, shares = to_quaternions(turns), np.array(SLASH_STRAIGHTENS)
    leans = {name: find_lean(spun[:, names.index(name)]) for name in ("spine_02", "spine_03", "neck_01", "head")}
    for at, name in enumerate(names):
        if name in leans or name.startswith("clavicle"):
            spun[:, at] = tip_forward(spun[:, at], -leans.get(name, leans["spine_03"]) * shares)
        elif name.endswith("_l") and name.startswith(("upperarm", "lowerarm", "hand", *FINGERS)):
            spun[:, at] = tip_forward(spun[:, at], np.radians(SLASH_DROPS_LEFT))
    return pack_turns(spun)


def find_lean(turns: np.ndarray) -> np.ndarray:
    up = to_matrix(turns)[:, :, 1]
    return np.arctan2(up[:, 2], up[:, 1])


def tip_forward(turns: np.ndarray, angles: np.ndarray) -> np.ndarray:
    zero = 0 * angles
    return multiply(np.stack([np.sin(angles / 2), zero, zero, np.cos(angles / 2)], 1), turns)


def pack_turns(spun: np.ndarray) -> np.ndarray:
    return np.where(spun[..., 3:] < 0, -spun, spun)[..., :3].reshape(len(spun), -1)


def to_quaternions(turns: np.ndarray) -> np.ndarray:
    spun = turns.reshape(len(turns), -1, 3)
    return np.concatenate([spun, np.sqrt(np.clip(1 - (spun ** 2).sum(-1, keepdims=True), 0, 1))], -1)


def flip(turn: np.ndarray) -> np.ndarray:
    return turn * [-1, -1, -1, 1]


def multiply(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    a, b = np.broadcast_arrays(a, b)
    spot = a[..., 3:] * b[..., :3] + b[..., 3:] * a[..., :3] + np.cross(a[..., :3], b[..., :3])
    return np.concatenate([spot, a[..., 3:] * b[..., 3:] - (a[..., :3] * b[..., :3]).sum(-1, keepdims=True)], -1)


def blend(a: np.ndarray, b: np.ndarray, share: float) -> np.ndarray:
    near = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b)
    mixed = a * (1 - share) + near * share
    return mixed / np.linalg.norm(mixed, axis=-1, keepdims=True)


def wrap_hilt(frames: np.ndarray, names: list) -> np.ndarray:
    """У бібліотеці кулак порожній, і руківʼя проходить крізь пальці. Кути хвату рахує solve_grip.py."""
    grip = json.loads((Path(__file__).parent / "hilt_grip.json").read_text())
    frames = frames.copy()
    for frame in frames:
        x, y, z = frame[names.index("hand_r")]
        hand = to_matrix(np.array([[x, y, z, np.sqrt(max(0, 1 - x * x - y * y - z * z))]]))[0]
        for finger, turn in grip.items():
            frame[names.index(finger + "_r")] = to_turns((hand @ np.array(turn))[None])[0, :3]
    return frames


def find_fists(library: "Library", names: list, aligns: dict) -> dict:
    """Як пальці правої руки тримають руківʼя, відносно кисті."""
    turns = sample_clip(library, "Sword_Idle", names, aligns)[0][0]
    turn = {name: to_matrix(np.append(value, np.sqrt(max(0, 1 - value @ value)))[None])[0] for name, value in zip(names, turns)}
    return {f"{finger}_0{number}": turn["hand_r"].T @ turn[f"{finger}_0{number}_r"] for finger in FINGERS for number in (1, 2, 3)}


class Library:
    def __init__(self, path: Path):
        data = path.read_bytes()
        size = struct.unpack("<I", data[12:16])[0]
        self.tree, self.data = json.loads(data[20:20 + size]), data[28 + size:]
        nodes = self.tree["nodes"]
        self.parents = {child: at for at, node in enumerate(nodes) for child in node.get("children", [])}
        self.nodes = {rename(node.get("name", "")): at for at, node in enumerate(nodes)}
        skin = self.tree["skins"][0]
        binds = np.linalg.inv(self.read(skin["inverseBindMatrices"]).reshape(-1, 4, 4).transpose(0, 2, 1))
        self.rest = {rename(nodes[joint]["name"]): bind for joint, bind in zip(skin["joints"], binds)}
        self.clips = {clip["name"]: clip for clip in self.tree["animations"]}

    def read(self, at: int) -> np.ndarray:
        accessor = self.tree["accessors"][at]
        view = self.tree["bufferViews"][accessor["bufferView"]]
        width = {"SCALAR": 1, "VEC3": 3, "VEC4": 4, "MAT4": 16}[accessor["type"]]
        start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        assert accessor["componentType"] == 5126 and "byteStride" not in view
        return np.frombuffer(self.data, np.float32, accessor["count"] * width, start).reshape(-1, width).astype(float)

    def sample(self, clip: str) -> dict:
        """Матриці вузлів у просторі моделі для кожного кадру."""
        channels = self.clips[clip]["channels"]
        samplers = self.clips[clip]["samplers"]
        length = max(self.read(sampler["input"]).max() for sampler in samplers)
        times = np.linspace(0, length, max(2, round(length * RATE) + 1))
        tracks = {}
        for channel in channels:
            sampler = samplers[channel["sampler"]]
            tracks[(channel["target"]["node"], channel["target"]["path"])] = sample_track(self.read(sampler["input"])[:, 0], self.read(sampler["output"]), times, channel["target"]["path"], sampler.get("interpolation", "LINEAR"))
        worlds = {}

        def find_world(at: int) -> np.ndarray:
            if at not in worlds:
                node = self.tree["nodes"][at]
                read = lambda path, plain: tracks.get((at, path), np.tile(np.array(node.get(path, plain), float), (len(times), 1)))
                local = np.tile(np.eye(4), (len(times), 1, 1))
                local[:, :3, :3] = to_matrix(read("rotation", [0, 0, 0, 1])) * read("scale", [1, 1, 1])[:, None, :]
                local[:, :3, 3] = read("translation", [0, 0, 0])
                worlds[at] = find_world(self.parents[at]) @ local if at in self.parents else local
            return worlds[at]
        return {name: find_world(at) for name, at in self.nodes.items() if name in self.rest}


def rename(name: str) -> str:
    if name in RENAMED:
        return RENAMED[name]
    if not name.startswith("DEF-"):
        return name
    words = name[4:].split(".")
    side = f"_{words.pop().lower()}" if words[-1] in ("L", "R") else ""
    if words[0] == "spine":
        return f"spine_{words[1][1:]}"
    return f"{PARTS.get(words[0], words[0].removeprefix('f_'))}{f'_{words[1]}' if len(words) > 1 else ''}{side}"


def sample_track(keys: np.ndarray, values: np.ndarray, times: np.ndarray, path: str, way: str) -> np.ndarray:
    assert way in ("LINEAR", "STEP"), way
    after = np.clip(np.searchsorted(keys, times), 1, max(len(keys) - 1, 1)) if len(keys) > 1 else np.zeros(len(times), int)
    before = np.maximum(after - 1, 0)
    share = np.clip((times - keys[before]) / np.maximum(keys[after] - keys[before], 1e-6), 0, 1)[:, None]
    low, high = values[before], values[after]
    if path == "rotation":
        high = np.where((low * high).sum(1, keepdims=True) < 0, -high, high)
    mixed = low + (high - low) * share
    return mixed / np.linalg.norm(mixed, axis=1, keepdims=True) if path == "rotation" else mixed


def to_matrix(turns: np.ndarray) -> np.ndarray:
    x, y, z, w = turns.T
    return np.stack([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)], -1).reshape(-1, 3, 3)


def to_turns(matrices: np.ndarray) -> np.ndarray:
    """Кватерніон із найбільшим власним числом стійкий і біля повороту на 180 градусів; w завжди додатне."""
    m = matrices
    k = np.zeros((len(m), 4, 4))
    k[:, 0, 0], k[:, 1, 1], k[:, 2, 2], k[:, 3, 3] = m[:, 0, 0] - m[:, 1, 1] - m[:, 2, 2], m[:, 1, 1] - m[:, 0, 0] - m[:, 2, 2], m[:, 2, 2] - m[:, 0, 0] - m[:, 1, 1], m[:, 0, 0] + m[:, 1, 1] + m[:, 2, 2]
    k[:, 0, 1] = k[:, 1, 0] = m[:, 0, 1] + m[:, 1, 0]
    k[:, 0, 2] = k[:, 2, 0] = m[:, 0, 2] + m[:, 2, 0]
    k[:, 1, 2] = k[:, 2, 1] = m[:, 1, 2] + m[:, 2, 1]
    k[:, 0, 3] = k[:, 3, 0] = m[:, 2, 1] - m[:, 1, 2]
    k[:, 1, 3] = k[:, 3, 1] = m[:, 0, 2] - m[:, 2, 0]
    k[:, 2, 3] = k[:, 3, 2] = m[:, 1, 0] - m[:, 0, 1]
    turns = np.linalg.eigh(k)[1][:, :, 3]
    return np.where(turns[:, 3:] < 0, -turns, turns)


def unit(value: np.ndarray) -> np.ndarray:
    return value / np.linalg.norm(value)


def build_frame(main: np.ndarray, side: np.ndarray) -> np.ndarray:
    x = unit(main)
    z = unit(side - x * (side @ x))
    return np.stack([x, np.cross(z, x), z], 1)


def turn_between(start: np.ndarray, end: np.ndarray) -> np.ndarray:
    a, b = unit(start), unit(end)
    v, c = np.cross(a, b), a @ b
    cross = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + cross + cross @ cross / (1 + c)


def find_aligns(names: list, rest: dict, library: Library) -> dict:
    """Поворот, що ставить кістку героя так, як стоїть та сама кістка в позі спокою бібліотеки."""
    spot = {name: bind[:3, 3] for name, bind in library.rest.items()}
    aligns = {name: np.eye(3) for name in names}
    for side in ("_l", "_r"):
        chain = [("upperarm", "lowerarm"), ("lowerarm", "hand"), ("thigh", "calf"), ("calf", "foot")]
        for name, child in chain:
            aligns[name + side] = turn_between(rest[child + side][0] - rest[name + side][0], spot[child + side] - spot[name + side])
        toes = [(at["ball" + side] - at["foot" + side]) * [1, 0, 1] for at in ({key: ends[0] for key, ends in rest.items()}, spot)]
        aligns["foot" + side] = aligns["ball" + side] = turn_between(*toes)
        palms = [build_frame(at["middle_01" + side] - at["hand" + side], at["index_01" + side] - at["pinky_01" + side]) for at in ({key: ends[0] for key, ends in rest.items()}, spot)]
        palm = palms[1] @ palms[0].T
        aligns["hand" + side] = palm
        for finger in ("index", "middle", "ring", "pinky", "thumb"):
            for number in (1, 2, 3):
                name = f"{finger}_0{number}{side}"
                after = f"{finger}_0{number + 1}{side}"
                mine = palm @ (rest[name][1] - rest[name][0])
                aligns[name] = turn_between(mine, spot[after] - spot[name]) @ palm if after in spot and number < 3 else aligns[f"{finger}_0{number - 1}{side}"]
    return aligns


def sample_clip(library: Library, clip: str, names: list, aligns: dict) -> tuple:
    worlds = library.sample(clip)
    rest = library.rest
    leg = np.linalg.norm(rest["thigh_l"][:3, 3] - rest["calf_l"][:3, 3]) + np.linalg.norm(rest["calf_l"][:3, 3] - rest["foot_l"][:3, 3])
    count = len(worlds["pelvis"])
    turns = np.zeros((count, len(names), 3))
    for at, name in enumerate(names):
        if name not in worlds:
            continue
        world = worlds[name][:, :3, :3]
        world = world / np.linalg.norm(world, axis=1, keepdims=True)
        bind = rest[name][:3, :3] / np.linalg.norm(rest[name][:3, :3], axis=0)
        turns[:, at] = to_turns(world @ bind.T @ aligns[name])[:, :3]
    pelvis = (worlds["pelvis"][:, :3, 3] - rest["pelvis"][:3, 3]) / leg
    feet = {key: worlds[key][:, :3, 3] / leg for key in ("foot_l", "foot_r", "ball_l", "ball_r")}
    feet["floor"] = min(rest[key][1, 3] for key in ("ball_l", "ball_r")) / leg
    feet["ankle"] = min(rest[key][1, 3] for key in ("foot_l", "foot_r")) / leg
    return turns, pelvis, feet


def find_contacts(feet: dict, loops: bool) -> np.ndarray:
    """Біти: 1 — ліва стопа на землі, 2 — права."""
    bits = np.zeros(len(feet["foot_l"]), int)
    for bit, side in ((1, "_l"), (2, "_r")):
        low = (feet["ball" + side][:, 1] < feet["floor"] + 0.035) | (feet["foot" + side][:, 1] < feet["ankle"] + 0.03)
        bits += bit * low
    return bits


def find_steps(feet: dict, speed: float) -> tuple:
    """У ході опора — лише мить, коли подушечка стопи вже лежить і їде назад разом із землею: на пʼяті стопа ще котиться."""
    for _ in range(3):
        touch = np.zeros(len(feet["ball_l"]), int)
        for bit, side in ((1, "_l"), (2, "_r")):
            spots = feet["ball" + side][:-1]
            way = (np.roll(spots[:, 2], 1) - np.roll(spots[:, 2], -1)) * RATE / 2
            low = (spots[:, 1] < feet["floor"] + 0.035) & (way > speed * 0.5)
            low = keep_longest(low)
            touch += bit * np.append(low, low[0])
        speed = find_speed(feet, touch)
    return touch, speed


def keep_longest(low: np.ndarray) -> np.ndarray:
    """Стопа торкається землі раз за коло: носок, що ковзнув іще раз перед відривом, — не опора."""
    count = len(low)
    runs = [next((far for far in range(count) if not low[(start + far) % count]), count) for start in range(count)]
    best = int(np.argmax(runs))
    kept = np.zeros(count, bool)
    kept[(best + np.arange(runs[best])) % count] = True
    return kept


def find_speed(feet: dict, touch: np.ndarray) -> float:
    """Швидкість ходи в довжинах ноги за секунду: на стільки опорна стопа їде назад."""
    speeds = []
    for bit, side in ((1, "_l"), (2, "_r")):
        way = np.diff(feet["ball" + side][:, 2]) * RATE
        planted = (touch[1:] & bit > 0) & (touch[:-1] & bit > 0) & (way < 0)
        speeds += (-way[planted]).tolist()
    return float(np.median(speeds)) if speeds else 0.0
