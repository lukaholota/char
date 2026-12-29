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
import { SceneToWorldButton } from "@/components/games/SceneToWorldButton";
import { PLACE_LOOKS } from "@/rules/world3d/flat-scene/places";
import type { GameSessionView } from "@/server/db/game-sessions";

const facts = (patch = {}) => ({ ok: true, value: { imageUrl: "/map.webp", place: "building", gridWidthFeet: 100, isHidden: false, isDaylit: false, hasLamps: true, ...patch } });
const buildSpots = (count: number) => Array.from({ length: count }, (_, index) => ({ x: index / count, y: 0.25 }));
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
  mocks.create.mockResolvedValue({ ok: true, value: { id: 44, ceilings: [], things: { models: 2, volumes: 0, flats: 1 }, todos: [], leftovers: ["Плани поверхів (3)"] } });
  mocks.open.mockResolvedValue({ ok: true, value: null });
});
afterEach(cleanup);

const NO_THINGS = { models: 0, volumes: 0, flats: 0 };

describe("екран «3D із цієї сцени»", () => {
  it("з типовими значеннями вистачає однієї кнопки, а після неї видно неперенесене й можна відкрити світ", async () => {
    const { loadImage } = await showForm();
    expect((createButton() as HTMLButtonElement).disabled).toBe(true);
    loadImage();
    expect(screen.getByText("100 × 50 футів")).toBeTruthy();
    fireEvent.click(createButton());
    expect(await screen.findByText("Плани поверхів (3)")).toBeTruthy();
    expect(screen.getByText("Перенесено предметів: 3. Стали моделями — 2, пласкими картинками — 1.")).toBeTruthy();
    const { height, thickness, material, ground } = PLACE_LOOKS.building;
    expect(mocks.create).toHaveBeenCalledWith(7, 3, { requestId: expect.any(String), choice: { place: "building", height, thickness, material, ground, widthFeet: null, aspect: 2, shownTo: "seen", hasCeiling: true, hasTorches: false } });
    expect(onDone).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Відкрити 3D" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(mocks.open).toHaveBeenCalledWith(7, 44);
  });

  it("інше місце дає свої стіни", async () => {
    (await showForm()).loadImage();
    fireEvent.click(screen.getByRole("button", { name: "Печера" }));
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice).toMatchObject({ place: "cave", material: "rock", thickness: PLACE_LOOKS.cave.thickness, shownTo: "seen" });
  });

  it("стелю й смолоскипи можна зняти; надворі стелі немає, а смолоскипи ввімкнені лише мапі без ламп", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ hasLamps: false }));
    (await showForm()).loadImage();
    fireEvent.click(screen.getByRole("switch", { name: "Стеля" }));
    fireEvent.click(screen.getByRole("switch", { name: /Смолоскипи/ }));
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice).toMatchObject({ hasCeiling: false, hasTorches: false });
    cleanup();
    mocks.describeFlat.mockResolvedValue(facts());
    await showForm();
    expect(screen.getByRole("switch", { name: /Смолоскипи/ }).getAttribute("aria-checked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Надворі" }));
    expect(screen.queryAllByRole("switch")).toEqual([]);
  });

  it("мапа без темряви: стеля й смолоскипи вимкнені, бо під небом її видно всю", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ isDaylit: true, hasLamps: false }));
    (await showForm()).loadImage();
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice).toMatchObject({ hasCeiling: false, hasTorches: false });
  });

  it.each([[1, "Стеля над 1 кімнатою."], [11, "Стеля над 11 кімнатами."], [23, "Стеля над 23 кімнатами."]])("після створення каже, над скількома кімнатами є стеля: %i", async (count, text) => {
    mocks.create.mockResolvedValue({ ok: true, value: { id: 44, ceilings: buildSpots(count), things: NO_THINGS, todos: [], leftovers: [] } });
    (await showForm()).loadImage();
    fireEvent.click(createButton());
    expect(await screen.findByText((shown) => shown.startsWith(text))).toBeTruthy();
  });

  it("номери стель видно на мапі; без картинки чи з однією стелею мапи немає", async () => {
    const createWith = async (count: number) => {
      cleanup();
      mocks.create.mockResolvedValue({ ok: true, value: { id: 44, ceilings: buildSpots(count), things: NO_THINGS, todos: [], leftovers: [] } });
      (await showForm()).loadImage();
      fireEvent.click(createButton());
      await screen.findByText("3D-сцену створено");
      return screen.queryByRole("img", { name: "Мапа з номерами кімнат" });
    };
    const map = (await createWith(4))!;
    expect(map.getAttribute("src")).toBe("/map.webp");
    expect([...map.parentElement!.querySelectorAll("span")].map(({ textContent, style }) => [textContent, style.left, style.top])).toEqual([["1", "0%", "25%"], ["2", "25%", "25%"], ["3", "50%", "25%"], ["4", "75%", "25%"]]);
    fireEvent.error(map);
    expect(screen.queryByText("Номери ті самі, що в назвах стель.")).toBeNull();
    expect(await createWith(1)).toBeNull();
  });

  it("темні кімнати — окремий блок порад, а не втрата; порожніх блоків немає", async () => {
    const lists = () => screen.queryAllByRole("region").map((region) => [region.querySelector("h4")!.textContent, ...[...region.querySelectorAll("li")].map(({ textContent }) => textContent)]);
    const create = async (value: object) => {
      cleanup();
      mocks.create.mockResolvedValue({ ok: true, value: { id: 44, ceilings: [], things: NO_THINGS, ...value } });
      (await showForm()).loadImage();
      fireEvent.click(createButton());
      await screen.findByText("3D-сцену створено");
      return lists();
    };
    expect(await create({ todos: ["Кімнати без світла: 2."], leftovers: ["Малюнки й написи (4)"] })).toEqual([["Варто доробити в редакторі", "Кімнати без світла: 2."], ["Не перейшло в 3D", "Малюнки й написи (4)"]]);
    expect(await create({ todos: ["Кімнати без світла: 2."], leftovers: [] })).toEqual([["Варто доробити в редакторі", "Кімнати без світла: 2."]]);
    expect(await create({ todos: [], leftovers: [] })).toEqual([]);
  });

  it("головні кнопки приклеєні до низу вікна, а решта прокручується", async () => {
    (await showForm()).loadImage();
    const isPinned = (button: HTMLElement) => button.closest(".sticky") !== null;
    expect([isPinned(createButton()), isPinned(screen.getByLabelText(/Висота стін/))]).toEqual([true, false]);
    fireEvent.click(createButton());
    expect(isPinned(await screen.findByRole("button", { name: "Відкрити 3D" }))).toBe(true);
  });

  it("мапа з туманом чи темрявою: гравці все одно бачать лише побачене героями, вибору немає", async () => {
    mocks.describeFlat.mockResolvedValue(facts({ isHidden: true }));
    (await showForm()).loadImage();
    expect(screen.queryByText("Картинка мапи на землі")).toBeNull();
    fireEvent.click(createButton());
    await screen.findByText("3D-сцену створено");
    expect(mocks.create.mock.calls[0][2].choice.shownTo).toBe("seen");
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
    finish({ ok: true, value: { id: 44, ceilings: [], things: NO_THINGS, todos: [], leftovers: [] } });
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
    await act(async () => finish({ ok: true, value: { id: 44, ceilings: [], things: NO_THINGS, todos: [], leftovers: [] } }));
    await act(() => new Promise((resolve) => setTimeout(resolve, 60)));
    expect(screen.getByText("3D-сцену створено")).toBeTruthy();
    await goBack();
    expect(onDone).toHaveBeenCalledWith(false);
    expect(window.history.state.page).toBe("кімната");
  });
});

