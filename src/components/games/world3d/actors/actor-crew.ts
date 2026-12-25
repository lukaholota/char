import { Group, MathUtils, Vector3, type PerspectiveCamera } from "three";
import { offerReopeningOnce } from "@/lib/offline/offer-reopening";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildModelKey, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import type { WorldActorView, WorldMoveResult } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildAssetKey, type ModelStore } from "../assets/model-loader";
import type { CreatureYard } from "../creatures/creature-yard";
import type { HeroKit } from "../hero/hero-kit";
import { insist } from "../insist";
import type { ActName } from "../motion/hero-motion";
import type { ContactBody } from "../contact-shadows";
import type { WorldStage } from "../world-stage";
import type { ActorFigure } from "./actor-figure";
import { ActorLabel } from "./actor-label";
import { ActorRing } from "./actor-ring";
import { findAfloat } from "./afloat";
import { HeroFigure, prepareHero } from "./hero-figure";
import { FIRST_LEVEL, ModelFigure, type ActorModel } from "./model-figure";
import type { WorldPerson } from "./people";
import { PortraitFigure } from "./portrait-figure";
import { STANDING, takePosture } from "./posture";
import { isWalkAlive, Walk } from "./walk";

export type CrewActor = {
  key: string; view: WorldActorView; person: WorldPerson; figure: ActorFigure; figureKey: string; place: Group; radius: number; ring: ActorRing; label: ActorLabel;
  spot: Vector3; yaw: number;
  /// Поверхня води, на якій пливе чи щойно плив герой, і наскільки вище за спот лежить його кільце.
  waterTop: number; lift: number; walk: Walk | null; faces: { spot: Vector3; seconds: number } | null;
  /// Поки > 0, на полі лишаються хіти й стан, що були до удару: новий стан чекає на його мить.
  holdSeconds: number;
  /// Час, який фігура ще не прожила.
  owedSeconds: number;
};
type Marks = { selectedKey: string | null; hoveredKey: string | null; targetKeys: ReadonlySet<string> };
type Props = { stage: WorldStage; overlay: HTMLElement; isCalm: boolean; wake: () => void };

const LABEL_REACH = 34;
const TURN_RATE = 9;
/// Коли «Авто» ощадить, далекий скелет ворушиться пʼятнадцять разів на секунду: зблизька це видно, звідси — ні.
const THRIFTY_BEYOND = 12;
const THRIFTY_REST_SECONDS = 1 / 15;
const FACE_SECONDS = 1.6;
const RING_RATE = 10;
const HEADING = new Vector3();
/// Знімок кімнати може випередити подію журналу; запас на випадок, коли її взагалі не буде.
const EVENT_GRACE_SECONDS = 0.6;
const HOLD_LIMIT_SECONDS = 10;

/// Усі учасники на полі. Знає лише те, що дав сервер: місце, розмір, вигляд і підтверджений рух.
export class ActorCrew {
  private readonly actors = new Map<string, CrewActor>();
  private assets: HeroKit | null = null;
  private people: ReadonlyMap<string, WorldPerson> = new Map();
  private views: readonly WorldActorView[] = [];
  private marks: Marks = { selectedKey: null, hoveredKey: null, targetKeys: new Set() };
  private turnKey: string | null = null;
  private readonly swimmers: CrewActor[] = [];
  private yard: CreatureYard | null = null;
  private readonly askedModels = new Set<string>();
  private models: ModelStore | null = null;
  private readonly readyModels = new Set<string>();
  private heroWarmth: "cold" | "warming" | "warm" = "cold";
  private readonly leaving = new AbortController();
  hiddenKey: string | null = null;

  constructor(private readonly props: Props) {}

  show(views: readonly WorldActorView[], people: ReadonlyMap<string, WorldPerson>, turnKey: string | null) {
    [this.views, this.people, this.turnKey] = [views, people, turnKey];
    const known = new Set(views.filter((view) => people.has(view.key)).map((view) => view.key));
    for (const [key, actor] of this.actors) if (!known.has(key)) this.remove(actor);
    for (const view of views) {
      const person = people.get(view.key);
      if (person) this.put(view, person);
    }
    this.paintMarks();
  }

