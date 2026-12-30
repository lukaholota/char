import { CLERIC, CULT, DOUBLET, dressIn, DRUID, FURS, HATTED_WIZARD, MONK, ORDER, PLATE, RANGER, ROAD, ROGUE, TROUSERS, WIZARD, type Folk, type Wear } from "./creature-folk-wears";

const HUMAN = { race: "HUMAN_2014", size: "MEDIUM", women: [1, 3, 5] } as const;
const human = (wears: readonly Wear[], traits: Partial<Folk> = {}): Folk => ({ ...HUMAN, wears, ...traits });

const robe = (jacket: string, lining: string, trim = "#8f7648") => ({ jacket, lining, trim, cloth: "#2c2624", leather: "#4a2c1e" });
const wizard = (jacket: string, lining: string, trim?: string) => human([dressIn(HATTED_WIZARD, robe(jacket, lining, trim), "staff"), dressIn(WIZARD, robe(jacket, lining, trim), "staff")], { ages: [0.3, 0.75] });
const mage = wizard("#2d3a56", "#7a6238");
const apprentice = human([dressIn(WIZARD, robe("#4a5670", "#6a6258"), "staff")], { ages: [0.2, 0.35] });
const archmage = human([dressIn(HATTED_WIZARD, robe("#c9c4b6", "#3b3560", "#a08244"), "staff")], { ages: [0.75, 0.95], hairs: ["#d8d4cc", "#b8b4ac"] });

const DARK = (lining: string) => ({ jacket: "#221a1e", cloak: "#1c161a", lining, fur: "#26232a", leather: "#3a2c22", trim: lining, cloth: "#1c181b" });
const cultist = (lining: string) => human([dressIn(CULT, DARK(lining), "dagger"), dressIn(CULT, DARK(lining), "sword")]);
const fanatic = (lining: string) => human([dressIn({ ...CULT, shoulders: "warlock-bones" }, DARK(lining), "dagger")]);

const vestment = (jacket: string, shirt: string, trim = "#8f7648") => ({ jacket, shirt, trim, leather: "#4a3222", cloth: "#3a3430", lining: jacket });
const acolyte = human([dressIn({ ...TROUSERS, torso: "cleric-vestment" }, vestment("#8c7a5a", "#e0d6c0", "#6a5638"))], { ages: [0.2, 0.4] });
const priest = human([dressIn(CLERIC, vestment("#7a2a26", "#e0d6c0"), "mace"), dressIn(CLERIC, vestment("#2c4668", "#dcd8cc", "#b8b4a8"), "mace"), dressIn(CLERIC, vestment("#8a6a2c", "#e4dcc6"), "mace")], { ages: [0.35, 0.75] });

const GROVE = { jacket: "#474a33", cloth: "#5a4a32", fur: "#745634", leather: "#3f352a", trim: "#7a6542" };
const druid = human([dressIn(DRUID, GROVE, "staff"), dressIn(DRUID, { ...GROVE, jacket: "#5a4a2a", fur: "#805238" }, "staff")]);
const FROST = { jacket: "#8a9aa6", cloth: "#4a5560", fur: "#d8dcde", leather: "#3f4248", trim: "#b8c4cc" };

const SHADE = { leather: "#2a2320", shirt: "#33302e", cloak: "#232124", cloth: "#1f1d1f", jacket: "#232124", lining: "#3a1f20", trim: "#4a3a30" };
const MUTED = { leather: "#4a3a2c", shirt: "#6b6254", cloak: "#43454a", cloth: "#3a3830", jacket: "#43454a", lining: "#4a4640", trim: "#5a5040" };
const assassin = human([dressIn({ ...ROGUE, helm: "ranger-hood" }, SHADE, "sword", "dagger"), dressIn(ROGUE, SHADE, "dagger", "crossbow")], { ages: [0.3, 0.55] });
const spy = human([dressIn({ ...RANGER, helm: "ranger-hood" }, MUTED, "dagger"), dressIn(RANGER, MUTED, "sword"), dressIn(ROGUE, MUTED, "dagger")]);

