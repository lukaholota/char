import { findActorBody, findEyePoint } from "../actor-body";
import { isBodyInView } from "../sight/low-things";
import { BLOCKS_EFFECT, BLOCKS_PAST_MERLONS, BLOCKS_SIGHT } from "../solids";
import type { WorldSpace } from "../space";
import { findFlatDistanceMm, toFeet, toMm, type Vec3Mm } from "../units";

export type AimSide = { at: Vec3Mm; size: string; isProne?: boolean };
export type Cover = "none" | "half" | "threeQuarters" | "total";
export type AimLine = { gapMm: number; riseMm: number; cover: Cover; isSeen: boolean; isBehindMerlon: boolean; isBehindGlass: boolean };

/// Скільки клітинок по 5 футів займає істота в ширину й висоту.
const SPACE_CELLS: Record<string, number> = { LARGE: 2, HUGE: 3, GARGANTUAN: 4 };
const CELL_FEET = 5;
const COLUMN_SHARES = [-0.8, 0, 0.8];
/// Середній ряд — рівно половина зросту: стіна, що сягає її, вже дає половинне укриття.
const HEIGHT_SHARES = [0.08, 0.3, 0.5, 0.74, 0.94];

const countCells = (size: string) => SPACE_CELLS[size.toUpperCase()] ?? 1;

/// Від краю місця одного до краю місця другого, як рахують клітинки: сусіди стоять за 5 футів, хоч які вони завбільшки.
export function findGapMm(from: AimSide, to: AimSide): number {
  const spareCells = (countCells(from.size) + countCells(to.size) - 2) / 2;
  const flat = Math.max(0, findFlatDistanceMm(from.at, to.at) - toMm(spareCells * CELL_FEET));
  const lower = from.at[1] <= to.at[1] ? from : to;
  const rise = Math.max(0, Math.abs(to.at[1] - from.at[1]) - toMm((countCells(lower.size) - 1) * CELL_FEET));
  return Math.hypot(flat, rise);
}

/// Той самий крок у 5 футів, який бачить гравець: «5 фт» на картці завжди означає «дістану».
export const isWithinFeet = (gapMm: number, feet: number) => Math.round(toFeet(gapMm) / CELL_FEET) * CELL_FEET <= feet;

export function findAimLine(space: Pick<WorldSpace, "isRayClear" | "findThingRise">, from: AimSide, to: AimSide, others: readonly AimSide[]): AimLine {
  const viewer = { at: from.at, body: findActorBody(from.size), isProne: from.isProne };
  const eye = findEyePoint(viewer.at, viewer.body);
  const target = { at: to.at, body: findActorBody(to.size) };
  const cover = findCover(space, eye, to, others);
  const isClearOf = (blocks: number) => cover === "total" && listTargetPoints(eye, to).some((point) => space.isRayClear(eye, point, blocks));
  return { gapMm: findGapMm(from, to), riseMm: to.at[1] - from.at[1], cover, isSeen: isBodyInView(space, viewer, target), isBehindMerlon: isClearOf(BLOCKS_PAST_MERLONS), isBehindGlass: isClearOf(BLOCKS_SIGHT) };
}

function findCover(space: Pick<WorldSpace, "isRayClear">, eye: Vec3Mm, to: AimSide, others: readonly AimSide[]): Cover {
  const points = listTargetPoints(eye, to);
  const hiddenShare = points.filter((point) => !space.isRayClear(eye, point, BLOCKS_EFFECT)).length / points.length;
  if (hiddenShare === 1) return "total";
  if (hiddenShare >= 0.75) return "threeQuarters";
  return hiddenShare >= 0.5 || others.some((other) => isBodyBetween(eye, points[Math.floor(points.length / 2)], other)) ? "half" : "none";
}

function listTargetPoints(eye: Vec3Mm, { at, size }: AimSide): Vec3Mm[] {
  const { radius, height } = findActorBody(size);
  const [dx, dz] = [at[0] - eye[0], at[2] - eye[2]];
  const flat = Math.hypot(dx, dz) || 1;
  const [sideX, sideZ] = [(-dz / flat) * radius, (dx / flat) * radius];
  return HEIGHT_SHARES.flatMap((rise) => COLUMN_SHARES.map((side): Vec3Mm => [at[0] + sideX * side, at[1] + height * rise, at[2] + sideZ * side]));
}

/// Чуже тіло на прямій до грудей цілі дає половинне укриття в обох редакціях.
function isBodyBetween(eye: Vec3Mm, chest: Vec3Mm, { at, size }: AimSide): boolean {
  const { radius, height } = findActorBody(size);
  const [dx, dz] = [chest[0] - eye[0], chest[2] - eye[2]];
  const length = dx * dx + dz * dz;
  if (length === 0) return false;
  const share = ((at[0] - eye[0]) * dx + (at[2] - eye[2]) * dz) / length;
  if (share <= 0 || share >= 1) return false;
  const y = eye[1] + (chest[1] - eye[1]) * share;
  return Math.hypot(eye[0] + dx * share - at[0], eye[2] + dz * share - at[2]) < radius && y > at[1] && y < at[1] + height;
}
