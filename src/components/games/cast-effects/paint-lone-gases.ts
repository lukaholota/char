import { measure, type Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite } from "./effect-brushes";
import type { LoneGas } from "./gas-forms";
import { easeOut, fadeInOut, findAnchors, findBodyLayer, findBodyScale, widenThin, type StepPainter } from "./painting";

const FULL_TURN = Math.PI * 2;
const PUFFS_PER_METER = 3.4, MOST_PUFFS = 90;
const FEET_PUFFS = 11;

/// Мряка стелиться від тіла до тіла: фронт повзе дорогою, а біля кожного загортає ноги.
const paintCreep: StepPainter<"cloud"> = (step, show, seed) => {
  const random = createRandom(seed), { palette } = show.presentation, half = step.meters ?? 1, isOnHead = step.on === "head";
  const stops = step.place === "source" ? [...findAnchors(step, show), ...findAnchors({ ...step, place: "targets" }, show)] : findAnchors(step, show);
  if (!stops.length) return [];
  const hops = stops.slice(1).map((stop, index) => ({ from: stops[index], to: stop, bornAt: index * step.opensMs }));
  const onWay = hops.flatMap(({ from, to, bornAt }) => Array.from({ length: Math.min(Math.floor(MOST_PUFFS / hops.length), Math.ceil(measure(from, to) * PUFFS_PER_METER)) }, () => {
    const share = random(), aside = (random() - 0.5) * 2, angle = Math.atan2(to.y - from.y, to.x - from.x);
    return { x: mix(from.x, to.x, share) - Math.sin(angle) * aside * half * 0.75, y: mix(from.y, to.y, share) + Math.cos(angle) * aside * half * 0.75, bornAt: bornAt + share * step.opensMs, angle, size: half * (1.3 - Math.abs(aside) * 0.5) * (0.8 + random() * 0.6) };
  }));
  const atFeet = stops.flatMap((stop, index) => Array.from({ length: FEET_PUFFS }, (_, puff) => {
    const turn = puff / FEET_PUFFS * FULL_TURN + random() * 0.4, far = stop.radius * (0.95 + random() * 0.4), up = isOnHead ? stop.radius * 0.45 : 0;
    return { x: stop.x + Math.cos(turn) * far, y: stop.y + Math.sin(turn) * far - up, bornAt: index * step.opensMs + random() * 300, angle: turn + Math.PI / 2, size: Math.max(half, stop.radius) * (0.85 + random() * 0.5) };
  }));
  const puffs = [...onWay, ...atFeet].map((puff, index) => ({ ...puff, variant: index, late: random() * 6 })), low = [palette.dark, mixColors(palette.dark, palette.edge, 0.55), palette.edge], high = [palette.edge, palette.body, palette.core], shown = Math.min(1, 0.35 + step.strength * 0.4);
  return [{
    layer: isOnHead ? "top" : "ground", startsAt: stops[0].startsAt, lasts: step.lasts,
    paint: (ctx, ms) => puffs.forEach(({ x, y, bornAt, angle, size, variant, late }) => {
      const age = ms - bornAt;
      if (age <= 0) return;
      const alpha = fadeInOut(age, step.lasts - bornAt, 380, step.lasts * 0.3) * shown, wave = Math.sin(ms / 900 + late), grown = size * (0.5 + 0.6 * easeOut(age / 700)), spot = { x: x + Math.cos(angle) * wave * 0.22, y: y + Math.sin(angle) * wave * 0.22 };
      stampSprite(ctx, findSprite("smoke", variant, low), { ...spot, size: grown * 1.25, angle, stretch: 0.62, alpha: alpha * 0.6 });
      stampSprite(ctx, findSprite("mist", variant + 1, high), { ...spot, y: spot.y - 0.08, size: grown, angle: angle + wave * 0.2, stretch: 0.45, alpha: alpha * 0.7 });
    }),
  }];
};

const STARS = 26, NIGHT_PUFFS = 17;
/// Нічна хмара сідає на голову й розкривається: у розриві — глибоке небо з зорями, край лишається клубами.
const paintNightWindow: StepPainter<"cloud"> = (step, show, seed) => findAnchors(step, show).map((anchor) => {
  const random = createRandom(seed + anchor.index * 41), { palette } = show.presentation, reach = Math.max((step.meters ?? 0.8) * findBodyScale(anchor), anchor.radius * 1.05), centre = { x: anchor.x, y: anchor.y - anchor.radius * 0.85 }, night = mixColors(palette.dark, "#02040c", 0.6);
  const stars = Array.from({ length: STARS }, () => ({ turn: random() * FULL_TURN, far: Math.sqrt(random()) * 0.82, size: 0.03 + random() ** 3 * 0.08, late: random() * 6 }));
  const puffs = Array.from({ length: NIGHT_PUFFS }, (_, index) => ({ turn: (index + random() * 0.6) / NIGHT_PUFFS * FULL_TURN, far: 0.9 + random() * 0.3, size: 0.6 + random() * 0.45, variant: index }));
  return {
    layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
    paint: (ctx, ms) => {
      const shown = fadeInOut(ms, step.lasts, 420, 700), opened = easeOut((ms - step.opensMs * 0.4) / step.opensMs) * smooth(step.lasts, step.lasts - 900, ms), wide = reach * mix(0.35, 1, opened), at = (turn: number, far: number): Spot => ({ x: centre.x + Math.cos(turn) * wide * far, y: centre.y + Math.sin(turn) * wide * far * 0.72 });
      const moon = at(-0.7, 0.45);
      ctx.save();
      ctx.globalAlpha *= shown;
      drawGlow(ctx, centre, reach * 3.2, palette.edge, 0.3);
      ctx.save();
      ctx.translate(centre.x, centre.y);
      ctx.scale(1, 0.72);
      for (const size of [2.5, 2.2, 1.9]) drawShade(ctx, { x: 0, y: 0 }, wide * size, night, 0.85);
      ctx.restore();
      ctx.globalAlpha *= opened;
      stampSprite(ctx, findSprite("mist", 1, [palette.edge, palette.body]), { ...centre, size: wide * 1.5, angle: -0.5, stretch: 0.3, alpha: 0.4 });
      drawGlow(ctx, moon, wide * 1.1, palette.body, 0.55);
      ctx.fillStyle = mixColors(palette.core, "#ffffff", 0.5);
      ctx.beginPath();
      ctx.arc(moon.x, moon.y, wide * 0.17, 0, FULL_TURN);
      ctx.fill();
      drawShade(ctx, { x: moon.x + wide * 0.08, y: moon.y + wide * 0.05 }, wide * 0.3, palette.edge, 0.5);
      for (const { turn, far, size, late } of stars) drawGlow(ctx, at(turn, far), widenThin(ctx, wide * size * 2.2, 2.4), palette.core, 0.55 + 0.45 * Math.sin(ms / 260 + late));
      ctx.restore();
      for (const { turn, far, size, variant } of puffs) stampSprite(ctx, findSprite("smoke", variant, [night, mixColors(palette.dark, palette.edge, 0.4), mixColors(palette.edge, palette.body, 0.35)]), { ...at(turn + ms / 6000, far), size: reach * size, angle: turn + ms / 2600, alpha: 0.85 * shown });
    },
  };
});

export const LONE_GASES: Record<LoneGas, StepPainter<"cloud">> = { creep: paintCreep, window: paintNightWindow };
