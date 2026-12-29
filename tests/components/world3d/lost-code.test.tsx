// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MESH_LOOK } from "@/components/games/world3d/assets/convert-mesh";
import { ModelStore } from "@/components/games/world3d/assets/model-loader";
import { openUpload } from "@/components/games/world3d/assets/prepare-upload";
import { insist } from "@/components/games/world3d/insist";
import { LookStage } from "@/components/games/world3d/workshop/LookStage";
import { createSharedUniforms } from "@/components/games/world3d/world-material";
import { offerReopening, offerReopeningOnce } from "@/lib/offline/offer-reopening";

const { tell, openGear, convertMesh } = vi.hoisted(() => ({ tell: vi.fn(), openGear: vi.fn(), convertMesh: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: tell } }));
vi.mock("@/components/games/world3d/actors/held-gear", () => ({ GearRack: { open: openGear } }));
vi.mock("@/components/games/world3d/assets/convert-mesh", async (load) => ({ ...(await load<object>()), convertMesh }));

const LOST = new Error("Failed to load chunk /_next/static/chunks/a.js from module 1");
const OFFLINE = new TypeError("Failed to fetch");
const reload = vi.fn();
const setOnline = (value: boolean) => Object.defineProperty(window.navigator, "onLine", { value, configurable: true });

beforeEach(() => {
  setOnline(true);
  vi.stubGlobal("location", { ...window.location, reload });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("повтор завантаження", () => {
  beforeEach(() => void vi.useFakeTimers());

  it("чотири спроби: одразу, через 5, 20 і 60 с; про застрягання каже раз, після другої", async () => {
    const started = Date.now();
    const [at, onStuck] = [[] as number[], vi.fn()];
    const work = vi.fn(async () => { at.push((Date.now() - started) / 1000); throw OFFLINE; });
    const outcome = expect(insist(work, new AbortController().signal, { onStuck })).rejects.toBe(OFFLINE);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onStuck).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(100_000);
    await outcome;
    expect(at).toEqual([0, 5, 25, 85]);
    expect(onStuck).toHaveBeenCalledOnce();
  });

  it("обірваний код не повторює, а каже про нього одразу", async () => {
    const [work, onCodeLost] = [vi.fn().mockRejectedValue(LOST), vi.fn()];
    await expect(insist(work, new AbortController().signal, { onCodeLost })).rejects.toBe(LOST);
    expect([work.mock.calls.length, onCodeLost.mock.calls.length]).toEqual([1, 1]);
  });

  it("після виходу мовчить і більше не пробує", async () => {
    const leaving = new AbortController();
    const [work, onCodeLost] = [vi.fn().mockRejectedValue(OFFLINE), vi.fn()];
    const outcome = expect(insist(work, leaving.signal, { onCodeLost })).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(1_000);
    leaving.abort();
    await vi.advanceTimersByTimeAsync(100_000);
    await outcome;
    expect(work).toHaveBeenCalledOnce();
    await expect(insist(async () => { throw LOST; }, leaving.signal, { onCodeLost })).rejects.toBe(LOST);
    expect(onCodeLost).not.toHaveBeenCalled();
  });

  it("зброя моделей: обірваний файл приходить із повтором, обірваний код доходить до кімнати", async () => {
    const [rack, onCodeLost] = [{ dispose: vi.fn() }, vi.fn()];
    openGear.mockRejectedValueOnce(OFFLINE).mockResolvedValueOnce(rack);
    const coming = new ModelStore(createSharedUniforms(), () => "", { onCodeLost }).openRack("high");
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await coming).toBe(rack);
    expect(onCodeLost).not.toHaveBeenCalled();
    openGear.mockRejectedValueOnce(LOST);
    await expect(new ModelStore(createSharedUniforms(), () => "", { onCodeLost }).openRack("high")).rejects.toBe(LOST);
    expect(onCodeLost).toHaveBeenCalledOnce();
  });
});

it("сторінку наново відкриває лише натискання, а без звʼязку вона лишається", () => {
  offerReopening("Порада");
  expect(reload).not.toHaveBeenCalled();
  const [text, { description, duration, action }] = tell.mock.calls[0];
  expect([text, description, duration, action.label]).toEqual(["Частина сайту не завантажилася.", "Порада", Infinity, "Відкрити наново"]);
  const press = { preventDefault: vi.fn() };
  setOnline(false);
  action.onClick(press);
  expect(reload).not.toHaveBeenCalled();
  expect(press.preventDefault).toHaveBeenCalledOnce();
  expect(tell).toHaveBeenLastCalledWith(expect.stringContaining("Немає звʼязку"), { id: "reopen-offline" });
  setOnline(true);
  action.onClick(press);
  expect(reload).toHaveBeenCalledOnce();
});

it("кімната пропонує це один раз", () => {
  offerReopeningOnce();
  offerReopeningOnce();
  expect(tell).toHaveBeenCalledOnce();
});

it.each([
  { lost: "моделі", missing: undefined, advice: "Замість деяких моделей — портрети й коробки. Грати можна далі, а сторінку відкрити наново, коли буде зручно." },
  { lost: "ефекти", missing: "Закляття без ефектів.", advice: "Закляття без ефектів. Грати можна далі, а сторінку відкрити наново, коли буде зручно." },
])("порада каже, чого бракує: $lost", async ({ missing, advice }) => {
  vi.resetModules();
  (await import("@/lib/offline/offer-reopening")).offerReopeningOnce(missing);
  expect(tell).toHaveBeenCalledExactlyOnceWith("Частина сайту не завантажилася.", expect.objectContaining({ description: advice }));
});

it("підготовка моделі відрізняє обірваний код від обірваного звʼязку", async () => {
  const pick = () => openUpload([new File(["solid"], "mini.stl")], DEFAULT_MESH_LOOK);
  convertMesh.mockRejectedValueOnce(LOST);
  expect(await pick()).toEqual({ ok: false, reason: expect.stringContaining("Відкрийте сторінку наново"), retry: "reopen" });
  convertMesh.mockRejectedValueOnce(OFFLINE);
  expect(await pick()).toEqual({ ok: false, reason: expect.stringContaining("спробуйте ще раз"), retry: "again" });
});

describe("перегляд у майстерні", () => {
  const views = { front: { label: "Спереду", shot: { height: 0.5, yaw: 0, pitch: 0, distance: 3 } } };
  const onViewer = () => undefined;
  const open = (show: () => Promise<unknown>) => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
    const openStudio = vi.fn(() => ({ show, resize() {}, setLight() {}, play() {}, render() {}, dispose() {} }));
    render(<LookStage look="вовк" name="Вовк" views={views} openStudio={openStudio} isBefore={false} onViewer={onViewer} />);
    return openStudio;
  };

  it("обірваний код: спершу зберегти, тоді відкрити наново", async () => {
    open(async () => { throw LOST; });
    expect((await screen.findByRole("alert")).textContent).toContain("Збережіть зміни");
    expect(screen.queryByRole("button", { name: "Спробувати ще раз" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Відкрити наново" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("обірваний файл: повтор на місці, без перезавантаження", async () => {
    const show = vi.fn().mockRejectedValueOnce(OFFLINE).mockResolvedValue(null);
    const openStudio = open(show);
    fireEvent.click(await screen.findByRole("button", { name: "Спробувати ще раз" }));
    await vi.waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect([openStudio.mock.calls.length, reload.mock.calls.length]).toEqual([2, 0]);
  });
});
