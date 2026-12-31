import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawLeaf } from "./chips";
import { LIFT } from "./draw-solid";
import { findSprite, mix, mixColors, smooth, stampSprite } from "./effect-brushes";
import { seatOnFunnel } from "./paint-volumes";
import { easeOut, fadeInOut, findAnchors, widenThin, type StepOf, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2;
const TOUCH_METERS = 0.9;
/// Тіла йдуть одним шляхом на кожен колір, тож їх може бути багато; листок має власні грані.
const MOST_BODIES: Record<StepOf<"swarm">["form"], number> = { insect: 460, leaf: 110, debris: 190 };
const SCREEN_LEAST: Record<StepOf<"swarm">["form"], number> = { insect: 3.4, leaf: 9, debris: 2.6 };
const DEBRIS_SIZES = [0.6, 1, 1.7];
const CLOTS_PER_WHIRL = 9;

interface Body extends Spot { height: number; angle: number }

/// Рій згори — темна жива маса: спершу суцільна завіса над усією зоною, тоді її рвуть вихори, а тінь повзе землею.
export const paintSwarms: StepPainter<"swarm"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const random = createRandom(seed + anchor.index), { palette } = show.presentation, { field } = show, reach = step.meters ?? (field ? (field.shape === "circle" ? field.meters : field.meters / 2) : TOUCH_METERS);
  const bodies = Array.from({ length: Math.min(MOST_BODIES[step.form], step.amount) }, (_, index) => ({ whirl: index % step.whirls, isLoose: index % 5 === 4, turn: random() * FULL_TURN, far: Math.sqrt(random()), level: random(), speed: 0.7 + random() * 0.8, late: random(), sway: random() * 9 }));
  const seatWhirl = (whirl: number, ms: number): Spot & { reach: number } => {
    const turn = whirl / step.whirls * FULL_TURN + ms / 5200, away = step.whirls === 1 ? 0 : reach * 0.52;
    return { x: anchor.x + Math.cos(turn) * away, y: anchor.y + Math.sin(turn) * away, reach: step.whirls === 1 ? reach : reach * 0.46 };
  };
  const placeBody = ({ whirl, isLoose, turn, far, level, speed, late, sway }: (typeof bodies)[number], ms: number): Body => {
    const height = 0.25 + level * step.height + Math.sin(ms / 210 + sway) * 0.12;
    if (step.course === "funnel") {
      const share = Math.min(1, level * 0.92 + 0.08), thrown = smooth(step.lasts * 0.72, step.lasts, ms), risen = easeOut(ms / step.opensMs);
      const { x, y, angle } = seatOnFunnel({ centre: anchor, reach: reach * mix(0.4, 1, risen) * (0.82 + far * 0.4 + thrown * 0.7), tall: step.height * risen, lean: step.lean ?? 0 }, share, turn + sway, ms * (0.85 + speed * 0.15));
      return { x, y, height: 0.3 + share * 0.6, angle: angle + Math.PI / 2 };
    }
    if (step.course === "pass") {
      const share = smooth(0, 1, (ms / step.lasts - late * 0.45) / 0.55), along = mix(-1.5, 1.7, share) * reach, aside = (far * 2 - 1) * reach + Math.sin(share * 5 + sway) * reach * 0.35, [cos, sin] = [Math.cos(show.towards), Math.sin(show.towards)];
      return { x: anchor.x + cos * along - sin * aside, y: anchor.y + sin * along + cos * aside, height, angle: show.towards + Math.cos(share * 5 + sway) * 0.6 };
    }
    const angle = turn + ms / 1000 * speed * (isLoose ? 0.6 : 2.4), spread = smooth(0, step.opensMs, ms), wobble = 1 + Math.sin(ms / 170 + sway) * 0.08;
    const loose = { x: anchor.x + Math.cos(angle) * far * reach * spread, y: anchor.y + Math.sin(angle) * far * reach * spread }, home = seatWhirl(whirl, ms), pulled = isLoose ? 0 : smooth(step.opensMs * 0.7, step.opensMs * 1.9, ms);
    return { x: mix(loose.x, home.x + Math.cos(angle) * far * home.reach * wobble, pulled), y: mix(loose.y, home.y + Math.sin(angle) * far * home.reach * wobble, pulled), height, angle: angle + Math.PI / 2 + Math.sin(ms / 90 + sway) * 0.5 };
  };
  const [tint, trim] = [palette[step.tint], palette[step.trim]], murk = [mixColors(tint, "#080604", 0.7), mixColors(tint, "#080604", 0.45), tint];
  return {
    layer: "air", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const alpha = fadeInOut(ms, step.lasts, Math.min(300, step.opensMs * 0.5), 700), long = widenThin(ctx, step.size * 1.5, SCREEN_LEAST[step.form]), placed = bodies.map((body) => placeBody(body, ms));
      ctx.save();
      ctx.globalAlpha *= alpha;
      if (step.course === "whirl" && step.form === "insect") for (let clot = 0; clot < CLOTS_PER_WHIRL * step.whirls; clot++) {
        const home = seatWhirl(clot % step.whirls, ms), turn = clot * 2.4 + ms / 1000 * 1.9, far = home.reach * (0.25 + (clot % 4) * 0.2);
        stampSprite(ctx, findSprite("smoke", clot, murk), { x: home.x + Math.cos(turn) * far, y: home.y + Math.sin(turn) * far, size: home.reach * 1.05, angle: turn, alpha: 0.42 * smooth(0, step.opensMs, ms) });
      }
      strokeBodies(ctx, placed.map(({ x, y, height, angle }) => ({ x: x + height * 0.42, y: y + height * 0.3, height: 0, angle })), long, long * 0.5, "#000000", 0.22);
      if (step.form === "leaf") placed.forEach((body, index) => drawLeaf(ctx, { x: body.x, y: body.y - body.height * LIFT * 0.5, angle: body.angle + ms / 260 + index }, long * mix(0.55, 1, Math.abs(Math.sin(ms / 190 + index))), { core: trim, body: trim, edge: tint, dark: palette.dark }, 1));
      else if (step.form === "debris") drawDebris(ctx, placed, long, ms, tint, trim);
      else {
        strokeBodies(ctx, placed, long * 1.25, long * 0.62, mixColors(tint, "#050302", 0.72), 1);
        strokeBodies(ctx, placed, long * 0.75, long * 0.3, tint, 0.9);
        /// Крильця миготять: кожної миті світло ловить інша частина рою.
        strokeBodies(ctx, placed.filter((_, index) => Math.sin(ms / 28 + index * 2.1) > 0.35), long * 0.55, long * 0.85, trim, 0.55, Math.PI / 2);
      }
      ctx.restore();
    },
  };
});

