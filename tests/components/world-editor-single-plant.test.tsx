// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickTool, prepareEditorBench, press } from "./world-editor-bench";

const bench = prepareEditorBench();
beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} }));

describe("одна рослина з «Рослин»", () => {
  it("веде в «Речі» з вибраною рослиною й масштабом 1", async () => {
    const editor = await bench.openEditor();
    pickTool("Рослини");
    act(() => editor.setOptions("plants", { mode: "plant", models: ["birch"] }));
    press("Поставити одну, з розміром");

    expect(editor.state.tool).toBe("prop");
    expect(editor.state.options.prop).toMatchObject({ model: "birch", scale: 1 });
  });
});
