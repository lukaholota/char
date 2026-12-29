// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import type { FlatScene, FlatSource } from "@/rules/world3d/flat-scene/scene";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { buildChoice, buildInn } from "../rules/world3d/flat-scene/helpers";
import { placeThing } from "../rules/world3d/flat-scene/things";
import { DraftServer, press, prepareEditorBench } from "./world-editor-bench";

const mocks = vi.hoisted(() => ({ pull: vi.fn() }));
vi.mock("@/lib/actions/game-sessions", () => ({ pullFlatSceneAction: mocks.pull }));

const bench = prepareEditorBench();
const choice = buildChoice("building");
const table = () => placeThing("table-square-wood-ashen-a1", 0.3, 0.4);
const barrel = () => placeThing("barrel-metal-black-a1", 0.7, 0.6);
const convert = (scene: FlatScene) => convertFlatScene(scene, choice)!;
const made = convert(buildInn({ objects: [table()] }));
const source: FlatSource = { scene: 1, choice, picture: "games/1/map/a", size: made.size, taken: made.taken };

function answerWith(scene: FlatScene, changedPictureUrl: string | null = null) {
  const { world, size, taken } = convert(scene);
  mocks.pull.mockResolvedValue({ ok: true, value: { nodes: world.nodes, size, taken, changedPictureUrl } });
}

async function openSettings(settings: object = { ...made.world.settings, source }, nodes = made.world.nodes) {
  bench.server = new DraftServer({ settings: settings as never, nodes });
  const editor = await bench.openEditor();
  act(() => editor.store.setState({ panel: "world" }));
  return editor;
}
const pull = () => press("Підтягнути зміни з 2D");

afterEach(() => mocks.pull.mockReset());

describe("зміни з 2D у налаштуваннях світу", () => {
  it("порожній світ мовчить", async () => {
    await openSettings(buildWorldFromTemplate("empty").settings, []);
    expect(screen.queryByText("Зміни з 2D")).toBeNull();
  });

  it("сцена з картинкою, але без звʼязку, кнопки не показує", async () => {
    await openSettings(made.world.settings);
    expect(screen.getByText(/звʼязку з 2D немає/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Підтягнути зміни з 2D" })).toBeNull();
  });

  it("нове додається після «Застосувати», а одне «Скасувати» повертає вузли й памʼять", async () => {
    answerWith(buildInn({ objects: [table(), barrel()] }));
    const editor = await openSettings();
    pull();
    expect(await screen.findByText("Нове з 2D: 1")).toBeTruthy();
    expect(mocks.pull).toHaveBeenCalledWith(1, 2);
    press("Застосувати");
    expect(screen.getByText(/Зміни перенесено/)).toBeTruthy();
    expect(editor.document.nodes.length).toBe(made.world.nodes.length + 1);
    expect(editor.document.settings.source!.taken.length).toBe(source.taken.length + 1);
    act(() => void editor.undo());
    expect(editor.document.nodes.length).toBe(made.world.nodes.length);
    expect(editor.document.settings.source).toEqual(source);
  });

  it("прибране в 2D: «Усі мої» лишає, «Усі з 2D» прибирає", async () => {
    answerWith(buildInn({ objects: [] }));
    const editor = await openSettings();
    pull();
    expect(await screen.findByText("Виберіть самі: 1")).toBeTruthy();
    fireEvent.click(screen.getByText("У 2D цього вже немає"));
    press("Усі мої");
    expect(screen.getByRole("button", { name: "Лишити" }).getAttribute("aria-pressed")).toBe("true");
    press("Прибрати");
    press("Усі з 2D");
    press("Застосувати");
    expect(editor.document.nodes.length).toBe(made.world.nodes.length - 1);
  });

  it("без змін каже про це й про замінену картинку, «Добре» повертає кнопку", async () => {
    vi.stubGlobal("Image", class { naturalWidth = choice.aspect * 100; naturalHeight = 100; onload = () => {}; set src(_: string) { queueMicrotask(() => this.onload()); } });
    answerWith(buildInn({ objects: [table()] }), "/new.webp");
    await openSettings();
    pull();
    expect(await screen.findByText("У 2D нічого нового.")).toBeTruthy();
    expect(screen.getByText(/Картинку мапи в 2D замінено/)).toBeTruthy();
    press("Добре");
    expect(screen.getByRole("button", { name: "Підтягнути зміни з 2D" })).toBeTruthy();
  });

  it("інша форма мапи, відмова сервера й обрив звʼязку лишають кнопку й пояснюють", async () => {
    vi.stubGlobal("Image", class { naturalWidth = choice.aspect * 200; naturalHeight = 100; onload = () => {}; set src(_: string) { queueMicrotask(() => this.onload()); } });
    vi.spyOn(console, "error").mockImplementation(() => {});
    answerWith(buildInn({ objects: [table()] }), "/wide.webp");
    await openSettings();
    for (const [prepare, text] of [
      [() => {}, "Мапа в 2D іншої форми. Створіть нову 3D-сцену"],
      [() => mocks.pull.mockResolvedValue({ ok: false, error: "2D-сцени, з якої створено цю, вже немає" }), "2D-сцени, з якої створено цю, вже немає"],
      [() => mocks.pull.mockRejectedValue(new Error("мережа")), "Не вдалося прочитати 2D-сцену — спробуйте ще раз"],
    ] as const) {
      prepare();
      pull();
      await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(text));
    }
  });
});
