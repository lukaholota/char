import { SELF, type FactBatch } from "./fact-batch";

/// Лише на себе або сам герой переноситься; без зони.
export const SELF_FACTS: readonly FactBatch[] = [
  { ...SELF, blockedBy: [], keys: `
    booming-blade friends blade-ward green-flame-blade encode-thoughts primal-savagery produce-flame divine-favor detect-evil-and-good detect-magic
    detect-poison-and-disease wrathful-smite hail-of-thorns thunderous-smite disguise-self expeditious-retreat armor-of-agathys ensnaring-strike
    searing-smite absorb-elements stream-of-consumption speak-with-animals comprehend-languages toxic-shield false-life zephyr-strike shield
    see-invisibility detect-thoughts mirror-image flame-blade gift-of-gab alter-self caustic-grip kinetic-jaunt shadow-blade wristpocket
    borrowed-knowledge locate-object locate-animals-or-plants augury blur branding-smite warp-sense lightning-arrow vampiric-touch spirit-shroud
    vanish-to-the-space-between-worlds melfs-minute-meteors blink blinding-smite ashardalons-stride guardian-of-nature divination fire-shield
    locate-creature staggering-smite shadow-of-moil tree-stride contact-other-plane commune commune-with-nature legend-lore banishing-smite mislead
    dispel-evil-and-good scrying investiture-of-stone magic-jar contingency primordial-ward tashas-otherworldly-guise find-the-path eyebite
    tensers-transformation draconic-transformation etherealness crown-of-stars glibness contaminated-power control-weather wish time-stop invulnerability
    shapechange divine-smite arcane-vigor shining-smite fount-of-moonlight` },
  { ...SELF, rangeFeet: 30, aims: "point", center: "point", blockedBy: ["sight"], keys: "misty-step" },
  { ...SELF, rangeFeet: 60, aims: "point", center: "point", blockedBy: ["sight"], keys: "far-step" },
  { ...SELF, rangeFeet: 500, aims: "point", center: "point", blockedBy: [], keys: "dimension-door" },
];
