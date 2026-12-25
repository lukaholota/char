import type { Ruleset } from "@/rules/types";
import type { SpellVolume } from "../volumes";
import type { EffectPalette } from "./effect-steps";
import { findChoiceLook } from "./choice-looks";
import { findSpatialProfile } from "./spatial-profile";
import { findSpellPresentation } from "./spell-presentations";

/// Аура, що стоїть, доки триває концентрація: її розмір — з правила, колір — зі школи чарів, духи — лише там, де вони є в самому заклятті.
export type SustainedLook = { palette: EffectPalette; form: Pick<SpellVolume, "shape" | "sizeFeet">; spirits: number; isFell?: boolean };

const GOLD: EffectPalette = { core: "#fff6d8", body: "#ffd98a", edge: "#c08f3c", dark: "#40331d" };
const PALETTES: Readonly<Record<string, EffectPalette>> = {
  "aura-of-vitality": { core: "#f2ffd9", body: "#a9e08a", edge: "#4f9a58", dark: "#1f3320" },
  "aura-of-life": { core: "#fffdf0", body: "#f3e6b4", edge: "#a89a62", dark: "#3a3524" },
  "aura-of-purity": { core: "#f2fbff", body: "#a9d8f0", edge: "#4d8fb4", dark: "#1d3340" },
  "circle-of-power": { core: "#eef3ff", body: "#9fb6f5", edge: "#4a63b8", dark: "#1f2744" },
  "pass-without-trace": { core: "#eaf5df", body: "#c3e6b6", edge: "#4f7d5d", dark: "#141c17" },
  "warding-wind": { core: "#f4fbff", body: "#b7cbd4", edge: "#6d8894", dark: "#2a363c" },
  "venomous-aura": { core: "#eaff9a", body: "#93c23f", edge: "#4c7324", dark: "#1d2a10" },
  "neutralizing-field": { core: "#e6e6ee", body: "#a3a3b4", edge: "#646478", dark: "#26262e" },
  "antilife-shell": { core: "#d8f5d0", body: "#6fa86e", edge: "#365c40", dark: "#15241a" },
  "antimagic-field": { core: "#e5dcff", body: "#9a86c9", edge: "#54427f", dark: "#221a36" },
  "conjure-woodland-beings": { core: "#f0ffd2", body: "#9ddc86", edge: "#3f8a5b", dark: "#183023" },
  "conjure-minor-elementals": { core: "#fff0c4", body: "#ffad5c", edge: "#b8562a", dark: "#3a1c10" },
};
const SPIRITS: Readonly<Record<string, number>> = { "spirit-guardians": 7 };
/// Виявлення бачить лише сам заклинач: для стола це не світло, що ходить за героєм.
const UNSEEN: ReadonlySet<string> = new Set(["detect-evil-and-good", "detect-magic", "detect-poison-and-disease"]);

export function findSustainedLook(ruleset: Ruleset, spell: string, choice?: string | null): SustainedLook | null {
  const profile = findSpatialProfile(ruleset, spell);
  if (!profile?.isAttached || !profile.shape || UNSEEN.has(spell)) return null;
  const chosen = findChoiceLook(ruleset, spell, choice);
  const palette = chosen?.palette ?? findSpellPresentation(ruleset, spell)?.palette ?? PALETTES[spell] ?? GOLD;
  return { palette, form: profile.shape, spirits: SPIRITS[spell] ?? 0, ...(chosen?.isFell ? { isFell: true } : {}) };
}

/// Коли аур більше, ніж тягне пристрій, лишаються ті, у яких є кого стерегтися.
export function chooseShownAuras<Aura extends { spell: string; ruleset: Ruleset }>(auras: readonly Aura[], limit: number): Aura[] {
  const countSpirits = ({ ruleset, spell }: Aura) => findSustainedLook(ruleset, spell)?.spirits ?? 0;
  return auras.filter(({ ruleset, spell }) => findSustainedLook(ruleset, spell)).sort((left, right) => countSpirits(right) - countSpirits(left)).slice(0, limit);
}
