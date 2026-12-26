// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CombatantView } from "@/rules/game-combat";

vi.mock("@/lib/actions/game-sessions", () => ({}));
vi.mock("@/lib/actions/game-scene-tools", () => ({}));
vi.mock("@/lib/actions/game-token-images", () => ({}));
vi.mock("@/lib/actions/game-image-library", () => ({}));
vi.mock("@/lib/actions/game-creature-border-color", () => ({}));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: vi.fn() }), useNoAiMode: () => ({ enabled: false }) }));

const { GlossaryTerm } = await import("@/components/ui/GlossaryTerm");
const { HoverHint } = await import("@/components/ui/HoverHint");
const { CombatantItem } = await import("@/components/games/CombatantItem");
const { TokenTransformHandles } = await import("@/components/games/TokenTransformControls");
const { NumberField, TextField } = await import("@/components/games/world3d/editor/panels/fields");

afterEach(cleanup);

const COMBATANT = { id: 1, initiative: 12, hero: { name: "Каель", avatarUrl: null }, creature: null } as CombatantView;
const deselect = vi.fn();
const HANDLES = (
  <TokenTransformHandles
    token={{ transform: { rotation: 0, scale: 100 }, onPreview: vi.fn(), onChange: vi.fn(), spotlight: { isOn: false, style: null, onToggle: vi.fn(), onChoose: vi.fn() }, stretch: { onPreview: vi.fn(), onChange: vi.fn() } }}
    onDeselect={deselect}
  />
);

function pressEscape(control: HTMLElement) {
  const reachedPage = vi.fn((event: KeyboardEvent) => !event.defaultPrevented);
  window.addEventListener("keydown", reachedPage);
  fireEvent.keyDown(control, { key: "Escape" });
  window.removeEventListener("keydown", reachedPage);
  return { isLeftForPage: reachedPage.mock.results.some((result) => result.value === true) };
}

/// Повний екран світу згортає лише той Escape, якого ніхто не взяв собі.
describe("Escape, що скасовує правку чи виділення, не згортає повний екран", () => {
  it.each<[string, ReactNode, () => HTMLElement]>([
    ["число в редакторі світу", <NumberField key="n" label="Висота" value={5} onCommit={vi.fn()} />, () => screen.getByLabelText("Висота")],
    ["назва в редакторі світу", <TextField key="t" label="Назва" value="Млин" onCommit={vi.fn()} />, () => screen.getByLabelText("Назва")],
  ])("%s", (_, field, findControl) => {
    render(field);
    fireEvent.change(findControl(), { target: { value: "7" } });
    expect(pressEscape(findControl()).isLeftForPage).toBe(false);
    expect((findControl() as HTMLInputElement).value).not.toBe("7");
  });

  it("ініціатива в черзі ходів", () => {
    render(<CombatantItem combatant={COMBATANT} isCurrent={false} canEdit spotlight={null} onEditInitiative={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Ініціатива Каель/ }));
    expect(pressEscape(screen.getByLabelText("Ініціатива: Каель")).isLeftForPage).toBe(false);
    expect(screen.queryByLabelText("Ініціатива: Каель")).toBeNull();
  });

  it("кожна ручка токена: поворот, розмір, розтяг і підсвітка", () => {
    render(HANDLES);
    const handles = screen.getAllByRole("button");
    expect(handles).toHaveLength(5);
    for (const handle of handles) expect([handle.getAttribute("aria-label"), pressEscape(handle).isLeftForPage]).toEqual([handle.getAttribute("aria-label"), false]);
    expect(deselect).toHaveBeenCalledTimes(5);
  });
});

describe("Escape підказки", () => {
  it.each<[string, ReactNode]>([
    ["термін", <GlossaryTerm key="g" original="Insight">аналіз поведінки</GlossaryTerm>],
    ["попередження", <HoverHint key="h" text="Немає володіння" tapToShow><button type="button">Щит</button></HoverHint>],
  ])("%s: розкриту закриває й бере клавішу собі, закрита лишає її сторінці", (_, hint) => {
    render(hint);
    const trigger = screen.getByRole("button");
    fireEvent.pointerDown(trigger, { pointerType: "touch" });
    fireEvent.click(trigger);
    expect(screen.getByRole("tooltip")).toBeTruthy();
    expect(pressEscape(trigger).isLeftForPage).toBe(false);
    expect(pressEscape(trigger).isLeftForPage).toBe(true);
  });
});
