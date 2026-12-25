import { guessActs, type ClipActs } from "./clip-acts";
import { buildFileRig, type FileRig } from "./file-rig";
import { flattenModel, type FlatModel } from "./flatten-model";
import { findBounds, findSize, fitModel, type AssetFit } from "./fit-model";
import type { Gltf, GltfMaterial } from "./gltf-schema";
import { AssetRefusal, type AssetPurpose } from "./limits";
import { matchSkeleton } from "./match-skeleton";
import type { Vector } from "./matrix";
import { mergeParts } from "./merge-parts";
import { pickTextures, type PickedTextures } from "./pick-textures";
import { poseToRest } from "./pose-to-rest";
import { readClips, type Clip } from "./read-clips";
import { openGlb, type OpenModel } from "./read-glb";
import type { FlatPart } from "./read-part";

export type ReadyMaterial = Pick<GltfMaterial, "emissiveFactor" | "alphaMode" | "alphaCutoff" | "doubleSided"> & {
  color: number[]; metallic: number; roughness: number; normalScale: number; occlusionStrength: number; textures: PickedTextures["slots"];
};
/// heads — кістки нашого скелета в цій моделі, rig — її власний скелет із рухами. Обидва null — вона стоїть нерухомою фігуркою.
export type ReadyModel = { parts: FlatPart[]; materials: ReadyMaterial[]; images: OpenModel["images"]; heads: Vector[] | null; rig: FileRig | null };
export type ModelReport = {
  triangles: number; materials: number; textures: number; bones: number; sizeMm: [number, number, number]; isRigged: boolean; notes: string[];
  /// room — рухається рухами кімнати, file — власними: тоді clips і acts називають рухи готового файла. Інакше clips — те, що було у файлі й не використано.
  rig: "room" | "file" | null; clips: { name: string; seconds: number }[]; acts: ClipActs | null; morphs: string[];
  /// Яких частин людського скелета бракує; без поля — скелета немає, він не потрібен або звіт давніший.
  missing?: string[];
};
export type InspectedModel = { ok: true; model: ReadyModel; report: ModelReport } | { ok: false; reason: string };

/// Одна й та сама перевірка в браузері до надсилання і на сервері після. Зламаний файл дає відмову, а не виняток.
export function inspectModel(bytes: Uint8Array, purpose: AssetPurpose, fit: AssetFit): InspectedModel {
  try {
    return { ok: true, ...readModel(openGlb(bytes), purpose, fit) };
  } catch (error) {
    if (error instanceof AssetRefusal) return { ok: false, reason: error.message };
    if (error instanceof RangeError || error instanceof TypeError) return { ok: false, reason: "Файл пошкоджено, і ми не змогли його прочитати. Збережіть його ще раз." };
    throw error;
  }
}

function readModel(open: OpenModel, purpose: AssetPurpose, fit: AssetFit): { model: ReadyModel; report: ModelReport } {
  const flat = flattenModel(open);
  const canMove = purpose === "character" || purpose === "creature";
  const clips = canMove ? readClips(open) : [];
  const { parts: raw, heads, rig, notes: more, size } = canMove ? rigModel(open, flat, clips, fit) : standStill(flat, listLost(open.gltf, flat), fit);
  const parts = mergeParts(raw);
  const { materials, isPlain } = readMaterials(open.gltf, parts);
  return {
    model: { parts: parts.map((part, material) => ({ ...part, material })), materials, images: open.images, heads, rig },
    report: {
      triangles: parts.reduce((sum, { indices }) => sum + indices.length / 3, 0), materials: materials.length, bones: flat.bones.length, isRigged: Boolean(heads ?? rig),
      sizeMm: size.map((meters) => Math.max(1, Math.round(meters * 1000))) as [number, number, number],
      notes: [...flat.notes, ...more, ...(isPlain ? [] : ["Скло, лак, підповерхневе світіння та інші складні ефекти матеріалів спрощено."])],
      textures: new Set(materials.flatMap(({ textures }) => Object.values(textures).map(({ image }) => image))).size,
      rig: rig ? "file" : heads && "room", clips: (rig?.clips ?? clips).map(({ name, seconds }) => ({ name, seconds })), acts: rig && guessActs(rig.clips.map(({ name }) => name)),
      morphs: [...new Set(parts.flatMap(({ morphs }) => morphs?.names ?? []))],
      ...(canMove && flat.bones.length ? { missing: matchSkeleton(flat.bones).missing } : {}),
    },
  };
}

