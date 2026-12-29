"""Пасма голови, що висять у повітрі: спрощення з'їдає корінь, а стебло пасма, що стирчить із тім'я вгору, гра бачить з вивороту й не малює — лишається кінець."""
import numpy as np
import trimesh
from scipy.spatial import cKDTree

PELT = 21
ROOT_GAP = 0.004
RISE, STAND = 0.002, 0.006
TRUNK_SIZE = 0.2  # більше за це — хобот, а не пасмо


def find_loose(spots, faces, is_tuft):
    """Які трикутники належать відірваним пасмам. is_tuft — на вершину; решта сітки — шкіра, роги, дзьоб."""
    of_tuft = is_tuft[faces[:, 0]]
    if not of_tuft.any():
        return of_tuft
    skin = trimesh.Trimesh(spots, faces[~of_tuft], process=False)
    ground, face = trimesh.sample.sample_surface(skin, 300_000, seed=1)
    same = np.unique(spots.round(6), axis=0, return_inverse=True)[1].reshape(-1)
    tufts = same[faces[of_tuft]]
    piece = trimesh.graph.connected_component_labels(np.concatenate([tufts[:, :2], tufts[:, 1:]]), node_count=same.max() + 1)[same]
    mine = np.unique(faces[of_tuft])
    gap, at = cKDTree(ground).query(spots[mine])
    of, order = piece[mine], np.lexsort((gap, piece[mine]))
    root = order[np.unique(of[order], return_index=True)[1]]
    base = np.zeros(piece.max() + 1, int)
    base[of[root]] = root
    crown = skin.face_normals[face[at[base[of]]], 1] > 0.5
    stands = crown & (gap > STAND) & (spots[mine][:, 1] > spots[mine][base[of], 1] + RISE)
    bad = np.unique(np.concatenate([of[root][gap[root] > ROOT_GAP], of[stands]]))
    bad = np.array([each for each in bad if np.ptp(spots[piece == each], axis=0).max() < TRUNK_SIZE], int)
    return of_tuft & np.isin(piece[faces[:, 0]], bad)


def drop_loose(keep, index, spots, kinds, parts):
    """Повертає рівень без відірваних пасом і їхню кількість трикутників."""
    faces = index.reshape(-1, 3)
    loose = find_loose(spots[keep], faces, (kinds[keep] == PELT) & (parts[keep] > 0))
    used, index = np.unique(faces[~loose], return_inverse=True)
    return keep[used], index.reshape(-1).astype(np.uint32), int(loose.sum())


if __name__ == "__main__":
    grid = trimesh.creation.box((0.2, 0.02, 0.2)).subdivide().subdivide()
    blade = np.array([[0, 0.0105, 0], [0.004, 0.0105, 0], [0.002, 0.012, 0.03]])
    for lift, turn, loose in ((0, 0, False), (0.02, 0, True), (0, 0.05, True)):
        tuft = blade + [0, lift, 0]
        tuft[2, 1] += turn
        spots, faces = np.concatenate([grid.vertices, tuft]), np.concatenate([grid.faces, [np.arange(3) + len(grid.vertices)]])
        assert find_loose(spots, faces, np.arange(len(spots)) >= len(grid.vertices)).any() == loose, (lift, turn)
