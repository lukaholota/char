import { BoxGeometry, Color, Group, InstancedBufferGeometry, Mesh, Skeleton, SkinnedMesh, Vector3, type DataTexture, type IUniform } from "three";
import type { EffectPalette } from "@/rules/world3d/spells/effect-steps";
import type { EffectSchedule } from "@/rules/world3d/spells/effect-timing";
import type { SpellVolume } from "@/rules/world3d/volumes";
import type { WorldBase } from "../session/world-extension";
import type { CrewActor } from "../actors/actor-crew";
import { ReachMap, toMeters } from "../spell-field";
import { buildBodySamples } from "./body-figure";
import { BodyShapes } from "./body-shapes";
import { EffectBlocks } from "./effect-blocks";
import { EffectClock } from "./effect-clock";
import { EffectBands } from "./effect-bands";
import { EffectBreakers } from "./effect-breakers";
import { EffectClouds } from "./effect-clouds";
import { EffectCrystals } from "./effect-crystals";
import type { EffectCue, EffectTarget } from "./effect-cue";
import { EffectFlames } from "./effect-flames";
import { EffectFlash } from "./effect-flash";
import { paintEffectNoise } from "./effect-noise";
import { EffectGhosts } from "./effect-ghosts";
import { EffectGlobes } from "./effect-globes";
import { EffectWhirlpools } from "./effect-whirlpools";
import { EffectMires } from "./effect-mires";
import { EffectGusts } from "./effect-gusts";
import { EffectLiquids } from "./effect-liquids";
import { EffectPlants } from "./effect-plants";
import { EffectProps } from "./effect-props";
import { EffectPools } from "./effect-pools";
import { EffectRibbons } from "./effect-ribbons";
import { EffectRifts } from "./effect-rifts";
import { EffectSigns } from "./effect-signs";
import { EffectSparks } from "./effect-sparks";
import { EffectSpirits } from "./effect-spirits";
import { EffectSurfaces } from "./effect-surfaces";
import { EffectSwarms } from "./effect-swarms";
import { EffectThreads } from "./effect-threads";
import { EffectVolumes } from "./effect-volumes";
import { EffectWard } from "./effect-ward";
import { EffectWashes } from "./effect-washes";
import { EffectWords } from "./effect-words";
import { DoubleFigure } from "./double-figure";
import { createGhostSample } from "./ghost-figure";
import { VanishFigure } from "./vanish-figure";
import { VeilFigure, type SkinChange } from "./veil-figure";
import { SceneDepth } from "./scene-depth";

const FLASH_MAPS = 6;
const SAME_FLASH_PLACE = 0.4;
const OWN_REACH = 1.1;
const NEARBY_METERS = 6;
const FOOT = 0.3048;
/// Один показ на сцені: коли почався, звідки, куди й на що перетворено подію.
export type EffectBase = Pick<WorldBase, "stage" | "crew" | "quality" | "isCalm" | "wake">;
export type EffectShow = {
  cue: EffectCue; schedule: EffectSchedule; startAt: number; from: Vector3; findPalm: () => Vector3; findNearby: () => Vector3[]; origin: Vector3; towards: Vector3; center: Vector3; volume: SpellVolume | null; reach: ReachMap | null;
  marks: readonly { target: EffectTarget | null; point: Vector3; impactAt: number }[];
  palette: EffectPalette; colors: Record<keyof EffectPalette, Color>; roll: () => number; isCalm: boolean;
};

/// Те, що рухає сцена, а не відеокарта: аура за героєм, пелена на тілі.
export type EffectTask = { until: number; step: (now: number) => void; stop?: () => void };

