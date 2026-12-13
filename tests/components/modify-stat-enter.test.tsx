// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { PersWithRelations } from "@/lib/actions/pers";
import type { ModifyConfig } from "@/lib/components/characterSheet/ModifyStatModal";

const actions = vi.hoisted(() => ({
  updateBonus: vi.fn(),
  updateSkillProficiency: vi.fn(),
  saveAbilityAdjustments: vi.fn(),
  updateBaseACOverride: vi.fn(),
  updateMaxHp: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("@/lib/actions/bonus-actions", () => actions);
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import ModifyStatModal from "@/lib/components/characterSheet/ModifyStatModal";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const pers = {
  persId: 7,
  level: 1,
  str: 10, dex: 12, con: 14, int: 10, wis: 10, cha: 10,
  maxHp: 10,
  currentHp: 10,
  skills: [{ name: "ATHLETICS", proficiencyType: "NONE" }],
  feats: [],
} as unknown as PersWithRelations;

function submitFirstNumberField(config: ModifyConfig) {
  const onOpenChange = vi.fn();
  render(<ModifyStatModal open onOpenChange={onOpenChange} onPersUpdate={vi.fn()} pers={pers} config={config} />);
  const field = screen.getAllByRole("spinbutton")[0];
  field.focus();
  fireEvent.change(field, { target: { value: "3" } });
  expect(document.activeElement).toBe(field);
  fireEvent.keyDown(field, { key: "Enter" });
  return onOpenChange;
}

describe("Enter у вікні зміни значення", () => {
  it("характеристика зберігається й вікно закривається", () => {
    actions.saveAbilityAdjustments.mockResolvedValue({ success: true });
    const onOpenChange = submitFirstNumberField({ type: "stat", ability: "STR" as never });
    expect(actions.saveAbilityAdjustments).toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("базова навичка зберігається й вікно закривається", () => {
    actions.updateBonus.mockResolvedValue({ success: true });
    actions.updateSkillProficiency.mockResolvedValue({ success: true });
    const onOpenChange = submitFirstNumberField({ type: "skill", skill: "ATHLETICS" as never });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("після тапу на «+» Enter зберігає й закриває, а не додає ще раз", () => {
    actions.updateBonus.mockResolvedValue({ success: true });
    actions.updateSkillProficiency.mockResolvedValue({ success: true });
    const onOpenChange = vi.fn();
    render(<ModifyStatModal open onOpenChange={onOpenChange} onPersUpdate={vi.fn()} pers={pers} config={{ type: "skill", skill: "ATHLETICS" as never }} />);
    const plus = screen.getAllByRole("button", { name: /^Збільшити/ })[0];
    fireEvent.click(plus);
    const isClickStillComing = fireEvent.keyDown(plus, { key: "Enter" });
    expect(isClickStillComing).toBe(false);
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(actions.updateBonus).toHaveBeenCalledWith(7, expect.anything(), "ATHLETICS", 1);
  });
});
