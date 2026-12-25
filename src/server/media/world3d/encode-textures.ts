import sharp from "sharp";
import type { ReadyMaterial, ReadyModel } from "@/rules/world3d/assets/inspect-model";
import { ASSET_LIMITS, AssetRefusal } from "@/rules/world3d/assets/limits";
import { TEXTURE_SLOTS, type TextureSlot } from "@/rules/world3d/assets/pick-textures";

/// Карти нормалей і шорсткості — це числа, а не колір: сильне стискання видно на освітленні.
const QUALITY = { color: 82, data: 90 } as const;
type Kind = keyof typeof QUALITY;
/// Картинки одного рівня: ключ із buildTextureKey → webp.
export type LevelTextures = ReadonlyMap<string, Uint8Array>;

const findKind = (slot: TextureSlot): Kind => (slot === "base" || slot === "glow" ? "color" : "data");
export const buildTextureKey = (slot: TextureSlot, image: number) => `${findKind(slot)}:${image}`;

/// Чимало програм позначає прозорим навіть суцільне тіло, і тоді крізь щоку видно рот. Вирішує вихідна картинка, до стискання.
export async function closeSolidMaterials({ materials, parts, images }: ReadyModel): Promise<ReadyMaterial[]> {
  const hasClearSpots = new Set(parts.filter(({ colors }) => colors?.some((value, at) => at % 4 === 3 && value < 1)).map(({ material }) => material));
  const solidImages = new Map<number, boolean>();
  const closed: ReadyMaterial[] = [];
  for (const [at, material] of materials.entries()) {
    const { base } = material.textures;
    const mayBeSolid = material.alphaMode === "BLEND" && material.color[3] >= 1 && !hasClearSpots.has(at);
    if (mayBeSolid && base && !solidImages.has(base.image)) solidImages.set(base.image, await isSolidImage(images[base.image].bytes));
    closed.push(mayBeSolid && (!base || solidImages.get(base.image)) ? { ...material, alphaMode: "OPAQUE" } : material);
  }
  return closed;
}

/// Нечитану картинку назве за номером encodeTextures.
const isSolidImage = (bytes: Uint8Array) => sharp(bytes, { limitInputPixels: ASSET_LIMITS.imagePixels }).stats().then(({ isOpaque }) => isOpaque, () => false);

/// Кожну картинку розпаковуємо один раз, далі зменшуємо вже готову. Одна за одною: дві великі разом зʼїли б памʼять.
export async function encodeTextures(model: ReadyModel, sides: readonly number[]): Promise<LevelTextures[]> {
  const levels = sides.map(() => new Map<string, Uint8Array>());
  for (const [key, { kind, image }] of listUsedImages(model)) {
    const encoded = await encodeImage(model.images[image].bytes, kind, sides).catch(() => {
      throw new AssetRefusal(`Картинку №${image + 1} не вдалося прочитати. Збережіть її ще раз як PNG чи JPEG і повторіть експорт.`);
    });
    encoded.forEach((bytes, level) => levels[level].set(key, bytes));
  }
  return levels;
}

function listUsedImages({ materials }: ReadyModel) {
  return new Map(materials.flatMap(({ textures }) => TEXTURE_SLOTS.flatMap((slot) => {
    const picked = textures[slot];
    return picked ? [[buildTextureKey(slot, picked.image), { kind: findKind(slot), image: picked.image }] as const] : [];
  })));
}

async function encodeImage(bytes: Uint8Array, kind: Kind, sides: readonly number[]): Promise<Uint8Array[]> {
  const { data, info } = await sharp(bytes, { limitInputPixels: ASSET_LIMITS.imagePixels, failOn: "error", ignoreIcc: kind === "data" })
    .resize(Math.max(...sides), Math.max(...sides), { fit: "inside", withoutEnlargement: true }).toColourspace("srgb").raw().toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: info.channels };
  return Promise.all(sides.map(async (side) => new Uint8Array(await sharp(data, { raw }).resize(side, side, { fit: "inside", withoutEnlargement: true }).webp({ quality: QUALITY[kind], smartSubsample: true }).toBuffer())));
}
