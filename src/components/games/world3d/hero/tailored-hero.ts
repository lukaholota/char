import { BufferAttribute, Euler, Group, Matrix3, Matrix4, Mesh, SkinnedMesh, Sphere, Vector3, type BufferGeometry, type Material } from "three";
import type { HeroBuild } from "@/rules/world3d/hero-build";
import type { HeroGear, HeroPose } from "@/rules/world3d/heroes/items";
import { BowDraw } from "../motion/bow-draw";
import { CapeCloth } from "../motion/cape-cloth";
import type { FindGround } from "../motion/foot-planter";
import { HeroMotion, type ActName, type Bearing } from "../motion/hero-motion";
import { HeroRig } from "../motion/hero-rig";
import { findDraw } from "../motion/weapon-acts";
import type { SharedUniforms } from "../world-material";
import { Cage, linkHead } from "./cage";
import { buildSkin, dropUnusedCorners, findBoneIndex, findSmoothNormals, measureTorso } from "./compile-hero";
import { createCostumeMaterial, type CostumeDyes } from "./costume-material";
import { buildEyes, createEyeMaterial, type EyeColors } from "./eyes";
import { createHeadMaterial, type HeadColors } from "./head-material";
import type { Detail, HeroAssets, HeroGrade, HeroParts } from "./hero-kit";
import { measureCloth, type ClothReach } from "./lay-hair";
import { listFigures, shapeBody, type BoneScales, type HeroBody } from "./shape-body";
import { FORGET_MS } from "./sharp-map";
import { createSkinMaterial } from "./skin-material";
import { findStrandDetail, findStrandFile, findStrandKind } from "./strand-detail";
import { buildStrands, STRAND_BOUNDS, type StrandLook } from "./strand-hair";
import { TailSway } from "./tail-sway";
import { findCarry, HeroCarry, listGearModels } from "./tailored-carry";
import { buildBust, buildProp, buildWear, keepBareSkin, listSways, openStrands, placeHead, shapeHead, showsBust, type EyeSpot } from "./tailored-parts";

export type { Detail, HeroKit as TailoredAssets } from "./hero-kit";
/// strands — назва файлу пасом і їхній вигляд; назва починається з виду: hair, brows, lashes або beard.
export type HeroLook = {
  build: HeroBuild; height: number; scales: BoneScales; head: HeroParts["head"]; morphs: Readonly<Record<string, number>>;
  skin: HeadColors; eyes: EyeColors; strands: Readonly<Record<string, StrandLook>>; wear: readonly string[]; dyes: CostumeDyes; gear: HeroGear;
};

const EYE_ABOVE_HEAD_JOINT = new Vector3(0, 0.04, 0.09);
const BODY_BOUNDS = new Sphere(new Vector3(0, 1, 0), 2.2);
const AUTHOR_HEIGHT = 1.8;
const HOLD_MS = 8000;

type Level = { group: Group; dispose: (() => void)[]; bow?: BowDraw; leftAt: number; bytes: number };

const weighGeometry = ({ attributes, index }: BufferGeometry) => Object.values(attributes).reduce((sum, { array }) => sum + array.byteLength, index?.array.byteLength ?? 0);

export const listParts = ({ head, build, strands, wear, gear }: HeroLook): HeroParts => ({ head, figures: listFigures(build.feminine), strands: Object.keys(strands), wear, props: listGearModels(gear) });

/// Герой у власному вбранні: спільний скелет і рухи, виліплена голова, волосся пасмами, плащ із вагою та речі в руках.
export class TailoredHero {
  readonly root = new Group();
  readonly rig: HeroRig;
  readonly motion: HeroMotion;
  private readonly body: HeroBody;
  private readonly normals: Float32Array;
  private readonly headPlace: Matrix4;
  private readonly strandPlace = { head: new Matrix4(), chest: new Matrix4() };
  private readonly materials: Record<"cloth" | "head" | "eye" | "hands", Material>;
  private readonly gaze: Matrix3;
  private readonly levels = new Map<Detail, Level>();
  private forgetting: ReturnType<typeof setTimeout> | undefined;
  private growing: { detail: Detail; level: Level; steps: Iterator<void> } | null = null;
  private readonly cage: Cage;
  private readonly sways: { update: (place: Matrix4, wind: Vector3, seconds: number, lean: number) => void }[];
  private readonly carry: HeroCarry;
  private reach: { wear: HeroGrade["wear"]; reach: ClothReach } | null = null;
  /// Гола шкіра однакова на всіх рівнях, тож сітка одна й живе разом із героєм.
  private bareSkin: BufferGeometry | null = null;
  private clock = 0;
  private detail: Detail | null = null;
  private holdsUntil = 0;
  private pose: HeroPose = "rest";
  /// Де речі насправді: зброя переходить у руку, лише коли та по неї дотяглася.
  private carried: HeroPose = "rest";
  private untilDrawn = 0;

