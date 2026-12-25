import { BoxGeometry, Box3, CapsuleGeometry, ConeGeometry, EdgesGeometry, GridHelper, Group, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, SphereGeometry, Vector3, type BufferGeometry, type Material, type Object3D } from "three";
import { buildLevelFile } from "@/rules/world3d/assets/asset-address";
import type { AssetFit } from "@/rules/world3d/assets/fit-model";
import { MM_PER_FOOT } from "@/rules/world3d/units";
import { FIRST_LEVEL, ModelFigure, type ActorModel } from "../../actors/model-figure";
import { ModelMissing, ModelStore } from "../../assets/model-loader";
import { freeFileScene, openFileScene } from "../../assets/open-file-scene";
import { StudioStage } from "../../hero/studio-stage";
import { buildOwnAssetUrl } from "./own-asset-url";
import type { ActName, Studio, StudioLight, StudioShot, ViewerQuality } from "../look-viewer";

/// file — вибраний файл до надсилання; saved — те, що вже обробив сервер і побачить кімната.
export type ModelLook = { hasSolid: boolean } & ({ kind: "file"; bytes: Uint8Array; fit: AssetFit } | { kind: "saved"; asset: ActorModel; isWalking: boolean });

const PREVIEW_HEIGHT = 1.8;
const HUMAN = { height: 1.8, width: 0.5 };
/// Поруч із дрібною річчю людина лише зменшила б її до цятки.
const TOO_SMALL = 0.4;
const CELL = (5 * MM_PER_FOOT) / 1000;
const MOST_CELLS = 40;
const FAREST = 34;
const WALK_SPEED = 1.4;
const STILL_AIR = new Vector3();

/// Модель у світлі майстерні поруч із людиною 1,8 м: усе разом зменшується до кадру, тож видно справжнє співвідношення.
export class ModelStudio implements Studio<ModelLook> {
  private readonly stage: StudioStage;
  private readonly store: ModelStore;
  private readonly root = new Group();
  private readonly model = new Group();
  private guides: Object3D[] = [];
  private file: { bytes: Uint8Array; scene: Object3D } | null = null;
  private saved: { key: string; figure: ModelFigure } | null = null;
  private middle = new Vector3(0, PREVIEW_HEIGHT / 2, 0);
  private isWalking = false;
  private asked = 0;
  private aspect = 1;

  constructor(canvas: HTMLCanvasElement, private readonly quality: ViewerQuality, private readonly onMissing: (asset: ActorModel) => void) {
    this.stage = new StudioStage(canvas);
    this.store = new ModelStore(this.stage.shared, (asset, level) => buildOwnAssetUrl(asset, buildLevelFile(level)), { isMissingFinal: true });
    this.stage.scene.add(this.root.add(this.model));
  }

  resize(width: number, height: number, ratio: number) {
    this.aspect = width / Math.max(1, height);
    this.stage.resize(width, height, ratio);
  }

  async show(look: ModelLook) {
    const asked = ++this.asked;
    const size = look.kind === "file" ? await this.showFile(look, () => asked === this.asked) : await this.showSaved(look, () => asked === this.asked);
    if (size) this.frame(size, look.hasSolid);
  }

  setLight(light: StudioLight) {
    this.stage.setLight(light);
  }

  play(act: ActName) {
    this.saved?.figure.play(act);
  }

  render({ height, yaw, pitch, distance }: StudioShot, seconds: number) {
    this.saved?.figure.update({ spot: STILL_AIR, yaw: 0, speed: this.isWalking ? WALK_SPEED : 0, lookAt: null, camera: this.stage.camera.position, cameraPitch: 0 }, STILL_AIR, seconds);
    const target = this.middle.clone().setY(this.middle.y + (height - 0.5) * PREVIEW_HEIGHT);
    this.stage.look(target, yaw, pitch, Math.min(FAREST, distance * Math.max(1, 1.05 / this.aspect)));
    this.stage.render(seconds);
  }

  dispose() {
    this.asked += 1;
    this.clear();
    this.dropFile();
    this.freeGuides();
    this.store.dispose();
    this.stage.dispose();
  }

  private async showFile({ bytes, fit }: Extract<ModelLook, { kind: "file" }>, isCurrent: () => boolean): Promise<Vector3 | null> {
    if (this.file?.bytes !== bytes) {
      const scene = await openFileScene(bytes);
      if (!isCurrent()) return freeFileScene(scene), null;
      this.dropFile();
      this.file = { bytes, scene };
    }
    this.clear();
    const { root, size } = fitScene(this.file.scene, fit);
    this.model.add(root);
    return size;
  }

