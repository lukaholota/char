import { Color, Group, MathUtils, Quaternion, Vector3, type PerspectiveCamera } from "three";
import { offerReopeningOnce } from "@/lib/offline/offer-reopening";
import { findActorBody } from "@/rules/world3d/actor-body";
import { readBlow, readLift } from "@/rules/world3d/combat/impacts";
import { buildModelKey, type CreatureRecipe } from "@/rules/world3d/creatures/creature-recipe";
import type { RoofNode, StairsNode, WorldNode } from "@/rules/world3d/nodes";
import type { WorldPath } from "@/rules/world3d/path";
import type { WorldActorMove, WorldActorView, WorldMoveResult } from "@/rules/world3d/protocol";
import { findDragMm, findMoveDurationMs } from "@/rules/world3d/turn";
import { measureLength } from "@/rules/world3d/movement/line";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildAssetKey, type ModelStore } from "../assets/model-loader";
import type { CreatureYard } from "../creatures/creature-yard";
import type { HeroKit } from "../hero/hero-kit";
import { swapCardHair } from "../hero/strand-detail";
import { insist } from "../insist";
import { isWorldHeld, watchWorldHold } from "../../world-hold";
import type { ActName } from "../motion/hero-motion";
import type { ContactBody } from "../contact-shadows";
import { findStairStep, type StairStep } from "../stair-steps";
import type { WorldStage } from "../world-stage";
import type { ActorFigure } from "./actor-figure";
import { ActorLabel } from "./actor-label";
import { ActorRing } from "./actor-ring";
import { BuriedShape, isBuried } from "./buried-shape";
import { findAfloat } from "./afloat";
import { HeroFigure, prepareHero } from "./hero-figure";
import { FIRST_LEVEL, ModelFigure, type ActorModel } from "./model-figure";
import type { WorldPerson } from "./people";
import { PortraitFigure } from "./portrait-figure";
import { PortraitYard } from "./portrait-yard";
import { isProne, STANDING, takePosture } from "./posture";
import { RingField } from "./ring-field";
import { buildHeroSamples } from "./hero-samples";
import { isWalkAlive, Walk } from "./walk";

const findGlanceSpot = ({ spot, yaw, figure }: CrewActor, { aside, rise }: { aside: number; rise: number }) =>
  new Vector3(spot.x + Math.sin(yaw + aside) * 2, spot.y + figure.height * 0.9 + rise * 2, spot.z + Math.cos(yaw + aside) * 2);

export type CrewActor = {
  key: string; view: WorldActorView; person: WorldPerson; figure: ActorFigure; figureKey: string; place: Group; radius: number; ring: ActorRing; label: ActorLabel;
  spot: Vector3; yaw: number;
  /// Де фігура стояла, коли востаннє оновлювали її тінь від ліхтарів.
  shadedSpot: Vector3;
  /// Поверхня води, на якій пливе чи щойно плив герой, і наскільки вище за спот лежить його кільце.
  waterTop: number; lift: number;
  /// На скільки літун уже піднявся над місцем; null — щойно з'явився й висить одразу.
  hoverRise: number | null;
  supportId: string | null;
  /// Наскільки намальована опора вища за спот і як на ній лежить кільце. null — герой щойно став сюди.
  footing: { raise: number; ring: number; tilt: Quaternion } | null;
  walk: Walk | null; faces: { spot: Vector3; radius?: number; seconds: number } | null; glance: { aside: number; rise: number; seconds: number } | null;
  /// Прохід своєї команди, початий до відповіді сервера.
  ahead?: Walk | null;
  /// Поки > 0, на полі лишаються хіти й стан, що були до удару: новий стан чекає на його мить.
  holdSeconds: number;
  /// Час, який фігура ще не прожила.
  owedSeconds: number;
  /// Лише в власного героя.
  shape: BuriedShape | null;
  /// Удар, який фігура зараз відчуває: її місце на полі від нього не міняється.
  blow?: (Blow & { at: number }) | null;
  /// Чари тримають тіло в повітрі; кільце й місце на полі лишаються внизу.
  raised?: { meters: number; seconds: number; at: number } | null;
};
/// way — одиничний напрямок від удару, tint — спалах у мить дотику.
export type Blow = { stopSeconds: number; kickMeters: number; way: Vector3; tint: Color };
type Carried = { view: WorldActorView; person: WorldPerson; figure: ActorFigure; figureKey: string };
type Marks = { selectedKey: string | null; hoveredKey: string | null; targetKeys: ReadonlySet<string> };
type Props = { stage: WorldStage; overlay: HTMLElement; isCalm: boolean; isEconomy?: boolean; wake: () => void };

