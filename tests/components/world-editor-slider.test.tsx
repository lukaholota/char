// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { RangeField } from "@/components/games/world3d/editor/panels/fields";

afterEach(cleanup);

it("повзунок показує число під час руху, а зміну віддає лише на відпусканні", () => {
  const onChange = vi.fn();
  render(<RangeField label="Масштаб" value={1} format={(scale) => `${scale}×`} min={0.2} max={5} step={0.1} marks={[1, 5]} onChange={onChange} />);
  const slider = screen.getByLabelText("Масштаб");

  fireEvent.change(slider, { target: { value: "3" } });
  expect(screen.getByRole("status").textContent).toBe("3×");
  expect(onChange).not.toHaveBeenCalled();

  fireEvent.pointerUp(slider);
  expect(onChange).toHaveBeenCalledExactlyOnceWith(3);
});
