import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_VIDEO_UPLOAD_BYTES } from "@/lib/media-upload-limits";

const store = vi.hoisted(() => ({ put: vi.fn(), remove: vi.fn() }));
vi.mock("./media-store", () => ({ isMediaStoreConfigured: () => true, putMediaObject: store.put, deleteMediaObject: store.remove }));

import { deleteStoredImage, storeObjectVideo } from "./image-upload";

const WEBM_HEADER = [0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0xf7, 0x81];
const makeVideo = (size = 64) => new Blob([new Uint8Array([...WEBM_HEADER, ...new Uint8Array(size)])], { type: "video/webm" });
const makeStill = async () => new Blob([new Uint8Array(await sharp({ create: { width: 300, height: 200, channels: 4, background: "#225544" } }).png().toBuffer())]);

beforeEach(() => {
  store.put.mockReset().mockResolvedValue(undefined);
  store.remove.mockReset().mockResolvedValue(undefined);
});

describe("відео в бібліотеці", () => {
  it("кладе відео під ключем з розширенням, а кадр — звичайними зображенням і мініатюрою", async () => {
    const stored = await storeObjectVideo(makeVideo(), await makeStill(), "token-images/7");
    if ("error" in stored) throw new Error(stored.error);
    expect(stored.key).toMatch(/^token-images\/7\/[\w-]+\.webm$/);
    expect(store.put.mock.calls.map(([key, , type]) => [key, type])).toEqual([
      [stored.key, "video/webm"],
      [`${stored.key}.webp`, "image/webp"],
      [`${stored.key}-96.webp`, "image/webp"],
    ]);
  });

  it("не приймає підписаний як відео файл іншого типу, завелике відео чи відео без кадру", async () => {
    const still = await makeStill();
    expect(await storeObjectVideo(still, still, "token-images/7")).toEqual({ error: "Підходять лише відео WebM або MP4" });
    expect(await storeObjectVideo(makeVideo(MAX_VIDEO_UPLOAD_BYTES), still, "token-images/7")).toHaveProperty("error");
    expect(await storeObjectVideo(makeVideo(), null, "token-images/7")).toEqual({ error: "Не вдалося прочитати кадр відео" });
    expect(store.put).not.toHaveBeenCalled();
  });

  it("видалення прибирає і відео, і кадр, а в картинки — лише два webp", async () => {
    await deleteStoredImage("token-images/7/a.mp4");
    expect(store.remove.mock.calls.map(([key]) => key).toSorted()).toEqual(["token-images/7/a.mp4", "token-images/7/a.mp4-96.webp", "token-images/7/a.mp4.webp"]);
    store.remove.mockClear();
    await deleteStoredImage("token-images/7/b");
    expect(store.remove.mock.calls.map(([key]) => key).toSorted()).toEqual(["token-images/7/b-96.webp", "token-images/7/b.webp"]);
  });
});
