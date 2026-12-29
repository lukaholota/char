"""Переносить матеріал шкіри (кольорові зони, пігмент, пори й зморшки) з карт іншої голови на нашу розгортку через відповідність поверхонь.

Вхід у HERO_LAB/skin-source: head.npz (v, t, uv), albedo.png, detail.png, marks.json — пари точок (джерело, наше середнє обличчя) на половині x≥0.
Вихід: HERO_LAB/skin-taken-<сторона>.npz — колір відносно середнього тону, пори, зморшки й довіра (0–1) для кожної точки растра. Риси обличчя джерела не беруться.
"""
import json
import sys

import trimesh
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import binary_fill_holes, distance_transform_edt, gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

from lab_write import *
from noise import find_clouds
from sculpt import ease
from PIL import Image

SOURCE = LAB / "skin-source"
FAR = .012  # метрів: далі поверхні вже не відповідають одна одній
Image.MAX_IMAGE_PIXELS = None


def read_marks():
    pairs = np.array(json.loads((SOURCE / "marks.json").read_text())["pairs"], float)
    mirrored = pairs[pairs[:, 0, 0] > 1e-6] * [-1, 1, 1]
    return np.concatenate([pairs, mirrored])


def find_warp(pairs):
    return RBFInterpolator(pairs[:, 0], pairs[:, 1], kernel="thin_plate_spline", smoothing=1e-7)


def blur_known(values, known, wide):
    """Розмиття, що не бере кольору з брів, губ і порожнечі."""
    share = gaussian_filter(known.astype(np.float32), wide)
    return np.stack([gaussian_filter(values[..., k] * known, wide) for k in range(values.shape[-1])], -1) / np.maximum(share, 1e-4)[..., None], share


def find_depth(mask):
    """Відстань до краю в пікселях. Ціла лише половина джерела: зріз посеред обличчя відбиваємо, це не край."""
    return distance_transform_edt(np.c_[mask, mask[:, ::-1]])[:, :mask.shape[1]].astype(np.float32)


def fill_half(known):
    """Брови, очі й рот — діри всередині обличчя; рот торкається зрізу, тож закриваємо його й там."""
    closed = known.copy()
    rows = known[:, -1].nonzero()[0]
    closed[rows.min():rows.max(), -1] = True
    return binary_fill_holes(closed)


def find_streaks(height, wide):
    """1 там, де рельєф тягнеться в один бік (зморшка), 0 — де він рівний на всі боки (пори)."""
    down, across = np.gradient(height)
    dd, aa, da = (gaussian_filter(pair, wide) for pair in (down * down, across * across, down * across))
    return np.sqrt((dd - aa) ** 2 + 4 * da ** 2) / np.maximum(dd + aa, 1e-12)


def split_layers(albedo, detail, known, dense):
    """Зони кольору (лише розмиті), пори, зморшки й довіра окремо. dense — пікселів розгортки на метр."""
    zones, _ = blur_known(albedo, known, .006 * dense)
    level = blur_known(detail[..., None], known, .004 * dense)[0][..., 0]
    fine = detail - blur_known(detail[..., None], known, .0006 * dense)[0][..., 0]
    line = ease(.15, .4, find_streaks(fine * known, .002 * dense))
    pores, folds = np.clip(fine, -.008, .008) * (1 - line), np.maximum(level - detail - .003, 0) * line
    whole = fill_half(known)
    trust = ease(0, .018, find_depth(whole) / dense)
    # Колір у дірах брів і рота добудований розмиттям, а рельєфу там нема.
    solid = trust * ease(.0005, .004, find_depth(known) / dense)
    return zones, pores * solid, folds * solid, trust


def read_layers(head):
    known = np.asarray(Image.open(SOURCE / "known.png").convert("L")) > 127
    side, (rows, columns) = len(known), (known.any(axis).nonzero()[0].max() + 1 for axis in (1, 0))
    part = lambda image: np.asarray(image.crop((0, 0, columns, rows)), np.float32) / 255
    shades = part(Image.open(SOURCE / "albedo.png").convert("RGB"))
    albedo = np.where(shades < .04045, shades / 12.92, ((shades + .055) / 1.055) ** 2.4)
    return split_layers(albedo, part(Image.open(SOURCE / "detail.png").convert("L")), known[:rows, :columns], find_density(head) * side), side


