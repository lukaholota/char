import { findBounds } from "./edit/node-box";
import type { WorldDocument } from "./nodes";

/// Висота камери над рельєфом. Усе в метрах; нахилу й повороту тут ніхто не чіпає.
export type HeightFinder = (x: number, z: number) => number | null;
export type Arm = { target: { x: number; y: number; z: number }; yaw: number; pitch: number; distance: number };
/// lift — на скільки підняти весь погляд, share — яку частку обраної відстані лишити, pitch — найменший нахил, з якого видно дно погреба.
export type ClearView = { lift: number; share: number; pitch: number };
type Area = { minX: number; minZ: number; maxX: number; maxZ: number };

export const OPEN_VIEW: ClearView = { lift: 0, share: 1, pitch: 0 };
/// Крутіше за це погляд уже прямовисний.
const STEEPEST_LOOK = 1.4;
const PITCH_STEP = 0.07;
const PITCH_SPARE = 0.05;
/// Край погреба прямовисний: рідший крок його переступив би.
const PIT_STEP = 0.15;
const RINGS = [1 / 2, 1];
const SPOKES = 8;
/// Погляд на лікоть вище за землю, тож середня висота може лежати нижче за неї не більше ніж на це.
const SUNK = 0.7;
const ARM_STEP = 0.4;
const MOST_ARM_STEPS = 60;
/// Земля, що між двома вимірами росте крутіше, — урвище: воно могло початися одразу за попереднім.
const EDGE_SLOPE = 2;
/// Просвіт між променем погляду й землею.
const RAY_SPARE = 0.15;
/// Біля самої цілі промінь і так лягає на землю: там пагорбок нічого не закриває.
const FREE_SHARE = 0.25;
/// На стільки герой може бути нижче середини кадру й лишатися в ньому.
const HERO_SAG = 0.28;
const NEAREST = 3.2;
/// Полога «ковдра» над рельєфом: камера починає підійматися до того, як під нею виросте скеля.
const COVER_SLOPE = 0.6;
const MOST_COVER_SIDE = 256;
/// Звідси видно навіть те, що стоїть під стрімкою кручею.
const HIGH_LOOK = 1.15;
const EIGHTH = Math.PI / 4;
/// Спершу той бік, з якого вже дивляться.
const SIDES = [0, 1, -1, 2, -2, 3, -3, 4];

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/// Чим далі камера, тим більший клаптик землі тримає її висоту.
export const findSmoothRadius = (distance: number) => clamp(2 + distance * 0.25, 3, 14);

/// Горбки, менші за це, погляду не гойдають.
export const findDeadZone = (distance: number) => clamp(distance * 0.02, 0.15, 0.8);

/// Найбільша швидкість, з якою висота погляду йде за землею, м/с.
export const findRiseSpeed = (distance: number) => Math.max(4, distance * 0.4);

export function findSmoothHeight(findHeight: HeightFinder, x: number, z: number, radius: number): number | null {
  const here = findHeight(x, z);
  if (here === null) return null;
  let [sum, count] = [here, 1];
  RINGS.forEach((ring, index) => {
    for (let spoke = 0; spoke < SPOKES; spoke += 1) {
      const turn = ((spoke + index / RINGS.length) / SPOKES) * Math.PI * 2;
      const height = findHeight(x + Math.cos(turn) * ring * radius, z + Math.sin(turn) * ring * radius);
      if (height === null) continue;
      sum += height;
      count += 1;
    }
  });
  return Math.max(sum / count, here - SUNK);
}

/// Погляд, з якого земля не затуляє ціль: спершу обраний, далі крутіший, далі з інших боків. near — розмір самої цілі.
export function findSeeingArm(findHeight: HeightFinder, arm: Arm, near: number): Arm {
  const views = SIDES.flatMap((side) => [arm.pitch, Math.max(arm.pitch, HIGH_LOOK)].map((pitch) => ({ ...arm, pitch, yaw: arm.yaw + side * EIGHTH })));
  return views.find((view) => isArmOpen(findHeight, view, near)) ?? { ...arm, pitch: STEEPEST_LOOK };
}

