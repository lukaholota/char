import { Group, type Color, type Mesh, type Vector3 } from "three";
import type { CastPart } from "@/rules/world3d/spells/effect-steps";
import type { AssetLevel } from "@/rules/world3d/assets/limits";
import { pickLevel } from "@/rules/world3d/assets/pick-level";
import type { HeroGear } from "@/rules/world3d/heroes/items";
import type { WorldActorView } from "@/rules/world3d/protocol";
import type { LoadedModel, ModelStore } from "../assets/model-loader";
import type { FindGround } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import { ImportedBody } from "../motion/imported-body";
import type { ActorFigure, FigureBearing } from "./actor-figure";
import { ClipBody } from "./clip-body";
import { FigureGlow } from "./figure-glow";
import type { HeldGear } from "./held-gear";

export type ActorModel = NonNullable<WorldActorView["model"]>;
/// gear і settle — лише для того, хто тримає зброю: settle збирає її шейдери до показу.
type Props = { asset: ActorModel; store: ModelStore; findGround: FindGround; seed: number; isLight: boolean; isCalm: boolean; wake: () => void; gear?: HeroGear | null; settle?: () => Promise<unknown> };
const EMPTY_HANDS: HeroGear = { main: null, off: null };

/// Фігуру ставлять, щойно прийшов цей рівень: решта довантажується за відстанню.
export const FIRST_LEVEL: AssetLevel = 2;
/// Далека модель рухається рідше: зайвих кадрів із такої відстані не видно.
const FAR = [{ beyond: 34, seconds: 1 / 15 }, { beyond: 17, seconds: 1 / 30 }] as const;

/// Власна модель на полі: на нашому скелеті — рухами кімнати, на своєму — рухами файла, без скелета — нерухомою фігуркою.
export class ModelFigure implements ActorFigure {
  readonly root = new Group();
  readonly height: number;
  private readonly glowing = new FigureGlow();
  private readonly body: RoomBody | ClipBody;
  private readonly levels = new Map<AssetLevel, readonly Mesh[]>();
  private readonly asked = new Set<AssetLevel>([FIRST_LEVEL]);
  private level: AssetLevel = FIRST_LEVEL;
  private isDown = false;
  private isDisposed = false;
  private wasSeen = false;
  private waited = 0;

  constructor(model: LoadedModel, private readonly props: Props) {
    this.height = model.size.y;
    this.body = model.motions ? new RoomBody(model, model.motions, props) : new ClipBody(model, props.asset.acts, props.isCalm);
    this.levels.set(FIRST_LEVEL, this.body.listFirst());
    this.root.add(this.body.root);
    if (this.body instanceof RoomBody && (props.gear?.main || props.gear?.off)) this.takeGear(this.body, props.gear).catch((error: unknown) => console.warn("Зброя моделі не завантажилась", error));
  }

  update(bearing: FigureBearing, _wind: Vector3, seconds: number) {
    if (!this.root.visible) {
      this.wasSeen = false;
      return;
    }
    if (!this.wasSeen) this.body.jumpTo();
    const distance = bearing.camera.distanceTo(bearing.spot);
    this.tuneLevel(distance);
    this.waited += seconds;
    if (this.wasSeen && this.waited < (FAR.find(({ beyond }) => distance > beyond)?.seconds ?? 0) - 0.002) return;
    this.body.update(this.isDown ? { ...bearing, lookAt: null } : bearing, this.waited);
    [this.wasSeen, this.waited] = [true, 0];
  }

  play(act: ActName) {
    return this.isDown ? 0 : this.body.play(act);
  }

  setDown(isDown: boolean, isInstant: boolean) {
    if (isDown === this.isDown) return;
    this.isDown = isDown;
    this.body.setDown(isDown, isInstant);
  }

  setProne(isProne: boolean, isInstant: boolean) {
    this.body.setProne(isProne, isInstant);
  }

  setAlert(isAlert: boolean) {
    this.body.setAlert(isAlert);
  }

  glow(tint: Color) {
    this.glowing.paint(this.root, tint);
  }

