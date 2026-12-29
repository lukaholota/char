import { describe, expect, it } from "vitest";
import { readSheetLook, type SheetRow } from "@/rules/world3d/heroes/sheet-look";

const row = (change: Partial<SheetRow> = {}): SheetRow => ({ race: { name: "ELF_2014" }, subrace: null, raceVariants: [], raceChoiceOptions: [], class: { name: "WIZARD_2014" }, wearsShield: false, armors: [], weapons: [], ...change });

describe("дані аркуша для типового вигляду", () => {
  it("номер персонажа стає зерном, а порожній аркуш лишається без броні та зброї", () => {
    expect(readSheetLook(42, row())).toEqual({ seed: 42, race: "ELF_2014", lineage: null, className: "WIZARD_2014", armor: null, weapons: [], hasShield: false });
  });

  it("щит серед броні вмикає щит і не стає обладунком", () => {
    const made = readSheetLook(1, row({ armors: [{ armor: { name: "SHIELD" } }, { armor: { name: "PLATE" } }], weapons: [{ weapon: { name: "Longsword" } }, { weapon: { name: "Dagger" } }] }));
    expect(made).toMatchObject({ armor: "PLATE", hasShield: true, weapons: ["Longsword", "Dagger"] });
  });

  it("щит, надягнений окремою позначкою, теж видно", () => {
    expect(readSheetLook(1, row({ wearsShield: true })).hasShield).toBe(true);
  });
});
