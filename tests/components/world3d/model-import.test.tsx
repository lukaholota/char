// @vitest-environment jsdom
import { existsSync } from "node:fs";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { LibraryRefusal } from "@/components/games/world3d/assets/library-client";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { ImportWizard, type WizardWay } from "@/components/games/world3d/workshop/import/ImportWizard";
import { useModelTrial } from "@/components/games/hero-workshop/model-trial";
import { ModelShelf } from "@/components/games/world3d/workshop/import/ModelShelf";
import { OwnModels } from "@/components/games/world3d/workshop/import/OwnModels";
import { EditorContext } from "@/components/games/world3d/editor/panels/use-editor";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import type { LibraryAsset } from "@/server/db/world-assets";

const { client, studio, FakeViewer, startStamp } = vi.hoisted(() => {
  const studio = { lose: (_: object) => {}, refusal: null as { ok: false; reason: string; retry?: "again" | "reopen" } | null };
  class FakeViewer {
    constructor(_host: unknown, options: { onPhase: (phase: string) => void; openStudio: (canvas: null, quality: string) => unknown }) { options.openStudio(null, "high"); queueMicrotask(() => options.onPhase("ready")); }
    show() {} aim() {} setLight() {} play() {} turn() {} zoom() {} dispose() {}
  }
  return { FakeViewer, studio, startStamp: vi.fn(), client: { readLibrary: vi.fn(), uploadModel: vi.fn(), changeModelActs: vi.fn(), removeModel: vi.fn(), uploadModelVersion: vi.fn(), changeModelDetails: vi.fn(), readModelSource: vi.fn(), readCampaignModels: vi.fn(), allowModel: vi.fn(), forbidModel: vi.fn() } };
});
const REPORT = { triangles: 1200, materials: 1, textures: 0, bones: 0, sizeMm: [1000, 2000, 1000], isRigged: false, notes: [], rig: null, clips: [], acts: null, morphs: [] };
vi.mock("@/components/games/world3d/workshop/look-viewer", async (load) => ({ ...(await load<object>()), LookViewer: FakeViewer }));
vi.mock("@/components/games/world3d/workshop/import/model-studio", () => ({ ModelStudio: function ModelStudio(_: null, __: string, onMissing: (asset: object) => void) { studio.lose = onMissing; } }));
vi.mock("@/components/games/world3d/assets/library-client", async (load) => ({ ...(await load<object>()), ...client }));
vi.mock("@/components/games/world3d/editor/editor-actions", () => ({ startStamp }));
vi.mock("@/components/games/world3d/assets/draw-thumbnail", () => ({ drawThumbnail: async () => null }));
vi.mock("@/components/games/world3d/assets/prepare-upload", () => ({
  openUpload: async ([file]: File[]) => studio.refusal ?? (file.name.endsWith(".glb") ? { ok: true, bytes: new Uint8Array(4) } : { ok: false, reason: "Цей файл не відкрити." }),
  checkUpload: () => ({ ok: true, report: REPORT, phone: { verdict: "easy" } }),
}));

const TOWER = { assetId: 7, version: 1, name: "Вежа", author: "Я", sourceUrl: null, license: "own", purpose: "prop", report: REPORT, hasThumbnail: false, storedBytes: 10, createdAt: "", campaigns: [] } as unknown as LibraryAsset;
const DRAGON = { ...TOWER, assetId: 8, name: "Дракон", purpose: "creature", report: { ...REPORT, rig: "file", clips: [{ name: "Idle", seconds: 1 }, { name: "Bite", seconds: 1 }], acts: { idle: "Idle", walk: null, attack: null, cast: null } } } as unknown as LibraryAsset;

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  client.readLibrary.mockResolvedValue({ assets: [TOWER, DRAGON], canImport: true });
  client.uploadModel.mockResolvedValue({ assetId: 7, version: 1 });
  client.changeModelActs.mockResolvedValue({ ok: true });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

