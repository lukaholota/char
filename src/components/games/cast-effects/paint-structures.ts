import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { planStructure, type StructureBlock } from "@/rules/world3d/spells/structure-plans";
import { drawSolid, LIFT, traceShadow, type SolidPose, type SolidStyle } from "./draw-solid";
import { drawGlow, findSprite, mixColors, mix, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, findAnchors, findBodyScale, type Anchor, type StepOf, type StepPainter } from "./painting";

type StructureStep = StepOf<"structure">;
type Matter = StructureStep["matter"];
interface Seat extends Spot { yaw: number; meters: number; tall: number }
type Mason = StructureBlock & { form?: SolidStyle["form"]; shade?: number; isFloor?: boolean };
/// toss — куди камінь відкотиться, коли споруда впаде.
interface Stone { block: Mason; style: SolidStyle; seat: Spot; yaw: number; toss: Spot; tumble: number; isHeavy: boolean; clarity: number }

const AIM_SCALE = 1.2;
const FALLS_MS = 850;
/// Одна брила рухається стільки часу зведення, решту чекає своєї черги.
const TRAVEL_SHARE = 0.42;

/// Споруда з тих самих брил, що й у 3D: кожна вилазить із землі з пилом, стоїть і розвалюється на каміння.
export const paintStructures: StepPainter<"structure"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const seat = findSeat(step, anchor, show), { palette } = show.presentation, stones = layStones(step, seat, palette, seed + anchor.index * 29), last = Math.max(...stones.map(({ block }) => block.delay), 0.01);
  const raise = (ctx: CanvasRenderingContext2D, ms: number) => {
    const standing = stones.map((stone) => ({ ...stone, risen: findRisen(stone.block, last, step.opensMs, ms), broken: findBroken(stone.block, last, step.lasts, ms) })).filter(({ risen }) => risen > 0);
    const posed = standing.map((stone) => ({ ...stone, pose: poseStone(stone, stone.risen, stone.broken) }));
    const floor = posed.filter(({ block }) => block.isFloor), built = posed.filter(({ block }) => !block.isFloor);
    floor.forEach(({ style, pose }) => drawSolid(ctx, style, pose, false));
    ctx.save();
    ctx.globalAlpha *= 0.34 * smooth(step.lasts, step.lasts - FALLS_MS, ms);
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    built.forEach(({ style, pose }) => traceShadow(ctx, style, pose));
    ctx.fill();
    ctx.restore();
    built.forEach((stone) => raiseDust(ctx, stone, palette, step, ms));
    const fallsBehind = ({ broken, toss }: Standing) => broken > 0 && toss.y < 0;
    [...built.filter(fallsBehind), ...built.filter((stone) => !fallsBehind(stone))].forEach(({ style, pose }) => drawSolid(ctx, style, pose, false));
    built.filter(({ block }) => block.finish === "lit").forEach(({ pose, block, broken }) => drawGlow(ctx, { x: pose.x, y: pose.y - pose.height * LIFT }, block.size[0] * 3.4, palette.core, 0.7 * (1 - broken)));
    built.forEach((stone, index) => index % 2 === 0 && blowDebris(ctx, stone));
  };
  const isStill = (ms: number) => ms > step.opensMs && ms < step.lasts - FALLS_MS;
  return { layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts, paint: stones.length > MANY_STONES ? holdFrames(raise, isStill) : raise };
});

const MANY_STONES = 60;
const REPAINT_MS = 66;

/// Сотні брил щокадру коштують десятки мілісекунд: рухому споруду перемальовуємо 15 разів на секунду, а зведену — один раз.
function holdFrames(paint: (ctx: CanvasRenderingContext2D, ms: number) => void, isStill: (ms: number) => boolean) {
  const held = document.createElement("canvas"), own = held.getContext("2d");
  let drawn = "";
  return (ctx: CanvasRenderingContext2D, ms: number): void => {
    const { width, height } = ctx.canvas ?? {};
    if (!own || !width) return paint(ctx, ms);
    const { a, b, c, d, e, f } = ctx.getTransform(), wanted = [isStill(ms) ? "still" : Math.floor(ms / REPAINT_MS), a, b, c, d, e, f, width, height].join();
    if (wanted !== drawn) {
      held.width = width;
      held.height = height;
      own.setTransform(a, b, c, d, e, f);
      paint(own, ms);
      drawn = wanted;
    }
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(held, 0, 0);
    ctx.restore();
  };
}