/// Усі запаси частинок, стрічок і обʼємів. Створюються раз на світ, показ лише займає вільні місця.
export class EffectStage {
  readonly clock = new EffectClock();
  readonly depth: SceneDepth;
  readonly flash: EffectFlash;
  readonly clouds: EffectClouds;
  readonly volumes: EffectVolumes;
  readonly sparks: EffectSparks;
  readonly ribbons: EffectRibbons;
  readonly washes: EffectWashes;
  readonly crystals: EffectCrystals;
  readonly flames: EffectFlames;
  readonly plants: EffectPlants;
  readonly surfaces: EffectSurfaces;
  readonly ward: EffectWard;
  readonly spirits: EffectSpirits;
  readonly ghosts: EffectGhosts;
  readonly words: EffectWords;
  readonly props: EffectProps;
  readonly swarms: EffectSwarms;
  readonly bands: EffectBands;
  readonly threads: EffectThreads;
  readonly liquids: EffectLiquids;
  readonly breakers: EffectBreakers;
  readonly globes: EffectGlobes;
  readonly whirlpools: EffectWhirlpools;
  readonly mires: EffectMires;
  readonly gusts: EffectGusts;
  readonly pools: EffectPools;
  readonly signs: EffectSigns;
  readonly blocks: EffectBlocks;
  readonly rifts: EffectRifts;
  readonly bodies: BodyShapes;
  readonly bodyUniforms: Record<string, IUniform>;
  private readonly bodySamples: ReturnType<typeof buildBodySamples>;
  readonly noise = paintEffectNoise();
  private readonly reaches: { map: ReachMap; until: number }[] = [];
  private readonly flashReaches = Array.from({ length: FLASH_MAPS }, () => ({ map: new ReachMap(48, 24), at: null as Vector3 | null, meters: 0 }));
  private nextFlash = 0;
  readonly skinUniforms: SkinChange["uniforms"];
  readonly doubleUniforms: Record<string, IUniform>;
  private readonly veilSample: ReturnType<typeof buildVeilSample>;
  private readonly doubleSample: ReturnType<typeof buildDoubleSample>;
  private readonly ghostSample: ReturnType<typeof createGhostSample>;
  private owner = 0;
  private lastOwner = 0;
  private tasks: (EffectTask & { owner: number })[] = [];
  private waiting: { at: number; release: () => void; owner: number }[] = [];
  /// Програми, яких відеокарта ще не малювала, найважчі останні. Меші одного гурту ділять програму.
  private cold: Mesh[][];
  private warming: Mesh | null = null;
  isWarm = false;
  private isDepthKept = false;

  constructor(readonly base: EffectBase) {
    const { shared, scene } = base.stage;
    const isLight = base.quality === "light";
    this.skinUniforms = { ...shared, uNoise: { value: this.noise } };
    this.veilSample = buildVeilSample(this.skinUniforms);
    this.flash = new EffectFlash(shared, this.clock);
    this.depth = new SceneDepth(!isLight, base.stage.takeShade);
    this.clouds = new EffectClouds(shared, this.clock, this.depth, this.noise, { isLight, isCalm: base.isCalm });
    this.volumes = new EffectVolumes(shared, this.clock, this.depth, this.noise, { isLight, isCalm: base.isCalm });
    this.sparks = new EffectSparks(shared, this.clock, this.depth, this.noise, isLight);
    this.ribbons = new EffectRibbons(shared, this.clock, this.depth, this.noise, base.isCalm);
    this.washes = new EffectWashes(shared, this.clock, this.depth, this.noise, base.isCalm);
    this.crystals = new EffectCrystals(this.clock, shared, this.depth, this.noise);
    this.flames = new EffectFlames(this.clock, shared, this.depth, this.noise);
    this.plants = new EffectPlants(this.clock, shared, this.depth, this.noise);
    this.surfaces = new EffectSurfaces(this.clock, shared, this.depth, this.noise, base.isCalm);
    this.ward = new EffectWard(this.clock);
    this.spirits = new EffectSpirits(shared.uDaylight, this.clock, this.noise, base.isCalm);
    this.ghosts = new EffectGhosts(shared.uDaylight, this.clock, base.isCalm);
    this.words = new EffectWords(this.clock, this.noise);
    this.props = new EffectProps(this.clock, shared, this.depth, this.noise);
    this.swarms = new EffectSwarms(this.clock, shared, this.depth, this.noise);
    this.bands = new EffectBands(this.clock, shared, this.depth, this.noise);
    const tools = { shared, clock: this.clock, depth: this.depth, noise: this.noise };
    this.threads = new EffectThreads(this.clock, shared, this.depth);
    this.liquids = new EffectLiquids(this.clock, shared, this.depth, this.noise);
    this.breakers = new EffectBreakers(this.clock, shared, this.depth, this.noise, base.isCalm);
    this.globes = new EffectGlobes(this.clock, shared, this.depth, this.noise);
    this.whirlpools = new EffectWhirlpools(this.clock, shared, this.depth, this.noise);
    this.mires = new EffectMires(this.clock, shared, this.depth, this.noise);
    this.gusts = new EffectGusts(this.clock, shared, this.depth, this.noise);
    this.pools = new EffectPools(tools);
    this.signs = new EffectSigns(tools);
    this.blocks = new EffectBlocks(this.clock, shared, this.noise, base.isCalm);
    this.rifts = new EffectRifts(this.clock, shared, this.depth, this.noise, base.isCalm);
    this.doubleUniforms = { uNoise: { value: this.noise }, uNow: this.clock.now, uFlow: { value: base.isCalm ? 0 : 1 }, uDaylight: shared.uDaylight };
    this.doubleSample = buildDoubleSample(this.doubleUniforms);
    this.ghostSample = createGhostSample(this.doubleUniforms);
    this.bodies = new BodyShapes(base.quality);
    this.bodyUniforms = { ...shared, ...this.doubleUniforms };
    this.bodySamples = buildBodySamples(this.bodyUniforms);
    this.depth.mesh.visible = false;
    this.cold = [...this.listPools().flatMap((pool) => ("groups" in pool ? pool.groups : pool.meshes.map((mesh): Mesh[] => [mesh]))), [...this.pools.meshes], [...this.signs.meshes], [...this.washes.meshes], [this.ghostSample], ...this.volumes.groups, [...this.clouds.meshes]];
    scene.add(...this.listMeshes(), this.veilSample.root, this.doubleSample.root, this.bodySamples.root);
  }

