import { METERS_PER_FOOT, placeField, scatterField, type CastField, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findFrontTime } from "@/rules/world3d/spells/effect-timing";
import { buildBolt, drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { drawLeaf } from "./chips";
import { drawShard, SHARD_PALETTES } from "./shards";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findStepField, listHotColors, measureArea, widenThin, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

type WashStep = StepOf<"wash">;
interface Wash { field: CastField; palette: EffectPalette; opensMs: number; lasts: number; random: () => number }
type WashDrawer = (ctx: CanvasRenderingContext2D, ms: number) => void;

const PLAIN_OPENS_MS = 420;
/// Слід на землі ховається під фігурою, тож має визирати з-під неї.
const PEEKS_OUT = 1.5;

export const paintWash: StepPainter<"wash"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const isBody = step.place !== "center";
  const field = findStepField(isBody && step.meters !== null ? Math.max(step.meters, anchor.radius * PEEKS_OUT / 1.5) : step.meters, anchor, show, isBody);
  const wash = { field, palette: show.presentation.palette, opensMs: step.opensMs ?? PLAIN_OPENS_MS, lasts: step.lasts, random: createRandom(seed + anchor.index * 53) };
  return { layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts, paint: WASHES[step.look](wash) };
});

const spreadBlots = ({ field, random }: Wash, scale = 2.6) => {
  /// Далекий край клина широкий: рідкі плями там розпадаються на острівці.
  const area = measureArea(field), isCone = field.shape === "cone", count = Math.round(Math.min(64, Math.max(6, area * (isCone ? 1.5 : 0.8)))), size = Math.sqrt(area / count) * scale * (isCone ? 1.15 : 1);
  return scatterField(field, count, random, size * 0.36).map((spot) => ({ ...spot, size: size * (0.7 + random() * 0.6), turn: random() * Math.PI * 2, variant: Math.floor(random() * 4) }));
};

const layBlots = (wash: Wash, colors: readonly string[], strength: number, scale?: number): WashDrawer => {
  const blots = spreadBlots(wash, scale), { opensMs, lasts } = wash;
  return (ctx, ms) => {
    const kept = smooth(lasts, lasts * 0.62, ms) * strength;
    for (const blot of blots) stampSprite(ctx, findSprite("blot", blot.variant, colors), { ...blot, angle: blot.turn, alpha: smooth(0, 220, ms - opensMs * findFrontTime(blot.share)) * kept });
  };
};

const ASH_LEAST_AREA = 8;
const layScorch = (wash: Wash): WashDrawer => {
  const { palette, field, lasts, random } = wash, soot = layBlots(wash, [mixColors(palette.dark, palette.edge, 0.22), mixColors(palette.dark, "#000000", 0.6)], 0.5);
  /// Попіл осідає вже тоді, коли жар зійшов.
  const ashes = measureArea(field) < ASH_LEAST_AREA ? [] : scatterField(field, Math.round(Math.min(260, measureArea(field) * 2.4)), random).map((spot) => ({ ...spot, size: 0.07 + random() * 0.13, turn: random() * 6, pale: random() < 0.45, bornAt: 700 + random() * 1500 }));
  const ash = [mixColors(palette.dark, "#d9d2c8", 0.75), mixColors(palette.dark, "#8b847c", 0.6)];
  const embers = scatterField(field, Math.round(Math.min(70, 14 + measureArea(field) * 0.6)), random).map((spot) => ({ ...spot, size: 0.1 + random() * 0.2, phase: random() * 9 }));
  return (ctx, ms) => {
    soot(ctx, ms);
    for (const { x, y, size, turn, pale, bornAt } of ashes) {
      const fallen = smooth(bornAt, bornAt + 800, ms), shown = fallen * smooth(lasts, lasts * 0.6, ms);
      if (shown <= 0) continue;
      ctx.save();
      ctx.globalAlpha *= shown * 0.85;
      ctx.fillStyle = ash[pale ? 0 : 1];
      ctx.translate(x + Math.sin(ms / 500 + turn) * 0.25 * (1 - fallen), y - (1 - fallen) * 0.9);
      ctx.rotate(turn + (1 - fallen) * 3);
      ctx.fillRect(-size / 2, -size / 4, widenThin(ctx, size, 2), widenThin(ctx, size / 2, 1.3));
      ctx.restore();
    }
    for (const { size, phase, ...spot } of embers) drawGlow(ctx, spot, widenThin(ctx, size, 4), palette.body, (0.55 + 0.45 * Math.sin(ms / 210 + phase)) * smooth(0, 200, ms) * smooth(lasts * (0.35 + phase / 25), 200, ms));
  };
};

