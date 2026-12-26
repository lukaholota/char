// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ describeFlat: vi.fn(), create: vi.fn(), open: vi.fn(), refresh: vi.fn(), toastError: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({ describeFlatSceneAction: mocks.describeFlat, createWorldFromFlatSceneAction: mocks.create, openGameSceneAction: mocks.open, listMapLibraryAction: async () => ({ ok: true, value: [] }) }));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: mocks.refresh }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/lib/monitoring/game-analytics", () => ({ captureGameEvent: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

import { FlatSceneToWorld } from "@/components/games/FlatSceneToWorld";
import { SceneFormDialog } from "@/components/games/SceneFormDialog";
import { PLACE_LOOKS } from "@/rules/world3d/flat-scene/places";

const facts = (patch = {}) => ({ ok: true, value: { imageUrl: "/map.webp", place: "building", gridWidthFeet: 100, isHidden: false, ...patch } });
const onDone = vi.fn();
const onBack = vi.fn();
const createButton = () => screen.getByRole("button", { name: /Створити 3D-сцену|Завантажуємо мапу|Створюємо/ });

async function showForm({ width = 2000, height = 1000 } = {}) {
  const { container } = render(<FlatSceneToWorld sessionId={7} sceneId={3} onBack={onBack} onDone={onDone} />);
  await screen.findByText("Що це за місце");
  const image = container.querySelector("img")!;
  Object.defineProperties(image, { naturalWidth: { value: width }, naturalHeight: { value: height } });
  return { image, loadImage: () => fireEvent.load(image) };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.describeFlat.mockResolvedValue(facts());
  mocks.create.mockResolvedValue({ ok: true, value: { id: 44, leftovers: ["Предмети й картинки на мапі (3)"] } });
  mocks.open.mockResolvedValue({ ok: true, value: null });
});
afterEach(cleanup);

