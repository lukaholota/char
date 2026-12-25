import type { Ruleset } from "@/rules/types";
import { findSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { PRESENTED_SPELLS } from "@/rules/world3d/spells/spell-presentations";
import { PRESENTED_DAMAGE } from "@/rules/world3d/spells/strike-presentations";
import { toVec3Mm, type CrewActor } from "../../actors/actor-crew";
import type { EffectCue, EffectOutcome } from "../effect-cue";
import { findChest } from "../find-chest";

export const GALLERY_OUTCOMES = ["hit", "miss", "saved", "healed"] as const satisfies readonly EffectOutcome[];
export type GalleryOutcome = (typeof GALLERY_OUTCOMES)[number];
export type GalleryEntry = { key: string; spell: string | null; damageType: string | null; isShot?: boolean };

export const GALLERY_ENTRIES: readonly GalleryEntry[] = [
  ...PRESENTED_SPELLS.map((spell) => ({ key: spell, spell, damageType: null })),
  ...PRESENTED_DAMAGE.map((damageType) => ({ key: `удар: ${damageType.toLowerCase()}`, spell: null, damageType })),
  { key: "постріл", spell: null, damageType: "PIERCING", isShot: true },
  { key: "інше закляття", spell: "unknown", damageType: null },
];

type Scene = { ruleset: Ruleset; caster: CrewActor; targets: readonly CrewActor[]; outcome: GalleryOutcome; isHidden: boolean; seed: number };

/// Подія такого самого вигляду, яку в грі складає постановка бою.
export function buildGalleryCue({ spell, damageType, isShot }: GalleryEntry, { ruleset, caster, targets, outcome, isHidden, seed }: Scene): EffectCue {
  const profile = spell ? findSpatialProfile(ruleset, spell) : null;
  const [first] = targets;
  const from = findChest(caster);
  const isSelf = profile?.reach === "self" && profile.aims === "nothing";
  const to = profile?.aims === "point" ? first.spot.clone() : isSelf ? from.clone() : findChest(first);
  const center = profile?.center === "caster" ? (profile.isAttached ? caster.spot : from) : to;
  const way = to.clone().sub(from);
  const volume = profile?.shape
    ? { ...profile.shape, origin: toVec3Mm(center), yaw: (Math.atan2(way.x, way.z) * 180) / Math.PI, pitch: 0 }
    : null;
  const aimed = volume || isSelf || profile?.aims === "point" ? (volume ? targets : []) : profile && profile.picks > 1 ? [first, first, targets[1]] : [first];
  return { ruleset, spell, damageType, isShot, from: isHidden ? null : from, to, volume, seed, targets: aimed.map(({ key, spot, figure }) => ({ key, feet: spot.clone(), height: figure.height, outcome })) };
}
