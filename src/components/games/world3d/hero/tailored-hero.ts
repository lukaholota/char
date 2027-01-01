import { BufferAttribute, BufferGeometry, Euler, Group, MathUtils, Matrix4, Mesh, SkinnedMesh, Sphere, Vector3, Vector4, type Material } from "three";
import type { CastPart } from "@/rules/world3d/spells/effect-steps";
import { BONE_MATERIAL, buildBones } from "./bone-figure";
import { findButtShare, findExtremes, type HeroBuild } from "@/rules/world3d/hero-build";
import type { HeroGear, HeroPose } from "@/rules/world3d/heroes/items";
import { isOnBack } from "@/rules/world3d/heroes/species";
import { createDice } from "../mesh-writer";
import { BodyGirth } from "../motion/body-girth";
import { BowDraw } from "../motion/bow-draw";
import { CapeCloth } from "../motion/cape-cloth";
import type { FindGround } from "../motion/foot-planter";
import { HeroMotion, type ActName, type Bearing } from "../motion/hero-motion";
import { findHandSpot } from "../motion/hand-spots";
import { HeroRig, type Side } from "../motion/hero-rig";
import { findDraw } from "../motion/weapon-acts";
import type { SharedUniforms } from "../world-material";
import { Cage, linkHead } from "./cage";
import { buildCards } from "./card-hair";
import { buildSkin, dropUnusedCorners, findBoneIndex, findSmoothNormals, measureTorso } from "./compile-hero";
import { Stoop } from "./stoop";
import { createCostumeMaterial, type CostumeDyes, type WornKind } from "./costume-material";
import { EyeGaze, findConvergence, limitTurn, type EyeTurn } from "./eye-gaze";
import { FACE_MOODS, FaceMotion } from "./face-motion";
import { paintFollow, putExpressions } from "./face-shapes";
import { buildEyes, createEyeMaterial, findClosingShare, findRestingEyes, seatLashes, traceOpenings, type EyeColors } from "./eyes";
import { createHeadMaterial, type HeadColors } from "./head-material";
import { type Detail, type HeroAssets, type HeroGrade, type HeroParts } from "./hero-kit";
import { COLLAR_TOP, measureCloth, measureLid, type ClothReach } from "./lay-hair";
import { listFigures, shapeBody, type BoneScales, type HeroBody } from "./shape-body";
import { FORGET_MS } from "./sharp-map";
import { needsMarkSamples } from "./skin-marks";
import { createSkinMaterial } from "./skin-material";
import { findCardHair, findStrandDetail, findStrandFile, findStrandKind } from "./strand-detail";
import { buildStrands, type StrandLook } from "./strand-hair";
import { seatLimbs, type LimbSeat } from "./limb-seat";
import { LimbSway } from "./limb-sway";
import { SteedGait } from "./steed-gait";
import { TailSway } from "./tail-sway";
import { WingSway } from "./wing-sway";
import { findCarry, HeroCarry, listGearModels, type FindFloor } from "./tailored-carry";
import { buildBust, buildProp, buildWear, keepBareSkin, listSways, openStrands, placeHead, readRests, shapeHead, tuckChest, tuckTrunk, type EyeSpot, type WearPack } from "./tailored-parts";

export type { Detail, HeroKit as TailoredAssets } from "./hero-kit";
/// strands — назва файлу пасом і їхній вигляд; назва починається з виду: hair, brows, lashes або beard.
export type HeroLook = {
  build: HeroBuild; height: number; scales: BoneScales; head: HeroParts["head"]; morphs: Readonly<Record<string, number>>;
  skin: HeadColors & { muscle: number }; eyes: EyeColors; strands: Readonly<Record<string, StrandLook>>; wear: readonly string[]; dyes: CostumeDyes; worn?: WornKind; gear: HeroGear; isSkeleton?: boolean; stoop?: "beast" | "goblin" | "kobold" | "brute" | null;
};

/// Голова ґрунґа виліплена задертою: у повного з животом уперед це читається як заламана спина.
const GRUNG_NOD = 0.65;
const EYE_ABOVE_HEAD_JOINT = new Vector3(0, 0.04, 0.09);
const BODY_BOUNDS = new Sphere(new Vector3(0, 1, 0), 2.2);
const AUTHOR_HEIGHT = 1.8;
const HOLD_MS = 8000;

