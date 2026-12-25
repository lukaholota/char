import { GLTF_SCHEMA, type Gltf } from "./gltf-schema";
import { ASSET_LIMITS, AssetRefusal, requireLightEnough, requireWithin, writeNumber } from "./limits";
import type { Matrix } from "./matrix";
import { readImageSize, type ImageSize } from "./read-image-size";
import { requireFewFields, requireShortLists } from "./require-short-lists";

/// spent — скільки чисел уже розпаковано з файла: одна межа на всі читання. binds — матриці привʼязки за номером скелета, прочитані раз.
export type OpenModel = { gltf: Gltf; bin: Uint8Array; images: (ImageSize & { bytes: Uint8Array })[]; spent: { numbers: number }; binds: Map<number, Matrix[]> };
const [GLB_MAGIC, JSON_CHUNK, BIN_CHUNK] = [0x46546c67, 0x4e4f534a, 0x004e4942];
const PLAIN_EXPORT = "Збережіть модель у Blender як glTF Binary (.glb) без стиснення.";
const PACKED: Record<string, string> = {
  KHR_draco_mesh_compression: "геометрію стиснено Draco", EXT_meshopt_compression: "геометрію стиснено Meshopt", KHR_meshopt_compression: "геометрію стиснено Meshopt",
  KHR_texture_basisu: "текстури збережено у форматі Basis (KTX2)", EXT_texture_avif: "текстури збережено у форматі AVIF",
};
/// Без цих розширень модель лишається впізнаваною: одні ми читаємо, решту складну оптику матеріалу спрощуємо.
const isKnownExtension = (name: string) => /^(KHR_mesh_quantization|KHR_texture_transform|EXT_texture_webp|KHR_lights_punctual|KHR_materials_[a-z_]+)$/.test(name);

/// Відкриває GLB і звіряє все, чому далі доведеться вірити: межі, посилання, розмір картинок. Нічого не розпаковує.
export function openGlb(bytes: Uint8Array): OpenModel {
  requireLightEnough(bytes.byteLength, ASSET_LIMITS.sourceBytes);
  const { json, bin } = splitChunks(bytes);
  const gltf = parseGltf(json);
  requireKnownExtensions(gltf);
  requireOwnData(gltf);
  requireFewBones(gltf);
  requireDataInside(gltf, bin);
  return { gltf, bin, images: openImages(gltf, bin), spent: { numbers: 0 }, binds: new Map() };
}

function splitChunks(bytes: Uint8Array): { json: Uint8Array; bin: Uint8Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 20 || view.getUint32(0, true) !== GLB_MAGIC) throw new AssetRefusal(`Це не файл .glb. ${PLAIN_EXPORT}`);
  if (view.getUint32(4, true) !== 2) throw new AssetRefusal(`Версія GLB ${view.getUint32(4, true)}, а потрібна 2. ${PLAIN_EXPORT}`);
  const total = view.getUint32(8, true);
  if (total !== bytes.byteLength) throw new AssetRefusal(`Файл пошкоджено: заявлено ${writeNumber(total)} байтів, а є ${writeNumber(bytes.byteLength)}. Збережіть його ще раз.`);
  const chunks: { type: number; data: Uint8Array }[] = [];
  for (let at = 12; at < total; ) {
    const length = at + 8 <= total ? view.getUint32(at, true) : Infinity;
    if (at + 8 + length > total) throw new AssetRefusal("Файл пошкоджено: його частина виходить за кінець файлу. Збережіть його ще раз.");
    chunks.push({ type: view.getUint32(at + 4, true), data: bytes.subarray(at + 8, at + 8 + length) });
    at += 8 + length;
  }
  if (chunks[0]?.type !== JSON_CHUNK) throw new AssetRefusal(`У файлі немає опису моделі. ${PLAIN_EXPORT}`);
  requireLightEnough(chunks[0].data.byteLength, ASSET_LIMITS.jsonBytes, "Опис моделі завеликий", "Приберіть зайві обʼєкти й анімації.");
  return { json: chunks[0].data, bin: chunks[1]?.type === BIN_CHUNK ? chunks[1].data : new Uint8Array() };
}

