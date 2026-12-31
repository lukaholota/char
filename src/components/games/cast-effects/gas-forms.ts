import type { Spot } from "@/rules/cast-show";
import type { GasForm } from "@/rules/world3d/spells/effect-steps";
import { LIFT } from "./draw-solid";
import { drawGlow, drawShade, mix, mixColors, smooth, type EffectPalette } from "./effect-brushes";

const FULL_TURN = Math.PI * 2;

/// Клуб від середини хмари: де він, як далеко до краю (0…1), яким боком і скільки секунд живе.
interface Seat extends Spot { far: number; reach: number; turn: number; late: number; speed: number; chance: number; towards: number; opened: number }
interface Drift extends Spot { angle: number; size?: number; stretch?: number; alpha?: number }
/// isWhole — вся маса рушає разом, а не народжується слідом за хвилею.
interface GasNature { isWhole?: boolean; darkens?: number; heat?: number; hasFaces?: boolean; move: (seat: Seat) => Drift }

const rotate = ({ x, y }: Spot, turn: number): Spot => ({ x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) });
const wrap = (share: number) => share - Math.floor(share);

/// Мряка, що йде від тіла до тіла, і вікно в нічне небо — не клуби над зоною: у них власні живописці.
export type LoneGas = "creep" | "window";
export type HeapedGas = Exclude<GasForm, LoneGas>;

/// Норови ті самі, що й у просторі: вал котиться краєм, маса здіймається куполами, пара дихає зі щілин, протяг біжить смугами.
export const GAS_NATURES: Record<HeapedGas, GasNature> = {
  heap: { move: ({ x, y, late, speed, turn, chance }) => ({ ...rotate({ x, y }, late * 0.08 * speed), angle: chance * 1.4 + Math.sin(late * 0.4 + turn) * 0.3 }) },
  bank: {
    move: ({ x, y, far, turn, late, speed, opened }) => {
      const rolls = 1 + 0.05 * Math.sin(late * 1.6 + turn * 2) * speed, out = mix(0.7, 1.08, opened) * rolls;
      return { x: x * out, y: y * out, angle: turn + Math.PI / 2 + Math.sin(late * 0.7 + turn * 3) * 0.2, size: mix(0.7, 1.25, far ** 2), stretch: 0.62, alpha: mix(0.5, 1.15, far ** 2) };
    },
  },
  seethe: {
    move: ({ x, y, late, speed, turn, chance }) => {
      const dome = Math.sin(Math.PI * wrap(late * 0.11 * (1 + chance * 0.5) + turn * 1.7 + chance * 3)) ** 0.7;
      return { ...rotate({ x, y: y - dome * LIFT * 0.55 }, late * 0.03 * speed), angle: chance * 1.6 + late * 0.06 * speed, size: mix(0.72, 1.3, dome), alpha: mix(0.75, 1.3, dome) };
    },
  },
  surge: {
    darkens: 0.85, isWhole: true,
    move: ({ far, turn, late, reach, chance, opened }) => {
      const isRoll = chance > -0.28, out = reach * opened * (isRoll ? mix(0.8, 1.06, far) : far * 0.8), heave = 0.5 + 0.5 * Math.sin(late * 2.4 + turn * 5 + chance * 6);
      return { x: Math.cos(turn) * out, y: Math.sin(turn) * out - (isRoll ? heave * LIFT * 0.5 : 0), angle: turn + Math.PI / 2 + late * 0.5, size: (isRoll ? mix(0.8, 1.2, heave) : 0.9) * mix(0.5, 1, opened), stretch: 0.8, alpha: isRoll ? 1.25 : 0.4 };
    },
  },
  steam: {
    move: ({ x, y, turn, late, chance }) => {
      const life = wrap(late * (0.42 + chance * 0.2) + turn), up = life * (1.1 + chance);
      return { x: x + Math.sin(life * 5 + turn) * 0.2, y: y - up * LIFT * 1.6, angle: -Math.PI / 2 + Math.sin(late + turn) * 0.3, size: 0.3 + life * 0.5, stretch: 0.5, alpha: 1.25 * Math.sin(Math.PI * life ** 0.6) * (chance > -0.3 ? 1 : 0) };
    },
  },
  boil: {
    darkens: 0.55, heat: 1,
    move: ({ x, y, late, speed, turn, chance }) => {
      const swells = 1 + 0.16 * Math.sin(late * 2.1 + turn * 3);
      return { ...rotate({ x, y }, late * 0.05 * speed), angle: chance * 2 + late * 0.25 * speed, size: 0.8 * swells };
    },
  },
  shroud: {
    darkens: 0.7, hasFaces: true,
    move: ({ x, y, late, speed, chance }) => ({ ...rotate({ x, y }, late * 0.06 * speed), angle: chance * 1.4, size: 1.1 }),
  },
  draft: {
    move: ({ x, y, late, turn, chance, reach, towards }) => {
      const flat = rotate({ x, y }, -towards), along = wrap(flat.x / reach / 2 + 0.5 + late * (0.26 + chance * 0.1) + turn * 0.03) * 2 - 1, bend = Math.sin(along * 2.3 + 0.5) * 0.3, slope = Math.cos(along * 2.3 + 0.5) * 0.69;
      return { ...rotate({ x: along * reach, y: flat.y * 0.5 + bend * reach }, towards), angle: towards + Math.atan(slope), size: 1.25, stretch: 0.2, alpha: 0.95 * smooth(1, 0.7, Math.abs(along)) };
    },
  },
};

