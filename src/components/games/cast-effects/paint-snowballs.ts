import { measure, scatterField, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findFlightMs } from "@/rules/world3d/spells/effect-timing";
import { drawShade, findSprite, mix, smooth, stampSprite } from "./effect-brushes";
import { easeOut, findHand, listMarks, widenThin, type Painting, type StepPainter } from "./painting";

const FEWEST_BALLS = 8;
const VOLLEY_MS = 420;
const BURST_MS = 380;
const CRUMBS = 7;
const SNOW = ["#8fb2d0", "#dcebf7", "#ffffff"];

/// Жменя сніжок урозсип: кожна летить своєю дугою, розбивається на грудки й лишає сніг там, де впала.
export const paintSnowballs: StepPainter<"flight"> = (step, show, seed) => {
  if (!show.source) return [];
  const random = createRandom(seed), hand = findHand(show, show.source), marks = listMarks(show, step.when), count = step.balls ?? FEWEST_BALLS;
  const onBodies = marks.flatMap((mark) => [0, 1].map(() => { const angle = random() * Math.PI * 2; return { x: mark.x + Math.cos(angle) * mark.radius * 0.85, y: mark.y + Math.sin(angle) * mark.radius * 0.85 }; }));
  const onGround = show.field ? scatterField(show.field, Math.max(0, count - onBodies.length), random, 0.3) : [];
  return [...onBodies, ...onGround].map((goal): Painting => {
    const flightMs = findFlightMs(step, measure(hand, goal)), size = step.width * (0.9 + random() * 0.6), lifts = Math.min(1.6, measure(hand, goal) * 0.2) * (0.6 + random() * 0.6), turn = random() * Math.PI * 2, variant = Math.floor(random() * 4);
    return { layer: "air", startsAt: Math.max(0, show.schedule.impact - flightMs + random() * VOLLEY_MS), lasts: flightMs + step.tailMs, paint: (ctx, ms) => (ms < flightMs ? drawBall(ctx, hand, goal, ms / flightMs, { size, lifts, turn }) : drawSplat(ctx, goal, ms - flightMs, step.tailMs, { size, turn, variant })) };
  });
};

function drawBall(ctx: CanvasRenderingContext2D, from: Spot, to: Spot, share: number, { size, lifts, turn }: { size: number; lifts: number; turn: number }): void {
  const at = (along: number): Spot => ({ x: mix(from.x, to.x, along), y: mix(from.y, to.y, along) - Math.sin(along * Math.PI) * lifts }), spot = at(share), wide = widenThin(ctx, size, 7);
  drawShade(ctx, { x: mix(from.x, to.x, share), y: mix(from.y, to.y, share) }, wide * 1.8, "#000000", 0.4);
  for (const back of [0.05, 0.1, 0.16]) if (share > back) stampSprite(ctx, findSprite("mist", back * 100, SNOW), { ...at(share - back), size: wide * (1.5 - back * 3), alpha: 0.5 - back * 2 });
  stampSprite(ctx, findSprite("blot", 1, ["#7f9fbe", "#7f9fbe"]), { x: spot.x + wide * 0.07, y: spot.y + wide * 0.1, size: wide * 1.32, angle: turn + share * 9 });
  stampSprite(ctx, findSprite("blot", 1, ["#e9f3fb", "#ffffff"]), { x: spot.x - wide * 0.05, y: spot.y - wide * 0.07, size: wide * 1.12, angle: turn + share * 9 });
}

function drawSplat(ctx: CanvasRenderingContext2D, spot: Spot, ms: number, lasts: number, { size, turn, variant }: { size: number; turn: number; variant: number }): void {
  const burst = ms / BURST_MS, kept = smooth(lasts, lasts * 0.55, ms), wide = widenThin(ctx, size, 7);
  stampSprite(ctx, findSprite("blot", variant, ["#7f9fbe", "#7f9fbe"]), { x: spot.x + wide * 0.05, y: spot.y + wide * 0.1, size: wide * 2.3, angle: turn, alpha: 0.5 * kept });
  stampSprite(ctx, findSprite("blot", variant, ["#dbe9f5", "#ffffff"]), { ...spot, size: wide * mix(1.4, 2.2, easeOut(burst * 2)) * mix(0.7, 1, kept), angle: turn, alpha: 0.92 * kept });
  if (burst >= 1) return;
  stampSprite(ctx, findSprite("mist", variant, SNOW), { ...spot, size: wide * (1.6 + burst * 3), angle: turn, alpha: 0.7 * (1 - burst) });
  for (let crumb = 0; crumb < CRUMBS; crumb++) {
    const angle = turn + crumb * 2.4, far = wide * (0.5 + crumb % 3 * 0.5 + 0.4) * easeOut(burst);
    stampSprite(ctx, findSprite("blot", crumb, ["#dbe9f5", "#ffffff"]), { x: spot.x + Math.cos(angle) * far, y: spot.y + Math.sin(angle) * far - Math.sin(burst * Math.PI) * wide * 0.7, size: wide * (0.28 + crumb % 2 * 0.16), alpha: 1 - burst ** 2 });
  }
}
