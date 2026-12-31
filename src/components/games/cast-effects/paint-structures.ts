import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { planStructure, type StructureBlock } from "@/rules/world3d/spells/structure-plans";
import { drawSolid, traceShadow, type SolidPose, type SolidStyle } from "./draw-solid";
import { drawGlow, findSprite, mixColors, mix, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, findAnchors, findBodyScale, type Anchor, type StepOf, type StepPainter } from "./painting";

type StructureStep = StepOf<"structure">;
interface Seat extends Spot { yaw: number; meters: number; tall: number }
type Mason = StructureBlock & { form?: SolidStyle["form"]; shade?: number };
interface Stone { block: StructureBlock; style: SolidStyle; seat: Spot; yaw: number }

const AIM_SCALE = 1.2;
const FALLS_MS = 850;
/// Одна брила рухається стільки часу зведення, решту чекає своєї черги.
const TRAVEL_SHARE = 0.42;

/// Споруда з тих самих брил, що й у 3D: кожна вилазить із землі з пилом, стоїть і розвалюється на каміння.
export const paintStructures: StepPainter<"structure"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const seat = findSeat(step, anchor, show), { palette } = show.presentation, stones = layStones(step, seat, palette, seed + anchor.index * 29), last = Math.max(...stones.map(({ block }) => block.delay), 0.01);
  return {
    layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const standing = stones.map((stone) => ({ ...stone, risen: findRisen(stone.block, last, step.opensMs, ms), broken: findBroken(stone.block, last, step.lasts, ms) })).filter(({ risen }) => risen > 0);
      const posed = standing.map((stone) => ({ ...stone, pose: poseStone(stone, stone.risen, stone.broken) }));
      ctx.save();
      ctx.globalAlpha *= 0.34 * smooth(step.lasts, step.lasts - FALLS_MS, ms);
      ctx.fillStyle = "#000000";
      ctx.beginPath();
      posed.forEach(({ style, pose }) => traceShadow(ctx, style, pose));
      ctx.fill();
      ctx.restore();
      posed.forEach((stone) => raiseDust(ctx, stone, palette, step, ms));
      posed.forEach(({ style, pose }) => drawSolid(ctx, style, pose, false));
      posed.forEach((stone, index) => index % 3 === 0 && blowDebris(ctx, stone));
    },
  };
});

/// Стіна закляття займає всю свою довжину на мапі; решта стає лицем до заклинача.
function findSeat({ meters, tall }: StructureStep, anchor: Anchor, { isWall, field, towards }: CastShow): Seat {
  if (isWall && field && anchor.key === AIM_KEY) return { x: field.origin.x + Math.cos(field.angle) * field.meters / 2, y: field.origin.y + Math.sin(field.angle) * field.meters / 2, yaw: -field.angle, meters: field.meters, tall: tall * AIM_SCALE };
  const scale = anchor.key === AIM_KEY ? AIM_SCALE : findBodyScale(anchor);
  return { x: anchor.x, y: anchor.y, yaw: Math.atan2(-Math.cos(towards), -Math.sin(towards)), meters: meters * scale, tall: tall * scale };
}

const STONE_TINT = "#93887a";
function layStones({ form, matter }: StructureStep, seat: Seat, palette: EffectPalette, seed: number): Stone[] {
  const random = createRandom(seed), [cos, sin] = [Math.cos(seat.yaw), Math.sin(seat.yaw)], isIce = matter === "ice";
  return planStones(form, isIce, seat, random).map((block) => {
    const [x, , z] = block.at, tone = random(), tint = isIce ? mixColors(palette.body, tone > 0.5 ? "#ffffff" : palette.edge, 0.22) : mixColors(mixColors(STONE_TINT, tone > 0.5 ? "#c9bda8" : "#5c5348", Math.abs(tone - 0.5) * 0.8), palette.body, 0.08);
    return { block, yaw: seat.yaw + block.yaw, seat: { x: seat.x + x * cos + z * sin, y: seat.y + z * cos - x * sin }, style: { form: block.form ?? "slab", matter: isIce ? "glass" as const : "stone" as const, tint: block.shade ? mixColors(tint, "#0a0810", block.shade) : tint, trim: palette.edge, core: palette.core } };
  }).sort(form === "wall" && !isIce || form === "tower" ? (left, right) => left.block.at[1] - right.block.at[1] || left.seat.y - right.seat.y : (left, right) => findDepth(left) - findDepth(right));
}