type Level = { grade: HeroGrade; group: Group; dispose: (() => void)[]; hasMimic?: boolean; bow?: BowDraw; leftAt: number; bytes: number };

const weighGeometry = ({ attributes, index }: BufferGeometry) => Object.values(attributes).reduce((sum, { array }) => sum + array.byteLength, index?.array.byteLength ?? 0);

export const listParts = ({ head, morphs, build, strands, wear, gear }: HeroLook): HeroParts => ({ head, figures: listFigures(build.feminine), face: Object.keys(morphs).find((name) => name.startsWith("face-")) ?? null, strands: Object.keys(strands), wear, props: listGearModels(gear) });

const PALM_SECONDS = 0.32;
/// У скільки разів тулуб ширший чи глибший за зразок відносно росту, щоб шкіру під одягом ховати ще раз.
const GIRTHY = 1.15;
/// З такого обхвату друга пара рук три-кріна сидить уже на поверхні одягу.
const STOUT = 1.6;
/// Герой у власному вбранні: спільний скелет і рухи, виліплена голова, волосся пасмами, плащ із вагою та речі в руках.
export class TailoredHero {
  readonly root = new Group();
  readonly rig: HeroRig;
  readonly motion: HeroMotion;
  private readonly chest: Cage | null;
  private readonly body: HeroBody;
  private readonly normals: Float32Array;
  private readonly headPlace: Matrix4;
  private readonly strandPlace = { head: new Matrix4(), chest: new Matrix4() };
  private readonly materials: Record<"cloth" | "head" | "eye" | "hands", Material>;
  private readonly eyes: Pick<ReturnType<typeof createEyeMaterial>, "gazes" | "blink" | "openings">;
  private readonly gaze: EyeGaze;
  private readonly face: FaceMotion;
  private gazeDrop = 0;
  /// Очні яблука в просторі тіла: повіки огинають їх, а не проходять крізь.
  private readonly eyeballs = [new Vector4(), new Vector4()];
  private readonly levels = new Map<Detail, Level>();
  private forgetting: ReturnType<typeof setTimeout> | undefined;
  private growing: { level: Level; steps: Iterator<void> } | null = null;
  private readonly cage: Cage;
  private readonly isGirthy: boolean;
  private readonly limbs?: LimbSeat;
  private readonly sways: { update: (place: Matrix4, wind: Vector3, seconds: number, lean: number, findFloor: FindFloor, bearing: Bearing) => void }[];
  private readonly carry: HeroCarry;
  private reach: { wear: HeroGrade["wear"]; reach: ClothReach } | null = null;
  /// Гола шкіра однакова на всіх рівнях, тож сітка одна й живе разом із героєм.
  private bareSkin: BufferGeometry | null = null;
  private clock = 0;
  private isPalmAsked = false;
  private palmShare = 0;
  private palmSide: Side | null = null;
  private detail: Detail | null = null;
  private holdsUntil = 0;
  private pose: HeroPose = "rest";
  /// Де речі насправді: зброя переходить у руку, лише коли та по неї дотяглася.
  private carried: HeroPose = "rest";
  private untilDrawn = 0;

