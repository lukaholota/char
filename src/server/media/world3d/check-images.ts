import sharp from "sharp";
import { ASSET_LIMITS, AssetRefusal, writeNumber } from "@/rules/world3d/assets/limits";
import { readImageSize } from "@/rules/world3d/assets/read-image-size";

/// Заголовок файла може назвати не той розмір, який розпакує sharp: питаємо в самого sharp, ще до розпакування.
/// Сигнатуру звіряємо першою, щоб SVG та інші формати не дійшли навіть до читання метаданих.
export async function findDecodedSize(bytes: Uint8Array): Promise<{ width: number; height: number } | null> {
  const named = readImageSize(bytes);
  if (!named) return null;
  const { format, width, height } = await sharp(bytes).metadata().catch(() => ({ format: undefined, width: 0, height: 0 }));
  return format === named.type ? { width, height } : null;
}

export async function checkImages(images: readonly { bytes: Uint8Array }[]): Promise<void> {
  let pixels = 0;
  for (const [at, { bytes }] of images.entries()) {
    const size = await findDecodedSize(bytes);
    if (!size) throw new AssetRefusal(`Картинку №${at + 1} не вдалося прочитати. Збережіть її ще раз як PNG чи JPEG і повторіть експорт.`);
    const side = Math.max(size.width, size.height);
    if (side > ASSET_LIMITS.imageSide) throw new AssetRefusal(`Сторона текстури ${at + 1} — ${writeNumber(side)} пікселів, а можна до ${writeNumber(ASSET_LIMITS.imageSide)}. Зменште її до 2048 або 4096.`);
    pixels += size.width * size.height;
    if (pixels > ASSET_LIMITS.imagePixels) throw new AssetRefusal(`Пікселів у всіх текстурах разом більше, ніж ${writeNumber(ASSET_LIMITS.imagePixels)}. Зменште текстури: дві по 4096 × 4096 — уже межа.`);
  }
}
