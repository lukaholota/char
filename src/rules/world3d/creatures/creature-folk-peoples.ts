import { CLERIC, CULT, DOUBLET, dressIn, DRUID, FURS, HATTED_WIZARD, HIDE_SHIELD, MONK, ORC_BODY, PLATE, RANGER, ROAD, ROGUE, TROUSERS, WIZARD, type Folk, type Wear } from "./creature-folk-wears";

const people = (race: string, wears: readonly Wear[], traits: Partial<Folk> = {}): Folk => ({ race, size: "MEDIUM", women: [1, 4], wears, ...traits });

const hide = (leather: string, cloth: string, fur = leather) => ({ leather, cloth, fur, metal: "#6f6a62", ...HIDE_SHIELD });
const iron = (jacket: string, metal: string, leather = "#33271f") => ({ jacket, lining: jacket, shirt: jacket, cloth: "#2a2422", cloak: jacket, metal, leather, trim: "#7a6038" });
const robe = (jacket: string, lining: string) => ({ jacket, lining, trim: "#8f7648", cloth: "#232024", leather: "#3a2a22", fur: "#26232a", cloak: jacket, shirt: "#8a8274" });

const soldier = (dyes: Wear["dyes"]) => [
  dressIn({ ...ROAD, torso: "knight-cuirass", shoulders: "knight-pauldrons" }, dyes, "sword", "shield"),
  dressIn({ ...ROAD, torso: "knight-cuirass" }, dyes, "bow"),
  dressIn({ ...ROAD, torso: "knight-cuirass", shoulders: "ranger-pauldrons" }, dyes, "spear", "shield"),
];
const chief = (dyes: Wear["dyes"], main: Wear["main"] = "greatsword") => [dressIn({ ...PLATE, shoulders: "barbarian-fur" }, dyes, main), dressIn({ ...PLATE, cloak: "bard-cloak" }, dyes, main)];
const brave = (dyes: Wear["dyes"], main: Wear["main"], off: Wear["off"] = null) => [dressIn(FURS, dyes, main, off), dressIn({ ...FURS, shoulders: "barbarian-fur" }, dyes, main, off)];
const shaman = (dyes: Wear["dyes"]) => [dressIn(DRUID, dyes, "staff"), dressIn({ ...FURS, shoulders: "warlock-bones" }, dyes, "staff")];
const sneak = (dyes: Wear["dyes"], main: Wear["main"] = "dagger", off: Wear["off"] = null) => [dressIn(ROGUE, dyes, main, off), dressIn({ ...RANGER, helm: null }, dyes, main, off)];
const caster = (dyes: Wear["dyes"]) => [dressIn(WIZARD, dyes, "staff"), dressIn(CULT, dyes, "staff")];

const DROW_DYES = { leather: "#231f28", shirt: "#3a3244", cloak: "#2a2038", cloth: "#1c1a22", jacket: "#2a2038", lining: "#4a2a5a", trim: "#8a8a92", metal: "#4a4652" };
const drow = people("DROW", sneak(DROW_DYES, "rapier", "dagger"), { women: [1, 3, 5] });
const drowElite = people("DROW", [dressIn({ ...ROAD, torso: "knight-cuirass", shoulders: "rogue-mantle" }, DROW_DYES, "rapier", "dagger")]);
const drowMage = people("DROW", caster(robe("#2a1f3a", "#6a2a6a")), { women: [1, 3, 5] });
const drowPriestess = people("DROW", [dressIn(CLERIC, { ...robe("#3a1430", "#1c1a22"), shirt: "#1c1a22", trim: "#b8b4a8" }, "mace")], { women: [0, 1, 2, 3, 4, 5] });

const hobgoblin = people("HOBGOBLIN", soldier(iron("#6a1d1a", "#5a5650")));
const hobgoblinChief = people("HOBGOBLIN", chief(iron("#7a1f1c", "#6a625a")), { muscle: 0.85 });

