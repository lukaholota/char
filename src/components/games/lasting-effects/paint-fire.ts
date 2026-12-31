import { createRandom, type EffectMark } from "@/rules/map-effects";
import { drawGlow, findSprite, mix, mixColors, smooth, stampSprite } from "../cast-effects/effect-brushes";
import { pickByLevel, type PaintEffect } from "./effect-look";

const SOOT = ["#1c130d", "#060403"];
const SMOKE = ["#14110f", "#6f6963"];
const UP = -Math.PI / 2;

/// Кожна частинка живе свій строк і народжується наново з іншого зерна, тож рух ніколи не повторюється.
function findBirth(seed: number, ms: number, life: number) {
  const random = createRandom(seed);
  const [span, phase] = [life * (0.75 + random() * 0.5), random()];
  const turn = ms / span + phase;
  return { age: turn % 1, random: createRandom(seed * 31 + Math.floor(turn) * 7919) };
}

export const paintFire: PaintEffect = (ctx, { effect, ground, palette }, realMs, detail) => {
  const { marks } = ground;
  const ms = realMs * pickByLevel(effect.speed, [0.45, 0.7, 1, 1.4, 1.9]);
  const wind = effect.heading === null ? null : (effect.heading * Math.PI) / 180;
  const height = pickByLevel(effect.power, [0.62, 0.8, 1, 1.25, 1.5]);
  const heat = pickByLevel(effect.power, [0.6, 0.8, 1, 1.1, 1.2]);
  const tongues = Math.max(2, Math.round(pickByLevel(effect.power, [2, 3, 4, 5, 6]) * detail));
  const hot = [palette.edge, mixColors(palette.edge, palette.body, 0.6), palette.body, palette.core];
  const embers = [mixColors(palette.edge, palette.dark, 0.35), palette.edge, palette.body];

  const chooseDirection = (random: () => number) => (wind === null ? UP + (random() - 0.5) * 1.5 : wind + (random() - 0.5) * 0.6);
  const pulse = ({ seed }: EffectMark, pace: number) => 0.5 + 0.5 * Math.sin(ms / pace + seed) * Math.sin(ms / (pace * 0.63) + seed * 1.7);

  marks.forEach(({ x, y, size, seed }, index) => {
    if (index % 2 === 0) stampSprite(ctx, findSprite("blot", seed, SOOT), { x, y, size: size * 2.7, angle: seed, alpha: 0.6 });
  });
  marks.forEach((mark, index) => {
    if (index % 3 === 0) drawGlow(ctx, mark, mark.size * 6.5, palette.edge, (0.14 + 0.08 * pulse(mark, 170)) * heat);
  });
  const paintSmoke = ({ x, y, size, seed }: EffectMark) => {
    const { age, random } = findBirth(seed + 15485863, ms, 3600);
    const direction = chooseDirection(random);
    const reach = size * height * mix(0.9, wind === null ? 4.6 : 7, age);
    stampSprite(ctx, findSprite("smoke", Math.floor(random() * 4), SMOKE), { x: x + Math.cos(direction) * reach, y: y + Math.sin(direction) * reach, size: size * mix(1.6, 4.4, age), angle: random() * 6 + age, alpha: 0.36 * smooth(0, 0.25, age) * smooth(1, 0.35, age) * heat });
  };
  const smokeEvery = Math.round(3 / detail);
  marks.forEach((mark, index) => {
    if (index % smokeEvery === 0) paintSmoke(mark);
  });
  for (const mark of marks) stampSprite(ctx, findSprite("flame", mark.seed, embers), { x: mark.x, y: mark.y, size: mark.size * 1.5, angle: mark.seed + Math.sin(ms / 900 + mark.seed) * 0.5, alpha: (0.45 + 0.4 * pulse(mark, 260)) * heat });

  const paintTongue = ({ x, y, size, seed }: EffectMark, index: number) => {
    const { age, random } = findBirth(seed + index * 104729, ms, 820);
    const [direction, side, forward, tall] = [chooseDirection(random), random() - 0.5, random() - 0.5, size * height * (1.15 + random() * 0.95)];
    const reach = tall * (0.18 + age * (wind === null ? 0.45 : 0.75));
    const [cos, sin] = [Math.cos(direction), Math.sin(direction)];
    stampSprite(ctx, findSprite("tongue", Math.floor(random() * 4), hot), {
      x: x + side * size * 0.95 + cos * reach, y: y + forward * size * 0.7 + sin * reach,
      size: tall * (0.65 + age * 0.5), stretch: mix(0.8, 0.42, age), angle: direction + Math.sin(ms / 150 + seed + index) * 0.2,
      alpha: smooth(0, 0.2, age) * smooth(1, 0.4, age), isGlow: index % 3 === 2,
    });
  };
  for (const mark of marks) for (let index = 0; index < tongues; index += 1) paintTongue(mark, index);
  marks.forEach((mark, index) => {
    if (index % 2 === 0) drawGlow(ctx, mark, mark.size * 1.5, palette.core, 0.24 * pulse(mark, 90) * heat);
  });

  const paintEmber = ({ x, y, size, seed }: EffectMark) => {
    const { age, random } = findBirth(seed + 32452843, ms, 1500);
    const direction = chooseDirection(random) + Math.sin(age * 5 + seed) * 0.25;
    const reach = size * height * (0.6 + age * (2.2 + random() * 2.4));
    const spot = { x: x + (random() - 0.5) * size + Math.cos(direction) * reach, y: y + Math.sin(direction) * reach };
    const glow = smooth(0, 0.1, age) * smooth(1, 0.5, age);
    drawGlow(ctx, spot, size * 0.42, palette.body, 0.8 * glow);
    drawGlow(ctx, spot, size * 0.17, palette.core, glow);
  };
  const emberEvery = Math.round(2 / detail);
  marks.forEach((mark, index) => {
    if (index % emberEvery === 1 % emberEvery) paintEmber(mark);
  });
};
