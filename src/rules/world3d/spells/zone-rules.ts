import type { Ruleset } from "@/rules/types";
import type { SpellVolume } from "../volumes";
import { findSpatialProfile, isSizeAllowed } from "./spatial-profile";
import { findWall, isWallAllowed, type WallBlock } from "./wall-forms";

/// Коли правило просить кидок: увійшов, почав або закінчив хід, пройшов кожні 5 футів, зону провели крізь нього.
export type ZoneMoment = "enter" | "start" | "end" | "move" | "swept";
/// Рух за одну дію: free — куди завгодно, ground — по опорі й не крізь стіни, away — геть від заклинача.
export type ZoneMove = { feet: number; path: "free" | "ground" | "away" };
/// isCarried — ходить за заклиначем. isGlowing — видно й у темряві. slow — у скільки разів дорожчий рух; isSlowOnGround — летунам він не заважає, хоч моменти їх стосуються. on — момент і на скільки футів за межею зони він ще діє.
export type ZoneRule = { slow: number; isSlowOnGround: boolean; on: Partial<Record<ZoneMoment, number>>; isOnGround: boolean; isCarried: boolean; isGlowing: boolean; blocks: readonly WallBlock[]; move: ZoneMove | null };
type RuleBatch = Partial<Pick<ZoneRule, "slow" | "isSlowOnGround" | "on" | "isOnGround" | "isCarried">> & { keys: string };

const ENTER_START = { enter: 0, start: 0 };
const ENTER_END = { enter: 0, end: 0 };
const PLAIN = { slow: 1, isSlowOnGround: false, on: {}, isOnGround: false, isCarried: false };

/// Лише зони, які лишаються на місці після накладання: важка місцевість і моменти — за описом закляття.
const SHARED: readonly RuleBatch[] = [
  { keys: "fog-cloud darkness silence daylight magic-circle reverse-gravity control-winds unbind-gravity gate-seal weave-the-elder-sign leomunds-tiny-hut globe-of-invulnerability call-lightning nathairs-mischief" },
  { keys: "wind-wall wall-of-force wall-of-stone wall-of-ice tsunami" },
  { slow: 2, isOnGround: true, keys: "entangle earthquake" },
  { slow: 2, isOnGround: true, on: ENTER_END, keys: "grease" },
  { slow: 2, isOnGround: true, on: ENTER_START, keys: "evards-black-tentacles" },
  { slow: 2, isOnGround: true, on: { start: 0 }, keys: "maelstrom" },
  { slow: 2, isOnGround: true, on: { move: 0 }, keys: "spike-growth" },
  { slow: 2, isOnGround: true, keys: "wrath-of-nature" },
  { slow: 2, on: ENTER_START, keys: "biohazard dark-star web blade-barrier" },
  { slow: 2, isSlowOnGround: true, on: ENTER_START, keys: "acid-rain sleet-storm" },
  { slow: 2, on: ENTER_END, keys: "insect-plague" },
  { slow: 2, on: { start: 0, end: 0 }, keys: "hunger-of-hadar" },
  { slow: 2, on: { start: 0 }, keys: "mephitic-vapors" },
  { slow: 2, on: { start: 100 }, keys: "ravenous-void" },
  { slow: 2, on: { end: 0 }, keys: "storm-sphere" },
  { slow: 2, keys: "wall-of-water" },
  { slow: 3, keys: "wall-of-sand" },
  { slow: 4, on: ENTER_END, keys: "wall-of-thorns" },
  { on: ENTER_START, keys: "cloud-of-daggers cloudkill conjure-the-deep-haze moonbeam nerve-gas sickening-radiance zone-of-truth healing-spirit" },
  { on: ENTER_END, keys: "create-bonfire incendiary-cloud" },
  { on: { start: 10 }, keys: "corrupting-spores" },
  { on: { end: 5 }, keys: "dust-devil" },
  { on: { start: 0 }, keys: "maddening-darkness stinking-cloud delerium-meteor-swarm" },
  { isCarried: true, on: { start: 0 }, keys: "gust-of-wind" },
  { on: { enter: 0, swept: 0 }, keys: "whirlwind" },
  { on: { end: 5, swept: 0 }, keys: "flaming-sphere" },
  { on: { enter: 0, end: 10 }, keys: "wall-of-fire" },
  { on: { end: 0 }, keys: "wall-of-light dawn" },
  { on: { enter: 20, start: 20 }, keys: "prismatic-wall" },
];
const CHANGED_2024: readonly RuleBatch[] = [
  { slow: 2, isOnGround: true, on: ENTER_END, keys: "evards-black-tentacles" },
  { slow: 2, on: ENTER_END, keys: "blade-barrier" },
  { on: ENTER_END, keys: "cloud-of-daggers jallarzis-storm-of-radiance" },
  { on: { ...ENTER_END, swept: 0 }, keys: "cloudkill incendiary-cloud moonbeam conjure-celestial" },
  { isCarried: true, on: { end: 0 }, keys: "gust-of-wind" },
];

