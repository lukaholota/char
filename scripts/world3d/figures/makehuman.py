"""Читання даних MakeHuman: сітка hm08, морфи, скелет, одяг. Довжини на виході — у метрах."""
import gzip
import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

DECIMETRE = 0.1
BODY_VERTICES = 13380


@dataclass
class Mesh:
    spots: np.ndarray
    uvs: np.ndarray
    faces: list
    groups: list


def read_obj(path: Path) -> Mesh:
    spots, uvs, faces, groups, group = [], [], [], [], ""
    for line in path.read_text(errors="replace").splitlines():
        words = line.split()
        if not words:
            continue
        if words[0] == "v":
            spots.append([float(word) for word in words[1:4]])
        elif words[0] == "vt":
            uvs.append([float(word) for word in words[1:3]])
        elif words[0] in ("g", "o"):
            group = words[1] if len(words) > 1 else ""
        elif words[0] == "f":
            corners = [word.split("/") for word in words[1:]]
            faces.append([(int(corner[0]) - 1, int(corner[1]) - 1 if len(corner) > 1 and corner[1] else -1) for corner in corners])
            groups.append(group)
    return Mesh(np.array(spots, np.float64) * DECIMETRE, np.array(uvs, np.float64).reshape(-1, 2), faces, groups)


def read_target(path: Path, count: int) -> np.ndarray:
    raw = gzip.decompress(path.read_bytes()).decode() if path.suffix == ".gz" else path.read_text(errors="replace")
    moves = np.zeros((count, 3))
    for line in raw.splitlines():
        words = line.split()
        if len(words) == 4 and not line.startswith("#"):
            moves[int(words[0])] = [float(word) for word in words[1:]]
    return moves * DECIMETRE


def read_joint_sources(mesh: Mesh) -> dict:
    sources = {}
    for face, group in zip(mesh.faces, mesh.groups):
        if group.startswith("joint-"):
            sources.setdefault(group, set()).update(corner[0] for corner in face)
    return {name: sorted(found) for name, found in sources.items()}


@dataclass
class Bone:
    name: str
    parent: str
    head: list
    tail: list


def read_bones(rig: Path, joints: dict) -> list:
    raw = json.loads(rig.read_text())

    def find_sources(end: dict) -> list:
        if end["strategy"] == "CUBE":
            return joints[end["cube_name"]]
        if end["strategy"] == "VERTEX":
            return [end["vertex_index"]]
        return end["vertex_indices"]

    bones, waiting = [], dict(raw)
    while waiting:
        for name, bone in list(waiting.items()):
            if bone["parent"] in waiting:
                continue
            bones.append(Bone(name, bone["parent"], find_sources(bone["head"]), find_sources(bone["tail"])))
            del waiting[name]
    return bones


def read_weights(path: Path, bones: list, count: int) -> np.ndarray:
    raw = json.loads(path.read_text())["weights"]
    weights = np.zeros((count, len(bones)))
    for index, bone in enumerate(bones):
        for vertex, weight in raw[bone.name]:
            weights[vertex, index] = weight
    return weights

