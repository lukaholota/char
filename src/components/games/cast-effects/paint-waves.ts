import type { Spot } from "@/rules/cast-show";
import { createRandom } from "@/rules/map-effects";
import { LIFT } from "./draw-solid";
import { buildNoise, drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, tracePath, type EffectPalette } from "./effect-brushes";
import { drawFilm, traceRing, type LiquidDrawer, type Pour } from "./paint-liquids";
import { easeOut, widenThin } from "./painting";

const FULL_TURN = Math.PI * 2;
const ARMS = 9;
const ARM_PARTS = 26;

/// Вир згори: темна лійка, до якої спіраллю збігаються смуги піни — що ближче до середини, то швидше.
export function planWhirlpool({ step, anchor, scale, seed, matter }: Pour): LiquidDrawer {
  const radius = step.size * scale, random = createRandom(seed), noise = buildNoise(seed);
  const arms = Array.from({ length: ARMS }, (_, index) => ({ turn: (index + random() * 0.7) / ARMS * FULL_TURN, from: 0.72 + random() * 0.24, to: 0.16 + random() * 0.3, wide: 0.018 + random() ** 2 * 0.06, winds: 2.1 + random() * 1.3 }));
  return (ctx, ms) => {
    const opened = easeOut(ms / step.opensMs), drains = smooth(step.lasts * 0.8, step.lasts, ms), shown = smooth(0, 220, ms) * (1 - drains), reach = radius * mix(0.4, 1, opened) * (1 - drains * 0.3), spin = ms / 900, { palette } = matter(1, 1);
    const at = (turn: number, far: number): Spot => ({ x: anchor.x + Math.cos(turn) * reach * far, y: anchor.y + Math.sin(turn) * reach * far });
    drawFilm(ctx, [traceRing(80, (turn) => reach * (0.97 + (noise(Math.cos(turn) * 1.6 + 4 + spin * 0.2, Math.sin(turn) * 1.6 + 4) - 0.5) * 0.16)).map(({ x, y }) => ({ x: anchor.x + x, y: anchor.y + y }))], radius * 0.035, matter(shown, 0.9));
    ctx.save();
    ctx.globalAlpha *= shown;
    const funnel = ctx.createRadialGradient(anchor.x, anchor.y, 0, anchor.x, anchor.y, reach * 0.92), deep = mixColors(palette.dark, "#000000", 0.55);
    for (const [stop, color] of [[0, `${deep}ff`], [0.12, `${deep}f0`], [0.34, `${palette.dark}c0`], [0.7, `${palette.dark}40`], [1, `${palette.dark}00`]] as const) funnel.addColorStop(stop, color);
    ctx.fillStyle = funnel;
    ctx.beginPath();
    ctx.arc(anchor.x, anchor.y, reach * 0.92, 0, FULL_TURN);
    ctx.fill();
    ctx.lineCap = ctx.lineJoin = "round";
    for (const { turn, from, to, wide, winds } of arms) for (let part = 0; part < ARM_PARTS; part++) {
      const [share, next] = [part / ARM_PARTS, (part + 1) / ARM_PARTS], torn = noise(share * 7 + turn * 3, spin * 0.6 + turn);
      if (torn < 0.34) continue;
      const place = (along: number) => at(turn + spin * 1.5 + winds * along ** 1.3, mix(from, to, along));
      ctx.globalAlpha = shown * step.foam * smooth(0.34, 0.6, torn) * Math.sin(Math.PI * mix(0.08, 0.96, share)) * 0.95;
      ctx.strokeStyle = torn > 0.52 ? palette.core : palette.body;
      ctx.lineWidth = widenThin(ctx, reach * wide * (1 - share * 0.6) * (0.6 + torn), 1.2);
      ctx.beginPath();
      tracePath(ctx, [place(share), place(next + 0.012)]);
      ctx.stroke();
    }
    ctx.restore();
    drawGlow(ctx, at(-2.2 + Math.sin(ms / 900) * 0.2, 0.3), reach * 0.5, palette.core, 0.16 * shown);
    if (step.glow) drawGlow(ctx, anchor, reach * 2.3, palette.body, step.glow * 0.6 * shown);
  };
}

interface Crest { middle: Spot; ahead: number; half: number; tall: number; born: number; travel: number }

/// Стояча хвиля йде вздовж стіни закляття; без стіни — поперек дороги від заклинача.
export function planBreaker(pour: Pour): LiquidDrawer {
  const { step, anchor, scale, show: { field, towards } } = pour, wall = field?.shape === "line" ? field : null, ahead = wall ? wall.angle + Math.PI / 2 : towards;
  return drawCrests(pour, [{ middle: wall?.centre ?? anchor, ahead, half: wall ? wall.meters / 2 : step.radius * scale, tall: step.size, born: 0, travel: 0 }]);
}

