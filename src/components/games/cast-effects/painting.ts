import { measure, placeField, METERS_PER_FOOT, type CastField, type CastMark, type CastShow, type ShownToken, type Spot } from "@/rules/cast-show";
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
type PlacedStep = { place: "hand" | "source" | "center" | "targets"; from: "start" | "flight" | "impact"; at: number; when?: "hit" | "miss"; isNearby?: boolean };

const isAnswered = (when: PlacedStep["when"], { outcome }: CastMark) => !when || (when === "miss") === (outcome === "miss");

export const listMarks = (show: CastShow, when?: PlacedStep["when"]): CastMark[] => show.marks.filter((mark) => isAnswered(when, mark));

const NEARBY_METERS = 6;
export const byDistance = (spot: Spot) => (one: Spot, other: Spot) => measure(spot, one) - measure(spot, other);
/// Хто стоїть довкола заклинача й чує чи відчуває закляття, хоч по ньому й не кидали.
export const listNearby = ({ figures, source }: CastShow): ShownToken[] => (source ? figures.filter((figure) => figure.key !== source.key && measure(figure, source) < NEARBY_METERS).sort(byDistance(source)) : []);

const LEAPS = 2;
/// Звідки й куди перескакує сила: з першої влученої цілі на найближчих, кого бачить глядач.
export function listLeaps(show: CastShow, when?: PlacedStep["when"]): { struck: CastMark; next: ShownToken }[] {
  const [struck] = listMarks(show, when);
  if (!struck) return [];
  return show.figures.filter(({ key }) => key !== struck.key && key !== show.source?.key).filter((figure) => measure(figure, struck) < NEARBY_METERS).sort(byDistance(struck)).slice(0, LEAPS).map((next) => ({ struck, next }));
}

/// Місця, де цей крок стається, кожне зі своєю миттю. Прихований заклинач місця не має.
export function findAnchors({ place, from, at, when, isNearby }: PlacedStep, show: CastShow): Anchor[] {
  const { windupMs } = show.presentation, startsAt = findStart(from, windupMs, show.schedule.impact) + at;
  if (place === "targets" && isNearby) return listNearby(show).map((figure, index) => ({ ...figure, index, startsAt }));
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

/// Меч у руці дивиться вперед і трохи вбік, щоб не лежати на лінії удару.
const HELD_ASIDE = 0.45;
export const findHeldAngle = ({ towards }: CastShow) => towards + (Math.cos(towards) < 0 ? HELD_ASIDE : -HELD_ASIDE);

/// Куди летить постріл: у зону закляття або в кожну влучену чи схиблену ціль.
export function listGoals(step: StepOf<"flight">, show: CastShow): (Spot & { impactAt: number; radius?: number })[] {
  return show.field ? [{ ...(show.field.shape === "circle" ? show.field.centre : show.field.origin), impactAt: show.schedule.impact }] : listMarks(show, step.when);
}

/// Постановка міряна тілом людини, а фігура на мапі займає цілу клітинку.
const BODY_RADIUS = 0.5;
export const findBodyScale = ({ radius }: { radius: number }) => Math.min(4, Math.max(1, radius / BODY_RADIUS));

export const findBodyLayer = ({ key }: { key: string }): PaintLayer => (key === AIM_KEY ? "air" : "top");

const PLAIN_FIELD_METERS = 1.5;
/// Те, що на тілі людини видно збоку, згори мусить виступити з-під фігури.
const BODY_SPREAD = 2;

/// Поле кроку: названий радіус довкола місця, інакше сама зона закляття. Стіна заповнює всю свою довжину.
export function findStepField(meters: number | null, anchor: Anchor, show: CastShow, isBody: boolean): CastField {
  if (show.field && (meters === null || (show.isWall && anchor.key === AIM_KEY))) return show.field;
  const reach = (meters ?? PLAIN_FIELD_METERS) + (isBody ? Math.max(0, anchor.radius - BODY_RADIUS) * BODY_SPREAD : 0);
  return placeField({ shape: "circle", sizeFeet: reach / METERS_PER_FOOT, angle: 0 }, anchor);
}

type Lobe = readonly [along: number, across: number];
/// Плями лінії лягають внапуск, щоб зливалися в суцільну смугу, тож кожна з них слабша.
const LINE_LOBE_SHARE = 0.42;
const CONE_LOBES: readonly Lobe[] = [[0.3, 0.5], [0.58, 0.75], [0.85, 0.95]];

/// Світло й тінь зони лягають за її обрисом: коло — одна пляма, лінія — низка, клин — плями, що ширшають.
export function listLobes({ shape, meters, width, origin, centre, angle }: CastField): (Spot & { across: number; share: number })[] {
  if (shape === "circle") return [{ ...centre, across: meters * 2, share: 1 }];
  if (shape === "square") return [{ ...centre, across: meters, share: 1 }];
  const count = Math.max(2, Math.ceil(meters / (width * 0.6)));
  const lobes = shape === "cone" ? CONE_LOBES : Array.from({ length: count }, (_, index): Lobe => [(index + 0.5) / count, width * 1.7 / meters]);
  return lobes.map(([along, across]) => ({ x: origin.x + Math.cos(angle) * meters * along, y: origin.y + Math.sin(angle) * meters * along, across: across * meters, share: shape === "line" ? LINE_LOBE_SHARE : 1 }));
}

export const measureArea = ({ shape, meters, width }: CastField) => (shape === "circle" ? Math.PI * meters ** 2 : shape === "cone" ? meters ** 2 / 2 : meters * width);

export const hasCloud = ({ presentation }: CastShow, look: StepOf<"cloud">["look"]) => presentation.steps.some((step) => step.kind === "cloud" && step.look === look);
export const fadeInOut = (ms: number, lasts: number, inMs: number, outMs: number) => smooth(0, inMs, ms) * smooth(lasts, lasts - outMs, ms);
export const easeOut = (share: number) => 1 - (1 - Math.min(1, Math.max(0, share))) ** 3;

/// Тонке не тоншає за пікселі екрана, хоч би як віддалили мапу.
export function widenThin(ctx: CanvasRenderingContext2D, meters: number, leastPx: number): number {
  const { a, b } = ctx.getTransform();
  return Math.max(meters, leastPx / Math.hypot(a, b));
}

export const listHotColors = ({ edge, body, core }: EffectPalette): string[] => [edge, body, core];

const REPAINT_MS = 66;

/// Сотні брил чи листків щокадру коштують десятки мілісекунд: рухоме перемальовуємо 15 разів на секунду, а нерухоме — один раз.
export function holdFrames(paint: (ctx: CanvasRenderingContext2D, ms: number) => void, isStill: (ms: number) => boolean) {
  let held: HTMLCanvasElement | null = null, drawn = "";
  return (ctx: CanvasRenderingContext2D, ms: number): void => {
    const { width, height } = ctx.canvas ?? {};
    if (width) held ??= document.createElement("canvas");
    const own = held?.getContext("2d");
    if (!held || !own) return paint(ctx, ms);
    const { a, b, c, d, e, f } = ctx.getTransform(), wanted = [isStill(ms) ? "still" : Math.floor(ms / REPAINT_MS), a, b, c, d, e, f, width, height].join();
    if (wanted !== drawn) {
      held.width = width!;
      held.height = height!;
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