  /// Та сама міра, що й у правил: промені від початку зони до першої суцільної перешкоди.
  measureReach(volume: SpellVolume, until: number): ReachMap {
    let free = this.reaches.find((known) => known.until < this.clock.now.value);
    if (!free) this.reaches.push(free = { map: new ReachMap(), until });
    free.until = until;
    free.map.measure(this.base.stage.space, volume);
    return free.map;
  }

  /// Мірка зони — десятки мілісекунд на слабкому процесорі, тож рахуємо її під замах, а не в кадрі вильоту. Місце лишається вільним, і показ бере його ж.
  measureAhead(volume: SpellVolume) {
    this.measureReach(volume, -1);
  }

  /// Спалах не світить крізь стіну: у кожного місця своя, грубша мірка на всю дальність світла.
  measureFlash(at: Vector3, meters: number): DataTexture {
    const known = this.flashReaches.find((place) => place.at && place.meters === meters && place.at.distanceTo(at) < SAME_FLASH_PLACE);
    if (known) return known.map.texture;
    const place = this.flashReaches[this.nextFlash];
    this.nextFlash = (this.nextFlash + 1) % FLASH_MAPS;
    [place.at, place.meters] = [at.clone(), meters];
    place.map.measure(this.base.stage.space, { shape: "sphere", origin: [at.x * 1000, at.y * 1000, at.z * 1000], sizeFeet: meters / FOOT });
    return place.map.texture;
  }

  moveAura({ reach }: EffectShow, volume: SpellVolume, at: Vector3, isMoving: boolean) {
    if (!reach) return;
    if (!isMoving) reach.measure(this.base.stage.space, volume, [at.x * 1000, at.y * 1000, at.z * 1000]);
    this.washes.move(reach.texture, at, isMoving ? this.flash.openReach : reach.texture);
  }

  findReach(show: EffectShow): DataTexture {
    return show.reach?.texture ?? this.flash.openReach;
  }

  flush() {
    this.listPools().forEach((pool) => pool.flush());
    this.drawOwnCold();
    this.depth.mesh.visible = true;
  }

  /// Аури теж читають знімок глибини: поки стоїть хоч одна, він живе й між показами.
  keepDepth(isKept: boolean) {
    const wasKept = this.isDepthKept;
    this.isDepthKept = isKept;
    if (isKept) this.depth.mesh.visible = true;
    else if (wasKept && !this.clock.isBusy) this.dropDepth();
  }

  update(seconds: number): boolean {
    if (!this.clock.isBusy) return !this.isWarm && this.warmNext();
    this.clock.step(seconds);
    if (!this.clock.isBusy) { this.clear(); return false; }
    this.releaseWaiting();
    this.drawOwnCold();
    [this.flash, this.clouds, this.volumes, this.washes, this.pools, this.signs].forEach((layer) => layer.update());
    this.runTasks();
    [this.washes, this.pools, this.signs, this.clouds, this.volumes].forEach((layer) => layer.coat(this.base.crew.list()));
    return true;
  }

