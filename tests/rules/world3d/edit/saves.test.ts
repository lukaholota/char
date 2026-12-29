import { expect, it } from "vitest";
import { parseSaveCommand, SAVE_LIMITS } from "@/rules/world3d/edit/saves";

it("приймає лише одну з трьох команд і обрізає пробіли в назві", () => {
  expect(parseSaveCommand({ draftRevision: 3, label: "  Перед перебудовою вежі " })).toEqual({ draftRevision: 3, label: "Перед перебудовою вежі" });
  expect(parseSaveCommand({ draftRevision: 3, restore: 9 })).toEqual({ draftRevision: 3, restore: 9 });
  expect(parseSaveCommand({ remove: 9 })).toEqual({ remove: 9 });
});

it.each([
  null, {}, { label: "Без ревізії" }, { draftRevision: 1, label: "   " }, { draftRevision: 1, label: "а".repeat(SAVE_LIMITS.label + 1) }, { draftRevision: 1, label: "а\nб" },
  { draftRevision: 1, label: "Дві", restore: 2 }, { remove: 0 }, { remove: "9" }, { remove: 9, draftRevision: 1 }, { draftRevision: 1, restore: 2 ** 40 },
])("відмовляє на чуже: %j", (raw) => expect(parseSaveCommand(raw)).toBeNull());
