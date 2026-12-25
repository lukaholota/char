import { PATH_AND_SIGHT, type FactBatch } from "./fact-batch";

/// Обирають істоту; без зони.
export const TARGET_FACTS: readonly FactBatch[] = [
  { reach: "touch", rangeFeet: 5, keys: `
    spare-the-dying guidance resistance shocking-grasp heroism gift-of-alacrity inflict-wounds protection-from-evil-and-good cure-wounds mage-armor
    longstrider jump ceremony barkskin protection-from-poison lesser-restoration invisibility gentle-repose nystuls-magic-aura warding-bond spider-climb
    enhance-ability beast-sense darkvision revivify gaseous-form protection-from-energy remove-curse tongues bestow-curse nondetection purge-contamination
    fly feign-death greater-invisibility horrific-transformation death-ward stoneskin forced-evolution freedom-of-movement greater-restoration contagion
    raise-dead skill-empowerment awaken reincarnate siphon-contamination true-seeing resurrection contamination-immunity regenerate simulacrum sequester
    mind-blank touch-of-death true-resurrection foresight power-word-heal` },
  { reach: "touch", rangeFeet: 5, blockedBy: PATH_AND_SIGHT, keys: "beast-bond" },
  { rangeFeet: 5, picks: 5, blockedBy: [], keys: "word-of-recall" },
  { reach: "touch", rangeFeet: 5, picks: 8, keys: "plane-shift" },
  { rangeFeet: 10, blockedBy: PATH_AND_SIGHT, keys: "poison-spray" },
  { rangeFeet: 10, keys: "speak-with-dead" },
  { rangeFeet: 10, picks: 8, blockedBy: [], keys: "teleport" },
  { rangeFeet: 10, picks: 8, keys: "astral-projection" },
  { rangeFeet: 15, blockedBy: PATH_AND_SIGHT, keys: "lightning-lure" },
  { rangeFeet: 20, picks: 8, keys: "dream-of-the-blue-veil" },
  { rangeFeet: 30, blockedBy: PATH_AND_SIGHT, keys: `
    infestation sapping-sting gust compelled-duel animal-friendship tashas-hideous-laughter charm-person enlarge-reduce suggestion ocular-necrosis
    blindness-deafness animal-messenger life-transference antagonize haste intellect-fortress blood-worm charm-monster blight modify-memory
    ottos-irresistible-dance true-polymorph imprisonment` },
  { rangeFeet: 30, keys: "bacterial-barrage true-strike thorn-whip witch-bolt sanctuary controlled-mutation fast-friends vitriol-ichor otilukes-resilient-sphere" },
  { rangeFeet: 30, picks: Infinity, blockedBy: PATH_AND_SIGHT, keys: "compulsion seeming divine-word animal-shapes" },
  { rangeFeet: 30, picks: 3, keys: "bless invigorate aid" },
  { rangeFeet: 30, picks: 10, blockedBy: PATH_AND_SIGHT, keys: "water-breathing water-walk wind-walk" },
  { rangeFeet: 30, picks: 3, blockedBy: PATH_AND_SIGHT, keys: "bane catnap" },
  { rangeFeet: 30, picks: Infinity, keys: "beacon-of-hope incite-greed" },
  { rangeFeet: 30, picks: 5, blockedBy: PATH_AND_SIGHT, keys: "steel-wind-strike scatter" },
  { rangeFeet: 30, picks: 6, blockedBy: PATH_AND_SIGHT, keys: "prayer-of-healing" },
  { rangeFeet: 30, picks: 8, keys: "rarys-telepathic-bond" },
  { rangeFeet: 30, picks: 12, keys: "sacrament-of-the-falling-fire" },
  { blockedBy: PATH_AND_SIGHT, keys: `
    toll-the-dead vicious-mockery frostbite poison-needle mind-sliver sacred-flame cause-fear infect command envenom hellish-rebuke silvery-barbs
    healing-word air-bubble levitate fortunes-favor mind-spike heat-metal hold-person phantasmal-force grasping-ghost counterspell banishment polymorph
    dominate-beast enervation geas dominate-person negative-energy-flood telekinesis heal flesh-to-stone soul-cage mental-prison ray-of-contamination
    disintegrate harm finger-of-death power-word-pain banish-to-the-space-between-worlds maze dominate-monster power-word-stun pandemic power-word-kill` },
  { keys: `
    ray-of-frost dissonant-whispers acrid-orb ice-knife ray-of-sickness shield-of-faith warp-bolt ray-of-enfeeblement tranquilizing-toxin planar-binding
    fizbans-platinum-shield antipathy-sympathy reality-break starry-wisp` },
  { picks: 2, blockedBy: PATH_AND_SIGHT, keys: "acid-splash tether-essence" },
  { picks: 5, keys: "feather-fall motivational-speech" },
  { picks: Infinity, blockedBy: PATH_AND_SIGHT, keys: "enthrall mass-heal" },
  { picks: 6, blockedBy: PATH_AND_SIGHT, keys: "mass-healing-word power-word-fortify" },
  { picks: 12, blockedBy: PATH_AND_SIGHT, keys: "mass-suggestion" },
  { rangeFeet: 90, blockedBy: PATH_AND_SIGHT, keys: "corrupted-cure chromatic-orb hunters-mark hex vortex-warp tashas-mind-whip elemental-bane immolation hold-monster time-ravage" },
  { rangeFeet: 90, keys: "sleep melfs-acid-arrow" },
  { rangeFeet: 90, picks: 3, blockedBy: PATH_AND_SIGHT, keys: "pestilence" },
  { rangeFeet: 90, picks: 10, blockedBy: PATH_AND_SIGHT, keys: "psychic-scream" },
  { rangeFeet: 120, keys: "fire-bolt chill-touch message eldritch-blast chaos-bolt guiding-bolt dispel-magic vile-necrosis sorcerous-burst" },
  { rangeFeet: 120, blockedBy: PATH_AND_SIGHT, keys: "delerium-orb crown-of-madness enemies-abound last-rites raulothims-psychic-lance phantasmal-killer temporal-shunt grievous-wounds" },
  { rangeFeet: 120, picks: 3, blockedBy: PATH_AND_SIGHT, keys: "magic-missile jims-magic-missile comet-shards" },
  { rangeFeet: 120, picks: 3, keys: "scorching-ray siphon-time" },
  { rangeFeet: 120, aims: "nothing", center: "caster", keys: "find-traps" },
  { rangeFeet: 120, picks: 4, keys: "toxic-barrage" },
  { rangeFeet: 120, picks: 10, blockedBy: PATH_AND_SIGHT, keys: "mass-polymorph" },
  { rangeFeet: 150, blockedBy: PATH_AND_SIGHT, keys: "septic-shock storm-of-contamination feeblemind befuddlement" },
  { rangeFeet: 150, picks: 4, blockedBy: PATH_AND_SIGHT, keys: "chain-lightning" },
  { rangeFeet: 300, blockedBy: PATH_AND_SIGHT, keys: "earthbind" },
  { rangeFeet: Infinity, blockedBy: [], keys: "sending dream telepathy" },
];