/// Жар у западинах між чорними клубами.
export function drawHeat(ctx: CanvasRenderingContext2D, puffs: readonly (Spot & { size: number; turn: number })[], ms: number, palette: EffectPalette, alpha: number): void {
  for (const { x, y, size, turn } of puffs) {
    const flare = smooth(0.35, 0.95, 0.5 + 0.5 * Math.sin(ms / 430 + turn * 5));
    drawGlow(ctx, { x: x + Math.cos(turn * 7) * size * 0.3, y: y + Math.sin(turn * 7) * size * 0.3 }, size * (0.55 + flare * 0.3), palette.body, 0.85 * flare * alpha);
    drawGlow(ctx, { x: x + Math.cos(turn * 7) * size * 0.3, y: y + Math.sin(turn * 7) * size * 0.3 }, size * 0.26, palette.core, 0.9 * flare * alpha);
  }
}

const FACES = 4;
const FACE_MS = 3100;
/// Обличчя спливають у темряві й розмиваються, щоразу деінде.
export function drawFaces(ctx: CanvasRenderingContext2D, { x, y }: Spot, reach: number, ms: number, palette: EffectPalette, alpha: number): void {
  for (let index = 0; index < FACES; index++) {
    const beat = ms / FACE_MS + index * 0.29, round = Math.floor(beat), life = beat - round, shown = Math.sin(Math.PI * life) * alpha;
    const turn = index / FACES * FULL_TURN + round * 1.7, far = reach * (0.42 + 0.22 * Math.sin(round * 5 + index)), size = Math.min(1.5, reach * 0.34) * (0.85 + life * 0.3);
    ctx.save();
    ctx.translate(x + Math.cos(turn) * far, y + Math.sin(turn) * far);
    ctx.rotate(Math.sin(turn * 3) * 0.35);
    ctx.scale(size, size * 1.3);
    ctx.globalAlpha *= shown;
    drawShade(ctx, { x: 0, y: 0 }, 1.5, mixColors(palette.edge, palette.core, 0.35), 0.75);
    for (const [aside, down, wide, tall] of [[-0.2, -0.13, 0.13, 0.15], [0.2, -0.1, 0.12, 0.17], [0.01, 0.26, 0.12, 0.12 + 0.16 * life]] as const) {
      ctx.fillStyle = mixColors(palette.dark, "#000000", 0.6);
      ctx.beginPath();
      ctx.ellipse(aside, down, wide, tall, aside * 0.6, 0, FULL_TURN);
      ctx.fill();
    }
    ctx.restore();
  }
}
