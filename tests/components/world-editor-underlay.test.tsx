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
const toggle = () => fireEvent.click(screen.getByRole("switch", { name: "Показувати" }));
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

  it("зсув на міліметр показано як «0», а не «-0»", async () => {
    await openSettings({ ...underlay, center: [-1, 0] });
    expect(screen.getByLabelText<HTMLInputElement>("Зсув на схід").value).toBe("0");
  });

  it("вимикання лишає місце й розмір, а скасування повертає видимість", async () => {
    const { editor, read } = await openSettings({ ...underlay, shownTo: "seen" });
    toggle();
    expect(read()).toEqual({ ...underlay, shownTo: "none" });
    expect(screen.queryByLabelText("Ширина картинки")).toBeNull();
    act(() => void editor.undo());
    expect(read()?.shownTo).toBe("seen");
    toggle();
    toggle();
    expect(read()?.shownTo).toBe("seen");
  });

  it.each([["all", "Гравці бачать усю картинку."], ["gm", "Картинку бачите лише ви."]] as const)("старе «%s» саме не міняється: є рядок стану й кнопка на побачене", async (shownTo, note) => {
    const { read } = await openSettings({ ...underlay, shownTo });
    expect(screen.getByText(note)).toBeTruthy();
    expect(read()?.shownTo).toBe(shownTo);
    fireEvent.click(screen.getByRole("button", { name: "Показувати побачене героями" }));
    expect(read()).toEqual({ ...underlay, shownTo: "seen" });
    expect(screen.queryByRole("button", { name: "Показувати побачене героями" })).toBeNull();
  });

  it("нова ширина зберігає пропорцію, а зсув не міняє розміру", async () => {
    const { read } = await openSettings(underlay);
    type("Ширина картинки", "200");
    expect(read()?.size).toEqual([200 * MM_PER_FOOT, 100 * MM_PER_FOOT]);
    type("Зсув на схід", "-10");
    type("Зсув на південь", "15");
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
