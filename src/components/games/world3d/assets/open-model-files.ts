import { ASSET_LIMITS, AssetRefusal, requireLightEnough } from "@/rules/world3d/assets/limits";
import { packGltf } from "@/rules/world3d/assets/pack-gltf";
import type { MeshLook } from "./convert-mesh";

const MODEL_KINDS = ["glb", "gltf", "obj", "stl"] as const;
export type ModelKind = (typeof MODEL_KINDS)[number];
/// Для вибору файлів: .bin потрібен поруч із .gltf, .mtl — поруч із .obj, картинки — з обома.
export const MODEL_FILE_TYPES = ".glb,.gltf,.obj,.stl,.bin,.mtl,.png,.jpg,.jpeg,.webp";
export const BLENDER_STEPS = [
  "Відкрийте копію файлу в Blender (для .fbx: File → Import → FBX).",
  "Поставте поруч фігуру зростом 1,8 м і звірте розмір; модель має стояти на підлозі.",
  "Виберіть модель і застосуйте масштаб та обертання: Ctrl+A → Rotation & Scale. Готовий скелет лишіть привʼязаним до сітки.",
  "Складні матеріали запечіть у текстури.",
  "File → Export → glTF 2.0, формат glTF Binary (.glb), без стиснення.",
] as const;
const NEEDS_BLENDER = ["fbx", "blend", "dae", "3ds", "max", "ma", "mb", "c4d", "usdz"];

const readKind = (name: string) => name.split(".").at(-1)?.toLowerCase() ?? "";
const readName = (file: File) => file.webkitRelativePath || file.name;
export const findModelFile = (files: readonly File[]): { file: File; kind: ModelKind } | null =>
  MODEL_KINDS.flatMap((kind) => files.filter(({ name }) => readKind(name) === kind).map((file) => ({ file, kind })))[0] ?? null;
/// Для .obj і .stl треба спитати одиниці, вісь, матеріал і підставку.
export const needsMeshLook = (kind: ModelKind) => kind === "obj" || kind === "stl";
/// Колір і поверхню з .mtl беремо самі: тоді питаємо лише одиниці, вісь і підставку.
export const hasOwnMaterials = (files: readonly File[]) => findModelFile(files)?.kind === "obj" && files.some(({ name }) => readKind(name) === "mtl");
export const needsBlender = (files: readonly File[]) => !findModelFile(files) && files.some(({ name }) => NEEDS_BLENDER.includes(readKind(name)));

/// Зводить усе, що вибрала людина, до одного .glb. Розмір звіряємо до читання в памʼять.
export async function openModelFiles(files: readonly File[], look: MeshLook): Promise<Uint8Array> {
  const found = findModelFile(files);
  if (!found) throw new AssetRefusal(explainMissing(files));
  if (files.filter(({ name }) => readKind(name) === found.kind).length > 1) throw new AssetRefusal("Вибрано кілька моделей. Завантажуйте їх по одній.");
  const chosen = found.kind === "gltf" || found.kind === "obj" ? files : [found.file];
  requireLightEnough(chosen.reduce((sum, { size }) => sum + size, 0), ASSET_LIMITS.sourceBytes);
  const read = new Map(await Promise.all(chosen.map(async (file) => [readName(file), await readBytes(file)] as const)));
  const bytes = read.get(readName(found.file))!;
  if (found.kind === "glb") return bytes;
  if (found.kind === "gltf") return packGltf(bytes, read);
  const { convertMesh } = await import("./convert-mesh");
  return convertMesh(bytes, found.kind, look, read);
}

async function readBytes(file: File): Promise<Uint8Array> {
  try {
    return new Uint8Array(await file.arrayBuffer());
  } catch {
    throw new AssetRefusal(`Не вдалося прочитати «${file.name}». Виберіть файл ще раз.`);
  }
}

function explainMissing(files: readonly File[]): string {
  if (!files.length) return "Виберіть файл моделі.";
  if (needsBlender(files)) return `Файл .${readKind(files.find(({ name }) => NEEDS_BLENDER.includes(readKind(name)))!.name)} прочитає лише редактор моделей. Відкрийте його в Blender і збережіть як glTF Binary (.glb).`;
  if (files.some(({ name }) => ["zip", "rar", "7z"].includes(readKind(name)))) return "Це архів. Розпакуйте його й виберіть саму модель разом із текстурами.";
  return "Серед вибраних файлів немає моделі. Підходять .glb, .gltf разом із його файлами, .obj і .stl.";
}
