import type { Ruleset } from "@/rules/types";
import { toMm, type Vec3Mm } from "../units";
import type { SpellVolume } from "../volumes";
import { findWallLengthMm, WALL_POINTS_LIMIT } from "../wall-volume";

/// Одна з форм, які дозволяє опис: sizeFeet — найбільша довжина, а в кільця й купола — діаметр.
export type WallForm = { key: string; name: string; bend?: "ring" | "dome"; isStraight?: true; sizeFeet: number; heightFeet: number; widthFeet: number };
export type WallBlock = "move" | "sight" | "effect";
/// isOneSided — на відстані діє лише один бік, його обирає заклинач. blocks — що спиняє стоячи стіна; важка місцевість і нагадування — у zone-rules.
export type WallSpell = { forms: readonly WallForm[]; blocks: readonly WallBlock[]; isOneSided?: true };

const INCH = 1 / 12;
const band = (sizeFeet: number, heightFeet: number, widthFeet: number, name = "Стіна"): WallForm => ({ key: `band-${sizeFeet}x${heightFeet}`, name, sizeFeet, heightFeet, widthFeet });
const straight = (...size: [number, number, number]): WallForm => ({ ...band(...size), isStraight: true });
const ring = (sizeFeet: number, heightFeet: number, widthFeet: number): WallForm => ({ key: "ring", name: "Кільце", bend: "ring", sizeFeet, heightFeet, widthFeet });
const dome = (sizeFeet: number, widthFeet: number): WallForm => ({ key: "dome", name: "Купол", bend: "dome", sizeFeet, heightFeet: sizeFeet / 2, widthFeet });
const panels = (widthFeet: number) => [band(100, 10, widthFeet), band(50, 20, widthFeet, "Висока стіна"), dome(20, widthFeet)];

const WALLS: Readonly<Record<string, WallSpell>> = {
  "wall-of-fire": { forms: [band(60, 20, 1), ring(20, 20, 1)], blocks: ["sight"], isOneSided: true },
  "wind-wall": { forms: [band(50, 15, 1)], blocks: [] },
  "wall-of-force": { forms: panels(INCH / 4), blocks: ["move", "effect"] },
  "wall-of-stone": { forms: [band(100, 10, 0.5), band(100, 20, 0.25, "Висока тонка стіна")], blocks: ["move", "sight", "effect"] },
  "wall-of-light": { forms: [straight(60, 10, 5)], blocks: ["sight"] },
  "wall-of-ice": { forms: panels(1), blocks: ["move", "effect"] },
  "wall-of-thorns": { forms: [band(60, 10, 5), ring(40, 20, 5)], blocks: ["sight"] },
  "wall-of-water": { forms: [band(30, 10, 1), ring(20, 20, 1)], blocks: [] },
  "prismatic-wall": { forms: [straight(90, 30, INCH), dome(30, INCH)], blocks: ["sight"] },
  "wall-of-sand": { forms: [band(30, 10, 10)], blocks: ["sight"] },
  "blade-barrier": { forms: [straight(100, 20, 5), ring(60, 20, 5)], blocks: [] },
  tsunami: { forms: [straight(300, 300, 50)], blocks: [] },
};
const WALLS_2024: Readonly<Record<string, WallSpell>> = { "wall-of-thorns": { forms: [band(60, 10, 5), ring(20, 20, 5)], blocks: ["sight"] } };

export const WALL_SPELLS: readonly string[] = Object.keys(WALLS);

export const findWall = (ruleset: Ruleset, spell: string): WallSpell | null =>
  (ruleset === "RULES_2024" && Object.hasOwn(WALLS_2024, spell) ? WALLS_2024[spell] : Object.hasOwn(WALLS, spell) ? WALLS[spell] : null);

/// Мишею й пальцем довжину не влучити до міліметра.
const LENGTH_SLACK_MM = 20;

export function buildWallVolume({ sizeFeet, heightFeet, widthFeet, bend }: WallForm, points: readonly Vec3Mm[]): SpellVolume {
  return { shape: "wall", origin: points[0], sizeFeet, heightFeet, widthFeet, ...(bend ? { bend } : { points: [...points] }) };
}

/// Чи дозволяє опис саме таку стіну. Довшу за правило сервер не приймає, а приціл не підтверджує.
export function isWallAllowed(ruleset: Ruleset, spell: string, volume: SpellVolume): boolean {
  const wall = findWall(ruleset, spell);
  if (volume.side !== undefined && !wall?.isOneSided) return false;
  return (wall?.forms ?? []).some((form) => isSameForm(form, volume) && (form.bend !== undefined || isLengthAllowed(form, volume)));
}

const isSameForm = (form: WallForm, volume: SpellVolume) =>
  volume.shape === "wall" && form.bend === volume.bend && form.sizeFeet === volume.sizeFeet && form.heightFeet === volume.heightFeet && form.widthFeet === volume.widthFeet;

function isLengthAllowed(form: WallForm, volume: SpellVolume): boolean {
  const [count, length] = [volume.points?.length ?? 0, findWallLengthMm(volume)];
  return count >= 2 && count <= findPointsLimit(form) && length > 0 && length <= toMm(form.sizeFeet) + LENGTH_SLACK_MM;
}

export const findPointsLimit = ({ bend, isStraight }: WallForm) => (bend ? 1 : isStraight ? 2 : WALL_POINTS_LIMIT);

/// Наступна точка не далі, ніж лишилося довжини: стіна тягнеться за вказівником і зупиняється на межі.
export function clampWallPoint({ sizeFeet }: WallForm, placed: readonly Vec3Mm[], point: Vec3Mm): Vec3Mm {
  const last = placed.at(-1);
  if (!last) return point;
  const left = Math.max(0, toMm(sizeFeet) - findWallLengthMm({ shape: "wall", origin: placed[0], sizeFeet, points: [...placed] }));
  const length = Math.hypot(point[0] - last[0], point[1] - last[1], point[2] - last[2]);
  if (length <= left) return point;
  const reach = (axis: 0 | 1 | 2) => Math.round(last[axis] + ((point[axis] - last[axis]) * left) / length);
  return [reach(0), reach(1), reach(2)];
}