const openWizard = (way: WizardWay = { kind: "new", model: null }) => {
  const props = { use: { label: "Поставити на сцену", purposes: ["prop", "creature"] as const, run: vi.fn() }, way, onSaved: vi.fn(), onUse: vi.fn(), onLate: vi.fn(), onUnsaved: vi.fn(), onClose: vi.fn() };
  render(<Dialog open><DialogContent aria-describedby={undefined}><ImportWizard {...props} /></DialogContent></Dialog>);
  return props;
};
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const isDisabled = (name: string) => (screen.getByRole("button", { name }) as HTMLButtonElement).disabled;
const pickFile = async (name: string) => {
  fireEvent.change(document.querySelector("input[type=file]")!, { target: { files: [new File(["x"], name)] } });
  await screen.findByText(name);
};
const passToRights = async () => {
  await pickFile("vezha.glb");
  await waitFor(() => expect(isDisabled("Далі")).toBe(false));
  press("Далі");
  press("Далі");
  const author = screen.getByLabelText("Автор моделі");
  fireEvent.change(author, { target: { value: "Я" } });
};

const BOX_NOTE = /суцільна коробка завбільшки з блакитну рамку.*не пройти й крізь неї не видно.*і для ходи, і для погляду/;
it("про суцільну коробку сказано і на кроці розміру, і в готовій речі, а для істоти — ні", async () => {
  openWizard();
  await pickFile("vezha.glb");
  await waitFor(() => expect(isDisabled("Далі")).toBe(false));
  press("Далі");
  expect(screen.getByText(BOX_NOTE)).toBeTruthy();
  cleanup();
  openWizard({ kind: "view", model: TOWER });
  expect(screen.getByText(BOX_NOTE)).toBeTruthy();
  cleanup();
  openWizard({ kind: "view", model: DRAGON });
  expect(screen.getByText("Що в моделі")).toBeTruthy();
  expect(screen.queryByText(BOX_NOTE)).toBeNull();
});

it("без підтвердження прав модель не завантажити, а після завантаження її одразу можна поставити", async () => {
  const { onSaved, onUse } = openWizard();
  expect(isDisabled("Далі")).toBe(true);
  await passToRights();
  expect(isDisabled("Завантажити модель")).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  press("Завантажити модель");
  fireEvent.click(await screen.findByRole("button", { name: "Поставити на сцену" }));
  expect(client.uploadModel.mock.calls[0][1]).toMatchObject({ purpose: "prop", details: { name: "vezha", author: "Я", license: "own" } });
  expect(onSaved).toHaveBeenCalledOnce();
  expect(onUse).toHaveBeenCalledWith(TOWER);
});

it.each([
  ["busy", "Зараз обробляємо інші моделі. Спробуйте за хвилину."],
  ["too_long", "Обробка не вклалася у відведений час. Спробуйте ще раз; якщо повториться, спростіть сітку або зменште текстури."],
  ["broken", "Обробка моделей на сервері зараз не працює. Річ не у вашому файлі — спробуйте пізніше."],
])("відмова (%s) показує пояснення сервера, а повтор шле той самий файл із тими самими налаштуваннями", async (code, text) => {
  client.uploadModel.mockRejectedValueOnce(new LibraryRefusal(503, code, text));
  openWizard();
  await passToRights();
  fireEvent.click(screen.getByRole("checkbox"));
  press("Завантажити модель");
  expect((await screen.findByRole("alert")).textContent).toBe(text);
  expect((screen.getByLabelText("Автор моделі") as HTMLInputElement).value).toBe("Я");
  press("Завантажити модель");
  await screen.findByRole("button", { name: "Поставити на сцену" });
  const [[, first], [, second]] = client.uploadModel.mock.calls;
  expect(client.uploadModel.mock.calls[1][0]).toBe(client.uploadModel.mock.calls[0][0]);
  expect(second).toEqual(first);
});

it("негодящий файл пояснює причину, а FBX — шлях через Blender", async () => {
  openWizard();
  await pickFile("bad.stl");
  expect((await screen.findByRole("alert")).textContent).toBe("Цей файл не відкрити.");
  await pickFile("dragon.fbx");
  expect(document.querySelector("details")!.open).toBe(true);
  expect(isDisabled("Далі")).toBe(true);
  const samples = screen.getAllByRole<HTMLAnchorElement>("link", { name: /Завантажити зразок/ });
  expect(samples.map((link) => [link.getAttribute("href"), link.hasAttribute("download")])).toEqual([["/world3d/samples/holota-figure.blend", true], ["/world3d/samples/holota-figure.fbx", true]]);
  for (const { pathname } of samples) expect(existsSync(`public${pathname}`)).toBe(true);
  expect(screen.getByText(/CC0/)).toBeTruthy();
});

