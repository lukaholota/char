import { InstancedMesh, MathUtils, PCFShadowMap, Scene, Vector3, type Mesh, type WebGLRenderer } from "three";
import type { WaterNode, WorldDocument, WorldNode, WorldRuntime } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildWorldSpace, type WorldSpace } from "@/rules/world3d/space";
import { Atmosphere } from "./atmosphere";
import { CameraRig } from "./camera-rig";
import { ContactShadows } from "./contact-shadows";
import { Cutaway } from "./cutaway";
import { easeExposure, findDeepFill, findExposure, findFlameStrength, findHeroFill } from "./exposure";
import { growGrass } from "./foliage";
import { Lamps, spareFixtures } from "./lamps";
import { buildLightVolume, type LightVolume } from "./light-volume";
import { openRenderer } from "./open-renderer";
import { PartStates } from "./part-states";
import { canPaintFrame, PostPipeline } from "./post";
import { Precipitation } from "./precipitation";
import { RockCut } from "./rock-cut";
import type { Thrift } from "./session/frame-budget";
import { paintSurfaceTextures, type SurfaceTextures } from "./surface-textures";
import { Waters } from "./water";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "./world-material";
import { WorldMesh } from "./world-mesh";

/// Скільки деталей мають фігури, істоти й ефекти. «Економний» бере легкі й береже решту памʼяті самою сценою.
export type Quality = "high" | "light";
export type Profile = Quality | "economy";
const PRESETS = {
  high: { texture: 512, sunShadow: 3072, lamps: 6, hasLampShadows: true, grass: 24_000, drops: 6500, hasShade: true, samples: 4, ratio: 2, pixels: 2_600_000 },
  light: { texture: 256, sunShadow: 1536, lamps: 3, hasLampShadows: false, grass: 6000, drops: 1600, hasShade: false, samples: 2, ratio: 1.6, pixels: 1_400_000 },
  economy: { texture: 256, sunShadow: 1024, lamps: 3, hasLampShadows: false, grass: 2500, drops: 800, hasShade: false, samples: 2, ratio: 1.25, pixels: 600_000 },
} as const;
/// Нижче цього рівня під дахом — льох чи крипта.
const SUNKEN_BELOW = -1;
/// Чим «Авто» поступається наживо, коли роздільність уже найменша. Жоден крок не збирає шейдерів і не чіпає правил, підписів чи зон.
/// Тінь сонця малює сцену вдруге; через кадр цього не видно, а третина трикутників зникає.
const SAVINGS = [
  { sunEvery: 2, lamps: 1, drops: 1, shade: 1 },
  { sunEvery: 4, lamps: 1, drops: 0.5, shade: 1 },
  { sunEvery: 8, lamps: 0.5, drops: 0.25, shade: 0 },
] as const;
/// На щільному екрані два зразки дають той самий край, що чотири на звичайному.
const DENSE_RATIO = 1.5;
/// Нижче цієї щільності світ стає мильним: далі картинка вже не поступається плавності.
const LEAST_RATIO = 0.8;

/// Частка береться від щільності, яку сцена справді малює: інакше на екрані 3× перші кроки вниз зрізала б стеля профілю.
export function findRatio({ width, height, ratio, share }: { width: number; height: number; ratio: number; share: number }, preset: { ratio: number; pixels: number }) {
  const full = Math.min(ratio, preset.ratio, Math.sqrt(preset.pixels / Math.max(1, width * height)));
  return { full, shown: Math.max(full * share, Math.min(full, LEAST_RATIO)) };
}

/// Довше за проміжок між правками протягом: світло рахуємо раз, коли рука спинилася.
const LIGHT_DELAY_MS = 90;

