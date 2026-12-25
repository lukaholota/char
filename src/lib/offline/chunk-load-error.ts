const CHUNK_LOAD_MESSAGE =
  /Failed to load chunk|Loading (CSS )?chunk .+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module/i;

export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "ChunkLoadError" || CHUNK_LOAD_MESSAGE.test(error.message);
}

/// Збирач памʼятає обірваний чанк до перезавантаження, а після оновлення сайту старого файлу вже немає: повторний import() його не дістане. Без звʼязку не перезавантажуємо, бо зникла б і жива сторінка.
export function reloadIfOnline(): boolean {
  if (navigator.onLine) window.location.reload();
  return navigator.onLine;
}
