import type { RacialChoice } from "@/lib/components/characterCreator/RacialBonusPicker";
import type { BackgroundAsiDraft } from "@/rules/background-asi";

export type OriginKind = "race" | "background";

/** Незаповнене поле означає «типово»: лист рахує його від старого й нового походження. */
export type FormerOriginDraft = {
  isDefaultASI?: boolean;
  racialChoices?: RacialChoice[];
  backgroundAsi?: BackgroundAsiDraft;
  removedSkills?: string[];
  removedFeatIds?: number[];
};
