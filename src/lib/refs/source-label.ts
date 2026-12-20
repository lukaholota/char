import { sourceTranslations, sourceTranslationsEng } from "@/lib/refs/translation";

const SOURCE_LABELS: Record<string, string> = sourceTranslations;
const ENGLISH_TITLES: Record<string, string> = {
  ...sourceTranslationsEng,
  ESSENTIALS_KIT: "Essentials Kit",
  WDH: "Waterdeep: Dragon Heist",
  TOD: "Tyranny of Dragons",
  VEOR: "Vecna: Eve of Ruin",
  DDB: "D&D Beyond",
  AL: "Adventurers League",
  DRAGON_MAG: "Dragon Magazine",
  TOA: "Tomb of Annihilation",
  SKT: "Storm King's Thunder",
  CM: "Candlekeep Mysteries",
  WDMM: "Waterdeep: Dungeon of the Mad Mage",
  QFTIS: "Quests from the Infinite Staircase",
  POTA: "Princes of the Apocalypse",
  CHAINS_OF_ASMODEUS: "Chains of Asmodeus",
  FRAiF: "Forgotten Realms: Adventures in Faerûn",
};

const SOURCE_ABBREVIATIONS: Record<string, string> = {
  AU: "AU",
  PHB: "PHB",
  DMG: "DMG",
  MM: "MM",
  XGTE: "XGE",
  TCOE: "TCE",
  FTOD: "FTD",
  EGTW: "EGW",
  SCAG: "SCAG",
  GGTR: "GGR",
  AI: "AI",
  IDROTF: "IDRotF",
  SPELLJAMMER: "SAiS",
  COS: "CoS",
  BGDIA: "BGDIA",
  VGTM: "VGM",
  MTOF: "MTF",
  MPMM: "MPMM",
  BPGOTG: "BGG",
  VRGTR: "VRGR",
  MOOT: "MOT",
  SACOC: "SCC",
  WBTW: "WBtW",
  EBERRON: "ERLW",
  DRAGONLANCE: "DSotDQ",
  PHB_2024: "XPHB",
  DMG_2024: "XDMG",
  MM_2024: "XMM",
  OGA: "OGA",
  LR: "LR",
  BOMT: "BMT",
  PAITM: "PaitM",
  SCC: "SCC",
  LLK: "LLK",
  AAG: "AAG",
  SatO: "SatO",
  AitFR_AVT: "AitFR-AVT",
  FRHoF: "FRHoF",
  EFA: "EFotA",
  RHW: "RtHW",
  BLOOD_HUNTER: "BH",
  SCGTD: "SCGtD",
  DODK: "DoDk",
  ESSENTIALS_KIT: "ESK",
  WDH: "WDH",
  TOD: "ToD",
  VEOR: "VEoR",
  DDB: "DDB",
  AL: "AL",
  DRAGON_MAG: "Dragon Mag",
  TOA: "ToA",
  SKT: "SKT",
  CM: "CM",
  WDMM: "WDMM",
  QFTIS: "QftIS",
  POTA: "PotA",
  CHAINS_OF_ASMODEUS: "CoA",
  FRAiF: "FRAiF",
};

const SOURCE_CODES = new Map<string, string>([
  ...Object.entries(SOURCE_ABBREVIATIONS).map(([code, abbreviation]) => [abbreviation.toUpperCase(), code] as const),
  ...Object.keys(ENGLISH_TITLES).map((code) => [code.toUpperCase(), code] as const),
  ...Object.entries(SOURCE_LABELS).map(([code, label]) => [label.toUpperCase(), code] as const),
  ...Object.entries(ENGLISH_TITLES).map(([code, title]) => [title.toUpperCase(), code] as const),
  ["MMOTM", "MPMM"],
  ["MOTM", "MPMM"],
  ["DOD", "DODK"],
  ["DODR", "DODK"],
]);

export function findSourceDictionaryCode(source: string): string {
  return SOURCE_CODES.get(source.trim().replace(/_2014$/i, "").toUpperCase()) ?? source;
}

export function findSourceLabel(source: string): string {
  return SOURCE_LABELS[findSourceDictionaryCode(source)] ?? source;
}

export function findSourceEnglishTitle(source: string): string | undefined {
  return ENGLISH_TITLES[findSourceDictionaryCode(source)];
}

export function findSourceAbbreviation(source: string): string | undefined {
  return SOURCE_ABBREVIATIONS[findSourceDictionaryCode(source)];
}

export function findSourceLabelWithAbbreviation(source: string): string {
  const code = findSourceDictionaryCode(source);
  const label = SOURCE_LABELS[code] ?? ENGLISH_TITLES[code] ?? source;
  const abbreviation = SOURCE_ABBREVIATIONS[code];
  return abbreviation && abbreviation !== label ? `${label} (${abbreviation})` : label;
}
