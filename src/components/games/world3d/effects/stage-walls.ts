import { MathUtils, Vector3 } from "three";
import type { EffectStep } from "@/rules/world3d/spells/effect-steps";
import { listWallSegments } from "@/rules/world3d/wall-volume";
import type { SpellVolume } from "@/rules/world3d/volumes";
import { findWallHeight, toMeters } from "../spell-field";
import type { EffectShow } from "./effect-stage";

type Piece = { middle: Vector3; way: Vector3; meters: number };
type Staged = readonly [EffectShow, EffectStep];

/// Дуга кільця складається з прямих: стільки їх досить, щоб кутів не було видно.
const RING_SIDES = 8;
const MOST_PIECES = { sparks: 12, growth: 4, prop: 4 } as const;
const PIECE_METERS = { sparks: 1.2, growth: 4, prop: 4 } as const;
const MOST_ROLLER_HALF = 16;
/// Далі за метр від будівлі показ повертає її лицем саме сюди.
const FRONT_METERS = 3;
/// Постатей водночас буває менше, ніж кроків: за золотим перерізом будь-яка їх кількість розходиться рівно.
const BODY_GAP = 0.6;
const GOLDEN = 0.618;
const FOOT = 0.3048;

/// Кроки складені для короткої стіни довкола однієї точки, а намальована стіна довга, ламана чи кругла: кожен крок лягає вздовж неї всієї.
export function spreadOverWall(show: EffectShow, step: EffectStep, findCameraYaw: () => number): readonly Staged[] {
  const { volume } = show;
  if (volume?.shape !== "wall") return [[show, step]];
  const whole = { ...show, center: toMeters(volume.origin) };
  if (step.kind === "strands" || step.kind === "crystals") return [[whole, step]];
  if (!("place" in step) || step.place !== "center") return [[show, step]];
  if (step.kind === "cloud" || step.kind === "wash") return [[whole, { ...step, meters: null }]];
  const sides = listSides(volume);
  if (step.kind === "surface") return coverWithSurface(show, volume, step, sides, findCameraYaw);
  if (step.kind === "structure") return coverWithStructure(show, volume, step, sides);
  if (step.kind === "liquid" && step.form === "roller") return rollAlong(show, step, sides);
  if (step.kind === "body") return [[standAt(show, pickPlace(sides, step.aside ?? 0)), { ...step, aside: 0 }]];
  if (step.kind === "sparks" || step.kind === "growth" || step.kind === "prop") return repeatAlong(show, step, sides);
  return [[show, step]];
}

export function findWallMiddle(volume: SpellVolume): Vector3 {
  return volume.bend || !volume.points ? toMeters(volume.origin) : pickPlace(listSides(volume), 0).middle;
}

function listSides(volume: SpellVolume): Piece[] {
  const segments = listWallSegments(volume);
  if (!segments.length) return [{ middle: toMeters(volume.origin), way: new Vector3(1, 0, 0), meters: volume.sizeFeet * FOOT }];
  const joined = volume.bend ? Math.max(1, segments.length / RING_SIDES) : 1;
  return segments.filter((_, index) => index % joined === 0).map(([from], index) => {
    const [start, end] = [toMeters(from), toMeters(segments[(index + 1) * joined - 1][1])];
    const way = end.clone().sub(start);
    return { middle: start.lerp(end, 0.5), way: way.clone().normalize(), meters: way.length() };
  });
}

const measureLength = (sides: readonly Piece[]) => sides.reduce((sum, { meters }) => sum + meters, 0);

function cutSides(sides: readonly Piece[], meters: number): Piece[] {
  return sides.flatMap((side) => {
    const count = Math.max(1, Math.round(side.meters / meters));
    return Array.from({ length: count }, (_, index) => ({ ...side, middle: side.middle.clone().addScaledVector(side.way, side.meters * ((index + 0.5) / count - 0.5)), meters: side.meters / count }));
  });
}

/// aside 0 — середина всієї довжини, а сусідні відступи розходяться по стіні.
function pickPlace(sides: readonly Piece[], aside: number): Piece {
  let left = measureLength(sides) * MathUtils.euclideanModulo((aside / BODY_GAP) * GOLDEN + 0.5, 1);
  const side = sides.find(({ meters }) => (left -= meters) <= 0) ?? sides[0];
  return { ...side, middle: side.middle.clone().addScaledVector(side.way, side.meters / 2 + left) };
}

/// Лицем туди, звідки накладають: у круглої стіни — назовні.
function standAt(show: EffectShow, { middle, way }: Piece): EffectShow {
  const front = new Vector3(way.z, 0, -way.x).normalize();
  const goal = show.volume?.bend ? middle.clone().multiplyScalar(2).sub(toMeters(show.volume.origin)) : show.origin;
  if (goal.clone().sub(middle).dot(front) < 0) front.negate();
  return { ...show, volume: null, reach: null, center: middle, origin: middle.clone().addScaledVector(front, FRONT_METERS), towards: front.negate() };
}

type StepOf<Kind extends EffectStep["kind"]> = Extract<EffectStep, { kind: Kind }>;
function coverWithSurface(show: EffectShow, volume: SpellVolume, step: StepOf<"surface">, sides: readonly Piece[], findCameraYaw: () => number): Staged[] {
  const height = findWallHeight(volume);
  if (volume.bend === "dome") return [[{ ...show, volume: null }, { ...step, form: "dome", width: (height + step.radius) * 2, height: height + step.radius, radius: 0 }]];
  return sides.map((side) => {
    const shown = standAt(show, side);
    return [shown, { ...step, width: side.meters, height, turn: Math.atan2(-shown.towards.x, -shown.towards.z) - findCameraYaw() }] as const;
  });
}

function coverWithStructure(show: EffectShow, volume: SpellVolume, step: StepOf<"structure">, sides: readonly Piece[]): Staged[] {
  const tall = findWallHeight(volume);
  if (volume.bend === "dome") return [[show, { ...step, form: "dome", meters: tall * 2, tall }]];
  return sides.map((side) => [standAt(show, side), { ...step, meters: side.meters, tall }] as const);
}

function rollAlong(show: EffectShow, step: StepOf<"liquid">, sides: readonly Piece[]): Staged[] {
  return sides.map((side) => [standAt(show, side), { ...step, radius: Math.min(side.meters / 2, MOST_ROLLER_HALF) }] as const);
}

/// На довгій стіні частинок більше, але не в стільки ж разів: запас у показу один.
function repeatAlong(show: EffectShow, step: StepOf<"sparks"> | StepOf<"growth"> | StepOf<"prop">, sides: readonly Piece[]): Staged[] {
  const most = MOST_PIECES[step.kind];
  const pieces = thinOut(cutSides(sides, Math.max(PIECE_METERS[step.kind], measureLength(sides) / most)), most);
  const share = (count: number, grows: number) => Math.max(1, Math.floor((count * grows) / pieces.length));
  return pieces.map((piece) => {
    const shown = standAt(show, piece);
    if (step.kind === "prop") return [shown, { ...step, count: share(step.count, 1) }] as const;
    return [shown, { ...step, amount: share(step.amount, step.kind === "growth" ? 3 : 2) }] as const;
  });
}

const thinOut = (pieces: readonly Piece[], most: number) => (pieces.length <= most ? pieces : Array.from({ length: most }, (_, index) => pieces[Math.floor(((index + 0.5) * pieces.length) / most)]));
