const DEFAULT_MEDIA_URL = "https://media.char.holota.family";
export const THUMBNAIL_PX = 96;
const THUMBNAIL_SUFFIX = `-${THUMBNAIL_PX}`;

export type MediaImageSize = "full" | "thumbnail";

export function buildMediaImageUrl(key: string, size: MediaImageSize): string {
  return `${readMediaBaseUrl()}/${buildMediaObjectKey(key, size)}`;
}

export function isMediaImageUrl(url: string | null): url is string {
  return url?.startsWith(`${readMediaBaseUrl()}/`) ?? false;
}

export function buildFullSizeMediaUrl(thumbnailUrl: string): string {
  return thumbnailUrl.replace(new RegExp(`${THUMBNAIL_SUFFIX}\\.webp$`), ".webp");
}

/// Сховище не відповідає коду сторінки напряму (немає CORS), тож fetch бере картинку через сайт. Лише GET: на HEAD сайт дає 400, доки не зменшив файл.
export function buildSiteImageUrl(url: string, width: number): string {
  return /^(data|blob):/.test(url) ? url : `/_next/image?url=${encodeURIComponent(url)}&w=${width}&q=75`;
}

export function readMediaBaseUrl(): string {
  return process.env.NEXT_PUBLIC_MEDIA_URL ?? DEFAULT_MEDIA_URL;
}

export function buildMediaObjectKey(key: string, size: MediaImageSize): string {
  return size === "thumbnail" ? `${key}${THUMBNAIL_SUFFIX}.webp` : `${key}.webp`;
}

const VIDEO_KEY = /\.(?:webm|mp4)$/;
const VIDEO_STILL_SUFFIX = new RegExp(`(\\.(?:webm|mp4))(?:${THUMBNAIL_SUFFIX})?\\.webp$`);

/// Відео бібліотеки лежить під самим ключем (`…/uuid.webm`), а кадр і мініатюра — під звичними `<ключ>.webp` і `<ключ>-96.webp`.
export function isVideoMediaKey(key: string): boolean {
  return VIDEO_KEY.test(key);
}

export function findMediaVideoUrl(stillUrl: string | null): string | null {
  return isMediaImageUrl(stillUrl) && VIDEO_STILL_SUFFIX.test(stillUrl) ? stillUrl.replace(VIDEO_STILL_SUFFIX, "$1") : null;
}