const DEEP = iron("#3a3a40", "#4a4c52", "#2a2622");
const duergar = people("DUERGAR", [dressIn({ ...ROAD, torso: "knight-cuirass", shoulders: "knight-pauldrons" }, DEEP, "hammer", "shield"), dressIn({ ...ROAD, torso: "knight-cuirass" }, DEEP, "spear", "shield")], { women: [] });
const duergarChief = people("DUERGAR", chief(DEEP, "hammer"), { women: [] });

const MARSH = hide("#4a3a26", "#3f4a32", "#5a4a30");
const lizardfolk = people("LIZARDFOLK", [...brave(MARSH, "spear", "shield"), ...brave(MARSH, "mace", "shield")]);
const lizardShaman = people("LIZARDFOLK", shaman({ ...MARSH, jacket: "#3f4a32", trim: "#7a6542" }));
const lizardKing = people("LIZARDFOLK", [dressIn({ ...FURS, shoulders: "warlock-bones" }, { ...MARSH, metal: "#8a7448" }, "spear", "shield")], { muscle: 0.95, heightCm: [196, 214] });

const WARBAND = hide("#4a3222", "#453224", "#5c4a34");
const orcTraits = { ...ORC_BODY, heightCm: [193, 212] } as const;
const orcChief = people("HALF_ORC", [dressIn({ ...PLATE, shoulders: "barbarian-fur" }, { ...WARBAND, jacket: "#5a1f16", lining: "#5a1f16" }, "axe")], orcTraits);

const ASTRAL = iron("#2c4a46", "#9aa0a4", "#3a2a22");
const githyanki = people("GITHYANKI", [dressIn({ ...PLATE, arms: "bard-bracers" }, ASTRAL, "greatsword"), dressIn({ ...ROAD, torso: "knight-cuirass", shoulders: "knight-pauldrons" }, ASTRAL, "greatsword")]);
const githzerai = people("GITHZERAI", [dressIn(MONK, { shirt: "#c8b592", jacket: "#5a4a32", cloth: "#4a4030", leather: "#3f2f24" })]);

const BULL = hide("#4a2c1c", "#5c452e", "#4a3020");
/// Бик з голим торсом, як на картинці: шкура, наручі й сокира.
const BARE_CHEST = { arms: "barbarian-wraps", legs: "bard-trousers" } as const;
const minotaur = people("MINOTAUR", [dressIn(BARE_CHEST, BULL, "axe"), dressIn({ ...BARE_CHEST, shoulders: "barbarian-fur" }, BULL, "axe")], { women: [], monster: "brute", muscle: 1, weight: 0.8, heightCm: [224, 236], eyes: "#d8481c", skins: ["#6b3f2a", "#553224", "#7a4a2e", "#3e2a22", "#62321f"] });
const PLAINS = hide("#6a4a2a", "#7a6438", "#5a4630");
const centaur = people("CENTAUR", [...brave(PLAINS, "spear", "shield"), ...brave(PLAINS, "bow")], { women: [2, 5] });

const SKY = hide("#6a4a2a", "#8a3a24", "#4a3a2a");
const aarakocra = people("AARAKOCRA", [dressIn(FURS, SKY, "spear"), dressIn({ ...TROUSERS, torso: "ranger-jerkin" }, { ...SKY, jacket: "#6a4a2a", shirt: "#cdbf9f" }, "spear")]);
const CHITIN = hide("#3a3a26", "#4a4a30");
const thriKreen = people("THRI_KREEN", brave(CHITIN, "spear"), { women: [] });
const REEF = hide("#6a5a2a", "#8a6a2c");
const grung = people("GRUNG", brave(REEF, "spear"), { size: "SMALL", women: [] });
const tortle = people("TORTLE", brave(hide("#5a4a32", "#4a5232"), "spear", "shield"), { women: [] });

