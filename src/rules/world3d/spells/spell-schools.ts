import type { Ruleset } from "@/rules/types";

export const SPELL_SCHOOLS = ["evocation", "conjuration", "transmutation", "abjuration", "necromancy", "enchantment", "divination", "illusion"] as const;
export type SpellSchool = (typeof SPELL_SCHOOLS)[number];

/// Школи з каталогу: сцені потрібен лише ключ, тож повного каталогу клієнт не вантажить. Звіряє tests/rules/world3d/spells/spell-schools.test.ts.
const SCHOOLS_2014: Readonly<Record<SpellSchool, string>> = {
  evocation: `
    acid-burn acrid-orb aganazzars-scorcher aura-of-vitality bigbys-hand blade-barrier blinding-smite booming-blade branding-smite burning-hands caustic-grip chain-lightning
    chaos-bolt chromatic-orb cone-of-cold contingency continual-flame corrosive-blast crown-of-stars crusaders-mantle cure-wounds dancing-lights dark-star darkness dawn
    daylight delayed-blast-fireball delerium-blast delerium-orb destructive-wave divine-favor divine-word earth-tremor earthquake eldritch-blast faerie-fire fetid-blade
    fire-bolt fire-shield fire-storm fireball flame-blade flame-strike forcecage frost-fingers frostbite gravity-fissure gravity-sinkhole green-flame-blade guiding-bolt
    gust-of-wind hallow heal healing-word hellish-rebuke holy-weapon ice-storm immolation jims-magic-missile leomunds-tiny-hut light lightning-bolt lightning-lure
    maddening-darkness maelstrom magic-missile mass-cure-wounds mass-heal mass-healing-word melfs-acid-arrow melfs-minute-meteors meteor-swarm miasma moonbeam
    mordenkainens-sword octarine-spray otilukes-freezing-sphere otilukes-resilient-sphere power-word-heal prayer-of-healing prismatic-spray pulse-wave ravenous-void
    ray-of-frost rimes-binding-ice sacred-flame scorching-ray searing-smite sending shatter shocking-grasp sickening-radiance snillocs-snowball-swarm spiritual-weapon
    staggering-smite storm-sphere sunbeam sunburst tashas-caustic-brew telepathy thunderclap thunderous-smite thunderwave tranquilizing-toxin vitriolic-sphere wall-of-fire
    wall-of-force wall-of-ice wall-of-light wall-of-sand wall-of-stone wall-of-water warding-wind warp-bolt whirlwind wind-wall witch-bolt word-of-radiance wrath-of-nature
    wrathful-smite
  `,
  conjuration: `
    acid-rain acid-splash air-bubble arcane-gate arms-of-hadar banish-to-the-space-between-worlds biohazard blade-of-disaster breath-of-nightshade call-lightning
    cloud-of-daggers cloudkill conjure-animals conjure-barrage conjure-celestial conjure-elemental conjure-fey conjure-minor-elementals conjure-the-deep-haze conjure-volley
    conjure-woodland-beings create-bonfire create-food-and-water demiplane dimension-door drawmijs-instant-summons dream-of-the-blue-veil dust-devil ensnaring-strike entangle
    envenom evards-black-tentacles far-step find-familiar find-greater-steed find-steed flaming-sphere flock-of-familiars fog-cloud galders-speedy-courier galders-tower gate
    grasping-vine grease guardian-of-faith hail-of-thorns healing-spirit heroes-feast hunger-of-hadar ice-knife incendiary-cloud infernal-calling infestation insect-plague
    leomunds-secret-chest mage-hand maze mephitic-vapors mighty-fortress misty-step mordenkainens-faithful-hound mordenkainens-magnificent-mansion pandemic plague-wind
    planar-ally plane-shift poison-needle poison-spray poison-wave produce-flame reality-break ride-the-rifts scatter sleet-storm spirit-guardians spray-of-cards
    steel-wind-strike stinking-cloud storm-of-vengeance summon-aberration summon-beast summon-celestial summon-construct summon-delerium-elemental summon-draconic-spirit
    summon-elemental summon-fey summon-fiend summon-greater-demon summon-lesser-demons summon-shadowspawn summon-the-thing-with-the-writhing-tail sword-burst teleport
    teleportation-circle temple-of-the-gods tensers-floating-disk thunder-step tidal-wave toxic-barrage toxic-shield transport-via-plants tree-stride tsunami unseen-servant
    vortex-warp wall-of-thorns watery-sphere web wish word-of-recall wristpocket
  `,
  transmutation: `
    alter-self animal-shapes animate-objects ashardalons-stride awaken barkskin blink bones-of-the-earth catapult contaminated-power control-flames control-water
    control-weather control-winds controlled-mutation cordon-of-arrows create-homunculus create-magen create-or-destroy-water create-spelljamming-helm darkvision disintegrate
    draconic-transformation dragons-breath druidcraft earthbind elemental-bane elemental-weapon enhance-ability enlarge-reduce erupting-earth etherealness expeditious-retreat
    fabricate feather-fall flame-arrows flesh-to-stone fly forced-evolution gaseous-form giant-insect glibness goodberry guardian-of-nature gust haste heat-metal
    horrific-transformation immovable-object investiture-of-flame investiture-of-ice investiture-of-stone investiture-of-wind jump kinetic-jaunt knock levitate
    lightning-arrow longstrider magic-stone magic-weapon magnify-gravity mass-polymorph maximilians-earthen-grasp meld-into-stone mending message mold-earth move-earth
    passwall plant-growth polymorph prestidigitation primal-savagery purify-food-and-drink pyrotechnics regenerate reincarnate reverse-gravity rope-trick sequester
    shape-water shapechange shillelagh siphon-contamination siphon-time skill-empowerment skywrite slow speak-with-plants spider-climb spike-growth stone-shape swift-quiver
    tashas-otherworldly-guise telekinesis temporal-shunt tensers-transformation thaumaturgy thorn-whip time-stop tiny-servant transmute-rock true-polymorph unbind-gravity
    venomous-aura vitriol-ichor water-breathing water-walk wind-walk zephyr-strike
  `,
  abjuration: `
    absorb-elements aid alarm antilife-shell antimagic-field arcane-lock armor-of-agathys aura-of-life aura-of-purity banishing-smite banishment beacon-of-hope blade-ward
    ceremony circle-of-power contamination-immunity counterspell death-ward dispel-evil-and-good dispel-magic druid-grove fizbans-platinum-shield forbiddance
    freedom-of-movement gate-seal globe-of-invulnerability glyph-of-warding greater-restoration guards-and-wards holy-aura imprisonment intellect-fortress invigorate
    invulnerability last-rites lesser-restoration linked-glyphs mage-armor magic-circle mind-blank mordenkainens-private-sanctum neutralizing-field nondetection
    pass-without-trace planar-binding primordial-ward prismatic-wall protection-from-energy protection-from-evil-and-good protection-from-poison purge-contamination
    remove-curse resistance sacrament-of-the-falling-fire sanctuary shield shield-of-faith snare stoneskin symbol vanish-to-the-space-between-worlds warding-bond
  `,
  necromancy: `
    abi-dalzims-horrid-wilting animate-dead astral-projection bacterial-barrage bestow-curse blight blindness-deafness blood-worm cause-fear chill-touch circle-of-death clone
    contagion corpse-explosion corrupting-spores create-undead danse-macabre enervation eyebite false-life feign-death finger-of-death gentle-repose grasping-ghost
    grievous-wounds harm infect inflict-wounds life-transference magic-jar negative-energy-flood nerve-gas ocular-necrosis pestilence raise-dead ray-of-contamination
    ray-of-enfeeblement ray-of-sickness resurrection revivify sapping-sting septic-shock shadow-of-moil soul-cage spare-the-dying speak-with-dead spirit-of-death
    spirit-shroud stream-of-consumption summon-undead tether-essence time-ravage toll-the-dead touch-of-death true-resurrection vampiric-touch vile-necrosis wither-and-bloom
  `,
  enchantment: `
    animal-friendship animal-messenger antagonize antipathy-sympathy bane bless calm-emotions catnap charm-monster charm-person comet-shards command compelled-duel compulsion
    confusion contaminated-hands corrupted-cure crown-of-madness delerium-meteor-swarm dissonant-whispers dominate-beast dominate-monster dominate-person encode-thoughts
    enemies-abound enthrall fast-friends feeblemind friends geas gift-of-gab heroism hex hold-monster hold-person incite-greed jims-glowing-coin mass-suggestion mind-sliver
    modify-memory motivational-speech octarine-sword ottos-irresistible-dance power-word-kill power-word-pain power-word-stun psychic-scream raulothims-psychic-lance
    silvery-barbs sleep storm-of-contamination suggestion synaptic-static tashas-hideous-laughter tashas-mind-whip vicious-mockery zone-of-truth
  `,
  divination: `
    arcane-eye augury beast-bond beast-sense borrowed-knowledge clairvoyance commune commune-with-nature comprehend-languages contact-other-plane detect-evil-and-good
    detect-magic detect-poison-and-disease detect-thoughts divination find-the-path find-traps foresight fortunes-favor gift-of-alacrity guidance hunters-mark identify
    legend-lore locate-animals-or-plants locate-creature locate-object mind-spike rarys-telepathic-bond scrying see-invisibility speak-with-animals tongues true-seeing
    true-strike warp-sense
  `,
  illusion: `
    blur color-spray creation disguise-self distort-value dream fear greater-invisibility hallucinatory-terrain hypnotic-pattern illusory-dragon illusory-script invisibility
    magic-mouth major-image mental-prison minor-illusion mirage-arcane mirror-image mislead nathairs-mischief nystuls-magic-aura phantasmal-force phantasmal-killer
    phantom-steed programmed-illusion project-image seeming shadow-blade silence silent-image simulacrum weave-the-elder-sign weird
  `,
};

