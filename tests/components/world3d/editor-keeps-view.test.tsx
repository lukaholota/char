// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { WorldEditor } from "@/components/games/world3d/editor/world-editor";

function startWork({ isLookingIn, hasHall }: { isLookingIn: boolean; hasHall: boolean }) {
  const editor = {
    workArea: null,
    document: { nodes: [] },
    chooseTool: vi.fn(),
    frameBall: vi.fn(),
    wake: vi.fn(),
    session: {
      context: { hud: { getState: () => ({ isLookingIn }) } },
      navigator: { mode: "free", setMode: vi.fn(), findCenteredHall: () => (hasHall ? { id: "mill", at: [0, 0, 0] } : null) },
      stage: { rig: { want: { target: { x: -9, z: 13 } } } },
    },
  };
  WorldEditor.prototype.startWork.call(editor as unknown as WorldEditor, document.createElement("div"));
  return editor.frameBall;
}

it("«Будувати» з дому, куди майстер уже зазирнув, камеру не чіпає", () => {
  expect(startWork({ isLookingIn: true, hasHall: true })).not.toHaveBeenCalled();
});

it.each([
  { isLookingIn: false, hasHall: true },
  { isLookingIn: true, hasHall: false },
])("здалеку або в чистому полі показує ділянку для роботи: %o", (view) => {
  expect(startWork(view)).toHaveBeenCalledOnce();
});
