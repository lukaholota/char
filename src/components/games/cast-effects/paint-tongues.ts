import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import type { BodyPart, FlameMatter } from "@/rules/world3d/spells/effect-steps";
import { drawGlow, findSprite, mix, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, findHeldAngle, listHotColors, listLeaps, widenThin, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2, GOLDEN_TURN = Math.PI * (3 - Math.sqrt(5));
const TONGUE_MS = 620;

export interface Tongue extends Spot { angle: number; size: number; variant: number; alpha: number }

/// Один язик від кореня до вістря. Чорне полумʼя непрозоре, світиться лише його рваний край.
export function drawTongue(ctx: CanvasRenderingContext2D, { x, y, angle, size, variant, alpha }: Tongue, burns: FlameMatter, palette: EffectPalette): void {
  const at = { x: x + Math.cos(angle) * size * 0.38, y: y + Math.sin(angle) * size * 0.38, angle, stretch: 0.62 }, isBlack = burns === "black";
  stampSprite(ctx, findSprite("tongue", variant, isBlack ? [palette.body, palette.body] : [palette.edge, palette.body]), { ...at, size: size * 1.2, alpha: alpha * (isBlack ? 0.75 : 0.5), isGlow: true });
  stampSprite(ctx, findSprite("tongue", variant, isBlack ? [palette.body, palette.dark, palette.dark, "#000000"] : listHotColors(palette)), { ...at, size, alpha });
}

/// Де на пласкій фігурі горить частина тіла: обличчя посередині лишається чистим.
const RIMS: Record<BodyPart, number> = { body: 0.9, feet: 1.08, shoulders: 0.86, head: 0.5 };
/// Полумʼя на мапі здіймається до верхнього краю, тож язики водночас ідуть від тіла й угору.
const RISES = 0.8;
const WHOLE_LEAST = 22;

const ROW_LEAST = 34;
const ROW_SMOKES_MS = 1000;
/// Вогняна стіна згори: пасмо язиків уздовж лінії чи кільця, що під кінець гасне в дим.
const paintRow = (step: StepOf<"tongues">, row: NonNullable<StepOf<"tongues">["row"]>, show: CastShow, seed: number): Painting[] => findAnchors({ ...step, place: "center" }, show).slice(0, 1).map((anchor) => {
  const random = createRandom(seed), { palette } = show.presentation, wall = show.field?.shape === "line" ? show.field : null, { centre } = wall ?? { centre: anchor }, along = wall?.angle ?? show.towards + Math.PI / 2, meters = row.shape === "ring" ? show.field?.meters ?? row.meters : wall?.meters ?? row.meters, burnsMs = step.lasts - ROW_SMOKES_MS;
  const count = Math.max(ROW_LEAST, step.amount), roots = Array.from({ length: count }, (_, index) => {
    const share = (index + random()) / count, aside = (random() - 0.5) * 2 * step.spread, turn = share * FULL_TURN;
    const spot = row.shape === "ring" ? { x: centre.x + Math.cos(turn) * (meters + aside), y: centre.y + Math.sin(turn) * (meters + aside) } : { x: centre.x + Math.cos(along) * meters * (share - 0.5) - Math.sin(along) * aside, y: centre.y + Math.sin(along) * meters * (share - 0.5) + Math.cos(along) * aside };
    return { ...spot, size: step.size * (0.34 + random() * 0.3), beat: random(), pace: 0.8 + random() * 0.5, variant: index };
  }).sort((one, other) => one.y - other.y);
  return {
    layer: "air", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const burns = smooth(0, 260, ms) * smooth(burnsMs, burnsMs - 400, ms), smokes = smooth(burnsMs - 500, burnsMs, ms) * smooth(step.lasts, burnsMs, ms);
      for (const { x, y, size, beat, pace, variant } of roots) {
        const life = ms / TONGUE_MS * pace + beat, share = life % 1;
        if (burns) {
          drawGlow(ctx, { x, y }, size * 1.7, palette.edge, 0.3 * burns);
          drawTongue(ctx, { x, y: y - size * 0.3 * share, angle: -Math.PI / 2 + Math.sin(ms / 160 + beat * 9) * 0.35, size: widenThin(ctx, size, 13) * (0.55 + 0.6 * Math.sin(Math.PI * share)), variant: variant + Math.floor(life), alpha: burns * smooth(0, 0.2, share) * smooth(1, 0.6, share) }, step.burns, palette);
        }
        if (smokes && variant % 2) stampSprite(ctx, findSprite("smoke", variant, ["#1c1a1a", "#5a5452"]), { x, y: y - size * (1 - smokes) * 0.8, size: size * (1.2 + beat), angle: beat * FULL_TURN, alpha: 0.4 * smokes });
      }
    },
  };
});

