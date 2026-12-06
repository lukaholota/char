type ToolFeature = { toolProficiencies?: readonly string[] | null };
type ChoiceOptionWithTools = { features?: readonly { feature: ToolFeature }[] | null };

export type SubclassToolSource = {
  features?: readonly { levelGranted: number; feature: ToolFeature }[] | null;
  subclassChoiceOptions?: readonly { choiceOptionId: number; choiceOption: ChoiceOptionWithTools }[] | null;
};

export type ChoiceSelections = Record<string, number | number[] | undefined>;

export function listSubclassGrantedTools(subclass: SubclassToolSource | null | undefined, selections: ChoiceSelections | undefined, level: number): string[] {
  if (!subclass) return [];
  const featureTools = (subclass.features ?? [])
    .filter((entry) => entry.levelGranted <= level)
    .flatMap((entry) => entry.feature.toolProficiencies ?? []);
  const selectedIds = new Set(Object.values(selections ?? {}).flat());
  const choiceTools = (subclass.subclassChoiceOptions ?? [])
    .filter((option) => selectedIds.has(option.choiceOptionId))
    .flatMap((option) => listChoiceOptionTools(option.choiceOption));
  return [...new Set([...featureTools, ...choiceTools])];
}

export function isToolChoiceAlreadyOwned(choiceOption: ChoiceOptionWithTools, ownedTools: readonly string[]): boolean {
  const tools = listChoiceOptionTools(choiceOption);
  return tools.length > 0 && tools.every((tool) => ownedTools.includes(tool));
}

function listChoiceOptionTools(choiceOption: ChoiceOptionWithTools): string[] {
  return (choiceOption.features ?? []).flatMap((entry) => entry.feature.toolProficiencies ?? []);
}
