// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AlertTriangle, Shield } from "lucide-react";
import { HoverHint } from "@/components/ui/HoverHint";
import { ToggleRow } from "@/lib/components/characterSheet/shared/ToggleRow";

afterEach(cleanup);

const warning = "Немає володіння щитами";

function renderShield() {
  const onCheckedChange = vi.fn();
  render(
    <ToggleRow icon={Shield} label="Використовувати щит" description="Додає +2 до КБ" checked onCheckedChange={onCheckedChange}
      hint={<HoverHint text={warning} tapToShow><button type="button" aria-label={warning}><AlertTriangle /></button></HoverHint>}
    />,
  );
  return { trigger: screen.getByRole("button", { name: warning }), onCheckedChange };
}

describe("попередження про щит", () => {
  it("розкриває пояснення на дотик і закриває після натискання поза ним", async () => {
    const { trigger, onCheckedChange } = renderShield();
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.pointerDown(trigger, { pointerType: "touch" });
    fireEvent.click(trigger);
    expect(screen.getByRole("tooltip").textContent).toBe(warning);
    expect(onCheckedChange).not.toHaveBeenCalled();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
  });

  it("показує пояснення при наведенні мишкою і лишає перемикач щита доступним", async () => {
    const { trigger, onCheckedChange } = renderShield();
    fireEvent.pointerOver(trigger, { pointerType: "mouse" });
    expect(screen.getByRole("tooltip").textContent).toBe(warning);
    fireEvent.pointerOut(trigger, { pointerType: "mouse", relatedTarget: document.body });
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    fireEvent.click(screen.getByRole("switch", { name: "Використовувати щит" }));
    expect(onCheckedChange).toHaveBeenCalledWith(false);
  });
});