/// Частки довжини меча, де починається й закінчується лезо.
const BLADE_FROM = 0.2, BLADE_TO = 0.96;
const DRIPS_AFTER = 0.8;
/// Полум'я сидить на лезі меча в руці; те, що біжить, дістається вістря й скрапує на землю.
const paintBlade = (step: StepOf<"tongues">, blade: number, show: CastShow, seed: number): Painting[] => findAnchors(step, show).map((anchor) => {
  const random = createRandom(seed + anchor.index * 31), { palette } = show.presentation, scale = findBodyScale(anchor), angle = findHeldAngle(show), long = blade * scale, runs = step.isRunning ?? false;
  const tongues = Array.from({ length: step.amount }, (_, index) => ({ at: (index + random()) / step.amount, size: step.size * scale * (0.8 + random() * 0.6), aside: (random() - 0.5) * step.spread * scale, beat: random(), pace: 0.8 + random() * 0.5, variant: index }));
  const findSpot = (share: number, aside: number): Spot => { const far = long * mix(BLADE_FROM, BLADE_TO, share); return { x: anchor.x + Math.cos(angle) * far - Math.sin(angle) * aside, y: anchor.y + Math.sin(angle) * far + Math.cos(angle) * aside }; };
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const lit = easeOut(Math.min(1, ms / 420)), shown = smooth(step.lasts, step.lasts - 450, ms);
      if (step.burns === "bright") drawGlow(ctx, findSpot(0.55, 0), long * 1.1, palette.edge, 0.45 * lit * shown);
      for (const { at, size, aside, beat, pace, variant } of tongues) {
        const life = ms / TONGUE_MS * pace + beat, beats = life % 1, along = runs ? (at + ms / 900 * pace) % 1 : at, drip = runs ? Math.max(0, along - DRIPS_AFTER) / (1 - DRIPS_AFTER) : 0;
        if (along > lit) continue;
        const spot = findSpot(Math.min(along, runs ? DRIPS_AFTER + 0.2 : 1), aside);
        drawTongue(ctx, { x: spot.x, y: spot.y + drip ** 2 * 0.4 * scale - size * 0.2 * beats, angle: Math.atan2(Math.sin(angle) * 0.35 - RISES, Math.cos(angle) * 0.35) + Math.sin(ms / 95 + beat * 9) * 0.25, size: widenThin(ctx, size, 11) * (0.5 + 0.6 * Math.sin(Math.PI * beats)) * (1 - drip * 0.6), variant: variant + Math.floor(life), alpha: shown * smooth(0, 0.2, beats) * smooth(1, 0.6, beats) }, step.burns, palette);
      }
    },
  };
});

