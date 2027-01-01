import { createRandom, walkPolyline, type EffectMark } from "@/rules/map-effects";
import { buildBoltTwigs, drawGlow, findSprite, mix, smooth, stampSprite, strokeGlowLine, type EffectPalette, type Spot } from "../cast-effects/effect-brushes";
import { pickByLevel, type PaintEffect, type PreparedEffect } from "./effect-look";

const SOOT = ["#15161c", "#050508"];
/// Між сильними спалахами щонайменше стільки: не більше трьох за секунду за будь-якої швидкості.
export const SHORTEST_STRIKE_GAP_MS = 380;
const CRACKLE_MS = 85;

const mixSeed = (...parts: number[]) => parts.reduce((mixed, part) => Math.imul(mixed ^ part, 0x9e3779b1) >>> 0, 0x811c9dc5);
const roll = (...parts: number[]) => createRandom(mixSeed(...parts))();

/// Удар стається раз на відрізок часу у випадкову мить, тож ритм нерівний.
export function findLastStrike(ms: number, seed: number, speed: number): { index: number; age: number } {
  const span = pickByLevel(speed, [3000, 2200, 1500, 1000, 760]);
  const findTime = (index: number) => index * span + roll(seed, index) * (span - SHORTEST_STRIKE_GAP_MS);
  const slot = Math.floor(ms / span);
  const index = findTime(slot) <= ms ? slot : slot - 1;
  return { index, age: ms - findTime(index) };
}

/// Плавний випадковий відхил від −1 до 1.
function sway(seed: number, at: number): number {
  const left = Math.floor(at);
  return mix(roll(seed, left), roll(seed, left + 1), smooth(0, 1, at - left)) * 2 - 1;
}

type Arc = { route: Spot[]; band: number; seed: number; ms: number; speed: number; strike: number; swing: number };

/// Широкий вигин повільно повзе й міняється з кожним ударом, дрібні злами перескакують частіше; кінці стоять на місці.
export function bendArc({ route, band, seed, ms, speed, strike, swing }: Arc): Spot[] {
  const walked = walkPolyline(route, band * 0.17);
  const crackle = Math.floor(ms / (CRACKLE_MS / pickByLevel(speed, [0.6, 0.8, 1, 1.2, 1.4])));
  return walked.map(({ x, y, across }, index) => {
    const share = index / (walked.length - 1 || 1);
    const hold = Math.min(1, Math.sin(Math.PI * share) * 2.2);
    const aside = hold * band * (sway(mixSeed(seed, strike), index / 12 + ms / 900) * swing + sway(mixSeed(seed, strike, 1), index / 3.6 - ms / 500) * 0.46 + (roll(seed, crackle, index) - 0.5) * 0.42);
    return { x: x + across.x * aside, y: y + across.y * aside };
  });
}

type PaintLook = (ctx: CanvasRenderingContext2D, prepared: PreparedEffect, ms: number, detail: number) => void;
type ArcLook = { palette: EffectPalette; alpha: number; flare: number; twigs: number; width: number };

function strokeArc(ctx: CanvasRenderingContext2D, arc: Arc, { palette, alpha, flare, twigs, width }: ArcLook) {
  const bolt = bendArc(arc);
  const crackle = Math.floor(arc.ms / (CRACKLE_MS * 2));
  if (twigs && bolt.length > 4) {
    strokeGlowLine(ctx, buildBoltTwigs(bolt, twigs, arc.band * (1.5 + flare), mixSeed(arc.seed, crackle) % 1e6), { width: width * 0.42, palette, alpha: alpha * (0.55 + 0.3 * flare) });
  }
  strokeGlowLine(ctx, [bolt], { width: width * (1 + 0.35 * flare), palette, alpha: alpha * (0.88 + 0.12 * flare) });
}

