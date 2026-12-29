import { BoxGeometry, BufferAttribute, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { HeroRig } from "../motion/hero-rig";

export const BONE_MATERIAL = new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide });

const BONE = "#c9ba95", JOINT = "#ab9872", TOOTH = "#d6caa8", HOLLOW = "#120d08", LEATHER = "#3b2a1c", RUST = "#5c3d29";
const UP = new Vector3(0, 1, 0);
const SIDES = [["l", 1], ["r", -1]] as const;
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"] as const;
/// Зріст кістки голови, під який підібрано товщини.
const MEASURED_HEAD = 1.52;
/// Наскільки кожен стовпчик клаптя коротший за повну довжину.
const TORN = [0.05, 0.34, 0.12, 0.42, 0];

type Frame = ReturnType<typeof openFrame>;

export function buildBones(rig: HeroRig, wear: readonly string[]): BufferGeometry {
  const frame = openFrame(rig);
  addSpine(frame);
  addRibs(frame);
  addPelvis(frame);
  addSkull(frame);
  for (const [side, sign] of SIDES) {
    addArm(frame, side, sign);
    addLeg(frame, side, sign);
  }
  if (wear.some((part) => part.endsWith("pauldrons"))) addPauldrons(frame);
  addBelt(frame);
  const merged = mergeGeometries(frame.pieces);
  frame.pieces.forEach((piece) => piece.dispose());
  return merged;
}

function openFrame(rig: HeroRig) {
  const pieces: BufferGeometry[] = [];
  const size = rig.findRest("head").y / MEASURED_HEAD;
  const at = (name: string, x = 0, y = 0, z = 0) => rig.findRest(name).clone().add(new Vector3(x, y, z).multiplyScalar(size));
  /// Уся деталь їде за однією кісткою.
  const add = (geometry: BufferGeometry, bone: string, color: string) => {
    const corners = geometry.getAttribute("position").count, joint = rig.findBone(bone), tone = new Color(color);
    const colors = geometry.getAttribute("color") ?? new BufferAttribute(new Float32Array(corners * 3).map((_, i) => tone.toArray()[i % 3]), 3);
    geometry.deleteAttribute("uv");
    geometry.setAttribute("color", colors);
    geometry.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(corners * 4).map((_, i) => (i % 4 ? 0 : joint)), 4));
    geometry.setAttribute("skinWeight", new BufferAttribute(new Float32Array(corners * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
    pieces.push(geometry);
  };
  const blob = (center: Vector3, x: number, y: number, z: number, bone: string, color = BONE) =>
    add(new SphereGeometry(size, 10, 8).scale(x, y, z).translate(center.x, center.y, center.z), bone, color);
  const rod = (from: Vector3, to: Vector3, radius: number, bone: string, color = BONE) => {
    const way = to.clone().sub(from), middle = from.clone().addScaledVector(way, 0.5);
    const shaft = new CylinderGeometry(radius * size, radius * size, way.length(), 7, 1, true);
    shaft.applyQuaternion(new Quaternion().setFromUnitVectors(UP, way.normalize())).translate(middle.x, middle.y, middle.z);
    add(shaft, bone, color);
  };
  /// Довга кістка: тонке тіло й потовщення на кінцях.
  const limb = (from: Vector3, to: Vector3, radius: number, bone: string) => {
    rod(from, to, radius, bone);
    for (const end of [from, to]) blob(end, radius * 1.7, radius * 1.5, radius * 1.7, bone, JOINT);
  };
  const bend = (spots: Vector3[], radius: number, bone: string, color = BONE) => add(new TubeGeometry(new CatmullRomCurve3(spots), 18, radius * size, 6), bone, color);
  return { pieces, size, at, add, blob, rod, limb, bend };
}

function addSpine({ at, blob, rod }: Frame) {
  const chain = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "head"];
  chain.slice(0, -1).forEach((bone, i) => {
    const back = bone === "neck_01" ? -0.005 : -0.035;
    const from = at(bone, 0, 0, back), to = at(chain[i + 1], 0, 0, i + 2 === chain.length ? -0.005 : back);
    rod(from, to, 0.012, bone, JOINT);
    for (let k = 0; k < 3; k += 1) blob(from.clone().lerp(to, k / 3), 0.026, 0.015, 0.026, bone);
  });
}