/// Папороть морозу: стебло й бічні голки, що ростуть від свого кореня.
const layFrost = (wash: Wash): WashDrawer => {
  const { field, palette, random, opensMs, lasts } = wash, rime = layBlots(wash, [palette.edge, palette.body, palette.core], 0.5, 2.4);
  const outwards = (spot: Spot) => Math.atan2(spot.y - field.origin.y, spot.x - field.origin.x);
  const ferns = scatterField(field, Math.round(Math.min(210, 24 + measureArea(field) * 2.2)), random, 0.75).map((spot) => {
    const angle = outwards(spot) + (random() - 0.5) * 1.5, length = 0.18 + random() ** 2 * 0.5;
    const barbs = [0.18, 0.34, 0.5, 0.66, 0.82].flatMap((along) => [-1, 1].map((side) => ({ along: along + side * 0.03, angle: angle + side * (0.75 + random() * 0.3), length: length * (1.05 - along) * (0.3 + random() * 0.3) })));
    return { ...spot, angle, length, barbs, bornAt: opensMs * findFrontTime(spot.share) };
  });
  return (ctx, ms) => {
    rime(ctx, ms);
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const { x, y, angle, length, barbs, bornAt } of ferns) {
      const grown = easeOut((ms - bornAt) / 420);
      if (grown <= 0) continue;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(angle) * length * grown, y + Math.sin(angle) * length * grown);
      for (const barb of barbs) {
        const root = { x: x + Math.cos(angle) * length * barb.along * grown, y: y + Math.sin(angle) * length * barb.along * grown };
        ctx.moveTo(root.x, root.y);
        ctx.lineTo(root.x + Math.cos(barb.angle) * barb.length * grown, root.y + Math.sin(barb.angle) * barb.length * grown);
      }
    }
    const kept = smooth(lasts, lasts * 0.62, ms);
    for (const [color, px, alpha] of [[palette.dark, 2, 0.25], [palette.core, 0.8, 0.6]] as const) {
      ctx.strokeStyle = color;
      ctx.globalAlpha = alpha * kept;
      ctx.lineWidth = widenThin(ctx, 0.018, px);
      ctx.stroke();
    }
    ctx.restore();
  };
};

const layLight = ({ field, palette, opensMs, lasts }: Wash): WashDrawer => (ctx, ms) => {
  const grown = easeOut(ms / opensMs), shown = fadeInOut(ms, lasts, opensMs * 0.6, lasts * 0.4), across = (field.shape === "circle" ? field.meters * 2 : field.meters) * grown;
  drawGlow(ctx, field.centre, across * 1.25, palette.edge, 0.4 * shown);
  drawGlow(ctx, field.centre, across * 0.85, palette.body, 0.35 * shown);
  if (field.shape === "circle") stampSprite(ctx, findSprite("ring", 3, listHotColors(palette)), { ...field.centre, size: across * 1.12, angle: ms / 3000, alpha: 0.42 * shown });
};

const layRing = ({ field, palette, lasts }: Wash): WashDrawer => (ctx, ms) => {
  const grown = easeOut(ms / lasts), size = field.meters * 2.2 * (0.12 + 0.88 * grown), shown = smooth(lasts, lasts * 0.35, ms);
  stampSprite(ctx, findSprite("ring", 0, [palette.dark, palette.dark]), { ...field.centre, size: size * 1.05, alpha: 0.4 * shown });
  stampSprite(ctx, findSprite("ring", 0, listHotColors(palette)), { ...field.centre, size, alpha: shown });
};

interface Crack { points: Spot[]; bornAt: number }

/// Тріщини й коріння: ламані від середини назовні, з меншими гілками.
function spreadCracks({ field, random, opensMs }: Wash, ways: number, reach: number): Crack[] {
  const { centre } = field;
  return Array.from({ length: ways }, (_, way) => {
    const angle = field.shape === "circle" ? (way + random() * 0.7) / ways * Math.PI * 2 : field.angle + (random() - 0.5) * 0.9;
    const start = field.shape === "circle" ? centre : field.origin, length = reach * (0.65 + random() * 0.35);
    const points = buildBolt(start, { x: start.x + Math.cos(angle) * length, y: start.y + Math.sin(angle) * length }, Math.floor(random() * 1e6), 0.13, 4);
    const forkAt = 5 + Math.floor(random() * 6), fork = points[forkAt], turn = angle + (random() < 0.5 ? -0.7 : 0.7);
    const twig = buildBolt(fork, { x: fork.x + Math.cos(turn) * length * 0.4, y: fork.y + Math.sin(turn) * length * 0.4 }, Math.floor(random() * 1e6), 0.13, 3);
    return [{ points, bornAt: 0 }, { points: twig, bornAt: opensMs * forkAt / points.length }];
  }).flat();
}

function strokeGrown(ctx: CanvasRenderingContext2D, cracks: readonly Crack[], ms: number, growsMs: number, passes: readonly (readonly [color: string, meters: number, px: number, alpha: number, isGlow?: boolean])[]): void {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  for (const { points, bornAt } of cracks) {
    const shown = Math.ceil(points.length * Math.min(1, (ms - bornAt) / growsMs));
    if (shown > 1) tracePath(ctx, points.slice(0, shown));
  }
  for (const [color, meters, px, alpha, isGlow] of passes) {
    ctx.globalCompositeOperation = isGlow ? "lighter" : "source-over";
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = widenThin(ctx, meters, px);
    ctx.stroke();
  }
  ctx.restore();
}