const LABEL_REACH = 34;
const TURN_RATE = 9;
/// Коли «Авто» ощадить, далекий скелет ворушиться пʼятнадцять разів на секунду: зблизька це видно, звідси — ні.
const THRIFTY_BEYOND = 12;
const THRIFTY_REST_SECONDS = 1 / 15;
const FACE_SECONDS = 1.6;
/// Частка кадру від середини: герой на самому краю не має то відкривати, то закривати свою будівлю.
const FRAME_EDGE = { enter: 0.95, leave: 1.1 };
const RING_RATE = 10;
/// Від такого підйому фігура летить, а не стоїть; нижче ноги ще дістають землі.
const [HOVER_RATE, HOVERING_FROM] = [4, 0.25];
/// На стільки метрів довкола споту шукаємо нахил даху.
const SLOPE_REACH = 0.3;
/// Рвані краї соломʼяних рядів стирчать над її середнім рівнем і ховали б шматки кільця.
const STRAW_LIP = 0.05;
const HEADING = new Vector3();
const UP = new Vector3(0, 1, 0);
/// Знімок кімнати може випередити подію журналу; запас на випадок, коли її взагалі не буде.
const EVENT_GRACE_SECONDS = 0.6;
const HOLD_LIMIT_SECONDS = 10;
/// Нуль часу зламав би тканину й пружини: завмерла фігура живе ледь-ледь.
const FROZEN_SECONDS = 1 / 240;
/// Сигнал і читання знімка запізнюються: такий свіжий чужий хід граємо з початку. Давніший — доганяємо.
const LATE_MOVE_MS = 3000;
const FLASH = new Color();

/// Хто впав чи довантажився на місці, не рухається, тож тіні від ліхтарів час від часу оновлюємо всім.
const LAMP_SHADOW_REST_SECONDS = 2;

/// Усі учасники на полі. Знає лише те, що дав сервер: місце, розмір, вигляд і підтверджений рух.
export class ActorCrew {
  private readonly actors = new Map<string, CrewActor>();
  private assets: HeroKit | null = null;
  private people: ReadonlyMap<string, WorldPerson> = new Map();
  private views: readonly WorldActorView[] = [];
  private marks: Marks = { selectedKey: null, hoveredKey: null, targetKeys: new Set() };
  private turnKey: string | null = null;
  private leadingKeys: ReadonlySet<string> = new Set();
  private lampShadowSeconds = 0;
  private readonly swimmers: CrewActor[] = [];
  private uneven: { nodes: readonly WorldNode[]; byId: ReadonlyMap<string, StairsNode | RoofNode> } = { nodes: [], byId: new Map() };
  private yard: CreatureYard | null = null;
  private readonly askedModels = new Set<string>();
  private models: ModelStore | null = null;
  private readonly readyModels = new Set<string>();
  private readonly warmCreatures = new Set<string>();
  private heroWarmth: "cold" | "warming" | "warm" = "cold";
  private warmHero: HeroFigure | null = null;
  private warmHair: ReturnType<typeof buildHeroSamples> | null = null;
  private readonly leaving = new AbortController();
  private readonly portraits: PortraitYard;
  private readonly rings = new RingField();
  private readonly offHold = watchWorldHold((isHeld, seconds) => (isHeld ? this.releaseAll() : this.catchUp(seconds)));
  private carried: Carried | null = null;
  hiddenKey: string | null = null;

  constructor(private readonly props: Props) {
    this.portraits = new PortraitYard(props.stage.shared);
    props.stage.scene.add(this.portraits, this.rings);
  }

  show(views: readonly WorldActorView[], people: ReadonlyMap<string, WorldPerson>, turnKey: string | null) {
    [this.views, this.people, this.turnKey] = [views, people, turnKey];
    const known = new Set(views.filter((view) => people.has(view.key)).map((view) => view.key));
    for (const [key, actor] of this.actors) if (!known.has(key)) this.remove(actor);
    const lagMs = this.findLagMs(views);
    for (const view of views) {
      const person = people.get(view.key);
      if (person) this.put(view, person, lagMs);
    }
    if (this.carried) this.carry(this.carried.view);
    this.paintMarks();
  }

  /// Кого майстер тримає над полем: на місці його не видно, а тіло веде рука.
  carry(view: WorldActorView | null) {
    const old = this.carried;
    const person = view && this.people.get(view.key);
    if (!view || !person) {
      this.carried = null;
      old?.figure.dispose();
      return;
    }
    const isSame = old?.view.key === view.key;
    const { key: figureKey, build } = this.chooseFigure(view, person, isSame ? old.figureKey : "");
    if (isSame && old.figureKey === figureKey) this.carried = { ...old, view, person };
    else {
      const figure = this.stand(build());
      takePosture(figure, STANDING, person, true);
      this.carried = { view, person, figure, figureKey };
      old?.figure.dispose();
    }
    this.askModel(view);
  }

  findCarried = () => this.carried;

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

  needsHeroAssets = () => !this.assets && [...this.views, ...(this.carried ? [this.carried.view] : [])].some((view) => view.look?.model === "bard" && !view.model);

  mark(marks: Partial<Marks>) {
    this.marks = { ...this.marks, ...marks };
    this.paintMarks();
  }

