import type { ShownToken, Spot } from "@/rules/cast-show";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, tracePath, type EffectPalette } from "./effect-brushes";
import { carveShade, moldFigure } from "./molded";
import { easeOut, findAnchors, findBodyScale, widenThin, type StepOf, type StepPainter } from "./painting";

type DoubleStep = StepOf<"double">;
type Copy = Spot & { radius: number; wide: number; alpha: number };

const FULL_TURN = Math.PI * 2;
const CLOSES_SHARE = 0.18;
const APPEARS_MS = 350;
/// Скільки двійник проходить від дзеркала і доки воно ще стоїть.
const STEP_OUT = 0.45;
const PANE_SHARE = 1.5;

/// Копія тієї самої фігури, з її власним портретом: тінь, двійник, привид. Лежить під фігурами, щоб нікого не сховати.
export const paintDoubles: StepPainter<"double"> = (step, show) => {
  const center = show.field?.centre ?? show.aim;
  return findAnchors({ ...step, place: step.place === "center" ? "source" : step.place }, show).map((anchor) => {
    const { palette } = show.presentation, scale = findBodyScale(anchor), seat = step.place === "center" ? center : anchor;
    const away = show.source && show.source.key !== anchor.key ? Math.atan2(anchor.y - show.source.y, anchor.x - show.source.x) : -Math.PI / 2;
    const shifts = Array.from({ length: step.count }, (_, index) => turnShift(step.shift, index, step.count)), drawCopy = copyToken(anchor);
    return {
      layer: step.motion === "resize" || step.motion === "rise" ? "top" as const : "ground" as const, startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx, ms) => {
        const { grown, shown } = findProgress(step, ms);
        for (const [index, [aside, ahead]] of shifts.entries()) {
          if (findSpirit(step) === "ancestor") {
            const back = anchor.radius * mix(0.5, 1.15, grown);
            drawTwin(ctx, drawCopy, { x: anchor.x + Math.cos(show.towards + Math.PI) * back * 0.5, y: anchor.y - back, radius: anchor.radius * Math.max(1.2, step.size) * mix(0.7, 1, grown), wide: 1, alpha: shown, trail: { x: 0, y: 1 } }, ms, step, palette);
            continue;
          }
          if (step.motion === "resize") {
            drawResized(ctx, drawCopy, anchor, step, grown, palette);
            continue;
          }
          if (step.motion === "rise") {
            drawRising(ctx, drawCopy, anchor, grown, shown, palette);
            continue;
          }
          if (isShadowOnGround(step)) {
            drawLoom(ctx, anchor, away + roam(step, index, ms), grown, shown, ms, step, palette);
            continue;
          }
          const place = placeCopy(seat, show.towards, [aside * scale, ahead * scale], step.motion, grown);
          if (step.motion === "slice") drawPane(ctx, placeCopy(seat, show.towards, [aside * scale, ahead * scale], "slice", 0), anchor.radius, ms, step, palette);
          drawTwin(ctx, drawCopy, { ...place, radius: anchor.radius * step.size, wide: step.motion === "slice" ? mix(0.04, 1, smooth(0.15, 1, grown)) : 1, alpha: shown * (step.motion === "slice" ? smooth(0, 0.08, grown) : 1), trail: findTrail(seat, place) }, ms, step, palette);
        }
      },
    };
  });
};

const isShadowOnGround = ({ motion }: Pick<DoubleStep, "motion">) => motion === "loom" || motion === "stand" || motion === "lie";

/// Тінь, що сіпається сама, без тіла: завмирає й рвучко перекидається на інший бік.
const roam = ({ roams = 0, count }: DoubleStep, index: number, ms: number) => roams * (Math.sin(ms / 210 + index * 2.1) ** 3 + Math.sin(ms / 530 + index) * 0.4) + (roams ? (index - (count - 1) / 2) * 0.8 : 0);

