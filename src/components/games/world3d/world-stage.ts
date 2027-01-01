import { Group, MathUtils, PCFShadowMap, Scene, Vector3, type MeshStandardMaterial, type Object3D, type WebGLRenderer } from "three";
import { findPanReach } from "@/rules/world3d/camera-height";
import { listClosedDoors, openDoors } from "@/rules/world3d/movement/doors";
import { EMPTY_RUNTIME, findLitSettings, type WaterNode, type WorldDocument, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { findPropSize } from "@/rules/world3d/prop-size";
import { findPropSpec, type PropModel } from "@/rules/world3d/props";
import { findNodeSize } from "@/rules/world3d/solids";
import type { Vec3Mm } from "@/rules/world3d/units";
import { finishSteps, runSlice, type Steps } from "@/rules/world3d/movement/steps";
import { buildWorldSpace, isInsideVolume, type WorldSpace } from "@/rules/world3d/space";
import { findPropReach } from "@/rules/world3d/tilt";
import { Atmosphere } from "./atmosphere";
import { CameraRig } from "./camera-rig";
import { ContactShadows } from "./contact-shadows";
import { Cutaway, type CutawayFocus } from "./cutaway";
import { DepthFirst } from "./depth-first";
import { BlockPictures } from "./draw-pictures";
import { Underlay, type PictureSource } from "./draw-underlay";
import { easeExposure, easeGrade, findDeepFill, findExposure, findClearAir, findFlameStrength, findGrade, findHeroFill } from "./exposure";
import { growGrassSteps, listGrass, type Meadow } from "./foliage";
import { findClearing, findPitVolume } from "./lawn-clearings";
import type { Graphics } from "./graphics-presets";
import type { Ground } from "./build-terrain";
import { canKeepGround, GroundCache } from "./ground-cache";
import { LampSwitch } from "./lamp-switch";
import { Lamps, spareFixtures } from "./lamps";
import { buildLightVolumeSteps, type LightVolume } from "./light-volume";
import { openRenderer } from "./open-renderer";
import { PartStates } from "./part-states";
import { canPaintFrame, PostPipeline } from "./post";
import { Precipitation } from "./precipitation";
import { countArrivals } from "./prop-models";
import { RockCut } from "./rock-cut";
import type { Thrift } from "./session/frame-budget";
import { StillShadows } from "./still-shadows";
import { paintSurfaceTextures, type SurfaceTextures } from "./surface-textures";
import { Waters } from "./water";
import { awaitPrograms } from "./warm-programs";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial, type WorldKind, type WorldPass } from "./world-material";
import { WorldMesh } from "./world-mesh";

