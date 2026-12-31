import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { HeroGear, HeroItem, HeroPose } from "@/rules/world3d/heroes/items";
import type { Carry, HandsFacts } from "../motion/hero-motion";
import type { HeroRig, Side } from "../motion/hero-rig";
import { findCalmStance } from "../motion/stances";
import { findArms, isTwin, usesBothHands } from "../motion/weapon-acts";

export type FindFloor = HandsFacts["findFloor"];
/// stows — руки гребуть чи лізуть: усе своє герой несе на спині й на поясі.
type CarryFacts = HandsFacts & { stows?: boolean };
/// rest — де річ, коли герой спокійний; case — її піхви, mouth — від хвата до їх устя; tip — від устя до їх кінця; worn — що лишається на спині; second — де лежить друга рука; low — від хвата до землі.
type Item = { rest: "sheath" | "loop" | "back" | "hand"; case?: string; mouth?: number; tip?: number; worn?: "quiver"; second?: number; low?: number };
const ITEMS: Record<HeroItem, Item> = {
  rapier: { rest: "sheath", case: "scabbard", tip: 0.94 }, sword: { rest: "sheath", case: "sword-sheath", tip: 0.86 }, dagger: { rest: "sheath", case: "dagger-sheath", tip: 0.31 },
  axe: { rest: "loop" }, hammer: { rest: "loop" }, mace: { rest: "loop" },
  greatsword: { rest: "back", case: "greatsword-sheath", mouth: 0.225, second: -0.17 }, crossbow: { rest: "back", second: 0.24 }, bow: { rest: "back", worn: "quiver" }, shield: { rest: "back" }, lute: { rest: "back" },
  spear: { rest: "hand", low: 1.02 }, staff: { rest: "hand", low: 1.12 },
};

const UP = new Vector3(0, 1, 0);
/// Від кісточок до середини руківʼя та від запʼястка до кісточок у героя заввишки 1,8 м.
const PALM_DEPTH = 0.026;
const TOWARDS_WRIST = 0.22;
const HAND_SPAN = 0.1154;
/// Ручка від середини щита: scripts/world3d/figures/heroes/cut_weapons.py, shield().
const SHIELD_HANDLE = { along: 0.19, behind: 0.097 };
/// Де на держаку лежить ліва долоня, поки ноги йдуть: мах руки її не зсуває.
const WALKING_HOLD = { staff: 0.37, spear: 0.5 };
const SHEATH_MOUTH = 0.07;
/// Сходинка, що далі за кінець піхов, теж трохи їх піднімає: інакше за її краєм вони падали б ривком.
const STAIR_REACH = 0.3;
const STAIR_STEP = 0.04;
const TIP_GAP = 0.04;
/// Ложе арбалета лежить вище за його руківʼя, а держак лука — попереду тятиви.
const STOCK_HEIGHT = 0.045;
const BOW_GRIP = new Matrix4().makeTranslation(0, 0, -0.012);

const listOwn = ({ main, off }: HeroGear) => [main, off].filter((item): item is HeroItem => item !== null);
export const listGearModels = (gear: HeroGear): string[] => listOwn(gear).flatMap((item) => [item, ITEMS[item].case ?? [], ITEMS[item].worn ?? []].flat());

/// Зі щитом за спиною долоня на руківʼя не лягає: лікоть пішов би назад крізь щит.
const canRestOnHilt = ({ main, off }: HeroGear, stance: string) => (stance === "post" || stance === "handOnHip") && main !== null && off !== "shield" && ITEMS[main].rest === "sheath";

export function findCarry(gear: HeroGear, pose: HeroPose, wear: readonly string[], seed: number): Carry {
  const isPlaying = pose === "play" && listOwn(gear).includes("lute");
  const { acts, ...ready } = findArms(gear);
  if (pose === "armed") return { ...ready, acts };
  const holdsItem = gear.main !== null && ITEMS[gear.main].rest === "hand";
  const stance = isPlaying ? "easy" : findCalmStance({ wear, holdsItem, seed });
  return { stance, restsOnHilt: canRestOnHilt(gear, stance), holds: { l: isPlaying, r: holdsItem && !isPlaying }, plants: holdsItem && !isPlaying, acts };
}

