// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PanHint, SwitchRow, ToolPanel } from "@/components/games/MapToolbar";

afterEach(cleanup);

it("панель інструмента йде одразу після назви кампанії, а перемикач сам несе своє імʼя", () => {
  render(<ToolPanel title="Лінійка" onClose={vi.fn()}><SwitchRow label="Показувати всім" isChecked={false} onChange={vi.fn()} /></ToolPanel>);
  expect(screen.getByRole("heading", { level: 2, name: "Лінійка" })).toBeTruthy();
  expect(screen.getByRole("switch").getAttribute("aria-label")).toBe("Показувати всім");
});

it("двома пальцями рухати мапу кажемо лише там, де є дотик; миші — про коліщатко й праву кнопку", () => {
  render(<PanHint canZoom />);
  expect(screen.getByText("Двома пальцями мапа рухається й масштабується.").className).toBe("hidden [@media(pointer:coarse)]:inline");
  expect(screen.getByText("Коліщатко змінює масштаб, а правою кнопкою миші мапа рухається.").className).toBe("[@media(pointer:coarse)]:hidden");
});