function parseGltf(json: Uint8Array): Gltf {
  requireFewFields(json);
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json));
  } catch {
    throw new AssetRefusal("Опис моделі у файлі пошкоджено. Збережіть його ще раз.");
  }
  requireShortLists(raw);
  const parsed = GLTF_SCHEMA.safeParse(raw);
  if (!parsed.success) throw new AssetRefusal(`Опис моделі не відповідає glTF 2.0 (${parsed.error.issues[0]?.path.join(".").slice(0, 80) || "корінь"}). ${PLAIN_EXPORT}`);
  if (!/^2\./.test(parsed.data.asset.version)) throw new AssetRefusal(`Версія glTF ${parsed.data.asset.version.slice(0, 10)}, а потрібна 2.0. ${PLAIN_EXPORT}`);
  return parsed.data;
}

function requireKnownExtensions({ extensionsRequired, bufferViews }: Gltf) {
  const packed = extensionsRequired.find((name) => PACKED[name]) ?? Object.keys(PACKED).find((name) => bufferViews.some((view) => view.extensions?.[name]));
  if (packed) throw new AssetRefusal(`Не можемо прочитати файл: ${PACKED[packed]}. ${PLAIN_EXPORT}`);
  const unknown = extensionsRequired.find((name) => !isKnownExtension(name));
  if (unknown) throw new AssetRefusal(`Модель не працює без розширення «${unknown.slice(0, 60)}», а ми його не підтримуємо. Приберіть його перед збереженням.`);
}

function requireOwnData({ buffers, images }: Gltf) {
  const outside = [...buffers, ...images].find(({ uri }) => uri !== undefined);
  if (outside) throw new AssetRefusal(`Модель посилається на інший файл («${outside.uri?.slice(0, 60)}»). Збережіть усе в одному .glb.`);
  if (buffers.length > 1) throw new AssetRefusal(`У файлі ${buffers.length} сховища даних, а має бути одне. ${PLAIN_EXPORT}`);
}

function requireFewBones({ skins }: Gltf) {
  requireWithin(new Set(skins.flatMap((skin) => skin.joints)).size, ASSET_LIMITS.bones, "Кісток", "Приберіть керувальні кістки: експортуйте лише Deformation Bones.");
}

function requireDataInside({ buffers, bufferViews, accessors }: Gltf, bin: Uint8Array) {
  const available = buffers.length ? buffers[0].byteLength : 0;
  const isBroken = available > bin.byteLength || bufferViews.some((view) => view.buffer !== 0 || view.byteOffset + view.byteLength > available)
    || accessors.some((accessor) => accessor.bufferView !== undefined && !bufferViews[accessor.bufferView]);
  if (isBroken) throw new AssetRefusal("Файл пошкоджено: дані моделі виходять за його межі. Збережіть його ще раз.");
}

function openImages({ images, bufferViews }: Gltf, bin: Uint8Array): OpenModel["images"] {
  const opened = images.map(({ bufferView }, at) => {
    const view = bufferViews[bufferView ?? -1];
    const bytes = view ? bin.subarray(view.byteOffset, view.byteOffset + view.byteLength) : new Uint8Array();
    const size = readImageSize(bytes);
    if (!size) throw new AssetRefusal(`Текстура ${at + 1} не є картинкою PNG, JPEG чи WebP. Збережіть її в одному з цих форматів.`);
    requireWithin(Math.max(size.width, size.height), ASSET_LIMITS.imageSide, `Сторона текстури ${at + 1} у пікселях`, "Зменште її до 2048 або 4096.");
    return { ...size, bytes };
  });
  requireWithin(opened.reduce((sum, { width, height }) => sum + width * height, 0), ASSET_LIMITS.imagePixels, "Пікселів у всіх текстурах разом", "Зменште текстури: дві по 4096 × 4096 — уже межа.");
  return opened;
}