/// Місце в кулаці в позі спокою: +Y — від мізинця до вказівного, +Z — куди дивляться кісточки пальців.
export function findGrip(rig: HeroRig, side: Side, depth = PALM_DEPTH): Matrix4 {
  const [wrist, index, middle, pinky] = ["hand", "index_01", "middle_01", "pinky_01"].map((name) => rig.findRest(`${name}_${side}`));
  const along = index.clone().sub(pinky).normalize();
  const fingers = middle.clone().sub(wrist);
  fingers.addScaledVector(along, -fingers.dot(along)).normalize();
  const aside = along.clone().cross(fingers);
  const palm = aside.clone().multiplyScalar(side === "l" ? -1 : 1);
  return new Matrix4().makeBasis(aside, along, fingers).setPosition(middle.clone().lerp(wrist, TOWARDS_WRIST).addScaledVector(palm, (depth * middle.distanceTo(wrist)) / HAND_SPAN));
}

function aim(up: Vector3, forward: Vector3, spot: Vector3): Matrix4 {
  const y = up.clone().normalize();
  const z = forward.clone().addScaledVector(y, -forward.dot(y)).normalize();
  return new Matrix4().makeBasis(y.clone().cross(z), y, z).setPosition(spot);
}

/// Піхви повертаються навколо устя, доки їх кінець не вийде над підлогу чи сходинку позаду.
function liftTip(place: Matrix4, length: number, findFloor: FindFloor): Matrix4 {
  const [mouth, along] = [new Vector3().setFromMatrixPosition(place), new Vector3().setFromMatrixColumn(place, 1)];
  const out = along.clone().setY(0).normalize();
  let rise = -1;
  for (let far = Math.hypot(along.x, along.z) * length; far <= length + STAIR_REACH; far += STAIR_STEP) {
    const drop = findFloor(mouth.x + out.x * far, mouth.z + out.z * far) + TIP_GAP - mouth.y;
    const gap = Math.hypot(far, drop);
    rise = Math.max(rise, Math.min(0.3, (drop - Math.max(0, gap - length)) / gap));
  }
  if (along.y >= rise) return place;
  const lifted = out.multiplyScalar(Math.sqrt(1 - rise * rise)).setY(rise);
  const turn = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(along, lifted));
  return turn.multiply(place).setPosition(mouth);
}

type BackPlace = [up: Vector3, forward: Vector3, shift: Vector3];
const SHAFT_ON_BACK: BackPlace = [new Vector3(-0.71, 0.71, 0), new Vector3(0, 0, -1), new Vector3(-0.21, 0.21, -0.2)];
/// Місце на спині без плаща: up — куди дивиться верх речі, forward — її лице; зсув — від середини грудей.
const BACK: Partial<Record<HeroItem | "quiver", BackPlace>> = {
  lute: [new Vector3(-0.5, 0.86, -0.06), new Vector3(0.05, -0.1, -1), new Vector3(0.06, -0.12, -0.185)],
  greatsword: [new Vector3(0.46, -0.88, 0), new Vector3(0.88, 0.46, 0), new Vector3(-0.07, 0.17, -0.08)],
  bow: [new Vector3(0.42, 0.9, 0), new Vector3(0.9, -0.42, 0), new Vector3(0.02, -0.04, -0.165)],
  quiver: [new Vector3(-0.36, 0.93, 0), new Vector3(0.93, 0.36, 0), new Vector3(-0.06, 0.14, -0.105)],
  crossbow: [new Vector3(-0.35, -0.93, 0), new Vector3(0, 0, -1), new Vector3(0, 0.12, -0.06)],
  shield: [new Vector3(0, 1, 0), new Vector3(0, 0, -1), new Vector3(0, -0.1, -0.15)],
  staff: SHAFT_ON_BACK,
  spear: SHAFT_ON_BACK,
};
/// Держак лягає поверх того, що вже висить на спині.
const OVER_GEAR = new Vector3(0, 0, -0.06);
/// Плащ відходить від спини донизу: речі поверх нього лежать далі й нахилені так само.
const OVER_CLOAK = { lean: new Matrix4().makeRotationX(0.15), shift: new Vector3(0, 0, -0.055) };