/// Лише нове в 2024 й те, що перейшло до іншої школи.
const CHANGES_2024: Readonly<Record<SpellSchool, string>> = {
  evocation: `
    acid-splash divine-smite fount-of-moonlight jallarzis-storm-of-radiance sorcerous-burst starry-wisp
  `,
  conjuration: `
    banishing-smite etherealness giant-insect goodberry summon-dragon tashas-bubbling-cauldron
  `,
  transmutation: `
    blindness-deafness divine-favor earthquake elementalism shining-smite stoneskin
  `,
  abjuration: `
    arcane-vigor aura-of-vitality contingency cure-wounds hallow heal healing-word mass-cure-wounds mass-heal mass-healing-word otilukes-resilient-sphere prayer-of-healing
  `,
  necromancy: `
    poison-spray reincarnate wrathful-smite
  `,
  enchantment: `
    befuddlement glibness power-word-fortify power-word-heal staggering-smite yolandes-regal-presence
  `,
  divination: `
    sending telepathy
  `,
  illusion: `
    dancing-lights
  `,
};

const readSchools = (table: typeof SCHOOLS_2014) => new Map(SPELL_SCHOOLS.flatMap((school) => table[school].trim().split(/\s+/).filter(Boolean).map((key) => [key, school] as const)));
const KNOWN: Readonly<Record<Ruleset, ReadonlyMap<string, SpellSchool>>> = {
  RULES_2014: readSchools(SCHOOLS_2014),
  RULES_2024: new Map([...readSchools(SCHOOLS_2014), ...readSchools(CHANGES_2024)]),
};

export const findSpellSchool = (ruleset: Ruleset, key: string): SpellSchool | null => KNOWN[ruleset].get(key) ?? null;