const MOST_FISSURES = 9;
/// Удар лишає окремі дрібні тріщини: одна велика зірка сховала б і мапу, і саме закляття.
const layCracks = (wash: Wash): WashDrawer => {
  const { palette, field, opensMs, lasts, random } = wash, count = Math.min(MOST_FISSURES, Math.max(1, Math.round(field.shape === "line" ? field.meters / 5 : measureArea(field) / 12)));
  /// Єдина тріщина розходиться з-під самої фігури, тож мусить сягати далі за її край.
  const reach = count === 1 ? field.meters * 1.15 : Math.min(1.5, field.meters * 0.7);
  const cracks = scatterField(field, count, random, reach).flatMap((spot) => spreadCracks({ ...wash, field: placeField({ shape: "circle", sizeFeet: reach / METERS_PER_FOOT, angle: 0 }, spot) }, 4, reach).map((crack) => ({ ...crack, bornAt: crack.bornAt + opensMs * 3 * findFrontTime(spot.share) })));
  /// Біля осередку розлом ширший і до країв сходить нанівець.
  const roots = cracks.map(({ points, bornAt }) => ({ points: points.slice(0, Math.ceil(points.length * 0.45)), bornAt }));
  return (ctx, ms) => {
    const kept = smooth(lasts, lasts * 0.5, ms), heat = smooth(lasts * 0.2, 0, ms);
    strokeGrown(ctx, cracks, ms, opensMs, [["#e6d6bd", 0.1, 2.6, 0.24 * kept], ["#120d0b", 0.055, 1.4, 0.6 * kept], [palette.body, 0.05, 1.4, 0.7 * heat, true]]);
    strokeGrown(ctx, roots, ms, opensMs, [["#120d0b", 0.12, 2.4, 0.65 * kept], [palette.body, 0.06, 1.6, 0.8 * heat, true]]);
  };
};

const layRoots = (wash: Wash): WashDrawer => {
  const { palette, field, opensMs, lasts, random } = wash, roots = spreadCracks(wash, Math.round(Math.min(18, 7 + field.meters)), field.meters * 0.95);
  const leaves = roots.flatMap(({ points, bornAt }) => points.filter((_, index) => index % 4 === 3).map((spot, index) => ({ ...spot, bornAt: bornAt + opensMs * (index + 1) * 0.3, angle: random() * 7, size: 0.16 + random() * 0.16 })));
  return (ctx, ms) => {
    const kept = smooth(lasts, lasts * 0.7, ms);
    strokeGrown(ctx, roots, ms, opensMs, [["#0c0a06", 0.22, 5, 0.35 * kept], [palette.dark, 0.13, 3.4, kept], [palette.edge, 0.08, 2, kept], [palette.body, 0.025, 0.8, 0.6 * kept]]);
    for (const leaf of leaves) drawLeaf(ctx, leaf, leaf.size * easeOut((ms - leaf.bornAt) / 300), palette, kept);
  };
};

const layDust = (wash: Wash): WashDrawer => {
  const { palette, lasts, field } = wash, puffs = spreadBlots(wash, 2.9), colors = [mixColors(palette.dark, "#6b6156", 0.5), mixColors(palette.body, "#d8ccb8", 0.6)];
  return (ctx, ms) => {
    const out = easeOut(ms / lasts);
    for (const puff of puffs) stampSprite(ctx, findSprite("smoke", puff.variant, colors), { x: mix(field.centre.x, puff.x, 0.35 + out * 0.8), y: mix(field.centre.y, puff.y, 0.35 + out * 0.8), size: puff.size * (0.6 + out * 0.7), angle: puff.turn + out, alpha: 0.55 * fadeInOut(ms, lasts, 160, lasts * 0.7) });
  };
};

/// Здмухнуте: смуги пилу, що розлітаються від середини.
const layBlown = (wash: Wash): WashDrawer => {
  const { palette, lasts, field, random } = wash, dust = layDust(wash);
  const streaks = Array.from({ length: 46 }, (_, index) => ({ angle: (index + random()) / 46 * Math.PI * 2, from: 0.15 + random() * 0.3, length: 0.25 + random() * 0.4 }));
  return (ctx, ms) => {
    dust(ctx, ms);
    const out = easeOut(ms / lasts);
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const { angle, from, length } of streaks) {
      const near = field.meters * mix(from, 0.75, out), far = near + field.meters * length * (1 - out * 0.7);
      ctx.moveTo(field.centre.x + Math.cos(angle) * near, field.centre.y + Math.sin(angle) * near);
      ctx.lineTo(field.centre.x + Math.cos(angle) * far, field.centre.y + Math.sin(angle) * far);
    }
    ctx.strokeStyle = palette.core;
    ctx.globalAlpha = 0.6 * smooth(lasts, lasts * 0.2, ms);
    ctx.lineWidth = widenThin(ctx, 0.05, 1.4);
    ctx.stroke();
    ctx.restore();
  };
};

