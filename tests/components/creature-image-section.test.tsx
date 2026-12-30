// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapCreatureView } from "@/rules/game-map-creatures";
import { NO_TOKEN_IMAGES, type TokenImages } from "@/rules/token-images";
import type { GameSessionMemberView } from "@/server/db/game-sessions";

const mocks = vi.hoisted(() => ({
  listImages: vi.fn(),
  uploadImage: vi.fn(),
  setImages: vi.fn(),
  setHeroImages: vi.fn(),
  deleteImage: vi.fn(),
  refresh: vi.fn(),
  confirm: vi.fn(),
  toastError: vi.fn(),
  uploadToLibrary: vi.fn(),
}));

vi.mock("@/lib/actions/game-token-images", () => ({
  listTokenImagesAction: mocks.listImages,
  uploadTokenImageAction: mocks.uploadImage,
  setCreatureTokenImagesAction: mocks.setImages,
  setHeroTokenImagesAction: mocks.setHeroImages,
  deleteTokenImageAction: mocks.deleteImage,
}));
vi.mock("@/lib/actions/game-image-library", () => ({ listImageLibraryAction: vi.fn(), createImageFolderAction: vi.fn(), moveLibraryImageAction: vi.fn(), uploadImageToLibraryAction: mocks.uploadToLibrary }));
vi.mock("@/lib/components/portrait/resize-image", () => ({ captureVideoStillForUpload: async () => new Blob(["кадр"], { type: "image/webp" }), shrinkObjectImageForUpload: async (file: Blob) => file }));
vi.mock("@/lib/actions/game-sessions", () => ({ setRoomHeroCutoutAction: vi.fn() }));
vi.mock("@/components/games/use-room-hero-sheet", () => ({ useRoomHeroSheetOpener: () => vi.fn() }));
vi.mock("@/components/games/use-token-conditions", () => ({ useShownConditions: vi.fn(), useTokenConditionChanges: vi.fn() }));
vi.mock("@/components/no-ai/NoAiModeProvider", () => ({ useModeRouter: () => ({ refresh: mocks.refresh }), useNoAiMode: () => ({ enabled: false }) }));
vi.mock("@/components/ui/confirm-dialog", () => ({ askToConfirm: mocks.confirm }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));
vi.mock("@/lib/components/portrait/ImageCropDialog", () => ({
  ImageCropDialog: ({ file, onCropped }: { file: File | null; onCropped: (blob: Blob) => void }) => (file ? <button onClick={() => onCropped(new Blob(["обрізано"]))}>Обрізати</button> : null),
}));

const { CreatureImageSection } = await import("@/components/games/CreatureImageSection");
const { HeroTokenLook } = await import("@/components/games/HeroConditionsDialog");

const set = (overrides: Partial<TokenImages> = {}): TokenImages => ({ ...NO_TOKEN_IMAGES, ...overrides });

let imageIndex = 0;

function buildCreature(overrides: Partial<MapCreatureView> = {}): MapCreatureView {
  imageIndex += 1;
  return { id: 7, creatureKey: "dragon", ruleset: "RULES_2014", label: "Дракон", statblockName: null, customName: null, badge: null, borderColor: null, imageUrl: `/images/creatures/2014/section-${imageIndex}.webp`, isRoundImage: false, customImageKey: null, tokenSize: "medium", isCutout: false, token: null, tokenTransform: { rotation: 0, scale: 100 }, hitPoints: null, isDown: false, conditions: { conditions: [], exhaustionLevel: 0 }, ...overrides };
}

const renderSection = (creature = buildCreature()) => render(<CreatureImageSection sessionId={3} creature={creature} cutout={{ value: false, onChange: vi.fn() }} />);
const openPicker = () => fireEvent.click(screen.getByRole("button", { name: "Токени й портрет" }));

function stubCanvasAlpha(alpha: number) {
  const data = new Uint8ClampedArray(32 * 32 * 4).map((_, index) => (index % 4 === 3 ? alpha : 0));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn(), getImageData: () => ({ data }) } as unknown as CanvasRenderingContext2D);
}