  showPeople(people: ReadonlyMap<string, WorldPerson>) {
    this.show(this.views, people, this.turnKey);
  }

  /// Повні моделі приходять уже після першого керованого кадру й тихо замінюють фігурки.
  giveHeroAssets(assets: HeroKit) {
    this.assets = assets;
    this.show(this.views, this.people, this.turnKey);
  }

  giveModels(models: ModelStore) {
    this.models = models;
    this.show(this.views, this.people, this.turnKey);
  }

  needsHeroAssets = () => !this.assets && this.views.some((view) => view.look?.model === "bard" && !view.model);

  mark(marks: Partial<Marks>) {
    this.marks = { ...this.marks, ...marks };
    this.paintMarks();
  }

  /// Власна команда не чекає на оновлення кімнати: шлях програється одразу з відповіді сервера.
  walkOwn(key: string, move: WorldMoveResult, mode: WorldActorView["mode"]) {
    const actor = this.actors.get(key);
    const goal = move.points.at(-1);
    if (!actor || !goal || actor.view.revision >= move.actorRev) return;
    actor.view = { ...actor.view, at: goal, supportId: move.supportId, mode, revision: move.actorRev };
    this.views = this.views.map((view) => (view.key === key ? actor.view : view));
    actor.walk = new Walk({ points: move.points, durationMs: move.durationMs, ageMs: 0, mode });
  }

  find = (key: string | null) => (key ? (this.actors.get(key) ?? null) : null);
  list = () => [...this.actors.values()];

  /// Повертає секунди до дотику, а для пострілу — до миті, коли відпускають тятиву; кого й куди бʼють, обидва повертаються обличчям одне до одного.
  act(key: string, act: ActName, towards: Vector3 | null): number {
    const actor = this.actors.get(key);
    if (!actor) return 0;
    if (towards) actor.faces = { spot: towards.clone(), seconds: FACE_SECONDS };
    return actor.figure.play(act);
  }

  /// Удар уже в дорозі: хіти й падіння зміняться лише в мить дотику.
  hold(key: string) {
    const actor = this.actors.get(key);
    if (actor) actor.holdSeconds = HOLD_LIMIT_SECONDS;
  }

  release(key: string) {
    const actor = this.actors.get(key);
    if (!actor) return;
    actor.holdSeconds = 0;
    const person = this.people.get(key);
    if (person) this.dress(actor, person);
  }

  /// true — хтось рухається, і кадр не можна пропускати.
  update(seconds: number, camera: PerspectiveCamera, cameraPitch: number, size: { width: number; height: number }, wind: Vector3): boolean {
    let isMoving = false;
    const standing: ContactBody[] = [];
    const { swimmers } = this;
    swimmers.length = 0;
    for (const actor of this.actors.values()) {
      const isWalking = this.step(actor, seconds);
      if (isWalking || actor.holdSeconds > 0) isMoving = true;
      if (actor.holdSeconds > 0 && (actor.holdSeconds -= seconds) <= 0) this.release(actor.key);
      const isSeen = !this.props.stage.cutaway.isPointHidden([actor.spot.x * 1000, actor.spot.y * 1000 + 100, actor.spot.z * 1000]) && actor.key !== this.hiddenKey;
      actor.place.visible = isSeen;
      const { y, way, top } = findAfloat(this.props.stage.space, actor.spot, actor.figure.height, actor.view.mode);
      const spot = y === actor.spot.y ? actor.spot : actor.spot.clone().setY(y);
      this.floatRing(actor, top, seconds);
      if (actor.lift && isSeen && actor.waterTop - y < actor.figure.height) swimmers.push(actor);
      actor.figure.root.visible = isSeen;
      if (isSeen) standing.push(actor);
      actor.owedSeconds += seconds;
      const isResting = isSeen && !isWalking && this.props.stage.thrift > 0 && camera.position.distanceTo(actor.spot) > THRIFTY_BEYOND && actor.owedSeconds < THRIFTY_REST_SECONDS;
      if (!isResting) {
        actor.figure.update({ spot, yaw: actor.yaw, speed: isWalking && actor.walk && !actor.walk.isWaiting ? (way === "swim" ? actor.walk.swimSpeed : actor.walk.speed) : 0, way, lookAt: actor.faces?.spot ?? null, camera: camera.position, cameraPitch }, wind, actor.owedSeconds);
        actor.owedSeconds = 0;
      }
      const { selectedKey, hoveredKey, targetKeys } = this.marks;
      const isNamed = camera.position.distanceTo(actor.spot) < LABEL_REACH || actor.key === selectedKey || actor.key === hoveredKey || actor.key === this.turnKey || targetKeys.has(actor.key);
      actor.label.place(spot === actor.spot ? actor : { ...actor, spot }, camera, size, isSeen && isNamed, actor.key === selectedKey ? 3 : actor.key === this.turnKey ? 2 : actor.key === hoveredKey || targetKeys.has(actor.key) ? 1 : 0);
    }
    this.props.stage.waters.follow(swimmers);
    this.props.stage.contacts?.follow(standing, this.props.stage.space);
    return isMoving;
  }