const layLiquid = (isClear: boolean) => (wash: Wash): WashDrawer => {
  /// Рівна смуга — слід розряду чи променя, а не вода: тонша, прозоріша й без кіл.
  const { palette, lasts, opensMs, field, random } = wash, isTrace = isClear && field.shape === "line";
  const film = layBlots(wash, isClear ? [palette.edge, palette.body] : [palette.dark, mixColors(palette.dark, palette.edge, 0.7)], isTrace ? 0.3 : isClear ? 0.62 : 0.85, isTrace ? 1.7 : 3);
  if (isTrace) return film;
  const ripples = scatterField(field, Math.round(Math.min(14, 3 + field.meters)), random, 0.3).map((spot) => ({ ...spot, phase: random(), size: Math.min(1, field.meters * 0.35) * (0.5 + random() * 0.8) }));
  return (ctx, ms) => {
    film(ctx, ms);
    const kept = smooth(lasts, lasts * 0.65, ms) * smooth(opensMs * 0.5, opensMs, ms);
    ctx.save();
    ctx.strokeStyle = palette.core;
    ctx.lineWidth = widenThin(ctx, 0.035, 1.1);
    for (const { x, y, phase, size } of ripples) {
      const turn = (ms / 1500 + phase) % 1;
      ctx.globalAlpha = 0.65 * kept * fadeInOut(turn, 1, 0.15, 0.7);
      ctx.beginPath();
      ctx.arc(x, y, size * (0.15 + turn), phase * 6, phase * 6 + (isClear ? 6.28 : 2.2));
      ctx.stroke();
    }
    ctx.restore();
  };
};

/// Лабіринт: стінки кіл із проходами, що повільно прокручуються одна повз одну.
const layMaze = ({ field, palette, lasts, opensMs, random }: Wash): WashDrawer => {
  const rings = [0.36, 0.54, 0.72, 0.9].map((share, index) => ({ radius: field.meters * share, turn: random() * 6, way: index % 2 ? 1 : -1, bornAt: index * opensMs * 0.2 }));
  return (ctx, ms) => {
    const shown = smooth(lasts, lasts * 0.7, ms), lines = rings.flatMap(({ radius, turn, way, bornAt }) => {
      const grown = easeOut((ms - bornAt) / 400);
      return grown <= 0 ? [] : [0, 1, 2].map((part) => Array.from({ length: 12 }, (_, step) => {
        const angle = turn + way * ms / 2600 + part * Math.PI * 2 / 3 + step / 11 * 1.65 * grown;
        return { x: field.centre.x + Math.cos(angle) * radius, y: field.centre.y + Math.sin(angle) * radius };
      })).flatMap((arc) => {
        const [end, before] = [arc[11], field.centre], inner = (radius - field.meters * 0.18) / radius;
        return [arc, [end, { x: before.x + (end.x - before.x) * inner, y: before.y + (end.y - before.y) * inner }]];
      });
    });
    drawShade(ctx, field.centre, field.meters * 2.3, palette.dark, 0.5 * shown);
    strokeGlowLine(ctx, lines, { width: widenThin(ctx, 0.05, 1.4), palette, alpha: shown });
  };
};

const WASHES: Record<WashStep["look"], (wash: Wash) => WashDrawer> = {
  scorch: layScorch, frost: layFrost, light: layLight, ring: layRing, roots: layRoots, slick: layLiquid(false), pool: layLiquid(true), dust: layDust, blown: layBlown, maze: layMaze, cracks: layCracks,
};

const BREAK_MS = 420;

/// Кристали беруть зону закляття; з `meters` вони ростуть купою біля кожної цілі.
export const paintCrystals: StepPainter<"crystals"> = (step, show, seed) => {
  const isPile = step.meters !== undefined, matter = step.matter ?? "ice";
  return findAnchors({ ...step, place: isPile && show.marks.length ? "targets" : "center" }, show).map((anchor) => {
    const field = findStepField(step.meters ?? null, anchor, show, isPile), random = createRandom(seed + anchor.index * 29);
    /// Скалки конуса пролітають над полем і лише тоді влучають у землю.
    const isFlying = !isPile && matter !== "stone" && (field.shape === "cone" || field.shape === "line");
    const spots = scatterField(field, step.amount, random, step.size * 0.4).map((spot) => {
      const away = Math.atan2(spot.y - field.origin.y, spot.x - field.origin.x);
      return { ...spot, angle: isFlying ? away + (random() - 0.5) * 0.3 : isPile ? away : random() * 6.28, length: step.size * (0.55 + random() * 0.75) * (isPile ? 0.75 : 1), slim: 0.15 + random() * 0.13, breaksAt: step.lasts - BREAK_MS * (1 + random() * 0.6), bornAt: step.opensMs * findFrontTime(spot.share) };
    }).sort((left, right) => left.y - right.y);
    return {
      layer: isFlying ? "air" : "ground", startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx, ms) => {
        for (const spot of spots) {
          const age = ms - spot.bornAt, flown = isFlying ? easeOut((age + 220) / 220) : 1;
          if (age < (isFlying ? -220 : 0)) continue;
          const broken = step.breaks ? Math.max(0, ms - spot.breaksAt) / BREAK_MS : 0, alpha = (step.breaks ? smooth(1, 0.3, broken) : smooth(step.lasts, step.lasts - 500, ms));
          const place = { x: mix(field.origin.x, spot.x, flown), y: mix(field.origin.y, spot.y, flown) }, length = widenThin(ctx, spot.length, isFlying ? 13 : 6) * (isFlying ? 1 : easeOut(age / 260));
          if (!broken) { drawShard(ctx, { ...place, angle: spot.angle, length, slim: spot.slim, alpha }, SHARD_PALETTES[matter](show.presentation.palette)); continue; }
          for (const side of [-1, 0, 1]) {
            const turn = spot.angle + side * 1.9, away = length * broken * 0.6;
            drawShard(ctx, { x: place.x + Math.cos(turn) * away, y: place.y + Math.sin(turn) * away, angle: turn + broken * 2, length: length * 0.45, slim: 0.4, alpha }, SHARD_PALETTES[matter](show.presentation.palette));
          }
        }
      },
    };
  });
};