it("невдале призначення руху повертає той, що на сервері", async () => {
  openWizard({ kind: "view", model: DRAGON });
  const pick = () => screen.getByLabelText("Бʼє") as HTMLSelectElement;
  fireEvent.change(pick(), { target: { value: "Bite" } });
  await waitFor(() => expect(client.changeModelActs).toHaveBeenCalledWith(8, { idle: "Idle", walk: null, attack: "Bite", cast: null }));
  client.changeModelActs.mockRejectedValue(new LibraryRefusal(0, "offline", "Немає звʼязку"));
  fireEvent.change(pick(), { target: { value: "Idle" } });
  expect(pick().value).toBe("Idle");
  await waitFor(() => expect(pick().value).toBe("Bite"));
});

it("приміряти в кімнаті кличуть лише там, де світ відкрито", async () => {
  openWizard({ kind: "view", model: DRAGON });
  expect(screen.queryByRole("button", { name: "Показати в кімнаті" })).toBeNull();
  act(() => useModelTrial.setState({ isRoomOpen: true }));
  press("Показати в кімнаті");
  await waitFor(() => expect(useModelTrial.getState().trial).toMatchObject({ asset: { assetId: 8, version: 1, acts: { idle: "Idle" } }, isLiving: true, hasHands: false }));
  act(() => useModelTrial.setState({ isRoomOpen: false, trial: null }));
});

it("полиця показує лише придатні моделі й не дає поставити ту саму вдруге", async () => {
  const run = vi.fn();
  render(<ModelShelf use={{ label: "Дати істоті", purposes: ["creature"], run }} />);
  fireEvent.click(await screen.findByRole("button", { name: "Дати істоті: Дракон" }));
  await waitFor(() => expect(run).toHaveBeenCalledWith(DRAGON));
  expect(screen.queryByText("Вежа")).toBeNull();
  cleanup();
  render(<ModelShelf use={{ label: "Дати істоті", purposes: ["creature"], run }} usedId={8} />);
  await screen.findByText("Зараз на полі");
  expect(isDisabled("Дати істоті: Дракон")).toBe(true);
});

it("файлів моделі вже немає: полиця показує знак замість зламаної картинки, а перегляд пояснює, що робити", async () => {
  client.readLibrary.mockResolvedValue({ assets: [{ ...DRAGON, hasThumbnail: true }], canImport: true });
  const shelf = render(<ModelShelf use={{ label: "Дати істоті", purposes: ["creature"], run: vi.fn() }} />);
  await screen.findByText("Дракон");
  fireEvent.error(shelf.container.querySelector("img")!);
  expect([shelf.container.querySelector("img"), shelf.container.querySelector(".lucide-box")]).toEqual([null, expect.any(SVGElement)]);
  cleanup();
  openWizard({ kind: "view", model: DRAGON });
  act(() => studio.lose({ assetId: 8, version: 1 }));
  expect(screen.getByRole("alert").textContent).toContain("«Замінити файл»");
});

it("бібліотека не відповіла — видно причину й повтор", async () => {
  client.readLibrary.mockRejectedValueOnce(new LibraryRefusal(0, "offline", "Немає звʼязку"));
  render(<ModelShelf use={{ label: "Дати істоті", purposes: ["creature"], run: vi.fn() }} />);
  expect((await screen.findByRole("alert")).textContent).toBe("Немає звʼязку");
  press("Спробувати ще раз");
  await screen.findByText("Дракон");
});

const NEXT = { ...TOWER, version: 2 } as LibraryAsset;

it("заміна файла лишає назву, питає права знову й зберігає версію 2", async () => {
  client.uploadModelVersion.mockResolvedValue({ assetId: 7, version: 2 });
  const { onSaved } = openWizard({ kind: "replace", model: TOWER });
  expect(screen.getByText(/Це буде версія 2\. Речі на сценах лишаться на своїй версії/)).toBeTruthy();
  await pickFile("nova.glb");
  await waitFor(() => expect(isDisabled("Далі")).toBe(false));
  press("Далі");
  press("Далі");
  expect((screen.getByLabelText("Назва в бібліотеці") as HTMLInputElement).value).toBe("Вежа");
  expect(isDisabled("Зберегти версію 2")).toBe(true);
  fireEvent.click(screen.getByRole("checkbox"));
  client.readLibrary.mockResolvedValue({ assets: [NEXT], canImport: true });
  press("Зберегти версію 2");
  await screen.findByText("Версія 2 у вашій бібліотеці");
  expect(client.uploadModelVersion.mock.calls[0].slice(0, 2)).toEqual([7, new Uint8Array(4)]);
  expect(client.uploadModel).not.toHaveBeenCalled();
  expect(onSaved).toHaveBeenCalledOnce();
});