async function loadPreview(container: HTMLElement) {
  await act(async () => {
    fireEvent.load(container.querySelector("img") as HTMLImageElement);
    await new Promise((resolve) => setTimeout(resolve));
  });
}

describe("токени й портрет істоти", () => {
  beforeEach(() => {
    mocks.listImages.mockResolvedValue({ ok: true, value: [] });
    mocks.setImages.mockResolvedValue({ ok: true, value: null });
    mocks.setHeroImages.mockResolvedValue({ ok: true, value: null });
    mocks.deleteImage.mockResolvedValue({ ok: true, value: null });
    mocks.confirm.mockResolvedValue(true);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("кнопка є в будь-якої істоти, навіть без картинки, а бібліотека вантажиться лише на вимогу", () => {
    renderSection(buildCreature({ imageUrl: null }));
    expect(screen.getByRole("button", { name: "Токени й портрет" })).toBeTruthy();
    expect(mocks.listImages).not.toHaveBeenCalled();
  });

  it("порожня бібліотека підказує, що робити, а нове зображення ставиться істоті одразу", async () => {
    mocks.uploadImage.mockResolvedValue({ ok: true, value: "token-images/1/new" });
    const { container } = renderSection();
    openPicker();
    await screen.findByText(/Завантажте зображення один раз/);

    fireEvent.change(container.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [new File(["x"], "dragon.png", { type: "image/png" })] } });
    fireEvent.click(await screen.findByRole("button", { name: "Обрізати" }));

    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set({ map: ["token-images/1/new"] }), "token-images/1/new"));
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled());
  });

  it("відео не обрізається квадратом, а йде в бібліотеку разом із кадром і ставиться істоті", async () => {
    mocks.uploadToLibrary.mockResolvedValue({ ok: true, value: "token-images/1/fire.webm" });
    const { container } = renderSection();
    openPicker();
    await screen.findByText(/Завантажте зображення один раз/);

    fireEvent.change(container.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [new File(["x"], "fire.webm", { type: "video/webm" })] } });

    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set({ map: ["token-images/1/fire.webm"] }), "token-images/1/fire.webm"));
    const sent = mocks.uploadToLibrary.mock.calls[0][0] as FormData;
    expect((sent.get("file") as File).name).toBe("fire.webm");
    expect(sent.get("still")).toBeInstanceOf(Blob);
    expect(screen.queryByRole("button", { name: "Обрізати" })).toBeNull();
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });

  it("зображення з бібліотеки ставиться без нового завантаження", async () => {
    mocks.listImages.mockResolvedValue({ ok: true, value: ["token-images/1/old"] });
    renderSection();
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Поставити зображення 1" }));

    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set({ map: ["token-images/1/old"] }), "token-images/1/old"));
    expect(mocks.uploadImage).not.toHaveBeenCalled();
  });

  it("помилка збереження лишає бібліотеку відкритою й показує причину", async () => {
    mocks.listImages.mockResolvedValue({ ok: true, value: ["token-images/1/old"] });
    mocks.setImages.mockResolvedValue({ ok: false, error: "Цього зображення вже немає в бібліотеці" });
    renderSection();
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Поставити зображення 1" }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Цього зображення вже немає в бібліотеці"));
    expect(screen.getByRole("button", { name: "Згорнути" })).toBeTruthy();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("обірваний звʼязок при відкритті дає повторити спробу", async () => {
    mocks.listImages.mockRejectedValueOnce(new Error("offline"));
    renderSection();
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Спробувати ще раз" }));
    await screen.findByText(/Завантажте зображення один раз/);
  });

  it("після видалення останнього зображення завантаження знову доступне", async () => {
    mocks.listImages.mockResolvedValue({ ok: true, value: ["token-images/1/old"] });
    renderSection();
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Видалити зайві" }));
    fireEvent.click(screen.getByRole("button", { name: "Видалити зображення 1" }));

    await waitFor(() => expect(mocks.deleteImage).toHaveBeenCalledWith("token-images/1/old"));
    await screen.findByText(/Завантажте зображення один раз/);
    expect((screen.getByRole("button", { name: "Нове" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("без підтвердження зображення не видаляється", async () => {
    mocks.confirm.mockResolvedValue(false);
    mocks.listImages.mockResolvedValue({ ok: true, value: ["token-images/1/old"] });
    renderSection();
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Видалити зайві" }));
    fireEvent.click(screen.getByRole("button", { name: "Видалити зображення 1" }));
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalled());
    expect(mocks.deleteImage).not.toHaveBeenCalled();
  });

  it("«Повернути стандартне» є лише після заміни й знімає її", async () => {
    const { unmount } = renderSection();
    openPicker();
    await screen.findByText(/Завантажте зображення один раз/);
    expect(screen.queryByRole("button", { name: "Повернути стандартне" })).toBeNull();
    unmount();

    renderSection(buildCreature({ customImageKey: "token-images/1/old" }));
    openPicker();
    fireEvent.click(await screen.findByRole("button", { name: "Повернути стандартне" }));
    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set(), null));
  });

  it("кілька файлів разом стають набором, а сервер сам роздає їх істотам", async () => {
    mocks.uploadToLibrary.mockResolvedValueOnce({ ok: true, value: "token-images/1/a" }).mockResolvedValueOnce({ ok: true, value: "token-images/1/b" });
    const { container } = renderSection();
    openPicker();
    await screen.findByText(/Завантажте зображення один раз/);

    fireEvent.change(container.querySelector("input[type=file]") as HTMLInputElement, { target: { files: [new File(["x"], "a.png", { type: "image/png" }), new File(["y"], "b.png", { type: "image/png" })] } });

    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set({ map: ["token-images/1/a", "token-images/1/b"] }), null));
  });

  it("портрет вибирається окремо й не міняє токен на мапі", async () => {
    mocks.listImages.mockResolvedValue({ ok: true, value: ["token-images/1/face"] });
    renderSection(buildCreature({ customImageKey: "token-images/1/top" }));
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Портрет: вибрати" }));
    fireEvent.click(await screen.findByRole("button", { name: "Поставити зображення 1" }));

    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set({ map: ["token-images/1/top"], portrait: "token-images/1/face" }), null));
  });

  it("майстер надіває токен саме цій істоті або прибирає зайвий з набору", async () => {
    const images = set({ map: ["token-images/1/a", "token-images/1/b"] });
    renderSection(buildCreature({ customImageKey: "token-images/1/a", tokenImages: images }));
    openPicker();
    expect(screen.getByRole("button", { name: "Надіти токен 1" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Надіти токен 2" }));
    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, images, "token-images/1/b"));

    fireEvent.click(screen.getByRole("button", { name: "Прибрати зайві" }));
    await waitFor(() => expect((screen.getByRole("button", { name: "Прибрати токен 1" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Прибрати токен 1" }));
    await waitFor(() => expect(mocks.setImages).toHaveBeenCalledWith(3, 7, set({ map: ["token-images/1/b"] }), null));
  });

  it("герой носить перший токен, тож надітий переставляється наперед", async () => {
    const hero = { heroId: 4, avatarUrl: null, isCutout: false, tokenImages: set({ map: ["token-images/1/a", "token-images/1/b"] }) } as GameSessionMemberView;
    render(<HeroTokenLook sessionId={3} sceneId={1} hero={hero} />);
    openPicker();
    fireEvent.click(screen.getByRole("button", { name: "Надіти токен 2" }));

    await waitFor(() => expect(mocks.setHeroImages).toHaveBeenCalledWith(3, 4, set({ map: ["token-images/1/b", "token-images/1/a"] })));
  });

  it("вибір «Токен / Прозорий» зʼявляється лише для прозорого зображення", async () => {
    stubCanvasAlpha(0);
    const transparent = renderSection();
    await loadPreview(transparent.container);
    expect(screen.getByRole("button", { name: "Прозорий" })).toBeTruthy();
    transparent.unmount();

    stubCanvasAlpha(255);
    const opaque = renderSection();
    await loadPreview(opaque.container);
    expect(screen.queryByRole("button", { name: "Прозорий" })).toBeNull();
  });
});
