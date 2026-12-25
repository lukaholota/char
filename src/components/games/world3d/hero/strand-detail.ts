import type { Detail } from "./hero-kit";
import type { StrandDetail } from "./strand-hair";

type StrandKind = "hair" | "brows" | "lashes" | "beard";

/// Пасма рідшають і грубшають разом: маса зачіски здалеку лишається тією самою. Частки не більші за записане у файлах — див. strand_pack.py.
const STRANDS: Record<Detail, { file: string; kinds: Partial<Record<StrandKind, StrandDetail>> }> = {
  0: { file: "", kinds: { hair: { share: 1 }, brows: { share: 1 }, lashes: { share: 1 }, beard: { share: 1 } } },
  1: { file: "-light", kinds: { hair: { share: 0.4 }, brows: { share: 0.5 }, lashes: { share: 0.6 }, beard: { share: 0.4 } } },
  2: { file: "-far", kinds: { hair: { share: 0.12 }, brows: { share: 0.3 }, beard: { share: 0.1 } } },
  3: { file: "-far", kinds: { hair: { share: 0.035, joints: 6 }, beard: { share: 0.03, joints: 3 } } },
};

export const findStrandKind = (name: string) => name.split("-")[0] as StrandKind;

export const findStrandDetail = (name: string, detail: Detail) => STRANDS[detail].kinds[findStrandKind(name)] ?? null;

/// null — здалеку таких волосин не видно, тож і файл не потрібен.
export const findStrandFile = (name: string, detail: Detail) => (findStrandDetail(name, detail) ? `${name}${STRANDS[detail].file}` : null);
