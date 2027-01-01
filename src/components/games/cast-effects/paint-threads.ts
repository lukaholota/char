import { type CastShow, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawGlow, drawShade, mix, smooth, tracePath, type EffectPalette } from "./effect-brushes";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, findHand, widenThin, type Anchor, type StepOf, type StepPainter } from "./painting";

type ThreadStep = StepOf<"thread">;
interface Strand { points: Spot[]; delay: number }
interface Loom { step: ThreadStep; show: CastShow; anchor: Anchor; random: () => number; anchors: readonly Anchor[] }

const FULL_TURN = Math.PI * 2;
const PARTS = 26;
/// Справжня нитка завтовшки з сантиметр згори щезла б, тож тут вона грубша за постановку в просторі.
const THREAD_SCALE = 2.4;
const THREAD_LEAST_PX = 1.5;
const SNAPS_SHARE = 0.86;
const RING_FLAT = 0.6;

/// Нитки з власним тілом: тінь на землі, кручене волокно й відблиск зверху.
export const paintThreads: StepPainter<"thread"> = (step, show, seed) => {
  const anchors = findAnchors(step, show);
  return anchors.flatMap((anchor) => {
    const random = createRandom(seed + anchor.index * 41), { palette } = show.presentation;
    const layer = step.way === "links" || step.way === "hand" || step.way === "spokes" || step.way === "claws" ? "air" as const : findBodyLayer(anchor);
    if (step.way === "net") return [{ layer, startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx: CanvasRenderingContext2D, ms: number) => drawNet(ctx, anchor, ms, step, palette) }];
    /// Те, що виривається з тіла, росте само й ламається під кінець.
    const isTorn = step.way === "spokes" || step.way === "brow" || step.way === "claws", isBarbed = step.way === "spokes" || step.way === "claws";
    const strands = WAYS[step.way]({ step, show, anchor, random, anchors });
    if (!strands.length) return [];
    return [{
      layer, startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx: CanvasRenderingContext2D, ms: number) => {
        const shown = step.motion === "pull" ? 1 : smooth(step.lasts, step.lasts * 0.84, ms), squeeze = step.motion === "tighten" ? mix(1.7, 1, easeOut(ms / step.opensMs)) : 1;
        strands.forEach((strand, index) => {
          const [from, to] = isTorn ? [0, easeOut((ms - strand.delay * step.opensMs) / (step.way === "spokes" ? 130 : step.opensMs))] : findSpan(step, ms - strand.delay * step.opensMs);
          if (to - from < 0.01) return;
          const swayed = cutLine(strand.points, from, to).map((spot, part) => swayPoint(squeeze === 1 ? spot : { x: mix(anchor.x, spot.x, squeeze), y: mix(anchor.y, spot.y, squeeze) }, part, ms, index));
          const rest = step.snaps || isTorn ? smooth(step.lasts * SNAPS_SHARE, step.lasts, ms) : 0;
          for (const line of rest > 0 ? snapLine(swayed, rest) : [swayed]) (isBarbed ? drawBarb : drawStrand)(ctx, line, step.width, palette, shown, step.glow);
          if (step.pulse) drawPulse(ctx, strand.points, [from, to], ms, index, step, palette, shown);
        });
      },
    }];
  });
};

/// Скільки нитки видно: вона росте від початку або відривається від цілі й уся втягується в долоню.
function findSpan({ motion, opensMs, lasts }: ThreadStep, ms: number): [number, number] {
  const opened = easeOut(ms / opensMs);
  if (motion === "pull") return [1 - opened, 1 - smooth(Math.max(opensMs, lasts * 0.35), lasts * 0.97, ms)];
  return motion === "tighten" ? [0, 1] : [0, opened];
}

function cutLine(points: readonly Spot[], from: number, to: number): Spot[] {
  return Array.from({ length: PARTS + 1 }, (_, part) => readLine(points, mix(from, to, part / PARTS)));
}