type Rigged = { parts: FlatPart[]; heads: Vector[] | null; rig: FileRig | null; notes: string[]; size: Vector };

const listLost = ({ animations }: Gltf, { bones }: FlatModel) => [...(bones.length ? ["Кістки прибрано: предмет нерухомий."] : []), ...(animations.length ? ["Рухи з файла прибрано: предмети в кімнаті стоять нерухомо."] : [])];

/// Людський скелет без власної ходьби й спокою бере рухи кімнати; решта живе своїми, а без них стоїть.
function rigModel(open: OpenModel, flat: FlatModel, clips: readonly Clip[], fit: AssetFit): Rigged {
  const match = flat.bones.length ? matchSkeleton(flat.bones) : null;
  const isHuman = match?.missing.length === 0;
  const { idle, walk } = guessActs(clips.map(({ name }) => name));
  if (clips.length && (!isHuman || (fit.motion ?? (idle && walk ? "own" : "library")) === "own")) {
    const place = fitModel(flat.parts, [], fit);
    const own = buildFileRig(open, clips, place);
    if (own) return { ...own, heads: null, size: findSize(findBounds(flat.parts)), notes: fit.motion === "library" ? ["Скелет не схожий на людський, тож рухи кімнати йому не підходять: лишилися рухи з файла."] : [] };
    return standStill(flat, ["Рухи з файла не зачіпають видимих частин моделі: фігурка стоятиме нерухомо. Експортуйте скелет разом із сіткою."], NO_FIT);
  }
  if (!match) return standStill(flat, ["Скелета немає: фігурка стоятиме нерухомо. Для рухів завантажте модель зі скелетом (Mixamo, Rigify чи Unreal)."], fit);
  if (!isHuman) return standStill(flat, ["Скелет не схожий на людський, а власних рухів у файлі немає. Фігурка стоятиме нерухомо."], fit);
  const posed = poseToRest(flat, match);
  if (!posed) return standStill(flat, ["Кістки моделі стоять в одній точці, тож рухати її не можна: фігурка стоятиме нерухомо."], fit);
  /// Обличчям уперед і на підлогу її вже поставлено; лишається тільки зріст.
  fitModel(posed.parts, posed.heads, { ...fit, tilt: 0, yaw: 0, pivot: "file" });
  return { ...posed, rig: null, size: findSize(findBounds(posed.parts)), notes: clips.length ? ["Узято рухи кімнати, а рухи з файла пропущено. Змінити це можна в налаштуваннях моделі."] : [] };
}

const NO_FIT: AssetFit = { tilt: 0, yaw: 0, heightMm: null, pivot: "file" };

function standStill({ parts }: FlatModel, notes: string[], fit: AssetFit): Rigged {
  const still = parts.map((part): FlatPart => ({ ...part, joints: null, weights: null, morphs: null }));
  fitModel(still, [], fit);
  if (parts.some(({ morphs }) => morphs)) notes = [...notes, "Форми обличчя (shape keys) прибрано: нерухома модель їх не змінює."];
  return { parts: still, heads: null, rig: null, notes, size: findSize(findBounds(still)) };
}

function readMaterials(gltf: Gltf, parts: readonly FlatPart[]): { materials: ReadyMaterial[]; isPlain: boolean } {
  const sources = parts.map((part) => gltf.materials[part.material] as GltfMaterial | undefined);
  const isPlain = sources.every((source) => !Object.keys(source?.extensions ?? {}).some((name) => name !== "KHR_materials_unlit"));
  const materials = sources.map((source, at): ReadyMaterial => {
    const pbr = source?.pbrMetallicRoughness;
    return {
      color: pbr?.baseColorFactor ?? [0.8, 0.8, 0.8, 1], metallic: pbr?.metallicFactor ?? 0, roughness: pbr?.roughnessFactor ?? 0.85,
      normalScale: source?.normalTexture?.scale ?? 1, occlusionStrength: source?.occlusionTexture?.strength ?? 1,
      emissiveFactor: source?.emissiveFactor ?? [0, 0, 0], alphaMode: source?.alphaMode ?? "OPAQUE", alphaCutoff: source?.alphaCutoff ?? 0.5, doubleSided: source?.doubleSided ?? false,
      textures: parts[at].uvs ? pickTextures(gltf, source).slots : {},
    };
  });
  return { materials, isPlain };
}