it("«Обробити знову» не тягне файл на пристрій", async () => {
  client.uploadModelVersion.mockResolvedValue({ assetId: 7, version: 2 });
  openWizard({ kind: "again", model: TOWER });
  press("Зберегти версію 2");
  await waitFor(() => expect(client.uploadModelVersion).toHaveBeenCalled());
  expect(client.uploadModelVersion.mock.calls[0][1]).toBeNull();
  expect(client.readModelSource).not.toHaveBeenCalled();
  await screen.findByText("Готово");
});

it("новий розмір: вихідний файл із сервера, а без змін зберігати нічого", async () => {
  client.readModelSource.mockResolvedValue(new Uint8Array(4));
  client.uploadModelVersion.mockResolvedValue({ assetId: 7, version: 2 });
  const { onUnsaved } = openWizard({ kind: "refit", model: { ...TOWER, report: { ...TOWER.report, processing: 99 } } as LibraryAsset });
  await screen.findByText("Що в моделі");
  expect(isDisabled("Зберегти версію 2")).toBe(true);
  expect(onUnsaved).not.toHaveBeenCalledWith(expect.any(String));
  press("Людина, 1,8 м");
  expect(onUnsaved).toHaveBeenLastCalledWith("Файл і налаштування доведеться вибрати знову.");
  press("Зберегти версію 2");
  await waitFor(() => expect(client.uploadModelVersion.mock.calls[0]?.[2]).toMatchObject({ fit: { heightMm: 1800 } }));
  expect(client.uploadModelVersion.mock.calls[0][1]).toBeNull();
});

it("зниклий вихідний файл пояснено замість порожнього вікна", async () => {
  client.readModelSource.mockRejectedValue(new LibraryRefusal(404, "no_source", "Вихідного файла вже немає."));
  openWizard({ kind: "refit", model: TOWER });
  expect((await screen.findByRole("alert")).textContent).toBe("Вихідного файла вже немає.");
});

it("назва, права й джерело міняються без нової версії", async () => {
  client.changeModelDetails.mockResolvedValue({ ok: true });
  const { onClose, onSaved } = openWizard({ kind: "details", model: TOWER });
  expect(isDisabled("Зберегти")).toBe(true);
  fireEvent.change(screen.getByLabelText("Назва в бібліотеці"), { target: { value: "Вартова вежа" } });
  press("Зберегти");
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(client.changeModelDetails).toHaveBeenCalledWith(7, { name: "Вартова вежа", author: "Я", sourceUrl: null, license: "own" });
  expect(onSaved).toHaveBeenCalledOnce();
});

const cancelUpload = async (after: LibraryAsset[], { before = [DRAGON], known = null as LibraryAsset | null } = {}) => {
  const post = known ? client.uploadModelVersion : client.uploadModel;
  post.mockImplementation((...args: unknown[]) => new Promise((_done, fail) => (args.at(-1) as { signal: AbortSignal }).signal.addEventListener("abort", () => fail(new Error("aborted")))));
  client.readLibrary.mockResolvedValue({ assets: before, canImport: true });
  const { onSaved } = openWizard(known ? { kind: "replace", model: known } : { kind: "new", model: null });
  await passToRights();
  fireEvent.click(screen.getByRole("checkbox"));
  press(known ? `Зберегти версію ${known.version + 1}` : "Завантажити модель");
  await waitFor(() => expect(post).toHaveBeenCalled());
  client.readLibrary.mockResolvedValue({ assets: after, canImport: true });
  press("Скасувати");
  expect(screen.queryByRole("button", { name: "Скасувати" })).toBeNull();
  return onSaved;
};
const UNTOUCHED = "Завантаження скасовано: у бібліотеці нічого не змінилося.";

it("скасування встигло: сказано, що нічого не змінилося, а введене на місці", async () => {
  await cancelUpload([DRAGON]);
  await screen.findByText(UNTOUCHED, {}, { timeout: 3000 });
  expect(isDisabled("Завантажити модель")).toBe(false);
});

