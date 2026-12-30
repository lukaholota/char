import { isLightOn, type WorldDocument, type WorldRuntime, type WorldSettings } from "../nodes";
import { listLightSources } from "../pool-glows";
import { BLOCKS_SIGHT } from "../solids";
import type { WorldSpace } from "../space";
import { findDistanceMm, toRadians, type Vec3Mm } from "../units";

export type Lighting = "bright" | "dim" | "dark";
export type WorldLamp = { at: Vec3Mm; brightMm: number; dimMm: number };
export type PointLight = { sky: Lighting; lamp: Lighting };
type Rays = Pick<WorldSpace, "isRayClear" | "findRayHit">;

const HOLDER_REACH_MM = 900;
const SKY_FAR_MM = 40_000;
/// Небо, видне лише через вікно, двері чи проріз, світить на щабель слабше.
const SIDE_WAYS: Vec3Mm[] = [20, 45].flatMap((pitch) => [0, 45, 90, 135, 180, 225, 270, 315].map((yaw): Vec3Mm => [Math.sin(toRadians(yaw)) * Math.cos(toRadians(pitch)) * SKY_FAR_MM, Math.sin(toRadians(pitch)) * SKY_FAR_MM, Math.cos(toRadians(yaw)) * Math.cos(toRadians(pitch)) * SKY_FAR_MM]));
const WEAKER: Record<Lighting, Lighting> = { bright: "dim", dim: "dark", dark: "dark" };

/// Ті самі години, за якими малюється небо: повний день, сутінки обабіч і ніч.
export function findSkyLighting({ hour, isUnderground }: Pick<WorldSettings, "hour" | "isUnderground">): Lighting {
  if (isUnderground) return "dark";
  const share = (hour - 6) / 13.2;
  if (share >= 0.04 && share <= 0.96) return "bright";
  return share >= -0.03 && share <= 1.03 ? "dim" : "dark";
}

export const listShiningLamps = ({ nodes }: Pick<WorldDocument, "nodes">, runtime: WorldRuntime): WorldLamp[] =>
  listLightSources(nodes).filter((node) => isLightOn(node, runtime)).map(({ at, reach }) => ({ at, brightMm: reach / 2, dimMm: reach }));

export function buildLightReader(space: Rays, skyLighting: Lighting, lamps: readonly WorldLamp[], isThing: (nodeId: string) => boolean): (point: Vec3Mm) => PointLight {
  const placed = lamps.map((lamp) => ({ ...lamp, holder: findHolder(space, lamp.at, isThing) }));
  return (point) => ({ sky: findSkyAt(space, skyLighting, point), lamp: findLampAt(space, placed, point) });
}

function findSkyAt(space: Rays, lighting: Lighting, [x, y, z]: Vec3Mm): Lighting {
  if (lighting === "dark" || space.isRayClear([x, y, z], [x, y + SKY_FAR_MM, z], BLOCKS_SIGHT)) return lighting;
  const weaker = WEAKER[lighting];
  return weaker !== "dark" && SIDE_WAYS.some(([dx, dy, dz]) => space.isRayClear([x, y, z], [x + dx, y + dy, z + dz], BLOCKS_SIGHT)) ? weaker : "dark";
}

function findLampAt(space: Rays, lamps: readonly (WorldLamp & { holder: string | null })[], point: Vec3Mm): Lighting {
  let found: Lighting = "dark";
  for (const lamp of lamps) {
    const distance = findDistanceMm(lamp.at, point);
    if (distance > lamp.dimMm || (found === "dim" && distance > lamp.brightMm) || !isLampClear(space, lamp, point)) continue;
    if (distance <= lamp.brightMm) return "bright";
    found = "dim";
  }
  return found;
}

const isLampClear = (space: Rays, { at, holder }: { at: Vec3Mm; holder: string | null }, point: Vec3Mm) =>
  holder === null ? space.isRayClear(at, point, BLOCKS_SIGHT) : space.findRayHit(at, point, (id) => (id === holder ? -Infinity : Infinity), BLOCKS_SIGHT) === null;

/// Вогонь у вогнищі чи свічка на столі стоїть на речі, що її тримає: вона власного світла не затуляє.
function findHolder(space: Rays, [x, y, z]: Vec3Mm, isThing: (nodeId: string) => boolean): string | null {
  const below = space.findRayHit([x, y, z], [x, y - HOLDER_REACH_MM, z], undefined, BLOCKS_SIGHT)?.supportId;
  return below && isThing(below) ? below : null;
}