const HELL = { jacket: "#1c1216", lining: "#4a0f16", shirt: "#4e1018", cloth: "#140e12", leather: "#241316", cloak: "#30101a", trim: "#8a2a26", metal: "#3a2a2c" };
/// Інферналії: крила, роги й хвіст тифлінга; колір крил свій, а не від шкіри.
const fiendDyes = (jacket = HELL.jacket, lining = HELL.lining) => ({ ...HELL, jacket, lining, satin: lining });
const GOWN = { ...TROUSERS, torso: "warlock-robe" } as const;
const ALL = [0, 1, 2, 3, 4, 5];
const TEMPTRESS: Folk["heads"] = (["wave", "ringlets", "mane", "wave", "braid", "ringlets"] as const).map((hair, at) => ({
  face: at % 2 ? "maiden" : "lady", hair, eyes: ["#ff5a3c", "#ffc23c", "#e04a8a"][at % 3], morphs: { lips_full: 3, eyes_tilt: 0.6, cheeks_full: 0.8, brow_heavy: -0.5, smile: 0.4 },
}));
const succubus = people("WINGED_TIEFLING", [
  dressIn({ ...TROUSERS, torso: "fiend-corset", arms: "fiend-cuffs" }, fiendDyes("#4a0f1c", "#6a0f20")),
  dressIn({ ...TROUSERS, torso: "fiend-corset", arms: "fiend-cuffs" }, fiendDyes("#2c1240", "#5a0c30")),
], {
  women: ALL, monster: "charm", wingColors: ["#5a0c16", "#3d0f2c"], ages: [0.35, 0.45], muscle: 0.3, weight: 0.52, heads: TEMPTRESS, skins: ["#c9787c", "#a8587c", "#cf8e80"], hairs: ["#120c10", "#3a0f18", "#1a1226"],
});
const incubus = people("WINGED_TIEFLING", [dressIn({ ...TROUSERS, torso: "fiend-harness", arms: "fiend-cuffs" }, fiendDyes())], {
  women: [], monster: "charm", wingColors: ["#3a0d18"], ages: [0.22, 0.32], muscle: 0.75, weight: 0.4, shaven: true, heads: (["long", "mane", "wave", "tail", "long", "quiff"] as const).map((hair) => ({ face: "bard", hair, eyes: "#ffc23c", morphs: { lips_full: 0.8, eyes_tilt: 0.8, cheeks_full: 0.5, smile: 0.5 } })),
  skins: ["#b4646a", "#8e4a78", "#a85a44"], hairs: ["#14101c", "#3a1420", "#d8cfd8"],
});
const cambion = people("WINGED_TIEFLING", [
  dressIn({ legs: "bard-trousers", feet: "knight-sabatons", arms: "knight-gauntlets", shoulders: "knight-pauldrons" }, fiendDyes(), "spear"),
  dressIn(GOWN, fiendDyes("#2a1238", "#5a1850"), "staff"),
], { women: [1, 3, 5], wingColors: ["#4a100c", "#3a1244"], ages: [0.3, 0.45], muscle: 0.85, monster: "dread", horns: { shape: "curled" }, shaven: true, locks: ["crop", "long"], eyes: "#ffb21c", skins: ["#732a22", "#63406e"], hairs: ["#140c0c", "#1c1020"] });
const erinyes = people("WINGED_TIEFLING", [dressIn({ ...PLATE, torso: "knight-cuirass" }, { ...fiendDyes(), metal: "#4a2a22", trim: "#c67a2a" }, "sword"), dressIn({ ...PLATE, torso: "paladin-cuirass" }, { ...fiendDyes(), metal: "#3a2a2c", trim: "#b8862a" }, "bow")], {
  women: ALL, wingColors: ["#b8400c", "#c2540e"], ages: [0.25, 0.4], muscle: 0.7, heads: TEMPTRESS, horns: { shape: "spear" }, skins: ["#c4968a", "#a9786e"], hairs: ["#120c0a", "#5a1408", "#e0d6c8"],
});

