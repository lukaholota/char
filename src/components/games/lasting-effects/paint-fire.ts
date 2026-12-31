import { createRandom, type EffectMark } from "@/rules/map-effects";
import { drawGlow, findSprite, mix, smooth, stampSprite } from "../cast-effects/effect-brushes";
import { pickByLevel, type PaintEffect, type PreparedEffect } from "./effect-look";
import { buildFireField, burnFireField, measureFlames, type FireField } from "./fire-field";

const SOOT = ["#1c130d", "#060403"];
const SMOKE = ["#26221f", "#847d76"];
/// Повне поле важить до 0,6 МБ: полотно, його пікселі й розрахунок жару.
const MOST_TEXELS = 40_000;
const GROUND_PIXELS = 160;
const [MOST_SMOKE, MOST_EMBERS] = [6, 12];

type Layer = { canvas: HTMLCanvasElement; left: number; top: number; width: number; height: number };
type Burning = { detail: number; field: FireField; flames: Layer; image: ImageData; pixels: Uint32Array; soot: Layer; glow: Layer };
const burning = new WeakMap<PreparedEffect, Burning>();

export const putOutFire = (prepared: PreparedEffect) => burning.delete(prepared);

function createLayer(width: number, height: number) {
  const canvas = document.createElement("canvas");
  [canvas.width, canvas.height] = [width, height];
  return { canvas, ctx: canvas.getContext("2d")! };
}

/// Земля під вогнем не міняється, тож кіптяву й відсвіт малюємо раз.
function bakeGround({ ground: { marks } }: PreparedEffect, spill: number, paintMark: (ctx: CanvasRenderingContext2D, mark: EffectMark, index: number) => void): Layer {
  const [xs, ys] = [marks.map(({ x }) => x), marks.map(({ y }) => y)];
  const [left, top] = [Math.min(...xs) - spill, Math.min(...ys) - spill];
  const [width, height] = [Math.max(...xs) + spill - left, Math.max(...ys) + spill - top];
  const scale = GROUND_PIXELS / Math.max(width, height);
  const { canvas, ctx } = createLayer(Math.ceil(width * scale), Math.ceil(height * scale));
  ctx.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
  marks.forEach((mark, index) => paintMark(ctx, mark, index));
  return { canvas, left, top, width: canvas.width / scale, height: canvas.height / scale };
}

function lightFire(prepared: PreparedEffect, detail: number): Burning {
  const { palette } = prepared;
  const field = buildFireField(prepared, MOST_TEXELS * detail);
  const { canvas, ctx } = createLayer(field.columns, field.rows);
  const image = ctx.createImageData(field.columns, field.rows);
  const size = Math.max(...prepared.ground.marks.map((mark) => mark.size));
  const lit: Burning = {
    detail, field, image, pixels: new Uint32Array(image.data.buffer),
    flames: { canvas, left: field.left, top: field.top, width: field.width, height: field.height },
    soot: bakeGround(prepared, size * 1.3, (layer, { x, y, size, seed }) => stampSprite(layer, findSprite("blot", seed, SOOT), { x, y, size: size * 2, angle: seed, alpha: 0.5 })),
    glow: bakeGround(prepared, size * 4, (layer, mark, index) => index % 2 === 0 && drawGlow(layer, mark, mark.size * 7.5, palette.edge, 0.2)),
  };
  burning.set(prepared, lit);
  return lit;
}

/// Кожна частинка живе свій строк і народжується наново з іншого зерна, тож рух ніколи не повторюється.
function findBirth(seed: number, ms: number, life: number) {
  const random = createRandom(seed);
  const [span, phase] = [life * (0.75 + random() * 0.5), random()];
  const turn = ms / span + phase;
  return { age: turn % 1, random: createRandom(seed * 31 + Math.floor(turn) * 7919) };
}

export const paintFire: PaintEffect = (ctx, prepared, realMs, detail, mayPrepare) => {
  const known = burning.get(prepared);
  const isLighting = mayPrepare && known?.detail !== detail;
  const lit = isLighting ? lightFire(prepared, detail) : known;
  if (!lit) return false;
  const { effect, ground, palette, seed } = prepared;
  const { marks } = ground;
  const { field, flames, image, pixels, soot, glow } = lit;
  const { size, direction, height } = measureFlames(ground, effect);
  const ms = realMs * field.pace;
  const base = ctx.globalAlpha;
  const heat = pickByLevel(effect.power, [0.6, 0.8, 1, 1.1, 1.2]);
  const drawLayer = ({ canvas, left, top, width, height: tall }: Layer) => ctx.drawImage(canvas, left, top, width, tall);
  const eachParticle = (most: number, salt: number, life: number, paint: (mark: EffectMark, age: number, random: () => number) => void) => {
    const count = Math.ceil(Math.min(most, marks.length * 0.6) * detail);
    for (let index = 0; index < count; index += 1) {
      const { age, random } = findBirth(seed * salt + index * 104729, ms, life);
      paint(marks[Math.floor(random() * marks.length)], age, random);
    }
  };

  drawLayer(soot);
  ctx.globalCompositeOperation = "lighter";
  ctx.globalAlpha = base * Math.min(1, heat * (0.72 + 0.16 * Math.sin(ms / 170) * Math.sin(ms / 107 + seed) + 0.1 * Math.sin(ms / 390 + seed)));
  drawLayer(glow);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = base;

  eachParticle(MOST_SMOKE, 31, 3600, ({ x, y }, age, random) => {
    const heading = direction + (random() - 0.5) * 0.7;
    const reach = height * mix(0.7, 1.9, age);
    stampSprite(ctx, findSprite("smoke", Math.floor(random() * 4), SMOKE), { x: x + Math.cos(heading) * reach, y: y + Math.sin(heading) * reach, size: size * mix(2, 4.6, age), angle: random() * 6 + age, alpha: 0.5 * smooth(0, 0.25, age) * smooth(1, 0.35, age) * heat });
  });

  burnFireField(field, ms, pixels);
  flames.canvas.getContext("2d")!.putImageData(image, 0, 0);
  ctx.save();
  ctx.rotate(field.turn);
  drawLayer(flames);
  ctx.restore();

  eachParticle(MOST_EMBERS, 53, 1500, ({ x, y }, age, random) => {
    const heading = direction + (random() - 0.5) * 0.6 + Math.sin(age * 5 + random() * 6) * 0.2;
    const reach = height * (0.35 + age * (0.8 + random() * 0.9));
    const spot = { x: x + (random() - 0.5) * size + Math.cos(heading) * reach, y: y + Math.sin(heading) * reach };
    const shine = smooth(0, 0.1, age) * smooth(1, 0.5, age);
    drawGlow(ctx, spot, size * 0.42, palette.body, 0.8 * shine);
    drawGlow(ctx, spot, size * 0.17, palette.core, shine);
  });
  return isLighting;
};
