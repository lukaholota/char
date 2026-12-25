import { parentPort, workerData } from "node:worker_threads";
import sharp from "sharp";
import { ASSET_LEVEL_NUMBERS, buildLevelFile, type AssetFile } from "@/rules/world3d/assets/asset-address";
import { inspectModel } from "@/rules/world3d/assets/inspect-model";
import { ASSET_LEVELS, ASSET_LIMITS, AssetRefusal, writeNumber } from "@/rules/world3d/assets/limits";
import { LEVEL_STAGES, type ModelStage } from "@/rules/world3d/assets/model-stages";
import { checkGlb } from "./check-glb";
import { checkImages, findDecodedSize } from "./check-images";
import { closeSolidMaterials, encodeTextures } from "./encode-textures";
import type { LevelReport, ModelUpload, PreparedModel } from "./prepare-model";
import { countTriangles, simplifyLevels } from "./simplify-parts";
import { validateGltf } from "./validate-gltf";
import { writeGlb } from "./write-glb";

export type WorkerNews = { stage: ModelStage } | { model: PreparedModel } | { refusal: string };

const THUMBNAIL_SIDE = 384;
const tell = (news: WorkerNews) => parentPort!.postMessage(news);

buildFiles(workerData as ModelUpload).then(
  (model) => tell({ model }),
  (error: unknown) => {
    if (!(error instanceof AssetRefusal)) throw error;
    tell({ refusal: error.message });
  },
);

async function buildFiles({ bytes, thumbnail, purpose, fit }: ModelUpload): Promise<PreparedModel> {
  tell({ stage: "check" });
  const inspected = inspectModel(bytes, purpose, fit);
  if (!inspected.ok) throw new AssetRefusal(inspected.reason);
  await checkImages(inspected.model.images);
  const model = { ...inspected.model, materials: await closeSolidMaterials(inspected.model) };
  const report = { ...inspected.report, notes: [...inspected.report.notes, ...(await validateGltf(bytes))] };
  tell({ stage: "textures" });
  const plans = ASSET_LEVELS[purpose];
  const textures = await encodeTextures(model, plans.map(({ textureSide }) => textureSide));
  const files = new Map<AssetFile, Uint8Array>();
  const levels: LevelReport[] = [];
  tell({ stage: LEVEL_STAGES[0] });
  const cuts = await simplifyLevels(model.parts, plans.map(({ triangles }) => triangles));
  for (const level of ASSET_LEVEL_NUMBERS) {
    if (level > 0) tell({ stage: LEVEL_STAGES[level] });
    const parts = cuts[level];
    const file = await writeGlb(parts, model, textures[level]);
    await checkGlb(file);
    files.set(buildLevelFile(level), file);
    levels.push({ triangles: countTriangles(parts), bytes: file.byteLength });
  }
  if (thumbnail) files.set("thumb.webp", await encodeThumbnail(thumbnail));
  const heavy = explainHeavyFar(levels[2].triangles, plans[2].triangles);
  return { files, report: { ...report, levels, notes: heavy ? [...report.notes, heavy] : report.notes } };
}

const explainHeavyFar = (triangles: number, wanted: number) => triangles > wanted * 1.15 &&
  `Здалеку модель важча за бажане: ${writeNumber(triangles)} трикутників замість ${writeNumber(wanted)}. Сильніше спростити не можна: шари одягу пройшли б один крізь одного. Щоб полегшити її, приберіть у Blender поверхні, сховані під одягом.`;

async function encodeThumbnail(bytes: Uint8Array): Promise<Uint8Array> {
  if (!(await findDecodedSize(bytes))) throw new AssetRefusal("Мініатюра має бути картинкою PNG, JPEG або WebP. Оновіть сторінку й спробуйте ще раз.");
  try {
    return new Uint8Array(await sharp(bytes, { limitInputPixels: ASSET_LIMITS.imagePixels, failOn: "error" }).resize(THUMBNAIL_SIDE, THUMBNAIL_SIDE, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer());
  } catch {
    throw new AssetRefusal("Не вдалося прочитати мініатюру моделі. Оновіть сторінку й спробуйте ще раз.");
  }
}