function isArmOpen(findHeight: HeightFinder, { target, yaw, pitch, distance }: Arm, near: number): boolean {
  const [flat, slope] = [Math.cos(pitch) * distance, Math.tan(pitch)];
  for (let gone = near; gone <= flat; gone += ARM_STEP) {
    const height = findHeight(target.x + Math.sin(yaw) * gone, target.z + Math.cos(yaw) * gone);
    if (height !== null && height + RAY_SPARE > target.y + gone * slope) return false;
  }
  return true;
}

/// Кого гравець веде очима, того видно завжди: камера піднімається, а де цього замало — підходить ближче. Над відкритою землею вона лише піднімається.
export function findClearView(findHeight: HeightFinder, arm: Arm, kneesY: number | null): ClearView {
  const { target, yaw, pitch, distance } = arm;
  const [flat, slope] = [Math.cos(pitch) * distance, Math.tan(pitch)];
  const steps = Math.min(MOST_ARM_STEPS, Math.ceil(flat / ARM_STEP));
  const steepest = Math.tan(Math.min(pitch + HERO_SAG, 1.5));
  const stride = flat / steps;
  let [lift, needed, before] = [0, slope, Infinity];
  for (let step = 1; step <= steps; step += 1) {
    const gone = stride * step;
    const height = findHeight(target.x + Math.sin(yaw) * gone, target.z + Math.cos(yaw) * gone);
    if (height === null) continue;
    if (kneesY === null) {
      lift = Math.max(lift, (height + RAY_SPARE - target.y - gone * slope) * Math.min(1, gone / (flat * FREE_SHARE)));
      continue;
    }
    const isEdge = height - before > stride * EDGE_SLOPE;
    before = height;
    const rise = (height + RAY_SPARE - kneesY) / (isEdge ? gone - stride : gone);
    if (rise > steepest) return comeCloser(arm, kneesY, needed, gone - stride);
    needed = Math.max(needed, rise);
  }
  return { ...OPEN_VIEW, lift: kneesY === null ? lift : liftTo(arm, kneesY, needed, flat) };
}

/// Камера, якій лишилося менше за найближчу відстань, стояла б у скелі: такий герой під урвищем закритий, і кадр лишається здалеку.
function comeCloser(arm: Arm, kneesY: number, needed: number, flat: number): ClearView {
  const distance = flat / Math.cos(arm.pitch);
  if (distance < Math.min(NEAREST, arm.distance)) return OPEN_VIEW;
  return { ...OPEN_VIEW, lift: liftTo(arm, kneesY, needed, flat), share: distance / arm.distance };
}

/// За прямовисний край погреба збоку не зазирнути: лише тут камера дивиться крутіше, ніж обрав гравець.
export function findPitView(findHeight: HeightFinder, arm: Arm, kneesY: number): ClearView {
  let pitch = arm.pitch;
  while (pitch < STEEPEST_LOOK && !isArmClear(findHeight, { ...arm, pitch: pitch - PITCH_SPARE }, kneesY)) pitch += PITCH_STEP;
  return { ...OPEN_VIEW, pitch: pitch === arm.pitch ? 0 : Math.min(pitch, STEEPEST_LOOK) };
}

function isArmClear(findHeight: HeightFinder, { target, yaw, pitch, distance }: Arm, kneesY: number): boolean {
  const flat = Math.cos(pitch) * distance;
  const slope = (target.y + Math.sin(pitch) * distance - kneesY) / flat;
  for (let gone = PIT_STEP; gone < flat; gone += PIT_STEP) {
    const height = findHeight(target.x + Math.sin(yaw) * gone, target.z + Math.cos(yaw) * gone);
    if (height !== null && height + RAY_SPARE > kneesY + slope * gone) return false;
  }
  return true;
}

const liftTo = ({ target, pitch }: Arm, kneesY: number, needed: number, flat: number) => Math.max(0, kneesY + needed * flat - target.y - Math.tan(pitch) * flat);