def build_finder(source):
    """Найближча точка поверхні джерела; напрям теж рахується, щоб щока не впала на вухо."""
    spread, faces = trimesh.sample.sample_surface(source, 400_000, seed=1)
    wide = .012  # метрів за повний розворот поверхні
    tree = cKDTree(np.c_[spread, source.face_normals[faces] * wide])
    return lambda spots, normals: faces[tree.query(np.c_[spots, normals * wide], workers=2)[1]]


def find_spots(source, spots, face):
    corners = source.triangles[face]
    share = np.clip(trimesh.triangles.points_to_barycentric(corners, spots, method="cross"), 0, 1)
    share /= share.sum(1, keepdims=True)
    return (corners * share[..., None]).sum(1), share


def find_density(head):
    """Скільки часток розгортки припадає на метр поверхні."""
    size = lambda corners: np.linalg.norm(np.cross(corners[:, 1] - corners[:, 0], corners[:, 2] - corners[:, 0]), axis=1)
    flat = np.concatenate([head["uv"], np.zeros((*head["uv"].shape[:2], 1))], -1)
    return np.median(np.sqrt(size(flat) / np.maximum(size(head["v"][head["t"]]), 1e-12)))


def sample(image, uv, side):
    at = np.stack([(1 - uv[:, 1]) * side - .5, uv[:, 0] * side - .5])
    layers = image[..., None] if image.ndim == 2 else image
    return np.stack([map_coordinates(layers[..., k], at, order=1, mode="nearest") for k in range(layers.shape[-1])], 1)


def slide_side(spots, normals):
    """Ціла лише права щока джерела: другий бік беремо зі зсувом 5–20 мм, біля носа його нема, щоб не було шва."""
    flip = (spots[:, 0] > 0)[:, None]
    sway = np.stack([find_clouds(spots, .06, 2, 200 + k) - .5 for k in range(3)], 1) * .055
    sway = (sway - normals * (sway * normals).sum(1, keepdims=True)) * ease(.010, .045, spots[:, 0])[:, None]
    return np.where(flip, (spots + sway) * [-1, 1, 1], spots), np.where(flip, normals * [-1, 1, 1], normals)


if __name__ == "__main__":
    side = int(sys.argv[1])
    head = np.load(SOURCE / "head.npz")
    corner_uv = head["uv"]
    source = trimesh.Trimesh(find_warp(read_marks())(head["v"]), head["t"], process=False)
    raw, quads, _ = load("head2")
    corners = tris(quads)
    raster = np.load(LAB / f"raster-{side}.npz")
    seen = raster["who"] >= 0
    rings, shares = corners[raster["who"][seen]], raster["share"][seen]
    turns = trimesh.Trimesh(raw, corners, process=False).vertex_normals
    (*layers, trust), wide = read_layers(head)
    find_face, parts = build_finder(source), []
    for ring, share in zip(*(np.array_split(values, len(rings) // 150_000 + 1) for values in (rings, shares))):  # частинами: 2048 інакше бере понад гігабайт
        weigh = lambda values: values[ring[:, 0]] * (1 - share.sum(1))[:, None] + values[ring[:, 1]] * share[:, :1] + values[ring[:, 2]] * share[:, 1:]
        spots, normals = slide_side(weigh(raw), weigh(turns))
        face = find_face(spots, normals)
        close, inside = find_spots(source, spots, face)
        uv = (corner_uv[face] * inside[..., None]).sum(1)
        near = ease(FAR, FAR * .5, np.linalg.norm(close - spots, axis=1))[:, None]
        zone, pores, folds = (sample(layer, uv, wide) for layer in layers)
        parts.append(np.concatenate([zone, pores * near, folds * near, sample(trust, uv, wide) * near], 1).astype(np.float32))
    taken = np.concatenate(parts)
    zone, sure = taken[:, :3], taken[:, 5]
    print("частка розгортки з довірою понад половину", (sure > .5).mean().round(3))
    save = {"skin": np.clip(zone / np.average(zone, 0, sure), .5, 1.5), "pores": taken[:, 3], "folds": taken[:, 4], "sure": sure}
    np.savez_compressed(LAB / f"skin-taken-{side}.npz", **{name: values.astype(np.float16) for name, values in save.items()})
