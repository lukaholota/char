import type { HeroRecipe } from "@/rules/world3d/appearance";
import type { Hairstyle } from "@/rules/world3d/heroes/wardrobe";
import type { Detail } from "./hero-kit";
import type { StrandDetail } from "./strand-hair";

type StrandKind = "hair" | "brows" | "lashes" | "beard";

/// Пасма рідшають і грубшають разом: маса зачіски здалеку лишається тією самою. Частки не більші за записане у файлах — див. strand_pack.py.
const STRANDS: Record<Detail, { file: string; kinds: Partial<Record<StrandKind, StrandDetail>> }> = {
  0: { file: "", kinds: { hair: { share: 0.6 }, brows: { share: 1, isBlended: true }, lashes: { share: 1, isBlended: true }, beard: { share: 0.7 } } },
  1: { file: "-light", kinds: { hair: { share: 0.115, joints: 22 }, brows: { share: 0.5, joints: 3 }, lashes: { share: 0.45 }, beard: { share: 0.24, joints: 3 } } },
  2: { file: "-far", kinds: { hair: { share: 0.12, bulk: 1.2 }, brows: { share: 0.3, joints: 2 }, beard: { share: 0.07, joints: 3, bulk: 1.15 } } },
  3: { file: "-far", kinds: { hair: { share: 0.06, joints: 6, bulk: 1.4 }, brows: { share: 0.2, joints: 2 }, beard: { share: 0.04, joints: 3, bulk: 1.2 } } },
};

type StyleDetail = Partial<Record<Detail, StrandDetail>>;
/// Коротке бере густотою: волосина майже пряма, тож дві точки дають удвічі більше волосин за ті самі трикутники. Зблизька стрижці потрібна й третя — на скронях пряма стрічка сідає під шкіру.
const CROPPED: StyleDetail = { 1: { share: 0.36, joints: 3 }, 2: { share: 0.12, joints: 2, bulk: 1.2 }, 3: { share: 0.06, joints: 2, bulk: 1.4 } };
const STUBBLY: StyleDetail = { 1: { share: 0.3, joints: 2 }, 2: { share: 0.08, joints: 2, bulk: 1.15 }, 3: { share: 0.04, joints: 2, bulk: 1.2 } };
/// Зачесане догори гнеться біля кореня: пряма стрічка там відривається від голови.
const UPRIGHT: StyleDetail = { 1: { share: 0.3, joints: 3 }, 2: { share: 0.11, joints: 3, bulk: 1.2 }, 3: { share: 0.06, joints: 3, bulk: 1.4 } };
/// Зібране волосся вдвічі численніше за розпущене: без власної частки воно саме перебирає стелю зачіски з бородою.
const TIED: StyleDetail = { 1: { share: 0.075, joints: 19 } };
const STYLES: Record<string, StyleDetail> = { "hair-crop": CROPPED, "hair-quiff": UPRIGHT, "hair-crest": UPRIGHT, "hair-ring": UPRIGHT, "hair-tail": TIED, "hair-knot": TIED, "hair-braid": TIED, "hair-ringlets": { 1: { share: 0.105, joints: 27 } }, "beard-short": STUBBLY };

/// Незасивіле волосся блякне у стільки разів швидше за частку сивини: рештки фарби рожевіють або жовтіють.
export const GREY_FADE = 2.2;

export const findStrandKind = (name: string) => name.split("-")[0] as StrandKind;

export const findStrandDetail = (name: string, detail: Detail) => STYLES[name]?.[detail] ?? STRANDS[detail].kinds[findStrandKind(name)] ?? null;

/// Зачіски готовими картками мають власні шейдери. На «Економному» поле бою показує найближчу з пасом.
const CARD_HAIRS: Partial<Record<`hair-${Hairstyle}`, Record<"man" | "woman", Hairstyle>>> = {
  "hair-wave": { man: "ringlets", woman: "ringlets" },
  "hair-undercut": { man: "mane", woman: "bob" },
  "hair-bangs": { man: "tail", woman: "tail" },
};
export const findCardHair = (file: string) => Object.keys(CARD_HAIRS).find((name) => file.startsWith(name)) ?? null;

export function swapCardHair(recipe: HeroRecipe): HeroRecipe {
  const hair = CARD_HAIRS[`hair-${recipe.parts.hair!}`]?.[recipe.body.femininity > 0.5 ? "woman" : "man"];
  return hair ? { ...recipe, parts: { ...recipe.parts, hair } } : recipe;
}

/// null — здалеку таких волосин не видно, тож і файл не потрібен.
export const findStrandFile = (name: string, detail: Detail) => findCardHair(name) ? `${name}-${Math.max(1, detail)}` : (findStrandDetail(name, detail) ? `${name}${STRANDS[detail].file}` : null);