const FINERY = [
  { jacket: "#3b3560", lining: "#8a8a92", cloak: "#5a2a30", leather: "#3a2620", trim: "#b8a060", shirt: "#e4dcc6", cloth: "#2c2430" },
  { jacket: "#5a1f26", lining: "#c8b592", cloak: "#232a44", leather: "#33241c", trim: "#c69547", shirt: "#e0d6c0", cloth: "#26222a" },
  { jacket: "#1f4a3c", lining: "#93703c", cloak: "#3a2a44", leather: "#4a2c1e", trim: "#c69547", shirt: "#dcd8cc", cloth: "#2c2624" },
];
const noble = human(FINERY.map((dyes) => dressIn(DOUBLET, dyes, "rapier")), { muscle: 0.3 });
const performer = human([...FINERY.map((dyes) => dressIn(DOUBLET, dyes, "rapier")), dressIn({ ...ROAD, torso: "sorcerer-coat", shoulders: "sorcerer-shreds" }, FINERY[1])]);

const PELT = { leather: "#5e3a22", cloth: "#5a4a38", fur: "#6a5138", metal: "#6f6a62" };
const berserker = human([dressIn({ ...FURS, shoulders: "barbarian-fur" }, PELT, "greatsword"), dressIn(FURS, { ...PELT, fur: "#4a3f36" }, "axe")], { muscle: 0.95, heightCm: [182, 202] });
const tribal = human([dressIn(FURS, PELT, "spear"), dressIn({ ...FURS, shoulders: "barbarian-fur" }, { ...PELT, cloth: "#6a3a2a" }, "spear")], { muscle: 0.7 });
const gladiator = human([dressIn({ ...FURS, shoulders: "knight-pauldrons", legs: "knight-greaves" }, { ...PELT, metal: "#8a7448" }, "spear", "shield")], { muscle: 0.95 });

const steel = (jacket: string, metal: string) => ({ jacket, lining: jacket, shirt: jacket, metal, cloth: "#2c2926", leather: "#38291f", trim: "#8f7648", cloak: jacket });
const champion = human([dressIn({ ...PLATE, helm: "knight-helm" }, steel("#5a1916", "#a8abb0"), "greatsword"), dressIn(PLATE, steel("#26395a", "#a8abb0"), "greatsword")], { ages: [0.35, 0.65], muscle: 0.9 });
const blackguard = human([dressIn({ ...PLATE, helm: "knight-helm" }, steel("#1c161a", "#2e2f33"), "greatsword"), dressIn(PLATE, steel("#2a1a1c", "#2e2f33"), "axe", "shield")], { ages: [0.4, 0.7], muscle: 0.85 });
const crusader = human([dressIn({ ...ORDER, helm: "knight-helm" }, steel("#26395a", "#8f949b"), "sword", "shield"), dressIn(ORDER, steel("#5a2320", "#8f949b"), "sword", "shield")]);
const infantry = human([dressIn({ ...ROAD, torso: "knight-cuirass", helm: "knight-helm" }, steel("#4a3a22", "#6f7276"), "spear", "shield"), dressIn({ ...ROAD, torso: "knight-cuirass" }, steel("#2f4430", "#6f7276"), "sword", "shield")]);
const commander = human([dressIn({ ...PLATE, torso: "paladin-cuirass" }, steel("#6a1d1a", "#8a7448"), "sword", "shield")], { ages: [0.5, 0.8], muscle: 0.8 });

const DECK = { leather: "#4d443a", cloak: "#7a2420", lining: "#7a2420", shirt: "#cfc3a8", cloth: "#2e2b2c", trim: "#a08244" };