/// Стіну й вежу мапа мурує сама: згори окремі плити 3D читалися рядом надгробків, а башта — стосом подушок.
function planStones(form: StructureStep["form"], isIce: boolean, { meters, tall }: Seat, random: () => number): Mason[] {
  if (form === "wall" && !isIce) return layWall(meters, tall, random);
  if (form === "tower") return layTower(meters, tall * TOWER_RISES, random);
  return planStructure(form, meters, tall, random).flatMap((block) => splitCourses(block, random));
}

const WALL_COURSE = 0.62;
const WALL_BRICK = 1.15;
const WALL_DEEP = 0.62;
/// Сусідні камені заходять один на одного, тож між ними шов, а не щілина.
const JOINT = 1.03;

const layBlock = (block: Pick<StructureBlock, "at" | "size" | "delay" | "rise"> & Partial<Mason>): Mason => ({ yaw: 0, lean: 0, swing: 0, isBrick: false, form: "block", ...block });

/// Ряди вперевʼязку на всю довжину; крайні камені обрізані рівно за торцем.
function layWall(meters: number, tall: number, random: () => number): Mason[] {
  const courses = Math.max(2, Math.round(tall / WALL_COURSE)), high = tall / courses, count = Math.max(2, Math.round(meters / WALL_BRICK)), long = meters / count;
  return Array.from({ length: courses }, (_, course) => Array.from({ length: count + course % 2 }, (__, brick): Mason => {
    const from = Math.max(0, (brick - (course % 2) / 2) * long), to = Math.min(meters, from + (course % 2 && !brick ? long / 2 : long)), along = (from + to) / 2 - meters / 2;
    return layBlock({ at: [along, course * high, (random() - 0.5) * 0.05], size: [(to - from) * JOINT, high * (course === courses - 1 ? 0.86 + random() * 0.32 : JOINT), WALL_DEEP * (0.96 + random() * 0.08)], delay: (from / meters) * 0.8 + course * 0.03, rise: tall * 1.1 });
  })).flat();
}

const TOWER_RISES = 1.5;
const TOWER_COURSE = 0.55;
/// Низ ширший за верх: звужену вежу видно згори з усіх боків.
const TOWER_TAPER = [1.12, 0.74] as const;

function layTower(wide: number, tall: number, random: () => number): Mason[] {
  const courses = Math.max(4, Math.round(tall / TOWER_COURSE)), high = tall / courses, top = wide * TOWER_TAPER[1], rise = tall * 1.2;
  const shaft = Array.from({ length: courses }, (_, course) => {
    const across = mix(...TOWER_TAPER, course / (courses - 1)) * wide, cut = (course % 2 ? 0.36 : 0.62) * across;
    return [[-across / 2, cut], [cut - across / 2, across - cut]].map(([from, long]) => layBlock({ at: [from + long / 2, course * high, 0], size: [long * 1.01, high * JOINT, across * (0.98 + random() * 0.03)], delay: course * 0.05, rise }));
  }).flat();
  const crown = top * 1.3, tooth = crown * 0.24, seats = [-1, 0, 1].flatMap((side) => [-1, 0, 1].map((ahead) => [side, ahead] as const)).filter(([side, ahead]) => side || ahead);
  return [
    ...shaft, layBlock({ at: [0, tall, 0], size: [crown, high * 0.55, crown], delay: 0.45, rise }), layBlock({ at: [0, tall + high * 0.5, 0], size: [crown * 0.72, 0.06, crown * 0.72], delay: 0.46, rise, shade: 0.62 }),
    ...seats.map(([side, ahead], index) => layBlock({ at: [side * (crown - tooth) / 2, tall + high * 0.5 + 0.01, ahead * (crown - tooth) / 2], size: [tooth, high * (0.75 + random() * 0.12), tooth], delay: 0.55 + index * 0.04, rise })),
  ];
}

/// Далі від глядача — раніше; вища брила лягає на нижчу.
const findDepth = ({ block, seat }: Stone) => seat.y + (block.at[1] + block.size[1] / 2) * 0.6;

