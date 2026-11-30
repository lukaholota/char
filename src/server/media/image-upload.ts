import { randomUUID } from "node:crypto";
import { MAX_IMAGE_UPLOAD_BYTES, MAX_VIDEO_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import { buildMediaObjectKey, isVideoMediaKey } from "@/lib/media-url";
import { buildObjectWebpImages, buildScreenshotWebp, buildSquareWebpImages, detectImageType, detectVideoType, type AcceptedVideoType, type ProcessedImage } from "./image-processing";
import { deleteMediaObject, isMediaStoreConfigured, putMediaObject } from "./media-store";

export type StoredImageResult = { key: string } | { error: string };

export async function storeSquareImage(file: unknown, keyPrefix: string): Promise<StoredImageResult> {
  return storeImageWithThumbnail(file, keyPrefix, buildSquareWebpImages);
}

export async function storeObjectImage(file: unknown, keyPrefix: string): Promise<StoredImageResult> {
  return storeImageWithThumbnail(file, keyPrefix, buildObjectWebpImages);
}

async function storeImageWithThumbnail(file: unknown, keyPrefix: string, encode: typeof buildSquareWebpImages): Promise<StoredImageResult> {
  const input = await readAcceptedImageBytes(file, MAX_IMAGE_UPLOAD_BYTES);
  if ("error" in input) return input;
  const images = await encodeImages(input.bytes, encode);
  if (!images) return { error: "Не вдалося прочитати картинку" };
  return putStoredObjects(`${keyPrefix}/${randomUUID()}`, images);
}

/// Відео зберігається як є (на сервері немає ffmpeg); кадр з браузера стає звичайними зображенням і мініатюрою.
export async function storeObjectVideo(file: unknown, still: unknown, keyPrefix: string): Promise<StoredImageResult> {
  const video = await readAcceptedVideoBytes(file);
  if ("error" in video) return video;
  const stillInput = await readAcceptedImageBytes(still, MAX_IMAGE_UPLOAD_BYTES);
  if ("error" in stillInput) return { error: "Не вдалося прочитати кадр відео" };
  const images = await encodeImages(stillInput.bytes, buildObjectWebpImages);
  if (!images) return { error: "Не вдалося прочитати кадр відео" };
  return putStoredObjects(`${keyPrefix}/${randomUUID()}.${video.type}`, images, video);
}

const VIDEO_CONTENT_TYPES: Record<AcceptedVideoType, string> = { webm: "video/webm", mp4: "video/mp4" };

async function putStoredObjects(key: string, images: ProcessedImage, video?: { bytes: Uint8Array; type: AcceptedVideoType }): Promise<StoredImageResult> {
  try {
    if (video) await putMediaObject(key, video.bytes, VIDEO_CONTENT_TYPES[video.type]);
    await putMediaObject(buildMediaObjectKey(key, "full"), images.full, "image/webp");
    await putMediaObject(buildMediaObjectKey(key, "thumbnail"), images.thumbnail, "image/webp");
  } catch (error) {
    await deleteStoredImage(key);
    throw error;
  }
  return { key };
}

export async function storeScreenshotImage(file: unknown, keyPrefix: string, encode = buildScreenshotWebp, maxBytes = MAX_IMAGE_UPLOAD_BYTES): Promise<StoredImageResult> {
  const bytes = await readAcceptedImageBytes(file, maxBytes);
  if ("error" in bytes) return bytes;

  const encoded = await encodeScreenshot(bytes.bytes, encode);
  if (!encoded) return { error: "Не вдалося прочитати картинку" };

  const key = `${keyPrefix}/${randomUUID()}`;
  await putMediaObject(buildMediaObjectKey(key, "full"), encoded, "image/webp");
  return { key };
}

export async function deleteStoredImage(key: string | null | undefined): Promise<void> {
  if (!key) return;
  try {
    const objectKeys = [buildMediaObjectKey(key, "full"), buildMediaObjectKey(key, "thumbnail"), ...(isVideoMediaKey(key) ? [key] : [])];
    await Promise.all(objectKeys.map(deleteMediaObject));
  } catch (error) {
    console.error("Не вдалося прибрати стару картинку з R2", key, error);
  }
}

async function readAcceptedImageBytes(file: unknown, maxBytes: number): Promise<{ bytes: Uint8Array } | { error: string }> {
  if (!isMediaStoreConfigured()) return { error: "Завантаження картинок тимчасово недоступне" };
  if (!(file instanceof Blob) || file.size === 0) return { error: "Оберіть картинку" };
  if (file.size > maxBytes) return { error: "Картинка завелика" };

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!detectImageType(bytes)) return { error: "Підходять лише JPEG, PNG або WebP" };
  return { bytes };
}

async function readAcceptedVideoBytes(file: unknown): Promise<{ bytes: Uint8Array; type: AcceptedVideoType } | { error: string }> {
  if (!isMediaStoreConfigured()) return { error: "Завантаження картинок тимчасово недоступне" };
  if (!(file instanceof Blob) || file.size === 0) return { error: "Оберіть відео" };
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) return { error: `Відео завелике — до ${MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024} МБ` };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = detectVideoType(bytes);
  return type ? { bytes, type } : { error: "Підходять лише відео WebM або MP4" };
}

async function encodeScreenshot(bytes: Uint8Array, encode: (bytes: Uint8Array) => Promise<Uint8Array>) {
  try {
    return await encode(bytes);
  } catch (error) {
    console.warn("sharp не прочитав скріншот", error);
    return null;
  }
}

async function encodeImages(bytes: Uint8Array, encode: typeof buildSquareWebpImages) {
  try {
    return await encode(bytes);
  } catch (error) {
    console.warn("sharp не прочитав картинку", error);
    return null;
  }
}