describe("вхід поруч із назвою сцени", () => {
  const view = { id: 7, canBuildWorlds: true, viewedSceneId: 3, scenes: [{ id: 3, name: "Зал", folder: "", hasMap: true, isWorld: false, isActive: true }] } as unknown as GameSessionView;

  it("відкриває те саме вікно для відкритої сцени; доки 3D створюється, його не закрити", async () => {
    let finish = (_: unknown) => {};
    mocks.create.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<SceneToWorldButton view={view} />);
    fireEvent.click(screen.getByRole("button", { name: "Створити 3D із цієї сцени" }));
    await screen.findByText("Що це за місце");
    expect(mocks.describeFlat).toHaveBeenCalledWith(7, 3);
    expect(screen.queryByRole("button", { name: "Назад" })).toBeNull();
    const image = document.querySelector("form img")!;
    Object.defineProperties(image, { naturalWidth: { value: 2000 }, naturalHeight: { value: 1000 } });
    fireEvent.load(image);
    fireEvent.click(createButton());
    await waitFor(() => expect(mocks.create).toHaveBeenCalled());
    const pressEscape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    pressEscape();
    expect(screen.getByRole("dialog")).toBeTruthy();
    await act(async () => finish({ ok: true, value: { id: 44, ceilings: [], things: NO_THINGS, todos: [], leftovers: [] } }));
    await screen.findByText("3D-сцену створено");
    await waitFor(() => {
      pressEscape();
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});
