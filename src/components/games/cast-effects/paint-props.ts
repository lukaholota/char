import type { ShownToken, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findPlateShare, listPlates } from "@/rules/world3d/spells/plate-sets";
import { listPropPieces, posePiece } from "@/rules/world3d/spells/prop-forms";
import { drawSolid, LIFT } from "./draw-solid";
import { drawGlow, mix, smooth, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, findAnchors, findBodyLayer, findBodyScale, findHeldAngle, type StepOf, type StepPainter } from "./painting";

type PropStep = StepOf<"prop">;
type Fading = Pick<PropStep, "ends" | "opensMs" | "lasts">;

/// Де річ видно на фігурі (у радіусах фігури вгору мапою) і як високо вона насправді: від цього залежить, куди падає тінь.
const STANDS: Record<PropStep["stands"], { shown: number; height: number }> = {
  ground: { shown: 0, height: 0.05 }, body: { shown: 0, height: 0.9 }, chest: { shown: 0.05, height: 1.2 }, palm: { shown: 0, height: 1.1 }, wrist: { shown: 0, height: 1 },
  face: { shown: 0.25, height: 1.55 }, brow: { shown: 0.72, height: 1.7 }, overhead: { shown: 1.35, height: 2.3 }, behind: { shown: 1.9, height: 1.1 },
};
const HOOP_SHARE = 2.3;
const HOOP_LIFT = 0.35;
const THROWN_SIZE = 0.65;
const BREAKS_MS = 560;
const MELTS_MS = 450;

/// Річ за спиною лежить під фігурою, щоб не закрити її.
export const paintProps: StepPainter<"prop"> = (step, show, seed) => findAnchors(step.stands === "palm" || step.stands === "wrist" ? { ...step, place: step.place === "source" ? "hand" : step.place } : step, show).map((anchor) => {
  const { palette } = show.presentation, scale = anchor.key === AIM_KEY ? 1.2 : findBodyScale(anchor), stand = STANDS[step.stands], pieces = turnRing(listPropPieces(step.count, step.isCrossed ?? false, createRandom(seed + anchor.index * 17)), step.turn);
  /// Обруч на тілі згори обіймає фігуру, а не лежить на її обличчі.
  const isHoop = step.form === "ring" && step.stands === "body" && step.radius === 0 && anchor.key !== AIM_KEY, fit = isHoop ? Math.max(1, anchor.radius * HOOP_SHARE / (step.size * scale)) : 1;
  const course = { motion: step.motion, points: step.points, radius: step.radius, tall: step.tall, size: step.size, turns: step.turns, opens: step.opensMs / 1000, lasts: step.lasts / 1000 };
  const isHeld = step.stands === "wrist" && step.points === "in" && step.radius === 0;
  /// Лице стоячої речі дивиться на глядача, а те, що вказує шлях, — уздовж пострілу.
  const facing = step.count === 1 && (step.points === "along" || step.points === "out") ? Math.PI / 2 - show.towards : isHeld ? -Math.PI / 2 - findHeldAngle(show) : 0;
  const style = { form: step.form, matter: step.matter, tint: palette[step.tint], trim: palette[step.trim], core: palette.core };
  /// Кинуті кістки лягають врізнобій; речі, що сиплються чи стоять колом, світяться кожна окремо, інакше спільне світло зливалося в одну кулю.
  const isThrown = step.matter === "bone" && pieces.length > 3, isSpread = step.radius > (step.motion === "fall" ? 0 : step.size), random = createRandom(seed + 41), strewn = pieces.map(() => (isThrown ? { far: 0.35 + random(), veer: (random() - 0.5) * 1.3, yaw: (random() - 0.5) * Math.PI * 1.6 } : { far: 1, veer: 0, yaw: 0 }));
  return {
    layer: step.stands === "behind" ? "ground" : findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const { alpha, broken } = findPresence(step, ms), seat = { x: anchor.x, y: anchor.y - stand.shown * anchor.radius }, size = step.size * scale * fit * (isThrown ? THROWN_SIZE : 1), height = stand.height + (step.lift ?? 0) * (isHoop ? HOOP_LIFT : 1);
      const shine = 0.5 * (step.glow ?? 0) * alpha * (1 - broken);
      if (shine && !isSpread) drawGlow(ctx, seat, size * 1.7 + step.radius * scale * 2, palette[step.tint], shine);
      const posed = pieces.map((piece, index) => {
        const pose = posePiece(course, piece, ms / 1000);
        const { far, veer, yaw } = strewn[index], [cos, sin] = [Math.cos(veer) * far, Math.sin(veer) * far];
        return { ...pose, side: pose.side * cos - pose.ahead * sin, ahead: pose.side * sin + pose.ahead * cos, yaw: pose.yaw + yaw };
      }).sort((left, right) => left.ahead + left.up - right.ahead - right.up);
      if (shine && isSpread) for (const { side, up, ahead } of posed) drawGlow(ctx, { x: seat.x + side * scale, y: seat.y + ahead * scale - up * LIFT * scale }, step.motion === "fall" ? size * 1.8 : Math.max(size * 1.8, Math.min(1.4, step.radius * scale)), palette[step.tint], shine);
      for (const { side, up, ahead, yaw, pitch, roll, scale: grown } of posed) drawSolid(ctx, style, {
        x: seat.x + side * scale, y: seat.y + ahead * scale, height: Math.max(0, height + up * scale), datum: stand.height, yaw: yaw + facing, pitch, roll, size: [size * grown, size * grown, size * grown], alpha, broken,
      });
    },
  };
});

