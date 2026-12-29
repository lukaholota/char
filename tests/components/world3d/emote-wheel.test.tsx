// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EmoteWheel } from "@/components/games/world3d/emotes/EmoteWheel";
import { EMOTES } from "@/rules/world3d/emotes";

const onPick = vi.fn();
function World() {
  const [isOpen, setIsOpen] = useState(false);
  return <><button type="button" onClick={() => setIsOpen(true)}>Емоції героя</button>{isOpen ? <EmoteWheel onPick={onPick} onClose={() => setIsOpen(false)} /> : null}</>;
}
const openWheel = () => {
  render(<World />);
  const opener = screen.getByRole("button", { name: "Емоції героя" });
  opener.focus();
  fireEvent.click(opener);
  return opener;
};
const findWheel = () => screen.queryByRole("dialog", { name: "Емоції" });

beforeEach(() => onPick.mockReset());
afterEach(() => { cleanup(); vi.useRealTimers(); });

it("кожна емоція має кнопку, дотик обирає її раз і закриває коло", () => {
  openWheel();
  for (const { name } of EMOTES) expect(screen.getByRole("button", { name })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Танець" }));
  expect(onPick.mock.calls).toEqual([["dance"]]);
  expect(findWheel()).toBeNull();
});

it("коло працює з клавіатури: фокус усередині, стрілки обходять по колу", () => {
  openWheel();
  expect(document.activeElement?.textContent).toBe("Лайк");
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
  expect(document.activeElement?.textContent).toBe("Танець");
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Закрити");
});

it("Escape закриває лише коло й повертає фокус на кнопку", () => {
  vi.useFakeTimers();
  const opener = openWheel();
  const outer = vi.fn();
  window.addEventListener("keydown", outer);
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  window.removeEventListener("keydown", outer);
  vi.runAllTimers();
  expect(findWheel()).toBeNull();
  expect(outer).not.toHaveBeenCalled();
  expect(document.activeElement).toBe(opener);
});

it("дотик повз коло закриває його без емоції", () => {
  openWheel();
  fireEvent.click(findWheel()!);
  expect(findWheel()).toBeTruthy();
  fireEvent.click(findWheel()!.parentElement!);
  expect(findWheel()).toBeNull();
  expect(onPick).not.toHaveBeenCalled();
});
