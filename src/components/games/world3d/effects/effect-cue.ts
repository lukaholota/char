import type { Vector3 } from "three";
import type { Ruleset } from "@/rules/types";
import type { StandingZone } from "@/rules/world3d/spells/zone-looks";
import type { SpellVolume } from "@/rules/world3d/volumes";
import type { SoundCue } from "../sound/sound-cue";

export type EffectOutcome = "hit" | "miss" | "saved" | "healed" | null;
export type EffectTarget = { key: string; feet: Vector3; height: number; radius?: number; outcome: EffectOutcome };
/// Що сталося, без знання про сервер і кидки: постановка складає подію, програвач показує.
export type EffectCue = {
  ruleset: Ruleset;
  /// Ключ `buildSpellKey`; null — удар зброєю.
  spell: string | null;
  /// Варіант із реєстру `spell-choices`; немає — гравець не обирав.
  choice?: string;
  damageType: string | null;
  /// Стріляють, навіть упритул.
  isShot?: boolean;
  from: Vector3 | null;
  to: Vector3;
  volume: SpellVolume | null;
  targets: readonly EffectTarget[];
  /// Скільки кубиків шкоди кинули в кожну ціль.
  dice?: number;
  /// Вага удару з боку бою: від неї ростуть іскри й спалах на цілі. Без force критичний важить півтора.
  force?: number;
  isCritical?: boolean;
  /// Шар «частинки» вимкнено в стенді.
  withoutSparks?: boolean;
  seed: number;
};
/// Секунди від початку: коли зʼявиться головний удар і коли все згасне.
export type EffectTiming = { impact: number; end: number };
/// `cancel` прибирає слід лише цього показу; після кінця нічого не робить.
/// `targetImpacts` — коли удар доходить до кожної цілі (секунди від `play`, за ключем фігури).
export type EffectRun = EffectTiming & { targetImpacts: Readonly<Record<string, number>>; cancel(): void };

/// `key` — ключ фігури, навколо якої аура тримається.
export type SustainedAura = { key: string; spell: string; ruleset: Ruleset; choice?: string };

export interface EffectPlayer {
  /// false — ефекти ще їдуть або гріються.
  isReady(): boolean;
  /// Замах, головний удар (секунди від `play`) і звуки показу, відомі до його початку.
  prepare(cue: EffectCue): { windup: number; impact: number; sounds: readonly SoundCue[] };
  play(cue: EffectCue): EffectRun;
  /// Повний перелік чинних аур: чого в ньому немає, те згасає.
  sustain(auras: readonly SustainedAura[]): void;
  /// Те саме для зон, що стоять на місці; `volume` — уже там, де її показувати.
  standZones(zones: readonly StandingZone[]): void;
  /// false — нічого не рухається.
  update(seconds: number): boolean;
  clear(): void;
  dispose(): void;
}
