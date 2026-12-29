import { WORLD_LIMITS, type OpeningKind, type RectHole, type SlabNode, type WallNode, type WallOpening } from "../nodes";
import { isOpeningInside } from "../parse";
import { rotateFlat, type Vec3Mm } from "../units";
import type { MakeId } from "./document";
import { listBoxCorners, type NodeBox } from "./node-box";

export const OPENING_PRESETS = {
  door: { name: "Двері", kind: "door", width: 1200, height: 2200, sill: 0 },
  gate: { name: "Ворота", kind: "door", width: 2600, height: 2900, sill: 0 },
  window: { name: "Вікно", kind: "window", width: 1000, height: 1200, sill: 950 },
  slit: { name: "Бійниця", kind: "arch", width: 350, height: 1200, sill: 1200 },
  arch: { name: "Арка", kind: "arch", width: 1600, height: 2500, sill: 0 },
} as const satisfies Record<string, { name: string; kind: OpeningKind; width: number; height: number; sill: number }>;
export type OpeningPreset = keyof typeof OPENING_PRESETS;
/// Крізь двері, ворота й арку ходять; крізь вікно й бійницю — лише дивляться.
export const isDoorPreset = (preset: OpeningPreset) => OPENING_PRESETS[preset].sill === 0;

const EDGE_MM = 150;
const LEAST_MM = 100;
const DOORSTEP_MM = 500;

/// Крізь високий отвір без скла, як-от бійницю, дивляться й стріляють, але не ходять.
export const isDoorway = ({ kind, sill }: WallOpening) => kind !== "window" && sill <= DOORSTEP_MM;

/// Місце точки вздовж стіни, від її середини.
export const findWallPlace = (wall: WallNode, point: Vec3Mm) => Math.round(rotateFlat(point[0] - wall.at[0], point[2] - wall.at[2], -wall.yaw).x);

/// Втискає отвір у стіну й відсуває від сусідів. null — вільного місця немає.
export function fitOpening(wall: Pick<WallNode, "size" | "openings">, opening: WallOpening): WallOpening | null {
  const [length, height] = wall.size;
  const sill = Math.round(Math.max(0, Math.min(opening.sill, height - LEAST_MM)));
  const fitted = { ...opening, sill, height: Math.round(Math.max(LEAST_MM, Math.min(opening.height, height - sill))), width: Math.round(Math.max(LEAST_MM, opening.width)) };
  const places = listGaps(wall, opening.id)
    .filter(([from, to]) => to - from >= Math.min(fitted.width, length - EDGE_MM * 2))
    .map(([from, to]) => {
      const width = Math.min(fitted.width, to - from);
      return { width, at: Math.max(from + width / 2, Math.min(to - width / 2, opening.at)) };
    })
    .filter(({ width }) => width >= LEAST_MM)
    .sort((a, b) => Math.abs(a.at - opening.at) - Math.abs(b.at - opening.at));
  return places[0] ? { ...fitted, width: Math.floor(places[0].width), at: Math.round(places[0].at) } : null;
}

function listGaps(wall: Pick<WallNode, "size" | "openings">, exceptId: string): [number, number][] {
  const half = wall.size[0] / 2;
  const others = wall.openings.filter(({ id }) => id !== exceptId).sort((a, b) => a.at - b.at);
  const gaps: [number, number][] = [];
  let from = -half + EDGE_MM;
  for (const other of others) {
    gaps.push([from, other.at - other.width / 2 - EDGE_MM]);
    from = other.at + other.width / 2 + EDGE_MM;
  }
  return [...gaps, [from, half - EDGE_MM]];
}

export function addOpening(wall: WallNode, preset: OpeningPreset, at: number, makeId: MakeId): { wall: WallNode; openingId: string } | null {
  if (wall.openings.length >= WORLD_LIMITS.openings || wall.top === "rail") return null;
  const { kind, width, height, sill } = OPENING_PRESETS[preset];
  const opening = fitOpening(wall, { id: makeId("opening"), kind, at, width, height, sill });
  return opening && { wall: { ...wall, openings: [...wall.openings, opening] }, openingId: opening.id };
}

export function changeOpening(wall: WallNode, openingId: string, patch: Partial<WallOpening>): WallNode | null {
  const current = wall.openings.find(({ id }) => id === openingId);
  const fitted = current && fitOpening(wall, cleanFlags({ ...current, ...patch }));
  return fitted ? { ...wall, openings: wall.openings.map((opening) => (opening.id === openingId ? fitted : opening)) } : null;
}

/// Після зміни стіни отвір, що стирчить, зсувається й меншає. Кому місця немає, той лишається — і крок відхиляють із поясненням.
export const refitOpenings = (wall: WallNode): WallNode =>
  wall.openings.reduce((known, opening) => (isOpeningInside(known.size, opening) ? known : changeOpening(known, opening.id, {}) ?? known), wall);

/// Замкнене не буває відчиненим, вікно чи арка — потаємними дверима, штора висить лише на вікні, а петлі й стулки мають лише двері.
function cleanFlags({ isOpen, isBarred, isSecret, hasCurtain, isCurtained, hinge, swing, leaves, ...opening }: WallOpening): WallOpening {
  const isDoor = opening.kind === "door";
  return {
    ...opening, ...(isOpen && !isBarred && opening.kind !== "arch" && { isOpen }), ...(isBarred && opening.kind !== "arch" && { isBarred }), ...(isSecret && isDoor && { isSecret }),
    ...(isDoor && { ...(hinge && leaves !== 2 && { hinge }), ...(swing && { swing }), ...(leaves && { leaves }) }),
    ...(hasCurtain && opening.kind === "window" && { hasCurtain, ...(isCurtained && { isCurtained }) }),
  };
}

export const removeOpening = (wall: WallNode, openingId: string): WallNode => ({ ...wall, openings: wall.openings.filter(({ id }) => id !== openingId) });

const LEAST_HOLE_MM = 20;
/// Проріз під будь-яким кутом стає прямокутником у осях перекриття.
export function findSlabHole(slab: SlabNode, box: NodeBox): RectHole | null {
  const corners = listBoxCorners(box).map(([x, , z]) => rotateFlat(x - slab.at[0], z - slab.at[2], -slab.yaw));
  const cut = (values: number[], half: number) => [Math.max(-half, Math.min(...values)), Math.min(half, Math.max(...values))];
  const [left, right] = cut(corners.map(({ x }) => x), slab.size[0] / 2);
  const [back, front] = cut(corners.map(({ z }) => z), slab.size[2] / 2);
  if (right - left < LEAST_HOLE_MM || front - back < LEAST_HOLE_MM) return null;
  return { x: Math.round((left + right) / 2), z: Math.round((back + front) / 2), w: Math.round(right - left), d: Math.round(front - back) };
}

export function cutSlab(slab: SlabNode, box: NodeBox): SlabNode | null {
  const hole = findSlabHole(slab, box);
  if (!hole || slab.holes.length >= WORLD_LIMITS.holes) return null;
  return { ...slab, holes: [...slab.holes, hole] };
}
