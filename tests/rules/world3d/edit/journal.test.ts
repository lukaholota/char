import { describe, expect, it } from "vitest";
import { applyEdits, buildStep, type NodeEdits } from "@/rules/world3d/edit/document";
import { EMPTY_JOURNAL, recordStep, redoStep, undoStep } from "@/rules/world3d/edit/journal";
import type { WorldDocument, WorldLevel } from "@/rules/world3d/nodes";
import { buildDocument } from "./helpers";

const level = (id: string, fromMm = 0): WorldLevel => ({ id, name: id, fromMm, toMm: fromMm + 3000 });
const setSettings = (document: WorldDocument, patch: Partial<WorldDocument["settings"]>) => ({ ...document, settings: { ...document.settings, ...patch } });

function commit(document: WorldDocument, edits: NodeEdits) {
  const step = buildStep(document, "крок", edits);
  if (!step) throw new Error("крок нічого не змінив");
  return { journal: recordStep(EMPTY_JOURNAL, step), document: applyEdits(document, edits) };
}

describe("скасування налаштувань", () => {
  const start = setSettings(buildDocument([]), { levels: [level("ground")] });

  it("повертає лише свій поверх, а поверх і погода іншого майстра лишаються", () => {
    const mine = commit(start, { settings: { ...start.settings, levels: [level("ground"), level("mine", 3000)] } });
    const now = setSettings(mine.document, { weather: "rain", levels: [...mine.document.settings.levels, level("theirs", 6000)] });
    const undone = undoStep(mine.journal, now);
    expect(undone.blocked).toEqual([]);
    expect(undone.document.settings).toMatchObject({ weather: "rain", levels: [{ id: "ground" }, { id: "theirs" }] });
    const redone = redoStep(undone.journal, undone.document);
    expect(redone.document.settings).toMatchObject({ weather: "rain", levels: [{ id: "ground" }, { id: "mine" }, { id: "theirs" }] });
  });

  it("те саме поле, вже змінене іншим, не чіпає", () => {
    const mine = commit(start, { settings: { ...start.settings, hour: 3 } });
    const now = setSettings(mine.document, { hour: 12 });
    const undone = undoStep(mine.journal, now);
    expect(undone).toMatchObject({ blocked: ["settings"], step: null });
    expect(undone.document).toBe(now);
  });
});