  dispose() {
    this.leaving.abort();
    for (const actor of [...this.actors.values()]) this.remove(actor);
    this.yard?.dispose();
  }

  /// Поки герой пливе, його кільце лежить на поверхні: під водою його не видно.
  private floatRing(actor: CrewActor, top: number | undefined, seconds: number) {
    if (top !== undefined) actor.waterTop = top;
    const wanted = top === undefined ? 0 : top - actor.spot.y;
    actor.lift = Math.abs(wanted - actor.lift) < 0.01 ? wanted : MathUtils.damp(actor.lift, wanted, RING_RATE, seconds);
    actor.place.position.copy(actor.spot).y += actor.lift;
    actor.ring.float(actor.lift > 0);
  }

  private step(actor: CrewActor, seconds: number): boolean {
    const isWalking = actor.walk?.step(seconds, actor.spot, HEADING) ?? false;
    if (actor.walk && !isWalking) this.settle(actor);
    if (isWalking && actor.view.mode === "walk") actor.spot.y = this.findGround(actor.spot.x, actor.spot.y, actor.spot.z);
    if (actor.faces && (actor.faces.seconds -= seconds) <= 0) actor.faces = null;
    const goal = actor.faces ? Math.atan2(actor.faces.spot.x - actor.spot.x, actor.faces.spot.z - actor.spot.z) : isWalking && Math.hypot(HEADING.x, HEADING.z) > 0.01 ? Math.atan2(HEADING.x, HEADING.z) : isWalking ? actor.yaw : MathUtils.degToRad(actor.view.facing);
    const turn = Math.atan2(Math.sin(goal - actor.yaw), Math.cos(goal - actor.yaw));
    actor.yaw += turn * (1 - Math.exp(-seconds * TURN_RATE));
    return isWalking;
  }

  private settle(actor: CrewActor) {
    actor.walk = null;
    actor.view = { ...actor.view, facing: MathUtils.radToDeg(Math.atan2(HEADING.x, HEADING.z)) };
    this.settleSpot(actor);
  }

  private settleSpot(actor: CrewActor) {
    const [x, y, z] = actor.view.at;
    actor.spot.set(x / 1000, y / 1000, z / 1000);
  }

  private findGround = (x: number, y: number, z: number, hasSteep = false): number => {
    const { space } = this.props.stage;
    const surfaces = hasSteep ? space.listAllSurfaces(x * 1000, z * 1000) : space.listSurfaces(x * 1000, z * 1000);
    let best = y;
    let gap = 0.6;
    for (const surface of surfaces) {
      const distance = Math.abs(surface.y / 1000 - y);
      if (distance < gap) [best, gap] = [surface.y / 1000, distance];
    }
    return best;
  };

