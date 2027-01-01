import type { CastShow, Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { LIFT } from "./draw-solid";
import { drawGlow, drawShade, findSprite, mix, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { drawTongue } from "./paint-tongues";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, findHand, listHotColors, widenThin, type Anchor, type StepOf, type StepPainter } from "./painting";

type OmenStep = StepOf<"omen">;
interface Omen { step: OmenStep; show: CastShow; anchor: Anchor; random: () => number }
type Paint = (ctx: CanvasRenderingContext2D, ms: number) => void;

const FULL_TURN = Math.PI * 2;

export const paintOmens: StepPainter<"omen"> = (step, show, seed) => findAnchors(step, show).map((anchor) => ({
  layer: step.form === "gust" ? "air" : findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
  paint: OMENS[step.form]({ step, show, anchor, random: createRandom(seed + anchor.index) }),
}));

const EERIE: EffectPalette = { core: "#e8ffd0", body: "#2fe06a", edge: "#128a3e", dark: "#06451f" };
const EERIE_AT = 950;

/// Вогонь у руці злітає високими язиками, а тоді вдруге — моторошним зеленим.
function flareFlames({ step, show, anchor, random }: Omen): Paint {
  const root = findHand(show, anchor), scale = findBodyScale(anchor);
  const tongues = Array.from({ length: 14 }, (_, index) => ({ lean: (random() - 0.5) * 1.3, size: (0.6 + random() * 0.7) * scale, beat: random(), pace: 0.8 + random() * 0.6, variant: index }));
  return (ctx, ms) => {
    const isEerie = ms >= EERIE_AT, palette = isEerie ? EERIE : show.presentation.palette, age = isEerie ? (ms - EERIE_AT) / (step.lasts - EERIE_AT) : ms / EERIE_AT, alpha = smooth(0, 0.15, age) * smooth(1, 0.6, age);
    drawGlow(ctx, root, 2.8 * scale, palette.edge, 0.55 * alpha);
    for (const { lean, size, beat, pace, variant } of tongues) {
      const life = ms / 620 * pace + beat, share = life % 1;
      drawTongue(ctx, { x: root.x + lean * 0.25 * scale, y: root.y - size * 0.6 * share, angle: -Math.PI / 2 + lean * 0.7 + Math.sin(ms / 110 + beat * 9) * 0.25, size: widenThin(ctx, size, 13) * (0.5 + 0.7 * Math.sin(Math.PI * share)), variant: variant + Math.floor(life), alpha: alpha * smooth(0, 0.2, share) * smooth(1, 0.6, share) }, "bright", palette);
    }
  };
}

function glowEyes({ step, show, anchor, random }: Omen): Paint {
  const { palette } = show.presentation, { radius } = anchor;
  const wisps = Array.from({ length: 10 }, (_, index) => ({ side: index % 2 ? 1 : -1, born: random(), drift: random() - 0.5, turn: random() * FULL_TURN }));
  return (ctx, ms) => {
    const alpha = smooth(0, 280, ms) * smooth(step.lasts, step.lasts - 600, ms), flicker = 0.88 + 0.12 * Math.sin(ms / 70) * Math.sin(ms / 190);
    const findEye = (side: number): Spot => ({ x: anchor.x + side * radius * 0.24, y: anchor.y - radius * 0.24 });
    drawGlow(ctx, findEye(0), radius * 3, palette.body, 0.8 * smooth(0, 90, ms) * smooth(520, 90, ms));
    for (const { side, born, drift, turn } of wisps) {
      const share = (ms / 900 + born) % 1, eye = findEye(side);
      stampSprite(ctx, findSprite("smoke", Math.round(turn * 9), [palette.body, palette.core]), { x: eye.x + (side * 0.45 + drift) * radius * share, y: eye.y - radius * 0.9 * share, size: radius * (0.25 + 0.5 * share), angle: turn + ms / 500, alpha: alpha * 0.55 * smooth(1, 0.3, share) });
    }
    for (const side of [-1, 1]) {
      const eye = findEye(side);
      drawShade(ctx, eye, radius * 0.75, palette.dark, 0.75 * alpha);
      stampSprite(ctx, findSprite("glow", 0, [palette.body, palette.body]), { ...eye, size: widenThin(ctx, radius * 0.7, 12) * flicker, stretch: 0.55, angle: side * -0.22, alpha, isGlow: true });
      stampSprite(ctx, findSprite("glow", 0, [palette.core, "#ffffff"]), { ...eye, size: widenThin(ctx, radius * 0.34, 6), stretch: 0.5, angle: side * -0.22, alpha });
    }
  };
}

/// Бруд відстає від тіла згори донизу й летить за вітром клаптями та крихтами.
function shedDirt({ step, anchor, random }: Omen): Paint {
  const { radius } = anchor;
  const grains = Array.from({ length: 70 }, (_, index) => {
    const turn = random() * FULL_TURN, far = radius * (0.62 + random() * 0.42);
    return { x: Math.cos(turn) * far, y: Math.sin(turn) * far, born: (Math.sin(turn) + 1) / 2 * 0.45 + random() * 0.1, wind: 0.5 + random() * 1.1, rise: random() - 0.25, size: 0.025 + random() ** 2 * 0.07, turn, color: ["#1c140c", "#3a2a17", "#55452c"][index % 3] };
  });
  return (ctx, ms) => {
    const share = ms / step.lasts;
    ctx.save();
    const base = ctx.globalAlpha;
    for (const { x, y, born, wind, rise, size, turn, color } of grains) {
      const age = (share - born) / 0.42;
      if (age >= 1) continue;
      const flown = Math.max(0, age), at = { x: anchor.x + x + flown ** 1.5 * wind, y: anchor.y + y - rise * flown * 0.8 + Math.sin(flown * 7 + turn) * 0.05 };
      ctx.globalAlpha = base * smooth(0, 0.08, share) * smooth(1, 0.6, flown);
      if (Math.round(turn * 10) % 5 === 0) stampSprite(ctx, findSprite("smoke", Math.round(turn * 9), ["#2b2013", "#7a6444"]), { ...at, size: radius * (0.45 + flown * 0.6), angle: turn + flown * 2, alpha: 0.85 });
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(at.x, at.y, widenThin(ctx, size, 1.8), widenThin(ctx, size * 0.6, 1.2), turn + flown * 6, 0, FULL_TURN);
      ctx.fill();
    }
    ctx.restore();
  };
}

const GUST_METERS_PER_SECOND = 12;
const DUST = ["#7d6b50", "#b9a98c", "#e4d9c2"];
/// Порив розходиться нерівними язиками пилу на різну відстань, а там, де вдарив, клубочиться.
function blowGust({ step, anchor, random }: Omen): Paint {
  const rays = Array.from({ length: 20 }, (_, index) => ({ turn: (index + random() * 0.8) / 20 * FULL_TURN, reach: step.meters * (0.4 + random() * 0.6), late: random() * 120, size: 0.8 + random() * 0.8, variant: index }));
  return (ctx, ms) => {
    for (const { turn, reach, late, size, variant } of rays) {
      const flies = reach / GUST_METERS_PER_SECOND * 1000, share = (ms - late) / flies, settled = (ms - late - flies) / 900;
      if (share <= 0 || settled >= 1) continue;
      const far = anchor.radius + (reach - anchor.radius) * Math.min(1, share), at = { x: anchor.x + Math.cos(turn) * far, y: anchor.y + Math.sin(turn) * far };
      if (share < 1) {
        stampSprite(ctx, findSprite("smoke", variant, DUST), { x: at.x - Math.cos(turn) * size * 0.7, y: at.y - Math.sin(turn) * size * 0.7, size: size * 2.4, stretch: 0.3, angle: turn, alpha: 0.7 * smooth(0, 0.2, share) });
        continue;
      }
      for (const [aside, scale] of [[0, 1], [-0.55, 0.65], [0.6, 0.55]]) stampSprite(ctx, findSprite("smoke", variant + Math.round(aside * 3), DUST), { x: at.x - Math.sin(turn) * aside * size * (1 + settled), y: at.y + Math.cos(turn) * aside * size * (1 + settled) - settled * 0.3, size: size * scale * (1.1 + 1.2 * easeOut(settled)), angle: turn + settled * aside * 2, alpha: 0.75 * smooth(1, 0.2, settled) });
    }
  };
}

function puffSteam({ step, show, anchor, random }: Omen): Paint {
  const { palette } = show.presentation, root = findHand(show, anchor), scale = findBodyScale(anchor);
  const puffs = Array.from({ length: 22 }, (_, index) => ({ born: index / 22 * step.lasts * 0.7, turn: random() * FULL_TURN, size: 0.8 + random() * 0.4, variant: index }));
  return (ctx, ms) => {
    for (const { born, turn, size, variant } of puffs) {
      const share = (ms - born) / (step.lasts * 0.3);
      if (share <= 0 || share >= 1) continue;
      const spin = turn + share * 5, at = { x: root.x + Math.cos(spin) * 0.28 * share * scale, y: root.y - share * 1.1 * scale + Math.sin(spin) * 0.1 * scale }, width = size * mix(0.22, 0.85, share) * scale, alpha = smooth(0, 0.15, share) * smooth(1, 0.35, share);
      drawShade(ctx, at, width * 1.2, palette.dark, 0.2 * alpha);
      stampSprite(ctx, findSprite("smoke", variant, [palette.body, "#ffffff"]), { ...at, size: widenThin(ctx, width, 9), angle: spin, alpha: 0.85 * alpha });
    }
  };
}

const SHOWER_METERS = 2.6, SHOWER_FALL_MS = 900, SHOWER_SPLASH_MS = 260;
/// Мряка іскор: кожна падає зверху й розбризкується надвоє.
function rainMotes({ step, show, anchor, random }: Omen): Paint {
  const hot = listHotColors(show.presentation.palette);
  const motes = Array.from({ length: 90 }, (_, index) => {
    const turn = random() * FULL_TURN, far = Math.sqrt(random()) * step.meters;
    return { x: anchor.x + Math.cos(turn) * far, y: anchor.y + Math.sin(turn) * far, born: random() * Math.max(0, step.lasts - SHOWER_FALL_MS - SHOWER_SPLASH_MS), size: 0.1 + random() * 0.09, turn, color: hot[index % hot.length] };
  });
  return (ctx, ms) => {
    drawShade(ctx, anchor, step.meters * 2.4, show.presentation.palette.dark, 0.28 * smooth(0, 500, ms) * smooth(step.lasts, step.lasts - 600, ms));
    for (const { x, y, born, size, turn, color } of motes) {
      const share = (ms - born) / SHOWER_FALL_MS, splash = (ms - born - SHOWER_FALL_MS) / SHOWER_SPLASH_MS;
      if (share <= 0 || splash >= 1) continue;
      const wide = widenThin(ctx, size, 5);
      if (share < 1) {
        const up = SHOWER_METERS * (1 - share ** 1.6) * LIFT;
        stampSprite(ctx, findSprite("glow", 0, [color, color]), { x, y: y - up - wide, size: wide * 3.4, stretch: 0.3, angle: Math.PI / 2, alpha: 0.8 * smooth(0, 0.3, share), isGlow: true });
        drawGlow(ctx, { x, y: y - up }, wide * 1.6, color, smooth(0, 0.3, share));
      } else for (const side of [-1, 1]) drawGlow(ctx, { x: x + side * (0.16 * splash + 0.02) * Math.abs(Math.cos(turn)), y: y - Math.sin(Math.PI * splash) * 0.14 }, wide * 1.2, color, 1 - splash);
    }
  };
}

const OMENS: Record<OmenStep["form"], (omen: Omen) => Paint> = { flare: flareFlames, eyes: glowEyes, shed: shedDirt, gust: blowGust, steam: puffSteam, shower: rainMotes };
