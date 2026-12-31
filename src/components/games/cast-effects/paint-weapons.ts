import type { Spot } from "@/rules/cast-show";
import type { Ctx } from "./carving";
import { drawGlow, drawShade, findSprite, mix, mixColors, smooth, stampSprite, type EffectPalette } from "./effect-brushes";
import { carveHammer, carveScythe, carveSword } from "./figure-molds";
import { moldFigure } from "./molded";
import { easeOut, findAnchors, findBodyScale, type Anchor, type StepOf, type StepPainter } from "./painting";

type FigureForm = StepOf<"figure">["form"];
/// Лише справжня зброя лягає на мапу річчю; решта figure — пласкі піктограми, які власник відхилив.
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
  if (!isWeapon(form)) return [];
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
