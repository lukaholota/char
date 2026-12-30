"""Перетинчасте крило: пальці з власними кістками, між ними натягнута шкіра з двох шарів."""
import numpy as np

from pieces import MEMBRANE, Piece
from plumage import point_out

THICK = 0.0035


def reach_along(root, angle, long, arch, share):
    """Палець трохи вигнутий угору, як напнутий лук."""
    share = np.asarray(share, float)[..., None]
    return np.asarray(root) + point_out(angle) * long * share + np.array([0, 1.0, 0]) * arch * np.sin(share * np.pi)


def weave(spots, shares, dye, facing=(0, 1, 0)) -> Piece:
    """Полотно з решітки точок: верх і низ — окремі шари, бо шкіра малюється лише з лиця."""
    rows, cols = spots.shape[:2]
    along, across = np.gradient(spots, axis=0), np.gradient(spots, axis=1)
    normals = np.cross(across, along)
    normals /= np.linalg.norm(normals, axis=2, keepdims=True) + 1e-9
    normals *= np.sign((normals @ np.asarray(facing, float)).mean())
    at = np.arange(rows * cols).reshape(rows, cols)
    a, b, c, d = at[:-1, :-1].ravel(), at[:-1, 1:].ravel(), at[1:, 1:].ravel(), at[1:, :-1].ravel()
    faces = np.concatenate([np.stack([a, b, c], 1), np.stack([a, c, d], 1)])
    flat, up = spots.reshape(-1, 3), normals.reshape(-1, 3)
    lies = np.cross(flat[faces[:, 1]] - flat[faces[:, 0]], flat[faces[:, 2]] - flat[faces[:, 0]])
    if (lies * up[faces[:, 0]]).sum() < 0:
        faces = faces[:, ::-1]
    count = len(flat)
    return Piece(
        np.concatenate([flat + up * THICK, flat - up * THICK]), np.concatenate([faces, faces[:, ::-1] + count]), np.concatenate([up, -up]), next(iter(shares)), MEMBRANE,
        np.concatenate([np.full(count, 0.95), np.full(count, 0.70)]), detail=1, dye=np.tile(dye.reshape(-1, 4), (2, 1)), shares={name: np.tile(value.ravel(), 2) for name, value in shares.items()},
    )


def span_spines(first, second, bones, facing, rows=4, cols=5, sag=0.34, dye=None) -> Piece:
    """Перетинка між двома шипами (фрил, гребінь-вітрило); вільний край увігнутий."""
    along, across = np.meshgrid(np.linspace(0.02, 1, rows), np.linspace(0, 1, cols), indexing="ij")
    reach = along * (1 - sag * np.sin(across * np.pi))
    a, b = (np.asarray(root, float) + (np.asarray(tip, float) - root) * reach[..., None] for root, tip in (first, second))
    return weave(a * (1 - across[..., None]) + b * across[..., None], {bones[0]: 1 - across, bones[1]: across} if bones[0] != bones[1] else {bones[0]: np.ones_like(across)}, tint(along, across, None) if dye is None else np.tile(dye, (rows, cols, 1)), facing)


def tint(along, across, thick_at):
    """Край перетинки тонший і світліший, біля кістки — темніший."""
    bone = np.clip(1 - np.abs(across - np.round(across)) * 6, 0, 1) if thick_at is None else thick_at
    return np.stack([0.04 + 0.14 * along, 0.30 + 0.36 * bone * (1 - along * 0.5), 0.62 - 0.3 * bone, 0.50 + 0 * along], -1)


def span_fingers(first, second, rows=6, cols=5) -> Piece:
    """Перетинка між двома пальцями; вільний край увігнутий і рваний, середина провисає."""
    along, across = np.meshgrid(np.linspace(0.02, 1, rows), np.linspace(0, 1, cols), indexing="ij")
    belly = np.sin(across * np.pi)
    # Зубці однакові в усіх крилах: рваний край має не мерехтіти між перебудовами.
    torn = np.interp(across, np.linspace(0, 1, 11), [0, 0.02, 0.13, 0.01, 0.06, -0.01, 0.17, 0.03, 0.10, 0.0, 0])
    reach = along * (1 - 0.34 * belly - torn * along ** 2)
    a, b = (reach_along(root, angle, long, arch, reach) for _, root, angle, long, arch in (first, second))
    spots = a * (1 - across[..., None]) + b * across[..., None]
    spots[..., 1] -= 0.075 * belly * along
    return weave(spots, {first[0]: 1 - across, second[0]: across}, tint(along, across, None))


def span_arm(arm, finger, flank, bones, rows=6, cols=9) -> Piece:
    """Перетинка від останнього пальця до боку: зверху тримається руки крила."""
    shoulder, elbow, wrist = (np.asarray(joint, float) for joint in arm)
    along, across = np.meshgrid(np.linspace(0, 1, rows), np.linspace(0, 1, cols), indexing="ij")
    bend = np.linalg.norm(wrist - elbow) / (np.linalg.norm(wrist - elbow) + np.linalg.norm(elbow - shoulder))
    lead = np.stack([np.interp(across, [0, bend, 1], [wrist[axis], elbow[axis], shoulder[axis]]) for axis in range(3)], -1)
    name, root, angle, long, arch = finger
    trail = reach_along(root, angle, long, 0, np.ones_like(across)) * (1 - across[..., None]) + np.asarray(flank) * across[..., None]
    belly = np.sin(across * np.pi)
    trail += (lead - trail) * (0.26 * belly)[..., None]
    torn = np.interp(across, np.linspace(0, 1, 11), [0, 0.01, 0.09, 0, 0.04, 0, 0.11, 0.02, 0.07, 0.0, 0])
    spots = lead + (trail - lead) * (along * (1 - torn * along ** 2))[..., None]
    spots[..., 1] += arch * np.sin(along * np.pi) * (1 - across) - 0.060 * belly * along
    on_arm = (1 - along) * np.clip(across * 5, 0, 1)
    upper = np.clip((across - bend) * 6 + 0.5, 0, 1)
    free = 1 - on_arm
    held = np.clip(across, 0, 1) ** 0.8
    return weave(spots, {name: free * (1 - held), bones[1]: on_arm * (1 - upper), bones[0]: on_arm * upper, bones[2]: free * held}, tint(along, across, np.clip(1 - along * 4, 0, 1)))