  private async showSaved({ asset, isWalking }: Extract<ModelLook, { kind: "saved" }>, isCurrent: () => boolean): Promise<Vector3 | null> {
    this.isWalking = isWalking;
    const key = JSON.stringify(asset);
    if (this.saved?.key === key) return null;
    const model = await this.store.load(asset, FIRST_LEVEL).catch((error: unknown) => {
      if (error instanceof ModelMissing && isCurrent()) this.onMissing(asset);
      throw error;
    });
    if (!isCurrent()) return null;
    this.clear();
    const figure = new ModelFigure(model, { asset, store: this.store, findGround: () => 0, seed: 0.42, isLight: this.quality === "light", isCalm: false, wake: () => undefined });
    this.saved = { key, figure };
    this.model.add(figure.root);
    return model.size.clone();
  }

  private frame(size: Vector3, hasSolid: boolean) {
    this.freeGuides();
    const hasHuman = Math.max(size.x, size.y, size.z) >= TOO_SMALL;
    const gap = hasHuman ? HUMAN.width / 2 + Math.max(0.25, size.x * 0.12) : 0;
    const [left, right] = [-size.x / 2 - (hasHuman ? gap + HUMAN.width / 2 : 0), size.x / 2];
    const tall = Math.max(size.y, hasHuman ? HUMAN.height : 0);
    const scale = PREVIEW_HEIGHT / Math.max(tall, (right - left) * 0.75, size.z * 0.75);
    this.guides = [buildGrid(size), buildArrow(size), ...(hasHuman ? [buildHuman(-size.x / 2 - gap)] : []), ...(hasSolid ? [buildSolid(size)] : [])];
    this.root.add(...this.guides);
    this.root.scale.setScalar(scale);
    this.middle.set((left + right) / 2, tall / 2, 0).multiplyScalar(scale);
  }

  private clear() {
    this.saved?.figure.dispose();
    this.saved = null;
    this.model.clear();
  }

  private dropFile() {
    if (this.file) freeFileScene(this.file.scene);
    this.file = null;
  }

  private freeGuides() {
    for (const guide of this.guides.splice(0)) {
      guide.removeFromParent();
      guide.traverse((part) => {
        const { geometry, material } = part as { geometry?: BufferGeometry; material?: Material };
        geometry?.dispose();
        material?.dispose();
      });
    }
  }
}

/// Ті самі правила, що й на сервері: поворот, зріст у метрах, точка опори.
export function fitScene(scene: Object3D, { tilt, yaw, heightMm, pivot }: AssetFit): { root: Object3D; size: Vector3 } {
  const [tilted, turned, root] = [new Group().add(scene), new Group(), new Group()];
  tilted.rotation.x = (tilt * Math.PI) / 2;
  turned.rotation.y = (yaw * Math.PI) / 2;
  root.add(turned.add(tilted));
  /// Кістки памʼятають місце з попереднього кадру: без цього вдруге поставлена фігура міряється хибно.
  root.updateMatrixWorld(true);
  const box = new Box3().setFromObject(root, true);
  const [size, center] = [box.getSize(new Vector3()), box.getCenter(new Vector3())];
  const scale = heightMm === null || size.y <= 0 ? 1 : heightMm / 1000 / size.y;
  if (pivot !== "file") turned.position.set(-center.x, pivot === "base" ? -box.min.y : -center.y, -center.z);
  else turned.position.y = -box.min.y;
  root.scale.setScalar(scale);
  return { root, size: size.multiplyScalar(scale) };
}

function buildGrid({ x, z }: Vector3): Object3D {
  const cells = Math.min(MOST_CELLS, 2 * Math.ceil((Math.max(x, z) / 2 + HUMAN.height) / CELL));
  const grid = new GridHelper(cells * CELL, cells, 0x7d8aa5, 0x3c465a);
  grid.position.y = 0.002;
  return grid;
}

/// Стрілка на підлозі показує, куди модель дивиться.
function buildArrow({ x, z }: Vector3): Object3D {
  const length = Math.max(0.12, Math.min(1.2, Math.max(x, z) * 0.25));
  const arrow = new Mesh(new ConeGeometry(length * 0.4, length, 3), new MeshStandardMaterial({ color: 0xd9a441, roughness: 0.7 }));
  arrow.rotation.x = Math.PI / 2;
  arrow.scale.z = 0.06;
  arrow.position.set(0, length * 0.03, z / 2 + length * 0.8);
  return arrow;
}

function buildHuman(x: number): Object3D {
  const cloth = new MeshStandardMaterial({ color: 0x64748b, roughness: 0.9 });
  const [body, head] = [new Mesh(new CapsuleGeometry(0.2, 1.06, 6, 20), cloth), new Mesh(new SphereGeometry(0.12, 20, 14), cloth)];
  body.position.y = 0.73;
  head.position.y = HUMAN.height - 0.12;
  const human = new Group().add(body, head);
  human.position.x = x;
  return human;
}

function buildSolid(size: Vector3): Object3D {
  const box = new BoxGeometry(size.x, size.y, size.z);
  const edges = new LineSegments(new EdgesGeometry(box), new LineBasicMaterial({ color: 0x7dd3fc }));
  box.dispose();
  edges.position.y = size.y / 2;
  return edges;
}