/// Розкрита долоня трохи складена човником, а не пласка дошка.
const STRAIGHT_SHARE = 0.8;

const LUTE_IN_HANDS = [new Vector3(0.84, 0.4, 0.36), new Vector3(-0.32, 0.16, 1), new Vector3(-0.03, -0.12, 0.27)] as const;

/// Відступи знято з еталонного героя заввишки 1,8 м; інші носять речі свого розміру.
export class HeroCarry {
  constructor(private readonly rig: HeroRig, readonly gear: HeroGear, private readonly size: number, private readonly hasCloak = false, private readonly findFloor?: FindFloor, private readonly hasBackCover = false) {}

  /// Рухи рук, яких немає в записаних кліпах: гра на лютні, хват двома руками, опора на посох.
  poseHands(pose: HeroPose, clock: number, facts: CarryFacts) {
    if (facts.stows) return;
    const { gear: { main }, size } = this;
    const { plants, still, stance } = facts;
    if (pose === "play") return this.strumLute(clock);
    if (!main) return;
    const { low, second } = ITEMS[main];
    if (still && canRestOnHilt(this.gear, stance)) this.restOnHilt(main, still, this.findFloor ?? facts.findFloor);
    if (low && plants) this.plantShaft(low * size, facts);
    if (facts.grips && usesBothHands(this.gear)) this.gripTwice(main, second, facts);
  }

  /// Ліва долоня — точно на держаку: на своєму місці або там, куди її привів рух тіла. Через праву вона не перескакує: на посоху завжди нижче, на списі — ближче до вістря.
  private gripTwice(item: HeroItem, second: number | undefined, facts: HandsFacts) {
    const missing = this.takeShaft(item, second, facts);
    if (missing.lengthSq() < 1e-6) return;
    const { rig } = this;
    rig.reach("upperarm_r", "lowerarm_r", "hand_r", rig.findSpot("hand_r").clone().sub(missing));
    rig.write();
    this.takeShaft(item, second, facts);
  }

  /// Повертає, скількох метрів і в який бік лівій руці забракло: на стільки права підтягує річ.
  private takeShaft(item: HeroItem, second: number | undefined, { grips: share, moving }: HandsFacts): Vector3 {
    const { rig, size } = this;
    const held = this.placeHeld(item);
    const [x, y, z, at] = [new Vector3(), new Vector3(), new Vector3(), new Vector3().setFromMatrixPosition(held)];
    held.extractBasis(x, y, z);
    if (item === "crossbow") return this.setHand("l", at.addScaledVector(y, second! * size).addScaledVector(z, STOCK_HEIGHT * size), x, y, share);
    if (second) return this.setHand("l", at.addScaledVector(y, second * size), z, y, share);
    const own = this.fromBone("hand_l", findGrip(rig, "l"));
    const side = item === "staff" ? -1 : 1;
    const reached = side * new Vector3().setFromMatrixPosition(own).sub(at).dot(y) / size;
    const far = MathUtils.lerp(MathUtils.clamp(reached, 0.16, 0.5), WALKING_HOLD[item === "staff" ? "staff" : "spear"], moving);
    return this.setHand("l", at.addScaledVector(y, side * size * far), new Vector3().setFromMatrixColumn(own, 2), y, share);
  }

  private isHeld(item: HeroItem, at: number, pose: HeroPose): boolean {
    return (ITEMS[item].rest === "hand" && pose !== "play") || (pose === "armed" && (at === 0 || item === "shield" || isTwin(this.gear))) || (pose === "play" && item === "lute");
  }