  private put(view: WorldActorView, person: WorldPerson) {
    const known = this.actors.get(view.key);
    const { key: figureKey, build } = this.chooseFigure(view, person, known?.figureKey ?? "");
    if (!known) return this.add(view, person, figureKey, build);
    const isNewer = view.revision > known.view.revision;
    if (isNewer) {
      known.walk = isWalkAlive(view.move) ? new Walk(view.move) : null;
      known.view = view;
      if (!known.walk) {
        this.settleSpot(known);
        known.figure.jumpTo();
      }
    } else if (view.revision === known.view.revision) known.view = { ...view, facing: known.walk ? view.facing : known.view.facing };
    if (known.figureKey !== figureKey) {
      const old = known.figure;
      /// Нова фігура — до прибирання старої: спільна модель істот зникає разом з останнім, хто нею користується.
      known.figure = this.stand(build());
      known.owedSeconds = THRIFTY_REST_SECONDS;
      known.figureKey = figureKey;
      old.dispose();
      takePosture(known.figure, STANDING, known.person, true);
    }
    this.fitRing(known);
    if (known.holdSeconds <= 0 && isHealthChanged(known.person, person)) known.holdSeconds = EVENT_GRACE_SECONDS;
    this.dress(known, known.holdSeconds > 0 ? { ...person, health: known.person.health, isDown: known.person.isDown, conditions: known.person.conditions } : person);
    this.askModel(view);
  }

  /// Дика форма чи збільшення міняють тіло: під ним інше кільце, і влучити треба в нове.
  private fitRing(actor: CrewActor) {
    const radius = findActorBody(actor.view.size).radius / 1000;
    if (radius === actor.radius) return;
    actor.ring.dispose();
    [actor.radius, actor.ring] = [radius, new ActorRing(actor.place, radius, actor.person.tone)];
  }

  private dress(actor: CrewActor, person: WorldPerson) {
    takePosture(actor.figure, actor.person, person, false);
    actor.figure.setAlert(person.isFighting);
    actor.person = person;
    actor.label.show(person, actor.key === this.turnKey);
  }

  private add(view: WorldActorView, person: WorldPerson, figureKey: string, build: () => ActorFigure) {
    const place = new Group();
    const radius = findActorBody(view.size).radius / 1000;
    const actor: CrewActor = {
      key: view.key, view, person, figureKey, figure: this.stand(build()), place, radius, ring: new ActorRing(place, radius, person.tone),
      label: new ActorLabel(this.props.overlay), spot: new Vector3(), yaw: MathUtils.degToRad(view.facing), waterTop: 0, lift: 0, walk: isWalkAlive(view.move) ? new Walk(view.move) : null, faces: null, holdSeconds: 0, owedSeconds: THRIFTY_REST_SECONDS,
    };
    this.settleSpot(actor);
    this.props.stage.scene.add(place);
    takePosture(actor.figure, STANDING, person, true);
    actor.figure.setAlert(person.isFighting);
    actor.label.show(person, view.key === this.turnKey);
    this.actors.set(view.key, actor);
    this.askModel(view);
  }

  private askModel({ creature, model }: WorldActorView) {
    if (model) return void this.bringModel(model).catch(() => undefined);
    if (creature && !this.yard?.has(creature)) void this.bringCreature(creature).catch(() => undefined);
  }

  /// Шейдери збираються до показу: інакше перший кадр із моделлю завмер би.
  private async bringModel(model: ActorModel) {
    const key = buildAssetKey(model);
    if (!this.models || this.askedModels.has(key)) return;
    this.askedModels.add(key);
    const { scene } = await this.models.load(model, FIRST_LEVEL).catch((error) => {
      this.askedModels.delete(key);
      throw error;
    });
    if (this.leaving.signal.aborted) return;
    scene.visible = false;
    this.props.stage.scene.add(scene);
    await this.props.stage.settle().finally(() => scene.removeFromParent());
    scene.visible = true;
    if (this.leaving.signal.aborted) return;
    this.readyModels.add(key);
    this.show(this.views, this.people, this.turnKey);
    this.props.wake();
  }