const GLOWING: ReadonlySet<string> = new Set("wall-of-fire wall-of-light prismatic-wall create-bonfire flaming-sphere incendiary-cloud moonbeam daylight dawn sickening-radiance conjure-celestial".split(" "));

/// Значна заслоненість і магічна темрява: погляд спиняється на межі, а хто всередині, бачить лише власну клітинку.
/// shortcut: хатинка Леомунда непрозора тільки ззовні, а їдкі випари сліплять тільки тих, хто в них; додати, коли зона вмітиме діяти в один бік.
const OPAQUE: ReadonlySet<string> = new Set("fog-cloud darkness dark-star sleet-storm hunger-of-hadar conjure-the-deep-haze incendiary-cloud maddening-darkness stinking-cloud cloudkill nerve-gas".split(" "));

/// Опис ставить їх на землю чи тверду поверхню, хоч діють вони й угору.
const ROOTED: ReadonlySet<string> = new Set("whirlwind magic-circle create-bonfire flaming-sphere wall-of-fire wall-of-ice wall-of-thorns wind-wall wall-of-water wall-of-sand".split(" "));

const MOVES: readonly (ZoneMove & { keys: string })[] = [
  { feet: 60, path: "free", keys: "moonbeam dawn" },
  { feet: 30, path: "free", keys: "healing-spirit conjure-celestial" },
  { feet: 30, path: "ground", keys: "flaming-sphere dust-devil whirlwind" },
  { feet: 10, path: "away", keys: "cloudkill incendiary-cloud" },
];
const MOVE_BY_SPELL = new Map(MOVES.flatMap(({ keys, ...move }) => keys.split(" ").map((key) => [key, move] as const)));

const indexRules = (batches: readonly RuleBatch[]) => new Map(batches.flatMap(({ keys, ...rule }) => keys.split(" ").map((key) => [key, { ...PLAIN, ...rule }] as const)));
const RULES = indexRules(SHARED);
const RULES_2024 = new Map([...RULES, ...indexRules(CHANGED_2024)]);

export const listZoneSpells = (ruleset: Ruleset): string[] => [...(ruleset === "RULES_2024" ? RULES_2024 : RULES).keys()];

export function findZoneRule(ruleset: Ruleset, spell: string): ZoneRule | null {
  const rule = (ruleset === "RULES_2024" ? RULES_2024 : RULES).get(spell);
  return rule ? { ...rule, isGlowing: GLOWING.has(spell), blocks: findWall(ruleset, spell)?.blocks ?? (OPAQUE.has(spell) ? ["sight"] : []), move: MOVE_BY_SPELL.get(spell) ?? null } : null;
}

/// Чи має зона стояти на опорі.
export function isZoneRooted(ruleset: Ruleset, spell: string): boolean {
  const rule = findZoneRule(ruleset, spell);
  return !!rule && (rule.isOnGround || rule.isSlowOnGround || ROOTED.has(spell));
}

/// Розміри зони бере опис, а не той, хто її ставить.
export function isZoneVolumeAllowed(ruleset: Ruleset, spell: string, volume: SpellVolume): boolean {
  if (findWall(ruleset, spell)) return isWallAllowed(ruleset, spell, volume);
  const shape = findSpatialProfile(ruleset, spell)?.shape;
  return !!shape && shape.shape === volume.shape && isSizeAllowed(spell, shape.sizeFeet, volume.sizeFeet) && shape.heightFeet === volume.heightFeet && shape.widthFeet === volume.widthFeet && !volume.points && !volume.bend && !volume.side;
}
