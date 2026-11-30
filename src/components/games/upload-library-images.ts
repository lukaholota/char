import { uploadImageToLibraryAction } from "@/lib/actions/game-image-library";
import { ACCEPTED_IMAGE_MIME_TYPES, ACCEPTED_VIDEO_MIME_TYPES, MAX_IMAGE_UPLOAD_BYTES, MAX_VIDEO_UPLOAD_BYTES } from "@/lib/media-upload-limits";
import { captureVideoStillForUpload, shrinkObjectImageForUpload } from "@/lib/components/portrait/resize-image";

const TOO_BIG_VIDEO = `Відео завелике — до ${MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024} МБ`;

export async function uploadLibraryImage(file: Blob, folderId: number | null, isCropped: boolean) {
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) return { ok: false as const, error: "Картинка завелика навіть після стискання" };
  const formData = new FormData();
  formData.set("file", file, "object.webp");
  if (folderId !== null) formData.set("folderId", String(folderId));
  if (isCropped) formData.set("cropped", "1");
  return uploadImageToLibraryAction(formData);
}

async function uploadLibraryVideo(file: File, folderId: number | null) {
  if (file.size > MAX_VIDEO_UPLOAD_BYTES) return { ok: false as const, error: TOO_BIG_VIDEO };
  const formData = new FormData();
  formData.set("file", file, file.name);
  formData.set("still", await captureVideoStillForUpload(file), "still.webp");
  if (folderId !== null) formData.set("folderId", String(folderId));
  return uploadImageToLibraryAction(formData);
}

function isLibraryImage(file: File): boolean {
  return ACCEPTED_IMAGE_MIME_TYPES.split(",").includes(file.type) || (!file.type && /\.(?:jpe?g|png|webp)$/i.test(file.name));
}

export function isLibraryVideo(file: File): boolean {
  return ACCEPTED_VIDEO_MIME_TYPES.split(",").includes(file.type) || (!file.type && /\.(?:webm|mp4)$/i.test(file.name));
}

export const isLibraryMedia = (file: File) => isLibraryImage(file) || isLibraryVideo(file);

export async function uploadLibraryImages(files: File[], folderId: number | null, capacity: number, onProgress: (done: number) => void) {
  const keys: string[] = [];
  const failures: Array<{ name: string; error: string }> = [];
  for (const [index, file] of files.entries()) {
    if (!isLibraryMedia(file)) failures.push({ name: file.name, error: "Підходять лише JPEG, PNG, WebP або відео WebM, MP4" });
    else if (keys.length >= capacity) failures.push({ name: file.name, error: "Бібліотека заповнена" });
    else {
      try {
        const result = isLibraryVideo(file) ? await uploadLibraryVideo(file, folderId) : await uploadLibraryImage(await shrinkObjectImageForUpload(file), folderId, false);
        if (result.ok) keys.push(result.value);
        else failures.push({ name: file.name, error: result.error });
      } catch {
        failures.push({ name: file.name, error: isLibraryVideo(file) ? "Браузер не відкрив це відео або не вдалося його завантажити" : "Не вдалося підготувати або завантажити картинку" });
      }
    }
    onProgress(index + 1);
  }
  return { keys, failures };
}