  /// Повна модель приходить пізніше й тихо замінює фігурку.
  private async bringCreature(recipe: CreatureRecipe) {
    const model = buildModelKey(recipe);
    if (this.askedModels.has(model)) return;
    this.askedModels.add(model);
    const { signal } = this.leaving;
    const load = async () => {
      const { CreatureYard } = await import("../creatures/creature-yard");
      signal.throwIfAborted();
      const { scene, shared, quality } = this.props.stage;
      this.yard ??= new CreatureYard(scene, shared, quality);
      await this.yard.load(recipe);
    };
    await insist(load, signal, { onCodeLost: offerReopeningOnce }).finally(() => this.askedModels.delete(model));
    if (signal.aborted) return;
    this.show(this.views, this.people, this.turnKey);
    this.props.wake();
  }

  /// Від найточнішого вигляду до портрета. Поки новий вигляд того самого роду в дорозі, лишається той, що вже стоїть.
  private chooseFigure(view: WorldActorView, person: WorldPerson, shown: string): { key: string; build: () => ActorFigure } {
    const { stage, isCalm, wake } = this.props;
    const { model, creature, look } = view;
    const { models, assets, findGround } = this;
    const seed = hashKey(view.key);
    const portrait = { key: `portrait:${view.size}:${person.tone}:${person.name}:${person.imageUrl}`, build: () => new PortraitFigure(stage.shared, person, findActorBody(view.size), isCalm) };
    const waitAs = (kind: string) => ({ ...portrait, key: shown.startsWith(kind) ? shown : portrait.key });
    if (model) {
      const loaded = this.readyModels.has(buildAssetKey(model)) && models?.peek(model, FIRST_LEVEL);
      if (!models || !loaded) return waitAs(`file:${model.assetId}:`);
      const gear = loaded.motions && look ? look.slots : null;
      return { key: `file:${buildAssetKey(model)}:${JSON.stringify([model.acts, gear])}`, build: () => new ModelFigure(loaded, { asset: model, store: models, findGround, seed, isLight: stage.quality === "light", isCalm, wake, gear, settle: stage.settle }) };
    }
    if (creature && this.yard?.has(creature)) return { key: `creature:${JSON.stringify(creature)}`, build: () => this.yard?.build(creature, findGround, seed / 9973) ?? portrait.build() };
    if (look?.model !== "bard" || !assets) return portrait;
    const build = () => new HeroFigure(stage.shared, assets, look, findGround, seed, stage.quality);
    if (!prepareHero(assets, look, this.showHeroes)) return waitAs("model:");
    if (this.heroWarmth !== "warm") {
      void this.warmHeroes(build);
      return waitAs("model:");
    }
    return { key: `model:${JSON.stringify(look)}`, build };
  }

  /// Матеріали в усіх героїв однакові, тож досить зібрати шейдери на першому: інакше кадр з його появою завмер би.
  private async warmHeroes(build: () => HeroFigure) {
    if (this.heroWarmth !== "cold") return;
    this.heroWarmth = "warming";
    const first = build();
    first.root.visible = false;
    this.props.stage.scene.add(first.root);
    await this.props.stage.settle().catch(() => undefined);
    this.heroWarmth = "warm";
    this.showHeroes();
    first.dispose();
  }

  private readonly showHeroes = () => {
    if (this.leaving.signal.aborted) return;
    this.show(this.views, this.people, this.turnKey);
    this.props.wake();
  };

  private stand(figure: ActorFigure): ActorFigure {
    this.props.stage.scene.add(figure.root);
    return figure;
  }

  private paintMarks() {
    const { selectedKey, targetKeys } = this.marks;
    for (const actor of this.actors.values()) actor.ring.mark({ isSelected: actor.key === selectedKey, isTurn: actor.key === this.turnKey, isTarget: targetKeys.has(actor.key) });
  }

  private remove(actor: CrewActor) {
    actor.figure.dispose();
    actor.ring.dispose();
    actor.label.remove();
    actor.place.removeFromParent();
    this.actors.delete(actor.key);
  }
}

const isHealthChanged = (before: WorldPerson, after: WorldPerson) => before.isDown !== after.isDown || before.health?.label !== after.health?.label;
const hashKey = (key: string) => [...key].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
export const toVec3Mm = ({ x, y, z }: Vector3): Vec3Mm => [Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)];
