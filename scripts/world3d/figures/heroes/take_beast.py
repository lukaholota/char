"""Вирізає голову з завантаженої моделі звіра: сітка, розгортка й карта кольору для beasts.py.

python -I take_beast.py <model.glb> <вихід.npz> x0 x1 y0 y1 z0 z1   (межі голови в метрах моделі)
"""
import io
import json
import struct
import sys

import numpy as np
from PIL import Image

KINDS = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
WIDTHS = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}


def read_model(path):
    data = open(path, "rb").read()
    size = struct.unpack_from("<I", data, 12)[0]
    facts, body = json.loads(data[20 : 20 + size]), data[28 + size :]

    def slice_view(view):
        view = facts["bufferViews"][view]
        return body[view.get("byteOffset", 0) :][: view["byteLength"]]

    def read(accessor):
        one = facts["accessors"][accessor]
        width = WIDTHS[one["type"]]
        return np.frombuffer(slice_view(one["bufferView"])[one.get("byteOffset", 0) :], KINDS[one["componentType"]], one["count"] * width).reshape(-1, width)

    shape = facts["meshes"][0]["primitives"][0]
    texture = facts["materials"][shape["material"]]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
    image = Image.open(io.BytesIO(slice_view(facts["images"][facts["textures"][texture]["source"]]["bufferView"]))).convert("RGB")
    return read(shape["attributes"]["POSITION"]), read(shape["indices"]).reshape(-1, 3).astype(np.int64), read(shape["attributes"]["TEXCOORD_0"]), image


def cut_box(v, f, box):
    low, high = np.array(box, float).reshape(3, 2).T
    ids, faces = np.unique(f[((v[f] > low) & (v[f] < high)).all((1, 2))], return_inverse=True)
    return ids, faces.reshape(-1, 3)


if __name__ == "__main__":
    model, out, *box = sys.argv[1:]
    v, f, uv, image = read_model(model)
    ids, faces = cut_box(v, f, [float(edge) for edge in box])
    packed = io.BytesIO()
    image.resize((1024, 1024), Image.LANCZOS).save(packed, "WEBP", quality=82)
    np.savez_compressed(out, v=v[ids].astype(np.float32), f=faces.astype(np.uint16), uv=uv[ids].astype(np.float32), image=np.frombuffer(packed.getvalue(), np.uint8))
    print(out, len(ids), "вершин", len(faces), "трикутників")