/// Глядач мапи стоїть на півдні, тож кут від нього — це й кут на мапі.
const turnRing = (pieces: ReturnType<typeof listPropPieces>, turn: number | undefined) => (turn === undefined ? pieces : pieces.map((piece) => ({ ...piece, angle: piece.angle + turn - pieces[0].angle })));

function findPresence({ ends, opensMs, lasts }: Fading, ms: number): { alpha: number; broken: number } {
  const shown = smooth(0, Math.max(90, Math.min(260, opensMs * 0.5)), ms);
  return ends === "break" ? { alpha: shown, broken: Math.min(1, Math.max(0, (ms - lasts + BREAKS_MS) / BREAKS_MS)) } : { alpha: shown * smooth(lasts, lasts - MELTS_MS, ms), broken: 0 };
}

const BODY_METERS = 1.8;
const JOINT_ASIDE = 0.17;
/// Груди лежать трохи нижче середини портрета, щоб обличчя лишалося видним.
const PORTRAIT_HEIGHT = 1.5;
const FLIES_FROM_METERS = 0.85;

/// Накладки злітаються ззовні й одна за одною стають довкола фігури, лишаючи обличчя відкритим.
export const paintPlates: StepPainter<"plates"> = (step, show) => findAnchors(step, show).map((anchor) => {
  const { palette } = show.presentation, scale = anchor.radius * 1.75, plates = listPlates(step.set).map((piece, index, { length }) => ({ ...piece, ...(length > 1 ? seatOnRim(piece, index, length, step.matter === "stone") : { seat: seatPlate(piece) }) })).sort((left, right) => left.seat[1] * LIFT + left.seat[2] - right.seat[1] * LIFT - right.seat[2]);
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const { alpha, broken } = findPresence({ ...step, opensMs: 160 }, ms);
      for (const { shape, seat: [aside, up, ahead], turn: [yaw, pitch, roll], size, order } of plates) {
        const share = findPlateShare(step.set, order, ms / 1000, step.opensMs / 1000);
        if (share <= 0) continue;
        const long = Math.hypot(aside, 0.12, ahead), away = (1 - share) * FLIES_FROM_METERS / long, grown = mix(0.45, 1, share) * scale;
        drawPlateGlow(ctx, anchor, step, palette, alpha * share);
        drawSolid(ctx, { form: shape, matter: step.matter, tint: palette[step.tint], trim: palette[step.trim], core: palette.core }, {
          x: anchor.x + aside * (1 + away) * scale, y: anchor.y + ahead * (1 + away) * scale, height: up * scale, datum: PORTRAIT_HEIGHT * scale, yaw, pitch, roll, size: [size[0] * grown, size[1] * grown, size[2] * grown], alpha: alpha * smooth(0, 0.25, share), broken,
        });
      }
    },
  };
});

function seatPlate({ bone, spare, at }: ReturnType<typeof listPlates>[number]): readonly [number, number, number] {
  return [at[0] + (bone.endsWith("_l") ? JOINT_ASIDE : bone.endsWith("_r") ? -JOINT_ASIDE : 0), spare * BODY_METERS, at[2]];
}

const RIM_SHARE = 0.6;
const RIM_PLATE = 0.34;
/// Набір стає по краю портрета, кожна накладка лицем назовні. Усе в частках росту фігури. Дике каміння стає нерівно, кований обладунок — рівно.
function seatOnRim({ size }: ReturnType<typeof listPlates>[number], index: number, length: number, isRough: boolean): { seat: readonly [number, number, number]; turn: readonly [number, number, number]; size: readonly [number, number, number] } {
  const roll = (at: number) => (isRough ? ((index + 1) * at) % 1 - 0.5 : 0);
  const angle = (index + roll(0.618) * 0.9) / length * Math.PI * 2 - Math.PI / 2, grown = RIM_PLATE / Math.max(...size) * (1 + roll(0.382) * 0.9), far = RIM_SHARE * (1 + roll(0.27) * 0.22);
  return { seat: [Math.cos(angle) * far, PORTRAIT_HEIGHT, Math.sin(angle) * far], turn: [Math.atan2(Math.cos(angle), Math.sin(angle)) + roll(0.71) * 0.9, roll(0.43) * 0.7, roll(0.83) * 1.1], size: [size[0] * grown, size[1] * grown, size[2] * grown] };
}

function drawPlateGlow(ctx: CanvasRenderingContext2D, spot: Spot & Pick<ShownToken, "radius">, { glow, tint, set }: StepOf<"plates">, palette: EffectPalette, alpha: number): void {
  if (glow) drawGlow(ctx, spot, spot.radius * 3, palette[tint], glow * alpha * 0.5 / listPlates(set).length);
}