export const paintStrands: StepPainter<"strands"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const field = findStepField(null, anchor, show, false), random = createRandom(seed), palette = show.presentation.palette;
  const paint = step.form === "web" ? weaveWeb(field, step, palette, random) : growVines(field, step, palette, random);
  return { layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts, paint };
});

const WEB_ANCHORS_MS = 520;
const WEB_FILLS_MS = 1000;
const THREAD_LIFT = 0.05;

/// Спершу опорні нитки від середини до країв, тоді між ними виток за витком затягується павутина.
function weaveWeb(field: CastField, step: StepOf<"strands">, palette: EffectPalette, random: () => number): WashDrawer {
  const hub = { x: field.centre.x + (random() - 0.5) * field.width * 0.1, y: field.centre.y + (random() - 0.5) * field.width * 0.1 };
  const spokes = 15, reach = field.shape === "circle" ? field.meters : field.width / 2;
  const ends = Array.from({ length: spokes }, (_, index) => {
    const angle = (index + random() * 0.9) / spokes * Math.PI * 2 + (field.shape === "circle" ? 0 : field.angle);
    const square = field.shape === "circle" ? 1 : 1 / Math.max(Math.abs(Math.cos(angle - field.angle)), Math.abs(Math.sin(angle - field.angle)));
    return { x: field.centre.x + Math.cos(angle) * reach * square * 0.99, y: field.centre.y + Math.sin(angle) * reach * square * 0.99 };
  });
  const rounds = Math.round(step.amount / 8), sags = Array.from({ length: rounds * spokes }, () => 0.72 + random() * 0.2), skips = Array.from({ length: rounds * spokes }, () => random() < 0.07);
  /// Нитки провисають і сходяться не в одну точку, інакше павутина виглядає спалахом.
  const roots = ends.map(() => ({ x: hub.x + (random() - 0.5) * reach * 0.2, y: hub.y + (random() - 0.5) * reach * 0.2 })), slack = ends.map(() => (random() - 0.5) * 0.22);
  const at = (spoke: number, share: number) => {
    const root = roots[spoke % spokes], end = ends[spoke % spokes], bow = slack[spoke % spokes] * 4 * share * (1 - share);
    return { x: mix(root.x, end.x, share) - (end.y - root.y) * bow, y: mix(root.y, end.y, share) + (end.x - root.x) * bow };
  };
  const veil = scatterField(field, 26, random, 0.8).map((spot) => ({ ...spot, turn: random() * 6, variant: Math.floor(random() * 4) }));
  const strokeThread = (ctx: CanvasRenderingContext2D, meters: number, px: number, alpha: number) => {
    const sheen = ctx.createRadialGradient(hub.x, hub.y, 0, hub.x, hub.y, reach * 1.3);
    [palette.core, palette.edge, palette.core, palette.body].forEach((color, index) => sheen.addColorStop(index / 3, color));
    ctx.lineWidth = widenThin(ctx, meters, px);
    ctx.save();
    ctx.translate(THREAD_LIFT, THREAD_LIFT * 1.4);
    ctx.strokeStyle = "#0c0d10";
    ctx.globalAlpha = alpha * 0.45;
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = sheen;
    ctx.globalAlpha = alpha;
    ctx.stroke();
  };
  return (ctx, ms) => {
    const kept = smooth(step.lasts, step.lasts - 700, ms), filled = (ms - WEB_ANCHORS_MS * 0.8) / WEB_FILLS_MS * rounds * spokes;
    for (const spot of veil) stampSprite(ctx, findSprite("mist", spot.variant, [palette.edge, palette.core]), { ...spot, size: field.width * 0.36, angle: spot.turn, alpha: 0.5 * kept * smooth(WEB_ANCHORS_MS + spot.share * WEB_FILLS_MS, WEB_ANCHORS_MS + 500 + spot.share * WEB_FILLS_MS, ms) });
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ends.forEach((_, spoke) => {
      const grown = easeOut((ms - spoke * 14) / WEB_ANCHORS_MS);
      if (grown <= 0) return;
      tracePath(ctx, Array.from({ length: 9 }, (_, part) => at(spoke, part / 8 * grown)));
    });
    strokeThread(ctx, step.width * 1.2, 1.1, kept * 0.95);
    ctx.beginPath();
    for (let index = 0; index < Math.min(filled, sags.length); index++) {
      if (skips[index]) continue;
      const share = 0.1 + 0.86 * ((index / spokes) / rounds) ** 0.9, spoke = index % spokes;
      const from = at(spoke, share), to = at(spoke + 1, spoke + 1 === spokes ? share + 0.86 / rounds : share), pull = sags[index];
      ctx.moveTo(from.x, from.y);
      ctx.quadraticCurveTo(mix(hub.x, (from.x + to.x) / 2, pull), mix(hub.y, (from.y + to.y) / 2, pull), to.x, to.y);
    }
    strokeThread(ctx, step.width * 0.7, 0.8, kept * 0.85);
    ctx.restore();
  };
}