/// Сам жетон росте чи меншає; під меншим лишається його попереднє місце, притінене.
function drawResized(ctx: CanvasRenderingContext2D, drawCopy: ReturnType<typeof copyToken>, { x, y, radius }: ShownToken, { size }: DoubleStep, grown: number, palette: EffectPalette): void {
  const reach = radius * mix(1, size, grown);
  if (size < 1) {
    const hollow = ctx.createRadialGradient(x, y, 0, x, y, radius * 1.35), hides = smooth(0, 0.25, grown);
    for (const [at, alpha] of [[0, 1], [0.7, 1], [0.8, 0.75], [1, 0]]) hollow.addColorStop(at, `rgba(24, 21, 15, ${alpha})`);
    ctx.save();
    ctx.globalAlpha *= hides;
    ctx.fillStyle = hollow;
    ctx.fillRect(x - radius * 1.4, y - radius * 1.4, radius * 2.8, radius * 2.8);
    ctx.restore();
  }
  drawShade(ctx, { x: x + reach * 0.16, y: y + reach * 0.2 }, reach * 2.5, "#000000", 0.5 * grown);
  ctx.save();
  ctx.translate(x, y);
  drawCopy(ctx, reach, palette);
  ctx.restore();
}

/// Згори лежачий — блідий жетон, повернутий набік; підводячись, він обертається на місце й набуває кольору.
function drawRising(ctx: CanvasRenderingContext2D, drawCopy: DrawCopy, { x, y, radius }: ShownToken, grown: number, shown: number, palette: EffectPalette): void {
  const lifted = smooth(0.45, 1, grown), reach = radius * (1 + 0.25 * Math.sin(lifted * Math.PI));
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= shown;
  drawShade(ctx, { x: reach * 0.12, y: reach * 0.16 }, reach * 2.7, "#000000", 0.55);
  drawGlow(ctx, { x: 0, y: 0 }, radius * 3.6, palette.body, 0.3 + 0.5 * Math.sin(lifted * Math.PI));
  ctx.rotate((lifted - 1) * (Math.PI / 2));
  drawCopy(ctx, reach, palette);
  ctx.beginPath();
  ctx.arc(0, 0, reach, 0, FULL_TURN);
  ctx.fillStyle = "#1a2226";
  ctx.globalAlpha *= 0.62 * (1 - lifted);
  ctx.fill();
  ctx.restore();
}

/// Решта двійників стають дугою за спиною, останній — навпроти першого.
export function turnShift([side, ahead]: DoubleStep["shift"], index: number, count: number): [side: number, ahead: number] {
  if (!index) return [side, ahead];
  const reach = Math.hypot(side, ahead), first = Math.atan2(ahead, side), turn = first + (-Math.PI - 2 * first) * index / (count - 1);
  return [Math.cos(turn) * reach, Math.sin(turn) * reach];
}

/// Справжній одяг не тане, тож суцільний двійник зникає тим самим рухом назад.
function findProgress({ look, opensMs, motion, lasts }: DoubleStep, ms: number): { grown: number; shown: number } {
  const closing = smooth(0, CLOSES_SHARE, 1 - ms / lasts), opened = smooth(0, 1, ms / opensMs);
  return look === "solid" && motion !== "join" && motion !== "rise" ? { grown: Math.min(opened, closing), shown: 1 } : { grown: opened, shown: smooth(0, APPEARS_MS, ms) * closing };
}

/// Слід тягнеться туди, звідки привид вийшов.
function findTrail(seat: Spot, place: Spot): Spot {
  const [x, y] = [seat.x - place.x, seat.y - place.y], far = Math.hypot(x, y);
  return far < 0.05 ? { x: 0, y: 1 } : { x: x / far, y: y / far };
}

function placeCopy({ x, y }: Spot, facing: number, [aside, ahead]: readonly [number, number], motion: DoubleStep["motion"], grown: number): Spot {
  const far = motion === "split" ? grown : motion === "join" ? 1 - grown : 1, forward = ahead * far + (motion === "slice" ? (grown - 1) * STEP_OUT : 0), side = aside * far;
  return { x: x + Math.cos(facing) * forward - Math.sin(facing) * side, y: y + Math.sin(facing) * forward + Math.cos(facing) * side };
}

export type DrawCopy = (ctx: CanvasRenderingContext2D, radius: number, palette: EffectPalette) => void;

/// Портрет беремо з самої мапи, коли він уже завантажений; без нього — темний жетон з літерою, як і в справжньої фігури.
export function copyToken({ findFace }: ShownToken): DrawCopy {
  const face = findFace?.() ?? { picture: null, isRound: true, name: "" };
  return (ctx, radius, palette) => {
    const { picture, isRound, name } = face;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, FULL_TURN);
    if (isRound) {
      ctx.fillStyle = "#0f172a";
      ctx.fill();
      ctx.save();
      ctx.clip();
    }
    if (picture) {
      const { naturalWidth: wide, naturalHeight: tall } = picture, fit = isRound ? Math.max(1 / wide, 1 / tall) : Math.min(1 / wide, 1 / tall);
      ctx.drawImage(picture, -wide * fit * radius, -tall * fit * radius, wide * fit * radius * 2, tall * fit * radius * 2);
    } else if (name) {
      ctx.fillStyle = "#e2e8f0";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.scale(radius / 50, radius / 50);
      ctx.font = "38px Georgia, serif";
      ctx.fillText(name.slice(0, 1).toUpperCase(), 0, 2);
    }
    if (isRound) {
      ctx.restore();
      ctx.lineWidth = radius * 0.07;
      ctx.strokeStyle = palette.core;
      ctx.stroke();
    }
    ctx.restore();
  };
}