/// Полотно й усе, що на ньому, крім дійових осіб та інтерфейсу.
export class WorldStage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly rig = new CameraRig();
  readonly shared = createSharedUniforms();
  readonly parts = new PartStates();
  readonly cutaway = new Cutaway(this.parts);
  readonly rock = new RockCut();
  /// Без явної точки розріз іде за тим, на що дивиться камера.
  focus: Vec3Mm | null = null;
  readonly world: WorldMesh;
  readonly lamps: Lamps;
  /// Лише там, де лампи не кидають справжніх тіней.
  readonly contacts: ContactShadows | null;
  readonly materials;
  space: WorldSpace = buildWorldSpace([]);
  nodes: readonly WorldNode[] = [];
  volume: LightVolume | null = null;
  time = 0;
  readonly quality: Quality;
  /// 0 — нічого не ощадимо.
  thrift: Thrift = 0;
  private readonly preset;
  private readonly atmosphere: Atmosphere;
  readonly waters: Waters;
  private readonly rain: Precipitation;
  private readonly post: PostPipeline;
  private textures: SurfaceTextures | null = null;
  private grass: InstancedMesh[] = [];
  private settingsKey = "";
  private sizeKey = "";
  private groundKey: unknown = null;
  private lateWork: ReturnType<typeof setTimeout> | undefined;
  private spin = 0;
  private frameCount = 0;
  private isUnderground = false;
  private deepFill = 0;
  private isExposureSet = false;
  private built: { document: WorldDocument; runtime: WorldRuntime } | null = null;

  constructor(canvas: HTMLCanvasElement, profile: Profile) {
    this.quality = profile === "high" ? "high" : "light";
    this.preset = PRESETS[profile];
    this.renderer = openRenderer({ canvas, antialias: false, alpha: false, depth: false, powerPreference: "high-performance", stencil: false });
    if (!canPaintFrame(this.renderer.extensions)) {
      this.renderer.dispose();
      throw new Error("Відеокарта не малює в шістнадцятибітні цілі");
    }
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.materials = { solid: createWorldMaterial(this.shared, "solid"), terrain: createWorldMaterial(this.shared, "terrain"), shadows: createShadowMaterials(this.shared) };
    spareFixtures(this.materials.shadows.distance);
    this.rock.trim(this.materials.terrain);
    this.cutaway.skipRock = (from, to) => this.rock.skip(from, to, this.world.ground);
    this.cutaway.isFaceless = (node) => this.rock.isCutBehind(node, this.world.ground);
    this.world = new WorldMesh(this.materials, this.quality === "light");
    this.lamps = new Lamps(this.preset.lamps, this.preset.hasLampShadows);
    this.contacts = this.preset.hasLampShadows ? null : new ContactShadows(this.shared.uParts);
    this.atmosphere = new Atmosphere(this.scene, this.shared, this.preset.sunShadow);
    this.waters = new Waters(this.shared);
    this.rain = new Precipitation(this.shared, this.preset.drops);
    this.post = new PostPipeline(this.renderer, this.preset.hasShade, this.preset.samples);
    this.shared.uParts.value = this.parts.texture;
    this.scene.add(this.world.root, this.lamps.root, this.waters.root, this.rain.mesh);
    this.contacts?.placeAfter(this.world.root);
  }

  /// false — вхід скасовано, поки малювалися матеріали.
  /// Відомий наперед світ складаємо, поки їдуть атласи: тоді перший кадр не чекає ні на нього, ні на шейдери.
  async prepare(isCurrent: () => boolean, first?: { document: WorldDocument; runtime: WorldRuntime }): Promise<boolean> {
    const [textures] = await Promise.all([paintSurfaceTextures(this.renderer, this.preset.texture, isCurrent), first && this.buildAhead(first)]);
    if (!textures) return false;
    this.textures = textures;
    this.shared.uSurfaceColor.value = textures.color.texture;
    this.shared.uSurfaceDetail.value = textures.detail.texture;
    return true;
  }

  show(document: WorldDocument, runtime: WorldRuntime) {
    const { built } = this;
    this.built = null;
    if (built?.document === document && built.runtime === runtime) return;
    const { settings, nodes } = document;
    this.nodes = nodes;
    this.space = buildWorldSpace(nodes, runtime);
    this.world.show(nodes, runtime);
    this.cutaway.show(nodes, this.world.findPart, runtime);
    this.rock.show(nodes, settings.isUnderground);
    const settingsKey = JSON.stringify(settings);
    if (settingsKey !== this.settingsKey) {
      this.settingsKey = settingsKey;
      this.atmosphere.apply(this.renderer, settings);
      this.rain.choose(settings.weather, settings.isUnderground);
      this.rain.thin(SAVINGS[this.thrift].drops);
      this.isUnderground = settings.isUnderground;
      this.isExposureSet = false;
    }
    this.lamps.show(nodes, runtime);
    this.waters.show(nodes.filter((node): node is WaterNode => node.kind === "water"), this.world.ground);
    this.showLightAndGrass(() => this.showLight(nodes, runtime, settings.isUnderground));
  }

  /// Приїхали файли моделей.
  refreshModels() {
    this.world.refresh();
    this.lamps.refreshShadows();
    this.contacts?.refresh();
  }

  /// Збирає шейдери всього, що вже стоїть у сцені: фігур, ефектів, тіней. Інакше перший кадр чекає кожен з них по черзі.
  settle = () => this.post.compile(this.scene, this.rig.camera);

  resize(width: number, height: number, ratio: number, share = 1) {
    const { full, shown: scale } = findRatio({ width, height, ratio, share }, this.preset);
    const key = `${width}:${height}:${scale}`;
    if (key === this.sizeKey) return;
    this.sizeKey = key;
    this.renderer.setPixelRatio(scale);
    this.renderer.setSize(width, height, false);
    this.post.resize(Math.round(width * scale), Math.round(height * scale), full >= DENSE_RATIO ? Math.min(2, this.preset.samples) : this.preset.samples);
    this.rig.resize(width / Math.max(1, height));
  }

  /// Діє з наступного кадру: лампи гаснуть, тінь у кутках тане, нічого не блимає.
  save(thrift: Thrift) {
    this.thrift = thrift;
    this.lamps.limit = Math.ceil(this.preset.lamps * SAVINGS[thrift].lamps);
    this.rain.thin(SAVINGS[thrift].drops);
  }

  render(seconds: number) {
    const { sunEvery, shade } = SAVINGS[this.thrift];
    this.time += seconds;
    this.spin += seconds * 0.42;
    this.shared.uTime.value = this.time;
    const { now, camera } = this.rig;
    const isLeafMoving = this.world.animate(seconds, this.spin, camera.position);
    const at: Vec3Mm = this.focus ?? [now.target.x * 1000, now.target.y * 1000, now.target.z * 1000];
    this.rock.update(at, camera.position, this.world.ground, this.cutaway.isWhole);
    this.cutaway.update({ at, camera: camera.position, distance: now.distance }, this.space, seconds);
    this.lamps.update({ camera, findClear: this.findClearInCut, findTopLimit: this.cutaway.findTopLimit }, seconds, this.time, this.findStrength);
    if (isLeafMoving) this.lamps.refreshShadows();
    this.rain.follow(camera.position.clone().lerp(now.target, 0.45));
    if (this.frameCount++ % sunEvery === 0) this.atmosphere.aimSun(now.target, now.distance * 1.15);
    this.adaptExposure(seconds);
    this.post.shadeShare = Math.abs(this.post.shadeShare - shade) < 0.01 ? shade : MathUtils.damp(this.post.shadeShare, shade, 4, seconds);
    this.waters.mirror.update({ renderer: this.renderer, scene: this.scene, shown: [this.world.root, this.lamps.root], parts: this.shared.uParts, focus: now.target, seconds });
    this.renderer.info.reset();
    this.post.render(this.scene, camera, this.time);
  }

  dispose() {
    clearTimeout(this.lateWork);
    [this.world, this.lamps, this.contacts, this.atmosphere, this.waters, this.rain, this.post, this.parts, this.textures, this.volume].forEach((part) => part?.dispose());
    this.clearGrass();
    this.materials.solid.dispose();
    this.materials.terrain.dispose();
    this.materials.shadows.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  private async buildAhead(first: { document: WorldDocument; runtime: WorldRuntime }) {
    this.show(first.document, first.runtime);
    this.built = first;
    await this.settle();
  }

  private adaptExposure(seconds: number) {
    const { sky } = this.atmosphere;
    if (!sky || !this.volume) return;
    const isInEyes = this.cutaway.isWhole;
    const { x, y, z } = isInEyes ? this.rig.camera.position : this.rig.now.target;
    const goal = findExposure({ sky, isUnderground: this.isUnderground, isInEyes, isSunken: y < SUNKEN_BELOW, open: this.volume.readSky(x, y, z), glow: this.volume.readGlow(x, y, z) });
    this.post.exposure = this.isExposureSet ? easeExposure(this.post.exposure, goal, seconds) : goal;
    this.easeDeepFill(findDeepFill(sky, { isUnderground: this.isUnderground, isWhole: isInEyes, daylight: this.shared.uDaylight.value }), seconds);
    const { uHeroFill } = this.shared;
    const heroFill = findHeroFill(this.post.exposure, isInEyes);
    uHeroFill.value = this.isExposureSet ? easeExposure(uHeroFill.value, heroFill, seconds) : heroFill;
    this.isExposureSet = true;
  }

  /// Редактор тимчасово ставить власне робоче світло: поки воно чинне, не втручаємося.
  private easeDeepFill(goal: number, seconds: number) {
    const { uDeep } = this.shared;
    if (this.isExposureSet && uDeep.value !== this.deepFill) return;
    uDeep.value = this.deepFill = this.isExposureSet && Math.abs(goal - this.deepFill) > 0.002 ? easeExposure(this.deepFill, goal, seconds) : goal;
  }

  private readonly findClearInCut = (from: Vector3, to: Vector3) => {
    const [start, end] = [toMm(from), toMm(to)];
    const open = this.rock.skip(start, end, this.world.ground);
    if (open === end) return 0;
    const hit = this.space.findRayHit(open, end, this.cutaway.findTopLimit);
    return from.distanceTo(hit ? new Vector3(...hit.point).divideScalar(1000) : to);
  };

  private readonly findStrength = (flame: Vector3) => findFlameStrength(this.shared.uDaylight.value, this.volume?.readFlameSky(flame) ?? 0);

  /// Перший показ чекає на все: погляд героя й перший кадр потребують готового світла. Далі геометрія видна одразу, решта наздоганяє.
  private showLightAndGrass(showLight: () => void) {
    clearTimeout(this.lateWork);
    if (!this.volume) {
      showLight();
      this.growGrass();
      return;
    }
    this.lateWork = setTimeout(() => {
      showLight();
      this.lateWork = setTimeout(() => this.growGrass());
    }, LIGHT_DELAY_MS);
  }

  private showLight(nodes: readonly WorldNode[], runtime: WorldRuntime, isUnderground: boolean) {
    const next = buildLightVolume(nodes, runtime, findBounds(nodes), { isUnderground, daylight: this.shared.uDaylight.value, hasLampShadows: this.preset.hasLampShadows });
    this.volume?.dispose();
    this.volume = next;
    this.lamps.survey(next.findClear, (from, to) => this.space.findRayHit(toMm(from), toMm(to))?.supportId);
    this.contacts?.showProps(nodes, this.space, this.world.findPart);
    this.shared.uLight.value = next.light;
    this.shared.uOcclusion.value = next.occlusion;
    this.shared.uVolumeMin.value.copy(next.min);
    this.shared.uVolumeSize.value.copy(next.size);
    this.waters.mirror.show(nodes.filter((node): node is WaterNode => node.kind === "water"), this.space, next.readSky);
  }

  private growGrass() {
    if (this.groundKey === this.world.ground) return;
    this.clearGrass();
    this.groundKey = this.world.ground;
    const isCovered = (x: number, y: number, z: number) => this.volume!.readSky(x, y + 0.7, z) < 0.93 || this.space.listSurfaces(x * 1000, z * 1000).some((surface) => surface.y > y * 1000 + 25 && surface.y < y * 1000 + 700);
    this.grass = growGrass(this.world.ground, this.materials.solid, this.preset.grass, isCovered);
    if (this.grass.length) this.scene.add(...this.grass);
  }

  private clearGrass() {
    this.grass.forEach((mesh) => { mesh.removeFromParent(); mesh.dispose(); });
    (this.grass[0] as Mesh | undefined)?.geometry.dispose();
    this.grass = [];
  }
}

const toMm = ({ x, y, z }: Vector3): Vec3Mm => [x * 1000, y * 1000, z * 1000];

function findBounds(nodes: readonly WorldNode[]) {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = min.clone().negate();
  for (const node of nodes) {
    if (node.kind === "zone" || node.kind === "water") continue;
    const at = new Vector3(node.at[0] / 1000, node.at[1] / 1000, node.at[2] / 1000);
    if (node.kind === "terrain") {
      min.min(at).setY(Math.min(min.y, at.y + Math.min(...node.heights) / 1000));
      max.max(new Vector3(at.x + (node.columns * node.cell) / 1000, at.y + Math.max(...node.heights) / 1000, at.z + (node.rows * node.cell) / 1000));
      continue;
    }
    const height = "size" in node && Array.isArray(node.size) ? node.size[1] / 1000 : 2;
    min.min(at.clone().setY(at.y - (node.kind === "slab" || node.kind === "hatch" ? height : 0)));
    max.max(at.setY(at.y + height));
  }
  return Number.isFinite(min.x) ? { min, max } : { min: new Vector3(-16, -2, -16), max: new Vector3(16, 8, 16) };
}