function readLine(points: readonly Spot[], share: number): Spot {
  const place = Math.min(1, Math.max(0, share)) * (points.length - 1), index = Math.min(points.length - 2, Math.floor(place)), next = points[index + 1];
  return { x: mix(points[index].x, next.x, place - index), y: mix(points[index].y, next.y, place - index) };
}

const swayPoint = ({ x, y }: Spot, part: number, ms: number, index: number): Spot => {
  const sway = Math.sin(ms / 230 + part * 0.45 + index * 2.1) * 0.025 * Math.sin(part / PARTS * Math.PI);
  return { x: x + sway, y: y + sway };
};

const snapLine = (line: readonly Spot[], share: number): Spot[][] => {
  const kept = Math.max(2, Math.round(line.length / 2 * (1 - share)));
  return [line.slice(0, kept), line.slice(-kept)];
};

function drawStrand(ctx: CanvasRenderingContext2D, line: readonly Spot[], meters: number, { core, body, edge, dark }: EffectPalette, alpha: number, glow: number): void {
  const width = widenThin(ctx, meters * THREAD_SCALE, THREAD_LEAST_PX), base = ctx.globalAlpha * alpha;
  ctx.save();
  for (const [scale, color, strength, shift, isGlow] of [[2.2, "#000000", 0.32, 2.2, false], [7, edge, 0.28 * glow, 0, true], [3, body, 0.4 * glow, 0, true], [1.7, dark, 0.9, 0, false], [1.15, edge, 1, 0, false], [0.75, body, 1, -0.12, false], [0.3, core, 0.95, -0.25, false]] as const) {
    ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
    ctx.globalAlpha = base * strength;
    ctx.strokeStyle = color;
    ctx.lineWidth = width * scale;
    ctx.beginPath();
    tracePath(ctx, line.map(({ x, y }) => ({ x: x + shift * width, y: y + shift * width })));
    ctx.stroke();
  }
  ctx.restore();
}

