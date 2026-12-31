import { toast } from "sonner";
import { Group, MathUtils, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3 } from "three";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { Occupant } from "@/rules/world3d/path";
import { PLACE_PROBLEMS, settlePlace } from "@/rules/world3d/movement/place";
import type { WorldActorView, WorldMoveResult, WorldNewcomer } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { ActorCrew } from "../actors/actor-crew";
import type { WorldStage } from "../world-stage";
import { TABLE_BUSY, type WorldHudStore } from "./world-hud-store";
import type { ScreenSpot, WorldPicker } from "./world-picker";

type Kit = {
  stage: WorldStage; crew: ActorCrew; picker: WorldPicker; hud: WorldHudStore; overlay: HTMLElement; isCalm: boolean;
  readSize(): { width: number; height: number };
  readNewcomer(key: string, signal: AbortSignal): Promise<WorldNewcomer>;
  dressHeroes(): void;
  sendPlace(key: string, goal: Vec3Mm, retry: () => void): Promise<WorldMoveResult | true | null>;
};
type Settled = { ok: true; at: Vec3Mm } | { ok: false; text: string };
type Fall = { from: Vector3; to: Vector3; tilt: { x: number; z: number }; seconds: number; passed: number };
/// revision — яким сервер знав учасника, коли його взяли; null — на сцені його ще не було.
type Held = { key: string; revision: number | null; goal: Vec3Mm | null; settled: Settled | null; fall: Fall | null; hasArrived: boolean; leaving: AbortController };

const NO_GROUND = "Наведіть на підлогу чи землю — туди фігура й стане";
const STILL_BUSY = "Зачекайте мить: стіл ще виконує попередню дію";
const NO_REPLY = "Не поставлено: немає звʼязку зі столом. Спробуйте ще раз";

const [LIFT, START_LIFT] = [0.9, 1.6];
const FOLLOW_RATE = 12;
const [SWING_PULL, SWING_DRAG, SWING_PER_SPEED, SWING_LIMIT] = [60, 6, 0.12, 0.6];
const [SWAY, SWAY_RATE] = [0.05, 1.7];
const SETTLE_GAP_SECONDS = 0.05;
const SAME_GOAL_MM = 50;
const [FALL_SECONDS, FALL_SECONDS_PER_METER, FALL_LIMIT_SECONDS] = [0.28, 0.03, 0.5];
const ARRIVAL_LIMIT_SECONDS = 5;
const DOWN = new Vector3(0, -1, 0);
const RING_COLORS = { free: "#ffe2a0", refused: "#fb7185" } as const;
const HINT = "pointer-events-none absolute left-0 top-0 max-w-56 rounded-md bg-slate-950/85 px-2 py-1 text-center text-xs leading-tight ring-1";
const HINT_TONES = { free: "text-slate-100 ring-white/10", refused: "text-rose-200 ring-rose-300/40" } as const;

const hasOwnBody = ({ look, model, creature }: WorldNewcomer) => Boolean(model || creature || look?.model === "bard");
const toMeters = ([x, y, z]: Vec3Mm) => new Vector3(x / 1000, y / 1000, z / 1000);
const buildNewcomer = (key: string, at: Vec3Mm): WorldActorView => ({ key, at, supportId: null, facing: 0, mode: "walk", revision: 0, size: "MEDIUM", canMove: true, isFoe: false, look: null, move: null });

