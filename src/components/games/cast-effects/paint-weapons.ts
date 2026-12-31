import type { CastShow, Spot } from "@/rules/cast-show";
import type { Ctx } from "./carving";
import { LIFT } from "./draw-solid";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { carveHammer, carveScythe, carveSword } from "./figure-molds";
import { moldFigure } from "./molded";
import { easeOut, findAnchors, findBodyLayer, findBodyScale, type Anchor, type Painting, type StepOf, type StepPainter } from "./painting";

type FigureForm = StepOf<"figure">["form"];
/// Лише справжня зброя лягає на мапу річчю; решта figure — клуби речовини свого кольору, бо пласкі піктограми власник відхилив.
export const WEAPONS = { sword: carveSword, hammer: carveHammer, scythe: carveScythe } satisfies Partial<Record<FigureForm, (ctx: Ctx) => void>>;
type WeaponForm = keyof typeof WEAPONS;
export const isWeapon = (form: FigureForm): form is WeaponForm => Object.hasOwn(WEAPONS, form);

const SHORTEST = 1.7;
/// Яку частку зліпка займає зброя і де на ньому руківʼя.
const FILLS = 0.88, GRIP = 0.27;
const APPEARS_MS = 320, FADES_MS = 420, STRIKES_MS = 1400, WISPS = 7;

/// Прозора зброя з самої магії висить над мапою, замахується й бʼє через ціль.
export const paintWeapons: StepPainter<"figure"> = (step, show) => {
  const { form } = step;
  if (!isWeapon(form)) return form === "footprints" ? paintFootprints(step, show) : paintKnots(step, show);
  const { palette } = show.presentation, isSwung = step.motion === "swing", isAimed = step.place === "center";
  return findAnchors(step, show).map((anchor) => {
    const long = Math.max(SHORTEST, step.size * 2.5) * (isAimed ? 1 : findBodyScale(anchor)), grip = findGrip(anchor, show.towards, long, isAimed);
    return {
      layer: "top", startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx, ms) => {
        const formed = easeOut(ms / APPEARS_MS), fades = smooth(step.lasts - FADES_MS, step.lasts, ms), shown = smooth(0, APPEARS_MS * 0.7, ms) * (1 - fades), size = long / FILLS * mix(0.7, 1, formed);
        const findTurn = (at: number) => show.towards + (isSwung ? measureSwing(at) : Math.sin(at / 700) * 0.09 - 0.35), turn = findTurn(ms), float = Math.sin(ms / 430) * 0.05, held = { x: grip.x, y: grip.y - 0.12 + float };
        const middle = { x: held.x + Math.cos(turn) * GRIP * size, y: held.y + Math.sin(turn) * GRIP * size };
        drawShade(ctx, { x: middle.x + 0.16, y: middle.y + 0.42 }, size * 0.95, "#000000", 0.3 * shown);
        drawGlow(ctx, middle, size * 1.15, palette.body, 0.26 * shown);
        for (let back = 5; back > 0; back--) {
          const past = findTurn(ms - back * 20), swept = smooth(0.05, 0.35, Math.abs(past - turn));
          if (swept) stampWeapon(ctx, form, held, past, size, palette, 0.24 * shown * swept);
        }
        stampWeapon(ctx, form, held, turn, size, palette, 0.9 * shown);
        for (let wisp = 0; wisp < WISPS; wisp++) {
          const life = (ms / 900 + wisp * 0.618) % 1, along = size * (0.05 + wisp / WISPS * 0.68), loose = Math.max(1 - formed, fades);
          stampSprite(ctx, findSprite("mist", wisp, [palette.edge, palette.body]), {
            x: held.x + Math.cos(turn) * along, y: held.y + Math.sin(turn) * along - life * (0.22 + loose * 0.4), size: 0.34 + life * 0.4 + loose * 0.5, angle: wisp * 2 + life, alpha: Math.sin(Math.PI * life) * (0.3 + loose * 0.5) * smooth(0, 120, ms) * smooth(step.lasts, step.lasts - 120, ms),
          });
        }
      },
    };
  });
};

const KNOT_PUFFS = 6;
const KNOT_HEIGHTS: Record<NonNullable<StepOf<"figure">["stands"]>, number> = { overhead: 1.35, face: 0.3, chest: 0, floor: 0, ground: 0 };

