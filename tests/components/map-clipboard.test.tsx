// @vitest-environment jsdom
import { cleanup, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const items = new Map<string, string>();
  const storage = { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => void items.set(key, value), removeItem: (key: string) => void items.delete(key) };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true, writable: true });
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true, writable: true });
});

const mocks = vi.hoisted(() => ({ move: vi.fn(), duplicate: vi.fn(), remove: vi.fn(), refresh: vi.fn(), toastError: vi.fn(), pushUndo: vi.fn() }));

vi.mock("@/lib/actions/game-sessions", () => ({ duplicateMapCreatureAction: mocks.duplicate, moveMapTokensAction: mocks.move, removeMapCreaturesAction: mocks.remove }));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/actions/game-scene-tools", () => ({}));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/components/games/map-history", () => ({ pushUndoStep: mocks.pushUndo }));

const { findClipboardAction, useMapClipboard } = await import("@/components/games/map-clipboard");
const { useGameSessionStore } = await import("@/lib/stores/gameSessionStore");

const object = { id: 4, imageKey: "token-images/1/rock", imageUrl: "", at: { x: 0.5, y: 0.2 }, widthCells: 2, rotation: 0, name: null, isHidden: false, sortOrder: 0, floor: null, aspect: 1 };
const view = { id: 7, viewedSceneId: 3, members: [] as Array<{ heroId: number; token: { x: number; y: number } | null }> };

function renderClipboard(chosen: { object?: typeof object; creatureId?: number; groupKeys?: string[]; shown?: Array<typeof object>; view?: typeof view }, canEdit = true) {
  const board = document.createElement("div");
  document.body.append(board);
  const objects = { chosen: chosen.object ?? null, shown: chosen.shown ?? [], pasteCopy: vi.fn(), pasteMany: vi.fn() };
  const group = { findMembers: () => (chosen.groupKeys ?? []).map((key) => ({ key, position: { x: 0.2, y: 0.6 } })) };
  const lights = { chosen: null, place: vi.fn() };
  const drawings = { chosen: null, shown: [], paste: vi.fn() };
  const token = chosen.creatureId ? { lightTarget: { kind: "creature", creature: { id: chosen.creatureId } } } : null;
  const toShare = ({ clientX, clientY }: { clientX: number; clientY: number }) => ({ x: clientX / 1000, y: clientY / 1000 });
  const options = { view: chosen.view ?? view, canEdit, scope: { current: board }, toShare, objects, lights, drawings, token, group } as unknown as Parameters<typeof useMapClipboard>[0];
  const { result, rerender } = renderHook(() => useMapClipboard(options));
  const openScene = (next: typeof view) => {
    options.view = next as unknown as typeof options.view;
    rerender();
  };
  const pointAt = (clientX: number, clientY: number) => fireEvent.pointerMove(board, { pointerType: "mouse", clientX, clientY });
  return { objects, openScene, pointAt, duplicateChosen: () => result.current.duplicateChosen() };
}
const press = (code: string) => fireEvent.keyDown(window, { code, ctrlKey: true });

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  useGameSessionStore.getState().setViewPreferences({ objectScatter: { isOn: false, sizeSpread: 0.3 } });
  cleanup();
  document.body.innerHTML = "";
});