/// Фігура в магічній руці майстра: летить за курсором, гойдається й падає туди, де її відпустили.
export class HeldActor {
  private held: Held | null = null;
  private spot: ScreenSpot | null = null;
  private settleIn = 0;
  private seconds = 0;
  private readonly feet = new Vector3();
  private readonly want = new Vector3();
  private readonly swing = { x: 0, z: 0, speedX: 0, speedZ: 0 };
  private readonly carrier = new Group();
  private readonly ring = new Mesh(new RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2).translate(0, 0.06, 0), new MeshBasicMaterial({ color: RING_COLORS.free, transparent: true, opacity: 0.9, depthWrite: false }));
  private readonly hint = document.createElement("div");

  constructor(private readonly kit: Kit) {
    this.ring.renderOrder = 37;
    this.ring.frustumCulled = false;
    this.ring.visible = false;
    this.hint.hidden = true;
    this.hint.ariaHidden = "true";
    kit.stage.scene.add(this.carrier, this.ring);
    kit.overlay.append(this.hint);
  }

  isHolding = () => this.held !== null;
  private isInHand = () => this.held !== null && !this.held.fall;

  take(key: string) {
    this.release();
    const { crew, picker, readSize, stage } = this.kit;
    const actor = crew.find(key);
    const { width, height } = readSize();
    const goal = actor?.view.at ?? picker.findGround({ x: width / 2, y: height / 2 }, readSize());
    this.held = { key, revision: actor?.view.revision ?? null, goal, settled: null, fall: null, hasArrived: false, leaving: new AbortController() };
    this.feet.copy(actor?.spot ?? (goal ? toMeters(goal) : stage.rig.want.target));
    if (!actor) this.feet.y += START_LIFT;
    this.want.copy(this.feet);
    crew.carry(actor?.view ?? buildNewcomer(key, goal ?? [0, 0, 0]));
    this.settle();
    if (!actor) void this.dressNewcomer(this.held);
  }

  /// Поки вигляд не прийшов, у руці портретна фігурка: взяти її можна одразу.
  private async dressNewcomer(held: Held) {
    const look = await this.kit.readNewcomer(held.key, held.leaving.signal).catch(() => null);
    const view = this.kit.crew.findCarried()?.view;
    if (!look || !view || this.held !== held) return;
    this.kit.crew.carry({ ...view, ...look });
    this.kit.hud.setState({ isPlacingBodiless: !hasOwnBody(look) });
    this.kit.dressHeroes();
    if (!held.fall) this.settle();
  }

  point(spot: ScreenSpot | null) {
    if (spot) this.spot = spot;
  }

  /// Стрілки ведуть фігуру самі, доки миша знову не ворухнеться.
  nudge(dx: number, dz: number, reachMm: number): Vec3Mm | null {
    if (!this.held || !this.isInHand()) return null;
    const from: Vec3Mm = this.held.goal ?? [this.feet.x * 1000, this.feet.y * 1000, this.feet.z * 1000];
    const surface = this.kit.stage.space.findSurfaceNear([from[0] + dx, from[1], from[2] + dz], reachMm);
    if (!surface) {
      this.complain(PLACE_PROBLEMS.invalid);
      return null;
    }
    this.spot = null;
    const goal: Vec3Mm = [Math.round(from[0] + dx), Math.round(surface.y), Math.round(from[2] + dz)];
    this.aim(goal);
    return goal;
  }

  /// Кожне «ні» тут має слова: людина тицьнула й мусить знати, що робити далі.
  async drop(spot?: ScreenSpot) {
    const { held } = this;
    if (!held || held.fall) return;
    if (spot) {
      this.spot = spot;
      const goal = this.findGoal();
      if (!goal) return this.complain(NO_GROUND);
      this.aim(goal);
    }
    this.settle();
    const { settled } = held;
    if (!settled) return this.complain(NO_GROUND);
    if (!settled.ok) return this.complain(settled.text);
    if (this.kit.hud.getState().isBusy) return this.complain(STILL_BUSY);
    this.complain(null);
    held.revision = this.kit.crew.find(held.key)?.view.revision ?? null;
    this.startFall(held, toMeters(settled.at));
    const reply = await this.kit.sendPlace(held.key, settled.at, () => void this.drop());
    if (this.held !== held || held.hasArrived) return;
    if (reply) this.kit.hud.setState({ placingKey: null });
    else this.takeBack(held);
  }

  private startFall(held: Held, to: Vector3) {
    const seconds = this.kit.isCalm ? 0 : Math.min(FALL_SECONDS + this.feet.distanceTo(to) * FALL_SECONDS_PER_METER, FALL_LIMIT_SECONDS);
    held.fall = { from: this.feet.clone(), to, tilt: { x: this.swing.x, z: this.swing.z }, seconds, passed: 0 };
    this.kit.hud.setState({ isPlacingDropped: true });
  }

  /// Стіл відмовив — фігура знову в руці, а причина стоїть на картці.
  private takeBack(held: Held) {
    held.fall = null;
    const { hud } = this.kit;
    hud.setState({ isPlacingDropped: false });
    const { problem } = hud.getState();
    if (problem === TABLE_BUSY) return;
    hud.setState({ problem: null });
    this.complain(problem ?? NO_REPLY);
  }

  private complain(placingProblem: string | null) {
    const { hud } = this.kit;
    if (hud.getState().placingProblem !== placingProblem) hud.setState({ placingProblem });
  }

  /// Після кожного знімка: чи став учасник на місце і чи є ще кого тримати.
  refresh() {
    const { held } = this;
    if (!held) return;
    const actor = this.kit.crew.find(held.key);
    const hasMoved = actor != null && (held.revision === null || actor.view.revision > held.revision);
    if (held.fall) held.hasArrived ||= hasMoved;
    else if (held.revision === null && actor) this.letGo(`«${actor.person.name}» уже на сцені`);
    else if (!this.kit.crew.findCarried() || (held.revision !== null && !actor)) this.letGo("Цієї фігури вже нема на сцені");
    else this.settle();
    if (held.hasArrived && this.kit.hud.getState().placingKey === held.key) this.kit.hud.setState({ placingKey: null });
  }

  private letGo(reason: string) {
    toast.info(reason);
    this.release();
    this.kit.hud.setState({ placingKey: null, placingProblem: null });
  }

  release() {
    this.held?.leaving.abort();
    this.held = this.spot = null;
    Object.assign(this.swing, { x: 0, z: 0, speedX: 0, speedZ: 0 });
    this.ring.visible = false;
    this.hint.hidden = true;
    this.kit.crew.carry(null);
  }

  update(seconds: number, wind: Vector3) {
    const { held } = this;
    if (!held) return;
    const { placingKey, placingProblem, isBusy } = this.kit.hud.getState();
    if (!held.fall && placingKey !== held.key) return this.release();
    if (placingProblem === STILL_BUSY && !isBusy) this.complain(null);
    this.seconds += seconds;
    if (held.fall) this.fallDown(held.fall, seconds);
    else this.follow(held, seconds);
    if (held.fall && this.isDone(held, held.fall)) return this.release();
    this.pose(seconds, wind);
    this.paintHint(held);
  }

  /// Поки стіл не відповів, фігура чекає на землі: відмова ще може повернути її в руку.
  private isDone(held: Held, { passed, seconds }: Fall): boolean {
    const isAnswered = this.kit.hud.getState().placingKey !== held.key;
    return passed >= seconds && (held.hasArrived || (isAnswered && passed > ARRIVAL_LIMIT_SECONDS));
  }

  private follow(held: Held, seconds: number) {
    this.settleIn -= seconds;
    if (this.settleIn <= 0) {
      this.settleIn = SETTLE_GAP_SECONDS;
      const goal = this.findGoal();
      if (goal) this.aim(goal);
    }
    if (held.goal) this.want.copy(toMeters(held.goal)).setY(held.goal[1] / 1000 + LIFT);
    const before = this.feet.clone();
    if (this.kit.isCalm) return void this.feet.copy(this.want);
    this.feet.lerp(this.want, 1 - Math.exp(-FOLLOW_RATE * seconds));
    if (seconds > 0) this.swingBehind((this.feet.x - before.x) / seconds, (this.feet.z - before.z) / seconds, Math.min(seconds, 1 / 30));
  }

  private swingBehind(speedX: number, speedZ: number, seconds: number) {
    const { swing } = this;
    const lag = (speed: number) => MathUtils.clamp(-speed * SWING_PER_SPEED, -SWING_LIMIT, SWING_LIMIT);
    swing.speedX += ((lag(speedX) + Math.sin(this.seconds * SWAY_RATE) * SWAY - swing.x) * SWING_PULL - swing.speedX * SWING_DRAG) * seconds;
    swing.speedZ += ((lag(speedZ) + Math.cos(this.seconds * SWAY_RATE * 0.7) * SWAY - swing.z) * SWING_PULL - swing.speedZ * SWING_DRAG) * seconds;
    swing.x += swing.speedX * seconds;
    swing.z += swing.speedZ * seconds;
  }

  private fallDown(fall: Fall, seconds: number) {
    fall.passed += seconds;
    const share = fall.seconds ? Math.min(1, fall.passed / fall.seconds) : 1;
    this.feet.lerpVectors(fall.from, fall.to, share).setY(MathUtils.lerp(fall.from.y, fall.to.y, share * share));
    Object.assign(this.swing, { x: fall.tilt.x * (1 - share), z: fall.tilt.z * (1 - share), speedX: 0, speedZ: 0 });
  }

  /// Рука тримає за маківку, тож відстають і гойдаються ноги.
  private pose(seconds: number, wind: Vector3) {
    const carried = this.kit.crew.findCarried();
    if (!carried) return;
    const { figure, view } = carried;
    const { rig } = this.kit.stage;
    if (figure.root.parent !== this.carrier) this.carrier.add(figure.root);
    figure.root.visible = true;
    const grip = this.feet.clone().setY(this.feet.y + figure.height);
    this.carrier.quaternion.copy(new Quaternion().setFromUnitVectors(DOWN, new Vector3(this.swing.x, -1, this.swing.z).normalize()));
    this.carrier.position.copy(grip).sub(grip.clone().applyQuaternion(this.carrier.quaternion));
    this.carrier.updateMatrixWorld(true);
    const isStanding = this.held?.fall && this.held.fall.passed >= this.held.fall.seconds;
    figure.update({ spot: this.feet.clone(), yaw: this.kit.crew.find(view.key)?.yaw ?? view.facing, speed: 0, way: isStanding ? "walk" : "fly", lookAt: null, camera: rig.camera.position, cameraPitch: rig.now.pitch }, wind, seconds);
  }

  private findGoal = () => this.spot && this.kit.picker.findGround(this.spot, this.kit.readSize());

  private aim(goal: Vec3Mm) {
    const { held } = this;
    if (!held || (held.goal && Math.hypot(...goal.map((value, axis) => value - held.goal![axis])) < SAME_GOAL_MM)) return;
    held.goal = goal;
    this.complain(null);
    this.settle();
  }

  private settle() {
    const { held } = this;
    const carried = this.kit.crew.findCarried();
    if (!held?.goal || !carried) return;
    const { stage, crew } = this.kit;
    const occupants = crew.list().filter(({ key }) => key !== held.key).map(({ view }): Occupant => ({ at: view.at, body: findActorBody(view.size), isHostile: false }));
    const body = findActorBody(carried.view.size);
    const found = settlePlace(stage.space, held.goal, body, occupants);
    /// Літуна можна лишити й у повітрі: це знає лише стіл.
    const canHang = !found.ok && found.reason === "invalid" && Boolean(carried.view.ability?.budgetsMm.fly);
    held.settled = found.ok ? { ok: true, at: found.place.at } : canHang ? { ok: true, at: held.goal } : { ok: false, text: PLACE_PROBLEMS[found.reason] };
    this.ring.position.copy(toMeters(held.settled.ok ? held.settled.at : held.goal));
    this.ring.scale.setScalar(body.radius / 1000);
    this.ring.material.color.set(held.settled.ok ? RING_COLORS.free : RING_COLORS.refused);
    this.ring.visible = true;
  }

  private paintHint(held: Held) {
    const carried = this.kit.crew.findCarried();
    this.hint.hidden = !carried || held.fall !== null;
    if (!carried || held.fall) return;
    const refusal = held.settled?.ok === false ? held.settled.text : held.goal ? null : NO_GROUND;
    const text = refusal ?? carried.person.name;
    if (this.hint.textContent !== text) this.hint.textContent = text;
    this.hint.className = `${HINT} ${HINT_TONES[refusal ? "refused" : "free"]}`;
    const { width, height } = this.kit.readSize();
    const { x, y } = this.feet.clone().setY(this.feet.y + carried.figure.height + 0.25).project(this.kit.stage.rig.camera);
    /// Голова велетня буває за краєм екрана, а слова мають лишатися на ньому, нижче стрічки з портретами.
    const left = `clamp(8px, calc(${(((x + 1) / 2) * width).toFixed(1)}px - 50%), calc(${width - 8}px - 100%))`;
    const top = `clamp(calc(var(--world-strip, 0px) + 8px), calc(${(((1 - y) / 2) * height).toFixed(1)}px - 100%), calc(${height - 8}px - 100%))`;
    this.hint.style.transform = `translate(${left}, ${top})`;
  }

  dispose() {
    this.release();
    this.carrier.removeFromParent();
    this.ring.removeFromParent();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.hint.remove();
  }
}
