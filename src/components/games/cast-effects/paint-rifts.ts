import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { LIFT } from "./draw-solid";
import { buildNoise, drawGlow, findSprite, mix, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { AIM_KEY, findAnchors, findBodyLayer, findBodyScale, widenThin, type StepOf, type StepPainter } from "./painting";

type RiftStep = StepOf<"rift">;
type Ctx = CanvasRenderingContext2D;
interface Rift { step: RiftStep; palette: EffectPalette; middle: Spot; ground: Spot; wide: number; high: number; ragged: number[]; spikes: number[]; seed: number }

const AIM_SCALE = 1.2;
/// Прохід стоїть сторч, та мапа показує його нахиленим до глядача: інакше згори лишилася б сама риска.
const STANDS_SHARE = 0.86;
const RIM_POINTS = 56;

/// Розрив: спершу тонкий поріз, тоді краї розскакуються, усередині видно глибину, а наприкінці він різко змикається.
export const paintRifts: StepPainter<"rift"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const scale = anchor.key === AIM_KEY ? AIM_SCALE : findBodyScale(anchor), random = createRandom(seed + anchor.index * 23), noise = buildNoise(seed + anchor.index), high = step.height * scale * STANDS_SHARE;
  const ground = { x: anchor.x + (step.aside ?? 0) * scale, y: anchor.y + (step.onWall ?? 0) };
  const rift: Rift = {
    step, palette: show.presentation.palette, ground, middle: { x: ground.x, y: ground.y - step.rise * scale * LIFT - high / 2 + step.height * 0.12 }, wide: step.width * scale, high, seed,
    ragged: Array.from({ length: RIM_POINTS }, (_, index) => { const angle = index / RIM_POINTS * Math.PI * 2; return 1 + (noise(Math.cos(angle) * 2.4 + 5, Math.sin(angle) * 2.4 + 5) - 0.5) * 0.34 + (random() - 0.5) * 0.09; }),
    spikes: Array.from({ length: RIM_POINTS }, () => 0.25 + random() ** 2.4),
  };
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const opening = findOpening(step, ms), rim = traceRim(rift, opening);
      if (opening.tall <= 0.02) return;
      spillLight(ctx, rift, opening, ms);
      drawLips(ctx, rift, rim, opening);
      ctx.save();
      ctx.beginPath();
      rim.forEach(({ x, y }) => ctx.lineTo(x, y));
      ctx.closePath();
      ctx.clip();
      INSIDES[step.inside](ctx, rift, opening, ms);
      shadeEdge(ctx, rim, rift);
      ctx.restore();
      leakLight(ctx, rift, rim, opening, ms);
    },
  };
});

interface Opening { tall: number; wide: number; strain: number }
const CUT_SHARE = 0.35;

function findOpening({ opensMs, lasts }: RiftStep, ms: number): Opening {
  const closesMs = Math.min(550, lasts * 0.22), left = (lasts - ms) / closesMs, tears = Math.max(0, (ms - opensMs * CUT_SHARE) / 1000);
  const sprung = tears > 0 ? 1 - Math.exp(-6 * tears) * Math.cos(9 * tears) : 0, shut = smooth(0.2, 1, left);
  return { tall: smooth(0, opensMs * CUT_SHARE, ms) * smooth(0, 0.35, left), wide: mix(0.035, 1, Math.max(0, sprung) * shut), strain: Math.max(Math.exp(-3 * tears) * smooth(0, 90, ms), left < 1 ? 1 - shut : 0) };
}

/// Напрямок точки краю від середини, у частках половини ширини й висоти.
const SHAPES: Record<RiftStep["shape"], (angle: number) => Spot> = {
  round: (angle) => ({ x: Math.cos(angle), y: Math.sin(angle) }),
  slit: (angle) => ({ x: Math.cos(angle) * (1 - Math.abs(Math.sin(angle)) ** 3 * 0.75), y: Math.sin(angle) }),
  arch: (angle) => { const x = Math.cos(angle), y = Math.sin(angle); return y > 0 ? { x: Math.sign(x) * Math.min(1, Math.abs(x) * 1.6), y: Math.min(1, y * 1.5) } : { x, y }; },
};

function traceRim({ step: { shape }, middle, wide, high, ragged }: Rift, opening: Opening): Spot[] {
  return ragged.map((far, index) => {
    const at = SHAPES[shape](index / RIM_POINTS * Math.PI * 2), steady = shape === "arch" && at.y > 0.9 ? 1 : far;
    return { x: middle.x + at.x * wide / 2 * opening.wide * steady + Math.sin(at.y * 5 + far * 4) * wide * 0.035, y: middle.y + at.y * high / 2 * opening.tall * mix(1, steady, 0.5) };
  });
}

