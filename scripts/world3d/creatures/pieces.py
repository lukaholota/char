"""Дрібні тверді частини: зуби, кігті, очі. Матеріали — номери в палітрі рушія."""
from dataclasses import dataclass, replace

import numpy as np
import trimesh

COAT, LEATHER, HORN, TOOTH, GUM, EYE, MEMBRANE, JELLY, SCALE, KEEL, SKIN, SHANK = range(12)


# Кістка мʼякого ременя: він гнеться разом зі шкірою під ним.
UNDERLYING = "underlying"


@dataclass
class Piece:
    spots: np.ndarray
    faces: np.ndarray
    normals: np.ndarray
    bone: str
    matter: int
    shade: np.ndarray
    detail: int = 0
    dye: np.ndarray = None      # барва рогу чи дзьоба; без неї — напрям погляду
    shares: dict = None         # частки кісток, коли шматок тримає не одна


def bend_cone(root, tip, radius, bone, matter, bow=(0, 0, 0), sides=6, rings=3, flat=1.0, detail=0, ridges=0.0) -> Piece:
    """Кіготь чи ікло: конус, вигнутий на `bow`."""
    root, tip, bow = (np.asarray(v, float) for v in (root, tip, bow))
    way = tip - root
    way /= np.linalg.norm(way)
    side = np.cross(way, [0, 1, 0] if abs(way[1]) < 0.9 else [0, 0, 1])
    side /= np.linalg.norm(side)
    other = np.cross(way, side)
    turns = np.arange(sides) / sides * 2 * np.pi
    spots, shade = [], []
    for ring in range(rings):
        t = ring / rings
        thick = radius * (1 - t) ** 0.75 * (1 + ridges * (ring % 2))
        center = root + (tip - root) * t + bow * np.sin(t * np.pi)
        spots.append(center + np.cos(turns)[:, None] * side * thick * flat + np.sin(turns)[:, None] * other * thick)
        groove = 0.45 if ridges and ring % 2 == 0 else 0
        shade.append(np.full(sides, (0.45 + 0.55 * min(1, t * 2)) * (1 - groove)))
    spots = np.concatenate([*spots, tip[None]])
    faces = []
    for ring in range(rings - 1):
        for at in range(sides):
            a, b = ring * sides + at, ring * sides + (at + 1) % sides
            faces += [[a, b, b + sides], [a, b + sides, a + sides]]
    last = (rings - 1) * sides
    faces += [[last + at, last + (at + 1) % sides, len(spots) - 1] for at in range(sides)]
    faces = np.array(faces)
    mesh = trimesh.Trimesh(spots, faces, process=False)
    if np.einsum("ij,ij->i", mesh.vertex_normals[:sides], spots[:sides] - root).mean() < 0:
        faces = faces[:, ::-1]
        mesh = trimesh.Trimesh(spots, faces, process=False)
    return Piece(spots, faces, np.array(mesh.vertex_normals), bone, matter, np.concatenate([*shade, [1]]), detail=detail)


def round_eye(center, radius, bone, detail=0) -> Piece:
    ball = trimesh.creation.icosphere(2 if detail == 0 else 1, 1.0)
    way = np.array(ball.vertices)
    return Piece(way * radius + center, np.array(ball.faces), way, bone, EYE, np.ones(len(way)), detail)


def carve_piece(sculpt, cell, target, bone, matter, detail=0, shade=0.8) -> Piece:
    from hide import thin_out
    spots, faces = sculpt.mesh(cell)
    spots, faces = thin_out(spots, faces, target, [])
    return Piece(spots, faces, sculpt.normals(spots), bone, matter, np.full(len(spots), shade), detail=detail)


def simplify(piece: Piece, share) -> Piece:
    """Здалеку великому жорсткому шматку досить частки трикутників; дрібні й гнучкі лишаються як є."""
    if share >= 1 or piece.shares or len(piece.faces) < 200:
        return piece
    from hide import thin_out
    from scipy.spatial import cKDTree
    spots, faces = thin_out(piece.spots, piece.faces, int(len(piece.faces) * share), [])
    near = cKDTree(piece.spots).query(spots)[1]
    return replace(piece, spots=spots, faces=faces, normals=piece.normals[near], shade=piece.shade[near], dye=None if piece.dye is None else piece.dye[near])


def mirror(piece: Piece) -> Piece:
    flip = np.array([-1, 1, 1])
    swap = lambda name: name[:-1] + "R" if name.endswith(".L") else name
    shares = {swap(name): value for name, value in piece.shares.items()} if piece.shares else None
    return Piece(piece.spots * flip, piece.faces[:, ::-1], piece.normals * flip, swap(piece.bone), piece.matter, piece.shade, piece.detail, piece.dye, shares)