const season = (jacket: string, lining: string) => people("ELADRIN", [dressIn(DOUBLET, { jacket, lining, cloak: jacket, shirt: "#e4dcc6", cloth: "#3a3430", leather: "#4a3222", trim: "#c69547" }, "rapier"), dressIn(HATTED_WIZARD, robe(jacket, lining), "staff")], { women: [1, 3, 5] });

const PALE = ["#d8cfc8", "#cfc4bd", "#e0d8d2"] as const;
const blood = { skins: PALE, eyes: "#c81e1e" };
const COURT = { jacket: "#3a0f16", lining: "#6a141c", cloak: "#14101a", leather: "#241a1a", trim: "#8a8a92", shirt: "#e4dcd6", cloth: "#16121a" };
const UNDEAD_LORD = { monster: "dread", shaven: true } as const;
const NIGHT_COAT = { leather: "#22315c", jacket: "#22315c", cloak: "#5a0f14", lining: "#6a1218", satin: "#6a1218", shirt: "#d8d0c8", cloth: "#2a2a34", trim: "#a08244", metal: "#8a8a92" };
const vampire = people("HUMAN_2014", [dressIn({ ...ROAD, torso: "hunter-coat", cloak: "bard-cloak" }, NIGHT_COAT), dressIn({ ...ROAD, torso: "hunter-coat", cloak: "bard-cloak" }, { ...NIGHT_COAT, leather: "#1b161c", jacket: "#1b161c" })], {
  ...blood, ...UNDEAD_LORD, women: [1, 4], ages: [0.3, 0.55], locks: ["long", "tail"], hairs: ["#2a1a12", "#120e0e", "#4a2a1a"],
  morphs: { ears_long: 0.7, cheekbones: 1.2, cheeks_full: -0.4, brow_heavy: 0.8, chin_long: 0.3, jaw_wide: 0.4, smile: -0.4 },
});
const vampireSpawn = people("HUMAN_2014", [dressIn({ ...TROUSERS, torso: "bard-doublet" }, { ...COURT, jacket: "#2a2228", shirt: "#b8aea4" }), dressIn({ ...TROUSERS, torso: "ranger-jerkin" }, { ...COURT, leather: "#2a2224", shirt: "#a89e94" })], { ...blood, monster: "dread", ages: [0.2, 0.5], weight: 0.25 });
const familiar = people("HUMAN_2014", [dressIn({ ...ROAD, torso: "bard-doublet" }, { ...COURT, jacket: "#26222a" }, "dagger")], { skins: PALE, ages: [0.25, 0.5] });