/// Матове вістря: товсте при тілі, гостре на кінці, з ясним лівим боком.
function drawBarb(ctx: CanvasRenderingContext2D, line: readonly Spot[], meters: number, { body, edge, dark }: EffectPalette, alpha: number): void {
  const [root, tip] = [line[0], line[line.length - 1]], long = Math.hypot(tip.x - root.x, tip.y - root.y) || 1, half = widenThin(ctx, meters * THREAD_SCALE * 3, 3) / 2, aside = { x: -(tip.y - root.y) / long * half, y: (tip.x - root.x) / long * half };
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (const [color, from, to, shift] of [["#000000", -1, 1, half * 0.9], [dark, -1.25, 1.25, 0], [edge, -0.85, 0.85, 0], [body, -0.85, 0, 0]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(root.x + aside.x * from + shift, root.y + aside.y * from + shift);
    ctx.lineTo(tip.x + shift, tip.y + shift);
    ctx.lineTo(root.x + aside.x * to + shift, root.y + aside.y * to + shift);
    ctx.fill();
  }
  ctx.restore();
}

/// Краплини світла, що біжать ниткою: від цілі до пальців або навпаки.
function drawPulse(ctx: CanvasRenderingContext2D, points: readonly Spot[], [from, to]: readonly [number, number], ms: number, index: number, { pulse, width }: ThreadStep, palette: EffectPalette, alpha: number): void {
  const size = widenThin(ctx, width * 9, 6);
  for (const bead of [0, 1 / 2]) {
    const run = (ms / 520 + index * 0.37 + bead) % 1, share = pulse > 0 ? run : 1 - run;
    if (share < from || share > to) continue;
    const spot = readLine(points, share);
    drawGlow(ctx, spot, size * 1.8, palette.edge, 0.9 * alpha);
    drawGlow(ctx, spot, size * 0.8, palette.core, alpha);
  }
}

/// Нитка між двома місцями: провисання згори видно як вигин убік.
function hangLine(from: Spot, to: Spot, sag: number, side: number): Spot[] {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  return Array.from({ length: PARTS + 1 }, (_, part) => {
    const share = part / PARTS, bow = Math.sin(share * Math.PI) * sag * side;
    return { x: from.x + dx * share - dy * bow, y: from.y + dy * share + dx * bow };
  });
}

const onRing = ({ x, y }: Spot, radius: number, angle: number): Spot => ({ x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius });

const layLoops = ({ step, anchor }: Loom, findRadius: (share: number, loop: number) => number): Strand[] => Array.from({ length: step.count }, (_, loop) => ({
  delay: loop * 0.12, points: Array.from({ length: PARTS * 2 + 1 }, (_, part) => {
    const share = part / PARTS / 2, spot = onRing({ x: 0, y: 0 }, findRadius(share, loop), share * FULL_TURN + loop * 1.9);
    return { x: anchor.x + spot.x, y: anchor.y + spot.y * (1 - loop % 2 * 0.08) };
  }),
}));

function tiltLoop({ delay, points }: Strand, { x, y }: Spot, angle: number): Strand {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return { delay, points: points.map((spot) => {
    const along = spot.x - x, across = (spot.y - y) * RING_FLAT;
    return { x: x + along * cos - across * sin, y: y + along * sin + across * cos };
  }) };
}

const peg = ({ step, anchor, random }: Loom, isRising: boolean): Strand[] => Array.from({ length: step.count }, (_, index) => {
  const angle = (index + random() * 0.6) / step.count * FULL_TURN, body = onRing(anchor, anchor.radius * 0.94, angle), ground = onRing(anchor, anchor.radius + Math.max(0.35, step.radius) * (0.8 + random() * 0.4), angle + (random() - 0.5) * 0.3);
  return { delay: random() * 0.25, points: hangLine(isRising ? ground : body, isRising ? body : ground, step.sag, random() < 0.5 ? -1 : 1) };
});

const WAYS: Record<Exclude<ThreadStep["way"], "net">, (loom: Loom) => Strand[]> = {
  /// Кожен палець тримає свої нитки, а на цілі вони розходяться по ближньому боці тіла, не закриваючи обличчя.
  hand: ({ step, show, anchor, random }) => {
    if (!show.source) return [];
    const hand = findHand(show, show.source), across = show.towards + Math.PI / 2;
    return Array.from({ length: step.count }, (_, index) => {
      const place = step.count === 1 ? 0 : index / (step.count - 1) * 2 - 1, held = onRing(hand, place * show.source!.radius * 0.3, across), caught = onRing(anchor, anchor.radius * (0.72 + random() * 0.22), show.towards + Math.PI - place * 1.25);
      return { delay: random() * 0.35, points: hangLine(held, caught, step.sag + 0.05 + random() * 0.06, place < 0 ? -1 : 1) };
    });
  },
  links: ({ step, anchor, anchors, random }) => {
    const next = anchors[anchor.index + 1];
    return next ? Array.from({ length: step.count }, (_, index) => ({ delay: 0, points: hangLine(anchor, next, step.sag * (0.6 + random() * 0.8) + index * 0.02, index % 2 ? -1 : 1) })) : [];
  },
  ground: (loom) => peg(loom, false),
  rise: (loom) => peg(loom, true),
  vines: (loom) => [...peg(loom, true), ...layLoops(loom, (share, loop) => loom.anchor.radius * (0.92 + (loop + share) * 0.05))],
  gashes: ({ step, anchor: { x, y, radius } }) => Array.from({ length: step.count }, (_, index) => {
    const left = x + (index - (step.count - 1) / 2 - 0.5) * radius * 0.3;
    return { delay: index * 0.08, points: hangLine({ x: left, y: y - radius * 0.3 }, { x: left + radius * 0.4, y: y + radius * 0.65 }, 0.06, 1) };
  }),
  meet: ({ step, anchor, show, random }) => {
    const gap = onRing(anchor, anchor.radius * 0.35, show.towards + Math.PI);
    return Array.from({ length: step.count }, (_, index) => {
      const angle = ((index + 0.25) / step.count) * FULL_TURN;
      return { delay: 0, points: hangLine(gap, onRing(gap, anchor.radius * 0.4 + step.radius * (0.6 + random() * 0.4), angle), 0.02, 1) };
    });
  },
  coil: (loom) => layLoops(loom, (share, loop) => loom.anchor.radius * (1.04 + (loop + share) * 0.07)),
  /// Обручі стоять під різними кутами: рівні кола одне в одному читалися шиною.
  rings: (loom) => layLoops(loom, (_, loop) => loom.anchor.radius * (1.22 + loop % 2 * 0.16)).map((strand, loop) => tiltLoop(strand, loom.anchor, loop / loom.step.count * Math.PI)),
  spokes: ({ step, anchor, random }) => Array.from({ length: step.count }, (_, index) => {
    const angle = (index + random() * 0.7) / step.count * FULL_TURN, long = Math.max(0.3, step.radius) * (0.5 + random() * 0.7);
    return { delay: random() * 0.2, points: hangLine(onRing(anchor, anchor.radius * (0.6 + random() * 0.35), angle), onRing(anchor, anchor.radius + long, angle + (random() - 0.5) * 0.3), 0.02, 1) };
  }),
  brow: ({ step, anchor, random }) => Array.from({ length: step.count }, (_, index) => {
    const angle = -Math.PI / 2 + ((index + random() * 0.7) / step.count - 0.5) * 3.6, root = onRing(anchor, anchor.radius * 0.5, angle), long = anchor.radius * 0.6 + Math.max(0.25, step.radius) * (0.6 + random() * 0.5), phase = random() * FULL_TURN;
    return { delay: random() * 0.4, points: Array.from({ length: PARTS + 1 }, (__, part) => {
      const share = part / PARTS, spot = onRing(root, long * share, angle), curl = Math.max(0.1, step.radius * 0.24) * share;
      return { x: spot.x + Math.cos(phase + share * 10) * curl, y: spot.y + Math.sin(phase + share * 10) * curl };
    }) };
  }),
  /// Пасма відриваються від того боку, що до заклинача, і тягнуться до нього.
  lean: ({ step, show: { source, towards }, anchor, random }) => {
    const drawn = source && source.key !== anchor.key ? Math.atan2(source.y - anchor.y, source.x - anchor.x) : towards;
    return Array.from({ length: step.count }, (_, index) => {
      const aside = ((index + random()) / step.count - 0.5) * 2.2, root = onRing(anchor, anchor.radius * (0.86 + random() * 0.12), drawn + aside), long = anchor.radius * 0.5 + step.radius * findBodyScale(anchor) * (1 + random() * 0.7);
      return { delay: random() * 0.5, points: hangLine(root, onRing(root, long, drawn + aside * 0.25), step.sag * (0.6 + random()), index % 2 ? 1 : -1) };
    });
  },
  claws: ({ step, show, anchor }) => show.source ? Array.from({ length: step.count }, (_, index) => {
    const turn = show.towards + (index / Math.max(1, step.count - 1) - 0.5) * 1.15, root = onRing(show.source!, anchor.radius * 0.9, turn), long = step.radius * 2.2 * findBodyScale(anchor) * (1 - Math.abs(index - (step.count - 1) / 2) * 0.12);
    return { delay: index * 0.12, points: hangLine(root, onRing(root, long, turn - 0.18), 0.08, 1) };
  }) : [],
  /// Рядки письма лягають над сторінкою: кожен — рвана скоропис, що пишеться зліва направо.
  script: ({ step, anchor, random }) => Array.from({ length: step.count }, (_, row) => {
    const wide = step.radius * 2 * findBodyScale(anchor) * (0.8 + random() * 0.35), top = anchor.y - anchor.radius * 1.12 - (step.count - row) * 0.115 * findBodyScale(anchor), phase = random() * 9;
    return { delay: row * 0.45, points: Array.from({ length: PARTS + 1 }, (_, part) => ({ x: anchor.x + (part / PARTS - 0.5) * wide * 1.5, y: top + Math.sin(part * 2.3 + phase) * 0.022 + Math.sin(part * 5.1 + phase * 2) * 0.026 })) };
  }),
  knot: ({ step, anchor }) => Array.from({ length: step.count }, (_, index) => ({
    delay: index * 0.1, points: Array.from({ length: PARTS * 2 + 1 }, (_, part) => {
      const turn = part / PARTS / 2 * FULL_TURN, reach = Math.max(0.12, step.radius) * (0.62 + index * 0.06) * (1 + 0.55 * Math.cos(turn * 3));
      return onRing(anchor, reach, turn * 2 + index * 0.2);
    }),
  })),
};

const NET_LINES = 7;
const NET_WIDE = 1.75;
const NET_TIGHT = 1.32;
/// Шнури лежать навскоси один до одного: рівна ґратка з вузлами читалася шестернею.
const NET_SKEW = 0.24;

/// Скільки сітки сходить з голови: далі вона тримає руки й ноги, а обличчя видно.
const NET_HOLE = 0.55;

/// Сітка лягає куполом, а стягуючись, сповзає з голови на кінцівки; кінці шнурів звисають торочками.
function drawNet(ctx: CanvasRenderingContext2D, anchor: Anchor, ms: number, step: ThreadStep, palette: EffectPalette): void {
  const { opensMs, lasts, width, glow } = step, tight = easeOut(ms / opensMs), shiver = Math.sin(ms / 45) * 0.02 * smooth(opensMs * 1.8, opensMs, ms) * tight;
  const reach = anchor.radius * (step.motion === "tighten" ? mix(NET_WIDE, NET_TIGHT, tight) + shiver : NET_TIGHT), turn = 0.7 - tight * 0.35, shown = smooth(0, 110, ms) * smooth(lasts, lasts * 0.84, ms);
  const drape = (u: number, v: number): Spot => {
    const far = Math.hypot(u, v) || 0.001, swell = (Math.sin(Math.min(1, far) * Math.PI / 2) + Math.max(0, far - 1) * 1.4) / far * reach, [x, y] = [u * swell, v * swell];
    return { x: anchor.x + x * Math.cos(turn) - y * Math.sin(turn), y: anchor.y + x * Math.sin(turn) + y * Math.cos(turn) };
  };
  const hole = NET_HOLE * smooth(0.7, 1, tight), rows = Array.from({ length: NET_LINES }, (_, index) => (index + 0.5 + Math.sin(index * 5.3) * 0.16) / NET_LINES * 2 - 1), cords = rows.flatMap((row, index) => {
    const half = Math.sqrt(1 - row * row), gap = Math.abs(row) < hole ? Math.sqrt(hole * hole - row * row) : 0, sag = Math.sin(index * 3.1) * 0.09;
    const [head, tail] = [index, index + 3].map((seed) => half + 0.04 + 0.2 * Math.abs(Math.sin(seed * 7.7)));
    const spans = gap ? [[-head, -gap, 1], [-gap, gap, 0.2], [gap, tail, 1]] : [[-head, tail, 1]];
    return spans.flatMap(([from, to, seen]) => {
      const line = Array.from({ length: PARTS / 2 + 1 }, (_, part) => mix(from, to, part / (PARTS / 2)));
      return [1, -1].map((way) => ({ seen, spots: line.map((along) => {
        const across = row + way * (sag * (1 - along * along) + Math.sin(index * 8.9 + way) * NET_SKEW * along);
        return way > 0 ? drape(across, along) : drape(along, across);
      }) }));
    });
  });
  drawShade(ctx, anchor, reach * 2.7, "#000000", 0.4 * shown * smooth(0.2, 1, tight));
  for (const { spots, seen } of cords) drawStrand(ctx, spots, width * 0.85, palette, shown * seen, glow * 0.6);
}