/// Стіна закляття займає всю свою довжину на мапі; решта стає лицем до заклинача.
function findSeat({ meters, tall }: StructureStep, anchor: Anchor, { isWall, field, towards }: CastShow): Seat {
  if (isWall && field && anchor.key === AIM_KEY) return { x: field.origin.x + Math.cos(field.angle) * field.meters / 2, y: field.origin.y + Math.sin(field.angle) * field.meters / 2, yaw: -field.angle, meters: field.meters, tall: tall * AIM_SCALE };
  const scale = anchor.key === AIM_KEY ? AIM_SCALE : findBodyScale(anchor);
  return { x: anchor.x, y: anchor.y, yaw: Math.atan2(-Math.cos(towards), -Math.sin(towards)), meters: meters * scale, tall: tall * scale };
}

const TINTS: Record<Matter, (palette: EffectPalette, tone: number) => string> = {
  stone: ({ body }, tone) => mixColors(mixColors("#93887a", tone > 0.5 ? "#c9bda8" : "#5c5348", Math.abs(tone - 0.5) * 1.3), body, 0.08),
  marble: ({ body }, tone) => mixColors(mixColors("#cdbfa8", tone > 0.5 ? "#efe3cd" : "#a08f78", Math.abs(tone - 0.5) * 1.3), body, 0.05),
  ice: ({ body, edge }, tone) => mixColors(body, tone > 0.5 ? "#ffffff" : edge, 0.22),
  force: ({ body, core }, tone) => mixColors(body, core, 0.25 + tone * 0.3),
};
const SOLID_MATTERS: Record<Matter, SolidStyle["matter"]> = { stone: "stone", marble: "bone", ice: "glass", force: "light" };
const WOOD = "#5b4029";
const FLOOR = "#8d7452";
/// Крізь підлогу видно мапу й сітку.
const FLOOR_CLARITY = 0.5;
/// Сила майже невидима: широкі брили просвічують, а тонкі прути тримають обрис.
const findClarity = ({ size, isFloor }: Mason, matter: Matter) => isFloor ? FLOOR_CLARITY : matter === "force" && [...size].sort((left, right) => left - right)[1] > 0.3 ? 0.3 : 1;

function styleBlock(block: Mason, step: StructureStep, palette: EffectPalette, tone: number): SolidStyle {
  const { finish, round, tint, shade } = block, plain = TINTS[step.matter](palette, tone);
  const form = block.form ?? (round ? round < 0.3 ? "cone" : "drum" : CUT_FORMS.has(step.form) ? "block" : "slab"), colors = { form, trim: palette.edge, core: palette.core };
  if (block.isFloor) return { ...colors, matter: "stone", tint: mixColors(FLOOR, tone > 0.5 ? "#c4ab84" : "#5e4c38", Math.abs(tone - 0.5) * 1.4) };
  if (finish === "lit") return { ...colors, matter: "light", tint: palette.core };
  if (finish === "wood") return { ...colors, matter: "wood", tint: mixColors(WOOD, palette[tint], 0.15) };
  if (tint !== "body") return { ...colors, matter: SOLID_MATTERS[step.matter], tint: mixColors(palette[tint], "#3c3430", 0.45) };
  return { ...colors, matter: SOLID_MATTERS[step.matter], tint: shade ? mixColors(plain, "#0a0810", shade) : plain };
}
const CUT_FORMS: ReadonlySet<StructureStep["form"]> = new Set(["cage", "temple", "keep"]);