  /// drops — наскільки річ із рук випала на підлогу.
  placeModels(pose: HeroPose, { drops, findFloor, stows }: CarryFacts): Map<string, Matrix4> {
    const places = new Map<string, Matrix4>();
    const { main, off } = this.gear;
    for (const [at, item] of [main, off].entries()) if (item) {
      const facts = ITEMS[item];
      const isHeld = !stows && this.isHeld(item, at, pose);
      /// Під складеними крилами на спині місця нема: річ видно лише в руках.
      if (this.hasBackCover && !isHeld && (facts.rest === "back" || facts.rest === "hand")) continue;
      const rest = facts.rest === "sheath" ? this.placeSheath(item, at === 1, this.findFloor ?? findFloor) : facts.rest === "loop" ? this.placeLoop(at === 1) : this.placeOnBack(item);
      if (facts.case && !(this.hasBackCover && facts.rest === "back")) places.set(facts.case, rest);
      if (facts.worn && !this.hasBackCover) places.set(facts.worn, this.placeOnBack(facts.worn));
      places.set(item, isHeld ? this.dropHeld(this.placeHeld(item, at === 0 ? "r" : "l"), drops, findFloor) : facts.case ? rest.clone().multiply(new Matrix4().makeTranslation(0, -(facts.mouth ?? SHEATH_MOUTH), 0)) : rest);
    }
    places.forEach((place) => place.scale(new Vector3(this.size, this.size, this.size)));
    return places;
  }

  /// Зброя лежачого не стирчить із кулака: лягає пласко біля долоні.
  private dropHeld(held: Matrix4, share: number, findFloor: FindFloor): Matrix4 {
    if (!share) return held;
    const [spot, turn, one] = [new Vector3(), new Quaternion(), new Vector3()];
    held.decompose(spot, turn, one);
    const along = UP.clone().applyQuaternion(turn).setY(0);
    if (along.lengthSq() < 0.01) along.set(1, 0, 0);
    const flat = new Quaternion().setFromRotationMatrix(aim(along, along.clone().cross(UP).negate(), spot));
    return held.compose(spot.lerp(new Vector3(spot.x, findFloor(spot.x, spot.z) + 0.03 * this.size, spot.z), share), turn.slerp(flat, share), one);
  }

  private placeHeld(item: HeroItem, side: Side = "r"): Matrix4 {
    const { rig } = this;
    if (item === "lute") return this.fromBone("spine_03", aim(LUTE_IN_HANDS[0], LUTE_IN_HANDS[1], this.shiftChest(LUTE_IN_HANDS[2])));
    if (item === "shield") return this.fromBone("lowerarm_l", this.findShieldRest());
    if (item === "bow") return this.fromBone("hand_l", findGrip(rig, "l")).multiply(BOW_GRIP);
    const grip = this.fromBone(`hand_${side}`, findGrip(rig, side));
    return item === "crossbow" ? grip.multiply(new Matrix4().makeBasis(new Vector3(-1, 0, 0), new Vector3(0, 0, 1), UP)) : grip;
  }

  private findShieldRest(): Matrix4 {
    const [elbow, wrist] = [this.rig.findRest("lowerarm_l"), this.rig.findRest("hand_l")];
    const forearm = wrist.clone().sub(elbow).normalize();
    const outer = new Vector3().setFromMatrixColumn(findGrip(this.rig, "l"), 0);
    outer.addScaledVector(forearm, -outer.dot(forearm)).normalize();
    const palm = this.rig.findRest("middle_01_l").distanceTo(wrist) / HAND_SPAN;
    const [along, away] = [0.09 * palm - SHIELD_HANDLE.along * this.size, SHIELD_HANDLE.behind * this.size - 0.022 * palm];
    return aim(forearm.clone().cross(outer), outer, wrist.clone().addScaledVector(forearm, along).addScaledVector(outer, away));
  }

  /// Де в просторі поставленої речі пальці правої руки.
  findFingers(place: Matrix4): Vector3 {
    return new Vector3().setFromMatrixPosition(this.fromBone("hand_r", findGrip(this.rig, "r"))).applyMatrix4(place.clone().invert());
  }