function addRibs({ at, bend, rod, size }: Frame) {
  const spine = at("spine_03"), top = at("neck_01").y - 0.055 * size, bottom = at("spine_02").y - 0.02 * size;
  const width = Math.abs(at("upperarm_l").x) * 0.78, back = spine.z - 0.05 * size, front = spine.z + 0.11 * size;
  const RIBS = 7;
  for (let i = 0; i < RIBS; i += 1) {
    const down = i / (RIBS - 1), y = top + (bottom - top) * down;
    const wide = width * (0.5 + 0.5 * Math.sin(Math.PI * (0.12 + 0.62 * down)));
    const bone = y > spine.y ? "spine_03" : "spine_02";
    for (const [, sign] of SIDES) {
      const spot = (x: number, drop: number, z: number) => new Vector3(sign * x, y - drop * size, z);
      const around = [spot(0.02 * size, -0.032, back), spot(wide * 0.78, -0.016, back), spot(wide, 0.026, (back + front) / 2), spot(wide * 0.72, 0.06, front - 0.02 * size)];
      bend(i < RIBS - 2 ? [...around, spot(0.022 * size, 0.07, front)] : around, 0.0085, bone);
    }
  }
  rod(new Vector3(0, top - 0.05 * size, front), new Vector3(0, top + (bottom - top) * 0.66 - 0.06 * size, front), 0.017, "spine_03");
}

function addPelvis({ at, blob, bend, size }: Frame) {
  const hip = at("pelvis"), socket = at("thigh_l").x;
  blob(at("pelvis", 0, -0.01, -0.055), 0.042, 0.062, 0.022, "pelvis");
  for (const [, sign] of SIDES) {
    const spot = (x: number, y: number, z: number) => new Vector3(sign * x, hip.y + y * size, hip.z + z * size);
    blob(spot(socket * 0.95, 0.025, -0.025), 0.062, 0.058, 0.018, "pelvis");
    bend([spot(0.02 * size, 0.02, -0.065), spot(socket * 1.15, 0.085, -0.035), spot(socket * 1.35, 0.045, 0.02), spot(socket, -0.04, 0.035), spot(0.008 * size, -0.085, 0.045)], 0.013, "pelvis", JOINT);
  }
}

function addArm({ at, blob, limb, rod, size }: Frame, side: string, sign: number) {
  const upper = `upperarm_${side}`, lower = `lowerarm_${side}`, hand = `hand_${side}`, collar = `clavicle_${side}`;
  rod(at(collar, 0, 0, 0.045), at(upper, 0, 0.012, 0), 0.011, collar);
  blob(at(upper, -0.04 * sign, -0.035, -0.055), 0.045, 0.062, 0.01, collar, JOINT);
  limb(at(upper), at(lower), 0.015, upper);
  limb(at(lower, 0, 0, 0.012), at(hand, 0, 0, 0.012), 0.009, lower);
  limb(at(lower, 0, 0, -0.012), at(hand, 0, 0, -0.012), 0.0075, lower);
  blob(at(hand), 0.022, 0.018, 0.022, hand, JOINT);
  for (const finger of FINGERS) {
    const first = at(`${finger}_01_${side}`), second = at(`${finger}_02_${side}`);
    const tip = second.clone().addScaledVector(second.clone().sub(first), 0.85);
    rod(at(hand), first, 0.0065, hand);
    limb(first, second, 0.0055, `${finger}_01_${side}`);
    rod(second, tip, 0.0045 * Math.min(1, size), `${finger}_02_${side}`);
  }
}

function addLeg({ at, blob, limb }: Frame, side: string, sign: number) {
  const thigh = `thigh_${side}`, calf = `calf_${side}`, foot = `foot_${side}`, ball = `ball_${side}`;
  limb(at(thigh), at(calf), 0.021, thigh);
  blob(at(calf, 0, 0, 0.032), 0.022, 0.024, 0.014, calf);
  limb(at(calf, -0.008 * sign, 0, 0), at(foot, -0.008 * sign, 0, 0), 0.016, calf);
  limb(at(calf, 0.022 * sign, -0.02, -0.008), at(foot, 0.022 * sign, 0, -0.008), 0.007, calf);
  limb(at(foot, 0, -0.035, -0.02), at(foot), 0.012, foot);
  for (const spread of [-0.026, -0.009, 0.009, 0.026]) {
    const toe = at(ball, spread * sign, 0.002, 0);
    limb(at(foot, spread * sign * 0.4, -0.025, 0.02), toe, 0.0065, foot);
    limb(toe, at(ball, spread * sign * 1.3, -0.004, 0.045), 0.005, ball);
  }
}