  constructor(private readonly shared: SharedUniforms, private readonly assets: HeroAssets, private readonly look: HeroLook, private readonly findGround: FindGround, private readonly seed = 0, private readonly isCalm = false) {
    const { library: { core, author }, motion, cloth, heads, skin, spread, links, chestLinks } = assets;
    const first = [...assets.grades.values()][0];
    this.body = shapeBody(assets.library, look.build, look.height, look.scales);
    this.normals = findSmoothNormals(this.body.spots, core.corners, core.index);
    const nod = look.wear.includes("grung-head") ? GRUNG_NOD * findExtremes(look.build).obese : 0;
    this.headPlace = placeHead(core, this.body, first.head, nod);
    const [wide, plain] = [measureTorso(this.body, core), measureTorso(author, core)];
    const scales = wide.map((value, axis) => value / plain[axis]);
    this.cage = new Cage(links, this.body.spots, scales);
    this.isGirthy = Math.max(scales[0], scales[2]) > scales[1] * GIRTHY || look.build.butt > 0;
    this.chest = look.build.feminine ? new Cage(chestLinks, this.body.spots, scales) : null;
    this.rig = new HeroRig(core, this.body);
    const worn = first.wear.filter(({ slot }) => slot !== "wings");
    const girth = Math.max(scales[0], scales[2]) / scales[1];
    const limbs = this.seatSecondArms(worn, look.height / AUTHOR_HEIGHT, MathUtils.smoothstep(girth, GIRTHY, STOUT));
    this.limbs = limbs?.seat;
    const sways = listSways(worn, this.cage, this.limbs);
    this.rig.grow(sways.flatMap(({ bones }) => bones));
    this.motion = new HeroMotion(this.rig, motion, findGround, seed, sways.some(({ slot }) => slot === "steed"));
    this.sways = sways.map(({ slot, bones, links: length }) => {
      if (slot === "steed") return new SteedGait(this.rig, bones, seed);
      if (slot === "limbs") return new LimbSway(this.rig, bones, seed, limbs?.clothed);
      return slot === "tail" ? new TailSway(this.rig, bones, seed) : new CapeCloth(this.rig, bones, length);
    });
    const stoop = look.stoop !== undefined ? look.stoop : look.isSkeleton ? "bones" : look.worn === "grave" ? "grave" : null;
    if (stoop) this.sways.unshift(new Stoop(this.rig, stoop));
    this.carry = new HeroCarry(this.rig, look.gear, look.height / AUTHOR_HEIGHT, sways.some(({ slot }) => slot === "cloak"), this.findFloor, look.wear.some(isOnBack));
    const eye = createEyeMaterial(shared, look.eyes);
    this.eyes = eye;
    this.gaze = new EyeGaze(createDice(seed + 1), isCalm);
    this.face = new FaceMotion(seed, isCalm || look.worn === "grave", look.worn === "grave" ? FACE_MOODS.dead : undefined);
    this.materials = {
      cloth: createCostumeMaterial(shared, cloth, look.dyes, look.worn, look.skin.pelt, look.skin.slime), head: createHeadMaterial(shared, heads, spread, look.skin, { ...eye, eyeballs: this.eyeballs }), eye: eye.material,
      hands: createSkinMaterial(shared, skin, spread, { skin: look.skin.skin, blood: look.skin.blood, freckles: 0.1, relief: 0.6, muscle: look.skin.muscle, gloss: look.skin.gloss, pelt: look.skin.pelt, fur: look.skin.fur, metal: look.skin.metal, slime: look.skin.slime, isRotten: look.skin.isRotten }),
    };
    this.hold("rest");
    this.placeCarried();
  }

  hold(pose: HeroPose) {
    const draw = (pose === "armed") !== (this.pose === "armed") && this.clock > 0 ? findDraw(this.look.gear) : null;
    this.pose = pose;
    this.face.hold(pose);
    this.motion.hold(findCarry(this.look.gear, pose, this.look.wear, this.seed));
    this.untilDrawn = draw && !this.motion.isActing ? this.motion.start(draw) : 0;
  }

  play(act: ActName): number {
    this.face.play(act);
    return this.motion.play(act);
  }

  /// Поки бажаний рівень у дорозі, герой стоїть із найближчим наявним. patience — скільки мілісекунд цього кадру можна віддати на збирання; решта доробиться наступними викликами; від'ємне — лише попросити складники й показати готове. Повертає, чи рівень ще треба збирати.
  setDetail(wanted: Detail, patience = Infinity, isClose = false): boolean {
    this.assets.ask(wanted, isClose, needsMarkSamples(this.look.skin.marks));
    if (this.isCrowded()) this.forgetLevels();
    if (this.detail !== null && wanted <= this.detail) this.holdsUntil = performance.now() + HOLD_MS;
    const detail = [...this.assets.grades.keys()].reduce((best, found) => (Math.abs(found - wanted) < Math.abs(best - wanted) ? found : best));
    const kept = this.levels.get(detail);
    const isFresh = kept?.grade === this.assets.grades.get(detail);
    if ((detail === this.detail && isFresh) || this.holdsAgainst(detail)) return false;
    const level = kept && isFresh ? kept : this.growLevel(detail, patience);
    if (!level) return true;
    this.showLevel(detail, level);
    this.placeCarried();
    this.forgetLevels();
    return false;
  }