describe("екран «3D із цієї сцени»", () => {
  it("з типовими значеннями вистачає однієї кнопки, а після неї видно неперенесене й можна відкрити світ", async () => {
    const { loadImage } = await showForm();
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    loadImage();
    expect(screen.getByText("100 × 50 футів")).toBeTruthy();
    fireEvent.click(createButton());
    expect(await screen.findByText("Предмети й картинки на мапі (3)")).toBeTruthy();
    const { height, thickness, material, ground } = PLACE_LOOKS.building;
    expect(mocks.create).toHaveBeenCalledWith(7, 3, { requestId: expect.any(String), choice: { place: "building", height, thickness, material, ground, widthFeet: null, aspect: 2, shownTo: "all" } });
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Відкрити 3D" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mocks.open).toHaveBeenCalledWith(7, 44);
  });

  it("інше місце дає свої стіни, вибір картинки йде в запит", async () => {
    (await showForm()).loadImage();
    fireEvent.click(screen.getByRole("button", { name: "Печера" }));
    fireEvent.click(screen.getByRole("button", { name: "Бачу лише я" }));
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice).toMatchObject({ place: "cave", material: "rock", thickness: PLACE_LOOKS.cave.thickness, shownTo: "gm" });
  });

  it("мапа з туманом чи темрявою: картинку типово бачить лише майстер, і сказано чому", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ isHidden: true }));
    (await showForm()).loadImage();
    expect(screen.getByRole("button", { name: "Бачу лише я" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText(/показала б гравцям усю мапу/)).toBeTruthy();
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice.shownTo).toBe("gm");
  });

  it("через 15 секунд сказано, що створення триває й сторінку можна закрити", async () => {
    let finish = (_: unknown) => {};
    mocks.create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    (await showForm()).loadImage();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      fireEvent.click(createButton());
      act(() => void vi.advanceTimersByTime(14_900));
      expect(screen.queryByText(/Ще створюємо/)).toBeNull();
      act(() => void vi.advanceTimersByTime(200));
      expect(screen.getByRole("status").textContent).toContain("Сторінку можна закрити");
    } finally {
      vi.useRealTimers();
    }
    await act(async () => finish({ ok: false, error: "Не вдалося" }));
    expect(screen.queryByText(/Ще створюємо/)).toBeNull();
  });

  it("після збою повтор іде з тим самим ключем запиту", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: "Не вдалося" });
    (await showForm()).loadImage();
    fireEvent.click(createButton());
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Не вдалося"));
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].requestId).toBe(mocks.create.mock.calls[1][2].requestId);
  });

  it("змінений вибір — новий запит, а не відповідь на старий", async () => {
    mocks.create.mockResolvedValueOnce({ ok: false, error: "Не вдалося" });
    (await showForm()).loadImage();
    fireEvent.click(createButton());
    await waitFor(() => expect(mocks.toastError).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Печера" }));
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].requestId).not.toBe(mocks.create.mock.calls[1][2].requestId);
  });

  it("сітка завелика для 3D: можна вписати свою ширину", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ gridWidthFeet: 5000 }));
    (await showForm()).loadImage();
    expect(screen.getByText(/завелика або замала/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Ширина мапи/), { target: { value: "120" } });
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice).toMatchObject({ widthFeet: 120, aspect: 2 });
  });

  it("глибина поза межами — сказано про глибину, і ширша мапа її лагодить", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ gridWidthFeet: 20 }));
    (await showForm({ width: 4000, height: 1000 })).loadImage();
    fireEvent.change(screen.getByLabelText(/Ширина мапи/), { target: { value: "24" } });
    expect(screen.getByRole("alert").textContent).toContain("глибина вийде 6 футів");
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Ширина мапи/), { target: { value: "80" } });
    expect((createButton() as HTMLButtonElement).disabled).toBe(false);
  });

  it("картинка не завантажилась: розмір вписує майстер, і сцена створюється", async () => {
    const { image } = await showForm();
    fireEvent.error(image);
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Глибина мапи/), { target: { value: "40" } });
    expect(screen.getByText("100 × 40 футів")).toBeTruthy();
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice.aspect).toBe(2.5);
  });

  it("кожен екран починається з заголовка у фокусі", async () => {
    const { loadImage } = await showForm();
    expect(document.activeElement?.textContent).toBe("3D із цієї сцени");
    loadImage();
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(document.activeElement?.textContent).toBe("3D-сцену створено");
  });

  it("мапа без сітки чекає на ширину й пояснює хибну", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ gridWidthFeet: null }));
    (await showForm()).loadImage();
    const width = screen.getByLabelText(/Ширина мапи/);
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(width, { target: { value: "3" } });
    expect(screen.getByRole("alert").textContent).toContain("Від 10");
    fireEvent.change(width, { target: { value: "62,5" } });
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice.widthFeet).toBe(62.5);
  });

  it("хибна висота не дає створити, навіть коли блок згорнуто — підпис каже чому", async () => {
    (await showForm()).loadImage();
    fireEvent.change(screen.getByLabelText(/Висота стін/), { target: { value: "90" } });
    expect(screen.getByText("Перевірте висоту й товщину")).toBeTruthy();
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("помилку сцени й картинки показує словами", async () => {
    mocks.describeFlat.mockResolvedValueOnce({ ok: false, error: "Сцени вже немає" });
    render(<FlatSceneToWorld sessionId={7} sceneId={3} onBack={onBack} onDone={onDone} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Сцени вже немає");
    fireEvent.click(screen.getByRole("button", { name: "Назад" }));
    expect(onBack).toHaveBeenCalled();
    cleanup();
    const { image } = await showForm();
    fireEvent.error(image);
    expect(screen.getByRole("alert").textContent).toContain("не завантажилась");
  });
});

describe("вхід із форми сцени", () => {
  const scene = { id: 3, name: "Зал", folder: "", hasMap: true, isWorld: false, isActive: true };
  const ENTRY = "Створити 3D із цієї сцени";
  const show = (patch: Partial<typeof scene>, canBuildWorlds = true) => render(<SceneFormDialog sessionId={7} scene={{ ...scene, ...patch }} folders={[]} canBuildWorlds={canBuildWorlds} open onOpenChange={onDone} />);

  it("є лише для сцени з мапою і лише для того, хто може будувати світи", async () => {
    show({});
    fireEvent.click(screen.getByRole("button", { name: ENTRY }));
    await screen.findByText("Що це за місце");
    for (const [patch, canBuild] of [[{ hasMap: false }, true], [{ hasMap: false, isWorld: true }, true], [{}, false]] as const) {
      cleanup();
      show(patch, canBuild);
      expect(screen.queryByRole("button", { name: ENTRY })).toBeNull();
    }
  });

  it("доки сцена створюється, вікно не закривається; потім — так", async () => {
    let finish = (_: unknown) => {};
    mocks.create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    show({});
    fireEvent.click(screen.getByRole("button", { name: ENTRY }));
    await screen.findByText("Що це за місце");
    const image = document.querySelector("form img")!;
    Object.defineProperties(image, { naturalWidth: { value: 2000 }, naturalHeight: { value: 1000 } });
    fireEvent.load(image);
    fireEvent.click(createButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(onDone).not.toHaveBeenCalled();
    finish({ ok: true, value: { id: 44, leftovers: [] } });
    await screen.findByText("3D-сцену створено");
    await waitFor(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
      expect(onDone).toHaveBeenCalledWith(false);
    });
  });

  it("«Назад» під час створення не закриває вікна й не виводить зі сторінки, скільки б разів його не тиснули", async () => {
    const goBack = async () => {
      window.history.back();
      await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    };
    let finish = (_: unknown) => {};
    mocks.create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    window.history.pushState({ page: "кімната" }, "");
    show({});
    fireEvent.click(screen.getByRole("button", { name: ENTRY }));
    await screen.findByText("Що це за місце");
    const image = document.querySelector("form img")!;
    Object.defineProperties(image, { naturalWidth: { value: 2000 }, naturalHeight: { value: 1000 } });
    fireEvent.load(image);
    fireEvent.click(createButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    for (let press = 0; press < 3; press += 1) {
      await goBack();
      expect(window.history.state.page).toBeUndefined();
    }
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => finish({ ok: true, value: { id: 44, ceilings: 0, leftovers: [] } }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(screen.getByText("3D-сцену створено")).toBeTruthy();
    await goBack();
    expect(onDone).toHaveBeenCalledWith(false);
    expect(window.history.state.page).toBe("кімната");
  });
});
