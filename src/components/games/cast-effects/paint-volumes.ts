import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { LIFT } from "./draw-solid";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite } from "./effect-brushes";
import { drawFaces, drawHeat, GAS_NATURES, type HeapedGas } from "./gas-forms";
import type { Cloud, CloudDrawer } from "./paint-clouds";
import { easeOut, fadeInOut, listHotColors, listLobes, widenThin } from "./painting";

const FULL_TURN = Math.PI * 2;
const grainRandom = createRandom(907);
const GRAINS = Array.from({ length: 48 }, (_, index) => ({ lag: grainRandom() - 0.5, big: 0.75 + grainRandom() * 0.6, turn: grainRandom() * FULL_TURN, variant: index % 4 }));

/// Рукави вихору: де починається, наскільки широкий і де обривається. Рівні лопаті виглядали б вентилятором.
const ARMS = [{ turn: 0, wide: 1, ends: 1 }, { turn: 1.9, wide: 0.72, ends: 0.84 }, { turn: 4.05, wide: 0.88, ends: 0.94 }] as const;
const CLOTS = 15;
/// Наскільки зовнішній кінець рукава відстає від внутрішнього.
const WINDING = 4.1;
const STREAKS = 16;
const SPIN = 3.4;
/// Лійка дивиться на глядача розтрубом, тож висота на мапі стиснена сильніше, ніж у твердих речей.
const FUNNEL_LIFT = LIFT * 0.34;

export interface Funnel { centre: Spot; reach: number; tall: number; lean: number }

/// `level` 0 — вістря біля землі, 1 — розтруб угорі; що ближче до вістря, то швидше крутить.
export function seatOnFunnel({ centre, reach, tall, lean }: Funnel, level: number, turn: number, ms: number): Spot & { angle: number } {
  const angle = turn + ms / 1000 * mix(5.4, SPIN, level), far = reach * mix(0.24, 1, level ** 0.8), axis = seatAxis({ centre, tall, lean }, level, ms);
  return { x: axis.x + Math.cos(angle) * far, y: axis.y + Math.sin(angle) * far * 0.92, angle };
}

/// Лійка хитається: кожна висота відстає від нижчої.
function seatAxis({ centre, tall, lean }: Omit<Funnel, "reach">, level: number, ms: number): Spot {
  const sway = ms / 1500 + level * 0.7;
  return { x: centre.x + Math.cos(sway) * lean * level * 0.6, y: centre.y - tall * FUNNEL_LIFT * level + Math.sin(sway) * lean * level * 0.35 };
}