/// Лози звиваються з землі й розгалужуються листям, терен — шпичаками.
function growVines(field: CastField, step: StepOf<"strands">, palette: EffectPalette, random: () => number): WashDrawer {
  const isThorny = step.form === "thorns", count = Math.min(step.amount, isThorny ? 90 : 64);
  const vines = scatterField(field, count, random, 0.6).map((spot) => {
    let angle = random() * Math.PI * 2;
    const bend = (random() - 0.5) * 0.9, length = isThorny ? 0.7 + random() * 0.7 : 1 + random() * 1.3, points: Spot[] = [spot];
    for (let step = 0; step < 9; step++) {
      const last = points[points.length - 1];
      angle += bend * 0.6 + (random() - 0.5) * 0.5;
      points.push({ x: last.x + Math.cos(angle) * length / 9, y: last.y + Math.sin(angle) * length / 9 });
    }
    return { points, bornAt: 700 * findFrontTime(spot.share) + random() * 200, buds: [2, 4, 6, 8].map((at) => ({ ...points[at], angle: random() * 6.3, size: isThorny ? 0.2 : 0.17 + random() * 0.15, bornAt: at * 55 })) };
  });
  return (ctx, ms) => {
    const kept = smooth(step.lasts, step.lasts - 700, ms);
    strokeGrown(ctx, vines, ms, 650, [["#0c0a06", step.width * 3, 5, 0.32 * kept], [palette.dark, step.width * 1.9, 3.4, kept], [palette.edge, step.width * 1.3, 2.2, kept], [palette.body, step.width * 0.45, 0.9, 0.8 * kept]]);
    for (const { buds, bornAt } of vines) for (const bud of buds) {
      const grown = easeOut((ms - bornAt - bud.bornAt) / 260);
      if (grown <= 0) continue;
      if (isThorny) drawShard(ctx, { ...bud, length: bud.size * 1.6 * grown, slim: 0.24, alpha: kept }, { light: palette.core, mid: palette.body, shade: palette.dark });
      else drawLeaf(ctx, bud, bud.size * grown, palette, kept);
    }
  };
}

export const paintCrack: StepPainter<"crack"> = (step, show, seed) => findAnchors({ ...step, place: "center" }, show).map((anchor) => {
  const field = findStepField(show.field ? null : step.meters, anchor, show, false), growsMs = Math.min(900, step.lasts * 0.35);
  const cracks = spreadCracks({ field, random: createRandom(seed), palette: show.presentation.palette, opensMs: growsMs, lasts: step.lasts }, step.ways, field.meters);
  const shown = step.course === "converge" ? cracks.map(({ points }) => ({ points: [...points].reverse(), bornAt: 0 })) : cracks;
  const { body, core } = show.presentation.palette;
  return {
    layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const kept = smooth(step.lasts, step.lasts * 0.75, ms), ember = step.ember * kept * (0.8 + 0.2 * Math.sin(ms / 160));
      strokeGrown(ctx, shown, ms, growsMs, [["#c8b8a0", step.width * 3.4, 7, 0.3 * kept], ["#070504", step.width * 2.2, 5, 0.9 * kept], [body, step.width * 1.2, 2.4, 0.8 * ember, true], [core, step.width * 0.4, 1, ember, true]]);
    },
  };
});

