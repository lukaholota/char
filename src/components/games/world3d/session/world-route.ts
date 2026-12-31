import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { runSlice, type Steps } from "@/rules/world3d/movement/steps";
import { WAYPOINTS_LIMIT } from "@/rules/world3d/path";
import type { WorldSpace } from "@/rules/world3d/space";
import { findDistanceMm, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { readQuickMove } from "../../world-client";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import { PathRibbon } from "../path-ribbon";
import { listPlanRisks } from "../staging/plan-risks";
import type { WorldStage } from "../world-stage";
import { isSceneFighting } from "./scene-fight";
import { TABLE_BUSY, type WorldHudStore } from "./world-hud-store";
import { isAloft, stepMovePlan, type PlannedMove, type PlanOutcome } from "./world-planner";
import type { WorldSync } from "./world-sync";

type Kit = { stage: WorldStage; crew: ActorCrew; sync: WorldSync; hud: WorldHudStore };
/// Що робити, коли до нової цілі не дійти: прибрати показане, лишити його чи перевести туди лише курсор клавіатури.
type OnFail = "drop" | "keep" | "cursor";
/// Висота, якої тримається літун: наступні цілі ведуть його не нижче, доки він не сяде.
type Held = { key: string; y: number } | null;
type Goal = { key: string; asked: Vec3Mm; onFail: OnFail; held: Held; find: (mover: CrewActor) => Steps<PlanOutcome>; isRefresh?: boolean; hasEdits?: boolean };
type AfterSearch = (isFound: boolean) => void;
/// isStale — світ змінився посеред пошуку: знайдене покажемо й одразу звіримо ще раз.
type Search = Goal & { actorRev: number; space: WorldSpace; steps: Steps<PlanOutcome>; after: AfterSearch[]; isStale: boolean };

/// Дотик ближче за це — те саме місце, а не нова ціль.
export const SAME_PLACE_MM = 700;
const LIFT_STEP_MM = toMm(5);
/// Перший шматок іде в самому дотику, тож він короткий.
const FIRST_SLICE_MS = 5;
/// Між шматками браузер малює цілий кадр: коротші шматки розтягли б довгий пошук утричі.
const NEXT_SLICE_MS = 15;

/// Показаний шлях одного учасника й точки, через які його веде людина.
export class WorldRoute {
  private readonly ribbon = new PathRibbon();
  private pins: Vec3Mm[] = [];
  private held: Held = null;
  plan: PlannedMove | null = null;
  /// Шлях до нової цілі, який ще шукають: показаний доти лишається на місці.
  private search: Search | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly kit: Kit) {
    kit.stage.scene.add(this.ribbon.root);
  }

  hasPins = () => this.pins.length > 0;
  hasPlan = () => this.search !== null || this.plan !== null;
  hasGoal = () => (this.search ?? this.plan) !== null;

  isAt(at: Vec3Mm): boolean {
    const goal = this.search ?? this.plan;
    return goal !== null && findDistanceMm(goal.asked, this.keepHeight(goal.key, at)) < SAME_PLACE_MM;
  }

  /// Дія, що спирається на шлях, чекає незавершеного пошуку. false — чекати нема чого.
  waitFound(act: AfterSearch): boolean {
    this.search?.after.push(act);
    return this.search !== null;
  }

  /// Точку чи висоту застосують, щойно знайдуть шлях: доти нова ціль чекає черги, інакше правка зникла б разом зі скасованим пошуком.
  queueEdit(act: AfterSearch): boolean {
    if (this.search) this.search.hasEdits = true;
    return this.waitFound(act);
  }

  hasQueuedEdits = () => this.search?.hasEdits === true;

  whenFound(act: AfterSearch) {
    if (!this.waitFound(act)) act(this.plan !== null);
  }

  /// Опора під показаною ціллю.
  findFloor(): Vec3Mm | null {
    if (!this.plan) return null;
    const [x, y, z] = this.plan.asked;
    return [x, y - (this.plan.card.heightMm ?? 0), z];
  }

  go(mover: CrewActor, at: Vec3Mm, onFail?: OnFail) {
    if (!mover.view.ability?.budgetsMm.fly || (!this.plan && mover.view.mode !== "fly")) this.held = null;
    this.preview(mover, this.keepHeight(mover.key, at), onFail);
  }

  /// Веде до того з місць, куди дешевше дійти.
  goNearest(mover: CrewActor, goals: readonly Vec3Mm[]) {
    if (!goals.length) return this.kit.hud.setState({ problem: "Туди не пройти" });
    const find = (actor: CrewActor) => pickCheapest(goals.map((goal) => this.stepPlan(actor, goal)));
    this.seek(mover, { key: mover.key, asked: goals[0], onFail: "drop", held: this.held, find });
  }

  /// false — піднімати нікого: плану нема або герой без крил.
  lift(direction: 1 | -1): boolean {
    if (this.search && this.kit.crew.find(this.search.key)?.view.ability?.budgetsMm.fly) return this.queueEdit(() => this.lift(direction));
    const floor = this.plan?.card.heightMm == null ? null : this.findFloor();
    if (!this.plan || !floor) return false;
    this.holdAt(Math.max(floor[1], this.plan.asked[1] + direction * LIFT_STEP_MM), floor);
    return true;
  }

  land() {
    if (this.queueEdit(() => this.land())) return;
    const floor = this.findFloor();
    if (floor) this.holdAt(floor[1], floor);
  }

  keepLevel() {
    if (this.queueEdit(() => this.keepLevel())) return;
    const [mover, floor] = [this.plan && this.kit.crew.find(this.plan.key), this.findFloor()];
    if (mover && floor) this.holdAt(Math.max(floor[1], mover.view.at[1]), floor);
  }

  /// Нова точка під час ходьби без підтверджень: звертати з місця, де тіло зараз.
  private findDeparture({ key }: CrewActor): Vec3Mm | undefined {
    const stride = this.pins.length || isSceneFighting() || !readQuickMove() ? null : this.kit.crew.findStride(key);
    const floor = stride && this.kit.stage.space.findSurfaceNear(stride.at);
    return floor ? [stride.at[0], Math.round(floor.y), stride.at[2]] : undefined;
  }

  /// false — тіло ще в повітрі чи на драбині, або звертати на ходу зараз не можна.
  canTurn = (mover: CrewActor) => this.findDeparture(mover) !== undefined;

  private stepPlan(mover: CrewActor, asked: Vec3Mm) {
    const { stage, crew, sync } = this.kit;
    const via = isSamePoint(this.pins.at(-1), asked) ? this.pins.slice(0, -1) : this.pins;
    return stepMovePlan(stage.walkSpace, crew, mover, asked, sync.snapshot.turn, { via, from: this.findDeparture(mover), zones: sync.snapshot.zones, isMaster: useGameSessionLiveStore.getState().view?.myRole === "GM" });
  }

  private preview(mover: CrewActor, asked: Vec3Mm, onFail: OnFail = this.hasPins() ? "keep" : "drop", extras: Partial<Goal> = {}) {
    this.seek(mover, { key: mover.key, asked, onFail, held: this.held, find: (actor) => this.stepPlan(actor, asked), ...extras });
  }

  /// Короткий пошук встигає за перший шматок, і шлях видно одразу; довгий іде далі між кадрами. Новий скасовує попередній.
  private seek(mover: CrewActor, goal: Goal, after: AfterSearch[] = []) {
    this.cancelSearch();
    this.search = { hasEdits: false, ...goal, actorRev: mover.view.revision, space: this.kit.stage.walkSpace, steps: goal.find(mover), after, isStale: false };
    this.advance(FIRST_SLICE_MS);
  }

  private advance = (sliceMs = NEXT_SLICE_MS) => {
    const { search } = this;
    if (!search) return;
    const done = runSlice(search.steps, sliceMs);
    if (!done) {
      this.timer = setTimeout(this.advance, 0);
      return;
    }
    this.search = null;
    this.settle(search, done.value);
    for (const act of search.after) act(done.value.ok);
    if (search.isStale && !this.search) this.refresh();
  };

  private cancelSearch() {
    clearTimeout(this.timer);
    this.search?.steps.return({ ok: false, message: "" });
    this.search = null;
  }

  private settle({ asked, onFail, held, isRefresh = false }: Search, outcome: PlanOutcome) {
    if (outcome.ok) {
      this.held = held;
      return this.show(outcome.move, isRefresh);
    }
    const last = this.plan;
    if (onFail === "drop") this.drop();
    if (onFail === "cursor") {
      this.hide();
      if (last) this.plan = { ...last, asked, card: { ...last.card, canStop: false } };
    }
    this.kit.hud.setState({ problem: outcome.message });
  }

  /// «Стіл зайнятий» і «Повторити» лишаються, доки людина не вкаже щось нове.
  private show(move: PlannedMove, isRefresh = false) {
    const { stage, crew, sync, hud } = this.kit;
    const problem = isRefresh && hud.getState().problem === TABLE_BUSY ? TABLE_BUSY : null;
    this.plan = move;
    this.ribbon.show(stage.space, move.path, move.plan, this.pins, move.card.heightMm ?? 0);
    hud.setState({ plan: { ...move.card, pins: this.pins.length, isPinned: isSamePoint(this.pins.at(-1), move.asked), flight: this.findFlight(move), risks: listPlanRisks(move, crew, sync.snapshot.turn) }, problem });
  }

  private findFlight({ key, asked, card }: PlannedMove): "held" | "landing" | null {
    if (card.heightMm === null) return null;
    if (this.held?.key === key) return "held";
    const mover = this.kit.crew.find(key);
    return mover && isAloft(this.kit.stage.space, mover) && mover.view.at[1] > asked[1] ? "landing" : null;
  }

  /// Закріплює показану ціль: далі шлях піде через неї.
  pin(): boolean {
    if (this.queueEdit(() => this.pin())) return true;
    const { hud } = this.kit;
    if (!this.plan || !hud.getState().plan) return false;
    if (isSamePoint(this.pins.at(-1), this.plan.asked)) return true;
    if (this.pins.length >= WAYPOINTS_LIMIT) {
      hud.setState({ problem: `Не більше ${WAYPOINTS_LIMIT} точок на шляху` });
      return true;
    }
    this.pins = [...this.pins, this.plan.asked];
    this.show(this.plan);
    return true;
  }

  unpin(): boolean {
    if (this.queueEdit(() => this.unpin())) return true;
    if (!this.plan || !this.pins.length) return false;
    this.pins = this.pins.slice(0, -1);
    const mover = this.kit.crew.find(this.plan.key);
    if (mover) this.preview(mover, this.plan.asked, "cursor");
    return true;
  }

  /// Світ оновився: шлях чинний, лише доки учасник стоїть там само.
  refresh() {
    const { search, plan } = this;
    const shown = search ?? plan;
    if (!shown) return;
    const { crew, hud, stage } = this.kit;
    const { key, actorRev, asked } = shown;
    const actor = crew.find(key);
    if (actor?.view.revision === actorRev) {
      if (!search) return this.preview(actor, asked, "drop", { isRefresh: true });
      /// Часті оновлення не мають починати довгий пошук знову й знову.
      if (search.space === stage.walkSpace) search.isStale = true;
      else this.seek(actor, search, search.after);
      return;
    }
    const goal = search ? asked : plan!.goal;
    this.drop();
    /// На власній цілі учасник стоїть після свого «Іти», коли оновлення світу випередило відповідь.
    if (actor && findDistanceMm(actor.view.at, goal) >= SAME_PLACE_MM) hud.setState({ problem: `${key.startsWith("hero:") ? "Героя" : "Істоту"} переставили. Вкажіть місце ще раз` });
  }

  drop() {
    this.cancelSearch();
    this.pins = [];
    this.plan = null;
    this.hide();
  }

  dispose() {
    this.cancelSearch();
    this.ribbon.dispose();
  }

  private keepHeight = (key: string, [x, y, z]: Vec3Mm): Vec3Mm => {
    const held = this.search ? this.search.held : this.held;
    return [x, held?.key === key ? Math.max(y, held.y) : y, z];
  };

  /// Впершись у стелю, лишає показаний шлях і стару висоту.
  private holdAt(y: number, [x, floorY, z]: Vec3Mm) {
    const mover = this.plan && this.kit.crew.find(this.plan.key);
    if (mover) this.preview(mover, [x, y, z], "keep", { hasEdits: true, held: y > floorY ? { key: mover.key, y } : null });
  }

  private hide() {
    this.ribbon.hide();
    this.kit.hud.setState({ plan: null, problem: null });
  }
}

function* pickCheapest(plans: readonly Steps<PlanOutcome>[]): Steps<PlanOutcome> {
  let best: PlanOutcome = { ok: false, message: "Туди не пройти" };
  for (const steps of plans) {
    const outcome = yield* steps;
    if (outcome.ok && (!best.ok || outcome.move.card.costMm < best.move.card.costMm)) best = outcome;
  }
  return best;
}

const isSamePoint = (left: Vec3Mm | undefined, right: Vec3Mm) => left !== undefined && left.every((value, axis) => value === right[axis]);