/// Скільки деталей мають фігури, істоти й ефекти.
export type Quality = Graphics["quality"];
/// Половина ділянки з тінню перед очима героя, у метрах.
const EYE_SHADOW = 24;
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
/// Скільки мілісекунд кадру віддаємо новому світлу: більше вже видно як ривок.
const LIGHT_SLICE_MS = 6;
/// Поки світу ще не видно, порція більша, але сторінка встигає відповісти на дотик.
const AHEAD_SLICE_MS = 40;
/// Не setTimeout: у схованій вкладці браузер розтягнув би кожну паузу до секунди.
const releaseThread = () => new Promise<void>((resolve) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); resolve(); };
  port2.postMessage(null);
});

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
  /// null — за героєм (гра); true чи false вирішив редактор.
  isCaveShown: boolean | null = null;
  isFocusVacant = false;
  isBuildingOccupied: CutawayFocus["isOccupied"];
  leaders: CutawayFocus["leaders"];
  readonly world: WorldMesh;
  private readonly underlay: Underlay;
  private readonly pictures: BlockPictures;
  /// Світ відкрив майстер: згори картинка мапи світить і в темній кімнаті.
  isMaster = false;
  readonly lamps: Lamps;
  private readonly lampSwitch: LampSwitch;
  /// Лише там, де лампи не кидають справжніх тіней.
  readonly contacts: ContactShadows | null;
  readonly materials;
  private readonly depthFirst: DepthFirst | null;
  private readonly groundCache: GroundCache | null;
  space: WorldSpace = buildWorldSpace([]);
  private runtime: WorldRuntime = EMPTY_RUNTIME;
  private walkable: WorldSpace | null = null;
  nodes: readonly WorldNode[] = [];
  volume: LightVolume | null = null;
  time = 0;
  readonly quality: Quality;
  /// 0 — нічого не ощадимо.
  thrift: Thrift = 0;
  private readonly atmosphere: Atmosphere;
  readonly waters: Waters;
  private readonly grass = new Group();
  private readonly rain: Precipitation;
  private readonly post: PostPipeline;
  private textures: SurfaceTextures | null = null;
  private meadow: Meadow | null = null;
  private grownNodes: readonly WorldNode[] | null = null;
  private grownCover: Underlay["cover"] = null;
  private grownGround: Ground | null = null;
  private grownLawn: Underlay["lawn"] = null;
  private grownSunless = false;
  private settingsKey = "";
  private sizeKey = "";
  private lateWork: ReturnType<typeof setTimeout> | undefined;
  private lateLight: Steps<void> | null = null;
  private latePictures: Steps<void> | null = null;
  private spin = 0;
  private frameCount = 0;
  private isUnderground = false;
  private deepFill = 0;
  private isExposureSet = false;
  seenArrivals = -1;
  private built: { document: WorldDocument; runtime: WorldRuntime } | null = null;

  constructor(canvas: HTMLCanvasElement, private readonly preset: Graphics) {
    this.quality = preset.quality;
    this.renderer = openRenderer({ canvas, antialias: false, alpha: false, depth: false, powerPreference: "high-performance", stencil: false });
    if (!canPaintFrame(this.renderer.extensions)) {
      this.renderer.dispose();
      throw new Error("Відеокарта не малює в шістнадцятибітні цілі");
    }
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    this.underlay = new Underlay(this.renderer, this.quality === "light" ? 1024 : 2048, preset.profile !== "economy");
    this.pictures = new BlockPictures(this.renderer, this.shared.uSurfaceColor, this.preset.sheets);
    const dressTerrain = (material: MeshStandardMaterial) => {
      this.rock.trim(material);
      this.underlay.print(material);
      if (this.preset.profile === "economy") material.defines!.STREWN = "";
    };
    const makeMaterial = (kind: WorldKind, pass?: WorldPass) => {
      const material = createWorldMaterial(this.shared, kind, pass);
      if (kind === "terrain") dressTerrain(material);
      else this.rock.hideLining(material);
      return material;
    };
    this.materials = { solid: makeMaterial("solid"), terrain: makeMaterial("terrain"), shadows: createShadowMaterials(this.shared) };
    spareFixtures(this.materials.shadows.distance);
    this.depthFirst = this.preset.isDepthFirst ? new DepthFirst(this.materials, makeMaterial) : null;
    if (this.depthFirst) this.scene.add(this.depthFirst.mesh);
    this.cutaway.skipRock = (from, to) => this.rock.skip(from, to, this.world.ground);
    this.cutaway.isFaceless = (node) => this.rock.isCutBehind(node, this.world.ground);
    this.cutaway.findRockAround = (wall) => this.rock.findRockAround(wall, this.world.ground);
    this.world = new WorldMesh(this.materials, this.quality === "light");
    this.world.findPicture = this.pictures.find;
    this.groundCache = this.depthFirst && canKeepGround(this.preset)
      ? new GroundCache({ renderer: this.renderer, scene: this.scene, land: this.world.land, terrain: this.materials.terrain, shared: this.shared, depthFirst: this.depthFirst, dress: dressTerrain, settle: this.settlePart })
      : null;
    const still = this.preset.hasLampShadows ? new StillShadows(this.renderer, [this.world.root, this.grass]) : undefined;
    this.lamps = new Lamps(this.preset.lamps, this.preset.hasLampShadows, this.preset.spareFlames, this.shared, still);
    this.contacts = this.preset.hasLampShadows ? null : new ContactShadows(this.shared.uParts);
    this.atmosphere = new Atmosphere(this.scene, this.shared, this.preset.sunShadow);
    this.waters = new Waters(this.shared, this.materials, this.quality === "light");
    this.rain = new Precipitation(this.shared, this.preset.drops);
    this.post = new PostPipeline(this.renderer, this.preset.hasShade, this.preset.samples);
    this.lampSwitch = new LampSwitch(this.lamps, {
      list: () => this.post.compileSteps(this.scene, this.rig.camera, this.depthFirst?.looks),
      // Кадри малюються далі, тож порожньої черги не дочекатися: досить, що закінчився один.
      wait: (sliceMs) => awaitPrograms(this.renderer, undefined, sliceMs, 1),
      countLights: () => void this.renderer.compile(new Group(), this.rig.camera, this.scene),
      compile: this.compileAll,
      draw: () => this.post.warm(this.scene, this.rig.camera),
    });
    this.shared.uParts.value = this.parts.texture;
    this.scene.add(this.world.root, this.grass, ...(still ? [still.seam] : []), this.world.turning, this.lamps.root, this.waters.root, this.rain.mesh);
    this.contacts?.placeAfter(this.world.root);
  }

  /// false — вхід скасовано, поки малювалися матеріали.
  /// Відомий наперед світ складаємо, поки їдуть атласи: тоді перший кадр не чекає ні на нього, ні на шейдери.
  async prepare(isCurrent: () => boolean, first?: { document: WorldDocument; runtime: WorldRuntime }): Promise<boolean> {
    this.pictures.show(first?.document.nodes ?? []);
    const [textures] = await Promise.all([paintSurfaceTextures(this.renderer, this.preset.sheets, isCurrent, this.pictures.layers), first && this.buildAhead(first, isCurrent)]);
    if (!textures) return false;
    this.textures = this.pictures.textures = textures;
    this.shared.uSurfaceColor.value = textures.color.texture;
    this.shared.uSurfaceDetail.value = textures.detail.texture;
    this.lamps.refreshShadows();
    return true;
  }

  show(document: WorldDocument, runtime: WorldRuntime) {
    const { built } = this;
    this.built = null;
    if (built?.document === document && built.runtime === runtime) return;
    finishSteps(this.arrange(document, runtime));
    this.showLight(this.lightWorld(document.nodes, runtime, this.isUnderground));
    void this.showUnderlay();
  }

  /// Кличуть після першого кадру: картинка мапи не затримує вхід. null — мапи в сцени немає.
  async showUnderlay(picture?: PictureSource) {
    if (!await this.underlay.load(picture)) return;
    this.lampSwitch.refresh();
    if (!this.meadow) return;
    const { lateLight } = this;
    this.lateLight = this.regrow(lateLight);
  }

  private *regrow(before: Steps<void> | null): Steps<void> {
    if (before) yield* before;
    yield* this.growMeadow(this.nodes);
  }

  /// Простір, яким ходять: двері без засува відчиняються дорогою, тож маршрут веде крізь них.
  get walkSpace(): WorldSpace {
    const doors = this.walkable ? [] : listClosedDoors(this.nodes, this.runtime);
    return (this.walkable ??= doors.length ? buildWorldSpace(this.nodes, openDoors(this.runtime, doors)) : this.space);
  }

  /// Усе, крім світла й трави.
  private *arrange(document: WorldDocument, runtime: WorldRuntime): Steps<void> {
    yield* this.arrangeGround(document, runtime);
    yield* this.arrangeAir(document, runtime);
  }

  private *arrangeGround(document: WorldDocument, runtime: WorldRuntime): Steps<void> {
    const { settings, nodes } = document;
    this.rig.reach = findPanReach(document);
    this.seenArrivals = countArrivals();
    this.nodes = nodes;
    this.underlay.show(settings);
    this.space = buildWorldSpace(nodes, runtime);
    this.runtime = runtime;
    this.walkable = null;
    this.pictures.show(nodes);
    this.world.isUnderground = settings.isUnderground;
    yield* this.world.showSteps(nodes, runtime);
    this.cutaway.show(nodes, this.world.findPart, runtime);
    this.rock.show(nodes, settings.isUnderground);
  }

  private *arrangeAir({ settings, nodes }: WorldDocument, runtime: WorldRuntime): Steps<void> {
    const litSettings = findLitSettings(settings, runtime);
    const settingsKey = JSON.stringify({ ...litSettings, underlay: null });
    if (settingsKey !== this.settingsKey) {
      this.settingsKey = settingsKey;
      this.atmosphere.apply(this.renderer, litSettings);
      this.rain.choose(litSettings.weather, settings.isUnderground);
      this.rain.thin(SAVINGS[this.thrift].drops);
      this.isUnderground = settings.isUnderground;
      this.isExposureSet = false;
      yield;
    }
    this.lamps.show(nodes, runtime);
    if (!this.volume) this.lampSwitch.setAtOnce();
    this.waters.show(nodes.filter((node): node is WaterNode => node.kind === "water"), this.world.ground);
  }

  /// Приїхали файли моделей.
  refreshModels() {
    this.world.refresh();
    this.lamps.refreshShadows();
  }

  takeShade: PostPipeline["takeShade"] = (depth, camera) => this.post.takeShade(depth, camera);
  /// Збирає шейдери всього, що вже стоїть у сцені: фігур, ефектів, тіней. Інакше перший кадр чекає кожен з них по черзі.
  settle = () => {
    this.lampSwitch.refresh();
    return this.textures && !this.frameCount ? this.lampSwitch.open() : this.compileAll();
  };
  private compileAll = () => this.post.compile(this.scene, this.rig.camera, this.depthFirst?.looks);
  settlePart = (part: readonly Object3D[]) => {
    this.lampSwitch.refresh();
    return this.post.compilePart(part, this.scene, this.rig.camera);
  };

  /// Крок якості полотна не чіпає: його зміна стирає кадр і чекає на всю чергу відеокарти. Менший кадр розтягує FINAL.
  /// Повертає, чи стерто полотно.
  resize(width: number, height: number, ratio: number, share = 1): boolean {
    const { full, shown: scale } = findRatio({ width, height, ratio, share }, this.preset);
    const key = `${width}:${height}:${full}`;
    const isErased = key !== this.sizeKey;
    this.sizeKey = key;
    if (isErased) this.renderer.setDrawingBufferSize(width, height, full);
    this.post.resize(Math.round(width * scale), Math.round(height * scale), full >= DENSE_RATIO ? Math.min(2, this.preset.samples) : this.preset.samples);
    this.rig.resize(width / Math.max(1, height));
    return isErased;
  }

  get isPrecipitating(): boolean {
    return this.rain.mesh.visible;
  }

  /// Діє з наступного кадру: лампи гаснуть, тінь у кутках тане, нічого не блимає.
  save(thrift: Thrift) {
    this.thrift = thrift;
    this.lamps.limit = Math.ceil(this.preset.lamps * SAVINGS[thrift].lamps);
    this.rain.thin(SAVINGS[thrift].drops);
  }

  render(seconds: number) {
    this.lampSwitch.update(seconds);
    const { sunEvery, shade } = SAVINGS[this.thrift];
    if (this.lateLight && !this.world.land.isBusy && runSlice(this.lateLight, LIGHT_SLICE_MS)) this.lateLight = null;
    if (!this.lateLight && this.latePictures && runSlice(this.latePictures, LIGHT_SLICE_MS)) this.latePictures = null;
    this.time += seconds;
    this.spin += seconds * 0.42;
    this.shared.uTime.value = this.time;
    const { now, camera } = this.rig;
    const isLeafMoving = this.world.animate(seconds, this.spin, camera.position);
    this.groundCache?.update({ seconds, eye: camera.position, target: now.target, distance: now.distance, isInEyes: this.rig.isInEyes, isQuiet: !this.lateLight && !this.world.land.isBusy, nodes: this.nodes });
    const at: Vec3Mm = this.focus ?? [now.target.x * 1000, now.target.y * 1000, now.target.z * 1000];
    this.showCaveInside(at);
    this.rock.update(at, camera.position, this.world.ground, this.cutaway.isWhole);
    this.cutaway.update({ at, camera: camera.position, distance: now.distance, leaders: this.leaders, isVacant: this.isFocusVacant, isOccupied: this.isBuildingOccupied }, this.space, seconds);
    this.lamps.update({ camera, target: now.target, findClear: this.findClearInCut, findTopLimit: this.cutaway.findTopLimit }, seconds, this.time, this.findStrength);
    if (isLeafMoving) this.lamps.refreshShadows();
    else this.cutaway.shadeNews.forEach((at) => this.lamps.refreshShadows(at));
    for (const wheel of this.world.turning.children) this.lamps.refreshTurning(wheel, wheel.children[0].position.y);
    this.rain.follow(camera.position.clone().lerp(now.target, 0.45));
    if (this.frameCount++ % sunEvery === 0) this.aimSun();
    this.adaptExposure(seconds);
    this.shared.uMasterGlow.value = this.underlay.glow({ isMaster: this.isMaster, isInEyes: this.rig.isInEyes });
    this.post.shadeShare = Math.abs(this.post.shadeShare - shade) < 0.01 ? shade : MathUtils.damp(this.post.shadeShare, shade, 4, seconds);
    this.waters.mirror.update({ renderer: this.renderer, scene: this.scene, shown: [this.world.root, this.world.turning, this.lamps.root], parts: this.shared.uParts, focus: now.target, seconds });
    this.renderer.info.reset();
    this.post.render(this.scene, camera, this.time);
    if (!this.latePictures && this.pictures.advance()) this.latePictures = this.showPictures();
  }

  /// Редактор знімає лише верх над залами; за героєм у печері ще й зрізається ближній схил.
  private showCaveInside(at: Vec3Mm) {
    this.rock.isInside = this.isCaveShown === null && this.world.land.isUnderHill(at);
    const isShown = this.isCaveShown ?? this.rock.isInside;
    this.rock.findHiddenLid = isShown ? this.findLidHeight : null;
    for (const patch of this.grass.children) patch.visible = !isShown || !patch.userData.isOnRoof;
    if (this.world.land.showInside(isShown)) this.lamps.refreshShadows();
  }

  private readonly findLidHeight = (x: number, z: number) => this.world.land.findLidHeight(x, z);

  private readonly isOnCaveRoof = (x: number, y: number, z: number) => y > (this.findLidHeight(x, z) ?? Infinity) - ROOF_SLACK;

  private *showPictures(): Steps<void> {
    yield* this.world.catchUp();
    this.lamps.refreshShadows();
  }

  dispose() {
    this.dropLateLight();
    [this.groundCache, this.depthFirst, this.world, this.lamps, this.contacts, this.atmosphere, this.waters, this.rain, this.post, this.parts, this.underlay, this.pictures, this.textures, this.volume].forEach((part) => part?.dispose());
    this.showMeadow(null);
    this.materials.solid.dispose();
    this.materials.terrain.dispose();
    this.materials.shadows.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /// Покинуте складання вичерпує lateLight: це роблять і закриття сцени, і показ іншого світу.
  private async buildAhead(first: { document: WorldDocument; runtime: WorldRuntime }, isCurrent: () => boolean) {
    this.atmosphere.warm(this.renderer);
    // Не вийшло наперед — небо збере своє саме, як і без прогріву.
    const skyReady = awaitPrograms(this.renderer).catch(() => undefined);
    const ground = this.arrangeGround(first.document, first.runtime);
    if (!await this.runAhead(ground, isCurrent)) return;
    await skyReady;
    if (this.lateLight !== ground || !await this.runAhead(this.finishWorld(first), isCurrent)) return;
    this.lateLight = null;
    this.built = first;
    this.settle().catch(() => undefined);
  }

  private async runAhead(steps: Steps<void>, isCurrent: () => boolean) {
    this.lateLight = steps;
    do {
      await releaseThread();
      if (this.lateLight !== steps || !isCurrent()) return false;
    } while (!runSlice(steps, AHEAD_SLICE_MS));
    return true;
  }

  /// Матеріали вже всі стоять, а світло й трава рахуються ще секунди: відеокарта збирає шейдери тим часом. Збій покаже останній settle.
  private *finishWorld({ document, runtime }: { document: WorldDocument; runtime: WorldRuntime }): Steps<void> {
    yield* this.arrangeAir(document, runtime);
    yield;
    this.settle().catch(() => undefined);
    void this.groundCache?.warm();
    yield;
    yield* this.lightWorld(document.nodes, runtime, this.isUnderground);
  }

  /// Очима героя тінь потрібна там, куди він дивиться: довкола нього самого вона закінчується за шістнадцять кроків, і далина стоїть без опори.
  private aimSun() {
    const { now, camera } = this.rig;
    if (!this.rig.isInEyes) return this.atmosphere.aimSun(now.target, now.distance * 1.15);
    const ahead = camera.getWorldDirection(new Vector3()).setY(0).normalize().multiplyScalar(EYE_SHADOW * 0.7);
    this.atmosphere.aimSun(ahead.add(now.target), EYE_SHADOW);
  }

  /// Після перерви в кадрах: усе, що кидає тінь, могло змінитися.
  refreshShadows() {
    this.lamps.refreshShadows();
    this.aimSun();
  }

  private adaptExposure(seconds: number) {
    const { sky } = this.atmosphere;
    if (!sky || !this.volume) return;
    const { isInEyes } = this.rig;
    const { x, y, z } = isInEyes ? this.rig.camera.position : this.rig.now.target;
    const goal = findExposure({ sky, isUnderground: this.isUnderground, isInEyes, isSunken: y < SUNKEN_BELOW, open: this.volume.readSky(x, y, z), glow: this.volume.readGlow(x, y, z) });
    this.post.exposure = this.isExposureSet ? easeExposure(this.post.exposure, goal, seconds) : goal;
    this.easeDeepFill(findDeepFill(sky, { isUnderground: this.isUnderground, isWhole: isInEyes, daylight: this.shared.uDaylight.value }), seconds);
    const grade = findGrade(sky, { isUnderground: this.isUnderground, daylight: this.shared.uDaylight.value, open: isInEyes ? this.volume.readSky(x, y, z) : 1 });
    this.post.grade = this.isExposureSet ? easeGrade(this.post.grade, grade, seconds) : grade;
    this.shared.uFogClear.value = findClearAir(this.rig.camera.position.y - this.rig.now.target.y, sky.veil);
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

  /// Перший показ чекає на все: погляд героя й перший кадр потребують готового світла. Далі геометрія видна одразу, а світло наздоганяє порціями між кадрами.
  private showLight(steps: Steps<void>) {
    this.dropLateLight();
    if (!this.volume) return finishSteps(steps);
    this.lateWork = setTimeout(() => { this.lateLight = steps; }, LIGHT_DELAY_MS);
  }

  private dropLateLight() {
    clearTimeout(this.lateWork);
    this.lateLight = null;
  }

  /// Старе світло лишається на екрані, доки нове не готове цілком.
  private *lightWorld(nodes: readonly WorldNode[], runtime: WorldRuntime, isUnderground: boolean): Steps<void> {
    this.takeLight(yield* buildLightVolumeSteps(nodes, runtime, findBounds(nodes), { isUnderground, daylight: this.shared.uDaylight.value }), nodes);
    yield;
    yield* this.growMeadow(nodes);
  }

  private takeLight(next: LightVolume, nodes: readonly WorldNode[]) {
    this.volume?.dispose();
    this.volume = next;
    /// Доки світла не було, трава й вода чекають готової землі: пізньою вона буває лише далі.
    this.world.land.isLate = true;
    this.lamps.survey(next.findClear, (from, to) => this.space.findRayHit(toMm(from), toMm(to))?.supportId);
    this.contacts?.showProps(nodes, this.space, this.world.findPart);
    this.shared.uLight.value = next.light;
    this.shared.uOcclusion.value = next.occlusion;
    this.shared.uVolumeMin.value.copy(next.min);
    this.shared.uVolumeSize.value.copy(next.size);
    this.waters.mirror.show(nodes.filter((node): node is WaterNode => node.kind === "water"), this.space, next.readSky);
  }

  /// Стара трава стоїть, доки не виросла нова. Відчинені двері чи запалена свічка її не чіпають.
  private *growMeadow(nodes: readonly WorldNode[]): Steps<void> {
    const { world: { land: { open: ground } }, underlay: { cover, lawn, isCovering } } = this;
    if (this.grownGround === ground && this.grownNodes === nodes && this.grownCover === cover && this.grownLawn === lawn && this.grownSunless === this.isUnderground) return;
    /// Килим чи калюжа з 2D-мапи тонші за запас на нерівності землі.
    const pictured = new Set(nodes.flatMap((node) => (node.kind === "block" && node.picture ? node.id : [])));
    const isCovered = (x: number, y: number, z: number) => isCovering(x, y, z) || this.volume!.readSky(x, y + 0.7, z) < 0.93 || this.space.listSurfaces(x * 1000, z * 1000).some((surface) => surface.y > y * 1000 + (pictured.has(surface.supportId) ? 0 : 25) && surface.y < y * 1000 + 700);
    /// Річ відсіває рослини вже після підрахунку густоти: решта луки стоїть, де стояла.
    const laid = [...nodes.flatMap(findBottomVolume), ...nodes.flatMap(findPitVolume)];
    const sown = this.underlay.sow(ground);
    const clearings = sown.findMown ? nodes.flatMap(findClearing) : [];
    const isPaved = (x: number, y: number, z: number) => isCovering(x, y, z) || [...laid, ...(sown.findMown?.(x, z) ? clearings : [])].some((volume) => isInsideVolume(volume, [x * 1000, y * 1000, z * 1000]));
    this.showMeadow(yield* growGrassSteps(sown, this.materials.solid, this.preset.grass, isCovered, (this.grownLawn === lawn && (!lawn || this.grownCover === cover) && this.meadow) || undefined, isPaved, this.isOnCaveRoof, this.isUnderground));
    this.grownGround = ground;
    this.grownNodes = nodes;
    this.grownCover = cover;
    this.grownLawn = lawn;
    this.grownSunless = this.isUnderground;
  }

  /// Незачеплена правкою латка в обох та сама.
  private showMeadow(next: Meadow | null) {
    const [old, grown] = [this.meadow, next].map((meadow) => new Set(meadow ? listGrass(meadow) : []));
    for (const mesh of old) if (!grown.has(mesh)) mesh.removeFromParent().dispose();
    for (const mesh of grown) if (!old.has(mesh)) this.grass.add(mesh);
    this.lamps.refreshShadows();
    this.meadow = next;
  }
}

/// Брила чи кущ на склепінні сидять трохи нижче за саму землю.
const ROOF_SLACK = 0.5;

/// Стоять на землі всім дном, але не витоптують її догола, як діжка, скриня чи човен. Під возом, столом чи лавою трава росте й далі.
const FULL_BOTTOMED: ReadonlySet<string> = new Set<PropModel>([
  "sack", "openSack", "grainSack", "sackPile", "saltSacks", "arrowBarrel", "jug", "urn", "basket", "bucket", "ropeCoil", "gardenBed",
]);

/// Таке ж дно в килима, шкури, соломи чи спальника: річ без тіла, що лежить пластом.
function isFullBottomed(model: string) {
  const spec = findPropSpec(model);
  return FULL_BOTTOMED.has(model) || (spec?.body === "none" && spec.size[1] <= Math.min(spec.size[0], spec.size[2]) / 4);
}

/// Донизу — той самий запас, що й під поверхнями.
function findBottomVolume(node: WorldNode) {
  if (node.kind !== "prop" || !isFullBottomed(node.model)) return [];
  const { x, y, z } = findPropReach(findPropSize(node), node.tilt);
  return [{ at: [node.at[0], node.at[1] + y[0] - 600, node.at[2]] as Vec3Mm, yaw: node.yaw, size: [x[1] - x[0], y[1] - y[0] + 600, z[1] - z[0]] as Vec3Mm }];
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
    const height = (findNodeSize(node)?.[1] ?? 2000) / 1000;
    min.min(at.clone().setY(at.y - (node.kind === "slab" || node.kind === "hatch" ? height : 0)));
    max.max(at.setY(at.y + height));
  }
  return Number.isFinite(min.x) ? { min, max } : { min: new Vector3(-16, -2, -16), max: new Vector3(16, 8, 16) };
}
