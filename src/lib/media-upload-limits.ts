// Браузер спершу зменшує фото, тож звичайним картинкам вистачає менш як 1 МБ.
export const MAX_IMAGE_UPLOAD_BYTES = 950 * 1024;
/// Детальна мапа: 50×50 клітинок по 72 px — це кілька МБ навіть у webp.
/// Тіло дії обмежують і serverActions.bodySizeLimit у next.config, і client_max_body_size у nginx — тримати їх вищими.
export const MAX_MAP_UPLOAD_BYTES = 8 * 1024 * 1024;
export const CLIENT_PORTRAIT_EDGE = 512;
/// Скріншот до звіту: текст на ньому має лишатись читабельним, тож довша сторона більша за портретну.
export const CLIENT_SCREENSHOT_EDGE = 1600;
/// «Менше стискати» для мапи: ліміт на площу, а не на сторону, щоб довга мапа 115×55 не втрачала клітинки. 4096² — найбільше полотно, яке iOS Safari дає намалювати.
export const DETAILED_MAP_PIXELS = 4096 * 4096;
const MAX_WEBP_EDGE = 16383;
export const ACCEPTED_IMAGE_MIME_TYPES = "image/jpeg,image/png,image/webp";
/// Анімований токен чи обʼєкт іде без перекодування; разом із кадром це менше за MAX_MAP_UPLOAD_BYTES, тож ліміти дії й nginx уже вміщають.
export const MAX_VIDEO_UPLOAD_BYTES = 6 * 1024 * 1024;
export const ACCEPTED_VIDEO_MIME_TYPES = "video/webm,video/mp4";
export const ACCEPTED_LIBRARY_MIME_TYPES = `${ACCEPTED_IMAGE_MIME_TYPES},${ACCEPTED_VIDEO_MIME_TYPES}`;

export function findFittedSize(width: number, height: number, { maxEdge = MAX_WEBP_EDGE, maxPixels = Infinity } = {}) {
  const scale = Math.min(1, maxEdge / Math.max(width, height), Math.sqrt(maxPixels / (width * height)));
  return { width: Math.max(1, Math.floor(width * scale + 1e-6)), height: Math.max(1, Math.floor(height * scale + 1e-6)) };
}
