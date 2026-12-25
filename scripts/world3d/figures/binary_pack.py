"""Контейнер для сайту: довжина заголовка, JSON-заголовок, вирівняні масиви; усе стиснене gzip."""
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np

TYPES = {np.dtype("uint8"): "u8", np.dtype("int8"): "i8", np.dtype("uint16"): "u16", np.dtype("int16"): "i16", np.dtype("uint32"): "u32", np.dtype("float32"): "f32"}


class Steps:
    """Сусідні вершини схожі: різниці, розкладені на молодші й старші байти, gzip стискає вдвічі краще."""

    def __init__(self, values: np.ndarray, width: int = 1):
        rows = values.reshape(-1, width).astype(np.int64)
        changes = np.diff(rows, axis=0, prepend=np.zeros((1, width), np.int64)).T.reshape(-1)
        folded = np.where(changes >= 0, changes * 2, -changes * 2 - 1)
        assert folded.max(initial=0) < 65536, "крок між сусідами не вміщується в 16 бітів"
        self.width, self.size = width, int(values.size)
        self.bytes = (folded & 255).astype(np.uint8).tobytes() + (folded >> 8).astype(np.uint8).tobytes()


def write_pack(path: Path, facts: dict, arrays: dict) -> dict:
    layout, body = {}, bytearray()
    for name, values in arrays.items():
        body += b"\0" * (-len(body) % 4)
        if isinstance(values, Steps):
            layout[name] = {"type": "steps", "width": values.width, "at": len(body), "count": values.size}
            body += values.bytes
        else:
            layout[name] = {"type": TYPES[values.dtype], "at": len(body), "count": int(values.size)}
            body += values.tobytes()
    header = json.dumps({**facts, "arrays": layout}, separators=(",", ":"), ensure_ascii=False).encode()
    header += b" " * (-len(header) % 4)
    packed = gzip.compress(len(header).to_bytes(4, "little") + header + bytes(body), 9, mtime=0)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(packed)
    return {"file": path.name, "bytes": len(packed), "sha256": hashlib.sha256(packed).hexdigest()}


def write_level_packs(folder: Path, name: str, facts: dict, arrays: dict) -> dict:
    """Рівень 0 важить більше за решту разом, а слабкий екран його не малює: він іде окремим файлом. Назва масиву — <модель>[.частина]<рівень>.<атрибут>."""
    near = {key: values for key, values in arrays.items() if key.rsplit(".", 1)[0].endswith("0")}
    far = {key: values for key, values in arrays.items() if key not in near}
    near_facts = {**facts, "models": {model: {"layers": made["layers"]} for model, made in facts["models"].items()}}
    return {**write_pack(folder / f"{name}.bin", facts, far), "near": write_pack(folder / f"{name}-near.bin", near_facts, near)}


def read_pack(path: Path) -> tuple:
    """Заголовок і функція, що дістає масив за назвою."""
    raw = gzip.decompress(path.read_bytes())
    size = int.from_bytes(raw[:4], "little")
    facts = json.loads(raw[4:4 + size])
    kinds = {name: kind for kind, name in TYPES.items()}

    def read(name: str) -> np.ndarray:
        layout = facts["arrays"][name]
        at, count = 4 + size + layout["at"], layout["count"]
        if layout["type"] != "steps":
            return np.frombuffer(raw, kinds[layout["type"]], count, at)
        low, high = (np.frombuffer(raw, np.uint8, count, at + part * count).astype(np.int64) for part in (0, 1))
        folded = low | (high << 8)
        changes = np.where(folded & 1, -(folded + 1) // 2, folded // 2)
        return changes.reshape(layout["width"], -1).cumsum(1).T.reshape(-1)

    return facts, read


def quantize(values: np.ndarray, step: float) -> np.ndarray:
    rounded = np.round(values / step)
    assert np.abs(rounded).max(initial=0) <= 32767, "значення не вміщується в int16"
    return rounded.astype(np.int16)