  private placeSheath(item: HeroItem, isRight: boolean, findFloor: FindFloor): Matrix4 {
    const hip = this.rig.findRest(isRight ? "thigh_r" : "thigh_l");
    const [aside, { size }] = [isRight ? -1 : 1, this];
    const hung = this.fromBone("pelvis", aim(new Vector3(0.12 * aside, -0.9, -0.4), new Vector3(0, -0.4, 0.9), new Vector3(hip.x + 0.075 * aside * size, hip.y - 0.005, hip.z + 0.055 * size)));
    return liftTip(hung, (ITEMS[item].tip ?? 0) * size, findFloor);
  }

  private placeLoop(isRight: boolean): Matrix4 {
    const hip = this.rig.findRest(isRight ? "thigh_r" : "thigh_l");
    const [aside, { size }] = [isRight ? -1 : 1, this];
    return this.fromBone("pelvis", aim(new Vector3(-0.1 * aside, 1, 0.12), new Vector3(0, -0.12, 1), new Vector3(hip.x + 0.125 * aside * size, hip.y - 0.3 * size, hip.z - 0.02 * size)));
  }

  private placeOnBack(item: HeroItem | "quiver"): Matrix4 {
    const [up, forward, flat] = BACK[item] ?? [UP, UP, UP];
    const { main, off } = this.gear;
    const isShaft = item === main && ITEMS[item].rest === "hand";
    const shift = isShaft && off && ITEMS[off].rest === "back" ? flat.clone().add(OVER_GEAR) : flat;
    if (!this.hasCloak) return this.fromBone("spine_03", aim(up, forward, this.shiftChest(shift)));
    const [leaned, faced] = [up, forward].map((way) => way.clone().applyMatrix4(OVER_CLOAK.lean));
    return this.fromBone("spine_03", aim(leaned, faced, this.shiftChest(shift.clone().add(OVER_CLOAK.shift))));
  }

  private shiftChest = (shift: Vector3) => this.rig.findRest("spine_03").clone().addScaledVector(shift, this.size);
  private fromBone = (bone: string, rest: Matrix4) => this.rig.readMatrix(bone, new Matrix4()).multiply(rest);
  private fromChest = ([x, y, z]: readonly [number, number, number]) => this.shiftChest(new Vector3(x, y, z)).applyMatrix4(this.rig.readMatrix("spine_03", new Matrix4()));
  private turnFromChest = ([x, y, z]: readonly [number, number, number]) => new Vector3(x, y, z).normalize().applyQuaternion(this.rig.findTurn("spine_03"));

  /// Ліва долоня під грифом, пальці обгортають його знизу; права лежить долонею до деки, пальці — впоперек струн над розеткою.
  private strumLute(clock: number) {
    const lute = this.placeHeld("lute");
    const turnLute = new Quaternion().setFromRotationMatrix(lute);
    lute.scale(new Vector3(this.size, this.size, this.size));
    const local = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(lute);
    const point = (x: number, y: number, z: number) => new Vector3(x, y, z).normalize().applyQuaternion(turnLute);
    this.setHand("l", local(-0.01, 0.36, 0), point(-0.35, 0, 0.94), point(0, 1, 0));
    this.setHand("r", local(Math.sin(clock * 3.2) * 0.012, 0.01, 0.05), point(0.7, 0.68, -0.2), point(-0.7, 0.7, 0));
  }

  /// Посох чи спис упертий у землю; на ходу його кінець ступає разом із лівою стопою.
  private plantShaft(low: number, { plants, moving, findFloor }: HandsFacts) {
    const { rig, size } = this;
    const foot = rig.findSpot("foot_l");
    const side = rig.findSpot("upperarm_r").x - 0.1 * size;
    const rest = rig.findSpot("pelvis").z + 0.27 * size;
    const step = Math.max(-0.42, Math.min(0.42, foot.z + 0.1 * size - rest)) * moving;
    const lift = Math.max(0, foot.y - rig.findRest("foot_l").y - findFloor(foot.x, foot.z)) * moving;
    const tip = new Vector3(side, findFloor(side, rest + step) + lift + 0.004, rest + step);
    const along = new Vector3(0, Math.sqrt(low * low - 0.36 * step * step), -0.6 * step).normalize();
    this.setHand("r", tip.addScaledVector(along, low), new Vector3(0.35, 0, 0.94), along, plants);
  }