  constructor(private readonly shared: SharedUniforms, private readonly assets: HeroAssets, private readonly look: HeroLook, findGround: FindGround, private readonly seed = 0) {
    const { library: { core, author }, motion, cloth, heads, skin, spread, links } = assets;
    const first = [...assets.grades.values()][0];
    this.body = shapeBody(assets.library, look.build, look.height, look.scales);
    this.normals = findSmoothNormals(this.body.spots, core.corners, core.index);
    this.headPlace = placeHead(core, this.body, first.head);
    const [wide, plain] = [measureTorso(this.body, core), measureTorso(author, core)];
    this.cage = new Cage(links, this.body.spots, wide.map((value, axis) => value / plain[axis]));
    const sways = listSways(first.wear, this.cage);
    this.rig = new HeroRig(core, this.body, sways.flatMap(({ bones }) => bones));
    this.motion = new HeroMotion(this.rig, motion, findGround, seed);
    this.sways = sways.map(({ slot, bones, links: length }) => (slot === "tail" ? new TailSway(this.rig, bones, seed) : new CapeCloth(this.rig, bones, length)));
    this.carry = new HeroCarry(this.rig, look.gear, look.height / AUTHOR_HEIGHT, sways.some(({ slot }) => slot === "cloak"));
    const eye = createEyeMaterial(shared, look.eyes);
    this.gaze = eye.gaze;
    this.materials = {
      cloth: createCostumeMaterial(shared, cloth, look.dyes), head: createHeadMaterial(shared, heads, spread, look.skin), eye: eye.material,
      hands: createSkinMaterial(shared, skin, { skin: look.skin.skin, blood: look.skin.blood, freckles: 0.1, relief: 0.6, gloss: look.skin.gloss }),
    };
    this.hold("rest");
    this.placeCarried();
  }

  hold(pose: HeroPose) {
    const draw = (pose === "armed") !== (this.pose === "armed") && this.clock > 0 ? findDraw(this.look.gear) : null;
    this.pose = pose;
    this.motion.hold(findCarry(this.look.gear, pose, this.look.wear, this.seed));
    this.untilDrawn = draw && !this.motion.isActing ? this.motion.start(draw) : 0;
  }

  play(act: ActName): number {
    return this.motion.play(act);
  }

  /// Поки бажаний рівень у дорозі, герой стоїть із найближчим наявним. patience — скільки мілісекунд цього кадру можна віддати на збирання; решта доробиться наступними викликами.
  setDetail(wanted: Detail, patience = Infinity, isClose = false) {
    this.assets.ask(wanted, isClose);
    if (this.isCrowded()) this.forgetLevels();
    if (this.detail !== null && wanted <= this.detail) this.holdsUntil = performance.now() + HOLD_MS;
    if (wanted === this.detail) return;
    const detail = [...this.assets.grades.keys()].reduce((best, found) => (Math.abs(found - wanted) < Math.abs(best - wanted) ? found : best));
    if (detail === this.detail || this.holdsAgainst(detail)) return;
    const level = this.levels.get(detail) ?? this.growLevel(detail, patience);
    if (!level) return;
    this.showLevel(detail, level);
    this.placeCarried();
    this.forgetLevels();
  }

  update(bearing: Bearing, wind: Vector3, seconds: number) {
    const stand = this.motion.update(bearing, seconds);
    this.clock += seconds;
    this.root.position.copy(stand.spot);
    this.root.rotation.y = stand.yaw;
    this.root.updateMatrixWorld(true);
    this.turnEyes(this.motion.looksAt);
    const facts = this.motion.handsFacts;
    this.untilDrawn = facts.isArmed ? 0 : Math.max(0, this.untilDrawn - seconds);
    if (!this.untilDrawn) this.carried = facts.isArmed ? "armed" : this.pose;
    this.carry.poseHands(this.pose, this.clock, facts);
    this.motion.calmLimbs(seconds);
    for (const sway of this.sways) sway.update(this.root.matrixWorld, wind, seconds, this.motion.slopeLean);
    this.rig.write();
    this.placeCarried();
    return stand;
  }

