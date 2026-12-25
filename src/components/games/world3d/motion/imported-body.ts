import { Matrix4, SkinnedMesh, Sphere, Vector3, type Object3D } from "three";
import type { HeroGear, HeroPose } from "@/rules/world3d/heroes/items";
import { findCarry, HeroCarry } from "../hero/tailored-carry";
import type { FindGround } from "./foot-planter";
import { HeroMotion, type Bearing } from "./hero-motion";
import { HeroRig } from "./hero-rig";
import type { MotionClips } from "./motion-clips";
import { findDraw } from "./weapon-acts";

const EMPTY_HANDS: HeroGear = { main: null, off: null };
/// Де суглоб голови в людини 1,8 м, під яку зроблено наші речі.
const AUTHOR_HEAD = 1.643;

/// Завантажена користувачем модель на нашому скелеті (rig "room"): рухається тими самими кліпами, а пропорції має свої.
/// model треба один раз додати до сцени; update сам ставить його на місце.
export class ImportedBody {
  readonly motion: HeroMotion;
  readonly rig: HeroRig;
  private readonly carry: HeroCarry;
  private readonly bounds: Sphere;
  private pose: HeroPose = "rest";
  /// Де речі насправді: зброя переходить у руку, лише коли та по неї дотяглася.
  private carried: HeroPose = "rest";
  private untilDrawn = 0;
  private clock = 0;

  constructor(private readonly model: Object3D, clips: MotionClips, findGround: FindGround, private readonly seed = 0, private readonly gear = EMPTY_HANDS) {
    this.rig = buildRig(model, clips.bones);
    this.motion = new HeroMotion(this.rig, clips, findGround, seed);
    const tall = this.rig.findRest("head").y;
    this.carry = new HeroCarry(this.rig, gear, tall / AUTHOR_HEAD);
    /// Межі з запасом на замах і падіння: рахувати їх за кістками three.js не може, бо матриці рахуємо ми.
    this.bounds = new Sphere(new Vector3(0, tall / 2, 0), tall * 1.4);
    this.wear(model);
    this.hold("rest");
  }

  /// Інший рівень деталізації того самого файла стає на той самий скелет.
  wear(level: Object3D) {
    for (const mesh of listSkins(level)) {
      mesh.bindMode = "detached";
      mesh.bind(this.rig.skeleton, new Matrix4());
      mesh.boundingSphere = this.bounds;
    }
  }

  setAlert(isAlert: boolean) {
    const pose = isAlert ? "armed" : "rest";
    if (pose === this.pose) return;
    const draw = this.clock > 0 && !this.motion.isActing ? findDraw(this.gear) : null;
    this.hold(pose);
    this.untilDrawn = draw ? this.motion.start(draw) : 0;
  }

  /// Де зараз речі з рук і з-за пояса, у просторі моделі; string — наскільки пальці тримають тятиву.
  placeGear() {
    const facts = this.motion.handsFacts;
    return { places: this.carry.placeModels(this.carried, facts), string: facts.string, findFingers: (place: Matrix4) => this.carry.findFingers(place) };
  }

  update(bearing: Bearing, seconds: number) {
    const stand = this.motion.update(bearing, seconds);
    this.clock += seconds;
    this.model.position.copy(stand.spot);
    this.model.rotation.y = stand.yaw;
    const facts = this.motion.handsFacts;
    this.untilDrawn = facts.isArmed ? 0 : Math.max(0, this.untilDrawn - seconds);
    if (!this.untilDrawn) this.carried = facts.isArmed ? "armed" : this.pose;
    this.carry.poseHands(this.pose, this.clock, facts);
    this.motion.calmLimbs(seconds);
    this.rig.write();
  }

  dispose() {
    this.rig.dispose();
  }

  private hold(pose: HeroPose) {
    this.pose = pose;
    this.motion.hold(findCarry(this.gear, pose, [], this.seed));
  }
}

function listSkins(model: Object3D): SkinnedMesh[] {
  const skins: SkinnedMesh[] = [];
  model.traverse((part) => part instanceof SkinnedMesh && skins.push(part));
  return skins;
}

/// Сервер пише такі файли з нашими 53 кістками в нашій позі спокою, тож досить прочитати, де вони стоять.
function buildRig(model: Object3D, names: readonly string[]): HeroRig {
  const skins = listSkins(model);
  const { bones = [], boneInverses = [] } = skins[0]?.skeleton ?? {};
  if (bones.length !== names.length || names.some((name, at) => bones[at].name !== name)) throw new Error("Скелет моделі не наш: рухи кімнати їй не підходять");
  const joints = boneInverses.map((inverse) => ({ head: new Vector3().setFromMatrixPosition(inverse).negate().toArray() }));
  const { spots, boneIds } = readSkins(skins);
  return new HeroRig({ bones: bones.map(({ name, parent }) => ({ name, parent: bones.findIndex((bone) => bone === parent) })), body: spots.length / 3, boneIds }, { joints, spots });
}

function readSkins(skins: readonly SkinnedMesh[]) {
  const [spots, boneIds]: number[][] = [[], []];
  for (const { geometry: { attributes: { position, skinIndex, skinWeight } } } of skins) for (let at = 0; at < position.count; at += 1) {
    spots.push(position.getX(at), position.getY(at), position.getZ(at));
    const heaviest = [0, 1, 2, 3].reduce((best, slot) => (skinWeight.getComponent(at, slot) > skinWeight.getComponent(at, best) ? slot : best));
    boneIds.push(skinIndex.getComponent(at, heaviest), 0, 0, 0);
  }
  return { spots, boneIds };
}