const TWIN_ALPHA: Record<DoubleStep["look"], number> = { solid: 1, shadow: 0.85, ghost: 0.55 };

type Spirit = NonNullable<DoubleStep["spirit"]>;
const findSpirit = ({ look, motion, spirit }: DoubleStep): Spirit | null => (look === "ghost" ? spirit ?? (isShadowOnGround({ motion }) ? "ancestor" : "soul") : null);

/// Що оточує привида: душа тягне за собою важкий дим, відлуння — змазані копії, предка огортає тепле світло.
const SPIRITS: Record<Spirit, (ctx: CanvasRenderingContext2D, drawCopy: DrawCopy, copy: Copy & { trail: Spot }, ms: number, palette: EffectPalette) => void> = {
  soul: (ctx, _, { radius, trail }, ms, { dark, edge, body, core }) => {
    for (let wisp = 0; wisp < 9; wisp++) {
      const late = (ms / 1700 + wisp * 0.37) % 1, side = Math.sin(wisp * 2.3) * radius * 0.6, far = radius * (0.2 + late * 1.7);
      stampSprite(ctx, findSprite("smoke", wisp, wisp % 3 ? [mixColors(dark, edge, 0.4), edge, body] : [edge, body, core]), { x: trail.x * far - trail.y * side, y: trail.y * far + trail.x * side, size: radius * (1.1 + late * 0.7), angle: wisp + ms / 1500, alpha: 0.6 * Math.sin(late * Math.PI) });
    }
  },
  echo: (ctx, drawCopy, { radius, trail }, ms, palette) => {
    for (let copy = 5; copy > 0; copy--) {
      const far = radius * copy * (0.3 + 0.05 * Math.sin(ms / 260));
      ctx.save();
      ctx.translate(trail.x * far, trail.y * far);
      ctx.globalAlpha *= 0.34 * (1 - copy / 6.5);
      drawCopy(ctx, radius * (1 - copy * 0.035), palette);
      ctx.restore();
    }
  },
  ancestor: (ctx, _, { radius }, ms, { edge, body, core }) => {
    drawGlow(ctx, { x: 0, y: 0 }, radius * 4.4, edge, 0.5);
    for (let wisp = 0; wisp < 8; wisp++) {
      const turn = wisp * 2.4 + ms / 2600, breath = 0.85 + 0.15 * Math.sin(ms / 500 + wisp);
      stampSprite(ctx, findSprite("mist", wisp, [edge, body, core]), { x: Math.cos(turn) * radius * 0.85, y: Math.sin(turn) * radius * 0.85, size: radius * 1.5 * breath, stretch: 0.7, angle: turn, alpha: 0.5 });
    }
  },
};

const SPIRIT_ALPHA: Record<Spirit, number> = { soul: 0.55, echo: 0.62, ancestor: 0.8 };

function drawTwin(ctx: CanvasRenderingContext2D, drawCopy: DrawCopy, copy: Copy & { trail: Spot }, ms: number, step: DoubleStep, palette: EffectPalette): void {
  const { x, y, radius, wide, alpha } = copy, { look, glow } = step, spirit = findSpirit(step);
  if (alpha <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= alpha;
  drawShade(ctx, { x: radius * 0.1, y: radius * 0.18 }, radius * 2.7 * Math.max(0.4, wide), "#000000", 0.55);
  if (look !== "solid") drawGlow(ctx, { x: 0, y: 0 }, radius * 3, palette.body, 0.35 + glow * 0.4);
  if (spirit) SPIRITS[spirit](ctx, drawCopy, copy, ms, palette);
  ctx.scale(wide, 1);
  ctx.save();
  ctx.globalAlpha *= spirit ? SPIRIT_ALPHA[spirit] : TWIN_ALPHA[look];
  drawCopy(ctx, radius, palette);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, FULL_TURN);
  ctx.clip();
  if (look === "shadow") {
    ctx.fillStyle = palette.dark;
    ctx.globalAlpha *= 0.72;
    ctx.fill();
  }
  /// Відблиск скла перебігає всіма двійниками тієї самої миті.
  const sweep = (ms / 1300 % 1) * 3.4 - 1.7;
  stampSprite(ctx, findSprite("glow", 0, [palette.core, palette.core]), { x: sweep * radius, y: 0, size: radius * 2.8, stretch: 0.22, angle: -1.15, alpha: 0.5, isGlow: true });
  ctx.restore();
}