/// Уламки й пил різного розміру перекидаються в польоті: ребром тонкі, пласом широкі.
const CHUNK: readonly (readonly [along: number, across: number])[] = [[-0.5, -0.1], [-0.18, -0.5], [0.34, -0.36], [0.5, 0.14], [0.06, 0.5], [-0.38, 0.28]];
const CHUNK_FACET = CHUNK.slice(0, 4);

/// Уламки й пил різного розміру перекидаються в польоті: гострі грудки, бо круглі риски читалися конфеті.
function drawDebris(ctx: CanvasRenderingContext2D, placed: readonly Body[], long: number, ms: number, tint: string, trim: string): void {
  const tumbled = placed.map((body, index) => ({ ...body, angle: body.angle + Math.sin(ms / 160 + index * 1.7) * 1.2 }));
  DEBRIS_SIZES.forEach((size, kind) => {
    const sized = tumbled.filter((_, index) => (index % 7 < 4 ? 0 : index % 7 < 6 ? 1 : 2) === kind), wide = long * size * (0.5 + kind * 0.08);
    fillChunks(ctx, sized, CHUNK, long * size * 0.8, wide, mixColors(tint, "#050302", 0.7));
    fillChunks(ctx, sized, CHUNK, long * size * 0.62, wide * 0.72, tint);
    fillChunks(ctx, sized, CHUNK_FACET, long * size * 0.55, wide * 0.6, trim);
  });
}

function fillChunks(ctx: CanvasRenderingContext2D, bodies: readonly Body[], corners: typeof CHUNK, long: number, wide: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  bodies.forEach(({ x, y, height, angle }, index) => {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)], up = y - height * LIFT * 0.5;
    corners.forEach(([along, across], corner) => {
      const jag = 0.7 + ((index * 7 + corner * 3) % 5) * 0.15, a = along * long * jag, b = across * wide * jag;
      ctx[corner ? "lineTo" : "moveTo"](x + a * cos - b * sin, up + a * sin + b * cos);
    });
    ctx.closePath();
  });
  ctx.fill();
}

function strokeBodies(ctx: CanvasRenderingContext2D, bodies: readonly Body[], long: number, wide: number, color: string, alpha: number, turn = 0): void {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = wide;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const { x, y, height, angle } of bodies) {
    const [cos, sin] = [Math.cos(angle + turn) * long / 2, Math.sin(angle + turn) * long / 2], up = y - height * LIFT * 0.5;
    ctx.moveTo(x - cos, up - sin);
    ctx.lineTo(x + cos, up + sin);
  }
  ctx.stroke();
  ctx.restore();
}
