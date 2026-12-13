import type { OriginKind } from "@/lib/stores/formerOriginDraft";

const LABELS = {
  race: { title: "Заміна раси", former: "Що дала стара раса", step: "Раса", submit: "Замінити расу" },
  species: { title: "Заміна виду", former: "Що дав старий вид", step: "Вид", submit: "Замінити вид" },
  background: { title: "Заміна передісторії", former: "Що дала стара передісторія", step: "Передісторія", submit: "Замінити передісторію" },
};

export function findOriginChangeLabels(kind: OriginKind, ruleset: string) {
  return LABELS[kind === "race" && ruleset === "RULES_2024" ? "species" : kind];
}
