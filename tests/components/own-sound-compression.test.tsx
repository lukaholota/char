// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OwnSoundsSection } from "@/components/games/OwnSounds";
import { OWN_SOUND_LIMITS } from "@/rules/game-atmosphere";

const mocks = vi.hoisted(() => ({ upload: vi.fn(), compress: vi.fn(), duration: vi.fn(), toast: vi.fn(), toastError: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(mocks.toast, { error: mocks.toastError }) }));
vi.mock("@/lib/actions/game-user-sounds", () => ({ uploadOwnSoundAction: mocks.upload, listOwnSoundsAction: vi.fn(), deleteOwnSoundAction: vi.fn() }));
vi.mock("@/components/games/MapToolPanels", () => ({ Hint: ({ children }: { children: ReactNode }) => <p>{children}</p> }));
vi.mock("@/lib/components/game/compress-sound", () => ({ compressSound: mocks.compress }));
vi.mock("@/lib/components/game/scene-sounds", () => ({ readAudioDuration: mocks.duration }));

const compressed = new File(["менший"], "бій.mp3", { type: "audio/mpeg" });

function buildFile(bytes: number, name = "бій.mp3") {
  const file = new File(["звук"], name);
  Object.defineProperty(file, "size", { value: bytes });
  return file;
}

function chooseFile(file: File) {
  const { container } = render(
    <OwnSoundsSection library={{ sounds: [], hasFailed: false, load: vi.fn(), setSounds: vi.fn() }} playback={new Map()} isAmbienceFull={false} onToggle={vi.fn()} />,
  );
  const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
  fireEvent.change(input, { target: { files: [file] } });
}

const findUploadedFile = () => (mocks.upload.mock.calls[0][0] as FormData).get("file") as File;

beforeEach(() => {
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:sound", revokeObjectURL: () => undefined }));
  mocks.upload.mockReset().mockResolvedValue({ ok: true, value: { key: "own:1", name: "бій" } });
  mocks.compress.mockReset().mockResolvedValue(compressed);
  mocks.duration.mockReset().mockResolvedValue(25 * 60);
  mocks.toastError.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("малий файл вантажиться без питань", async () => {
  chooseFile(buildFile(OWN_SOUND_LIMITS.bytes));
  await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
  expect(mocks.compress).not.toHaveBeenCalled();
});

it("завеликий стискається сам, без діалогу", async () => {
  chooseFile(buildFile(OWN_SOUND_LIMITS.bytes + 1));
  await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
  expect(findUploadedFile().size).toBe(compressed.size);
  expect(mocks.toast).toHaveBeenCalledWith("Файл задовгий — залишили перші 10 хвилин");
});

it.each([
  ["задовгий M4A", () => mocks.duration.mockResolvedValue(31 * 60), "завантажте MP3"],
  ["нечитний файл", () => mocks.duration.mockResolvedValue(null), "не зміг відкрити"],
  ["збій стискання", () => mocks.compress.mockRejectedValue(new Error("памʼять")), "Не вдалося стиснути"],
])("%s не вантажиться, а кнопка знову доступна", async (name, breakFile, message) => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  breakFile();
  chooseFile(buildFile(OWN_SOUND_LIMITS.bytes + 1, name === "задовгий M4A" ? "бій.m4a" : "бій.mp3"));
  await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith(expect.stringContaining(message)));
  await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Додати" }).disabled).toBe(false));
  expect(mocks.upload).not.toHaveBeenCalled();
});

it("обірваний код стискача: файл не винен, радимо відкрити сторінку наново", async () => {
  mocks.compress.mockRejectedValue(new Error("Failed to load chunk /_next/static/chunks/a.js from module 1"));
  chooseFile(buildFile(OWN_SOUND_LIMITS.bytes + 1));
  await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Частина сайту не завантажилася.", expect.objectContaining({ description: expect.stringContaining("файлом усе гаразд") })));
  expect(mocks.toastError).not.toHaveBeenCalledWith(expect.stringContaining("спробуйте інший"));
  expect(mocks.upload).not.toHaveBeenCalled();
});