function spillLight(ctx: Ctx, { step: { inside, glow }, palette, ground, middle, wide, high }: Rift, { wide: open, tall }: Opening, ms: number): void {
  const flicker = 0.9 + 0.1 * Math.sin(ms / 170), shine = (0.35 + glow * 0.5) * tall * flicker;
  stampSprite(ctx, findSprite("glow", 0, ["#000000", "#000000"]), { ...ground, x: ground.x + wide * 0.12, y: ground.y + high * 0.08, size: wide * 1.5 * Math.max(0.3, open), stretch: 0.42, alpha: 0.42 * tall });
  if (inside !== "void") stampSprite(ctx, findSprite("glow", 0, [palette.body, palette.core]), { ...ground, y: ground.y + high * 0.14, size: wide * 2.3 * Math.max(0.25, open), stretch: 0.5, alpha: shine * 0.8, isGlow: true });
  drawGlow(ctx, middle, Math.max(wide * open, high * 0.5) * 1.9, inside === "void" ? palette.edge : palette.body, shine * 0.55);
}

/// Подерті краї: клапті простору, відгорнуті назовні, темні ззовні й освітлені зсередини.
function drawLips(ctx: Ctx, { palette, spikes, wide, high, middle }: Rift, rim: Spot[], { strain, wide: open }: Opening): void {
  const long = Math.min(wide, high) * 0.24 * (0.45 + 0.55 * open + strain * 0.4);
  rim.forEach((from, index) => {
    const to = rim[(index + 2) % rim.length], out = Math.atan2((from.y + to.y) / 2 - middle.y, ((from.x + to.x) / 2 - middle.x) * (high / wide)), far = long * spikes[index], lean = out + Math.sin(index * 2.3) * 0.6;
    const tip = { x: (from.x + to.x) / 2 + Math.cos(lean) * far, y: (from.y + to.y) / 2 + Math.sin(lean) * far }, cloth = ctx.createLinearGradient(from.x, from.y, tip.x, tip.y);
    cloth.addColorStop(0, mixColors(palette.edge, palette.body, 0.5));
    cloth.addColorStop(0.3, mixColors(palette.edge, palette.dark, 0.45));
    cloth.addColorStop(1, palette.dark);
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(tip.x, tip.y);
    ctx.lineTo(to.x, to.y);
    ctx.fill();
  });
}

const RINGS = 7;
const WEDGES = 13;
const ROCK = ["#d8cbb6", "#8d8172", "#2a2320"];

/// Коридор із камʼяних кілець, що далі, то менших; у кінці світло, і відблиски біжать ним назустріч.
function drawPassage(ctx: Ctx, { palette, middle, wide, high, ragged }: Rift, { wide: open }: Opening, ms: number): void {
  const now = ms / 1000, end = { x: middle.x + Math.sin(now * 0.5) * wide * 0.02, y: middle.y - high * 0.07 };
  fillArea(ctx, middle, wide, high, "#0a0709");
  for (let ring = 0; ring < RINGS; ring++) {
    const depth = ring / (RINGS - 1), outer = 1.12 * 0.72 ** ring, inner = outer * 0.76, at = { x: mix(middle.x, end.x, depth), y: mix(middle.y, end.y, depth) }, wave = Math.max(0, Math.sin(now * 2.6 + ring * 1.1)) ** 3, lit = 0.12 + depth ** 1.6 * 0.72 + wave * 0.2;
    for (let wedge = 0; wedge < WEDGES; wedge++) {
      const turn = (step: number) => (wedge + step) / WEDGES * Math.PI * 2 + ring * 0.7, uneven = ragged[(wedge * 5 + ring * 7) % ragged.length], low = inner * (0.94 + (uneven - 1) * 0.5);
      const corner = (angle: number, reach: number): Spot => ({ x: at.x + Math.cos(angle) * reach * wide / 2 * Math.max(0.08, open), y: at.y + Math.sin(angle) * reach * high / 2 });
      const [first, second, third, fourth] = [corner(turn(0.05), outer), corner(turn(0.95), outer), corner(turn(0.92), low), corner(turn(0.08), low)], facing = Math.max(0, -Math.sin(turn(0.5) + 0.7)) * 0.2;
      ctx.fillStyle = mixColors(mixColors(ROCK[2], ROCK[1], Math.min(1, lit + (uneven - 1) * 0.8 + 0.2)), palette.body, Math.min(1, lit) * 0.5);
      fillQuad(ctx, first, second, third, fourth);
      ctx.fillStyle = mixColors(ROCK[1], palette.core, Math.min(1, lit + 0.1));
      ctx.globalAlpha *= 0.45 + facing;
      fillQuad(ctx, fourth, third, { x: mix(third.x, second.x, 0.24), y: mix(third.y, second.y, 0.24) }, { x: mix(fourth.x, first.x, 0.24), y: mix(fourth.y, first.y, 0.24) });
      ctx.globalAlpha /= 0.45 + facing;
    }
  }
  drawGlow(ctx, end, wide * 0.62, palette.body, 0.9);
  drawGlow(ctx, end, wide * 0.3, palette.core, 1);
}