  /// Усе, що `part` поставить на сцену, належить одному показу.
  stageShow(part: () => void): number {
    this.pauseWarming();
    this.lastOwner += 1;
    this.stageAs(this.lastOwner, part);
    return this.lastOwner;
  }

  cancel(owner: number) {
    this.tasks.filter((task) => task.owner === owner).forEach((task) => task.stop?.());
    this.tasks = this.tasks.filter((task) => task.owner !== owner);
    this.waiting = this.waiting.filter((held) => held.owner !== owner);
    this.listOwned().forEach((layer) => layer.erase(owner));
  }

  clear() {
    this.tasks.forEach((task) => task.stop?.());
    this.tasks = [];
    this.waiting = [];
    this.reaches.forEach((known) => { known.until = -1; });
    this.flashReaches.forEach((place) => { place.at = null; });
    this.listOwned().forEach((layer) => layer.clear());
    if (!this.isDepthKept) this.dropDepth();
    this.clock.reset();
  }

  dispose() {
    this.clear();
    this.veilSample.dispose();
    this.doubleSample.dispose();
    [this.ghostSample.geometry, this.ghostSample.material].forEach((part) => part.dispose());
    this.bodySamples.dispose();
    this.bodies.dispose();
    this.flashReaches.forEach(({ map }) => map.dispose());
    this.listMeshes().forEach((mesh) => mesh.removeFromParent());
    [this.depth, this.noise, ...this.listOwned(), ...this.reaches.map(({ map }) => map)].forEach((layer) => layer.dispose());
  }

  wait(at: number, release: () => void) {
    this.waiting.push({ at, release, owner: this.owner });
  }

  follow(task: EffectTask) {
    this.tasks.push({ ...task, owner: this.owner });
  }

  findActor(point: Vector3): CrewActor | null {
    const near = (actor: CrewActor) => Math.hypot(actor.spot.x - point.x, actor.spot.z - point.z) + Math.max(0, Math.abs(actor.spot.y + actor.figure.height / 2 - point.y) - actor.figure.height);
    return this.base.crew.list().filter((actor) => near(actor) < OWN_REACH).sort((left, right) => near(left) - near(right))[0] ?? null;
  }

  /// Груди всіх, хто стоїть поруч із тим, хто в цій точці, крім нього самого.
  listNearby(point: Vector3): Vector3[] {
    const own = this.findActor(point);
    return this.base.crew.list()
      .filter((actor) => actor !== own && Math.hypot(actor.spot.x - point.x, actor.spot.z - point.z) < NEARBY_METERS)
      .map(({ spot, figure }) => spot.clone().setY(spot.y + figure.height * 0.65));
  }

  findHead(point: Vector3): Vector3 {
    const actor = this.findActor(point);
    return actor ? actor.spot.clone().setY(actor.spot.y + actor.figure.height * 0.9) : point.clone().setY(point.y + 0.3);
  }

  findFloor(point: Vector3): Vector3 {
    const floors = this.base.stage.space.listSurfaces(point.x * 1000, point.z * 1000).map(({ y }) => y / 1000).filter((y) => y < point.y + 0.4);
    return point.clone().setY(floors.length ? Math.max(...floors) : point.y);
  }

  /// Лише справжній малюнок у ціль світу змушує відеокарту закінчити програму, тож до першого вибуху малюємо їх невидимими, по одній за кадр. Хмару малює знімок глибини.
  private warmNext(): boolean {
    const [group] = this.cold;
    if (!group) {
      this.isWarm = true;
      if (!this.isDepthKept) this.dropDepth();
      /// Ще один кадр: зони й аури, що чекали кінця прогріву, нагадають про себе саме в ньому.
      return true;
    }
    const [mesh] = group;
    if (mesh.geometry instanceof InstancedBufferGeometry) mesh.geometry.instanceCount = 1;
    else mesh.scale.setScalar(0);
    this.depth.mesh.visible = mesh.visible = true;
    this.warming = mesh;
    this.awaitDrawing(group, () => this.pauseWarming());
    return true;
  }

  private pauseWarming() {
    if (!this.warming) return;
    this.warming.visible = false;
    this.warming.onAfterRender = () => undefined;
    this.warming = null;
  }

  /// Показ, що випередив прогрів, бере лише свої програми, по одній за кадр. Хмара перша: її малює знімок глибини, і шар її не ховає.
  private drawOwnCold() {
    const [next, ...rest] = this.cold.filter((group) => group.some(({ visible }) => visible)).reverse();
    rest.flat().forEach(({ layers }) => layers.disableAll());
    if (next) this.awaitDrawing(next);
  }