/// Люди бестіарію з тілом героя: одяг і зброя читаються з назви та статблока.
export const NPC_FOLK: Readonly<Record<string, Folk>> = {
  mage, "mage-apprentice": apprentice, "apprentice-wizard": apprentice, archmage,
  "abjurer-wizard": wizard("#2c4668", "#b8b4a8", "#b8b4a8"), "conjurer-wizard": wizard("#8a6a2c", "#4a3a22"), "diviner-wizard": wizard("#8f949b", "#2c4668", "#d8d4cc"),
  "enchanter-wizard": wizard("#7a3a68", "#c8a0b8"), "evoker-wizard": wizard("#7a2620", "#c4551a"), illusionist: wizard("#4a2a72", "#6a86a0"), "illusionist-wizard": wizard("#4a2a72", "#6a86a0"),
  necromancer: wizard("#1c1c20", "#3f5a3a", "#6a7a5a"), "necromancer-wizard": wizard("#1c1c20", "#3f5a3a", "#6a7a5a"), "transmuter-wizard": wizard("#2f4a3c", "#8a6a34"),
  cultist: cultist("#5a1f2a"), "cult-fanatic": fanatic("#7a1f1c"), "cultist-fanatic": fanatic("#7a1f1c"), "cultist-hierophant": fanatic("#8f7648"),
  "aberrant-cultist": cultist("#33285a"), "death-cultist": cultist("#3a3a3a"), "elemental-cultist": cultist("#8a4a1c"), "fiend-cultist": cultist("#8a1a14"),
  acolyte, "priest-acolyte": acolyte, priest,
  "war-priest": human([dressIn({ ...PLATE, torso: "cleric-vestment" }, { ...steel("#7a2a26", "#8f949b"), shirt: "#e0d6c0" }, "hammer", "shield")], { muscle: 0.75 }),
  archpriest: human([dressIn(CLERIC, vestment("#e4dcc6", "#8a6a2c", "#c69547"), "staff")], { ages: [0.65, 0.9], hairs: ["#d8d4cc", "#9a948a"] }),
  druid, archdruid: human([dressIn(DRUID, { ...GROVE, jacket: "#2f4430", fur: "#586136" }, "staff")], { ages: [0.7, 0.9], hairs: ["#d8d4cc", "#9a948a"] }),
  "frost-druid": human([dressIn(DRUID, FROST, "staff")]), "uthgardt-shaman": human([dressIn({ ...FURS, shoulders: "warlock-bones" }, PELT, "staff")], { ages: [0.5, 0.8] }),
  assassin, spy, "spy-master": human([dressIn(DOUBLET, { ...SHADE, jacket: "#2a2530" }, "dagger")], { ages: [0.45, 0.7] }), "master-thief": assassin, "bandit-deceiver": spy,
  "bandit-crime-lord": human([dressIn(DOUBLET, FINERY[1], "rapier", "dagger")], { ages: [0.45, 0.65] }),
  noble, "noble-prodigy": noble, bard: performer, performer, "performer-maestro": performer, "performer-legend": performer,
  berserker, "berserker-commander": berserker, "tribal-warrior": tribal, gladiator,
  "martial-arts-adept": human([dressIn(MONK, { shirt: "#a89c86", jacket: "#64331f", cloth: "#5f4a35", leather: "#4a3222" }), dressIn(MONK, { shirt: "#a3967c", jacket: "#26395a", cloth: "#4b4d57", leather: "#3a2d28" })]),
  archer: human([dressIn({ ...RANGER, helm: "ranger-hood" }, MUTED, "bow"), dressIn(RANGER, { ...MUTED, cloak: "#36452b" }, "bow")]),
  champion, warlord: champion, blackguard, "questing-knight": crusader, "warrior-infantry": infantry, "warrior-commander": commander, "guard-captain": commander,
  "scout-captain": human([dressIn(RANGER, { ...MUTED, cloak: "#5a2a24", jacket: "#36452b" }, "bow", "sword")], { ages: [0.45, 0.7] }),
  "tough-boss": human([dressIn({ ...RANGER, shoulders: "ranger-pauldrons", cloak: null }, { ...MUTED, jacket: "#5a3a26" }, "mace", "crossbow")], { heightCm: [188, 202], muscle: 0.9, weight: 0.8 }),
  pirate: human([dressIn({ ...ROAD, torso: "ranger-jerkin" }, DECK, "sword"), dressIn({ ...ROAD, torso: "bard-doublet" }, { ...DECK, jacket: "#3a4a5a" }, "rapier", "dagger")]),
  "pirate-admiral": human([dressIn({ ...ROAD, torso: "hunter-coat", helm: "hunter-hat" }, { ...DECK, leather: "#25395a", trim: "#c69547" }, "rapier", "dagger")], { ages: [0.5, 0.75] }),
};
