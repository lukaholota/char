import { Box3, Mesh, SkinnedMesh, Texture, VectorKeyframeTrack, Vector3, type AnimationClip, type MeshStandardMaterial, type Object3D } from "three";
import type { AssetVersion } from "@/rules/world3d/assets/asset-address";
import type { AssetLevel } from "@/rules/world3d/assets/limits";
import { OWN_BONES } from "@/rules/world3d/assets/skeleton";
import { addActClips, loadMotionClips, type MotionClips } from "../motion/motion-clips";
import type { SharedUniforms } from "../world-material";
import type { GearRack } from "../actors/held-gear";
import { insist } from "../insist";
import { createModelMaterial } from "./model-material";

/// speed — метри за секунду, з якими кліп сам рухав модель; зсув із нього вже прибрано, бо місце веде сервер.
export type ModelClip = { clip: AnimationClip; speed: number };
/// motions є лише в моделі на наших кістках: вона рухається рухами кімнати.
export type LoadedModel = { scene: Object3D; meshes: readonly Mesh[]; size: Vector3; clips: readonly ModelClip[]; motions: MotionClips | null };

const FIGURES_ROOT = "/world3d/figures";
const MOST_AT_ONCE = 3;

/// Файла на сервері немає: зі звʼязком усе гаразд.
export class ModelMissing extends Error {}
/// isMissingFinal: у власній бібліотеці зниклий файл сам не повернеться, а в кімнаті — може: істота вийде з тіні. onStuck — модель не прийшла й із другої спроби. onCodeLost — обірвався код, і допоможе лише сторінка, відкрита наново.
export type StoreWatch = { isMissingFinal?: boolean; onStuck?: (asset: AssetVersion) => void; onCodeLost?: () => void };

export const buildAssetKey = ({ assetId, version }: AssetVersion) => `${assetId}:${version}`;

/// Комора завантажених моделей одного поля: кожен рівень приходить один раз, а геометрія й матеріали спільні для всіх, хто його показує.
/// shortcut: старі версії лишаються до виходу; прибирати раніше, коли сцени мінятимуть десятки моделей за сеанс.
export class ModelStore {
  private readonly coming = new Map<string, Promise<LoadedModel>>();
  private readonly ready = new Map<string, LoadedModel>();
  private readonly leaving = new AbortController();
  private readonly waiting: (() => void)[] = [];
  private running = 0;
  private motions: Promise<MotionClips> | null = null;
  private rack: Promise<GearRack> | null = null;

  constructor(private readonly shared: SharedUniforms, private readonly findUrl: (asset: AssetVersion, level: AssetLevel) => string, private readonly watch: StoreWatch = {}) {}

  peek = (asset: AssetVersion, level: AssetLevel) => this.ready.get(`${buildAssetKey(asset)}:${level}`) ?? null;

  /// Повторний виклик чекає на те саме завантаження. Відмову не памʼятаємо: істоту, яка зайшла в тінь, файл знову чекає, щойно її видно.
  load(asset: AssetVersion, level: AssetLevel): Promise<LoadedModel> {
    const key = `${buildAssetKey(asset)}:${level}`;
    const known = this.coming.get(key);
    if (known) return known;
    const coming = this.bring(asset, level).then((model) => {
      this.ready.set(key, model);
      return model;
    });
    this.coming.set(key, coming);
    coming.catch((error: unknown) => {
      this.coming.delete(key);
      if (!this.leaving.signal.aborted) console.warn("Модель не завантажилась", key, error);
    });
    return coming;
  }

  /// Зброю тримають лише деякі моделі, тож її матеріал і тканина приходять із першою з них.
  openRack(quality: "high" | "light"): Promise<GearRack> {
    this.rack ??= this.insist(async () => {
      const { GearRack } = await import("../actors/held-gear");
      /// Після виходу спільну комору вже закрито: нова лишилася б у памʼяті.
      this.leaving.signal.throwIfAborted();
      return GearRack.open(this.shared, quality);
    });
    this.rack.catch(() => { this.rack = null; });
    return this.rack;
  }

  dispose() {
    this.leaving.abort();
    this.rack?.then((rack) => rack.dispose(), () => undefined);
    this.waiting.splice(0).forEach((start) => start());
    this.ready.forEach(freeModel);
    this.ready.clear();
  }

  private bring(asset: AssetVersion, level: AssetLevel): Promise<LoadedModel> {
    const url = this.findUrl(asset, level);
    return this.insist(() => this.takeTurn(() => this.read(url)), () => this.watch.onStuck?.(asset));
  }

  private insist<Result>(work: () => Promise<Result>, onStuck?: () => void): Promise<Result> {
    return insist(work, this.leaving.signal, { onStuck, onCodeLost: this.watch.onCodeLost, isFinal: (error) => error instanceof ModelMissing && !!this.watch.isMissingFinal });
  }

  /// Модель стоїть і ходить одразу, а бити вчиться, щойно доїдуть рухи дій.
  private async loadMotions(): Promise<MotionClips> {
    const { signal } = this.leaving;
    const motions = await loadMotionClips(FIGURES_ROOT, signal);
    this.insist(() => addActClips(motions, FIGURES_ROOT, signal)).catch((error: unknown) => {
      if (!signal.aborted) console.warn("Рухи дій для моделей не завантажились", error);
    });
    return motions;
  }

