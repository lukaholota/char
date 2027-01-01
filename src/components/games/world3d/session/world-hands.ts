import { findLadderEnd } from "@/rules/world3d/movement/walk-graph";
import { toast } from "sonner";
import type { Vector3 } from "three";
import { useGameSessionLiveStore } from "@/lib/components/game/game-session-live-store";
import { cancelMapTargeting, useMapTargetingStore } from "@/lib/components/game/map-targeting";
import type { WorldActorRef, WorldMoveResult, WorldNewcomer } from "@/rules/world3d/protocol";
import { findActorBody } from "@/rules/world3d/actor-body";
import { canTouchThing } from "@/rules/world3d/combat/touch";
import { isLootThing, listLootOf } from "@/rules/world3d/loot";
import type { WorldThing } from "@/rules/world3d/things";
import { formatFeet, rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import type { ZoneView } from "@/rules/world3d/zones";
import { readQuickMove } from "../../world-client";
import type { ActorCrew, CrewActor } from "../actors/actor-crew";
import { listHazardRisks } from "../staging/plan-risks";
import type { WorldStage } from "../world-stage";
import { canUseHands } from "./can-lead";
import { HeldActor } from "./held-actor";
import { isSceneFighting } from "./scene-fight";
import type { WorldAim } from "./world-aim";
import { WorldGroup } from "./world-group";
import { TABLE_BUSY, type ThingReach, type WorldHudStore } from "./world-hud-store";
import { findSpotMm, type WorldNavigator } from "./world-navigator";
import type { LiftClaim } from "./world-input";
import type { Picked, ScreenSpot, WorldPicker } from "./world-picker";
import type { PlannedMove } from "./world-planner";
import { isTargeting, WorldRollAim } from "./world-roll-aim";
import { WorldRoute } from "./world-route";
import type { WorldOrder, WorldSync } from "./world-sync";

type Kit = {
  stage: WorldStage; crew: ActorCrew; picker: WorldPicker; navigator: WorldNavigator; aim: WorldAim; sync: WorldSync; hud: WorldHudStore; host: HTMLElement; overlay: HTMLElement; isCalm: boolean;
  findOwnKey(): string | null; listThings(): readonly WorldThing[]; readSize(): { width: number; height: number };
  readNewcomer(key: string, signal: AbortSignal): Promise<WorldNewcomer>; dressHeroes(): void; wake(): void;
};
type Choice = { id: string; label: string; note: string | null; picked: Picked };

const STEP_MM = 1524;
const HOVER_GAP_SECONDS = 0.05;
const APPROACH_MM = 1100;
const SAME_LEVEL_MM = 300;
const CURSOR_REACH_MM = 2600;
/// Стіл приймає 30 команд за 10 секунд: частіші дотики зливаються в останній.
const ORDER_GAP_MS = 340;
/// Між двома дотиками поспіль, доки людина веде героя, а не вибирає когось.
const LEADING_MS = 1000;
/// Посеред стрибка чи драбини не звернути: так часто питаємо, чи герой уже на ногах.
const FOOTING_CHECK_MS = 100;
const SIDE_KEYS: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/// Перетворює дотики, курсор і клавіші на наміри: кого вибрано, куди йти, що відчинити, куди чаклувати.
export class WorldHands {
  private readonly route: WorldRoute;
  readonly group: WorldGroup;
  private readonly rollAim: WorldRollAim;
  private readonly held: HeldActor;
  private choices: Choice[] = [];
  private hoverSpot: ScreenSpot | null = null;
  private mouseSpot: ScreenSpot | null = null;
  private lastSpot: ScreenSpot | null = null;
  private hoverIn = 0;
  /// Куди стрілки довели ціль, хоч би й шляху туди не було: так вони переступають перешкоду.
  private cursor: Vec3Mm | null = null;
  /// Наказ, що чекає відповіді на попередній. Новий завжди заступає старий.
  private nextTap: Picked | null = null;
  private nextTimer: ReturnType<typeof setTimeout> | undefined;
  private orderedAt = -Infinity;
  private pointedAt = -Infinity;
  /// Наказ відхилено, бо світ устиг змінитися: повторити раз, щойно прийде свіжий світ.
  private renewal: "none" | "waiting" | "used" = "none";
  private takeBack: (() => void) | undefined;

  constructor(private readonly kit: Kit) {
    this.route = new WorldRoute(kit);
    this.group = new WorldGroup(kit);
    this.rollAim = new WorldRollAim(kit);
    this.held = new HeldActor({ ...kit, sendPlace: (key, goal, retry) => this.send({ kind: "place", actor: toRef(key), goal: [...goal] }, retry) });
  }

  tap(spot: ScreenSpot) {
    this.lastSpot = spot;
    this.closeChoices();
    if (this.kit.aim.cast) return this.aimAt(spot);
    if (this.isPlacing()) return void this.held.drop(spot);
    const under = this.listUnder(spot);
    if (isTargeting()) return under[0] && this.act(under[0]);
    const picked = this.isLeading() ? under.find(({ kind }) => kind === "ground" || (kind === "actor" && this.group.isActive())) : this.lookPastWalker(under);
    if (picked?.kind === "ground") this.pointedAt = Date.now();
    if (picked) this.act(picked, spot.isAdditive);
    else if (!this.isLeading()) this.dropPlan();
  }

  /// Герой, якого ведуть, сам забігає під курсор: дотик крізь нього — це нове місце, а не вибір.
  private lookPastWalker(under: Picked[]): Picked | undefined {
    const [first] = under;
    const isWalker = first?.kind === "actor" && first.key === this.findMover()?.key && (this.kit.crew.findStride(first.key) !== null || Date.now() < this.pointedAt + LEADING_MS);
    return (isWalker && under.find(({ kind }) => kind === "ground")) || first;
  }

  /// Права кнопка чи довгий дотик: усе, що лежить під пальцем одне за одним.
  menu(spot: ScreenSpot) {
    this.lastSpot = spot;
    if (this.kit.aim.cast) return this.aimAt(spot);
    if (this.isPlacing()) return void this.held.drop(spot);
    const choices = this.listChoices(spot);
    if (choices.length < 2) return choices[0] ? this.act(choices[0].picked) : undefined;
    this.choices = choices;
    this.kit.hud.setState({ candidates: choices, candidateId: null });
  }

  hover(spot: ScreenSpot | null) {
    this.hoverSpot = this.mouseSpot = spot;
    this.held.point(spot);
    if (spot) this.lastSpot = spot;
    else this.paintHover(null);
  }

  cycle(step: number) {
    if (this.kit.aim.cast) return this.kit.aim.lift(step > 0 ? -1 : 1);
    if (!this.choices.length && this.lastSpot) this.choices = this.listChoices(this.lastSpot);
    if (!this.choices.length) return;
    const at = this.choices.findIndex(({ id }) => id === this.kit.hud.getState().candidateId);
    const next = this.choices[(at + step + this.choices.length + (at < 0 && step < 0 ? 1 : 0)) % this.choices.length];
    this.kit.hud.setState({ candidates: this.choices, candidateId: next.id });
    this.paintHover(next.picked);
  }

  choose(id: string) {
    const choice = this.choices.find((candidate) => candidate.id === id);
    this.closeChoices();
    if (choice) this.act(choice.picked);
  }

  /// Прицілу міняє висоту зони, шляху — висоту польоту, інакше — поверх, на який дивиться камера.
  private stepUp(direction: 1 | -1): true {
    const { aim, navigator } = this.kit;
    if (aim.cast) aim.lift(direction);
    else if (!this.route.lift(direction)) navigator.stepLevel(direction);
    return true;
  }

  /// Прицілу й точкам шляху Shift потрібен затиснутим, а показаному шляху й обраній цілі вистачає дотику.
  findClaim(code: string): LiftClaim {
    const { aim, hud } = this.kit;
    if (aim.cast || this.route.hasPins()) return code === "Space" ? "tap" : "alone";
    const hasTarget = hud.getState().focusKey !== null && useMapTargetingStore.getState().targeting !== null;
    return this.route.hasPlan() || (code === "Space" && hasTarget) ? "tap" : null;
  }

  press(code: string, event?: KeyboardEvent): boolean {
    const { aim, navigator, stage } = this.kit;
    if (SIDE_KEYS[code]) return this.nudge(SIDE_KEYS[code]);
    if (code === "PageUp" || code === "PageDown") return this.stepUp(code === "PageUp" ? 1 : -1);
    if (code === "ShiftLeft" || code === "ShiftRight") return this.stepUp(-1);
    if (code === "Tab") return this.rollAim.focus(event?.shiftKey ? -1 : 1);
    if (aim.wall && (code === "Space" || code === "Backspace")) {
      if (code === "Space") aim.pinPoint();
      else aim.unpinPoint();
      return true;
    }
    if (code === "Space") return this.rollAim.pickFocused() || this.route.pin() || this.stepUp(1);
    if (code === "Backspace") return this.route.unpin();
    if (code === "Enter") return this.confirm();
    if (code === "Escape") return this.escape();
    const key = this.findFocusKey();
    if (code === "KeyR" && aim.cast) aim.spin(1);
    else if (code === "KeyH" && key) navigator.goToActor(key);
    else if (code === "KeyF" && key) navigator.setMode(navigator.mode === "follow" ? "free" : "follow", key);
    else if (code === "KeyT") navigator.setMode(navigator.mode === "top" ? "free" : "top", key);
    else if (code === "Equal" || code === "Minus") navigator.zoom(code === "Equal" ? 0.8 : 1.25, null);
    else return false;
    return true;
  }

  select(key: string | null) {
    this.dropPlan();
    this.group.clear();
    this.kit.crew.mark({ selectedKey: key });
    this.kit.hud.setState({ selectedKey: key, isCardQuiet: false, thing: null, problem: null });
    this.refreshNearby();
  }

  inspect(thing: WorldThing) {
    this.dropPlan();
    this.kit.stage.cutaway.highlight(thing.key, 1);
    this.kit.hud.setState({ thing: { thing, reach: this.findReach(thing) }, problem: null });
  }

  /// Збирає загін від цього учасника; далі дотики додають, знімають і ставлять місце збору.
  gather(key: string) {
    this.select(null);
    this.group.start(key);
  }

  pinPoint = () => this.route.pin();
  unpinPoint = () => this.route.unpin();
  liftGoal = (direction: 1 | -1) => this.route.lift(direction);
  land = () => this.route.land();
  keepLevel = () => this.route.keepLevel();

  closeThing() {
    this.kit.stage.cutaway.highlight(null);
    this.kit.hud.setState({ thing: null });
  }

  /// Веде до того боку дверей, з якого коротше.
  approach(thing: WorldThing) {
    const mover = this.findMover();
    if (!mover) return;
    const sides = [APPROACH_MM, -APPROACH_MM].map((away): Vec3Mm => {
      const { x, z } = rotateFlat(0, away, thing.yaw);
      return [Math.round(thing.at[0] + x), thing.at[1], Math.round(thing.at[2] + z)];
    });
    const goals = sides.flatMap((side): Vec3Mm[] => {
      const surface = this.kit.stage.space.findSurfaceNear(side, CURSOR_REACH_MM);
      return surface ? [[side[0], Math.round(surface.y), side[2]]] : [];
    });
    this.closeThing();
    this.cursor = null;
    this.route.goNearest(mover, goals);
  }

  startZoneMove(zone: ZoneView, others: readonly ZoneView[]) {
    this.dropPlan();
    this.group.clear();
    this.kit.host.focus({ preventScroll: true });
    this.kit.aim.cancel();
    this.kit.aim.startMove({ zone, others, onMove: (goal) => void this.send({ kind: "zone-move", zoneId: zone.id, goal: [...goal] }) }, this.kit.crew.find(zone.ownerKey));
  }

  startPlacing(key: string | null) {
    this.dropPlan();
    this.group.clear();
    this.closeChoices();
    this.paintHover(null);
    this.kit.hud.setState({ placingKey: key, placingProblem: null, isPlacingBodiless: false, isPlacingDropped: false, problem: null, thing: null });
    if (key) {
      this.kit.host.focus({ preventScroll: true });
      this.held.take(key);
    } else this.held.release();
    this.kit.wake();
  }

  isHolding = () => this.held.isHolding();
  private isPlacing = () => this.kit.hud.getState().placingKey !== null;

  async confirmMove() {
    if (this.route.waitFound((isFound) => isFound && void this.confirmMove())) return;
    const { plan } = this.route;
    if (!plan?.card.canStop) return;
    const actor = this.kit.crew.find(plan.key);
    if (!actor) return this.dropPlan();
    const { hud } = this.kit;
    if (hud.getState().isBusy) return this.waitFree(() => this.route.plan === plan && void this.confirmMove());
    /// Шлях не з-під ніг (бій, підтвердження, посеред стрибка) — спершу докрокувати.
    if (this.kit.crew.findStride(plan.key) && !plan.from) return this.waitFooting(plan);
    const via = plan.via.length ? { via: plan.via.map((point): [number, number, number] => [...point]) } : {};
    hud.setState({ isGoing: true });
    this.orderedAt = Date.now();
    const takeBack = this.kit.crew.walkAhead(plan.key, plan.path, plan.mode);
    const reply = await this.send({ kind: "move", actor: toRef(plan.key), expect: { actorRev: plan.actorRev, geometryKey: this.kit.sync.snapshot.geometryKey }, goal: [...plan.goal], ...(plan.from ? { from: [...plan.from] } : {}), ...via, mode: plan.mode }, () => void this.confirmMove(), undefined, () => this.renew(plan));
    if (this.renewal === "waiting") return void (this.takeBack = takeBack);
    this.renewal = "none";
    hud.setState({ isGoing: false });
    if (!reply || reply === true) takeBack();
    if (reply) this.walk(plan, reply);
    this.goNext();
  }

  private waitFree(act: () => void) {
    const stop = this.kit.hud.subscribe(({ isBusy }) => {
      if (isBusy) return;
      stop();
      setTimeout(act, 0);
    });
  }

  private waitFooting(plan: PlannedMove) {
    const { crew } = this.kit;
    const check = () => {
      if (this.route.plan !== plan) return;
      const mover = crew.find(plan.key);
      if (!mover || !crew.findStride(plan.key)) return void this.confirmMove();
      if (!this.route.canTurn(mover)) return void setTimeout(check, FOOTING_CHECK_MS);
      this.route.go(mover, plan.asked);
      this.route.whenFound((isFound) => isFound && void this.confirmMove());
    };
    setTimeout(check, Math.min(FOOTING_CHECK_MS, (crew.findStride(plan.key)?.leftMs ?? 0) + 30));
  }

  /// false — відмову показати людині: повтор уже був або шлях обирали руками.
  private renew(plan: PlannedMove): boolean {
    if (this.renewal !== "none" || plan.via.length || isSceneFighting() || !readQuickMove()) return false;
    this.renewal = "waiting";
    this.nextTap ??= { kind: "ground", at: plan.asked, share: 0 };
    return true;
  }

  private goNext(takeBack?: () => void) {
    clearTimeout(this.nextTimer);
    this.nextTimer = setTimeout(() => {
      const next = this.nextTap;
      this.nextTap = null;
      if (next) this.act(next);
      /// Повторити нема як — герой вертається туди, де його бачить сервер.
      this.route.whenFound((isFound) => isFound || takeBack?.());
    }, Math.max(0, this.orderedAt + ORDER_GAP_MS - Date.now()));
  }

  private isTooSoon = () => !isSceneFighting() && readQuickMove() && Date.now() < this.orderedAt + ORDER_GAP_MS;

  /// Загін лишається вибраним: далі його ведуть до наступної кімнати.
  async confirmGather() {
    const { group } = this;
    if (!group.goal || !group.canGo()) return;
    const goal = group.goal;
    const reply = await this.send({ kind: "gather", actors: group.listKeys().map(toRef), goal: [...goal] }, () => void this.confirmGather());
    if (reply && group.isAt(goal)) group.dropGoal();
  }

  async send(order: WorldOrder, retry: () => void = () => void this.send(order), ownId?: string, renew?: () => boolean): Promise<WorldMoveResult | true | null> {
    const { hud, sync } = this.kit;
    if (hud.getState().isBusy) return null;
    hud.setState({ isBusy: true, problem: null });
    const reply = await sync.order(order, ownId);
    hud.setState(sync.isTableBusy ? { isBusy: false, problem: TABLE_BUSY, retry } : { isBusy: false });
    void sync.refresh();
    if (!reply) return null;
    if (reply.ok) {
      const isLoot = order.kind.startsWith("loot-");
      if (isLoot) hud.setState(({ bagMoves }) => ({ bagMoves: bagMoves + 1 }));
      if (reply.message && (isLoot || order.kind === "pull" || order.kind === "pass")) toast(reply.message);
      else if (reply.message) hud.setState({ problem: reply.message });
      return reply.move ?? true;
    }
    const isRenewed = reply.reason === "stale" && renew?.();
    this.clearRoute();
    if (!isRenewed) hud.setState({ problem: reply.message });
    return null;
  }

  /// Світ оновився: показаний шлях чинний, лише доки учасник і стіни ті самі.
  refresh() {
    const { crew, hud, aim } = this.kit;
    const { selectedKey, thing, problem } = hud.getState();
    const [shownPlan, hadGoal] = [this.route.plan !== null, this.route.hasGoal()];
    if (selectedKey && !crew.find(selectedKey)) this.select(null);
    this.held.refresh();
    this.route.refresh();
    if (this.renewal === "waiting") {
      this.renewal = "used";
      hud.setState({ isGoing: false });
      this.goNext(this.takeBack);
    }
    if (hadGoal && !this.route.hasGoal()) this.cursor = null;
    this.group.refresh();
    /// «Повторити» має дочекатися людини, доки є що повторювати.
    if (problem === TABLE_BUSY && shownPlan === (this.route.plan !== null)) hud.setState({ problem });
    if (thing) {
      const fresh = this.kit.listThings().find(({ key }) => key === thing.thing.key);
      hud.setState({ thing: fresh ? { thing: fresh, reach: this.findReach(fresh) } : null });
    }
    if (this.choices.some((choice) => this.isStale(choice))) this.closeChoices();
    aim.refresh();
    this.refreshNearby();
    /// Світ міг змінитися під нерухомою мишею; ціль, яку ведуть клавіші, миша не перебиває.
    if (!aim.cast && !isTargeting() && !this.choices.length) this.hoverSpot ??= this.mouseSpot;
  }

  update(seconds: number, wind: Vector3) {
    this.held.update(seconds, wind);
    const { host } = this.kit;
    if (this.isPlacing()) {
      host.style.cursor = "grabbing";
      return;
    }
    if (host.style.cursor === "grabbing") this.paintHover(null);
    this.hoverIn -= seconds;
    if (!this.hoverSpot || this.hoverIn > 0) return;
    this.hoverIn = HOVER_GAP_SECONDS;
    const spot = this.hoverSpot;
    this.hoverSpot = null;
    const { aim } = this.kit;
    if (!aim.cast) return this.paintHover(this.listUnder(spot)[0] ?? null);
    const point = this.findAimPoint(spot);
    if (point) aim.hover(point);
  }

  dispose() {
    this.held.dispose();
    clearTimeout(this.nextTimer);
    this.route.dispose();
    this.group.dispose();
  }

  findMover(): CrewActor | null {
    const { crew, hud, findOwnKey } = this.kit;
    const selected = crew.find(hud.getState().selectedKey);
    return selected?.view.canMove ? selected : crew.find(this.group.listKeys()[0] ?? findOwnKey());
  }

  /// Майстер без свого героя й без вибору: камера йде до першого з загону, а не мовчить.
  findFocusKey = () => this.findMover()?.key ?? this.kit.crew.list().find((actor) => !actor.view.isFoe)?.key ?? null;

  /// Поки ставлять точки чи збирають загін, двері й люди під курсором не перебивають дотик.
  private isLeading = () => this.group.isActive() || this.route.hasPins();

  private act(picked: Picked, isAdditive = false) {
    const { hud, crew } = this.kit;
    if (useMapTargetingStore.getState().targeting) return picked.kind === "actor" ? this.rollAim.pick(picked.key) : undefined;
    if (picked.kind === "actor" && (isAdditive || this.group.isActive())) return this.toggleMember(picked.key);
    if (this.group.isActive()) return picked.kind === "ground" ? this.leadGroup(picked.at) : undefined;
    if (picked.kind === "actor") {
      const isChosen = hud.getState().selectedKey !== picked.key || hud.getState().isCardQuiet;
      this.select(isChosen ? picked.key : null);
      return hud.setState({ picked: isChosen ? { key: picked.key } : null });
    }
    if (picked.kind === "thing") return this.inspect(picked.thing);
    if ((isAdditive || this.route.hasQueuedEdits()) && this.route.queueEdit(() => this.act(picked, isAdditive))) return;
    this.closeThing();
    if (isAdditive) this.route.pin();
    const mover = this.findMover();
    const at = (mover && picked.ladder && findLadderEnd(this.kit.stage.walkSpace, findActorBody(mover.view.size), picked.ladder, mover.view.at[1])) || picked.at;
    if (hud.getState().isGoing && mover) return void (this.nextTap = this.route.isAt(at) && this.renewal === "none" ? null : picked);
    if (this.route.isAt(at)) return isAdditive ? undefined : void this.confirmMove();
    if (!mover) return this.kit.navigator.lookInto(picked.at) ? undefined : hud.setState({ problem: "Оберіть, хто йде" });
    if (hud.getState().selectedKey !== mover.key) {
      this.select(mover.key);
      hud.setState({ isCardQuiet: true });
    }
    crew.mark({ selectedKey: mover.key });
    this.cursor = null;
    this.nextTap = null;
    if (!isAdditive && !this.route.hasPins() && this.isTooSoon()) {
      this.nextTap = picked;
      return this.goNext();
    }
    this.route.go(mover, at);
    if (isAdditive || this.route.hasPins()) return;
    this.route.whenFound((isFound) => isFound && this.moveQuickly());
  }

  private moveQuickly() {
    const { plan } = this.route;
    if (!plan || isSceneFighting() || !readQuickMove()) return;
    const isAsking = plan.card.isHandClimb || this.isChoosingHeight() || listHazardRisks(plan.plan).length > 0;
    if (!isAsking) return void this.confirmMove();
    /// Сервер приймає «з пів дороги», лише поки тіло йде: картка, що чекає, далі рахується з місця, де воно стане.
    const stride = plan.from && this.kit.crew.findStride(plan.key);
    if (stride) setTimeout(() => this.route.plan === plan && this.route.refresh(), stride.leftMs + 30);
  }

  /// Крилатому швидкий рух не дав би й глянути на висоту; коли її вже обрано, летить одразу.
  private isChoosingHeight() {
    const { plan } = this.kit.hud.getState();
    return plan !== null && plan.heightMm !== null && plan.flight !== "held";
  }

  private toggleMember(key: string) {
    const { selectedKey } = this.kit.hud.getState();
    if (!this.group.toggle(key, selectedKey)) return;
    this.dropPlan();
    this.kit.crew.mark({ selectedKey: null });
    this.kit.hud.setState({ selectedKey: null, thing: null });
  }

  private leadGroup(goal: Vec3Mm) {
    if (this.group.isAt(goal)) void this.confirmGather();
    else this.group.preview(goal);
  }

  private aimAt(spot: ScreenSpot) {
    const point = this.findAimPoint(spot);
    if (point) this.kit.aim.place(point);
  }

  /// Конус і лінію ведуть до істоти, якої торкнулися, а не до землі за її спиною.
  private findAimPoint(spot: ScreenSpot): Vec3Mm | null {
    const { aim, crew, picker, readSize } = this.kit;
    const [first] = picker.listAll(spot, readSize());
    const touched = first?.kind === "actor" && aim.canLeadTo(first.key) ? crew.find(first.key) : null;
    return touched?.view.at ?? picker.findPoint(spot, readSize());
  }

  private confirm(): boolean {
    const { hud, aim } = this.kit;
    const { candidateId, aim: card } = hud.getState();
    const { targeting } = useMapTargetingStore.getState();
    if (targeting) return this.rollAim.confirm(targeting);
    if (this.isPlacing() && !card) void this.held.drop();
    else if (candidateId) this.choose(candidateId);
    else if (card && !card.isPlaced) aim.lift(0);
    else if (card) aim.confirm();
    else if (this.group.canGo()) void this.confirmGather();
    else if (this.route.hasGoal()) void this.confirmMove();
    else return false;
    return true;
  }

  private escape(): boolean {
    const { hud, aim } = this.kit;
    const { candidates, placingKey, thing, selectedKey, problem } = hud.getState();
    if (isTargeting()) cancelMapTargeting();
    else if (candidates) this.closeChoices();
    else if (aim.cast) aim.cancel();
    else if (placingKey) this.startPlacing(null);
    else if (this.group.goal) this.group.dropGoal();
    else if (this.group.isActive()) this.group.clear();
    else if (this.route.hasGoal() || problem) this.dropPlan();
    else if (thing) this.closeThing();
    else if (selectedKey) this.select(null);
    else return false;
    return true;
  }

  /// Стрілки ведуть ціль по підлозі кроками 5 футів відносно погляду камери.
  private nudge([right, back]: [number, number]): boolean {
    const { aim, stage, navigator } = this.kit;
    const [sin, cos] = [Math.sin(stage.rig.want.yaw), Math.cos(stage.rig.want.yaw)];
    const [dx, dz] = [(right * cos + back * sin) * STEP_MM, (-right * sin + back * cos) * STEP_MM];
    if (aim.cast) {
      aim.shift(dx, dz);
      return true;
    }
    const { placingKey } = this.kit.hud.getState();
    if (placingKey) {
      const goal = this.held.nudge(dx, dz, CURSOR_REACH_MM);
      if (goal) navigator.attend(placingKey, goal);
      return true;
    }
    if (this.route.hasQueuedEdits()) return this.route.queueEdit(() => this.nudge([right, back]));
    const mover = this.kit.crew.find(this.group.listKeys()[0]) ?? this.findMover();
    if (!mover) return false;
    const from = this.group.goal ?? this.cursor ?? this.route.findFloor() ?? findSpotMm(mover);
    const surface = stage.space.findSurfaceNear([from[0] + dx, from[1], from[2] + dz], CURSOR_REACH_MM);
    if (!surface) return true;
    const goal: Vec3Mm = [Math.round(from[0] + dx), Math.round(surface.y), Math.round(from[2] + dz)];
    this.cursor = goal;
    if (this.group.isActive()) this.group.preview(goal);
    else this.route.go(mover, goal, "cursor");
    navigator.attend(mover.key, goal);
    return true;
  }

  dropPlan() {
    this.nextTap = null;
    this.clearRoute();
  }

  private clearRoute() {
    this.cursor = null;
    this.route.drop();
  }

  private walk({ key, mode }: PlannedMove, move: WorldMoveResult | true) {
    const { problem } = this.kit.hud.getState();
    this.clearRoute();
    this.kit.hud.setState({ problem });
    if (move === true) return;
    this.kit.crew.walkOwn(key, move, mode);
    const goal = move.points.at(-1);
    if (goal) this.kit.navigator.attend(key, goal);
    this.refreshNearby();
  }

  private findReach(thing: WorldThing): ThingReach {
    const { stage, sync } = this.kit;
    const toucher = this.findTouchers();
    if (typeof toucher === "string") return toucher;
    return toucher.some(({ view }) => canTouchThing(stage.space, sync.document.nodes, thing, view.at, findActorBody(view.size))) ? "near" : "far";
  }

  /// Те саме коло, що й на сервері: у бою до речі береться лише той, чий хід, і лише хто здатен діяти.
  private findTouchers(): CrewActor[] | "waiting" | "helpless" {
    const { crew, sync } = this.kit;
    const { view } = useGameSessionLiveStore.getState();
    if (view?.myRole === "GM") return [this.findMover() ?? []].flat();
    const own = crew.list().filter((actor) => actor.view.canMove);
    const acting = isSceneFighting() ? own.filter(({ key }) => key === sync.snapshot.turn?.key) : own;
    if (!acting.length) return isSceneFighting() ? "waiting" : [];
    const able = acting.filter(canUseHands);
    return able.length ? able : "helpless";
  }

  private refreshNearby() {
    const { hud, listThings } = this.kit;
    const { items } = hud.getState().loot;
    /// Порожні бочки й мішки не пропонуємо, але торкнутися їх можна.
    const isWorthTouch = (thing: WorldThing) => !isLootThing(thing) || listLootOf(thing, items).length > 0;
    hud.setState({ nearby: listThings().filter((thing) => isWorthTouch(thing) && this.findReach(thing) === "near") });
  }

  /// Поки обирають ціль кидка, поручні, двері й підлога перед нею дотику не перехоплюють.
  private listUnder(spot: ScreenSpot): Picked[] {
    const under = this.kit.picker.listAll(spot, this.kit.readSize());
    return isTargeting() ? this.rollAim.sortUnder(under) : under;
  }

  private listChoices(spot: ScreenSpot): Choice[] {
    const from = this.findMover()?.view.at[1] ?? 0;
    return this.listUnder(spot).map((picked, index) => ({ id: String(index), picked, ...this.describe(picked, from) })).filter(isNewLevel);
  }

  private describe(picked: Picked, fromY: number): { label: string; note: string | null } {
    if (picked.kind === "actor") return { label: this.kit.crew.find(picked.key)?.person.name ?? "Учасник", note: null };
    if (picked.kind === "thing") return { label: picked.thing.name, note: null };
    const rise = picked.at[1] - fromY;
    return { label: "Стати тут", note: Math.abs(rise) < SAME_LEVEL_MM ? "цей рівень" : `на ${formatFeet(Math.abs(rise))} ${rise > 0 ? "вище" : "нижче"}` };
  }

  /// Перелік стоїть, доки людина вибирає, а річ із нього майстер може тим часом сховати чи перейменувати.
  private isStale({ picked, label }: Choice): boolean {
    if (picked.kind === "actor") return this.kit.crew.find(picked.key)?.person.name !== label;
    return picked.kind === "thing" && !this.kit.listThings().some(({ key, name }) => key === picked.thing.key && name === label);
  }

  private closeChoices() {
    this.choices = [];
    this.kit.hud.setState({ candidates: null, candidateId: null });
  }

  private paintHover(picked: Picked | null) {
    const { stage, crew, host, hud } = this.kit;
    crew.mark({ hoveredKey: picked?.kind === "actor" ? picked.key : null });
    if (picked?.kind === "actor" && useMapTargetingStore.getState().targeting) hud.setState({ focusKey: picked.key });
    const chosen = hud.getState().thing?.thing.key ?? null;
    stage.cutaway.highlight(picked?.kind === "thing" ? picked.thing.key : chosen, picked?.kind === "thing" ? 0.7 : 1);
    host.style.cursor = picked && picked.kind !== "ground" ? "pointer" : "";
  }
}

/// Промінь ловить і ґрунт під підлогою, і підлогу під килимом: для гравця це одне місце, лишаємо ближче до камери.
function isNewLevel({ picked, note }: Choice, index: number, choices: Choice[]): boolean {
  if (picked.kind !== "ground") return true;
  return !choices.slice(0, index).some((upper) => upper.picked.kind === "ground" && (upper.note === note || Math.abs(upper.picked.at[1] - picked.at[1]) < SAME_LEVEL_MM));
}

export function toRef(key: string): WorldActorRef {
  const [kind, id] = key.split(":");
  return kind === "hero" ? { kind, memberId: Number(id) } : { kind: "creature", creatureId: Number(id) };
}