/// Вихор згори — спіральні рукави по стінках лійки з темним оком посередині, а не диск диму.
export const drawFunnel: CloudDrawer = (ctx, ms, { step, field, palette, density, isOver }) => {
  const { lasts, opensMs, tall = 3, lean = 0, glow = 0 } = step, risen = easeOut(ms / opensMs), thins = smooth(lasts * 0.68, lasts, ms), shown = density * smooth(0, 260, ms) * (1 - thins);
  const funnel = { centre: field.centre, reach: field.meters * 1.25 * mix(0.45, 1, risen) * (1 + thins * 0.35), tall: tall * risen, lean }, { centre, reach } = funnel, eye = seatAxis(funnel, 0.12, ms);
  const pit = mixColors(palette.dark, "#000000", 0.7), lit = [palette.edge, palette.body, palette.core], shaded = [pit, mixColors(palette.dark, palette.edge, 0.5), palette.edge], hot = listHotColors(palette);
  if (!isOver) {
    drawShade(ctx, { x: centre.x + reach * 0.3, y: centre.y + reach * 0.26 }, reach * 2.9, "#05070a", 0.5 * shown);
    drawShade(ctx, centre, reach * 2.3, pit, 0.62 * shown * (1 - glow * 0.45));
    for (const { lag, big, turn, variant } of GRAINS.slice(0, 9)) {
      const angle = turn + ms / 700, far = reach * (0.95 + lag * 0.35) * (1 + thins * 0.5);
      stampSprite(ctx, findSprite("mist", variant, shaded), { x: centre.x + Math.cos(angle) * far, y: centre.y + Math.sin(angle) * far * 0.92, size: reach * 0.8 * big, stretch: 0.55, angle: angle + Math.PI / 2, alpha: 0.42 * shown });
    }
  }
  for (const [arm, { turn, wide, ends }] of ARMS.entries()) for (let clot = isOver ? Math.ceil(CLOTS * 0.6) : 0; clot < CLOTS; clot++) {
    const share = (clot + 0.5) / CLOTS * ends, { lag, big, variant } = GRAINS[(arm * CLOTS + clot) % GRAINS.length];
    if (share > risen + 0.1) continue;
    const angle = turn - share * WINDING + ms / 1000 * SPIN, far = reach * mix(0.24, 1.02, share ** 0.85) * (1 + lag * 0.05), axis = seatAxis(funnel, share, ms), tapers = smooth(ends + 0.02, ends * 0.62, share);
    const spot = { x: axis.x + Math.cos(angle) * far, y: axis.y + Math.sin(angle) * far * 0.92, size: reach * mix(0.3, 0.62, share) * big, angle: angle + Math.PI / 2 + 0.3 }, stretch = mix(0.42, 0.56, share) * wide * mix(0.55, 1, tapers), alpha = shown * mix(0.5, 1, tapers);
    const inward = { ...spot, x: spot.x - Math.cos(angle) * reach * 0.07, y: spot.y - Math.sin(angle) * reach * 0.07 };
    stampSprite(ctx, findSprite("smoke", variant, shaded), { ...inward, stretch: stretch * 1.25, alpha: alpha * 0.85 });
    stampSprite(ctx, findSprite("smoke", variant + 1, lit), { ...spot, stretch: stretch * 0.8, alpha: alpha * (Math.cos(angle + 2.3) > -0.3 ? 0.95 : 0.6) * (1 - glow * 0.5) });
    if (glow > 0.05) stampSprite(ctx, findSprite("flame", variant, hot), { ...spot, stretch: stretch * 0.9, alpha: alpha * Math.min(1, glow * 1.2), isGlow: (clot + arm) % 2 === 0 });
  }
  if (!isOver) {
    drawShade(ctx, eye, reach * 0.72, pit, 0.95 * shown * (1 - glow * 0.35));
    if (glow > 0.05) drawGlow(ctx, eye, reach * 2.6, palette.body, glow * 0.45 * shown);
  }
  drawStreaks(ctx, ms, funnel, { light: palette.core, dark: pit }, shown, isOver, risen);
};

