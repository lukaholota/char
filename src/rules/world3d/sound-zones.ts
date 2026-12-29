import type { WorldNode, ZoneNode, ZoneSound } from "./nodes";
import { placeLocal, rotateFlat, type Vec3Mm } from "./units";

export const MOST_SOUND_ZONES = 4;
export const EAR_MM = 1500;
/// Звук чути трохи з глибини зони, інакше біля самої межі він стрибав би між вухами.
const DEPTH_MM = 1000;

/// share — 0 на межі чутності, 1 посеред зони. at — звідки чути; null, коли слухач усередині й звук довкола.
export type HeardZone = { zone: ZoneNode & { sound: ZoneSound }; share: number; at: Vec3Mm | null };

type Heard = HeardZone & { depth: number };

/// Найближчі до слухача зони, які чутно; feet — точка на підлозі, на якій він стоїть.
export function findHeardZones(nodes: readonly WorldNode[], feet: Vec3Mm): HeardZone[] {
  return nodes
    .filter(hasSound)
    .map((zone) => hearZone(zone, feet))
    .filter(({ share }) => share > 0)
    .sort((one, other) => other.depth - one.depth || (one.zone.id < other.zone.id ? -1 : 1))
    .slice(0, MOST_SOUND_ZONES)
    .map(({ zone, share, at }) => ({ zone, share, at }));
}

export const hasEcho = (nodes: readonly WorldNode[], feet: Vec3Mm) => nodes.some((node) => node.kind === "zone" && node.use === "echo" && findDepth(node, feet).depth >= 0);

const hasSound = (node: WorldNode): node is HeardZone["zone"] => node.kind === "zone" && node.use === "sound" && node.sound !== undefined && node.sound.volume > 0;

function hearZone(zone: HeardZone["zone"], feet: Vec3Mm): Heard {
  const { depth, local } = findDepth(zone, feet);
  const middle = Math.min(zone.size[0], zone.size[2]) / 2;
  const { reachMm } = zone.sound;
  return { zone, depth, share: smooth((depth + reachMm) / (middle + reachMm)), at: depth >= 0 ? null : findSource(zone, local) };
}

/// Скільки до найближчої бічної межі: додатне всередині, відʼємне зовні. Угору міряємо від ступнів до вуха, тож низька зона теж чує того, хто в ній стоїть.
function findDepth({ at, yaw, size }: ZoneNode, feet: Vec3Mm): { depth: number; local: Vec3Mm } {
  const { x, z } = rotateFlat(feet[0] - at[0], feet[2] - at[2], -yaw);
  const y = feet[1] - at[1];
  const [sideX, sideZ] = [size[0] / 2 - Math.abs(x), size[2] / 2 - Math.abs(z)];
  const above = Math.max(0, y - size[1], -EAR_MM - y);
  const local: Vec3Mm = [x, y + EAR_MM, z];
  return { local, depth: sideX >= 0 && sideZ >= 0 && above === 0 ? Math.min(sideX, sideZ) : -Math.hypot(Math.max(0, -sideX), Math.max(0, -sideZ), above) };
}

function findSource({ at, yaw, size }: ZoneNode, [x, y, z]: Vec3Mm): Vec3Mm {
  const hold = (value: number, half: number) => Math.min(Math.max(value, -half), half);
  const [halfX, halfZ] = [size[0], size[2]].map((side) => side / 2 - Math.min(DEPTH_MM, side / 2));
  return placeLocal(at, yaw, [hold(x, halfX), Math.min(Math.max(y, 0), size[1]), hold(z, halfZ)]);
}

function smooth(value: number): number {
  const share = Math.min(Math.max(value, 0), 1);
  return share * share * (3 - 2 * share);
}