function fillQuad(ctx: Ctx, ...corners: Spot[]): void {
  ctx.beginPath();
  corners.forEach(({ x, y }) => ctx.lineTo(x, y));
  ctx.fill();
}

function fillArea(ctx: Ctx, { x, y }: Spot, wide: number, high: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x - wide, y - high, wide * 2, high * 2);
}

const FOG = 8;
/// Туман на кількох глибинах: ближній ширший, темніший і рухається швидше.
function drawFog(ctx: Ctx, { middle, wide, high, seed }: Rift, ms: number, colors: readonly string[], alpha: number, isGlow: boolean): void {
  const random = createRandom(seed + 3), now = ms / 1000, big = Math.max(wide, high * 0.7);
  for (let layer = 0; layer < FOG; layer++) {
    const near = layer / FOG, angle = random() * 6 + now * (0.25 + near * 0.5) * (layer % 2 ? 1 : -1), far = 0.12 + near * 0.3;
    stampSprite(ctx, findSprite(layer % 3 ? "mist" : "smoke", layer, colors), { x: middle.x + Math.cos(angle) * wide * far, y: middle.y + Math.sin(angle) * high * far, size: big * (0.45 + near * 0.55), angle, alpha: alpha * (0.5 + random() * 0.5), isGlow });
  }
}

const CLOUDS = 9;
/// Далеке ясне небо: просинь угорі, сяйво при обрії й хмари на кількох глибинах, що пливуть повз.
function drawSky(ctx: Ctx, { middle, wide, high, palette, seed }: Rift, _: Opening, ms: number): void {
  const random = createRandom(seed + 9), depth = ctx.createLinearGradient(0, middle.y - high / 2, 0, middle.y + high / 2);
  for (const [stop, color] of [[0, mixColors("#3f78b4", palette.edge, 0.2)], [0.6, mixColors("#a9d0ea", palette.body, 0.25)], [1, mixColors("#fff6df", palette.core, 0.3)]] as const) depth.addColorStop(stop, color);
  ctx.fillStyle = depth;
  ctx.fillRect(middle.x - wide, middle.y - high, wide * 2, high * 2);
  drawGlow(ctx, { x: middle.x + wide * 0.12, y: middle.y + high * 0.12 }, wide * 0.8, "#fff8e2", 0.75);
  for (let cloud = 0; cloud < CLOUDS; cloud++) {
    const near = cloud / CLOUDS, drift = (random() + ms / 1000 * (0.03 + near * 0.09)) % 1, at = { x: middle.x + (drift - 0.5) * wide * 1.9, y: middle.y + (0.34 - near * 0.62 + random() * 0.12) * high }, size = wide * (0.34 + near * 0.5);
    stampSprite(ctx, findSprite("smoke", cloud, ["#8fa9c2", "#c9d8e6"]), { x: at.x, y: at.y + size * 0.09, size, angle: 0, stretch: 0.5, alpha: 0.5 });
    stampSprite(ctx, findSprite("mist", cloud, ["#eef4fa", "#ffffff"]), { ...at, size, angle: 0, stretch: 0.46, alpha: 0.95 });
  }
}

