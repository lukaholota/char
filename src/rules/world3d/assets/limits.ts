export const ASSET_PURPOSES = ["prop", "gear", "creature", "character"] as const;
export type AssetPurpose = (typeof ASSET_PURPOSES)[number];
export type AssetLevel = 0 | 1 | 2;

const MIB = 1024 * 1024;
export const ASSET_LIMITS = {
  sourceBytes: 32 * MIB, jsonBytes: 4 * MIB, jsonEntries: 100_000, jsonFields: 700_000, jsonDepth: 64,
  triangles: 250_000, vertices: 750_000, nodes: 4000, depth: 128, primitives: 1000, materials: 32, accessors: 20_000, bones: 160, skins: 500, skinJoints: 8000,
  clips: 64, clipSeconds: 600, clipNumbers: 4_000_000, morphs: 80, morphVertices: 3_000_000,
  /// Скільки чисел дозволено розпакувати з одного файла разом: 256 МіБ.
  decodedNumbers: 64 * MIB,
  images: 48, imageSide: 4096, imagePixels: 32_000_000,
  longestMeters: 1000, shortestMeters: 0.001,
} as const;

/// Межі одного власника: скільки моделей і скільки місця разом з оригіналами.
export const ASSET_QUOTA = { assets: 100, bytes: 500 * MIB, versions: 20 } as const;

/// Скільки трикутників і яка сторона текстури лишається на кожному рівні: зблизька, у кімнаті, здалеку.
export const ASSET_LEVELS: Record<AssetPurpose, readonly { triangles: number; textureSide: number }[]> = {
  character: [{ triangles: 45_000, textureSide: 2048 }, { triangles: 15_000, textureSide: 1024 }, { triangles: 4000, textureSide: 512 }],
  creature: [{ triangles: 45_000, textureSide: 2048 }, { triangles: 15_000, textureSide: 1024 }, { triangles: 4000, textureSide: 512 }],
  prop: [{ triangles: 30_000, textureSide: 2048 }, { triangles: 8000, textureSide: 1024 }, { triangles: 1500, textureSide: 512 }],
  gear: [{ triangles: 15_000, textureSide: 1024 }, { triangles: 4000, textureSide: 512 }, { triangles: 800, textureSide: 256 }],
};

/// Піднімайте, коли з того самого файла обробка робить інший результат: тоді повторне завантаження дає нову версію, а не стару. Записи без номера — обробка 1.
export const MODEL_PROCESSING = 3;

/// Відмова завжди каже, що саме не так і що зробити: її текст бачить людина, яка завантажувала файл.
export class AssetRefusal extends Error {}

const numbers = new Intl.NumberFormat("uk-UA");
export const writeNumber = (value: number) => numbers.format(value);

export function requireWithin(count: number, limit: number, what: string, advice: string, unit = "") {
  if (count > limit) throw new AssetRefusal(`${what}: ${writeNumber(count)}${unit}, а можна до ${writeNumber(limit)}${unit}. ${advice}`);
}

/// Вагу округлюємо вгору: файл, більший за межу на один байт, не має читатися як «32 МБ, а можна до 32 МБ».
export function requireLightEnough(bytes: number, limit: number, what = "Файл завеликий", advice = "Зменште текстури або спростіть геометрію.") {
  requireWithin(Math.ceil(bytes / MIB), limit / MIB, what, advice, " МБ");
}
