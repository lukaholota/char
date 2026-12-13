// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTokenDrag } from "@/components/games/use-token-drag";

function Token({ onTap }: { onTap: () => void }) {
  const { bindToken } = useTokenDrag(() => undefined, () => true, onTap);
  return <button {...bindToken(1)}>Огр</button>;
}

afterEach(cleanup);

const tap = (pointerType: string, moveTo = 0) => {
  const token = screen.getByRole("button");
  fireEvent.pointerDown(token, { pointerId: 1, pointerType, button: 0, clientX: 0, clientY: 0 });
  fireEvent.pointerMove(token, { pointerId: 1, pointerType, clientX: moveTo, clientY: 0 });
  fireEvent.pointerUp(token, { pointerId: 1, pointerType, clientX: moveTo, clientY: 0 });
  return !fireEvent.touchEnd(token);
};

describe("дотик до токена", () => {
  it("не віддає свій клік панелі, що відкрилася під пальцем", () => {
    const onTap = vi.fn();
    render(<Token onTap={onTap} />);
    expect(tap("touch")).toBe(true);
    expect(onTap).toHaveBeenCalledOnce();
    expect(fireEvent.touchEnd(document.body)).toBe(true);
  });

  it("перетягування й миша клік не чіпають", () => {
    render(<Token onTap={vi.fn()} />);
    expect(tap("touch", 50)).toBe(false);
    expect(tap("mouse")).toBe(false);
  });
});