function layStones(step: StructureStep, seat: Seat, palette: EffectPalette, seed: number): Stone[] {
  const random = createRandom(seed), [cos, sin] = [Math.cos(seat.yaw), Math.sin(seat.yaw)], { form, matter } = step, isIce = matter === "ice";
  return planStones(form, isIce, seat, random).map((block) => {
    const [x, , z] = block.at, tone = random();
    const away = form === "wall" ? { x: (random() - 0.5) * 0.6, z: random() - 0.5 } : { x: x + (random() - 0.5) * seat.meters * 0.4, z: z + (random() - 0.5) * seat.meters * 0.4 }, far = (0.5 + random() * 0.6) / (Math.hypot(away.x, away.z) || 1);
    return { block, yaw: seat.yaw + block.yaw, toss: { x: (away.x * cos + away.z * sin) * far, y: (away.z * cos - away.x * sin) * far }, tumble: (random() - 0.5) * 3, seat: { x: seat.x + x * cos + z * sin, y: seat.y + z * cos - x * sin }, style: styleBlock(block, step, palette, tone), isHeavy: matter === "stone" || matter === "marble", clarity: findClarity(block, matter) };
  }).sort(form === "wall" && !isIce || form === "tower" ? (left, right) => left.block.at[1] - right.block.at[1] || left.seat.y - right.seat.y : (left, right) => findDepth(left) - findDepth(right));
}

/// Стіну й вежу мапа мурує сама: згори окремі плити 3D читалися рядом надгробків, а башта — стосом подушок.
function planStones(form: StructureStep["form"], isIce: boolean, { meters, tall }: Seat, random: () => number): Mason[] {
  if (form === "wall" && !isIce) return layWall(meters, tall, random);
  if (form === "tower") return layTower(meters, tall * TOWER_RISES, random);
  /// Скати фронтону згори відриваються від храму окремими брусами; його тримають самі уступи.
  return planStructure(form, meters, tall, random).filter(({ lean }) => form !== "temple" || !lean).flatMap((block) => form === "temple" && block.at[1] === 0 ? layTiles(block, random) : splitCourses(block, random));
}

const WALL_COURSE = 0.56;
const WALL_BRICK = 0.95;
const WALL_DEEP = 0.62;
/// Камені стоять впритул: темний обвід кожного лишається швом, інакше стіна злипалася б у гладку плиту.
const JOINT = 0.98;

const layBlock = (block: Pick<StructureBlock, "at" | "size" | "delay" | "rise"> & Partial<Mason>): Mason => ({ yaw: 0, lean: 0, swing: 0, finish: "plain", round: 0, tint: "body", form: "block", ...block });

/// Ряди вперевʼязку на всю довжину; крайні камені обрізані рівно за торцем.
function layWall(meters: number, tall: number, random: () => number): Mason[] {
  const courses = Math.max(2, Math.round(tall / WALL_COURSE)), high = tall / courses, count = Math.max(2, Math.round(meters / WALL_BRICK)), long = meters / count;
  return Array.from({ length: courses }, (_, course) => (course === courses - 1 ? [0, 1] : [course % 2]).flatMap((shift, row, rows) => Array.from({ length: count + shift }, (__, brick): Mason => {
    const from = Math.max(0, (brick - shift / 2) * long), to = Math.min(meters, from + (shift && !brick ? long / 2 : long)), deep = WALL_DEEP / rows.length;
    return layBlock({ at: [(from + to) / 2 - meters / 2, course * high, (row - (rows.length - 1) / 2) * deep], size: [(to - from) * JOINT, high * (rows.length > 1 ? 0.86 + random() * 0.24 : JOINT), deep * (0.96 + random() * 0.06)], delay: (from / meters) * 0.8 + course * 0.03, rise: tall * 1.1 });
  }))).flat();
}

const TOWER_RISES = 1.5;
const TOWER_COURSE = 0.55;
/// Низ ширший за верх: звужену вежу видно згори з усіх боків.
const TOWER_TAPER = [1.12, 0.74] as const;