const GRAVE = { jacket: "#2a2030", lining: "#4a2a5a", cloak: "#1c1622", fur: "#26232a", leather: "#3b2a1c", trim: "#8a7448", cloth: "#1c181f", metal: "#3a3c42", shirt: "#3a3440" };
/// «bones» не вміє носити одяг, тож ліч і лицар смерті — висхлі мерці в повному вбранні.
const SCARLET = { ...GRAVE, jacket: "#5e1410", lining: "#7a1c10", cloak: "#4a0f0c", cloth: "#2a1410", shirt: "#5e1410", trim: "#b08a3a", metal: "#8a7448" };
const lich = people("HUMAN_2014", [SCARLET, GRAVE].map((dyes) => dressIn({ ...TROUSERS, torso: "warlock-robe", shoulders: "warlock-bones" }, dyes, "staff")), {
  ...UNDEAD_LORD, remains: "corpse", skins: ["#8a8066", "#766e58"], eyes: "#ff5a2a", ages: [0.8, 0.95], weight: 0, muscle: 0, women: [], locks: [null],
  morphs: { cheeks_full: -1.25, cheekbones: 2, eyes_big: -8, lips_full: -3, nose_long: -0.7, nose_up: 1, brow_heavy: 1, jaw_narrow: 1, smile: -0.6 },
});
const REGAL = { ...iron("#3a1e48", "#8c8e8c"), trim: "#a88a44" };
const deathKnight = people("HUMAN_2014", [dressIn({ ...PLATE, helm: "knight-helm", cloak: "ranger-cloak" }, REGAL, "greatsword"), dressIn({ ...PLATE, helm: "knight-helm", cloak: "ranger-cloak" }, iron("#2a1014", "#4a4c52"), "greatsword")], {
  ...UNDEAD_LORD, remains: "corpse", skins: ["#4a4644", "#55504c"], eyes: "#ff6a1a", women: [], muscle: 0.9, heightCm: [196, 208],
});
const BARROW = { leather: "#3c2436", jacket: "#3c2436", cloak: "#24182a", lining: "#24182a", shirt: "#4a3a48", cloth: "#2a1e2a", metal: "#5a5660", trim: "#6a5a50", fur: "#2a2228" };
const wight = people("HUMAN_2014", [dressIn({ ...ROAD, torso: "ranger-jerkin", shoulders: "warlock-bones" }, BARROW, "sword", "dagger"), dressIn({ ...ROAD, torso: "ranger-jerkin", shoulders: "warlock-bones" }, BARROW, "bow")], {
  ...UNDEAD_LORD, remains: "corpse", skins: ["#b4bac0", "#a4aab2", "#c0c2c4"], eyes: "#e8302a", ages: [0.3, 0.6], weight: 0.3, locks: ["long", "mane"], hairs: ["#d4d2cc", "#bcbab6"],
  morphs: { cheeks_full: -1.25, cheekbones: 1.6, brow_heavy: 1, eyes_tilt: 2, lips_full: -2.5, smile: -1 },
});


