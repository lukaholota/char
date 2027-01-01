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
import { LEAVE_SECONDS, type Life } from "./held-life";
import { DoubleFigure } from "./double-figure";
import { createGhostSample } from "./ghost-figure";
import { VanishFigure } from "./vanish-figure";
import { findWallMiddle } from "./stage-walls";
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
/// until у step — коли річ справді зникне: поки стоїть зона, кінця немає.
export type EffectTask = { until: number; step: (now: number, until: number) => void; stop?: () => void };

/// Зона, що стоїть: її речі тримаються на сталій частці віку, доки leftAt не скаже танути.
type Held = { leftAt: number | null; isSeeThrough: boolean; reach: ReachMap | null };
export type HoldLook = { isSettled: boolean; isSeeThrough: boolean; reach: ReachMap | null };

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
  /// Постаті зон, що стоять, місця показам не займають.
  readonly bodyCounts = { shown: 0, standing: 0 };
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
  private readonly held = new Map<number, Held>();
  private readonly kept = new Set<number>();
  /// На слабкому пристрої й без руху зона стоїть нерухомо, тож кадрів не просить.
  private readonly isStill: boolean;
  private lastOwner = 0;
  private tasks: (EffectTask & { owner: number })[] = [];
  private waiting: { at: number; release: (at: number) => void; owner: number; isEnding: boolean }[] = [];
  /// Програми, яких відеокарта ще не малювала, найважчі останні. Меші одного гурту ділять програму.
  private cold: Mesh[][];
  private warming: Mesh | null = null;
  isWarm = false;
  private isDepthKept = false;

  constructor(readonly base: EffectBase) {
    const { shared, scene } = base.stage;
    const isLight = base.quality === "light";
    this.isStill = isLight || base.isCalm;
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
    this.listOwned().forEach((layer) => { if ("kept" in layer) layer.kept = this.kept; });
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
    const isBusy = this.clock.isBusy;
    if (!isBusy && !this.held.size) return !this.isWarm && this.warmNext();
    const isMoving = isBusy || !this.isStill;
    if (isMoving) this.clock.step(seconds);
    this.dropLeft();
    if (!this.clock.isBusy && !this.held.size) { this.clear(); return false; }
    if (isBusy && !this.clock.isBusy) this.rest();
    if (isMoving) this.held.forEach((_, owner) => this.pace(owner, seconds));
    this.releaseWaiting();
    if (isBusy) this.drawOwnCold();
    [this.flash, this.clouds, this.volumes, this.washes, this.pools, this.signs].forEach((layer) => layer.update());
    this.runTasks();
    [this.washes, this.pools, this.signs, this.clouds, this.volumes].forEach((layer) => layer.coat(this.base.crew.list()));
    return (!isBusy && this.warmBesideHeld()) || isMoving;
  }

  /// Поставлене лишається стояти, доки зону не приберуть; isSettled — ніби стоїть уже давно.
  hold(owner: number, { isSettled, ...look }: HoldLook) {
    if (this.held.has(owner)) return;
    this.held.set(owner, { ...look, leftAt: null });
    this.kept.add(owner);
    this.clock.isKept = true;
    this.keepReach(look.reach, Infinity);
    this.listPools().forEach((pool) => pool.makeRoom());
    if (isSettled) this.pace(owner, Infinity);
  }

  /// Зона тане сама; місце й мірка звільняться, коли дотане.
  leave(owner: number) {
    const held = this.held.get(owner);
    if (!held || held.leftAt !== null) return;
    held.leftAt = this.clock.now.value;
    this.keepReach(held.reach, held.leftAt + LEAVE_SECONDS);
    this.clock.keepUntil(held.leftAt + LEAVE_SECONDS);
  }

  shift(owner: number, way: Vector3) {
    [this.clouds, this.volumes, this.washes].forEach((layer) => layer.shift(owner, way));
  }

  isHeld(owner: number): boolean {
    return this.held.has(owner);
  }

  openOwner(): number {
    this.lastOwner += 1;
    return this.lastOwner;
  }

  /// Ще одна частина того самого показу чи зони.
  stageFor(owner: number, part: () => void) {
    this.pauseWarming();
    this.stageAs(owner, part);
  }

  /// Усе, що `part` поставить на сцену, належить одному показу.
  stageShow(part: () => void): number {
    const owner = this.openOwner();
    this.stageFor(owner, part);
    return owner;
  }

  cancel(owner: number) {
    this.keepReach(this.held.get(owner)?.reach ?? null, -1);
    this.held.delete(owner);
    this.kept.delete(owner);
    this.clock.isKept = this.held.size > 0;
    this.tasks.filter((task) => task.owner === owner).forEach((task) => task.stop?.());
    this.tasks = this.tasks.filter((task) => task.owner !== owner);
    this.waiting = this.waiting.filter((held) => held.owner !== owner);
    this.listOwned().forEach((layer) => layer.erase(owner));
  }

  clear() {
    this.held.clear();
    this.kept.clear();
    this.clock.isKept = false;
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
    this.waiting.push({ at, release, owner: this.owner, isEnding: false });
  }

  /// Останнє, що робить річ, коли тане: у зони, що стоїть, це мить, коли її прибрали.
  waitForEnd(at: number, release: (at: number) => void) {
    this.waiting.push({ at, release, owner: this.owner, isEnding: true });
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

  private pace(owner: number, seconds: number) {
    const { leftAt, isSeeThrough } = this.held.get(owner)!;
    const pace = { now: this.clock.now.value, seconds, leftAt, isSeeThrough };
    [this.clouds, this.volumes, this.washes, this.pools, this.signs].forEach((layer) => layer.pace(owner, pace));
    HELD_POOLS.forEach(([name, life]) => (this[name] as { pace(owner: number, life: Life, pace: object): void }).pace(owner, life, pace));
  }

  private dropLeft() {
    [...this.held].filter(([, { leftAt }]) => leftAt !== null && leftAt + LEAVE_SECONDS <= this.clock.now.value).forEach(([owner]) => this.cancel(owner));
  }

  /// Покази скінчилися, а зони стоять.
  private rest() {
    this.flash.clear();
    this.flashReaches.forEach((place) => { place.at = null; });
    this.listPools().forEach((pool) => pool.rest());
  }

  private keepReach(reach: ReachMap | null, until: number) {
    const known = this.reaches.find(({ map }) => map === reach);
    if (known) known.until = until;
  }

  /// Поки стоять самі зони, їхні програми йдуть першими, а решта догрівається після них.
  private warmBesideHeld(): boolean {
    if (this.isWarm) return false;
    if (!this.cold.some((group) => !group.includes(this.warming!) && group.some(({ visible }) => visible))) return this.warmNext();
    this.pauseWarming();
    this.drawOwnCold();
    return true;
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
    const findMoment = ({ at, owner, isEnding }: (typeof this.waiting)[number]) => (isEnding && this.held.has(owner) ? this.held.get(owner)!.leftAt ?? Infinity : at);
    const due = this.waiting.filter((one) => findMoment(one) <= this.clock.now.value);
    if (!due.length) return;
    this.pauseWarming();
    this.waiting = this.waiting.filter((held) => !due.includes(held));
    due.forEach((one) => this.stageAs(one.owner, () => one.release(findMoment(one))));
    this.flush();
  }

  private runTasks() {
    const now = this.clock.now.value;
    this.tasks = this.tasks.filter((task) => {
      const held = this.held.get(task.owner);
      const until = !held ? task.until : held.leftAt === null ? Infinity : held.leftAt + LEAVE_SECONDS;
      if (now < until) { this.stageAs(task.owner, () => task.step(now, until)); return true; }
      task.stop?.();
      return false;
    });
  }

  private stageAs(owner: number, part: () => void) {
    const before = this.owner;
    this.setOwner(owner);
    part();
    this.setOwner(before);
  }

  private setOwner(owner: number) {
    this.owner = owner;
    this.listOwned().forEach((layer) => { layer.owner = owner; });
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

/// Де кожен запас тримає час народження й тривалість: від них зона стоїть і тане.
const HELD_POOLS: readonly [name: "bands" | "blocks" | "breakers" | "crystals" | "flames" | "globes" | "gusts" | "liquids" | "mires" | "plants" | "props" | "rifts" | "surfaces" | "swarms" | "threads" | "whirlpools" | "spirits" | "ghosts" | "ribbons" | "ward", life: Life][] = [
  ["bands", { born: ["iFrom", 3], lasts: ["iLook", 2] }], ["blocks", { born: ["iPlace", 3], lasts: ["iLook", 0], tail: 1.3 }], ["breakers", { born: ["iPlace", 3], lasts: ["iLook", 0], tail: 1.7 }],
  ["crystals", { born: ["iFrom", 3], lasts: ["iWay", 3] }], ["flames", { born: ["iFrom", 3], lasts: ["iLook", 1], waits: ["iTo", 3], tail: 2.1 }], ["globes", { born: ["iFrom", 3], lasts: ["iLook", 1] }],
  ["gusts", { born: ["iFrom", 3], lasts: ["iLook", 2], tail: 1.3 }], ["liquids", { born: ["iFrom", 3], lasts: ["iTo", 3] }], ["mires", { born: ["iFrom", 3], lasts: ["iLook", 1] }], ["plants", { born: ["iFrom", 3], lasts: ["iLook", 1] }],
  ["props", { born: ["iFrom", 3], lasts: ["iLook", 1] }], ["rifts", { born: ["iPlace", 3], lasts: ["iSize", 2], tail: 1.2 }], ["surfaces", { born: ["iFrom", 3], lasts: ["iSpan", 3] }], ["swarms", { born: ["iFrom", 3], lasts: ["iLook", 1] }],
  ["threads", { born: ["iA", 3], lasts: ["iB", 3] }], ["whirlpools", { born: ["iFrom", 3], lasts: ["iLook", 1] }], ["spirits", { born: ["iPlace", 3], lasts: ["iLook", 0], tail: 1.2 }], ["ghosts", { born: ["iPlace", 3], lasts: ["iLook", 0] }],
  ["ribbons", { born: ["iTime", 0], lasts: ["iTime", 2] }], ["ward", { born: ["iFrom", 3], lasts: ["iWay", 3] }],
];

export const readColors = ({ core, body, edge, dark }: EffectPalette) => ({ core: new Color(core), body: new Color(body), edge: new Color(edge), dark: new Color(dark) });

export const findVolumeCenter = (volume: SpellVolume) => (volume.shape === "wall" ? findWallMiddle(volume) : toMeters(volume.origin));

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