  /// Своя команда рушає з дотику, з тією тривалістю, яку порахує сервер. Повертає, як вернути на місце, коли хід не відбувся.
  /// Де тіло зараз і скільки йому ще йти; null — стоїть.
  findStride(key: string): { at: Vec3Mm; leftMs: number } | null {
    const actor = this.actors.get(key);
    return actor?.walk ? { at: toVec3Mm(actor.spot), leftMs: actor.walk.leftMs } : null;
  }

  walkAhead(key: string, { points, lengthMm }: Pick<WorldPath, "points" | "lengthMm">, mode: WorldActorView["mode"]): () => void {
    const actor = this.actors.get(key);
    if (!actor || points.length < 2) return () => {};
    const { nodes } = this.props.stage;
    const stride = this.findStride(key);
    if (stride) points = [stride.at, ...points.slice(1)];
    const durationMs = findMoveDurationMs((stride ? measureLength(points) : lengthMm) + findDragMm({ points, mode }, nodes), mode, actor.person.conditions);
    const walk = new Walk({ points, durationMs, ageMs: 0, mode }, nodes);
    const modeBefore = actor.view.mode;
    actor.view = { ...actor.view, mode };
    actor.walk = actor.ahead = walk;
    return () => {
      if (actor.ahead !== walk) return;
      actor.ahead = actor.walk = null;
      actor.view = { ...actor.view, mode: modeBefore };
      this.settleSpot(actor);
      actor.footing = null;
      actor.figure.jumpTo();
    };
  }

  /// Власна команда не чекає на оновлення кімнати: шлях програється одразу з відповіді сервера.
  walkOwn(key: string, move: WorldMoveResult, mode: WorldActorView["mode"]) {
    const actor = this.actors.get(key);
    const goal = move.points.at(-1);
    const [ageMs, from] = [actor?.ahead?.ageMs ?? 0, actor?.ahead?.start];
    if (!actor || !goal) return;
    actor.ahead = null;
    if (actor.view.revision >= move.actorRev) return;
    actor.view = { ...actor.view, at: goal, supportId: move.supportId, mode, revision: move.actorRev };
    this.views = this.views.map((view) => (view.key === key ? actor.view : view));
    const points = from === undefined ? move.points : [from, ...move.points.slice(1)];
    actor.walk = new Walk({ points, durationMs: move.durationMs, ageMs, mode }, this.props.stage.nodes);
  }

  find = (key: string | null) => (key ? (this.actors.get(key) ?? null) : null);
  list = () => [...this.actors.values()];

  /// Повертає секунди до дотику, а для пострілу — до миті, коли відпускають тятиву; кого й куди бʼють, обидва повертаються обличчям одне до одного. radius — радіус того, кого бʼють: за ним герой знає, як близько ступити.
  act(key: string, act: ActName, towards: Vector3 | null, radius?: number): number {
    const actor = this.actors.get(key);
    if (!actor) return 0;
    if (towards) actor.faces = { spot: towards.clone(), radius, seconds: FACE_SECONDS };
    return actor.figure.play(act);
  }

  /// Скільки секунд потрібно дії до її дотику; 0 — фігура наперед не знає.
  findContact = (key: string, act: ActName) => this.actors.get(key)?.figure.findContact?.(act) ?? 0;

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

  glance(key: string, strength: number, course: "up" | "down" | undefined, seconds: number) {
    const actor = this.actors.get(key);
    if (actor) actor.glance = { aside: course ? strength * 0.35 : strength, rise: course ? (course === "up" ? strength : -strength) : 0, seconds };
  }

  strike(key: string, blow: Blow) {
    const actor = this.actors.get(key);
    if (actor) actor.blow = { ...blow, at: 0 };
  }

  /// shortcut: стелі не питає, тому постановки підіймають не вище за метр; вище — лише з перевіркою даху.
  raise(key: string, meters: number, seconds: number) {
    const actor = this.actors.get(key);
    if (actor) actor.raised = { meters, seconds, at: 0 };
  }