/// Каміння з неба: тінь на землі росте й темніє, брила збільшується й сідає, далі пил і вирва.
export const paintFall: StepPainter<"fall"> = (step, show, seed) => findAnchors({ ...step, place: "center" }, show).flatMap((anchor): Painting[] => {
  const field = findStepField(show.field ? null : step.meters, anchor, show, false), random = createRandom(seed), palette = show.presentation.palette;
  const isMolten = step.matter === "molten", rocks = scatterField(field, step.rocks, random, step.meters * 0.4).map((spot, index) => ({ ...spot, landsAt: step.fallMs + index * step.gapMs, turn: random() * 6, variant: Math.floor(random() * 4), size: step.size * (1.4 + random() * 0.6) }));
  const colors = isMolten ? listHotColors(palette) : ["#2c2723", "#6d655b", "#b4aa9b"];
  const drawRocks = (ctx: CanvasRenderingContext2D, ms: number, isLanded: boolean) => {
    for (const rock of rocks) {
      const fallen = 1 - (rock.landsAt - ms) / step.fallMs, since = ms - rock.landsAt;
      if (fallen <= 0 || since >= 0 !== isLanded) continue;
      if (!isLanded) {
        const high = 1 - fallen ** 1.8, size = rock.size * (1 + high * 1.6), spot = { x: rock.x - high * field.meters * 0.35, y: rock.y - high * field.meters * 0.75 };
        if (isMolten) stampSprite(ctx, findSprite("tongue", rock.variant, colors), { x: spot.x - size * 0.45, y: spot.y - size * 0.95, size: size * 3, stretch: 0.6, angle: Math.atan2(-0.75, -0.35), alpha: 0.9, isGlow: true });
        drawRock(ctx, { ...spot, size, turn: rock.turn + ms / 260 }, isMolten, palette);
        continue;
      }
      const kept = smooth(step.lasts, step.lasts * 0.7, ms), blown = easeOut(since / 700);
      stampSprite(ctx, findSprite("blot", rock.variant, ["#1a1310", "#070505"]), { ...rock, size: step.meters * 1.6, angle: rock.turn, alpha: 0.75 * kept });
      drawRock(ctx, { ...rock, y: rock.y, size: rock.size * 0.9 }, isMolten, palette, kept);
      stampSprite(ctx, findSprite("smoke", rock.variant, ["#5b5148", "#c9bba6"]), { ...rock, size: step.meters * (0.6 + blown * 1.6), angle: rock.turn + blown, alpha: 0.7 * smooth(1100, 100, since) });
      if (isMolten) stampSprite(ctx, findSprite("flame", rock.variant, colors), { ...rock, size: step.meters * (0.6 + blown * 1.3), angle: rock.turn, alpha: smooth(650, 80, since) });
      stampSprite(ctx, findSprite("ring", rock.variant, isMolten ? colors : ["#8c8073", "#e8dcc8"]), { ...rock, size: step.meters * (0.5 + blown * 2.2), alpha: 0.8 * smooth(600, 60, since) });
    }
  };
  return [
    { layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => {
      for (const rock of rocks) if (ms < rock.landsAt) drawShade(ctx, rock, step.meters * mix(2.2, 1.1, 1 - (rock.landsAt - ms) / step.fallMs), "#000000", 0.75 * smooth(step.fallMs, 0, rock.landsAt - ms));
      drawRocks(ctx, ms, true);
    } },
    { layer: "air", startsAt: anchor.startsAt, lasts: step.lasts, paint: (ctx, ms) => drawRocks(ctx, ms, false) },
  ];
});

function drawRock(ctx: CanvasRenderingContext2D, { x, y, size, turn }: Spot & { size: number; turn: number }, isMolten: boolean, palette: EffectPalette, alpha = 1): void {
  const corners = [1, 0.82, 0.96, 0.78, 1.02, 0.86, 0.92].map((reach, index, all) => ({ x: Math.cos(turn + index / all.length * 6.28) * size * reach / 2, y: Math.sin(turn + index / all.length * 6.28) * size * reach / 2 }));
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  corners.forEach((corner, index) => {
    const next = corners[(index + 1) % corners.length], lit = 0.5 - (corner.x + corner.y + next.x + next.y) / size * 0.5;
    ctx.fillStyle = mixColors(isMolten ? "#1c0f0a" : "#38322c", isMolten ? palette.edge : "#b9ae9e", Math.min(1, Math.max(0, lit)));
    ctx.beginPath();
    tracePath(ctx, [corner, next, { x: -size * 0.06, y: -size * 0.08 }]);
    ctx.fill();
  });
  ctx.restore();
  if (isMolten) drawGlow(ctx, { x, y }, size * 1.5, palette.body, 0.5 * alpha);
}

type SurfaceStep = StepOf<"surface">;