  jumpTo() {
    this.body.jumpTo();
  }

  findContact = (act: ActName) => (this.body instanceof RoomBody && !this.isDown ? this.body.findContact(act) : 0);
  takeFootfalls = () => (this.body instanceof RoomBody ? this.body.takeFootfalls() : undefined);
  findForwardHand = (part?: CastPart) => (this.body instanceof RoomBody ? this.body.findForwardHand(part) : null);
  findJoint = (bone: string) => (this.body instanceof RoomBody ? this.body.findJoint(bone) : null);

  dispose() {
    this.isDisposed = true;
    this.glowing.dispose();
    this.body.dispose();
    this.root.removeFromParent();
  }

  private async takeGear(body: RoomBody, gear: HeroGear) {
    const held = await (await this.props.store.openRack(this.props.isLight ? "light" : "high")).raise(gear);
    if (this.isDisposed) return held.dispose();
    body.take(held);
    held.root.visible = false;
    await this.props.settle?.().catch(() => undefined);
    held.root.visible = true;
    this.props.wake();
  }

  private tuneLevel(distance: number) {
    const wanted = pickLevel(distance, this.height, this.level, this.props.isLight);
    if (wanted === this.level) return;
    if (!this.levels.has(wanted)) return this.askLevel(wanted);
    this.level = wanted;
    this.levels.forEach((meshes, level) => meshes.forEach((mesh) => (mesh.visible = level === wanted)));
  }

  private askLevel(level: AssetLevel) {
    if (this.asked.has(level)) return;
    this.asked.add(level);
    this.props.store.load(this.props.asset, level).then((model) => {
      if (this.isDisposed) return;
      const meshes = this.body.addLevel(model);
      meshes.forEach((mesh) => (mesh.visible = false));
      this.levels.set(level, meshes);
      this.props.wake();
    }).catch(() => undefined);
  }
}

class RoomBody {
  readonly root = new Group();
  private readonly body: ImportedBody;
  private held: HeldGear | null = null;
  private isAlert = false;

  constructor({ meshes }: LoadedModel, motions: NonNullable<LoadedModel["motions"]>, { findGround, seed, gear }: Props) {
    this.root.add(...meshes.map((mesh) => mesh.clone()));
    this.body = new ImportedBody(this.root, motions, findGround, seed, gear ?? EMPTY_HANDS);
  }

  take(held: HeldGear) {
    this.held = held;
    held.follow(this.body);
    this.root.add(held.root);
  }

  listFirst = () => [...this.root.children] as Mesh[];

  addLevel({ meshes }: LoadedModel): Mesh[] {
    const level = new Group().add(...meshes.map((mesh) => mesh.clone()));
    this.body.wear(level);
    const added = [...level.children] as Mesh[];
    this.root.add(...added);
    return added;
  }

  /// Руками, що гребуть чи тримаються за стіну, зброю не тримають.
  update(bearing: FigureBearing, seconds: number) {
    this.body.setAlert(this.isAlert && bearing.way !== "climb" && bearing.way !== "swim");
    this.body.update(bearing, seconds);
    this.held?.follow(this.body);
  }

  play = (act: ActName) => this.body.motion.play(act);
  setAlert = (isAlert: boolean) => { this.isAlert = isAlert; };
  setProne = (isProne: boolean, isInstant: boolean) => this.body.motion.setProne(isProne, isInstant);
  jumpTo = () => this.body.motion.jumpTo();
  findContact = (act: ActName) => this.body.motion.findContact(act);
  takeFootfalls = () => this.body.motion.takeFootfalls();
  findForwardHand = (part?: CastPart) => this.body.motion.findForwardHand(part);
  findJoint = (bone: string) => this.body.motion.findJoint(bone);
  dispose = () => { this.held?.dispose(); this.body.dispose(); };

  setDown(isDown: boolean, isInstant: boolean) {
    this.body.motion.play(isDown ? "fall" : "rise");
    if (isInstant) this.body.motion.finish();
  }
}