  /// true — хтось рухається, і кадр не можна пропускати.
  update(seconds: number, camera: PerspectiveCamera, cameraPitch: number, size: { width: number; height: number }, wind: Vector3): boolean {
    let isMoving = false;
    const standing: ContactBody[] = [];
    const { swimmers } = this;
    swimmers.length = 0;
    this.lampShadowSeconds += seconds;
    const isLampShadowDue = this.lampShadowSeconds >= LAMP_SHADOW_REST_SECONDS || this.list().some(({ holdSeconds }) => holdSeconds > 0);
    if (isLampShadowDue) this.lampShadowSeconds = 0;
    for (const actor of this.actors.values()) {
      const isWalking = this.step(actor, seconds);
      if (isWalking || actor.holdSeconds > 0 || actor.blow || actor.raised) isMoving = true;
      if (actor.holdSeconds > 0 && (actor.holdSeconds -= seconds) <= 0) this.release(actor.key);
      /// Своїх героїв та істот гравець бачить завжди, хоч би який поверх розрізала камера.
      const isCut = !actor.person.isMine && this.props.stage.cutaway.isPointHidden([actor.spot.x * 1000, actor.spot.y * 1000 + 100, actor.spot.z * 1000]);
      const isSeen = !isCut && actor.key !== this.hiddenKey && actor.key !== this.carried?.view.key;
      actor.place.visible = isSeen;
      const afloat = findAfloat(this.props.stage.space, actor.spot, actor.figure.height, actor.view.mode);
      const { y, top } = afloat;
      const step = y === actor.spot.y ? this.findStepOn(actor.supportId, actor.spot) : null;
      const raise = this.takeFooting(actor, step, top !== undefined, isWalking, seconds);
      const rise = this.takeHover(actor, y + raise, top, seconds) + this.feelLift(actor, seconds);
      const way = rise > HOVERING_FROM ? "fly" : afloat.way;
      const spot = y + raise + rise === actor.spot.y ? actor.spot : actor.spot.clone().setY(y + raise + rise);
      if (isLampShadowDue || isSeen !== actor.figure.root.visible || !spot.equals(actor.shadedSpot)) this.moveLampShadow(actor, spot);
      this.floatRing(actor, top, seconds);
      if (isSeen) this.drapeRing(actor, Boolean(step?.stride));
      if (actor.lift && isSeen && actor.waterTop - y < actor.figure.height) swimmers.push(actor);
      const hasAppeared = isSeen && !actor.figure.root.visible;
      actor.figure.root.visible = isSeen;
      if (isSeen) standing.push(actor);
      actor.owedSeconds += seconds;
      const felt = this.feelBlow(actor, seconds);
      const isResting = isSeen && !felt && !actor.raised && !hasAppeared && !isWalking && this.props.stage.thrift > 0 && camera.position.distanceTo(actor.spot) > THRIFTY_BEYOND && actor.owedSeconds < THRIFTY_REST_SECONDS;
      if (!isResting) {
        actor.figure.update({ spot: felt ? spot.clone().add(felt.kick) : spot, yaw: actor.yaw, speed: isWalking && actor.walk && !actor.walk.isWaiting ? (way === "swim" ? actor.walk.swimSpeed : actor.walk.speed) : 0, way, stride: step?.stride, lookAt: actor.glance ? findGlanceSpot(actor, actor.glance) : actor.faces?.spot ?? null, lookRadius: actor.faces?.radius, camera: camera.position, cameraPitch }, wind, felt?.isFrozen ? FROZEN_SECONDS : actor.owedSeconds);
        actor.owedSeconds = 0;
      }
      if (actor.person.tone === "own") this.showShape(actor, isSeen && isBuried(actor, camera.position, this.props.stage));
      const { selectedKey, hoveredKey, targetKeys } = this.marks;
      const isNamed = camera.position.distanceTo(actor.spot) < LABEL_REACH || actor.key === selectedKey || actor.key === hoveredKey || actor.key === this.turnKey || targetKeys.has(actor.key);
      actor.label.place(spot === actor.spot ? actor : { ...actor, spot }, camera, size, isSeen && isNamed, actor.key === selectedKey ? 3 : actor.key === this.turnKey ? 2 : actor.key === hoveredKey || targetKeys.has(actor.key) ? 1 : 0);
    }
    this.props.stage.waters.follow(swimmers);
    this.props.stage.contacts?.follow(standing, this.props.stage.space, this.props.stage.world.findRoofTop);
    return isMoving;
  }

  private feelLift(actor: CrewActor, seconds: number): number {
    const { raised } = actor;
    if (!raised) return 0;
    const { share, isOver } = readLift(raised.at, raised.seconds);
    raised.at += seconds;
    if (isOver) actor.raised = null;
    return share * raised.meters;
  }

  private feelBlow(actor: CrewActor, seconds: number): { kick: Vector3; isFrozen: boolean } | null {
    const { blow } = actor;
    if (!blow) return null;
    const { isFrozen, flashShare, kickShare, isOver } = readBlow(blow.at, blow.stopSeconds);
    actor.figure.glow?.(FLASH.copy(blow.tint).multiplyScalar(flashShare));
    blow.at += seconds;
    if (isOver) actor.blow = null;
    return { kick: blow.way.clone().multiplyScalar(blow.kickMeters * kickShare), isFrozen };
  }

  /// Обраний, далі свій герой, далі той, чий хід, — лише ті, хто в кадрі.
  listLeaders(camera: PerspectiveCamera): CrewActor[] {
    const leaders = this.list().filter((actor) => this.isLeader(actor) && isInFrame(actor, camera, this.leadingKeys.has(actor.key) ? FRAME_EDGE.leave : FRAME_EDGE.enter));
    this.leadingKeys = new Set(leaders.map(({ key }) => key));
    const findRank = ({ key, person }: CrewActor) => (key === this.marks.selectedKey ? 0 : person.tone === "own" ? 1 : 2);
    return leaders.sort((left, right) => findRank(left) - findRank(right));
  }

  /// Майстрові веде лише його вибір або чийсь хід: своїх героїв на мапі він не водить.
  private isLeader({ key, person }: CrewActor): boolean {
    const { isMaster } = this.props.stage;
    return key === this.turnKey || (key === this.marks.selectedKey ? isMaster || person.isMine : person.tone === "own" && !isMaster);
  }