/// Замість знака — живий клуб на його місці: він народжується, клубочиться й тане.
function paintKnots(step: StepOf<"figure">, show: CastShow): Painting[] {
  const { palette } = show.presentation, color = palette[step.tint ?? "body"], colors = [color, mixColors(color, palette.dark, 0.35)];
  const [side, ahead, up = 0] = step.shift ?? [0, 0];
  return findAnchors(step, show).map((anchor) => {
    const scale = findBodyScale(anchor), size = step.size * scale * 1.3;
    const x = anchor.x + side * scale, y = anchor.y + ahead * scale - up * LIFT * scale - KNOT_HEIGHTS[step.stands ?? "chest"] * anchor.radius;
    return {
      layer: findBodyLayer(anchor), startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx, ms) => {
        const formed = easeOut(ms / APPEARS_MS), shown = smooth(0, APPEARS_MS * 0.7, ms) * smooth(step.lasts, step.lasts - FADES_MS, ms);
        const spot = { x, y: y - (step.motion === "drop" ? (1 - formed) * size * 1.5 : 0) };
        drawShade(ctx, { x: spot.x, y: spot.y + size * 0.25 }, size * 1.2, "#000000", 0.3 * shown);
        drawGlow(ctx, spot, size * 1.3, color, 0.4 * shown);
        for (let puff = 0; puff < KNOT_PUFFS; puff++) {
          const angle = puff / KNOT_PUFFS * Math.PI * 2 + ms / 620 * (puff % 2 ? 1 : -0.6) + side, far = size * (0.1 + 0.18 * ((puff * 0.618) % 1)) * mix(2, 1, formed);
          stampSprite(ctx, findSprite("mist", puff, colors), { x: spot.x + Math.cos(angle) * far, y: spot.y + Math.sin(angle) * far * 0.8, size: size * (0.5 + 0.3 * ((puff * 0.382) % 1)), angle: angle * 0.7, alpha: 0.75 * shown });
        }
        drawGlow(ctx, spot, size * 0.45, palette.core, 0.55 * shown);
      },
    };
  });
}

function findGrip({ x, y, radius }: Anchor, towards: number, long: number, isAimed: boolean): Spot {
  const turn = isAimed ? towards + Math.PI : towards + 0.95, far = isAimed ? 0.45 + long * 0.5 : radius * 0.95;
  return { x: x + Math.cos(turn) * far, y: y + Math.sin(turn) * far };
}

/// Повільний замах, швидкий удар просто в мить розрізу, коротка зупинка; наступний удар іде з другого боку.
function measureSwing(ms: number): number {
  const blow = Math.max(0, Math.floor(ms / STRIKES_MS)), at = Math.max(0, ms) - blow * STRIKES_MS, side = blow % 2 ? -1 : 1;
  const cocked = mix(blow ? -0.75 : -0.3, -1.45, smooth(0, 520, at)), struck = smooth(620, 790, at);
  return side * mix(cocked, 0.75, struck);
}

function stampWeapon(ctx: Ctx, form: WeaponForm, { x, y }: Spot, turn: number, size: number, { core, body, edge, dark }: EffectPalette, alpha: number): void {
  const mold = moldFigure({ name: `weapon-${form}`, carve: (canvas) => WEAPONS[form](canvas), colors: [mixColors(dark, edge, 0.35), edge, body, core], heart: 0.72 });
  stampSprite(ctx, mold, { x: x + Math.cos(turn) * GRIP * size, y: y + Math.sin(turn) * GRIP * size, size, angle: turn, alpha });
}

const PRINTS = 7, PRINT_EVERY_MS = 130;

/// Ланцюжок слідів на землі, що підходить до постаті ззаду: кожен відбиток проступає за попереднім і тьмяніє.
function paintFootprints(step: StepOf<"figure">, show: CastShow): Painting[] {
  const { palette } = show.presentation, color = palette[step.tint ?? "body"];
  return findAnchors(step, show).map((anchor) => {
    const scale = findBodyScale(anchor), size = step.size * scale * 0.13;
    return {
      layer: "ground", startsAt: anchor.startsAt, lasts: step.lasts,
      paint: (ctx, ms) => {
        const gone = smooth(step.lasts, step.lasts - FADES_MS, ms);
        for (let print = 0; print < PRINTS; print++) {
          const since = ms - print * PRINT_EVERY_MS;
          if (since <= 0) break;
          const back = PRINTS - 1 - print, side = print % 2 ? 1 : -1, turn = show.towards + back * 0.14, away = anchor.radius * 1.2 + back * size * 2.3;
          const x = anchor.x - Math.cos(turn) * away - Math.sin(turn) * side * size * 0.75, y = anchor.y - Math.sin(turn) * away + Math.cos(turn) * side * size * 0.75;
          const shown = smooth(0, 90, since) * gone * (1 - back / PRINTS * 0.5);
          drawGlow(ctx, { x, y }, size * 3.6, color, (0.2 + 0.7 * smooth(420, 0, since)) * shown);
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(turn + side * 0.12);
          ctx.globalAlpha *= shown * (0.55 + 0.4 * smooth(600, 0, since));
          for (const [fill, grow] of [[palette.dark, 1.2], [mixColors(color, palette.dark, 0.3 * smooth(0, 600, since)), 0.85]] as const) {
            ctx.fillStyle = fill;
            ctx.beginPath();
            ctx.ellipse(size * 0.28, 0, size * 0.52 * grow, size * 0.34 * grow, 0, 0, Math.PI * 2);
            ctx.ellipse(-size * 0.55, 0, size * 0.25 * grow, size * 0.24 * grow, 0, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }
      },
    };
  });
}
