"use client";

import { useState } from "react";
import { saveHomebrewCreature } from "@/lib/actions/homebrew-actions";
import type { HomebrewCreatureFormValues } from "@/lib/logic/homebrew-form-values";
import type { CreatureSpellChoice } from "@/rules/creature-spellcasting";
import { CreatureSpellcastingFields } from "./CreatureSpellcastingFields";
import { CreatureStatblockFields } from "./CreatureStatblockFields";
import { RULESET_OPTIONS, SelectField, SourceNameField, SubmitBar, TextField } from "./HomebrewFormFields";
import { useHomebrewSubmit } from "./useHomebrewSubmit";
import { appendHomebrewImage, buildInitialHomebrewImage, HomebrewImageField, type HomebrewImage } from "./HomebrewImageField";

type Props = { entryId?: number; initialValues: HomebrewCreatureFormValues; initialImageUrl: string | null; sourceNames: readonly string[] };

export function HomebrewCreatureForm({ entryId, initialValues, initialImageUrl, sourceNames }: Props) {
  const [values, setValues] = useState(initialValues);
  const [image, setImage] = useState(() => buildInitialHomebrewImage(initialImageUrl));
  const { errors, isSaving, submit, markEdited } = useHomebrewSubmit({ kind: "CREATURE", ruleset: values.ruleset, entryId });
  const set = (key: Exclude<keyof HomebrewCreatureFormValues, "spells">) => (value: string) => {
    markEdited();
    setValues((current) => ({ ...current, [key]: value }));
  };

  const setSpells = (spells: CreatureSpellChoice[]) => {
    markEdited();
    setValues((current) => ({ ...current, spells }));
  };

  const changeImage = (next: HomebrewImage) => {
    markEdited();
    setImage(next);
  };

  const save = () => {
    const formData = new FormData();
    formData.set("values", JSON.stringify(values));
    if (entryId) formData.set("entryId", String(entryId));
    appendHomebrewImage(formData, image, "creature.webp");
    return saveHomebrewCreature(formData);
  };

  return (
    <form
      className="space-y-5"
      onChangeCapture={markEdited}
      onSubmit={(event) => {
        event.preventDefault();
        submit(save);
      }}
    >
      <CreatureStatblockFields values={values} errors={errors} set={set}>
        <TextField name="engName" label="Назва англійською" value={values.engName} onChange={set("engName")} maxLength={120} hint="Необовʼязково" />
        <SelectField name="ruleset" label="Редакція" value={values.ruleset} onChange={set("ruleset")} options={RULESET_OPTIONS} />
        <SourceNameField value={values.sourceName} onChange={set("sourceName")} sourceNames={sourceNames} error={errors.sourceName} />
      </CreatureStatblockFields>

      <CreatureSpellcastingFields values={values} errors={errors} onTextChange={set} onSpellsChange={setSpells} />

      <HomebrewImageField image={image} onChange={changeImage} alt="Картинка істоти" cropTitle="Кадр картинки істоти" />

      <SubmitBar isSaving={isSaving} isEditing={Boolean(entryId)} />
    </form>
  );
}