  dispose() {
    this.root.removeFromParent();
    clearTimeout(this.forgetting);
    [...this.levels.values(), this.growing?.level].forEach((level) => level?.dispose.forEach((drop) => drop()));
    if (this.bareSkin) this.assets.meshes.bytes -= weighGeometry(this.bareSkin);
    this.bareSkin?.dispose();
    Object.values(this.materials).forEach((material) => material.dispose());
    this.rig.dispose();
  }

  private showLevel(detail: Detail, level: Level) {
    const old = this.detail === null ? null : this.levels.get(this.detail);
    if (old) old.leftAt = performance.now();
    old?.group.removeFromParent();
    this.root.add(level.group);
    this.detail = detail;
  }

  private isCrowded = () => this.levels.size > 1 && this.assets.meshes.bytes > this.assets.meshes.most;

  /// Де на другий рівень місця нема, докладний ще якийсь час лишається й здалеку: інакше кожне хитання камери біля межі перебудовувало б героя.
  private holdsAgainst(coarser: Detail) {
    const { bytes, most } = this.assets.meshes;
    const shown = this.detail === null || coarser < this.detail || this.levels.has(coarser) ? null : this.levels.get(this.detail);
    return !!shown && bytes + shown.bytes > most && performance.now() < this.holdsUntil;
  }

  /// Щойно покинутий рівень лишається для повернення (навіть коли камера перестрибнула через один), решта звільняється за строком. Коли місця обмаль, лишається тільки поточний.
  private forgetLevels = () => {
    clearTimeout(this.forgetting);
    const isCrowded = this.isCrowded();
    const hidden = [...this.levels].filter(([detail]) => detail !== this.detail).sort(([, one], [, other]) => other.leftAt - one.leftAt);
    let next = Infinity;
    for (const [detail, level] of isCrowded ? hidden : hidden.slice(1)) {
      const left = isCrowded ? 0 : level.leftAt + FORGET_MS - performance.now();
      if (left > 0) next = Math.min(next, left);
      else {
        level.dispose.forEach((drop) => drop());
        this.levels.delete(detail);
      }
    }
    if (next < Infinity) this.forgetting = setTimeout(this.forgetLevels, next);
  };

  private buildBareSkin({ head, wear }: HeroGrade): BufferGeometry {
    const { core } = this.assets.library;
    const skin = buildSkin(core, this.body, this.normals);
    skin.setIndex(new BufferAttribute(keepBareSkin(core, [head, ...wear].map((pack) => pack.read("hides"))), 1));
    this.assets.meshes.bytes += weighGeometry(dropUnusedCorners(skin));
    return skin;
  }

  private growLevel(detail: Detail, patience: number): Level | null {
    if (this.growing?.detail !== detail) {
      this.growing?.level.dispose.forEach((drop) => drop());
      const level: Level = { group: new Group(), dispose: [], leftAt: 0, bytes: 0 };
      this.growing = { detail, level, steps: this.buildLevel(level, detail, this.assets.grades.get(detail)!) };
    }
    const { level, steps } = this.growing;
    const until = performance.now() + patience;
    while (!steps.next().done) if (performance.now() >= until) return null;
    this.growing = null;
    this.assets.meshes.bytes += level.bytes;
    level.dispose.push(() => { this.assets.meshes.bytes -= level.bytes; });
    this.levels.set(detail, level);
    return level;
  }

  /// Волосся вкладається на одяг один раз, за спрощеною сіткою.
  private *measureClothes(own: HeroGrade): Generator<void, ClothReach> {
    const { wear } = this.assets.grades.get(2) ?? own;
    if (this.reach?.wear === wear) return this.reach.reach;
    const cloth = yield* buildWear(this.assets.library.core, wear.filter(({ space }) => space !== "head"), { body: this.cage, head: null }, this.headPlace);
    const reach = measureCloth(cloth, this.headPlace);
    cloth.dispose();
    this.reach = { wear, reach };
    return reach;
  }