/// Пасма пилу тягнуться по стінці й показують, куди крутить.
function drawStreaks(ctx: CanvasRenderingContext2D, ms: number, funnel: Funnel, colors: { light: string; dark: string }, shown: number, isOver: boolean, risen: number): void {
  ctx.save();
  ctx.lineCap = "round";
  for (let index = 0; index < STREAKS; index++) {
    const { lag, big, turn } = GRAINS[index + 20], level = isOver ? 0.55 + (index / STREAKS) * 0.4 : 0.08 + index / STREAKS * 0.86, long = 0.7 + big * 0.9;
    if (level > risen + 0.1) continue;
    ctx.globalAlpha = shown * (0.24 + 0.3 * (0.5 + 0.5 * Math.sin(ms / 240 + turn * 3)));
    ctx.strokeStyle = index % 3 ? colors.light : colors.dark;
    ctx.lineWidth = widenThin(ctx, funnel.reach * (0.018 + 0.02 * big), 1);
    ctx.beginPath();
    for (let part = 0; part <= 8; part++) {
      const { x, y } = seatOnFunnel(funnel, level + lag * 0.12 + part * 0.02, turn - part / 8 * long, ms);
      if (part) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

const GAS_LAYERS = [
  { speed: 0.5, up: 0, size: 1.35, alpha: 0.62, stretch: 1 },
  { speed: -0.85, up: 0.16, size: 1.2, alpha: 0.6, stretch: 0.9 },
  { speed: 1.5, up: 0.34, size: 1, alpha: 0.6, stretch: 0.8 },
];

/// Випари лежать шарами: нижній важкий і темний, верхні пасма світліші й повзуть кожне у свій бік.
export const drawGas: CloudDrawer = (ctx, ms, { step, field, puffs, palette: bright, density, isOver, towards }) => {
  const { lasts, opensMs, tall = 1.5, glow = 0, swirl } = step, { centre } = field, late = ms / 1000, nature = GAS_NATURES[(step.form ?? "heap") as HeapedGas], sinks = nature.darkens ?? 0, reach = (field.meters ?? 1) / (field.shape === "circle" ? 1 : 2);
  const palette = sinks ? { ...bright, core: mixColors(bright.edge, bright.dark, sinks * 0.5), body: mixColors(bright.edge, bright.dark, sinks), edge: mixColors(bright.edge, bright.dark, 0.5 + sinks * 0.5) } : bright, opened = easeOut(ms / opensMs), shownAll = fadeInOut(ms, lasts, opensMs, lasts * 0.35) * density;
  const layers = [[mixColors(palette.dark, "#000000", 0.2), palette.dark, mixColors(palette.dark, palette.edge, 0.6)], [mixColors(palette.dark, palette.edge, 0.5), palette.edge, palette.body], [palette.edge, mixColors(palette.body, palette.core, 0.3), palette.core]];
  if (!isOver) for (const lobe of listLobes(field)) drawShade(ctx, lobe, lobe.across * 1.1, palette.dark, 0.32 * lobe.share * fadeInOut(ms, lasts, opensMs, lasts * 0.35) * density);
  GAS_LAYERS.forEach(({ speed, up, size, alpha, stretch }, layer) => {
    if (isOver && layer === 0) return;
    for (const [index, puff] of puffs.entries()) {
      if (layer === 2 && index % 2) continue;
      const bornAt = nature.isWhole ? 0 : puff.bornAt, age = ms - bornAt * (0.8 + layer * 0.25);
      if (age <= 0) continue;
      /// Край рветься: одні клуби виповзають за межу, інші не доходять до неї.
      const ragged = 1 + 0.16 * Math.sin(puff.turn * 3 + layer) * puff.share, [dx, dy] = [(puff.x - centre.x) * ragged, (puff.y - centre.y) * ragged];
      const moved = nature.move({ x: dx, y: dy, far: Math.min(1, Math.hypot(dx, dy) / reach), reach, turn: Math.atan2(dy, dx), late: late * swirl * 2, speed: field.shape === "circle" ? speed : 0, chance: puff.drift, towards, opened });
      const drift = { x: Math.sin(late * 0.5 * speed + puff.turn) * puff.size * 0.24, y: Math.cos(late * 0.4 * speed + puff.turn * 2) * puff.size * 0.14 };
      stampSprite(ctx, findSprite(layer ? "mist" : "smoke", puff.variant + layer, layers[layer]), {
        x: centre.x + moved.x + drift.x, y: centre.y + moved.y + drift.y - up * tall * LIFT,
        size: puff.size * size * (0.55 + 0.5 * easeOut(age / 900)) * (moved.size ?? 1), stretch: stretch * (moved.stretch ?? 1), angle: moved.angle,
        alpha: alpha * density * (moved.alpha ?? 1) * fadeInOut(age, lasts - bornAt - puff.variant * lasts * 0.05, 420, lasts * 0.35) * (0.8 + 0.2 * Math.sin(late * 1.3 + puff.turn * 4)),
      });
    }
  });
  if (nature.heat && !isOver) drawHeat(ctx, puffs.filter((_, index) => index % 2 === 0), ms, bright, nature.heat * shownAll);
  if (nature.hasFaces && !isOver) drawFaces(ctx, centre, reach, ms, bright, shownAll);
  if (glow > 0.05 && !isOver) for (const { x, y, size, turn } of puffs.slice(0, 7)) drawGlow(ctx, { x, y }, size * 1.3, palette.body, glow * 0.5 * smooth(0.1, 0.9, 0.5 + 0.5 * Math.sin(ms / 500 + turn * 4)) * fadeInOut(ms, lasts, opensMs, lasts * 0.4) * density);
};

/// Промені шахти: зсув унизу, ширина, яскравість — у частках ширини плями.
const RAYS = [{ aside: -0.55, wide: 0.45, bright: 0.6 }, { aside: 0.02, wide: 1, bright: 0.9 }, { aside: 0.6, wide: 0.32, bright: 0.7 }, { aside: -0.15, wide: 0.24, bright: 0.55 }];
const RAY_SOFTNESS = 7;
const MOTES = 22;

/// Світло падає навскоси: мʼякі промені стоять над освітленою плямою, у них висить порох.
export const drawSunbeam: CloudDrawer = (ctx, ms, { step, field, puffs, palette, density, isOver }) => {
  const { lasts, opensMs, tall = 6, lean = 0 } = step, { centre } = field, reach = field.meters ?? 1, shown = density * smooth(0, opensMs, ms) * smooth(lasts, lasts * 0.6, ms), landed = easeOut(ms / opensMs);
  const long = Math.min(tall * LIFT * 0.75, reach * 4.4), top = { x: centre.x + Math.max(lean, reach * 0.5) * 1.4, y: centre.y - long };
  if (!isOver) {
    drawShade(ctx, centre, reach * 3.6, palette.dark, 0.42 * shown);
    ctx.save();
    ctx.translate(centre.x, centre.y);
    ctx.scale(1, 0.72);
    drawGlow(ctx, { x: 0, y: 0 }, reach * 3.4 * landed, palette.body, 0.16 * shown);
    drawGlow(ctx, { x: reach * 0.1, y: 0 }, reach * 2.4 * landed, palette.core, 0.14 * shown);
    ctx.restore();
    for (const { x, y, size, variant, turn, drift } of puffs) stampSprite(ctx, findSprite("mist", variant, listHotColors(palette)), { x: mix(centre.x, x, landed), y: mix(centre.y, y, landed * 0.72), size: size * 0.8, angle: turn + drift * ms / 2600, stretch: 0.6, alpha: 0.1 * shown, isGlow: true });
  }
  for (const [index, ray] of RAYS.entries()) drawRay(ctx, { centre, top, reach, palette }, { ...ray, aside: ray.aside + Math.sin(ms / 1300 + index) * 0.06 }, landed, shown * (0.72 + 0.28 * Math.sin(ms / 420 + index * 2.3)));
  for (const { lag, big, turn } of GRAINS.slice(0, MOTES)) {
    const fall = (ms / 3600 * big + turn) % 1, spot = { x: mix(top.x, centre.x, fall) + lag * reach * mix(0.8, 1.5, fall) + Math.sin(ms / 700 + turn) * reach * 0.08, y: mix(top.y, centre.y, fall) + Math.sin(turn * 7) * reach * 0.4 };
    drawGlow(ctx, spot, widenThin(ctx, 0.08 * big, 3.4), palette.core, 0.85 * fadeInOut(fall, 1, 0.3, 0.2) * shown);
  }
};

/// Промінь — кілька вкладених клинів світла: краї мʼякі, вгорі він тане в темряві.
function drawRay(ctx: CanvasRenderingContext2D, { centre, top, reach, palette }: { centre: Spot; top: Spot; reach: number; palette: Cloud["palette"] }, { aside, wide, bright }: (typeof RAYS)[number], landed: number, shown: number): void {
  const foot = { x: mix(top.x, centre.x, landed) + aside * reach, y: mix(top.y, centre.y, landed) }, light = ctx.createLinearGradient(top.x, top.y, foot.x, foot.y);
  for (const [stop, color] of [[0, `${palette.edge}00`], [0.2, `${palette.body}b0`], [0.5, `${palette.core}ff`], [1, `${palette.core}70`]] as const) light.addColorStop(stop, color);
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.fillStyle = light;
  ctx.globalAlpha *= Math.max(0, 0.1 * bright * shown);
  for (let layer = 1; layer <= RAY_SOFTNESS; layer++) {
    const half = reach * wide * layer / RAY_SOFTNESS, narrow = half * 0.7, head = top.x + aside * reach * 0.8;
    ctx.beginPath();
    ctx.moveTo(head - narrow, top.y);
    ctx.lineTo(head + narrow, top.y);
    ctx.lineTo(foot.x + half, foot.y);
    ctx.ellipse(foot.x, foot.y, half, half * 0.45, 0, 0, Math.PI);
    ctx.fill();
  }
  ctx.restore();
}