/// Череп — куля з вдавленими очницями й носом; нижня щелепа трохи відвисає.
function addSkull({ at, add, bend, size }: Frame) {
  const root = at("head"), center = at("head", 0, 0.072, 0.012), radius = 0.094 * size;
  const eye = (sign: number) => ({ spot: at("head", 0.033 * sign, 0.048, 0.096), wide: 0.031, tall: 0.023, tilt: 0.08 * sign });
  const holes = [eye(1), eye(-1), { spot: at("head", 0, 0.01, 0.094), wide: 0.013, tall: 0.019, tilt: 0 }];
  const cranium = new SphereGeometry(radius, 56, 44).scale(0.88, 0.96, 1.02).translate(center.x, center.y, center.z);
  const corners = cranium.getAttribute("position"), colors = new Float32Array(corners.count * 3);
  const bone = new Color(BONE), dark = new Color(HOLLOW), spot = new Vector3();
  for (let i = 0; i < corners.count; i += 1) {
    spot.fromBufferAttribute(corners, i);
    const low = Math.max(0, (center.y - spot.y) / radius);
    spot.x *= 1 - 0.34 * low;
    if (spot.z < center.z) spot.z = center.z + (spot.z - center.z) * (1 - 0.65 * low);
    spot.y = Math.max(spot.y, root.y + 0.002 * size);
    let depth = 0;
    for (const hole of holes) {
      const x = spot.x - hole.spot.x, y = spot.y - hole.spot.y, cos = Math.cos(hole.tilt), sin = Math.sin(hole.tilt);
      const near = Math.hypot((x * cos + y * sin) / hole.wide, (y * cos - x * sin) / hole.tall) / size;
      if (near < 1 && spot.z > center.z) depth = Math.max(depth, Math.sqrt(1 - near * near));
    }
    spot.z -= depth * 0.04 * size;
    corners.setXYZ(i, spot.x, spot.y, spot.z);
    bone.clone().lerp(dark, Math.min(1, depth * 2.2)).toArray(colors, i * 3);
  }
  cranium.setAttribute("color", new BufferAttribute(colors, 3));
  cranium.computeVertexNormals();
  add(cranium, "head", BONE);
  const jaw = (x: number, y: number, z: number) => at("head", x, y, z);
  for (const sign of [1, -1]) {
    bend([jaw(0.064 * sign, 0.072, 0.068), jaw(0.038 * sign, 0.08, 0.094), jaw(0.006 * sign, 0.074, 0.099)], 0.0095, "head");
    bend([jaw(0.066 * sign, 0.03, 0.045), jaw(0.048 * sign, 0.016, 0.08), jaw(0.022 * sign, 0.01, 0.09)], 0.0085, "head");
  }
  bend([jaw(0.062, 0.035, 0.012), jaw(0.054, -0.028, 0.03), jaw(0.033, -0.047, 0.078), jaw(0, -0.052, 0.09), jaw(-0.033, -0.047, 0.078), jaw(-0.054, -0.028, 0.03), jaw(-0.062, 0.035, 0.012)], 0.0115, "head");
  for (let i = -3.5; i <= 3.5; i += 1) {
    const turn = i * 0.19, x = Math.sin(turn) * 0.043, z = 0.043 + Math.cos(turn) * 0.043;
    for (const y of [-0.005, -0.036]) {
      const place = jaw(x, y, z);
      add(new BoxGeometry(0.0075 * size, 0.013 * size, 0.006 * size).rotateY(turn).translate(place.x, place.y, place.z), "head", TOOTH);
    }
  }
}

function addPauldrons({ at, add, size }: Frame) {
  const radius = 0.078 * size;
  for (const [side, sign] of SIDES) {
    const shoulder = at(`upperarm_${side}`, 0.008 * sign, 0.004, 0);
    const dome = new SphereGeometry(radius, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const rim = new TorusGeometry(radius, 0.01 * size, 6, 20).rotateX(Math.PI / 2);
    for (const [part, color] of [[dome, LEATHER], [rim, RUST]] as const) add(part.scale(1.05, 0.72, 0.95).rotateZ(-0.55 * sign).translate(shoulder.x, shoulder.y, shoulder.z), `upperarm_${side}`, color);
  }
}

function addBelt({ at, add, size }: Frame) {
  const hip = at("pelvis", 0, 0.045, -0.005), wide = Math.abs(at("thigh_l").x) * 1.5;
  add(new TorusGeometry(wide, 0.016 * size, 6, 24).rotateX(Math.PI / 2).scale(1, 1.6, 0.72).translate(hip.x, hip.y, hip.z), "pelvis", LEATHER);
  add(new TorusGeometry(0.024 * size, 0.006 * size, 6, 12).translate(hip.x, hip.y, hip.z + wide * 0.74), "pelvis", RUST);
  for (const [x, z, broad, long] of [[-0.05, 0.085, 0.07, 0.22], [0.012, 0.092, 0.08, 0.3], [0.068, 0.08, 0.06, 0.18], [-0.035, -0.092, 0.085, 0.27], [0.048, -0.088, 0.075, 0.2]] as const) {
    const cloth = new PlaneGeometry(broad * size, long * size, TORN.length - 1, 1), corners = cloth.getAttribute("position");
    TORN.forEach((missing, column) => corners.setY(TORN.length + column, (missing - 0.5) * long * size));
    const place = at("pelvis", x, 0.045 - long / 2, z);
    add(cloth.translate(place.x, place.y, place.z), "pelvis", LEATHER);
  }
}
