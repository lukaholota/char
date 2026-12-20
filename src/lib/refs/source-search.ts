import { findSourceAbbreviation, findSourceDictionaryCode, findSourceEnglishTitle, findSourceLabel } from "@/lib/refs/source-label";
import { buildQueryMatcher, buildSearchableText, matchesQuery } from "@/lib/search/searchQuery";

/// Як ще гравці називають книгу, крім української та англійської назви й коду.
const SOURCE_ALIASES: Record<string, readonly string[]> = {
  PHB: ["phb14", "пхб", "плеєрс хендбук", "книга гравця"],
  PHB_2024: ["phb24", "xphb", "пхб", "плеєрс хендбук", "книга гравця"],
  DMG: ["dmg14", "дмг", "книга майстра", "гайд майстра"],
  DMG_2024: ["dmg24", "xdmg", "дмг", "книга майстра", "гайд майстра"],
  MM: ["mm14", "монстр мануал", "книга монстрів"],
  MM_2024: ["mm24", "mm25", "monster manual 2025", "xmm", "монстр мануал", "книга монстрів"],
  TCOE: ["tce", "таша", "котел таші"],
  XGTE: ["xge", "занатар", "ксанатар"],
  FTOD: ["ftd", "фізбан"],
  EGTW: ["egw", "вайлдмаунт", "візбан", "меттью мерсер"],
  SCAG: ["скаг", "узбережжя мечів", "берег мечів"],
  GGTR: ["ggr", "равніка", "гільдії"],
  AI: ["acq inc", "аквізішенс"],
  IDROTF: ["idrotf", "icewind dale", "долина крижаного вітру", "айсвінд"],
  SPELLJAMMER: ["sjais", "sj:ais", "sj", "спелджамер"],
  AAG: ["спелджамер", "spelljammer"],
  COS: ["страд", "курс страда", "баровія"],
  BGDIA: ["бг", "авернус", "балдурс гейт"],
  VGTM: ["vgm", "воло"],
  MTOF: ["mtf", "морденкайнен"],
  MPMM: ["motm", "mmotm", "монстри мультивсесвіту", "морденкайнен"],
  BPGOTG: ["bgg", "gotg", "бігбі", "велетні"],
  VRGTR: ["vrgr", "ван ріхтен", "рейвенлофт"],
  RHW: ["рейвенлофт"],
  MOOT: ["mot", "терос"],
  SACOC: ["scoc", "scc", "strixhaven", "стріксхейвен"],
  SCC: ["scoc", "sacoc", "strixhaven", "стріксхейвен"],
  WBTW: ["wbw", "фейвайлд", "відьомське світло"],
  EBERRON: ["erlw", "e:rtlw", "еберон"],
  EFA: ["fota", "eberron", "еберон", "артифісер"],
  DRAGONLANCE: ["sotdq", "драгонленс", "спис дракона"],
  BOMT: ["tbomt", "колода багатьох речей"],
  PAITM: ["planescape", "плейнскейп"],
  SatO: ["planescape", "плейнскейп", "сігіл"],
  FRHoF: ["фейрун", "фаерун"],
  BLOOD_HUNTER: ["mm:bh", "мерсер", "блад хантер"],
  SCGTD: ["drakkenheim", "дракенхайм", "дракенгайм", "драккенхайм", "себастьян кроу"],
  DODK: ["dod", "dodr", "drakkenheim", "дракенхайм", "дракенгайм", "драккенхайм", "данжі драккенгайму"],
};

export function filterSourcesByQuery(sources: readonly string[], query: string): string[] {
  const matcher = buildQueryMatcher(query);
  if (!matcher) return [...sources];
  return sources.filter((source) => matchesQuery(matcher, buildSearchableText(listSourceNames(source))));
}

function listSourceNames(source: string): string[] {
  const code = findSourceDictionaryCode(source);
  const englishTitle = findSourceEnglishTitle(source) ?? "";
  return [
    source,
    source.replaceAll("_", " "),
    code,
    findSourceLabel(source),
    findSourceAbbreviation(source) ?? "",
    englishTitle,
    englishTitle.normalize("NFD").replace(/\p{M}/gu, "").replace(/['’]/g, ""),
    ...(SOURCE_ALIASES[code] ?? []),
  ];
}