  /// Очі випереджають голову, але не далі, ніж це буває в житті.
  private turnEyes(lookAt: Vector3 | null) {
    const way = new Vector3(0, 0, 1);
    if (lookAt) way.copy(lookAt).applyMatrix4(this.root.matrixWorld.clone().multiply(this.rig.readMatrix("head", new Matrix4())).invert()).sub(this.rig.findRest("head")).sub(EYE_ABOVE_HEAD_JOINT);
    const clamp = (angle: number, most: number) => Math.max(-most, Math.min(most, angle));
    const aside = way.z > 0 ? clamp(Math.atan2(way.x, way.z), 0.42) : 0;
    const up = way.z > 0 ? clamp(Math.atan2(way.y, Math.hypot(way.x, way.z)), 0.26) : 0;
    this.gaze.setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(-up, aside, 0, "YXZ")));
  }

  private placeCarried() {
    this.rig.readMatrix("head", this.strandPlace.head).multiply(this.headPlace);
    this.rig.readMatrix("spine_03", this.strandPlace.chest).multiply(this.headPlace);
    const level = this.detail === null ? null : this.levels.get(this.detail);
    if (!level) return;
    const places = this.carry.placeModels(this.carried, this.motion.handsFacts);
    places.forEach((place, name) => level.group.getObjectByName(name)?.matrix.copy(place));
    const bow = places.get("bow");
    if (bow) this.drawBow(level, bow);
    level.group.updateMatrixWorld(true);
  }

  private drawBow(level: Level, place: Matrix4) {
    const { string } = this.motion.handsFacts;
    const bow = level.group.getObjectByName("bow");
    if (string !== null && !level.bow && bow instanceof Mesh) {
      const drawn = level.bow = new BowDraw(bow, this.materials.cloth);
      level.group.add(drawn.group);
      level.dispose.push(() => drawn.dispose());
    }
    level.bow?.pull(place, string === null ? null : this.carry.findFingers(place), string ?? 0);
  }

  /// Кожен yield — місце, де можна зупинитися до наступного кадру.
  private *buildLevel(level: Level, detail: Detail, grade: HeroGrade): Generator<void, void> {
    const { body, normals, shared, look, materials } = this;
    const { core } = this.assets.library;
    const { group, dispose } = level;
    const put = (mesh: Mesh) => { mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); };
    const own = (geometry: BufferGeometry) => { dispose.push(() => geometry.dispose()); level.bytes += weighGeometry(dropUnusedCorners(geometry)); return geometry; };
    const wear = (geometry: BufferGeometry, material: Material) => {
      const mesh = new SkinnedMesh(geometry, material);
      mesh.bindMode = "detached";
      mesh.bind(this.rig.skeleton, new Matrix4());
      mesh.boundingSphere = BODY_BOUNDS;
      put(mesh);
    };
    const head = shapeHead(grade.head, grade.morphs, look.morphs);
    const links = head.rests === head.plain ? null : linkHead(grade.head, head.plain);
    const cages = { head: links && new Cage(links.wide, head.rests), lids: links && new Cage(links.lids, head.rests) };
    const ownHead = grade.wear.find((pack) => pack.eyes);
    yield;
    const cloth = yield* buildWear(core, grade.wear, { body: this.cage, head: cages.head }, this.headPlace);
    wear(own(cloth), materials.cloth);
    yield;
    const bust = buildBust(core, body, normals, grade.head, head, this.headPlace, showsBust(grade.wear));
    yield;
    this.bareSkin ??= this.buildBareSkin(grade);
    const eyes = buildEyes(this.placeEyes(ownHead?.eyes ?? head.eyes), (ownHead ? cloth : bust).getAttribute("position").array as Float32Array, findBoneIndex(core, "head"), detail > 1 ? 0.5 : 1);
    wear(own(bust), materials.head);
    wear(own(eyes), materials.eye);
    wear(this.bareSkin, materials.hands);
    yield;
    for (const [name, pack] of grade.props) {
      const mesh = new Mesh(own(buildProp(pack)), materials.cloth);
      Object.assign(mesh, { name, matrixAutoUpdate: false });
      put(mesh);
    }
    const press = grade.wear.find((pack) => pack.press)?.press;
    const reach = yield* this.measureClothes(grade);
    for (const name of Object.keys(look.strands)) {
      yield;
      const strandDetail = findStrandDetail(name, detail);
      if (!strandDetail) continue;
      const kind = findStrandKind(name);
      const pack = grade.strands.get(findStrandFile(name, detail)!)!;
      const strands = openStrands(pack, strandDetail.share, kind === "brows" || kind === "lashes" ? cages.lids : cages.head, kind === "hair" ? { press, reach } : kind === "beard" ? { reach } : {});
      const built = buildStrands(shared, strands, look.strands[name], this.strandPlace, STRAND_BOUNDS, strandDetail);
      Object.assign(built.mesh, { castShadow: kind === "hair" || kind === "beard", frustumCulled: false });
      group.add(built.mesh);
      level.bytes += weighGeometry(built.mesh.geometry) + strands.spots.image.data!.byteLength;
      dispose.push(built.dispose, () => strands.spots.dispose());
    }
  }

  private placeEyes(eyes: readonly EyeSpot[]) {
    const size = this.headPlace.getMaxScaleOnAxis();
    return eyes.map(({ center, radius }) => ({ center: new Vector3().fromArray(center).applyMatrix4(this.headPlace), radius: radius * size }));
  }
}