  private async takeTurn<Result>(work: () => Promise<Result>): Promise<Result> {
    if (this.running >= MOST_AT_ONCE) await new Promise<void>((start) => this.waiting.push(start));
    this.running += 1;
    try {
      this.leaving.signal.throwIfAborted();
      return await work();
    } finally {
      this.running -= 1;
      this.waiting.shift()?.();
    }
  }

  private async read(url: string): Promise<LoadedModel> {
    const { signal } = this.leaving;
    const [{ GLTFLoader }, { MeshoptDecoder }, bytes] = await Promise.all([
      import("three/examples/jsm/loaders/GLTFLoader.js"),
      /// @types/three посилається на підшлях пакета, якого наш moduleResolution не бачить.
      import("three/examples/jsm/libs/meshopt_decoder.module.js") as Promise<Pick<typeof import("meshoptimizer"), "MeshoptDecoder">>,
      fetch(url, { signal }).then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new (response.status === 404 ? ModelMissing : Error)(`${response.status}`)))),
    ]);
    const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
    const model = { ...this.dress(scene), clips: takeClips(scene, animations), motions: null };
    try {
      signal.throwIfAborted();
      return { ...model, motions: hasOwnBones(model.meshes) ? await (this.motions ??= this.loadMotions()) : null };
    } catch (error) {
      this.motions = null;
      freeModel(model);
      throw error;
    }
  }

  private dress(scene: Object3D): Pick<LoadedModel, "scene" | "meshes" | "size"> {
    scene.updateMatrixWorld(true);
    const meshes = listMeshes(scene);
    const made = new Map<MeshStandardMaterial, MeshStandardMaterial>();
    for (const mesh of meshes) {
      const source = mesh.material as MeshStandardMaterial;
      if (!made.has(source)) made.set(source, createModelMaterial(source, this.shared));
      mesh.material = made.get(source)!;
      [mesh.castShadow, mesh.receiveShadow] = [true, true];
    }
    return { scene, meshes, size: new Box3().setFromObject(scene).getSize(new Vector3()) };
  }
}

export function listMeshes(root: Object3D): Mesh[] {
  const meshes: Mesh[] = [];
  root.traverse((part) => part instanceof Mesh && meshes.push(part));
  return meshes;
}

export function hasOwnBones(meshes: readonly Mesh[]): boolean {
  const skin = meshes.find((mesh) => mesh instanceof SkinnedMesh);
  return !!skin && skin.skeleton.bones.length === OWN_BONES.length && OWN_BONES.every(({ name }, at) => skin.skeleton.bones[at].name === name);
}

/// Безіменну сітку кліп шукає за uuid, а в копії він уже інший: даємо їй сталу назву.
function takeClips(scene: Object3D, animations: readonly AnimationClip[]): ModelClip[] {
  listMeshes(scene).forEach((mesh, at) => {
    if (mesh.name) return;
    mesh.name = `mesh-${at}`;
    for (const { tracks } of animations) for (const track of tracks) track.name = track.name.replace(mesh.uuid, mesh.name);
  });
  return animations.map((clip) => ({ clip, speed: removeDrift(clip, scene) }));
}

/// Кліп, що веде модель уперед, лишає крок на місці: від кожного зсуву віднімаємо рівну ходу від першого кадру до останнього.
export function removeDrift({ tracks, duration }: AnimationClip, scene: Object3D): number {
  let speed = 0;
  for (const track of tracks) {
    const span = track.times[track.times.length - 1] - track.times[0];
    if (!(track instanceof VectorKeyframeTrack) || !track.name.endsWith(".position") || !span) continue;
    const { times, values } = track;
    const width = values.length / times.length;
    /// Кубічний кадр — це дотична, значення й ще одна дотична.
    const [value, tangents] = width === 9 ? [3, [0, 6]] : [0, []];
    const paces = [0, 1, 2].map((axis) => (values[values.length - width + value + axis] - values[value + axis]) / span);
    const scale = scene.getObjectByName(track.name.slice(0, -".position".length))?.parent?.getWorldScale(new Vector3()).x ?? 1;
    speed = Math.max(speed, (Math.hypot(...paces) * scale * span) / duration);
    for (let at = 0; at < times.length; at += 1) for (let axis = 0; axis < 3; axis += 1) {
      values[at * width + value + axis] -= paces[axis] * (times[at] - times[0]);
      for (const tangent of tangents) values[at * width + tangent + axis] -= paces[axis];
    }
  }
  return speed;
}

export function freeModel({ meshes }: Pick<LoadedModel, "meshes">) {
  for (const mesh of meshes) {
    mesh.geometry.dispose();
    if (mesh instanceof SkinnedMesh) mesh.skeleton.dispose();
    const material = mesh.material as MeshStandardMaterial;
    for (const map of Object.values(material)) if (map instanceof Texture) {
      map.dispose();
      (map.source.data as Partial<ImageBitmap> | null)?.close?.();
    }
    material.dispose();
  }
}