  dispose() {
    this.leaving.abort();
    this.offHold();
    for (const actor of [...this.actors.values()]) this.remove(actor);
    this.carry(null);
    this.yard?.dispose();
    this.portraits.dispose();
    this.rings.dispose();
    this.warmHero?.dispose();
    this.warmHair?.dispose();
  }

  /// Поки світ не малювали, хто йшов — ішов далі: дивитися вже пройдене нема чого.
  /// shortcut: хто рушив посеред паузи, дійде трохи раніше; точний час дасть лише відлік від події сервера.
  private catchUp(seconds: number) {
    for (const actor of this.actors.values()) {
      if (!actor.walk) continue;
      this.step(actor, seconds);
      actor.footing = null;
      actor.figure.jumpTo();
    }
  }

  private releaseAll() {
    for (const { key, holdSeconds } of this.actors.values()) if (holdSeconds > 0) this.release(key);
  }

  private showShape(actor: CrewActor, isShown: boolean) {
    if (isShown) actor.shape ??= new BuriedShape(actor.figure.root, this.props.stage.scene);
    actor.shape?.show(isShown);
  }

  private dropShape(actor: CrewActor) {
    actor.shape?.dispose();
    actor.shape = null;
  }

  /// Тінь міняється і там, де фігура була, і там, де стала.
  private moveLampShadow(actor: CrewActor, spot: Vector3) {
    this.props.stage.lamps.refreshAround(actor.shadedSpot, actor);
    this.props.stage.lamps.refreshAround(actor.shadedSpot.copy(spot), actor);
  }

  /// Поки герой пливе, його кільце лежить на поверхні: під водою його не видно.
  private floatRing(actor: CrewActor, top: number | undefined, seconds: number) {
    if (top !== undefined) actor.waterTop = top;
    const wanted = top === undefined ? 0 : top - actor.spot.y;
    actor.lift = Math.abs(wanted - actor.lift) < 0.01 ? wanted : MathUtils.damp(actor.lift, wanted, RING_RATE, seconds);
    actor.place.position.copy(actor.spot).y += actor.lift + (actor.footing?.ring ?? 0);
    actor.ring.float(actor.lift > 0);
  }

  /// Скільки ще підняти літуна, щоб він висів над землею чи водою; збитий падає, той, хто й так у небі, лишається, де був.
  private takeHover(actor: CrewActor, y: number, waterTop: number | undefined, seconds: number): number {
    const { view: { hoverMm }, person, spot } = actor;
    if (!hoverMm) return 0;
    const isGrounded = person.isDown || isProne(person);
    const wanted = isGrounded ? 0 : Math.max(0, (waterTop ?? this.findGround(spot.x, y, spot.z)) + hoverMm / 1000 - y);
    actor.hoverRise = MathUtils.damp(actor.hoverRise ?? wanted, wanted, HOVER_RATE, seconds);
    return actor.hoverRise;
  }

