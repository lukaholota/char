import { PATH_AND_SIGHT, PLACE, type FactBatch } from "./fact-batch";

/// Обирають місце чи річ: закликання, стіни, марева. Форми стін — у wall-forms.
export const PLACE_FACTS: readonly FactBatch[] = [
  { ...PLACE, reach: "touch", rangeFeet: 5, keys: `
    shillelagh mending light magic-stone goodberry illusory-script snare identify distort-value arcane-lock continual-flame flock-of-familiars
    magic-weapon rope-trick immovable-object meld-into-stone tiny-servant linked-glyphs flame-arrows fetid-blade elemental-weapon leomunds-secret-chest
    stone-shape hallow holy-weapon create-spelljamming-helm swift-quiver guards-and-wards druid-grove forbiddance drawmijs-instant-summons
    create-homunculus create-magen clone` },
  { ...PLACE, rangeFeet: 5, keys: "cordon-of-arrows tashas-bubbling-cauldron" },
  { ...PLACE, rangeFeet: 10, keys: "prestidigitation find-familiar animate-dead galders-speedy-courier teleportation-circle transport-via-plants" },
  { ...PLACE, rangeFeet: 10, picks: 3, keys: "create-undead" },
  { ...PLACE, rangeFeet: 30, keys: `
    thaumaturgy mage-hand minor-illusion druidcraft alarm magic-mouth find-steed galders-tower create-food-and-water phantom-steed arcane-eye
    find-greater-steed creation heroes-feast elementalism` },
  { ...PLACE, rangeFeet: 30, blockedBy: PATH_AND_SIGHT, keys: `
    mold-earth shape-water tensers-floating-disk maximilians-earthen-grasp guardian-of-faith mordenkainens-faithful-hound giant-insect grasping-vine
    passwall` },
  { ...PLACE, blockedBy: PATH_AND_SIGHT, keys: `
    control-flames knock jims-glowing-coin summon-lesser-demons wall-of-water conjure-animals summon-greater-demon spirit-of-death conjure-woodland-beings
    summon-draconic-spirit demiplane gate prismatic-wall blade-of-disaster summon-dragon` },
  { ...PLACE, keys: "catapult silent-image unseen-servant spiritual-weapon planar-ally mordenkainens-sword octarine-sword" },
  { ...PLACE, picks: 5, blockedBy: PATH_AND_SIGHT, keys: "danse-macabre" },
  { ...PLACE, rangeFeet: 90, blockedBy: PATH_AND_SIGHT, keys: `
    summon-beast summon-undead summon-shadowspawn summon-fey wall-of-sand summon-aberration summon-elemental summon-the-thing-with-the-writhing-tail
    summon-construct conjure-minor-elementals summon-celestial infernal-calling summon-fiend conjure-fey conjure-celestial` },
  { ...PLACE, rangeFeet: 90, keys: "summon-delerium-elemental conjure-elemental blade-barrier" },
  { ...PLACE, rangeFeet: 100, keys: "forcecage" },
  { ...PLACE, rangeFeet: 120, keys: `
    dancing-lights tidal-wave wind-wall mordenkainens-private-sanctum wall-of-fire wall-of-force wall-of-stone wall-of-light programmed-illusion
    move-earth wall-of-ice wall-of-thorns miasma` },
  { ...PLACE, rangeFeet: 120, blockedBy: PATH_AND_SIGHT, keys: "major-image fabricate bigbys-hand contaminated-hands temple-of-the-gods illusory-dragon" },
  { ...PLACE, rangeFeet: 120, picks: 10, keys: "animate-objects" },
  { ...PLACE, rangeFeet: 120, picks: 6, blockedBy: PATH_AND_SIGHT, keys: "bones-of-the-earth" },
  { ...PLACE, rangeFeet: 150, keys: "fire-storm" },
  { ...PLACE, rangeFeet: 300, keys: "control-water hallucinatory-terrain mordenkainens-magnificent-mansion" },
  { ...PLACE, rangeFeet: 500, picks: 2, blockedBy: PATH_AND_SIGHT, keys: "arcane-gate" },
  { ...PLACE, rangeFeet: 5280, blockedBy: PATH_AND_SIGHT, keys: "skywrite mirage-arcane mighty-fortress tsunami storm-of-vengeance" },
  { ...PLACE, rangeFeet: 5280, blockedBy: [], keys: "clairvoyance" },
  { ...PLACE, rangeFeet: 2640000, blockedBy: [], keys: "project-image" },
];