/// Стіна згори — це товста смуга з тінню від висоти, купол — круг із бліком, плита лежить пласко.
export const paintSurface: StepPainter<"surface"> = (step, show, seed) => findAnchors(step, show).flatMap((anchor) => {
  const isBody = step.place !== "center", palette = show.presentation.palette, random = createRandom(seed + anchor.index);
  const field = step.form === "upright" && !isBody && show.field?.shape === "line" ? show.field : null, scale = isBody ? anchor.radius / 0.5 : 1;
  const parts = Array.from({ length: step.count }, (_, index) => ({ turn: step.turn + index / step.count * Math.PI * 2, variant: Math.floor(random() * 4), shift: random() }));
  const paint = (ctx: CanvasRenderingContext2D, ms: number) => {
    const opened = easeOut(ms / Math.min(600, step.lasts * 0.35)), shown = fadeInOut(ms, step.lasts, 200, Math.min(700, step.lasts * 0.35)) * Math.min(1, step.opacity + 0.25);
    if (step.form === "dome") return drawDome(ctx, anchor, step.radius * scale * mix(0.4, 1, opened), step, palette, shown, ms);
    if (field) return drawWallStrip(ctx, field.origin, { ...step, width: field.meters * opened }, field.angle, palette, shown, ms, 0);
    for (const { turn, variant } of parts) {
      const away = step.radius * scale * (step.motion === "close" ? mix(2, 1, opened) : 1), angle = turn + (step.motion === "sweep" || step.motion === "roll" ? opened * 1.6 : 0);
      const middle = { x: anchor.x + Math.cos(angle) * away, y: anchor.y + Math.sin(angle) * away };
      const width = step.width * scale * opened, along = angle + Math.PI / 2, start = { x: middle.x - Math.cos(along) * width / 2, y: middle.y - Math.sin(along) * width / 2 };
      drawWallStrip(ctx, start, { ...step, width, height: step.form === "plate" ? 0 : step.height * scale }, along, palette, shown, ms, variant, step.form === "plate" ? step.height * scale : undefined);
    }
  };
  return [{ layer: isBody ? findBodyLayer(anchor) : "ground", startsAt: anchor.startsAt, lasts: step.lasts, paint }];
});

const SURFACE_SPRITES = { weave: "mist", cloth: "mist", murk: "smoke", rock: "blot", pane: "glow" } as const;

function drawWallStrip(ctx: CanvasRenderingContext2D, start: Spot, step: SurfaceStep, angle: number, palette: EffectPalette, alpha: number, ms: number, variant: number, depth = 0.34 + step.height * 0.08): void {
  const { width, height, look } = step, tint = palette[step.tint], trim = palette[step.trim], isMatter = look === "rock" || look === "cloth";
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(angle);
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = "#000000";
  ctx.save();
  ctx.globalAlpha *= 0.3;
  ctx.fillRect(height * 0.1, height * 0.12, width, depth);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha *= isMatter ? 1 : 0.6;
  ctx.fillStyle = isMatter ? mixColors(tint, "#201a16", 0.25) : tint;
  ctx.fillRect(0, -depth / 2, width, depth);
  ctx.restore();
  const tiles = Math.max(2, Math.round(width / Math.max(0.4, depth)));
  ctx.beginPath();
  ctx.rect(-depth * 0.2, -depth * 0.75, width + depth * 0.4, depth * 1.5);
  ctx.clip();
  for (let tile = 0; tile <= tiles; tile++) {
    const sway = look === "murk" || look === "weave" ? Math.sin(ms / 400 + tile * 1.7) * depth * 0.18 : 0;
    stampSprite(ctx, findSprite(SURFACE_SPRITES[look], tile + variant, [palette.dark, tint, trim]), { x: tile / tiles * width, y: sway, size: depth * 2.3, angle: tile * 1.9, alpha: 0.75, isGlow: look === "pane" });
  }
  ctx.restore();
  const across = { x: -Math.sin(angle) * depth / 2, y: Math.cos(angle) * depth / 2 }, end = { x: start.x + Math.cos(angle) * width, y: start.y + Math.sin(angle) * width };
  const edges = [-1, 1].map((side) => [{ x: start.x + across.x * side, y: start.y + across.y * side }, { x: end.x + across.x * side, y: end.y + across.y * side }]);
  if (isMatter) return;
  strokeGlowLine(ctx, edges, { width: widenThin(ctx, 0.035, 1), palette: { ...palette, core: trim }, alpha: alpha * 0.8 });
}

function drawDome(ctx: CanvasRenderingContext2D, { x, y }: Anchor, radius: number, step: SurfaceStep, palette: EffectPalette, alpha: number, ms: number): void {
  const tint = palette[step.tint], trim = palette[step.trim];
  drawShade(ctx, { x, y }, radius * 2.5, palette.dark, 0.5 * alpha);
  for (let part = 0; part < 7; part++) {
    const angle = part * 0.9 + ms / 2400 * (part % 2 ? 1 : -1);
    stampSprite(ctx, findSprite(step.look === "murk" ? "smoke" : "mist", part, [palette.dark, tint, trim]), { x: x + Math.cos(angle) * radius * 0.42, y: y + Math.sin(angle) * radius * 0.42, size: radius * 1.35, angle, alpha: alpha * step.opacity });
  }
  stampSprite(ctx, findSprite("ring", 1, [tint, trim]), { x, y, size: radius * 2.2, angle: ms / 4000, alpha });
  stampSprite(ctx, findSprite("mist", 2, [trim, "#ffffff"]), { x: x - radius * 0.4, y: y - radius * 0.45, size: radius * 0.8, angle: -0.7, stretch: 0.4, alpha: 0.5 * alpha });
}
