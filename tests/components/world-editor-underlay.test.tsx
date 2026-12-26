// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { WorldUnderlay } from "@/rules/world3d/nodes";
import { parseWorldSettings } from "@/rules/world3d/parse";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { MM_PER_FOOT } from "@/rules/world3d/units";
import { DraftServer, prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();
const underlay: WorldUnderlay = { size: [40_000, 20_000], center: [0, 0], y: 0, shownTo: "all" };

async function openSettings(placed?: WorldUnderlay) {
  const world = buildWorldFromTemplate("empty");
  bench.server = new DraftServer({ ...world, settings: { ...world.settings, ...(placed && { underlay: placed }) } });
  const editor = await bench.openEditor();
  act(() => editor.store.setState({ panel: "world" }));
  const read = () => editor.document.settings.underlay;
  return { editor, read };
}
const show = (option: string) => {
  const field = screen.getByLabelText<HTMLSelectElement>("Показувати");
  const found = [...field.options].find(({ text }) => text === option);
  fireEvent.change(field, { target: { value: found?.value } });
};
const type = (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};

describe("картинка мапи в налаштуваннях світу", () => {
  it("рядка немає, коли сцена не має картинки", async () => {
    await openSettings();
    expect(screen.queryByText("Картинка мапи")).toBeNull();
  });

  it("вимикання лишає місце й розмір, а скасування повертає видимість", async () => {
    const { editor, read } = await openSettings(underlay);
    show("Лише мені");
    expect(read()).toEqual({ ...underlay, shownTo: "gm" });
    show("Нікому");
    expect(read()).toEqual({ ...underlay, shownTo: "none" });
    expect(screen.queryByLabelText("Ширина картинки")).toBeNull();
    act(() => void editor.undo());
    expect(read()?.shownTo).toBe("gm");
  });

  it("нова ширина зберігає пропорцію, а зсув не міняє розміру", async () => {
    const { read } = await openSettings(underlay);
    type("Ширина картинки", "200");
    expect(read()?.size).toEqual([200 * MM_PER_FOOT, 100 * MM_PER_FOOT]);
    type("Середина: на схід", "-10");
    type("Середина: на південь", "15");
    type("Рівень", "-5");
    expect(read()).toEqual({ size: [200 * MM_PER_FOOT, 100 * MM_PER_FOOT], center: [-10 * MM_PER_FOOT, 15 * MM_PER_FOOT], y: -5 * MM_PER_FOOT, shownTo: "all" });
  });

  it.each([[10_000, 40_000], [40_000, 10_000]])("картинку %i×%i не вивести за межі, які прийме сервер", async (...size) => {
    const { editor, read } = await openSettings({ ...underlay, size });
    for (const width of ["99999", "0"]) {
      const before = read()?.size;
      type("Ширина картинки", width);
      expect(read()?.size).not.toEqual(before);
      expect(parseWorldSettings(editor.document.settings)).not.toBeNull();
    }
  });
});