  /// Ліва долоня лежить на руківʼї меча в піхвах.
  private restOnHilt(item: HeroItem, share: number, findFloor: FindFloor) {
    const { rig, size } = this;
    const sheath = this.placeSheath(item, this.gear.main !== item, findFloor);
    const own = this.fromBone("hand_l", findGrip(rig, "l"));
    const [along, fist] = [sheath, own].map((place) => new Vector3().setFromMatrixColumn(place, 1));
    this.setHand("l", new Vector3(0, -0.13 * size, 0).applyMatrix4(sheath), new Vector3().setFromMatrixColumn(own, 2), along.multiplyScalar(Math.sign(along.dot(fist)) || 1), share);
  }

  /// Долоня догори перед грудьми, у вільній руці; null — обидві зайняті.
  offerPalm(share: number, pose: HeroPose): Side | null {
    const { gear: { main, off }, rig, size } = this;
    const [isMainHeld, isOffHeld] = [main, off].map((item, at) => item !== null && item !== undefined && this.isHeld(item, at, pose));
    if (isOffHeld && isMainHeld) return null;
    const side = isOffHeld ? "r" : "l";
    const aside = side === "l" ? 1 : -1;
    const goal = rig.findSpot("spine_03").clone().add(new Vector3(0.13 * aside, -0.1, 0.43).multiplyScalar(size));
    this.setHand(side, goal, new Vector3(-0.25 * aside, 0.12, 1).normalize(), new Vector3(aside, 0, 0.25).normalize(), share);
    this.openFingers(side, share);
    return side;
  }

  /// Перша фаланга — уздовж долоні, решта випростовується за нею; великий палець лишається як є.
  private openFingers(side: Side, share: number) {
    const { rig } = this;
    const ahead = rig.findSpot(`middle_01_${side}`).clone().sub(rig.findSpot(`hand_${side}`)).normalize();
    for (const finger of ["index", "middle", "ring", "pinky"]) {
      const [first, second, third] = [1, 2, 3].map((joint) => `${finger}_0${joint}_${side}`);
      const own = rig.findSpot(second).clone().sub(rig.findSpot(first)).normalize();
      rig.turnBranch(first, new Quaternion().slerp(new Quaternion().setFromUnitVectors(own, ahead), share));
      for (const [bent, straight] of [[second, first], [third, second]]) {
        const turn = rig.findTurn(bent).clone();
        rig.turnBranch(bent, turn.clone().slerp(rig.findTurn(straight), share * STRAIGHT_SHARE).multiply(turn.invert()));
      }
    }
    rig.write();
  }

  /// Ставить хват руки в точку: пальці — за fingers, вісь кулака — за along; share — наскільки, від руху тіла до цієї точки.
  private setHand(side: Side, goal: Vector3, fingers: Vector3, along: Vector3, share = 1): Vector3 {
    const { rig } = this;
    const rest = findGrip(rig, side);
    const turn = new Quaternion().setFromRotationMatrix(aim(along, fingers, UP)).multiply(new Quaternion().setFromRotationMatrix(rest).invert());
    const reach = new Vector3().setFromMatrixPosition(rest).sub(rig.findRest(`hand_${side}`)).applyQuaternion(turn);
    const own = rig.findTurn(`hand_${side}`).clone();
    const wrist = rig.findSpot(`hand_${side}`).clone().lerp(goal.sub(reach), share);
    rig.reach(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, wrist);
    const missing = wrist.clone().sub(rig.findSpot(`hand_${side}`));
    rig.turnBranch(`hand_${side}`, own.clone().slerp(turn, share).multiply(own.invert()));
    rig.write();
    return missing;
  }
}
