import type { Ruleset } from "@/rules/types";
import { findChoiceLook } from "@/rules/world3d/spells/choice-looks";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { listSpellChoices } from "@/rules/world3d/spells/spell-choices";
import { PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { PRESENTED_DAMAGE } from "@/rules/world3d/spells/strike-presentations";
import { toVec3Mm, type CrewActor } from "../../actors/actor-crew";
import type { EffectCue, EffectOutcome } from "../effect-cue";
import { findChest } from "../find-chest";

export const GALLERY_OUTCOMES = ["hit", "crit", "down", "miss", "saved", "healed"] as const;
export type GalleryOutcome = (typeof GALLERY_OUTCOMES)[number];
const toCueOutcome = (outcome: GalleryOutcome): EffectOutcome => (outcome === "crit" || outcome === "down" ? "hit" : outcome);

/// У грі тип шкоди чарів приносить кидок; стенд кидків не має, а від типу залежить слід на ґрунті.
const SPELL_DAMAGE: Readonly<Record<string, string>> = {
  fireball: "FIRE", "fire-bolt": "FIRE", "burning-hands": "FIRE", "flame-strike": "FIRE", "cone-of-cold": "COLD", "ray-of-frost": "COLD", frostbite: "COLD",
  "ice-knife": "COLD", thunderwave: "THUNDER", shatter: "THUNDER", "witch-bolt": "LIGHTNING", "lightning-lure": "LIGHTNING", "lightning-bolt": "LIGHTNING",
  "magic-missile": "FORCE", "eldritch-blast": "FORCE", "vampiric-touch": "NECROTIC", "divine-smite": "RADIANT",
  "blinding-smite": "RADIANT", "branding-smite": "RADIANT", "shining-smite": "RADIANT", "searing-smite": "FIRE", "green-flame-blade": "FIRE", "thunderous-smite": "THUNDER",
  "wrathful-smite": "PSYCHIC", "banishing-smite": "FORCE", "lightning-arrow": "LIGHTNING", "hail-of-thorns": "PIERCING", "ensnaring-strike": "PIERCING", "primal-savagery": "ACID",
};
export type GalleryEntry = { key: string; spell: string | null; damageType: string | null; isShot?: boolean; choice?: string };

const EDITIONS: readonly Ruleset[] = ["RULES_2014", "RULES_2024"];
const listShownChoices = (spell: string) => [...new Set(EDITIONS.flatMap((ruleset) => listSpellChoices(ruleset, spell).map(({ key }) => key).filter((key) => findChoiceLook(ruleset, spell, key))))];

export const GALLERY_ENTRIES: readonly GalleryEntry[] = [
  ...PRESENTED_SPELLS.map((spell) => ({ key: spell, spell, damageType: null })),
  ...PRESENTED_SPELLS.flatMap((spell) => listShownChoices(spell).map((choice) => ({ key: `${spell}@${choice}`, spell, damageType: null, choice }))),
  ...PRESENTED_DAMAGE.map((damageType) => ({ key: `удар: ${damageType.toLowerCase()}`, spell: null, damageType })),
  { key: "постріл", spell: null, damageType: "PIERCING", isShot: true },
  { key: "інше закляття", spell: "unknown", damageType: null },
];

type Scene = { ruleset: Ruleset; caster: CrewActor; targets: readonly CrewActor[]; outcome: GalleryOutcome; isHidden: boolean; seed: number };

/// Подія такого самого вигляду, яку в грі складає постановка бою.
export function buildGalleryCue({ spell, damageType, isShot, choice }: GalleryEntry, { ruleset, caster, targets, outcome, isHidden, seed }: Scene): EffectCue {
  const profile = spell ? findSpatialProfile(ruleset, spell) : null;
  const [first] = targets;
  const from = findChest(caster);
  /// Дотик із шкодою лягає на заклинача лише за правилом: у бою ним бʼють ворога.
  const strikesOther = Boolean(spell && SPELL_DAMAGE[spell]) && !profile?.shape;
  const isSelf = profile?.reach === "self" && profile.aims === "nothing" && !strikesOther;
  const to = profile?.aims === "point" ? first.spot.clone() : isSelf ? from.clone() : findChest(first);
  const center = profile?.center === "caster" ? (profile.isAttached ? caster.spot : from) : to;
  const way = to.clone().sub(from);
  const volume = profile?.shape
    ? { ...profile.shape, origin: toVec3Mm(center), yaw: (Math.atan2(way.x, way.z) * 180) / Math.PI, pitch: profile.shape.shape === "cube" && profile.center !== "caster" ? 90 : 0 }
    : null;
  const aimed = volume || isSelf || profile?.aims === "point" ? (volume ? targets : []) : profile && profile.picks > 1 ? [first, first, targets[1]] : [first];
  return { ruleset, spell, choice, damageType: damageType ?? (spell ? SPELL_DAMAGE[spell] ?? null : null), isShot, isCritical: outcome === "crit", from: isHidden ? null : from, to, volume, seed, targets: aimed.map(({ key, spot, figure }) => ({ key, feet: spot.clone(), height: figure.height, outcome: toCueOutcome(outcome) })) };
}