it("скасування спізнилося: модель показано разом із поясненням", async () => {
  await cancelUpload([DRAGON, TOWER]);
  await screen.findByText(/Скасувати не встигли: модель уже збережено/, {}, { timeout: 3000 });
  expect(screen.getByText("Версія 1 у вашій бібліотеці")).toBeTruthy();
});

it.each([
  ["новий файл моделі змінив лише підписи", { ...TOWER, author: "Ткач" }, TOWER, /У моделі вже змінено: автора\.$/],
  ["новий файл додав версію", { ...TOWER, version: 2 }, TOWER, /версію 2 уже збережено\.$/],
  ["новий файл додав версію й нового автора", { ...TOWER, version: 2, author: "Ткач" }, TOWER, /версію 2 уже збережено\. Разом із нею змінено: автора\.$/],
  ["той самий файл як нова модель додав версію", { ...TOWER, version: 2 }, null, /уже був у вашій бібліотеці як «Вежа», тож збережено його версію 2/],
])("скасування спізнилося: %s", async (_name, after, known, text) => {
  const onSaved = await cancelUpload([DRAGON, after], { before: [DRAGON, TOWER], known });
  await screen.findByText(text, {}, { timeout: 3000 });
  expect(onSaved).toHaveBeenCalled();
});

it("чужа зміна з іншої вкладки не видається за спізніле збереження", async () => {
  await cancelUpload([{ ...DRAGON, name: "Змій" }, TOWER], { before: [DRAGON, TOWER], known: TOWER });
  await screen.findByText(UNTOUCHED, {}, { timeout: 3000 });
});

it("бібліотека не відповіла після скасування: не обіцяємо, що нічого не збережено", async () => {
  await cancelUpload([DRAGON]);
  client.readLibrary.mockRejectedValue(new LibraryRefusal(0, "offline", "Немає звʼязку"));
  await screen.findByText(/сервер не відповів, чи встигла модель зберегтися/, {}, { timeout: 3000 });
  expect(screen.queryByText(UNTOUCHED)).toBeNull();
});

it.each([
  ["той самий файл удруге", { knownAs: "Вежа", isRepeat: true }, /уже є у вашій бібліотеці як «Вежа», тож другої копії немає/],
  ["той самий файл після кращої обробки", { knownAs: "Вежа", version: 2 }, /уже був у вашій бібліотеці як «Вежа», тож збережено його версію 2/],
  ["втрачені файли повернулися", { knownAs: "Вежа", isRepeat: true, isRestored: true }, /були втрачені; тепер вони знову на місці.*«Вежа»/],
  ["справді нова модель", {}, null],
])("%s: сказано рівно те, що зробив сервер", async (_name, reply, text) => {
  client.uploadModel.mockResolvedValue({ assetId: 7, version: 1, ...reply });
  openWizard();
  await passToRights();
  fireEvent.click(screen.getByRole("checkbox"));
  press("Завантажити модель");
  await screen.findByRole("button", { name: "Поставити на сцену" });
  if (text) expect(screen.getByText(text).textContent).toContain("Назва й права лишилися, як були");
  else expect(screen.queryByText(/у вашій бібліотеці як/)).toBeNull();
});

it("поставлену давнішу версію полиця пропонує оновити", async () => {
  const run = vi.fn();
  client.readLibrary.mockResolvedValue({ assets: [{ ...DRAGON, version: 3 }], canImport: true });
  render(<ModelShelf use={{ label: "Дати істоті", purposes: ["creature"], run }} usedId={8} usedVersion={2} />);
  fireEvent.click(await screen.findByRole("button", { name: "Оновити до версії 3: Дракон" }));
  await waitFor(() => expect(run).toHaveBeenCalledOnce());
});

it("майстер із вибраним файлом закривається лише після «Закрити»", async () => {
  render(<><ModelShelf use={{ label: "Дати істоті", purposes: ["creature"], run: vi.fn() }} /><ConfirmDialogHost /></>);
  await screen.findByText("Дракон");
  press("Завантажити модель");
  await screen.findByText("Вибрати файл моделі");
  await pickFile("vezha.glb");
  fireEvent.keyDown(document.activeElement!, { key: "Escape" });
  const question = await screen.findByRole("dialog", { name: "Закрити без збереження?" });
  fireEvent.click(within(question).getByRole("button", { name: "Продовжити" }));
  await waitFor(() => expect(screen.queryByText("Закрити без збереження?")).toBeNull());
  expect(screen.getByText("vezha.glb")).toBeTruthy();
});

