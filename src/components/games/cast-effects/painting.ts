import { placeField, METERS_PER_FOOT, type CastField, type CastMark, type CastShow, type ShownToken, type Spot } from "@/rules/cast-show";
import type { CastPart, EffectStep, EffectStepKind } from "@/rules/world3d/spells/effect-steps";
import { findStart } from "@/rules/world3d/spells/effect-timing";
import { smooth, type EffectPalette } from "./effect-brushes";

/// ground — під фігурами, air — над істотами, але під туманом гравців, top — на самій фігурі: її глядач і так бачить.
export type PaintLayer = "ground" | "air" | "top";
export const PAINT_LAYERS: readonly PaintLayer[] = ["ground", "air", "top"];

/// Частина показу зі своїм часом. `ms` — від її початку; полотно вже в метрах мапи.
export interface Painting { layer: PaintLayer; startsAt: number; lasts: number; paint: (ctx: CanvasRenderingContext2D, ms: number) => void }

export type StepOf<Kind extends EffectStepKind> = Extract<EffectStep, { kind: Kind }>;
export type StepPainter<Kind extends EffectStepKind> = (step: StepOf<Kind>, show: CastShow, seed: number) => Painting[];

export interface Anchor extends ShownToken { startsAt: number; index: number }
type PlacedStep = { place: "hand" | "source" | "center" | "targets"; from: "start" | "flight" | "impact"; at: number; when?: "hit" | "miss" };

const isAnswered = (when: PlacedStep["when"], { outcome }: CastMark) => !when || (when === "miss") === (outcome === "miss");

export const listMarks = (show: CastShow, when?: PlacedStep["when"]): CastMark[] => show.marks.filter((mark) => isAnswered(when, mark));

/// Місця, де цей крок стається, кожне зі своєю миттю. Прихований заклинач місця не має.
export function findAnchors({ place, from, at, when }: PlacedStep, show: CastShow): Anchor[] {
  const { windupMs } = show.presentation, startsAt = findStart(from, windupMs, show.schedule.impact) + at;
  if (place === "targets") return listMarks(show, when).map((mark, index) => ({ ...mark, index, startsAt: findStart(from, windupMs, mark.impactAt) + at }));
  if (when && show.marks.length && !listMarks(show, when).length) return [];
  if (place === "center") return [{ key: AIM_KEY, ...(show.field?.centre ?? show.aim), radius: AIM_RADIUS, index: 0, startsAt }];
  if (!show.source) return [];
  return [{ ...show.source, ...(place === "hand" ? findHand(show, show.source) : {}), index: 0, startsAt }];
}

const AIM_RADIUS = 0.75;
export const AIM_KEY = "aim";
/// Що далі витягнуто руку, то далі від середини фігури зривається сила: палець показує вже за її край.
const HAND_SHARES: Record<CastPart, number> = { wrist: 0.92, palm: 1.02, finger: 1.12 };

/// Рука заклинача — край його фігури в бік цілі.
export function findHand({ towards, presentation: { castFrom = "wrist" } }: CastShow, source: ShownToken): Spot {
  const far = source.radius * HAND_SHARES[castFrom];
  return { x: source.x + Math.cos(towards) * far, y: source.y + Math.sin(towards) * far };
}

/// Куди летить постріл: у зону закляття або в кожну влучену чи схиблену ціль.
export function listGoals(step: StepOf<"flight">, show: CastShow): (Spot & { impactAt: number; radius?: number })[] {
  return show.field ? [{ ...(show.field.shape === "circle" ? show.field.centre : show.field.origin), impactAt: show.schedule.impact }] : listMarks(show, step.when);
}

/// Постановка міряна тілом людини, а фігура на мапі займає цілу клітинку.
const BODY_RADIUS = 0.5;
export const findBodyScale = ({ radius }: { radius: number }) => Math.min(4, Math.max(1, radius / BODY_RADIUS));

export const findBodyLayer = ({ key }: { key: string }): PaintLayer => (key === AIM_KEY ? "air" : "top");

const PLAIN_FIELD_METERS = 1.5;

/// Поле кроку: названий радіус довкола місця, інакше сама зона закляття.
export function findStepField(meters: number | null, anchor: Anchor, show: CastShow, isBody: boolean): CastField {
  if (meters === null && show.field) return show.field;
  const reach = (meters ?? PLAIN_FIELD_METERS) + (isBody ? Math.max(0, anchor.radius - BODY_RADIUS) : 0);
  return placeField({ shape: "circle", sizeFeet: reach / METERS_PER_FOOT, angle: 0 }, anchor);
}

export const measureArea = ({ shape, meters, width }: CastField) => (shape === "circle" ? Math.PI * meters ** 2 : shape === "cone" ? meters ** 2 / 2 : meters * width);

export const fadeInOut = (ms: number, lasts: number, inMs: number, outMs: number) => smooth(0, inMs, ms) * smooth(lasts, lasts - outMs, ms);
export const easeOut = (share: number) => 1 - (1 - Math.min(1, Math.max(0, share))) ** 3;

/// Тонке не тоншає за пікселі екрана, хоч би як віддалили мапу.
export function widenThin(ctx: CanvasRenderingContext2D, meters: number, leastPx: number): number {
  const { a, b } = ctx.getTransform();
  return Math.max(meters, leastPx / Math.hypot(a, b));
}

export const listHotColors = ({ edge, body, core }: EffectPalette): string[] => [edge, body, core];