  /// Скільки додати до рівного схилу правил: хто стоїть — стоїть на сходинці, хто йде — пливе посередині між ними. Кільце лягає на ребра сходинок або на схил, а на воді лишається рівним.
  private takeFooting(actor: CrewActor, step: StairStep | null, isInWater: boolean, isWalking: boolean, seconds: number): number {
    const rise = step ? 0 : this.findRoofRise(actor.supportId, actor.spot.x, actor.spot.z);
    const roof = isInWater ? null : this.findUneven(actor.supportId, "roof");
    const wanted = { raise: rise, ring: rise + (roof?.material === "thatch" ? STRAW_LIP : 0), tilt: roof ? this.findSlopeTilt(actor) : new Quaternion() };
    if (step) wanted.raise = isWalking ? step.height / 2 : step.top - actor.spot.y;
    if (step && !step.stride) {
      const { spot: { x, y, z }, radius } = actor;
      const yaw = MathUtils.degToRad(step.yaw);
      const [ahead, behind] = [radius, -radius].map((far) => this.findWay(x + Math.sin(yaw) * far, y, z + Math.cos(yaw) * far));
      wanted.ring = (ahead + behind) / 2 - y + step.height;
      wanted.tilt.setFromAxisAngle(new Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), -Math.atan2(ahead - behind, radius * 2));
    }
    const shown = actor.footing ?? wanted;
    const ease = (from: number, to: number) => (Math.abs(to - from) < 0.001 ? to : MathUtils.damp(from, to, RING_RATE, seconds));
    actor.footing = { raise: ease(shown.raise, wanted.raise), ring: ease(shown.ring, wanted.ring), tilt: shown.tilt.slerp(wanted.tilt, 1 - Math.exp(-RING_RATE * seconds)) };
    actor.place.quaternion.copy(actor.footing.tilt);
    return actor.footing.raise;
  }

  /// Клини під кільцем здіймаються на різну висоту, і рівний обруч тонув би в них: воно лягає на кожен.
  private drapeRing({ ring, spot, place: { position } }: CrewActor, isWinding: boolean) {
    ring.drape(isWinding ? position : null, (x, z) => {
      const height = this.findKnownGround(position.x + x, spot.y, position.z + z);
      return height === null ? null : height - position.y;
    });
  }

  /// Край опори не рахується: за ним нахил беремо з боку, де вона ще є.
  private findSlopeTilt({ supportId, spot: { x, y, z } }: CrewActor): Quaternion {
    const [east, north] = [[SLOPE_REACH, 0], [0, SLOPE_REACH]].map(([dx, dz]) => {
      const climbs = [1, -1].flatMap((side) => {
        const floor = this.findFloor(x + dx * side, y, z + dz * side);
        return floor.supportId === supportId ? [(floor.y - y) * side] : [];
      });
      return climbs.length ? climbs.reduce((sum, climb) => sum + climb, 0) / climbs.length / SLOPE_REACH : 0;
    });
    return new Quaternion().setFromUnitVectors(UP, new Vector3(-east, 1, -north).normalize());
  }

  private step(actor: CrewActor, seconds: number): boolean {
    const isWalking = actor.walk?.step(seconds, actor.spot, HEADING, this.findStepOn(actor.supportId, actor.spot)?.stride !== undefined) ?? false;
    if (actor.walk && !isWalking && actor.walk !== actor.ahead) this.settle(actor);
    if (isWalking) {
      const floor = actor.view.mode === "walk" ? this.findFloor(actor.spot.x, actor.spot.y, actor.spot.z) : null;
      actor.supportId = floor?.supportId ?? null;
      if (floor) actor.spot.y = this.findStepOn(floor.supportId, actor.spot)?.way ?? floor.y;
    }
    if (actor.faces && (actor.faces.seconds -= seconds) <= 0) actor.faces = null;
    if (actor.glance && (actor.glance.seconds -= seconds) <= 0) actor.glance = null;
    const goal = actor.faces ? Math.atan2(actor.faces.spot.x - actor.spot.x, actor.faces.spot.z - actor.spot.z) : isWalking && Math.hypot(HEADING.x, HEADING.z) > 0.01 ? Math.atan2(HEADING.x, HEADING.z) : actor.walk ? actor.yaw : MathUtils.degToRad(actor.view.facing);
    const turn = Math.atan2(Math.sin(goal - actor.yaw), Math.cos(goal - actor.yaw));
    actor.yaw += turn * (1 - Math.exp(-seconds * TURN_RATE * (1 + 2 * (actor.walk?.winding ?? 0))));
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
    actor.supportId = actor.view.supportId;
    actor.spot.y = this.findStepOn(actor.supportId, actor.spot)?.way ?? actor.spot.y;
  }

  private findWay(x: number, y: number, z: number): number {
    const floor = this.findFloor(x, y, z);
    return this.findStepOn(floor.supportId, { x, y, z })?.way ?? floor.y;
  }

  /// Правила бачать сходи рівним схилом, а дах — площиною; стопи стають на намальоване.
  private findGround = (x: number, y: number, z: number, hasSteep = false): number => this.findKnownGround(x, y, z, hasSteep) ?? y;

  /// null — поруч немає жодної опори.
  private findKnownGround(x: number, y: number, z: number, hasSteep = false): number | null {
    const floor = this.findFloor(x, y, z, hasSteep);
    if (!floor.supportId && floor.y === y) return null;
    const step = this.findStepOn(floor.supportId, { x, y, z });
    return step ? step.top : floor.y + this.findRoofRise(floor.supportId, x, z);
  }

  /// Гонт і стріха лежать над площиною правил або трохи нижче за неї.
  private findRoofRise = (supportId: string | null, x: number, z: number) => (supportId ? this.props.stage.world.findRoofTop(supportId, x * 1000, z * 1000) : 0);

  /// Висоти — у метрах.
  private findStepOn(supportId: string | null, { x, y, z }: { x: number; y: number; z: number }): StairStep | null {
    const stairs = this.findUneven(supportId, "stairs");
    const step = stairs && findStairStep(stairs, x * 1000, z * 1000, y * 1000);
    return step && { ...step, top: step.top / 1000, height: step.height / 1000, ...(step.way !== undefined && { way: step.way / 1000 }), ...(step.stride && { stride: step.stride / 1000 }) };
  }

  private findUneven<Kind extends "stairs" | "roof">(supportId: string | null, kind: Kind) {
    if (!supportId) return null;
    const { nodes } = this.props.stage;
    if (nodes !== this.uneven.nodes) this.uneven = { nodes, byId: new Map(nodes.flatMap((node) => (node.kind === "stairs" || node.kind === "roof" ? [[node.id, node] as const] : []))) };
    const found = this.uneven.byId.get(supportId);
    return found?.kind === kind ? (found as Extract<WorldNode, { kind: Kind }>) : null;
  }

  private findFloor(x: number, y: number, z: number, hasSteep = false): { y: number; supportId: string | null } {
    const { space } = this.props.stage;
    const surfaces = hasSteep ? space.listAllSurfaces(x * 1000, z * 1000) : space.listSurfaces(x * 1000, z * 1000);
    let best: { y: number; supportId: string | null } = { y, supportId: null };
    let gap = 0.6;
    for (const surface of surfaces) {
      const distance = Math.abs(surface.y / 1000 - y);
      if (distance < gap) [best, gap] = [{ y: surface.y / 1000, supportId: surface.supportId }, distance];
    }
    return best;
  }

  /// Одне запізнення на весь знімок: так черга загону лишається чергою.
  private findLagMs(views: readonly WorldActorView[]): number {
    const ages = views.flatMap((view) => {
      const known = this.actors.get(view.key);
      return known && !known.ahead && view.move && view.move.ageMs <= LATE_MOVE_MS && hasMoved(known, view) ? [view.move.ageMs] : [];
    });
    return Math.max(0, ...ages);
  }

  private replayFromStart(known: CrewActor, move: WorldActorMove, lagMs: number): WorldActorMove {
    const replay = { ...move, ageMs: move.ageMs - lagMs };
    if (!known.walk) return replay;
    const points = [toVec3Mm(known.spot), ...move.points.slice(1)];
    const lengthMm = measureLength(points) + findDragMm({ points, mode: move.mode }, this.props.stage.nodes);
    return { ...replay, points, durationMs: findMoveDurationMs(lengthMm, move.mode, known.person.conditions) };
  }

  private put(view: WorldActorView, person: WorldPerson, lagMs: number) {
    const known = this.actors.get(view.key);
    const { key: figureKey, build } = this.chooseFigure(view, person, known?.figureKey ?? "");
    if (!known) return this.add(view, person, figureKey, build);
    const isNewer = view.revision > known.view.revision;
    if (isNewer) {
      /// Знімок міг обігнати відповідь на команду: хід, уже пройдений наперед, назад не відмотуємо.
      let { move } = view;
      if (move && known.ahead) move = { ...move, ageMs: Math.max(move.ageMs, known.ahead.ageMs) };
      else if (move && move.ageMs <= LATE_MOVE_MS && hasMoved(known, view)) move = this.replayFromStart(known, move, lagMs);
      known.ahead = null;
      known.walk = isWalkAlive(move) ? new Walk(move, this.props.stage.nodes) : null;
      known.view = view;
      if (!known.walk) {
        this.settleSpot(known);
        known.footing = null;
        known.figure.jumpTo();
      }
    } else if (view.revision === known.view.revision) known.view = { ...view, facing: known.walk ? view.facing : known.view.facing };
    if (known.figureKey !== figureKey) {
      const old = known.figure;
      this.dropShape(known);
      /// Нова фігура — до прибирання старої: спільна модель істот зникає разом з останнім, хто нею користується.
      this.moveLampShadow(known, known.shadedSpot);
      this.lampShadowSeconds = LAMP_SHADOW_REST_SECONDS;
      known.figure = this.stand(build());
      known.owedSeconds = THRIFTY_REST_SECONDS;
      known.figureKey = figureKey;
      old.dispose();
      takePosture(known.figure, STANDING, known.person, true);
    }
    this.fitRing(known);
    if (known.holdSeconds <= 0 && !isWorldHeld() && isHealthChanged(known.person, person)) known.holdSeconds = EVENT_GRACE_SECONDS;
    this.dress(known, known.holdSeconds > 0 ? { ...person, health: known.person.health, isDown: known.person.isDown, conditions: known.person.conditions } : person);
    this.askModel(view);
  }

  /// Дика форма чи збільшення міняють тіло: під ним інше кільце, і влучити треба в нове.
  private fitRing(actor: CrewActor) {
    const radius = findActorBody(actor.view.size).radius / 1000;
    if (radius === actor.radius) return;
    actor.ring.dispose();
    [actor.radius, actor.ring] = [radius, new ActorRing(actor.place, radius, actor.person.tone, this.rings)];
  }

  private dress(actor: CrewActor, person: WorldPerson) {
    takePosture(actor.figure, actor.person, person, isWorldHeld());
    actor.figure.setAlert(person.isFighting);
    actor.person = person;
    actor.label.show(person, actor.key === this.turnKey);
  }

  private add(view: WorldActorView, person: WorldPerson, figureKey: string, build: () => ActorFigure) {
    const place = new Group();
    const radius = findActorBody(view.size).radius / 1000;
    const actor: CrewActor = {
      key: view.key, view, person, figureKey, figure: this.stand(build()), place, radius, ring: new ActorRing(place, radius, person.tone, this.rings),
      label: new ActorLabel(this.props.overlay), spot: new Vector3(), shadedSpot: new Vector3(), yaw: MathUtils.degToRad(view.facing), waterTop: 0, lift: 0, hoverRise: null, shape: null, supportId: view.supportId, footing: null, walk: isWalkAlive(view.move) ? new Walk(view.move, this.props.stage.nodes) : null, faces: null, glance: null, holdSeconds: 0, owedSeconds: THRIFTY_REST_SECONDS,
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
    this.warmCreatures.delete(model);
    const { signal } = this.leaving;
    const load = async () => {
      const { CreatureYard } = await import("../creatures/creature-yard");
      signal.throwIfAborted();
      const { scene, shared, quality } = this.props.stage;
      this.yard ??= new CreatureYard(scene, shared, quality);
      await this.yard.load(recipe);
    };
    await insist(load, signal, { onCodeLost: offerReopeningOnce }).finally(() => this.askedModels.delete(model));
    if (!signal.aborted) await this.props.stage.settle().catch(() => undefined);
    if (signal.aborted) return;
    this.warmCreatures.add(model);
    this.show(this.views, this.people, this.turnKey);
    this.props.wake();
  }

  /// Від найточнішого вигляду до портрета. Поки новий вигляд того самого роду в дорозі, лишається той, що вже стоїть.
  private chooseFigure(view: WorldActorView, person: WorldPerson, shown: string): { key: string; build: () => ActorFigure } {
    const { stage, isCalm, isEconomy, wake } = this.props;
    const { model, creature } = view;
    const look = isEconomy && view.look ? swapCardHair(view.look) : view.look;
    const { models, assets, findGround } = this;
    const seed = hashKey(view.key);
    const looks = person.form ? { ...person, name: person.form.name, imageUrl: person.form.imageUrl ?? person.imageUrl } : person;
    const portrait = { key: `portrait:${view.size}:${person.tone}:${looks.name}:${looks.imageUrl}`, build: () => new PortraitFigure(stage.shared, looks, findActorBody(view.size), isCalm, this.portraits) };
    const waitAs = (kind: string) => ({ ...portrait, key: shown.startsWith(kind) ? shown : portrait.key });
    if (model) {
      const loaded = this.readyModels.has(buildAssetKey(model)) && models?.peek(model, FIRST_LEVEL);
      if (!models || !loaded) return waitAs(`file:${model.assetId}:`);
      const gear = loaded.motions && look ? look.slots : null;
      return { key: `file:${buildAssetKey(model)}:${JSON.stringify([model.acts, gear])}`, build: () => new ModelFigure(loaded, { asset: model, store: models, findGround, seed, isLight: stage.quality === "light", isCalm, wake, gear, settle: stage.settle }) };
    }
    if (creature && this.warmCreatures.has(buildModelKey(creature)) && this.yard?.has(creature)) return { key: `creature:${JSON.stringify(creature)}`, build: () => this.yard?.build(creature, findGround, seed / 9973) ?? portrait.build() };
    if (look?.model !== "bard" || !assets) return portrait;
    const build = () => new HeroFigure(stage.shared, assets, look, findGround, seed, stage.quality, isCalm);
    if (!prepareHero(assets, look, this.showHeroes)) return waitAs("model:");
    if (this.heroWarmth !== "warm") {
      void this.warmHeroes(build);
      return waitAs("model:");
    }
    return { key: `model:${JSON.stringify(look)}`, build };
  }

  /// Матеріали в усіх героїв однакові, тож досить зібрати шейдери на першому: інакше кадр з його появою завмер би.
  /// Останній власник шейдера забирає його із собою, тому перший герой живе схованим, доки не закриють світ. Схованим у сцені: інший набір ламп збирає шейдери лише того, що в ній є.
  private async warmHeroes(build: () => HeroFigure) {
    if (this.heroWarmth !== "cold") return;
    this.heroWarmth = "warming";
    const first = build();
    first.root.visible = false;
    this.warmHair = buildHeroSamples(this.props.stage.shared, first.root, this.props.stage.quality, !this.props.isEconomy);
    first.root.add(this.warmHair.root);
    this.props.stage.scene.add(first.root);
    await this.props.stage.settle().catch(() => undefined);
    if (this.leaving.signal.aborted) return first.dispose();
    this.warmHero = first;
    this.heroWarmth = "warm";
    this.showHeroes();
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
    this.moveLampShadow(actor, actor.shadedSpot);
    this.dropShape(actor);
    actor.figure.dispose();
    actor.ring.dispose();
    actor.label.remove();
    actor.place.removeFromParent();
    this.actors.delete(actor.key);
  }
}

function isInFrame({ spot, figure }: CrewActor, camera: PerspectiveCamera, edge: number): boolean {
  const { x, y, z } = new Vector3(spot.x, spot.y + figure.height / 2, spot.z).project(camera);
  return Math.abs(x) < edge && Math.abs(y) < edge && z < 1;
}

const hasMoved = (known: CrewActor, view: WorldActorView) => view.revision > known.view.revision && String(view.at) !== String(known.view.at);
const isHealthChanged = (before: WorldPerson, after: WorldPerson) => before.isDown !== after.isDown || before.health?.label !== after.health?.label;
const hashKey = (key: string) => [...key].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 9973, 7);
export const toVec3Mm = ({ x, y, z }: Vector3): Vec3Mm => [Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000)];