  private awaitDrawing(group: Mesh[], onDrawn?: () => void) {
    group.forEach(({ layers }) => layers.enable(0));
    const mesh = group.find(({ visible }) => visible)!;
    mesh.onAfterRender = () => {
      mesh.onAfterRender = () => undefined;
      this.cold = this.cold.filter((other) => other !== group);
      onDrawn?.();
    };
  }

  private dropDepth() {
    this.depth.clear();
    this.depth.mesh.visible = false;
  }

  private releaseWaiting() {
    const due = this.waiting.filter(({ at }) => at <= this.clock.now.value);
    if (!due.length) return;
    this.waiting = this.waiting.filter((held) => !due.includes(held));
    due.forEach(({ release, owner }) => this.stageAs(owner, release));
    this.flush();
  }

  private runTasks() {
    const now = this.clock.now.value;
    this.tasks = this.tasks.filter((task) => {
      if (now < task.until) { this.stageAs(task.owner, () => task.step(now)); return true; }
      task.stop?.();
      return false;
    });
  }

  private stageAs(owner: number, part: () => void) {
    this.owner = owner;
    this.listOwned().forEach((layer) => { layer.owner = owner; });
    part();
    this.owner = 0;
    this.listOwned().forEach((layer) => { layer.owner = 0; });
  }

  private listOwned() {
    return [this.flash, this.clouds, this.volumes, this.washes, this.pools, this.signs, ...this.listPools()];
  }

  private listPools() {
    return [this.sparks, this.ribbons, this.crystals, this.plants, this.flames, this.surfaces, this.ward, this.spirits, this.ghosts, this.words, this.props, this.swarms, this.bands, this.threads, this.liquids, this.breakers, this.globes, this.whirlpools, this.mires, this.gusts, this.blocks, this.rifts];
  }

  private listMeshes() {
    return [this.depth.mesh, this.ghostSample, ...this.clouds.meshes, ...this.volumes.meshes, ...this.washes.meshes, ...this.pools.meshes, ...this.signs.meshes, ...this.listPools().flatMap((pool) => pool.meshes)];
  }
}

export const findVolumeCenter = (volume: SpellVolume) => toMeters(volume.origin);

/// Пелена й зникнення одягають і фігурку, і тіло зі скелетом, а це різні програми. Схований зразок збирають разом зі сценою, а не посеред кадру.
function buildVeilSample(skinUniforms: SkinChange["uniforms"]) {
  const root = new Group();
  const skinned = new SkinnedMesh();
  skinned.bind(new Skeleton([]));
  /// Без нормалей у зразку зібралася б інша програма, ніж потрібна справжнім тілам.
  const shape = new BoxGeometry();
  skinned.geometry = shape;
  const bodies = [new Mesh(shape), skinned];
  root.visible = false;
  root.add(...bodies);
  const white = { core: "#ffffff", body: "#ffffff", edge: "#ffffff", dark: "#000000" };
  const changes = (["body", "weapon"] as const).map((on): SkinChange => ({ step: { pattern: "whole", course: "spots", on, cover: 1, glow: 0 }, seed: 0, isCalm: false, uniforms: skinUniforms }));
  const veils = [undefined, ...changes].map((change) => new VeilFigure(root, 0, 1, white, undefined, change));
  const vanish = new VanishFigure(root, { floor: 0, height: 1, edge: white.edge, isFromTop: false, uniforms: skinUniforms });
  vanish.hide(0.5);
  root.remove(...bodies);
  return { root, dispose: () => { root.removeFromParent(); [...veils, vanish].forEach((veil) => veil.dispose()); } };
}

/// Те саме для тіні й привида: фарба двійника теж має бути зібрана наперед для тіл зі скелетом і без.
function buildDoubleSample(uniforms: Record<string, IUniform>) {
  const figure = new Group();
  const skinned = new SkinnedMesh();
  skinned.bind(new Skeleton([]));
  const shape = new BoxGeometry();
  skinned.geometry = shape;
  figure.add(new Mesh(shape), skinned);
  const white = { core: "#ffffff", body: "#ffffff", edge: "#ffffff", dark: "#000000" };
  const double = new DoubleFigure(figure, { look: "shadow", pose: "live", glow: 0 }, white, 0, uniforms);
  double.root.visible = false;
  return double;
}