  update(bearing: Bearing, wind: Vector3, seconds: number) {
    const stand = this.motion.update(bearing, seconds);
    this.clock += seconds;
    this.root.position.copy(stand.spot);
    this.root.rotation.y = stand.yaw;
    this.root.updateMatrixWorld(true);
    const glance = this.turnEyes(this.isCalm ? (bearing.lookAt ?? null) : this.motion.looksAt, seconds);
    this.face.update(seconds, { isActing: this.motion.isActing, actShare: this.motion.actShare, up: this.gaze.turn.up, glance });
    this.eyes.blink.value = this.detail !== null && this.levels.get(this.detail)?.hasMimic ? this.face.shares[0] : 0;
    const facts = this.motion.handsFacts;
    this.untilDrawn = facts.isArmed ? 0 : Math.max(0, this.untilDrawn - seconds);
    if (!this.untilDrawn) this.carried = facts.isArmed ? "armed" : this.pose;
    this.carry.poseHands(this.pose, this.clock, facts);
    this.stretchPalm(seconds, facts.stows ?? false);
    this.motion.calmLimbs(seconds);
    for (const sway of this.sways) sway.update(this.root.matrixWorld, wind, seconds, this.motion.slopeLean, this.findFloor, bearing);
    this.rig.write();
    this.placeCarried();
    return stand;
  }

  /// Просять щокадру; кадр без прохання — і рука плавно вертається до власного руху.
  offerPalm() {
    this.isPalmAsked = true;
  }

  private stretchPalm(seconds: number, isBusy: boolean) {
    this.palmShare = MathUtils.clamp(this.palmShare + (this.isPalmAsked && !isBusy ? seconds : -seconds) / PALM_SECONDS, 0, 1);
    this.isPalmAsked = false;
    this.palmSide = this.palmShare ? this.carry.offerPalm(MathUtils.smoothstep(this.palmShare, 0, 1), this.carried) : null;
  }