function paintSparks(ctx: CanvasRenderingContext2D, spot: Spot, band: number, seed: number, ms: number, palette: EffectPalette, count: number) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round";
  const base = ctx.globalAlpha;
  for (let index = 0; index < count; index += 1) {
    const span = 260 + roll(seed, index) * 420;
    const turn = ms / span + roll(seed, index, 1);
    const [age, random] = [turn % 1, createRandom(mixSeed(seed, index, Math.floor(turn)))];
    const [angle, reach] = [random() * Math.PI * 2, band * (0.5 + random() * 1.5)];
    const [from, to] = [reach * Math.sqrt(age), reach * Math.sqrt(Math.min(1, age + 0.14))];
    ctx.globalAlpha = base * Math.max(0, 1 - age * age);
    ctx.strokeStyle = index % 2 ? palette.core : palette.body;
    ctx.lineWidth = band * 0.07 * (1 - age * 0.6);
    ctx.beginPath();
    ctx.moveTo(spot.x + Math.cos(angle) * from, spot.y + Math.sin(angle) * from);
    ctx.lineTo(spot.x + Math.cos(angle) * to, spot.y + Math.sin(angle) * to);
    ctx.stroke();
  }
  ctx.restore();
}

function paintFoot(ctx: CanvasRenderingContext2D, spot: Spot, band: number, seed: number, ms: number, palette: EffectPalette, detail: number) {
  drawGlow(ctx, spot, band * 2.4, palette.body, 0.5 + 0.12 * sway(seed, ms / 120));
  drawGlow(ctx, spot, band * 0.9, palette.core, 0.85);
  paintSparks(ctx, spot, band, seed, ms, palette, Math.round(9 * detail));
}

const paintGroundLight = (ctx: CanvasRenderingContext2D, spots: readonly Spot[], size: number, color: string, alpha: number) => spots.forEach((spot) => drawGlow(ctx, spot, size, color, alpha));
const scorch = (ctx: CanvasRenderingContext2D, spot: Spot, size: number, seed: number) => stampSprite(ctx, findSprite("blot", seed, SOOT), { ...spot, size, angle: seed, alpha: 0.5 });

/// Замкнений контур — дві дуги між протилежними точками, інакше обидва кінці збігаються в одну пляму.
export function splitRoute(outline: Spot[]): Spot[][] {
  const [from, to] = [outline[0], outline[outline.length - 1]];
  if (outline.length < 4 || Math.hypot(to.x - from.x, to.y - from.y) > 0.01) return [outline];
  const middle = Math.floor(outline.length / 2);
  return [outline.slice(0, middle + 1), outline.slice(middle)];
}

const paintAlongLine: PaintLook = (ctx, prepared, ms, detail) => {
  const routes = splitRoute(prepared.ground.outline);
  const lastStrike = findLastStrike(ms, prepared.seed, prepared.effect.speed);
  routes.forEach((outline, index) => paintArc(ctx, { ...prepared, seed: prepared.seed + index * 53, ground: { ...prepared.ground, outline } }, ms, detail, lastStrike, routes.length > 1));
};

function paintArc(ctx: CanvasRenderingContext2D, { effect, ground, palette, seed }: PreparedEffect, ms: number, detail: number, { index: strike, age }: { index: number; age: number }, isClosed: boolean) {
  const { outline, band } = ground;
  const [from, to] = [outline[0], outline[outline.length - 1]];
  const looseness = isClosed ? 0.45 : 1;
  const flare = Math.exp(-age / 130);
  const width = band * 0.085 * pickByLevel(effect.power, [0.7, 0.85, 1, 1.15, 1.3]);
  const strands = pickByLevel(effect.power, [1, 1, 2, 2, 3]);

  scorch(ctx, from, band * 2.6, seed);
  scorch(ctx, to, band * 2.6, seed + 1);
  paintGroundLight(ctx, walkPolyline(outline, band * 1.5), band * 6.5, palette.edge, pickByLevel(effect.power, [0.1, 0.13, 0.16, 0.19, 0.22]) * (1 + 0.12 * flare));
  for (let strand = strands - 1; strand >= 0; strand -= 1) {
    const isMain = strand === 0;
    const arc = { route: outline, band, seed: seed + strand * 977, ms: ms + strand * 311, speed: effect.speed, strike: strike + strand, swing: (isMain ? 0.62 : 1.05) * looseness };
    const twigs = isMain ? Math.round(Math.min(9, 1 + outline.length / 40 + ground.marks.length / 6) * detail * pickByLevel(effect.power, [0.5, 0.8, 1, 1.3, 1.6])) : 0;
    strokeArc(ctx, arc, { palette, alpha: isMain ? 1 : 0.5 + 0.2 * sway(seed + strand, ms / 210), flare: isMain ? flare : 0, twigs, width: isMain ? width : width * 0.5 });
  }
  paintFoot(ctx, from, band, seed, ms, palette, detail);
  if (!isClosed) paintFoot(ctx, to, band, seed + 1, ms, palette, detail);
}