const LEAP_MS = 300;
const LEAP_TAIL = 7;
/// Полум'я стрибає дугою від влученої цілі на сусіда й спалахує на ньому.
const paintLeap = (step: StepOf<"tongues">, from: Spot, next: Anchor, show: CastShow, seed: number): Painting[] => [{
  layer: "top", startsAt: next.startsAt, lasts: LEAP_MS + 160,
  paint: (ctx, ms) => {
    const { palette } = show.presentation, high = Math.hypot(next.x - from.x, next.y - from.y) * 0.24;
    for (let part = LEAP_TAIL; part >= 0; part--) {
      const share = ms / LEAP_MS - part * 0.07;
      if (share <= 0 || share >= 1) continue;
      const at = { x: mix(from.x, next.x, share), y: mix(from.y, next.y, share) - Math.sin(Math.PI * share) * high }, size = step.size * (1.5 - part * 0.13);
      if (!part) drawGlow(ctx, at, size * 2.2, palette.edge, 0.6);
      drawTongue(ctx, { ...at, angle: Math.atan2(from.y - next.y - Math.cos(Math.PI * share) * high * -3, from.x - next.x), size: widenThin(ctx, size, 13), variant: part + Math.floor(ms / 70), alpha: 0.95 - part * 0.09 }, step.burns, palette);
    }
  },
}, lickBody({ ...step, lasts: step.lasts - LEAP_MS }, { ...next, startsAt: next.startsAt + LEAP_MS }, show, seed)];

export const paintTongues: StepPainter<"tongues"> = (step, show, seed) => {
  if (step.row) return paintRow(step, step.row, show, seed);
  if (step.blade) return paintBlade(step, step.blade, show, seed);
  const anchors = findAnchors(step, show), licked = anchors.map((anchor) => lickBody(step, anchor, show, seed));
  if (!step.leaps || !anchors.length) return licked;
  return [...licked, ...listLeaps(show, step.when).flatMap(({ struck, next }, index) => paintLeap(step, struck, { ...next, index, startsAt: anchors[0].startsAt }, show, seed + 7 + index))];
};

function lickBody(step: StepOf<"tongues">, anchor: Anchor, show: CastShow, seed: number): Painting {
  const random = createRandom(seed + anchor.index * 31), { palette } = show.presentation, isBody = step.place === "targets" || step.place === "source", scale = step.place === "center" ? 1 : findBodyScale(anchor), lives = Math.min(TONGUE_MS, step.lasts);
  /// Живий вогонь охоплює все тіло від ступень, решта лиже лише край.
  const isWhole = isBody && step.burns === "bright" && (step.on ?? "body") === "body";
  const amount = isWhole ? Math.max(step.amount, WHOLE_LEAST) : step.amount;
  const tongues = Array.from({ length: amount }, (_, index) => {
    const isShoulder = isBody && step.on === "shoulders", turn = isShoulder ? show.towards + (index % 2 ? 1 : -1) * Math.PI / 2 + random() * 0.6 - 0.3 : index * GOLDEN_TURN + random() * 0.5;
    const far = isBody ? anchor.radius * (isWhole ? 0.66 + random() * 0.44 : RIMS[step.on ?? "body"]) : step.spread * scale * (0.5 + random() * 0.5), lean = isBody ? 1 : 0.35;
    return { x: anchor.x + Math.cos(turn) * far, y: anchor.y + Math.sin(turn) * far, angle: Math.atan2(Math.sin(turn) * lean - RISES, Math.cos(turn) * lean), size: step.size * scale * (0.75 + random() * 0.5) * (isBody ? 1.2 : 1.6), bornAt: index / amount * (step.lasts - lives), variant: index, sway: random() * FULL_TURN };
  });
  return {
    layer: isBody && step.on === "feet" ? "ground" : findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      if (step.burns === "bright") drawGlow(ctx, anchor, (step.size + step.spread) * scale * 3, palette.edge, 0.4 * smooth(0, 120, ms) * smooth(step.lasts, step.lasts - 250, ms));
      for (const { bornAt, size, sway, variant, ...root } of tongues) {
        const share = (ms - bornAt) / lives;
        if (share <= 0 || share >= 1) continue;
        const grown = 0.45 + 0.65 * Math.sin(Math.PI * Math.min(1, share * 1.15) ** 0.7);
        drawTongue(ctx, { x: root.x, y: root.y - size * 0.25 * share, angle: root.angle + Math.sin(ms / 85 + sway) * 0.2, size: widenThin(ctx, size, 13) * grown, variant: variant + Math.floor(share * 4), alpha: smooth(0, 0.14, share) * smooth(1, 0.55, share) }, step.burns, palette);
      }
    },
  };
}