const GAP_MS = 550;
/// Вали котяться один за одним, кожен наступний вищий.
export function planRollers(pour: Pour): LiquidDrawer {
  const { step, anchor, show: { towards } } = pour;
  return drawCrests(pour, Array.from({ length: step.amount }, (_, index) => {
    const behind = index * step.size * 0.75, tall = step.size * (1 - 0.22 * (step.amount - 1 - index));
    return { middle: { x: anchor.x - Math.cos(towards) * behind, y: anchor.y - Math.sin(towards) * behind }, ahead: towards, half: step.radius, tall, born: index * GAP_MS, travel: tall * 2.4 };
  }));
}

const listCrestLayers = ({ dark, edge, body, core }: EffectPalette) => [
  { deep: 0.16, size: 0.75, colors: [dark, dark, edge], alpha: 0.6 }, { deep: 0.45, size: 0.65, colors: [edge, body], alpha: 0.5 }, { deep: 0.72, size: 0.5, colors: [body, core], alpha: 0.5 },
];
/// Вода здіймається по спині хвилі до гребеня: короткі уривчасті пасма, а не лінії вздовж усього валу.
function drawFlow(ctx: CanvasRenderingContext2D, lip: readonly { share: number; front: number; back: number }[], place: (share: number, deep: number) => Spot, color: string, width: number, alpha: number, beat: number): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  const base = ctx.globalAlpha * alpha;
  for (const [part, { share, front, back }] of lip.entries()) {
    const life = (beat * (0.8 + part * 0.37 % 0.5) + part * 0.618) % 1, from = mix(back, front, life * 0.8), to = mix(back, front, Math.min(1, life * 0.8 + 0.24));
    ctx.globalAlpha = base * Math.sin(Math.PI * life);
    ctx.beginPath();
    tracePath(ctx, [place(share, from), place(share + 0.01, (from + to) / 2), place(share, to)]);
    ctx.stroke();
  }
  ctx.restore();
}

const CREST_PARTS = 34;
const FALLS_MS = 700;
/// Згори хвиля — темна спина, ясний гребінь і піна, що падає вперед себе.
function drawCrests({ step, seed, matter }: Pour, crests: readonly Crest[]): LiquidDrawer {
  const noise = buildNoise(seed);
  return (ctx, ms) => crests.forEach(({ middle, ahead, half, tall, born, travel }, index) => {
    const age = ms - born, lasts = step.lasts - born;
    if (age <= 0) return;
    const risen = easeOut(age / step.opensMs), falls = smooth(lasts - FALLS_MS, lasts - 120, age), shown = smooth(0, 160, age) * smooth(lasts, lasts - 260, age), { palette } = matter(1, 1);
    const far = travel * smooth(0, lasts, age) + falls * tall * 0.5, thick = tall * (0.42 + 0.2 * falls) * risen, [cos, sin] = [Math.cos(ahead), Math.sin(ahead)];
    const place = (along: number, deep: number): Spot => ({ x: middle.x - sin * along + cos * (far + deep), y: middle.y + cos * along + sin * (far + deep) - tall * LIFT * 0.3 * risen * (1 - falls) });
    const lip = Array.from({ length: CREST_PARTS + 1 }, (_, part) => {
      const share = part / CREST_PARTS * 2 - 1, slim = Math.sqrt(Math.max(0, 1 - share ** 6)), wave = noise(share * half * 0.8 + 9, ms / 700 + index * 5) - 0.5;
      return { share, front: thick * (0.5 + wave * 0.7) * slim, back: -thick * (0.75 + wave * 0.3) * slim };
    });
    drawShade(ctx, place(0, thick), half * 1.2, "#000000", 0.25 * shown);
    drawFilm(ctx, [[...lip.map(({ share, front }) => place(share * half, front)), ...lip.toReversed().map(({ share, back }) => place(share * half, back))]], tall * 0.05, matter(0.55 * shown, 0.3));
    for (const { deep, size, colors, alpha } of listCrestLayers(palette)) for (const [part, { share, front, back }] of lip.entries()) {
      const rough = noise(part * 1.9 + deep * 7, ms / 800 + index);
      stampSprite(ctx, findSprite("mist", part, colors), { ...place(share * half, mix(back, front, deep + (rough - 0.5) * 0.25)), size: thick * size * (0.7 + rough * 0.6), stretch: 0.6, angle: ahead + Math.PI / 2 + (rough - 0.5), alpha: alpha * shown });
    }
    drawFlow(ctx, lip, (share, deep) => place(share * half, deep), palette.core, widenThin(ctx, tall * 0.012, 0.8), shown * 0.4, ms / 520 + index);
    for (const [part, { share, front }] of lip.entries()) for (const row of [0, 1]) {
      const splash = noise(part * 2.7 + row * 31, ms / 260 + index);
      stampSprite(ctx, findSprite("mist", part + row, row ? [palette.body, palette.core] : [palette.core, "#ffffff"]), { ...place(share * half, front + thick * (row ? 0.12 + splash * 0.35 : splash * 0.14 - 0.1)), size: thick * ((row ? 0.4 : 0.3) + splash * 0.7 + falls * 1.4), angle: part * 2.1 + row + ms / 900, alpha: step.foam * shown * smooth(row ? 0.3 : 0.12, 0.65, splash + falls * 0.5) });
    }
  });
}
