import { describe, expect, it } from "vitest";
import creatorContent from "@/lib/generated/creator-content-2014.json";
import { isToolChoiceAlreadyOwned, listSubclassGrantedTools, type SubclassToolSource } from "@/rules/subclass-granted-tools";

const apothecary = creatorContent.classes.find((cls) => cls.name === "APOTHECARY_2014")!;
const mutagenist = apothecary.subclasses.find((subclass) => subclass.name === "APOTHECARY_MUTAGENIST")! as unknown as SubclassToolSource;
const herbalismOption = mutagenist.subclassChoiceOptions!.find((option) => option.choiceOption.features?.[0]?.feature.toolProficiencies?.includes("HERBALISM_KIT"))!;
const classToolOptions = apothecary.classChoiceOptions.filter((option) => option.choiceOption.groupName === "Класові інструменти");

function listOfferedClassTools(ownedTools: string[]): string[] {
  return classToolOptions
    .filter((option) => !isToolChoiceAlreadyOwned(option.choiceOption, ownedTools))
    .map((option) => option.choiceOption.optionName);
}

describe("інструменти, які вже дав підклас, клас не пропонує вдруге", () => {
  it("Мутагеніст з набором травника: лишається тільки набір отруйника", () => {
    const owned = listSubclassGrantedTools(mutagenist, { "Набір натурфілософії": herbalismOption.choiceOptionId }, 1);
    expect(owned.sort()).toEqual(["ALCHEMISTS_SUPPLIES", "HERBALISM_KIT"]);
    expect(listOfferedClassTools(owned)).toEqual(["Набір отруйника"]);
  });

  it("без вибору підкласу клас пропонує всі три інструменти", () => {
    expect(listOfferedClassTools(listSubclassGrantedTools(null, {}, 1))).toHaveLength(3);
  });

  it("риси підкласу вищого рівня ще не рахуються", () => {
    const lateSubclass: SubclassToolSource = { features: [{ levelGranted: 3, feature: { toolProficiencies: ["HERBALISM_KIT"] } }] };
    expect(listSubclassGrantedTools(lateSubclass, {}, 1)).toEqual([]);
    expect(listSubclassGrantedTools(lateSubclass, {}, 3)).toEqual(["HERBALISM_KIT"]);
  });

  it("варіант без інструментів ніколи не вважається вже наявним", () => {
    expect(isToolChoiceAlreadyOwned({ features: [{ feature: { toolProficiencies: [] } }] }, ["HERBALISM_KIT"])).toBe(false);
  });
});