/// Найнижче, де може стояти камера: над кожною точкою землі, з положистими схилами довкола круч. Рахується раз на рельєф.
export function buildGroundCover({ minX, minZ, maxX, maxZ }: Area, cell: number, findHeight: HeightFinder): (x: number, z: number) => number {
  const step = Math.max(cell, (maxX - minX) / MOST_COVER_SIDE, (maxZ - minZ) / MOST_COVER_SIDE);
  const [columns, rows] = [Math.ceil((maxX - minX) / step) + 1, Math.ceil((maxZ - minZ) / step) + 1];
  const tops = Float32Array.from({ length: columns * rows }, (_, index) => findHeight(Math.min(maxX, minX + (index % columns) * step), Math.min(maxZ, minZ + Math.floor(index / columns) * step)) ?? -Infinity);
  const [near, far] = [COVER_SLOPE * step, COVER_SLOPE * step * Math.SQRT2];
  const spread = (from: number, to: number, way: 1 | -1) => {
    for (let index = from; index !== to; index += way) {
      const column = index % columns;
      const [isFirst, isLast] = way === 1 ? [column === 0, column === columns - 1] : [column === columns - 1, column === 0];
      const back = index - way * columns;
      const hasBack = back >= 0 && back < tops.length;
      tops[index] = Math.max(tops[index], isFirst ? -Infinity : tops[index - way] - near, hasBack ? tops[back] - near : -Infinity,
        hasBack && !isFirst ? tops[back - way] - far : -Infinity, hasBack && !isLast ? tops[back + way] - far : -Infinity);
    }
  };
  spread(0, tops.length, 1);
  spread(tops.length - 1, -1, -1);
  return (x, z) => {
    const [u, v] = [clamp((x - minX) / step, 0, columns - 1), clamp((z - minZ) / step, 0, rows - 1)];
    const [column, row] = [Math.min(columns - 2, Math.floor(u)), Math.min(rows - 2, Math.floor(v))];
    const [across, along] = [u - column, v - row];
    const read = (right: number, down: number) => tops[(row + down) * columns + column + right];
    return (read(0, 0) * (1 - across) + read(1, 0) * across) * (1 - along) + (read(0, 1) * (1 - across) + read(1, 1) * across) * along;
  };
}

/// Опори, ближчі за це, — той самий поверх.
export const LEVEL_GAP_MM = 1200;
/// 10 футів: на стільки камера піднімається, коли вище опори нема.
const RISE_STEP_MM = 3048;

/// Куди веде «вище» чи «нижче»: на наступну опору, а в повітрі — на крок. undefined — далі нікуди.
export function findNextLevel(heights: readonly number[], current: number, direction: 1 | -1, ceiling: number): number | undefined {
  const next = heights.filter((height) => (height - current) * direction > LEVEL_GAP_MM).sort((left, right) => (left - right) * direction)[0];
  if (direction > 0) return next ?? (current < ceiling ? Math.min(ceiling, current + RISE_STEP_MM) : undefined);
  if (heights.some((height) => Math.abs(height - current) < LEVEL_GAP_MM)) return next;
  const below = heights.filter((height) => height < current);
  return below.length ? Math.max(current - RISE_STEP_MM, ...below) : undefined;
}

/// Стільки погляд ходить від центру мапи навіть у порожньому світі, м.
export const PAN_LIMIT = 90;
const PAN_LEAST = 30;
/// Ліс на обрії, за 22 м від краю землі, — пласкі картки: погляд до них не долітає.
const PAN_SPARE = 12;

/// Погляд дістає всюди, де щось стоїть чи лежить мапа, і трохи далі, м; у порожньому світі — PAN_LIMIT.
export function findPanReach({ settings: { underlay }, nodes }: WorldDocument): number {
  const bounds = findBounds(nodes);
  const built = bounds ? [bounds.min[0], bounds.max[0], bounds.min[2], bounds.max[2]] : [];
  const mapped = underlay?.center.flatMap((middle, axis) => [middle - underlay.size[axis] / 2, middle + underlay.size[axis] / 2]) ?? [];
  const sides = [...built, ...mapped];
  return sides.length ? Math.max(PAN_LEAST, ...sides.map((side) => Math.abs(side) / 1000 + PAN_SPARE)) : PAN_LIMIT;
}