const TRUNKS = 9, GLIMMERS = 9;
/// Лісовий присмерк: світла імла вглибині, перед нею стовбури, листя згори й вогники між ними.
function drawHollow(ctx: Ctx, { middle, wide, high, palette, seed }: Rift, _: Opening, ms: number): void {
  const random = createRandom(seed + 11), now = ms / 1000, foot = middle.y + high * 0.46;
  fillArea(ctx, middle, wide, high, "#10261f");
  drawGlow(ctx, { x: middle.x, y: middle.y + high * 0.1 }, Math.max(wide, high) * 0.85, mixColors("#6fa884", palette.body, 0.4), 0.85);
  for (let trunk = 0; trunk < TRUNKS; trunk++) {
    const near = trunk / (TRUNKS - 1), x = middle.x + (((trunk * 0.618) % 1) - 0.5) * wide * 1.15, thick = wide * (0.03 + near * 0.075), lean = (random() - 0.5) * wide * 0.16;
    ctx.fillStyle = mixColors("#3d6b57", "#0a1411", near);
    fillQuad(ctx, { x: x + lean - thick * 0.36, y: middle.y - high * 0.6 }, { x: x + lean + thick * 0.36, y: middle.y - high * 0.6 }, { x: x + thick * 0.75, y: foot + near * high * 0.1 }, { x: x - thick * 0.75, y: foot + near * high * 0.1 });
    if (trunk % 3 === 1) stampSprite(ctx, findSprite("mist", trunk, ["#4f8a6c", "#9ccfae"]), { x: middle.x + Math.sin(now * 0.4 + trunk) * wide * 0.2, y: middle.y + high * 0.26, size: wide * 1.1, angle: 0, stretch: 0.4, alpha: 0.4 });
  }
  for (let leaf = 0; leaf < 14; leaf++) {
    const side = random() * 2 - 1, sway = Math.sin(now * 1.1 + leaf) * wide * 0.012;
    stampSprite(ctx, findSprite("blot", leaf, leaf % 3 ? ["#0c1a14", "#16382a"] : ["#1d4a34", "#4c8a5c"]), { x: middle.x + side * wide * 0.55 + sway, y: middle.y - high * (0.5 - Math.abs(side) ** 2 * 0.1 - random() * 0.12) + (leaf % 4 === 0 ? high * 0.9 : 0), size: wide * (0.24 + random() * 0.24), angle: random() * 6, alpha: 0.95 });
  }
  for (let glimmer = 0; glimmer < GLIMMERS; glimmer++) {
    const phase = random() * 6, at = { x: middle.x + (random() - 0.5) * wide * 0.8 + Math.sin(now * 0.8 + phase) * wide * 0.07, y: middle.y + (random() - 0.4) * high * 0.7 + Math.cos(now * 0.6 + phase) * high * 0.05 };
    drawGlow(ctx, at, wide * 0.1, palette.core, Math.max(0, Math.sin(now * 2 + phase)) * 0.95);
  }
}

const INSIDES: Record<RiftStep["inside"], (ctx: Ctx, rift: Rift, opening: Opening, ms: number) => void> = {
  passage: drawPassage, sky: drawSky, hollow: drawHollow,
  void: (ctx, rift, _, ms) => {
    fillArea(ctx, rift.middle, rift.wide, rift.high, mixColors(rift.palette.dark, "#000000", 0.75));
    drawFog(ctx, rift, ms, [mixColors(rift.palette.dark, "#000000", 0.4), mixColors(rift.palette.edge, rift.palette.dark, 0.3)], 0.6, false);
    stampSprite(ctx, findSprite("glow", 0, ["#000000", "#000000"]), { ...rift.middle, size: rift.high * 0.8, stretch: 1, alpha: 0.75 });
  },
  light: (ctx, rift, _, ms) => {
    fillArea(ctx, rift.middle, rift.wide, rift.high, mixColors(rift.palette.edge, rift.palette.body, 0.6));
    drawFog(ctx, rift, ms, [rift.palette.body, rift.palette.core], 0.5, false);
    drawGlow(ctx, rift.middle, Math.max(rift.wide, rift.high) * 0.9, rift.palette.core, 0.85);
  },
};

/// Товща краю: згори на нутро падає його тінь.
function shadeEdge(ctx: Ctx, rim: Spot[], { wide, high }: Rift): void {
  ctx.save();
  ctx.globalAlpha *= 0.3;
  ctx.strokeStyle = "#000000";
  ctx.lineJoin = "round";
  for (const share of [0.2, 0.1]) {
    ctx.lineWidth = Math.min(wide, high) * share;
    ctx.beginPath();
    rim.forEach(({ x, y }) => ctx.lineTo(x + wide * 0.02, y + high * 0.03));
    ctx.closePath();
    ctx.stroke();
  }
  ctx.restore();
}

const LEAKS = 9;
/// Світло пробивається з-за краю нерівно: де-не-де яскравою жилою, де-не-де його немає.
function leakLight(ctx: Ctx, { palette, step: { glow }, wide, high, spikes }: Rift, rim: Spot[], { tall, strain }: Opening, ms: number): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = palette.core;
  rim.forEach((from, index) => {
    const to = rim[(index + 1) % rim.length], shine = Math.max(0, Math.sin(index * 0.55 + ms / 420) * 0.5 + spikes[index] * 0.5) * (0.4 + glow * 0.6) + strain * 0.7;
    ctx.globalAlpha = Math.min(1, shine) * tall;
    ctx.lineWidth = widenThin(ctx, Math.min(wide, high) * (0.012 + shine * 0.02), 1);
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
  });
  ctx.restore();
  for (let leak = 0; leak < LEAKS; leak++) drawGlow(ctx, rim[Math.floor(leak * RIM_POINTS / LEAKS)], Math.min(wide, high) * (0.35 + strain * 0.5), palette.body, (0.2 + glow * 0.35 + strain * 0.4) * tall * (0.5 + 0.5 * Math.sin(ms / 260 + leak * 2)));
}