describe("буфер мапи", () => {
  it("Ctrl/⌘+C і V за фізичною клавішею, без Alt і Shift", () => {
    const base = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
    expect(findClipboardAction({ ...base, code: "KeyC", ctrlKey: true })).toBe("copy");
    expect(findClipboardAction({ ...base, code: "KeyV", metaKey: true })).toBe("paste");
    expect(findClipboardAction({ ...base, code: "KeyV", ctrlKey: true, shiftKey: true })).toBe("paste-scattered");
    expect(findClipboardAction({ ...base, code: "KeyV", metaKey: true, shiftKey: true })).toBe("paste-scattered");
    expect(findClipboardAction({ ...base, code: "KeyC", ctrlKey: true, shiftKey: true })).toBeNull();
    expect(findClipboardAction({ ...base, code: "KeyV", ctrlKey: true, altKey: true })).toBeNull();
    expect(findClipboardAction({ ...base, code: "KeyC" })).toBeNull();
  });

  it("копія обʼєкта — того ж розміру й повороту, кожна наступна лягає далі за попередню", () => {
    const { objects } = renderClipboard({ object: { ...object, rotation: 40 } });
    press("KeyC");
    press("KeyV");
    press("KeyV");
    const [first, second] = objects.pasteCopy.mock.calls.map(([imageKey, placement]) => ({ imageKey, ...placement }));
    expect(first).toMatchObject({ imageKey: object.imageKey, at: { x: 0.53, y: 0.23 }, widthCells: 2, rotation: 40 });
    expect(second).toMatchObject({ at: { x: 0.56, y: 0.26 }, widthCells: 2, rotation: 40 });
  });

  it("Shift+V кидає копію з іншим розміром у межах і будь-яким поворотом", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0.999);
    const { objects } = renderClipboard({ object });
    press("KeyC");
    fireEvent.keyDown(window, { code: "KeyV", ctrlKey: true, shiftKey: true });
    random.mockRestore();
    expect(objects.pasteCopy).toHaveBeenCalledWith(object.imageKey, expect.objectContaining({ at: { x: 0.53, y: 0.23 }, widthCells: 2.6, rotation: 359 }));
  });

  it("у режимі розкиду звичайна вставка теж міняє розмір у заданих межах", () => {
    useGameSessionStore.getState().setViewPreferences({ objectScatter: { isOn: true, sizeSpread: 0.1 } });
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const { objects } = renderClipboard({ object });
    press("KeyC");
    press("KeyV");
    random.mockRestore();
    expect(objects.pasteCopy).toHaveBeenCalledWith(object.imageKey, expect.objectContaining({ widthCells: 1.8, rotation: 0 }));
  });

  it("мишка над мапою: копія лягає під курсор, група — серединою під нього, істоти теж", async () => {
    mocks.duplicate.mockResolvedValue({ ok: true, value: { id: 91 } });
    const single = renderClipboard({ object });
    press("KeyC");
    single.pointAt(700, 300);
    press("KeyV");
    expect(single.objects.pasteCopy).toHaveBeenLastCalledWith(object.imageKey, expect.objectContaining({ at: { x: 0.7, y: 0.3 } }));

    cleanup();
    const group = renderClipboard({ groupKeys: ["object-4", "creature-12"], shown: [object] });
    press("KeyC");
    group.pointAt(500, 500);
    press("KeyV");
    expect(group.objects.pasteMany).toHaveBeenCalledWith([{ imageKey: object.imageKey, placement: expect.objectContaining({ at: { x: 0.65, y: 0.3 } }) }]);
    await waitFor(() => expect(mocks.duplicate).toHaveBeenCalledWith(7, 12, 1, 3, { x: 0.35, y: 0.7 }));
  });

  it("гравець і поле введення не копіюють", () => {
    const { objects } = renderClipboard({ object }, false);
    press("KeyC");
    press("KeyV");
    expect(objects.pasteCopy).not.toHaveBeenCalled();

    cleanup();
    const editor = renderClipboard({ object });
    const input = document.createElement("textarea");
    document.body.append(input);
    fireEvent.keyDown(input, { code: "KeyV", ctrlKey: true });
    expect(editor.objects.pasteCopy).not.toHaveBeenCalled();
  });

  it("істоту копіює сервер; крок назад прибирає саме цю копію", async () => {
    mocks.duplicate.mockResolvedValue({ ok: true, value: { id: 91 } });
    mocks.remove.mockResolvedValue({ ok: true, value: null });
    renderClipboard({ creatureId: 12 });
    press("KeyC");
    press("KeyV");
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
    expect(mocks.duplicate).toHaveBeenCalledWith(7, 12, 1, 3, null);

    await waitFor(() => expect(mocks.pushUndo).toHaveBeenCalledWith(3, expect.anything()));
    await mocks.pushUndo.mock.calls[0][1].undo();
    expect(mocks.remove).toHaveBeenCalledWith(7, 91);
  });

  it("група копіюється цілою: обʼєкти без розкиду, зі збереженим розкладом, істоти — сервером, герої — ні", async () => {
    mocks.duplicate.mockResolvedValue({ ok: true, value: { id: 91 } });
    const tree = { ...object, id: 5, at: { x: 0.1, y: 0.4 }, rotation: 30 };
    const { objects } = renderClipboard({ groupKeys: ["object-4", "object-5", "creature-12", "hero-2"], shown: [object, tree] });
    press("KeyC");
    press("KeyV");

    expect(objects.pasteCopy).not.toHaveBeenCalled();
    expect(objects.pasteMany).toHaveBeenCalledWith([
      { imageKey: object.imageKey, placement: expect.objectContaining({ at: { x: 0.53, y: 0.23 }, widthCells: 2, rotation: 0 }) },
      { imageKey: tree.imageKey, placement: expect.objectContaining({ at: { x: 0.13, y: 0.43 }, widthCells: 2, rotation: 30 }) },
    ]);
    await waitFor(() => expect(mocks.duplicate).toHaveBeenCalledWith(7, 12, 1, 3, null));
    expect(mocks.duplicate).toHaveBeenCalledTimes(1);
  });

  it("герої з групи на іншій сцені виходять з лотка на мапу поруч з копіями; на тій самій — лишаються на місці; крок назад повертає в лоток", async () => {
    mocks.duplicate.mockResolvedValue({ ok: true, value: { id: 91 } });
    mocks.move.mockResolvedValue({ ok: true, value: null });
    const { openScene } = renderClipboard({ groupKeys: ["creature-12", "hero-2", "hero-5"] });
    press("KeyC");
    press("KeyV");
    await waitFor(() => expect(mocks.duplicate).toHaveBeenCalledTimes(1));
    expect(mocks.move).not.toHaveBeenCalled();

    openScene({ id: 7, viewedSceneId: 8, members: [{ heroId: 2, token: null }, { heroId: 5, token: { x: 0.9, y: 0.1 } }] });
    press("KeyV");
    const landed = { x: 0.26, y: 0.66 };
    await waitFor(() => expect(mocks.move).toHaveBeenCalledWith(7, 8, { heroes: [{ id: 2, at: landed }, { id: 5, at: landed }], creatures: [] }));
    expect(mocks.duplicate).toHaveBeenLastCalledWith(7, 12, 2, 8, null);

    mocks.remove.mockResolvedValue({ ok: true, value: null });
    await waitFor(() => expect(mocks.pushUndo.mock.calls.filter(([sceneId]) => sceneId === 8)).toHaveLength(2));
    for (const [sceneId, step] of mocks.pushUndo.mock.calls) if (sceneId === 8) await step.undo();
    expect(mocks.move).toHaveBeenLastCalledWith(7, 8, { heroes: [{ id: 2, at: null }, { id: 5, at: { x: 0.9, y: 0.1 } }], creatures: [] });
  });

  it("сервер не переніс героїв — пояснює, і кроку назад немає", async () => {
    mocks.move.mockResolvedValue({ ok: false, error: "Ця сцена вже не відкрита" });
    const { openScene } = renderClipboard({ groupKeys: ["hero-2", "object-4"], shown: [object] });
    press("KeyC");
    openScene({ id: 7, viewedSceneId: 8, members: [] });
    press("KeyV");
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Ця сцена вже не відкрита"));
    expect(mocks.pushUndo).not.toHaveBeenCalled();
  });

  it("кнопка «Копіювати» в панелі групи одразу ставить копію", () => {
    const { objects, duplicateChosen } = renderClipboard({ groupKeys: ["object-4", "object-5"], shown: [object, { ...object, id: 5 }] });
    duplicateChosen();
    expect(objects.pasteMany).toHaveBeenCalledTimes(1);
  });
});