/// Дзеркальний зріз згори — вузька грань скла: спалахує, випускає двійника й сходиться.
function drawPane(ctx: CanvasRenderingContext2D, { x, y }: Spot, radius: number, ms: number, { opensMs, size }: DoubleStep, { core, body, edge, dark }: EffectPalette): void {
  const shown = smooth(0, 160, ms) * smooth(opensMs * PANE_SHARE, opensMs * 0.95, ms), tall = radius * size * 1.45 * easeOut(ms / 260), wide = radius * 0.62;
  if (shown <= 0) return;
  const glass: Spot[] = [{ x: -wide, y: -tall * 0.82 }, { x: wide * 0.55, y: -tall }, { x: wide, y: tall * 0.8 }, { x: -wide * 0.6, y: tall }];
  const strokePart = (from: number, to: number, color: string, meters: number, px: number) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = widenThin(ctx, meters, px);
    ctx.beginPath();
    tracePath(ctx, [...glass, glass[0]].slice(from, to));
    ctx.stroke();
  };
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= shown;
  drawGlow(ctx, { x: 0, y: 0 }, tall * 3, edge, 0.5);
  const sheen = ctx.createLinearGradient(-wide, -tall, wide, tall);
  for (const [stop, color, alpha] of [[0, body, "cc"], [0.35, dark, "99"], [0.48, core, "f2"], [0.56, body, "99"], [1, dark, "b3"]] as const) sheen.addColorStop(stop, `${color}${alpha}`);
  ctx.fillStyle = sheen;
  ctx.beginPath();
  tracePath(ctx, glass);
  ctx.closePath();
  ctx.fill();
  strokePart(0, 5, mixColors(edge, dark, 0.4), 0.09, 3);
  strokePart(0, 5, core, 0.035, 1.3);
  ctx.restore();
}

const WISPS = 9;

/// Тінь виростає з-за спини фігури геть від того, хто її налякав: чимдалі, тим більша, з піднятими пазурами.
function drawLoom(ctx: CanvasRenderingContext2D, { x, y, radius }: ShownToken, away: number, grown: number, shown: number, ms: number, { size, motion, glow }: DoubleStep, { core, body, edge, dark }: EffectPalette): void {
  const tall = radius * 2 * size * mix(0.55, 1.15, grown), flat = motion === "lie" ? 1 : mix(0.45, 1, grown), sway = Math.sin(ms / 380) * 0.05, matter = [mixColors(dark, "#000000", 0.5), dark, mixColors(dark, edge, 0.6)];
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha *= shown;
  ctx.rotate(away + Math.PI / 2 + sway);
  const middle = { x: 0, y: -tall * flat * 0.46 };
  drawShade(ctx, middle, tall * 1.5, dark, 0.6);
  drawGlow(ctx, middle, tall * 1.35, body, 0.12 + glow * 0.35);
  for (let wisp = 0; wisp < WISPS; wisp++) {
    const side = wisp / (WISPS - 1) * 2 - 1, drift = (ms / 1500 + wisp * 0.37) % 1;
    stampSprite(ctx, findSprite("smoke", wisp, matter), { x: side * tall * 0.38, y: -tall * flat * mix(0.12, 0.85 - Math.abs(side) * 0.3, drift), size: tall * 0.42, angle: wisp + ms / 1400, alpha: 0.5 * Math.sin(drift * Math.PI) });
  }
  ctx.translate(0, -tall * flat * 0.48);
  ctx.scale(1 + Math.sin(ms / 300) * 0.03, flat);
  stampSprite(ctx, moldFigure({ name: "shade", carve: carveShade, colors: [mixColors(dark, "#000000", 0.65), dark, mixColors(edge, dark, 0.35), core], heart: 0.86 }), { x: 0, y: 0, size: tall * 1.12, alpha: 0.95 });
  ctx.restore();
}