function chooseEnds(marks: EffectMark[], reach: number, random: () => number): [EffectMark, EffectMark] {
  const from = marks[Math.floor(random() * marks.length)];
  const others = Array.from({ length: 6 }, () => marks[Math.floor(random() * marks.length)]).filter((mark) => mark !== from);
  const miss = (mark: EffectMark) => Math.abs(Math.hypot(mark.x - from.x, mark.y - from.y) - reach);
  return [from, others.sort((left, right) => miss(left) - miss(right))[0] ?? { ...from, x: from.x + from.size, y: from.y - from.size * 0.6 }];
}

const MOST_ARCS = 5;

/// Сильніша буря бʼє яскравіше й частіше перестрибує, а не густіше: щонайменше половина підлоги лишається видна.
export const countArcs = (marks: number, power: number, detail: number) => Math.max(2, Math.min(MOST_ARCS, Math.round((1.5 + marks / 16) * detail * pickByLevel(power, [0.5, 0.75, 1, 1.15, 1.3]))));

/// Над площею розряди перестрибують з місця на місце: кожен живе свій строк, тож майданчик ніколи не спалахує весь разом.
const paintOverArea: PaintLook = (ctx, { effect, ground, palette, seed }, ms, detail) => {
  const { marks, band } = ground;
  const size = marks[0].size;
  const arcs = countArcs(marks.length, effect.power, detail), bright = pickByLevel(effect.power, [0.75, 0.88, 1, 1.25, 1.5]);
  const span = pickByLevel(effect.speed, [2300, 1700, 1200, 850, 620]) * pickByLevel(effect.power, [1.15, 1, 1, 0.8, 0.65]);
  marks.forEach((mark, index) => {
    if (index % 4 === 0) scorch(ctx, mark, size * 2, mark.seed);
  });
  paintGroundLight(ctx, marks.filter((_, index) => index % 3 === 0), size * 6, palette.edge, 0.12);
  for (let index = 0; index < arcs; index += 1) {
    const life = span * (0.7 + roll(seed, index) * 0.7);
    const turn = ms / life + roll(seed, index, 3);
    const [age, birth] = [turn % 1, Math.floor(turn)];
    const random = createRandom(mixSeed(seed, index, birth));
    const [from, to] = chooseEnds(marks, size * (2.5 + random() * 3.5), random);
    const alpha = smooth(0, 0.1, age) * smooth(1, 0.88, age);
    const thickness = 0.55 + random() * 0.6;
    ctx.save();
    ctx.globalAlpha *= alpha;
    strokeArc(ctx, { route: [from, to], band: band * 0.8, seed: mixSeed(seed, index), ms, speed: effect.speed, strike: birth, swing: 0.9 }, { palette, alpha: 1, flare: 0, twigs: Math.round(2 * detail), width: band * 0.075 * thickness * bright });
    drawGlow(ctx, from, band * 1.7, palette.body, 0.55);
    drawGlow(ctx, to, band * 1.7, palette.body, 0.55);
    paintSparks(ctx, to, band * 0.8, mixSeed(seed, index), ms, palette, Math.round(4 * detail));
    ctx.restore();
  }
};

export const paintLightning: PaintEffect = (ctx, prepared, ms, detail) => {
  (prepared.ground.isStrip ? paintAlongLine : paintOverArea)(ctx, prepared, ms, detail);
  return false;
};