/// Народи й нежить бестіарію, для яких уже виліплене тіло героя.
export const PEOPLE_FOLK: Readonly<Record<string, Folk>> = {
  drow, "drow-of-lolth": drow, "drow-shadowblade": people("DROW", sneak(DROW_DYES, "sword", "dagger")),
  "drow-elite-warrior": drowElite, "drow-elite-warrior-of-lolth": drowElite, "drow-house-captain": drowElite,
  "drow-mage": drowMage, "drow-mage-of-lolth": drowMage, "drow-arachnomancer": drowMage,
  "drow-priestess-of-lolth": drowPriestess, "drow-matron-mother": drowPriestess, "drow-inquisitor": drowPriestess,
  hobgoblin, "hobgoblin-warrior": hobgoblin, "hobgoblin-captain": hobgoblinChief, "hobgoblin-warlord": hobgoblinChief,
  "goblin-hexer": people("GOBLIN", caster(robe("#3a2a44", "#5a7a2a")), { size: "SMALL" }),
  "bugbear-chief": people("BUGBEAR", chief(iron("#4a2a1c", "#5a5248"), "mace"), { muscle: 0.95 }), "bugbear-stalker": people("BUGBEAR", sneak(hide("#2a2420", "#2f2a26"), "spear")),
  duergar, "duergar-stone-guard": duergar, "duergar-warlord": duergarChief,
  lizardfolk, "lizardfolk-shaman": lizardShaman, "lizardfolk-geomancer": lizardShaman, "lizardfolk-sovereign": lizardKing, "lizard-king-queen": lizardKing,
  "orc-war-chief": orcChief, "orc-eye-of-gruumsh": people("HALF_ORC", brave(WARBAND, "spear"), orcTraits), orog: people("HALF_ORC", chief(iron("#3a2420", "#4a4640"), "axe"), orcTraits),
  "orc-claw-of-luthic": people("HALF_ORC", shaman({ ...WARBAND, jacket: "#4a3222", trim: "#7a6542" }), { ...orcTraits, women: [0, 1, 2, 3, 4, 5] }),
  "githyanki-warrior": githyanki, "githyanki-knight": githyanki, "githzerai-monk": githzerai, "githzerai-zerth": githzerai,
  kenku: people("KENKU", sneak({ leather: "#3a2d28", shirt: "#4a4640", cloak: "#2b2a33", cloth: "#26262b", jacket: "#2b2a33", lining: "#3a3230" }, "sword", "bow")),
  satyr: people("SATYR", [dressIn({ ...ROAD, torso: "ranger-jerkin" }, hide("#5a4027", "#4f5a36"), "bow"), dressIn({ ...ROAD, torso: "bard-doublet" }, { jacket: "#4f5a36", lining: "#6a5638", shirt: "#cdbf9f", leather: "#4a2c1e" }, "dagger")], { women: [] }),
  "satyr-revelmaster": people("SATYR", [dressIn({ ...ROAD, torso: "bard-doublet" }, { jacket: "#6e2f22", lining: "#4a2018", shirt: "#e0d6c0", leather: "#4a2c1e", trim: "#a08244" }, "rapier")], { women: [] }),
  minotaur, "minotaur-of-baphomet": minotaur,
  centaur, "centaur-trooper": centaur, "centaur-warden": people("CENTAUR", shaman({ ...PLAINS, jacket: "#4a5232", trim: "#7a6542" }), { women: [2, 5] }),
  aarakocra, "aarakocra-skirmisher": aarakocra, "aarakocra-aeromancer": people("AARAKOCRA", [dressIn(WIZARD, robe("#3a5a7a", "#8a9aa6"), "staff")]),
  "thri-kreen": thriKreen, "thri-kreen-marauder": thriKreen,
  grung, "grung-wildling": grung, "grung-elite-warrior": grung,
  tortle, "tortle-druid": people("TORTLE", [dressIn(DRUID, { jacket: "#4a5232", cloth: "#5a4a32", fur: "#586136", leather: "#43362a", trim: "#656542" }, "staff")], { women: [] }),
  "deep-gnome-svirfneblin": people("DEEP_GNOME", sneak(hide("#4a4440", "#3a3a3e"), "hammer"), { size: "SMALL" }),
  "yuan-ti-pureblood": people("YUAN_TI", [dressIn(DOUBLET, { jacket: "#2f4a2c", lining: "#8a6a2c", cloak: "#1f2a1c", shirt: "#c8b592", cloth: "#26261f", leather: "#3a3220", trim: "#c69547" }, "sword", "dagger")]),
  "kobold-inventor": people("KOBOLD", [dressIn({ ...TROUSERS, torso: "artificer-apron", helm: "workshop-goggles" }, { leather: "#5e3c22", shirt: "#3f4538", cloth: "#6d5a3c", jacket: "#3f4538", trim: "#a07a48" }, "hammer")], { size: "SMALL", skins: ["#8e2c22", "#a34a2a", "#7a3420"] }),
  "kobold-scale-sorcerer": people("KOBOLD", [dressIn(WIZARD, robe("#6a2a20", "#8a6a2c"), "staff")], { size: "SMALL", skins: ["#8e2c22", "#a34a2a", "#7a3420"] }),
  giff: people("GIFF", [dressIn({ ...ROAD, torso: "hunter-coat", helm: "hunter-hat" }, { leather: "#25395a", cloak: "#7a2420", lining: "#7a2420", shirt: "#c8b592", cloth: "#33291f", trim: "#c69547" }, "sword", "crossbow")]),
  succubus, incubus, "succubus-incubus": { ...succubus, women: [0, 2, 4] }, erinyes,
  cambion,
  "spring-eladrin": season("#4a7a3a", "#c8a0b8"), "summer-eladrin": season("#a8581c", "#d8b23a"), "autumn-eladrin": season("#7a3a20", "#8a6a2c"), "winter-eladrin": season("#5a7a9a", "#d8dcde"),
  lich, wight, "death-knight": deathKnight, "death-knight-aspirant": deathKnight,
  vampire, "vampire-spawn": vampireSpawn, "vampire-familiar": familiar,
};