it("підготовка файла обірвалася: повтор читає той самий файл, а обірваний код відкриває сторінку наново", async () => {
  const reload = vi.fn();
  vi.stubGlobal("location", { ...window.location, reload });
  openWizard();
  try {
    studio.refusal = { ok: false, reason: "Перевірте зʼєднання.", retry: "again" };
    await pickFile("vezha.glb");
    await screen.findByText("Перевірте зʼєднання.");
    studio.refusal = null;
    press("Спробувати ще раз");
    await waitFor(() => expect(isDisabled("Далі")).toBe(false));
    expect(screen.queryByRole("button", { name: "Спробувати ще раз" })).toBeNull();
    expect(reload).not.toHaveBeenCalled();
    studio.refusal = { ok: false, reason: "Частина сайту не завантажилася.", retry: "reopen" };
    await pickFile("dim.glb");
    fireEvent.click(await screen.findByRole("button", { name: "Відкрити наново" }));
    expect(reload).toHaveBeenCalledOnce();
  } finally {
    studio.refusal = null;
  }
});

const openActs = async (name: string) => fireEvent.keyDown(await screen.findByRole("button", { name: `Дії з «${name}»` }), { key: "Enter" });
const pickAct = async (name: string) => fireEvent.click(await screen.findByRole("menuitem", { name }));

it("гравець у кімнаті дозволяє майстрові модель і забирає дозвіл; поза кімнатою такої дії немає", async () => {
  render(<ModelShelf use={{ label: "Показувати на полі", purposes: ["creature"], run: vi.fn() }} />);
  await openActs("Дракон");
  await screen.findByRole("menuitem", { name: "Видалити" });
  expect(screen.queryByRole("menuitem", { name: "Дозволити майстрові" })).toBeNull();
  cleanup();
  useModelTrial.setState({ playerRoomId: 5 });
  try {
    render(<ModelShelf use={{ label: "Показувати на полі", purposes: ["creature"], run: vi.fn() }} />);
    client.readLibrary.mockResolvedValue({ assets: [{ ...DRAGON, campaigns: [{ sessionId: 5, name: "Млин" }] }], canImport: true });
    await openActs("Дракон");
    await pickAct("Дозволити майстрові");
    await waitFor(() => expect(client.allowModel).toHaveBeenCalledWith(5, 8));
    await waitFor(() => expect(client.readLibrary).toHaveBeenCalledTimes(3));
    await openActs("Дракон");
    await pickAct("Забрати дозвіл у майстра");
    await waitFor(() => expect(client.forbidModel).toHaveBeenCalledWith(5, 8));
  } finally {
    useModelTrial.setState({ playerRoomId: null });
  }
});

it("майстер бачить моделі гравців, ставить їх і забирає дозвіл лише після підтвердження", async () => {
  client.readCampaignModels.mockResolvedValueOnce([{ ...DRAGON, isMine: false }, { ...TOWER, isMine: true }]).mockResolvedValue([]);
  const editor = { session: { context: { world: { sessionId: 5, sceneId: 6 } } }, notify: vi.fn() } as unknown as WorldEditor;
  render(<EditorContext.Provider value={editor}><OwnModels /><ConfirmDialogHost /></EditorContext.Provider>);
  const shared = within(await screen.findByRole("region", { name: "Моделі гравців" }));
  expect(shared.queryByText("Вежа")).toBeNull();
  fireEvent.click(shared.getByRole("button", { name: /^Дракон/ }));
  await waitFor(() => expect(startStamp).toHaveBeenCalledWith(editor, [expect.objectContaining({ kind: "asset", assetId: 8, version: 1 })], "«Дракон»"));
  const forbid = "Забрати дозвіл на «Дракон»";
  await waitFor(() => expect((shared.getByRole("button", { name: forbid }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(shared.getByRole("button", { name: forbid }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: `${forbid}?` })).getByRole("button", { name: "Скасувати" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(client.forbidModel).not.toHaveBeenCalled();
  fireEvent.click(shared.getByRole("button", { name: forbid }));
  const question = within(await screen.findByRole("dialog", { name: `${forbid}?` }));
  fireEvent.click(question.getByRole("button", { name: "Забрати" }));
  await waitFor(() => expect(client.forbidModel).toHaveBeenCalledWith(5, 8));
  await waitFor(() => expect(screen.queryByRole("region", { name: "Моделі гравців" })).toBeNull());
});