function layTower(wide: number, tall: number, random: () => number): Mason[] {
  const courses = Math.max(4, Math.round(tall / TOWER_COURSE)), high = tall / courses, top = wide * TOWER_TAPER[1], rise = tall * 1.2;
  const shaft = Array.from({ length: courses }, (_, course) => {
    const across = mix(...TOWER_TAPER, course / (courses - 1)) * wide, [first, second] = course % 2 ? [0.26, 0.42] : [0.4, 0.26];
    const sides = [{ from: 0, long: first }, { from: first, long: second }, { from: first + second, long: 1 - first - second }];
    /// Усередині порожньо: осердя згори не видно, а падало б воно зайвим камінням.
    return sides.flatMap((deep, row) => sides.filter((_, column) => row !== 1 || column !== 1).map(({ from, long }) => layBlock({ at: [(from + long / 2 - 0.5) * across, course * high, (deep.from + deep.long / 2 - 0.5) * across], size: [long * across * JOINT, high * JOINT, deep.long * across * JOINT], delay: course * 0.05, rise })));
  }).flat();
  const crown = top * 1.3, tooth = crown * 0.24, seats = [-1, 0, 1].flatMap((side) => [-1, 0, 1].map((ahead) => [side, ahead] as const)).filter(([side, ahead]) => side || ahead);
  return [
    ...shaft, ...layDeck(crown).map(({ across, ahead, isInner }) => layBlock({ at: [across, tall, ahead], size: [crown / 4 * JOINT, high * 0.55, crown / 4 * JOINT], delay: 0.45, rise, shade: isInner ? 0.62 : 0 })),
    ...seats.map(([side, ahead], index) => layBlock({ at: [side * (crown - tooth) / 2, tall + high * 0.5 + 0.01, ahead * (crown - tooth) / 2], size: [tooth, high * (0.75 + random() * 0.12), tooth], delay: 0.55 + index * 0.04, rise })),
  ];
}

/// Верхівка мурована, як і стіни: цільна плита падала б величезним листом.
const layDeck = (crown: number) => [0, 1, 2, 3].flatMap((row) => [0, 1, 2, 3].map((column) => ({ across: (column - 1.5) * crown / 4, ahead: (row - 1.5) * crown / 4, isInner: row % 3 > 0 && column % 3 > 0 })));

/// Далі від глядача — раніше; вища брила лягає на нижчу.
const findDepth = ({ block, seat }: Stone) => seat.y + (block.at[1] + block.size[1] / 2) * 0.6 + (block.finish === "plain" ? 0 : SET_IN);
/// Двері й вікна сидять у мурі, тож лягають поверх каменів довкола.
const SET_IN = 0.3;

const COURSE = 0.5;
const BRICK = 0.8;
/// Кожен ряд заходить на нижній, щоб між ними не стирчали сходинки.
const TUCK = 0.4;
/// Мурована брила — це ряди каменів у перевʼязку: суцільний брус читався коробкою.
function splitCourses(block: StructureBlock, random: () => number): StructureBlock[] {
  if (block.finish !== "brick") return [block];
  const [wide, tall, deep] = block.size, courses = Math.max(2, Math.round(tall / COURSE)), high = tall / courses, count = Math.max(2, Math.round(wide / BRICK)), long = wide / count;
  return Array.from({ length: courses }, (_, course) => Array.from({ length: count }, (__, brick): StructureBlock => {
    const along = (brick - (count - 1) / 2) * long + (count > 1 ? (course % 2 ? 0.2 : -0.2) * long : 0), swell = 1 + (random() - 0.5) * 0.07;
    return { ...block, finish: "plain", at: [block.at[0] + Math.cos(block.yaw) * along, block.at[1] + (course - TUCK) * high, block.at[2] - Math.sin(block.yaw) * along], size: [long * (count > 1 ? 1.02 : swell), high * (1 + TUCK), deep * swell], delay: block.delay + course * 0.02 };
  })).flat();
}

const TILE = 0.9;
const WORN_AWAY = 0.08;
/// Суцільна плита підлоги ховала мапу: лишаються потерті плитки, де-не-де з прогалинами.
function layTiles({ at, size: [wide, high, long], delay, rise }: StructureBlock, random: () => number): Mason[] {
  const [across, ahead] = [Math.round(wide / TILE), Math.round(long / TILE)], [tileWide, tileLong] = [wide / across, long / ahead];
  return Array.from({ length: across * ahead }, (_, index) => layBlock({
    at: [at[0] + (index % across - (across - 1) / 2) * tileWide, at[1], at[2] + (Math.floor(index / across) - (ahead - 1) / 2) * tileLong],
    size: [tileWide * (0.93 - random() * 0.06), high, tileLong * (0.93 - random() * 0.06)], yaw: (random() - 0.5) * 0.05, delay: delay + random() * 0.1, rise, isFloor: true,
  })).filter(() => random() > WORN_AWAY);
}

