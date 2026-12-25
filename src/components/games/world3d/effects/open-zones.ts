import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ZoneView } from "@/rules/world3d/zones";
import type { WorldContext, WorldExtension } from "../session/world-extension";

type Placed = { zone: ZoneView; shift: Vec3Mm };
const HOME: Vec3Mm = [0, 0, 0];

/// Зони, які тримає сервер. Привʼязану несе її учасник: він ще йде туди, де правила вже бачать і його, і зону.
export function openZones({ effects, crew }: WorldContext): WorldExtension {
  let snapshot: Pick<WorldSnapshot, "zones" | "actors"> | null = null;
  let placed: Placed[] = [];
  let shown: ZoneView[] = [];

  const findShift = ({ anchorKey }: ZoneView): Vec3Mm => {
    const spot = anchorKey ? crew.find(anchorKey)?.spot : null;
    const at = snapshot?.actors.find(({ key }) => key === anchorKey)?.at;
    return spot && at ? [Math.round(spot.x * 1000 - at[0]), Math.round(spot.y * 1000 - at[1]), Math.round(spot.z * 1000 - at[2])] : HOME;
  };
  const place = () => {
    if (!snapshot) return;
    const next = snapshot.zones.map((zone) => ({ zone, shift: findShift(zone) }));
    const isSame = next.length === placed.length && next.every(({ zone, shift }, index) => zone === placed[index].zone && shift.every((value, axis) => value === placed[index].shift[axis]));
    if (!isSame) [placed, shown] = [next, next.map(moveZone)];
    effects.standZones(shown);
  };
  return {
    showWorld: (next) => { snapshot = next; place(); },
    update: () => { place(); return false; },
    dispose: () => effects.standZones([]),
  };
}

function moveZone({ zone, shift }: Placed): ZoneView {
  if (shift === HOME) return zone;
  const move = ([x, y, z]: Vec3Mm): Vec3Mm => [x + shift[0], y + shift[1], z + shift[2]];
  const { volume } = zone;
  return { ...zone, volume: { ...volume, origin: move(volume.origin), ...(volume.points ? { points: volume.points.map(move) } : {}) } };
}