  /// Простягнута долоня має перевагу над рукою, що випадково виявилася попереду.
  findCastSpot(part?: CastPart): Vector3 {
    return part === "palm" && this.palmSide ? this.motion.placeInWorld(findHandSpot(this.rig, this.palmSide, "palm")) : this.motion.findForwardHand(part);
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

  /// Висота під точкою (x, z) моделі; стопам вистачає 0,3 м, а плащ і піхви дістають на кілька сходинок назад.
  private findFloor = (x: number, z: number) => {
    const { x: east, y, z: north } = new Vector3(x, 0, z).applyMatrix4(this.root.matrixWorld);
    return this.findGround(east, y, north) - y;
  };

  private showLevel(detail: Detail, level: Level) {
    const old = this.detail === null ? null : this.levels.get(this.detail);
    if (old) old.leftAt = performance.now();
    old?.group.removeFromParent();
    this.root.add(level.group);
    this.detail = detail;
  }

  /// Де на другий рівень місця нема, докладний ще якийсь час лишається й здалеку: інакше кожне хитання камери біля межі перебудовувало б героя.
  private holdsAgainst(coarser: Detail) {
    const { bytes, most } = this.assets.meshes;
    const shown = this.detail === null || coarser < this.detail || this.levels.has(coarser) ? null : this.levels.get(this.detail);
    return !!shown && bytes + shown.bytes > most && performance.now() < this.holdsUntil;
  }

  private isCrowded = () => this.levels.size > 1 && this.assets.meshes.bytes > this.assets.meshes.most;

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

  private *buildBareSkin({ head, wear }: HeroGrade, cloth: BufferGeometry): Generator<void, BufferGeometry> {
    const { core } = this.assets.library;
    let index = keepBareSkin(core, this.assets.library.author.spots, head.read("hides"), wear.map((pack) => pack.read("hides")));
    const spots = Float32Array.from(this.body.spots);
    let contact: Uint8Array | null = null;
    if (this.look.build.feminine) ({ index, contact } = yield* tuckChest(core, this.assets.library.author.spots, spots, this.normals, index, cloth));
    if (this.isGirthy || this.look.build.feminine) index = yield* tuckTrunk(core, this.assets.library.author.spots, spots, this.normals, index, cloth);
    const skin = buildSkin(core, { ...this.body, spots }, this.normals);
    skin.setIndex(new BufferAttribute(index, 1));
    if (contact) skin.setAttribute("contact", new BufferAttribute(Uint8Array.from(core.corners, (spot) => contact[spot]!), 1, true));
    this.assets.meshes.bytes += weighGeometry(dropUnusedCorners(skin));
    return skin;
  }

  private growLevel(detail: Detail, patience: number): Level | null {
    if (patience < 0) return null;
    const grade = this.assets.grades.get(detail)!;
    if (this.growing?.level.grade !== grade) {
      this.growing?.level.dispose.forEach((drop) => drop());
      const level: Level = { grade, group: new Group(), dispose: [], leftAt: 0, bytes: 0 };
      this.growing = { level, steps: this.buildLevel(level, detail) };
    }
    const { level, steps } = this.growing;
    const until = performance.now() + patience;
    while (!steps.next().done) if (performance.now() >= until) return null;
    this.growing = null;
    const stale = this.levels.get(detail);
    stale?.group.removeFromParent();
    stale?.dispose.forEach((drop) => drop());
    this.assets.meshes.bytes += level.bytes;
    level.dispose.push(() => { this.assets.meshes.bytes -= level.bytes; });
    this.levels.set(detail, level);
    return level;
  }

  /// Волосся вкладається на одяг один раз, за спрощеною сіткою.
  /// Без спрощеної сітки міряє по щойно зшитому одягу: шити повний удруге — третина перебудови.
  private *measureClothes(own: HeroGrade, sewn: BufferGeometry): Generator<void, ClothReach> {
    const coarse = this.assets.grades.get(2);
    const { wear } = coarse ?? own;
    if (this.reach?.wear === wear) return this.reach.reach;
    const cloth = coarse
      ? yield* buildWear(this.assets.library.core, wear.filter(({ space, slot }) => space !== "head" && slot !== "wings"), { body: this.cage, chest: this.chest, head: null, feminine: this.look.build.feminine, isGirthy: this.isGirthy, butt: findButtShare(this.look.build), skin: this.body.spots, plainSkin: this.assets.library.author.spots, limbs: this.limbs }, this.headPlace)
      : new BufferGeometry().setAttribute("position", sewn.getAttribute("position")).setIndex(sewn.userData.drape as number[]);
    const hasCards = [...own.strands.keys()].some(findCardHair);
    const reach = yield* measureCloth(cloth, this.headPlace, hasCards ? COLLAR_TOP : undefined);
    if (coarse) cloth.dispose();
    this.reach = { wear, reach };
    return reach;
  }

  /// Очі випереджають голову, але не далі, ніж це буває в житті. Повертає розмах стрибка погляду.
  private turnEyes(lookAt: Vector3 | null, seconds: number): number {
    const way = new Vector3(0, 0, 1);
    if (lookAt) way.copy(lookAt).applyMatrix4(this.root.matrixWorld.clone().multiply(this.rig.readMatrix("head", new Matrix4())).invert()).sub(this.rig.findRest("head")).sub(EYE_ABOVE_HEAD_JOINT);
    const wanted: EyeTurn = way.z > 0 ? { aside: Math.atan2(way.x, way.z), up: Math.atan2(way.y, Math.hypot(way.x, way.z)) } : { aside: 0, up: 0 };
    const glance = this.gaze.update(wanted, seconds);
    this.eyes.gazes.forEach((gaze, eye) => {
      const gap = this.eyeballs[eye].x;
      const converged = lookAt ? -Math.sign(gap) * findConvergence(Math.abs(gap), way.length()) : 0;
      const { aside, up } = limitTurn({ aside: this.gaze.turn.aside + converged, up: this.gaze.turn.up });
      gaze.setFromMatrix4(new Matrix4().makeRotationFromEuler(new Euler(this.gazeDrop - up, aside, 0, "YXZ")));
    });
    return glance;
  }

  private placeCarried() {
    this.rig.readMatrix("head", this.strandPlace.head).multiply(this.headPlace);
    this.rig.readMatrix("spine_03", this.strandPlace.chest).multiply(this.headPlace);
    const level = this.detail === null ? null : this.levels.get(this.detail);
    if (!level) return;
    const places = this.carry.placeModels(this.carried, this.motion.handsFacts);
    for (const name of level.grade.props.keys()) {
      const [thing, place] = [level.group.getObjectByName(name), places.get(name)];
      if (!thing) continue;
      thing.visible = place !== undefined;
      if (place) thing.matrix.copy(place);
    }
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

  /// Обхват рахуємо по одягу, що лежить на тулубі й стегнах: на кремезному він відстає від тіла.
  private seatSecondArms(worn: readonly WearPack[], size: number, share: number) {
    const bones = worn.find(({ slot }) => slot === "limbs")?.extras;
    if (!bones || !share) return null;
    const cloth = worn.filter(({ slot }) => slot === "torso" || slot === "legs").map((pack) => {
      const spots = this.cage.push(readRests(pack, null));
      return { spots, boneIds: pack.read("boneIds"), count: spots.length / 3 };
    });
    const clothed = new BodyGirth(this.rig, this.assets.library.core, this.body, cloth);
    return { seat: seatLimbs(bones, this.cage, clothed, size, share), clothed: { girth: clothed, share } };
  }

  /// Крила приходять уже по першому кадрі: кістки до них доростають тоді ж.
  private growWings(packs: readonly WearPack[]) {
    if (this.sways.some((sway) => sway instanceof WingSway)) return;
    for (const { bones, links } of listSways(packs.filter(({ slot }) => slot === "wings"), this.cage)) {
      this.rig.grow(bones);
      this.sways.push(new WingSway(this.rig, bones, links, this.findGround, this.isCalm));
    }
  }

  /// Кожен yield — місце, де можна зупинитися до наступного кадру.
  private *buildLevel(level: Level, detail: Detail): Generator<void, void> {
    const { body, normals, shared, look, materials } = this;
    const { core } = this.assets.library;
    const { grade, group, dispose } = level;
    this.growWings(grade.wear);
    const put = (mesh: Mesh) => { mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); };
    const own = (geometry: BufferGeometry) => { dispose.push(() => geometry.dispose()); level.bytes += weighGeometry(dropUnusedCorners(geometry)); return geometry; };
    const wear = (geometry: BufferGeometry, material: Material) => {
      const mesh = new SkinnedMesh(geometry, material);
      mesh.bindMode = "detached";
      mesh.bind(this.rig.skeleton, new Matrix4());
      mesh.boundingSphere = BODY_BOUNDS;
      put(mesh);
      return mesh;
    };
    if (look.isSkeleton) {
      wear(own(buildBones(this.rig, look.wear)), BONE_MATERIAL);
      yield* this.buildProps(grade, own, put);
      return;
    }
    const head = shapeHead(grade.head, grade.morphs, look.morphs);
    yield;
    const links = head.rests === head.plain ? null : linkHead(grade.head, head.plain);
    const cages = { head: links && new Cage(links.wide, head.rests), lids: links && new Cage(links.lids, head.rests) };
    const ownHead = grade.wear.find((pack) => pack.eyes?.length);
    yield;
    const cloth = yield* buildWear(core, grade.wear, { body: this.cage, chest: this.chest, head: cages.head, author: grade.head, feminine: this.look.build.feminine, isGirthy: this.isGirthy, butt: findButtShare(this.look.build), skin: this.body.spots, plainSkin: this.assets.library.author.spots, limbs: this.limbs }, this.headPlace);
    yield;
    /// До dropUnusedCorners: він перенумеровує точки.
    const reach = yield* this.measureClothes(grade, cloth);
    wear(own(cloth), materials.cloth);
    yield;
    const bust = yield* buildBust(core, body, normals, grade.head, head, this.headPlace, grade.wear, cloth);
    const expressions = ownHead ? null : grade.expressions;
    if (expressions) putExpressions(bust, grade.head, expressions, head.plain, this.headPlace.getMaxScaleOnAxis(), detail === 0);
    yield;
    this.bareSkin ??= yield* this.buildBareSkin(grade, cloth);
    yield;
    const eyes = this.placeEyes(ownHead?.eyes ?? head.eyes);
    const face = ownHead ? cloth : bust;
    const openings = traceOpenings(eyes, face.getAttribute("position").array, face.index!.array);
    const blink = face.morphAttributes.position?.[0].array;
    yield;
    const halfClosed = blink && traceOpenings(eyes, Float32Array.from(face.getAttribute("position").array, (value, at) => value + blink[at] / 2), face.index!.array);
    yield;
    eyes.forEach(({ center, radius }, at) => this.eyeballs[at].set(...center.toArray(), radius));
    openings.forEach((edge, at) => this.eyes.openings[at].copy(edge));
    const resting = findRestingEyes(openings, look.build.feminine, look.eyes.isAwake);
    this.gazeDrop = resting.drop;
    if (halfClosed) this.face.restingLid = resting.lid;
    if (halfClosed) this.face.closedLid = findClosingShare(openings, halfClosed, look.build.feminine);
    level.hasMimic = Boolean(expressions);
    const eyeballs = buildEyes(eyes, findBoneIndex(core, "head"), detail > 1 ? 0.5 : 1);
    yield;
    const skin = Object.assign(wear(own(bust), materials.head), { name: "face" });
    if (expressions) skin.morphTargetInfluences = this.face.shares;
    wear(own(eyeballs), materials.eye);
    wear(this.bareSkin, materials.hands);
    yield;
    yield* this.buildProps(grade, own, put);
    const press = grade.wear.find((pack) => pack.press)?.press;
    const helm = grade.wear.find((pack) => pack.slot === "helm");
    const room = { press, reach, lid: helm && measureLid(readRests(helm, cages.head)) };
    for (const name of Object.keys(look.strands)) {
      yield;
      const strandDetail = findStrandDetail(name, detail);
      if (!strandDetail) continue;
      const kind = findStrandKind(name);
      const pack = grade.strands.get(findStrandFile(name, detail)!)!;
      if ("map" in pack) {
        const cards = yield* buildCards(shared, pack, look.strands[name], this.strandPlace, BODY_BOUNDS, cages.head, room);
        group.add(cards.mesh);
        level.bytes += weighGeometry(cards.mesh.geometry);
        dispose.push(cards.dispose);
        continue;
      }
      const strands = yield* openStrands(pack, strandDetail.share, kind === "brows" || kind === "lashes" ? cages.lids : cages.head, kind === "hair" ? room : kind === "beard" ? { reach } : kind === "lashes" ? { seat: (spots, seeds, points) => seatLashes(spots, seeds, points, head.eyes, openings, look.build.feminine) } : {});
      const follow = expressions && kind !== "hair" ? { moves: paintFollow(expressions, head, strands), shares: this.face.shares, eye: head.eyes[0].center, isLid: kind === "lashes" } : null;
      const built = buildStrands(shared, strands, look.strands[name], this.strandPlace, BODY_BOUNDS, strandDetail, follow);
      built.mesh.castShadow = kind === "hair" || kind === "beard";
      group.add(built.mesh);
      level.bytes += weighGeometry(built.mesh.geometry) + strands.spots.image.data!.byteLength + (follow?.moves.image.data?.byteLength ?? 0);
      dispose.push(built.dispose, () => strands.spots.dispose(), () => follow?.moves.dispose());
    }
  }

  private *buildProps({ props }: HeroGrade, own: (geometry: BufferGeometry) => BufferGeometry, put: (mesh: Mesh) => void): Generator<void, void> {
    for (const [name, pack] of props) {
      const mesh = new Mesh(own(buildProp(pack)), this.materials.cloth);
      Object.assign(mesh, { name, matrixAutoUpdate: false });
      put(mesh);
      yield;
    }
  }

  private placeEyes(eyes: readonly EyeSpot[]) {
    const size = this.headPlace.getMaxScaleOnAxis();
    return eyes.map(({ center, radius }) => ({ center: new Vector3().fromArray(center).applyMatrix4(this.headPlace), radius: radius * size }));
  }
}
