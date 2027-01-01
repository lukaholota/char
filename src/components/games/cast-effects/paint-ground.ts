import { METERS_PER_FOOT, outlineField, placeField, scatterField, turnPoint, type CastField, type CastShow, type ShownToken, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { findFrontTime } from "@/rules/world3d/spells/effect-timing";
import { PRISM_HUES } from "@/rules/world3d/spells/presentation-parts";
import { buildBolt, drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, strokeGlowLine, tracePath, type EffectPalette } from "./effect-brushes";
import { drawSolid } from "./draw-solid";
import { drawLeaf } from "./chips";
import { drawSheet } from "./light-shapes";
import { drawShard, SHARD_PALETTES } from "./shards";
import { drawGlassDome, drawGlassStrip } from "./paint-glass";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findStepField, hasCloud, listHotColors, listLobes, listMarks, measureArea, widenThin, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

type WashStep = StepOf<"wash">;
interface Wash { field: CastField; palette: EffectPalette; opensMs: number; lasts: number; random: () => number; isWall: boolean; isSwirled: boolean; figures: readonly ShownToken[] }
/// Далі за цю площу (м²) суцільний шар сховав би мапу.
const BROAD_AREA = 80;
/// У такій калюжі великі плями вже зливаються в прямокутник.
const POND_AREA = 20;
type WashDrawer = (ctx: CanvasRenderingContext2D, ms: number) => void;

const PLAIN_OPENS_MS = 420;
/// Слід на землі ховається під фігурою, тож має визирати з-під неї.
const PEEKS_OUT = 1.5;

/// Підлогу під стовпом світла освітлює він сам: калюжа під ним читалася б розпеченою головою комети.
const isLitByShaft = ({ look }: WashStep, show: CastShow) => look === "pool" && hasCloud(show, "shaft");

export const paintWash: StepPainter<"wash"> = (step, show, seed) => (isLitByShaft(step, show) ? [] : findAnchors(step, show)).map((anchor) => {
  const isBody = step.place !== "center";
  const field = findStepField(isBody && step.meters !== null ? Math.max(step.meters, anchor.radius * PEEKS_OUT / 1.5) : step.meters, anchor, show, isBody);
  const lasts = isSettlingDust(step, show) ? Math.min(step.lasts, SETTLES_MS) : step.lasts;
  const wash = { field, palette: show.presentation.palette, opensMs: step.opensMs ?? PLAIN_OPENS_MS, lasts, random: createRandom(seed + anchor.index * 53), isWall: show.isWall, isSwirled: hasCloud(show, "funnel"), figures: show.figures };
  return { layer: "ground", startsAt: anchor.startsAt, lasts, paint: isPetalLight(step, show) ? layPetalLight(wash) : WASHES[step.look](wash) };
});

const SETTLES_MS = 950;
/// Пил від приземлення сідає ще до того, як істота завмре: далі він лише ховав би її.
const isSettlingDust = ({ look }: WashStep, { presentation }: CastShow) => (look === "dust" || look === "blown") && presentation.steps.some(({ kind }) => kind === "body");
/// Де над зоною здіймаються пелюстки, там мʼяке світло, а не калюжа.
const isPetalLight = ({ look, place }: WashStep, { presentation }: CastShow) => look === "slick" && place === "center" && presentation.steps.some((step) => step.kind === "sparks" && step.chip === "petal" && step.form === "rise" && step.place === "center");

const PETAL_LIGHT_TUFTS = 7;
const layPetalLight = ({ field, palette, opensMs, lasts, random }: Wash): WashDrawer => {
  const tufts = scatterField(field, PETAL_LIGHT_TUFTS, random, field.meters * 0.3).map((spot) => ({ ...spot, size: field.meters * (0.5 + random() * 0.4), turn: random() * 6 }));
  return (ctx, ms) => {
    const shown = fadeInOut(ms, lasts, opensMs, lasts * 0.4) * (0.94 + 0.06 * Math.sin(ms / 900));
    for (const { across, share, ...spot } of listLobes(field)) {
      /// На темному камені тіні не видно, а на світлій траві вона дає світлу контраст.
      drawShade(ctx, spot, across * 1.25, palette.dark, 0.3 * share * shown);
      drawGlow(ctx, spot, across * 1.1, palette.body, 0.3 * share * shown);
      drawGlow(ctx, spot, across * 0.6, palette.core, 0.14 * share * shown);
    }
    for (const tuft of tufts) stampSprite(ctx, findSprite("mist", tuft.turn, [palette.body, palette.core]), { ...tuft, angle: tuft.turn + ms / 9000, alpha: 0.13 * shown });
  };
};

const spreadBlots = ({ field, random }: Wash, scale = 2.6) => {
  /// Далекий край клина широкий: рідкі плями там розпадаються на острівці.
  const area = measureArea(field), isCone = field.shape === "cone", count = Math.round(Math.min(64, Math.max(10, area * (isCone ? 1.5 : 0.8)))), size = Math.sqrt(area / count) * scale * (isCone ? 1.15 : 1);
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

const LIGHT_TUFTS = 9;
/// Велике світло з однієї точки видно по тінях: без них широке сяйво читалося пласкою плямою.
const SHADOWING_METERS = 8;
function castTokenShadows(ctx: CanvasRenderingContext2D, source: Spot, figures: readonly ShownToken[], reach: number, alpha: number): void {
  ctx.save();
  for (const { x, y, radius } of figures) {
    const away = Math.hypot(x - source.x, y - source.y);
    if (away < radius || away > reach) continue;
    const along = { x: (x - source.x) / away, y: (y - source.y) / away }, long = radius * (2.2 + 2.6 * away / reach), tip = { x: x + along.x * long, y: y + along.y * long };
    const shade = ctx.createLinearGradient(x, y, tip.x, tip.y);
    shade.addColorStop(0, "rgba(10, 8, 4, 1)");
    shade.addColorStop(1, "rgba(10, 8, 4, 0)");
    ctx.fillStyle = shade;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    tracePath(ctx, [{ x: x - along.y * radius * 0.9, y: y + along.x * radius * 0.9 }, { x: tip.x - along.y * radius * 1.3, y: tip.y + along.x * radius * 1.3 }, { x: tip.x + along.y * radius * 1.3, y: tip.y - along.x * radius * 1.3 }, { x: x + along.y * radius * 0.9, y: y - along.x * radius * 0.9 }]);
    ctx.fill();
  }
  ctx.restore();
}

const layLight = ({ field, palette, opensMs, lasts, isWall, figures }: Wash): WashDrawer => (ctx, ms) => {
  if (isWall) return drawSheet(ctx, ms, field, { opensMs, lasts }, palette, 0.85);
  const hot = listHotColors(palette), grown = easeOut(ms / opensMs), shown = fadeInOut(ms, lasts, opensMs * 0.6, lasts * 0.4), isBroad = field.shape === "circle" && field.meters > 3.2;
  for (const { across, share, ...spot } of listLobes(field)) {
    drawGlow(ctx, spot, across * grown * 1.25, palette.edge, 0.4 * share * shown);
    /// Посередині широкого кола друга пляма робить лампу.
    if (!isBroad) drawGlow(ctx, spot, across * grown * 0.85, palette.body, 0.35 * share * shown);
  }
  if (field.shape !== "circle") return;
  if (field.meters > SHADOWING_METERS) castTokenShadows(ctx, field.centre, figures, field.meters * grown, 0.62 * shown);
  /// Край світла рваний і нерівний: рівний обруч читається намальованим значком.
  for (let tuft = 0; tuft < LIGHT_TUFTS; tuft++) {
    const angle = tuft * 2.4 + ms / 5200, far = field.meters * grown * (0.72 + (tuft * 0.618 % 1) * 0.24);
    stampSprite(ctx, findSprite("mist", tuft, hot), { x: field.centre.x + Math.cos(angle) * far, y: field.centre.y + Math.sin(angle) * far, size: field.meters * (0.55 + (tuft * 0.38 % 1) * 0.5), stretch: 0.62, angle: angle + Math.PI / 2, alpha: (isBroad ? 0.5 : 0.1) * shown });
  }
};

/// Вал розпластується об край квадрата; те, що пішло назад за його початок, не малюється.
function pressIntoSquare({ origin, angle, meters, width }: CastField, spot: Spot): Spot | null {
  const { x: along, y: aside } = turnPoint(spot.x - origin.x, spot.y - origin.y, -angle);
  if (along < 0) return null;
  const pressed = turnPoint(Math.min(meters, along), Math.max(-width / 2, Math.min(width / 2, aside)), angle);
  return { x: origin.x + pressed.x, y: origin.y + pressed.y };
}

const FRONT_PUFF_METERS = 0.75;
const MOST_FRONT_PUFFS = 64;
/// Хвиля — це вал збитого повітря й пилу з рваним краєм, а не обруч. Від кола вона йде з середини, від кожної іншої зони — з її початку й лише в її межах.
const layRing = ({ field, palette, lasts, random }: Wash): WashDrawer => {
  const isRound = field.shape === "circle", isSquare = field.shape === "square", hub = findHub(field), widest = field.meters * (isRound ? 1 : 1.15), count = Math.round(Math.min(MOST_FRONT_PUFFS, Math.max(14, widest * Math.PI * 2 / FRONT_PUFF_METERS))), hot = listHotColors(palette);
  const puffs = Array.from({ length: count }, (_, index) => ({ angle: (index + random() * 2.4) / count * Math.PI * 2, reach: 0.74 + random() * 0.3, variant: Math.floor(random() * 4), turn: random() * 6.28, size: 0.6 + random() * 1.1, keeps: 0.6 + random() * 0.4, lean: (random() - 0.5) * 2.2, isLicking: random() < 0.2 }));
  return (ctx, ms) => {
    const grown = easeOut(ms / lasts), far = widest * (0.12 + 0.88 * grown), arc = far * Math.PI * 2 / count;
    ctx.save();
    if (!isRound && !isSquare) {
      ctx.beginPath();
      tracePath(ctx, outlineField(field));
      ctx.clip();
    }
    drawShade(ctx, hub, far * 2.5, palette.dark, 0.22 * smooth(lasts, lasts * 0.3, ms));
    for (const { angle, reach, variant, turn, size, keeps, lean, isLicking } of puffs) {
      const shown = smooth(lasts * keeps, lasts * keeps * 0.3, ms), wide = Math.max(arc * 2.2, Math.min(0.9, widest * 0.4)) * size, place = { x: hub.x + Math.cos(angle) * far * reach, y: hub.y + Math.sin(angle) * far * reach }, spot = isSquare ? pressIntoSquare(field, place) : place;
      if (!spot) continue;
      stampSprite(ctx, findSprite("mist", variant, hot), { ...spot, size: wide * 1.8, angle: turn + grown, alpha: 0.6 * shown });
      /// Вал рветься як попало: лише подекуди язик вихоплюється вперед.
      if (isLicking) stampSprite(ctx, findSprite("tongue", variant, hot), { ...spot, size: wide * 1.3, stretch: 0.7, angle: angle + lean, alpha: 0.42 * shown, isGlow: true });
    }
    ctx.restore();
  };
};

interface Crack { points: Spot[]; bornAt: number }

/// Тріщини й коріння: ламані від середини назовні, з меншими гілками.
function spreadCracks({ field, random, opensMs }: Pick<Wash, "field" | "random" | "opensMs">, ways: number, reach: number): Crack[] {
  const { centre } = field, isAround = field.shape === "circle" || field.shape === "square", far = field.shape === "square" ? reach * 0.6 : reach;
  return Array.from({ length: ways }, (_, way) => {
    const angle = isAround ? (way + random() * 0.85) / ways * Math.PI * 2 : field.angle + (random() - 0.5) * 0.9;
    const start = isAround ? centre : field.origin, length = far * (0.65 + random() * 0.35);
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
  const { palette, field, opensMs, lasts, random } = wash, count = Math.min(MOST_FISSURES, Math.max(1, Math.round(field.shape === "line" ? field.meters / 6 : measureArea(field) / 20)));
  /// Єдина тріщина розходиться з-під самої фігури, тож мусить сягати далі за її край.
  const reach = count === 1 ? field.meters * 1.15 : Math.min(2, field.meters * 0.7);
  const cracks = scatterField(field, count, random, reach).flatMap((spot) => spreadCracks({ ...wash, field: aimCracks(field, spot, reach) }, field.shape === "circle" ? 3 + Math.floor(random() * 2) : 2 + Math.floor(random() * 2), reach * (0.6 + random() * 0.4)).map((crack) => ({ ...crack, bornAt: crack.bornAt + opensMs * 3 * findFrontTime(spot.share) })));
  /// Біля осередку розлом ширший і до країв сходить нанівець.
  const roots = cracks.map(({ points, bornAt }) => ({ points: points.slice(0, Math.ceil(points.length * 0.45)), bornAt }));
  return (ctx, ms) => {
    const kept = smooth(lasts, lasts * 0.5, ms), heat = smooth(lasts * 0.2, 0, ms);
    strokeGrown(ctx, cracks, ms, opensMs, [["#e6d6bd", 0.1, 2.6, 0.2 * kept], ["#120d0b", 0.05, 1.3, 0.5 * kept], [palette.body, 0.05, 1.4, 0.7 * heat, true]]);
    strokeGrown(ctx, roots, ms, opensMs, [["#120d0b", 0.11, 2.2, 0.5 * kept], [palette.body, 0.06, 1.6, 0.8 * heat, true]]);
  };
};

/// У спрямованій зоні ґрунт колеться вперед, а не назад на заклинача.
const aimCracks = (field: CastField, spot: Spot, reach: number): CastField => field.shape === "circle" ? placeField({ shape: "circle", sizeFeet: reach / METERS_PER_FOOT, angle: 0 }, spot)
  : { ...field, shape: "cone", origin: spot, angle: Math.hypot(spot.x - field.origin.x, spot.y - field.origin.y) > 0.3 && field.shape === "cone" ? Math.atan2(spot.y - field.origin.y, spot.x - field.origin.x) : field.angle };

const ROOT_CLUMP_METERS = 2.6;
const MOST_CLUMPS = 18;
const layRoots = (wash: Wash): WashDrawer => {
  const { palette, field, opensMs, lasts, random } = wash, isStrip = field.shape === "line", isWide = isStrip || field.meters > ROOT_CLUMP_METERS * 2, clumpMeters = isStrip ? field.width * 0.8 : ROOT_CLUMP_METERS;
  /// Велика зона заростає окремими кущами: один пучок на всю галявину виглядав би променями.
  const clumps = isWide ? scatterField(field, Math.min(MOST_CLUMPS, Math.round(isStrip ? field.meters / clumpMeters * 1.6 : measureArea(field) / 24)), random, 0.5).map((spot) => aimCracks({ ...field, shape: "circle" }, spot, clumpMeters)) : [field];
  const roots = clumps.flatMap((clump) => spreadCracks({ ...wash, field: clump }, isWide ? 5 : Math.round(Math.min(18, 7 + field.meters)), isWide ? clumpMeters * (0.6 + random() * 0.6) : field.meters * 0.95));
  const leaves = roots.flatMap(({ points, bornAt }) => points.filter((_, index) => index % 4 === 3).map((spot, index) => ({ ...spot, bornAt: bornAt + opensMs * (index + 1) * 0.3, angle: random() * 7, size: 0.16 + random() * 0.16 })));
  return (ctx, ms) => {
    const kept = smooth(lasts, lasts * 0.7, ms);
    strokeGrown(ctx, roots, ms, opensMs, [["#0c0a06", 0.2, 3.6, 0.3 * kept], [palette.dark, 0.12, 2.2, 0.9 * kept], [palette.edge, 0.07, 1.2, 0.8 * kept], [palette.body, 0.025, 0.8, 0.6 * kept]]);
    for (const leaf of leaves) drawLeaf(ctx, leaf, leaf.size * easeOut((ms - leaf.bornAt) / 300), palette, kept);
  };
};

/// Звідки зону розносить: із середини кола або з рук заклинача.
const findHub = ({ shape, centre, origin }: CastField) => (shape === "circle" ? centre : origin);

const layDust = (wash: Wash): WashDrawer => {
  const { palette, lasts, field } = wash, hub = findHub(field), isBroad = measureArea(field) > BROAD_AREA, puffs = spreadBlots(wash, isBroad ? 2.1 : 2.9), colors = [mixColors(palette.dark, "#6b6156", 0.5), mixColors(palette.body, "#b3a38a", 0.7)];
  return (ctx, ms) => {
    const out = easeOut(ms / lasts);
    for (const puff of puffs) stampSprite(ctx, findSprite("smoke", puff.variant, colors), { x: mix(hub.x, puff.x, 0.35 + out * 0.8), y: mix(hub.y, puff.y, 0.35 + out * 0.8), size: puff.size * (0.6 + out * 0.7), angle: puff.turn + out, alpha: (isBroad ? 0.23 : 0.55) * fadeInOut(ms, lasts, 160, lasts * 0.7) });
  };
};

const CONE_HALF_TURN = 0.46;

/// Здмухнуте: смуги пилу, що розлітаються від середини або мчать у бік зони.
const layBlown = (wash: Wash): WashDrawer => {
  const { palette, lasts, field, random } = wash, dust = layDust(wash);
  /// Під вихором пил закручений ним самим: прямі смуги врізнобіч читалися б вибухом.
  if (wash.isSwirled) return dust;
  const hub = findHub(field), isStraight = field.shape === "line" || field.shape === "square";
  /// Порив — рваний пил, що стелиться від осередку: рівні риски читалися спицями.
  const gusts = Array.from({ length: 30 }, (_, index) => (index + random()) / 30).map((place, variant) => ({ angle: field.shape === "circle" ? place * Math.PI * 2 : field.angle + (isStraight ? 0 : (place * 2 - 1) * CONE_HALF_TURN), lane: isStraight ? (place - 0.5) * field.width : 0, from: 0.1 + random() * 0.45, long: 0.3 + random() * 0.45, wide: 0.12 + random() * 0.16, bend: (random() - 0.5) * 0.5, late: random() * 0.25, variant }));
  return (ctx, ms) => {
    dust(ctx, ms);
    for (const { angle, lane, from, long, wide, bend, late, variant } of gusts) {
      const life = (ms / lasts - late) / (1 - late);
      if (life <= 0 || life >= 1) continue;
      const out = easeOut(life), away = angle + bend * out, far = field.meters * mix(from, 0.72 + from * 0.5, out), size = field.meters * long * (0.6 + out);
      stampSprite(ctx, findSprite(variant % 3 ? "mist" : "smoke", variant, [palette.edge, palette.body, palette.core]), { x: hub.x - Math.sin(angle) * lane + Math.cos(away) * far, y: hub.y + Math.cos(angle) * lane + Math.sin(away) * far, size, angle: away, stretch: wide * (1 + out), alpha: 0.6 * smooth(0, 0.12, life) * smooth(1, 0.3, life) });
    }
  };
};

const layLiquid = (isClear: boolean) => (wash: Wash): WashDrawer => {
  /// Рівна смуга — слід розряду чи променя, а не вода: тонша, прозоріша й без кіл.
  const { palette, lasts, opensMs, field, random } = wash, isTrace = isClear && field.shape === "line";
  /// Широка зона вкривається калюжами, між якими видно мапу.
  const isBroad = measureArea(field) > BROAD_AREA;
  const film = layBlots(wash, isClear ? [palette.edge, palette.body] : [palette.dark, mixColors(palette.dark, palette.edge, 0.7)], isTrace ? 0.3 : isClear ? 0.62 : 0.6, isTrace ? 1.7 : isBroad ? 1.75 : measureArea(field) > POND_AREA ? 2.1 : 3);
  if (isTrace) return film;
  const ripples = scatterField(field, Math.round(Math.min(14, 3 + field.meters)), random, 0.3).map((spot) => ({ ...spot, phase: random(), size: Math.min(1, field.meters * 0.35) * (0.5 + random() * 0.8) }));
  return (ctx, ms) => {
    film(ctx, ms);
    const kept = smooth(lasts, lasts * 0.65, ms) * smooth(opensMs * 0.5, opensMs, ms);
    ctx.save();
    ctx.strokeStyle = palette.core;
    ctx.lineWidth = widenThin(ctx, 0.05, 1.1);
    for (const { x, y, phase, size } of ripples) {
      const turn = (ms / 1500 + phase) % 1;
      ctx.globalAlpha = 0.42 * kept * fadeInOut(turn, 1, 0.15, 0.7);
      ctx.beginPath();
      ctx.arc(x, y, size * (0.15 + turn), phase * 6, phase * 6 + (isClear ? 2.9 : 2.2));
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
    drawShade(ctx, field.centre, field.meters * 2.3, palette.dark, 0.6 * shown);
    /// Низькі муровані стіни: тінь, темний бік і освітлений верх.
    const wide = widenThin(ctx, 0.16, 3.4), stone = mixColors(palette.body, "#8d8478", 0.45);
    ctx.save();
    ctx.lineJoin = "round";
    for (const [shift, width, color, alpha] of [[0.9, 1.15, "#000000", 0.5], [0.3, 1, mixColors(palette.dark, stone, 0.3), 1], [-0.2, 0.72, stone, 1], [-0.42, 0.2, palette.core, 0.7]] as const) {
      ctx.save();
      ctx.translate(shift * wide * 0.6, shift * wide);
      ctx.globalAlpha *= alpha * shown;
      ctx.strokeStyle = color;
      ctx.lineWidth = wide * width;
      ctx.beginPath();
      for (const line of lines) tracePath(ctx, line);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };
};

const WASHES: Record<WashStep["look"], (wash: Wash) => WashDrawer> = {
  scorch: layScorch, frost: layFrost, light: layLight, ring: layRing, roots: layRoots, slick: layLiquid(false), pool: layLiquid(true), dust: layDust, blown: layBlown, maze: layMaze, cracks: layCracks,
};

const BREAK_MS = 420;
/// Рідше за це стіна розпадається на окремі камені.
const WALL_CRYSTALS_PER_METER = 5;

/// Кристали беруть зону закляття; з `meters` вони ростуть купою біля кожної цілі.
export const paintCrystals: StepPainter<"crystals"> = (step, show, seed) => {
  const isPile = step.meters !== undefined && !show.isWall, matter = step.matter ?? "ice";
  return findAnchors({ ...step, place: isPile && show.marks.length ? "targets" : "center" }, show).map((anchor) => {
    const field = findStepField(step.meters ?? null, anchor, show, isPile), random = createRandom(seed + anchor.index * 29);
    /// Скалки конуса пролітають над полем і лише тоді влучають у землю.
    const isFlying = !isPile && !show.isWall && matter !== "stone" && (field.shape === "cone" || field.shape === "line");
    const spots = scatterField(field, show.isWall ? Math.max(step.amount, Math.round(field.meters * WALL_CRYSTALS_PER_METER)) : step.amount, random, step.size * 0.4).map((spot) => {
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
          if (matter === "stone") { raiseSpike(ctx, { ...spot, length }, show.presentation.palette, alpha, broken); continue; }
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

const TALLEST_SPIKE = 1.9;
/// Камʼяний шпиль росте з землі: лежачий плаский ромб читався б папером.
function raiseSpike(ctx: CanvasRenderingContext2D, { x, y, angle, slim, length }: Spot & { angle: number; slim: number; length: number }, palette: EffectPalette, alpha: number, broken: number): void {
  const tall = Math.min(TALLEST_SPIKE, length), wide = tall * (0.9 + slim * 3.4);
  drawSolid(ctx, { form: "shard", matter: "stone", tint: mixColors("#b3a591", palette.dark, slim), trim: palette.edge, core: palette.core }, {
    x, y, height: tall * 0.32, datum: 0, yaw: angle * 3, pitch: Math.sin(angle * 5) * 0.32, roll: Math.cos(angle * 7) * 0.32, size: [wide, tall, wide], alpha, broken: Math.min(1, broken), isBuried: true,
  });
}

export const paintStrands: StepPainter<"strands"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const field = findStepField(null, anchor, show, false), random = createRandom(seed), palette = show.presentation.palette;
  const grow = { web: weaveWeb, vines: growVines, thorns: growBrambles }[step.form], paint = grow(field, step, palette, random);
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
    const kept = smooth(step.lasts, step.lasts - 700, ms), thrown = easeOut(ms / WEB_ANCHORS_MS), filled = (ms - WEB_ANCHORS_MS * 0.8) / WEB_FILLS_MS * rounds * spokes;
    /// Кинутий жмут шовку розгортається з осередку ще до того, як натягнуться нитки.
    for (const spot of veil) stampSprite(ctx, findSprite("mist", spot.variant, [palette.edge, palette.core]), { x: mix(hub.x, spot.x, thrown), y: mix(hub.y, spot.y, thrown), size: reach * (0.35 + thrown * 0.35), angle: spot.turn + thrown, alpha: 0.55 * smooth(0, 60, ms) * smooth(WEB_ANCHORS_MS * 1.7, WEB_ANCHORS_MS * 0.5, ms) });
    for (const spot of veil) stampSprite(ctx, findSprite("mist", spot.variant, [palette.edge, palette.core]), { ...spot, size: field.width * 0.36, angle: spot.turn, alpha: 0.5 * kept * smooth(WEB_ANCHORS_MS + spot.share * WEB_FILLS_MS, WEB_ANCHORS_MS + 500 + spot.share * WEB_FILLS_MS, ms) });
    ctx.save();
    ctx.lineCap = "round";
    ctx.beginPath();
    ends.forEach((_, spoke) => {
      const grown = easeOut((ms - spoke * 14) / WEB_ANCHORS_MS);
      if (grown <= 0) return;
      tracePath(ctx, Array.from({ length: 9 }, (_, part) => at(spoke, part / 8 * grown)));
    });
    strokeThread(ctx, step.width * 1.4, 1.6, kept);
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

const findGrowingField = (field: CastField, { within }: StepOf<"strands">): CastField => within ? { ...field, shape: "circle", centre: field.centre, meters: Math.min(field.meters, within) } : field;

/// Лози звиваються з землі й розгалужуються листям.
function growVines(field: CastField, step: StepOf<"strands">, palette: EffectPalette, random: () => number): WashDrawer {
  const vines = scatterField(findGrowingField(field, step), Math.min(step.amount, 64), random, 0.6).map((spot) => {
    let angle = random() * Math.PI * 2;
    const bend = (random() - 0.5) * 0.9, length = 1 + random() * 1.3, points: Spot[] = [spot];
    for (let step = 0; step < 9; step++) {
      const last = points[points.length - 1];
      angle += bend * 0.6 + (random() - 0.5) * 0.5;
      points.push({ x: last.x + Math.cos(angle) * length / 9, y: last.y + Math.sin(angle) * length / 9 });
    }
    return { points, bornAt: 700 * findFrontTime(spot.share) + random() * 200, buds: [2, 4, 6, 8].map((at) => ({ ...points[at], angle: random() * 6.3, size: 0.17 + random() * 0.15, bornAt: at * 55 })) };
  });
  /// До кінчика пагін тоншає.
  const stems = vines.map(({ points, bornAt }) => ({ points: points.slice(0, 6), bornAt }));
  return (ctx, ms) => {
    const kept = smooth(step.lasts, step.lasts - 700, ms);
    strokeGrown(ctx, vines, ms, 650, [["#0c0a06", step.width * 2.2, 4, 0.26 * kept], [palette.dark, step.width * 1.1, 2.4, kept], [mixColors(palette.edge, palette.body, 0.5), step.width * 0.7, 1.4, kept]]);
    strokeGrown(ctx, stems, ms, 650, [[palette.dark, step.width * 1.9, 3.4, kept], [palette.edge, step.width * 1.3, 2.2, kept], [mixColors(palette.body, palette.core, 0.6), step.width * 0.45, 0.9, 0.9 * kept]]);
    for (const { buds, bornAt } of vines) for (const bud of buds) {
      const grown = easeOut((ms - bornAt - bud.bornAt) / 260);
      if (grown > 0) drawLeaf(ctx, bud, bud.size * grown, palette, kept);
    }
  };
}

const CANE_PARTS = 10;
const CANE_MS = 650;
const BARB_METERS = 0.42;
const CANES = 3;

/// Терен — сплетені батоги з шипами й тінню: рівні обводки читалися паличками чи хробаками, тож кожен батіг звужується в гостряк.
function growBrambles(field: CastField, step: StepOf<"strands">, palette: EffectPalette, random: () => number): WashDrawer {
  const clumps = scatterField(findGrowingField(field, step), Math.ceil(Math.min(step.amount, 90) * 0.8 / CANES), random, 0.6);
  const canes = clumps.flatMap((clump) => Array.from({ length: CANES }, () => {
    const spot = { x: clump.x + (random() - 0.5) * 1.2, y: clump.y + (random() - 0.5) * 1.2 };
    let angle = random() * Math.PI * 2, x = 0, y = 0;
    const bend = (random() < 0.5 ? -1 : 1) * (0.08 + random() * 0.24), turnsAt = 3 + Math.floor(random() * 5), part = (2 + random() * 1.8) / CANE_PARTS, points: Spot[] = [{ x, y }], normals: Spot[] = [];
    for (let grown = 0; grown < CANE_PARTS; grown++) {
      angle += (grown < turnsAt ? bend : -bend * 1.6) + (random() - 0.5) * 0.3;
      normals.push({ x: -Math.sin(angle), y: Math.cos(angle) });
      points.push({ x: x += Math.cos(angle) * part, y: y += Math.sin(angle) * part });
    }
    normals.push(normals[CANE_PARTS - 1]);
    const middle = points[CANE_PARTS / 2];
    return { normals, points: points.map((point) => ({ x: spot.x + point.x - middle.x, y: spot.y + point.y - middle.y })), bornAt: CANE_MS * findFrontTime(clump.share) + random() * 200 };
  }));
  const leaves = canes.filter((_, index) => index % 3 === 0).map(({ points, bornAt }) => ({ ...points[3 + Math.floor(random() * 5)], angle: random() * 6.3, size: 0.14 + random() * 0.14, bornAt: bornAt + CANE_MS }));
  const half = step.width * 0.6, thorn = mixColors(palette.body, palette.core, 0.4);
  const traceCane = (ctx: CanvasRenderingContext2D, { points, normals }: (typeof canes)[number], shown: number) => {
    const side = (way: number) => points.slice(0, shown).map(({ x, y }, index) => {
      const out = way * half * (1 - index / (shown - 1));
      return { x: x + normals[index].x * out, y: y + normals[index].y * out };
    });
    ctx.beginPath();
    tracePath(ctx, [...side(1), ...side(-1).reverse()]);
    ctx.closePath();
  };
  return (ctx, ms) => {
    const kept = smooth(step.lasts, step.lasts - 700, ms);
    const grown = canes.map((cane) => ({ cane, shown: Math.ceil(cane.points.length * Math.min(1, (ms - cane.bornAt) / CANE_MS)) })).filter(({ shown }) => shown > 1);
    ctx.save();
    ctx.lineJoin = "round";
    ctx.globalAlpha *= kept * 0.4;
    ctx.translate(0.16, 0.2);
    ctx.fillStyle = "#000000";
    for (const { cane, shown } of grown) { traceCane(ctx, cane, shown); ctx.fill(); }
    ctx.restore();
    ctx.save();
    ctx.lineJoin = "round";
    ctx.globalAlpha *= kept;
    ctx.strokeStyle = "#0c0a06";
    ctx.lineWidth = widenThin(ctx, 0.05, 1.2);
    for (const { cane, shown } of grown) {
      ctx.fillStyle = thorn;
      ctx.beginPath();
      for (let node = 1; node < shown - 1; node++) {
        const spot = cane.points[node], normal = cane.normals[node], way = node % 2 ? 1 : -1, long = BARB_METERS * (1 - node * 0.06);
        tracePath(ctx, [{ x: spot.x - normal.y * 0.08, y: spot.y + normal.x * 0.08 }, { x: spot.x + (normal.x * way + normal.y * 0.6) * long, y: spot.y + (normal.y * way - normal.x * 0.6) * long }, { x: spot.x + normal.y * 0.08, y: spot.y - normal.x * 0.08 }]);
        ctx.closePath();
      }
      ctx.stroke();
      ctx.fill();
      ctx.fillStyle = palette.dark;
      traceCane(ctx, cane, shown);
      ctx.stroke();
      ctx.fill();
    }
    ctx.restore();
    strokeGrown(ctx, canes.map(({ points, bornAt }) => ({ points: points.slice(0, 7), bornAt })), ms, CANE_MS, [[palette.edge, half * 0.5, 0.9, 0.85 * kept]]);
    for (const leaf of leaves) drawLeaf(ctx, leaf, leaf.size * easeOut((ms - leaf.bornAt) / 300), palette, kept);
  };
}

/// Розломи від осередку під ноги кожній цілі: ламаються на ходу, розходяться гілками й світяться зсередини.
function paintReach(step: StepOf<"crack">, anchor: Anchor, show: CastShow, seed: number): Painting {
  const random = createRandom(seed), { body, core } = show.presentation.palette, wide = step.width * 0.4, growsMs = Math.min(900, step.lasts * 0.35);
  const cracks = listMarks(show).flatMap((mark) => Array.from({ length: step.ways }, (_, way) => {
    const angle = Math.atan2(mark.y - anchor.y, mark.x - anchor.x), long = Math.max(0.2, Math.hypot(mark.x - anchor.x, mark.y - anchor.y) - mark.radius * 0.4), aside = (way - (step.ways - 1) / 2) * 0.24, parts = Math.max(4, Math.round(long / 0.28));
    return { bornAt: random() * 160, points: Array.from({ length: parts + 1 }, (_, part): Spot => { const share = part / parts, far = long * share, off = aside * Math.sin(Math.PI * Math.min(1, share * 1.3)) + (part && part < parts ? (random() - 0.5) * 0.26 : 0); return { x: anchor.x + Math.cos(angle) * far - Math.sin(angle) * off, y: anchor.y + Math.sin(angle) * far + Math.cos(angle) * off }; }) };
  }));
  return {
    layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const kept = smooth(step.lasts, step.lasts * 0.75, ms), ember = step.ember * kept * (0.8 + 0.2 * Math.sin(ms / 160));
      strokeGrown(ctx, cracks, ms, growsMs, [["#c8b8a0", wide * 1.5, 4, 0.22 * kept], ["#070504", wide, 2.6, 0.85 * kept], [body, wide * 0.55, 1.6, 0.8 * ember, true], [core, wide * 0.2, 0.8, ember, true]]);
    },
  };
}

/// `width` розлому — частка від звичайного, а не метри.
const FISSURE_METERS = 0.1;
export const paintCrack: StepPainter<"crack"> = (step, show, seed) => findAnchors({ ...step, place: "center" }, show).map((anchor) => {
  const field = findStepField(show.field ? null : step.meters, anchor, show, false), growsMs = Math.min(900, step.lasts * 0.35);
  const cracks = spreadCracks({ field, random: createRandom(seed), opensMs: growsMs }, step.ways, field.meters);
  if (step.course === "reach") return paintReach(step, anchor, show, seed);
  const shown = step.course === "converge" ? cracks.map(({ points }) => ({ points: [...points].reverse(), bornAt: 0 })) : cracks;
  const { body, core } = show.presentation.palette, wide = step.width * FISSURE_METERS, roots = cracks.map(({ points }) => ({ points: points.slice(0, Math.ceil(points.length * 0.5)), bornAt: 0 }));
  return {
    layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const kept = smooth(step.lasts, step.lasts * 0.75, ms), ember = step.ember * kept * (0.8 + 0.2 * Math.sin(ms / 160));
      strokeGrown(ctx, shown, ms, growsMs, [["#c8b8a0", wide * 2.2, 4, 0.22 * kept], ["#070504", wide * 0.8, 2, 0.75 * kept], [body, wide * 0.6, 2, 0.8 * ember, true]]);
      /// Біля осередку розлом розкритий ширше й до країв сходить нанівець.
      strokeGrown(ctx, roots, ms, growsMs, [["#070504", wide * 1.4, 2.8, 0.8 * kept], [body, wide, 2, 0.8 * ember, true], [core, wide * 0.35, 1, ember, true]]);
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
    ctx.fillStyle = mixColors(isMolten ? "#140a07" : "#38322c", isMolten ? mixColors(palette.edge, "#3a1a10", 0.55) : "#b9ae9e", Math.min(1, Math.max(0, lit)));
    ctx.beginPath();
    tracePath(ctx, [corner, next, { x: -size * 0.06, y: -size * 0.08 }]);
    ctx.fill();
  });
  ctx.restore();
  if (!isMolten) return;
  /// Крізь темну кірку проступає жар.
  stampSprite(ctx, findSprite("flame", turn, listHotColors(palette)), { x, y, size: size * 0.95, angle: turn, alpha: 0.7 * alpha, isGlow: true });
  drawGlow(ctx, { x, y }, size * 1.7, palette.body, 0.5 * alpha);
}

export type SurfaceStep = StepOf<"surface">;

/// Скло навколо фігури лишає її видимою: читаються самі краї.
/// Стіна згори — це товста смуга з тінню від висоти, купол — круг із бліком, плита лежить пласко.
export const paintSurface: StepPainter<"surface"> = (step, show, seed) => findAnchors(step, show).flatMap((anchor) => {
  const isBody = step.place !== "center", palette = show.presentation.palette, random = createRandom(seed + anchor.index);
  const line = !isBody && show.field?.shape === "line" ? show.field : null, field = step.form === "upright" ? line : null, scale = isBody ? anchor.radius / 0.5 : 1;
  const parts = Array.from({ length: step.count }, (_, index) => ({ turn: step.turn + index / step.count * Math.PI * 2, variant: Math.floor(random() * 4), shift: random() }));
  const paint = (ctx: CanvasRenderingContext2D, ms: number) => {
    const opened = easeOut(ms / Math.min(600, step.lasts * 0.35)), shown = fadeInOut(ms, step.lasts, 200, Math.min(700, step.lasts * 0.35)) * (step.look === "glass" ? 1 : Math.min(1, step.opacity + 0.25));
    if (step.look === "prism") return drawPrismLayer(ctx, anchor, show.field, step, shown, opened);
    if (step.form === "dome") return (step.look === "glass" ? drawGlassDome : drawDome)(ctx, anchor, (step.radius || step.width / 2) * scale * mix(0.4, 1, opened), step, palette, shown, ms);
    if (isBody && step.form === "upright" && (step.look === "rock" || step.radius * scale < anchor.radius)) return wrapBody(ctx, anchor, step, palette, shown, opened, ms);
    if (field) return drawWallStrip(ctx, field.origin, { ...step, width: field.meters * opened }, field.angle, palette, shown, ms, 0);
    for (const { turn, variant } of parts) {
      const away = step.radius * scale * (step.motion === "close" ? mix(2, 1, opened) : 1), angle = turn + (step.motion === "sweep" || step.motion === "roll" ? opened * 1.6 : 0);
      const middle = { x: anchor.x + Math.cos(angle) * away, y: anchor.y + Math.sin(angle) * away };
      const width = step.width * scale * opened, along = angle + Math.PI / 2, start = { x: middle.x - Math.cos(along) * width / 2, y: middle.y - Math.sin(along) * width / 2 };
      if (step.form === "plate" && (step.look === "rock" || step.look === "crater")) { drawTornSoil(ctx, anchor, { across: width, deep: step.height * scale, turn: line?.angle ?? along }, palette, shown); continue; }
      if (step.form === "upright" && step.look === "murk" && step.bend > CLOSED_BEND) { drawWallRing(ctx, middle, { ...step, width }, palette, shown, ms, variant); continue; }
      if (step.form === "plate" && line) { drawWallStrip(ctx, line.origin, { ...step, width: line.meters * opened, height: 0 }, line.angle, palette, shown, ms, variant, step.height * scale); continue; }
      drawWallStrip(ctx, start, { ...step, width, height: step.form === "plate" ? 0 : step.height * scale }, along, palette, shown, ms, variant, step.form === "plate" ? step.height * scale : undefined);
    }
  };
  return [{ layer: isBody ? findBodyLayer(anchor) : "ground", startsAt: anchor.startsAt, lasts: step.lasts, paint }];
});

const PRISM_STRIPE_METERS = 0.26;
/// Згори сім шарів — це сім кольорових смуг поруч: уздовж стіни або кільцями купола.
function drawPrismLayer(ctx: CanvasRenderingContext2D, anchor: Anchor, field: CastField | null, { band = 0, radius, width, form }: SurfaceStep, alpha: number, opened: number): void {
  ctx.save();
  ctx.globalAlpha *= alpha * 0.75;
  ctx.strokeStyle = PRISM_HUES[band];
  ctx.lineWidth = widenThin(ctx, PRISM_STRIPE_METERS, 2);
  ctx.beginPath();
  if (form === "dome") ctx.arc(anchor.x, anchor.y, Math.max(0.1, ((field?.shape === "circle" ? field.meters : width / 2) + radius) * opened), 0, Math.PI * 2);
  else {
    const line = field?.shape === "line" ? field : null, angle = line?.angle ?? 0, long = (line?.meters ?? width) * opened;
    const from = line?.origin ?? { x: anchor.x - long / 2, y: anchor.y };
    const start = { x: from.x - Math.sin(angle) * radius, y: from.y + Math.cos(angle) * radius };
    ctx.moveTo(start.x, start.y);
    ctx.lineTo(start.x + Math.cos(angle) * long, start.y + Math.sin(angle) * long);
  }
  ctx.stroke();
  ctx.restore();
}

const CLOSED_BEND = 6;
const RING_PARTS = 12;
/// Замкнена завіса згори — коло довкола місця, а не смуга впоперек нього.
function drawWallRing(ctx: CanvasRenderingContext2D, middle: Spot, step: SurfaceStep, palette: EffectPalette, alpha: number, ms: number, variant: number): void {
  const radius = step.width / step.bend, part = Math.PI * 2 / RING_PARTS;
  for (let index = 0; index < RING_PARTS; index++) {
    const start = { x: middle.x + Math.cos(index * part) * radius, y: middle.y + Math.sin(index * part) * radius };
    drawWallStrip(ctx, start, { ...step, width: 2 * radius * Math.sin(part / 2) }, (index + 0.5) * part + Math.PI / 2, palette, alpha, ms, variant + index);
  }
}

const SOIL_CLODS = 34;
/// Зрушений ґрунт має рваний край і грудки: рівна плита читалася килимом.
function drawTornSoil(ctx: CanvasRenderingContext2D, middle: Spot, { across, deep, turn }: { across: number; deep: number; turn: number }, palette: EffectPalette, alpha: number): void {
  const colors = [mixColors(palette.dark, "#201a16", 0.4), mixColors(palette.dark, palette.edge, 0.5), mixColors(palette.edge, "#6b6156", 0.35)];
  for (let clod = 0; clod < SOIL_CLODS; clod++) {
    const far = Math.sqrt((clod + 0.5) / SOIL_CLODS) * 0.42, seat = turnPoint(Math.cos(clod * 2.4) * far * across, Math.sin(clod * 2.4) * far * deep, turn), size = across * (0.2 + (clod * 0.618 % 1) * 0.16);
    stampSprite(ctx, findSprite("blot", clod, colors), { x: middle.x + seat.x, y: middle.y + seat.y, size, angle: clod * 1.9, alpha: 0.75 * alpha });
  }
}

const SURFACE_SPRITES = { weave: "mist", cloth: "mist", murk: "smoke", rock: "blot", crater: "blot", pane: "glow", glass: "glow", prism: "glow" } as const;

const CRUSTS = 17;
/// Камʼяна шкіра наростає брилками різного розміру по краю фігури, з просвітами: рівне коло тулило б вінок, а не камінь.
function crustBody(ctx: CanvasRenderingContext2D, { x, y, radius }: Anchor, palette: EffectPalette, alpha: number, opened: number): void {
  for (let crust = 0; crust < CRUSTS; crust++) {
    const roll = (at: number) => (crust + 1) * at % 1, isOuter = crust % 3 > 0, share = smooth(roll(0.73) * 0.6, roll(0.73) * 0.6 + 0.4, opened);
    if (!share) continue;
    const angle = (crust + (roll(0.618) - 0.5) * 1.5) / CRUSTS * Math.PI * 2, far = radius * ((isOuter ? 1.08 : 0.9) + roll(0.27) * 0.12) * mix(1.5, 1, share), size = radius * (isOuter ? 0.3 + roll(0.382) * 0.34 : 0.2 + roll(0.382) * 0.16);
    drawSolid(ctx, { form: "slab", matter: "stone", tint: mixColors(palette.body, palette.dark, 0.15 + roll(0.51) * 0.3), trim: palette.edge, core: palette.core }, {
      x: x + Math.cos(angle) * far, y: y + Math.sin(angle) * far, height: 0.1, datum: 0.1, yaw: roll(0.51) * 6.28, pitch: (roll(0.43) - 0.5) * 0.6, roll: (roll(0.83) - 0.5) * 0.6, size: [size, size * 0.6, size * 0.8], alpha: alpha * smooth(0, 0.4, share), broken: 0,
    });
  }
}

const WRAP_TUFTS = 12;
/// Тканина чи морок довкола самої постаті згори — це складки, що обвивають край фігури, а не стінка поперек обличчя.
function wrapBody(ctx: CanvasRenderingContext2D, anchor: Anchor, { look, tint, trim, turn }: SurfaceStep, palette: EffectPalette, alpha: number, opened: number, ms: number): void {
  if (look === "rock") return crustBody(ctx, anchor, palette, alpha, opened);
  const colors = [palette.dark, palette[tint], palette[trim]];
  for (let tuft = 0; tuft < WRAP_TUFTS; tuft++) {
    const uneven = tuft * 0.618 % 1, angle = turn + tuft / WRAP_TUFTS * Math.PI * 2 * opened + ms / 1600, far = anchor.radius * mix(1.7, 1.02 + uneven * 0.3, opened);
    stampSprite(ctx, findSprite(SURFACE_SPRITES[look], tuft, colors), { x: anchor.x + Math.cos(angle) * far, y: anchor.y + Math.sin(angle) * far, size: anchor.radius * (0.95 + uneven * 0.6), stretch: 0.6, angle: angle + Math.PI / 2 + 0.35, alpha: 0.85 * alpha });
  }
}

const DRAPE_STEPS = 16;
const DRAPE_FOLDS = 8;
/// Завіса згори — хвиляста смуга складок, що сходить нанівець: рівний прямокутник читався дошкою.
function drawDrape(ctx: CanvasRenderingContext2D, { width, depth, lift }: { width: number; depth: number; lift: number }, { tint, trim, palette }: { tint: string; trim: string; palette: EffectPalette }, ms: number, variant: number): void {
  const spine = (share: number) => Math.sin(share * 9 + variant * 1.7 + ms / 420) * depth * 0.4;
  const half = (share: number) => Math.sin(share * Math.PI) ** 0.6 * depth * (0.3 + Math.sin(share * 17 + variant) * 0.09);
  const trace = (shift: number) => {
    ctx.beginPath();
    for (const side of [-1, 1]) {
      for (let step = 0; step <= DRAPE_STEPS; step++) {
        const share = side < 0 ? step / DRAPE_STEPS : 1 - step / DRAPE_STEPS;
        ctx.lineTo(share * width + shift, spine(share) + half(share) * side + shift);
      }
    }
    ctx.closePath();
  };
  ctx.save();
  ctx.globalAlpha *= 0.3;
  trace(lift);
  ctx.fill();
  ctx.restore();
  const folds = ctx.createLinearGradient(0, 0, width, 0);
  for (let fold = 0; fold <= DRAPE_FOLDS; fold++) folds.addColorStop(fold / DRAPE_FOLDS, mixColors(tint, fold % 2 ? trim : palette.dark, 0.55));
  ctx.fillStyle = folds;
  trace(0);
  ctx.fill();
}

const RIM_HEIGHT = 0.12;
function drawWallStrip(ctx: CanvasRenderingContext2D, start: Spot, step: SurfaceStep, angle: number, palette: EffectPalette, alpha: number, ms: number, variant: number, depth = 0.34 + step.height * 0.08): void {
  const { width, height, look } = step, tint = palette[step.tint], trim = palette[step.trim], isMatter = look === "rock" || look === "cloth", isLoose = look === "weave" || look === "murk", clear = look !== "pane" || step.place === "center" ? 1 : height ? 0.45 : 0.15;
  if (look === "glass") return drawGlassStrip(ctx, start, { width, tall: height }, angle, { tint, trim, palette }, alpha, ms, variant);
  /// Низенька завіса — це вінець прозорого полотна: згори від нього лишається сама ясна лінія.
  if (height > 0 && height <= RIM_HEIGHT) return strokeGlowLine(ctx, [[start, { x: start.x + Math.cos(angle) * width, y: start.y + Math.sin(angle) * width }]], { width: widenThin(ctx, 0.05, 1.4), palette: { ...palette, core: trim }, alpha });
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(angle);
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = "#000000";
  if (look === "cloth" && height > 0) {
    drawDrape(ctx, { width, depth, lift: height * 0.11 }, { tint, trim, palette }, ms, variant);
    return ctx.restore();
  }
  /// Світло й морок не мають рівного краю: прямокутник під ними читався дошкою.
  if (!isLoose) {
    ctx.save();
    ctx.globalAlpha *= 0.3;
    ctx.fillRect(height * 0.1, height * 0.12, width, depth);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha *= (isMatter ? 1 : 0.6) * clear;
    ctx.fillStyle = isMatter ? mixColors(tint, "#201a16", 0.25) : tint;
    ctx.fillRect(0, -depth / 2, width, depth);
    ctx.restore();
  }
  const tiles = Math.max(2, Math.round(width / Math.max(0.4, depth)) * (isLoose ? 2 : 1));
  if (!isLoose) {
    ctx.beginPath();
    ctx.rect(-depth * 0.2, -depth * 0.75, width + depth * 0.4, depth * 1.5);
    ctx.clip();
  }
  for (let tile = 0; tile <= tiles; tile++) {
    const sway = look === "murk" || look === "weave" ? Math.sin(ms / 400 + tile * 1.7) * depth * 0.18 : 0;
    stampSprite(ctx, findSprite(SURFACE_SPRITES[look], tile + variant, [palette.dark, tint, trim]), { x: tile / tiles * width, y: sway, size: depth * 2.3, angle: tile * 1.9, alpha: 0.75 * clear, isGlow: look === "pane" });
  }
  ctx.restore();
  const across = { x: -Math.sin(angle) * depth / 2, y: Math.cos(angle) * depth / 2 }, end = { x: start.x + Math.cos(angle) * width, y: start.y + Math.sin(angle) * width };
  const edges = [-1, 1].map((side) => [{ x: start.x + across.x * side, y: start.y + across.y * side }, { x: end.x + across.x * side, y: end.y + across.y * side }]);
  if (isMatter || isLoose) return;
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
