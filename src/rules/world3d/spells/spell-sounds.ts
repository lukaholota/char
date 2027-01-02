import type { EffectPresentation, EffectRecipe, EffectSound } from "./effect-steps";
import { SPELL_LOOP_SECONDS, SPELL_SOUND_FAMILIES, SPELL_SOUND_FILES } from "./spell-sound-catalog";

export type SpellSoundStage = "prepare" | "aim" | "cast" | "impact" | "sustain";

const DAMAGE_FAMILIES: Record<string, string> = {
  FIRE: "fire", COLD: "frost", LIGHTNING: "lightning", THUNDER: "thunder", ACID: "acid",
  POISON: "poison", NECROTIC: "necrotic", RADIANT: "radiant", PSYCHIC: "psychic", FORCE: "force",
};
const CAST_GAIN = 0.6;
const IMPACT_GAIN = 0.75;

/// Свій звук закляття, інакше звук його сімʼї; вибраний тип шкоди веде в свою сімʼю.
export function findSpellSound(spell: string, stage: SpellSoundStage, damageType?: string | null): string | null {
  const entry = SPELL_SOUND_FAMILIES[spell];
  if (!entry) return null;
  const [usual, size] = entry;
  const chosen = damageType ? DAMAGE_FAMILIES[damageType] : undefined;
  const family = chosen ?? usual;
  const own = family === usual ? [`spell.${spell}.${stage}`] : [];
  return [...own, `family.${family}.${stage}-${size}`, `family.${family}.${stage}`].find((name) => name in SPELL_SOUND_FILES) ?? null;
}

export const findSoundUrl = (name: string) => (name in SPELL_SOUND_FILES ? `/sounds/spells/${name}.${SPELL_SOUND_FILES[name]}.mp3` : null);

export const findLoopSeconds = (name: string): number | null => SPELL_LOOP_SECONDS[name] ?? null;

export type VoicedSpell = { spell: string; damageType?: string | null; isHidden?: boolean; isOwnCast?: boolean; isOnBody: (recipe: EffectRecipe) => boolean };

/// Записи замість синтезованих звуків показу; свист промаху лишається.
export function voiceSpell(shown: EffectPresentation, { spell, damageType, isHidden, isOwnCast, isOnBody }: VoicedSpell): EffectPresentation {
  const cast = findSpellSound(spell, "cast", damageType);
  const impact = findSpellSound(spell, "impact", damageType);
  if (!cast && !impact) return shown;
  const isReleased = shown.recipe === "beam" || shown.steps.some(({ kind }) => kind === "flight");
  const sounds: EffectSound[] = shown.sounds.filter((sound) => "when" in sound && sound.when === "miss");
  if (cast && !isHidden) sounds.push({ name: cast, from: isReleased ? "flight" : "start", at: 0, gain: CAST_GAIN, place: "source" });
  /// Без цілі влучати нема в що, хіба чари живуть на самому тілі.
  if (impact && !(isOwnCast && !isOnBody(shown.recipe))) sounds.push({ name: impact, from: "impact", at: 0, gain: IMPACT_GAIN, place: "targets", ...(isOwnCast ? {} : { when: "hit" }) });
  return { ...shown, sounds };
}