const findRisen = ({ delay }: StructureBlock, last: number, opensMs: number, ms: number) => {
  const starts = delay / last * opensMs * (1 - TRAVEL_SHARE), share = Math.min(1, Math.max(0, (ms - starts) / (opensMs * TRAVEL_SHARE)));
  return 1 - (1 - share) ** 2.4;
};
/// Останнє зведене падає першим.
const findBroken = ({ delay }: StructureBlock, last: number, lasts: number, ms: number) => Math.min(1, Math.max(0, (ms - lasts + FALLS_MS - (1 - delay / last) * FALLS_MS * 0.25) / (FALLS_MS * 0.75)));

/// Лід колеться на скалки, а камінь падає цілим: униз, убік і лягає біля підніжжя.
function poseStone({ block, seat, yaw, toss, tumble, isHeavy, clarity }: Stone, risen: number, broken: number): SolidPose {
  const { at: [, low], size } = block, away = block.swing * Math.sin(risen * Math.PI), middle = low + size[1] / 2;
  const pose: SolidPose = { x: seat.x + Math.sin(yaw) * away, y: seat.y + Math.cos(yaw) * away, height: middle - block.rise * (1 - risen), datum: 0, yaw, pitch: -block.lean, roll: 0, size, alpha: clarity, broken: isHeavy ? 0 : broken, isBuried: isHeavy || !broken };
  if (block.isFloor) return { ...pose, broken: 0, alpha: clarity * risen * (1 - broken) };
  if (!broken || !isHeavy) return pose;
  const fallen = Math.min(1, broken / LANDS_AT), far = fallen * (0.4 + Math.min(1.6, middle * 0.45));
  return { ...pose, x: pose.x + toss.x * far, y: pose.y + toss.y * far, height: mix(middle, Math.min(...size) * 0.45, fallen ** 2), yaw: yaw + tumble * fallen, pitch: pose.pitch + tumble * 0.6 * fallen, alpha: smooth(1, 0.72, broken) };
}
const LANDS_AT = 0.62;

type Standing = Stone & { risen: number; broken: number };
const DUST = ["#3f352c", "#a5957f"];
const FROST = ["#7fa3b8", "#f2fbff"];

/// Поки брила лізе, земля довкола неї світиться з тріщин і курить пилом.
function raiseDust(ctx: CanvasRenderingContext2D, { block, seat, risen, broken }: Standing, palette: EffectPalette, { glow, matter }: StructureStep, ms: number): void {
  if (matter === "force" && block.at[1] <= COURSE) drawGlow(ctx, seat, 0.7, palette.body, 0.4 * Math.min(1, risen * 1.4) * (1 - broken));
  if (risen >= 1 || block.at[1] > COURSE) return;
  const wide = Math.max(block.size[0], block.size[2]), stirred = Math.sin(risen * Math.PI);
  if (glow) drawGlow(ctx, seat, wide * 2, palette.body, glow * stirred * 0.6);
  if (matter === "force") return;
  for (const side of [-1, 1]) stampSprite(ctx, findSprite("smoke", block.delay * 40 + side + 1, matter === "ice" ? FROST : DUST), { x: seat.x + side * wide * 0.4 * (0.6 + risen), y: seat.y + block.size[2] * 0.4, size: wide * (0.8 + risen * 0.7), angle: side * ms / 2400 + block.delay * 20, alpha: stirred * 0.6 });
}

/// Клуби різні завбільшки й рушають не разом: однакові зливалися в рівну круглу пляму.
function blowDebris(ctx: CanvasRenderingContext2D, { block, seat, broken, style, toss, tumble, isHeavy }: Standing): void {
  const chance = tumble / 3 + 0.5, [first, second] = [chance * 7.7 % 1, chance * 23.3 % 1], share = Math.max(0, (broken - first * 0.35) / (1 - first * 0.35));
  if (share <= 0 || style.matter === "light") return;
  const wide = Math.max(...block.size, 0.9) * (0.5 + second * second * 1.5), far = isHeavy ? share * (0.3 + first * 1.5) : first * share, isWisp = first > 0.6;
  stampSprite(ctx, findSprite(isWisp ? "mist" : "smoke", chance * 40, isHeavy ? DUST : FROST), { x: seat.x + toss.x * far, y: seat.y + toss.y * far - share * second * 0.7, size: wide * (1.3 + share * (1 + first)), angle: chance * 20 + share * (second - 0.5) * 2, alpha: (isWisp ? 0.5 : 0.66) * Math.sin(Math.min(1, share * 1.1) * Math.PI), stretch: 0.65 + second * 0.7 });
}