const COURSE = 0.5;
const BRICK = 0.8;
/// Кожен ряд заходить на нижній, щоб між ними не стирчали сходинки.
const TUCK = 0.4;
/// Мурована брила — це ряди каменів у перевʼязку: суцільний брус читався коробкою.
function splitCourses(block: StructureBlock, random: () => number): StructureBlock[] {
  if (!block.isBrick) return [block];
  const [wide, tall, deep] = block.size, courses = Math.max(2, Math.round(tall / COURSE)), high = tall / courses, count = Math.max(2, Math.round(wide / BRICK)), long = wide / count;
  return Array.from({ length: courses }, (_, course) => Array.from({ length: count }, (__, brick): StructureBlock => {
    const along = (brick - (count - 1) / 2) * long + (count > 1 ? (course % 2 ? 0.2 : -0.2) * long : 0), swell = 1 + (random() - 0.5) * 0.07;
    return { ...block, isBrick: false, at: [block.at[0] + Math.cos(block.yaw) * along, block.at[1] + (course - TUCK) * high, block.at[2] - Math.sin(block.yaw) * along], size: [long * (count > 1 ? 1.02 : swell), high * (1 + TUCK), deep * swell], delay: block.delay + course * 0.02 };
  })).flat();
}

const findRisen = ({ delay }: StructureBlock, last: number, opensMs: number, ms: number) => {
  const starts = delay / last * opensMs * (1 - TRAVEL_SHARE), share = Math.min(1, Math.max(0, (ms - starts) / (opensMs * TRAVEL_SHARE)));
  return 1 - (1 - share) ** 2.4;
};
/// Останнє зведене падає першим.
const findBroken = ({ delay }: StructureBlock, last: number, lasts: number, ms: number) => Math.min(1, Math.max(0, (ms - lasts + FALLS_MS - (1 - delay / last) * FALLS_MS * 0.25) / (FALLS_MS * 0.75)));

function poseStone({ block, seat, yaw }: Stone, risen: number, broken: number): SolidPose {
  const [, low, ] = block.at, away = block.swing * Math.sin(risen * Math.PI);
  return { x: seat.x + Math.sin(yaw) * away, y: seat.y + Math.cos(yaw) * away, height: low + block.size[1] / 2 - block.rise * (1 - risen), datum: 0, yaw, pitch: -block.lean, roll: 0, size: block.size, alpha: 1, broken, isBuried: !broken };
}

type Standing = Stone & { risen: number; broken: number };
const DUST = ["#3f352c", "#a5957f"];
const FROST = ["#7fa3b8", "#f2fbff"];

/// Поки брила лізе, земля довкола неї світиться з тріщин і курить пилом.
function raiseDust(ctx: CanvasRenderingContext2D, { block, seat, risen }: Standing, palette: EffectPalette, { glow, matter }: StructureStep, ms: number): void {
  if (risen >= 1 || block.at[1] > COURSE) return;
  const wide = Math.max(block.size[0], block.size[2]), stirred = Math.sin(risen * Math.PI);
  if (glow) drawGlow(ctx, seat, wide * 2, palette.body, glow * stirred * 0.6);
  for (const side of [-1, 1]) stampSprite(ctx, findSprite("smoke", block.delay * 40 + side + 1, matter === "ice" ? FROST : DUST), { x: seat.x + side * wide * 0.4 * (0.6 + risen), y: seat.y + block.size[2] * 0.4, size: wide * (0.8 + risen * 0.7), angle: side * ms / 2400 + block.delay * 20, alpha: stirred * 0.6 });
}

function blowDebris(ctx: CanvasRenderingContext2D, { block, seat, broken, style }: Standing): void {
  if (broken <= 0) return;
  const wide = Math.max(...block.size);
  stampSprite(ctx, findSprite("smoke", block.delay * 40, style.matter === "glass" ? FROST : DUST), { x: seat.x, y: seat.y - broken * 0.2, size: wide * (0.9 + broken * 1.1), angle: block.delay * 20 + broken, alpha: 0.55 * Math.sin(Math.min(1, broken * 1.15) * Math.PI) });
}
